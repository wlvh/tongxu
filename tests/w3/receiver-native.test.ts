import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {setup} from './receiver-fixture.js';
import {ready} from './receiver-authority-fixture.js';
import {nativeClaudeFixture,nativePlan} from './receiver-native-fixture.js';
import {additionalFixture} from '../w7/additional-cli-fixture.js';
import {nativeReceptionFixture} from '../w7/native-reception-fixture.js';
import {runReception,reconcileReception,parseReceiverPlan} from '../../src/receiver.js';
import {ReceptionControls} from '../../src/reception-controls.js';
import {registeredReceiverMetadata} from '../../src/receiver-metadata.js';
import {QueueStore} from '../../src/queue-store.js';
import {hash} from '../../src/snapshot.js';

async function fixture(t:test.TestContext,tool:'claude'|'kimi',mode:string,governed=true){
  const f=governed?await ready(t):await setup(t),plan=await nativePlan(f.plan);
  let count=f.count;
  if(tool==='kimi'){
    const k=await additionalFixture(t,'kimi',mode,'receiver');
    await writeFile(k.binary,(await readFile(k.binary,'utf8')).replace(
      "envelope=JSON.parse(responseKind==='message'?input:input.slice(input.lastIndexOf('\\n')+1))",
      'envelope=JSON.parse(input).taskAndEvidence'));
    plan.ai={revision:1,scope:{account:{id:7},repository:{id:1,nodeId:'R_1',fullName:'fixture/reception'}},
      roles:{receiver:{tool:'kimi',executable:k.binary,model:'fixture/model-next',effort:'future-depth',
        resolvedModel:null,settingsRevision:1,role:'receiver',project:{account:7,repository:1,nodeId:'R_1'},
        catalogObservedAt:new Date().toISOString()}}};
    plan.billing.providers=['kimi'];
    count=async()=>(await k.calls()).length;
  }else{
    await nativeReceptionFixture(plan.claudeExecutable,f.trace,{mode});
    await nativeClaudeFixture(plan);
  }
  await writeFile(f.path,JSON.stringify(plan));
  return {...f,plan,count};
}

test('new ordered reviews require a native checkout before admission while an existing capture stays readable',async t=>{
  const fresh=await setup(t),historical=await setup(t);
  for(const f of [fresh,historical]){
    await nativeReceptionFixture(f.plan.claudeExecutable,f.trace);
    await writeFile(f.path,JSON.stringify({...f.plan,executionKind:'native_capture'}));
  }
  const original=await runReception(historical.path);
  assert.equal(original.receiver.phase,'returned');
  // Only the presence and kind of the formal reference are needed for this
  // admission test. No Docker verification or external member lookups.
  const formal=t.mock.method(QueueStore.prototype,'formalReceptionReview',()=>({
    composition:{kind:'ordered-composition-review'}
  }));
  await writeFile(fresh.path,JSON.stringify({...fresh.plan,executionKind:'native_capture',schemaVersion:2,sourcePaths:[],
    memberSources:[0,1].map(index=>({index,manifestHash:hash(String(index)),sourcePaths:['sample.js']}))}));
  await assert.rejects(runReception(fresh.path),/receiver_native_project_binding_invalid/);
  assert.equal(await fresh.count(),0);
  assert.equal(fresh.q.status().operations.length,0);
  assert.equal((await runReception(historical.path)).receiver.bindingHash,original.receiver.bindingHash);
  assert.equal(await historical.count(),1);
  assert.equal(formal.mock.callCount(),1);
});

test('native reception accepts long waits within the timer range and rejects overflow',async t=>{
  const f=await fixture(t,'claude','complete',false);
  const parse=(timeoutMs:number)=>parseReceiverPlan(Buffer.from(JSON.stringify({...f.plan,timeoutMs})));
  for(const ms of [1000,2_700_000,2_147_483_647])assert.equal(parse(ms).timeoutMs,ms);
  for(const ms of [999,1000.5,2_147_483_648])assert.throws(()=>parse(ms),/invalid_receiver_plan/);
});

