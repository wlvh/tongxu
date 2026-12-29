import {replayVerification} from './formal-verification.js';
import {reviewSegment,reviewSegmentPath} from './formal-review-segments.js';
import {join} from 'node:path';
import {canonical} from './comparison.js';
import {hash} from './snapshot.js';
import {exists,gitReadOnly,processState,regular,tree,treeHash,changedWorkspacePaths,type Lease} from './repair-workspace.js';
import {bindProjectTestToCandidate,projectModelTestResult,type ProjectContract} from './project-repair.js';
import {readLatestProjectToolValidation} from './implementation-validation.js';
import {checkFormalWorkTests,effectiveFormalWorkTest,equivalentFormalWorkExecution} from './formal-project-work-tests.js';
import {formalRepairRevisions,formalRepairSupplementDefinition,readRepairInbox} from './formal-repair-inbox.js';
import {dualReviewDecision,formalDisagreements,isFormalCoverageFinding,validateFormalReview} from './formal-review-contract.js';
import {observeFormalFixClosure,formalFixFailureReason,formalTestController,type FormalFixTest,type FormalFixValidation} from './formal-fix-closure.js';
import {formalPeerSummary} from './formal-peer.js';
import type {FormalFrozenRequest} from './formal-review-host.js';
import type {FormalReviews} from './formal-review-store.js';
import type {RepairPlan} from './repair.js';

type Row=Record<string,any>;
type State=ReturnType<FormalReviews['state']>;
type Stage=ReturnType<FormalReviews['stage']>;
type TestPlan=Pick<RepairPlan,'workspace'|'candidate'>&{project:ProjectContract};
const unknown=():never=>{throw new Error('formal_fix_original_effect_unverified');};
export const formalFixOriginalControllerActive='formal_fix_original_controller_active';

export function formalFixRecordStages(stages:State['stages']){
  return stages.map((s:Stage)=>({
    key:s.stage.key,role:s.stage.role,result:s.returned?.result??null,inputSha256:s.stage.inputSha256,
    systemSha256:s.stage.systemSha256,originals:s.returned?.proof.originals??null
  }));
}

/** Read the original ended controller's effects when its last queue update was
 * lost. Only the fixed test obligations, returned turns and scoped originals
 * can establish a terminal result. This path cannot start any work. */
