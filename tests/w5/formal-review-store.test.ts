import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {messageFixture} from '../w6/message-fixture.js';
import {messageAuthority} from '../w6/message-authority-fixture.js';
import {fixture as ledgerFixture} from '../resources/provider-fixture.js';
import {hash} from '../../src/snapshot.js';
import {canonical} from '../../src/comparison.js';
import {resourceAction,prepareResourceRequest} from '../../src/resource-claims.js';
import {readOwnerSource} from '../../src/authority-source.js';
import type {FormalStage} from '../../src/formal-review-store.js';
import type {FormalCandidate} from '../../src/formal-review-contract.js';
import {readFile,writeFile} from 'node:fs/promises';
import {runReception} from '../../src/receiver.js';
import {git} from '../../src/repair-workspace.js';

function requirements(owner:Awaited<ReturnType<typeof messageAuthority>>){const adopted=owner.a.inspectRecordedDecision(owner.scope.sha),adoptedScope={adoption:owner.scope.sha,proposal:adopted.proposal,source:adopted.source.sourceUrl},issue={number:72,body:'Explicit adopted storage fixture requirements.',url:'https://github.com/fixture/reception/issues/72'},material={issue,adoptedScope};return {material,requirementsSha256:hash(canonical(material))};}

test('formal descendant effects consume a stopped ancestor while completed unstopped parents remain valid',async t=>{
 const f=await messageFixture(t),owner=await messageAuthority(f);owner.a.enableGovernedReceiver();owner.a.enableFormalReviewResources();const records=f.q.formalReviews(),binding=requirements(owner),item=f.q.status().items.find((i:any)=>i.id===f.item),candidate:FormalCandidate={repository:item.candidate.repository,pr:item.candidate.pr,H:item.candidate.H,B:item.candidate.B,target:item.candidate.targetRef,requirementsSha256:binding.requirementsSha256},request={kind:'tongxu-formal-pr-review',item:f.item,candidate,material:binding.material,executionKind:'fixture',workSha256:hash('explicit chain work'),previousOperation:null as string|null};
 // Explicit storage fixtures, not fabricated model or actual publication proof.
 const root=records.register('root',f.item,request).operation;records.finish(root,{status:'awaiting_publication'});
 const objects=JSON.parse(await readFile(join(f.root,'plan.json'),'utf8')).objects,next=async(id:string,previousOperation:string)=>{await writeFile(join(objects,'sample.js'),'export const value='+(id==='parent'?3:4)+';\n');await git(objects,['add','sample.js']);await git(objects,['-c','user.name=fixture','-c','user.email=fixture@localhost','commit','-m','explicit '+id+' chain fixture']);const H=await git(objects,['rev-parse','HEAD']),packet=await f.packet({H,sourceAt:new Date().toISOString(),executionAt:new Date().toISOString()}),nextRequest={...request,item:packet.item,candidate:{...candidate,H},previousOperation};return records.register(id,packet.item,nextRequest);};
 const parent=await next('parent',root);records.finish(parent.operation,{status:'awaiting_publication'});const child=await next('child',parent.operation),c=child.request.candidate;
 const grant=await owner.adopt({kind:'delegate',adoption:owner.scope.sha,roles:['background'],targets:[c.target],actions:['receive'],paths:[],resourceRefs:[],expiresAt:new Date(Date.now()+3600000).toISOString()}),{payloadSha256,...base}=owner.request,action={...base,item:child.item,candidate:{H:c.H,B:c.B,subjectSha256:null},action:'receive' as const,formalWorkSha256:request.workSha256},refresh=async()=>{const {profile}=owner.a.configuration();return Promise.all(owner.a.sourceRequests(grant.sha).map(r=>readOwnerSource(profile,r.proposalSha256,r.commentId,join(f.root,randomUUID()))));},observations=await refresh();
 owner.a.reserveAction('child-action',action,'background',grant.sha,observations);const stage:FormalStage={key:'round-3/review',role:'reviewer',actorRole:'background',candidate:c,inputSha256:hash('child input'),systemSha256:hash('child role'),materialSha256:hash('child material'),directory:join(f.root,'child'),authorityIntent:'child-action',budgetIntent:'child-action',action,authorization:grant.sha,resources:[]};records.prepareStage(child.operation,stage);records.checkStage(child.operation,stage.key,observations);
 records.stop(root);let ran=false;assert.throws(()=>records.effect(child.operation,stage.key,observations,()=>{ran=true;},true),/formal_stopped|stopped_or_unknown/);assert.equal(ran,false);assert.equal(records.stage(child.operation,stage.key).dispatched,false);assert.equal(records.state(child.operation).stopped,true);assert.equal(records.state(parent.operation).stopped,true);assert.equal(records.state(root).terminal.result.status,'awaiting_publication');assert.equal(records.state(child.operation).request.previousOperation,parent.operation);assert.throws(()=>records.register('after-stop',child.item,{...child.request,previousOperation:root}),/formal_stopped/);
});

