import {createHash} from 'node:crypto';
import {closeSync,constants,fstatSync,lstatSync,openSync,readFileSync,readdirSync,readSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {safeRelativePath} from './authority-contract.js';
import {processState} from './repair-workspace.js';
import {hash} from './snapshot.js';
import type {FormalCaptureGap} from './formal-review-store.js';

type Lane=FormalCaptureGap['lanes'][number];
const streams=['stdin.ndjson','stdout.ndjson','stderr.txt'];

export function requireUnsentCapture(directory:string,role:Lane['role']){
  const names=readdirSync(directory);
  if(role==='reviewer'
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
      if(!lane.inputs.length)requireUnsentCapture(original,lane.role);
      readCaptureGapOriginals(original,Object.keys(lane.files),lane.files);
    }
  }catch(error){
    throw new Error('formal_capture_gap_originals_unavailable',{cause:error});
  }
}
