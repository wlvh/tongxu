import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {hash} from '../../src/snapshot.js';
import {canonical} from '../../src/comparison.js';
import {git} from '../../src/repair-workspace.js';
import {formalFixture} from '../w5/formal-round-fixture.js';
import {additionalFixture} from '../w7/additional-cli-fixture.js';
import {readCodingWorkflowRevision} from '../../src/coding-workflow-source.js';
import {formalCombinationEvidence} from '../../src/formal-review-material.js';
import {readCombinationReview,readStoppedCompositionReview,runProjectIssueReview,type ReviewMaterial} from '../../src/project-issue-review.js';
import {readCompositionReviewOriginal} from '../../src/composition-review.js';
import type {CompositionReviewRecord,CompositionReviewState} from '../../src/composition-review-contract.js';
import {reviewAttempt,registerReviewController} from '../../src/project-review-recovery.js';
import {observeFormalSubscription} from '../../src/formal-subscription.js';
import {captureWorkBilling} from '../../src/project-work-current.js';
import {fixture} from '../w5/repair-fixture.js';

async function reviewers(t:test.TestContext){
  const f=await formalFixture(t),impact=await additionalFixture(t,'kimi');
  const {H,B,repository,target}=f.live.candidate,objects=f.entry.objects;
  const peer={tool:'kimi' as const,executable:impact.binary,model:'fixture/model-next',effort:'future-depth'};
  const program=(await readFile(f.n.config.codexExecutable,'utf8'))
    .replace('context.candidate??=context.material.candidate;','context=context.taskAndEvidence??context;context.candidate??={H:context.material.head};')
    .replace('reviewedInputSha256:context.material.sha256','reviewedInputSha256:context.reviewedInputSha256');
  await writeFile(impact.binary,(await readFile(impact.binary,'utf8'))
    .replace(/if\(responseKind==='message'\)output=.+?;/,
      "if(responseKind==='message')output={candidateH:envelope.material.head,reviewedInputSha256:envelope.reviewedInputSha256,verdict:'PASS',report:'Fixture impact '+turn,findings:[],coverageGaps:[],ownerQuestions:[]};"));
  const tree=await git(objects,['rev-parse',H+'^{tree}']);
  const subject={kind:'ordered-verification-composition' as const,repository,B,targetRef:target,
    testedHead:H,testedTree:tree,members:[],individualAcceptanceInferred:false as const};
  const work=hash(canonical(subject)),{paged}=await formalCombinationEvidence(objects,B,B,H,true);
  const {identity}=await readCodingWorkflowRevision();
  const material:ReviewMaterial={work,repository,head:H,goal:'Test original report recovery',workflowRevision:identity.revision,
    issue:{...f.live.issue,bodySha256:hash(f.live.issue.body)},
    integration:{previousWorkHead:B,base:B,originalBase:B,tree,target,registeredTests:{fixture:true},...paged},
    orderedComposition:{subject,git:{subjectSha256:work,verificationSha256:hash('fixture'),members:[],prefixes:[],reuse:null},
      adoptedScope:{},sources:[]}};
  const record=(name:string,packet:number):CompositionReviewRecord=>({directory:join(f.root,name),operation:name,
    material,plan:{schemaVersion:1,kind:'tongxu-ordered-composition-review',store:f.store,item:f.item,packet,
      config:f.entry.config,issue:f.entry.issue,subjectSha256:work,peer,workflowRevision:identity.revision,budgets:[]},
    workSha256:hash(name),sourceSha256:hash('source'),executionKind:'fixture',intent:'test',resources:[],
    workflowPackageSha256:identity.packageSha256});
  const run=(r:CompositionReviewRecord,config={...f.n.config,timeoutMs:2_700_000,reviewIdleTimeoutMs:600_000})=>
    runProjectIssueReview(r.directory,r.material,peer,config,async()=>{},()=>{},()=>{},()=>{},objects);
  return {f,program,record,run,objects,peer,identity,material,exe:f.n.config.codexExecutable};
}

