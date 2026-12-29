import test,{type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdir,readFile,writeFile,rename,readdir,symlink} from 'node:fs/promises';
import {join} from 'node:path';
import {canonical} from '../../src/comparison.js';
import {hash} from '../../src/snapshot.js';
import {IssueImplementations,implementationOperationGuard} from '../../src/issue-implementation-store.js';
import {IssueImplementationControls} from '../../src/issue-implementation-controls.js';
import {prepareIssueImplementation,runIssueImplementation,type ImplementationRequest} from '../../src/issue-implementation.js';
import {readImplementationResult} from '../../src/implementation-owner-feedback.js';
import {observeValidationFailure,requireValidationFailure} from '../../src/implementation-validation.js';
import {retainedProjectAdditions} from '../../src/implementation-edits.js';
import {exists,git,RepairTools,tree,treeHash,type Grant} from '../../src/repair-workspace.js';
import {assertWorkCurrent,captureWorkBilling,sealWorkCurrent} from '../../src/project-work-current.js';
import {QueueStore} from '../../src/queue-store.js';
import {dockerProtocolFixture} from '../w2/docker-protocol-fixture.js';
import {fixture} from '../w5/repair-fixture.js';

// Explicit local protocol programs. No external account, Docker daemon or model.
async function setup(t:TestContext){
 const f=await fixture(t,'project-implementation'),engine=await dockerProtocolFixture(t);
 const objects=join(f.root,'source'),root=join(f.root,'work'),testPlan=join(f.root,'test-plan.json');
 await mkdir(objects);await git(objects,['init','--template=','--initial-branch=main']);
 await writeFile(join(objects,'README.md'),'fixed source\n');
 await writeFile(join(objects,'.gitignore'),'*.ignored\n');
 await git(objects,['add','.']);await git(objects,['-c','user.name=fixture','-c','user.email=fixture@localhost','commit','-m','fixture']);
 const H=await git(objects,['rev-parse','HEAD']),goal='Ask before changing the default',task=hash('fixture task');
 const script="process.stdout.write('failed proof');process.exitCode=1";
 await writeFile(testPlan,canonical({schemaVersion:2,executor:engine.config,tools:[{id:'example',argv:[engine.config.node,'-e',script],timeoutMs:10000}]}));
 const body={goals:[goal],nonGoals:[],preserve:[],acceptance:[goal],constraints:[]};
 const request:ImplementationRequest={schemaVersion:1,kind:'tongxu-issue-implementation',id:'supplement-1',task,
   adoptedScope:{adoption:hash('scope'),body,bodySha256:hash(canonical(body)),source:'fixture'},
   issue:{number:1,body:goal,bodySha256:hash(goal),adjudication:'fixture'},nativeExecution:'inherit',
   workspaceRequest:{schemaVersion:1,kind:'tongxu-project-repair-request',executionRoot:root,objects,
     candidate:{kind:'local-git',repository:'local/example',pr:null,H,B:H,target:'main'},testPlan,testPlanSha256:hash(await readFile(testPlan)),
     allowedPaths:[],projectFiles:true,nativeWorkingTree:true,contract:goal,findings:[],materialPaths:['README.md'],protectedPaths:[],
     generatedDirectories:[],demonstrationFixture:true,authorization:{source:'fixture',allowRepair:true,allowReconcileEnded:true,maxRepairRounds:1}}};
 const target={source:'sample',task:hash('original'),requestId:'original',operation:randomUUID()};
 request.continuation={logicalOwner:target.task,originalTarget:target,predecessor:{requestId:'original',operation:target.operation,H1:H,resultSha256:hash('original')},
   supplement:{id:request.id,text:goal},history:[],amendment:{inputSha256:hash(goal),reviewRun:hash('review'),requirement:goal,acceptance:[goal],
     validation:{description:goal,script},replies:[]}};
 const entry={id:target.source,store:f.root};
 const configure=async(extra:string,timeoutMs:number)=>{
   const script=(await readFile(f.config.codexExecutable,'utf8')).replace('const m=JSON.parse(line);',`const m=JSON.parse(line);
    const archive=trace+'.thread';
    if(m.method==='thread/read'||m.method==='thread/resume'){
      thread=JSON.parse(fs.readFileSync(archive));thread.ephemeral=false;turn=1;
      thread.status={type:'idle'};thread.turns=[{id:'fixture-turn-1',status:'interrupted',items:[]}];
      emit({id:m.id,result:{thread,model:'fixture',modelProvider:'openai',reasoningEffort:'high',cwd:thread.cwd,
        sandbox:{type:'readOnly',networkAccess:false},approvalPolicy:'never',instructionSources:[]}});return;
    }`).replace("if(mode==='host-unavailable'&&turn===1)",`if(context.taskAndEvidence?.project){
      const answer=decision=>finish({candidateH:context.taskAndEvidence.project.candidateH,decision,report:'Fixture answer'});
      if(turn===1){fs.writeFileSync(archive,JSON.stringify(thread));${extra}return;}
      answer('needs_owner');return;
    }if(mode==='host-unavailable'&&turn===1)`);
   await writeFile(f.config.codexExecutable,script);await writeFile(f.configPath,canonical({...f.config,timeoutMs}));
   const {operation,plan}=await prepareIssueImplementation(f.configPath,request,root);
   const sha256=hash(await readFile(plan)),workspace=join(root,'workspace');
   const fixed={operationRoot:operation,path:plan,sha256,workspace,request,catalogSha256:'fixture'};
   const run=()=>runIssueImplementation(plan,sha256,request,operation,{refresh:async()=>{},unsent(){},check:effect=>effect?.(),dispatch(){}});
   return {fixed,run,workspace,operation};
 };
 return {f,entry,root,request,configure,H,target,goal,engine};
}

