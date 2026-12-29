import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {ResourceRecords} from '../../src/resource-store.js';
import {resourceRequestHash} from '../../src/resource-contract.js';
import {mkdir,readFile,readdir,rename,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {formalFixture,ended,assertUnclaimedCapabilityTimeout} from './formal-round-fixture.js';
import {sourceFixture} from '../events/source-fixture.js';
import {eventMaterialHash,readEventSource} from '../../src/event-source.js';
import {sourceTick} from '../../src/event-tick.js';
import {FormalReviewControls} from '../../src/formal-review-controls.js';
import {git} from '../../src/repair-workspace.js';
import {canonical} from '../../src/comparison.js';
import {hash} from '../../src/snapshot.js';
import {FormalReviews} from '../../src/formal-review-store.js';
import {AuthorityRecords} from '../../src/authority-store.js';
import {DatabaseSync} from 'node:sqlite';
import {EventRecords} from '../../src/event-store.js';
import {QueueStore} from '../../src/queue-store.js';
import {PublicationHttp} from '../../src/publication-http.js';
import {prepareFormalCandidate} from '../../src/formal-candidate.js';
import {readCandidateStartSource} from '../../src/formal-candidate-source.js';
import {dockerProtocolFixture} from '../w2/docker-protocol-fixture.js';
import {FormalWorkCriteriaChanged,type FormalCombinationBinding,type FormalCriteriaStaleness} from '../../src/project-work.js';

function foregroundClock(t:test.TestContext,controls:FormalReviewControls){
  let scheduled:{handle:ReturnType<typeof setTimeout>;check:()=>void}|undefined;
  const control=controls as unknown as {scheduleForegroundCheck:(check:()=>void)=>ReturnType<typeof setTimeout>};
  const schedule=t.mock.method(control,'scheduleForegroundCheck',(check:()=>void)=>{
    const handle=setTimeout(check,10000);
    clearTimeout(handle);
    scheduled={handle,check};
    return handle;
  });
  return {
    pending:()=>scheduled&&controls['timer']===scheduled.handle?1:0,
    fire(){
      assert.ok(scheduled&&controls['timer']===scheduled.handle,'foreground discovery timer must remain scheduled');
      const {check}=scheduled;
      scheduled=undefined;
      check();
    },
    async tick(){this.fire();await controls['checking'];},
    restore(){schedule.mock.restore();}
  };
}

test('candidate launch binds one complete GraphQL capture to one start intent',async t=>{
  const f=await sourceFixture(t),repository=f.profile.repository,H='a'.repeat(40),B='b'.repeat(40);
  const issue={number:72,body:'Accepted requirements',url:`https://github.com/${repository}/issues/72`};
  const author={id:7},comment={id:19,body:'Overall comment',user:author};
  await f.change({body:'PR body',comments:[comment],
    inline:[{...comment,id:20,body:'Line comment',path:'src/main.js',line:4,commit_id:H}],
    reviews:[{...comment,id:21,body:'Review body',state:'APPROVED',commit_id:H}],
    related:{[`repos/${repository}/issues/${issue.number}`]:{id:172,...issue,html_url:issue.url}}});
  const rest=await readEventSource(f.profile,1,join(f.root,'original-REST'));
  assert.equal(rest.result.complete,true);
  const candidate={repository,pr:1,H,B,target:'main'},intent={id:'fixture-docker-id',containerId:'fixture-container',directory:f.root,binding:null};
  const binding={operation:'fixture-operation',stage:'round-2/test-1',run:'fixture-run',planSha256:hash('test plan'),intent};
  const observe=(name:string)=>readCandidateStartSource(join(f.root,name),f.profile,candidate,issue,binding);
  const source=await observe('complete');
  assert.throws(()=>source({...binding,intent:{...intent,containerId:'different-container'}}),/formal_candidate_start_source_incomplete/);
  assert.equal(source(binding),eventMaterialHash(rest.result.semantic));
  assert.throws(()=>source(binding),/formal_candidate_start_source_incomplete/);
  for(const mode of ['bad-pagination','missing-thread-count','forbidden-comments']){
    await f.change({mode});
    await assert.rejects(observe(mode),/formal_candidate_start_source_incomplete/);
  }
  await f.change({mode:'normal',exitCode:1});
  await assert.rejects(observe('nonzero-process-exit'),/formal_candidate_start_source_incomplete/);
  await f.change({exitCode:0});
  const changed=await observe('changed-original'),folder=join(f.root,'changed-original');
  const [http]=await readdir(folder);
  const path=join(folder,http!,'stdout.http');
  const raw=await readFile(path);
  await writeFile(path,Buffer.concat([raw,Buffer.from(' ')]));
  assert.throws(()=>changed(binding),/formal_candidate_start_source_incomplete/);
});

test('formal timer start is serial during a check and drain prevents rearming',async t=>{
  const {mkdtemp}=await import('node:fs/promises'),{tmpdir}=await import('node:os');
  const root=await mkdtemp(join(tmpdir(),'formal-timer-'));
  const catalog=join(root,'catalog.json'),bytes=Buffer.from(canonical({schemaVersion:1,kind:'tongxu-formal-review-catalog',entries:[]}));
  await writeFile(catalog,bytes);
  const controls=await FormalReviewControls.load(catalog,hash(bytes),[]),clock=foregroundClock(t,controls);
  let release!:()=>void;
  const pending=new Promise<void>(resolve=>{release=resolve;});
  let checks=0;
  controls.advance=async()=>{checks++;await pending;};
  try{
    controls.start();controls.start();assert.equal(clock.pending(),1);
    // A Docker watchdog happens to use the same delay as the foreground poll.
    const unrelated=setTimeout(()=>{},10000);
    try{assert.equal(clock.pending(),1,'an unrelated watchdog must remain on the real clock');}
    finally{clearTimeout(unrelated);}
    clock.fire();controls.start();controls.start();
    assert.equal(clock.pending(),0,'start during checking cannot schedule another timer');
    const drained=controls.drain();release();await drained;
    controls.start();assert.equal(clock.pending(),0);assert.equal(checks,1);
  }finally{
    release();await controls.drain();clock.restore();
    const {rm}=await import('node:fs/promises');await rm(root,{recursive:true,force:true});
  }
});

async function publishedFixture(t:test.TestContext,incompleteItem=false,beforeWork?:(f:Awaited<ReturnType<typeof formalFixture>>)=>Promise<FormalCombinationBinding|void>,withLedger=false,forceFirstCapabilityTimeout=false){
  const f=await formalFixture(t,'confirmed',withLedger,false,undefined,forceFirstCapabilityTimeout?'timeout-first-capabilities':'normal');
  const combination=await beforeWork?.(f);
  const prepared=await f.controls.prepare(f.entry.id,'published-live-source',undefined,true,undefined,undefined,combination||undefined);
  await f.controls.begin(f.entry.id,prepared.operation);
  let first=await ended(f,prepared.operation);
  if(forceFirstCapabilityTimeout||withLedger&&first.detail?.reason==='resource_provider_timeout_result_unknown'){
    const {operation}=prepared;
    const {id,stage,capture,startedAt,endedAt}=await assertUnclaimedCapabilityTimeout(f,first,operation,'round-1/review');
    assert.equal((await f.controls.begin(f.entry.id,operation)).controllerActive,true);
    first=await ended(f,operation);
    assert.equal(first.operation,operation);
    const reviewer=f.q.formalReviews().stage(operation,stage.key);
    assert.deepEqual(reviewer.stage,stage);
    assert.ok(reviewer.returned);
    const inputs=(await readFile(join(stage.directory,'stdin.ndjson'),'utf8')).trim().split('\n')
      .map(line=>JSON.parse(line)).filter(frame=>frame.method==='turn/start');
    assert.equal(inputs.length,1);
    assert.equal(hash(inputs[0].params.input[0].text),stage.inputSha256);
    assert.equal(f.q.resources().status(id).claimAttempts,1);
    t.diagnostic(JSON.stringify({operation,capture,startedAt,endedAt,firstCapability:'resource_provider_timeout_result_unknown',
      sameOriginalOperation:true,claimsBeforeRecovery:0,originalReviewerInputs:inputs.length,resumedPhase:first.phase}));
  }
  assert.equal(first.phase,'awaiting_publication',JSON.stringify(first.detail));
  const fix=first.result.fix;
  const remote=await sourceFixture(t,'fixture/reception',true);
  const source=(await readFile(remote.profile.ghExecutable,'utf8'))
    .replace('comments:s.comments.length','commits:s.collectionCommits.length,changed_files:s.collectionFiles.length,comments:s.comments.length');
  await writeFile(remote.profile.ghExecutable,source);
  remote.profile.ghSha256=hash(source);
  remote.profile.pollIntervalMs=60000;
  const commits=(await git(fix.workspace,['rev-list',first.material.mergeBase+'..'+fix.H1]))
    .split('\n').filter(Boolean).map(sha=>({sha,commit:{message:'Explicit actual local fixture commit'}}));
  const files=(await git(fix.workspace,['diff','--name-only',first.material.mergeBase,fix.H1]))
    .split('\n').filter(Boolean).map(filename=>({filename,status:'modified',patch:'Explicit fixture listing; complete patch is read from Git'}));
  const prefix='repos/fixture/reception';
  await remote.change({H:fix.H1,B:first.candidate.B,target:first.candidate.target,body:fix.proposedPRBody,
    collectionCommits:commits,collectionFiles:files,related:{
      [prefix+'/pulls/1/commits?per_page=100&page=1']:commits,
      [prefix+'/pulls/1/files?per_page=100&page=1']:files,
      [prefix+'/issues/72']:{id:172,updated_at:new Date().toISOString(),number:72,title:'Explicit adopted formal flow',body:f.live.issue.body,comments:0,html_url:f.live.issue.url},
      [prefix+'/issues/72/comments?per_page=100&page=1']:[]
    }});
  f.q.events().configure(Buffer.from(canonical(remote.profile)));
  f.live.candidate.H=fix.H1;
  if(incompleteItem){
    await git(f.entry.objects,['fetch','--no-tags',fix.workspace,fix.H1]);
    const imported=await f.packet({H:fix.H1,B:first.candidate.B,incomplete:true,
      sourceAt:new Date().toISOString(),executionAt:new Date().toISOString()});
    assert.equal(f.q.status().items.find((item:any)=>item.id===imported.item).summary.evidenceComplete,false);
  }
  await sourceTick(f.store);
  f.live.observation=await readEventSource(remote.profile,1,join(remote.root,'fresh-published-source'));
  return {f,first,fix,remote};
}

test('formal returned review preserves the original unsettled claim after a provider result timeout',async t=>{
  const f=await formalFixture(t,'pass',true,false,undefined,'timeout-after-result');
  const {operation}=await f.controls.prepare(f.entry.id,'provider-result-timeout');
  await f.controls.begin(f.entry.id,operation);
  const blocked=await ended(f,operation);
  assert.equal(blocked.phase,'waiting');
  assert.equal(blocked.detail.reason,'resource_provider_timeout_result_unknown');
  assert.equal(blocked.controllerActive,false);
  assert.equal(blocked.holdsTarget,true);
  assert.equal(blocked.resourcesSettled,false);
  assert.equal(blocked.stages.length,1);
  assert.equal(blocked.stages[0]!.returned,true);
  const stage=f.q.formalReviews().stage(operation,'round-1/review').stage;
  const id=resourceRequestHash(stage.resources[0]!),resources=f.q.resources();
  const claim=resources.status(id),dispatch=resources.originalDispatch(id,'result');
  const input=JSON.parse(await readFile(join(dispatch.directory,'stdin.ndjson'),'utf8'));
  const exit=JSON.parse(await readFile(join(dispatch.directory,'exit.json'),'utf8'));
  assert.equal(claim.state,'result_pending');
  assert.equal(claim.resultAttempts,1);
  assert.equal(dispatch.controllerReturned,true);
  assert.equal(input.requestId,id);
  assert.equal(input.outcome.claimId,claim.claim.id);
  assert.equal(exit.signal,'SIGTERM');
  assert.equal(await readFile(join(dispatch.directory,'stdout.ndjson'),'utf8'),'');
  // The fixture ledger applied the original effect before withholding the
  // response. The first cold lookup can still return an older held view.
  const ledger=f.ledger!,settlements=ledger.state().settlements,held=f.q.status().claims,inputs=await f.calls();
  assert.deepEqual(settlements.map(row=>row.id),[id]);
  assert.equal(inputs.length,1);
  const events=()=>{
    const db=new DatabaseSync(join(f.store,'queue.sqlite'),{readOnly:true});
    try{
      const rows=db.prepare('SELECT kind,data FROM events WHERE object IN (?,?) ORDER BY id')
        .all(operation,'resource:'+id) as Array<{kind:string;data:string}>;
      return {terminals:rows.filter(row=>row.kind==='formal_review_terminal').map(row=>JSON.parse(row.data).value.result.status),
        resultSends:rows.filter(row=>row.kind==='resource_result_dispatched').length,
        lookups:rows.filter(row=>row.kind==='resource_reply_observed').map(row=>JSON.parse(row.data))
          .filter(row=>row.command==='lookup').map(row=>row.reply.result.claim),
        reasons:rows.filter(row=>row.kind==='formal_review_progress').map(row=>JSON.parse(row.data).value.detail?.reason)};
    }finally{db.close();}
  };
  const originalEvents=events();
  assert.deepEqual(originalEvents.terminals,[]);
  assert.equal(originalEvents.resultSends,1);
  assert.throws(()=>f.q.formalReviews().finish(operation,{status:'pass',candidate:stage.candidate,reviewKey:stage.key}),
    /formal_original_resource_outcome_unknown/);
  await f.controls.drain();
  const cold=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live);
  try{
    const withoutReceipt=ledger.withheldLookupOutcome;
    await writeFile(withoutReceipt,'',{flag:'wx'});
    try{
      await cold.begin(f.entry.id,operation);
      const pending=await ended({...f,controls:cold},operation),retained=events();
      assert.equal(pending.phase,'waiting');
      assert.equal(pending.detail.reason,'formal_original_resource_outcome_unknown');
      assert.equal(pending.result,null);
      assert.equal(pending.holdsTarget,true);
      assert.equal(pending.resourcesSettled,false);
      assert.deepEqual(f.q.status().claims,held);
      assert.deepEqual(retained.terminals,[]);
      assert.equal(retained.resultSends,1);
      assert.deepEqual(retained.lookups.slice(originalEvents.lookups.length),[{...claim.claim,state:'held',outcomeSha256:null}]);
      assert.deepEqual(await f.calls(),inputs);
    }finally{await rm(withoutReceipt);}
    await cold.begin(f.entry.id,operation);
    const settled=await ended({...f,controls:cold},operation);
    assert.equal(settled.phase,'pass');
    assert.equal(settled.holdsTarget,false);
    assert.equal(settled.resourcesSettled,true);
    assert.equal(resources.settledOutcome(id),true);
    assert.equal(resources.status(id).resultAttempts,1);
    assert.equal(resources.status(id).claimAttempts,1);
    assert.deepEqual(resources.originalDispatch(id,'result'),dispatch);
    assert.deepEqual(ledger.state().settlements,settlements);
    assert.deepEqual(f.q.status().claims,[]);
    const closed=events();
    assert.deepEqual(closed.terminals,['pass']);
    assert.equal(closed.resultSends,1);
    assert.equal(closed.lookups.length,originalEvents.lookups.length+2);
    assert.equal(closed.lookups.at(-1).id,claim.claim.id);
    assert.equal(closed.lookups.at(-1).outcomeSha256,resources.status(id).outcome.outcomeSha256);
    assert.ok(closed.reasons.includes('resource_provider_timeout_result_unknown'));
    assert.ok(closed.reasons.includes('formal_original_resource_outcome_unknown'));
    assert.equal((await cold.begin(f.entry.id,operation)).phase,'pass');
    assert.deepEqual(events(),closed);
    assert.deepEqual(await f.calls(),inputs);
    t.diagnostic(JSON.stringify({operation,resource:id,claim:claim.claim.id,
      coldLookups:closed.lookups.slice(originalEvents.lookups.length).map(row=>row.state),settlementSends:closed.resultSends,
      terminal:closed.terminals,claimsAfter:f.q.status().claims.length,newModelInputs:0}));
  }finally{await cold.drain();}
});

