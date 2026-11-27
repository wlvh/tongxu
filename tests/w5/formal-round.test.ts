import test from 'node:test';
import assert from 'node:assert/strict';
import {formalFixture,ended,assertFormalImpactRevoked} from './formal-round-fixture.js';
import {readFileSync} from 'node:fs';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {canonical} from '../../src/comparison.js';
import {hash} from '../../src/snapshot.js';
import {FormalReviewControls} from '../../src/formal-review-controls.js';
import {QueueFormalRoundHost} from '../../src/formal-review-host.js';
import type {FormalStage} from '../../src/formal-review-store.js';
import {revokeInOtherProcess} from './repair-fixture.js';

test('local revocation inside formal native registration prevents transport',async t=>{
 const f=await formalFixture(t),prepared=await f.controls.prepare(f.entry.id,'local-revoke');
 const records=f.q.formalReviews(),original=records.state(prepared.operation).request;
 const submit=QueueFormalRoundHost.prototype.submit;
 let intent:Buffer|undefined,directory:string|undefined;
 t.mock.method(QueueFormalRoundHost.prototype,'submit',function<T>(this:QueueFormalRoundHost,stage:FormalStage,effect:()=>T):T{
   return submit.call(this,stage,()=>{
     assert.equal(this.operation,prepared.operation);
     assert.equal(this.q.formalReviews().stage(this.operation,stage.key).dispatched,true);
     directory=stage.directory;
     intent=readFileSync(join(directory,'turn-1-intent.json'));
     revokeInOtherProcess(this.directory);
     return effect();
   }) as T;
 });
 await f.controls.begin(f.entry.id,prepared.operation);
 const refused=await ended(f,prepared.operation);
 assert.ok(directory&&intent);
 const wire=await readFile(join(directory,'stdin.ndjson'),'utf8');
 const calls=await f.calls();
 t.diagnostic(`Formal native registration: ${wire.split('\n').filter(line=>line&&JSON.parse(line).method==='turn/start').length} turn/start, ${calls.length} fixture inputs`);
 assert.doesNotMatch(wire,/"method":"turn\/start"/);
 assert.equal(calls.length,0);
 assert.equal(refused.phase,'waiting');
 assert.equal(refused.detail.reason,'repair_revoked');
 assert.equal(refused.result,null);
 assert.equal(refused.holdsTarget,true);
 assert.equal(JSON.parse(intent.toString()).status,'send_registered');
 assert.deepEqual(await readFile(join(directory,'turn-1-intent.json')),intent);
 await f.controls.begin(f.entry.id,prepared.operation);
 assert.equal((await ended(f,prepared.operation)).result,null);
 assert.deepEqual(records.state(prepared.operation).request,original);
 assert.deepEqual(await readFile(join(directory,'turn-1-intent.json')),intent);
 assert.equal(await readFile(join(directory,'stdin.ndjson'),'utf8'),wire);
 assert.equal((await f.calls()).length,0);
});

test('formal impact revocation after dispatch registration blocks single-review Claude',async t=>{
 const f=await formalFixture(t,'refuted'),prepared=await f.controls.prepare(f.entry.id,'revoked-impact');
 await assertFormalImpactRevoked(t,f,prepared.operation,'round-1/impact-0');
});

