import {execFileSync} from 'node:child_process';
import {realpathSync} from 'node:fs';
import {canonical} from './comparison.js';
import {safeRelativePath} from './authority-contract.js';
import type {Composition} from './composition.js';
import {shaPattern} from './contract.js';
import {safeEnv} from './repair-workspace.js';
import {hash} from './snapshot.js';

export type CompositionPrefix={index:number;inputHead:string;parent:string;head:string;tree:string};
export type CompositionGitProof={subjectSha256:string;verificationSha256:string;prefixes:CompositionPrefix[];
  members:Array<{tree:string;reviewedDeltaSha256:string;appliedDeltaSha256:string}>;
  reuse:'exact-reviewed-trees'|'disjoint-text-additions'|null};
export type CompositionGitOriginal={objects:string;proof:CompositionGitProof};

function git(objects:string,args:string[]){
  try{
    if(realpathSync(objects)!==objects)throw new Error('noncanonical_object_directory');
    return execFileSync('/usr/bin/git',['--no-replace-objects','--literal-pathspecs','-c','core.hooksPath=/dev/null',
    '-c','core.fsmonitor=false','-c','core.attributesFile=/dev/null','-C',objects,...args],{
    env:{...safeEnv,GIT_NO_LAZY_FETCH:'1',GIT_OPTIONAL_LOCKS:'0',GIT_TERMINAL_PROMPT:'0',GIT_ALLOW_PROTOCOL:''},
    maxBuffer:4*1024*1024,timeout:5000,stdio:['ignore','pipe','pipe']});}
  catch(cause){throw new Error('formal_delivery_composition_objects_unavailable',{cause});}
}

export function compositionPrefixes(composition:Composition,stages:CompositionPrefix[]){
  const {members,B,testedHead,testedTree}=composition.subject;
  const prefixes=stages.map(({index,inputHead,parent,head,tree})=>({index,inputHead,parent,head,tree}));
  if(prefixes.length!==members.length+1||prefixes.some(({index,inputHead,parent,head,tree},i)=>
    index!==i||![inputHead,parent,head,tree].every(sha=>typeof sha==='string'&&shaPattern.test(sha))||
    (i===0?head!==B||inputHead!==B||parent!==B:inputHead!==members[i-1]!.candidate.H||parent!==prefixes[i-1]!.head))||
    prefixes.at(-1)?.head!==testedHead||prefixes.at(-1)?.tree!==testedTree)
    throw new Error('formal_delivery_composition_verification_changed');
  return prefixes;
}

type ChangedObject={path:Buffer;oldMode:string;newMode:string;after:string};
function changes(objects:string,from:string,to:string){
  const raw=git(objects,['diff-tree','-r','--raw','-z','--no-commit-id','--no-renames','--no-abbrev','--no-ext-diff',
    '--ignore-submodules=none','-O/dev/null',from,to,'--']);
  const rows=new Map<string,ChangedObject>();
  for(let offset=0;offset<raw.length;){
    const separator=raw.indexOf(0,offset),end=raw.indexOf(0,separator+1);
    const fields=separator>=offset&&/^:([0-7]{6}) ([0-7]{6}) ([a-f0-9]{40}) ([a-f0-9]{40}) [ADMT]$/.exec(raw.toString('ascii',offset,separator));
    if(!fields||end<=separator+1)throw new Error('formal_delivery_composition_git_delta_invalid');
    const path=raw.subarray(separator+1,end),key=path.toString('hex');
    if(rows.has(key))throw new Error('formal_delivery_composition_git_delta_invalid');
    rows.set(key,{path,oldMode:fields[1]!,newMode:fields[2]!,after:fields[4]!});
    offset=end+1;
  }
  return {raw,rows};
}

// A different final tree warrants conservative treatment of newly combined
// behavior. This case is for added reference documents, not code, executable
// files, links, build inputs or named policy/activation/contract files.
function referenceAddition(objects:string,row:ChangedObject){
  if(row.oldMode!=='000000'||row.newMode!=='100644')return false;
  let path:string;
  try{path=new TextDecoder('utf8',{fatal:true,ignoreBOM:true}).decode(row.path);}catch{return false;}
  if(!safeRelativePath(path))return false;
  const names=path.toLowerCase().split('/'),file=names.at(-1)!;
  if(names.some(name=>!name||name.startsWith('.'))||!(/\.txt$/.test(file)||names[0]==='docs'&&/\.md$/.test(file)))return false;
  if(names.length>1&&(names[0]!=='docs'||names.length!==2))return false;
  if(/(agent|sop|cmakelists|requirement|constraint|manifest|config|polic|rules?|activat|enabl|deploy|feature|connect|interface|schema|depend|entrypoint|route|include|lock|setup)/.test(file))return false;
  const contents=git(objects,['cat-file','blob',row.after]);
  try{return contents.length<=256*1024&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(new TextDecoder('utf8',{fatal:true}).decode(contents));}
  catch{return false;}
}

/** Read the actual W2 Git objects, including its synthetic commits. NUL
 * separators give a lossless comparison even for paths Git would quote. */
export function compositionGitProof(objects:string,composition:Composition,prefixes:CompositionPrefix[],verificationSha256:string):CompositionGitProof{
  const {B,members,testedHead}=composition.subject;
  const revision=(oid:string)=>git(objects,['rev-parse','--verify',oid+'^{tree}']).toString('ascii').trim();
  for(const prefix of prefixes){
    const object=git(objects,['cat-file','commit',prefix.head]),end=object.indexOf('\n\n');
    const header=end<0?[]:object.toString('ascii',0,end).split('\n');
    if(header[0]!==`tree ${prefix.tree}`||prefix.index>0&&canonical(header.filter(line=>line.startsWith('parent ')))!==
       canonical([`parent ${prefix.parent}`,`parent ${prefix.inputHead}`]))throw new Error('formal_delivery_composition_verification_changed');
  }
  const final=changes(objects,B,testedHead!).rows,seen=new Set<string>();
  let exact=true,disjoint=true,preserved=true;
  const proofs=members.map(({candidate,index})=>{
    const {H}=candidate,prefix=prefixes[index+1]!,tree=revision(H),reviewed=changes(objects,B,H),applied=changes(objects,prefix.parent,prefix.head);
    if(tree!==prefix.tree)exact=false;
    if(disjoint&&(!reviewed.raw.equals(applied.raw)||!reviewed.rows.size||![...reviewed.rows.values()].every(row=>referenceAddition(objects,row))))disjoint=false;
    for(const [key,value] of reviewed.rows){
      if(seen.has(key))disjoint=false;
      seen.add(key);
      const result=final.get(key);
      if(!result||result.newMode!==value.newMode||result.after!==value.after)preserved=false;
    }
    return {tree,reviewedDeltaSha256:hash(reviewed.raw),appliedDeltaSha256:hash(applied.raw)};
  });
  const unique=new Set(members.map(member=>member.candidate.pr)).size===members.length;
  const reuse=unique&&preserved?(exact?'exact-reviewed-trees':disjoint?'disjoint-text-additions':null):null;
  return {subjectSha256:composition.sha256,verificationSha256,prefixes,members:proofs,reuse};
}

export function assertCompositionGit(original:CompositionGitOriginal,composition:Composition){
  const {proof,objects}=original;
  if(canonical(compositionGitProof(objects,composition,proof.prefixes,proof.verificationSha256))!==canonical(proof))
    throw new Error('formal_delivery_composition_verification_changed');
}
