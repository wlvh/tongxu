import {readdirSync} from 'node:fs';
import {isRestartableHostFailure} from './implementation-readonly-failure.js';
import {captureImplementationAI} from './implementation-ai.js';
import {firstCodingWorkflowRevision,readCodingWorkflowRevision,type CodingWorkflowPrompt} from './coding-workflow-source.js';
import {planAndReviewSupplement,readPlannedSupplement,readSharedSupplementPlanning,sameSupplementEnvironment,supplementPlanningDirectory,supplementPlanningStatus,type SupplementEnvironmentReview,type SupplementPlanningContext,type SupplementPlanningSource,type SupplementVerification} from './project-supplement-planning.js';
import {reviewNeedsOwner,hasIssueAcceptancePlan,isProjectReviewPeer,issueRevisionInput,recordedIssueReviewMaterial,readCombinationReview,readRecordedRequirementReview,readProjectIssueReview,readProjectIssueRevision,runProjectIssueReview,runProjectIssueRevision,type IssueReviewApproval,type IssueReviewCommandControl,type IssueRevisionContext,type ReviewMaterial,type RelatedReviewCandidate} from './project-issue-review.js';
import {formalCombinationEvidence} from './formal-review-material.js';
import {currentWorkIssue,issueFactAppendix,matchesWorkIssue,workIssueFactView} from './project-issue-facts.js';
import {readProjectIssueDraft,runProjectIssueDraft} from './project-issue-draft.js';
import {readProjectExplanation,registerProjectExplanation,executeProjectExplanation} from './project-delivery-explanation.js';
import {projectModelTestResult,projectTestPlan} from './project-repair.js';
import {inspectSharedPreparation,integrationOriginals,previewWorkIntegration,readWorkIntegrationPreview,readWorkIntegrationValidation,sharedWorkIntegration,validateWorkIntegration,type WorkIntegrationCriteria,type WorkIntegrationPreviewInput} from './project-work-integration-preview.js';
import {readReviewedSupplement,type SharedSupplementDecision,type SupplementReviewInput} from './project-supplement-review.js';
import {currentAIChoice,currentAIPreferences,selectedProviderOptions} from './ai-settings.js';
import {programNames} from './ai-programs.js';
import {workCurrentCheckBytes,assertWorkCurrent,assertCurrentAttemptEnded,captureWorkBilling,sealWorkCurrent} from './project-work-current.js';
import {prepareWorkEnvironment,readWorkEnvironment} from './project-work-environment.js';
import {projectValidationConstraint,readableValidationConstraint} from './work-validation-definition.js';
import {mkdir,mkdtemp,readFile,realpath,readdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {assertWorkEnvironmentEnded} from './project-work-environment.js';
import {ProjectWorkStore,workProjectKey,type ProjectWorkDraft,type ProjectDevelopment,type PendingIssueRevision,type ProjectIssue as Issue} from './project-work-store.js';
import {prepareRegisteredWork,prepareWorkProposal,readWorkProposal,checkWorkMaterial,fixedGit,readWorkPreparationDiagnostic,
  hasRegisteredIssueTest,installedProjectValidation,projectNodeValidation,registeredPlanFile,requirePlainNodeValidation,reviewedIssueTest,workAcceptancePlan,type FixedRepository} from './project-work-preparation.js';
import {legacyNodeSuite,projectNodeTestScript} from './project-node-tests.js';
import {applyWorkOwnerProposal,receiveWorkResult,verifyRepositoryPath,ensureWorkCommit,workAuthorityProfile,writeFixed,publishWorkIssueRevision,issueRevisionIntentKind,assertIssueRevisionUnsent} from './project-work-runtime.js';
import {exactKeys,isAuthorityDigest,type AuthorityProfile,type ScopeBody} from './authority-contract.js';
import {canonical} from './comparison.js';
import type {FormalWorkTest} from './formal-project-work-tests.js';
import {hash} from './snapshot.js';
import {exists,regular,processState,git,gitReadOnly} from './repair-workspace.js';
import {chatId} from './project-chat-contract.js';
import {messageId} from './message-contract.js';
import {QueueStore} from './queue-store.js';
import {withQueueRepairLock} from './queue-repair.js';
import {parseDockerConfig,type DockerConfig} from './docker-sandbox.js';
import type {RepairConfig} from './repair.js';
import {ProjectChat,type ProjectChatScope,type SupplementGroup,type SupplementTarget} from './project-chat.js';
import type {IssueImplementationControls,ImplementationEntry} from './issue-implementation-controls.js';
import type {ImplementationRequest} from './issue-implementation.js';
import type {BoundedCodexSession} from './repair-native.js';
import {upstreamRevision} from './role-prompts.js';
import {implementationResultHead,readImplementationResult} from './implementation-owner-feedback.js';
import type {FormalProjectWork,PublishedSupplementCheck} from './formal-repair-inbox.js';
import type {FormalCandidate} from './formal-review-contract.js';
type Row=Record<string,any>;
type ProjectTestRegistration={repository:string;path:string;sha256:string};
export type ProjectWorkConfiguration={root:string;executor:{path:string;sha256:string};verification:DockerConfig;preparationTimeoutMs?:number;
  projectTests?:ProjectTestRegistration[];owner:Omit<AuthorityProfile,'repository'|'issue'|'kind'|'schemaVersion'>};
type ReviewExecutionKind = 'fixture' | 'native_capture';
type ReviewCommandKind='issue'|'integration'|'supplement'|'preparation'|'explanation';
type Job={stop:boolean;promise:Promise<void>;session?:BoundedCodexSession;stopPeer?:()=>Promise<void>;ownerWork?:string;
  nativeReview?:{kind:ReviewCommandKind;H:string;control:IssueReviewCommandControl}};
type IntegrationTarget=Pick<WorkIntegrationPreviewInput,'B'|'target'>;
type AssertIntegrationTarget=(scope:ProjectChatScope,input:IntegrationTarget)=>void;
export type SharedFormalAdoption={operation:string;round:number;requirementSha256:string;reviewRun:string;testPlanSha256:string};
type CoveredMember=Omit<Awaited<ReturnType<IssueImplementationControls['sharedSupplementCandidate']>>,'verification'>&{formalAdoption?:SharedFormalAdoption};
type SharedMemberProof={workId:string;version:number;issueBodySha256:string;result:CoveredMember};
type SharedBinding={group:SupplementGroup;decisionSha256:string;reviewRun:string;members:SharedMemberProof[];
  validation:{testPlanSha256:string;passed:boolean;tools:Array<{id:string;status:string;successfulExit:boolean}>}};
type TestedIntegration=Extract<NonNullable<Awaited<ReturnType<typeof readWorkIntegrationValidation>>>,{state:'tested'|'failed'}>;
type SharedFormalMember={owned?:boolean;repairedH?:string;sharedCandidate?:{H:string;workspace:string;sharedDecisionSha256:string;image:string;adoption:SharedFormalAdoption}};
type SharedMemberLookup=(scope:ProjectChatScope,target:SupplementTarget,receipt:string,text:string,issue:number)=>Promise<SharedFormalMember|null>;
// Legacy combinations keep their original source (also the directory key).
// The formal criteria bind both direct results and combined results.
export type FormalCombinationBinding={workId:string;version:number;issueBodySha256:string;source:WorkIntegrationPreviewInput;H:string;kind?:'direct';criteria?:WorkIntegrationCriteria;
  integration?:{tree:string;evidenceSha256:string};shared?:SharedBinding};
export function sharedCombinationEvidence(shared:SharedBinding){
  return {receiptId:shared.group.id,text:shared.group.text,decisionSha256:shared.decisionSha256,reviewRun:shared.reviewRun,validation:shared.validation,
    members:shared.members.map(({workId,version,issueBodySha256,result},i)=>({workId,version,issueBodySha256,
      receipt:shared.group.members[i]!.id,target:shared.group.members[i]!.target,H:result.H,
      ...(result.formalAdoption?{formalAdoption:result.formalAdoption,originalAuthorityRequest:result.requestId}:
        {adoptedRequest:result.requestId,testPlanSha256:result.testPlanSha256})}))};
}
export type FormalCriteriaStaleness={reason:'formal_project_work_criteria_changed';originalCombination:FormalCombinationBinding;
  originalCriteria:WorkIntegrationCriteria;currentCriteria:WorkIntegrationCriteria};
export class FormalWorkCriteriaChanged extends Error{
  constructor(readonly evidence:FormalCriteriaStaleness){super(evidence.reason);}
}
export const formalWorkCriteria=(binding?:FormalCombinationBinding|null)=>binding?.criteria??binding?.source.criteria;
const now=()=>new Date().toISOString();
const problem=(e:unknown)=>e instanceof Error&&/^[a-z0-9_:,-]+$/.test(e.message)?e.message:'project_work_preparation_failed';
const sourceFor=(scope:ProjectChatScope,d:ProjectWorkDraft):FixedRepository=>({path:d.preparation!.repositoryPath,H:d.preparation!.H,repository:scope.repository.fullName});
/** Product-owned preparation around the existing implementation consumer.
 * This store has no independent execution queue, authority or model results. */
export class ProjectWork{
  private active=new Map<string,Job>();private explanations=new Map<string,Job>();private issueProposals=new Map<string,Job>();private issueReviews=new Map<string,Job>();private receiving=new Map<string,Promise<unknown>>();private accepting=true;
  private readWorkflow?:typeof readCodingWorkflowRevision;
  private supplementReads=new Map<string,ReturnType<typeof readReviewedSupplement>>();
  private constructor(private config:ProjectWorkConfiguration,private store:ProjectWorkStore,private readIssue:(scope:ProjectChatScope,n:number)=>Promise<Issue>,private verify:(scope:ProjectChatScope)=>Promise<void>,private controls:(scope:ProjectChatScope,source?:string)=>Promise<IssueImplementationControls>,private workflowRevision?:(scope:ProjectChatScope)=>string|undefined,private assertIntegrationTarget?:AssertIntegrationTarget,private readOnly=false,private sharedSource?:{root:string;formalMember?:SharedMemberLookup}){}
  static async open(reference:{path:string;sha256:string},readIssue:(scope:ProjectChatScope,n:number)=>Promise<Issue>,verify:(scope:ProjectChatScope)=>Promise<void>,controls:(scope:ProjectChatScope,source?:string)=>Promise<IssueImplementationControls>,workflowRevision?:(scope:ProjectChatScope)=>string|undefined,assertIntegrationTarget?:AssertIntegrationTarget,readOnly=false,sharedSource?:{root:string;formalMember?:SharedMemberLookup}){
    const bytes=await regular(reference.path,128*1024);if(hash(bytes)!==reference.sha256)throw new Error('project_work_configuration_changed');const c=JSON.parse(bytes.toString()) as ProjectWorkConfiguration;
    if(!exactKeys(c,['root','executor','verification','owner',...(c.preparationTimeoutMs!==undefined?['preparationTimeoutMs']:[]),...(c.projectTests!==undefined?['projectTests']:[])])||typeof c.root!=='string'||resolve(c.root)!==c.root||!exactKeys(c.executor,['path','sha256'])||resolve(c.executor.path)!==c.executor.path||!isAuthorityDigest(c.executor.sha256))throw new Error('project_work_configuration_invalid');
    if(c.projectTests!==undefined&&(!Array.isArray(c.projectTests)||c.projectTests.length>32||c.projectTests.some(r=>
       !exactKeys(r,['repository','path','sha256'])||typeof r.repository!=='string'||!/^[-\w.]+\/[-\w.]+$/.test(r.repository)||
       typeof r.path!=='string'||resolve(r.path)!==r.path||!isAuthorityDigest(r.sha256))||
       new Set(c.projectTests.map(r=>r.repository.toLowerCase())).size!==c.projectTests.length))
      throw new Error('project_work_registered_test_configuration_invalid');
    if(c.preparationTimeoutMs!==undefined&&(!Number.isSafeInteger(c.preparationTimeoutMs)||c.preparationTimeoutMs<1000||c.preparationTimeoutMs>900000))throw new Error('project_work_preparation_timeout_invalid');
    c.verification=parseDockerConfig(c.verification);workAuthorityProfile(c.owner,{account:{id:c.owner.ownerId,login:'configuration'},repository:{id:1,nodeId:'configuration',fullName:'local/configuration'}} as ProjectChatScope,1);
    return new ProjectWork(c,await ProjectWorkStore.open(c.root,readOnly),readIssue,verify,controls,workflowRevision,assertIntegrationTarget,readOnly,sharedSource);
  }
  async supplementReview(input:SupplementReviewInput,executionKind:string,context?:SupplementPlanningContext,verification?:SupplementVerification,freezeEnvironment=false){
    if(this.issueReviews.has(supplementPlanningDirectory(this.config.root,input)))return null;
    const key=hash(canonical([input,executionKind,context??null,verification??null,freezeEnvironment])),ongoing=this.supplementReads.get(key);
    if(ongoing)return ongoing;
    const read=(async()=> (context||freezeEnvironment?null:await readReviewedSupplement(this.config.root,input,executionKind))??
      await readPlannedSupplement(this.config.root,input,executionKind,context,verification,freezeEnvironment))();
    this.supplementReads.set(key,read);
    try{return await read;}finally{this.supplementReads.delete(key);}
  }
  supplementReviewState(input:SupplementReviewInput,selected?:SupplementVerification,recheck?:SupplementEnvironmentReview){
    const job=this.issueReviews.get(supplementPlanningDirectory(this.config.root,input));
    return job?Promise.resolve({state:'running',workId:job.ownerWork}):supplementPlanningStatus(this.config.root,input,this.config.verification,selected,recheck);
  }
  async sharedSupplementPlanning(group:SupplementGroup,executionKind?:string,recorded=false){
    const requestId='supplement-'+group.id;
    const job=this.issueReviews.get(supplementPlanningDirectory(this.config.root,{requestId}));
    if(job)
      return {input:null,source:null,status:{state:'running' as const,workId:job.ownerWork},decision:null,historicalDecision:null,environmentReview:undefined};
    return readSharedSupplementPlanning(this.config.root,group,this.config.verification,executionKind??(await this.executor()).executionKind??'native_capture',recorded);
  }
  sharedPlanningActive(id:string){
    return this.issueReviews.has(supplementPlanningDirectory(this.config.root,{requestId:'supplement-'+id}));
  }
  private continuedSupplementDraft(scope:ProjectChatScope,target:SupplementTarget){
    return this.store.list(scope).find(work=>!work.stopRequested&&work.projectDevelopment&&work.delivery?.status==='received'&&
      work.restart?.predecessor.resumeNative&&work.prior?.some(version=>version.source===target.source&&version.requestId===target.requestId));
  }
  hasContinuedSupplementTarget(scope:ProjectChatScope,target:SupplementTarget){
    return !!this.continuedSupplementDraft(scope,target);
  }
  async continuedSupplementTarget(scope:ProjectChatScope,target:SupplementTarget){
    const draft=this.continuedSupplementDraft(scope,target);
    const original=draft?.prior?.find(version=>version.source===target.source&&version.requestId===target.requestId);
    if(!draft||!original?.sourceStore||draft.stopRequested||!draft.projectDevelopment||!draft.source||!draft.sourceStore||
       draft.sourceStore!==original.sourceStore||draft.delivery?.status!=='received'||!draft.restart?.predecessor.resumeNative||
       original.source!=='work-'+draft.id+'-v'+original.version||draft.source!=='work-'+draft.id+'-v'+draft.version)
      return null;
    await this.verify(scope);
    const queue=await QueueStore.open(draft.sourceStore);
    try{
      const records=queue.issueImplementations(),previous=records.state(target.source,target.requestId),
        current=records.state(draft.source,draft.requestId),retained=current.plan?.request.retainedNative;
      if(previous.operation!==target.operation||previous.task!==target.task||
         previous.stopped||previous.result?.status!=='failed'||previous.result.H1!==null||!previous.result.failureClosure||
         !retained||retained.source!==draft.restart.predecessor.source||retained.requestId!==draft.restart.predecessor.requestId||
         current.stopped||current.result?.status!=='completed'||!current.result.nativeSessionResumed||
         current.plan.request.issue.number!==previous.plan.request.issue.number||
         current.plan.request.issue.bodySha256!==previous.plan.request.issue.bodySha256||
         current.plan.request.adoptedScope.adoption!==previous.plan.request.adoptedScope.adoption)
        return null;
      const [oldResult,result]=await Promise.all([readImplementationResult(previous),readImplementationResult(current)]);
      if(!result.H1||result.H1!==draft.delivery.H||!result.tests?.passed)return null;
      const check=()=>{
        const active=this.store.get(scope,draft.id);
        if(!this.accepting||active.stopRequested||active.version!==draft.version||active.requestId!==draft.requestId||
           canonical(active.delivery)!==canonical(draft.delivery)||canonical(active.restart)!==canonical(draft.restart))
          throw new Error('project_shared_supplement_binding_changed');
      };
      check();
      const successor={source:draft.source,requestId:draft.requestId,task:current.task,operation:current.operation};
      return {target:successor,proofSha256:hash(canonical({work:draft.id,previous:target,current:successor,
        originalResult:hash(canonical(oldResult)),currentResult:hash(canonical(result))})),check};
    }finally{queue.close();}
  }
  async approvedSupplement(group:SupplementGroup|null,input:SupplementReviewInput,executionKind:string,
    verification:SupplementVerification|undefined,observeEnvironment:()=>Promise<SupplementVerification>,freezeEnvironment=false){
    if(!group)return this.supplementReview(input,executionKind,undefined,verification,freezeEnvironment);
    const id=input.requestId.slice('supplement-'.length);
    if(group.text!==input.text||!group.members.some(member=>member.id===id&&canonical(member.target)===canonical(input.target)))
      throw new Error('project_shared_supplement_binding_changed');
    const planning=await this.sharedSupplementPlanning(group,executionKind);
    if(!planning?.decision)return null;
    if(verification&&(!planning.verification?.imageId||!verification.imageId||!sameSupplementEnvironment(verification,planning.verification)))
      throw new Error('project_shared_supplement_test_environment_changed');
    const member=planning.environmentReview?.members.find(row=>row.id===id);
    if(planning.environmentReview){
      const current=verification??await observeEnvironment();
      if(!member||input.H1!==member.head||canonical(member.verification)!==canonical(current))
        throw new Error('project_shared_supplement_test_environment_changed');
    }
    const retained=member?.retained,decision=retained?.decisionSha256?planning.historicalDecision:planning.decision;
    if(!decision||retained?.decisionSha256&&retained.decisionSha256!==decision.inputSha256)throw new Error('project_shared_supplement_binding_changed');
    const approved=await this.supplementReview(input,executionKind,{kind:'member',decision},verification,freezeEnvironment);
    if(retained&&(!approved||approved.inputSha256!==retained.requirementSha256||approved.reviewRun!==retained.reviewRun))
      throw new Error('project_shared_supplement_binding_changed');
    if(approved?.validationEnvironment&&(!planning.verification?.imageId||!sameSupplementEnvironment(approved.validationEnvironment,planning.verification)))
      throw new Error('project_shared_supplement_test_environment_changed');
    return approved;
  }
  private async checkedSharedPlanning(decision:SharedSupplementDecision){
    const planning=await this.sharedSupplementPlanning(decision.group);
    if(!planning?.decision||canonical(planning.decision)!==canonical(decision)||!planning.verification?.imageId)
      throw new Error('project_shared_supplement_test_environment_changed');
    return {...planning,verification:planning.verification as SupplementVerification&{imageId:string}};
  }
  private async sharedEnvironment(decision:SharedSupplementDecision){
    return (await this.checkedSharedPlanning(decision)).verification;
  }
  async sharedMembers(scope:ProjectChatScope,decision:SharedSupplementDecision){
    return this.coveredMembers(scope,decision,await this.checkedSharedPlanning(decision));
  }
  private async coveredMembers(scope:ProjectChatScope,decision:SharedSupplementDecision,planning:Awaited<ReturnType<ProjectWork['checkedSharedPlanning']>>,recordedIssues?:number[]){
    const selected=planning.verification;
    const members=await Promise.all(decision.group.members.map(async (member,index)=>{
      const controls=await this.controls(scope,member.target.source);
      const issue=recordedIssues?.[index]??(await controls.supplementMemberMaterial(member.target)).issue.number;
      const repair=await this.sharedSource?.formalMember?.(scope,member.target,member.id,decision.group.text,issue);
      if(repair?.owned)throw new Error('project_shared_supplement_member_pending');
      const retained=planning?.environmentReview?.members.find(row=>row.id===member.id)?.retained;
      const adoptedDecision=retained?.decisionSha256??decision.inputSha256;
      if(retained?.kind==='ordinary'){
        const current=await controls.retainedSharedSupplement(member.target,'supplement-'+member.id,decision.group.text,adoptedDecision);
        if(current.retained.requestSha256!==retained.requestSha256||current.retained.requirementSha256!==retained.requirementSha256||
           current.retained.reviewRun!==retained.reviewRun||retained.coveringCandidate&&current.retained.coveringCandidate!==retained.coveringCandidate)
          throw new Error('project_shared_supplement_binding_changed');
      }
      const ordinary=await controls.sharedSupplementCandidate(member.target,member.id,decision.group.text,adoptedDecision).catch(error=>{
        if(!(error instanceof Error)||!['implementation_request_not_registered','project_shared_supplement_member_pending'].includes(error.message))throw error;
        return null;
      });
      if(ordinary&&(!repair?.repairedH||await controls.ordinarySupplementContainsRepair(member.target,ordinary.H,repair.repairedH)))return ordinary;
      if(repair?.sharedCandidate){
        const {adoption,...candidate}=repair.sharedCandidate;
        if(retained?.kind==='formal'&&(retained.coveringCandidate!==candidate.H||retained.operation!==adoption.operation||
           retained.requirementSha256!==adoption.requirementSha256||retained.reviewRun!==adoption.reviewRun))
          throw new Error('project_shared_supplement_binding_changed');
        return {...await controls.sharedSupplementCandidate(member.target,member.id,decision.group.text,adoptedDecision,candidate),formalAdoption:adoption};
      }
      throw new Error('project_shared_supplement_member_pending');
    }));
    if(members.some(member=>!member.verification.imageId||!sameSupplementEnvironment(member.verification,selected)))
      throw new Error('project_shared_supplement_test_environment_incompatible');
    return members.map(({verification:_,...member})=>member);
  }
  private sharedIntegrationInputs(scope:ProjectChatScope,decision:SharedSupplementDecision,members:CoveredMember[],historical=false){
    const {group}=decision,{defaultHead:B,defaultBranch:target}=scope.repository;
    const anchor=group.members.findIndex(member=>member.id===group.anchor);
    if(!B||!target||anchor<0||members.length!==group.members.length||members.some((member,index)=>
      member.source!==group.members[index]!.target.source||member.root!==group.members[index]!.target.requestId))
      throw new Error('project_shared_supplement_binding_changed');
    const authority=members[anchor]!,works=this.store.list(scope);
    const resolved=members.map(member=>works.find(work=>work.source===member.source&&work.requestId===member.root)!);
    if(resolved.some(work=>!work?.projectDevelopment||!historical&&work.stopRequested||!work.preparation))throw new Error('project_shared_supplement_member_pending');
    const repositories=resolved.map(work=>work.preparation!.repositoryPath),baseRepository=repositories[0]!;
    const snapshot={B,target,group:group.id,decision:decision.inputSha256,members:members.map(({formalAdoption:_,...result})=>result)},key=hash(canonical(snapshot));
    const planning=supplementPlanningDirectory(this.config.root,{requestId:'supplement-'+group.id}),directory=join(planning,'combination-'+key);
    const tool={id:'shared-acceptance',argv:[authority.executor.node,'--input-type=module','--eval',decision.validation.script],timeoutMs:30000};
    const testPlan=join(directory,'shared-tests.json'),bytes=canonical({schemaVersion:2,executor:authority.executor,
      ...(authority.dependencyDirectory?{dependencyDirectory:authority.dependencyDirectory}:{}),tools:[tool]}),
      testPlanSha256=hash(bytes),binding={repository:scope.repository.fullName,target,H0:members[0]!.originalHead,B,
        criteria:{requestId:group.id,testPlanSha256,requirements:{goal:decision.requirement,acceptance:decision.acceptance,requirementSha256:key}}};
    return {resolved,repositories,baseRepository,authority,binding,planning,directory,testPlan,testPlanSha256,bytes,anchor};
  }
  private sharedReviewBinding(decision:SharedSupplementDecision,members:CoveredMember[],inputs:ReturnType<ProjectWork['sharedIntegrationInputs']>,tested:TestedIntegration,historical=false):FormalCombinationBinding{
    const d=inputs.resolved[inputs.anchor]!,H=historical?inputs.authority.authorityHead:d.delivery?.H,H0=d.preparation?.H;
    if(!H||!H0||H!==inputs.authority.authorityHead||!historical&&d.delivery?.status!=='received')throw new Error('project_shared_supplement_member_pending');
    const {testPlanSha256,passed,tools}=tested.tests;
    const shared={group:decision.group,decisionSha256:decision.inputSha256,reviewRun:decision.reviewRun,
      validation:{testPlanSha256,passed,tools:tools.map(({id,status,successfulExit}:SharedBinding['validation']['tools'][number])=>({id,status,successfulExit}))},
      members:inputs.resolved.map((work,i)=>({workId:work.id,version:work.version,issueBodySha256:work.issue.bodySha256,result:members[i]!}))};
    return {workId:d.id,version:d.version,issueBodySha256:d.issue.bodySha256,H:tested.H,shared,criteria:inputs.binding.criteria,
      source:{...inputs.binding,H,H0},integration:{tree:tested.T,evidenceSha256:hash(canonical(tested))}};
  }
  private async sharedAttempt(inputs:ReturnType<ProjectWork['sharedIntegrationInputs']>,member:CoveredMember,reprepare?:string):
    Promise<ReturnType<ProjectWork['sharedIntegrationInputs']>&{check?:()=>void}>{
    const {directory,binding,bytes}=inputs,record=directory+'-reprepare.json';
    const recorded=await exists(record);
    if(!recorded&&reprepare===undefined)return inputs;
    const original=await inspectSharedPreparation(directory,{...binding,H:member.H},bytes);
    if(reprepare!==undefined&&reprepare!==original.sha256)throw new Error('project_shared_supplement_binding_changed');
    const next=directory+'-reprepared',receipt=canonical({originalSha256:original.sha256,directory:next});
    if(reprepare!==undefined)await writeFixed(record,receipt);
    const capture=integrationOriginals(record,false,undefined,true);
    if((await regular(record)).toString()!==receipt)throw new Error('project_shared_supplement_binding_changed');
    const check=()=>{original.unchanged();capture();};
    check();
    return {...inputs,directory:next,testPlan:join(next,'shared-tests.json'),check};
  }
  async sharedPreparationFingerprint(scope:ProjectChatScope,decision:SharedSupplementDecision,members:CoveredMember[]){
    const {directory,binding,bytes}=this.sharedIntegrationInputs(scope,decision,members);
    if(await exists(directory+'-reprepare.json'))return undefined;
    return (await inspectSharedPreparation(directory,{...binding,H:members[0]!.H},bytes).catch(()=>null))?.sha256;
  }
  async sharedSupplementCombination(scope:ProjectChatScope,decision:SharedSupplementDecision,members:CoveredMember[],verifyMembers?:()=>Promise<CoveredMember[]>,reprepare?:string){
    const {imageId}=await this.sharedEnvironment(decision);
    const original=this.sharedIntegrationInputs(scope,decision,members),{resolved,repositories,baseRepository,authority,binding,bytes}=original,{B,target}=binding;
    if(!verifyMembers){
      const {directory,testPlan,check}=await this.sharedAttempt(original,members[0]!);
      const registered=this.store.sharedIntegrations(scope,decision.group.id).filter(ref=>ref.source.B===B&&ref.source.target===target&&
        ref.criteria?.requirements.requirementSha256===binding.criteria.requirements.requirementSha256);
      if(!await exists(testPlan)){
        if(registered.length)throw new Error('project_shared_supplement_binding_changed');
        return null;
      }
      if(!(await regular(testPlan)).equals(Buffer.from(bytes)))throw new Error('project_shared_supplement_binding_changed');
      const combination=await sharedWorkIntegration(directory,binding,baseRepository,members);
      const result=await readWorkIntegrationValidation(combination.directory,combination.input,undefined,imageId);
      check?.();
      if(registered.length&&(registered.length!==1||!result||result.state!=='tested'&&result.state!=='failed'||
        canonical(registered[0])!==canonical(this.sharedReviewBinding(decision,members,original,result))))
        throw new Error('project_shared_supplement_binding_changed');
      return result?{...result,B}:combination.preview;
    }
    const admit=()=>{
      if(!this.accepting)throw new Error('project_work_closing');
      this.assertIntegrationTarget?.(scope,binding);
      for(const [i,work] of resolved.entries()){
        const current=this.store.get(scope,work!.id);
        if(current.stopRequested||current.version!==work!.version||current.source!==members[i]!.source||
           current.requestId!==members[i]!.root||current.issue.bodySha256!==work!.issue.bodySha256||
           current.preparation?.repositoryPath!==repositories[i])throw new Error('project_shared_supplement_binding_changed');
      }
    };
    const check=async()=>{
      admit();await this.verify(scope);
      if(canonical(await verifyMembers())!==canonical(members))throw new Error('project_shared_supplement_binding_changed');
      admit();
    };
    return withQueueRepairLock(original.planning,decision.group.id,async()=>{
      await check();
      const inputs=await this.sharedAttempt(original,members[0]!,reprepare);
      const {directory,testPlan,testPlanSha256}=inputs;
      const checkAttempt=async()=>{await check();inputs.check?.();};
      await ensureWorkCommit({path:baseRepository,H:B,repository:scope.repository.fullName},
        workAuthorityProfile(this.config.owner,scope,resolved[0]!.issue.number));
      await mkdir(directory,{recursive:true,mode:0o700});
      await writeFixed(testPlan,bytes);
      const combination=await sharedWorkIntegration(directory,binding,baseRepository,members,checkAttempt);
      if(combination.preview?.state!=='clean')return combination.preview;
      const controls=await this.controls(scope,authority.source);
      const result=await controls.testIntegration(authority.source,authority.requestId,{H:authority.authorityHead,B,target},checkAttempt,()=>{admit();inputs.check?.();},
        effect=>this.store.withIntegrationStart(effect),async(project,authorize)=>{
          const {plan}=await projectTestPlan(project);
          if(plan.dependencyDirectory!==authority.dependencyDirectory||canonical(plan.executor)!==canonical(authority.executor))
            throw new Error('project_shared_supplement_test_environment_changed');
          return validateWorkIntegration(combination.directory,combination.input,{...project,testPlan,testPlanSha256},
            checkAttempt,(workspace,H)=>authorize(workspace,H,testPlanSha256),imageId);
        },members);
      if(result.state==='tested'||result.state==='failed'){
        await checkAttempt();
        this.store.registerIntegration(scope,this.sharedReviewBinding(decision,members,inputs,result));
      }
      return {...result,B};
    });
  }
  private async checkedSharedIntegration(scope:ProjectChatScope,binding:FormalCombinationBinding,display=false,historical=false){
    const {shared,integration,source}=binding;
    if(historical&&!display||!shared||!integration||!this.sharedSource||!this.accepting||scope.repository.fullName!==source.repository)
      throw new Error('project_shared_supplement_binding_changed');
    const originalReceipt=ProjectChat.sharedCombinationCheckpoint(this.sharedSource.root,scope,shared.group);
    const anchor=this.store.get(scope,binding.workId);
    // The remote observation controls applicability only. An execution
    // still needs the current source before any handoff or other effect.
    let applicability:'current'|'changed'|'unavailable'='current';
    const drafts=display?shared.members.map(m=>this.store.get(scope,m.workId)):undefined;
    const observe=(error:unknown)=>{
      if(!display||!(error instanceof Error))throw error;
      if(error.message==='project_work_integration_preview_changed')applicability='changed';
      else if(['github_connection_unavailable','github_read_cancelled','github_cli_capabilities_unavailable',
        'publication_http_timeout','publication_http_response_unknown'].includes(error.message)){
        if(applicability!=='changed')applicability='unavailable';
      }else throw error;
    };
    if(drafts){
      if(historical||scope.repository.defaultHead!==source.B||scope.repository.defaultBranch!==source.target)applicability='changed';
      if(!historical)await Promise.all(drafts.map(d=>this.checkIntegrationSource(scope,d,source).catch(observe)));
    }else await this.checkIntegrationSource(scope,anchor,source);
    const currentScope={...scope,repository:{...scope.repository,defaultHead:source.B,defaultBranch:source.target}};
    const members=(await Promise.all(shared.members.map(async({workId,result})=>{
      const check=this.store.deliveryCheckpoint(scope,workId);
      if(historical)return [check];
      const controls=await this.controls(scope,result.source);
      return [check,controls.formalCriteriaCheckpoint(result.source)];
    }))).flat();
    const planning=supplementPlanningDirectory(this.config.root,{requestId:'supplement-'+shared.group.id});
    const originals=integrationOriginals(planning,false,()=>readdirSync(planning).filter(name=>
      name==='request.json'||name==='review'||name.startsWith('requirement-')||name.startsWith('preparation')));
    const reviewed=await this.sharedSupplementPlanning(shared.group,undefined,display),decision=reviewed?.decision;
    if(!decision||decision.inputSha256!==shared.decisionSha256||decision.reviewRun!==shared.reviewRun||!reviewed.verification?.imageId)
      throw new Error('project_shared_supplement_binding_changed');
    const {imageId}=reviewed.verification;
    // Historical reads replay the registered member commits in receipt order.
    // Verify the original merge captures, plan, test receipt and sealed binding
    // below. Never treat that replay as permission to act on today's members.
    const covered=historical?shared.members.map(m=>m.result):
      await this.coveredMembers(scope,decision,{...reviewed,verification:{...reviewed.verification,imageId}},drafts?.map(d=>d.issue.number));
    if(display&&!historical&&shared.members.some((m,i)=>drafts![i]!.stopRequested||
       m.result.H!==covered[i]?.H||m.result.authorityHead!==covered[i]?.authorityHead))
      throw new Error('project_shared_supplement_member_pending');
    const inputs=await this.sharedAttempt(this.sharedIntegrationInputs(currentScope,decision,covered,historical),covered[0]!);
    const steps=covered.map((_,i)=>integrationOriginals(join(inputs.directory,'member-'+(i+1)),i===covered.length-1));
    const plan=integrationOriginals(inputs.directory,false,['shared-tests.json']);
    if((await regular(inputs.testPlan)).toString()!==inputs.bytes)throw new Error('project_shared_supplement_binding_changed');
    const combination=await sharedWorkIntegration(inputs.directory,inputs.binding,inputs.baseRepository,covered);
    let test:FormalWorkTest|undefined;
    const verified=await readWorkIntegrationValidation(combination.directory,combination.input,project=>{
      const {testPlan,testPlanSha256,dependencyHash}=project;
      if(testPlan!==inputs.testPlan||testPlanSha256!==inputs.testPlanSha256)throw new Error('project_shared_supplement_binding_changed');
      test={testPlan,testPlanSha256,dependencyHash};
    },imageId);
    if(!verified||verified.state!=='tested'&&!(historical&&verified.state==='failed')||
       verified.state==='tested'&&!test||verified.tests.testPlanSha256!==inputs.testPlanSha256||
       canonical(this.sharedReviewBinding(decision,covered,inputs,verified,historical))!==canonical(binding))
      throw new Error('project_shared_supplement_binding_changed');
    const check=()=>{
      if(!this.readOnly&&!this.accepting)throw new Error('project_work_closing');
      if(!historical)try{this.assertIntegrationTarget?.(scope,source);}catch(error){observe(error);}
      originalReceipt();originals();plan();inputs.check?.();
      for(const verify of [...members,...steps])verify();
    };
    check();
    return {check,applicability:()=>applicability,test,reviewed,covered,stores:covered.map(member=>member.store),validation:{...verified,B:source.B},directory:combination.directory,anchor};
  }
  // History is an index of references only. Verify a selected original on demand
  // instead of replaying every historical member capture on each status poll.
  sharedHistory(scope:ProjectChatScope,receipt:string,workId?:string,currentH?:string){
    return this.store.sharedIntegrations(scope,receipt).flatMap(({source,shared,H,workId:anchor})=>
      shared&&H!==currentH&&(!workId||shared.members.some(member=>member.workId===workId))
        ?[{workId:anchor,H,B:source.B,target:source.target,passed:shared.validation.passed}]:[]);
  }
  // A past success is a history link. To report today's outcome, inspect
  // the attempt for the current base and the original, approved group.
  async sharedMemberValidation(scope:ProjectChatScope,receipt:string,memberId:string){
    if(!this.sharedSource)throw new Error('project_shared_supplement_binding_changed');
    const group=ProjectChat.observeSharedSupplementMember(this.sharedSource.root,scope,memberId);
    if(!group||group.id!==receipt||!group.members.some(m=>m.id===memberId))
      throw new Error('project_shared_supplement_binding_changed');
    const check=ProjectChat.sharedCombinationCheckpoint(this.sharedSource.root,scope,group);
    const decision=(await this.sharedSupplementPlanning(group,undefined,true))?.decision;
    if(!decision)return null;
    const members=await this.sharedMembers(scope,decision);
    const current=await this.sharedSupplementCombination(scope,decision,members);
    if(!current||current.state==='clean'||current.state==='not_started')
      await this.checkSharedVerificationSource(scope,decision,members);
    check();
    const {defaultHead:B,defaultBranch:target}=scope.repository;
    if(!current||current.state==='clean'||current.state==='not_started')return {state:'not_started',B,target};
    if(current.state==='failed')return {state:'failed',H:current.H,B,target};
    // A test without a verified delivery is not a delivery.
    return {state:current.state==='tested'?'tested': 'pending_or_unknown',B,target};
  }
  async checkSharedVerificationSource(scope:ProjectChatScope,decision:SharedSupplementDecision,members:CoveredMember[]){
    const {binding,resolved}=this.sharedIntegrationInputs(scope,decision,members);
    await Promise.all(resolved.map(draft=>this.checkIntegrationSource(scope,draft,binding)));
    this.assertIntegrationTarget?.(scope,binding);
    this.assertRegisteredDevelopment(scope);
  }
  private sharedReference(scope:ProjectChatScope,receipt:string,H?:string,workId?:string,display=false){
    // Failed combinations remain available by their exact head, but cannot
    // compete with a registered success when opening the receipt. Multiple
    // plausible successes are still ambiguous and must not be chosen by order.
    const matches=this.store.sharedIntegrations(scope,receipt,H).filter(binding=>
      (H!==undefined||binding.shared?.validation.passed===true)&&
      (!workId||binding.shared?.members.some(member=>member.workId===workId)));
    const current=matches.filter(binding=>binding.source.B===scope.repository.defaultHead&&
      binding.source.target===scope.repository.defaultBranch);
    // A new member result can produce a second tested tree on the same
    // branch tip. Narrow the display index by recorded work identities first.
    // The entire live binding is still verified before showing a delivery.
    const candidates=display&&H!==undefined?matches:display?current.filter(binding=>
      binding.shared!.members.every(({workId,result})=>{
        const draft=this.store.get(scope,workId);
        return !draft.stopRequested&&draft.source===result.source&&draft.requestId===result.root&&
          (current.length===1||draft.delivery?.H===result.authorityHead);
      })):current;
    if(candidates.length>1)throw new Error('project_shared_supplement_binding_changed');
    return candidates[0]??null;
  }
  async sharedDelivery(scope:ProjectChatScope,receipt:string,H?:string,workId?:string,display=false){
    const binding=this.sharedReference(scope,receipt,H,workId,display);
    if(!binding)return null;
    const result=await this.checkedSharedIntegration(scope,binding,display,display&&H!==undefined).catch(error=>{
      if(display&&!H&&error instanceof Error&&error.message==='project_shared_supplement_member_pending')return null;
      throw error;
    });
    if(!result)return null;
    const {anchor,validation,directory,reviewed,covered,check,applicability}=result;
    const path=this.explanationDirectory(anchor,binding.H,binding.source,undefined,undefined,directory);
    return {binding,issue:anchor.issue,workflowRevision:anchor.preparation?.workflowPrompt?.revision,validation,reviewed,covered,check,applicability,
      explanation:this.explanations.has(path)?{state:'running' as const,H:binding.H}:
        await this.readExplanation(anchor,binding.H,binding.source,undefined,undefined,binding.shared,directory)};
  }
  async reviewSupplement(scope:ProjectChatScope,source:SupplementPlanningSource,checkReceived:()=>void,verifySource?:()=>Promise<void>,revise?:string,
    recheck?:SupplementEnvironmentReview,related?:RelatedReviewCandidate[]){
    const {input}=source,work=this.store.list(scope).find(d=>d.source===input.target.source);
    if(!work||work.stopRequested||work.requestId!==input.target.requestId)throw new Error('project_supplement_original_target_changed');
    const path=supplementPlanningDirectory(this.config.root,input);
    if(this.issueReviews.has(path))return {state:'running',requestId:input.requestId};
    const config=await this.executor(true),mode=config.executionKind??'native_capture';
    const previous=await this.supplementReviewState(input,source.verification,recheck);
    if(!(previous&&('environmentChanged' in previous&&previous.environmentChanged||'environmentRecheck' in previous&&previous.environmentRecheck))&&
       await this.supplementReview(input,mode,source.context,source.verification))return {state:'returned',requestId:input.requestId};
    if(await exists(path)){
      const revision=revise&&previous?.state==='returned'&&'canRevise' in previous&&previous.canRevise&&previous.reviewSha256===revise;
      if(!revision&&(revise||previous?.state!=='ready_to_retry'))return {state:previous?.state??'pending_or_unknown',requestId:input.requestId};
    }else if(revise){
      throw new Error('project_supplement_review_binding_changed');
    }
    const peer=this.projectReviewPeer(scope);
    const job:Job={stop:false,promise:Promise.resolve(),ownerWork:work.id};
    const admit=()=>{
      const current=this.store.get(scope,work.id);
      if(!this.accepting||job.stop||current.stopRequested||current.requestId!==input.target.requestId||
        current.source!==input.target.source)throw new Error('project_supplement_original_target_changed');
      checkReceived();
    };
    const check=async()=>{admit();await this.verify(scope);await verifySource?.();admit();};
    await check();
    if(this.issueReviews.has(path))return {state:'running',requestId:input.requestId};
    this.issueReviews.set(path,job);
    job.promise=(async()=>{
      await mkdir(join(this.config.root,'supplement-planning'),{recursive:true,mode:0o700});
      await planAndReviewSupplement(this.config.root,source,peer,config,source.verification?.executor??this.config.verification,check,admit,()=>job.stop,
        session=>this.bindProjectSession(job,work,session,'preparation',admit),stop=>{job.stopPeer=stop;},revise,recheck,
        (control,H)=>{job.nativeReview={kind:'supplement',H,control};},related);
    })().catch(()=>{/* The intent and any partial review stay available at the fixed original path. */}).finally(()=>this.issueReviews.delete(path));
    return {state:'running',requestId:input.requestId};
  }
  private directory(d:ProjectWorkDraft){return join(this.config.root,'works',d.id,'version-'+d.version);}
  private activeDevelopment(scope:ProjectChatScope){
    const grant=this.store.development(scope);
    return grant?.approval&&Date.parse(grant.expiresAt)>Date.now()?grant:null;
  }
  private assertRegisteredDevelopment(scope:ProjectChatScope,expected?:ProjectDevelopment){
    const grant=this.activeDevelopment(scope);
    if(!grant?.approval||expected&&canonical(expected)!==canonical(grant))
      throw new Error('project_work_registered_validation_project_required');
    return {...grant,approval:grant.approval};
  }
  private async verifyRegisteredDevelopment(scope:ProjectChatScope,expected?:ProjectDevelopment){
    const grant=this.assertRegisteredDevelopment(scope,expected);
    const store=join(this.config.root,'works',grant.work,'version-'+grant.version,'development','queue'),q=await QueueStore.open(store);
    try{
      const authority=q.authority(),current=authority.forScope(this.developmentScope(grant),{item:'',target:''});
      const delegation=current.requests.find(decision=>decision.proposalSha256===grant.approval.delegation);
      if(delegation?.revoked||current.latestAdoption===grant.approval.adoption&&!current.currentAdoption)
        throw new Error('owner_decision_revoked');
      if(current.currentAdoption!==grant.approval.adoption||!delegation?.applied)
        throw new Error('project_work_registered_validation_project_required');
      if(current.controls.some(control=>control.state==='stopped'&&['investment','implementation'].includes(control.control)))
        throw new Error('owner_action_stopped');
      const {proposal}=authority.inspectRecordedDecision(grant.approval.delegation);
      if(proposal.kind!=='delegate'||proposal.adoption!==grant.approval.adoption||proposal.projectFiles!==true||
         !proposal.roles.includes('implementer')||!proposal.actions.includes('implement')||!proposal.actions.includes('test')||
         Date.parse(proposal.expiresAt)<=Date.now())
        throw new Error('project_work_registered_validation_project_required');
    }finally{q.close();}
    this.assertRegisteredDevelopment(scope,grant);
    return {grant,store};
  }
  private async registeredValidation(scope:ProjectChatScope,draft:ProjectWorkDraft,source:FixedRepository,approval:IssueReviewApproval){
    const existing=this.activeDevelopment(scope)?await this.verifyRegisteredDevelopment(scope):null;
    const reviewed=await reviewedIssueTest(source,draft.issue,draft.goal,this.config.verification,approval.sha256);
    const reference=this.config.projectTests?.find(r=>r.repository.toLowerCase()===source.repository.toLowerCase());
    if(reviewed){
      if(existing)this.assertRegisteredDevelopment(scope,existing.grant);
      approval.assertCurrent();
      return {...reviewed,grant:existing?.grant};
    }
    // Before the first delegation, only an explicitly registered definition
    // can be fixed. History and inferred Node tests use the existing grant.
    if(!existing){
      if(!reference)throw new Error('project_work_registered_validation_project_required');
      const validation=await installedProjectValidation(source,draft.issue,draft.goal,approval.sha256,reference);
      approval.assertCurrent();
      return {...validation,grant:undefined};
    }
    const {grant,store}=existing;
    const basis={source,issue:draft.issue.number,bodySha256:draft.issue.bodySha256,approvalSha256:approval.sha256,store,...grant.approval};
    let selected:Awaited<ReturnType<IssueImplementationControls['registeredProjectValidation']>>=null;
    for(const other of this.store.list(scope)){
      if(other.id===draft.id||!other.catalog||!other.source||!other.projectDevelopment||other.stopRequested||
         other.issue.number!==draft.issue.number||other.issue.bodySha256!==draft.issue.bodySha256||
         other.goal!==draft.goal||other.preparation?.H!==source.H)continue;
      const controls=await this.controls(scope,other.source);
      const candidate=await controls.registeredProjectValidation(other.source,other.requestId,basis);
      if(!candidate)continue;
      if(selected&&(selected.reference.testPlanSha256!==candidate.reference.testPlanSha256||
         canonical(selected.proposal)!==canonical(candidate.proposal)))
        throw new Error('project_work_registered_validation_ambiguous');
      selected??=candidate;
    }
    if(!selected&&!reference)await requirePlainNodeValidation(source);
    const validation=selected??(reference?await installedProjectValidation(source,draft.issue,draft.goal,approval.sha256,reference):
      await projectNodeValidation(source,draft.issue,draft.goal,this.config.verification,approval.sha256));
    this.assertRegisteredDevelopment(scope,grant);
    approval.assertCurrent();
    return {...validation,grant};
  }
  private async readPreparation(scope:ProjectChatScope,draft:ProjectWorkDraft,mode?:'project'|'files'){
    const preparation=draft.preparation!,verified=await readWorkProposal(preparation.directory,sourceFor(scope,draft),mode);
    if(canonical(verified.registeredValidation??null)!==canonical(preparation.registeredValidation??null)||
       verified.registeredValidation&&(verified.inputSha256!==preparation.inputSha256||
         canonical(verified.workflowPrompt)!==canonical(preparation.workflowPrompt)))
      throw new Error('project_work_preparation_changed');
    if(verified.registeredVerification&&canonical(verified.registeredVerification)!==canonical(this.verificationFor(draft)))
      throw new Error('project_work_registered_test_environment_changed');
    return verified;
  }
  private verificationFor(draft:ProjectWorkDraft){
    const preparation=draft.preparation,registered=preparation?.registeredValidation;
    if(registered&&'kind' in registered&&registered.kind==='project_registered_tests'&&!preparation?.verification)
      throw new Error('project_work_registered_test_environment_changed');
    return preparation?.verification??this.config.verification;
  }
  private restartDevelopment(scope:ProjectChatScope,draft:ProjectWorkDraft,project:boolean,closingOriginal=false){
    if(!draft.restart)return null;
    const original=draft.restart.predecessor.project;
    if(Boolean(original)!==project||Boolean(draft.projectDevelopment)!==project)throw new Error('project_development_restart_requires_original_scope');
    if(!original)return null;
    // Reused work records its grant at preparation. The project's current
    // grant can change without changing that already registered operation.
    const grant=(closingOriginal?draft.preparation?.registeredDevelopment:undefined)??this.store.development(scope);
    if(!isRestartableHostFailure(draft.restart.predecessor.failureKind)||!grant?.approval||grant.approval.adoption!==original.adoption||
       grant.approval.delegation!==original.delegation||!Number.isFinite(Date.parse(grant.expiresAt))||
       join(this.config.root,'works',grant.work,'version-'+grant.version,'development','queue')!==original.store)
      throw new Error('project_work_restart_project_authorization_changed');
    return grant;
  }
  private mayRestartWithDevelopment(scope:ProjectChatScope,grant:ProjectDevelopment){
    return Date.parse(grant.expiresAt)>Date.now()&&canonical(this.activeDevelopment(scope))===canonical(grant);
  }
  private checkRestartMode(scope:ProjectChatScope,draft:ProjectWorkDraft,project:boolean,starting=false){
    const grant=this.restartDevelopment(scope,draft,project);
    if(!grant)return;
    if(Date.parse(grant.expiresAt)<=Date.now())throw new Error('project_work_restart_project_authorization_changed');
    const successor=draft.restart!.successor;
    if(starting&&(draft.version!==successor.version||draft.requestId!==successor.requestId||!draft.currentCheck))
      throw new Error('project_work_current_check_incomplete');
  }
  private checkRestartIdentity(d:ProjectWorkDraft){
    if(!d.restart)return;
    const {predecessor:p,successor:s}=d.restart,last=d.prior?.at(-1);
    if(!chatId(s.requestId)||s.version!==p.version+1||p.source!=='work-'+d.id+'-v'+p.version||
       !(d.version===p.version&&d.source===p.source&&d.requestId===p.requestId||
         d.version===s.version&&d.requestId===s.requestId&&last?.version===p.version&&last.source===p.source&&last.requestId===p.requestId))
      throw new Error('project_work_restart_predecessor_changed');
  }
  private expiredPreparedRestart(scope:ProjectChatScope,d:ProjectWorkDraft){
    if(!d.restart||d.catalog||d.version!==d.restart.successor.version)return null;
    this.checkRestartIdentity(d);
    const grant=this.restartDevelopment(scope,d,!!d.projectDevelopment,true);
    return grant&&!this.mayRestartWithDevelopment(scope,grant)?d.restart.predecessor:null;
  }
  private developmentScope(grant:ProjectDevelopment){return 'development-'+grant.work+'-v'+grant.version;}
  private async executor(preparation=false){const b=await regular(this.config.executor.path);if(hash(b)!==this.config.executor.sha256)throw new Error('project_work_executor_changed');const config=JSON.parse(b.toString()) as RepairConfig;return preparation&&this.config.preparationTimeoutMs!==undefined?{...config,timeoutMs:this.config.preparationTimeoutMs}:config;}
  emptyCatalogReference(){
    const path=join(this.config.root,'empty-implementation-catalog.json'),bytes=canonical({schemaVersion:1,kind:'tongxu-issue-implementation-catalog',entries:[]});
    return {path,bytes,sha256:hash(bytes)};
  }
  async emptyCatalog(){const {path,bytes,sha256}=this.emptyCatalogReference();await writeFixed(path,bytes);return {path,sha256};}
  catalogs(scope:ProjectChatScope,source?:string){
    return this.store.list(scope).flatMap(d=>[...d.prior??[],d].flatMap(v=>v.catalog&&(source===undefined||v.source===source)?[v.catalog]:[]));
  }
  supplementSources(scope:ProjectChatScope){
    return this.store.list(scope).flatMap(d=>d.source&&d.catalog&&!d.stopRequested?
      [{source:d.source,title:'Issue #'+d.issue.number+' · '+d.issue.title}]:[]);
  }
  currentSources(scope:ProjectChatScope){return new Set(this.store.list(scope).flatMap(d=>d.source&&!d.stopRequested?[d.source]:[]));}
  private save(scope:ProjectChatScope,d:ProjectWorkDraft,kind:string,detail:string){d.events.push({at:now(),kind,detail});if(d.events.length>256)throw new Error('project_work_history_limit');return this.store.save(scope,d,d.revision);}
  private issueDraftRoot(scope:ProjectChatScope){
    return join(this.config.root,'issue-drafts',hash(workProjectKey(scope)));
  }
  private async issueDraftState(scope:ProjectChatScope){
    const pending=this.store.pendingIssuePublication(scope);
    const saved=this.store.issueProposal(scope,pending?.proposal);if(!saved)return null;
    const job=this.issueProposals.get(join(this.issueDraftRoot(scope),saved.id));
    const nativeCommand=job&&!job.stop?job.session?.currentCommandApproval():null;
    const state=saved.stopped?{state:'stopped',requestId:saved.id}:job?{state:'running',requestId:saved.id,...(nativeCommand?{nativeCommand}:{})}
      :await readProjectIssueDraft(join(this.issueDraftRoot(scope),saved.id),saved.id,scope.repository.fullName);
    const needsSeal=state?.state==='ready'&&!saved.body_sha256;
    return {...(state??{state:'saved'}),...(needsSeal?{needsSeal:true}:{}),requestId:saved.id,goal:saved.goal,publicationPending:!!pending,
      publicationAbandoned:this.store.issuePublicationAbandoned(scope,saved.id),publishedIssue:this.store.publishedIssueForProposal(scope,saved.id)};
  }
  private async verifiedIssueProposal(scope:ProjectChatScope,id:string){
    const saved=this.store.issueProposal(scope,id);
    const draft=saved&&await readProjectIssueDraft(join(this.issueDraftRoot(scope),id),id,scope.repository.fullName);
    if(saved?.stopped||draft?.state!=='ready'||draft.head!==saved?.head||draft.bodySha256!==saved.body_sha256||draft.originalGoal!==saved.goal||
       saved.workflow_revision&&draft.workflowRevision!==saved.workflow_revision)
      throw new Error('project_issue_draft_original_changed');
    return draft;
  }
  async beginIssuePublication(scope:ProjectChatScope,body:unknown){
    const b=body as Row;
    if(!exactKeys(b,['requestId'])||!chatId(b.requestId))throw new Error('project_issue_draft_invalid');
    await this.verify(scope);
    await this.verifiedIssueProposal(scope,b.requestId);
    this.store.beginIssuePublication(scope,b.requestId);
    return {publicationPending:true};
  }
  async abandonIssuePublication(scope:ProjectChatScope,body:unknown){
    const b=body as Row;
    if(!exactKeys(b,['requestId'])||!chatId(b.requestId))throw new Error('project_issue_draft_invalid');
    await this.verify(scope);
    this.store.abandonIssuePublication(scope,b.requestId);
    return {publicationAbandoned:true};
  }
  private issueProposalHints(scope:ProjectChatScope,body:string){
    const markers=[...body.matchAll(/<!-- tongxu-issue-proposal:([0-9a-f-]{36}) -->/g)].map(match=>match[1]!);
    const matchingBodies=this.store.matchingIssueProposals(scope,hash(body));
    return [...new Set([...markers,...matchingBodies])];
  }
  private legacyProposalIssue(scope:ProjectChatScope,draft:ProjectWorkDraft){
    const origin=this.store.issueReviewOwner(scope,draft.issue.number);
    return [draft.issue,...(origin&&origin!==draft.id?[this.store.get(scope,origin).issue]:[])].find(issue=>
      this.issueProposalHints(scope,issue.body).length);
  }
  private async associateIssue(scope:ProjectChatScope,issue:Issue,selected?:string,retained?:Issue){
    const linked=this.store.issueProposalAssociation(scope,issue.number);
    const remote=issue.githubIssue;
    if(linked){
      if((selected&&selected!==linked.proposalId)||remote?.id!==linked.issueId||issue.url!==linked.url)
        throw new Error('project_issue_proposal_association_changed');
      return true;
    }
    const pending=this.store.pendingIssuePublication(scope);
    const eligible=pending&&(!remote||(remote.authorId===null||remote.authorId===scope.account.id)&&
      Date.parse(remote.createdAt)+999>=Date.parse(pending.startedAt));
    if(retained&&(retained.number!==issue.number||retained.url!==issue.url||retained.githubIssue&&retained.githubIssue.id!==remote?.id))
      throw new Error('project_issue_proposal_association_changed');
    const retainedHints=retained?this.issueProposalHints(scope,retained.body):[];
    const hints=[...new Set([...this.issueProposalHints(scope,issue.body),...retainedHints])];
    const explicitLegacy=!!selected&&retainedHints.includes(selected)&&selected!==pending?.proposal;
    if(!explicitLegacy&&(hints.length>1||selected&&(selected!==pending?.proposal||!eligible||hints.some(id=>id!==selected))))
      throw new Error('project_issue_proposal_association_changed');
    if(eligible&&!selected)throw new Error('project_issue_proposal_association_required');
    const proposalId=selected??hints[0];
    if(!proposalId)return false;
    if(!this.store.issueProposal(scope,proposalId))throw new Error('project_issue_proposal_association_required');
    if(!remote||remote.authorId!==scope.account.id||issue.url!==`https://github.com/${scope.repository.fullName}/issues/${issue.number}`||
       pending?.proposal===proposalId&&!eligible)
      throw new Error('project_issue_proposal_association_changed');
    const draft=await this.verifiedIssueProposal(scope,proposalId);
    this.store.associateIssueProposal(scope,{proposalId,issueId:remote.id,number:issue.number,url:issue.url,authorId:remote.authorId,
      createdAt:remote.createdAt,observedBodySha256:hash(issue.body),proposalHead:draft.head,proposalBodySha256:draft.bodySha256,
      originalGoalSha256:hash(draft.originalGoal),workflowRevision:draft.workflowRevision,
      authorSession:draft.authorSession,plannerSession:draft.plannerSession},pending?.proposal===proposalId);
    return true;
  }
  async stopIssueDraft(scope:ProjectChatScope,id:string){
    if(!chatId(id))throw new Error('project_issue_draft_invalid');
    this.store.stopIssueProposal(scope,id);
    const job=this.issueProposals.get(join(this.issueDraftRoot(scope),id));
    if(job){job.stop=true;await job.session?.close();}
    return {requestId:id,stopRequested:true,originalRetained:true};
  }
  async draftIssue(scope:ProjectChatScope,body:unknown){
    const b=body as Row;
    if(!exactKeys(b,b?.sealOnly===true?['requestId','goal','sealOnly']:['requestId','goal'])||!chatId(b.requestId)||typeof b.goal!=='string'||!b.goal.trim()||b.goal.length>2048||b.goal.includes('\0'))throw new Error('project_issue_draft_invalid');
    const H=scope.repository.defaultHead;if(!H||!/^[a-f0-9]{40}$/.test(H))throw new Error('project_work_repository_commit_required');
    const root=this.issueDraftRoot(scope),directory=join(root,b.requestId),saved=this.store.issueProposal(scope,b.requestId);
    if(saved?.stopped)return {requestId:b.requestId,state:'stopped'};
    if(saved&&saved.goal!==b.goal)throw new Error('project_issue_draft_request_is_fixed');
    if(this.issueProposals.has(directory))return {requestId:b.requestId,state:'running'};
    if(await exists(directory)){
      const original=await readProjectIssueDraft(directory,b.requestId,scope.repository.fullName);
      if(saved&&original?.state==='ready'){
        if(original.head!==saved.head||original.originalGoal!==saved.goal||
           saved.workflow_revision&&original.workflowRevision!==saved.workflow_revision)
          throw new Error('project_issue_draft_original_changed');
        this.store.sealIssueProposal(scope,b.requestId,original.bodySha256);
      }
      return original;
    }
    if(b.sealOnly||saved?.body_sha256)throw new Error('project_issue_draft_original_changed');
    const workflowRevision=saved?saved.workflow_revision:this.selectedWorkflow(scope);
    if(!workflowRevision)throw new Error(saved?'project_issue_draft_original_changed':'project_issue_draft_workflow_not_adopted');
    await this.verify(scope);
    const config=await this.executor(true),preference=currentAIPreferences()?.nativeExecution??'inherit';
    const head=this.store.registerIssueProposal(scope,b.requestId,b.goal,H,workflowRevision);
    if(this.issueProposals.has(directory))return {requestId:b.requestId,state:'running'};
    const job:Job={stop:false,promise:Promise.resolve()};
    const allowed=()=>{if(!this.accepting||job.stop||this.store.issueProposal(scope,b.requestId)?.stopped!==0)throw new Error('project_work_closing');};
    const check=async()=>{allowed();await this.verify(scope);allowed();};
    allowed();this.issueProposals.set(directory,job);
    job.promise=(async()=>{
      await mkdir(root,{recursive:true,mode:0o700});
      const settings=this.store.settings(scope);
      const localPath=settings?.verified===false?undefined:settings?.repositoryPath;
      const objects=localPath?await verifyRepositoryPath(scope,localPath):await mkdtemp(join(root,'source-'));
      if(!localPath)await git(objects,['init','--bare','--quiet']);
      await ensureWorkCommit({path:objects,H:head,repository:scope.repository.fullName},this.config.owner);
      await runProjectIssueDraft(directory,{requestId:b.requestId,repository:scope.repository.fullName,head,goal:b.goal},
        config,check,allowed,session=>{job.session=session;},workflowRevision,{objects,preference});
      const draft=await readProjectIssueDraft(directory,b.requestId,scope.repository.fullName);
      if(draft?.state!=='ready')throw new Error('project_issue_draft_original_changed');
      this.store.sealIssueProposal(scope,b.requestId,draft.bodySha256);
    })().catch(()=>{/* Keep the exact prior draft attempt in place. */}).finally(()=>this.issueProposals.delete(directory));
    return {requestId:b.requestId,state:'running'};
  }
  private selectedWorkflow(scope:ProjectChatScope){
    const revision=this.workflowRevision?.(scope);
    return revision&&revision!==upstreamRevision?revision:undefined;
  }
  private workWorkflow(d:ProjectWorkDraft){
    if(d.preparation?.workflowPrompt)return d.preparation.workflowPrompt.revision;
    if(d.preparation?.preparationVersion!==undefined&&d.preparation.preparationVersion<5)return undefined;
    return d.workflowRevision===upstreamRevision?undefined:d.workflowRevision;
  }
  private requiresIssueReview(scope:ProjectChatScope,d:ProjectWorkDraft){
    if(d.issueRevisions?.some(revision=>revision.proposalSha256===d.issue.bodySha256))return true;
    if(d.preparation)return d.preparation.issueReviewRequired??(d.preparation.preparationVersion===5||
      d.preparation.workflowPrompt?.executionContract==='coding-loop-v2'||d.issueReviewRequired===true);
    return d.issueReviewRequired===true||!!this.store.issueProposalAssociation(scope,d.issue.number);
  }
  private issueReviewMaterial(scope:ProjectChatScope,d:ProjectWorkDraft):ReviewMaterial|null{
    const head=(d.issue as Row).defaultHead??d.preparation?.H;
    if(typeof head!=='string'||!/^[a-f0-9]{40}$/.test(head))return null;
    const revision=this.store.issueRevision(scope,d.issue.number,d.issue.bodySha256);
    const association=this.store.issueProposalAssociation(scope,d.issue.number);
    const work=(!association?d.issueReviewSourceWork:undefined)??this.store.issueReviewOwner(scope,d.issue.number)??d.id;
    const proposal=association&&this.store.issueProposal(scope,association.proposalId);
    if(association&&(!proposal||proposal.head!==association.proposalHead||proposal.body_sha256!==association.proposalBodySha256||
       hash(proposal.goal)!==association.originalGoalSha256))
      throw new Error('project_issue_draft_original_changed');
    const origin=work===d.id?d:this.store.get(scope,work);
    const originalGoal=proposal?.goal??origin.issueReviewGoal??origin.goal;
    // Accepted factual Issue updates have their own verified chain. Free text
    // in the goal field cannot on its own prove the requirements unchanged.
    const ownGoal=d.goal!==originalGoal&&!(association&&!d.goal.trim());
    const workflowRevision=this.workWorkflow(d)??association?.workflowRevision;
    return {work:ownGoal?d.id:work,repository:scope.repository.fullName,head,goal:ownGoal?d.goal:originalGoal,
      ...(workflowRevision&&workflowRevision!==firstCodingWorkflowRevision?{workflowRevision}:{}),...(association?{association}:{}),...(revision?{revision}:{}),
      issue:{number:d.issue.number,body:d.issue.body,bodySha256:d.issue.bodySha256,url:d.issue.url}};
  }
  private issueReviewPath(material:ReviewMaterial,kind?:ReviewExecutionKind){
    return join(this.config.root,'works',material.work,'issue-review-'+hash(canonical(kind?[material,kind]:material)));
  }
  private async legacyIssueReview(d:ProjectWorkDraft,material:ReviewMaterial,bindApproval?:(approval:IssueReviewApproval)=>void,expectedKind?:ReviewExecutionKind,display=false){
    for(const work of new Set([material.work,d.id])){
      const directory=join(this.config.root,'works',work,'issue-review-'+hash(canonical([material.issue.bodySha256,material.head])));
      if(!await exists(directory))continue;
      try{
        const original=await recordedIssueReviewMaterial(directory),expected={...material,work};
        if(original.work===work&&original.repository===expected.repository&&original.head===expected.head&&canonical(original.issue)===canonical(expected.issue)){
          const matches=canonical(original)===canonical(expected);
          const result=display?await readRecordedRequirementReview(directory,original,true):await readProjectIssueReview(directory,original,matches?bindApproval:undefined,expectedKind,true);
          if(result?.state==='returned'){
            if(matches)return result;
            // Complete old captures remain readable as originals. Their input
            // cannot supply the missing context for a new review.
            continue;
          }
        }
      }catch{/* An occupied original with unverified inputs stays pending. */}
      return {state:'pending_or_unknown' as const,issueBodySha256:d.issue.bodySha256};
    }
    return null;
  }
  private async issueReviewState(scope:ProjectChatScope,d:ProjectWorkDraft,bindApproval?:(approval:IssueReviewApproval)=>void,includeOptional=false,expectedKind?:ReviewExecutionKind,display=false){
    if(!includeOptional&&!d.issueReviewRequired&&!this.requiresIssueReview(scope,d))return null;
    if(!this.store.issueProposalAssociation(scope,d.issue.number)&&this.legacyProposalIssue(scope,d))return null;
    const material=this.issueReviewMaterial(scope,d);if(!material)return null;
    const path=this.issueReviewPath(material);
    if(this.issueReviews.has(path))return {state:'running' as const,issueBodySha256:d.issue.bodySha256};
    let proof:IssueReviewApproval|undefined;
    const capture=bindApproval?(approval:IssueReviewApproval)=>{proof=approval;}:undefined;
    const signingKind=bindApproval?(expectedKind??(await this.executor()).executionKind??'native_capture'):undefined;
    // Only the detail view can ignore reuse of an already closed process ID.
    // Several live gates check readiness without requesting an approval object.
    const read=(directory:string,kind?:ReviewExecutionKind)=>display?readRecordedRequirementReview(directory,material,true):
      readProjectIssueReview(directory,material,capture,kind,true);
    const original=await read(path,signingKind)??await this.legacyIssueReview(d,material,capture,signingKind,display);
    if(!original){
      for(const kind of ['fixture','native_capture'] as const)if(await exists(this.issueReviewPath(material,kind)))
        return {state:'pending_or_unknown' as const,issueBodySha256:material.issue.bodySha256};
    }
    if(original?.state!=='returned')return original;
    const kind=expectedKind??signingKind??(await this.executor()).executionKind??'native_capture';
    if(original.executionKind===kind){
      if(proof)bindApproval?.(proof);
      return original;
    }
    // A different mode gets a new slot only after the original exchange has ended.
    proof=undefined;
    const fresh=await read(this.issueReviewPath(material,kind),kind);
    if(!fresh)return {...original,historicalApproval:original.approved,approved:false,requiredExecutionKind:kind};
    if(fresh.state==='returned'&&fresh.executionKind!==kind)throw new Error('project_issue_review_execution_kind_changed');
    if(proof)bindApproval?.(proof);
    return {...fresh,slotKind:kind,historical:original};
  }
  private async nativeIssueReviewSource(scope:ProjectChatScope,material:ReviewMaterial,config:RepairConfig){
    if(config.executionKind==='fixture')return undefined;
    const path=this.store.settings(scope)?.repositoryPath;
    if(!path)throw new Error('project_work_repository_required');
    const objects=await verifyRepositoryPath(scope,path);
    await ensureWorkCommit({path:objects,H:material.head,repository:material.repository},
      workAuthorityProfile(this.config.owner,scope,material.issue.number));
    return {objects};
  }
  private projectReviewPeer(scope:ProjectChatScope){
    const chosen=currentAIChoice('formal_peer');
    const peer=chosen&&chosen.tool!=='codex'?chosen:currentAIChoice('verifier_impact');
    if(!isProjectReviewPeer(peer)||peer.project.repository!==scope.repository.id||peer.project.account!==scope.account.id||
       peer.project.nodeId!==scope.repository.nodeId)throw new Error('project_issue_review_second_company_required');
    const restriction=currentAIPreferences()?.nativeExecution;
    if(restriction&&restriction!=='inherit')throw new Error('project_review_native_restriction_unsupported');
    return peer;
  }
  async reviewIssue(scope:ProjectChatScope,id:string,body:unknown){
    let d=this.store.get(scope,id);const b=body as Row;
    if(!exactKeys(b,['issueBodySha256'])||b.issueBodySha256!==d.issue.bodySha256||d.stopRequested)throw new Error('project_issue_review_binding_changed');
    if(this.store.pendingIssueRevision(scope,d.issue.number)||!this.store.issueProposalAssociation(scope,d.issue.number)){
      await this.verify(scope);
      const issue=await this.readCurrentIssue(scope,d.issue.number);
      d=this.store.get(scope,id);
      if(issue.url!==d.issue.url||hash(issue.body)!==d.issue.bodySha256)throw new Error('project_issue_review_binding_changed');
      await this.associateIssue(scope,issue,undefined,this.legacyProposalIssue(scope,d));
    }
    d=this.store.get(scope,id);
    if(d.stopRequested||b.issueBodySha256!==d.issue.bodySha256)throw new Error('project_issue_review_binding_changed');
    if(!hasIssueAcceptancePlan(d.issue.body))throw new Error('project_issue_review_acceptance_plan_required');
    if(d.version===0&&!d.preparation&&!d.issueReviewRequired&&!this.store.issueProposalAssociation(scope,d.issue.number)){
      const origin=this.store.issueReviewOwner(scope,d.issue.number);
      if(origin&&origin!==id)d=this.save(scope,{...d,issueReviewRequired:true,issueReviewSourceWork:origin},'issue_review_requested',
        'Explicit review for this new work; identical Issue material may reuse the original exchange');
    }
    const material=this.issueReviewMaterial(scope,d);
    if(b.issueBodySha256!==d.issue.bodySha256||!material||d.stopRequested)throw new Error('project_issue_review_binding_changed');
    const path=this.issueReviewPath(material),previous=await this.issueReviewState(scope,d,undefined,true);
    const nextKind=previous&&'requiredExecutionKind' in previous?previous.requiredExecutionKind:undefined;
    if(previous&&!nextKind&&previous.state!=='ready_to_retry')return previous;
    const directory=nextKind?this.issueReviewPath(material,nextKind):path;
    const peer=this.projectReviewPeer(scope);
    const job:Job={stop:false,promise:Promise.resolve(),ownerWork:id};
    const admit=()=>{
      const current=this.store.get(scope,id);
      if(!this.accepting||job.stop||current.stopRequested||this.store.pendingIssueRevision(scope,d.issue.number)||
         canonical(this.issueReviewMaterial(scope,current))!==canonical(material))throw new Error('project_issue_review_binding_changed');
    };
    const verify=async()=>{
      admit();await this.verify(scope);const issue=await this.readCurrentIssue(scope,d.issue.number);
      if(issue.url!==material.issue.url||hash(issue.body)!==material.issue.bodySha256)throw new Error('project_issue_review_binding_changed');
      admit();
    };
    await verify();
    if(this.issueReviews.has(path))return {state:'running',issueBodySha256:d.issue.bodySha256};
    admit();
    const origin=this.store.get(scope,material.work);
    if(!origin.issueReviewRequired||!material.association&&origin.issueReviewGoal===undefined)
      this.save(scope,{...origin,issueReviewRequired:true,...(!material.association?{issueReviewGoal:material.goal}:{})},
        'issue_review_requested','Formal review requested for the exact Issue body and acceptance plan');
    this.issueReviews.set(path,job);
    job.promise=(async()=>{
      await mkdir(join(this.config.root,'works',material.work),{recursive:true,mode:0o700});
      const executor=await this.executor(true);
      const nativeReview=await this.nativeIssueReviewSource(scope,material,executor);
      await runProjectIssueReview(directory,material,peer,executor,verify,admit,session=>{job.session=session;},
        stop=>{job.stopPeer=stop;},undefined,undefined,nativeReview,
        control=>{job.nativeReview={kind:'issue',H:material.head,control};});
    })().catch(()=>{/* No automatic input replay after an original capture is created. */}).finally(()=>this.issueReviews.delete(path));
    return {state:'running',issueBodySha256:d.issue.bodySha256};
  }
  private async requireIssueReview(scope:ProjectChatScope,d:ProjectWorkDraft,bind=false,expectedKind?:ReviewExecutionKind){
    if(!this.requiresIssueReview(scope,d))return;
    if(!hasIssueAcceptancePlan(d.issue.body))throw new Error('project_issue_review_acceptance_plan_required');
    let approval:IssueReviewApproval|undefined;
    const review=await this.issueReviewState(scope,d,bind?value=>{approval=value;}:undefined,false,expectedKind);
    if(review?.state!=='returned'||!review.approved||expectedKind&&review.executionKind!==expectedKind||review.issueBodySha256!==d.issue.bodySha256||bind&&!approval)
      throw new Error('project_issue_review_approval_pending');
    return approval;
  }
  async implementationIssueApproval(scope:ProjectChatScope,source:string,request:ImplementationRequest,kind:ReviewExecutionKind){
    const draft=this.store.list(scope).find(d=>d.source===source&&d.requestId===request.id);
    if(!draft||!draft.catalog||draft.stopRequested||draft.issue.number!==request.issue.number||
       draft.issue.bodySha256!==request.issue.bodySha256||draft.preparation?.H!==request.workspaceRequest.candidate.H)
      throw new Error('project_issue_review_approval_pending');
    const approval=await this.requireIssueReview(scope,draft,true,kind);
    if(!approval||request.issueReviewSha256!==undefined&&approval.sha256!==request.issueReviewSha256)
      throw new Error('project_issue_review_approval_pending');
    return ()=>{
      const current=this.store.get(scope,draft.id);
      if(current.stopRequested||current.source!==source||current.requestId!==request.id||
         current.issue.bodySha256!==request.issue.bodySha256||current.preparation?.H!==draft.preparation?.H)
        throw new Error('project_issue_review_approval_pending');
      if(current.preparation?.registeredValidation&&!this.registeredStartGrant(scope,current))
        throw new Error('project_work_registered_validation_project_required');
      approval.assertCurrent();
    };
  }
  implementationIssueBasis(scope:ProjectChatScope,source:string,basis:{number:number;bodySha256:string},observed:Issue){
    const draft=this.store.list(scope).find(d=>d.source===source);
    if(!draft)return undefined;
    const shared=this.store.withIssueFacts(scope,draft);
    if(!shared.issueFacts?.length)return undefined;
    if(draft.issue.number!==basis.number||draft.issue.bodySha256!==basis.bodySha256||!matchesWorkIssue(shared,observed))return false;
    // Existing requests keep the exact Issue bytes they originally adopted.
    return {...observed,body:draft.issue.body};
  }
  async checkIssueFacts(scope:ProjectChatScope,id:string,body:unknown,accept=false){
    const input=body as {bodySha256:string};
    if(!exactKeys(input,accept?['bodySha256']:[])||accept&&!isAuthorityDigest(input.bodySha256))
      throw new Error('project_issue_facts_request_invalid');
    const work=this.store.get(scope,id);
    if(!this.accepting||work.stopRequested)throw new Error('project_work_stopped');
    if(!work.catalog||!work.source||!work.preparation?.workflowPrompt||!work.issue.githubIssue)
      throw new Error('project_issue_facts_original_required');
    if(this.store.pendingIssueRevision(scope,work.issue.number))throw new Error('project_issue_revision_publication_pending');
    await this.verify(scope);
    const live=await this.readIssue(scope,work.issue.number),shared=this.store.withIssueFacts(scope,work),previous=currentWorkIssue(shared);
    if(live.number!==work.issue.number||live.url!==work.issue.url||live.title!==work.issue.title||live.githubIssue?.id!==work.issue.githubIssue.id)
      throw new Error('project_issue_substantive_change_requires_review');
    const observedBodySha256=hash(live.body);
    if(accept&&input.bodySha256!==observedBodySha256)throw new Error('project_issue_facts_source_changed');
    if(accept&&observedBodySha256===previous.bodySha256&&shared.issueFacts?.length)return {state:'accepted',issueVersion:workIssueFactView(shared)};
    if(!live.body.startsWith(previous.body))throw new Error('project_issue_substantive_change_requires_review');
    const approval=await this.requireIssueReview(scope,work,true);
    if(!approval)throw new Error('project_issue_review_approval_pending');
    const fact=await(await this.controls(scope,work.source)).issueExecutionFact(work.source,work.requestId,scope.account.id,work.issue,approval.sha256);
    if(shared.issueFacts?.some(item=>item.fact.requestId===fact.requestId&&item.fact.resultSha256===fact.resultSha256)){
      if(observedBodySha256!==previous.bodySha256)throw new Error('project_issue_substantive_change_requires_review');
      return {state:'accepted',issueVersion:workIssueFactView(shared)};
    }
    const appendix=issueFactAppendix(fact),expected=previous.body+appendix;
    if(live.body!==previous.body&&live.body!==expected)throw new Error('project_issue_substantive_change_requires_review');
    const revision={beforeSha256:previous.bodySha256,bodySha256:hash(expected),recordedAt:now(),appendix,fact};
    if(!accept)return {state:live.body===expected?'ready':'awaiting_issue_update',appendix,revision,url:work.issue.url,
      reviewedBodySha256:work.issue.bodySha256};
    if(live.body!==expected||input.bodySha256!==revision.bodySha256)throw new Error('project_issue_facts_source_changed');
    const reread=await this.readIssue(scope,work.issue.number);
    if(reread.body!==expected||reread.number!==live.number||reread.url!==live.url||reread.title!==live.title||
       reread.githubIssue?.id!==live.githubIssue?.id)throw new Error('project_issue_facts_source_changed');
    if(!this.accepting)throw new Error('project_work_stopped');
    approval.assertCurrent();
    const saved=this.store.acceptIssueFact(scope,work,revision);
    return {state:'accepted',issueVersion:workIssueFactView(saved)};
  }
  private async issueRevisionSource(scope:ProjectChatScope,d:ProjectWorkDraft){
    if(d.catalog||d.stopRequested||d.stage==='authorizing')return null;
    const material=this.issueReviewMaterial(scope,d),review=await this.issueReviewState(scope,d);
    if(!material||review?.state!=='returned'||'requiredExecutionKind' in review)return null;
    const {correctness,minimality}=review;
    const verdicts=[correctness.exchanged.verdict,minimality.exchanged.verdict];
    if(!verdicts.includes('REWORK_REQUIRED')&&!review.unresolvedFindings||reviewNeedsOwner(review))return null;
    return {directory:this.issueReviewPath(material,'slotKind' in review?review.slotKind:undefined)+'-revision',input:issueRevisionInput(material,review)};
  }
  async reviseIssue(scope:ProjectChatScope,id:string,body:unknown){
    const d=this.store.get(scope,id),b=body as Row;
    if(!exactKeys(b,['issueBodySha256'])||b.issueBodySha256!==d.issue.bodySha256)throw new Error('project_issue_review_binding_changed');
    const source=await this.issueRevisionSource(scope,d);
    if(!source)throw new Error('project_issue_revision_rework_required');
    if(this.issueReviews.has(source.directory))return {state:'running'};
    const original=await readProjectIssueRevision(source.directory,source.input);
    if(original)return original;
    const job:Job={stop:false,promise:Promise.resolve(),ownerWork:id};
    const admit=()=>this.checkIssueRevisionWork(scope,d,job);
    const verify=async()=>{
      admit();await this.verify(scope);
      const live=await this.readIssue(scope,d.issue.number);admit();
      if(live.url!==d.issue.url||hash(live.body)!==d.issue.bodySha256)throw new Error('project_issue_revision_remote_changed');
    };
    const config=await this.executor(true);
    const restriction=currentAIPreferences()?.nativeExecution;
    await verify();
    const nativeReview=await this.nativeIssueReviewSource(scope,source.input.material,config);
    if(!nativeReview&&restriction&&restriction!=='inherit'&&config.executionKind!=='fixture')
      throw new Error('project_review_native_restriction_unsupported');
    if(this.issueReviews.has(source.directory))return {state:'running'};
    admit();
    this.issueReviews.set(source.directory,job);
    job.promise=(async()=>{
      await runProjectIssueRevision(source.directory,source.input,config,verify,admit,session=>{job.session=session;},
        nativeReview&&{...nativeReview,...(restriction&&restriction!=='inherit'?{restriction}:{})},
        control=>{job.nativeReview={kind:'issue',H:source.input.material.head,control};});
    })().catch(()=>{/* The original author request remains available for inspection. */}).finally(()=>this.issueReviews.delete(source.directory));
    return {state:'running'};
  }
  private checkIssueRevisionWork(scope:ProjectChatScope,d:ProjectWorkDraft,job?:Job){
    const current=this.store.get(scope,d.id);
    if(!this.accepting||job?.stop||current.stopRequested||current.catalog||current.stage==='authorizing'||
       current.version!==d.version||current.issue.bodySha256!==d.issue.bodySha256||current.issue.url!==d.issue.url)
      throw new Error('project_issue_review_binding_changed');
  }
  async issueRevisionConfirmation(scope:ProjectChatScope,id:string,body:unknown){
    const b=body as Row,d=this.store.get(scope,id);
    if(!exactKeys(b,['issueBodySha256','proposalSha256'])||b.issueBodySha256!==d.issue.bodySha256||!isAuthorityDigest(b.proposalSha256))
      throw new Error('project_issue_review_binding_changed');
    const source=await this.issueRevisionSource(scope,d),proposal=source&&await readProjectIssueRevision(source.directory,source.input);
    if(proposal?.state!=='ready'||proposal.bodySha256!==b.proposalSha256||this.active.has(id))
      throw new Error('project_issue_revision_original_changed');
    return {issueRevision:true,version:d.version,proposalSha256:proposal.bodySha256,previousBodySha256:d.issue.bodySha256,
      project:scope.repository.fullName,issue:'#'+d.issue.number+' '+d.issue.title,previousBody:d.issue.body,body:proposal.body};
  }
  async publishIssueRevision(scope:ProjectChatScope,id:string,binding:{version:number;proposalSha256:string;issueBodySha256?:string}){
    const d=this.store.get(scope,id);
    if(d.version!==binding.version)throw new Error('project_issue_review_binding_changed');
    await this.issueRevisionConfirmation(scope,id,{issueBodySha256:binding.issueBodySha256,proposalSha256:binding.proposalSha256});
    return this.job(scope,id,async job=>{
      const source=await this.issueRevisionSource(scope,d),proposal=source&&await readProjectIssueRevision(source.directory,source.input);
      if(!source||proposal?.state!=='ready'||proposal.bodySha256!==binding.proposalSha256)
        throw new Error('project_issue_revision_original_changed');
      const admit=()=>this.checkIssueRevisionWork(scope,d,job);
      const read=async()=>{
        await this.verify(scope);
        const live=await this.readIssue(scope,d.issue.number);admit();
        if(live.url!==d.issue.url||live.number!==d.issue.number||d.issue.githubIssue&&d.issue.githubIssue.id!==live.githubIssue?.id)
          throw new Error('project_issue_revision_remote_changed');
        return live;
      };
      const profile=workAuthorityProfile(this.config.owner,scope,d.issue.number);
      if(scope.account.id!==profile.ownerId||scope.account.id!==profile.executorId||!profile.sharedAccountApproval)
        throw new Error('project_work_owner_identity_not_configured');
      const reservation={directory:source.directory,previousBodySha256:d.issue.bodySha256,proposalSha256:proposal.bodySha256,inputSha256:proposal.inputSha256};
      const before=await read();
      if(before.body!==d.issue.body&&before.body!==proposal.body)throw new Error('project_issue_revision_remote_changed');
      admit();
      const pending=this.store.reserveIssueRevision(scope,d,reservation);
      try{
        await publishWorkIssueRevision(profile,source.directory,d.issue.body,proposal.body,async()=>(await read()).body,admit,
          effect=>this.store.dispatchIssueRevision(scope,d,pending,effect));
        const live=await read();
        if(live.body!==proposal.body)throw new Error('project_issue_revision_send_unknown');
        this.completeIssueRevision(scope,id,live,pending,source.input);
      }catch(error){
        // Another work may have read back the same publication while the
        // original request was awaiting its response.
        if(this.store.get(scope,id).issue.bodySha256!==pending.proposalSha256||
           !this.store.issueRevision(scope,d.issue.number,pending.proposalSha256))throw error;
      }
    });
  }
  private issueRevisionCloseoutProof(scope:ProjectChatScope,draft:ProjectWorkDraft,pending:PendingIssueRevision){
    return assertIssueRevisionUnsent(pending.directory,{
      repository:scope.repository.fullName,issue:draft.issue.number,previousBodySha256:pending.previousBodySha256,
      bodySha256:pending.proposalSha256,automaticResend:false
    });
  }
  async closeUnsentIssueRevision(scope:ProjectChatScope,id:string,body:unknown){
    const b=body as Row,draft=this.store.get(scope,id);
    const pending=this.store.pendingIssueRevision(scope,draft.issue.number);
    if(!exactKeys(b,['issueBodySha256','proposalSha256'])||!draft.stopRequested||pending?.work!==id||
       b.issueBodySha256!==draft.issue.bodySha256||b.issueBodySha256!==pending.value.previousBodySha256||
       b.proposalSha256!==pending.value.proposalSha256)
      throw new Error('project_issue_review_binding_changed');
    await this.verify(scope);
    const live=await this.readIssue(scope,draft.issue.number),linked=this.store.issueProposalAssociation(scope,draft.issue.number);
    if(live.number!==draft.issue.number||live.url!==draft.issue.url||
       draft.issue.githubIssue&&draft.issue.githubIssue.id!==live.githubIssue?.id||linked&&linked.issueId!==live.githubIssue?.id)
      throw new Error('project_issue_revision_remote_changed');
    this.store.closeUnsentIssueRevision(scope,draft,pending.value,()=>({
      intentSha256:this.issueRevisionCloseoutProof(scope,draft,pending.value),dispatchPossible:false,
      issue:{number:live.number,url:live.url,githubIssue:live.githubIssue??null,bodySha256:hash(live.body)}
    }));
    return {id,closedUnsent:true,originalRetained:true};
  }
  private completeIssueRevision(scope:ProjectChatScope,id:string,live:Issue,pending:PendingIssueRevision,
    reports:Pick<IssueRevisionContext,'correctness'|'minimality'|'unresolvedFindings'>){
    const current=this.store.get(scope,id);
    if(current.issue.bodySha256===pending.proposalSha256&&this.store.issueRevision(scope,live.number,pending.proposalSha256))return;
    if(current.issue.bodySha256!==pending.previousBodySha256||live.url!==current.issue.url||live.number!==current.issue.number||
       hash(live.body)!==pending.proposalSha256||current.issue.githubIssue&&current.issue.githubIssue.id!==live.githubIssue?.id)
      throw new Error('project_issue_revision_original_changed');
    const revision={previousBody:current.issue.body,previousBodySha256:pending.previousBodySha256,
      proposalSha256:pending.proposalSha256,correctness:reports.correctness,minimality:reports.minimality,
      ...(reports.unresolvedFindings?{unresolvedFindings:reports.unresolvedFindings}:{})};
    this.store.finishIssueRevision(scope,{...current,issueReviewRequired:true,issueRevisions:[...(current.issueRevisions??[]),revision],
      issue:{...live,bodySha256:pending.proposalSha256},currentCheck:undefined,checking:undefined,stage:'needs_input',problem:current.stopRequested?'project_work_stopped':null,
      events:[...current.events,{at:now(),kind:'issue_revision_observed',detail:'Read back the exact author revision. Both Issue reviewers must verify and exchange on this body.'}]},pending);
  }
  private async readCurrentIssue(scope:ProjectChatScope,number:number){
    const live=await this.readIssue(scope,number),pending=this.store.pendingIssueRevision(scope,number);
    const linked=this.store.issueProposalAssociation(scope,number);
    if(linked&&(linked.issueId!==live.githubIssue?.id||linked.url!==live.url||linked.number!==live.number))
      throw new Error('project_issue_proposal_association_changed');
    if(!pending){
      await this.recoverLegacyIssuePublication(scope,live);
      return live;
    }
    const {work,value}=pending,draft=this.store.get(scope,work);
    const input=await this.readPendingIssueRevision(scope,draft,live,value);
    this.completeIssueRevision(scope,work,live,value,input);
    return live;
  }
  private async recoverLegacyIssuePublication(scope:ProjectChatScope,live:Issue){
    const work=this.store.issueReviewOwner(scope,live.number);
    if(!work)return;
    const draft=this.store.get(scope,work),head=draft.issue.defaultHead??draft.preparation?.H;
    const review=join(this.config.root,'works',work,'issue-review-'+hash(canonical([draft.issue.bodySha256,head])));
    const directory=review+'-revision',intentPath=join(directory,'publish-intent.json');
    if(!await exists(intentPath))return;
    const bytes=await regular(intentPath),intent=JSON.parse(bytes.toString()),proposalSha256=intent.bodySha256;
    if(this.store.issueRevision(scope,live.number,proposalSha256))return;
    if(!isAuthorityDigest(proposalSha256)||bytes.toString()!==canonical({
      repository:scope.repository.fullName,issue:live.number,previousBodySha256:draft.issue.bodySha256,bodySha256:proposalSha256,automaticResend:false
    }))throw new Error('project_issue_revision_original_changed');
    const pending={directory,previousBodySha256:draft.issue.bodySha256,proposalSha256};
    const input=await this.readPendingIssueRevision(scope,draft,live,pending);
    if(this.store.issueRevision(scope,live.number,proposalSha256))return;
    this.store.reserveIssueRevision(scope,draft,pending);
    this.completeIssueRevision(scope,work,live,pending,input);
  }
  private async readPendingIssueRevision(scope:ProjectChatScope,draft:ProjectWorkDraft,live:Issue,pending:PendingIssueRevision){
    if(hash(live.body)!==pending.proposalSha256)throw new Error('project_issue_revision_publication_pending');
    if(live.number!==draft.issue.number||live.url!==draft.issue.url||
       draft.issue.githubIssue&&draft.issue.githubIssue.id!==live.githubIssue?.id||
       draft.issue.bodySha256!==pending.previousBodySha256)
      throw new Error('project_issue_revision_original_changed');
    const work=[draft.id,draft.issueReviewSourceWork,this.store.issueReviewOwner(scope,draft.issue.number)].filter(Boolean);
    const review=pending.directory.slice(0,-'-revision'.length),head=draft.issue.defaultHead??draft.preparation?.H;
    const originalWork=work.find(id=>{
      const prefix=join(this.config.root,'works',id!,'issue-review-');
      return review.startsWith(prefix)&&isAuthorityDigest(review.slice(prefix.length));
    });
    if(!originalWork||!head||pending.directory!==review+'-revision')
      throw new Error('project_issue_revision_original_changed');
    const legacy=join(this.config.root,'works',originalWork,'issue-review-'+hash(canonical([pending.previousBodySha256,head])));
    const intent=join(pending.directory,'publish-intent.json');
    if(await exists(intent))issueRevisionIntentKind((await regular(intent)).toString(),{
      repository:scope.repository.fullName,issue:live.number,previousBodySha256:pending.previousBodySha256,
      bodySha256:pending.proposalSha256,automaticResend:false
    });
    const material=await recordedIssueReviewMaterial(review);
    if(review!==legacy&&![this.issueReviewPath(material),this.issueReviewPath(material,'fixture'),this.issueReviewPath(material,'native_capture')].includes(review)||
       material.work!==originalWork||material.repository!==scope.repository.fullName||material.head!==head||
       canonical(material.issue)!==canonical({number:draft.issue.number,body:draft.issue.body,bodySha256:pending.previousBodySha256,url:draft.issue.url}))
      throw new Error('project_issue_revision_original_changed');
    const result=await readProjectIssueReview(review,material,undefined,undefined,true);
    if(result?.state!=='returned')throw new Error('project_issue_revision_original_changed');
    const input=issueRevisionInput(material,result);
    const proposal=await readProjectIssueRevision(pending.directory,input);
    if(proposal?.state!=='ready'||proposal.body!==live.body||pending.inputSha256!==undefined&&proposal.inputSha256!==pending.inputSha256)
      throw new Error('project_issue_revision_original_changed');
    return input;
  }
  async settings(scope:ProjectChatScope,body:unknown){
    if(!exactKeys(body,['repositoryPath'])||typeof (body as Row).repositoryPath!=='string'||(body as Row).repositoryPath.length>4096||(body as Row).repositoryPath.includes('\0'))throw new Error('project_work_settings_invalid');await this.verify(scope);
    try{const repositoryPath=await verifyRepositoryPath(scope,(body as Row).repositoryPath);this.store.setSettings(scope,{repositoryPath,verified:true,problem:null});return {repositoryPath,saved:true};}
    catch(e){this.store.setSettings(scope,{repositoryPath:(body as Row).repositoryPath,verified:false,problem:problem(e)});throw e;}
  }
  recordActionProblem(scope:ProjectChatScope,id:string,version:number,value:string|null){const d=this.store.get(scope,id);if(d.version!==version)return;this.save(scope,{...d,problem:value},value?'action_failed':'owner_confirmation_requested',value??'Local Owner window requested; not an approval');}
  async create(scope:ProjectChatScope,b:Row){
    if(!exactKeys(b,['requestId','conversationId','issueNumber','goal','newWork',...(b.issueProposalId===undefined?[]:['issueProposalId'])])||
       !chatId(b.requestId)||!chatId(b.conversationId)||!Number.isSafeInteger(b.issueNumber)||b.issueNumber<1||typeof b.goal!=='string'||
       b.goal.length>2048||b.goal.includes('\0')||typeof b.newWork!=='boolean'||b.issueProposalId!==undefined&&!chatId(b.issueProposalId))
      throw new Error('project_work_draft_invalid');
    await this.verify(scope);
    let previous:ProjectWorkDraft|undefined;
    try{previous=this.store.get(scope,b.requestId);if(previous.issue.number!==b.issueNumber||previous.conversationId!==b.conversationId||previous.goal!==b.goal&&!this.store.issueProposalAssociation(scope,b.issueNumber))throw new Error('project_work_id_is_fixed');}catch(e){if((e as Error).message!=='project_work_outside_project')throw e;}
    previous??=b.newWork?undefined:this.store.list(scope).find(d=>d.issue.number===b.issueNumber);
    const legacy=previous&&!this.store.issueProposalAssociation(scope,b.issueNumber)?this.legacyProposalIssue(scope,previous):undefined;
    const mustRead=b.issueProposalId||this.store.pendingIssuePublication(scope)||this.store.pendingIssueRevision(scope,b.issueNumber)||legacy;
    if(previous&&!mustRead)return previous;
    let issue:Issue={number:b.issueNumber,title:'Issue #'+b.issueNumber,body:'',url:`https://github.com/${scope.repository.fullName}/issues/${b.issueNumber}`},failure:string|null=null;
    try{issue=await this.readCurrentIssue(scope,b.issueNumber);}
    catch(e){
      if(mustRead||this.store.issueReviewOwner(scope,b.issueNumber)||this.store.issueProposalAssociation(scope,b.issueNumber))throw e;
      failure=problem(e);
    }
    if(issue.number!==b.issueNumber)throw new Error('project_issue_proposal_association_changed');
    const linked=!failure&&await this.associateIssue(scope,issue,b.issueProposalId,legacy);
    if(previous)return this.store.get(scope,previous.id);
    const at=now(),bodySha256=hash(issue.body);
    // The association identifies the requirements and their review history.
    // New execution takes its own version from the project's adopted default.
    const workflowRevision=this.selectedWorkflow(scope)??upstreamRevision;
    return this.store.create(scope,{id:b.requestId,conversationId:b.conversationId,issue:{...issue,bodySha256},goal:linked?
      this.store.issueProposal(scope,this.store.issueProposalAssociation(scope,b.issueNumber)!.proposalId)?.goal??b.goal:b.goal,
      workflowRevision,
      ...(linked?{issueReviewRequired:true as const}:{}),createdAt:at,updatedAt:at,revision:0,version:0,requestId:randomUUID(),stage:failure?'needs_input':'draft',problem:failure,events:[{at,kind:'draft_saved',detail:'Saved without model input or implementation'}]},!b.newWork);
  }
  private async preparationEnded(prepared:NonNullable<ProjectWorkDraft['preparation']>){
    if(processState(prepared.pid)!=='ended')return false;
    const native=join(prepared.directory,'native');
    if(!await exists(native))return true;
    try{
      const {pid}=JSON.parse((await regular(join(native,'process.json'),4096)).toString());
      const exit=JSON.parse((await regular(join(native,'exit.json'),4096)).toString());
      if(processState(pid)!=='ended'||!(Number.isInteger(exit.code)||typeof exit.signal==='string')||
         !Number.isFinite(Date.parse(exit.at)))return false;
      process.kill(-pid,0);
      return false;
    }catch(error){return (error as NodeJS.ErrnoException).code==='ESRCH';}
  }
  private async recover(scope:ProjectChatScope,d:ProjectWorkDraft){
    if(d.stage!=='preparing'||this.active.has(d.id))return d;
    const prepared=d.preparation as Row|undefined;if(!prepared)return this.save(scope,{...d,stage:'needs_input',problem:'project_work_preparation_interrupted'},'preparation_interrupted','No native preparation was registered');
    try{
      const result=await readWorkProposal(prepared.directory,sourceFor(scope,d));return this.save(scope,{...d,preparation:{...d.preparation!,...result},stage:result.ready?'prepared':'needs_input',problem:result.ready?null:result.validationProblem??'project_work_requirements_need_clarification'},'preparation_recovered','Read original complete preparation; no new model input');
    }catch{}
    if(!await this.preparationEnded(d.preparation!))return {...d,problem:'project_work_preparation_active_or_unknown'};
    return this.save(scope,{...d,stage:'needs_input',problem:'project_work_preparation_interrupted'},'preparation_interrupted','Original incomplete preparation retained; a new version requires an explicit action');
  }
  async state(scope:ProjectChatScope){
    const works=[];for(const d of this.store.list(scope))works.push(await this.recover(scope,d));
    const entries=await Promise.all(works.map(async work=>{
      if(!work.catalog||!work.source)return {requests:[]};
      try{
        const state=await(await this.controls(scope,work.source)).state(work.source);
        return {requests:state.find(entry=>entry.id===work.source)?.requests??[]};
      }catch(error){return {requests:[],problem:problem(error)};}
    }));
    const development=this.activeDevelopment(scope);
    return {available:true,settings:this.store.settings(scope),issueProposal:await this.issueDraftState(scope),issueDraftAvailable:!!this.selectedWorkflow(scope),development:development&&{issue:development.issue,expiresAt:development.expiresAt},works:works.map((d,index)=>{
      const {requests,problem:sourceProblem}=entries[index]!,root=requests.find(r=>r.id===d.requestId);
      const execution=d.projectDevelopment&&root?requests.findLast(r=>r.logicalOwner===root.task&&r.status!=='cancelled_unstarted'):root;
      const material=this.requiresIssueReview(scope,d)?this.issueReviewMaterial(scope,d):null;
      const path=material&&this.issueReviewPath(material);
      const review=material&&path&&(this.issueReviews.get(path)??[path,this.issueReviewPath(material,'fixture'),this.issueReviewPath(material,'native_capture')].map(p=>this.issueReviews.get(p+'-revision')).find(Boolean));
      const ownsReview=[...this.issueReviews?.values()??[]].some(job=>job.ownerWork===d.id);
      return {id:d.id,issue:{number:d.issue.number,title:d.issue.title,url:d.issue.url},conversationId:d.conversationId,version:d.version,stage:d.stage,problem:sourceProblem??d.problem,hasImplementation:!!d.catalog,stopRequested:!!d.stopRequested,delivery:d.delivery,createdAt:d.createdAt,updatedAt:d.updatedAt,active:this.active.has(d.id),issueReviewActive:!!review||ownsReview,ownsIssueReview:ownsReview,execution:execution??null};
    }),supported:'Registered Docker Node validation; separate result branch; no automatic merge',newModelInputs:0};
  }
  async detail(scope:ProjectChatScope,id:string){
    const draft=await this.recover(scope,this.store.get(scope,id));
    let result=draft.catalog?await this.implementationState(scope,draft):null;
    const legacy=this.store.issueProposalAssociation(scope,draft.issue.number)?undefined:this.legacyProposalIssue(scope,draft);
    const issueProposalChoices=legacy?this.issueProposalHints(scope,legacy.body).flatMap(id=>{
      const draft=this.store.issueProposal(scope,id);
      return draft?[{id,goal:draft.goal}]:[];
    }):[];
    const diagnostic=async(d:ProjectWorkDraft)=>d.preparation&&!d.preparation.proposal?readWorkPreparationDiagnostic(d.preparation.directory,sourceFor(scope,d)):null;
    const review=await this.issueReviewState(scope,draft,undefined,false,undefined,true);
    const revisionSource=review?.state==='returned'&&!review.approved?await this.issueRevisionSource(scope,draft):null;
    const issueRevision=revisionSource?(this.issueReviews.has(revisionSource.directory)?{state:'running' as const}:
      await readProjectIssueRevision(revisionSource.directory,revisionSource.input)):null;
    let issueRevisionCloseout:{issueBodySha256:string;proposalSha256:string}|null=null;
    if(draft.stopRequested){
      const pending=this.store.pendingIssueRevision(scope,draft.issue.number);
      if(pending?.work===id&&pending.value.previousBodySha256===draft.issue.bodySha256){
        try{
          this.issueRevisionCloseoutProof(scope,draft,pending.value);
          issueRevisionCloseout={issueBodySha256:pending.value.previousBodySha256,proposalSha256:pending.value.proposalSha256};
        }catch{/* Possible sends and unverifiable originals stay readback-only. */}
      }
    }
    let billing:{route:string;serviceOrigin?:string;needsConfirmation?:boolean}|null=null;
    let validationProblem:string|null=null,fileScopedProblem:string|null=null,preparationModes:{files:boolean;project:boolean}|null=null;
    if(draft.preparation?.proposal&&!draft.catalog){try{
      const verified=await this.readPreparation(scope,draft);
      validationProblem=verified.validationProblem??null;fileScopedProblem=verified.fileScopedProblem??null;
      preparationModes={files:verified.ready&&!fileScopedProblem,project:verified.ready&&!!(verified.workflowPrompt||verified.nativeProjectScope)&&
        (!verified.registeredValidation||!!draft.currentCheck)&&(!draft.restart||!!draft.restart.predecessor.project)};
      if(draft.currentCheck){
        const current=assertWorkCurrent(draft.currentCheck,this.currentBinding(draft));
        if(current.codexApiAccount){
          const fee=this.store.apiFeePreview(scope,this.activeDevelopment(scope),current.codexApiAccount,current.expiresAt);
          billing={route:'api',serviceOrigin:fee.account.serviceOrigin,needsConfirmation:fee.needsConfirmation};
        }else billing={route:current.accountRoute};
      }
    }catch{/* A missing or expired observation cannot establish the billing route. */}}
    const history=[];for(const previous of draft.prior??[]){const old={...draft,...previous,issueFacts:previous.issueFacts};history.push({version:previous.version,delivery:previous.delivery,issueVersion:workIssueFactView(old),execution:previous.catalog?await this.implementationState(scope,old):null,preparationDiagnostic:await diagnostic(old)});}
    let validationFailure=null,validationRecovery=null;
    if(draft.catalog&&draft.source&&result?.requests.length){
      const controls=await this.controls(scope,draft.source),request=await controls.validationRequest(draft.source,draft.requestId);
      validationFailure=await controls.validationState(draft.source,request);
      if(!validationFailure)validationRecovery=await controls.validationRecovery(draft.source,request);
      if(validationFailure||validationRecovery){
        // The original controller can finish while the evidence is being read.
        // Pair a newly available proof with the corresponding queue snapshot.
        let latest=result.requests.findLast(r=>r.status!=='cancelled_unstarted');
        if(latest?.id!==request||latest.controllerActive||
           validationFailure&&latest.phase!=='validation_failed'||validationRecovery&&!latest.validationCorrectionRegistered){
          result=await this.implementationState(scope,draft);
          latest=result.requests.findLast(r=>r.status!=='cancelled_unstarted');
        }
        if(!latest||latest.id!==request||latest.phase==='returned')validationFailure=validationRecovery=null;
        else if(latest.validationCorrectionRegistered)validationFailure=null;
      }
    }
    const resultStatus=this.resultStatus(draft,result),preview=resultStatus.current?this.integrationInput(scope,draft,result):null;
    const integrationValidation=preview?await readWorkIntegrationValidation(this.integrationDirectory(draft,preview),preview):null;
    const integrationReview=preview&&integrationValidation?.state==='tested'?
      await this.integrationReviewState(draft,preview,integrationValidation):null;
    const formalCriteria=resultStatus.current?result?.reports.find(report=>report.id===resultStatus.latest?.requestId)?.formalCriteria as WorkIntegrationCriteria|undefined:undefined;
    const integrationHistory=[];
    if(preview?.criteria){
      for(const old of result?.reports??[]){
        if(old.id===preview.criteria.requestId||implementationResultHead(old)!==preview.H)continue;
        const {criteria:_,...gitInput}=preview,criteria=this.integrationCriteria(result,old.id);
        const source={...gitInput,...(criteria?{criteria}:{})};
        const validation=await readWorkIntegrationValidation(this.integrationDirectory(draft,source),source);
        if(!validation)continue;
        const tested=validation.state==='tested';
        integrationHistory.push({source,validation,
          ...(tested?{review:await this.integrationReviewState(draft,source,validation),
            explanation:await this.readExplanation(draft,validation.H,source)}:{})});
      }
    }
    const factWork=this.store.withIssueFacts(scope,draft);
    const explanationTarget=integrationValidation?.state==='tested'?preview:null;
    const explanationHead=integrationValidation?.state==='tested'?integrationValidation.H:draft.delivery?.H;
    const clarification=!explanationTarget&&resultStatus.latest?.status==='no_change'?resultStatus.latest.requestId:undefined;
    const directCriteria=explanationTarget?undefined:formalCriteria;
    const explanationHistory=[];
    if(draft.delivery?.status==='received'){
      for(const report of result?.reports??[]){
        const H=implementationResultHead(report);
        if(!H||report.tests?.passed!==true)continue;
        const oldClarification=report.status==='no_change'?report.id as string:undefined;
        const archived=(!resultStatus.current||report.id!==resultStatus.latest?.requestId||explanationTarget)&&report.formalCriteria
          ?await this.readExplanation(factWork,H,null,oldClarification,report.formalCriteria):null;
        if(archived?.state==='returned')explanationHistory.push({requestId:report.id,explanation:archived});
        // Legacy direct captures remain readable using their original input.
        if(formalCriteria||archived||!resultStatus.current||report.id!==resultStatus.latest?.requestId){
          const legacy=await this.readExplanation(factWork,H,null,oldClarification);
          if(legacy?.state==='returned')explanationHistory.push({requestId:report.id,explanation:legacy});
        }
      }
    }
    if(!explanationTarget&&explanationHead&&directCriteria&&factWork.issueFacts?.length){
      for(let n=0;n<factWork.issueFacts.length;n++){
        const before={...draft,issueFacts:factWork.issueFacts.slice(0,n)},original=await this.readExplanation(before,explanationHead,null,clarification,directCriteria);
        if(original?.state==='returned')explanationHistory.push({requestId:directCriteria.requestId,issueBodySha256:currentWorkIssue(before).bodySha256,explanation:original});
      }
    }
    const canPrepareRegisteredValidation=review?.state==='returned'&&review.approved&&!!this.workWorkflow(draft)&&
      !draft.stopRequested&&!draft.catalog&&!draft.restart&&draft.stage!=='prepared'&&draft.stage!=='authorizing'&&
      (!!this.activeDevelopment(scope)||hasRegisteredIssueTest(draft.issue.body)||
        this.config.projectTests?.some(test=>test.repository.toLowerCase()===scope.repository.fullName.toLowerCase())===true);
    const reviewCommands=draft.stopRequested?[]:this.commandJobs().flatMap(job=>{
      const review=job.ownerWork===draft.id&&!job.stop?job.nativeReview:undefined;
      const command=review?.control.current();
      return review&&command?[{kind:review.kind,H:review.H,...command}]:[];
    });
    return {draft:{...draft,issueReviewRequired:this.requiresIssueReview(scope,draft)?true as const:undefined},execution:result,history,validationProblem,fileScopedProblem,preparationModes,canPrepareRegisteredValidation,issueAcceptancePlan:hasIssueAcceptancePlan(draft.issue.body),issueReview:review,issueRevision,issueRevisionCloseout,canReviseIssue:!!revisionSource,issueProposalChoices,
      billing,ownsIssueReview:[...this.issueReviews.values()].some(job=>job.ownerWork===id),
      ...(reviewCommands.length?{reviewCommands}:{}),
      ownsExplanation:[...this.explanations.values()].some(job=>job.ownerWork===draft.id&&!job.stop),
      issueVersion:workIssueFactView(factWork),canCheckIssueFacts:!!draft.catalog&&!!draft.preparation?.workflowPrompt&&!!draft.issue.githubIssue&&!draft.stopRequested,
      resultStatus,formalCriteria,...(explanationHistory.length?{explanationHistory}:{}),
      ...(draft.preparation&&scope.repository.defaultHead?{startingCommit:{H0:draft.preparation.H,current:scope.repository.defaultHead,target:scope.repository.defaultBranch}}:{}),
      ...(preview?{integrationSource:preview,integrationPreview:await readWorkIntegrationPreview(this.integrationDirectory(draft,preview),preview),
        integrationValidation,integrationReview,integrationHistory}:{}),
      ...(explanationHead&&resultStatus.current?{explanationHead,explanation:this.explanations.has(this.explanationDirectory(factWork,explanationHead,explanationTarget,clarification,directCriteria))
        ?{state:'running',H:explanationHead}
        :await this.readExplanation(factWork,explanationHead,explanationTarget,clarification,directCriteria)}:{}),
      preparationDiagnostic:await diagnostic(draft),validationFailure,validationRecovery,
      firstInputContinuation:draft.source&&resultStatus.latest?{requestId:resultStatus.latest.requestId,
        ...await(await this.controls(scope,draft.source)).firstInputContinuation(draft.source,resultStatus.latest.requestId)}:null,newModelInputs:0};
  }
  private integrationCriteria(result:Awaited<ReturnType<ProjectWork['implementationState']>>|null,requestId?:string){
    const report=result?.reports.find(row=>row.id===requestId);
    return report?.effectiveRequirements&&report.tests?.passed===true?{
      requestId:report.id,testPlanSha256:report.tests.testPlanSha256,requirements:report.effectiveRequirements
    }:undefined;
  }
  private integrationInput(scope:ProjectChatScope,d:ProjectWorkDraft,result?:Awaited<ReturnType<ProjectWork['implementationState']>>|null):WorkIntegrationPreviewInput|null{
    const H0=d.preparation?.H,H=d.delivery?.H,B=scope.repository.defaultHead,target=scope.repository.defaultBranch;
    if(!H0||!H||!B||!target||B===H0||d.delivery?.status!=='received')return null;
    const criteria=result?this.integrationCriteria(result,this.resultStatus(d,result).latest?.requestId):undefined;
    return {repository:scope.repository.fullName,target,H0,H,B,...(criteria?{criteria}:{})};
  }
  private integrationDirectory(d:ProjectWorkDraft,input:WorkIntegrationPreviewInput){
    return join(this.directory(d),'integration-preview-'+hash(canonical(input)).slice(0,32));
  }
  private async checkIntegrationSource(scope:ProjectChatScope,d:ProjectWorkDraft,input:IntegrationTarget){
    const issue=await this.readIssue(scope,d.issue.number);
    if(issue.defaultBranch!==input.target||issue.defaultHead!==input.B||!matchesWorkIssue(this.store.withIssueFacts(scope,d),issue))
      throw new Error('project_work_integration_preview_changed');
  }
  async formalReviewBinding(work:Awaited<ReturnType<ProjectWork['detail']>>,candidate:Pick<FormalCandidate,'repository'|'H'|'B'|'target'>):Promise<FormalCombinationBinding|null>{
    const {draft,resultStatus,formalCriteria:criteria,integrationValidation:combined,integrationSource,integrationPreview:preview}=work;
    const H0=draft.preparation?.H;
    if(!resultStatus.current||!criteria||!H0)return null;
    const base={workId:draft.id,version:draft.version,issueBodySha256:draft.issue.bodySha256,H:candidate.H,criteria};
    const currentBase=integrationSource?.repository===candidate.repository&&integrationSource.B===candidate.B&&integrationSource.target===candidate.target;
    if(currentBase&&combined?.state==='tested'&&combined.H===candidate.H)
      return {...base,source:integrationSource,integration:{tree:combined.T,evidenceSha256:hash(canonical(combined))}};
    if(draft.delivery?.H!==candidate.H)return null;
    if(candidate.B!==H0){
      if(!currentBase||preview?.state!=='clean'||preview.tree!==await gitReadOnly(draft.delivery.workspace,['rev-parse',candidate.H+'^{tree}']))return null;
      return {...base,kind:'direct',source:integrationSource,integration:{tree:preview.tree,evidenceSha256:hash(canonical(preview))}};
    }
    return {...base,kind:'direct',source:{repository:candidate.repository,H0,H:candidate.H,B:candidate.B,target:candidate.target}};
  }
  async formalCandidateLinks(scope:ProjectChatScope,work:Awaited<ReturnType<ProjectWork['detail']>>){
    const {draft,formalCriteria}=work,H=draft.delivery?.H;
    if(!work.resultStatus.current||!draft.source||!H||!formalCriteria)return [];
    const producers=work.execution?.reports.filter(row=>row.status==='completed'&&row.H1===H).map(row=>row.id)??[];
    return (await this.controls(scope,draft.source)).formalCandidateLinks(draft.source,[formalCriteria.requestId,...producers],H);
  }
  storedDeliveryScope(work:FormalProjectWork,repository:string){
    const scope=this.store.cleanupScope(work.account,work.repository,work.id);
    if(scope.repository.nodeId!==work.nodeId||scope.repository.fullName!==repository.toLowerCase())
      throw new Error('formal_original_project_work_changed');
    return {...scope,repository:{...scope.repository,fullName:repository}};
  }
  async storedDeliveryCheckpoint(scope:ProjectChatScope,work:FormalProjectWork,binding:FormalCombinationBinding):Promise<(()=>void)&{test?:FormalWorkTest;stores?:string[]}>{
    const draft=this.store.get(scope,work.id),controls=await this.controls(scope,work.target.source);
    if(binding.workId!==work.id||draft.source!==work.target.source||draft.requestId!==work.target.requestId||
       !await controls.matchesOriginalTarget(work.target))
      throw new Error('formal_original_project_work_changed');
    return this.checkFormalCombination(scope,binding,true);
  }
  storedDeliveryCatalog(scope:ProjectChatScope,id:string){
    const draft=this.store.get(scope,id);
    if(!draft.catalog||!draft.source)throw new Error('formal_original_project_work_changed');
    return draft.catalog;
  }
  storedSharedMembers(scope:ProjectChatScope,binding:FormalCombinationBinding){
    return (binding.shared?.members??[]).map(member=>{
      const work=this.store.get(scope,member.workId);
      if(work.version!==member.version||work.issue.bodySha256!==member.issueBodySha256||work.source!==member.result.source||
         work.requestId!==member.result.root||!work.catalog)throw new Error('project_shared_supplement_binding_changed');
      return {issue:work.issue,catalog:work.catalog};
    });
  }
  async recoverFormalCombination(scope:ProjectChatScope,work:FormalProjectWork,candidate:FormalCandidate,issue:{number:number;url:string;body:string},testPlanSha256?:string):Promise<FormalCombinationBinding|null>{
    const d=this.store.get(scope,work.id),delivery=d.delivery,H0=d.preparation?.H;
    if(work.account!==scope.account.id||work.repository!==scope.repository.id||work.nodeId!==scope.repository.nodeId||
       candidate.repository!==scope.repository.fullName||d.issue.number!==issue.number||d.issue.url!==issue.url||
       d.issue.bodySha256!==hash(issue.body)||d.source!==work.target.source||d.requestId!==work.target.requestId||
       delivery?.status!=='received'||!H0)throw new Error('formal_original_project_work_changed');
    const controls=await this.controls(scope,work.target.source);
    if(!await controls.matchesOriginalTarget(work.target))
      throw new Error('formal_original_project_work_changed');
    const source={repository:candidate.repository,H0,H:delivery.H,B:candidate.B,target:candidate.target};
    if(delivery.H===candidate.H){
      if(!testPlanSha256)return null;
      const reports=(await this.implementationState(scope,d)).reports;
      // A legacy direct review did not freeze a supplemental requirement.
      // Only an original, unamended receipt and matching plan can recover it.
      const original=reports.find(r=>implementationResultHead(r)===source.H&&!r.effectiveRequirements&&r.formalCriteria);
      if(original?.formalCriteria?.testPlanSha256!==testPlanSha256)throw new Error('formal_original_project_work_changed');
      return {workId:d.id,version:d.version,issueBodySha256:d.issue.bodySha256,source,H:candidate.H,kind:'direct',criteria:original.formalCriteria};
    }
    // Locate the original evidence using its saved Git coordinates, even
    // after the default target or effective criteria advance.
    const proof=await readWorkIntegrationValidation(this.integrationDirectory(d,source),source);
    if(proof?.state!=='tested'||proof.H!==candidate.H)throw new Error('formal_original_project_work_changed');
    return {workId:d.id,version:d.version,issueBodySha256:d.issue.bodySha256,source,H:proof.H};
  }
  async checkFormalCombination(scope:ProjectChatScope,binding:FormalCombinationBinding,readTest=false,supplement?:PublishedSupplementCheck){
    if(binding.shared){
      if(supplement)throw new Error('project_shared_supplement_binding_changed');
      const {check,test,stores}=await this.checkedSharedIntegration(scope,binding);
      return Object.assign(check,{stores,preparations:this.store.databasePath,...(readTest?{test}:{})});
    }
    const {workId,version,issueBodySha256,source,H,kind,integration}=binding;
    const work=()=>{
      const d=this.store.get(scope,workId);
      if(!this.accepting||d.stopRequested||d.version!==version||d.issue.bodySha256!==issueBodySha256||
         d.delivery?.status!=='received'||d.delivery.H!==source.H||d.preparation?.H!==source.H0||
         scope.repository.fullName!==source.repository)throw new Error('formal_original_project_work_changed');
      return d;
    };
    const d=work();
    if(!d.source)throw new Error('formal_original_project_work_changed');
    const controls=await this.controls(scope,d.source);
    const draftCheckpoint=this.store.deliveryCheckpoint(scope,workId,d),checkpoint=controls.formalCriteriaCheckpoint(d.source);
    const directory=this.integrationDirectory(d,source),equivalent=kind==='direct'&&source.B!==source.H0;
    if(equivalent&&!integration)throw new Error('project_work_integration_review_evidence_required');
    const materialCheckpoint=integration?integrationOriginals(directory,!equivalent):undefined;
    const proof=kind==='direct'?null:await readWorkIntegrationValidation(directory,source);
    if(kind==='direct'?H!==source.H:proof?.state!=='tested'||proof.H!==H)
      throw new Error('formal_original_project_work_changed');
    if(integration){
      const evidence=equivalent?await readWorkIntegrationPreview(directory,source):proof;
      const tree=evidence?.state==='clean'?evidence.tree:evidence?.state==='tested'?evidence.T:null;
      if(tree!==integration.tree||hash(canonical(evidence))!==integration.evidenceSha256||
         equivalent&&tree!==await gitReadOnly(d.delivery!.workspace,['rev-parse',H+'^{tree}']))
        throw new Error('project_work_integration_review_evidence_changed');
    }
    let result=await this.implementationState(scope,d);
    if(supplement){
      const predecessor=await controls.formalHandoffPredecessor(d.source,d.requestId,supplement);
      const requests=result.requests.filter(row=>row.status!=='cancelled_unstarted');
      if(requests.at(-1)?.id!==supplement.requestId||requests.at(-2)?.id!==predecessor)
        throw new Error('formal_original_project_work_changed');
      // Read the receipt that admitted this exact handoff. The normal work
      // projection continues to show the pending continuation as latest.
      result={...result,requests:requests.slice(0,-1)};
    }
    const status=this.resultStatus(d,result);
    const current=result.reports.find(report=>report.id===status.latest?.requestId)?.formalCriteria as WorkIntegrationCriteria|undefined;
    const frozen=formalWorkCriteria(binding);
    const original=result.reports.find(report=>implementationResultHead(report)===source.H&&report.formalCriteria&&
      (frozen?canonical(report.formalCriteria)===canonical(frozen):!report.effectiveRequirements&&
        report.formalCriteria.testPlanSha256===(proof?.state==='tested'?proof.tests.testPlanSha256:null)));
    if(!status.current||!current||!original||
       proof?.state==='tested'&&proof.tests.testPlanSha256!==original.formalCriteria.testPlanSha256||
       source.criteria&&canonical(source.criteria)!==canonical(original.formalCriteria))
      throw new Error('formal_original_project_work_changed');
    const issue=await this.readIssue(scope,d.issue.number);
    if(!matchesWorkIssue(this.store.withIssueFacts(scope,d),issue))
      throw new Error('formal_original_project_work_changed');
    if((kind!=='direct'||equivalent)&&(issue.defaultBranch!==source.target||issue.defaultHead!==source.B))
      throw new Error('project_work_integration_preview_changed');
    let testOriginals:(()=>void)|undefined;
    const assertCurrent=()=>{
      if(!this.readOnly&&!this.accepting)throw new Error('project_work_closing');
      draftCheckpoint();checkpoint();materialCheckpoint?.();testOriginals?.();
      if(kind!=='direct'||equivalent)this.assertIntegrationTarget?.(scope,source);
    };
    assertCurrent();
    if(canonical(current)!==canonical(original.formalCriteria))throw new FormalWorkCriteriaChanged({
      reason:'formal_project_work_criteria_changed',originalCombination:binding,originalCriteria:original.formalCriteria,currentCriteria:current
    });
    const sources={stores:[checkpoint.store],preparations:this.store.databasePath};
    if(!readTest)return Object.assign(assertCurrent,sources);
    const test=await controls.formalWorkTest(d.source,d.requestId,current.requestId,source.H,current.testPlanSha256,check=>{testOriginals=check;});
    assertCurrent();
    return Object.assign(assertCurrent,{test,...sources});
  }
  private combinationIsCurrent(d:ProjectWorkDraft,result:Awaited<ReturnType<ProjectWork['implementationState']>>,input:WorkIntegrationPreviewInput){
    const status=this.resultStatus(d,result);
    return status.current&&canonical(this.integrationCriteria(result,status.latest?.requestId)??null)===canonical(input.criteria??null);
  }
  private async integrationReviewMaterial(d:ProjectWorkDraft,input:WorkIntegrationPreviewInput,
    tested:NonNullable<Awaited<ReturnType<typeof readWorkIntegrationValidation>>>){
    if(tested.state!=='tested')throw new Error('project_work_integration_review_evidence_required');
    const directory=this.integrationDirectory(d,input),workspace=join(directory,'validation','worktree');
    const {inline,paged}=await formalCombinationEvidence(workspace,input.H0,input.B,tested.H);
    const base={work:d.id,repository:input.repository,issue:{number:d.issue.number,body:d.issue.body,
      bodySha256:d.issue.bodySha256,url:d.issue.url},goal:input.criteria?.requirements.goal??d.goal,head:tested.H,
      ...(d.preparation?.workflowPrompt&&d.preparation.workflowPrompt.revision!==firstCodingWorkflowRevision?
        {workflowRevision:d.preparation.workflowPrompt.revision}:{})};
    const integration={previousWorkHead:input.H,originalBase:input.H0,base:input.B,tree:tested.T,target:input.target,registeredTests:tested.tests,...(input.criteria?{criteria:input.criteria}:{})};
    const complete={...base,integration:{...integration,...inline}};
    if(!paged.reviewPages.sources.some(file=>file.bytes>256*1024)&&Buffer.byteLength(canonical(complete))<=2*1024*1024)return complete;
    const material={...base,integration:{...integration,...paged}};
    if(Buffer.byteLength(canonical(material))>2*1024*1024)throw new Error('formal_complete_material_limit');
    return material;
  }
  private async integrationReviewState(d:ProjectWorkDraft,input:WorkIntegrationPreviewInput,
    tested:NonNullable<Awaited<ReturnType<typeof readWorkIntegrationValidation>>>){
    const parent=this.integrationDirectory(d,input),originalDirectory=join(parent,'dual-review');
    if(this.issueReviews.has(originalDirectory))return {state:'running',H:tested.state==='tested'?tested.H:null};
    if(!await exists(originalDirectory))return null;
    const slot=await readCombinationReview(parent,await this.integrationReviewMaterial(d,input,tested),directory=>this.issueReviews.has(directory));
    return slot.canStartFresh?{...slot.review,canStartFresh:true}:slot.review;
  }
  async reviewIntegration(scope:ProjectChatScope,id:string,b:unknown){
    const d=this.store.get(scope,id),results=await this.implementationState(scope,d),input=this.integrationInput(scope,d,results),body=b as Row;
    if(!exactKeys(body,body?.fresh===true?['H','B','target','fresh']:['H','B','target'])||!input||input.B!==body.B||input.target!==body.target||d.stopRequested||!this.combinationIsCurrent(d,results,input))
      throw new Error('project_work_integration_preview_changed');
    const parent=this.integrationDirectory(d,input);
    const tested=await readWorkIntegrationValidation(parent,input);
    if(tested?.state!=='tested'||tested.H!==body.H)throw new Error('project_work_integration_review_evidence_required');
    const material=await this.integrationReviewMaterial(d,input,tested);
    const {directory,review,canStartFresh}=await readCombinationReview(parent,material,path=>this.issueReviews.has(path));
    if(body.fresh===true&&!canStartFresh){
      if(review&&'historical' in review)return review;
      throw new Error('project_work_integration_fresh_review_unavailable');
    }
    if(review&&body.fresh!==true&&review.state!=='ready_to_retry')return review;
    const peer=this.projectReviewPeer(scope);
    const job:Job={stop:false,promise:Promise.resolve(),ownerWork:id};
    const admit=()=>{
      const active=this.store.get(scope,id);
      if(!this.accepting||job.stop||active.stopRequested||active.version!==d.version||active.delivery?.H!==input.H)
        throw new Error('project_work_integration_preview_changed');
      this.assertIntegrationTarget?.(scope,input);
    };
    const check=async()=>{
      admit();await this.verify(scope);
      if(!this.combinationIsCurrent(d,await this.implementationState(scope,d),input)||
         canonical(await readWorkIntegrationValidation(parent,input))!==canonical(tested))
        throw new Error('project_work_integration_review_evidence_required');
      await this.checkIntegrationSource(scope,d,input);
      admit();
    };
    await check();
    if(this.issueReviews.has(directory))return {state:'running',H:tested.H};
    this.issueReviews.set(directory,job);
    job.promise=(async()=>{
      const executor=await this.executor(),objects=join(parent,'validation','worktree');
      await runProjectIssueReview(directory,material,peer,executor,check,admit,
        session=>{job.session=session;},stop=>{job.stopPeer=stop;},objects,undefined,executor.executionKind==='fixture'&&peer.tool!=='agy'?undefined:{objects},
        control=>{job.nativeReview={kind:'integration',H:material.head,control};});
    })().catch(()=>{/* Preserve the original request and native reports. */})
      .finally(()=>this.issueReviews.delete(directory));
    return {state:'running',H:tested.H};
  }
  async integrationPreview(scope:ProjectChatScope,id:string,b:unknown,validate=false){
    const d=this.store.get(scope,id),results=await this.implementationState(scope,d),input=this.integrationInput(scope,d,results),body=b as Row;
    if(!exactKeys(b,['H','B','target'])||!input||body.H!==input.H||body.B!==input.B||body.target!==input.target||!d.catalog||d.stopRequested)
      throw new Error('project_work_integration_preview_changed');
    if(!this.combinationIsCurrent(d,results,input))
      throw new Error('project_work_integration_preview_evidence_required');
    const stillCurrent=()=>{
      const current=this.store.get(scope,id);
      if(!this.accepting||current.stopRequested||current.version!==d.version||current.delivery?.H!==input.H||
         current.delivery.status!=='received'||current.requestId!==d.requestId||current.source!==d.source||
         current.catalog?.sha256!==d.catalog?.sha256||current.preparation?.H!==input.H0||
         current.issue.number!==d.issue.number||current.issue.bodySha256!==d.issue.bodySha256)
        throw new Error('project_work_integration_preview_changed');
      this.assertIntegrationTarget?.(scope,input);
    };
    const check=async()=>{
      stillCurrent();
      await this.verify(scope);
      if(!this.combinationIsCurrent(d,await this.implementationState(scope,d),input))throw new Error('project_work_integration_preview_evidence_required');
      await this.checkIntegrationSource(scope,d,input);
      stillCurrent();
    };
    await check();
    const directory=this.integrationDirectory(d,input);
    if(validate){
      if(!d.projectDevelopment||!d.source)throw new Error('project_work_integration_test_authority_required');
      const latest=this.resultStatus(d,results).latest;
      if(!latest)throw new Error('project_work_integration_preview_evidence_required');
      const verification=await (await this.controls(scope,d.source)).testIntegration(d.source,latest.requestId,input,check,stillCurrent,
        effect=>this.store.withIntegrationStart(effect),
        (project,authorize)=>validateWorkIntegration(directory,input,project,check,authorize));
      if(verification.state==='tested'||verification.state==='failed'){
        await check();
        const report=results.reports.find(row=>row.id===latest.requestId);
        this.store.registerIntegration(scope,{workId:id,version:d.version,issueBodySha256:d.issue.bodySha256,
          source:input,H:verification.H,criteria:report?.formalCriteria,integration:{tree:verification.T,evidenceSha256:hash(canonical(verification))}});
      }
      return verification;
    }
    const repositoryPath=d.preparation!.repositoryPath;
    await ensureWorkCommit({path:repositoryPath,H:input.B,repository:input.repository},workAuthorityProfile(this.config.owner,scope,d.issue.number));
    return previewWorkIntegration(directory,input,repositoryPath,check);
  }
  private bindProjectSession(job:Job,work:ProjectWorkDraft,session:BoundedCodexSession,kind:'preparation'|'explanation',admit:()=>void){
    job.session=session;
    if(kind==='preparation'&&session.executionBinding.candidate.repository!=='local/project-work-preparation')return;
    job.ownerWork=work.id;
    job.nativeReview={kind,H:session.executionBinding.candidate.H,control:{
      current:()=>{
        const command=session.currentCommandApproval();
        return command?{...command,provider:'Codex' as const}:null;
      },
      decide:(sha,decision)=>session.answerProjectCommand(sha,decision,()=>{
        if(!this.accepting||job.stop||job.session!==session)throw new Error('native_command_approval_changed');
        admit();
      })
    }};
  }
  private commandJobs(){
    return [...this.issueReviews.values(),...this.active.values(),...this.explanations.values()];
  }
  private job(scope:ProjectChatScope,id:string,action:(job:Job)=>Promise<void>){
    if(!this.accepting)throw new Error('project_work_closing');if(this.active.has(id))return {id,active:true,duplicate:true};
    const job:Job={stop:false,promise:Promise.resolve()};this.active.set(id,job);
    job.promise=action(job).catch(e=>{const d=this.store.get(scope,id);this.save(scope,{...d,stage:d.catalog?'execution':d.stage==='authorizing'?'authorizing':'needs_input',problem:problem(e)},'action_failed',problem(e));}).finally(()=>this.active.delete(id));
    return {id,active:true,registrationIsNotExecution:true};
  }
  async prepare(scope:ProjectChatScope,id:string,b:Row){
    const reuseValidation=b?.projectDevelopment===true;
    if(!exactKeys(b,['goal',...(reuseValidation?['projectDevelopment']:[])])||typeof b.goal!=='string'||b.goal.length>2048||b.goal.includes('\0'))throw new Error('project_work_goal_invalid');const current=await this.recover(scope,this.store.get(scope,id));
    if(current.stage==='authorizing'&&!current.stopRequested)throw new Error('project_work_owner_source_unknown');if(current.restart&&!this.expiredPreparedRestart(scope,current))throw new Error('project_work_restart_requires_current_check');
    if(reuseValidation&&current.stopRequested)throw new Error('project_work_stopped');
    if(current.stage==='preparing')return {id,active:!!this.active.get(id),originalRetained:true};
    if(reuseValidation){
      if(!this.workWorkflow(current))throw new Error('project_work_workflow_migration_required');
      if(current.catalog||current.stage==='prepared')return {id,active:false,originalRetained:true};
    }
    const original=(d:ProjectWorkDraft)=>d.version===current.version&&d.requestId===current.requestId&&!d.catalog&&
      !['preparing','prepared','authorizing'].includes(d.stage);
    return this.job(scope,id,async job=>{
      let d=this.store.get(scope,id);
      if(reuseValidation&&!original(d))return;
      if(d.restart){
        const predecessor=this.expiredPreparedRestart(scope,d);
        if(!predecessor)throw new Error('project_work_restart_requires_current_check');
        await(await this.controls(scope,predecessor.source)).failureRestartFiles(predecessor.source,predecessor.requestId,predecessor);
        if(d.checking)await assertCurrentAttemptEnded(d.checking.directory,this.verificationFor(d));
      }
      d=this.save(scope,{...d,...(d.version===0&&!d.preparation&&!d.catalog?{goal:b.goal}:{draftGoal:b.goal})},'preparation_goal_saved','Explicit draft input retained before checking conditions; fixed version goal stays unchanged');const setting=this.store.settings(scope);if(!setting)throw new Error('project_work_repository_location_required');await this.verify(scope);
      if(setting.verified===false)throw new Error(setting.problem??'project_work_repository_location_required');
      if(d.catalog){
        const controls=await this.controls(scope,d.source),entry=(await controls.state(d.source)).find(x=>x.id===d.source);
        if(entry?.requests.some((r:Row)=>r.controllerActive||r.phase==='active_or_unknown'||r.phase==='validation_failed'))throw new Error('project_work_original_active_or_unknown');
        for(const r of entry?.requests??[])if(['registered','prepared'].includes(r.phase))await controls.cancel(d.source!,r.id);
        if(d.delivery?.status==='pending')throw new Error('project_work_previous_result_not_received');
      }
      if(d.preparation&&await exists(join(d.preparation.directory,'environment')))await assertWorkEnvironmentEnded(join(d.preparation.directory,'environment'),d.preparation.verification??this.config.verification);
      if(reuseValidation&&d.checking)await assertCurrentAttemptEnded(d.checking.directory,this.verificationFor(d));
      const live=await this.readCurrentIssue(scope,d.issue.number),repositoryPath=await verifyRepositoryPath(scope,setting.repositoryPath);
      const observedHead=live.defaultHead===undefined?scope.repository.defaultHead:live.defaultHead;
      const linked=await this.associateIssue(scope,live);
      d=this.store.get(scope,id);
      if(reuseValidation&&!original(d))return;
      if(!observedHead||!/^[a-f0-9]{40}$/.test(observedHead))throw new Error('project_work_repository_commit_required');
      const reviewedHead=d.issue.defaultHead,bodySha256=hash(live.body),previousPreparation=d.preparation;
      const interrupted=reuseValidation&&previousPreparation&&!previousPreparation.proposal&&
        d.events.findLast(event=>['preparation_started','preparation_interrupted','preparation_completed','preparation_recovered'].includes(event.kind))?.kind==='preparation_interrupted';
      const sameReviewedIssue=reviewedHead&&/^[a-f0-9]{40}$/.test(reviewedHead)&&
        d.issue.defaultBranch&&d.issue.defaultBranch===live.defaultBranch&&d.issue.number===live.number&&d.issue.url===live.url&&
        (!d.issue.githubIssue||d.issue.githubIssue.id===live.githubIssue?.id)&&d.issue.bodySha256===bodySha256;
      if(interrupted&&(!await this.preparationEnded(previousPreparation)||!sameReviewedIssue||
        previousPreparation.H!==reviewedHead||previousPreparation.repositoryPath!==repositoryPath||d.goal!==b.goal))
        throw new Error('project_work_source_changed_prepare_again');
      const keepReviewedHead=reuseValidation&&(!previousPreparation||interrupted)&&sameReviewedIssue;
      const H=keepReviewedHead?reviewedHead!:observedHead;
      const issue=keepReviewedHead?{...live,defaultHead:H}:live;
      const source:FixedRepository={path:repositoryPath,H,repository:scope.repository.fullName};
      const profile=workAuthorityProfile(this.config.owner,scope,d.issue.number);
      await ensureWorkCommit(source,profile);
      if(H!==observedHead){
        await ensureWorkCommit({...source,H:observedHead},profile);
        await this.requireForwardBase(source,observedHead);
      }
      if(job.stop||!this.accepting)throw new Error('project_work_preparation_stopped');
      const version=d.version+1,directory=join(this.config.root,'works',d.id,'version-'+version,'preparation');await mkdir(join(directory,'..'),{recursive:true,mode:0o700});
      const prior=d.version?[...(d.prior??[]),{version:d.version,requestId:d.requestId,source:d.source,sourceStore:d.sourceStore,catalog:d.catalog,preparation:d.preparation,delivery:d.delivery,issue:d.issue,issueFacts:d.issueFacts}]:d.prior;
      if((prior?.length??0)>32)throw new Error('project_work_history_limit');
      // Only the immediately preceding version obtained through this scoped
      // store may contribute data. Never search older works or caller paths.
      const previous=!d.catalog&&d.preparation?.directory===join(this.directory(d),'preparation')?{directory:d.preparation.directory,source:{path:d.preparation.repositoryPath,H:d.preparation.H,repository:scope.repository.fullName},issue:{number:d.issue.number,bodySha256:d.issue.bodySha256},goal:d.goal}:undefined;
      let workflowPrompt:CodingWorkflowPrompt|undefined,workflowProblem:string|undefined;
      const workflowRevision=this.workWorkflow(d);
      const workflowActive=d.preparation?.workflowActive||!!workflowRevision;
      const issueReviewRequired=linked||this.requiresIssueReview(scope,d);
      const preparedVersion=d.preparation?.preparationVersion;
      const useSourcedWorkflow=!!workflowRevision||(preparedVersion??0)>=5;
      if(workflowRevision){
        try{workflowPrompt=(await (this.readWorkflow??readCodingWorkflowRevision)(workflowRevision)).prompt('engineering_owner');}
        catch(error){workflowProblem=problem(error);}
      }
      let registered:Awaited<ReturnType<ProjectWork['registeredValidation']>>|undefined;
      if(reuseValidation){
        if(!workflowPrompt)throw new Error(workflowProblem??'project_work_workflow_migration_required');
        if(job.stop||d.stopRequested||!this.accepting)throw new Error('project_work_stopped');
        const checked={...d,goal:b.goal,issue:{...issue,bodySha256},issueReviewRequired:true as const};
        const approval=await this.requireIssueReview(scope,checked,true);
        if(!approval)throw new Error('project_issue_review_approval_pending');
        registered=await this.registeredValidation(scope,checked,source,approval);
        if(this.store.get(scope,id).revision!==d.revision)return;
        if(job.stop||!this.accepting)throw new Error('project_work_stopped');
      }
      const verification=(registered&&'verification' in registered?registered.verification:undefined)??this.config.verification;
      if(interrupted&&(previousPreparation.registeredValidation&&canonical(previousPreparation.registeredValidation)!==canonical(registered?.reference)||
         previousPreparation.verification&&canonical(previousPreparation.verification)!==canonical(verification)||
         previousPreparation.workflowPrompt&&canonical(previousPreparation.workflowPrompt)!==canonical(workflowPrompt)))
        throw new Error('project_work_registered_validation_changed');
      try{
        d=this.save(scope,{...d,prior,catalog:undefined,source:undefined,sourceStore:undefined,delivery:undefined,currentCheck:undefined,checking:undefined,restart:undefined,stopRequested:false,projectDevelopment:undefined,goal:b.goal,draftGoal:undefined,issue:{...issue,bodySha256},issueFacts:undefined,...(issueReviewRequired||registered?{issueReviewRequired:true as const}:{}),version,requestId:randomUUID(),stage:'preparing',problem:null,preparation:{directory,H,repositoryPath,verification,issueReviewRequired:issueReviewRequired||useSourcedWorkflow,...(workflowPrompt?{workflowPrompt}:{}),...(workflowActive?{workflowActive:true as const}:{}),...(workflowProblem?{workflowProblem}:{}),...(registered?{registeredValidation:registered.reference}:{}),...(registered?.grant?{registeredDevelopment:registered.grant}:{}),inputSha256:'',pid:process.pid,observedAt:now()}},'preparation_started',registered?'Host checks for a fixed registered validation':'Engineering proposal bound to the current Issue and project source');
      }catch(error){
        if(reuseValidation&&problem(error)==='project_work_revision_changed')return;
        throw error;
      }
      if(useSourcedWorkflow&&!workflowPrompt)throw new Error(workflowProblem??'coding_workflow_source_unavailable');
      if(registered&&workflowPrompt){
        const result=await prepareRegisteredWork(directory,source,d.issue,workflowPrompt,verification,registered.proposal,registered.reference,
          'testPlanBytes' in registered?registered.testPlanBytes:undefined);
        if(job.stop)throw new Error('project_work_stopped');
        this.currentGate(scope,d);
        this.save(scope,{...d,preparation:{...d.preparation!,...result}},'registered_validation_bound',
          'Fixed the registered validation definition and reviewed Issue for this work; no preparation model input');
        await this.buildCurrent(scope,id);
        return;
      }
      const result=await prepareWorkProposal({source,issue:d.issue,goal:d.goal,directory,config:await this.executor(true),verification,previous,
        ...(workflowPrompt?{workflowPrompt}:{}),check:async boundary=>{
          await this.verify(scope);
          if(boundary==='source'){
            const current=await this.readIssue(scope,issue.number);
            const head=current.defaultHead===undefined?scope.repository.defaultHead:current.defaultHead;
            if(current.number!==issue.number||current.url!==issue.url||current.githubIssue?.id!==issue.githubIssue?.id||
               hash(current.body)!==bodySha256||head!==H||current.defaultBranch!==issue.defaultBranch)
              throw new Error('project_work_source_changed_prepare_again');
          }
        },stopped:()=>job.stop||!this.accepting,onSession:s=>this.bindProjectSession(job,d,s,'preparation',()=>{
          const live=this.store.get(scope,id);
          if(live.stopRequested||live.version!==version||live.requestId!==d.requestId||live.preparation?.directory!==directory||
             live.preparation.H!==H||live.issue.bodySha256!==bodySha256)throw new Error('native_command_approval_changed');
        })});
      if(job.stop||!this.accepting)throw new Error('project_work_preparation_stopped');d=this.store.get(scope,id);
      this.save(scope,{...d,preparation:{...d.preparation!,...result},stage:result.ready?'prepared':'needs_input',problem:result.ready?null:result.validationProblem??'project_work_requirements_need_clarification'},'preparation_completed','Proposal only; no implementation or authority granted');
    });
  }
  async continueFirstInput(scope:ProjectChatScope,id:string,requestId?:string){
    const d=this.store.get(scope,id);if(!d.catalog||!d.source||d.stopRequested)throw new Error('project_work_original_not_registered');
    await this.verify(scope);
    const current=this.resultStatus(d,await this.implementationState(scope,d)).latest?.requestId;
    if(!current||current!==(requestId??d.requestId))throw new Error('project_work_first_input_request_changed');
    await this.requireIssueReview(scope,d);
    const result=await (await this.controls(scope,d.source)).continueFirstInput(d.source,current);
    if(this.accepting&&!result.duplicate&&d.problem==='project_issue_review_approval_pending'){
      const latest=this.store.get(scope,id);
      // The previous Start refusal stays in history. The controller reports
      // the outcome of this continuation on the original queue request.
      if(latest.revision===d.revision)this.save(scope,{...latest,problem:null},'first_input_continuation_requested',
        'Explicit continuation requested for the original first input');
    }
    return result;
  }
  private currentBinding(d:ProjectWorkDraft){
    const restart=d.restart&&d.version===d.restart.successor.version&&d.requestId===d.restart.successor.requestId?d.restart:undefined;
    const registered=d.preparation!.registeredDevelopment,queueDirectory=registered?
      join(this.config.root,'works',registered.work,'version-'+registered.version,'development','queue'):
      restart?.predecessor.project?.store??(d.preparation!.registeredValidation?join(this.directory(d),'development','queue'):join(this.directory(d),'queue'));
    return {work:d.id,version:d.version,requestId:d.requestId,proposalSha256:hash(canonical(d.preparation!.proposal)),preparationDirectory:d.preparation!.directory,preparationCaptureSha256:d.preparation!.captureSha256,preparationInputSha256:d.preparation!.inputSha256,issueBodySha256:d.issue.bodySha256,H:d.preparation!.H,configurationSha256:hash(canonical(this.verificationFor(d))),executorSha256:this.config.executor.sha256,implementationAI:d.checking?.implementationAI??null,queueDirectory,restartSha256:restart?hash(canonical(restart)):null,predecessor:restart?{...restart.predecessor,store:restart.predecessor.project?.store??join(this.config.root,'works',d.id,'version-'+restart.predecessor.version,'queue')}:null,metadataDirectory:join(d.checking!.directory,'billing')};
  }
  private currentGate(scope:ProjectChatScope,d:ProjectWorkDraft,allowExpired=false){
    const current=this.store.get(scope,d.id);
    if(!this.accepting||current.stopRequested)throw new Error('project_work_stopped');
    if(current.version!==d.version||current.requestId!==d.requestId||canonical(current.issue)!==canonical(d.issue)||
       canonical(current.preparation)!==canonical(d.preparation)||canonical(current.checking)!==canonical(d.checking)||
       canonical(current.restart)!==canonical(d.restart))throw new Error('project_work_preparation_changed');
    if(d.preparation?.registeredValidation&&!allowExpired)this.registeredStartGrant(scope,d);
    if(d.currentCheck){
      if(canonical(current.currentCheck)!==canonical(d.currentCheck))throw new Error('project_work_current_check_changed');
      // The registered failure still pins its original check after an explicit
      // continuation replaces the previous restart intent on this draft.
      const originalCheck=allowExpired&&d.restart?.predecessor.resumeNative&&d.version===d.restart.predecessor.version;
      assertWorkCurrent(d.currentCheck,originalCheck?undefined:this.currentBinding(d),allowExpired);
    }
  }
  private async checkPreparedSource(scope:ProjectChatScope,d:ProjectWorkDraft,issue:Issue,head:string|null|undefined){
    const p=d.preparation!;
    if(!matchesWorkIssue(this.store.withIssueFacts(scope,d),issue)||
       d.issue.githubIssue&&issue.githubIssue?.id!==d.issue.githubIssue.id||
       d.issue.defaultBranch&&issue.defaultBranch!==d.issue.defaultBranch)
      throw new Error('project_work_source_changed_prepare_again');
    if(head===p.H)return;
    // Only a verified forward move on this same branch can preserve the fixed starting commit.
    if((!p.workflowPrompt&&!p.nativeProjectScope)||!d.issue.defaultBranch||!head||!/^[a-f0-9]{40}$/.test(head))
      throw new Error('project_work_source_changed_prepare_again');
    const source=sourceFor(scope,d);
    await verifyRepositoryPath(scope,source.path);
    await ensureWorkCommit({...source,H:head},workAuthorityProfile(this.config.owner,scope,d.issue.number));
    await this.requireForwardBase(source,head);
  }
  private async requireForwardBase(source:FixedRepository,head:string){
    try{await fixedGit(source,['merge-base','--is-ancestor',source.H,head]);}
    catch{throw new Error('project_work_source_changed_prepare_again');}
  }
  private async unchanged(scope:ProjectChatScope,d:ProjectWorkDraft,allowExpired=false){
    this.currentGate(scope,d,allowExpired);await this.verify(scope);if(d.draftGoal!=null&&d.draftGoal!==d.goal)throw new Error('project_work_goal_changed_prepare_again');
    const p=await this.readPreparation(scope,d),issue=await this.readIssue(scope,d.issue.number),H=issue.defaultHead===undefined?scope.repository.defaultHead:issue.defaultHead;
    await this.checkPreparedSource(scope,d,issue,H);
    if(!p.ready||canonical(p.proposal)!==canonical(d.preparation!.proposal))throw new Error('project_work_source_changed_prepare_again');
    if(p.validationEnvironment&&p.validationEnvironment.configurationSha256!==hash(canonical(this.verificationFor(d))))throw new Error('project_work_environment_changed_prepare_again');
    await verifyRepositoryPath(scope,d.preparation!.repositoryPath);await this.executor();this.currentGate(scope,d,allowExpired);
    return p;
  }
  private async buildCurrent(scope:ProjectChatScope,id:string){
    let d=this.store.get(scope,id);this.checkRestartMode(scope,d,!!d.projectDevelopment);if(d.currentCheck){await this.unchanged(scope,d);return d.stage==='needs_input'?this.save(scope,{...d,stage:'prepared',problem:null},'current_check_recovered','Original current check retained; no new observation or model'):d;}
    const prepared=await this.unchanged(scope,d),expectedImage=prepared.validationEnvironment?.imageId;
    if(!d.checking){const selected=captureImplementationAI(scope.repository.fullName);d=this.save(scope,{...d,checking:{directory:join(this.directory(d),'current-'+randomUUID()),...(selected?{implementationAI:selected}:{})}},'current_check_started','Explicit host recheck; no preparation model or historical timestamp changes');}
    const directory=d.checking!.directory,binding=this.currentBinding(d),path=join(directory,'check.json');await mkdir(directory,{recursive:true,mode:0o700});
    if(await exists(path)){const ref={path,sha256:hash(await regular(path,workCurrentCheckBytes))};assertWorkCurrent(ref,binding);return this.save(scope,{...d,currentCheck:ref,stage:'prepared',problem:null},'current_check_recovered','Read original complete current check; no new metadata or model input');}
    const template=await this.executor(),selection=d.checking?.implementationAI?.roles.implementer;
    const config={...template,codexExecutable:selection?.tool==='codex'?selection.executable:template.codexExecutable},billingDirectory=join(directory,'billing');
    // A partial metadata capture is retained, never silently replaced.
    const billing=await captureWorkBilling(config,billingDirectory,()=>this.currentGate(scope,d),selection);
    const T=(await fixedGit(sourceFor(scope,d),['rev-parse',d.preparation!.H+'^{tree}'])).toString().trim(),environment=join(directory,'environment');
    const nodeSuite=[projectNodeTestScript,legacyNodeSuite.script].includes(d.preparation!.proposal?.validation.script??'');
    const observed=await exists(join(environment,'observation.json'))?await readWorkEnvironment(environment,d.preparation!.H,T):
      await prepareWorkEnvironment(this.verificationFor(d),environment,d.preparation!.H,T,{expectedImage,start:effect=>{
        this.store.withIntegrationStart(()=>{this.currentGate(scope,d);effect();});
      }},nodeSuite);
    if(observed.configurationSha256!==binding.configurationSha256||expectedImage&&observed.imageId!==expectedImage)
      throw new Error('project_work_environment_changed_prepare_again');
    if(nodeSuite&&(!observed.observed.childProcess||observed.observed.nodeTest!==true))throw new Error('project_work_node_test_capability_required');
    await this.unchanged(scope,d);const predecessorFiles=d.restart?await(await this.controls(scope,d.restart.predecessor.source)).failureRestartFiles(d.restart.predecessor.source,d.restart.predecessor.requestId,d.restart.predecessor):[];
    const directories=[billingDirectory,environment,...(d.preparation!.registeredValidation?[]:[join(d.preparation!.directory,'native')])];
    const preparationFiles=[join(d.preparation!.directory,'input.json')];
    const registered=d.preparation!.registeredValidation;
    if(registered&&'kind' in registered&&registered.kind==='project_registered_tests')preparationFiles.push(join(d.preparation!.directory,registeredPlanFile));
    const ref=await sealWorkCurrent(path,binding,billing.observedAt,Math.min(this.config.owner.maxGrantDurationMs,86400000),directories,
      [...preparationFiles,this.config.executor.path,...predecessorFiles]);
    this.currentGate(scope,d);d=this.store.get(scope,id);return this.save(scope,{...d,currentCheck:ref,stage:'prepared',problem:null},'current_check_completed','Exact old proposal rechecked against current source/environment and official metadata; no preparation model input');
  }
  async recheck(scope:ProjectChatScope,id:string){return this.job(scope,id,async()=>{let d=this.store.get(scope,id);if(d.catalog||!d.preparation?.proposal||d.stopRequested)throw new Error('project_work_recheck_unavailable');if(d.stage==='authorizing')throw new Error('project_work_authorizing_current_check_fixed');if(!d.currentCheck&&d.checking&&await exists(join(d.checking.directory,'check.json'))){const ref={path:join(d.checking.directory,'check.json'),sha256:hash(await regular(join(d.checking.directory,'check.json'),workCurrentCheckBytes))};assertWorkCurrent(ref,this.currentBinding(d),true);d=this.save(scope,{...d,currentCheck:ref},'current_check_recovered','Recover exact finished check before explicit recheck');}if(d.currentCheck){const value=assertWorkCurrent(d.currentCheck,this.currentBinding(d),true);let fresh=(d.checking?.implementationAI?.roles.implementer?.tool??'codex')==='codex'||!!value.codexApiAccount||Date.parse(value.expiresAt)<=Date.now()||canonical(d.checking?.implementationAI??null)!==canonical(captureImplementationAI(scope.repository.fullName)??null);if(!fresh){try{assertWorkCurrent(d.currentCheck,this.currentBinding(d));}catch(e){if(!['external_executable_changed_during_operation','project_work_billing_route_changed','project_work_billing_route_unverified'].includes((e as Error).message))throw e;fresh=true;}}if(fresh)d=this.save(scope,{...d,currentCheck:undefined,checking:undefined},'current_check_expired','Explicit fresh check; prior immutable evidence '+d.currentCheck.sha256+' retained');}else if(d.checking&&!await exists(join(d.checking.directory,'check.json'))){await assertCurrentAttemptEnded(d.checking.directory,this.verificationFor(d));d=this.save(scope,{...d,checking:undefined},'current_check_ended','Previous read-only attempt known ended; retained at '+d.checking.directory);}await this.buildCurrent(scope,id);});}
  async closeRejectedRead(scope:ProjectChatScope,id:string,requestId:string){
    return this.job(scope,id,async()=>{
      await this.verify(scope);
      const d=this.store.get(scope,id);
      if(d.requestId!==requestId||!d.projectDevelopment||!d.catalog||!d.source)throw new Error('project_work_rejected_read_required');
      this.checkRestartIdentity(d);
      await (await this.controls(scope,d.source)).settleClosedFailure(d.source,requestId,'rejected-read');
    });
  }
  async reconcileValidation(scope:ProjectChatScope,id:string,requestId:string){
    const d=this.store.get(scope,id);
    if(!d.catalog||!d.source)throw new Error('project_work_original_not_registered');
    const controls=await this.controls(scope,d.source);
    if(!d.stopRequested){
      const request=await controls.validationRequest(d.source,d.requestId,requestId);
      return controls.reconcileValidation(d.source,request);
    }
    this.checkRestartIdentity(d);
    if(this.active.has(id))throw new Error('implementation_known_failure_close_refused');
    const guard=()=>{
      const current=this.store.get(scope,id);
      if(!current.stopRequested||current.version!==d.version||current.requestId!==d.requestId||
         current.source!==d.source||canonical(current.catalog)!==canonical(d.catalog))
        throw new Error('project_work_preparation_changed');
    };
    guard();
    const result=await controls.settleClosedFailure(d.source,requestId,{stoppedRoot:d.requestId},guard);
    return {...result,newModelInputs:0};
  }
  async restartFailure(scope:ProjectChatScope,id:string,resumeNative=false){
    return this.job(scope,id,async()=>{
      let d=this.store.get(scope,id);if(d.stopRequested)throw new Error('project_work_stopped');
      this.checkRestartIdentity(d);
      if(d.events.some(e=>['expired_grant_failure_closed','superseded_grant_failure_closed'].includes(e.kind)&&e.detail===d.requestId))return;
      if(d.restart&&d.version===d.restart.successor.version&&(!resumeNative||d.restart.predecessor.resumeNative)){this.checkRestartMode(scope,d,!!d.projectDevelopment);if(d.catalog){await(await this.controls(scope,d.source)).settleClosedFailure(d.source!,d.requestId);return;}await this.buildCurrent(scope,id);return;}
      if(!d.catalog||!d.source||!d.preparation?.proposal)throw new Error('project_work_original_not_registered');await this.unchanged(scope,d,true);const controls=await this.controls(scope,d.source);
      if(!d.restart||resumeNative&&d.version===d.restart.successor.version){
        const info=await controls.failureRestartInfo(d.source,d.requestId,resumeNative);const restart={predecessor:{...info,version:d.version,source:d.source,requestId:d.requestId},successor:{version:d.version+1,requestId:randomUUID()}};this.restartDevelopment(scope,{...d,restart},!!d.projectDevelopment,true);d=this.save(scope,{...d,restart},'failure_restart_requested',resumeNative?'Continue the verified interrupted session with its retained files in a separate checkout':
          'Explicitly settle strictly proved ended failure and redo once from original H0 if authorized; original WIP retained, not transferred');}
      else if(!!d.restart.predecessor.resumeNative!==resumeNative)throw new Error('project_work_preparation_changed');
      const intent=d.restart!,guard=()=>{this.currentGate(scope,d,true);return this.restartDevelopment(scope,d,!!d.projectDevelopment,true);};
      // Closing the old claim requires its original authority binding. Only the successor needs an unexpired grant.
      guard();await controls.closeKnownFailure(intent.predecessor.source,intent.predecessor.requestId,intent.predecessor,guard);
      const grant=guard();
      if(grant&&!this.mayRestartWithDevelopment(scope,grant)){
        const kind=Date.parse(grant.expiresAt)<=Date.now()?'expired_grant_failure_closed':'superseded_grant_failure_closed';
        this.save(scope,{...d,restart:undefined,stage:'execution',problem:null},kind,d.requestId);
        return;
      }
      const prior=[...(d.prior??[]),{version:d.version,requestId:d.requestId,source:d.source,sourceStore:d.sourceStore,catalog:d.catalog,preparation:d.preparation,delivery:d.delivery,issue:d.issue,issueFacts:d.issueFacts}];if(prior.length>32)throw new Error('project_work_history_limit');
      d=this.save(scope,{...d,prior,version:intent.successor.version,requestId:intent.successor.requestId,catalog:undefined,source:undefined,sourceStore:undefined,delivery:undefined,currentCheck:undefined,checking:undefined,stage:'prepared',problem:null},'failed_work_successor_prepared',resumeNative?'Original failure retained; successor resumes the exact ended session and verifies its retained files':
        'Original failed/H1=null and own release verified; same work new version starts clean H0, one initial context and zero further corrections');
      await this.buildCurrent(scope,id);
    });
  }
  async validationConfirmation(scope:ProjectChatScope,id:string,expected?:string){const d=this.store.get(scope,id);if(!d.catalog||!d.source||d.stopRequested)throw new Error('project_work_original_not_registered');await this.verify(scope);const controls=await this.controls(scope,d.source),requestId=await controls.validationRequest(d.source,d.requestId,expected),p=await controls.definitionConsentPreview(d.source,requestId);if(p.alreadyAuthorized)return {alreadyAuthorized:true,requestId};
    if(requestId!==d.requestId)throw new Error('work_validation_material_consent_required');
    const profile=workAuthorityProfile(this.config.owner,scope,d.issue.number),expiresAt=Date.parse(d.preparation!.observedAt!)+Math.min(profile.maxGrantDurationMs,86400000);if(expiresAt<=Date.now())throw new Error('project_work_source_changed_prepare_again');return {materialOnly:true,version:d.version,proposalSha256:p.proposalSha256,project:scope.repository.fullName,issue:'#'+d.issue.number+' '+d.issue.title,goal:d.preparation!.proposal!.goal,originalGoal:d.goal,acceptance:d.preparation!.proposal!.acceptance,allowedPaths:d.preparation!.proposal!.allowedPaths,validation:p.definition!.description,readableDefinition:{script:p.definition!.script,sha256:p.definition!.scriptSha256,notice:'仅同意把这份原冻结验收定义只读提供给原实施者；原目标、执行权限、路径与到期不变。'},expiresAt:new Date(expiresAt).toISOString(),identity:profile.sharedAccountApproval?'同一 GitHub 账号；未证明实际操作人与执行者分离':'已有指定本人来源'};
  }
  async correctValidation(scope:ProjectChatScope,id:string,expected?:string){const d=this.store.get(scope,id);if(!d.catalog||!d.source||d.stopRequested)throw new Error('project_work_original_not_registered');const controls=await this.controls(scope,d.source),request=await controls.validationRequest(d.source,d.requestId,expected);return controls.correctValidation(d.source,request);}
  async approveValidationMaterial(scope:ProjectChatScope,id:string,payload:{version:number;proposalSha256:string}){
    const d=this.store.get(scope,id);if(d.version!==payload.version||d.stopRequested||!d.source)throw new Error('project_work_preparation_changed');const controls=await this.controls(scope,d.source),preview=await controls.definitionConsentPreview(d.source,d.requestId);if(!preview.alreadyAuthorized){if(preview.proposalSha256!==payload.proposalSha256)throw new Error('work_validation_material_consent_changed');
      const {store,profile}=await this.initializeQueue(this.directory(d),d.issue.number,scope,1),q=await QueueStore.open(store);let proposal,requestId;try{const prepared=q.authority().proposal(payload.proposalSha256);proposal=prepared.proposal;requestId=prepared.requestId;}finally{q.close();}if(proposal.kind!=='accept_baseline')throw new Error('work_validation_material_consent_changed');
      const beforePost=()=>{const current=this.store.get(scope,id);if(!this.accepting||current.stopRequested||current.version!==d.version||current.requestId!==d.requestId)throw new Error('project_work_stopped');};
      await applyWorkOwnerProposal(store,profile,proposal,requestId!,join(this.directory(d),'validation-material-owner'),beforePost);await controls.recordDefinitionConsent(d.source,d.requestId,payload.proposalSha256);
    }return this.correctValidation(scope,id,d.requestId);
  }
  async stop(scope:ProjectChatScope,id:string){
    let d=this.store.get(scope,id);
    this.save(scope,{...d,stopRequested:true,problem:'project_work_stopped'},'stop_requested','Stop original work and all later actions; preserve original records');
    const jobs=[this.active.get(id),...[...this.issueReviews.values()].filter(job=>job.ownerWork===id),
      ...[...this.explanations.values()].filter(job=>job.ownerWork===id)];
    for(const job of jobs)if(job){job.stop=true;await Promise.allSettled([job.session?.close(),job.stopPeer?.()]);}
    d=this.store.get(scope,id);
    if(d.source&&d.catalog)await(await this.controls(scope,d.source)).stopWorkFamily(d.source,d.requestId);
    return {id,stopRequested:true,originalRetained:true};
  }
  async stopSelected(account:number,repository:number,id:string){return this.stop(this.store.cleanupScope(account,repository,id),id);}
  private async initializeQueue(directory:string,issue:number,scope:ProjectChatScope,seats:number){
    await mkdir(directory,{recursive:true,mode:0o700});
    const store=join(directory,'queue'),profile=workAuthorityProfile(this.config.owner,scope,issue);if(profile.executorId!==scope.account.id)throw new Error('project_work_owner_identity_not_configured');
    const q=await exists(join(store,'queue.sqlite'))?await QueueStore.open(store):await QueueStore.create(store,scope.repository.fullName,seats);
    try{q.enableReceiver();q.enableSupplements();q.reviewRecords().enable();q.enableCompositions();q.enableReceiverCorrections();q.enableTasks();q.authority().configure(Buffer.from(canonical(profile)));}finally{q.close();}
    return {store,profile};
  }
  private checkImplementationMode(scope:ProjectChatScope,d:ProjectWorkDraft,project:boolean){
    const selected=d.currentCheck?d.checking?.implementationAI:captureImplementationAI(scope.repository.fullName);
    const tool=selected?.roles.implementer?.tool;
    if(tool&&tool!=='codex'&&(!project||(currentAIPreferences()?.nativeExecution??'inherit')!=='inherit'))
      throw new Error('ai_provider_native_restriction_unsupported');
  }
  async confirmation(scope:ProjectChatScope,id:string,b:Row){
    if(!exactKeys(b,['version','proposalSha256',...(b.projectDevelopment===true?['projectDevelopment']:[])])||!Number.isSafeInteger(b.version)||!isAuthorityDigest(b.proposalSha256))throw new Error('project_work_confirmation_invalid');
    const d=this.store.get(scope,id);if(d.stopRequested)throw new Error('project_work_stopped');this.checkRestartMode(scope,d,b.projectDevelopment===true,true);if(d.stage==='authorizing'&&!!d.projectDevelopment!==(b.projectDevelopment===true))throw new Error('project_work_authorization_mode_changed');if(d.version!==b.version||!d.preparation?.proposal||hash(canonical(d.preparation.proposal))!==b.proposalSha256)throw new Error('project_work_preparation_changed');
    await this.requireIssueReview(scope,d);
    if(this.active.has(id))return {active:true,alreadyAuthorized:undefined,currentCheckSha256:undefined};if(d.catalog)return {active:undefined,alreadyAuthorized:true,currentCheckSha256:d.currentCheck?.sha256};
    await this.verify(scope);
    await this.verifyRegisteredStart(scope,d,b.projectDevelopment===true);
    this.checkImplementationMode(scope,d,b.projectDevelopment===true);
    const verified=await this.readPreparation(scope,d,b.projectDevelopment===true?'project':'files'),issue=await this.readCurrentIssue(scope,d.issue.number),head=issue.defaultHead===undefined?scope.repository.defaultHead:issue.defaultHead;
    if(b.projectDevelopment===true&&!verified.workflowPrompt&&!verified.nativeProjectScope)throw new Error('project_work_workflow_migration_required');
    if(verified.validationProblem)throw new Error(verified.validationProblem);
    if(!b.projectDevelopment&&verified.fileScopedProblem)throw new Error(verified.fileScopedProblem);
    if(verified.validationEnvironment&&verified.validationEnvironment.configurationSha256!==hash(canonical(this.verificationFor(d))))throw new Error('project_work_environment_changed_prepare_again');
    await this.checkPreparedSource(scope,d,issue,head);
    if(!verified.ready||this.requiresIssueReview(scope,d)&&verified.issueBodySha256!==d.issue.bodySha256)throw new Error('project_work_source_changed_prepare_again');
    const profile=workAuthorityProfile(this.config.owner,scope,d.issue.number);if(profile.executorId!==scope.account.id)throw new Error('project_work_owner_identity_not_configured');
    const current=d.currentCheck?assertWorkCurrent(d.currentCheck,this.currentBinding(d)):null,expiresAt=current?Date.parse(current.expiresAt):Date.parse(d.preparation.observedAt!)+Math.min(profile.maxGrantDurationMs,86400000);if(!Number.isFinite(expiresAt)||expiresAt<=Date.now())throw new Error('project_work_preparation_expired_recheck');
    const implementer=current?.binding.implementationAI?.roles.implementer;
    const implementationModel=implementer?[programNames[implementer.tool as keyof typeof programNames],implementer.model,
      implementer.effort??'程序默认强度',...(current?.codexApiAccount?['已配置的 API 账号',current.codexApiAccount.serviceOrigin]:[])].join(' / ')+
      '（本次核对已固定）':'Codex CLI 默认模型与强度（实际发送时回报）';
    const nativeExecution=b.projectDevelopment===true?currentAIPreferences()?.nativeExecution??'inherit':undefined;
    const grant=b.projectDevelopment===true?this.activeDevelopment(scope):null;
    if(current?.codexApiAccount&&!nativeExecution)throw new Error('project_work_api_project_required');
    const apiFee=current?.codexApiAccount?this.store.apiFeePreview(scope,grant,current.codexApiAccount,new Date(expiresAt).toISOString()):undefined;
    return {active:undefined,...(nativeExecution?{nativeExecution}:{}),...(apiFee?{apiFee}:{}),
      alreadyAuthorized:!!grant&&!apiFee?.needsConfirmation,projectDevelopment:b.projectDevelopment===true,currentCheckSha256:d.currentCheck?.sha256,...(current?{implementationModel}:{}),...(d.restart?{restartNotice:d.restart.predecessor.resumeNative?'原失败已结清。将核对保留的文件，并在该工作的独立检出继续原 Codex 会话。':
      '原失败已结清，原改动和报告保留；从原代码起点（H0）在同一工作新版本重做一次，不迁移旧改动，不再增加修正。'}:{}),expiresAt:new Date(expiresAt).toISOString(),project:scope.repository.fullName,issue:'#'+d.issue.number+' '+d.issue.title,goal:verified.proposal.goal,originalGoal:d.goal,acceptance:verified.proposal.acceptance,allowedPaths:verified.proposal.allowedPaths,validation:verified.proposal.validation.description,readableDefinition:{script:verified.proposal.validation.script,sha256:hash(verified.proposal.validation.script),notice:'同意后，这份准确验收定义会只读提供给原工作实施者；定义和测试计划不可修改。'},identity:profile.sharedAccountApproval?'同一 GitHub 账号；未证明实际操作人与执行者分离':'已有指定本人来源'};
  }
  private registeredStartGrant(scope:ProjectChatScope,draft:ProjectWorkDraft){
    if(draft.restart){
      this.checkRestartIdentity(draft);
      const grant=this.restartDevelopment(scope,draft,true);
      if(!grant||Date.parse(grant.expiresAt)<=Date.now())
        throw new Error('project_work_restart_project_authorization_changed');
      return grant;
    }
    const original=draft.preparation?.registeredDevelopment;
    if(original)return this.assertRegisteredDevelopment(scope,original);
    const current=this.activeDevelopment(scope);
    if(current&&(current.work!==draft.id||current.version!==draft.version))
      throw new Error('project_work_registered_validation_project_required');
    return current;
  }
  private async verifyRegisteredStart(scope:ProjectChatScope,draft:ProjectWorkDraft,projectDevelopment:boolean){
    const registered=draft.preparation?.registeredValidation;
    if(!registered)return;
    if(!projectDevelopment)throw new Error('project_work_registered_validation_project_required');
    if(!draft.currentCheck)throw new Error('project_work_current_check_incomplete');
    const grant=this.registeredStartGrant(scope,draft);
    if(grant)await this.verifyRegisteredDevelopment(scope,grant);
    const approval=await this.requireIssueReview(scope,draft,true);
    if(approval?.sha256!==registered.issueReviewSha256)throw new Error('project_work_registered_validation_changed');
    approval.assertCurrent();
    this.currentGate(scope,draft);
  }
  async start(scope:ProjectChatScope,id:string,b:Row,ownerConfirmed=false){
    if(!exactKeys(b,['version','proposalSha256',...(b.apiFee!==undefined?['apiFee']:[]),
      ...(b.apiConfirmed===true&&ownerConfirmed?['apiConfirmed']:[]),...(b.currentCheckSha256!==undefined?['currentCheckSha256']:[]),...(b.projectDevelopment===true?['projectDevelopment',...(b.nativeExecution!==undefined?['nativeExecution']:[])]:[])])||!Number.isSafeInteger(b.version)||!isAuthorityDigest(b.proposalSha256))throw new Error('project_work_confirmation_invalid');const d=this.store.get(scope,id);if(d.stopRequested)throw new Error('project_work_stopped');this.checkRestartMode(scope,d,b.projectDevelopment===true,true);if(d.stage==='authorizing'&&!!d.projectDevelopment!==(b.projectDevelopment===true))throw new Error('project_work_authorization_mode_changed');if(d.currentCheck&&(b.currentCheckSha256!==d.currentCheck.sha256))throw new Error('project_work_current_check_changed');
    if(d.version!==b.version||!d.preparation?.proposal||hash(canonical(d.preparation.proposal))!==b.proposalSha256)throw new Error('project_work_preparation_changed');
    // The local approval may have been left open while project settings
    // changed. The workbench binds its preview, never a client-supplied mode.
    if(!d.catalog&&b.projectDevelopment===true&&(ownerConfirmed||b.nativeExecution!==undefined)&&
       (b.nativeExecution??'inherit')!==(currentAIPreferences()?.nativeExecution??'inherit'))
      throw new Error('project_work_execution_preference_changed');
    const exactFee=(draft:ProjectWorkDraft,grant:ProjectDevelopment|null)=>{
      const check=draft.currentCheck&&assertWorkCurrent(draft.currentCheck,this.currentBinding(draft));
      const fee=check?.codexApiAccount?this.store.apiFeePreview(scope,grant,check.codexApiAccount,check.expiresAt):null;
      if(canonical(b.apiFee??null)!==canonical(fee))throw new Error('project_work_api_confirmation_changed');
      if(fee&&(!b.projectDevelopment||fee.needsConfirmation&&!(ownerConfirmed&&b.apiConfirmed)))
        throw new Error('project_work_api_confirmation_required');
      return fee;
    };
    if(!d.catalog){this.checkImplementationMode(scope,d,b.projectDevelopment===true);exactFee(d,this.activeDevelopment(scope));}
    return this.job(scope,id,async job=>{
      let draft=this.store.get(scope,id);if(draft.currentCheck)await this.unchanged(scope,draft);await this.verify(scope);this.checkRestartMode(scope,draft,b.projectDevelopment===true,true);
      if(draft.catalog){
        await this.requireIssueReview(scope,draft);
        const controls=await this.controls(scope,draft.source);
        await controls.prepare(draft.source!,{requestId:draft.requestId,issueNumber:draft.issue.number});
        if(!job.stop)await controls.begin(draft.source!,draft.requestId);
        return;
      }
      await this.verifyRegisteredStart(scope,draft,b.projectDevelopment===true);
      const verified=await this.readPreparation(scope,draft,b.projectDevelopment===true?'project':'files');if(!verified.ready||this.requiresIssueReview(scope,draft)&&verified.issueBodySha256!==draft.issue.bodySha256||canonical(verified.proposal)!==canonical(draft.preparation!.proposal))throw new Error('project_work_preparation_changed');
      if(b.projectDevelopment===true&&!verified.workflowPrompt&&!verified.nativeProjectScope)throw new Error('project_work_workflow_migration_required');
      if(verified.validationProblem)throw new Error(verified.validationProblem);
      if(!b.projectDevelopment&&verified.fileScopedProblem)throw new Error(verified.fileScopedProblem);
      const configurationSha256=hash(canonical(this.verificationFor(draft)));
      let expectedImage=verified.validationEnvironment?.imageId;
      if(verified.validationEnvironment&&verified.validationEnvironment.configurationSha256!==configurationSha256)throw new Error('project_work_environment_changed_prepare_again');
      if(draft.currentCheck){
        const current=assertWorkCurrent(draft.currentCheck,this.currentBinding(draft)),directory=join(draft.checking!.directory,'environment');
        const T=(await fixedGit(sourceFor(scope,draft),['rev-parse',draft.preparation!.H+'^{tree}'])).toString().trim();
        const observed=await readWorkEnvironment(directory,draft.preparation!.H,T);
        if(current.files[join(directory,'observation.json')]!==observed.evidenceSha256||
           observed.configurationSha256!==configurationSha256||expectedImage&&observed.imageId!==expectedImage)
          throw new Error('project_work_environment_changed_prepare_again');
        expectedImage=observed.imageId;
      }
      const issue=await this.readCurrentIssue(scope,draft.issue.number),head=issue.defaultHead===undefined?scope.repository.defaultHead:issue.defaultHead;await this.checkPreparedSource(scope,draft,issue,head);
      await verifyRepositoryPath(scope,draft.preparation!.repositoryPath);await checkWorkMaterial(sourceFor(scope,draft),verified.proposal,b.projectDevelopment===true&&(verified.preparationVersion===5||verified.nativeProjectScope===true));
      await this.requireIssueReview(scope,draft);
      draft=this.save(scope,{...draft,stage:'authorizing',problem:null,...(b.projectDevelopment===true?{projectDevelopment:true as const}:{})},'confirmation_requested','Explicit scope/implementation/test confirmation; exact Owner source still required');
      const proposal=verified.proposal,source='work-'+draft.id+'-v'+draft.version,target='tongxu/work-'+draft.id+'-v'+draft.version;
      const expiresAt=draft.currentCheck?assertWorkCurrent(draft.currentCheck,this.currentBinding(draft)).expiresAt:new Date(Date.parse(draft.preparation!.observedAt!)+Math.min(this.config.owner.maxGrantDurationMs,86400000)).toISOString();
      this.checkRestartMode(scope,draft,b.projectDevelopment===true,true);
      let grant=b.projectDevelopment===true?this.activeDevelopment(scope):null;
      if(draft.preparation?.registeredValidation)grant=this.registeredStartGrant(scope,draft);
      this.checkImplementationMode(scope,draft,b.projectDevelopment===true);
      const fee=exactFee(draft,grant);
      if(b.projectDevelopment===true&&!grant){
        if(!ownerConfirmed)throw new Error('project_development_owner_confirmation_required');
        grant=this.store.reserveDevelopment(scope,{work:id,version:draft.version,issue:draft.issue.number,expiresAt});
        if(fee&&(grant.approval||grant.work!==id||grant.version!==draft.version||grant.expiresAt!==fee.expiresAt))
          throw new Error('project_work_api_confirmation_changed');
        if(draft.preparation?.registeredValidation&&(grant.work!==id||grant.version!==draft.version))
          throw new Error('project_work_registered_validation_project_required');
      }
      if(grant&&Date.parse(grant.expiresAt)<=Date.now())throw new Error('owner_authorization_expired');
      const scopeId=grant?this.developmentScope(grant):source,scopeVersion=grant?'project-development-v1':'work-v'+draft.version;
      const authorizationDirectory=grant?join(this.config.root,'works',grant.work,'version-'+grant.version,'development'):this.directory(draft);
      const {store,profile}=await this.initializeQueue(authorizationDirectory,grant?.issue??draft.issue.number,scope,grant?3:1);
      const body:ScopeBody=grant?{goals:['Implement explicitly started, verified Issue work in '+scope.repository.fullName],nonGoals:['No automatic merge, deployment, production data or account reset'],preserve:['Original user checkout, protected paths, and the records of each independent work'],acceptance:['Each work retains its own Issue, fixed start, and registered test outcomes'],constraints:['Use project files only, in the separate controlled checkout of the selected work',projectValidationConstraint]}:{goals:[...new Set([proposal.goal,...(draft.goal?[draft.goal]:[])])],nonGoals:['No automatic merge, deployment, production data or account reset'],preserve:['All unselected files and original user checkout','Original Issue, captures, results and same logical owner for supplements'],acceptance:proposal.acceptance,constraints:['Issue body '+draft.issue.bodySha256,'Initial full Git commit '+draft.preparation!.H,'Work '+draft.id,'Registered test '+hash(proposal.validation.script),readableValidationConstraint(hash(proposal.validation.script))]};
      const ownerDirectory=join(authorizationDirectory,'owner');
      // This synchronous gate runs inside the sender after its last await.
      // A prior explicit approval does not cancel a later persisted stop.
      const beforePost=()=>{
        const current=this.store.get(scope,id);
        this.checkImplementationMode(scope,current,b.projectDevelopment===true);
        if(job.stop||!this.accepting||current.stopRequested)throw new Error('project_work_stopped');if(draft.currentCheck)this.currentGate(scope,draft);
        if(current.version!==draft.version||current.requestId!==draft.requestId||canonical(current.issue)!==canonical(draft.issue)||canonical(current.preparation)!==canonical(draft.preparation))throw new Error('project_work_preparation_changed');
      };
      const adoption=grant?.approval?.adoption??await applyWorkOwnerProposal(store,profile,{kind:'adopt_scope',scopeId,scopeVersion,body,previousAdoption:null},scopeId+'-adopt',ownerDirectory,beforePost);
      if(job.stop)throw new Error('project_work_preparation_stopped');
      const delegation=grant?.approval?.delegation??await applyWorkOwnerProposal(store,profile,{kind:'delegate',adoption,roles:['implementer'],targets:grant?[]:[target],actions:['implement','test'],paths:grant?[]:proposal.materialPaths,...(grant?{projectFiles:true as const}:{}),resourceRefs:[],expiresAt:grant?.expiresAt??expiresAt},scopeId+'-delegate',ownerDirectory,beforePost);
      if(grant&&!grant.approval)grant=this.store.confirmDevelopment(scope,grant,{adoption,delegation});
      if(job.stop||this.store.get(scope,id).stopRequested)throw new Error('project_work_stopped');
      const config=await this.executor(),billingEvidence=join(draft.preparation!.directory,'native','completed.json');
      config.scopeSource=draft.issue.url+' adopted scope '+adoption;
      const currentBilling=draft.currentCheck&&assertWorkCurrent(draft.currentCheck,this.currentBinding(draft));
      const apiApproval=fee&&grant&&draft.currentCheck?
        this.store.authorizeApi(scope,grant,fee,draft.currentCheck.sha256,ownerConfirmed&&b.apiConfirmed===true):undefined;
      config.billing=draft.currentCheck&&currentBilling?{
        ...(apiApproval?{apiApproval}:{}),
        mode:currentBilling.accountRoute==='existing_account'?'selected_native_account':'existing_subscription_only',
        usageCreditsEnabled:false,evidence:draft.currentCheck.path,evidenceSha256:draft.currentCheck.sha256,observedAt:currentBilling.observedAt
      }:{mode:'existing_subscription_only',usageCreditsEnabled:false,evidence:billingEvidence,
        evidenceSha256:hash(await regular(billingEvidence)),observedAt:(draft.preparation as Row).observedAt};
      const configPath=join(this.directory(draft),'executor.json');await writeFixed(configPath,canonical(config));
      const issueApproval=await this.requireIssueReview(scope,draft,true);
      const registered=verified.registeredValidation;
      const plan=verified.testPlanBytes??canonical(workAcceptancePlan(this.verificationFor(draft),proposal.validation.script)),testPlanSha256=hash(plan);
      if(verified.registeredValidation&&(verified.registeredValidation.issueReviewSha256!==issueApproval?.sha256||
         verified.registeredValidation.testPlanSha256!==testPlanSha256))throw new Error('project_work_registered_validation_changed');
      const testPlan=join(this.directory(draft),'tests.json');await writeFixed(testPlan,plan);
      beforePost();
      issueApproval?.assertCurrent();
      const adjudication=verified.registeredValidation?'Existing registered validation '+verified.registeredValidation.testPlanSha256:
        'User-confirmed engineering preparation '+verified.captureSha256;
      const entry:ImplementationEntry={id:source,repository:scope.repository.fullName,store,root:join(this.directory(draft),'executions'),objects:draft.preparation!.repositoryPath,H0:draft.preparation!.H,base:draft.preparation!.H,target,context:{schemaVersion:1,scope:{id:scopeId,version:scopeVersion,source:draft.issue.url+' adopted scope '+adoption},arrangement:{id:source,version:'1',source:draft.issue.url+' explicit project work'},decisionKind:'delegated_action',requires:[]},config:{path:configPath,sha256:hash(canonical(config))},allowedPaths:grant?[]:proposal.allowedPaths,materialPaths:proposal.materialPaths,protectedPaths:proposal.protectedPaths,testPlan,testPlanSha256,approvedIssues:[{number:draft.issue.number,bodySha256:draft.issue.bodySha256,adjudication:adjudication+(issueApproval?' · exchanged Issue review '+draft.issue.bodySha256:''),goal:proposal.goal,acceptance:proposal.acceptance}],authorization:{implement:delegation,test:delegation},budgets:[],executionKind:config.executionKind??'native_capture',demonstrationFixture:false,...(grant?{projectFiles:true as const}:{materialView:'selected_files' as const}),...(verified.workflowPrompt?{workflowPrompt:verified.workflowPrompt}:{}),workRequestId:draft.requestId,...(issueApproval?{issueReviewSha256:issueApproval.sha256}:{}),...(draft.currentCheck?{currentCheck:draft.currentCheck}:{}),...(draft.restart?{initialRepairRounds:0 as const}:{})};
      if(registered&&'kind' in registered&&registered.kind==='project_registered_tests')
        entry.testEnvironment={dependencyHash:registered.dependencyHash,generatedDirectories:registered.generatedDirectories};
      if(expectedImage)entry.expectedImage=expectedImage;
      const bytes=canonical({schemaVersion:1,kind:'tongxu-issue-implementation-catalog',entries:[entry]}),path=join(this.directory(draft),'implementation.json');await writeFixed(path,bytes);
      beforePost();
      issueApproval?.assertCurrent();
      draft=this.store.get(scope,id);draft=this.save(scope,{...draft,source,sourceStore:store,catalog:{path,sha256:hash(bytes)},stage:'execution',problem:null},'implementation_linked','Immutable original consumer input; execution state remains in original queue');
      const controls=await this.controls(scope,source);await controls.prepare(source,{requestId:draft.requestId,issueNumber:draft.issue.number});if(job.stop)throw new Error('project_work_preparation_stopped');await controls.begin(source,draft.requestId);
    });
  }
  private async implementationState(scope:ProjectChatScope,d:ProjectWorkDraft){
    const controls=await this.controls(scope,d.source),entry=(await controls.state(d.source,true)).find(e=>e.id===d.source),requests=entry?.requests??[];
    const reports=[],reportGaps=[];
    for(const r of requests){
      if(!r.completeCapture&&!r.hostEvidenceComplete&&!['native_model_cyber_policy_refused','native_model_refused'].includes(r.reason))continue;
      try{reports.push({requestId:r.id,...await controls.report(d.source!,r.id)});}
      catch(error){
        if(problem(error)!=='implementation_validation_capture_changed')throw error;
        reportGaps.push({requestId:r.id,H1:r.H1,reason:problem(error)});
      }
    }
    return {requests,reports,...(reportGaps.length?{reportGaps}:{})};
  }
  async answerDraftCommand(scope:ProjectChatScope,value:unknown){
    const body=value as Row;
    if(!exactKeys(body,['requestId','sha256','decision'])||!chatId(body.requestId)||
       !isAuthorityDigest(body.sha256)||!['accept','decline'].includes(body.decision))
      throw new Error('native_command_approval_changed');
    const key=join(this.issueDraftRoot(scope),body.requestId),job=this.issueProposals.get(key),session=job?.session;
    if(!job||!session||session.currentCommandApproval()?.sha256!==body.sha256)throw new Error('native_command_approval_changed');
    await this.verify(scope);
    const saved=this.store.issueProposal(scope,body.requestId);
    if(!this.accepting||job.stop||this.issueProposals.get(key)!==job||session!==job.session||
       !saved||saved.head!==session.executionBinding.candidate.H||session.executionBinding.run!==key)
      throw new Error('native_command_approval_changed');
    session.respondToCommandApproval(body.sha256,body.decision);
    return {requestId:body.requestId,sha256:body.sha256,decision:body.decision};
  }
  async answerNativeCommand(scope:ProjectChatScope,id:string,value:unknown){
    const body=value as Row,d=this.store.get(scope,id);
    if(body?.review!==undefined){
      if(!exactKeys(body,['review','requestId','sha256','decision'])||!['issue','integration','supplement','preparation','explanation'].includes(body.review)||
         body.requestId!==d.requestId||!isAuthorityDigest(body.sha256)||!['accept','decline'].includes(body.decision)||d.stopRequested)
        throw new Error('native_command_approval_changed');
      const job=this.commandJobs().find(job=>job.ownerWork===id&&!job.stop&&
        job.nativeReview?.kind===body.review&&job.nativeReview?.control.current()?.sha256===body.sha256);
      if(!job?.nativeReview)throw new Error('native_command_approval_changed');
      await job.nativeReview.control.decide(body.sha256,body.decision);
      return {requestId:body.requestId,sha256:body.sha256,decision:body.decision};
    }
    if(!exactKeys(body,['requestId','sha256','decision'])||!messageId(body.requestId)||!isAuthorityDigest(body.sha256)||
       !['accept','decline'].includes(body.decision)||!d.source||!d.catalog||d.stopRequested)
      throw new Error('native_command_approval_changed');
    await this.verify(scope);
    const current=this.store.get(scope,id);
    if(current.source!==d.source||current.stopRequested||current.version!==d.version)throw new Error('native_command_approval_changed');
    return (await this.controls(scope,d.source)).answerNativeCommand(d.source,body.requestId,body.sha256,body.decision);
  }
  private resultStatus(d:ProjectWorkDraft,actual:Awaited<ReturnType<ProjectWork['implementationState']>>|null){
    const latest=actual?.requests?.findLast(r=>r.status!=='cancelled_unstarted'),delivery=d.delivery;
    const report=latest&&actual?.reports.find(r=>r.id===latest.id&&(r.status===undefined||r.status===latest.status)&&r.H1===latest.H1&&r.tests?.passed===true);
    const H=report&&latest?implementationResultHead({...report,status:latest.status}):null;
    const current=!!H&&delivery?.status==='received'&&delivery.H===H;
    const producer=delivery?.status==='pending'&&delivery.H===H
      ?delivery.requestId??actual?.reports.find(r=>r.status==='completed'&&r.H1===H)?.id:latest?.id;
    const receipt=H&&producer&&!current&&(delivery?.status!=='pending'||delivery.H===H)?{H,requestId:producer}:null;
    return {current,receipt,latest:latest?{requestId:latest.id,phase:latest.phase,status:latest.status,H:latest.H1??H}:null};
  }
  private explanationDirectory(d:ProjectWorkDraft,H:string,integration:WorkIntegrationPreviewInput|null,clarification?:string,direct?:WorkIntegrationCriteria,sharedDirectory?:string){
    const issueVersion=workIssueFactView(d);
    const name='explanation-'+H+(direct?'-criteria-'+hash(canonical(direct)):clarification?'-'+hash(clarification).slice(0,32):'')+
      (issueVersion?'-issue-'+issueVersion.observedBodySha256:'');
    return join(sharedDirectory??(integration?this.integrationDirectory(d,integration):this.directory(d)),name);
  }
  private async readExplanation(d:ProjectWorkDraft,H:string,integration:WorkIntegrationPreviewInput|null,clarification?:string,direct?:WorkIntegrationCriteria,shared?:SharedBinding,sharedDirectory?:string){
    const issue=currentWorkIssue(d),expected=integration?{B:integration.B,target:integration.target,issue,criteria:integration.criteria,
      ...(shared?{shared:sharedCombinationEvidence(shared)}:{})}
      :direct?{issue,directCriteria:direct}:d.issueFacts?.length?{issue}:undefined;
    const current=await readProjectExplanation(this.explanationDirectory(d,H,integration,clarification,direct,sharedDirectory),d.id,H,expected,false,clarification);
    if(current||!integration||integration.criteria)return current;
    return readProjectExplanation(this.explanationDirectory(d,H,null),d.id,H,expected,true);
  }
  async explain(scope:ProjectChatScope,id:string,b:unknown){
    const body=b as Row,H=body?.H as string,receipt=body?.sharedRequestId;
    const requested=this.store.get(scope,id);
    if(typeof H!=='string'||!/^[a-f0-9]{40}$/.test(H)||
       !exactKeys(b,receipt!==undefined?['H','B','target','sharedRequestId']:H===requested.delivery?.H?['H']:['H','B','target']))
      throw new Error('project_delivery_explanation_candidate_required');
    const sharedBinding=receipt!==undefined&&chatId(receipt)?this.sharedReference(scope,receipt,H,id):null;
    if(receipt!==undefined&&(!sharedBinding||sharedBinding.source.B!==body.B||sharedBinding.source.target!==body.target))
      throw new Error('project_delivery_explanation_candidate_changed');
    const shared=sharedBinding?await this.checkedSharedIntegration(scope,sharedBinding):null;
    const d=this.store.withIssueFacts(scope,shared?.anchor??requested),workHead=d.delivery?.H;
    const issue=currentWorkIssue(d),issueVersion=workIssueFactView(d);
    if(!workHead||d.delivery?.status!=='received')throw new Error('project_delivery_explanation_candidate_required');
    const actual=await this.implementationState(scope,d);
    const status=this.resultStatus(d,actual);
    if(!status.current)throw new Error('project_delivery_explanation_candidate_changed');
    const integration=sharedBinding?.source??(H!==workHead?this.integrationInput(scope,d,actual):null);
    if(H!==workHead&&(!integration||integration.B!==body.B||integration.target!==body.target))
      throw new Error('project_delivery_explanation_candidate_changed');
    const integrationDirectory=shared?.directory??(integration?this.integrationDirectory(d,integration):null);
    const combined=shared?.validation??(integration?await readWorkIntegrationValidation(integrationDirectory!,integration):null);
    const combinationTested=combined?.state==='tested'&&combined.H===H;
    if(integration){
      if((integration.criteria||combined?.state==='tested')&&!combinationTested)
        throw new Error('project_delivery_explanation_candidate_changed');
      if(this.explanations.has(this.explanationDirectory(d,H,integration,undefined,undefined,shared?.directory)))return {state:'running',H};
      const original=await this.readExplanation(d,H,integration,undefined,undefined,sharedBinding?.shared,shared?.directory);
      if(original&&original.state!=='ready_to_retry')return original;
    }
    const report=actual.reports.find(r=>r.id===status.latest?.requestId&&implementationResultHead(r)===workHead);
    const direct=integration?undefined:report?.formalCriteria as WorkIntegrationCriteria|undefined;
    const clarification=!integration&&status.latest?.status==='no_change'?status.latest.requestId:undefined;
    const path=this.explanationDirectory(d,H,integration,clarification,direct,shared?.directory);
    if(this.explanations.has(path))return {state:'running',H};
    const original=integration?null:await this.readExplanation(d,H,null,clarification,direct);
    if(original&&original.state!=='ready_to_retry')return original;
    if(H!==workHead&&!combinationTested)
      throw new Error('project_delivery_explanation_candidate_changed');
    const observed=report?.candidate??report?.testCandidateBinding?.candidate;
    const workflow=actual.requests.find((r:Row)=>r.id===report?.requestId)?.workflow;
    if(!report||!observed||!workflow)throw new Error('project_delivery_explanation_workflow_unavailable');
    if(report.effectiveRequirements&&!direct&&!integration?.criteria)throw new Error('project_delivery_explanation_candidate_changed');
    const checkpoint=direct&&d.source?(await this.controls(scope,d.source)).formalCriteriaCheckpoint(d.source):undefined;
    const job:Job={stop:false,promise:Promise.resolve(),ownerWork:d.id};
    let sharedCheck=shared?.check;
    const allowed=()=>{
      const current=this.store.get(scope,d.id);
      if(!this.accepting||job.stop||current.stopRequested||current.version!==d.version||current.delivery?.H!==workHead||
         currentWorkIssue(this.store.withIssueFacts(scope,current)).bodySha256!==issue.bodySha256)throw new Error('project_delivery_explanation_candidate_changed');
      checkpoint?.();
      sharedCheck?.();
      if(integration)this.assertIntegrationTarget?.(scope,integration);
    };
    const check=async()=>{
      allowed();await this.verify(scope);
      if(issueVersion&&!matchesWorkIssue(d,await this.readIssue(scope,issue.number)))throw new Error('project_delivery_explanation_candidate_changed');
      const actual=await this.implementationState(scope,d),current=this.resultStatus(d,actual);
      if(!current.current||current.latest?.requestId!==report.id)throw new Error('project_delivery_explanation_candidate_changed');
      if(direct&&canonical(actual.reports.find(r=>r.id===report.id)?.formalCriteria)!==canonical(direct))
        throw new Error('project_delivery_explanation_candidate_changed');
      if(sharedBinding)sharedCheck=(await this.checkedSharedIntegration(scope,sharedBinding)).check;
      else if(integration){
        const proof=await readWorkIntegrationValidation(integrationDirectory!,integration);
        if(proof?.state!=='tested'||proof.H!==H||canonical(proof)!==canonical(combined))throw new Error('project_delivery_explanation_candidate_changed');
        await this.checkIntegrationSource(scope,d,integration);
      }
      allowed();
    };
    const candidate=integration?{...observed,H,B:integration.B,target:integration.target}:observed;
    const producer=clarification?actual.reports.find(r=>r.status==='completed'&&r.H1===workHead):undefined;
    const diff=integration?await gitReadOnly(join(integrationDirectory!,'validation','worktree'),['diff','--no-ext-diff','--no-textconv',integration.B,H,'--']):producer?.diff??report.diff;
    const originalFailures=actual.reports.slice(0,actual.reports.indexOf(report)+1).flatMap(r=>r.originalValidationFailure?
      [{requestId:r.id,...r.originalValidationFailure}]:[]);
    const material={work:d.id,issue:{number:issue.number,title:issue.title,url:issue.url,body:issue.body,bodySha256:issue.bodySha256},
      ...(issueVersion?{projectIssueVersion:issueVersion}:{}),
      candidate,goal:(integration?.criteria??direct)?.requirements.goal??d.goal,workflowRevision:workflow.revision,
      ...(direct?{criteria:direct}:{}),
      technicalEvidence:{H0:report.H0,H1:clarification?null:H,diff,implementation:report.report,
        tested:combined?.state==='tested'?combined.tests:clarification||direct?projectModelTestResult(report.tests):report.modelTests,
        ...(direct||clarification?{validationRequest:report.id}:{}),
        ...(clarification?{coveringCandidate:workHead,...(producer?{codeChange:{H0:producer.H0,H1:producer.H1,requestId:producer.id}}:{})}:{}),
        ...(combined?.state==='tested'?{combination:{implementation:workHead,base:combined.B,tree:combined.T,...(integration?.criteria?{criteria:integration.criteria}: {}),
          ...(sharedBinding?.shared?{shared:sharedCombinationEvidence(sharedBinding.shared)}:{})}}:{testCandidateBinding:report.testCandidateBinding}),
        adoptedRequirements:report.originalValidationFailure?{originalFailedTests:report.originalValidationFailure.tests}:null,
        ...(originalFailures.length?{originalValidationFailures:originalFailures}:{}),
        recordedActions:d.events,formalReview:'no formal review evidence in this explanation input',publication:'no publication evidence in this explanation input',userAcceptance:'no user acceptance evidence in this explanation input'}};
    if(this.explanations.has(path))return {state:'running',H};
    allowed();this.explanations.set(path,job);
    try{
      await check();
      const config=await this.executor();
      const restriction=currentAIPreferences()?.nativeExecution;
      const nativeCheckout=config.executionKind==='fixture'?undefined:{
        objects:integration?join(integrationDirectory!,'validation','worktree'):d.delivery.workspace,
        ...(restriction&&restriction!=='inherit'?{restriction}:{})
      };
      const registered=await registerProjectExplanation(path,material,allowed,clarification,nativeCheckout);
      if('state' in registered){this.explanations.delete(path);return registered;}
      job.promise=executeProjectExplanation(registered,config,check,allowed,session=>this.bindProjectSession(job,d,session,'explanation',allowed))
        .catch(()=>{/* The registered capture remains readable or explicitly unknown. */}).finally(()=>this.explanations.delete(path));
      return {state:'registered',H};
    }catch(error){this.explanations.delete(path);throw error;}
  }
  async receive(scope:ProjectChatScope,id:string,expected?:{H:string;requestId:string}){
    const draft=this.store.get(scope,id);
    if(expected){
      const status=this.resultStatus(draft,await this.implementationState(scope,draft));
      const selected=status.receipt??(status.current?{H:status.latest!.H,requestId:status.latest!.requestId}:null);
      if(canonical(selected)!==canonical(expected))throw new Error('project_work_result_receipt_changed');
    }
    const prior=this.receiving.get(id);if(prior)return prior;
    const operation=this.receiveOriginal(scope,id,expected);this.receiving.set(id,operation);try{return await operation;}finally{this.receiving.delete(id);}
  }
  private async receiveOriginal(scope:ProjectChatScope,id:string,expected?:{H:string;requestId:string}){
    let d=this.store.get(scope,id);if(!d.catalog||!d.source)throw new Error('project_work_original_not_registered');await this.verify(scope);
    const source=d.source,catalog=JSON.parse((await regular(d.catalog.path)).toString()),entry=catalog.entries[0] as ImplementationEntry;
    if(hash(canonical(catalog))!==d.catalog.sha256)throw new Error('project_work_fixed_input_changed');
    // A later supplement does not replace an already persisted receipt. Finish
    // that exact result before selecting the latest request (including no-change
    // or unfinished requests). Ambiguous/missing original results stay pending.
    if(d.delivery?.status==='pending'){
      const pending=d.delivery,q=await QueueStore.open(entry.store);let original:Row;
      try{
        const matches=q.issueImplementations().requests(source).filter(r=>r.result?.completeCapture&&(pending.requestId?r.id===pending.requestId&&implementationResultHead(r.result)===pending.H:r.result.status==='completed'&&r.result.H1===pending.H));
        if(matches.length!==1)throw new Error('project_work_pending_result_not_unique');
        original=matches[0]!;
        if(expected&&(expected.H!==pending.H||expected.requestId!==original.id))throw new Error('project_work_result_receipt_changed');
        for(const resource of original.plan.resourceRequests)if(!q.resources().settledOutcome(resource))throw new Error('implementation_original_resources_unresolved');
      }finally{q.close();}
      const controls=await this.controls(scope,source);await controls.report(source,original.id);
      try{
        const received=await receiveWorkResult({repositoryPath:entry.objects,executionWorkspace:original.plan.workspace,H:pending.H,previous:pending.previous,branch:pending.branch,workspace:pending.workspace,evidence:join(this.directory(d),'receipt-'+pending.H)});
        d=this.store.get(scope,id);d=this.save(scope,{...d,stage:'delivered',problem:null,delivery:{...pending,status:'received',problem:null}},'result_received',pending.H+' returned to the real project branch and result workspace');
        if(expected)return received;
      }catch(e){d=this.store.get(scope,id);this.save(scope,{...d,stage:'waiting_return',problem:problem(e),delivery:{...pending,problem:problem(e)}},'result_receipt_waiting',problem(e));throw e;}
    }
    const q=await QueueStore.open(entry.store);let latest:Row;
    try{const rows=q.issueImplementations().requests(source);latest=rows.findLast(r=>r.result?.status!=='cancelled_unstarted')!;
      if(expected&&(latest?.id!==expected.requestId||implementationResultHead(latest.result)!==expected.H))throw new Error('project_work_result_receipt_changed');
      const validNoChange=latest?.result?.status==='no_change'&&latest.result.completeCapture;
      const validChange=latest?.result?.status==='completed'&&latest.result.completeCapture&&latest.result.H1;
      if(!validNoChange&&!validChange){this.save(scope,{...d,stage:'waiting_return',problem:'project_work_result_not_complete'},'result_waiting','Latest original request has no complete committed result');throw new Error('project_work_result_not_complete');}
      for(const resource of latest.plan.resourceRequests)if(!q.resources().settledOutcome(resource))throw new Error('implementation_original_resources_unresolved');
    }finally{q.close();}
    const controls=await this.controls(scope,source);await controls.report(source,latest.id);
    const H=implementationResultHead(latest.result);
    if(latest.result.status==='no_change'&&(!H||d.delivery?.status==='received'&&d.delivery.H===H)){
      this.save(scope,{...d,stage:d.delivery?.status==='received'?'delivered':'no_change',problem:null},'no_change','Original complete no-change result retained; no new commit claimed');
      return {status:'no_change',newCommit:false};
    }
    if(!H)throw new Error('project_work_result_not_complete');
    if(d.delivery?.status==='received'&&d.delivery.H===H){
      try{return await receiveWorkResult({repositoryPath:entry.objects,executionWorkspace:latest.plan.workspace,H,previous:d.delivery.previous,branch:entry.target,workspace:d.delivery.workspace,evidence:join(this.directory(d),'receipt-'+H)});}
      catch(e){this.save(scope,{...d,stage:'waiting_return',problem:problem(e),delivery:{...d.delivery,status:'pending',problem:problem(e)}},'result_receipt_changed',problem(e));throw e;}
    }
    const previous=d.delivery?.status==='received'?d.delivery.H:d.delivery?.previous??null,workspace=join(this.directory(d),'result');
    if(d.delivery?.status==='pending'&&d.delivery.H!==H)throw new Error('project_work_previous_result_not_received');
    d=this.save(scope,{...d,stage:'waiting_return',delivery:{H,...(latest.result.status==='no_change'?{requestId:latest.id as string}:{}),previous,branch:entry.target,workspace,status:'pending',problem:null}},'result_receipt_requested','Original complete result; not another implementation');
    try{
      const result=await receiveWorkResult({repositoryPath:entry.objects,executionWorkspace:latest.plan.workspace,H,previous,branch:entry.target,workspace,evidence:join(this.directory(d),'receipt-'+H)});
      d=this.store.get(scope,id);this.save(scope,{...d,stage:'delivered',problem:null,delivery:{...d.delivery!,status:'received'}},'result_received',H+' returned to the real project branch and result workspace');return result;
    }catch(e){d=this.store.get(scope,id);this.save(scope,{...d,stage:'waiting_return',problem:problem(e),delivery:{...d.delivery!,problem:problem(e)}},'result_receipt_waiting',problem(e));throw e;}
  }
  async onFinished(scope:ProjectChatScope,target:SupplementTarget){const draft=this.store.list(scope).find(d=>d.source===target.source);if(draft)await this.receive(scope,draft.id);}
  async drain(){this.accepting=false;for(const job of [...this.active.values(),...this.explanations.values(),...this.issueProposals.values(),...this.issueReviews.values()]){job.stop=true;await Promise.allSettled([job.session?.close(),job.stopPeer?.()]);}await Promise.allSettled([...this.active.values(),...this.explanations.values(),...this.issueProposals.values(),...this.issueReviews.values()].map(j=>j.promise));await Promise.allSettled(this.receiving.values());this.store.close();}
}
