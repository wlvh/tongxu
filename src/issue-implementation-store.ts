import {assertWorkCurrent} from './project-work-current.js';
import {checkSupplementSetups,requireValidationFailure,assertValidationClosure,validValidationCorrectionDirectory,checkCorrectionBootstraps,captureCorrectionBootstrap,type CorrectionBootstrapAttempt,type CorrectionBootstrapBinding,type CorrectionBootstrapEvidence,type ValidationFailureProof} from './implementation-validation.js';
import {requireFirstSendProof,type FirstSendOrigin,type FirstSendProof,type ImplementationSourceRefusal} from './implementation-first-send.js';
import type {DatabaseSync} from 'node:sqlite';
import {readFileSync,existsSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {requireEndedHostProof,assertEndedHostCurrent,endedNativeTimeout,hostFailureCheckKind,type HostFailureCheckKind,type EndedHostFailureProof} from './implementation-readonly-failure.js';
import {rejectedEditKind,rejectedEditReason} from './implementation-rejected-edit.js';
import {canonical} from './comparison.js';
import {hash} from './snapshot.js';
import {now} from './contract.js';
import type {AuthorityRecords} from './authority-store.js';
import type {OwnerObservation} from './authority-source.js';
import type {TaskRecords} from './task-store.js';
import type {ResourceRecords,ResourceOutcome} from './resource-store.js';
import {resourceRequestHash,type ResourceRequest} from './resource-contract.js';
import type {ImplementationRequest} from './issue-implementation.js';
import {supplementOwnerDecision,type SupplementRecoveryReference} from './implementation-ai.js';
import type {ImplementationOwnerTarget} from './implementation-owner-feedback.js';
type Row=Record<string,any>;
// Older readers rejected all test effects before inspecting their evidence.
function blocksHostFailureCheck(e:Row,native=false){return e.data?.permanent&&(native?e.kind==='issue_implementation_native_timeout_check_rejected'&&e.data.reason!=='executor_rpc_timeout':e.kind==='issue_implementation_rejected_edit_check_rejected'||e.kind==='issue_implementation_readonly_check_rejected'&&e.data.reason!=='implementation_readonly_project_test_effect_unreconciled');}
type ValidationCorrectionReference={failureSha256:string;inputSha256:string;definition:Row;nativeDirectory:string};

// Older shadow evaluators must not finish an active implementation or release
// its claim. Completion is admitted only by this consumer's exact terminal
// record, in the same transaction as the operation update.
export const implementationOperationGuard=`CREATE TRIGGER issue_implementation_operation_guard BEFORE UPDATE ON operations
WHEN json_type(OLD.result,'$.implementation')='object' AND (NEW.status!='running' OR NEW.result!=OLD.result)
AND NOT EXISTS(SELECT 1 FROM events WHERE kind='issue_implementation_operation_admitted' AND object=OLD.id AND json_extract(data,'$.value.resultSha256') IS NOT NULL AND json_extract(data,'$.value.resultSha256')=json_extract(NEW.result,'$.implementation.recordSha256') AND json_extract(data,'$.value.status')=NEW.status)
BEGIN SELECT RAISE(ABORT,'original_issue_implementation_consumer_required'); END`;

/** Bind initial implementation to the existing task, operation, authority,
 * resources and blobs. This is not another queue or permission source. */
export class IssueImplementations {
  constructor(private db:DatabaseSync,private transaction:<T>(f:()=>T)=>T,private tasks:TaskRecords,private authority:AuthorityRecords,private resources:()=>ResourceRecords,private begin:(task:string,run:string)=>Row){}
  private mode(){
    const old=this.db.prepare("SELECT sql FROM sqlite_schema WHERE name='issue_implementation_operation_guard'").get() as Row|undefined;
    if(!old){if(this.db.prepare("SELECT 1 FROM events WHERE kind='issue_implementation_registered'").get())throw new Error('implementation_consumer_guard_missing');this.db.exec(implementationOperationGuard);}
    else if(old.sql!==implementationOperationGuard)throw new Error('implementation_consumer_guard_changed');
  }
  private bytes(sha:string){const row=this.db.prepare('SELECT bytes FROM blobs WHERE hash=?').get(sha) as Row|undefined,b=row&&Buffer.from(row.bytes);if(!b||hash(b)!==sha)throw new Error('implementation_original_changed');return b;}
  private blob(value:unknown){const b=Buffer.from(canonical(value)),sha=hash(b);this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(sha,b);this.bytes(sha);return sha;}
  private event(kind:string,object:string,value:Row){const sha256=this.blob(value);this.db.prepare('INSERT INTO events(kind,object,data,observed_at) VALUES(?,?,?,?)').run('issue_implementation_'+kind,object,canonical({value,sha256}),now());}
  private events(object:string):Row[]{return (this.db.prepare("SELECT * FROM events WHERE object=? AND kind LIKE 'issue_implementation_%' ORDER BY id").all(object) as Row[]).map(row=>{const e=JSON.parse(row.data);if(canonical(e.value)!==this.bytes(e.sha256).toString())throw new Error('implementation_history_changed');return {...row,data:e.value};});}
  private key(source:string,id:string){return 'issue-implementation:'+hash(canonical([source,id]));}
  private fixed(source:string,id:string){
    const events=this.events(this.key(source,id)),registered=events.find(e=>e.kind==='issue_implementation_registered')?.data;
    if(!registered)throw new Error('implementation_request_not_registered');
    const request=JSON.parse(this.bytes(registered.requestSha256).toString()) as ImplementationRequest;
    if(request.id!==id||request.task!==registered.task)throw new Error('implementation_request_identity_changed');
    const selected=events.find(e=>e.kind==='issue_implementation_prepared')?.data,terminal=events.find(e=>e.kind==='issue_implementation_terminal')?.data;
    return {events,registered,request,selected,terminal,dispatched:events.some(e=>e.kind==='issue_implementation_dispatched')};
  }
  register(source:string,request:ImplementationRequest){return this.transaction(()=>{
    this.mode();const key=this.key(source,request.id),old=this.events(key).find(e=>e.kind==='issue_implementation_registered')?.data;
    if(old){if(old.requestSha256!==hash(canonical(request)))throw new Error('implementation_request_id_is_fixed');return this.state(source,request.id);}
    const pending=(this.db.prepare("SELECT object,data FROM events WHERE kind='issue_implementation_registered'").all() as Row[]).filter(e=>JSON.parse(e.data).value.source===source);
    if(pending.length>=32)throw new Error('implementation_request_bound');
    for(const entry of pending){const record=JSON.parse(entry.data).value,prior=this.fixed(source,record.id);if(!prior.terminal)throw new Error('implementation_original_responsibility_pending');for(const resource of prior.selected?.resourceRequests??[]){const state=this.terminalResource(source,record.id,resource);if(state&&!['prepared_not_sent','refused'].includes(state.state)&&!this.resources().settledOutcome(resource))throw new Error('implementation_original_resources_unresolved');}}
    const current=this.tasks.current(request.task);
    if(current.manifest.candidate.H!==request.workspaceRequest.candidate.H)throw new Error('implementation_fixed_commit_required');
    this.event('registered',key,{source,id:request.id,task:request.task,packet:current.packet,fingerprint:current.fingerprint,requestSha256:this.blob(request)});
    return this.state(source,request.id);
  });}
  bind(source:string,id:string,plan:Row){return this.transaction(()=>{
    this.mode();if(plan.currentCheck)assertWorkCurrent(plan.currentCheck);const f=this.fixed(source,id);if(f.selected){if(f.selected.inputPlanSha256!==hash(canonical(plan)))throw new Error('implementation_prepared_plan_is_fixed');return this.state(source,id);}
    if(f.terminal)throw new Error('implementation_request_ended');
    if(f.events.some(e=>e.kind==='issue_implementation_stopped'))throw new Error('implementation_stopped');
    const op=this.begin(f.request.task,'issue-implementation:'+id);
    if(!op.operation||op.status!=='running'||op.duplicate)throw new Error(op.blocked?.[0]??'implementation_original_operation_unavailable');
    const resourceRequestDefinitions=(plan.budgets??[]).map((budget:Row)=>({schemaVersion:1,ledgerId:budget.ledgerId,repository:plan.actions[budget.action].repository,operation:op.operation,authorityIntent:budget.action==='test'?plan.testIntent:plan.implementIntent,resourceRef:budget.resourceRef,unit:budget.unit,quantity:budget.quantity,role:'implementer',actionSha256:hash(canonical(plan.actions[budget.action]))}));
    const resourceRequests=resourceRequestDefinitions.map((request:ResourceRequest)=>resourceRequestHash(request)),compiled={...plan,resourceRequests,resourceRequestDefinitions};
    this.event('prepared',this.key(source,id),{operation:op.operation,inputPlanSha256:hash(canonical(plan)),plan:compiled,implementIntent:plan.implementIntent,testIntent:plan.testIntent,resourceRequests});
    this.updateOperation(op.operation,{source,id,phase:'resources_pending',requestSha256:f.registered.requestSha256,implementIntent:plan.implementIntent,testIntent:plan.testIntent,resourceRequests,controllerReturned:false});
    return this.state(source,id);
  });}
  private updateOperation(operation:string,value:Row,terminal=false){
    const op=this.db.prepare('SELECT * FROM operations WHERE id=?').get(operation) as Row,result=JSON.parse(op.result??'{}')??{},record=Object.fromEntries(Object.entries(value).filter(([key])=>key!=='recordSha256')),recordSha256=this.blob(record),implementation={...record,recordSha256};
    this.event('operation_admitted',operation,{resultSha256:recordSha256,status:terminal?'complete':'running'});
    this.db.prepare('UPDATE operations SET status=?,result=?,finished_at=? WHERE id=?').run(terminal?'complete':'running',canonical({...result,implementation}),terminal?now():null,operation);
    if(terminal)this.db.prepare('DELETE FROM claims WHERE operation=? AND generation=?').run(operation,op.generation);
  }
  check(source:string,id:string,observations:OwnerObservation[],effect?:()=>void){return this.transaction(()=>this.checkValue(source,id,observations,effect));}
  checkInWriteTransaction(source:string,id:string,observations:OwnerObservation[],effect:()=>void){
    if(!this.db.isTransaction)throw new Error('implementation_dispatch_transaction_required');
    return this.checkValue(source,id,observations,effect);
  }
  original(source:string,id:string){return this.fixed(source,id).request;}
  findState(source:string,id:string){
    const recorded=this.db.prepare("SELECT 1 FROM events WHERE object=? AND kind LIKE 'issue_implementation_%' LIMIT 1").get(this.key(source,id));
    return recorded?this.state(source,id):null;
  }
  unsent(source:string,id:string,observations:OwnerObservation[]){return this.transaction(()=>{
    if(this.fixed(source,id).dispatched)throw new Error('implementation_sent_or_unknown_never_resend');
    return this.checkValue(source,id,observations);
  });}
  private checkValue(source:string,id:string,observations:OwnerObservation[],effect?:()=>void){
    this.mode();
    const f=this.fixed(source,id),s=f.selected;
    if(s?.plan.currentCheck)assertWorkCurrent(s.plan.currentCheck);
    if(!s||f.terminal)throw new Error('implementation_request_not_active');
    if(f.events.some(e=>e.kind==='issue_implementation_stopped'))throw new Error('implementation_stopped');
    const owner=f.request.continuation?this.fixed(source,f.request.continuation.originalTarget.requestId):f,consent=owner.events.find(e=>e.kind==='issue_implementation_definition_consent')?.data;
    if(consent){const contents=this.authority.baselineContents(consent.baseline);if(contents.adoption!==f.request.adoptedScope.adoption)throw new Error('work_validation_material_consent_changed');this.authority.acceptedBaseline(consent.baseline,contents.material.map(({name,sha256})=>({name,sha256})),observations);}
    const current=this.tasks.current(f.request.task),op=this.db.prepare('SELECT * FROM operations WHERE id=?').get(s.operation) as Row,claim=this.db.prepare('SELECT * FROM claims WHERE operation=?').get(s.operation) as Row;
    if(!op||op.status!=='running'||!claim||claim.generation!==op.generation||current.packet!==f.registered.packet||current.fingerprint!==f.registered.fingerprint)throw new Error('implementation_original_binding_changed');
    if(this.db.prepare("SELECT 1 FROM controls WHERE scope=? AND kind IN ('implementation','investment') AND stopped=1").get(current.context.scope.id))throw new Error('implementation_stopped');
    for(const [kind,intent] of [['implement',s.implementIntent],['test',s.testIntent]]){
      const action=this.authority.refreshReservedAction(intent,observations),expected=s.plan.actions[kind];
      if(action.adoption!==f.request.adoptedScope.adoption||action.request.scopeBodySha256!==f.request.adoptedScope.bodySha256||action.role!=='implementer'||canonical(action.request)!==canonical(expected)||(action.executionKind==='fixture')!==(s.plan.executionKind==='fixture'))throw new Error('implementation_exact_authority_required');
    }
    for(const request of s.resourceRequests as string[]){const r=this.resources().status(request);this.resources().requireHeldForExecution(request,s.operation,r.request.authorityIntent);}
    if(this.db.prepare("SELECT 1 FROM meta WHERE key LIKE 'resource-ledger:%'").get()&&!s.resourceRequests.length)throw new Error('implementation_resource_binding_required');
    effect?.();return {operation:s.operation};
  }
  dispatch(source:string,id:string,observations:OwnerObservation[]){return this.transaction(()=>{
    const f=this.fixed(source,id);if(f.dispatched)throw new Error('implementation_sent_or_unknown_never_resend');
    this.checkValue(source,id,observations);this.recordDispatch(source,id,f.selected!.operation);
  });}
  private recordDispatch(source:string,id:string,operation:string){
    this.event('dispatched',this.key(source,id),{operation,newNativeContext:true,nativeSessionResumed:false});
    this.updateOperation(operation,{...this.operation(operation),phase:'active_or_unknown'});
  }
  firstSendCandidate(source:string,id:string,allowOwnerFailure=false){
    const f=this.fixed(source,id),dispatches=f.events.filter(e=>e.kind==='issue_implementation_dispatched');
    const checkpoint=f.events.find(e=>e.kind==='issue_implementation_first_input')?.data;
    const ownerFailure=allowOwnerFailure&&!dispatches.length&&f.request.workspaceRequest.projectFiles&&!f.request.continuation&&
      f.events.findLast(e=>e.kind==='issue_implementation_problem'&&e.data.reason==='owner_original_source_unavailable'&&
        (!checkpoint||checkpoint.proof.ownerSourceFailureEvent===e.id));
    const issueFailures=dispatches.length?[]:f.events.filter(e=>e.kind==='issue_implementation_problem'&&
      (e.data.reason==='implementation_issue_source_changed'||(e.data.reason==='github_connection_unavailable'||e.data.sourceRefusal)&&e.data.issueFailureSha256)&&
      (!checkpoint||checkpoint.proof.issueSourceFailureEvent===e.id));
    const issueFailure=issueFailures.find(e=>e.data.issueFailureSha256)??issueFailures.at(-1);
    if(f.terminal||f.events.some(e=>['issue_implementation_stopped','issue_implementation_first_input_dispatch'].includes(e.kind))||
       !f.selected||dispatches.length!==1&&!ownerFailure&&!issueFailure)throw new Error('implementation_first_send_not_available');
    const origin:FirstSendOrigin=ownerFailure?{ownerSourceFailureEvent:ownerFailure.id}:
      issueFailure?{issueSourceFailureEvent:issueFailure.id,
        ...(issueFailure.data.sourceRefusal?{sourceRefusal:issueFailure.data.sourceRefusal}:
          issueFailure.data.reason==='github_connection_unavailable'?{issueReadUnavailable:true as const}:{}),
        ...(issueFailure.data.issueFailureSha256?{issueFailureSha256:issueFailure.data.issueFailureSha256}:{})}:{dispatchEvent:dispatches[0]!.id};
    return {origin,operation:f.selected.operation,plan:f.selected.plan,checkpoint,retired:this.retiredFirstInput(f.events,checkpoint)};
  }
  firstInput(source:string,id:string,proof:FirstSendProof,observations:OwnerObservation[]){return this.transaction(()=>{
    const record=requireFirstSendProof(proof),candidate=this.firstSendCandidate(source,id,!!record.ownerSourceFailureEvent),f=this.fixed(source,id);
    const origin=['ownerSourceFailureEvent','issueSourceFailureEvent','dispatchEvent','issueReadUnavailable','issueFailureSha256','sourceRefusal'].every(key=>
      canonical(record[key]??null)===canonical((candidate.origin as Record<string,unknown>)[key]??null));
    if(!origin||f.registered.requestSha256!==record.requestSha256||candidate.plan.sha256!==record.planSha256||candidate.plan.operationRoot!==record.operationRoot)throw new Error('implementation_first_send_binding_changed');
    this.checkValue(source,id,observations);
    const guard=candidate.checkpoint?candidate.checkpoint.replacementDispatchGuard:'v1';
    const ref={nativeDirectory:record.nativeDirectory,requestSha256:record.requestSha256,planSha256:record.planSha256,firstInputSha256:record.firstInputSha256,proofSha256:hash(canonical(record)),proof:record,
      ...(guard?{replacementDispatchGuard:guard}:{})};
    if(candidate.checkpoint){
      if(canonical(candidate.checkpoint)!==canonical(ref))throw new Error('implementation_first_send_checkpoint_changed');
      return candidate.checkpoint;
    }
    this.event('first_input',this.key(source,id),ref);return ref;
  });}
  private retiredFirstInput(events:Row[],checkpoint?:Row):Record<string,string>{
    const record=events.findLast(e=>e.kind==='issue_implementation_first_input_replacement_retained')?.data;
    if(record&&(!checkpoint||record.proofSha256!==checkpoint.proofSha256))throw new Error('implementation_first_send_checkpoint_changed');
    return record?.files??{};
  }
  retainFirstInputReplacement(source:string,id:string,proof:FirstSendProof){return this.transaction(()=>{
    const record=requireFirstSendProof(proof),{checkpoint,retired}=this.firstSendCandidate(source,id,!!record.ownerSourceFailureEvent);
    if(!checkpoint||canonical(checkpoint.proof)!==canonical(record)||
       Object.entries(retired).some(([name,sha])=>proof.retired[name]!==sha))throw new Error('implementation_first_send_checkpoint_changed');
    if(canonical(retired)!==canonical(proof.retired))
      this.event('first_input_replacement_retained',this.key(source,id),{proofSha256:checkpoint.proofSha256,files:proof.retired});
  });}
  firstInputDispatch(source:string,id:string,reference:Row,observations:OwnerObservation[],proof:FirstSendProof){return this.transaction(()=>{
    const {checkpoint,origin,operation,retired}=this.firstSendCandidate(source,id,!!reference.proof?.ownerSourceFailureEvent);
    if(!checkpoint||canonical(checkpoint)!==canonical(reference)||
       Object.entries(origin).some(([key,value])=>canonical(checkpoint.proof[key]??null)!==canonical(value)))throw new Error('implementation_first_send_checkpoint_changed');
    this.checkValue(source,id,observations);
    if(!('dispatchEvent' in origin))this.recordDispatch(source,id,operation);
    if(canonical(requireFirstSendProof(proof))!==canonical(reference.proof)||canonical(proof.retired)!==canonical(retired))throw new Error('implementation_first_send_binding_changed');
    this.event('first_input_dispatch',this.key(source,id),{nativeDirectory:reference.nativeDirectory,firstInputSha256:reference.firstInputSha256,
      ...(Object.keys(retired).length?{retired}:{})});
  });}
  recordValidationFailure(source:string,id:string,proof:ValidationFailureProof){return this.transaction(()=>{
    const record=requireValidationFailure(proof),f=this.fixed(source,id);if(!f.dispatched||f.terminal||record.requestSha256!==f.registered.requestSha256||record.operationRoot!==f.selected?.plan.operationRoot||record.planSha256!==f.selected.plan.sha256)throw new Error('implementation_validation_binding_changed');
    const old=f.events.find(e=>e.kind==='issue_implementation_validation_failed')?.data;if(old){if(canonical(old)!==canonical(record))throw new Error('implementation_validation_original_changed');return old;}
    this.event('validation_failed',this.key(source,id),record);return record;
  });}
  recordDefinitionConsent(source:string,id:string,baseline:string){return this.transaction(()=>{const f=this.fixed(source,id);if(f.terminal)throw new Error('implementation_request_ended');const old=f.events.find(e=>e.kind==='issue_implementation_definition_consent')?.data;if(old&&old.baseline!==baseline)throw new Error('work_validation_consent_is_fixed');if(!old)this.event('definition_consent',this.key(source,id),{baseline});return {baseline};});}
  requireValidationBudget(source:string,id:string){const f=this.fixed(source,id);if(f.request.workspaceRequest.authorization.maxRepairRounds!==1||f.selected?.plan.resourceRequests.length||this.db.prepare("SELECT 1 FROM meta WHERE key LIKE 'resource-ledger:%'").get())throw new Error('implementation_validation_empty_budget_required');}
  requireFailureClosureBudget(source:string,id:string){const f=this.fixed(source,id);if(![0,1].includes(f.request.workspaceRequest.authorization.maxRepairRounds)||f.selected?.plan.resourceRequests.length||this.db.prepare("SELECT 1 FROM meta WHERE key LIKE 'resource-ledger:%'").get())throw new Error('implementation_validation_empty_budget_required');}
  hostFailureCheck(source:string,id:string,kind:HostFailureCheckKind='readonly'){return this.transaction(()=>{
    const f=this.fixed(source,id);this.requireFailureClosureBudget(source,id);if(!f.selected||f.terminal||!f.dispatched||f.request.continuation||f.events.some(e=>['issue_implementation_validation_failed','issue_implementation_validation_correction'].includes(e.kind)))throw new Error('implementation_readonly_initial_required');
    if(kind==='rejected_edit'&&(f.request.workspaceRequest.projectFiles!==true||this.state(source,id).reason!==rejectedEditReason))throw new Error('implementation_rejected_edit_unproven');
    if(kind==='native_timeout'&&(!f.request.nativeExecution||this.state(source,id).reason!=='executor_wait_timeout'))
      throw new Error('implementation_readonly_native_timeout_original_required');
    if(f.events.some(e=>blocksHostFailureCheck(e,kind==='native_timeout')))throw new Error('implementation_readonly_prior_substantive_rejection');
    const saved=f.events.filter(e=>e.kind==='issue_implementation_'+kind+'_failure_recorded').at(-1)?.data,retained=saved&&!f.events.some(e=>e.kind==='issue_implementation_'+kind+'_check_rejected'&&e.data.checkId===saved.observation.checkId)?saved:undefined;
    const op=this.db.prepare('SELECT * FROM operations WHERE id=?').get(f.selected.operation) as Row,claim=this.db.prepare('SELECT * FROM claims WHERE operation=?').get(f.selected.operation) as Row;
    if(op?.status!=='running'||!claim||op.generation!==claim.generation)throw new Error('implementation_original_binding_changed');
    const checkId=retained?.observation.checkId??randomUUID();if(!retained)this.event(kind+'_check_started',this.key(source,id),{checkId,operation:f.selected.operation,generation:op.generation,priorRejections:f.events.filter(e=>e.kind==='issue_implementation_'+kind+'_check_rejected').map(e=>e.id)});
    return {checkId,generation:op.generation,retained};
  });}
  hostFailureCheckRejected(source:string,id:string,checkId:string,reason:string,observation:Row|null,kind:HostFailureCheckKind='readonly'){return this.transaction(()=>{
    const f=this.fixed(source,id);if(f.terminal||!f.events.some(e=>e.kind==='issue_implementation_'+kind+'_check_started'&&e.data.checkId===checkId))throw new Error('implementation_readonly_check_not_registered');
    if(f.events.some(e=>e.kind==='issue_implementation_'+kind+'_check_rejected'&&e.data.checkId===checkId))return;
    const temporary=['repair_index_changed_during_observation','implementation_readonly_observation_changed','implementation_readonly_controller_active_or_unknown','implementation_readonly_child_active_or_unknown','implementation_validation_writer_active_or_unknown','git_write_active_or_unknown'];
    if(kind==='native_timeout')temporary.push('executor_rpc_timeout');
    this.event(kind+'_check_rejected',this.key(source,id),{checkId,reason,permanent:!temporary.includes(reason),observation});
  });}
  recordEndedHostFailure(source:string,id:string,proof:EndedHostFailureProof){return this.transaction(()=>{
    requireEndedHostProof(proof);const kind=hostFailureCheckKind(proof.record.failureKind),f=this.fixed(source,id);if(f.terminal||f.registered.requestSha256!==proof.record.requestSha256||f.selected?.plan.sha256!==proof.record.planSha256||f.selected.operation!==proof.record.operation||!f.events.some(e=>e.kind==='issue_implementation_'+kind+'_check_started'&&e.data.checkId===proof.observation.checkId)||f.events.some(e=>e.kind==='issue_implementation_'+kind+'_check_rejected'&&e.data.checkId===proof.observation.checkId))throw new Error('implementation_readonly_binding_changed');
    const value={record:proof.record,observation:proof.observation,proofSha256:proof.proofSha256},old=f.events.filter(e=>e.kind==='issue_implementation_'+kind+'_failure_recorded').at(-1)?.data;if(old?.observation.checkId===proof.observation.checkId){if(canonical(old)!==canonical(value))throw new Error('implementation_readonly_original_changed');return old;}this.event(kind+'_failure_recorded',this.key(source,id),value);return value;
  });}
  private failureClosureControls(f:ReturnType<IssueImplementations['fixed']>){
    const s=f.selected!,scope=this.tasks.current(f.request.task).context.scope.id,status=this.authority.status(),current=this.authority.forScope(scope,{item:f.request.task,target:f.request.workspaceRequest.candidate.target}),references=[f.request.adoptedScope.adoption,...Object.values(s.plan.authorization)];
    if(current.currentAdoption!==f.request.adoptedScope.adoption||status.revocations.some(r=>references.includes(r.decision)))throw new Error('owner_decision_revoked');
    if(current.controls.some(c=>['implementation','investment'].includes(c.control)&&(c.state==='stopped'||c.verifiedOwnerStop))||existsSync(s.plan.operationRoot+'/revoked.json'))throw new Error('implementation_stopped');
  }
  closeEndedHostFailure(source:string,id:string,proof:EndedHostFailureProof){return this.transaction(()=>{
    requireEndedHostProof(proof);const f=this.fixed(source,id);if(f.terminal)return this.state(source,id);this.requireFailureClosureBudget(source,id);
    const kind=hostFailureCheckKind(proof.record.failureKind);
    const recorded=f.events.filter(e=>e.kind==='issue_implementation_'+kind+'_failure_recorded').at(-1)?.data,s=f.selected;
    if(!s||!f.dispatched||f.events.some(e=>['issue_implementation_validation_failed','issue_implementation_validation_correction'].includes(e.kind))||recorded?.proofSha256!==proof.proofSha256||f.registered.requestSha256!==proof.record.requestSha256||s.plan.sha256!==proof.record.planSha256||s.operation!==proof.record.operation)throw new Error('implementation_readonly_binding_changed');
    const current=this.tasks.current(f.request.task),op=this.db.prepare('SELECT * FROM operations WHERE id=?').get(s.operation) as Row,claim=this.db.prepare('SELECT * FROM claims WHERE operation=?').get(s.operation) as Row;
    if(op?.status!=='running'||!claim||claim.generation!==op.generation||op.generation!==proof.observation.generation||current.packet!==f.registered.packet||current.fingerprint!==f.registered.fingerprint||this.db.prepare("SELECT 1 FROM controls WHERE scope=? AND kind IN ('implementation','investment') AND stopped=1").get(current.context.scope.id))throw new Error('implementation_original_binding_changed');
    this.failureClosureControls(f);assertEndedHostCurrent(proof);
    const result={status:'failed',... (proof.record.failureKind===endedNativeTimeout?{retainedTreeSha256:proof.record.treeSha256}:{}),failureKind:proof.record.failureKind,requestId:id,task:f.request.task,H0:f.request.workspaceRequest.candidate.H,H1:null,completeCapture:false,report:null,hostEvidenceComplete:true,proofSha256:proof.proofSha256,...(kind==='native_timeout'?{nativeTimeoutCheckId:proof.observation.checkId}:kind==='rejected_edit'?{rejectedEditCheckId:proof.observation.checkId}:{readonlyCheckId:proof.observation.checkId}),sessionId:proof.record.sessionId,firstInputContinuation:this.state(source,id).firstInputContinuation??undefined,failureClosure:{failureSha256:hash(canonical(proof.record)),lease:proof.lease,originalFilesPreserved:true,newModelRequests:0}};
    const resultSha256=this.blob(result);this.event('terminal',this.key(source,id),{operation:s.operation,resultSha256});this.updateOperation(s.operation,{...this.operation(s.operation),phase:'returned',resultSha256,controllerReturned:true},true);this.event('problem',this.key(source,id),{reason:''});return this.state(source,id);
  });}
  closeValidationFailure(source:string,id:string,proof:ValidationFailureProof){return this.transaction(()=>{
    const record=requireValidationFailure(proof),f=this.fixed(source,id),s=f.selected;
    if(f.terminal)return this.state(source,id);
    if(!s||!f.dispatched||f.events.some(e=>e.kind==='issue_implementation_validation_correction')||record.requestSha256!==f.registered.requestSha256||record.planSha256!==s.plan.sha256||record.operationRoot!==s.plan.operationRoot||![0,1].includes(f.request.workspaceRequest.authorization.maxRepairRounds)||s.plan.resourceRequests.length||this.db.prepare("SELECT 1 FROM meta WHERE key LIKE 'resource-ledger:%'").get())throw new Error('implementation_known_failure_close_refused');
    const current=this.tasks.current(f.request.task),op=this.db.prepare('SELECT * FROM operations WHERE id=?').get(s.operation) as Row,claim=this.db.prepare('SELECT * FROM claims WHERE operation=?').get(s.operation) as Row;
    if(!op||op.status!=='running'||!claim||claim.generation!==op.generation||current.packet!==f.registered.packet||current.fingerprint!==f.registered.fingerprint||this.db.prepare("SELECT 1 FROM controls WHERE scope=? AND kind IN ('implementation','investment') AND stopped=1").get(current.context.scope.id))throw new Error('implementation_original_binding_changed');
    if(!proof.lease||proof.lease.operation!==record.operationRoot)throw new Error('implementation_validation_writer_active_or_unknown');
    this.failureClosureControls(f);assertValidationClosure(proof);
    const bytes=readFileSync(record.testsDirectory+'/result.json');if(hash(bytes)!==record.files[record.testsDirectory+'/result.json'])throw new Error('implementation_validation_original_changed');
    const result={status:'failed',requestId:id,task:f.request.task,H0:f.request.workspaceRequest.candidate.H,H1:null,report:record.report,sessionId:record.sessionId,completeCapture:true,testsDirectory:record.testsDirectory,tests:JSON.parse(bytes.toString()),treeSha256:record.treeSha256,firstInputContinuation:this.state(source,id).firstInputContinuation??undefined,failureClosure:{failureSha256:hash(canonical(record)),lease:proof.lease,originalFilesPreserved:true,newModelRequests:0}};
    const resultSha256=this.blob(result);this.event('terminal',this.key(source,id),{operation:s.operation,resultSha256});this.updateOperation(s.operation,{...this.operation(s.operation),phase:'returned',resultSha256,controllerReturned:true},true);return this.state(source,id);
  });}
  correctionBootstraps(source:string,id:string):CorrectionBootstrapAttempt[]{
    const attempts:CorrectionBootstrapAttempt[]=[];
    let validationFailed=false;
    for(const event of this.fixed(source,id).events){
      if(event.kind==='issue_implementation_validation_failed')validationFailed=true;
      // Historical controllers cleared the problem immediately before native
      // correction startup. A lost directory cannot erase that attempt.
      if(validationFailed&&!attempts.length&&event.kind==='issue_implementation_problem'&&event.data.reason==='')
        throw new Error('implementation_validation_bootstrap_unknown');
      if(event.kind==='issue_implementation_correction_bootstrap_started'){
        attempts.push({binding:event.data as CorrectionBootstrapBinding});
      }else if(event.kind==='issue_implementation_correction_bootstrap_ended'){
        const attempt=attempts.at(-1);
        if(!attempt||attempt.evidence||canonical(attempt.binding)!==canonical(event.data.binding))
          throw new Error('implementation_validation_bootstrap_unknown');
        attempt.evidence=event.data.evidence;
      }
    }
    return attempts;
  }
  startCorrectionBootstrap(source:string,id:string,proof:ValidationFailureProof,binding:CorrectionBootstrapBinding){
    return this.transaction(()=>{
      const f=this.fixed(source,id),record=requireValidationFailure(proof),attempts=this.correctionBootstraps(source,id);
      const {nativeDirectory,...identity}=binding;
      if(f.terminal||f.events.some(e=>['issue_implementation_stopped','issue_implementation_validation_correction'].includes(e.kind))||
         record.requestSha256!==f.registered.requestSha256||binding.requestSha256!==record.requestSha256||
         binding.operation!==record.operationRoot||record.operationRoot!==f.selected?.plan.operationRoot||
         binding.failureSha256!==hash(canonical(record))||canonical(binding.lease)!==canonical(proof.lease)||
         !validValidationCorrectionDirectory(record.operationRoot,nativeDirectory)||attempts.some(({binding:previous})=>{
           const {nativeDirectory:previousDirectory,...previousIdentity}=previous;
           return previousDirectory===nativeDirectory||canonical(identity)!==canonical(previousIdentity);
         }))throw new Error('implementation_validation_bootstrap_unknown');
      checkCorrectionBootstraps(record.operationRoot,attempts);
      this.event('correction_bootstrap_started',this.key(source,id),binding);
      this.event('problem',this.key(source,id),{reason:''});
    });
  }
  endCorrectionBootstrap(source:string,id:string,binding:CorrectionBootstrapBinding,evidence:CorrectionBootstrapEvidence){
    return this.transaction(()=>{
      const attempts=this.correctionBootstraps(source,id),attempt=attempts.at(-1);
      if(!attempt||attempt.evidence||canonical(attempt.binding)!==canonical(binding))
        throw new Error('implementation_validation_bootstrap_unknown');
      if(evidence.external){
        const request=this.fixed(source,id).selected?.plan.request,choice=request?.implementationAI?.roles.implementer;
        if(!choice||request.nativeExecution!=='inherit'||canonical(evidence.external)!==canonical({tool:choice.tool,
          executable:choice.executable,model:choice.model,effort:choice.effort,candidateH:request.workspaceRequest.candidate.H}))
          throw new Error('implementation_validation_bootstrap_unknown');
      }
      if(canonical(captureCorrectionBootstrap(binding.nativeDirectory,evidence.phase,evidence.reason,binding.inputSha256,evidence.external))!==canonical(evidence))
        throw new Error('implementation_validation_bootstrap_unknown');
      this.event('correction_bootstrap_ended',this.key(source,id),{binding,evidence});
    });
  }
  private checkCorrectionBootstrapForSend(source:string,id:string,proof:ValidationFailureProof,ref:ValidationCorrectionReference){
    const record=requireValidationFailure(proof),{nativeDirectory,failureSha256,inputSha256,definition}=ref;
    const attempts=this.correctionBootstraps(source,id),attempt=attempts.at(-1);
    if(failureSha256!==hash(canonical(record))||!attempt||attempt.evidence||
      canonical(attempt.binding)!==canonical({nativeDirectory,operation:record.operationRoot,
      requestSha256:record.requestSha256,failureSha256,inputSha256,
      definitionSha256:hash(canonical(definition)),lease:proof.lease}))throw new Error('implementation_validation_bootstrap_unknown');
    checkCorrectionBootstraps(record.operationRoot,attempts,nativeDirectory);
  }
  reserveValidationCorrection(source:string,id:string,proof:ValidationFailureProof,input:string,definition:Row,nativeDirectory:string,observations:OwnerObservation[]){return this.transaction(()=>{
    const f=this.fixed(source,id),record=requireValidationFailure(proof);if(f.events.some(e=>e.kind==='issue_implementation_validation_correction')||!f.events.some(e=>e.kind==='issue_implementation_validation_failed'&&canonical(e.data)===canonical(record)))throw new Error('implementation_validation_correction_consumed');
    if(f.request.workspaceRequest.authorization.maxRepairRounds!==1||f.selected?.plan.resourceRequests.length||this.db.prepare("SELECT 1 FROM meta WHERE key LIKE 'resource-ledger:%'").get())throw new Error('implementation_validation_empty_budget_required');
    if(!validValidationCorrectionDirectory(record.operationRoot,nativeDirectory))throw new Error('implementation_validation_binding_changed');
    this.checkValue(source,id,observations);assertValidationClosure(proof);
    const ref={failureSha256:hash(canonical(record)),inputSha256:hash(input),definition,nativeDirectory};
    this.checkCorrectionBootstrapForSend(source,id,proof,ref);
    this.event('validation_correction',this.key(source,id),ref);return ref;
  });}
  checkReservedValidationCorrection(source:string,id:string,proof:ValidationFailureProof,ref:ValidationCorrectionReference){
    if(!this.db.isTransaction)throw new Error('implementation_dispatch_transaction_required');
    const reserved=this.fixed(source,id).events.find(e=>e.kind==='issue_implementation_validation_correction');
    if(!reserved||canonical(reserved.data)!==canonical(ref))throw new Error('implementation_validation_binding_changed');
    this.checkCorrectionBootstrapForSend(source,id,proof,ref);
    assertValidationClosure(proof);
  }
  startSupplementSetup(source:string,id:string,ref:SupplementRecoveryReference,observations:OwnerObservation[]){
    return this.transaction(()=>{
      const state=this.state(source,id),prepared=state.supplementRecovery;
      if(!state.supplementTimedOut||!prepared||prepared.setupPending||
         canonical(checkSupplementSetups(prepared.ref,prepared.setupDigests??[],{active:ref.nativeDirectory}).next)!==canonical(ref))
        throw new Error('implementation_supplement_recovery_binding_changed');
      this.checkValue(source,id,observations);
      this.event('supplement_setup_started',this.key(source,id),{nativeDirectory:ref.nativeDirectory});
    });
  }
  // Older controllers recorded a turn rejection and the problem, without
  // separately sealing the closed setup. Admit only its exact empty-turn
  // evidence, never an incomplete launch or a registered dispatch.
  sealSupplementSetup(source:string,id:string,reason:string){
    return this.transaction(()=>{
      const state=this.state(source,id),prepared=state.supplementRecovery;
      if(!state.supplementTimedOut||!prepared||state.result)return;
      const sealed=prepared.setupDigests??[];
      const {digests}=checkSupplementSetups(prepared.ref,sealed,{failure:reason});
      if(prepared.setupPending&&digests.length===sealed.length)throw new Error('implementation_validation_bootstrap_unknown');
      if(digests.length>sealed.length)this.event('supplement_setup_closed',this.key(source,id),{digest:digests.at(-1)});
    });
  }
  prepareSupplementRecovery(source:string,id:string,proof:EndedHostFailureProof,ref:SupplementRecoveryReference,observations:OwnerObservation[]){
    return this.transaction(()=>{
      const f=this.fixed(source,id);
      if(f.terminal||!f.dispatched||!f.request.nativeExecution||!f.request.continuation?.amendment||
         f.request.continuation.endedRepair||f.selected?.plan.resourceRequests.length||
         f.events.some(e=>['issue_implementation_supplement_recovery_dispatched','issue_implementation_first_input',
           'issue_implementation_validation_failed','issue_implementation_stopped'].includes(e.kind))||
         proof.record.failureKind!==endedNativeTimeout||proof.record.operation!==f.selected.operation||
         proof.record.requestSha256!==f.registered.requestSha256||proof.record.planSha256!==f.selected.plan.sha256||
         ref.proofSha256!==proof.proofSha256||ref.sessionId!==proof.record.sessionId||
         ref.capture.directory!==proof.record.nativeDirectory||ref.capture.history!==proof.record.history||
         ref.nativeDirectory!==f.selected.plan.operationRoot+'/supplement-recovery/native')
        throw new Error('implementation_supplement_recovery_binding_changed');
      this.checkValue(source,id,observations);
      assertEndedHostCurrent(proof);
      const selected={ref,proof:{record:proof.record,observation:proof.observation}};
      const existing=f.events.filter(e=>e.kind==='issue_implementation_supplement_recovery_prepared');
      if(existing.length){
        if(existing.length!==1||canonical(existing[0]!.data)!==canonical(selected))
          throw new Error('implementation_supplement_recovery_binding_changed');
        return;
      }
      this.event('supplement_recovery_prepared',this.key(source,id),selected);
    });
  }
  dispatchSupplementRecovery(source:string,id:string,proof:EndedHostFailureProof,ref:SupplementRecoveryReference,observations:OwnerObservation[]){
    return this.transaction(()=>{
      const f=this.fixed(source,id),prepared=f.events.find(e=>e.kind==='issue_implementation_supplement_recovery_prepared');
      const sealed=f.events.filter(e=>e.kind==='issue_implementation_supplement_setup_closed').map(e=>e.data.digest);
      const setup=f.events.findLast(e=>['issue_implementation_supplement_setup_started','issue_implementation_supplement_setup_closed'].includes(e.kind));
      if(!prepared||setup?.data.nativeDirectory!==ref.nativeDirectory||
         canonical(checkSupplementSetups(prepared.data.ref,sealed,{active:ref.nativeDirectory}).next)!==canonical(ref)||
         canonical(prepared.data.proof)!==canonical({record:proof.record,observation:proof.observation})||
         f.events.some(e=>e.kind==='issue_implementation_supplement_recovery_dispatched'))
        throw new Error('implementation_supplement_recovery_binding_changed');
      this.checkValue(source,id,observations);
      assertEndedHostCurrent(proof);
      this.event('supplement_recovery_dispatched',this.key(source,id),{ref});
    });
  }
  complete(source:string,id:string,result:Row){return this.transaction(()=>{
    const f=this.fixed(source,id);if(f.terminal){if(f.terminal.resultSha256!==hash(canonical(result)))throw new Error('implementation_terminal_is_fixed');return this.state(source,id);}
    if(!f.dispatched||!result.completeCapture||result.task!==f.request.task||result.requestId!==id||!['completed','no_change','owner_decision_required','failed'].includes(result.status))throw new Error('implementation_complete_capture_required');
    if(result.H0!==f.request.workspaceRequest.candidate.H||result.status==='completed'&&(!/^[a-f0-9]{40}$/.test(result.H1)||result.H1===result.H0||result.testCandidateBinding?.candidate?.H!==result.H1))throw new Error('implementation_success_commit_required');
    if(result.coveringCandidate!==undefined&&(result.status!=='no_change'||result.H1!==null||result.coveringCandidate!==result.H0||
       !f.request.continuation?.amendment||!result.projectValidationCallId&&!f.request.nativeExecution||result.tests?.passed!==true||
       result.testCandidateBinding?.candidate?.H!==result.H0||result.testCandidateBinding?.testPlanSha256!==f.request.workspaceRequest.testPlanSha256))throw new Error('implementation_validation_capture_changed');
    const recovery=f.events.find(e=>e.kind==='issue_implementation_supplement_recovery_dispatched')?.data.ref;
    if(canonical(result.supplementRecovery??null)!==canonical(recovery??null)||
       recovery&&(!result.nativeSessionResumed||result.sessionId!==recovery.sessionId))
      throw new Error('implementation_supplement_recovery_binding_changed');
    const continuation=f.events.find(e=>e.kind==='issue_implementation_first_input')?.data;if(canonical(result.firstInputContinuation??null)!==canonical(continuation??null))throw new Error('implementation_first_send_capture_changed');
    const ownerDecision=recovery&&supplementOwnerDecision(result,
      f.events.find(e=>e.kind==='issue_implementation_supplement_recovery_prepared')?.data.proof.record.initialTreeSha256);
    const correction=f.events.find(e=>e.kind==='issue_implementation_validation_correction')?.data;if(canonical(result.validationCorrection??null)!==canonical(correction??null)||result.status==='failed'&&(!correction&&!recovery||result.H1!==null)||
      recovery&&!ownerDecision&&(!['completed','failed','no_change'].includes(result.status)||!result.tests?.executionHealthy||
        result.tests.testPlanSha256!==f.request.workspaceRequest.testPlanSha256||result.tests.candidateTreeSha256!==result.treeSha256||
        result.tests.passed!==(result.status!=='failed')||result.status==='no_change'&&result.coveringCandidate!==result.H0))throw new Error('implementation_validation_capture_changed');
    const resultSha256=this.blob(result);this.event('terminal',this.key(source,id),{operation:f.selected!.operation,resultSha256});
    this.updateOperation(f.selected!.operation,{...this.operation(f.selected!.operation),phase:'returned',resultSha256,controllerReturned:true},true);return this.state(source,id);
  });}
  cancel(source:string,id:string){return this.transaction(()=>{
    const f=this.fixed(source,id);if(f.dispatched)throw new Error('implementation_sent_or_unknown_cannot_cancel');if(f.terminal)return this.state(source,id);
    const result={status:'cancelled_unstarted',requestId:id,task:f.request.task,H0:f.request.workspaceRequest.candidate.H,H1:null,newModelRequests:0,modelExecutionStarted:false,originalsRetained:true},resultSha256=this.blob(result);
    this.event('terminal',this.key(source,id),{operation:f.selected?.operation??null,resultSha256});
    if(f.selected)this.updateOperation(f.selected.operation,{...this.operation(f.selected.operation),phase:'returned',resultSha256,controllerReturned:true},true);return this.state(source,id);
  });}
  terminalResource(source:string,id:string,resource:string){return this.transaction(()=>{
    const f=this.fixed(source,id);
    if(!f.terminal||!f.selected?.resourceRequests.includes(resource))throw new Error('implementation_terminal_resource_binding_required');
    try{return this.resources().status(resource);}catch(error){
      // bind records future definitions; only start registers resource requests.
      // An unstarted cancellation may therefore have no original to settle.
      if(error instanceof Error&&error.message==='original_resource_request_required'&&!f.dispatched&&JSON.parse(this.bytes(f.terminal.resultSha256).toString()).status==='cancelled_unstarted')return null;
      throw error;
    }
  });}
  stop(source:string,id:string){return this.transaction(()=>{const f=this.fixed(source,id);if(!f.terminal&&!f.events.some(e=>e.kind==='issue_implementation_stopped'))this.event('stopped',this.key(source,id),{operation:f.selected?.operation??null,existingFilesRetained:true,newModelRequests:0});return this.state(source,id);});}
  problem(source:string,id:string,reason:string,issueFailureSha256?:string,sourceRefusal?:ImplementationSourceRefusal){return this.transaction(()=>{
    this.fixed(source,id);
    this.event('problem',this.key(source,id),{reason:reason.slice(0,256),...(issueFailureSha256?{issueFailureSha256,...(sourceRefusal?{sourceRefusal}:{})}:{})});
    return this.state(source,id);
  });}
  private operation(id:string){const row=this.db.prepare('SELECT result FROM operations WHERE id=?').get(id) as Row|undefined,value=row&&JSON.parse(row.result??'null')?.implementation;if(!value||this.bytes(value.recordSha256).toString()!==canonical(Object.fromEntries(Object.entries(value).filter(([key])=>key!=='recordSha256'))))throw new Error('implementation_operation_changed');return value;}
  /** A proven no-change result retains its original packet and operation.
   * Admit the original readonly message consumer without changing that result,
   * reusing an implement/test claim, or dropping the existing SQL guard. The
   * caller has checked the exact inbox owner proof in this same transaction. */
  admitOwnerContactResources(target:ImplementationOwnerTarget,run:string){
    this.mode();const s=this.state(target.source,target.requestId),value=this.operation(target.operation);
    if(s.task!==target.task||s.operation!==target.operation||s.requestSha256!==target.requestSha256||s.stopped||s.phase!=='returned'||s.result?.status!=='no_change'||!s.result.completeCapture||!value.controllerReturned||value.phase!=='returned')throw new Error('owner_contact_original_resource_binding_required');
    this.event('operation_admitted',target.operation,{resultSha256:value.recordSha256,status:'messaging',readonlyOwnerContactRun:run,originalImplementationRetained:true});
  }
  resourceGate(action:Row,request:ResourceRequest){
    const value=this.operation(request.operation);
    if(value.phase!=='resources_pending'||!value.resourceRequests.includes(resourceRequestHash(request))||![value.implementIntent,value.testIntent].includes(action.requestId))throw new Error('implementation_resource_action_mismatch');return value;
  }
  outcome(operation:string,action:Row):ResourceOutcome{
    const value=this.operation(operation);if(!value.controllerReturned||value.phase!=='returned'||![value.implementIntent,value.testIntent].includes(action.requestId))throw new Error('implementation_original_outcome_unknown');
    const result=JSON.parse(this.bytes(value.resultSha256).toString()),state=result.status==='completed'||result.status==='no_change'&&result.coveringCandidate===result.H0?'completed':['no_change','cancelled_unstarted'].includes(result.status)?'cancelled':'failed';
    return {state,executionKind:action.executionKind==='fixture'?'fixture':'external',source:'verified_issue_implementation_capture',proof:Buffer.from(canonical({operation,resultSha256:value.resultSha256,state,completeCapture:result.completeCapture,H1:result.H1}))};
  }
  state(source:string,id:string){
    const f=this.fixed(source,id),prompt=f.request.workflowPrompt;
    const workflow=prompt?{revision:prompt.revision,executionContract:prompt.executionContract,promptSha256:prompt.sha256}:null;
    const reason=f.events.findLast(e=>e.kind==='issue_implementation_problem')?.data.reason??null;
    const nativeTimeout=!!f.request.nativeExecution&&reason==='executor_wait_timeout';
    // A later preflight problem describes that check. The dispatch and the
    // original timeout remain independently verifiable until recovery starts.
    const dispatched=f.events.findLastIndex(e=>e.kind==='issue_implementation_dispatched');
    const prepared=f.events.find(e=>e.kind==='issue_implementation_supplement_recovery_prepared')?.data;
    const setupDigests=f.events.filter(e=>e.kind==='issue_implementation_supplement_setup_closed').map(e=>e.data.digest);
    const setupPending=f.events.findLast(e=>['issue_implementation_supplement_setup_started','issue_implementation_supplement_setup_closed',
      'issue_implementation_supplement_recovery_dispatched'].includes(e.kind))?.kind==='issue_implementation_supplement_setup_started';
    const supplementRecovery=prepared?{...prepared,...(setupDigests.length?{setupDigests}:{}),...(setupPending?{setupPending}:{})}:null;
    const supplementTimedOut=!!f.request.continuation&&dispatched>=0&&
      f.events.slice(dispatched+1).some(e=>e.kind==='issue_implementation_problem'&&e.data.reason==='executor_wait_timeout')&&
      !f.events.some(e=>e.kind==='issue_implementation_supplement_recovery_dispatched');
    return {source,id,workflow,lastRecordedAt:f.events.at(-1)?.observed_at??null,task:f.request.task,logicalOwner:f.request.continuation?.logicalOwner??f.request.task,supplement:!!f.request.continuation,issue:f.request.issue.number,H0:f.request.workspaceRequest.candidate.H,phase:f.terminal?'returned':f.events.some(e=>e.kind==='issue_implementation_validation_failed')&&!f.events.some(e=>e.kind==='issue_implementation_validation_correction')?'validation_failed':f.dispatched?'active_or_unknown':f.selected?'prepared':'registered',stopped:f.events.some(e=>e.kind==='issue_implementation_stopped'),reason,supplementTimedOut,supplementRecovery,readonlyFailureBlocked:f.events.findLast(e=>blocksHostFailureCheck(e,nativeTimeout))?.data.reason??null,operation:f.selected?.operation??null,requestSha256:f.registered.requestSha256,plan:f.selected?.plan??null,definitionConsent:f.events.find(e=>e.kind==='issue_implementation_definition_consent')?.data??null,nativeTimeoutFailure:f.events.findLast(e=>e.kind==='issue_implementation_native_timeout_failure_recorded')?.data??null,rejectedEditFailure:f.events.findLast(e=>e.kind==='issue_implementation_rejected_edit_failure_recorded')?.data??null,readonlyFailure:f.events.filter(e=>e.kind==='issue_implementation_readonly_failure_recorded').at(-1)?.data??null,validationFailure:f.events.find(e=>e.kind==='issue_implementation_validation_failed')?.data??null,validationCorrection:f.events.find(e=>e.kind==='issue_implementation_validation_correction')?.data??null,firstInputContinuation:f.events.find(e=>e.kind==='issue_implementation_first_input')?.data??null,firstInputRetired:f.events.find(e=>e.kind==='issue_implementation_first_input_dispatch')?.data.retired??null,result:f.terminal?JSON.parse(this.bytes(f.terminal.resultSha256).toString()):null};}
  requests(source:string){return (this.db.prepare("SELECT data FROM events WHERE kind='issue_implementation_registered' ORDER BY id").all() as Row[]).map(e=>JSON.parse(e.data).value).filter(e=>e.source===source).map(e=>this.state(source,e.id));}
}
