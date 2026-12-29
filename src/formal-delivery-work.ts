import {canonical} from './comparison.js';
import {dirname,join} from 'node:path';
import {formalWorkCriteria,ProjectWork} from './project-work.js';
import {IssueImplementationControls} from './issue-implementation-controls.js';
import {assertFormalDeliveryFile,sameFormalPR,type FixedDeliveryFile,type FormalPRCoordinates} from './formal-delivery-context.js';
import type {FormalFrozenRequest} from './formal-review-host.js';
import type {FormalProjectWork} from './formal-repair-inbox.js';
import type {FormalCombinationBinding} from './project-work.js';
import {ProjectWorkStore,type ProjectDevelopment,type ProjectIssue,type ProjectWorkDraft} from './project-work-store.js';
import {matchesWorkIssue,withSharedIssueFacts,workIssueFactView} from './project-issue-facts.js';
import {hash} from './snapshot.js';
import {ProjectChat,type ProjectChatScope} from './project-chat.js';
import {QueueStore} from './queue-store.js';
import {FormalReviewControls} from './formal-review-controls.js';
import type {FormalDeliveryContext} from './formal-delivery-context.js';
import type {WorkIntegrationCriteria} from './project-work-integration-preview.js';

type WorkAssociation={work:FormalProjectWork;version:number;workflowRevision?:string;current:boolean;linked:boolean;combinations:FormalCombinationBinding[];
  originalStore:string;H0?:string;receivedHead?:string;criteria?:WorkIntegrationCriteria;
  issueFacts?:Pick<ProjectWorkDraft,'issue'|'issueFacts'>};
type WorkVersion=ProjectWorkDraft|NonNullable<ProjectWorkDraft['prior']>[number];

function workQueueHints(root:string,version:WorkVersion,development?:ProjectDevelopment){
 if(version.sourceStore)return [version.sourceStore];
 const directory=dirname(version.catalog!.path),stores=[join(directory,'queue'),join(directory,'development','queue')];
 // Older work kept the project grant in its preparation or the project store.
 for(const grant of [version.preparation?.registeredDevelopment,development])
  if(grant&&/^[0-9a-f-]{36}$/.test(grant.work)&&Number.isSafeInteger(grant.version)&&grant.version>0)
   stores.push(join(root,'works',grant.work,'version-'+grant.version,'development','queue'));
 return [...new Set(stores)];
}

/** Locate the original ordinary work before any formal request exists. A
 * retained task link takes precedence over the original unique Issue/head
 * lookup. A historical link can require review without authorizing reuse. */