async function fixtureVerifier(t:test.TestContext,f:Awaited<ReturnType<typeof formalFixture>>,
  docker:Awaited<ReturnType<typeof dockerProtocolFixture>>,read=async()=>f.live){
  const plan=canonical({schemaVersion:2,executor:docker.config,tools:[{id:'fixture-node-tests',argv:[docker.config.node,'--test','test.mjs'],timeoutMs:10000}]});
  await writeFile(f.entry.repair.testPlan,plan);
  f.entry.repair.testPlanSha256=hash(plan);
  const catalog=canonical({schemaVersion:1,kind:'tongxu-formal-review-catalog',entries:[f.entry]});
  await writeFile(f.catalog,catalog);
  f.controls=await FormalReviewControls.load(f.catalog,hash(catalog),f.sources,undefined,read);
  t.after(()=>f.controls.drain());
}


test('candidate verification inherits the renewed parent grant and retries only a proved failed Docker observation',async t=>{
  const docker=await dockerProtocolFixture(t);
  let renewed='';
  const {f,first}=await publishedFixture(t,false,async fixture=>{
    const old=fixture.entry.authorization.test;
    const proposal=fixture.owner.a.inspectRecordedDecision(old).proposal;
    assert.equal(proposal.kind,'delegate');
    renewed=(await fixture.owner.adopt({...proposal,expiresAt:new Date(Date.now()+7200000).toISOString()})).sha;
    await fixture.owner.adopt({kind:'revoke',decision:old});
    await fixtureVerifier(t,fixture,docker);
  });
  const records=f.q.formalReviews(),parent=records.state(first.operation),entry=f.entry.id+':candidate-material';
  assert.notEqual(renewed,f.entry.authorization.test);
  assert.equal(parent.request.authorization.test,renewed);
  const inputs=await f.calls(),previous=(await docker.read()).calls.length;
  await docker.set({observeUnavailable:true});
  await assert.rejects(f.controls.advance(),/formal_next_verifier_not_started/);
  assert.deepEqual(records.forEntry(entry),[]);
  const [blocked]=records.progressHistory(first.operation,'candidate_preparation_blocked');
  assert.equal(blocked.verifierOperation,null);
  const runtime=join(blocked.directory,'docker-runtime'),report=join(blocked.directory,'verification.json');
  assert.equal(existsSync(join(runtime,'probe')),false);
  const calls=(await readdir(runtime)).filter(name=>name.startsWith('call-')).map(name=>join(runtime,name));
  assert.equal(calls.length,2);
  const originals=new Map<string,Buffer>();
  for(const path of [report,...calls])originals.set(path,await readFile(path));
  const info=calls.find(path=>JSON.parse(originals.get(path)!.toString()).exit===7)!;
  const original=originals.get(info)!,failure=JSON.parse(original.toString());
  assert.deepEqual(failure.argv.slice(-3),['info','--format','{{json .}}']);
  assert.deepEqual((await docker.read()).calls.slice(previous).map((args:string[])=>args[0]).sort(),['image','info']);
  await docker.set({observeUnavailable:false});
  const cold=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live);
  t.after(()=>cold.drain());
  await cold.advance(false);
  assert.equal(records.state(first.operation).detail.reason,'formal_next_verifier_preparation_requires_original_inspection');
  for(const change of [{exit:null},{exit:0},{finishedAt:null},{argv:[...failure.argv.slice(0,4),'start','unverified']}]){
    await writeFile(info,canonical({...failure,...change}));
    await assert.rejects(cold.advance(),/formal_original_next_verifier_unknown/);
    assert.deepEqual(records.forEntry(entry),[]);
  }
  await writeFile(info,original);
  assert.equal((await docker.read()).calls.length,previous+2);
  assert.deepEqual(await f.calls(),inputs);
  await cold.advance();
  const child=(await cold.state())[0]!.requests.find(row=>row.round===2);
  assert.ok(child);
  assert.equal((await ended({...f,controls:cold},child.operation)).phase,'pass');
  const candidates=records.forEntry(entry);
  assert.equal(candidates.length,1);
  const verifier=candidates[0]!;
  assert.equal(verifier.request.previousOperation,first.operation);
  assert.equal(verifier.request.authorization.test,renewed);
  assert.equal(verifier.stages[0].stage.authorization,renewed);
  assert.equal(records.progressHistory(first.operation,'candidate_preparation_not_started').length,1);
  assert.equal((await f.calls()).length,inputs.length+1);
  for(const [path,bytes] of originals)assert.deepEqual(await readFile(path),bytes);
});