for(const changeAdoption of [false,true])test('formal stage uses the original receive authority/resource envelope; adoption changes before terminal='+changeAdoption,async t=>{
 const f=await messageFixture(t),owner=await messageAuthority(f),ledger=await ledgerFixture(t);f.q.resources().configure(Buffer.from(canonical(ledger.profile)));f.q.authority().enableGovernedReceiver();f.q.authority().enableFormalReviewResources();
 const item=f.q.status().items.find((i:any)=>i.id===f.item),binding=requirements(owner),candidate:FormalCandidate={repository:item.candidate.repository,pr:item.candidate.pr,H:item.candidate.H,B:item.candidate.B,target:item.candidate.targetRef,requirementsSha256:binding.requirementsSha256},request={kind:'tongxu-formal-pr-review',item:f.item,candidate,material:binding.material,executionKind:'fixture',workSha256:hash('fixed formal work')};
 if(!changeAdoption){const {material,...missing}=request,altered={...material,adoptedScope:{...material.adoptedScope,source:material.adoptedScope.source+'-not-original'}};for(const invalid of [missing,{...request,candidate:{...candidate,requirementsSha256:hash('unrelated requirements')}},{...request,material:altered,candidate:{...candidate,requirementsSha256:hash(canonical(altered))}}])assert.throws(()=>f.q.formalReviews().register('invalid',f.item,invalid),/formal_requirements_binding_invalid/);}
 const registered=f.q.formalReviews().register('one-pr',f.item,request),operation=registered.operation;
 const grant=await owner.adopt({kind:'delegate',adoption:owner.scope.sha,roles:['background'],targets:[candidate.target],actions:['receive'],paths:[],resourceRefs:[ledger.profile.resources[0]!.ref],expiresAt:new Date(Date.now()+3600000).toISOString()});
 const {payloadSha256,...originalAction}=owner.request;const intent='formal-review-'+randomUUID(),action={...originalAction,action:'receive' as const,formalWorkSha256:hash('fixed formal work'),item:f.item,candidate:{H:candidate.H,B:candidate.B,subjectSha256:null},resourceRefs:[ledger.profile.resources[0]!.ref]},refresh=async()=>{const {profile}=f.q.authority().configuration();return Promise.all(f.q.authority().sourceRequests(grant.sha).map(r=>readOwnerSource(profile,r.proposalSha256,r.commentId,join(f.root,randomUUID()))));};
 f.q.authority().reserveAction(intent,action,'background',grant.sha,await refresh());
 const resource={...ledger.request,operation,authorityIntent:intent,actionSha256:hash(canonical(action)),role:'background' as const};
 const stage:FormalStage={key:'round-1/review',role:'reviewer',candidate,inputSha256:hash('actual formal input'),systemSha256:hash('actual role system'),materialSha256:hash('complete material'),actorRole:'background',directory:join(f.root,'formal-review'),authorityIntent:intent,budgetIntent:intent,action,authorization:grant.sha,resources:[resource]};
 f.q.formalReviews().prepareStage(operation,stage);
 const prepared=await prepareResourceRequest(f.store,Buffer.from(canonical(resource)),'background');await resourceAction(f.store,prepared.id,'claim','background');
 assert.equal(ledger.state().claims.length,1);assert.equal(f.q.resources().status(prepared.id).state,'held');
 const stale=new DatabaseSync(join(f.store,'queue.sqlite'));try{assert.throws(()=>stale.prepare("UPDATE operations SET status='complete',result='{}' WHERE id=?").run(operation),/formal_review_consumer_required/);}finally{stale.close();}
 f.q.formalReviews().dispatched(operation,stage.key,await refresh());assert.throws(()=>f.q.formalReviews().dispatched(operation,stage.key,[]),/no_resend|source|observation/);
 assert.throws(()=>f.q.formalReviews().finish(operation,{status:'pass',reviewKey:stage.key,candidate}),/stage_unknown|complete_reviewer/);
 // This storage-only test explicitly supplies a synthetic captured-turn
 // original; native parsing is tested by the runner, not claimed here.
 f.q.formalReviews().returned(operation,stage.key,{candidateH:candidate.H,reviewedInputSha256:stage.materialSha256,verdict:'PASS',report:'Explicit storage fixture',findings:[],coverageGaps:[],ownerQuestions:[]}, {inputSha256:stage.inputSha256,systemSha256:stage.systemSha256,candidate,role:'reviewer',completeCapture:true,executionKind:'fixture'}, {'fixture-turn.txt':Buffer.from('explicit storage proof; no model')});
 const fact={...stage,key:'round-1/fact',role:'verifier_fact' as const,inputSha256:hash('next bounded fact turn')};f.q.formalReviews().prepareStage(operation,fact);f.q.formalReviews().dispatched(operation,fact.key,await refresh());f.q.formalReviews().returned(operation,fact.key,{report:'Explicit second storage turn'}, {inputSha256:fact.inputSha256,systemSha256:fact.systemSha256,candidate,role:'verifier_fact',completeCapture:true,executionKind:'fixture'}, {'fixture-fact.txt':Buffer.from('explicit second storage proof; no model')});f.q.formalReviews().completeResourcePhase(operation,intent);await resourceAction(f.store,prepared.id,'record-result','background');assert.equal(ledger.state().settlements.length,1);assert.equal(f.q.formalReviews().state(operation).resourcesSettled,true);
 f.q.formalReviews().check(operation); // A valid precheck cannot authorize a later terminal after S changes.
 if(changeAdoption){const old=binding.material.adoptedScope.proposal;assert.equal(old.kind,'adopt_scope');if(old.kind!=='adopt_scope')throw new Error('fixture_adoption_required');await owner.adopt({...old,scopeVersion:old.scopeVersion+'-next',body:{...old.body,acceptance:[...old.body.acceptance,'New terminal requirement']},previousAdoption:owner.scope.sha});assert.throws(()=>f.q.formalReviews().finish(operation,{status:'pass',reviewKey:stage.key,candidate}),/formal_candidate_or_requirements_changed/);const retained=f.q.formalReviews().state(operation);assert.equal(retained.terminal,null);assert.equal(retained.resourcesSettled,true);assert.deepEqual(retained.request,request);assert.equal(retained.stages[0]!.returned.result.verdict,'PASS');assert.equal(f.q.status().claims.length,1);}
 else{const done=f.q.formalReviews().finish(operation,{status:'pass',reviewKey:stage.key,candidate});assert.equal(done.terminal.result.status,'pass');assert.equal(f.q.status().claims.length,0);assert.equal(f.q.formalReviews().register('one-pr',f.item,request).operation,operation);
  assert.equal(f.q.formalReviews().reviewMaterialStatus(operation),'current');
  await owner.adopt({kind:'revoke',decision:owner.scope.sha});
  assert.equal(f.q.formalReviews().reviewMaterialStatus(operation),'historical');
  assert.equal(f.q.formalReviews().state(operation).terminal.result.status,'pass');
 }
});