test('a pre-dispatch Issue refresh failure preserves the prepared supplement across reopen and a needs_owner reply releases it',async t=>{
 const {f,entry,request,configure,H,target,goal}=await setup(t);
 const {run,fixed,operation,workspace}=await configure('',1300);
 await assert.rejects(run,/executor_wait_timeout/);
 const lock=join(workspace,'.git','tongxu-writer.json'),held=await readFile(lock),store=join(f.root,'queue.sqlite');
 const source=target.source,id=request.id,op=randomUUID();
 const reference={id:'fixture',version:'1',source:'fixture'};
 const context={schemaVersion:1,decisionKind:'fact',scope:reference,arrangement:reference,requires:[]};
 const tasks={current:()=>({context,packet:'test',fingerprint:'unchanged'}),observe(){},definition:()=>({schemaVersion:1,
   kind:'tongxu-development-task',id,repository:'local/example',title:goal,goal,acceptance:[goal],source:'fixture',issue:1,
   context,workspace,base:H,target:'main',paths:['README.md']})};
 const action={scopeBodySha256:request.adoptedScope.bodySha256};
 let authorized=true;
 const authority={configuration:()=>({profile:{}}),sourceRequests:()=>[],refreshReservedAction:()=>{
   if(!authorized)throw Error('owner_decision_revoked');
   return {adoption:request.adoptedScope.adoption,request:action,role:'implementer',executionKind:'fixture'};
 }};
 const open=()=>{
   const db=new DatabaseSync(store);
   const records=new IssueImplementations(db,fn=>fn(),tasks as never,authority as never,()=>assert.fail(),()=>({operation:op,status:'running'}));
   return {db,records,close:()=>db.close(),tasks:()=>tasks,authority:()=>authority,issueImplementations:()=>records};
 };
 const original=open(),{db,records}=original;
 db.exec('CREATE TABLE events(id INTEGER PRIMARY KEY,kind TEXT,object TEXT,data TEXT,observed_at TEXT);CREATE TABLE blobs(hash TEXT PRIMARY KEY,bytes BLOB);CREATE TABLE meta(key TEXT);CREATE TABLE operations(id TEXT,status TEXT,generation INTEGER,result TEXT,finished_at TEXT);CREATE TABLE claims(operation TEXT,generation INTEGER);CREATE TABLE controls(scope TEXT,kind TEXT,stopped INTEGER);'+implementationOperationGuard+';');
 db.prepare("INSERT INTO operations VALUES(?,'running',1,NULL,NULL)").run(op);db.prepare('INSERT INTO claims VALUES(?,1)').run(op);
 for(const req of [{...request,id:target.requestId,task:target.task,continuation:undefined},request]){
   records['event']('registered',records['key'](source,req.id),{source,id:req.id,task:req.task,
     packet:'test',fingerprint:'unchanged',requestSha256:records['blob'](req)});
 }
 records.bind(source,id,{...fixed,actions:{implement:action,test:action},executionKind:'fixture'});
 records.dispatch(source,id,[]);records.problem(source,id,'executor_wait_timeout');original.close();
 const reopened=()=>{const q=open();try{return q.records.state(source,id);}finally{q.close();}};
 t.mock.method(QueueStore,'open',async()=>open() as unknown as QueueStore);
 let refreshes=0,interrupt=false;
 const controls=()=>Object.assign(Object.create(IssueImplementationControls.prototype),{active:new Map(),retired:new Set(),accepting:true,
   nativeCommandSessions:new Map(),catalog:async()=>{},catalogHash:()=>fixed.catalogSha256,verify:async()=>{},entry:()=>entry,
   boundSupplement:async()=>request,supplementAuthority:()=>({authorization:{},missing:[]}),definitionConsentBaseline:()=>undefined,
   readAdoptedIssue:async()=>{if(interrupt&&++refreshes===2)throw Error('github_connection_unavailable');},
   checkSupplementPredecessor:async()=>{},checkSupplementApproval:async()=>({imageId:'fixture'})});
 const resume=async(explicit=true)=>{
   const c=controls();
   await c.workSupplement(target,id,goal,()=>{},undefined,false,explicit);
   await Promise.allSettled([...c.active.values()]);
   return reopened();
 };
 const inputs=async()=>(await readFile(f.trace,'utf8')).trim().split('\n').map(row=>JSON.parse(row)).filter(r=>r.kind==='model-input').length;
 const bill=f.config.billing.evidence,savedBilling=await readFile(bill);
 await writeFile(bill,'unverified');
 const blocked=await resume();
 assert.equal(blocked.reason,'implementation_billing_unavailable');
 assert.equal(controls().canRecoverSupplement(blocked),true);
 assert.equal(await exists(join(operation,'supplement-recovery')),false);
 assert.equal(await inputs(),1);
 await writeFile(bill,savedBilling);
 interrupt=true;
 const first=await resume();
 assert.deepEqual(first.supplementRecovery.ref,blocked.supplementRecovery.ref);
 assert.equal(first.reason,'github_connection_unavailable');
 assert.ok(first.supplementRecovery);assert.equal(first.supplementTimedOut,true);
 const old=first.supplementRecovery.ref.nativeDirectory,wire=join(old,'stdin.ndjson'),bytes=await readFile(wire);
 assert.doesNotMatch(bytes.toString(),/turn\/start/);
 assert.equal(controls().canRecoverSupplement(first),true);
 assert.equal(controls().canRecoverSupplement({...first,supplementRecovery:{...first.supplementRecovery,setupPending:true}}),false);
 const legacy={...first,supplementRecovery:{...first.supplementRecovery,setupDigests:undefined}};
 assert.equal(controls().canRecoverSupplement(legacy),true);
 await resume(false);assert.equal(await inputs(),1);
 await writeFile(wire,Buffer.concat([bytes,Buffer.from('{"method":"turn/start"}\n')]));
 assert.equal(controls().canRecoverSupplement(reopened()),false);
 await resume();assert.equal(await inputs(),1);await writeFile(wire,bytes);
 const pid=JSON.parse(await readFile(join(old,'process.json'),'utf8')).pid,kill=process.kill;
 const live=t.mock.method(process,'kill',(n:number,s?:number)=>Math.abs(n)===pid&&s===0?true:kill(n,s));
 try{assert.equal(controls().canRecoverSupplement(reopened()),false);}finally{live.mock.restore();}
 authorized=false;assert.equal((await resume()).reason,'owner_decision_revoked');authorized=true;
 assert.equal(await inputs(),1);assert.deepEqual(await readFile(lock),held);
 const ended=await resume();assert.equal(ended.phase,'returned',ended.reason??undefined);
 const report=await readImplementationResult(ended);
 assert.equal(report.status,'owner_decision_required');assert.equal(report.report.decision,'needs_owner');
 assert.equal(report.H1,null);assert.equal(report.tests,undefined);assert.equal(report.coveringCandidate,undefined);
 assert.equal(report.sessionId,first.supplementRecovery.ref.sessionId);assert.equal(await exists(lock),false);
 assert.equal(await exists(join(operation,'supplement-recovery/post-repair')),false);
 assert.deepEqual(await readFile(wire),bytes);
 await writeFile(wire,Buffer.concat([bytes,Buffer.from('\n')]));
 await assert.rejects(readImplementationResult(ended),/bootstrap_unknown/);
 await writeFile(wire,bytes);
 assert.equal((await readdir(operation)).filter(n=>n.startsWith('native-timeout-read-')).length,1);
 const observed=open();
 assert.equal(observed.db.prepare('SELECT * FROM claims').get(),undefined);
 for(const kind of ['supplement_recovery_prepared','supplement_recovery_dispatched'])
   assert.equal(observed.db.prepare('SELECT * FROM events WHERE kind=?').all('issue_implementation_'+kind).length,1);
 observed.close();
 await resume();assert.equal(await inputs(),2);
});

