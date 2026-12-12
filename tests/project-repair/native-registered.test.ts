import assert from 'node:assert/strict';
import {readFile,writeFile,readdir,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {test,implementationProject} from './fixture.js';
import {hash} from '../../src/snapshot.js';
import {canonical} from '../../src/comparison.js';
import {exists} from '../../src/repair-workspace.js';
import {prepareIssueImplementation,runIssueImplementation,runValidationCorrection,validationCorrectionInput,type ImplementationRequest} from '../../src/issue-implementation.js';
import {observeValidationFailure} from '../../src/implementation-validation.js';
import {readImplementationResult} from '../../src/implementation-owner-feedback.js';

for(const scenario of ['pass','correction','still-failing','changed','no-proof','first-failure'])test('native implementation registered tests and final tree: '+scenario,async t=>{
 const f=await implementationProject(t);
 const root=join(f.root,'native-validation');
 const body={goals:['Test the final tree'],nonGoals:[],preserve:[],acceptance:['Trim labels'],constraints:[]};
 const request:ImplementationRequest={schemaVersion:1,kind:'tongxu-issue-implementation',id:'native',task:hash('task'),
   adoptedScope:{adoption:hash('scope'),body,bodySha256:hash(canonical(body)),source:'fixture'},
   issue:{number:1,body:'trim',bodySha256:hash('trim'),adjudication:'fixture'},nativeExecution:'inherit',
   workspaceRequest:{...f.request,executionRoot:root,allowedPaths:[],projectFiles:true,nativeWorkingTree:true,
     authorization:{...f.request.authorization,maxRepairRounds:1}}};
 const {plan,operation}=await prepareIssueImplementation(f.configPath,request,root);
 const sha=hash(await readFile(plan));
 let launches=0;
 const gate={async refresh(){},check(effect?:()=>void){effect?.();},unsent(){},beforeFirstInput(){},dispatch(){launches++;},correctionBootstrapEnded(){assert.fail();}};
 const state:any={phase:'returned',requestSha256:hash(canonical(request)),plan:{operationRoot:operation,request,path:plan,sha256:sha,workspace:join(root,'workspace')}};
 const script=await readFile(f.config.codexExecutable,'utf8');
 const testCode=String.raw`
 const scenario='${scenario}',stored=trace+'.original';
 const report=()=>finish({candidateH:context.taskAndEvidence.project.candidateH,decision:'implemented',report:'Fixture registered test'});
 const edit=wrong=>fs.writeFileSync('src/normalize.mjs','export function normalizeLabel(value,fallback="'+(wrong?'Wrong':'Untitled')+'"){return value.trim() || fallback;}\n// native\n');
 if(m.method==='thread/read'||m.method==='thread/resume'){
   thread=JSON.parse(fs.readFileSync(stored,'utf8'));thread.ephemeral=false;
   thread.status={type:'idle'};thread.turns=[{id:'fixture-turn-1',status:'completed'}];turn=1;
   emit({id:m.id,result:{thread,model:'fixture',modelProvider:'openai',reasoningEffort:'high',cwd:thread.cwd,
     sandbox:{type:'readOnly',networkAccess:false},approvalPolicy:'never',instructionSources:[]}});return;
 }
 if(m.method==='thread/start'&&(m.params.dynamicTools?.length!==1||m.params.dynamicTools[0].name!=='tongxu_run_tests'||m.params.sandbox!==undefined))throw Error('fixture_profile_changed');
 if(!m.method&&stage==='tongxu_run_tests'&&m.result){
   if(scenario==='changed')fs.appendFileSync('src/normalize.mjs','// changed after test\n');
   if((scenario==='correction'||scenario==='still-failing'||scenario==='first-failure')&&turn===1&&JSON.parse(m.result.contentItems[0].text).passed){edit(true);tool('tongxu_run_tests',{});return;}
   report();return;
 }
 `;
 const marker="if(mode==='host-unavailable'&&turn===1)";
 assert.ok(script.includes(marker));
 await writeFile(f.config.codexExecutable,script.replace('const m=JSON.parse(line);','const m=JSON.parse(line);'+testCode)
   .replace(marker,`if(context.taskAndEvidence?.project){if(turn===1)fs.writeFileSync(stored,JSON.stringify(thread));edit(scenario==='still-failing'&&turn===2);if(scenario==='no-proof')report();else tool('tongxu_run_tests',{});return;}`+marker));
 const run=()=>runIssueImplementation(plan,sha,request,operation,gate);
 let result:any;
 if(scenario==='correction'||scenario==='still-failing'||scenario==='first-failure'){
   await assert.rejects(run,/implementation_registered_tests_failed/);
   assert.equal((await readdir(join(operation,'tests'))).length,2);
   const failure=await observeValidationFailure(state);
   assert.equal(failure.record.tests.passed,false);
   state.validationFailure=failure.record;
   if(scenario==='first-failure'){
     const record=failure.record,receipt=join(record.testsDirectory,'result.json');
     state.result={status:'failed',H1:null,report:record.report,sessionId:record.sessionId,completeCapture:true,
       treeSha256:record.treeSha256,testsDirectory:record.testsDirectory,tests:JSON.parse(await readFile(receipt,'utf8')),
       failureClosure:{failureSha256:hash(canonical(record)),lease:failure.lease,originalFilesPreserved:true,newModelRequests:0}};
     assert.equal((await readImplementationResult(state)).tests.passed,false);
     assert.equal(launches,1);
     await writeFile(receipt,'{}');
     await assert.rejects(readImplementationResult(state),/implementation_validation_original_changed/);
     return;
   }
   const input=validationCorrectionInput(failure,request,null);
   const ref={nativeDirectory:join(operation,'validation-correction','native'),failureSha256:hash(canonical(failure.record)),inputSha256:hash(input),definition:null};
   state.validationCorrection=ref;await mkdir(join(operation,'validation-correction'),{mode:0o700});
   result=await runValidationCorrection(failure,request,ref,input,null,gate);
   assert.equal(result.nativeSessionResumed,true);
   if(scenario==='still-failing'){
     assert.equal(result.status,'failed');assert.equal(result.H1,null);
     assert.equal((await readImplementationResult({...state,result})).tests.passed,false);
     assert.equal(await exists(join(operation,'validation-correction','post-repair')),false);
     return;
   }
 }else result=await run();
 assert.equal(result.status,'completed');
 assert.equal(launches,scenario==='correction'?2:1);
 const corrected=scenario==='correction',parent=corrected?join(operation,'validation-correction'):operation;
 const hostTest=scenario==='no-proof'||scenario==='changed';
 if(hostTest)assert.equal(result.projectValidationCallId,undefined);
 else{
   assert.ok(result.projectValidationCallId);
   assert.deepEqual(await readdir(join(parent,'tests')),['tool-'+result.projectValidationCallId]);
 }
 assert.equal(await exists(join(parent,corrected?'post-repair':'attempt-1/post-repair-1')),hostTest);
 state.result=result;
 assert.equal((await readImplementationResult(state)).H1,result.H1);
 if(result.projectValidationCallId){
   const log=join(parent,'tests','tool-'+result.projectValidationCallId,'tool-0/stdout');
   await writeFile(log,'changed');
   await assert.rejects(readImplementationResult(state),/implementation_validation_capture_changed/);
 }
});