for(const mode of ['pass','p2','incomplete','owner','refuted','refuted-owner','refuted-incomplete','fix-owner','fix-no-change','disagree'])test('formal original normal controller: '+mode,async t=>{
 const f=await formalFixture(t,mode),prepared=await f.controls.prepare(f.entry.id,'one-request');await f.controls.begin(f.entry.id,prepared.operation);const report=await ended(f,prepared.operation),calls=await f.calls();
 if(['pass','p2'].includes(mode)){assert.equal(report.phase,'pass',JSON.stringify(report.detail));assert.equal(calls.length,1);assert.equal(report.fullStages.length,1);assert.equal(report.result.review.findings.length,mode==='p2'?1:0);}
 else if(mode==='incomplete'){assert.equal(report.phase,'needs_evidence',JSON.stringify(report.detail));assert.equal(calls.length,1);}
 else if(mode==='owner'){assert.equal(report.phase,'owner_decision');assert.equal(calls.length,1);assert.equal(report.result.review.ownerQuestions.length,1);}
 else if(mode.startsWith('refuted')){assert.equal(report.phase,mode==='refuted'?'pass':mode==='refuted-owner'?'owner_decision':'needs_evidence',JSON.stringify(report.detail));assert.equal(calls.length,5);assert.equal(report.fullStages.filter((s:any)=>s.role==='verifier_impact').length,1);assert.equal(report.result.reviewKey,'round-1/refutation-review');const fact=report.fullStages.filter((s:any)=>s.role==='verifier_fact');assert.equal(fact.length,2);assert.equal(fact[0].proof.native.sessionId,fact[1].proof.native.sessionId);assert.equal(report.result.review.ownerQuestions.length,mode==='refuted-owner'?1:0);}
 else if(mode.startsWith('fix-')){assert.equal(report.phase,mode==='fix-owner'?'owner_decision':'needs_evidence');assert.equal(calls.length,5);assert.equal(report.result.report.decision,mode==='fix-owner'?'needs_owner':'no_change');assert.match(report.result.report.report,/Issue 72/);assert.equal(report.result.fix,undefined);const fact=report.fullStages.filter((s:any)=>s.role==='verifier_fact'||s.role==='fix');assert.equal(fact.length,3);assert.equal(new Set(fact.map((s:any)=>s.proof.native.sessionId)).size,1);}
 else{assert.equal(report.phase,'needs_evidence',JSON.stringify(report.detail));assert.equal(report.result.exchangeRounds,3);assert.equal(report.fullStages.filter((s:any)=>s.role==='verifier_impact').length,4);assert.equal(report.fullStages.filter((s:any)=>s.key.endsWith('/fix')).length,0);}
 const before=JSON.stringify(await f.calls());await f.controls.report(f.entry.id,prepared.operation);await f.controls.begin(f.entry.id,prepared.operation);assert.equal(JSON.stringify(await f.calls()),before);
});
if(process.env.TONGXU_TEST_DOCKER_CONFIG)test('formal confirmed whole batch hands actual write to the SAME native fact context and binds real Docker tests to H2',async t=>{const f=await formalFixture(t,'confirmed',true),s=await f.controls.prepare(f.entry.id,'same-fact-fix');await f.controls.begin(f.entry.id,s.operation);const r=await ended(f,s.operation);assert.equal(r.phase,'awaiting_publication',JSON.stringify(r.detail));assert.notEqual(r.result.fix.H1,r.candidate.H);assert.equal(r.result.fix.tested.passed,true);const stages=r.fullStages.filter((s:any)=>s.role==='verifier_fact'||s.role==='fix');assert.equal(stages.length,3);assert.equal(new Set(stages.map((s:any)=>s.proof.native.sessionId)).size,1);assert.equal(new Set(stages.map((s:any)=>s.proof.native.threadId)).size,1);assert.equal(new Set(stages.map((s:any)=>s.proof.native.turnId)).size,3);assert.equal(r.result.fix.actualPublished,false);assert.equal(f.ledger!.state().claims.length,2);assert.equal(f.ledger!.state().settlements.length,2);assert.equal(f.q.reviewRecords().status().events.filter((e:any)=>e.kind==='repair_batch_published').length,0);});

