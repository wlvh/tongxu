import {randomUUID} from 'node:crypto';
import {implementationOutputBytes} from '../../src/implementation-capture.js';
import {setTimeout as delay} from 'node:timers/promises';
import {assertWorkCurrent,captureWorkBilling,sealWorkCurrent} from '../../src/project-work-current.js';
import {assertEndedHostCurrent,readEndedNativeImplementationFailure} from '../../src/implementation-readonly-failure.js';
import type {ImplementationGate} from '../../src/issue-implementation.js';
import assert from 'node:assert/strict';
import {readFile,writeFile,readdir,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {test,implementationProject} from './fixture.js';
import {hash} from '../../src/snapshot.js';
import {canonical} from '../../src/comparison.js';
import {exists,gitReadOnly} from '../../src/repair-workspace.js';
import {prepareIssueImplementation,runIssueImplementation,runValidationCorrection,validationCorrectionInput,type ImplementationRequest} from '../../src/issue-implementation.js';
import {observeValidationFailure} from '../../src/implementation-validation.js';
import {readImplementationResult} from '../../src/implementation-owner-feedback.js';

for(const scenario of ['correction-bootstrap','owner-baseline','generated-overlap','timeout-compaction','pass','correction','still-failing','changed','no-proof','first-failure','timeout','timeout-declined','permission','api','changed-api','changed-selection','default-api','changed-account','no-fee','git-mv','git-rm','plain-mv','timeout-mv','correction-mv','staged-conflict','unicode','file-to-dir','brackets','ignored-target','dir-to-file','staged-dir-to-file','group-mode','large-diff','long-wait','large-output','correction-output'])test('native implementation registered tests and final tree: '+scenario,async t=>{
 const f=await implementationProject(t,undefined,scenario.endsWith('dir-to-file'));
 const root=join(f.root,'native-validation');
 const body={goals:['Test the final tree'],nonGoals:[],preserve:[],acceptance:['Trim labels'],constraints:[]};
 const request:ImplementationRequest={schemaVersion:1,kind:'tongxu-issue-implementation',id:'native',task:hash('task'),
   adoptedScope:{adoption:hash('scope'),body,bodySha256:hash(canonical(body)),source:'fixture'},
   issue:{number:1,body:'trim',bodySha256:hash('trim'),adjudication:'fixture'},nativeExecution:'inherit',
   workspaceRequest:{...f.request,executionRoot:root,allowedPaths:[],projectFiles:true,nativeWorkingTree:true,
     authorization:{...f.request.authorization,maxRepairRounds:1}}};
 if(scenario==='generated-overlap')request.workspaceRequest.generatedDirectories=['dist'];
 const timeout=scenario.startsWith('timeout'),moved=scenario.endsWith('-mv');
 const api=['api','changed-api','changed-selection','default-api','changed-account','no-fee'].includes(scenario),implicit=scenario==='default-api';
 const correction=['correction-bootstrap','correction-output','correction-mv','correction','still-failing','first-failure','permission','api','changed-api','changed-selection','default-api','changed-account','no-fee'].includes(scenario);
 const endpoint=join(f.root,'account-endpoint'),selector=join(f.root,'selected-credential');
 let script=await readFile(f.config.codexExecutable,'utf8');
 if(api){
   const oldHome=process.env.CODEX_HOME,oldBase=process.env.OPENAI_BASE_URL;
   process.env.CODEX_HOME=f.root;
   t.after(()=>{
     if(oldHome===undefined)delete process.env.CODEX_HOME;else process.env.CODEX_HOME=oldHome;
     if(oldBase===undefined)delete process.env.OPENAI_BASE_URL;else process.env.OPENAI_BASE_URL=oldBase;
   });
   await writeFile(join(f.root,'auth.json'),'synthetic account A');
   if(implicit)process.env.OPENAI_BASE_URL='https://example.test/custom/private';
   await writeFile(endpoint,'https://api.example.test/v1');
   if(scenario==='changed-selection'){
     for(const k of ['OPENAI_API_KEY','CODEX_API_KEY']){
       const prior=process.env[k];process.env[k]='fixture-'+randomUUID();
       t.after(()=>{if(prior===undefined)delete process.env[k];else process.env[k]=prior;});
     }
     await writeFile(selector,'OPENAI_API_KEY');
     script=script.replace("model_provider:'openai'", "model_providers:{openai:{env_key:fs.readFileSync("+JSON.stringify(selector)+",'utf8')}},model_provider:'openai'");
   }
   script=script.replace("account:{type:'chatgpt'}","account:{type:'apiKey'}")
     .replace("model_provider:'openai'",implicit?"model_provider:null":"model_provider:'openai',openai_base_url:fs.readFileSync("+JSON.stringify(endpoint)+",'utf8')");
 }
 if(scenario==='permission'||scenario==='timeout-declined')script=script.replaceAll("approvalPolicy:'never'","approvalPolicy:'on-request'");
 const testCode=String.raw`
 const scenario='${scenario}',stored=trace+'.original';
 const compact={type:'contextCompaction',id:'compact-1'};
 const declined={type:'commandExecution',command:'touch declined-sample.txt',cwd:process.cwd(),id:'local-1',status:'declined',exitCode:null};
 const report=()=>finish({candidateH:context.taskAndEvidence.project.candidateH,decision:scenario==='owner-baseline'?'needs_owner':'implemented',report:'Fixture registered test'});
 const edit=wrong=>fs.writeFileSync('src/normalize.mjs','export function normalizeLabel(value,fallback="'+(wrong?'Wrong':'Untitled')+'"){return value.trim() || fallback;}\n// native\n');
 if(m.method==='thread/read'||m.method==='thread/resume'){
   thread=JSON.parse(fs.readFileSync(stored,'utf8'));thread.ephemeral=false;
   if(scenario==='correction-bootstrap'&&m.method==='thread/read'&&${implementationOutputBytes>20*1024*1024})
     for(let i=0;i<34;i++)emit({method:'account/rateLimits/updated',params:{sample:'x'.repeat(256*1024)}});
   if(scenario==='timeout-compaction'&&${implementationOutputBytes>19*1024*1024})thread.historyOutput='x'.repeat(17*1024*1024);
   thread.status={type:'idle'};thread.turns=[{id:'fixture-turn-1',status:${timeout}?'interrupted':'completed',items:scenario==='timeout-declined'?[declined]:scenario==='timeout-compaction'?[compact]:[]}];turn=1;
   emit({id:m.id,result:{thread,model:${api&&!implicit?"'fixture-astra'":"'fixture'"},modelProvider:'openai',reasoningEffort:${api&&!implicit?"'max'":"'high'"},cwd:thread.cwd,
     sandbox:{type:'readOnly',networkAccess:false},approvalPolicy:scenario==='permission'?'on-request':'never',instructionSources:[]}});return;
 }
 if(m.method==='thread/start'&&(m.params.dynamicTools?.length!==1||m.params.dynamicTools[0].name!=='tongxu_run_tests'||m.params.sandbox!==undefined))throw Error('fixture_profile_changed');
 if(!m.method&&m.id===0){
   if(m.result.decision!=='decline')throw Error('expected_decline');
   emit({method:'item/completed',params:{threadId:thread.id,turnId:current,completedAtMs:Date.now(),item:declined}});return;
 }
 if(!m.method&&m.id==='approval2'){
   if(m.result.decision!=='accept')throw Error('fixture_wrong_command_decision');
   edit(false);tool('tongxu_run_tests',{});return;
 }
 if(!m.method&&stage==='tongxu_run_tests'&&m.result){
   if(scenario==='timeout-declined'){
     emit({method:'item/started',params:{threadId:thread.id,turnId:current,item:{...declined,status:'inProgress'}}});
     emit({id:0,method:'item/commandExecution/requestApproval',params:{
       threadId:thread.id,turnId:current,kind:'command',environmentId:'local',itemId:declined.id,
       cwd:declined.cwd,command:declined.command,availableDecisions:['accept','cancel']}});return;
   }
   if(scenario==='timeout-compaction')for(const method of ['item/started','item/completed'])
     emit({method,params:{threadId:thread.id,turnId:current,completedAtMs:Date.now(),item:compact}});
   if(${timeout})return;
   if(scenario==='changed')fs.appendFileSync('src/normalize.mjs','// changed after test\n');
   if(${correction}&&turn===1&&JSON.parse(m.result.contentItems[0].text).passed){edit(true);tool('tongxu_run_tests',{});return;}
   report();return;
 }
 `;
 const marker="if(mode==='host-unavailable'&&turn===1)";
 assert.ok(script.includes(marker));
 await writeFile(f.config.codexExecutable,script.replace('const m=JSON.parse(line);','const m=JSON.parse(line);'+testCode)
   .replace(marker,`if(context.taskAndEvidence?.project){
     if(turn===2&&scenario==='permission'){emit({id:'approval2',method:'item/commandExecution/requestApproval',
       params:{threadId:thread.id,turnId:current,itemId:'check-node',command:'node --version',cwd:thread.cwd}});return;}
     if(scenario.endsWith('-output')){
       for(let i=0;i<72;i++)emit({method:'account/rateLimits/updated',params:{sample:'x'.repeat(256*1024)}});
     }
     if(scenario==='owner-baseline'){tool('tongxu_run_tests',{});return;}
     if(scenario==='generated-overlap'){fs.mkdirSync('dist');fs.writeFileSync('dist/stale.txt','tracked stale');report();return;}
     if(turn===1)fs.writeFileSync(stored,JSON.stringify(thread));edit(scenario==='still-failing'&&turn===2);if(turn===1){
       const git=(...args)=>process.getBuiltinModule('child_process').execFileSync('/usr/bin/git',args);
       if(scenario==='plain-mv')fs.renameSync('README.md','README.txt');
       else if(scenario.endsWith('-mv'))git('mv','README.md','README.txt');
       if(scenario==='git-rm')git('rm','README.md');
       if(scenario==='unicode')git('mv','README.md','报表 说明.md');
       if(scenario==='file-to-dir'){
         fs.unlinkSync('README.md');fs.mkdirSync('README.md');fs.writeFileSync('README.md/note.txt','Usage');
       }
       if(scenario==='brackets'){
         fs.mkdirSync('app/[id]',{recursive:true});git('mv','README.md','app/[id]/报表 说明.md');
       }
       if(scenario==='ignored-target'){
         fs.writeFileSync('.gitignore','*.txt');git('mv','README.md','README.txt');
       }
       if(scenario.endsWith('dir-to-file')){
         fs.unlinkSync('obsolete/helper.mjs');fs.rmdirSync('obsolete');fs.writeFileSync('obsolete','Usage');
         if(scenario==='staged-dir-to-file')git('add','--all');
       }
       if(scenario==='group-mode')fs.chmodSync('README.md',0o610);
       if(scenario==='large-diff')for(let i=0;i<22;i++)
         fs.writeFileSync('part-'+i+'.md',('sample line '+i+'\\n').repeat(30000));
       if(scenario==='staged-conflict'){git('add','src/normalize.mjs');edit(true);}
     }
     if(scenario==='no-proof')report();else tool('tongxu_run_tests',{});return;}`+marker));
 if(api){
   const choice={tool:'codex' as const,executable:f.config.codexExecutable,model:'fixture-astra',effort:'max',resolvedModel:null,
     role:'implementer' as const,project:{account:1,repository:2,nodeId:'REPO2'},settingsRevision:1,catalogObservedAt:new Date().toISOString()};
   if(!implicit)request.implementationAI={revision:1,scope:{account:{id:1},repository:{id:2,nodeId:'REPO2',fullName:'fixture/sample'}},roles:{implementer:choice}};
   const metadataDirectory=join(f.root,'api'),obs=await captureWorkBilling(f.config,metadataDirectory,()=>{},implicit?undefined:choice);
   const ref=await sealWorkCurrent(join(f.root,'route.json'),{metadataDirectory,implementationAI:request.implementationAI??null},obs.observedAt,86400000,[metadataDirectory]);
   const approved=assertWorkCurrent(ref);
   const apiApproval={routeSha256:hash(canonical(approved.codexApiAccount)),adoption:request.adoptedScope.adoption,
     delegation:hash('fixture delegation'),expiresAt:approved.expiresAt,approvedAt:new Date().toISOString(),checkSha256:ref.sha256};
   await writeFile(f.configPath,JSON.stringify({...f.config,timeoutMs:30000,billing:{mode:'selected_native_account',
     ...(scenario==='no-fee'?{}:{apiApproval}),
     evidence:ref.path,evidenceSha256:ref.sha256,observedAt:obs.observedAt,usageCreditsEnabled:false}}));
 }
 if(scenario==='long-wait')await writeFile(f.configPath,JSON.stringify({...f.config,timeoutMs:2700000}));
 if(timeout)await writeFile(f.configPath,JSON.stringify({...f.config,timeoutMs:10000}));
 const {plan,operation}=await prepareIssueImplementation(f.configPath,request,root);
 const sha=hash(await readFile(plan));
 let launches=0;
 const gate={async refresh(){},check(effect?:()=>void){effect?.();},unsent(){},beforeFirstInput(){},dispatch(){launches++;},correctionBootstrapEnded(){if(scenario!=='changed-api'&&scenario!=='changed-account'&&scenario!=='changed-selection')assert.fail();}};
 const state:any={phase:'returned',requestSha256:hash(canonical(request)),plan:{operationRoot:operation,request,path:plan,sha256:sha,workspace:join(root,'workspace')}};
 const decisions:Parameters<NonNullable<ImplementationGate['nativeCommandSession']>>[]=[];
 const entry={...gate,nativeCommandSession:(...args:Parameters<NonNullable<ImplementationGate['nativeCommandSession']>>)=>{decisions.push(args);}};
 const run=()=>runIssueImplementation(plan,sha,request,operation,entry);
 let result:any;
 if(scenario==='owner-baseline'){
   state.result=await run();
   assert.equal(state.result.status,'owner_decision_required');
   assert.equal(state.result.H1,null);
   assert.equal((await readImplementationResult(state)).baselineFailure.tests.passed,false);
   assert.equal(await exists(join(root,'workspace','.git','tongxu-writer.json')),false);
   assert.equal(launches,1);return;
 }
 if(scenario==='generated-overlap'){
   await assert.rejects(run,/project_output_overlaps_source/);
   assert.equal(await exists(join(operation,'attempt-1','post-repair-1','runtime')),false);return;
 }
 if(scenario==='no-fee'){
   await assert.rejects(run,/project_work_api_confirmation_required/);
   assert.equal(launches,0);return;
 }
 if(scenario==='staged-conflict'){
   await assert.rejects(run,/repair_preserved_index_requires_explicit_reconciliation/);
   assert.equal(await exists(join(operation,'result.json')),false);
   return;
 }
 if(timeout){
   const pending=run();
   if(scenario==='timeout-declined'){
     while(!decisions[0]?.[0].currentCommandApproval())await Promise.race([delay(20),pending]);
     const [session,respond]=decisions[0]!,current=session.currentCommandApproval()!;
     assert.ok(current.allowOnce);assert.equal(current.command,'touch declined-sample.txt');
     await respond(current.sha256,'decline');
     assert.equal(session.currentCommandApproval(),null);
   }
   await assert.rejects(pending,/executor_wait_timeout/);
   const options={controllerReturned:true,checkId:randomUUID(),generation:1};
   const interrupted={...state,operation:randomUUID(),reason:'executor_wait_timeout',phase:'active_or_unknown'};
   const proof=await readEndedNativeImplementationFailure(interrupted,options);
   if(scenario==='timeout-compaction'&&implementationOutputBytes>19*1024*1024)
     assert.ok((await readFile(join(proof.record.history,'stdout.ndjson'))).length>16*1024*1024);
   assert.equal(launches,1);
   assert.equal(proof.record.testToolResults.length,1);assert.equal(proof.record.testToolResults[0].passed,true);
   assert.deepEqual(proof.record.changed,[...(moved?['README.md','README.txt']:[]),'src/normalize.mjs']);
   assert.ok(proof.testClients.length>=2);
   const [client]=proof.testClients,kill=process.kill;
   const active=t.mock.method(process,'kill',(pid:number,signal?:number|string)=>{
     if(signal===0&&pid===client)return true;
     return kill(pid,signal as NodeJS.Signals);
   });
   try{assert.throws(()=>assertEndedHostCurrent(proof),/child_active_or_unknown/);}finally{active.mock.restore();}
   const retained=await readEndedNativeImplementationFailure(interrupted,{...options,retained:proof});
   assert.equal(retained.proofSha256,proof.proofSha256);assert.equal(launches,1);
   const file=join(operation,'tests','tool-'+proof.record.testToolResults[0].callId,'tool-0','stdout');
   await writeFile(file,'altered');
   assert.throws(()=>assertEndedHostCurrent(proof),/original_changed/);
   await assert.rejects(readEndedNativeImplementationFailure(interrupted,{...options,retained:proof}));
   return;
 }
 if(correction){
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
   if(scenario==='correction-bootstrap'){
     const {captureCorrectionBootstrap}=await import('../../src/implementation-validation.js');
     let captured:ReturnType<typeof captureCorrectionBootstrap>|undefined;
     const interrupted=runValidationCorrection(failure,request,ref,input,null,{...entry,
       refreshIssue:async()=>{throw Error('github_connection_unavailable');},
       correctionBootstrapEnded(value){captured=value;}});
     await assert.rejects(interrupted,/github_connection_unavailable/);
     assert.ok(captured);assert.equal(launches,1);
     const wire=await readFile(join(ref.nativeDirectory,'stdin.ndjson'),'utf8');
     assert.doesNotMatch(wire,/turn\/start/);assert.equal(wire.match(/thread\/read/g)?.length,2);
     if(implementationOutputBytes>20*1024*1024)assert.ok((await readFile(join(ref.nativeDirectory,'stdout.ndjson'))).length>16*1024*1024);
     const proof=()=>captureCorrectionBootstrap(ref.nativeDirectory,captured!.phase,captured!.reason,ref.inputSha256);
     assert.deepEqual(proof(),captured);
     await writeFile(join(ref.nativeDirectory,'stdin.ndjson'),wire+'{}\n');assert.throws(proof,/implementation_validation_bootstrap_unknown/);
     return;
   }
   if(scenario==='changed-account'){
     await writeFile(join(f.root,'auth.json'),'synthetic account B');
     await assert.rejects(runValidationCorrection(failure,request,ref,input,null,entry),/billing_route_changed/);
     assert.equal(launches,1);return;
   }
   if(scenario==='changed-api'||scenario==='changed-selection'){
     if(scenario==='changed-selection')await writeFile(selector,'CODEX_API_KEY');
     else await writeFile(endpoint,'https://api.example.test/other');
     await assert.rejects(runValidationCorrection(failure,request,ref,input,null,entry),/billing_route_unverified/);
     assert.equal(launches,1);return;
   }
   const pending=runValidationCorrection(failure,request,ref,input,null,entry);
   if(scenario==='permission'){
     const until=Date.now()+12000;
     while(!decisions[1]?.[0].currentCommandApproval()&&Date.now()<until)
       await Promise.race([delay(20),pending.then(()=>assert.fail('missing approval'))]);
     assert.equal(decisions.length,2);
     const [session,submit]=decisions[1]!,command=session.currentCommandApproval()!;
     assert.equal(command.command,'node --version');assert.equal(session.sessionId,failure.record.sessionId);
     await assert.rejects(submit('0'.repeat(64),'accept'),/native_command_approval_changed/);
     await submit(command.sha256,'accept');
     assert.equal(session.currentCommandApproval(),null);
   }
   result=await pending;
   if(scenario==='permission'){
     const {IssueImplementationControls}=await import('../../src/issue-implementation-controls.js');
     const recovery={...state,id:request.id,task:request.task,H0:request.workspaceRequest.candidate.H,result:null};
     const read=()=>IssueImplementationControls.prototype['releasedCorrection'](recovery);
     assert.equal((await read()).H1,result.H1);
     const directory=join(operation,'validation-correction');
     const handoff=join(directory,(await readdir(directory)).find(p=>/^handoff-.*-1\.json$/.test(p))!);
     const original=await readFile(handoff);
     await writeFile(handoff,JSON.stringify({...JSON.parse(original.toString()),sessionContinuity:'new_implementer_context'}));
     await assert.rejects(read,/implementation_validation_recovery_writer_changed/);
     await writeFile(handoff,original);assert.equal(launches,2);
   }
   if(api)assert.equal(result.nativeRuntime.billingRoute,'native_api_account');
   assert.equal(result.nativeSessionResumed,true);
   if(scenario==='still-failing'){
     assert.equal(result.status,'failed');assert.equal(result.H1,null);
     assert.equal((await readImplementationResult({...state,result})).tests.passed,false);
     assert.equal(await exists(join(operation,'validation-correction','post-repair')),false);
     return;
   }
 }else result=await run();
 assert.equal(result.status,'completed');
 if(scenario==='long-wait')assert.equal(JSON.parse(await readFile(plan,'utf8')).timeoutMs,2700000);
 if(scenario.endsWith('-output'))assert.ok((await readFile(join(operation,'implementer','stdout.ndjson'))).length>16*1024*1024);
 assert.equal(launches,correction?2:1);
 const corrected=correction,parent=corrected?join(operation,'validation-correction'):operation;
 const hostTest=scenario==='no-proof'||scenario==='changed';
 if(hostTest)assert.equal(result.projectValidationCallId,undefined);
 else{
   assert.ok(result.projectValidationCallId);
   assert.deepEqual(await readdir(join(parent,'tests')),['tool-'+result.projectValidationCallId]);
 }
 assert.equal(await exists(join(parent,corrected?'post-repair':'attempt-1/post-repair-1')),hostTest);
 if(scenario==='large-diff')assert.ok(Buffer.byteLength(result.diff)>8*1024*1024&&result.diff.includes('part-21.md'));
 if(scenario==='unicode')assert.equal(await gitReadOnly(state.plan.workspace,['rev-parse',result.H1+':报表 说明.md']),
   await gitReadOnly(state.plan.workspace,['rev-parse',result.H0+':README.md']));
 if(scenario==='file-to-dir')assert.equal(await gitReadOnly(state.plan.workspace,['show',result.H1+':README.md/note.txt']),'Usage');
 if(scenario==='brackets'||scenario==='ignored-target'){
   const path=scenario==='brackets'?'app/[id]/报表 说明.md':'README.txt';
   assert.equal(await gitReadOnly(state.plan.workspace,['rev-parse',result.H1+':'+path]),
     await gitReadOnly(state.plan.workspace,['rev-parse',result.H0+':README.md']));
 }
 if(scenario.endsWith('dir-to-file'))assert.equal(await gitReadOnly(state.plan.workspace,['show',result.H1+':obsolete']),'Usage');
 if(scenario==='group-mode')assert.deepEqual(result.changed,['src/normalize.mjs']);
 if(moved||scenario==='git-rm'){
   const workspace=state.plan.workspace;
   const files=(await gitReadOnly(workspace,['ls-tree','-r','--name-only',result.H1])).split('\n');
   assert.equal(files.includes('README.md'),false);
   assert.equal(files.includes('README.txt'),moved);
   if(moved)assert.equal(await gitReadOnly(workspace,['rev-parse',result.H1+':README.txt']),
     await gitReadOnly(workspace,['rev-parse',result.H0+':README.md']));
   assert.deepEqual(result.changed,['README.md',...(moved?['README.txt']:[]),'src/normalize.mjs']);
 }
 state.result=result;
 assert.equal((await readImplementationResult(state)).H1,result.H1);
 if(result.projectValidationCallId){
   const log=join(parent,'tests','tool-'+result.projectValidationCallId,'tool-0/stdout');
   await writeFile(log,'changed');
   await assert.rejects(readImplementationResult(state),/implementation_validation_capture_changed/);
 }
});
