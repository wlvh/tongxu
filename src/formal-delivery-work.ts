import {canonical} from './comparison.js';
import {formalWorkCriteria,ProjectWork} from './project-work.js';
import {IssueImplementationControls} from './issue-implementation-controls.js';
import {assertFormalDeliveryFile,sameFormalPR,type FixedDeliveryFile,type FormalPRCoordinates} from './formal-delivery-context.js';
import type {FormalFrozenRequest} from './formal-review-host.js';
import type {FormalProjectWork} from './formal-repair-inbox.js';
import type {FormalCombinationBinding} from './project-work.js';
import {ProjectWorkStore,type ProjectIssue} from './project-work-store.js';
import type {ProjectChatScope} from './project-chat.js';
import {QueueStore} from './queue-store.js';

type WorkAssociation={work:FormalProjectWork;version:number;workflowRevision?:string;current:boolean;linked:boolean;combinations:FormalCombinationBinding[]};

/** Locate the original ordinary work before any formal request exists. A
 * retained task link takes precedence over the original unique Issue/head
 * lookup. A historical link can require review without authorizing reuse. */
export function ordinaryFormalWork(configuration:FixedDeliveryFile,candidate:FormalPRCoordinates,
  issue:{number:number;bodySha256:string}):WorkAssociation|null{
 let drafts;
 try{drafts=ProjectWorkStore.formalDrafts(configuration,candidate.repository,issue.number,candidate.H);}
 catch(error){throw new Error('formal_delivery_current_work_source_required',{cause:error});}
 const matches:WorkAssociation[]=[];
 for(const {account,repositoryId,nodeId,draft,combinations} of drafts)for(const version of [draft,...draft.prior??[]]){
  const refs=combinations.filter(binding=>binding.version===version.version);
  const candidateHead=version.delivery?.H===candidate.H||refs.length>0;
  if(!version.catalog||!version.source){
   if(candidateHead)throw new Error('formal_original_project_work_changed');
   continue;
  }
  const catalog=JSON.parse(assertFormalDeliveryFile(version.catalog).toString()),entry=catalog.entries?.[0];
  if(catalog.kind!=='tongxu-issue-implementation-catalog'||catalog.entries?.length!==1||entry?.id!==version.source||
     typeof entry.repository!=='string'||entry.repository.toLowerCase()!==candidate.repository.toLowerCase()||
     entry.workRequestId&&entry.workRequestId!==version.requestId)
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
  if(draft.issue.number!==issue.number||draft.issue.bodySha256!==issue.bodySha256)
   throw new Error('formal_original_project_work_changed');
  const workflowRevision=workflow?.executionContract==='coding-loop-v2'?workflow.revision:undefined;
  if(workflowRevision!==version.preparation?.workflowPrompt?.revision)throw new Error('formal_original_project_work_changed');
  const current=version===draft&&!draft.stopRequested&&!original.stopped&&version.delivery?.status==='received'&&
    (linked?exact.length>0:!links.some(link=>link.H===candidate.H));
  matches.push({work:{id:draft.id,account,repository:repositoryId,nodeId,target},version:version.version,workflowRevision,current,linked,combinations:refs});
 }
 const linked=matches.filter(match=>match.linked),selected=linked.length?linked:matches;
 const current=selected.filter(match=>match.current);
 if(current.length>1||(!linked.length||!current.length)&&selected.length>1||new Set(selected.map(match=>match.work.id)).size>1)
  throw new Error('project_work_multiple_current_prs');
 return current[0]??selected[0]??null;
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

/** The work reference is taken from the original formal request and the
 * settings stored by the operator. A merge command supplies no work paths. */
export function storedDeliveryWork(
  configuration:{projectWork?:FixedDeliveryFile;implementation?:FixedDeliveryFile},
  request:FormalFrozenRequest,issue:ProjectIssue,scopeProvider?:(scope:ProjectChatScope)=>Promise<ProjectChatScope>
){
 const use=async<T>(repository:string,read:(work:ProjectWork,scope:ProjectChatScope,target:FormalProjectWork)=>Promise<T>)=>{
  const target=request.projectWork;
  if(!configuration.projectWork||!target)throw new Error('formal_delivery_current_work_source_required');
  let currentIssue=issue;
  const reader=async(number:number)=>{
    if(number!==issue.number)throw new Error('formal_delivery_requirements_changed');
    return currentIssue;
  };
  let work:ProjectWork,controls:IssueImplementationControls|undefined;
  const openControls=async(scope:ProjectChatScope)=>{
    if(!controls){
      const ref=configuration.implementation??work.emptyCatalogReference();
      controls=await IssueImplementationControls.load(ref.path,ref.sha256,scope.repository.fullName,reader,async()=>{});
      await controls.includeGenerated([work.storedDeliveryCatalog(scope,target.id)]);
    }
    return controls;
  };
  work=await ProjectWork.open(configuration.projectWork,(_scope,number)=>reader(number),async()=>{},openControls,undefined,undefined,true);
  try{
    const saved=work.storedDeliveryScope(target,repository);
    const scope=scopeProvider?await scopeProvider(saved):saved;
    if(scope.account.id!==saved.account.id||scope.repository.id!==saved.repository.id||
       scope.repository.nodeId!==saved.repository.nodeId||scope.repository.fullName!==saved.repository.fullName)
      throw new Error('formal_original_project_work_changed');
    if(scopeProvider)currentIssue={...issue,defaultBranch:scope.repository.defaultBranch,defaultHead:scope.repository.defaultHead};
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