if(process.env.TONGXU_TEST_DOCKER_CONFIG){
  for(const boundary of ['repeated-failure','saved-link','attempt-missing'] as const)test('published verifier resumes parent preparation '+boundary,async t=>{
    const host=JSON.parse(await readFile(process.env.TONGXU_TEST_DOCKER_CONFIG!,'utf8'));
    const docker=await dockerProtocolFixture(t,host.endpoint,true);
    const {f,first}=await publishedFixture(t,false,f=>fixtureVerifier(t,f,docker));
    const records=f.q.formalReviews(),entry=f.entry.id+':candidate-material';
    const root=join(records.state(first.operation).request.directory,'next-candidate');
    const starts=async()=>(await docker.read()).calls.filter((args:string[])=>args[0]==='start').length;
    const before=await starts();
    let sourceUnavailable=true;
    const open=async()=>{
      const control=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>{
        if(sourceUnavailable&&existsSync(root)){
          for(const name of await readdir(root)){
            if(!name.startsWith('verification'))continue;
            const file=join(root,name,'verification.json');
            if(existsSync(file)&&JSON.parse(await readFile(file,'utf8')).status==='running')throw new Error('fixture_source_unavailable');
          }
        }
        return f.live;
      });
      t.after(()=>control.drain());
      return control;
    };
    const original=await open();
    const attempts=boundary==='repeated-failure'?2:1;
    for(let i=0;i<attempts;i++)await assert.rejects(original.advance(),/formal_next_verifier_not_started/);
    const originals=new Map<string,Buffer>();
    const blocked=records.progressHistory(first.operation,'candidate_preparation_blocked');
    assert.equal(blocked.length,attempts);
    assert.ok(blocked.every(event=>event.verifierOperation===null&&event.refreshFailure==='fixture_source_unavailable'&&
      event.gaps.includes('docker_runtime_probe_failed')));
    for(const {directory} of records.progressHistory(first.operation,'candidate_preparation_attempt')){
      const probe=join(directory,'docker-runtime','probe','execution.json');
      const bytes=await readFile(probe),capture=JSON.parse(bytes.toString());
      assert.equal(capture.phase,'not_started');
      assert.equal(capture.cleanup,'removed');
      assert.equal(capture.clientPid,undefined);
      originals.set(probe,bytes);
      const report=join(directory,'verification.json');
      originals.set(report,await readFile(report));
    }
    assert.equal(originals.size,attempts*2);
    assert.equal(await starts(),before);
    assert.deepEqual(records.forEntry(entry),[]);
    sourceUnavailable=false;
    if(boundary!=='repeated-failure'){
      const checkpoint=boundary==='saved-link'?'candidate_preparation_not_started':'candidate_preparation_attempt';
      const progress=FormalReviews.prototype.progress;
      const interrupt=t.mock.method(FormalReviews.prototype,'progress',function(this:FormalReviews,...args:Parameters<typeof progress>){
        const saved=progress.apply(this,args);
        if(args[1]===checkpoint)throw new Error('fixture parent checkpoint saved');
        return saved;
      });
      await assert.rejects(original.advance(),/fixture parent checkpoint saved/);
      interrupt.mock.restore();
      const [link]=records.progressHistory(first.operation,'candidate_preparation_not_started');
      assert.equal(existsSync(link.nextDirectory),false);
    }
    await original.drain();
    const cold=await open();
    if(boundary==='attempt-missing'){
      await assert.rejects(cold.advance(),/formal_original_next_verifier_unknown/);
      assert.deepEqual(records.forEntry(entry),[]);
      assert.equal(await starts(),before);
    }else{
      await cold.advance(false);
      assert.equal(f.q.formalReviews().state(first.operation).detail.reason,'formal_next_verifier_preparation_requires_original_inspection');
      if(boundary==='repeated-failure'){
        const [earliest]=originals.keys(),bytes=originals.get(earliest!)!;
        await writeFile(earliest!,canonical({...JSON.parse(bytes.toString()),cleanup:'unknown'}));
        await assert.rejects(cold.advance(),/formal_original_next_verifier_unknown/);
        await writeFile(earliest!,bytes);
        assert.equal(await starts(),before);
      }
      await cold.advance();
      const child=(await cold.state())[0]!.requests.find(row=>row.round===2);
      assert.ok(child);
      assert.equal((await ended({...f,controls:cold},child.operation)).phase,'pass');
      await cold.advance();
      assert.equal(records.forEntry(entry).length,1);
      assert.equal(await starts(),before+3);
      assert.equal(records.progressHistory(first.operation,'candidate_preparation_not_started').length,attempts);
    }
    for(const [path,bytes] of originals)assert.deepEqual(await readFile(path),bytes);
  });

  test('registered verifier refuses a description edit before the scheduled source poll',async t=>{
    const host=JSON.parse(await readFile(process.env.TONGXU_TEST_DOCKER_CONFIG!,'utf8'));
    const docker=await dockerProtocolFixture(t,host.endpoint,true);
    const {f,fix,remote}=await publishedFixture(t,false,f=>fixtureVerifier(t,f,docker));
    const records=f.q.formalReviews(),entry=f.entry.id+':candidate-material';
    const checkStage=FormalReviews.prototype.checkStage;
    const reject=t.mock.method(FormalReviews.prototype,'checkStage',function(this:FormalReviews,...args:Parameters<typeof checkStage>){
      const stage=checkStage.apply(this,args);
      if(args[1]==='round-2/test-1')throw new Error('fixture_before_start');
      return stage;
    });
    try{await assert.rejects(f.controls.advance(),/formal_next_verifier_unstarted_original_requires_inspection/);}
    finally{reject.mock.restore();}
    const [verifier]=records.forEntry(entry);
    const before=(await docker.read()).calls.filter((args:string[])=>args[0]==='start').length;
    const cached=f.q.events().source(1).sequence;
    await remote.change({body:fix.proposedPRBody+'\\n\\nEdit observed before the next poll.'});
    f.live.observation=await readEventSource(remote.profile,1,join(remote.root,'unscheduled-source-read'));
    assert.notEqual(eventMaterialHash(f.live.observation.result.semantic),eventMaterialHash(f.q.events().source(1).currentResult.semantic));
    assert.equal(f.q.events().source(1).sequence,cached);
    await assert.rejects(f.controls.advance(),/formal_candidate_no_longer_current|formal_next_verifier_unstarted_original_requires_inspection/);
    assert.equal((await docker.read()).calls.filter((args:string[])=>args[0]==='start').length,before);
    assert.equal(records.state(verifier.operation).stages[0].dispatched,false);
    assert.equal(records.state(verifier.operation).holdsTarget,true);
    const retry=records.progressHistory(verifier.operation,'candidate_validation_attempt').at(-1)!;
    const report=JSON.parse(await readFile(join(retry.directory,'verification.json'),'utf8'));
    assert.ok(report.gaps.includes('docker_runtime_probe_failed'));
    const proof=JSON.parse(await readFile(join(retry.directory,'docker-runtime','probe','execution.json'),'utf8'));
    assert.deepEqual([proof.phase,proof.cleanup,proof.clientPid,proof.reason],
      ['not_started','removed',undefined,'formal_candidate_no_longer_current']);
  });

  for(const material of ['PR','Issue'] as const)for(const boundary of ['owner','resource','PR source','Issue source'] as const)for(const afterProbe of [false,true]){
  if(material==='PR'&&boundary==='PR source'||material==='Issue'&&boundary==='Issue source')continue;
  for(const forceTimeout of material==='PR'&&boundary==='resource'&&afterProbe?[false,true]:[false])
  test('verifier refuses '+material+' edits during late '+boundary+' lookup; afterProbe='+afterProbe+(forceTimeout?' after first capability timeout recovery':''),async t=>{
    const host=JSON.parse(await readFile(process.env.TONGXU_TEST_DOCKER_CONFIG!,'utf8'));
    const docker=await dockerProtocolFixture(t,host.endpoint,true);
    let remote:Awaited<ReturnType<typeof sourceFixture>>|undefined,changed=false,refreshed=false;
    let editIssue:()=>void;
    const {f,remote:source}=await publishedFixture(t,false,async f=>{
      if(f.ledger){
        const db=new DatabaseSync(join(f.ledger.root,'original-fixture.sqlite'));
        try{db.prepare('UPDATE capacity SET n=6').run();}finally{db.close();}
        f.entry.budgets.push({...f.entry.budgets[0]!,phase:'candidate'});
      }
      editIssue=()=>{f.live.issue={...f.live.issue,body:f.live.issue.body+'\nEdited Issue only.'};};
      await fixtureVerifier(t,f,docker,async()=>{
        if(remote&&changed&&!refreshed){
          f.live.observation=await readEventSource(remote.profile,1,join(remote.root,'late-material-read'));
          refreshed=true;
        }
        return f.live;
      });
    },boundary==='resource',forceTimeout);
    remote=source;
    const checkStage=FormalReviews.prototype.checkStage;
    const holdRegistration=t.mock.method(FormalReviews.prototype,'checkStage',function(this:FormalReviews,...args:Parameters<typeof checkStage>){
      const stage=checkStage.apply(this,args);
      if(args[1]==='round-2/test-1')throw new Error('fixture_first_start_denied');
      return stage;
    });
    try{await assert.rejects(f.controls.advance(),/formal_next_verifier_unstarted_original_requires_inspection/);}
    finally{holdRegistration.mock.restore();}
    const dockerCalls=(command:string)=>JSON.parse(readFileSync(join(docker.root,'state.json'),'utf8')).calls.filter((args:string[])=>args[0]===command).length;
    const starts=()=>dockerCalls('start'),baseline=starts(),beforeCreates=dockerCalls('create');
    const graphReads=async()=>(await source.get()).requests.filter((request:{path:string})=>request.path==='graphql').length;
    const beforeReads=await graphReads();
    const change=()=>{
      if(changed||starts()!==baseline+Number(afterProbe))return;
      if(material==='Issue'){
        editIssue();
        const path='repos/fixture/reception/issues/72';
        source.update(state=>{state.related[path].body+='\nEdited Issue only.';});
      }
      else{
        source.update(state=>{state.body+='\nEdited during '+boundary+' lookup.';});
      }
      changed=true;
    };
    const owner=AuthorityRecords.prototype.sourceRequests,resource=ResourceRecords.prototype.preparedStatus;
    if(boundary==='owner')t.mock.method(AuthorityRecords.prototype,'sourceRequests',function(this:AuthorityRecords,...args:Parameters<typeof owner>){
      const refs=owner.apply(this,args);queueMicrotask(change);return refs;
    });
    else if(boundary==='resource')t.mock.method(ResourceRecords.prototype,'preparedStatus',function(this:ResourceRecords,...args:Parameters<typeof resource>){
      const result=resource.apply(this,args);queueMicrotask(change);return result;
    });
    else {
      const read=PublicationHttp.prototype.candidateSource;
      t.mock.method(PublicationHttp.prototype,'candidateSource',async function(this:PublicationHttp,issue:number){
        assert.match(this.directory,/before-docker-/);
        // Inject in the interval formerly occupied by the outstanding
        // counterpart, before the single response is taken.
        await Promise.resolve();
        change();
        return read.call(this,issue);
      });
    }
    try{await f.controls.advance();}catch(error){
      assert.match((error as Error).message,/formal_candidate_or_requirements_changed|formal_candidate_no_longer_current|formal_next_verifier_unstarted_original_requires_inspection|formal_closeout_stale_candidate_unverified/);
    }
    await f.controls.drain();
    assert.equal(changed,true);
    assert.equal(starts(),baseline+Number(afterProbe),'the invalidated container must not start');
    const [verifier]=f.q.formalReviews().forEntry(f.entry.id+':candidate-material');
    assert.equal(verifier.stages[0].dispatched,afterProbe);
    const reads=await graphReads()-beforeReads;
    assert.ok(reads>=1+Number(afterProbe)&&reads<=dockerCalls('create')-beforeCreates);
    const attempts=(await readdir(verifier.request.directory as string)).filter(name=>name.startsWith('before-docker-'));
    assert.equal(reads,attempts.length);
    for(const attempt of attempts){
      const files=await readdir(join(verifier.request.directory,attempt));
      assert.equal(files.filter(name=>name.startsWith('http-')).length,1,'one source response in an admitted refresh');
    }
  });
  }

  for(const rebind of [false,true])test('terminal verifier report survives interrupted import; rebind='+rebind,async t=>{
    const host=JSON.parse(await readFile(process.env.TONGXU_TEST_DOCKER_CONFIG!,'utf8'));
    const docker=await dockerProtocolFixture(t,host.endpoint,true);
    const {f,fix,remote}=await publishedFixture(t,false,f=>fixtureVerifier(t,f,docker));
    const records=f.q.formalReviews(),entry=f.entry.id+':candidate-material',finish=FormalReviews.prototype.finish;
    let result:Parameters<typeof finish>[1]|undefined;
    const interrupt=t.mock.method(FormalReviews.prototype,'finish',function(this:FormalReviews,...args:Parameters<typeof finish>){
      const saved=finish.apply(this,args);
      if(args[1].status==='candidate_material_recorded'){result=args[1];throw new Error('fixture before terminal packet import');}
      return saved;
    });
    try{await assert.rejects(f.controls.advance(),/fixture before terminal packet import/);}
    finally{interrupt.mock.restore();}
    const [verifier]=records.forEntry(entry);
    assert.ok(result);
    assert.equal(verifier.holdsTarget,true,'a failed import must keep the original claim');
    assert.equal(verifier.terminal,null);
    const before=(await docker.read()).calls.filter((args:string[])=>args[0]==='start').length;
    if(rebind){
      // Recreate a durable split finish from the previous runtime.
      records.finish(verifier.operation,result);
      await remote.change({body:fix.proposedPRBody+'\\n\\nNew material after the old durable finish.'});
      const dir=join(f.store,'source-poll-1-'+randomUUID()),poll=f.q.events().beginPoll(1,dir,true);
      assert.ok(poll.started);
      f.live.observation=await readEventSource(remote.profile,1,dir,poll.knownPublished);
      f.q.events().observe(1,poll.sequence,f.live.observation);
      f.q.events().reconcilePackets([verifier.item]);
      assert.notEqual(records.currentSource(verifier.item).packet,verifier.packet);
    }
    await f.controls.drain();
    const cold=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live);
    t.after(()=>cold.drain());
    await cold.advance();
    const item=f.q.status().items.find((row:any)=>row.id===verifier.item);
    assert.notEqual(item.currentPacket,verifier.packet);
    const db=new DatabaseSync(join(f.store,'queue.sqlite'),{readOnly:true});
    try{
      const packet=db.prepare('SELECT report_hash FROM packets WHERE id=?').get(item.currentPacket) as {report_hash:string};
      const blob=db.prepare('SELECT bytes FROM blobs WHERE hash=?').get(packet.report_hash) as {bytes:Uint8Array};
      const report=JSON.parse(Buffer.from(blob.bytes).toString());
      assert.equal(packet.report_hash,result.reportSha256);
      assert.equal(hash(Buffer.from(blob.bytes)),result.reportSha256);
      assert.ok(report.finishedAt);
      assert.ok(['complete','partial'].includes(report.status));
    }finally{db.close();}
    assert.equal(records.forEntry(entry).length,1);
    assert.equal((await docker.read()).calls.filter((args:string[])=>args[0]==='start').length,before);
    const child=(await cold.state())[0]!.requests.find(row=>row.round===2&&!row.candidateMaterialOnly);
    assert.ok(child);
    assert.equal((await ended({...f,controls:cold},child.operation)).phase,'pass');
  });

  for(const mode of ['changed','reverted','superseded-head','superseded-target','superseded-closed'] as const)test(mode.startsWith('superseded')?'pending verifier closeout survives candidate advance; '+mode:
    'description-only edit closes stale verifier and admits same-head verification; reverted='+(mode==='reverted'),async t=>{
    const reverted=mode!=='changed';
    const host=JSON.parse(await readFile(process.env.TONGXU_TEST_DOCKER_CONFIG!,'utf8'));
    const docker=await dockerProtocolFixture(t,host.endpoint,true);
    let beforeRegister:(()=>Promise<void>)|undefined;
    const {f,first,fix,remote}=await publishedFixture(t,false,async f=>{
      if(f.ledger){
        const db=new DatabaseSync(join(f.ledger.root,'original-fixture.sqlite'));
        try{db.prepare('UPDATE capacity SET n=6').run();}finally{db.close();}
        f.entry.budgets.push({...f.entry.budgets[0]!,phase:'candidate'});
      }
      await fixtureVerifier(t,f,docker,async()=>{await beforeRegister?.();return f.live;});
    },reverted);
    const records=f.q.formalReviews(),entry=f.entry.id+':candidate-material';
    const root=join(records.state(first.operation).request.directory,'next-candidate');
    const changedBody=fix.proposedPRBody+'\n\nFixture maintainer clarifies the PR description.';
    const originalMaterial=eventMaterialHash(f.live.observation!.result.semantic);
    if(reverted)beforeRegister=async()=>{
      if(!existsSync(join(root,'verification','verification.json')))return;
      beforeRegister=undefined;
      await remote.change({body:changedBody});
    };
    const starts=async()=>(await docker.read()).calls.filter((args:string[])=>args[0]==='start').length;
    const before=await starts(),checkStage=FormalReviews.prototype.checkStage;
    const reject=t.mock.method(FormalReviews.prototype,'checkStage',function(this:FormalReviews,...args:Parameters<typeof checkStage>){
      const stage=checkStage.apply(this,args);
      if(args[1]==='round-2/test-1')throw new Error('fixture_source_unavailable_before_start');
      return stage;
    });
    await assert.rejects(f.controls.advance(),/formal_next_verifier_unstarted_original_requires_inspection/);
    reject.mock.restore();
    const [verifier]=records.forEntry(entry);
    const [blocked]=records.progressHistory(first.operation,'candidate_preparation_blocked');
    assert.equal(blocked.verifierOperation,verifier.operation);
    assert.equal(blocked.refreshFailure,'fixture_source_unavailable_before_start');
    assert.equal(verifier.holdsTarget,true);
    assert.equal(verifier.stages[0].dispatched,false);
    const path=join(verifier.stages[0].stage.directory,'docker-runtime','probe','execution.json'),proof=await readFile(path);
    assert.equal(JSON.parse(proof.toString()).phase,'not_started');
    assert.equal(JSON.parse(proof.toString()).cleanup,'removed');
    assert.equal(await starts(),before);
    const beforeEdit=eventMaterialHash(f.q.events().source(1).currentResult.semantic);
    if(reverted)assert.notEqual(beforeEdit,originalMaterial);
    else{
      assert.equal(beforeEdit,originalMaterial);
      await assert.rejects(f.controls.closeUnstarted(f.entry.id,verifier.operation),/formal_closeout_stale_candidate_unverified/);
      assert.equal(records.state(verifier.operation).holdsTarget,true);
    }
    await remote.change({body:reverted?fix.proposedPRBody:changedBody});
    const events=f.q.events(),directory=join(f.store,'source-poll-1-'+randomUUID()),poll=events.beginPoll(1,directory,true);
    assert.ok(poll.started);
    const observed=await readEventSource(remote.profile,1,directory,poll.knownPublished);
    f.live.observation=observed;
    events.observe(1,poll.sequence,observed);
    assert.deepEqual(events.reconcilePackets([verifier.item]).items[0]!.waiting,['original_execution_active_or_unknown']);
    await f.controls.drain();
    const open=async()=>{
      const control=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live);
      t.after(()=>control.drain());
      return control;
    };
    let cold=await open();
    assert.equal((await cold.report(f.entry.id,verifier.operation)).holdsTarget,true);
    await assert.rejects(cold.advance(),/formal_candidate_no_longer_current/);
    if(reverted){
      const finish=t.mock.method(QueueStore.prototype,'finishFormalCandidateCloseout',()=>{
        throw new Error('fixture interrupted after original resource settlement');
      });
      await assert.rejects(cold.closeUnstarted(f.entry.id,verifier.operation),/fixture interrupted after original resource settlement/);
      finish.mock.restore();
      const pending=records.state(verifier.operation);
      assert.equal(pending.candidateCancelling,true);
      assert.equal(pending.holdsTarget,true);
      assert.equal(records.currentSource(verifier.item).packet,verifier.packet);
      assert.equal(f.ledger!.state().settlements.length,3);
      await cold.drain();
      cold=await open();
      const db=new DatabaseSync(join(f.store,'queue.sqlite'));
      try{
        const event=db.prepare("SELECT data FROM events WHERE object=? AND kind='formal_review_candidate_cancelled'").get(verifier.operation) as {data:string};
        const sha=JSON.parse(event.data).value.stale.captureSha256;
        const capture=db.prepare('SELECT bytes FROM blobs WHERE hash=?').get(sha) as {bytes:Uint8Array};
        db.prepare('DELETE FROM blobs WHERE hash=?').run(sha);
        try{await assert.rejects(cold.closeUnstarted(f.entry.id,verifier.operation),/formal_original_missing_or_changed|formal_closeout_stale_candidate_unverified/);}
        finally{db.prepare('INSERT INTO blobs VALUES(?,?)').run(sha,capture.bytes);}
      }finally{db.close();}
      const later=events.beginPoll(1,join(f.store,'source-poll-1-'+randomUUID()),true);
      assert.ok(later.started);
      events.problem(1,later.sequence,'fixture newer poll incomplete');
      assert.throws(()=>f.q.finishFormalCandidateCloseout(verifier.operation),/formal_closeout_source_binding_pending/);
      assert.equal(records.state(verifier.operation).terminal,null);
      assert.equal(records.state(verifier.operation).holdsTarget,true);
      assert.equal(records.currentSource(verifier.item).packet,verifier.packet);
      assert.equal(f.ledger!.state().settlements.length,3);
    }
    if(mode.startsWith('superseded')){
      const cachedDir=join(f.store,'source-poll-1-'+randomUUID()),cached=events.beginPoll(1,cachedDir,true);
      assert.ok(cached.started);
      events.observe(1,cached.sequence,await readEventSource(remote.profile,1,cachedDir,cached.knownPublished));
      assert.equal(events.source(1).complete,true);
      assert.equal(events.source(1).candidate.H,fix.H1);
      if(mode==='superseded-closed'){
        await remote.change({prState:'closed'});
        await assert.rejects(cold.closeUnstarted(f.entry.id,verifier.operation),/formal_closeout_source_binding_pending/);
        assert.equal(events.source(1).lastCapturedResult.complete,true);
        assert.equal(records.state(verifier.operation).terminal,null);
        assert.equal(records.state(verifier.operation).holdsTarget,true);
      }
      const moved=mode==='superseded-target'?{B:first.candidate.H,target:'fixture-retargeted'}:{H:first.candidate.H};
      await remote.change({...moved,mode:'forbidden-comments'});
      await assert.rejects(cold.closeUnstarted(f.entry.id,verifier.operation),/formal_closeout_source_binding_pending/);
      assert.equal(records.state(verifier.operation).holdsTarget,true);
      assert.equal(events.source(1).lastCapturedResult.complete,false);
      assert.ok(events.source(1).lastCapturedResult.gaps.includes('comments_coverage_incomplete'));
      await remote.change({mode:'normal'});
      const closed=await cold.closeUnstarted(f.entry.id,verifier.operation);
      assert.equal(closed.phase,'closed_unstarted');
      assert.equal(closed.holdsTarget,false);
      assert.equal(closed.candidateMaterialChanged,false);
      const {result}=await cold.report(f.entry.id,verifier.operation);
      assert.ok(result.stale.captureSha256);
      assert.ok(result.superseded.captureSha256);
      assert.equal(result.superseded.candidate.H,moved.H??fix.H1);
      assert.equal(result.superseded.candidate.B,moved.B??first.candidate.B);
      assert.equal(result.superseded.candidate.targetRef,moved.target??first.candidate.target);
      assert.equal(result.superseded.candidate.state,mode==='superseded-closed'?'closed':'open');
      assert.equal((await cold.closeUnstarted(f.entry.id,verifier.operation)).phase,'closed_unstarted');
      assert.equal(f.ledger!.state().settlements.length,3);
      assert.equal(await starts(),before);
      return;
    }
    const closed=await cold.closeUnstarted(f.entry.id,verifier.operation);
    assert.equal(closed.phase,'closed_unstarted');
    assert.equal(closed.holdsTarget,false);
    assert.equal(closed.candidateMaterialChanged,true);
    const history=(await cold.report(f.entry.id,verifier.operation)).result;
    const fresh=records.currentSource(verifier.item);
    assert.equal(fresh.current,true);
    assert.notEqual(fresh.packet,verifier.packet);
    assert.equal(history.stale.materialPacket,verifier.packet);
    assert.equal(history.stale.originalMaterialSha256,beforeEdit);
    assert.equal(history.stale.currentMaterialSha256,eventMaterialHash(observed.result.semantic));
    assert.ok(history.stale.captureSha256);
    if(reverted){
      assert.equal(history.stale.currentMaterialSha256,originalMaterial);
      assert.ok(history.resources[0].outcomeSha256);
      assert.equal(f.ledger!.state().settlements.length,3);
    }
    const calls=(await f.calls()).length;
    await cold.advance(false);
    assert.equal(records.forEntry(entry).length,1);
    assert.equal(await starts(),before);
    assert.equal((await f.calls()).length,calls);
    if(reverted){
      const finish=FormalReviews.prototype.finish;
      let legacyTerminal:Parameters<typeof finish>[1]|undefined;
      const interruption=t.mock.method(FormalReviews.prototype,'finish',function(this:FormalReviews,...args:Parameters<typeof finish>){
        const saved=finish.apply(this,args);
        if(args[1].status==='candidate_material_recorded'){legacyTerminal=args[1];throw new Error('fixture replacement before terminal import');}
        return saved;
      });
      try{await assert.rejects(cold.advance(),/fixture replacement before terminal import/);}
      finally{interruption.mock.restore();}
      const replacement=records.forEntry(entry)[1];
      assert.ok(legacyTerminal);
      assert.equal(replacement.holdsTarget,true);
      assert.equal(replacement.terminal,null);
      records.finish(replacement.operation,legacyTerminal);
      await remote.change({body:changedBody+'\nA second clarification after the old finish.'});
      const dir=join(f.store,'source-poll-1-'+randomUUID()),poll=events.beginPoll(1,dir,true);
      assert.ok(poll.started);
      f.live.observation=await readEventSource(remote.profile,1,dir,poll.knownPublished);
      events.observe(1,poll.sequence,f.live.observation);
      events.reconcilePackets([verifier.item]);
      assert.notEqual(records.currentSource(verifier.item).packet,replacement.packet);
      await cold.drain();
      cold=await open();
    }
    await cold.advance();
    const [old,replacement]=records.forEntry(entry);
    assert.equal(old.operation,verifier.operation);
    assert.equal(old.terminal.result.status,'closed_unstarted');
    assert.equal(old.stages[0].dispatched,false);
    assert.deepEqual(replacement.request.candidateReplacement,{operation:verifier.operation,packet:fresh.packet});
    assert.equal(replacement.packet,fresh.packet);
    assert.equal(replacement.request.candidate.H,fix.H1);
    assert.equal(replacement.terminal.result.status,'candidate_material_recorded');
    const child=(await cold.state())[0]!.requests.find(row=>row.round===2&&!row.candidateMaterialOnly);
    assert.ok(child);
    assert.equal((await ended({...f,controls:cold},child.operation)).phase,'pass');
    assert.equal((await cold.closeUnstarted(f.entry.id,verifier.operation)).phase,'closed_unstarted');
    await cold.advance();
    assert.equal(records.forEntry(entry).length,2);
    assert.equal(await starts(),before+3);
    assert.equal((await f.calls()).length,calls+1);
    assert.deepEqual(await readFile(path),proof);
  });

  for(const boundary of ['registration','start','retry-link','attempt-missing','stage-registration','stale-closeout','stale-closeout-ledger','criteria-closeout'] as const)test('published formal combination fences candidate '+boundary,async t=>{
    const host=JSON.parse(await readFile(process.env.TONGXU_TEST_DOCKER_CONFIG!,'utf8'));
    const docker=await dockerProtocolFixture(t,host.endpoint,true);
    let observed='',criteriaState='unchanged';
    let binding:FormalCombinationBinding,staleCriteria:FormalCriteriaStaleness|undefined;
    const checkCombination=async(actual:FormalCombinationBinding)=>{
      assert.deepEqual(actual,binding);
      const check=()=>{
        if(criteriaState==='unknown')throw new Error('formal_original_project_work_changed');
        if(criteriaState==='changed')throw new FormalWorkCriteriaChanged(staleCriteria!);
        if(observed!==actual.source.B)throw new Error('project_work_integration_preview_changed');
      };
      check();return check;
    };
    const withLedger=boundary==='stale-closeout-ledger';
    const {f,first}=await publishedFixture(t,false,async f=>{
      const tests=canonical({schemaVersion:2,executor:docker.config,tools:[{id:'fixture-node-tests',argv:[docker.config.node,'--test','test.mjs'],timeoutMs:10000}]});
      await writeFile(f.entry.repair.testPlan,tests);f.entry.repair.testPlanSha256=hash(tests);
      if(f.ledger){
        const db=new DatabaseSync(join(f.ledger.root,'original-fixture.sqlite'));
        try{db.prepare('UPDATE capacity SET n=3').run();}finally{db.close();}
        f.entry.budgets.push({...f.entry.budgets[0]!,phase:'candidate'});
      }
      const catalog=canonical({schemaVersion:1,kind:'tongxu-formal-review-catalog',entries:[f.entry]});
      await writeFile(f.catalog,catalog);
      f.controls=await FormalReviewControls.load(f.catalog,hash(catalog),f.sources,undefined,async()=>f.live,undefined,undefined,undefined,undefined,checkCombination);
      t.after(()=>f.controls.drain());
      const {repository,target,B,H}=f.live.candidate;observed=B;
      const member=await git(f.entry.objects,['rev-parse',H+'^']);
      assert.notEqual(member,B);
      assert.equal(await git(f.entry.objects,['merge-base',member,B]),B);
      const original=f.q.formalReviews().currentSource(f.item);
      assert.deepEqual({repository:original.candidate.repository,target:original.candidate.targetRef,B:original.candidate.B,H:original.candidate.H},
        {repository,target,B,H});
      assert.equal(original.evidenceComplete,true);
      assert.equal(original.tree,await git(f.entry.objects,['rev-parse',H+'^{tree}']));
      const criteria={requestId:'original',testPlanSha256:f.entry.repair.testPlanSha256,
        requirements:{goal:'Original',acceptance:['Original'],requirementSha256:hash(f.live.issue.body)}};
      binding={workId:randomUUID(),version:1,issueBodySha256:hash(f.live.issue.body),H,
        source:{repository,target,B,H0:B,H:member},...(boundary==='criteria-closeout'?{criteria}:{})};
      staleCriteria={reason:'formal_project_work_criteria_changed',originalCombination:binding,originalCriteria:criteria,
        currentCriteria:{...criteria,requestId:'no-change supplement',requirements:{...criteria.requirements,requirementSha256:hash('changed')}}};
      return binding;
    },withLedger);
    const B=first.candidate.B,nextBase=await git(f.entry.objects,['rev-parse',first.candidate.H+'^']);assert.notEqual(nextBase,B);
    const starts=async()=>(await docker.read()).calls.filter((args:string[])=>args[0]==='start').length;
    const before=await starts(),checkStage=FormalReviews.prototype.checkStage;
    const records=f.q.formalReviews(),entry=f.entry.id+':candidate-material';
    if(boundary==='registration'){
      const observe=EventRecords.prototype.observe;
      t.mock.method(EventRecords.prototype,'observe',function(this:EventRecords,...args:Parameters<EventRecords['observe']>){
        const result=observe.apply(this,args);observed=nextBase;return result;
      });
      await assert.rejects(f.controls.advance(),/formal_next_verifier_not_started/);
      assert.equal(observed,nextBase);assert.equal(await starts(),before);
      assert.deepEqual(records.forEntry(entry),[]);
      return;
    }
    if(boundary==='stage-registration'){
      const reserve=AuthorityRecords.prototype.reserveAction;
      const failure=t.mock.method(AuthorityRecords.prototype,'reserveAction',function(this:AuthorityRecords,...args:Parameters<typeof reserve>){
        if(args[0].startsWith('fc-'))throw new Error('fixture authority reservation failed');
        return reserve.apply(this,args);
      });
      await assert.rejects(f.controls.advance(),/formal_next_verifier_unstarted_original_requires_inspection/);
      failure.mock.restore();
    }else{
      let injected=false;
      const check=t.mock.method(FormalReviews.prototype,'checkStage',function(this:FormalReviews,id:string,key:string,observations:Parameters<FormalReviews['checkStage']>[2]){
        const result=checkStage.call(this,id,key,observations);
        if(!injected&&key==='round-2/test-1'){injected=true;queueMicrotask(()=>{if(boundary==='criteria-closeout')criteriaState='changed';else observed=nextBase;});}
        return result;
      });
      await assert.rejects(f.controls.advance(),boundary==='criteria-closeout'?/formal_project_work_criteria_changed/:/project_work_integration_preview_changed/);
      assert.equal(injected,true);check.mock.restore();
    }
    assert.equal(await starts(),before);
    const old=records.forEntry(entry)[0]!;
    assert.equal(old.stages.length,boundary==='stage-registration'?0:1);
    assert.equal(old.stages[0]?.dispatched??false,false);assert.equal(old.holdsTarget,true);
    const directory=old.stages[0]?.stage.directory??join(old.request.directory,'verification');
    const path=join(directory,'docker-runtime','probe','execution.json'),proof=await readFile(path);
    const capture=JSON.parse(proof.toString());
    assert.equal(capture.phase,'not_started');assert.equal(capture.cleanup,'removed');assert.equal(capture.clientPid,undefined);
    const projected=(await f.controls.state())[0]!.requests.find(row=>row.operation===old.operation)!;
    assert.equal(projected.candidateMaterialOnly,true);assert.equal(projected.canCloseUnstarted,true);
    const closeStale=boundary.startsWith('stale-closeout')||boundary==='criteria-closeout';
    if(boundary==='stale-closeout')await f.controls.stop(f.entry.id,first.operation);
    if(!closeStale)observed=B;
    await f.controls.drain();
    const cold=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
      undefined,undefined,undefined,undefined,checkCombination);
    try{
      if(closeStale){
        const alternate={...f.live.candidate,H:first.candidate.H,B:nextBase,pr:2};
        const item=(await f.packet(alternate)).item,other={...f.entry,id:'alternate-pr',source:'alternate-pr-source'};
        const catalog=join(f.root,'candidate-closeout-catalog.json'),body=canonical({schemaVersion:1,kind:'tongxu-formal-review-catalog',entries:[other]});
        await writeFile(catalog,body);
        const replacement=await FormalReviewControls.load(catalog,hash(body),[{...f.sources[0]!,id:other.source,item}],
          undefined,async()=>({...f.live,candidate:alternate}));
        t.after(()=>replacement.drain());
        await assert.rejects(replacement.prepare(other.id,'after-stale-verifier'),/target_occupied_or_unknown/);
        assert.equal((await cold.report(f.entry.id,old.operation)).candidateMaterialOnly,true);
        if(boundary==='criteria-closeout'){
          criteriaState='unknown';
          await assert.rejects(cold.closeUnstarted(f.entry.id,old.operation),/formal_original_project_work_changed/);
          assert.equal(records.state(old.operation).holdsTarget,true);
          criteriaState='changed';
          cold['active'].set(old.operation,Promise.resolve());
          await assert.rejects(cold.closeUnstarted(f.entry.id,old.operation),/formal_closeout_original_effect_unverified/);
          cold['active'].delete(old.operation);
        }
        await writeFile(path,canonical({...capture,phase:'running_or_unknown'}));
        await assert.rejects(cold.closeUnstarted(f.entry.id,old.operation),/formal_original_next_verifier_unknown/);
        assert.equal(records.state(old.operation).holdsTarget,true);
        await writeFile(path,proof);
        const closed=await cold.closeUnstarted(f.entry.id,old.operation);
        assert.equal(closed.phase,'closed_unstarted');assert.equal(closed.holdsTarget,false);
        const report=await cold.report(f.entry.id,old.operation);
        assert.equal(report.result.proof.originals.includes(hash(proof)),true);
        if(boundary==='criteria-closeout')assert.deepEqual(report.result.stale,staleCriteria);
        else assert.equal(report.result.stale.reason,'project_work_integration_preview_changed');
        if(withLedger){
          const [resource]=report.result.resources;
          assert.equal(resource.state,'consumed');assert.ok(resource.outcomeSha256);
          assert.equal(f.ledger!.state().settlements.length,3);
        }
        const next=await replacement.prepare(other.id,'after-stale-verifier');
        assert.equal(next.holdsTarget,true);
        assert.equal((await cold.closeUnstarted(f.entry.id,old.operation)).phase,'closed_unstarted');
        assert.equal(records.state(next.operation).holdsTarget,true);
        assert.equal(records.state(first.operation).terminal?.result.status,'awaiting_publication');
        await cold.advance();
        assert.deepEqual(records.state(old.operation).request,old.request);
        assert.deepEqual(await readFile(path),proof);
        assert.equal(await starts(),before);
        return;
      }
      await cold.advance(false);
      assert.equal(f.q.formalReviews().state(first.operation).detail.reason,'formal_next_verifier_unstarted_original_requires_inspection');
      assert.equal(await starts(),before);
      const displaced=directory+'-displaced';await rename(directory,displaced);
      try{await assert.rejects(cold.advance(),/formal_original_next_verifier_unknown/);}
      finally{await rename(displaced,directory);}
      assert.equal(await starts(),before);assert.equal(records.state(old.operation).holdsTarget,true);
      await writeFile(path,canonical({...capture,phase:'running_or_unknown'}));
      await assert.rejects(cold.advance(),/formal_original_next_verifier_unknown/);
      assert.equal(await starts(),before);assert.equal(records.state(old.operation).holdsTarget,true);
      await writeFile(path,proof);
      let resumed=cold;
      if(boundary==='retry-link'||boundary==='attempt-missing'){
        const checkpoint=boundary==='retry-link'?'candidate_validation_not_started':'candidate_validation_attempt';
        const progress=FormalReviews.prototype.progress;
        const interrupt=t.mock.method(FormalReviews.prototype,'progress',function(this:FormalReviews,...args:Parameters<typeof progress>){
          const saved=progress.apply(this,args);
          if(args[1]===checkpoint)throw new Error('fixture interrupted after saving verifier checkpoint');
          return saved;
        });
        await assert.rejects(cold.advance(),/fixture interrupted after saving verifier checkpoint/);
        interrupt.mock.restore();
        const [link]=records.progressHistory(old.operation,'candidate_validation_not_started');
        assert.equal(existsSync(link.nextDirectory),false);
        await cold.drain();
        resumed=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
          undefined,undefined,undefined,undefined,checkCombination);
        t.after(()=>resumed.drain());
        if(boundary==='attempt-missing'){
          await assert.rejects(resumed.advance(),/formal_original_next_verifier_unknown/);
          assert.equal(records.state(old.operation).holdsTarget,true);
          assert.deepEqual(await readFile(path),proof);
          assert.equal(await starts(),before);
          return;
        }
        await resumed.advance(false);
        assert.equal(f.q.formalReviews().state(first.operation).detail.reason,'formal_next_verifier_unstarted_original_requires_inspection');
      }
      await resumed.advance();
      const child=(await resumed.state())[0]!.requests.find(row=>row.round===2);assert.ok(child);
      assert.equal((await ended({...f,controls:resumed},child.operation)).phase,'pass');
      const [validation]=records.forEntry(entry);assert.equal(records.forEntry(entry).length,1);
      assert.equal(validation!.operation,old.operation);assert.equal(validation!.terminal?.result.status,'candidate_material_recorded');
      if(old.stages.length)assert.deepEqual(validation!.stages[0]!.stage,old.stages[0]!.stage);
      else assert.equal(validation!.stages[0]!.stage.key,'round-2/test-1');
      await resumed.advance();
      assert.deepEqual(await readFile(path),proof);
      assert.equal(records.progressHistory(old.operation,'candidate_validation_not_started').length,1);
      assert.equal(await starts(),before+3);
    }finally{await cold.drain();}
  });

  test('formal idle ticks preserve a new work automatic publication opportunity and one successor',async t=>{
    let clock:ReturnType<typeof foregroundClock>|undefined;
    t.after(()=>clock?.restore());
    const {f,first,fix}=await publishedFixture(t,false,async f=>{
      clock=foregroundClock(t,f.controls);
      const read=f.controls['read'].bind(f.controls);
      let sourceReads=0;
      f.controls['read']=async(...args)=>{sourceReads++;return read(...args);};
      f.controls.start();
      for(let tick=0;tick<360;tick++)await clock.tick();
      assert.equal(sourceReads,0,'idle discovery cannot perform remote source reads');
      assert.equal(clock.pending(),1,'idle time cannot exhaust later automatic work');
    });
    try{
      const before=(await f.calls()).length;
      await clock!.tick();
      const child=(await f.controls.state())[0]!.requests.find((r:any)=>r.previousOperation===first.operation);
      assert.ok(child);assert.equal((await ended(f,child.operation)).phase,'pass');
      assert.equal(child.candidate.H,fix.H1);
      await clock!.tick();await f.controls.advance();await f.controls.begin(f.entry.id,child.operation);
      assert.equal((await f.calls()).length,before+1,'repeat checks and start cannot duplicate the successor review');
      await f.controls.drain();
      const cold=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live);
      try{await cold.advance();await cold.begin(f.entry.id,child.operation);assert.equal((await f.calls()).length,before+1);}
      finally{await cold.drain();}
    }finally{await f.controls.drain();clock!.restore();}
  });

  test('formal work automatic limit is visible and manual publication check remains usable',async t=>{
    const host=JSON.parse(await readFile(process.env.TONGXU_TEST_DOCKER_CONFIG!,'utf8'));
    const docker=await dockerProtocolFixture(t,host.endpoint,true);
    const {f,first,fix}=await publishedFixture(t,false,f=>fixtureVerifier(t,f,docker)),clock=foregroundClock(t,f.controls);
    const read=f.controls['read'].bind(f.controls);
    let sourceReads=0;
    f.controls['read']=async(...args)=>{sourceReads++;return read(...args);};
    f.live.candidate.H=first.candidate.H;
    try{
      f.controls.start();
      for(let tick=0;tick<360;tick++)await clock.tick();
      const exhausted=await f.controls.report(f.entry.id,first.operation);
      assert.deepEqual((exhausted as any).automaticContinuation,{used:360,limit:360,exhausted:true});
      assert.equal(sourceReads,360);
      await clock.tick();f.controls.start();assert.equal(sourceReads,360);assert.equal(clock.pending(),1);
      f.live.candidate.H=fix.H1;
      await f.controls.advance();
      const child=(await f.controls.state())[0]!.requests.find((r:any)=>r.previousOperation===first.operation);
      assert.ok(child);assert.equal((await ended(f,child.operation)).phase,'pass');
      assert.deepEqual((child as any).automaticContinuation,{used:0,limit:360,exhausted:false});
      assert.equal((await f.controls.report(f.entry.id,first.operation) as any).automaticContinuation.used,360);
    }finally{await f.controls.drain();clock.restore();}
  });

  test('formal stopped original stays stopped after timer start and publication',async t=>{
    const {f,first}=await publishedFixture(t),clock=foregroundClock(t,f.controls),before=(await f.calls()).length;
    try{
      await f.controls.stop(f.entry.id,first.operation);
      f.controls.start();await clock.tick();f.controls.start();await clock.tick();
      assert.equal((await f.controls.state())[0]!.requests.length,1);
      assert.equal((await f.calls()).length,before);
      await f.controls.drain();f.controls.start();assert.equal(clock.pending(),0);
    }finally{await f.controls.drain();clock.restore();}
  });

  for(const incompleteItem of [false,true]){
    test('formal published candidate verifies after a recent 60000ms source read; incomplete item='+incompleteItem,async t=>{
      const {f,first,fix}=await publishedFixture(t,incompleteItem);
      await f.controls.advance();
      const verification=f.q.formalReviews().forEntry(f.entry.id+':candidate-material');
      assert.equal(verification.length,1,'a matching incomplete item cannot replace the original verifier');
      assert.equal(verification[0]!.terminal?.result.status,'candidate_material_recorded');
      assert.equal(verification[0]!.stages[0].stage.role,'test');
      assert.equal(verification[0]!.stages[0].dispatched,true);
      const child=(await f.controls.state())[0]!.requests.find((row:any)=>row.round===2);
      assert.ok(child);
      const result=await ended(f,child.operation);
      assert.equal(result.phase,'pass',JSON.stringify(result.detail));
      assert.equal(result.candidate.H,fix.H1);
      assert.equal(result.candidate.B,first.candidate.B);
      const count=(await f.calls()).length;
      await f.controls.advance();
      assert.equal((await f.calls()).length,count);
      assert.equal(f.q.formalReviews().forEntry(f.entry.id+':candidate-material').length,1);
    });
  }

  for(const corrupt of [false,true]){
    test('formal original known-unstarted preparation is retained on explicit recovery; corrupt='+corrupt,async t=>{
      const {f,first,fix}=await publishedFixture(t);
      const previous=f.q.formalReviews().state(first.operation);
      const verification=join(previous.request.directory,'next-candidate','verification');
      let rejectInitialPreparation=true;
      const controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>{
        if(rejectInitialPreparation&&existsSync(join(verification,'verification.json')))throw new Error('formal_next_source_refresh_not_due');
        return f.live;
      });
      t.after(()=>controls.drain());
      await assert.rejects(controls.advance(),/formal_next_verifier_not_started/);
      const probe=join(verification,'docker-runtime','probe','execution.json');
      const original=await readFile(probe);
      const capture=JSON.parse(original.toString());
      assert.equal(capture.phase,'not_started');
      assert.equal(capture.cleanup,'removed');
      assert.equal(capture.clientPid,undefined);
      rejectInitialPreparation=false;
      const before=(await f.calls()).length;
      await controls.advance(false);
      assert.equal(f.q.formalReviews().state(first.operation).detail.reason,'formal_next_verifier_preparation_requires_original_inspection');
      assert.equal((await f.calls()).length,before,'a background tick cannot authorize another preparation');
      if(corrupt){
        await writeFile(probe,JSON.stringify({...capture,phase:'started',cleanup:'unknown'}));
        const retained=await readFile(probe);
        await assert.rejects(controls.advance(),/formal_original_next_verifier_unknown|formal_next_verifier_preparation_requires_original_inspection/);
        assert.deepEqual(await readFile(probe),retained);
        assert.equal((await f.calls()).length,before);
        return;
      }
      await controls.advance();
      assert.deepEqual(await readFile(probe),original);
      const child=(await controls.state())[0]!.requests.find((row:any)=>row.round===2);
      assert.ok(child);
      const result=await ended({...f,controls},child.operation);
      assert.equal(result.phase,'pass',JSON.stringify(result.detail));
      assert.equal(result.candidate.H,fix.H1);
      const verified=f.q.formalReviews().forEntry(f.entry.id+':candidate-material');
      assert.equal(verified.length,1);
      assert.notEqual(verified[0]!.stages[0].stage.directory,verification);
      assert.equal((await f.calls()).length,before+1);
    });
  }

  test('a manual fresh review of the known published fix verifies partial material and retains its predecessor',async t=>{
    const {f,first,fix}=await publishedFixture(t,true);
    const next=await f.controls.prepare(f.entry.id,'explicit-fresh-review');
    assert.equal(next.previousOperation,first.operation);
    assert.equal(next.candidate.H,fix.H1);
    assert.equal(f.q.formalReviews().forEntry(f.entry.id+':candidate-material').length,1);
    const original=f.q.formalReviews().state(next.operation);
    assert.equal(original.request.project.objects,fix.workspace);
    assert.equal((await f.controls.prepare(f.entry.id,'explicit-fresh-review')).operation,next.operation);
    await f.controls.begin(f.entry.id,next.operation);
    assert.equal((await ended(f,next.operation)).phase,'pass');
    const calls=(await f.calls()).length;
    await f.controls.advance();
    assert.equal((await f.calls()).length,calls);
  });

  for(const publication of ['valid','missing-observation','missing-record']){
    test('manual fresh review with independently complete material still checks original publication; '+publication,async t=>{
      const {f,first,fix,remote}=await publishedFixture(t);
      await git(f.entry.objects,['fetch','--no-tags',fix.workspace,fix.H1]);
      const imported=await f.packet({H:fix.H1,B:first.candidate.B,
        sourceAt:new Date().toISOString(),executionAt:new Date().toISOString()});
      const pollDirectory=join(f.store,'source-poll-1-'+randomUUID());
      const poll=f.q.events().beginPoll(1,pollDirectory,true);
      assert.equal(poll.started,true);
      if(!poll.started)throw new Error('fixture_explicit_poll_required');
      f.q.events().observe(1,poll.sequence,await readEventSource(remote.profile,1,pollDirectory,poll.knownPublished));
      f.q.events().reconcilePackets();
      assert.equal(f.q.status().items.find((item:any)=>item.id===imported.item).summary.evidenceComplete,true);
      const current=f.q.formalReviews().currentSource(imported.item);
      assert.equal(current.current,true,JSON.stringify(current.prerequisites));
      assert.deepEqual(current.prerequisites,[]);
      const calls=(await f.calls()).length;
      assert.equal(f.q.reviewRecords().status().events.filter((event:any)=>event.kind==='repair_batch_published').length,0);
      if(publication==='missing-observation')delete f.live.observation;
      if(publication==='missing-record'){
        await remote.change({body:'Explicit fixture PR body without its required original fix record.'});
        f.live.observation=await readEventSource(remote.profile,1,join(remote.root,'changed-publication'));
      }
      if(publication!=='valid'){
        await assert.rejects(f.controls.prepare(f.entry.id,'complete-manual-review'),
          /formal_actual_remote_publication_observation_required|formal_remote_fix_and_record_not_verified/);
        assert.equal((await f.calls()).length,calls);
        assert.equal(f.q.formalReviews().forEntry(f.entry.id).length,1);
        assert.equal(f.q.reviewRecords().status().events.filter((event:any)=>event.kind==='repair_batch_published').length,0);
      }else{
        const next=await f.controls.prepare(f.entry.id,'complete-manual-review');
        assert.equal(next.previousOperation,first.operation);
        assert.equal(f.q.reviewRecords().status().events.filter((event:any)=>event.kind==='repair_batch_published').length,1);
        await f.controls.begin(f.entry.id,next.operation);
        assert.equal((await ended(f,next.operation)).phase,'pass');
        await f.controls.advance();
        assert.equal(f.q.reviewRecords().status().events.filter((event:any)=>event.kind==='repair_batch_published').length,1);
        assert.equal((await f.calls()).length,calls+1);
      }
      assert.equal(f.q.formalReviews().forEntry(f.entry.id+':candidate-material').length,0,
        'complete independently supplied material is reusable without another Docker verification');
    });
  }
}