for(const tool of ['claude','kimi'] as const){
  for(const mode of ['return','bad-binding'])test('native receiver verifies registered originals and settles exactly once '+tool+' '+mode,async t=>{
    const f=await fixture(t,tool,mode),result=await runReception(f.path),r=result.receiver;
    assert.equal(result.status,mode==='return'?'receiver_evaluated':'receiver_invalid_result',JSON.stringify(result.reason));
    assert.equal(r.blobs['completed.json'],undefined);
    if(mode==='return')assert.equal(r.judgment.verdict,'RETURN_FOR_WORK');
    else{
      assert.equal(r.invalidResult.reason,'receiver_final_binding_or_judgment_invalid');
      const invalid=f.q.status([], [result.operation]).operations.find((op:any)=>op.id===result.operation).invalidOutput;
      assert.equal(hash(invalid),r.invalidResult.finalTextSha256);
      assert.notEqual(JSON.parse(invalid).bindingHash,r.bindingHash);
    }
    assert.equal(f.q.resources().status(f.plan.governance!.resourceRequests[0]!).state,'consumed',JSON.stringify(result.resources));
    const historic=await QueueStore.observeConditionalReception(f.store,f.item,result.operation),metadata=historic.nativeExecution;
    assert.equal(metadata.state,'recorded');
    assert.equal(metadata.model,tool==='kimi'?'fixture/model-next':'explicit-fixture');
    assert.equal(metadata.version,tool==='kimi'?'999.1.0':'99.9.0 (Claude Code)');
    assert.equal(metadata.evidenceSha256,r.blobs['stdout.ndjson'].sha256);
    assert.ok(metadata.session);
    if(mode==='return'){
      const registered=f.q.reviewRecords().registerJudgment(result.operation,{taskClass:'fixture',riskClass:'bounded',
        coverageWindow:'native protocol',source:'explicit local sample'});
      assert.equal(registered.session,metadata.session);
      assert.equal(registered.model,metadata.model);
      assert.equal(registered.toolVersion,metadata.version);
    }
    const bytes=new Map(historic.originals.map(v=>[v.sha256,Buffer.from(v.text,'base64')]));
    const corrupt=(name:string)=>registeredReceiverMetadata(r,sha=>sha===r.blobs[name].sha256?Buffer.from('other'):bytes.get(sha)!);
    for(const name of ['stdout.ndjson','stdin.ndjson','executable.json','exit.json','capture-status.json'])
      assert.equal(corrupt(name).state,'unavailable');
    const cold=await reconcileReception(f.store,result.operation);
    assert.equal(cold.status,result.status);
    assert.equal(cold.duplicate,true);
    assert.equal((f as Awaited<ReturnType<typeof ready>>).ledger!.state().settlements.length,1);
    assert.equal(await f.count(),1);
  });
  test('workbench reopens the verified original refusal without replay or a judgment '+tool,async t=>{
    const f=await fixture(t,tool,'refused',false),result=await runReception(f.path);
    assert.equal(result.reason,'native_model_refused');
    const r=f.q.receiverState(result.operation).receiver;
    const path=join(f.root,'controls.json'),catalog=JSON.stringify({schemaVersion:1,kind:'tongxu-reception-controls',
      entries:[{id:'control',source:'source',template:{path:f.path,sha256:hash(await readFile(f.path))},authorization:'a'.repeat(64),budgets:[]}]});
    await writeFile(path,catalog);
    const reopen=async()=>{
      const controls=await ReceptionControls.load(path,hash(catalog),[{id:'source',store:f.store,item:f.item}]);
      const entry=(await controls.state())[0]!;
      assert.ok('phase' in entry,JSON.stringify(entry));
      return entry;
    };
    const entry=await reopen();
    assert.equal(entry.phase,'dispatch_registered');
    assert.equal(entry.verdict,null);
    assert.equal(entry.refusal?.message,'The fixture agent declined this original request.',JSON.stringify(entry));
    assert.equal(entry.refusal?.inputSha256,r.inputSha256);
    assert.equal(entry.refusal?.bindingHash,r.bindingHash);
    assert.equal(entry.refusal?.operation,result.operation);
    assert.ok(entry.refusal?.sessionId&&entry.refusal.turnId);
    assert.equal(entry.refusal?.automaticResend,false);
    assert.equal((await runReception(f.path)).status,'receiver_unknown');
    assert.equal(f.q.status().claims.length,1);
    const wire=join(r.directory,tool,'stdout.ndjson');
    const original=await readFile(wire,'utf8');
    await writeFile(wire,original.replace('declined','accepted'));
    assert.equal((await reopen()).refusal,undefined);
    await writeFile(wire,original);
    await reconcileReception(f.store,result.operation,'Explicit fixture close with preserved refusal');
    await unlink(wire);
    assert.deepEqual((await reopen()).refusal,entry.refusal);
    assert.equal(await f.count(),1);
  });
}

