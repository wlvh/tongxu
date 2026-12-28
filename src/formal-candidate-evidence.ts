import {closeSync,constants,fstatSync,openSync,readFileSync,readdirSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {dockerTerminalEvidence} from './docker-sandbox.js';
import {hash,privateDirectory} from './snapshot.js';
import {parsePlan} from './verification.js';
import {canonical} from './comparison.js';
import {exists,git,processState,regular,tree,treeHash} from './repair-workspace.js';
import {checkProjectOutputs,projectTestPlan,type ProjectContract} from './project-repair.js';
import {readdir,realpath,lstat} from 'node:fs/promises';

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
    const runtime=join(directory,'docker-runtime');
    if(!plan.executor||report.kind!=='tongxu-verification'||report.planHash!==hash(planBytes)||report.status!=='partial'||
       report.executionComplete!==false||!Number.isFinite(Date.parse(report.finishedAt))||report.stages.length||
       report.inputs.length!==1||report.inputs[0].manifestHash!==manifestSha256||
       readdirSync(directory).some(name=>name.startsWith('docker-tool-')))
      throw new Error('formal_original_next_verifier_unknown');
    const originals=[reportBytes],names=readdirSync(runtime);
    if(names.includes('probe')){
      const proof=originalFile(join(probe,'execution.json'),4*1024*1024);
      if(dockerTerminalEvidence(proof,plan.executor,probe)!=='not_started')throw new Error('formal_original_next_verifier_unknown');
      originals.push(proof);
    }else{
      // Before a probe exists the only conclusive failure is a completed
      // pair of read-only observations with at least one nonzero exit.
      const calls=names.filter(name=>/^call-[a-f0-9-]{36}\.json$/.test(name)).sort();
      if(calls.length!==2||names.some(name=>name!=='client-config'&&!calls.includes(name)))
        throw new Error('formal_original_next_verifier_unknown');
      const rows=calls.map(call=>{
        const bytes=originalFile(join(runtime,call),16*1024*1024);
        originals.push(bytes);
        return JSON.parse(bytes.toString());
      });
      const base=['--host',plan.executor.endpoint,'--config',join(runtime,'client-config')];
      for(const args of [['info','--format','{{json .}}'],['image','inspect',plan.executor.image]]){
        const row=rows.find(r=>canonical(r.argv)===canonical([...base,...args]));
        if(!row||!Number.isInteger(row.exit)||row.exit<0||!Number.isFinite(Date.parse(row.finishedAt)))
          throw new Error('formal_original_next_verifier_unknown');
      }
      if(rows.every(row=>row.exit===0))throw new Error('formal_original_next_verifier_unknown');
    }
    return {evidence:new Map(originals.map(bytes=>[hash(bytes),bytes])),
      nextDirectory:join(root,'verification-after-unstarted-'+hash(Buffer.concat(originals)).slice(0,24))};
  }catch(error){throw new Error('formal_original_next_verifier_unknown',{cause:error});}
}

type HistoricalPreparation={binding:{directory:string;workspace:string;stage:string;planSha256:string};
  git:{capture:string;launchSha256:string}[];runtimeRequested:boolean};

function endedGitGroup(pid:unknown){
  if(processState(pid)!=='ended')return false;
  // mutateGit starts a detached process group. An ended leader alone does
  // not establish that the preparation can no longer affect its checkout.
  try{process.kill(-Number(pid),0);return false;}
  catch(error){return (error as NodeJS.ErrnoException).code==='ESRCH';}
}

