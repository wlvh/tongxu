import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fixture as ledgerFixture} from '../resources/provider-fixture.js';
import type test from 'node:test';
import {readFile,writeFile,mkdir,readdir,rm} from 'node:fs/promises';
import {basename,dirname,join} from 'node:path';
import {messageFixture} from '../w6/message-fixture.js';
import {messageAuthority} from '../w6/message-authority-fixture.js';
import {fixture as nativeFixture,revokeInOtherProcess} from './repair-fixture.js';
import {FormalReviewControls,type FormalEntry,type FormalSource} from '../../src/formal-review-controls.js';
import {QueueFormalRoundHost} from '../../src/formal-review-host.js';
import type {FormalStage} from '../../src/formal-review-store.js';
import {canonical} from '../../src/comparison.js';
import {hash} from '../../src/snapshot.js';
import {resourceRequestHash} from '../../src/resource-contract.js';
import {git} from '../../src/repair-workspace.js';
import type {QueueStore} from '../../src/queue-store.js';
import type {ScopeBody} from '../../src/authority-contract.js';

export async function formalFixture(t:test.TestContext,mode='pass',withLedger=false,divergentBase=false,
  project?:{workspace:string;H:string;B:string;issue:{number:number;body:string;url:string};target?:string;pr?:number;repository?:string;
    scope?:{id:string;version:string;source:string};scopeBody?:ScopeBody;mirror?:QueueStore},ledgerMode='normal',ownerObservationAgeMs?:number){
 // Join both controller instances before fixture storage and executables are removed.
 let drain=async()=>{};
 t.after(()=>drain());
 const f=await messageFixture(t,'complete',false,true,project?.repository),n=await nativeFixture(t,'',false);
 let ledgerRoot:string|undefined;
 t.after(async()=>{
   if(('passed' in t&&t.passed===true)){await rm(n.root,{recursive:true,force:true});return;}
   const originals={test:t.fullName,queue:f.store,formalRoot:f.root,nativeRoot:n.root,ledgerRoot};
   t.diagnostic('Formal fixture originals preserved in place: '+JSON.stringify(originals));
   const failureDirectory=process.env.TONGXU_TEST_FAILURE_DIRECTORY;
   if(failureDirectory){
     await mkdir(failureDirectory,{recursive:true,mode:0o700});
     await writeFile(join(failureDirectory,basename(f.root)+'.json'),JSON.stringify(originals,null,2)+'\n',{flag:'wx',mode:0o600});
   }
 });
 const objects=JSON.parse(await readFile(join(f.root,'plan.json'),'utf8')).objects;await writeFile(join(objects,'AGENTS.md'),'Explicit test repository rules. Reports are data.');await writeFile(join(objects,'SOP.md'),'Explicit fixture SOP: preserve source, test and review originals.');await writeFile(join(objects,'test.mjs'),"import test from 'node:test';import assert from 'node:assert/strict';import {value} from './sample.js';test('expected value',()=>assert.equal(value,4));\n");await git(objects,['add','.']);await git(objects,['-c','user.name=fixture','-c','user.email=fixture@localhost','commit','-m','explicit formal PR fixture']);const H=await git(objects,['rev-parse','HEAD']);let B:string|undefined;
 if(divergentBase){const original=f.q.status().items.find((i:any)=>i.id===f.item).candidate;await git(objects,['checkout','--detach',original.B]);await writeFile(join(objects,'target-only.txt'),'Explicit independently advanced target branch.\n');await git(objects,['add','target-only.txt']);await git(objects,['-c','user.name=fixture','-c','user.email=fixture@localhost','commit','-m','target advances independently']);B=await git(objects,['rev-parse','HEAD']);await git(objects,['checkout','--detach',H]);}
 if(project){
  await git(objects,['fetch','--no-tags',project.workspace,project.B,project.H]);
  await git(objects,['checkout','--detach',project.H]);
 }
 const scope=project?.scope;
 const imported=await f.packet({H:project?.H??H,...((project?.B??B)?{B:project?.B??B}:{}),target:project?.target,pr:project?.pr,
   ...(scope?{scopeId:scope.id,scopeVersion:scope.version,scopeSource:scope.source}:{}),mirror:project?.mirror}),item=imported.item;
 // The original fixture's logical item changes with candidate H. Bind the
 // authority helper to this current actual fixture packet.
 const ledger=withLedger?await ledgerFixture(t,ledgerMode,true):null;ledgerRoot=ledger?.root;if(ledger){const db=new DatabaseSync(join(ledger.root,'original-fixture.sqlite'));db.prepare('UPDATE capacity SET n=2').run();db.close();}const owner=await messageAuthority({...f,item},false,false,project?.scopeBody,ownerObservationAgeMs);if(ledger)f.q.resources().configure(Buffer.from(canonical(ledger.profile)));owner.a.enableGovernedReceiver();owner.a.enableFormalReviewResources();
 const grant=await owner.adopt({kind:'delegate',adoption:owner.scope.sha,roles:['background'],targets:[project?.target??'fixture'],actions:['receive','implement','test'],paths:['sample.js','test.mjs','AGENTS.md','SOP.md'],resourceRefs:ledger?[ledger.profile.resources[0]!.ref]:[],expiresAt:new Date(Date.now()+3600000).toISOString()});
 let code=await readFile(n.config.codexExecutable,'utf8');
 code=code.replace("repairing=text.startsWith('The host has now explicitly');","repairing=text.startsWith('The host has now explicitly')||text.startsWith('The HOST now explicitly');");
 code=code.replace("log({kind:'model-input',role:m.params", "context.candidate??=context.material.candidate;log({kind:'model-input',role:m.params");
 const added=`if(repairing&&['fix-owner','fix-no-change'].includes(${JSON.stringify(mode)})){finish({candidateH:context.candidate.H,decision:${JSON.stringify(mode)}==='fix-owner'?'needs_owner':'no_change',report:'Explicit synthetic repair outcome; choose the business acceptance requirement on Issue 72 only for needs_owner.'});return;}if(m.params.outputSchema.properties.reviewedInputSha256){const refutation=text.startsWith('As the formal reviewer'),p2=${JSON.stringify(mode)}==='p2',owner=${JSON.stringify(mode)}==='owner'||refutation&&${JSON.stringify(mode)}==='refuted-owner',incomplete=${JSON.stringify(mode)}==='incomplete'||refutation&&${JSON.stringify(mode)}==='refuted-incomplete',problem=!refutation&&!['pass','p2','incomplete','owner','slow','hang'].includes(${JSON.stringify(mode)})&&!context.material.files.some(f=>f.path==='sample.js'&&f.revision==='head'&&f.text.includes('value=4'));if(${JSON.stringify(mode)}==='hang')return;const finishReview=r=>${JSON.stringify(mode)}==='slow'?setTimeout(()=>finish(r),400):finish(r);finishReview({candidateH:context.candidate.H,reviewedInputSha256:context.material.sha256,verdict:owner?'OWNER_DECISION_REQUIRED':problem||incomplete?'REWORK_REQUIRED':'PASS',report:'Explicit synthetic complete formal review; no official model.',findings:problem?[{id:'F1',priority:1,description:'Fixture value must be four',evidence:['sample.js']},{id:'F2',priority:1,description:'Fixture caller contract',evidence:['test.mjs']}]:p2?[{id:'P2',priority:2,description:'Explicit nonblocking observation',evidence:['SOP.md']}]:[],coverageGaps:incomplete?['Fixture missing caller evidence']:[],ownerQuestions:owner?['Choose the business acceptance requirement and record its impact and reason on Issue 72']:[]});return;}if(m.params.outputSchema.properties.assessments){const decision=${JSON.stringify(mode)}.startsWith('refuted')?'refuted':'confirmed';finish({candidateH:context.candidate.H,batchSha256:context.batch.sha256,report:'Explicit synthetic entire-batch factual report',assessments:context.batch.findings.map(f=>({id:f.id,decision,report:'Fixture code/test evidence',evidence:['sample.js','test.mjs']}))});return;}`;
 code=code.replace('if(m.params.outputSchema.properties.verdict){',added+'if(m.params.outputSchema.properties.verdict){');
 code=code.replaceAll("'clamp.mjs'","'sample.js'").replace('export function clamp(value,low,high){return Math.min(high,Math.max(low,value));}','export const value=4;');
 const old="result:'Synthetic impact verification: bounded clamp correction is supported. This is fixture evidence only.'";
 code=code.replace(old,`result:JSON.stringify((()=>{const c=JSON.parse(input.slice(input.lastIndexOf('\\n')+1));return {candidateH:c.material.candidate.H,batchSha256:c.batch.sha256,report:'Explicit independent impact protocol fixture',assessments:c.batch.findings.map(f=>({id:f.id,decision:${JSON.stringify(mode)}.startsWith('refuted')||${JSON.stringify(mode)}==='disagree'?'refuted':'confirmed',report:'Explicit impact evidence',evidence:['test.mjs']}))};})())`);
 await writeFile(n.config.codexExecutable,code);await writeFile(n.config.claudeExecutable,code);const config={...n.config,timeoutMs:mode==='hang'?1000:30000},configPath=join(f.root,'formal-config.json');await writeFile(configPath,canonical(config));
 const testPlan=join(f.root,'formal-tests.json'),dockerPath=process.env.TONGXU_TEST_DOCKER_CONFIG;if(dockerPath){const executor=JSON.parse(await readFile(dockerPath,'utf8'));await writeFile(testPlan,canonical({schemaVersion:2,executor,tools:[{id:'fixture-node-tests',argv:[executor.node,'--test','test.mjs'],timeoutMs:10000}]}));}else await writeFile(testPlan,canonical({schemaVersion:1,tools:[{id:'not_used',argv:['/not-used'],timeoutMs:1000}]}));
 const c=f.q.status().items.find((i:any)=>i.id===item).candidate,live:FormalSource={candidate:{repository:c.repository,pr:c.pr,H:c.H,B:c.B,target:c.targetRef},issue:project?{number:project.issue.number,body:project.issue.body,url:project.issue.url}:{number:72,body:'Explicit adopted formal flow test requirement.',url:'https://github.com/fixture/reception/issues/72'},evidence:{kind:'explicit-PR-source-fixture',body:'No official remote or models.'}},root=join(f.root,'formal-runs');await mkdir(root,{mode:0o700});
 const entry:FormalEntry={id:'formal-example',source:'fixture-pr',root,objects,config:{path:configPath,sha256:hash(await readFile(configPath))},issue:{number:live.issue.number,bodySha256:hash(live.issue.body),adjudication:'explicit fixture adoption; no production permission'},requiredPaths:[],contextPaths:['sample.js','test.mjs'],repair:{allowedPaths:['sample.js'],materialPaths:['sample.js','test.mjs','AGENTS.md','SOP.md'],protectedPaths:['test.mjs'],contract:'The fixture value must be four.',testPlan,testPlanSha256:hash(await readFile(testPlan)),generatedDirectories:[],demonstrationFixture:true},authorization:{receive:grant.sha,implement:grant.sha,test:grant.sha},budgets:ledger?(['analysis','fix'] as const).map(phase=>({phase,ledgerId:ledger.profile.ledgerId,resourceRef:ledger.profile.resources[0]!.ref,unit:ledger.profile.resources[0]!.unit,quantity:1})):[]},sources=[{id:entry.source,store:f.store,item}],catalog=join(f.root,'formal-catalog.json');await writeFile(catalog,canonical({schemaVersion:1,kind:'tongxu-formal-review-catalog',entries:[entry]}));
 const controls=await FormalReviewControls.load(catalog,hash(await readFile(catalog)),sources,undefined,async()=>live);
 const fixture={...f,n,item,owner,ledger,entry,sources,catalog,live,controls,trace:n.trace,calls:async()=> (await readFile(n.trace,'utf8')).trim().split('\n').filter(Boolean).map(s=>JSON.parse(s)).filter(s=>s.kind==='model-input')};
 drain=async()=>{
   await fixture.controls.drain();
   if(fixture.controls!==controls)await controls.drain();
 };
 return fixture;
}
export async function ended(f:Awaited<ReturnType<typeof formalFixture>>,operation:string,timeoutMs=60000){
 const active=f.controls['active'].get(operation);
 if(active){
   // Join the actual execution instead of reopening and hashing the whole queue while it runs.
   let timer:ReturnType<typeof setTimeout>|undefined;
   try{
     const completed=await Promise.race([
       active.then(()=>true,()=>true),
       new Promise<false>(resolve=>{timer=setTimeout(()=>resolve(false),timeoutMs);})
     ]);
     if(!completed){
       const records=f.q.formalReviews(),state=records.state(operation);
       throw new Error('formal_fixture_controller_timeout '+JSON.stringify({operation,queue:f.store,directory:state.request.directory,
         phase:state.terminal?.result.status??state.phase,reason:state.detail?.reason??null,
         controllerActive:f.controls['active'].has(operation),holdsTarget:state.holdsTarget,resourcesSettled:state.resourcesSettled,
         stages:(state.stages as Array<ReturnType<typeof records.stage>>).map(stage=>({key:stage.stage.key,
           directory:stage.stage.directory,dispatched:stage.dispatched,returned:!!stage.returned}))}));
     }
   }finally{if(timer)clearTimeout(timer);}
 }
 return f.controls.report(f.entry.id,operation);
}