test('explicit native close requires both the original process group and a clean checkout',async t=>{
  const f=await fixture(t,'claude','refused',false),exe=f.plan.claudeExecutable,child=join(f.root,'child.pid');
  await writeFile(exe,(await readFile(exe,'utf8')).replace("import fs from 'node:fs';","import fs from 'node:fs';import {spawn} from 'node:child_process';")
    .replace("emit({type:'result'",`const child=spawn(process.execPath,['-e','setTimeout(()=>{},20000)'],{stdio:'ignore'});child.unref();fs.writeFileSync(${JSON.stringify(child)},String(child.pid));emit({type:'result'`));
  const result=await runReception(f.path),r=f.q.receiverState(result.operation).receiver;
  const stage=join(r.directory,'claude'),pid=Number(await readFile(child,'utf8'));
  let running=true;
  t.after(()=>{if(running)try{process.kill(pid,'SIGTERM');}catch{}});
  assert.equal(JSON.parse(await readFile(join(stage,'exit.json'),'utf8')).code,0);
  const close=()=>reconcileReception(f.store,result.operation,'Explicit fixture manual closure');
  await assert.rejects(close(),/receiver_native_project_process_group_active_or_unknown/);
  assert.equal(f.q.status().claims.length,1);
  process.kill(pid,'SIGTERM');running=false;
  const dirty=join(r.directory,'native-worktree','untracked.txt');
  await writeFile(dirty,'child change');
  const leader=JSON.parse(await readFile(join(stage,'process.json'),'utf8')).pid;
  for(let i=0;i<100;i++){try{process.kill(-leader,0);}catch{break;}await new Promise(resolve=>setTimeout(resolve,20));}
  await assert.rejects(close(),/receiver_native_project_source_changed/);
  assert.equal(f.q.status().claims.length,1);
  await unlink(dirty);
  assert.equal((await close()).independentReception,'closed_without_judgment');
  assert.equal(f.q.status().claims.length,0);
  assert.equal(await f.count(),1);
});

test('native reception returns exactly the designated integration member and the original repair is idempotent',
 {skip:!process.env.TONGXU_TEST_DOCKER_CONFIG},async t=>{
 const {memberInputFixture}=await import('../integration-member/repair-fixture.js');
 const {runQueueRepair}=await import('../../src/queue-repair.js');
 const {raw}=await import('../integration/fixture.js');
 const f=await memberInputFixture(t,'project',true,false,true);
 const parent=f.original.receiver;
 assert.equal(parent.judgment.verdict,'RETURN_FOR_WORK');
 assert.ok(!parent.blobs['completed.json']);
 assert.ok(parent.judgment.consumedIntegration);
 const selection=f.association,returns=f.q.integrationMemberReturns();
 for(const bad of [{...selection,member:{...selection.member,index:1}},
    {...selection,reception:{...selection.reception,finalSha256:'0'.repeat(64)}},{...selection,findingIndexes:[1]}])
   assert.throws(()=>returns.record(raw(bad)));
 const x=await f.prepareRepair(),before=await f.authorState(),result=await runQueueRepair(x.planPath);
 assert.equal(result.repairStatus,'completed');
 const repair=f.q.status().operations.find((o:any)=>o.id===x.memberOperation).result.repair;
 assert.equal(repair.sourceReceptionOperation,f.parent.operation);
 assert.equal(repair.memberReturnSha256,x.memberReturn.sourceSha256);
 assert.equal(repair.result.sourceCandidate.H,f.A);
 const prompt=await readFile(join(x.request.executionRoot,'operation/attempt-1/fact-and-repair/stdin.ndjson'),'utf8');
 assert.ok(prompt.includes(parent.judgment.report)&&prompt.includes(x.memberReturn.sourceSha256)&&prompt.includes(x.C));
 assert.match(await readFile(join(x.request.executionRoot,'workspace/src/normalize.mjs'),'utf8'),/Untitled/);
 const trace=await readFile(x.model.trace);
 assert.equal((await runQueueRepair(x.planPath)).duplicate,true);
 assert.deepEqual(await readFile(x.model.trace),trace);
 assert.deepEqual(await f.authorState(),before);
 assert.deepEqual(f.q.receiverState(f.parent.operation).receiver.judgment,parent.judgment);
});