export function ordinaryFormalWork(configuration:FixedDeliveryFile,candidate:FormalPRCoordinates,
  issue:{number:number;bodySha256:string}):WorkAssociation|null{
 let drafts;
 try{drafts=ProjectWorkStore.formalDrafts(configuration,candidate.repository,issue.number,candidate.H);}
 catch(error){throw new Error('formal_delivery_current_work_source_required',{cause:error});}
 const matches:WorkAssociation[]=[];
 for(const {root,account,repositoryId,nodeId,draft,combinations,development} of drafts)for(const version of [draft,...draft.prior??[]]){
  const refs=combinations.filter(binding=>binding.version===version.version);
  const workHead=version.delivery?.H===candidate.H;
  const candidateHead=workHead||refs.length>0;
  if(!version.catalog||!version.source){
   if(candidateHead)throw new Error('formal_original_project_work_changed');
   continue;
  }
  const originalIssue=version.issue??draft.issue;
  if(!candidateHead&&version.delivery?.status==='received'){
   const originals=[];
   for(const store of workQueueHints(root,version,development)){
    try{
     const original=QueueStore.ordinaryFormalTarget(store,version.source,version.requestId);
     if(original?.catalogSha256===version.catalog.sha256&&original.issue===originalIssue.number)originals.push(original);
    }catch{/* These are locators. Absence or a failed read establishes no relationship. */}
   }
   if(originals.length>1)throw new Error('project_work_multiple_current_prs');
   const retained=originals[0];
   if(retained?.settled&&retained.links.length&&retained.links.every(link=>
      link.repository.toLowerCase()===candidate.repository.toLowerCase()&&!sameFormalPR(link,candidate)&&link.H!==candidate.H))continue;
  }
  const catalog=JSON.parse(assertFormalDeliveryFile(version.catalog).toString()),entry=catalog.entries?.[0];
  if(catalog.kind!=='tongxu-issue-implementation-catalog'||catalog.entries?.length!==1||entry?.id!==version.source||
     typeof entry.repository!=='string'||entry.repository.toLowerCase()!==candidate.repository.toLowerCase()||
     entry.workRequestId&&entry.workRequestId!==version.requestId||
     version.sourceStore&&entry.store!==version.sourceStore)
   throw new Error('formal_original_project_work_changed');
  const original=QueueStore.ordinaryFormalTarget(entry.store,version.source,version.requestId);
  if(!original){
   if(candidateHead)throw new Error('formal_original_project_work_changed');
   continue;
  }
  const {target,links,workflow}=original,linked=links.some(link=>sameFormalPR(link,candidate));
  const exact=links.filter(link=>link.current&&sameFormalPR(link,candidate)&&link.H===candidate.H&&link.B===candidate.B&&link.target===candidate.target);
  const otherCurrent=links.some(link=>link.current&&link.H===candidate.H&&!sameFormalPR(link,candidate));
  if(!linked&&(!candidateHead||otherCurrent))continue;
  if(exact.length&&links.some(link=>link.current&&link.H===candidate.H&&
     (!sameFormalPR(link,candidate)||link.B!==candidate.B||link.target!==candidate.target)))
   throw new Error('project_work_multiple_current_prs');
  if(originalIssue.number!==issue.number||originalIssue.bodySha256!==issue.bodySha256)
   throw new Error('formal_original_project_work_changed');
  const workflowRevision=workflow?.executionContract==='coding-loop-v2'?workflow.revision:undefined;
  if(workflowRevision!==version.preparation?.workflowPrompt?.revision)throw new Error('formal_original_project_work_changed');
  const registered=refs.some(ref=>ref.source.repository.toLowerCase()===candidate.repository.toLowerCase()&&
    ref.source.B===candidate.B&&ref.source.target===candidate.target);
  // A validated combination can advance the PR already linked to the work.
  // Contradictory links to this same new commit still require resolution.
  const current=version===draft&&!draft.stopRequested&&!original.stopped&&version.delivery?.status==='received'&&
    (workHead||registered)&&(exact.length>0||(!linked||registered)&&!links.some(link=>link.H===candidate.H));
  matches.push({work:{id:draft.id,account,repository:repositoryId,nodeId,target},version:version.version,workflowRevision,current,linked,combinations:refs,
    originalStore:entry.store,H0:version.preparation?.H,receivedHead:version.delivery?.H,
    ...(original.coverage?.H===version.delivery?.H?{criteria:original.coverage?.criteria}:{}),
    ...(version===draft&&!draft.stopRequested&&!original.stopped?{issueFacts:{issue:draft.issue,issueFacts:draft.issueFacts}}:{})});
 }
 const linked=matches.filter(match=>match.linked),selected=linked.length?linked:matches;
 const current=selected.filter(match=>match.current);
 if(current.length>1||(!linked.length||!current.length)&&selected.length>1||new Set(selected.map(match=>match.work.id)).size>1)
  throw new Error('project_work_multiple_current_prs');
 const original=current[0]??selected[0];
 if(!original)return null;
 if(original.issueFacts){
  const {account,repository,nodeId}=original.work;
  original.issueFacts=withSharedIssueFacts(original.issueFacts,drafts.filter(d=>d.account===account&&d.repositoryId===repository&&d.nodeId===nodeId).map(d=>d.draft));
 }
 return original;
}

/** Use the original reviewed requirements only after checking the freshly read
 * bytes against the accepted fact revisions of this exact linked work. */
export function projectFormalIssue(configuration:FixedDeliveryFile|undefined,candidate:FormalPRCoordinates,
  basis:{number:number;bodySha256:string},observed:Pick<ProjectIssue,'number'|'url'|'body'>){
 if(!configuration||hash(observed.body)===basis.bodySha256)return {issue:observed};
 const work=ordinaryFormalWork(configuration,candidate,basis)?.issueFacts;
 if(!work?.issueFacts?.length||!matchesWorkIssue(work,observed))return {issue:observed};
 return {issue:{...observed,body:work.issue.body},issueVersion:workIssueFactView(work)};
}

