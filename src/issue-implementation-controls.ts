import {supplementBatches,allProjectTools,projectPlanBatches} from './verification.js';
import {programNames,type AIProgram} from './ai-programs.js';
import {AsyncLocalStorage} from 'node:async_hooks';
import {readdirSync} from 'node:fs';
import {integrationOriginals} from './project-work-integration-preview.js';
import {DatabaseSync} from 'node:sqlite';
import {rejectedEditKind,rejectedEditReason} from './implementation-rejected-edit.js';
import {ordinaryValidationId,validationRef,type WorkProposal} from './project-work-contract.js';
import type {SupplementPlanningSource,SupplementVerification} from './project-supplement-planning.js';
import type {ReviewedSupplement,SupplementReviewInput} from './project-supplement-review.js';
import {retainedProjectAdditions} from './implementation-edits.js';
import {readCodingWorkflowSource,type CodingWorkflowPrompt} from './coding-workflow-source.js';
import {readEndedReadonlyImplementationFailure,readEndedNativeImplementationFailure,endedNativeTimeout,readEndedProjectEditRejection,isRestartableHostFailure,recordedHostFailure,requireEndedHostProof,readEndedHostReport,isEndedHostFailure,observeReadonlyWorkspace,type EndedHostFailureProof} from './implementation-readonly-failure.js';
import {captureImplementationAI,parseImplementationAI,readExternalImplementation,readExternalImplementationRefusal,readImplementationCapture,readAcceptedNativeImplementation,verifyImplementationModel,type ImplementationAI,type SupplementRecoveryReference} from './implementation-ai.js';
import {assertWorkCurrent,type CurrentCheckRef} from './project-work-current.js';
import {fixedGit,repositoryFiles,type FixedRepository,type RegisteredWorkValidation} from './project-work-preparation.js';
import {assertFixedWorkspaceSnapshot,checkSupplementSetups,supplementTransport,observeValidationFailure,checkValidationWorkspace,checkValidationTree,checkCorrectionBootstraps,readRecordedValidationFailure,validationResultCapture,requireValidationFailure,readFailedValidationTests,readLatestProjectToolValidation,type ValidationFailureProof,type ValidationLogSelection} from './implementation-validation.js';
import {workValidationDefinition,definitionConsentContents,definitionScopeAllows} from './work-validation-definition.js';
import {projectWorkOrigin,type ProjectWorkOrigin} from './project-chat-contract.js';
import {readCodexCyberRefusal,type NativeCommandDecision} from './repair-native.js';
import {currentAIPreferences} from './ai-settings.js';
import {applyWorkOwnerProposal} from './project-work-runtime.js';
import {historicalWorkOriginals} from './formal-project-work-tests.js';
import {mkdir,readdir,stat,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {QueueStore} from './queue-store.js';
import {canonical} from './comparison.js';
import {shaPattern} from './contract.js';
import type {IssueExecutionFact} from './project-issue-facts.js';
import {hash,privateDirectory} from './snapshot.js';
import {projectFilePath,regular,gitReadOnly as git,tree,treeHash,exists} from './repair-workspace.js';
import {messageId} from './message-contract.js';
import {exactKeys,isAuthorityDigest,ownerGrantInTime,type ActionRequest,type OwnerProposal} from './authority-contract.js';
import {parseDevelopmentTask,developmentTaskId} from './task-contract.js';
import {parseQueueContext,type QueueContext} from './queue-evidence.js';
import {assertTaskObservationCurrentSync,observeTaskWorkspace} from './task-source.js';
import {readOwnerSource,type OwnerObservation} from './authority-source.js';
import {prepareResourceRequest,resourceAction} from './resource-claims.js';
import {withQueueRepairLock} from './queue-repair.js';
import {prepareIssueImplementation,runIssueImplementation,runNativeSupplementRecovery,runValidationCorrection,validationCorrectionInput,type ImplementationRequest,type ImplementationCommandSession,type RetainedNativeImplementation} from './issue-implementation.js';
import {bindProjectTestToCandidate,validProjectOutputDirectories,type ProjectContract,type ProjectRequest} from './project-repair.js';
import {parseDockerConfig,type DockerStartGate} from './docker-sandbox.js';
import {repairPredecessorMatches,type EndedRepairSupplement,type PublishedRepairPredecessor,type SupplementTarget,type ProjectWorkRequest,type ProjectWorkLink} from './project-chat.js';
import type {PublishedHandoffLocation} from './formal-review-controls.js';
import type {PublishedHandoffProgress,PublishedSupplementCheck} from './formal-repair-inbox.js';
import {assertFirstSendCurrent,implementationSourceReadError,ImplementationIssueSourceError,readFirstSendProof,requireFirstSendProof,retainFirstSendReplacement} from './implementation-first-send.js';
import {releaseWorkspace} from './repair-workspace.js';
import {implementationFormalCriteria,implementationResultHead as provenHead,readImplementationResult,readImplementationOwnerProof,implementationOwnerTarget,type ImplementationOwnerTarget,type ImplementationOwnerProof} from './implementation-owner-feedback.js';
type Row=Record<string,any>;
export type ImplementationEntry={id:string;repository:string;store:string;root:string;objects:string;H0:string;base:string;target:string;context:QueueContext;config:{path:string;sha256:string};allowedPaths:string[];materialPaths:string[];protectedPaths:string[];testPlan:string;testPlanSha256:string;expectedImage?:string;testEnvironment?:Pick<ProjectContract,'dependencyHash'|'generatedDirectories'>;approvedIssues:Array<{number:number;bodySha256:string;adjudication:string;goal:string;acceptance:string[]}>;authorization:{implement:string;test:string};budgets:Array<{action:'implement'|'test';ledgerId:string;resourceRef:string;unit:string;quantity:number}>;executionKind:'fixture'|'native_capture';demonstrationFixture:boolean;materialView?:'selected_files';projectFiles?:true;workflowPrompt?:CodingWorkflowPrompt;workRequestId?:string;issueReviewSha256?:string;currentCheck?:CurrentCheckRef;initialRepairRounds?:0};
type Entry=ImplementationEntry;
const supplementActions=['implement','test'] as const;
type SupplementAction=typeof supplementActions[number];
type ExactSupplementAction=Extract<OwnerProposal,{kind:'confirm_action'}>;
export class SharedTestConfirmationRequired extends Error{
  constructor(readonly proposal:ExactSupplementAction,readonly tree:string,readonly issue:number,readonly approve:()=>Promise<void>){
    super('project_shared_supplement_test_owner_confirmation_required');
  }
}
export type SupplementRenewal={source:string;requestId:string;operation:string;issue:number;title:string;
  requirement:string;requirementSha256:string;candidateH:string;actions:ExactSupplementAction[]};

type ReadEntry=Pick<Entry,'id'|'repository'|'store'|'target'>;
type CoveredCombinationMember={source:string;root:string;requestId:string;authorityHead:string;planSha256:string;store:string};
type HistorySource={store:string;item:string};
type Issue={number:number;title:string;body:string;url:string};
type Reader=(number:number)=>Promise<Issue>;
type IssueBasis=Pick<ImplementationRequest['issue'],'number'|'bodySha256'>;
const supplementTestId=(amendment:ReviewedSupplement)=>'supplement-'+amendment.inputSha256.slice(0,20);
type Continuation=NonNullable<ImplementationRequest['continuation']>;
const predecessorHead=(p:Continuation['predecessor'])=>p.H1??p.coveringCandidate;
const supplementBase=(continuation:Continuation)=>continuation.endedRepair?.H??predecessorHead(continuation.predecessor);
const formalRequirements=(ended:EndedRepairSupplement)=>[ended.published!.contract,...ended.published!.revisions.flatMap(item=>
  [item.requirement,...item.acceptance,...(item.shared?[canonical(item.shared)]:[])])].join('\n');
function supplementReviewInput(repository:string,target:SupplementTarget,H1:string,requestId:string,text:string,ended?:EndedRepairSupplement):SupplementReviewInput{
  return {repository,target,H1,requestId,text,...(ended?.published?{formalBase:hash(canonical(ended.published))}:{})};
}
type OrdinaryTestSource=Pick<ProjectRequest,'testPlan'|'testPlanSha256'|'dependencyHash'>&Partial<Pick<ProjectRequest,'generatedDirectories'>>;
async function ordinaryTestPlan(original:OrdinaryTestSource){
  const registered=await regular(original.testPlan).catch(()=>{throw new Error('implementation_original_plan_changed');});
  if(hash(registered)!==original.testPlanSha256)throw new Error('implementation_original_plan_changed');
  const {tools:ordinaryTools,...ordinaryConfig}=allProjectTools(JSON.parse(registered.toString()));
  if(!Array.isArray(ordinaryTools)||!ordinaryTools.length||
     original.dependencyHash===undefined&&!ordinaryTools.some(tool=>ordinaryValidationId(tool.id)))throw new Error('project_supplement_validation_not_product_work');
  return {ordinaryTools:ordinaryTools as Row[],ordinaryConfig};
}
type FormalTestRef=PublishedRepairPredecessor['testPlans'][number];
async function readFormalPlan(ref:FormalTestRef){
  const raw=await regular(ref.path).catch(()=>{throw new Error('formal_repair_supplement_evidence_missing');});
  if(hash(raw)!==ref.sha256)throw new Error('formal_repair_supplement_evidence_missing');
  return allProjectTools(JSON.parse(raw.toString()));
}
function ordinarySupplementExecutor(ordinaryConfig:Row,published?:PublishedRepairPredecessor){
  return parseDockerConfig({...ordinaryConfig.executor,...(published?{image:published.image}:{})});
}
async function supplementVerification(original:OrdinaryTestSource,published?:PublishedRepairPredecessor,imageId?:string):Promise<SupplementVerification>{
  const {ordinaryConfig}=await ordinaryTestPlan(original);
  for(const ref of published?.testPlans??[]){
    const {tools:_,...formalConfig}=await readFormalPlan(ref);
    const comparable=ordinaryConfig.executor.image===published?.image?
      {...ordinaryConfig,executor:{...ordinaryConfig.executor,image:formalConfig.executor.image}}:ordinaryConfig;
    if(canonical(formalConfig)!==canonical(comparable))throw new Error('formal_repair_supplement_test_config_changed');
  }
  const observed=published?.image??imageId;
  if(observed&&!/^sha256:[a-f0-9]{64}$/.test(observed))throw new Error('project_supplement_test_environment_changed');
  return {executor:ordinarySupplementExecutor(ordinaryConfig,published),testPlanSha256:original.testPlanSha256,
    ...(observed?{imageId:observed}:{}),dependencySha256:original.dependencyHash??null};
}
function inheritedFormalPlans(records:ReturnType<QueueStore['issueImplementations']>,source:string,request:ImplementationRequest){
  const refs=new Map<string,FormalTestRef>();
  const predecessors=request.continuation?.history.map(row=>records.original(source,row.requestId))??[];
  for(const original of [...predecessors,request])for(const ref of original.continuation?.endedRepair?.published?.testPlans??[])refs.set(ref.sha256,ref);
  return [...refs.values()];
}
export async function supplementTestPlan(original:OrdinaryTestSource,amendment:ReviewedSupplement,published?:PublishedRepairPredecessor,inherited:FormalTestRef[]=[]){
  const {ordinaryTools,ordinaryConfig}=await ordinaryTestPlan(original);
  const replacements=new Set((amendment.validation.replaces??[]).map(change=>change.ref));
  for(const ref of replacements)if(!ordinaryTools.some(tool=>ordinaryValidationId(tool.id)&&validationRef(tool)===ref))throw new Error('project_supplement_validation_replacement_changed');
  if(replacements.size)for(const ref of inherited){
    if((await readFormalPlan(ref)).tools.some((tool:Row)=>replacements.has(validationRef(tool))))throw new Error('formal_repair_supplement_test_still_required');
  }
  const formalReplacements=new Set(published?.ordinaryReplacements?.map(change=>change.ref));
  const tools=ordinaryTools.filter(tool=>{
    const ref=validationRef(tool);
    return !replacements.has(ref)&&!formalReplacements.has(ref);
  });
  for(const ref of published?.testPlans??[]){
    const {tools:formalTools,...formalConfig}=await readFormalPlan(ref);
    const comparable=ordinaryConfig.executor.image===published?.image
      ?{...ordinaryConfig,executor:{...ordinaryConfig.executor,image:formalConfig.executor.image}}:ordinaryConfig;
    if(canonical(formalConfig)!==canonical(comparable))throw new Error('formal_repair_supplement_test_config_changed');
    for(const tool of formalTools){
      const prior=tools.find(item=>item.id===tool.id);
      if(replacements.has(validationRef(tool)))throw new Error('formal_repair_supplement_test_still_required');
      if(prior){
        if(canonical(prior)!==canonical(tool))throw new Error('formal_repair_supplement_test_config_changed');
        continue;
      }
      if(tool.writableOutputs?.some((output:string)=>!original.generatedDirectories?.includes(output)||
         tools.some(existing=>existing.writableOutputs?.includes(output))))
        throw new Error('formal_repair_supplement_test_config_changed');
      tools.push(tool);
    }
  }
  const executor=ordinarySupplementExecutor(ordinaryConfig,published);
  const bytes=canonical({...ordinaryConfig,executor,...supplementBatches([...tools,{id:supplementTestId(amendment),
    argv:[executor.node,'--input-type=module','--eval',amendment.validation.script],timeoutMs:30000}])});
  if(Buffer.byteLength(bytes)>1024*1024)throw Error('project_supplement_context_limit');
  projectPlanBatches(JSON.parse(bytes));
  return bytes;
}

// The conversation and the registered combination both need the same
// implementation originals. Only GET handlers create this scope. The
// mutable task, workspace, receipt and integration checks run independently.
type DisplayResult={report:Awaited<ReturnType<typeof readImplementationResult>>;image?:string;check:()=>void};
type DisplayOriginals={selection?:()=>void;results:Map<string,DisplayResult>;issues:Map<string,Promise<Row>>};
const displayedResults=new AsyncLocalStorage<DisplayOriginals>();
export function readSupplementIssue(key:string,load:()=>Promise<Row>){
  const issues=displayedResults.getStore()?.issues;
  if(!issues)return load();
  let value=issues.get(key);
  if(!value){value=load();issues.set(key,value);}
  return value;
}
export async function withSupplementDisplay<T>(read:()=>Promise<T>,selection?:()=>void){
  const results=new Map<string,DisplayResult>(),issues=new Map<string,Promise<Row>>();
  const display={results,issues,selection};
  try{
    const view=await displayedResults.run(display,read);
    selection?.();
    for(const result of results.values())result.check();
    return view;
  }finally{display.selection=undefined;results.clear();issues.clear();}
}
async function readSupplementResult(state:Row,observe:(image:string)=>void){
  const results=displayedResults.getStore()?.results;
  if(!results||state.phase!=='returned'||!state.result?.completeCapture)return readImplementationResult(state,observe);
  const key=hash(canonical(state)),existing=results.get(key);
  if(existing){
    if(existing.image)observe(existing.image);
    return existing.report;
  }
  const root=state.plan.operationRoot;
  const check=integrationOriginals(root,false,()=>readdirSync(root));
  let image:string|undefined;
  const report=await readImplementationResult(state,id=>{image=id;observe(id);});
  results.set(key,{report,image,check});
  return report;
}

/** Trusted installation fixes the project, source, adopted Issue, tests and
 * scope. The browser supplies only an option and a stable request identity. */
export class IssueImplementationControls{
  private active=new Map<string,Promise<unknown>>();private accepting=true;private finished?: (target:SupplementTarget)=>Promise<void>;
  private nativeCommandSessions=new Map<string,{session:ImplementationCommandSession;respond:(sha256:string,decision:NativeCommandDecision)=>Promise<void>}>();
  private generated=new Map<string,{path:string;sha256:string}>();
  private retired=new Set<string>();
  private supplementReview?: (input:SupplementReviewInput,executionKind:string,verification?:SupplementVerification)=>Promise<ReviewedSupplement|null>;
  private supplementReviewStatus?: (input:SupplementReviewInput,verification?:SupplementVerification)=>Promise<Row|null>;
  private issueApproval?: (source:string,request:ImplementationRequest,kind:Entry['executionKind'])=>Promise<()=>void>;
  setIssueApproval(read:NonNullable<IssueImplementationControls['issueApproval']>){this.issueApproval=read;}
  private workIssue?: (source:string,basis:IssueBasis,observed:Issue)=>Issue|false|undefined;
  setWorkIssue(read:NonNullable<IssueImplementationControls['workIssue']>){this.workIssue=read;}
  private endedRepair?: (target:SupplementTarget,id:string,text:string,operation:string,onPublished?:(location:PublishedHandoffLocation)=>void,registered?:PublishedSupplementCheck)=>Promise<EndedRepairSupplement|undefined>;
  setSupplementReview(read:NonNullable<IssueImplementationControls['supplementReview']>,inspect?:IssueImplementationControls['supplementReviewStatus']){
    this.supplementReview=read;this.supplementReviewStatus=inspect;
  }
  setEndedRepair(read:NonNullable<IssueImplementationControls['endedRepair']>){this.endedRepair=read;}
  onFinished(callback:(target:SupplementTarget)=>Promise<void>){this.finished=callback;}
  private constructor(private path:string,private sha256:string,private entries:Entry[],private read:Reader,private verify:()=>Promise<void>,private repository:string,private historySources:()=>Promise<readonly HistorySource[]>){}
  static async load(path:string,sha256:string,repository:string,read:Reader,verify:()=>Promise<void>,historySources:()=>Promise<readonly HistorySource[]>=async()=>[]){
    const bytes=await regular(path,128*1024),p=JSON.parse(bytes.toString());
    if(hash(bytes)!==sha256||!exactKeys(p,['schemaVersion','kind','entries'])||p.schemaVersion!==1||p.kind!=='tongxu-issue-implementation-catalog'||!Array.isArray(p.entries)||p.entries.length>8)throw new Error('implementation_catalog_invalid');
    const entries=p.entries.filter((e:Entry)=>e.repository?.toLowerCase()===repository.toLowerCase()) as Entry[];
    for(const e of entries){
      if(!exactKeys(e,['id','repository','store','root','objects','H0','base','target','context','config','allowedPaths','materialPaths','protectedPaths','testPlan','testPlanSha256',...(e.expectedImage!==undefined?['expectedImage']:[]),...(e.testEnvironment!==undefined?['testEnvironment']:[]),'approvedIssues','authorization','budgets','executionKind','demonstrationFixture',...(e.materialView!==undefined?['materialView']:[]),...(e.projectFiles!==undefined?['projectFiles']:[]),...(e.workflowPrompt!==undefined?['workflowPrompt']:[]),...(e.workRequestId!==undefined?['workRequestId']:[]),...(e.issueReviewSha256!==undefined?['issueReviewSha256']:[]),...(e.currentCheck!==undefined?['currentCheck']:[]),...(e.initialRepairRounds!==undefined?['initialRepairRounds']:[]) ])||e.expectedImage!==undefined&&(typeof e.expectedImage!=='string'||!/^sha256:[a-f0-9]{64}$/.test(e.expectedImage))||e.initialRepairRounds!==undefined&&e.initialRepairRounds!==0||e.currentCheck!==undefined&&(!exactKeys(e.currentCheck,['path','sha256'])||typeof e.currentCheck.path!=='string'||resolve(e.currentCheck.path)!==e.currentCheck.path||!isAuthorityDigest(e.currentCheck.sha256))||e.materialView!==undefined&&e.materialView!=='selected_files'||e.projectFiles!==undefined&&(e.projectFiles!==true||e.materialView!==undefined||!Array.isArray(e.allowedPaths)||e.allowedPaths.length!==0)||e.workRequestId!==undefined&&!messageId(e.workRequestId)||!messageId(e.id)||![e.store,e.root,e.objects,e.config?.path,e.testPlan].every(path=>typeof path==='string'&&resolve(path)===path)||!isAuthorityDigest(e.config.sha256)||!isAuthorityDigest(e.testPlanSha256)||![e.H0,e.base].every(x=>/^[a-f0-9]{40}$/.test(x))||typeof e.demonstrationFixture!=='boolean'||!['fixture','native_capture'].includes(e.executionKind)||!Array.isArray(e.approvedIssues)||!e.approvedIssues.length||e.approvedIssues.length>32||!exactKeys(e.authorization,['implement','test'])||!Object.values(e.authorization).every(isAuthorityDigest)||!Array.isArray(e.budgets)||e.budgets.length>16||e.budgets.some(b=>!exactKeys(b,['action','ledgerId','resourceRef','unit','quantity'])||!['implement','test'].includes(b.action)))throw new Error('implementation_entry_invalid');
      if(e.testEnvironment!==undefined&&(!e.projectFiles||!e.workRequestId||!exactKeys(e.testEnvironment,['dependencyHash','generatedDirectories'])||
         !validProjectOutputDirectories(e.testEnvironment.generatedDirectories)||
         e.testEnvironment.dependencyHash!==null&&!isAuthorityDigest(e.testEnvironment.dependencyHash)))
        throw new Error('implementation_registered_test_environment_invalid');
      if(e.issueReviewSha256!==undefined&&(!e.workRequestId||!isAuthorityDigest(e.issueReviewSha256)))throw new Error('implementation_issue_review_binding_invalid');
      if(e.workflowPrompt&&(!e.workRequestId||e.workflowPrompt.use!=='engineering_owner'||
        e.workflowPrompt.executionContract!=='coding-loop-v2'||!isAuthorityDigest(e.workflowPrompt.packageSha256)||
        !/^[a-f0-9]{40}$/.test(e.workflowPrompt.revision)||typeof e.workflowPrompt.system!=='string'||
        hash(e.workflowPrompt.system)!==e.workflowPrompt.sha256||!Array.isArray(e.workflowPrompt.parts)||
        e.workflowPrompt.parts.map(p=>p.text).join('\n\n')!==e.workflowPrompt.system||
        e.workflowPrompt.parts.some(p=>typeof p.text!=='string'||hash(p.text)!==p.sha256)))throw new Error('implementation_workflow_prompt_invalid');
      e.context=parseQueueContext(e.context);if(new Set(e.approvedIssues.map(issue=>issue.number)).size!==e.approvedIssues.length)throw new Error('implementation_duplicate_adopted_issue');
      for(const issue of e.approvedIssues)if(!exactKeys(issue,['number','bodySha256','adjudication','goal','acceptance'])||!Number.isSafeInteger(issue.number)||issue.number<1||!isAuthorityDigest(issue.bodySha256)||!issue.adjudication?.trim()||!issue.goal?.trim()||!Array.isArray(issue.acceptance)||!issue.acceptance.length)throw new Error('implementation_adopted_issue_required');
    }
    if(new Set(entries.map(e=>e.id)).size!==entries.length)throw new Error('implementation_duplicate_entry');
    return new IssueImplementationControls(path,sha256,entries,read,verify,repository,historySources);
  }
  private entry(id:string){const entry=this.entries.find(e=>e.id===id);if(!entry)throw new Error('implementation_project_not_selected');return entry;}
  private async readEntry(id:string,requestId:string){
    const current=this.entries.find(entry=>entry.id===id);
    if(current)return {entry:current,historical:this.retired.has(id)};
    await this.catalog(id);
    const sources=await this.historySources();
    let selected:ReadEntry|undefined;
    for(const store of new Set([...this.entries.map(entry=>entry.store),...sources.map(source=>source.store)])){
      const q=await QueueStore.open(store);
      try{
        const state=q.issueImplementations().findState(id,requestId);
        if(!state)continue;
        if(!this.entries.some(entry=>entry.store===store)&&!sources.some(source=>source.store===store&&source.item===state.task))continue;
        const request=q.issueImplementations().original(id,requestId),definition=q.tasks().definition(state.task);
        if(definition.repository.toLowerCase()!==this.repository.toLowerCase()||request.task!==state.task||request.workspaceRequest.candidate.target!==definition.target)throw new Error('implementation_history_project_mismatch');
        if(isEndedHostFailure(state.result?.failureKind))await readEndedHostReport(state);if(state.phase!=='returned'||!['completed','no_change','failed'].includes(state.result?.status)||!state.result.completeCapture&&!isEndedHostFailure(state.result.failureKind))throw new Error('implementation_history_incomplete');
        if(selected)throw new Error('implementation_history_ambiguous');
        selected={id,store,repository:definition.repository,target:definition.target};
      }finally{q.close();}
    }
    if(!selected)throw new Error('implementation_history_not_configured');
    return {entry:selected,historical:true};
  }
  /** Product preparation supplies immutable catalogues, never browser entries.
   * Each original request stays bound to its own catalogue as other work grows. */
  async includeGenerated(refs:readonly {path:string;sha256:string}[]){
    if(refs.length>128)throw new Error('implementation_history_limit');
    for(const ref of refs){
      const selected=await IssueImplementationControls.load(ref.path,ref.sha256,this.repository,this.read,this.verify,this.historySources);
      if(selected.entries.length!==1)throw new Error('implementation_generated_entry_invalid');
      const entry=selected.entries[0]!,previous=this.entries.find(x=>x.id===entry.id),known=this.generated.get(entry.id);
      if(previous){if(!known||canonical(known)!==canonical(ref)||canonical(previous)!==canonical(entry))throw new Error('implementation_generated_entry_changed');}
      else{this.entries.push(entry);this.generated.set(entry.id,{...ref});}
    }
  }
  markGeneratedCurrent(ids:ReadonlySet<string>){this.retired=new Set([...this.generated.keys()].filter(id=>!ids.has(id)));}
  private catalogHash(id:string){return this.generated.get(id)?.sha256??this.sha256;}
  async registeredProjectValidation(id:string,requestId:string,basis:{source:FixedRepository;issue:number;bodySha256:string;
    approvalSha256:string;store:string;adoption:string;delegation:string}) {
    await this.catalog(id);
    const entry=this.entry(id);
    if(!this.generated.has(id)||this.retired.has(id)||!entry.projectFiles||entry.testEnvironment||entry.workRequestId!==requestId||
       entry.store!==basis.store||entry.objects!==basis.source.path||entry.H0!==basis.source.H||entry.base!==basis.source.H||
       entry.issueReviewSha256!==basis.approvalSha256||entry.authorization.test!==basis.delegation)
      return null;
    const q=await QueueStore.open(entry.store);
    try{
      const records=q.issueImplementations(),state=records.findState(id,requestId),fixed=state?.plan;
      if(!fixed||state.stopped||state.result?.status==='cancelled_unstarted'||
         records.requests(id).some(other=>other.id!==requestId&&other.result?.status!=='cancelled_unstarted'))
        return null;
      const request=fixed.request as ImplementationRequest;
      if(fixed.catalogSha256!==this.catalogHash(id)||request.id!==requestId||request.continuation||
         request.issue.number!==basis.issue||request.issue.bodySha256!==basis.bodySha256||
         request.issueReviewSha256!==basis.approvalSha256||request.adoptedScope.adoption!==basis.adoption||
         fixed.authorization.test!==basis.delegation)
        throw new Error('project_work_registered_validation_changed');
      const definition=await workValidationDefinition(entry,request,true);
      if(!definitionScopeAllows(request,definition))throw new Error('work_validation_material_consent_required');
      const task=q.tasks().definition(state.task);
      const proposal:WorkProposal={goal:task.goal,acceptance:task.acceptance,allowedPaths:[],materialPaths:entry.materialPaths,
        protectedPaths:entry.protectedPaths,questions:[],report:'Reused the registered validation definition for the same reviewed work requirements.',
        validation:{description:definition.description,script:definition.script}};
      const reference:RegisteredWorkValidation={source:id,requestId,catalogSha256:fixed.catalogSha256,
        preparationSha256:definition.preparationSha256,testPlanSha256:definition.testPlanSha256,issueReviewSha256:basis.approvalSha256};
      return {proposal,reference};
    }finally{q.close();}
  }
  private async catalog(id:string){
    const original=this.generated.get(id);
    for(const ref of [{path:this.path,sha256:this.sha256},...(original?[original]:[])])
      if(hash(await regular(ref.path,128*1024))!==ref.sha256)throw new Error('implementation_catalog_changed');
  }
  options(){return this.entries.filter(e=>!this.generated.has(e.id)).map(e=>({id:e.id,issues:e.approvedIssues.map(i=>({number:i.number,goal:i.goal,adjudication:i.adjudication,bodySha256:i.bodySha256})),H0:e.H0,allowedPaths:e.allowedPaths,...(e.projectFiles?{projectFiles:true,protectedPaths:e.protectedPaths}:{}),executionKind:e.executionKind,demonstrationFixture:e.demonstrationFixture}));}
  async prepare(id:string,body:Row){
    try{return await this.prepareSelected(id,body);}catch(error){
      const entry=this.entries.find(e=>e.id===id);if(entry&&messageId(body?.requestId)){
        const q=await QueueStore.open(entry.store);try{if(q.issueImplementations().requests(id).some(r=>r.id===body.requestId))q.issueImplementations().problem(id,body.requestId,error instanceof Error?error.message:'implementation_preparation_failed');}finally{q.close();}
      }
      throw error;
    }
  }
  private async prepareSelected(id:string,body:Row,followup?:{entry:Entry;continuation:NonNullable<ImplementationRequest['continuation']>;beforeRegistration:()=>void},work?:{origin?:ProjectWorkOrigin;beforeRegistration:()=>void;afterRegistration:()=>void;uniqueFirst?:boolean}){
    if(!this.accepting||!exactKeys(body,['requestId','issueNumber'])||!messageId(body.requestId)||!Number.isSafeInteger(body.issueNumber))throw new Error('implementation_start_request_invalid');
    await this.catalog(id);await this.verify();let entry=followup?.entry??this.entry(id);if(this.retired.has(id))throw new Error('implementation_prepared_work_retired');if(entry.workRequestId&&body.requestId!==entry.workRequestId&&!followup)throw new Error('implementation_prepared_work_identity_required');if(entry.initialRepairRounds!==undefined&&!this.generated.has(entry.id))throw new Error('implementation_rounds_host_required');const check=!followup&&entry.currentCheck?assertWorkCurrent(entry.currentCheck):null;
    if(!followup&&entry.projectFiles&&entry.initialRepairRounds===0){
      const binding=check?.binding,p=binding?.predecessor;
      if(!isRestartableHostFailure(p?.failureKind)||!p.project||p.project.store!==entry.store||
         p.project.delegation!==entry.authorization.implement||p.project.delegation!==entry.authorization.test||
         p.source!=='work-'+binding.work+'-v'+(binding.version-1)||entry.id!=='work-'+binding.work+'-v'+binding.version||
         binding.H!==entry.H0||binding.requestId!==body.requestId||entry.workRequestId!==body.requestId||
         entry.approvedIssues.find(i=>i.number===body.issueNumber)?.bodySha256!==binding.issueBodySha256)
        throw new Error('project_work_restart_predecessor_changed');
    }
    const adopted=entry.approvedIssues.find(i=>i.number===body.issueNumber);if(!adopted)throw new Error('implementation_issue_not_adopted');
    const previousQueue=await QueueStore.open(entry.store);let original:ImplementationRequest|undefined,savedCriteria:{goal:string;acceptance:string[]}|undefined,priorCriteria:typeof savedCriteria,originalTitle:string|undefined,originalPaths:string[]|undefined,inheritedAI:ImplementationAI|undefined,inheritedPrompt:ImplementationRequest['workflowPrompt'],inheritedEdit:ImplementationRequest['editProfile'];
    try{const previous=previousQueue.issueImplementations().requests(id).find(r=>r.id===body.requestId);if(previous){
      if(previous.issue!==body.issueNumber)throw new Error('implementation_request_id_is_fixed');
      original=previousQueue.issueImplementations().original(id,body.requestId);
      if(work?.origin&&canonical(original.origin??null)!==canonical(work.origin))throw new Error('implementation_request_id_is_fixed');
      if(original.continuation)await this.checkSupplementPredecessor(entry,original,previous.phase==='registered'&&!previous.stopped);
      if(previous.phase!=='registered'||previous.stopped)return this.publicState(previous);
      if(original.continuation)entry={...entry,H0:original.workspaceRequest.candidate.H,objects:original.workspaceRequest.objects,materialPaths:original.workspaceRequest.materialPaths};
      const savedDefinition=previousQueue.tasks().definition(original.task);savedCriteria=savedDefinition;originalTitle=savedDefinition.title;originalPaths=savedDefinition.paths;
    }if(!original&&followup){const prior=previousQueue.issueImplementations().original(id,followup.continuation.originalTarget.requestId);inheritedAI=prior.implementationAI;inheritedPrompt=prior.workflowPrompt;inheritedEdit=prior.editProfile;}}finally{previousQueue.close();}
    const issue=await this.readAdoptedIssue(entry.id,adopted);
    const continuation=original?.continuation??followup?.continuation;
    const amendment=continuation?.amendment;
    if(entry.projectFiles&&continuation&&(!amendment||!entry.workRequestId||!this.generated.has(id)))throw new Error('project_supplement_review_required');
    if(amendment){
      const q=await QueueStore.open(entry.store);
      let previous:ImplementationRequest,inherited:FormalTestRef[]=[];
      try{
        await this.checkSupplementApproval(entry,q,continuation!);
        const records=q.issueImplementations();previous=records.original(entry.id,continuation!.predecessor.requestId);priorCriteria=q.tasks().definition(previous.task);
        if(amendment.validation.replaces?.length)inherited=inheritedFormalPlans(records,entry.id,previous);
      }finally{q.close();}
      const published=continuation!.endedRepair?.published,bytes=await supplementTestPlan(previous.workspaceRequest,amendment,published,inherited);
      const path=join(entry.root,body.requestId+'-supplement-tests.json');
      try{await writeFile(path,bytes,{flag:'wx',mode:0o600});}
      catch(error){if((error as NodeJS.ErrnoException).code!=='EEXIST'||(await regular(path)).toString()!==bytes)throw error;}
      entry={...entry,testPlan:path,testPlanSha256:hash(bytes),protectedPaths:[...new Set([...entry.protectedPaths,...previous.workspaceRequest.protectedPaths,...(published?.protectedPaths??[])])]};
    }
    const root=join(entry.root,body.requestId),workspace=join(root,'workspace');
    const formal=continuation?.endedRepair?.published?continuation.endedRepair:undefined;
    const revised=!!amendment?.validation.replaces?.length;
    const baseCriteria=priorCriteria??adopted;
    const retired=new Set(formal?.published?.ordinaryReplacements?.map(change=>change.retired));
    const revisedGoal=revised?amendment!.requirement:baseCriteria.goal+(amendment?'\nAdopted revision: '+amendment.requirement:'');
    const goal=savedCriteria?.goal??(revisedGoal+(formal?'\nRequirements retained from the verified formal repair:\n'+formalRequirements(formal):''));
    const acceptance=savedCriteria?.acceptance??[...new Set([...(revised?amendment!.validation.replaces!.flatMap(change=>change.retained):baseCriteria.acceptance.filter(line=>!retired.has(line))),...(formal?.published?.revisions.flatMap(item=>item.acceptance)??[]),...(amendment?.acceptance??[])])];
    let observedPaths=originalPaths??entry.materialPaths;
    if(!originalPaths&&(entry.materialView==='selected_files'||entry.projectFiles&&entry.workRequestId)){
      const seeds=entry.projectFiles?entry.materialPaths:entry.allowedPaths;
      const candidates=await Promise.all(seeds.map(async path=>({path,bytes:Number((await fixedGit({path:entry.objects,H:entry.H0,repository:entry.repository},['cat-file','-s',entry.H0+':'+path])).toString().trim()),protected:false})));
      candidates.sort((a,b)=>a.bytes-b.bytes||a.path.localeCompare(b.path));if(!candidates.length||!Number.isSafeInteger(candidates[0]!.bytes)||candidates[0]!.bytes>64*1024)throw new Error('implementation_observation_material_missing');observedPaths=[candidates[0]!.path];
    }
    const definition=parseDevelopmentTask(Buffer.from(canonical({schemaVersion:1,kind:'tongxu-development-task',id:'implementation-'+body.requestId,repository:entry.repository,title:originalTitle??issue.title,goal,acceptance,source:issue.url+' body sha256 '+adopted.bodySha256+(amendment?' reviewed revision '+amendment.inputSha256:''),issue:issue.number,context:entry.context,workspace,base:entry.base,target:entry.target,paths:observedPaths})));
    const task=developmentTaskId(definition);
    const scopeQueue=await QueueStore.open(entry.store);
    let retainedNative:RetainedNativeImplementation|undefined;
    let adoptedScope:ImplementationRequest['adoptedScope'],executorAccount:number;try{
      if(!followup&&check?.binding.predecessor?.resumeNative)
        retainedNative=await this.retainedNativeImplementation(scopeQueue,check.binding.predecessor);const authority=scopeQueue.authority();executorAccount=authority.configuration().profile.executorId;const adoption=authority.forScope(entry.context.scope.id,{item:task,target:entry.target}).currentAdoption;if(!adoption)throw new Error('implementation_scope_adoption_required');const original=authority.inspectRecordedDecision(adoption);if(original.proposal.kind!=='adopt_scope')throw new Error('implementation_scope_adoption_required');adoptedScope={adoption,body:original.proposal.body,bodySha256:hash(canonical(original.proposal.body)),source:original.source.sourceUrl};}finally{scopeQueue.close();}
    const preferences=currentAIPreferences(['implementer']);
    if(preferences?.nativeExecution&&preferences.scope.repository.fullName.toLowerCase()!==entry.repository.toLowerCase())
      throw new Error('ai_settings_outside_project');
    const nativeExecution=original ? original.nativeExecution :
      entry.projectFiles && entry.executionKind==='native_capture' ? preferences?.nativeExecution??'inherit' : undefined;
    const workspaceRequest:ProjectRequest={schemaVersion:1,kind:'tongxu-project-repair-request',executionRoot:root,objects:entry.objects,candidate:{kind:'local-git',repository:'local/issue-implementation-source',pr:null,H:entry.H0,B:entry.base,target:entry.target},allowedPaths:entry.allowedPaths,materialPaths:entry.materialPaths,protectedPaths:entry.protectedPaths,contract:goal,testPlan:entry.testPlan,testPlanSha256:entry.testPlanSha256,findings:[],authorization:{source:issue.url+' adopted requirement; actual implement/test permission checked by original authority consumer',allowRepair:true,allowReconcileEnded:false,maxRepairRounds:followup?1:entry.initialRepairRounds??1},demonstrationFixture:entry.demonstrationFixture,generatedDirectories:[],...entry.testEnvironment,...(entry.expectedImage?{expectedImage:entry.expectedImage}:{}),...(entry.materialView?{materialView:entry.materialView}:{}),...(entry.projectFiles?{projectFiles:true as const}:{}),...(nativeExecution?{nativeWorkingTree:true as const}:{})};
    const checked=check,selectedAI=original?original.implementationAI:followup?inheritedAI:checked?checked.binding.implementationAI??undefined:captureImplementationAI(entry.repository);if(selectedAI){const snapshot=parseImplementationAI(selectedAI,entry.repository);if(snapshot.scope.account.id!==executorAccount)throw new Error('ai_settings_outside_project');}
    // Legacy standalone catalogs declared the project-tools contract directly.
    // ProjectWork catalogs must carry the prompt verified in their actual preparation.
    const workflowPrompt=original?original.workflowPrompt:followup?inheritedPrompt:entry.workflowPrompt??(entry.projectFiles&&!entry.workRequestId?(await readCodingWorkflowSource()).prompt('engineering_owner'):undefined);
    const issueReviewSha256=original?original.issueReviewSha256:followup?undefined:entry.issueReviewSha256;
    if(retainedNative&&(!nativeExecution||selectedAI?.roles.implementer&&selectedAI.roles.implementer.tool!=='codex'))
      throw new Error('implementation_retained_native_scope_changed');
    const request:ImplementationRequest={schemaVersion:1,kind:'tongxu-issue-implementation',id:body.requestId,task,adoptedScope,issue:{number:issue.number,body:issue.body,bodySha256:adopted.bodySha256,adjudication:adopted.adjudication},workspaceRequest,...(workflowPrompt?{workflowPrompt}:{}),...(issueReviewSha256?{issueReviewSha256}:{}),...(nativeExecution?{nativeExecution}:{}),...((!nativeExecution&&(original?original.editProfile:followup?inheritedEdit:'literal-edits-v1'))?{editProfile:original?original.editProfile:followup?inheritedEdit:'literal-edits-v1' as const}:{}),...(selectedAI?{implementationAI:selectedAI}:{}),...(retainedNative?{retainedNative}:{}),...(continuation?{continuation}:{}),...((original?.origin??work?.origin)?{origin:original?.origin??work?.origin}:{})};
    if(original&&canonical(request)!==canonical(original))throw new Error('implementation_request_id_is_fixed');
    const executorBytes=await regular(entry.config.path);if((JSON.parse(executorBytes.toString()).executionKind??'native_capture')!==entry.executionKind)throw new Error('implementation_executor_kind_mismatch');
    if(hash(executorBytes)!==entry.config.sha256)throw new Error('implementation_executor_changed');
    await mkdir(entry.root,{recursive:true,mode:0o700});await privateDirectory(entry.root,false);const prepared=await prepareIssueImplementation(entry.config.path,request,root),planBytes=await regular(prepared.plan),observation=await observeTaskWorkspace(definition);
    const q=await QueueStore.open(entry.store);
    try{
      if(formal)await this.checkEndedRepair(continuation!.originalTarget,body.requestId,continuation!.supplement.text,entry.H0,formal,undefined,!!original);
      followup?.beforeRegistration();q.registerIssueImplementation(id,request,definition,observation,work?currentAdoption=>{
        work.beforeRegistration();if(currentAdoption!==request.adoptedScope.adoption)throw new Error('implementation_scope_adoption_changed');if(work.uniqueFirst){const existing=this.projectWorkOriginal(q,id,entry,body.issueNumber,currentAdoption!);if(existing&&existing.id!==body.requestId)throw new Error('implementation_project_work_original_exists');}
      }:undefined);
      work?.afterRegistration();
      const current=q.tasks().current(task),candidate=current.manifest.candidate,authority=q.authority(),baseline=authority.forScope(current.context.scope.id,{item:task,target:definition.target}),adoption=baseline.currentAdoption;
      if(!adoption||adoption!==request.adoptedScope.adoption)throw new Error('implementation_scope_adoption_changed');
      const adoptedScope=authority.inspectRecordedDecision(adoption).proposal as Row,scopeBodySha256=hash(canonical(adoptedScope.body));
      const prefix='implementation-'+hash(canonical([id,body.requestId])).slice(0,40),implementIntent=prefix+'-implement',testIntent=prefix+'-test';
      const action=(kind:'implement'|'test'):ActionRequest=>({schemaVersion:1,scopeId:current.context.scope.id,scopeVersion:current.context.scope.version,scopeBodySha256,repository:entry.repository,target:definition.target,action:kind,item:task,candidate:{H:candidate.H,B:candidate.B,subjectSha256:null},paths:entry.projectFiles?[]:kind==='implement'?entry.allowedPaths:entry.materialPaths,...(entry.projectFiles?{projectFiles:true as const}:{}),resourceRefs:entry.budgets.filter(b=>b.action===kind).map(b=>b.resourceRef),...(kind==='test'?{payloadSha256:entry.testPlanSha256}:{})});
      const actions={implement:action('implement'),test:action('test')};
      work?.beforeRegistration();return this.publicState(q.issueImplementations().bind(id,body.requestId,{catalogSha256:this.catalogHash(entry.id),path:prepared.plan,sha256:hash(planBytes),operationRoot:prepared.operation,workspace,executionKind:entry.executionKind,actions,implementIntent,testIntent,budgets:entry.budgets,authorization:entry.authorization,request,...(check?{currentCheck:entry.currentCheck}:{})}));
    }finally{q.close();}
  }
  private projectWorkOriginal(q:QueueStore,id:string,entry:Entry,issueNumber:number,adoption?:string){
    const adopted=entry.approvedIssues.find(i=>i.number===issueNumber);if(!adopted)throw new Error('implementation_issue_not_adopted');
    const matches=q.issueImplementations().requests(id).filter(s=>{
      const r=q.issueImplementations().original(id,s.id);if(r.continuation||s.issue!==issueNumber||s.result?.status==='cancelled_unstarted'||r.issue.bodySha256!==adopted.bodySha256||r.workspaceRequest.candidate.H!==entry.H0||r.workspaceRequest.objects!==entry.objects)return false;
      return (adoption??q.authority().forScope(entry.context.scope.id,{item:s.task,target:entry.target}).currentAdoption)===r.adoptedScope.adoption;
    });
    if(matches.length>1)throw new Error('implementation_project_work_original_ambiguous');return matches[0]??null;
  }
  private projectWorkState(q:QueueStore,entry:ReadEntry,issueNumber:number,request:ProjectWorkRequest){
    const {origin,original}=request;if(!projectWorkOrigin(origin,origin.requestId))throw new Error('project_work_origin_invalid');
    const requestId=original?.requestId??origin.requestId,state=q.issueImplementations().requests(entry.id).find(s=>s.id===requestId);
    if(!state){if(original)throw new Error('project_work_original_not_registered');return null;}
    const fixed=q.issueImplementations().original(entry.id,requestId),definition=q.tasks().definition(fixed.task);
    if(fixed.continuation||state.issue!==issueNumber||definition.repository.toLowerCase()!==entry.repository.toLowerCase()||definition.target!==entry.target||
      (original?.linked?requestId===origin.requestId:requestId!==origin.requestId||canonical(fixed.origin??null)!==canonical(origin)))throw new Error('project_work_original_mismatch');
    return state;
  }
  /** Only a saved user work request calls this host consumer. Original task
   * registration remains the final serial check, including concurrent chats. */
  async coordinateProjectWork(id:string,issueNumber:number,request:ProjectWorkRequest,checkpoint:(link?:ProjectWorkLink)=>void){
    const {origin}=request;if(!projectWorkOrigin(origin,origin.requestId))throw new Error('project_work_origin_invalid');await this.catalog(id);await this.verify();const entry=this.entry(id);
    for(let attempt=0;attempt<2;attempt++){
      const q=await QueueStore.open(entry.store);let previous:Row|null,link:ProjectWorkLink;try{
        previous=this.projectWorkState(q,entry,issueNumber,request)??this.projectWorkOriginal(q,id,entry,issueNumber);
        link={requestId:previous?.id??origin.requestId,linked:!!previous&&previous.id!==origin.requestId};
        if(previous)this.projectWorkState(q,entry,issueNumber,{origin,original:link});
      }finally{q.close();}
      checkpoint(previous?link:undefined);
      let prepared:Row;try{prepared=await this.prepareSelected(id,{requestId:link.requestId,issueNumber},undefined,{...(link.linked?{}:{origin}),beforeRegistration:()=>checkpoint(),afterRegistration:()=>checkpoint(link),uniqueFirst:!previous});}
      catch(error){if((error as Error).message==='implementation_project_work_original_exists'&&attempt===0)continue;throw error;}
      checkpoint(link);if(!prepared.status&&!prepared.stopped)await this.begin(id,link.requestId);return link;
    }
    throw new Error('implementation_project_work_original_changed');
  }
  async readProjectWork(id:string,issueNumber:number,request:ProjectWorkRequest){
    if(!projectWorkOrigin(request.origin,request.origin?.requestId))throw new Error('project_work_origin_invalid');
    const {entry,historical}=await this.readEntry(id,request.original?.requestId??request.origin.requestId),q=await QueueStore.open(entry.store);let s:Row,resourcesSettled=false;try{const checked=this.projectWorkState(q,entry,issueNumber,request);if(!checked)return null;s=checked;if(s.result)resourcesSettled=(s.plan?.resourceRequests??[]).every((resource:string)=>{try{const state=q.issueImplementations().terminalResource(id,s.id,resource);return !state||s.result.status==='cancelled_unstarted'&&['prepared_not_sent','refused'].includes(state.state)||!!q.resources().settledOutcome(resource);}catch{return false;}});}finally{q.close();}
    // Capture liveness alongside the resource snapshot. Reading the complete
    // report may yield while the controller settles resources and exits.
    const state=this.publicState(s),report=s.result&&(s.result.completeCapture||s.result.hostEvidenceComplete)?await readImplementationResult(s):null;
    return {...state,operation:s.operation,resourcesSettled,originPrepared:!!s.plan?.request.origin,originIncludedInCompleteCapture:!!report?.completeCapture&&!!s.plan?.request.origin,report:report?{status:report.status,H0:report.H0,H1:report.H1,report:report.report,completeCapture:report.completeCapture,...(report.hostEvidenceComplete?{hostEvidenceComplete:true,hostReport:report.hostReport,failureKind:report.failureKind}:{})}:null,permissionsGranted:false,...(historical?{historical:true}:{})};
  }
  async cancelProjectWork(id:string,issueNumber:number,request:ProjectWorkRequest){
    // Even without a saved chat link, inspect the queue after the cancellation
    // fence. Registration may have committed in the other database. A matching
    // ID is only a lookup hint; the immutable target/origin must also match.
    const entry=this.entry(id),q=await QueueStore.open(entry.store);let s:Row|null;try{s=this.projectWorkState(q,entry,issueNumber,request);}finally{q.close();}
    if(!s)return {cancelled:true,originalRegistered:false,newModelInputs:0};
    if(s.result&&s.result.status!=='cancelled_unstarted')throw new Error('project_work_original_already_ended');
    return {cancelled:true,originalRegistered:true,original:await this.cancel(id,s.id),newModelInputs:0};
  }
  async stopProjectWork(id:string,issueNumber:number,request:ProjectWorkRequest){const entry=this.entry(id),q=await QueueStore.open(entry.store);let s:Row|null;try{s=this.projectWorkState(q,entry,issueNumber,request);}finally{q.close();}if(!s)throw new Error('project_work_original_not_registered');return this.stop(id,s.id);}
  private publicState(s:Row,includeNativeCommand=false){
    const nativeCommand=includeNativeCommand&&!s.stopped?this.nativeCommandSessions.get(s.source+':'+s.id)?.session.currentCommandApproval():null;
    return {sourceId:'implementation-'+hash(canonical([s.source,s.id])).slice(0,32),id:s.id,task:s.task,logicalOwner:s.logicalOwner,supplement:s.supplement,issue:s.issue,workflow:s.workflow,lastRecordedAt:s.lastRecordedAt,H0:s.H0,H1:s.result?.H1??null,phase:s.phase,reason:s.reason,...(s.plan?.request.nativeExecution?{nativeExecution:s.plan.request.nativeExecution}:{}),...(s.readonlyFailureBlocked?{readonlyFailureBlocked:s.readonlyFailureBlocked}:{}),controllerActive:this.active.has(s.source+':'+s.id),status:s.result?.status??(s.validationFailure&&!s.validationCorrection?'validation_failed':null),stopped:s.stopped,hostEvidenceComplete:s.result?.hostEvidenceComplete===true,failureKind:s.result?.failureKind??null,completeCapture:s.result?.completeCapture===true||!!s.validationFailure,
      ...(nativeCommand?{nativeCommand:{...nativeCommand,provider:programNames[(s.plan?.request.implementationAI?.roles.implementer?.tool??'codex') as AIProgram]}}:{}),...(s.result?.failureClosure?{failureClosureRecorded:true}:{}),...(s.validationCorrection?{validationCorrectionRegistered:true}:{})};
  }
  private standaloneCommands(entry:Entry){
    return !this.generated.has(entry.id)&&!entry.workRequestId&&entry.projectFiles===true&&entry.executionKind==='native_capture';
  }
  async answerStandaloneNativeCommand(id:string,body:Row){
    const entry=this.entry(id);
    if(!this.standaloneCommands(entry)||!exactKeys(body,['requestId','sha256','decision'])||!messageId(body.requestId)||
       !isAuthorityDigest(body.sha256)||!['accept','decline'].includes(body.decision))
      throw new Error('native_command_approval_changed');
    await this.catalog(id);await this.verify();
    const q=await QueueStore.open(entry.store);
    try{
      const state=q.issueImplementations().state(id,body.requestId);
      const command=this.publicState(state,true).nativeCommand;
      if(state.result||!command||command.sha256!==body.sha256||body.decision==='accept'&&!command.allowOnce)
        throw new Error('native_command_approval_changed');
      return this.answerNativeCommand(id,body.requestId,body.sha256,body.decision);
    }finally{q.close();}
  }
  async answerNativeCommand(id:string,requestId:string,sha256:string,decision:NativeCommandDecision){
    this.entry(id);
    const key=id+':'+requestId,active=this.nativeCommandSessions.get(key);
    if(!this.accepting||!this.active.has(key)||!active||active.session.currentCommandApproval()?.sha256!==sha256)
      throw new Error('native_command_approval_changed');
    await active.respond(sha256,decision);
    return {requestId,sha256,decision};
  }
  async taskSources(){const sources:Array<{id:string;title:string;store:string;item:string}>=[];for(const entry of this.entries){const q=await QueueStore.open(entry.store);try{for(const state of q.issueImplementations().requests(entry.id)){if(q.issueImplementations().original(entry.id,state.id).continuation)continue;const definition=q.tasks().definition(state.task);if(definition.repository.toLowerCase()!==entry.repository.toLowerCase())throw new Error('implementation_project_binding_changed');sources.push({id:'implementation-'+hash(canonical([entry.id,state.id])).slice(0,32),title:'Issue #'+state.issue+' · '+definition.title,store:entry.store,item:state.task});}}finally{q.close();}}return sources;}
  async state(source?:string,includeNativeCommand:boolean|'standalone'=false){return Promise.all((source?[this.entry(source)]:this.entries).map(async entry=>{const q=await QueueStore.open(entry.store);try{return {id:entry.id,requests:q.issueImplementations().requests(entry.id).map(s=>this.publicState(s,includeNativeCommand==='standalone'?this.standaloneCommands(entry):includeNativeCommand))};}finally{q.close();}}));}
  async firstInputContinuation(id:string,requestId:string){
    const entry=this.entry(id),q=await QueueStore.open(entry.store);
    try{
      if(this.active.has(id+':'+requestId))throw new Error('implementation_original_controller_active_or_unknown');
      const candidate=q.issueImplementations().firstSendCandidate(id,requestId);
      const definition='dispatchEvent' in candidate.origin?undefined:
        await this.readableDefinition(entry,q.issueImplementations().state(id,requestId),undefined,false);
      await readFirstSendProof(candidate.plan,candidate.origin,true,candidate.checkpoint,definition,candidate.retired);
      return {eligible:true};
    }catch(e){return {eligible:false,reason:e instanceof Error?e.message:'implementation_first_send_unknown'};}
    finally{q.close();}
  }
  async continueFirstInput(id:string,requestId:string){return this.beginSelected(id,requestId,true);}
  async begin(id:string,requestId:string){return this.beginSelected(id,requestId,false);}
  private async beginSelected(id:string,requestId:string,firstSend:boolean){
    if(!this.accepting||!messageId(requestId))throw new Error('implementation_request_invalid');await this.catalog(id);this.entry(id);if(this.retired.has(id))throw new Error('implementation_prepared_work_retired');const key=id+':'+requestId;
    if(this.active.has(key))return {id:requestId,controllerActive:true,duplicate:true};
    const work=this.execute(id,requestId,firstSend).then(async result=>{if(['completed','no_change'].includes(result?.result?.status)&&this.finished){const q=await QueueStore.open(this.entry(id).store);let target:SupplementTarget;try{const request=q.issueImplementations().original(id,requestId);target=request.continuation?.originalTarget??{source:id,requestId,task:request.task,operation:result.operation};}finally{q.close();}await this.finished(target);}return result;});this.active.set(key,work);work.catch(()=>{}).finally(()=>{this.nativeCommandSessions.delete(key);this.active.delete(key);});return {id:requestId,controllerActive:true,registrationIsNotExecution:true};
  }
  private supplementAuthority(q:QueueStore,entry:Entry,state:Row){
    const fixed=state.plan,authorization={...fixed.authorization} as Record<SupplementAction,string>;
    if(!fixed.request.continuation?.amendment||!entry.projectFiles||!this.generated.has(entry.id))
      return {authorization,missing:[] as SupplementAction[]};
    const authority=q.authority(),request=fixed.request as ImplementationRequest;
    const current=authority.forScope(entry.context.scope.id,{item:request.task,target:entry.target});
    const intents=authority.status().intents;
    const missing:SupplementAction[]=[];
    for(const kind of supplementActions){
      const intent=kind==='implement'?fixed.implementIntent:fixed.testIntent;
      const reserved=intents.find(row=>row.requestId===intent);
      if(reserved){
        if(reserved.role!=='implementer'||reserved.adoption!==request.adoptedScope.adoption||
          canonical(reserved.request)!==canonical(fixed.actions[kind]))throw new Error('implementation_exact_authority_required');
        authorization[kind]=reserved.authorization;continue;
      }
      const original=current.requests.find(row=>row.proposalSha256===authorization[kind]);
      if(original?.proposal.kind!=='delegate'||!original.applied||original.revoked||ownerGrantInTime(original.proposal))continue;
      if(current.currentAdoption!==request.adoptedScope.adoption)throw new Error('implementation_scope_adoption_changed');
      if(current.controls.some(control=>control.state==='stopped'&&['investment','implementation'].includes(control.control)))
        throw new Error('owner_action_stopped');
      const exact=current.requests.findLast(row=>row.applied&&row.proposal.kind==='confirm_action'&&
        row.proposal.adoption===request.adoptedScope.adoption&&row.proposal.performerRole==='implementer'&&
        canonical(row.proposal.request)===canonical(fixed.actions[kind]));
      if(exact?.proposal.kind==='confirm_action'&&!exact.revoked&&ownerGrantInTime(exact.proposal))
        authorization[kind]=exact.proposalSha256;
      else missing.push(kind);
    }
    return {authorization,missing};
  }
  private supplementRenewal(q:QueueStore,entry:Entry,id:string):SupplementRenewal|null{
    const state=q.issueImplementations().state(entry.id,id),fixed=state.plan;
    if(state.phase!=='prepared'||state.stopped||!fixed?.request.continuation?.amendment)return null;
    const {missing}=this.supplementAuthority(q,entry,state);
    if(!missing.length)return null;
    const profile=q.authority().configuration().profile;
    const {adoptedScope,continuation}=fixed.request as ImplementationRequest;
    const now=Date.now(),minute=60000;
    const expiresAt=new Date(Math.floor(now/minute)*minute+Math.min(profile.maxGrantDurationMs,60*minute)).toISOString();
    const actions=missing.map((kind):ExactSupplementAction=>({kind:'confirm_action',adoption:adoptedScope.adoption,
      performerRole:'implementer',request:fixed.actions[kind],expiresAt}));
    return {source:entry.id,requestId:id,operation:state.operation,issue:state.issue,title:q.tasks().definition(state.task).title,
      requirement:continuation!.amendment!.requirement,requirementSha256:continuation!.amendment!.inputSha256,
      candidateH:fixed.request.workspaceRequest.candidate.H,actions};
  }
  async approveSupplementRenewal(renewal:SupplementRenewal,checkReceipt:()=>void){
    const entry=this.entry(renewal.source);
    const q=await QueueStore.open(entry.store);
    try{
      await withQueueRepairLock(entry.store,renewal.operation,async()=>{
        const check=()=>{
          checkReceipt();
          const current=q.issueImplementations().state(renewal.source,renewal.requestId);
          if(!this.accepting||this.retired.has(entry.id)||current.phase!=='prepared'||current.stopped||
            current.operation!==renewal.operation)throw new Error('project_supplement_confirmation_changed');
          const pending=this.supplementRenewal(q,entry,renewal.requestId);
          const pendingActions=pending?.actions??[];
          if(pending&&pending.operation!==renewal.operation||pendingActions.some(action=>
            !renewal.actions.some(confirmed=>canonical(confirmed.request)===canonical(action.request)))||
            renewal.actions.some(action=>!ownerGrantInTime(action)))throw new Error('project_supplement_confirmation_changed');
        };
        const state=q.issueImplementations().state(renewal.source,renewal.requestId);
        if(!this.accepting||this.retired.has(entry.id)||state.phase!=='prepared'||state.stopped||state.operation!==renewal.operation||
          state.plan.request.continuation?.amendment?.inputSha256!==renewal.requirementSha256)
          throw new Error('project_supplement_confirmation_changed');
        await this.catalog(entry.id);await this.verify();await this.readAdoptedIssue(entry.id,state.plan.request.issue);
        await this.checkSupplementPredecessor(entry,state.plan.request,true);
        await this.checkSupplementApproval(entry,q,state.plan.request.continuation);
        const profile=q.authority().configuration().profile;
        for(const action of renewal.actions){
          const current=this.supplementRenewal(q,entry,renewal.requestId);
          if(!current?.actions.some(item=>canonical(item.request)===canonical(action.request)))continue;
          check();
          const decision='supplement-renewal-'+hash(canonical(action));
          await applyWorkOwnerProposal(entry.store,profile,action,decision,join(state.plan.request.workspaceRequest.executionRoot,'supplement-owner-confirmation'),check);
        }
        check();
        if(this.supplementRenewal(q,entry,renewal.requestId))throw new Error('project_supplement_confirmation_changed');
      });
    }finally{q.close();}
  }
  private async execute(id:string,requestId:string,firstSend=false){
    const entry=this.entry(id),q=await QueueStore.open(entry.store);let observations:OwnerObservation[]=[];
    let handoff:Awaited<ReturnType<IssueImplementationControls['openPublishedHandoff']>>;
    try{
      const original=q.issueImplementations().state(id,requestId);if(original.result||(original.phase==='active_or_unknown'||original.validationFailure)&&!firstSend)return original;
      if(!original.plan)throw new Error('implementation_preparation_incomplete');const fixed=original.plan;
      return await withQueueRepairLock(entry.store,original.operation,async()=>{
        const {authorization,missing}=this.supplementAuthority(q,entry,original);
        if(missing.length)throw new Error('owner_authorization_expired');
        const continuation=fixed.request.continuation;
        const requiresIssueApproval=!continuation&&(!!entry.issueReviewSha256||!!entry.workRequestId&&!!entry.workflowPrompt);
        if(!continuation&&entry.issueReviewSha256!==fixed.request.issueReviewSha256)
          throw new Error('implementation_issue_review_binding_invalid');
        let assertIssueApproval:(()=>void)|undefined;
        const progress:PublishedHandoffProgress={};
        let liveOperation:string|undefined;
        const testImage=continuation?.amendment?(await this.checkSupplementApproval(entry,q,continuation)).imageId:undefined;
        const refreshIssue=()=>this.readAdoptedIssue(id,fixed.request.issue).then(()=>{});
        const refresh=async()=>{
          if(this.retired.has(id))throw new Error('implementation_stopped');
          if(fixed.currentCheck)assertWorkCurrent(fixed.currentCheck);if(fixed.request.continuation)await this.checkSupplementPredecessor(entry,fixed.request,true,liveOperation?{liveOperation}:progress);await this.catalog(id);if(fixed.catalogSha256!==this.catalogHash(entry.id))throw new Error('implementation_original_catalog_changed');await this.verify().catch(error=>implementationSourceReadError(error,'project'));await refreshIssue();
          const authority=q.authority(),profile=authority.configuration().profile,refs=new Map<string,ReturnType<typeof authority.sourceRequests>[number]>();
          for(const authorizationSha256 of [...Object.values(authorization),...(this.definitionConsentBaseline(q,entry,original)?[this.definitionConsentBaseline(q,entry,original)!]:[])] as string[])for(const ref of authority.sourceRequests(authorizationSha256))refs.set(ref.proposalSha256,ref);
          const root=join(entry.store,'implementation-authority',randomUUID());await mkdir(root,{recursive:true,mode:0o700});observations=[];
          for(const ref of refs.values())observations.push(await this.readImplementationOwner(profile,ref,root,!!fixed.request.nativeExecution));
          for(const resource of fixed.resourceRequests as string[]){let state:Row;try{state=q.resources().status(resource);}catch(error){if((error as Error).message==='original_resource_request_required')continue;throw error;}if(!['prepared_not_sent','refused'].includes(state.state))await resourceAction(entry.store,resource,'lookup','implementer');}
        };
        const failurePath=join(fixed.operationRoot,'failure.json');
        const ownerFailure=!firstSend&&original.phase==='prepared'&&!!fixed.request.workspaceRequest.projectFiles&&!continuation&&
          await exists(failurePath)&&JSON.parse((await regular(failurePath)).toString()).reason==='owner_original_source_unavailable';
        const candidate=firstSend||ownerFailure?q.issueImplementations().firstSendCandidate(id,requestId,ownerFailure):null;
        const sourceFailure=candidate&&!('dispatchEvent' in candidate.origin)?candidate:null;
        const originalProof=candidate&&!sourceFailure?await readFirstSendProof(candidate.plan,candidate.origin,true,candidate.checkpoint,undefined,candidate.retired):null;
        if(originalProof)progress.recovery={kind:'first_input',proof:originalProof};
        handoff=await this.openPublishedHandoff(q,fixed.request,progress);
        await refresh();const authority=q.authority();
        if(requiresIssueApproval){
          if(!this.issueApproval)throw new Error('project_issue_review_approval_pending');
          assertIssueApproval=await this.issueApproval(id,fixed.request,entry.executionKind);
        }
        if(!candidate){
        authority.reserveAction(fixed.implementIntent,fixed.actions.implement,'implementer',authorization.implement,observations);authority.reserveAction(fixed.testIntent,fixed.actions.test,'implementer',authorization.test,observations);
        for(const request of fixed.resourceRequestDefinitions as Row[]){const prepared=await prepareResourceRequest(entry.store,Buffer.from(canonical(request)),'implementer');if(prepared.state==='prepared_not_sent')await resourceAction(entry.store,prepared.id,'claim','implementer');}
        }
        await refresh();
        // Owner and resource reads awaited above can outlast the original review read.
        assertIssueApproval?.();
        const validationDefinition=await this.readableDefinition(entry,original,observations,false);
        const proof=sourceFailure?await readFirstSendProof(sourceFailure.plan,sourceFailure.origin,true,sourceFailure.checkpoint,validationDefinition,sourceFailure.retired):originalProof;
        if(proof)assertFirstSendCurrent(proof,fixed.request.workspaceRequest.executionRoot,{validationDefinition});
        const firstInput=proof?q.issueImplementations().firstInput(id,requestId,proof,observations):null;
        if(proof){
          if(Object.keys(proof.retired).length)q.issueImplementations().retainFirstInputReplacement(id,requestId,proof);
          retainFirstSendReplacement(proof,fixed.request.workspaceRequest.executionRoot);
          if(proof.currentLease)await releaseWorkspace(fixed.workspace,proof.currentLease,proof.released?'verified_unstarted_replacement':
            proof.record.dispatchIntentSha256?'verified_unstarted_dispatch':'verified_unstarted_metadata',true);
          const directory=join(fixed.operationRoot,'first-input');
          if(!await exists(directory))await mkdir(directory,{mode:0o700});
        }
        const retained=fixed.request.retainedNative as RetainedNativeImplementation|undefined;
        let retainedTree;
        if(retained){
          const predecessor=fixed.currentCheck?assertWorkCurrent(fixed.currentCheck).binding.predecessor:undefined;
          if(!predecessor||canonical(await this.retainedNativeImplementation(q,predecessor))!==canonical(retained))
            throw new Error('project_work_restart_predecessor_changed');
          retainedTree=await tree(retained.workspace,true,true);
        }
        q.issueImplementations().problem(id,requestId,'');
        const accepting=()=>{if(!this.accepting)throw new Error('implementation_controller_closing');};
        let result;try{result=await runIssueImplementation(fixed.path,fixed.sha256,fixed.request,fixed.operationRoot,{refresh,refreshIssue,testImage,validationDefinition,beforeFirstInput:assertIssueApproval,dispatchGate:handoff?.dispatch,turnStarted:handoff?()=>{liveOperation=original.operation;}:undefined,unsent:()=>{accepting();if(firstSend)q.issueImplementations().check(id,requestId,observations);else q.issueImplementations().unsent(id,requestId,observations);},check:(effect,shared)=>{accepting();this.checkImplementation(q,id,requestId,observations,effect,shared);},dispatch:()=>{if(firstInput)q.issueImplementations().firstInputDispatch(id,requestId,firstInput,observations,proof!);else q.issueImplementations().dispatch(id,requestId,observations);},
          ...(retained?{retainedBootstrap:{
            unsent:()=>q.issueImplementations().state(id,requestId).phase==='prepared'&&!fixed.resourceRequests.length,
            closeUnsent:()=>{q.issueImplementations().cancel(id,requestId);}
          }}:{}),
          nativeCommandSession:(session,respond)=>this.nativeCommandSessions.set(id+':'+requestId,{session,respond})},proof?{proof,reference:firstInput!}:undefined,retainedTree);}catch(e){if((e as Error).message==='implementation_registered_tests_failed'&&(!fixed.request.workspaceRequest.projectFiles||this.generated.has(id))){const failed=await observeValidationFailure(q.issueImplementations().state(id,requestId));await this.persistValidationFailure(q,id,requestId,failed);if(fixed.request.workspaceRequest.authorization.maxRepairRounds===0){await this.knownFailureSource(q,q.issueImplementations().state(id,requestId));await checkValidationWorkspace(failed,true);const closed=q.issueImplementations().closeValidationFailure(id,requestId,failed);await this.releaseClosedFailure(closed);return closed;}return q.issueImplementations().state(id,requestId);}throw e;}finally{this.nativeCommandSessions.delete(id+':'+requestId);}
        const state=q.issueImplementations().complete(id,requestId,result);
        if(result.status==='completed'){const definition=q.tasks().definition(fixed.request.task);q.tasks().observe(definition,await observeTaskWorkspace(definition));}
        for(const resource of fixed.resourceRequests as string[])await resourceAction(entry.store,resource,'record-result','implementer');
        return state;
      });
    }catch(error){
      q.issueImplementations().problem(id,requestId,error instanceof Error?error.message:'implementation_unknown',
        error instanceof ImplementationIssueSourceError?error.originalFailureSha256:undefined,
        error instanceof ImplementationIssueSourceError?error.refusal:undefined);
      throw error;
    }finally{handoff?.close();q.close();}
  }
  private async readAdoptedIssue(source:string,expected:IssueBasis,changed='implementation_issue_source_changed'){
    const observed=await this.read(expected.number).catch(error=>implementationSourceReadError(error,'issue'));
    const issue=(this.generated.has(source)?this.workIssue?.(source,expected,observed):undefined)??observed;
    if(!issue||issue.number!==expected.number||hash(issue.body)!==expected.bodySha256){
      if(changed==='implementation_issue_source_changed')throw new ImplementationIssueSourceError(changed);
      throw new Error(changed);
    }
    return issue;
  }
  private async persistValidationFailure(q:QueueStore,id:string,requestId:string,p:ValidationFailureProof){
    const path=join(p.record.operationRoot,'validation-failure.json'),bytes=canonical(p.record);try{await writeFile(path,bytes,{flag:'wx',mode:0o600});}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST'||(await regular(path,32*1024*1024)).toString()!==bytes)throw e;}q.issueImplementations().recordValidationFailure(id,requestId,p);
  }
  private async releaseClosedFailure(state:Row){
    const ref=state.result?.failureClosure;if(!ref||state.result.status!=='failed'||ref.failureSha256!==hash(canonical(isEndedHostFailure(state.result?.failureKind)?recordedHostFailure(state)?.record:state.validationFailure)))throw new Error('implementation_known_failure_close_refused');
    await readImplementationResult(state);const closed=join(state.plan.operationRoot,'failure-close');await mkdir(closed,{recursive:true,mode:0o700});const bytes=canonical(state.result),path=join(closed,'result.json');
    try{await writeFile(path,bytes,{flag:'wx',mode:0o600});}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST'||(await regular(path,32*1024*1024)).toString()!==bytes)throw e;}
    const outcome=state.result.failureKind===endedNativeTimeout?'known_ended_native_timeout_closed':state.result.failureKind===rejectedEditKind?'known_pre_registration_edit_failure_closed':isEndedHostFailure(state.result.failureKind)?'known_ended_readonly_failure_closed':'known_validation_failure_closed',lease=ref.lease,lock=join(state.plan.workspace,'.git/tongxu-writer.json'),history=join(lease.operation,'ownership-history');
    if(await exists(lock)){
      const actual=JSON.parse((await regular(lock)).toString());if(canonical(actual)!==canonical(lease))throw new Error('writer_lease_changed');
      await releaseWorkspace(state.plan.workspace,actual,outcome,true);
    }
    const released=JSON.parse((await regular(join(history,lease.generation+'-released.json'))).toString()),original=JSON.parse((await regular(join(history,lease.generation+'-lock.json'))).toString());
    if(await exists(lock)||canonical(original)!==canonical(lease)||canonical(released.lease)!==canonical(lease)||released.outcome!==outcome)throw new Error('implementation_failure_release_unknown');
  }
  private readImplementationOwner(profile:Parameters<typeof readOwnerSource>[0],ref:{proposalSha256:string;commentId:number},directory:string,native:boolean){
    return readOwnerSource(profile,ref.proposalSha256,ref.commentId,join(directory,ref.proposalSha256),native?async()=>{
      const retry=join(directory,'retry');
      await mkdir(retry,{recursive:true,mode:0o700});
      return join(retry,ref.proposalSha256);
    }:undefined);
  }
  private async knownFailureSource(q:QueueStore,s:Row){
    q.issueImplementations().requireFailureClosureBudget(s.source,s.id);
    if(s.validationCorrection||s.plan.resourceRequests.length||await exists(join(s.plan.operationRoot,'revoked.json')))throw new Error('implementation_known_failure_close_refused');
    await this.catalog(s.source);await this.verify();await this.readAdoptedIssue(s.source,s.plan.request.issue);
    const a=q.authority(),status=a.status(),auth=[...new Set<string>(Object.values(s.plan.authorization) as string[])];
    if(status.revocations.some((r:Row)=>[...auth,s.plan.request.adoptedScope.adoption].includes(r.decision)))throw new Error('owner_decision_revoked');
    if(status.controls.some((r:Row)=>r.state==='stopped'&&['implementation','investment'].includes(r.control)))throw new Error('implementation_stopped');
    const refs=new Map<string,ReturnType<typeof a.sourceRequests>[number]>();for(const sha of auth)for(const ref of a.sourceRequests(sha))refs.set(ref.proposalSha256,ref);
    const directory=join(this.entry(s.source).store,'implementation-authority',randomUUID());await mkdir(directory,{recursive:true,mode:0o700});const observations=[];
    for(const ref of refs.values()){const o=await this.readImplementationOwner(a.configuration().profile,ref,directory,!!s.plan.request.nativeExecution);a.apply(ref.proposalSha256,o);observations.push(o);}
    a.adoptionBaseline(s.plan.request.adoptedScope.adoption,observations);
  }
  private async hostFailureProof(q:QueueStore,id:string,requestId:string,edit=false){
    if(this.active.has(id+':'+requestId))throw new Error('implementation_validation_request_active');
    const records=q.issueImplementations(),s=records.state(id,requestId);
    const native=!!s.plan?.request.nativeExecution&&s.reason==='executor_wait_timeout';
    const kind=edit?'rejected_edit':native?'native_timeout':'readonly';
    const reader=edit?readEndedProjectEditRejection:native?readEndedNativeImplementationFailure:readEndedReadonlyImplementationFailure;
    const check=records.hostFailureCheck(id,requestId,kind);
    try{const proof=await reader(s,{...check,controllerReturned:true});q.issueImplementations().recordEndedHostFailure(id,requestId,proof);return proof;}
    catch(error){const e=error as Error&{indexObservation?:Row};q.issueImplementations().hostFailureCheckRejected(id,requestId,check.checkId,e.message,e.indexObservation??null,kind);throw error;}
  }
  private async retainedHostFailureWorkspace(s:Row){
    await readEndedHostReport(s);const data=recordedHostFailure(s).record,plan=JSON.parse((await regular(s.plan.path)).toString()),initial=JSON.parse((await regular(join(s.plan.operationRoot,'initial-tree.json'),20*1024*1024)).toString());
    if(treeHash(initial)!==data.initialTreeSha256)throw new Error('implementation_readonly_original_changed');
    if(data.failureKind===endedNativeTimeout){
      const current=await tree(plan.workspace,true,true),lock=join(plan.workspace,'.git/tongxu-writer.json');
      if(treeHash(current)!==data.treeSha256)throw new Error('implementation_readonly_original_changed');
      assertFixedWorkspaceSnapshot(plan.workspace,plan.candidate.H,current,recordedHostFailure(s).observation.indexSha256,
        await exists(lock)?data.lease:null,true);
    }else await observeReadonlyWorkspace(plan,initial,s.plan.operationRoot);
  }
  private async retainedNativeImplementation(q:QueueStore,predecessor:Row):Promise<RetainedNativeImplementation>{
    const old=q.issueImplementations().state(predecessor.source,predecessor.requestId);
    if(!predecessor.resumeNative||old.stopped||old.result?.failureKind!==endedNativeTimeout||old.plan.request.retainedNative||
       old.operation!==predecessor.operation||old.requestSha256!==predecessor.requestSha256||old.plan.sha256!==predecessor.planSha256||
       old.result.failureClosure?.failureSha256!==predecessor.failureSha256)
      throw new Error('project_work_restart_predecessor_changed');
    await this.retainedHostFailureWorkspace(old);
    const {record}=recordedHostFailure(old),{nativeDirectory:directory,history}=record;
    const names=[['binding.json','launch.json','native-project.json','process.json','native-boundary-failure.json'].map(name=>join(directory,name)),
      ['process.json','stdin.ndjson','stdout.ndjson'].map(name=>join(history,name))].flat();
    const files=Object.fromEntries(names.map(path=>{
      const digest=record.files[path];
      if(!isAuthorityDigest(digest))throw new Error('project_work_restart_predecessor_changed');
      return [path,digest];
    }));
    return {source:predecessor.source,requestId:predecessor.requestId,operation:old.operation,logicalOwner:old.task,
      workspace:old.plan.workspace,treeSha256:record.treeSha256,changed:record.changed,capture:{directory,history,files}};
  }
  async failureRestartInfo(id:string,requestId:string,resumeNative=false){
    if(!this.generated.has(id)||this.active.has(id+':'+requestId))throw new Error('implementation_validation_request_active');
    const entry=this.entry(id),q=await QueueStore.open(entry.store);try{
      const s=q.issueImplementations().state(id,requestId),rounds=s.plan?.request.workspaceRequest.authorization.maxRepairRounds;
      if(s.validationCorrection||s.stopped||resumeNative&&(!entry.projectFiles||s.result?.failureKind!==endedNativeTimeout||
         s.plan?.request.retainedNative||![0,1].includes(rounds))||!resumeNative&&rounds!==1)throw new Error('project_work_restart_limit');
      const ended=isRestartableHostFailure(s.result?.failureKind),edit=entry.projectFiles&&s.reason===rejectedEditReason;
      const unresolved=!s.result&&!s.validationFailure&&(s.reason==='executor_wait_timeout'||edit);
      if(entry.projectFiles&&!ended&&!unresolved)throw new Error('project_work_use_retained_validation_correction');
      const project=entry.projectFiles?{store:entry.store,adoption:s.plan.request.adoptedScope.adoption,delegation:s.plan.authorization.implement}:undefined;
      if(project&&(s.plan.request.workspaceRequest.projectFiles!==true||project.delegation!==s.plan.authorization.test))throw new Error('implementation_readonly_binding_changed');
      const identity={operation:s.operation,requestSha256:s.requestSha256,planSha256:s.plan.sha256,...(project?{project}:{})};
      await this.knownFailureSource(q,s);
      if(ended){await this.retainedHostFailureWorkspace(s);return {...identity,failureSha256:hash(canonical(recordedHostFailure(s).record)),failureKind:s.result.failureKind as 'ended_readonly_timeout'|typeof rejectedEditKind|typeof endedNativeTimeout,
        ...(resumeNative?{resumeNative:true as const}:{})};}
      if(unresolved){const p=await this.hostFailureProof(q,id,requestId,!!edit);if(!isRestartableHostFailure(p.record.failureKind))throw new Error('implementation_host_failure_kind_changed');return {...identity,failureSha256:hash(canonical(p.record)),failureKind:p.record.failureKind};}
      const p=await observeValidationFailure(s);if(s.result){if(!s.result.failureClosure)throw new Error('project_work_restart_limit');await checkValidationTree(p);await this.releaseClosedFailure(s);}else await checkValidationWorkspace(p,true);
      return {...identity,failureSha256:hash(canonical(p.record))};
    }finally{q.close();}
  }
  async closeKnownFailure(id:string,requestId:string,expected:Row,beforeClose:()=>void){
    const entry=this.entry(id),q=await QueueStore.open(entry.store);try{return await withQueueRepairLock(entry.store,q.issueImplementations().state(id,requestId).operation,async()=>{
      let s=q.issueImplementations().state(id,requestId);if(s.stopped)throw new Error('implementation_stopped');await this.knownFailureSource(q,s);
      if(entry.projectFiles&&(!isRestartableHostFailure(expected.failureKind)||canonical(expected.project)!==canonical({store:entry.store,adoption:s.plan.request.adoptedScope.adoption,delegation:s.plan.authorization.implement})||s.plan.authorization.implement!==s.plan.authorization.test))throw new Error('implementation_readonly_binding_changed');
      if(isRestartableHostFailure(expected.failureKind)){
        if(s.result){await this.retainedHostFailureWorkspace(s);if(s.operation!==expected.operation||s.requestSha256!==expected.requestSha256||
          s.plan.sha256!==expected.planSha256||s.result.failureKind!==expected.failureKind||
          hash(canonical(recordedHostFailure(s).record))!==expected.failureSha256)throw new Error('implementation_readonly_binding_changed');
          const lock=join(s.plan.workspace,'.git','tongxu-writer.json'),receipt=join(s.plan.operationRoot,'failure-close','result.json');
          if(await exists(lock)||!await exists(receipt))beforeClose();
          await this.releaseClosedFailure(s);return;}
        const proof=await this.hostFailureProof(q,id,requestId,expected.failureKind===rejectedEditKind);requireEndedHostProof(proof);if(proof.record.failureKind!==expected.failureKind||s.operation!==expected.operation||s.requestSha256!==expected.requestSha256||s.plan.sha256!==expected.planSha256||hash(canonical(proof.record))!==expected.failureSha256)throw new Error('implementation_readonly_binding_changed');if(this.active.has(id+':'+requestId))throw new Error('implementation_validation_request_active');beforeClose();s=q.issueImplementations().closeEndedHostFailure(id,requestId,proof);await this.releaseClosedFailure(s);return;
      }
      const p=await observeValidationFailure(s);
      if(s.operation!==expected.operation||s.requestSha256!==expected.requestSha256||s.plan.sha256!==expected.planSha256||hash(canonical(p.record))!==expected.failureSha256)throw new Error('implementation_validation_original_changed');
      if(s.result){await checkValidationTree(p);await this.releaseClosedFailure(s);return;}
      await this.persistValidationFailure(q,id,requestId,p);await checkValidationWorkspace(p,true);beforeClose();s=q.issueImplementations().closeValidationFailure(id,requestId,p);await this.releaseClosedFailure(s);
    });}finally{q.close();}
  }
  async settleClosedFailure(id:string,requestId:string,mode:'original'|'rejected-read'|{stoppedRoot:string}='original',beforeClose=()=>{}){
    if(!this.generated.has(id))throw new Error('work_validation_definition_not_product_work');
    if(this.active.has(id+':'+requestId))return {active:true};
    const entry=this.entry(id),q=await QueueStore.open(entry.store),records=q.issueImplementations();
    try{return await withQueueRepairLock(entry.store,records.state(id,requestId).operation,async()=>{
      let state=records.state(id,requestId);
      const stopped=typeof mode==='object';
      if(stopped){
        beforeClose();
        if(state.validationCorrection){
          if(!state.stopped)throw new Error('implementation_known_failure_close_refused');
          this.currentValidationRequest(entry,records,mode.stoppedRoot,requestId);
          return this.recordReleasedCorrection(q,state,beforeClose);
        }
        if(requestId!==mode.stoppedRoot||state.supplement||!state.stopped&&!state.result?.failureClosure)
          throw new Error('implementation_known_failure_close_refused');
      }
      const rejected=entry.projectFiles&&(state.result?.failureKind==='ended_project_read_rejection'||state.reason==='read_path_outside_material');
      if(mode==='rejected-read'&&!rejected)throw new Error('project_work_rejected_read_required');
      if(!state.result?.failureClosure){
        const edit=entry.projectFiles&&state.reason===rejectedEditReason;
        const hostFailure=rejected||edit||state.reason==='executor_wait_timeout';
        const validation=stopped&&!hostFailure&&['active_or_unknown','validation_failed'].includes(state.phase);
        if(!hostFailure&&!validation){
          if(stopped)throw new Error('implementation_known_failure_close_refused');
          return {originalRetained:true,phase:state.phase};
        }
        await this.knownFailureSource(q,state);
        if(validation){
          const proof=await observeValidationFailure(state);
          await this.persistValidationFailure(q,id,requestId,proof);
          await checkValidationWorkspace(proof,true);
          checkCorrectionBootstraps(state.plan.operationRoot,records.correctionBootstraps(id,requestId));
          beforeClose();
          state=records.closeValidationFailure(id,requestId,proof);
        }else{
          const proof=await this.hostFailureProof(q,id,requestId,!!edit);
          if(rejected&&proof.record.failureKind!=='ended_project_read_rejection')throw new Error('implementation_readonly_binding_changed');
          beforeClose();
          state=records.closeEndedHostFailure(id,requestId,proof);
        }
      }else{
        await this.knownFailureSource(q,state);
        if(isEndedHostFailure(state.result.failureKind))await this.retainedHostFailureWorkspace(state);
        else await checkValidationTree(await observeValidationFailure(state));
      }
      beforeClose();
      await this.releaseClosedFailure(state);
      return {settled:true};
    });}finally{q.close();}
  }
  async failureRestartFiles(id:string,requestId:string,expected:Row){
    const info=await this.failureRestartInfo(id,requestId,expected.resumeNative===true);if(canonical(info)!==canonical({operation:expected.operation,requestSha256:expected.requestSha256,planSha256:expected.planSha256,failureSha256:expected.failureSha256,...(expected.failureKind?{failureKind:expected.failureKind}:{}),...(expected.project?{project:expected.project}:{}),...(expected.resumeNative===true?{resumeNative:true}:{})}))throw new Error('implementation_validation_original_changed');
    const q=await QueueStore.open(this.entry(id).store);try{const s=q.issueImplementations().state(id,requestId),record=isRestartableHostFailure(s.result?.failureKind)?(await readEndedHostReport(s),recordedHostFailure(s).record):await readRecordedValidationFailure(s),lease=s.result?.failureClosure?.lease;if(!lease)throw new Error('implementation_failure_release_unknown');
      const closure=[join(s.plan.workspace,'.git/index'),join(s.plan.operationRoot,'failure-close/result.json'),
        join(lease.operation,'ownership-history',lease.generation+'-released.json'),join(lease.operation,'ownership-history',lease.generation+'-lock.json')];
      // assertWorkCurrent checks the sealed test inventory and reconstructs
      // the exact native workspace. Only the later release needs a new seal.
      if(s.result?.failureKind===endedNativeTimeout)return closure;
      const paths=info.project?Object.keys(JSON.parse((await regular(join(s.plan.operationRoot,'initial-tree.json'),20*1024*1024)).toString())):
        s.plan.request.workspaceRequest.materialPaths;
      return [...Object.keys(record.files),...paths.map((p:string)=>join(s.plan.workspace,p)),...closure];
    }finally{q.close();}
  }
  private definitionConsentBaseline(q:QueueStore,entry:Entry,s:Row){return (s.plan.request.continuation&&entry.workRequestId?q.issueImplementations().state(entry.id,entry.workRequestId):s).definitionConsent?.baseline as string|undefined;}
  private async validationDefinition(entry:Entry,state:Row){
    if(!this.generated.has(entry.id)||!entry.workRequestId)throw new Error('work_validation_definition_not_product_work');
    const amendment=state.plan.request.continuation?.amendment;
    if(!amendment)return workValidationDefinition(entry,state.plan.request);
    const q=await QueueStore.open(entry.store);
    try{
      const original=q.issueImplementations().original(entry.id,entry.workRequestId);
      // The completed predecessor contributes its frozen definition, while
      // the supplement has its own reviewed plan and current dispatch checks.
      const definition=await workValidationDefinition(entry,original,true);
      const {ordinaryTools}=await ordinaryTestPlan(state.plan.request.workspaceRequest);
      return {...definition,...(entry.testEnvironment||ordinaryTools.some(t=>t.id==='work-acceptance')?{}:{originalDefinitionStatus:'superseded_by_reviewed_revision'}),
        supplement:{...amendment.validation,requirementSha256:amendment.inputSha256,readOnly:true}};
    }finally{q.close();}
  }
  private async readableDefinition(entry:Entry,state:Row,observations:OwnerObservation[]|undefined,required:boolean){
    if(!entry.workRequestId){if(required)throw new Error('work_validation_definition_not_product_work');return undefined;}
    const d=await this.validationDefinition(entry,state);
    if(definitionScopeAllows(state.plan.request,d))return d;
    const q=await QueueStore.open(entry.store);try{
      const root=state.plan.request.continuation?q.issueImplementations().state(entry.id,entry.workRequestId!):state,ref=root.definitionConsent;if(!ref){if(required)throw new Error('work_validation_material_consent_required');return undefined;}
      const contents=q.authority().baselineContents(ref.baseline),expected=definitionConsentContents(d);if(contents.adoption!==d.adoption||contents.material.some(m=>m.text!==expected[m.role as keyof typeof expected]))throw new Error('work_validation_material_consent_changed');
      if(observations){
        q.authority().adoptionBaseline(d.adoption,observations);
        q.authority().acceptedBaseline(ref.baseline,contents.material.map(({name,sha256})=>({name,sha256})),observations);
      }else q.authority().inspectRecordedDecision(ref.baseline);
      return {...d,materialConsent:ref.baseline};
    }finally{q.close();}
  }
  async validationRequest(id:string,rootId:string,expected?:string){
    const entry=this.entry(id),q=await QueueStore.open(entry.store);
    try{return this.currentValidationRequest(entry,q.issueImplementations(),rootId,expected);}finally{q.close();}
  }
  private currentValidationRequest(entry:Entry,records:ReturnType<QueueStore['issueImplementations']>,rootId:string,expected?:string){
    const root=records.state(entry.id,rootId);
    const latest=entry.projectFiles
      ?records.requests(entry.id).findLast(r=>r.logicalOwner===root.task&&r.result?.status!=='cancelled_unstarted')
      :root;
    if(!latest||expected!==undefined&&expected!==latest.id)throw new Error('implementation_validation_request_changed');
    return latest.id as string;
  }
  async validationState(id:string,requestId:string){const entry=this.entry(id),q=await QueueStore.open(entry.store);try{
    const s=q.issueImplementations().state(id,requestId);if(s.result||s.validationCorrection)return null;const p=await observeValidationFailure(s);let reason:string|null=null;
    try{if(this.active.has(id+':'+requestId))throw new Error('implementation_validation_request_active');q.issueImplementations().requireValidationBudget(id,requestId);await checkValidationWorkspace(p,true);checkCorrectionBootstraps(p.record.operationRoot,q.issueImplementations().correctionBootstraps(id,requestId));await this.validationDefinition(entry,s);if(s.stopped)throw new Error('implementation_stopped');}catch(e){reason=(e as Error).message;}
    return {requestId,eligible:reason===null,reason,report:p.record.report,tests:p.record.tests,changed:p.record.changed,completeCapture:true};
  }catch{return null;}finally{q.close();}}
  private async releasedCorrection(s:Row){
    const operation=s.plan?.operationRoot,reference=s.validationCorrection;
    if(!operation||!reference||!s.validationFailure||s.result)throw new Error('implementation_validation_recovery_evidence_required');
    const directory=join(operation,'validation-correction'),json=async(path:string)=>JSON.parse((await regular(path,32*1024*1024)).toString());
    const result=await json(join(directory,'result.json'));
    if(!result.completeCapture||!['completed','failed','no_change'].includes(result.status)||result.requestId!==s.id||result.task!==s.task||result.H0!==s.H0||
       canonical(result.validationCorrection)!==canonical(reference)||canonical(result.firstInputContinuation??null)!==canonical(s.firstInputContinuation??null)||
       result.status!=='completed'&&result.H1!==null||result.status==='no_change'&&result.coveringCandidate!==s.H0)throw new Error('implementation_validation_recovery_result_changed');
    const workspace=s.plan.workspace;
    if(await exists(join(workspace,'.git','tongxu-writer.json')))throw new Error('implementation_validation_writer_active_or_unknown');
    const handoffs=(await readdir(directory)).filter(name=>/^handoff-[0-9a-f-]{36}-1\.json$/.test(name));
    if(handoffs.length!==1)throw new Error('implementation_validation_recovery_writer_changed');
    const handoff=await json(join(directory,handoffs[0]!)),generation=handoffs[0]!.slice(8,-7),lease=handoff.lease;
    const planBytes=await regular(s.plan.path);
    if(hash(planBytes)!==s.plan.sha256)throw new Error('implementation_validation_recovery_result_changed');
    const plan=JSON.parse(planBytes.toString());
    const release=await json(join(operation,'ownership-history',generation+'-released.json'));
    const retained=await json(join(operation,'ownership-history',generation+'-lock.json'));
    // readImplementationResult below independently matches the resume
    // flag to the original transport. A retained tree alone proves no session.
    const resumed=result.nativeSessionResumed===true;
    if(lease?.generation!==generation||lease.operation!==operation||lease.status!=='held'||handoff.to!==result.sessionId||
       resumed&&result.sessionId!==s.validationFailure.sessionId||
       handoff.sessionContinuity!==(resumed?'resumed_implementer_session':'new_implementer_context')||
       !!result.nativeSessionResumed!==(!!s.plan.request.nativeExecution&&(s.plan.request.implementationAI?.roles.implementer?.tool??'codex')==='codex')||
       handoff.verifiedTreeSha256!==s.validationFailure.treeSha256||canonical(handoff.grant)!==canonical(await json(plan.grant))||
       release.outcome!==result.status||!Number.isFinite(Date.parse(release.at))||canonical(release.lease)!==canonical(lease)||canonical(retained)!==canonical(lease))
      throw new Error('implementation_validation_recovery_writer_changed');
    await readImplementationResult({...s,result});
    const postRepair=join(directory,'post-repair');
    const tested=result.testsDirectory===postRepair?await readFailedValidationTests(postRepair,plan,false):
      plan.project.projectFiles?await readLatestProjectToolValidation(directory,reference.nativeDirectory,plan):null;
    if(!tested||result.testsDirectory!==('directory' in tested?tested.directory:postRepair)||
       canonical(tested.result)!==canonical(result.tests)||treeHash(tested.tested)!==result.treeSha256||
       tested.result.passed!==(result.status!=='failed')||
       result.status==='completed'&&canonical(await bindProjectTestToCandidate(workspace,{...plan.candidate,H:result.H1},tested.result))!==canonical(result.testCandidateBinding))
      throw new Error('implementation_validation_recovery_result_changed');
    if(await git(workspace,['rev-parse','HEAD'])!==(result.H1??s.H0)||treeHash(await tree(workspace,true,plan.project.nativeWorkingTree===true))!==result.treeSha256||
       await exists(join(workspace,'.git','tongxu-writer.json')))throw new Error('implementation_validation_recovery_workspace_changed');
    return result;
  }
  async validationRecovery(id:string,requestId:string){
    const entry=this.entry(id),q=await QueueStore.open(entry.store);
    try{
      if(this.active.has(id+':'+requestId))return null;
      const s=q.issueImplementations().state(id,requestId);
      if(!s.validationCorrection||s.result)return null;
      const result=await this.releasedCorrection(s);
      return {requestId,H:result.H1,status:result.status};
    }catch{return null;}finally{q.close();}
  }
  async reconcileValidation(id:string,requestId:string){
    const entry=this.entry(id),q=await QueueStore.open(entry.store);
    try{
      const records=q.issueImplementations(),original=records.state(id,requestId);
      if(!original.validationCorrection||this.active.has(id+':'+requestId))throw new Error('implementation_validation_recovery_evidence_required');
      return await withQueueRepairLock(entry.store,original.operation,()=>this.recordReleasedCorrection(q,records.state(id,requestId)));
    }finally{q.close();}
  }
  private async recordReleasedCorrection(q:QueueStore,state:Row,beforeClose=()=>{}){
    if(state.result)return {...this.publicState(state),newModelInputs:0};
    const result=await this.releasedCorrection(state);
    beforeClose();
    const ended=q.issueImplementations().complete(state.source,state.id,result);
    if(result.status==='completed'){
      const definition=q.tasks().definition(state.task);
      q.tasks().observe(definition,await observeTaskWorkspace(definition));
    }
    return {...this.publicState(ended),newModelInputs:0};
  }
  async definitionConsentPreview(id:string,requestId:string){const entry=this.entry(id),q=await QueueStore.open(entry.store);try{
    const s=q.issueImplementations().state(id,requestId);if(!this.generated.has(entry.id))throw new Error('work_validation_definition_not_product_work');if(s.result||s.validationCorrection||this.active.has(id+':'+requestId))throw new Error('implementation_validation_correction_consumed');q.issueImplementations().requireValidationBudget(id,requestId);const p=await observeValidationFailure(s);await checkValidationWorkspace(p,true);checkCorrectionBootstraps(p.record.operationRoot,q.issueImplementations().correctionBootstraps(id,requestId));await this.persistValidationFailure(q,id,requestId,p);
    const d=await this.validationDefinition(entry,s);if(definitionScopeAllows(s.plan.request,d)||s.definitionConsent)return {alreadyAuthorized:true};
    const proposal=q.authority().baselineProposal(d.adoption,definitionConsentContents(d)),prepared=q.authority().prepare('work-validation-material-'+hash(canonical(proposal)),Buffer.from(canonical(proposal)));
    return {proposalSha256:prepared.proposalSha256,definition:d,adoption:d.adoption};
  }finally{q.close();}}
  async recordDefinitionConsent(id:string,requestId:string,baseline:string){const entry=this.entry(id),q=await QueueStore.open(entry.store);try{
    const s=q.issueImplementations().state(id,requestId),d=await workValidationDefinition(entry,s.plan.request),contents=q.authority().baselineContents(baseline),expected=definitionConsentContents(d);
    if(contents.adoption!==d.adoption||contents.material.some(m=>m.text!==expected[m.role as keyof typeof expected]))throw new Error('work_validation_material_consent_changed');q.authority().inspectRecordedDecision(baseline);return q.issueImplementations().recordDefinitionConsent(id,requestId,baseline);
  }finally{q.close();}}
  async correctValidation(id:string,requestId:string){
    if(!this.accepting||!messageId(requestId))throw new Error('implementation_request_invalid');await this.catalog(id);this.entry(id);if(this.retired.has(id))throw new Error('implementation_prepared_work_retired');const key=id+':'+requestId;if(this.active.has(key))return {id:requestId,controllerActive:true,duplicate:true};
    const work=this.executeValidation(id,requestId).then(async s=>{if(s.result?.status==='completed'&&this.finished){const q=await QueueStore.open(this.entry(id).store);try{const r=q.issueImplementations().original(id,requestId);await this.finished(r.continuation?.originalTarget??{source:id,requestId,task:r.task,operation:s.operation});}finally{q.close();}}return s;});this.active.set(key,work);work.catch(()=>{}).finally(()=>{this.nativeCommandSessions.delete(key);this.active.delete(key);});return {id:requestId,controllerActive:true,registrationIsNotExecution:true};
  }
  private async executeValidation(id:string,requestId:string){const entry=this.entry(id),q=await QueueStore.open(entry.store);
    let handoff:Awaited<ReturnType<IssueImplementationControls['openPublishedHandoff']>>;
    try{
    const original=q.issueImplementations().state(id,requestId);return await withQueueRepairLock(entry.store,original.operation,async()=>{
      const current=q.issueImplementations().state(id,requestId);if(current.result)return current;if(current.validationCorrection)throw new Error('implementation_validation_correction_consumed');q.issueImplementations().requireValidationBudget(id,requestId);
      const p=await observeValidationFailure(current);await checkValidationWorkspace(p,true);await this.persistValidationFailure(q,id,requestId,p);let observations:OwnerObservation[]=[];
      const request=current.plan.request as ImplementationRequest,continuation=request.continuation;
      let progress:PublishedHandoffProgress={recovery:{kind:'validation',proof:p}};
      handoff=await this.openPublishedHandoff(q,request,progress);
      const testImage=continuation?.amendment?(await this.checkSupplementApproval(entry,q,continuation)).imageId:undefined;
      const refreshIssue=()=>this.readAdoptedIssue(id,request.issue).then(()=>{});
      const refresh=async()=>{if(!this.accepting)throw new Error('implementation_controller_closing');await this.catalog(id);if(current.plan.catalogSha256!==this.catalogHash(id))throw new Error('implementation_original_catalog_changed');await this.verify().catch(error=>implementationSourceReadError(error,'project'));await refreshIssue();
        if(continuation)await this.checkSupplementPredecessor(entry,request,true,progress);
        const a=q.authority(),profile=a.configuration().profile,refs=new Map<string,ReturnType<typeof a.sourceRequests>[number]>(),s=q.issueImplementations().state(id,requestId);for(const auth of [...Object.values(this.supplementAuthority(q,entry,current).authorization),...(s.definitionConsent?[s.definitionConsent.baseline]:[])] as string[])for(const r of a.sourceRequests(auth))refs.set(r.proposalSha256,r);
        const root=join(entry.store,'implementation-authority',randomUUID());await mkdir(root,{recursive:true,mode:0o700});observations=[];for(const ref of refs.values())observations.push(await this.readImplementationOwner(profile,ref,root,!!request.nativeExecution));q.issueImplementations().check(id,requestId,observations);
      };
      await refresh();const definition=await this.readableDefinition(entry,q.issueImplementations().state(id,requestId),observations,true),input=validationCorrectionInput(p,current.plan.request,definition);await checkValidationWorkspace(p,true);await refresh();
      const retry=checkCorrectionBootstraps(p.record.operationRoot,q.issueImplementations().correctionBootstraps(id,requestId)),directory=join(p.record.operationRoot,'validation-correction');
      await mkdir(directory,{mode:0o700,recursive:true});
      const nativeDirectory=join(directory,retry?'native-retry-'+randomUUID():'native');
      const ref={failureSha256:hash(canonical(p.record)),inputSha256:hash(input),definition:definition!,nativeDirectory};
      const bootstrap={nativeDirectory,operation:p.record.operationRoot as string,requestSha256:current.requestSha256 as string,
        failureSha256:ref.failureSha256,inputSha256:ref.inputSha256,definitionSha256:hash(canonical(definition)),lease:p.lease!};
      const records=q.issueImplementations();
      records.startCorrectionBootstrap(id,requestId,p,bootstrap);
      const result=await runValidationCorrection(p,request,ref,input,current.firstInputContinuation,{
        refresh,refreshIssue,testImage,dispatchGate:handoff?.dispatch,unsent:()=>{},
        nativeCommandSession:(session,respond)=>this.nativeCommandSessions.set(id+':'+requestId,{session,respond}),
        turnStarted:handoff?()=>{progress={liveOperation:current.operation};}:undefined,
        correctionBootstrapEnded:evidence=>records.endCorrectionBootstrap(id,requestId,bootstrap,evidence),
        check:(effect,shared)=>{
          if(!this.accepting)throw new Error('implementation_controller_closing');
          this.checkImplementation(q,id,requestId,observations,effect,shared);
        },
        dispatch:()=>{records.reserveValidationCorrection(id,requestId,p,input,definition!,nativeDirectory,observations);},
        beforeFirstInput:()=>records.checkReservedValidationCorrection(id,requestId,p,ref)
      },async()=>{
        await checkValidationWorkspace(p,true);await refresh();
        await releaseWorkspace(current.plan.workspace,p.lease as any,'verified_known_validation_failure');
      });
      const state=q.issueImplementations().complete(id,requestId,result);if(result.status==='completed')q.tasks().observe(q.tasks().definition(current.task),await observeTaskWorkspace(q.tasks().definition(current.task)));return state;
    });
  }catch(e){q.issueImplementations().problem(id,requestId,(e as Error).message);throw e;}finally{handoff?.close();q.close();}}
  async cancel(id:string,requestId:string){const entry=this.entry(id),q=await QueueStore.open(entry.store);try{
    const request=q.issueImplementations().original(id,requestId);if(request.continuation)await this.checkSupplementPredecessor(entry,request,false);
    q.issueImplementations().cancel(id,requestId);const state=q.issueImplementations().state(id,requestId);
    for(const resource of state.plan?.resourceRequests??[]){try{let value=q.issueImplementations().terminalResource(id,requestId,resource);if(!value)continue;if(value.pendingResultAttempt)value=await resourceAction(entry.store,resource,'lookup','implementer');if(value.claim?.state==='held')await resourceAction(entry.store,resource,'record-result','implementer');}catch(error){q.issueImplementations().problem(id,requestId,error instanceof Error?error.message:'implementation_resource_result_pending');}}
    return this.publicState(q.issueImplementations().state(id,requestId));
  }finally{q.close();}}
  async stop(id:string,requestId:string){const entry=this.entry(id),q=await QueueStore.open(entry.store);try{return this.publicState(q.issueImplementations().stop(id,requestId));}finally{q.close();}}
  async stopWorkFamily(id:string,requestId:string){
    const q=await QueueStore.open(this.entry(id).store);
    try{
      const records=q.issueImplementations(),original=records.state(id,requestId);
      for(const request of records.requests(id))if(request.logicalOwner===original.task)records.stop(id,request.id);
    }finally{q.close();}
  }
  async testIntegration<T>(source:string,requestId:string,input:{H:string;B:string;target:string},
    check:()=>Promise<void>,admit:()=>void,withWorkStart:(effect:()=>void)=>void,
    run:(project:ProjectContract,authorize:(workspace:string,H:string,sharedPlanSha256?:string)=>Promise<DockerStartGate>)=>Promise<T>,
    members:CoveredCombinationMember[]=[]){
    const entry=this.entry(source),q=await QueueStore.open(entry.store);
    const queues=new Map([[entry.store,q]]);
    try{
      const records=q.issueImplementations(),state=records.state(source,requestId),fixed=state.plan;
      if(!this.generated.has(source)||!entry.projectFiles||state.stopped||provenHead(state.result)!==input.H||fixed.resourceRequests.length)throw new Error('project_work_integration_test_authority_required');
      const report=await readImplementationResult(state),bytes=await regular(fixed.path);
      if(report.tests?.passed!==true||hash(bytes)!==fixed.sha256)throw new Error('project_work_integration_preview_evidence_required');
      const project=JSON.parse(bytes.toString()).project as ProjectContract,base=q.tasks().definition(state.task);
      const authority=q.authority(),originalAuthorization=fixed.authorization.test,profile=authority.configuration().profile;
      for(const member of members){
        if(!this.generated.has(member.source)||this.entry(member.source).store!==member.store)
          throw new Error('project_shared_supplement_binding_changed');
        if(!queues.has(member.store))queues.set(member.store,await QueueStore.open(member.store));
      }
      const stores=[...queues.keys()].sort();
      const lockMembers=(index:number,effect:()=>void):void=>{
        const store=stores[index];
        if(!store){effect();return;}
        queues.get(store)!.withOriginalWorkSnapshot(records=>{
          for(const member of members.filter(row=>row.store===store)){
            const latest=records.requests(member.source).findLast(row=>row.result?.status!=='cancelled_unstarted');
            if(this.retired.has(member.source)||!latest||latest.id!==member.requestId||latest.stopped||
               latest.plan?.sha256!==member.planSha256||provenHead(latest.result)!==member.authorityHead||records.state(member.source,member.root).stopped)
              throw new Error('project_shared_supplement_binding_changed');
          }
          lockMembers(index+1,effect);
        });
      };
      const authorize=async(workspace:string,H:string,sharedPlanSha256?:string):Promise<DockerStartGate>=>{
        if(!!members.length!==!!sharedPlanSha256||sharedPlanSha256&&!isAuthorityDigest(sharedPlanSha256))
          throw new Error('project_shared_supplement_binding_changed');
        const definition=parseDevelopmentTask(Buffer.from(canonical({...base,id:'integration-'+H,workspace,base:input.B,target:input.target})));
        const observed=await observeTaskWorkspace(definition);
        if(observed.head!==H)throw new Error('project_work_integration_commit_unverified');
        const {item}=q.tasks().observe(definition,observed),action:ActionRequest={...fixed.actions.test,
          item,target:input.target,candidate:{H,B:input.B,subjectSha256:null},...(sharedPlanSha256?{payloadSha256:sharedPlanSha256}:{})};
        let authorization=originalAuthorization;
        if(members.length){
          const scope=authority.forScope(action.scopeId,{item,target:action.target});
          const old=scope.requests.find(row=>row.proposalSha256===originalAuthorization);
          if(old?.applied&&!old.revoked&&old.proposal.kind==='delegate'&&!ownerGrantInTime(old.proposal)){
            const adoption=old.proposal.adoption;
            const replacement=scope.requests.findLast(row=>row.applied&&row.proposal.kind==='confirm_action'&&
              row.proposal.adoption===adoption&&row.proposal.performerRole==='implementer'&&
              canonical(row.proposal.request)===canonical(action));
            if(replacement?.proposal.kind==='confirm_action'&&!replacement.revoked&&ownerGrantInTime(replacement.proposal)){
              authorization=replacement.proposalSha256;
            }else{
              if(scope.currentAdoption!==old.proposal.adoption||scope.controls.some(control=>
                control.state==='stopped'&&control.control==='investment'))throw new Error('owner_action_stopped');
              const minute=60000,expiresAt=new Date(Math.floor(Date.now()/minute)*minute+Math.min(profile.maxGrantDurationMs,60*minute)).toISOString();
              const proposal:ExactSupplementAction={kind:'confirm_action',adoption:old.proposal.adoption,
                performerRole:'implementer',request:action,expiresAt};
              const tree=await git(workspace,['rev-parse',H+'^{tree}']);
              const approve=async()=>{
                await check();
                const assertCurrent=()=>{admit();assertTaskObservationCurrentSync(definition,observed);};
                assertCurrent();
                if(!ownerGrantInTime(proposal))throw new Error('owner_authorization_expired');
                await applyWorkOwnerProposal(entry.store,profile,proposal,'shared-test-'+hash(canonical(proposal)),
                  join(entry.store,'shared-test-owner-confirmations'),assertCurrent);
              };
              throw new SharedTestConfirmationRequired(proposal,tree,state.issue,approve);
            }
          }
        }
        let observations:OwnerObservation[]=[];
        const refresh=async()=>{
          admit();
          const root=join(entry.store,'integration-authority',randomUUID());
          await mkdir(root,{recursive:true,mode:0o700});observations=[];
          for(const ref of authority.sourceRequests(authorization))observations.push(await readOwnerSource(profile,ref.proposalSha256,ref.commentId,join(root,ref.proposalSha256)));
          await check();
          admit();authority.checkAction(action,'implementer',authorization,observations);
        };
        // Work preparation first, then original queues in path order. Keep
        // their local write transactions open through the synchronous spawn.
        // Provider reads and waiting for Docker stay outside these transactions.
        return {refresh,start:effect=>withWorkStart(()=>{
          const dispatch=()=>q.withOwnerTask(item,action.scopeId,action.target,lockedAuthority=>{
            const latest=records.requests(source).findLast(row=>row.result?.status!=='cancelled_unstarted');
            admit();
            if(!this.accepting||this.retired.has(source)||latest?.id!==requestId||latest.stopped||
               latest.plan?.sha256!==fixed.sha256||provenHead(latest.result)!==input.H)
              throw new Error('project_work_integration_test_authority_required');
            assertTaskObservationCurrentSync(definition,observed);
            lockedAuthority.checkAction(action,'implementer',authorization,observations);
            effect();
          },!!members.length);
          if(members.length)lockMembers(0,dispatch);
          else dispatch();
        })};
      };
      return await run(project,authorize);
    }finally{for(const queue of queues.values())queue.close();}
  }
  async formalWorkTest(source:string,owner:string,requestId:string,H:string,sha256:string,seal?:(check:()=>void)=>void){
    const entry=this.entry(source),q=await QueueStore.open(entry.store);
    try{
      const records=q.issueImplementations(),root=records.state(source,owner),state=records.state(source,requestId),fixed=state.plan;
      if(!this.generated.has(source)||this.retired.has(source)||!entry.projectFiles||root.stopped||state.stopped||state.logicalOwner!==root.task||
         provenHead(state.result)!==H||state.result?.tests?.testPlanSha256!==sha256||
         state.result?.testCandidateBinding?.testPlanSha256!==sha256||state.result?.testCandidateBinding?.candidate?.H!==H||
         fixed?.actions?.test?.payloadSha256!==sha256)
        throw new Error('formal_project_work_test_source_unverified');
      const read=async(path:string)=>regular(path).catch(()=>{throw new Error('formal_project_work_test_plan_changed');});
      const bytes=await read(fixed.path);
      if(hash(bytes)!==fixed.sha256)throw new Error('formal_project_work_test_plan_changed');
      const {project}=JSON.parse(bytes.toString()) as {project:ProjectContract};
      const registered=records.original(source,requestId).workspaceRequest;
      if(!project.projectFiles||canonical(project.generatedDirectories)!==canonical(registered.generatedDirectories)||
         registered.dependencyHash!==undefined&&project.dependencyHash!==registered.dependencyHash||registered.testPlanSha256!==sha256||
         project.testPlanSha256!==sha256||hash(await read(registered.testPlan))!==sha256||
         hash(await read(project.testPlan))!==sha256)
        throw new Error('formal_project_work_test_plan_changed');
      if(seal){
        let original:(()=>void)|undefined;
        await readImplementationResult(state,(_image,capture)=>{original=historicalWorkOriginals(capture);});
        if(!original)throw new Error('formal_project_work_test_source_unverified');
        seal(original);
      }
      return {testPlan:project.testPlan,testPlanSha256:sha256,dependencyHash:project.dependencyHash,
        ...(project.generatedDirectories.length?{generatedDirectories:project.generatedDirectories}:{})};
    }finally{q.close();}
  }
  formalCriteriaCheckpoint(id:string){
    const entry=this.entry(id);
    const read=()=>{
      const db=new DatabaseSync(join(entry.store,'queue.sqlite'),{readOnly:true});
      try{return (db.prepare(`SELECT MAX(e.id) AS last FROM events e
        WHERE e.kind IN ('issue_implementation_registered','issue_implementation_dispatched','issue_implementation_terminal','issue_implementation_stopped')
        AND e.object IN (SELECT object FROM events WHERE kind='issue_implementation_registered' AND json_extract(data,'$.value.source')=?)`)
        .get(id) as Row).last;}
      finally{db.close();}
    };
    const before=read();
    return Object.assign(()=>{if(read()!==before)throw new Error('formal_original_project_work_changed');},{store:entry.store});
  }
  async formalCandidateLinks(source:string,requestIds:readonly string[],H:string){
    const entry=this.entry(source),q=await QueueStore.open(entry.store);
    try{
      const records=q.issueImplementations(),links=new Map<string,ReturnType<ReturnType<QueueStore['taskLinks']>['state']>[number]&{scope:unknown}>();
      for(const id of new Set(requestIds)){
        const result=records.state(source,id);
        if(provenHead(result.result)!==H||result.result.tests?.passed!==true)continue;
        const saved=q.taskLinks().state(result.task).filter(link=>link.H===H);
        if(saved.length){
          const scope=q.tasks().current(result.task).context.scope;
          for(const link of saved)links.set(link.link,{...link,scope});
        }
      }
      return [...links.values()];
    }finally{q.close();}
  }
  formalSupplementSource(target:SupplementTarget){
    const entry=this.entry(target.source);
    const original=QueueStore.ordinaryFormalTarget(entry.store,target.source,target.requestId);
    if(!original||canonical(original.target)!==canonical(target))throw new Error('project_supplement_original_target_changed');
    return {issue:original.issue,links:original.links};
  }
  async formalHandoffPredecessor(source:string,rootId:string,check:PublishedSupplementCheck){
    const {target,requestId,text,ended,liveOperation,recovery}=check,entry=this.entry(source),q=await QueueStore.open(entry.store);
    try{
      const records=q.issueImplementations(),root=records.state(source,rootId),request=records.original(source,requestId);
      const pending=records.state(source,requestId),continuation=request.continuation;
      const family=records.requests(source).filter(row=>row.result?.status!=='cancelled_unstarted');
      const parent=family.at(-2);
      if(!ended.published||!this.generated.has(source)||this.retired.has(source)||root.stopped||pending.stopped||pending.result||
         target.source!==source||target.requestId!==rootId||target.task!==root.task||target.operation!==root.operation||
         continuation?.logicalOwner!==root.task||canonical(continuation.originalTarget)!==canonical(target)||
         canonical(continuation.supplement)!==canonical({id:requestId,text})||!continuation.amendment||
         canonical(continuation.endedRepair)!==canonical(ended)||request.workspaceRequest.candidate.H!==ended.H||
         request.workspaceRequest.objects!==ended.published.workspace||family.at(-1)?.id!==requestId||
         !parent||parent.stopped||parent.logicalOwner!==root.task||parent.id!==continuation.predecessor.requestId||
         parent.operation!==continuation.predecessor.operation||!parent.result?.completeCapture||
         hash(canonical(parent.result))!==continuation.predecessor.resultSha256||
         provenHead(parent.result)!==predecessorHead(continuation.predecessor)||
         !repairPredecessorMatches(ended,predecessorHead(continuation.predecessor)))
        throw new Error('formal_original_project_work_changed');
      let allowed=liveOperation===undefined?['registered','prepared'].includes(pending.phase):
        pending.phase==='active_or_unknown'&&pending.operation===liveOperation;
      if(recovery?.kind==='first_input'&&pending.phase==='active_or_unknown'){
        const record=requireFirstSendProof(recovery.proof),original=records.firstSendCandidate(source,requestId);
        allowed='dispatchEvent' in original.origin&&record.dispatchEvent===original.origin.dispatchEvent&&
          pending.requestSha256===record.requestSha256&&original.operation===pending.operation&&
          original.plan.sha256===record.planSha256&&original.plan.operationRoot===record.operationRoot;
      }
      if(recovery?.kind==='validation'&&pending.phase==='validation_failed'&&!pending.validationCorrection){
        const record=requireValidationFailure(recovery.proof);
        allowed=pending.requestSha256===record.requestSha256&&pending.plan?.sha256===record.planSha256&&
          pending.plan?.operationRoot===record.operationRoot&&canonical(pending.validationFailure)===canonical(record);
      }
      if(!allowed)throw new Error('formal_original_project_work_changed');
      return parent.id as string;
    }finally{q.close();}
  }
  async issueExecutionFact(id:string,requestId:string,account:number,basis:IssueBasis,issueReviewSha256:string):Promise<IssueExecutionFact>{
    await this.catalog(id);
    const entry=this.entry(id),q=await QueueStore.open(entry.store);
    try{
      if(q.authority().configuration().profile.executorId!==account)throw new Error('project_issue_facts_engineering_owner_required');
      const records=q.issueImplementations(),root=records.state(id,requestId),original=records.original(id,requestId);
      if(!this.generated.has(id)||this.retired.has(id)||entry.workRequestId!==requestId||root.stopped||original.continuation||
         original.issue.number!==basis.number||original.issue.bodySha256!==basis.bodySha256||original.issueReviewSha256!==issueReviewSha256)
        throw new Error('project_issue_facts_original_changed');
      const selected=records.requests(id).findLast(row=>row.logicalOwner===root.task&&row.result?.status!=='cancelled_unstarted');
      if(!selected?.plan||selected.stopped||this.active.has(id+':'+selected.id)||
         !selected.result&&(!selected.validationFailure||selected.validationCorrection))throw new Error('project_issue_facts_evidence_required');
      const tests=selected.result?(await readImplementationResult(selected)).tests:(await observeValidationFailure(selected)).record.tests;
      const workspace=selected.plan.request.workspaceRequest,raw=await regular(workspace.testPlan);
      const image=JSON.parse(raw.toString()).executor?.image;
      if(tests?.kind!=='registered-project-tests-v1'||tests.executionHealthy!==true||typeof tests.passed!=='boolean'||
         !shaPattern.test(tests.H)||!shaPattern.test(tests.T)||tests.testPlanSha256!==workspace.testPlanSha256||
         hash(raw)!==workspace.testPlanSha256||typeof image!=='string'||!/^sha256:[0-9a-f]{64}$/.test(image)||
         !Number.isFinite(Date.parse(selected.lastRecordedAt)))throw new Error('project_issue_facts_evidence_required');
      const {goal,acceptance}=q.tasks().definition(selected.task);
      return {requestId:selected.id,date:selected.lastRecordedAt.slice(0,10),testedCommit:tests.H,tree:tests.T,
        testPlanSha256:tests.testPlanSha256,resultSha256:hash(canonical(tests)),requirementsSha256:hash(canonical({goal,acceptance})),image,passed:tests.passed};
    }finally{q.close();}
  }
  private async workspaceObservation(state:Row){
    const {workspaceRequest,editProfile,nativeExecution}=state.plan.request;
    const diff=await git(state.plan.workspace,['diff','--no-ext-diff','--no-textconv',state.H0,'--',...workspaceRequest.allowedPaths]);
    const added=workspaceRequest.projectFiles?await retainedProjectAdditions(state.plan.workspace,state.plan.operationRoot,state.H0,
      {protectedPaths:workspaceRequest.protectedPaths},editProfile,!!nativeExecution).catch(()=>null):null;
    return {diff:[diff,added?.diff].filter(Boolean).join('\n'),...(added?{retainedAdditions:added.additions}:{}),
      ...(workspaceRequest.projectFiles&&(!added||added.incomplete)?{evidenceGap:'retained_additions_unverified'}:{}),observationOnly:true};
  }
  async report(id:string,requestId:string){const entry=this.entry(id),q=await QueueStore.open(entry.store);try{
    const state=q.issueImplementations().state(id,requestId);
    if(state.result){
      let testedImage:string|undefined;
      const report=await readImplementationResult(state,image=>{testedImage=image;}),request=state.plan?.request as ImplementationRequest|undefined;
      if(report.failureKind===endedNativeTimeout){
        const observation=await this.workspaceObservation(state).catch(()=>({evidenceGap:'retained_workspace_unverified'}));
        return {...report,...observation};
      }
      const H=provenHead(report);
      if(!request||!H||report.tests?.passed!==true)return report;
      const {goal,acceptance}=q.tasks().definition(state.task),continuation=request.continuation,amendment=continuation?.amendment;
      const requirements={goal,acceptance,requirementSha256:amendment?.inputSha256??request.issue.bodySha256};
      const environmentChanged=!!amendment&&testedImage!==(await this.predecessorVerification(q,continuation!)).imageId;
      const formalCriteria=environmentChanged?undefined:implementationFormalCriteria(request,{goal,acceptance},report);
      const shared=amendment?.shared;
      return {...report,...(amendment?{effectiveRequirements:requirements}:{}),...(formalCriteria?{formalCriteria}:{}),
        ...(environmentChanged?{validationEnvironmentProblem:'project_supplement_test_environment_changed'}:{}),
        ...(shared?{sharedRequirement:{receiptId:shared.group.id,sha256:shared.inputSha256,requirement:shared.requirement,
          acceptance:shared.acceptance,originalResponsibility:request.continuation!.originalTarget}}:{})};
    }
    const projectFiles=state.plan?.request.workspaceRequest.projectFiles===true;
    let refusal=null;
    if(state.plan&&['native_model_cyber_policy_refused','native_model_refused'].includes(state.reason)){
      const fixed=state.plan,correction=state.validationCorrection,first=state.firstInputContinuation;
      const recovery=state.supplementRecovery&&supplementTransport(state.supplementRecovery.ref,state.supplementRecovery.setupDigests??[]);
      const native=recovery?.nativeDirectory??correction?.nativeDirectory??first?.nativeDirectory??join(fixed.operationRoot,'implementer');
      try{
        if(state.reason==='native_model_cyber_policy_refused'){
          if(recovery){
            const planBytes=await regular(fixed.path),manifest=JSON.parse((await regular(join(fixed.operationRoot,'input-manifest.json'))).toString());
            if(state.supplementRecovery.ref.nativeDirectory!==join(fixed.operationRoot,'supplement-recovery','native')||hash(planBytes)!==fixed.sha256||
               manifest.planSha256!==fixed.sha256||hash(canonical(state.supplementRecovery.proof))!==recovery.proofSha256)
              throw new Error('implementation_supplement_recovery_binding_changed');
            await verifyImplementationModel(fixed.request,JSON.parse(planBytes.toString()),manifest,native,false,recovery);
          }
          refusal=await readCodexCyberRefusal(native,{operation:fixed.operationRoot,H:state.H0});
        }else{
          const [planBytes,manifestBytes]=await Promise.all([regular(fixed.path),regular(join(fixed.operationRoot,'input-manifest.json'))]);
          const plan=JSON.parse(planBytes.toString()),manifest=JSON.parse(manifestBytes.toString());
          if(hash(planBytes)!==fixed.sha256||manifest.planSha256!==fixed.sha256||plan.candidate.H!==state.H0||plan.workspace!==fixed.workspace)
            throw new Error('implementation_native_input_changed');
          refusal=await readExternalImplementationRefusal(fixed.request,plan,manifest,native,correction?.inputSha256);
        }
      }catch{/* An unverified original remains an observation. */}
    }
    try{
      const proof=projectFiles||!state.validationFailure?await observeValidationFailure(state,projectFiles):null;
      const record=proof?.record??await readRecordedValidationFailure(state);
      return {id:state.id,task:state.task,issue:state.issue,operation:state.operation,status:'validation_failed',completeCapture:true,H0:state.H0,H1:null,report:record.report,tests:record.tests,changed:record.changed,validationFailed:true,...proof?.readback,...(state.validationCorrection?{correctionState:refusal?'model_refused':'sent_or_unknown'}:{}),...(refusal?{refusal}:{})};
    }catch{/* Incomplete originals remain an observation. */}
    if(!state.plan)throw new Error('implementation_original_report_not_available');
    return {id:state.id,task:state.task,issue:state.issue,operation:state.operation,status:refusal?'model_refused':'partial_or_unknown',completeCapture:false,H0:state.H0,H1:null,report:null,reason:state.reason,...(refusal?{refusal}:{}),...await this.workspaceObservation(state),originalExecutionRetained:true};
  }finally{q.close();}}
  async failureLog(id:string,requestId:string,selection:ValidationLogSelection){const entry=this.entry(id),q=await QueueStore.open(entry.store);try{
    const state=q.issueImplementations().state(id,requestId);
    if(state.result||state.plan?.request.workspaceRequest.projectFiles!==true)throw new Error('report_not_found');
    const {log}=await observeValidationFailure(state,true,selection);
    if(!log)throw new Error('report_not_found');
    return log;
  }finally{q.close();}}
  async ownerFeedbackTarget(store:string,target:ImplementationOwnerTarget){
    if(!implementationOwnerTarget(target))throw new Error('owner_feedback_target_invalid');await this.catalog(target.source);await this.verify();const entry=this.entry(target.source);if(entry.store!==store)throw new Error('owner_feedback_target_queue_mismatch');
    const q=await QueueStore.open(store);try{const s=q.implementationOwnerSnapshot(target);if(s.state.task!==target.task||s.state.operation!==target.operation||s.state.requestSha256!==target.requestSha256||s.definition.repository.toLowerCase()!==entry.repository.toLowerCase()||canonical(s.definition.context.scope)!==canonical(entry.context.scope))throw new Error('owner_feedback_original_target_changed');return {target,logicalOwner:s.state.logicalOwner};}finally{q.close();}
  }
  async ownerFeedbackProof(store:string,target:ImplementationOwnerTarget):Promise<ImplementationOwnerProof>{
    await this.ownerFeedbackTarget(store,target);const q=await QueueStore.open(store);try{
      const snapshot=q.implementationOwnerSnapshot(target);
      await this.readAdoptedIssue(target.source,snapshot.request.issue,'owner_feedback_adopted_requirement_changed');
      const proof=await readImplementationOwnerProof(snapshot);q.tasks().observe(proof.definition,proof.observation);return proof;
    }finally{q.close();}
  }
  private async checkSupplementPredecessor(entry:ReadEntry,request:ImplementationRequest,current=true,progress?:PublishedHandoffProgress){
    const continuation=request.continuation!;
    const target=continuation.originalTarget,source=entry.id,q=await QueueStore.open(entry.store);try{
      const records=q.issueImplementations(),fixed=records.original(source,request.id),root=records.state(source,target.requestId),rootRequest=records.original(source,target.requestId),parent=records.state(source,continuation.predecessor.requestId),parentRequest=records.original(source,parent.id);
      const ended=continuation.endedRepair,published=ended?.published;
      if(target.source!==source||canonical(fixed)!==canonical(request)||rootRequest.continuation||root.task!==continuation.logicalOwner||root.task!==target.task||root.operation!==target.operation||request.id!==continuation.supplement.id||request.issue.number!==root.issue||request.workspaceRequest.candidate.H!==supplementBase(continuation)||request.workspaceRequest.objects!==(published?.workspace??parent.plan?.workspace)||parent.operation!==continuation.predecessor.operation||!provenHead(parent.result)||!parent.result.completeCapture||parent.result.H1!==continuation.predecessor.H1||parent.result.coveringCandidate!==continuation.predecessor.coveringCandidate||hash(canonical(parent.result))!==continuation.predecessor.resultSha256||parent.id!==root.id&&(parentRequest.continuation?.logicalOwner!==root.task||canonical(parentRequest.continuation.originalTarget)!==canonical(target)))throw new Error('project_supplement_predecessor_changed');
      if(ended&&!repairPredecessorMatches(ended,predecessorHead(continuation.predecessor)))throw new Error('formal_repair_supplement_current_base_required');
      let parentImage:string|undefined;
      await readSupplementResult(parent,image=>{parentImage=image;});
      if(current){
        if(ended){
          const family=records.requests(source).filter(row=>row.logicalOwner===root.task&&row.id!==request.id&&row.result?.status!=='cancelled_unstarted');
          const latest=family.findLast(row=>row.result?.status!=='no_change'||provenHead(row.result));
          if(root.stopped||parent.stopped||latest?.id!==parent.id)throw new Error('project_supplement_predecessor_changed');
          await this.checkEndedRepair(target,request.id,continuation.supplement.text,supplementBase(continuation),ended,undefined,true,progress);
          if(!('executionKind' in entry)||!continuation.amendment)throw new Error('project_supplement_review_binding_changed');
          await this.checkSupplementApproval(entry as Entry,q,continuation,await supplementVerification(parentRequest.workspaceRequest,published,parentImage));
        }
        for(const resource of parent.plan.resourceRequests as string[])if(!q.resources().settledOutcome(resource))throw new Error('implementation_original_resources_unresolved');
        const nativeParent=!!parent.plan.request.nativeExecution;
        if(await exists(join(parent.plan.workspace,'.git','tongxu-writer.json'))||await git(parent.plan.workspace,['rev-parse','HEAD'])!==predecessorHead(continuation.predecessor)||treeHash(await tree(parent.plan.workspace,true,nativeParent))!==parent.result.treeSha256||await git(parent.plan.workspace,['status','--porcelain','--untracked-files=all',...(nativeParent?[]:['--ignored'])]))throw new Error('project_supplement_committed_result_changed');
      }
    }finally{q.close();}
  }
  private async predecessorVerification(q:QueueStore,continuation:Continuation){
    const {originalTarget:{source},predecessor,endedRepair}=continuation,records=q.issueImplementations();
    const parent=records.state(source,predecessor.requestId);
    if(parent.operation!==predecessor.operation||hash(canonical(parent.result))!==predecessor.resultSha256)
      throw new Error('project_supplement_predecessor_changed');
    let imageId:string|undefined;
    await readSupplementResult(parent,image=>{imageId=image;});
    const verification=await supplementVerification(records.original(source,parent.id).workspaceRequest,endedRepair?.published,imageId);
    if(!verification.imageId)throw new Error('project_supplement_test_environment_changed');
    return verification;
  }
  private async checkSupplementApproval(entry:ReadEntry&{executionKind:string},q:QueueStore,continuation:Continuation,observed?:SupplementVerification){
    const {originalTarget,supplement,endedRepair,amendment}=continuation;
    const verification=observed??await this.predecessorVerification(q,continuation);
    const review=await this.reviewAmendment(entry,originalTarget,supplementBase(continuation),supplement.id,supplement.text,endedRepair,verification);
    if(canonical(review)!==canonical(amendment))throw new Error('project_supplement_review_binding_changed');
    return verification;
  }
  private async checkEndedRepair(target:SupplementTarget,id:string,text:string,H:string,ended:EndedRepairSupplement,onPublished?:(location:PublishedHandoffLocation)=>void,registered=false,progress?:PublishedHandoffProgress){
    if(ended.H!==H)throw new Error('formal_repair_supplement_current_base_required');
    const original=await this.endedRepair?.(target,id.slice('supplement-'.length),text,ended.operation,onPublished,
      registered&&ended.published?{target,requestId:id,text,ended,...progress}:undefined);
    if(!original||canonical(original)!==canonical(ended))throw new Error('formal_repair_supplement_writer_unresolved');
  }
  private checkImplementation(q:QueueStore,id:string,requestId:string,observations:OwnerObservation[],effect?:()=>void,sharedWriteTransaction=false){
    const records=q.issueImplementations();
    if(sharedWriteTransaction){
      if(!effect)throw new Error('implementation_dispatch_effect_required');
      return records.checkInWriteTransaction(id,requestId,observations,effect);
    }
    return records.check(id,requestId,observations,effect);
  }
  private async openPublishedHandoff(ordinary:QueueStore,request:ImplementationRequest,progress:PublishedHandoffProgress={}){
    const continuation=request.continuation,ended=continuation?.endedRepair;
    if(!continuation||!ended?.published)return;
    const {originalTarget,supplement}=continuation;
    let location:PublishedHandoffLocation|undefined;
    await this.checkEndedRepair(originalTarget,supplement.id,supplement.text,supplementBase(continuation),ended,found=>{location=found;},true,progress);
    if(!location)throw new Error('formal_repair_supplement_writer_unresolved');
    const {entry,store}=location;
    let sameQueue=store===ordinary.directory;
    if(!sameQueue){
      const [formalDirectory,ordinaryDirectory]=await Promise.all([stat(store,{bigint:true}),stat(ordinary.directory,{bigint:true})]);
      sameQueue=formalDirectory.dev===ordinaryDirectory.dev&&formalDirectory.ino===ordinaryDirectory.ino;
    }
    const formal=sameQueue?ordinary:await QueueStore.open(store);
    const fence=<T>(effect:()=>T)=>formal.formalReviews().publishedHandoffEffect(entry,originalTarget,ended,effect);
    return {
      dispatch:<T>(record:()=>void,send:(sharedWriteTransaction:boolean)=>T):T=>{
        if(formal===ordinary){
          // Commit the durable ordinary intent before the native write. Recheck
          // inside a fresh transaction so the shared queue never nests writes.
          fence(()=>{});
          record();
          return fence(()=>send(true));
        }
        // Cross-database order: formal before ordinary, for intent and send.
        // The ordinary intent commits before its final write transaction.
        return fence(()=>{record();return send(false);});
      },
      close:()=>{if(formal!==ordinary)formal.close();}
    };
  }
  private async boundSupplement(target:SupplementTarget,id:string,text:string,entry:ReadEntry=this.entry(target.source)){
    const q=await QueueStore.open(entry.store);let request:ImplementationRequest;
    try{
      request=q.issueImplementations().original(target.source,id);const continuation=request.continuation;
      if(!continuation||continuation.logicalOwner!==target.task||canonical(continuation.originalTarget)!==canonical(target)||canonical(continuation.supplement)!==canonical({id,text}))throw new Error('project_supplement_compiled_target_changed');
    }finally{q.close();}
    // Identity and original capture must also hold for history/cancellation;
    // a later workspace edit blocks sending, but must not block unsent cancel.
    await this.checkSupplementPredecessor(entry,request,false);return request;
  }
  async cancelSupplement(target:SupplementTarget,id:string,text:string){
    const q=await QueueStore.open(this.entry(target.source).store);
    try{if(!q.issueImplementations().requests(target.source).some(r=>r.id===id))return;}finally{q.close();}
    await this.boundSupplement(target,id,text);return this.cancel(target.source,id);
  }
  async supplementTargets(source:string){
    const targets:Array<SupplementTarget&{title:string}>=[];
    if(this.retired.has(source))return targets;
    await this.catalog(source);
    const entry=this.entry(source),q=await QueueStore.open(entry.store);
    try{
      const records=q.issueImplementations();
      for(const state of records.requests(source)){
        const request=records.original(source,state.id);
        if(!request.continuation&&state.operation)targets.push({source,requestId:state.id,task:state.task,operation:state.operation,
          title:'Issue #'+state.issue+' · '+q.tasks().definition(state.task).title});
      }
      return targets;
    }finally{q.close();}
  }
  async registeredSupplementTarget(target:SupplementTarget){
    if(this.retired.has(target.source)||!this.entries.some(entry=>entry.id===target.source))return false;
    await this.catalog(target.source);
    return this.matchesOriginalTarget(target);
  }
  async matchesOriginalTarget(target:SupplementTarget){
    const entry=this.entries.find(e=>e.id===target.source);
    if(!entry)return false;
    const q=await QueueStore.open(entry.store);
    try{
      const records=q.issueImplementations(),state=records.findState(entry.id,target.requestId);
      return !!state?.operation&&state.task===target.task&&state.operation===target.operation&&
        !records.original(entry.id,target.requestId).continuation;
    }finally{q.close();}
  }
  async supplementMemberMaterial(target:SupplementTarget){
    const entry=this.entry(target.source),q=await QueueStore.open(entry.store);
    try{
      const records=q.issueImplementations(),root=records.state(target.source,target.requestId),original=records.original(target.source,target.requestId);
      if(!this.generated.has(target.source)||!entry.projectFiles||this.retired.has(entry.id)||root.task!==target.task||
         root.operation!==target.operation||original.continuation)
        throw new Error('project_supplement_original_target_changed');
      const issue=await this.readAdoptedIssue(entry.id,original.issue);
      const latest=records.requests(entry.id).findLast(s=>s.logicalOwner===root.task&&!!provenHead(s.result)&&s.result?.completeCapture);
      return {issue:{number:root.issue,body:issue.body,bodySha256:original.issue.bodySha256,url:issue.url},head:provenHead(latest?.result)??null};
    }finally{q.close();}
  }
  async supplementMemberVerification(target:SupplementTarget){
    const entry=this.entry(target.source),q=await QueueStore.open(entry.store);
    try{
      const records=q.issueImplementations(),root=records.state(entry.id,target.requestId),original=records.original(entry.id,target.requestId);
      if(!this.generated.has(entry.id)||this.retired.has(entry.id)||!entry.projectFiles||root.stopped||
         root.task!==target.task||root.operation!==target.operation||original.continuation)
        throw new Error('project_shared_supplement_binding_changed');
      const latest=records.requests(entry.id).findLast(state=>state.logicalOwner===root.task&&state.result?.completeCapture&&
        state.result.tests?.passed===true&&provenHead(state.result));
      let imageId:string|undefined;
      if(latest)await readImplementationResult(latest,image=>{imageId=image;});
      return supplementVerification(latest?records.original(entry.id,latest.id).workspaceRequest:original.workspaceRequest,undefined,imageId);
    }finally{q.close();}
  }
  async sharedSupplementCandidate(target:SupplementTarget,receivedId:string,text:string,decisionSha256:string,
    formal?:{H:string;workspace:string;sharedDecisionSha256:string;image:string}){
    const source=await this.supplementSource(target),H=provenHead(source.latest.result);
    if(!this.generated.has(target.source)||!source.ready||!H||!source.entry.projectFiles||!source.entry.workRequestId)
      throw new Error('project_shared_supplement_member_pending');
    if(formal){
      if(formal.sharedDecisionSha256!==decisionSha256)throw new Error('project_shared_supplement_binding_changed');
    }else{
      const state=await this.readSupplementFrom(target,'supplement-'+receivedId,text,receivedId,undefined,source);
      if(!state.successful||state.coveringCandidate!==H||state.sharedDecisionSha256!==decisionSha256||
         !source.latest.result.tests?.tools?.some((tool:Row)=>tool.id==='supplement-'+state.requirementSha256.slice(0,20)&&tool.exitCode===0))
        throw new Error('project_shared_supplement_member_pending');
    }
    const {ordinaryConfig}=await ordinaryTestPlan(source.request.workspaceRequest);
    return {source:target.source,root:target.requestId,originalHead:source.entry.H0,requestId:source.latest.id,authorityHead:H,
      store:source.entry.store,planSha256:source.latest.plan.sha256,
      H:formal?.H??H,workspace:formal?.workspace??source.latest.plan.workspace,testPlanSha256:source.request.workspaceRequest.testPlanSha256,
      executor:ordinaryConfig.executor,dependencyDirectory:ordinaryConfig.dependencyDirectory as string|undefined,
      verification:await supplementVerification(source.request.workspaceRequest,undefined,formal?.image??source.imageId)};
  }
  async retainedSharedSupplement(target:SupplementTarget,compiled:string,text:string,decisionSha256:string){
    await this.catalog(target.source);
    const entry=this.entry(target.source),q=await QueueStore.open(entry.store);
    try{
      const read=()=>q.issueImplementations().findState(target.source,compiled),state=read();
      if(!state)throw new Error('project_shared_supplement_member_already_bound');
      const request=await this.boundSupplement(target,compiled,text,entry),continuation=request.continuation!,amendment=continuation.amendment;
      if(!amendment||amendment.shared?.inputSha256!==decisionSha256||state.stopped||this.active.has(target.source+':'+compiled))
        throw new Error('project_shared_supplement_member_pending');
      const verification=await this.predecessorVerification(q,continuation),head=supplementBase(continuation);
      let coveringCandidate:string|null=null;
      const registered=['registered','prepared'].includes(state.phase);
      if(state.phase==='validation_failed'&&state.validationFailure){
        const proof=await observeValidationFailure(state);
        await checkValidationWorkspace(proof,true);
      }else if(!registered){
        if(state.phase!=='returned'||!state.result?.completeCapture||!state.plan?.workspace||
          await exists(join(state.plan.workspace,'.git','tongxu-writer.json'))||
          !state.plan.resourceRequests.every((resource:string)=>!!q.resources().settledOutcome(resource)))
          throw new Error('project_shared_supplement_member_pending');
        let image:string|undefined;
        const report=await readImplementationResult(state,observed=>{image=observed;});
        if(image!==verification.imageId)throw new Error('project_shared_supplement_test_environment_changed');
        coveringCandidate=report.tests?.passed&&report.tests.tools.some((tool:Row)=>tool.id===supplementTestId(amendment)&&tool.exitCode===0)?provenHead(report):null;
      }
      if(canonical(read())!==canonical(state))throw new Error('project_shared_supplement_member_pending');
      const {inputSha256:requirementSha256,reviewRun}=amendment;
      return {head,verification,retained:{kind:'ordinary' as const,operation:state.operation,
        state:registered?'registered' as const:'ended' as const,requestSha256:state.requestSha256,requirementSha256,reviewRun,decisionSha256,coveringCandidate}};
    }finally{q.close();}
  }
  async supplementPlanningInput(target:SupplementTarget,receivedId:string,text:string,ended?:EndedRepairSupplement):Promise<SupplementPlanningSource>{
    const source=await this.supplementSource(target,true);
    if(!source.ready||!source.entry.projectFiles||!source.entry.workRequestId||!this.generated.has(source.entry.id))
      throw new Error(source.reason??'project_supplement_review_required');
    const issue=await this.readAdoptedIssue(source.entry.id,source.rootRequest.issue);
    const workflowPrompt=source.request.workflowPrompt;
    if(!workflowPrompt&&!source.request.nativeExecution)throw new Error('coding_workflow_source_unavailable');
    const originalH=provenHead(source.latest.result)!,published=ended?.published;
    if(ended&&!repairPredecessorMatches(ended,originalH))throw new Error('formal_repair_supplement_current_base_required');
    const H=ended?.H??originalH,requestId='supplement-'+receivedId;
    if(ended)await this.checkEndedRepair(target,requestId,text,H,ended);
    const body=issue.body+(published?'\n\n## Requirements retained on the formally reviewed candidate\n'+formalRequirements(ended!):'');
    const criteria=source.criteria;
    const registeredInitialHead=source.root.H0;
    if(!criteria||!/^[a-f0-9]{40}$/.test(registeredInitialHead)||
       source.rootRequest.workspaceRequest.candidate.H!==registeredInitialHead)
      throw new Error('project_supplement_review_binding_changed');
    const {ordinaryTools}=await ordinaryTestPlan(source.request.workspaceRequest);
    const replaced=new Set(published?.ordinaryReplacements?.map(change=>change.ref));
    const definitions=ordinaryTools.flatMap(tool=>{
      const prior=criteria.tools.get(tool.id);
      const ref=validationRef(tool);
      return prior&&!replaced.has(ref)?[{ref,...prior}]:[];
    });
    return {registeredInitialHead,previousValidations:{goal:criteria.goal,acceptance:criteria.acceptance,definitions},
      input:supplementReviewInput(source.entry.repository,target,H,requestId,text,ended),
      source:{path:published?.workspace??source.latest.plan.workspace,H,repository:source.entry.repository},...(workflowPrompt?{workflowPrompt}:{}),
      verification:await supplementVerification(source.request.workspaceRequest,published,source.imageId),
      issue:{number:issue.number,body,bodySha256:hash(body),url:issue.url}};
  }
  private async reviewAmendment(entry:ReadEntry&{executionKind:string},target:SupplementTarget,H1:string,requestId:string,text:string,ended?:EndedRepairSupplement,verification?:SupplementVerification){
    const review=await this.supplementReview?.(supplementReviewInput(entry.repository,target,H1,requestId,text,ended),entry.executionKind,verification);
    if(ended?.adoptedRequirementSha256&&(!review||hash(canonical(review))!==ended.adoptedRequirementSha256))
      throw new Error('project_supplement_review_binding_changed');
    return review??null;
  }
  private async supplementSource(target:SupplementTarget,includeCriteria=false){
    await this.catalog(target.source);
    // The GET already confirmed the account and repository. Recheck that
    // selection locally while reading receipts. Execution has no such scope.
    const selection=displayedResults.getStore()?.selection;
    if(selection)selection();else await this.verify();
    const entry=this.entry(target.source),q=await QueueStore.open(entry.store);
    try{const records=q.issueImplementations(),root=records.state(entry.id,target.requestId),rootRequest=records.original(entry.id,target.requestId);if(root.task!==target.task||root.operation!==target.operation||rootRequest.continuation)throw new Error('project_supplement_original_target_changed');
      const family=records.requests(entry.id).filter(s=>(s.id===root.id||records.original(entry.id,s.id).continuation?.logicalOwner===root.task)&&s.result?.status!=='cancelled_unstarted'),last=family.at(-1)??root,latest=last.result?.status==='no_change'&&!provenHead(last.result)?family.findLast(s=>provenHead(s.result))??last:last,request=records.original(entry.id,latest.id);
      if(this.retired.has(entry.id)||root.stopped||latest.stopped||!provenHead(latest.result)||!latest.result?.completeCapture)return {entry,root,rootRequest,latest,request,ready:false,reason:latest.reason??(root.stopped||latest.stopped||this.retired.has(entry.id)?'implementation_stopped':latest.result?'project_supplement_requires_successful_commit':'project_supplement_original_pending_or_unknown')};
      let imageId:string|undefined;
      const report=await readSupplementResult(latest,image=>{imageId=image;});
      const predecessor=request.continuation?.amendment?await this.predecessorVerification(q,request.continuation):undefined;
      if(predecessor&&imageId!==predecessor.imageId)
        return {entry,root,rootRequest,latest,request,ready:false,reason:'project_supplement_test_environment_changed'};
      for(const resource of latest.plan.resourceRequests as string[])if(!q.resources().settledOutcome(resource))return {entry,root,rootRequest,latest,request,ready:false,reason:'implementation_original_resources_unresolved'};
      const workspace=latest.plan.workspace,nativeLatest=!!latest.plan.request.nativeExecution;
      if(await exists(join(workspace,'.git','tongxu-writer.json'))||await git(workspace,['rev-parse','HEAD'])!==provenHead(latest.result)||treeHash(await tree(workspace,true,nativeLatest))!==latest.result.treeSha256||await git(workspace,['status','--porcelain','--untracked-files=all',...(nativeLatest?[]:['--ignored'])]))throw new Error('project_supplement_committed_result_changed');
      let criteria;
      if(includeCriteria){
        const base=q.tasks().definition(root.task),current=q.tasks().definition(request.task);
        const tools=new Map([['work-acceptance',{requirement:base.goal,acceptance:base.acceptance}]]);
        for(const row of family){
          const amendment=records.original(entry.id,row.id).continuation?.amendment;
          if(amendment)tools.set(supplementTestId(amendment),{requirement:amendment.requirement,acceptance:amendment.acceptance});
        }
        criteria={goal:current.goal,acceptance:current.acceptance,tools};
      }
      return {entry,root,rootRequest,latest,request,ready:true,reason:null,criteria,imageId,report,predecessor};
    }finally{q.close();}
  }
  async ordinarySupplementContainsRepair(target:SupplementTarget,H:string,repairedH:string){
    if(!/^[a-f0-9]{40}$/.test(repairedH))return false;
    const source=await this.supplementSource(target);
    if(!source.ready||provenHead(source.latest.result)!==H)return false;
    return await git(source.latest.plan.workspace,['merge-base',repairedH,H]).catch(()=>null)===repairedH;
  }
  async readSupplement(target:SupplementTarget,compiled:string|null,text:string,receivedId?:string,ended?:EndedRepairSupplement):Promise<Row>{
    return this.readSupplementFrom(target,compiled,text,receivedId,ended);
  }
  private async readSupplementFrom(target:SupplementTarget,compiled:string|null,text:string,receivedId?:string,
    ended?:EndedRepairSupplement,checked?:Awaited<ReturnType<IssueImplementationControls['supplementSource']>>):Promise<Row>{
    if(!compiled){
      const original=await this.supplementSource(target);
      const H=provenHead(original.latest.result);
      if(ended&&original.ready&&!repairPredecessorMatches(ended,H))
        return {ready:false,H1:H,reason:'formal_repair_supplement_current_base_required'};
      const input=original.ready&&H&&original.entry.projectFiles&&receivedId&&original.entry.workRequestId
        ?supplementReviewInput(original.entry.repository,target,ended?.H??H,'supplement-'+receivedId,text,ended):null;
      const verification=input?await supplementVerification(original.request.workspaceRequest,ended?.published,original.imageId):undefined;
      const planning=input?await this.supplementReviewStatus?.(input,verification):null;
      const review=input&&(!planning||planning.state==='returned'&&!planning.environmentChanged)?
        await this.supplementReview?.(input,original.entry.executionKind,verification):null;
      if(ended?.adoptedRequirementSha256&&(!review||hash(canonical(review))!==ended.adoptedRequirementSha256))
        return {ready:false,H1:H,reason:'project_supplement_review_binding_changed'};
      const reviewRequired=original.ready&&original.entry.projectFiles&&!review;
      if(review&&(ended?.published||review.validation.replaces?.length)){
        try{
          let inherited:FormalTestRef[]=[];
          if(review.validation.replaces?.length){
            const q=await QueueStore.open(original.entry.store);
            try{inherited=inheritedFormalPlans(q.issueImplementations(),original.entry.id,original.request);}finally{q.close();}
          }
          await supplementTestPlan(original.request.workspaceRequest,review,ended?.published,inherited);
        }catch(error){return {ready:false,H1:ended?.H??H,planning,reason:(error as Error).message};}
      }
      return {ready:original.ready&&!reviewRequired&&(!ended||!!review),...(reviewRequired&&original.entry.workRequestId&&(!planning||planning.state==='ready_to_retry'||planning.canRevise)?{canRequestReview:true}:{}),
        ...(planning?{planning}:{}),reason:planning?.environmentChanged?'project_supplement_test_environment_changed':reviewRequired?'project_supplement_review_required':original.reason,issue:original.root.issue,originalOperation:original.root.operation,predecessorOperation:original.latest.operation,H1:ended?.H??H??null,
        ...(original.entry.projectFiles?{delivered:false,adopted:false,coveringCandidate:null}:{})};
    }
    const {entry,historical}=await this.readEntry(target.source,target.requestId);
    const q=await QueueStore.open(entry.store);
    try{
      const registered=q.issueImplementations().findState(target.source,compiled);
      if(!registered&&!historical&&'projectFiles' in entry&&entry.projectFiles){
        const pending=await this.readSupplement(target,null,text,compiled.slice('supplement-'.length),ended);
        return {...pending,ready:false,resumable:pending.ready,unregistered:true,reason:pending.reason};
      }
      const request=await this.boundSupplement(target,compiled,text,entry);
      let source=historical?undefined:checked,problem:string|undefined;
      if(!historical&&!source)try{source=await this.supplementSource(target);}
      catch(error){problem=error instanceof Error?error.message:'project_supplement_original_pending_or_unknown';}
      const state=q.issueImplementations().state(target.source,compiled);
      if(historical){
        const definition=q.tasks().definition(state.task);
        if(definition.repository.toLowerCase()!==entry.repository.toLowerCase()||definition.target!==entry.target||request.workspaceRequest.candidate.target!==entry.target)throw new Error('implementation_history_project_mismatch');
        if(!['completed','no_change'].includes(state.result?.status)||!state.result.completeCapture)throw new Error('implementation_history_incomplete');
      }
      // Reuse only the exact returned request. A newer family member can
      // legitimately be different from the receipt being displayed.
      const same=source?.ready&&source.report&&state.phase==='returned'&&source.entry.store===entry.store&&
        canonical(source.latest)===canonical(state)?source:undefined;
      let testedImage=same?.imageId;
      const report=same?.report??(state.result?.completeCapture?await readSupplementResult(state,image=>{testedImage=image;}):null);
      const continuation=request.continuation!,amendment=continuation.amendment;
      const predecessor=()=>same?.predecessor??this.predecessorVerification(q,continuation);
      const planning=amendment&&!historical?await this.supplementReviewStatus?.(supplementReviewInput(entry.repository,
        target,supplementBase(continuation),compiled,text,continuation.endedRepair)):null;
      let recipient:null|{role:string;work:string;sessionId:string}=null,acceptedRequirement=false;
      if(amendment&&report?.supplementRecovery){
        const accepted=await readAcceptedNativeImplementation(state);
        if(!accepted||accepted.sessionId!==report.sessionId)throw new Error('project_supplement_original_delivery_changed');
        recipient={role:'implementer',work:target.source,sessionId:accepted.sessionId};
        acceptedRequirement=['implemented','no_change'].includes(report.report?.decision);
      }else if(amendment&&(report||state.phase==='active_or_unknown'||state.validationFailure))try{
        const failure=!report&&state.validationFailure?await readRecordedValidationFailure(state):null;
        const native=failure?.nativeDirectory??await validationResultCapture(report?state:
          {...state,result:state.firstInputContinuation?{firstInputContinuation:state.firstInputContinuation}:null});
        const plan=JSON.parse((await regular(state.plan.path)).toString()),manifest=JSON.parse((await regular(join(state.plan.operationRoot,'input-manifest.json'))).toString());
        const capture=await readImplementationCapture(request,plan,manifest,native,state.plan.operationRoot);
        const acp=await readExternalImplementation(request,plan,manifest,native);
        const sent=acp?[]:(await regular(join(native,'stdin.ndjson'),16*1024*1024)).toString().trim().split('\n').map(line=>JSON.parse(line)).filter(message=>message.method==='turn/start');
        const input=acp?JSON.parse(acp.input):sent.length===1?JSON.parse(sent[0].params.input[0].text):null;
        const {workflowPrompt:_,...expected}=request;
        if(!input||capture.binding.run!==state.plan.operationRoot)throw new Error('project_supplement_original_delivery_changed');
        if(request.nativeExecution){
          await verifyImplementationModel(request,plan,manifest,native);
          if(canonical(input.taskAndEvidence.continuationEvidence)!==canonical(continuation))throw new Error('project_supplement_original_delivery_changed');
        }else if(canonical(input.request)!==canonical(report?.validationCorrection?request:expected))throw new Error('project_supplement_original_delivery_changed');
        recipient={role:'implementer',work:target.source,sessionId:capture.binding.sessionId};
        const decision=JSON.parse(capture.turns.at(-1)?.final?.text??'null')?.decision;
        acceptedRequirement=decision==='implemented'||decision==='no_change';
      }catch(error){if(report)throw error;}
      if(amendment&&!recipient&&!historical){
        const accepted=await readAcceptedNativeImplementation(state).catch(()=>null);
        if(accepted)recipient={role:'implementer',work:target.source,sessionId:accepted.sessionId};
      }
      const testedSupplement=amendment&&report?.tests?.passed===true&&report.tests.tools?.some((tool:Row)=>tool.id===supplementTestId(amendment)&&tool.exitCode===0);
      const environmentChanged=!!testedSupplement&&!historical&&testedImage!==(await predecessor()).imageId;
      const coveringCandidate=testedSupplement&&!environmentChanged?provenHead(report):null;
      const recoveryAvailable=!historical&&this.canRecoverSupplement(state)&&!this.active.has(target.source+':'+compiled);
      const resumable=!!amendment&&!historical&&!state.stopped&&!this.active.has(target.source+':'+compiled)&&
        (['registered','prepared'].includes(state.phase)||recoveryAvailable);
      const successful=!historical&&(amendment?!!coveringCandidate:['completed','no_change'].includes(state.result?.status)&&!!report);
      const endedRepair=continuation.endedRepair;
      const approvalVerified=!!endedRepair&&!!amendment&&!historical&&'executionKind' in entry&&
        canonical(await this.reviewAmendment(entry as Entry,target,supplementBase(continuation),compiled,text,endedRepair,
          await predecessor()))===canonical(amendment);
      const ordinaryRepairSettled=approvalVerified&&successful&&!!recipient&&!this.active.has(target.source+':'+compiled)&&
        !await exists(join(state.plan.workspace,'.git','tongxu-writer.json'))&&state.plan.resourceRequests.every((resource:string)=>!!q.resources().settledOutcome(resource));
      const adopted=!!amendment&&!!recipient&&acceptedRequirement&&(!endedRepair||approvalVerified);
      const nativeSessionResumed=report?.nativeSessionResumed===true;
      return {ready:false,resumable:resumable&&(!endedRepair||approvalVerified),...(recoveryAvailable?{recoveryAvailable:true}:{}),successful:endedRepair?ordinaryRepairSettled:successful,...(endedRepair?{endedRepair,ordinaryRepairSettled}:{}),...(planning?{planning}:{}),...(amendment?{issue:state.issue,delivered:!!recipient,recipient,adopted,dispatchRecorded:state.phase==='active_or_unknown'||state.phase==='validation_failed'||!!report,requirementSha256:amendment.inputSha256,reviewRun:amendment.reviewRun,coveringCandidate:adopted?coveringCandidate:null,...(amendment.shared?{sharedDecisionSha256:amendment.shared.inputSha256}:{})}:{}),status:state.phase,reason:state.reason||(environmentChanged?'project_supplement_test_environment_changed':endedRepair&&!approvalVerified?'project_supplement_review_required':problem??source?.reason??null),operation:state.operation,task:state.task,H0:state.H0,H1:state.result?.H1??null,completeCapture:state.result?.completeCapture===true,report:report?.report??null,sessionId:report?.sessionId??null,newNativeContext:!nativeSessionResumed,nativeSessionResumed,...(historical?{historical:true}:{})};
    }finally{q.close();}
  }
  private async supplementMaterial(entry:Entry,source:{path:string;H:string},transitions:{before:string;after:string}[]){
    const fixed={...source,repository:entry.repository};
    const files=await repositoryFiles(fixed),present=new Set(files.filter(f=>['100644','100755'].includes(f.mode)).map(f=>f.path));
    const missing=entry.materialPaths.filter(path=>!present.has(path));
    if(!missing.length)return entry.materialPaths;
    const unresolved=new Set(missing);
    // Only successful, already verified predecessor results can explain
    // missing original seeds. Git proves the deletion in the exact edge.
    for(const {before,after} of transitions.toReversed()){
      if(!unresolved.size)break;
      if((await fixedGit(fixed,['rev-parse','--verify',after+'^'])).toString().trim()!==before)
        throw new Error('project_supplement_predecessor_changed');
      await fixedGit(fixed,['merge-base','--is-ancestor',after,source.H]);
      const names=(await fixedGit(fixed,['diff','--no-ext-diff','--no-textconv','--no-renames','--diff-filter=D','--name-only','-z',before,after,'--',...unresolved])).toString().split('\0');
      for(const name of names)unresolved.delete(name);
    }
    if(unresolved.size)throw new Error('project_material_missing');
    const surviving=entry.materialPaths.filter(path=>present.has(path));
    if(files.some(file=>surviving.includes(file.path)&&file.bytes<=64*1024))return surviving;
    const fallback=files.filter(f=>present.has(f.path)&&projectFilePath(f.path)&&f.bytes>=0&&f.bytes<=64*1024)
      .sort((a,b)=>a.bytes-b.bytes||a.path.localeCompare(b.path))[0];
    if(!fallback)throw new Error('implementation_observation_material_missing');
    return [...surviving,fallback.path];
  }
  private canRecoverSupplement(state:Row){
    const request=state.plan?.request;
    if(state.phase!=='active_or_unknown'||!state.supplementTimedOut||state.stopped||
       state.firstInputContinuation||state.validationFailure||!request?.nativeExecution||
       !request.continuation?.amendment||request.continuation.endedRepair)return false;
    const prepared=state.supplementRecovery;
    if(!prepared)return true;
    // A missing dispatch alone cannot rule out an uncertain bootstrap.
    if(prepared.setupPending||prepared.proof?.record?.failureKind!==endedNativeTimeout||
       prepared.ref?.proofSha256!==hash(canonical(prepared.proof))||
       prepared.proof.observation?.generation!==1||!prepared.proof.observation.checkId||
       prepared.ref.nativeDirectory!==join(state.plan.operationRoot,'supplement-recovery','native'))return false;
    try{checkSupplementSetups(prepared.ref,prepared.setupDigests??[],{failure:state.reason});return true;}
    catch{return false;}
  }
  private async recoverSupplement(entry:Entry,id:string,before:()=>void){
    const key=entry.id+':'+id;
    if(this.active.has(key))return;
    const work=(async()=>{
      const q=await QueueStore.open(entry.store),records=q.issueImplementations();
      try{
        const original=records.state(entry.id,id);
        return await withQueueRepairLock(entry.store,original.operation,async()=>{
          let state=records.state(entry.id,id);
          if(!this.canRecoverSupplement(state))throw new Error('implementation_supplement_recovery_binding_changed');
          if(state.supplementRecovery){
            records.sealSupplementSetup(entry.id,id,state.reason??'');
            state=records.state(entry.id,id);
          }
          const fixed=state.plan,request=fixed.request as ImplementationRequest,continuation=request.continuation!;
          const authority=q.authority(),profile=authority.configuration().profile;
          const {authorization,missing}=this.supplementAuthority(q,entry,state);
          if(missing.length)throw new Error('owner_authorization_expired');
          const consent=this.definitionConsentBaseline(q,entry,state);
          const refs=new Map<string,ReturnType<typeof authority.sourceRequests>[number]>();
          for(const sha of [...Object.values(authorization),...(consent?[consent]:[])])
            for(const ref of authority.sourceRequests(sha))refs.set(ref.proposalSha256,ref);
          let observations:OwnerObservation[]=[];
          const refreshIssue=()=>this.readAdoptedIssue(entry.id,request.issue).then(()=>{});
          const refresh=async()=>{
            before();
            if(!this.accepting||this.retired.has(entry.id))throw new Error('implementation_stopped');
            await this.catalog(entry.id);
            if(fixed.catalogSha256!==this.catalogHash(entry.id))throw new Error('implementation_original_catalog_changed');
            await this.verify();await refreshIssue();await this.checkSupplementPredecessor(entry,request,true);
            const path=join(entry.store,'implementation-authority',randomUUID());
            await mkdir(path,{recursive:true,mode:0o700});
            observations=await Promise.all([...refs.values()].map(ref=>this.readImplementationOwner(profile,ref,path,true)));
            before();records.check(entry.id,id,observations);
          };
          await refresh();
          const verification=await this.checkSupplementApproval(entry,q,continuation);
          const retained=state.supplementRecovery?.proof;
          const proof=await readEndedNativeImplementationFailure(state,{
            checkId:retained?.observation.checkId??randomUUID(),generation:1,controllerReturned:true,supplementRecovery:true,retained});
          const manifestPath=join(fixed.operationRoot,'input-manifest.json');
          const manifest=JSON.parse((await regular(manifestPath)).toString());
          const input=canonical({
            task:'Finish the previously received supplement in this same session. Preserve the retained work and use the original conversation for the requirement. Review the existing changes against that requirement, then return the complete implementation report. The host will run the approved registered validation and create the candidate from the result.',
            receipt:id,requirementSha256:continuation.amendment!.inputSha256,
            retained:{treeSha256:proof.record.treeSha256,changed:proof.record.changed},
            project:{workspace:fixed.workspace,candidateH:proof.plan.candidate.H}
          });
          const files=Object.fromEntries([
            ...['binding.json','launch.json','native-project.json','process.json','native-boundary-failure.json'].map(name=>join(proof.record.nativeDirectory,name)),
            ...['process.json','stdin.ndjson','stdout.ndjson'].map(name=>join(proof.record.history,name))
          ].map(path=>{const digest=proof.record.files[path];if(!isAuthorityDigest(digest))throw new Error('implementation_supplement_recovery_binding_changed');return [path,digest];}));
          const originalRef:SupplementRecoveryReference={nativeDirectory:join(fixed.operationRoot,'supplement-recovery','native'),
            inputSha256:hash(input),proofSha256:proof.proofSha256,sessionId:proof.record.sessionId,
            reportWaitMs:Math.max(proof.plan.timeoutMs,600000),
            capture:{directory:proof.record.nativeDirectory,history:proof.record.history,files,sameSupplement:true}};
          before();records.prepareSupplementRecovery(entry.id,id,proof,originalRef,observations);
          const sealed=state.supplementRecovery?.setupDigests??[];
          const ref=checkSupplementSetups(originalRef,sealed).next;
          const accepting=()=>{before();if(!this.accepting||this.retired.has(entry.id))throw new Error('implementation_stopped');};
          const result=await runNativeSupplementRecovery(proof,request,manifest,ref,input,{
            refresh,refreshIssue,testImage:verification.imageId,unsent:()=>{},priorSetups:sealed,
            beforeNativeLaunch:()=>{accepting();records.startSupplementSetup(entry.id,id,ref,observations);},
            check:(effect,shared)=>{accepting();this.checkImplementation(q,entry.id,id,observations,effect,shared);},
            dispatch:()=>{accepting();records.dispatchSupplementRecovery(entry.id,id,proof,ref,observations);},
            nativeCommandSession:(session,respond)=>this.nativeCommandSessions.set(key,{session,respond})
          }).catch(error=>{
            records.sealSupplementSetup(entry.id,id,error instanceof Error?error.message:'');
            throw error;
          });
          const completed=records.complete(entry.id,id,result);
          q.tasks().observe(q.tasks().definition(state.task),await observeTaskWorkspace(q.tasks().definition(state.task)));
          records.problem(entry.id,id,'');
          return completed;
        });
      }catch(error){records.problem(entry.id,id,error instanceof Error?error.message:'implementation_supplement_recovery_failed');throw error;}
      finally{this.nativeCommandSessions.delete(key);q.close();}
    })();
    this.active.set(key,work);
    work.then(result=>{if(result.result?.status==='completed')return this.finished?.(result.plan.request.continuation.originalTarget);})
      .catch(()=>{}).finally(()=>this.active.delete(key));
  }
  async workSupplement(target:SupplementTarget,id:string,text:string,beforeRegistration:()=>void,endedRepair?:EndedRepairSupplement,prepareOnly=false,explicit=false){
    await this.catalog(target.source);await this.verify();if(this.retired.has(target.source))throw new Error('implementation_prepared_work_retired');const entry=this.entry(target.source),q=await QueueStore.open(entry.store);let existing:ImplementationRequest|undefined;
    try{if(q.issueImplementations().requests(target.source).some(r=>r.id===id))existing=q.issueImplementations().original(target.source,id);}finally{q.close();}
    if(existing){
      if(canonical(existing.continuation?.endedRepair??null)!==canonical(endedRepair??null))throw new Error('formal_repair_inbox_binding_changed');
      await this.boundSupplement(target,id,text);beforeRegistration();
      const queue=await QueueStore.open(entry.store);
      let state;
      try{state=queue.issueImplementations().state(target.source,id);}finally{queue.close();}
      const recoverable=this.canRecoverSupplement(state);
      if(recoverable||state.supplementRecovery){
        if(recoverable&&explicit&&!prepareOnly)await this.recoverSupplement(entry,id,beforeRegistration);
        return id;
      }
      await this.prepareSelected(target.source,{requestId:id,issueNumber:existing.issue.number},{entry,continuation:existing.continuation!,beforeRegistration});
    }else{
      const source=await this.supplementSource(target);if(!source.ready)throw new Error(source.reason??'project_supplement_original_pending_or_unknown');
      const originalH=provenHead(source.latest.result)!,published=endedRepair?.published,H=endedRepair?.H??originalH;
      if(endedRepair){
        if(!repairPredecessorMatches(endedRepair,originalH))throw new Error('formal_repair_supplement_current_base_required');
        await this.checkEndedRepair(target,id,text,H,endedRepair);
      }
      const amendment=entry.projectFiles&&entry.workRequestId?await this.reviewAmendment(entry,target,H,id,text,endedRepair,
        await supplementVerification(source.request.workspaceRequest,published,source.imageId)):null;
      if(entry.projectFiles&&!amendment)throw new Error('project_supplement_review_required');
      const queue=await QueueStore.open(entry.store),history:NonNullable<ImplementationRequest['continuation']>['history']=[];
      try{
        // Keep reports flat and supplement strings opaque; never copy request envelopes.
        for(const s of queue.issueImplementations().requests(target.source)){const request=queue.issueImplementations().original(target.source,s.id);if(s.id!==source.root.id&&request.continuation?.logicalOwner!==target.task)continue;if(s.result?.status==='cancelled_unstarted')continue;if(!['completed','no_change'].includes(s.result?.status))throw new Error('project_supplement_original_pending_or_unknown');const result=await this.report(target.source,s.id);history.push({requestId:s.id,operation:s.operation,H0:s.H0,H1:result.H1,...(result.coveringCandidate?{coveringCandidate:result.coveringCandidate}:{}),sessionId:result.sessionId,report:result.report,...(request.continuation?{supplement:request.continuation.supplement}:{})});}
      }finally{queue.close();}
      const continuation:NonNullable<ImplementationRequest['continuation']>={logicalOwner:target.task,originalTarget:target,predecessor:{requestId:source.latest.id,operation:source.latest.operation,...(source.latest.result!.status==='no_change'?{H1:null,coveringCandidate:originalH}:{H1:originalH}),resultSha256:hash(canonical(source.latest.result))},supplement:{id,text},...(amendment?{amendment}:{}),...(endedRepair?{endedRepair}:{}),history};if(Buffer.byteLength(canonical(continuation))>192*1024||history.length>32)throw new Error('project_supplement_context_limit');
      const objects=published?.workspace??source.latest.plan.workspace;
      const transitions=history.flatMap(row=>row.H1?[{before:row.H0,after:row.H1}]:[]);
      if(published){
        for(const step of [...(published.ancestors??[]),endedRepair!])
          transitions.push({before:'previousH' in step?step.previousH:published.previousH,after:step.H});
      }
      const materialPaths=entry.projectFiles?await this.supplementMaterial(
        {...entry,materialPaths:source.request.workspaceRequest.materialPaths},{path:objects,H},transitions):entry.materialPaths;
      await this.prepareSelected(target.source,{requestId:id,issueNumber:source.root.issue},{entry:{...entry,H0:H,objects,materialPaths},continuation,beforeRegistration});
    }
    await this.boundSupplement(target,id,text);
    try{beforeRegistration();}catch(error){await this.cancelSupplement(target,id,text);throw error;}
    const queue=await QueueStore.open(entry.store);let renewal;
    try{renewal=this.supplementRenewal(queue,entry,id);}finally{queue.close();}
    if(renewal)return renewal;
    if(!prepareOnly)await this.begin(target.source,id);
    return id;
  }
  async drain(){this.accepting=false;await Promise.allSettled(this.active.values());}
}