for(const turn of [1,2,3])test('composition verifies the Codex refusal on turn '+turn+' and the entire earlier schedule',async t=>{
  const {exe,program,record,run,peer,identity,material,objects}=await reviewers(t);
  const original=record('review',1);
  await writeFile(exe,program.replace('const finish=(report)=>{',`const finish=(report)=>{
    if(turn===${turn}){emit({method:'turn/completed',params:{threadId:thread.id,turn:{id:current,status:'failed',items:[],
      error:{codexErrorInfo:'cyberPolicy',message:'Explicit original refusal'}}}});return;}`));
  await assert.rejects(run(original),/native_model_cyber_policy_refused/);
  const read=()=>readStoppedCompositionReview(original.directory,{material,peer,integrationObjects:objects,executionKind:'fixture'},
    identity.revision,identity.packageSha256);
  const checked=await read();
  assert.equal(checked.unjudged?.seat,'correctness');
  assert.equal(checked.unjudged?.refusal,'Explicit original refusal');
  assert.equal(checked.turns.length,2*(turn-1));
  const path=join(original.directory,'correctness','native-cyber-refusal.json');
  const raw=await readFile(path);
  await writeFile(path,canonical({...JSON.parse(raw.toString()),inputSha256:hash('different')}));
  assert.throws(checked.assertCurrent);
  await assert.rejects(read());
  await writeFile(path,raw);
  checked.assertCurrent();
  assert.deepEqual((await read()).turns,checked.turns);
});

test('a partial or active command cannot settle a primary refusal even with a complete capture',async t=>{
  const {exe,program,record,run,peer,identity,material,objects}=await reviewers(t);
  const original=record('review',1);
  await writeFile(exe,program.replace('const finish=(report)=>{',`const finish=(report)=>{
    emit({method:'item/started',params:{threadId:thread.id,turnId:current,item:{id:'running',type:'commandExecution',command:'git status'}}});
    emit({method:'turn/completed',params:{threadId:thread.id,turn:{id:current,status:'failed',items:[],
      error:{codexErrorInfo:'cyberPolicy',message:'Explicit refusal with an active command'}}}});return;`));
  await assert.rejects(run(original),/native_model_cyber_policy_refused/);
  await assert.rejects(readStoppedCompositionReview(original.directory,{material,peer,integrationObjects:objects,executionKind:'fixture'},
    identity.revision,identity.packageSha256),/original_changed/);
});

test('initial, page and exchange P1s survive a blank PASS under a new packet and cannot enable fresh review',async t=>{
  const {f,exe,program,record,run}=await reviewers(t),first=record('first',1),second=record('second',2);
  const blocked=program.replace(/problem=!refutation[^;]+;/,'problem=true;').replace("id:'F1'","id:'F1-'+turn");
  await writeFile(exe,blocked);
  await run(first);
  const original=await readCompositionReviewOriginal(first,f.q);
  assert.ok(original);
  assert.equal(original.result.approved,false);
  assert.deepEqual(original.turns.map(turn=>turn.phase),['initial','initial','page','page','exchange','exchange']);
  assert.equal(original.result.reviews.length,2);
  const saved:CompositionReviewState={record:first,result:original.result,stopped:false,holdsTarget:false};
  t.mock.method(f.q,'priorCompositionReviews',()=>[saved]);
  await writeFile(exe,program);
  await run(second);
  const latest=await readCompositionReviewOriginal(second,f.q);
  assert.ok(latest);
  assert.ok(latest.archived.approved);
  assert.equal(latest.result.approved,false);
  for(const turn of [1,2,3])assert.ok(latest.result.unresolvedFindings?.some(f=>f.id.endsWith('F1-'+turn)));
  const oldFile=join(first.directory,'correctness','stdin.ndjson'),raw=await readFile(oldFile);
  await writeFile(oldFile,'');
  assert.throws(latest.assertOriginals);
  await assert.rejects(readCompositionReviewOriginal(second,f.q),/originals_unavailable/);
  await writeFile(oldFile,raw);
  latest.assertOriginals();
  const local=record('dual-review',3);
  local.material={...local.material};delete local.material.orderedComposition;
  await writeFile(exe,blocked.replace('problem=true;', 'problem=turn===2;'));
  await run(local);
  const slot=await readCombinationReview(f.root,local.material,()=>false);
  assert.equal(slot.review?.state,'returned');
  assert.equal(slot.review.approved,false);
  assert.equal(slot.review.correctness.reports?.length,3);
  assert.deepEqual(slot.review.correctness.initial,slot.review.correctness.reports[0]);
  assert.equal(slot.review.correctness.initial.verdict,'PASS');
  assert.equal(slot.review.correctness.reports[1]?.verdict,'REWORK_REQUIRED');
  assert.equal(slot.review.recordedApproved,undefined);
  assert.equal(slot.canStartFresh,false);
  assert.equal(slot.directory,local.directory);
});

