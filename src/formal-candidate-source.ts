import {lstatSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {canonical} from './comparison.js';
import {shaPattern} from './contract.js';
import type {DockerStartIntent} from './docker-sandbox.js';
import type {EventProfile} from './event-contract.js';
import {eventMaterialHash,materialProjection} from './event-source.js';
import type {FormalSource} from './formal-review-controls.js';
import {capturedGhExecutableMatches} from './gh-executable.js';
import {candidateSourceInput,PublicationHttp} from './publication-http.js';
import {hash,privateDirectory} from './snapshot.js';
import {parseGh} from './transport.js';

type Row=Record<string,any>;
type StartBinding={operation:string;stage:string;run:string;planSha256:string;intent:DockerStartIntent};
const captureNames=['request.json','stdin.json','process.json','submission-intent.json','submitted.json',
  'stderr.txt','stdout.http','exit.json','response.json'] as const;
type CaptureFiles=Record<typeof captureNames[number],string>;

function invalidSource():never{throw new Error('formal_candidate_start_source_incomplete');}
function positiveId(value:unknown):value is number{return Number.isSafeInteger(value)&&(value as number)>0;}
function oid(value:unknown):value is string{return typeof value==='string'&&shaPattern.test(value);}
function nodes(connection:Row){
  if(!Array.isArray(connection?.nodes)||!Number.isSafeInteger(connection.totalCount)||connection.totalCount<0||
     connection.totalCount!==connection.nodes.length||connection.nodes.length>100||
     connection.pageInfo?.hasNextPage!==false||connection.pageInfo?.hasPreviousPage!==false)invalidSource();
  return connection.nodes as Row[];
}
function distinct<T>(entries:T[],id:(entry:T)=>number|string){
  if(new Set(entries.map(id)).size!==entries.length)invalidSource();
  return entries;
}
function materialRow(row:Row){
  if(!positiveId(row?.databaseId)||!positiveId(row.author?.databaseId)||typeof row.body!=='string')invalidSource();
  return {id:row.databaseId,body:row.body,user:{id:row.author.databaseId}};
}
function projection(value:Row,profile:EventProfile,candidate:FormalSource['candidate'],issue:FormalSource['issue']){
  if(Object.hasOwn(value,'errors'))invalidSource();
  const repository=value.data?.repository,pull=repository?.pull,target=repository?.target,liveIssue=repository?.issue;
  if(repository?.databaseId!==profile.repositoryId||repository.nameWithOwner?.toLowerCase()!==candidate.repository.toLowerCase()||
     pull?.number!==candidate.pr||!positiveId(pull.databaseId)||pull.baseRepository?.databaseId!==profile.repositoryId||
     liveIssue?.number!==issue.number||!positiveId(liveIssue.databaseId)||typeof liveIssue.body!=='string'||
     liveIssue.url!==issue.url||issue.url!==`https://github.com/${candidate.repository}/issues/${issue.number}`||
     !oid(pull.baseRefOid)||typeof pull.isDraft!=='boolean'||target?.prefix!=='refs/heads/'||
     typeof target.name!=='string'||!oid(target.target?.oid)||
     typeof pull.body!=='string'||!oid(pull.headRefOid))invalidSource();
  if(pull.state!=='OPEN'||pull.headRefOid!==candidate.H||pull.baseRefName!==candidate.target||
     target.name!==candidate.target||target.target.oid!==candidate.B||liveIssue.body!==issue.body)
    throw new Error('formal_candidate_or_requirements_changed');
  const comments=distinct(nodes(pull.comments).map(materialRow),row=>row.id);
  const reviews=distinct(nodes(pull.reviews).map(row=>{
    if(!['COMMENTED','APPROVED','CHANGES_REQUESTED','DISMISSED','PENDING'].includes(row?.state)||
       !oid(row.commit?.oid))invalidSource();
    return {...materialRow(row),state:row.state,commit_id:row.commit.oid};
  }),row=>row.id);
  const threads=distinct(nodes(pull.reviewThreads),row=>{
    if(typeof row?.id!=='string'||!row.id)invalidSource();
    return row.id;
  });
  const inline=distinct(threads.flatMap(thread=>nodes(thread.comments).map(row=>{
    if(typeof row?.path!=='string'||!row.path||typeof row.outdated!=='boolean'||
       row.line!==null&&(!Number.isSafeInteger(row.line)||row.line<1)||!oid(row.commit?.oid))invalidSource();
    return {...materialRow(row),path:row.path,line:row.outdated?null:row.line,commit_id:row.commit.oid};
  })),row=>row.id);
  return eventMaterialHash(materialProjection(pull,comments,inline,reviews,[]));
}

function readCapture(directory:string){
  if(realpathSync(directory)!==directory)invalidSource();
  return Object.fromEntries(captureNames.map(name=>{
    const path=join(directory,name),stat=lstatSync(path);
    if(!stat.isFile()||stat.nlink!==1||stat.size>(name==='stdout.http'||name==='stderr.txt'?8*1024*1024:128*1024))
      invalidSource();
    return [name,readFileSync(path)];
  })) as Record<typeof captureNames[number],Buffer>;
}
function captureDigests(files:ReturnType<typeof readCapture>):CaptureFiles{
  return Object.fromEntries(captureNames.map(name=>[name,hash(files[name])])) as CaptureFiles;
}

/** The original GraphQL body covers both resources. A ticket is local and
 * single-use. It never represents a REST observation or a remote lock. */
export async function readCandidateStartSource(directory:string,profile:EventProfile,candidate:FormalSource['candidate'],
 issue:FormalSource['issue'],binding:StartBinding){
  await privateDirectory(directory,true);
  const http=new PublicationHttp(directory,profile.ghExecutable,profile.ghSha256,candidate.repository,candidate.pr,
    candidate.H,candidate.target,true,profile.executionKind==='github',{issues:[issue.number],collection:false});
  const response=await http.candidateSource(issue.number),files=readCapture(response.directory);
  const json=(name:typeof captureNames[number])=>JSON.parse(files[name].toString());
  const request=json('request.json'),exit=json('exit.json'),process=json('process.json'),meta=json('response.json');
  const bodySha256=hash(files['stdin.json']),bodyText=new TextDecoder('utf8',{fatal:true}).decode(files['stdout.http']);
  const parsed=parseGh(bodyText);
  const submission={bodySha256,bytes:files['stdin.json'].length};
  const exactSubmission=(name:'submission-intent.json'|'submitted.json')=>{
    const value=json(name);return value.bodySha256===submission.bodySha256&&value.bytes===submission.bytes&&Number.isFinite(Date.parse(value.at));
  };
  if(!capturedGhExecutableMatches(request,profile.ghExecutable,profile.ghSha256)||request.method!=='POST'||request.endpoint!=='graphql'||
     canonical(request.args)!==canonical(['api','--hostname','github.com','--method','POST','--include','-H',
       'Accept: application/vnd.github+json','--input','-','graphql'])||request.bodySha256!==bodySha256||
     canonical(json('stdin.json'))!==canonical(candidateSourceInput(candidate.repository,candidate.pr,issue.number,candidate.target))||
     !exactSubmission('submission-intent.json')||!exactSubmission('submitted.json')||!positiveId(process.pid)||
     exit.code!==0||exit.signal!==null||exit.failure!==null||!Number.isFinite(Date.parse(exit.finishedAt))||
     response.status!==200||parsed.status!==200||meta.status!==200||meta.rawSha256!==hash(files['stdout.http'])||
     meta.bodySha256!==hash(parsed.body)||!response.body.equals(Buffer.from(parsed.body)))invalidSource();
  const materialSha256=projection(JSON.parse(parsed.body),profile,candidate,issue),originals=captureDigests(files);
  const receipt=canonical({binding,candidate,repositoryId:profile.repositoryId,issue:{number:issue.number,url:issue.url,sha256:hash(issue.body)},
    materialSha256,capture:response.directory,originals});
  const path=join(directory,'source-binding.json');
  writeFileSync(path,receipt,{flag:'wx',mode:0o600});
  let consumed=false;
  return (current:StartBinding)=>{
    if(consumed||binding.intent!==current.intent||canonical(binding)!==canonical(current)||
       canonical(captureDigests(readCapture(response.directory)))!==canonical(originals)||
       readFileSync(path,'utf8')!==receipt)invalidSource();
    consumed=true;
    return materialSha256;
  };
}
