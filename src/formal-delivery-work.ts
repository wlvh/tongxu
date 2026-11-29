import {canonical} from './comparison.js';
import {ProjectWork} from './project-work.js';
import {IssueImplementationControls} from './issue-implementation-controls.js';
import type {FixedDeliveryFile} from './formal-delivery-context.js';
import type {FormalFrozenRequest} from './formal-review-host.js';
import type {FormalProjectWork} from './formal-repair-inbox.js';
import type {FormalCombinationBinding} from './project-work.js';
import type {ProjectIssue} from './project-work-store.js';
import type {ProjectChatScope} from './project-chat.js';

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