export async function assertFormalImpactRevoked(t:test.TestContext,f:Awaited<ReturnType<typeof formalFixture>>,
 operation:string,stageKey:string,peerTrace?:string,codexPeer=false){
 const records=f.q.formalReviews(),request=records.state(operation).request;
 const optional=(path:string)=>{
   try{return readFileSync(path);}
   catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return null;throw error;}
 };
 const impactFiles=(directory:string)=>Object.fromEntries(['launch.json','stdin.ndjson','prompt-boundaries.ndjson']
   .map(name=>[name,optional(join(directory,name))]));
 const trace=()=>[readFileSync(f.trace),...(peerTrace?[readFileSync(peerTrace)]:[])];
 const effect=QueueFormalRoundHost.prototype.effect;
 let dispatches=0;
 let boundary:{stage:FormalStage;files:ReturnType<typeof impactFiles>;trace:Buffer[];
   originals:Array<{path:string;bytes:Buffer}>;prior:unknown[]} | undefined;
 t.mock.method(QueueFormalRoundHost.prototype,'effect',function<T>(this:QueueFormalRoundHost,stage:FormalStage,send:()=>T,firstInput=false):T{
   if(!firstInput||stage.key!==stageKey)return effect.call(this,stage,send,firstInput) as T;
   return effect.call(this,stage,()=>{
     assert.equal(++dispatches,1,'refused impact stage was reopened');
     assert.equal(this.operation,operation);
     const activeRecords=this.q.formalReviews(),state=activeRecords.state(operation),registered=activeRecords.stage(operation,stage.key);
     assert.equal(registered.dispatched,true);
     assert.equal(registered.returned,null);
     const prior=(state.stages as ReturnType<typeof records.stage>[]).filter(s=>s.returned);
     assert.ok(prior.length,'the prior reviewer capture must already be retained');
     const originals=prior.flatMap(s=>['stdin.ndjson','stdout.ndjson'].map(name=>{
       const path=join(s.stage.directory,name);
       return {path,bytes:readFileSync(path)};
     }));
     boundary={stage,files:impactFiles(stage.directory),trace:trace(),originals,prior};
     revokeInOtherProcess(this.directory);
     return send();
   },firstInput) as T;
 });

 await f.controls.begin(f.entry.id,operation);
 const refused=await ended(f,operation);
 assert.ok(boundary,'reached the real registered impact effect');
 const {stage,files,originals,prior,trace:originalTrace}=boundary,after=impactFiles(stage.directory);
 const frames=(wire:Buffer|null|undefined)=>wire?.toString().trim().split('\n').filter(Boolean).map(line=>JSON.parse(line))??[];
 const prompts=frames(after['stdin.ndjson']).filter(frame=>frame.method===(codexPeer?'turn/start':'session/prompt')).length;
 const impact=records.stage(operation,stageKey);
 t.diagnostic(JSON.stringify({stage:stageKey,revoke:true,stdinBefore:files['stdin.ndjson']?.length??0,
   stdinAfter:after['stdin.ndjson']?.length??0,prompts,launch:!!after['launch.json'],
   promptBoundary:!!after['prompt-boundaries.ndjson'],returned:!!impact.returned,phase:refused.phase,reason:refused.detail?.reason}));
 assert.ok(optional(join(request.directory,'revoked.json')));
 assert.equal(prompts,0);
 if(codexPeer){
   assert.ok(frames(after['stdin.ndjson']).some(frame=>frame.method==='thread/start'),'Codex bootstrap metadata was recorded');
   assert.deepEqual(after,files);
 }else if(peerTrace){
   const original=files['stdin.ndjson'],wire=after['stdin.ndjson'];
   assert.ok(original&&wire&&frames(original).some(frame=>frame.method==='session/new'),'ACP bootstrap metadata was recorded');
   assert.deepEqual(wire.subarray(0,original.length),original);
   assert.deepEqual(frames(wire.subarray(original.length)).map(frame=>frame.method),['session/close']);
   assert.deepEqual(after['launch.json'],files['launch.json']);
 }else{
   assert.ok(!after['launch.json'],'revoked Claude impact stage launched');
   assert.ok(!after['stdin.ndjson'],'revoked Claude impact stage wrote stdin');
 }
 assert.equal(after['prompt-boundaries.ndjson'],null);
 assert.deepEqual(trace(),originalTrace);
 assert.equal(refused.detail?.reason,'repair_revoked');
 assert.deepEqual(impact.stage,stage);
 assert.equal(impact.dispatched,false);
 assert.equal(impact.returned,null);
 const saved=records.state(operation);
 assert.deepEqual(saved.request,request);
 assert.deepEqual(saved.stages.filter((s:ReturnType<typeof records.stage>)=>s.returned),prior);
 for(const {path,bytes} of originals)assert.deepEqual(readFileSync(path).subarray(0,bytes.length),bytes);
 const retainedOriginals=originals.map(({path})=>readFileSync(path));
 const assertWaiting=(report:Awaited<ReturnType<typeof ended>>)=>{
   const now=records.state(operation);
   assert.equal(report.phase,'waiting');
   assert.equal(report.holdsTarget,true);
   assert.equal(report.ownsOriginalSessions,false);
   assert.equal(report.result,null);
   assert.equal(now.terminal,null);
   assert.equal(now.replacement,null);
   assert.deepEqual(now.request,request);
   assert.deepEqual(now.stages,saved.stages);
   assert.equal(dispatches,1);
   assert.deepEqual(impactFiles(stage.directory),after);
   assert.deepEqual(trace(),originalTrace);
   assert.deepEqual(originals.map(({path})=>readFileSync(path)),retainedOriginals);
 };
 assertWaiting(refused);
 await f.controls.begin(f.entry.id,operation);
 assertWaiting(await ended(f,operation));
 await f.controls.drain();
 const cold=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live);
 try{
   assertWaiting(await cold.report(f.entry.id,operation));
   await cold.begin(f.entry.id,operation);
   assertWaiting(await ended({...f,controls:cold},operation));
 }finally{await cold.drain();}
}