test('failure report and original log survive a large diff and PID reuse only after the capture is sealed',async t=>{
 const {configure,request,entry,target}=await setup(t);
 const {run,fixed,operation}=await configure(`for(let i=0;i<22;i++)fs.writeFileSync('file-'+i+'.txt',('example line '+i+'\\n').repeat(30000));
    answer('implemented');`,30000);
 await assert.rejects(run,/implementation_registered_tests_failed/);
 const state:any={plan:fixed,id:request.id,task:request.task,requestSha256:hash(canonical(request)),phase:'validation_failed',
   operation:randomUUID(),issue:request.issue.number,H0:request.workspaceRequest.candidate.H};
 const proof=await observeValidationFailure(state);
 state.validationFailure=requireValidationFailure(proof);
 const dir=proof.record.testsDirectory;
 const pid=async(path:string,key:string)=>JSON.parse(await readFile(path,'utf8'))[key];
 const native=await pid(join(operation,'implementer/process.json'),'pid');
 const client=await pid(join(dir,'tool-0/execution.json'),'clientPid');
 const probe=await pid(join(dir,'runtime/probe/execution.json'),'clientPid');
 const selected={tool:'example',stream:'stdout' as const},kill=process.kill;
 let occupied=[native,probe,client];
 const reused=t.mock.method(process,'kill',(p:number,s?:number)=>s===0&&occupied.includes(Math.abs(p))?true:kill(p,s));
 try{
   const display=await observeValidationFailure(state,true);
   assert.ok(Buffer.byteLength(display.readback!.diff)>8*1024*1024);
   assert.equal(display.readback!.tests.passed,false);
   assert.throws(()=>requireValidationFailure(display),/proof_required/);
   assert.equal((await observeValidationFailure(state,true,selected)).log?.toString(),'failed proof');
   await assert.rejects(observeValidationFailure({...state,validationFailure:null},true),/capture_unknown/);
   await assert.rejects(observeValidationFailure(state),/capture_unknown/);
   occupied=[client];await assert.rejects(observeValidationFailure(state),/test_unknown/);
   occupied=[probe];await assert.rejects(observeValidationFailure(state),/test_unknown/);
   t.mock.method(QueueStore,'open',async()=>({issueImplementations:()=>({findState:()=>state,state:()=>state}),close(){}} as unknown as QueueStore));
   const controls=Object.assign(Object.create(IssueImplementationControls.prototype),{
     entry:()=>entry,readEntry:async()=>({entry,historical:false}),boundSupplement:async()=>request,
     supplementSource:async()=>({ready:false}),active:new Map()});
   const outcome=await controls.readSupplement(target,request.id,request.issue.body);
   assert.equal(outcome.dispatchRecorded,true);assert.equal(outcome.delivered,true);assert.equal(outcome.successful,false);
   assert.equal((await controls.report(entry.id,request.id)).status,'validation_failed');
   assert.equal((await controls.failureLog(entry.id,request.id,selected)).toString(),'failed proof');
   await writeFile(join(dir,'tool-0/stdout'),'changed');
   await assert.rejects(controls.failureLog(entry.id,request.id,selected),/test_unknown|original_changed/);
 }finally{reused.mock.restore();}
});

