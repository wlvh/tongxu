import {canonical} from './comparison.js';
import {lstatSync,readFileSync,realpathSync} from 'node:fs';
import {hash} from './snapshot.js';
import {regular} from './repair-workspace.js';
import {parsePlan} from './verification.js';
import {bindProjectTestToCandidate,projectModelTestResult,projectTestPlan,type ProjectContract} from './project-repair.js';
import {readFailedValidationTests} from './implementation-validation.js';
import type {WorkIntegrationCriteria} from './project-work-integration-preview.js';

export type FormalWorkTest=Pick<ProjectContract,'testPlan'|'testPlanSha256'|'dependencyHash'>;
type TestPlanRef=Pick<FormalWorkTest,'testPlan'|'testPlanSha256'>;
export type FormalWorkVerification={
  directory:string;
  plan:{workspace:string;candidate:ProjectContract['sourceCandidate'];project:ProjectContract};
  tests:ReturnType<typeof projectModelTestResult>;
  binding:Awaited<ReturnType<typeof bindProjectTestToCandidate>>;
};

export function needsFormalWorkTest(criteria:WorkIntegrationCriteria|undefined,issueSha256:string,formalTestSha256:string){
  return !!criteria&&criteria.requirements.requirementSha256!==issueSha256&&criteria.testPlanSha256!==formalTestSha256;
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

export async function verifiedFormalWorkTests(work:FormalWorkTest,proof:FormalWorkVerification|undefined,H:string){
  try{
    if(!proof||proof.binding.candidate.H!==H||proof.binding.testPlanSha256!==work.testPlanSha256||
       proof.plan.project.testPlan!==work.testPlan||proof.plan.project.testPlanSha256!==work.testPlanSha256||
       proof.plan.project.dependencyHash!==work.dependencyHash||!proof.plan.project.projectFiles)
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