test('ended formal review preserves its original record while the existing independent receiver can still use its own ordinary binding',async t=>{
 const f=await messageFixture(t),owner=await messageAuthority(f);owner.a.enableGovernedReceiver();owner.a.enableFormalReviewResources();
 const item=f.q.status().items.find((i:any)=>i.id===f.item),binding=requirements(owner),candidate:FormalCandidate={repository:item.candidate.repository,pr:item.candidate.pr,H:item.candidate.H,B:item.candidate.B,target:item.candidate.targetRef,requirementsSha256:binding.requirementsSha256},request={kind:'tongxu-formal-pr-review',item:f.item,candidate,material:binding.material,executionKind:'fixture',workSha256:hash('fixed formal work')},op=f.q.formalReviews().register('formal-and-existing-receiver',f.item,request).operation;
 const grant=await owner.adopt({kind:'delegate',adoption:owner.scope.sha,roles:['background','receiver'],targets:[candidate.target],actions:['receive'],paths:[],resourceRefs:[],expiresAt:new Date(Date.now()+3600000).toISOString()}),{payloadSha256,...base}=owner.request,action={...base,action:'receive' as const},refresh=async()=>{const {profile}=owner.a.configuration();return Promise.all(owner.a.sourceRequests(grant.sha).map(r=>readOwnerSource(profile,r.proposalSha256,r.commentId,join(f.root,randomUUID()))));};
 owner.a.reserveAction('formal-first',action,'background',grant.sha,await refresh());
 const formalAction={...action,formalWorkSha256:hash('fixed formal work')};owner.a.reserveAction('formal-with-binding',formalAction,'background',grant.sha,await refresh());const stage:FormalStage={key:'round-1/review',role:'reviewer',actorRole:'background',candidate,inputSha256:hash('formal input'),systemSha256:hash('role'),materialSha256:hash('material'),directory:join(f.root,'native'),authorityIntent:'formal-with-binding',budgetIntent:'formal-with-binding',action:formalAction,authorization:grant.sha,resources:[]};f.q.formalReviews().prepareStage(op,stage);f.q.formalReviews().dispatched(op,stage.key,await refresh());
 f.q.formalReviews().returned(op,stage.key,{candidateH:candidate.H,reviewedInputSha256:stage.materialSha256,verdict:'PASS',report:'Explicit storage fixture',findings:[],coverageGaps:[],ownerQuestions:[]},{role:'reviewer',inputSha256:stage.inputSha256,systemSha256:stage.systemSha256,candidate,completeCapture:true,executionKind:'fixture'},{'fixture.txt':Buffer.from('synthetic storage original')});f.q.formalReviews().completeResourcePhase(op,'formal-with-binding');const before=f.q.formalReviews().finish(op,{status:'pass',reviewKey:stage.key,candidate});
 owner.a.reserveAction('ordinary-after-formal',action,'receiver',grant.sha,await refresh());const path=join(f.root,'plan.json'),plan=JSON.parse(await readFile(path,'utf8'));plan.governance={authorityIntent:'ordinary-after-formal',resourceRequests:[]};await writeFile(path,JSON.stringify(plan));const result=await runReception(path);assert.equal(result.receiver.phase,'returned');assert.equal(await f.count(),1);assert.deepEqual(f.q.formalReviews().state(op).terminal,before.terminal);assert.equal(f.q.receiverState(op).receiver.authorityIntent,'ordinary-after-formal');
});