test('untracked native additions and plain move targets are visible without staging ignored or unsafe files',async t=>{
 const {configure,H,entry,request}=await setup(t);
 const {workspace,operation,fixed}=await configure('',1300);
 const index=join(workspace,'.git/index'),before=await readFile(index);
 await rename(join(workspace,'README.md'),join(workspace,'用法 说明.md'));
 await writeFile(join(workspace,'another.txt'),'another observation');
 await writeFile(join(workspace,'notes.ignored'),'excluded secret');
 await writeFile(join(workspace,'protected.txt'),'protected secret');
 await symlink('notes.ignored',join(workspace,'linked.txt'));
 const result=await retainedProjectAdditions(workspace,operation,H,{protectedPaths:['protected.txt']},undefined,true);
 assert.deepEqual(result.additions,['another.txt','用法 说明.md']);
 assert.match(result.diff,/another observation/);assert.match(result.diff,/fixed source/);assert.doesNotMatch(result.diff,/secret/);
 assert.equal(result.incomplete,true);
 const state={id:request.id,plan:fixed,H0:H,reason:'executor_wait_timeout'};
 t.mock.method(QueueStore,'open',async()=>({issueImplementations:()=>({state:()=>state}),close(){}} as unknown as QueueStore));
 const controls=Object.assign(Object.create(IssueImplementationControls.prototype),{entry:()=>entry});
 const report=await controls.report(entry.id,request.id);
 assert.equal(report.status,'partial_or_unknown');assert.equal(report.observationOnly,true);assert.equal(report.completeCapture,false);
 assert.ok(report.retainedAdditions.includes('用法 说明.md'));assert.match(report.diff,/deleted file mode/);
 assert.match(report.diff,/another observation/);assert.doesNotMatch(report.diff,/excluded secret/);
 assert.deepEqual(await readFile(index),before);
});

