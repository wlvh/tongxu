import {formalIntegrationStores} from './formal-integration-review.js';
import {controlledSourceOperationMatches} from './resource-contract.js';
import {actualMergeSubject,type ActualMergePacket} from './actual-merge-evidence.js';
import {installRecompositionTestGuards} from './recomposition-test-guards.js';
import {exactKeys,isAuthorityDigest,scopeBodyHash,type ScopeBody} from './authority-contract.js';
import {registeredNativeReceiver} from './receiver-native.js';
import {registeredReceiverMetadata} from './receiver-metadata.js';
import {FormalReviews,type FormalDeliveryCheckpoint,type FormalDeliveryReview} from './formal-review-store.js';
import {compositionReviewReports,compositionReviewStores,requireReceiverFormalCheckpoint,type FormalCompositionReference,type FormalCompositionReview,type ReceiverFormalCheckpoint,type ReceiverFormalReview} from './formal-composition-delivery.js';
import {assertCompositionGit,compositionGitProof,compositionPrefixes,sameCompositionGit,type CompositionGitOriginal} from './composition-git.js';
import {compositionObservations,compositionVerification,matchesReviewedPrefix,reviewedCompositionCoverage,type CompositionObservations} from './composition-coverage.js';
import {readCompositionReviewOriginal} from './composition-review.js';
import {assertReviewCaptureFiles} from './project-review-recovery.js';
import {compositionMemberWorkSha256,compositionReviewSourcesSha,compositionSourceBindings,compositionSourceStores,type CompositionReviewBasis,type CompositionReviewPartial,type CompositionReviewPlan,type CompositionReviewRecord,type CompositionReviewResult,type CompositionReviewSource,type CompositionReviewState} from './composition-review-contract.js';
import {independentPeerCompany} from './formal-peer-policy.js';
import {eventMaterialHash} from './event-source.js';
import {validateFormalReview} from './formal-review-contract.js';
import {IssueImplementations} from './issue-implementation-store.js';
import type {ImplementationRequest} from './issue-implementation.js';
import {parsePublicationPlan,publicationAuthorityPayloadSha} from './publication-contract.js';
import {publicationGuardsCurrent,installPublicationResultGuard,publicationConsumerKey,overallConsumerKey,installOverallResultGuard} from './publication-guards.js';
import {requirePublicationProcessEnded} from './publication-process.js';
import {requirePublicationDispatchCapture,type PublicationDispatchCapture} from './publication-dispatch-capture.js';
import {PublicationReturns} from './publication-return-store.js';
import {parseMemberRefutationRequest,type MemberRefutationRequest} from './member-refutation-contract.js';
import {verifyMemberRefutationOriginals} from './member-refutation-originals.js';
import {installMemberRefutationOriginalsGuard} from './member-refutation-format.js';
import {IntegrationRecords,type IntegrationSource} from './integration-store.js';
import {MemberSourceRecords} from './member-source-store.js';
import {CandidateValidationRecords,type CandidateValidationSource} from './candidate-validation-store.js';
import {parseCandidateValidation,type CandidateValidationPlan} from './candidate-validation-contract.js';
import {parseObservedCandidateRequest,integrationCandidateRequest,type ObservedCandidateRequest} from './observed-candidate-contract.js';
import {requireObservedCandidate,type ObservedCandidateBinding,type ObservedCandidateCapture} from './observed-candidate-source.js';
import {protectObservedCandidate} from './integration-format.js';
import {queueFeatureVersion,queueFormatVersion,setQueueFeatureVersion,enableIntegrationFormat,enableMemberRepairFormat,enableMemberRecompositionFormat,enableMemberRefutationFormat} from './queue-format.js';
import {parseIntegrationCandidate} from './integration-contract.js';
import {IntegrationMemberRecords,type IntegrationMemberSource} from './integration-member-store.js';
import {memberReturnReference,type IntegrationMemberReturn} from './integration-member-contract.js';
import {MemberRecompositionRecords} from './member-recomposition-store.js';
import type {RecompositionLink,MemberRecompositionPlan} from './member-recomposition-contract.js';
import {RecompositionTestRecords,type RecompositionTestSource} from './recomposition-test-store.js';
import { DatabaseSync } from 'node:sqlite';
import {withManagedRepairCapture,type ManagedRepairCapture} from './workspace-handoff-originals.js';
import {repairContinuationContext,type RepairContinuation} from './repair-continuation-contract.js';
import { writeFile, chmod } from 'node:fs/promises';
import {lstatSync,realpathSync} from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { hash, privateDirectory } from './snapshot.js';
import { repoPattern, now } from './contract.js';
import { candidateKey, targetKey } from './queue-evidence.js';
import type { Packet, QueueContext } from './queue-evidence.js';
import type { Candidate } from './contract.js';
import { canonical } from './comparison.js';
import { ReviewRecords } from './review-record-store.js';
import {parseOverallGovernance,overallAuthorityPayloadSha} from './overall-authority.js';
import {processState} from './repair-workspace.js';
import { AuthorityRecords } from './authority-store.js';
import type {OwnerObservation} from './authority-source.js';
import { ResourceRecords, type ResourceOutcome } from './resource-store.js';
import {resourceRequestHash,type ResourceRequest} from './resource-contract.js';
import { MergeRecords,type ManagedReleaseQuery } from './merge-store.js';
import { EventRecords } from './event-store.js';
import { SessionRecords } from './session-store.js';
import { MessageRecords } from './message-store.js';
import { CoordinationRecords } from './coordination-store.js';
import {parseCoordinationPlan,coordinationPlanId,type CoordinationPlan} from './coordination-contract.js';
import { MessageResourceRecords } from './message-resource-store.js';
import { TaskCandidateLinks } from './task-link-store.js';
import {assertFormalDeliveryFile,sameFormalPR,type FormalDeliveryContext} from './formal-delivery-context.js';
import {assertOrdinaryFormalWork,ordinaryCompositionWork,ordinaryFormalWork,type OrdinaryCompositionWork} from './formal-delivery-work.js';
import {implementationFormalCriteria,implementationResultHead} from './implementation-owner-feedback.js';
import type {FormalFrozenRequest} from './formal-review-host.js';
import { observeTaskLinkSource,assertTaskLinkSourceCurrentSync } from './task-link-source.js';
import { TaskInbox } from './task-inbox.js';
import {TaskScopeFollowups} from './task-scope-followup-store.js';
import { TaskRecords,taskOperationGuard } from './task-store.js';
import type {DevelopmentTask} from './task-contract.js';
import {type TaskObservation, observeTaskWorkspace,assertTaskObservationCurrentSync } from './task-source.js';
import { CollaborationView } from './collaboration-view.js';
import {LocalScopeControls} from './scope-controls.js';
import {DeliveryRecords} from './delivery-store.js';
import {DeliveryValidationRecords} from './delivery-validation-store.js';
import {DeliveryAssessmentRecords} from './delivery-assessment-store.js';
import {inspectIntegrationAcceptance} from './coding-workflow-source.js';
import { inspectRolePrompt } from './role-prompts.js';
import { currentEventSource,effectiveEventCandidate,storedEventMaterial,upgradeActualMergeEventGuards } from './event-gates.js';
import {DeliveryWorkbenchRecords} from './delivery-workbench-store.js';
import {OverallWorkbenchRecords} from './overall-workbench-store.js';
import { rankQueue,parseQueuePreference,type RankItem,type SelectionHistory } from './event-contract.js';
import { composeSubject, currentMembers, type Composition } from './composition.js';

type Row = Record<string, any>;
const parse = (row: Row | undefined, key: string): any => row ? JSON.parse(row[key]) : undefined;
const supplementGuard = `CREATE TRIGGER receiver_packet_material_guard BEFORE UPDATE ON operations
WHEN NEW.status='receiving' AND (json_extract(NEW.result,'$.receiver.contractVersion') IS NOT 6 OR EXISTS(SELECT 1 FROM packets WHERE id=NEW.packet AND fingerprint IS NOT json_extract(NEW.result,'$.receiver.packetFingerprint')))
BEGIN SELECT RAISE(ABORT,'receiver_packet_material_binding_required'); END`;
const supplementLineageGuard = `CREATE TRIGGER receiver_supplement_lineage_guard BEFORE INSERT ON packets
WHEN json_type(NEW.summary,'$.supplement') IS NOT 'object' AND EXISTS(SELECT 1 FROM items JOIN packets ON packets.id=items.current_packet WHERE items.id=NEW.item AND json_type(packets.summary,'$.supplement')='object')
BEGIN SELECT RAISE(ABORT,'supplement_lineage_must_be_retained'); END`;
const compositionGuard = `CREATE TRIGGER composition_receiver_guard BEFORE UPDATE ON operations
WHEN NEW.status='receiving' AND EXISTS(SELECT 1 FROM packets WHERE id=NEW.packet AND json_type(summary,'$.composition')='object' AND json_extract(summary,'$.composition.sha256') IS NOT json_extract(NEW.result,'$.receiver.subjectSha256'))
BEGIN SELECT RAISE(ABORT,'composition_receiver_subject_required'); END`;
const correctionGuard = `CREATE TRIGGER receiver_correction_guard BEFORE UPDATE ON operations
WHEN NEW.status='receiving' AND EXISTS(SELECT 1 FROM packets WHERE id=NEW.packet AND json_type(summary,'$.correction')='object' AND json_extract(summary,'$.correction.sha256') IS NOT json_extract(NEW.result,'$.receiver.correctionSha256'))
BEGIN SELECT RAISE(ABORT,'receiver_correction_input_required'); END`;
const correctionLineageGuard = `CREATE TRIGGER receiver_correction_lineage_guard BEFORE INSERT ON packets
WHEN json_type(NEW.summary,'$.correction') IS NOT 'object' AND EXISTS(SELECT 1 FROM items JOIN packets ON packets.id=items.current_packet WHERE items.id=NEW.item AND json_type(packets.summary,'$.correction')='object')
BEGIN SELECT RAISE(ABORT,'receiver_correction_lineage_required'); END`;
export function materialIdentity(bytes: Buffer): string {
  const text = new TextDecoder('utf8', { fatal: true }).decode(bytes);
  try { return hash('json:' + canonical(JSON.parse(text))); } catch { return hash('text:' + text); }
}
// A pre-opened older receiver cannot send the dependent stage without its
// bound upstream judgment. Same database/operations, no competing scheduler.
const pairPlanGuard = `CREATE TRIGGER pair_receiver_plan_guard BEFORE UPDATE ON operations
WHEN NEW.status='receiving' AND (OLD.status!='receiving' OR (json_extract(OLD.result,'$.receiver.phase')='reserved' AND json_extract(NEW.result,'$.receiver.phase')='dispatch_registered'))
AND EXISTS(SELECT 1 FROM events p WHERE p.kind='pair_registered' AND (json_extract(p.data,'$.first.item')=NEW.item OR json_extract(p.data,'$.second.item')=NEW.item))
AND NOT EXISTS(SELECT 1 FROM events p WHERE p.kind='pair_registered'
 AND ((json_extract(p.data,'$.first.item')=NEW.item AND json_extract(p.data,'$.first.planSha256')=json_extract(NEW.result,'$.receiver.planSha256') AND json_extract(p.data,'$.first.packet')=NEW.packet)
 OR (json_extract(p.data,'$.second.item')=NEW.item AND json_extract(p.data,'$.second.planSha256')=json_extract(NEW.result,'$.receiver.planSha256') AND json_extract(p.data,'$.second.packet')=NEW.packet)))
BEGIN SELECT RAISE(ABORT,'paired_receiver_plan_changed'); END`;
const pairGuard = `CREATE TRIGGER pair_receiver_stage_guard BEFORE UPDATE ON operations
WHEN NEW.status='receiving' AND (OLD.status!='receiving' OR (json_extract(OLD.result,'$.receiver.phase')='reserved' AND json_extract(NEW.result,'$.receiver.phase')='dispatch_registered'))
AND EXISTS(SELECT 1 FROM events p WHERE p.kind='pair_registered' AND json_extract(p.data,'$.second.item')=NEW.item)
AND NOT EXISTS(
 SELECT 1 FROM events p JOIN items ai ON ai.id=json_extract(p.data,'$.first.item')
 JOIN items bi ON bi.id=json_extract(p.data,'$.second.item')
 JOIN operations a ON a.item=ai.id AND a.packet=json_extract(p.data,'$.first.packet')
 WHERE p.kind='pair_registered' AND bi.id=NEW.item
 AND ai.current_packet=a.packet AND bi.current_packet=NEW.packet AND NEW.packet=json_extract(p.data,'$.second.packet')
 AND ai.observation_conflict=0 AND bi.observation_conflict=0 AND a.status='complete'
 AND json_extract(a.result,'$.receiver.planSha256')=json_extract(p.data,'$.first.planSha256')
 AND json_extract(a.result,'$.receiver.phase')='returned'
 AND json_extract(a.result,'$.receiver.judgment.verdict')='ACCEPT_WITHIN_SCOPE'
 AND json_extract(NEW.result,'$.receiver.prerequisite.operation')=a.id
 AND json_extract(NEW.result,'$.receiver.prerequisite.bindingHash')=json_extract(a.result,'$.receiver.bindingHash')
 AND json_extract(NEW.result,'$.receiver.prerequisite.judgment')=json_extract(a.result,'$.receiver.judgment')
)
BEGIN SELECT RAISE(ABORT,'paired_reception_stage_blocked'); END`;
const schema = `
CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE blobs(hash TEXT PRIMARY KEY, bytes BLOB NOT NULL);
CREATE TABLE items(id TEXT PRIMARY KEY, candidate TEXT NOT NULL, context TEXT NOT NULL, current_packet INTEGER, created_at TEXT NOT NULL, latest_observation TEXT, latest_source_observation TEXT, observation_conflict INTEGER NOT NULL DEFAULT 0);
CREATE TABLE packets(id INTEGER PRIMARY KEY AUTOINCREMENT, item TEXT NOT NULL REFERENCES items(id), fingerprint TEXT NOT NULL, manifest_hash TEXT NOT NULL, report_hash TEXT NOT NULL, context_hash TEXT NOT NULL, summary TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE observations(item TEXT NOT NULL, fingerprint TEXT NOT NULL, manifest_hash TEXT NOT NULL, report_hash TEXT NOT NULL, context_hash TEXT NOT NULL, observed_at TEXT NOT NULL, UNIQUE(item,manifest_hash,report_hash,context_hash));
CREATE TABLE operations(id TEXT PRIMARY KEY, item TEXT NOT NULL REFERENCES items(id), packet INTEGER NOT NULL UNIQUE REFERENCES packets(id), target TEXT NOT NULL, generation INTEGER NOT NULL, run_ref TEXT NOT NULL, status TEXT NOT NULL, started_at TEXT NOT NULL, finished_at TEXT, result TEXT);
CREATE TABLE claims(target TEXT PRIMARY KEY, operation TEXT NOT NULL UNIQUE REFERENCES operations(id), generation INTEGER NOT NULL);
CREATE TABLE controls(scope TEXT NOT NULL, kind TEXT NOT NULL, stopped INTEGER NOT NULL, revision INTEGER NOT NULL, source TEXT NOT NULL, requested_at TEXT NOT NULL, effective_at TEXT NOT NULL, PRIMARY KEY(scope,kind));
CREATE TABLE events(id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, object TEXT NOT NULL, data TEXT NOT NULL, observed_at TEXT NOT NULL);
PRAGMA user_version=3;
`;

export class QueueStore {
  private continuationCapture:ManagedRepairCapture|undefined;
  async withRepairContinuation<T>(reference:RepairContinuation|undefined,action:()=>Promise<T>):Promise<T>{
    if(!reference)return action();
    if(this.continuationCapture)throw new Error('repair_continuation_already_active');
    return withManagedRepairCapture({store:this.directory,operation:reference.operation,bindingHash:reference.bindingHash},()=>this.managedRepairOriginal(reference.operation),async capture=>{
      this.continuationCapture=capture;try{return await action();}finally{this.continuationCapture=undefined;}
    });
  }
  private publicationEffectCapabilities=new Map<string,{operation:string;stage:string}>();
  private activePublicationEffect:{operation:string;stage:string;directory:string;binding:Row}|null=null;
  private static databaseFileId(path:string){
    const s=lstatSync(path,{bigint:true});
    if(!s.isFile()||s.nlink!==1n||realpathSync(path)!==path)throw new Error('formal_delivery_source_changed');
    return `${s.dev}:${s.ino}`;
  }
  private constructor(readonly directory: string, private db: DatabaseSync,private readonly databaseFile:string) {}
  static async create(directory: string, repository: string, seats = 2): Promise<QueueStore> {
    if (!repoPattern.test(repository) || !Number.isInteger(seats) || seats < 1 || seats > 8) throw new Error('invalid_queue_scope');
    await privateDirectory(directory, true);
    const path = join(directory, 'queue.sqlite'); await writeFile(path, '', { flag: 'wx', mode: 0o600 });
    const file=QueueStore.databaseFileId(path), db = new DatabaseSync(path); const q = new QueueStore(directory, db,file);
    try {
      db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
      q.transaction(() => { db.exec(schema); db.prepare('INSERT INTO meta VALUES (?,?)').run('repository', repository.toLowerCase()); db.prepare('INSERT INTO meta VALUES (?,?)').run('seats', String(seats)); db.prepare('INSERT INTO meta VALUES (?,?)').run('mode', 'shadow'); });
      await chmod(path, 0o600); return q;
    } catch (e) { db.close(); throw e; }
  }
  static async open(directory: string): Promise<QueueStore> {
    return this.connect(directory, false);
  }
  static async observe(directory: string, receiverMetadataFor: readonly string[] = [], invalidOutputFor: readonly string[] = [], collaborationFor: readonly string[] = [], selected?:readonly string[]): Promise<Row> {
    const q = await this.connect(directory, true);
    try { return q.status(receiverMetadataFor,invalidOutputFor,collaborationFor,selected); } finally { q.close(); }
  }
  /** Read only the original queue/task repository binding. Project selection
   * must not initialize executors or inspect every other task's reports. */
  static async observeWorkbenchRepository(directory:string,items:readonly string[]){
    const q=await this.connect(directory,true);
    try{q.db.exec('BEGIN');const repository=(q.db.prepare("SELECT value FROM meta WHERE key='repository'").get() as Row).value;
      if(typeof repository!=='string'||!repoPattern.test(repository))throw new Error('workbench_repository_unknown');
      for(const id of items){const candidate=parse(q.item(id),'candidate');if(candidate.repository?.toLowerCase()!==repository.toLowerCase())throw new Error('workbench_repository_mismatch');}
      return repository.toLowerCase() as string;
    }finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}
  }
  static async observeReceptionScope(directory:string,item:string){
    const q=await this.connect(directory,true);
    try{
      q.db.exec('BEGIN');
      const selected=q.item(item),candidate=parse(selected,'candidate');
      if(candidate.kind==='development-task')return {anchor:null,individual:false,subjects:[]};
      const anchor=q.formalDeliveryAnchor(item),packet=q.packet(selected.current_packet),summary=parse(packet,'summary');
      const composition=(summary.composition??(summary.integration?q.integrationMaterial(packet,true)?.source.composition:null)) as Composition|undefined;
      if(summary.integration&&!composition)throw new Error('formal_delivery_source_unavailable');
      return {anchor,individual:!composition&&!summary.actualMerge,subjects:composition?currentMembers(composition):[anchor]};
    }finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}
  }
  static async observeManagedRelease(directory:string,query:ManagedReleaseQuery){
    const q=await this.connect(directory,true);
    try{q.db.exec('BEGIN');return q.merges().releaseProof(query);}
    finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}
  }
  static async observeManagedReleaseCandidates(directory:string,commit:string){
    const q=await this.connect(directory,true);
    try{return q.merges().releaseCandidates(commit);}finally{q.close();}
  }
  /** Shared page/secretary reader. Operation identity is checked before any
   * original text is returned; the captured judgment is never rewritten. */
  static async observeReceptionReport(directory:string,itemId:string,operation:string){
    const q=await this.connect(directory,true);
    try{q.db.exec('BEGIN');const selected=q.db.prepare('SELECT item FROM operations WHERE id=?').get(operation) as Row|undefined;if(selected?.item!==itemId)throw new Error('report_not_found');const {op,result,receiver}=q.receiverOperation(operation);
      const item=q.item(itemId),packet=q.packet(op.packet),e=q.packetEvidence(packet),r=q.currentReceiverResult(op,result)?.receiver,j=receiver?.judgment;
      const invalid=receiver?.invalidResult,report=invalid?q.blob(invalid.finalTextSha256).toString():j?.report;if(typeof report!=='string')throw new Error('report_not_found');
      const material=parse(packet,'summary'),sources=(e.manifest.rounds??[]).flatMap((round:any)=>(round.sources??[]).map((s:any)=>({id:s.id,url:s.url,bodySha256:s.bodyHash,observedAt:round.finishedAt??round.startedAt})));
      return JSON.parse(JSON.stringify({operation,judgmentId:invalid?null:j.judgmentId,verdict:invalid?'INVALID_RESULT':j.verdict,report,reportSha256:hash(report),findings:invalid?[]:j.findings,stage:invalid?'returned_invalid':r.currentMaterialMatches===false?'historical_result':'returned',nativeExecution:q.receiverMetadata(receiver),...(invalid?{invalidResult:invalid}:{}),...(receiver?.subject?{subject:receiver.subject,subjectSha256:receiver.subjectSha256}:{}),
        originalCandidate:e.manifest.candidate,scope:e.context.scope,arrangement:e.context.arrangement,packet:op.packet,currentPacket:item.current_packet,fingerprint:packet.fingerprint,manifestSha256:packet.manifest_hash,verificationSha256:packet.report_hash,inputSha256:receiver?.inputSha256,bindingHash:receiver?.bindingHash,materialMatchedAtReturn:r?.materialMatchedAtReturn,currentMaterialMatches:r?.currentMaterialMatches,
        supplement:material.supplement?{previousPacket:material.supplement.previousPacket,previousOperation:material.supplement.previousOperation,source:material.supplement.source,reason:material.supplement.reason,material:material.supplement.material}:null,sourceReferences:sources,productionActionAllowed:false}));
    }finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}
  }
  static async observeCompositionReview(directory:string,item:string,operation?:string){
    const q=await this.connect(directory,true);
    try{
      q.db.exec('BEGIN');
      const current=q.item(item).current_packet,packet=q.packet(current);
      if(!parse(packet,'summary').composition&&!parse(packet,'summary').actualMerge)throw new Error('report_not_found');
      const reports=q.db.prepare(`SELECT o.id AS operation,o.packet FROM operations o
        JOIN events e ON e.object=o.id AND e.kind IN ('composition_review_returned','composition_review_closed_partial')
        WHERE o.item=? ORDER BY e.id DESC LIMIT 64`).all(item) as Array<{operation:string;packet:number}>;
      const report=operation?reports.find(r=>r.operation===operation):undefined;
      if(operation&&!report)throw new Error('report_not_found');
      const saved=report?q.compositionReviewState(item,report.packet):
        q.holdingCompositionReview(item)??q.compositionReviewState(item,current);
      if(operation&&!saved?.result&&!saved?.partial)throw new Error('report_not_found');
      let state='waiting',reason:string|undefined,originalsVerified=false,turns:CompositionReviewPartial['turns'];
      let heldFindings:CompositionReviewResult['unresolvedFindings'];
      if(saved?.result&&(operation||!saved.stopped&&saved.result.approved)){
        try{
          const original=await readCompositionReviewOriginal(saved.record,q);
          if(original&&canonical(original.archived)===canonical(saved.result)){
            original.assertOriginals();turns=original.turns;originalsVerified=true;
            if(saved.result.approved&&!original.result.approved)heldFindings=original.result.unresolvedFindings;
          }
        }catch{/* The saved reports stay readable even if the capture cannot be verified. */}
      }
      if(operation&&saved?.partial)try{
        q.assertCompositionPartial(saved.record,saved.partial);
        originalsVerified=true;
      }catch{/* The historical first report remains readable. */}
      if(saved?.stopped){
        state='stopped';
        if(saved.holdsTarget)reason='formal_composition_review_stop_settlement_pending';
      }
      else if(saved?.result&&saved.record.plan.packet!==current)state='historical';
      else if(saved?.partial?.unjudged){state='needs_evidence';reason=saved.partial.unjudged.reason;}
      else if(saved&&!saved.result)state='pending_or_unknown';
      else if(heldFindings?.length){state='needs_evidence';reason='formal_composition_review_prior_blockers';}
      else if(saved?.result&&!saved.result.approved)state='needs_evidence';
      else try{
        if(saved&&!originalsVerified)throw new Error('formal_composition_review_originals_unavailable');
        const authority=new AuthorityRecords(q.db,fn=>fn(),id=>q.authorityItem(id));
        const configured=q.db.prepare("SELECT 1 FROM meta WHERE key='owner_authority_profile'").get();
        const executionKind=saved?.record.executionKind??(configured&&authority.configuration().profile.executionKind==='fixture'?'fixture':'native_capture');
        const review=q.formalReceptionReview(item,current,executionKind);
        if(!review)state='not_required';
        else if(!('composition' in review))throw new Error('formal_delivery_composition_review_required');
        else if('own' in review){
          const basis=q.compositionReviewBasis(item,current,executionKind);
          assertCompositionGit(basis.git,basis.composition);
          state='pass';
        }else{
          if(review.git)assertCompositionGit(review.git.original,review.git.subject);
          state='members_applicable';
        }
      }catch(error){
        state=saved?'historical':'waiting';
        reason=error instanceof Error&&/^[a-z_]+$/.test(error.message)?error.message:'formal_delivery_composition_review_required';
      }
      const status={state,reason,executionKind:saved?.record.executionKind,holdsTarget:saved?.holdsTarget??false,
        sourceFreshness:'recorded_only_recheck_before_use' as const};
      if(!operation)return {...status,packet:current,operation:saved?.record.operation??null,operationPacket:saved?.record.plan.packet??null,
        stopped:saved?.stopped??false,reports};
      const {record,result,partial}=saved!;
      return {...status,operation,packet:record.plan.packet,subject:record.material.orderedComposition!.subject,
        originalsVerified,workSha256:record.workSha256,result,...(turns?{turns}:{}),...(heldFindings?{heldFindings}:{}),
        ...(partial?{partialReview:partial.review,...(partial.unjudged?{partialUnjudged:partial.unjudged}:{}),...(partial.turns?{partialTurns:partial.turns}:{})}:{})};
    }finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}
  }
  static async observeCompositionReviewOwner(directory:string,item:string,prefix:string){
    const q=await this.connect(directory,true);
    try{q.db.exec('BEGIN');return q.compositionReviewOwner(item,prefix);}
    finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}
  }
  compositionReviewOwner(item:string,prefix:string){
    const read=()=>{
      const selected=this.authorityItem(item),authority=new AuthorityRecords(this.db,fn=>fn(),id=>this.authorityItem(id));
      const owner=authority.forScope(selected.context.scope.id,{item,target:selected.candidate.targetRef});
      const requests=owner.requests.filter(request=>request.proposal.kind==='confirm_action'&&
        request.proposal.performerRole==='background'&&authority.proposal(request.proposalSha256).requestId.startsWith(prefix));
      return {requests,adoption:owner.currentAdoption};
    };
    return this.db.isTransaction?read():this.transaction(read);
  }
  static async observeTaskEventSource(directory:string,itemId:string){
    const q=await this.connect(directory,true);
    try{q.db.exec('BEGIN');const item=q.item(itemId),candidate=parse(item,'candidate'),events=new EventRecords(q.db,fn=>fn(),directory),profile=events.configuration();
      if(candidate.kind==='development-task'||profile.repository.toLowerCase()!==candidate.repository.toLowerCase()||!profile.prs.includes(candidate.pr))throw new Error('secretary_source_task_not_registered');
      return {candidate,profile,recordedSource:events.status().subjects.find(s=>s.pr===candidate.pr),applicability:q.itemStatus(item).eventSource,currentPacket:item.current_packet};
    }finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}
  }
  static async observeMessageReport(directory:string,item:string,run:string,message:string){
    const q=await this.connect(directory,true);try{q.db.exec('BEGIN');return q.collaborationView().messageReport(item,run,message);}finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}
  }
  static async observeJudgmentFeedback(directory:string,item:string,selected?:{judgment:string;feedback:string}){
    const q=await this.connect(directory,true);try{q.db.exec('BEGIN');q.item(item);const records=new ReviewRecords(q.db,fn=>fn(),(id,current)=>q.reviewSource(id,current),()=>{throw new Error('readonly_view_cannot_authorize');});return records.judgmentFeedback(item,selected);}finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}
  }
  static async observeOwnerTask(directory:string,item:string){
    const q=await this.connect(directory,true);try{q.db.exec('BEGIN');const selected=q.authorityItem(item),a=new AuthorityRecords(q.db,fn=>fn(),id=>q.authorityItem(id));return {...a.forScope(selected.context.scope.id,{item,target:selected.candidate.targetRef}),taskCurrent:selected.current,taskScope:selected.context.scope,target:selected.candidate.targetRef};}finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}
  }
  static async observeOwnerBaseline(directory:string,item:string,sha:string){
    const q=await this.connect(directory,true);try{q.db.exec('BEGIN');const c=q.authorityItem(item),a=new AuthorityRecords(q.db,fn=>fn(),id=>q.authorityItem(id)),request=a.forScope(c.context.scope.id,{item,target:c.candidate.targetRef}).requests.find(r=>r.proposalSha256===sha&&r.proposal.kind==='accept_baseline');if(!request)throw new Error('baseline_not_selected');return {...a.baselineContents(sha),applied:request.applied,sourceUrl:request.sourceUrl,executionKind:a.configuration().profile.executionKind,sourceFreshness:'recorded_only_recheck_before_use'};}finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}
  }
  static async observeScopeFollowups(directory:string,item:string){const q=await this.connect(directory,true);try{q.db.exec('BEGIN');const records=q.taskScopeFollowupRecords(fn=>fn());return {original:records.view(item),followups:records.status(item)};}finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}}
  static async observeDeliveries(directory:string,batches:readonly string[]){
    if(!batches.length||batches.length>8||new Set(batches).size!==batches.length)throw new Error('delivery_selection_invalid');
    const q=await this.connect(directory,true);try{q.db.exec('BEGIN');return batches.map(sha=>q.deliveryRecords(fn=>fn()).state(sha));}finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}
  }
  static async observeSelectedDeliveries(directory:string,items:readonly string[]){
    if(!items.length||items.length>8||new Set(items).size!==items.length)throw new Error('delivery_preparation_selection_invalid');
    const q=await this.connect(directory,true);try{q.db.exec('BEGIN');return q.deliveryRecords(fn=>fn()).forSelectedItems(q.selectedDeliveryItems(items).map(s=>s.item));}finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}
  }
  private selectedDeliveryItems(items:readonly string[]){const selected=new Map<string,string>();for(const root of items){const c=this.authorityItem(root),family=c.candidate.kind==='development-task'?this.taskScopeFollowupRecords(fn=>fn()).selectedTasks(root):[root];for(const item of family)if(!selected.has(item))selected.set(item,root);}return [...selected].map(([item,selectedFrom])=>({item,selectedFrom}));}
  static async observeDeliveryPreparation(directory:string,items:readonly string[]){
    if(!items.length||items.length>8||new Set(items).size!==items.length)throw new Error('delivery_preparation_selection_invalid');
    const q=await this.connect(directory,true);try{q.db.exec('BEGIN');const a=new AuthorityRecords(q.db,fn=>fn(),id=>q.authorityItem(id));return q.selectedDeliveryItems(items).map(({item,selectedFrom})=>{const c=q.authorityItem(item),base={item,selectedFrom,packet:c.packet,fingerprint:c.fingerprint,candidate:c.candidate,current:c.current,scope:c.context.scope,sourceFreshness:'not_rechecked'};try{const owner=a.forScope(c.context.scope.id,{item,target:c.candidate.targetRef});return {...base,ownerAvailable:true,currentAdoption:owner.currentAdoption,currentScope:owner.currentScope,issue:owner.issue,executionKind:owner.executionKind};}catch(e){return {...base,ownerAvailable:false,reason:e instanceof Error?e.message:'delivery_owner_source_unavailable'};}});}finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}
  }
  registerWorkbenchDelivery(anchor:string,allowed:readonly string[],p:{requestId:string;title:string;issue:number;adoption:string;previous:string|null;members:Array<{item:string;packet:number;fingerprint:string}>;scenarios:Array<{id:string;title:string;expected:string;members:string[]}>}){return this.transaction(()=>{
    if(!allowed.includes(anchor)||!p.members.some(m=>m.item===anchor)||p.members.some(m=>!allowed.includes(m.item)))throw new Error('delivery_preparation_member_not_selected');
    const c=this.authorityItem(anchor),a=new AuthorityRecords(this.db,fn=>fn(),(id,source)=>this.authorityItem(id,source)),owner=a.forScope(c.context.scope.id,{item:anchor,target:c.candidate.targetRef});
    if(!c.current||owner.currentAdoption!==p.adoption||owner.currentScope?.kind!=='adopt_scope'||owner.currentScope.scopeVersion!==c.context.scope.version)throw new Error('delivery_preparation_current_adoption_required');
    const records=this.deliveryRecords(fn=>fn()),prior=p.previous?records.manifest(p.previous):null;
    if(prior&&prior.members.some(m=>!allowed.includes(m.item)))throw new Error('delivery_preparation_previous_not_selected');
    const batch={schemaVersion:1,kind:'tongxu-delivery-batch',id:prior?.id??'workbench-'+hash(canonical([anchor,p.requestId])).slice(0,48),revision:(prior?.revision??0)+1,previous:p.previous,repository:c.candidate.repository,issue:p.issue,title:p.title,source:'workbench-fixed-material:'+hash(canonical(p)),target:c.candidate.targetRef,scope:{id:c.context.scope.id,version:c.context.scope.version,adoption:p.adoption},goals:owner.currentScope.body.goals,nonGoals:owner.currentScope.body.nonGoals,members:p.members,scenarios:p.scenarios,related:prior?.related??[]};
    const history=records.forSelectedItems(allowed);if(history.length>=64&&!history.some(b=>b.batchSha256===hash(canonical(batch))))throw new Error('delivery_preparation_history_limit');
    // Reader capacity belongs to the original member, including shared batches
    // hidden by the current page selection. Changing selection cannot free it.
    for(const member of p.members){const current=records.forItem(member.item);if(current.length>=8&&!current.some(b=>b.id===batch.id))throw new Error('delivery_preparation_batch_limit');}
    return {...records.register(Buffer.from(canonical(batch))),modelStarted:false,newModelRequests:0,newVerificationRuns:0,permissionGranted:false};
  });}
  static async observeDeliveryValidation(directory:string,id:string){const q=await this.connect(directory,true);try{q.db.exec('BEGIN');return q.deliveryValidationRecords(fn=>fn()).state(id);}finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}}
  static async observeDeliveryValidationReport(directory:string,id:string){const q=await this.connect(directory,true);try{q.db.exec('BEGIN');return q.deliveryValidationRecords(fn=>fn()).assessmentMaterial(id);}finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}}
  static async observeDeliveryAssessment(directory:string,id:string,fullReport=false){const q=await this.connect(directory,true);try{q.db.exec('BEGIN');const a=q.deliveryAssessmentRecords(fn=>fn());return fullReport?a.report(id):a.state(id);}finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}}
  static async observeTaskDeliveryReport(directory:string,item:string,id:string){const q=await this.connect(directory,true);try{q.db.exec('BEGIN');q.item(item);const report=q.deliveryAssessmentRecords(fn=>fn()).report(id),batch=q.deliveryRecords(fn=>fn()).manifest(report.batchSha256);if(!batch.members.some(m=>m.item===item))throw new Error('delivery_assessment_outside_task');return report;}finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}}
  static async observeTaskDeliveries(directory:string,item:string){const q=await this.connect(directory,true);try{q.db.exec('BEGIN');q.item(item);return q.deliveryRecords(fn=>fn()).forItem(item);}finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}}
  static async observeDeliveryRequests(directory:string,sha:string):Promise<Row[]>{const q=await this.connect(directory,true);try{
    q.db.exec('BEGIN');const batch=q.deliveryRecords(fn=>fn()).state(sha),a=new AuthorityRecords(q.db,fn=>fn(),id=>q.authorityItem(id)),rows=q.db.prepare("SELECT data FROM events WHERE kind='authority_proposal_prepared' AND json_extract(data,'$.kind')='delivery_outcome' AND (json_extract(data,'$.batchSha256')=? OR json_extract(data,'$.batchSha256') IS NULL) ORDER BY id").all(sha) as Row[];
    if(rows.length>64)throw new Error('delivery_outcome_request_history_limit');return rows.flatMap<Row>(row=>{const ref=JSON.parse(row.data);try{const prepared=a.proposal(ref.proposalSha256),p=prepared.proposal;if(p.kind!=='delivery_outcome'||p.batchSha256!==sha){if(ref.batchSha256===sha)throw new Error('delivery_outcome_preparation_changed');return [];}
      return [{proposalSha256:ref.proposalSha256,available:true,requestId:prepared.requestId,createdAt:prepared.createdAt,repository:prepared.repository,issue:prepared.issue,proposal:p,applied:batch.outcomes.some(o=>o.proposalSha256===ref.proposalSha256),current:batch.currentVersion&&batch.currentMaterials&&batch.scope.currentAdoption&&batch.evidenceSha256===p.evidenceSha256&&batch.latestOutcomeDecision===p.previousOutcome}];
    }catch(e){return [{proposalSha256:ref.proposalSha256,available:false,reason:e instanceof Error?e.message:'delivery_outcome_preparation_unavailable'}];}});
  }finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}}
  private collaborationView(){
    const noAction=()=>{throw new Error('readonly_view_cannot_authorize');},m=new MessageRecords(this.db,fn=>fn(),this.directory,id=>this.authorityItem(id),noAction),r=this.resourceRecords(fn=>fn()),c=this.coordinationRecords(fn=>fn()),mr=this.messageResourceRecords(fn=>fn()),repair=new ReviewRecords(this.db,fn=>fn(),noAction,noAction);
    return new CollaborationView(this.db,{item:id=>this.authorityItem(id),message:run=>m.status(run),messageAssociation:run=>this.taskInboxRecords(fn=>fn()).associationStatus(run),messageClosedUnstarted:run=>this.deliveryAssessmentRecords(fn=>fn()).messageClosedUnstarted(run)||this.taskInboxRecords(fn=>fn()).messageClosedUnstarted(run),coordination:id=>c.status(id),coordinationReference:id=>c.reference(id),resource:id=>r.status(id),settled:id=>r.settledOutcome(id),messageResource:run=>mr.state(run),repair:id=>repair.state(id)});
  }
  private static async connect(directory: string, readOnly: boolean): Promise<QueueStore> {
    await privateDirectory(directory, false);
    return this.connectStored(directory,readOnly);
  }
  private static connectStored(directory:string,readOnly:boolean){
    const stat=lstatSync(directory);
    if(!stat.isDirectory()||(stat.mode&0o077)||realpathSync(directory)!==directory)throw new Error('invalid_queue_storage');
    for (const name of ['queue.sqlite', 'queue.sqlite-wal', 'queue.sqlite-shm']) {
      try { const st = lstatSync(join(directory, name)); if (!st.isFile() || st.isSymbolicLink() || st.nlink !== 1 || (st.mode & 0o077)) throw new Error('invalid_queue_storage'); }
      catch (e) { if (name === 'queue.sqlite' || (e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
    }
    const path=join(directory,'queue.sqlite'), file=this.databaseFileId(path), db = new DatabaseSync(path, { readOnly });
    try {
      db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;');
      if (readOnly) db.exec('PRAGMA query_only=ON;');
      const version = queueFeatureVersion(db);
      if (![3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16].includes(version) || (db.prepare("SELECT value FROM meta WHERE key='mode'").get() as Row)?.value !== 'shadow') throw new Error('unsupported_queue_schema_or_mode');
      return new QueueStore(directory, db,file);
    } catch (e) { db.close(); throw e; }
  }
  close(): void { this.db.close(); }
  enableReceiver(): Row {
    return this.transaction(() => {
      const version = queueFeatureVersion(this.db);
      if ([4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16].includes(version) && this.receiverGuardsInstalled()) return { receiverEnabled: true, duplicate: true, productionActionAllowed: false };
      if (![3, 4].includes(version) || (this.db.prepare('SELECT COUNT(*) AS n FROM claims').get() as Row).n || (this.db.prepare("SELECT COUNT(*) AS n FROM operations WHERE status!='complete'").get() as Row).n) throw new Error('queue_has_active_or_unknown_operation');
      // Same tables/ledger, explicit format opt-in. Older v3 clients must refuse
      // rather than evaluate and release a claim owned by a native receiver.
      this.db.exec(`
CREATE TRIGGER IF NOT EXISTS receiver_record_guard BEFORE UPDATE ON operations
WHEN json_type(OLD.result,'$.receiver')='object' AND (NEW.packet!=OLD.packet OR json_extract(NEW.result,'$.receiver.bindingHash') IS NOT json_extract(OLD.result,'$.receiver.bindingHash'))
BEGIN SELECT RAISE(ABORT,'receiver_record_is_bound'); END;
CREATE TRIGGER IF NOT EXISTS receiver_claim_guard BEFORE DELETE ON claims
WHEN EXISTS(SELECT 1 FROM operations WHERE id=OLD.operation AND status='receiving')
BEGIN SELECT RAISE(ABORT,'receiver_claim_active'); END;
`);setQueueFeatureVersion(this.db,4);
      this.event('receiver_format_enabled', this.directory, { from: version, to: 4, guardsInstalled: true });
      return { receiverEnabled: true, schemaVersion: 4, productionActionAllowed: false };
    });
  }
  enableSupplements(): Row {
    return this.transaction(() => {
      const version = queueFeatureVersion(this.db);
      if ([6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16].includes(version) && this.supplementGuardInstalled()) return { supplementsEnabled: true, duplicate: true, productionActionAllowed: false };
      if (![4, 5, 6].includes(version) || !this.receiverGuardsInstalled()) throw new Error('enable_receiver_before_supplements');
      if ((this.db.prepare('SELECT COUNT(*) AS n FROM claims').get() as Row).n || (this.db.prepare("SELECT COUNT(*) AS n FROM operations WHERE status!='complete'").get() as Row).n) throw new Error('queue_has_active_or_unknown_operation');
      this.db.exec(`DROP TRIGGER IF EXISTS receiver_packet_material_guard; DROP TRIGGER IF EXISTS receiver_supplement_lineage_guard; ${supplementGuard}; ${supplementLineageGuard};`);setQueueFeatureVersion(this.db,6);
      this.event('receiver_supplements_enabled', this.directory, { from: version, to: 6 });
      return { supplementsEnabled: true, schemaVersion: 6, productionActionAllowed: false };
    });
  }
  requireReceiverMode(): void { if (![4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16].includes(queueFeatureVersion(this.db))) throw new Error('receiver_mode_not_enabled'); }
  enableCompositions(): Row {
    return this.transaction(()=>{
      const version=queueFeatureVersion(this.db);
      if([10,11,12,13,14,15,16].includes(version)){this.requireCompositionMode();return {enabled:true,duplicate:true,productionActionAllowed:false};}
      if(version!==9)throw new Error('enable_review_records_before_compositions');
      if((this.db.prepare('SELECT COUNT(*) AS n FROM claims').get() as Row).n||(this.db.prepare("SELECT COUNT(*) AS n FROM operations WHERE status!='complete'").get() as Row).n)throw new Error('queue_has_active_or_unknown_operation');
      this.db.exec(compositionGuard+';');setQueueFeatureVersion(this.db,10);this.event('composition_format_enabled',this.directory,{from:version,to:10});return {enabled:true,duplicate:false,productionActionAllowed:false};
    });
  }
  private requireCompositionMode(){if(![10,11,12,13,14,15,16].includes(queueFeatureVersion(this.db))||(this.db.prepare("SELECT sql FROM sqlite_schema WHERE name='composition_receiver_guard'").get() as Row)?.sql!==compositionGuard)throw new Error('compositions_not_enabled');}
  enableReceiverCorrections(): Row {
    return this.transaction(() => {
      const version = queueFeatureVersion(this.db);
      if ([11,12,13,14,15,16].includes(version)) { this.requireCorrections(); return { enabled: true, duplicate: true }; }
      if (version !== 10) throw new Error('enable_compositions_before_corrections');
      this.requireCompositionMode();
      if ((this.db.prepare('SELECT COUNT(*) AS n FROM claims').get() as Row).n || (this.db.prepare("SELECT COUNT(*) AS n FROM operations WHERE status!='complete'").get() as Row).n) throw new Error('queue_has_active_or_unknown_operation');
      if ((this.db.prepare("SELECT COUNT(*) AS n FROM events a WHERE a.kind='overall_review_dispatched' AND NOT EXISTS(SELECT 1 FROM events b WHERE b.object=a.object AND b.id>a.id AND b.kind IN ('overall_review_result','overall_review_closed_unstarted'))").get() as Row).n) throw new Error('queue_has_active_or_unknown_overall_review');
      this.db.exec(correctionGuard + ';' + correctionLineageGuard + ';');setQueueFeatureVersion(this.db,11);
      this.event('receiver_correction_format_enabled', 'receiver-correction', { from: 10, to: 11 }); return { enabled: true, duplicate: false };
    });
  }
  private requireCorrections() {
    if (![11,12,13,14,15,16].includes(queueFeatureVersion(this.db)) || ![['receiver_correction_guard',correctionGuard],['receiver_correction_lineage_guard',correctionLineageGuard]].every(([name,sql]) => (this.db.prepare("SELECT sql FROM sqlite_schema WHERE name=?").get(name!) as Row)?.sql === sql)) throw new Error('receiver_corrections_not_enabled');
  }
  enableTasks():Row {
    return this.transaction(()=>{
      const version=queueFeatureVersion(this.db);
      this.requireCorrections();
      if([15,16].includes(version)){if((this.db.prepare("SELECT sql FROM sqlite_schema WHERE name='development_task_operation_guard'").get() as Row)?.sql!==taskOperationGuard)throw new Error('development_task_format_not_enabled');return {enabled:true,duplicate:true,schemaVersion:version};}
      if(![11,12,13,14].includes(version))throw new Error('development_task_requires_current_queue_format');
      this.requireIdleTaskFormat();
      this.db.exec(taskOperationGuard+';');setQueueFeatureVersion(this.db,15);this.event('development_task_format_enabled',this.directory,{from:version,to:15});return {enabled:true,duplicate:false,schemaVersion:15};
    });
  }
  private requireIdleTaskFormat(){
      if(this.db.prepare("SELECT 1 FROM claims").get()||this.db.prepare("SELECT 1 FROM operations WHERE status!='complete'").get())throw new Error('queue_has_active_or_unknown_operation');
      if(this.db.prepare("SELECT 1 FROM events a WHERE a.kind='overall_review_dispatched' AND NOT EXISTS(SELECT 1 FROM events b WHERE b.object=a.object AND b.id>a.id AND b.kind IN ('overall_review_result','overall_review_closed_unstarted'))").get())throw new Error('queue_has_active_or_unknown_overall_review');
      if(this.db.prepare("SELECT 1 FROM events a WHERE a.kind='publication_intent' AND NOT EXISTS(SELECT 1 FROM events b WHERE b.object=a.object AND b.id>a.id AND b.kind='publication_verified' AND json_extract(a.data,'$.stage')=json_extract(b.data,'$.stage'))").get())throw new Error('queue_has_unresolved_publication');
      // Native runtimes are recorded in the same event ledger, not claims.
      const records=new MessageRecords(this.db,fn=>fn(),this.directory,id=>this.authorityItem(id),()=>{throw new Error('format_inspection_cannot_authorize');});
      for(const row of this.db.prepare("SELECT object FROM events WHERE kind='message_registered'").all() as Row[]){const m=records.status(row.object.slice(9));if(m.runtimes.some((r:Row)=>r.started&&(!r.ended||r.captureVerification?.proof.successfulCapture!==true&&r.ended.proof.knownUnstarted!==true))||m.messages.some((x:Row)=>['Unknown','Delivered'].includes(x.state)))throw new Error('queue_has_active_or_unknown_message');}
  }
  enableTaskLinks(){return this.transaction(()=>{
    const version=queueFeatureVersion(this.db);
    if(version===16){this.taskLinkRecords(fn=>fn()).configuration();return {enabled:true,duplicate:true,schemaVersion:16};}
    if(version!==15)throw new Error('enable_development_tasks_before_candidate_links');
    this.requireCorrections();this.requireIdleTaskFormat();
    this.db.prepare('INSERT INTO meta VALUES(?,?)').run('task_candidate_link_contract','exact-original-packets-v1');setQueueFeatureVersion(this.db,16);this.event('task_candidate_link_format_enabled',this.directory,{from:15,to:16});return {enabled:true,duplicate:false,schemaVersion:16};
  });}
  tasks(){return new TaskRecords(this.db,fn=>this.transaction(fn));}
  private taskRecords(){return new TaskRecords(this.db,fn=>fn());}
  taskLinks(){return this.taskLinkRecords(fn=>this.transaction(fn));}
  private taskLinkRecords(transaction:<T>(f:()=>T)=>T){return new TaskCandidateLinks(this.db,transaction,this.taskRecords(),id=>{const item=this.item(id);if(parse(item,'candidate').kind==='development-task')throw new Error('task_link_requires_individual_pr_candidate');const packet=this.packet(item.current_packet),e=this.packetEvidence(packet);return {...this.authorityItem(id),manifestSha256:packet.manifest_hash,verificationSha256:packet.report_hash,collection:e.manifest,verification:e.report};});}
  static ordinaryFormalTarget(store:string,source:string,requestId:string){
    const q=this.connectStored(store,true);
    try{
      q.db.exec('BEGIN');
      const records=q.issueImplementationRecords(fn=>fn()),root=records.findState(source,requestId);
      if(!root?.operation)return null;
      if(root.supplement)throw new Error('formal_original_project_work_changed');
      const family=records.requests(source).filter(row=>row.logicalOwner===root.task);
      const latest=family.findLast(row=>row.result?.status!=='cancelled_unstarted');
      const criteria=latest?.result&&!latest.stopped&&implementationFormalCriteria(records.original(source,latest.id),
        q.tasks().definition(latest.task),latest.result);
      const tasks=new Set([root.task,...family.filter(row=>row.result?.completeCapture&&row.result.tests?.passed&&
        ['completed','no_change'].includes(row.result.status)).map(row=>row.task)]);
      const linkRecords=q.taskLinkRecords(fn=>fn());
      return {target:{source,requestId,task:root.task,operation:root.operation},issue:root.issue,workflow:root.workflow,stopped:root.stopped,
        catalogSha256:root.plan?.catalogSha256,settled:root.phase==='returned'&&family.every(row=>row.phase==='returned'),
        ...(criteria?{coverage:{H:implementationResultHead(latest!.result!),criteria}}:{}),
        links:[...tasks].flatMap(task=>linkRecords.state(task))};
    }finally{q.close();}
  }
  async refreshTaskLinkSource(id:string){this.taskLinks().configuration();const p=this.tasks().definition(id),source=await observeTaskLinkSource(p);this.transaction(()=>{this.taskRecords().observe(p,source.observation);this.taskLinkRecords(fn=>fn()).observe(source);});return source;}
  formalReviews(){return this.formalReviewRecords(fn=>this.transaction(fn));}
  formalDeliveryAnchor(item:string){
    const c=parse(this.item(item),'candidate');
    if(c.kind==='development-task'||!Number.isSafeInteger(c.pr))throw new Error('formal_delivery_source_unavailable');
    return {repository:c.repository as string,pr:c.pr as number};
  }
  private assertFormalDeliveryAnchor(source:FormalDeliveryContext['sources'][number]){
    if(!sameFormalPR(this.formalDeliveryAnchor(source.item),source))throw new Error('formal_delivery_source_changed');
  }
  formalDeliveryContexts(){
    return (this.db.prepare("SELECT value FROM meta WHERE key LIKE 'formal-delivery-context:%'").all() as Row[])
      .map(row=>JSON.parse(this.blob(row.value).toString()) as FormalDeliveryContext);
  }
  registerFormalDeliveryContext(context:FormalDeliveryContext){
    return this.transaction(()=>{
      const bytes=Buffer.from(canonical(context)),sha=hash(bytes);
      this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(sha,bytes);
      this.db.prepare('INSERT INTO meta VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE value<>excluded.value')
        .run('formal-delivery-context:'+hash(context.plan.path),sha);
    });
  }
  private formalDeliveryMembers(packet:Row){
    const summary=parse(packet,'summary'),composition=summary.composition??(summary.integration?this.integrationMaterial(packet,false)?.source.composition:null);
    return composition?currentMembers(composition):[];
  }
  private openFormalDeliverySource(source:FormalDeliveryContext['sources'][number]){
    let other:QueueStore;
    try{other=QueueStore.connectStored(source.store,true);}
    catch{throw new Error('formal_delivery_source_unavailable');}
    try{
      other.db.exec('BEGIN');
      other.assertFormalDeliveryAnchor(source);
      return other;
    }catch(error){
      other.close();
      if(error instanceof Error&&error.message==='formal_delivery_source_changed')throw error;
      throw new Error('formal_delivery_source_unavailable',{cause:error});
    }
  }
  formalDeliveryReview(item:string,packet:number,executionKind:string):FormalDeliveryReview|null{
    return this.db.isTransaction?this.checkedFormalDeliveryReview(item,packet,executionKind):
      this.transaction(()=>this.checkedFormalDeliveryReview(item,packet,executionKind));
  }
  private withFormalDeliveryEffect<T>(delivery:Pick<FormalDeliveryCheckpoint,'originStore'|'integrationStores'>|null|undefined,effect:(assertFiles:()=>void)=>T):T{
    if(delivery?.integrationStores)return this.withFormalCompositionEffect(delivery.integrationStores,(_locked,assertFiles)=>effect(assertFiles));
    const store=delivery?.originStore;
    if(!store)return effect(()=>{});
    if(store===this.directory||this.db.isTransaction)throw new Error('formal_delivery_source_lock_order');
    let original:QueueStore;
    try{original=QueueStore.connectStored(store,false);}
    catch(error){throw new Error('formal_delivery_source_unavailable',{cause:error});}
    // As in published repair handoff, take the formal queue before the
    // consumer queue. The consumer rechecks the reference under both locks.
    try{return original.transaction(()=>effect(()=>{}));}finally{original.close();}
  }
  private withFormalCompositionEffect<T>(stores:readonly string[],effect:(locked:ReadonlyMap<string,QueueStore>,assertFiles:()=>void)=>T,commit=true):T{
    if(this.db.isTransaction)throw new Error('formal_delivery_source_lock_order');
    const queues=new Map<string,QueueStore>();
    try{
      // Include the consumer in the same order so overlapping compositions
      // never hold different first locks for the same set of queues.
      for(const store of [...new Set([...stores,this.directory])].sort()){
        try{
          const q=store===this.directory?this:QueueStore.connectStored(store,false);
          queues.set(store,q);
          q.db.exec('BEGIN IMMEDIATE');
        }catch(error){throw new Error('formal_delivery_source_unavailable',{cause:error});}
      }
      const result=effect(queues,()=>{
        for(const q of queues.values())if(QueueStore.databaseFileId(join(q.directory,'queue.sqlite'))!==q.databaseFile)
          throw new Error('formal_delivery_source_changed');
      });
      if(commit)this.db.exec('COMMIT');
      return result;
    }finally{
      for(const q of [...queues.values()].reverse()){
        if(q.db.isTransaction)q.db.exec('ROLLBACK');
        if(q!==this)q.close();
      }
    }
  }
  static withWorkflowReleaseSources<T>(directory:string,stores:readonly string[],effect:(locked:ReadonlyMap<string,QueueStore>,assertFiles:()=>void)=>T){
    const q=this.connectStored(directory,false);
    try{return q.withFormalCompositionEffect(stores,effect,false);}finally{q.close();}
  }
  workflowReleaseSnapshot(entry:string,item:string,operation:string){
    const read=()=>{
      const records=this.formalReviewRecords(fn=>fn()),state=records.state(operation);
      const row=this.item(item),packet=this.packet(row.current_packet),{context,report}=this.packetEvidence(packet);
      const latest=records.latestEntryOperation(entry),result=state.terminal?.result;
      const adoption=state.request.material.adoptedScope?.adoption;
      const owner=adoption?new AuthorityRecords(this.db,fn=>fn(),id=>this.authorityItem(id))
        .forScope(context.scope.id,{item,target:state.request.candidate.target}):null;
      const applicable=(!latest||latest===operation)&&!state.stopped&&!state.holdsTarget&&state.resourcesSettled&&
        state.request.executionKind==='native_capture'&&!state.request.peerMode&&result?.status==='pass'&&!result.formalPeer&&
        !row.observation_conflict&&(!owner||owner.currentAdoption===adoption);
      const inputs={latest,request:state.requestSha256??hash(canonical(state.request)),terminal:hash(canonical(result??null)),packet:packet.id,
        fingerprint:packet.fingerprint,report:packet.report_hash,adoption:owner?.currentAdoption,
        sources:this.eventSourceStates(row).map(({registered,current,materialBound,state,index,profile,reason})=>({registered,current,materialBound,
          candidate:state?.candidate,complete:state?.complete,material:index?.result?.semantic&&eventMaterialHash(index.result.semantic),profile,reason}))};
      return {applicable,sha256:hash(canonical(inputs)),reportId:report.id};
    };
    return this.db.isTransaction?read():this.transaction(read);
  }
  private ordinaryDeliveryWork(context:FormalDeliveryContext,source:FormalDeliveryContext['sources'][number],candidate:Row,catalogBytes:Buffer){
    if(!context.projectWork)return null;
    const catalog=JSON.parse(catalogBytes.toString());
    const entry=catalog.entries?.find((entry:Row)=>entry.id===source.entry&&entry.source===source.id);
    if(!entry?.issue)throw new Error('formal_delivery_configuration_changed');
    return ordinaryFormalWork(context.projectWork,{...source,H:candidate.H,B:candidate.B,target:candidate.targetRef},entry.issue);
  }
  private matchingFormalDeliverySources(contexts:FormalDeliveryContext[],subjects:Pick<Candidate,'repository'|'pr'>[]){
    const matches=new Map<string,{source:FormalDeliveryContext['sources'][number];context:FormalDeliveryContext}>();
    for(const context of contexts)for(const source of context.sources){
      if(!subjects.some(subject=>sameFormalPR(subject,source)))continue;
      const key=canonical(source),old=matches.get(key)?.context;
      if(old&&canonical([old.catalog,old.projectWork??null,old.implementation??null])!==
         canonical([context.catalog,context.projectWork??null,context.implementation??null]))
        throw new Error('formal_delivery_source_ambiguous');
      matches.set(key,{source,context});
    }
    if(contexts.some(context=>context.unresolved))throw new Error('formal_delivery_source_unavailable');
    return [...matches.values()];
  }
  private compositionMemberItems(member:Composition['subject']['members'][number],scopeId:string){
    const {candidate,manifestHash}=member;
    const candidates=this.db.prepare(`SELECT i.* FROM items i JOIN packets p ON p.id=i.current_packet
      WHERE p.manifest_hash=? AND json_type(p.summary,'$.composition') IS NULL AND json_type(p.summary,'$.integration') IS NULL`).all(manifestHash) as Row[];
    return candidates.filter(row=>parse(row,'context').scope.id===scopeId&&sameFormalPR(parse(row,'candidate'),candidate));
  }
  private compositionMemberSource(member:Composition['subject']['members'][number],scopeId:string,executionKind:string,
    issue:CompositionReviewSource['issue'],fallback?:string):CompositionReviewSource{
    const {candidate,index}=member,exact=this.compositionMemberItems(member,scopeId);
    if(exact.length>1||!exact.length&&fallback===undefined)throw new Error('formal_composition_review_member_source_required');
    const anchor=exact[0]??this.item(fallback!),original=this.packet(anchor.current_packet);
    this.packetEvidence(original);
    const observation=currentEventSource(this.db,effectiveEventCandidate(candidate,anchor.latest_source_observation),anchor.id,original.id);
    if(!observation.registered||!observation.current||!observation.materialBound||!observation.index?.result.semantic||
       (observation.profile.executionKind==='fixture')!==(executionKind==='fixture'))
      throw new Error('formal_composition_review_member_source_changed');
    return {index,store:this.directory,item:anchor.id,packet:original.id,profile:observation.profile,issue,
      materialSha256:eventMaterialHash(observation.index.result.semantic),knownPublished:observation.index.knownPublished??[]};
  }
  compositionReviewBasis(item:string,packet:number,executionKind:string,locked?:ReadonlyMap<string,QueueStore>):CompositionReviewBasis{
    const read=():CompositionReviewBasis=>{
      const selected=this.authorityItem(item),originalPacket=this.packet(packet),summary=parse(originalPacket,'summary');
      const actual=this.actualMergeOriginal(originalPacket),composition=(actual?.composition??summary.composition) as Composition|undefined;
      if(!composition||selected.packet!==packet||selected.subjectSha256!==(actual?null:composition.sha256)||!selected.current||!selected.evidenceComplete||
         selected.prerequisites.length||!composition.subject.testedHead||selected.tree!==composition.subject.testedTree)
        throw new Error('formal_composition_review_candidate_changed');
      const {report}=this.packetEvidence(originalPacket),git=this.compositionGit(originalPacket.report_hash,composition);
      if(report.schemaVersion!==2||!git)throw new Error('formal_composition_review_registered_verification_required');
      const plan=JSON.parse(this.blob(report.planHash).toString());
      const authority=new AuthorityRecords(this.db,fn=>fn(),id=>this.authorityItem(id));
      const scope=authority.forScope(selected.context.scope.id,{item,target:composition.subject.targetRef}).currentAdoption;
      if(!scope)throw new Error('formal_adopted_scope_required');
      if(actual){
        const proposal=authority.inspectRecordedDecision(scope).proposal;
        if(proposal.kind!=='adopt_scope'||scopeBodyHash(proposal.body)!==actual.actualMerge.scopeBodySha256)
          throw new Error('actual_version_scope_mismatch');
      }
      const members=currentMembers(composition).map(c=>composition.subject.members.findLast(member=>member.candidate.pr===c.pr)!);
      const matches=actual?[]:this.matchingFormalDeliverySources(this.formalDeliveryContexts(),members.map(member=>member.candidate));
      const opened=new Map<string,QueueStore>([[this.directory,this]]);
      try{
        const sources=actual?[]:members.map(member=>{
          const {candidate}=member,links=matches.filter(({source})=>sameFormalPR(source,candidate));
          if(links.length>1)throw new Error('formal_delivery_source_ambiguous');
          const link=links[0],store=link?.source.store??this.directory;
          let origin=locked?.get(store)??opened.get(store),issue:CompositionReviewBasis['sources'][number]['issue']=null;
          let work:OrdinaryCompositionWork|undefined;
          if(locked&&!origin)throw new Error('formal_delivery_source_changed');
          if(link){
            assertFormalDeliveryFile(link.context.plan);
            const bytes=assertFormalDeliveryFile(link.context.catalog),catalog=JSON.parse(bytes.toString());
            const entry=catalog.entries.find((e:Row)=>e.id===link.source.entry&&e.source===link.source.id);
            if(!entry?.issue)throw new Error('formal_delivery_configuration_changed');
            const ref={number:entry.issue.number,bodySha256:entry.issue.bodySha256};
            issue=ref;
            work=ordinaryCompositionWork(link.context,this.ordinaryDeliveryWork(link.context,link.source,candidate,bytes),
              {...candidate,target:candidate.targetRef},ref);
            if(work&&locked&&!locked.has(work.store))throw new Error('formal_delivery_source_changed');
            if(!origin){origin=this.openFormalDeliverySource(link.source);opened.set(store,origin);}
            origin.assertFormalDeliveryAnchor(link.source);
          }
          origin??=this;
          const scopeId=link?parse(origin.item(link.source.item),'context').scope.id:selected.context.scope.id;
          return {...origin.compositionMemberSource(member,scopeId,executionKind,issue,link?undefined:item),...(work?{work}:{})};
        });
        if(!actual&&new Set(sources.map(s=>s.profile.repositoryId)).size!==1)throw new Error('formal_composition_review_repository_changed');
        return {item,packet,fingerprint:selected.fingerprint,composition,git,context:selected.context,scope,sources,
          ...(actual?{actualMerge:actual.actualMerge,actualMergeRepositoryId:actual.repositoryId}:{}),
          verification:{planSha256:report.planHash,dependencySha256:report.dependencyHash,runtime:report.toolVersions,
            registeredTools:plan.tools.map(({id,argv,timeoutMs,expectedSampleIds}:Row)=>({id,argv,timeoutMs,...(expectedSampleIds?{expectedSampleIds}:{})})),
            stages:(report.stages as Row[]).map(s=>({index:s.index,tools:s.tools.map((t:Row)=>({id:t.id,exitCode:t.exitCode,
              stdoutSha256:t.stdout.sha256,stderrSha256:t.stderr.sha256,sandboxSha256:t.sandbox.sha256,
              ...(actual?{environment:JSON.parse(this.blob(t.sandbox.sha256).toString()).connection}:{}),
              ...(t.result&&t.sampleSet?{structured:{sha256:t.result.sha256,observations:t.sampleSet}}:{})}))}))}};
      }finally{
        for(const q of opened.values())if(q!==this){if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}
      }
    };
    return this.db.isTransaction?read():this.transaction(read);
  }
  compositionReviewState(item:string,packet:number):CompositionReviewState|null{
    const op=this.db.prepare('SELECT * FROM operations WHERE item=? AND packet=?').get(item,packet) as Row|undefined;
    if(!op)return null;
    const rows=this.db.prepare("SELECT kind,data,observed_at FROM events WHERE object=? AND kind IN ('composition_review_registered','composition_review_returned','composition_review_stopped','composition_review_closed_unstarted','composition_review_closed_partial') ORDER BY id").all(op.id) as Row[];
    const first=rows.find(row=>row.kind==='composition_review_registered');
    if(!first)return null;
    const registration=JSON.parse(first.data),record=JSON.parse(this.blob(registration.sha256).toString()) as CompositionReviewRecord;
    if(record.plan.item!==item||record.plan.packet!==packet||record.operation!==op.id)throw new Error('formal_composition_review_original_changed');
    if(canonical(registration)!==canonical(this.compositionReviewRegistration(record,registration.sha256)))
      throw new Error('formal_composition_review_original_changed');
    const last=rows.find(row=>row.kind==='composition_review_returned');
    const closed=rows.find(row=>row.kind==='composition_review_closed_unstarted');
    const partial=rows.find(row=>row.kind==='composition_review_closed_partial');
    const operationResult=parse(op,'result');
    const holdsTarget=op.status==='complete'&&operationResult?.status==='evaluated'&&!operationResult.receiver&&
      !!this.db.prepare('SELECT 1 FROM claims WHERE target=? AND operation=? AND generation=?').get(op.target,op.id,op.generation);
    return {record,stopped:rows.some(row=>row.kind==='composition_review_stopped'),
      holdsTarget,...(closed?{unstarted:{at:closed.observed_at,originalsSha256:JSON.parse(closed.data).originalsSha256}}:{}),
      ...(partial?{partial:JSON.parse(this.blob(JSON.parse(partial.data).sha256).toString()) as CompositionReviewPartial}:{}),
      result:last?JSON.parse(this.blob(JSON.parse(last.data).sha256).toString()) as CompositionReviewResult:null};
  }
  priorCompositionReviews(plan:CompositionReviewPlan){
    const previous:CompositionReviewState[]=[];
    let packet=plan.packet;
    for(;;){
      const current=this.packet(packet),revision=parse(current,'summary').compositionReviewRequirements;
      if(!revision)return previous;
      const prior=revision.previousPacket;
      const state=Number.isSafeInteger(prior)&&prior>0&&prior<packet?this.compositionReviewState(plan.item,prior):null;
      if(current.item!==plan.item||!state||state.record.operation!==revision.previousOperation||
         state.record.plan.subjectSha256!==plan.subjectSha256||state.holdsTarget||!state.result&&!state.partial&&!state.unstarted)
        throw new Error('formal_composition_review_original_changed');
      if(state.partial)this.assertCompositionPartial(state.record,state.partial);
      previous.push(state);
      packet=prior;
    }
  }
  holdingCompositionReview(item:string):CompositionReviewState|null{
    const row=this.db.prepare(`SELECT o.packet FROM claims c JOIN operations o ON o.id=c.operation AND o.generation=c.generation
      WHERE o.item=? AND o.status='complete' AND json_extract(o.result,'$.status')='evaluated' AND json_extract(o.result,'$.receiver') IS NULL
      AND EXISTS (SELECT 1 FROM events e WHERE e.object=o.id AND e.kind='composition_review_registered')`).get(item) as Row|undefined;
    if(!row)return null;
    const state=this.compositionReviewState(item,row.packet);
    if(!state?.holdsTarget)throw new Error('formal_composition_review_original_changed');
    return state;
  }
  private compositionReviewRegistration(record:CompositionReviewRecord,sha256:string){
    return {sha256,packet:record.plan.packet,authorityIntent:record.intent,planSha256:hash(canonical(record.plan)),
      resourceRequests:record.resources.map(resourceRequestHash)};
  }
  preparedCompositionReviewPacket(plan:CompositionReviewPlan){
    const current=this.packet(this.item(plan.item).current_packet),summary=parse(current,'summary');
    const revision=summary.compositionReviewRequirements;
    if(revision?.previousPacket!==plan.packet||(summary.composition?.sha256??this.actualMergeOriginal(current)?.composition.sha256)!==plan.subjectSha256||
       canonical(revision.issue)!==canonical(plan.issue))return plan.packet;
    const previous=this.packet(plan.packet);
    return current.manifest_hash===previous.manifest_hash&&current.report_hash===previous.report_hash&&
      current.context_hash===previous.context_hash?current.id as number:plan.packet;
  }
  reviseCompositionReviewRequirements(record:CompositionReviewRecord,basis:CompositionReviewBasis,issue:CompositionReviewPlan['issue'],retry:boolean){
    return this.transaction(()=>{
      const {item,packet}=record.plan,previous=this.compositionReviewState(item,packet);
      if(!previous||canonical(previous.record)!==canonical(record)||!previous.result&&!previous.unstarted&&!previous.partial||
         previous.holdsTarget||!this.compositionReviewResourcesSettled(previous))
        throw new Error('formal_composition_review_original_active_or_unknown');
      const {op}=this.receiverOperation(record.operation),original=this.packet(packet);
      if(op.status!=='complete'||this.db.prepare('SELECT 1 FROM claims WHERE target=?').get(op.target))
        throw new Error('formal_composition_review_original_active_or_unknown');
      const current=this.compositionReviewBasis(item,packet,record.executionKind);
      const memberWorkSha256=compositionMemberWorkSha256(current.sources);
      const changedWork=memberWorkSha256!==undefined&&memberWorkSha256!==record.memberWorkSha256;
      const previousSources=record.material.orderedComposition?.sources as Array<{index:number;work?:{id:string}}>|undefined;
      if(previous.partial)this.assertCompositionPartial(record,previous.partial);
      const canRetry=retry&&!!(previous.unstarted||previous.result||previous.partial);
      if(issue.number!==record.plan.issue.number||issue.bodySha256===record.plan.issue.bodySha256&&!changedWork&&!canRetry||
         previousSources?.some(previous=>previous.work&&!current.sources.some(source=>source.index===previous.index&&source.work?.work.id===previous.work!.id))||
         current.composition.sha256!==record.plan.subjectSha256||current.fingerprint!==basis.fingerprint||
         compositionReviewSourcesSha(current)!==compositionReviewSourcesSha(basis))
        throw new Error('formal_composition_review_requirements_changed');
      // Only the effective requirements advance. Keep the original verification
      // and both audit operations on their respective immutable packets.
      const revision={previousPacket:packet,previousOperation:record.operation,issue,...(memberWorkSha256?{memberWorkSha256}:{})};
      const summary={...parse(original,'summary'),baseFingerprint:this.basePacketFingerprint(original),compositionReviewRequirements:revision};
      const fingerprint=hash(canonical({previous:original.fingerprint,compositionReviewRequirements:revision}));
      const inserted=this.db.prepare(`INSERT INTO packets(item,fingerprint,manifest_hash,report_hash,context_hash,summary,created_at)
        VALUES(?,?,?,?,?,?,?)`).run(item,fingerprint,original.manifest_hash,original.report_hash,original.context_hash,JSON.stringify(summary),now());
      const next=Number(inserted.lastInsertRowid);
      this.db.prepare('UPDATE items SET current_packet=? WHERE id=?').run(next,item);
      this.rebindUnchangedSource(item);
      this.event('composition_review_requirements_revised',item,{...revision,previousIssue:record.plan.issue,packet:next,verificationSha256:original.report_hash});
      return this.item(item).current_packet as number;
    });
  }
  private checkCompositionReview(record:CompositionReviewRecord,observations:OwnerObservation[],locked:ReadonlyMap<string,QueueStore>,held:boolean){
    const {plan,operation,intent}=record,state=this.compositionReviewState(plan.item,plan.packet),op=this.receiverOperation(operation).op;
    if(!state||canonical(state.record)!==canonical(record)||state.stopped||state.result||op.status!=='complete'||
       !this.db.prepare('SELECT 1 FROM claims WHERE target=? AND operation=? AND generation=?').get(op.target,op.id,op.generation))
      throw new Error('formal_composition_review_stopped_or_unresolved');
    const basis=this.compositionReviewBasis(plan.item,plan.packet,record.executionKind,locked);
    this.compositionReviewAuthority(record,basis,observations);
    if(held)for(const resource of record.resources)this.resourceRecords(fn=>fn()).requireHeldForExecution(resourceRequestHash(resource),operation,intent);
  }
  private compositionReviewAuthority(record:CompositionReviewRecord,basis:CompositionReviewBasis,observations:OwnerObservation[]){
    const authority=new AuthorityRecords(this.db,fn=>fn(),id=>this.authorityItem(id)),action=authority.refreshReservedAction(record.intent,observations);
    if(compositionReviewSourcesSha(basis)!==record.sourceSha256||basis.composition.sha256!==record.plan.subjectSha256||action.adoption!==basis.scope||
       action.request.formalWorkSha256!==record.workSha256||action.request.action!=='receive'||action.request.item!==basis.item||
       action.role!=='background'||action.request.paths.length||action.binding?.packet!==basis.packet||action.binding.fingerprint!==basis.fingerprint||
       action.authorization!==record.plan.authorization||(action.executionKind==='fixture')!==(record.executionKind==='fixture')||
       canonical([...action.request.resourceRefs].sort())!==canonical(record.resources.map(r=>r.resourceRef).sort())||
       record.resources.some(r=>r.operation!==record.operation||r.authorityIntent!==record.intent||r.actionSha256!==action.requestSha256||r.role!==action.role))
      throw new Error('formal_composition_review_exact_authority_required');
    if(this.db.prepare("SELECT 1 FROM meta WHERE key LIKE 'resource-ledger:%'").get()&&!record.resources.length)
      throw new Error('formal_resource_binding_required');
  }
  registerCompositionReview(record:CompositionReviewRecord,stores:string[],observations:OwnerObservation[],assertCurrent:()=>void){
    return this.withFormalCompositionEffect(stores,(locked,assertFiles)=>{
      const {plan,operation}=record,old=this.compositionReviewState(plan.item,plan.packet);
      if(old){if(canonical(old.record)!==canonical(record))throw new Error('formal_composition_review_original_is_fixed');return old;}
      const basis=this.compositionReviewBasis(plan.item,plan.packet,record.executionKind,locked);
      const revision=parse(this.packet(plan.packet),'summary').compositionReviewRequirements;
      if(revision&&revision.issue.number!==plan.issue.number||
         record.memberWorkSha256!==compositionMemberWorkSha256(basis.sources))
        throw new Error('formal_composition_review_requirements_changed');
      const project=record.workbenchProject;
      if(project&&(!Number.isSafeInteger(project.account)||project.account<1||
         project.fullName.toLowerCase()!==basis.composition.subject.repository.toLowerCase()||
         basis.sources.some(source=>source.profile.repositoryId!==project.repository)))
        throw new Error('formal_composition_review_repository_changed');
      this.compositionReviewAuthority(record,basis,observations);
      const {op,result,receiver}=this.receiverOperation(operation);
      if(op.item!==plan.item||op.packet!==plan.packet||op.status!=='complete'||receiver||result?.status!=='evaluated'||
         this.db.prepare('SELECT 1 FROM claims WHERE target=?').get(op.target))throw new Error('formal_composition_review_target_occupied');
      const seats=Number((this.db.prepare("SELECT value FROM meta WHERE key='seats'").get() as Row).value);
      if((this.db.prepare('SELECT COUNT(*) AS n FROM claims').get() as Row).n>=seats)throw new Error('reception_seats_full');
      assertFiles();assertCurrent();
      const bytes=Buffer.from(canonical(record)),sha256=hash(bytes);
      this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(sha256,bytes);
      this.db.prepare('INSERT INTO claims VALUES(?,?,?)').run(op.target,op.id,op.generation);
      this.event('composition_review_registered',op.id,this.compositionReviewRegistration(record,sha256));
      return this.compositionReviewState(plan.item,plan.packet)!;
    });
  }
  compositionReviewEffect<T>(record:CompositionReviewRecord,stores:string[],observations:OwnerObservation[],seat:'correctness'|'impact',assertCurrent:()=>void,effect:()=>T):T{
    return this.withFormalCompositionEffect(stores,(locked,assertFiles)=>{
      this.checkCompositionReview(record,observations,locked,true);
      assertFiles();assertCurrent();
      this.event('composition_review_dispatched',record.operation,{seat,workSha256:record.workSha256});
      return effect();
    });
  }
  beginCompositionReviewCapture(record:CompositionReviewRecord){return this.transaction(()=>{
    const state=this.compositionReviewState(record.plan.item,record.plan.packet);
    if(!state?.holdsTarget||state.stopped||state.result||canonical(state.record)!==canonical(record))
      throw new Error('formal_composition_review_stopped_or_unresolved');
    if(!this.db.prepare("SELECT 1 FROM events WHERE object=? AND kind='composition_review_capture_started'").get(record.operation))
      this.event('composition_review_capture_started',record.operation,{workSha256:record.workSha256});
  });}
  originalCompositionReviewGit(record:CompositionReviewRecord){
    const {packet,item,subjectSha256}=record.plan,original=this.packet(packet);
    const composition=(parse(original,'summary').composition??this.actualMergeOriginal(original)?.composition) as Composition|undefined;
    if(original.item!==item||!composition||composition.sha256!==subjectSha256||
       canonical(composition.subject)!==canonical(record.material.orderedComposition?.subject))
      throw new Error('formal_composition_review_original_changed');
    this.packetEvidence(original);
    const git=this.compositionGit(original.report_hash,composition);
    if(!git||canonical(git.proof)!==canonical(record.material.orderedComposition?.git))
      throw new Error('formal_composition_review_original_changed');
    assertCompositionGit(git,composition);
    return git.objects;
  }
  private assertCompositionPartial(record:CompositionReviewRecord,partial:CompositionReviewPartial){
    this.originalCompositionReviewGit(record);
    assertReviewCaptureFiles(record.directory,partial.files);
  }
  closePartialCompositionReview(record:CompositionReviewRecord,partial:CompositionReviewPartial,assertOriginals:()=>void){
    return this.transaction(()=>{
      const {plan,operation}=record,state=this.compositionReviewState(plan.item,plan.packet);
      if(!state||!state.stopped&&!partial.unjudged||state.result||state.unstarted||canonical(state.record)!==canonical(record))
        throw new Error('formal_composition_review_stopped_or_unresolved');
      const dispatches=(this.db.prepare("SELECT data FROM events WHERE object=? AND kind='composition_review_dispatched' ORDER BY id").all(operation) as Row[])
        .map(row=>JSON.parse(row.data));
      const {review,materialSha256}=partial,turns=partial.turns??(review?[{seat:'correctness',phase:'initial',materialSha256,review}]:[]);
      const unjudged=partial.unjudged;
      const expected=[...turns,...(unjudged?[unjudged]:[])].map(({seat})=>({seat,workSha256:record.workSha256}));
      const primaryRefused=unjudged?.seat==='correctness',firstRefused=primaryRefused&&turns.length===0;
      const onlyPrimary=!!unjudged&&turns.length===1;
      if(canonical(dispatches)!==canonical(expected)||materialSha256!==hash(canonical(record.material))||
         unjudged&&(!partial.turns||!unjudged.sessionId||!isAuthorityDigest(unjudged.inputSha256)||!isAuthorityDigest(unjudged.rawSha256)||
           (primaryRefused?unjudged.reason!=='native_model_cyber_policy_refused'||!unjudged.refusal||onlyPrimary||
             !firstRefused&&unjudged.sessionId!==review?.sessionId:
             plan.peer.tool!=='agy'||unjudged.seat!=='impact'||unjudged.sessionId===review?.sessionId||
             !['native_model_refused','formal_agy_response_format_invalid','formal_agy_response_missing'].includes(unjudged.reason)||
             (unjudged.reason==='native_model_refused')!==!!unjudged.refusal)||
           !!unjudged.refusal&&hash(unjudged.refusal)!==unjudged.rawSha256)||
         (firstRefused?!!review:!review||turns[0]?.seat!=='correctness'||turns[0].phase!=='initial'||turns[0].materialSha256!==materialSha256||
           canonical(turns[0].review)!==canonical(review)||partial.turns&&!onlyPrimary&&(turns[1]?.seat!=='impact'||turns[1].phase!=='initial'||
           turns[1].materialSha256!==materialSha256||turns[1].review.sessionId===review.sessionId))||
         turns.filter(({phase})=>phase==='exchange').length>1||turns.some(turn=>
           turn.review.company!==(turn.seat==='correctness'?'OpenAI':independentPeerCompany(plan.peer.tool))||!turn.review.sessionId||
           turn.review.reportSha256!==hash(canonical(validateFormalReview(turn.review.report,record.material.head,turn.materialSha256)))))
        throw new Error('formal_composition_review_original_changed');
      assertOriginals();
      this.assertCompositionPartial(record,partial);
      if(state.partial){
        if(canonical(state.partial)!==canonical(partial))throw new Error('formal_composition_review_original_changed');
        return state;
      }
      this.receiverClaim(this.receiverOperation(operation).op);
      const bytes=Buffer.from(canonical(partial)),sha256=hash(bytes);
      this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(sha256,bytes);
      this.event('composition_review_closed_partial',operation,{sha256});
      return this.compositionReviewState(plan.item,plan.packet)!;
    });
  }
  finishCompositionReview(record:CompositionReviewRecord,result:CompositionReviewResult,assertOriginals:()=>void){
    return this.transaction(()=>{
      const {plan,operation}=record,state=this.compositionReviewState(plan.item,plan.packet);
      if(!state||state.unstarted||state.partial||canonical(state.record)!==canonical(record))throw new Error('formal_composition_review_original_changed');
      if(state.result){if(canonical(state.result)!==canonical(result))throw new Error('formal_composition_review_original_changed');return state;}
      const op=this.receiverOperation(operation).op;this.receiverClaim(op);
      for(const seat of ['correctness','impact'])if((this.db.prepare("SELECT COUNT(*) AS n FROM events WHERE object=? AND kind='composition_review_dispatched' AND json_extract(data,'$.seat')=?").get(op.id,seat) as Row).n<2)
        throw new Error('formal_composition_review_original_exchange_required');
      const [correctness,impact]=result.reviews;
      if(result.reviews.length!==2||correctness?.company!=='OpenAI'||impact?.company!==independentPeerCompany(plan.peer.tool)||correctness.sessionId===impact.sessionId||
         !correctness.sessionId||!impact.sessionId||result.approved!==(result.reviews.every(seat=>seat.report.verdict==='PASS')&&!result.unresolvedFindings?.length))
        throw new Error('formal_composition_review_original_exchange_required');
      for(const seat of result.reviews)if(hash(canonical(validateFormalReview(seat.report,record.material.head,result.materialSha256)))!==seat.reportSha256)
        throw new Error('formal_composition_review_original_changed');
      assertOriginals();
      const bytes=Buffer.from(canonical(result)),sha256=hash(bytes);
      this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(sha256,bytes);
      this.event('composition_review_returned',op.id,{sha256});
      return this.compositionReviewState(plan.item,plan.packet)!;
    });
  }
  closeUnstartedCompositionReview(record:CompositionReviewRecord,proof?:{sha256:string;assertCurrent:()=>void}){return this.transaction(()=>{
    const {plan,operation}=record,state=this.compositionReviewState(plan.item,plan.packet);
    if(!state?.stopped||state.result||canonical(state.record)!==canonical(record)||
       this.db.prepare("SELECT 1 FROM events WHERE object=? AND kind='composition_review_dispatched'").get(operation))
      throw new Error('formal_composition_review_stopped_or_unresolved');
    if(proof)proof.assertCurrent();
    else if(!record.captureStartRequired||lstatSync(record.directory,{throwIfNoEntry:false})||
       this.db.prepare("SELECT 1 FROM events WHERE object=? AND kind='composition_review_capture_started'").get(operation))
      throw new Error('formal_composition_review_stopped_or_unresolved');
    const originalsSha256=proof?.sha256??null;
    if(state.unstarted){
      if(state.unstarted.originalsSha256!==originalsSha256)throw new Error('formal_composition_review_original_changed');
      return state;
    }
    this.receiverClaim(this.receiverOperation(operation).op);
    this.event('composition_review_closed_unstarted',operation,{originalsSha256});
    return this.compositionReviewState(plan.item,plan.packet)!;
  });}
  private compositionReviewResourcesSettled(state:CompositionReviewState){
    const {record,unstarted}=state,resources=this.resourceRecords(fn=>fn());
    return record.resources.every(ref=>{
      const id=resourceRequestHash(ref),original=resources.preparedStatus(id);
      if(unstarted&&(!original||original.state==='prepared_not_sent'&&!original.claimAttempts))return true;
      return !!original&&(resources.settledOutcome(id)||!!unstarted&&resources.unclaimedForCancellation(id,record.operation,record.intent,true));
    });
  }
  releaseCompositionReview(record:CompositionReviewRecord,assertOriginals:()=>void){return this.transaction(()=>{
    const {plan,operation}=record,state=this.compositionReviewState(plan.item,plan.packet);
    if(!state||canonical(state.record)!==canonical(record)||!state.result&&!state.unstarted&&!state.partial)
      throw new Error('formal_composition_review_original_changed');
    if(!state.holdsTarget)return state;
    if(!this.compositionReviewResourcesSettled(state))throw new Error('formal_composition_review_resource_unresolved');
    assertOriginals();
    if(state.partial)this.assertCompositionPartial(record,state.partial);
    const {op}=this.receiverOperation(operation);
    this.db.prepare('DELETE FROM claims WHERE operation=? AND generation=?').run(operation,op.generation);
    return this.compositionReviewState(plan.item,plan.packet)!;
  });}
  stopCompositionReview(item:string,packet:number){return this.transaction(()=>{
    const state=this.compositionReviewState(item,packet);
    if(!state)throw new Error('formal_composition_review_original_required');
    if(!state.stopped)this.event('composition_review_stopped',state.record.operation,{originalRetained:true});
    return {operation:state.record.operation,stopped:true,originalRetained:true};
  });}
  formalReceptionReview(item:string,packet:number,executionKind:string,locked?:ReadonlyMap<string,QueueStore>):ReceiverFormalReview|null{
    const read=()=>{
      const current=this.packet(this.item(item).current_packet),composition=(parse(current,'summary').composition??this.actualMergeOriginal(current)?.composition) as Composition|undefined;
      return composition?this.checkedFormalComposition(item,packet,executionKind,composition,locked):this.formalDeliveryReview(item,packet,executionKind);
    };
    return this.db.isTransaction?read():this.transaction(read);
  }
  actualMergeReviewSubject(item:string,packet:number){
    const current=this.packet(this.item(item).current_packet);
    if(current.id!==packet)throw new Error('formal_composition_review_candidate_changed');
    const actual=this.actualMergeOriginal(current);
    return actual&&{sha256:actual.composition.sha256,repositoryId:actual.repositoryId};
  }
  compositionReceptionSources(item:string,packet?:number){
    return this.transaction(()=>{
      const current=this.packet(this.item(item).current_packet);
      if(packet!==undefined&&current.id!==packet)throw new Error('reception_material_changed_refresh_required');
      const {context:task}=this.packetEvidence(current);
      const summary=parse(current,'summary');
      if(summary.actualMerge){
        upgradeActualMergeEventGuards(this.db);
        // The bounded poll, when configured, refreshes only this original PR.
        return this.db.prepare("SELECT 1 FROM meta WHERE key='bounded_event_source_profile'").get()?null:[];
      }
      const integration=summary.integration?this.integrationMaterial(current,false):null;
      const composition=(summary.composition??integration?.source.composition) as Composition|undefined;
      if(!composition)return null;
      const members=currentMembers(composition);
      const subjects=integration?[...members,this.formalDeliveryAnchor(item)]:members;
      const matches=this.matchingFormalDeliverySources(this.formalDeliveryContexts(),subjects);
      const local={items:new Set([item]),prs:new Set(subjects.map(subject=>subject.pr))};
      const selected=new Map([[this.directory,local]]);
      for(const candidate of members){
        if(matches.some(({source})=>sameFormalPR(source,candidate)))continue;
        const member=composition.subject.members.findLast(member=>sameFormalPR(member.candidate,candidate))!;
        const originals=this.compositionMemberItems(member,task.scope.id);
        if(originals.length>1)throw new Error('formal_composition_review_member_source_required');
        if(originals[0])local.items.add(originals[0].id);
      }
      for(const {source,context} of matches){
        assertFormalDeliveryFile(context.plan);assertFormalDeliveryFile(context.catalog);
        if(source.store===this.directory)this.assertFormalDeliveryAnchor(source);
        else{
          const q=this.openFormalDeliverySource(source);
          try{q.assertFormalDeliveryAnchor(source);}finally{q.close();}
        }
        const entry=selected.get(source.store)??{items:new Set<string>(),prs:new Set<number>()};
        entry.items.add(source.item);entry.prs.add(source.pr);
        selected.set(source.store,entry);
      }
      return [...selected.keys()].sort().map(store=>{
        const {items,prs}=selected.get(store)!;
        return {store,items:[...items],prs:[...prs]};
      });
    });
  }
  memberCompositionObservations(item:string,packet:number,registeredPlan:string,scope:ScopeBody){
    const saved=this.packet(packet),summary=parse(saved,'summary'),selected=this.item(item);
    if(saved.item!==item||selected.current_packet!==packet||selected.observation_conflict||!summary.evidenceComplete||summary.composition||summary.integration)return;
    const report=JSON.parse(this.blob(saved.report_hash).toString());
    return compositionObservations(report,saved.report_hash,registeredPlan,scopeBodyHash(scope),sha=>this.blob(sha));
  }
  formalIntegrationBasis(item:string,packet:number,executionKind:string){
    const read=()=>{
      const selected=this.item(item),saved=this.packet(packet);
      if(!parse(saved,'summary').integration)return null;
      if(selected.current_packet!==packet||saved.item!==item)throw new Error('formal_delivery_review_required');
      const material=this.integrationMaterial(saved,true);
      if(!material)throw new Error('integration_candidate_link_required');
      const composition=material.source.composition as Composition,subjects=currentMembers(composition);
      const matches=this.matchingFormalDeliverySources(this.formalDeliveryContexts(),subjects);
      const records=this.formalReviewRecords(fn=>fn()),opened=new Map<string,QueueStore>([[this.directory,this]]);
      try{
        const selectedMembers=subjects.flatMap<{candidate:Candidate;origin:QueueStore;scopeId:string;issue:CompositionReviewSource['issue'];
          required:boolean;testPlanSha256:string|null;work?:OrdinaryCompositionWork}>(candidate=>{
          const links=matches.filter(({source})=>sameFormalPR(source,candidate));
          if(links.length>1)throw new Error('formal_delivery_source_ambiguous');
          const link=links[0];
          if(link){
            const {source,context}=link, catalog=assertFormalDeliveryFile(context.catalog);
            assertFormalDeliveryFile(context.plan);
            const origin=opened.get(source.store)??this.openFormalDeliverySource(source);
            opened.set(source.store,origin);origin.assertFormalDeliveryAnchor(source);
            const ordinary=this.ordinaryDeliveryWork(context,source,candidate,catalog);
            const entry=JSON.parse(catalog.toString()).entries?.find((entry:Row)=>entry.id===source.entry&&entry.source===source.id);
            if(!entry?.issue)throw new Error('formal_delivery_configuration_changed');
            const issue={number:entry.issue.number,bodySha256:entry.issue.bodySha256};
            const work=ordinaryCompositionWork(context,ordinary,{...candidate,target:candidate.targetRef},issue);
            return [{candidate,origin,scopeId:parse(origin.item(source.item),'context').scope.id,issue,work,
              required:!!(source.required||ordinary?.workflowRevision||origin.formalReviewRecords(fn=>fn()).hasDualDeliveryReview(candidate)),
              testPlanSha256:entry.repair?.testPlanSha256??null}];
          }
          if(!records.hasDualDeliveryReview(candidate))return [];
          return [{candidate,origin:this,scopeId:material.source.context.scope.id,issue:null,required:true,testPlanSha256:null}];
        });
        if(!selectedMembers.some(member=>member.required))return null;
        const sources=[],memberScopes=[];
        for(const {candidate,origin,scopeId,issue,testPlanSha256,work} of selectedMembers){
          const member=composition.subject.members.findLast(value=>sameFormalPR(value.candidate,candidate))!;
          const source=origin.compositionMemberSource(member,scopeId,executionKind,issue);
          const scope=new AuthorityRecords(origin.db,fn=>fn(),id=>origin.authorityItem(id));
          const adoption=scope.forScope(scopeId,{item:source.item,target:candidate.targetRef}).currentAdoption;
          const proposal=adoption&&scope.inspectRecordedDecision(adoption).proposal;
          if(!proposal||proposal.kind!=='adopt_scope'||proposal.scopeVersion!==parse(origin.item(source.item),'context').scope.version)
            throw new Error('formal_integration_member_scope_changed');
          sources.push({...source,...(work?{work}:{})});
          memberScopes.push({index:member.index,adoption,proposal,testPlanSha256});
        }
        const final=this.packetEvidence(saved),projection=(report:Row,verificationSha256:string)=>({verificationSha256,
          planSha256:report.planHash,runtime:report.toolVersions,dependencySha256:report.dependencyHash,
          stages:report.stages.map(({index,head,tree,status,tools}:Row)=>({index,head,tree,status,
            tools:tools.map(({id,argv,exitCode,sampleSet,gaps}:Row)=>({id,argv,exitCode,...(sampleSet?{sampleSet}:{}),gaps}))}))});
        const evidence={associationSha256:material.sha256,composition,memberScopes,
          original:projection(material.source.report,material.source.reportSha256),
          final:{candidate:final.manifest.candidate,tree:material.candidate.T,verification:projection(final.report,saved.report_hash)}};
        const sha256=hash(canonical({evidence,sources:compositionSourceBindings(sources)}));
        return {sha256,evidence,sources};
      }finally{
        for(const q of opened.values())if(q!==this){if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}
      }
    };
    return this.db.isTransaction?read():this.transaction(read);
  }
  formalIntegrationStageEffect<T>(operation:string,key:string,observations:OwnerObservation[],expected:string,effect:()=>T,firstInput:boolean,segment?:number):T{
    const {item,packet,request}=this.formalReviews().state(operation);
    const current=()=>this.formalIntegrationBasis(item,packet,request.executionKind);
    const basis=current();
    if(!basis||basis.sha256!==expected)throw new Error('formal_integration_review_material_changed');
    return this.withFormalCompositionEffect(compositionSourceStores(basis.sources),(_locked,assertFiles)=>{
      if(current()?.sha256!==expected)throw new Error('formal_integration_review_material_changed');
      return this.formalReviewRecords(fn=>fn()).effect(operation,key,observations,()=>{assertFiles();return effect();},firstInput,segment);
    });
  }
  private checkedFormalComposition(item:string,packet:number,executionKind:string,composition:Composition,locked?:ReadonlyMap<string,QueueStore>):FormalCompositionReview|null{
    if(this.holdingCompositionReview(item))throw new Error('formal_delivery_composition_review_required');
    const own=this.compositionReviewState(item,packet);
    if(own){
      const {record,result}=own;
      if(own.stopped||own.holdsTarget||!result?.approved||record.executionKind!==executionKind)
        throw new Error('formal_delivery_composition_review_required');
      const basis=this.compositionReviewBasis(item,packet,executionKind,locked),git=basis.git.proof;
      if(compositionReviewSourcesSha(basis)!==record.sourceSha256||record.plan.subjectSha256!==composition.sha256||
         canonical(git)!==canonical(record.material.orderedComposition?.git)||
         !this.compositionReviewResourcesSettled(own))
        throw new Error('formal_composition_review_candidate_changed');
      const {testedHead,testedTree}=composition.subject;
      const reference:FormalCompositionReference={...(basis.actualMerge?{kind:'actual-merge-review' as const,
        actualMerge:{commit:basis.actualMerge.commit,referenceSha256:basis.actualMerge.referenceSha256}}:{kind:'ordered-composition-review' as const}),subjectSha256:composition.sha256,packet,
        verificationSha256:git.verificationSha256,testedHead:testedHead!,testedTree:testedTree!,prefixes:git.prefixes,git,
        workflowRevision:record.plan.workflowRevision,workflowPackageSha256:record.workflowPackageSha256,
        review:{workSha256:record.workSha256,originalsSha256:result.originalsSha256,materialSha256:result.materialSha256,sourceSha256:record.sourceSha256}};
      return {composition:reference,own:{record,result},stores:compositionSourceStores(basis.sources)};
    }
    if(composition.subject.kind==='actual-merged-verification'||parse(this.packet(packet),'summary').compositionReviewRequirements)
      throw new Error('formal_delivery_composition_review_required');
    const {members,testedHead,testedTree}=composition.subject,contexts=this.formalDeliveryContexts();
    const records=this.formalReviewRecords(fn=>fn()),matches=this.matchingFormalDeliverySources(contexts,members.map(member=>member.candidate));
    const opened=new Map<string,QueueStore>([[this.directory,this]]);
    try{
      let required=members.some(member=>records.hasDualDeliveryReview(member.candidate));
      const configured=matches.map(({source,context})=>{
        assertFormalDeliveryFile(context.plan);
        const catalog=assertFormalDeliveryFile(context.catalog),owner=locked?.get(source.store)??opened.get(source.store);
        if(locked&&!owner)throw new Error('formal_delivery_source_changed');
        const original=owner??this.openFormalDeliverySource(source);
        if(!locked)opened.set(source.store,original);
        original.assertFormalDeliveryAnchor(source);
        const candidate=members.find(member=>sameFormalPR(member.candidate,source))!.candidate;
        const ordinary=this.ordinaryDeliveryWork(context,source,candidate,catalog);
        if(source.required||ordinary?.workflowRevision||original.formalReviewRecords(fn=>fn()).hasDualDeliveryReview(source))required=true;
        return {source,context,original,ordinary,catalog};
      });
      if(!required)return null;
      if(!this.db.prepare("SELECT 1 FROM meta WHERE key='owner_authority_profile'").get())
        throw new Error('formal_delivery_composition_authority_required');
      if(new Set(members.map(member=>member.candidate.pr)).size!==members.length)
        throw new Error('formal_delivery_composition_historical_member_requires_review');
      const selected=this.authorityItem(item),groupPacket=this.packet(packet),{report}=this.packetEvidence(groupPacket);
      if(selected.packet!==packet||selected.subjectSha256!==composition.sha256||!selected.current||!selected.evidenceComplete||
         selected.prerequisites.length||!testedHead||!testedTree||selected.tree!==testedTree)
        throw new Error('formal_delivery_review_required');
      const needed=()=>new Error('formal_delivery_composition_review_required');
      const prefixes=compositionPrefixes(composition,report.stages),git=this.compositionGit(groupPacket.report_hash,composition);
      if(git&&git.proof.reuse!=='exact-reviewed-trees'&&git.proof.reuse!=='independent-deltas')throw needed();
      const memberObservations:CompositionObservations[]=[];
      let coveredScope:ScopeBody|undefined,groupObservations:CompositionObservations|undefined;
      const exact=git?.proof.reuse!=='independent-deltas';
      const groupVerification=exact?compositionVerification(report,sha=>this.blob(sha)):undefined;
      if(exact&&!groupVerification)throw needed();
      if(git?.proof.reuse==='independent-deltas'){
        const authority=new AuthorityRecords(this.db,fn=>fn(),id=>this.authorityItem(id));
        const {currentScope}=authority.forScope(selected.context.scope.id,{item,target:composition.subject.targetRef});
        if(currentScope?.kind!=='adopt_scope'||currentScope.scopeVersion!==selected.context.scope.version)throw needed();
        coveredScope=currentScope.body;
        groupObservations=compositionObservations(report,groupPacket.report_hash,report.planHash,scopeBodyHash(coveredScope),sha=>this.blob(sha));
        if(!groupObservations)throw needed();
      }
      const proofs=members.map(member=>{
        const {candidate,manifestHash,index}=member;
        const sources=configured.filter(link=>sameFormalPR(link.source,candidate));
        const link=sources[0],original=link?.original??this;
        if(sources.length>1||original!==this&&records.hasDualDeliveryReview(candidate))
          throw new Error('formal_delivery_source_ambiguous');
        const scope=link?parse(original.item(link.source.item),'context').scope:selected.context.scope;
        const standalone=original.db.prepare(`SELECT id,current_packet FROM items
          WHERE lower(json_extract(candidate,'$.repository'))=? AND json_extract(candidate,'$.pr')=?
          AND json_extract(candidate,'$.H')=? AND json_extract(candidate,'$.B')=? AND json_extract(candidate,'$.targetRef')=?
          AND json_extract(context,'$.scope.id')=?`)
          .all(candidate.repository.toLowerCase(),candidate.pr,candidate.H,candidate.B,candidate.targetRef,scope.id) as Row[];
        const exact=standalone.filter(row=>{
          const p=original.packet(row.current_packet),summary=parse(p,'summary');
          return p.manifest_hash===manifestHash&&!summary.composition&&!summary.integration&&
            canonical(parse(original.item(row.id),'context').scope)===canonical(scope);
        });
        if(exact.length!==1)throw new Error('formal_delivery_review_required');
        const current=original.authorityItem(exact[0]!.id);
        const proof=original.formalReviewRecords(fn=>fn()).deliveryReview(current,current.packet,executionKind,[]);
        if(!proof||link&&proof.request.entry!==link.source.entry)throw new Error('formal_delivery_review_required');
        assertOrdinaryFormalWork(link?.ordinary??null,proof.request as FormalFrozenRequest);
        const memberReport=original.packetEvidence(original.packet(current.packet)).report;
        if((git?.proof.members[index]?.tree??prefixes[index+1]!.tree)!==proof.reports.tree||proof.request.material.mergeBase!==candidate.B||
           memberReport.dependencyHash!==report.dependencyHash)throw needed();
        const registered=link&&JSON.parse(link.catalog.toString()).entries
          .find((entry:Row)=>entry.id===link.source.entry&&entry.source===link.source.id)?.repair?.testPlanSha256;
        if(link&&registered!==proof.request.project?.testPlanSha256)throw needed();
        if(groupVerification){
          const verified=compositionVerification(memberReport,sha=>original.blob(sha));
          if(!verified||!matchesReviewedPrefix(groupVerification,verified,index))throw needed();
        }
        if(coveredScope){
          if(!link)throw needed();
          if(registered!==report.planHash||
             proof.reports.scope.id!==selected.context.scope.id||proof.reports.scope.version!==selected.context.scope.version||
             canonical(proof.reports.scope.body)!==canonical(coveredScope))throw needed();
          const observed=original.memberCompositionObservations(current.item,current.packet,registered,coveredScope);
          if(!observed||canonical(observed)!==canonical(proof.request.material.sourceEvidence?.compositionCoverage))throw needed();
          memberObservations.push(observed);
        }
        const sourceSha256=hash(canonical({store:original.directory,item:current.item,packet:current.packet,
          source:link?.source??null,files:link?[link.context.plan,link.context.catalog,link.context.projectWork??null,link.context.implementation??null]:[]}));
        return {store:original.directory,sourceSha256,proof:link?
          {...proof,origin:{store:original.directory,item:current.item,context:link.context}}:proof};
      });
      const {workflowRevision,workflowPackageSha256}=proofs[0]!.proof.reference;
      if(proofs.some(({proof})=>proof.reference.workflowRevision!==workflowRevision||proof.reference.workflowPackageSha256!==workflowPackageSha256))
        throw new Error('receiver_workflow_revision_mismatch');
      const coverage=groupObservations&&reviewedCompositionCoverage(groupObservations,memberObservations);
      if(groupObservations&&!coverage)throw needed();
      const reference:FormalCompositionReference={kind:'ordered-member-review-reuse',subjectSha256:composition.sha256,packet,
        verificationSha256:groupPacket.report_hash,testedHead,testedTree,prefixes,...(git?{git:git.proof}:{}),
        ...(coverage?{coverage}:{}),
        members:proofs.map(({sourceSha256,proof},index)=>({index,manifestSha256:members[index]!.manifestHash,sourceSha256,review:proof.reference})),
        workflowRevision,workflowPackageSha256};
      return {composition:reference,members:proofs,...(git?{git:{original:git,subject:composition}}:{})};
    }finally{
      for(const q of opened.values())if(q!==this){if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}
    }
  }
  private checkedFormalDeliveryReview(item:string,packet:number,executionKind:string):FormalDeliveryReview|null{
    const review=this.individualFormalDeliveryReview(item,packet,executionKind);
    const integration=this.formalIntegrationBasis(item,packet,executionKind);
    if(!integration)return review;
    if(!review||review.request.material.sourceEvidence?.integrationReview?.sha256!==integration.sha256||
       review.request.project.testPlanSha256!==integration.evidence.final.verification.planSha256)
      throw new Error('formal_delivery_review_required');
    return {...review,integration,reference:{...review.reference,integrationReviewSha256:integration.sha256}};
  }
  private individualFormalDeliveryReview(item:string,packet:number,executionKind:string):FormalDeliveryReview|null{
    const itemRow=this.item(item),candidate=parse(itemRow,'candidate');
    if(candidate.kind==='development-task')return null;
    const contexts=this.formalDeliveryContexts(),
      registered=this.db.prepare("SELECT 1 FROM events WHERE kind='formal_review_registered' LIMIT 1").get();
    if(!contexts.length&&!registered)return null;
    const currentPacket=this.packet(itemRow.current_packet);
    const members=parse(currentPacket,'summary').composition?this.formalDeliveryMembers(currentPacket):[],subjects=[candidate,...members];
    const local=registered?this.formalReviewRecords(fn=>fn()).deliveryReview(this.authorityItem(item),packet,executionKind,members):null;
    if(!contexts.length)return local;
    const matches=this.matchingFormalDeliverySources(contexts,subjects);
    if(!matches.length)return local;
    if(members.length){
      for(const {source,context} of matches){
        assertFormalDeliveryFile(context.plan);
        const catalog=assertFormalDeliveryFile(context.catalog);
        const subject=subjects.find(subject=>sameFormalPR(subject,source))!;
        if(source.required||this.ordinaryDeliveryWork(context,source,subject,catalog)?.workflowRevision)
          throw new Error('formal_delivery_review_required');
        if(source.store===this.directory){this.assertFormalDeliveryAnchor(source);continue;}
        const other=this.openFormalDeliverySource(source);
        try{
          if(other.formalReviewRecords(fn=>fn()).hasDualDeliveryReview(source))throw new Error('formal_delivery_review_required');
        }finally{other.close();}
      }
      return local;
    }
    if(matches.length!==1)throw new Error('formal_delivery_source_ambiguous');
    const {source,context}=matches[0]!;
    assertFormalDeliveryFile(context.plan);
    const catalog=assertFormalDeliveryFile(context.catalog);
    const ordinary=this.ordinaryDeliveryWork(context,source,candidate,catalog);
    if(source.store===this.directory){
      this.assertFormalDeliveryAnchor(source);
      assertOrdinaryFormalWork(ordinary,local?.request as FormalFrozenRequest|undefined);
      if(!local){
        if(!source.required)return null;
        throw new Error('formal_delivery_review_required');
      }
      if(local.request.entry!==source.entry)throw new Error('formal_delivery_source_changed');
      return {...local,origin:{store:source.store,item,context}};
    }
    if(local)throw new Error('formal_delivery_source_ambiguous');
    const current=this.authorityItem(item),c=current.candidate;
    if(current.packet!==packet||current.subjectSha256!==null||!current.current||!current.evidenceComplete||current.prerequisites.length)
      throw new Error('formal_delivery_review_required');
    const other=this.openFormalDeliverySource(source);
    try{
      const records=other.formalReviewRecords(fn=>fn());
      if(!source.required&&!ordinary?.workflowRevision&&!records.hasDualDeliveryReview(c))return null;
      const matching=(other.db.prepare(`SELECT id FROM items WHERE
        lower(json_extract(candidate,'$.repository'))=? AND json_extract(candidate,'$.pr')=?
        AND json_extract(candidate,'$.H')=? AND json_extract(candidate,'$.B')=? AND json_extract(candidate,'$.targetRef')=?
        AND json_extract(context,'$.scope.id')=?`)
        .all(c.repository.toLowerCase(),c.pr,c.H,c.B,c.targetRef,current.context.scope.id) as Row[])
        .map(row=>other.authorityItem(row.id)).filter(value=>canonical(value.context.scope)===canonical(current.context.scope));
      if(matching.length!==1)throw new Error('formal_delivery_review_required');
      const selected=matching[0]!;
      // The other queue supplies the review only. This queue still owns
      // the receiving/merging decision, its scope, and separate grants.
      const proof=records.deliveryReview(selected,selected.packet,executionKind,[]);
      if(!proof||proof.request.entry!==source.entry)throw new Error('formal_delivery_review_required');
      if(selected.tree!==current.tree)
        throw new Error(proof.request.projectCombination?.integration?'project_work_integration_review_evidence_changed':'formal_delivery_review_required');
      assertOrdinaryFormalWork(ordinary,proof.request as FormalFrozenRequest);
      const originAuthority=new AuthorityRecords(other.db,fn=>fn(),id=>other.authorityItem(id)),
        deliveryAuthority=new AuthorityRecords(this.db,fn=>fn(),id=>this.authorityItem(id)),
        originProfile=originAuthority.configuration().profile,deliveryProfile=deliveryAuthority.configuration().profile,
        adoption=deliveryAuthority.forScope(current.context.scope.id,{item,target:c.targetRef}).currentAdoption;
      if(!adoption||originProfile.ownerId!==deliveryProfile.ownerId||originProfile.issue!==deliveryProfile.issue||
         originProfile.executionKind!==deliveryProfile.executionKind)
        throw new Error('formal_delivery_reception_scope_changed');
      const approved=deliveryAuthority.inspectRecordedDecision(adoption).proposal, reviewed=proof.request.material.adoptedScope.proposal;
      if(approved.kind!=='adopt_scope'||approved.scopeId!==reviewed.scopeId||approved.scopeVersion!==reviewed.scopeVersion||
         canonical(approved.body)!==canonical(reviewed.body))
        throw new Error('formal_delivery_reception_scope_changed');
      return {request:proof.request,reports:proof.reports,reference:{...proof.reference,adoption,packet,
        sourceSha256:hash(canonical([source.store,selected.item,selected.packet,proof.reference.adoption]))},
        origin:{store:source.store,item:selected.item,context}};
    }catch(error){
      if(error instanceof Error&&(/^formal_delivery_[a-z_]+$/.test(error.message)||
         error.message==='project_work_integration_review_evidence_changed'))throw error;
      throw new Error('formal_delivery_source_unavailable',{cause:error});
    }finally{if(other.db.isTransaction)other.db.exec('ROLLBACK');other.close();}
  }
  closeFormalReviewForSourceChange(id:string,sequence:number,observation:import('./event-source.js').EventSourceObservation,expectedMaterialSha256:string){
    return this.transaction(()=>{
      const events=this.eventRecords(fn=>fn()),profile=events.configurationFor(observation.pr);
      if(events.observe(observation.pr,sequence,observation).archived)
        throw new Error('formal_closeout_stale_candidate_unverified');
      const closed=this.formalReviewRecords(fn=>fn()).closeUnstarted(id,undefined,{observation,profile,expectedMaterialSha256});
      events.reconcilePackets([closed.item],{operation:id,item:closed.item,packet:closed.packet});
      return closed;
    });
  }
  startFormalCandidateCloseoutForSourceChange(id:string,parent:string,planBytes:Buffer,sequence:number,observation:import('./event-source.js').EventSourceObservation){
    return this.transaction(()=>{
      const events=this.eventRecords(fn=>fn()),profile=events.configurationFor(observation.pr);
      if(events.observe(observation.pr,sequence,observation).archived)
        throw new Error('formal_closeout_stale_candidate_unverified');
      return this.formalReviewRecords(fn=>fn()).startCandidateCloseout(id,parent,planBytes,undefined,{observation,profile});
    });
  }
  finishFormalCandidateCloseout(id:string,check?:{sequence:number;observation:import('./event-source.js').EventSourceObservation}){
    return this.transaction(()=>{
      const events=this.eventRecords(fn=>fn());
      const source=check&&{observation:check.observation,profile:events.configurationFor(check.observation.pr)};
      if(check){
        const current=events.source(check.observation.pr);
        if(!current.complete||current.sequence!==check.sequence)
          throw new Error('formal_closeout_source_binding_pending');
        const retained=events.observe(check.observation.pr,check.sequence,check.observation);
        if(!retained.duplicate||retained.archived)throw new Error('formal_closeout_source_binding_pending');
      }
      const closed=this.formalReviewRecords(fn=>fn()).finishCandidateCloseout(id,source);
      if(closed.terminal?.result.stale?.materialPacket===closed.packet&&!closed.terminal.result.superseded){
        const [binding]=events.reconcilePackets([closed.item],{operation:id,item:closed.item,packet:closed.packet}).items;
        const current=this.authorityItem(closed.item);
        if(!binding||binding.waiting||binding.packet===closed.packet||binding.packet!==current.packet||!current.current)
          throw new Error('formal_closeout_source_binding_pending');
      }
      return closed;
    });
  }
  private formalReviewRecords(transaction:<T>(f:()=>T)=>T){return new FormalReviews(this.db,transaction,new AuthorityRecords(this.db,fn=>fn(),(id,source)=>this.authorityItem(id,source)),()=>this.resourceRecords(fn=>fn()),item=>this.authorityItem(item),(item,run)=>this.beginCurrent(item,run),id=>this.evaluateCurrent(id),item=>this.rebindUnchangedSource(item));}
  issueImplementations(){return this.issueImplementationRecords(fn=>this.transaction(fn));}
  implementationOwnerSnapshot(target:import('./implementation-owner-feedback.js').ImplementationOwnerTarget):import('./implementation-owner-feedback.js').ImplementationOwnerSnapshot{
    const records=this.issueImplementationRecords(fn=>fn()),state=records.state(target.source,target.requestId),request=records.original(target.source,target.requestId),definition=this.taskRecords().definition(state.task);
    let resourcesSettled=true;for(const id of state.plan?.resourceRequests??[])try{if(!this.resourceRecords(fn=>fn()).settledOutcome(id))resourcesSettled=false;}catch{resourcesSettled=false;}
    const authority=new AuthorityRecords(this.db,fn=>fn(),(id,source)=>this.authorityItem(id,source));
    return {target,state,request,definition,family:records.requests(target.source),resourcesSettled,currentAdoption:authority.forScope(definition.context.scope.id,{item:state.task,target:definition.target}).currentAdoption};
  }
  private issueImplementationRecords(transaction:<T>(f:()=>T)=>T){return new IssueImplementations(this.db,transaction,this.taskRecords(),new AuthorityRecords(this.db,fn=>fn(),(id,source)=>this.authorityItem(id,source)),()=>this.resourceRecords(fn=>fn()),(task,run)=>this.beginCurrent(task,run));}
  registerIssueImplementation(source:string,request:ImplementationRequest,definition:DevelopmentTask,observation:TaskObservation,beforeRegistration?:(currentAdoption:string|null)=>void){return this.transaction(()=>{
    if(beforeRegistration){const authority=new AuthorityRecords(this.db,fn=>fn(),(id,source)=>this.authorityItem(id,source));beforeRegistration(authority.forScope(definition.context.scope.id,{item:request.task,target:definition.target}).currentAdoption);}
    const registered=this.taskRecords().observe(definition,observation);if(registered.item!==request.task)throw new Error('implementation_task_definition_mismatch');
    return this.issueImplementationRecords(fn=>fn()).register(source,request);
  });}
  taskInbox(){return this.taskInboxRecords(fn=>this.transaction(fn));}
  static async observeOwnerContact(directory:string,task:string,key:string){const q=await QueueStore.connect(directory,true);try{q.db.exec('BEGIN');const inbox=q.taskInboxRecords(fn=>fn());return {record:inbox.ownerContact(task,key),applicability:inbox.ownerContactApplicability(task,key)};}finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}}
  scopeFollowups():TaskScopeFollowups{return this.taskScopeFollowupRecords(fn=>this.transaction(fn));}
  private taskScopeFollowupRecords(transaction:<T>(f:()=>T)=>T):TaskScopeFollowups{return new TaskScopeFollowups(this.db,transaction,this.taskRecords(),this.taskInboxRecords(fn=>fn()),new AuthorityRecords(this.db,fn=>fn(),(id,source)=>this.authorityItem(id,source)));}
  private taskInboxRecords(transaction:<T>(f:()=>T)=>T):TaskInbox{
    const m=new MessageRecords(this.db,fn=>fn(),this.directory,id=>this.authorityItem(id),()=>{throw new Error('task_history_read_cannot_authorize');});
    return new TaskInbox(this.db,transaction,this.directory,this.taskRecords(),run=>{
      const state=m.status(run);let resourcesSettled=!state.plan.resourceBudget,resourcePhase:string|null=null;
      if(state.plan.resourceBudget)try{const resources=this.messageResourceRecords(fn=>fn()),b=resources.state(run);resourcePhase=b.phase;resourcesSettled=['returned','interrupted_returned','cancelled_unstarted'].includes(b.phase)&&resources.settled(run);}catch{}
      return {state:{...state,resourcesSettled,resourcePhase},inputs:state.plan.participants.flatMap(p=>m.submitted(run,p.id))};
    },(task,link)=>this.taskLinkRecords(fn=>fn()).material(task,link),(task,link)=>{this.taskLinkRecords(fn=>fn()).requireCurrent(task,link);},task=>this.taskLinkRecords(fn=>fn()).state(task),(task,ref)=>this.publicationReturnRecords(fn=>fn()).material(task,ref),{
      context:(task,actor,tool)=>this.coordinationRecords(fn=>fn()).ownerContext(task,actor,tool),
      bind:(id,plan,sha,mapping)=>this.coordinationRecords(fn=>fn()).bindMessages(id,plan,sha,mapping),
      feedback:(id,task,run,message)=>this.coordinationRecords(fn=>fn()).ownerFeedback(id,task,run,message)
    },task=>this.taskScopeFollowupRecords(fn=>fn()).context(task),task=>this.taskScopeFollowupRecords(fn=>fn()).assertFamilyIdle(task),target=>this.implementationOwnerSnapshot(target));
  }

  async refreshMessageTaskSources(run:string){
    const state=this.messages().status(run),ids=[...new Set<string>([...state.plan.participants.map(p=>p.item),...this.taskInboxRecords(fn=>fn()).sourceTasks(run)])];
    return this.refreshSelectedTaskSources(ids);
  }
  async refreshSelectedTaskSources(ids:readonly string[]){
    if(!ids.length||ids.length>8||new Set(ids).size!==ids.length)throw new Error('selected_task_source_set_invalid');
    const guards:Array<()=>void>=[];
    for(const id of ids)if(parse(this.item(id),'candidate').kind==='development-task'){
      const p=this.tasks().definition(id);
      if(this.taskLinks().hasSource(id)){const source=await this.refreshTaskLinkSource(id);guards.push(()=>assertTaskLinkSourceCurrentSync(p,source));}
      else{const observation=await observeTaskWorkspace(p);this.tasks().observe(p,observation);guards.push(()=>assertTaskObservationCurrentSync(p,observation));}
    }
    return ()=>{for(const check of guards)check();};
  }
  static async observeOrganization(directory:string,name:string,items:readonly string[]){
    const q=await QueueStore.connect(directory,true);try{q.db.exec('BEGIN');const current=q.coordinationRecords(fn=>fn()).current(name);
      if(current&&current.plan.tasks.some(t=>!items.includes(t.item)))throw new Error('organization_previous_task_not_selected');
      return {current,ownerSourceConfigured:Boolean(q.db.prepare("SELECT 1 FROM meta WHERE key='owner_authority_profile'").get()),items:items.map(id=>q.authorityItem(id))};
    }finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}
  }
  /** Discover only original RETURNs for this selected source. Reading does
   * not reserve work, migrate the queue or infer a new execution grant. */
  static async observeIncomingReturns(directory:string,item:string,operation?:string){
    const q=await QueueStore.connect(directory,true);
    try{q.db.exec('BEGIN');q.item(item);
      const rows=(operation?q.db.prepare('SELECT * FROM operations WHERE item=? AND id=?').all(item,operation):q.db.prepare("SELECT * FROM operations WHERE item=? AND json_extract(result,'$.receiver.judgment.verdict')='RETURN_FOR_WORK' ORDER BY started_at DESC,id").all(item)) as Row[];
      return rows.map(op=>{try{const source=q.reviewSource(op.id,false),r=source.receiver;
        if(r.judgment.verdict!=='RETURN_FOR_WORK'||!r.controllerReturned||r.subject)throw new Error('return_preparation_requires_completed_individual_return');
        let current=true;try{q.reviewSource(op.id,true);}catch{current=false;}
        const original={operation:op.id,item,packet:op.packet,candidate:source.candidate,context:source.context,judgmentId:r.judgmentId,bindingHash:r.bindingHash,inputSha256:r.inputSha256,executionKind:r.executionKind,judgment:r.judgment};
        return {...original,selectionSha256:hash(canonical(original)),current,available:true as const};
      }catch(e){return {operation:op.id,item,available:false as const,reason:e instanceof Error&&/^[a-z0-9_]+$/.test(e.message)?e.message:'original_return_unavailable'};}});
    }finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}
  }
  static async observeQueueRepair(directory:string,item:string,raw:Buffer,full=false){
    const p=JSON.parse(raw.toString()),q=await QueueStore.connect(directory,true);
    try{q.db.exec('BEGIN');const op=q.db.prepare('SELECT * FROM operations WHERE id=?').get(p.operation) as Row|undefined;
      if(!op||op.item!==item||p.store!==directory)throw new Error('return_control_task_mismatch');
      const source=p.memberReturn?q.memberRepairSource(p.operation,p.memberReturn,false):q.reviewSource(p.operation,false),receiver=source.reception??source.receiver;
      if(receiver.judgment?.verdict!=='RETURN_FOR_WORK'||p.packet!==op.packet||p.judgmentId!==receiver.judgmentId||p.bindingHash!==receiver.bindingHash||canonical(p.context)!==canonical(source.context))throw new Error('return_control_original_return_mismatch');
      const records=new ReviewRecords(q.db,fn=>fn(),(id,current)=>q.reviewSource(id,current),()=>{throw new Error('readonly_view_cannot_authorize');});let original:ReturnType<ReviewRecords['state']>|null=null;
      try{original=records.state(p.operation);}catch(e){if((e as Error).message!=='queue_repair_not_registered')throw e;}
      const replacing=!!original&&original.repair.planSha256!==hash(raw)&&original.repair.phase==='closed_unstarted'&&p.replacesClosedBinding===original.repair.bindingHash;
      if(original&&original.repair.planSha256!==hash(raw)&&!replacing)throw new Error('return_control_original_plan_changed');
      const r=replacing?null:original?.repair,result=r?.result??null;let current=true;try{if(p.memberReturn)q.memberRepairSource(p.operation,p.memberReturn,true);else q.reviewSource(p.operation,true);}catch{current=false;}
      if(result&&(!r?.resultSha256||canonical(JSON.parse(q.blob(r.resultSha256).toString()))!==canonical(result)||!r.evidenceSha256))throw new Error('return_control_original_result_changed');const proof=r?.evidenceSha256?JSON.parse(q.blob(r.evidenceSha256).toString()):null;
      if(result&&(proof.operation!==p.operation||proof.bindingHash!==r!.bindingHash||proof.resultSha256!==r!.resultSha256))throw new Error('return_control_original_evidence_mismatch');
      const resources=(r?.resourceRequests??p.governance?.resourceRequests??[]).map((id:string)=>{try{const records=q.resourceRecords(fn=>fn()),state=records.status(id);return {id,state:state.state,settled:records.settledOutcome(id)};}catch{return {id,state:'unavailable',settled:false};}});
      return {operation:p.operation,item,packet:p.packet,current,candidate:source.candidate,scope:source.context.scope,sourceJudgmentId:receiver.judgmentId,originalVerdict:receiver.judgment.verdict,executionKind:receiver.executionKind,phase:r?.phase??'not_started',originalProblem:r?.phase==='unknown'?original?.events.findLast(e=>e.kind==='repair_unknown')?.data.reason??null:null,...(replacing?{replacesKnownClosedBinding:original!.repair.bindingHash}:{}),controllerReturned:r?.controllerReturned??null,originalControllerState:r?.controllerPid?processState(r.controllerPid):'not_registered',resources,ownerSourceConfigured:Boolean(q.db.prepare("SELECT 1 FROM meta WHERE key='owner_authority_profile'").get()),governanceConfigured:!!p.governance,
        result:result?{status:result.status,executionKind:result.executionKind,beforeH:result.before?.H??null,afterH:result.after?.H??null,actualRepairPerformed:result.actualRepairPerformed===true,testsPassed:result.data?.tests?.passed===true,reviewVerdict:result.data?.review?.verdict??null,reviewCandidateH:result.data?.review?.candidateH??null,resultSha256:r!.resultSha256}:null,
        ...(full?{originalReturn:receiver.judgment,originalResult:result,originalEvidence:proof,repairHistory:original?.events??[],originalRequest:original?JSON.parse(original.request.toString()):null,originalRequestSha256:r?.requestSha256??null}:{}),newModelInputs:0,writingPermissionGranted:false,productionActionAllowed:false};
    }finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}
  }
  static async observeMemberRefutation(directory:string,memberItem:string,raw:Buffer,full=false){
    const p=JSON.parse(raw.toString()),q=await QueueStore.connect(directory,true);
    try{q.db.exec('BEGIN');if(p.store!==directory)throw new Error('return_control_task_mismatch');const source=q.integrationMemberRecords(fn=>fn()).material(p.memberReturn.id);
      if(source.request.member.item!==memberItem||source.state.requestSha256!==p.memberReturn.requestSha256||source.state.sourceSha256!==p.memberReturn.sourceSha256)throw new Error('return_control_refutation_source_mismatch');
      let state:Row|null=null;try{state=q.memberRefutationView(p.id);}catch(e){if((e as Error).message!=='member_refutation_not_recorded')throw e;}
      const receiver=state?.reception?.operation?q.receiverOperation(state.reception.operation).receiver:null;
      return {id:p.id,phase:receiver?.phase??(state?'prepared_not_sent':'not_registered'),current:state?.current??source.state.current,reason:state?.reason??null,parentOperation:source.request.reception.operation,reception:state?.reception??null,verdict:receiver?.judgment?.verdict??null,...(full&&receiver?.judgment?{report:receiver.judgment}:{}),newModelInputs:0,priorAcceptanceTransferred:false,productionActionAllowed:false};
    }finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}
  }
  static async observeOverallReview(directory:string,item:string,raw:Buffer,full=false){
    const p=JSON.parse(raw.toString()),q=await QueueStore.connect(directory,true);
    try{q.db.exec('BEGIN');const op=q.receiverOperation(p.operation).op;if(op.item!==item||p.store!==directory)throw new Error('overall_task_not_selected');
      const records=new ReviewRecords(q.db,fn=>fn(),(id,current)=>q.reviewSource(id,current),()=>{throw new Error('readonly_view_cannot_authorize');}),original=records.overallOriginal(raw),events=original?.events??[],dispatch=events.findLast((e:Row)=>e.kind==='overall_review_dispatched'),closed=dispatch&&events.some((e:Row)=>e.kind==='overall_review_closed_unstarted'&&e.data.dispatchEvent===dispatch.id),result=original?.originalResult;
      let current=true;try{q.reviewSource(p.operation,true);}catch{current=false;}
      const resources=(p.governance?.resourceRequests??[]).map((id:string)=>{try{const r=q.resourceRecords(fn=>fn()),s=r.status(id);return {id,state:s.state,settled:r.settledOutcome(id)};}catch{return {id,state:'unavailable',settled:false};}});
      return {id:records.overallIdentity(raw),operation:p.operation,current,phase:result?'review_recorded':dispatch&&!closed?'submitted_or_unknown':closed?'confirmed_unstarted':original?'prepared_not_sent':'not_prepared',attempts:events.filter((e:Row)=>e.kind==='overall_review_dispatched').length,lastProblem:events.findLast((e:Row)=>e.kind==='overall_review_problem')?.data.reason??null,baselineStatus:p.baselineAcceptance?.kind??'unknown',candidate:result?.candidate??q.reviewSource(p.operation,false).candidate,resources,noOverallDriftEstablished:false,ownerSourceConfigured:Boolean(q.db.prepare("SELECT 1 FROM meta WHERE key='owner_authority_profile'").get()),governanceConfigured:!!p.governance,...(result?{verdict:result.report?.verdict??null,reportSha256:hash(result.report.report),gaps:result.gaps,...(full?{report:result.report.report,findings:result.report.findings,executionKind:result.executionKind,baselineSource:result.baselineSource??null,conclusionScope:result.conclusionScope}:{} )}:{gaps:['overall_report_not_recorded']}),newModelRequests:0,productionActionAllowed:false};
    }finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}
  }
  registerWorkbenchOrganization(raw:Buffer,items:readonly string[],delegation:{adoption:string;authorization:string}|null,observations:OwnerObservation[],checkSources:()=>void,candidateRefresh?:{previous:string;bindings:Array<{task:string;from:string;to:string}>}){return this.transaction(()=>{
    const p=parseCoordinationPlan(raw),id=coordinationPlanId(p),records=this.coordinationRecords(fn=>fn());
    if(new Set(items).size!==items.length||canonical([...items].sort())!==canonical(p.tasks.map(t=>t.item).sort()))throw new Error('organization_exact_selected_tasks_required');
    // Reading an already registered choice never grants fresh authority or
    // changes which revision is current, even after permission is revoked.
    try{const old=records.status(id);return {state:old,duplicate:true,newModelRequests:0,writingPermissionGranted:false,externalStateRechecked:false};}catch(e){if((e as Error).message!=='coordination_plan_not_registered')throw e;}
    const previous=records.current(p.name);
    if(candidateRefresh){
      if(!previous||candidateRefresh.previous!==previous.id||p.previous!==previous.id||candidateRefresh.bindings.length!==previous.plan.tasks.length||p.tasks.length!==previous.plan.tasks.length)throw new Error('organization_exact_candidate_refresh_required');
      for(const old of previous.plan.tasks){const task=p.tasks.find(t=>t.id===old.id),mapping=candidateRefresh.bindings.filter(b=>b.task===old.id);if(!task||mapping.length!==1||mapping[0]!.from!==old.item||mapping[0]!.to!==task.item||!this.sameConditionalTask(old.item,task.item))throw new Error('organization_candidate_refresh_outside_original_task');}
    }else if(previous&&previous.plan.tasks.some(t=>!items.includes(t.item)))throw new Error('organization_previous_task_not_selected');
    checkSources();const bindings=p.tasks.map(t=>this.authorityItem(t.item)),first=bindings[0]!,configured=Boolean(this.db.prepare("SELECT 1 FROM meta WHERE key='owner_authority_profile'").get());
    if(bindings.some(b=>!b.current||canonical(b.context.scope)!==canonical(first.context.scope)||b.candidate.repository!==first.candidate.repository))throw new Error('coordination_common_current_scope_required');
    const intents:string[]=[];
    if(configured){
      if(!delegation||!p.authorityIntent)throw new Error('organization_existing_delegation_required');
      const a=new AuthorityRecords(this.db,fn=>fn(),item=>this.authorityItem(item)),baseline=a.adoptionBaseline(delegation.adoption,observations),decision=a.inspectRecordedDecision(delegation.authorization);
      if(decision.proposal.kind!=='delegate'||decision.proposal.adoption!==delegation.adoption)throw new Error('organization_existing_delegation_required');
      for(const [index,b] of bindings.entries()){const c=b.candidate,intent=index===0?p.authorityIntent:'organization-'+hash(canonical([id,b.item])).slice(0,48),request={schemaVersion:1 as const,scopeId:b.context.scope.id,scopeVersion:b.context.scope.version,scopeBodySha256:baseline.scopeBodySha256,repository:c.repository,target:c.targetRef,action:'coordinate' as const,item:b.item,candidate:{H:c.H,B:c.B,subjectSha256:b.subjectSha256??null},paths:[],resourceRefs:[],payloadSha256:id};
        a.reserveAction(intent,request,'coordinator',delegation.authorization,observations);a.refreshReservedAction(intent,observations);intents.push(intent);
      }
    }else if(delegation||p.authorityIntent!==null)throw new Error('organization_owner_source_profile_required');
    const state=records.register(raw);return {state,duplicate:false,authority:configured?{kind:'existing_delegation',intents}:{kind:'operator_fixed_local_arrangement'},newModelRequests:0,writingPermissionGranted:false,ownerAdoptionCreated:false};
  });}
  private sameConditionalTask(initial:string,selected:string){const a=this.authorityItem(initial),b=this.authorityItem(selected),c=a.candidate,d=b.candidate;return !c.kind&&!d.kind&&c.repository===d.repository&&c.pr===d.pr&&c.targetRef===d.targetRef&&canonical(a.context.scope)===canonical(b.context.scope)&&canonical(a.context.arrangement)===canonical(b.context.arrangement);}
  verifyConditionalTaskIdentity(template:CoordinationPlan,plan:CoordinationPlan){return this.transaction(()=>{if(plan.tasks.length!==template.tasks.length||plan.tasks.some(task=>{const initial=template.tasks.find(t=>t.id===task.id);return !initial||!this.sameConditionalTask(initial.item,task.item);}))throw new Error('conditional_entry_task_identity_changed');});}
  resolveConditionalTaskBindings(template:CoordinationPlan,repository:string,target:string){return this.transaction(()=>{
    return template.tasks.map(task=>{
      const original=this.authorityItem(task.item),c=original.candidate;if(c.kind||c.repository!==repository||c.targetRef!==target)throw new Error('conditional_entry_supported_pr_tasks_required');
      const rows=this.db.prepare("SELECT id FROM items WHERE lower(json_extract(candidate,'$.repository'))=? AND json_extract(candidate,'$.pr')=? AND json_extract(candidate,'$.targetRef')=?").all(repository.toLowerCase(),c.pr,target) as Row[];
      const matches=rows.filter(r=>!parse(this.packet(this.item(r.id).current_packet),'summary').composition&&this.sameConditionalTask(task.item,r.id)).map(r=>this.authorityItem(r.id)).filter(b=>b.current);
      if(matches.length!==1)throw new Error('conditional_entry_unique_current_task_source_required');return {task:task.id,initialItem:task.item,...matches[0],item:matches[0]!.item as string};
    });
  });}
  resolveConditionalComposition(initial:string,memberItems:string[]){return this.transaction(()=>{
    const source=this.authorityItem(initial),initialSummary=parse(this.packet(this.item(initial).current_packet),'summary');if(!initialSummary.composition)return null;
    const members=memberItems.map(id=>this.authorityItem(id)),matches=(this.db.prepare('SELECT id FROM items').all() as Row[]).filter(row=>{
      const item=this.item(row.id),packet=this.packet(item.current_packet),summary=parse(packet,'summary'),composition=summary.composition;if(!composition||composition.subject.members.length!==members.length)return false;
      const e=this.packetEvidence(packet);if(canonical(e.context.scope)!==canonical(source.context.scope)||canonical(e.context.arrangement)!==canonical(source.context.arrangement))return false;
      return composition.subject.members.every((m:Row,index:number)=>['repository','pr','H','B','targetRef'].every(k=>m.candidate[k]===members[index]!.candidate[k]))&&this.authorityItem(row.id).current;
    });
    if(matches.length!==1)throw new Error('conditional_entry_current_revalidated_combination_required');return this.authorityItem(matches[0]!.id);
  });}
  private authorityItem(id:string,source?:import('./authority-contract.js').AuthorityCandidateSource):Row {
    if(source)return this.memberSourceRecords().subject(id,source);
    const item=this.item(id),packet=this.packet(item.current_packet),evidence=this.packetEvidence(packet),summary=this.effectiveSummary(item,packet);
    const current=!item.observation_conflict&&this.receiverCandidateCurrent(item);
    const observationPending=!current&&!item.observation_conflict&&!summary.composition&&!summary.actualMerge&&
      this.eventSourceStates(item)[0]?.observationPending===true&&this.receiverCandidateCurrent(item,false,true);
    return {item:id,packet:item.current_packet,fingerprint:packet.fingerprint,candidate:evidence.manifest.candidate,context:evidence.context,subjectSha256:summary.composition?.sha256??null,current,...(observationPending?{observationPending:true}:{}),prerequisites:this.prerequisites(item),evidenceComplete:summary.evidenceComplete,tree:summary.tree};
  }
  authority(): AuthorityRecords { return new AuthorityRecords(this.db,fn=>this.transaction(fn),(id,source)=>this.authorityItem(id,source),{check:p=>this.deliveryRecords(fn=>fn()).checkOutcome(p),record:sha=>this.deliveryRecords(fn=>fn()).recordOutcome(sha)}); }
  withOwnerTask<T>(item:string,scopeId:string,target:string,action:(a:AuthorityRecords)=>T,currentWrite=false):T{
    const run=()=>{
      const selected=this.authorityItem(item);if(selected.context.scope.id!==scopeId||selected.candidate.targetRef!==target)throw new Error('owner_control_task_changed');
      return action(new AuthorityRecords(this.db,fn=>fn(),(id,source)=>this.authorityItem(id,source)));
    };
    if(!currentWrite)return this.transaction(run);
    if(!this.db.isTransaction)throw new Error('owner_control_write_transaction_required');
    return run();
  }
  withOriginalWorkSnapshot<T>(check:(implementation:IssueImplementations)=>T){
    return this.transaction(()=>check(this.issueImplementationRecords(fn=>fn())));
  }
  deliveries(){return this.deliveryRecords(fn=>this.transaction(fn));}
  private deliveryRecords(transaction:<T>(fn:()=>T)=>T):DeliveryRecords{const a=new AuthorityRecords(this.db,fn=>fn(),(id,source)=>this.authorityItem(id,source));return new DeliveryRecords(this.db,transaction,id=>this.authorityItem(id),sha=>a.inspectRecordedDecision(sha),sha=>this.deliveryValidationRecords(fn=>fn()).forBatch(sha),(sha,exclude)=>this.deliveryAssessmentRecords(fn=>fn()).forBatch(sha,exclude),members=>this.deliveryMemberReturns(members));}
  private deliveryMemberReturns(members:Row[]){
    return members.flatMap(member=>{
      const packet=this.packet(member.packet),e=this.packetEvidence(packet),summary=parse(packet,'summary'),integration=this.integrationMaterial(packet,false),selected=integration?.source.composition.subject.members??summary.composition?.subject.members??[{candidate:e.manifest.candidate}],returns=this.integrationMemberRecords(fn=>fn()).contextFor(selected,e.context),subject=integration?.source.composition.sha256??summary.composition?.sha256,repairs=subject?this.memberRecompositionRecords(fn=>fn()).forSubject(subject):[];
      return returns.length||repairs.length?[{item:member.item,packet:member.packet,returns,...(repairs.length?{repairs}:{})}]:[];
    });
  }
  deliveryValidations(){return this.deliveryValidationRecords(fn=>this.transaction(fn));}
  private deliveryValidationRecords(transaction:<T>(fn:()=>T)=>T):DeliveryValidationRecords{const a=new AuthorityRecords(this.db,fn=>fn(),(id,source)=>this.authorityItem(id,source));return new DeliveryValidationRecords(this.db,transaction,this.deliveryRecords(fn=>fn()),id=>{const item=this.item(id),packet=this.packet(item.current_packet),e=this.packetEvidence(packet);if(e.manifest.candidate.kind==='development-task')throw new Error('delivery_validation_formal_candidate_required');return {...this.authorityItem(id),manifestSha256:packet.manifest_hash,composition:this.effectiveSummary(item,packet).composition};},(id,observations)=>observations===null?a.reservedAction(id):a.refreshReservedAction(id,observations));}
  integrations(){return this.integrationRecords(fn=>this.transaction(fn));}
  private memberSourceRecords(){return new MemberSourceRecords(this.db,this.coordinationRecords(fn=>fn()),(origin,entry,task,operation)=>this.repairedMemberSource(origin,entry,task,false,operation),id=>this.authorityItem(id));}
  registerMemberCandidateSource(origin:string,entry:string,task:string,collection:import('./conditional-entry-source.js').ConditionalMemberCollection,manifest:Buffer){return this.transaction(()=>this.memberSourceRecords().register(origin,entry,task,collection,manifest));}
  memberCandidateSource(ref:import('./authority-contract.js').AuthorityCandidateSource){return this.transaction(()=>this.memberSourceRecords().subject(ref.sha256,ref));}
  candidateValidations(){return this.candidateValidationRecords(fn=>this.transaction(fn));}
  private candidateValidationRecords(transaction:<T>(f:()=>T)=>T){const a=new AuthorityRecords(this.db,fn=>fn(),(id,source)=>this.authorityItem(id,source));return new CandidateValidationRecords(this.db,transaction,p=>this.candidateValidationSource(p),(id,observations)=>observations===null?a.reservedAction(id):a.refreshReservedAction(id,observations),()=>this.resourceRecords(fn=>fn()));}
  private candidateValidationSource(p:CandidateValidationPlan):CandidateValidationSource{
    if(p.kind==='tongxu-member-candidate-validation')return this.memberCandidateValidationSource(p);
    const records=this.coordinationRecords(fn=>fn()),entry=records.normalEntry(p.originPlan,p.entry);if(!entry||p.store!==this.directory)throw new Error('candidate_validation_original_entry_required');
    const identity=records.normalEntryIdentity(p.entry,entry.catalogSha256),current=identity&&records.current(identity.name),catalog=JSON.parse(this.blob(entry.catalogSha256).toString()),cap=catalog.integration;
    if(!current||!records.normalEntryAncestor(current.id,p.entry,p.originPlan,entry.catalogSha256))throw new Error('candidate_validation_current_relation_required');
    if(current.id!==p.originPlan){
      const now=records.normalEntry(current.id,p.entry),validation=now?.steps.find((s:Row)=>s.reference.kind==='validation'&&s.reference.id===p.id),collection=records.normalEntryHistory(current.id,p.entry,p.collectionKey);
      if(!validation?.request.equals(Buffer.from(canonical(p)))||collection?.reference.kind!=='snapshot'||!collection.request.equals(Buffer.from(canonical(p.collection))))throw new Error('candidate_validation_current_original_association_required');
    }
    const collection=records.normalEntryHistory(p.originPlan,p.entry,p.collectionKey),association=entry.steps.find((s:Row)=>s.reference.kind==='validation'&&s.reference.id===p.id);
    if(collection?.reference.kind!=='snapshot'||!collection.request.equals(Buffer.from(canonical(p.collection)))||!association?.request.equals(Buffer.from(canonical(p)))||canonical(cap.testPlan)!==canonical(p.testPlan))throw new Error('candidate_validation_original_collection_required');
    const integrations=this.integrationRecords(fn=>fn()),produced=integrations.candidateMaterial(p.collection.integration),c=p.collection.candidate;
    const prepared=this.db.prepare("SELECT data FROM events WHERE kind='candidate_validation_prepared' AND object=?").get('candidate-validation:'+p.id) as Row|undefined;
    const prior=prepared&&JSON.parse(this.blob(JSON.parse(prepared.data).value.sourceSha256).toString());
    const currentSource=integrations.currentMaterialSource(p.collection.integration).source;
    const s=this.integrationSource(prior?.operation??currentSource.operation),candidate=s.composition.subject.members.at(-1).candidate;
    if(!produced.current||produced.requestSha256!==p.collection.integrationRequestSha256||produced.candidate.H!==c.H||produced.candidate.B!==c.B||produced.candidate.T!==c.T||produced.candidate.target!==c.targetRef||produced.candidate.repository!==c.repository||canonical(s.context)!==canonical(p.collection.context)||p.collection.objects!==join(this.integrationRecords(fn=>fn()).state(p.collection.integration).directory,'candidate.git')||p.directory!==join(this.directory,'candidate-validation-'+p.id))throw new Error('candidate_validation_private_candidate_changed');
    const ownSource=currentEventSource(this.db,c);if(ownSource.registered&&!ownSource.current)throw new Error('candidate_validation_own_source_not_current');
    const execution=this.db.prepare("SELECT data FROM events WHERE kind='coordination_execution_prepared' AND object=? ORDER BY id DESC LIMIT 1").get('coordination:'+p.originPlan) as Row|undefined;
    const configured=execution&&JSON.parse(this.blob(JSON.parse(execution.data).value.requestSha256).toString());
    return {operation:s.operation,item:s.item,packet:s.packet,fingerprint:s.fingerprint,candidate,subjectSha256:s.composition.sha256,context:s.context,fixture:configured?.executionKind==='fixture',authorization:cap.validationAuthorization??null};
  }
  static async observeCandidateValidation(directory:string,id:string){const q=await this.connect(directory,true);try{q.db.exec('BEGIN');return q.candidateValidationRecords(fn=>fn()).state(id);}finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}}
  static async observeCandidateValidationReport(directory:string,id:string){const q=await this.connect(directory,true);try{q.db.exec('BEGIN');return q.candidateValidationRecords(fn=>fn()).report(id);}finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}}
  /** Exact completed repair from this entry's original step, never a caller
   * supplied new head. Historical readback is separate from effect admission. */
  conditionalRepairedMember(originPlan:string,entryId:string,taskId:string,current=true){return this.transaction(()=>this.repairedMemberSource(originPlan,entryId,taskId,current,undefined,true));}
  private repairedMemberSource(originPlan:string,entryId:string,taskId:string,current=true,operation?:string,selected=false){
    const records=this.coordinationRecords(fn=>fn()),entry=records.normalEntry(originPlan,entryId),step=records.normalEntryTaskStep(originPlan,entryId,'repair',taskId,operation);
    if(!entry||step?.reference.kind!=='repair'||step.reference.task!==taskId)throw new Error('conditional_entry_original_member_repair_required');
    const p=JSON.parse(step.request.toString()),r=new ReviewRecords(this.db,fn=>fn(),()=>{throw new Error('repair_read_cannot_authorize');},()=>{throw new Error('repair_read_cannot_authorize');}).state(p.operation).repair,result=r.result;
    if(r.phase!=='returned'||r.controllerReturned!==true||r.planSha256!==step.requestSha256||!['completed','completed_recovered_candidate'].includes(result?.status)||result.actualRepairPerformed!==true||!(r.counters.actualFileWrites>0)||result.data?.tests?.passed!==true||result.data?.tests?.candidateTreeSha256!==result.treeSha256||result.data?.review?.verdict!=='PASS'||result.data.review.candidateH!==result.after.H||!r.resultSha256||canonical(JSON.parse(this.blob(r.resultSha256).toString()))!==canonical(result)||!r.evidenceSha256)throw new Error('conditional_entry_completed_changed_member_required');
    const task=records.reference(originPlan).plan.tasks.find(t=>t.id===taskId)!;
    if(selected&&(task.item!==step.reference.item||records.originalBindings(originPlan)[taskId].packet!==p.packet)){
      let currentReturn;try{currentReturn=this.conditionalRepairSourceValue(task.item,step.reference.finding??undefined);}catch(e){if(!(e instanceof Error)||e.message!=='conditional_entry_real_return_required')throw e;}
      if(currentReturn&&!this.conditionalRepairMatchesValue(step,currentReturn)||!currentReturn&&this.authorityItem(task.item).candidate.H!==result.after.H)throw new Error('conditional_entry_current_member_repair_required');
    }
    this.blob(r.evidenceSha256);const source=p.memberReturn?this.memberRepairSource(p.operation,p.memberReturn,current):this.reviewSource(p.operation,current),c=source.candidate;
    if(c.kind==='development-task'||result.before.H!==c.H||result.after.H===c.H||result.sourceCandidate?.repository!==c.repository||result.sourceCandidate.pr!==c.pr||result.sourceCandidate.B!==c.B||result.sourceCandidate.target!==c.targetRef||!(/^[a-f0-9]{40}$/).test(result.data.tests.T))throw new Error('conditional_entry_changed_member_source_mismatch');
    return {step:{...step,request:Buffer.from(step.request)},plan:p,repair:{operation:p.operation,planSha256:r.planSha256,bindingHash:r.bindingHash,resultSha256:r.resultSha256,evidenceSha256:r.evidenceSha256},memberReturn:p.memberReturn??null,subjectMembers:p.memberReturn?this.integrationMemberRecords(fn=>fn()).material(p.memberReturn.id).proof.integration.source.composition.subject.members:null,objects:join(r.executionRoot,'workspace'),candidate:{repository:c.repository,pr:c.pr,H:result.after.H,B:c.B,T:result.data.tests.T,targetRef:c.targetRef},context:source.context,original:{operation:p.operation,item:source.memberReturn?this.integrationMemberRecords(fn=>fn()).material(p.memberReturn.id).request.member.item:step.reference.item,packet:source.packet,fingerprint:this.packet(source.packet).fingerprint,candidate:c,context:source.context,prerequisites:this.prerequisites(this.item(step.reference.item))},executionKind:result.executionKind};
  }
  private memberCandidateValidationSource(p:import('./candidate-validation-contract.js').MemberCandidateValidationPlan):CandidateValidationSource{
    const records=this.coordinationRecords(fn=>fn()),entry=records.normalEntry(p.originPlan,p.entry);if(!entry||p.store!==this.directory)throw new Error('candidate_validation_original_entry_required');
    const catalog=JSON.parse(this.blob(entry.catalogSha256).toString()),cap=catalog.repairs?.find((r:Row)=>r.task===p.collection.task),identity=records.normalEntryIdentity(p.entry,entry.catalogSha256),current=identity&&records.current(identity.name);
    if(!cap?.postRepair||!current||!records.normalEntryAncestor(current.id,p.entry,p.originPlan,entry.catalogSha256))throw new Error('candidate_validation_current_relation_required');
    const collection=records.normalEntryHistory(current.id,p.entry,p.collectionKey),association=records.normalEntryTaskStep(current.id,p.entry,'validation',p.collection.task,p.collection.repair.operation),original=this.repairedMemberSource(p.originPlan,p.entry,p.collection.task,!p.candidateSource,p.collection.repair.operation);
    if(collection?.reference.kind!=='member-snapshot'||!collection.request.equals(Buffer.from(canonical(p.collection)))||!association?.request.equals(Buffer.from(canonical(p)))||canonical(cap.postRepair.testPlan)!==canonical(p.testPlan)||canonical(original.repair)!==canonical(p.collection.repair)||canonical(original.candidate)!==canonical(p.collection.candidate)||canonical(original.context)!==canonical(p.collection.context)||p.collection.objects!==original.objects||p.directory!==join(this.directory,'candidate-validation-'+p.id))throw new Error('candidate_validation_original_member_collection_required');
    const own=currentEventSource(this.db,p.collection.candidate);if(own.registered&&!own.current)throw new Error('candidate_validation_own_source_not_current');
    if(p.candidateSource){const source=this.memberSourceRecords().material(p.candidateSource),view=source.subject!;if(source.record.originPlan!==p.originPlan||source.record.entry!==p.entry||source.record.task!==p.collection.task||source.record.manifestSha256!==p.manifestSha256)throw new Error('candidate_validation_member_source_binding_required');return {operation:original.repair.operation,item:view.item,packet:null,fingerprint:view.fingerprint,candidate:view.candidate,subjectSha256:null,context:view.context,fixture:original.executionKind==='fixture',authorization:cap.postRepair.validationAuthorization??null};}
    return {...original.original,subjectSha256:null,fixture:original.executionKind==='fixture',authorization:cap.postRepair.validationAuthorization??null};
  }
  static async observeConditionalMemberRecomposition(directory:string,id:string){
    const q=await this.connect(directory,true);try{q.db.exec('BEGIN');const link=q.memberRecompositionRecords(fn=>fn()).state(id),integration=q.integrationRecords(fn=>fn()).state(id),refs=[link.value.requestSha256,link.value.originalRequestSha256,link.value.proofSha256,...link.value.originals] as string[];
      return {id,phase:integration.phase,link:link.request,proof:link.proof,integration,originals:[...new Set(refs)].map(sha256=>{const b=q.blob(sha256);return {sha256,bytes:b.length,encoding:'base64',text:b.toString('base64')};}),historicalObservationOnly:true,remotePublicationInferred:false,priorAcceptanceTransferred:false,userOutcomeAccepted:false};
    }finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}
  }
  conditionalCandidatePacket(collection:import('./conditional-entry-source.js').ConditionalCollection,receptionContextSha256?:string){return this.transaction(()=>{
    const id=candidateKey(collection.candidate,collection.context),item=this.item(id),packet=this.packet(item.current_packet),e=this.packetEvidence(packet),summary=parse(packet,'summary');
    if(summary.composition||this.integrationRecords(fn=>fn()).candidateProducer(e.manifest.candidate)!==collection.integration||['repository','pr','H','B','targetRef'].some(k=>e.manifest.candidate[k]!== (collection.candidate as Row)[k])||summary.tree!==collection.candidate.T)throw new Error('conditional_entry_exact_own_candidate_required');
    const currentMaterial=this.integrationRecords(fn=>fn()).currentMaterialSource(collection.integration).material;
    const materialKey=hash(canonical({base:this.basePacketFingerprint(packet),eventSources:(summary.eventSources??[]).map((r:Row)=>({pr:r.pr,materialSha256:r.materialSha256,projectionSha256:r.projectionSha256})),supplement:summary.supplement?.identity??null,memberRefutation:summary.memberRefutation??null,...(currentMaterial?{integrationMaterial:currentMaterial.semanticSha256}:{}),...(receptionContextSha256?{receptionContextSha256}:{})}));return {item:id,packet:packet.id,fingerprint:packet.fingerprint,materialKey};
  });}
  static async observeConditionalCollectionSource(directory:string,collection:import('./conditional-entry-source.js').ConditionalCandidateCollection,includeOriginals=false){const q=await this.connect(directory,true);try{q.db.exec('BEGIN');
    const id=candidateKey(collection.candidate,collection.context),item=q.db.prepare('SELECT * FROM items WHERE id=?').get(id) as Row|undefined,current=currentEventSource(q.db,item?parse(item,'candidate'):collection.candidate,item?.id,item?.current_packet);
    if(!current.registered)return {registered:false,sourceCurrent:null,materialBound:null,newModelInputs:0};
    const source=q.eventRecords(fn=>fn()).source(collection.candidate.pr),originals=includeOriginals?source.originals.map((ref:Row)=>{const bytes=q.blob(ref.sha256);return {...ref,encoding:'base64',text:bytes.toString('base64')};}):undefined;
    return {registered:true,sourceCurrent:current.current,materialBound:current.materialBound,reason:current.reason??null,sequence:source.sequence,revision:source.revision,lastReadComplete:source.complete===true,gaps:source.currentResult?.gaps??[],lastGoodAt:source.lastGoodAt,validUntilAt:source.validUntilAt,changes:source.changes,originals,newModelInputs:0,permissionGranted:false};
  }catch(e){return {registered:true,sourceCurrent:false,materialBound:false,reason:e instanceof Error&&/^[a-z0-9_:.-]+$/.test(e.message)?e.message:'collected_source_original_unavailable',newModelInputs:0,permissionGranted:false};}finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}}
  static async observeCoordinationOutput(directory:string,originPlan:string,sha256:string){const q=await this.connect(directory,true);try{q.db.exec('BEGIN');return q.coordinationRecords(fn=>fn()).outputOriginal(originPlan,sha256);}finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}}
  static async observeConditionalCandidate(directory:string,id:string){const q=await this.connect(directory,true);try{q.db.exec('BEGIN');const item=q.item(id),packet=q.packet(item.current_packet),e=q.packetEvidence(packet),integration=q.integrationMaterial(packet,false);return {item:id,packet:packet.id,fingerprint:packet.fingerprint,manifest:e.manifest,verification:e.report,context:e.context,integration,complete:Boolean(integration?.association?.remoteObservation),technicalAcceptanceGranted:false};}finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}}
  static async observeConditionalReception(directory:string,item:string,operation:string){const q=await this.connect(directory,true);try{q.db.exec('BEGIN');const {op,result,receiver:r}=q.receiverOperation(operation);if(op.item!==item||!r)throw new Error('conditional_entry_original_receiver_report_unavailable');const refs=[r.planSha256,r.inputSha256,r.systemSha256,...(r.promptAssemblySha256?[r.promptAssemblySha256]:[]),...Object.values(r.blobs??{}).map((ref:any)=>ref.sha256)] as string[];return {operation,item,result:q.currentReceiverResult(op,result),nativeExecution:q.receiverMetadata(r),originals:[...new Set(refs)].map(sha256=>{const b=q.blob(sha256);return {sha256,bytes:b.length,encoding:'base64',text:b.toString('base64')};}),complete:r.phase==='returned'&&Boolean(r.judgment)&&r.controllerReturned===true,technicalAcceptanceGranted:false,userOutcomeAccepted:false};}finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}}
  private integrationRecords(transaction:<T>(f:()=>T)=>T){const a=new AuthorityRecords(this.db,fn=>fn(),(id,source)=>this.authorityItem(id,source));return new IntegrationRecords(this.db,transaction,this.directory,operation=>this.integrationSource(operation),(id,observations)=>observations===null?a.reservedAction(id):a.refreshReservedAction(id,observations));}
  integrationMemberReturns(){return this.integrationMemberRecords(fn=>this.transaction(fn));}
  private integrationMemberRecords(transaction:<T>(fn:()=>T)=>T){return new IntegrationMemberRecords(this.db,transaction,p=>this.integrationMemberSource(p),()=>{enableMemberRecompositionFormat(this.db);});}
  private memberReceptionCurrent(item:string){return !this.integrationMemberRecords(fn=>fn()).hasPendingForItem(item);}
  private integrationApplicability(op:Row,receiver:Row){try{const proof=this.memberRefutationEvidence(this.packet(op.packet),true);if((receiver.memberRefutationSha256??null)!==(proof?.sha256??null))return false;const m=this.integrationMaterial(this.packet(op.packet),true,op.id),empty=hash(canonical([]));return !m||(receiver.memberReturnEvidenceSha256??empty)===m.memberReturnEvidenceSha256&&(receiver.memberRepairEvidenceSha256??empty)===(m.memberRepairEvidenceSha256??empty);}catch{return false;}}
  memberRecompositions(){return this.memberRecompositionRecords(fn=>this.transaction(fn));}
  private memberRecompositionRecords(transaction:<T>(fn:()=>T)=>T){return new MemberRecompositionRecords(this.db,transaction,p=>this.memberRecompositionSource(p));}
  recompositionTests(){return this.recompositionTestRecords(fn=>this.transaction(fn));}
  private recompositionTestRecords(transaction:<T>(fn:()=>T)=>T){const a=new AuthorityRecords(this.db,fn=>fn(),(id,source)=>this.authorityItem(id,source));return new RecompositionTestRecords(this.db,transaction,this.directory,(p,m,t,current)=>this.recompositionTestSource(p,m,t,current),(id,observations)=>observations===null?a.reservedAction(id):a.refreshReservedAction(id,observations),()=>this.resourceRecords(fn=>fn()));}
  private completedMemberSource(reference:import('./member-recomposition-contract.js').MemberValidationReference,memberReturn:unknown,current=true){
    const r=this.candidateValidationRecords(fn=>fn()),state=r.state(reference.id),originals=r.originals(reference.id),p=parseCandidateValidation(Buffer.from(canonical(originals.plan)));if(state.requestSha256!==reference.requestSha256||p.kind!=='tongxu-member-candidate-validation'||!p.candidateSource||state.phase!=='recorded'||!state.captureValidationCurrent||!state.resourcesSettled||!state.result.executionComplete||state.result.gaps.some((g:string)=>g!=='sample_failure_or_incomplete_comparison'))throw new Error('member_source_own_verification_required');
    const source=this.repairedMemberSource(p.originPlan,p.entry,p.collection.task,false,p.collection.repair.operation);if(canonical(source.memberReturn)!==canonical(memberReturn)||canonical(p.collection.repair)!==canonical(source.repair)||state.result.testedTree!==source.candidate.T)throw new Error('member_source_original_repair_changed');
    const subject=this.memberSourceRecords().subject(p.candidateSource.sha256,p.candidateSource,current);return {p,state,source,subject};
  }
  private recompositionTestSource(p:MemberRecompositionPlan,newManifest:Buffer,testPlan:Buffer,current:boolean):RecompositionTestSource{
    const matches=this.db.prepare("SELECT * FROM operations WHERE json_extract(result,'$.repair.planSha256')=?").all(p.repairPlan.sha256) as Row[];
    if(matches.length!==1)throw new Error('recomposition_test_original_repair_ambiguous');const op=matches[0]!,repair=new ReviewRecords(this.db,fn=>fn(),()=>{throw new Error('recomposition_read_cannot_authorize');},()=>{throw new Error('recomposition_read_cannot_authorize');}).state(op.id).repair;
    const original=this.integrationMemberRecords(fn=>fn()).material(p.memberReturn.id),selected=original.request.member,old=original.proof.integration.source.composition.subject.members,member=original.proof.member,manifest=JSON.parse(newManifest.toString()),c=manifest.candidate;
    if(original.state.requestSha256!==p.memberReturn.requestSha256||original.state.sourceSha256!==p.memberReturn.sourceSha256||canonical(repair.memberReturn)!==canonical(p.memberReturn)||op.status!=='complete'||op.item!==selected.item||op.packet!==selected.packet||repair.phase!=='returned'||!repair.controllerReturned||!['completed','completed_recovered_candidate'].includes(repair.result.status)||!repair.result.actualRepairPerformed||!(repair.counters.actualFileWrites>0)||!['fixture','native_capture'].includes(repair.result.executionKind))throw new Error('recomposition_test_completed_repair_required');
    const repairPlan=JSON.parse(this.blob(repair.planSha256).toString());if(repairPlan.store!==this.directory||repairPlan.operation!==op.id||canonical(repairPlan.memberReturn)!==canonical(p.memberReturn)||hash(newManifest)!==p.newMember.sha256||hash(testPlan)!==p.testPlan.sha256||!c||c.H!==repair.result.after.H||c.H===selected.H||['repository','pr','B','targetRef'].some(k=>c[k]!==old[selected.index].candidate[k]))throw new Error('recomposition_test_fixed_input_mismatch');
    const observed=p.memberValidation?this.completedMemberSource(p.memberValidation,p.memberReturn,current):null;if(observed&&(observed.p.manifestSha256!==p.newMember.sha256||observed.p.collection.repair.resultSha256!==repair.resultSha256))throw new Error('recomposition_test_member_validation_mismatch');
    if(current){if(!observed)this.memberRepairSource(op.id,p.memberReturn,true);if(this.db.prepare("SELECT 1 FROM controls WHERE scope=? AND stopped=1 AND kind IN ('investment','implementation','candidate')").get(member.context.scope.id))throw new Error('member_recomposition_stopped');}
    const previous=this.integrationRecords(fn=>fn()).sourceMaterial(original.request.integration),originals=new Map<string,Buffer>([...original.originals,...previous.originals].map(x=>[x.sha256,x.bytes]));for(const sha of [repair.planSha256,repair.resultSha256,repair.evidenceSha256])originals.set(sha,this.blob(sha));originals.set(p.newMember.sha256,newManifest);originals.set(p.testPlan.sha256,testPlan);if(observed)for(const sha of [observed.state.requestSha256,...observed.state.result.originals])originals.set(sha,this.blob(sha));
    const contextBytes=Buffer.from(canonical(member.context)),contextSha256=hash(contextBytes);originals.set(contextSha256,contextBytes);
    return {operation:op.id,item:observed?.subject?.item??op.item,packet:observed?.subject?null:op.packet,fingerprint:observed?.subject?.fingerprint??this.packet(op.packet).fingerprint,candidate:observed?.subject?.candidate??member.manifest.candidate,context:member.context,subjectSha256:null,...(observed?.p.candidateSource?{candidateSource:observed.p.candidateSource}:{}),executionKind:repair.result.executionKind,inputManifests:old.map((m:Row,i:number)=>i===selected.index?p.newMember.sha256:m.manifestHash),contextSha256,proof:{memberReturn:p.memberReturn,selectedMember:original.proof.selectedMember,previousIntegration:original.request.integration,repair:{operation:op.id,planSha256:repair.planSha256,bindingHash:repair.bindingHash,resultSha256:repair.resultSha256,evidenceSha256:repair.evidenceSha256},newMemberManifestSha256:p.newMember.sha256,testPlanSha256:p.testPlan.sha256,...(observed?{memberValidation:{...p.memberValidation,result:observed.state.result,candidateSource:observed.p.candidateSource}}:{}),priorAcceptanceTransferred:false},originals};
  }
  private memberRecompositionSource(p:RecompositionLink){
    const original=this.integrationMemberRecords(fn=>fn()).material(p.memberReturn.id),s=original.state,source=original.proof,repair=new ReviewRecords(this.db,fn=>fn(),()=>{throw new Error('recomposition_read_cannot_authorize');},()=>{throw new Error('recomposition_read_cannot_authorize');}).state(p.repair.operation).repair,item=this.item(p.composition.item),packet=this.packet(p.composition.packet),e=this.packetEvidence(packet),summary=parse(packet,'summary'),composition=summary.composition;
    if(s.requestSha256!==p.memberReturn.requestSha256||s.sourceSha256!==p.memberReturn.sourceSha256||canonical(repair.memberReturn)!==canonical(p.memberReturn)||repair.phase!=='returned'||repair.bindingHash!==p.repair.bindingHash||repair.resultSha256!==p.repair.resultSha256||repair.evidenceSha256!==p.repair.evidenceSha256||!['completed','completed_recovered_candidate'].includes(repair.result.status)||!repair.result.actualRepairPerformed||!(repair.counters.actualFileWrites>0))throw new Error('member_recomposition_completed_repair_required');
    const selected=original.request.member,previous=source.integration.source.composition.subject.members,next=composition?.subject.members,candidate=repair.result.sourceCandidate;
    const observed=p.memberValidation?this.completedMemberSource(p.memberValidation,p.memberReturn):null;if(observed&&(observed.p.collection.candidate.H!==repair.result.after.H||observed.p.manifestSha256!==composition?.subject.members[original.request.member.index]?.manifestHash))throw new Error('member_recomposition_member_validation_mismatch');
    if(candidate.H!==selected.H||candidate.B!==selected.B||candidate.repository!==source.member.manifest.candidate.repository||candidate.pr!==source.member.manifest.candidate.pr||candidate.target!==source.member.manifest.candidate.targetRef||repair.result.after.H===selected.H||packet.item!==item.id||item.current_packet!==packet.id||packet.fingerprint!==p.composition.fingerprint||item.observation_conflict||!this.receiverCandidateCurrent(item)||!composition||composition.sha256!==p.composition.subjectSha256||canonical(e.context)!==canonical(source.member.context)||next.length!==previous.length||summary.gaps.some((g:string)=>g!=='sample_failure_or_incomplete_comparison')||!e.report.executionComplete)throw new Error('member_recomposition_exact_candidate_required');
    for(const [i,m] of next.entries()){const old=previous[i];if(i===selected.index){if(m.candidate.H!==repair.result.after.H||['repository','pr','B','targetRef'].some(k=>m.candidate[k]!==old.candidate[k]))throw new Error('member_recomposition_selected_version_mismatch');}else if(canonical(m)!==canonical(old))throw new Error('member_recomposition_other_members_changed');}
    const originals=new Map<string,Buffer>(original.originals.map(x=>[x.sha256,x.bytes]));for(const sha of [repair.resultSha256,repair.evidenceSha256,packet.manifest_hash,packet.report_hash,packet.context_hash,...e.report.inputs.map((x:Row)=>x.manifestHash)])originals.set(sha,this.blob(sha));if(observed)for(const sha of [observed.state.requestSha256,...observed.state.result.originals])originals.set(sha,this.blob(sha));
    return {proof:{parent:source.parent,selectedMember:source.selectedMember,selectedFindings:source.selectedFindings,memberReturn:p.memberReturn,...(observed?{memberValidation:{...p.memberValidation,result:observed.state.result,candidateSource:observed.p.candidateSource}}:{}),repair:{...p.repair,result:repair.result},composition:{...p.composition,subject:composition.subject},previousIntegration:{id:original.request.integration,candidate:source.integration.candidate,subject:source.integration.source.composition.subject},permissionGranted:false,priorAcceptanceTransferred:false},originals};
  }
  memberRepairInput(operation:string,reference:unknown,current=true){return this.transaction(()=>this.memberRepairSource(operation,reference,current));}
  /** Select existing complete RETURN facts. This neither records a member
   * return nor creates a repair/permission. Ambiguity needs an explicit user
   * selection rather than silently using an arbitrary previous review. */
  conditionalRepairMatches(step:Row,source:Row){return this.transaction(()=>this.conditionalRepairMatchesValue(step,source));}
  private conditionalRepairMatchesValue(step:Row,source:Row){
    const p=JSON.parse(step.request.toString());
    if(step.reference.item!==source.item||p.packet!==source.packet||canonical(p.context)!==canonical(source.context))return false;
    if(source.kind==='individual')return !p.memberReturn&&p.operation===source.operation&&p.judgmentId===source.judgmentId&&p.bindingHash===source.bindingHash;
    if(!p.memberReturn)return false;const member=this.integrationMemberRecords(fn=>fn()).material(p.memberReturn.id);
    return p.judgmentId===source.selection.reception.judgmentId&&p.bindingHash===source.selection.reception.bindingHash&&canonical(member.request)===canonical(source.selection);
  }
  conditionalRepairSource(itemId:string,finding?:number){return this.transaction(()=>this.conditionalRepairSourceValue(itemId,finding));}
  /** Historical selection is only for exact terminal readback. All effect
   * admissions still call the current-source gates below. */
  conditionalRepairOriginalSource(itemId:string,finding?:number,step?:Row){return this.transaction(()=>{
    const plan=step&&JSON.parse(step.request.toString());
    const member=plan?.memberReturn&&this.integrationMemberRecords(fn=>fn()).material(plan.memberReturn.id);
    const operation=plan?(member?member.request.reception.operation:plan.operation):undefined;
    return this.conditionalRepairSourceValue(itemId,finding,false,operation);
  });}
  private conditionalRepairSourceValue(itemId:string,finding?:number,requireCurrent=true,originalOperation?:string){
    const item=this.item(itemId),packet=this.packet(item.current_packet),e=this.packetEvidence(packet),matches:Row[]=[];
    if(e.manifest.candidate.kind==='development-task'||this.effectiveSummary(item,packet).composition)throw new Error('conditional_entry_individual_repair_source_required');
    const rows=this.db.prepare("SELECT * FROM operations WHERE status IN ('complete','repairing') AND json_extract(result,'$.receiver.judgment.verdict')='RETURN_FOR_WORK' ORDER BY started_at,id").all() as Row[];
    for(const op of rows){
      if(originalOperation!==undefined&&op.id!==originalOperation)continue;
      if(finding===undefined&&op.item!==itemId)continue;
      const parentPacket=this.packet(op.packet),integration=finding===undefined?null:this.integrationMaterial(parentPacket,false,op.id);
      const index=integration?.source.composition.subject.members.findIndex((m:Row)=>m.manifestHash===packet.manifest_hash&&['repository','pr','H','B','targetRef'].every(k=>m.candidate[k]===e.manifest.candidate[k as keyof typeof e.manifest.candidate]));
      if(finding!==undefined&&(index===undefined||index<0))continue;
      if(finding===undefined&&op.packet!==item.current_packet)continue;
      // Members can remain unchanged across multiple parent material packets.
      // Read the complete original before deciding whether it is only history.
      const source=this.reviewSource(op.id,finding===undefined&&requireCurrent),r=source.receiver;
      if(!r.controllerReturned||r.judgment.verdict!=='RETURN_FOR_WORK')throw new Error('conditional_entry_complete_return_required');
      if(finding===undefined){if(r.subject)throw new Error('conditional_entry_individual_return_required');matches.push({kind:'individual',operation:op.id,item:itemId,packet:op.packet,candidate:source.candidate,context:source.context,judgmentId:r.judgmentId,bindingHash:r.bindingHash,executionKind:r.executionKind});continue;}
      const receipt=this.receiverFinal(r,'integration_member_final_original_required');
      if(!integration)throw new Error('integration_member_original_return_required');
      if(typeof receipt.finalText!=='string'||receipt.inputSha256!==r.inputSha256)throw new Error('integration_member_final_original_changed');
      if(requireCurrent){
        // Only a complete, ended parent with an explicitly superseding packet
        // can be excluded. Unknown, repairing and corrupt originals still fail.
        if(op.status==='complete'&&op.packet!==this.item(op.item).current_packet)continue;
        this.reviewSource(op.id,true);
      }
      if(!Number.isSafeInteger(finding)||finding<0||finding>29||!r.judgment.findings[finding])throw new Error('integration_member_finding_not_in_original');
      const selected=integration.source.composition.subject.members[index!],selection={schemaVersion:1 as const,kind:'tongxu-integration-member-return' as const,id:'entry-member-'+hash(canonical([op.id,itemId,packet.id,finding])).slice(0,48),integration:integration.id,reception:{operation:op.id,packet:op.packet,bindingHash:r.bindingHash,judgmentId:r.judgmentId,inputSha256:r.inputSha256,finalSha256:hash(receipt.finalText)},member:{index:index!,H:selected.candidate.H,B:selected.candidate.B,manifestSha256:selected.manifestHash,item:itemId,packet:packet.id,fingerprint:packet.fingerprint},scopeSha256:hash(canonical(e.context.scope)),arrangementSha256:hash(canonical(e.context.arrangement)),findingIndexes:[finding],source:'Original completed RETURN and current selected member; configured normal entry. No individual reception or repair authority inferred.'};
      if(requireCurrent)this.integrationMemberSource(selection);matches.push({kind:'member',operation:op.id,item:itemId,packet:packet.id,candidate:e.manifest.candidate,context:e.context,selection,executionKind:r.executionKind});
    }
    if(matches.length!==1)throw new Error(matches.length?'conditional_entry_return_ambiguous':'conditional_entry_real_return_required');return matches[0]!;
  }
  private memberRefutationProof(request:MemberRefutationRequest){
    const original=this.integrationMemberRecords(fn=>fn()).material(request.memberReturn.id),reference=request.memberReturn;
    if(original.state.requestSha256!==reference.requestSha256||original.state.sourceSha256!==reference.sourceSha256)throw new Error('member_refutation_original_return_changed');
    const r=new ReviewRecords(this.db,fn=>fn(),()=>{throw new Error('refutation_cannot_authorize');},()=>{throw new Error('refutation_cannot_authorize');}).state(request.repair.operation).repair;
    if(canonical(r.memberReturn)!==canonical(reference)||r.phase!=='returned'||['planSha256','bindingHash','resultSha256','evidenceSha256'].some(k=>r[k]!==request.repair[k as keyof typeof request.repair]))throw new Error('member_refutation_original_repair_changed');
    const result=JSON.parse(this.blob(r.resultSha256).toString()),evidence=JSON.parse(this.blob(r.evidenceSha256).toString()),H=original.request.member.H,c=original.proof.member.manifest.candidate,decision=result.data?.decision??result.data?.factReport;
    if(canonical(result)!==canonical(r.result)||canonical(evidence.counters)!==canonical(r.counters)||result.status!=='skipped_refuted'||result.actualRepairPerformed!==false||result.before.H!==H||result.after.H!==H||r.counters.actualFileWrites!==0||r.counters.fixedNewCandidates!==0||r.counters.writeHandoffs!==0||decision?.decision!=='refuted'||decision.candidateH!==H||!decision.report?.trim()||result.sourceCandidate?.H!==H||result.sourceCandidate.B!==c.B||result.sourceCandidate.repository!==c.repository||result.sourceCandidate.pr!==c.pr||result.sourceCandidate.target!==c.targetRef)throw new Error('member_refutation_ended_unchanged_result_required');
    const parent=this.receiverOperation(original.request.reception.operation),packet=this.packet(parent.op.packet),e=this.packetEvidence(packet);
    if(parent.op.status!=='complete'||parent.receiver?.phase!=='returned'||parent.receiver.bindingHash!==original.request.reception.bindingHash||canonical(parent.receiver.judgment)!==canonical(original.proof.parent.judgment))throw new Error('member_refutation_original_parent_changed');
    return {schemaVersion:1,kind:'tongxu-member-refutation-evidence',memberReturn:reference,selectedFindings:original.proof.selectedFindings,
      parent:{...original.proof.parent,item:parent.op.item,candidate:e.manifest.candidate,context:e.context,manifestSha256:packet.manifest_hash,reportSha256:packet.report_hash,contextSha256:packet.context_hash},
      member:{item:original.request.member.item,packet:original.request.member.packet,fingerprint:original.request.member.fingerprint,candidate:c},
      repair:{...request.repair,result,counters:r.counters,terminalRecordSha256:evidence.terminalRecordSha256},source:request.source,
      permissionGranted:false,priorAcceptanceTransferred:false,individualReceptionInferred:false};
  }
  private memberRefutationOriginal(id:string){
    const row=this.db.prepare("SELECT data FROM events WHERE kind='member_refutation_attached' AND object=?").get('member-refutation:'+id) as Row|undefined;if(!row)throw new Error('member_refutation_not_recorded');
    const value=JSON.parse(row.data),request=parseMemberRefutationRequest(this.blob(value.requestSha256)),proof=JSON.parse(this.blob(value.proofSha256).toString()),packet=this.packet(value.packet),ref=parse(packet,'summary').memberRefutation;
    if(request.id!==id||canonical(proof)!==canonical(this.memberRefutationProof(request))||packet.item!==proof.parent.item||packet.fingerprint!==value.fingerprint||canonical(ref)!==canonical({id,sha256:value.proofSha256}))throw new Error('member_refutation_record_changed');
    return {value,request,proof};
  }
  private memberRefutationEvidence(packet:Row,current:boolean):Row|null{
    const ref=parse(packet,'summary').memberRefutation;if(!ref)return null;const {proof,value}=this.memberRefutationOriginal(ref.id);
    if(ref.sha256!==value.proofSha256||packet.item!==proof.parent.item)throw new Error('member_refutation_packet_changed');
    if(current){const repair=new ReviewRecords(this.db,fn=>fn(),()=>{throw new Error('refutation_cannot_authorize');},()=>{throw new Error('refutation_cannot_authorize');}).state(proof.repair.operation).repair;
      verifyMemberRefutationOriginals(repair.executionRoot,proof.repair.terminalRecordSha256,proof.repair.result,repair.requestSha256);
      const member=this.item(proof.member.item),memberPacket=this.packet(member.current_packet);
      if(member.current_packet!==proof.member.packet||memberPacket.fingerprint!==proof.member.fingerprint||member.observation_conflict||!this.receiverCandidateCurrent(member)||packet.manifest_hash!==proof.parent.manifestSha256||packet.report_hash!==proof.parent.reportSha256||packet.context_hash!==proof.parent.contextSha256)throw new Error('member_refutation_source_no_longer_current');}
    return {sha256:ref.sha256,...proof};
  }
  private memberRefutationView(id:string){const original=this.memberRefutationOriginal(id);let current=false,reason:string|null=null;
    try{const packet=this.packet(original.value.packet),item=this.item(packet.item);this.memberRefutationEvidence(packet,true);current=item.current_packet===packet.id&&!item.observation_conflict&&this.receiverCandidateCurrent(item);if(!current)reason='member_refutation_source_no_longer_current';}catch(e){reason=e instanceof Error?e.message:'member_refutation_source_unavailable';}
    const op=this.db.prepare('SELECT id,status,result FROM operations WHERE packet=?').get(original.value.packet) as Row|undefined,receiver=op?parse(op,'result')?.receiver:null;
    return {...original.value,id,current,reason,proof:original.proof,reception:op?{operation:op.id,status:op.status,phase:receiver?.phase??null,planSha256:receiver?.planSha256??null}:null,duplicate:true,newModelInputs:0};}
  memberRefutation(id:string){return this.transaction(()=>this.memberRefutationView(id));}
  enableMemberRefutationSourceChecks(item:string){return this.transaction(()=>{if(parse(this.packet(this.item(item).current_packet),'summary').memberRefutation)installMemberRefutationOriginalsGuard(this.db);});}
  attachMemberRefutation(raw:Buffer){return this.transaction(()=>{
    const request=parseMemberRefutationRequest(raw),requestSha256=hash(raw),known=this.db.prepare("SELECT 1 FROM events WHERE kind='member_refutation_attached' AND object=?").get('member-refutation:'+request.id);
    if(known){const old=this.memberRefutationOriginal(request.id);if(canonical(old.request)!==canonical(request))throw new Error('member_refutation_request_changed');return {...old.value,id:request.id,duplicate:true,newModelInputs:0};}
    const original=this.integrationMemberRecords(fn=>fn()).material(request.memberReturn.id);if(!original.state.current)throw new Error('member_refutation_source_no_longer_current');
    const proof=this.memberRefutationProof(request),packet=this.packet(proof.parent.packet);
    const repair=new ReviewRecords(this.db,fn=>fn(),()=>{throw new Error('refutation_cannot_authorize');},()=>{throw new Error('refutation_cannot_authorize');}).state(request.repair.operation).repair;
    verifyMemberRefutationOriginals(repair.executionRoot,proof.repair.terminalRecordSha256,proof.repair.result,repair.requestSha256);
    if(parse(packet,'summary').memberRefutation)throw new Error('member_refutation_single_source_limit');
    this.requireReceiverEntry(proof.parent.item);
    if(this.db.prepare("SELECT 1 FROM controls WHERE scope=? AND kind='investment' AND stopped=1").get(proof.parent.context.scope.id))throw new Error('new_investment_stopped');
    enableMemberRefutationFormat(this.db);
    installMemberRefutationOriginalsGuard(this.db);
    const bytes=Buffer.from(canonical(proof)),proofSha256=hash(bytes);for(const b of [raw,bytes])this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(hash(b),b);
    const attached=this.supplementReceiverCurrent(proof.parent.operation,{judgmentId:proof.parent.judgment.judgmentId,bindingHash:proof.parent.judgment.bindingHash,source:request.source,reason:'Ended unchanged-member refutation requires a new independent judgment; no prior acceptance is restored.',material:[{name:'complete-original-member-refutation.json',bytes}]},{id:request.id,sha256:proofSha256});
    const value={item:attached.item,packet:attached.packet,fingerprint:attached.fingerprint,previousOperation:proof.parent.operation,requestSha256,proofSha256,memberReturn:request.memberReturn,repair:request.repair,newModelInputs:0,permissionGranted:false,priorAcceptanceTransferred:false};
    this.event('member_refutation_attached','member-refutation:'+request.id,value);return {...value,id:request.id,duplicate:false};
  });}
  /** Hold the original queue transaction through the synchronous spawn. A
   * separately committed stop/source update cannot slip between the last
   * read and the actual new Git or isolated test process. */
  memberRecompositionEffect<T>(reference:unknown,effect:()=>T,validation?:import('./member-recomposition-contract.js').MemberValidationReference):T{return this.transaction(()=>{
    if(!memberReturnReference(reference))throw new Error('member_repair_reference_invalid');this.requireUnprofiledConsumer();const m=this.integrationMemberRecords(fn=>fn()).material(reference.id);
    if(validation)this.completedMemberSource(validation,reference);if(m.state.requestSha256!==reference.requestSha256||m.state.sourceSha256!==reference.sourceSha256||!validation&&!m.state.current)throw new Error('member_recomposition_source_no_longer_current');
    if(this.db.prepare("SELECT 1 FROM controls WHERE scope=? AND stopped=1 AND kind IN ('investment','implementation','candidate')").get(m.proof.member.context.scope.id))throw new Error('member_recomposition_stopped');return effect();
  });}
  private memberRepairSource(operation:string,reference:unknown,current:boolean):Row{
    if(!memberReturnReference(reference))throw new Error('member_repair_reference_invalid');const m=this.integrationMemberRecords(fn=>fn()).material(reference.id),request=m.request,op=this.db.prepare('SELECT * FROM operations WHERE id=?').get(operation) as Row|undefined;
    if(m.state.requestSha256!==reference.requestSha256||m.state.sourceSha256!==reference.sourceSha256||!op||op.item!==request.member.item||op.packet!==request.member.packet)throw new Error('member_repair_original_operation_mismatch');
    if(current&&(!m.state.current||this.prerequisites(this.item(op.item)).length))throw new Error('member_repair_source_no_longer_current');
    const proof=m.proof,parent=this.receiverOperation(request.reception.operation).receiver;if(!parent||parent.bindingHash!==request.reception.bindingHash||parent.judgmentId!==request.reception.judgmentId||parent.inputSha256!==request.reception.inputSha256||canonical(parent.judgment)!==canonical(proof.parent.judgment))throw new Error('member_repair_parent_judgment_changed');
    if(proof.selectedFindings.length>10)throw new Error('member_repair_selected_finding_bound');
    const parentInput=JSON.parse(this.blob(parent.inputSha256).toString()),priorReview={operation:request.reception.operation,packet:request.reception.packet,judgmentId:parent.judgmentId,bindingHash:parent.bindingHash,inputSha256:parent.inputSha256,report:parent.judgment.report,findings:parent.judgment.findings,context:proof.member.context,integrationMember:{reference,parentFinal:proof.parent.fullFinal,association:proof.integration.association,composition:proof.integration.source.composition,compositionReport:proof.integration.source.report,candidateDiff:proof.integration.diff,candidateReport:parentInput.data.evidence.report,sources:parentInput.data.sources,material:parentInput.data.material,selectedMember:proof.selectedMember,selectedFindings:proof.selectedFindings,member:proof.member,sourceArtifactScope:'Full parent final, original structured reports and supplied source/material are included. Raw provider and Git captures remain exact originals in the queue, not an implied model inspection of every raw field.'}},findings=proof.selectedFindings.map((x:Row)=>({id:parent.judgmentId+':'+x.index,description:x.finding.description})),queueOperation={store:this.directory,operation,sourceReviewOperation:request.reception.operation,memberReturnSha256:reference.sourceSha256};
    return {kind:'integration-member-return',operation,packet:op.packet,candidate:proof.member.manifest.candidate,context:proof.member.context,reception:parent,receptionOperation:request.reception.operation,memberReturn:reference,priorReview,findings,queueOperation};
  }
  private memberRepairAdmission(operation:string,proposed:{plan:Buffer;request:Buffer;config:Buffer}|undefined){
    const op=this.db.prepare('SELECT * FROM operations WHERE id=?').get(operation) as Row,stage=parse(op,'result')?.repair,plan=proposed?.plan??this.blob(stage?.planSha256),p=JSON.parse(plan.toString()),history=this.db.prepare("SELECT data FROM events WHERE kind='integration_member_repair_bound' AND object=? ORDER BY id DESC LIMIT 1").get(operation) as Row|undefined;
    if(!p.memberReturn){if(history)throw new Error('member_repair_original_return_required');return;}
    const source=this.memberRepairSource(operation,p.memberReturn,true),request=proposed?.request??this.blob(stage.requestSha256),config=proposed?.config??this.blob(stage.configSha256),r=JSON.parse(request.toString());
    let priorReview=source.priorReview;
    if(p.continuation){const old=this.db.prepare('SELECT result FROM operations WHERE id=?').get(p.continuation.operation) as Row|undefined,prior=old&&JSON.parse(old.result)?.repair?.result;if(!prior)throw new Error('continuation_original_reconciliation_required');priorReview={...priorReview,continuation:repairContinuationContext(p.continuation,prior)};}
    if(canonical(r.priorReview)!==canonical(priorReview)||canonical(r.findings)!==canonical(source.findings)||canonical(r.queueOperation)!==canonical(source.queueOperation))throw new Error('member_repair_complete_parent_material_required');
    const entry={memberReturn:p.memberReturn,packet:op.packet,planSha256:hash(plan),requestSha256:hash(request),configSha256:hash(config),memberReturnSha256:p.memberReturn.sourceSha256};
    if(history&&canonical(JSON.parse(history.data))!==canonical(entry)&&!(stage?.phase==='closed_unstarted'&&p.replacesClosedBinding===stage.bindingHash))throw new Error('member_repair_original_binding_changed');
    enableMemberRepairFormat(this.db);if(!history||canonical(JSON.parse(history.data))!==canonical(entry))this.event('integration_member_repair_bound',operation,entry);
    this.event('integration_member_repair_admitted',operation,entry);
  }
  private integrationMemberSource(p:IntegrationMemberReturn):IntegrationMemberSource{
    const parent=this.reviewSource(p.reception.operation,true),r=parent.receiver,op=this.receiverOperation(p.reception.operation).op,packet=this.packet(op.packet),integration=this.integrationMaterial(packet,true,p.reception.operation),member=this.item(p.member.item),memberPacket=this.packet(p.member.packet),e=this.packetEvidence(memberPacket),summary=this.effectiveSummary(member,memberPacket);
    if(op.status!=='complete'||!r.controllerReturned||r.judgment.verdict!=='RETURN_FOR_WORK'||op.packet!==p.reception.packet||r.bindingHash!==p.reception.bindingHash||r.judgmentId!==p.reception.judgmentId||r.inputSha256!==p.reception.inputSha256||!integration||integration.id!==p.integration||r.integrationSha256!==integration.sha256||r.judgment.consumedIntegration!==integration.sha256)throw new Error('integration_member_original_return_required');
    const receipt=this.receiverFinal(r,'integration_member_final_original_required');if(typeof receipt.finalText!=='string'||hash(receipt.finalText)!==p.reception.finalSha256||receipt.inputSha256!==p.reception.inputSha256)throw new Error('integration_member_final_original_changed');
    const selected=integration.source.composition.subject.members[p.member.index],c=e.manifest.candidate;
    if(!selected||selected.manifestHash!==p.member.manifestSha256||selected.candidate.H!==p.member.H||selected.candidate.B!==p.member.B||['repository','pr','H','B','targetRef'].some(k=>selected.candidate[k]!==c[k])||memberPacket.item!==member.id||member.current_packet!==memberPacket.id||memberPacket.fingerprint!==p.member.fingerprint||member.observation_conflict||!this.receiverCandidateCurrent(member)||summary.composition||this.integrationRecords(fn=>fn()).candidateProducer(c))throw new Error('integration_member_current_exact_source_required');
    if(canonical(e.context)!==canonical(parent.context)||hash(canonical(e.context.scope))!==p.scopeSha256||hash(canonical(e.context.arrangement))!==p.arrangementSha256)throw new Error('integration_member_scope_or_arrangement_changed');
    // A completely captured failing test is a legitimate repair input. Missing,
    // unknown or internally inconsistent execution evidence is not equivalent.
    if(e.report.executionComplete!==true||e.report.comparisonComplete!==true||summary.gaps.some((g:string)=>g!=='sample_failure_or_incomplete_comparison'))throw new Error('integration_member_execution_originals_incomplete');
    if(p.findingIndexes.some(i=>!r.judgment.findings[i]))throw new Error('integration_member_finding_not_in_original');
    const originals=new Map<string,Buffer>(),add=(sha:string)=>{originals.set(sha,this.blob(sha));};for(const ref of Object.values(r.blobs) as Row[])add(ref.sha256);add(r.inputSha256);add(r.systemSha256);for(const sha of [memberPacket.manifest_hash,memberPacket.report_hash,memberPacket.context_hash,e.report.plan.sha256])add(sha);for(const a of e.manifest.artifacts)add(a.sha256);for(const input of e.report.inputs)add(input.manifest.sha256);for(const stage of e.report.stages){if(stage.mergeOutput)add(stage.mergeOutput.sha256);for(const tool of stage.tools)for(const key of ['stdout','stderr','result','sandbox'])if(tool[key])add(tool[key].sha256);}
    return {proof:{parent:{operation:op.id,packet:op.packet,integrationSha256:integration.sha256,judgment:r.judgment,fullFinal:receipt.finalText,inputSha256:r.inputSha256,systemSha256:r.systemSha256,executionKind:r.executionKind},integration,selectedMember:selected,member:{item:member.id,packet:memberPacket.id,fingerprint:memberPacket.fingerprint,manifest:e.manifest,report:e.report,context:e.context},selectedFindings:p.findingIndexes.map(i=>({index:i,finding:r.judgment.findings[i]})),permissionGranted:false,individualReceptionInferred:false},originals};
  }
  private observedCandidateBinding(p:ObservedCandidateRequest):ObservedCandidateBinding{
    if(p.receptionContext)this.coordinationRecords(fn=>fn()).requireNormalReceptionContext(p.receptionContext);
    const item=this.item(p.item),packet=this.packet(p.packet),current=this.packet(item.current_packet),e=this.packetEvidence(packet),summary=parse(packet,'summary'),m=this.integrationRecords(fn=>fn()).candidateMaterial(p.integration),c=e.manifest.candidate;
    if(packet.item!==item.id||packet.fingerprint!==p.fingerprint||item.observation_conflict||!this.receiverCandidateCurrent(item,true)||!m.current)throw new Error('observed_candidate_original_not_current');
    if(current.id!==packet.id){const prior=parse(current,'summary').integration,proof=prior&&JSON.parse(this.blob(prior.sha256).toString());if(prior?.id!==p.integration||proof.originalCandidatePacket!==packet.id||proof.originalCandidateFingerprint!==packet.fingerprint||current.manifest_hash!==packet.manifest_hash||current.report_hash!==packet.report_hash||current.context_hash!==packet.context_hash)throw new Error('observed_candidate_original_packet_changed');}
    if(summary.composition||c.kind==='development-task'||!summary.evidenceComplete||e.report.inputs.length!==1||summary.tree!==m.candidate.T||c.H!==m.candidate.H||c.B!==m.candidate.B||c.targetRef!==m.candidate.target||c.repository.toLowerCase()!==m.candidate.repository.toLowerCase()||m.source.composition.subject.members.some((x:Row)=>x.candidate.pr===c.pr)||canonical(e.context)!==canonical(m.source.context))throw new Error('integration_own_candidate_verification_required');
    const latest=this.db.prepare("SELECT MAX(id) AS version FROM events WHERE kind='integration_remote_observation' AND object=? AND json_extract(data,'$.integration')=?").get(p.item,p.integration) as Row;
    return {repository:c.repository,pr:c.pr,H:c.H,B:c.B,T:summary.tree,targetRef:c.targetRef,integration:p.integration,integrationRequestSha256:m.requestSha256,item:p.item,packet:p.packet,fingerprint:p.fingerprint,manifestSha256:packet.manifest_hash,reportSha256:packet.report_hash,contextSha256:packet.context_hash,observationVersion:latest.version??0,...(m.currentMaterial?{currentMaterialSha256:m.currentMaterial.sha256}:{})};
  }
  observedCandidateSource(raw:Buffer){return this.transaction(()=>this.observedCandidateBinding(parseObservedCandidateRequest(raw)));}
  observedCandidateProblem(raw:Buffer,reason:string,started:ObservedCandidateBinding){return this.transaction(()=>{
    const p=parseObservedCandidateRequest(raw),binding=this.observedCandidateBinding(p);if(canonical(binding)!==canonical(started))throw new Error('observed_candidate_superseded_read');protectObservedCandidate(this.db);this.event('integration_remote_observation',p.item,{integration:p.integration,requestSha256:hash(canonical(p)),binding,matched:false,reason,observedAt:now(),permissionGranted:false});
  });}
  attachObservedCandidate(raw:Buffer,capture:ObservedCandidateCapture){return this.transaction(()=>{
    const p=parseObservedCandidateRequest(raw),binding=this.observedCandidateBinding(p),actual=requireObservedCandidate(capture,p,binding),item=this.item(p.item),packet=this.packet(item.current_packet),summary=parse(packet,'summary'),m=this.integrationRecords(fn=>fn()).candidateMaterial(p.integration),source=this.packet(p.packet),e=this.packetEvidence(source),previous=summary.integration&&JSON.parse(this.blob(summary.integration.sha256).toString());
    const last=this.db.prepare("SELECT data FROM events WHERE kind='integration_remote_observation' AND object=? AND json_extract(data,'$.integration')=? ORDER BY id DESC LIMIT 1").get(p.item,p.integration) as Row|undefined;if(last&&JSON.parse(last.data).observedAt>=actual.observedAt)throw new Error('observed_candidate_newer_read_required');protectObservedCandidate(this.db);
    const keep=(b:Buffer)=>{const sha=hash(b);this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(sha,b);this.blob(sha);return sha;},captureSha256=keep(Buffer.from(canonical(actual))),requestSha256=keep(Buffer.from(canonical(p)));
    const checked=()=>this.event('integration_remote_observation',p.item,{integration:p.integration,requestSha256,binding,matched:true,captureSha256,observedAt:actual.observedAt,permissionGranted:false});
    if(previous?.remoteObservation?.requestSha256===requestSha256&&(previous.currentMaterialSha256??null)===(m.currentMaterial?.sha256??null)){this.integrationMaterial(packet,false);checked();return {item:p.item,packet:packet.id,fingerprint:packet.fingerprint,integrationSha256:summary.integration.sha256,originalRemoteObservationSha256:previous.remoteObservation.captureSha256,currentReadSha256:captureSha256,duplicate:true};}
    if(this.db.prepare('SELECT 1 FROM claims WHERE target=?').get(targetKey(e.manifest.candidate)))throw new Error('target_occupied_or_unknown');
    enableIntegrationFormat(this.db);
    const link=Buffer.from(canonical(integrationCandidateRequest(p))),proof={schemaVersion:1,id:p.integration,requestSha256:m.requestSha256,sourceOperation:m.source.operation,sourcePacket:m.source.packet,sourceFingerprint:m.source.fingerprint,subjectSha256:m.source.composition.sha256,candidate:e.manifest.candidate,candidateTree:binding.T,context:e.context,originalCandidatePacket:source.id,originalCandidateFingerprint:source.fingerprint,originalCandidateManifestSha256:source.manifest_hash,originalCandidateReportSha256:source.report_hash,linkRequestSha256:keep(link),...(previous?{previousAssociationSha256:summary.integration.sha256}:{}),remoteObservation:{requestSha256,captureSha256,request:p,capture:actual,historicalObservationOnly:true}};
    if(m.currentMaterial)Object.assign(proof,{currentMaterialSha256:m.currentMaterial.sha256});
    if(p.receptionContext)Object.assign(proof,{receptionContext:p.receptionContext});
    const integration={id:p.integration,sha256:keep(Buffer.from(canonical(proof)))},fingerprint=hash(canonical({previous:packet.fingerprint,integration})),inserted=this.db.prepare('INSERT INTO packets(item,fingerprint,manifest_hash,report_hash,context_hash,summary,created_at) VALUES(?,?,?,?,?,?,?)').run(item.id,fingerprint,packet.manifest_hash,packet.report_hash,packet.context_hash,JSON.stringify({...summary,baseFingerprint:this.basePacketFingerprint(packet),integration}),now()),packetId=Number(inserted.lastInsertRowid);
    this.db.prepare('UPDATE items SET current_packet=? WHERE id=?').run(packetId,item.id);this.event('integration_candidate_linked',item.id,{packet:packetId,previousPacket:packet.id,integrationSha256:integration.sha256,requestSha256:keep(link),remoteObservationSha256:captureSha256});this.rebindUnchangedSource(item.id);checked();
    return {item:item.id,packet:packetId,fingerprint,integrationSha256:integration.sha256,originalRemoteObservationSha256:captureSha256,currentReadSha256:captureSha256,duplicate:false,priorJudgmentTransferred:false};
  });}
  attachIntegrationCandidate(raw:Buffer){return this.transaction(()=>{
    const p=parseIntegrationCandidate(raw),item=this.item(p.item),packet=this.packet(item.current_packet),summary=parse(packet,'summary'),e=this.packetEvidence(packet),records=this.integrationRecords(fn=>fn()),m=records.candidateMaterial(p.integration),c=e.manifest.candidate;
    if(summary.integration?.id===p.integration){const value=this.integrationMaterial(packet,true);if(canonical(parseIntegrationCandidate(this.blob(value!.association.linkRequestSha256)))!==canonical(p))throw new Error('integration_candidate_request_changed');return {item:p.item,packet:packet.id,fingerprint:packet.fingerprint,integrationSha256:value!.sha256,duplicate:true,newModelInputs:0};}
    if(packet.id!==p.packet||packet.fingerprint!==p.fingerprint)throw new Error('integration_candidate_packet_changed');
    if(!m.current||!this.receiverCandidateCurrent(item,true)||item.observation_conflict)throw new Error('integration_source_or_candidate_not_current');
    if(summary.composition||c.kind==='development-task'||m.source.composition.subject.members.some((x:Row)=>x.candidate.pr===c.pr)||!summary.evidenceComplete||e.report.inputs.length!==1||summary.tree!==m.candidate.T||records.candidateProducer(c)!==p.integration||canonical(e.context)!==canonical(m.source.context))throw new Error('integration_own_candidate_verification_required');
    if(this.db.prepare('SELECT 1 FROM claims WHERE target=?').get(targetKey(c)))throw new Error('target_occupied_or_unknown');
    enableIntegrationFormat(this.db);
    const proof={schemaVersion:1,id:p.integration,requestSha256:m.requestSha256,sourceOperation:m.source.operation,sourcePacket:m.source.packet,sourceFingerprint:m.source.fingerprint,subjectSha256:m.source.composition.sha256,candidate:c,candidateTree:summary.tree,context:e.context,originalCandidatePacket:packet.id,originalCandidateFingerprint:packet.fingerprint,originalCandidateManifestSha256:packet.manifest_hash,originalCandidateReportSha256:packet.report_hash,linkRequestSha256:hash(raw)};
    if(m.currentMaterial)Object.assign(proof,{currentMaterialSha256:m.currentMaterial.sha256});
    const bytes=Buffer.from(canonical(proof)),sha256=hash(bytes);for(const b of [raw,bytes])this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(hash(b),b);
    const integration={id:p.integration,sha256},fingerprint=hash(canonical({previous:packet.fingerprint,integration})),inserted=this.db.prepare('INSERT INTO packets(item,fingerprint,manifest_hash,report_hash,context_hash,summary,created_at) VALUES(?,?,?,?,?,?,?)').run(item.id,fingerprint,packet.manifest_hash,packet.report_hash,packet.context_hash,JSON.stringify({...summary,baseFingerprint:this.basePacketFingerprint(packet),integration}),now()),packetId=Number(inserted.lastInsertRowid);
    this.db.prepare('UPDATE items SET current_packet=? WHERE id=?').run(packetId,item.id);this.event('integration_candidate_linked',item.id,{packet:packetId,previousPacket:packet.id,integrationSha256:sha256,requestSha256:hash(raw)});this.rebindUnchangedSource(item.id);
    return {item:item.id,packet:packetId,fingerprint,integrationSha256:sha256,duplicate:false,newModelInputs:0,priorJudgmentTransferred:false};
  });}
  private integrationMaterial(packet:Row,requireCurrent:boolean,excludeReception?:string):Row|null{
    const e=this.packetEvidence(packet),records=this.integrationRecords(fn=>fn()),id=records.candidateProducer(e.manifest.candidate),ref=parse(packet,'summary').integration;
    if(!id){if(ref)throw new Error('integration_producer_binding_changed');return null;}if(!ref||ref.id!==id)throw new Error('integration_candidate_link_required');
    const proof=JSON.parse(this.blob(ref.sha256).toString()),m=records.candidateMaterial(id,proof.currentMaterialSha256??null),c=e.manifest.candidate,summary=parse(packet,'summary');
    if(proof.id!==id||proof.requestSha256!==m.requestSha256||proof.sourceOperation!==m.source.operation||proof.sourcePacket!==m.source.packet||proof.sourceFingerprint!==m.source.fingerprint||proof.subjectSha256!==m.source.composition.sha256||['repository','pr','H','B','targetRef'].some(k=>proof.candidate[k]!==c[k])||proof.candidateTree!==m.candidate.T||summary.tree!==m.candidate.T||canonical(proof.context)!==canonical(e.context)||canonical(e.context)!==canonical(m.source.context))throw new Error('integration_candidate_link_changed');
    this.blob(proof.linkRequestSha256);this.blob(proof.originalCandidateManifestSha256);this.blob(proof.originalCandidateReportSha256);
    if(proof.remoteObservation){const r=proof.remoteObservation;if(!this.blob(r.captureSha256).equals(Buffer.from(canonical(r.capture)))||!this.blob(r.requestSha256).equals(Buffer.from(canonical(r.request)))||r.capture.requestSha256!==r.requestSha256||r.capture.binding.integration!==id||r.capture.binding.H!==c.H||r.capture.binding.B!==c.B||r.capture.binding.T!==summary.tree||r.capture.binding.item!==packet.item||r.capture.binding.manifestSha256!==proof.originalCandidateManifestSha256||r.capture.binding.reportSha256!==proof.originalCandidateReportSha256||(r.capture.binding.currentMaterialSha256??null)!==(proof.currentMaterialSha256??null)||canonical(r.request.receptionContext??null)!==canonical(proof.receptionContext??null))throw new Error('integration_remote_observation_original_changed');}
    const latestRemote=this.db.prepare("SELECT data FROM events WHERE kind='integration_remote_observation' AND object=? AND json_extract(data,'$.integration')=? ORDER BY id DESC LIMIT 1").get(packet.item,id) as Row|undefined;
    if(requireCurrent&&latestRemote&&JSON.parse(latestRemote.data).matched!==true)throw new Error('integration_remote_observation_unresolved');
    if(requireCurrent&&proof.receptionContext)this.coordinationRecords(fn=>fn()).requireNormalReceptionContext(proof.receptionContext);
    if(requireCurrent&&(!m.current||!summary.evidenceComplete))throw new Error('integration_original_or_validation_no_longer_current');
    const {current:_current,...material}=m,memberReturns=this.integrationMemberRecords(fn=>fn()).contextFor(m.source.composition.subject.members,m.source.context,excludeReception),memberRepairs=this.memberRecompositionRecords(fn=>fn()).forSubject(m.source.composition.sha256);return {sha256:ref.sha256,association:proof,...material,memberReturns,memberReturnEvidenceSha256:hash(canonical(memberReturns)),...(memberRepairs.length?{memberRepairs,memberRepairEvidenceSha256:hash(canonical(memberRepairs))}:{})};
  }
  private integrationAdmission(op:Row,status:'receiving'|'merging',authority?:Row,receiverPlanSha256?:string){
    const material=this.integrationMaterial(this.packet(op.packet),true,op.id);if(!material&&!authority)return;
    if(!this.receiverCandidateCurrent(this.item(op.item)))throw new Error('integration_current_candidate_required');
    const refutation=this.memberRefutationEvidence(this.packet(op.packet),true);if(refutation)installMemberRefutationOriginalsGuard(this.db);
    const normal=status==='receiving'?this.coordinationRecords(fn=>fn()).requireNormalReceiver(op.item,op.id,receiverPlanSha256):[];
    this.event('integration_consumer_admitted',op.id,{...authority,packet:op.packet,status,integrationSha256:material?.sha256??null,...(normal.length?{normalEntryReceivers:normal}:{}),...(refutation?{memberRefutationSha256:refutation.sha256,memberRefutationTerminalSha256:refutation.repair.terminalRecordSha256}:{})});
  }
  static async observeIntegration(directory:string,id:string){const q=await QueueStore.connect(directory,true);try{q.db.exec('BEGIN');return q.integrationRecords(fn=>fn()).state(id);}finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}}
  private integrationSource(operation:string):IntegrationSource{
    const {op}=this.receiverOperation(operation),item=this.item(op.item),packet=this.packet(op.packet),e=this.packetEvidence(packet),summary=parse(packet,'summary'),composition=summary.composition;
    if(!composition)throw new Error('integration_original_composition_required');this.requireCompositionMode();this.basePacketFingerprint(packet);
    this.coordinationRecords(fn=>fn()).requireNormalIntegration(operation,composition.subject.members);
    const originals=new Map<string,Buffer>(),add=(ref:Row)=>{const b=this.blob(ref.sha256);if(ref.bytes!==undefined&&ref.bytes!==b.length)throw new Error('integration_original_length_changed');originals.set(ref.sha256,b);};
    for(const sha of [packet.manifest_hash,packet.report_hash,packet.context_hash])add({sha256:sha});add(e.report.plan);
    for(const input of e.report.inputs){add(input.manifest);const manifest=JSON.parse(this.blob(input.manifestHash).toString());for(const ref of manifest.artifacts)add(ref);}
    for(const stage of e.report.stages){if(stage.mergeOutput)add(stage.mergeOutput);for(const tool of stage.tools)for(const key of ['stdout','stderr','result','sandbox'])if(tool[key])add(tool[key]);}
    if(e.report.failureOutput){add(e.report.failureOutput.stdout);add(e.report.failureOutput.stderr);}
    const materialSources=(summary.eventSources??[]).map((ref:Row)=>{const value=storedEventMaterial(this.db,ref);const index=JSON.parse(this.blob(ref.projectionSha256).toString());originals.set(ref.projectionSha256,this.blob(ref.projectionSha256));for(const item of index.records)originals.set(item.sha256,this.blob(item.sha256));return value;});
    return {operation,item:op.item,packet:op.packet,fingerprint:packet.fingerprint,current:op.status==='complete'&&item.current_packet===op.packet&&!item.observation_conflict&&this.receiverCandidateCurrent(item),context:e.context,composition,report:e.report,manifestSha256:packet.manifest_hash,reportSha256:packet.report_hash,contextSha256:packet.context_hash,originals,...(materialSources.length?{materialSources}:{})};
  }
  deliveryAssessments(){return this.deliveryAssessmentRecords(fn=>this.transaction(fn));}
  deliveryWorkbench(){return this.deliveryWorkbenchRecords(fn=>this.transaction(fn));}
  private deliveryWorkbenchRecords(transaction:<T>(f:()=>T)=>T){return new DeliveryWorkbenchRecords(this.db,transaction,this.deliveryRecords(fn=>fn()),this.deliveryValidationRecords(fn=>fn()),this.deliveryAssessmentRecords(fn=>fn()),new AuthorityRecords(this.db,fn=>fn(),(id,source)=>this.authorityItem(id,source)),id=>this.authorityItem(id));}
  static async observeDeliveryWorkbench(directory:string,batch:string){const q=await this.connect(directory,true);try{q.db.exec('BEGIN');return q.deliveryWorkbenchRecords(fn=>fn()).forBatch(batch);}finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}}
  overallWorkbench(){return this.overallWorkbenchRecords(fn=>this.transaction(fn));}
  private overallWorkbenchRecords(transaction:<T>(f:()=>T)=>T){return new OverallWorkbenchRecords(this.db,transaction,this.directory,new AuthorityRecords(this.db,fn=>fn(),(id,source)=>this.authorityItem(id,source)),this.resourceRecords(fn=>fn()),(id,current)=>this.reviewSource(id,current));}
  static observeWorkbenchOverall(directory:string,item:string,templateSha256:string):Promise<ReturnType<OverallWorkbenchRecords['selected']>>;
  static observeWorkbenchOverall(directory:string,item:string,templateSha256:string,id:string):Promise<ReturnType<OverallWorkbenchRecords['files']>>;
  static async observeWorkbenchOverall(directory:string,item:string,templateSha256:string,id?:string){const q=await this.connect(directory,true);try{q.db.exec('BEGIN');q.item(item);const r=q.overallWorkbenchRecords(fn=>fn());return id?r.files(item,id,templateSha256):r.selected(item,templateSha256);}finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}}
  private deliveryAssessmentRecords(transaction:<T>(fn:()=>T)=>T):DeliveryAssessmentRecords{return new DeliveryAssessmentRecords(this.db,transaction,this.directory,this.deliveryRecords(fn=>fn()),this.deliveryValidationRecords(fn=>fn()),()=>this.messageRecords(fn=>fn()),(run,p)=>{if(!p.resourceBudget)return !this.db.prepare("SELECT 1 FROM meta WHERE key LIKE 'resource-ledger:%'").get();try{const b=this.messageResourceRecords(fn=>fn()).state(run),r=this.resourceRecords(fn=>fn());return b.phase==='returned'&&b.resourceRequests.length===p.resourceBudget.length&&b.resourceRequests.every((id:string)=>r.settledOutcome(id));}catch{return false;}});}
  private collectedSourceProfile(binding:import('./event-store.js').CollectedSourceBinding):import('./event-contract.js').EventProfile{
    if(!exactKeys(binding,['originPlan','entry','collectionKey']))throw new Error('collected_source_original_entry_required');const records=this.coordinationRecords(fn=>fn()),entry=records.normalEntry(binding.originPlan,binding.entry),collection=records.normalEntryHistory(binding.originPlan,binding.entry,binding.collectionKey);
    if(entry&&collection?.reference.kind==='member-snapshot'){const p=JSON.parse(collection.request.toString()),catalog=JSON.parse(this.blob(entry.catalogSha256).toString()),reader=catalog.integration.sourceReader,base=this.repairedMemberSource(binding.originPlan,binding.entry,p.task,false,p.repair.operation),root=join(this.directory,'conditional-entry-'+hash(canonical([binding.entry,records.reference(binding.originPlan).plan.name])).slice(0,48));if(p.kind!=='tongxu-conditional-member-collection'||canonical(p.repair)!==canonical(base.repair)||canonical(p.candidate)!==canonical(base.candidate)||p.objects!==base.objects||p.snapshot!==join(root,'member-source-'+hash(canonical(base.repair)).slice(0,48)))throw new Error('collected_source_exact_member_required');return {schemaVersion:1,kind:'tongxu-bounded-event-source',repository:p.candidate.repository,repositoryId:reader.repositoryId,ghExecutable:reader.ghExecutable,ghSha256:reader.ghSha256,executionKind:reader.executionKind==='fixture'?'fixture':'github',prs:[p.candidate.pr],pollIntervalMs:60000,maxSubjectsPerTick:1};}
    if(!entry||collection?.reference.kind!=='snapshot')throw new Error('collected_source_original_entry_required');const p=JSON.parse(collection.request.toString()),catalog=JSON.parse(this.blob(entry.catalogSha256).toString()),reader=catalog.integration.sourceReader,material=this.integrationRecords(fn=>fn()).candidateMaterial(p.integration),state=this.integrationRecords(fn=>fn()).state(p.integration),c=p.candidate;
    if(p.kind!=='tongxu-conditional-candidate-collection'||p.integrationRequestSha256!==material.requestSha256||!material.current||material.candidate.repository!==catalog.repository||material.candidate.target!==catalog.target||p.objects!==join(state.directory,'candidate.git')||['H','B','T','repository'].some(k=>c[k]!==material.candidate[k])||c.targetRef!==material.candidate.target||p.snapshot!==join(this.directory,'conditional-entry-'+hash(canonical([binding.entry,records.reference(binding.originPlan).plan.name])).slice(0,48),'collection-'+hash(canonical([state.id,c.pr]))))throw new Error('collected_source_exact_private_candidate_required');
    return {schemaVersion:1,kind:'tongxu-bounded-event-source',repository:c.repository,repositoryId:reader.repositoryId,ghExecutable:reader.ghExecutable,ghSha256:reader.ghSha256,executionKind:reader.executionKind==='fixture'?'fixture':'github',prs:[c.pr],pollIntervalMs:60000,maxSubjectsPerTick:1};
  }
  private eventRecords(transaction:<T>(fn:()=>T)=>T){const a=new AuthorityRecords(this.db,fn=>fn(),(id,source)=>this.authorityItem(id,source));return new EventRecords(this.db,transaction,this.directory,(id,observations)=>a.refreshReservedAction(id,observations),binding=>this.collectedSourceProfile(binding));}
  events(): EventRecords {return this.eventRecords(fn=>this.transaction(fn));}
  private rebindUnchangedSource(item:string){if(this.eventSourceStates(this.item(item)).some(s=>s.registered))this.eventRecords(fn=>fn()).reconcilePackets([item]);}
  sessions(): SessionRecords { return new SessionRecords(this.db,fn=>this.transaction(fn),this.directory,id=>this.authorityItem(id)); }
  messages():MessageRecords{return this.messageRecords(fn=>this.transaction(fn));}
  private messageResourceResult(run:string):boolean{try{const b=this.messageResourceRecords(fn=>fn()).state(run),r=this.resourceRecords(fn=>fn());return ['returned','partial_returned','interrupted_returned'].includes(b.phase)&&b.resourceRequests.length>0&&b.resourceRequests.every((id:string)=>r.settledOutcome(id));}catch{return false;}}
  private messageRecords(transaction:<T>(fn:()=>T)=>T): MessageRecords { const a=new AuthorityRecords(this.db,fn=>fn(),(id,source)=>this.authorityItem(id,source)),c=this.coordinationRecords(fn=>fn());return new MessageRecords(this.db,transaction,this.directory,id=>this.authorityItem(id),(id,observations)=>a.refreshReservedAction(id,observations),(run,message,participant,effect)=>{c.messageGate(run,message,participant);this.taskInboxRecords(fn=>fn()).gate(run);this.deliveryAssessmentRecords(fn=>fn()).gate(run,effect);},(run,action)=>this.messageResourceRecords(fn=>fn()).requireHeld(run,action),run=>this.messageResourceResult(run)); }
  messageResources(){return this.messageResourceRecords(fn=>this.transaction(fn));}
  private messageResourceRecords(transaction:<T>(f:()=>T)=>T){const a=new AuthorityRecords(this.db,fn=>fn(),(id,source)=>this.authorityItem(id,source)),m=new MessageRecords(this.db,fn=>fn(),this.directory,id=>this.authorityItem(id),(id,observations)=>a.refreshReservedAction(id,observations),(run,message,participant)=>{this.coordinationRecords(fn=>fn()).messageGate(run,message,participant);this.taskInboxRecords(fn=>fn()).gate(run);this.deliveryAssessmentRecords(fn=>fn()).gate(run);},undefined,run=>this.messageResourceResult(run));return new MessageResourceRecords(this.db,transaction,run=>m.status(run),(id,observations)=>a.refreshReservedAction(id,observations),()=>this.resourceRecords(fn=>fn()),run=>m.continuation(run),run=>m.continuationSource(run),run=>m.partialExecutionProof(run),(run,observations)=>{m.admission(run,observations);},(run,operation)=>{const row=this.db.prepare('SELECT result FROM operations WHERE id=?').get(operation) as Row;if(JSON.parse(row.result??'null')?.implementation){const target=this.taskInboxRecords(fn=>fn()).ownerContactResourceTarget(run,operation);this.issueImplementationRecords(fn=>fn()).admitOwnerContactResources(target,run);}});}
  coordination(): CoordinationRecords {return this.coordinationRecords(fn=>this.transaction(fn));}
  static async observeConditionalEntry(directory:string,name:string,entryId:string){const q=await this.connect(directory,true);try{
    q.db.exec('BEGIN');const c=q.coordinationRecords(fn=>fn()),current=c.current(name);
    return {current,entry:current?c.normalEntry(current.id,entryId):null,earlyAdvice:current?c.earlyAdvice(current.id):null,newModelInputs:0};
  }finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}}
  static async observeConditionalEntryCatalog(directory:string,entryId:string,catalogSha256:string,includeCurrent=true){const q=await this.connect(directory,true);try{
    q.db.exec('BEGIN');const c=q.coordinationRecords(fn=>fn()),identity=c.normalEntryIdentity(entryId,catalogSha256),reference=identity?c.currentReference(identity.name):null;let current:ReturnType<typeof c.current>=null,currentProblem:string|null=null;
    if(includeCurrent&&reference)try{current=c.status(reference.id);}catch(e){currentProblem=e instanceof Error&&/^[a-z0-9_:.-]+$/.test(e.message)?e.message:'current_coordination_unavailable';}
    const children:Row[]=[],seen=new Set<string>();
    if(includeCurrent)for(const history of identity?.history??[])for(const step of history.entry?.steps??[]){
      const ref=step.reference,key=canonical([ref.kind,ref.id,ref.operation]);
      if(!['integration','validation','receiver','repair'].includes(ref.kind)||seen.has(key))continue;
      seen.add(key);
      try{children.push({...q.conditionalChildState(ref),kind:ref.kind,id:ref.id,operation:ref.operation??null,originPlan:history.originPlan,available:true});}
      catch(e){children.push({kind:ref.kind,id:ref.id,operation:ref.operation??null,originPlan:history.originPlan,available:false,problem:e instanceof Error&&/^[a-z0-9_:.-]+$/.test(e.message)?e.message:'original_child_state_unavailable'});}
    }
    return {identity,current,currentProblem,children,currentReference:reference?{id:reference.id,name:reference.plan.name,revision:reference.plan.revision}:null,entry:reference?c.normalEntry(reference.id,entryId):null,earlyAdvice:reference?c.earlyAdvice(reference.id):null,newModelInputs:0};
  }finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}}
  private conditionalChildState(ref:Row):Row{
    if(ref.kind==='integration'){
      const state=this.integrationRecords(fn=>fn()).state(ref.id);
      return {phase:state.phase,sourceCurrent:state.currentSource,candidate:state.result?.candidate??null};
    }
    if(ref.kind==='validation'){
      const state=this.candidateValidationRecords(fn=>fn()).state(ref.id);
      return {phase:state.phase,captureValidationCurrent:state.captureValidationCurrent,resourcesSettled:state.resourcesSettled};
    }
    if(ref.kind==='receiver'){
      const {op,receiver,result}=this.receiverOperation(ref.operation);
      const current=this.currentReceiverResult(op,result)?.receiver;
      return {phase:receiver?.phase??'not_started',verdict:receiver?.judgment?.verdict??null,current:current?.currentMaterialMatches??null,controllerReturned:receiver?.controllerReturned??false};
    }
    const records=new ReviewRecords(this.db,fn=>fn(),(id,current)=>this.reviewSource(id,current),()=>{throw new Error('readonly_view_cannot_authorize');});
    const original=records.state(ref.operation??ref.id),repair=original.repair,plan=JSON.parse(original.plan.toString());let sourceCurrent=true;
    try{if(plan.memberReturn)this.memberRepairSource(ref.operation??ref.id,plan.memberReturn,true);else this.reviewSource(ref.operation??ref.id,true);}catch{sourceCurrent=false;}
    const resources=(repair.resourceRequests??[]).map((id:string)=>{
      const records=this.resourceRecords(fn=>fn());
      return {id,state:records.status(id).state,settled:records.settledOutcome(id)};
    });
    return {phase:repair.phase,controllerReturned:repair.controllerReturned??false,resultStatus:repair.result?.status??null,candidate:repair.result?.sourceCandidate??null,afterH:repair.result?.after?.H??null,sourceCurrent,historicalResultOnly:!sourceCurrent,resources};
  }
  private coordinationRecords(transaction:<T>(f:()=>T)=>T):CoordinationRecords {
    const messages=new MessageRecords(this.db,fn=>fn(),this.directory,id=>this.authorityItem(id),()=>{throw new Error('coordination_read_cannot_authorize_messages');});
    return new CoordinationRecords(this.db,transaction,id=>this.authorityItem(id),run=>{const state=messages.status(run);let resourcesSettled=!state.plan.resourceBudget;if(!resourcesSettled)try{resourcesSettled=this.messageResourceRecords(fn=>fn()).settled(run);}catch{}return {state:{...state,resourcesSettled},materials:messages.frozen(run).materials,submitted:participant=>messages.submitted(run,participant)};},this.directory,(operation,current)=>this.coordinatedReceiverSource(operation,current),(operation,current)=>this.coordinatedPublicationSource(operation,current),(operation,current,published)=>this.coordinatedIntegrationSource(operation,current,published));
  }
  private coordinatedReceiverSource(operation:string,current:boolean){
    const source=this.reviewSource(operation,current),{op}=this.receiverOperation(operation),packet=this.packet(op.packet),e=this.packetEvidence(packet),r=source.receiver,plan=JSON.parse(this.blob(r.planSha256).toString());
    if(r.controllerReturned!==true)throw new Error('coordination_receiver_controller_unresolved');
    const resources=this.resourceRecords(fn=>fn());for(const id of plan.governance?.resourceRequests??[])if(!resources.settledOutcome(id))throw new Error('coordination_receiver_resources_unsettled');
    const input=JSON.parse(this.blob(r.inputSha256).toString());
    return {kind:'original-receiver-result',operation,item:op.item,packet:op.packet,fingerprint:packet.fingerprint,candidate:source.candidate,context:source.context,
      judgment:source.receiver.judgment,inputSha256:r.inputSha256,systemSha256:r.systemSha256,promptAssemblySha256:r.promptAssemblySha256??null,
      selectedSources:input.data?.sources??[],verification:{manifestSha256:packet.manifest_hash,reportSha256:packet.report_hash,executionComplete:e.report.executionComplete,comparisonComplete:e.report.comparisonComplete,observedSampleFailures:e.report.observedSampleFailures},technicalAcceptanceOnly:true};
  }
  /** Integration receipts keep their joint subject. Physical source checks
   * do not recurse through a downstream coordination phase that consumes it. */
  private coordinatedIntegrationSource(operation:string,current:boolean,published:boolean){
    const artifact:Row=published?this.coordinatedPublicationSource(operation,false):this.coordinatedReceiverSource(operation,false),{op,receiver:r}=this.receiverOperation(operation);if(!r)throw new Error('coordination_integration_original_reception_required');
    const packet=this.packet(op.packet),input=JSON.parse(this.blob(r.inputSha256).toString()),integration=input.data?.evidence?.integration;
    if(!integration||r.judgment?.consumedIntegration!==integration.sha256||r.integrationSha256!==integration.sha256)throw new Error('coordination_integration_original_reception_required');
    const original=this.integrationRecords(fn=>fn()).candidateResult(integration.id),e=this.packetEvidence(packet),ref=parse(packet,'summary').integration;
    if(!ref||ref.sha256!==integration.sha256||!this.blob(ref.sha256).equals(Buffer.from(canonical(integration.association)))||integration.requestSha256!==original.requestSha256||canonical(integration.source)!==canonical(original.source)||canonical(integration.candidate)!==canonical(original.candidate)||e.report.inputs.length!==1||e.report.inputs[0].manifestHash!==packet.manifest_hash||['H','B','repository'].some(k=>e.manifest.candidate[k]!==original.candidate[k])||e.manifest.candidate.targetRef!==original.candidate.target||e.report.stages.at(-1)?.tree!==original.candidate.T||r.judgment.verdict!=='ACCEPT_WITHIN_SCOPE')throw new Error('coordination_integration_own_evidence_required');
    const contexts=input.data.material.flatMap((m:Row)=>{try{const value=JSON.parse(m.text);return value.kind==='tongxu-normal-entry-reception-context'?[value]:[];}catch{return [];}});if(contexts.length>1)throw new Error('coordination_integration_context_ambiguous');
    let normal:Row|null=null;if(contexts.length){const context=contexts[0],records=this.coordinationRecords(fn=>fn()),entry=records.normalEntry(context.coordination,context.entryId),saved=entry?.steps.find((s:Row)=>s.reference.kind==='receiver'&&s.reference.operation===operation&&s.requestSha256===r.planSha256),catalog=entry&&JSON.parse(this.blob(entry.catalogSha256).toString());if(!saved||context.relation.planId!==context.coordination||canonical(records.originalBindings(context.coordination))!==canonical(context.relation.bindings))throw new Error('coordination_integration_original_normal_context_required');normal={entryId:context.entryId,planId:context.coordination,members:catalog.integration.members,gateStage:catalog.integration.gateStage,bindings:context.relation.bindings};}
    if(current){
      const selected=this.integrationRecords(fn=>fn()).candidateMaterial(original.id,integration.currentMaterial?.sha256??null);
      const currentSource=selected.currentMaterial?.source??original.source;
      if(!selected.current)throw new Error('coordination_integration_candidate_or_material_changed');
      if(integration.association.receptionContext)this.coordinationRecords(fn=>fn()).requireNormalReceptionContext(integration.association.receptionContext);
      const item=this.item(op.item),source=this.item(currentSource.item),sourcePacket=this.packet(currentSource.packet),returns=this.integrationMemberRecords(fn=>fn()).contextFor(original.source.composition.subject.members,original.source.context,operation),repairs=this.memberRecompositionRecords(fn=>fn()).forSubject(original.source.composition.sha256),empty=hash(canonical([]));
      if(item.current_packet!==op.packet||item.observation_conflict||!this.receiverCandidateCurrent(item,true)||!this.memberReceptionCurrent(item.id)||!this.pairedApplicability(op,r)||!this.effectiveSummary(item,packet).evidenceComplete||this.prerequisites(item).length||source.current_packet!==sourcePacket.id||sourcePacket.fingerprint!==currentSource.fingerprint||source.observation_conflict||!this.receiverCandidateCurrent(source,true)||(r.memberReturnEvidenceSha256??empty)!==hash(canonical(returns))||(r.memberRepairEvidenceSha256??empty)!==hash(canonical(repairs)))throw new Error('coordination_integration_candidate_or_material_changed');
      const remote=this.db.prepare("SELECT data FROM events WHERE kind='integration_remote_observation' AND object=? AND json_extract(data,'$.integration')=? ORDER BY id DESC LIMIT 1").get(op.item,original.id) as Row|undefined;if(remote&&JSON.parse(remote.data).matched!==true)throw new Error('integration_remote_observation_unresolved');
      if(published){const history=this.publicationHistory(operation);for(const stage of ['comment','status'])if(history.stages[stage].lastState!=='verified'||canonical(history.stages[stage].verified?.remote)!==canonical(artifact.publication[stage]))throw new Error('coordination_verified_publication_required');}
    }
    return {...artifact,integration:{id:original.id,requestSha256:original.requestSha256,sourceOperation:original.source.operation,sourcePacket:original.source.packet,sourceFingerprint:original.source.fingerprint,subjectSha256:original.source.composition.sha256,subject:original.source.composition.subject,privateCandidate:original.candidate,normal},individualReceptionInferred:false};
  }
  private coordinatedPublicationSource(operation:string,current:boolean){
    const receiver=this.coordinatedReceiverSource(operation,current),{receiver:r}=this.receiverOperation(operation),p=this.publicationHistory(operation),d=p.document;
    if(!r||!p.prepared||!d||p.pendingDispatches.length||p.prepared.bindingHash!==r.bindingHash||d.operation!==operation||d.inputSha256!==r.inputSha256||d.bindingHash!==r.bindingHash||d.judgment!=='ACCEPT_WITHIN_SCOPE'||r.judgment.verdict!==d.judgment||['repository','pr','H','B','targetRef'].some(k=>d.candidate[k]!==receiver.candidate[k]))throw new Error('coordination_verified_publication_required');
    this.publicationOriginalProcessesEnded(operation);
    const start=p.events.findLastIndex((e:Row)=>e.kind==='prepared'),first:Row={};let end=start;
    for(const stage of ['comment','status']){const latest=p.stages[stage],index=p.events.findIndex((e:Row,i:number)=>i>start&&e.stage===stage&&e.kind==='verified');if(!latest.intent||!latest.started||index<0||current&&latest.lastState!=='verified')throw new Error('coordination_verified_publication_required');first[stage]=p.events[index];end=Math.max(end,index);if(current&&canonical(first[stage].remote)!==canonical(latest.verified?.remote))throw new Error('coordination_original_publication_readback_changed');}
    const records=this.resourceRecords(fn=>fn());for(const id of p.plan.governance?.resourceRequests??[])if(!records.settledOutcome(id))throw new Error('coordination_publication_resources_unsettled');
    const originals=new Map<string,Buffer>();for(const sha of [p.prepared.planSha256,p.prepared.documentSha256])originals.set(sha,this.blob(sha));
    for(const event of p.events.slice(start,end+1))for(const ref of Object.values(event.blobs??{}) as Row[]){const bytes=this.blob(ref.sha256);if(bytes.length!==ref.bytes)throw new Error('coordination_publication_original_length_changed');originals.set(ref.sha256,bytes);}
    return {...receiver,kind:'original-publication-readback',publication:{id:d.publicationId,planSha256:p.prepared.planSha256,documentSha256:p.prepared.documentSha256,comment:first.comment.remote,status:first.status.remote,readbackComplete:true,source:'original_verified_readback',historicalObservationOnly:true,liveRemoteRechecked:false,technicalJudgmentPublished:true,targetUpdated:false,ownerOutcomeAccepted:false},originals:[...originals].sort(([a],[b])=>a.localeCompare(b)).map(([sha256,bytes])=>({sha256,bytes:bytes.length,encoding:'base64',text:bytes.toString('base64')}))};
  }
  resources(): ResourceRecords {
    // Persist the old-consumer guard before any result validation can fail.
    // Read-only projections use resourceRecords directly and do not mutate.
    this.transaction(()=>{if(this.db.prepare('SELECT 1 FROM meta WHERE key=?').get(publicationConsumerKey))installPublicationResultGuard(this.db);if(this.db.prepare('SELECT 1 FROM meta WHERE key=?').get(overallConsumerKey))installOverallResultGuard(this.db);});
    return this.resourceRecords(fn=>this.transaction(fn));
  }
  private resourceRecords(transaction:<T>(f:()=>T)=>T):ResourceRecords {
    const a=new AuthorityRecords(this.db,fn=>fn(),(id,source)=>this.authorityItem(id,source));
    return new ResourceRecords(this.db,transaction,(id,observations)=>observations===null?a.reservedAction(id):a.refreshReservedAction(id,observations),(operation,action,claimedAt)=>this.resourceExecution(operation,action,claimedAt),(action,request,dispatch)=>{
      const formal=this.formalResource(action,request);
      if(!formal&&action.request.action==='coordinate')this.deliveryAssessmentRecords(fn=>fn()).gate(action.request.payloadSha256);
      if(dispatch){
        const implementation=!formal&&this.issueImplementationResource(action,request);
        if(action.request.action==='implement'&&!implementation&&!formal)this.memberRepairResourceGate(action,request);
        const receiver=formal&&action.request.action==='receive'?formal:action.request.action==='receive'&&this.db.prepare("SELECT 1 FROM meta WHERE key='owner_governed_receiver_v1'").get()?this.receiverResourceClaimGate(action,request):null;
        if(action.request.action==='merge')this.managedMergeResourceGate(action,request);
        const candidateTest=!formal&&!implementation&&action.request.action==='test'&&action.request.payloadSha256&&this.candidateValidationRecords(fn=>fn()).handles(action)?this.candidateValidationRecords(fn=>fn()).resourceClaimGate(action,request):null;
        const test=!candidateTest&&!formal&&!implementation&&action.request.action==='test'&&action.request.payloadSha256?this.recompositionTestRecords(fn=>fn()).resourceClaimGate(action,request):null;
        const publication=!formal&&action.request.action==='publish'?this.publicationResourceClaimGate(action,request):null;
        if(formal&&action.request.action==='test'&&action.request.payloadSha256)installRecompositionTestGuards(this.db);
        if(queueFormatVersion(this.db)>=20||formal||receiver||test||candidateTest||publication){queueFeatureVersion(this.db);this.event('member_resource_claim_admitted','resource:'+resourceRequestHash(request),{operation:request.operation,requestSha256:resourceRequestHash(request),...(formal?{formalStageKey:formal.key,formalStageSha256:formal.planSha256,formalAuthorityIntent:formal.authorityIntent}:receiver?{receiverPlanSha256:receiver.planSha256,receiverAuthorityIntent:receiver.authorityIntent}:{}),...(test?{recompositionTestId:test.id,recompositionTestPlanSha256:test.planSha256}:{}),...(candidateTest?{candidateValidationId:candidateTest.id,candidateValidationRequestSha256:candidateTest.requestSha256}:{}),...(publication?{publicationBindingSha256:publication.bindingSha256}:{})});}
      }
    },(request,record,dispatch)=>{
      const action=a.reservedAction(request.authorityIntent);
      if(record.source==='verified_integration_candidate_test'||record.source==='verified_member_candidate_test'){const original=this.candidateValidationRecords(fn=>fn()).outcome(request.operation,action,'1970-01-01T00:00:00Z');if(original.source!==record.source||original.state!==record.outcome.state||hash(original.proof)!==record.outcome.evidenceSha256)throw new Error('candidate_validation_resource_outcome_changed');return;}
      if(record.source==='verified_composition_review_capture'){
        const state=this.compositionReviewResource(action,request.operation);
        if(!state)throw new Error('formal_composition_review_resource_binding_required');
        const original=this.compositionReviewResourceOutcome(state,'1970-01-01T00:00:00Z',dispatch);
        if(original.state!==record.outcome.state||hash(original.proof)!==record.outcome.evidenceSha256)
          throw new Error('formal_composition_review_resource_outcome_changed');
        return;
      }
      if(record.source==='verified_formal_review_capture'){
        const formal=this.formalReviewRecords(fn=>fn()),original=formal.outcome(request.operation,action,dispatch);
        if(dispatch&&formal.state(request.operation).candidateCancelling&&
           !this.resourceRecords(fn=>fn()).currentHeldForCancellation(resourceRequestHash(request),request.operation,request.authorityIntent))
          throw new Error('formal_original_resource_outcome_unknown');
        if(original.state!==record.outcome.state||hash(original.proof)!==record.outcome.evidenceSha256)throw new Error('formal_resource_original_outcome_changed');if(dispatch&&action.request.action==='publish')this.event('publication_resource_result_admitted','resource:'+resourceRequestHash(request),{originalOperation:request.operation,outcomeSha256:record.outcomeSha256,formalSource:true});return;}
      if(record.source==='verified_overall_review_capture'){
        const original=this.overallForAction(request.operation,action.request.payloadSha256,action.requestId);if(!original)throw new Error('overall_original_action_binding_required');const proof=this.overallResourceOutcome(original,action,'1970-01-01T00:00:00Z');
        if(proof.state!==record.outcome.state||hash(proof.proof)!==record.outcome.evidenceSha256)throw new Error('overall_resource_original_outcome_changed');
        if(dispatch)this.event('overall_resource_result_admitted','resource:'+resourceRequestHash(request),{originalOperation:request.operation,outcomeSha256:record.outcomeSha256});return;
      }
      if(action.request.action!=='publish')return;
      this.publicationOriginalProcessesEnded(request.operation);
      if(dispatch)this.event('publication_resource_result_admitted','resource:'+resourceRequestHash(request),{originalOperation:request.operation,outcomeSha256:record.outcomeSha256});
    },(action,request)=>Boolean(this.compositionReviewResource(action,request.operation)?.record.resources
      .some(ref=>resourceRequestHash(ref)===resourceRequestHash(request))));
  }
  private receiverResourceClaimGate(action:Row,request:ResourceRequest){
    const row=this.db.prepare("SELECT data FROM events WHERE kind='authority_receiver_bound' AND object=?").get(request.operation) as Row|undefined;if(!row)throw new Error('receiver_resource_binding_required');
    const b=JSON.parse(row.data),{op,receiver}=this.receiverOperation(request.operation),p=JSON.parse(this.blob(b.planSha256).toString());
    if(receiver||op.status!=='complete'||b.packet!==op.packet||b.authorityIntent!==action.requestId||b.actionSha256!==action.requestSha256||!b.resourceRequests.includes(resourceRequestHash(request))||canonical(p.governance?.resourceRequests)!==canonical(b.resourceRequests))throw new Error('receiver_resource_binding_changed');this.receiverGate(op,p.executionKind);return b;
  }
  private compositionReviewResource(action:Row,operation:string){
    if(action.request.formalWorkSha256===undefined||action.request.action!=='receive'||!action.binding)return null;
    const state=this.compositionReviewState(action.request.item,action.binding.packet),record=state?.record;
    if(!record||record.intent!==action.requestId||record.operation!==operation||record.workSha256!==action.request.formalWorkSha256)return null;
    return state;
  }
  private compositionReviewResourceOutcome(state:CompositionReviewState,claimedAt:string,assertOriginals=false):ResourceOutcome{
    const {record,result,unstarted,partial}=state,first=this.db.prepare("SELECT observed_at FROM events WHERE object=? AND kind='composition_review_dispatched' ORDER BY id LIMIT 1").get(record.operation) as Row|undefined;
    if(state.stopped&&unstarted&&!first&&!result&&Date.parse(unstarted.at)>=Date.parse(claimedAt))
      return {state:'cancelled',source:'verified_composition_review_capture',executionKind:record.executionKind==='fixture'?'fixture':'external',
        proof:Buffer.from(canonical({operation:record.operation,workSha256:record.workSha256,intent:record.intent,unstarted}))};
    if((!result&&!partial)||!first||Date.parse(first.observed_at)<Date.parse(claimedAt))throw new Error('original_resource_execution_still_unknown');
    if(partial){
      if(assertOriginals)this.assertCompositionPartial(record,partial);
      return {state:'failed',source:'verified_composition_review_capture',executionKind:record.executionKind==='fixture'?'fixture':'external',
        proof:Buffer.from(canonical({operation:record.operation,workSha256:record.workSha256,intent:record.intent,partial}))};
    }
    return {state:'completed',source:'verified_composition_review_capture',executionKind:record.executionKind==='fixture'?'fixture':'external',
      proof:Buffer.from(canonical({operation:record.operation,workSha256:record.workSha256,intent:record.intent,result}))};
  }
  private formalResource(action:Row,request:ResourceRequest){
    if(action.request.formalWorkSha256===undefined)return null;
    const state=this.compositionReviewResource(action,request.operation);
    if(state){
      const {record}=state;
      if(state.stopped||state.result||state.partial||state.unstarted||
         !record.resources.some(ref=>resourceRequestHash(ref)===resourceRequestHash(request)))
        throw new Error('formal_composition_review_resource_binding_required');
      const basis=this.compositionReviewBasis(record.plan.item,record.plan.packet,record.executionKind);
      if(compositionReviewSourcesSha(basis)!==record.sourceSha256)throw new Error('formal_composition_review_candidate_changed');
      return {key:'ordered-composition-review',planSha256:hash(canonical(record.plan)),authorityIntent:record.intent};
    }
    const op=this.db.prepare('SELECT result FROM operations WHERE id=?').get(request.operation) as Row|undefined;
    if(!op||!JSON.parse(op.result??'null')?.formalReview)throw new Error('formal_specific_consumer_required');
    return this.formalReviewRecords(fn=>fn()).resourceGate(action,request);
  }
  private issueImplementationResource(action:Row,request:ResourceRequest){
    const op=this.db.prepare('SELECT result FROM operations WHERE id=?').get(request.operation) as Row|undefined;
    if(!['implement','test'].includes(action.request.action)||!op||!JSON.parse(op.result??'null')?.implementation)return null;
    return this.issueImplementationRecords(fn=>fn()).resourceGate(action,request);
  }
  private memberRepairResourceGate(action:Row,request:ResourceRequest){
    const row=this.db.prepare("SELECT data FROM events WHERE kind='member_repair_resource_bound' AND object=? ORDER BY id DESC LIMIT 1").get(request.operation) as Row|undefined;
    if(!row){if(this.integrationMemberRecords(fn=>fn()).hasPendingForItem(action.request.item))throw new Error('member_repair_resource_binding_required');return;}
    const binding=JSON.parse(row.data),op=this.db.prepare('SELECT * FROM operations WHERE id=?').get(request.operation) as Row|undefined;
    if(!op||binding.packet!==op.packet||binding.authorityIntent!==action.requestId||!binding.resourceRequests.includes(resourceRequestHash(request)))throw new Error('member_repair_resource_binding_changed');
    const plan=JSON.parse(this.blob(binding.planSha256).toString());this.blob(binding.requestSha256);this.blob(binding.configSha256);if(canonical(plan.memberReturn)!==canonical(binding.memberReturn)||plan.operation!==request.operation)throw new Error('member_repair_resource_binding_changed');
    this.memberRepairSource(request.operation,binding.memberReturn,true);
  }
  merges(): MergeRecords {
    const a=new AuthorityRecords(this.db,fn=>fn(),(id,source)=>this.authorityItem(id,source));
    const authority=(id:string,observations:import('./authority-source.js').OwnerObservation[]|null)=>observations===null?a.reservedAction(id):a.refreshReservedAction(id,observations);
    const resources=()=>this.resourceRecords(fn=>fn());
    return new MergeRecords(this.db,fn=>this.transaction(fn),authority,(operation,current)=>{
      const r=this.reviewSource(operation,current),op=this.db.prepare('SELECT * FROM operations WHERE id=?').get(operation) as Row;
      const summary=this.effectiveSummary(this.item(op.item),this.packet(op.packet));
      const formal=current?this.formalDeliveryReview(op.item,op.packet,r.receiver.executionKind):null;
      if(formal){
        const original=r.receiver.authorityIntent&&a.reservedAction(r.receiver.authorityIntent);
        const received=r.receiver.formalReview;
        if(original?.adoption!==formal.reference.adoption||original?.binding?.packet!==op.packet||
           received?.integrationReviewSha256!==formal.reference.integrationReviewSha256||
           (received?received.materialSha256!==formal.reference.materialSha256||
             received.requirementsSha256!==formal.reference.requirementsSha256||
             received.sourceSha256!==undefined&&received.sourceSha256!==formal.reference.sourceSha256:
             formal.request.projectWork||formal.request.projectCombination))
          throw new Error('formal_delivery_reception_scope_changed');
      }
      if(current)this.integrationAdmission(op,'merging');
      return {...r,formal,tree:summary.tree,evidenceComplete:summary.evidenceComplete};
    },resources,(item,packetId)=>{
      const packet=this.packet(packetId);
      if(packet.item!==item)throw new Error('managed_merge_original_binding_changed');
      return this.packetEvidence(packet).report;
    },(delivery,effect)=>this.withFormalDeliveryEffect(delivery,effect),(value,effect)=>
      this.withFormalCompositionEffect([value.store],(locked,assertFiles)=>{
        value.assertCurrent(locked.get(value.store)!);
        assertFiles();
        return effect();
      }));
  }
  private managedMergeResourceGate(action:Row,request:ResourceRequest){
    if(!action.binding||!this.formalDeliveryReview(action.request.item,action.binding.packet,
      action.executionKind==='fixture'?'fixture':'native_capture'))return;
    const {op,result}=this.receiverOperation(request.operation),merge=result?.merge;
    const claim=this.db.prepare('SELECT * FROM claims WHERE target=?').get(op.target) as Row|undefined;
    if(op.status!=='merging'||op.item!==action.request.item||op.packet!==action.binding.packet||
       merge?.phase!=='resources_pending'||merge.authorityIntent!==request.authorityIntent||
       !merge.resourceRequests.includes(resourceRequestHash(request))||!claim||claim.operation!==op.id||claim.generation!==op.generation)
      throw new Error('managed_merge_unique_target_owner_required');
  }
  private resourceExecution(operation:string,action:Row,claimedAt:string):ResourceOutcome {
    const op=this.db.prepare('SELECT * FROM operations WHERE id=?').get(operation) as Row,result=parse(op,'result');
    const group=this.compositionReviewResource(action,operation);
    if(group)return this.compositionReviewResourceOutcome(group,claimedAt,true);
    if(action.request.formalWorkSha256!==undefined)return this.formalReviewRecords(fn=>fn()).outcome(operation,action,true);
    if(!op||op.status!=='complete'||!controlledSourceOperationMatches(action,op)&&(op.item!==action.request.item||op.packet!==action.binding?.packet))throw new Error('original_resource_execution_still_unknown');
    if(result?.implementation&&['implement','test'].includes(action.request.action))return this.issueImplementationRecords(fn=>fn()).outcome(operation,action);
    const kind=action.request.action,stage=kind==='receive'?result?.receiver:kind==='implement'?result?.repair:kind==='merge'?result?.merge:null;
    if(kind==='coordinate'){
      const overall=this.overallForAction(operation,action.request.payloadSha256,action.requestId);
      if(overall)return this.overallResourceOutcome(overall,action,claimedAt);
      return this.messageResourceRecords(fn=>fn()).outcome(operation,action,claimedAt);
    }
    if(kind==='publish')return this.publicationResourceOutcome(operation,action,claimedAt);
    if(kind==='test'&&action.request.payloadSha256)return this.candidateValidationRecords(fn=>fn()).handles(action)?this.candidateValidationRecords(fn=>fn()).outcome(operation,action,claimedAt):this.recompositionTestRecords(fn=>fn()).outcome(operation,action,claimedAt);
    if(kind==='merge'){
      const original=this.mergesResourceOutcome(operation,action,claimedAt);
      return original;
    }
    if(!stage||stage.authorityIntent!==action.requestId||stage.controllerReturned!==true||!Number.isFinite(Date.parse(stage.registeredAt))||Date.parse(stage.registeredAt)<Date.parse(claimedAt))throw new Error('resource_execution_consumer_binding_required');
    let state:ResourceOutcome['state'],executionKind:'fixture'|'external',proof:Row;
    if(kind==='receive'){
      if(stage.phase!=='returned'&&!stage.invalidResult)throw new Error('original_resource_execution_still_unknown');
      const originals=Object.fromEntries(Object.entries(stage.blobs??{}).map(([name,ref]:[string,any])=>[name,{sha256:hash(this.blob(ref.sha256)),bytes:ref.bytes}]));
      const native=registeredNativeReceiver(stage,sha=>this.blob(sha));
      if((!native&&!originals['completed.json'])||!originals['exit.json']||!originals['stdout.ndjson']||!originals['capture-status.json'])throw new Error('resource_execution_capture_missing');
      if(!['fixture','native_capture'].includes(stage.executionKind))throw new Error('resource_execution_kind_unknown');state=stage.invalidResult?'failed':'completed';executionKind=stage.executionKind==='fixture'?'fixture':'external';
      proof={operation,authorityIntent:action.requestId,source:'verified_receiver_capture',bindingHash:stage.bindingHash,inputSha256:stage.inputSha256,state,originals};
    }else{
      if(stage.phase!=='returned'||!stage.resultSha256||!stage.evidenceSha256)throw new Error('original_resource_execution_still_unknown');
      const value=JSON.parse(this.blob(stage.resultSha256).toString()),receipt=JSON.parse(this.blob(stage.evidenceSha256).toString());
      const terminal=['completed','completed_recovered_candidate','skipped_no_finding','skipped_refuted_by_fixed_contract','skipped_refuted','owner_decision_required','repair_round_budget_reached'];
      if(!terminal.includes(value.status)||receipt.operation!==operation||receipt.bindingHash!==stage.bindingHash||receipt.resultSha256!==stage.resultSha256)throw new Error('resource_execution_terminal_mismatch');
      if(!['fixture','native_capture'].includes(value.executionKind))throw new Error('resource_execution_kind_unknown');state=value.status==='skipped_no_finding'?'cancelled':['owner_decision_required','repair_round_budget_reached'].includes(value.status)?'failed':'completed';executionKind=value.executionKind==='fixture'?'fixture':'external';
      proof={operation,authorityIntent:action.requestId,source:'verified_repair_terminal',bindingHash:stage.bindingHash,resultSha256:stage.resultSha256,evidenceSha256:stage.evidenceSha256,sourceStatus:value.status,state};
    }
    return {state,source:proof.source,proof:Buffer.from(canonical(proof)),executionKind};
  }
  private mergesResourceOutcome(operation:string,action:Row,claimedAt:string):ResourceOutcome {
    const op=this.db.prepare('SELECT * FROM operations WHERE id=?').get(operation) as Row,stage=parse(op,'result')?.merge;
    if(!stage||stage.authorityIntent!==action.requestId||!stage.controllerReturned||!['refused','cancelled_before_send','exact_merge_result_verified','actual_merge_result_verified','merged_wrong_target'].includes(stage.phase)||!Number.isFinite(Date.parse(stage.dispatchedAt??stage.cancelledAt))||Date.parse(stage.dispatchedAt??stage.cancelledAt)<Date.parse(claimedAt))throw new Error('resource_merge_execution_still_unknown');
    const plan=JSON.parse(this.blob(stage.planSha256).toString());
    if(plan.binding.operation!==operation||plan.binding.authorityIntent!==action.requestId)throw new Error('resource_merge_binding_mismatch');
    if(stage.phase==='cancelled_before_send'){
      if(stage.attempts.some((a:Row)=>!a.closedUnstarted))throw new Error('resource_merge_cancellation_not_proven');
      return {state:'cancelled',source:'managed_merge_known_unstarted',executionKind:stage.executionKind,proof:Buffer.from(canonical({operation,authorityIntent:action.requestId,bindingHash:stage.bindingHash,cancelledAt:stage.cancelledAt,planSha256:stage.planSha256,attempts:stage.attempts}))};
    }
    if(!stage.readback?.sha256)throw new Error('resource_merge_binding_mismatch');
    const readback=JSON.parse(this.blob(stage.readback.sha256).toString());
    if(canonical(readback.result)!==canonical(stage.readback.result))throw new Error('resource_merge_readback_changed');
    if(stage.phase==='actual_merge_result_verified')this.blob(stage.validationSha256);
    for(const row of this.db.prepare("SELECT data FROM events WHERE object=? AND kind LIKE 'managed_merge_%'").all('merge:'+operation) as Row[])for(const ref of JSON.parse(row.data).blobs??[])this.blob(ref);
    if(!['fixture','external'].includes(stage.executionKind))throw new Error('resource_execution_kind_unknown');
    const state=['exact_merge_result_verified','actual_merge_result_verified'].includes(stage.phase)?'completed':'failed';
    return {state,source:'captured_managed_merge_result',executionKind:stage.executionKind,proof:Buffer.from(canonical({operation,authorityIntent:action.requestId,bindingHash:stage.bindingHash,phase:stage.phase,readbackSha256:stage.readback.sha256,attempts:stage.attempts}))};
  }
  requireUnprofiledConsumer(): void { if(this.db.prepare("SELECT 1 FROM meta WHERE key='owner_authority_profile'").get())throw new Error('authority_consumer_binding_required'); }
  requireReceiverEntry(id:string,plan?:Buffer): {governed:boolean;original:boolean;packet:number} {
    const governed=Boolean(this.db.prepare("SELECT 1 FROM meta WHERE key='owner_authority_profile'").get());
    const i=this.item(id),op=this.db.prepare('SELECT result FROM operations WHERE packet=?').get(i.current_packet) as Row|undefined;
    const original=Boolean(op&&parse(op,'result')?.receiver),g=plan?JSON.parse(plan.toString()).governance:undefined;
    if(!governed&&g!==undefined)throw new Error('receiver_authority_profile_missing');
    if(governed&&!original&&!g)throw new Error('authority_consumer_binding_required');return {governed,original,packet:i.current_packet};
  }
  private receiverAuthorization(op:Row,plan:Buffer,observations:OwnerObservation[],requireHeld:boolean){
    const p=JSON.parse(plan.toString()),g=p.governance,configured=Boolean(this.db.prepare("SELECT 1 FROM meta WHERE key='owner_authority_profile'").get());
    if(!configured){if(g!==undefined)throw new Error('receiver_authority_profile_missing');return null;}
    if(!this.db.prepare("SELECT 1 FROM meta WHERE key='owner_governed_receiver_v1'").get()||!g||Object.keys(g).sort().join()!=='authorityIntent,resourceRequests'||typeof g.authorityIntent!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(g.authorityIntent)||!Array.isArray(g.resourceRequests)||g.resourceRequests.length>32||new Set(g.resourceRequests).size!==g.resourceRequests.length||g.resourceRequests.some((id:unknown)=>typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id)))throw new Error('receiver_authority_consumer_binding_required');
    const a=new AuthorityRecords(this.db,fn=>fn(),(id,source)=>this.authorityItem(id,source)),action=a.refreshReservedAction(g.authorityIntent,observations);if(action.request.formalWorkSha256!==undefined)throw new Error('formal_specific_consumer_required');
    if(p.kind!=='tongxu-queue-receiver'||p.item!==op.item||p.store!==this.directory||!['receiver','background'].includes(action.role)||action.request.action!=='receive'||action.request.item!==op.item||action.binding?.packet!==op.packet||action.binding?.fingerprint!==this.packet(op.packet).fingerprint||action.request.paths.length||(action.executionKind==='fixture')!==(p.executionKind==='fixture'))throw new Error('receiver_exact_authority_mismatch');
    const resources=this.resourceRecords(fn=>fn()),claims=g.resourceRequests.map((id:string)=>requireHeld?resources.requireHeldForExecution(id,op.id,g.authorityIntent):resources.status(id));
    if(claims.some((r:Row)=>r.request.operation!==op.id||r.request.authorityIntent!==g.authorityIntent||r.request.actionSha256!==action.requestSha256||r.request.role!==action.role))throw new Error('receiver_original_resource_operation_mismatch');
    if(new Set(claims.map((r:Row)=>r.request.resourceRef)).size!==claims.length||canonical(claims.map((r:Row)=>r.request.resourceRef).sort())!==canonical([...action.request.resourceRefs].sort()))throw new Error('receiver_resource_claim_set_mismatch');
    if(this.db.prepare("SELECT 1 FROM meta WHERE key LIKE 'resource-ledger:%'").get()&&!claims.length)throw new Error('receiver_configured_resource_claim_required');
    return {authorityIntent:g.authorityIntent,resourceRequests:g.resourceRequests as string[],actionSha256:action.requestSha256,role:action.role,planSha256:hash(plan),packet:op.packet,operation:op.id};
  }
  receiverPreparedPlan(id:string):Buffer|undefined{const record=this.db.prepare("SELECT data FROM events WHERE kind='authority_receiver_bound' AND object=?").get(id) as Row|undefined;return record?this.blob(JSON.parse(record.data).planSha256):undefined;}
  receiverResourceAdmission(id:string,plan:Buffer,observations:OwnerObservation[]){return this.transaction(()=>{
    const {op,receiver}=this.receiverOperation(id);if(receiver||op.status!=='complete')throw new Error('receiver_original_started_or_unknown');this.receiverGate(op,JSON.parse(plan.toString()).executionKind);const b=this.receiverAuthorization(op,plan,observations,false);if(!b)return {governed:false,newModelInputs:0};
    const sql="CREATE UNIQUE INDEX receiver_authority_unique ON events(json_extract(data,'$.authorityIntent')) WHERE kind='authority_receiver_bound'",oldIndex=this.db.prepare("SELECT sql FROM sqlite_schema WHERE name='receiver_authority_unique'").get() as Row|undefined;if(oldIndex&&oldIndex.sql!==sql)throw new Error('receiver_authority_guard_changed');if(!oldIndex)this.db.exec(sql);
    const old=this.db.prepare("SELECT data FROM events WHERE kind='authority_receiver_bound' AND object=?").get(id) as Row|undefined;
    if(old&&canonical(JSON.parse(old.data))!==canonical(b))throw new Error('receiver_original_authority_binding_changed');this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(hash(plan),plan);if(!old)this.event('authority_receiver_bound',id,b);return {...b,newModelInputs:0};
  });}
  private receiverAuthorityAdmission(op:Row,record:Row,plan:Buffer,observations:OwnerObservation[]){
    const b=this.receiverAuthorization(op,plan,observations,true);if(!b)return;
    const old=this.db.prepare("SELECT data FROM events WHERE kind='authority_receiver_bound' AND object=?").get(op.id) as Row|undefined;
    if(!old||canonical(JSON.parse(old.data))!==canonical(b)||record.authorityIntent!==b.authorityIntent||canonical(record.resourceRequests)!==canonical(b.resourceRequests))throw new Error('receiver_original_authority_binding_changed');
    return {...b,inputSha256:record.inputSha256,bindingHash:record.bindingHash};
  }
  reviewRecords(): ReviewRecords {
    const coordination=this.coordinationRecords(fn=>fn());
    return new ReviewRecords(this.db, fn => this.transaction(fn), (id, current) => this.reviewSource(id, current), id => this.publicationHistory(id),(operation,proposed,observations)=>{
      this.repairAuthorization(operation,proposed,observations);
      coordination.repairGate(operation,proposed,true,this.continuationCapture);
      this.memberRepairAdmission(operation,proposed);
    },(operation,reference,current)=>this.memberRepairSource(operation,reference,current),(operation,plan,observations)=>this.overallAuthorization(operation,plan,observations,true,true),(operation,selected)=>{
      // These fixed routing fields only exclude unrelated chains. A possible
      // match must still read its own packet context and all selected originals.
      const {op}=this.receiverOperation(operation),item=this.item(op.item),candidate=parse(item,'candidate'),context=parse(item,'context'),c=selected.candidate,s=selected.context.scope;
      if(candidate.repository.toLowerCase()!==c.repository.toLowerCase()||candidate.pr!==c.pr||context.scope.id!==s.id||context.scope.version!==s.version)return false;
      const original=parseQueueContextBlob(this.blob(this.packet(op.packet).context_hash));
      return canonical(original.scope)===canonical(s);
    },operation=>this.formalReviewRecords(fn=>fn()).sourceForReviewRecords(operation));
  }
  reconcilePublishedRepairBatches(operation:string) {
    // Older queues can still publish. Enabling review records remains explicit;
    // this consumer neither upgrades their format nor invents repair history.
    if(![9,10,11,12,13,14,15,16].includes(queueFeatureVersion(this.db)))return {enabled:false,recorded:0,batches:[],newModelInputs:0,newRemoteRequests:0};
    const selected=this.transaction(()=>this.reviewSource(operation,false));
    return {enabled:true,...this.reviewRecords().reconcilePublishedRepairs(selected)};
  }
  overallGate(operation:string,plan:Buffer,observations:OwnerObservation[],held=true){return this.transaction(()=>this.overallAuthorization(operation,plan,observations,held));}
  private overallAuthorization(operation:string,raw:Buffer,observations:OwnerObservation[],held=true,admit=false){
    const p=JSON.parse(raw.toString()),source=this.reviewSource(operation,true),op=this.db.prepare('SELECT * FROM operations WHERE id=?').get(operation) as Row;
    if(p.operation!==operation||p.bindingHash!==source.receiver.bindingHash||p.judgmentId!==source.receiver.judgmentId||canonical(p.context)!==canonical(source.context))throw new Error('overall_source_binding_mismatch');
    if(op.status!=='complete'||this.db.prepare('SELECT 1 FROM claims WHERE target=?').get(op.target))throw new Error('original_task_execution_active_or_unknown');
    if(this.db.prepare("SELECT 1 FROM controls WHERE scope=? AND kind='investment' AND stopped=1").get(source.context.scope.id))throw new Error('new_investment_stopped');
    const configured=Boolean(this.db.prepare("SELECT 1 FROM meta WHERE key='owner_authority_profile'").get());
    if(!configured){if(p.governance!==undefined)throw new Error('overall_authority_profile_missing');return;}
    const g=parseOverallGovernance(p.governance),a=new AuthorityRecords(this.db,fn=>fn(),(id,source)=>this.authorityItem(id,source)),action=a.refreshReservedAction(g.authorityIntent,observations);
    if(action.role!=='coordinator'||action.request.action!=='coordinate'||action.request.item!==op.item||action.binding?.packet!==op.packet||action.request.paths.length||action.request.payloadSha256!==overallAuthorityPayloadSha(p)||(action.executionKind==='fixture')!==(source.receiver.executionKind==='fixture'))throw new Error('overall_exact_authority_mismatch');
    const resources=this.resourceRecords(fn=>fn()),claims=g.resourceRequests.map(id=>held?resources.requireHeldForExecution(id,operation,g.authorityIntent):resources.status(id));
    if(claims.some(c=>c.request.operation!==operation||c.request.authorityIntent!==g.authorityIntent||c.request.actionSha256!==action.requestSha256||c.request.role!=='coordinator')||new Set(claims.map(c=>c.request.resourceRef)).size!==claims.length||canonical(claims.map(c=>c.request.resourceRef).sort())!==canonical([...action.request.resourceRefs].sort()))throw new Error('overall_exact_resource_set_required');
    if(this.db.prepare("SELECT 1 FROM meta WHERE key LIKE 'resource-ledger:%'").get()&&!claims.length)throw new Error('overall_configured_resource_claim_required');
    const records=new ReviewRecords(this.db,fn=>fn(),(id,current)=>this.reviewSource(id,current),()=>{throw new Error('overall_publication_not_available');}),original=records.overallOriginal(raw);if(!original)throw new Error('overall_exact_registered_plan_required');
    const binding={operation,id:original.id,planSha256:original.planSha256,authorityIntent:g.authorityIntent,payloadSha256:action.request.payloadSha256,resourceRequests:g.resourceRequests},prior=this.db.prepare("SELECT data FROM events WHERE kind='overall_review_action_bound' AND json_extract(data,'$.authorityIntent')=?").get(g.authorityIntent) as Row|undefined;
    if(prior&&canonical(JSON.parse(prior.data))!==canonical(binding))throw new Error('overall_original_action_is_fixed');
    if(!prior)this.event('overall_review_action_bound','overall:'+original.id,binding);
    if(admit){const object='overall:'+original.id,attempt=(this.db.prepare("SELECT COUNT(*) AS n FROM events WHERE kind='overall_review_dispatched' AND object=?").get(object) as Row).n+1;this.event('authority_overall_admitted',object,{operation,id:original.id,inputSha256:original.inputSha256,attempt,authorityIntent:g.authorityIntent,resourceRequests:g.resourceRequests});}
  }
  private overallForAction(operation:string,payload:string,intent:string){
    const rows=this.db.prepare("SELECT data FROM events WHERE kind='overall_review_action_bound' AND json_extract(data,'$.authorityIntent')=?").all(intent) as Row[];
    if(rows.length>1)throw new Error('overall_action_multiple_originals');if(!rows.length)return null;const b=JSON.parse(rows[0]!.data),plan=JSON.parse(this.blob(b.planSha256).toString());
    if(b.operation!==operation||b.payloadSha256!==payload||overallAuthorityPayloadSha(plan)!==payload||plan.governance?.authorityIntent!==intent||canonical(plan.governance.resourceRequests)!==canonical(b.resourceRequests))throw new Error('overall_original_action_binding_changed');return {...b,plan};
  }
  private overallResourceOutcome(original:Row,action:Row,claimedAt:string):ResourceOutcome{
    if(original.plan.governance.authorityIntent!==action.requestId)throw new Error('overall_resource_original_action_mismatch');
    const events:Row[]=(this.db.prepare('SELECT * FROM events WHERE object=? ORDER BY id').all('overall:'+original.id) as Row[]).map(e=>({...e,data:JSON.parse(e.data)}));const dispatch=events.findLast(e=>e.kind==='overall_review_dispatched'),returned=events.find(e=>e.kind==='overall_review_result');
    if(!dispatch||Date.parse(dispatch.observed_at)<Date.parse(claimedAt))throw new Error('overall_resource_dispatch_not_observed');
    const closed=events.find(e=>e.kind==='overall_review_closed_unstarted'&&e.data.dispatchEvent===dispatch.id);
    let proof:Row,state:ResourceOutcome['state'];const source=this.reviewSource(original.operation,false);
    if(returned){const blobs=returned.data.blobs;for(const name of ['result','stdout.ndjson','stdin.ndjson','completed.json','binding.json','executable.json','exit.json','process.json','launch.json'])if(!blobs[name]||hash(this.blob(blobs[name].sha256))!==blobs[name].sha256)throw new Error('overall_resource_capture_missing');const processRecord=JSON.parse(this.blob(blobs['process.json'].sha256).toString());if(!Number.isSafeInteger(processRecord.pid)||processRecord.pid<=0||processState(processRecord.pid)!=='ended')throw new Error('overall_native_process_active_or_unknown');const result=JSON.parse(this.blob(blobs.result.sha256).toString());if(result.status!=='review_recorded'||result.id!==original.id||result.candidate.H!==source.candidate.H)throw new Error('overall_resource_result_mismatch');state='completed';proof={resultSha256:blobs.result.sha256,originals:blobs};}
    else if(closed){this.blob(closed.data.proofSha256);state='cancelled';proof={confirmedUnstarted:true,proofSha256:closed.data.proofSha256};}
    else throw new Error('original_resource_execution_still_unknown');
    return {state,source:'verified_overall_review_capture',executionKind:source.receiver.executionKind==='fixture'?'fixture':'external',proof:Buffer.from(canonical({operation:original.operation,id:original.id,authorityIntent:action.requestId,state,...proof}))};
  }
  managedRepairOriginal(operation:string){return this.transaction(()=>{
    const op=this.db.prepare('SELECT * FROM operations WHERE id=?').get(operation) as Row;if(!op)throw new Error('operation_not_found');const repair=JSON.parse(op.result)?.repair;
    if(!repair?.evidenceSha256)throw new Error('handoff_original_reconciliation_required');
    for(const id of repair.resourceRequests??[]){try{if(this.resourceRecords(fn=>fn()).settledOutcome(id))continue;}catch{/* An unavailable original outcome is unresolved. */}throw new Error('continuation_original_resources_unsettled');}
    return {op,repair,plan:this.blob(repair.planSha256),request:this.blob(repair.requestSha256),config:this.blob(repair.configSha256),evidence:this.blob(repair.evidenceSha256)};
  });}
  repairResourceAdmission(operation:string,proposed:{plan:Buffer;request:Buffer;config:Buffer},observations:import('./authority-source.js').OwnerObservation[]){return this.transaction(()=>{
    this.repairAuthorization(operation,proposed,observations,false);this.coordinationRecords(fn=>fn()).repairGate(operation,proposed,false,this.continuationCapture);const p=JSON.parse(proposed.plan.toString());
    if(p.memberReturn){enableMemberRecompositionFormat(this.db);const op=this.db.prepare('SELECT * FROM operations WHERE id=?').get(operation) as Row,stage=parse(op,'result')?.repair,value={packet:op.packet,memberReturn:p.memberReturn,planSha256:hash(proposed.plan),requestSha256:hash(proposed.request),configSha256:hash(proposed.config),authorityIntent:p.governance.authorityIntent,resourceRequests:p.governance.resourceRequests},old=this.db.prepare("SELECT data FROM events WHERE kind='member_repair_resource_bound' AND object=? ORDER BY id DESC LIMIT 1").get(operation) as Row|undefined;
      if(old&&canonical(JSON.parse(old.data))!==canonical(value)&&!(stage?.phase==='closed_unstarted'&&p.replacesClosedBinding===stage.bindingHash))throw new Error('member_repair_resource_binding_changed');
      for(const b of [proposed.plan,proposed.request,proposed.config])this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(hash(b),b);if(!old||canonical(JSON.parse(old.data))!==canonical(value))this.event('member_repair_resource_bound',operation,value);
    }
    return {operation,preparationChecked:true,modelExecutionAllowed:false};
  });}
  private repairAuthorization(operation:string,proposed:{plan:Buffer;request:Buffer;config:Buffer}|undefined,observations:import('./authority-source.js').OwnerObservation[],requireHeld=true){
    const op=this.db.prepare('SELECT * FROM operations WHERE id=?').get(operation) as Row;if(!op)throw new Error('operation_not_found');const stage=parse(op,'result')?.repair;
    if(this.integrationRecords(fn=>fn()).candidateProducer(parse(this.item(op.item),'candidate')))throw new Error('integration_requires_member_scoped_repair');
    const p=JSON.parse((proposed?.plan??this.blob(stage?.planSha256)).toString()),request=JSON.parse((proposed?.request??this.blob(stage?.requestSha256)).toString()),config=JSON.parse((proposed?.config??this.blob(stage?.configSha256)).toString()),governance=p.governance;
    if(p.memberReturn)this.memberRepairSource(operation,p.memberReturn,true);
    const configured=Boolean(this.db.prepare("SELECT 1 FROM meta WHERE key='owner_authority_profile'").get());
    if(!configured){if(governance!==undefined)throw new Error('queue_repair_authority_profile_missing');return;}
    if(!governance||Object.keys(governance).sort().join()!=='authorityIntent,resourceRequests'||typeof governance.authorityIntent!=='string'||!Array.isArray(governance.resourceRequests)||governance.resourceRequests.length>32||new Set(governance.resourceRequests).size!==governance.resourceRequests.length||governance.resourceRequests.some((r:unknown)=>typeof r!=='string'||!/^[a-f0-9]{64}$/.test(r)))throw new Error('queue_repair_authority_consumer_binding_required');
    const authority=new AuthorityRecords(this.db,fn=>fn(),(id,source)=>this.authorityItem(id,source)),action=authority.refreshReservedAction(governance.authorityIntent,observations);if(action.request.formalWorkSha256!==undefined)throw new Error('formal_specific_consumer_required');
    if(!['implementer','background'].includes(action.role)||action.request.action!=='implement'||action.request.item!==op.item||action.binding?.packet!==op.packet||!Array.isArray(request.allowedPaths)||request.allowedPaths.some((path:unknown)=>typeof path!=='string'||!action.request.paths.includes(path))||(action.executionKind==='fixture')!==(config.executionKind==='fixture'))throw new Error('queue_repair_exact_authority_mismatch');
    const resources=this.resourceRecords(fn=>fn()),held=governance.resourceRequests.map((id:string)=>requireHeld?resources.requireHeldForExecution(id,operation,governance.authorityIntent):resources.status(id));
    if(held.some((r:Row)=>r.request.operation!==operation||r.request.authorityIntent!==governance.authorityIntent||r.request.actionSha256!==action.requestSha256||r.request.role!==action.role))throw new Error('queue_repair_original_resource_operation_mismatch');
    if(new Set(held.map((r:Row)=>r.request.resourceRef)).size!==held.length||canonical(held.map((r:Row)=>r.request.resourceRef).sort())!==canonical([...action.request.resourceRefs].sort()))throw new Error('queue_repair_resource_claim_set_mismatch');
    if(this.db.prepare("SELECT 1 FROM meta WHERE key LIKE 'resource-ledger:%'").get()&&!held.length)throw new Error('queue_repair_configured_resource_claim_required');
    if(requireHeld&&proposed){
      // This stamp is emitted only after the exact current source and original
      // resource claims pass in this same transaction. The database guard
      // still rejects an older/unbound consumer's transition to repairing.
      this.event('authority_repair_admitted',operation,{packet:op.packet,planSha256:hash(proposed.plan),requestSha256:hash(proposed.request),configSha256:hash(proposed.config),authorityIntent:governance.authorityIntent,actionSha256:action.requestSha256,resourceRequests:governance.resourceRequests,checkedAt:action.checkedAt});
    }
  }
  private reviewSource(id: string, requireCurrent: boolean): Row {
    const { op, result, receiver } = this.receiverOperation(id), item = this.item(op.item), packet = this.packet(op.packet);
    const evidence = this.packetEvidence(packet);
    if (receiver?.phase !== 'returned' || !receiver.judgment || receiver.bindingHash !== receiver.judgment.bindingHash) throw new Error('original_receiver_judgment_unavailable');
    for (const ref of Object.values(receiver.blobs) as Row[]) this.blob(ref.sha256);
    this.blob(receiver.inputSha256); this.blob(receiver.systemSha256);
    if (requireCurrent && (item.current_packet !== op.packet || item.observation_conflict || !this.receiverCandidateCurrent(item) || !this.memberReceptionCurrent(item.id) || !this.integrationApplicability(op,receiver) || !this.pairedApplicability(op, receiver) || !this.effectiveSummary(item, packet).evidenceComplete || this.prerequisites(item).length)) throw new Error('queue_repair_source_no_longer_current');
    if(requireCurrent)this.requireReceiverFormalReview(op,receiver);
    return { operation: id, packet: op.packet, receiver, candidate: evidence.manifest.candidate, context: evidence.context, result };
  }
  private supplementGuardInstalled(): boolean { return [['receiver_packet_material_guard', supplementGuard], ['receiver_supplement_lineage_guard', supplementLineageGuard]].every(([name, sql]) => (this.db.prepare("SELECT sql FROM sqlite_schema WHERE type='trigger' AND name=?").get(name!) as Row | undefined)?.sql === sql); }
  private receiverGuardsInstalled(): boolean { return (this.db.prepare("SELECT COUNT(*) AS n FROM sqlite_schema WHERE type='trigger' AND name IN ('receiver_record_guard','receiver_claim_guard')").get() as Row).n === 2; }
  private transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); this.db.exec('COMMIT'); return result; }
    catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  private event(kind: string, object: string, data: unknown): void { this.db.prepare('INSERT INTO events(kind,object,data,observed_at) VALUES(?,?,?,?)').run(kind, object, JSON.stringify(data), now()); }
  private publicationBinding(id:string):Row|null{
    const row=this.db.prepare("SELECT data FROM events WHERE kind='authority_publication_bound' AND object=?").get('publication:'+id) as Row|undefined;if(!row)return null;
    const b=JSON.parse(row.data),{bindingSha256,...value}=b;if(hash(canonical(value))!==bindingSha256||!this.blob(bindingSha256).equals(Buffer.from(canonical(value))))throw new Error('publication_authority_binding_changed');return b;
  }
  private publicationCurrent(id:string){
    const state=this.publicationHistory(id),{op,receiver}=this.receiverOperation(id),item=this.item(op.item),packet=this.packet(op.packet),context=this.packetEvidence(packet).context;
    if(!state.prepared||op.status!=='complete'||receiver?.phase!=='returned'||receiver.executionKind!=='native_capture'||receiver.bindingHash!==state.prepared.bindingHash||item.current_packet!==op.packet||item.observation_conflict||!this.receiverCandidateCurrent(item)||!this.memberReceptionCurrent(item.id)||!this.integrationApplicability(op,receiver)||!this.effectiveSummary(item,packet).evidenceComplete)throw new Error('publication_source_no_longer_current');
    this.requireReceiverFormalReview(op,receiver);
    if(this.prerequisites(item).length)throw new Error('publication_prerequisites_unmet');
    if((this.db.prepare("SELECT stopped FROM controls WHERE scope=? AND kind='investment'").get(context.scope.id) as Row|undefined)?.stopped)throw new Error('new_investment_stopped');
    if(this.db.prepare('SELECT 1 FROM claims WHERE target=?').get(op.target))throw new Error('target_occupied_or_unknown');return {state,op,receiver};
  }
  assertNewPublicationCurrent(id:string){return this.transaction(()=>{this.publicationCurrent(id);});}
  private withPublicationReview<T>(id:string,effect:()=>T):T{
    const {op,receiver}=this.receiverOperation(id),review=this.requireReceiverFormalReview(op,receiver);
    const send=()=>{this.publicationCurrent(id);return effect();};
    if(review&&'composition' in review)return this.withFormalCompositionEffect(compositionReviewStores(review),(locked,assertFiles)=>{
      this.requireReceiverFormalReview(op,receiver,locked);
      assertFiles();
      return send();
    });
    const originStore=review?.origin?.store;
    const integrationStores=review?.integration?formalIntegrationStores(review.integration,originStore??this.directory):undefined;
    return this.withFormalDeliveryEffect({originStore:originStore===this.directory?undefined:originStore,integrationStores},
      assertFiles=>{const dispatch=()=>{assertFiles();return send();};return this.db.isTransaction?dispatch():this.transaction(dispatch);});
  }
  publicationLegacyEffect(id:string,effect:()=>void){
    const {op,receiver}=this.receiverOperation(id),review=this.requireReceiverFormalReview(op,receiver);
    const origin=review&&'reference' in review?review.origin?.store:undefined;
    // Legacy publication commits its intent before launching. Keep that
    // recovery point and hold a distinct formal source through the send.
    return this.withFormalDeliveryEffect({originStore:origin===this.directory?undefined:origin},()=>effect());
  }
  private publicationAuthorization(id:string,observations:OwnerObservation[],held:boolean){
    if(!publicationGuardsCurrent(this.db))throw new Error('governed_publication_not_enabled');
    const {state,op,receiver}=this.publicationCurrent(id),p=parsePublicationPlan(this.blob(state.prepared.planSha256)),g=p.governance;
    if(p.operation!==id||p.store!==this.directory||!g)throw new Error('publication_authority_binding_required');
    const a=new AuthorityRecords(this.db,fn=>fn(),item=>this.authorityItem(item)),action=a.refreshReservedAction(g.authorityIntent,observations);if(action.request.formalWorkSha256!==undefined)throw new Error('formal_specific_consumer_required');
    if(action.role!=='background'||action.request.action!=='publish'||action.request.item!==op.item||action.binding?.packet!==op.packet||action.request.payloadSha256!==publicationAuthorityPayloadSha(p,state.prepared.documentSha256)||action.request.paths.length||action.executionKind!=='github'||a.configuration().profile.executorId!==p.actor.id)throw new Error('publication_exact_authority_required');
    const resources=this.resourceRecords(fn=>fn()),claims=g.resourceRequests.map(r=>held?resources.requireHeldForExecution(r,id,g.authorityIntent):resources.status(r));
    if(claims.some(r=>r.request.operation!==id||r.request.authorityIntent!==g.authorityIntent||r.request.actionSha256!==action.requestSha256||r.request.role!=='background'))throw new Error('publication_original_resource_mismatch');
    if(new Set(claims.map(r=>r.request.resourceRef)).size!==claims.length||canonical(claims.map(r=>r.request.resourceRef).sort())!==canonical([...action.request.resourceRefs].sort()))throw new Error('publication_resource_set_mismatch');
    if(this.db.prepare("SELECT 1 FROM meta WHERE key LIKE 'resource-ledger:%'").get()&&!claims.length)throw new Error('publication_configured_resource_required');
    const value={operation:id,item:op.item,packet:op.packet,planSha256:state.prepared.planSha256,documentSha256:state.prepared.documentSha256,receiverBindingHash:receiver.bindingHash,authorityIntent:g.authorityIntent,actionSha256:action.requestSha256,resourceRequests:g.resourceRequests},b={...value,bindingSha256:hash(canonical(value))},old=this.publicationBinding(id);
    if(old&&canonical(old)!==canonical(b))throw new Error('publication_authority_binding_changed');return {state,action,binding:b};
  }
  publicationResourceAdmission(id:string,observations:OwnerObservation[]){return this.transaction(()=>{
    const {binding}=this.publicationAuthorization(id,observations,false);if(!this.publicationBinding(id)){const bytes=Buffer.from(canonical((({bindingSha256,...rest})=>rest)(binding)));this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(binding.bindingSha256,bytes);this.event('authority_publication_bound','publication:'+id,binding);}return binding;
  });}
  private publicationResourceClaimGate(action:Row,request:ResourceRequest){
    const b=this.publicationBinding(request.operation);if(!b||b.authorityIntent!==action.requestId||b.actionSha256!==action.requestSha256||!b.resourceRequests.includes(resourceRequestHash(request)))throw new Error('publication_resource_binding_required');
    const {state}=this.publicationCurrent(request.operation);if(state.events.some((e:Row)=>['intent','recovered_intent','dispatch_prepared'].includes(e.kind)))throw new Error('publication_resource_original_execution_required');return b;
  }
  publicationDispatchPrepared(id:string,stage:'comment'|'status',data:Row,originals:Record<string,Buffer>,retrySource?:string){const result=this.transaction(()=>{
    const state=this.publicationHistory(id),b=this.publicationBinding(id),{receiver}=this.receiverOperation(id);
    if(!state.prepared||!b||!receiver||state.pendingDispatches.length||state.events.some((e:Row)=>e.directory===data.directory))throw new Error('publication_original_dispatch_unresolved');
    const basename=typeof data.directory==='string'?data.directory.split('/').at(-1):'';if(!basename||!/^http-[a-f0-9-]{36}$/.test(basename)||join(receiver.directory,basename)!==data.directory)throw new Error('publication_original_directory_required');
    const prior=state.stages[stage];if(stage==='status'&&state.stages.comment.lastState!=='verified')throw new Error('publication_detail_not_verified');
    if(prior.intent&&(!retrySource?.trim()||retrySource.length>2048||!prior.response?.rejected||prior.lastState==='verified'||prior.attempts>=3))throw new Error('publication_request_already_registered');
    const payload=stage==='comment'?{body:state.document.commentBody}:{...state.document.status,target_url:state.stages.comment.verified.remote.url};
    const endpoint=`repos/${state.document.candidate.repository}/${stage==='comment'?`issues/${state.document.candidate.pr}/comments`:`statuses/${state.document.candidate.H}`}`;
    if(data.endpoint!==endpoint||data.requestSha256!==hash(canonical(payload))||!originals.request||!originals.request.equals(Buffer.from(JSON.stringify(payload))))throw new Error('publication_dispatch_payload_changed');
    const blobs:Row={};for(const [name,bytes] of Object.entries(originals)){const sha256=hash(bytes);this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(sha256,bytes);this.blob(sha256);blobs[name]={sha256,bytes:bytes.length};}
    this.event('publication_dispatch_prepared','publication:'+id,{...data,stage,planSha256:b.planSha256,documentSha256:b.documentSha256,publicationBindingSha256:b.bindingSha256,...(retrySource?{retrySource}:{}),blobs});return this.publicationHistory(id);
  });this.publicationEffectCapabilities.set(data.directory,{operation:id,stage});return result;}
  publicationEffect<T>(id:string,stage:'comment'|'status',directory:string,observations:OwnerObservation[],effect:()=>T):T{
    const capability=this.publicationEffectCapabilities.get(directory);if(!capability||capability.operation!==id||capability.stage!==stage)throw new Error('publication_live_preparation_required');this.publicationEffectCapabilities.delete(directory);let invoked=false;
    try{return this.withPublicationReview(id,()=>{
      if(this.activePublicationEffect)throw new Error('publication_effect_already_active');const {state,binding}=this.publicationAuthorization(id,observations,true),prepared=state.pendingDispatches.find((x:Row)=>x.stage===stage&&x.directory===directory);
      if(!prepared||prepared.publicationBindingSha256!==binding.bindingSha256||state.pendingDispatches.length!==1)throw new Error('publication_original_dispatch_required');
      this.activePublicationEffect={operation:id,stage,directory,binding};try{invoked=true;const value=effect();if(value&&typeof (value as any).then==='function')throw new Error('publication_effect_must_be_synchronous');return value;}finally{this.activePublicationEffect=null;}
    });}catch(error){
      // Only this live controller can prove it never invoked the effect. A
      // saved error file (or a missing process record) cannot establish that.
      if(!invoked)try{this.transaction(()=>{const s=this.publicationHistory(id),p=s.pendingDispatches.find((p:Row)=>p.directory===directory&&p.stage===stage);if(!p)throw new Error('publication_original_dispatch_required');this.event('publication_dispatch_unstarted','publication:'+id,{directory,stage,preparedSha256:hash(canonical(p)),proof:'trusted_live_effect_not_invoked',reason:error instanceof Error?error.message:'publication_effect_rejected'});});}catch{}
      throw error;
    }
  }
  publicationRecoverDispatch(id:string,value:PublicationDispatchCapture){return this.transaction(()=>{
    const c=requirePublicationDispatchCapture(value),state=this.publicationHistory(id),prepared=state.pendingDispatches.find((x:Row)=>x.directory===c.directory);
    if(!prepared||c.processIdentity||hash(canonical(prepared))!==c.preparedSha256||prepared.planSha256!==state.prepared.planSha256||prepared.documentSha256!==state.prepared.documentSha256)throw new Error('publication_original_dispatch_binding_changed');
    const originals:Row={};for(const [name,bytes] of c.originals){const sha256=hash(bytes);this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(sha256,bytes);this.blob(sha256);originals['capture:'+name]={sha256,bytes:bytes.length};}
    this.event('publication_recovered_intent','publication:'+id,{...prepared,blobs:{...prepared.blobs,...originals},directory:c.directory,stage:prepared.stage,observedPid:c.observedPid,recoveredFromOriginalCapture:true,inputMayHaveBeenSubmitted:true,captureSha256:c.digest});return this.publicationHistory(id);
  });}
  publicationDispatchMaterial(id:string){return this.transaction(()=>{const s=this.publicationHistory(id);return s.pendingDispatches.map((p:Row)=>({prepared:p,request:this.blob(p.blobs.request.sha256)}));});}
  publicationOriginalDispatches(id:string){return this.transaction(()=>{
    const state=this.publicationHistory(id);return ['comment','status'].flatMap(stage=>{const intent=state.stages[stage].intent;if(!intent)return [];const prepared=state.events.find((e:Row)=>e.kind==='dispatch_prepared'&&e.stage===stage&&e.directory===intent.directory);if(!prepared)throw new Error('publication_original_dispatch_required');return [{prepared,request:this.blob(prepared.blobs.request.sha256),registered:state.stages[stage].started}];});
  });}
  /** Includes valid earlier unprofiled requests, using their immutable intent
   * and original request bytes. It never invents a governed dispatch event. */
  publicationReturnDispatches(id:string){return this.transaction(()=>this.publicationReturnOriginals(id));}
  private publicationReturnOriginals(id:string){
    const state=this.publicationHistory(id);if(!state.prepared)throw new Error('publication_return_original_publication_required');
    return ['comment','status'].map(stage=>{const s=state.stages[stage];if(!s.intent||!s.started||s.lastState!=='verified')throw new Error('publication_return_complete_publication_required');
      const endpoint=`repos/${state.document.candidate.repository}/${stage==='comment'?`issues/${state.document.candidate.pr}/comments`:`statuses/${state.document.candidate.H}`}`;
      const prepared=state.events.find((e:Row)=>e.kind==='dispatch_prepared'&&e.stage===stage&&e.directory===s.intent.directory)??{...s.intent,endpoint,legacyOriginalIntent:true};
      return {prepared,request:this.blob(s.intent.blobs.request.sha256),registered:s.started};});
  }
  publicationReturns(){return this.publicationReturnRecords(fn=>this.transaction(fn));}
  private publicationReturnRecords(transaction:<T>(f:()=>T)=>T){return new PublicationReturns(this.db,transaction,(operation,current)=>{
    const source=this.reviewSource(operation,current),{op,receiver:r}=this.receiverOperation(operation),state=this.publicationHistory(operation);
    if(op.status!=='complete'||r?.phase!=='returned'||!r.controllerReturned||r.executionKind!=='native_capture'||r.judgment.verdict!=='RETURN_FOR_WORK'||!state.prepared||state.prepared.bindingHash!==r.bindingHash||state.document.judgment!=='RETURN_FOR_WORK'||state.document.inputSha256!==r.inputSha256)throw new Error('publication_return_complete_original_required');
    for(const original of this.publicationReturnOriginals(operation))requirePublicationProcessEnded(original.registered.pid,original.registered.identity);
    const receipt=this.receiverFinal(r,'publication_return_final_original_required');
    if(typeof receipt.finalText!=='string'||receipt.inputSha256!==r.inputSha256)throw new Error('publication_return_final_original_changed');
    return {operation,item:op.item,packet:op.packet,candidate:source.candidate,context:source.context,judgment:r.judgment,fullFinal:receipt.finalText,fullFinalSha256:hash(receipt.finalText),inputSha256:r.inputSha256,bindingHash:r.bindingHash,publication:{id:state.document.publicationId,planSha256:state.prepared.planSha256,documentSha256:state.prepared.documentSha256,comment:state.stages.comment.verified.remote,status:state.stages.status.verified.remote,governance:state.plan.governance?'recorded_governed_plan':'historical_unprofiled',remoteSource:'original_verified_readback',liveRemoteAtRoleSend:false}};
  },id=>this.publicationReturnOriginals(id),(task,link)=>this.taskLinkRecords(fn=>fn()).material(task,link));}
  publicationRecordResult(id:string,values:PublicationDispatchCapture[]){return this.transaction(()=>{
    const state=this.publicationHistory(id),binding=this.publicationBinding(id);if(!binding||state.pendingDispatches.length||values.length!==2||!['comment','status'].every(stage=>state.stages[stage].lastState==='verified'))throw new Error('publication_verified_original_result_required');
    const captured=values.map(requirePublicationDispatchCapture);if(new Set(captured.map(c=>c.directory)).size!==2)throw new Error('publication_original_dispatch_duplicate');
    const stages=['comment','status'].map(stage=>{const original=state.stages[stage],prepared=state.events.find((e:Row)=>e.kind==='dispatch_prepared'&&e.directory===original.intent.directory),c=captured.find(c=>c.directory===original.intent.directory);
      if(!prepared||!c||c.phase!=='ended_possible'||c.preparedSha256!==hash(canonical(prepared))||prepared.publicationBindingSha256!==binding.bindingSha256||original.started?.pid!==c.observedPid||canonical(original.started?.identity??null)!==canonical(c.processIdentity??null))throw new Error('publication_original_result_capture_changed');
      const originals:Row={};for(const [name,bytes] of c.originals){const sha256=hash(bytes);this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(sha256,bytes);this.blob(sha256);originals[name]={sha256,bytes:bytes.length};}
      return {stage,directory:c.directory,preparedAt:prepared.at,requestSha256:prepared.requestSha256,remote:original.verified.remote,captureSha256:c.digest,originals};});
    const result={operation:id,publicationId:state.document.publicationId,publicationBindingSha256:binding.bindingSha256,planSha256:binding.planSha256,documentSha256:binding.documentSha256,authorityIntent:binding.authorityIntent,actionSha256:binding.actionSha256,judgment:state.document.judgment,stages,source:'verified_publication_original_capture',businessAcceptance:false},bytes=Buffer.from(canonical(result)),resultSha256=hash(bytes),old=state.events.find((e:Row)=>e.kind==='result_recorded');
    if(old){if(old.resultSha256!==resultSha256||!this.blob(resultSha256).equals(bytes))throw new Error('publication_original_result_changed');return {resultSha256,duplicate:true};}
    this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(resultSha256,bytes);this.event('publication_result_recorded','publication:'+id,{resultSha256,publicationBindingSha256:binding.bindingSha256});return {resultSha256,duplicate:false};
  });}
  private publicationResourceOutcome(operation:string,action:Row,claimedAt:string):ResourceOutcome{
    this.publicationOriginalProcessesEnded(operation);
    const state=this.publicationHistory(operation),binding=this.publicationBinding(operation),record=state.events.find((e:Row)=>e.kind==='result_recorded');
    if(!binding||!record||binding.authorityIntent!==action.requestId||binding.actionSha256!==action.requestSha256||record.publicationBindingSha256!==binding.bindingSha256)throw new Error('publication_verified_original_result_required');
    const proof=this.blob(record.resultSha256),value=JSON.parse(proof.toString());if(value.publicationBindingSha256!==binding.bindingSha256||value.stages.length!==2||value.stages.some((s:Row)=>!Number.isFinite(Date.parse(s.preparedAt))||Date.parse(s.preparedAt)<Date.parse(claimedAt)))throw new Error('publication_original_result_binding_changed');for(const stage of value.stages)for(const ref of Object.values(stage.originals) as Row[])this.blob(ref.sha256);
    return {state:'completed',source:value.source,executionKind:'external',proof};
  }
  private publicationOriginalProcessesEnded(operation:string){
    const state=this.publicationHistory(operation);
    for(const name of ['comment','status']){const stage=state.stages?.[name];if(!stage?.intent)throw new Error('publication_verified_original_result_required');requirePublicationProcessEnded(stage.started?.pid,stage.started?.identity);}
  }
  private publicationHistory(id: string): Row {
    const events = (this.db.prepare("SELECT kind,data,observed_at FROM events WHERE object=? AND kind LIKE 'publication_%' ORDER BY id").all(`publication:${id}`) as Row[]).map(e => ({ ...parse(e, 'data'), kind: e.kind.slice(12), at: e.observed_at }));
    const preparedIndex = events.findLastIndex(e => e.kind === 'prepared'), prepared = events[preparedIndex];
    if (!prepared) return { operation: id, prepared: null, stages: {}, events };
    for (const e of events) for (const ref of Object.values(e.blobs ?? {}) as Row[]) this.blob(ref.sha256);
    const stages: Row = {};
    for (const name of ['comment', 'status']) {
      const stage: Row = { attempts: 0 };
      for (const event of events.slice(preparedIndex + 1).filter(e => e.stage === name)) {
        if (['intent','recovered_intent'].includes(event.kind)) { Object.keys(stage).filter(k => k !== 'attempts').forEach(k => delete stage[k]); stage.attempts++; }
        stage[event.kind==='recovered_intent'?'intent':event.kind] = event;if(event.kind==='recovered_intent'&&event.observedPid)stage.started={pid:event.observedPid,recoveredFrom:'original_process_record'};
        if (['verified', 'problem'].includes(event.kind)) stage.lastState = event.kind;
      }
      stages[name] = stage;
    }
    const pendingDispatches=events.filter(e=>e.kind==='dispatch_prepared'&&!events.some(x=>x.directory===e.directory&&['intent','recovered_intent','dispatch_unstarted'].includes(x.kind)));
    return { operation: id, prepared, plan: JSON.parse(this.blob(prepared.planSha256).toString()), document: JSON.parse(this.blob(prepared.documentSha256).toString()), stages, events, pendingDispatches };
  }
  publicationState(id: string): Row { return this.transaction(() => this.publicationHistory(id)); }
  preparePublication(id: string, plan: Buffer, document: Buffer, allowUnsentRevision = false): Row {
    return this.transaction(() => {
      const { op, receiver } = this.receiverOperation(id), existing = this.publicationHistory(id);
      if (existing.prepared) {
        if (existing.prepared.planSha256 === hash(plan) && existing.prepared.documentSha256 === hash(document)) return existing;
        if (!allowUnsentRevision || existing.events.some((e: Row) => ['intent','recovered_intent','dispatch_prepared'].includes(e.kind)) || this.publicationBinding(id)) throw new Error('publication_plan_or_result_changed');
      }
      if (op.status !== 'complete' || receiver?.phase !== 'returned' || receiver.executionKind !== 'native_capture') throw new Error('publication_requires_complete_native_judgment');
      this.requireReceiverFormalReview(op,receiver);
      const body = JSON.parse(document.toString());
      if (body.operation !== id || body.inputSha256 !== receiver.inputSha256 || body.bindingHash !== receiver.bindingHash) throw new Error('publication_source_binding_mismatch');
      for (const b of [plan, document]) { this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(hash(b), b); this.blob(hash(b)); }
      this.event('publication_prepared', `publication:${id}`, { publicationId: body.publicationId, planSha256: hash(plan), documentSha256: hash(document), packet: op.packet, bindingHash: receiver.bindingHash, priorUnsentPlanSha256: existing.prepared?.planSha256 ?? null });
      return this.publicationHistory(id);
    });
  }
  publicationEvent(id: string, kind: 'intent' | 'started' | 'response' | 'problem' | 'verified', stage: 'comment' | 'status', data: Row, originals: Record<string, Buffer> = {}, retrySource?: string): Row {
    if(!['intent','started','response','problem','verified'].includes(kind)||!['comment','status'].includes(stage))throw new Error('publication_event_kind_invalid');
    const action=() => {
      const state = this.publicationHistory(id), prior = state.stages[stage];
      if (!state.prepared) throw new Error('publication_not_prepared');
      const governed=Boolean(this.db.prepare("SELECT 1 FROM meta WHERE key='owner_authority_profile'").get());
      if(governed&&['intent','started'].includes(kind)&&(!this.activePublicationEffect||this.activePublicationEffect.operation!==id||this.activePublicationEffect.stage!==stage))throw new Error('publication_actual_effect_required');
      if (kind === 'intent') {
        if(governed){const prepared=state.pendingDispatches.find((p:Row)=>p.directory===this.activePublicationEffect!.directory);if(!prepared||data.directory!==prepared.directory||data.requestSha256!==prepared.requestSha256||canonical(data.remotePreflight)!==canonical(prepared.remotePreflight)||!originals.request||hash(originals.request)!==prepared.blobs.request.sha256)throw new Error('publication_original_dispatch_changed');}
        this.publicationCurrent(id);
        if (stage === 'status' && state.stages.comment.lastState !== 'verified') throw new Error('publication_detail_not_verified');
        if (prior.intent && (!retrySource?.trim() || retrySource.length > 2048 || !prior.response?.rejected || prior.lastState === 'verified' || prior.attempts >= 3)) throw new Error('publication_request_already_registered');
      } else if (!prior.intent && kind !== 'problem') throw new Error('publication_intent_required');
      if (kind === 'started' && prior.started) throw new Error('publication_child_already_registered');
      if (kind === 'verified' && prior.lastState === 'verified' && canonical(prior.verified.remote) === canonical(data.remote)) return state;
      if (kind === 'problem' && prior.lastState === 'problem' && prior.problem.reason === data.reason) return state;
      if (kind === 'response' && prior.response) throw new Error('publication_response_already_recorded');
      const blobs: Row = {};
      for (const [name, b] of Object.entries(originals)) { const sha256 = hash(b); this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(sha256, b); this.blob(sha256); blobs[name] = { sha256, bytes: b.length }; }
      if(kind==='intent'&&(queueFormatVersion(this.db)>=20||governed)){queueFeatureVersion(this.db);this.event('member_publication_admitted','publication:'+id,{stage,planSha256:state.prepared.planSha256,documentSha256:state.prepared.documentSha256,...(governed?{publicationBindingSha256:this.activePublicationEffect!.binding.bindingSha256}:{})});}
      if(kind==='started'&&governed)this.event('authority_publication_start_admitted','publication:'+id,{stage,publicationBindingSha256:this.activePublicationEffect!.binding.bindingSha256});
      this.event(`publication_${kind}`, `publication:${id}`, { ...data, stage, ...(retrySource ? { retrySource } : {}), blobs });
      return this.publicationHistory(id);
    };return this.activePublicationEffect?action():this.transaction(action);
  }
  private blob(h: string): Buffer {
    const row = this.db.prepare('SELECT bytes FROM blobs WHERE hash=?').get(h) as Row | undefined;
    if (!row || hash(Buffer.from(row.bytes)) !== h) throw new Error('stored_evidence_hash_mismatch');
    return Buffer.from(row.bytes);
  }
  private item(id: string): Row { const r = this.db.prepare('SELECT * FROM items WHERE id=?').get(id) as Row | undefined; if (!r) throw new Error('queue_item_not_found'); return r; }
  private packet(id: number): Row { const r = this.db.prepare('SELECT * FROM packets WHERE id=?').get(id) as Row | undefined; if (!r) throw new Error('queue_packet_not_found'); return r; }
  private basePacketFingerprint(packet: Row, depth = 0): string {
    if (depth > 2) throw new Error('supplement_lineage_unverified');
    const summary = parse(packet, 'summary');
    if (summary.baseFingerprint) return summary.baseFingerprint;
    if (!summary.supplement) {
      // An old buggy importer could already have discarded a received chain.
      // Keep that history readable, but do not treat it as a new blank budget.
      if (this.db.prepare("SELECT 1 FROM packets WHERE item=? AND id<? AND json_type(summary,'$.supplement')='object'").get(packet.item, packet.id)) throw new Error('supplement_lineage_unverified');
      return packet.fingerprint;
    }
    const previous = this.packet(summary.supplement.previousPacket);
    if (previous.id >= packet.id || previous.item !== packet.item || ['manifest_hash', 'report_hash', 'context_hash'].some(k => previous[k] !== packet[k])) throw new Error('supplement_lineage_unverified');
    return this.basePacketFingerprint(previous, depth + 1);
  }
  private packetEvidence(packet: Row): { context: QueueContext; manifest: any; report: any } {
    const context = parseQueueContextBlob(this.blob(packet.context_hash)), manifest = JSON.parse(this.blob(packet.manifest_hash).toString()), report = JSON.parse(this.blob(packet.report_hash).toString());
    if(manifest.kind==='tongxu-development-task-source'||parse(packet,'summary').kind==='development-task')return this.taskRecords().evidence(packet);
    const references = [report.plan, ...report.inputs.map((i: any) => i.manifest), ...manifest.artifacts];
    if (report.failureOutput) references.push(report.failureOutput.stdout, report.failureOutput.stderr);
    for (const stage of report.stages) {
      if (stage.mergeOutput) references.push(stage.mergeOutput);
      for (const tool of stage.tools) for (const key of ['stdout', 'stderr', 'result', 'sandbox']) if (tool[key]) references.push(tool[key]);
    }
    for (const ref of references) this.blob(ref.sha256);
    const composition=parse(packet,'summary').composition;
    if(composition&&canonical(composeSubject(report,h=>this.blob(h)))!==canonical(composition))throw new Error('stored_composition_changed');
    const eventSources=parse(packet,'summary').eventSources;
    if(eventSources){
      if(!Array.isArray(eventSources)||!eventSources.length||eventSources.length>8||new Set(eventSources.map((r:Row)=>r.pr)).size!==eventSources.length)throw new Error('event_packet_material_invalid');
      const members=composition?currentMembers(composition):[manifest.candidate];
      for(const ref of eventSources){const source=storedEventMaterial(this.db,ref),member=members.find((c:Candidate)=>c.pr===ref.pr);if(!member||['repository','H','B','targetRef'].some(k=>source.candidate[k]!==member[k]))throw new Error('event_packet_candidate_mismatch');}
    }
    for (let s = parse(packet, 'summary').supplement; s; s = s.previous) {
      this.blob(s.priorJudgmentSha256);
      this.blob(s.priorInputSha256);
      for (const m of s.material) if (materialIdentity(this.blob(m.sha256)) !== m.identity) throw new Error('supplement_material_identity_changed');
    }
    const correction = parse(packet, 'summary').correction;
    if (correction) {
      const { sha256, ...binding } = correction;
      if (hash(canonical(binding)) !== sha256) throw new Error('receiver_correction_binding_changed');
      this.blob(correction.finalTextSha256); this.blob(correction.priorInputSha256); this.blob(correction.planSha256);
      for (const m of correction.material) this.blob(m.sha256);
    }
    const refutation=parse(packet,'summary').memberRefutation;if(refutation){if(!refutation.id||!refutation.sha256||hash(this.blob(refutation.sha256))!==refutation.sha256)throw new Error('member_refutation_material_changed');}
    return { context, manifest, report };
  }
  /** Explicit new evidence packet, never a retry of the prior native task. */
  supplementReceiver(id: string, fixed: { judgmentId: string; bindingHash: string; source: string; reason: string; material: Array<{ name: string; bytes: Buffer }> }): Row {
    return this.transaction(()=>this.supplementReceiverCurrent(id,fixed));
  }
  private supplementReceiverCurrent(id:string,fixed:{judgmentId:string;bindingHash:string;source:string;reason:string;material:Array<{name:string;bytes:Buffer}>},memberRefutation?:{id:string;sha256:string}):Row{
      if (queueFeatureVersion(this.db) < 6 || !this.supplementGuardInstalled()) throw new Error('receiver_supplements_not_enabled');
      const { op, receiver } = this.receiverOperation(id), item = this.item(op.item), packet = this.packet(op.packet), summary = parse(packet, 'summary');
      if (op.status !== 'complete' || receiver?.phase !== 'returned' || receiver.judgment?.verdict !== (memberRefutation?'RETURN_FOR_WORK':'INSUFFICIENT_EVIDENCE') || receiver.judgmentId !== fixed.judgmentId || receiver.bindingHash !== fixed.bindingHash || !receiver.controllerReturned) throw new Error('supplement_requires_completed_insufficient_judgment');
      this.packetEvidence(packet);
      for (const ref of Object.values(receiver.blobs) as Row[]) this.blob(ref.sha256);
      const material = fixed.material.map(m => ({ name: m.name, sha256: hash(m.bytes), bytes: m.bytes.length, identity: materialIdentity(m.bytes) }));
      if (!material.length || material.length > 30 || new Set(material.map(m => m.identity)).size !== material.length || material.reduce((n, m) => n + m.bytes, 0) > 768 * 1024) throw new Error('invalid_supplement_material');
      const identity = hash(canonical(material.map(m => m.identity).sort()));
      const known = (this.db.prepare("SELECT data FROM events WHERE kind='receiver_supplement_registered' AND object=? ORDER BY id").all(id) as Row[]).map(e => parse(e, 'data')).find(e => e.identity === identity);
      if (known) { this.packetEvidence(this.packet(known.packet)); return { ...known, duplicate: true, currentPacket: item.current_packet, modelDispatched: false }; }
      if (item.current_packet !== op.packet || item.observation_conflict || !this.receiverCandidateCurrent(item)) throw new Error('supplement_original_no_longer_current');
      if (this.db.prepare('SELECT 1 FROM claims WHERE target=?').get(op.target)) throw new Error('target_occupied_or_unknown');
      if ((summary.supplement?.depth ?? 0) >= 2 || this.receiverDispatchCount(item.id) >= 3) throw new Error('supplement_three_batch_limit');
      const oldInput = JSON.parse(this.blob(receiver.inputSha256).toString()), delivered = new Set<string>();
      for (const object of [oldInput, oldInput.data, ...Object.values(oldInput.data.evidence), receiver.judgment]) delivered.add(materialIdentity(Buffer.from(JSON.stringify(object))));
      for (const m of [...oldInput.data.material, ...oldInput.data.sources]) delivered.add(materialIdentity(Buffer.from(m.text)));
      for (const output of oldInput.data.evidence.outputs) for (const ref of Object.values(output.originals) as Row[]) if (ref.encoding === 'utf8') delivered.add(materialIdentity(Buffer.from(ref.text)));
      for (let s = summary.supplement; s; s = s.previous) for (const m of s.material) delivered.add(m.identity);
      if (material.every(m => delivered.has(m.identity))) throw new Error('supplement_contains_no_new_material');
      const judgment = Buffer.from(JSON.stringify(receiver.judgment)), priorJudgmentSha256 = hash(judgment);
      for (const bytes of [judgment, ...fixed.material.map(m => m.bytes)]) { this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(hash(bytes), bytes); this.blob(hash(bytes)); }
      const supplement = { depth: (summary.supplement?.depth ?? 0) + 1, previous: summary.supplement ?? null, previousPacket: op.packet, previousOperation: id, priorJudgmentSha256, priorInputSha256: receiver.inputSha256, priorBindingHash: receiver.bindingHash, priorJudgmentId: receiver.judgmentId, source: fixed.source, reason: fixed.reason, material, identity };
      const fingerprint = hash(canonical({ previous: packet.fingerprint, added: identity }));
      const inserted = this.db.prepare('INSERT INTO packets(item,fingerprint,manifest_hash,report_hash,context_hash,summary,created_at) VALUES(?,?,?,?,?,?,?)').run(item.id, fingerprint, packet.manifest_hash, packet.report_hash, packet.context_hash, JSON.stringify({ ...summary, baseFingerprint: this.basePacketFingerprint(packet), supplement,...(memberRefutation?{memberRefutation}:{}) }), now());
      const packetId = Number(inserted.lastInsertRowid);
      this.db.prepare('UPDATE items SET current_packet=? WHERE id=?').run(packetId, item.id);
      const result = { item: item.id, packet: packetId, previousPacket: op.packet, previousOperation: id, identity, fingerprint, depth: supplement.depth, mode: 'shadow', productionActionAllowed: false };
      this.event('receiver_supplement_registered', id, result);
      return { ...result, duplicate: false, currentPacket: packetId, modelDispatched: false };
  }
  import(packet: Packet): Row {
    if(packet.summary.actualMerge)throw new Error('actual_merge_original_import_required');
    return this.importPacket(packet);
  }
  importActualMerge(packet:Packet,objects:string,mergeObjects:string,reference:Buffer):Row{
    if(packet.summary.composition||!packet.summary.evidenceComplete)throw new Error('actual_version_test_binding_mismatch');
    const report=JSON.parse(packet.blobs.get(packet.reportHash)!.toString());
    const {composition,actualMerge}=actualMergeSubject(reference,packet.candidate,packet.context,packet.manifestHash,report,mergeObjects);
    const proof=compositionGitProof(objects,composition,compositionPrefixes(composition,report.stages),packet.reportHash);
    const receipt:ActualMergePacket={referenceSha256:actualMerge.referenceSha256,objects,mergeObjects};
    return this.transaction(()=>{
      upgradeActualMergeEventGuards(this.db);
      const blobs=new Map(packet.blobs).set(receipt.referenceSha256,reference);
      const result=this.importPacket({...packet,blobs,fingerprint:hash(canonical([packet.fingerprint,receipt])),
        summary:{...packet.summary,actualMerge:receipt}},undefined,fn=>fn());
      const saved=this.packet(result.packet);
      if(saved.report_hash!==packet.reportHash||canonical(parse(saved,'summary').actualMerge)!==canonical(receipt)||result.archived||result.observationConflict)
        throw new Error('actual_version_test_binding_mismatch');
      const bytes=Buffer.from(canonical({objects,proof})),sha=hash(bytes),key='composition-git:'+packet.reportHash;
      this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(sha,bytes);
      this.db.prepare('INSERT OR IGNORE INTO meta VALUES(?,?)').run(key,sha);
      if((this.db.prepare('SELECT value FROM meta WHERE key=?').get(key) as Row).value!==sha)
        throw new Error('formal_delivery_composition_git_original_is_fixed');
      return {...result,subjectSha256:composition.sha256,verificationSha256:packet.reportHash};
    });
  }
  private actualMergeOriginal(packet:Row){
    const original=parse(packet,'summary').actualMerge as ActualMergePacket|undefined;
    if(!original)return;
    const {context,manifest,report}=this.packetEvidence(packet);
    return actualMergeSubject(this.blob(original.referenceSha256),manifest.candidate,context,packet.manifest_hash,report,original.mergeObjects);
  }
  importComposition(packet:Packet,objects:string):Row{
    const composition=packet.summary.composition;
    if(!composition||!packet.summary.evidenceComplete)throw new Error('formal_delivery_composition_verification_changed');
    const report=JSON.parse(packet.blobs.get(packet.reportHash)!.toString()),prefixes=compositionPrefixes(composition,report.stages);
    const proof=compositionGitProof(objects,composition,prefixes,packet.reportHash),bytes=Buffer.from(canonical({objects,proof}));
    return this.transaction(()=>{
      const result=this.importPacket(packet,undefined,fn=>fn()),key='composition-git:'+packet.reportHash,sha=hash(bytes);
      this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(sha,bytes);
      this.db.prepare('INSERT OR IGNORE INTO meta VALUES(?,?)').run(key,sha);
      const saved=(this.db.prepare('SELECT value FROM meta WHERE key=?').get(key) as Row).value;
      if(saved!==sha){
        const original=JSON.parse(this.blob(saved).toString()) as CompositionGitOriginal;
        if(original.objects!==objects||!sameCompositionGit(original.proof,proof))throw new Error('formal_delivery_composition_git_original_is_fixed');
      }
      return result;
    });
  }
  private compositionGit(reportSha256:string,composition:Composition):CompositionGitOriginal|undefined{
    const saved=this.db.prepare('SELECT value FROM meta WHERE key=?').get('composition-git:'+reportSha256) as Row|undefined;
    if(!saved)return undefined;
    const original=JSON.parse(this.blob(saved.value).toString()) as CompositionGitOriginal;
    if(original.proof.verificationSha256!==reportSha256||original.proof.subjectSha256!==composition.sha256)
      throw new Error('formal_delivery_composition_verification_changed');
    return original;
  }
  importFormalCandidate(packet:Packet,operation:string,result?:Row):Row{
    return this.transaction(()=>{
      if(result)this.formalReviewRecords(fn=>fn()).finish(operation,result);
      const imported=this.importPacket(packet,operation,fn=>fn());
      this.eventRecords(fn=>fn()).reconcilePackets([imported.item]);
      return imported;
    });
  }
  private importPacket(packet:Packet,formalContinuation?:string,transaction:<T>(fn:()=>T)=>T=fn=>this.transaction(fn)):Row {
    return transaction(()=>{
      if ((this.db.prepare("SELECT value FROM meta WHERE key='repository'").get() as Row).value !== packet.candidate.repository.toLowerCase()) throw new Error('queue_repository_mismatch');
      if(packet.summary.composition){this.requireCompositionMode();if(canonical(composeSubject(JSON.parse(packet.blobs.get(packet.reportHash)!.toString()),h=>{const b=packet.blobs.get(h);if(!b)throw new Error('composition_original_missing');return b;}))!==canonical(packet.summary.composition))throw new Error('composition_import_changed');}
      const id = candidateKey(packet.candidate, packet.context,packet.summary.composition);
      for (const [digest, bytes] of packet.blobs) { if (hash(bytes) !== digest) throw new Error('invalid_import_blob'); this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(digest, bytes); this.blob(digest); }
      this.db.prepare('INSERT OR IGNORE INTO items(id,candidate,context,created_at) VALUES(?,?,?,?)').run(id, JSON.stringify(packet.candidate), JSON.stringify(packet.context), now());
      const item = this.item(id), previous = item.current_packet ? this.packet(item.current_packet) : undefined;
      const priorSummary = parse(previous, 'summary'), previousBase = previous ? this.basePacketFingerprint(previous) : undefined;
      const known = this.db.prepare('SELECT 1 FROM observations WHERE item=? AND manifest_hash=? AND report_hash=? AND context_hash=?').get(id, packet.manifestHash, packet.reportHash, packet.contextHash);
      const originalContinuation=formalContinuation!==undefined&&this.formalReviewRecords(fn=>fn()).candidateContinuation(formalContinuation,packet,item.current_packet,id);
      if(originalContinuation&&item.observation_conflict)throw new Error('observation_order_conflict');
      if (known&&(!originalContinuation||previous?.report_hash===packet.reportHash))
        return { item: id, packet: item.current_packet, duplicate: true, currentPacket: item.current_packet, mode: 'shadow' };
      if(!known)this.db.prepare('INSERT INTO observations VALUES(?,?,?,?,?,?)').run(id, packet.fingerprint, packet.manifestHash, packet.reportHash, packet.contextHash, now());
      const incoming = [packet.summary.observation, packet.summary.sourceObservation], watermark = [item.latest_observation, item.latest_source_observation];
      const order = incoming.map((value, i) => !value || !watermark[i] ? null : value < watermark[i] ? -1 : value > watermark[i] ? 1 : 0);
      // Conflict is a persistent state, not a property recomputed from the next pair.
      // Only an observation strictly beyond BOTH known watermarks can replace it.
      // Raw-byte novelty, equal times, new report IDs and one advancing dimension
      // cannot prove reconciliation. Keep raw hashes as evidence, not freshness.
      const jointlyNewer = incoming.every((value, i) => value && (!watermark[i] || value > watermark[i]));
      const conflict = !originalContinuation && Boolean(previous && (item.observation_conflict
        ? !jointlyNewer
        : order.includes(null) || (order.includes(-1) && order.includes(1)) || (order.every(n => n === 0) && previousBase !== packet.fingerprint)));
      const older = Boolean(previous && !originalContinuation && !conflict && order.includes(-1));
      const effectiveConflict = conflict;
      const maximum = incoming.map((value, i) => value && (!watermark[i] || value > watermark[i]) ? value : watermark[i] ?? null);
      this.db.prepare('UPDATE items SET latest_observation=?,latest_source_observation=?,observation_conflict=? WHERE id=?').run(maximum[0], maximum[1], effectiveConflict ? 1 : 0, id);
      // Deduplication is relative to the current state, not every fingerprint in history.
      if (previous && previousBase === packet.fingerprint && !originalContinuation && !item.observation_conflict && !conflict) {
        this.event(older ? 'older_duplicate_archived' : 'duplicate_observation_recorded', id, { packet: previous.id, observation: packet.summary.observation, sourceObservation: packet.summary.sourceObservation });
        return { item: id, packet: previous.id, duplicate: true, archived: older, currentPacket: item.current_packet, mode: 'shadow' };
      }
      // A fresh W1/W2 observation of this same candidate must not erase received
      // supplementary originals or reset the candidate's registered call budget.
      const supplement = priorSummary?.supplement, correction = priorSummary?.correction,eventSources=priorSummary?.eventSources,integration=priorSummary?.integration,memberRefutation=priorSummary?.memberRefutation;
      const compositionReviewRequirements=packet.summary.composition&&priorSummary?.compositionReviewRequirements;
      const inherited={...(supplement?{supplement}:{}),...(correction?{correction}:{}),...(eventSources?{eventSources}:{}),...(integration?{integration}:{}),...(memberRefutation?{memberRefutation}:{}),...(compositionReviewRequirements?{compositionReviewRequirements}:{})};
      const fingerprint = Object.keys(inherited).length ? hash(canonical({ base: packet.fingerprint,...inherited })) : packet.fingerprint;
      const summary = Object.keys(inherited).length ? { ...packet.summary, baseFingerprint: packet.fingerprint,...inherited } : packet.summary;
      const inserted = this.db.prepare('INSERT INTO packets(item,fingerprint,manifest_hash,report_hash,context_hash,summary,created_at) VALUES(?,?,?,?,?,?,?)').run(id, fingerprint, packet.manifestHash, packet.reportHash, packet.contextHash, JSON.stringify(summary), now());
      const packetId = Number(inserted.lastInsertRowid);
      if (!older && !conflict) this.db.prepare('UPDATE items SET current_packet=?,candidate=?,context=? WHERE id=?').run(packetId, JSON.stringify(packet.candidate), JSON.stringify(packet.context), id);
      this.event(conflict ? 'conflicting_observation_retained' : older ? 'older_observation_archived' : 'material_changed', id, { packet: packetId, fingerprint: packet.fingerprint });
      return { item: id, packet: packetId, duplicate: false, archived: older, observationConflict: effectiveConflict, currentPacket: this.item(id).current_packet, mode: 'shadow' };
    });
  }
  control(scope: string, kind: string, state: string, source: string): Row {
    if (!scope || scope.length > 128 || !source || source.length > 2048 || !['implementation', 'investment', 'merge'].includes(kind) || !['stopped', 'open'].includes(state)) throw new Error('invalid_shadow_control');
    return this.transaction(() => this.applyLocalControl(scope,kind,state,source));
  }
  scopeControls(){return new LocalScopeControls(this.db,fn=>this.transaction(fn),id=>this.authorityItem(id),(scope,kind,state,source)=>this.applyLocalControl(scope,kind,state,source));}
  private applyLocalControl(scope:string,kind:string,state:string,source:string):Row{
      const prior = this.db.prepare('SELECT * FROM controls WHERE scope=? AND kind=?').get(scope, kind) as Row | undefined;
      const revision = (prior?.revision ?? 0) + 1, at = now();
      this.db.prepare('INSERT INTO controls VALUES(?,?,?,?,?,?,?) ON CONFLICT(scope,kind) DO UPDATE SET stopped=excluded.stopped,revision=excluded.revision,source=excluded.source,requested_at=excluded.requested_at,effective_at=excluded.effective_at').run(scope, kind, state === 'stopped' ? 1 : 0, revision, source, at, at);
      this.event('shadow_control', scope, { kind, state, revision, source });
      return { scope, kind, state, revision, requestedAt: at, effectiveAt: at, effect: 'local_shadow_only', externalControl: 'unverified' };
  }
  private prerequisites(item: Row): string[] {
    const gaps: string[] = [], visiting = new Set<string>(), visited = new Set<string>();
    const walk = (row: Row) => {
      if (visiting.has(row.id)) { gaps.push('dependency_cycle'); return; }
      if (visited.has(row.id)) return;
      if (visited.size + visiting.size >= 1000) { gaps.push('dependency_scan_limit'); return; }
      visiting.add(row.id);
      if (row.observation_conflict) gaps.push(`observation_order_conflict:${row.id}`);
      for (const req of (parse(row, 'context') as QueueContext).requires.filter(r => r.blocks === 'shadow_review')) {
        const parent = this.db.prepare('SELECT * FROM items WHERE id=?').get(req.item) as Row | undefined;
        if (!parent || !parent.current_packet) { gaps.push(`missing_dependency:${req.item}`); continue; }
        const parentPacket = this.packet(parent.current_packet), candidate = parse(parent, 'candidate') as Candidate, summary = parse(parentPacket, 'summary');
        try { this.packetEvidence(parentPacket); } catch { gaps.push(`dependency_evidence_unreadable:${req.item}`); }
        if (candidate.H !== req.version) gaps.push(`dependency_version_mismatch:${req.item}`);
        if (req.type !== 'development' && req.type !== 'parent') gaps.push(`external_dependency_unverified:${req.item}`);
        if (!summary.evidenceComplete) gaps.push(`dependency_evidence_incomplete:${req.item}`);
        walk(parent);
      }
      visiting.delete(row.id); visited.add(row.id);
    };
    walk(item); return [...new Set(gaps)];
  }
  begin(id: string, run: string): Row {
    if (!run || run.length > 256 || run.includes('\0')) throw new Error('invalid_run_reference');
    return this.transaction(() => this.beginCurrent(id,run));
  }
  private beginCurrent(id:string,run:string):Row {
      const item = this.item(id);
      const existing = this.db.prepare('SELECT * FROM operations WHERE packet=?').get(item.current_packet) as Row | undefined;
      if (item.observation_conflict) return { blocked: ['observation_order_conflict'], originalOperation: existing?.id ?? null, next: existing?.status === 'running' ? 'evaluate_original_operation' : 'import_jointly_current_observation', mode: 'shadow' };
      if (existing) return { operation: existing.id, status: existing.status, duplicate: true, next: existing.status === 'merging' ? 'reconcile_original_merge' : existing.status === 'repairing' ? 'reconcile_original_repair' : existing.status === 'receiving' ? 'reconcile_original_receiver' : existing.status === 'running' ? 'evaluate_original_operation' : 'read_saved_result', mode: 'shadow' };
      const eventGaps=this.eventSourceGaps(item);if(eventGaps.length)return {blocked:eventGaps,next:'refresh_source_and_reconcile_material',mode:'shadow'};
      if (parse(this.packet(item.current_packet), 'summary').composition && !this.receiverCandidateCurrent(item)) return { blocked: ['composition_member_currentness_unverified'], next: 'import_jointly_current_observation', mode: 'shadow' };
      const context = parse(item, 'context') as QueueContext;
      if ((this.db.prepare("SELECT stopped FROM controls WHERE scope=? AND kind='investment'").get(context.scope.id) as Row | undefined)?.stopped) return { blocked: ['new_investment_stopped'], mode: 'shadow' };
      const blocked = this.prerequisites(item); if (blocked.length) return { blocked, mode: 'shadow' };
      const candidate = parse(item, 'candidate'), target = candidate.kind==='development-task'?'task-investigation:'+item.id:targetKey(candidate);
      if (this.db.prepare('SELECT operation FROM claims WHERE target=?').get(target)) return { blocked: ['target_occupied_or_unknown'], mode: 'shadow' };
      const seats = Number((this.db.prepare("SELECT value FROM meta WHERE key='seats'").get() as Row).value);
      if ((this.db.prepare('SELECT COUNT(*) AS count FROM claims').get() as Row).count >= seats) return { blocked: ['reception_seats_full'], mode: 'shadow' };
      const generation = (this.db.prepare('SELECT COALESCE(MAX(generation),0) AS n FROM operations WHERE target=?').get(target) as Row).n + 1;
      const operation = randomUUID();
      this.db.prepare("INSERT INTO operations(id,item,packet,target,generation,run_ref,status,started_at) VALUES(?,?,?,?,?,?,'running',?)").run(operation, id, item.current_packet, target, generation, run, now());
      this.db.prepare('INSERT INTO claims VALUES(?,?,?)').run(target, operation, generation);
      this.event('shadow_evaluation_started', operation, { item: id, packet: item.current_packet, generation });
      return { operation, generation, status: 'running', mode: 'shadow', next: 'evaluate_original_operation', externalActionSent: false };
  }
  private schedulingCurrent(selected?:readonly string[]){
    if(!this.db.prepare("SELECT 1 FROM meta WHERE key='bounded_event_source_profile'").get())throw new Error('bounded_event_source_not_configured');
    const all=selected?this.db.prepare('SELECT * FROM items WHERE id IN (SELECT value FROM json_each(?)) ORDER BY created_at,id').all(canonical(selected)) as Row[]:
      this.db.prepare('SELECT * FROM items ORDER BY created_at,id').all() as Row[];
    if(all.length>256)throw new Error('bounded_event_queue_limit');
    const rows:RankItem[]=all.map(item=>{
      const packet=this.packet(item.current_packet),summary=this.effectiveSummary(item,packet),candidate=parse(item,'candidate') as Candidate,context=parse(item,'context') as QueueContext;
      const op=this.db.prepare('SELECT * FROM operations WHERE packet=?').get(packet.id) as Row|undefined,result=parse(op,'result'),receiver=result?.receiver;
      const target=targetKey(candidate),active=Boolean(this.db.prepare('SELECT 1 FROM claims WHERE target=?').get(target)),waiting=[...this.prerequisites(item),...this.eventSourceGaps(item)];
      let current=!item.observation_conflict&&this.receiverCandidateCurrent(item),stage:RankItem['stage']=!op||op.status==='running'?'evaluate':'receive',classification:RankItem['classification']='ordinary';const evidence:string[]=[];
      try{this.packetEvidence(packet);}catch{current=false;waiting.push('stored_evidence_unreadable');}
      if(!summary.evidenceComplete){stage='materials';waiting.push('required_evidence_incomplete');}
      if(op?.status==='repairing')stage='repair';else if(op?.status==='merging')stage='merge';
      if(receiver){
        if(receiver.phase==='returned'&&current){
          try{
            this.reviewSource(op!.id,true);evidence.push(receiver.inputSha256,receiver.blobs['stdout.ndjson'].sha256);
            if(receiver.judgment.verdict==='RETURN_FOR_WORK'){classification='verified_return';stage='repair';}
            else if(receiver.judgment.verdict==='ACCEPT_WITHIN_SCOPE'){classification='verified_finish';const publication=this.publicationHistory(op!.id);stage=['comment','status'].every(name=>publication.stages[name]?.lastState==='verified')?'merge':'publish';}
            else stage='materials';
          }catch{stage='materials';waiting.push('original_judgment_unverified');}
        }else if(op?.status==='receiving')stage='receive';else stage='materials';
      }
      const stops=this.db.prepare('SELECT kind FROM controls WHERE scope=? AND stopped=1').all(context.scope.id) as Row[];
      if(stops.some(s=>s.kind==='investment'))waiting.push('new_investment_stopped');
      if(stage==='repair'&&stops.some(s=>s.kind==='implementation'))waiting.push('implementation_stopped');
      if(stage==='merge'&&stops.some(s=>s.kind==='merge'))waiting.push('merge_stopped');
      // This selector starts only the existing local evaluation. Other stages
      // remain concrete pending work for their separately bound consumers.
      if(['exact_merge_result_verified','actual_merge_result_verified'].includes(result?.merge?.phase))stage='finished';
      if(stage!=='evaluate'&&stage!=='finished')waiting.push(stage==='materials'?'material_or_arrangement_required':'bound_role_consumer_required:'+stage);
      let priority=0;
      const prefRow=this.db.prepare("SELECT data FROM events WHERE kind='source_preference_applied' AND json_extract(data,'$.preference.item')=? ORDER BY id DESC LIMIT 1").get(item.id) as Row|undefined;
      if(prefRow){const record=parse(prefRow,'data'),pref=parseQueuePreference(this.blob(record.sha256));if(pref.item!==item.id||canonical(pref)!==canonical(record.preference))throw new Error('stored_queue_preference_changed');priority=pref.priority;evidence.push(record.sha256);if(pref.mainIncident)classification='adopted_main_incident';}
      let estimatedCost:number|null=null;
      try{const report=JSON.parse(this.blob(packet.report_hash).toString()),tools=report.stages.flatMap((s:Row)=>s.tools);if(tools.length&&tools.every((t:Row)=>Number.isFinite(t.durationMs)&&t.durationMs>=0)){estimatedCost=tools.reduce((n:number,t:Row)=>n+t.durationMs,0);evidence.push(packet.report_hash);}}catch{}
      return {item:item.id,packet:packet.id,H:candidate.H,createdAt:item.created_at,current,waiting:[...new Set(waiting)],target,active,stage,classification,priority,estimatedCost,requires:context.requires.map(r=>({item:r.item,H:r.version})),evidence};
    });
    const history=(this.db.prepare("SELECT data FROM events WHERE kind='queue_ranked_evaluation_started' ORDER BY id DESC LIMIT 3").all() as Row[]).reverse().map(e=>parse(e,'data').history as SelectionHistory);
    return rankQueue(rows,history,Date.now());
  }
  scheduling(selected?:readonly string[]){return this.transaction(()=>this.schedulingCurrent(selected));}
  selectEvaluation(run:string):Row{
    if(!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(run))throw new Error('selection_run_reference_invalid');
    return this.transaction(()=>{
      const prior=this.db.prepare("SELECT data FROM events WHERE kind='queue_ranked_evaluation_started' AND object=?").get('selection:'+run) as Row|undefined;
      if(prior)return {...parse(prior,'data'),duplicate:true};
      if(!this.db.prepare("SELECT 1 FROM meta WHERE key='bounded_event_source_profile'").get())throw new Error('bounded_event_source_not_configured');
      const original=this.db.prepare("SELECT id FROM operations WHERE status='running' AND json_type(result,'$.formalReview') IS NOT 'object' ORDER BY started_at,id LIMIT 1").get() as Row|undefined;
      if(original)return {operation:original.id,duplicate:true,recovery:'evaluate_original_operation',modelTasksStarted:0};
      const ranking=this.schedulingCurrent();
      const selected=ranking.selected;if(!selected)return {selected:null,waiting:ranking.items.map(r=>({item:r.item,stage:r.stage,reasons:r.reasons})),modelTasksStarted:0};
      const started=this.beginCurrent(selected.item,run);if(started.blocked)return started;
      const record={...started,item:selected.item,packet:selected.packet,reasons:selected.reasons,policy:ranking.policy,history:{item:selected.item,class:selected.rank<2?'urgent':'ordinary',selectedAt:now()},modelTasksStarted:0};
      this.event('queue_ranked_evaluation_started','selection:'+run,record);return record;
    });
  }
  evaluate(id:string):Row{return this.transaction(()=>this.evaluateCurrent(id));}
  private evaluateCurrent(id:string):Row{
      const op = this.db.prepare('SELECT * FROM operations WHERE id=?').get(id) as Row | undefined;
      if (!op) throw new Error('operation_not_found');
      if (op.status === 'repairing') throw new Error('original_repair_pending');
      if (op.status === 'merging') throw new Error('original_managed_merge_pending');
      if (op.status === 'receiving') throw new Error('original_receiver_pending');
      if (op.status === 'messaging') throw new Error('original_message_resource_consumer_pending');
      if (op.status === 'complete') return { operation: id, duplicate: true, ...this.currentReceiverResult(op, parse(op, 'result')) };
      const claim = this.db.prepare('SELECT * FROM claims WHERE target=?').get(op.target) as Row | undefined;
      if (!claim || claim.operation !== id || claim.generation !== op.generation) throw new Error('operation_claim_mismatch');
      const item = this.item(op.item), packet = this.packet(op.packet);
      // A damaged unrelated candidate must not block this operation's intact evidence.
      const { context, manifest, report } = this.packetEvidence(packet);
      const summary = this.effectiveSummary(item, packet), gaps = [...summary.gaps, ...this.prerequisites({ ...item, context: JSON.stringify(context) }), 'independent_receiver_unavailable', 'production_authorization_unverified', 'pending_publish', 'live_candidate_and_rules_not_rechecked'];
      if (item.current_packet !== op.packet) gaps.push('newer_material_requires_own_evaluation');
      const controls = this.db.prepare('SELECT kind,stopped,revision FROM controls WHERE scope=? ORDER BY kind').all(context.scope.id);
      const result = { mode: 'shadow', status: 'evaluated', item: item.id, packet: op.packet, generation: op.generation, candidate: manifest.candidate, tree: summary.tree, evidenceComplete: summary.evidenceComplete, businessCorrectness: report.businessCorrectness, independentReception: 'pending', permissionModes: { shadow: 'active', perAction: 'unavailable', delegated: 'unavailable' }, productionActionAllowed: false, externalActionSent: false, gaps: [...new Set(gaps)], controls, originalOperations: summary.originalOperations, limitations: summary.limitations, next: 'review_fixed_materials_and_resolve_reported_gaps' };
      this.db.prepare("UPDATE operations SET status='complete',finished_at=?,result=? WHERE id=? AND status='running'").run(now(), JSON.stringify(result), id);
      this.db.prepare('DELETE FROM claims WHERE target=? AND operation=? AND generation=?').run(op.target, id, op.generation);
      this.event('shadow_evaluation_completed', id, { packet: op.packet, generation: op.generation });
      return { operation: id, ...result };
  }
  receiverEvidence(id: string): Row {
    const read=()=>{
      const { op } = this.receiverOperation(id), packet = this.packet(op.packet);
      const { context, manifest, report } = this.packetEvidence(packet);
      if(manifest.kind==='tongxu-development-task-source')throw new Error('development_task_requires_formal_candidate');
      const integration=this.integrationMaterial(packet,true,id);
      const outputs = report.stages.flatMap((stage: Row) => stage.tools.map((tool: Row) => ({ stage: stage.index, tool: tool.id,
        originals: Object.fromEntries(['stdout', 'stderr', 'result', 'sandbox'].filter(k => tool[k]).map(k => {
          const bytes = this.blob(tool[k].sha256); let text: string, encoding: string;
          try { text = new TextDecoder('utf8', { fatal: true }).decode(bytes); encoding = 'utf8'; } catch { text = bytes.toString('base64'); encoding = 'base64'; }
          return [k, { ...tool[k], encoding, text }];
        })) })));
      const supplements = [];
      for (let s = parse(packet, 'summary').supplement; s; s = s.previous) supplements.unshift({ ...s, previous: undefined, priorJudgment: JSON.parse(this.blob(s.priorJudgmentSha256).toString()), material: s.material.map((m: Row) => ({ ...m, text: new TextDecoder('utf8', { fatal: true }).decode(this.blob(m.sha256)) })) });
      const correction = parse(packet, 'summary').correction,memberRefutation=this.memberRefutationEvidence(packet,true);
      return { ...(memberRefutation?{memberRefutation}:{}),operation: id, packet: op.packet, fingerprint: packet.fingerprint, context, manifest, report, plan: JSON.parse(this.blob(report.plan.sha256).toString()), outputs,...(integration?{integration}:{}),
        ...(correction ? { correction: { ...correction, originalFinalText: this.blob(correction.finalTextSha256).toString(), material: correction.material.map((m: Row) => ({ ...m, text: new TextDecoder('utf8', { fatal: true }).decode(this.blob(m.sha256)) })), originalResultIsValidJudgment: false } } : {}),
        ...(parse(packet,'summary').composition?{composition:parse(packet,'summary').composition}:{}),
        sourceEvents:(parse(packet,'summary').eventSources??[]).map((r:Row)=>storedEventMaterial(this.db,r)),
        ...(supplements.length ? { supplements } : {}),
        ...(this.pairedPrerequisite(op.item) ? { prerequisite: this.pairedPrerequisite(op.item) } : {}),
        sourceArtifactScope: 'W1 artifact index included; selected exact-H source and reports supplied separately. Unprovided artifacts are not reviewed.' };
    };
    return this.db.isTransaction?read():this.transaction(read);
  }
  registerPair(plan: Buffer, firstItem: string, secondItem: string, source: string): Row {
    return this.transaction(() => {
      const id = hash(plan), prior = this.db.prepare("SELECT data FROM events WHERE kind='pair_registered'").get() as Row | undefined;
      if (prior) { const p = parse(prior, 'data'); if (p.id !== id) throw new Error('pair_already_bound'); this.blob(id); return { ...p, duplicate: true }; }
      const version = queueFeatureVersion(this.db);
      if (![6, 8, 9, 10, 11].includes(version) || !this.supplementGuardInstalled() || !this.receiverGuardsInstalled()) throw new Error('pair_requires_idle_format6');
      if (!source?.trim() || source.length > 2048 || firstItem === secondItem) throw new Error('invalid_pair_scope');
      const first = this.item(firstItem), second = this.item(secondItem), ac = parse(first, 'context'), bc = parse(second, 'context');
      if (canonical(ac.scope) !== canonical(bc.scope) || targetKey(parse(first, 'candidate')) === targetKey(parse(second, 'candidate'))) throw new Error('pair_requires_same_scope_distinct_targets');
      if ((this.db.prepare('SELECT COUNT(*) AS n FROM claims').get() as Row).n || (this.db.prepare("SELECT COUNT(*) AS n FROM operations WHERE status!='complete'").get() as Row).n) throw new Error('pair_requires_idle_queue');
      const fixed = (i: Row) => {
        const p = this.packet(i.current_packet); this.packetEvidence(p);
        if (i.observation_conflict || !this.receiverCandidateCurrent(i) || !this.effectiveSummary(i, p).evidenceComplete) throw new Error('pair_current_material_unverified');
        return { item: i.id, packet: p.id, fingerprint: p.fingerprint, candidate: parse(i, 'candidate') };
      };
      const requested = JSON.parse(plan.toString());
      if (![requested.first?.sha256, requested.second?.sha256].every(h => typeof h === 'string' && /^[a-f0-9]{64}$/.test(h))) throw new Error('pair_receiver_plan_binding_missing');
      const record = { id, source, first: { ...fixed(first), planSha256: requested.first.sha256 }, second: { ...fixed(second), planSha256: requested.second.sha256 }, schemaVersion: 1, scope: ac.scope };
      for (const f of [record.first, record.second]) {
        const prior = this.db.prepare('SELECT result FROM operations WHERE item=? AND packet=?').get(f.item, f.packet) as Row | undefined, r = parse(prior, 'result')?.receiver;
        if (r && r.planSha256 !== f.planSha256) throw new Error('paired_existing_receiver_plan_changed');
      }
      this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(id, plan);
      this.db.exec(pairPlanGuard + ';' + pairGuard + ';');setQueueFeatureVersion(this.db,version >= 8 ? version : 7); this.event('pair_registered', 'pair:' + id, record);
      return { ...record, duplicate: false };
    });
  }
  private pairFor(item: string): Row | undefined {
    const r = this.db.prepare("SELECT data FROM events WHERE kind='pair_registered' AND (json_extract(data,'$.first.item')=? OR json_extract(data,'$.second.item')=?)").get(item, item) as Row | undefined;
    if (!r) return undefined;
    const p = parse(r, 'data'); this.blob(p.id);
    for (const [name, sql] of [['pair_receiver_stage_guard', pairGuard], ['pair_receiver_plan_guard', pairPlanGuard]]) if ((this.db.prepare("SELECT sql FROM sqlite_schema WHERE name=?").get(name!) as Row | undefined)?.sql !== sql) throw new Error('pair_storage_guard_missing');
    return p;
  }
  private pairFixed(p: Row, side: 'first' | 'second'): Row {
    const f = p[side], i = this.item(f.item), packet = this.packet(f.packet);
    if (i.current_packet !== f.packet || packet.fingerprint !== f.fingerprint || i.observation_conflict || !this.receiverCandidateCurrent(i) || canonical(parse(i, 'candidate')) !== canonical(f.candidate)) throw new Error('paired_candidate_or_material_changed');
    this.packetEvidence(packet); return i;
  }
  private pairedPrerequisite(item: string): Row | undefined {
    const p = this.pairFor(item); if (!p) return undefined;
    this.pairFixed(p, p.first.item === item ? 'first' : 'second');
    if (p.first.item === item) return undefined;
    this.pairFixed(p, 'first');
    const op = this.db.prepare('SELECT * FROM operations WHERE item=? AND packet=?').get(p.first.item, p.first.packet) as Row | undefined;
    const r = op && parse(op, 'result')?.receiver;
    if (!op || op.status !== 'complete' || r?.phase !== 'returned' || r.judgment?.verdict !== 'ACCEPT_WITHIN_SCOPE') throw new Error('paired_upstream_reception_pending_or_not_accepted');
    if(!this.memberReceptionCurrent(op.item)||!this.integrationApplicability(op,r))throw new Error('paired_upstream_new_member_evidence_requires_reception');
    for (const ref of Object.values(r.blobs ?? {}) as Row[]) this.blob(ref.sha256);
    if (r.planSha256 !== p.first.planSha256) throw new Error('paired_upstream_plan_changed');
    this.blob(r.inputSha256); this.blob(r.systemSha256); this.blob(r.planSha256);
    const receipt = { pair: p.id, item: p.first.item, packet: op.packet, candidate: p.first.candidate, ...(r.subject?{subject:r.subject,subjectSha256:r.subjectSha256}:{}), operation: op.id, bindingHash: r.bindingHash, planSha256: r.planSha256, judgment: r.judgment, inputSha256: r.inputSha256, executionKind: r.executionKind, reportSha256: hash(r.judgment.report) };
    return { ...receipt, receiptSha256: hash(canonical(receipt)) };
  }
  pairedStatus(id: string): Row {
    return this.transaction(() => {
      const r = this.db.prepare("SELECT data FROM events WHERE kind='pair_registered' AND object=?").get('pair:' + id) as Row | undefined;
      if (!r) throw new Error('pair_not_found');
      const p = parse(r, 'data'); let prerequisite, blocked: string | null = null;
      try { prerequisite = this.pairedPrerequisite(p.second.item); } catch (e) { blocked = e instanceof Error ? e.message : 'pair_unknown'; }
      const operations = (this.db.prepare('SELECT * FROM operations WHERE packet IN (?,?) ORDER BY started_at,id').all(p.first.packet, p.second.packet) as Row[]).map(o => ({ ...o, result: this.currentReceiverResult(o, parse(o, 'result') ?? null) }));
      return { ...p, prerequisite: prerequisite ?? null, blocked, operations, productionActionAllowed: false };
    });
  }
  inspectPairedMaterial(id: string): Row {
    return this.transaction(() => {
      const row = this.db.prepare("SELECT data FROM events WHERE kind='pair_registered' AND object=?").get('pair:' + id) as Row | undefined;
      if (!row) throw new Error('pair_not_found');
      const p = parse(row, 'data'), item = this.pairFixed(p, 'second'), packet = this.packet(p.second.packet);
      const summary = this.effectiveSummary(item, packet);
      return { kind: 'paired-local-material-inspection', item: item.id, packet: packet.id, fingerprint: packet.fingerprint, candidate: parse(item, 'candidate'), evidenceComplete: summary.evidenceComplete, gaps: [...summary.gaps, ...this.prerequisites(item)], localMaterialInspected: true, newModelTasks: 0, productionActionAllowed: false };
    });
  }
  private pairPlanCheck(op: Row, planSha256: string): void {
    const p = this.pairFor(op.item); if (!p) return;
    const f = p.first.item === op.item ? p.first : p.second;
    if (op.packet !== f.packet || planSha256 !== f.planSha256) throw new Error('paired_receiver_plan_changed');
  }
  pairNote(id: string, phase: 'independent_inspection' | 'shared_waiting' | 'shared_consumed', data: Row): void {
    this.transaction(() => {
      const object = 'pair:' + id, kind = 'pair_' + phase;
      if (!this.db.prepare("SELECT 1 FROM events WHERE kind='pair_registered' AND object=?").get(object)) throw new Error('pair_not_found');
      const previous = this.db.prepare('SELECT data FROM events WHERE object=? AND kind=? ORDER BY id DESC LIMIT 1').get(object, kind) as Row | undefined;
      if (!previous || canonical(parse(previous, 'data')) !== canonical(data)) this.event(kind, object, data);
    });
  }
  private pairedApplicability(op: Row, receiver: Row): boolean {
    try { this.pairPlanCheck(op, receiver.planSha256); return canonical(this.pairedPrerequisite(op.item) ?? null) === canonical(receiver.prerequisite ?? null); } catch { return false; }
  }
  private receiverOperation(id: string): { op: Row; result: Row; receiver: Row | undefined } {
    const op = this.db.prepare('SELECT * FROM operations WHERE id=?').get(id) as Row | undefined;
    if (!op) throw new Error('operation_not_found');
    const result = parse(op, 'result'); return { op, result, receiver: result?.receiver };
  }
  static async observeReceiverRefusalState(directory:string,operation:string){
    const q=await this.connect(directory,true);
    try{
      q.db.exec('BEGIN');
      const state=q.receiverState(operation),r=state.receiver;
      const archived=r?.phase==='closed_unresolved'&&!r.invalidResult?
        registeredNativeReceiver(r,sha=>q.blob(sha),undefined,'refusal'):null;
      return {state,archived};
    }
    finally{if(q.db.isTransaction)q.db.exec('ROLLBACK');q.close();}
  }
  private receiverFinal(r:Row,missing:string){
    const native=registeredNativeReceiver(r,sha=>this.blob(sha));
    if(native)return native;
    const completed=r.blobs?.['completed.json'];
    if(!completed)throw new Error(missing);
    return JSON.parse(this.blob(completed.sha256).toString());
  }
  receiverState(id: string): Row {
    this.requireReceiverMode();
    const read=()=>{
      const { op, result, receiver } = this.receiverOperation(id);
      if (receiver) for (const ref of Object.values(receiver.blobs ?? {}) as Row[]) this.blob(ref.sha256);
      return { operation: id, status: op.status, result: this.currentReceiverResult(op, result), receiver, currentPacket: this.item(op.item).current_packet,
        ...(receiver ? { input: this.blob(receiver.inputSha256), system: this.blob(receiver.systemSha256), plan: this.blob(receiver.planSha256),...(receiver.promptAssemblySha256?{promptAssembly:this.blob(receiver.promptAssemblySha256)}:{}) } : {}) };
    };
    return this.db.isTransaction?read():this.transaction(read);
  }
  private receiverGate(op: Row,executionKind:string,planSha256?:string,locked?:ReadonlyMap<string,QueueStore>) {
    const item = this.item(op.item), packet = this.packet(op.packet), { context } = this.packetEvidence(packet);
    const ordinaryComposition=parse(packet,'summary').composition as Composition|undefined;
    const composition=ordinaryComposition??this.actualMergeOriginal(packet)?.composition;
    if(ordinaryComposition)this.requireCompositionMode();
    this.basePacketFingerprint(packet); this.pairedPrerequisite(op.item);this.memberRefutationEvidence(packet,true);
    if(!this.memberReceptionCurrent(item.id))throw new Error('member_return_requires_repair_or_refutation_reception');
    if (item.current_packet !== op.packet || item.observation_conflict || !this.effectiveSummary(item, packet).evidenceComplete || !this.receiverCandidateCurrent(item)) throw new Error('receiver_current_material_unverified');
    if (this.prerequisites(item).length) throw new Error('receiver_prerequisites_unmet');
    this.coordinationRecords(fn=>fn()).requireNormalReceiver(item.id,op.id,planSha256??parse(op,'result')?.receiver?.planSha256);
    if ((this.db.prepare("SELECT stopped FROM controls WHERE scope=? AND kind='investment'").get(context.scope.id) as Row | undefined)?.stopped) throw new Error('new_investment_stopped');
    const version = queueFeatureVersion(this.db);
    if (version === 5) throw new Error('receiver_supplements_require_format6');
    if (version >= 6 && this.receiverDispatchCount(item.id) >= 3) throw new Error('receiver_three_batch_limit');
    return composition?this.checkedFormalComposition(item.id,op.packet,executionKind,composition,locked):
      this.formalDeliveryReview(item.id,op.packet,executionKind);
  }
  private receiverDispatchCount(item: string): number {
    return (this.db.prepare("SELECT COUNT(*) AS n FROM operations WHERE item=? AND json_extract(result,'$.receiver.dispatchRegisteredAt') IS NOT NULL").get(item) as Row).n;
  }
  /** Later phase of the same operation; no second queue or automatic retries. */
  reserveReceiver(id: string, fixed: { plan: Buffer; input: Buffer; system: Buffer; promptAssembly?:Buffer;bindingHash: string; judgmentId: string; fingerprint: string; executionKind: string },observations:OwnerObservation[]=[],delivery?:ReceiverFormalCheckpoint|null): Row {
    this.requireReceiverMode();
    if (!this.receiverGuardsInstalled()) throw new Error('receiver_storage_guards_missing_enable_when_idle');
    if (queueFeatureVersion(this.db) >= 6 && !this.supplementGuardInstalled()) throw new Error('receiver_supplement_guard_missing_enable_when_idle');
    return this.transaction(() => {
      const { op, result, receiver } = this.receiverOperation(id);
      if (receiver) {
        if (receiver.planSha256 !== hash(fixed.plan)) throw new Error('receiver_plan_changed');
        return { duplicate: true, receiver };
      }
      if (op.status !== 'complete' || result?.status !== 'evaluated' || this.packet(op.packet).fingerprint !== fixed.fingerprint) throw new Error('receiver_shadow_evaluation_required');
      const formal=this.receiverGate(op,fixed.executionKind,hash(fixed.plan));
      requireReceiverFormalCheckpoint(formal,delivery);
      this.pairPlanCheck(op, hash(fixed.plan));
      const prerequisite = this.pairedPrerequisite(op.item);
      if (prerequisite && (prerequisite.executionKind !== fixed.executionKind || canonical(JSON.parse(fixed.input.toString()).data.evidence.prerequisite) !== canonical(prerequisite))) throw new Error('paired_input_prerequisite_mismatch');
      if (this.db.prepare('SELECT operation FROM claims WHERE target=?').get(op.target)) throw new Error('target_occupied_or_unknown');
      const seats = Number((this.db.prepare("SELECT value FROM meta WHERE key='seats'").get() as Row).value);
      if ((this.db.prepare('SELECT COUNT(*) AS n FROM claims').get() as Row).n >= seats) throw new Error('reception_seats_full');
      const generation = (this.db.prepare('SELECT COALESCE(MAX(generation),0) AS n FROM operations WHERE target=?').get(op.target) as Row).n + 1;
      for (const bytes of [fixed.plan, fixed.input, fixed.system]) this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(hash(bytes), bytes);
      const receiverPlan=JSON.parse(fixed.plan.toString());
      const single=formal&&'reference' in formal?formal:null,group=formal&&'composition' in formal?formal:null;
      const formalReview=single?.reference,formalComposition=group?.composition,workflow=formalReview??formalComposition;
      const formalCompositionSha256=formalComposition?hash(canonical(formalComposition)):undefined;
      if((workflow||receiverPlan.workflowRevision)&&!fixed.promptAssembly)throw new Error('receiver_frozen_workflow_required');
      if(fixed.promptAssembly){const assembly=JSON.parse(fixed.promptAssembly.toString());
        if(workflow||receiverPlan.workflowRevision!==undefined||receiverPlan.workflowPrompt!==undefined){
          inspectIntegrationAcceptance(assembly);
          if(workflow&&(workflow.workflowRevision!==assembly.revision||workflow.workflowPackageSha256!==assembly.packageSha256)||
             receiverPlan.workflowRevision!==undefined&&(receiverPlan.workflowRevision!==assembly.revision||canonical(receiverPlan.workflowPrompt)!==canonical(assembly)))
            throw new Error('receiver_workflow_prompt_changed');
        }else inspectRolePrompt(assembly,'receiver');
        if(assembly.system!==fixed.system.toString()||JSON.parse(fixed.input.toString()).binding.promptAssemblySha256!==hash(fixed.promptAssembly))throw new Error('receiver_prompt_assembly_binding_mismatch');this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(hash(fixed.promptAssembly),fixed.promptAssembly);}
      const composition=parse(this.packet(op.packet),'summary').composition as Composition|undefined;
      if(composition){this.requireCompositionMode();const input=JSON.parse(fixed.input.toString());if(input.binding.subjectSha256!==composition.sha256||canonical(input.binding.subject)!==canonical(composition.subject)||canonical(input.data.evidence.composition)!==canonical(composition))throw new Error('receiver_composition_input_mismatch');}
      const correction=parse(this.packet(op.packet),'summary').correction;
      if(correction){this.requireCorrections();const input=JSON.parse(fixed.input.toString());if(input.binding.correctionSha256!==correction.sha256||input.data.evidence.correction?.sha256!==correction.sha256||input.data.evidence.correction.originalFinalText!==this.blob(correction.finalTextSha256).toString())throw new Error('receiver_correction_input_mismatch');}
      const sourceEvents=(parse(this.packet(op.packet),'summary').eventSources??[]).map((r:Row)=>storedEventMaterial(this.db,r));
      if(this.eventSourceStates(this.item(op.item)).some(s=>s.registered)&&canonical(JSON.parse(fixed.input.toString()).data.evidence.sourceEvents)!==canonical(sourceEvents))throw new Error('receiver_event_source_input_mismatch');
      const integration=this.integrationMaterial(this.packet(op.packet),true,op.id),input=JSON.parse(fixed.input.toString());if(integration&&(input.binding.integrationSha256!==integration.sha256||input.binding.memberReturnEvidenceSha256!==integration.memberReturnEvidenceSha256||input.binding.memberRepairEvidenceSha256!==integration.memberRepairEvidenceSha256||canonical(input.data.evidence.integration)!==canonical(integration)))throw new Error('receiver_integration_input_mismatch');
      if(canonical(input.data.formalReview??null)!==canonical(formalReview??null))throw new Error('formal_delivery_review_required');
      const compositionInput=group&&delivery&&'composition' in delivery?
        {reference:formalComposition,reports:compositionReviewReports(group),issueVersions:delivery.issueVersions}:null;
      if(canonical(input.data.formalCompositionReview??null)!==canonical(compositionInput)||
         input.binding.formalCompositionSha256!==formalCompositionSha256||
         canonical(input.data.formalReviewReports??null)!==canonical(single?.reports??null)||
         formal&&(input.binding.materialSha256!==hash(canonical(input.data))||fixed.bindingHash!==hash(canonical(input.binding))))
        throw new Error('receiver_formal_review_input_binding_mismatch');
      const refutation=this.memberRefutationEvidence(this.packet(op.packet),true);if(refutation&&(input.binding.memberRefutationSha256!==refutation.sha256||canonical(input.data.evidence.memberRefutation)!==canonical(refutation)))throw new Error('member_refutation_input_mismatch');
      const governance=JSON.parse(fixed.plan.toString()).governance;
      const record = { ...(governance?{authorityIntent:governance.authorityIntent,resourceRequests:governance.resourceRequests}:{}),...(refutation?{memberRefutationSha256:refutation.sha256}:{}),judgmentId: fixed.judgmentId, bindingHash: fixed.bindingHash, contractVersion: 6, packetFingerprint: fixed.fingerprint, eventSourcePacket:op.packet,planSha256: hash(fixed.plan), inputSha256: hash(fixed.input), systemSha256: hash(fixed.system),
        ...(integration?{integrationSha256:integration.sha256,memberReturnEvidenceSha256:integration.memberReturnEvidenceSha256,...(integration.memberRepairEvidenceSha256?{memberRepairEvidenceSha256:integration.memberRepairEvidenceSha256}:{})}:{}),
        ...(fixed.promptAssembly?{promptAssemblySha256:hash(fixed.promptAssembly)}:{}),
        ...(formalReview?{formalReview}:{}),
        ...(formalComposition?{formalComposition,formalCompositionSha256}:{}),
        ...(correction ? { correctionSha256: correction.sha256, correctionOf: correction.previousOperation } : {}),
        ...(composition?{subject:composition.subject,subjectSha256:composition.sha256}:{}),
        ...(prerequisite ? { prerequisite } : {}), executionKind: fixed.executionKind, controllerPid: process.pid, controllerReturned: false, phase: 'reserved', registeredAt: now(), directory: join(this.directory, `receiver-${id}`) };
      this.integrationAdmission(op,'receiving',this.receiverAuthorityAdmission(op,record,fixed.plan,observations),record.planSha256);this.db.prepare("UPDATE operations SET status='receiving',generation=?,result=?,finished_at=NULL WHERE id=?").run(generation, JSON.stringify({ ...result, generation, shadowEvaluation: result, independentReception: 'running_or_unknown', receiver: record }), id);
      this.db.prepare('INSERT INTO claims VALUES(?,?,?)').run(op.target, id, generation);
      this.event('receiver_reserved', id, { generation, judgmentId: record.judgmentId, bindingHash: record.bindingHash });
      return { duplicate: false, receiver: record };
    });
  }
  private dispatchReceiver(id: string, bindingHash: string,observations:OwnerObservation[],delivery?:ReceiverFormalCheckpoint|null,locked?:ReadonlyMap<string,QueueStore>): void {
      if (!this.receiverGuardsInstalled()) throw new Error('receiver_storage_guards_missing_enable_when_idle');
      const { op, result, receiver } = this.receiverOperation(id);
      if (op.status !== 'receiving' || receiver?.phase !== 'reserved' || receiver.bindingHash !== bindingHash) throw new Error('receiver_dispatch_already_registered');
      this.pairPlanCheck(op, receiver.planSha256);
      const formal=this.receiverGate(op,receiver.executionKind,undefined,locked);
      requireReceiverFormalCheckpoint(formal,delivery);
      const single=formal&&'reference' in formal?formal.reference:null,group=formal&&'composition' in formal?formal.composition:null;
      if(canonical(receiver.formalReview??null)!==canonical(single)||
         canonical(receiver.formalComposition??null)!==canonical(group))throw new Error('formal_delivery_review_required');
      if (!this.pairedApplicability(op, receiver)) throw new Error('paired_prerequisite_changed_before_dispatch'); this.receiverClaim(op); receiver.phase = 'dispatch_registered'; receiver.dispatchRegisteredAt = now();
      result.externalActionSent = receiver.executionKind === 'fixture' ? false : 'unknown'; result.externalActionKind = 'readonly_model_request'; result.externalProductionActionSent = false;
      this.integrationAdmission(op,'receiving',this.receiverAuthorityAdmission(op,receiver,this.blob(receiver.planSha256),observations),receiver.planSha256);this.db.prepare('UPDATE operations SET result=? WHERE id=?').run(JSON.stringify(result), id); this.event('receiver_dispatch_registered', id, { bindingHash });
  }
  receiverDispatch(id:string,bindingHash:string,observations:OwnerObservation[]=[]):void{this.transaction(()=>this.dispatchReceiver(id,bindingHash,observations));}
  receiverEffect<T>(id:string,bindingHash:string,observations:OwnerObservation[],effect:()=>T,delivery?:ReceiverFormalCheckpoint|null):T{
    if(delivery&&'composition' in delivery)return this.withFormalCompositionEffect(delivery.originStores,(locked,assertFiles)=>{
      this.dispatchReceiver(id,bindingHash,observations,delivery,locked);
      assertFiles();
      return effect();
    });
    const send=(assertFiles:()=>void)=>{
      this.dispatchReceiver(id,bindingHash,observations,delivery);
      assertFiles();
      return effect();
    };
    return this.withFormalDeliveryEffect(delivery,assertFiles=>this.db.isTransaction?send(assertFiles):this.transaction(()=>send(assertFiles)));
  }
  receiverControllerReturned(id: string): void {
    this.transaction(() => {
      const { result, receiver } = this.receiverOperation(id);
      if (receiver?.controllerPid !== process.pid) throw new Error('receiver_controller_mismatch');
      receiver.controllerReturned = true; this.db.prepare('UPDATE operations SET result=? WHERE id=?').run(JSON.stringify(result), id);
    });
  }
  private receiverClaim(op: Row): void {
    const c = this.db.prepare('SELECT * FROM claims WHERE target=?').get(op.target) as Row | undefined;
    if (!c || c.operation !== op.id || c.generation !== op.generation) throw new Error('operation_claim_mismatch');
  }
  private eventSourceStates(item:Row):Row[]{if(parse(item,'candidate').kind==='development-task')return [];const composition=parse(this.packet(item.current_packet),'summary').composition;return (composition?currentMembers(composition):[parse(item,'candidate')]).map((c:Candidate)=>currentEventSource(this.db,effectiveEventCandidate(c,item.latest_source_observation),item.id,item.current_packet));}
  private eventSourceGaps(item:Row):string[]{return this.eventSourceStates(item).filter(s=>s.registered&&(!s.current||!s.materialBound)).map(s=>s.reason??'current_event_source_and_material_required');}
  private receiverCandidateCurrent(item: Row,ignoreIntegration=false,observingSentReview=false): boolean {
    if(!ignoreIntegration){try{this.integrationMaterial(this.packet(item.current_packet),true);}catch{return false;}}
    if(parse(item,'candidate').kind==='development-task'){this.taskRecords().current(item.id);return true;}
    if(this.eventSourceStates(item).some(s=>s.registered&&(!s.current||!s.materialBound)&&
        !(observingSentReview&&s.observationPending)))return false;
    // The actual merge is immutable. Its original closed-PR receipt and W2
    // tree, rather than another packet's open-PR watermark, fix this subject.
    if(parse(this.packet(item.current_packet),'summary').actualMerge){
      try{return !!this.actualMergeOriginal(this.packet(item.current_packet));}catch{return false;}
    }
    const primary = parse(item, 'candidate') as Candidate, context = parse(item, 'context') as QueueContext;
    const composition=parse(this.packet(item.current_packet),'summary').composition as Composition|undefined;
    const effective=(c:Candidate,watermark:string|null)=>({...c,observedAt:(!c.observedAt||watermark&&watermark>c.observedAt)?watermark:c.observedAt});
    const selected=(composition?currentMembers(composition):[primary]).map(c=>effective(c,item.latest_source_observation));
    // H/B/target changes create another item. Compare source observations across
    // the PR, never W2 completion/arrival time: a fresh test of old H is not new H.
    const others = this.db.prepare("SELECT items.candidate,items.context,items.latest_source_observation,items.latest_observation,items.observation_conflict,packets.summary FROM items JOIN packets ON packets.id=items.current_packet WHERE items.id!=? AND lower(json_extract(candidate,'$.repository'))=?").all(item.id, primary.repository.toLowerCase()) as Row[];
    for(const current of selected){
    for (const other of others) {
      const otherComposition=parse(other,'summary').composition as Composition|undefined, otherCandidates=(otherComposition?currentMembers(otherComposition):[parse(other,'candidate') as Candidate]).map(c=>effective(c,other.latest_source_observation)),otherContext=parse(other,'context') as QueueContext;
      for(const candidate of otherCandidates){
      if(candidate.pr!==current.pr)continue;
      // Equal candidate/context identities do not settle contradictory originals.
      // Reuse the joint source/execution ordering rule: only a later complete
      // observation can supersede a related conflict, never arrival time alone.
      if (other.observation_conflict && context.scope.id === otherContext.scope.id &&
        (!current.observedAt || !other.latest_source_observation || current.observedAt <= other.latest_source_observation ||
         !item.latest_observation || !other.latest_observation || item.latest_observation <= other.latest_observation)) return false;
      // A new context version in this same scope can make the selected task
      // ambiguous; it does not adopt another scope or grant any new permission.
      const sameContext = context.scope.id !== otherContext.scope.id || context.scope.version === otherContext.scope.version && context.arrangement.id === otherContext.arrangement.id && context.arrangement.version === otherContext.arrangement.version;
      if (candidate.H === current.H && candidate.B === current.B && candidate.targetRef === current.targetRef && sameContext) continue;
      if (!current.observedAt || !candidate.observedAt || candidate.observedAt >= current.observedAt) return false;
      }
    }
    }
    return true;
  }
  private requireReceiverFormalReview(op:Row,receiver:Row|undefined,locked?:ReadonlyMap<string,QueueStore>):ReceiverFormalReview|null{
    if(!receiver?.formalComposition&&!receiver?.formalReview)return null;
    const review=this.formalReceptionReview(op.item,op.packet,receiver.executionKind,locked);
    if(!review||('composition' in review?canonical(review.composition)!==canonical(receiver.formalComposition):
      canonical(review.reference)!==canonical(receiver.formalReview)))throw new Error('formal_delivery_review_required');
    return review;
  }
  private receiverFormalCurrent(op:Row,receiver:Row){
    try{this.requireReceiverFormalReview(op,receiver);return true;}catch{return false;}
  }
  private currentReceiverResult(op: Row, result: Row | null): Row | null {
    if (!result?.receiver) return result;
    const item = this.item(op.item), current = item.current_packet === op.packet && !item.observation_conflict && this.receiverCandidateCurrent(item) && this.memberReceptionCurrent(item.id) && this.integrationApplicability(op,result.receiver) && this.pairedApplicability(op, result.receiver)&&this.receiverFormalCurrent(op,result.receiver);
    return { ...result, receiver: { ...result.receiver, materialMatchedAtReturn: result.receiver.currentMaterialMatches, currentMaterialMatches: current },
      gaps: [...new Set([...result.gaps, ...(!current ? ['newer_material_requires_own_reception'] : [])])] };
  }
  finishReceiver(id: string, bindingHash: string, judgment: Row | null, originals: Record<string, Buffer>, closeSource?: string, invalid?: { reason: string; finalText: string }): Row {
    return this.transaction(() => {
      const { op, result, receiver } = this.receiverOperation(id);
      if (!receiver || receiver.bindingHash !== bindingHash) throw new Error('receiver_binding_mismatch');
      if (op.status === 'complete') return { operation: id, duplicate: true, ...this.currentReceiverResult(op, result) };
      if (op.status !== 'receiving' || (!judgment && !closeSource)) throw new Error('receiver_completion_unverified');
      this.receiverClaim(op); this.packetEvidence(this.packet(op.packet));
      if (invalid && (judgment || closeSource !== 'verified_completed_invalid_judgment' || !['receiver_final_binding_or_judgment_invalid','receiver_invalid_json','receiver_prerequisite_not_consumed','receiver_integration_not_consumed','receiver_member_refutation_not_consumed','receiver_formal_composition_not_consumed'].includes(invalid.reason) || (registeredNativeReceiver(receiver,sha=>this.blob(sha),originals)??JSON.parse(originals['completed.json']?.toString() ?? '{}')).finalText !== invalid.finalText || JSON.parse(originals['capture-status.json']?.toString() ?? '{}').status !== 'complete')) throw new Error('receiver_invalid_completion_proof_missing');
      if (invalid) originals = { ...originals, 'invalid-final.txt': Buffer.from(invalid.finalText) };
      const blobs: Record<string, Row> = {};
      for (const [name, bytes] of Object.entries(originals)) {
        const sha256 = hash(bytes); this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(sha256, bytes); blobs[name] = { sha256, bytes: bytes.length };
      }
      const item = this.item(op.item), current = item.current_packet === op.packet && !item.observation_conflict && this.receiverCandidateCurrent(item) && this.memberReceptionCurrent(item.id) && this.integrationApplicability(op,receiver) && this.pairedApplicability(op, receiver)&&this.receiverFormalCurrent(op,receiver);
      const r = { ...receiver, phase: judgment ? 'returned' : 'closed_unresolved', finishedAt: now(), judgment, closeSource: closeSource ?? null, blobs,
        ...(invalid ? { invalidResult: { kind: 'completed_invalid_judgment', reason: invalid.reason, finalTextSha256: hash(invalid.finalText), executionCompleted: true, validJudgment: false } } : {}),
        currentMaterialMatches: current, newTaskSentOnRecovery: false };
      // Files survive a rolled-back dispatch transaction. A missing queue
      // timestamp cannot turn a captured launch/input into proof of no send.
      const queueDispatchRegistered=Boolean(receiver.dispatchRegisteredAt),capturedInputPresent=Boolean(originals['stdin.ndjson']?.length),executionEvidence=['launch.json','process.json','stdout.ndjson'].filter(name=>Boolean(originals[name]?.length)),dispatchPossible=queueDispatchRegistered||capturedInputPresent||executionEvidence.length>0;
      const completed = { ...result, status: invalid ? 'receiver_invalid_result' : 'receiver_evaluated', receiver: r, independentReception: judgment ? receiver.executionKind === 'fixture' ? 'fixture_judgment_recorded' : receiver.subject?'composition_judgment_recorded':'judgment_recorded' : invalid ? 'completed_output_not_a_valid_judgment' : 'closed_without_judgment',
        productionActionAllowed: false, externalProductionActionSent: false, externalActionKind: 'readonly_model_request',
        externalActionSent: receiver.executionKind === 'fixture' ? false : judgment || invalid ? true : dispatchPossible ? 'unknown' : false,
        modelDispatchStatus: judgment ? 'returned_final' : invalid ? 'returned_invalid' : dispatchPossible ? 'submitted_or_unknown' : 'not_dispatched',modelRequestRegistered:queueDispatchRegistered,
        queueDispatchRegistered,dispatchCapture:{capturedInputPresent,inputSha256:capturedInputPresent?hash(originals['stdin.ndjson']!):null,executionEvidence,queueRegistrationMissing:dispatchPossible&&!queueDispatchRegistered},
        controlsAtReturn: this.db.prepare('SELECT kind,stopped,revision FROM controls WHERE scope=? ORDER BY kind').all(parse(item, 'context').scope.id),
        gaps: [...result.gaps.filter((g: string) => g !== 'independent_receiver_unavailable' || !judgment || receiver.executionKind === 'fixture'), ...(!current ? ['newer_material_requires_own_reception'] : []), ...(invalid ? ['receiver_judgment_invalid'] : !judgment ? ['original_receiver_result_unresolved'] : [])],
        next: judgment ? 'read_scoped_judgment_no_automatic_merge' : invalid ? 'read_invalid_original_explicit_bounded_correction_available' : 'retain_unresolved_original_no_automatic_retry' };
      this.db.prepare("UPDATE operations SET status='complete',finished_at=?,result=? WHERE id=?").run(now(), JSON.stringify(completed), id);
      this.db.prepare('DELETE FROM claims WHERE target=? AND operation=? AND generation=?').run(op.target, id, op.generation);
      this.event(judgment ? 'receiver_judgment_recorded' : invalid ? 'receiver_invalid_result_recorded' : 'receiver_closed_unresolved', id, { bindingHash, currentMaterialMatches: current, closeSource: closeSource ?? null });
      return { operation: id, ...completed };
    });
  }
  correctReceiver(id: string, plan: Buffer, material: Array<{ name: string; bytes: Buffer }>): Row {
    return this.transaction(() => {
      this.requireCorrections(); const { op, receiver } = this.receiverOperation(id), item = this.item(op.item), packet = this.packet(op.packet), summary = parse(packet, 'summary'), request = JSON.parse(plan.toString());
      const semanticPlan = hash(canonical(request)), known = this.db.prepare("SELECT data FROM events WHERE kind='receiver_correction_registered' AND object=?").get(id) as Row | undefined;
      if (known) { const prior = parse(known, 'data'); if (prior.semanticPlan !== semanticPlan || item.current_packet !== prior.packet) throw new Error('receiver_correction_plan_or_material_changed'); this.packetEvidence(this.packet(prior.packet)); return { ...prior, duplicate: true }; }
      let controllerEnded = receiver?.controllerReturned === true;
      if (!controllerEnded && receiver && Number.isSafeInteger(receiver.controllerPid) && receiver.controllerPid > 0) { try { process.kill(receiver.controllerPid,0); } catch (e) { controllerEnded = (e as NodeJS.ErrnoException).code === 'ESRCH'; } }
      if (op.status !== 'complete' || receiver?.phase !== 'closed_unresolved' || !receiver.invalidResult || !controllerEnded || request.bindingHash !== receiver.bindingHash || request.operation !== id) throw new Error('receiver_known_ended_invalid_result_required');
      if (summary.correction || this.receiverDispatchCount(item.id) >= 3) throw new Error('receiver_correction_limit');
      if (this.db.prepare("SELECT 1 FROM events WHERE kind='pair_registered' AND (json_extract(data,'$.first.item')=? OR json_extract(data,'$.second.item')=?)").get(item.id,item.id)) throw new Error('paired_correction_requires_new_explicit_binding');
      if (item.current_packet !== op.packet || item.observation_conflict || !this.receiverCandidateCurrent(item) || !this.effectiveSummary(item,packet).evidenceComplete || this.prerequisites(item).length) throw new Error('receiver_correction_source_no_longer_current');
      if ((this.db.prepare("SELECT stopped FROM controls WHERE scope=? AND kind='investment'").get(parse(item,'context').scope.id) as Row)?.stopped) throw new Error('new_investment_stopped');
      if (this.db.prepare('SELECT 1 FROM claims WHERE target=?').get(op.target)) throw new Error('target_occupied_or_unknown');
      for (const ref of Object.values(receiver.blobs) as Row[]) this.blob(ref.sha256);
      if (!request.source?.trim() || request.source.length > 2048 || !request.reason?.trim() || request.reason.length > 2048 || material.length > 10 || material.reduce((n,m)=>n+m.bytes.length,0)>512*1024) throw new Error('receiver_correction_scope_invalid');
      const refs = material.map(m => ({ name: m.name, sha256: hash(m.bytes), bytes: m.bytes.length }));
      for (const bytes of [plan, ...material.map(m => m.bytes)]) this.db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(hash(bytes),bytes);
      const binding = { previousOperation: id, previousPacket: op.packet, priorInputSha256: receiver.inputSha256, finalTextSha256: receiver.invalidResult.finalTextSha256, rejection: receiver.invalidResult.reason, planSha256: hash(plan), source: request.source, reason: request.reason, material: refs, depth: 1 };
      const correction = { ...binding, sha256: hash(canonical(binding)) }, fingerprint = hash(canonical({ previous: packet.fingerprint, correction }));
      const inserted = this.db.prepare('INSERT INTO packets(item,fingerprint,manifest_hash,report_hash,context_hash,summary,created_at) VALUES(?,?,?,?,?,?,?)').run(item.id,fingerprint,packet.manifest_hash,packet.report_hash,packet.context_hash,JSON.stringify({...summary,baseFingerprint:this.basePacketFingerprint(packet),correction}),now());
      const packetId = Number(inserted.lastInsertRowid); this.db.prepare('UPDATE items SET current_packet=? WHERE id=?').run(packetId,item.id);
      const saved = { item: item.id, operation: id, packet: packetId, semanticPlan, correctionSha256: correction.sha256, originalUnchanged: true, modelDispatched: false };
      this.event('receiver_correction_registered',id,saved);return {...saved,duplicate:false};
    });
  }
  private effectiveSummary(item: Row, packet: Row): Row {
    const original = parse(packet, 'summary');
    const linked=original.kind==='development-task'&&this.taskLinkRecords(fn=>fn()).state(item.id).some(l=>l.current);
    const summary=linked?{...original,gaps:original.gaps.filter((g:string)=>g!=='formal_candidate_not_attached'),limitations:['Development-task source and linked PR evidence retain separate identities.','Only declared paths were observed; this is not a task acceptance report.'],linkedCandidateAvailable:true}:original;
    return { ...summary, evidenceComplete: summary.evidenceComplete && !item.observation_conflict, gaps: [...summary.gaps, ...(item.observation_conflict ? ['observation_order_conflict'] : [])] };
  }
  private itemStatus(item: Row): Row {
    const composition = parse(this.packet(item.current_packet), 'summary').composition;
    if(composition)this.packetEvidence(this.packet(item.current_packet));
    return { id: item.id, candidate: parse(item, 'candidate'), ...(parse(item,'candidate').kind==='development-task'?{developmentTask:{...this.taskRecords().status(item.id),inbox:this.taskInboxRecords(fn=>fn()).status(item.id),controllerReturns:this.taskInboxRecords(fn=>fn()).controllerReturns(item.id),candidateLinks:this.taskLinkRecords(fn=>fn()).state(item.id)}}:{}), ...(composition ? { compositionCurrent: !item.observation_conflict && this.receiverCandidateCurrent(item) } : {}), currentPacket: item.current_packet, eventSource:this.eventSourceStates(item).map(s=>({registered:s.registered,current:s.current,materialBound:s.materialBound,reason:s.reason??null})), latestObservation: item.latest_observation, latestSourceObservation: item.latest_source_observation, observationConflict: Boolean(item.observation_conflict), context: parse(item, 'context'), summary: this.effectiveSummary(item, this.packet(item.current_packet)), dependencyGaps: this.prerequisites(item), ...(item.observation_conflict ? { materialHistory: (this.db.prepare('SELECT id,manifest_hash,report_hash,summary FROM packets WHERE item=? ORDER BY id').all(item.id) as Row[]).map(p => ({ packet: p.id, manifestHash: p.manifest_hash, reportHash: p.report_hash, summary: parse(p, 'summary') })) } : {}) };
  }
  // Read only original, registered capture blobs inside the same status
  // transaction. Never probe today's executable or follow a recorded path.
  private receiverMetadata(receiver: Row | undefined): Row {return registeredReceiverMetadata(receiver,sha=>this.blob(sha));}
  candidateStatuses(candidate:Pick<Candidate,'repository'|'pr'|'H'|'targetRef'>&Partial<Pick<Candidate,'B'>>){
    return this.transaction(()=>{
      const rows=this.db.prepare(`SELECT * FROM items WHERE lower(json_extract(candidate,'$.repository'))=?
        AND json_extract(candidate,'$.pr')=? AND json_extract(candidate,'$.H')=? AND json_extract(candidate,'$.targetRef')=?
        AND (? IS NULL OR json_extract(candidate,'$.B')=?) ORDER BY created_at,id`)
        .all(candidate.repository.toLowerCase(),candidate.pr,candidate.H,candidate.targetRef,candidate.B??null,candidate.B??null) as Row[];
      return rows.map(item=>this.itemStatus(item));
    });
  }
  status(receiverMetadataFor: readonly string[] = [], invalidOutputFor: readonly string[] = [], collaborationFor: readonly string[] = [], selected?:readonly string[]): Row {
    this.db.exec('BEGIN');
    try {
      const ids=selected===undefined?[]:[JSON.stringify(selected)];
      const filter=selected===undefined?'':' IN (SELECT value FROM json_each(?))';
      const items=(this.db.prepare('SELECT * FROM items'+(filter?' WHERE id'+filter:'')+' ORDER BY created_at,id').all(...ids) as Row[])
        .map(item=>this.itemStatus(item));
      const scopedOperations=this.db.prepare('SELECT * FROM operations'+(filter?' WHERE item'+filter:'')+' ORDER BY started_at,id').all(...ids) as Row[];
      const publications = (this.db.prepare("SELECT DISTINCT object FROM events WHERE kind='publication_prepared'"+
        (filter?" AND object IN (SELECT 'publication:'||id FROM operations WHERE item"+filter+")":"")+
        " ORDER BY object").all(...ids) as Row[]).map(e => { const p = this.publicationHistory(e.object.slice(12)); return { operation: p.operation, publicationId: p.prepared.publicationId, comment: p.stages.comment.lastState ?? 'pending', status: p.stages.status.lastState ?? 'pending', githubState: p.document.status.state, judgment: p.document.judgment, materialDigest: p.document.materialDigest, commentReference: p.stages.comment.verified?.remote ?? null, recordedAt: p.stages.status.verified?.at ?? p.prepared.at, historicalReceiverResultUnmodified: true }; });
      const result = { schemaVersion: queueFormatVersion(this.db), receiverEnabled: [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16].includes(queueFeatureVersion(this.db)), mode: 'shadow', repository: (this.db.prepare("SELECT value FROM meta WHERE key='repository'").get() as Row).value, productionActionAllowed: false, publisher: 'explicit_result_publication', publications, independentReceiver: 'explicit_cli_requires_preflight', items, controls: this.db.prepare('SELECT * FROM controls ORDER BY scope,kind').all(), claims: this.db.prepare('SELECT * FROM claims').all(), operations: scopedOperations.map(o => ({ ...o, result: this.currentReceiverResult(o, parse(o, 'result') ?? null), recovery: o.status === 'merging' ? 'merge_unknown_reconcile_original_operation' : o.status === 'repairing' ? 'repair_unknown_reconcile_original_operation' : o.status === 'receiving' ? 'receiver_unknown_reconcile_original_operation' : o.status === 'running' ? 'result_unknown_evaluate_original_operation' : null })), events: this.db.prepare('SELECT * FROM events ORDER BY id').all() };
      for (const operation of result.operations as Row[]) if (receiverMetadataFor.includes(operation.item)) Object.assign(operation, { nativeExecution: this.receiverMetadata(operation.result?.receiver) });
      for (const operation of result.operations as Row[]) if (invalidOutputFor.includes(operation.id) && operation.result?.receiver?.invalidResult) operation.invalidOutput = this.blob(operation.result.receiver.invalidResult.finalTextSha256).toString();
      const collaboration=Object.fromEntries(collaborationFor.map(id=>[id,this.collaborationView().state(id)]));
      this.db.exec('COMMIT'); return {...result,...(collaborationFor.length?{collaboration}:{})};
    } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
}

function parseQueueContextBlob(bytes: Buffer): QueueContext { return JSON.parse(bytes.toString()) as QueueContext; }