import {mkdir} from 'node:fs/promises';
import {formalFixture} from './formal-round-fixture.js';
import {FormalReviews} from '../../src/formal-review-store.js';

test('formal fix refusal reads the dispatched continuation after multiple resumes and unsent writer checks',async t=>{
 const f=await formalFixture(t);
 const {operation}=await f.controls.prepare(f.entry.id,'fix-refusal-replay');
 const base=f.q.formalReviews().state(operation),{directory,candidate}=base.request;
 const round=base.executionRound,prefix='round-'+round,key=prefix+'/fix',inputSha256=hash('original fix');
 const sessionId='original-session',originalThread='original-thread';
 const scope={stage:{key:prefix+'/repair-scope',role:'reviewer'},dispatched:true,
   returned:{result:{},proof:{captureSegment:2,originals:{'source-continuation.json':{sha256:hash('scope')}},
     native:{sessionId,threadId:originalThread,company:'OpenAI'}}}};
 const fix={stage:{key,role:'fix',candidate,inputSha256},dispatched:true,returned:null};
 const first={operation,key,sessionId,inputSha256,priorTurnId:'original-turn',followupSha256:hash('continued once')};
 const last={...first,priorTurnId:'resumed-turn',previousInputSha256:first.followupSha256,
   followupSha256:hash('continued twice'),writerRefusal:[hash('account read'),hash('second account read')]};
 // Only substitute the selected queue state. Read the actual refusal, native
 // wire and digests through report(), without starting a model or a fix.
 const state={...base,stages:[scope,fix],fixContinuations:[first,last],fixContinuation:last};
 t.mock.method(FormalReviews.prototype,'state',()=>state as unknown as typeof base);
 const path=(n:number)=>join(directory,prefix+'-correctness-initial'+'-continued'.repeat(n));
 const capture=async(n:number,input:string,message:string,threadId=originalThread,method='thread/resume')=>{
   const dir=path(n),turnId='refused-'+n,provider={thread:{id:threadId,sessionId},modelProvider:'openai',model:'fixture'};
   const error={codexErrorInfo:'cyberPolicy',message};
   const frames=(rows:unknown[])=>rows.map(row=>canonical(row)+'\n').join('');
   const streams={'stderr.txt':'','stdin.ndjson':frames([{method,id:1,params:{threadId}},
     {method:'turn/start',id:2,params:{threadId,input:[{type:'text',text:input}]}}]),
     'stdout.ndjson':frames([{id:1,result:provider},{id:2,result:{turn:{id:turnId}}},
       {method:'turn/completed',params:{threadId,turn:{id:turnId,status:'failed',items:[],error}}}])};
   const files=Object.fromEntries(Object.entries(streams).map(([name,data])=>[name,hash(data)]));
   const binding={run:directory,candidate,sessionId,threadId,turnIds:[turnId],nativeResumeReplyId:1};
   const originals={'capture-status.json':{status:'complete',failure:null,files},
     'native-cyber-refusal.json':{candidate,threadId,turnId,error,inputSha256:hash(input),model:provider.model,
       modelProvider:provider.modelProvider,observedAt:new Date().toISOString()},
     'thread.json':provider,'binding.json':binding,'inputs.json':[{input}]};
   await mkdir(dir,{recursive:true,mode:0o700});
   for(const [name,raw] of Object.entries(streams))await writeFile(join(dir,name),raw);
   for(const [name,value] of Object.entries(originals))await writeFile(join(dir,name),canonical(value));
   return binding;
 };
 const read=async()=>{
   const report=await f.controls.report(f.entry.id,operation);
   assert.equal(report.newModelInputs,0);
   const stage=report.fullStages.at(-1)!;
   assert.equal(stage.key,key);assert.equal(stage.result,null);assert.equal(stage.proof,null);
   return 'refusal' in stage?stage.refusal:undefined;
 };
 // Segment 2 held the initial repair, 3 the first continuation. Two
 // metadata-only failures consumed 4 and 5. Only 6 received the last input.
 await capture(3,'continued once','earlier refusal');
 await capture(7,'continued twice','unconfirmed later directory');
 assert.equal(await read(),undefined);
 const binding=await capture(6,'continued twice','original second continuation refusal');
 const refusal=await read();
 assert.equal(refusal?.message,'original second continuation refusal');
 assert.equal(refusal.inputSha256,last.followupSha256);
 last.inputSha256=hash('unrelated repair');
 await assert.rejects(read(),/formal_resume_original_changed/);
 last.inputSha256=inputSha256;
 last.previousInputSha256=hash('wrong predecessor');
 await assert.rejects(read(),/formal_resume_original_changed/);
 last.previousInputSha256=first.followupSha256;
 last.followupSha256=hash('different input');
 assert.equal(await read(),undefined);
 last.followupSha256=hash('continued twice');
 const file=join(path(6),'binding.json');
 await writeFile(file,canonical({...binding,sessionId:'different'}));
 assert.equal(await read(),undefined);
 await writeFile(file,canonical(binding));
 assert.deepEqual(await read(),refusal);
 // Each alternate capture has internally matching wire hashes and session ID.
 await capture(6,'continued twice','wrong thread','another-thread');
 assert.equal(await read(),undefined);
 await capture(6,'continued twice','new thread',originalThread,'thread/start');
 assert.equal(await read(),undefined);
 assert.equal((await f.calls()).length,0);
});