test('composition subscription requires the same login, workspace and enforceable zero limit',async t=>{
  const f=await fixture(t),exe=f.config.codexExecutable;
  const account={account:{type:'chatgpt',planType:'business'},userId:'fixture'};
  const usage={ordinaryUsageAllowed:true,accountId:'workspace',rateLimits:{planType:'business',limitId:'codex',
    spendControlReached:true,individualLimit:{limit:'0',unit:'credit',used:'0',remainingPercent:0,resetsAt:Math.floor(Date.now()/1000)+3600}}};
  await writeFile(exe,(await readFile(exe,'utf8')).replace("result={account:{type:'chatgpt'}}","result="+JSON.stringify(account))
    .replace("result={ordinaryUsageAllowed:true}","result="+JSON.stringify(usage)));
  const path=join(f.root,'config.json'),metadata=join(f.root,'metadata'),evidence=join(metadata,'capture-status.json');
  const proof=await captureWorkBilling(f.config,metadata,()=>{});
  const config={...f.config,billing:{...f.config.billing,observedAt:proof.observedAt,evidence,evidenceSha256:hash(await readFile(evidence))}};
  await writeFile(path,canonical(config));
  const scope={directory:f.root,config,configRef:{path,sha256:hash(canonical(config))},workSha256:hash('work'),
    candidate:{H:'a'.repeat(40),B:'b'.repeat(40),subjectSha256:hash('group')},authorization:{receive:hash('owner')}};
  const current=await observeFormalSubscription('fixture',scope,()=>{});
  current.assertCurrent();
  const provider={model_provider:'openai'};
  current.verifyLive(account,provider,usage);
  assert.throws(()=>current.verifyLive({...account,userId:'changed'},provider,usage),/route_changed/);
  assert.throws(()=>current.verifyLive(account,provider,{...usage,accountId:'changed'}),/route_changed/);
  assert.throws(()=>current.verifyLive(account,provider,{...usage,rateLimits:{}}),/no_credit_limit/);
  scope.candidate.subjectSha256=hash('other');
  assert.throws(current.assertCurrent,/route_changed/);
});

test('reviewAttempt reads a request over 2 MiB on both original and linked attempts',async t=>{
  const f=await fixture(t),path=join(f.root,'attempt');
  await mkdir(path,{mode:0o700});
  const request=canonical({padding:'a'.repeat(2*1024*1024)});
  await writeFile(join(path,'request.json'),request);
  registerReviewController(path,hash(request)).close();
  const attempt=await reviewAttempt(path);
  assert.ok(attempt);
  const next=await attempt.next();
  await writeFile(join(next,'request.json'),request);
  assert.equal((await reviewAttempt(path))?.path,next);
  await writeFile(join(next,'request.json'),request+' ');
  await assert.rejects(reviewAttempt(path),/original_unknown/);
});

test('both composition kinds recheck Codex in its own process immediately before sending',async t=>{
  const {f,program,exe,record,peer,objects}=await reviewers(t);
  await writeFile(exe,program);
  for(const [index,kind] of (['ordered-verification-composition','actual-merged-verification'] as const).entries()){
    const {directory,material}=record('blocked-'+index,index+1);
    material.orderedComposition!.subject.kind=kind;
    let checks=0;
    const config={...f.n.config,verifySubscription:()=>{if(++checks===2)throw Error('formal_subscription_route_changed');}};
    await assert.rejects(runProjectIssueReview(directory,material,peer,config,async()=>{},()=>{},()=>{},()=>{},
      objects,undefined,{objects}),/formal_subscription_route_changed/);
    assert.equal(checks,2);
    assert.equal((await f.calls()).length,0);
    const tx=await readFile(join(directory,'correctness','stdin.ndjson'),'utf8');
    assert.doesNotMatch(tx,/turn\/start/);
  }
});

test('both composition seats honor a 45 minute deadline and independent idle timeout',async t=>{
  const {f,exe,record,run,program}=await reviewers(t);
  await writeFile(exe,program);
  const {BoundedCodexSession}=await import('../../src/repair-native.js');
  const {ExtraCliSession}=await import('../../src/additional-cli.js');
  const primary=t.mock.method(BoundedCodexSession,'start');
  const peer=t.mock.method(ExtraCliSession.prototype,'prompt');
  await run(record('long',1));
  const first=primary.mock.calls[0]!.arguments[0];
  assert.equal(first.timeoutMs,2_700_000);
  assert.equal(first.reviewIdleTimeoutMs,600_000);
  assert.ok(peer.mock.calls.length>=3);
  for(const call of peer.mock.calls)assert.deepEqual([call.arguments[1],call.arguments[6]],[2_700_000,600_000]);
  await assert.rejects(run(record('bad',2),{...f.n.config,timeoutMs:2_700_000,reviewIdleTimeoutMs:2_700_001}),
    /formal_executor_configuration_invalid/);
  assert.equal(primary.mock.callCount(),1);
});