test('native registered tests retain call deduplication beyond thirty without changing the general tool budget',async t=>{
 const {configure,root}=await setup(t),{workspace,operation}=await configure('',1300);
 const grant=JSON.parse(await readFile(join(root,'grant.json'),'utf8')) as Grant,initial=await tree(workspace,true,true);
 const lease={operation,generation:randomUUID(),controllerPid:process.pid,status:'held' as const};
 await mkdir(operation);await writeFile(join(workspace,'.git/tongxu-writer.json'),JSON.stringify(lease));
 let calls=0;
 const tools=new RepairTools(workspace,operation,grant,lease,process.execPath,initial,grant.H,
   async()=>({call:++calls}),undefined,undefined,undefined,undefined,initial,true);
 await tools.handoff('fixture');
 for(let i=0;i<31;i++)await tools.registeredNativeTest('native-'+i,()=>{});
 await tools.registeredNativeTest('native-30',()=>{});assert.equal(calls,31);
 await assert.rejects(tools.registeredNativeTest('not/allowed',()=>{}),/invalid_tool_call_id/);
 for(let i=0;i<30;i++)await tools.call({tool:'tongxu_run_tests',arguments:{},callId:'other-'+i});
 await assert.rejects(tools.call({tool:'tongxu_run_tests',arguments:{},callId:'other-30'}),/tool_call_budget_exceeded/);
 await writeFile(join(workspace,'README.md'),'changed input');
 await assert.rejects(tools.registeredNativeTest('native-30',()=>{}),/duplicate_tool_call_not_reconciled/);
 assert.equal(calls,61);
});

