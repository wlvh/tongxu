import {createHash} from 'node:crypto';
import {closeSync,constants,fstatSync,lstatSync,openSync,readFileSync,readdirSync,readSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {safeRelativePath} from './authority-contract.js';
import {processState} from './repair-workspace.js';
import {hash} from './snapshot.js';
import {canonical} from './comparison.js';
import type {FormalCaptureGap,FormalStage} from './formal-review-store.js';

type Lane=FormalCaptureGap['lanes'][number];
const streams=['stdin.ndjson','stdout.ndjson','stderr.txt'];

export function requireUnsentCapture(directory:string,role:Lane['role'],codex=role==='reviewer'){
  const names=readdirSync(directory);
  if(codex
    ?names.some(name=>name==='inputs.json'||/^turn-\d+-intent\.json$/.test(name))
    :names.includes('prompt-boundaries.ndjson'))
    throw new Error('formal_capture_gap_unbound');
}

/** Read large originals with bounded memory, including at the resource
 * provider's synchronous dispatch check. */
export function readCaptureGapOriginals(directory:string,names:string[],expected?:Lane['files']):Lane['files']{
  const buffer=Buffer.allocUnsafe(128*1024),files:Lane['files']={};
  for(const name of new Set(names)){
    if(!safeRelativePath(name))throw new Error('formal_capture_gap_unbound');
    const path=join(directory,name),before=lstatSync(path,{bigint:true}),ref=expected?.[name];
    if(!before.isFile()||before.nlink!==1n||realpathSync(path)!==path||ref&&before.size!==BigInt(ref.bytes))
      throw new Error('formal_capture_gap_unbound');
    const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK),digest=createHash('sha256');
    let bytes=0;
    try{
      const opened=fstatSync(fd,{bigint:true});
      if(!opened.isFile()||opened.dev!==before.dev||opened.ino!==before.ino)throw new Error('formal_capture_gap_unbound');
      for(let count;(count=readSync(fd,buffer))>0;){
        bytes+=count;
        if(BigInt(bytes)>before.size)throw new Error('formal_capture_gap_unbound');
        digest.update(buffer.subarray(0,count));
      }
    }finally{closeSync(fd);}
    const after=lstatSync(path,{bigint:true}),sha256=digest.digest('hex');
    if(BigInt(bytes)!==before.size||after.size!==before.size||after.dev!==before.dev||after.ino!==before.ino||
       after.mtimeNs!==before.mtimeNs||after.ctimeNs!==before.ctimeNs||ref&&sha256!==ref.sha256)
      throw new Error('formal_capture_gap_unbound');
    files[name]={sha256,bytes};
  }
  const receipt=(name:string)=>{
    const ref=files[name];
    if(!ref||ref.bytes>16*1024*1024)throw new Error('formal_capture_gap_unbound');
    const bytes=readFileSync(join(directory,name));
    if(bytes.length!==ref.bytes||hash(bytes)!==ref.sha256)throw new Error('formal_capture_gap_unbound');
    return JSON.parse(bytes.toString());
  };
  const exit=receipt('exit.json'),process=receipt('process.json'),status=receipt('capture-status.json');
  if(exit.code!==0||exit.signal!==null||process.status!=='spawn_attempted'||processState(process.pid)!=='ended')
    throw new Error('formal_capture_gap_process_unresolved');
  if(readdirSync(directory).includes('capture-failure.json')||status.status!=='complete'||status.failure!==null||
     streams.some(name=>!files[name]||files[name].sha256!==status.files?.[name]))
    throw new Error('formal_capture_gap_unbound');
  if(files['native-tool-transports.json']){
    const transports=receipt('native-tool-transports.json');
    if(!Array.isArray(transports)||transports.some(t=>!Array.isArray(t.observedHelperPids)||
       t.observedHelperPids.some((pid:unknown)=>processState(pid)!=='ended')))
      throw new Error('formal_capture_gap_process_unresolved');
  }
  return files;
}

export function verifyCaptureGap(directory:string,gap:FormalCaptureGap){
  try{
    for(const lane of gap.lanes){
      const name=lane.role==='reviewer'?'correctness':'impact';
      const original=join(directory,`round-${gap.round}-${name}-initial`);
      if(!lane.inputs.length)requireUnsentCapture(original,lane.role,lane.role==='reviewer'||!!gap.peerMode);
      readCaptureGapOriginals(original,Object.keys(lane.files),lane.files);
    }
  }catch(error){
    throw new Error('formal_capture_gap_originals_unavailable',{cause:error});
  }
}