for(const field of ['H','B','target'])test('actual formal start refuses changed '+field+' and preserves the original unsent candidate',async t=>{const f=await formalFixture(t),s=await f.controls.prepare(f.entry.id,'candidate-race');f.live.candidate[field as 'H'|'B'|'target']=field==='target'?'other':'f'.repeat(40);await f.controls.begin(f.entry.id,s.operation);const r=await ended(f,s.operation);assert.equal(r.phase,'waiting');assert.match(r.detail.reason,/candidate_or_requirements_changed/);assert.equal((await f.calls()).length,0);assert.equal(r.fullStages.length,0);});
test('stop and cold report reads do not send another role or reset the original candidate',async t=>{const f=await formalFixture(t),s=await f.controls.prepare(f.entry.id,'stop-before-input');await f.controls.stop(f.entry.id,s.operation);await f.controls.begin(f.entry.id,s.operation);assert.equal((await f.calls()).length,0);await f.controls.drain();const {FormalReviewControls}=await import('../../src/formal-review-controls.js'),{readFile}=await import('node:fs/promises'),{hash}=await import('../../src/snapshot.js');const cold=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live);t.after(()=>cold.drain());const r=await cold.report(f.entry.id,s.operation);assert.equal(r.stopped,true);assert.equal(r.candidate.H,f.live.candidate.H);await cold.begin(f.entry.id,s.operation);assert.equal((await f.calls()).length,0);});
if(process.env.TONGXU_TEST_DOCKER_CONFIG)for(const {divergent,stop} of [{divergent:false,stop:'none'},{divergent:true,stop:'none'},...['before','preparing','prepared','in-flight'].map(stop=>({divergent:false,stop}))])test('published H2 and exact PR Fix Record automatically enter a NEW complete review; divergent B='+divergent+'; parent stop='+stop,async t=>{
 const f=await formalFixture(t,'confirmed',false,divergent),s=await f.controls.prepare(f.entry.id,'new-head-loop');await f.controls.begin(f.entry.id,s.operation);const first=await ended(f,s.operation);assert.equal(first.phase,'awaiting_publication',JSON.stringify(first.detail));const {sourceFixture}=await import('../events/source-fixture.js'),{readEventSource}=await import('../../src/event-source.js'),{sourceTick}=await import('../../src/event-tick.js'),{git}=await import('../../src/repair-workspace.js'),{canonical}=await import('../../src/comparison.js'),{join}=await import('node:path');
 const remote=await sourceFixture(t,'fixture/reception'),fix=first.result.fix;f.q.events().configure(Buffer.from(canonical(remote.profile)));await remote.change({H:fix.H1,B:first.candidate.B,target:first.candidate.target,body:'PR body without the required original Fix Record'});f.live.candidate.H=fix.H1;f.live.observation=await readEventSource(remote.profile,1,join(remote.root,'before-record'));await assert.rejects(f.controls.advance(),/formal_remote_fix_and_record_not_verified/);assert.equal((await f.controls.state())[0]!.requests.length,1);assert.equal(f.q.reviewRecords().status().events.filter((e:any)=>e.kind==='repair_batch_published').length,0);
 await git(f.entry.objects,['fetch','--no-tags',fix.workspace,fix.H1]);const next=await f.packet({H:fix.H1,B:first.candidate.B,sourceAt:new Date().toISOString(),executionAt:new Date().toISOString()});assert.notEqual(next.item,f.item);await remote.change({body:fix.proposedPRBody});await sourceTick(f.store);f.live.observation=await readEventSource(remote.profile,1,join(remote.root,'with-record'));
 const before=(await f.calls()).length;
 if(stop==='before'){await f.controls.stop(f.entry.id,s.operation);await f.controls.advance();assert.equal((await f.controls.state())[0]!.requests.length,1);assert.equal((await f.calls()).length,before);return;}
 if(stop==='preparing'){
  const advancing=f.controls.advance().then(()=>null,error=>error),deadline=Date.now()+10000;
  while(!f.q.formalReviews().sourceForReviewRecords(s.operation).published&&Date.now()<deadline)await new Promise(r=>setTimeout(r,1));
  assert.ok(f.q.formalReviews().sourceForReviewRecords(s.operation).published);assert.equal((await f.controls.state())[0]!.requests.length,1);await f.controls.stop(f.entry.id,s.operation);const error=await advancing;assert.match(error?.message??'',/formal_stopped/);assert.equal((await f.controls.state())[0]!.requests.length,1);assert.equal((await f.calls()).length,before);return;
 }
 if(stop==='prepared'){
  const previous=f.q.formalReviews().state(s.operation),child=await f.controls.prepare(f.entry.id,previous.request.id,previous);await f.controls.stop(f.entry.id,s.operation);await f.controls.begin(f.entry.id,child.operation);const retained=await ended(f,child.operation);assert.equal(retained.stopped,true);assert.equal(retained.fullStages.length,0);assert.equal((await f.calls()).length,before);return;
 }
 if(stop==='in-flight'){
  const release=join(f.root,'release-child-review'),script=await readFile(f.n.config.codexExecutable,'utf8'),paused=script.replace(/finishReview=r=>[^;]+;/,'finishReview=r=>{const poll=()=>fs.existsSync('+JSON.stringify(release)+')?finish({...r,verdict:"REWORK_REQUIRED",findings:[{id:"child-followup",priority:1,description:"Explicit child batch requiring another fact stage",evidence:["sample.js"]}]}):setTimeout(poll,10);poll();};');assert.notEqual(paused,script);await writeFile(f.n.config.codexExecutable,paused);
  try{await f.controls.advance();const child=(await f.controls.state())[0]!.requests.find((r:any)=>r.round===2)!;const deadline=Date.now()+10000;while((await f.calls()).length<before+1&&Date.now()<deadline)await new Promise(r=>setTimeout(r,5));assert.equal((await f.calls()).length,before+1);await f.controls.stop(f.entry.id,s.operation);await writeFile(release,'retain the already sent reviewer result');const retained=await ended(f,child.operation);assert.equal(retained.stopped,true);assert.equal(retained.fullStages.length,1);assert.equal(retained.fullStages[0]!.result.verdict,'REWORK_REQUIRED');assert.equal(retained.result,null);assert.equal(retained.resourcesSettled,true);await f.controls.begin(f.entry.id,child.operation);assert.equal((await f.calls()).length,before+1);await f.controls.drain();const cold=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live);t.after(()=>cold.drain());assert.equal((await cold.report(f.entry.id,child.operation)).stopped,true);await cold.begin(f.entry.id,child.operation);assert.equal((await f.calls()).length,before+1);}
  finally{await writeFile(release,'allow cleanup');}return;
 }
 await f.controls.advance();const all=(await f.controls.state())[0]!.requests,second=all.find((r:any)=>r.round===2);assert.ok(second,JSON.stringify(all));const result=await ended(f,second.operation);assert.equal(result.phase,'pass',JSON.stringify(result.detail));assert.equal(result.candidate.H,fix.H1);assert.equal(result.candidate.B,first.candidate.B);assert.equal(await git(f.entry.objects,['rev-parse','HEAD']),first.candidate.H);assert.equal(await git(f.entry.objects,['status','--porcelain']),'');assert.equal(result.previousOperation,first.operation);assert.equal(result.fullStages.length,1);assert.notEqual(result.fullStages[0].proof.native.sessionId,first.fullStages[0].proof.native.sessionId);const batches=f.q.reviewRecords().status().events.filter((e:any)=>e.kind==='repair_batch_published');assert.equal(batches.length,1);assert.equal(batches[0]!.data.H,fix.H1);await f.controls.advance();assert.equal(f.q.reviewRecords().status().events.filter((e:any)=>e.kind==='repair_batch_published').length,1);
});

