import {ReceptionControls} from './reception-controls.js';
import type {CompositionReviewAction} from './composition-review-controls.js';
import {sameFormalPR,type FormalDeliveryContext,type FormalPRIdentity} from './formal-delivery-context.js';
import {assertOrdinaryFormalWork,ordinaryFormalWork,storedDeliveryWork} from './formal-delivery-work.js';
import {FormalReviewControls,type FormalSourceReader,type FormalWorkbenchProject,type ResolveFormalWork} from './formal-review-controls.js';
import {SharedTestConfirmationRequired,IssueImplementationControls,withSupplementDisplay,readSupplementIssue} from './issue-implementation-controls.js';
import {ProjectChat,repairPredecessorMatches,type ProjectChatScope,type SupplementGroup,type SupplementTarget,type SupplementTargets} from './project-chat.js';
import {ProjectWork} from './project-work.js';
import {sameSupplementEnvironment,withSupplementContext,type SupplementEnvironmentReview,type SupplementVerification} from './project-supplement-planning.js';
import type {SupplementReviewInput} from './project-supplement-review.js';
import {ProjectWorkOwner,workOwnerPage} from './project-work-owner.js';
import {AISettings,validateAISettingsConfig,withAIPreferences,type AISettingsConfig,type AIPreferenceSnapshot} from './ai-settings.js';
import type {inspectAIProvider} from './ai-catalog.js';
import {validateProjectChatConfig,type ProjectChatConfig} from './project-chat-contract.js';
import {GitHubProjects,GitHubProjectError,type GitHubReaderFactory} from './github-projects.js';
import { readFile } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { QueueStore } from './queue-store.js';
import { regular } from './repair-workspace.js';
import { hash } from './snapshot.js';
import {canonical} from './comparison.js';
import {repoPattern} from './contract.js';
import type {OriginalImplementationContactHost} from './task-contact-choice.js';
import type {FormalProjectWork,ReadRepairInbox} from './formal-repair-inbox.js';
import {TaskControls,TaskControlRegistrationError} from './task-controls.js';
import {exactKeys,isAuthorityDigest} from './authority-contract.js';
import {messagePath} from './message-contract.js';
import type {DeliverySelection} from './delivery-controls.js';
import {DeliveryWorkspaceControls} from './delivery-workspace-controls.js';
import {DeliveryExecutionControls} from './delivery-execution-controls.js';
import {OwnerControls} from './owner-controls.js';
import {ScopeFollowupControls} from './scope-followup-controls.js';
import {OrganizationControls} from './organization-controls.js';
import {OverallControls,validateOverallSelections,type OverallSelection} from './overall-controls.js';
import type {WorkbenchRuntimeIdentity} from './workbench-launch.js';
import {QueueEventControls} from './queue-event-controls.js';
import {SourceTickLoop,validateEventPolling,type EventPollingSelection} from './event-loop.js';
import {SecretaryControls} from './secretary-controls.js';
import {ReturnControls} from './return-controls.js';

