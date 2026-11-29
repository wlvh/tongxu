import {canonical} from './comparison.js';
import {lstatSync,readFileSync,realpathSync} from 'node:fs';
import {hash} from './snapshot.js';
import {regular} from './repair-workspace.js';
import {parsePlan} from './verification.js';
import {bindProjectTestToCandidate,projectModelTestResult,projectTestPlan,type ProjectContract} from './project-repair.js';
import {readFailedValidationTests} from './implementation-validation.js';
import {ordinaryValidationId,validationRef} from './project-work-contract.js';
import {join,dirname} from 'node:path';
import type {AdoptedRepairRevision} from './formal-repair-inbox.js';
import type {WorkIntegrationCriteria} from './project-work-integration-preview.js';

export type FormalWorkTest=Pick<ProjectContract,'testPlan'|'testPlanSha256'|'dependencyHash'>;
type TestPlanRef=Pick<FormalWorkTest,'testPlan'|'testPlanSha256'>;
export type FormalWorkVerification={
  directory:string;
  plan:{workspace:string;candidate:ProjectContract['sourceCandidate'];project:ProjectContract};
  tests:ReturnType<typeof projectModelTestResult>;
  binding:Awaited<ReturnType<typeof bindProjectTestToCandidate>>;
};

export function needsFormalWorkTest(criteria:WorkIntegrationCriteria|undefined,formalTestSha256:string){
  return !!criteria&&criteria.testPlanSha256!==formalTestSha256;
}

export function missingHistoricalWorkTest(request:Record<string,any>,criteria:WorkIntegrationCriteria|undefined){
  return !!criteria&&!!request.workflowReview&&request.projectWorkTest===undefined&&
    criteria.requirements.requirementSha256===hash(request.material.issue.body)&&needsFormalWorkTest(criteria,request.project.testPlanSha256);
}

export function formalWorkReplacements(revisions:AdoptedRepairRevision[]){
  return [...new Set(revisions.flatMap(({revision})=>revision.validation.replaces?.map(change=>change.ref)??[]))];
}

export async function effectiveFormalWorkTest(work:FormalWorkTest|null|undefined,revisions:AdoptedRepairRevision[],root:string,independent?:{testPlanSha256:string;dependencyHash?:string|null}){
  const shared=work&&work.testPlanSha256===independent?.testPlanSha256;
  if(shared&&independent.dependencyHash!==undefined&&work.dependencyHash!==independent.dependencyHash)
    throw new Error('formal_project_work_test_environment_incompatible');
  const replacements=formalWorkReplacements(revisions);
  if(!replacements.length&&!shared)return {test:work??null};
  if(!work)throw new Error('formal_project_work_test_replacement_unverified');
  const {bytes,plan}=await projectTestPlan({...work,generatedDirectories:[]});
  // Filter original definitions before parsing can normalize their shape.
  const original=JSON.parse(bytes.toString()) as {tools:typeof plan.tools};
  for(const ref of replacements)
    if(!original.tools.some(tool=>ordinaryValidationId(tool.id)&&validationRef(tool)===ref))
      throw new Error('formal_project_work_test_replacement_unverified');
  const tools=original.tools.filter(tool=>!replacements.includes(validationRef(tool)));
  if(shared||!tools.length)return {test:null};
  const effective=canonical({...original,tools}),testPlanSha256=hash(effective);
  return {bytes:effective,test:{...work,testPlan:join(root,'work-test-plan-'+testPlanSha256+'.json'),testPlanSha256}};
}

export function assertFormalTestPlan(ref:TestPlanRef,reason:string){
  try{
    const stat=lstatSync(ref.testPlan);
    if(stat.isFile()&&stat.nlink===1&&stat.size<=1024*1024&&realpathSync(ref.testPlan)===ref.testPlan&&
       hash(readFileSync(ref.testPlan))===ref.testPlanSha256)return;
  }catch{/* Unavailable originals are also a reason to wait. */}
  throw new Error(reason);
}

export async function checkFormalWorkTests(independent:TestPlanRef,work:FormalWorkTest){
  const bytes=await regular(independent.testPlan).catch(()=>{throw new Error('formal_independent_test_plan_changed');});
  if(hash(bytes)!==independent.testPlanSha256)throw new Error('formal_independent_test_plan_changed');
  const formal=parsePlan(JSON.parse(bytes.toString()));
  const {plan}=await projectTestPlan({...work,generatedDirectories:[]}).catch(()=>{throw new Error('formal_project_work_test_plan_changed');});
  if(formal.schemaVersion!==2||canonical(formal.executor)!==canonical(plan.executor)||
     formal.dependencyDirectory!==plan.dependencyDirectory)
    throw new Error('formal_project_work_test_environment_incompatible');
  for(const tool of plan.tools){
    const registered=formal.tools.find(other=>other.id===tool.id);
    if(registered&&canonical(tool)!==canonical(registered))
      throw new Error('formal_project_work_test_definition_conflict');
  }
}

export async function verifiedFormalWorkTests(work:FormalWorkTest,proof:FormalWorkVerification|undefined,H:string,
  revisions:AdoptedRepairRevision[]=[],workspace?:string,independent?:{testPlanSha256:string;dependencyHash?:string|null}){
  try{
    const root=dirname(workspace??proof?.plan.workspace??'.');
    const {test}=await effectiveFormalWorkTest(work,revisions,root,independent);
    if(!test&&!proof)return undefined;
    if(!test||!proof||proof.binding.candidate.H!==H||proof.binding.testPlanSha256!==test.testPlanSha256||
       proof.plan.project.testPlan!==test.testPlan||proof.plan.project.testPlanSha256!==test.testPlanSha256||
       proof.plan.project.dependencyHash!==test.dependencyHash||!proof.plan.project.projectFiles||
       workspace!==undefined&&proof.plan.workspace!==workspace)
      throw new Error('formal_project_work_test_capture_changed');
    const {result}=await readFailedValidationTests(proof.directory,proof.plan,false);
    if(!result.passed||canonical(projectModelTestResult(result))!==canonical(proof.tests)||
       canonical(await bindProjectTestToCandidate(proof.plan.workspace,proof.binding.candidate,result))!==canonical(proof.binding))
      throw new Error('formal_project_work_test_capture_changed');
    return proof;
  }catch{
    throw new Error('formal_project_work_test_capture_changed');
  }
}