for(const field of ['H','B','target'])test('a '+field+' change after actual reviewer submission keeps its old report without signing current PASS',async t=>{const f=await formalFixture(t,'slow'),s=await f.controls.prepare(f.entry.id,'during-review');const old=f.live.candidate[field as 'H'|'B'|'target'];await f.controls.begin(f.entry.id,s.operation);while(!(await f.calls()).length)await new Promise(r=>setTimeout(r,5));f.live.candidate[field as 'H'|'B'|'target']=field==='target'?'next-target':'e'.repeat(40);const r=await ended(f,s.operation);assert.equal(r.phase,'waiting');assert.match(r.detail.reason,/candidate_or_requirements_changed/);assert.equal(r.fullStages[0].result.verdict,'PASS');assert.equal(r.candidate[field],old);assert.equal(r.result,null);assert.equal((await f.calls()).length,1);await f.controls.begin(f.entry.id,s.operation);await ended(f,s.operation);assert.equal((await f.calls()).length,1);});
for(const mode of ['pass','p2','refuted','proposal-only','before-send'])test('formal adopted requirements remain current through terminal: '+mode,async t=>{
 const f=await formalFixture(t,mode==='refuted'?'refuted':mode==='p2'?'p2':'pass',mode==='pass'),release=join(f.root,'release-final-review'),script=await readFile(f.n.config.codexExecutable,'utf8');
 const paused=script.replace(/finishReview=r=>[^;]+;/,'finishReview=r=>{'+(mode==='refuted'?'if(!refutation){finish(r);return;}':'')+'const poll=()=>fs.existsSync('+JSON.stringify(release)+')?finish(r):setTimeout(poll,10);poll();};');assert.notEqual(paused,script);await writeFile(f.n.config.codexExecutable,paused);
 const s=await f.controls.prepare(f.entry.id,'adopted-requirements'),original=f.q.formalReviews().state(s.operation).request,old=f.owner.a.inspectRecordedDecision(f.owner.scope.sha).proposal;if(old.kind!=='adopt_scope')throw new Error('fixture_adoption_required');const proposal={...old,scopeVersion:old.scopeVersion+'-next',body:{...old.body,acceptance:[...old.body.acceptance,'Explicit new acceptance during review']},previousAdoption:f.owner.scope.sha};
 try{if(mode==='before-send')await f.owner.adopt(proposal);await f.controls.begin(f.entry.id,s.operation);const inputs=mode==='refuted'?5:mode==='before-send'?0:1;
  if(inputs){const end=Date.now()+30000;while((await f.calls()).length<inputs&&Date.now()<end)await new Promise(r=>setTimeout(r,10));assert.equal((await f.calls()).length,inputs);if(mode==='proposal-only')f.owner.a.prepare('not-adopted',Buffer.from(canonical(proposal)));else await f.owner.adopt(proposal);}
  await writeFile(release,'finish the original final reviewer');const r=await ended(f,s.operation);assert.equal(r.phase,mode==='proposal-only'?'pass':'waiting',JSON.stringify(r.detail));if(mode!=='proposal-only'){assert.match(r.detail.reason,/candidate_or_requirements_changed/);assert.equal(r.result,null);}if(inputs)assert.equal(r.fullStages.at(-1)!.result.verdict,'PASS');else assert.equal(r.fullStages.length,0);assert.deepEqual(f.q.formalReviews().state(s.operation).request,original);assert.equal(r.resourcesSettled,true);assert.equal((await f.calls()).length,inputs);
  await f.controls.begin(f.entry.id,s.operation);await ended(f,s.operation);await f.controls.drain();const cold=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live);t.after(()=>cold.drain());await cold.report(f.entry.id,s.operation);await cold.begin(f.entry.id,s.operation);const end=Date.now()+5000;while((await cold.state())[0]!.requests[0]!.controllerActive&&Date.now()<end)await new Promise(r=>setTimeout(r,10));const retained=await cold.report(f.entry.id,s.operation);assert.equal(retained.phase,r.phase);assert.equal((await f.calls()).length,inputs);assert.deepEqual(f.q.formalReviews().state(s.operation).request,original);
 }finally{await writeFile(release,'allow fixture cleanup');}
});
test('a submitted native turn with no complete result is preserved and cannot be resent after a cold controller',async t=>{const f=await formalFixture(t,'hang'),s=await f.controls.prepare(f.entry.id,'unknown-native');await f.controls.begin(f.entry.id,s.operation);const r=await ended(f,s.operation);assert.equal(r.phase,'waiting');assert.equal(r.fullStages[0].result,null);assert.equal((await f.calls()).length,1);await f.controls.drain();const {FormalReviewControls}=await import('../../src/formal-review-controls.js'),{readFile}=await import('node:fs/promises'),{hash}=await import('../../src/snapshot.js');const cold=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live);t.after(()=>cold.drain());await cold.begin(f.entry.id,s.operation);for(let i=0;i<100;i++){if(!(await cold.state())[0]!.requests[0]!.controllerActive)break;await new Promise(r=>setTimeout(r,10));}const saved=await cold.report(f.entry.id,s.operation);assert.match(saved.detail.reason,/sent_or_unknown_no_resend/);assert.equal((await f.calls()).length,1);});
if(process.env.TONGXU_TEST_DOCKER_CONFIG)for(const divergent of [false,true])test('after published H2 the existing collector and guarded Docker verifier build next originals without hand-written packets or per-round plans; divergent B='+divergent,async t=>{
 const f=await formalFixture(t,'confirmed',false,divergent),s=await f.controls.prepare(f.entry.id,'automatic-material');await f.controls.begin(f.entry.id,s.operation);const first=await ended(f,s.operation);assert.equal(first.phase,'awaiting_publication',JSON.stringify(first.detail));const fix=first.result.fix,{sourceFixture}=await import('../events/source-fixture.js'),{readEventSource}=await import('../../src/event-source.js'),{readFile,writeFile}=await import('node:fs/promises'),{join}=await import('node:path'),{git}=await import('../../src/repair-workspace.js'),{hash}=await import('../../src/snapshot.js'),{canonical}=await import('../../src/comparison.js'),remote=await sourceFixture(t,'fixture/reception');
 const script=(await readFile(remote.profile.ghExecutable,'utf8'))
  .replace('value={number:1,body:s.body','value={id:101,number:1,body:s.body')
  .replace('comments:s.comments.length','commits:s.collectionCommits.length,changed_files:s.collectionFiles.length,comments:s.comments.length');
 await writeFile(remote.profile.ghExecutable,script);remote.profile.ghSha256=hash(script);const mergeBase=first.material.mergeBase;if(divergent)assert.notEqual(mergeBase,first.candidate.B);const commits=(await git(fix.workspace,['rev-list',mergeBase+'..'+fix.H1])).split('\n').filter(Boolean).map(sha=>({sha,commit:{message:'Explicit actual local fixture commit'}})),files=(await git(fix.workspace,['diff','--name-only',mergeBase,fix.H1])).split('\n').filter(Boolean).map(filename=>({filename,status:'modified',patch:'explicit fixture listing; actual complete patch is read from Git'})),prefix='repos/fixture/reception';
 await remote.change({H:fix.H1,B:first.candidate.B,target:first.candidate.target,body:fix.proposedPRBody,collectionCommits:commits,collectionFiles:files,related:{[prefix+'/pulls/1/commits?per_page=100&page=1']:commits,[prefix+'/pulls/1/files?per_page=100&page=1']:files,[prefix+'/issues/72']:{id:172,updated_at:new Date().toISOString(),number:72,title:'Explicit adopted formal flow',body:f.live.issue.body,comments:0,html_url:f.live.issue.url},[prefix+'/issues/72/comments?per_page=100&page=1']:[]}});f.q.events().configure(Buffer.from(canonical(remote.profile)));f.live.candidate.H=fix.H1;f.live.observation=await readEventSource(remote.profile,1,join(remote.root,'actual-published-read'));
 const restPr=f.live.observation.records.find(record=>record.kind==='pr'&&record.endpoint===prefix+'/pulls/1');
 assert.ok(restPr,'fixture must return a REST PR response before collection');
 assert.equal(JSON.parse(restPr.body.toString()).id,101,'collector requires the id in the REST PR body');
 await f.controls.advance();
 const all=(await f.controls.state())[0]!.requests,second=all.find((r:any)=>r.round===2);assert.ok(second,JSON.stringify(all));const result=await ended(f,second.operation);assert.equal(result.phase,'pass',JSON.stringify(result.detail));assert.equal(result.candidate.H,fix.H1);assert.equal(result.candidate.B,first.candidate.B);assert.equal(result.material.mergeBase,mergeBase);assert.equal(await git(f.entry.objects,['rev-parse','HEAD']),first.candidate.H);assert.equal(await git(f.entry.objects,['status','--porcelain']),'');const validation=f.q.formalReviews().forEntry(f.entry.id+':candidate-material');assert.equal(validation.length,1);assert.equal(validation[0]!.terminal.result.status,'candidate_material_recorded');assert.equal(validation[0]!.stages[0].stage.role,'test');assert.ok(validation[0]!.stages[0].returned.proof.evidenceIndexSha256);assert.ok(f.q.status().items.some((i:any)=>i.id===result.item&&i.summary.reportId!==first.material.sourceEvidence?.reportId));
 const nonGet=(await remote.get()).requests.filter((request:{method:string})=>request.method!=='GET');
 assert.ok(nonGet.length>0,'guarded Docker verification must request the final read-only source');
 for(const {method,path} of nonGet)assert.deepEqual({method,path},{method:'POST',path:'graphql'});
});