test('explicit formal W1 retry preserves the failed round and admits only the same unstarted candidate',async t=>{
 const f=await sourceFixture(t),repository=f.profile.repository,pr=1;
 const workspace=join(f.root,'objects');await mkdir(workspace);
 await git(workspace,['init']);
 const commit=async(value:string)=>{
   await writeFile(join(workspace,'change.txt'),value);await git(workspace,['add','change.txt']);
   await git(workspace,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m',value]);
   return git(workspace,['rev-parse','HEAD']);
 };
 const B=await commit('base'),H=await commit('fix'),target='main',candidate={repository,H,B,pr,target};
 const recorded=join(f.root,'previous');await mkdir(recorded,{mode:0o700});
 const plan=join(f.root,'plan.json'),planBytes='already fixed fixture plan';
 await writeFile(plan,planBytes);
 const testPlanSha256=hash(planBytes);
 const issue={number:72,body:'original requirements',url:`https://github.com/${repository}/issues/72`};
 const previous={operation:randomUUID(),item:'parent',terminal:{result:{fix:{H1:H,workspace}}},
   request:{directory:recorded,candidate:{B,target},project:{testPlanSha256},authorization:{test:hash('fixed fixture grant')},material:{issue}}};
 const entry={id:'entry',issue:{number:72},repair:{testPlan:plan,testPlanSha256}};
 const live={candidate,issue,observation:{}};
 let verifiers:any[]=[],attempts=0;
 const records={admitPublication(){},currentSource:()=>({context:{}}),forEntry:()=>verifiers,progressHistory:()=>[],candidateRecovery:(_id:string,_root:string,directory:string)=>({directory,directories:[directory]}),
   progress(){attempts++;throw new Error('fixture_before_w2_preparation');}};
 const q={directory:f.root,events:()=>({configuration:()=>f.profile}),formalReviews:()=>records,
   reviewRecords:()=>({publishedFormalRepair(){}})};
 const url=`https://github.com/${repository}/issues/72`;
 let targetReads=0,gets=0;
 t.mock.method(PublicationHttp.prototype,'request',async (method:string,path:string)=>{
   assert.equal(method,'GET');gets++;
   let value:unknown=[];
   if(path.endsWith('/git/ref/heads/main')){
     if(++targetReads===2)throw new Error('fixture_read_unavailable');
     value={ref:'refs/heads/main',object:{type:'commit',sha:B}};
   }else if(path.endsWith('/pulls/1')){
     value={number:1,id:101,updated_at:'2026-11-29',body:'published fix',comments:0,review_comments:0,commits:1,changed_files:1,
       head:{sha:H},base:{sha:B,ref:target,repo:{id:12,full_name:repository}}};
   }else if(path.endsWith('/issues/72'))value={id:172,number:72,body:'original requirements',html_url:url,updated_at:'2026-11-29',comments:0};
   else if(path.includes('/files?'))value=[{filename:'change.txt',status:'modified'}];
   else if(path.includes('/commits?'))value=[{sha:H,commit:{message:'fix'}}];
   return {status:200,body:Buffer.from(JSON.stringify(value)),headers:{}};
 });
 const run=(explicit:boolean,source=live)=>prepareFormalCandidate(q as any,entry as any,previous,source as any,async()=>({assertCurrent(){}}),explicit);
 await assert.rejects(run(true),/formal_next_collection_incomplete/);
 const root=join(recorded,'next-candidate'),snapshot=join(root,'snapshot'),manifest=join(snapshot,'manifest.json');
 const first=JSON.parse(await readFile(manifest,'utf8')).rounds;
 assert.equal(first.length,1);assert.ok(first[0].finishedAt);assert.ok(first[0].gaps.includes('target_ref_verify_incomplete'));
 const reads=gets;
 await assert.rejects(run(false),/formal_original_next_collection_incomplete_or_changed/);
 await assert.rejects(run(true,{...live,candidate:{...candidate,B:'0'.repeat(40)}}),/formal_exact_published_fix_required/);
 await assert.rejects(run(true,{...live,issue:{...issue,body:'different requirements'}}),/formal_candidate_or_requirements_changed/);
 const lock=join(snapshot,'lock.json');
 await writeFile(lock,JSON.stringify({pid:process.pid,host:(await import('node:os')).hostname()}));
 await assert.rejects(run(true),/writer_active_or_unknown/);
 await rm(lock);
 verifiers=[{request:{previousOperation:previous.operation}}];
 await assert.rejects(run(true),/formal_original_next_collection_incomplete_or_changed/);
 verifiers=[];
 const originalPath=join(snapshot,JSON.parse(await readFile(manifest,'utf8')).artifacts[0].path);
 const original=await readFile(originalPath);
 await writeFile(originalPath,Buffer.concat([original,Buffer.from('changed')]));
 await assert.rejects(run(true),/artifact_integrity_failed/);
 await writeFile(originalPath,original);
 assert.equal(gets,reads);assert.equal(attempts,0);
 await assert.rejects(run(true),/fixture_before_w2_preparation/);
 const complete=JSON.parse(await readFile(manifest,'utf8')).rounds;
 assert.deepEqual(complete[0],first[0]);assert.equal(complete.length,2);
 assert.deepEqual(complete[1].gaps,[]);assert.equal(complete[1].current,true);
 const allGets=gets;
 await assert.rejects(run(true),/fixture_before_w2_preparation/);
 assert.equal(gets,allGets);
});
