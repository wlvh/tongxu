import {supplementBatches,projectPlanBatches} from './verification.js';
import {join} from 'node:path';
import {canonical} from './comparison.js';
import {exists,regular} from './repair-workspace.js';
import {writeFixed} from './project-work-runtime.js';
import type {EndedRepairSupplement,RepairInboxItem,SupplementTarget} from './project-chat.js';
import type {ReviewedSupplement} from './project-supplement-review.js';
import type {ProjectContract} from './project-repair.js';
import {projectTestPlan} from './project-repair.js';
import {hash} from './snapshot.js';
import {readFailedValidationTests,type ValidationUse} from './implementation-validation.js';
import type {ValidationFailureProof} from './implementation-validation.js';
import type {FirstSendProof} from './implementation-first-send.js';
import {sameSupplementEnvironment} from './project-supplement-planning.js';

export type FormalProjectWork={id:string;account:number;repository:number;nodeId:string;target:SupplementTarget};
// Only the consuming controller may supply liveOperation, after its own turn starts.
export type PublishedHandoffProgress={liveOperation?:string;recovery?:
  {kind:'first_input';proof:FirstSendProof}|{kind:'validation';proof:ValidationFailureProof}};
export type PublishedSupplementCheck={target:SupplementTarget;requestId:string;text:string;ended:EndedRepairSupplement}&PublishedHandoffProgress;
export type FormalRepairInboxItem=RepairInboxItem&{revision?:ReviewedSupplement};
export type RepairCheckpoint='before-repair'|'after-repair';
export type ReadRepairInbox=(work:FormalProjectWork,operation:string,round:number,H:string,executionKind:string,recheck?:string[],fits?:(items:FormalRepairInboxItem[])=>boolean,prior?:FormalRepairInboxItem[])=>Promise<FormalRepairInboxItem[]>;
const path=(directory:string,round:number,checkpoint:RepairCheckpoint)=>join(directory,'repair-inbox-'+round+(checkpoint==='after-repair'?'-after':'')+'.json');

export async function readRepairInbox(directory:string,round:number,work:FormalProjectWork,checkpoint:RepairCheckpoint='before-repair',
  retain?:(path:string,bytes:Buffer)=>void):Promise<FormalRepairInboxItem[]|null>{
  const file=path(directory,round,checkpoint);
  if(!await exists(file))return null;
  const bytes=await regular(file,512*1024),saved=JSON.parse(bytes.toString());
  if(canonical(saved.work)!==canonical(work)||saved.round!==round||!Array.isArray(saved.items))
    throw new Error('formal_repair_inbox_binding_changed');
  retain?.(file,bytes);
  return saved.items;
}

export async function freezeRepairInbox(directory:string,round:number,work:FormalProjectWork,items:FormalRepairInboxItem[],checkpoint:RepairCheckpoint='before-repair'){
  const bytes=canonical({round,work,items});
  if(Buffer.byteLength(bytes)>512*1024)throw new Error('project_supplement_context_limit');
  await writeFixed(path(directory,round,checkpoint),bytes);
  return items;
}

export const repairSupplementTest=(revision:ReviewedSupplement)=>'supplement-'+revision.inputSha256.slice(0,20);
export type AdoptedRepairRevision=Pick<RepairInboxItem,'requestId'|'originalRequestId'>&{revision:ReviewedSupplement};
export const adoptedRepairRevisions=(items:FormalRepairInboxItem[]):AdoptedRepairRevision[]=>items.flatMap(item=>
  item.revision?[{requestId:item.requestId,originalRequestId:item.originalRequestId,revision:item.revision}]:[]);

export const formalRepairRevisions=(prior:AdoptedRepairRevision[]|undefined,items:FormalRepairInboxItem[])=>
  [...new Map([...(prior??[]),...adoptedRepairRevisions(items)].map(item=>[item.requestId,item])).values()];
export function formalRepairEnvironment(revisions:AdoptedRepairRevision[]){
  const requirements=revisions.flatMap(({revision})=>revision.validationEnvironment?[revision.validationEnvironment]:[]),expected=requirements[0];
  if(expected&&requirements.some(other=>!sameSupplementEnvironment(expected,other)))
    throw new Error('formal_project_work_test_environment_incompatible');
  return expected;
}

export async function verifiedRepairSupplementTests(verification:Record<string,any>,H:string,revisions:AdoptedRepairRevision[]=[],use:ValidationUse='execution'){
  const {result,imageId}=await readFailedValidationTests(verification.directory,verification.plan,false,undefined,use);
  const environment=revisions.flatMap(({revision})=>revision.validationEnvironment?[revision.validationEnvironment]:[]);
  if(!result.passed||verification.binding.candidate.H!==H||hash(canonical(result))!==verification.binding.testResultCanonicalSha256||
     environment.some(expected=>expected.imageId!==imageId||expected.imageId!==verification.plan.project.expectedImage))
    throw new Error('formal_fixed_supplement_test_capture_changed');
  return result;
}

export async function formalRepairSupplementPlan(original:ProjectContract,path:string,revisions:AdoptedRepairRevision[]){
  const plan=await formalRepairSupplementDefinition(original,path,revisions);
  if(!plan)return null;
  await writeFixed(path,plan.bytes);
  return plan.project;
}

export async function formalRepairSupplementDefinition(original:ProjectContract,path:string,revisions:AdoptedRepairRevision[]){
  if(!revisions.length)return null;
  const {plan,dependencyHash}=await projectTestPlan(original);
  const expected=formalRepairEnvironment(revisions);
  if(expected&&(original.expectedImage&&original.expectedImage!==expected.imageId||
    !sameSupplementEnvironment(expected,{testPlanSha256:original.testPlanSha256,executor:plan.executor!,imageId:expected.imageId,dependencySha256:dependencyHash})))
    throw new Error('formal_project_work_test_environment_incompatible');
  const bytes=supplementPlanBytes(plan,revisions);
  if(Buffer.byteLength(bytes)>1024*1024)throw Error('project_supplement_context_limit');
  projectPlanBatches(JSON.parse(bytes));
  return {bytes,project:{...original,testPlan:path,testPlanSha256:hash(bytes),...(expected?{expectedImage:expected.imageId}:{})}};
}

// Used both when reserving the inbox and when writing its registered plan.
export function supplementPlanBytes(plan:Awaited<ReturnType<typeof projectTestPlan>>['plan'],revisions:AdoptedRepairRevision[]){
  const tools=revisions.map(({revision})=>({
    id:repairSupplementTest(revision),argv:[plan.executor!.node,'--input-type=module','--eval',revision.validation.script],timeoutMs:30000
  }));
  return canonical({...plan,...supplementBatches(tools)});
}
