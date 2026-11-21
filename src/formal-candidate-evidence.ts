import {closeSync,constants,fstatSync,openSync,readFileSync,readdirSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {dockerTerminalEvidence} from './docker-sandbox.js';
import {hash} from './snapshot.js';
import {parsePlan} from './verification.js';

function originalFile(path:string,limit:number){
  if(realpathSync(path)!==path)throw new Error('formal_original_next_verifier_unknown');
  const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
    const before=fstatSync(fd,{bigint:true});
    if(!before.isFile()||before.nlink!==1n||before.size>BigInt(limit))throw new Error('formal_original_next_verifier_unknown');
    const bytes=readFileSync(fd),after=fstatSync(fd,{bigint:true});
    if(BigInt(bytes.length)!==before.size||before.mtimeNs!==after.mtimeNs||before.ctimeNs!==after.ctimeNs)
      throw new Error('formal_original_next_verifier_unknown');
    return bytes;
  }finally{closeSync(fd);}
}

export function proveUnstartedCandidateVerification(root:string,directory:string,planBytes:Buffer,manifestSha256:string){
  try{
    const reportBytes=originalFile(join(directory,'verification.json'),64*1024*1024),report=JSON.parse(reportBytes.toString());
    const plan=parsePlan(JSON.parse(planBytes.toString())),probe=join(directory,'docker-runtime','probe');
    const proof=originalFile(join(probe,'execution.json'),4*1024*1024);
    if(!plan.executor||report.kind!=='tongxu-verification'||report.planHash!==hash(planBytes)||report.status!=='partial'||
       report.executionComplete!==false||!Number.isFinite(Date.parse(report.finishedAt))||report.stages.length||
       report.inputs.length!==1||report.inputs[0].manifestHash!==manifestSha256||
       readdirSync(directory).some(name=>name.startsWith('docker-tool-'))||
       dockerTerminalEvidence(proof,plan.executor,probe)!=='not_started')
      throw new Error('formal_original_next_verifier_unknown');
    return {evidence:new Map([[hash(reportBytes),reportBytes],[hash(proof),proof]]),
      nextDirectory:join(root,'verification-after-unstarted-'+hash(Buffer.concat([reportBytes,proof])).slice(0,24))};
  }catch(error){throw new Error('formal_original_next_verifier_unknown',{cause:error});}
}