test('a current check binds thousands of predecessor test originals through the same sealed failure inventory',async t=>{
 const {configure,request,f,H,entry}=await setup(t);
 delete request.continuation;
 const {fixed,workspace,operation}=await configure('',1300);
 const db=new DatabaseSync(join(f.root,'queue.sqlite'));
 t.after(()=>db.close());
 db.exec('CREATE TABLE events(id INTEGER PRIMARY KEY,kind TEXT,object TEXT,data TEXT,observed_at TEXT);CREATE TABLE blobs(hash TEXT PRIMARY KEY,bytes BLOB);CREATE TABLE meta(key TEXT);CREATE TABLE claims(operation TEXT,generation INTEGER);CREATE TABLE controls(scope TEXT,kind TEXT,stopped INTEGER)');
 const rows=new IssueImplementations(db,fn=>fn(),{} as never,{} as never,()=>assert.fail(),()=>assert.fail());
 const source=entry.id,id=request.id,key=rows['key'](source,id),op=randomUUID();
 const adoption=rows['blob']({proposal:{scopeId:'fixture'}}),delegation=hash('delegation');
 request.adoptedScope.adoption=adoption;
 const requestSha256=rows['blob'](request);
 const initial=await tree(workspace,true,true),initialTreeSha256=treeHash(initial);
 const files:Record<string,string>={};
 const seal=async(path:string,text:string)=>{await writeFile(path,text);files[path]=hash(text);};
 const testRoot=join(operation,'tests/tool-one');
 for(const folder of ['work','candidate-checkout']){
   const dir=join(testRoot,folder);
   await mkdir(dir,{recursive:true});
   for(let i=0;i<2048;i+=32)await Promise.all(Array.from({length:32},(_,n)=>seal(join(dir,'file-'+(i+n)),String(i+n))));
 }
 await seal(join(operation,'initial-tree.json'),JSON.stringify(initial));
 const failureKind='ended_native_implementation_timeout',lease={generation:randomUUID(),operation};
 const record={operationRoot:operation,operation:op,requestSha256,planSha256:fixed.sha256,failureKind,
   files,changed:[],treeSha256:initialTreeSha256,initialTreeSha256,nativeProcessPid:2147483646,historyProcessPid:2147483645};
 const observation={indexSha256:hash(await readFile(join(workspace,'.git/index')))},proofSha256=hash(canonical({record,observation}));
 const failureSha256=hash(canonical(record));
 const result={completeCapture:false,status:'failed',failureKind,hostEvidenceComplete:true,report:null,H1:null,H0:H,
   proofSha256,retainedTreeSha256:initialTreeSha256,failureClosure:{failureSha256,lease}};
 rows['event']('registered',key,{task:request.task,requestSha256});
 rows['event']('prepared',key,{operation:op,plan:{...fixed,authorization:{implement:delegation,test:delegation},resourceRequests:[]}});
 rows['event']('native_timeout_failure_recorded',key,{record,observation,proofSha256});
 rows['event']('terminal',key,{resultSha256:rows['blob'](result)});
 const info={operation:op,requestSha256,planSha256:fixed.sha256,failureSha256,failureKind,
   project:{store:f.root,adoption,delegation},resumeNative:true};
 const controls=Object.assign(Object.create(IssueImplementationControls.prototype),{entry:()=>entry,failureRestartInfo:async()=>info});
 t.mock.method(QueueStore,'open',async()=>({issueImplementations:()=>rows,close(){}} as unknown as QueueStore));
 const extra=await controls.failureRestartFiles(source,id,info);
 assert.ok(extra.length<10);
 await mkdir(join(operation,'failure-close'));await mkdir(join(operation,'ownership-history'));
 for(const path of extra)if(!await exists(path))await writeFile(path,'fixture release');
 const metadataDirectory=join(f.root,'metadata'),billing=await captureWorkBilling(f.config,metadataDirectory,()=>{});
 const binding={H,metadataDirectory,predecessor:{...info,source,requestId:id,store:f.root}};
 const ref=await sealWorkCurrent(join(f.root,'check.json'),binding,billing.observedAt,60000,[metadataDirectory],extra);
 assert.ok((await readFile(ref.path)).length<65536);assertWorkCurrent(ref,binding);
 for(const path of [join(testRoot,'work/file-2047'),join(testRoot,'candidate-checkout/file-0'),join(workspace,'README.md'),
   join(operation,'failure-close/result.json')]){
   const saved=await readFile(path);await writeFile(path,'tampered');
   assert.throws(()=>assertWorkCurrent(ref,binding),/predecessor_changed|tree_changed|current_check_changed/);
   await writeFile(path,saved);
 }
 assertWorkCurrent(ref,binding);
});

test('implementation billing reads the same large check.json that the host sealed, and rejects a changed digest',async t=>{
 const {configure,f}=await setup(t);
 const metadataDirectory=join(f.root,'metadata'),billing=await captureWorkBilling(f.config,metadataDirectory,()=>{});
 const ref=await sealWorkCurrent(join(f.root,'check.json'),{metadataDirectory,fixture:'x'.repeat(1024*1024)},billing.observedAt,60000,[metadataDirectory]);
 Object.assign(f.config.billing,{evidence:ref.path,evidenceSha256:ref.sha256,observedAt:billing.observedAt});
 const {run}=await configure("answer('needs_owner');",3000);
 const saved=await readFile(ref.path);assert.ok(saved.length>1024*1024);
 await writeFile(ref.path,Buffer.concat([saved,Buffer.from(' ')]));await assert.rejects(run,/billing_unavailable/);
 await writeFile(ref.path,saved);assert.equal((await run()).status,'owner_decision_required');
});