export async function proveUnstartedHistoricalWork(directory:string,workspace:string,project:ProjectContract,observationFailed:boolean,preparation?:HistoricalPreparation,expectedImage=project.expectedImage){
  const unknown=()=>new Error('formal_historical_work_test_start_unknown');
  const evidence=new Map<string,Buffer>();
  const read=async(path:string)=>{
    const bytes=await regular(path,16*1024*1024);
    evidence.set(hash(bytes),bytes);
    return JSON.parse(bytes.toString());
  };
  const tracked=preparation&&!preparation.runtimeRequested;
  if(tracked){
    const bytes=Buffer.from(canonical(preparation));
    evidence.set(hash(bytes),bytes);
    if(!await exists(directory)){
      if(preparation.git.length)throw unknown();
      return evidence;
    }
  }
  await privateDirectory(directory,false);
  const names=await readdir(directory),progressPath=join(directory,'test-progress.json');
  const progress=await exists(progressPath)?await read(progressPath):null;
  if(tracked||!preparation&&progress?.phase==='preparing_input'){
    if(names.some(name=>name==='runtime'||name==='result.json'||/^tool-/.test(name))||
       await exists(join(directory,'output'))&&(await readdir(join(directory,'output'))).length)throw unknown();
    const original=await exists(join(directory,'test-intent.json'))?await read(join(directory,'test-intent.json')):null;
    if(original&&(original.kind!=='registered-project-tests-v1'||original.directory!==directory||original.workspace!==workspace||
       original.testPlanSha256!==project.testPlanSha256||canonical(original.generatedDirectories)!==canonical(project.generatedDirectories)||
       original.candidateTreeSha256!==treeHash(await tree(workspace,true))))throw unknown();
    const gitRuns=names.filter(name=>/^git-setup-/.test(name)).map(name=>join(directory,name));
    const expected=gitRuns.map((_,i)=>join(directory,'git-setup-'+i));
    if(canonical(gitRuns.sort())!==canonical([...expected].sort())||
       tracked&&canonical(preparation.git.map(entry=>entry.capture))!==canonical(expected)||!original&&(gitRuns.length||names.length))throw unknown();
    let failed=false;
    for(const [index,capture] of expected.entries()){
      if(failed)throw unknown();
      await privateDirectory(capture,false);
      const launchBytes=await regular(join(capture,'launch.json'));
      const launchSha256=hash(launchBytes),launch=JSON.parse(launchBytes.toString()),process=await read(join(capture,'process.json'));
      if(tracked&&preparation.git[index]?.launchSha256!==launchSha256)throw unknown();
      evidence.set(launchSha256,launchBytes);
      const exit=await read(join(capture,'exit.json'));
      if(launch.command!=='/usr/bin/git'||launch.cwd!==join(directory,'work')||launch.status!=='launch_registered'||
         !Array.isArray(launch.args)||!endedGitGroup(process.pid)||!Number.isInteger(exit.code)||exit.signal!==null)throw unknown();
      failed=exit.code!==0;
      for(const name of ['stdout.txt','stderr.txt']){
        const bytes=await regular(join(capture,name),4*1024*1024);
        evidence.set(hash(bytes),bytes);
      }
    }
    // Older attempts have no durable launch boundaries. Only a complete
    // failed Git command, before any runtime input, proves their early exit.
    if(!tracked&&(!failed||names.includes('input.json')))throw unknown();
    return evidence;
  }
  const intent=await read(join(directory,'test-intent.json'));
  const input=await read(join(directory,'input.json')),work=join(directory,'work');
  const fixed=await projectTestPlan(project),source=await tree(workspace,true,project.nativeWorkingTree);
  checkProjectOutputs(source,fixed.generatedDirectories);
  const views=[work];
  if(project.projectFiles)views.push(join(directory,'candidate-checkout'));
  else if(project.materialView)views.push(join(directory,'material-work'));
  const empty=async(path:string)=>{
    if(await realpath(path)!==path||!(await lstat(path)).isDirectory()||(await readdir(path)).length)throw unknown();
  };
  const generated=fixed.generatedDirectories.map((_,i)=>'generated-'+i);
  if(names.some(name=>name.startsWith('generated-')&&!generated.includes(name)))throw unknown();
  for(const name of generated)await empty(join(directory,name));
  for(const view of views){
    if(view!==work&&await exists(join(view,'.git')))throw unknown();
    for(const path of fixed.generatedDirectories)await empty(join(view,path));
    if(treeHash(await tree(view,true,false,!!fixed.dependencies))!==input.candidateTreeSha256)throw unknown();
  }
  if(intent.kind!=='registered-project-tests-v1'||intent.directory!==directory||intent.workspace!==workspace||
     progress?.phase!=='runtime_requested'||canonical(intent.generatedDirectories)!==canonical(fixed.generatedDirectories)||
     [intent,input].some(row=>row.testPlanSha256!==project.testPlanSha256)||input.dependencyHash!==project.dependencyHash||
     canonical(input.sourceCandidate)!==canonical(project.sourceCandidate)||
     input.candidateTreeSha256!==intent.candidateTreeSha256||input.candidateTreeSha256!==treeHash(source)||
     input.H!==await git(work,['rev-parse','HEAD'])||input.T!==await git(work,['rev-parse','HEAD^{tree}'])||
     (await readdir(directory)).some(name=>name==='result.json'||/^tool-/.test(name))||
     (await readdir(join(directory,'output'))).length)throw unknown();

  const runtime=join(directory,'runtime'),probe=join(runtime,'probe');
  if(!fixed.plan.executor)throw unknown();
  if(await exists(probe)){
    const path=join(probe,'execution.json'),bytes=await regular(path);
    if(dockerTerminalEvidence(bytes,fixed.plan.executor,probe)!=='not_started')throw unknown();
    evidence.set(hash(bytes),bytes);
  }else if(!observationFailed){
    // Older controllers left the fixed Docker info and image observations.
    // A recorded nonzero read-only call excludes reaching container creation.
    const names=await readdir(runtime),calls=names.filter(name=>/^call-[a-f0-9-]{36}\.json$/.test(name)).sort();
    if(calls.length!==2||names.some(name=>name!=='client-config'&&!calls.includes(name)))throw unknown();
    // Each read appends its original bytes to the proof. Keep the two captures
    // in a stable order across the workbench's two independent reads.
    const rows=[];
    for(const call of calls)rows.push(await read(join(runtime,call)));
    const config=fixed.plan.executor,base=['--host',config.endpoint,'--config',join(runtime,'client-config')];
    for(const args of [['info','--format','{{json .}}'],['image','inspect',expectedImage??config.image]]){
      const row=rows.find(row=>canonical(row.argv)===canonical([...base,...args]));
      if(!row||!Number.isInteger(row.exit)||!Number.isFinite(Date.parse(row.finishedAt)))throw unknown();
    }
    if(rows.every(row=>row.exit===0))throw unknown();
  }
  return evidence;
}
