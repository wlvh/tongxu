import {canonical} from './comparison.js';
import {lstatSync,readFileSync,realpathSync} from 'node:fs';
import {hash} from './snapshot.js';
import {regular} from './repair-workspace.js';
import {projectPlanBatches,allProjectTools,supplementBatches} from './verification.js';
import {bindProjectTestToCandidate,projectModelTestResult,projectTestPlan,type ProjectContract} from './project-repair.js';
import {readFailedValidationTests,type ValidationUse} from './implementation-validation.js';
import {ordinaryValidationId,validationRef} from './project-work-contract.js';
import {join,dirname} from 'node:path';
import type {AdoptedRepairRevision} from './formal-repair-inbox.js';
import type {WorkIntegrationCriteria} from './project-work-integration-preview.js';

export type FormalWorkTest=Pick<ProjectContract,'testPlan'|'testPlanSha256'|'dependencyHash'>&Partial<Pick<ProjectContract,'generatedDirectories'>>;
type TestPlanRef=Pick<FormalWorkTest,'testPlan'|'testPlanSha256'>;
export type FormalWorkVerification={
  directory:string;
  plan:{workspace:string;candidate:ProjectContract['sourceCandidate'];project:ProjectContract};
  tests:ReturnType<typeof projectModelTestResult>;
  binding:Awaited<ReturnType<typeof bindProjectTestToCandidate>>;
  independent?:true;
};

export function needsFormalWorkTest(criteria:WorkIntegrationCriteria|undefined,formalTestSha256:string){
  return !!criteria&&criteria.testPlanSha256!==formalTestSha256;
}

export function missingHistoricalWorkTest(request:Record<string,any>,criteria:WorkIntegrationCriteria|undefined){
  return !!criteria&&!!request.workflowReview&&request.projectWorkTest===undefined&&
    criteria.requirements.requirementSha256===hash(request.material.issue.body)&&needsFormalWorkTest(criteria,request.project.testPlanSha256);
}

export function mayRevalidatePublishedWorkTest(request:Record<string,any>,criteria:WorkIntegrationCriteria|undefined,proof?:FormalWorkVerification){
  return !!criteria&&!!request.workflowReview&&!proof&&
    (!request.projectWorkTest||request.projectWorkTest.testPlanSha256===criteria.testPlanSha256);
}

export function formalWorkReplacements(revisions:AdoptedRepairRevision[]){
  return [...new Set(revisions.flatMap(({revision})=>revision.validation.replaces?.map(change=>change.ref)??[]))];
}

export async function effectiveFormalWorkTest(work:FormalWorkTest|null|undefined,revisions:AdoptedRepairRevision[],root:string){
  const replacements=formalWorkReplacements(revisions);
  if(!replacements.length)return {test:work??null};
  if(!work)throw new Error('formal_project_work_test_replacement_unverified');
  const {bytes,plan}=await projectTestPlan({generatedDirectories:[],...work});
  // Filter original definitions before parsing can normalize their shape.
  const original=allProjectTools(JSON.parse(bytes.toString())) as {tools:typeof plan.tools};
  for(const ref of replacements)
    if(!original.tools.some(tool=>ordinaryValidationId(tool.id)&&validationRef(tool)===ref))
      throw new Error('formal_project_work_test_replacement_unverified');
  const tools=original.tools.filter(tool=>!replacements.includes(validationRef(tool)));
  if(!tools.length)return {test:null};
  const effective=canonical({...original,...supplementBatches(tools)}),testPlanSha256=hash(effective);
  return {bytes:effective,test:{...work,testPlan:join(root,'work-test-plan-'+testPlanSha256+'.json'),testPlanSha256}};
}