import {FormalReviewControls} from '../../src/formal-review-controls.js';
import {startWorkbench} from '../../src/workbench.js';
async function waitFor(check:()=>Promise<boolean>,interval=10){for(let i=0;i<1000;i++){if(await check())return;await new Promise(r=>setTimeout(r,interval));}throw new Error('formal_stop_fixture_timeout');}
test('formal panel shares blockers across entries in one queue but allows the same branch in an independent queue',async t=>{
 const a=await formalFixture(t,'pass',false,true),b=await formalFixture(t);
 assert.notEqual(a.live.candidate.B,b.live.candidate.B);
 assert.deepEqual([a.live.candidate.repository,a.live.candidate.target],[b.live.candidate.repository,b.live.candidate.target]);
 const alias={...a.entry,id:'same-queue-entry',source:'same-queue-source'};
 const other={...b.entry,id:'independent-entry',source:'independent-source'};
 const catalog=join(a.root,'two-queues.json'),bytes=canonical({schemaVersion:1,kind:'tongxu-formal-review-catalog',entries:[a.entry,alias,other]});
 await writeFile(catalog,bytes);
 const controls=await FormalReviewControls.load(catalog,hash(bytes),[...a.sources,{...a.sources[0]!,id:alias.source},
   {...b.sources[0]!,id:other.source}],undefined,async entry=>entry.id===other.id?b.live:a.live);
 t.after(()=>controls.drain());
 const first=await controls.prepare(a.entry.id,'first-queue');assert.equal(first.holdsTarget,true);
 const entries=await controls.state();
 assert.equal(entries[0]!.queue,entries[1]!.queue);assert.notEqual(entries[0]!.queue,entries[2]!.queue);
 const {page:ui}=await import('../w7/github-projects-ui-fixture.js'),view=await ui();
 view.run(await readFile(new URL('../../../web/workbench/formal-review.js',import.meta.url),'utf8'));
 view.run('Object.assign(formalData(),'+JSON.stringify({loaded:true,available:true,entries})+')');
 const panel=(entry:typeof alias,candidate:typeof a.live.candidate)=>view.run('formalReviewPanel('+JSON.stringify(entry.source)+','+
   JSON.stringify({entry:entry.id,candidate})+')');
 const startButton=(p:any)=>p.children.find((n:any)=>n.tag==='button'&&n.textContent==='启动正式审核');
 const same=panel(alias,a.live.candidate),separate=panel(other,b.live.candidate);
 assert.equal(startButton(same).disabled,true);
 assert.match(JSON.stringify(same),/历史候选.*占用该目标分支/);
 assert.equal(startButton(separate).disabled,false);
 assert.doesNotMatch(JSON.stringify(separate),/占用该目标分支/);
 const second=await controls.prepare(other.id,'second-queue');assert.equal(second.holdsTarget,true);
 assert.equal(a.q.formalReviews().state(first.operation).holdsTarget,true);
 assert.equal(b.q.formalReviews().state(second.operation).holdsTarget,true);
});

