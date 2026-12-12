import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {readCodingWorkflowSource} from '../../src/coding-workflow-source.js';
import {canonical} from '../../src/comparison.js';
import {readImplementationResult} from '../../src/implementation-owner-feedback.js';
import {prepareIssueImplementation,runIssueImplementation,type ImplementationRequest} from '../../src/issue-implementation.js';
import {ProjectChat,type ProjectChatScope} from '../../src/project-chat.js';
import {QueueStore} from '../../src/queue-store.js';
import {IssueImplementationControls,supplementTestPlan} from '../../src/issue-implementation-controls.js';
import {testProject} from '../../src/project-repair.js';
import {git} from '../../src/repair-workspace.js';
import {hash} from '../../src/snapshot.js';
import {dockerProtocolFixture} from '../w2/docker-protocol-fixture.js';
import {docker,implementationProject,test} from './fixture.js';

for(const tested of [true,false])test('a no-change clarification binds only its own verified test on the existing commit '+tested,async t=>{
 const f=await implementationProject(t),root=join(f.root,'clarification'),H=f.request.candidate.H;
 const protocol=await dockerProtocolFixture(t,docker.endpoint);
 const originalImage=(await protocol.read()).image as string;
 const requirement='Document the existing default label',inputSha256=hash(requirement),requestId='supplement-'+randomUUID();
 const scope={goals:[requirement],nonGoals:[],preserve:[],acceptance:['A blank label defaults to Untitled'],constraints:[]};
 const script="import assert from 'node:assert/strict';import {normalizeLabel} from './src/normalize.mjs';assert.equal(normalizeLabel('  '),'Untitled');assert.equal(normalizeLabel(' X '),'X');";
 const tool=(id:string,code:string)=>({id,argv:[protocol.config.node,'--input-type=module','--eval',code],timeoutMs:30000});
 const old=tool('work-acceptance',script.replace("'Untitled'","'Legacy'")),unrelated=tool('presence',"import {statSync} from 'node:fs';if(!statSync('src/index.mjs').isFile())throw Error('missing entry');");
 const oldPath=join(f.root,'old-confirmed-tests.json'),oldBytes=canonical({schemaVersion:2,executor:protocol.config,tools:[old,unrelated]});
 await writeFile(oldPath,oldBytes);
 const amendment={inputSha256,reviewRun:hash('fixture exact review'),requirement,acceptance:scope.acceptance,validation:{description:'Existing label default',script,
   replaces:[{ref:old.id+'@'+hash(canonical(old)),retired:'The previous default was Legacy',retained:['A nonblank label is trimmed']}]},replies:[]};
 const previous={testPlan:oldPath,testPlanSha256:hash(oldBytes)};
 const testPlan=join(f.root,'clarification-tests.json'),bytes=await supplementTestPlan(previous,amendment);
 assert.deepEqual(JSON.parse(bytes).tools.map((t:any)=>t.id),[unrelated.id,'supplement-'+inputSha256.slice(0,20)]);
 await writeFile(testPlan,bytes);
 const program=await readFile(f.config.codexExecutable,'utf8'),marker="if(stage==='tongxu_read_file'){readHash";
 assert.ok(program.includes(marker));
 const finish="finish({candidateH:context.candidate.H,decision:'no_change',report:'The existing implementation already satisfies the clarification.'});return;";
 const missing="if(!globalThis.observedMissing){globalThis.observedMissing=true;tool('tongxu_read_file',{path:'src/optional-does-not-exist.mjs'});return;}if(v.unavailable!=='not_regular_project_file')throw Error('missing path observation required');";
 await writeFile(f.config.codexExecutable,program.replace(marker,(tested?"if(stage==='tongxu_read_file'){"+missing+"tool('tongxu_run_tests',{});return;}if(stage==='tongxu_run_tests'){":"if(stage==='tongxu_read_file'){")+finish+'}'+marker));
 const task=hash('test task'),target={source:'fixture-work',requestId:'first',operation:randomUUID(),task};
 const request:ImplementationRequest={schemaVersion:1,kind:'tongxu-issue-implementation',id:requestId,task:hash('clarification'),
   issue:{number:74,body:requirement,bodySha256:inputSha256,adjudication:'Fixture approved clarification'},adoptedScope:{adoption:hash('fixture scope'),body:scope,bodySha256:hash(canonical(scope)),source:'Fixture'},
   workflowPrompt:(await readCodingWorkflowSource()).prompt('engineering_owner'),workspaceRequest:{...f.request,projectFiles:true,allowedPaths:[],executionRoot:root,testPlan,testPlanSha256:hash(bytes)},
   continuation:{logicalOwner:task,originalTarget:target,predecessor:{requestId:target.requestId,operation:target.operation,H1:H,resultSha256:hash('predecessor')},
     supplement:{id:requestId,text:requirement},amendment,history:[]}};
 const prepared=await prepareIssueImplementation(f.configPath,request,root),sha256=hash(await readFile(prepared.plan));
 const result=await runIssueImplementation(prepared.plan,sha256,request,prepared.operation,{refresh:async()=>{},unsent:()=>{},check:effect=>effect?.(),dispatch:()=>{}});
 const state={id:requestId,task:request.task,H0:H,operation:randomUUID(),result,plan:{path:prepared.plan,sha256,request,operationRoot:prepared.operation,workspace:join(root,'workspace')}};
 const report=await readImplementationResult(state);
 assert.equal(report.status,'no_change');assert.equal(report.H1,null);assert.equal(report.coveringCandidate,tested?H:undefined);
 assert.equal(await git(state.plan.workspace,['rev-parse','HEAD']),H);
 // Supply the registered row at the storage boundary. Both consumers below read the real ended capture.
 const records={findState:()=>state,state:()=>state};
 const stored=t.mock.method(QueueStore,'open',async()=>({issueImplementations:()=>records,close(){}} as unknown as QueueStore));
 try{
   let predecessorImage=originalImage;
   const reader=Object.assign(Object.create(IssueImplementationControls.prototype) as Pick<IssueImplementationControls,'readSupplement'>,{readEntry:async()=>({entry:{store:'fixture',repository:'fixture/project'},historical:false}),
     boundSupplement:async()=>request,supplementSource:async()=>({ready:true,reason:null}),
     predecessorVerification:async()=>({imageId:predecessorImage}),active:new Map()});
   const outcome=await reader.readSupplement(target,requestId,requirement);
   assert.equal(outcome.delivered,true);assert.equal(outcome.adopted,true);
   assert.equal(outcome.coveringCandidate,tested?H:null);assert.equal(outcome.successful,tested);
   const visits:string[]=[];
   const rows=[{id:'first',compiled:requestId,text:requirement},{id:'next',compiled:null,text:'next'}];
   const chat=Object.assign(Object.create(ProjectChat.prototype),{accepting:true,supplementAdmissions:new Map(),targetSupplements:()=>rows,supplementText:(r:typeof rows[number])=>r.text,
     supplements:{read:async(_scope:unknown,_target:unknown,compiled:string|null)=>{visits.push(compiled??'next');return compiled?outcome:{ready:false};}}});
   await chat.processSupplements({account:{id:1},repository:{id:2,nodeId:'fixture'}} as ProjectChatScope,target,true);
   assert.deepEqual(visits,tested?[requestId,'next']:[requestId]);
   if(tested){
     predecessorImage='sha256:'+'b'.repeat(64);
     const changed=await reader.readSupplement(target,requestId,requirement);
     assert.equal(changed.coveringCandidate,null);
     assert.equal(changed.successful,false);
   }
 }finally{stored.mock.restore();}
 if(tested){
   assert.equal(report.testCandidateBinding.candidate.H,H);assert.equal(report.testCandidateBinding.testPlanSha256,hash(bytes));
   const additive=await supplementTestPlan(previous,{...amendment,validation:{description:'Additional check only',script}});
   const path=join(f.root,'additive-tests.json');await writeFile(path,additive);
   const plan=JSON.parse(await readFile(prepared.plan,'utf8'));
   const incompatible=await testProject(state.plan.workspace,join(f.root,'additive-test-run'),{...plan.project,testPlan:path,testPlanSha256:hash(additive)});
   assert.equal(incompatible.executionHealthy,true);assert.equal(incompatible.passed,false);
   assert.equal(incompatible.tools.find(t=>t.id===old.id)?.exitCode,1);assert.equal(await readFile(oldPath,'utf8'),oldBytes);
   const receipt=join(prepared.operation,'tests','tool-'+report.projectValidationCallId,'tool-0','stdout'),saved=await readFile(receipt);
   await writeFile(receipt,'different output');
   await assert.rejects(readImplementationResult(state),/validation_capture_changed/);await writeFile(receipt,saved);
 }
});