type Row = Record<string, any>;
const supplementLineagePending='formal_repair_supplement_lineage_pending';
export type WorkbenchPlan = {
  schemaVersion: 1; kind: 'tongxu-local-workbench'|'tongxu-controlled-workbench'; title: string; goal: string;
  sources: Array<{ id: string; title: string; store: string; item: string; formalPR?:FormalPRIdentity }>;
  controls?:{path:string;sha256:string};
  deliveries?:DeliverySelection[];
  deliveryExecutions?:{path:string;sha256:string};
  ownerControls?:string[];
  organization?:{path:string;sha256:string};
  overallReviews?:OverallSelection[];
  eventControls?:{path:string;sha256:string};
  eventPolling?:EventPollingSelection[];
  secretary?:{path:string;sha256:string};
  returnControls?:{path:string;sha256:string};
  issueImplementation?:{path:string;sha256:string};
  projectWork?:{path:string;sha256:string};
  formalReview?:{path:string;sha256:string};
  receptionControls?:{path:string;sha256:string};
  githubProjects?:true;
  projectSecretary?:ProjectChatConfig;
  aiSettings?:AISettingsConfig;
};
const text = (v: unknown, max: number): v is string => typeof v === 'string' && !!v.trim() && v.length <= max && !v.includes('\0');
export function parseWorkbenchPlan(bytes: Buffer): WorkbenchPlan {
  const p = JSON.parse(bytes.toString());
  // Installation can add a formal source while retaining the original eight.
  // This mode already filters sources and controls by the verified project.
  const sourceLimit=p.kind==='tongxu-controlled-workbench'&&p.githubProjects===true&&p.formalReview?9:8;
  if (p.schemaVersion !== 1 || !['tongxu-local-workbench','tongxu-controlled-workbench'].includes(p.kind) || !text(p.title, 100) || !text(p.goal, 1000) || !Array.isArray(p.sources) || !p.sources.length&&!p.githubProjects || p.sources.length > sourceLimit) throw new Error('invalid_workbench_plan');
  if(p.kind==='tongxu-controlled-workbench'?(p.controls?!exactKeys(p.controls,['path','sha256'])||!messagePath(p.controls.path)||!isAuthorityDigest(p.controls.sha256):!p.deliveries?.length&&!p.ownerControls?.length&&!p.organization&&!p.overallReviews?.length&&!p.eventControls&&!p.eventPolling&&!p.secretary&&!p.returnControls&&!p.issueImplementation&&!p.projectWork&&!p.formalReview&&!p.receptionControls):Object.hasOwn(p,'controls')||Object.hasOwn(p,'ownerControls')||Object.hasOwn(p,'organization')||Object.hasOwn(p,'overallReviews')||Object.hasOwn(p,'deliveryExecutions')||Object.hasOwn(p,'eventControls')||Object.hasOwn(p,'eventPolling')||Object.hasOwn(p,'secretary')||Object.hasOwn(p,'returnControls')||Object.hasOwn(p,'issueImplementation')||Object.hasOwn(p,'projectWork')||Object.hasOwn(p,'formalReview')||Object.hasOwn(p,'receptionControls'))throw new Error('invalid_workbench_controls');
  if(Object.hasOwn(p,'receptionControls')&&(!exactKeys(p.receptionControls,['path','sha256'])||!messagePath(p.receptionControls.path)||!isAuthorityDigest(p.receptionControls.sha256)))throw new Error('reception_control_configuration_invalid');
  if(Object.hasOwn(p,'formalReview')&&(!exactKeys(p.formalReview,['path','sha256'])||!messagePath(p.formalReview.path)||!isAuthorityDigest(p.formalReview.sha256)))throw new Error('formal_workbench_configuration_invalid');
  if(Object.hasOwn(p,'issueImplementation')&&(!p.githubProjects||!exactKeys(p.issueImplementation,['path','sha256'])||!messagePath(p.issueImplementation.path)||!isAuthorityDigest(p.issueImplementation.sha256)))throw new Error('implementation_workbench_configuration_invalid');
  if(Object.hasOwn(p,'projectWork')&&(!p.githubProjects||!p.projectSecretary||!exactKeys(p.projectWork,['path','sha256'])||!messagePath(p.projectWork.path)||!isAuthorityDigest(p.projectWork.sha256)))throw new Error('project_work_configuration_invalid');
  if(Object.hasOwn(p,'returnControls')&&(!exactKeys(p.returnControls,['path','sha256'])||!messagePath(p.returnControls.path)||!isAuthorityDigest(p.returnControls.sha256)))throw new Error('invalid_workbench_return_controls');
  if(Object.hasOwn(p,'eventControls')&&(!exactKeys(p.eventControls,['path','sha256'])||!messagePath(p.eventControls.path)||!isAuthorityDigest(p.eventControls.sha256)))throw new Error('invalid_workbench_event_controls');
  if(Object.hasOwn(p,'secretary')&&(!exactKeys(p.secretary,['path','sha256'])||!messagePath(p.secretary.path)||!isAuthorityDigest(p.secretary.sha256)))throw new Error('invalid_workbench_secretary');
  if(Object.hasOwn(p,'deliveryExecutions')&&(!p.ownerControls?.length||!exactKeys(p.deliveryExecutions,['path','sha256'])||!messagePath(p.deliveryExecutions.path)||!isAuthorityDigest(p.deliveryExecutions.sha256)))throw new Error('invalid_workbench_delivery_executions');
  if(Object.hasOwn(p,'organization')&&(!exactKeys(p.organization,['path','sha256'])||!messagePath(p.organization.path)||!isAuthorityDigest(p.organization.sha256)))throw new Error('invalid_workbench_organization');
  if(Object.hasOwn(p,'githubProjects')&&p.githubProjects!==true)throw new Error('invalid_workbench_github_projects');
  if(p.projectSecretary!==undefined){if(!p.githubProjects)throw new Error('project_chat_requires_github');validateProjectChatConfig(p.projectSecretary);}
  if(p.aiSettings!==undefined){if(!p.githubProjects)throw new Error('ai_settings_requires_github');validateAISettingsConfig(p.aiSettings);}
  const ids = new Set(), tasks = new Set();
  for (const s of p.sources) {
    if (!s || typeof s.id !== 'string' || !/^[a-z0-9-]{1,64}$/.test(s.id) || !text(s.title, 100) || !/^[a-f0-9]{64}$/.test(s.item) || typeof s.store !== 'string' || !isAbsolute(s.store) || resolve(s.store) !== s.store || ids.has(s.id) || tasks.has(s.store + ':' + s.item)) throw new Error('invalid_workbench_source');
    if(Object.hasOwn(s,'formalPR')&&(!exactKeys(s.formalPR,['repository','pr'])||typeof s.formalPR.repository!=='string'||
      !repoPattern.test(s.formalPR.repository)||!Number.isSafeInteger(s.formalPR.pr)||s.formalPR.pr<1))throw new Error('invalid_workbench_formal_pr');
    ids.add(s.id); tasks.add(s.store + ':' + s.item);
  }
  if(Object.hasOwn(p,'deliveries')){if(!Array.isArray(p.deliveries)||!p.deliveries.length||p.deliveries.length>8)throw new Error('invalid_workbench_deliveries');const entries=new Set(),batches=new Set();for(const d of p.deliveries){if(!exactKeys(d,['id','source','batchSha256'])||typeof d.id!=='string'||!/^[a-z0-9-]{1,64}$/.test(d.id)||entries.has(d.id)||!ids.has(d.source)||!isAuthorityDigest(d.batchSha256)||batches.has(d.source+':'+d.batchSha256))throw new Error('invalid_workbench_delivery');entries.add(d.id);batches.add(d.source+':'+d.batchSha256);}}
  if(Object.hasOwn(p,'ownerControls')&&(!Array.isArray(p.ownerControls)||!p.ownerControls.length||p.ownerControls.length>8||new Set(p.ownerControls).size!==p.ownerControls.length||p.ownerControls.some((id:unknown)=>!ids.has(id))))throw new Error('invalid_workbench_owner_controls');
  if(Object.hasOwn(p,'overallReviews'))validateOverallSelections(p.overallReviews,[...ids] as string[]);
  if(Object.hasOwn(p,'eventPolling'))validateEventPolling(p.eventPolling,p.sources);
  return { schemaVersion: 1, kind: p.kind, title: p.title, goal: p.goal, sources: p.sources.map((s: Row) => ({ id: s.id, title: s.title, store: s.store, item: s.item,...(s.formalPR?{formalPR:s.formalPR}:{}) })),...(p.controls?{controls:p.controls}:{}),...(p.deliveries?{deliveries:p.deliveries}:{}),...(p.deliveryExecutions?{deliveryExecutions:p.deliveryExecutions}:{}),...(p.ownerControls?{ownerControls:p.ownerControls}:{}),...(p.organization?{organization:p.organization}:{}),...(p.overallReviews?{overallReviews:p.overallReviews}:{}),...(p.eventControls?{eventControls:p.eventControls}:{}),...(p.eventPolling?{eventPolling:p.eventPolling}:{}),...(p.secretary?{secretary:p.secretary}:{}),...(p.returnControls?{returnControls:p.returnControls}:{}),...(p.githubProjects?{githubProjects:true as const}:{}),...(p.projectSecretary?{projectSecretary:p.projectSecretary}:{}),...(p.aiSettings?{aiSettings:p.aiSettings}:{}),...(p.issueImplementation?{issueImplementation:p.issueImplementation}:{}),...(p.projectWork?{projectWork:p.projectWork}:{}),...(p.formalReview?{formalReview:p.formalReview}:{}),...(p.receptionControls?{receptionControls:p.receptionControls}:{}) };
}
export function receptionStage(o: Row) {
  const r = o.result?.receiver;
  if (!r) return o.status === 'running' ? 'local_inspection_pending' : 'not_dispatched';
  if (r.phase === 'returned' && r.judgment) return r.currentMaterialMatches === false ? 'historical_result' : 'returned';
  if (r.invalidResult) return 'returned_invalid';
  if (r.phase === 'closed_unresolved') return 'closed_unresolved';
  return r.phase === 'reserved' ? 'preparing' : 'submitted_or_unknown';
}
const safeError = (e: unknown) => e instanceof Error && /^[a-z0-9_]+$/.test(e.message) ? e.message : 'source_unavailable';
type StoreSnapshot = { value: Row; observedAt: string } | { error: string; observedAt: string };
async function selectedSnapshot(store:string,selected:string[]):Promise<StoreSnapshot>{
  try{return {value:await QueueStore.observe(store,selected,[],selected,selected),observedAt:new Date().toISOString()};}
  catch(e){return {error:safeError(e),observedAt:new Date().toISOString()};}
}
async function stores(p: WorkbenchPlan) {
  return new Map<string, StoreSnapshot>(await Promise.all([...new Set(p.sources.map(s => s.store))].map(async store => {
    const selected=p.sources.filter(s=>s.store===store).map(s=>s.item);
    return [store,await selectedSnapshot(store,selected)] as const;
  })));
}
function judgment(o: Row) {
  const j = o.result?.receiver?.judgment;
  return j ? { id: j.judgmentId, verdict: j.verdict, reportSha256: hash(j.report), findings: [0, 1, 2].map(priority => ({ priority, count: j.findings.filter((f: Row) => f.priority === priority).length })) } : null;
}
function publication(pub: Row | undefined) {
  if (!pub) return null;
  const { githubState, ...record } = pub;
  // The publisher records verified only after exact remote readback. Its
  // desired value alone is not evidence of a send or a current GitHub state.
  return { ...record, plannedGithubState: githubState, recordedGithubState: pub.status === 'verified' ? githubState : null, remoteRechecked: false };
}
export async function workbenchState(p: WorkbenchPlan) {
  const snapshots = await stores(p), tasks: Row[] = [], events: Row[] = [];
  const pairSnapshots=new Map(snapshots);
  for (const s of p.sources) {
    const shared=snapshots.get(s.store)!;
    const snapshot='error' in shared&&p.sources.some(other=>other.store===s.store&&other.item!==s.item)?
      await selectedSnapshot(s.store,[s.item]):shared;
    const base = { id: s.id, title: s.title, observedAt: snapshot.observedAt };
    if ('error' in snapshot) { tasks.push({ ...base, available: false, error: snapshot.error }); continue; }
    pairSnapshots.set(s.store,snapshot);
    const q = snapshot.value, item = q.items.find((i: Row) => i.id === s.item);
    if (!item) { tasks.push({ ...base, available: false, error: 'selected_task_not_found' }); continue; }
    const ops = q.operations.filter((o: Row) => o.item === s.item&&!o.result?.implementation&&(!o.result?.formalReview||o.result?.receiver));
    if (ops.length > 64) { tasks.push({ ...base, available: false, error: 'operation_history_limit' }); continue; }
    const operations = ops.map((o: Row) => ({
      id: o.id, packet: o.packet, currentPacket: o.packet === item.currentPacket, stage: receptionStage(o),
      startedAt: o.started_at, finishedAt: o.finished_at, judgment: judgment(o),
      invalidOutput: o.result?.receiver?.invalidResult ?? null,
      correctionOf: o.result?.receiver?.correctionOf ?? null,
      consumedPrerequisite: o.result?.receiver?.judgment?.consumedPrerequisite ?? null,
      nativeExecution: o.nativeExecution,
      ...(o.result?.receiver?.subject?{subject:o.result.receiver.subject,subjectSha256:o.result.receiver.subjectSha256}:{}),
      publication: publication(q.publications.find((pub: Row) => pub.operation === o.id)),
      recovery: o.recovery, productionActionAllowed: false
    }));
    let judgmentFeedback:Row;try{judgmentFeedback={available:true,...await QueueStore.observeJudgmentFeedback(s.store,s.item)};}catch(e){judgmentFeedback={available:false,reason:safeError(e)};}
    const compositionReview=item.summary.composition||item.summary.actualMerge?await QueueStore.observeCompositionReview(s.store,s.item)
      .then(view=>view.packet===item.currentPacket?view:{state:'waiting',reason:'reception_material_changed_refresh_required',reports:[]})
      .catch(error=>({state:'waiting',reason:safeError(error),reports:[]})):null;
    tasks.push({ ...base, available: true, judgmentFeedback,candidate: item.candidate, ...(item.developmentTask?{developmentTask:item.developmentTask}:{}), ...(item.summary.composition?{composition:item.summary.composition,compositionCurrent:item.compositionCurrent}:{}),...(compositionReview?{compositionReview}:{}), currentPacket: item.currentPacket,
      observationConflict: item.observationConflict, evidenceComplete: item.summary.evidenceComplete,
      sourceObservedAt: item.latestSourceObservation, executionObservedAt: item.latestObservation,
      scope: item.context.scope, arrangement: item.context.arrangement, dependencyGaps: item.dependencyGaps,
      controls: q.controls.filter((c: Row) => c.scope === item.context.scope.id).map((c: Row) => ({ kind: c.kind, stopped: !!c.stopped, revision: c.revision, effectiveAt: c.effective_at })),
      operations, collaboration:q.collaboration[s.item], eventRevision: q.events.at(-1)?.id ?? 0, productionActionAllowed: false });
    for (const e of q.events.filter((e: Row) => ops.some((o: Row) => o.id === e.object) && ['receiver_reserved', 'receiver_dispatch_registered', 'receiver_judgment_recorded', 'receiver_closed_unresolved','receiver_invalid_result_recorded','receiver_correction_registered'].includes(e.kind))) events.push({ id: s.id + ':' + e.id, source: s.id, title: s.title, kind: e.kind, observedAt: e.observed_at });
  }
  for (const [store, snapshot] of pairSnapshots) {
    if (!('value' in snapshot)) continue;
    const selected = p.sources.filter(s => s.store === store), q = snapshot.value;
    for (const e of q.events.filter((e: Row) => e.kind === 'pair_registered')) {
      const pair = JSON.parse(e.data), a = selected.find(s => s.item === pair.first.item), b = selected.find(s => s.item === pair.second.item);
      if (!a || !b) continue;
      for (const ev of q.events.filter((ev: Row) => ev.object === e.object && ['pair_registered', 'pair_independent_inspection', 'pair_shared_waiting', 'pair_shared_consumed'].includes(ev.kind))) events.push({ id: a.id + ':' + ev.id, source: a.id, title: a.title + ' → ' + b.title, kind: ev.kind, observedAt: ev.observed_at });
    }
  }
  return { schemaVersion: 1, title: p.title, goal: p.goal, mode: p.controls?'bounded_task_contacts':p.formalReview?'bounded_formal_review':p.kind==='tongxu-controlled-workbench'?'bounded_delivery_outcomes':'read_only', tasks, events: events.sort((a, b) => a.observedAt.localeCompare(b.observedAt) || a.id.localeCompare(b.id)), ...(p.controls?{modelCallsStartedByThisRead:0}:{modelCallsStartedByWorkbench:0}),...(p.deliveries||p.ownerControls?{deliveries:await new DeliveryWorkspaceControls(p.deliveries??[],p.ownerControls??[],p.sources,p.kind==='tongxu-controlled-workbench').state(),deliveryPreparation:await new DeliveryWorkspaceControls(p.deliveries??[],p.ownerControls??[],p.sources,p.kind==='tongxu-controlled-workbench').preparation()}:{}), crossStoreAtomic: false, remoteRechecked: false, productionActionAllowed: false };
}
async function workbenchReport(p: WorkbenchPlan, source: string, operation: string) {
  const s = p.sources.find(s => s.id === source); if (!s) throw new Error('report_not_found');
  return {source,...await QueueStore.observeReceptionReport(s.store,s.item,operation)};
}
export async function workbenchMessageReport(p:WorkbenchPlan,source:string,run:string,messageId:string){
  const selected=p.sources.find(s=>s.id===source);if(!selected||!/^[a-f0-9]{64}$/.test(run)||!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(messageId))throw new Error('report_not_found');
  return QueueStore.observeMessageReport(selected.store,selected.item,run,messageId);
}
async function registerFormalDeliverySources(path:string,bytes:Buffer,plan:WorkbenchPlan){
  const issuesBySource=new Map<string,Set<number>>();
  if(!plan.formalReview)return {issuesBySource,context:null};
  const formal=await FormalReviewControls.load(plan.formalReview.path,plan.formalReview.sha256,plan.sources);
  const entries=formal.configuredDeliverySources(!!plan.projectWork);
  if(!entries.length)return {issuesBySource,context:null};
  for(const {id,issue} of entries){
    if(!issuesBySource.has(id))issuesBySource.set(id,new Set());
    issuesBySource.get(id)!.add(issue);
  }
  const targets=await Promise.all([...new Set(plan.sources.map(source=>source.store))].map(async store=>{
    try{return await QueueStore.open(store);}catch{return null;}
  }));
  try{
    const prior=targets.flatMap(q=>q?.formalDeliveryContexts().filter(context=>context.plan.path===path).flatMap(context=>context.sources)??[]);
    const anchors=entries.map(({entry,id,store,item,required,formalPR})=>{
      const queue=targets.find(q=>q?.directory===store);
      let observed:FormalPRIdentity|undefined;
      try{observed=queue?.formalDeliveryAnchor(item);}catch{/* Missing originals fall back to trusted identity only. */}
      const saved=prior.filter(source=>source.id===id&&source.entry===entry&&source.store===store&&source.item===item);
      const identity=observed??formalPR??saved[0];
      if(!identity)return null;
      if(formalPR&&!sameFormalPR(identity,formalPR)||!observed&&saved.some(source=>!sameFormalPR(identity,source)))
        throw new Error('formal_delivery_source_changed');
      const binding={repository:identity.repository,pr:identity.pr};
      plan.sources.find(source=>source.id===id)!.formalPR=binding;
      return {entry,id,store,item,required,...binding};
    });
    const context:FormalDeliveryContext={plan:{path,sha256:hash(bytes)},catalog:plan.formalReview,
      ...(plan.projectWork?{projectWork:plan.projectWork}:{}),...(plan.issueImplementation?{implementation:plan.issueImplementation}:{}),
      sources:anchors.flatMap(source=>source?[source]:[]),unresolved:anchors.some(source=>!source)};
    for(const queue of targets)queue?.registerFormalDeliveryContext(context);
    return {issuesBySource,context};
  }finally{targets.forEach(q=>q?.close());}
}
export async function startWorkbench(planPath: string,runtimeIdentity?:WorkbenchRuntimeIdentity,dependencies?:{githubReader?:GitHubReaderFactory;aiProbe?:typeof inspectAIProvider;formalSourceReader?:FormalSourceReader;ownerWindowOpen?:(url:string)=>Promise<void>;workflowUpstream?:typeof import('./coding-workflow-source.js').readCodingWorkflowUpstream;workflowPackage?:typeof import('./coding-workflow-source.js').readCodingWorkflowRevision;runtimeObjects?:string}) {
  const planBytes=await regular(planPath);if(runtimeIdentity&&hash(planBytes)!==runtimeIdentity.planSha256)throw new Error('workbench_runtime_plan_changed');
  const p = parseWorkbenchPlan(planBytes), token = randomBytes(32).toString('hex');
  const {issuesBySource:formalSources,context:formalDelivery}=await registerFormalDeliverySources(planPath,planBytes,p);
  const github=p.githubProjects?new GitHubProjects(dependencies?.githubReader):null;
  const ai=p.aiSettings?await AISettings.open(p.aiSettings,dependencies?.aiProbe,p.projectSecretary?.codexExecutable,dependencies?.workflowPackage):null;
  let closing=false,host='';
  const workOwner=new ProjectWorkOwner(()=>host,dependencies?.ownerWindowOpen);
  type ContactContext={sources:WorkbenchPlan['sources'];originalImplementation?:OriginalImplementationContactHost;scope?:ReturnType<GitHubProjects['selection']>;unavailableSources?:ReadonlySet<string>};
  const loadLocal=async(plan:WorkbenchPlan,selectedSources?:ReadonlySet<string>,verify:()=>Promise<void>=async()=>{},project?:FormalWorkbenchProject,readPreferences?:()=>AIPreferenceSnapshot,contactContext?:ContactContext)=>{
    // Catalogue hashes still cover the original complete files. Only entries
    // belonging to this project's original sources load templates or controls.
    const controls=plan.controls?await TaskControls.load(plan.controls.path,plan.controls.sha256,p.sources,selectedSources,{recipientSources:contactContext?.sources,originalImplementation:contactContext?.originalImplementation,readPreferences}):null;
    const deliveryControls=plan.deliveries||plan.ownerControls?new DeliveryWorkspaceControls(plan.deliveries??[],plan.ownerControls??[],plan.sources,plan.kind==='tongxu-controlled-workbench'):null;
    const deliveryExecution=plan.deliveryExecutions?await DeliveryExecutionControls.load(deliveryControls!,plan.deliveryExecutions.path,plan.deliveryExecutions.sha256,p.ownerControls??[],selectedSources):null;
    const ownerControls=plan.ownerControls?new OwnerControls(plan.ownerControls,plan.sources):null;
    const scopeFollowups=plan.ownerControls?new ScopeFollowupControls(plan.ownerControls,plan.sources):null;
    const organization=plan.organization?await OrganizationControls.load(plan.organization.path,plan.organization.sha256,p.sources,selectedSources):null;
    const overall=plan.overallReviews?await OverallControls.load(plan.overallReviews,plan.sources,plan.ownerControls??[]):null;
    const queueActions=plan.eventControls?await QueueEventControls.load(plan.eventControls.path,plan.eventControls.sha256,p.sources,undefined,undefined,selectedSources):null;
    const polling=plan.eventPolling?await SourceTickLoop.load(plan.eventPolling,plan.sources,contactContext?.unavailableSources):null;
    const secretary=plan.secretary?await SecretaryControls.load(plan.secretary.path,plan.secretary.sha256,p.sources,selectedSources):null;
    const returns=plan.returnControls?await ReturnControls.load(plan.returnControls.path,plan.returnControls.sha256,p.sources,selectedSources):null;
    const scope=contactContext?.scope;
    const readInbox:ReadRepairInbox|undefined=scope&&p.projectSecretary?async(work,operation,round,H,executionKind,recheck)=>{
      if(work.account!==scope.account.id||work.repository!==scope.repository.id||work.nodeId!==scope.repository.nodeId)
        throw new Error('formal_original_project_work_changed');
      const chat=await openProjectChat(),compiled=chat.compiledRepairSupplements(scope,work.target);
      const settled:string[]=[];
      if(compiled.length){
        const controls=await openImplementation(scope,work.target.source);
        for(const row of compiled){
          const result=await controls.readSupplement(work.target,row.compiled,row.text,row.id);
          if(result.ordinaryRepairSettled&&result.coveringCandidate===H)settled.push(row.compiled);
        }
      }
      const receipts=chat.repairInbox(scope,work.target,operation,round,recheck,settled);
      return Promise.all(receipts.map(async receipt=>{
        const approved=await approvedSupplement(scope,{repository:scope.repository.fullName,target:work.target,H1:H,
          requestId:'supplement-'+receipt.requestId,text:receipt.text},executionKind,undefined,true);
        return {...receipt,...(approved?{revision:approved}:{})};
      }));
    }:undefined;
    const formal=plan.formalReview?await FormalReviewControls.load(plan.formalReview.path,plan.formalReview.sha256,p.sources,selectedSources,dependencies?.formalSourceReader,verify,project,readPreferences,readInbox,
      scope&&p.projectWork?async (binding,readTest,supplement)=>(await openProjectWork()).checkFormalCombination(scope,binding,readTest,supplement):undefined,
      scope&&p.projectWork?async (...args)=>(await openProjectWork()).recoverFormalCombination(scope,...args):undefined,p.projectWork):null;
    const receptions=plan.receptionControls?await ReceptionControls.load(plan.receptionControls.path,plan.receptionControls.sha256,p.sources,selectedSources,readPreferences,formal??undefined,
      verify,()=>{if(scope)github!.assertSelection(scope);},project,contactContext?.unavailableSources):null;
    return {controls,deliveryControls,deliveryExecution,ownerControls,scopeFollowups,organization,overall,queueActions,polling,secretary,returns,formal,receptions};
  };
  type Local=Awaited<ReturnType<typeof loadLocal>>;
  const locals=new Map<string,{sources:string;value:Promise<Local>}>(),knownRepositories=new Map<string,string>();
  const receptionBindings=new Map<string,Awaited<ReturnType<typeof QueueStore.observeReceptionScope>>>();
  const openLocal=(plan:WorkbenchPlan,key='legacy',selectedSources?:ReadonlySet<string>,cacheable=true,verify:()=>Promise<void>=async()=>{},project?:FormalWorkbenchProject,readPreferences?:()=>AIPreferenceSnapshot,contactContext?:ContactContext)=>{
    if(closing)throw new Error('workbench_closing');const sources=plan.sources.map(s=>s.id).sort().join(','),old=locals.get(key);
    if(old){if(old.sources!==sources)throw new Error('workbench_project_sources_changed');return old.value;}
    // An initially unknown source may recover. Until all bindings are known,
    // reads use temporary non-running controls; no incomplete cache or action
    // is created. Existing running controllers always retain their identity.
    if(!cacheable)return loadLocal(plan,selectedSources,verify,project,readPreferences,contactContext);
    const entry={sources,value:loadLocal(plan,selectedSources,verify,project,readPreferences,contactContext).then(value=>{if(host&&!closing){value.polling?.start();value.formal?.start();}return value;}).catch(error=>{locals.delete(key);throw error;})};locals.set(key,entry);return entry.value;
  };
  const projectSourceAvailability=async(selection:ReturnType<GitHubProjects['selection']>,configured:WorkbenchPlan['sources'])=>{
    const repository=selection.repository.fullName.toLowerCase(),allowed=new Set<string>();
    const unavailableSources=new Set<string>();
    let unresolvedSourceCount=0,unclassifiedSource=false,selectedSourcesUnknown=false,formalSourcesUnknown=false;
    for(const store of new Set(configured.map(s=>s.store))){
      const sources=configured.filter(s=>s.store===store);
      const observed=(source:WorkbenchPlan['sources'][number],name:string)=>{
        knownRepositories.set(source.id,name);
        if(name===repository)allowed.add(source.id);
      };
      try{const name=await QueueStore.observeWorkbenchRepository(store,sources.map(s=>s.item));for(const source of sources)observed(source,name);}
      catch{for(const source of sources){
        if(sources.length>1)try{
          observed(source,await QueueStore.observeWorkbenchRepository(store,[source.item]));
          continue;
        }catch{/* Apply the known identity of this particular unavailable source. */}
        const known=knownRepositories.get(source.id)??source.formalPR?.repository.toLowerCase();
        if(known===repository){allowed.add(source.id);selectedSourcesUnknown=true;}
        if(!known||known===repository){
          unresolvedSourceCount++;
          unavailableSources.add(source.id);
          if(!known)unclassifiedSource=true;
          if(formalSources.has(source.id)&&!source.formalPR)formalSourcesUnknown=true;
        }
      }}
    }
    return {allowed,unavailableSources,unresolvedSourceCount,unclassifiedSource,selectedSourcesUnknown,formalSourcesUnknown};
  };
  const projectPlan=async(selection:ReturnType<GitHubProjects['selection']>)=>{
    const availability=await projectSourceAvailability(selection,p.sources);
    const {allowed,unclassifiedSource,selectedSourcesUnknown,formalSourcesUnknown}=availability;
    let {unresolvedSourceCount}=availability;
    const readOnlySources=p.sources.filter(source=>allowed.has(source.id));
    let implementationSources:WorkbenchPlan['sources']=[];if(p.issueImplementation||p.projectWork)try{implementationSources=await(await openImplementation(selection)).taskSources();for(const source of implementationSources)allowed.add(source.id);}catch{unresolvedSourceCount++;}
    github!.assertSelection(selection);
    const plan:WorkbenchPlan={...p,title:selection.repository.fullName,goal:'本项目的任务、完整报告、协作与秘书记录。选择项目不会自动启动执行或授予新权限。',sources:[...p.sources.filter(s=>allowed.has(s.id)),...implementationSources]};
    if(!p.sources.some(source=>allowed.has(source.id))){for(const key of ['controls','deliveries','deliveryExecutions','ownerControls','organization','overallReviews','eventControls','eventPolling','secretary','returnControls','formalReview','receptionControls'] as const)delete plan[key];plan.kind='tongxu-local-workbench';}
    else{
      if(plan.deliveries){plan.deliveries=plan.deliveries.filter(d=>allowed.has(d.source));if(!plan.deliveries.length)delete plan.deliveries;}
      if(plan.ownerControls){plan.ownerControls=plan.ownerControls.filter(id=>allowed.has(id));if(!plan.ownerControls.length){delete plan.ownerControls;delete plan.deliveryExecutions;}}
      if(plan.overallReviews){plan.overallReviews=plan.overallReviews.filter(r=>allowed.has(r.source));if(!plan.overallReviews.length)delete plan.overallReviews;}
      if(plan.eventPolling){plan.eventPolling=plan.eventPolling.filter(r=>allowed.has(r.source));if(!plan.eventPolling.length)delete plan.eventPolling;}
    }
    return {plan,allowed,unclassifiedSource,selectedSourcesUnknown,formalSourcesUnknown,readOnlySources,unavailableSources:availability.unavailableSources,
      project:{account:selection.account,repository:selection.repository,unresolvedSourceCount}};
  };
  const checkReceptionScope=async(context:Awaited<ReturnType<typeof projectPlan>>,id:string)=>{
    const catalog=p.receptionControls;
    if(!catalog)throw new Error('reception_not_configured');
    const {source:selected,receivers}=await ReceptionControls.namedSource(catalog.path,catalog.sha256,p.sources,id);
    if(context.unavailableSources.has(selected.id))throw new Error('workbench_project_sources_unknown');
    if(!context.allowed.has(selected.id))throw new Error('reception_source_not_selected');
    const observe=async(source:typeof selected)=>{
      const observed=await QueueStore.observeReceptionScope(source.store,source.item);
      if(source.formalPR&&(!observed.anchor||!sameFormalPR(observed.anchor,source.formalPR)))throw new Error('formal_delivery_source_changed');
      receptionBindings.set(source.id,observed);
      return observed;
    };
    const scope=await observe(selected),matches=(others:FormalPRIdentity[])=>scope.subjects.some(subject=>others.some(other=>sameFormalPR(subject,other)));
    if(scope.anchor?.repository.toLowerCase()!==context.project.repository.fullName.toLowerCase())throw new Error('reception_source_not_selected');
    const exact=new Map<string,Set<string>>();
    for(const source of p.sources){
      const {id,store,item,formalPR}=source;
      if(!context.allowed.has(id)&&!context.unavailableSources.has(id))continue;
      const bound=receptionBindings.get(id);
      if(context.unavailableSources.has(id)){
        const subjects=bound?.subjects??(formalPR?[formalPR]:[]);
        if(!bound&&!formalPR||matches(subjects))throw new Error('workbench_project_sources_unknown');
        continue;
      }
      const observed=id===selected.id?scope:await observe(source).catch(error=>{
        if((error as Error).message==='formal_delivery_source_changed'||!bound&&!formalPR||matches(bound?.subjects??[formalPR!]))throw error;
        return null;
      });
      if(observed?.individual&&observed.anchor&&matches([observed.anchor])){
        // One formal-review source and a separate receiver can legitimately
        // share the same packet identity. Competing originals in either role
        // still need resolution.
        for(const role of [...(formalSources.has(id)?['formal']:[]),...(receivers.has(id)?['receiver']:[])]){
          const key=canonical([observed.anchor.repository.toLowerCase(),observed.anchor.pr,role]),originals=exact.get(key)??new Set<string>();
          originals.add(canonical([store,item]));exact.set(key,originals);
          if(originals.size>1)throw new Error('formal_delivery_source_ambiguous');
        }
      }
    }
  };
  const verifyProject=async(scope:ReturnType<GitHubProjects['selection']>)=>{if(closing)throw new Error('workbench_closing');await github!.confirmSelection(scope.account.id,scope.repository.id);github!.assertSelection(scope);};
  const installedWorkflowProof=async(scope:ReturnType<GitHubProjects['selection']>,revision:string,packageSha256:string)=>{
    if(runtimeIdentity?.buildProofKind!=='tsc-complete-modules-v2'||!runtimeIdentity.emittedModulesSha256||
       runtimeIdentity.reproducedRuntimeFilesSha256!==runtimeIdentity.runtimeFilesSha256||
       !p.projectWork||!p.projectSecretary||!p.formalReview)return null;
    // The installed build and the current business project have separate identities.
    const formal=await FormalReviewControls.installedWorkflowCatalog(p.formalReview,p.sources,dependencies?.formalSourceReader,()=>verifyProject(scope),p.projectWork);
    const evidence=await formal.workflowReleaseProof(revision,runtimeIdentity.sourceHead,runtimeIdentity.runtimeFilesSha256,packageSha256,
      (request,issue,source,merge)=>{
        const shared=!!request.projectCombination?.shared;
        if(shared&&(!merge||!formalDelivery||formalDelivery.unresolved||!formalDelivery.sources.some(anchor=>anchor.id===source.id&&anchor.entry===request.entry&&
           anchor.store===source.store&&anchor.item===source.item&&sameFormalPR(anchor,request.candidate))))
          throw new Error('formal_delivery_current_work_source_required');
        const checkRepository=(repository:ProjectChatScope['repository'])=>{
          if(merge&&(repository.id!==merge.repositoryId||repository.defaultBranch!==merge.target||repository.defaultHead!==merge.observedTip))
            throw new Error('formal_delivery_source_changed');
        };
        return storedDeliveryWork(shared?formalDelivery!:{projectWork:p.projectWork,implementation:p.issueImplementation},
          request,{...issue,title:''},async saved=>{
            const observed=await github!.confirmRegisteredRepository(saved);
            checkRepository(observed.repository);
            return observed;
          },shared?async(number,memberScope)=>{
            const {repository,item}=await github!.readRegisteredIssue(memberScope,number);
            checkRepository(repository);
            return item;
          }:undefined,merge?.reviewedBase);
      },dependencies?.runtimeObjects);
    return evidence?{...evidence,buildProofKind:runtimeIdentity.buildProofKind,emittedModulesSha256:runtimeIdentity.emittedModulesSha256,
      withCurrent:<T>(commit:()=>T)=>evidence.withCurrent(()=>{
        if(closing)throw new Error('workbench_closing');
        github!.assertSelection(scope);
        return commit();
      })}:null;
  };
  const implementations=new Map<string,Promise<IssueImplementationControls>>();
  const withProjectAI=<T>(scope:ProjectChatScope,fn:()=>T)=>ai?withAIPreferences(ai.snapshot(scope),fn):fn();
  const projectIssue=async(scope:ProjectChatScope,number:number)=>{
    const url=new URL('http://127.0.0.1/api/github/repositories/'+scope.repository.id+'/issues/'+number+'?account='+scope.account.id);
    const result=await readSupplementIssue(url.href,()=>github!.read(url) as Promise<Row>);
    github!.assertSelection(scope);
    return result;
  };
  const loadImplementation=async(scope:NonNullable<Awaited<ReturnType<GitHubProjects['confirmSelection']>>>)=>{
    if((!p.issueImplementation&&!p.projectWork)||!github)throw new Error('implementation_not_configured');
    const key=scope.account.id+':'+scope.repository.id;let selected=implementations.get(key);
    if(!selected){const ref=p.issueImplementation??await(await openProjectWork()).emptyCatalog();selected=IssueImplementationControls.load(ref.path,ref.sha256,scope.repository.fullName,async number=>{
      return (await projectIssue(scope,number)).item;
    },()=>verifyProject(scope),async():Promise<WorkbenchPlan['sources']>=>(await projectPlan(scope)).readOnlySources).then(controls=>{controls.onFinished(async target=>{
      if(closing)return;
      if(p.projectWork)await(await openProjectWork()).onFinished(scope,target);
      // Only the already loaded controls of this verified project can wake.
      // A read/cold open never starts an action on its own.
      const local=locals.get('project:'+scope.repository.id);
      const results=await Promise.allSettled([
        local?local.value.then(value=>value.controls?.continueOriginalOwner(target)):Promise.resolve(),
        p.projectSecretary?openProjectChat().then(chat=>withProjectAI(scope,()=>chat.processSupplements(scope,target))):Promise.resolve()
      ]);
      for(const result of results)if(result.status==='rejected')throw result.reason;
    });return controls;});implementations.set(key,selected);selected.catch(()=>implementations.delete(key));}
    return selected;
  };
  const openImplementation=async(scope:ProjectChatScope,source?:string):Promise<IssueImplementationControls>=>{
    const controls=await loadImplementation(scope);
    if(p.projectWork){
      const work=await openProjectWork();
      controls.setIssueApproval((source,request,kind)=>work.implementationIssueApproval(scope,source,request,kind));
      controls.setWorkIssue((source,basis,issue)=>work.implementationIssueBasis(scope,source,basis,issue));
      controls.setSupplementReview((input,kind,verification)=>approvedSupplement(scope,input,kind,verification),
        (input,verification)=>work.supplementReviewState(input,verification));
      controls.setEndedRepair(async(target,id,text,operation,onPublished,supplement)=>(await formalForSupplement(scope,target,id,text,operation,onPublished,supplement))?.endedRepair);
      await controls.includeGenerated(work.catalogs(scope,source));
      controls.markGeneratedCurrent(work.currentSources(scope));
    }
    return controls;
  };
  let projectWork:Promise<ProjectWork>|undefined;
  const openProjectWork=():Promise<ProjectWork>=>{
    if(!p.projectWork||!github)throw new Error('project_work_not_configured');
    return projectWork??=ProjectWork.open(p.projectWork,async(scope,number)=>{
      const result=await projectIssue(scope,number);
      return {...result.item,defaultHead:result.repository.defaultHead,defaultBranch:result.repository.defaultBranch};
    },verifyProject,openImplementation,scope=>ai?.workflowRevision(scope),(scope,input)=>{
      github.assertSelection(scope);
      const {defaultHead,defaultBranch}=github.selection(scope.account.id,scope.repository.id).repository;
      if(defaultHead!==input.B||defaultBranch!==input.target)throw new Error('project_work_integration_preview_changed');
    },false,p.projectSecretary?{root:p.projectSecretary.root,formalMember:(scope,target,receipt,text,issue)=>
      formalForSupplement(scope,target,receipt,text,undefined,undefined,undefined,true,issue)}:undefined)
      .catch(error=>{projectWork=undefined;throw error;});
  };
  let projectChat:Promise<ProjectChat>|undefined;
  const formalForSupplement=async(scope:ReturnType<GitHubProjects['selection']>,...args:Parameters<FormalReviewControls['workRepairInbox']>)=>{
    const ref=p.formalReview;
    if(!ref||!p.projectWork)return null;
    const [target,id,text,operation,onPublished,supplement,combining,memberIssue]=args;
    const repository=scope.repository.fullName.toLowerCase();
    const sources=p.sources.filter(source=>formalSources.has(source.id)&&
      (!source.formalPR||source.formalPR.repository.toLowerCase()===repository));
    const context=await projectSourceAvailability(scope,sources);
    github!.assertSelection(scope);
    const unavailable=sources.filter(source=>context.unavailableSources.has(source.id));
    let possiblyResponsible=false;
    if(unavailable.length){
      const {issue,links}=(await openImplementation(scope,target.source)).formalSupplementSource(target);
      if(unavailable.some(({formalPR})=>formalPR&&links.some(link=>sameFormalPR(link,formalPR))))
        throw new Error('formal_repair_supplement_source_unavailable');
      // An integrated candidate can have a different PR from the work's
      // directly linked result. A different link alone does not prove absence.
      possiblyResponsible=unavailable.some(source=>formalSources.get(source.id)?.has(issue));
    }
    const readable=new Set([...context.allowed].filter(id=>!context.unavailableSources.has(id)));
    let repair:Awaited<ReturnType<FormalReviewControls['workRepairInbox']>>=null;
    if(readable.size){
      const loaded=await locals.get('project:'+scope.repository.id)?.value;
      // On a cold open, read the project-scoped originals without starting polling.
      const formal=loaded?.formal??await FormalReviewControls.load(ref.path,ref.sha256,p.sources,readable,dependencies?.formalSourceReader,
        ()=>verifyProject(scope),undefined,undefined,undefined,
        async (binding,readTest,supplement)=>(await openProjectWork()).checkFormalCombination(scope,binding,readTest,supplement),
        async (...original)=>(await openProjectWork()).recoverFormalCombination(scope,...original),p.projectWork);
      repair=await formal.workRepairInbox(target,id,text,operation,onPublished,supplement,combining,memberIssue,readable);
    }
    // A proved original can still own or have adopted this receipt. Partial
    // coverage cannot establish the absence of any other writer for a handoff.
    if(possiblyResponsible&&(!repair||repair.endedRepair||!repair.owned&&!repair.adopted))
      throw new Error('formal_repair_supplement_source_unavailable');
    return repair;
  };
  const memberGroup=async(scope:ProjectChatScope,id:string)=>p.projectSecretary?
    (await openProjectChat()).supplementGroup(scope,id,true):null;
  type SharedPlanning=Awaited<ReturnType<ProjectWork['sharedSupplementPlanning']>>;
  const memberEnvironmentReview=(planning:SharedPlanning):SupplementEnvironmentReview|undefined=>
    planning?.decision&&planning.historicalDecision?{kind:'member',previousDecision:planning.historicalDecision}:undefined;
  const assertCoveredMemberEnvironment=async(scope:ProjectChatScope,planning:SharedPlanning,input:SupplementReviewInput,
    verification?:SupplementVerification)=>{
    if(!planning?.environmentReview)return;
    const id=input.requestId.slice('supplement-'.length),member=planning.environmentReview.members.find(row=>row.id===id);
    const current=verification??await (await openImplementation(scope,input.target.source)).supplementMemberVerification(input.target);
    if(!member||input.H1!==member.head||canonical(member.verification)!==canonical(current))
      throw new Error('project_shared_supplement_test_environment_changed');
  };
  const approvedSupplement=async(scope:ProjectChatScope,input:SupplementReviewInput,executionKind:string,verification?:SupplementVerification,freezeEnvironment=false)=>{
    const work=await openProjectWork(),group=await memberGroup(scope,input.requestId.slice('supplement-'.length));
    return work.approvedSupplement(group,input,executionKind,verification,async()=>
      (await openImplementation(scope,input.target.source)).supplementMemberVerification(input.target),freezeEnvironment);
  };
  const sharedDeliveryView=async(scope:ProjectChatScope,value:Awaited<ReturnType<ProjectWork['sharedDelivery']>>)=>{
    if(!value)return null;
    const {binding,issue,workflowRevision,validation,explanation}=value;
    let formalWork=null;
    const context=value.applicability()==='current'?await projectPlan(scope):null,ref=context?.plan.formalReview;
    if(context&&ref&&!context.formalSourcesUnknown){
      const formal=await FormalReviewControls.load(ref.path,ref.sha256,p.sources,context.allowed);
      const matched=await formal.forWork(issue,binding.H,binding.criteria);
      if(matched?.candidate.B===binding.source.B&&matched.candidate.target===binding.source.target)
        formalWork={...matched,projectWorkId:binding.workId,workflowRevision};
    }
    value.check();
    return {workId:binding.workId,H:binding.H,B:binding.source.B,target:binding.source.target,T:validation.T,
      criteria:binding.criteria,validation:binding.shared?.validation,applicability:value.applicability(),formalWork:value.applicability()==='current'?formalWork:null,explanation};
  };
  const openProjectChat=():Promise<ProjectChat>=>{
    if(!p.projectSecretary||!github)throw new Error('project_chat_not_configured');
    return projectChat??=ProjectChat.open(p.projectSecretary,async(scope,tool,args)=>{
      if(!args||typeof args!=='object'||Array.isArray(args))throw new Error('project_chat_tool_arguments_invalid');
      if(tool==='tongxu_project_info'){if(!exactKeys(args,[]))throw new Error('project_chat_tool_arguments_invalid');await verifyProject(scope);return github!.selection(scope.account.id,scope.repository.id);}
      if(tool==='tongxu_project_comments'){
        if(Object.keys(args).some(k=>!['kind','number','page','cursor'].includes(k))
          ||!['issues','pulls'].includes(args.kind)||!Number.isSafeInteger(args.number)||args.number<1
          ||args.page!==undefined&&(!Number.isSafeInteger(args.page)||args.page<1||args.page>1000)
          ||args.cursor!==undefined&&typeof args.cursor!=='string')throw new Error('project_chat_tool_arguments_invalid');
        const url=new URL(`http://127.0.0.1/api/github/repositories/${scope.repository.id}/${args.kind}/${args.number}/comments`);
        url.searchParams.set('account',String(scope.account.id));
        for(const key of ['page','cursor'])if(args[key]!==undefined)url.searchParams.set(key,String(args[key]));
        return github!.read(url);
      }
      if(tool==='tongxu_project_items'||tool==='tongxu_project_item'){
        const detail=tool==='tongxu_project_item';if(Object.keys(args).some(k=>!(detail?['kind','number']:['kind','state','page','cursor']).includes(k))||!['issues','pulls'].includes(args.kind)||detail&&(!Number.isSafeInteger(args.number)||args.number<1))throw new Error('project_chat_tool_arguments_invalid');
        const path='/api/github/repositories/'+scope.repository.id+'/'+args.kind+(detail?'/'+args.number:'');const url=new URL('http://127.0.0.1'+path);url.searchParams.set('account',String(scope.account.id));if(!detail)for(const key of ['state','page','cursor'])if(args[key]!==undefined)url.searchParams.set(key,String(args[key]));return github!.read(url);
      }
      const context=await projectPlan(scope);
      if(tool==='tongxu_project_tasks'){if(!exactKeys(args,[]))throw new Error('project_chat_tool_arguments_invalid');return {...await workbenchState(context.plan),project:context.project};}
      if(tool==='tongxu_project_report'){if(!exactKeys(args,['source','operation'])||typeof args.source!=='string'||typeof args.operation!=='string')throw new Error('project_chat_tool_arguments_invalid');return workbenchReport(context.plan,args.source,args.operation);}
      if(tool==='tongxu_project_message_report'){if(!exactKeys(args,['source','run','messageId'])||['source','run','messageId'].some(k=>typeof args[k]!=='string'))throw new Error('project_chat_tool_arguments_invalid');return workbenchMessageReport(context.plan,args.source,args.run,args.messageId);}
      throw new Error('project_chat_tool_not_allowed');
    },verifyProject,p.issueImplementation||p.projectWork?{
      targets:async(scope):Promise<SupplementTargets>=>{
        const work=p.projectWork?await openProjectWork():null;
        const selected=work?.supplementSources(scope)??[];
        const result:SupplementTargets={supplementTargets:[]};
        const blocks:NonNullable<SupplementTargets['supplementTargetProblems']>=[];
        try{
          const base=await loadImplementation(scope);
          const sources=[...base.options().map(entry=>({source:entry.id,title:entry.id})),...selected];
          for(const {source,title} of sources)try{
            result.supplementTargets.push(...await (await openImplementation(scope,source)).supplementTargets(source));
          }catch(error){blocks.push({source,title,reason:safeError(error)});}
        }catch(error){blocks.push({source:'',title:'原工作目录',reason:safeError(error)});}
        return blocks.length?{...result,supplementTargetProblems:blocks}:result;
      },
      registered:async(scope,target)=>(await openImplementation(scope,target.source)).registeredSupplementTarget(target),
      read:async(scope,target,compiled,text,receivedId)=>{
        const original=()=>openImplementation(scope,target.source).then(controls=>controls.readSupplement(target,compiled,text,receivedId));
        let compiledProblem:Error|undefined;
        const compiledState=compiled?await original().catch(error=>{
          if(!(error instanceof Error)||error.message!=='implementation_validation_capture_changed')throw error;
          compiledProblem=error;return null;
        }):null;
        if(compiledState&&!compiledState.endedRepair&&!compiledState.resumable&&!compiledState.unregistered)return compiledState;
        const ended=compiledState?.endedRepair;
        const repair=await formalForSupplement(scope,target,receivedId,text,ended?.operation,undefined,
          compiled&&compiledState?.resumable&&ended?.published?{target,requestId:compiled,text,ended}:undefined);
        if(compiledProblem){
          if(!repair?.delivered)throw compiledProblem;
          return {...repair,ready:false,resumable:false,successful:false,coveringCandidate:null,
            originalFormalDelivery:'recipient' in repair?{recipient:repair.recipient,report:repair.report}:null,
            reason:compiledProblem.message};
        }
        if(!repair)return compiledState??original();
        if('repairedH' in repair&&repair.repairedH&&(!compiled||compiledState?.unregistered||'supersededBase' in repair)){
          const pending=compiledState??await original();
          if(pending.H1&&pending.H1!==repair.H1&&(!repair.endedRepair||!repairPredecessorMatches(repair.endedRepair,pending.H1))){
            const controls=await openImplementation(scope,target.source);
            if(await controls.ordinarySupplementContainsRepair(target,pending.H1,repair.repairedH))return pending;
            return {...repair,H1:null,endedRepair:undefined,resumable:false,reason:supplementLineagePending};
          }
        }
        if('supersededBase' in repair)return {...repair,H1:null,resumable:false};
        if(compiled&&!repair.delivered&&!repair.endedRepair?.published)return compiledState??original();
        if(repair.adopted&&!repair.endedRepair?.adoptedRequirementSha256)return repair;
        const pending=(repair.endedRepair?.published||repair.endedRepair?.adoptedRequirementSha256)&&(!compiledState||compiledState.unregistered)
          ?await (await openImplementation(scope,target.source)).readSupplement(target,compiled,text,receivedId,repair.endedRepair).catch(error=>({reason:(error as Error).message}) as Row)
          :compiledState??await original().catch(()=>null);
        if(compiled&&pending?.endedRepair){
          const sameHandoff=!!repair.endedRepair&&canonical(pending.endedRepair)===canonical(repair.endedRepair);
          return {...pending,resumable:pending.resumable&&sameHandoff,
            endedRepair:pending.endedRepair,originalFormalDelivery:'recipient' in repair?{recipient:repair.recipient,report:repair.report}:null,
            reason:pending.resumable&&!sameHandoff?repair.reason:pending.reason};
        }
        if(repair.endedRepair){
          if(pending?.H1!==repair.endedRepair.H)return {...repair,endedRepair:undefined,reason:pending?.reason??'formal_repair_supplement_current_base_required'};
          return {...repair,ready:!compiled&&pending.ready,resumable:!!compiled&&pending.resumable,
            canRequestReview:pending.canRequestReview,planning:pending.planning,continuationBase:repair.endedRepair.H,
            reason:pending.ready||pending.resumable?'formal_repair_supplement_ordinary_ready':pending.reason??repair.reason};
        }
        if(!repair.owned)return repair;
        return {...repair,canRequestReview:pending?.H1===repair.H1&&pending?.canRequestReview,planning:pending?.H1===repair.H1?pending?.planning:undefined};
      },
      work:async(scope,target,id,text,before,endedRepair,prepareOnly,explicit)=>{
        const controls=await openImplementation(scope,target.source);
        if(!endedRepair){
          if((await formalForSupplement(scope,target))?.owned)throw new Error('formal_repair_supplement_waiting_checkpoint');
          const receivedId=id.slice('supplement-'.length),repair=await formalForSupplement(scope,target,receivedId,text);
          if(repair&&'repairedH' in repair&&repair.repairedH){
            const {H1}=await controls.readSupplement(target,null,text,receivedId);
            if(!H1||!await controls.ordinarySupplementContainsRepair(target,H1,repair.repairedH))throw new Error(supplementLineagePending);
          }
        }
        return controls.workSupplement(target,id,text,before,endedRepair,prepareOnly,explicit);
      },
      ...(p.projectWork?{review:async(scope:ProjectChatScope,target:SupplementTarget,id:string,text:string,stillCurrent:()=>void,revise?:string)=>{
        const repair=await formalForSupplement(scope,target,id,text),ended=repair?.endedRepair;
        if(repair&&'changedBase' in repair&&repair.changedBase&&!ended?.published)throw new Error(repair.reason??'formal_repair_supplement_review_current_required');
        const controls=await openImplementation(scope,target.source);
        let published=ended?.published?ended:undefined;
        if(repair&&(!ended||published&&!repair.delivered)){
          const H=(await controls.readSupplement(target,null,text,id)).H1;
          if('repairedH' in repair&&repair.repairedH&&H&&H!==repair.H1&&(!published||!repairPredecessorMatches(published,H))){
            if(!await controls.ordinarySupplementContainsRepair(target,H,repair.repairedH))throw new Error(supplementLineagePending);
            published=undefined;
          }else if(!ended&&('supersededBase' in repair||H!==repair.H1))throw new Error('formal_repair_supplement_current_base_required');
        }
        let prepared=await controls.supplementPlanningInput(target,id,text,published);
        const work=await openProjectWork(),group=await memberGroup(scope,id),planning=group?await work.sharedSupplementPlanning(group):null;
        const decision=planning?.decision;
        if(group&&!decision)throw new Error('project_shared_supplement_review_required');
        await assertCoveredMemberEnvironment(scope,planning,prepared.input,prepared.verification);
        if(decision)prepared=withSupplementContext(prepared,{kind:'member',decision});
        return work.reviewSupplement(scope,prepared,stillCurrent,async()=>{
          const current=await controls.supplementPlanningInput(target,id,text,published);
          if(canonical(current.verification)!==canonical(prepared.verification)||canonical(current.input)!==canonical(prepared.input)||
             current.registeredInitialHead!==prepared.registeredInitialHead)
            throw new Error('project_supplement_test_environment_changed');
          if(decision){
            const latest=await memberGroup(scope,id);
            const currentPlanning=latest?await work.sharedSupplementPlanning(latest):null;
            if(canonical(currentPlanning?.decision)!==canonical(decision))
              throw new Error('project_shared_supplement_binding_changed');
            await assertCoveredMemberEnvironment(scope,currentPlanning,current.input,current.verification);
          }
          if(published){
            const proof=(await formalForSupplement(scope,target,id,text,published.operation))?.endedRepair;
            if(!proof||canonical(proof)!==canonical(published))throw new Error('formal_repair_supplement_current_base_required');
          }
        },revise,memberEnvironmentReview(planning));
      },group:{
        async continuedMembers(scope,group){
          const work=await openProjectWork(),prior=await work.sharedSupplementPlanning(group);
          if(prior?.status?.state!=='awaiting_requirements'||!('missingCandidateMembers' in prior.status)||
             !prior.status.missingCandidateMembers?.length||prior.decision||prior.historicalDecision)return [];
          const missingIds=prior.status.missingCandidateMembers;
          const missing=group.members.filter(member=>missingIds.includes(member.id));
          if(!missing.length||!missing.every(member=>work.hasContinuedSupplementTarget(scope,member.target)))return [];
          const replacements=await Promise.all(missing.map(async member=>{
            const current=await work.continuedSupplementTarget(scope,member.target);
            if(!current)return null;
            return {member:member.id,target:current.target,proofSha256:current.proofSha256,check:()=>{
              if(work.sharedPlanningActive(group.id))throw new Error('project_shared_supplement_binding_changed');
              current.check();
            }};
          }));
          if(replacements.some(row=>row===null))throw new Error('project_shared_supplement_continuation_unverified');
          return replacements.filter(row=>row!==null);
        },
        async review(scope,saved,anchor,claim,check,readBindings,revise){
          const work=await openProjectWork(),previous=await work.sharedSupplementPlanning(saved);
          if(previous?.status?.state==='running'||previous?.decision)return {state:previous.status?.state??'returned'};
          const source=previous?.source;
          if(source&&previous?.historicalDecision){
            const status=previous.status,historical=previous.historicalDecision,bindings=readBindings();
            if(status.state==='returned'&&(!('reviewSha256' in status)||revise!==status.reviewSha256))
              throw new Error('project_shared_supplement_original_review_required');
            const checkBindings=()=>{
              if(canonical(readBindings())!==canonical(bindings))throw new Error('project_shared_supplement_binding_changed');
            };
            const readMembers=async(readOpinions=false)=>{
              checkBindings();
              const members=await Promise.all(saved.members.map(async({target,id},index)=>{
                const memberControls=await openImplementation(scope,target.source);
                const material=source.context?.kind==='shared'?source.context.material[index]:undefined;
                const bound=bindings.find(row=>row.id===id),memberIssue=await memberControls.supplementMemberMaterial(target);
                if(!bound||!material||material.issue.number!==memberIssue.issue.number||material.issue.bodySha256!==memberIssue.issue.bodySha256)
                  throw new Error('project_shared_supplement_test_environment_changed');
                const repair=await formalForSupplement(scope,target,id,saved.text,undefined,undefined,undefined,true,memberIssue.issue.number);
                const sharedCandidate=repair&&'sharedCandidate' in repair?repair.sharedCandidate:undefined;
                if(repair?.owned||(bound.repairInboxes.length||repair?.delivered||repair?.adopted)&&
                   (!repair?.endedRepair&&!sharedCandidate||!bound.repairInboxes.some(origin=>origin.operation===repair?.operation)))
                  throw new Error('project_shared_supplement_member_pending');
                if(bound.compiled){
                  const member=await memberControls.retainedSharedSupplement(target,bound.compiled,saved.text,historical.inputSha256);
                  if(material.head&&material.head!==member.head)throw new Error('project_shared_supplement_test_environment_changed');
                  return {id,...member};
                }
                const member=await memberControls.supplementPlanningInput(target,id,saved.text);
                if(material.head&&material.head!==member.input.H1||!member.verification?.imageId)
                  throw new Error('project_shared_supplement_test_environment_changed');
                if(sharedCandidate&&(sharedCandidate.sharedDecisionSha256!==historical.inputSha256||
                   sharedCandidate.image!==member.verification.imageId||repair?.H1!==member.input.H1))
                  throw new Error('project_shared_supplement_test_environment_changed');
                const opinion=readOpinions?await work.supplementReviewState(member.input,member.verification):null;
                if(opinion&&opinion.state!=='returned')throw new Error('project_shared_supplement_member_pending');
                const retained=sharedCandidate?{kind:'formal' as const,state:'ended' as const,operation:sharedCandidate.adoption.operation,
                  decisionSha256:historical.inputSha256,requirementSha256:sharedCandidate.adoption.requirementSha256,
                  reviewRun:sharedCandidate.adoption.reviewRun,coveringCandidate:sharedCandidate.H}:undefined;
                return {id,head:member.input.H1,verification:member.verification,...(retained?{retained}:{})};
              }));
              checkBindings();
              return members;
            };
            const members=await readMembers(true),selected=members.find(member=>member.id===anchor.id);
            if(!selected?.verification.imageId||selected.head!==source.input.H1||
               members.some(member=>!sameSupplementEnvironment(member.verification,selected.verification))||
               previous.environmentReview&&canonical(previous.environmentReview.members)!==canonical(members))
              throw new Error('project_shared_supplement_binding_changed');
            const checkMembers=async()=>{
              if(canonical(await readMembers())!==canonical(members))
                throw new Error('project_shared_supplement_test_environment_changed');
            };
            return work.reviewSupplement(scope,{...source,verification:selected.verification},checkBindings,checkMembers,revise,{kind:'shared',members});
          }
          const controls=await openImplementation(scope,anchor.target.source);
          const prepared=await controls.supplementPlanningInput(anchor.target,saved.id,saved.text);
          const checkEnvironments=async()=>{
            const selected=prepared.verification!;
            const environments=await Promise.all(saved.members.map(async({target})=>
              (await openImplementation(scope,target.source)).supplementMemberVerification(target)));
            const position=saved.members.findIndex(member=>member.id===anchor.id);
            if(position<0||canonical(environments[position])!==canonical(selected)||
               environments.some(environment=>!sameSupplementEnvironment(environment,selected))||
               source?.verification&&canonical(source.verification)!==canonical(selected))
              throw new Error('project_shared_supplement_test_environment_changed');
          };
          await checkEnvironments();
          const material=source?.context?.kind==='shared'?source.context.material:await Promise.all(saved.members.map(async({target})=>
            (await openImplementation(scope,target.source)).supplementMemberMaterial(target)));
          const related=await Promise.all(saved.members.flatMap(({id,target},index)=>{
            const H=material[index]?.head;
            if(id===anchor.id||!H||H===prepared.input.H1)return [];
            return [(async()=>{
              const controls=await openImplementation(scope,target.source);
              const member=await controls.supplementPlanningInput(target,id,saved.text);
              if(member.input.H1!==H||member.source.H!==H)throw new Error('project_shared_supplement_test_environment_changed');
              return {objects:member.source.path,H};
            })()];
          }));
          if(source)return work.reviewSupplement(scope,{...source,verification:prepared.verification},check,checkEnvironments,revise,undefined,related);
          const {previousValidations:_,...base}=prepared,group=claim();
          return work.reviewSupplement(scope,withSupplementContext(base,{kind:'shared',group,material}),check,checkEnvironments,revise,undefined,related);
        },
        async state(scope,group,receipts){
          const work=await openProjectWork();
          // A registered delivery already verifies its members, decision,
          // tests and current binding. Share that proof only in this GET.
          const historyFor=(currentH?:string)=>{
            const stored=work.sharedHistory(scope,group.id,undefined,currentH);
            const historicalDeliveries=stored.filter(r=>r.passed),historicalFailures=stored.filter(r=>!r.passed);
            return {...(historicalDeliveries.length?{historicalDeliveries}:{}),...(historicalFailures.length?{historicalFailures}:{})};
          };
          let registered;
          try{
            registered=await work.sharedDelivery(scope,group.id,undefined,undefined,true);
            if(registered&&canonical(registered.binding.shared?.group)!==canonical(group))
              throw new Error('project_shared_supplement_binding_changed');
          }catch(error){
            return {state:'pending_or_unknown',reason:(error as Error).message,canVerify:false,
              ...historyFor(),evidenceUnavailable:true,validation:{state:'pending_or_unknown'}};
          }
          const planning=registered?.reviewed??await work.sharedSupplementPlanning(group,undefined,true),decision=planning?.decision;
          const historical=planning?.historicalDecision;
          const history=historical?{historicalDecision:{requirement:historical.requirement,acceptance:historical.acceptance,
            sha256:historical.inputSha256,reviewRun:historical.reviewRun}}:{};
          if(!decision){
            const status=planning?.status,missing=status&&'missingCandidateMembers' in status?status.missingCandidateMembers:undefined;
            const canContinue=!!group.anchor&&status?.state==='awaiting_requirements'&&!!missing?.length&&missing.every(id=>{
              const member=group.members.find(row=>row.id===id);
              return member&&work.hasContinuedSupplementTarget(scope,member.target);
            });
            return {state:status?.state??'awaiting_shared_review',planning:status??null,...history,...(canContinue?{canContinue}:{})};
          }
          const value={state:'reviewed',decision:{requirement:decision.requirement,acceptance:decision.acceptance,sha256:decision.inputSha256,reviewRun:decision.reviewRun},
            ...(historical?{planning:planning.status}:{}),...history};
          if(!registered&&(receipts.length!==group.members.length||receipts.some(row=>!row.original.successful||row.original.sharedDecisionSha256!==
             (planning.environmentReview?.members.find(member=>member.id===row.id)?.retained?.decisionSha256??decision.inputSha256))))
            return {...value,...historyFor()};
          try{
            const members=registered?.covered??await work.sharedMembers(scope,decision);
            const validation=registered?.validation??await work.sharedSupplementCombination(scope,decision,members);
            const delivery=registered?await sharedDeliveryView(scope,registered):null;
            const interruptedPreparation=validation?.state==='pending_or_unknown'?await work.sharedPreparationFingerprint(scope,decision,members):undefined;
            const canVerify=!validation||['not_started','receipt_pending','clean'].includes(validation.state)||validation.state==='tested'&&!delivery;
            const past=historyFor(validation?.state==='failed'?validation.H:registered?.binding.H);
            if(canVerify&&past.historicalDeliveries?.length)await work.checkSharedVerificationSource(scope,decision,members);
            return {...value,...past,members:group.members.map((member,index)=>({...member,H:members[index]!.H})),validation,delivery,
              ...(interruptedPreparation?{interruptedPreparation}:{}),
              canVerify};
          }catch(error){return {...value,...historyFor(),reason:(error as Error).message};}
        },
        async verify(scope,group,results,check,reprepare){
          const work=await openProjectWork(),planning=await work.sharedSupplementPlanning(group),decision=planning?.decision;
          if(!decision)throw new Error('project_shared_supplement_review_required');
          if(results.some((row,index)=>!row.successful||row.sharedDecisionSha256!==
             (planning.environmentReview?.members.find(member=>member.id===group.members[index]?.id)?.retained?.decisionSha256??decision.inputSha256)))
            throw new Error('project_shared_supplement_member_pending');
          const current=async()=>{
            check();
            if(canonical((await work.sharedSupplementPlanning(group))?.decision)!==canonical(decision))
              throw new Error('project_shared_supplement_binding_changed');
            const members=await work.sharedMembers(scope,decision);check();return members;
          };
          return await work.sharedSupplementCombination(scope,decision,await current(),current,reprepare)??{state:'pending_or_unknown'};
        }
      }}:{}),
      cancel:async(scope,target,id,text)=>{await(await openImplementation(scope,target.source)).cancelSupplement(target,id,text);}
    }:undefined,p.issueImplementation||p.projectWork?{
      options:async scope=>(await loadImplementation(scope)).options().flatMap(entry=>entry.issues.map(issue=>({source:entry.id,issueNumber:issue.number,title:'Issue #'+issue.number+' · '+issue.goal}))),
      coordinate:async(scope,target,request,checkpoint)=>(await openImplementation(scope,target.source)).coordinateProjectWork(target.source,target.issueNumber,request,checkpoint),
      read:async(scope,target,request)=>(await openImplementation(scope,target.source)).readProjectWork(target.source,target.issueNumber,request),
      cancel:async(scope,target,request)=>(await openImplementation(scope,target.source)).cancelProjectWork(target.source,target.issueNumber,request),
      stop:async(scope,target,request)=>(await openImplementation(scope,target.source)).stopProjectWork(target.source,target.issueNumber,request)
    }:undefined).catch(error=>{projectChat=undefined;throw error;});
  };
  const initial=p.githubProjects?null:await openLocal(p);
  const assets = new Map<string, { type: string; bytes: Buffer }>();
  for (const [path, name, type] of [['/', 'index.html', 'text/html'], ['/app.js', 'app.js', 'text/javascript'], ['/project-chat.js','project-chat.js','text/javascript'],['/project-work.js','project-work.js','text/javascript'],['/project-owner.js','project-owner.js','text/javascript'],['/implementation.js','implementation.js','text/javascript'],['/formal-review.js','formal-review.js','text/javascript'],['/reception.js','reception.js','text/javascript'], ['/ai-settings.js','ai-settings.js','text/javascript'], ['/app.css', 'app.css', 'text/css'], ['/favicon.svg', 'favicon.svg', 'image/svg+xml']]) assets.set(path!, { type: type! + '; charset=utf-8', bytes: await readFile(new URL('../../web/workbench/' + name!, import.meta.url)) });
  function reply(res: ServerResponse, status: number, type: string, data: string | Buffer) {
    res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'" }); res.end(data);
  }
  const json = (res: ServerResponse, code: number, value: unknown) => reply(res, code, 'application/json; charset=utf-8', JSON.stringify(value));
  const authorized = (req: IncomingMessage) => {
    const supplied = Buffer.from(req.headers.authorization ?? ''), expected = Buffer.from('Bearer ' + token);
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
  };
  const server = createServer(async (req, res) => {
    try {
      if (req.headers.host !== host || req.headers.origin && req.headers.origin !== 'http://' + host) { json(res, 403, { error: 'local_origin_required' }); return; }
      const url = new URL(req.url ?? '/', 'http://' + host);
      if(closing){json(res,503,{error:'workbench_closing'});return;}
      if(url.pathname==='/owner-confirmation'&&req.method==='GET'){reply(res,200,'text/html; charset=utf-8',workOwnerPage);return;}
      if(url.pathname.startsWith('/api/project-owner')){
        const capability=/^Owner ([a-f0-9]{64})$/.exec(req.headers.authorization??'');if(!capability){json(res,401,{error:'project_work_owner_confirmation_required'});return;}
        if(req.method==='GET'&&url.pathname==='/api/project-owner'){json(res,200,workOwner.view(capability[1]!));return;}
        if(req.method!=='POST'||!['/api/project-owner/approve','/api/project-owner/approve-api','/api/project-owner/decline'].includes(url.pathname)){json(res,405,{error:'project_work_owner_route_not_allowed'});return;}
        if(req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json'){json(res,403,{error:'same_origin_json_required'});return;}
        const chunks:Buffer[]=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>4096)throw new Error('project_work_request_limit');chunks.push(Buffer.from(chunk));}
        if(!exactKeys(JSON.parse(Buffer.concat(chunks).toString()),[]))throw new Error('project_work_confirmation_invalid');
        if(url.pathname.endsWith('/decline'))json(res,200,workOwner.decline(capability[1]!));
        else json(res,202,await workOwner.approve(capability[1]!,async(scope,id,payload)=>{const work=await openProjectWork();if(payload.purpose==='issue-revision')return work.publishIssueRevision(scope,id,payload);if(payload.purpose==='validation')return work.approveValidationMaterial(scope,id,payload);return ai?withAIPreferences(ai.snapshot(scope),()=>work.start(scope,id,payload,true)):work.start(scope,id,payload,true);},url.pathname.endsWith('/approve-api')));return;
      }
      if(url.pathname==='/api/entry'||url.pathname.startsWith('/api/github/')){
        if(!authorized(req)){json(res,401,{error:'viewer_key_required'});return;}
        if(req.method!=='GET'){json(res,405,{error:'github_read_only'});return;}
        if(url.pathname==='/api/entry'){if(url.search){json(res,400,{error:'query_not_supported'});return;}json(res,200,{githubProjects:!!github,hasLocalSources:p.sources.length>0,projectSecretary:!!p.projectSecretary,aiSettings:!!p.aiSettings,issueImplementation:!!p.issueImplementation,projectWork:!!p.projectWork,runtime:runtimeIdentity??null});return;}
        if(!github){json(res,404,{error:'github_projects_not_enabled'});return;}
        json(res,200,await github.read(url));return;
      }

      const workflowRead=req.method==='GET'&&/^\/api\/ai-settings\/workflow(?:\/([a-z_]+))?$/.exec(url.pathname);
      if(url.search&&!/^\/api\/judgment-feedback-report\/[a-z0-9-]{1,64}$/.test(url.pathname)&&
         !(workflowRead&&url.searchParams.size===1&&url.searchParams.has('checkRequestId'))){
        json(res,400,{error:'query_not_supported'});return;
      }
      const asset=assets.get(url.pathname);if(req.method==='GET'&&asset){reply(res,200,asset.type,asset.bytes);return;}
      if(!authorized(req)){json(res,401,{error:'viewer_key_required'});return;}
      // Stopping an already owned request is cleanup, not new investment. It
      // remains available when GitHub or the login connection is unavailable.
      const stopWork=/^\/api\/project-work\/([0-9a-f-]{36})\/stop$/.exec(url.pathname);
      if(stopWork&&req.method==='POST'){
        if(req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json'){json(res,403,{error:'same_origin_json_required'});return;}
        const chunks:Buffer[]=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>4096)throw new Error('project_work_request_limit');chunks.push(Buffer.from(chunk));}
        if(!exactKeys(JSON.parse(Buffer.concat(chunks).toString()),[]))throw new Error('project_work_stop_invalid');
        json(res,200,await(await openProjectWork()).stopSelected(Number(req.headers['x-tongxu-account']),Number(req.headers['x-tongxu-project']),stopWork[1]!));return;
      }
      if(url.pathname==='/api/project-secretary/stop'&&req.method==='POST'){
        if(req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json'){json(res,403,{error:'same_origin_json_required'});return;}
        const chunks:Buffer[]=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>4096){json(res,413,{error:'project_chat_stop_invalid'});return;}chunks.push(Buffer.from(chunk));}
        const body=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(Buffer.concat(chunks)));
        const withdrawQueued=body?.withdrawQueued===true;
        if(!exactKeys(body,withdrawQueued?['requestId','withdrawQueued']:['requestId']))throw new Error('project_chat_stop_invalid');
        const chat=await openProjectChat();
        try{json(res,200,await chat.stopSelected(Number(req.headers['x-tongxu-account']),Number(req.headers['x-tongxu-project']),body.requestId,withdrawQueued));}
        catch(e){if(!(e instanceof Error)||e.message!=='project_chat_withdrawal_state_changed')throw e;json(res,409,{error:e.message});}
        return;
      }
      const formalStop=/^\/api\/formal-review\/([A-Za-z0-9][A-Za-z0-9_.:-]{0,127})\/stop$/.exec(url.pathname);
      if(formalStop&&req.method==='POST'){
        if(req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json'){json(res,403,{error:'same_origin_json_required'});return;}
        const chunks:Buffer[]=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>4096){json(res,413,{error:'formal_request_limit'});return;}chunks.push(Buffer.from(chunk));}
        const body=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(Buffer.concat(chunks)));if(!exactKeys(body,['operation']))throw new Error('formal_request_invalid');
        if(!p.formalReview)throw new Error('formal_review_not_configured');
        const account=Number(req.headers['x-tongxu-account']),repository=Number(req.headers['x-tongxu-project']);let legacyProject:FormalWorkbenchProject|undefined;
        if(github)try{const s=github.selection(account,repository);legacyProject={account:s.account.id,repository:s.repository.id,fullName:s.repository.fullName};}catch{/* New operations carry the original binding; no remote read for cleanup. */}
        const owned=await locals.get(github?'project:'+repository:'legacy')?.value,formal=owned?.formal??await FormalReviewControls.load(p.formalReview.path,p.formalReview.sha256,p.sources);
        json(res,200,await formal.stop(formalStop[1]!,body.operation,github?{account,repository}:undefined,legacyProject));return;
      }
      const receptionAction=/^\/api\/reception\/([A-Za-z0-9][A-Za-z0-9_.-]{0,63})\/(check|start|review-prepare|review-owner-apply|review-start|review-resume|review-stop|review-command)$/.exec(url.pathname);
      const accountId=Number(req.headers['x-tongxu-account']),projectId=Number(req.headers['x-tongxu-project']);
      if(req.method==='POST'&&receptionAction?.[2]==='review-stop'){
        if(req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json'){json(res,403,{error:'same_origin_json_required'});return;}
        const chunks:Buffer[]=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>1024){json(res,413,{error:'task_control_body_limit'});return;}chunks.push(Buffer.from(chunk));}
        const body=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(Buffer.concat(chunks)));
        if(!p.receptionControls)throw new Error('reception_not_configured');
        let legacyProject:FormalWorkbenchProject|undefined;
        if(github)try{const s=github.selection(accountId,projectId);legacyProject={account:s.account.id,repository:s.repository.id,fullName:s.repository.fullName};}catch{/* New operations retain the original local project binding. */}
        json(res,200,await ReceptionControls.stopOriginal(p.receptionControls.path,p.receptionControls.sha256,p.sources,receptionAction[1]!,body,
          github?{account:accountId,repository:projectId}:undefined,legacyProject));return;
      }
      const stopDraft=/^\/api\/project-work\/([0-9a-f-]{36})\/stop-draft$/.exec(url.pathname);
      if(req.method==='POST'&&(stopDraft||url.pathname==='/api/project-secretary/stop-work')){
        if(req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json'){json(res,403,{error:'same_origin_json_required'});return;}
        if(!github)throw new Error('github_project_not_selected');
        const selected=github.selection(accountId,projectId);
        const chunks:Buffer[]=[];let size=0;
        for await(const chunk of req){size+=chunk.length;if(size>4096)throw new Error('project_work_request_limit');chunks.push(Buffer.from(chunk));}
        const body=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(Buffer.concat(chunks)));
        if(!exactKeys(body,stopDraft?[]:['requestId']))throw new Error('project_work_stop_invalid');
        json(res,200,stopDraft?await(await openProjectWork()).stopIssueDraft(selected,stopDraft[1]!):
          await(await openProjectChat()).stopWork(selected,body.requestId));
        return;
      }
      const selection=github?await github.confirmSelection(accountId,projectId):null;
      const withAI=<T>(fn:()=>T)=>selection?withProjectAI(selection,fn):fn();
      if(url.pathname.startsWith('/api/project-work')){
        if(!selection)throw new Error('project_work_requires_project');
        if(!p.projectWork){if(req.method==='GET'&&url.pathname==='/api/project-work'){json(res,200,{available:false,works:[]});return;}throw new Error('project_work_not_configured');}
        const work=await openProjectWork(),detail=/^\/api\/project-work\/([0-9a-f-]{36})$/.exec(url.pathname);
        if(req.method==='GET'){
          const history=/^\/api\/project-work\/([0-9a-f-]{36})\/shared-history\/([0-9a-f-]{36})\/([0-9a-f]{40})$/.exec(url.pathname);
          if(history){
            const [,id,receipt,H]=history;
            const ref=work.sharedHistory(selection,receipt!,id).find(ref=>ref.H===H);
            if(!ref)throw new Error('project_shared_supplement_binding_changed');
            if(ref.passed&&ref.B===selection.repository.defaultHead&&ref.target===selection.repository.defaultBranch){
              const current=await work.sharedDelivery(selection,receipt!,undefined,id,true);
              if(current?.binding.H===H)throw new Error('project_shared_supplement_binding_changed');
            }
            const original=await work.sharedDelivery(selection,receipt!,H,id,true);
            if(!original||original.applicability()==='current')throw new Error('project_shared_supplement_binding_changed');
            json(res,200,await sharedDeliveryView(selection,original));return;
          }
          if(url.pathname==='/api/project-work')json(res,200,{...await work.state(selection),ownerPending:workOwner.pendingFor(selection)});
          else if(detail){
            const result=await work.detail(selection,detail[1]!),delivery=result.draft.delivery;
            const combination=result.integrationValidation;
            const formalWork=async()=>{
              const context=await projectPlan(selection),ref=context.plan.formalReview;
              const links=await work.formalCandidateLinks(selection,result);
              const linkedPRs=[...new Map(links.filter(link=>link.current).map(({repository,pr,H,B,target})=>
                [canonical([repository,pr,H,B,target]),{repository,pr,H,B,target}])).values()];
              if(!ref||context.formalSourcesUnknown)return {work:null,combined:null,linkedPRs,
                problem:context.formalSourcesUnknown?'project_work_formal_source_unavailable':'project_work_formal_source_required'};
              const formal=await FormalReviewControls.load(ref.path,ref.sha256,p.sources,context.allowed);
              const [direct,combined]=await Promise.all([
                result.formalCriteria?formal.resolveWork(result.draft.issue,delivery!.H,result.formalCriteria,links):{match:null,problem:'project_work_formal_test_evidence_required'},
                combination?.state==='tested'&&result.formalCriteria?formal.forWork(result.draft.issue,combination.H,result.formalCriteria):null
              ]);
              const applicable=direct.match&&await work.formalReviewBinding(result,direct.match.candidate);
              return {work:applicable?direct.match:null,linkedPRs,
                problem:direct.match&&!applicable?'project_work_integration_review_evidence_required':direct.problem,
                combined:combination?.state==='tested'&&combined?.candidate.B===combination.B&&combined.candidate.target===combination.target?combined:null};
            };
            const reviews=result.resultStatus.current?await formalWork().catch(()=>({work:null,combined:null,linkedPRs:[],problem:'project_work_formal_source_unavailable'})):null;
            const originalShared=p.projectSecretary&&result.draft.source?
              await openProjectChat().then(chat=>chat.sharedWorkReceipts(selection,result.draft.source!,result.draft.requestId)).catch(()=>[]):[];
            const sharedRequests=await withSupplementDisplay(()=>Promise.all(originalShared.map(async receipt=>{
              if(receipt.cancelled)return receipt;
              try{
                const delivery=await sharedDeliveryView(selection,await work.sharedDelivery(selection,receipt.requestId,undefined,result.draft.id,true));
                const history=work.sharedHistory(selection,receipt.requestId,result.draft.id,delivery?.H);
                const links=history.length?{history}:{};
                if(delivery)return {...receipt,...links,delivery};
                try{
                  const validation=await work.sharedMemberValidation(selection,receipt.requestId,receipt.memberId);
                  const past=validation?.state==='failed'?history.filter(ref=>ref.H!==validation.H):history;
                  return {...receipt,...(past.length?{history:past}:{}),...(validation?{validation}:{})};
                }catch{
                  return {...receipt,...links,validation:{state:'pending_or_unknown'}};
                }
              }catch(error){return {...receipt,history:work.sharedHistory(selection,receipt.requestId,result.draft.id),evidenceUnavailable:true,reason:(error as Error).message};}
            })),()=>github!.assertSelection(selection));
            const workBinding={projectWorkId:result.draft.id,workflowRevision:result.draft.preparation?.workflowPrompt?.revision};
            json(res,200,{...result,...(sharedRequests.length?{sharedRequests}:{}),formalWork:reviews?.work?{...reviews.work,...workBinding}:null,
              ...(reviews?{formalWorkProblem:reviews.problem,linkedPRs:reviews.linkedPRs}:{}),
              integrationFormalWork:reviews?.combined?{...reviews.combined,...workBinding}:null});
          }else json(res,404,{error:'route_not_found'});
          return;
        }
        const action=/^\/api\/project-work\/([0-9a-f-]{36})\/(prepare|start|receive|continue-first-input|correct-validation|reconcile-validation|recheck|restart-failure|close-rejected-read|native-command|explain|review-issue|revise-issue|check-issue-facts|accept-issue-facts|publish-issue-revision|close-unsent-issue-revision|integration-preview|integration-verify|integration-review)$/.exec(url.pathname);
        if(req.method!=='POST'||!action&&!['/api/project-work/settings','/api/project-work/create','/api/project-work/draft-issue','/api/project-work/draft-command','/api/project-work/issue-publication','/api/project-work/abandon-issue-publication'].includes(url.pathname)){json(res,405,{error:'project_work_route_not_allowed'});return;}
        if(req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json'){json(res,403,{error:'same_origin_json_required'});return;}
        const chunks:Buffer[]=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>16384)throw new Error('project_work_request_limit');chunks.push(Buffer.from(chunk));}
        const body=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(Buffer.concat(chunks)));
        if(url.pathname.endsWith('/settings'))json(res,200,await work.settings(selection,body));
        else if(url.pathname.endsWith('/draft-command'))json(res,200,await work.answerDraftCommand(selection,body));
        else if(url.pathname.endsWith('/draft-issue'))json(res,202,await withAI(()=>work.draftIssue(selection,body)));
        else if(url.pathname.endsWith('/issue-publication'))json(res,200,await work.beginIssuePublication(selection,body));
        else if(url.pathname.endsWith('/abandon-issue-publication'))json(res,200,await work.abandonIssuePublication(selection,body));
        else if(url.pathname.endsWith('/create')){const draft=await work.create(selection,body);(await openProjectChat()).ensureWorkConversation(selection,draft.conversationId,'工作：Issue #'+draft.issue.number+' '+draft.issue.title);json(res,200,draft);}
        else if(action?.[2]==='prepare')json(res,202,await withAI(()=>work.prepare(selection,action[1]!,body)));
        else if(action?.[2]==='start'){try{const preview=await withAI(()=>work.confirmation(selection,action[1]!,body)),payload={...body,
          ...('nativeExecution' in preview&&preview.nativeExecution?{nativeExecution:preview.nativeExecution}:{}),
          ...('apiFee' in preview&&preview.apiFee?{apiFee:preview.apiFee}:{}),
          ...(preview.currentCheckSha256?{currentCheckSha256:preview.currentCheckSha256}:{})},result=preview.active?{id:action[1]!,active:true,originalRetained:true}:preview.alreadyAuthorized?await withAI(()=>work.start(selection,action[1]!,payload)):await workOwner.request(selection,action[1]!,payload,preview);if(!preview.active&&!preview.alreadyAuthorized)work.recordActionProblem(selection,action[1]!,body.version,null);json(res,202,result);}catch(e){work.recordActionProblem(selection,action[1]!,body.version,safeError(e));throw e;}}
        else if(action?.[2]==='recheck'||action?.[2]==='restart-failure'){
          const resumeNative=action[2]==='restart-failure'&&body?.resumeNative===true;
          if(!exactKeys(body,resumeNative?['resumeNative']:[]))throw new Error('project_work_request_invalid');
          json(res,202,action[2]==='recheck'?await withAI(()=>work.recheck(selection,action[1]!)):await withAI(()=>work.restartFailure(selection,action[1]!,resumeNative)));
        }
        else if(action?.[2]==='close-rejected-read'){if(!exactKeys(body,['requestId'])||typeof body.requestId!=='string')throw new Error('project_work_request_invalid');json(res,202,await work.closeRejectedRead(selection,action[1]!,body.requestId));}
        else if(action?.[2]==='native-command')json(res,200,await work.answerNativeCommand(selection,action[1]!,body));
        else if(action?.[2]==='correct-validation'){if(!exactKeys(body,body?.requestId===undefined?[]:['requestId'])||body?.requestId!==undefined&&typeof body.requestId!=='string')throw new Error('project_work_request_invalid');const preview=await work.validationConfirmation(selection,action[1]!,body.requestId);json(res,202,preview.alreadyAuthorized?await work.correctValidation(selection,action[1]!,preview.requestId):await workOwner.request(selection,action[1]!,{version:preview.version!,proposalSha256:preview.proposalSha256!,purpose:'validation'},preview));}
        else if(action?.[2]==='continue-first-input'){
          if(!exactKeys(body,[])&&(!exactKeys(body,['requestId'])||typeof body.requestId!=='string'))throw new Error('project_work_request_invalid');
          json(res,202,await withAI(()=>work.continueFirstInput(selection,action[1]!,body.requestId)));
        }
        else if(action?.[2]==='review-issue')json(res,202,await withAI(()=>work.reviewIssue(selection,action[1]!,body)));
        else if(action?.[2]==='revise-issue')json(res,202,await withAI(()=>work.reviseIssue(selection,action[1]!,body)));
        else if(action?.[2]==='check-issue-facts'||action?.[2]==='accept-issue-facts')
          json(res,200,await work.checkIssueFacts(selection,action[1]!,body,action[2]==='accept-issue-facts'));
        else if(action?.[2]==='close-unsent-issue-revision')json(res,200,await work.closeUnsentIssueRevision(selection,action[1]!,body));
        else if(action?.[2]==='publish-issue-revision'){
          const id=action[1]!,preview=await work.issueRevisionConfirmation(selection,id,body);
          json(res,202,await workOwner.request(selection,id,{version:preview.version,proposalSha256:preview.proposalSha256,
            issueBodySha256:preview.previousBodySha256,purpose:'issue-revision'},preview));
        }
        else if(action?.[2]==='reconcile-validation'){
          if(!exactKeys(body,['requestId'])||typeof body.requestId!=='string')throw new Error('project_work_request_invalid');
          json(res,200,await work.reconcileValidation(selection,action[1]!,body.requestId));
        }
        else if(action?.[2]==='integration-preview'||action?.[2]==='integration-verify')json(res,200,await work.integrationPreview(selection,action[1]!,body,action[2]==='integration-verify'));
        else if(action?.[2]==='integration-review'){
          if(p.formalReview){
            const result=await work.detail(selection,action[1]!),context=await projectPlan(selection),ref=context.plan.formalReview;
            if(ref&&result.integrationValidation?.state==='tested'){
              const formal=await FormalReviewControls.load(ref.path,ref.sha256,p.sources,context.allowed);
              const original=result.formalCriteria?await formal.forWork(result.draft.issue,result.integrationValidation.H,result.formalCriteria):null;
              if(original?.candidate.B===result.integrationValidation.B&&original.candidate.target===result.integrationValidation.target)
                throw new Error('project_work_integration_use_original_review');
            }
          }
          json(res,202,await withAI(()=>work.reviewIntegration(selection,action[1]!,body)));
        }
        else if(action?.[2]==='explain')json(res,202,await withAI(()=>work.explain(selection,action[1]!,body)));
        else if(action?.[2]==='receive'){
          const exact=exactKeys(body,['H','requestId'])&&typeof body.H==='string'&&/^[a-f0-9]{40}$/.test(body.H)&&typeof body.requestId==='string';
          if(!exact&&!exactKeys(body,[]))throw new Error('project_work_request_invalid');
          json(res,200,await work.receive(selection,action[1]!,exact?body:undefined));
        }
        return;
      }
      if(url.pathname.startsWith('/api/implementation')){
        if(!selection)throw new Error('implementation_requires_project');
        if(!p.issueImplementation&&!p.projectWork){if(req.method==='GET'&&url.pathname==='/api/implementation'){json(res,200,{available:false,options:[],entries:[]});return;}throw new Error('implementation_not_configured');}
        const controls=await openImplementation(selection);
        if(req.method==='GET'&&url.pathname==='/api/implementation'){json(res,200,{available:true,options:controls.options(),entries:await controls.state(undefined,'standalone')});return;}
        const report=/^\/api\/implementation-report\/([A-Za-z0-9][A-Za-z0-9_.:-]{0,127})\/([A-Za-z0-9][A-Za-z0-9_.:-]{0,127})(?:\/logs\/([A-Za-z0-9_-]{1,64})\/(stdout|stderr))?$/.exec(url.pathname);
        if(req.method==='GET'&&report){
          const [,entry,request,tool,stream]=report;
          if(tool&&(stream==='stdout'||stream==='stderr'))reply(res,200,'application/octet-stream',await controls.failureLog(entry!,request!,{tool,stream}));
          else json(res,200,await controls.report(entry!,request!));
          return;
        }
        const action=/^\/api\/implementation\/([A-Za-z0-9][A-Za-z0-9_.:-]{0,127})\/(prepare|start|cancel|stop|continue-first-input|native-command)$/.exec(url.pathname);
        if(req.method!=='POST'||!action){json(res,405,{error:'implementation_route_not_allowed'});return;}
        if(req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json'){json(res,403,{error:'same_origin_json_required'});return;}
        const chunks:Buffer[]=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>4096){json(res,413,{error:'implementation_request_limit'});return;}chunks.push(Buffer.from(chunk));}
        const body=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(Buffer.concat(chunks)));
        const observe=()=>github!.repositoryObservation(selection.account.id,selection.repository.id);
        if(action[2]==='prepare'){
          const result=await withAI(()=>controls.prepare(action[1]!,body));
          json(res,200,{...result,repositoryObservation:observe()});return;
        }
        if(action[2]==='native-command'){
          json(res,200,await controls.answerStandaloneNativeCommand(action[1]!,body));return;
        }
        if(!exactKeys(body,['requestId']))throw new Error('implementation_request_invalid');
        if(action[2]==='start'){
          const result=await controls.begin(action[1]!,body.requestId);
          json(res,202,{...result,repositoryObservation:observe()});return;
        }
        json(res,action[2]==='continue-first-input'?202:200,action[2]==='continue-first-input'?await controls.continueFirstInput(action[1]!,body.requestId):action[2]==='stop'?await controls.stop(action[1]!,body.requestId):await controls.cancel(action[1]!,body.requestId));return;
      }
      if(url.pathname.startsWith('/api/ai-settings')){
        if(!ai||!selection)throw new Error('ai_settings_not_configured');
        if(workflowRead){json(res,200,await ai.workflow(workflowRead[1],selection,workflowRead[1]==='engineering_owner'?
          async(revision,digest)=>{await verifyProject(selection);return installedWorkflowProof(selection,revision,digest);}:undefined,
          url.searchParams.get('checkRequestId')??undefined));return;}
        const prompt=/^\/api\/ai-settings\/prompts\/([a-z_]+)$/.exec(url.pathname);if(req.method==='GET'&&prompt){json(res,200,await ai.prompt(prompt[1]!,selection));return;}
        if(req.method==='GET'&&url.pathname==='/api/ai-settings'){json(res,200,ai.state(selection));return;}
        if(req.method!=='POST'||!['/api/ai-settings/scan','/api/ai-settings/role','/api/ai-settings/native-execution','/api/ai-settings/workflow/check','/api/ai-settings/workflow/activate'].includes(url.pathname)){json(res,405,{error:'ai_settings_route_not_allowed'});return;}
        if(req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json'){json(res,403,{error:'same_origin_json_required'});return;}
        const chunks:Buffer[]=[];let bytes=0;for await(const chunk of req){bytes+=chunk.length;if(bytes>8192){json(res,413,{error:'ai_settings_request_invalid'});return;}chunks.push(Buffer.from(chunk));}
        const body=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(Buffer.concat(chunks)));await verifyProject(selection);
        if(url.pathname.endsWith('/native-execution')){json(res,200,ai.changeNativeExecution(selection,body));return;}
        if(url.pathname.endsWith('/workflow/check')){json(res,200,await ai.checkWorkflow(selection,body,()=>verifyProject(selection),dependencies?.workflowUpstream));return;}
        if(url.pathname.endsWith('/workflow/activate')){
          const activation=await ai.activateWorkflow(selection,body,()=>verifyProject(selection),
            (revision,digest)=>installedWorkflowProof(selection,revision,digest));
          json(res,200,activation);return;
        }
        if(url.pathname.endsWith('/scan')){if(!exactKeys(body,[]))throw new Error('ai_settings_request_invalid');const result=await ai.scan(selection);await verifyProject(selection);json(res,200,result);}else json(res,200,await ai.change(selection,body));return;
      }
      if(url.pathname.startsWith('/api/project-secretary')){
        if(!selection)throw new Error('project_chat_requires_github');
        if(!p.projectSecretary){if(req.method!=='GET')throw new Error('project_chat_not_configured');json(res,200,{available:false,reason:'project_chat_not_configured',conversations:[],newModelInputs:0});return;}
        const chat=await openProjectChat(),conversation=/^\/api\/project-secretary\/conversations\/([0-9a-f-]{36})$/.exec(url.pathname);
        if(req.method==='GET'){
          if(url.pathname==='/api/project-secretary'){const settings=ai?.state(selection),choice=settings?.choices.secretary,provider=settings?.catalog.find(p=>p.id===choice?.providerId);json(res,200,{...await chat.list(selection),...(p.projectWork?{projectWorks:(await(await openProjectWork()).state(selection)).works}:{}),timeoutMs:p.projectSecretary.timeoutMs,aiDefault:ai?.defaultSecretary()??{tool:'codex',path:p.projectSecretary.codexExecutable,source:'project_secretary_startup',observed:null,observedAt:null},aiChoice:choice?{tool:provider?.tool??null,model:choice.model,resolvedModel:provider?.models.find(m=>m.id===choice.model)?.resolvedId??null,effort:choice.effort,configured:true}:null});}
          else if(conversation)json(res,200,await withSupplementDisplay(()=>chat.conversation(selection,conversation[1]!),()=>github!.assertSelection(selection)));else json(res,404,{error:'route_not_found'});return;
        }
        if(req.method!=='POST'||!['/api/project-secretary/ask','/api/project-secretary/continue-question','/api/project-secretary/stop','/api/project-secretary/supplement','/api/project-secretary/associate-supplement','/api/project-secretary/cancel-supplement','/api/project-secretary/review-supplement','/api/project-secretary/review-shared-supplement','/api/project-secretary/verify-shared-supplement','/api/project-secretary/continue-supplements','/api/project-secretary/continue-work','/api/project-secretary/cancel-work'].includes(url.pathname)){json(res,405,{error:'project_chat_route_not_allowed'});return;}
        if(req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json'){json(res,403,{error:'same_origin_json_required'});return;}
        const chunks:Buffer[]=[];let bytes=0;for await(const chunk of req){bytes+=chunk.length;if(bytes>64*1024){json(res,413,{error:'project_chat_question_limit'});return;}chunks.push(Buffer.from(chunk));}
        const body=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(Buffer.concat(chunks)));await verifyProject(selection);
        if(url.pathname.endsWith('/continue-question')){
          if(!exactKeys(body,['requestId']))throw new Error('project_chat_id_invalid');
          json(res,202,await withAI(()=>chat.continueQuestion(selection,body.requestId)));return;
        }
        if(url.pathname.endsWith('/associate-supplement')){json(res,202,await chat.associateSupplement(selection,body));return;}
        if(url.pathname.endsWith('/supplement')){
          const result=await chat.receiveSupplement(selection,body);json(res,202,result);
          for(const target of ('targets' in result?result.targets:[body.target])??[])void withAI(()=>chat.processSupplements(selection,target)).catch(()=>{});
          return;
        }
        if(url.pathname.endsWith('/review-supplement')){
          if(!exactKeys(body,body?.revise===undefined?['requestId']:['requestId','revise'])||
             body.revise!==undefined&&(typeof body.revise!=='string'||!/^[a-f0-9]{64}$/.test(body.revise)))throw new Error('project_supplement_invalid');
          json(res,202,await withAI(()=>chat.reviewSupplement(selection,body.requestId,body.revise)));return;
        }
        if(url.pathname.endsWith('/review-shared-supplement')){
          if(!exactKeys(body,body?.revise===undefined?['requestId','member']:['requestId','member','revise'])||
             body.revise!==undefined&&(typeof body.revise!=='string'||!/^[a-f0-9]{64}$/.test(body.revise)))throw new Error('project_supplement_invalid');
          json(res,202,await withAI(()=>chat.reviewSupplementGroup(selection,body.requestId,body.member,body.revise)));return;
        }
        if(url.pathname.endsWith('/verify-shared-supplement')){
          if(!exactKeys(body,body?.reprepare===undefined?['requestId']:['requestId','reprepare'])||
             body.reprepare!==undefined&&(typeof body.reprepare!=='string'||!/^[a-f0-9]{64}$/.test(body.reprepare)))throw new Error('project_supplement_invalid');
          try{json(res,200,await chat.verifySupplementGroup(selection,body.requestId,body.reprepare));}
          catch(error){
            if(!(error instanceof SharedTestConfirmationRequired))throw error;
            const {proposal,tree,issue}=error,project=selection.repository.fullName;
            const preview={sharedTestApproval:true,project,issue,group:body.requestId,
              candidate:proposal.request.candidate,tree,validationSha256:proposal.request.payloadSha256,expiresAt:proposal.expiresAt};
            const {expiresAt:_,...binding}=proposal;
            json(res,202,await workOwner.requestSupplementRenewal(selection,body.requestId,hash(canonical(binding)),preview,async()=>{
              await error.approve();
              return chat.verifySupplementGroup(selection,body.requestId);
            }));
          }
          return;
        }
        if(url.pathname.endsWith('/cancel-supplement')){if(!exactKeys(body,['requestId']))throw new Error('project_supplement_invalid');json(res,200,await chat.cancelSupplement(selection,body.requestId));return;}
        if(url.pathname.endsWith('/continue-supplements')){
          if(!exactKeys(body,['target']))throw new Error('project_supplement_invalid');
          const result=await withAI(()=>chat.processSupplements(selection,body.target,true));
          if(!result.renewal){json(res,202,result);return;}
          const receipt=result.renewal.requestId.slice('supplement-'.length);
          const group=await memberGroup(selection,receipt);
          const targets=group?.members??[{id:receipt,target:body.target}];
          const pending=await Promise.all(targets.map(async member=>{
            const renewal=member.id===receipt?result.renewal:
              (await withAI(()=>chat.processSupplements(selection,member.target,true,member.id,true))).renewal;
            return renewal?{member,renewal}:null;
          }));
          const members=pending.filter((row):row is NonNullable<typeof row>=>row!==null);
          const review={
            supplementRenewal:true,project:selection.repository.fullName,group:group?.id??receipt,
            works:members.map(({member,renewal})=>({
              receipt:member.id,work:renewal.source,issue:renewal.issue,title:renewal.title,
              candidateH:renewal.candidateH,requirement:renewal.requirement,requirementSha256:renewal.requirementSha256,
              actions:renewal.actions.map(action=>action.request.action),expiresAt:renewal.actions[0]!.expiresAt
            }))
          };
          const digest=hash(canonical(members.map(({renewal:{actions,...renewal}})=>({...renewal,
            actions:actions.map(({expiresAt:_,...action})=>action)
          }))));
          const preview=await workOwner.requestSupplementRenewal(selection,review.group,digest,review,async()=>{
            for(const {member,renewal} of members){
              const controls=await openImplementation(selection,member.target.source);
              await controls.approveSupplementRenewal(renewal,chat.supplementConfirmationCheck(selection,member.target,member.id));
            }
            await Promise.all(targets.map(member=>withProjectAI(selection,()=>chat.processSupplements(selection,member.target,true,member.id))));
            return {originalRequestsRetained:true,receipts:targets.map(member=>member.id)};
          });
          json(res,202,{...preview,newModelInputs:0,originalRequestsRetained:true});return;
        }
        if(url.pathname.endsWith('/continue-work')||url.pathname.endsWith('/cancel-work')){if(!exactKeys(body,['requestId']))throw new Error('project_work_request_invalid');json(res,200,url.pathname.endsWith('/cancel-work')?await chat.cancelWork(selection,body.requestId):await withAI(()=>chat.coordinateWork(selection,body.requestId)));return;}
        json(res,202,await withAI(()=>chat.begin(selection,body)));return;
      }
      const context=selection?await projectPlan(selection):null,plan=context?.plan??p;
      const formalRoute=url.pathname.startsWith('/api/formal-review');
      const receptionRoute=req.method==='POST'&&receptionAction&&context;
      const deferred=!!(formalRoute?context?.unclassifiedSource:context?.project.unresolvedSourceCount)&&!locals.has('project:'+selection?.repository.id);
      if(receptionRoute)await checkReceptionScope(context,receptionAction[1]!);
      else if(req.method!=='GET'&&((formalRoute?context?.formalSourcesUnknown:context?.selectedSourcesUnknown)||deferred))throw new Error('workbench_project_sources_unknown');
      const localPlan:WorkbenchPlan={...plan,sources:plan.sources.filter(source=>p.sources.some(original=>original.id===source.id))};
      const {controls,deliveryControls,deliveryExecution,ownerControls,scopeFollowups,organization,overall,queueActions,polling,secretary,returns,formal,receptions}=await openLocal(localPlan,selection?'project:'+selection.repository.id:'legacy',context?.allowed,!!receptionRoute||!deferred,selection?()=>verifyProject(selection):async()=>{},selection?{account:selection.account.id,repository:selection.repository.id,fullName:selection.repository.fullName}:undefined,ai&&selection?()=>ai.snapshot(selection):undefined,{sources:plan.sources,scope:selection??undefined,unavailableSources:context?.unavailableSources,...(selection&&(p.issueImplementation||p.projectWork)?{originalImplementation:{
        target:async(store,target)=>(await openImplementation(selection)).ownerFeedbackTarget(store,target),
        proof:async(store,target)=>(await openImplementation(selection)).ownerFeedbackProof(store,target)
      }}:{})});
      if(selection)github!.assertSelection(selection);
      if(url.pathname.startsWith('/api/formal-review')){
        if(!formal){if(req.method==='GET'&&url.pathname==='/api/formal-review'){json(res,200,{available:false,entries:[]});return;}throw new Error('formal_review_not_configured');}
        if(req.method==='GET'&&url.pathname==='/api/formal-review'){json(res,200,{available:true,entries:await formal.state()});return;}
        const report=/^\/api\/formal-review-report\/([A-Za-z0-9][A-Za-z0-9_.:-]{0,127})\/([a-f0-9-]{36})$/.exec(url.pathname);if(req.method==='GET'&&report){json(res,200,await formal.report(report[1]!,report[2]!));return;}
        const action=/^\/api\/formal-review\/([A-Za-z0-9][A-Za-z0-9_.:-]{0,127})\/(prepare|start|retry-unsent-primary|repair-confirmed|resume-prepared-test|check|replace-ended|close-unstarted|command-decision)$/.exec(url.pathname);if(req.method!=='POST'||!action){json(res,405,{error:'formal_route_not_allowed'});return;}
        if(req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json'){json(res,403,{error:'same_origin_json_required'});return;}const chunks:Buffer[]=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>4096){json(res,413,{error:'formal_request_limit'});return;}chunks.push(Buffer.from(chunk));}const body=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(Buffer.concat(chunks)));
        if(action[2]==='prepare'){
          const expected=body?.expectedCandidate;
          const workId=body?.projectWorkId;
          if(!exactKeys(body,['requestId',...(Object.hasOwn(body??{},'expectedCandidate')?['expectedCandidate']:[]),...(Object.hasOwn(body??{},'projectWorkId')?['projectWorkId']:[])])||
             Object.hasOwn(body,'expectedCandidate')&&(!exactKeys(expected,['repository','pr','H','B','target'])||
                !Number.isSafeInteger(expected.pr)||expected.pr<1||!['repository','H','B','target'].every(key=>typeof expected[key]==='string')))
            throw new Error('formal_request_invalid');
          if(Object.hasOwn(body,'projectWorkId')&&(!selection||!expected||typeof workId!=='string'||!p.projectWork))
            throw new Error('formal_request_invalid');
          const workConfiguration=p.projectWork;
          const resolve:ResolveFormalWork|undefined=selection&&workConfiguration?async ({repository,pr,H,B,target},issue)=>{
            const candidate={repository,pr,H,B,target};
            const original=ordinaryFormalWork(workConfiguration,candidate,issue);
            const id=workId??original?.work.id;
            if(!id)return undefined;
            if(original&&(!original.current||original.work.id!==id||original.work.account!==selection.account.id||
               original.work.repository!==selection.repository.id||original.work.nodeId!==selection.repository.nodeId))
              throw new Error('formal_original_project_work_changed');
            const project=await openProjectWork();
            const sharedRefs=original?.combinations.filter(ref=>ref.shared&&ref.source.B===B&&ref.source.target===target)??[];
            if(sharedRefs.length){
              const receipts=[...new Set(sharedRefs.map(ref=>ref.shared!.group.id))];
              if(receipts.length!==1||!original)throw new Error('project_shared_supplement_binding_changed');
              const current=await project.sharedDelivery(selection,receipts[0]!,H,id);
              const found=current&&await formal.resolveWork(current.issue,H,current.binding.criteria);
              if(!current||!found?.match||found.match.entry!==action[1]||canonical(found.match.candidate)!==canonical(candidate))
                throw new Error(found?.problem??'formal_candidate_or_requirements_changed');
              return {projectWork:original.work,projectCombination:current.binding,workflowRevision:current.workflowRevision};
            }
            const work=await project.detail(selection,id);
            const workflowRevision=work.draft.preparation?.workflowPrompt?.revision;
            const projectCombination=await project.formalReviewBinding(work,candidate);
            if(!projectCombination&&work.draft.delivery?.H===H&&work.draft.preparation?.H!==B)
              throw new Error('project_work_integration_review_evidence_required');
            const links=projectCombination?.kind==='direct'?await project.formalCandidateLinks(selection,work):[];
            const found=projectCombination?await formal.resolveWork(work.draft.issue,H,projectCombination.criteria,links):null;
            if(found?.problem)throw new Error(found.problem);
            const binding=found?.match;
            if(!projectCombination||!binding||binding.entry!==action[1]||canonical(binding.candidate)!==canonical(candidate))
              throw new Error('formal_candidate_or_requirements_changed');
            const sourceId=work.draft.source;
            const originalTarget=original?.work.target??(sourceId
              ?(await (await openImplementation(selection,sourceId)).supplementTargets(sourceId)).find(t=>t.requestId===work.draft.requestId)
              :undefined);
            if(!originalTarget)throw new Error('formal_original_project_work_changed');
            const {source,requestId,task,operation}=originalTarget;
            return {projectWork:{id,account:selection.account.id,repository:selection.repository.id,nodeId:selection.repository.nodeId,
              target:{source,requestId,task,operation}},projectCombination,workflowRevision};
          }:undefined;
          json(res,200,await withAI(()=>formal.prepare(action[1]!,body.requestId,undefined,true,expected,undefined,undefined,undefined,resolve)));return;
        }
        if(action[2]==='command-decision'){
          if(!exactKeys(body,['operation','sha256','decision'])||typeof body.operation!=='string'||
            !/^[a-f0-9-]{36}$/.test(body.operation)||typeof body.sha256!=='string'||!/^[a-f0-9]{64}$/.test(body.sha256)||
            !['accept','decline'].includes(body.decision))throw new Error('formal_request_invalid');
          json(res,200,await formal.answerNativeCommand(action[1]!,body.operation,body.sha256,body.decision));return;
        }
        if(action[2]==='check'){if(!exactKeys(body,[]))throw new Error('formal_request_invalid');await withAI(()=>formal.advance(true,action[1]!));json(res,200,{entries:await formal.state(action[1]!),remotePublicationNotInferred:true});return;}
        if(action[2]==='replace-ended'){if(!exactKeys(body,['operation','round']))throw new Error('formal_request_invalid');json(res,200,await formal.replaceEndedDual(action[1]!,body.operation,body.round));return;}
        if(!exactKeys(body,['operation']))throw new Error('formal_request_invalid');
        if(action[2]==='close-unstarted'){json(res,200,await formal.closeUnstarted(action[1]!,body.operation));return;}
        json(res,202,await withAI(()=>formal.begin(action[1]!,body.operation,request=>{
          if(!p.projectWork)return;
          const {issue}=request.material;
          assertOrdinaryFormalWork(ordinaryFormalWork(p.projectWork,request.candidate,
            {number:issue.number,bodySha256:hash(issue.body)}),request);
        },action[2]==='repair-confirmed',action[2]==='resume-prepared-test',action[2]==='retry-unsent-primary')));return;
      }
      if(req.method!=='GET'){
        if(!controls&&!deliveryControls?.writable&&!ownerControls&&!organization&&!overall&&!queueActions&&!secretary&&!returns&&!receptions){json(res,405,{error:'read_only_workbench'});return;}
        if(!authorized(req)){json(res,401,{error:'viewer_key_required'});return;}
        const action=/^\/api\/task-control\/([A-Za-z0-9][A-Za-z0-9_.:-]{0,127})\/(start|cancel|native|close-interrupted)$/.exec(url.pathname);
        const scope=/^\/api\/scope-control\/([A-Za-z0-9][A-Za-z0-9_.-]{0,63})\/(stopped|open)$/.exec(url.pathname);
        const delivery=/^\/api\/delivery\/([a-z0-9-]{1,64})\/(prepare|apply)$/.exec(url.pathname);
        const deliveryWork=/^\/api\/delivery-work\/([a-z0-9-]{1,64})\/(prepare|owner-apply|run|reconcile|close-unstarted)$/.exec(url.pathname);
        const batchPreparation=/^\/api\/delivery-preparation\/([a-z0-9-]{1,64})\/register$/.exec(url.pathname);
        const owner=/^\/api\/owner-control\/([a-z0-9-]{1,64})\/(prepare|apply|confirm-scope|confirm-receive|confirm-repair)$/.exec(url.pathname);
        const followup=/^\/api\/scope-followup\/([a-z0-9-]{1,64})\/(prepare|observe|owner-prepare|owner-apply|start|cancel|native|close-interrupted)$/.exec(url.pathname);
        const arrangement=/^\/api\/organization\/([A-Za-z0-9][A-Za-z0-9_.-]{0,63})\/apply$/.exec(url.pathname);
        const overallBaseline=/^\/api\/overall-baseline\/([a-z0-9-]{1,64})\/prepare$/.exec(url.pathname);
        const retrospective=/^\/api\/overall-review\/([a-z0-9-]{1,64})\/(prepare|run|reconcile|close-unstarted)$/.exec(url.pathname);
        const queueAction=/^\/api\/queue-action\/([A-Za-z0-9][A-Za-z0-9_.:-]{0,127})\/run$/.exec(url.pathname);
        const returnAction=/^\/api\/return-work\/([A-Za-z0-9][A-Za-z0-9_.:-]{0,127})\/(start|reconcile|close-unstarted)$/.exec(url.pathname);
        const secretaryAction=/^\/api\/secretary\/([a-z0-9-]{1,64})\/(ask|close-unstarted)$/.exec(url.pathname);
        if(req.method!=='POST'||!(controls&&(action||scope)||deliveryControls?.writable&&(delivery||batchPreparation)||deliveryExecution&&deliveryWork||ownerControls&&owner||scopeFollowups&&followup||organization&&arrangement||overall&&(retrospective||overallBaseline)||queueActions&&queueAction||secretary&&secretaryAction||returns&&returnAction||receptions&&receptionAction)){json(res,405,{error:'task_control_route_not_allowed'});return;}
        if(req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json'){json(res,403,{error:'same_origin_json_required'});return;}
        const chunks:Buffer[]=[];let size=0;for await(const chunk of req){const bytes=Buffer.from(chunk);size+=bytes.length;if(size>(owner||followup||batchPreparation||deliveryWork?98304:delivery||secretaryAction?16384:1024)){json(res,413,{error:'task_control_body_limit'});return;}chunks.push(bytes);}
        let body:any;try{body=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(Buffer.concat(chunks)));}catch{json(res,400,{error:'task_control_invalid_json'});return;}
        if(selection){await github!.confirmSelection(selection.account.id,selection.repository.id);github!.assertSelection(selection);}
        if(receptionAction){
          const id=receptionAction[1]!,requested=receptionAction[2]!;
          if(requested==='check'){if(!exactKeys(body,[]))throw new Error('reception_request_invalid');json(res,200,await receptions!.check(id));}
          else if(requested==='start')json(res,202,await receptions!.begin(id,body));
          else if(requested==='review-command')json(res,200,await receptions!.answerReviewCommand(id,body));
          else{
            const reviewAction=requested.slice('review-'.length) as CompositionReviewAction;
            json(res,reviewAction==='start'||reviewAction==='resume'?202:200,await receptions!.review(id,reviewAction,body));
          }
          return;
        }
        if(returnAction){json(res,202,await withAI(()=>returns!.begin(returnAction[1]!,returnAction[2]!,body)));return;}
        if(secretaryAction){if(secretaryAction[2]==='ask')json(res,202,await withAI(()=>secretary!.begin(secretaryAction[1]!,body)));else{if(!exactKeys(body,['requestId']))throw new Error('secretary_question_invalid');json(res,200,await secretary!.closeUnstarted(secretaryAction[1]!,body.requestId));}return;}
        if(queueAction){if(!exactKeys(body,['requestId']))throw new Error('event_control_request_id_invalid');json(res,200,await queueActions!.execute(queueAction[1]!,body.requestId));return;}
        if(delivery){json(res,200,delivery[2]==='prepare'?await deliveryControls!.prepare(delivery[1]!,body):await deliveryControls!.apply(delivery[1]!,body));return;}
        if(deliveryWork){const id=deliveryWork[1]!,action=deliveryWork[2]!;if(action==='prepare')json(res,200,await deliveryExecution!.prepare(id,body));else if(action==='owner-apply')json(res,200,await deliveryExecution!.applyOwner(id,body));else json(res,202,await withAI(()=>deliveryExecution!.begin(id,action as 'run'|'reconcile'|'close-unstarted',body)));return;}
        if(batchPreparation){json(res,200,await deliveryControls!.register(batchPreparation[1]!,body));return;}
        if(owner){
          if(['confirm-scope','confirm-receive','confirm-repair'].includes(owner[2]!)){
            if(!selection||!exactKeys(body,['proposalSha256'])||!isAuthorityDigest(body.proposalSha256))throw new Error('owner_control_form_invalid');
            const readIssue=async(number:number)=>{
              await verifyProject(selection);
              return (await github!.readRegisteredIssue(selection,number)).item.body;
            };
            const decision=owner[2]==='confirm-scope'?'scope':owner[2]==='confirm-receive'?'receive':'implement-test';
            const prepared=await ownerControls!.localDecision(owner[1]!,body.proposalSha256,decision,selection,readIssue,()=>{
              if(closing)throw new Error('workbench_closing');
              github!.assertSelection(selection);
            });
            json(res,202,await workOwner.requestFormalDecision(selection,owner[1]!,body.proposalSha256,prepared.preview,prepared.perform));
          }else json(res,200,owner[2]==='prepare'?await ownerControls!.prepare(owner[1]!,body):await ownerControls!.apply(owner[1]!,body));
          return;
        }
        if(followup){const action=followup[2]!,source=followup[1]!;if(action==='prepare')json(res,200,await withAI(()=>scopeFollowups!.prepare(source,body)));else if(action==='observe')json(res,200,await scopeFollowups!.observe(source,body));else if(action==='owner-prepare'||action==='owner-apply')json(res,200,await scopeFollowups!.owner(source,action==='owner-prepare'?'prepare':'apply',body));else if(action==='native')json(res,200,await scopeFollowups!.native(source,body));else json(res,202,withAI(()=>scopeFollowups!.begin(source,action as 'start'|'cancel'|'close-interrupted',body)));return;}
        if(overallBaseline){json(res,200,await overall!.prepareFromBaseline(overallBaseline[1]!,body));return;}
        if(retrospective){json(res,202,await withAI(()=>overall!.begin(retrospective[1]!,retrospective[2]! as any,body)));return;}
        if(arrangement){json(res,200,await organization!.apply(arrangement[1]!,body));return;}
        if(scope){if(!exactKeys(body,['revision'])||!Number.isSafeInteger(body.revision)||body.revision<0){json(res,400,{error:'scope_control_revision_required'});return;}json(res,200,await controls!.setScope(scope[1]!,scope[2]!,body.revision));return;}
        if(action![2]==='native'){json(res,200,await controls!.controlNative(action![1]!,body));return;}
        if(!exactKeys(body,[])){json(res,400,{error:'task_control_no_runtime_arguments'});return;}
        if(action![2]==='close-interrupted'){json(res,200,await controls!.closeInterrupted(action![1]!));return;}
        json(res,action![2]==='start'?202:200,action![2]==='start'?await withAI(()=>controls!.begin(action![1]!)):await controls!.cancel(action![1]!));return;
      }

      if (!authorized(req)) { json(res, 401, { error: 'viewer_key_required' }); return; }
      if (url.pathname === '/api/state') { const snapshot=await workbenchState(plan),issueImplementations=selection&&(p.issueImplementation||p.projectWork)?await openImplementation(selection).then(controls=>controls.state()).catch(()=>[]):[];if(selection)github!.assertSelection(selection);json(res, 200, {...snapshot,...(issueImplementations.length?{issueImplementations}:{}),...(receptions?{receptions:await receptions.state(),mode:controls?.mode??(formal?'bounded_formal_review':'bounded_native_reception')}:{}),...(context?{project:{...context.project,controlsDeferred:deferred}}:{}),...(deliveryExecution?{deliveryExecution:await Promise.all((snapshot.deliveries??[]).filter(d=>d.available).map(async d=>{try{return {...await deliveryExecution.state(d.id),available:true};}catch(e){return {batchId:d.id,available:false,reason:safeError(e)};}}))}:{}),...(runtimeIdentity?{runtime:runtimeIdentity}:{}),...(returns?{returnWork:await returns.state(),mode:controls?.mode??'bounded_return_work'}:{}),...(queueActions?{queueActions:await queueActions.state(),queueOptions:queueActions.manifest(),mode:controls?.mode??'bounded_queue_controls'}:{}),...(polling?{sourcePolling:polling.state()}:{}),...(secretary?{secretaries:await secretary.state(),mode:controls?.mode??'bounded_secretary'}:{}),...(controls?{mode:controls.mode,taskControls:await controls.state(),scopeControls:await controls.scopeState()}: {}),...(scopeFollowups?{scopeFollowups:await scopeFollowups.state()}:{}),...(ownerControls?{ownerControls:await ownerControls.state(),mode:controls?.mode??'bounded_owner_proposals'}:{}),...(organization?{organization:await organization.state(),mode:controls?.mode??(ownerControls?'bounded_owner_proposals':'bounded_organization')}:{}),...(overall?{overallReviews:await overall.state(),...(!controls&&!ownerControls&&!organization&&!deliveryControls?{mode:'bounded_overall_review'}:{})}: {})}); return; }
      const returnReport=/^\/api\/return-report\/([A-Za-z0-9][A-Za-z0-9_.:-]{0,127})$/.exec(url.pathname);if(returnReport){if(!returns)throw new Error('report_not_found');json(res,200,await returns.report(returnReport[1]!));return;}
      const contactReport=/^\/api\/task-control-report\/([A-Za-z0-9][A-Za-z0-9_.:-]{0,127})$/.exec(url.pathname);if(contactReport){if(!controls)throw new Error('report_not_found');json(res,200,await controls.report(contactReport[1]!));return;}
      const deliveryWorkReport=/^\/api\/delivery-work-report\/([a-z0-9-]{1,64})\/([A-Za-z0-9][A-Za-z0-9_.-]{0,63})$/.exec(url.pathname);if(deliveryWorkReport){if(!deliveryExecution)throw new Error('report_not_found');json(res,200,await deliveryExecution.report(deliveryWorkReport[1]!,deliveryWorkReport[2]!));return;}
      const secretaryReport=/^\/api\/secretary-report\/([a-z0-9-]{1,64})\/([A-Za-z0-9][A-Za-z0-9_.:-]{0,127})$/.exec(url.pathname);if(secretaryReport){if(!secretary)throw new Error('report_not_found');json(res,200,await secretary.report(secretaryReport[1]!,secretaryReport[2]!));return;}
      const overallReport=/^\/api\/overall-report\/([a-z0-9-]{1,64})$/.exec(url.pathname);if(overallReport){if(!overall)throw new Error('report_not_found');json(res,200,await overall.report(overallReport[1]!));return;}
      const scopeReport=/^\/api\/scope-followup-report\/([a-z0-9-]{1,64})\/([a-f0-9]{64})$/.exec(url.pathname);if(scopeReport){if(!scopeFollowups)throw new Error('report_not_found');json(res,200,await scopeFollowups.report(scopeReport[1]!,scopeReport[2]!));return;}
      const assessment=/^\/api\/delivery-report\/([a-z0-9-]{1,64})\/([A-Za-z0-9][A-Za-z0-9_.-]{0,63})$/.exec(url.pathname);
      if(assessment){if(!deliveryControls)throw new Error('report_not_found');json(res,200,await deliveryControls.report(assessment[1]!,assessment[2]!));return;}
      const message=/^\/api\/message-report\/([a-z0-9-]{1,64})\/([a-f0-9]{64})\/([A-Za-z0-9][A-Za-z0-9_.:-]{0,127})$/.exec(url.pathname);
      if(message){json(res,200,await workbenchMessageReport(plan,message[1]!,message[2]!,message[3]!));return;}
      const feedback=/^\/api\/judgment-feedback-report\/([a-z0-9-]{1,64})$/.exec(url.pathname);
      if(feedback){const source=plan.sources.find(s=>s.id===feedback[1]),keys=[...url.searchParams.keys()].sort();if(!source||keys.join()!=='feedback,judgment'||!text(url.searchParams.get('judgment'),128)||!text(url.searchParams.get('feedback'),128))throw new Error('judgment_feedback_not_selected');json(res,200,await QueueStore.observeJudgmentFeedback(source.store,source.item,{judgment:url.searchParams.get('judgment')!,feedback:url.searchParams.get('feedback')!}));return;}
      const baseline=/^\/api\/owner-baseline\/([a-z0-9-]{1,64})\/([a-f0-9]{64})$/.exec(url.pathname);if(baseline){if(!ownerControls)throw new Error('baseline_not_selected');json(res,200,await ownerControls.baseline(baseline[1]!,baseline[2]!));return;}
      const compositionReport=/^\/api\/composition-review-report\/([a-z0-9-]{1,64})\/([a-f0-9-]{36})$/.exec(url.pathname);
      if(compositionReport){
        const source=plan.sources.find(s=>s.id===compositionReport[1]);
        if(!source)throw new Error('report_not_found');
        const report=await QueueStore.observeCompositionReview(source.store,source.item,compositionReport[2]);
        if(selection)github!.assertSelection(selection);
        json(res,200,report);return;
      }
      const match = /^\/api\/report\/([a-z0-9-]{1,64})\/([a-f0-9-]{36})$/.exec(url.pathname);
      if (match) { json(res, 200, await workbenchReport(plan, match[1]!, match[2]!)); return; }
      json(res, 404, { error: 'route_not_found' });
    } catch (e) { json(res, e instanceof Error && e.message === 'report_not_found' ? 404 : 503, { error: safeError(e),...(e instanceof GitHubProjectError&&e.retryAfterSeconds?{retryAfterSeconds:e.retryAfterSeconds}:{}),...(e instanceof TaskControlRegistrationError?e.diagnostic:{}) }); }
  });
  await new Promise<void>((ok, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', () => { server.removeListener('error', reject); ok(); }); });
  const address = server.address(); if (!address || typeof address === 'string') throw new Error('workbench_address_unavailable');
  host = '127.0.0.1:' + address.port;
  const {controls,ownerControls,organization,overall,deliveryControls,secretary,returns,receptions,queueActions,polling}=initial??{};
  polling?.start();initial?.formal?.start();
  return { url: 'http://' + host + '/#' + token,mode:github?'github_projects':controls?.mode??(ownerControls?'bounded_owner_proposals':organization?'bounded_organization':overall?'bounded_overall_review':deliveryControls?.writable?'bounded_delivery_outcomes':secretary?'bounded_secretary':returns?'bounded_return_work':p.formalReview?'bounded_formal_review':receptions?'bounded_native_reception':queueActions||polling?'bounded_queue_controls':'read_only'),close:async()=>{closing=true;workOwner.close();const closed=new Promise<void>((ok,reject)=>server.close(e=>e?reject(e):ok()));await Promise.allSettled([github?.close(),projectChat?.then(chat=>chat.drain()),ai?.close(),projectWork?.then(work=>work.drain()),...Array.from(implementations.values(),promise=>promise.then(controls=>controls.drain()))]);await Promise.allSettled([...locals.values()].map(async entry=>{const {returns,controls,polling,secretary,scopeFollowups,deliveryExecution,overall,formal,receptions}=await entry.value.catch(()=>null)??{};await Promise.allSettled([returns?.drain(),controls?.drain(),polling?.drain(),secretary?.drain(),scopeFollowups?.drain(),deliveryExecution?.drain(),overall?.drain(),formal?.drain(),receptions?.drain()]);}));await closed;} };
}