for(const http of [false,true])test('formal checks isolate an entry-local wait across queues and a cold reopen; http='+http,async t=>{
 const a=await formalFixture(t),c=await formalFixture(t);
 const other={...c.entry,id:'ready-entry',source:'ready-source'};
 const sources=[...a.sources,{...c.sources[0]!,id:other.source}];
 const catalog=join(a.root,'entry-checks.json');
 const bytes=canonical({schemaVersion:1,kind:'tongxu-formal-review-catalog',entries:[a.entry,other]});
 await writeFile(catalog,bytes);
 const aParent=await a.controls.prepare(a.entry.id,'waiting-parent');
 const initial=await FormalReviewControls.load(catalog,hash(bytes),sources,undefined,async entry=>entry.id===other.id?c.live:a.live);
 const cParent=await initial.prepare(other.id,'ready-parent');await initial.drain();
 for(const [f,parent] of [[a,aParent],[c,cParent]] as const)
   f.q.formalReviews().finish(parent.operation,{status:'awaiting_publication',fix:{H1:f.live.candidate.H}});
 const read=async(entry:{id:string})=>entry.id===other.id?c.live:a.live;
 const visited:string[]=[];
 let holdAutomatic:Promise<void>|undefined;
 const prepare=t.mock.method(FormalReviewControls.prototype,'prepare',async function(
   this:FormalReviewControls,id:string,_request:string,_previous:unknown,explicit:boolean
 ){
   visited.push(id);
   if(id===a.entry.id){
     if(!explicit)await holdAutomatic;
     throw new Error(explicit?'formal_current_candidate_material_not_imported':'formal_next_verifier_preparation_requires_original_inspection');
   }
   return {...cParent,entry:other.id};
 });
 t.mock.method(FormalReviewControls.prototype,'begin',async()=>cParent);
 const path=join(a.root,'entry-check-workbench.json');
 await writeFile(path,canonical({schemaVersion:1,kind:'tongxu-controlled-workbench',title:'Entry check fixture',
   goal:'Isolate an entry-local wait',sources:sources.map(source=>({...source,title:source.id})),
   formalReview:{path:catalog,sha256:hash(bytes)}}));
 for(let reopen=0;reopen<2;reopen++){
   if(!http){
    const controls=await FormalReviewControls.load(catalog,hash(bytes),sources,undefined,read);
    let release!:()=>void;holdAutomatic=new Promise<void>(resolve=>{release=resolve;});
    try{
      visited.length=0;
      const automatic=controls.advance(false);
      await waitFor(async()=>visited.includes(a.entry.id)&&visited.includes(other.id));
      const manual=controls.advance(true,a.entry.id);
      assert.deepEqual([...visited].sort(),[a.entry.id,other.id].sort());
      release();
      await Promise.all([automatic,manual]);
      assert.equal(visited.filter(id=>id===a.entry.id).length,2);
      const state=a.q.formalReviews().state(aParent.operation);
      assert.equal(state.detail.reason,'formal_current_candidate_material_not_imported');
      assert.equal(state.detail.foregroundChecks,1);
    }finally{release();holdAutomatic=undefined;await controls.drain();}
    continue;
   }
   const app=await startWorkbench(path,undefined,{formalSourceReader:read});
   try{
     const url=new URL(app.url);
     visited.length=0;
     const response=await fetch(url.origin+'/api/formal-review/'+other.id+'/check',{method:'POST',
       headers:{Authorization:'Bearer '+url.hash.slice(1),Origin:url.origin,'Content-Type':'application/json'},body:'{}'});
     assert.equal(response.status,200,await response.text());
     assert.deepEqual(visited,[other.id]);
   }finally{await app.close();}
 }
 prepare.mock.restore();
});

