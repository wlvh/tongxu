import {closeSync,constants,fstatSync,openSync,readFileSync,readdirSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {dockerTerminalEvidence} from './docker-sandbox.js';
import {hash} from './snapshot.js';
import {parsePlan} from './verification.js';
import {canonical} from './comparison.js';
import {exists,git,regular,tree,treeHash} from './repair-workspace.js';
import {projectTestPlan,type ProjectContract} from './project-repair.js';
import {readdir} from 'node:fs/promises';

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

export async function proveUnstartedHistoricalWork(directory:string,workspace:string,project:ProjectContract,observationFailed:boolean){
  const unknown=()=>new Error('formal_historical_work_test_start_unknown');
  const evidence=new Map<string,Buffer>();
  const read=async(path:string)=>{
    const bytes=await regular(path,16*1024*1024);
    evidence.set(hash(bytes),bytes);
    return JSON.parse(bytes.toString());
  };
  const intent=await read(join(directory,'test-intent.json')),progress=await read(join(directory,'test-progress.json'));
  const input=await read(join(directory,'input.json')),work=join(directory,'work');
  if(intent.kind!=='registered-project-tests-v1'||intent.directory!==directory||intent.workspace!==workspace||
     progress.phase!=='runtime_requested'||canonical(intent.generatedDirectories)!==canonical([])||
     [intent,input].some(row=>row.testPlanSha256!==project.testPlanSha256)||input.dependencyHash!==project.dependencyHash||
     canonical(input.sourceCandidate)!==canonical(project.sourceCandidate)||
     input.candidateTreeSha256!==intent.candidateTreeSha256||input.candidateTreeSha256!==treeHash(await tree(workspace,true))||
     input.candidateTreeSha256!==treeHash(await tree(work,true))||
     input.H!==await git(work,['rev-parse','HEAD'])||input.T!==await git(work,['rev-parse','HEAD^{tree}'])||
     (await readdir(directory)).some(name=>name==='result.json'||/^tool-/.test(name))||
     (await readdir(join(directory,'output'))).length)throw unknown();

  const runtime=join(directory,'runtime'),probe=join(runtime,'probe'),fixed=await projectTestPlan(project);
  if(!fixed.plan.executor)throw unknown();
  if(await exists(probe)){
    const path=join(probe,'execution.json'),bytes=await regular(path);
    if(dockerTerminalEvidence(bytes,fixed.plan.executor,probe)!=='not_started')throw unknown();
    evidence.set(hash(bytes),bytes);
  }else if(!observationFailed){
    // Older controllers left the fixed Docker info and image observations.
    // A recorded nonzero read-only call excludes reaching container creation.
    const names=await readdir(runtime),calls=names.filter(name=>/^call-[a-f0-9-]{36}\.json$/.test(name));
    if(calls.length!==2||names.some(name=>name!=='client-config'&&!calls.includes(name)))throw unknown();
    const rows=await Promise.all(calls.map(name=>read(join(runtime,name))));
    const config=fixed.plan.executor,base=['--host',config.endpoint,'--config',join(runtime,'client-config')];
    for(const args of [['info','--format','{{json .}}'],['image','inspect',config.image]]){
      const row=rows.find(row=>canonical(row.argv)===canonical([...base,...args]));
      if(!row||!Number.isInteger(row.exit)||!Number.isFinite(Date.parse(row.finishedAt)))throw unknown();
    }
    if(rows.every(row=>row.exit===0))throw unknown();
  }
  return evidence;
}
