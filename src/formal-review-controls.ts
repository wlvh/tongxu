import {closedReviewCommands} from './codex-results.js';
import {dispatchedReviewStage,pendingReviewSegment,reviewSegment,reviewSegmentPath} from './formal-review-segments.js';
import {reviewFileBytes} from './implementation-capture.js';
import {OwnerSourceTransportFailure} from './authority-source.js';
import {SubscriptionInspectionError} from './formal-subscription.js';
import {formalReviewWait} from './formal-review-wait.js';
import type {WorkIntegrationCriteria} from './project-work-integration-preview.js';
import {proveInvalidFormalReview,readCaptureGapOriginals,readClosedAgyReplyWithoutJudgment,retainReturnedReviewLane} from './formal-capture-gap.js';
import type {FormalCaptureGap} from './formal-review-store.js';
import {assertFormalDeliveryFile,sameFormalPR,type FormalPRIdentity,type FixedDeliveryFile} from './formal-delivery-context.js';
import {projectFormalIssue} from './formal-delivery-work.js';
import {FormalWorkCriteriaChanged,formalWorkCriteria,sharedCombinationEvidence,type FormalCombinationBinding,type FormalCriteriaStaleness,type SharedFormalAdoption} from './project-work.js';
import {ProjectWorkStore} from './project-work-store.js';
import {sourceTick} from './event-tick.js';
import {prepareFormalCandidate,readFormalIssue} from './formal-candidate.js';
import {mkdir,readdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {QueueStore} from './queue-store.js';
import {hash,privateDirectory} from './snapshot.js';
import {canonical} from './comparison.js';
import {assertGitTreeParents} from './composition-git.js';
import {inspectActualMergeRelease} from './merge-validation.js';
import {replayToolReceipt} from './implementation-edits.js';
import {changedWorkspacePaths,regular,exists,ownedProcessGroupEnded,processState,tree,treeHash,git,gitReadOnly,checkRepairIndex,projectFileMovesVersion,projectRepairToolsFor} from './repair-workspace.js';
import {nativeProjectTurnCaptureFiles,assertRepairNotRevoked,readCodexCyberRefusal,readRepairSession} from './repair-native.js';
import {checkCapture} from './live-process.js';
import type {AgyPermissionDecision} from './agy-permissions.js';
import {exactKeys,isAuthorityDigest,ownerGrantInTime,safeRelativePath} from './authority-contract.js';
import {messageId} from './message-contract.js';
import {readEventSource,eventMaterialHash,type EventSourceObservation} from './event-source.js';
import {shaPattern} from './contract.js';
import {resourceAction} from './resource-claims.js';
import {resourceRequestHash,type ResourceRequest} from './resource-contract.js';
import {assemblePromptSet} from './role-prompts.js';
import {captureFormalReviewAI,captureRoleAI,currentAIPreferences,withAIPreferences,type AIPreferenceSnapshot,type WorkflowActivationProof} from './ai-settings.js';
import {currentReviewPageQueue,formalReviewMaterial} from './formal-review-material.js';
import {readFormalIntegrationReview} from './formal-integration-review.js';
import {readCodingWorkflowRevision} from './coding-workflow-source.js';
import {runDualFormalReviewRound} from './formal-dual-review.js';
import {runFormalReviewRound} from './formal-review.js';
import {QueueFormalRoundHost,type FormalFrozenRequest} from './formal-review-host.js';
import {withQueueRepairLock} from './queue-repair.js';
import type {ProjectRequest} from './project-repair.js';
import {adoptedRepairRevisions,readRepairInbox,repairSupplementTest,verifiedRepairSupplementTests,type AdoptedRepairRevision,type FormalProjectWork,type PublishedSupplementCheck,type ReadRepairInbox} from './formal-repair-inbox.js';
import type {EndedRepairSupplement,PublishedRepairPredecessor,PublishedRepairStep,SupplementTarget} from './project-chat.js';
import {changedFormalPeer,conflictingFormalRepair,type FormalReviews} from './formal-review-store.js';
import {readFailedValidationTests,type ValidationUse} from './implementation-validation.js';
import {bindProjectTestToCandidate,projectModelTestResult} from './project-repair.js';
import {assertFormalTestPlan,checkFormalWorkTests,effectiveFormalWorkTest,equivalentFormalWorkExecution,formalWorkReplacements,historicalWorkOriginals,mayRevalidatePublishedWorkTest,missingHistoricalWorkTest,needsFormalWorkTest,verifiedFormalWorkTests,type FormalWorkTest,type FormalWorkVerification} from './formal-project-work-tests.js';
import {closedFormalCodexPeer,formalPeerIsAgy,formalPeerNative,formalPeerSelection,formalPeerSummary,formalSeatPrompt,publishedFormalPeerEvidence,selectFormalPeerMode,type PublishedFormalPeerEvidence} from './formal-peer.js';
type Row=Record<string,any>;
type Source={id:string;store:string;item:string;formalPR?:FormalPRIdentity};
export type PublishedHandoffLocation={store:string;entry:string};
export type FormalWorkbenchProject={account:number;repository:number;fullName:string};
export type FormalEntry={reviewEvidence?:import('./formal-review-material.js').ReviewEvidence;id:string;source:string;root:string;objects:string;config:{path:string;sha256:string};issue:{number:number;bodySha256:string;adjudication:string};requiredPaths:string[];contextPaths:string[];repair:Pick<ProjectRequest,'allowedPaths'|'materialPaths'|'protectedPaths'|'contract'|'testPlan'|'testPlanSha256'|'generatedDirectories'|'demonstrationFixture'>;authorization:FormalFrozenRequest['authorization'];budgets:FormalFrozenRequest['budgets'];workflowContract?:'coding-loop-v2';workflowRevision?:string};
export type FormalSource={candidate:{repository:string;pr:number;H:string;B:string;target:string};issue:{number:number;body:string;url:string};evidence:unknown;
  observation?:EventSourceObservation;observedIssue?:FormalSource['issue']};
export type FormalSourceReader=(entry:FormalEntry,source:Source)=>Promise<FormalSource>;
export type ResolveFormalWork=(candidate:FormalSource['candidate'],issue:{number:number;bodySha256:string})=>Promise<{
 projectWork:FormalProjectWork;projectCombination:FormalCombinationBinding;workflowRevision?:string;
}|undefined>;
type VerifyCombination=(binding:FormalCombinationBinding,readTest?:boolean,supplement?:PublishedSupplementCheck)=>Promise<(()=>void)&{test?:FormalWorkTest;stores?:string[];preparations?:string}>;
type ReleaseOriginal=(q:QueueStore)=>void;
type RecoverCombination=(work:FormalProjectWork,candidate:FormalFrozenRequest['candidate'],issue:FormalSource['issue'],testPlanSha256?:string)=>Promise<FormalCombinationBinding|null>;
type StoredWorkCheck={verify:VerifyCombination;recover:RecoverCombination};
type InstalledMergeBasis={repositoryId:number;target:string;reviewedBase:string;observedTip:string};
async function readSource(entry:FormalEntry,source:Source):Promise<FormalSource>{
  const q=await QueueStore.open(source.store);
  try{
    const anchor=q.formalDeliveryAnchor(source.item);
    if(source.formalPR&&!sameFormalPR(anchor,source.formalPR))throw new Error('formal_delivery_source_changed');
    try{await sourceTick(source.store,false,{items:[source.item],prs:[anchor.pr],waitForController:true});}
    catch(error){
      // The coordinator serializes writes. This caller still does its own
      // complete source read and matching checks when a poll holds that lock.
      if(!(error instanceof Error)||error.message!=='source_tick_controller_active')throw error;
    }
    const candidate=q.formalReviews().currentSource(source.item).candidate,p=q.events().configuration();
    if(candidate.repository.toLowerCase()!==p.repository.toLowerCase()||!p.prs.includes(candidate.pr))
      throw new Error('formal_source_profile_not_selected');
    await mkdir(entry.root,{recursive:true,mode:0o700});
    await privateDirectory(entry.root,false);
    const observation=await readEventSource(p,candidate.pr,join(entry.root,'source-'+randomUUID())),c=observation.result.candidate;
    if(!observation.result.complete||!c)throw new Error('formal_live_source_incomplete');
    const selected={repository:p.repository,pr:c.pr,H:c.H,B:c.B,target:c.targetRef};
    const issue=await readFormalIssue(p,selected,entry.issue.number,join(entry.root,'issue-'+randomUUID()));
    const candidates=()=>q.candidateStatuses({repository:selected.repository,pr:selected.pr,H:selected.H,B:selected.B,targetRef:selected.target});
    const pending=candidates().filter(item=>item.id!==source.item&&
      item.eventSource.some((event:Row)=>event.registered&&event.current&&!event.materialBound));
    for(const item of pending)q.events().reconcilePackets([item.id]);
    const candidateMaterial=candidates()
      .map((i:Row)=>({item:i.id,packet:i.currentPacket,summary:{evidenceComplete:i.summary.evidenceComplete,gaps:i.summary.gaps,
        tree:i.summary.tree,reportId:i.summary.reportId,limitations:i.summary.limitations}}));
    const records=observation.records.filter(r=>['pr','comments','inline','reviews','target'].includes(r.kind))
      .map(r=>({kind:r.kind,page:r.page,endpoint:r.endpoint,bodySha256:hash(r.body),body:JSON.parse(r.body.toString())}));
    return {observation,candidate:selected,issue,evidence:{candidateMaterial,source:'original_registered_source_get',
      materialSha256:eventMaterialHash(observation.result.semantic),observedAt:observation.observedAt,nonAtomicRemoteObservation:true,records,
      checks:observation.result.semantic.checks,statuses:observation.result.semantic.statuses}};
  }finally{q.close();}
}
const paths=(v:unknown,max:number)=>Array.isArray(v)&&v.length<=max&&new Set(v).size===v.length&&v.every(safeRelativePath);
const automaticCheckLimit=360;

// Source polls are due relative to the start of the preceding check. A
// second full timer interval after a slow check wastes the remaining proof.
export function sourceCheckDelay(interval:number,nextDueAt:string|null,now=Date.now()){
 const due=nextDueAt?Date.parse(nextDueAt):NaN;
 return Number.isFinite(due)?Math.max(1,Math.min(interval,due-now)):interval;
}

/** Only installation configuration selects source, adopted Issue and repair
 * boundaries. The browser chooses one option and an id, never permissions or
 * arbitrary paths. Reads never launch roles or resume an unknown native turn. */
export class FormalReviewControls{
 private active=new Map<string,Promise<unknown>>();private hosts=new Map<string,QueueFormalRoundHost>();private accepting=true;private timer?:ReturnType<typeof setTimeout>;private checking?:Promise<void>;
 private advances=new Map<string,Promise<void>>();
 private automaticChecks=new Map<string,number>();
 private scheduleForegroundCheck(check:()=>void){return setTimeout(check,10000);}
 start(){
  if(this.timer||this.checking||!this.accepting)return;
  const schedule=()=>{
   if(!this.accepting)return;
   this.timer=this.scheduleForegroundCheck(()=>{
    this.timer=undefined;
    this.checking=this.foregroundCheck().finally(()=>{this.checking=undefined;schedule();});
   });
   this.timer.unref();
  };
  schedule();
 }
 private async foregroundCheck(){try{await this.advance(false);}catch{/* The original waiting record is updated by advance; no resend or inferred publication. */}}

 private constructor(private path:string,private sha256:string,private entries:Array<{entry:FormalEntry;source:Source}>,private sources:Source[],private readOriginal:FormalSourceReader,private verify:()=>Promise<void>,private workbenchProject?:FormalWorkbenchProject,private readPreferences?:()=>AIPreferenceSnapshot,private readWorkInbox?:ReadRepairInbox,private verifyCombination?:VerifyCombination,private recoverCombination?:RecoverCombination,private projectWork?:FixedDeliveryFile){}
 static async installedWorkflowCatalog(ref:{path:string;sha256:string},sources:Source[],read?:FormalSourceReader,verify?:()=>Promise<void>,projectWork?:FixedDeliveryFile){
  const selected=new Set<string>();
  const installation='wlvh/tongxu';
  for(const source of sources){
   const declared=source.formalPR?.repository.toLowerCase();
   let repository:string;
   try{repository=await QueueStore.observeWorkbenchRepository(source.store,[source.item]);}
   catch(cause){
    if(declared&&declared!==installation)continue;
    throw new Error('coding_workflow_installation_source_unavailable',{cause});
   }
   if(declared&&declared!==repository&&(declared===installation||repository===installation))
    throw new Error('coding_workflow_installation_source_unavailable');
   if(repository===installation)selected.add(source.id);
  }
  return this.load(ref.path,ref.sha256,sources.filter(source=>selected.has(source.id)),selected,read,verify,undefined,undefined,undefined,undefined,undefined,projectWork);
 }
 static async load(path:string,sha256:string,sources:Source[],selected?:ReadonlySet<string>,read:FormalSourceReader=readSource,verify:()=>Promise<void>=async()=>{},workbenchProject?:FormalWorkbenchProject,readPreferences?:()=>AIPreferenceSnapshot,readWorkInbox?:ReadRepairInbox,verifyCombination?:VerifyCombination,recoverCombination?:RecoverCombination,projectWork?:FixedDeliveryFile){
  const bytes=await regular(path,128*1024),p=JSON.parse(bytes.toString());if(hash(bytes)!==sha256||!exactKeys(p,['schemaVersion','kind','entries'])||p.schemaVersion!==1||p.kind!=='tongxu-formal-review-catalog'||!Array.isArray(p.entries)||p.entries.length>8)throw new Error('formal_catalog_invalid');
  const entries:Array<{entry:FormalEntry;source:Source}>=[];for(const e of p.entries as FormalEntry[]){if(selected&&!selected.has(e.source))continue;const source=sources.find(s=>s.id===e.source);if(!source||!exactKeys(e,['id','source','root','objects','config','issue','requiredPaths','contextPaths','repair','authorization','budgets',...(e.reviewEvidence!==undefined?['reviewEvidence']:[]),...(e.workflowContract!==undefined?['workflowContract']:[]),...(e.workflowRevision!==undefined?['workflowRevision']:[])])||e.reviewEvidence!==undefined&&(!exactKeys(e.reviewEvidence,['path','sha256'])||!isAuthorityDigest(e.reviewEvidence.sha256)||typeof e.reviewEvidence.path!=='string'||resolve(e.reviewEvidence.path)!==e.reviewEvidence.path)||e.workflowContract!==undefined&&e.workflowContract!=='coding-loop-v2'||e.workflowRevision!==undefined&&(e.workflowContract!=='coding-loop-v2'||!(/^[a-f0-9]{40}$/).test(e.workflowRevision))||!messageId(e.id)||![e.root,e.objects,e.config?.path,e.repair?.testPlan].every(p=>typeof p==='string'&&resolve(p)===p)||!exactKeys(e.config,['path','sha256'])||!isAuthorityDigest(e.config.sha256)||!exactKeys(e.issue,['number','bodySha256','adjudication'])||!Number.isSafeInteger(e.issue.number)||e.issue.number<1||!isAuthorityDigest(e.issue.bodySha256)||!e.issue.adjudication?.trim()||!paths(e.requiredPaths,32)||!paths(e.contextPaths,64)||!exactKeys(e.repair,['allowedPaths','materialPaths','protectedPaths','contract','testPlan','testPlanSha256','generatedDirectories','demonstrationFixture'])||!paths(e.repair.allowedPaths,32)||!paths(e.repair.materialPaths,64)||!paths(e.repair.protectedPaths,128)||!paths(e.repair.generatedDirectories,16)||!isAuthorityDigest(e.repair.testPlanSha256)||typeof e.repair.demonstrationFixture!=='boolean'||!e.repair.contract?.trim()||!exactKeys(e.authorization,['receive','implement','test'])||!Object.values(e.authorization).every(isAuthorityDigest)||!Array.isArray(e.budgets)||e.budgets.length>16||e.budgets.some(b=>!exactKeys(b,['phase','ledgerId','resourceRef','unit','quantity'])||!['analysis','fix','candidate'].includes(b.phase)||!Number.isSafeInteger(b.quantity)||b.quantity<1))throw new Error('formal_entry_invalid');entries.push({entry:e,source});}
  if(new Set(entries.map(e=>e.entry.id)).size!==entries.length)throw new Error('formal_duplicate_entry');return new FormalReviewControls(path,sha256,entries,sources,read,verify,workbenchProject,readPreferences,readWorkInbox,verifyCombination,recoverCombination,projectWork);
 }
 private async read(entry:FormalEntry,source:Source):Promise<FormalSource>{
  const live=await this.readOriginal(entry,source);
  const {issue,issueVersion}=projectFormalIssue(this.projectWork,live.candidate,entry.issue,live.issue);
  return issueVersion?{...live,issue,observedIssue:live.issue,evidence:{...(live.evidence as Row),projectIssueVersion:issueVersion}}:live;
 }
 private entry(id:string){const f=this.entries.find(f=>f.entry.id===id);if(!f)throw new Error('formal_entry_not_selected');return f;}
 configuredDeliverySources(ordinaryWork:boolean){
  return this.entries.flatMap(({entry,source})=>{
   const required=entry.workflowContract==='coding-loop-v2';
   return required||ordinaryWork?[{entry:entry.id,issue:entry.issue.number,required,...source}]:[];
  });
 }
 private nativeCommand(host:QueueFormalRoundHost){
  for(const [session,provider,seat] of [[host.dual.gpt,'Codex','correctness'],[host.dual.codexPeer,'Codex','impact']] as const){
   const command=session?.currentCommandApproval();
   if(command)return {session,command:{...command,provider,seat},respond:(sha256:string,decision:AgyPermissionDecision)=>
     session!.respondToCommandApproval(sha256,decision)};
  }
  const session=host.dual.kimi,command=session?.tool==='agy'?session.currentCommandApproval():null;
  return command&&{session,command:{...command,provider:'Antigravity',seat:'impact' as const},
    respond:(sha256:string,decision:AgyPermissionDecision)=>session!.respondToAgyCommand(sha256,decision)};
 }
 private async catalog(){if(hash(await regular(this.path,128*1024))!==this.sha256)throw new Error('formal_catalog_changed');await this.verify();}
 private public(s:Row,q?:QueueStore){const r=s.terminal?.result,used=this.automaticChecks.get(s.operation)??0,criteria=formalWorkCriteria(s.request.projectCombination??s.recoveredProjectCombination),formalPeer=formalPeerSummary(s.request),controllerActive=this.active.has(s.operation);
  const host=controllerActive&&!s.stopped?this.hosts.get(s.operation):undefined;
  const nativeCommand=host?this.nativeCommand(host)?.command:null;
  const materialStatus=r?.status==='pass'||r?.recordedStatus==='pass'?q?.formalReviews().reviewMaterialStatus(s.operation):undefined;
  const nativeReviewClosed=r?.status==='needs_evidence'&&(!!r.expiredDualCloseoutSha256||!!r.unsentPeerCloseoutSha256||
    ['formal_original_native_turn_interrupted','formal_original_native_input_unsent','formal_agy_permission_interrupted','formal_agy_prompt_interrupted','formal_primary_response_format_invalid','formal_agy_response_format_invalid','formal_agy_response_missing','native_model_cyber_policy_refused','native_model_refused'].includes(s.captureGap?.reason));
  return {id:s.request.id,operation:s.operation,entry:s.request.entry,...(formalPeer?{formalPeer}:{}),...(formalPeerIsAgy(s.request)?{formalPeerCompany:'Google',formalPeerModel:s.request.aiSelections.verifier_impact.model}:{}),...(criteria?{criteriaSha256:hash(canonical(criteria))}:{}),...(s.projectCriteriaStatus?{projectCriteriaStatus:s.projectCriteriaStatus}:{}),...(materialStatus?{materialStatus}:{}),...(s.request.candidateMaterialOnly?{candidateMaterialOnly:true,candidateCancelling:s.candidateCancelling,candidateMaterialChanged:!r?.superseded&&r?.stale?.materialPacket===s.packet}:{}),round:s.request.round,executionRound:s.executionRound,previousOperation:s.request.previousOperation,item:s.item,candidate:s.request.candidate,
   ...(r?.repairScope?{result:{repairScope:r.repairScope,testsPassed:r.fix?.tested?.passed}}:{}),
   ...(s.existingCredits?{existingCreditUse:'through-first-tested-fix'}:{}),
   ...(s.request.nativePrimaryWorkspace?{reviewExecution:s.request.nativePrimaryWorkspace.restriction??'inherit'}:{}),
   phase:s.fixWorkspaceRelease&&!s.fixWorkspaceReleased?'workspace_release_pending':r?.status??s.phase,
   detail:s.canResumeReviewPage&&s.detail?.reason==='executor_rpc_error'&&s.closedBeforeReport?
     {...s.detail,reason:'formal_peer_history_login_required'}:s.fixWorkspaceReleased||nativeReviewClosed?(r?.reason?{reason:r.reason}:null):s.detail,stopped:s.stopped,
   ...(nativeCommand?{nativeCommand}:{}),canCloseEndedFix:s.canCheckEndedFix&&!controllerActive,canCheckInterruptedReview:!controllerActive&&!s.terminal&&(s.canCheckInterruptedReview||['formal_original_native_turn_interrupted','formal_original_native_input_unsent','formal_agy_permission_interrupted','formal_agy_prompt_interrupted','formal_primary_response_format_invalid','formal_agy_response_format_invalid','formal_agy_response_missing'].includes(s.captureGap?.reason)),
   canResumeInterruptedFix:!controllerActive&&s.canResumeInterruptedFix&&!this.hosts.get(s.operation)?.ownsDual(),
   canResumePreparedTest:!controllerActive&&s.canResumePreparedTest,
   canOpenVerifiedRepair:!controllerActive&&s.canOpenVerifiedRepair,
   ...(s.priorReview?{priorReview:{status:s.priorReview.status,batchSha256:s.priorReview.batchSha256,exchangeRounds:s.priorReview.exchangeRounds}}:{}),
   canResumeReviewPage:!controllerActive&&s.canResumeReviewPage&&!this.hosts.get(s.operation)?.ownsDual(),
   canCloseExpiredDual:!controllerActive&&s.canCloseExpiredDual&&!this.hosts.get(s.operation)?.ownsDual(),canCloseUnsentPeer:!controllerActive&&s.canCloseUnsentPeer&&!this.hosts.get(s.operation)?.ownsDual(),canCloseSourceInterruptedReview:!controllerActive&&s.canCloseSourceInterruptedReview&&!this.hosts.get(s.operation)?.ownsDual(),canCheckRefusedReview:!controllerActive&&!s.terminal&&(s.canCheckRefusedReview||['native_model_cyber_policy_refused','native_model_refused'].includes(s.captureGap?.reason)),controllerActive,ownsOriginalSessions:this.hosts.get(s.operation)?.ownsDual()===true,automaticContinuation:{used,limit:automaticCheckLimit,exhausted:used>=automaticCheckLimit},resourcesSettled:s.resourcesSettled,holdsTarget:s.holdsTarget,...(missingHistoricalWorkTest(s.request,criteria)?{legacyWorkTestMissing:true}:{}),canCloseUnstarted:s.canCheckUnstarted&&!controllerActive&&!this.hosts.has(s.operation),executionKind:s.request.executionKind,demonstrationFixture:s.request.project.demonstrationFixture,...(s.request.workflowReview?{workflowRevision:s.request.workflowReview.correctness.revision}:{}),stages:s.stages.map((s:Row)=>({key:s.stage.key,role:s.stage.role,dispatched:s.dispatched,returned:!!s.returned,...(s.returned?.proof?.native?.company?{company:s.returned.proof.native.company,sessionId:s.returned.proof.native.sessionId,...(s.returned.proof.native.role?{actualRole:s.returned.proof.native.role}:{})}:{})})),newModelInputs:0};}
 private async verifyHistoricalWork(q:QueueStore,s:Row,use:ValidationUse='execution'){
  const records=q.formalReviews(),request=s.request as FormalFrozenRequest,source=request.historicalWorkTestSource?records.state(request.historicalWorkTestSource):s;
  const original=source.stages.find((stage:Row)=>stage.stage.role==='test'&&stage.stage.key==='round-'+request.round+'/test-1');
  const proof=original?.returned?.result as FormalWorkVerification|undefined;
  const workspace=join(source.request.directory,'historical-work','workspace');
  const revisions=(request.material.sourceEvidence as Row|undefined)?.adoptedProjectSupplements as AdoptedRepairRevision[]|undefined;
  if(!proof&&!request.historicalWorkTestSource){
   await verifiedFormalWorkTests(request.projectWorkTest!,undefined,request.candidate.H,revisions,workspace);
   return undefined;
  }
  const assertSource=(queue:QueueStore)=>{
   const records=queue.formalReviews();
   const current=records.state(source.operation);
   assertRepairNotRevoked(s.request.directory);
   assertRepairNotRevoked(current.request.directory);
   if(current.stopped||!current.resourcesSettled||!current.request.historicalWorkRevalidation||
      current.request.historicalWorkTestSource||canonical(current.request.candidate)!==canonical(request.candidate)||
      current.request.previousOperation!==request.previousOperation||canonical(current.request.projectWorkTest)!==canonical(request.projectWorkTest))
    throw new Error('formal_historical_work_test_capture_changed');
   records.assertHistoricalWorkAuthority(source.operation,original?.stage.authorization);
  };
  assertSource(q);
  if(!proof||!original.dispatched||canonical(original.stage.candidate)!==canonical(request.candidate)||
     original.stage.action.payloadSha256!==proof.binding.testPlanSha256||
     request.historicalWorkTestSource&&canonical(proof)!==canonical(request.projectWorkVerification))
   throw new Error('formal_historical_work_test_capture_changed');
  const checkOriginals=historicalWorkOriginals(proof);
  const result=await regular(join(proof.directory,'result.json'),32*1024*1024);
  if(original.returned.proof.originals['result.json']?.sha256!==hash(result))
   throw new Error('formal_historical_work_test_capture_changed');
  await verifiedFormalWorkTests(request.projectWorkTest!,proof,request.candidate.H,revisions,workspace,undefined,use);
  const check=(queue=q)=>{assertSource(queue);checkOriginals();};
  check();
  return {proof,check,operation:source.operation as string};
 }
 private async currentView(q:QueueStore,s:Row,recover?:RecoverCombination,releaseOriginals?:ReleaseOriginal[],
   use:ValidationUse='execution'){
  if(s.terminal?.result.status==='pass'&&s.request.previousOperation){
   try{
    if(s.request.historicalWorkRevalidation){
     const historical=await this.verifyHistoricalWork(q,s,use);
     if(historical)releaseOriginals?.push(historical.check);
    }else if(s.request.projectWorkTest){
     const original=releaseOriginals&&s.request.projectWorkVerification?
      historicalWorkOriginals(s.request.projectWorkVerification):undefined;
     await verifiedFormalWorkTests(s.request.projectWorkTest,s.request.projectWorkVerification,s.request.candidate.H,
      s.request.material.sourceEvidence?.adoptedProjectSupplements,undefined,s.request.project,use);
     if(original){original();releaseOriginals!.push(original);}
    }
    else if(formalWorkCriteria(await this.combination(q,s,false,recover)))throw new Error('formal_project_work_test_capture_changed');
   }
   catch{return {...s,terminal:{result:{...s.terminal.result,status:'needs_evidence',recordedStatus:'pass',reason:'formal_project_work_test_capture_changed'}}};}
  }
  if(s.terminal?.result.status==='pass'&&s.request.material?.sourceEvidence?.adoptedProjectSupplements?.length){
   try{
    if(!s.request.supplementVerification)throw new Error('formal_fixed_supplement_test_capture_changed');
    const original=releaseOriginals?historicalWorkOriginals(s.request.supplementVerification):undefined;
    await verifiedRepairSupplementTests(s.request.supplementVerification,s.request.candidate.H,s.request.material.sourceEvidence.adoptedProjectSupplements,use);
    if(original){original();releaseOriginals!.push(original);}
   }
   catch{return {...s,terminal:{result:{...s.terminal.result,status:'needs_evidence',recordedStatus:'pass',reason:'formal_fixed_supplement_test_capture_changed'}}};}
  }
  return s;
 }
 private async criteriaView(q:QueueStore,s:Row){
  if(s.terminal?.result.status!=='pass'||!s.request.projectWork&&!s.request.projectCombination)return s;
  try{
   await this.checkReviewCriteria(q,s);
   // Preserve older verdicts, which did not carry a formal criteria identity.
   return {...s,projectCriteriaStatus:formalWorkCriteria(s.request.projectCombination)?'current':'historical'};
  }catch(error){
   return {...s,projectCriteriaStatus:error instanceof FormalWorkCriteriaChanged?'historical':'unknown'};
  }
 }
 private async checkReviewCriteria(q:QueueStore,s:Row,supplement?:PublishedSupplementCheck,work?:StoredWorkCheck){
  const binding=await this.combination(q,s,false,work?.recover);
  if(!binding)throw new Error('formal_original_project_work_changed');
  return (await this.checkWorkTest(binding,s.request.project,s.request.projectWorkTest??null,supplement,!!s.request.workflowReview,work?.verify)).check;
 }
 async hasConfiguredDualReview(store:string,item:string){
  if(!this.entries.some(({entry,source})=>entry.workflowContract==='coding-loop-v2'&&source.store===store&&source.item===item))
   return false;
  await this.catalog();
  return true;
 }
 async deliveryWorkCheckpoint(q:QueueStore,operation:string,work?:StoredWorkCheck){
  await this.catalog();
  const records=q.formalReviews(),s=await this.currentView(q,records.state(operation),work?.recover),{source}=this.entry(s.request.entry);
  if(source.store!==q.directory||s.terminal?.result.status!=='pass')throw new Error('formal_delivery_current_work_source_required');
  return this.checkReviewCriteria(q,s,undefined,work);
 }
 async state(id?:string){
  const entries=id===undefined?this.entries:[this.entry(id)];
  return Promise.all(entries.map(async({entry,source})=>{
  const base={id:entry.id,source:source.id,queue:hash(canonical(['formal-review-queue',source.store])),issue:entry.issue,
    ...(entry.workflowContract?{workflowContract:entry.workflowContract}:{})};
  let q:QueueStore|undefined;
  try{
   const opened=q=await QueueStore.open(source.store);
   const all=q.formalReviews().forEntry(entry.id,true),parents=all.filter(s=>s.request.entry===entry.id);
    let nextFormalPeer,blockedReviewMode;
    if(entry.workflowContract&&this.readPreferences)try{
     const snapshot=this.readPreferences();
     const aiSelections=withAIPreferences(snapshot,()=>captureFormalReviewAI(snapshot.scope.repository.fullName));
     const peer=aiSelections.verifier_impact;
     if(peer){
       const mode=selectFormalPeerMode(peer);
       if(mode)nextFormalPeer=formalPeerSelection(peer);
       else if(peer.tool==='agy')nextFormalPeer={company:'Google',label:'跨公司正式审核',model:peer.model,effort:peer.effort,crossCompany:true};
       if(snapshot.nativeExecution&&snapshot.nativeExecution!=='inherit'&&!mode)
         blockedReviewMode=snapshot.nativeExecution;
     }
    }catch{/* The authoritative prepare reports any unavailable selection. */}
   const verifiers=all.filter(s=>s.request.candidateMaterialOnly&&
     parents.some(parent=>parent.operation===s.request.previousOperation)&&(s.holdsTarget||s.terminal?.result.status==='closed_unstarted'));
    return {...base,problem:undefined,queue:hash(canonical(['formal-review-queue',q.directory])),...(nextFormalPeer?{nextFormalPeer}:{}),...(blockedReviewMode?{blockedReviewMode}:{}),
     requests:await Promise.all([...parents,...verifiers].map(async s=>this.public(await this.criteriaView(opened,await this.currentView(opened,s,undefined,undefined,'recorded')),opened)))};
  }catch(error){
   return {...base,requests:[],problem:error instanceof Error?error.message:'formal_original_state_unavailable'};
  }finally{q?.close();}
 }));}
 private async installedMerge(live:FormalSource,store:string,selected:Row,tree:string,runtimeHead:string,runtimeObjects?:string){
  const observed=live.observation?.result.candidate,request=selected.request,expected=request.candidate;
  if(!live.observation?.result.complete||observed?.state!=='closed'||observed.draft!==false||
     !Number.isSafeInteger(observed.repositoryId)||observed.repositoryId<=0||
     observed.pr!==expected.pr||observed.repository!==expected.repository||observed.H!==expected.H||
     observed.B!==live.candidate.B||observed.targetRef!==expected.target)return null;
  const prReads=live.observation.records.filter(r=>r.kind==='pr'&&r.status===200).map(r=>JSON.parse(r.body.toString()));
  const commit=prReads[0]?.merge_commit_sha;
  if(prReads.length!==2||!shaPattern.test(commit??'')||runtimeHead!==expected.H&&runtimeHead!==commit||
     !prReads.every(pr=>pr.number===expected.pr&&pr.state==='closed'&&pr.merged===true&&pr.merge_commit_sha===commit&&
       pr.head?.sha===expected.H&&pr.head.repo?.id===observed.repositoryId&&pr.base?.ref===expected.target&&pr.base.repo?.id===observed.repositoryId))return null;
  const matches=[];
  for(const directory of new Set(this.sources.map(source=>source.store))){
   const proof=await QueueStore.observeManagedRelease(directory,{repository:expected.repository,repositoryId:observed.repositoryId,pr:expected.pr,mergeCommit:commit});
   if(proof)matches.push({directory,proof});
  }
  if(matches.length!==1)return null;
  const {directory,proof}=matches[0]!,{binding,formal}=proof,adoption=request.material.adoptedScope?.adoption;
  const workflow=request.workflowReview?.correctness;
  if(proof.executionKind!=='external'||binding.H!==expected.H||binding.B!==expected.B||binding.targetRef!==expected.target||binding.T!==tree||
     !adoption||workflow?.executionContract!=='coding-loop-v2'||formal.operation!==selected.operation||
     formal.requestSha256!==selected.requestSha256||formal.requestSha256!==hash(canonical(request))||
     formal.terminalSha256!==hash(canonical(selected.terminal.result))||formal.materialSha256!==request.material.sha256||
     formal.requirementsSha256!==expected.requirementsSha256||formal.workflowRevision!==workflow.revision||formal.workflowPackageSha256!==workflow.packageSha256||
     (directory===store?(formal.sourceSha256!==undefined||formal.adoption!==adoption||formal.packet!==selected.packet):
       formal.sourceSha256!==hash(canonical([store,selected.item,selected.packet,adoption]))))return null;
  const work=request.projectCombination as FormalCombinationBinding|undefined;
  if(work?.shared&&(!work.integration||
     (!request.previousOperation||work.H===expected.H)&&work.integration.tree!==tree||
     canonical(formal.sharedCombination??null)!==canonical({H:expected.H,B:expected.B,target:expected.target,tree,
       testedH:work.H,criteria:work.criteria,adopted:request.material.sourceEvidence?.projectSharedSupplement})))return null;
  let actual:Awaited<ReturnType<typeof inspectActualMergeRelease>>|undefined;
  const assertActualGit=()=>{
   if(proof.actual)assertGitTreeParents(runtimeObjects??request.project.objects,commit,proof.actual.tree,[proof.actual.base,binding.H]);
  };
  if(proof.actual){
   if(runtimeHead!==commit)return null;
   try{
    assertActualGit();
    actual=await inspectActualMergeRelease(proof.actual);
    if(!actual.equivalent&&(actual.formal?.workflowRevision!==workflow.revision||actual.formal?.workflowPackageSha256!==workflow.packageSha256))return null;
   }catch{return null;}
  }
  // Either the provider already proved this target tip, or the local Git objects
  // prove the exact merge remains in the currently observed target history.
  const observedTip=live.candidate.B;
  if(observedTip!==proof.targetTip&&observedTip!==commit){
   try{await gitReadOnly(proof.actual&&runtimeObjects||request.project.objects,['merge-base','--is-ancestor',commit,observedTip]);}
   catch{return null;}
  }
  const basis:InstalledMergeBasis={repositoryId:binding.repositoryId,target:binding.targetRef,reviewedBase:binding.B,observedTip};
  return {basis,merge:{operation:proof.operation,commit:proof.commit,targetTip:observedTip},
    ...(actual&&proof.actual?{actual:{store:proof.actual.store,report:proof.actual.report,base:proof.actual.base,tree:proof.actual.tree,
      validationSha256:proof.actual.validationSha256,review:actual.equivalent?'equivalent' as const:'actual-merge-review' as const,
      assertCurrent:(locked:QueueStore)=>{assertActualGit();actual.assertCurrent(locked);}}}:{}),
    original:{directory,lookup:{repository:expected.repository,repositoryId:observed.repositoryId,pr:expected.pr,mergeCommit:commit},
      sha256:hash(canonical(proof))}};
 }
 async workflowReleaseProof(revision:string,runtimeHead:string,runtimeFilesSha256:string,packageSha256?:string,
   installedWork?:(request:FormalFrozenRequest,issue:FormalSource['issue'],source:Source,merge?:InstalledMergeBasis)=>StoredWorkCheck,
   runtimeObjects?:string):Promise<WorkflowActivationProof|null>{
  await this.catalog();
  const releaseStores=[...new Set(this.sources.map(source=>source.store))];
  const merged=(await Promise.all(releaseStores.map(store=>QueueStore.observeManagedReleaseCandidates(store,runtimeHead)))).flat();
  const proofs:WorkflowActivationProof[]=[];
  for(const {entry,source} of this.entries){
   const q=await QueueStore.open(source.store);
   try{
    const records=q.formalReviews(),all=records.forEntry(entry.id);
    // A release can install the reviewed head itself or the exact result of
    // a managed merge. A different PR with neither identity needs no live read.
    if(!all.some(s=>s.request.candidate.H===runtimeHead||merged.some(m=>sameFormalPR(m,s.request.candidate))))continue;
    const live=await this.read(entry,source),selected=all.findLast(s=>sameFormalPR(s.request.candidate,live.candidate));
    if(!selected||selected.stopped||selected.holdsTarget||selected.request.executionKind!=='native_capture'||selected.request.project.demonstrationFixture||
       selected.request.workflowReview?.correctness.revision!==revision||
       packageSha256!==undefined&&selected.request.workflowReview?.correctness.packageSha256!==packageSha256||!selected.resourcesSettled||
       selected.request.peerMode||selected.terminal?.result.formalPeer||selected.terminal?.result.status!=='pass')continue;
    // The selected operation owns its two complete sessions. Its predecessor
    // supplies repair provenance and inherited stops, not the release verdict.
    const snapshot=q.workflowReleaseSnapshot(entry.id,selected.item,selected.operation);
    if(!snapshot.applicable)continue;
    const bound=!!(selected.request.projectWork||selected.request.projectCombination||selected.request.projectWorkTest);
    const report=q.status([],[],[],[selected.item]).items[0];
    if(!report?.summary.evidenceComplete||!report.summary.reportId||snapshot.reportId!==report.summary.reportId)continue;
    const expected=selected.request.candidate,tree=await gitReadOnly(selected.request.project.objects,['rev-parse',expected.H+'^{tree}']);
    if(report.summary.tree!==tree||!selected.request.material.sourceEvidence?.candidateMaterial?.some((original:Row)=>
       original.item===selected.item&&original.summary?.evidenceComplete===true&&
       original.summary.reportId===report.summary.reportId&&original.summary.tree===tree))continue;
    if(live.candidate.H!==expected.H||live.candidate.target!==expected.target||
       live.candidate.repository!==expected.repository||live.candidate.pr!==expected.pr||
       (live.evidence as Row)?.materialSha256!==selected.request.material.sourceEvidence?.materialSha256||
       hash(live.issue.body)!==entry.issue.bodySha256)continue;
    const closed=live.observation?.result.candidate?.state==='closed';
    const published=closed?await this.installedMerge(live,q.directory,selected,tree,runtimeHead,runtimeObjects):null;
    const shared=!!selected.request.projectCombination?.shared;
    if(shared&&(!published||!installedWork))continue;
    if(closed){if(!published)continue;}
    else{
     if(runtimeHead!==expected.H||live.candidate.B!==expected.B)continue;
     const current=records.currentSource(selected.item);
     if(!current.current||current.prerequisites.length)continue;
    }
    let checkWork:Awaited<ReturnType<VerifyCombination>>|undefined;
    const releaseOriginals:ReleaseOriginal[]=[];
    try{
     const work=bound?installedWork?.(selected.request,live.observedIssue??live.issue,source,published?.basis):undefined;
     const checked=await this.currentView(q,selected,work?.recover,releaseOriginals);
     if(checked.terminal?.result.status!=='pass')continue;
     if(bound){
      if(!work&&!formalWorkCriteria(selected.request.projectCombination))continue;
      checkWork=await this.checkReviewCriteria(q,checked,undefined,work);
      checkWork();
     }
    }catch{continue;}
    const original=published?.original,actual=published?.actual,stores=[...(checkWork?.stores??[]),...releaseStores,...(actual?[actual.store]:[])];
    const withCurrent=<T>(commit:()=>T)=>{
     let committing=false;
     try{
      // Same order as ordinary validation startup: preparation, queues, settings.
      return ProjectWorkStore.withReleaseSnapshot(checkWork?.preparations,assertPreparation=>
       QueueStore.withWorkflowReleaseSources(source.store,stores,(locked,assertFiles)=>{
        assertFormalDeliveryFile({path:this.path,sha256:this.sha256});
        const formal=locked.get(source.store)!,current=formal.workflowReleaseSnapshot(entry.id,selected.item,selected.operation);
        if(!current.applicable||current.sha256!==snapshot.sha256)throw new Error('formal_release_changed');
        if(original){
         const receipts=releaseStores.flatMap(store=>{
          const receipt=locked.get(store)!.merges().releaseProof(original.lookup);
          return receipt?[{store,receipt}]:[];
         });
         if(receipts.length!==1||receipts[0]!.store!==original.directory||hash(canonical(receipts[0]!.receipt))!==original.sha256)
          throw new Error('formal_release_changed');
        }
        if(actual)actual.assertCurrent(locked.get(actual.store)!);
        checkWork?.();
        for(const assertOriginal of releaseOriginals)assertOriginal(formal);
        assertPreparation();assertFiles();
        committing=true;
        return commit();
       }));
     }catch(error){
      if(committing)throw error;
      throw new Error('coding_workflow_activation_evidence_required',{cause:error});
     }
    };
    proofs.push({runtimeHead,runtimeFilesSha256,operation:selected.operation,materialSha256:selected.request.material.sha256,testReport:actual?.report??report.summary.reportId,
     release:{repository:expected.repository,pr:expected.pr,H:expected.H,B:expected.B,target:expected.target,tree,...(published?{merge:published.merge}:{}),
       ...(actual?{actual:{base:actual.base,tree:actual.tree,validationSha256:actual.validationSha256,review:actual.review}}:{})},withCurrent});
   }finally{q.close();}
  }
  return proofs.length===1?proofs[0]!:null;
 }
 async resolveWork(issue:{number:number;bodySha256:string},H:string,criteria?:WorkIntegrationCriteria,links:readonly {repository:string;pr:number;H:string;B:string;target:string;current:boolean;scope:unknown}[]=[]){
  const matches=new Map<string,typeof links[number]>();
  for(const link of links)if(link.current&&link.H===H)matches.set(canonical([link.repository.toLowerCase(),link.pr,link.H,link.B,link.target,link.scope]),link);
  if(matches.size>1)return {match:null,problem:'project_work_multiple_current_prs'};
  if(links.length&&!matches.size)return {match:null,problem:'project_work_pr_link_historical'};
  const linked=matches.values().next().value;
  const matched:Array<{entry:string;source:string;candidate:FormalSource['candidate'];criteriaSha256?:string;
    tested?:{report:string;tree:string}}>=[];
  for(const {entry,source} of this.entries){
   if(entry.issue.number!==issue.number||entry.issue.bodySha256!==issue.bodySha256)continue;
   if(linked&&source.formalPR&&!sameFormalPR(linked,source.formalPR))continue;
   const q=await QueueStore.open(source.store);
   try{
    const records=q.formalReviews(),configured=records.currentSource(source.item);
    if(source.formalPR&&!sameFormalPR(configured.candidate,source.formalPR))throw new Error('formal_delivery_source_changed');
    const {repository,pr,targetRef}=configured.candidate;
    const items=q.candidateStatuses({repository,pr,targetRef,H,...(linked?{B:linked.B}:{})})
      .filter(item=>canonical(item.context.scope)===canonical(configured.context.scope));
    for(const item of items){
     const {repository,pr,B,targetRef}=item.candidate;
     if(linked&&(repository.toLowerCase()!==linked.repository.toLowerCase()||pr!==linked.pr||B!==linked.B||targetRef!==linked.target))continue;
     const observation=records.currentSource(item.id);
     if(observation.current&&!observation.prerequisites.length&&(!linked||canonical(linked.scope)===canonical(observation.context.scope)))
      matched.push({entry:entry.id,source:source.id,candidate:{repository,pr,H,B,target:targetRef},...(criteria?{criteriaSha256:hash(canonical(criteria))}:{}),
       ...(item.summary.evidenceComplete&&item.summary.reportId&&item.summary.tree?{tested:{report:item.summary.reportId,tree:item.summary.tree}}:{})});
    }
   }finally{q.close();}
  }
  return {match:matched.length===1?matched[0]!:null,problem:matched.length===1?null:matched.length?'project_work_multiple_current_prs':'project_work_formal_source_required'};
 }
 async forWork(issue:{number:number;bodySha256:string},H:string,criteria?:WorkIntegrationCriteria){
  return (await this.resolveWork(issue,H,criteria)).match;
 }
 private async endedRepairSupplement(s:Row,stage:Row,entry:FormalEntry,source:Source,published?:Omit<PublishedRepairPredecessor,'image'>&PublishedFormalPeerEvidence,revalidated?:FormalWorkVerification):Promise<EndedRepairSupplement>{
   const result=s.terminal?.result,report=stage.returned?.result;
   const changed=!!published;
   if(!s.request.workflowReview||s.stopped||!s.resourcesSettled||result?.status!==(changed?'awaiting_publication':'needs_evidence')||
      (!changed&&(report?.decision!=='no_change'||canonical(result.report)!==canonical(report)))||
      s.stages.some((item:Row)=>item.dispatched&&!item.returned))
     throw new Error('formal_repair_supplement_writer_unresolved');
   const round=s.executionRound,originalH=s.request.candidate.H,H=changed?result.fix.H1:originalH;
   if(!['round-'+round+'/fix',...(changed?['round-'+round+'/fix-supplement']:[])].includes(stage.stage.key))
     throw new Error('formal_repair_supplement_writer_unresolved');
   const currentRound=s.stages.filter((row:Row)=>row.stage.key.startsWith('round-'+round+'/'));
   const segment=reviewSegment({stage:stage.stage,returned:stage.returned},currentRound);
   const directory=reviewSegmentPath(join(s.request.directory,'round-'+round+'-correctness-initial'),segment);
   const root=join(s.request.directory,round===s.request.round?'project':'project-round-'+round),workspace=join(root,'workspace'),operation=join(root,'operation');
   const json=async(path:string)=>JSON.parse((await regular(path,16*1024*1024)).toString());
   const process=await json(join(directory,'process.json')),capture=await readRepairSession(directory),native=stage.returned.proof.native;
   const final=capture.turns.at(-1),pairs=await json(join(directory,'reconciled-tools.json')) as Array<{request:any;response:any}>;
   const retained=async(dir:string,originals:Row,name:string,prefix=false)=>{
     const bytes=await regular(join(dir,name),reviewFileBytes(name,16*1024*1024)),ref=originals[name];
     if(!ref||bytes.length<ref.bytes||!prefix&&bytes.length!==ref.bytes||hash(bytes.subarray(0,ref.bytes))!==ref.sha256)
       throw new Error('formal_repair_supplement_writer_unresolved');
   };
   const nativeWorkspace=s.request.nativePrimaryWorkspace;
   const required=nativeWorkspace?nativeProjectTurnCaptureFiles:
     ['stdin.ndjson','stdout.ndjson','process.json','executable.json','launch.json','effective-config.json'];
   for(const name of required)
     await retained(directory,stage.returned.proof.originals,name,name.endsWith('.ndjson'));
   if(process.status!=='spawn_attempted'||processState(process.pid)!=='ended'||capture.binding.sessionId!==native.sessionId||
      capture.binding.threadId!==native.threadId||capture.binding.run!==s.request.directory||final?.id!==native.turnId||
      capture.binding.candidate.H!==originalH||capture.binding.inputManifestSha256!==s.request.material.sha256||
      canonical(JSON.parse(final?.final?.text??'null'))!==canonical(report)||
      !nativeWorkspace&&pairs.some(pair=>!['tongxu_read_file','tongxu_run_tests',...(changed?['tongxu_replace_file',...(s.request.project.formalProjectFileTools===projectFileMovesVersion?['tongxu_create_file','tongxu_delete_file','tongxu_rename_file']:[])]:[])].includes(pair.request?.params?.tool)))
     throw new Error('formal_repair_supplement_writer_unresolved');
   if(await exists(join(directory,'native-tool-transports.json'))){
     const transports=await json(join(directory,'native-tool-transports.json'));
     if(transports.some((item:Row)=>item.appServerPid!==process.pid||!Array.isArray(item.observedHelperPids)||
         item.observedHelperPids.some((pid:unknown)=>processState(pid)!=='ended')))
       throw new Error('formal_repair_supplement_writer_unresolved');
   }
   const plan=await json(join(root,'plan.json')),grant=await json(join(root,'grant.json'));
   if(plan.workspace!==workspace||plan.grant!==join(root,'grant.json')||canonical(plan.project?.sourceCandidate)!==canonical(s.request.project.candidate)||
      grant.H!==originalH||grant.workspace!==workspace||await exists(join(workspace,'.git','tongxu-writer.json')))
     throw new Error('formal_repair_supplement_writer_unresolved');
   const testDirectory=join(operation,'tests'),tests=new Map<string,Row>();
   for(const pair of pairs.filter(item=>!nativeWorkspace&&item.request.params.tool==='tongxu_run_tests')){
     const id=pair.request.params.callId;
     if(typeof id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(id))throw new Error('formal_repair_supplement_writer_unresolved');
     tests.set('tool-'+id,pair.response.result);
   }
   const directories=await exists(testDirectory)?await readdir(testDirectory):[];
   const reused=changed?result.fix.reviewFixRecord.independentTestCallId:undefined;
   const finalTest=reused===undefined?'formal-final':'tool-'+reused;
   if(reused!==undefined&&(!tests.has(finalTest)||!pairs.some(pair=>pair.request.params.callId===reused&&
     s.stages.some((item:Row)=>item.stage.role==='fix'&&item.returned?.proof.native.turnId===pair.request.params.turnId))))
     throw new Error('formal_repair_supplement_writer_unresolved');
   if(canonical(directories.sort())!==canonical([...tests.keys(),...(changed&&reused===undefined?[finalTest]:[])].sort()))throw new Error('formal_repair_supplement_writer_unresolved');
   for(const [name,reply] of tests){
     const {result}=await readFailedValidationTests(join(testDirectory,name),plan,false);
     if(canonical(projectModelTestResult(result))!==canonical(JSON.parse(reply.contentItems[0].text)))
       throw new Error('formal_repair_supplement_writer_unresolved');
   }
   const releases=(await readdir(join(operation,'ownership-history'))).filter(name=>name.endsWith('-released.json'));
   if(releases.length!==1)throw new Error('formal_repair_supplement_writer_unresolved');
   const released=await json(join(operation,'ownership-history',releases[0]!)),lease=released.lease;
   if(lease?.operation!==operation||lease.status!=='held'||released.outcome!==result.status||
      releases[0]!==lease.generation+'-released.json'||canonical(lease)!==canonical(await json(join(operation,'ownership-history',lease.generation+'-lock.json')))||
      canonical(await json(join(operation,'handoff-'+lease.generation+'-1.json')))!==canonical({from:'trusted-preparer',to:native.sessionId,
        sessionContinuity:'same_fact_verifier_session',grant,lease,verifiedTreeSha256:grant.treeSha256,backgroundCommands:'none-active-in-managed-workspace'}))
     throw new Error('formal_repair_supplement_writer_unresolved');
   const current=await tree(workspace,true,!!nativeWorkspace);
   await checkRepairIndex(workspace,operation,[],current,undefined,true);
   if(nativeWorkspace||s.request.project.formalProjectFileTools===projectFileMovesVersion){
     const scope={protectedPaths:s.request.project.protectedPaths};
     if(!s.request.project.projectFiles||canonical(grant.projectFiles)!==canonical(scope)||grant.allowedPaths.length)
       throw new Error('formal_repair_supplement_writer_unresolved');
     const wire=(await regular(join(directory,'stdin.ndjson'),16*1024*1024)).toString().trim().split('\n').map(line=>JSON.parse(line));
     const resumed=!!nativeWorkspace&&segment>0;
     const starts=wire.filter(row=>row.method===(resumed?'thread/resume':'thread/start'));
     if(starts.length!==1||resumed!==(capture.binding.nativeResumeReplyId!==undefined))
       throw new Error('formal_repair_supplement_writer_unresolved');
     let replay=await json(join(root,'initial-tree.json'));
     if(treeHash(replay)!==grant.treeSha256)throw new Error('formal_repair_supplement_writer_unresolved');
     if(nativeWorkspace){
       // A native reviewer edits its own checkout. It has no host edit
       // receipts. Bind its sealed configuration and the actual Git delta
       // to the same release, final tree and registered tests below.
       const settings=await json(join(directory,'native-project.json')),start=starts[0].params;
       // readRepairSession verifies the resume chain and its two history
       // observations. Match just this transport to its own returned stages.
       const local=currentRound.filter((row:Row)=>row.returned&&['reviewer','fix'].includes(row.stage.role)&&
         reviewSegment({stage:row.stage,returned:row.returned},currentRound)===segment);
       const inputs=wire.filter(row=>row.method==='turn/start');
       const received=(await regular(join(directory,'stdout.ndjson'),reviewFileBytes('stdout.ndjson',16*1024*1024)))
         .toString().trim().split('\n').map(line=>JSON.parse(line));
       if(inputs.length!==local.length||local.length!==capture.binding.turnIds.length||
          local.some((row:Row,i:number)=>{
            const proof=row.returned.proof;
            return proof.native.sessionId!==native.sessionId||proof.native.threadId!==native.threadId||
              proof.native.turnId!==capture.binding.turnIds[i]||
              hash(inputs[i]?.params?.input?.[0]?.text??'')!==(proof.followupSha256??row.stage.inputSha256);
          })||!closedReviewCommands(capture.binding,wire,received,pairs))
         throw new Error('formal_repair_supplement_writer_unresolved');
       if(resumed)await retained(directory,stage.returned.proof.originals,'implementation-resume.json');
       if(!plan.project.nativeWorkingTree||!s.request.project.nativeWorkingTree||!ownedProcessGroupEnded(process.pid)||
          settings.workspace!==workspace||capture.binding.workspace!==workspace||start.cwd!==workspace||
          settings.requested!==nativeWorkspace.restriction||start.sandbox!==nativeWorkspace.restriction||
          start.dynamicTools!==undefined)
         throw new Error('formal_repair_supplement_writer_unresolved');
       const paths=changedWorkspacePaths(replay,current,grant);
       const gitPaths=(await gitReadOnly(workspace,['diff','--no-renames','--name-only','-z',originalH,H,'--'])).split('\0').filter(Boolean).sort();
       if(canonical(paths)!==canonical(gitPaths)||canonical(paths)!==canonical(changed?result.fix.changedPaths:[]))
         throw new Error('formal_repair_supplement_writer_unresolved');
     }else{
       if(canonical(starts[0].params.dynamicTools)!==canonical(projectRepairToolsFor(undefined,true,projectFileMovesVersion)))
         throw new Error('formal_repair_supplement_writer_unresolved');
       const fixTurns=new Set(s.stages.filter((row:Row)=>row.stage.role==='fix'&&row.stage.key.startsWith('round-'+round+'/'))
         .map((row:Row)=>row.returned?.proof.native?.turnId));
       for(const pair of pairs){
         const p=pair.request.params;
         if(!fixTurns.has(p.turnId)){
           if(!['tongxu_read_file','tongxu_run_tests'].includes(p.tool))throw new Error('formal_repair_supplement_writer_unresolved');
           continue;
         }
         if(typeof p.callId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(p.callId))throw new Error('formal_repair_supplement_writer_unresolved');
         replay=replayToolReceipt(replay,p,await json(join(operation,'calls',p.callId+'.json')),pair.response.result,[],undefined,scope);
       }
       if(treeHash(replay)!==treeHash(current))throw new Error('formal_repair_supplement_writer_unresolved');
     }
   }
   if(changed){
     const peerStage=currentRound.findLast((row:Row)=>row.stage.role==='verifier_impact'&&row.returned);
     if(!peerStage)throw new Error('formal_repair_supplement_writer_unresolved');
     const peer=reviewSegmentPath(join(s.request.directory,'round-'+round+'-impact-initial'),reviewSegment(peerStage,currentRound));
     await checkCapture(peer);
     const exit=await json(join(peer,'exit.json')),peerProcess=await json(join(peer,'process.json'));
     const lastPeer=s.stages.findLast((item:Row)=>item.stage.role==='verifier_impact'&&item.stage.key.startsWith('round-'+round+'/')&&item.returned);
     if(!lastPeer||peerProcess.status!=='spawn_attempted'||processState(peerProcess.pid)!=='ended')
       throw new Error('formal_repair_supplement_writer_unresolved');
     if(formalPeerIsAgy(s.request)){
       if(!ownedProcessGroupEnded(peerProcess.pid))throw new Error('formal_repair_supplement_writer_unresolved');
       readCaptureGapOriginals(peer,['stdin.ndjson','stdout.ndjson','stderr.txt','process.json','capture-status.json','exit.json'],undefined,true);
     }else if(exit.code!==0||exit.signal!==null)throw new Error('formal_repair_supplement_writer_unresolved');
     if(s.request.peerMode)await closedFormalCodexPeer(peer,lastPeer.returned,s.request);
     for(const name of ['stdin.ndjson','stdout.ndjson',...(!s.request.peerMode?['prompt-boundaries.ndjson']:[]),'process.json'])
       await retained(peer,lastPeer.returned.proof.originals,name,name.endsWith('.ndjson'));
     const fix=result.fix,binding=fix.testCandidateBinding;
     if(fix.workspace!==workspace||published.workspace!==workspace||fix.sessionId!==native.sessionId||fix.threadId!==native.threadId||
        fix.H0!==originalH||binding.candidate.H!==H||await git(workspace,['rev-parse','--verify',H+'^'])!==originalH||
        hash(await regular(join(root,'config.json')))!==s.request.configRef.sha256||
        canonical(await json(join(root,'request.json')))!==canonical({...s.request.project,executionRoot:root})||
        plan.project.testPlan!==join(root,'test-plan.json')||plan.project.testPlanSha256!==s.request.project.testPlanSha256)
       throw new Error('formal_repair_supplement_writer_unresolved');
     const tested=(await readFailedValidationTests(join(testDirectory,finalTest),plan,false)).result;
     if(!tested.passed||treeHash(current)!==tested.candidateTreeSha256||canonical(projectModelTestResult(tested))!==canonical(fix.tested)||
        canonical(await bindProjectTestToCandidate(workspace,binding.candidate,tested))!==canonical(binding))
       throw new Error('formal_repair_supplement_current_base_required');
     const testedImage=async(test:string)=>{
       const {connection}=await json(join(test,'runtime','probe','execution.json'));
       return connection.imageId??connection.config.image;
     };
     const image=await testedImage(join(testDirectory,finalTest)),supplement=fix.reviewFixRecord.supplementVerification;
     const workTest=fix.reviewFixRecord.projectWorkVerification;
     const connection=async(test:string)=>(await json(join(test,'runtime','probe','execution.json'))).connection;
     if(revalidated&&canonical(await connection(revalidated.directory))!==canonical(await connection(join(testDirectory,finalTest))))
       throw new Error('formal_repair_supplement_test_config_changed');
     if(!/^sha256:[a-f0-9]{64}$/.test(image)||supplement&&await testedImage(supplement.directory)!==image||
        workTest&&await testedImage(workTest.directory)!==image)
       throw new Error('formal_repair_supplement_test_config_changed');
     return {operation:s.operation,round,H,sessionId:native.sessionId,report:fix.report,published:{...published,image}};
   }
   if(treeHash(current)!==grant.treeSha256||await git(workspace,['rev-parse','HEAD'])!==H)
     throw new Error('formal_repair_supplement_current_base_required');
   await this.catalog();
   const live=await this.read(entry,source),{repository,pr,B,target}=s.request.candidate;
   if(canonical(live.candidate)!==canonical({repository,pr,H,B,target})||hash(live.issue.body)!==entry.issue.bodySha256||
      (live.evidence as Row)?.materialSha256!==s.request.material.sourceEvidence?.materialSha256)
     throw new Error('formal_repair_supplement_current_base_required');
   return {operation:s.operation,round,H,sessionId:native.sessionId,report};
 }
 private async publishedRepairStep(q:QueueStore,s:Row,successor:Row,entry:FormalEntry,source:Source){
   const records=q.formalReviews(),work=s.request.projectWork,fix=s.terminal?.result.fix;
   const candidate=successor.request.candidate;
   const {repository,pr,H,B,target,requirementsSha256}=candidate;
   if(!fix||successor.request.previousOperation!==s.operation||successor.stopped||!successor.resourcesSettled||
      !successor.request.workflowReview||this.active.has(successor.operation)||
      canonical(successor.request.projectWork)!==canonical(work)||H!==fix.H1||B!==s.request.candidate.B||target!==s.request.candidate.target||
      repository!==s.request.candidate.repository||pr!==s.request.candidate.pr||successor.request.executionKind!==s.request.executionKind||
      successor.request.round!==s.request.round+1||canonical(successor.request.material.issue)!==canonical(s.request.material.issue))
     throw new Error('formal_repair_supplement_review_current_required');
   const {published}=records.sourceForReviewRecords(s.operation);
   if(!published||published.H!==H||published.beforeH!==s.request.candidate.H||published.recordSha256!==fix.recordSha256||
      hash(canonical(fix.reviewFixRecord))!==fix.recordSha256||canonical(fix.reviewFixRecord.candidate)!==canonical(s.request.candidate)||
      fix.reviewFixRecord.H2!==H||canonical(fix.reviewFixRecord.testCandidateBinding)!==canonical(fix.testCandidateBinding))
     throw new Error('formal_repair_supplement_publication_required');
   const material=successor.request.material;
   if(hash(canonical({issue:material.issue,adoptedScope:material.adoptedScope}))!==requirementsSha256)
     throw new Error('formal_repair_supplement_current_base_required');
   const initial=(state:Row,role:string)=>state.stages.find((item:Row)=>item.stage.key==='round-'+state.executionRound+'/'+role+'-initial')?.returned?.proof.native;
   for(const role of ['correctness','impact']){
     const previous=initial(s,role!),fresh=initial(successor,role!);
     const matches=(request:Row,native:Row|undefined)=>role==='impact'&&request.peerMode?formalPeerNative(request,native):
       role==='impact'?formalPeerNative(request,native):native?.company==='OpenAI';
     if(!matches(s.request,previous)||!matches(successor.request,fresh)||!fresh.sessionId||previous.sessionId===fresh.sessionId||
        previous.threadId&&fresh.threadId&&previous.threadId===fresh.threadId)
       throw new Error('formal_repair_supplement_review_current_required');
   }
   if(s.request.peerMode||successor.request.peerMode){
     const seats=[initial(s,'correctness'),initial(s,'impact'),initial(successor,'correctness'),initial(successor,'impact')];
     if(new Set(seats.map(seat=>seat.sessionId)).size!==seats.length||
        new Set(seats.flatMap(seat=>seat.threadId?[seat.threadId]:[])).size!==seats.filter(seat=>seat.threadId).length)
       throw new Error('formal_repair_supplement_review_current_required');
   }
   const fixes=s.stages.filter((stage:Row)=>stage.stage.role==='fix'&&stage.dispatched);
   for(const stage of fixes){
     const checkpoint=stage.stage.key.endsWith('/fix-supplement')?'after-repair':'before-repair';
     const items=await readRepairInbox(s.request.directory,s.executionRound,work,checkpoint);
     if(!items||!records.originalStageInputIncludes(s.operation,stage.stage.key,input=>canonical(input.projectSupplements?.items??[])===canonical(items)))
       throw new Error('formal_repair_inbox_binding_changed');
   }
   const original=fixes.at(-1),verification=fix.reviewFixRecord.supplementVerification;
   const testPlan=join(fix.workspace,'..','test-plan.json'),testPlans=[{path:testPlan,sha256:s.request.project.testPlanSha256}];
   const revisions=(material.sourceEvidence?.adoptedProjectSupplements??[]) as AdoptedRepairRevision[];
   let revalidated:FormalWorkVerification|undefined;
   const criteria=formalWorkCriteria(s.request.projectCombination??s.recoveredProjectCombination);
   const workTest=successor.request.projectWorkTest as FormalWorkTest|undefined;
   if(workTest&&(criteria?.testPlanSha256!==workTest.testPlanSha256||
      s.request.projectWorkTest&&canonical(s.request.projectWorkTest)!==canonical(workTest)))
     throw new Error('formal_repair_supplement_evidence_missing');
   if(successor.request.historicalWorkRevalidation){
     if(!mayRevalidatePublishedWorkTest(s.request,criteria,fix.reviewFixRecord.projectWorkVerification)||!workTest)
       throw new Error('formal_repair_supplement_evidence_missing');
     revalidated=(await this.verifyHistoricalWork(q,successor))?.proof;
   }else if(workTest){
     const proof=await this.publishedWorkVerification(s,workTest,H,revisions);
     if(canonical(proof)!==canonical(successor.request.projectWorkVerification))
       throw new Error('formal_repair_supplement_evidence_missing');
   }else if(criteria){
     throw new Error('formal_repair_supplement_evidence_missing');
   }
   if(verification){
     const tested=await verifiedRepairSupplementTests(verification,H,revisions);
     if(canonical(verification)!==canonical(successor.request.supplementVerification)||
        canonical(tested.tools.map((tool:Row)=>tool.id))!==canonical(revisions.map(item=>repairSupplementTest(item.revision))))
       throw new Error('formal_repair_supplement_evidence_missing');
     testPlans.push({path:verification.plan.project.testPlan,sha256:verification.plan.project.testPlanSha256});
   }else if(revisions.length)throw new Error('formal_repair_supplement_evidence_missing');
   if(!original)throw new Error('formal_repair_supplement_evidence_missing');
   return this.endedRepairSupplement(s,original,entry,source,{
     previousH:s.request.candidate.H,workspace:fix.workspace,reviewOperation:successor.operation,reviewMaterialSha256:material.sha256,requirementsSha256,
     publicationSha256:published.captureSha256,fixSha256:fix.recordSha256,testPlans,protectedPaths:s.request.project.protectedPaths,
     ...publishedFormalPeerEvidence(s.request,successor.request),
     contract:s.request.project.contract,revisions:revisions.map(({revision})=>({requirement:revision.requirement,acceptance:revision.acceptance,
       ...(revision.shared?{shared:{receiptId:revision.shared.group.id,sha256:revision.shared.inputSha256,requirement:revision.shared.requirement}}:{})})),
     ...(formalWorkReplacements(revisions).length?{ordinaryReplacements:revisions.flatMap(({revision})=>revision.validation.replaces??[])}:{})
   },revalidated);
 }
 private async publishedRepairSupplement(q:QueueStore,s:Row,requests:Row[],entry:FormalEntry,source:Source,supplement?:PublishedSupplementCheck){
   // The ordinary inbox supplies newest-first requests, including retained history.
   const records=q.formalReviews(),latest=requests.find(next=>next.request.previousOperation===s.operation);
   if(!latest)throw new Error('formal_repair_supplement_review_current_required');
   const current=await this.currentView(q,latest);
   const successor=supplement?current:await this.criteriaView(q,current),material=successor.request.material;
   const {repository,pr,H,B,target}=successor.request.candidate,fix=s.terminal.result.fix;
   if(successor.terminal?.result.status!=='pass'||successor.request.peerMode||successor.terminal.result.formalPeer||
      successor.projectCriteriaStatus&&successor.projectCriteriaStatus!=='current'||successor.stages.some((stage:Row)=>stage.stage.role==='fix'&&stage.dispatched))
     throw new Error('formal_repair_supplement_review_current_required');
   let assertWorkCurrent:(()=>void)|undefined;
   if(supplement){
     if(supplement.ended.operation!==s.operation||supplement.ended.H!==H||
        supplement.ended.published?.reviewOperation!==successor.operation||!formalWorkCriteria(successor.request.projectCombination))
       throw new Error('formal_repair_supplement_review_current_required');
     assertWorkCurrent=await this.checkReviewCriteria(q,successor,supplement);
   }
   const handoff=await this.publishedRepairStep(q,s,successor,entry,source),published=handoff.published!;
   const ancestors:PublishedRepairStep[]=[];
   let next=s;
   while(next.request.previousOperation&&ancestors.length<31){
     const parent=requests.find(request=>request.operation===next.request.previousOperation);
     if(!parent||requests.some(sibling=>sibling.request.previousOperation===parent.operation&&sibling.operation!==next.operation&&
        sibling.stages.some((stage:Row)=>stage.stage.role==='fix'&&stage.dispatched)))break;
     try{
       const older=await this.publishedRepairStep(q,parent,next,entry,source),proof=older.published!;
       if(proof.image!==published.image||proof.contract!==published.contract||
          proof.revisions.some(revision=>!published.revisions.some(current=>canonical(current)===canonical(revision))))break;
       ancestors.push({operation:older.operation,round:older.round,previousH:proof.previousH,H:older.H,
         publicationSha256:proof.publicationSha256,fixSha256:proof.fixSha256});
       for(const plan of proof.testPlans)if(!published.testPlans.some(current=>current.sha256===plan.sha256))published.testPlans.push(plan);
       published.protectedPaths=[...new Set([...published.protectedPaths,...proof.protectedPaths])];
       next=parent;
     }catch{break;}
   }
   if(ancestors.length)published.ancestors=ancestors;
   await this.catalog();
   // The registered live reader refreshes the local source observation. An
   // expired observation must reach that reader before testing currentness.
   const live=await this.read(entry,source);
   if(canonical(live.candidate)!==canonical({repository,pr,H,B,target})||canonical(live.issue)!==canonical(material.issue)||
      (live.evidence as Row)?.materialSha256!==material.sourceEvidence?.materialSha256||!live.observation?.result.complete||
      !live.observation.records.some(record=>record.kind==='pr'&&JSON.parse(record.body.toString()).body?.includes(fix.publicRecord))||
      records.state(s.operation).stopped)
     throw new Error('formal_repair_supplement_current_base_required');
   records.requireCurrentHandoffReview(records.state(successor.operation));
   assertWorkCurrent?.();
   return handoff;
 }
 private async currentRepairHandoff(q:QueueStore,s:Row,requests:Row[],entry:FormalEntry,source:Source,conflict:boolean,supplement?:PublishedSupplementCheck){
   const frame={owned:false,formalRepair:true,ready:false,successful:false,issue:entry.issue.number,H1:s.request.candidate.H as string,
     repairedH:s.terminal.result.fix.H1 as string,operation:s.operation,delivered:false,adopted:false,coveringCandidate:null};
   if(!s.stopped&&!conflict){
     try{
       const endedRepair=await this.publishedRepairSupplement(q,s,requests,entry,source,supplement);
       return {...frame,endedRepair,changedBase:true,reason:'formal_repair_supplement_current_base_ready'};
     }catch{/* The original commit stays fenced until a reviewed successor can be verified. */}
   }
   return {...frame,endedRepair:undefined,supersededBase:true,reason:'formal_repair_supplement_current_base_required'};
 }
 async workRepairInbox(target:SupplementTarget,receivedId?:string,text?:string,continuingOperation?:string,onPublished?:(location:PublishedHandoffLocation)=>void,supplement?:PublishedSupplementCheck,combining=false,memberIssue?:number,readableSources?:ReadonlySet<string>){
  if(supplement&&(canonical(supplement.target)!==canonical(target)||supplement.requestId!=='supplement-'+receivedId||
     supplement.text!==text||supplement.ended.operation!==continuingOperation))
    throw new Error('formal_repair_inbox_binding_changed');
  for(const {entry,source} of this.entries){
   if(readableSources&&!readableSources.has(source.id))continue;
   if(memberIssue!==undefined&&entry.issue.number!==memberIssue)continue;
   const q=await QueueStore.open(source.store);
   try{
    const records=q.formalReviews();
    // A review of the joint candidate consumes the member adoptions. It
    // cannot itself be a prospective adoption for that same receipt.
    const requests=records.forWorkTarget(entry.id,target).reverse().filter(s=>!receivedId||
      !s.request.projectCombination?.shared?.group.members.some((member:Row)=>member.id===receivedId));
    const selected=continuingOperation?requests.findIndex(request=>request.operation===continuingOperation):0;
    if(selected<0)continue;
    if(continuingOperation&&canonical(requests[selected]?.request.projectWork?.target)!==canonical(target))continue;
    let currentRepair:Awaited<ReturnType<FormalReviewControls['currentRepairHandoff']>>|undefined;
    for(const s of requests.slice(selected)){
     const work=s.request.projectWork;
     if(!work||canonical(work.target)!==canonical(target))continue;
     const stages=s.stages as Array<ReturnType<typeof records.stage>>;
     const owned=stages.some(stage=>stage.stage.role==='fix'&&stage.dispatched&&!stage.returned)||this.active.has(s.operation)||
       !s.stopped&&(!s.terminal||s.terminal.result.status==='awaiting_publication'&&!requests.some(r=>r.request.previousOperation===s.operation));
     const fixes=stages.filter(stage=>stage.stage.role==='fix').reverse();
     const conflictingRepair=()=>conflictingFormalRepair(requests,s.operation,target,!!continuingOperation,id=>this.active.has(id));
     for(const stage of fixes){
      const key=stage.stage.key,round=Number(key.split('/')[0]!.slice(6));
      const items=await readRepairInbox(s.request.directory,round,work,key.endsWith('/fix-supplement')?'after-repair':'before-repair');
      const item=items?.find(item=>item.requestId===receivedId&&item.text===text);
      if(!item)continue;
      const proof=stage.returned?.proof?.native;
      const delivered=proof?.company==='OpenAI'&&proof.sessionId&&records.originalStageInputIncludes(s.operation,key,input=>
        canonical(input.projectSupplements?.items)===canonical(items));
      const revision=delivered?item.revision:undefined,fix=s.terminal?.result.fix;
      let coveringCandidate:string|null=null,verificationMissing=false;
      if(revision&&fix?.reviewFixRecord?.supplementVerification){
       const verified=fix.reviewFixRecord.supplementVerification;
       try{
        // This receipt displays the sealed adoption. A handoff or integration
        // still checks the live writer and test clients before it can act.
        const use=combining||continuingOperation||onPublished||supplement||owned?'execution':'recorded';
        const {result,imageId}=await readFailedValidationTests(verified.directory,verified.plan,false,undefined,use);
        if(hash(canonical(fix.reviewFixRecord))!==fix.recordSha256||verified.binding.candidate.H!==fix.H1||
           revision.validationEnvironment&&(revision.validationEnvironment.imageId!==imageId||verified.plan.project.expectedImage!==imageId)||
           hash(canonical(result))!==verified.binding.testResultCanonicalSha256||
           canonical(projectModelTestResult(result))!==canonical(verified.tests))throw new Error('formal_fixed_supplement_test_capture_changed');
        if(result.passed&&result.tools.some((tool:Row)=>tool.id===repairSupplementTest(revision)&&tool.exitCode===0))coveringCandidate=fix.H1;
       }catch{verificationMissing=true;}
      }
      const changedBase=!!fix?.H1&&fix.H1!==s.request.candidate.H;
      let endedRepair:EndedRepairSupplement|undefined,endedProblem:string|undefined;
      // Adoption proves delivery of the requirement, not that a no-change
      // reply covered it. Only the exact ended writer can return it for
      // explicit continuation on the same candidate.
      const uncovered=revision&&!changedBase&&!currentRepair&&!owned&&
        stage.returned?.result.decision==='no_change'&&s.terminal?.result.status==='needs_evidence';
      if(delivered&&(!revision||uncovered)&&!s.stopped&&s.terminal){
        if(currentRepair){
          const current=currentRepair.endedRepair;
          if(current?.published?.ancestors?.some(step=>step.operation===s.operation&&step.round===round))endedRepair=current;
          else endedProblem='formal_repair_supplement_lineage_pending';
        }else if(owned&&changedBase)endedProblem='formal_repair_supplement_publication_required';
        else if(!owned&&!conflictingRepair()){
          try{
            const candidate=s.request.candidate;
            const current=changedBase?null:records.currentSource(s.item);
            if(current&&(!current.current||current.prerequisites.length||current.candidate.H!==candidate.H||current.candidate.B!==candidate.B||current.candidate.targetRef!==candidate.target))
              throw new Error('formal_repair_supplement_current_base_required');
            endedRepair=changedBase?await this.publishedRepairSupplement(q,s,requests,entry,source,supplement):await this.endedRepairSupplement(s,stage,entry,source);
          }
          catch(error){const reason=(error as Error).message;endedProblem=/^formal_repair_(?:supplement_(?:publication_required|review_current_required|current_base_required|evidence_missing|test_config_changed)|inbox_binding_changed)$/.test(reason)?
            reason:'formal_repair_supplement_writer_unresolved';}
        }
      }
      if(endedRepair&&uncovered)endedRepair={...endedRepair,adoptedRequirementSha256:hash(canonical(revision))};
      if(endedRepair?.published)onPublished?.({store:source.store,entry:entry.id});
      let sharedCandidate:{H:string;workspace:string;sharedDecisionSha256:string;image:string;adoption:SharedFormalAdoption}|undefined;
      if(combining&&revision?.shared&&coveringCandidate&&!owned&&!s.stopped&&!conflictingRepair())try{
        const verified=await this.publishedRepairSupplement(q,s,requests,entry,source);
        if(verified.H===coveringCandidate&&verified.published)
          sharedCandidate={H:verified.H,workspace:verified.published.workspace,sharedDecisionSha256:revision.shared.inputSha256,image:verified.published.image,
            adoption:{operation:s.operation,round,requirementSha256:revision.inputSha256,reviewRun:revision.reviewRun,
              testPlanSha256:fix.reviewFixRecord.supplementVerification.plan.project.testPlanSha256}};
      }catch{/* Local composition needs the current, proved formal handoff. */}
      return {owned,formalRepair:true,ready:false,successful:!!coveringCandidate,issue:entry.issue.number,H1:s.request.candidate.H,
        ...(currentRepair?{repairedH:currentRepair.repairedH}:changedBase?{repairedH:fix.H1 as string}:{}),
        endedRepair,changedBase:changedBase||!!currentRepair,reason:endedProblem??(verificationMissing?'formal_repair_supplement_evidence_missing':coveringCandidate?null:revision?
          (s.detail?.reason==='formal_fixed_supplement_tests_failed'?s.detail.reason:'formal_repair_supplement_coverage_pending'):
          delivered?'formal_repair_supplement_requires_adoption':'formal_repair_supplement_delivery_pending'),
        operation:s.operation,dispatchRecorded:stage.dispatched,delivered:!!delivered,adopted:!!revision,coveringCandidate,
        ...(revision?{requirementSha256:revision.inputSha256,reviewRun:revision.reviewRun,...(revision.shared?{sharedDecisionSha256:revision.shared.inputSha256}:{})}:{}),
        ...(sharedCandidate?{sharedCandidate}:{}),
        completeCapture:!!delivered,recipient:delivered?{role:'formal-repair',work:work.id,sessionId:proof.sessionId}:null,
        report:delivered?stage.returned.result:null};
     }
     if(owned)return {owned,formalRepair:true,ready:false,successful:false,issue:entry.issue.number,H1:s.request.candidate.H,endedRepair:undefined,
      reason:fixes.some(f=>f.stage.key.endsWith('/fix-supplement'))||s.terminal?'formal_repair_supplement_waiting_release':
        fixes.length?'formal_repair_supplement_next_checkpoint':'formal_repair_supplement_waiting_checkpoint',
      operation:s.operation,delivered:false,adopted:false,coveringCandidate:null};
     if(receivedId&&!currentRepair&&s.terminal?.result.fix?.H1&&s.terminal.result.fix.H1!==s.request.candidate.H)
       currentRepair=await this.currentRepairHandoff(q,s,requests,entry,source,conflictingRepair(),supplement);
    }
    if(currentRepair){
     if(currentRepair.endedRepair?.published)onPublished?.({store:source.store,entry:entry.id});
     return currentRepair;
    }
   }finally{q.close();}
  }
  return null;
 }
 private async checkCombination(binding:FormalCombinationBinding,readTest=false,supplement?:PublishedSupplementCheck){
  if(!this.verifyCombination)throw new Error('formal_original_project_work_changed');
  return this.verifyCombination(binding,readTest,supplement);
 }
 private async checkWorkTest(binding:FormalCombinationBinding,
   independent:Pick<ProjectRequest,'testPlan'|'testPlanSha256'>,expected?:FormalWorkTest|null,supplement?:PublishedSupplementCheck,bindShared=true,verify?:VerifyCombination){
  const criteria=formalWorkCriteria(binding);
  // Identical plans can share the execution, but each registered source
  // must still be identifiable when ordinary requirements are revised.
  const shared=criteria&&criteria.testPlanSha256===independent.testPlanSha256;
  const bind=!!criteria&&(!shared||bindShared);
  const current=verify?await verify(binding,bind,supplement):await this.checkCombination(binding,bind,supplement);
  const test=bind?current.test??null:null;
  if(bind&&(!test||test.testPlanSha256!==criteria.testPlanSha256)||
     expected!==undefined&&!(shared&&expected===null)&&canonical(test)!==canonical(expected))
   throw new Error('formal_project_work_test_source_unverified');
  if(test&&!shared)await checkFormalWorkTests(independent,test);
  const check=()=>{
   current();
   if(criteria)
    assertFormalTestPlan(independent,'formal_independent_test_plan_changed');
   if(test)assertFormalTestPlan(test,'formal_project_work_test_plan_changed');
  };
  check();
  return {test,check:Object.assign(check,{stores:current.stores,preparations:current.preparations,...(test?{test,workTest:test}:{})})};
 }
 private async combination(q:QueueStore,state:Row,retain=false,recover=this.recoverCombination):Promise<FormalCombinationBinding|null|undefined>{
  const request=state.request as FormalFrozenRequest;
  if(request.projectCombination||request.projectCombination===null&&!request.projectWork)return request.projectCombination;
  if(!request.projectWork)return undefined;
  const records=q.formalReviews();
  const saved=state.recoveredProjectCombination!==undefined?state.recoveredProjectCombination:
   retain?records.state(state.operation).recoveredProjectCombination:undefined;
  if(saved)return saved;
  if(!recover)throw new Error('formal_original_project_work_changed');
  let original=state;
  while(original.request.previousOperation){
   const parent=records.state(original.request.previousOperation);
   if(parent.request.round!==original.request.round-1||parent.request.entry!==request.entry||
      canonical(parent.request.material.issue)!==canonical(request.material.issue)||
      parent.request.candidate.repository!==request.candidate.repository||parent.request.candidate.pr!==request.candidate.pr||
      parent.request.candidate.B!==request.candidate.B||parent.request.candidate.target!==request.candidate.target||
      canonical(parent.request.projectWork)!==canonical(request.projectWork))
    throw new Error('formal_original_project_work_changed');
   original=parent;
  }
  const anchor=original.request as FormalFrozenRequest;
  const binding=original.recoveredProjectCombination??anchor.projectCombination??
   await recover(request.projectWork,anchor.candidate,anchor.material.issue,anchor.project.testPlanSha256);
  if(binding&&(binding.workId!==request.projectWork.id||binding.H!==anchor.candidate.H||
     binding.issueBodySha256!==hash(request.material.issue.body)||binding.source.repository!==request.candidate.repository||
     binding.source.B!==request.candidate.B||binding.source.target!==request.candidate.target))
   throw new Error('formal_original_project_work_changed');
  if(retain&&saved===undefined&&request.projectCombination===undefined)records.recoverProjectCombination(state.operation,original.operation,binding);
  return binding;
 }
 private async repairedSupplementEvidence(records:ReturnType<QueueStore['formalReviews']>,published?:Row){
   const fix=published?.terminal?.result.fix,supplementVerification=fix?.reviewFixRecord?.supplementVerification;
   const previous=(published?.request.material.sourceEvidence?.adoptedProjectSupplements??[]) as AdoptedRepairRevision[];
   if(!supplementVerification){
    if(previous.length)throw new Error('formal_fixed_supplement_test_capture_changed');
    return {supplementVerification,adopted:previous};
   }
   if(!published?.request.projectWork)throw new Error('formal_repair_inbox_binding_changed');
   const round=published.executionRound,originalInbox=[];
   for(const [checkpoint,name] of [['before-repair','fix'],['after-repair','fix-supplement']] as const){
    const items=await readRepairInbox(published.request.directory,round,published.request.projectWork,checkpoint);
    if(!items&&checkpoint==='before-repair'||items?.length&&!records.originalStageInputIncludes(published.operation,'round-'+round+'/'+name,
      input=>canonical(input.projectSupplements?.items)===canonical(items)))throw new Error('formal_repair_inbox_binding_changed');
    if(items)originalInbox.push(...items);
   }
   const adopted=[...new Map([...previous,...adoptedRepairRevisions(originalInbox)].map(item=>[item.requestId,item])).values()];
   const proof=await verifiedRepairSupplementTests(supplementVerification,fix.H1,adopted);
   if(!adopted.length||canonical(proof.tools.map((tool:Row)=>tool.id))!==canonical(adopted.map(item=>repairSupplementTest(item.revision))))
     throw new Error('formal_fixed_supplement_test_capture_changed');
   return {supplementVerification,adopted};
 }
 private async publishedWorkVerification(published:Row,work:FormalWorkTest,H:string,revisions:AdoptedRepairRevision[]){
   const fix=published.terminal?.result.fix,record=fix.reviewFixRecord;
   const recorded=record.projectWorkVerification as FormalWorkVerification|undefined;
   if(recorded)return verifiedFormalWorkTests(work,recorded,H,revisions,fix.workspace,published.request.project);
   const root=join(fix.workspace,'..');
   const {test}=await effectiveFormalWorkTest(work,revisions,root);
   if(!test||work.testPlanSha256!==published.request.project.testPlanSha256||!published.request.project.projectFiles)return undefined;
   const call=record.independentTestCallId;
   if(call!==undefined&&(typeof call!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(call)))
     throw new Error('formal_project_work_test_capture_changed');
   const saved=JSON.parse((await regular(join(root,'plan.json'))).toString());
   const plan={workspace:fix.workspace,candidate:saved.candidate,project:saved.project};
   if(fix.H1!==H||record.H2!==H||saved.workspace!==fix.workspace||
      canonical(plan.project?.sourceCandidate)!==canonical(published.request.project.candidate)||
      plan.project.testPlan!==join(root,'test-plan.json')||plan.project.testPlanSha256!==published.request.project.testPlanSha256||
      hash(canonical(record))!==fix.recordSha256||canonical(record.testCandidateBinding)!==canonical(fix.testCandidateBinding))
     throw new Error('formal_project_work_test_capture_changed');
   const directory=join(root,'operation','tests',call===undefined?'formal-final':'tool-'+call);
   const result=await equivalentFormalWorkExecution(work,{plan,directory});
   if(!result)return undefined;
   const proof={directory,plan,tests:projectModelTestResult(result),binding:fix.testCandidateBinding,independent:true as const};
   if(canonical(proof.tests)!==canonical(fix.tested)||canonical(proof.tests)!==canonical(record.registeredTests))
     throw new Error('formal_project_work_test_capture_changed');
   return verifiedFormalWorkTests(work,proof,H,revisions,fix.workspace,published.request.project);
 }
 async prepare(id:string,requestId:string,previous?:Row,explicit=true,expected?:FormalSource['candidate'],requestedWork?:FormalProjectWork,requestedCombination?:FormalCombinationBinding|null,workflowRevision?:string,resolveWork?:ResolveFormalWork){
  if(!this.accepting||!messageId(requestId))throw new Error('formal_request_invalid');await this.catalog();const {entry,source}=this.entry(id),q=await QueueStore.open(source.store);
  const checkCandidate=(candidate:FormalFrozenRequest['candidate']|FormalSource['candidate'])=>{
   if(expected&&canonical({repository:candidate.repository,pr:candidate.pr,H:candidate.H,B:candidate.B,target:candidate.target})!==canonical(expected))throw new Error('formal_candidate_or_requirements_changed');
  };
  const resolveBinding=async(candidate:FormalSource['candidate'])=>{
   const binding=await resolveWork?.(candidate,entry.issue);
   if(binding)({projectWork:requestedWork,projectCombination:requestedCombination,workflowRevision}=binding);
  };
  try{
   const records=q.formalReviews(),prior=records.forEntry(id).find(s=>s.request.id===requestId&&(!previous||s.request.round===previous.request.round+1));
   if(prior){
    checkCandidate(prior.request.candidate);
    if(!prior.request.previousOperation&&!prior.terminal)await resolveBinding(prior.request.candidate);
    if(workflowRevision&&workflowRevision!==prior.request.workflowReview?.correctness.revision)throw new Error('formal_original_project_work_changed');
    if(requestedWork&&(prior.request.workflowReview||workflowRevision)&&canonical(prior.request.projectWork)!==canonical(requestedWork))
     throw new Error('formal_original_project_work_changed');
    if(!prior.terminal||requestedCombination!==undefined){
     const binding=await this.combination(q,prior);
     if(requestedCombination!==undefined&&canonical(binding)!==canonical(requestedCombination))throw new Error('formal_original_project_work_changed');
     if(binding)await this.checkWorkTest(binding,prior.request.project,prior.request.projectWorkTest??null,undefined,!!prior.request.workflowReview);
    }
    return this.public(await this.criteriaView(q,prior),q);
   }
   if(expected)await resolveBinding(expected);
   let live=await this.read(entry,source);
   if(source.formalPR&&!sameFormalPR(live.candidate,source.formalPR))throw new Error('formal_delivery_source_changed');
   if(hash(live.issue.body)!==entry.issue.bodySha256)throw new Error('formal_adopted_issue_changed');
   checkCandidate(live.candidate);
   if(this.workbenchProject&&this.workbenchProject.fullName.toLowerCase()!==live.candidate.repository.toLowerCase())throw new Error('formal_entry_not_selected');
   const published=previous??records.forEntry(id).find(s=>!s.stopped&&s.terminal?.result.status==='awaiting_publication'&&s.terminal.result.fix.H1===live.candidate.H&&s.request.candidate.B===live.candidate.B&&s.request.candidate.target===live.candidate.target);
   if(!published&&!expected)await resolveBinding(live.candidate);
   if(workflowRevision&&published&&workflowRevision!==published.request.workflowReview?.correctness.revision)
    throw new Error('formal_original_project_work_changed');
   const dual=published?!!published.request.workflowReview:!!workflowRevision||entry.workflowContract==='coding-loop-v2';
   const capture=()=>dual?captureFormalReviewAI(live.candidate.repository):captureRoleAI(['reviewer','verifier_fact','verifier_impact'],live.candidate.repository);
   const snapshot=this.readPreferences?.()??currentAIPreferences();
   const preferences=()=>snapshot?withAIPreferences(snapshot,capture):capture();
   const dualSelections=dual?preferences():null;
   const peerMode=dualSelections?selectFormalPeerMode(dualSelections.verifier_impact):undefined;
   const restriction=snapshot?.nativeExecution;
   if(dual&&restriction&&restriction!=='inherit'&&!peerMode)
    throw new Error('project_review_native_restriction_unsupported');
   if(published?.request.projectWork&&requestedWork&&canonical(published.request.projectWork)!==canonical(requestedWork))
    throw new Error('formal_original_project_work_changed');
   const projectWork=dual?(requestedWork??published?.request.projectWork):undefined;
   // A formal repair may advance the PR head. Keep the tested combination
   // that admitted the original review and verify the new PR head separately.
   const inherited=published?await this.combination(q,published):undefined;
   if(inherited!==undefined&&requestedCombination!==undefined&&canonical(inherited)!==canonical(requestedCombination))throw new Error('formal_original_project_work_changed');
   const projectCombination=inherited!==undefined?inherited:requestedCombination;
   const criteria=formalWorkCriteria(projectCombination);
   let projectWorkTest:FormalWorkTest|null=null;
   if(projectCombination){
    const {source,H}=projectCombination;
    if(source.repository!==live.candidate.repository||source.B!==live.candidate.B||source.target!==live.candidate.target||
       !inherited&&H!==live.candidate.H)throw new Error('formal_original_project_work_changed');
    ({test:projectWorkTest}=await this.checkWorkTest(projectCombination,entry.repair,
      published?.request.projectWorkTest??undefined,undefined,dual));
   }
   const fixed=published?.terminal?.result.fix;
   const {supplementVerification,adopted:adoptedSupplements}=await this.repairedSupplementEvidence(records,published);
   const projectWorkVerification=published&&projectWorkTest?
     await this.publishedWorkVerification(published,projectWorkTest,live.candidate.H,adoptedSupplements):undefined;
   const outstanding=published&&projectWorkTest&&!projectWorkVerification&&
     (await effectiveFormalWorkTest(projectWorkTest,adoptedSupplements,join(fixed.workspace,'..'))).test;
   const historicalWorkRevalidation=!!outstanding;
   if(historicalWorkRevalidation&&(!explicit||published.request.project.testPlanSha256!==entry.repair.testPlanSha256||
      !mayRevalidatePublishedWorkTest(published.request,criteria,fixed.reviewFixRecord.projectWorkVerification)))
    throw new Error('formal_historical_work_test_explicit_required');
   if(dualSelections?.reviewer&&dualSelections.reviewer.tool!=='codex')throw new Error('ai_selected_provider_not_supported_by_operation');
   const original=records.currentSource(source.item);
   const select=()=>q.candidateStatuses({...live.candidate,targetRef:live.candidate.target})
     .find(i=>canonical(i.context.scope)===canonical(original.context.scope));
   let selected=select();
   const needsVerification=()=>published&&!selected?.summary.evidenceComplete&&
     (!selected||!records.hasCurrentCandidateVerification(id+':candidate-material',selected.id,selected.currentPacket));
   if(published&&needsVerification()){
    const expected=canonical(live.candidate);
    await prepareFormalCandidate(q,entry,published,live,async()=>{
     if(!this.accepting)throw new Error('formal_controller_closing');
     await this.catalog();
     if(records.state(published.operation).stopped)throw new Error('formal_stopped');
     const current=await this.read(entry,source);
     if(canonical(current.candidate)!==expected||hash(current.issue.body)!==entry.issue.bodySha256)throw new Error('formal_candidate_or_requirements_changed');
     const check=projectCombination?(await this.checkWorkTest(projectCombination,entry.repair,projectWorkTest,undefined,dual)).check:undefined;
     if(projectWorkTest&&!historicalWorkRevalidation)await verifiedFormalWorkTests(projectWorkTest,projectWorkVerification,current.candidate.H,adoptedSupplements,fixed.workspace,published.request.project);
     const assertCurrent=()=>{if(!this.accepting)throw new Error('formal_controller_closing');check?.();};
     assertCurrent();return {assertCurrent};
    },explicit);
    live=await this.read(entry,source);
    if(canonical(live.candidate)!==expected||hash(live.issue.body)!==entry.issue.bodySha256)throw new Error('formal_candidate_or_requirements_changed');
    selected=select();
   }
   if(!selected||needsVerification())throw new Error('formal_current_candidate_material_not_imported');
   const current=records.currentSource(selected.id);
   if(!current.current||current.prerequisites.length||published&&current.packet!==selected.currentPacket)
    throw new Error('formal_current_candidate_material_not_imported');
   if(published){
    if(!live.observation)throw new Error('formal_actual_remote_publication_observation_required');
    records.admitPublication(published.operation,live.observation,q.events().configuration());
    q.reviewRecords().publishedFormalRepair(published.operation);
    const fixed=published.terminal?.result?.fix;
    if(!fixed||published.stopped||fixed.H1!==live.candidate.H||published.request.candidate.B!==live.candidate.B||published.request.candidate.target!==live.candidate.target)throw new Error('formal_new_candidate_requires_new_admission');
   }
   const scopeAuthority=q.authority().forScope(current.context.scope.id,{item:selected.id,target:live.candidate.target}),adoption=scopeAuthority.currentAdoption;if(!adoption)throw new Error('formal_adopted_scope_required');const adopted=q.authority().inspectRecordedDecision(adoption),adoptedScope={adoption,proposal:adopted.proposal,source:adopted.source.sourceUrl},candidate={...live.candidate,requirementsSha256:hash(canonical({issue:live.issue,adoptedScope}))},configBytes=await regular(entry.config.path),config=JSON.parse(configBytes.toString());if(hash(configBytes)!==entry.config.sha256||!['fixture','native_capture',undefined].includes(config.executionKind)||!dual&&config.timeoutMs>900000)throw new Error('formal_executor_configuration_invalid');
   formalReviewWait(config);
   let sourceEvidence=live.evidence;
   if(sourceEvidence&&typeof sourceEvidence==='object'&&'compositionCoverage' in sourceEvidence){
    const {compositionCoverage:_supplied,...observed}=sourceEvidence;
    sourceEvidence=observed;
   }
   if(supplementVerification&&adoptedSupplements.length){
    sourceEvidence={...(sourceEvidence as Row),adoptedProjectSupplements:adoptedSupplements,
      supplementTests:{candidate:fixed.H1,tests:supplementVerification.tests,binding:supplementVerification.binding}};
   }
   if(projectWorkVerification)sourceEvidence={...(sourceEvidence as Row),
     projectWorkTests:{candidate:live.candidate.H,tests:projectWorkVerification.tests,binding:projectWorkVerification.binding}};
   const previousPeer=published&&formalPeerSummary(published.request);
   if(previousPeer)sourceEvidence={...(sourceEvidence as Row),previousFormalPeer:previousPeer};
   const integration=projectCombination?.integration;
   if(integration)sourceEvidence={...(sourceEvidence as Row),projectIntegration:{H:projectCombination.H,...integration}};
   const orderedIntegration=q.formalIntegrationBasis(selected.id,current.packet,config.executionKind??'native_capture');
   if(orderedIntegration){
    if(entry.repair.testPlanSha256!==orderedIntegration.evidence.final.verification.planSha256)
     throw new Error('formal_integration_verification_changed');
    sourceEvidence={...(sourceEvidence as Row),integrationReview:await readFormalIntegrationReview(q.directory,orderedIntegration)};
   }
   if(projectCombination?.shared)sourceEvidence={...(sourceEvidence as Row),projectSharedSupplement:sharedCombinationEvidence(projectCombination.shared)};
   if(dual&&!projectCombination&&adopted.proposal.kind==='adopt_scope'){
    const coverage=q.memberCompositionObservations(selected.id,current.packet,entry.repair.testPlanSha256,adopted.proposal.body);
    if(coverage&&Buffer.byteLength(canonical(coverage))<=128*1024)sourceEvidence={...(sourceEvidence as Row),compositionCoverage:coverage};
   }
   const policies={reviewer:(await regular(config.prompts.reviewer)).toString(),fact:(await regular(config.prompts.fact)).toString(),impact:(await regular(config.prompts.impact)).toString()},prompts=await assemblePromptSet(policies,{reviewer:'reviewer',fact:'verifier_fact',impact:'verifier_impact'}),objects=fixed?.workspace??entry.objects;
   const material=await formalReviewMaterial({objects,candidate,issue:live.issue,adoptedScope,reviewEvidence:entry.reviewEvidence,requiredPaths:entry.requiredPaths,
     contextPaths:[...new Set([...entry.contextPaths,...entry.repair.materialPaths])],
     ...(integration?{originalBase:projectCombination.source.H0}:{}),
     sourceEvidence:criteria?{...(sourceEvidence as Row),...(projectCombination?.criteria?{projectWorkCriteria:criteria}:{combinationCriteria:criteria})}:sourceEvidence});
   const round=published?published.request.round+1:1;
   if(!dual&&material.reviewPages)throw new Error('formal_legacy_paged_material_unsupported');
   if(round>32)throw new Error('formal_foreground_round_bound');await mkdir(entry.root,{recursive:true,mode:0o700});await privateDirectory(entry.root,false);const directory=join(entry.root,hash(canonical([id,requestId,round])).slice(0,48));if(await exists(directory)){await privateDirectory(directory,false);if((await readdir(directory)).length)throw new Error('formal_unregistered_original_directory_not_empty');}else await mkdir(directory,{mode:0o700});
   const aiSelections=dualSelections??preferences();
   let workflowReview=published?.request.workflowReview as FormalFrozenRequest['workflowReview'];
   if(!published&&dual){
    const workflow=await readCodingWorkflowRevision(workflowRevision??entry.workflowRevision);
    workflowReview={correctness:workflow.prompt('pr_review_correctness'),impact:workflow.prompt('pr_review_impact'),
      fact:workflow.prompt('finding_verification_fact'),verificationImpact:workflow.prompt('finding_verification_impact')};
   }
   const agy=aiSelections?.verifier_impact?.tool==='agy';
   const effectiveSystems=(peerMode||agy)&&workflowReview?{correctness:formalSeatPrompt(workflowReview.correctness.system,peerMode,agy),
     peer:formalSeatPrompt(workflowReview.impact.system,peerMode,agy)}:undefined;
   const nativePrimary:Pick<FormalFrozenRequest,'nativePrimaryWorkspace'|'nativePrimaryLocalEvidence'|'verifyReviewCoverage'>=workflowReview&&config.executionKind!=='fixture'?
     {nativePrimaryWorkspace:restriction&&restriction!=='inherit'?{restriction}:{},
       ...(material.reviewPages?{nativePrimaryLocalEvidence:'batched' as const,verifyReviewCoverage:true as const}:{})}:{};
   const authorization={...entry.authorization};
   for(const action of ['receive','implement','test'] as const){
     const original=scopeAuthority.requests.find(r=>r.proposalSha256===authorization[action]&&r.applied);
     if(original?.proposal.kind!=='delegate'||original.proposal.adoption!==adoption)continue;
     const {expiresAt:_old,...scope}=original.proposal;
     const renewal=scopeAuthority.requests.findLast(r=>{
       if(!r.applied||r.revoked||r.proposal.kind!=='delegate'||!ownerGrantInTime(r.proposal))return false;
       const {expiresAt:_new,...candidateScope}=r.proposal;
       return canonical(candidateScope)===canonical(scope);
     });
     if(renewal)authorization[action]=renewal.proposalSha256;
   }
   // The review checkout can be opened under the receive grant. The write
   // handoff and registered tests still reserve their respective actions.
   const projectFiles=!!workflowReview&&entry.repair.allowedPaths.length===0&&(!!nativePrimary.nativePrimaryWorkspace||
     !scopeAuthority.controls.some(s=>['investment','implementation'].includes(s.control)&&s.state==='stopped')&&(['implement','test'] as const).every(action=>{
     const recorded=scopeAuthority.requests.find(r=>r.proposalSha256===authorization[action]);
     if(!recorded?.applied||recorded.revoked)return false;
     const p=q.authority().inspectRecordedDecision(authorization[action]).proposal;
     return p.kind==='delegate'&&p.projectFiles===true&&p.adoption===adoption&&p.actions.includes(action)&&ownerGrantInTime(p);
   }));
   const project:ProjectRequest={schemaVersion:1,kind:'tongxu-project-repair-request',executionRoot:join(directory,'project'),objects,candidate:{kind:'github-pr',repository:candidate.repository,pr:candidate.pr,H:candidate.H,B:candidate.B,target:candidate.target},...entry.repair,...(projectFiles?{projectFiles:true as const,formalProjectFileTools:projectFileMovesVersion}:{}),...(nativePrimary.nativePrimaryWorkspace?{nativeWorkingTree:true as const}:{}),findings:[],authorization:{source:entry.issue.adjudication,allowRepair:true,allowReconcileEnded:false,maxRepairRounds:1}};
   const projectWorkTests=projectWorkTest?{projectWorkTest,...(projectWorkVerification?{projectWorkVerification}:{})}:{};
   let historicalInput:Pick<FormalFrozenRequest,'historicalWorkRevalidation'|'historicalWorkTestSource'|'projectWorkVerification'>={};
   let checkHistoricalTest:((old:Row)=>boolean)|undefined;
   if(historicalWorkRevalidation){
    historicalInput={historicalWorkRevalidation:true};
    const old=records.requests(selected.id).find(s=>s.packet===current.packet);
    if(old?.terminal&&old.request.entry===id&&old.request.historicalWorkRevalidation&&
       changedFormalPeer(old.request,{candidate,workflowReview,aiSelections,...nativePrimary})&&
       (old.request.historicalWorkTestSource||old.stages.some((s:Row)=>s.stage.role==='test'))){
     if(old.stopped||!old.resourcesSettled||old.request.previousOperation!==published?.operation||
        canonical(old.request.projectCombination)!==canonical(projectCombination)||
        canonical(old.request.projectWorkTest)!==canonical(projectWorkTest)||
        canonical(old.request.material.sourceEvidence?.adoptedProjectSupplements)!==canonical((material.sourceEvidence as Row|undefined)?.adoptedProjectSupplements))
      throw new Error('formal_original_operation_active_or_unknown');
     const verified=await this.verifyHistoricalWork(q,old);
     if(!verified)throw new Error('formal_historical_work_test_capture_changed');
     historicalInput={...historicalInput,historicalWorkTestSource:verified.operation,projectWorkVerification:verified.proof};
     checkHistoricalTest=state=>{
      if(state.operation!==old.operation)return false;
      verified.check();
      return true;
     };
    }
   }
   const nativePeer=workflowReview&&(agy||config.executionKind!=='fixture'&&
     (aiSelections?.verifier_impact?.tool==='kimi'||peerMode&&projectFiles))?{nativePeerWorkspace:true as const,...(agy?{agyResponseHeader:2 as const,agyLocalEvidence:true as const}:{})}:{};
   // Only newly registered operations opt in. Old plans and their original
   // inputs must remain byte-for-byte reproducible on resume.
   const reviewPolicy=workflowReview?{stagedAcceptance:true as const,focusedVerification:true as const,carryAgreedGaps:true as const}:{};
   const workSha256=hash(canonical({materialSha256:material.sha256,configSha256:entry.config.sha256,prompts,project,authorization,budgets:entry.budgets,aiSelections,...(workflowReview?{workflowReview}:{}),...(projectWork?{projectWork}:{}),...(projectCombination!==undefined?{projectCombination}:{}),...projectWorkTests,...historicalInput,...(peerMode?{peerMode}:{}),...(effectiveSystems?{effectiveSystems}:{}),...nativePeer,...nativePrimary,...reviewPolicy}));
   const request:FormalFrozenRequest={kind:'tongxu-formal-pr-review',id:requestId,entry:id,item:selected.id,round,previousOperation:published?.operation??null,candidate,executionKind:config.executionKind??'native_capture',workSha256,directory,material,...(material.reviewPages?{pageQueue:currentReviewPageQueue}:{}),config,configRef:entry.config,prompts,project,authorization,budgets:entry.budgets,aiSelections,...(workflowReview?{workflowReview}:{}),...(this.workbenchProject?{workbenchProject:this.workbenchProject}:{}),...(projectWork?{projectWork}:{}),...(projectCombination!==undefined?{projectCombination}:{}),...(supplementVerification?{supplementVerification}:{}),...projectWorkTests,...historicalInput,...(peerMode?{peerMode}:{}),...(effectiveSystems?{effectiveSystems}:{}),...nativePeer,...nativePrimary,...reviewPolicy};
   if(projectWorkTest&&published&&!historicalWorkRevalidation)await verifiedFormalWorkTests(projectWorkTest,projectWorkVerification,candidate.H,adoptedSupplements,fixed.workspace,published.request.project);
   const workCheck=projectCombination?(await this.checkWorkTest(projectCombination,project,projectWorkTest,undefined,dual)).check:undefined;
   const registered=records.register('fr-'+hash(canonical([id,requestId,round])).slice(0,60),selected.id,request,published?selected.currentPacket:undefined,explicit,checkHistoricalTest,workCheck);return this.public(registered);
  }finally{q.close();}
 }
 async answerNativeCommand(id:string,operation:string,sha256:string,decision:AgyPermissionDecision){
  const {source}=this.entry(id),host=this.hosts.get(operation),pending=host&&this.nativeCommand(host);
  if(!this.accepting||!this.active.has(operation)||!host||host.q.directory!==source.store||host.request.entry!==id||
     pending?.command.sha256!==sha256)
    throw new Error('native_command_approval_changed');
  const stage=host.activeStage();
  if(pending.command.seat==='impact'?stage.role!=='verifier_impact':!['reviewer','fix'].includes(stage.role))
    throw new Error('native_command_approval_changed');
  await host.refresh(stage);
  return host.effect(stage,()=>{
   const current=this.nativeCommand(host);
   if(!this.active.has(operation)||this.hosts.get(operation)!==host||host.activeStage()!==stage||
      current?.session!==pending.session||current?.command.sha256!==sha256)throw new Error('native_command_approval_changed');
   pending.respond(sha256,decision);
   return {operation,sha256,decision};
  });
 }
 async begin(id:string,operation:string,admit?:(request:FormalFrozenRequest)=>void,verifiedRepair=false,resumePreparedTest=false,retryUnsent=false){
  const {source}=this.entry(id),q=await QueueStore.open(source.store);let state:Row;
  try{
   state=q.formalReviews().state(operation);
   if(state.request.entry!==id)throw new Error('formal_entry_not_selected');
   const settling=state.canCheckEndedFix||state.canCloseExpiredDual||state.canCloseUnsentPeer||state.canCloseSourceInterruptedReview||state.canCheckInterruptedReview||state.canCheckRefusedReview||
     !state.terminal&&['formal_original_native_turn_interrupted','formal_original_native_input_unsent','formal_agy_permission_interrupted','formal_agy_prompt_interrupted','formal_primary_response_format_invalid','formal_agy_response_format_invalid','formal_agy_response_missing','native_model_cyber_policy_refused','native_model_refused'].includes(state.captureGap?.reason);
   if(retryUnsent&&(verifiedRepair||resumePreparedTest||state.stopped||state.terminal||!state.canCheckUnstarted||
      !state.canCheckInterruptedReview||state.stages.length!==1||state.stages[0].dispatched||this.hosts.has(operation)))
     throw Error('formal_original_sent_or_unknown_no_resend');
   if(resumePreparedTest&&(!state.canResumePreparedTest||verifiedRepair))throw new Error('formal_prepared_fix_required');
   if(verifiedRepair&&!state.canOpenVerifiedRepair)throw new Error('formal_repair_original_not_available');
   if((state.terminal&&!verifiedRepair||state.stopped||['native_model_cyber_policy_refused','native_model_refused'].includes(state.detail?.reason))&&!settling)return this.public(state,q);
   if(!settling||resumePreparedTest||retryUnsent)admit?.(state.request);
  }finally{q.close();}
  if(this.active.has(operation))return {...this.public(state),duplicate:true};
  if(!this.accepting)throw new Error('formal_controller_closing');
  const run=this.execute(id,operation,verifiedRepair,resumePreparedTest,retryUnsent);this.active.set(operation,run);run.catch(()=>{}).finally(()=>this.active.delete(operation));
  return {...this.public(state),controllerActive:true};
 }
 private async whileCheckingSource<T>(host:QueueFormalRoundHost,source:Source,run:()=>Promise<T>):Promise<T>{
  if(this.readOriginal!==readSource)return run();
  const {pr}=host.q.formalDeliveryAnchor(source.item);
  const sourceInterval=Math.floor(host.q.events().configurationFor(pr).pollIntervalMs/2);
  const watch=(interval:number,read:()=>Promise<unknown>,nextDelay?:()=>number)=>{
   let timer:ReturnType<typeof setTimeout>|undefined,active:Promise<void>|undefined,finished=false;
   const schedule=(delay=interval)=>{
    if(finished)return;
    timer=setTimeout(()=>{
     active=Promise.resolve().then(()=>{
      if(host.q.formalReviews().state(host.operation).stopped){finished=true;return;}
      return read();
     }).then(()=>schedule(nextDelay?.()??interval),error=>{
      // A full observation interval after the two failed GETs could consume
      // the remaining grant freshness. Retry only the failed reader.
      schedule(error instanceof OwnerSourceTransportFailure?Math.min(15000,Math.ceil(interval/4)):interval);
     });
    },delay);
    timer.unref();
   };
   schedule();
   return ()=>{
    finished=true;
    clearTimeout(timer);
    return active;
   };
  };
  // The two reads age independently. A slow PR scan must not delay the next
  // Owner read, and neither reader overlaps its own preceding check.
  const stopOwner=watch(host.ownerObservationInterval(),()=>host.renewOwnerSources());
  let nextDue:string|null=null;
  const stopSource=watch(sourceInterval,async()=>{
    const result=await sourceTick(source.store,false,{items:[source.item],prs:[pr],
      formalFixRunning:()=>{
        const s=host.q.formalReviews().state(host.operation);
        return !s.stopped&&!s.terminal&&s.executionRound===host.round&&s.stages.some((r:Row)=>
          r.stage.key==='round-'+host.round+'/fix'&&r.dispatched&&!r.returned);
      }});
    nextDue=result.state.subjects.find(s=>s.pr===pr)?.nextDueAt??null;
  },()=>sourceCheckDelay(sourceInterval,nextDue));
  try{return await run();}
  finally{await Promise.all([stopOwner(),stopSource()]);}
 }
 private makeHost(q:QueueStore,operation:string,state:Row,entry:FormalEntry,source:Source){
   const request=state.request as FormalFrozenRequest;
   return new QueueFormalRoundHost(q,operation,request,async()=>{
    await this.catalog();
    const live=await this.read(entry,source);
    const expected={repository:request.candidate.repository,pr:request.candidate.pr,H:request.candidate.H,B:request.candidate.B,target:request.candidate.target};
    if(canonical(live.candidate)!==canonical(expected)||hash(live.issue.body)!==entry.issue.bodySha256||(live.evidence as Row)?.materialSha256!==(request.material.sourceEvidence as Row)?.materialSha256)throw new Error('formal_candidate_or_requirements_changed');
    const integration=q.formalIntegrationBasis(state.item,state.packet,request.executionKind);
    if(canonical(integration?await readFormalIntegrationReview(q.directory,integration):null)!==
       canonical((request.material.sourceEvidence as Row)?.integrationReview??null))
     throw new Error('formal_integration_review_material_changed');
    if(request.supplementVerification)await verifiedRepairSupplementTests(request.supplementVerification,request.candidate.H,
      (request.material.sourceEvidence as Row)?.adoptedProjectSupplements);
    if(request.historicalWorkTestSource)await this.verifyHistoricalWork(q,state);
    if(request.previousOperation&&request.projectWorkTest&&!request.historicalWorkRevalidation)
     await verifiedFormalWorkTests(request.projectWorkTest,request.projectWorkVerification,request.candidate.H,(request.material.sourceEvidence as Row)?.adoptedProjectSupplements,undefined,request.project);
   },()=>{if(!this.accepting)throw new Error('formal_controller_closing');},state.executionRound,
    request.projectCombination||request.projectWork?async()=>{
     const binding=await this.combination(q,state,true);
     state={...state,recoveredProjectCombination:binding};
     return binding?(await this.checkWorkTest(binding,request.project,request.projectWorkTest??null,undefined,!!request.workflowReview)).check:()=>{};
    }:undefined);
 }
 private selectedReview(records:ReturnType<QueueStore['formalReviews']>,id:string,state:Row){
  if(state.request.entry===id&&!state.request.candidateMaterialOnly)return state;
  if(state.request.candidateMaterialOnly&&state.request.entry===id+':candidate-material'){
   const parent=records.state(state.request.previousOperation);
   if(parent.request.entry===id&&!parent.request.candidateMaterialOnly)return parent;
  }
  throw new Error('formal_entry_not_selected');
 }
 private async checkCombinationStaleness(binding:FormalCombinationBinding){
  try{(await this.checkCombination(binding))();return undefined;}
  catch(error){
   if(error instanceof FormalWorkCriteriaChanged&&canonical(error.evidence.originalCombination)===canonical(binding))return error.evidence;
   if((error as Error).message==='project_work_integration_preview_changed')
    return {reason:'project_work_integration_preview_changed' as const,originalCombination:binding};
   throw error;
  }
 }
 private async closeCandidateVerifier(q:QueueStore,entry:FormalEntry,source:Source,state:Row,parent:Row){
  const records=q.formalReviews(),request=state.request;
  let stale:Row|undefined,planBytes:Buffer|undefined,pending:Row|null=null;
  if(!state.candidateCancelling){
   planBytes=await regular(request.project.testPlan);
   if(hash(planBytes)!==request.project.testPlanSha256)throw new Error('formal_next_test_plan_changed');
   const live=await this.read(entry,source),{repository,pr,H,B,target}=request.candidate;
   if(live.candidate.repository!==repository||live.candidate.pr!==pr||
      live.issue.number!==request.material.issue.number||live.issue.url!==request.material.issue.url)
    throw new Error('formal_closeout_stale_candidate_unverified');
   if(live.candidate.H!==H||live.candidate.B!==B||live.candidate.target!==target||hash(live.issue.body)!==hash(request.material.issue.body))
    stale={reason:'formal_candidate_or_requirements_changed',candidate:live.candidate,issueBodySha256:hash(live.issue.body)};
   else{
    stale=records.closeoutStaleness(state.operation)??undefined;
    if(!stale){
     const binding=await this.combination(q,parent);
     if(binding)stale=await this.checkCombinationStaleness(binding);
    }
    if(!stale){
     const events=q.events(),profile=events.configurationFor(pr),directory=join(q.directory,'source-poll-'+pr+'-'+randomUUID());
     const poll=events.beginPoll(pr,directory,true);
     if(!poll.started)throw new Error('formal_closeout_stale_candidate_unverified');
     try{
      const observation=await readEventSource(profile,pr,directory,poll.knownPublished);
      pending=q.startFormalCandidateCloseoutForSourceChange(state.operation,parent.operation,planBytes,poll.sequence,observation);
     }catch(error){
      events.problem(pr,poll.sequence,(error as Error).message);
      throw error;
     }
     if(!pending)throw new Error('formal_closeout_stale_candidate_unverified');
    }
   }
  }
  pending??=records.startCandidateCloseout(state.operation,parent.operation,planBytes,stale);
  if(!pending)throw new Error('formal_closeout_stale_candidate_unverified');
  for(const resource of (pending.stages[0]?.stage.resources??[]) as ResourceRequest[]){
   const id=resourceRequestHash(resource),resourceState=q.resources().preparedStatus(id);
   if(!resourceState||q.resources().settledOutcome(id))continue;
   await resourceAction(q.directory,id,'lookup',resource.role);
   if(q.resources().currentHeldForCancellation(id,state.operation,resource.authorityIntent))
    await resourceAction(q.directory,id,'record-result',resource.role);
  }
  if(pending.candidateMaterialCancelling){
   const {pr}=request.candidate,events=q.events(),source=events.source(pr);
   const current=source.currentResult?.candidate;
   if(state.candidateMaterialCancelling||!source.complete||Date.parse(source.validUntilAt)<=Date.now()||
      current?.H!==request.candidate.H||current.B!==request.candidate.B||current.targetRef!==request.candidate.target||current.state!=='open'){
    const directory=join(q.directory,'source-poll-'+pr+'-'+randomUUID()),poll=events.beginPoll(pr,directory,true);
    if(!poll.started)throw new Error('formal_closeout_source_binding_pending');
    let observation:EventSourceObservation;
    try{
     observation=await readEventSource(events.configurationFor(pr),pr,directory,poll.knownPublished);
     if(events.observe(pr,poll.sequence,observation).archived)throw new Error('formal_closeout_source_binding_pending');
    }catch(error){events.problem(pr,poll.sequence,(error as Error).message);throw error;}
    return this.public(q.finishFormalCandidateCloseout(state.operation,{sequence:poll.sequence,observation}));
   }
  }
  return this.public(q.finishFormalCandidateCloseout(state.operation));
 }
 async closeUnstarted(id:string,operation:string){
  if(this.active.has(operation)||this.hosts.has(operation))throw new Error('formal_closeout_original_effect_unverified');
  const {entry,source}=this.entry(id),q=await QueueStore.open(source.store);
  try{
   const records=q.formalReviews(),selected=this.selectedReview(records,id,records.state(operation));
   return await withQueueRepairLock(source.store,selected.operation,async()=>{
    const state=records.state(operation),request=state.request as FormalFrozenRequest;
    if(state.terminal?.result.status==='closed_unstarted')return this.public(state);
    if(this.active.has(operation)||this.hosts.has(operation)||!state.canCheckUnstarted)
     throw new Error('formal_closeout_original_effect_unverified');
    await this.catalog();
    if(selected.operation!==operation)return this.closeCandidateVerifier(q,entry,source,state,records.state(selected.operation));
    const live=await this.read(entry,source),{repository,pr,H,B,target}=request.candidate;
    if(live.candidate.repository!==repository||live.candidate.pr!==pr||
       live.issue.number!==request.material.issue.number||live.issue.url!==request.material.issue.url)
     throw new Error('formal_closeout_stale_candidate_unverified');
    let reason:'formal_candidate_or_requirements_changed'|'project_work_integration_preview_changed'|'formal_project_work_test_binding_missing'|FormalCriteriaStaleness|undefined='formal_candidate_or_requirements_changed';
    if(live.candidate.H===H&&live.candidate.B===B&&live.candidate.target===target&&hash(live.issue.body)===hash(request.material.issue.body)){
     reason=undefined;
     const originalMaterial=(request.material.sourceEvidence as Row)?.materialSha256;
     const currentMaterial=(live.evidence as Row)?.materialSha256;
     if(isAuthorityDigest(originalMaterial)&&isAuthorityDigest(currentMaterial)&&originalMaterial!==currentMaterial){
      const events=q.events(),profile=events.configurationFor(pr),directory=join(source.store,'source-poll-'+pr+'-'+randomUUID());
      const poll=events.beginPoll(pr,directory,true);
      if(!poll.started)throw new Error('formal_closeout_stale_candidate_unverified');
      try{
       const observation=await readEventSource(profile,pr,directory,poll.knownPublished);
       return this.public(q.closeFormalReviewForSourceChange(operation,poll.sequence,observation,currentMaterial));
      }catch(error){
       events.problem(pr,poll.sequence,(error as Error).message);
       throw error;
      }
     }
     if(!records.closeoutStaleness(operation)){
      const binding=await this.combination(q,state);
      const stale=binding?await this.checkCombinationStaleness(binding):undefined;
      reason=stale?.reason==='project_work_integration_preview_changed'?stale.reason:stale;
      if(!stale&&binding&&missingHistoricalWorkTest(request,formalWorkCriteria(binding))){
        const {check}=await this.checkWorkTest(binding,request.project);
        check();
        reason='formal_project_work_test_binding_missing';
      }
     }
    }
    return this.public(records.closeUnstarted(operation,reason));
   });
  }finally{q.close();}
 }

 async replaceEndedDual(id:string,operation:string,round:number){
   if(!Number.isSafeInteger(round)||this.active.has(operation)||this.hosts.has(operation))throw new Error('formal_dual_replacement_not_verified');
   const {entry,source}=this.entry(id),q=await QueueStore.open(source.store);
   try{return await withQueueRepairLock(source.store,operation,async()=>{
     const state=q.formalReviews().state(operation);
     if(state.request.entry!==id||state.executionRound!==round||state.phase!=='waiting'||state.captureGap||this.hosts.has(operation))throw new Error('formal_dual_replacement_not_verified');
     return this.public(await this.makeHost(q,operation,state,entry,source).replaceEndedDual());
   });}finally{q.close();}
 }
 private async execute(id:string,operation:string,verifiedRepair=false,resumePreparedTest=false,retryUnsent=false){
  const {entry,source}=this.entry(id);
  const q=this.hosts.get(operation)?.q??await QueueStore.open(source.store);
  try{
   return await withQueueRepairLock(source.store,operation,async()=>{
    let state=q.formalReviews().state(operation);
    if(verifiedRepair){
      if(state.request.entry!==id||!state.canOpenVerifiedRepair)throw new Error('formal_repair_original_not_available');
      state=await this.makeHost(q,operation,state,entry,source).openVerifiedRepair();
    }
    if(resumePreparedTest){
      if(state.request.entry!==id||!state.canResumePreparedTest)throw new Error('formal_prepared_fix_required');
      const testHost=this.makeHost(q,operation,state,entry,source);
      return this.whileCheckingSource(testHost,source,()=>testHost.resumePreparedFixTest());
    }
    if(state.canCheckEndedFix)
     return await this.makeHost(q,operation,state,entry,source).settleEndedFix();
    if((state.canCloseExpiredDual||state.canCloseUnsentPeer||state.canCloseSourceInterruptedReview)&&!this.hosts.get(operation)?.ownsDual())
     return await this.makeHost(q,operation,state,entry,source).closeEndedInitialReview();
    if(!retryUnsent&&(state.canCheckInterruptedReview||state.canCheckRefusedReview)&&!this.hosts.get(operation)?.ownsDual()){
     try{return await this.makeHost(q,operation,state,entry,source).settleEndedNativeReview();}
     catch(error){throw new Error(state.canCheckRefusedReview?'formal_original_refused_review_unverified':
       'formal_original_interrupted_review_unverified',{cause:error});}
    }
    if(state.terminal||state.stopped&&!state.captureGap)return state;
    let host=this.hosts.get(operation);
    if(state.canResumeInterruptedFix&&!host){
      const resume=this.makeHost(q,operation,state,entry,source);
      this.hosts.set(operation,resume);
      return await this.whileCheckingSource(resume,source,()=>resume.resumeInterruptedFix());
    }
    if(state.request.workflowReview&&!state.captureGap&&!host?.ownsDual()&&
       state.stages.some((stage:Row)=>stage.stage.role==='fix'&&stage.dispatched))
     throw new Error('formal_fix_original_effect_unverified');
    if(!host){
     host=this.makeHost(q,operation,state,entry,source);
     this.hosts.set(operation,host);
    }
    if(state.captureGap)return await host.finishCaptureGap();
    host.retrySubscription();
    const closed=state.request.workflowReview?null:await host.settleRejectedReview();
    if(closed)return closed;
    try{
     const currentHost=host;
     return await this.whileCheckingSource(currentHost,source,async()=>{
      if(retryUnsent)await currentHost.retainUnsentPrimary();
      if(state.request.historicalWorkRevalidation&&!state.request.historicalWorkTestSource&&!await currentHost.revalidateHistoricalWork())
        return currentHost.finish({status:'needs_evidence',candidate:state.request.candidate,reason:'formal_fixed_project_work_tests_failed'});
      return state.request.workflowReview?runDualFormalReviewRound(currentHost,state.request.workflowReview,this.readWorkInbox):runFormalReviewRound(currentHost);
     });
    }catch(error){
     const rejected=state.request.workflowReview?null:await host.settleRejectedReview();
     if(rejected)return rejected;
     throw error;
    }
   });
  }catch(error){
   const records=q.formalReviews(),state=records.state(operation),reason=error instanceof Error?error.message:'formal_execution_unknown';
   const refusalReason=state.canCheckAgyRefusal||state.captureGap?.reason==='native_model_refused'?'native_model_refused':
     state.canCheckRefusedReview||state.captureGap?.reason==='native_model_cyber_policy_refused'?'native_model_cyber_policy_refused':null;
   const invalid=state.canCheckInvalidAgy||['formal_agy_response_format_invalid','formal_agy_response_missing'].includes(state.captureGap?.reason);
   const missing=['external_cli_final_missing','formal_agy_response_missing'].includes(state.detail?.reason)||
     state.captureGap?.reason==='formal_agy_response_missing';
   // Keep the original interrupted or unsent stage eligible for inspection.
   // The page shows both its original reason and the separate billing failure.
   const blockedInspection=error instanceof SubscriptionInspectionError&&state.canResumeReviewPage&&!state.stopped;
   const displayed=blockedInspection?state.detail.reason:state.canCloseExpiredDual?'owner_authorization_expired':state.canCloseUnsentPeer?'source_tick_controller_active':
     state.canCloseSourceInterruptedReview?state.detail.reason:state.canCheckInvalidPrimary||state.captureGap?.reason==='formal_primary_response_format_invalid'?'formal_primary_response_format_invalid':refusalReason??(invalid?(missing?'formal_agy_response_missing':'formal_agy_response_format_invalid'):reason);
   records.progress(operation,'waiting',{reason:displayed,
    ...(displayed!==reason?{closeoutReason:reason}:{}),
    originalExecutionRetained:true,...(state.request.peerMode?{formalPeer:formalPeerSummary(state.request)}:{})});
   throw error;
  }finally{
   if(!this.hosts.get(operation)?.ownedFact()&&!this.hosts.get(operation)?.ownsDual()){
    this.hosts.delete(operation);
    q.close();
   }
  }
 }
 private async stageReport(request:FormalFrozenRequest,record:ReturnType<FormalReviews['stage']>,gap?:FormalCaptureGap,agyRefused=false,
   earlier:Parameters<typeof readClosedAgyReplyWithoutJudgment>[3]=[]){
  const {dispatched,returned}=record,stage=dispatchedReviewStage(record);
  const result={key:stage.key,role:stage.role,result:returned?.result??null,proof:returned?.proof??null};
  if(!dispatched||returned)return result;
  if(gap?.reason==='formal_primary_response_format_invalid'&&gap.unretainedStage===stage.key){
   const workspace=join(request.directory,gap.round===request.round?'project':'project-round-'+gap.round,'workspace');
   const observed=proveInvalidFormalReview(request.directory,stage,workspace,
     request.aiSelections?.reviewer?.executable??request.config.codexExecutable,earlier);
   if(canonical(observed.lane)!==canonical(gap.lanes[0]))throw new Error('formal_capture_gap_unbound');
   return {...result,rejectedPrimaryReport:observed.invalidText};
  }
  if(gap?.reason==='formal_agy_response_format_invalid'&&gap.unretainedStage===stage.key){
   const lane=gap.lanes.find(l=>l.role==='verifier_impact');
   if(!lane)throw new Error('formal_capture_gap_unbound');
   return {...result,rejectedAgyReport:readClosedAgyReplyWithoutJudgment(request,stage,lane,earlier).final};
  }
  if(formalPeerIsAgy(request)&&stage.role==='verifier_impact'&&
     (gap?.reason==='native_model_refused'&&gap.unretainedStage===stage.key||agyRefused)){
   const checked=()=>{
    const original=readClosedAgyReplyWithoutJudgment(request,stage,gap?.lanes.find(l=>l.role==='verifier_impact'),earlier);
    if(original.reason!=='native_model_refused')throw new Error('formal_capture_gap_unbound');
    return {...result,refusal:{reason:original.reason,provider:'Google',model:request.aiSelections.verifier_impact.model,
     message:original.final,sessionId:original.lane.sessionId,inputSha256:stage.dispatch?.followupSha256??stage.inputSha256}};
   };
   if(gap)return checked();
   try{return checked();}catch{}
  }
  const codexPeer=stage.role==='verifier_impact'&&!!request.peerMode;
  if(!codexPeer&&stage.role!=='reviewer'&&stage.role!=='fix')return result;
  const round=stage.key.split('/')[0];
  const initial=request.workflowReview?join(request.directory,round+(codexPeer?'-impact-initial':'-correctness-initial')):stage.directory;
  const directory=reviewSegmentPath(initial,pendingReviewSegment(stage,earlier.map(({stage,proof})=>({stage,returned:{proof}}))));
  if(!await exists(join(directory,'native-cyber-refusal.json')))return result;
  const refusal=await readCodexCyberRefusal(directory,{operation:request.directory,H:stage.candidate.H}).catch(()=>null);
  return refusal?.inputSha256===(stage.dispatch?.followupSha256??stage.inputSha256)&&
    (!stage.dispatch?.sessionId||stage.dispatch.sessionId===JSON.parse((await regular(join(directory,'binding.json'))).toString()).sessionId)?
    {...result,refusal}:result;
 }
 async report(id:string,operation:string){
  const {source}=this.entry(id),q=await QueueStore.open(source.store);
  try{
   const s=await this.criteriaView(q,await this.currentView(q,q.formalReviews().state(operation),undefined,undefined,'recorded'));
   this.selectedReview(q.formalReviews(),id,s);
   const recorded:ReturnType<FormalReviews['stage']>[]=s.stages;
   const stages=await Promise.all(s.stages.map(async (record:ReturnType<FormalReviews['stage']>,index:number)=>{
    const earlier=!record.returned?
      recorded.slice(0,index).filter(previous=>previous.stage.role===record.stage.role&&previous.returned&&
        previous.stage.key.split('/')[0]===record.stage.key.split('/')[0])
        .map(previous=>({stage:previous.stage,proof:previous.returned!.proof as Parameters<typeof retainReturnedReviewLane>[1]})):[];
    if(record.stage.role==='fix'&&!record.returned&&record.dispatched&&s.fixContinuation?.key===record.stage.key){
      const scope=recorded.find(row=>row.stage.key==='round-'+s.executionRound+'/repair-scope');
      if(!scope?.returned)throw new Error('formal_resume_original_changed');
      let segment=reviewSegment(scope,recorded),input=record.stage.inputSha256;
      const {sessionId,threadId}=scope.returned.proof.native;
      for(const link of s.fixContinuations){
        if(link.operation!==operation||link.key!==record.stage.key||link.sessionId!==sessionId||
           link.inputSha256!==record.stage.inputSha256||
           (link.previousInputSha256??link.inputSha256)!==input)throw new Error('formal_resume_original_changed');
        segment+=1+(link.writerRefusal?.length??0);
        input=link.followupSha256;
      }
      const directory=reviewSegmentPath(join(s.request.directory,'round-'+s.executionRound+'-correctness-initial'),segment);
      const refusal=await readCodexCyberRefusal(directory,{operation:s.request.directory,H:record.stage.candidate.H,
        resumedFix:{threadId,sessionId}}).catch(()=>null);
      if(refusal?.inputSha256===input)
        return {key:record.stage.key,role:'fix',result:null,proof:null,refusal};
      return {key:record.stage.key,role:'fix',result:null,proof:null};
    }
    return this.stageReport(s.request,record,s.captureGap,s.canCheckAgyRefusal,earlier);
   }));
   return {...this.public(s,q),material:s.request.material,prompts:s.request.prompts,
    ...(s.request.workflowReview?{workflowReview:s.request.workflowReview}:{}),...(s.request.effectiveSystems?{effectiveSystems:s.request.effectiveSystems}:{}),
    fullStages:stages,result:s.terminal?.result??null,...(s.request.projectCombination?{projectWorkBinding:s.request.projectCombination}:{}),
    ...(s.replacement?{replacement:s.replacement}:{}),originalsRetained:true};
  }finally{q.close();}
 }
 async stop(id:string,operation:string,project:Pick<FormalWorkbenchProject,'account'|'repository'>|undefined=this.workbenchProject,legacyProject?:FormalWorkbenchProject){const {source}=this.entry(id),q=await QueueStore.open(source.store);try{const s=q.formalReviews().state(operation);if(s.request.entry!==id)throw new Error('formal_entry_not_selected');
  // New project requests retain their verified identity in the original blob,
  // so cleanup survives a cold/offline page. Old inputs stay immutable and need
  // an already discovered local selection rather than guessed header mapping.
  const bound=s.request.workbenchProject??legacyProject;if(project||bound){if(!project||!bound||!Number.isSafeInteger(project.account)||!Number.isSafeInteger(project.repository)||project.account!==bound.account||project.repository!==bound.repository||bound.fullName.toLowerCase()!==s.request.candidate.repository.toLowerCase())throw new Error('formal_stop_outside_project');}
  const stopped=this.public(q.formalReviews().stop(operation)),host=this.hosts.get(operation);
  if(host?.ownsDual()&&!this.active.has(operation)){
   this.hosts.delete(operation);try{await host.closeDual();}finally{host.q.close();}
  }
  return stopped;}finally{q.close();}}
 /** Called only by the foreground controller after source/material refresh.
  * Publication is an external fact: no local commit is treated as remote H. */
 async advance(explicit=true,id?:string){
  if(!this.accepting)return;
  const entries=id===undefined?this.entries:[this.entry(id)];
  await Promise.all(entries.map(async({entry,source})=>{
   const prior=this.advances.get(entry.id);
   if(prior&&!explicit)return;
   const next=(prior??Promise.resolve()).catch(()=>{}).then(async()=>{
    if(!this.accepting)return;
    await this.advanceEntry(entry,source,explicit);
   });
   this.advances.set(entry.id,next);
   try{await next;}finally{if(this.advances.get(entry.id)===next)this.advances.delete(entry.id);}
  }));
 }
 private async advanceEntry(entry:FormalEntry,source:Source,explicit:boolean){
   let previous:Row[];
   try{
    const q=await QueueStore.open(source.store);
    try{previous=q.formalReviews().forEntry(entry.id,true);}finally{q.close();}
   }catch(error){if(explicit)throw error;return;}
   for(const old of previous.filter(s=>!s.stopped&&!s.holdsTarget&&s.terminal?.result.status==='awaiting_publication'&&
     !previous.some(n=>n.request.previousOperation===s.operation&&
       (!n.request.candidateMaterialOnly||(n.terminal?.result.status==='closed_unstarted'?
         !explicit||n.terminal.result.superseded||n.terminal.result.stale?.materialPacket!==n.packet:n.candidateCancelling))))){
    if(!this.accepting)return;
    if(!explicit){
     const used=this.automaticChecks.get(old.operation)??0;
     if(used>=automaticCheckLimit)continue;
     this.automaticChecks.set(old.operation,used+1);
    }
    try{
     const live=await this.read(entry,source);
     if(!this.accepting)return;
     if(live.candidate.H!==old.terminal.result.fix.H1||live.candidate.B!==old.request.candidate.B||live.candidate.target!==old.request.candidate.target)continue;
     const next=await this.prepare(entry.id,old.request.id,old,explicit);
     if(this.accepting)await this.begin(entry.id,next.operation);
    }catch(error){
     try{
      const q=await QueueStore.open(source.store);
      try{q.formalReviews().progress(old.operation,'awaiting_publication',{reason:error instanceof Error?error.message:'formal_publication_check_failed',foregroundChecks:this.automaticChecks.get(old.operation)??0,originalExecutionRetained:true});}finally{q.close();}
     }catch(recordError){if(explicit)throw recordError;}
     if(explicit&&!['formal_current_candidate_material_not_imported','formal_new_candidate_requires_new_admission'].includes((error as Error).message))throw error;
    }
   }
 }
 async drain(){this.accepting=false;if(this.timer)clearTimeout(this.timer);this.timer=undefined;await this.checking;await Promise.allSettled(this.advances.values());await Promise.allSettled(this.active.values());for(const host of this.hosts.values()){await Promise.allSettled([host.ownedFact()?.session.close(),host.closeDual()]);host.releaseFact();host.q.close();}this.hosts.clear();}
}