export function assertOrdinaryFormalWork(ordinary:WorkAssociation|null,request?:FormalFrozenRequest){
 if(!ordinary?.workflowRevision)return;
 const binding=request?.projectCombination,criteria=formalWorkCriteria(binding);
 if(!request||request.workflowReview?.correctness.revision!==ordinary.workflowRevision||
    canonical(request.projectWork)!==canonical(ordinary.work)||binding?.workId!==ordinary.work.id||binding.version!==ordinary.version||
    !criteria||request.projectWorkTest?.testPlanSha256!==criteria.testPlanSha256||!ordinary.current&&!request.previousOperation||
    ordinary.combinations.length>0&&!ordinary.combinations.some(ref=>canonical(ref)===canonical(binding)))
  throw new Error('formal_delivery_review_required');
}

export type OrdinaryCompositionWork={context:FormalDeliveryContext;store:string;work:FormalProjectWork;
  workflowRevision?:string;binding:FormalCombinationBinding};

/** Only a retained PR link or a registered combination locates a member work.
 * The most recent accepted requirement must be covered by the stated candidate. */
export function ordinaryCompositionWork(context:FormalDeliveryContext,ordinary:WorkAssociation|null,candidate:FormalPRCoordinates,
  issue:{number:number;bodySha256:string}):OrdinaryCompositionWork|undefined{
 if(!ordinary||!ordinary.linked&&!ordinary.combinations.length)return;
 const {work,criteria,H0,receivedHead,version}=ordinary;
 if(!ordinary.current||!criteria||!H0||!receivedHead)throw new Error('formal_composition_work_verification_pending');
 const matching=ordinary.combinations.filter(binding=>binding.H===candidate.H&&binding.source.B===candidate.B&&binding.source.target===candidate.target&&
   binding.source.repository.toLowerCase()===candidate.repository.toLowerCase()&&canonical(formalWorkCriteria(binding))===canonical(criteria));
 const binding=matching.length===1?matching[0]:matching.length===0&&receivedHead===candidate.H&&H0===candidate.B?
   {workId:work.id,version,issueBodySha256:issue.bodySha256,H:candidate.H,kind:'direct' as const,criteria,
     source:{repository:candidate.repository,target:candidate.target,H0,H:receivedHead,B:candidate.B}}:undefined;
 if(!binding)throw new Error('formal_composition_work_verification_pending');
 return {context,store:ordinary.originalStore,work,workflowRevision:ordinary.workflowRevision,binding};
}

/** The work reference is taken from the original formal request and the
 * settings stored by the operator. A merge command supplies no work paths. */