/** Only the original read-only reviewer handshake may precede this closeout. */
export function proveUnsentFormalReviewer(stage:FormalStage,operation:string,kind:string,executable:string){
  const directory=stage.directory,workspace=join(directory,'workspace'),names=readdirSync(directory);
  const required=[...streams,'binding.json','capture-status.json','effective-config.json','executable.json','exit.json',
    'expected-requests.json','launch.json','process.json','reconciled-tools.json','thread.json'];
  const allowed=new Set([...required,'model-choice.json','native-boundary-failure.json','tool-host.json','workspace']);
  const workspaceStat=lstatSync(workspace);
  if(names.some(name=>!allowed.has(name))||required.some(name=>!names.includes(name))||
     !workspaceStat.isDirectory()||realpathSync(workspace)!==workspace||readdirSync(workspace).length)
    throw new Error('formal_closeout_original_effect_unverified');
  requireUnsentCapture(directory,'reviewer');
  const originals=names.filter(name=>name!=='workspace');
  if(originals.reduce((size,name)=>size+lstatSync(join(directory,name)).size,0)>24*1024*1024)
    throw new Error('formal_closeout_original_effect_unverified');
  const files=readCaptureGapOriginals(directory,originals);
  const read=(name:string)=>{
    const bytes=readFileSync(join(directory,name)),file=files[name];
    if(!file||file.bytes!==bytes.length||file.sha256!==hash(bytes))throw new Error('formal_closeout_original_effect_unverified');
    return new TextDecoder('utf8',{fatal:true}).decode(bytes);
  };
  const json=(name:string)=>JSON.parse(read(name)),frames=(name:string)=>{
    const wire=read(name);
    if(!wire.endsWith('\n'))throw new Error('formal_closeout_original_effect_unverified');
    return wire.slice(0,-1).split('\n').map(line=>JSON.parse(line));
  };
  const {requirementsSha256:_,...candidate}=stage.candidate;
  const binding=json('binding.json'),identity=json('executable.json'),launch=json('launch.json'),thread=json('thread.json');
  const sent=frames('stdin.ndjson'),received=frames('stdout.ndjson');
  const starts=sent.filter(row=>row.method==='thread/start'),start=starts[0];
  const requestIds=new Set(sent.filter(row=>Number.isSafeInteger(row.id)).map(row=>row.id));
  const allowedRequests=new Set(['initialize','initialized','account/read','config/read','account/rateLimits/read','model/list','thread/start']);
  const allowedNotifications=new Set(['thread/started','thread/status/changed','account/updated','account/rateLimits/updated','remoteControl/status/changed']);
  if(binding.run!==operation||binding.role!=='reviewer'||binding.sourceKind!==kind||binding.workspace!==workspace||
     binding.inputManifestSha256!==stage.materialSha256||canonical(binding.candidate)!==canonical({kind:'github-pr',...candidate})||
     canonical(binding.turnIds)!=='[]'||canonical(json('reconciled-tools.json'))!=='[]'||
     identity.path!==executable||launch.command!==executable||launch.cwd!==workspace||!Number.isFinite(Date.parse(json('exit.json').at))||
     starts.length!==1||start.params.cwd!==workspace||start.params.ephemeral!==true||start.params.approvalPolicy!=='never'||
     start.params.sandbox!=='read-only'||typeof start.params.baseInstructions!=='string'||hash(start.params.baseInstructions)!==stage.systemSha256||
     binding.promptSha256!==stage.systemSha256||typeof binding.threadId!=='string'||!binding.threadId||
     typeof binding.sessionId!=='string'||!binding.sessionId||thread.thread?.id!==binding.threadId||thread.thread?.sessionId!==binding.sessionId||
     thread.cwd!==workspace||thread.approvalPolicy!=='never'||thread.sandbox?.type!=='readOnly'||thread.sandbox.networkAccess!==false||
     sent.some(row=>!allowedRequests.has(row.method))||canonical(sent)!==canonical(json('expected-requests.json'))||
     received.some(row=>row.method?!allowedNotifications.has(row.method)||Object.hasOwn(row,'id'):
       !Object.hasOwn(row,'result')||!requestIds.has(row.id))||
     received.filter(row=>row.id===start.id&&canonical(row.result)===canonical(thread)).length!==1)
    throw new Error('formal_closeout_original_effect_unverified');
  return {files,sessionId:binding.sessionId,threadId:binding.threadId};
}