// The independent run must have seen the same Git-free checkout, pinned
// dependencies, and mounts as the ordinary validation would have seen.
export async function equivalentFormalWorkExecution(work:FormalWorkTest,proof:Pick<FormalWorkVerification,'directory'|'plan'>,use:ValidationUse='execution'){
  const {directory,plan}=proof,project=plan.project;
  if(work.testPlanSha256!==project.testPlanSha256||work.dependencyHash!==project.dependencyHash||
     !project.projectFiles||project.materialView||project.generatedDirectories.length)return undefined;
  assertFormalTestPlan(work,'formal_project_work_test_plan_changed');
  const {result}=await readFailedValidationTests(directory,plan,false,undefined,use);
  if(!result.passed||result.sourceInput.executionView!=='project_candidate_checkout'||result.sourceInput.gitMetadataMounted!==false)
    return undefined;
  const {dependencies}=await projectTestPlan(project);
  for(const [i] of result.tools.entries()){
    const {paths}=JSON.parse((await regular(join(directory,'tool-'+i,'execution.json'))).toString());
    if(paths.work!==join(directory,'candidate-checkout')||paths.readOnlyWork!==true||
       (paths.dependencies??null)!==(dependencies??null)||paths.outputMounts?.length||
       paths.resultDirectory!==join(directory,'output',String(i)))return undefined;
  }
  return result;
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
  const groups=projectPlanBatches(JSON.parse(bytes.toString()));
  const formal={...groups[0]!,tools:groups.flatMap(p=>p.tools)};
  const {plan}=await projectTestPlan({generatedDirectories:[],...work}).catch(()=>{throw new Error('formal_project_work_test_plan_changed');});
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
  revisions:AdoptedRepairRevision[]=[],workspace?:string,independent?:{testPlanSha256:string;dependencyHash?:string|null},use:ValidationUse='execution'){
  try{
    const root=dirname(workspace??proof?.plan.workspace??'.');
    const {test}=await effectiveFormalWorkTest(work,revisions,root);
    if(!test&&!proof)return undefined;
    if(!test||!proof||proof.binding.candidate.H!==H||!proof.plan.project.projectFiles||
       workspace!==undefined&&proof.plan.workspace!==workspace)
      throw new Error('formal_project_work_test_capture_changed');
    const registered=proof.independent?work:test;
    if(proof.binding.testPlanSha256!==registered.testPlanSha256||proof.plan.project.testPlanSha256!==registered.testPlanSha256||
       proof.plan.project.dependencyHash!==registered.dependencyHash||
       canonical(proof.plan.project.generatedDirectories)!==canonical(registered.generatedDirectories??[])||
       (proof.independent?independent?.testPlanSha256!==work.testPlanSha256:proof.plan.project.testPlan!==test.testPlan))
      throw new Error('formal_project_work_test_capture_changed');
    const result=proof.independent?await equivalentFormalWorkExecution(work,proof,use):(await readFailedValidationTests(proof.directory,proof.plan,false,undefined,use)).result;
    if(!result?.passed||canonical(projectModelTestResult(result))!==canonical(proof.tests)||
       canonical(await bindProjectTestToCandidate(proof.plan.workspace,proof.binding.candidate,result))!==canonical(proof.binding))
      throw new Error('formal_project_work_test_capture_changed');
    return proof;
  }catch{
    throw new Error('formal_project_work_test_capture_changed');
  }
}

// Keep the result and Docker originals checked before the synchronous
// registration transaction. Their identities must still match at admission.
export function historicalWorkOriginals(proof:{directory:string;plan:{project:Pick<ProjectContract,'testPlan'>};tests:FormalWorkVerification['tests']}){
  const {directory,plan}=proof;
  const paths=[plan.project.testPlan,...['result.json','test-intent.json','test-progress.json','input.json'].map(name=>join(directory,name))];
  for(const dir of [join(directory,'runtime','probe'),...proof.tests.tools.map((_:unknown,i:number)=>join(directory,'tool-'+i))])
    paths.push(...['execution.json','stdout','stderr'].map(name=>join(dir,name)));
  for(const [i,tool] of proof.tests.tools.entries())
    if(tool.coverage)paths.push(join(directory,'output',String(i),'result.json'));
  const identity=(path:string)=>{
    const stat=lstatSync(path,{bigint:true,throwIfNoEntry:false});
    if(!stat?.isFile()||stat.nlink!==1n||realpathSync(path)!==path)throw new Error('formal_historical_work_test_capture_changed');
    return [stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join('/');
  };
  const originals=paths.map(path=>[path,identity(path)] as const);
  return ()=>{
    if(originals.some(([path,original])=>identity(path)!==original))throw new Error('formal_historical_work_test_capture_changed');
  };
}