/** An interrupted fixture can continue only after proving the first claim and native input never started. */
export async function assertUnclaimedCapabilityTimeout(f:Awaited<ReturnType<typeof formalFixture>>,
  report:Awaited<ReturnType<FormalReviewControls['report']>>,operation:string,key:string){
 assert.equal(report.operation,operation);
 assert.equal(report.phase,'waiting');
 assert.equal(report.controllerActive,false);
 assert.equal(report.detail?.reason,'resource_provider_timeout_result_unknown');
 assert.deepEqual(report.stages,[{key,role:'reviewer',dispatched:false,returned:false}]);
 const {stage}=f.q.formalReviews().stage(operation,key);
 assert.equal(stage.resources.length,1);
 const id=resourceRequestHash(stage.resources[0]!),resource=f.q.resources().status(id);
 assert.equal(resource.originalOperation,operation);
 assert.equal(resource.state,'prepared_not_sent');
 assert.equal(resource.claimAttempts,0);
 assert.deepEqual(f.ledger!.state().claims,[]);
 assert.deepEqual((await readdir(dirname(stage.directory))).filter(name=>name.startsWith('round-')),[]);
 assert.equal((await f.calls()).length,0);
 const resourceDirectory=join(f.store,'resource-'+id),attempts=await readdir(resourceDirectory);
 assert.equal(attempts.length,1);
 const [attempt]=attempts;
 assert.ok(attempt&&attempt.startsWith('capabilities-'));
 const capture=join(resourceDirectory,attempt);
 const read=async(file:string)=>JSON.parse(await readFile(join(capture,file),'utf8'));
 const launch=await read('launch.json'),exit=await read('exit.json');
 assert.equal((await read('fixed-input.json')).command,'capabilities');
 assert.equal((await read('stdout.ndjson')).requestId,id);
 assert.equal((await read('capture-status.json')).status,'complete');
 assert.equal(exit.code,0);
 assert.equal(exit.signal,null);
 return {id,stage,capture,startedAt:launch.startedAt,endedAt:exit.at};
}