export async function recoverEndedFormalFix(records:FormalReviews,state:State){
  const request=state.request as FormalFrozenRequest,round=state.executionRound,prefix='round-'+round+'/';
  const key=(name:string)=>prefix+name;
  const root=join(request.directory,round===request.round?'project':'project-round-'+round);
  const workspace=join(root,'workspace'),operation=join(root,'operation');
  const originals:Record<string,string>={};
  const retain=(path:string,bytes:Buffer)=>{originals[path]=hash(bytes);};
  const read=async(path:string,limit?:number)=>{
    const bytes=await regular(path,limit);retain(path,bytes);return bytes;
  };
  const json=async(path:string,limit?:number)=>JSON.parse((await read(path,limit)).toString());
  const lease=JSON.parse((await regular(join(workspace,'.git','tongxu-writer.json'))).toString()) as Lease;
  if(lease.operation!==operation||lease.status!=='held')unknown();
  const controllers=(state.fixContinuations??[]).map((c:{controllerPid:number})=>c.controllerPid);
  for(const pid of new Set([lease.controllerPid,...controllers,formalTestController(state,lease)])){
    const controller=processState(pid);
    if(controller==='alive')throw new Error(formalFixOriginalControllerActive);
    if(controller!=='ended')unknown();
  }

  const {candidate,project:requested}=request;
  const plan=await json(join(root,'plan.json')) as RepairPlan;
  const {project}=plan;
  if(!project||plan.workspace!==workspace||plan.grant!==join(root,'grant.json')||
     plan.candidate.H!==candidate.H||plan.candidate.B!==candidate.H||plan.test!=='registered-project-tests-v1'||
     project.testPlan!==join(root,'test-plan.json')||project.testPlanSha256!==requested.testPlanSha256||
     canonical(project.sourceCandidate)!==canonical(requested.candidate)||
     canonical(project.materialPaths)!==canonical(requested.materialPaths)||canonical(project.protectedPaths)!==canonical(requested.protectedPaths)||
     canonical(project.generatedDirectories)!==canonical(requested.generatedDirectories)||project.contract!==requested.contract||
     project.projectFiles!==requested.projectFiles||project.materialView!==requested.materialView||
     project.nativeWorkingTree!==requested.nativeWorkingTree||
     canonical(await json(join(root,'request.json')))!==canonical({...requested,executionRoot:root})||
     hash(await read(join(root,'config.json')))!==request.configRef.sha256)unknown();
  let independentPlan:TestPlan={workspace,candidate:plan.candidate,project:plan.project!};

  const stages=state.stages as Stage[];
  const repaired=records.stage(state.operation,key('fix')),followup=stages.find(s=>s.stage.key===key('fix-supplement'));
  if(repaired.returned?.result.decision!=='repaired'||
     followup&&!['repaired','no_change','needs_owner','needs_evidence'].includes(followup.returned?.result.decision))unknown();
  const activeStage=followup??repaired,reportStage=followup?.returned?.result.decision==='repaired'?followup:repaired;
  const work=request.projectWork;
  const inbox=work?await readRepairInbox(request.directory,round,work,'before-repair',retain):[];
  const after=work?await readRepairInbox(request.directory,round,work,'after-repair',retain):[];
  if(!inbox||!after||!!after.length!==!!followup)unknown();
  const reviewKey=key('correctness-exchange'),peerReviewKey=key('impact-exchange');
  const report=(name:string,peer=false)=>{
    const result=records.stage(state.operation,name).returned?.result;
    return peer?result?.report:result;
  };
  const laneReports=(lane:'correctness'|'impact')=>{
    const pages=stages.filter(s=>s.stage.key.startsWith(key(lane+'-material-')));
    return [key(lane+'-initial'),...pages.map(s=>s.stage.key),key(lane+'-exchange')]
      .map(name=>validateFormalReview(report(name,lane==='impact'),candidate.H,request.material.sha256));
  };
  const correctnessReports=laneReports('correctness'),impactReports=laneReports('impact');
  const review=correctnessReports.at(-1)!,peerReview=impactReports.at(-1)!;
  const batch=dualReviewDecision(request,correctnessReports,impactReports,{round,stages}).batch??unknown();
  const exchanges=stages.filter(s=>s.returned&&/^fact-[1-3]$/.test(s.stage.key.slice(prefix.length))&&s.stage.key.startsWith(prefix));
  const exchangeRounds=exchanges.length;
  if(!exchangeRounds)unknown();
  const {fact,peer:assessed}=replayVerification(batch,request.focusedVerification===true,exchangeRounds,
    (name,second)=>report(key(name),second),request.carryAgreedGaps===true);
  const repairScope=records.checkedRepairScope(state.operation);
  if(!repairScope&&(formalDisagreements(fact,assessed).length||!fact.assessments.some(a=>a.decision==='confirmed')||
     fact.assessments.some(a=>a.decision==='needs_evidence'||isFormalCoverageFinding(a.id)&&a.decision==='confirmed'))||
     !records.originalStageInputIncludes(state.operation,repaired.stage.key,input=>
       input.stage==='authorized-repair'&&canonical(input.repairScope)===canonical(repairScope)&&canonical(input.batch)===canonical(batch)&&canonical(input.fact)===canonical(fact)&&
       canonical(input.assessed)===canonical(assessed)&&canonical(input.projectSupplements?.items??[])===canonical(inbox))||
     followup&&!records.originalStageInputIncludes(state.operation,followup.stage.key,input=>
       input.stage==='authorized-repair'&&canonical(input.repairScope)===canonical(repairScope)&&input.checkpoint==='after-original-repair'&&canonical(input.batch)===canonical(batch)&&
       canonical(input.previousRepair)===canonical(repaired.returned!.result)&&canonical(input.projectSupplements?.items)===canonical(after)))unknown();

  if(followup&&['needs_owner','needs_evidence'].includes(followup.returned!.result.decision)){
    // A blocked follow-up cannot attest to a tested fix. Recover only the
    // pre-follow-up snapshot, with no commit, test claim or publication.
    if(!request.nativePrimaryWorkspace||!project?.nativeWorkingTree||records.progressHistory(state.operation,'fix_record').length)unknown();
    const current=await tree(workspace,true,true),treeSha256=treeHash(current);
    const indexSha256=hash(await gitReadOnly(workspace,['ls-files','--stage','-z']));
    const initial=await json(join(root,'initial-tree.json')),grant=await json(plan.grant);
    if(!records.originalStageInputIncludes(state.operation,followup.stage.key,input=>
        input.previousTreeSha256===treeSha256&&input.previousIndexSha256===indexSha256))unknown();
    const preservedRepair={treeSha256,indexSha256,changedPaths:changedWorkspacePaths(initial,current,grant),report:repaired.returned!.result};
    const report=followup.returned!.result;
    const validation:FormalFixValidation={round,stage:followup.stage.key,reportStage:repaired.stage.key,
      lease,treeSha256,tests:[],preservedIndexSha256:indexSha256};
    const proof=await observeFormalFixClosure(state,validation,candidate.H,false,undefined,undefined,originals);
    return {proof,result:{candidate,report,preservedRepair,originalExecutionRetained:true,newModelInputs:0,
      status:report.decision==='needs_owner'?'owner_decision':'needs_evidence',review,peerReview,reviewKey,peerReviewKey,
      batchSha256:batch.sha256,exchangeRounds,synthesis:fact,
      ...(request.material.reviewPages?{verifiedPageQueue:request.pageQueue??2}:{})}};
  }
  const source=request.material.sourceEvidence as Row|undefined;
  const revisions=formalRepairRevisions(source?.adoptedProjectSupplements,[...inbox!,...after!]);
  const binding=state.recoveredProjectCombination!==undefined?state.recoveredProjectCombination:request.projectCombination;
  const criteria=binding?.criteria??binding?.source.criteria??source?.projectWorkCriteria??source?.combinationCriteria;
  const registeredWork=request.projectWorkTest;
  if(work&&binding===undefined||criteria&&registeredWork?.testPlanSha256!==criteria.testPlanSha256)unknown();
  if(registeredWork&&hash(await read(registeredWork.testPlan))!==registeredWork.testPlanSha256)unknown();
  const effective=await effectiveFormalWorkTest(registeredWork,revisions,root);
  if(effective.bytes&&(await read(effective.test!.testPlan)).toString()!==effective.bytes)unknown();
  const supplement=await formalRepairSupplementDefinition(independentPlan.project,
    join(root,'supplement-tests-'+hash(canonical(revisions)).slice(0,24)+'.json'),revisions);
  if(supplement&&(await read(supplement.project.testPlan)).toString()!==supplement.bytes)unknown();
  if(supplement&&effective.test)await checkFormalWorkTests(supplement.project,effective.test);
  if(supplement?.project.expectedImage)independentPlan={...independentPlan,project:{...independentPlan.project,expectedImage:supplement.project.expectedImage}};

  const tests:FormalFixTest[]=[];
  const readTest=async(kind:FormalFixTest['kind'],directory:string,project:ProjectContract,callId?:string)=>{
    const resultPath=join(directory,'result.json'),result=await json(resultPath,32*1024*1024);
    if(typeof result.passed!=='boolean')unknown();
    tests.push({kind,directory,project,resultSha256:originals[resultPath]!,...(callId?{callId}:{})});
    return result;
  };
  let finalTest=join(operation,'tests','formal-final'),callId:string|undefined;
  if(!await exists(finalTest)){
    if(!project?.projectFiles||project.generatedDirectories.length)unknown();
    const currentRound=state.stages.filter((s:Row)=>s.stage.key.startsWith('round-'+round+'/'));
    const native=reviewSegmentPath(join(request.directory,'round-'+round+'-correctness-initial'),reviewSegment(repaired,currentRound));
    const pairs=await json(join(native,'reconciled-tools.json'),32*1024*1024);
    const turns=new Set<string>([repaired,followup].flatMap(s=>s?[s.returned!.proof.native.turnId]:[]));
    const latest=await readLatestProjectToolValidation(operation,native,plan,undefined,{pairs,turns});
    finalTest=latest.directory;callId=latest.callId;
  }
  const independent=await readTest('independent',finalTest,independentPlan.project,callId);
  const verify=async(directory:string,plan:TestPlan,result:Row,independent=false)=>({
    directory,plan,tests:projectModelTestResult(result),binding:await bindProjectTestToCandidate(workspace,{...plan.candidate,H:fixed!.H1},result),
    ...(independent?{independent:true}:{})
  });
  const checkpoints=records.progressHistory(state.operation,'fix_record');
  if(checkpoints.length>1)unknown();
  // Progress includes the round's peer marker alongside the fix fields. The
  // original terminal stores that marker at the round and review record only.
  const checkpoint=checkpoints[0],{formalPeer:peerMarker,...savedFix}=checkpoint??{};
  const fixed=checkpoint?savedFix:null;

  let passed=independent.passed,workProof,supplementProof;
  if(passed&&effective.test){
    const directory=join(root,'project-work-tests');
    if(await exists(directory)){
      const ordinaryPlan:TestPlan={...independentPlan,project:{...independentPlan.project,...effective.test,projectFiles:true,
        generatedDirectories:effective.test.generatedDirectories??[]}};
      const ordinary=await readTest('ordinary',directory,ordinaryPlan.project);
      const connection=async(path:string)=>(await json(join(path,'runtime','probe','execution.json'))).connection;
      if(canonical(await connection(directory))!==canonical(await connection(finalTest)))unknown();
      passed=ordinary.passed;
      if(passed&&fixed)workProof=await verify(directory,ordinaryPlan,ordinary);
    }else{
      if(!registeredWork||!await equivalentFormalWorkExecution(registeredWork,{directory:finalTest,plan:independentPlan}))unknown();
      if(fixed)workProof=await verify(finalTest,independentPlan,independent,true);
    }
  }
  if(passed&&supplement){
    const directory=join(root,'supplement-tests'),plan={...independentPlan,project:supplement.project};
    const result=await readTest('supplement',directory,plan.project);
    passed=result.passed;
    if(passed&&fixed)supplementProof=await verify(directory,plan,result);
  }
  if(passed!==!!fixed)unknown();
  const validation:FormalFixValidation={round,stage:activeStage.stage.key,reportStage:reportStage.stage.key,
    lease,treeSha256:independent.candidateTreeSha256,tests};
  const common={candidate,originalExecutionRetained:true,newModelInputs:0};
  if(fixed){
    const {H1,reviewFixRecord}=fixed;
    const final=join(operation,'final'),intent=await json(join(final,'commit-intent-'+round+'.json'));
    const launch=await json(join(final,'git-commit-'+round,'launch.json'));
    const {binding}=await verify(finalTest,independentPlan,independent);
    const original=await read(join(final,'git-commit-'+round,'stdout.txt'));
    if(!/^[a-f0-9]{40}$/.test(H1)||H1===candidate.H||
       await gitReadOnly(workspace,['rev-list','--parents','-n','1',H1])!==H1+' '+candidate.H||
       launch.command!=='/usr/bin/git'||launch.cwd!==workspace||launch.status!=='launch_registered'||
       canonical(launch.args)!==canonical(['-c','core.hooksPath=/dev/null','-c','core.fsmonitor=false','-C',workspace,
        '-c','user.name=tongxu controlled repair runner','-c','user.email=runner@localhost','-c','commit.gpgSign=false',
        'commit','-m','fix: resolve verified formal PR findings'])||!original.length||
       intent.parent!==candidate.H||intent.treeSha256!==validation.treeSha256||intent.diffSha256!==hash(fixed.diff)||
       intent.changed&&canonical(intent.changed)!==canonical(fixed.changedPaths)||
       fixed.H0!==candidate.H||fixed.B!==candidate.B||fixed.target!==candidate.target||fixed.workspace!==workspace||
       fixed.actualPublished!==false||fixed.sessionId!==reportStage.returned!.proof.native.sessionId||
       fixed.threadId!==reportStage.returned!.proof.native.threadId||canonical(fixed.report)!==canonical(reportStage.returned!.result)||
       canonical(peerMarker)!==canonical(formalPeerSummary(request))||
       canonical(reviewFixRecord.formalPeer)!==canonical(peerMarker)||
       hash(canonical(reviewFixRecord))!==fixed.recordSha256||canonical(reviewFixRecord.candidate)!==canonical(candidate)||
       canonical(reviewFixRecord.stages)!==canonical(formalFixRecordStages(state.stages))||reviewFixRecord.H2!==H1||
       canonical(reviewFixRecord.testCandidateBinding)!==canonical(binding)||canonical(fixed.testCandidateBinding)!==canonical(binding)||
       reviewFixRecord.independentTestCallId!==callId||canonical(reviewFixRecord.registeredTests)!==canonical(fixed.tested)||
       canonical(fixed.tested)!==canonical(projectModelTestResult(independent))||
       canonical(reviewFixRecord.projectWorkVerification)!==canonical(workProof)||
       canonical(reviewFixRecord.supplementVerification)!==canonical(supplementProof))unknown();
    const proof=await observeFormalFixClosure(state,validation,H1,false,undefined,undefined,originals);
    return {proof,result:{...common,status:repairScope?'needs_evidence':'awaiting_publication',fix:fixed,review,peerReview,reviewKey,peerReviewKey,
      ...(repairScope?{repairScope,reason:'formal_local_repair_evidence_outstanding'}:{}),
      batchSha256:batch.sha256,exchangeRounds,synthesis:fact,
      ...(request.material.reviewPages?{verifiedPageQueue:request.pageQueue??2}:{})}};
  }
  const proof=await observeFormalFixClosure(state,validation,candidate.H,true,undefined,undefined,originals);
  const failed=tests.at(-1)!;
  return {proof,result:{...common,status:'fix_validation_failed',reason:formalFixFailureReason(validation),
    reviewKey:reportStage.stage.key,report:reportStage.returned!.result,
    validation:{kind:failed.kind,testPlanSha256:failed.project.testPlanSha256,
      testedTreeSha256:validation.treeSha256,resultSha256:failed.resultSha256}}};
}
