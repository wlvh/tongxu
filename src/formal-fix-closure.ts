import {impactExchangeStage,reviewSegment,reviewSegmentPath} from './formal-review-segments.js';
import {lstatSync,readdirSync,readFileSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {canonical} from './comparison.js';
import {hash} from './snapshot.js';
import {cancelledAgyVerification,readCaptureGapOriginals} from './formal-capture-gap.js';
import {formalPeerIsAgy} from './formal-peer.js';
import type {FormalReviews} from './formal-review-store.js';
import type {RepairPlan} from './repair.js';
import {reviewFileBytes} from './implementation-capture.js';
import {interruptedReviewPage,readRepairSession} from './repair-native.js';
import {assertFixedWorkspaceSnapshot,readFailedValidationTests} from './implementation-validation.js';
import {checkPreparedProjectTest,projectModelTestResult,type ProjectContract} from './project-repair.js';
import {formalRepairEnvironment,formalRepairRevisions,type AdoptedRepairRevision} from './formal-repair-inbox.js';
import {changedWorkspacePaths,gitReadOnly,checkRepairIndex,ownedProcessGroupEnded,processState,regular,tree,treeHash,type Lease} from './repair-workspace.js';

type Row=Record<string,any>;
type State=ReturnType<FormalReviews['state']>;
type Stage=ReturnType<FormalReviews['stage']>;
export type FormalFixTest={kind:'independent'|'ordinary'|'supplement';directory:string;project:ProjectContract;resultSha256:string;callId?:string};
export type FormalFixValidation={round:number;stage:string;reportStage:string;lease:Lease;treeSha256:string;tests:FormalFixTest[];preservedIndexSha256?:string};
export type FormalFixClosure={validation:FormalFixValidation;H:string;indexSha256:string;lockSha256:string;
  files:Record<string,string>;directories:Record<string,string[]>;recoveryOriginals?:Record<string,string>};
export type FormalFixClosureProof={record:FormalFixClosure;check:(outcome?:string)=>void};
const reasons={independent:'formal_fixed_candidate_tests_failed',ordinary:'formal_fixed_project_work_tests_failed',supplement:'formal_fixed_supplement_tests_failed'} as const;
export const formalFixFailureReason=(validation:FormalFixValidation)=>reasons[validation.tests.at(-1)!.kind];
const unknown=():never=>{throw new Error('formal_fix_original_effect_unverified');};
const present=(path:string)=>!!lstatSync(path,{throwIfNoEntry:false});
const captureFiles=['stdin.ndjson','stdout.ndjson','stderr.txt','exit.json','capture-status.json','process.json'];
const verified=new WeakMap<FormalFixClosureProof,string>();
export function requireFormalFixClosure(proof:FormalFixClosureProof){
  if(verified.get(proof)!==hash(canonical(proof.record)))unknown();
}

function fixedBytes(path:string){
  const stat=lstatSync(path);
  if(!stat.isFile()||stat.nlink!==1||stat.size>reviewFileBytes(path,32*1024*1024)||realpathSync(path)!==path)unknown();
  const bytes=readFileSync(path);
  if(bytes.length!==stat.size)unknown();
  return bytes;
}
function directoryNames(path:string){
  if(!lstatSync(path).isDirectory()||realpathSync(path)!==path)unknown();
  return readdirSync(path).sort();
}
const leaseArchive=(lease:Lease)=>join(lease.operation,'ownership-history',lease.generation);
function archiveMatches(lease:Lease,outcome:string,lockSha256:string){
  const archive=leaseArchive(lease);
  const released=JSON.parse(fixedBytes(archive+'-released.json').toString());
  const original=fixedBytes(archive+'-lock.json');
  if(hash(original)!==lockSha256||canonical(JSON.parse(original.toString()))!==canonical(lease)||
     canonical(released.lease)!==canonical(lease)||released.outcome!==outcome||!Number.isFinite(Date.parse(released.at)))unknown();
}

async function verifyFixTransports(state:State,validation:Pick<FormalFixValidation,'round'|'stage'|'reportStage'|'lease'|'preservedIndexSha256'>,
    recoveryOriginals?:Record<string,string>){
  const {round,stage,lease}=validation,request=state.request,prefix='round-'+round+'/';
  const root=join(request.directory,round===request.round?'project':'project-round-'+round);
  const operation=join(root,'operation'),workspace=join(root,'workspace'),lock=join(workspace,'.git','tongxu-writer.json');
  const preserved=validation.preservedIndexSha256!==undefined;
  if(!request.workflowReview||round!==state.executionRound||lease.operation!==operation||lease.status!=='held'||
     !/^[a-f0-9-]{36}$/.test(lease.generation)||lease.controllerPid!==process.pid&&processState(lease.controllerPid)!=='ended')unknown();
  const stages=(state.stages as Stage[]).filter(s=>s.dispatched&&s.stage.key.startsWith(prefix)&&s.stage.role!=='test');
  const last=stages.at(-1);
  const repaired=stages.findLast(s=>s.stage.role==='fix'&&s.returned?.result.decision==='repaired');
  if(preserved&&(last?.stage.key!==prefix+'fix-supplement'||!['needs_owner','needs_evidence'].includes(last.returned?.result.decision)||
     hash(await gitReadOnly(workspace,['ls-files','--stage','-z']))!==validation.preservedIndexSha256))unknown();
  if(last?.stage.key!==stage||last.stage.role!=='fix'||repaired?.stage.key!==validation.reportStage||
     stages.some(s=>!s.returned))unknown();
  const files:Record<string,string>={},directories:Record<string,string[]>={};
  let bytes=0;
  const remember=(path:string,raw=fixedBytes(path))=>{
    const digest=hash(raw);
    if(files[path]!==undefined){if(files[path]!==digest)unknown();}
    else{
      if((bytes+=raw.length)>192*1024*1024||Object.keys(files).length>=4096)unknown();
      files[path]=digest;
    }
    return raw;
  };
  const json=(path:string)=>JSON.parse(remember(path).toString());
  for(const [path,digest] of Object.entries(recoveryOriginals??{})){
    if(hash(remember(path))!==digest)unknown();
  }
  // Save the inventory of host files as well as the captured bytes. Test
  // mounts are checked by the registered test reader, not treated as logs.
  const scan=(directory:string,skip:ReadonlySet<string>)=>{
    if(Object.keys(directories).length>=1024)unknown();
    const names=directories[directory]=directoryNames(directory);
    if(names.includes('launch.json')){
      const child=json(join(directory,'process.json')),exit=json(join(directory,'exit.json'));
      if(processState(child.pid)!=='ended'||exit.code!==0||exit.signal!==null)unknown();
    }
    for(const name of names){
      const path=join(directory,name),stat=lstatSync(path);
      if(stat.isSymbolicLink())unknown();
      if(stat.isDirectory()){if(name!=='client-config'&&!skip.has(path))scan(path,skip);}
      else if(name!=='controller.sqlite')remember(path);
    }
  };

  const plan=json(join(root,'plan.json')) as RepairPlan,project=plan.project!;
  if(!project||plan.workspace!==workspace||plan.grant!==join(root,'grant.json')||plan.candidate.H!==request.candidate.H||
     canonical(project.sourceCandidate)!==canonical(request.project.candidate)||project.testPlanSha256!==request.project.testPlanSha256||
     canonical(json(root+'-request.json'))!==canonical({...request.project,executionRoot:root}))unknown();
  const grant=json(plan.grant),handoff=json(join(operation,'handoff-'+lease.generation+'-1.json'));
  if(handoff.to!==last!.returned!.proof.native.sessionId||handoff.sessionContinuity!=='same_fact_verifier_session'||
     canonical(handoff.lease)!==canonical(lease)||canonical(handoff.grant)!==canonical(grant)||handoff.verifiedTreeSha256!==grant.treeSha256)unknown();
  let revisions=request.material.sourceEvidence?.adoptedProjectSupplements as AdoptedRepairRevision[]|undefined;
  const turnImages=new Map<string,string>();
  for(const lane of ['correctness','impact'] as const){
    const initial=join(request.directory,'round-'+round+'-'+lane+'-initial'),codex=lane==='correctness'||!!request.peerMode;
    const all=stages.filter(s=>(s.stage.role==='verifier_impact')===(lane==='impact'));
    if(!all.length||all[0]!.stage.directory!==initial)unknown();
    const position=(stage:typeof all[number])=>reviewSegment(stage,all);
    const sections=[...new Set(all.map(position))].map(index=>all.filter(stage=>position(stage)===index));
    const firstInterrupted=lane==='correctness'&&position(all[0]!)===1&&!!all[0]!.returned?.proof.followupSha256;
    if(!sections[0]?.length||!firstInterrupted&&position(all[0]!)!==0||sections.flat().some((stage,i)=>stage!==all[i]))unknown();
    // An interrupted first transport has one input but no returned stage.
    if(firstInterrupted)sections.unshift([]);
    for(const [index,laneStages] of sections.entries()){
      const previous=sections[index+1]?.[0],prior=!!previous;
      const segment=laneStages.length?position(laneStages[0]!):0;
      const directory=reviewSegmentPath(initial,segment);
      const interrupted=codex&&prior&&!!previous!.returned!.proof.followupSha256&&position(previous!)===segment+1;
      const complete=codex&&present(join(directory,'completed.json'));
      const names=[...captureFiles,...(codex?[prior&&!complete?'native-boundary-failure.json':'completed.json','binding.json','expected-requests.json','reconciled-tools.json']:['prompt-boundaries.ndjson'])];
      if(codex&&index)names.push('implementation-resume.json');
      if(present(join(directory,'native-tool-transports.json')))names.push('native-tool-transports.json');
      if(interrupted){
        const history=await interruptedReviewPage(directory,'history');
        if(hash(history.previousMessages.at(-1)!.input)!==previous!.stage.inputSha256)unknown();
        if(present(join(directory,'capture-failure.json')))names.push('capture-failure.json');
      }
      const cancelled=!codex&&previous?.returned?.proof.followupSha256&&impactExchangeStage(previous.stage.key)&&
        position(previous)===segment+1&&formalPeerIsAgy(request)?
        cancelledAgyVerification(directory,previous.stage,join(request.directory,'round-'+round+'-impact-project-worktree'),
          request.aiSelections.verifier_impact.executable,all[0]!.returned!.proof.native.sessionId,laneStages.at(-1)!.returned!.proof):null;
      if(cancelled&&(canonical(cancelled.files['stdin.ndjson'])!==canonical(previous!.returned!.proof.originals['interrupted-stdin.ndjson'])||
        hash(remember(join(previous!.stage.directory,'agy-review-input.json')))!==cancelled.attachmentSha256))unknown();
      const originals=cancelled?cancelled.files:interrupted?Object.fromEntries(names.map(n=>[n,{sha256:hash(fixedBytes(join(directory,n)))}])):
        readCaptureGapOriginals(directory,names,undefined,lane==='impact'&&formalPeerIsAgy(request));
      const wire:Record<string,Buffer>={};
      for(const [name,ref] of Object.entries(originals)){
        const path=join(directory,name);wire[name]=remember(path);
        if(files[path]!==ref.sha256)unknown();
      }
      const inputs=wire['stdin.ndjson']!.toString().trim().split('\n').map(line=>JSON.parse(line))
        .filter(frame=>frame.method===(codex?'turn/start':'session/prompt'))
        .map(frame=>(codex?frame.params.input[0].text:frame.params.prompt[0].text) as string);
      if((interrupted||cancelled)&&hash(inputs.pop()!)!==previous!.stage.inputSha256)unknown();
      if(canonical(inputs.map(input=>hash(input)))!==canonical(laneStages.map(s=>s.returned!.proof.followupSha256??s.stage.inputSha256)))unknown();
      if(lane==='correctness')for(const [index,s] of laneStages.entries())if(s.stage.role==='fix'){
        const input=JSON.parse(inputs[index]!),logical=request.nativePrimaryWorkspace?input.taskAndEvidence:input;
        if(request.nativePrimaryWorkspace&&!ownedProcessGroupEnded(JSON.parse(wire['process.json']!.toString()).pid))unknown();
        revisions=formalRepairRevisions(revisions,logical.projectSupplements?.items??[]);
        const image=formalRepairEnvironment(revisions)?.imageId;
        if(image)turnImages.set(s.returned!.proof.native.turnId,image);
      }
      for(const s of laneStages){
        if(s.returned!.proof.native.sessionId!==all[0]!.returned!.proof.native.sessionId)unknown();
        for(const name of ['process.json','stdin.ndjson','stdout.ndjson']){
          const ref=s.returned!.proof.originals[name],value=wire[name]!;
          if(!ref||ref.bytes>value.length||hash(value.subarray(0,ref.bytes))!==ref.sha256)unknown();
        }
      }
      if(codex&&(!prior||complete)){
        const completed=await readRepairSession(directory);
        if(completed.binding.run!==request.directory||completed.binding.inputManifestSha256!==request.material.sha256||
           completed.binding.sessionId!==laneStages[0]!.returned!.proof.native.sessionId||completed.turns.length!==laneStages.length||
           completed.turns.some((turn,i)=>{
             const result=laneStages[i]!.returned!.result;
             return !turn.final||canonical(JSON.parse(turn.final.text))!==canonical(lane==='impact'?result.report:result);
           }))unknown();
      }
    }
  }


  return {request,stages,last:last!,root,workspace,operation,lock,lease,grant,plan,project,
    files,directories,remember,scan,json,turnImages,revisions};
}

export async function inspectPreparedFixTest(state:State){
  const round=state.executionRound,request=state.request,stage='round-'+round+'/fix';
  const root=join(request.directory,round===request.round?'project':'project-round-'+round);
  const lease=JSON.parse(fixedBytes(join(root,'workspace','.git','tongxu-writer.json')).toString()) as Lease;
  if(!state.holdsTarget||state.stopped||state.terminal||state.failedFix||state.fixWorkspaceRelease||!state.canCheckEndedFix||
     !request.nativePrimaryWorkspace||request.projectWorkTest||request.projectWork||request.projectCombination||
     request.supplementVerification||request.material.sourceEvidence?.adoptedProjectSupplements?.length||
     state.stages.at(-1)?.stage.key!==stage||processState(lease.controllerPid)!=='ended')unknown();
  const verified=await verifyFixTransports(state,{round,stage,reportStage:stage,lease});
  const {operation,workspace,plan,project,grant,files,last,json}=verified;
  const testDirectory=join(operation,'tests','formal-final');
  if(canonical(directoryNames(join(operation,'tests')))!==canonical(['formal-final'])||
     directoryNames(join(operation,'final')).length||present(join(operation,'revoked.json'))||
     present(join(operation,'calls'))||project.testPlan!==join(root,'test-plan.json')||
     !project.nativeWorkingTree||!project.projectFiles||!grant.allowRepair||
     !sameProjectContract(project,request.project)||grant.H!==request.candidate.H||
     hash(fixedBytes(join(root,'config.json')))!==request.configRef.sha256)unknown();
  const prior=await checkPreparedProjectTest(workspace,testDirectory,project,lease.controllerPid);
  const initial=json(join(root,'initial-tree.json'));
  if(treeHash(initial)!==grant.treeSha256||!changedWorkspacePaths(initial,prior.current,grant).length)unknown();
  await checkRepairIndex(workspace,operation,changedWorkspacePaths(initial,prior.current,grant),prior.current,undefined,'verify-matching',true);
  const check=()=>{
    if(processState(lease.controllerPid)!=='ended'||present(join(operation,'revoked.json'))||
       canonical(JSON.parse(fixedBytes(verified.lock).toString()))!==canonical(lease))unknown();
    for(const [path,digest] of Object.entries(files))if(hash(fixedBytes(path))!==digest)unknown();
  };
  check();
  return {plan,lease,grant,initial,current:prior.current,workspace,operation,stage:last.stage,report:last.returned!.result,
    native:last.returned!.proof.native,check,testDirectory,treeSha256:prior.inputHash};
}
function sameProjectContract(project:ProjectContract,requested:Row){
  return project.contract===requested.contract&&project.projectFiles===requested.projectFiles&&
    project.nativeWorkingTree===requested.nativeWorkingTree&&canonical(project.materialPaths)===canonical(requested.materialPaths)&&
    canonical(project.protectedPaths)===canonical(requested.protectedPaths)&&
    canonical(project.generatedDirectories)===canonical(requested.generatedDirectories);
}

/** Verify the completed repair and the original test executions. This only
 * opens files and reads Git. Incomplete Docker or native records stay held. */
export async function observeFormalFixClosure(state:State,validation:FormalFixValidation,H:string,failed:boolean,
  retained?:FormalFixClosure,outcome?:string,recoveryOriginals=retained?.recoveryOriginals):Promise<FormalFixClosureProof>{
  const {tests,round}=validation,preserved=validation.preservedIndexSha256!==undefined;
  if((preserved?failed||!recoveryOriginals||H!==state.request.candidate.H||tests.length!==0:
       tests.length<1||tests.length>3||tests[0]?.kind!=='independent')||
     new Set(tests.map(t=>t.kind)).size!==tests.length||
     tests.some((test,i)=>i>0&&test.kind==='independent'||test.kind==='ordinary'&&i!==1))unknown();
  const {request,stages,last,root,workspace,operation,lock,lease,grant,plan,project,files,directories,
    remember,scan,json,turnImages,revisions}=await verifyFixTransports(state,validation,recoveryOriginals);
  const inspected=new Set<string>();
  const inspect=async(directory:string,selected:ProjectContract)=>{
    const skip=new Set(['work','material-work','candidate-checkout',...selected.generatedDirectories.map((_,i)=>'generated-'+i)]
      .map(name=>join(directory,name)));
    scan(directory,skip);
    const validated=await readFailedValidationTests(directory,{...plan,project:selected},false);
    if(validated.controllerPid!==lease.controllerPid||validated.result.exit.signal!==null)unknown();
    inspected.add(directory);return validated;
  };
  const toolRoot=join(operation,'tests');
  const primary=reviewSegmentPath('round-'+round+'-correctness-initial',reviewSegment(last!,stages));
  const pairs:Row[]=JSON.parse(fixedBytes(join(request.directory,primary,'reconciled-tools.json')).toString());
  const calls=join(operation,'calls');
  if(present(calls)){
    scan(calls,new Set());
    for(const name of directories[calls]!){
      const call=json(join(calls,name)),pair=pairs.find(p=>p.request.params.callId===call.request?.callId);
      if(!pair||name!==call.request.callId+'.json'||call.status==='write_registered'||
         pair.request.params.tool!==call.request.tool||canonical(pair.request.params.arguments)!==canonical(call.request.arguments)||
         canonical(pair.response.result)!==canonical(call.response))unknown();
    }
  }
  for(const pair of pairs){
    if(pair.request.params.tool!=='tongxu_run_tests')continue;
    const callId=pair.request.params.callId;
    if(typeof callId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(callId))unknown();
    const directory=join(toolRoot,'tool-'+callId),call=json(join(operation,'calls',callId+'.json'));
    const expectedImage=turnImages.get(pair.request.params.turnId);
    const result=await inspect(directory,expectedImage?{...project,expectedImage}:project);
    if(call.request.callId!==callId||call.request.tool!=='tongxu_run_tests'||canonical(call.response)!==canonical(pair.response.result)||
       call.afterTreeSha256!==treeHash(result.tested)||canonical(JSON.parse(call.response.contentItems[0].text))!==canonical(projectModelTestResult(result.result)))unknown();
  }
  const expectedImage=formalRepairEnvironment(revisions??[])?.imageId,independent=expectedImage?{...project,expectedImage}:project;
  for(const [i,test] of tests.entries()){
    const directory=test.kind==='independent'?join(toolRoot,test.callId?'tool-'+test.callId:'formal-final'):
      join(root,test.kind==='ordinary'?'project-work-tests':'supplement-tests');
    if(test.directory!==directory||test.kind==='independent'&&canonical(test.project)!==canonical(independent)||
       expectedImage&&test.project.expectedImage!==expectedImage||
       test.callId&&!inspected.has(directory))unknown();
    const {result,tested}=await inspect(directory,test.project);
    if(files[join(directory,'result.json')]!==test.resultSha256||treeHash(tested)!==validation.treeSha256||
       result.passed!==(i!==tests.length-1||!failed))unknown();
    if(test.callId&&canonical(json(join(root,'reuse-test-runtime','connection.json')))!==
       canonical(json(join(directory,'runtime','probe','execution.json')).connection))unknown();
  }
  const absent:string[]=[];
  if(preserved&&!present(toolRoot))absent.push(toolRoot);
  else directories[toolRoot]=directoryNames(toolRoot);
  if(canonical(directories[toolRoot]??[])!==canonical([...inspected].filter(path=>path.startsWith(toolRoot+'/')).map(path=>path.slice(toolRoot.length+1)).sort())||
     ['project-work-tests','supplement-tests'].some(name=>present(join(root,name))!==inspected.has(join(root,name))))unknown();
  const final=join(operation,'final');
  if(preserved&&!present(final))absent.push(final);
  else scan(final,new Set());
  if((failed||preserved)&&directories[final]?.length)unknown();
  remember(project.testPlan);
  for(const test of tests)remember(test.project.testPlan);
  const native=project.nativeWorkingTree===true;
  const current=await tree(workspace,true,native),indexSha256=hash(fixedBytes(join(workspace,'.git/index')));
  if(treeHash(current)!==validation.treeSha256)unknown();
  const initial=native?json(join(root,'initial-tree.json')):null;
  if(initial&&treeHash(initial)!==grant.treeSha256)unknown();
  await checkRepairIndex(workspace,operation,initial?changedWorkspacePaths(initial,current,grant):[],current,undefined,native?'verify-matching':true,native);
  const lockSha256=hash(fixedBytes(present(lock)?lock:leaseArchive(lease)+'-lock.json'));
  const record={validation,H,indexSha256,lockSha256,files,directories,...(absent.length?{absent}:{}),...(recoveryOriginals?{recoveryOriginals}:{})};
  if(retained&&canonical(record)!==canonical(retained))unknown();
  const check=(released?:string)=>{
    if(absent.some(present))unknown();
    for(const [path,sha256] of Object.entries(files))if(hash(fixedBytes(path))!==sha256)unknown();
    for(const [path,names] of Object.entries(directories))if(canonical(directoryNames(path))!==canonical(names))unknown();
    assertFixedWorkspaceSnapshot(workspace,H,current,indexSha256,released?null:lease,native);
    if(released)archiveMatches(lease,released,lockSha256);
    else if(hash(fixedBytes(lock))!==lockSha256)unknown();
  };
  check(present(lock)?undefined:outcome??unknown());
  const proof=Object.freeze({record,check});verified.set(proof,hash(canonical(record)));
  return proof;
}
