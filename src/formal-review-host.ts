import {verifiedWriterChecks} from './formal-review-writer.js';
import {confirmFixContinuation} from './formal-review-resume.js';
import {dispatchedReviewStage,reviewSegment,reviewSegmentPath} from './formal-review-segments.js';
import {formalReviewWait} from './formal-review-wait.js';
import {observeFormalSubscription,checkOriginalBilling,SubscriptionInspectionError} from './formal-subscription.js';
import {reviewOutputBytes} from './implementation-capture.js';
import {readFormalSource,readFormalMaterialPage,type ReviewPageQueue} from './formal-review-material.js';
import {selectedProviderOptions} from './ai-settings.js';
import {assertRepairNotRevoked,readRejectedFormalReview,readRepairSession,BoundedCodexSession,findingSchema,nativeProjectInput,nativeCaptureFileLimit} from './repair-native.js';
import type {ExtraCliSession} from './additional-cli.js';
import {checkCapture} from './live-process.js';
import {mkdir,readdir,writeFile} from 'node:fs/promises';
import {readFileSync,renameSync,lstatSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {canonical} from './comparison.js';
import {hash,privateDirectory} from './snapshot.js';
import {writeFixed} from './project-work-runtime.js';
import {DockerRuntime} from './docker-sandbox.js';
import {proveUnstartedHistoricalWork} from './formal-candidate-evidence.js';
import {QueueStore} from './queue-store.js';
import {OwnerSourceTransportFailure,readOwnerSource,type OwnerObservation} from './authority-source.js';
import {prepareResourceRequest,resourceAction} from './resource-claims.js';
import {resourceRequestHash,type ResourceRequest} from './resource-contract.js';
import type {ActionRequest} from './authority-contract.js';
import type {FormalReviews,FormalStage} from './formal-review-store.js';
import {observeRepeatedPeer,observeRepeatedInitialReview,observeInterruptedAgyPermission,observeInterruptedFormalReview,proveInvalidFormalReview,proveRefusedFormalReview,proveUnsentFormalReviewer,readClosedAgyReplyWithoutJudgment,retainReturnedAgyInitial,retainReturnedReviewLane,verifyCaptureGap} from './formal-capture-gap.js';
import type {DualReviewPrompts} from './formal-dual-review.js';
import type {FormalRoundHost,OwnedFormalFact} from './formal-review.js';
import {supplementPlanBytes,readRepairInbox,freezeRepairInbox,formalRepairSupplementPlan,formalRepairRevisions,type AdoptedRepairRevision,type FormalProjectWork,type ReadRepairInbox,type FormalRepairInboxItem,type RepairCheckpoint} from './formal-repair-inbox.js';
import type {RepairPlan} from './repair.js';
import {regular,exists,tree,treeHash,git,gitReadOnly,checkRepairIndex,acquireWorkspace,releaseWorkspace,RepairTools,commitScopedCandidate,processState,ownedProcessGroupEnded,type Grant,type Lease} from './repair-workspace.js';
import {prepareProjectRepair,testProject,continueProjectTest,projectTestPlan,projectModelTestResult,bindProjectTestToCandidate,reconcileProjectTests,type ProjectRequest,type ProjectContract} from './project-repair.js';
import {readFailedValidationTests,readLatestProjectToolValidation} from './implementation-validation.js';
import type {FormalCombinationBinding} from './project-work.js';
import {checkFormalWorkTests,effectiveFormalWorkTest,equivalentFormalWorkExecution,type FormalWorkTest,type FormalWorkVerification} from './formal-project-work-tests.js';
import {returnedRepairStages,inspectInterruptedFix,formalTestController,formalFixFailureReason,observeFormalFixClosure,inspectPreparedFixTest,type FormalFixClosureProof,type FormalFixTest,type FormalFixValidation} from './formal-fix-closure.js';
import {formalFixOriginalControllerActive,formalFixRecordStages,recoverEndedFormalFix} from './formal-fix-recovery.js';
import {closedFormalCodexPeer,formalPeerIsAgy,formalPeerNative,formalPeerSummary,type FormalPeerMode,type FormalPeerSystems} from './formal-peer.js';
type Row=Record<string,any>;
// An explicit null combination marks a verified direct work delivery. Older
// work-associated requests omit it and must recover their original binding.
export type FormalFrozenRequest={kind:'tongxu-formal-pr-review';id:string;entry:string;item:string;round:number;previousOperation:string|null;candidate:FormalStage['candidate'];executionKind:'fixture'|'native_capture';workSha256:string;directory:string;material:FormalRoundHost['material'];config:FormalRoundHost['config'];configRef:{path:string;sha256:string};prompts:{prompts:FormalRoundHost['systems'];promptAssemblies:Row};project:ProjectRequest;authorization:{receive:string;implement:string;test:string};budgets:Array<{phase:'analysis'|'fix'|'candidate';ledgerId:string;resourceRef:string;unit:string;quantity:number}>;aiSelections:Row;peerMode?:FormalPeerMode;nativePeerWorkspace?:true;agyResponseHeader?:true|2;agyLocalEvidence?:true;nativePrimaryWorkspace?:{restriction?:'read-only'|'workspace-write'};nativePrimaryLocalEvidence?:true|'batched';verifyReviewCoverage?:true;focusedVerification?:true;carryAgreedGaps?:true;stagedAcceptance?:true;effectiveSystems?:FormalPeerSystems;pageQueue?:ReviewPageQueue;workflowReview?:DualReviewPrompts;workbenchProject?:{account:number;repository:number;fullName:string};projectWork?:FormalProjectWork;projectCombination?:FormalCombinationBinding|null;supplementVerification?:Row;projectWorkTest?:FormalWorkTest;projectWorkVerification?:FormalWorkVerification;historicalWorkRevalidation?:true;historicalWorkTestSource?:string};

/** A host for one original operation. Every native turn, registered test and
 * atomic write passes the same authority/claim/source/stop consumers. */
export class QueueFormalRoundHost implements FormalRoundHost{
 readonly directory:string;readonly round:number;readonly material:FormalRoundHost['material'];readonly config:FormalRoundHost['config'];readonly systems:FormalRoundHost['systems'];readonly aiSelections:Row;
 readonly dual:{gpt?:BoundedCodexSession;kimi?:ExtraCliSession;codexPeer?:BoundedCodexSession;
   continuation?:import('./formal-review-resume.js').ReviewContinuation}={};
 private dualFixPeerCheck?:()=>void;
 private reopened=false;
 private correctionIntent?:string;
 allowsVerifiedRepair(){
   return this.request.project.authorization.allowRepair===true&&this.request.project.authorization.maxRepairRounds>0&&
     !!this.request.authorization.implement&&!!this.request.authorization.test;
 }
 async openVerifiedRepair(){
   if(!this.allowsVerifiedRepair())throw new Error('formal_fix_authority_required');
   this.accepting();
   await this.live();
   await this.sources([this.request.authorization.receive]);
   this.accepting();
   return this.records().openVerifiedRepair(this.operation,this.observations);
 }
 private checkCombination?:(()=>void)&{workTest?:FormalWorkTest};
 private observations:OwnerObservation[]=[];private active?:FormalStage;private fact:OwnedFormalFact|null=null;private gate?:RepairTools;private plan?:RepairPlan;private readCalls=0;private readBytes=0;private tests=0;private projectPromise?:Promise<RepairTools>;
 private projectPlanPromise?:ReturnType<QueueFormalRoundHost['prepareProjectPlan']>;
 private repairImage?:string;
 private finalFixValidation?:FormalFixValidation;
 constructor(readonly q:QueueStore,readonly operation:string,readonly request:FormalFrozenRequest,private live:()=>Promise<void>,private accepting:()=>void,round=request.round,private refreshCombination?:()=>Promise<(()=>void)&{workTest?:FormalWorkTest}>){this.directory=request.directory;this.round=round;this.material=request.material;this.config=request.config;this.systems=request.prompts.prompts;this.aiSelections=request.aiSelections;}
 private records(){return this.q.formalReviews();}
 ownsDual(){return !!(this.dual.gpt||this.dual.kimi||this.dual.codexPeer);}
 async closeDual(){
  const {gpt,kimi,codexPeer}=this.dual;
  delete this.dual.gpt;delete this.dual.kimi;delete this.dual.codexPeer;delete this.dual.continuation;delete this.pageContinuation;
  const closed=await Promise.allSettled([gpt?.close(),kimi?.close(),codexPeer?.close()]);
  for(const result of closed)if(result.status==='rejected')throw result.reason;
 }
 retainDual(){
  if(!this.ownsDual()||this.dual.gpt&&!this.dual.gpt.canContinueTurn()||
     this.dual.codexPeer&&!this.dual.codexPeer.canContinueTurn()||this.dual.kimi&&(this.dual.kimi.rpc.failure||this.dual.kimi.rpc.exit))return false;
  const state=this.records().state(this.operation);
  return !state.stopped&&!state.terminal&&!this.roundStages(state).some(s=>s.dispatched&&!s.returned||s.stage.role==='fix'&&s.dispatched);
 }
 private roundStages(state:ReturnType<ReturnType<QueueStore['formalReviews']>['state']>){
  return (state.stages as ReturnType<FormalReviews['stage']>[]).filter(s=>s.stage.key.startsWith('round-'+this.round+'/'));
 }
 private projectRoot(){return join(this.directory,this.round===this.request.round?'project':'project-round-'+this.round);}
 private async verifyEndedReviewWorkspace(){
  const root=this.projectRoot();
  if(!await exists(root))return null;
  const workspace=join(root,'workspace'),operation=join(root,'operation'),grantPath=join(root,'grant.json');
  const plan=JSON.parse((await regular(join(root,'plan.json'))).toString()) as RepairPlan;
  if(!plan.project||plan.workspace!==workspace||plan.grant!==grantPath||
     plan.candidate.H!==this.request.candidate.H||canonical(plan.project.sourceCandidate)!==canonical(this.request.project.candidate)||
     plan.project.testPlanSha256!==this.request.project.testPlanSha256)throw new Error('formal_dual_replacement_workspace_unresolved');
  const lock=join(workspace,'.git','tongxu-writer.json');
  const lease=await exists(lock)?JSON.parse((await regular(lock)).toString()) as Lease:null;
  if(lease&&(lease.operation!==operation||lease.status!=='held'||processState(lease.controllerPid)!=='ended'))throw new Error('formal_dual_replacement_writer_unresolved');
  await reconcileProjectTests(operation,plan.project);
  const grant=JSON.parse((await regular(grantPath)).toString()) as Grant,current=await tree(workspace,true,plan.project.nativeWorkingTree===true);
  if(grant.H!==plan.candidate.H||treeHash(current)!==grant.treeSha256||await git(workspace,['rev-parse','HEAD'])!==grant.H)
    throw new Error('formal_dual_replacement_workspace_unresolved');
  await checkRepairIndex(workspace,operation,[],current,undefined,true);
  return {workspace,lease,H:grant.H,treeSha256:grant.treeSha256};
 }
 private async observeEndedDual(onlyInterruptedPage?:string){
  const state=this.records().state(this.operation);
  const stages=this.roundStages(state);
  const first=stages.length===1&&!!onlyInterruptedPage&&onlyInterruptedPage.endsWith('/correctness-initial')&&
    stages[0]!.stage.key===onlyInterruptedPage&&stages[0]!.dispatched&&!stages[0]!.returned;
  if(!state.request.workflowReview||this.ownsDual()||!first&&!stages.some(s=>s.returned)||
     stages.some(s=>s.dispatched&&(!s.returned&&s.stage.key!==onlyInterruptedPage||s.stage.role==='fix')))throw new Error('formal_dual_replacement_not_verified');
  const ended=[];
  for(const [initial,lane,method] of [
    ['correctness-initial','reviewer','turn/start'],
    ['impact-initial','verifier_impact',this.request.peerMode?'turn/start':'session/prompt'],
  ] as const){
    const original=stages.find(s=>s.stage.key==='round-'+this.round+'/'+initial);
    const returned=stages.filter(s=>s.stage.role===lane&&s.returned&&
      !(onlyInterruptedPage&&s.returned.proof.originals['source-continuation.json']));
    if(!original){if(returned.length)throw new Error('formal_dual_replacement_capture_changed');continue;}
    const directory=original.stage.directory;
    if(!await exists(directory)){if(returned.length)throw new Error('formal_dual_replacement_capture_changed');continue;}
    await checkCapture(directory);
    const bytes=await regular(join(directory,'process.json')),process=JSON.parse(bytes.toString());
    const exit=await regular(join(directory,'exit.json')),capture=await regular(join(directory,'capture-status.json'));
    if(process.status!=='spawn_attempted'||processState(process.pid)!=='ended'||!Number.isFinite(Date.parse(JSON.parse(exit.toString()).at)))throw new Error('formal_dual_replacement_process_unresolved');
    if(lane==='reviewer'&&this.request.nativePrimaryWorkspace&&!ownedProcessGroupEnded(process.pid))
      throw new Error('formal_native_primary_process_group_active_or_unknown');
    if(lane==='verifier_impact'&&this.request.nativePeerWorkspace&&!ownedProcessGroupEnded(process.pid))
      throw new Error('formal_native_peer_process_group_active_or_unknown');
    const stdin=await regular(join(directory,'stdin.ndjson'),24*1024*1024),stdout=await regular(join(directory,'stdout.ndjson'),reviewOutputBytes);
    const pendingInOriginal=lane==='verifier_impact'?
      !!original.returned?.proof.firstPeer||!!(onlyInterruptedPage&&/\/impact-(?:material-[1-9]\d*|[0-3](?:-part-[2-4])?)$/.test(onlyInterruptedPage)&&
        stages.at(-1)?.dispatched&&(stages.at(-1)?.dispatch?.segment??0)===0)||!!(onlyInterruptedPage===original.stage.key&&original.dispatched&&!original.returned):(first||!!original.returned?.proof.followupSha256||
      !!onlyInterruptedPage&&onlyInterruptedPage!=='verified-repair'&&
      state.closedBeforeReport&&
      !stages.some(s=>s.stage.role===lane&&s.returned?.proof.originals['source-continuation.json']));
    if(stdin.toString().split('\n').filter(line=>line&&JSON.parse(line).method===method).length!==returned.length+Number(pendingInOriginal))throw new Error('formal_dual_replacement_dispatch_unresolved');
    for(const stage of returned){
      const originals=stage.returned!.proof.originals;
      for(const [name,wire] of [['process.json',bytes],['stdin.ndjson',stdin],['stdout.ndjson',stdout]] as const){
        const saved=originals[name];
        if(!saved||saved.bytes>wire.length||hash(wire.subarray(0,saved.bytes))!==saved.sha256)throw new Error('formal_dual_replacement_capture_changed');
      }
    }
    if(lane==='verifier_impact'&&this.request.peerMode&&returned.length)
      await closedFormalCodexPeer(directory,returned.at(-1)!.returned!,this.request);
    ended.push({directory,processSha256:hash(bytes),exitSha256:hash(exit),captureSha256:hash(capture),stdinSha256:hash(stdin),stdoutSha256:hash(stdout)});
  }
  const workspace=await this.verifyEndedReviewWorkspace();
  return {stages,ended,workspace};
 }
 // A registered but unsent page has an exact next input. For a sent
 // analysis turn the independent native histories must also prove interruption.
 async endedReviewBeforePage(){
   if(this.ownsDual()||!this.request.nativePrimaryWorkspace||!this.request.nativePeerWorkspace||!formalPeerIsAgy(this.request))
     return null;
   const state=this.records().state(this.operation);
   this.correctionIntent=state.correctionOpening?.authorityIntent;
   if(state.repairOpening&&!state.terminal){
     this.reopened=true;
     await this.refresh();
     const all=this.roundStages(state);
     if(all.some(s=>s.stage.role==='fix'||s.stage.key.endsWith('/repair-scope')))
       throw new Error('formal_original_sent_or_unknown_no_resend');
     const original=await this.observeEndedDual('verified-repair');
     if(original.ended.length!==2||!original.workspace||original.workspace.lease)throw new Error('formal_resume_original_changed');
     await (this.projectPlanPromise=this.prepareProjectPlan(true));
     return {...original,repair:state.repairOpening};
   }
   if(!state.canResumeReviewPage)return null;
   await this.refreshReviewInput(this.roundStages(state).at(-1)!.stage,true);
   const last=this.roundStages(state).at(-1)!;
   const writerCheck=!last.dispatched&&(last.stage.key.endsWith('/repair-scope')||last.stage.key.endsWith('/correctness-exchange')||/\/fact-[1-3]$/.test(last.stage.key));
   const original=await this.observeEndedDual(last.dispatched||writerCheck?last.stage.key:undefined);
   const first=last.stage.key.endsWith('/correctness-initial');
   if(original.ended.length!==(first?1:2)||!original.workspace||original.workspace.lease)throw new Error('formal_resume_original_changed');
   if(first){
     const executable=this.aiSelections.reviewer?.executable??this.config.codexExecutable;
     const segment=last.dispatch?.segment??0;
     const capture=segment?await observeRepeatedInitialReview(this.directory,dispatchedReviewStage(last),original.workspace.workspace,executable,segment):
       await observeInterruptedFormalReview(this.directory,last.stage,original.workspace.workspace,executable);
     await this.refreshReviewInput(last.stage,true);
     await (this.projectPlanPromise=this.prepareProjectPlan(true));
     return {...original,repair:null,first:capture};
   }
   if(last.stage.key.endsWith('/impact-initial')&&last.dispatched&&!last.returned){
     const workspace=join(this.directory,'round-'+this.round+'-impact-project-worktree');
     const executable=this.aiSelections.verifier_impact!.executable;
     const firstPeer=last.dispatch?.segment?
       await observeRepeatedPeer(this.directory,dispatchedReviewStage(last),workspace,executable,last.dispatch.segment):
       await observeInterruptedAgyPermission(this.directory,last.stage,workspace,executable,this.request.agyLocalEvidence);
     if(firstPeer.reason!=='formal_agy_permission_interrupted')throw Error('formal_resume_original_changed');
     await this.refreshReviewInput(last.stage,true);
     await (this.projectPlanPromise=this.prepareProjectPlan(true));
     return {...original,repair:null,firstPeer};
   }
   await (this.projectPlanPromise=this.prepareProjectPlan(true));
   return {...original,repair:null,deadlineOrAuthority:state.closedBeforeReport,
     ...(state.canConfirmCorrection?{correction:state.correctionOpening.source as import('./formal-review-segments.js').VerificationCorrection}:{})};
 }
 async closeEndedInitialReview(){
  const state=this.records().state(this.operation);
  if((!state.canCloseExpiredDual&&!state.canCloseUnsentPeer&&!state.canCloseSourceInterruptedReview)||this.ownsDual())
   throw new Error('formal_expired_analysis_closeout_unverified');
  const {ended,workspace}=await this.observeEndedDual();
  if(ended.length!==(state.canCloseUnsentPeer?1:2)||workspace?.lease||
     (state.canCloseUnsentPeer||state.canCloseSourceInterruptedReview)&&!workspace)
   throw new Error('formal_expired_analysis_closeout_unverified');
  await this.phaseEnded('analysis',this.round);
  const rechecked=await this.observeEndedDual();
  if(canonical(rechecked.ended)!==canonical(ended)||canonical(rechecked.workspace)!==canonical(workspace))
   throw new Error('formal_expired_analysis_closeout_unverified');
  return this.records().closeEndedInitialReview(this.operation,ended,workspace);
 }
 async replaceEndedDual(){
  await this.refresh();
  const {stages,ended,workspace}=await this.observeEndedDual();
  let state=this.records().state(this.operation);
  if(!state.resourcesSettled){
    await this.phaseEnded('analysis',this.round);
    state=this.records().state(this.operation);
  }
  if(!state.resourcesSettled)throw new Error('formal_dual_replacement_resources_unresolved');
  await this.refresh();
  if(workspace?.lease)await releaseWorkspace(workspace.workspace,workspace.lease,'ended_formal_review_replaced',true);
  return this.records().replaceEndedDual(this.operation,this.round,stages.map(s=>s.stage.key),ended,workspace,this.observations);
 }
 private observingOwner=new Map<string,Promise<void>>();
 // Only observeSentReview can use these original observations. They keep
 // their actual readAt, profile, grant and lifetime. No effect sees them.
 private transportInterrupted=new Map<string,OwnerObservation>();
 ownerObservationInterval(){
  return Math.floor(this.q.authority().configuration().profile.maxObservationAgeMs/2);
 }
 async renewOwnerSources(){
  if(this.observations.length||this.transportInterrupted.size)await this.sources(this.active?[this.active.authorization]:[]);
 }
 private sources(additional:string[]){
  const grants=[...new Set([this.request.authorization.receive,...additional])].sort(),key=canonical(grants);
  const pending=this.observingOwner.get(key);
  if(pending)return pending;
  const read=this.readOwnerSources(grants).finally(()=>this.observingOwner.delete(key));
  this.observingOwner.set(key,read);
  return read;
 }
 private async readOwnerSources(grants:string[]){
  const authority=this.q.authority(),{profile}=authority.configuration(),refs=new Map<string,ReturnType<typeof authority.sourceRequests>[number]>();
  for(const grant of grants)for(const ref of authority.sourceRequests(grant))refs.set(ref.proposalSha256,ref);
  const root=join(this.directory,'authority-'+randomUUID());
  const retryRoot=join(this.directory,'authority-'+randomUUID());
  const started=Date.now();
  await mkdir(root,{recursive:true,mode:0o700});
  const readings=await Promise.allSettled([...refs.values()].map(ref=>
     readOwnerSource(profile,ref.proposalSha256,ref.commentId,join(root,ref.proposalSha256),this.request.nativePrimaryWorkspace?async()=>{
       await mkdir(retryRoot,{recursive:true,mode:0o700});
       return join(retryRoot,ref.proposalSha256);
     }:undefined)));
  const current=new Map(this.observations.map(observation=>[observation.proposalSha256,observation]));
  for(const [index,ref] of [...refs.values()].entries()){
   const result=readings[index]!,id=ref.proposalSha256,prior=current.get(id)??this.transportInterrupted.get(id);
   if(result.status==='rejected'){
    if(prior&&Date.parse(prior.readAt)>started)continue;
    current.delete(id);
    if(result.reason instanceof OwnerSourceTransportFailure&&prior&&prior.commentId===ref.commentId)
     this.transportInterrupted.set(id,prior);
    else this.transportInterrupted.delete(id);
   }else if(!prior||Date.parse(prior.readAt)<=Date.parse(result.value.readAt)){
    this.transportInterrupted.delete(id);
    current.set(id,result.value);
   }
  }
  this.observations=[...current.values()];
  const failure=readings.find(result=>result.status==='rejected');
  if(failure?.status==='rejected')throw failure.reason;
 }
 // A failed GET before an additional read has no send intent. Wait with
 // the native sessions open. No previous observation can authorize a send.
 async refreshReviewInput(stage:FormalStage,closed=false){
   return this.waitForReviewSource(stage.key,stage,[],closed);
 }
 private async waitForReviewSource(key:string,stage?:FormalStage,additional:string[]=[],closed=false){
   const initial=key.endsWith('-initial');
   const resumingFirst=initial&&stage?.role==='reviewer'&&(closed||this.dual.continuation?.first===true);
   const beforeFirst=initial&&stage?.role==='reviewer'&&(!!this.retainedPrimary||resumingFirst);
   const resumingPeer=initial&&stage?.role==='verifier_impact'&&(closed||!!this.dual.continuation);
   const continuingPeer=!!this.dual.continuation&&'aborted' in this.dual.continuation&&!!this.dual.continuation.aborted&&
     key===this.dual.continuation.summary.next;
   const retryGate=!!this.retainedPrimary||resumingFirst||resumingPeer||!!this.dual.continuation;
   if(!this.request.workflowReview||stage?.role==='fix'||initial&&!retryGate||(!closed&&!this.ownsDual())||
      !this.request.nativePrimaryWorkspace||!beforeFirst&&!this.roundStages(this.records().state(this.operation)).some(s=>s.returned))
     return this.refresh(stage,additional);
   const deadline=Date.now()+this.config.timeoutMs;
   let waiting=false;
   for(;;){
     try{
       await this.refresh(stage,additional);
       if(waiting&&stage&&!closed)this.activate(stage);
       return;
     }catch(error){
       if(!(error instanceof Error)||Date.now()>=deadline)throw error;
       const records=this.records(),state=records.state(this.operation),source=records.currentSource(this.request.item);
       const network=['formal_live_source_incomplete','github_connection_unavailable','github_read_cancelled',
         'source_tick_controller_active','publication_http_timeout',...(retryGate?['publication_http_response_unknown']:[])].includes(error.message)||
         retryGate&&error instanceof OwnerSourceTransportFailure;
       const pendingSource=source.observationPending&&['formal_candidate_no_longer_current',
         'authority_current_candidate_or_scope_mismatch'].includes(error.message);
       if(!network&&!pendingSource||state.stopped||state.terminal||!source.current&&!source.observationPending)
         throw error;
       this.accepting();
       const pending=this.roundStages(state).find(s=>s.stage.key===key);
       if(stage&&!pending||pending?.dispatched&&!closed&&!resumingPeer&&!continuingPeer&&!this.dual.continuation?.interrupted||pending?.returned)throw error;
       if(!waiting&&!closed)this.progress('waiting_for_source',{reason:error.message,stage:key,noNewInput:true});
       waiting=true;
       await new Promise(resolve=>setTimeout(resolve,Math.min(1000,Math.max(1,deadline-Date.now()))));
     }
   }
 }
 private returnedTestOnly=false;
 private subscription?:Awaited<ReturnType<typeof observeFormalSubscription>>;
 private readingSubscription?:Promise<Awaited<ReturnType<typeof observeFormalSubscription>>>;
 private needsSubscriptionCheck(){
   return this.request.executionKind==='native_capture'&&!!this.request.workflowReview&&!!this.request.nativePrimaryWorkspace;
 }
 // An explicit retry can take one new observation after a blocked one.
 // Never poll a missing billing control inside a single run.
 retrySubscription(){
   if(this.subscription?.receipt.problem)this.subscription=undefined;
 }
 private async ensureSubscription(){
   if(!this.needsSubscriptionCheck())return;
   if(!this.subscription||Date.now()>=this.subscription.renewAt){
     const check=()=>{
       this.accepting();
       this.records().check(this.operation,this.observations);
     };
     const {workSha256,existingCredits}=this.records().state(this.operation);
     const permission=existingCredits?{round:this.round,approval:existingCredits}:undefined;
     const scope=workSha256===this.request.workSha256?this.request:{...this.request,workSha256};
     this.readingSubscription??=observeFormalSubscription(this.operation,scope,check,permission).then(proof=>{
       check();
       this.records().subscriptionObserved(this.operation,proof.receipt);
       return proof;
     }).finally(()=>{this.readingSubscription=undefined;});
     this.subscription=await this.readingSubscription;
   }
   this.subscription.assertCurrent();
 }
 // The real Codex process must independently report the same subscription.
 verifySubscription=(account:Row,config:Row,usage:Row)=>{
   if(!this.needsSubscriptionCheck())return;
   if(!this.subscription)throw Error('formal_billing_boundary_unavailable');
   try{this.subscription.verifyLive(account,config,usage);}
   catch(error){this.subscription=undefined;throw error;}
 };
 async refresh(stage?:FormalStage,additional:string[]=[],purpose:'review'|'registered-test'='review'){
  this.accepting();
  if(this.records().state(this.operation).stopped)throw new Error('formal_stopped');
  await this.live();
  this.records().check(this.operation);
  const age=await checkOriginalBilling(this.request).catch(error=>{
    if(!this.needsSubscriptionCheck())throw error;
    throw new SubscriptionInspectionError(error);
  });
  const testOnly=stage?.role==='test'||this.returnedTestOnly||purpose==='registered-test';
  if(!testOnly&&!this.needsSubscriptionCheck()&&age>86400000)throw new Error('formal_billing_boundary_unavailable');
  for(const ref of this.config.allowedInstructionSources)if(hash(await regular(ref.path))!==ref.sha256)throw new Error('instruction_source_changed');
  await this.sources(stage?[stage.authorization,...additional]:additional);this.accepting();this.records().check(this.operation,this.observations);
  if(!testOnly)try{await this.ensureSubscription();}catch(error){
    // A stop or authority change during a slow read takes precedence.
    this.accepting();this.records().check(this.operation,this.observations);
    throw new SubscriptionInspectionError(error);
  }
  if(stage){for(const r of stage.resources){const state=this.q.resources().status(resourceRequestHash(r));if(state.state!=='prepared_not_sent'&&state.state!=='refused')await resourceAction(this.q.directory,resourceRequestHash(r),'lookup',r.role);}this.records().checkStage(this.operation,stage.key,this.observations);}
  if(this.refreshCombination){
   this.checkCombination=undefined;
   this.checkCombination=await this.refreshCombination();
   this.checkCombination();
  }
 }
 async original(key:string,input:string,system:string){let s;try{s=this.records().stage(this.operation,key);}catch(error){if((error as Error).message==='formal_original_stage_required')return null;throw error;}if(s.stage.inputSha256!==hash(input)||s.stage.systemSha256!==hash(system)||s.stage.materialSha256!==this.material.sha256)throw new Error('formal_original_input_is_fixed');if(s.returned){if(this.request.workflowReview&&s.stage.role==='verifier_impact'&&!formalPeerNative(this.request,s.returned.proof.native))throw new Error('formal_original_impact_capture_unbound');return s.returned.proof.native?{...s.returned.proof.native,...(s.stage.role==='verifier_impact'?s.returned.result:{report:s.returned.result})}:s.returned.result;}if(s.dispatched)throw new Error('formal_original_sent_or_unknown_no_resend');return null;}
 private action(phase:'analysis'|'fix'|'candidate',test=false,testPlanSha256=this.request.project.testPlanSha256):ActionRequest{const source=this.records().currentSource(this.request.item),adoption=this.q.authority().forScope(source.context.scope.id,{item:this.request.item,target:this.request.candidate.target}).currentAdoption;if(!adoption)throw new Error('formal_adopted_scope_required');const body=(this.q.authority().inspectRecordedDecision(adoption).proposal as Row).body;
  const projectFiles=this.request.project.projectFiles&&(phase==='fix'||test);
  const paths=projectFiles||phase==='analysis'&&!test?[]:test?this.request.project.materialPaths:this.request.project.allowedPaths;
  return {schemaVersion:1,scopeId:source.context.scope.id,scopeVersion:source.context.scope.version,scopeBodySha256:hash(canonical(body)),repository:this.request.candidate.repository,target:this.request.candidate.target,item:this.request.item,candidate:{H:this.request.candidate.H,B:this.request.candidate.B,subjectSha256:null},action:test?'test':phase==='analysis'?'receive':'implement',paths,...(projectFiles?{projectFiles:true as const}:{}),resourceRefs:this.request.budgets.filter(b=>b.phase===phase).map(b=>b.resourceRef),formalWorkSha256:this.records().state(this.operation).workSha256,...(test?{payloadSha256:testPlanSha256}:{})};
 }
 private intent(phase:string){
  if(phase==='analysis'&&!this.reopened){
    const intent=this.correctionIntent??this.records().state(this.operation).correctionOpening?.authorityIntent;
    if(intent)return intent as string;
  }
  if(this.reopened&&phase==='analysis')phase='verified-repair-scope';return 'fr-'+hash(canonical(this.round===this.request.round?[this.operation,phase]:[this.operation,this.round,phase])).slice(0,48);}
 private async claimStageResources(resources:ResourceRequest[]){
  for(const request of resources){
   const state=await prepareResourceRequest(this.q.directory,Buffer.from(canonical(request)),request.role);
   if(state.state==='prepared_not_sent')await resourceAction(this.q.directory,state.id,'claim',request.role);
  }
 }
 async prepare(key:string,role:FormalStage['role'],input:string,system:string,phase:'analysis'|'fix'|'candidate',testPlanSha256?:string){
  const existing=this.records().state(this.operation).stages.find((s:Row)=>s.stage.key===key) as ReturnType<FormalReviews['stage']>|undefined;
  if(existing){
   const {stage,dispatched,returned}=existing;
   if(stage.inputSha256!==hash(input)||stage.systemSha256!==hash(system))throw new Error('formal_original_input_is_fixed');
   if(!dispatched&&!returned&&stage.resources.length&&!await exists(stage.directory)){
    const resources=this.q.resources();
    const unsent=stage.resources.filter(request=>{
     const status=resources.preparedStatus(resourceRequestHash(request));
     return !status||status.state==='prepared_not_sent'&&status.claimAttempts===0;
    });
    if(unsent.length){
     await this.refresh(undefined,[stage.authorization],stage.role==='test'?'registered-test':'review');
     // A read-only capabilities failure can leave the stage registered before
     // its first claim. Resume that exact request through the original gate.
     await this.claimStageResources(unsent);
    }
    await this.refresh(stage);
   }
   return stage;
  }
  const authorization=this.request.authorization[phase==='candidate'?'test':phase==='analysis'?'receive':'implement'];
  if(phase==='analysis')await this.waitForReviewSource(key,undefined,[authorization]);
  else await this.refresh(undefined,[authorization],role==='test'?'registered-test':'review');
  const action=this.action(phase,phase==='candidate',testPlanSha256),intent=this.intent(phase);const actorRole=action.projectFiles?'implementer':'background';this.q.authority().reserveAction(intent,action,actorRole,authorization,this.observations);
  const resources:ResourceRequest[]=this.request.budgets.filter(b=>b.phase===phase).map(({phase:_phase,...b})=>({schemaVersion:1,...b,repository:action.repository,operation:this.operation,authorityIntent:intent,role:actorRole,actionSha256:hash(canonical(action))}));
  const stage:FormalStage={key,role,candidate:this.request.candidate,inputSha256:hash(input),systemSha256:hash(system),materialSha256:this.material.sha256,actorRole,directory:join(this.directory,key.replace('/','-')),authorityIntent:intent,budgetIntent:intent,action,authorization,resources};
  this.records().prepareStage(this.operation,stage);
  await this.claimStageResources(resources);
  return stage;
 }
 activeStage(){if(!this.active)throw new Error('formal_active_stage_required');return this.active;}
 async repairInbox(read?:ReadRepairInbox,checkpoint:RepairCheckpoint='before-repair',previous:FormalRepairInboxItem[]=[]){
  const work=this.request.projectWork;if(!work)return [];
  const prior=await readRepairInbox(this.directory,this.round,work,checkpoint);
  if(prior)return prior;
  if(!read)throw new Error('formal_repair_inbox_unavailable');
  const recheck=previous.map(item=>item.requestId),suffix=checkpoint==='after-repair'?'/after-repair':'';
  const adopted=(this.material.sourceEvidence as Row)?.adoptedProjectSupplements as AdoptedRepairRevision[]|undefined;
  // A tool-based reviewer can reach this checkpoint before the first
  // checkout. Prepare the same plan as factGate without taking its lease.
  const {plan}=await this.projectPlan();
  const base=await projectTestPlan(plan.project!);
  const current=await read(work,this.operation+suffix,this.round,this.request.candidate.H,this.request.executionKind,recheck,
    items=>Buffer.byteLength(supplementPlanBytes(base.plan,formalRepairRevisions(adopted,[...previous,...items])))<=1024*1024,previous);
  return freezeRepairInbox(this.directory,this.round,work,current.filter(item=>{
    const old=previous.find(p=>p.requestId===item.requestId);
    return !old||item.revision&&old.revision?.inputSha256!==item.revision.inputSha256;
  }),checkpoint);
 }
 async admitRepairRevisions(inbox:FormalRepairInboxItem[]){
  const prior=(this.material.sourceEvidence as Row)?.adoptedProjectSupplements as AdoptedRepairRevision[]|undefined;
  const revisions=formalRepairRevisions(prior,inbox);
  const root=this.projectRoot(),registeredWork=this.request.projectWorkTest??this.checkCombination?.workTest;
  const work=await effectiveFormalWorkTest(registeredWork,revisions,root);
  const supplement=revisions.length?await formalRepairSupplementPlan(this.plan!.project!,join(root,'supplement-tests-'+hash(canonical(revisions)).slice(0,24)+'.json'),revisions):null;
  if(this.repairImage&&supplement?.expectedImage!==this.repairImage)throw new Error('formal_project_work_test_environment_incompatible');
  this.repairImage=supplement?.expectedImage;
  if(work.bytes&&work.test)await writeFixed(work.test.testPlan,work.bytes);
  if(supplement&&work.test)await checkFormalWorkTests(supplement,work.test);
  await this.refresh(undefined,work.test||supplement?[this.request.authorization.test]:[]);
  for(const plan of [work.test,supplement]){
   if(plan)this.q.authority().reserveAction(this.intent('supplement-validation-'+plan.testPlanSha256),this.action('fix',true,plan.testPlanSha256),
     this.request.project.projectFiles?'implementer':'background',this.request.authorization.test,this.observations);
  }
  return {workTest:work.test,supplement};
 }
 activate(stage:FormalStage){this.active=stage;this.progress(stage.key,{candidate:stage.candidate,role:stage.role});}
 bindDualFixPeer(check:()=>void){this.dualFixPeerCheck=check;}
 assertCombinationCurrent(){
  if((this.request.projectCombination||this.refreshCombination)&&!this.checkCombination)throw new Error('formal_original_project_work_changed');
  this.checkCombination?.();
 }
 // Only a dispatched reviewer may continue reading its frozen input
 // during a transient source gap. All new effects still go through effect().
 observeReview(stage:FormalStage){
  try{this.effect(stage,()=>{});}
  catch(error){
    if(!(error instanceof Error)||stage.role==='fix'||(this.material.sourceEvidence as Row|undefined)?.integrationReview)throw error;
    const ownerReadFailed=error.message==='fresh_exact_owner_source_required'&&this.transportInterrupted.size>0;
    const sourcePending=['formal_candidate_no_longer_current','authority_current_candidate_or_scope_mismatch'].includes(error.message)&&
       this.records().currentSource(this.request.item).observationPending;
    if(!ownerReadFailed&&!sourcePending)throw error;
    this.accepting();this.assertCombinationCurrent();
    this.records().observeSentReview(this.operation,stage.key,[...this.observations,...this.transportInterrupted.values()]);
  }
 }
 effect<T>(stage:FormalStage,effect:()=>T,firstInput=false):T{
  this.accepting();
  const send=()=>{
   this.assertCombinationCurrent();
   if(firstInput&&stage.key==='round-'+this.round+'/correctness-initial')this.retainedPrimary?.();
   if((firstInput||stage.action.projectFiles)&&this.request.workflowReview&&stage.role==='fix'){
    assertRepairNotRevoked(this.directory);
    if(!this.dualFixPeerCheck)throw new Error('formal_dual_terminal_capture_missing');
    this.dualFixPeerCheck();
   }
   return effect();
  };
  const integration=(this.material.sourceEvidence as Row|undefined)?.integrationReview;
  const segment=this.dispatchSegment(stage);
  return integration?this.q.formalIntegrationStageEffect(this.operation,stage.key,this.observations,integration.sha256,send,firstInput,segment):
    this.records().effect(this.operation,stage.key,this.observations,send,firstInput,segment);
 }
 private dispatchSegment(stage:FormalStage){
  const c=this.dual.continuation;
  return c&&(stage.role==='reviewer'?c.primarySegment:stage.role==='verifier_impact'?c.peerSegment:undefined);
 }
 private fixContinuation?:{proof:import('./formal-review-resume.js').FixContinuation;check:()=>void};
 pageContinuation?:import('./formal-review-resume.js').ConfirmedPageContinuation;
 submit<T>(stage:FormalStage,effect:()=>T):T{
  if(this.returnedTestOnly)throw new Error('formal_prepared_fix_required');
  if(stage.role!=='test'&&this.needsSubscriptionCheck()){
    if(!this.subscription)throw Error('formal_billing_boundary_unavailable');
    this.subscription.assertCurrent();
  }
  const authorized=()=>{
    const digest=this.subscription?.receipt.existingCreditsApprovalSha256;
    if(digest){
      const approval=this.records().existingCreditApproval(this.operation);
      if(!approval||!stage.key.startsWith('round-'+approval.round+'/')||hash(canonical(approval))!==digest)
        throw Error('formal_existing_credit_scope_changed');
    }
    return effect();
  };
  const repair=this.fixContinuation;
  if(repair){
    if(repair.proof.key!==stage.key||stage.role!=='fix')throw Error('formal_fix_original_effect_unverified');
    return this.records().continueInterruptedFix(this.operation,this.observations,repair.proof,()=>{
      this.accepting();this.assertCombinationCurrent();assertRepairNotRevoked(this.directory);
      repair.check();
      return authorized();
    });
  }
  const continued=this.pageContinuation;
  if(continued&&continued.key===stage.key){
    this.accepting();
    return this.records().continueInterruptedPage(this.operation,stage.key,this.observations,continued,()=>{
      this.assertCombinationCurrent();assertRepairNotRevoked(this.directory);
      return authorized();
    },this.dispatchSegment(stage));
  }
  return this.effect(stage,()=>{
   assertRepairNotRevoked(this.directory);
   return authorized();
  },true);
 }
 record(stage:FormalStage,result:Row,proof:Row,originals:Record<string,Buffer>){this.records().returned(this.operation,stage.key,result,proof,originals);}
 async phaseEnded(phase:'analysis'|'fix'|'candidate',endedDualRound?:number){
  const intent=this.intent(phase),records=this.records(),resources=this.q.resources();
  records.completeResourcePhase(this.operation,intent,endedDualRound);
  for(const b of this.request.budgets.filter(b=>b.phase===phase)){
   const state=records.state(this.operation),stage=state.stages.find((s:Row)=>s.stage.budgetIntent===intent)!;
   const resource=stage.stage.resources.find((r:ResourceRequest)=>r.ledgerId===b.ledgerId&&r.resourceRef===b.resourceRef)!;
   const id=resourceRequestHash(resource);
   if(resources.settledOutcome(id))continue;
   if(state.captureGap?.reason==='formal_original_native_input_unsent'&&state.captureGap.unsentStage===stage.stage.key&&
      resources.unclaimedForCancellation(id,this.operation,stage.stage.authorityIntent,true))continue;
   if(resources.status(id).pendingResultAttempt)await resourceAction(this.q.directory,id,'lookup',resource.role);
   if(resources.settledOutcome(id))continue;
   await resourceAction(this.q.directory,id,'record-result',resource.role);
   // An existing result attempt returns without a second write. Its original
   // provider outcome still needs to be read back before advancing the round.
   if(!resources.settledOutcome(id))throw new Error('formal_original_resource_outcome_unknown');
  }
 }
 private retainedPrimary?:()=>void;
 // Explicit first dispatch only. A metadata-only initialization never
 // started the model, and has no returned context to continue. Preserve its
 // complete evidence separately from the eventual first review turn.
 async retainUnsentPrimary(){
   const records=this.records(),s=records.state(this.operation),row=s.stages[0],stage=row?.stage;
   const fail=():never=>{throw Error('formal_original_sent_or_unknown_no_resend')};
   if(!s.canCheckUnstarted||!s.canCheckInterruptedReview||s.stages.length!==1||row?.dispatched||row?.returned||
      s.stopped||s.terminal||s.captureGap||!s.holdsTarget||this.ownsDual()||this.request.budgets.length||
      !this.request.workflowReview||!this.request.nativePrimaryWorkspace||!this.request.nativePeerWorkspace||
      !formalPeerIsAgy(this.request)||stage?.key!=='round-'+this.round+'/correctness-initial'||
      stage.resources.length||await exists(join(this.directory,'round-'+this.round+'-impact-initial')))fail();
   const work=await this.verifyEndedReviewWorkspace();
   if(!work||work.lease)throw Error('formal_dual_replacement_workspace_unresolved');
   const exe=this.aiSelections.reviewer?.executable??this.config.codexExecutable;
   const observe=(directory:string)=>proveUnsentFormalReviewer({...stage,directory},this.directory,
     this.request.executionKind,exe,work.workspace);
   const retained=records.progressHistory(this.operation,'unstarted_primary_retained');
   const verify=()=>{
     for(const prior of retained){
       if(prior.key!==stage.key||prior.inputSha256!==stage.inputSha256||
          prior.directory!==stage.directory+'-unstarted-'+hash(canonical(prior.files))||
          canonical(observe(prior.directory))!==canonical({sessionId:prior.sessionId,threadId:prior.threadId,files:prior.files}))fail();
     }
   };
   verify();
   const proof=observe(stage.directory),boundary=JSON.parse(readFileSync(join(stage.directory,'native-boundary-failure.json'),'utf8'));
   if(!['publication_http_response_unknown','publication_http_timeout','github_connection_unavailable','formal_live_source_incomplete'].includes(boundary.reason))fail();
   const directory=stage.directory+'-unstarted-'+hash(canonical(proof.files));
   const entry={key:stage.key,inputSha256:stage.inputSha256,directory,...proof};
   await (this.projectPlanPromise=this.prepareProjectPlan(true));
   // Wait before archiving as well as before sending. Observe the very
   // same unsent files again after a slow or interrupted source refresh.
   this.retainedPrimary=verify;
   await this.refreshReviewInput(stage,true);
   await this.nativeReviewWorkspace();
   this.effect(stage,()=>{
     verify();
     if(lstatSync(directory,{throwIfNoEntry:false})||canonical(observe(stage.directory))!==canonical(proof))fail();
     renameSync(stage.directory,directory);
     retained.push(entry);verify();
   });
   records.progress(this.operation,'unstarted_primary_retained',entry);
 }
 async settleEndedNativeReview(){
  const records=this.records(),state=records.state(this.operation),stages=this.roundStages(state);
  const original=stages.find(stage=>stage.dispatched&&!stage.returned);
  if(!state.canCheckInterruptedReview&&!state.canCheckRefusedReview||this.ownsDual())
   throw new Error('formal_original_interrupted_review_unverified');
  const endedAgyReply=state.canCheckInvalidAgy||state.canCheckAgyRefusal;
  const work=await this.verifyEndedReviewWorkspace();
  if(work?.lease||!work&&(!endedAgyReply||this.request.nativePrimaryWorkspace))
   throw new Error('formal_original_interrupted_review_unverified');
  if(!original){
   const unsent=stages[0];
   if(!unsent||!state.canCheckUnstarted)throw new Error('formal_original_interrupted_review_unverified');
   const executable=this.aiSelections.reviewer?.executable??this.config.codexExecutable;
   if(!work)throw new Error('formal_original_interrupted_review_unverified');
   const proof=proveUnsentFormalReviewer(unsent.stage,this.directory,this.request.executionKind,executable,work.workspace);
   for(const resource of unsent.stage.resources)
    await resourceAction(this.q.directory,resourceRequestHash(resource),'lookup',resource.role);
   records.recordCaptureGap(this.operation,{round:this.round,reason:'formal_original_native_input_unsent',unsentStage:unsent.stage.key,
    lanes:[{role:'reviewer',sessionId:proof.sessionId,inputs:[],files:proof.files}],...(this.request.peerMode?{peerMode:this.request.peerMode}:{})});
   return this.finishCaptureGap();
  }
  const peer=original.stage.role==='verifier_impact';
  if(!peer&&!work)throw new Error('formal_original_interrupted_review_unverified');
  const workspace=peer?join(this.directory,'round-'+this.round+'-impact-project-worktree'):work!.workspace;
  const executable=(peer?this.aiSelections.verifier_impact?.executable:this.aiSelections.reviewer?.executable)??this.config.codexExecutable;
  const checkPeer=async()=>{
   if(peer&&(await gitReadOnly(workspace,['rev-parse','HEAD'])!==this.request.candidate.H||
      await gitReadOnly(workspace,['status','--porcelain','--untracked-files=all'])))
     throw new Error('formal_native_peer_workspace_changed');
  };
  const retained=(role:'reviewer'|'verifier_impact')=>stages
    .filter(s=>s.stage.role===role&&s.returned)
    .map(s=>({stage:s.stage,proof:s.returned!.proof as Parameters<typeof retainReturnedReviewLane>[1]}));
  const earlier=!peer&&(state.canCheckInvalidPrimary||state.canCheckRefusedReview||original.stage.key.includes('/correctness-material-'))?retained('reviewer'):[];
  const completedPeer=earlier.length?retained('verifier_impact')[0]:undefined;
  if(earlier.length){
   if(!completedPeer||!formalPeerIsAgy(this.request))throw new Error('formal_original_interrupted_review_unverified');
   const peerWorkspace=join(this.directory,'round-'+this.round+'-impact-project-worktree');
   if(await gitReadOnly(peerWorkspace,['rev-parse','HEAD'])!==this.request.candidate.H||
      await gitReadOnly(peerWorkspace,['status','--porcelain','--untracked-files=all']))
     throw new Error('formal_native_peer_workspace_changed');
  }
  const primary=peer?retained('reviewer'):[],prior=primary.pop();
  if(peer&&!prior)throw new Error('formal_original_interrupted_review_unverified');
  await checkPeer();
  const unresolved=dispatchedReviewStage(original);
  const gap=endedAgyReply?
   readClosedAgyReplyWithoutJudgment(this.request,unresolved,undefined,retained('verifier_impact')):
   state.canCheckInvalidPrimary?
   {reason:'formal_primary_response_format_invalid' as const,lane:proveInvalidFormalReview(this.directory,unresolved,workspace,executable,earlier).lane}:
   state.canCheckRefusedReview?
   {reason:'native_model_cyber_policy_refused' as const,lane:proveRefusedFormalReview(this.directory,unresolved,workspace,executable,earlier)}:
   peer&&formalPeerIsAgy(this.request)?
   await observeInterruptedAgyPermission(this.directory,original.stage,workspace,executable,this.request.agyLocalEvidence):
   {reason:'formal_original_native_turn_interrupted' as const,
    ...await observeInterruptedFormalReview(this.directory,unresolved,workspace,executable,earlier)};
  const current=await this.verifyEndedReviewWorkspace();
  if(canonical(current)!==canonical(work))throw new Error('formal_original_interrupted_review_unverified');
  await checkPeer();
  const lanes=prior?[retainReturnedReviewLane(prior.stage,prior.proof,primary),gap.lane]:
    completedPeer?[gap.lane,retainReturnedAgyInitial(this.directory,completedPeer,retained('verifier_impact').slice(1))]:[gap.lane];
  records.recordCaptureGap(this.operation,{round:this.round,reason:gap.reason,lanes,
   ...('attachment' in gap&&gap.attachment?{latePeerAttachment:gap.attachment}:{}),
   unretainedStage:original.stage.key,...('proof' in gap?{interruptedReadback:gap.proof}:{}),
   ...(this.request.peerMode?{peerMode:this.request.peerMode}:{})});
  return this.finishCaptureGap();
 }
 async finishCaptureGap(){
  const state=this.records().state(this.operation),gap=state.captureGap;
  if(!gap||gap.round!==this.round)throw new Error('formal_capture_gap_unbound');
  const stages=this.roundStages(state);
  if(stages.some(s=>s.stage.role==='fix'&&s.dispatched))throw new Error('formal_fix_original_effect_unverified');
  verifyCaptureGap(this.directory,gap);
  for(const phase of ['analysis','fix'] as const){
    if(stages.some(s=>s.stage.budgetIntent===this.intent(phase)))await this.phaseEnded(phase,this.round);
  }
  if(!this.records().state(this.operation).resourcesSettled)throw new Error('formal_original_resource_outcome_unknown');
  verifyCaptureGap(this.directory,gap);
  return this.records().finish(this.operation,{status:'needs_evidence',candidate:this.request.candidate,reason:gap.reason,captureGap:gap,...this.peerMarker(),
    ...(gap.unsentStage?{unsentStage:gap.unsentStage}:{})});
 }
 /** Reconcile only the original closed, read-only first reviewer. No native
  * input, replacement judgment or new authority is created by this cleanup. */
 async settleRejectedReview(){
  const state=this.records().state(this.operation);
  if(state.stages.length!==1||this.fact)return null;
  const original=state.stages[0]!,stage=original.stage;
  if(stage.role!=='reviewer'||stage.key!=='round-'+this.round+'/review'||!original.dispatched||!await exists(join(stage.directory,'native-boundary-failure.json')))return null;
  const boundary=JSON.parse((await regular(join(stage.directory,'native-boundary-failure.json'))).toString());
  if(boundary.stage!=='turn_rejected'||boundary.reason!=='formal_pass_has_unresolved_work')return null;
  if(stage.systemSha256!==hash(this.systems.reviewer)||stage.materialSha256!==this.material.sha256)throw new Error('formal_rejected_original_stage_changed');
  const candidate={kind:'github-pr' as const,repository:stage.candidate.repository,pr:stage.candidate.pr,H:stage.candidate.H,B:stage.candidate.B,target:stage.candidate.target};
  const selection=selectedProviderOptions(this.aiSelections.reviewer,'codex',this.config.codexExecutable);
  const capture=await readRejectedFormalReview(stage.directory,{
   operation:this.directory,candidate,materialSha256:this.material.sha256,
   inputSha256:stage.inputSha256,system:this.systems.reviewer,
   executable:selection.executable,executionKind:this.request.executionKind,
   scopeSource:this.config.scopeSource,aiModel:selection.aiModel,
   allowedInstructionSources:this.config.allowedInstructionSources,
  });
  const planPath=join(this.directory,'project','plan.json');
  let release:{workspace:string;lease:Lease}|undefined;
  if(await exists(planPath)){
   const plan=JSON.parse((await regular(planPath)).toString()) as RepairPlan;
   const operation=join(this.directory,'project','operation');
   if(plan.workspace!==join(this.directory,'project','workspace')||!plan.project)throw new Error('formal_rejected_project_binding_changed');
   await reconcileProjectTests(operation,plan.project);
   const grant=JSON.parse((await regular(plan.grant)).toString()) as Grant;
   if(treeHash(await tree(plan.workspace,true))!==grant.treeSha256||await git(plan.workspace,['rev-parse','HEAD'])!==candidate.H)throw new Error('formal_rejected_review_workspace_changed');
   const lock=join(plan.workspace,'.git','tongxu-writer.json');
   if(await exists(lock)){
    const lease=JSON.parse((await regular(lock)).toString()) as Lease;
    if(lease.operation!==operation||lease.status!=='held')throw new Error('formal_rejected_review_lease_changed');
    release={workspace:plan.workspace,lease};
   }
  }
  const result={report:capture.finalText,protocolRejection:capture.protocolRejection,formalJudgmentAccepted:false};
  this.record(stage,result,{
   role:'reviewer',candidate:stage.candidate,inputSha256:stage.inputSha256,
   systemSha256:stage.systemSha256,completeCapture:true,executionKind:this.request.executionKind,
   native:{sessionId:capture.binding.sessionId,threadId:capture.binding.threadId,wholeProcessCompleted:true,formalJudgmentAccepted:false},
  },capture.originals);
  await this.phaseEnded('analysis');
  if(release){await releaseWorkspace(release.workspace,release.lease,'rejected formal reviewer ended');if(this.gate)this.gate.phase='closed';}
  return this.records().finish(this.operation,{
   status:'needs_evidence',candidate:stage.candidate,reviewKey:stage.key,
   reason:capture.protocolRejection,formalJudgmentAccepted:false,originalExecutionRetained:true,
  });
 }
 ownedFact(){return this.fact;}holdFact(value:OwnedFormalFact){this.fact=value;}releaseFact(){this.fact=null;}
 async reviewGate(){
  return {check:async()=>{await this.refresh(this.activeStage());},call:async(p:{tool:string;arguments:any;callId:string},beforeRegistration?:()=>void)=>{
   await this.refresh(this.activeStage());beforeRegistration?.();
   if(p.tool==='tongxu_run_tests')return (await this.factGate()).call(p,beforeRegistration);
   if(p.tool!=='tongxu_read_file'||!p.arguments||Object.keys(p.arguments).join()!=='path'||typeof p.arguments.path!=='string'||++this.readCalls>128)
     throw new Error('formal_readonly_review_tool_required');
   const path=p.arguments.path as string,ref=/^material:([df]\d{1,4}):(\d{1,8})$/.exec(path);
   const result=ref&&this.material.reviewPages
     ?await readFormalMaterialPage(this.request.project.objects,this.material.reviewPages,ref[1]!,Number(ref[2]))
     :await readFormalSource(this.request.project.objects,this.request.candidate.H,path);
   const encoded=canonical(result);
   const bytes='bytes' in result?result.bytes:Buffer.byteLength(result.text);
   if((this.readBytes+=bytes)>4*1024*1024)throw new Error('formal_additional_source_input_limit');
   this.effect(this.activeStage(),()=>{beforeRegistration?.();});
   this.progress('additional_source_read',{stage:this.activeStage().key,path,H:this.request.candidate.H,sha256:result.sha256,
     bytes,...('object' in result?{object:result.object}:{})});
   return {success:true,contentItems:[{type:'inputText',text:encoded}]};
  }};
 }
 factGate(){return this.projectPromise??=this.prepareProject();}
 private projectPlan(){return this.projectPlanPromise??=this.prepareProjectPlan();}
 private async prepareProjectPlan(continuing=false){
  const root=this.projectRoot(),request={...this.request.project,executionRoot:root},path=root+'-request.json';
  if(!await exists(path))await writeFile(path,canonical(request),{flag:'wx',mode:0o600});
  else if((await regular(path)).toString()!==canonical(request))throw new Error('formal_project_request_changed');
  await prepareProjectRepair(this.request.configRef.path,path,root,this.request.workflowReview&&request.formalProjectFileTools?'formal-project-fix':false);
  const plan=JSON.parse((await regular(join(root,'plan.json'))).toString()) as RepairPlan;
  const grant=JSON.parse((await regular(plan.grant)).toString()) as Grant,operation=join(root,'operation');
  await privateDirectory(operation,!continuing);
  if(continuing&&(await readdir(operation)).length)throw new Error('formal_resume_original_changed');
  this.plan=plan;
  const current=await tree(plan.workspace,true,request.nativeWorkingTree===true);
  if(treeHash(current)!==grant.treeSha256||await git(plan.workspace,['rev-parse','HEAD'])!==grant.H)
    throw new Error('formal_project_initial_tree_changed');
  if(request.formalProjectFileTools){
   const path=join(root,'initial-tree.json'),bytes=JSON.stringify(current);
   if(await exists(path)){if((await regular(path,16*1024*1024)).toString()!==bytes)throw new Error('formal_project_initial_tree_changed');}
   else await writeFile(path,bytes,{flag:'wx',mode:0o600});
  }
  return {plan,grant,operation,current};
 }
 async nativeReviewWorkspace(){
  if(!this.request.nativePrimaryWorkspace)throw new Error('formal_primary_native_workspace_required');
  const {plan,grant}=await this.projectPlan();
  if(await git(plan.workspace,['rev-parse','HEAD'])!==grant.H||treeHash(await tree(plan.workspace,true,true))!==grant.treeSha256||
     await exists(join(plan.workspace,'.git/tongxu-writer.json')))
    throw new Error('formal_project_initial_tree_changed');
  return plan.workspace;
 }
 private async prepareProject(){
  const {plan,grant,operation,current}=await this.projectPlan();
  const lease=await acquireWorkspace(plan.workspace,operation,false,grant);
  const refresh=async()=>{if(!this.active)throw new Error('formal_active_stage_required');await this.refresh(this.active);},
    effect=(run?:()=>void)=>{return this.effect(this.activeStage(),run??(()=>{}));};
  this.gate=new RepairTools(plan.workspace,operation,grant,lease,plan.nodeExecutable,current,grant.H,
    async(directory,checkNative)=>projectModelTestResult(await this.test(directory,checkNative)),effect,refresh,
    undefined,undefined,current,plan.project?.nativeWorkingTree===true);
  return this.gate;
 }
 private async test(directory:string,beforeRegistration?:()=>void,supplement?:ProjectContract,expectedImage=this.repairImage,preparedController?:number){if(!this.plan||!this.active)throw new Error('formal_project_not_prepared');const authorization=this.request.authorization.test;await this.refresh(this.active,[authorization]);const test=this.action(this.active.action.action==='receive'?'analysis':'fix',true,supplement?.testPlanSha256),intent=supplement?this.intent('supplement-validation-'+supplement.testPlanSha256):this.intent('test-'+this.active.key+'-'+(++this.tests));this.q.authority().reserveAction(intent,test,test.projectFiles?'implementer':'background',authorization,this.observations);
  const start={expectedImage,refresh:async()=>{await this.refresh(this.active,[authorization]);this.q.authority().refreshReservedAction(intent,this.observations);beforeRegistration?.();},start:(effect:()=>void)=>{this.accepting();beforeRegistration?.();this.q.authority().refreshReservedAction(intent,this.observations);this.effect(this.activeStage(),effect);}};
  const result=preparedController===undefined?await testProject(this.plan.workspace,directory,supplement??this.plan.project!,start):
    await continueProjectTest(this.plan.workspace,directory,this.plan.project!,preparedController,start);
  if(!result.executionHealthy)throw new Error('project_test_environment_or_capture_failed');this.progress('registered_test',{stage:this.active.key,testPlanSha256:result.testPlanSha256,passed:result.passed,H:result.H,T:result.T});return result;
 }
 async fixAvailable(){try{await this.refresh(undefined,[this.request.authorization.implement,this.request.authorization.test]);this.q.reviewRecords().formalFixAllowed(this.operation);const action=this.action('fix'),test=this.action('fix',true);this.q.authority().reserveAction(this.intent('fix'),action,action.projectFiles?'implementer':'background',this.request.authorization.implement,this.observations);this.q.authority().reserveAction(this.intent('fix-test'),test,test.projectFiles?'implementer':'background',this.request.authorization.test,this.observations);
  return {available:true,reason:null};}catch(error){return {available:false,reason:error instanceof Error?error.message:'formal_fix_authority_unavailable'};}}
 /** Revalidate a legacy published repair in a new read-only checkout. The
  * previous repair and its result stay fixed, including the missing test. */
 async revalidateHistoricalWork(){
  const request=this.request,work=request.projectWorkTest;
  if(!request.historicalWorkRevalidation||!work)
   throw new Error('formal_historical_work_test_authority_required');
  const root=join(this.directory,'historical-work'),key='round-'+this.round+'/test-1',
    revisions=(request.material.sourceEvidence as Row)?.adoptedProjectSupplements??[];
  const effective=await effectiveFormalWorkTest(work,revisions,root);
  if(!effective.test)return true;
  const previous=(this.records().state(this.operation).stages as ReturnType<ReturnType<QueueStore['formalReviews']>['stage']>[]).find(s=>s.stage.role==='test'&&s.stage.key==='round-'+request.round+'/test-1');
  const input=canonical({candidate:request.candidate,originalRepair:request.previousOperation,testPlanSha256:effective.test.testPlanSha256});
  // A previously registered container is only read back. Missing originals
  // keep that exact execution pending instead of launching a replacement.
  if(!previous?.dispatched)assertRepairNotRevoked(this.directory);
  const stage=previous?.returned?previous.stage:await this.prepare(key,'test',input,'fixed published repair work validation','candidate',effective.test.testPlanSha256);
  const planInput=root+'-request.json',prepared={...request.project,executionRoot:root};
  if(previous?.dispatched){
   if(!await exists(root)||(await regular(planInput)).toString()!==canonical(prepared))
    throw new Error('formal_historical_work_test_capture_changed');
  }else await writeFixed(planInput,canonical(prepared));
  const fixed=await prepareProjectRepair(request.configRef.path,planInput,root,request.project.formalProjectFileTools?'formal-project-fix':false);
  const saved=JSON.parse((await regular(fixed.plan)).toString()) as RepairPlan;
  if(effective.bytes&&!previous?.dispatched)await writeFixed(effective.test.testPlan,effective.bytes);
  const plan={workspace:saved.workspace,candidate:saved.candidate,
    project:{...saved.project!,...effective.test,generatedDirectories:effective.test.generatedDirectories??[],projectFiles:true as const}};
  const records=this.records(),initial=join(root,'registered-test');
  const attempts=records.progressHistory(this.operation,'historical_work_test_attempt');
  const last=attempts.at(-1);
  let directory=(last?.directory??initial) as string;
  const binding=()=>({directory,workspace:plan.workspace,stage:stage.key,planSha256:plan.project.testPlanSha256});
  const assertCandidate=async()=>{
   if(saved.candidate.H!==request.candidate.H||await git(plan.workspace,['rev-parse','HEAD'])!==request.candidate.H||
      await git(plan.workspace,['status','--porcelain','--untracked-files=all','--ignored'])||
      await exists(join(plan.workspace,'.git','tongxu-writer.json')))
    throw new Error('formal_historical_work_test_candidate_changed');
  };
  await assertCandidate();
  if(!previous?.dispatched){
   if(last||await exists(directory)){
    if(last?.preparation&&canonical(last.preparation)!==canonical(binding()))throw new Error('formal_historical_work_test_start_unknown');
    const events=(kind:string)=>records.progressHistory(this.operation,kind).filter(event=>event.directory===directory);
    const git=events('historical_work_test_git_intent'),runtime=events('historical_work_test_runtime_intent');
    if([...git,...runtime].some(event=>canonical(event.preparation)!==canonical(binding()))||runtime.length>1)
      throw new Error('formal_historical_work_test_start_unknown');
    const preparation=last?.preparation?{binding:last.preparation,git:git.map(({capture,launchSha256})=>({capture,launchSha256})),runtimeRequested:!!runtime.length}:undefined;
    const observationFailed=records.progressHistory(this.operation,'historical_work_test_observation_failed')
      .some(attempt=>attempt.directory===directory);
    const prove=()=>proveUnstartedHistoricalWork(directory,plan.workspace,plan.project,observationFailed,preparation)
      .catch(error=>{throw new Error('formal_historical_work_test_start_unknown',{cause:error});});
    const evidence=await prove();
    await this.refresh(stage);
    if(canonical([...evidence.keys()])!==canonical([...(await prove()).keys()]))throw new Error('formal_historical_work_test_start_unknown');
    const evidenceSha256=records.retainEvidence(this.operation,evidence);
    const next=join(root,'registered-test-after-'+hash(canonical([directory,evidenceSha256])).slice(0,24));
    if(await exists(next))throw new Error('formal_historical_work_test_start_unknown');
    records.progress(this.operation,'historical_work_test_attempt',{directory:next,previousDirectory:directory,evidenceSha256,preparation:{...binding(),directory:next}});
    directory=next;
   }else records.progress(this.operation,'historical_work_test_attempt',{directory,preparation:binding()});
   // Persist the boundary before Git can spawn or Docker can be contacted.
   // The queue's test dispatch still controls the actual container start.
   const preparing=(kind:string,detail:Row={})=>{
    this.accepting();assertRepairNotRevoked(this.directory);
    records.checkStage(this.operation,stage.key,this.observations);
    records.progress(this.operation,kind,{directory,preparation:binding(),...detail});
   };
   let first=true;
   await testProject(plan.workspace,directory,plan.project,{
    observationFailed:()=>records.progress(this.operation,'historical_work_test_observation_failed',{directory}),
    refresh:async()=>{await assertCandidate();await this.refresh(stage);},
    start:effect=>{
     if(first)this.submit(stage,effect);
     else this.effect(stage,()=>{assertRepairNotRevoked(this.directory);effect();});
     first=false;
    }
   },{
    startGit:(capture,effect)=>{
     preparing('historical_work_test_git_intent',{capture,launchSha256:hash(readFileSync(join(capture,'launch.json')))});
     this.effect(stage,()=>{assertRepairNotRevoked(this.directory);effect();});
    },
    requestRuntime:()=>preparing('historical_work_test_runtime_intent'),
   });
  }
  const originals={'result.json':await regular(join(directory,'result.json'),32*1024*1024)};
  const {result}=await readFailedValidationTests(directory,plan,false);
  const proof:FormalWorkVerification={directory,plan,tests:projectModelTestResult(result),
    binding:await bindProjectTestToCandidate(plan.workspace,saved.candidate,result)};
  this.record(stage,proof,{role:'test',candidate:stage.candidate,inputSha256:stage.inputSha256,systemSha256:stage.systemSha256,
    completeCapture:true,executionKind:request.executionKind},originals);
  if(!previous?.returned||!this.records().state(this.operation).resourcesSettled)await this.phaseEnded('candidate');
  return result.passed;
 }
 private async latestFixTest(fact:OwnedFormalFact,currentTree:string,expectedImage?:string){
  const plan=this.plan!,project=plan.project!;
  if(!project.projectFiles||project.generatedDirectories.length)return null;
  const stages=this.roundStages(this.records().state(this.operation));
  const turnIds=new Set<string>(stages.filter(stage=>stage.stage.role==='fix'&&stage.returned)
    .map(stage=>stage.returned!.proof.native.turnId));
  const capture=await fact.session.snapshotCompletedTurn();
  const pairs=JSON.parse(capture.originals['reconciled-tools.json']!.toString()) as Row[];
  if(!pairs.some(pair=>pair.request.params.tool==='tongxu_run_tests'&&turnIds.has(pair.request.params.turnId)))return null;
  const latest=await readLatestProjectToolValidation(fact.gate.operation,fact.session.controlState().directory,plan,undefined,{pairs,turns:turnIds});
  if(treeHash(latest.tested)!==currentTree)return null;
  const {plan:registered}=await projectTestPlan(project);
  const current=await DockerRuntime.observe(registered.executor,join(this.projectRoot(),'reuse-test-runtime'),expectedImage??project.expectedImage);
  const saved=JSON.parse((await regular(join(latest.directory,'runtime','probe','execution.json'))).toString()).connection;
  return canonical(saved)===canonical(current.connection)?latest:null;
 }
 async commitFix(report:Row,fact:OwnedFormalFact,plans?:{workTest:FormalWorkTest|null;supplement:ProjectContract|null}){
  if(!this.plan||this.gate!==fact.gate||!this.active||this.active.role!=='fix')throw new Error('formal_same_fact_fix_required');
  const native=!!this.request.nativePrimaryWorkspace;
  if(native){
   const directory=fact.session.controlState().directory;
   await fact.session.close();
   if(!ownedProcessGroupEnded(JSON.parse((await regular(join(directory,'process.json'))).toString()).pid))
    throw new Error('formal_native_primary_process_group_active_or_unknown');
   const original=await readRepairSession(directory);
   if(original.binding.sessionId!==fact.firstSessionId||original.binding.threadId!==fact.firstThreadId||
      original.binding.workspace!==this.plan.workspace||original.binding.candidate.H!==this.request.candidate.H)
     throw new Error('formal_fix_original_effect_unverified');
  }
  return this.testAndCommit(report,fact,plans);
 }
 private async testAndCommit(report:Row,fact:OwnedFormalFact|Omit<OwnedFormalFact,'session'>,
   plans?:{workTest:FormalWorkTest|null;supplement:ProjectContract|null},preparedController?:number){
  if(!this.plan||this.gate!==fact.gate||!this.active||this.active.role!=='fix')throw new Error('formal_same_fact_fix_required');
  const native=!!this.request.nativePrimaryWorkspace;
  if(preparedController===undefined)await mkdir(join(fact.gate.operation,'final'),{mode:0o700});
  const current=native?await fact.gate.observeEndedNativeChanges():await fact.gate.check(),changed=fact.gate.writableChanges(current);
  if(!changed.length)throw new Error('formal_repair_requires_actual_change');
  const plan=this.plan;
  const reportStage=this.roundStages(this.records().state(this.operation)).findLast(s=>s.stage.role==='fix'&&
    canonical(s.returned?.result)===canonical(report))?.stage.key;
  if(!reportStage)throw new Error('formal_fix_original_effect_unverified');
  const validation:FormalFixValidation={round:this.round,stage:this.active.key,reportStage,lease:fact.gate.lease,treeSha256:treeHash(current),tests:[]};
  const check=async(kind:FormalFixTest['kind'],directory:string,project:ProjectContract,result:Row,callId?:string)=>{
   const raw=await regular(join(directory,'result.json'),32*1024*1024);
   if(canonical(JSON.parse(raw.toString()))!==canonical(result))throw new Error('formal_fix_original_effect_unverified');
   validation.tests.push({kind,directory,project,resultSha256:hash(raw),...(callId?{callId}:{})});
   if(result.passed)return;
   if(this.request.workflowReview){
    const original=await readFailedValidationTests(directory,{...plan,project});
    if(treeHash(original.tested)!==validation.treeSha256||original.controllerPid!==formalTestController(this.records().state(this.operation),fact.gate.lease)||
       treeHash(await fact.gate.check())!==validation.treeSha256)
     throw new Error('formal_fix_original_effect_unverified');
    this.records().recordFailedFix(this.operation,validation);
   }
   throw new Error(formalFixFailureReason(validation));
  };
  const supplement=plans?.supplement,expectedImage=supplement?.expectedImage;
  const independent=expectedImage?{...plan.project!,expectedImage}:plan.project!;
  const reused=native||!('session' in fact)?null:await this.latestFixTest(fact,treeHash(current),expectedImage);
  if(native)await mkdir(join(fact.gate.operation,'tests'),{recursive:true,mode:0o700});
  const finalTest=reused?.directory??join(fact.gate.operation,'tests','formal-final');
  const tested=reused?.result??await this.test(finalTest,undefined,undefined,expectedImage,preparedController);
  await check('independent',finalTest,independent,tested,reused?.callId);
  const workDirectory=join(this.projectRoot(),'project-work-tests'),workTest=plans?plans.workTest:this.request.projectWorkTest;
  const workValidationPlan=workTest?{workspace:this.plan.workspace,candidate:this.plan.candidate,
    project:{...independent,...workTest,projectFiles:true as const,generatedDirectories:workTest.generatedDirectories??[]}}:null;
  const independentPlan={workspace:this.plan.workspace,candidate:this.plan.candidate,project:independent};
  const originalWork=this.request.projectWorkTest??this.checkCombination?.workTest;
  const shared=workValidationPlan&&originalWork?await equivalentFormalWorkExecution(originalWork,{plan:independentPlan,directory:finalTest}).catch(()=>undefined):undefined;
  const workResult=shared??(workValidationPlan?await this.test(workDirectory,undefined,workValidationPlan.project):null);
  if(workResult&&!shared){
   const {result}=await readFailedValidationTests(workDirectory,workValidationPlan!,false);
   if(canonical(result)!==canonical(workResult))throw new Error('formal_project_work_test_capture_changed');
   const connection=async(directory:string)=>JSON.parse((await regular(join(directory,'runtime/probe/execution.json'))).toString()).connection;
   if(canonical(await connection(workDirectory))!==canonical(await connection(finalTest)))
    throw new Error('formal_project_work_test_environment_incompatible');
   await check('ordinary',workDirectory,workValidationPlan!.project,workResult);
  }
  const directory=join(this.projectRoot(),'supplement-tests');
  const updated=supplement?await this.test(directory,undefined,supplement):null;
  const validationPlan=supplement?{workspace:this.plan.workspace,candidate:this.plan.candidate,project:supplement}:null;
  if(updated&&canonical((await readFailedValidationTests(directory,validationPlan!,false)).result)!==canonical(updated))
    throw new Error('formal_fixed_supplement_test_capture_changed');
  if(updated)await check('supplement',directory,supplement!,updated);
  this.finalFixValidation=validation;
  const before=this.plan.candidate,fixed=await commitScopedCandidate(this.plan.workspace,fact.gate.operation,'final',this.round,before,current,fact.gate.grant,fact.gate,'fix: resolve verified formal PR findings');if(fixed.candidate.H===before.H)throw new Error('formal_repair_requires_actual_change');const binding=await bindProjectTestToCandidate(this.plan.workspace,fixed.candidate,tested);
  const supplementVerification=updated?{directory,plan:validationPlan,tests:projectModelTestResult(updated),
    binding:await bindProjectTestToCandidate(this.plan.workspace,fixed.candidate,updated)}:null;
  const projectWorkVerification:FormalWorkVerification|null=workResult?{
    ...(shared?{directory:finalTest,plan:independentPlan,independent:true as const}:{directory:workDirectory,plan:workValidationPlan!}),
    tests:projectModelTestResult(workResult),binding:await bindProjectTestToCandidate(this.plan.workspace,fixed.candidate,workResult)}:null;
  const stages=formalFixRecordStages(this.records().state(this.operation).stages),reviewFixRecord={...this.peerMarker(),candidate:this.request.candidate,H2:fixed.candidate.H,stages,registeredTests:projectModelTestResult(tested),testCandidateBinding:binding,
    ...(reused?{independentTestCallId:reused.callId}:{}),...(supplementVerification?{supplementVerification}:{}),...(projectWorkVerification?{projectWorkVerification}:{})},recordSha256=hash(canonical(reviewFixRecord));
  const workTestRecord=projectWorkVerification?' Adopted project work test plan: `'+projectWorkVerification.binding.testPlanSha256+'`.':'';
  const peerNotice=this.request.peerMode?'临时应急 · 同公司不同提示. This record carries same-company contingency evidence.\n\n':'';
  const publicRecord='<!-- tongxu-formal-fix:'+recordSha256+' -->\n### Review / Fix Record\n\n'+peerNotice+'Formal review candidate: `'+this.request.candidate.H+'` on `'+this.request.candidate.B+'` → tested fix: `'+fixed.candidate.H+'`.\n\nOriginal review, whole-batch verification and repair in the original authorized context are retained with record SHA-256 `'+recordSha256+'`. Registered test plan: `'+tested.testPlanSha256+'`; tested tree: `'+tested.T+'`.'+workTestRecord+' Full formal review of the published new candidate remains required. No merge or acceptance is granted.\n<!-- /tongxu-formal-fix -->';
  const source=this.material.sourceEvidence as Row|undefined,prBody=source?.records?.find((r:Row)=>r.kind==='pr')?.body?.body??'',proposedPRBody=prBody+'\n\n'+publicRecord;
  const scope=this.records().checkedRepairScope(this.operation);
  const result={reviewFixRecord,recordSha256,...(scope?{repairScope:scope}:{publicRecord,proposedPRBody}),H0:this.request.candidate.H,H1:fixed.candidate.H,B:this.request.candidate.B,target:this.request.candidate.target,workspace:this.plan.workspace,changedPaths:changed,diff:fixed.diff,report,tested:projectModelTestResult(tested),testCandidateBinding:binding,sessionId:fact.firstSessionId,threadId:fact.firstThreadId,actualPublished:false,nextStep:scope?'保留本地修改和登记测试。请补齐未结证据并进行独立复审，接收和发布仍暂停。':'Publish the fixed candidate and Review/Fix Record with the existing authorized project delivery path; then check the PR source to start its new full review.'};this.progress('fix_record',result);return result;
 }
 private async releaseCompletedFix(state:ReturnType<FormalReviews['state']>,proof?:FormalFixClosureProof){
  const release=state.fixWorkspaceRelease,result=state.terminal?.result;
  if(!release||!result||!state.resourcesSettled)throw new Error('formal_fix_original_effect_unverified');
  if(state.fixWorkspaceReleased)return state;
  if(!state.holdsTarget||state.generation!==release.generation)throw new Error('formal_fix_original_effect_unverified');
  const {validation,H}=release.record,workspace=join(this.projectRoot(),'workspace');
  const closure=proof??await observeFormalFixClosure(state,validation,H,result.status==='fix_validation_failed',release.record,result.status);
  const lock=join(workspace,'.git','tongxu-writer.json');
  if(await exists(lock)){
   closure.check();
   const lease=JSON.parse((await regular(lock)).toString()) as Lease;
   if(canonical(lease)!==canonical(validation.lease))throw new Error('writer_lease_changed');
   await releaseWorkspace(workspace,lease,result.status,true);
  }
  const out=this.records().completeFixWorkspaceRelease(this.operation,closure);
  if(this.gate)this.gate.phase='closed';
  return out;
 }
 // The first repair input and its writer stay registered. Only the original
 // reviewer can finish the interrupted work, after a fresh authority check.
 async resumeInterruptedFix(){
  const records=this.records(),state=records.state(this.operation),decision=records.checkedRepairDecision(this.operation);
  if(!state.canResumeInterruptedFix||!decision||this.ownsDual()||!this.allowsVerifiedRepair())
    throw Error('formal_fix_original_effect_unverified');
  const inspected=await inspectInterruptedFix(state);
  const {scope:repairScope,fact,peer,rounds:exchangeRounds}=decision;
  const {lease,grant,plan,workspace,operation,initial,current,stage,native,check,checkOriginals,primarySource,input,history}=inspected;
  const previous=history.previousMessages.at(-1)!;
  const system=this.request.effectiveSystems?.correctness??this.request.workflowReview!.correctness.system;
  // Preserve failed account reads in place. Only an exact, exited client
  // which never touched the thread can be skipped before another attempt.
  const refused=await exists(reviewSegmentPath(primarySource,1))
    ?await verifiedWriterChecks(primarySource,this.directory,this.config.codexExecutable,undefined,'fix-account'):null;
  const recheck=()=>{refused?.assertCurrent();check();};
  const prefix='round-'+this.round+'/',directory=reviewSegmentPath(primarySource,1+(refused?.digests.length??0)),source=this.request.candidate;
  if(hash(previous.input)!==inspected.previousInputSha256||hash(system)!==stage.systemSha256||
     canonical(input.repairScope)!==canonical(repairScope)||input.batch?.sha256!==repairScope.batchSha256||
     canonical(input.fact)!==canonical(fact)||canonical(input.assessed)!==canonical(peer)||await exists(directory))
    throw Error('formal_repair_scope_unverified');
  this.plan=plan;this.active=stage;
  await this.refresh(stage,[this.request.authorization.test]);
  this.q.reviewRecords().formalFixAllowed(this.operation);
  check();
  const effect=(send?:()=>void)=>this.effect(stage,send??(()=>{}));
  this.bindDualFixPeer(checkOriginals);
  const gate=this.gate=new RepairTools(workspace,operation,grant,lease,plan.nodeExecutable,current,grant.H,
    undefined,effect,()=>this.refresh(stage),undefined,undefined,initial,true);
  gate.resumeReturnedFix(native.sessionId);
  await gate.check();
  const candidate={kind:'github-pr' as const,repository:source.repository,pr:source.pr,H:source.H,B:source.B,target:source.target};
  const followup=canonical({stage:'continue-interrupted-repair',candidate,previousTurnId:previous.turnId,
    originalInputSha256:stage.inputSha256,treeSha256:inspected.treeSha256,indexSha256:inspected.indexSha256,
    repairScope,authorizedFiles:input.authorizedFiles,turnTimeoutMs:this.config.timeoutMs,responseShape:findingSchema,
    instructions:'Continue your interrupted authorized repair in this same thread and checkout. The original edits and completed commands have been retained. Inspect the current diff and prior results first. Preserve valid work and do not repeat completed work unnecessarily. Finish only the selected independent fixes. Report what is fixed, what remains unverified and the tests run. No publishing, merging, deployment or account changes. The host will run the registered validation on the resulting tree.'});
  const wire=nativeProjectInput(system,followup);
  try{
    const session=this.dual.gpt=await BoundedCodexSession.start({
      ...selectedProviderOptions(this.aiSelections?.reviewer,'codex',this.config.codexExecutable),
      operation:this.directory,directory,candidate,role:'reviewer',system,inputManifestSha256:this.material.sha256,
      scopeSource:this.config.scopeSource,arrangementSource:'Continue the verified interrupted repair in the original formal review',
      disabledMcpServers:this.config.disabledMcpServers,allowedInstructionSources:this.config.allowedInstructionSources,
      ...formalReviewWait(this.config),executionKind:this.request.executionKind,formalMaterialPaging:true,
      nativeProject:{workspace,formalReview:true,commandApproval:true,verifySubscription:this.verifySubscription,
        ...this.request.nativePrimaryWorkspace,resumeCompletedFrom:primarySource,
        ...(refused?{writerRefusal:refused.digests,fixAccountCheck:true}:{}),checkRunning:()=>this.observeReview(stage)},
      beforeTurn:async()=>{await this.refresh(stage,[this.request.authorization.test]);await gate.check();},
      beforeSendSync:recheck,toolResponseGate:work=>this.effect(stage,work),dispatchGate:work=>this.submit(stage,work)
    });
    const proof=await confirmFixContinuation(this.operation,inspected,directory,wire,refused?.digests);
    this.fixContinuation={proof,check:recheck};
    const report=await session.turn(followup,candidate,findingSchema);
    const capture=await session.snapshotCompletedTurn();
    if(capture.input.input!==wire||capture.binding.role!=='reviewer'||capture.binding.inputManifestSha256!==this.material.sha256||
       capture.binding.workspace!==workspace||capture.binding.threadId!==native.threadId||capture.binding.sessionId!==native.sessionId||
       canonical(capture.report)!==canonical(report))throw Error('formal_original_native_input_or_result_changed');
    const originals=capture.originals;
    originals['source-continuation.json']=Buffer.from(canonical(proof));
    originals['implementation-resume.json']=await regular(join(directory,'implementation-resume.json'));
    const chain=[...state.fixContinuations,proof];
    const count=chain.reduce((n,c)=>n+1+(c.writerRefusal?.length??0),0);
    if(inspected.interruptedSources.length!==chain.length)throw Error('formal_fix_original_effect_unverified');
    for(const [i,path] of inspected.interruptedSources.entries()){
      originals['interrupted-stdin'+(i?'-'+i:'')+'.ndjson']=await regular(join(path,'stdin.ndjson'),nativeCaptureFileLimit);
    }
    const rows=this.roundStages(state),scope=rows.at(-2)!;
    const actor={company:'OpenAI',sessionId:native.sessionId,threadId:native.threadId,turnId:capture.turnId};
    refused?.assertCurrent();checkOriginals();
    this.record(stage,report,{role:'reviewer',inputSha256:stage.inputSha256,systemSha256:stage.systemSha256,
      candidate:source,completeCapture:true,executionKind:this.request.executionKind,native:actor,
      followupSha256:proof.followupSha256,captureSegment:reviewSegment(scope,rows)+Number(!!scope.returned!.proof.originals['native-boundary-failure.json'])+count},originals);
    if(report.decision!=='repaired')throw Error('formal_native_fix_report_change_mismatch');
    const fix=await this.commitFix(report,{gate,session,firstSessionId:native.sessionId,firstThreadId:native.threadId});
    await this.closeDual();
    await this.phaseEnded('fix');
    const value=(key:string)=>records.stage(this.operation,prefix+key).returned!.result;
    return await this.finish({status:'needs_evidence',reason:'formal_local_repair_evidence_outstanding',candidate:source,
      review:value('correctness-exchange'),peerReview:value('impact-exchange').report,
      reviewKey:prefix+'correctness-exchange',peerReviewKey:prefix+'impact-exchange',
      ...(this.material.reviewPages?{verifiedPageQueue:this.request.pageQueue??2}:{}),
      repairScope,batchSha256:repairScope.batchSha256,exchangeRounds,synthesis:fact,fix});
  }finally{await this.closeDual();}
 }
 // Keep the original writer receipt and workspace. This continuation
 // operates under the queue repair lock and can only test and record the
 // original returned tree. It has no model session or publishing path.
 async resumePreparedFixTest(){
  const state=this.records().state(this.operation),records=this.records();
  const decision=records.checkedPreparedTestDecision(this.operation);
  if(!decision||!state.canResumePreparedTest||this.ownsDual()||!this.allowsVerifiedRepair())
    throw new Error('formal_prepared_fix_required');
  const {scope:repairScope,fact,peer,rounds:exchangeRounds,batch}=decision;
  const inspected=await inspectPreparedFixTest(state);
  const {lease,grant,plan,workspace,operation,initial,current,stage,report,native,check}=inspected;
  const prefix='round-'+this.round+'/';
  const value=(key:string)=>records.stage(this.operation,prefix+key).returned!.result;
  const work=this.request.projectWork;
  const inbox=work?await readRepairInbox(this.directory,this.round,work):[];
  const after=work?await readRepairInbox(this.directory,this.round,work,'after-repair'):[];
  const {repaired,followup}=returnedRepairStages(state.stages,prefix)!;
  if(!inbox||!after||!!after.length!==!!followup)throw Error('formal_repair_inbox_binding_changed');
  const sameDecision=(body:Row)=>body.stage==='authorized-repair'&&canonical(body.repairScope)===canonical(repairScope)&&
    canonical(body.batch)===canonical(batch);
  const unchanged=followup?.returned?.result.decision==='no_change';
  const index=unchanged?hash(await gitReadOnly(workspace,['ls-files','--stage','-z'])):undefined;
  if(!records.originalStageInputIncludes(this.operation,repaired.stage.key,body=>sameDecision(body)&&
      canonical(body.projectSupplements?.items??[])===canonical(inbox)&&
      canonical(body.fact)===canonical(fact)&&canonical(body.assessed)===canonical(peer))||
     followup&&!records.originalStageInputIncludes(this.operation,followup.stage.key,body=>sameDecision(body)&&
       body.checkpoint==='after-original-repair'&&canonical(body.projectSupplements?.items)===canonical(after)&&
       canonical(body.previousRepair)===canonical(repaired.returned!.result)&&
       (!unchanged||body.previousTreeSha256===inspected.treeSha256&&body.previousIndexSha256===index)))
    throw new Error('formal_repair_scope_unverified');
  // A dedicated recovery host can only test the already returned tree.
  // Never use this path to authorize a model turn, even after the test.
  this.returnedTestOnly=true;
  this.plan=plan;
  this.active=stage;
  await this.refresh(stage,[this.request.authorization.test]);
  const plans=await this.admitRepairRevisions([...inbox,...after]);
  this.q.reviewRecords().formalFixAllowed(this.operation);
  check();
  const effect=(send?:()=>void)=>this.effect(stage,send??(()=>{}));
  this.bindDualFixPeer(check);
  const gate=this.gate=new RepairTools(workspace,operation,grant,lease,plan.nodeExecutable,current,grant.H,
    undefined,effect,()=>this.refresh(stage),undefined,undefined,initial,true);
  gate.resumeReturnedFix(native.sessionId);
  await gate.check();
  this.progress('resuming_prepared_test',{treeSha256:inspected.treeSha256,originalController:lease.controllerPid,
    controller:process.pid,newModelInputs:0});
  const fix=await this.testAndCommit(report,{gate,firstSessionId:native.sessionId,firstThreadId:native.threadId},
    plans,inspected.controller);
  await this.phaseEnded('fix');
  return this.finish({...(repairScope?{status:'needs_evidence',reason:'formal_local_repair_evidence_outstanding',repairScope}:
    {status:'awaiting_publication'}),candidate:this.request.candidate,
    review:value('correctness-exchange'),peerReview:value('impact-exchange').report,
    reviewKey:prefix+'correctness-exchange',peerReviewKey:prefix+'impact-exchange',
    ...(this.material.reviewPages?{verifiedPageQueue:this.request.pageQueue??2}:{}),
    batchSha256:batch.sha256,exchangeRounds,synthesis:fact,fix});
 }
 async settleEndedFix(){
  const state=this.records().state(this.operation);
  if(state.fixWorkspaceRelease)return this.releaseCompletedFix(state);
  const failed=state.failedFix;
  if(this.ownsDual())throw new Error('formal_fix_original_effect_unverified');
  if(!failed){
   const {proof,result}=await recoverEndedFormalFix(this.records(),state).catch(cause=>{
    if(cause instanceof Error&&cause.message===formalFixOriginalControllerActive)throw cause;
    throw new Error('formal_fix_original_effect_unverified',{cause});
   });
   await this.phaseEnded('fix');
   const ended=this.records().finish(this.operation,{...result,...this.peerMarker()},proof);
   return this.releaseCompletedFix(ended,proof);
  }
  const {validation}=failed,proof=await observeFormalFixClosure(state,validation,this.request.candidate.H,true);
  await this.phaseEnded('fix');
  const stage=this.records().stage(this.operation,validation.reportStage);
  const out=this.records().finish(this.operation,{status:'fix_validation_failed',candidate:this.request.candidate,
   reason:formalFixFailureReason(validation),reviewKey:validation.reportStage,report:stage.returned!.result,
   validation:{kind:validation.tests.at(-1)!.kind,testPlanSha256:validation.tests.at(-1)!.project.testPlanSha256,
    testedTreeSha256:validation.treeSha256,resultSha256:validation.tests.at(-1)!.resultSha256},
   originalExecutionRetained:true,newModelInputs:0,...this.peerMarker()},proof);
  return this.releaseCompletedFix(out,proof);
 }
 async finish(result:Row){
  await this.refresh();
  if(this.request.workflowReview&&(result.status==='awaiting_publication'||result.status==='needs_evidence'&&result.repairScope&&result.fix)&&this.finalFixValidation){
   const proof=await observeFormalFixClosure(this.records().state(this.operation),this.finalFixValidation,result.fix.H1,false);
   const out=this.records().finish(this.operation,{...result,...this.peerMarker()},proof);
   return this.releaseCompletedFix(out,proof);
  }
  const out=this.records().finish(this.operation,{...result,...this.peerMarker()});
  if(this.gate){this.gate.phase='closed';await releaseWorkspace(this.gate.workspace,this.gate.lease,result.status);}
  return out;
 }
 private peerMarker(){const formalPeer=formalPeerSummary(this.request);return formalPeer?{formalPeer}:{};}
 progress(phase:string,detail:Row){this.records().progress(this.operation,phase,{...detail,...this.peerMarker()});}
}