export function storedDeliveryWork(
  configuration:Pick<FormalDeliveryContext,'projectWork'|'implementation'>&Partial<Pick<FormalDeliveryContext,'plan'|'catalog'|'sources'>>,
  request:Pick<FormalFrozenRequest,'projectWork'|'projectCombination'|'previousOperation'|'executionKind'>&
    {candidate:Pick<FormalFrozenRequest['candidate'],'repository'|'H'|'B'|'target'>},issue:ProjectIssue,
  scopeProvider?:(scope:ProjectChatScope)=>Promise<ProjectChatScope>,
  readMemberIssue?:(number:number,scope:ProjectChatScope)=>Promise<ProjectIssue>,verifiedReleaseBase?:string
){
 const use=async<T>(repository:string,read:(work:ProjectWork,scope:ProjectChatScope,target:FormalProjectWork)=>Promise<T>)=>{
  const target=request.projectWork;
  if(!configuration.projectWork||!target)throw new Error('formal_delivery_current_work_source_required');
  const shared=request.projectCombination?.shared,plan=shared&&configuration.plan?JSON.parse(assertFormalDeliveryFile(configuration.plan).toString()):null;
  if(shared&&(!plan?.projectSecretary||typeof plan.projectSecretary.root!=='string'||!configuration.catalog||!configuration.sources))
    throw new Error('formal_delivery_current_work_source_required');
  let currentIssue=issue;
  let memberScope:ProjectChatScope|undefined;
  let members:ReturnType<ProjectWork['storedSharedMembers']>=[];
  const reader=async(number:number)=>{
    if(number===issue.number)return currentIssue;
    const member=members.find(value=>value.issue.number===number)?.issue;
    if(member&&memberScope&&readMemberIssue)return readMemberIssue(number,memberScope);
    if(member&&request.executionKind==='fixture')return member;
    throw new Error('formal_delivery_requirements_changed');
  };
  let work:ProjectWork,controls:IssueImplementationControls|undefined;
  const openControls=async(scope:ProjectChatScope)=>{
    if(!controls){
      const ref=configuration.implementation??work.emptyCatalogReference();
      controls=await IssueImplementationControls.load(ref.path,ref.sha256,scope.repository.fullName,reader,async()=>{});
      controls.setWorkIssue((source,basis,observed)=>work.implementationIssueBasis(scope,source,basis,observed));
      const original=controls;
      controls.setSupplementReview((input,kind,verification)=>{
        const group=shared?ProjectChat.observeSharedSupplementMember(plan.projectSecretary.root,scope,input.requestId.slice('supplement-'.length)):null;
        return work.approvedSupplement(group,input,kind,verification,()=>original.supplementMemberVerification(input.target));
      });
      await controls.includeGenerated(shared?members.map(({catalog})=>catalog):[work.storedDeliveryCatalog(scope,target.id)]);
    }
    return controls;
  };
  let formal:FormalReviewControls|undefined;
  const formalMember=shared?async(scope:ProjectChatScope,member:FormalProjectWork['target'],receipt:string,text:string,number:number)=>{
    const catalog=configuration.catalog!,sources=configuration.sources!.filter(source=>source.repository.toLowerCase()===repository.toLowerCase());
    formal??=await FormalReviewControls.load(catalog.path,catalog.sha256,sources,new Set(sources.map(source=>source.id)),undefined,undefined,
      undefined,undefined,undefined,(binding,readTest,supplement)=>work.checkFormalCombination(scope,binding,readTest,supplement),
      (...args)=>work.recoverFormalCombination(scope,...args),configuration.projectWork);
    return formal.workRepairInbox(member,receipt,text,undefined,undefined,undefined,true,number);
  }:undefined;
  work=await ProjectWork.open(configuration.projectWork,(_scope,number)=>reader(number),async()=>{},openControls,undefined,undefined,true,
    shared?{root:plan.projectSecretary.root,formalMember}:undefined);
  try{
    const saved=work.storedDeliveryScope(target,repository);
    const scope=scopeProvider?await scopeProvider(saved):saved;
    if(scope.account.id!==saved.account.id||scope.repository.id!==saved.repository.id||
       scope.repository.nodeId!==saved.repository.nodeId||scope.repository.fullName!==saved.repository.fullName)
      throw new Error('formal_original_project_work_changed');
    if(scopeProvider)currentIssue={...issue,defaultBranch:scope.repository.defaultBranch,defaultHead:verifiedReleaseBase??scope.repository.defaultHead};
    if(shared){
      memberScope=scope;
      members=work.storedSharedMembers(scope,request.projectCombination!);
    }
    return await read(work,scope,target);
  }finally{await work.drain();await controls?.drain();}
 };
 return {
  verify:(binding:FormalCombinationBinding)=>{
    const c=request.candidate;
    if((!request.previousOperation&&binding.H!==c.H)||binding.source.B!==c.B||
       binding.source.target!==c.target||binding.source.repository!==c.repository)
      throw new Error('formal_original_project_work_changed');
    return use(c.repository,(work,scope,target)=>work.storedDeliveryCheckpoint(scope,target,binding));
  },
  recover:(original:FormalProjectWork,candidate:FormalFrozenRequest['candidate'],frozen:Pick<ProjectIssue,'number'|'url'|'body'>,planSha256?:string)=>{
    if(canonical(original)!==canonical(request.projectWork))throw new Error('formal_original_project_work_changed');
    return use(candidate.repository,(work,scope,target)=>work.recoverFormalCombination(scope,target,candidate,frozen,planSha256));
  }
 };
}
