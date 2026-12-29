import {correctionInput,correctedVerification} from './formal-verification-correction.js';
import type {VerificationCorrection} from './formal-review-segments.js';
import {checkExistingCreditApproval,type ExistingCreditApproval} from './formal-subscription.js';
import type {FormalFrozenRequest} from './formal-review-host.js';
import {initialResumeLimit,dispatchedReviewStage,pendingReviewSegment,type ReviewDispatch,factStage,impactExchangeStage,reviewSegment,reviewSegmentPath} from './formal-review-segments.js';
import {existsSync,lstatSync,readFileSync,readdirSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import type {FormalCombinationBinding,FormalCriteriaStaleness} from './project-work.js';
import type {Packet} from './queue-evidence.js';
import {eventMaterialHash,materialProjection,requireEventSource,interpretEventSource,type EventSourceObservation} from './event-source.js';
import {packetSourceMaterial,storedEventMaterial} from './event-gates.js';
import type {EventProfile} from './event-contract.js';
import {formalReviewResourceKey} from './formal-review-format.js';
import {primaryReviewPageFile} from './formal-review-material.js';
import {mayRevalidatePublishedWorkTest,missingHistoricalWorkTest,needsFormalWorkTest} from './formal-project-work-tests.js';
import type {DatabaseSync} from 'node:sqlite';
import {canonical} from './comparison.js';
import {hash} from './snapshot.js';
import {now} from './contract.js';
import type {Candidate} from './contract.js';
import {exactKeys,isAuthorityDigest,type ActionRequest,type ScopeBody} from './authority-contract.js';
import type {AuthorityRecords} from './authority-store.js';
import type {OwnerObservation} from './authority-source.js';
import type {ResourceRecords,ResourceOutcome} from './resource-store.js';
import {resourceRequestHash,type ResourceRequest} from './resource-contract.js';
import {replayVerification} from './formal-verification.js';
import {verifiedRepairBasis,verifiedRepairScope,dualReviewDecision,sameFormalCandidate,validateFormalCandidate,validateFormalReview,type FormalCandidate,type FormalReview} from './formal-review-contract.js';
import type {EndedRepairSupplement,SupplementTarget} from './project-chat.js';
import {agyClosedSession} from './agy-permissions.js';
import {cancelledAgyVerification,verifyInterruptedInitialPeer,peerLoginRequired,proveInvalidFormalReview,proveUnsentFormalReviewer,readCaptureGapOriginals,readClosedAgyReplyWithoutJudgment,checkMaterialPrefix,retainReturnedAgyInitial,retainReturnedReviewLane,verifyCaptureGap} from './formal-capture-gap.js';
import {proveUnstartedCandidateVerification} from './formal-candidate-evidence.js';
import {formalPeerClosureKey,formalPeerCompany,formalPeerIsAgy,formalPeerNative,formalPeerSummary,formalSeatPrompt,publishedFormalPeerEvidence,selectFormalPeerMode,verifyFormalAgyPeer,verifyFormalCodexPeer,type FormalPeerMode,type PublishedFormalPeerEvidence} from './formal-peer.js';
import {returnedRepairStages,formalFixFailureReason,requireFormalFixClosure,type FormalFixClosure,type FormalFixClosureProof,type FormalFixValidation} from './formal-fix-closure.js';
import {formalIntegrationStores} from './formal-integration-review.js';
import {ownedProcessGroupEnded} from './repair-workspace.js';
import type {QueueStore} from './queue-store.js';
import {assertFixContinuation,type FixContinuation,checkPageContinuation,type ConfirmedPageContinuation} from './formal-review-resume.js';
type Row=Record<string,any>;
function originalCodexStageInput(stdin:Buffer,stage:FormalStage){
  const inputs=stdin.toString().split('\n').filter(Boolean).map(line=>JSON.parse(line))
    .filter(frame=>frame.method==='turn/start'&&typeof frame.params?.input?.[0]?.text==='string'&&
      hash(frame.params.input[0].text)===stage.inputSha256);
  return inputs.length===1?JSON.parse(inputs[0].params.input[0].text):null;
}
function attachedPrimaryReviewPage(stage:FormalStage,wire:Row|null,bytes:Buffer){
  const input=wire?.taskAndEvidence,ref=input?.originalInput;
  if(!bytes||wire?.rolePolicy?.source!=='adopted_workflow'||typeof wire.rolePolicy.text!=='string'||
     hash(wire.rolePolicy.text)!==stage.systemSha256||input?.phase!=='fixed-review-material'||
     canonical(ref)!==canonical({path:join(stage.directory,primaryReviewPageFile),sha256:hash(bytes),bytes:bytes.length}))
    throw new Error('formal_primary_page_original_changed');
  const page=JSON.parse(bytes.toString());
  if(page?.phase!=='fixed-review-material'||page.material?.sha256!==stage.materialSha256||
     canonical(page.material)!==canonical(input.material)||!sameFormalCandidate(page.material.candidate,stage.candidate)||
     !page.page||canonical(page.responseShape)!==canonical(input.responseShape))
    throw new Error('formal_primary_page_original_changed');
  return page;
}
function assertIntegrationMaterial(request:Row,source:Row){
  const binding=request.projectCombination as FormalCombinationBinding|undefined;
  if(!binding||request.candidateMaterialOnly)return;
  const proof=binding.integration;
  if(!proof){
    if(binding.source.B!==binding.source.H0)throw new Error('project_work_integration_review_evidence_required');
    return;
  }
  const {H0,B,target}=binding.source,base=request.material.integrationBase;
  if(!base||base.from!==H0||base.to!==B||B!==source.candidate.B||target!==source.candidate.targetRef||
     !source.evidenceComplete||!isAuthorityDigest(proof.evidenceSha256)||
     canonical(request.material.sourceEvidence?.projectIntegration)!==canonical({H:binding.H,...proof})||
     (!request.previousOperation||binding.H===source.candidate.H)&&proof.tree!==source.tree)
    throw new Error('project_work_integration_review_evidence_changed');
}
function formalPeerChoice(request:Row){
  const choice=request.aiSelections?.verifier_impact;
  return choice?[choice.tool,choice.executable,choice.model,choice.effort]:null;
}
export function changedFormalPeer(old:Row,request:Row){
  return !!old.workflowReview&&!!request.workflowReview&&sameFormalCandidate(old.candidate,request.candidate)&&
    (canonical(formalPeerChoice(old))!==canonical(formalPeerChoice(request))||
     old.nativePrimaryWorkspace?.restriction==='read-only'&&!!request.nativePrimaryWorkspace&&
       request.nativePrimaryWorkspace.restriction!=='read-only');
}
export function conflictingFormalRepair(requests:Row[],operation:string,target:SupplementTarget,continuing:boolean,active:(id:string)=>boolean){
  return requests.some(other=>{
    if(other.operation===operation)return false;
    const fixDispatched=other.stages.some((row:Row)=>row.stage.role==='fix'&&row.dispatched);
    const unknown=other.stages.some((row:Row)=>row.stage.role==='fix'&&row.dispatched&&!row.returned);
    const guarded=continuing&&other.request.projectWork&&canonical(other.request.projectWork.target)===canonical(target);
    return unknown||fixDispatched&&(!other.terminal||active(other.operation))||
      (!other.stopped&&other.terminal?.result.status==='awaiting_publication'&&
        !requests.some(next=>next.request.previousOperation===other.operation))||
      ((!guarded||fixDispatched)&&!other.stopped&&(!other.terminal||active(other.operation)));
  });
}
export type FormalStage={key:string;role:'reviewer'|'verifier_fact'|'verifier_impact'|'test'|'fix';candidate:FormalCandidate;inputSha256:string;systemSha256:string;materialSha256:string;actorRole:'background'|'receiver'|'implementer';directory:string;authorityIntent:string;budgetIntent:string;action:ActionRequest;authorization:string;resources:ResourceRequest[]};
export type FormalCaptureGap={
  round:number;
  peerMode?:FormalPeerMode;
  reason:'formal_review_capture_budget'|'formal_review_capture_retention_limit'|'formal_material_page_budget'|'native_provider_subscription_quota_exhausted'|'formal_original_native_turn_interrupted'|'formal_original_native_input_unsent'|'formal_agy_permission_interrupted'|'formal_agy_prompt_interrupted'|'formal_primary_response_format_invalid'|'formal_agy_response_format_invalid'|'formal_agy_response_missing'|'native_model_cyber_policy_refused'|'native_model_refused';
  unsentStage?:string;
  unretainedStage?:string;
  latePeerAttachment?:{sha256:string;bytes:number};
  failedPeerPrompt?:number;
  interruptedReadback?:{name:string;files:FormalCaptureGap['lanes'][number]['files']};
  lanes:Array<{role:'reviewer'|'verifier_impact';sessionId:string|null;inputs:string[];
    // inputs are the logical queue requests. The last transport can hold
    // fewer turns and can carry a separately approved continuation.
    history?:{local:string[];prior:Record<string,{sha256:string;bytes:number}>[];
      attachments:Record<string,{sha256:string;bytes:number}>};
    files:Record<string,{sha256:string;bytes:number}>}>;
};
export type FormalDeliveryReference={operation:string;requestSha256:string;terminalSha256:string;packet:number;
  materialSha256:string;requirementsSha256:string;adoption:string;workflowRevision:string;workflowPackageSha256:string;sourceSha256?:string;integrationReviewSha256?:string;
  sharedCombination?:{H:string;B:string;target:string;tree:string;testedH:string;criteria:FormalCombinationBinding['criteria'];
    adopted:ReturnType<typeof import('./project-work.js').sharedCombinationEvidence>}};
export type FormalDeliveryReports={
  candidate:FormalCandidate;tree:string;issue:{number:number;body:string;url:string};
  scope:{id:string;version:string;body:ScopeBody};
  reviews:Array<{company:'OpenAI'|'Moonshot'|'Google';stage:string;report:FormalReview;reportSha256:string}>;
};
export type FormalDeliveryReview={reference:FormalDeliveryReference;request:Row;reports:FormalDeliveryReports;
  integration?:NonNullable<ReturnType<QueueStore['formalIntegrationBasis']>>;
  origin?:{store:string;item:string;context:import('./formal-delivery-context.js').FormalDeliveryContext}};
export type FormalDeliveryCheckpoint={reference:FormalDeliveryReference;reports:FormalDeliveryReports;originStore?:string;integrationStores?:string[];
  issueVersion?:import('./project-issue-facts.js').WorkIssueFactView;assertCurrent:()=>void};
type FormalReviewMaterialStatus='current'|'historical'|'unknown';

function materialStatus(binding:Row,source:Row):FormalReviewMaterialStatus{
  if(binding.item!==source.item||binding.packet!==source.packet||canonical(binding.scope)!==canonical(source.context.scope))
    return 'historical';
  return source.subjectSha256===null&&source.current&&source.evidenceComplete&&!source.prerequisites.length?'current':'unknown';
}

export function requireDeliveryCheckpoint(review:FormalDeliveryReview|null,checkpoint?:FormalDeliveryCheckpoint|null){
  const origin=review?.reference.sourceSha256?review.origin?.store:undefined;
  const stores=review?.integration?formalIntegrationStores(review.integration,origin):undefined;
  if(origin!==checkpoint?.originStore||canonical(stores??null)!==canonical(checkpoint?.integrationStores??null)||
     canonical(review?.reference??null)!==canonical(checkpoint?.reference??null))
    throw new Error('formal_delivery_review_required');
  checkpoint?.assertCurrent();
}
export const formalOperationGuard=`CREATE TRIGGER formal_review_operation_guard BEFORE UPDATE ON operations
WHEN json_type(OLD.result,'$.formalReview')='object' AND ((OLD.status='running' AND json_extract(OLD.result,'$.formalReview.controllerReturned') IS NOT 1 AND (NEW.status!=OLD.status OR NEW.result!=OLD.result)) OR json_extract(NEW.result,'$.formalReview.recordSha256') IS NOT json_extract(OLD.result,'$.formalReview.recordSha256'))
AND NOT EXISTS(SELECT 1 FROM events e WHERE e.kind='formal_review_operation_admitted' AND e.object=OLD.id AND json_extract(e.data,'$.value.recordSha256')=json_extract(NEW.result,'$.formalReview.recordSha256') AND json_extract(e.data,'$.value.status')=NEW.status)
BEGIN SELECT RAISE(ABORT,'original_formal_review_consumer_required'); END`;

/** Fixed formal-review stages extend the original operations/events/blobs.
 * Native sends and results remain separate facts; no second execution queue,
 * resource balance, inferred PASS or model-created permission is introduced. */
export class FormalReviews{
  constructor(private db:DatabaseSync,private transaction:<T>(f:()=>T)=>T,private authority:AuthorityRecords,private resources:()=>ResourceRecords,private source:(item:string)=>Row,private begin:(item:string,run:string)=>Row,private evaluate:(operation:string)=>Row,private rebindSources:(item:string)=>void){}
  private mode(){this.authority.configuration();if(!this.db.prepare('SELECT 1 FROM meta WHERE key=?').get(formalReviewResourceKey))throw new Error('formal_resource_consumer_not_enabled');const g=this.db.prepare("SELECT sql FROM sqlite_schema WHERE name='formal_review_operation_guard'").get() as Row|undefined;if(g){if(g.sql!==formalOperationGuard)throw new Error('formal_original_guard_changed');}else{if(this.db.prepare("SELECT 1 FROM events WHERE kind='formal_review_registered'").get())throw new Error('formal_original_guard_missing');this.db.exec(formalOperationGuard);}}
  private bytes(sha:string){const r=this.db.prepare('SELECT bytes FROM blobs WHERE hash=?').get(sha) as Row|undefined,b=r&&Buffer.from(r.bytes);if(!b||hash(b)!==sha)throw new Error('formal_original_missing_or_changed');return b;}
  private blob(value:unknown){const b=Buffer.from(canonical(value)),sha=hash(b);this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(sha,b);this.bytes(sha);return sha;}
  private event(kind:string,object:string,value:Row){const sha256=this.blob(value);this.db.prepare('INSERT INTO events(kind,object,data,observed_at) VALUES(?,?,?,?)').run('formal_review_'+kind,object,canonical({value,sha256}),now());}
  private events(id:string):Row[]{return (this.db.prepare("SELECT * FROM events WHERE object=? AND kind LIKE 'formal_review_%' ORDER BY id").all(id) as Row[]).map(e=>{const d=JSON.parse(e.data);if(this.bytes(d.sha256).toString()!==canonical(d.value))throw new Error('formal_history_changed');return {...e,data:d.value};});}
  private fixed(id:string){
    const events=this.events(id),registration=events.find(e=>e.kind==='formal_review_registered')?.data;
    if(!registration)throw new Error('formal_original_request_required');
    const request=JSON.parse(this.bytes(registration.requestSha256).toString());
    // Older registrations may omit the routing key. When present, it records a missing request entry as null.
    if(registration.entry!==undefined&&registration.entry!==(request.entry??null))throw new Error('formal_history_changed');
    if(Object.hasOwn(registration,'workTarget')&&canonical(registration.workTarget)!==canonical(request.projectWork?.target??null))
      throw new Error('formal_history_changed');
    return {events,registration,request};
  }
  private terminalEvent(f:ReturnType<FormalReviews['fixed']>){
    const last=f.events.findLast(e=>e.kind==='formal_review_terminal'||e.kind==='formal_review_verification_correction_opened'||e.kind==='formal_review_verified_repair_opened');
    return last?.kind==='formal_review_terminal'?last:undefined;
  }
  private currentGap(f:ReturnType<FormalReviews['fixed']>){
    const last=f.events.findLast(e=>e.kind==='formal_review_capture_gap'||e.kind==='formal_review_verification_correction_opened');
    return last?.kind==='formal_review_capture_gap'?last.data as FormalCaptureGap:undefined;
  }
  // Recompute from the two original series, never from client-supplied ids.
  private verifiedBasis(f:ReturnType<FormalReviews['fixed']>,stages:ReturnType<FormalReviews['stage']>[],rounds:number){
    if(!Number.isInteger(rounds)||rounds<1||rounds>3||!f.request.workflowReview||f.request.peerMode||
       f.request.nativePrimaryWorkspace?.restriction==='read-only')throw new Error('formal_repair_scope_unverified');
    const prefix='round-'+this.executionRound(f)+'/';
    const rows=stages.filter(s=>s.stage.key.startsWith(prefix));
    const get=(name:string,impact=false)=>{
      const stage=rows.find(x=>x.stage.key===prefix+name);
      const owner=rows.find(x=>x.stage.key===prefix+(impact?'impact':'correctness')+'-initial')?.returned?.proof.native;
      const actor=stage?.returned?.proof.native;
      if(!stage?.returned||!stage.dispatched||!owner||!actor||owner.sessionId!==actor.sessionId||
         stage.stage.role!==(impact?'verifier_impact':'reviewer')||
         (impact?!formalPeerNative(f.request,actor):owner.threadId!==actor.threadId||actor.company!=='OpenAI')||
         stage.stage.materialSha256!==f.request.material.sha256||!sameFormalCandidate(stage.stage.candidate,f.request.candidate))
        throw new Error('formal_repair_scope_unverified');
      return impact?stage.returned.result.report:stage.returned.result;
    };
    const series=(lane:string)=>{
      const n=rows.filter(s=>s.stage.key.startsWith(prefix+lane+'-material-')).length;
      return ['initial',...Array.from({length:n},(_,i)=>'material-'+(i+1)),'exchange'].map(suffix=>
        validateFormalReview(get(lane+'-'+suffix,lane==='impact'),f.request.candidate.H,f.request.material.sha256));
    };
    const {batch}=dualReviewDecision(f.request,series('correctness'),series('impact'),{round:this.executionRound(f),stages});
    if(!batch)throw new Error('formal_repair_scope_unverified');
    const {fact,peer,lastKey}=replayVerification(batch,f.request.focusedVerification===true,rounds,get,f.request.carryAgreedGaps===true);
    return {basis:verifiedRepairBasis(batch,fact,peer),batch,fact,peer,lastKey:prefix+lastKey};
  }
  // Share this check between admission, the write transaction and cold
  // recovery. A proposed subset can narrow the unanimous set, never enlarge it.
  checkedRepairScope(id:string){return this.checkedRepairDecision(id)?.scope;}
  checkedRepairDecision(id:string){
    const f=this.fixed(id),prefix='round-'+this.executionRound(f)+'/';
    if(!f.request.workflowReview)return undefined;
    const stages=f.events.filter(e=>e.kind==='formal_review_stage_prepared').map(e=>this.stage(id,e.data.stage.key));
    const rows=stages.filter(s=>s.stage.key.startsWith(prefix));
    const rounds=rows.filter(s=>/^fact-[1-3]$/.test(s.stage.key.slice(prefix.length))).length;
    const plan=rows.find(s=>s.stage.key===prefix+'repair-scope');
    if(!plan&&!f.events.some(e=>e.kind==='formal_review_verified_repair_opened'))return undefined;
    const {basis,fact,peer}=this.verifiedBasis(f,stages,rounds);
    const original=rows.find(s=>s.stage.key===prefix+'correctness-initial')!.returned!.proof.native;
    if(!plan?.returned||!plan.dispatched||plan.returned.proof.native.sessionId!==original.sessionId||
       plan.returned.proof.native.threadId!==original.threadId||
       !this.originalStageInputIncludes(id,plan.stage.key,input=>input.stage==='repair-scope'&&
          canonical(input.basis)===canonical(basis)&&canonical(input.fact)===canonical(fact)&&canonical(input.assessed)===canonical(peer)))
      throw new Error('formal_repair_scope_unverified');
    const selected=verifiedRepairScope(basis,plan.returned.result);
    if(!selected.selected.length)throw new Error('formal_no_independent_repair');
    return {scope:selected,fact,peer,rounds};
  }
  // Full agreement has no dependency-planning turn. Rebuild it from the
  // same receipts, without treating an absent plan as a scope exemption.
  checkedPreparedTestDecision(id:string){
    const f=this.fixed(id),prefix='round-'+this.executionRound(f)+'/';
    const rows=f.events.filter(e=>e.kind==='formal_review_stage_prepared').map(e=>this.stage(id,e.data.stage.key));
    const current=rows.filter(s=>s.stage.key.startsWith(prefix));
    const rounds=current.filter(s=>/^fact-[1-3]$/.test(s.stage.key.slice(prefix.length))).length;
    const {basis,batch,fact,peer,lastKey}=this.verifiedBasis(f,rows,rounds);
    const decision=this.checkedRepairDecision(id);
    const repair=returnedRepairStages(current,prefix);
    if(!repair||repair.prior?.stage.key!==(decision?prefix+'repair-scope':lastKey)||
       !decision&&(!basis.eligible.length||basis.unresolved.length))
      throw Error('formal_repair_scope_unverified');
    return {scope:decision?.scope,fact,peer,rounds,batch};
  }
  openVerifiedRepair(id:string,observations:OwnerObservation[]){return this.transaction(()=>{
    const f=this.fixed(id),s=this.state(id),op=this.operation(id),result=s.terminal?.result;
    if(!s.canOpenVerifiedRepair||s.stopped||!s.resourcesSettled||s.holdsTarget||op.status!=='complete'||
       op.packet!==f.registration.packet||op.result.formalReview.resultSha256!==hash(canonical(result))||
       this.db.prepare('SELECT 1 FROM claims WHERE target=?').get(op.target))
      throw new Error('formal_repair_original_not_available');
    const {basis,fact}=this.verifiedBasis(f,s.stages,result.exchangeRounds);
    if(!basis.eligible.length||!basis.unresolved.length||basis.batchSha256!==result.batchSha256||
       canonical(fact)!==canonical(result.synthesis)||!sameFormalCandidate(result.candidate,f.request.candidate))
      throw new Error('formal_repair_scope_unverified');
    // Preserve the terminal event and generation of the original read-only review.
    // One subsequent claim can only run the scope check and its bounded local fix.
    const generation=op.generation+1;
    this.db.prepare('INSERT INTO claims VALUES(?,?,?)').run(op.target,id,generation);
    this.db.prepare('UPDATE operations SET generation=? WHERE id=?').run(generation,id);
    this.event('verified_repair_opened',id,{generation,priorGeneration:op.generation,
      priorResultSha256:op.result.formalReview.resultSha256,basis,exchangeRounds:result.exchangeRounds});
    this.event('progress',id,{phase:'prepared',detail:{reason:'formal_verified_repair_scope_pending'}});
    const {resultSha256,...previous}=op.result.formalReview;
    this.update(id,{...previous,phase:'prepared',controllerReturned:false});
    this.check(id,observations);
    return this.state(id);
  });}
  // Owner-only, one new generation. Keep the rejected wire, terminal,
  // completed resource phase and fee decision immutable. Only a completed,
  // otherwise valid independent batch with one omitted ID character qualifies.
  openVerificationCorrection(id:string,observations:OwnerObservation[],ownerDecisionSha256:string,confirmed:boolean,
    approval?:ExistingCreditApproval){return this.transaction(()=>{
    const f=this.fixed(id),s=this.state(id),op=this.operation(id),r=f.request,prior=s.terminal?.result,gap=s.captureGap;
    const rows:ReturnType<FormalReviews['stage']>[]=s.stages,last=rows.at(-1),stage=last?.stage,lane=gap?.lanes[1];
    const invalid=():never=>{throw Error('formal_verification_correction_unverified');};
    if(confirmed!==true||!isAuthorityDigest(ownerDecisionSha256)||!gap||!lane?.sessionId||!stage||!last||
       prior?.status!=='needs_evidence'||prior.reason!=='formal_agy_response_format_invalid'||
       gap.reason!==prior.reason||canonical(prior.captureGap)!==canonical(gap)||gap.unretainedStage!==stage.key||
       !sameFormalCandidate(prior.candidate,r.candidate)||!r.workflowReview||!r.nativePeerWorkspace||!r.nativePrimaryWorkspace||
       !formalPeerIsAgy(r)||!r.agyLocalEvidence||r.nativePrimaryLocalEvidence!=='batched'||r.budgets.length||
       stage.role!=='verifier_impact'||impactExchangeStage(stage.key)?.round!==0||
       stage.action.action!=='receive'||stage.authorization!==r.authorization.receive||stage.actorRole!=='background'||
       !last.dispatched||last.returned||last.dispatch?.followupSha256||s.stopped||s.holdsTarget||s.replacement||
       !s.resourcesSettled||rows.some(x=>x.stage.resources.length||!['reviewer','verifier_impact'].includes(x.stage.role)||
         x!==last&&(!x.dispatched||!x.returned))||s.candidateCancelling||s.repairOpening||s.correctionOpening||
       op.status!=='complete'||op.packet!==f.registration.packet||op.result.formalReview.resultSha256!==hash(canonical(prior))||
       this.db.prepare('SELECT 1 FROM claims WHERE target=?').get(op.target)||
       !f.events.some(e=>e.kind==='formal_review_resource_phase_completed'&&e.data.authorityIntent===stage.budgetIntent&&
         e.data.captureGapSha256===hash(canonical(gap))))return invalid();
    const terminal=this.terminalEvent(f)!;
    if(r.executionKind==='native_capture'){
      const old=f.events.findLast(e=>e.kind==='formal_review_existing_credits_approved')?.data;
      if(!old||!approval||approval.route!==old.route||approval.ownerDecisionSha256!==ownerDecisionSha256||
         approval.ownerDecisionSha256===old.ownerDecisionSha256||Date.parse(approval.checkedAt)<=Date.parse(terminal.observed_at))return invalid();
      checkExistingCreditApproval(approval,id,s.executionRound,r,old.route);
    }else if(r.executionKind!=='fixture'||approval)return invalid();
    verifyCaptureGap(r.directory,gap);
    const peer=rows.filter(x=>x.returned&&x.stage.role==='verifier_impact');
    const previous=peer.at(-1),first=peer[0];
    const segment=last.dispatch?.segment??0;
    if(!previous||!first||reviewSegment(previous,rows)!==segment||lane.sessionId!==first.returned!.proof.native.sessionId||
       lstatSync(reviewSegmentPath(first.stage.directory,segment+1),{throwIfNoEntry:false}))return invalid();
    const closed=readClosedAgyReplyWithoutJudgment(r,dispatchedReviewStage(last),lane,
      peer.map(x=>({stage:x.stage,proof:x.returned!.proof})));
    const raw=(name:string)=>readFileSync(join(reviewSegmentPath(first.stage.directory,segment),name));
    const stdin=raw('stdin.ndjson'),attachment=readFileSync(join(stage.directory,'agy-review-input.json'));
    const prompt=stdin.toString().trim().split('\n').map(x=>JSON.parse(x)).findLast(x=>x.method==='session/prompt');
    const input=prompt.params.prompt[0].text;
    if(!Number.isSafeInteger(prompt.id)||prompt.params.sessionId!==lane.sessionId||hash(input)!==stage.inputSha256||
       hash(stdin)!==lane.files['stdin.ndjson']?.sha256||hash(attachment)!==gap.latePeerAttachment?.sha256||
       closed.reason!==gap.reason||canonical(closed.attachment)!==canonical(gap.latePeerAttachment))return invalid();
    const follow=correctionInput(input,closed.final,attachment),generation=op.generation+1;
    const authorityIntent='fr-'+hash(canonical([id,'verification-correction',generation])).slice(0,48);
    const opening={key:stage.key,generation,priorGeneration:op.generation,authorityIntent,ownerDecisionSha256,
      priorResultSha256:op.result.formalReview.resultSha256,originalReports:rows.slice(0,-1).map(x=>hash(canonical(x.returned))),
      source:{sessionId:lane.sessionId,segment:segment+1,priorTurnId:String(prompt.id),files:lane.files,
        formerInputSha256:stage.inputSha256,invalidFinalSha256:hash(closed.final),followupSha256:hash(follow)}};
    this.db.prepare('INSERT INTO claims VALUES(?,?,?)').run(op.target,id,generation);
    this.db.prepare('UPDATE operations SET generation=? WHERE id=?').run(generation,id);
    this.event('verification_correction_opened',id,opening);
    this.event('progress',id,{phase:'waiting',detail:{reason:'formal_verification_correction_pending'}});
    const {resultSha256,...old}=op.result.formalReview;
    this.update(id,{...old,phase:'waiting',controllerReturned:false});
    this.check(id,observations);
    this.authority.reserveAction(authorityIntent,stage.action,stage.actorRole,stage.authorization,observations);
    this.checkStageValue(id,stage.key,observations);
    if(approval)this.event('existing_credits_approved',id,approval);
    return this.state(id);
  });}
  private replacement(f:ReturnType<FormalReviews['fixed']>){return f.events.findLast(e=>e.kind==='formal_review_dual_replaced')?.data;}
  private executionRound(f:ReturnType<FormalReviews['fixed']>){return (this.replacement(f)?.round??f.request.round) as number;}
  private workSha256(f:ReturnType<FormalReviews['fixed']>){return (this.replacement(f)?.workSha256??f.request.workSha256) as string;}
  private ancestorsStopped(request:Row){
    const seen=new Set<string>();let parent=request.previousOperation;
    while(parent!=null){
      if(typeof parent!=='string'||seen.has(parent)||seen.size>=32)throw new Error('formal_original_parent_chain_invalid');seen.add(parent);
      // A normal parent has already completed. Inherit only its stop, without
      // requiring its old running claim or changing any original request.
      const original=this.fixed(parent);if(original.events.some(e=>e.kind==='formal_review_stopped'))return true;parent=original.request.previousOperation;
    }
    return false;
  }
  private operation(id:string):Row{const o=this.db.prepare('SELECT * FROM operations WHERE id=?').get(id) as Row|undefined;if(!o)throw new Error('formal_original_operation_required');const result=JSON.parse(o.result??'null'),value=result?.formalReview;if(value){const {recordSha256,...record}=value;if(this.bytes(recordSha256).toString()!==canonical(record))throw new Error('formal_original_operation_changed');}return {...o,result};}
  private recordedRequirements(request:Row,scope:Row){
    const {issue,adoptedScope}=request.material??{};
    if(!exactKeys(issue,['number','body','url'])||!Number.isSafeInteger(issue.number)||issue.number<1||typeof issue.body!=='string'||!issue.body.trim()||issue.url!==`https://github.com/${request.candidate.repository}/issues/${issue.number}`||!exactKeys(adoptedScope,['adoption','proposal','source'])||!isAuthorityDigest(adoptedScope.adoption)||hash(canonical({issue,adoptedScope}))!==request.candidate.requirementsSha256)throw new Error('formal_requirements_binding_invalid');
    const recorded=this.authority.inspectRecordedDecision(adoptedScope.adoption),proposal=recorded.proposal;
    if(proposal.kind!=='adopt_scope'||proposal.scopeId!==scope.id||proposal.scopeVersion!==scope.version||canonical({adoption:recorded.proposalSha256,proposal,source:recorded.source.sourceUrl})!==canonical(adoptedScope))throw new Error('formal_requirements_binding_invalid');
    return recorded.proposalSha256;
  }
  private requirements(request:Row,scope:Row,item:string,observations?:OwnerObservation[]){
    const adoption=this.recordedRequirements(request,scope);
    if(this.authority.forScope(scope.id,{item,target:request.candidate.target}).currentAdoption!==adoption)throw new Error('formal_candidate_or_requirements_changed');
    // A source refresh must be consumed even when the last stage has returned
    // and its resources are settled. This checks requirements, not a new action.
    if(observations)this.authority.adoptionBaseline(adoption,observations);
  }
  private update(id:string,value:Row,terminal=false){const op=this.operation(id),{recordSha256:_previous,...record}=value,data={...record,recordSha256:this.blob(record)};this.event('operation_admitted',id,{recordSha256:data.recordSha256,status:terminal?'complete':'running'});this.db.prepare('UPDATE operations SET status=?,result=?,finished_at=? WHERE id=?').run(terminal?'complete':'running',canonical({...op.result,formalReview:data}),terminal?now():null,id);if(terminal)this.db.prepare('DELETE FROM claims WHERE operation=? AND generation=?').run(id,op.generation);}
  private endedReadOnlyReview(old:Row){
    if(!old.request.workflowReview)return false;
    const sent=(old.stages as ReturnType<FormalReviews['stage']>[]).filter(s=>s.dispatched);
    const missing=sent.filter(s=>!s.returned).map(s=>s.stage.key);
    const repaired=old.stages.some((s:Row)=>s.dispatched&&s.stage.role==='fix');
    if(repaired&&old.terminal.result.report?.decision!=='no_change')return false;
    try{
      const root=old.request.directory,round=old.executionRound;
      const project=join(root,round===old.request.round?'project':'project-round-'+round);
      if(lstatSync(join(project,'workspace','.git','tongxu-writer.json'),{throwIfNoEntry:false}))return false;
      if(old.captureGap){
        const gap=old.captureGap as FormalCaptureGap;
        if(repaired||gap.round!==round||canonical(gap)!==canonical(old.terminal.result.captureGap)||
           canonical(missing)!==canonical(gap.unretainedStage?[gap.unretainedStage]:[])||
           gap.unretainedStage&&(old.holdsTarget||!old.resourcesSettled||old.terminal.result.status!=='needs_evidence'))return false;
        for(const role of ['reviewer','verifier_impact'] as const){
          const lane=gap.lanes.find(l=>l.role===role);
          const inputs=sent.filter(s=>s.stage.role!=='test'&&s.stage.key.startsWith('round-'+round+'/')&&
            (s.stage.role==='verifier_impact'?'verifier_impact':'reviewer')===role).map(s=>s.stage.inputSha256);
          if(canonical(lane?.inputs??[])!==canonical(inputs))return false;
        }
        verifyCaptureGap(root,old.captureGap);
        return true;
      }
      if(missing.length)return false;
      for(const lane of ['correctness','impact']){
        const prefix='round-'+round+'/',stages=old.stages.filter((s:Row)=>s.dispatched&&s.stage.role!=='test'&&s.stage.key.startsWith(prefix)&&
          (s.stage.role==='verifier_impact')===(lane==='impact'));
        const first=stages[0],last=stages.at(-1);
        if(first?.stage.key!==prefix+lane+'-initial')return false;
        const directory=join(root,'round-'+round+'-'+lane+'-initial'),codex=lane==='correctness'||old.request.peerMode;
        if(first.stage.directory!==directory)return false;
        const names=['stdin.ndjson','stdout.ndjson','stderr.txt','exit.json','capture-status.json','process.json'];
        if(existsSync(join(directory,'native-tool-transports.json')))names.push('native-tool-transports.json');
        const files=readCaptureGapOriginals(directory,names,undefined,lane==='impact'&&formalPeerIsAgy(old.request));
        const read=(name:string)=>{
          const bytes=readFileSync(join(directory,name));
          if(hash(bytes)!==files[name]!.sha256)throw new Error('formal_original_capture_changed');
          return bytes;
        };
        const stdin=read('stdin.ndjson'),stdout=read('stdout.ndjson'),process=read('process.json');
        if(lane==='impact'&&old.request.nativePeerWorkspace&&!ownedProcessGroupEnded(JSON.parse(process.toString()).pid))return false;
        if(lane==='correctness'&&old.request.nativePrimaryWorkspace&&!ownedProcessGroupEnded(JSON.parse(process.toString()).pid))return false;
        const sent=stdin.toString().trim().split('\n').map(line=>JSON.parse(line))
          .filter(row=>row.method===(codex?'turn/start':'session/prompt'))
          .map(row=>hash(codex?row.params.input[0].text:row.params.prompt[0].text));
        if(canonical(sent)!==canonical(stages.map((s:Row)=>s.stage.inputSha256)))return false;
        if(repaired&&lane==='correctness'){
          // A model's no-change report is insufficient. Its complete recorded
          // tool transcript must contain no source mutation calls.
          const ref=last.returned.proof.originals['reconciled-tools.json'];
          const tools=JSON.parse(this.bytes(ref.sha256).toString());
          if(!Array.isArray(tools)||tools.some(pair=>!['tongxu_read_file','tongxu_run_tests'].includes(pair.request?.params?.tool)))return false;
        }
        for(const s of stages){
          if(s.returned.proof.native.sessionId!==last.returned.proof.native.sessionId)return false;
          for(const [name,bytes] of [['stdin.ndjson',stdin],['stdout.ndjson',stdout],['process.json',process]] as const){
            const ref=s.returned.proof.originals[name];
            if(!ref||ref.bytes>bytes.length||hash(bytes.subarray(0,ref.bytes))!==ref.sha256)return false;
          }
        }
      }
      return true;
    }catch{return false;}
  }
  private endedSingleReviewer(old:Row){
    const key='round-'+old.executionRound+'/review',stages=old.stages.filter((s:Row)=>s.dispatched);
    const original=stages[0];
    if(stages.length!==1||original?.stage.key!==key||original.stage.role!=='reviewer'||
       original.returned?.result.verdict!=='PASS'||old.terminal.result.reviewKey!==key)return false;
    try{
      const root=old.request.directory,directory=join(root,key.replace('/','-'));
      if(original.stage.directory!==directory||lstatSync(join(root,'project','workspace','.git','tongxu-writer.json'),{throwIfNoEntry:false}))return false;
      const names=['stdin.ndjson','stdout.ndjson','stderr.txt','exit.json','capture-status.json','process.json'];
      if(existsSync(join(directory,'native-tool-transports.json')))names.push('native-tool-transports.json');
      const files=readCaptureGapOriginals(directory,names);
      for(const name of ['stdin.ndjson','stdout.ndjson','process.json']){
        const ref=original.returned.proof.originals[name],bytes=readFileSync(join(directory,name));
        if(!ref||hash(bytes)!==files[name]!.sha256||ref.bytes>bytes.length||hash(bytes.subarray(0,ref.bytes))!==ref.sha256)return false;
        if(name==='stdin.ndjson'){
          const turns=bytes.toString().trim().split('\n').map(line=>JSON.parse(line)).filter(row=>row.method==='turn/start');
          if(turns.length!==1||hash(turns[0].params.input[0].text)!==original.stage.inputSha256)return false;
        }
      }
      return true;
    }catch{return false;}
  }
  private compatibleEndedPass(old:Row,request:Row,previous:Row,currentWorkChecked:boolean){
    const original=old.request,result=old.terminal?.result,record=JSON.parse(previous.result??'null')?.formalReview;
    const stored=this.fixed(old.operation).events.findLast(e=>e.kind==='formal_review_terminal')?.data.result;
    const oldBinding=original.projectCombination??old.recoveredProjectCombination??null;
    const binding=request.projectCombination as FormalCombinationBinding|undefined;
    const sameWork=canonical(original.projectWork??null)===canonical(request.projectWork??null);
    const sameTest=canonical(original.projectWorkTest??null)===canonical(request.projectWorkTest??null);
    const criteria=binding?.criteria??binding?.source.criteria;
    // A legacy single seat could retain the exact work criteria while
    // omitting its work identity and an already identical test reference.
    const recheckedWork=!original.workflowReview&&currentWorkChecked&&!!oldBinding&&!!binding&&!!criteria&&
      binding.workId===request.projectWork?.id&&(sameWork||original.projectWork==null)&&
      request.projectWorkTest?.testPlanSha256===criteria.testPlanSha256&&
      (sameTest||original.projectWorkTest==null&&original.project.testPlanSha256===criteria.testPlanSha256);
    if(!request.workflowReview||old.stopped||old.holdsTarget||!old.resourcesSettled||old.captureGap||
       record?.phase!=='pass'||record.controllerReturned!==true||stored?.status!=='pass'||record.resultSha256!==hash(canonical(stored))||
       lstatSync(join(original.directory,'revoked.json'),{throwIfNoEntry:false})||
       !sameFormalCandidate(original.candidate,request.candidate)||original.material.sha256!==request.material.sha256||
       original.executionKind!==request.executionKind||original.previousOperation!==request.previousOperation||
       canonical(oldBinding)!==canonical(binding??null)||!(sameWork&&sameTest||recheckedWork)||
       original.project.testPlanSha256!==request.project.testPlanSha256||
       old.stages.some((s:Row)=>s.dispatched&&(!s.returned||s.stage.role==='fix'||s.stage.role==='test')))return null;
    if(!original.workflowReview&&result?.status==='pass'&&this.endedSingleReviewer(old))return 'single_seat_to_dual';
    if(original.workflowReview&&
       !changedFormalPeer(original,request)&&original.peerMode===request.peerMode&&
       original.workflowReview.correctness.revision===request.workflowReview.correctness.revision&&
       original.workflowReview.correctness.packageSha256===request.workflowReview.correctness.packageSha256&&
       this.endedReadOnlyReview(old)){
      if(result?.status==='pass')return 'same_seat_explicit_pass';
      if(result?.reason==='formal_dual_terminal_capture_missing'&&stored.originalClosure===undefined||
         result?.reason==='formal_dual_blocking_findings_unresolved')return 'same_seat_missing_seal';
    }
    return null;
  }
  private bindChangedReviewInputs(item:string,packetId:number,request:Row,explicit:boolean,currentWorkChecked:boolean,checkHistoricalTest?: (old:Row)=>boolean){
    const binding=request.projectCombination as FormalCombinationBinding|undefined;
    const criteria=binding?.criteria??binding?.source.criteria;
    if(request.candidateMaterialOnly)return;
    if(criteria){
      const needsWorkTest=needsFormalWorkTest(criteria,request.project.testPlanSha256);
      if(needsWorkTest&&request.projectWorkTest?.testPlanSha256!==criteria.testPlanSha256||
         request.projectWorkTest&&request.projectWorkTest.testPlanSha256!==criteria.testPlanSha256||
         canonical(criteria)!==canonical(request.material.sourceEvidence?.projectWorkCriteria??request.material.sourceEvidence?.combinationCriteria))
        throw new Error('formal_requirements_binding_invalid');
    }
    const previous=this.db.prepare('SELECT id,status,result,target FROM operations WHERE packet=?').get(packetId) as Row|undefined;
    if(!previous||previous.status!=='complete'||!JSON.parse(previous.result??'null')?.formalReview){
      if(request.historicalWorkTestSource)throw new Error('formal_original_operation_active_or_unknown');
      return;
    }
    const old=this.state(previous.id),prior=old.request.projectCombination,result=old.terminal?.result;
    const seatChanged=explicit&&changedFormalPeer(old.request,request)&&
      !old.stopped&&!lstatSync(join(old.request.directory,'revoked.json'),{throwIfNoEntry:false});
    const closed=result?.status==='closed_unstarted'&&result.knownUnsent===true;
    const ended=result?.status==='pass'&&old.resourcesSettled||closed;
    const changedCriteria=criteria&&canonical(prior?.criteria??prior?.source.criteria??null)!==canonical(criteria);
    const oldBinding=prior??old.recoveredProjectCombination,oldCriteria=oldBinding?.criteria??oldBinding?.source.criteria;
    const historical=explicit&&request.historicalWorkRevalidation===true&&result?.status==='pass'&&old.resourcesSettled&&
      old.request.previousOperation===request.previousOperation&&!old.request.historicalWorkRevalidation&&!old.stopped&&
      mayRevalidatePublishedWorkTest(old.request,oldCriteria,old.request.projectWorkVerification);
    const missingClosedPlan=closed&&result.reason==='formal_project_work_test_binding_missing'&&request.projectWorkTest&&
      canonical(oldCriteria)===canonical(criteria);
    if(old.request.entry!==request.entry||old.request.candidateMaterialOnly||
       this.db.prepare('SELECT 1 FROM claims WHERE target=?').get(previous.target))return;
    const hasTest=old.request.historicalWorkTestSource||old.stages.some((s:Row)=>s.stage.role==='test');
    const testSource=old.request.historicalWorkTestSource??old.operation;
    const settledSeat=seatChanged&&(!hasTest||request.historicalWorkTestSource===testSource&&checkHistoricalTest?.(old))&&
      (!hasTest&&ended||['pass','needs_evidence'].includes(result?.status)&&old.resourcesSettled&&this.endedReadOnlyReview(old));
    const closedFix=explicit&&!old.stopped&&old.resourcesSettled&&result?.status==='fix_validation_failed'&&
      !!old.fixWorkspaceReleased&&sameFormalCandidate(old.request.candidate,request.candidate);
    const compatibility=explicit&&!hasTest&&this.compatibleEndedPass(old,request,previous,currentWorkChecked);
    const settledPeerQuota=explicit&&!hasTest&&!old.stopped&&!old.holdsTarget&&old.resourcesSettled&&
      !lstatSync(join(old.request.directory,'revoked.json'),{throwIfNoEntry:false})&&old.request.executionKind===request.executionKind&&
      result?.status==='needs_evidence'&&old.captureGap?.reason==='native_provider_subscription_quota_exhausted'&&
      !!request.workflowReview&&sameFormalCandidate(old.request.candidate,request.candidate)&&
      old.request.material.sha256===request.material.sha256&&
      canonical(oldBinding??null)===canonical(binding??null)&&
      canonical(old.request.projectWork??null)===canonical(request.projectWork??null)&&
      canonical(old.request.projectWorkTest??null)===canonical(request.projectWorkTest??null);
    if(settledPeerQuota)verifyCaptureGap(old.request.directory,old.captureGap!);
    const changedIntegration=explicit&&binding?.integration&&canonical(oldBinding?.integration)!==canonical(binding.integration);
    if(request.historicalWorkTestSource&&!settledSeat||
       !settledSeat&&!compatibility&&!settledPeerQuota&&(old.stages.some((s:Row)=>s.dispatched&&!s.returned)||!(ended&&(changedCriteria||changedIntegration)||missingClosedPlan||historical||closedFix)))return;
    const packet=this.db.prepare('SELECT * FROM packets WHERE id=? AND item=?').get(packetId,item) as Row;
    const summary=JSON.parse(packet.summary),criteriaSha256=criteria?hash(canonical(criteria)):null;
    // Preserve the source packet and its W1/W2 bytes. The new formal request
    // carries the changed requirement, so the original operation stays intact.
    const mode=settledSeat?{formalPeerSelection:formalPeerChoice(request)}:historical||missingClosedPlan?{formalProjectWorkTest:criteriaSha256}:
      closedFix?{closedFailedFix:old.operation}:compatibility?{reviewCompatibility:compatibility,originalReview:old.operation}:
      settledPeerQuota?{closedPeerProviderFailure:old.operation}:
      changedIntegration?{formalIntegration:binding!.integration!.evidenceSha256}:{};
    const fingerprint=hash(canonical({previous:packet.fingerprint,formalProjectCriteria:criteriaSha256,...mode}));
    const next=Number(this.db.prepare(`INSERT INTO packets(item,fingerprint,manifest_hash,report_hash,context_hash,summary,created_at)
      VALUES(?,?,?,?,?,?,?)`).run(item,fingerprint,packet.manifest_hash,packet.report_hash,packet.context_hash,
      JSON.stringify({...summary,baseFingerprint:summary.baseFingerprint??packet.fingerprint}),now()).lastInsertRowid);
    this.db.prepare('UPDATE items SET current_packet=? WHERE id=? AND current_packet=?').run(next,item,packetId);
    this.event('project_criteria_packet',previous.id,{item,previousPacket:packetId,packet:next,criteriaSha256,...mode});
    this.rebindSources(item);
  }
  register(id:string,item:string,request:Row,expectedPacket?:number,explicit=false,checkHistoricalTest?: (old:Row)=>boolean,assertWork?:()=>void){return this.transaction(()=>{
    this.mode();if(!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(id)||request.kind!=='tongxu-formal-pr-review'||request.item!==item||!isAuthorityDigest(request.workSha256))throw new Error('formal_request_invalid');
    const agy=formalPeerIsAgy(request);
    const header=request.agyResponseHeader===true||request.agyResponseHeader===2;
    if(request.agyLocalEvidence!==undefined&&(request.agyLocalEvidence!==true||!agy||!header))
      throw new Error('formal_peer_selection_invalid');
    if(request.agyResponseHeader!==undefined&&(!header||!agy))
      throw new Error('formal_peer_selection_invalid');
    if(agy&&(!request.nativePeerWorkspace||!request.workflowReview||selectFormalPeerMode(request.aiSelections.verifier_impact)!==undefined))
      throw new Error('formal_peer_selection_invalid');
    if(request.nativePeerWorkspace!==undefined&&(request.nativePeerWorkspace!==true||!request.workflowReview||
       (request.peerMode?!request.nativePrimaryWorkspace||request.aiSelections?.verifier_impact?.tool!=='codex':!agy&&request.aiSelections?.verifier_impact?.tool!=='kimi')))
      throw new Error('formal_peer_selection_invalid');
    if(request.nativePrimaryWorkspace!==undefined&&(!request.nativePrimaryWorkspace||!request.workflowReview||request.project?.materialView||
       request.project?.nativeWorkingTree!==true||!exactKeys(request.nativePrimaryWorkspace,request.nativePrimaryWorkspace.restriction===undefined?[]:['restriction'])||
       request.nativePrimaryWorkspace.restriction!==undefined&&!['read-only','workspace-write'].includes(request.nativePrimaryWorkspace.restriction)))
      throw new Error('formal_primary_native_workspace_required');
    if(request.nativePrimaryLocalEvidence!==undefined&&(![true,'batched'].includes(request.nativePrimaryLocalEvidence)||
       !request.nativePrimaryWorkspace||!request.material?.reviewPages))
      throw new Error('formal_primary_native_workspace_required');
    if(request.carryAgreedGaps!==undefined&&(!request.focusedVerification||request.carryAgreedGaps!==true))throw Error('formal_request_invalid');
    for(const flag of [request.focusedVerification,request.stagedAcceptance])
      if(flag!==undefined&&(flag!==true||!request.workflowReview))throw new Error('formal_request_invalid');
    if(request.verifyReviewCoverage!==undefined&&
       (request.verifyReviewCoverage!==true||request.nativePrimaryLocalEvidence!=='batched'))
      throw new Error('formal_request_invalid');
    if(request.peerMode||agy){
      if(request.peerMode)formalPeerSummary(request);
      const systems=request.effectiveSystems;
      if(!exactKeys(systems,['correctness','peer'])||typeof systems.correctness!=='string'||!systems.correctness||
         typeof systems.peer!=='string'||!systems.peer||systems.correctness===systems.peer||
         systems.correctness!==formalSeatPrompt(request.workflowReview.correctness.system,request.peerMode,agy)||
         systems.peer!==formalSeatPrompt(request.workflowReview.impact.system,request.peerMode,agy))throw new Error('formal_peer_prompt_not_distinct');
    }else if(request.effectiveSystems!==undefined)throw new Error('formal_peer_selection_invalid');
    const old=this.db.prepare("SELECT object FROM events WHERE kind='formal_review_registered' AND json_extract(data,'$.value.id')=?").get(id) as Row|undefined;
    if(old){const f=this.fixed(old.object);if(f.registration.requestSha256!==hash(canonical(request))||f.registration.item!==item)throw new Error('formal_request_id_is_fixed');return this.state(old.object);}
    if(this.ancestorsStopped(request))throw new Error('formal_stopped');
    const source=this.source(item);if(source.candidate.kind==='development-task'||!source.current||source.prerequisites.length)throw new Error('formal_current_pr_candidate_required');
    if(expectedPacket!==undefined&&source.packet!==expectedPacket)throw new Error('formal_current_candidate_material_not_imported');
    validateFormalCandidate(request.candidate);if(source.candidate.H!==request.candidate.H||source.candidate.B!==request.candidate.B||source.candidate.targetRef!==request.candidate.target||source.candidate.repository.toLowerCase()!==request.candidate.repository.toLowerCase()||source.candidate.pr!==request.candidate.pr)throw new Error('formal_initial_candidate_changed');
    assertIntegrationMaterial(request,source);
    assertWork?.();
    if(request.historicalWorkRevalidation!==undefined){
      const old=this.state(request.previousOperation),binding=request.projectCombination,oldBinding=old.request.projectCombination??old.recoveredProjectCombination;
      if(request.historicalWorkRevalidation!==true||!explicit||request.candidateMaterialOnly||!request.workflowReview||!request.projectWorkTest||
         !binding||canonical(binding)!==canonical(oldBinding)||
         !mayRevalidatePublishedWorkTest(old.request,binding.criteria??binding.source.criteria,old.terminal?.result.fix?.reviewFixRecord?.projectWorkVerification)||
         old.stopped||old.terminal?.result.status!=='awaiting_publication'||old.terminal.result.fix.H1!==request.candidate.H||
         old.request.candidate.B!==request.candidate.B||old.request.candidate.target!==request.candidate.target||
         old.request.project.testPlanSha256!==request.project.testPlanSha256)
        throw new Error('formal_historical_work_test_binding_invalid');
    }
    if(request.historicalWorkTestSource!==undefined&&(!request.historicalWorkRevalidation||!request.projectWorkVerification||
       typeof request.historicalWorkTestSource!=='string'||!checkHistoricalTest))
      throw new Error('formal_historical_work_test_binding_invalid');
    if(request.candidateReplacement){
      const replacement=request.candidateReplacement,closed=this.state(replacement.operation);
      const packet=this.db.prepare('SELECT manifest_hash FROM packets WHERE id=? AND item=?').get(source.packet,item) as Row|undefined;
      const binding={previous:request.previousOperation,candidate:request.candidate,snapshotSha256:packet?.manifest_hash,
        planSha256:request.project.testPlanSha256,scope:source.context.scope};
      if(!request.candidateMaterialOnly||closed.terminal?.result.status!=='closed_unstarted'||
         closed.terminal.result.superseded||closed.terminal.result.stale?.materialPacket!==closed.packet||closed.item!==item||source.packet===closed.packet||
         closed.request.previousOperation!==request.previousOperation||!sameFormalCandidate(closed.request.candidate,request.candidate)||
         replacement.packet!==source.packet||!packet||hash(canonical(binding))!==request.workSha256)
        throw new Error('formal_original_next_verifier_binding_required');
      this.candidateCancellation(closed.operation,false);
    }
    this.requirements(request,source.context.scope,item);
    this.bindChangedReviewInputs(item,source.packet,request,explicit,!!assertWork,checkHistoricalTest);
    const begun=this.begin(item,'formal-review:'+id);if(!begun.operation)throw new Error(begun.blocked?.[0]??'formal_original_operation_unavailable');if(!begun.duplicate)this.evaluate(begun.operation);const op=this.operation(begun.operation);
    {if(op.status!=='complete'||op.result?.formalReview||this.db.prepare('SELECT 1 FROM claims WHERE target=?').get(op.target))throw new Error('formal_original_operation_active_or_unknown');const generation=op.generation+1;this.db.prepare('UPDATE operations SET generation=? WHERE id=?').run(generation,op.id);this.db.prepare('INSERT INTO claims VALUES(?,?,?)').run(op.target,op.id,generation);}
    this.event('registered',op.id,{id,item,entry:request.entry,packet:op.packet,scope:source.context.scope,requestSha256:this.blob(request),
      workTarget:request.projectWork?.target??null});this.update(op.id,{id,item,candidate:request.candidate,requestSha256:hash(canonical(request)),phase:'prepared',controllerReturned:false});return this.state(op.id);
  });}
  progressHistory(id:string,phase:string){return this.fixed(id).events.filter(e=>e.kind==='formal_review_progress'&&e.data.phase===phase).map(e=>e.data.detail);}
  retainEvidence(id:string,blobs:Map<string,Buffer>){return this.transaction(()=>{this.fixed(id);return this.keepEvidence(blobs);});}
  private keepEvidence(blobs:Map<string,Buffer>){const refs=[];for(const [sha,bytes] of blobs){if(hash(bytes)!==sha)throw new Error('formal_original_evidence_changed');this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(sha,bytes);this.bytes(sha);refs.push({sha256:sha,bytes:bytes.length});}return this.blob(refs);}
  private entryRegistrations(entry:string,includeCandidateMaterial=false){
    // Older registrations keep the entry only in the original request blob.
    const rows=this.db.prepare(`SELECT e.object,e.data FROM events e
      LEFT JOIN blobs b ON b.hash=json_extract(e.data,'$.value.requestSha256')
      WHERE e.kind='formal_review_registered' AND COALESCE(json_extract(e.data,'$.value.entry'),
        CASE WHEN json_valid(CAST(b.bytes AS TEXT)) THEN json_extract(CAST(b.bytes AS TEXT),'$.entry') END) IN (?,?)
      ORDER BY e.id LIMIT 513`).all(entry,includeCandidateMaterial?entry+':candidate-material':entry) as Row[];
    if(rows.length>512)throw new Error('formal_history_bound');
    return rows;
  }
  forEntry(entry:string,includeCandidateMaterial=false){
    const rows=this.entryRegistrations(entry,includeCandidateMaterial);
    return rows.map(e=>{
      const state=this.state(e.object);
      if(state.request.entry!==entry&&!(includeCandidateMaterial&&state.request.entry===entry+':candidate-material'))
        throw new Error('formal_history_changed');
      return state;
    });
  }
  latestEntryOperation(entry:string){return this.entryRegistrations(entry).at(-1)?.object??null;}
  forWorkTarget(entry:string,target:SupplementTarget){
    const key=canonical(target);
    const registered=this.entryRegistrations(entry).map(({object,data})=>{
      const record=JSON.parse(data),ref=record.value;
      // The append-only event carries the routing projection itself. Only
      // selected histories require the separate original blob to be intact.
      if(hash(canonical(ref))!==record.sha256)throw new Error('formal_history_changed');
      const request=()=>JSON.parse(this.bytes(ref.requestSha256).toString());
      return {object,request,matched:canonical(Object.hasOwn(ref,'workTarget')?ref.workTarget:request().projectWork?.target)===key};
    });
    const chosen=new Set(registered.filter(row=>row.matched).map(row=>row.object));
    if(!chosen.size)return [];
    // Publication evidence can depend on a predecessor. Also keep possible
    // writers from the same catalog entry fenced while reading a handoff.
    for(const id of chosen){
      const row=registered.find(r=>r.object===id),parent=row?.request().previousOperation;
      if(parent)chosen.add(parent);
    }
    return registered.filter(row=>{
      if(chosen.has(row.object))return true;
      const operation=this.db.prepare(`SELECT status,json_extract(result,'$.formalReview.phase') AS phase FROM operations WHERE id=?`).get(row.object) as Row|undefined;
      return operation?.status!=='complete'||!operation.phase||operation.phase==='awaiting_publication';
    }).map(row=>{
      const state=this.state(row.object);
      if(state.request.entry!==entry||row.matched&&canonical(state.request.projectWork?.target)!==key)throw new Error('formal_history_changed');
      return state;
    });
  }
  requests(item:string){return (this.db.prepare("SELECT object FROM events WHERE kind='formal_review_registered' AND json_extract(data,'$.value.item')=? ORDER BY id").all(item) as Row[]).map(e=>this.state(e.object));}
  currentSource(item:string){return this.source(item);}
  reviewMaterialStatus(id:string):FormalReviewMaterialStatus{
    const {registration,request}=this.fixed(id);
    try{
      const {item,scope}=registration;
      const adoption=this.recordedRequirements(request,scope);
      if(this.authority.forScope(scope.id,{item,target:request.candidate.target}).currentAdoption!==adoption)return 'historical';
      return materialStatus(registration,this.source(item));
    }
    catch{return 'unknown';}
  }
  private deliveryRegistration(candidate:Pick<Candidate,'repository'|'pr'>,scopeId:string|null,onlyDual=false){
    return this.db.prepare(`SELECT e.object FROM events e
      JOIN items i ON i.id=json_extract(e.data,'$.value.item')
      LEFT JOIN blobs b ON b.hash=json_extract(e.data,'$.value.requestSha256')
      WHERE e.kind='formal_review_registered' AND lower(json_extract(i.candidate,'$.repository'))=?
        AND json_extract(i.candidate,'$.pr')=? AND (? IS NULL OR json_extract(i.context,'$.scope.id')=?)
        AND COALESCE(json_extract(CAST(b.bytes AS TEXT),'$.candidateMaterialOnly'),0)<>1
        ${onlyDual?"AND (b.hash IS NULL OR json_type(CAST(b.bytes AS TEXT),'$.workflowReview')='object')":''}
      ORDER BY e.id DESC LIMIT 1`).get(candidate.repository.toLowerCase(),candidate.pr,scopeId,scopeId) as {object:string}|undefined;
  }
  hasDualDeliveryReview(candidate:Pick<Candidate,'repository'|'pr'>){return !!this.deliveryRegistration(candidate,null,true);}
  receiverWorkflow(item:string,packet:number){
    const source=this.source(item);
    if(source.packet!==packet)throw new Error('reception_material_changed_refresh_required');
    const latest=this.deliveryRegistration(source.candidate,source.context.scope.id);
    if(!latest)return undefined;
    const {request,registration}=this.fixed(latest.object),workflow=request.workflowReview?.correctness;
    if(registration.item===item&&workflow)
      return {workflowRevision:workflow.revision as string,workflowPackageSha256:workflow.packageSha256 as string};
    return undefined;
  }
  deliveryReview(source:Row,packet:number,executionKind:string,otherMembers:Candidate[]):FormalDeliveryReview|null{
    const {item,candidate,context}=source,scope=context.scope;
    const newest=this.deliveryRegistration(candidate,scope.id);
    const original=newest&&this.fixed(newest.object);
    const workflow=original?.request.workflowReview?.correctness;
    const requiresDual=workflow||this.deliveryRegistration(candidate,null,true)||
      otherMembers.some(member=>this.deliveryRegistration(member,null,true));
    if(!requiresDual)return null;
    const blocked=()=>new Error('formal_delivery_review_required');
    // An individual PR report does not bind a synthetic multi-PR subject.
    if(!newest||!original||!workflow||source.packet!==packet||materialStatus(original.registration,source)!=='current')throw blocked();
    const {request}=original;
    let review;
    try{review=this.state(newest.object);}
    catch(error){
      if(error instanceof Error&&['formal_original_missing_or_changed','formal_original_capture_changed','formal_original_evidence_changed'].includes(error.message))
        throw new Error('formal_delivery_reports_unavailable',{cause:error});
      throw error;
    }
    const result=review.terminal?.result;
    if(result?.reason==='formal_dual_terminal_capture_missing'&&!review.stopped)
      throw new Error('formal_delivery_reports_unavailable');
    assertIntegrationMaterial(request,source);
    const recorded=this.operation(newest.object).result.formalReview;
    if(review.stopped||review.holdsTarget||!review.resourcesSettled||result?.status!=='pass'||
       recorded?.phase!=='pass'||recorded.controllerReturned!==true||recorded.requestSha256!==original.registration.requestSha256||
       recorded.resultSha256!==hash(canonical(result))||
       request.peerMode||result.formalPeer||workflow.executionContract!=='coding-loop-v2'||
       request.executionKind!==executionKind||executionKind!=='fixture'&&request.project.demonstrationFixture||
       !sameFormalCandidate(result.candidate,request.candidate)||!sameFormalCandidate(request.material.candidate,request.candidate)||
       request.candidate.H!==candidate.H||request.candidate.B!==candidate.B||
       request.candidate.target!==candidate.targetRef||request.candidate.pr!==candidate.pr||
       request.candidate.repository.toLowerCase()!==candidate.repository.toLowerCase())throw blocked();
    const stages=review.stages as Array<ReturnType<FormalReviews['stage']>>;
    const primary=stages.find(stage=>stage.stage.key===result.reviewKey);
    const peer=stages.find(stage=>stage.stage.key===result.peerReviewKey);
    if(primary?.returned?.proof.native.company!=='OpenAI'||!peer?.returned||!formalPeerNative(request,peer?.returned?.proof.native) ||
       primary.stage.materialSha256!==request.material.sha256||peer.stage.materialSha256!==request.material.sha256)throw blocked();
    const adoption=this.recordedRequirements(request,scope);
    if(this.authority.forScope(scope.id,{item,target:candidate.targetRef}).currentAdoption!==adoption)throw blocked();
    // Pass only the two public, applicable report values. The underlying
    // captures, native session records and stage directories stay in the original queue.
    let reports:FormalDeliveryReports;
    try{
      const {H}=request.candidate,materialSha256=request.material.sha256;
      const reviews=(['OpenAI',formalPeerCompany(request)] as const).map(company=>{
        const stage=company==='OpenAI'?primary:peer;
        const own=company==='OpenAI'?stage.returned.result:stage.returned.result.report;
        const terminal=company==='OpenAI'?result.review:result.peerReview;
        const report=validateFormalReview(own,H,materialSha256),reportSha256=hash(canonical(report));
        if(!sameFormalCandidate(stage.stage.candidate,request.candidate)||report.verdict!=='PASS'||
           reportSha256!==hash(canonical(terminal)))throw new Error('formal_delivery_report_binding_changed');
        return {company,stage:stage.stage.key,report,reportSha256};
      });
      const issue=request.material.issue;
      reports={candidate:validateFormalCandidate(request.candidate),tree:source.tree,issue,
        scope:{id:scope.id,version:scope.version,body:request.material.adoptedScope.proposal.body},reviews};
    }catch(error){throw new Error('formal_delivery_reports_unavailable',{cause:error});}
    const bound=request.projectCombination as FormalCombinationBinding|undefined;
    const sharedCombination=bound?.shared&&bound.integration?{H:request.candidate.H,B:request.candidate.B,target:request.candidate.target,
      tree:source.tree,testedH:bound.H,criteria:bound.criteria,adopted:request.material.sourceEvidence.projectSharedSupplement}:null;
    return {request,reports,reference:{operation:newest.object,requestSha256:original.registration.requestSha256,
      terminalSha256:hash(canonical(result)),packet,materialSha256:request.material.sha256,requirementsSha256:request.candidate.requirementsSha256,
      adoption,workflowRevision:workflow.revision,workflowPackageSha256:workflow.packageSha256,...(sharedCombination?{sharedCombination}:{})}};
  }
  assertHistoricalWorkAuthority(id:string,authorization:string){
    const {registration,request}=this.fixed(id);
    const decision=this.authority.forScope(registration.scope.id,{item:registration.item,target:request.candidate.target}).requests
      .find(row=>row.proposalSha256===authorization);
    if(request.authorization.test!==authorization||!decision?.applied||decision.revoked)
      throw new Error('formal_historical_work_test_authority_required');
  }
  candidateVerification(id:string,planBytes:Buffer){
    const {request,registration}=this.fixed(id),state=this.state(id);
    const root=request.directory,original=state.stages[0],stage=original?.stage;
    const packet=this.db.prepare('SELECT manifest_hash FROM packets WHERE id=?').get(registration.packet) as Row|undefined;
    const manifestSha256=packet?.manifest_hash,planSha256=hash(planBytes);
    const binding={previous:request.previousOperation,candidate:request.candidate,snapshotSha256:manifestSha256,planSha256,scope:registration.scope};
    if(!request.candidateMaterialOnly||!isAuthorityDigest(manifestSha256)||hash(canonical(binding))!==request.workSha256||
       state.stages.length>1||stage&&(stage.role!=='test'||stage.key!=='round-'+request.round+'/test-1'||
         !sameFormalCandidate(stage.candidate,request.candidate)||stage.inputSha256!==manifestSha256||
         stage.action.payloadSha256!==planSha256||stage.action.formalWorkSha256!==request.workSha256||
         stage.authorization!==request.authorization.test))
      throw new Error('formal_original_next_verifier_binding_required');
    const initial=request.candidateVerificationDirectory??stage?.directory??join(root,'verification');
    const recovery=this.candidateRecovery(id,root,initial,planBytes,manifestSha256,stage?.key);
    if(stage&&!recovery.directories.includes(stage.directory))throw new Error('formal_original_next_verifier_binding_required');
    return {...recovery,original,manifestSha256,planSha256};
  }
  candidateRecovery(id:string,root:string,initial:string,planBytes:Buffer,manifestSha256:string,stage?:string){
    const registered=this.fixed(id).request.candidateMaterialOnly===true;
    const prefix=registered?'candidate_validation':'candidate_preparation';
    const belongs=(event:Row)=>registered||(event.initialDirectory??join(root,'verification'))===initial;
    const attempts=this.progressHistory(id,prefix+'_attempt').filter(belongs);
    const directories=[initial],checked=new Map<string,Row>();
    let directory=initial,previousProof:ReturnType<typeof proveUnstartedCandidateVerification>|undefined,attemptProtocol:unknown;
    for(const link of this.progressHistory(id,prefix+'_not_started').filter(belongs)){
      // The old pre-registration retry could record the same link again before mkdir failed.
      const earlier=checked.get(link.directory);
      if(!registered&&earlier&&canonical(earlier)===canonical(link))continue;
      if(link.directory!==directory||registered&&link.stage!==null&&link.stage!==stage)
        throw new Error('formal_original_next_verifier_unknown');
      previousProof=proveUnstartedCandidateVerification(root,directory,planBytes,manifestSha256);
      const refs=[...previousProof.evidence].map(([sha256,bytes])=>({sha256,bytes:bytes.length}));
      if(link.nextDirectory!==previousProof.nextDirectory||directories.includes(link.nextDirectory)||
         (registered||link.originals!==undefined)&&canonical(link.originals)!==canonical([...previousProof.evidence.keys()])||
         this.bytes(link.evidenceIndexSha256).toString()!==canonical(refs))
        throw new Error('formal_original_next_verifier_unknown');
      for(const ref of refs)this.bytes(ref.sha256);
      checked.set(directory,link);
      directory=link.nextDirectory;directories.push(directory);
      attemptProtocol=link.attemptProtocol;
    }
    const attempted=attempts.some(attempt=>attempt.directory===directory);
    // Older links lack a durable boundary between logging the link and preparing its directory.
    const pendingPreparation=attemptProtocol===1&&!attempted&&!existsSync(directory);
    return {directory,directories,attempted,pendingPreparation,previousProof};
  }
  private candidateNoStart(id:string,planBytes:Buffer){
    const {request}=this.fixed(id),state=this.state(id),verification=this.candidateVerification(id,planBytes);
    if(!state.canCheckUnstarted||verification.original?.dispatched||this.progressHistory(id,'registered_test_intent').length)
      throw new Error('formal_closeout_original_effect_unverified');
    const proof=verification.pendingPreparation?verification.previousProof:
      proveUnstartedCandidateVerification(request.directory,verification.directory,planBytes,verification.manifestSha256);
    if(!proof)throw new Error('formal_closeout_original_effect_unverified');
    return {proof:{directory:verification.directory,preparationPending:verification.pendingPreparation,originals:[...proof.evidence.keys()]},evidence:proof.evidence};
  }
  private checkCriteriaStaleness(request:Row,stale:FormalCriteriaStaleness){
    const {originalCombination:binding,originalCriteria,currentCriteria}=stale;
    const saved=request.projectCombination as FormalCombinationBinding|null|undefined;
    const expected=saved?.criteria??saved?.source.criteria;
    if(!binding||!originalCriteria||!currentCriteria||canonical(originalCriteria)===canonical(currentCriteria)||
       !isAuthorityDigest(originalCriteria.requirements?.requirementSha256)||!isAuthorityDigest(currentCriteria.requirements?.requirementSha256)||
       !isAuthorityDigest(originalCriteria.testPlanSha256)||!isAuthorityDigest(currentCriteria.testPlanSha256)||
       (saved?canonical(saved)!==canonical(binding):request.projectWork?.id!==binding.workId)||
       expected&&canonical(expected)!==canonical(originalCriteria)||
       binding.H!==request.candidate.H||binding.source.repository!==request.candidate.repository||
       binding.source.B!==request.candidate.B||binding.source.target!==request.candidate.target||
       binding.issueBodySha256!==hash(request.material.issue.body))
      throw new Error('formal_closeout_stale_candidate_unverified');
  }
  startCandidateCloseout(id:string,parent:string,planBytes?:Buffer,stale?:Row,sourceChange?:{observation:EventSourceObservation;profile:EventProfile}){return this.transaction(()=>{
    const f=this.fixed(id),p=this.fixed(parent),op=this.operation(id),state=this.state(id);
    if(f.request.candidateMaterialOnly!==true||f.request.previousOperation!==parent||
       f.request.entry!==p.request.entry+':candidate-material'||f.request.directory!==join(p.request.directory,'next-candidate'))
      throw new Error('formal_entry_not_selected');
    if(state.terminal?.result.status==='closed_unstarted')return state;
    const original=f.events.find(e=>e.kind==='formal_review_candidate_cancelled')?.data;
    if(original){
      this.candidateCancellation(id);
    }else{
      if(sourceChange){
        stale=this.candidateMaterialStaleness(f,sourceChange.observation,sourceChange.profile)??undefined;
        if(!stale)return null;
      }
      if(!stale||!planBytes)throw new Error('formal_closeout_stale_candidate_unverified');
      if((stale.originalAdoption||stale.originalPacket)&&canonical(this.closeoutStaleness(id))!==canonical(stale))
        throw new Error('formal_closeout_stale_candidate_unverified');
      if(stale.reason==='formal_project_work_criteria_changed')this.checkCriteriaStaleness(p.request,stale as FormalCriteriaStaleness);
      const {proof,evidence}=this.candidateNoStart(id,planBytes);
      const planSha256=hash(planBytes);
      this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(planSha256,planBytes);this.bytes(planSha256);
      const evidenceIndexSha256=this.keepEvidence(evidence);
      this.event('candidate_cancelled',id,{stale,proof,evidenceIndexSha256,planSha256,generation:op.generation});
    }
    return this.state(id);
  });}
  private candidateMaterialStaleness(f:ReturnType<FormalReviews['fixed']>,observation:EventSourceObservation,profile:EventProfile){
    requireEventSource(observation,profile,f.request.candidate.pr);
    const digests=this.candidateMaterialDigests(f,observation);
    if(digests.originalMaterialSha256===digests.currentMaterialSha256)return null;
    return {reason:'formal_candidate_or_requirements_changed',...digests,
      materialPacket:f.registration.packet,captureSha256:this.keepCandidateSource(observation,profile)};
  }
  private keepCandidateSource(observation:EventSourceObservation,profile:EventProfile){
    return this.blob({...observation,profile,records:observation.records.map(({body,...row})=>({...row,bodyBase64:body.toString('base64')}))});
  }
  checkCandidateMaterial(id:string,observation:EventSourceObservation|undefined,profile:EventProfile){
    if(!observation)throw new Error('formal_candidate_no_longer_current');
    const f=this.fixed(id);
    requireEventSource(observation,profile,f.request.candidate.pr);
    const digests=this.candidateMaterialDigests(f,observation);
    if(digests.originalMaterialSha256!==digests.currentMaterialSha256)throw new Error('formal_candidate_no_longer_current');
  }
  private candidateMaterialDigests(f:ReturnType<FormalReviews['fixed']>,observation:Pick<EventSourceObservation,'result'|'knownPublished'>){
    const {repository,pr,H,B,target}=f.request.candidate,current=observation.result.candidate;
    if(!observation.result.complete||!current||current.state!=='open'||current.repository.toLowerCase()!==repository.toLowerCase()||
       current.pr!==pr||current.H!==H||current.B!==B||current.targetRef!==target)
      throw new Error('formal_closeout_stale_candidate_unverified');
    return {originalMaterialSha256:this.originalCandidateMaterial(f,observation.knownPublished),
      currentMaterialSha256:eventMaterialHash(observation.result.semantic)};
  }
  checkCandidateStartMaterial(id:string,materialSha256:string){
    if(this.originalCandidateMaterial(this.fixed(id),[])!==materialSha256)throw new Error('formal_candidate_no_longer_current');
  }
  private originalCandidateMaterial(f:ReturnType<FormalReviews['fixed']>,knownPublished:EventSourceObservation['knownPublished']){
    const {repository,pr,H,B,target}=f.request.candidate;
    const packet=this.db.prepare('SELECT manifest_hash,summary FROM packets WHERE id=? AND item=?').get(f.registration.packet,f.registration.item) as Row|undefined;
    if(!packet)throw new Error('formal_closeout_stale_candidate_unverified');
    const summary=JSON.parse(packet.summary),manifest=JSON.parse(this.bytes(packet.manifest_hash).toString()),original=manifest.candidate;
    if(summary.composition||original.repository.toLowerCase()!==repository.toLowerCase()||original.pr!==pr||
       original.H!==H||original.B!==B||original.targetRef!==target)throw new Error('formal_closeout_stale_candidate_unverified');
    const reference=summary.eventSources?.find((row:Row)=>row.pr===pr);
    let originalMaterialSha256:string|null;
    if(reference){
      const {candidate,originals}=storedEventMaterial(this.db,reference);
      if(candidate.repository.toLowerCase()!==repository.toLowerCase()||candidate.H!==H||candidate.B!==B||candidate.targetRef!==target)
        throw new Error('formal_closeout_stale_candidate_unverified');
      const bodies=(kind:string)=>originals.filter((row:Row)=>row.kind===kind).map((row:Row)=>JSON.parse(row.text));
      originalMaterialSha256=eventMaterialHash(materialProjection(bodies('pr').at(-1),bodies('comments').flat(),
        bodies('inline').flat(),bodies('reviews').flat(),knownPublished));
    }else originalMaterialSha256=packetSourceMaterial(this.db,manifest,knownPublished);
    if(!originalMaterialSha256)throw new Error('formal_closeout_stale_candidate_unverified');
    return originalMaterialSha256;
  }
  private candidateCancellation(id:string,forSettlement=true){
    const f=this.fixed(id),value=f.events.find(e=>e.kind==='formal_review_candidate_cancelled')?.data;
    if(!value)throw new Error('formal_closeout_original_effect_unverified');
    const plan=this.bytes(value.planSha256),refs=JSON.parse(this.bytes(value.evidenceIndexSha256).toString());
    for(const ref of refs)this.bytes(ref.sha256);
    if(value.stale.materialPacket!==undefined){
      const saved=JSON.parse(this.bytes(value.stale.captureSha256).toString());
      const rows=saved.records.map(({bodyBase64,...row}:Row)=>({...row,body:Buffer.from(bodyBase64,'base64')}));
      const result=interpretEventSource(saved.profile,saved.pr,rows,saved.transportGap,saved.knownPublished);
      if(saved.pr!==f.request.candidate.pr||saved.profileSha256!==hash(canonical(saved.profile))||
         value.stale.materialPacket!==f.registration.packet||canonical(result)!==canonical(saved.result))
        throw new Error('formal_closeout_stale_candidate_unverified');
      const {originalMaterialSha256,currentMaterialSha256}=this.candidateMaterialDigests(f,{result,knownPublished:saved.knownPublished});
      if(originalMaterialSha256!==value.stale.originalMaterialSha256||currentMaterialSha256!==value.stale.currentMaterialSha256||
         originalMaterialSha256===currentMaterialSha256)
        throw new Error('formal_closeout_stale_candidate_unverified');
    }
    if(value.generation!==this.operation(id).generation||
       forSettlement&&canonical(this.candidateNoStart(id,plan).proof)!==canonical(value.proof))
      throw new Error('formal_closeout_original_effect_unverified');
    return value;
  }
  finishCandidateCloseout(id:string,source?:{observation:EventSourceObservation;profile:EventProfile}){return this.transaction(()=>{
    const state=this.state(id);
    if(state.terminal?.result.status==='closed_unstarted')return state;
    const cancellation=this.candidateCancellation(id),resources=[];
    for(const r of (state.stages[0]?.stage.resources??[]) as ResourceRequest[]){
      const digest=resourceRequestHash(r),record=this.resources().preparedStatus(digest);
      if(record&&!(this.resources().unclaimedForCancellation(digest,id,r.authorityIntent,true)||
          record.outcome?.outcome.state==='cancelled'&&this.resources().settledOutcome(digest)))
        throw new Error('formal_original_resource_outcome_unknown');
      resources.push({requestSha256:digest,state:record?.state??'never_prepared',outcomeSha256:record?.outcome?.outcomeSha256??null});
    }
    let superseded:Row|undefined;
    if(source&&cancellation.stale.materialPacket===state.packet){
      const {observation,profile}=source,original=state.request.candidate;
      requireEventSource(observation,profile,original.pr);
      const current=observation.result.candidate;
      if(!observation.result.complete||!current||
         current.repository.toLowerCase()!==original.repository.toLowerCase()||current.pr!==original.pr)
        throw new Error('formal_closeout_source_binding_pending');
      if(current.H!==original.H||current.B!==original.B||current.targetRef!==original.target){
        const earlier=JSON.parse(this.bytes(cancellation.stale.captureSha256).toString());
        if(Date.parse(observation.observedAt)<=Date.parse(earlier.observedAt))
          throw new Error('formal_closeout_source_binding_pending');
        superseded={candidate:current,captureSha256:this.keepCandidateSource(observation,profile)};
      }else if(current.state!=='open')throw new Error('formal_closeout_source_binding_pending');
    }
    const result={status:'closed_unstarted',candidate:state.request.candidate,reason:cancellation.stale.reason,knownUnsent:true,
      requestSha256:state.requestSha256,...cancellation,resources,...(superseded?{superseded}:{})};
    this.event('terminal',id,{result});
    this.update(id,{...this.operation(id).result.formalReview,phase:result.status,controllerReturned:true,resultSha256:this.blob(result)},true);
    return this.state(id);
  });}
  requireCurrentHandoffReview(reviewed:Row){
    const {repository,pr,H,B,target}=reviewed.request.candidate,current=this.source(reviewed.item);
    if(reviewed.stopped||!reviewed.resourcesSettled||reviewed.terminal?.result.status!=='pass'||reviewed.request.peerMode||reviewed.terminal.result.formalPeer||
       !current.current||current.packet!==reviewed.packet||current.prerequisites.length||current.candidate.H!==H||current.candidate.B!==B||
       current.candidate.targetRef!==target||current.candidate.repository!==repository||current.candidate.pr!==pr)
      throw new Error('formal_repair_supplement_current_base_required');
    const authority=this.authority.forScope(current.context.scope.id,{item:reviewed.item,target});
    if(authority.currentAdoption!==reviewed.request.material.adoptedScope.adoption||
       authority.controls.some(control=>['implementation','investment'].includes(control.control)&&control.state==='stopped'))
      throw new Error('formal_repair_supplement_current_base_required');
  }
  publishedHandoffEffect<T>(entry:string,target:SupplementTarget,ended:EndedRepairSupplement,effect:()=>T):T{
    return this.transaction(()=>{
      const proof=ended.published as (NonNullable<EndedRepairSupplement['published']>&PublishedFormalPeerEvidence)|undefined,requests=this.forWorkTarget(entry,target);
      const repair=requests.find(state=>state.operation===ended.operation);
      const reviewed=requests.findLast(state=>state.request.previousOperation===ended.operation);
      if(!proof||!repair||!reviewed||repair.stopped||repair.executionRound!==ended.round||
         repair.terminal?.result.status!=='awaiting_publication'||repair.request.candidate.H!==proof.previousH||
         repair.terminal.result.fix.H1!==ended.H||repair.terminal.result.fix.recordSha256!==proof.fixSha256||
         !repair.request.projectWork||canonical(repair.request.projectWork.target)!==canonical(target)||
         canonical(reviewed.request.projectWork)!==canonical(repair.request.projectWork)||
         reviewed.operation!==proof.reviewOperation||reviewed.request.candidate.H!==ended.H||
         reviewed.request.candidate.requirementsSha256!==proof.requirementsSha256||reviewed.request.material.sha256!==proof.reviewMaterialSha256||
         conflictingFormalRepair(requests,repair.operation,target,true,()=>false)||
         this.sourceForReviewRecords(repair.operation).published?.captureSha256!==proof.publicationSha256)
        throw new Error('formal_repair_supplement_current_base_required');
      const evidence=publishedFormalPeerEvidence(repair.request,reviewed.request);
      if(canonical(evidence.repairPeer)!==canonical(proof.repairPeer)||canonical(evidence.reviewPeer)!==canonical(proof.reviewPeer))
        throw new Error('formal_repair_supplement_current_base_required');
      this.requireCurrentHandoffReview(reviewed);
      return effect();
    });
  }
  private closedReviewEvidence(result:Row,stages:Row[],request:Row){
    try{
      const closure=result.originalClosure;
      const peerKey=formalPeerClosureKey(request);
      if(!exactKeys(closure,['openai',peerKey]))return false;
      for(const [seat,key] of [['openai',result.reviewKey],[peerKey,result.peerReviewKey]] as const){
        const lane=closure[seat],stage=stages.find(item=>item.stage.key===key)?.returned;
        const streams=['stdin.ndjson','stdout.ndjson','stderr.txt'];
        if(!stage||!exactKeys(lane,['sessionId','files'])||lane.sessionId!==stage.proof.native.sessionId||
           !exactKeys(lane.files,[...streams,'exit.json','capture-status.json',...(seat==='moonshot'||seat==='google'?['prompt-boundaries.ndjson']:[])]))return false;
        for(const digest of Object.values(lane.files)){if(!isAuthorityDigest(digest))return false;this.bytes(digest);}
        const exit=JSON.parse(this.bytes(lane.files['exit.json']).toString()),capture=JSON.parse(this.bytes(lane.files['capture-status.json']).toString());
        const frames=(name:string)=>this.bytes(lane.files[name]).toString().trimEnd().split('\n').map(line=>JSON.parse(line));
        const shutdown=seat==='google'&&exit.code===null&&['SIGTERM','SIGKILL'].includes(exit.signal)&&
          agyClosedSession(frames('stdin.ndjson'),frames('stdout.ndjson'),lane.sessionId);
        if((!shutdown&&(exit.code!==0||exit.signal!==null))||capture.status!=='complete'||capture.failure!==null||
           streams.some(name=>capture.files?.[name]!==lane.files[name]))return false;
        for(const name of streams.slice(0,2)){
          const previous=this.bytes(stage.proof.originals[name].sha256),closed=this.bytes(lane.files[name]);
          if(!closed.subarray(0,previous.length).equals(previous))return false;
        }
      }
      return true;
    }catch{return false;}
  }
  private resolvedReviewFindings(result:Row,stages:ReturnType<FormalReviews['stage']>[],f:ReturnType<FormalReviews['fixed']>){
    const prefix='round-'+this.executionRound(f)+'/';
    const stage=(name:string)=>stages.find(s=>s.stage.key===prefix+name);
    try{
      const reports=(seat:'correctness'|'impact')=>{
        const initial=stage(seat+'-initial')?.returned,exchange=stage(seat+'-exchange')?.returned;
        if(!initial||!exchange)throw new Error('formal_original_reviews_required');
        return stages.filter(s=>s.stage.key.startsWith(prefix+seat+'-material-')||
          s.stage.key===prefix+seat+'-initial'||s.stage.key===prefix+seat+'-exchange').map(s=>{
          if(!s.dispatched||!s.returned||s.returned.proof.native.sessionId!==initial.proof.native.sessionId||
             !sameFormalCandidate(s.stage.candidate,f.request.candidate)||s.stage.materialSha256!==f.request.material.sha256)
            throw new Error('formal_original_reviews_required');
          return validateFormalReview(seat==='impact'?s.returned.result.report:s.returned.result,s.stage.candidate.H,s.stage.materialSha256);
        });
      };
      const {hold,batch}=dualReviewDecision(f.request,reports('correctness'),reports('impact'),{round:this.executionRound(f),stages});
      if(hold)return false;
      if(!batch)return result.reviewKey===prefix+'correctness-exchange'&&result.peerReviewKey===prefix+'impact-exchange';
      const rounds=result.exchangeRounds;
      if(result.reviewKey!==prefix+'correctness-final'||result.peerReviewKey!==prefix+'impact-final'||
         result.batchSha256!==batch.sha256||!Number.isSafeInteger(rounds)||rounds<1||rounds>3)return false;
      const {fact,peer:impact}=replayVerification(batch,f.request.focusedVerification===true,rounds,(name,second)=>{
        const observed=stage(name),original=stage((second?'impact':'correctness')+'-initial')!.returned!;
        if(!observed?.dispatched||!observed.returned||observed.returned.proof.native.sessionId!==original.proof.native.sessionId)
          throw new Error('formal_original_reviews_required');
        if(observed.stage.role!==(second?'verifier_impact':'reviewer')||
           !sameFormalCandidate(observed.stage.candidate,f.request.candidate)||observed.stage.materialSha256!==f.request.material.sha256)
          throw new Error('formal_original_reviews_required');
        return second?observed.returned.result.report:observed.returned.result;
      },f.request.carryAgreedGaps===true);
      return [fact,impact].every(report=>report.assessments.every(finding=>finding.decision==='refuted'))&&
        canonical(fact)===canonical(result.synthesis);
    }catch{return false;}
  }
  recoverProjectCombination(id:string,originalOperation:string,binding:FormalCombinationBinding|null){return this.transaction(()=>{
    const f=this.fixed(id),old=f.events.find(e=>e.kind==='formal_review_combination_recovered')?.data;
    const value={requestSha256:f.registration.requestSha256,originalOperation,binding};
    if(!f.request.projectWork||f.request.projectCombination!==undefined||old&&canonical(old)!==canonical(value))
      throw new Error('formal_original_project_work_changed');
    if(!old)this.event('combination_recovered',id,value);
  });}
  private ownsTarget(op:Row){
    const claim=this.db.prepare('SELECT operation,generation FROM claims WHERE target=?').get(op.target) as Row|undefined;
    return op.status==='running'&&!!claim&&claim.operation===op.id&&claim.generation===op.generation;
  }
  private unstartedReviewer(request:Row,stages:ReturnType<FormalReviews['stage']>[]){
    const first=stages[0];
    if(stages.length!==1||!first||first.dispatched||first.returned)return undefined;
    const {stage}=first,key='round-'+request.round+'/'+(request.workflowReview?'correctness-initial':'review');
    return stage.key===key&&stage.role==='reviewer'&&stage.actorRole==='background'&&stage.action.action==='receive'&&
      stage.authorization===request.authorization.receive&&stage.materialSha256===request.material.sha256&&
      sameFormalCandidate(stage.candidate,request.candidate)&&stage.directory===join(request.directory,key.replace('/','-'))?stage:undefined;
  }
  closeoutStaleness(id:string){
    const {registration,request}=this.fixed(id),op=this.operation(id),source=this.source(registration.item),scope=registration.scope;
    const adoption=this.recordedRequirements(request,scope),candidate=request.candidate;
    const current=this.authority.forScope(scope.id,{item:registration.item,target:candidate.target}).currentAdoption;
    if(current&&current!==adoption){
      const observed=this.authority.inspectRecordedDecision(current);
      if(observed.proposal.kind==='adopt_scope'&&observed.proposal.scopeId===scope.id)
        return {reason:'formal_candidate_or_requirements_changed',originalAdoption:adoption,currentAdoption:current};
    }
    if(current===null){
      const revoked=this.authority.inspectAdoptionRevocation(scope.id);
      if(revoked)return {reason:'formal_candidate_or_requirements_changed',originalAdoption:adoption,currentAdoption:null,...revoked};
    }
    if(source.current&&!source.prerequisites.length&&source.packet>op.packet&&canonical(source.context.scope)===canonical(scope)&&
       source.candidate.repository.toLowerCase()===candidate.repository.toLowerCase()&&source.candidate.pr===candidate.pr&&
       source.candidate.H===candidate.H&&source.candidate.B===candidate.B&&source.candidate.targetRef===candidate.target)
      return {reason:'formal_candidate_no_longer_current',originalPacket:op.packet,currentPacket:source.packet};
    return null;
  }
  closeUnstarted(id:string,reason?:'formal_candidate_or_requirements_changed'|'project_work_integration_preview_changed'|'formal_project_work_test_binding_missing'|FormalCriteriaStaleness,
    sourceChange?:{observation:EventSourceObservation;profile:EventProfile;expectedMaterialSha256:string}){return this.transaction(()=>{
    const f=this.fixed(id),op=this.operation(id),state=this.state(id);
    if(state.terminal?.result.status==='closed_unstarted')return state;
    if(f.request.candidateMaterialOnly||!state.canCheckUnstarted)
      throw new Error('formal_closeout_original_effect_unverified');
    const stale=sourceChange?this.closeoutSourceMaterial(f.request,sourceChange.observation,sourceChange.profile,sourceChange.expectedMaterialSha256):
      reason?(typeof reason==='string'?{reason}:reason):this.closeoutStaleness(id);
    if(!stale)throw new Error('formal_closeout_stale_candidate_unverified');
    if(stale.reason==='formal_project_work_test_binding_missing'){
      const saved=f.request.projectCombination??state.recoveredProjectCombination;
      const current=this.source(f.registration.item);
      if(!current.current||current.prerequisites.length||current.packet!==op.packet||
         !missingHistoricalWorkTest(f.request,saved?.criteria??saved?.source.criteria))
        throw new Error('formal_closeout_stale_candidate_unverified');
    }
    if(stale.reason==='formal_project_work_criteria_changed')this.checkCriteriaStaleness(f.request,stale as FormalCriteriaStaleness);
    const directory=(path:string)=>{
      const stat=lstatSync(path);
      if(!stat.isDirectory()||(stat.mode&0o077)!==0||process.getuid&&stat.uid!==process.getuid()||realpathSync(path)!==path)
        throw new Error('formal_closeout_original_effect_unverified');
      return readdirSync(path).sort();
    };
    const reviewer=this.unstartedReviewer(f.request,state.stages);
    let handshake:ReturnType<typeof proveUnsentFormalReviewer>|undefined;
    const originals:Record<string,Record<string,string[]>>={};
    const readFiles=['comment-editor-exit.json','comment-editor-request.json','comment-editor-stderr.txt','comment-editor-stdout.json',
      'comment-exit.json','comment-request.json','comment-stderr.txt','comment-stdout.json','executable.json','observation.json','profile.json'];
    try{
      const refs=new Set(Object.values(f.request.authorization).flatMap(authorization=>this.authority.sourceRequests(authorization as string).map(ref=>ref.proposalSha256)));
      for(const name of directory(f.request.directory)){
        if(reviewer?.directory===join(f.request.directory,name)){
          directory(reviewer.directory);
          for(const resource of reviewer.resources){
            if(!this.resources().unclaimedForCancellation(resourceRequestHash(resource),id,reviewer.authorityIntent))
              throw new Error('unresolved resource');
          }
          const executable=f.request.aiSelections?.reviewer?.executable??f.request.config.codexExecutable;
          handshake=proveUnsentFormalReviewer(reviewer,f.request.directory,f.request.executionKind,executable);
          continue;
        }
        if(!/^authority-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(name))throw new Error('unexpected capture');
        const observation=join(f.request.directory,name),sources:Record<string,string[]>={};
        for(const source of directory(observation)){
          if(!refs.has(source))throw new Error('unexpected source');
          const path=join(observation,source),files=directory(path);
          if(canonical(files)!==canonical(readFiles)||files.some(file=>{
            const stat=lstatSync(join(path,file));return !stat.isFile()||stat.nlink!==1;
          }))throw new Error('unexpected files');
          sources[source]=files;
        }
        originals[name]=sources;
      }
      if(reviewer&&!handshake)throw new Error('missing reviewer capture');
    }catch{throw new Error('formal_closeout_original_effect_unverified');}
    const result={status:'closed_unstarted',candidate:f.request.candidate,reason:stale.reason,stale,knownUnsent:true,
      requestSha256:f.registration.requestSha256,generation:op.generation,originals,
      ...(reviewer&&handshake?{reviewer:{key:reviewer.key,stageSha256:hash(canonical(reviewer)),...handshake}}:{})};
    this.event('terminal',id,{result});
    this.update(id,{...op.result.formalReview,phase:result.status,controllerReturned:true,resultSha256:this.blob(result)},true);
    return this.state(id);
  });}
  private closeoutSourceMaterial(request:Row,observation:EventSourceObservation,profile:EventProfile,expectedMaterialSha256:string){
    const {repository,pr,H,B,target}=request.candidate,originalMaterialSha256=request.material.sourceEvidence?.materialSha256;
    requireEventSource(observation,profile,pr);
    const current=observation.result.candidate;
    if(!observation.result.complete||!current||current.repository.toLowerCase()!==repository.toLowerCase()||
       current.pr!==pr||current.H!==H||current.B!==B||current.targetRef!==target||!isAuthorityDigest(originalMaterialSha256))
      throw new Error('formal_closeout_stale_candidate_unverified');
    // The formal source includes the full discussion. Queue polling can
    // exclude its own publication comments when binding the new packet.
    const material=observation.knownPublished.length?
      interpretEventSource(profile,pr,observation.records,observation.transportGap,[]):observation.result;
    const currentMaterialSha256=eventMaterialHash(material.semantic);
    if(!material.complete||currentMaterialSha256!==expectedMaterialSha256||currentMaterialSha256===originalMaterialSha256)
      throw new Error('formal_closeout_stale_candidate_unverified');
    const capture={...observation,profile,records:observation.records.map(({body,...row})=>({...row,bodyBase64:body.toString('base64')}))};
    return {reason:'formal_candidate_or_requirements_changed',originalMaterialSha256,currentMaterialSha256,captureSha256:this.blob(capture)};
  }
  state(id:string){const f=this.fixed(id),op=this.operation(id),last=f.events.filter(e=>e.kind==='formal_review_progress').at(-1)?.data,stages=f.events.filter(e=>e.kind==='formal_review_stage_prepared').map(e=>this.stage(id,e.data.stage.key));const stored=this.terminalEvent(f)?.data??null;
    const repairOpening=f.events.find(e=>e.kind==='formal_review_verified_repair_opened')?.data;
    const priorReview=repairOpening?JSON.parse(this.bytes(repairOpening.priorResultSha256).toString()):null;
    let terminal=stored;
    if(stored?.result.status==='pass'){
      const reason=f.request.material?.reviewPages&&!f.request.workflowReview?'formal_legacy_paged_material_unsupported'
        :f.request.material?.reviewPages&&stored.result.verifiedPageQueue!==(f.request.pageQueue??2)?'formal_paged_material_coverage_unverified'
        :f.request.workflowReview&&!this.closedReviewEvidence(stored.result,stages,f.request)?'formal_dual_terminal_capture_missing'
        :f.request.workflowReview&&!this.resolvedReviewFindings(stored.result,stages,f)?'formal_dual_blocking_findings_unresolved':null;
      if(reason)terminal={result:{...stored.result,status:'needs_evidence',recordedStatus:'pass',reason}};
    }
    const captureGap=this.currentGap(f);
    const correctionOpening=f.events.find(e=>e.kind==='formal_review_verification_correction_opened')?.data;
    if(correctionOpening){
      const i=stages.findIndex(x=>x.stage.key===correctionOpening.key);
      if(i<1||canonical(stages.slice(0,i).map(x=>hash(canonical(x.returned))))!==canonical(correctionOpening.originalReports))
        throw Error('formal_verification_correction_unverified');
    }
    const recovered=f.events.find(e=>e.kind==='formal_review_combination_recovered')?.data,holdsTarget=this.ownsTarget(op),replacement=this.replacement(f)??null;
    const cancellation=f.events.find(e=>e.kind==='formal_review_candidate_cancelled')?.data;
    const candidateCancelling=!!cancellation;
    const failedFix=f.events.find(e=>e.kind==='formal_review_fix_failed')?.data as {generation:number;validation:FormalFixValidation}|undefined;
    const fixWorkspaceRelease=f.events.find(e=>e.kind==='formal_review_fix_workspace_release')?.data as {generation:number;record:FormalFixClosure}|undefined;
    const fixWorkspaceReleased=f.events.some(e=>e.kind==='formal_review_fix_workspace_released');
    const executionRound=this.executionRound(f);
    const roundPrefix='round-'+executionRound+'/',roundStages=stages.filter(s=>s.stage.role!=='test'&&s.stage.key.startsWith(roundPrefix));
    const roundInputs=roundStages.filter(s=>s.dispatched);
    // Eligibility is a chance to examine originals, not proof that a writer
    // ended or that any registered test ran.
    const canReadFixOriginals=!!f.request.workflowReview&&!stored&&!captureGap&&
      roundInputs.at(-1)?.stage.role==='fix'&&roundInputs.every(s=>s.returned)&&
      roundInputs.some(s=>s.stage.role==='fix'&&s.returned?.result.decision==='repaired');
    const canCheckUnstarted=holdsTarget&&!stored&&!captureGap&&!replacement&&
      (f.request.candidateMaterialOnly?stages.length<=1&&stages.every(s=>!s.dispatched&&!s.returned):
        !stages.length||!!this.unstartedReviewer(f.request,stages));
    const stopped=f.events.some(e=>e.kind==='formal_review_stopped')||this.ancestorsStopped(f.request);
    const waitingForInterruptedReview=last?.phase==='waiting'&&
      ['formal_candidate_no_longer_current','fresh_provider_owner_observation_required','fresh_exact_owner_source_required',
        'authority_current_candidate_or_scope_mismatch','github_connection_unavailable','github_read_cancelled',
        'formal_controller_closing','executor_wait_timeout','formal_original_interrupted_review_unverified'].includes(last.detail?.reason);
    const [initial,peer]=roundStages;
    const primaryOnly=roundStages.length===1&&initial?.stage.key===roundPrefix+'correctness-initial'&&initial.dispatched&&!initial.returned;
    const nativePeer=roundStages.length===2&&!!f.request.nativePeerWorkspace&&
      initial?.stage.key===roundPrefix+'correctness-initial'&&!!initial.returned&&
      peer?.stage.key===roundPrefix+'impact-initial'&&peer.dispatched&&!peer.returned;
    // A failed fresh read after the closed-session probe can precede
    // session/resume. Do not let that inspection replace the reason the
    // last sent prompt ended. Never skip a submission or an unexplained event.
    let probedPeerBoundary:typeof last;
    if(nativePeer&&last?.phase==='waiting'&&last.detail?.originalExecutionRetained===true&&
       last.detail.reason==='formal_live_source_incomplete'&&peer.dispatch?.peerContinuations?.length&&
       !lstatSync(reviewSegmentPath(peer.stage.directory,peer.dispatch.peerContinuations.length+1),{throwIfNoEntry:false})){
      const sent=f.events.findLastIndex(e=>e.kind==='formal_review_page_continued'&&e.data.key===peer.stage.key);
      const after=f.events.slice(sent+1).filter(e=>e.kind!=='formal_review_subscription_observed');
      if(sent>=0&&after.length>=3&&after.length%2===1&&after.every((e,i)=>
        e.kind==='formal_review_progress'&&(i%2===1?e.data.phase===peer.stage.key&&e.data.detail?.role==='verifier_impact':
          e.data.phase==='waiting'&&e.data.detail?.originalExecutionRetained===true&&
          (!i||e.data.detail.reason==='formal_live_source_incomplete'))))
        probedPeerBoundary=after[0]!.data;
    }
    const interruptedAgyPermission=nativePeer&&formalPeerIsAgy(f.request)&&
      (!!lstatSync(join(peer.stage.directory,'native-interaction-request.json'),{throwIfNoEntry:false})||
        stopped||waitingForInterruptedReview||!!probedPeerBoundary||last?.detail?.reason==='executor_rpc_timeout');
    const formatError=last?.detail?.reason;
    const missingRound=roundInputs.filter(s=>!s.returned);
    const waitingForAgyReply=holdsTarget&&!stored&&!captureGap&&last?.phase==='waiting'&&
      !!f.request.nativePeerWorkspace&&formalPeerIsAgy(f.request)&&!!initial?.returned&&
      missingRound.length===1&&missingRound[0]?.stage.role==='verifier_impact'&&
      roundInputs.every(s=>s.stage.role==='reviewer'||s.stage.role==='verifier_impact')&&
      !stages.some(s=>!s.stage.key.startsWith(roundPrefix)&&s.dispatched&&!s.returned);
    const canCheckAgyRefusal=waitingForAgyReply&&formatError==='native_model_refused';
    const canCheckInvalidAgy=waitingForAgyReply&&typeof formatError==='string'&&
      (['formal_agy_response_format_invalid','formal_agy_response_missing','external_cli_final_missing'].includes(formatError)||/^(Unexpected token |Unexpected end of JSON input)/.test(formatError));
    const lastPage=roundStages.at(-1);
    const interruptedMaterial=roundStages.length>=3&&!!f.request.nativePeerWorkspace&&formalPeerIsAgy(f.request)&&
      initial?.stage.key===roundPrefix+'correctness-initial'&&peer?.stage.key===roundPrefix+'impact-initial'&&
      roundStages.slice(0,-1).every(s=>s.dispatched&&s.returned)&&roundStages.slice(2).every((s,i)=>
        s.stage.role==='reviewer'&&s.stage.key===roundPrefix+'correctness-material-'+(i+1))&&
      lastPage?.dispatched&&!lastPage.returned;
    const unresolved=primaryOnly?initial:interruptedMaterial?lastPage:nativePeer&&(!!f.request.peerMode||interruptedAgyPermission)?peer:null;
    const canCheckOriginalReview=holdsTarget&&!stored&&!captureGap&&!!f.request.workflowReview&&
      !!f.request.nativePrimaryWorkspace&&!!unresolved&&
      !stages.some(s=>!s.stage.key.startsWith(roundPrefix)&&s.dispatched&&!s.returned);
    // Refusal is terminal, including after material exchange and during
    // verification. This gate never offers a retry or admits a write stage.
    const hasPrimaryRefusal=()=>{
      if(!initial||!lastPage)return false;
      const previous=roundStages.slice(0,-1).filter(row=>row.stage.role==='reviewer'&&row.returned);
      const segment=pendingReviewSegment(dispatchedReviewStage(lastPage),previous);
      return !!lstatSync(join(reviewSegmentPath(initial.stage.directory,segment),'native-cyber-refusal.json'),
        {throwIfNoEntry:false})?.isFile();
    };
    const lateRefusal=holdsTarget&&!stored&&!captureGap&&!!f.request.workflowReview&&!!f.request.nativePrimaryWorkspace&&
      !!f.request.nativePeerWorkspace&&formalPeerIsAgy(f.request)&&initial?.stage.key===roundPrefix+'correctness-initial'&&
      peer?.stage.key===roundPrefix+'impact-initial'&&lastPage?.stage.role==='reviewer'&&lastPage.dispatched&&!lastPage.returned&&
      (lastPage.stage.key===roundPrefix+'correctness-exchange'||lastPage.stage.key===roundPrefix+'correctness-final'||!!factStage(lastPage.stage.key)||lastPage.stage.key===roundPrefix+'repair-scope')&&
      roundStages.slice(0,-1).every(s=>s.dispatched&&s.returned&&['reviewer','verifier_impact'].includes(s.stage.role))&&
      !stages.some(s=>!s.stage.key.startsWith(roundPrefix)&&s.dispatched&&!s.returned)&&
      hasPrimaryRefusal();
    const canCheckRefusedReview=lateRefusal||canCheckAgyRefusal||canCheckOriginalReview&&
      (last?.detail?.reason==='native_model_cyber_policy_refused'||
       (unresolved?.stage.role==='reviewer'?hasPrimaryRefusal():
        !!lstatSync(join(unresolved!.stage.directory,'native-cyber-refusal.json'),{throwIfNoEntry:false})?.isFile()));
    const canCheckUnsentNativeReview=canCheckUnstarted&&!!f.request.nativePrimaryWorkspace&&!!initial&&
      (last?.phase==='waiting'||stopped)&&
      !!lstatSync(join(initial.stage.directory,'native-boundary-failure.json'),{throwIfNoEntry:false})?.isFile();
    const canCheckInvalidPrimary=holdsTarget&&!stored&&!captureGap&&!!f.request.workflowReview&&
      !!f.request.nativePrimaryWorkspace&&!!f.request.nativePeerWorkspace&&formalPeerIsAgy(f.request)&&
      last?.phase==='waiting'&&lastPage?.stage.role==='reviewer'&&lastPage.dispatched&&!lastPage.returned&&
      (primaryOnly||interruptedMaterial||lastPage.stage.key===roundPrefix+'correctness-exchange'||lastPage.stage.key===roundPrefix+'correctness-final'||!!factStage(lastPage.stage.key))&&
      roundStages.slice(0,-1).every(s=>s.dispatched&&s.returned&&['reviewer','verifier_impact'].includes(s.stage.role))&&
      !stages.some(s=>!s.stage.key.startsWith(roundPrefix)&&s.dispatched&&!s.returned)&&
      typeof formatError==='string'&&(['formal_primary_response_format_invalid','formal_review_binding_or_report_invalid',
        'formal_pass_has_unresolved_work','formal_owner_question_required','formal_complete_batch_verification_required'].includes(formatError)||
        /^(Unexpected token |Unexpected end of JSON input|Expected .*JSON )/.test(formatError));
    const canCheckInterruptedReview=canCheckInvalidPrimary||canCheckInvalidAgy||canCheckUnsentNativeReview||canCheckOriginalReview&&!canCheckRefusedReview&&
      (stopped||waitingForInterruptedReview||interruptedAgyPermission);
    const canCloseExpiredDual=holdsTarget&&!stored&&!captureGap&&!!f.request.workflowReview&&!!f.request.nativePeerWorkspace&&
      formalPeerIsAgy(f.request)&&last?.phase==='waiting'&&last.detail?.reason==='owner_authorization_expired'&&
      initial?.stage.key===roundPrefix+'correctness-initial'&&!!initial.returned&&
      peer?.stage.key===roundPrefix+'impact-initial'&&!!peer.returned&&
      stages.every(s=>!s.dispatched||!!s.returned)&&roundInputs.every(s=>['reviewer','verifier_impact'].includes(s.stage.role));
    const canCloseUnsentPeer=holdsTarget&&!stored&&!captureGap&&!!f.request.workflowReview&&!!f.request.nativePrimaryWorkspace&&
      formalPeerIsAgy(f.request)&&last?.phase==='waiting'&&last.detail?.reason==='source_tick_controller_active'&&
      roundStages.length===2&&initial?.stage.key===roundPrefix+'correctness-initial'&&!!initial.returned&&
      peer?.stage.key===roundPrefix+'impact-initial'&&!peer.dispatched&&!peer.returned&&
      !lstatSync(peer.stage.directory,{throwIfNoEntry:false})&&stages.every(s=>!s.dispatched||!!s.returned);
    const priorReviewer=roundStages.slice(0,-1).findLast(s=>s.stage.role==='reviewer');
    // A failed, zero-input inspection keeps the original reason. Only
    // consecutive inspection events after this dispatch may be skipped.
    let boundary=probedPeerBoundary??last;
    // The host can finish its read-only preflight without ever opening a
    // replacement peer. Keep the initial cancellation inspectable. This does
    // not authorize a prompt. Source, grant, billing and both actual histories
    // are proved again on every attempt.
    const noReplacement=!!peer&&!!lastPage&&!!impactExchangeStage(lastPage.stage.key)&&formalPeerIsAgy(f.request)&&
      (!lastPage.dispatch?.followupSha256||!!lastPage.dispatch.verificationContinuations)&&!lstatSync(reviewSegmentPath(peer.stage.directory,
        (lastPage.dispatch?.segment??0)+1),{throwIfNoEntry:false});
    const inspectionFailures=['owner_original_source_unavailable','formal_live_source_incomplete','publication_http_timeout',
      'publication_http_response_unknown','github_connection_unavailable','github_read_cancelled','source_tick_controller_active',
      'executor_rpc_timeout'];
    if((['formal_resume_original_changed','executor_rpc_error'].includes(last?.detail?.reason)||
       noReplacement&&inspectionFailures.includes(last?.detail?.reason))&&lastPage?.dispatched&&!lastPage.returned){
      const sent=f.events.findLastIndex(e=>['formal_review_stage_dispatched','formal_review_page_continued'].includes(e.kind)&&e.data.key===lastPage.stage.key);
      const after=f.events.slice(sent+1).filter(e=>e.kind!=='formal_review_subscription_observed'&&e.kind!=='formal_review_existing_credits_approved');
      if(sent>=0&&after.length>1&&after.every((e,i)=>e.kind==='formal_review_progress'&&e.data.phase==='waiting'&&
          (!i||e.data.detail?.reason==='formal_resume_original_changed'||
            noReplacement&&e.data.detail?.originalExecutionRetained===true&&inspectionFailures.includes(e.data.detail?.reason)||
            e.data.detail?.reason===after[0]!.data.detail?.reason&&e.data.detail?.originalExecutionRetained===true&&
              ['formal_subscription_inspection_unavailable','formal_subscription_no_credit_limit','formal_subscription_route_changed',
               'formal_subscription_original_unverified','formal_billing_boundary_unavailable','formal_original_executor_config_changed',
               'ordinary_usage_unavailable','formal_existing_credit_scope_changed','formal_existing_credit_status_unknown'].includes(e.data.detail.closeoutReason)||
            e.data.detail?.reason==='executor_rpc_error'&&formalPeerIsAgy(f.request)&&
            peerLoginRequired(f.request.directory,executionRound,f.request.aiSelections.verifier_impact.executable,
              peer?.returned?.proof.native.sessionId,f.events[f.events.indexOf(e)-1]!.observed_at,e.observed_at))))boundary=after[0]!.data;
    }
    const closedBeforeReport=boundary?.phase==='waiting'&&['fresh_provider_owner_observation_required',
      'fresh_exact_owner_source_required','executor_wait_timeout'].includes(boundary.detail?.reason);
    const endedSegment=(name:string)=>!!initial&&!!priorReviewer&&!!lstatSync(join(reviewSegmentPath(
      initial.stage.directory,lastPage?.dispatched&&lastPage.stage.role==='reviewer'&&!lastPage.returned&&lastPage.dispatch?.segment!==undefined?
        pendingReviewSegment(dispatchedReviewStage(lastPage),roundStages.slice(0,-1).filter(row=>row.stage.role==='reviewer')):
        reviewSegment(priorReviewer,roundStages)),name),{throwIfNoEntry:false})?.isFile();
    const canResumeExchange=holdsTarget&&!stopped&&!stored&&!captureGap&&!!f.request.workflowReview&&
      !!f.request.nativePrimaryWorkspace&&!!f.request.nativePeerWorkspace&&formalPeerIsAgy(f.request)&&
      !f.request.budgets.length&&f.request.nativePrimaryLocalEvidence==='batched'&&
      (last?.phase==='waiting'&&last.detail?.reason==='executor_output_limit'||closedBeforeReport)&&
      initial?.stage.key===roundPrefix+'correctness-initial'&&peer?.stage.key===roundPrefix+'impact-initial'&&
      lastPage?.stage.key===roundPrefix+'correctness-exchange'&&lastPage.dispatched&&!lastPage.returned&&
      roundStages.slice(0,-1).every(s=>s.dispatched&&!!s.returned&&['reviewer','verifier_impact'].includes(s.stage.role))&&
      roundStages.slice(2,-1).every(s=>/^round-\d+\/(correctness|impact)-material-[1-9]\d*$/.test(s.stage.key))&&
      !f.events.some(e=>e.kind==='formal_review_page_continued'&&e.data.key===lastPage.stage.key)&&
      (last.detail?.reason==='executor_output_limit'?endedSegment('capture-failure.json'):endedSegment('native-boundary-failure.json'));
    // A waiting deadline is not proof of interruption. A current observation, the
    // original candidate, both histories and the interrupted commands must
    // still be checked before the one permitted follow-up is registered.
    const verification=lastPage&&factStage(lastPage.stage.key);
    const followsVerification=()=>{
      if(!verification)return false;
      const {round,part}=verification;
      const previous=roundStages.at(-2)?.stage.key;
      if(part>1)return previous===roundPrefix+'fact-'+round+(part===2?'':'-part-'+(part-1));
      if(!round)return previous===roundPrefix+'impact-exchange';
      const last=roundStages.findLast(s=>s.stage.key.startsWith(roundPrefix+'fact-'+(round-1)));
      return !!last&&previous===last.stage.key.replace('/fact-','/impact-');
    };
    const canResumeVerification=holdsTarget&&!stopped&&!stored&&!captureGap&&!!f.request.workflowReview&&
      !!f.request.nativePrimaryWorkspace&&!!f.request.nativePeerWorkspace&&formalPeerIsAgy(f.request)&&
      !f.request.budgets.length&&f.request.nativePrimaryLocalEvidence==='batched'&&
      closedBeforeReport&&
      initial?.stage.key===roundPrefix+'correctness-initial'&&peer?.stage.key===roundPrefix+'impact-initial'&&
      !!verification&&lastPage!.stage.role==='reviewer'&&lastPage!.dispatched&&!lastPage!.returned&&
      !!priorReviewer&&followsVerification()&&
      roundStages.slice(0,-1).every(s=>s.dispatched&&!!s.returned&&['reviewer','verifier_impact'].includes(s.stage.role))&&
      !f.events.some(e=>e.kind==='formal_review_page_continued'&&e.data.key===lastPage!.stage.key)&&
      endedSegment('native-boundary-failure.json');
    // No first judgment exists. A verified interruption can be completed
    // in that same thread. Never reuse a turn or treat a missing reply as proof.
    const canResumeInitial=canCheckInterruptedReview&&primaryOnly&&!stopped&&!canCheckRefusedReview&&
      !!f.request.nativePeerWorkspace&&formalPeerIsAgy(f.request)&&!!f.request.material.reviewPages&&
      !f.request.budgets.length&&f.request.nativePrimaryLocalEvidence==='batched'&&
      closedBeforeReport&&
      (!initial.dispatch?.followupSha256||!!initial.dispatch.initialContinuations)&&
      (initial.dispatch?.segment??0)<initialResumeLimit&&
      !!lstatSync(join(reviewSegmentPath(initial.stage.directory,pendingReviewSegment(dispatchedReviewStage(initial),[])),
        'native-boundary-failure.json'),{throwIfNoEntry:false})?.isFile();
    // A material prompt may share a transport with the peer's earlier
    // reports. Preserve those replies and verify the cancelled suffix on
    // its actual segment, including after an initial resumption.
    const canInspectPeerMaterial=!!lastPage&&lastPage.stage.role==='verifier_impact'&&
      /^round-[1-9]\d*\/impact-material-[1-9]\d*$/.test(lastPage.stage.key)&&
      closedBeforeReport&&holdsTarget&&!stopped&&!stored&&!captureGap&&!!f.request.workflowReview&&
      !!f.request.nativePrimaryWorkspace&&!!f.request.nativePeerWorkspace&&formalPeerIsAgy(f.request)&&
      !!f.request.agyLocalEvidence&&!f.request.budgets.length&&f.request.nativePrimaryLocalEvidence==='batched'&&
      initial?.stage.key===roundPrefix+'correctness-initial'&&peer?.stage.key===roundPrefix+'impact-initial'&&
      lastPage.dispatched&&!lastPage.returned&&!lastPage.dispatch?.followupSha256&&
      roundStages.slice(0,-1).every(s=>s.dispatched&&s.returned)&&(()=>{
        const prior=roundStages.slice(2,-1);
        const split=prior.findIndex(s=>s.stage.role==='verifier_impact');
        const start=split<0?prior.length:split;
        const previous=split<0?peer:prior.at(-1)!;
        const segment=reviewSegment(previous,roundStages);
        return start>0&&prior.every((s,i)=>s.stage.key===roundPrefix+(i<start?'correctness-material-'+(i+1):'impact-material-'+(i-start+1)))&&
          lastPage.stage.key===roundPrefix+'impact-material-'+(prior.length-start+1)&&
          (lastPage.dispatch?.segment??0)===segment&&
          !!lstatSync(join(reviewSegmentPath(peer.stage.directory,segment),'exit.json'),{throwIfNoEntry:false})?.isFile()&&
          !lstatSync(reviewSegmentPath(peer.stage.directory,segment+1),{throwIfNoEntry:false});
      })();
    const canResumePeerPage=holdsTarget&&!stopped&&!stored&&!captureGap&&closedBeforeReport&&!!f.request.workflowReview&&
      !!f.request.nativePrimaryWorkspace&&!!f.request.nativePeerWorkspace&&formalPeerIsAgy(f.request)&&
      !!f.request.agyLocalEvidence&&!f.request.budgets.length&&f.request.nativePrimaryLocalEvidence==='batched'&&
      initial?.stage.key===roundPrefix+'correctness-initial'&&peer?.stage.key===roundPrefix+'impact-initial'&&
      lastPage?.stage.key===roundPrefix+'impact-material-1'&&lastPage.stage.role==='verifier_impact'&&
      lastPage.dispatched&&!lastPage.returned&&!!priorReviewer&&reviewSegment(priorReviewer,roundStages)>0&&
      roundStages.slice(0,-1).every(s=>s.dispatched&&!!s.returned)&&
      roundStages.slice(2,-1).every((s,i)=>s.stage.key===roundPrefix+'correctness-material-'+(i+1))&&
      !f.events.some(e=>e.kind==='formal_review_page_continued'&&e.data.key===lastPage.stage.key)&&
      !!lstatSync(join(peer.stage.directory+'-continued','exit.json'),{throwIfNoEntry:false})?.isFile();
    // This is eligibility for inspecting a cancellation, never an assumption
    // that the original prompt was not delivered or the tool did not run.
    const peerExchange=lastPage&&impactExchangeStage(lastPage.stage.key);
    // A host can exit after the provider acknowledged cancellation but
    // before the waiting progress event is saved. Prove the original
    // attachment reads and both RPC terminals before offering inspection.
    const unrecordedCancellation=!!peerExchange&&!!lastPage&&!lastPage.dispatch?.followupSha256&&
      !lastPage.returned&&lastPage.dispatched&&(()=>{
        const sent=f.events.findLastIndex(e=>e.kind==='formal_review_stage_dispatched'&&e.data.key===lastPage.stage.key);
        if(sent<0||f.events[sent-1]?.kind!=='formal_review_progress'||f.events[sent-1]?.data.phase!==lastPage.stage.key||
           f.events[sent-1]?.data.detail?.role!=='verifier_impact')return false;
        return f.events.slice(sent+1).every(e=>e.kind==='formal_review_subscription_observed'||
          e.kind==='formal_review_progress'&&e.data.phase==='waiting'&&e.data.detail?.originalExecutionRetained===true&&
          (inspectionFailures.includes(e.data.detail?.reason)||e.data.detail?.reason==='formal_agy_permission_interrupted'&&
            ['formal_subscription_inspection_unavailable','formal_subscription_no_credit_limit','formal_subscription_route_changed',
             'formal_subscription_original_unverified','formal_billing_boundary_unavailable','formal_original_executor_config_changed',
             'ordinary_usage_unavailable','formal_existing_credit_scope_changed','formal_existing_credit_status_unknown']
              .includes(e.data.detail?.closeoutReason)));
      })();
    const canInspectPeerExchange=!!peerExchange&&holdsTarget&&!stopped&&!stored&&!captureGap&&
      (closedBeforeReport||unrecordedCancellation)&&
      !!f.request.workflowReview&&!!f.request.nativePrimaryWorkspace&&!!f.request.nativePeerWorkspace&&
      formalPeerIsAgy(f.request)&&!!f.request.agyLocalEvidence&&!f.request.budgets.length&&
      f.request.nativePrimaryLocalEvidence==='batched'&&lastPage.stage.role==='verifier_impact'&&
      lastPage.dispatched&&!lastPage.returned&&initial?.stage.key===roundPrefix+'correctness-initial'&&
      peer?.stage.key===roundPrefix+'impact-initial'&&roundStages.slice(0,-1).every(s=>s.dispatched&&s.returned&&
        ['reviewer','verifier_impact'].includes(s.stage.role))&&
      (()=>{
        const previous=roundStages.slice(0,-1).findLast(s=>s.stage.role==='verifier_impact');
        const prefix=roundPrefix+'impact-'+peerExchange.round;
        const expected=peerExchange.part>1?prefix+(peerExchange.part===2?'':'-part-'+(peerExchange.part-1)):
          roundStages.findLast(s=>s.stage.key.startsWith(roundPrefix+'fact-'+peerExchange.round))?.stage.key;
        if(!previous||!expected||roundStages.at(-2)?.stage.key!==expected)return false;
        const segment=reviewSegment(previous,roundStages);
        if(peerExchange.round===0&&(peerExchange.part===1?previous.stage.key!==roundPrefix+'impact-exchange':
           previous.stage.key!==expected))return false;
        const chain=lastPage.dispatch?.verificationContinuations??[];
        const standalone=chain.length?!!chain[0]?.standalone:lastPage.dispatch?.segment===segment+1;
        const at=segment+chain.length+Number(standalone);
        if(standalone&&peerExchange.part!==1)return false;
        if(unrecordedCancellation||standalone&&!chain.length){
          const directory=reviewSegmentPath(peer.stage.directory,at);
          if(!lstatSync(join(directory,'exit.json'),{throwIfNoEntry:false})?.isFile())return false;
          try{
            cancelledAgyVerification(directory,lastPage.stage,join(f.request.directory,'round-'+executionRound+'-impact-project-worktree'),
              f.request.aiSelections.verifier_impact.executable,peer.returned!.proof.native.sessionId,standalone?{}:previous.returned!.proof);
          }catch{return false;}
        }
        return chain.length<initialResumeLimit&&!!chain.length===!!lastPage.dispatch?.followupSha256&&
          (lastPage.dispatch?.segment??0)===at&&!lstatSync(reviewSegmentPath(peer.stage.directory,at+1),{throwIfNoEntry:false})&&
          !!lstatSync(join(reviewSegmentPath(peer.stage.directory,at),'exit.json'),{throwIfNoEntry:false})?.isFile();
      })();
    // Before the first exchange the primary can fail to acquire its
    // own session. Only inspect the unsent prompt after both initial
    // reports and all prepared material turns have returned.
    const unsentExchange=lastPage?.stage.key===roundPrefix+'correctness-exchange'&&
      initial?.stage.key===roundPrefix+'correctness-initial'&&peer?.stage.key===roundPrefix+'impact-initial'&&
      roundStages.slice(2,-1).every(s=>/^round-[1-9]\d*\/(?:correctness|impact)-material-[1-9]\d*$/.test(s.stage.key));
    // Inspect an unsent planning stage only after both reviewers returned.
    // The reader must prove a specific native writer refusal before resuming.
    const canInspectWriter=holdsTarget&&!stopped&&!stored&&!captureGap&&!!f.request.workflowReview&&
      !!f.request.nativePrimaryWorkspace&&!!f.request.nativePeerWorkspace&&formalPeerIsAgy(f.request)&&
      !!f.request.agyLocalEvidence&&!f.request.budgets.length&&f.request.nativePrimaryLocalEvidence==='batched'&&
      last?.phase==='waiting'&&!!lastPage&&!lastPage.dispatched&&!lastPage.returned&&
      lastPage.stage.role==='reviewer'&&!!initial?.returned&&!!peer?.returned&&!!priorReviewer&&
      (unsentExchange||!!verification&&verification.round>0&&verification.part===1&&followsVerification()||
        lastPage.stage.key===roundPrefix+'repair-scope'&&!!impactExchangeStage(roundStages.at(-2)?.stage.key??'')?.round)&&
      roundStages.slice(0,-1).every(s=>s.dispatched&&!!s.returned&&['reviewer','verifier_impact'].includes(s.stage.role))&&
      !!lstatSync(join(reviewSegmentPath(initial.stage.directory,reviewSegment(priorReviewer,roundStages)+1),
         'exit.json'),{throwIfNoEntry:false})?.isFile();
    // An unanswered command alone never permits another prompt. Before
    // sending, the controller must prove it had no effect by session/load.
    const canInspectPeerInitial=canCheckInterruptedReview&&interruptedAgyPermission&&closedBeforeReport&&!stopped&&
      !canCheckInvalidAgy&&!canCheckAgyRefusal&&!canCheckRefusedReview&&!!f.request.agyLocalEvidence&&
      !!f.request.material.reviewPages&&f.request.nativePrimaryLocalEvidence==='batched'&&!f.request.budgets.length&&
      (!peer.dispatch?.followupSha256||!!peer.dispatch.peerContinuations)&&
      (peer.dispatch?.segment??0)<initialResumeLimit&&
      !lstatSync(reviewSegmentPath(peer.stage.directory,(peer.dispatch?.segment??0)+1),{throwIfNoEntry:false})&&
      !!lstatSync(join(reviewSegmentPath(peer.stage.directory,pendingReviewSegment(dispatchedReviewStage(peer),[])),
        'exit.json'),{throwIfNoEntry:false})?.isFile();
    const canConfirmCorrection=!!correctionOpening&&holdsTarget&&!stopped&&!stored&&!captureGap&&
      !!lastPage&&lastPage.stage.key===correctionOpening.key&&!lastPage.returned&&lastPage.dispatched&&!lastPage.dispatch?.followupSha256&&
      !!peer&&!lstatSync(reviewSegmentPath(peer.stage.directory,correctionOpening.source.segment),{throwIfNoEntry:false});
    // Inspect an already dispatched scope without issuing another scope turn.
    // The full capture, same logical session and original dispatch are checked
    // before consuming any report or handing off the workspace.
    const canInspectScope=holdsTarget&&!stopped&&!stored&&!captureGap&&!!f.request.workflowReview&&
      !!f.request.nativePrimaryWorkspace&&!!f.request.nativePeerWorkspace&&formalPeerIsAgy(f.request)&&
      !!f.request.agyLocalEvidence&&!f.request.budgets.length&&f.request.nativePrimaryLocalEvidence==='batched'&&
      last?.phase==='waiting'&&lastPage?.stage.key===roundPrefix+'repair-scope'&&lastPage.stage.role==='reviewer'&&
      lastPage.dispatched&&!lastPage.returned&&!lastPage.dispatch?.followupSha256&&!!lastPage.dispatch?.segment&&
      !!initial?.returned&&!!peer?.returned&&!!priorReviewer&&!!impactExchangeStage(roundStages.at(-2)?.stage.key??'')?.round&&
      roundStages.slice(0,-1).every(s=>s.dispatched&&!!s.returned&&['reviewer','verifier_impact'].includes(s.stage.role))&&
      lastPage.dispatch.segment===reviewSegment(priorReviewer,roundStages)&&
      !!lstatSync(join(reviewSegmentPath(initial.stage.directory,lastPage.dispatch.segment),'native-boundary-failure.json'),{throwIfNoEntry:false})?.isFile();
    const canResumeReviewPage=canInspectScope||canConfirmCorrection||canInspectPeerMaterial||canInspectPeerInitial||canInspectWriter||canInspectPeerExchange||canResumePeerPage||canResumeInitial||canResumeVerification||canResumeExchange||holdsTarget&&!stopped&&!stored&&!captureGap&&!!f.request.workflowReview&&
      !!f.request.nativePrimaryWorkspace&&!!f.request.nativePeerWorkspace&&formalPeerIsAgy(f.request)&&
      last?.phase==='waiting'&&!!lastPage&&!lastPage.returned&&(
        !lastPage.dispatched&&last.detail?.reason==='formal_live_source_incomplete'||
        lastPage.dispatched&&(closedBeforeReport||last.detail?.reason==='formal_controller_closing')&&
        !f.request.budgets.length&&f.request.nativePrimaryLocalEvidence==='batched'&&
        !f.events.some(e=>e.kind==='formal_review_page_continued'&&e.data.key===lastPage.stage.key)&&
        (last.detail?.reason==='formal_controller_closing'?
          !!initial&&!!lstatSync(join(initial.stage.directory+'-continued','native-boundary-failure.json'),{throwIfNoEntry:false})?.isFile():
          endedSegment('native-boundary-failure.json')))&&
      initial?.stage.key===roundPrefix+'correctness-initial'&&!!initial.returned&&
      peer?.stage.key===roundPrefix+'impact-initial'&&!!peer.returned&&roundStages.length>=3&&
      roundStages.slice(0,-1).every(s=>s.dispatched&&!!s.returned)&&
      roundStages.slice(2).every((s,i)=>s.stage.key===roundPrefix+'correctness-material-'+(i+1)&&s.stage.role==='reviewer')&&
      stages.every(s=>s.stage.key===lastPage.stage.key||!s.dispatched||!!s.returned);
    const canCloseSourceInterruptedReview=holdsTarget&&!stored&&!captureGap&&!!f.request.workflowReview&&
      !!f.request.nativePrimaryWorkspace&&!!f.request.nativePeerWorkspace&&formalPeerIsAgy(f.request)&&
      last?.phase==='waiting'&&['github_connection_unavailable','github_read_cancelled'].includes(last.detail?.reason)&&
      initial?.stage.key===roundPrefix+'correctness-initial'&&!!initial.returned&&
      peer?.stage.key===roundPrefix+'impact-initial'&&!!peer.returned&&
      stages.every(s=>!s.dispatched||!!s.returned)&&roundInputs.every(s=>['reviewer','verifier_impact'].includes(s.stage.role));
    const canOpenVerifiedRepair=!holdsTarget&&!stopped&&!repairOpening&&!captureGap&&!!f.request.workflowReview&&
      !!f.request.nativePrimaryWorkspace&&!!f.request.nativePeerWorkspace&&formalPeerIsAgy(f.request)&&
      f.request.nativePrimaryWorkspace.restriction!=='read-only'&&!f.request.budgets.length&&
      !!f.request.material.reviewPages&&stored?.result.status==='needs_evidence'&&!stored.result.recordedStatus&&
      !!stored.result.synthesis&&!stored.result.fix&&roundStages.every(s=>s.dispatched&&s.returned&&['reviewer','verifier_impact'].includes(s.stage.role))&&
      (()=>{try{
        const {basis,lastKey}=this.verifiedBasis(f,stages,stored.result.exchangeRounds);
        return roundStages.at(-1)?.stage.key===lastKey&&!!basis.eligible.length&&!!basis.unresolved.length&&
          basis.batchSha256===stored.result.batchSha256;
      }catch{return false;}})();
    const testDirectory=canReadFixOriginals&&typeof f.request.directory==='string'?join(f.request.directory,executionRound===f.request.round?'project':'project-round-'+executionRound,
      'operation/tests/formal-final'):null;
    const canResumePreparedTest=!!testDirectory&&holdsTarget&&!stored&&!stopped&&!failedFix&&!fixWorkspaceRelease&&canReadFixOriginals&&
      !!f.request.nativePrimaryWorkspace&&f.request.nativePrimaryWorkspace.restriction!=='read-only'&&!f.request.peerMode&&
      !!returnedRepairStages(roundStages,roundPrefix)&&roundStages.every(s=>s.dispatched&&s.returned)&&
      !!lstatSync(join(testDirectory,'input.json'),{throwIfNoEntry:false})?.isFile()&&
      !['test-continuation.json','result.json','runtime/probe','runtime/connection.json','runtime/observation-continuation.json']
        .some(n=>lstatSync(join(testDirectory,n),{throwIfNoEntry:false}))&&
      (!existsSync(join(testDirectory,'runtime'))||f.events.slice(f.events.findLastIndex(e=>
        e.kind==='formal_review_stage_returned'&&e.data.key===roundStages.at(-1)?.stage.key)+1)
        .some(e=>e.kind==='formal_review_progress'&&e.data.phase==='waiting'&&e.data.detail?.reason==='docker_existing_runtime_unavailable'));
    const fixKey=roundPrefix+'fix';
    const fixContinuations=f.events.filter(e=>e.kind==='formal_review_fix_continued'&&e.data.key===fixKey)
      .map(e=>e.data as FixContinuation);
    const fixContinuation=fixContinuations.at(-1);
    // A preceding interruption is consumed by its continuation. Never offer a
    // second attempt on the strength of an earlier waiting event.
    const lastSend=f.events.findLastIndex(e=>e.data.key===fixKey&&
      (e.kind==='formal_review_fix_continued'||e.kind==='formal_review_stage_dispatched'));
    const canResumeInterruptedFix=!!(holdsTarget&&!stopped&&!stored&&!failedFix&&!captureGap&&lastSend>=0&&
      !fixWorkspaceRelease&&f.request.workflowReview&&f.request.nativePrimaryWorkspace&&f.request.nativePeerWorkspace&&
      formalPeerIsAgy(f.request)&&f.request.nativePrimaryWorkspace.restriction!=='read-only'&&
      !f.request.projectWork&&!f.request.projectWorkTest&&!f.request.projectCombination&&!f.request.supplementVerification&&
      !f.request.budgets.length&&lastPage?.stage.key===roundPrefix+'fix'&&lastPage.dispatched&&!lastPage.returned&&
      roundStages.at(-2)?.stage.key===roundPrefix+'repair-scope'&&
      roundStages.slice(0,-1).every(s=>s.dispatched&&s.returned&&s.stage.role!=='fix')&&
      f.events.slice(lastSend+1).some(e=>e.kind==='formal_review_progress'&&e.data.phase==='waiting'&&
        ['formal_candidate_no_longer_current','authority_current_candidate_or_scope_mismatch'].includes(e.data.detail?.reason)));
    const existingCredits=this.creditApproval(f,id);
    return {correctionOpening,canConfirmCorrection,fixContinuations,fixContinuation,canResumeInterruptedFix,...(existingCredits?{existingCredits}:{}),holdsTarget,generation:op.generation,canResumePreparedTest,canResumeReviewPage,closedBeforeReport,canOpenVerifiedRepair,repairOpening,priorReview,canCheckUnstarted,canCheckInterruptedReview:canCheckInterruptedReview&&!canResumeReviewPage,canCheckInvalidPrimary,canCheckInvalidAgy,canCheckAgyRefusal,canCheckRefusedReview,canCloseExpiredDual,canCloseUnsentPeer,canCloseSourceInterruptedReview,candidateCancelling,candidateMaterialCancelling:cancellation?.stale.materialPacket===f.registration.packet,...(recovered?{recoveredProjectCombination:recovered.binding}:{}),operation:id,...f.registration,request:f.request,...(captureGap?{captureGap}:{}),executionRound,workSha256:this.workSha256(f),replacement,phase:fixWorkspaceRelease?fixWorkspaceReleased?stored?.result.status:'workspace_release_pending':
      stored?.result.status==='closed_unstarted'?stored.result.status:canInspectPeerExchange&&unrecordedCancellation?'waiting':last?.phase??op.result.formalReview.phase,
      detail:canInspectPeerExchange&&unrecordedCancellation?{reason:'formal_agy_permission_interrupted'}:last?.detail??null,stopped,stages,terminal,failedFix,fixWorkspaceRelease,fixWorkspaceReleased,
      canCheckEndedFix:holdsTarget&&!fixWorkspaceReleased&&!!(failedFix||fixWorkspaceRelease||canReadFixOriginals),
      resourcesSettled:stages.every(s=>s.stage.resources.every((r:ResourceRequest)=>{try{
        const resources=this.resources(),digest=resourceRequestHash(r);
        return !!resources.settledOutcome(digest)||captureGap?.reason==='formal_original_native_input_unsent'&&
          captureGap.unsentStage===s.stage.key&&resources.unclaimedForCancellation(digest,id,s.stage.authorityIntent,true);
      }catch(error){if((error as Error).message==='original_resource_request_required')return false;throw error;}}))};}
  closeEndedInitialReview(id:string,ended:Row[],workspace:Row|null){return this.transaction(()=>{
    const state=this.state(id);
    const unsent=state.canCloseUnsentPeer;
    if((!unsent&&!state.canCloseExpiredDual&&!state.canCloseSourceInterruptedReview)||!state.resourcesSettled||ended.length!==(unsent?1:2)||
       workspace?.lease||(unsent||state.canCloseSourceInterruptedReview)&&!workspace)
      throw new Error('formal_expired_analysis_closeout_unverified');
    const f=this.fixed(id),proofSha256=this.blob({ended,workspace,round:state.executionRound});
    const result={status:'needs_evidence',candidate:f.request.candidate,
      ...(unsent?{reason:'formal_second_seat_input_unsent',unsentPeerCloseoutSha256:proofSha256}:
        state.canCloseSourceInterruptedReview?{reason:'formal_original_source_interrupted',sourceInterruptedCloseoutSha256:proofSha256}:
        {reason:'owner_authorization_expired',expiredDualCloseoutSha256:proofSha256}),
      originalExecutionRetained:true,newModelInputs:0};
    this.event('terminal',id,{result});
    this.update(id,{...this.operation(id).result.formalReview,phase:result.status,controllerReturned:true,resultSha256:this.blob(result)},true);
    return this.state(id);
  });}
  replaceEndedDual(id:string,round:number,keys:string[],ended:Row[],workspace:Row|null,observations:OwnerObservation[]){return this.transaction(()=>{
    const f=this.check(id,observations),state=this.state(id),prefix='round-'+round+'/';
    const stages=(state.stages as ReturnType<FormalReviews['stage']>[]).filter(s=>s.stage.key.startsWith(prefix));
    if(!f.request.workflowReview||round!==state.executionRound||round>=32||!stages.some(s=>s.returned)||
       stages.some(s=>s.dispatched&&(!s.returned||s.stage.role==='fix'))||!state.resourcesSettled||
       canonical(stages.map(s=>s.stage.key))!==canonical(keys))throw new Error('formal_dual_replacement_not_verified');
    const endedCaptureSha256=this.blob({ended,workspace});
    const workSha256=hash(canonical({previousWorkSha256:this.workSha256(f),round:round+1,endedCaptureSha256}));
    this.event('dual_replaced',id,{round:round+1,replacedRound:round,keys,endedCaptureSha256,workSha256,originalsRetained:true});
    this.event('progress',id,{phase:'prepared',detail:{replacedRound:round,originalsRetained:true}});
    return this.state(id);
  });}
  stage(id:string,key:string){const f=this.fixed(id),prepared=f.events.find(e=>e.kind==='formal_review_stage_prepared'&&e.data.stage.key===key)?.data;if(!prepared)throw new Error('formal_original_stage_required');const returned=f.events.find(e=>e.kind==='formal_review_stage_returned'&&e.data.key===key)?.data;if(returned)for(const ref of Object.values(returned.proof.originals) as Row[])if(this.bytes(ref.sha256).length!==ref.bytes)throw new Error('formal_original_capture_changed');if(returned?.proof.evidenceIndexSha256){const refs=JSON.parse(this.bytes(returned.proof.evidenceIndexSha256).toString());for(const ref of refs)if(this.bytes(ref.sha256).length!==ref.bytes)throw new Error('formal_original_evidence_changed');}
    const sent=f.events.find(e=>e.kind==='formal_review_stage_dispatched'&&e.data.key===key)?.data;
    const chain=f.events.filter(e=>e.kind==='formal_review_page_continued'&&e.data.key===key).map(e=>e.data);
    const continued=chain.at(-1);
    const peerInitial=key.endsWith('/impact-initial');
    const initial=(peerInitial||key.endsWith('/correctness-initial'))&&continued?.segment!==undefined;
    const opening=f.events.find(e=>e.kind==='formal_review_verification_correction_opened'&&e.data.key===key)?.data;
    if(opening&&returned&&!continued)throw Error('formal_verification_correction_unverified');
    const correction=opening&&continued?{...opening.source,interruptedCaptureSha256:continued.interruptedCaptureSha256} as VerificationCorrection:undefined;
    if(correction&&(chain.length!==1||continued!.seat!=='impact'||continued!.segment!==(sent?.segment??0)+1||
       continued!.segment!==correction.segment||continued!.priorTurnId!==correction.priorTurnId||
       continued!.sessionId!==correction.sessionId||continued!.inputSha256!==correction.formerInputSha256||
       continued!.followupSha256!==correction.followupSha256||
       returned&&(canonical(returned.proof.verificationCorrection)!==canonical(correction)||
        returned.proof.originals['source-continuation.json']?.sha256!==correction.interruptedCaptureSha256)))
      throw Error('formal_verification_correction_unverified');
    const verification=!correction&&!!impactExchangeStage(key)&&continued?.segment!==undefined;
    const base=verification?(sent?.segment??0):0,peerPrompt=verification||peerInitial;
    if(chain.length>(initial||verification?initialResumeLimit:1)||(initial||verification)&&
       (!sent||initial&&sent.segment||!Number.isSafeInteger(base)||base<0||chain.some((c,i)=>
       c.segment!==base+i+1||i>0&&c.previousInputSha256!==chain[i-1]!.followupSha256||c.sessionId!==continued!.sessionId||!c.sessionId||c.operation!==id||
       c.key!==key||c.inputSha256!==prepared.stage.inputSha256||c.followupSha256===c.inputSha256||
       !c.priorTurnId||![c.followupSha256,c.interruptedCaptureSha256].every(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x))||
       peerPrompt!==(c.seat==='impact')||
       (c.standalone!==undefined||c.interruptedFilesSha256!==undefined)&&
         (!verification||i!==0||c.standalone!==true||!isAuthorityDigest(c.interruptedFilesSha256))||
       chain.slice(0,i).some(v=>!peerPrompt&&v.priorTurnId===c.priorTurnId||v.followupSha256===c.followupSha256||
         v.interruptedCaptureSha256===c.interruptedCaptureSha256))))throw Error('formal_resume_original_changed');
    const dispatch:ReviewDispatch|undefined=continued?{segment:continued.segment,followupSha256:continued.followupSha256,
      ...(correction?{verificationCorrection:correction}:{}),
      ...(continued.sameSegmentMaterial===true?{sameSegmentMaterial:true as const}:{}),
      ...(initial||verification?{[verification?'verificationContinuations':peerInitial?'peerContinuations':'initialContinuations']:chain.map(c=>({
        ...(c.standalone?{standalone:true,interruptedFilesSha256:c.interruptedFilesSha256}:{}),
        segment:c.segment,followupSha256:c.followupSha256,
        priorTurnId:c.priorTurnId,sessionId:c.sessionId,interruptedCaptureSha256:c.interruptedCaptureSha256}))}:{}),
      sessionId:continued.sessionId,priorTurnId:continued.priorTurnId}:sent?.segment?{segment:sent.segment}:undefined;
    if(continued?.sameSegmentMaterial===true&&(!/^round-[1-9]\d*\/impact-material-[1-9]\d*$/.test(key)||
       continued.seat!=='impact'||continued.segment!==(sent?.segment??0)+1||
       returned&&(!returned.proof.sameSegmentMaterial||returned.proof.originals['source-continuation.json']?.sha256!==continued.interruptedCaptureSha256)))
      throw Error('formal_resume_original_changed');
    if(verification&&returned&&(returned.proof.captureSegment!==continued!.segment||
        returned.proof.followupSha256!==continued!.followupSha256||
        returned.proof.originals['source-continuation.json']?.sha256!==continued!.interruptedCaptureSha256||
        (chain.length>1||chain[0]?.standalone)&&canonical(returned.proof.verificationContinuations)!==canonical(dispatch!.verificationContinuations)))
      throw Error('formal_resume_original_changed');
    const firstPeer=key.endsWith('/impact-initial')&&returned?.proof.firstPeer;
    if(firstPeer){
      const summary=JSON.parse(this.bytes(returned.proof.originals['source-continuation.json'].sha256).toString());
      if(!continued||hash(canonical(summary))!==continued.interruptedCaptureSha256||continued.segment!==chain.length||summary.operation!==id||summary.next!==key||
         chain.length>1&&canonical(returned.proof.peerContinuations)!==canonical(dispatch?.peerContinuations)||
         summary.sessionId!==continued.sessionId||summary.inputSha256!==prepared.stage.inputSha256||
         canonical(firstPeer)!==canonical(summary.firstPeer))throw Error('formal_resume_original_changed');
    }
    const effective=opening?{...prepared.stage,authorityIntent:opening.authorityIntent,budgetIntent:opening.authorityIntent}:prepared.stage;
    return {stage:effective as FormalStage,dispatched:!!sent,returned:returned??null,...(dispatch?{dispatch}:{}),
      ...(firstPeer?{firstPeer}:{})};
  }
  originalReviewContinuation(id:string,key:string){
    const marker=this.stage(id,key).returned?.proof.originals['source-continuation.json'];
    if(!marker)throw Error('formal_resume_original_changed');
    const bytes=this.bytes(marker.sha256);
    if(bytes.length!==marker.bytes)throw Error('formal_resume_original_changed');
    return bytes;
  }
  originalStageInputIncludes(id:string,key:string,match:(input:Row)=>boolean){
    const {stage,returned}=this.stage(id,key);
    if(!returned)return false;
    const stdin=this.bytes(returned.proof.originals[returned.proof.followupSha256?'interrupted-stdin.ndjson':'stdin.ndjson'].sha256);
    const input=originalCodexStageInput(stdin,stage);
    if(!input)return false;
    const request=this.fixed(id).request;
    if(request.nativePrimaryLocalEvidence&&/\/correctness-material-[1-9]\d*$/.test(key)){
      const ref=returned.proof.originals[primaryReviewPageFile];
      if(!ref)throw new Error('formal_primary_page_original_changed');
      return match(attachedPrimaryReviewPage(stage,input,this.bytes(ref.sha256)));
    }
    if(!request.nativePrimaryWorkspace)return match(input);
    return input.rolePolicy?.source==='adopted_workflow'&&typeof input.rolePolicy.text==='string'&&
      hash(input.rolePolicy.text)===stage.systemSha256&&!!input.taskAndEvidence&&match(input.taskAndEvidence);
  }
  prepareStage(id:string,stage:FormalStage){return this.transaction(()=>{
    this.mode();validateFormalCandidate(stage.candidate);if(!exactKeys(stage,['key','role','candidate','inputSha256','systemSha256','materialSha256','actorRole','directory','authorityIntent','budgetIntent','action','authorization','resources'])||!/^round-[1-9]\d*\/(?:review|repair-scope|refutation-review|fact|synthesis-[0-3]|(?:fact|impact)-[0-3](?:-part-[2-4])?|(?:correctness|impact)-(?:initial|exchange|final|material-[1-9]\d*)|test-[1-9]\d*|fix(?:-supplement)?)$/.test(stage.key)||!isAuthorityDigest(stage.inputSha256)||!isAuthorityDigest(stage.systemSha256)||!isAuthorityDigest(stage.materialSha256)||!['background','receiver','implementer'].includes(stage.actorRole)||!isAuthorityDigest(stage.action.formalWorkSha256)||!['reviewer','verifier_fact','verifier_impact','test','fix'].includes(stage.role)||!Array.isArray(stage.resources)||stage.resources.length>16||stage.resources.some(r=>r.operation!==id||r.authorityIntent!==stage.budgetIntent||r.actionSha256!==hash(canonical(stage.action))))throw new Error('formal_stage_binding_invalid');
    const f=this.fixed(id);
    if(stage.action.projectFiles&&(!f.request.workflowReview||!f.request.project.projectFiles||stage.actorRole!=='implementer'||
       !sameFormalCandidate(stage.candidate,f.request.candidate)||stage.action.item!==f.request.item||stage.action.repository!==stage.candidate.repository||
       stage.action.target!==stage.candidate.target||stage.action.candidate?.H!==stage.candidate.H||stage.action.candidate.B!==stage.candidate.B||
       stage.resources.some(r=>r.role!==stage.actorRole)||
       !(stage.role==='fix'&&stage.action.action==='implement'&&stage.authorization===f.request.authorization.implement||
         (f.request.candidateMaterialOnly||f.request.historicalWorkRevalidation===true)&&stage.role==='test'&&stage.action.action==='test'&&stage.authorization===f.request.authorization.test)))throw new Error('formal_project_delegation_required');
    if(!f.request.workflowReview&&/\/(?:fix-supplement|fact-[0-3]|(?:fact|impact)-[0-3]-part-[2-4]|(?:correctness|impact)-(?:initial|exchange|final|material-[1-9]\d*))$/.test(stage.key))throw new Error('formal_stage_binding_invalid');
    if(f.request.workflowReview&&!stage.key.startsWith('round-'+this.executionRound(f)+'/'))throw new Error('formal_original_round_replaced');
    const opened=f.events.find(e=>e.kind==='formal_review_verified_repair_opened');
    if(stage.role==='fix'&&f.request.workflowReview)this.checkedRepairScope(id);
    if(opened&&stage.role!=='fix'&&stage.key!=='round-'+this.executionRound(f)+'/repair-scope')
      throw new Error('formal_local_repair_only');
    if(stage.key.endsWith('/repair-scope')&&(!f.request.workflowReview||stage.role!=='reviewer'||stage.action.action!=='receive'))
      throw new Error('formal_repair_scope_unverified');
    const correction=f.events.find(e=>e.kind==='formal_review_verification_correction_opened')?.data;
    if(correction&&stage.key!==correction.key){
      const prior=this.stage(id,correction.key);
      if(!prior.returned||!prior.dispatch?.verificationCorrection)throw Error('formal_verification_correction_unverified');
    }
    const old=f.events.find(e=>e.kind==='formal_review_stage_prepared'&&e.data.stage.key===stage.key);if(old){if(canonical(old.data.stage)!==canonical(stage))throw new Error('formal_stage_input_is_fixed');return this.stage(id,stage.key);}
    this.check(id);if((f.request.workflowReview||stage.action.action==='receive')&&stage.action.formalWorkSha256!==this.workSha256(f))throw new Error('formal_work_binding_changed');if(f.events.some(e=>e.kind==='formal_review_resource_phase_completed'&&e.data.authorityIntent===stage.budgetIntent))throw new Error('formal_original_resource_phase_ended');if(this.db.prepare("SELECT 1 FROM meta WHERE key LIKE 'resource-ledger:%'").get()&&!stage.resources.length)throw new Error('formal_resource_binding_required');if(f.events.filter(e=>e.kind==='formal_review_stage_prepared').length>=128)throw new Error('formal_stage_bound');
    this.event('stage_prepared',id,{stage,planSha256:hash(canonical(stage)),resourceRequests:stage.resources.map(resourceRequestHash)});
    return this.stage(id,stage.key);
  });}
  check(id:string,observations?:OwnerObservation[]){return this.checkOperation(id,observations,false);}
  private checkOperation(id:string,observations:OwnerObservation[]|undefined,monitor:boolean){
    this.mode();const f=this.fixed(id),op=this.operation(id),claim=this.db.prepare('SELECT * FROM claims WHERE operation=?').get(id) as Row|undefined;
    if(f.events.some(e=>e.kind==='formal_review_stopped')||this.ancestorsStopped(f.request)||
       this.terminalEvent(f)||this.currentGap(f)||f.events.some(e=>e.kind==='formal_review_candidate_cancelled')||
       op.status!=='running'||!claim||claim.generation!==op.generation)throw new Error('formal_original_execution_stopped_or_unknown');
    const source=this.source(f.registration.item);
    if(!source.current&&!(monitor&&source.observationPending)||source.prerequisites.length||source.packet!==op.packet||source.candidate.H!==f.request.candidate.H||
       source.candidate.B!==f.request.candidate.B||source.candidate.targetRef!==f.request.candidate.target)
      throw new Error('formal_candidate_no_longer_current');
    assertIntegrationMaterial(f.request,source);
    this.requirements(f.request,f.registration.scope,f.registration.item,observations);
    if(this.db.prepare("SELECT 1 FROM controls WHERE scope=? AND kind='investment' AND stopped=1").get(f.registration.scope.id))
      throw new Error('formal_new_investment_stopped');
    return f;
  }
  checkStage(id:string,key:string,observations:OwnerObservation[],effect?:()=>void){return this.transaction(()=>this.checkStageValue(id,key,observations,effect));}
  // No callback, submission or write capability is exposed by this check.
  observeSentReview(id:string,key:string,observations:OwnerObservation[]){
    this.transaction(()=>{this.checkStageValue(id,key,observations,undefined,true);});
  }
  private checkStageValue(id:string,key:string,observations:OwnerObservation[],effect?:()=>void,monitor=false){
    const f=this.checkOperation(id,undefined,monitor);
    if(f.request.workflowReview&&!key.startsWith('round-'+this.executionRound(f)+'/'))throw new Error('formal_original_round_replaced');
    const s=this.stage(id,key);
    if(monitor&&(!f.request.workflowReview||!s.dispatched||s.returned||effect||
       !['reviewer','verifier_impact'].includes(s.stage.role)||s.stage.action.action!=='receive'))
      throw new Error('formal_original_sent_review_required');
    const action=monitor?this.authority.observeReservedReview(s.stage.authorityIntent,observations):
      this.authority.refreshReservedAction(s.stage.authorityIntent,observations);
    if(s.returned&&s.stage.role!=='fix'||f.events.some(e=>e.kind==='formal_review_resource_phase_completed'&&e.data.authorityIntent===s.stage.budgetIntent)||canonical(action.request)!==canonical(s.stage.action)||action.authorization!==s.stage.authorization||action.role!==s.stage.actorRole||(action.executionKind==='fixture')!==(f.request.executionKind==='fixture'))throw new Error('formal_exact_stage_authority_required');for(const request of s.stage.resources)this.resources().requireHeldForExecution(resourceRequestHash(request),id,s.stage.budgetIntent);effect?.();return s;
  }
  continueInterruptedFix<T>(id:string,observations:OwnerObservation[],proof:FixContinuation,effect:()=>T){
    assertFixContinuation(proof);
    return this.transaction(()=>{
      const {stage,dispatched,returned}=this.checkStageValue(id,proof.key,observations);
      const state=this.state(id),decision=this.checkedRepairDecision(id);
      const original=this.stage(id,'round-'+state.executionRound+'/correctness-initial').returned?.proof.native;
      if(!state.canResumeInterruptedFix||!decision||!dispatched||returned||proof.operation!==id||
         stage.role!=='fix'||stage.action.action!=='implement'||stage.inputSha256!==proof.inputSha256||
         stage.authorization!==state.request.authorization.implement||proof.sessionId!==original?.sessionId||
         proof.previousInputSha256!==(state.fixContinuation?.followupSha256??stage.inputSha256)||
         state.fixContinuations.some((c:FixContinuation)=>c.priorTurnId===proof.priorTurnId||c.followupSha256===proof.followupSha256||
           c.leaseGeneration!==proof.leaseGeneration||c.interruptedCaptureSha256===proof.interruptedCaptureSha256)||
         decision.scope.publication!==false||hash(canonical(decision.scope))!==proof.scopeSha256)
        throw new Error('formal_fix_original_effect_unverified');
      this.event('fix_continued',id,proof);
      return effect();
    });
  }
  continueInterruptedPage<T>(id:string,key:string,observations:OwnerObservation[],proof:ConfirmedPageContinuation,effect:()=>T,segment?:number){
    checkPageContinuation(proof);
    return this.transaction(()=>{
      const current=this.checkStageValue(id,key,observations),f=this.fixed(id);
      const peerInitial=key.endsWith('/impact-initial');
      const correction=f.events.find(e=>e.kind==='formal_review_verification_correction_opened'&&e.data.key===key)?.data.source;
      if(correction&&(proof.seat!=='impact'||segment!==correction.segment||proof.followupSha256!==correction.followupSha256||
         proof.sessionId!==correction.sessionId||proof.priorTurnId!==correction.priorTurnId||
         proof.inputSha256!==correction.formerInputSha256))throw Error('formal_verification_correction_unverified');
      const verification=!correction&&!!impactExchangeStage(key)&&proof.seat==='impact';
      const previous=verification?current.dispatch?.verificationContinuations:
        peerInitial?current.dispatch?.peerContinuations:current.dispatch?.initialContinuations;
      const resuming=!!previous&&(verification?segment===current.dispatch!.segment!+1:
        (peerInitial||key.endsWith('/correctness-initial'))&&segment===previous.length+1&&
        f.events.filter(e=>e.kind==='formal_review_stage_prepared'&&e.data.stage.key.startsWith('round-'+this.executionRound(f)+'/')).length===(peerInitial?2:1))&&
        previous.length<initialResumeLimit&&proof.sessionId===previous.at(-1)?.sessionId&&
        proof.previousInputSha256===previous.at(-1)?.followupSha256&&
        !previous.some(p=>p.followupSha256===proof.followupSha256||!peerInitial&&!verification&&p.priorTurnId===proof.priorTurnId||
          p.interruptedCaptureSha256===proof.interruptedCaptureSha256);
      const peer=proof.seat==='impact'&&current.stage.role==='verifier_impact'&&formalPeerIsAgy(f.request)&&
        !!f.request.agyLocalEvidence&&(key.endsWith('/impact-material-1')||!!impactExchangeStage(key)||
          proof.sameSegmentMaterial===true&&/\/impact-material-[1-9]\d*$/.test(key)&&segment===(current.dispatch?.segment??0)+1||
          peerInitial&&(segment===1||resuming)&&f.events.filter(e=>e.kind==='formal_review_stage_prepared'&&
            e.data.stage.key.startsWith('round-'+this.executionRound(f)+'/')).length===2);
      if(!current.dispatched||current.returned||!peer&&current.stage.role!=='reviewer'||current.stage.action.action!=='receive'||
         current.stage.resources.length||!f.request.workflowReview||!f.request.nativePrimaryWorkspace||
         !peer&&!factStage(key)&&!/^round-[1-9]\d*\/correctness-(?:initial|material-[1-9]\d*|exchange)$/.test(key)||
         proof.operation!==id||proof.key!==key||proof.inputSha256!==current.stage.inputSha256||
         !resuming&&f.events.some(e=>e.kind==='formal_review_page_continued'&&e.data.key===key)||
         (key.endsWith('/correctness-initial')&&segment!==1&&!resuming))
        throw new Error('formal_original_sent_or_unknown_no_resend');
      this.event('page_continued',id,segment?{...proof,segment}:proof);
      return effect();
    });
  }
  dispatched(id:string,key:string,observations:OwnerObservation[]){return this.transaction(()=>{const s=this.checkStageValue(id,key,observations);if(s.dispatched)throw new Error('formal_original_sent_or_unknown_no_resend');this.event('stage_dispatched',id,{key,inputSha256:s.stage.inputSha256});return this.stage(id,key);});}
  effect<T>(id:string,key:string,observations:OwnerObservation[],effect:()=>T,firstInput=false,segment?:number):T{return this.transaction(()=>{const s=this.checkStageValue(id,key,observations);if(firstInput){if(s.dispatched)throw new Error('formal_original_sent_or_unknown_no_resend');this.event('stage_dispatched',id,{key,inputSha256:s.stage.inputSha256,...(segment?{segment}:{})});}return effect();});}
  returned(id:string,key:string,result:Row,proof:Row,originals:Record<string,Buffer>){return this.transaction(()=>{const refs:Row={};if(!Object.keys(originals).length||Object.keys(originals).length>20)throw new Error('formal_original_capture_required');for(const [name,bytes] of Object.entries(originals)){const sha256=hash(bytes);this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(sha256,bytes);if(this.bytes(sha256).length!==bytes.length)throw new Error('formal_original_capture_changed');refs[name]={sha256,bytes:bytes.length};}proof={...proof,originals:refs};const s=this.stage(id,key),request=this.fixed(id).request;
    const role=s.stage.role==='fix'?(request.workflowReview?'reviewer':'verifier_fact'):s.stage.role;
    if(!s.dispatched||proof.inputSha256!==s.stage.inputSha256||proof.systemSha256!==s.stage.systemSha256||!sameFormalCandidate(proof.candidate,s.stage.candidate)||proof.completeCapture!==true||proof.role!==role||proof.executionKind!==request.executionKind)throw new Error('formal_complete_original_capture_required');
    if(request.nativePrimaryLocalEvidence&&(/\/correctness-material-[1-9]\d*$/.test(key)||key.endsWith('/correctness-exchange')||
       key.endsWith('/correctness-initial')||factStage(key)&&proof.followupSha256)){
      const continued=this.fixed(id).events.findLast(e=>e.kind==='formal_review_page_continued'&&e.data.key===key)?.data;
      const chain=s.dispatch?.initialContinuations;
      if(chain&&chain.length>1){
        if(proof.captureSegment!==chain.length||!proof.initialContinuations||canonical(proof.initialContinuations)!==canonical(chain)||
           chain.some((c,i)=>{
             const wire=originals[i===chain.length-1?'stdin.ndjson':'interrupted-stdin-'+(i+1)+'.ndjson'];
             const body=wire&&originalCodexStageInput(wire,{...s.stage,inputSha256:c.followupSha256})?.taskAndEvidence;
             return body?.phase!=='continue-interrupted-initial'||body.previousTurnId!==c.priorTurnId||
               body.originalInputSha256!==s.stage.inputSha256||proof.native?.turnId===c.priorTurnId;
           }))throw Error('formal_resume_original_changed');
      }else if(proof.initialContinuations!==undefined)throw Error('formal_resume_original_changed');
      if(continued&&(proof.native?.sessionId!==continued.sessionId||proof.native?.turnId===continued.priorTurnId||
          proof.followupSha256!==continued.followupSha256||
          !originalCodexStageInput(originals['stdin.ndjson']!,{...s.stage,inputSha256:continued.followupSha256})))
        throw new Error('formal_resume_original_changed');
      if(!continued&&proof.followupSha256!==undefined)throw new Error('formal_resume_original_changed');
      const saved=continued?originals['interrupted-stdin.ndjson']:originals['stdin.ndjson'];
      const input=originalCodexStageInput(saved!,s.stage);
      if(factStage(key)){
        if(!continued||!input?.taskAndEvidence?.batch?.sha256||input.taskAndEvidence.batch.sha256!==result.batchSha256)
          throw new Error('formal_resume_original_changed');
      }else if(key.endsWith('/correctness-initial')){
        if(continued&&input?.taskAndEvidence?.phase!=='independent-initial')throw new Error('formal_resume_original_changed');
      }else if(key.endsWith('/correctness-exchange')){
        if(!input||input.taskAndEvidence?.phase!=='initial-report-exchange')throw new Error('formal_resume_original_changed');
      }else attachedPrimaryReviewPage(s.stage,input,originals[primaryReviewPageFile]!);
    }
    if(request.workflowReview&&s.stage.role==='verifier_impact'){
      if(!formalPeerNative(request,proof.native)||!request.peerMode&&!refs['prompt-boundaries.ndjson'])
        throw new Error('formal_original_impact_capture_unbound');
      if(formalPeerIsAgy(request)){
        const continued=this.fixed(id).events.findLast(e=>e.kind==='formal_review_page_continued'&&e.data.key===key)?.data;
        if(!s.dispatch?.verificationCorrection&&this.fixed(id).events.some(e=>
             e.kind==='formal_review_verification_correction_opened'&&e.data.key===key))throw Error('formal_verification_correction_unverified');
        if(continued&&(continued.seat!=='impact'||proof.native.sessionId!==continued.sessionId||
           proof.followupSha256!==continued.followupSha256||!originals['interrupted-stdin.ndjson']||
           !originals['interrupted-stdin.ndjson'].toString().trimEnd().split('\n').some(line=>{
             const m=JSON.parse(line);
             return m.method==='session/prompt'&&m.params.sessionId===continued.sessionId&&
               hash(m.params.prompt[0].text)===s.stage.inputSha256;
           }))||!continued&&proof.followupSha256!==undefined)throw new Error('formal_resume_original_changed');
        if(!!proof.sameSegmentMaterial!==(continued?.sameSegmentMaterial===true))throw Error('formal_resume_original_changed');
        if(continued?.sameSegmentMaterial){
          const previous=originals['interrupted-stdin.ndjson']!.toString().trim().split('\n').map(line=>JSON.parse(line))
            .findLast(m=>m.method==='session/prompt');
          const saved=previous.params.prompt[0].text;
          const wire=originals['stdin.ndjson']!.toString().trim().split('\n').map(line=>JSON.parse(line)).filter(m=>m.method==='session/prompt');
          const source=JSON.parse(saved),body=JSON.parse(wire[0].params.prompt[0].text);
          if(continued.segment!==proof.captureSegment||wire.length!==1||
             refs['source-continuation.json']?.sha256!==continued.interruptedCaptureSha256||
             previous.params.sessionId!==continued.sessionId||String(previous.id)!==continued.priorTurnId||hash(saved)!==s.stage.inputSha256||
             source.taskAndEvidence?.phase!=='fixed-review-material'||canonical(body)!==canonical({...source,
               taskAndEvidence:{...source.taskAndEvidence,phase:'continue-interrupted-material',
                 originalInputSha256:s.stage.inputSha256,instructions:body.taskAndEvidence.instructions}}))
            throw Error('formal_resume_original_changed');
        }
        if(continued&&key.endsWith('/impact-initial')){
          const info=proof.firstPeer,summary=JSON.parse(originals['source-continuation.json']!.toString());
          if(!info||hash(canonical(summary))!==continued.interruptedCaptureSha256||info.reason!=='formal_agy_permission_interrupted'||canonical(summary.firstPeer)!==canonical(info)||
             continued.segment!==s.dispatch?.peerContinuations?.length||proof.captureSegment!==continued.segment||
             summary.operation!==id||summary.next!==key||
             summary.sessionId!==continued.sessionId||summary.inputSha256!==s.stage.inputSha256)
            throw Error('formal_resume_original_changed');
          const verified=verifyInterruptedInitialPeer(request.directory,dispatchedReviewStage(s),info.proof,info.lane);
          const chain=s.dispatch!.peerContinuations!;
          if(chain.length>1&&canonical(proof.peerContinuations)!==canonical(chain)||chain.some((c,i)=>{
            const name='interrupted-stdin'+(i?'-'+i:'')+'.ndjson';
            const previous=info.lane.history?.prior?.[i]??info.lane.files;
            return !refs[name]||refs[name].sha256!==previous['stdin.ndjson']?.sha256||
              verified.requestIds&&String(verified.requestIds[i])!==c.priorTurnId||
              verified.inputs&&hash(verified.inputs[i]!)!==(i?chain[i-1]!.followupSha256:s.stage.inputSha256);
          }))throw Error('formal_resume_original_changed');
          const source=JSON.parse(verified.input);
          const prompt=originals['stdin.ndjson']!.toString().trim().split('\n').map(line=>JSON.parse(line)).find(x=>x.method==='session/prompt');
          const follow=JSON.parse(prompt.params.prompt[0].text);
          const body=follow.taskAndEvidence;
          if(body?.phase!=='continue-interrupted-initial'||body.originalInputSha256!==s.stage.inputSha256||
             canonical({...source,taskAndEvidence:{...source.taskAndEvidence,phase:body.phase,instructions:body.instructions,
               originalInputSha256:s.stage.inputSha256,
               ...(chain.length>1?{previousInputSha256:chain.at(-2)!.followupSha256}:{})}})!==canonical(follow)||
             verified.sessionId!==continued.sessionId||String(verified.requestId)!==continued.priorTurnId||
             hash(verified.input)!==s.stage.inputSha256||verified.attachmentSha256!==refs['agy-review-input.json']?.sha256)
             throw Error('formal_resume_original_changed');
        }else if(proof.firstPeer!==undefined)throw Error('formal_resume_original_changed');
        if(continued&&impactExchangeStage(key)){
          const attachment=JSON.parse(originals['agy-review-input.json']!.toString());
          const correction=s.dispatch?.verificationCorrection;
          if(correction){
            const text=(wire:Buffer)=>wire.toString().trim().split('\n').map(x=>JSON.parse(x))
              .findLast(x=>x.method==='session/prompt').params.prompt[0].text;
            const rejected=originals['rejected-verification.json']!,prior=originals['interrupted-stdin.ndjson']!;
            if(hash(rejected)!==correction.invalidFinalSha256||hash(prior)!==correction.files['stdin.ndjson']?.sha256||
               hash(originals['source-continuation.json']!)!==correction.interruptedCaptureSha256||
               proof.captureSegment!==correction.segment||canonical(proof.verificationCorrection)!==canonical(correction)||
               canonical(correctedVerification(text(prior),rejected.toString(),originals['agy-review-input.json']!,
                 text(originals['stdin.ndjson']!),result.finalText))!==canonical(result.report))
              throw Error('formal_verification_correction_unverified');
          }else if(proof.verificationCorrection)throw Error('formal_verification_correction_unverified');
          const chain=s.dispatch?.verificationContinuations;
          if(chain){
            const summary=JSON.parse(originals['source-continuation.json']!.toString());
            if(hash(canonical(summary))!==continued.interruptedCaptureSha256||summary.operation!==id||
               summary.next!==key||summary.sessionId!==continued.sessionId||summary.inputSha256!==s.stage.inputSha256||
               proof.captureSegment!==continued.segment||
               (summary.partialVerifications?.length??0)!==chain.length-1||
               (chain.length>1||chain[0]?.standalone)&&canonical(proof.verificationContinuations)!==canonical(chain))throw Error('formal_resume_original_changed');
            const read=(name:string)=>originals[name]!.toString().trim().split('\n').map(line=>JSON.parse(line)).filter(x=>x.method==='session/prompt');
            const original=JSON.parse(read('interrupted-stdin.ndjson').at(-1).params.prompt[0].text);
            for(const [i,c] of chain.entries()){
              const name='interrupted-stdin'+(i?'-'+i:'')+'.ndjson',prior=read(name).at(-1);
              const snapshot=i?summary.partialVerifications[i-1]:summary.cancelled;
              const turns=read(i+1===chain.length?'stdin.ndjson':'interrupted-stdin-'+(i+1)+'.ndjson');
              const wire=turns[0].params.prompt[0].text,envelope=JSON.parse(wire),task=envelope.taskAndEvidence;
              if(turns.length!==1||String(prior.id)!==c.priorTurnId||prior.params.sessionId!==c.sessionId||
                 hash(prior.params.prompt[0].text)!==(i?chain[i-1]!.followupSha256:s.stage.inputSha256)||
                 hash(wire)!==c.followupSha256||turns[0].params.sessionId!==c.sessionId||
                 c.standalone&&hash(canonical(snapshot.files))!==c.interruptedFilesSha256||
                 snapshot?.requestId!==prior.id||canonical(snapshot.files['stdin.ndjson'])!==canonical(refs[name])||
                 i>0&&(!/^[a-f0-9]{64}$/.test(task.partialSha256)||snapshot.partialSha256!==task.partialSha256)||
                 canonical(envelope)!==canonical({...original,taskAndEvidence:{...original.taskAndEvidence,
                   phase:'continue-interrupted-verification',originalInputSha256:s.stage.inputSha256,instructions:task.instructions,
                   ...(i?{previousInputSha256:chain[i-1]!.followupSha256,partialSha256:task.partialSha256}:{})}}))
                throw Error('formal_resume_original_changed');
            }
          }
          if(!attachment.batch?.sha256||attachment.batch.sha256!==result.report?.batchSha256)
            throw new Error('formal_resume_original_changed');
        }
        verifyFormalAgyPeer(request,continued?{...s.stage,inputSha256:continued.followupSha256}:s.stage,proof.native,originals,result.finalText);
        const prefix='round-'+this.executionRound(this.fixed(id))+'/',primary=this.stage(id,prefix+'correctness-initial').returned?.proof.native;
        const first=key===prefix+'impact-initial'?proof.native:this.stage(id,prefix+'impact-initial').returned?.proof.native;
        if(!primary||!first||proof.native.sessionId===primary.sessionId||proof.native.sessionId!==first.sessionId)
          throw new Error('formal_peer_session_not_distinct');
      }
      if(request.peerMode){
        verifyFormalCodexPeer(request,s.stage,proof.native,originals);
        const prefix='round-'+this.executionRound(this.fixed(id))+'/',primary=this.stage(id,prefix+'correctness-initial').returned?.proof.native;
        const first=key===prefix+'impact-initial'?proof.native:this.stage(id,prefix+'impact-initial').returned?.proof.native;
        if(!primary||!first||proof.native.sessionId===primary.sessionId||proof.native.threadId===primary.threadId||
           proof.native.sessionId!==first.sessionId||proof.native.threadId!==first.threadId)
          throw new Error('formal_peer_session_not_distinct');
      }
    }
    if(s.stage.role==='fix'&&request.workflowReview){
      const scope=this.checkedRepairScope(id);
      if(scope){
        const chain=this.state(id).fixContinuations,continued=chain.at(-1);
        if(continued){
          if(!request.nativePrimaryWorkspace||!originals['interrupted-stdin.ndjson']||!originals['implementation-resume.json']||
             proof.followupSha256!==continued.followupSha256||
             hash(originals['source-continuation.json']!)!==hash(canonical(continued)))
            throw new Error('formal_fix_original_effect_unverified');
          for(const [i,c] of chain.entries()){
            const stdin=originals[i===chain.length-1?'stdin.ndjson':'interrupted-stdin-'+(i+1)+'.ndjson'];
            const body=stdin&&originalCodexStageInput(stdin,{...s.stage,inputSha256:c.followupSha256})?.taskAndEvidence;
            if(c.key!==key||c.inputSha256!==s.stage.inputSha256||proof.native?.sessionId!==c.sessionId||
               proof.native.turnId===c.priorTurnId||hash(canonical(scope))!==c.scopeSha256||
               (c.previousInputSha256??s.stage.inputSha256)!==(i?chain[i-1]!.followupSha256:s.stage.inputSha256)||
               body?.stage!=='continue-interrupted-repair'||body.originalInputSha256!==s.stage.inputSha256||
               body.previousTurnId!==c.priorTurnId||body.treeSha256!==c.treeSha256||body.indexSha256!==c.indexSha256||
               canonical(body.repairScope)!==canonical(scope))throw new Error('formal_fix_original_effect_unverified');
          }
        }else if(proof.followupSha256)throw new Error('formal_fix_original_effect_unverified');
        const saved=originalCodexStageInput(originals[continued?'interrupted-stdin.ndjson':'stdin.ndjson']!,s.stage);
        const input=request.nativePrimaryWorkspace?saved?.taskAndEvidence:saved;
        if(input?.stage!=='authorized-repair'||canonical(input.repairScope)!==canonical(scope))
          throw new Error('formal_repair_scope_unverified');
      }
      const original=this.stage(id,'round-'+this.executionRound(this.fixed(id))+'/correctness-initial').returned?.proof.native;
      if(!original||proof.native?.company!=='OpenAI'||proof.native.sessionId!==original.sessionId||proof.native.threadId!==original.threadId)throw new Error('formal_original_reviewer_context_changed');
    }
    const value={key,result,proof};if(s.returned){if(canonical(s.returned)!==canonical(value))throw new Error('formal_original_result_is_fixed');return s.returned;}this.event('stage_returned',id,value);return value;});}
  recordCaptureGap(id:string,gap:FormalCaptureGap){return this.transaction(()=>{
    const f=this.fixed(id),state=this.state(id),prefix='round-'+gap.round+'/';
    if(state.captureGap){
      if(canonical(state.captureGap)!==canonical(gap))throw new Error('formal_capture_gap_changed');
      return;
    }
    if(!f.request.workflowReview||gap.peerMode!==f.request.peerMode||gap.round!==this.executionRound(f)||state.terminal)
      throw new Error('formal_capture_gap_unbound');
    const stages=(state.stages as ReturnType<FormalReviews['stage']>[]).filter(s=>s.stage.key.startsWith(prefix));
    const dispatched=stages.filter(s=>s.dispatched&&s.stage.role!=='test');
    const unmatched=dispatched.filter(s=>!s.returned).map(s=>s.stage.key);
    const nativeUnsent=gap.reason==='formal_original_native_input_unsent';
    const agyInterrupted=gap.reason==='formal_agy_permission_interrupted'||gap.reason==='formal_agy_prompt_interrupted';
    if(canonical(unmatched)!==canonical(gap.unretainedStage?[gap.unretainedStage]:[])||
       gap.unretainedStage&&!agyInterrupted&&!['formal_review_capture_retention_limit','native_provider_subscription_quota_exhausted',
         'formal_original_native_turn_interrupted','formal_primary_response_format_invalid','formal_agy_response_format_invalid','formal_agy_response_missing','native_model_cyber_policy_refused','native_model_refused'].includes(gap.reason)||
       gap.unsentStage&&((gap.reason!=='formal_review_capture_budget'&&!nativeUnsent)||!stages.some(s=>s.stage.key===gap.unsentStage&&!s.dispatched)))
      throw new Error('formal_capture_gap_unbound');
    if(nativeUnsent){
      const stage=this.unstartedReviewer(f.request,stages),lane=gap.lanes[0];
      if(!state.canCheckUnstarted||!state.canCheckInterruptedReview||!f.request.nativePrimaryWorkspace||!stage||
         stage.key!==gap.unsentStage||gap.lanes.length!==1||lane?.role!=='reviewer'||
         stage.resources.some(resource=>{
           const resources=this.resources(),digest=resourceRequestHash(resource);
           return !resources.unclaimedForCancellation(digest,id,stage.authorityIntent,true)&&
             !resources.currentHeldForCancellation(digest,id,stage.authorityIntent);
         }))
        throw new Error('formal_capture_gap_unbound');
      const executable=f.request.aiSelections?.reviewer?.executable??f.request.config.codexExecutable;
      const workspace=join(f.request.directory,gap.round===f.request.round?'project':'project-round-'+gap.round,'workspace');
      const proof=proveUnsentFormalReviewer(stage,f.request.directory,f.request.executionKind,executable,workspace);
      if(lane.sessionId!==proof.sessionId||canonical(lane.files)!==canonical(proof.files))throw new Error('formal_capture_gap_unbound');
    }
    if(gap.reason==='native_provider_subscription_quota_exhausted'){
      if(f.request.nativePeerWorkspace!==true||!gap.unretainedStage||
         !dispatched.some(s=>s.stage.key===gap.unretainedStage&&s.stage.role==='verifier_impact')||
         !Number.isSafeInteger(gap.failedPeerPrompt)||gap.failedPeerPrompt!<1)
        throw new Error('formal_capture_gap_unbound');
      verifyCaptureGap(f.request.directory,gap);
    }else if(gap.failedPeerPrompt!==undefined)throw new Error('formal_capture_gap_unbound');
    const primaryInvalid=gap.reason==='formal_primary_response_format_invalid';
    if(agyInterrupted||primaryInvalid||['formal_original_native_turn_interrupted','native_model_cyber_policy_refused'].includes(gap.reason)){
      const eligible=primaryInvalid?state.canCheckInvalidPrimary&&!gap.interruptedReadback:gap.reason==='native_model_cyber_policy_refused'?
        state.canCheckRefusedReview&&!gap.interruptedReadback:state.canCheckInterruptedReview&&!!gap.interruptedReadback;
      const endedStage=stages.find(s=>s.stage.key===gap.unretainedStage);
      const material=endedStage?.stage.key.startsWith(prefix+'correctness-material-')||
        (primaryInvalid||gap.reason==='native_model_cyber_policy_refused')&&endedStage?.stage.role==='reviewer'&&endedStage.stage.key!==prefix+'correctness-initial';
      if(primaryInvalid&&endedStage){
        const prior=dispatched.filter(s=>s.stage.role==='reviewer'&&s.returned)
          .map(s=>({stage:s.stage,proof:s.returned!.proof as Parameters<typeof retainReturnedReviewLane>[1]}));
        const workspace=join(f.request.directory,gap.round===f.request.round?'project':'project-round-'+gap.round,'workspace');
        const original=proveInvalidFormalReview(f.request.directory,dispatchedReviewStage(endedStage),workspace,
          f.request.aiSelections?.reviewer?.executable??f.request.config.codexExecutable,prior);
        if(canonical(original.lane)!==canonical(gap.lanes[0]))throw new Error('formal_capture_gap_unbound');
      }
      if(material&&endedStage){
        const retained=(role:'reviewer'|'verifier_impact')=>dispatched.filter(s=>s.stage.role===role&&s.returned)
          .map(s=>({stage:s.stage,proof:s.returned!.proof as Parameters<typeof retainReturnedReviewLane>[1]}));
        const peers=retained('verifier_impact'),earlier=retained('reviewer');
        if(!['formal_original_native_turn_interrupted','formal_primary_response_format_invalid','native_model_cyber_policy_refused'].includes(gap.reason)||!formalPeerIsAgy(f.request)||!gap.lanes[0]||
           !peers.length||canonical(retainReturnedAgyInitial(f.request.directory,peers[0]!,peers.slice(1)))!==canonical(gap.lanes[1]))
          throw new Error('formal_capture_gap_unbound');
        checkMaterialPrefix(f.request.directory,dispatchedReviewStage(endedStage),earlier,gap.lanes[0]);
        for(const {stage} of [...earlier.slice(1),endedStage]){
          const previous=dispatched.find(row=>row.stage.key===stage.key)!;
          const segment=previous.returned?reviewSegment(previous,stages):pendingReviewSegment(dispatchedReviewStage(previous),
            dispatched.filter(row=>row.stage.role==='reviewer'&&row.returned));
          const receipt=previous.returned?.proof;
          const resumed=receipt?.followupSha256??previous.dispatch?.followupSha256;
          const stdin=readFileSync(join(reviewSegmentPath(earlier[0]!.stage.directory,segment-Number(!!resumed)),'stdin.ndjson'));
          const wire=originalCodexStageInput(stdin,stage);
          if(!wire)throw new Error('formal_capture_gap_unbound');
          if(stage.key.startsWith(prefix+'correctness-material-')&&wire?.taskAndEvidence?.originalInput)
            attachedPrimaryReviewPage(stage,wire,readFileSync(join(stage.directory,primaryReviewPageFile)));
        }
      }
      const completeLanes=material||endedStage?.stage.role==='verifier_impact'?['reviewer','verifier_impact']:['reviewer'];
      if(!eligible||!endedStage||!endedStage.dispatched||endedStage.returned||
         agyInterrupted&&(!formalPeerIsAgy(f.request)||endedStage.stage.role!=='verifier_impact')||
         gap.reason==='formal_agy_prompt_interrupted'&&f.request.agyLocalEvidence&&!gap.lanes[1]?.files['agy-review-input.json']||
         canonical(gap.lanes.map(lane=>lane.role))!==canonical(completeLanes))
        throw new Error('formal_capture_gap_unbound');
      verifyCaptureGap(f.request.directory,gap);
    }else if(gap.interruptedReadback)throw new Error('formal_capture_gap_unbound');
    if(['formal_agy_response_format_invalid','formal_agy_response_missing','native_model_refused'].includes(gap.reason)){
      const current=stages.find(s=>s.stage.key===gap.unretainedStage);
      const stage=current&&dispatchedReviewStage(current);
      const lane=gap.lanes[1];
      const eligible=gap.reason==='native_model_refused'?state.canCheckAgyRefusal:state.canCheckInvalidAgy;
      if(!eligible||!stage||stage.role!=='verifier_impact'||!lane||
         canonical(gap.lanes.map(x=>x.role))!==canonical(['reviewer','verifier_impact']))throw new Error('formal_capture_gap_unbound');
      const retained=(role:'reviewer'|'verifier_impact')=>dispatched
        .filter(s=>s.stage.role===role&&s.returned).map(s=>({stage:s.stage,proof:s.returned!.proof as Parameters<typeof retainReturnedReviewLane>[1]}));
      const primary=retained('reviewer'),last=primary.pop();
      if(!last||canonical(retainReturnedReviewLane(last.stage,last.proof,primary))!==canonical(gap.lanes[0]))
        throw new Error('formal_capture_gap_unbound');
      const closed=readClosedAgyReplyWithoutJudgment(f.request,stage,lane,retained('verifier_impact'));
      if(closed.reason!==gap.reason||canonical(closed.attachment)!==canonical(gap.latePeerAttachment))throw new Error('formal_capture_gap_unbound');
      verifyCaptureGap(f.request.directory,gap);
    }else if(gap.latePeerAttachment)throw new Error('formal_capture_gap_unbound');
    for(const role of ['reviewer','verifier_impact'] as const){
      const owned=gap.lanes.filter(lane=>lane.role===role),inputs=dispatched.filter(s=>
        (s.stage.role==='verifier_impact'?'verifier_impact':'reviewer')===role).map(s=>s.stage.inputSha256);
      if(owned.length>1||canonical(owned[0]?.inputs??[])!==canonical(inputs))throw new Error('formal_capture_gap_unbound');
    }
    this.event('capture_gap',id,gap);
  });}
  // Owner-side only. A model, a project file and a review result have no
  // route to this action. Revoking the original operation also stops its use.
  private creditApproval(f:ReturnType<FormalReviews['fixed']>,id:string){
    // Reopening an ended review must not reactivate its earlier cost consent.
    const last=f.events.findLast(e=>e.kind==='formal_review_existing_credits_approved'||e.kind==='formal_review_terminal');
    if(last?.kind!=='formal_review_existing_credits_approved')return;
    const saved=last.data as ExistingCreditApproval;
    if(saved.round!==this.executionRound(f)||
       f.events.some(e=>e.kind==='formal_review_stopped')||this.ancestorsStopped(f.request))return;
    checkExistingCreditApproval(saved,id,this.executionRound(f),
      {...f.request,workSha256:this.workSha256(f)} as FormalFrozenRequest,saved.route);
    return saved;
  }
  existingCreditApproval(id:string){return this.creditApproval(this.fixed(id),id);}
  authorizeExistingCredits(id:string,decision:ExistingCreditApproval,confirmed:boolean){
    return this.transaction(()=>{
      const f=this.fixed(id),s=this.state(id),r=f.request;
      const stages=s.stages.filter((v:Row)=>v.stage.key.startsWith('round-'+s.executionRound+'/'));
      // Consent can precede the first dispatch or be recorded between turns.
      // Only a sent turn with no result needs the interrupted-page checks.
      const beforeFirst=s.phase==='prepared'&&stages.every((v:Row)=>!v.dispatched&&!v.returned);
      const waiting=s.phase==='waiting'&&(s.canResumeReviewPage||
        stages.every((v:Row,i:number)=>v.dispatched?!!v.returned:!v.returned&&i===stages.length-1));
      if(confirmed!==true||r.executionKind!=='native_capture'||!r.workflowReview||!r.nativePrimaryWorkspace||
         r.peerMode||!s.holdsTarget||s.terminal||s.stopped||s.captureGap||s.candidateCancelling||
         !beforeFirst&&!waiting||s.stages.some((v:Row)=>v.stage.role==='fix'))
        throw Error('formal_existing_credit_scope_changed');
      this.check(id);
      checkExistingCreditApproval(decision,id,this.executionRound(f),
        {...r,workSha256:this.workSha256(f)} as FormalFrozenRequest,decision.route);
      const original=this.creditApproval(f,id);
      if(original&&canonical(original)!==canonical(decision))throw Error('formal_existing_credit_scope_changed');
      if(!original)this.event('existing_credits_approved',id,decision);
      const saved=this.existingCreditApproval(id);
      if(!saved||canonical(saved)!==canonical(decision))throw Error('formal_existing_credit_scope_changed');
      return saved;
    });
  }
  // A billing read is separate from progress. It never replaces a waiting
  // stage, an authority observation or a verification receipt.
  subscriptionObserved(id:string,receipt:Awaited<ReturnType<typeof import('./formal-subscription.js').observeFormalSubscription>>['receipt']){
    this.transaction(()=>{
      const f=this.checkOperation(id,undefined,false);
      if(receipt.operation!==id||receipt.workSha256!==this.workSha256(f)||receipt.modelInputs!==0||f.request.executionKind!=='native_capture'||
         !receipt.ref.path.startsWith(f.request.directory+'/subscription-'))throw Error('formal_subscription_original_unverified');
      if(receipt.existingCreditsApprovalSha256){
        const approved=this.creditApproval(f,id);
        if(!approved||hash(canonical(approved))!==receipt.existingCreditsApprovalSha256||receipt.creditLimitVerified)
          throw Error('formal_existing_credit_scope_changed');
      }
      this.event('subscription_observed',id,receipt);
    });
  }
  progress(id:string,phase:string,detail:Row){return this.transaction(()=>{this.fixed(id);this.event('progress',id,{phase,detail});});}
  stop(id:string){return this.transaction(()=>{this.fixed(id);this.event('stopped',id,{source:'explicit_user_stop',originalsRetained:true});return this.state(id);});}
  private fixClosureBinding(id:string,validation:FormalFixValidation){
    const f=this.fixed(id),op=this.operation(id),stage=this.stage(id,validation.stage),report=this.stage(id,validation.reportStage);
    if(!f.request.workflowReview||!this.ownsTarget(op)||validation.round!==this.executionRound(f)||
       !validation.stage.startsWith('round-'+validation.round+'/')||stage.stage.role!=='fix'||!stage.dispatched||
       !stage.returned||report.stage.role!=='fix'||!report.dispatched||report.returned?.result.decision!=='repaired'||
       stage.returned.proof.native.sessionId!==report.returned.proof.native.sessionId||stage.stage.materialSha256!==f.request.material.sha256||
       !sameFormalCandidate(stage.stage.candidate,f.request.candidate))throw new Error('formal_fix_original_effect_unverified');
    return {f,op,stage};
  }
  recordFailedFix(id:string,validation:FormalFixValidation){return this.transaction(()=>{
    const {f,op}=this.fixClosureBinding(id,validation),value={generation:op.generation,validation};
    const old=f.events.find(e=>e.kind==='formal_review_fix_failed');
    if(this.terminalEvent(f)||old&&canonical(old.data)!==canonical(value))
      throw new Error('formal_fix_original_effect_unverified');
    if(!old)this.event('fix_failed',id,value);
  });}
  completeFixWorkspaceRelease(id:string,proof:FormalFixClosureProof){return this.transaction(()=>{
    requireFormalFixClosure(proof);
    const state=this.state(id),release=state.fixWorkspaceRelease,result=state.terminal?.result;
    if(!release||!result||canonical(release.record)!==canonical(proof.record)||!state.resourcesSettled)
      throw new Error('formal_fix_original_effect_unverified');
    if(state.fixWorkspaceReleased)return state;
    const {op}=this.fixClosureBinding(id,release.record.validation);
    if(release.generation!==op.generation||op.result.formalReview.resultSha256!==hash(canonical(result)))
      throw new Error('formal_fix_original_effect_unverified');
    proof.check(result.status);
    this.event('fix_workspace_released',id,{generation:op.generation,lease:release.record.validation.lease});
    this.update(id,{...op.result.formalReview,phase:result.status,controllerReturned:true},true);
    return this.state(id);
  });}
  finish(id:string,result:Row,closure?:FormalFixClosureProof){return this.transaction(()=>{const f=this.fixed(id);let checked:ReturnType<FormalReviews['state']>|undefined;
    const limited=f.events.some(e=>e.kind==='formal_review_verified_repair_opened'||
      e.kind==='formal_review_stage_prepared'&&e.data.stage.key.endsWith('/repair-scope'));
    if(limited&&result.fix&&(!closure||canonical(result.repairScope)!==canonical(this.checkedRepairScope(id))))
      throw new Error('formal_repair_scope_unverified');
    if(limited&&!['needs_evidence','fix_validation_failed','owner_decision'].includes(result.status))
      throw new Error('formal_local_repair_only');
    if(result.status==='pass'){
    if(f.request.material?.reviewPages&&!f.request.workflowReview)throw new Error('formal_legacy_paged_material_unsupported');
    if(f.request.material?.reviewPages&&result.verifiedPageQueue!==(f.request.pageQueue??2))throw new Error('formal_paged_material_coverage_unverified');
    this.check(id);const review=this.stage(id,result.reviewKey);if(review.stage.role!=='reviewer'||!review.returned||!sameFormalCandidate(review.stage.candidate,result.candidate)||validateFormalReview(review.returned.result,review.stage.candidate.H,review.stage.materialSha256).verdict!=='PASS')throw new Error('formal_pass_requires_its_complete_reviewer');
    if(f.request.workflowReview){
      const marker=formalPeerSummary(f.request);
      if((marker&&canonical(result.formalPeer)!==canonical(marker))||
         !this.closedReviewEvidence(result,[this.stage(id,result.reviewKey),this.stage(id,result.peerReviewKey)],f.request))
        throw new Error('formal_dual_terminal_capture_missing');
      const prefix='round-'+this.executionRound(f)+'/',a=this.stage(id,prefix+'correctness-initial'),b=this.stage(id,prefix+'impact-initial');
      const peer=this.stage(id,result.peerReviewKey),suffix=result.reviewKey===prefix+'correctness-exchange'?'exchange':result.reviewKey===prefix+'correctness-final'?'final':null;
      if(!suffix||result.peerReviewKey!==prefix+'impact-'+suffix||peer.stage.role!=='verifier_impact'||!peer.returned||
        !sameFormalCandidate(peer.stage.candidate,result.candidate)||
        review.returned.proof.native.company!=='OpenAI'||!formalPeerNative(f.request,peer.returned.proof.native)||
        !formalPeerNative(f.request,b.returned?.proof.native)||
        !a.returned||!b.returned||review.returned.proof.native.sessionId!==a.returned.proof.native.sessionId||
        peer.returned.proof.native.sessionId!==b.returned.proof.native.sessionId||a.returned.proof.native.sessionId===b.returned.proof.native.sessionId||
        marker&&(a.stage.systemSha256===b.stage.systemSha256||review.returned.proof.native.threadId!==a.returned.proof.native.threadId||
          peer.returned.proof.native.threadId!==b.returned.proof.native.threadId||a.returned.proof.native.threadId===b.returned.proof.native.threadId)||
        validateFormalReview(peer.returned.result.report,peer.stage.candidate.H,peer.stage.materialSha256).verdict!=='PASS')throw new Error('formal_pass_requires_two_complete_original_reviewers');
      checked=this.state(id);
      if(!this.resolvedReviewFindings(result,checked.stages,f))
        throw new Error('formal_dual_blocking_findings_unresolved');
    }
  }const old=this.terminalEvent(f);if(old){if(canonical(old.data.result)!==canonical(result))throw new Error('formal_terminal_is_fixed');return this.state(id);}const gap=this.currentGap(f);
    if(gap&&(result.status!=='needs_evidence'||result.reason!==gap.reason||canonical(result.captureGap)!==canonical(gap)))throw new Error('formal_capture_gap_unbound');
    if(gap&&['formal_agy_response_format_invalid','formal_agy_response_missing','native_model_refused'].includes(gap.reason)){
      const lane=gap.lanes[1];
      if(!lane||!gap.unretainedStage)throw new Error('formal_capture_gap_unbound');
      const previous=this.state(id).stages.filter((s:Row)=>s.stage.key.startsWith('round-'+gap.round+'/')&&
        s.stage.role==='verifier_impact'&&s.returned).map((s:Row)=>({stage:s.stage,proof:s.returned.proof}));
      if(readClosedAgyReplyWithoutJudgment(f.request,dispatchedReviewStage(this.stage(id,gap.unretainedStage)),lane,previous).reason!==gap.reason)
        throw new Error('formal_capture_gap_unbound');
    }
    if(f.events.some(e=>e.kind==='formal_review_stage_dispatched'&&e.data.key!==gap?.unretainedStage&&!f.events.some(r=>r.kind==='formal_review_stage_returned'&&r.data.key===e.data.key)))throw new Error('formal_original_stage_unknown');
    if(!(checked??this.state(id)).resourcesSettled)throw new Error('formal_original_resource_outcome_unknown');
    const failed=f.events.find(e=>e.kind==='formal_review_fix_failed')?.data;
    if(closure){
      requireFormalFixClosure(closure);
      const {op}=this.fixClosureBinding(id,closure.record.validation);
      if(result.status==='fix_validation_failed'){
        if((failed?failed.generation!==op.generation||canonical(failed.validation)!==canonical(closure.record.validation):
           !closure.record.recoveryOriginals)||closure.record.H!==f.request.candidate.H||
           result.reason!==formalFixFailureReason(closure.record.validation))
          throw new Error('formal_fix_original_effect_unverified');
      }else if(closure.record.validation.preservedIndexSha256){
        const follow=this.stage(id,closure.record.validation.stage).returned?.result;
        if(failed||!closure.record.recoveryOriginals||closure.record.H!==f.request.candidate.H||
           result.status!==(follow?.decision==='needs_owner'?'owner_decision':'needs_evidence')||
           canonical(result.report)!==canonical(follow)||result.fix||
           result.preservedRepair?.treeSha256!==closure.record.validation.treeSha256||
           result.preservedRepair.indexSha256!==closure.record.validation.preservedIndexSha256)
          throw new Error('formal_fix_original_effect_unverified');
      }else if(failed||(limited?result.status!=='needs_evidence'||!result.repairScope||result.repairScope.publication!==false:
          result.status!=='awaiting_publication')||closure.record.H!==result.fix?.H1||
         closure.record.validation.treeSha256!==result.fix?.tested.candidateTreeSha256)throw new Error('formal_fix_original_effect_unverified');
      closure.check();
      if(result.status==='fix_validation_failed'&&!failed)
        this.event('fix_failed',id,{generation:op.generation,validation:closure.record.validation});
      this.event('fix_workspace_release',id,{generation:op.generation,record:closure.record});
    }else if(failed||result.status==='fix_validation_failed')throw new Error('formal_fix_original_effect_unverified');
    this.event('terminal',id,{result});
    this.update(id,{...this.operation(id).result.formalReview,phase:closure?'workspace_release_pending':result.status,
      controllerReturned:!closure,resultSha256:this.blob(result)},!closure);
    return this.state(id);});}
  hasCurrentCandidateVerification(entry:string,item:string,packet:number){
    const selected=this.db.prepare('SELECT report_hash FROM packets WHERE id=? AND item=?').get(packet,item) as Row|undefined;
    return !!selected&&this.forEntry(entry).some(s=>s.item===item&&s.terminal?.result.status==='candidate_material_recorded'&&
      s.resourcesSettled&&s.terminal.result.reportSha256===selected.report_hash&&
      s.stages[0]?.returned?.result.reportSha256===selected.report_hash);
  }
  candidateContinuation(id:string,packet:Packet,currentPacket:number,item:string){
    const f=this.fixed(id),op=this.operation(id),s=this.state(id);
    if(f.request.candidateMaterialOnly!==true||op.item!==item||op.packet!==f.registration.packet||op.status!=='complete'||
       s.terminal?.result.status!=='candidate_material_recorded'||!s.resourcesSettled)
      throw new Error('formal_original_candidate_continuation_required');
    const stage=s.stages[0],original=this.db.prepare('SELECT manifest_hash,report_hash,context_hash FROM packets WHERE id=? AND item=?').get(op.packet,item) as Row;
    if(!original||original.manifest_hash!==packet.manifestHash||original.context_hash!==packet.contextHash||
       !stage?.returned||stage.stage.role!=='test'||stage.stage.inputSha256!==packet.manifestHash||
       s.terminal.result.reportSha256!==packet.reportHash||stage.returned.result.reportSha256!==packet.reportHash||
       stage.returned.result.run!==packet.summary.reportId||!stage.returned.proof.evidenceIndexSha256||
       canonical(packet.context.scope)!==canonical(f.registration.scope)||packet.candidate.H!==f.request.candidate.H||
       packet.candidate.B!==f.request.candidate.B||packet.candidate.targetRef!==f.request.candidate.target||
       packet.candidate.repository.toLowerCase()!==f.request.candidate.repository.toLowerCase()||packet.candidate.pr!==f.request.candidate.pr)
      throw new Error('formal_original_candidate_continuation_changed');
    const current=this.db.prepare('SELECT manifest_hash,report_hash,context_hash FROM packets WHERE id=? AND item=?').get(currentPacket,item) as Row|undefined;
    if(!current||current.manifest_hash!==original.manifest_hash||current.context_hash!==original.context_hash)
      throw new Error('formal_original_candidate_continuation_changed');
    if(current.report_hash===packet.reportHash)return true;
    // A prior runtime could finish before importing. Follow only source-only
    // packet replacements that left the registered verification bytes intact.
    const previous=this.db.prepare("SELECT json_extract(data,'$.previousPacket') AS packet FROM events WHERE kind='source_material_packet' AND object=? AND json_extract(data,'$.packet')=?");
    let predecessor=currentPacket;
    while(predecessor>op.packet){
      const row=previous.get(item,predecessor) as Row|undefined;
      if(!row||!Number.isSafeInteger(row.packet)||row.packet>=predecessor)break;
      predecessor=row.packet;
    }
    if(predecessor!==op.packet||current.report_hash!==original.report_hash||
       this.db.prepare('SELECT 1 FROM claims WHERE target=?').get(op.target))
      throw new Error('formal_original_candidate_continuation_required');
    return true;
  }
  sourceForReviewRecords(id:string){const f=this.fixed(id),state=this.state(id),published=f.events.find(e=>e.kind==='formal_review_publication_verified')?.data??null;if(published){const original=JSON.parse(this.bytes(published.captureSha256).toString()),records=original.records.map((r:Row)=>({...r,body:Buffer.from(r.bodyBase64,'base64')})),result=interpretEventSource(original.profile,original.pr,records,original.transportGap,original.knownPublished);if(canonical(result)!==canonical(original.result)||!result.complete||result.candidate?.H!==state.terminal?.result.fix?.H1||!records.filter((r:Row)=>r.kind==='pr').every((r:Row)=>JSON.parse(r.body.toString()).body?.includes(state.terminal!.result.fix.publicRecord)))throw new Error('formal_publication_original_changed');}return {candidate:f.request.candidate,context:{scope:f.registration.scope},state,published};}
  admitPublication(id:string,observation:EventSourceObservation,profile:EventProfile){return this.transaction(()=>{const f=this.fixed(id),s=this.state(id),fix=s.terminal?.result.fix;if(s.stopped||s.holdsTarget||s.terminal?.result.status!=='awaiting_publication'||!fix?.testCandidateBinding||fix.H1===f.request.candidate.H)throw new Error('formal_completed_fix_required');requireEventSource(observation,profile,f.request.candidate.pr);const c=observation.result.candidate;if(!observation.result.complete||!c||c.repository.toLowerCase()!==f.request.candidate.repository.toLowerCase()||c.H!==fix.H1||c.B!==f.request.candidate.B||c.targetRef!==f.request.candidate.target||!observation.records.filter(r=>r.kind==='pr').every(r=>JSON.parse(r.body.toString()).body?.includes(fix.publicRecord)))throw new Error('formal_remote_fix_and_record_not_verified');const capture={...observation,profile,records:observation.records.map(({body,...r})=>({...r,bodyBase64:body.toString('base64')}))},value={H:fix.H1,beforeH:f.request.candidate.H,recordSha256:fix.recordSha256,captureSha256:this.blob(capture),observedAt:observation.observedAt};const old=f.events.find(e=>e.kind==='formal_review_publication_verified');if(old){if(old.data.H!==value.H||old.data.recordSha256!==value.recordSha256)throw new Error('formal_publication_is_fixed');return old.data;}this.event('publication_verified',id,value);return value;});}
  resourceGate(action:Row,request:ResourceRequest){const f=this.fixed(request.operation),entry=f.events.find(e=>e.kind==='formal_review_stage_prepared'&&e.data.stage.authorityIntent===request.authorityIntent),s=entry?this.stage(request.operation,entry.data.stage.key):null;if(!s||s.dispatched||s.returned||action.role!==s.stage.actorRole||canonical(s.stage.action)!==canonical(action.request)||!s.stage.resources.some(r=>resourceRequestHash(r)===resourceRequestHash(request)))throw new Error('formal_resource_exact_consumer_required');this.check(request.operation);return {key:s.stage.key,planSha256:hash(canonical(s.stage)),authorityIntent:s.stage.authorityIntent};}
  completeResourcePhase(id:string,authorityIntent:string,endedDualRound?:number){return this.transaction(()=>{
    const f=this.fixed(id),old=f.events.find(e=>e.kind==='formal_review_resource_phase_completed'&&e.data.authorityIntent===authorityIntent);if(old)return old.data;
    const stages=f.events.filter(e=>e.kind==='formal_review_stage_prepared').map(e=>this.stage(id,e.data.stage.key))
      .filter(s=>s.stage.budgetIntent===authorityIntent);
    const dispatched=stages.filter(s=>s.dispatched),returned=dispatched.filter(s=>s.returned);
    const gap=this.currentGap(f);
    if((!dispatched.length&&(!gap||!stages.length))||dispatched.some(s=>!s.returned&&s.stage.key!==gap?.unretainedStage)||
       (endedDualRound===undefined?dispatched.length!==stages.length:!f.request.workflowReview||
        endedDualRound!==this.executionRound(f)||stages.some(s=>!s.stage.key.startsWith('round-'+endedDualRound+'/')||s.stage.role==='fix'&&!gap)))
      throw new Error('formal_original_resource_outcome_unknown');
    const value={authorityIntent,keys:returned.map(s=>s.stage.key),originals:returned.map(s=>({key:s.stage.key,returnedSha256:this.blob(s.returned!)})),
      ...(endedDualRound===undefined?{}:{unsentKeys:stages.filter(s=>!s.dispatched).map(s=>s.stage.key)}),
      ...(gap?{captureGapSha256:this.blob(gap),...(dispatched.length!==returned.length?{unretainedStage:gap.unretainedStage}:{})}:{})};
    this.event('resource_phase_completed',id,value);return value;
  });}
  outcome(operation:string,action:Row,forSettlement=false):ResourceOutcome{
    const f=this.fixed(operation);
    if(f.events.some(e=>e.kind==='formal_review_candidate_cancelled')){
      const stage=this.stage(operation,'round-'+f.request.round+'/test-1').stage;
      if(stage.budgetIntent!==action.requestId||canonical(stage.action)!==canonical(action.request))
        throw new Error('formal_original_resource_outcome_unknown');
      const cancellation=this.candidateCancellation(operation,forSettlement);
      return {state:'cancelled',executionKind:f.request.executionKind==='fixture'?'fixture':'external',
        source:'verified_formal_review_capture',proof:Buffer.from(canonical({operation,authorityIntent:action.requestId,cancellation}))};
    }
    const end=f.events.find(e=>e.kind==='formal_review_resource_phase_completed'&&e.data.authorityIntent===action.requestId)?.data;if(!end)throw new Error('formal_original_resource_outcome_unknown');
    const gap=end.captureGapSha256?f.events.find(e=>e.kind==='formal_review_capture_gap'&&hash(canonical(e.data))===end.captureGapSha256)?.data:undefined;
    if(end.captureGapSha256&&(!gap||hash(canonical(gap))!==end.captureGapSha256||end.unretainedStage&&
      this.stage(operation,end.unretainedStage).stage.budgetIntent!==action.requestId&&
      !f.events.some(e=>e.kind==='formal_review_stage_prepared'&&e.data.stage.key===end.unretainedStage&&
        e.data.stage.budgetIntent===action.requestId)))throw new Error('formal_original_resource_outcome_unknown');
    if(gap&&forSettlement)verifyCaptureGap(f.request.directory,gap);
    const stages=end.keys.map((key:string)=>this.stage(operation,key));if(!stages.length&&!gap||stages.some((s:ReturnType<FormalReviews['stage']>,i:number)=>!s.returned||s.stage.budgetIntent!==action.requestId||hash(canonical(s.returned))!==end.originals[i].returnedSha256))throw new Error('formal_original_resource_outcome_unknown');
    return {state:stages.length||end.unretainedStage?'completed':'cancelled',executionKind:f.request.executionKind==='fixture'?'fixture':'external',source:'verified_formal_review_capture',proof:Buffer.from(canonical({operation,authorityIntent:action.requestId,end,...(gap?{gap}:{stages:stages.map((s:ReturnType<FormalReviews['stage']>)=>s.returned)})}))};
  }
}