for(const shared of [true,false])for(const http of [false,true])test('damaged formal history is isolated before and after a selected check; shared='+shared+'; http='+http,async t=>{
 const a=await formalFixture(t);
 const original=await a.controls.prepare(a.entry.id,'damaged');
 const records=a.q.formalReviews();
 records.finish(original.operation,{status:'awaiting_publication',fix:{H1:a.live.candidate.H},fixture:'only this original is removed'});
 const c=shared?a:await formalFixture(t);
 const ready=shared?await a.packet({H:a.live.candidate.H,B:a.live.candidate.B,pr:2,target:'independent'}):{item:c.item};
 const live=shared?{...a.live,candidate:{...a.live.candidate,pr:2,target:'independent'}}:c.live;
 const entry={...c.entry,id:'ready-entry',source:'ready-source'},sources=[...a.sources,{id:entry.source,store:c.store,item:ready.item}];
 const catalog=join(a.root,'damaged-history.json'),bytes=canonical({schemaVersion:1,kind:'tongxu-formal-review-catalog',entries:[a.entry,entry]});
 await writeFile(catalog,bytes);
 const read=async(e:{id:string})=>e.id===entry.id?live:a.live;
 const controls=await FormalReviewControls.load(catalog,hash(bytes),sources,undefined,read);
 t.after(()=>controls.drain());
 const parent=await controls.prepare(entry.id,'ready');
 c.q.formalReviews().finish(parent.operation,{status:'awaiting_publication',fix:{H1:live.candidate.H}});
 const db=new DatabaseSync(join(a.store,'queue.sqlite'));
 try{
   if(shared){
     // A healthy registration predating the routing field still belongs to C.
     const registration=db.prepare("SELECT data FROM events WHERE kind='formal_review_registered' AND object=?").get(parent.operation) as {data:string};
     const {value}=JSON.parse(registration.data);delete value.entry;
     const bytes=Buffer.from(canonical(value)),sha256=hash(bytes);
     db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(sha256,bytes);
     db.prepare("UPDATE events SET data=? WHERE kind='formal_review_registered' AND object=?").run(canonical({value,sha256}),parent.operation);
   }
   const event=db.prepare("SELECT data FROM events WHERE kind='formal_review_terminal' AND object=?").get(original.operation) as {data:string};
   assert.equal(db.prepare('DELETE FROM blobs WHERE hash=?').run(JSON.parse(event.data).sha256).changes,1);
 }
 finally{db.close();}
 assert.equal(c.q.formalReviews().forEntry(entry.id,true)[0]?.operation,parent.operation);
 const visited:string[]=[];
 t.mock.method(FormalReviewControls.prototype,'prepare',async (id:string)=>{visited.push(id);return parent;});
 t.mock.method(FormalReviewControls.prototype,'begin',async()=>parent);
 await controls.advance(false);
 assert.deepEqual(visited,[entry.id]);
 visited.length=0;
 await controls.advance(true,entry.id);
 assert.deepEqual(visited,[entry.id]);
 assert.deepEqual((await controls.state(entry.id)).map(item=>item.id),[entry.id]);
 assert.equal((await controls.state()).find(item=>item.id===a.entry.id)?.problem,'formal_original_missing_or_changed');
 if(!http)return;
 const path=join(a.root,'damaged-history-workbench.json');
 await writeFile(path,canonical({schemaVersion:1,kind:'tongxu-controlled-workbench',title:'Damage isolation',goal:'Selected check',
   sources:sources.map(source=>({...source,title:source.id})),formalReview:{path:catalog,sha256:hash(bytes)}}));
 const app=await startWorkbench(path,undefined,{formalSourceReader:read});
 try{
   const url=new URL(app.url),headers={Authorization:'Bearer '+url.hash.slice(1),Origin:url.origin,'Content-Type':'application/json'};
   visited.length=0;
   const check=await fetch(url.origin+'/api/formal-review/'+entry.id+'/check',{method:'POST',headers,body:'{}'});
   const value=await check.json() as any;
   assert.equal(check.status,200,JSON.stringify(value));
   assert.deepEqual(value.entries.map((item:any)=>item.id),[entry.id]);
   assert.deepEqual(visited,[entry.id]);
   const status=await fetch(url.origin+'/api/formal-review',{headers});
   const state=await status.json() as any;
   assert.equal(status.status,200,JSON.stringify(state));
   assert.equal(state.entries.find((item:any)=>item.id===a.entry.id).problem,'formal_original_missing_or_changed');
   assert.equal(state.entries.find((item:any)=>item.id===entry.id).requests[0].operation,parent.operation);
 }finally{await app.close();}
});
