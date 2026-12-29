import assert from 'node:assert/strict';
import test, {type TestContext} from 'node:test';
import {renameSync} from 'node:fs';
import {readFile,writeFile,rename,rm} from 'node:fs/promises';
import {execFile,execFileSync} from 'node:child_process';
import {promisify} from 'node:util';
import {setTimeout as delay} from 'node:timers/promises';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import type {AIPreferenceSnapshot} from '../../src/ai-settings.js';
import {scopeBodyHash,type ActionRequest,type ScopeBody} from '../../src/authority-contract.js';
import {canonical} from '../../src/comparison.js';
import type {CompositionReviewPlan} from '../../src/composition-review-contract.js';
import type {CompositionReviewProfile} from '../../src/composition-review-controls.js';
import {compositionGitProof,compositionPrefixes} from '../../src/composition-git.js';
import {firstCodingWorkflowRevision,readCodingWorkflowRevision} from '../../src/coding-workflow-source.js';
import {gitReadOnly} from '../../src/repair-workspace.js';
import {FormalReviewControls} from '../../src/formal-review-controls.js';
import {FormalReviews} from '../../src/formal-review-store.js';
import {MergeRecords} from '../../src/merge-store.js';
import {mergeMain} from '../../src/merge-cli.js';
import {managedMergeAction,validateManagedMerge} from '../../src/managed-merge.js';
import {inspectActualMergeRelease,mergeVerificationIdentity} from '../../src/merge-validation.js';
import type {FormalProjectWork} from '../../src/formal-repair-inbox.js';
import type {FormalWorkTest} from '../../src/formal-project-work-tests.js';
import {ProjectWork,type FormalCombinationBinding} from '../../src/project-work.js';
import {QueueStore} from '../../src/queue-store.js';
import {checkFormalDelivery} from '../../src/formal-delivery.js';
import {receiverMain} from '../../src/receiver-cli.js';
import {freezeReceiverWorkflow,runReception,type ReceiverPlan} from '../../src/receiver.js';
import {readPacket} from '../../src/queue-evidence.js';
import {resourceAction} from '../../src/resource-claims.js';
import {Snapshot,hash} from '../../src/snapshot.js';
import {verify} from '../../src/verification.js';
import {startWorkbench} from '../../src/workbench.js';
import {dockerProtocolFixture} from '../w2/docker-protocol-fixture.js';
import {ended,formalFixture} from '../w5/formal-round-fixture.js';
import {additionalFixture} from '../w7/additional-cli-fixture.js';
import {sourceFixture} from '../events/source-fixture.js';
import {sourceTick} from '../../src/event-tick.js';
import {previousEventGuards} from '../../src/event-gates.js';
import {SourceTickLoop} from '../../src/event-loop.js';
import {fixture as ledgerFixture} from '../resources/provider-fixture.js';
import {merge,receive,reserve} from './formal-delivery-fixture.js';
import {ProjectWorkStore} from '../../src/project-work-store.js';
import type {CompositionMemberProbe} from '../project-repair/first-use-fixture.js';
import {linkTaskCandidate} from '../../src/tasks.js';
import {setup as receiverFixture} from '../w3/receiver-fixture.js';
import {readyFromReception} from './fixture.js';

type Fixture=Awaited<ReturnType<typeof formalFixture>>;
type OrdinaryResult={work:FormalProjectWork;binding:FormalCombinationBinding;test:FormalWorkTest};

async function dualReview(t:TestContext,fixture:Fixture,options:{requestId?:string;registeredSource?:boolean;gap?:boolean;repair?:boolean;emergency?:boolean;ordinary?:OrdinaryResult;reportTexts?:[string,string]}={}){
  const {candidate}=fixture.live,project={account:202,repository:99,nodeId:'R_fixture'};
  const preferences:AIPreferenceSnapshot={revision:0,scope:{account:{id:project.account},
    repository:{id:project.repository,nodeId:project.nodeId,fullName:candidate.repository}},roles:{}};
  const roleBase={resolvedModel:null,settingsRevision:0,project,catalogObservedAt:new Date().toISOString()};
  if(options.reportTexts){
    const executable=fixture.n.config.codexExecutable,code=await readFile(executable,'utf8');
    const original="'Explicit synthetic complete formal review; no official model.'";
    assert.ok(code.includes(original));
    await writeFile(executable,code.replace(original,()=>JSON.stringify(options.reportTexts![0])));
  }
  if(options.emergency){
    const executable=fixture.n.config.codexExecutable,model='gpt-6.2-sol';
    await writeFile(executable,(await readFile(executable,'utf8')).replaceAll('fixture-astra',model));
    preferences.roles.formal_peer={...roleBase,role:'formal_peer',tool:'codex',executable,model,effort:'max'};
  }else{
    const peer=await additionalFixture(t,'kimi','complete'),code=await readFile(peer.binary,'utf8');
    const original="if(responseKind==='message')output={messageId:envelope.messageId,consumed:envelope.replyReferences,report:'Explicit '+tool+' fixture complete material report '+turn};";
    assert.ok(code.includes(original));
    await writeFile(peer.binary,code.replace(original,`if(responseKind==='message')output=envelope.batch?{
      candidateH:envelope.material.candidate.H,batchSha256:envelope.batch.sha256,report:'Independent fixture impact verification',
      assessments:envelope.batch.findings.map(f=>({id:f.id,decision:'confirmed',report:'Fixture confirms the finding',evidence:['test.mjs']}))
    }:{
      candidateH:envelope.material.candidate.H,reviewedInputSha256:envelope.material.sha256,verdict:${JSON.stringify(options.gap?'REWORK_REQUIRED':'PASS')},
      report:${JSON.stringify(options.reportTexts?.[1]??'Explicit second-company protocol fixture')},findings:[],coverageGaps:${JSON.stringify(options.gap?['Fixture cannot prove caller coverage']:[])},ownerQuestions:[]
    };`));
    preferences.roles.verifier_impact={...roleBase,role:'verifier_impact',tool:'kimi',executable:peer.binary,model:'fixture/model-next',effort:'future-depth'};
  }
  if(options.repair){
    const docker=await dockerProtocolFixture(t),tests=canonical({schemaVersion:2,executor:docker.config,
      tools:[{id:'fixture-node-tests',argv:[docker.config.node,'--test','test.mjs'],timeoutMs:10000}]});
    await writeFile(fixture.entry.repair.testPlan,tests);
    fixture.entry.repair.testPlanSha256=hash(tests);
    const executable=fixture.n.config.codexExecutable,code=await readFile(executable,'utf8');
    await writeFile(executable,code.replace('context.candidate??=context.material.candidate;',
      "context.candidate??=context.material.candidate;repairing||=context.stage==='authorized-repair';"));
  }
  const catalog=canonical({schemaVersion:1,kind:'tongxu-formal-review-catalog',
    entries:[{...fixture.entry,workflowContract:'coding-loop-v2'}]});
  await writeFile(fixture.catalog,catalog);
  await fixture.controls.drain();
  const ordinary=options.ordinary;
  fixture.controls=await FormalReviewControls.load(fixture.catalog,hash(catalog),fixture.sources,undefined,
    options.registeredSource?undefined:async()=>fixture.live,undefined,undefined,()=>preferences,undefined,ordinary?async(binding,readTest)=>{
      assert.deepEqual(binding,ordinary.binding);
      return Object.assign(()=>{},{...(readTest?{test:ordinary.test}:{})});
    }:undefined);
  const prepared=await fixture.controls.prepare(fixture.entry.id,options.requestId??'formal-for-delivery',undefined,true,
    undefined,ordinary?.work,ordinary?.binding);
  await fixture.controls.begin(fixture.entry.id,prepared.operation);
  const result=await ended(fixture,prepared.operation);
  assert.equal(result.holdsTarget,false,JSON.stringify(result.detail));
  assert.equal(result.resourcesSettled,true);
  return result;
}

async function splitDelivery(t:TestContext,mode='pass'){
  const review=await formalFixture(t,mode),{H,B}=review.live.candidate;
  const delivery=await formalFixture(t,'pass',false,false,{workspace:review.entry.objects,H,B,issue:review.live.issue});
  const receiver=await receive(delivery),receipt=await receiver.run(),mergeAction=await merge(t,delivery,receipt.operation);
  return {review,delivery,receiver,receipt,mergeAction};
}

async function registerSplitDelivery(review:Fixture,delivery:Fixture,extra?:{id:string;title:string;store:string;item:string;formalPR?:{repository:string;pr:number}}){
  if(extra){
    const contents=JSON.parse(await readFile(review.catalog,'utf8'));
    contents.entries.push({...contents.entries[0],id:extra.id,source:extra.id});
    await writeFile(review.catalog,canonical(contents));
  }
  const path=join(delivery.root,'split-workbench.json'),catalogSha256=hash(await readFile(review.catalog));
  const catalog={path:review.catalog,sha256:catalogSha256};
  const sources=[{...review.sources[0]!,title:'Review source'},
    {...delivery.sources[0]!,id:'delivery-source',title:'Delivery source'},...(extra?[extra]:[])];
  await writeFile(path,canonical({schemaVersion:1,kind:'tongxu-controlled-workbench',title:'Test exact split delivery',
    goal:'Reuse configured reviews with independently authorized reception and merge',sources,formalReview:catalog}));
  const app=await startWorkbench(path,undefined,{formalSourceReader:async()=>review.live});
  await app.close();
  return path;
}

test('an unavailable first-time source with a fixed PR does not block delivery of another PR',async t=>{
  const {review,delivery,mergeAction}=await splitDelivery(t);
  const approved=await dualReview(t,review),{repository}=approved.candidate;
  const unavailable={id:'offline-review',title:'Offline formal source',store:join(review.root,'never-opened'),item:hash('missing formal item')};
  const plan=await registerSplitDelivery(review,delivery,{...unavailable,formalPR:{repository,pr:92}});
  const config=JSON.parse(await readFile(plan,'utf8'));
  const formal=await FormalReviewControls.load(config.formalReview.path,config.formalReview.sha256,config.sources);
  const {H,B,target,pr}=approved.candidate,scope=review.q.formalReviews().currentSource(review.item).context.scope;
  const linked=await formal.resolveWork(review.entry.issue,H,undefined,[{repository,pr,H,B,target,scope,current:true}]);
  assert.equal(linked.match?.candidate.pr,pr);
  const {item,packet}=mergeAction.binding;
  assert.equal((await checkFormalDelivery(delivery.q,item,packet,'fixture'))?.reference.operation,approved.operation);
  const other=await delivery.packet({pr:92});
  await assert.rejects(checkFormalDelivery(delivery.q,other.item,delivery.q.formalReviews().currentSource(other.item).packet,'fixture'),/formal_delivery_source_unavailable/);
  assert.equal((await mergeAction.prepare()).merge.phase,'resources_pending');

  // Without either a fixed identity or a prior verified one, the original
  // could apply. A new installation cannot infer irrelevance from an outage.
  delete config.sources.find((source:{id:string})=>source.id===unavailable.id).formalPR;
  const newPlan=join(delivery.root,'split-workbench-unknown.json');
  await writeFile(newPlan,canonical(config));
  const app=await startWorkbench(newPlan,undefined,{formalSourceReader:async()=>review.live});
  await app.close();
  await assert.rejects(checkFormalDelivery(delivery.q,item,packet,'fixture'),/formal_delivery_source_unavailable/);
  assert.equal(mergeAction.publisher.requests.filter(row=>row.method==='PUT').length,0);
});

function stopFormalInOtherProcess(store:string,operation:string){
  const code=`
    import {DatabaseSync} from 'node:sqlite';
    import {QueueStore} from ${JSON.stringify(new URL('../../src/queue-store.js',import.meta.url).href)};
    const [store,operation]=process.argv.slice(1),db=new DatabaseSync(store+'/queue.sqlite');
    try{db.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE; ROLLBACK');}
    catch(error){if(error.errcode!==5)throw error;console.log('busy');process.exit(0);}
    finally{db.close();}
    const queue=await QueueStore.open(store);
    try{queue.formalReviews().stop(operation);}finally{queue.close();}
    console.log('committed');`;
  return execFileSync(process.execPath,['--input-type=module','-e',code,store,operation],{encoding:'utf8',timeout:8000}).trim();
}

for(const consumer of ['receiver','publisher'] as const)for(const first of ['stop','send','source unavailable'] as const){
  test(`split ${consumer} serializes ${first} at the original formal effect boundary`,async t=>{
    const review=await formalFixture(t),{H,B}=review.live.candidate;
    const delivery=await formalFixture(t,'pass',false,false,{workspace:review.entry.objects,H,B,issue:review.live.issue});
    const receiver=await receive(delivery),originalReceipt=consumer==='publisher'?await receiver.run():null;
    const managed=originalReceipt?await merge(t,delivery,originalReceipt.operation):null;
    const accepted=await dualReview(t,review);
    await registerSplitDelivery(review,delivery);
    if(managed)await managed.prepare();
    const stop=()=>stopFormalInOtherProcess(review.store,accepted.operation);
    const actions:string[]=[];
    let finalRead=false;
    const checked=<T>(effect:()=>T)=>{
      // Both controllers did their last async source refresh before this point.
      if(first==='stop')actions.push(stop());
      const database=join(review.store,'queue.sqlite'),missing=database+'.fixture-offline';
      if(first==='source unavailable')renameSync(database,missing);
      finalRead=true;
      try{return effect();}finally{
        finalRead=false;
        if(first==='source unavailable')renameSync(missing,database);
      }
    };
    if(managed){
      const effect=MergeRecords.prototype.effect;
      t.mock.method(MergeRecords.prototype,'effect',function(this:MergeRecords,...args:Parameters<typeof effect>){
        return checked(()=>effect.apply(this,args));
      });
    }else{
      const effect=QueueStore.prototype.receiverEffect;
      t.mock.method(QueueStore.prototype,'receiverEffect',function(this:QueueStore,...args:Parameters<typeof effect>){
        return checked(()=>effect.apply(this,args));
      });
    }
    const read=FormalReviews.prototype.deliveryReview;
    t.mock.method(FormalReviews.prototype,'deliveryReview',function(this:FormalReviews,...args:Parameters<typeof read>){
      const proof=read.apply(this,args);
      if(finalRead&&first==='send'&&!actions.length&&proof?.reference.operation===accepted.operation)actions.push(stop());
      return proof;
    });
    const refusal=first==='stop'?'formal_delivery_review_required':'formal_delivery_source_unavailable';
    if(managed){
      if(first!=='send')await assert.rejects(managed.run,new RegExp(refusal));
      else assert.equal((await managed.run()).merge.phase,'exact_merge_result_verified');
      assert.equal(managed.publisher.requests.filter(row=>row.method==='PUT').length,first==='send'?1:0);
    }else{
      const result=await receiver.run();
      if(first!=='send'){
        assert.equal(result.reason,refusal);
        assert.equal(result.newTaskSent,false);
      }else assert.equal(result.receiver.judgment.verdict,'ACCEPT_WITHIN_SCOPE');
      assert.equal(await receiver.count(),first==='send'?1:0);
    }
    assert.deepEqual(actions,first==='source unavailable'?[]:[first==='stop'?'committed':'busy']);
    if(first==='send')assert.equal(stop(),'committed');
    assert.equal(review.q.formalReviews().state(accepted.operation).stopped,first!=='source unavailable');
  });
}

test('configured split queues block an older reception while the formal fix still awaits publication',async t=>{
  const {review,delivery,receiver,receipt,mergeAction}=await splitDelivery(t,'confirmed');
  const formal=await dualReview(t,review,{repair:true});
  assert.equal(formal.phase,'awaiting_publication');
  assert.notEqual(formal.result.fix.H1,review.live.candidate.H);
  await registerSplitDelivery(review,delivery);
  await assert.rejects(mergeAction.prepare,/formal_delivery_review_required/);
  const path=join(review.store,'queue.sqlite'),missing=path+'.fixture-missing';
  await rename(path,missing);
  try{
    await assert.rejects(mergeAction.prepare,/formal_delivery_source_unavailable/);
    const other=await delivery.packet({pr:92});
    const packet=delivery.q.formalReviews().currentSource(other.item).packet;
    assert.equal(await checkFormalDelivery(delivery.q,other.item,packet,'fixture'),null);
  }finally{await rename(missing,path);}
  assert.equal(mergeAction.publisher.requests.length,0);
  assert.equal(await receiver.count(),1);
  assert.equal(delivery.q.receiverState(receipt.operation).receiver.judgment.verdict,'ACCEPT_WITHIN_SCOPE');
});

test('an exact configured split review is checked again at the managed publisher send boundary',async t=>{
  const {review,delivery,mergeAction}=await splitDelivery(t),original=await dualReview(t,review);
  assert.equal(original.phase,'pass');
  const config=await registerSplitDelivery(review,delivery);
  const qualified=await checkFormalDelivery(delivery.q,delivery.item,mergeAction.binding.packet,'fixture');
  assert.equal(qualified?.reference.operation,original.operation);
  assert.match(qualified?.reference.sourceSha256??'',/^[0-9a-f]{64}$/);
  assert.equal((await mergeAction.prepare()).merge.phase,'resources_pending');
  const bytes=await readFile(config);
  await writeFile(config,Buffer.concat([bytes,Buffer.from('\n')]));
  try{await assert.rejects(mergeAction.run,/formal_delivery_configuration_changed/);}
  finally{await writeFile(config,bytes);}
  const effect=MergeRecords.prototype.effect;
  const stop=t.mock.method(MergeRecords.prototype,'effect',function(this:MergeRecords,...args:Parameters<typeof effect>){
    review.q.formalReviews().stop(original.operation);
    return effect.apply(this,args);
  });
  await assert.rejects(mergeAction.run,/formal_delivery_review_required/);
  assert.equal(stop.mock.callCount(),1);
  assert.equal(mergeAction.publisher.requests.some(r=>r.method==='PUT'),false);
});

test('split delivery retains the same PR source through expired observations, edits and a new head',async t=>{
  const {review,delivery,mergeAction}=await splitDelivery(t),{H,B,repository,target,pr}=review.live.candidate,issue=review.live.issue;
  const remote=await sourceFixture(t,repository);
  const body='Original split review material';
  await remote.change({H,B,target,body,related:{['repos/'+repository+'/issues/'+issue.number]:
    {number:issue.number,body:issue.body,html_url:issue.url}}});
  review.q.events().configure(Buffer.from(canonical(remote.profile)));
  await sourceTick(review.store);
  const completed=await dualReview(t,review,{registeredSource:true});
  assert.equal(completed.phase,'pass',JSON.stringify(completed.detail));
  await registerSplitDelivery(review,delivery);
  const packet=mergeAction.binding.packet,check=()=>checkFormalDelivery(delivery.q,delivery.item,packet,'fixture');
  assert.equal((await check())?.reference.operation,completed.operation);
  const expires=Date.parse(review.q.events().source(pr).validUntilAt);
  t.mock.timers.enable({apis:['Date'],now:expires+1});
  try{await assert.rejects(check(),/formal_delivery_review_required/);}
  finally{t.mock.timers.reset();}
  await remote.change({body:'Edited discussion at identical commits'});
  await assert.rejects(check(),/formal_delivery_source_changed/);
  await remote.change({body,H:await review.newHead()});
  await assert.rejects(check(),/formal_delivery_source_changed/);
  assert.equal(mergeAction.publisher.requests.length,0);
});

test('new reception uses the exact configured split review and retains its own authority',async t=>{
  const review=await formalFixture(t),{H,B}=review.live.candidate;
  const delivery=await formalFixture(t,'pass',false,false,{workspace:review.entry.objects,H,B,issue:review.live.issue});
  const qualified=await dualReview(t,review);
  await registerSplitDelivery(review,delivery);
  const template=JSON.parse(await readFile(join(delivery.root,'plan.json'),'utf8'));
  const frozen=await freezeReceiverWorkflow({...template,item:delivery.item},delivery.q,delivery.q.formalReviews().currentSource(delivery.item).packet);
  assert.equal(frozen.workflowPrompt?.revision,qualified.workflowRevision);
  assert.equal(frozen.workflowPrompt?.use,'integration_acceptance');
  assert.equal(frozen.workflowRevision,review.q.formalReviews().state(qualified.operation).request.workflowReview.correctness.revision);
  const receiver=await receive(delivery),received=await receiver.run();
  assert.equal(received.receiver.judgment.verdict,'ACCEPT_WITHIN_SCOPE');
  assert.equal(received.receiver.formalReview.operation,qualified.operation);
  assert.match(received.receiver.formalReview.sourceSha256,/^[0-9a-f]{64}$/);
  assert.equal(received.receiver.formalReview.packet,delivery.q.formalReviews().currentSource(delivery.item).packet);
  const sent=JSON.parse(await readFile(join(received.receiver.directory,'claude','stdin.ndjson'),'utf8'));
  assert.deepEqual(sent.data.formalReviewReports.candidate,qualified.candidate);
  assert.deepEqual(sent.data.formalReviewReports.reviews.map((row:any)=>row.report),[qualified.result.review,qualified.result.peerReview]);
  assert.equal(sent.data.formalReviewReports.tree,delivery.q.receiverState(received.operation).result.tree);
  assert.equal(await receiver.count(),1);
});

test('the managed merge CLI consumes the configured original work reader for prepared and final effects',async t=>{
  const f=await formalFixture(t),{H,B,repository,target}=f.live.candidate;
  const test={testPlan:f.entry.repair.testPlan,testPlanSha256:f.entry.repair.testPlanSha256,dependencyHash:null};
  const work={id:'4f1d5dad-2bdc-4fb2-9010-00bfeb81e03b',account:202,repository:99,nodeId:'R_fixture',
    target:{source:'ordinary-fixture-work',requestId:'tested-work',task:hash('task'),operation:'074227b6-b22a-4d13-99d1-c7c6ecf4b22a'}};
  const binding:FormalCombinationBinding={workId:work.id,version:1,kind:'direct',H,issueBodySha256:hash(f.live.issue.body),
    source:{repository,H0:B,H,B,target},criteria:{requestId:work.target.requestId,testPlanSha256:test.testPlanSha256,
      requirements:{goal:'Use the ordinary result',acceptance:['Test the same tree'],requirementSha256:hash('scope')}}};
  const review=await dualReview(t,f,{ordinary:{work,binding,test}});
  assert.equal(review.phase,'pass');
  const path=join(f.root,'work-registered-merge.json'),root=join(f.root,'project-work');
  const store=await ProjectWorkStore.open(root);store.close();
  const projectConfig=canonical({root,executor:f.entry.config});
  const projectWork={path:join(f.root,'project-work.json'),sha256:hash(projectConfig)};
  await writeFile(projectWork.path,projectConfig);
  await writeFile(path,canonical({schemaVersion:1,kind:'tongxu-controlled-workbench',title:'Exact work and formal source',
    goal:'Read the recorded ordinary test at the standalone merge entry',sources:f.sources.map(source=>({...source,title:source.id})),
    githubProjects:true,projectWork,formalReview:{path:f.catalog,sha256:hash(await readFile(f.catalog))},
    projectSecretary:{root:join(f.root,'chats'),codexExecutable:f.n.config.codexExecutable,disabledMcpServers:[],allowedInstructionSources:[],
      timeoutMs:30000,billing:'existing_subscription_only',executionKind:'fixture'}}));
  const app=await startWorkbench(path);
  await app.close();
  const receiver=await receive(f);
  await assert.rejects(receiver.run());
  assert.equal(await receiver.count(),0);
  // This fixture supplies the original work read. All the formal, reception
  // and merge records and their independently authorized CLI actions are real.
  let reads=0,checks=0,stale=false;
  t.mock.method(ProjectWork,'open',async (...args:Parameters<typeof ProjectWork.open>)=>{
    assert.deepEqual(args[0],projectWork);assert.equal(args[6],true);
    const scope={account:{id:work.account},repository:{id:work.repository,nodeId:work.nodeId,fullName:repository}};
    return {
      storedDeliveryScope(actual:unknown,name:string){assert.deepEqual(actual,work);assert.equal(name,repository);return scope;},
      storedDeliveryCheckpoint(actual:unknown,original:unknown,combination:unknown){
        reads++;assert.deepEqual(actual,scope);assert.deepEqual(original,work);assert.deepEqual(combination,binding);
        if(stale)throw new Error('fixture_ordinary_requirements_changed');
        return Object.assign(()=>{checks++;},{test});
      },
      async drain(){}
    } as unknown as ProjectWork;
  });
  const received=await receiver.run(),m=await merge(t,f,received.operation);
  assert.equal(received.receiver.formalReview.operation,review.operation);
  assert.equal((await m.prepare()).merge.phase,'resources_pending');
  stale=true;
  await assert.rejects(m.run(),/fixture_ordinary_requirements_changed/);
  assert.equal(m.publisher.requests.some(request=>request.method==='PUT'),false);
  stale=false;
  const merged=await m.run();
  assert.equal(merged.merge.phase,'exact_merge_result_verified');
  assert.equal(m.publisher.requests.filter(request=>request.method==='PUT').length,1);
  assert.equal(await receiver.count(),1);
  assert.ok(reads>=5&&checks>reads);
});

for(const [mode,phase] of [['incomplete','needs_evidence'],['owner','owner_decision']] as const){
  test('formal delivery blocks new receiver after terminal '+phase,async t=>{
    const f=await formalFixture(t,mode),review=await dualReview(t,f),receiver=await receive(f);
    assert.equal(review.phase,phase);
    assert.equal(f.q.status().claims.length,0);
    await assert.rejects(receiver.run,/formal_delivery_review_required/);
    assert.equal(await receiver.count(),0);
    assert.equal(f.q.status().claims.length,0);
    assert.equal(f.q.receiverState(review.operation).receiver,undefined);
  });

  test('formal delivery blocks merge of an existing reception after terminal '+phase,async t=>{
    const f=await formalFixture(t,mode),receiver=await receive(f),original=await receiver.run();
    const review=await dualReview(t,f);
    assert.equal(review.phase,phase);
    assert.equal(review.operation,original.operation);
    const managed=await merge(t,f,original.operation);
    await assert.rejects(managed.prepare,/formal_delivery_review_required/);
    assert.equal(managed.publisher.state().merges,0);
    assert.equal(f.q.status().claims.length,0);
    const reopened=await receiverMain(['reconcile','--store',f.store,'--operation',original.operation]);
    assert.equal(reopened.receiver.judgment.verdict,'ACCEPT_WITHIN_SCOPE');
    assert.equal(await receiver.count(),1);
  });
}

test('confirmed rework with an unpublished fix blocks reception reuse for merge',async t=>{
  const f=await formalFixture(t,'confirmed'),receiver=await receive(f),original=await receiver.run();
  const managed=await merge(t,f,original.operation),review=await dualReview(t,f,{repair:true});
  assert.equal(review.phase,'awaiting_publication',JSON.stringify(review.detail));
  assert.equal(review.result.review.verdict,'REWORK_REQUIRED');
  assert.notEqual(review.result.fix.H1,review.candidate.H);
  await assert.rejects(managed.prepare,/formal_delivery_review_required/);
  assert.equal(managed.publisher.state().merges,0);
  assert.equal((await receiver.run()).receiver.bindingHash,original.receiver.bindingHash);
  assert.equal(await receiver.count(),1);
});

test('confirmed rework with an unpublished fix blocks a new reception on the exact original packet',async t=>{
  const f=await formalFixture(t,'confirmed'),review=await dualReview(t,f,{repair:true}),receiver=await receive(f);
  assert.equal(review.phase,'awaiting_publication',JSON.stringify(review.detail));
  assert.equal(review.result.review.verdict,'REWORK_REQUIRED');
  assert.equal(f.q.formalReviews().currentSource(f.item).packet,f.q.formalReviews().state(review.operation).packet);
  await assert.rejects(receiver.run,/formal_delivery_review_required/);
  assert.equal(await receiver.count(),0);
  assert.equal(f.q.status().claims.length,0);
});

test('qualified dual review supplies the bound workflow to a new CLI receiver',async t=>{
  const reportTexts:[string,string]=['Correctness original start\nIts full reasoning. Correctness original end.',
    'Impact original start\nIts independent reasoning. Impact original end.'];
  const f=await formalFixture(t),review=await dualReview(t,f,{reportTexts}),receiver=await receive(f);
  assert.equal(review.phase,'pass',JSON.stringify(review.detail));
  const first=await receiver.run(),state=f.q.receiverState(first.operation);
  assert.equal(first.receiver.judgment.verdict,'ACCEPT_WITHIN_SCOPE');
  assert.equal(state.receiver.formalReview.operation,review.operation);
  assert.equal(state.receiver.formalReview.materialSha256,review.material.sha256);
  assert.equal(state.receiver.formalReview.requirementsSha256,review.candidate.requirementsSha256);
  assert.deepEqual(JSON.parse(state.input.toString()).data.formalReview,state.receiver.formalReview);
  const sent=JSON.parse(await readFile(join(state.receiver.directory,'claude','stdin.ndjson'),'utf8'));
  assert.equal(sent.bindingHash,first.receiver.bindingHash);
  assert.equal(hash(canonical(sent.binding)),sent.bindingHash);
  assert.equal(hash(canonical(sent.data)),sent.binding.materialSha256);
  const reports=sent.data.formalReviewReports;
  assert.ok(reports,'the actual receiver input must carry both applicable original reports');
  assert.deepEqual(reports.candidate,review.candidate);
  assert.equal(reports.tree,state.result.tree);
  assert.deepEqual(reports.issue,review.material.issue);
  const {id,version}=f.q.receiverEvidence(first.operation).context.scope;
  assert.deepEqual(reports.scope,{id,version,body:review.material.adoptedScope.proposal.body});
  const originals=[review.result.review,review.result.peerReview];
  assert.deepEqual(reports.reviews.map((row:any)=>row.report.report),reportTexts);
  assert.deepEqual(reports.reviews,originals.map((report,index)=>({
    company:index===0?'OpenAI':'Moonshot',stage:index===0?review.result.reviewKey:review.result.peerReviewKey,
    report,reportSha256:hash(canonical(report))
  })));
  assert.ok(!canonical(reports).includes(f.root));
  assert.equal(JSON.parse(state.promptAssembly.toString()).revision,review.workflowRevision);
  assert.equal(JSON.parse(state.plan.toString()).workflowRevision,undefined);
  assert.equal((await receiver.run()).receiver.bindingHash,first.receiver.bindingHash);
  assert.equal(await receiver.count(),1);
  assert.equal(f.q.status().claims.length,0);
});

test('a selected native receiver works on the exact reviewed Git checkout and cold reads the original judgment',async t=>{
  const f=await formalFixture(t),review=await dualReview(t,f);
  assert.equal(review.phase,'pass');
  const native=await additionalFixture(t,'kimi','complete','receiver'),code=await readFile(native.binary,'utf8');
  await writeFile(native.binary,code
    .replace("envelope=JSON.parse(responseKind==='message'?input:input.slice(input.lastIndexOf('\\n')+1))",
      "context=JSON.parse(input),envelope=context.taskAndEvidence")
    .replace('let output;', "if(!fs.existsSync('.git')||!fs.existsSync('AGENTS.md')||context.rolePolicy.source!=='adopted_workflow'||envelope.data.formalReviewReports.reviews.length!==2)throw Error('native_receiver_originals_missing');emit({method:'session/update',params:{sessionId:session,update:{sessionUpdate:'tool_call',toolCallId:'read-reviewed-worktree',status:'completed'}}});let output;"));
  const {intent}=await reserve(f,'receive',f.item);
  const base=JSON.parse(await readFile(join(f.root,'plan.json'),'utf8')) as ReceiverPlan;
  const revision=review.workflowRevision,workflowPrompt=(await readCodingWorkflowRevision(revision)).prompt('integration_acceptance');
  const choice={role:'receiver' as const,tool:'kimi' as const,executable:native.binary,model:'fixture/model-next',effort:'future-depth',
    resolvedModel:null,settingsRevision:0,project:{account:7,repository:1,nodeId:'R_1'},catalogObservedAt:new Date().toISOString()};
  const plan:ReceiverPlan={...base,item:f.item,nativeProject:true,workflowRevision:revision,workflowPrompt,
    ai:{revision:0,scope:{account:{id:7},repository:{id:1,nodeId:'R_1',fullName:review.candidate.repository}},roles:{receiver:choice}},
    billing:{...base.billing,providers:['kimi']},governance:{authorityIntent:intent,resourceRequests:[]}};
  const path=join(f.root,'native-receiver.json');await writeFile(path,canonical(plan));
  const result=await runReception(path);
  assert.equal(result.receiver?.judgment.verdict,'ACCEPT_WITHIN_SCOPE',JSON.stringify(result.reason));
  const state=f.q.receiverState(result.operation),stage=join(state.receiver.directory,'kimi'),workspace=join(state.receiver.directory,'native-worktree');
  assert.equal(JSON.parse(await readFile(join(stage,'launch.json'),'utf8')).cwd,workspace);
  assert.equal(await gitReadOnly(workspace,['rev-parse','HEAD']),review.candidate.H);
  assert.match(await readFile(join(stage,'stdout.ndjson'),'utf8'),/read-reviewed-worktree/);
  assert.equal((await native.calls()).length,1);
  assert.equal((await runReception(path)).receiver.bindingHash,result.receiver.bindingHash);
  assert.equal((await native.calls()).length,1);
});

test('formal reviews exceeding the receiver context wait without sending or losing either original',async t=>{
  const reportTexts:[string,string]=['😀'.repeat(63000)+' correctness end','🌕'.repeat(63000)+' impact end'];
  const f=await formalFixture(t),review=await dualReview(t,f,{reportTexts});
  assert.equal(review.phase,'pass',JSON.stringify(review.detail));
  const path=join(f.root,'plan.json'),plan=JSON.parse(await readFile(path,'utf8'));
  const context=Buffer.from('registered receiver context\n'.repeat(26000));
  const contextPath=join(f.root,'receiver-context.txt');
  await writeFile(contextPath,context);
  await writeFile(path,canonical({...plan,material:[...plan.material,{path:contextPath,sha256:hash(context)}]}));
  const receiver=await receive(f);
  await assert.rejects(receiver.run,/receiver_formal_review_input_limit/);
  assert.equal(await receiver.count(),0);
  assert.equal(f.q.status().claims.length,0);
  assert.equal(f.q.receiverState(review.operation).receiver,undefined);
  const original=f.q.formalReviews().state(review.operation);
  assert.equal(original.terminal.result.status,'pass');
  assert.deepEqual([original.terminal.result.review.report,original.terminal.result.peerReview.report],reportTexts);
});

test('a missing original formal capture blocks the CLI receiver without starting a task',async t=>{
  const f=await formalFixture(t),review=await dualReview(t,f),receiver=await receive(f);
  const original=f.q.formalReviews().stage(review.operation,review.result.peerReviewKey).returned;
  const sha256=original.proof.originals['stdout.ndjson'].sha256;
  const db=new DatabaseSync(join(f.store,'queue.sqlite'));
  const saved=db.prepare('SELECT bytes FROM blobs WHERE hash=?').get(sha256)!;
  try{
    db.prepare('DELETE FROM blobs WHERE hash=?').run(sha256);
    await assert.rejects(receiver.run,/formal_delivery_reports_unavailable/);
    assert.equal(await receiver.count(),0);
    assert.equal(f.q.status().claims.length,0);
  }finally{
    db.prepare('INSERT INTO blobs VALUES (?,?)').run(sha256,saved.bytes!);
    db.close();
  }
  assert.deepEqual(f.q.formalReviews().state(review.operation).terminal.result.peerReview,review.result.peerReview);
});

test('a formal report differing from the bound terminal digest cannot enter the CLI receiver',async t=>{
  const f=await formalFixture(t),review=await dualReview(t,f),receiver=await receive(f);
  const read=FormalReviews.prototype.state;
  t.mock.method(FormalReviews.prototype,'state',function(this:FormalReviews,id:string){
    const original=read.call(this,id);
    const stages=original.stages as Array<ReturnType<FormalReviews['stage']>>;
    const peer=stages.find(stage=>stage.stage.key===review.result.peerReviewKey);
    if(id===review.operation&&peer)peer.returned.result.report.report+=' Wrong report for this terminal.';
    return original;
  });
  await assert.rejects(receiver.run,/formal_delivery_reports_unavailable/);
  assert.equal(await receiver.count(),0);
  assert.equal(f.q.status().claims.length,0);
});

test('qualified dual review reuses an applicable reception and allows managed dispatch',async t=>{
  const f=await formalFixture(t),receiver=await receive(f),first=await receiver.run(),review=await dualReview(t,f);
  assert.equal(review.phase,'pass');
  assert.equal(review.operation,first.operation);
  assert.equal((await receiver.run()).receiver.bindingHash,first.receiver.bindingHash);
  const managed=await merge(t,f,first.operation),prepared=await managed.prepare();
  assert.equal(prepared.merge.phase,'resources_pending');
  assert.equal(f.q.status().claims[0].operation,first.operation);
  const dispatched=await managed.run();
  assert.equal(dispatched.merge.phase,'exact_merge_result_verified',JSON.stringify(dispatched.merge));
  assert.equal(dispatched.newMergeCall,true);
  assert.equal((await managed.run()).newMergeCall,false);
  assert.equal(managed.publisher.requests.filter(r=>r.method==='PUT').length,1);
  assert.equal(await receiver.count(),1);
  assert.equal(f.q.status().claims.length,0);
});

test('the merge dispatch transaction observes a stop after the last live check',async t=>{
  const f=await formalFixture(t),review=await dualReview(t,f),receiver=await receive(f),received=await receiver.run();
  assert.equal(review.phase,'pass');
  const managed=await merge(t,f,received.operation),prepared=await managed.prepare();
  const original=MergeRecords.prototype.dispatch;
  const boundary=t.mock.method(MergeRecords.prototype,'dispatch',function(this:MergeRecords,...args:Parameters<typeof original>){
    f.q.formalReviews().stop(review.operation);
    return original.apply(this,args);
  });
  await assert.rejects(managed.run,/formal_delivery_review_required/);
  assert.equal(boundary.mock.callCount(),1);
  assert.equal(managed.publisher.requests.some(r=>r.method==='PUT'),false);
  const state=f.q.merges().status(received.operation);
  assert.equal(state.merge.phase,prepared.merge.phase);
  assert.deepEqual(state.merge.attempts,[]);
  assert.equal(f.q.status().claims[0].operation,received.operation);
  const closed=await mergeMain(['cancel-unstarted','--store',f.store,'--operation',received.operation]);
  assert.equal(closed.merge.phase,'cancelled_before_send');
  assert.equal(f.q.status().claims.length,0);
  assert.equal((await receiver.run()).receiver.bindingHash,received.receiver.bindingHash);
  assert.equal(await receiver.count(),1);
});

test('merges registered before a stop still send no input and recover the original unsent attempt',async t=>{
  const f=await formalFixture(t),review=await dualReview(t,f),receiver=await receive(f),received=await receiver.run();
  assert.equal(review.phase,'pass');
  const managed=await merge(t,f,received.operation);
  await managed.prepare();
  const original=MergeRecords.prototype.effect;
  t.mock.method(MergeRecords.prototype,'effect',function(this:MergeRecords,...args:Parameters<typeof original>){
    assert.equal(this.status(received.operation).merge.requestState,'registered_outcome_unknown');
    f.q.formalReviews().stop(review.operation);
    return original.apply(this,args);
  });
  await assert.rejects(managed.run,/formal_delivery_review_required/);
  assert.equal(managed.publisher.requests.some(r=>r.method==='PUT'),false);
  const read=await mergeMain(['recover-controller','--store',f.store,'--operation',received.operation]);
  assert.equal(read.merge.requestState,'known_not_sent');
  assert.equal(read.merge.attempts.length,1);
  await assert.rejects(managed.run,/formal_delivery_review_required/);
  assert.equal(managed.publisher.requests.some(r=>r.method==='PUT'),false);
  const closed=await mergeMain(['cancel-unstarted','--store',f.store,'--operation',received.operation]);
  assert.equal(closed.merge.phase,'cancelled_before_send');
  assert.equal(f.q.status().claims.length,0);
});

test('a stopped formal approval blocks a prepared managed merge resource claim',async t=>{
  const f=await formalFixture(t),review=await dualReview(t,f),receiver=await receive(f),received=await receiver.run();
  assert.equal(review.phase,'pass');
  const ledger=await ledgerFixture(t);
  f.q.resources().configure(Buffer.from(canonical(ledger.profile)));
  const managed=await merge(t,f,received.operation,ledger);
  await managed.prepare();
  const id=managed.binding.resourceRequests[0]!;
  assert.equal(f.q.resources().status(id).state,'prepared_not_sent');
  f.q.formalReviews().stop(review.operation);
  await assert.rejects(resourceAction(f.store,id,'claim','background'),/formal_delivery_review_required/);
  assert.equal(f.q.resources().status(id).claimAttempts,0);
  assert.equal(f.q.status().claims[0].operation,received.operation);
  await mergeMain(['cancel-unstarted','--store',f.store,'--operation',received.operation]);
  assert.equal(f.q.status().claims.length,0);
});

test('the receiver dispatch transaction observes a stop before the model receives input',async t=>{
  const f=await formalFixture(t),review=await dualReview(t,f),receiver=await receive(f);
  assert.equal(review.phase,'pass');
  const original=QueueStore.prototype.receiverEffect;
  const boundary=t.mock.method(QueueStore.prototype,'receiverEffect',function(this:QueueStore,...args:Parameters<typeof original>){
    f.q.formalReviews().stop(review.operation);
    return original.apply(this,args);
  });
  const blocked=await receiver.run();
  assert.equal(boundary.mock.callCount(),1);
  assert.equal(blocked.status,'receiver_unknown');
  assert.equal(blocked.reason,'formal_delivery_review_required');
  assert.equal(blocked.newTaskSent,false);
  assert.equal(await receiver.count(),0);
  assert.equal(f.q.receiverState(review.operation).receiver.phase,'reserved');
  const reopened=await receiverMain(['reconcile','--store',f.store,'--operation',review.operation]);
  assert.equal(reopened.newTaskSent,false);
  assert.equal(boundary.mock.callCount(),1);
  assert.equal(await receiver.count(),0);
});

test('a later evidence gap on the same head cannot fall back to the earlier pass',async t=>{
  const f=await formalFixture(t),pass=await dualReview(t,f);
  assert.equal(pass.phase,'pass');
  const receiver=await receive(f),received=await receiver.run(),managed=await merge(t,f,received.operation);
  const latest=await dualReview(t,f,{requestId:'later-review',gap:true});
  assert.equal(latest.phase,'needs_evidence');
  assert.equal(latest.candidate.H,pass.candidate.H);
  assert.notEqual(latest.operation,pass.operation);
  assert.equal(f.q.formalReviews().state(pass.operation).terminal.result.status,'pass');
  assert.equal(f.q.receiverState(received.operation).result.receiver.currentMaterialMatches,false);
  await assert.rejects((await receive(f)).run,/formal_delivery_review_required/);
  await assert.rejects(managed.prepare,/formal_delivery_review_required|queue_repair_source_no_longer_current/);
  const restored=await receiverMain(['reconcile','--store',f.store,'--operation',received.operation]);
  assert.equal(restored.receiver.bindingHash,received.receiver.bindingHash);
  assert.equal(await receiver.count(),1);
  assert.equal(managed.publisher.state().merges,0);
});

for(const change of ['packet','head','base','target','adoption','scope'] as const)test('formal delivery requires current coverage after '+change+' changes',async t=>{
  const f=await formalFixture(t),pass=await dualReview(t,f);
  assert.equal(pass.phase,'pass');
  const {H,B}=pass.candidate;
  const adopted=f.owner.a.inspectRecordedDecision(f.owner.scope.sha).proposal;
  assert.equal(adopted.kind,'adopt_scope');
  const scope=change==='adoption'||change==='scope'?await f.owner.adopt({...adopted,
    ...(change==='adoption'?{scopeVersion:'S2',previousAdoption:f.owner.scope.sha}:{scopeId:'new-scope',previousAdoption:null}),
    body:{...adopted.body,acceptance:['An explicit replacement acceptance obligation']}}):f.owner.scope;
  const current=await f.packet({H:change==='head'?await f.newHead():H,B:change==='base'?f.H:B,
    ...(change==='target'?{target:'changed-target'}:{}),...(change==='adoption'?{scopeVersion:'S2'}:{}),
    ...(change==='scope'?{scopeId:'new-scope'}:{})});
  const receiver=await receive(f,current.item,scope);
  await assert.rejects(receiver.run,/formal_delivery_review_required/);
  assert.equal(await receiver.count(),0);
  assert.equal(f.q.status().claims.length,0);
});

async function receptionHttpFixture(t:TestContext){
  const f=await formalFixture(t),remote=await sourceFixture(t,f.live.candidate.repository);
  const {H,B,target}=f.live.candidate;
  await remote.change({H,B,target});
  f.q.events().configure(Buffer.from(canonical(remote.profile)));
  const {sourceTick}=await import('../../src/event-tick.js');
  await sourceTick(f.store);
  const {authorization}=await reserve(f,'receive',f.item,f.owner.scope,[],false);
  const template=join(f.root,'http-receiver.json'),templateBytes=canonical({...JSON.parse(await readFile(join(f.root,'plan.json'),'utf8')),item:f.item});
  await writeFile(template,templateBytes);
  const catalog=canonical({schemaVersion:1,kind:'tongxu-formal-review-catalog',entries:[{...f.entry,workflowContract:'coding-loop-v2'}]});
  await writeFile(f.catalog,catalog);
  const receptions=join(f.root,'http-reception-controls.json'),receptionBytes=canonical({schemaVersion:1,kind:'tongxu-reception-controls',
    entries:[{id:'explicit-receiver',source:f.entry.source,template:{path:template,sha256:hash(templateBytes)},authorization,budgets:[]}]});
  await writeFile(receptions,receptionBytes);
  const plan=join(f.root,'http-workbench.json'),definition={schemaVersion:1,kind:'tongxu-controlled-workbench',title:'Explicit fixture',goal:'Review admission',
    sources:f.sources.map(s=>({...s,title:'Fixture PR'})),formalReview:{path:f.catalog,sha256:hash(catalog)},
    receptionControls:{path:receptions,sha256:hash(receptionBytes)}};
  await writeFile(plan,canonical(definition));
  return {f,remote,definition,plan,H,B,target};
}

test('the normal reception HTTP action recognizes a configured dual workflow before its first review',async t=>{
  const {f,plan}=await receptionHttpFixture(t);
  const app=await startWorkbench(plan);
  t.after(()=>app.close());
  const url=new URL(app.url),headers={Authorization:'Bearer '+url.hash.slice(1),Origin:url.origin,'Content-Type':'application/json'};
  const expectedPacket=f.q.formalReviews().currentSource(f.item).packet;
  const response=await fetch(url.origin+'/api/reception/explicit-receiver/start',{method:'POST',headers,body:canonical({expectedPacket})});
  assert.equal(response.status,202,await response.text());
  const deadline=Date.now()+5000;
  let reception;
  do{
    const page=await (await fetch(url.origin+'/api/state',{headers})).json() as {receptions:Array<{controllerActive:boolean;problem:string;phase:string}>};
    reception=page.receptions[0]!;
    if(!reception.controllerActive)break;
    await new Promise(r=>setTimeout(r,25));
  }while(Date.now()<deadline);
  assert.equal(reception.problem,'formal_delivery_review_required');
  assert.equal(reception.phase,'not_started');
  assert.equal(await f.count(),0);
  assert.equal(f.q.status().claims.length,0);
});

test('ordinary project reception isolates an offline same-repository PR by its exact recorded identity',async t=>{
  const {f,definition,plan,B,target}=await receptionHttpFixture(t),candidate=f.live.candidate,account={id:7,login:'fixture'},
    repository={id:99,nodeId:'R_FIXTURE',full_name:candidate.repository,description:'Reception fixture',private:true,archived:false,
      defaultBranchRef:{name:target,target:{oid:B}},updated_at:new Date().toISOString()};
  const duplicate=await receiverFixture(t),fixtureSource={id:'other-source',title:'Other origin',store:join(f.root,'offline'),item:f.item};
  for(const mode of ['other-pr','same-store-other-pr','same-store-same-pr','same-store-possible-match','possible-match','selected-unavailable','same-pr','two-readable'] as const){
    const isolated=mode==='other-pr'||mode==='same-store-other-pr';
    const otherSource=mode.startsWith('same-store-')?{...fixtureSource,store:f.store,item:hash('unavailable item in the selected queue')}:fixtureSource;
    const other=mode.endsWith('possible-match')?otherSource:mode==='two-readable'?{...fixtureSource,store:duplicate.store,item:duplicate.item}:
      {...otherSource,formalPR:{repository:candidate.repository,pr:mode.endsWith('same-pr')?candidate.pr:candidate.pr+1}};
    const source=definition.sources[0]!;
    let formalReview=definition.formalReview;
    if(mode==='two-readable'){
      const path=join(f.root,'overlapping-formal-catalog.json');
      const entries=JSON.parse(await readFile(definition.formalReview.path,'utf8')).entries;
      const bytes=canonical({schemaVersion:1,kind:'tongxu-formal-review-catalog',entries:[...entries,
        {...entries[0],id:'second-review-source',source:other.id}]});
      await writeFile(path,bytes);formalReview={path,sha256:hash(bytes)};
    }
    let receptionControls=definition.receptionControls;
    if(isolated){
      const path=join(f.root,'reception-with-offline.json'),catalog=JSON.parse(await readFile(receptionControls.path,'utf8'));
      const bytes=canonical({...catalog,entries:[...catalog.entries,{...catalog.entries[0],id:'offline-receiver',source:other.id,
        template:{path:join(other.store,'unavailable-receive.json'),sha256:'a'.repeat(64)}}]});
      await writeFile(path,bytes);receptionControls={path,sha256:hash(bytes)};
    }
    await writeFile(plan,canonical({...definition,formalReview,receptionControls,githubProjects:true,
      ...(isolated?{eventPolling:[{source:other.id,profileSha256:'a'.repeat(64),maxTicks:1}]}:{}),
      sources:[mode==='selected-unavailable'?{...source,store:join(f.root,'selected-offline'),
      formalPR:{repository:candidate.repository,pr:candidate.pr}}:source,other]}));
    const app=await startWorkbench(plan,undefined,{githubReader:async()=>({query:async op=>({status:200,headers:{},provenance:'local fixture',
      body:JSON.stringify({data:op==='projects'?{account:{...account,projects:{nodes:[repository],pageInfo:{hasNextPage:false,endCursor:null}}}}:{account,repository}})})})});
    try{
      const url=new URL(app.url),headers={Authorization:'Bearer '+url.hash.slice(1),Origin:url.origin,'Content-Type':'application/json',
        'X-Tongxu-Account':String(account.id),'X-Tongxu-Project':String(repository.id)};
      const projects=await fetch(url.origin+'/api/github/projects',{headers});assert.equal(projects.status,200,await projects.text());
      const expectedPacket=f.q.formalReviews().currentSource(f.item).packet;
      const post=(action:string,body:unknown)=>fetch(url.origin+'/api/reception/explicit-receiver/'+action,{method:'POST',headers,body:canonical(body)});
      const check=await post('check',{}),checked=await check.json() as any;
      assert.equal(check.status,isolated?200:503,JSON.stringify({mode,checked}));
      if(isolated){
        assert.equal(checked.newModelInputs,0);
        const offline=await fetch(url.origin+'/api/reception/offline-receiver/check',{method:'POST',headers,body:'{}'});
        assert.equal(offline.status,503);
        assert.equal((await offline.json() as any).error,'workbench_project_sources_unknown');
        const start=await post('start',{expectedPacket});assert.equal(start.status,202,await start.text());
        for(let i=0;;i++){
          const state=await (await fetch(url.origin+'/api/state',{headers})).json() as any;
          const received=state.receptions.find((x:any)=>x.id==='explicit-receiver');
          if(!received.controllerActive){assert.equal(received.problem,'formal_delivery_review_required');break;}
          if(i>=80)assert.fail('reception controller did not finish');
          await delay(25);
        }
      }else{
        const expected=mode==='two-readable'?'formal_delivery_source_ambiguous':'workbench_project_sources_unknown';
        assert.equal(checked.error,expected,mode);
        const start=await post('start',{expectedPacket});assert.equal(start.status,503);
        assert.equal((await start.json() as any).error,expected,mode);
      }
    }finally{await app.close();}
  }
  assert.equal(await f.count(),0);
});

for(const polling of [false,true])test('the normal workbench isolates a corrupt composition report in the same queue while a selected corrupt report blocks'+(polling?' with timed source checks':''),async t=>{
  const {f,remote,definition,plan,H,B,target}=await receptionHttpFixture(t);
  const docker=await dockerProtocolFixture(t),repo=f.live.candidate.repository;
  const heads=[H,await f.newHead()],snapshots=[];
  const at=new Date().toISOString(),context=join(f.root,'isolated-composition-context.json');
  await writeFile(context,canonical(f.q.formalReviews().currentSource(f.item).context));
  for(const [index,head] of heads.entries()){
    const pr=91+index,path=join(f.root,'isolated-member-'+pr);
    const snapshot=await Snapshot.create(path,repo,pr,[],[]);
    snapshot.manifest.candidate={repository:repo,pr,H:head,B,mergeBase:B,targetRef:target,observedAt:at};
    await snapshot.artifact(Buffer.from('Fixture unrelated composition member '+pr),{kind:'pr',round:1,retrievedAt:at,provenance:'local_fixture',status:200});
    snapshot.manifest.rounds.push({number:1,startedAt:at,finishedAt:at,coverage:{},sources:[],notes:[],gaps:[],limitations:['fixture'],current:true});
    await snapshot.save();await snapshot.close();snapshots.push(path);
  }
  const verification=join(f.root,'isolated-composition-verification'),testPlan=join(f.root,'isolated-composition-tests.json');
  await writeFile(testPlan,canonical({schemaVersion:2,executor:docker.config,tools:[{id:'unrelated-check',argv:[docker.config.node,'-e',''],timeoutMs:10000}]}));
  const tested=await verify({snapshots,objects:f.entry.objects,output:verification,plan:testPlan});
  assert.equal(tested.exit,0,JSON.stringify(tested.report.gaps));
  const packet=await readPacket(snapshots[1]!,verification,context,snapshots),{item}=f.q.import(packet);
  assert.deepEqual(packet.summary.composition?.subject.members.map(member=>member.candidate.pr),[91,92]);
  const other={id:'other-composition',title:'Unrelated combined work',item,store:f.store};
  const peer=await additionalFixture(t,'kimi'),account={id:7,login:'fixture'};
  const repository={id:remote.profile.repositoryId,nodeId:'R_SELECTED',full_name:repo,description:'Isolated same-queue work',private:true,archived:false,
    defaultBranchRef:{name:target,target:{oid:B}},updated_at:at};
  const issue=f.live.issue;
  await remote.change({related:{[`repos/${repo}/issues/${issue.number}`]:{...issue,html_url:issue.url}}});
  const catalog=JSON.parse(await readFile(definition.receptionControls.path,'utf8')),catalogPath=join(f.root,'shared-reception-catalog.json');
  const catalogBytes=canonical({...catalog,entries:[...catalog.entries,{id:'bad-composition',source:other.id,
    compositionReview:{scopeIssue:f.entry.issue.number,config:f.entry.config,workflowRevision:firstCodingWorkflowRevision,
      peer:{tool:'kimi',executable:peer.binary,model:'fixture/model',effort:'future-depth'},budgets:[]}}]});
  await writeFile(catalogPath,catalogBytes);
  await writeFile(plan,canonical({...definition,sources:[...definition.sources,other],githubProjects:true,
    ...(polling?{eventPolling:[{source:f.entry.source,profileSha256:hash(canonical(remote.profile)),maxTicks:1}]}:{}),
    aiSettings:{root:join(f.root,'ai-settings'),configured:[{tool:'kimi',path:peer.binary}],disabledMcpServers:[]},
    receptionControls:{path:catalogPath,sha256:hash(catalogBytes)}}));
  const db=new DatabaseSync(join(f.store,'queue.sqlite'));
  const record=db.prepare('SELECT p.report_hash AS hash,b.bytes FROM items i JOIN packets p ON i.current_packet=p.id JOIN blobs b ON b.hash=p.report_hash WHERE i.id=?').get(item) as {hash:string;bytes:Uint8Array};
  const change=db.prepare('UPDATE blobs SET bytes=? WHERE hash=?');
  change.run(Buffer.from('{}'),record.hash);
  t.after(()=>db.close());
  assert.throws(()=>f.q.status(),/stored_evidence_hash_mismatch/);
  const app=await startWorkbench(plan,undefined,{
    githubReader:async()=>({query:async op=>({status:200,headers:{},provenance:'local protocol fixture',
      body:JSON.stringify({data:op==='projects'?{account:{...account,projects:{nodes:[repository],pageInfo:{hasNextPage:false,endCursor:null}}}}:{account,repository}})})}),
    aiProbe:async(tool,path,directory)=>({id:hash(path),tool,path,version:'fixture',available:path===peer.binary,reason:null,authentication:'subscription',
      models:[{id:'fixture/model',name:'Protocol fixture',description:'Fixture',resolvedId:null,efforts:['future-depth'],defaultEffort:'future-depth',isDefault:true}],
      observedAt:at,capabilities:{readonlyMessages:true,scopedTools:false,ownedControl:false,impactReports:tool==='kimi'},evidence:directory})
  });
  try{
    const url=new URL(app.url),headers={Authorization:'Bearer '+url.hash.slice(1),Origin:url.origin,'Content-Type':'application/json',
      'X-Tongxu-Account':String(account.id),'X-Tongxu-Project':String(repository.id)};
    const request=async(path:string,body?:unknown,status=200)=>{
      const response=await fetch(url.origin+path,body===undefined?{headers}:{method:'POST',headers,body:canonical(body)});
      const value=await response.json() as any;assert.equal(response.status,status,JSON.stringify(value));return value;
    };
    await request('/api/github/projects');
    const state=()=>request('/api/state');
    if(polling){
      const deadline=Date.now()+5000;
      for(;;){
        const tick=(await state()).sourcePolling?.[0];
        if(tick?.checksFinished===1){assert.deepEqual(tick.prs,remote.profile.prs);assert.equal(tick.lastError,null);break;}
        if(Date.now()>deadline)assert.fail(JSON.stringify(tick));
        await delay(30);
      }
    }
    const selected=(await state()).tasks;
    assert.equal(selected.find((task:any)=>task.id===f.entry.source).available,true);
    assert.equal(selected.find((task:any)=>task.id===other.id).available,false);
    assert.equal((await request('/api/reception/explicit-receiver/check',{})).newModelInputs,0);
    assert.equal((await request('/api/reception/bad-composition/check',{},503)).error,'stored_evidence_hash_mismatch');
    const expectedPacket=f.q.formalReviews().currentSource(f.item).packet;
    await request('/api/reception/explicit-receiver/start',{expectedPacket},202);
    const deadline=Date.now()+5000;
    for(;;){
      const reception=(await state()).receptions.find((row:any)=>row.id==='explicit-receiver');
      if(!reception.controllerActive){assert.equal(reception.problem,'formal_delivery_review_required');break;}
      if(Date.now()>deadline)assert.fail(JSON.stringify(reception));
      await delay(30);
    }
    assert.equal(await f.count(),0);
    await request('/api/ai-settings/scan',{});
    await request('/api/ai-settings/role',{revision:0,role:'verifier_impact',choice:{providerId:hash(peer.binary),model:'fixture/model',effort:'future-depth'}});
    const formal=await request('/api/formal-review/'+f.entry.id+'/prepare',{requestId:'selected-with-unrelated-damaged-report'});
    const source=f.q.formalReviews().state(formal.operation).request.material.sourceEvidence;
    assert.equal(source.source,'original_registered_source_get');
    assert.deepEqual(source.candidateMaterial.map((candidate:any)=>candidate.item),[f.item]);
    assert.equal((await f.calls()).length,0);
  }finally{await app.close();change.run(record.bytes,record.hash);}
});

for(const split of [false,true])test('a reviewed member cannot authorize reception of the separately tested ordered composition'+(split?' from another configured queue':''),async t=>{
  const source=await formalFixture(t),review=await dualReview(t,source),docker=await dockerProtocolFixture(t);
  assert.equal(review.phase,'pass');
  const {H,B,repository,target}=source.live.candidate;
  const f=split?await formalFixture(t,'pass',false,false,{workspace:source.entry.objects,H,B,issue:source.live.issue}):source;
  if(split)await registerSplitDelivery(source,f);
  const newH=await f.newHead(),now=new Date().toISOString(),snapshots=[];
  for(const [i,head] of [H,newH].entries()){
    const path=join(f.root,'delivery-member-'+i),snapshot=await Snapshot.create(path,repository,i+1,[],[]);
    snapshot.manifest.candidate={repository,pr:i+1,H:head,B,mergeBase:B,targetRef:target,observedAt:now};
    await snapshot.artifact(Buffer.from('Explicit delivery composition '+i),{kind:'pr',round:1,retrievedAt:now,provenance:'local_fixture',status:200});
    snapshot.manifest.rounds.push({number:1,startedAt:now,finishedAt:now,coverage:{},sources:[],notes:[],gaps:[],limitations:['fixture'],current:true});
    await snapshot.save();
    await snapshot.close();
    snapshots.push(path);
  }
  const verification=join(f.root,'delivery-composition-verification'),context=join(f.root,'delivery-composition-context.json'),plan=join(f.root,'delivery-composition-tests.json');
  await writeFile(context,canonical(f.q.formalReviews().currentSource(f.item).context));
  await writeFile(plan,canonical({schemaVersion:2,executor:docker.config,tools:[
    {id:'combined-check',argv:[docker.config.node,'-e',
      "require('node:assert').match(require('node:fs').readFileSync('sample.js','utf8'),/export const value=/)"],timeoutMs:10000}
  ]}));
  const run=await verify({snapshots,objects:f.entry.objects,output:verification,plan});
  assert.equal(run.exit,0,JSON.stringify(run.report.gaps));
  const packet=await readPacket(snapshots[1]!,verification,context,snapshots),composition=packet.summary.composition!;
  assert.equal(packet.summary.evidenceComplete,true);
  assert.equal(composition.subject.members[0]!.candidate.H,review.candidate.H);
  const {item}=f.q.import(packet),{intent}=await reserve(f,'receive',item);
  const path=join(f.root,'delivery-composition-receiver.json');
  await writeFile(path,canonical({...JSON.parse(await readFile(join(f.root,'plan.json'),'utf8')),schemaVersion:2,item,sourcePaths:[],
    memberSources:composition.subject.members.map(m=>({index:m.index,manifestHash:m.manifestHash,sourcePaths:['sample.js']})),
    governance:{authorityIntent:intent,resourceRequests:[]}}));
  await assert.rejects(receiverMain(['run','--plan',path]),/formal_delivery_review_required/);
  assert.equal(await f.count(),0);
  assert.equal(f.q.status().claims.length,0);
});

async function orderedFormalReception(t:TestContext,split:boolean,change:'stacked'|'stacked-observed'|'stacked-parent-behavior'|'separate'|'overwrite'|'disjoint'|'disjoint-config'|'disjoint-behavior'='stacked',groupSources=false,ordinary?:Parameters<CompositionMemberProbe>[0],paged=false){
  let initial:Fixture;
  if(ordinary){
    const queue=await QueueStore.open(ordinary.store);
    try{
      initial=await formalFixture(t,'pass',false,false,{...ordinary,mirror:queue});
      queue.enableTaskLinks();
      const request=join(initial.root,'link-original-work.json');
      await writeFile(request,canonical({schemaVersion:1,kind:'tongxu-task-candidate-link',task:ordinary.task,
        candidateItem:initial.item,source:'Normal task link for the exact ordinary candidate.'}));
      const linked=await linkTaskCandidate(ordinary.store,request);
      assert.deepEqual([linked.current,linked.H,linked.B,linked.target],[true,ordinary.H,ordinary.B,ordinary.target]);
    }finally{queue.close();}
  }else initial=await formalFixture(t);
  const issueA=initial.live.issue;
  const stacked=change.startsWith('stacked');
  const structured=change==='disjoint'||change==='disjoint-behavior'||stacked&&change!=='stacked';
  const scopedBehavior:ScopeBody|undefined=structured?{
    goals:['Expose each independent reference through the catalog API.'],
    nonGoals:['No authorization for deployment or production mode changes.'],
    preserve:['Existing catalog availability.'],
    acceptance:['Read the ordinary catalog API for both references and the operating mode on the original baseline, every member and every tested prefix. Verify their values and observable effects.'],
    constraints:['Use the registered Docker plan with its fixed client request and declared result cases.']
  }:undefined;
  let first=initial,objects=initial.entry.objects;
  const git=(...args:string[])=>execFileSync('/usr/bin/git',['-c','core.hooksPath=/dev/null','-C',objects,...args],{encoding:'utf8'});
  const commit=(message:string)=>{
    git('add','--all');git('-c','user.name=fixture','-c','user.email=fixture@local','commit','-m',message);
    return git('rev-parse','HEAD').trim();
  };
  if(structured||change==='disjoint-config'){
    if(structured){
      await writeFile(join(objects,'sample.js'),`import {existsSync,readFileSync} from 'node:fs';
export function catalog(){
  const names=['A notes.txt','B 说明.txt'];
  const entries=names.map(path=>existsSync(path)?readFileSync(path,'utf8'):null);
  const mode=${change==='disjoint-behavior'?"entries.every(Boolean)?'enabled':'disabled'":"'disabled'"};
  return {mode,entries};
}
`);
      commit('define the existing reference catalog behavior');
    }
    const B=git('rev-parse','HEAD').trim();
    await writeFile(join(objects,'A notes.txt'),'First reviewed reference.\n');
    if(paged)await writeFile(join(objects,'A reference.txt'),'A managed reference text\n'.repeat(25000));
    const H=commit('add first independent reference');
    first=await formalFixture(t,'pass',false,false,{workspace:objects,H,B,issue:structured?
      {...issueA,body:'Expose the first reference through the catalog while preserving the disabled operating mode.'}:issueA,scopeBody:scopedBehavior});
    objects=first.entry.objects;
    if(!stacked)git('checkout','--detach',B);
  }
  const {B,H,repository,target}=first.live.candidate;
  if(change==='separate'){
    git('checkout','--detach',B);
    for(const name of ['AGENTS.md','SOP.md','test.mjs'])await writeFile(join(objects,name),git('show',H+':'+name));
  }
  if(change==='overwrite')await writeFile(join(objects,'sample.js'),'export const value=3;\n');
  if(structured)await writeFile(join(objects,'B 说明.txt'),'Second reviewed reference.\n');
  else await writeFile(join(objects,'second-feature.json'),canonical({enabled:true,source:'sample.js'}));
  if(paged)await writeFile(join(objects,'B reference.txt'),'B managed reference text\n'.repeat(25000));
  const H2=commit('second reviewed PR'),issue={number:73,body:structured?'Expose the second reference through the catalog while preserving the disabled operating mode.':'Enable the second scoped feature after testing.',url:`https://github.com/${repository}/issues/73`};
  const secondFixture=await formalFixture(t,'pass',false,false,{workspace:objects,H:H2,B,target,pr:2,issue,scopeBody:scopedBehavior,...(split?{}:{mirror:first.q})});
  const second:Fixture={...secondFixture,q:split?secondFixture.q:first.q,store:split?secondFixture.store:first.store,
    owner:split?secondFixture.owner:first.owner,entry:{...secondFixture.entry,id:'formal-second',source:'second-pr',
      authorization:split?secondFixture.entry.authorization:first.entry.authorization},
    sources:[{id:'second-pr',store:split?secondFixture.store:first.store,item:secondFixture.item}]};
  t.after(()=>second.controls.drain());
  const reports:[string,string][]=[['A correctness full original','A impact full original'],['B correctness full original','B impact full original']];
  const remote=split?await sourceFixture(t,repository):null,remoteB=groupSources?await sourceFixture(t,repository,true,2):null;
  const originalBody='Original scoped member discussion';
  if(remote){
    const {issue}=first.live;
    if(groupSources)remote.profile.pollIntervalMs=10000;
    await remote.change({H,B,target,body:originalBody,
      related:{[`repos/${repository}/issues/${issue.number}`]:{number:issue.number,body:issue.body,html_url:issue.url}}});
    first.q.events().configure(Buffer.from(canonical(remote.profile)));
  }
  if(remoteB){
    remoteB.profile.pollIntervalMs=10000;
    await remoteB.change({H:H2,B,target,body:originalBody,
      related:{[`repos/${repository}/issues/${issue.number}`]:{number:issue.number,body:issue.body,html_url:issue.url}}});
    second.q.events().configure(Buffer.from(canonical(remoteB.profile)));
  }
  const snapshots=[join(first.root,'snapshot-2'),join(second.root,'snapshot-2')];
  const executor=JSON.parse(await readFile(process.env.TONGXU_TEST_DOCKER_CONFIG!,'utf8'));
  const tests=join(first.root,'ordered-formal-tests.json');
  const commonCheck="const fs=require('node:fs'),assert=require('node:assert');if(fs.existsSync('second-feature.json')) assert.equal(JSON.parse(fs.readFileSync('second-feature.json')).enabled,true); for(const [file,text] of [['A notes.txt','First reviewed reference.\\n'],['B 说明.txt','Second reviewed reference.\\n']]) if(fs.existsSync(file)){assert.equal(fs.readFileSync(file,'utf8'),text);console.log(file)}";
  const catalogCheck=`const fs=require('node:fs');
import('./sample.js').then(({catalog})=>{
  const {entries,mode:catalogMode}=catalog();
  const mode=${change==='stacked-parent-behavior'? `
    (()=>{const [head,parent]=require('node:child_process').execFileSync('/usr/bin/git',['rev-list','--parents','-1','HEAD'],{encoding:'utf8'}).trim().split(' ');
      return head===${JSON.stringify(B)}||parent===${JSON.stringify(B)}?'standard':'new-route';})()`:'catalogMode'};
  console.log('runtime='+mode);
  const samples=[['operating-mode',mode],['first-reference',entries[0]],['second-reference',entries[1]]]
    .map(([id,content])=>({id,content,status:'ok',identity:id,source:'catalog()',sideEffects:[]}));
  fs.writeFileSync(process.env.TONGXU_RESULT_FILE,JSON.stringify({samples}));
}).catch(error=>{console.error(error);process.exitCode=1;});`;
  const registered=canonical({schemaVersion:2,executor,tools:[{id:'registered-combination-check',
    argv:[executor.node,'-e',structured?catalogCheck:commonCheck],timeoutMs:15000,
    ...(structured?{expectedSampleIds:['operating-mode','first-reference','second-reference']}: {})}],
    ...(structured?{compositionCoverage:{scopeBodySha256:first.owner.request.scopeBodySha256}}:{})});
  await writeFile(tests,registered);
  const standalone=structured||stacked?await Promise.all([first,second].map(async (member,index)=>{
    const output=join(member.root,'reviewed-standalone-verification'),snapshot=snapshots[index]!;
    const result=await verify({snapshots:[snapshot],objects,output,plan:tests});
    assert.equal(result.exit,0,JSON.stringify(result.report.gaps));
    const packet=await readPacket(snapshot,output,join(member.root,'context-2.json'));
    assert.equal(packet.summary.evidenceComplete,true,JSON.stringify(packet.summary.gaps));
    const imported=member.q.import(packet);
    assert.equal(imported.item,member.item);
    assert.equal(member.q.formalReviews().currentSource(member.item).packet,imported.packet);
    member.entry.repair={...member.entry.repair,testPlan:tests,testPlanSha256:hash(registered)};
    return {packet,report:result.report,output};
  })):[];
  const reviewA=await dualReview(t,first,{reportTexts:reports[0]!,registeredSource:!!remote}),
    reviewB=await dualReview(t,second,{reportTexts:reports[1]!,registeredSource:!!remoteB});
  assert.deepEqual([reviewA.phase,reviewB.phase],['pass','pass']);
  const delivery=split?await formalFixture(t,'pass',false,false,{workspace:objects,H:H2,B,target,pr:2,issue,scopeBody:scopedBehavior}):first;
  const scope=delivery.q.formalReviews().currentSource(delivery.item).context;
  const sources=[...first.sources,...second.sources,...(split?[{id:'delivery',store:delivery.store,item:delivery.item}]:[])]
    .map(source=>({...source,title:source.id}));
  const catalog=join(delivery.root,'ordered-formal-catalog.json'),plan=join(delivery.root,'ordered-formal-workbench.json');
  const catalogBytes=canonical({schemaVersion:1,kind:'tongxu-formal-review-catalog',
    entries:[first,second].map(f=>({...f.entry,workflowContract:'coding-loop-v2'}))});
  await writeFile(catalog,catalogBytes);
  await writeFile(plan,canonical({schemaVersion:1,kind:'tongxu-controlled-workbench',title:'Reviewed ordered members',
    goal:'Read two exact formal originals for independently tested composition',sources,formalReview:{path:catalog,sha256:hash(catalogBytes)},
    ...(ordinary?{githubProjects:true,projectWork:ordinary.projectWork,projectSecretary:{root:join(delivery.root,'chat'),
      codexExecutable:delivery.n.config.codexExecutable,disabledMcpServers:[],allowedInstructionSources:[],
      timeoutMs:30000,billing:'existing_subscription_only',executionKind:'fixture'}}:{})}));
  const app=await startWorkbench(plan,undefined,{formalSourceReader:async entry=>entry.id===first.entry.id?first.live:second.live});
  await app.close();

  const context=join(delivery.root,'ordered-formal-context.json');
  await writeFile(context,canonical(scope));
  const makeComposition=async(label:string,ordered:string[],verificationPlan=tests)=>{
    const verification=join(delivery.root,label+'-verification');
    const run=await verify({snapshots:ordered,objects,output:verification,plan:verificationPlan});
    assert.equal(run.exit,0,JSON.stringify(run.report.gaps));
    const packet=await readPacket(ordered.at(-1)!,verification,context,ordered),composition=packet.summary.composition!;
    assert.equal(packet.summary.evidenceComplete,true);
    const importPlan=join(delivery.root,label+'-import.json');
    await writeFile(importPlan,canonical({schemaVersion:1,kind:'tongxu-composition-import',store:delivery.store,snapshots:ordered,verification,context}));
    const {item,packet:packetId}=JSON.parse(execFileSync(process.execPath,[fileURLToPath(new URL('../../src/composition-cli.js',import.meta.url)),'import','--plan',importPlan],{encoding:'utf8'}));
    const {intent}=await reserve(delivery,'receive',item),path=join(delivery.root,label+'-receiver.json');
    const memberSources=composition.subject.members.map(m=>({index:m.index,manifestHash:m.manifestHash,sourcePaths:['sample.js']}));
    const receiver:ReceiverPlan={...JSON.parse(await readFile(join(delivery.root,'plan.json'),'utf8')),schemaVersion:2,objects,item,sourcePaths:[],
      memberSources,
      governance:{authorityIntent:intent,resourceRequests:[]}};
    await writeFile(path,canonical(receiver));
    return {path,receiver,memberSources,packet,packetId,composition,report:run.report,verification,item,run:async()=>{
      if(remote)await sourceTick(first.store);
      if(remoteB)await sourceTick(second.store);
      return receiverMain(['run','--plan',path]);
    }};
  };
  const advanceSecond=async()=>{
    await writeFile(join(objects,'second-feature.json'),canonical({enabled:false,source:'sample.js'}));
    git('add','--all');git('-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','new head after review');
    const newer=git('rev-parse','HEAD').trim();
    execFileSync('/usr/bin/git',['-C',secondFixture.entry.objects,'fetch','--no-tags',objects,newer]);
    return secondFixture.packet({pr:2,H:newer,B,sourceAt:new Date().toISOString(),...(split?{}:{mirror:first.q})});
  };
  return {first,second,delivery,reviewA,reviewB,reports,snapshots,makeComposition,advanceSecond,git,H2,remote,remoteB,originalBody,tests,standalone,catalog,plan};
}

const realCompositionDocker={skip:!process.env.TONGXU_TEST_DOCKER_CONFIG,timeout:240000};

test('a native receiver inspects the verified composition tree instead of the final member checkout',realCompositionDocker,async t=>{
  const f=await orderedFormalReception(t,false),group=await f.makeComposition('native-ordered-reception',f.snapshots);
  const original=f.delivery.q.formalReceptionReview(group.item,group.packetId,'fixture');
  assert.ok(original&&'composition' in original);
  const {testedHead,testedTree,workflowRevision}=original.composition;
  assert.notEqual(testedHead,f.H2);
  const native=await additionalFixture(t,'kimi','complete','receiver'),code=await readFile(native.binary,'utf8');
  await writeFile(native.binary,code
    .replace("envelope=JSON.parse(responseKind==='message'?input:input.slice(input.lastIndexOf('\\n')+1))",
      'context=JSON.parse(input),envelope=context.taskAndEvidence')
    .replace('let output;',`if(!fs.existsSync('sample.js')||context.rolePolicy.source!=='adopted_workflow'||envelope.data.formalCompositionReview.reports.length!==2)throw Error('native_composition_reception_material_missing');let output;`));
  const workflowPrompt=(await readCodingWorkflowRevision(workflowRevision)).prompt('integration_acceptance');
  const project={account:7,repository:1,nodeId:'R_1'},now=new Date().toISOString();
  const plan:ReceiverPlan={...group.receiver,nativeProject:true,workflowRevision,workflowPrompt,
    billing:{...group.receiver.billing,providers:['kimi']},ai:{revision:0,
      scope:{account:{id:project.account},repository:{id:project.repository,nodeId:project.nodeId,fullName:group.composition.subject.repository}},
      roles:{receiver:{role:'receiver',tool:'kimi',executable:native.binary,model:'fixture/model-next',effort:'future-depth',
        resolvedModel:null,settingsRevision:0,project,catalogObservedAt:now}}}};
  const path=join(f.delivery.root,'native-ordered-reception-explicit.json');await writeFile(path,canonical(plan));
  const result=await runReception(path);
  assert.equal(result.receiver?.judgment.verdict,'ACCEPT_WITHIN_SCOPE',JSON.stringify(result.reason));
  const state=f.delivery.q.receiverState(result.operation),workspace=join(state.receiver.directory,'native-worktree');
  assert.equal(await gitReadOnly(workspace,['rev-parse','HEAD']),testedHead);
  assert.equal(await gitReadOnly(workspace,['rev-parse','HEAD^{tree}']),testedTree);
  assert.equal(result.receiver.judgment.consumedFormalComposition,hash(canonical(original.composition)));
  assert.equal((await runReception(path)).receiver.bindingHash,result.receiver.bindingHash);
  assert.equal((await native.calls()).length,1);
});

test('an actual integration PR uses its own formal reports for reception and managed merge preparation',realCompositionDocker,async t=>{
  let drain=async()=>{};
  t.after(()=>drain());
  const f=await orderedFormalReception(t,true,'disjoint-behavior',true),d=f.delivery,q=d.q;
  const group=await f.makeComposition('group-for-final-pr',f.snapshots),current=q.formalReviews().currentSource(group.item);
  const begun=q.begin(group.item,'form-the-integrated-pr');assert.ok(begun.operation);
  q.evaluate(begun.operation);
  const adoption=d.owner.scope,scope=d.owner.a.inspectRecordedDecision(adoption.sha).proposal;
  const action:ActionRequest={schemaVersion:1,scopeId:current.context.scope.id,scopeVersion:current.context.scope.version,
    scopeBodySha256:scopeBodyHash(scope.body),repository:current.candidate.repository,target:current.candidate.targetRef,
    action:'test',item:group.item,candidate:{H:current.candidate.H,B:current.candidate.B,subjectSha256:group.composition.sha256},paths:[],resourceRefs:[]};
  const grant=await d.owner.adopt({kind:'confirm_action',adoption:adoption.sha,performerRole:'background',request:action,expiresAt:new Date(Date.now()+3600000).toISOString()});
  const authorityIntent='fixture-integrate-final',id='own-reviewed-final-pr';
  d.owner.a.reserveAction(authorityIntent,action,'background',grant.sha,[adoption.observation,grant.observation]);
  const requestPath=join(d.root,'produce-formal-integration.json');
  await writeFile(requestPath,canonical({schemaVersion:1,kind:'tongxu-minimal-integration',id,operation:begun.operation,
    subjectSha256:group.composition.sha256,scopeSha256:hash(canonical(current.context.scope)),arrangementSha256:hash(canonical(current.context.arrangement)),
    objects:f.first.entry.objects,selectionReason:'The combined behavior requires its own candidate review.',source:'Explicit controlled Git integration fixture.',authorityIntent}));
  const integration=async(command:string,path:string)=>{
    const cli=fileURLToPath(new URL('../../src/integration-cli.js',import.meta.url));
    const {stdout}=await promisify(execFile)(process.execPath,[cli,command,'--store',d.store,'--request',path],{timeout:120000});
    return JSON.parse(stdout);
  };
  const produced=await integration('run',requestPath);assert.equal(produced.phase,'produced',JSON.stringify(produced));
  const {H,B,T,target,repository}=produced.result!.candidate,pr=99;
  const issue={number:75,body:'Review the composed reference behavior on the exact new integration PR.',url:`https://github.com/${repository}/issues/75`};
  const original=await formalFixture(t,'pass',false,false,{workspace:join(produced.directory,'candidate.git'),H,B,target,pr,issue,mirror:q});
  const final:Fixture={...original,q,store:d.store,owner:d.owner,
    entry:{...original.entry,id:'final-integration-pr',source:'integration-pr',authorization:d.entry.authorization,
      repair:{...original.entry.repair,testPlan:f.tests,testPlanSha256:hash(await readFile(f.tests))}},
    sources:[{id:'integration-pr',store:d.store,item:original.item}]};
  t.after(()=>final.controls.drain());
  const snapshot=join(original.root,'snapshot-2'),output=join(d.root,'verified-final-pr');
  const run=await verify({snapshots:[snapshot],objects:original.entry.objects,output,plan:f.tests});
  assert.equal(run.exit,0,JSON.stringify(run.report.gaps));
  const packet=await readPacket(snapshot,output,join(original.root,'context-2.json')),imported=q.import(packet);
  assert.equal(packet.summary.tree,T);assert.equal(imported.item,final.item);
  const remote=await sourceFixture(t,repository,true,pr);
  remote.profile.pollIntervalMs=10000;
  await remote.change({H,B,target,body:'Fixture PR made from the controlled local integration.',
    related:{[`repos/${repository}/issues/${issue.number}`]:{...issue,html_url:issue.url}}});
  q.events().configure(Buffer.from(canonical(remote.profile)));
  await sourceTick(d.store);
  const selected=q.formalReviews().currentSource(final.item);
  const observation=join(d.root,'observe-new-formal-pr.json'),source=remote.profile;
  await writeFile(observation,canonical({schemaVersion:1,kind:'tongxu-observed-integration-candidate',integration:id,item:final.item,
    packet:selected.packet,fingerprint:selected.fingerprint,source:'Controlled provider fixture of the newly produced PR.',
    repositoryId:source.repositoryId,ghExecutable:source.ghExecutable,ghSha256:source.ghSha256,executionKind:'fixture'}));
  const linked=await integration('observe-candidate',observation);
  assert.equal(linked.duplicate,false);assert.equal(linked.remoteWritePerformed,false);
  const catalog=JSON.parse(await readFile(f.catalog,'utf8')),plan=JSON.parse(await readFile(f.plan,'utf8'));
  catalog.entries.push({...final.entry,workflowContract:'coding-loop-v2'});
  plan.sources.push({...final.sources[0],title:'Integrated PR'});
  const catalogBytes=canonical(catalog);
  await writeFile(f.catalog,catalogBytes);plan.formalReview.sha256=hash(catalogBytes);
  await writeFile(f.plan,canonical(plan));const app=await startWorkbench(f.plan);await app.close();
  const members=[f.first.sources[0]!,f.second.sources[0]!],profiles=[f.remote!.profile,f.remoteB!.profile];
  await Promise.all(members.map(member=>sourceTick(member.store)));
  const loop=await SourceTickLoop.load(members.map((member,i)=>({source:member.id,profileSha256:hash(canonical(profiles[i])),maxTicks:32})),members);
  loop.start();drain=()=>loop.drain();
  const report=await dualReview(t,final,{registeredSource:true,reportTexts:['Final PR correctness original','Final PR impact original']});
  assert.equal(report.phase,'pass',JSON.stringify(report.detail));
  const finalPacket=q.formalReviews().currentSource(final.item).packet,receptionPath=join(d.root,'new-formal-pr-receiver.json');
  const {intent}=await reserve(d,'receive',final.item);
  await writeFile(receptionPath,canonical({...JSON.parse(await readFile(join(d.root,'plan.json'),'utf8')),
    item:final.item,objects:original.entry.objects,governance:{authorityIntent:intent,resourceRequests:[]}}));
  await sourceTick(d.store);
  const receiveFinal=()=>receiverMain(['run','--plan',receptionPath]);
  await f.remote!.change({body:'Changed original member discussion on the same head.'});
  try{await assert.rejects(receiveFinal,/formal_composition_review_member_source_changed/);}
  finally{await f.remote!.change({body:f.originalBody});}
  await remote.change({H:f.first.live.candidate.H});
  try{await assert.rejects(receiveFinal,/formal_delivery_source_changed/);}
  finally{await remote.change({H});}
  assert.equal(await d.count(),0);
  const received=await receiveFinal();
  assert.equal(received.status,'receiver_evaluated',JSON.stringify(received));assert.equal(await d.count(),1);
  const state=q.receiverState(received.operation),wire=await readFile(join(state.receiver.directory,'claude','stdin.ndjson'));
  assert.deepEqual(wire,state.input);
  const sent=JSON.parse(wire.toString());
  assert.equal(sent.binding.integrationSha256,linked.integrationSha256);
  assert.equal(sent.data.formalReview.operation,report.operation);
  const covered=report.material.sourceEvidence.integrationReview;
  assert.equal(covered.associationSha256,linked.integrationSha256);
  assert.equal(covered.original.verificationSha256,group.packet.reportHash);
  assert.equal(covered.final.verification.verificationSha256,packet.reportHash);
  assert.deepEqual(covered.members.map((member:any)=>member.issue.body),[f.first.live.issue.body,f.second.live.issue.body]);
  assert.equal(sent.data.formalReview.integrationReviewSha256,covered.sha256);
  assert.deepEqual(sent.data.formalReviewReports.reviews.map((seat:any)=>seat.report.report),['Final PR correctness original','Final PR impact original']);
  assert.equal(sent.data.evidence.integration.source.composition.sha256,group.composition.sha256);
  const managed=await merge(t,final,received.operation,undefined,undefined,source.repositoryId);
  assert.equal((await managed.prepare()).merge.phase,'resources_pending');
  assert.equal(managed.binding.packet,finalPacket);assert.equal(managed.binding.H,H);assert.equal(managed.binding.T,T);
  const memberScope=f.first.owner.a.inspectRecordedDecision(f.first.owner.scope.sha).proposal;
  await f.first.owner.adopt({...memberScope,scopeVersion:'S2',previousAdoption:f.first.owner.scope.sha,
    body:{...memberScope.body,acceptance:['The product now requires a new scope.']}});
  await assert.rejects(managed.run(),/formal_integration_member_scope_changed/);
  assert.equal(managed.publisher.requests.filter(call=>call.method==='PUT').length,0);
  assert.equal(q.receiverState(received.operation).result.receiver.currentMaterialMatches,false);
  const revisedPlan=join(d.root,'new-integration-verification.json'),registered=JSON.parse(await readFile(f.tests,'utf8'));
  await writeFile(revisedPlan,canonical({...registered,tools:registered.tools.map((tool:any)=>({...tool,timeoutMs:16000}))}));
  const later=await f.makeComposition('changed-integration-verification',f.snapshots,revisedPlan);
  assert.notEqual(later.packet.reportHash,group.packet.reportHash);
  assert.equal(q.integrations().state(id).currentSource,false);
  await assert.rejects(managed.run(),/formal_delivery_review_required|integration_original_or_validation_no_longer_current/);
  assert.equal(managed.publisher.requests.filter(call=>call.method==='PUT').length,0);
  t.diagnostic(JSON.stringify({H,T,finalPacket,memberReports:[f.reviewA.operation,f.reviewB.operation],finalReport:report.operation,
    receiver:received.operation,correspondence:linked.integrationSha256,receiverWireSha256:hash(wire),receiverInputs:await d.count()}));
});
for(const split of [false,true])test('registered scoped reference behavior reaches independent composition reception in '+(split?'split queues':'one queue'),realCompositionDocker,async t=>{
  const f=await orderedFormalReception(t,split,'disjoint'),group=await f.makeComposition('disjoint',f.snapshots);
  assert.notEqual(group.composition.subject.testedTree,f.git('rev-parse',f.H2+'^{tree}').trim());
  const result=await group.run(),state=f.delivery.q.receiverState(result.operation),wire=JSON.parse(state.input.toString());
  assert.deepEqual(await readFile(join(state.receiver.directory,'claude','stdin.ndjson')),state.input);
  const {reference,reports}=wire.data.formalCompositionReview,gitProof=reference.git;
  assert.equal(gitProof.reuse,'independent-deltas');
  assert.equal(gitProof.verificationSha256,group.packet.reportHash);
  assert.equal(gitProof.subjectSha256,group.composition.sha256);
  assert.equal(gitProof.prefixes.at(-1).head,group.composition.subject.testedHead);
  assert.equal(gitProof.prefixes.at(-1).tree,group.composition.subject.testedTree);
  assert.ok(gitProof.members.every((member:any)=>member.reviewedDeltaSha256===member.appliedDeltaSha256));
  assert.equal(reference.coverage.planSha256,group.report.planHash);
  assert.equal(reference.coverage.scopeBodySha256,f.first.owner.request.scopeBodySha256);
  assert.equal(reference.coverage.verificationSha256,group.packet.reportHash);
  assert.deepEqual(reference.coverage.memberVerificationSha256,f.standalone.map(member=>member.packet.reportHash));
  assert.equal(reference.coverage.prefixObservationsSha256.length,3);
  const bindingSha256=reference.coverage.planSha256;
  for(const [member,review] of [[f.first,f.reviewA],[f.second,f.reviewB]] as const){
    const original=member.q.formalReviews().state(review.operation).request.material.sourceEvidence.compositionCoverage;
    assert.equal(original.planSha256,bindingSha256);
    assert.deepEqual(original.registeredCases[0].expectedSampleIds,['operating-mode','first-reference','second-reference']);
  }
  assert.deepEqual(group.report.stages.map(stage=>stage.tools[0]!.sampleSet!.samples.map(sample=>sample.content)),
    [['disabled',null,null],['disabled','First reviewed reference.\n',null],['disabled','First reviewed reference.\n','Second reviewed reference.\n']]);
  assert.deepEqual(reports.map((r:any)=>r.reviews.map((s:any)=>s.report.report)),f.reports);
  assert.equal(result.receiver.judgment.verdict,'ACCEPT_WITHIN_SCOPE');
  assert.equal(result.receiver.judgment.consumedFormalComposition,wire.binding.formalCompositionSha256);
  assert.equal(await f.delivery.count(),1);
  if(!split){
    const changed=JSON.parse(await readFile(f.tests,'utf8')),unregistered=join(f.delivery.root,'unregistered-same-output.json');
    changed.tools[0].timeoutMs+=1;
    await writeFile(unregistered,canonical(changed));
    const sameBehavior=await f.makeComposition('unregistered-same-output',f.snapshots,unregistered);
    assert.deepEqual(sameBehavior.report.stages.map(s=>s.tools[0]!.sampleSet),group.report.stages.map(s=>s.tools[0]!.sampleSet));
    await assert.rejects(sameBehavior.run,/formal_delivery_composition_review_required/);
    assert.equal(await f.delivery.count(),1);
  }
});

test('matching disjoint object deltas that enable a feature still need group review',realCompositionDocker,async t=>{
  const f=await orderedFormalReception(t,false,'disjoint-config'),group=await f.makeComposition('disjoint-config',f.snapshots);
  const proof=compositionGitProof(join(group.verification,'objects'),group.composition,
    compositionPrefixes(group.composition,group.report.stages as any),group.packet.reportHash);
  assert.ok(proof.members.every(member=>member.reviewedDeltaSha256===member.appliedDeltaSha256));
  assert.equal(proof.reuse,'independent-deltas');
  await assert.rejects(group.run,/formal_delivery_composition_review_required/);
  assert.equal(await f.delivery.count(),0);
});

test('a disjoint Git original unavailable at the final effect prevents all inputs',realCompositionDocker,async t=>{
  const f=await orderedFormalReception(t,false,'disjoint'),group=await f.makeComposition('late-git-loss',f.snapshots);
  const cache=join(group.verification,'objects'),held=cache+'-held',original=QueueStore.prototype.receiverEffect;
  const boundary=t.mock.method(QueueStore.prototype,'receiverEffect',function(this:QueueStore,...args:Parameters<typeof original>){
    renameSync(cache,held);
    try{return original.apply(this,args);}finally{renameSync(held,cache);}
  });
  const result=await group.run();
  assert.equal(boundary.mock.callCount(),1);
  assert.equal(result.reason,'formal_delivery_composition_objects_unavailable');
  assert.equal(result.newTaskSent,false);
  assert.equal(await f.delivery.count(),0);
});

async function ownCompositionReviewFixture(t:TestContext,ledger=false,ledgerMode='normal',ordinary?:Parameters<CompositionMemberProbe>[0],paged=false,dropped=false,google=false){
  const f=await orderedFormalReception(t,true,ordinary?'stacked':'disjoint-behavior',true,ordinary,paged),group=await f.makeComposition('formal-group',f.snapshots);
  const scopeIssue={number:74,body:'Review the integration effects of the separately built scopes on the exact combined tree.',url:`https://github.com/${f.first.live.candidate.repository}/issues/74`};
  for(const remote of [f.remote!,f.remoteB!]){
    const source=await remote.get();
    await remote.change({related:{...source.related,[`repos/${f.first.live.candidate.repository}/issues/74`]:{...scopeIssue,html_url:scopeIssue.url}}});
  }
  await sourceTick(f.first.store);await sourceTick(f.second.store);
  const code=await readFile(f.delivery.n.config.codexExecutable,'utf8'),correctness='Independent group correctness complete original';
  await writeFile(f.delivery.n.config.codexExecutable,code.replace('context.candidate??=context.material.candidate;',
    'context=context.taskAndEvidence??context;context.candidate??={H:context.material.head};').replace('reviewedInputSha256:context.material.sha256','reviewedInputSha256:context.reviewedInputSha256')
    .replace('Explicit synthetic complete formal review; no official model.',correctness));
  const impact='Independent group impact complete original',peer=await additionalFixture(t,'kimi','complete'),marker="if(responseKind==='message')output={messageId:envelope.messageId,consumed:envelope.replyReferences,report:'Explicit '+tool+' fixture complete material report '+turn};";
  const originalPeerCode=await readFile(peer.binary,'utf8'),model=google?'gemini-4-neon':'fixture/model-next';
  const peerCode=google?originalPeerCode.replaceAll('fixture/model-a','gemini-4-hydrogen').replaceAll('fixture/model-next',model)
    .replace('agentInfo:{name:tool','agentInfo:{name:"Antigravity ACP Server"')
    .replace('result={sessionId:session,configOptions:options()','result={sessionId:session,_meta:{antigravity:{tier:{id:"g1-ultra-lite-tier"}}},configOptions:options()')
    .replace('envelope=JSON.parse(responseKind===\'message\'?input:input.slice(input.lastIndexOf(\'\\n\')+1))',
      "envelope=JSON.parse(fs.readFileSync(JSON.parse(input).taskAndEvidence.originalInput.path,'utf8'))"):
    originalPeerCode;
  assert.ok(peerCode.includes(marker));
  await writeFile(peer.binary,peerCode.replace(marker,`if(responseKind==='message')output={candidateH:envelope.material.head,
    reviewedInputSha256:envelope.reviewedInputSha256,verdict:${dropped?"envelope.peer===null?'REWORK_REQUIRED':'PASS'":JSON.stringify(ledger?'REWORK_REQUIRED':'PASS')},
    report:${JSON.stringify(impact)},findings:${dropped?"envelope.peer===null?[{id:'missing-interface',priority:1,description:'The composed interface still needs coverage',evidence:['sample.js']}]:[]":'[]'},
    coverageGaps:${JSON.stringify(ledger&&!dropped?['Still need interface coverage']:[])},ownerQuestions:[]};`));
  const resource=ledger?await ledgerFixture(t,ledgerMode,true):null;
  if(resource)f.delivery.q.resources().configure(Buffer.from(canonical(resource.profile)));
  const plan:CompositionReviewPlan={schemaVersion:1,kind:'tongxu-ordered-composition-review',store:f.delivery.store,
    item:group.item,packet:group.packetId,subjectSha256:group.composition.sha256,config:f.delivery.entry.config,
    issue:{number:scopeIssue.number,bodySha256:hash(scopeIssue.body)},workflowRevision:firstCodingWorkflowRevision,
    peer:{tool:google?'agy':'kimi',executable:peer.binary,model,effort:google?'max':'future-depth'},
    budgets:resource?[{ledgerId:resource.profile.ledgerId,resourceRef:resource.profile.resources[0]!.ref,unit:resource.profile.resources[0]!.unit,quantity:1}]:[]};
  const path=join(f.delivery.root,'fixed-group-review.json'),cli=fileURLToPath(new URL('../../src/composition-cli.js',import.meta.url));
  const run=async(action:string,input:unknown=plan)=>{
    await writeFile(path,canonical(input));
    const {stdout}=await promisify(execFile)(process.execPath,[cli,action,'--plan',path],{timeout:120000,maxBuffer:4*1024*1024});
    return JSON.parse(stdout);
  };
  const modelInputs=async()=>({correctness:(await f.delivery.calls()).length,
    impact:(await readFile(peer.trace,'utf8')).trim().split('\n').filter(line=>line&&JSON.parse(line).kind==='input').length,
    receiver:await f.delivery.count()});
  const refresh=async()=>{
    const sources=[f.first.sources[0]!,f.second.sources[0]!],loop=await SourceTickLoop.load(sources.map((s,i)=>({source:s.id,
      profileSha256:hash(canonical(i?f.remoteB!.profile:f.remote!.profile)),maxTicks:12})),sources);
    loop.start();t.after(()=>loop.drain());return loop;
  };
  const authorize=async()=>{
    const prepared=await run('review-prepare');
    const grant=await f.delivery.owner.adopt({kind:'confirm_action',adoption:f.delivery.owner.scope.sha,performerRole:'background',
      request:prepared.action,expiresAt:new Date(Date.now()+3600000).toISOString()});
    plan.authorization=grant.sha;
    return prepared;
  };
  return {f,group,plan,run,modelInputs,refresh,authorize,correctness,impact,resource,peer};
}

for(const monitored of [false,true])test('actual managed merge closes once with real Git and Docker evidence and a new exact two-company review'+(monitored?' with monitored closed PR':''),realCompositionDocker,async t=>{
  const executor=JSON.parse(await readFile(process.env.TONGXU_TEST_DOCKER_CONFIG!,'utf8'));
  const f=await receiverFixture(t),objects=f.plan.objects,original=await runReception(f.path);
  const git=(...args:string[])=>execFileSync('/usr/bin/git',['-C',objects,'-c','user.name=fixture','-c','user.email=fixture@localhost',...args],
    {encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  git('switch','-c','actual-base',f.H+'^');
  await writeFile(join(objects,'integrated.txt'),'Observed only on the real merge base\n');
  git('add','integrated.txt');git('commit','-m','advance actual target');
  const base=git('rev-parse','HEAD');
  const ready=await readyFromReception(t,f,original,'normal',async()=>{
    git('merge','--no-ff','-m','actual Git merge in the isolated fixture',f.H);
    return {commit:git('rev-parse','HEAD'),base,tree:git('rev-parse','HEAD^{tree}')};
  });
  assert.equal((await managedMergeAction(f.store,ready.operation,'run')).merge.phase,'merged_pending_verification');
  const originalBytes=f.q.merges().validationInput(ready.operation),actual=JSON.parse(originalBytes.toString()).actual;
  const readback=join(f.root,'actual-readback.json'),verification=join(f.root,'actual-verification');
  await writeFile(readback,originalBytes);
  await f.packet({B:base,executionAt:new Date().toISOString()});
  const snapshot=join(f.root,'snapshot-2'),context=join(f.root,'context-2.json'),tests=join(f.root,'actual-tests.json');
  await writeFile(tests,canonical({schemaVersion:2,executor,tools:[{id:'actual-tree-check',timeoutMs:15000,
    argv:[executor.node,'-e',"require('node:assert/strict').match(require('node:fs').readFileSync('integrated.txt','utf8'),/real merge base/)"]}]}));
  const tested=await verify({snapshots:[snapshot],objects,output:verification,plan:tests});
  assert.equal(tested.exit,0,JSON.stringify(tested.report.gaps));
  assert.equal(tested.report.stages.at(-1)?.tree,actual.actualTree);
  const queue=join(f.root,'actual-queue'),q=await QueueStore.create(queue,'fixture/reception');
  t.after(()=>q.close());q.enableReceiver();q.enableSupplements();q.reviewRecords().enable();q.enableCompositions();q.enableReceiverCorrections();
  const adoption=ready.adoptScopeFor(q),cli=fileURLToPath(new URL('../../src/composition-cli.js',import.meta.url)),planPath=join(f.root,'actual-plan.json');
  const run=async(action:string,value:unknown)=>{
    await writeFile(planPath,canonical(value));
    const {stdout}=await promisify(execFile)(process.execPath,[cli,action,'--plan',planPath],{timeout:120000,maxBuffer:4*1024*1024});
    return JSON.parse(stdout);
  };
  const importPlan={schemaVersion:1,kind:'tongxu-composition-import',store:queue,snapshots:[snapshot],verification,context,
    actualMerge:{path:readback,sha256:hash(originalBytes),objects}};
  await assert.rejects(run('import',{...importPlan,actualMerge:{...importPlan.actualMerge,sha256:'0'.repeat(64)}}),error=>/actual_merge_readback_changed/.test((error as any).stderr));
  const altered=JSON.parse(originalBytes.toString()),alteredPath=join(f.root,'contradictory-readback.json');
  altered.readback.result.actualBase=ready.binding.B;
  const alteredBytes=canonical(altered);
  await writeFile(alteredPath,alteredBytes);
  await assert.rejects(run('import',{...importPlan,actualMerge:{...importPlan.actualMerge,path:alteredPath,sha256:hash(alteredBytes)}}),
    error=>/actual_version_test_binding_mismatch/.test((error as any).stderr));
  const source=monitored?await sourceFixture(t,ready.binding.repository,true,ready.binding.pr,ready.binding.repositoryId):null;
  if(source){
    await source.change({H:f.H,B:actual.mergeCommit,target:ready.binding.targetRef,prState:'closed'});
    q.events().configure(Buffer.from(canonical(source.profile)));
    const originalDb=new DatabaseSync(join(queue,'queue.sqlite'));
    try{for(const guard of previousEventGuards)originalDb.exec(`DROP TRIGGER ${guard.name};`+guard.sql);}
    finally{originalDb.close();}
  }
  const imported=await run('import',importPlan);
  const reviewer=await formalFixture(t,'pass'),codex=reviewer.n.config.codexExecutable;
  await writeFile(codex,(await readFile(codex,'utf8')).replace('context.candidate??=context.material.candidate;',
    'context.candidate??={H:context.material.head};').replace('reviewedInputSha256:context.material.sha256','reviewedInputSha256:context.reviewedInputSha256'));
  const peer=await additionalFixture(t,'kimi','complete'),marker="if(responseKind==='message')output={messageId:envelope.messageId,consumed:envelope.replyReferences,report:'Explicit '+tool+' fixture complete material report '+turn};";
  const peerCode=await readFile(peer.binary,'utf8');assert.ok(peerCode.includes(marker));
  await writeFile(peer.binary,peerCode.replace(marker,`if(responseKind==='message')output={candidateH:envelope.material.head,
    reviewedInputSha256:envelope.reviewedInputSha256,verdict:'PASS',report:'Explicit exact actual-tree fixture',findings:[],coverageGaps:[],ownerQuestions:[]};`));
  const review:CompositionReviewPlan={schemaVersion:1,kind:'tongxu-ordered-composition-review',store:queue,item:imported.item,
    packet:imported.packet,subjectSha256:imported.subjectSha256,config:reviewer.entry.config,
    issue:{number:ready.issue.number,bodySha256:hash(ready.issue.body)},workflowRevision:firstCodingWorkflowRevision,
    peer:{tool:'kimi',executable:peer.binary,model:'fixture/model-next',effort:'future-depth'},budgets:[]};
  const reception=join(f.root,'actual-reception.json');
  const receiveRequest:ActionRequest={...ready.action,action:'receive',item:imported.item,
    candidate:{H:f.H,B:base,subjectSha256:null},resourceRefs:[]};
  const authority=q.authority();
  const receiveGrant=ready.adopt({kind:'confirm_action',adoption:adoption.sha,performerRole:'receiver',request:receiveRequest,
    expiresAt:new Date(Date.now()+3600000).toISOString()},authority);
  const receptionPlan=canonical({...f.plan,store:queue,item:imported.item,objects:join(verification,'objects'),material:[{path:readback,sha256:hash(originalBytes)}]});
  await writeFile(reception,receptionPlan);
  const catalog=join(f.root,'actual-page-review-control.json'),pagePlan=join(f.root,'actual-page.json');
  const compositionReview={scopeIssue:ready.issue.number,config:review.config,workflowRevision:review.workflowRevision,peer:review.peer,budgets:[]};
  const catalogBytes=canonical({schemaVersion:1,kind:'tongxu-reception-controls',entries:[
    {id:'actual-review',source:'actual',compositionReview,template:{path:reception,sha256:hash(receptionPlan)},authorization:receiveGrant.sha,budgets:[]},
    {id:'original-pr',source:'pr',compositionReview}
  ]});
  await writeFile(catalog,catalogBytes);
  await writeFile(pagePlan,canonical({schemaVersion:1,kind:'tongxu-controlled-workbench',title:'Fixture actual independent review',
    goal:'Receive the exact actual merge',sources:[{id:'actual',title:'Actual result',store:queue,item:imported.item},
      {id:'pr',title:'Original PR',store:f.store,item:f.item}],githubProjects:true,receptionControls:{path:catalog,sha256:hash(catalogBytes)}}));
  const account={id:22,login:'fixture-executor'},repositoryId=ready.binding.repositoryId;
  let projectId=repositoryId;
  const open=()=>startWorkbench(pagePlan,undefined,{githubReader:async()=>({query:async op=>{
    const repository={id:projectId,nodeId:'R_ACTUAL_'+projectId,full_name:ready.binding.repository,description:'Isolated actual merge',
      private:true,archived:false,defaultBranchRef:{name:ready.binding.targetRef,target:{oid:actual.mergeCommit}},updated_at:new Date().toISOString()};
    return {status:200,headers:{},provenance:'local protocol fixture',body:JSON.stringify({data:op==='projects'?
      {account:{...account,projects:{nodes:[repository],pageInfo:{hasNextPage:false,endCursor:null}}}}:{account,repository}})};
  }})});
  let app=await open();
  t.after(()=>app.close());
  const request=async(route:string,body?:unknown,status=200)=>{
    const url=new URL(app.url),headers={Authorization:'Bearer '+url.hash.slice(1),Origin:url.origin,'Content-Type':'application/json',
      'X-Tongxu-Account':String(account.id),'X-Tongxu-Project':String(projectId)};
    const response=await fetch(url.origin+route,body===undefined?{headers}:{method:'POST',headers,body:canonical(body)});
    const value=await response.json() as any;assert.equal(response.status,status,JSON.stringify(value));return value;
  };
  const state=async()=>{
    const state=await request('/api/state');
    return {review:state.tasks.find((row:any)=>row.id==='actual').compositionReview,
      reception:state.receptions.find((row:any)=>row.id==='actual-review')};
  };
  const settle=async(condition:(s:Awaited<ReturnType<typeof state>>)=>boolean)=>{
    const deadline=Date.now()+90000;
    do{const seen=await state();if(condition(seen))return seen;await delay(150);}
    while(Date.now()<deadline);
    return assert.fail(JSON.stringify(await state()));
  };
  const route='/api/reception/actual-review',selected={expectedPacket:imported.packet};
  await request('/api/github/projects');
  assert.equal(q.formalReviews().currentSource(imported.item).subjectSha256,null);
  assert.equal((await request(route+'/review-prepare',{expectedPacket:imported.packet+77},503)).error,'formal_composition_review_candidate_changed');
  assert.equal((await request('/api/reception/original-pr/review-prepare',{expectedPacket:f.q.formalReviews().currentSource(f.item).packet},503)).error,'formal_composition_review_candidate_changed');
  if(source){
    const refused=async()=>{
      assert.equal((await request(route+'/review-prepare',selected,503)).error,'formal_composition_review_candidate_changed');
      assert.equal(q.formalReviews().currentSource(imported.item).current,false);
      assert.equal(await f.count(),1);
    };
    await refused(); // Closed without a merge.
    await source.change({mergeCommit:base});
    await refused(); // Closed with a different commit.
    await source.change({mergeCommit:actual.mergeCommit});
    await request(route+'/check',{},200);
    assert.equal(q.formalReviews().currentSource(imported.item).current,true);
    assert.equal(q.events().source(ready.binding.pr).candidate.B,actual.mergeCommit);
    assert.equal(q.events().source(ready.binding.pr).candidate.state,'closed');
  }
  await request(route+'/start',selected,202);
  const waiting=await settle(s=>!s.reception.controllerActive);
  assert.equal(waiting.reception.problem,'formal_delivery_composition_review_required');
  assert.equal(await f.count(),1);
  await assert.rejects(run('review-prepare',{...review,subjectSha256:'0'.repeat(64)}),error=>/formal_composition_review_candidate_changed/.test((error as any).stderr));
  const prepared=await run('review-prepare',review);
  assert.equal(prepared.subject.testedTree,actual.actualTree);
  assert.equal(prepared.action.candidate.B,base);
  assert.equal(prepared.action.candidate.subjectSha256,null);
  await app.close();projectId=repositoryId+1;app=await open();await request('/api/github/projects');
  assert.equal((await request(route+'/review-prepare',selected,503)).error,'formal_composition_review_repository_changed');
  await app.close();projectId=repositoryId;app=await open();await request('/api/github/projects');
  const pagePrepared=await request(route+'/review-prepare',selected);
  assert.equal(pagePrepared.workSha256,prepared.workSha256);
  assert.equal(pagePrepared.newModelInputs,0);
  const approval={...selected,proposalSha256:pagePrepared.proposalSha256};
  assert.equal((await request(route+'/review-start',{...approval,proposalSha256:receiveGrant.sha},503)).error,'formal_composition_review_exact_authority_required');
  const owner=ready.publishOwner(approval.proposalSha256);
  await request(route+'/review-owner-apply',{...approval,sourceUrl:owner.url});
  await app.close();app=await open();await request('/api/github/projects');
  assert.equal((await state()).reception.review.proposal.applied,true);
  await request(route+'/review-start',approval,202);
  const reviewed=await settle(s=>!s.reception.review.active);
  assert.equal(reviewed.review.state,'pass',JSON.stringify(reviewed));
  const report=await request('/api/composition-review-report/actual/'+reviewed.review.operation);
  assert.equal(report.originalsVerified,true);
  // An actual merge keeps the single-PR receiver schema but its review
  // belongs to the tested merge, not the source PR.
  const template=JSON.parse(receptionPlan) as ReceiverPlan;
  assert.equal(template.schemaVersion,1);
  const fixed=await freezeReceiverWorkflow(template,q,imported.packet);
  assert.equal(fixed.workflowRevision,review.workflowRevision);
  const basis=q.formalReceptionReview(imported.item,imported.packet,'fixture');
  assert.ok(basis&&'composition' in basis&&basis.composition.kind==='actual-merge-review');
  assert.equal(basis.composition.testedTree,actual.actualTree);
  const lookup=t.mock.method(q,'formalReceptionReview',()=>basis);
  try{
    const live=await freezeReceiverWorkflow({...template,executionKind:'native_capture'},q,imported.packet);
    assert.equal(live.nativeProject,true);
    assert.equal(live.workflowPrompt?.packageSha256,basis.composition.workflowPackageSha256);
    await assert.rejects(freezeReceiverWorkflow({...template,workflowRevision:'0'.repeat(40)},q,imported.packet),/workflow_revision_mismatch/);
  }finally{lookup.mock.restore();}

  await request(route+'/start',selected,202);
  const accepted=(await settle(s=>!s.reception.controllerActive)).reception;
  assert.equal(accepted.verdict,'ACCEPT_WITHIN_SCOPE',JSON.stringify(accepted));
  const done=await validateManagedMerge(f.store,ready.operation,queue,accepted.operation);
  assert.equal(done.merge.phase,'actual_merge_result_verified');
  assert.equal(ready.publisher.state().merges,1);
  assert.equal(f.q.status().claims.length,0);
  assert.equal((await validateManagedMerge(f.store,ready.operation,queue,accepted.operation)).duplicate,true);
  await app.close();app=await open();await request('/api/github/projects');
  await request(route+'/start',selected,202);
  assert.equal((await settle(s=>!s.reception.controllerActive)).reception.operation,accepted.operation);
  assert.equal(await f.count(),2);
  const db=new DatabaseSync(join(f.store,'queue.sqlite'),{readOnly:true}),validationSha256=done.merge.validationSha256;
  let recordedProof:string;
  try{recordedProof=Buffer.from((db.prepare('SELECT bytes FROM blobs WHERE hash=?').get(validationSha256) as {bytes:Uint8Array}).bytes).toString();}
  finally{db.close();}
  const release={store:queue,operation:accepted.operation,base,tree:actual.actualTree,report:tested.report.id,
    executionKind:'fixture' as const,validationSha256,reference:originalBytes.toString(),recordedProof,
    originalIdentity:mergeVerificationIdentity(f.q.receiverEvidence(ready.operation).report,()=>assert.fail('old fixture has no Docker sandbox'))};
  const checked=await inspectActualMergeRelease(release);
  assert.equal(checked.equivalent,false);
  assert.equal(checked.formal?.kind,'actual-merge-review');
  if(checked.formal?.kind==='actual-merge-review')assert.deepEqual(checked.formal.actualMerge,{commit:actual.mergeCommit,referenceSha256:hash(originalBytes)});
  await run('review-stop',review);
  await assert.rejects(inspectActualMergeRelease(release),/actual_version_accepted_independent_result_required/);
  assert.equal(ready.publisher.state().merges,1);
});

async function compositionWorkbench(f:Fixture,group:{item:string;packetId:number;receiver:ReceiverPlan},compositionReview?:CompositionReviewProfile,repositoryId?:number){
  const {governance:_intent,...template}=group.receiver,templatePath=join(f.root,'group-reception-template.json');
  const config=join(f.root,'group-reception-controls.json'),path=join(f.root,'group-task-workbench.json');
  const receiver=compositionReview?{}:{authorization:(await reserve(f,'receive',group.item,f.owner.scope,[],false)).authorization,
    template:{path:templatePath,sha256:hash(canonical(template))},budgets:[]};
  const bytes=canonical(template),entries=canonical({schemaVersion:1,kind:'tongxu-reception-controls',
    entries:[{id:'receive-group',source:'group',...receiver,...(compositionReview?{compositionReview}:{})}]});
  await writeFile(templatePath,bytes);await writeFile(config,entries);
  const workbench={schemaVersion:1,kind:'tongxu-controlled-workbench',title:'Ordered reference catalog',
    goal:'Read the current group conclusion and receive the tested composition',
    sources:[{id:'group',title:'Combined catalog',store:f.store,item:group.item},{id:'member',title:'Anchor PR source',store:f.store,item:f.item}],
    receptionControls:{path:config,sha256:hash(entries)},...(repositoryId?{githubProjects:true}:{})};
  let offline=false,queries=0;
  const account={id:202,login:'fixture-executor'},repository={id:repositoryId,nodeId:'R_GROUP',full_name:f.live.candidate.repository,
    description:'Actual local composition with fixture remote',private:true,archived:false,
    defaultBranchRef:{name:f.live.candidate.target,target:{oid:f.live.candidate.B}},updated_at:'2026-11-05T00:00:00Z'};
  const open=async(select=true,includeOffline=false)=>{
    const sources=[...workbench.sources,...(includeOffline?[{id:'offline-member',title:'Unrelated review source',store:join(f.root,'offline-member'),item:f.item,
      formalPR:{repository:f.live.candidate.repository,pr:900}}]:[])];
    await writeFile(path,canonical({...workbench,sources}));
    const app=await startWorkbench(path,undefined,repositoryId?{githubReader:async()=>({query:async op=>{
      queries++;if(offline)throw new Error('github_connection_unavailable');
      return {status:200,headers:{},provenance:'explicit local protocol fixture',body:JSON.stringify({data:op==='projects'?
        {account:{...account,projects:{nodes:[repository],pageInfo:{hasNextPage:false,endCursor:null}}}}:{account,repository}})};
    }})}:undefined);
    if(repositoryId&&select){
      const url=new URL(app.url),loaded=await fetch(url.origin+'/api/github/projects',{headers:{Authorization:'Bearer '+url.hash.slice(1)}});
      if(!loaded.ok){await app.close();assert.fail(await loaded.text());}
    }
    return app;
  };
  let app=await open();
  const request=async(route:string,body?:unknown,status=200,extra:Record<string,string>={})=>{
    const u=new URL(app.url),headers={Authorization:'Bearer '+u.hash.slice(1),Origin:u.origin,'Content-Type':'application/json',
      ...(repositoryId?{'X-Tongxu-Account':String(account.id),'X-Tongxu-Project':String(repositoryId)}:{}),...extra};
    const response=await fetch(u.origin+route,body===undefined?{headers}:{method:'POST',headers,body:JSON.stringify(body)});
    const result=await response.json() as any;
    assert.equal(response.status,status,JSON.stringify(result));
    return result;
  };
  const state=async()=>{
    const result=await request('/api/state');
    return {review:result.tasks.find((row:any)=>row.id==='group').compositionReview,
      reception:result.receptions.find((row:any)=>row.id==='receive-group')};
  };
  return {state,request,report:(operation:string)=>request('/api/composition-review-report/group/'+operation),close:()=>app.close(),
    reopen:async(select=true,includeOffline=false)=>{await app.close();app=await open(select,includeOffline);},setOffline:(value:boolean)=>{offline=value;},queries:()=>queries,
    receive:async()=>{
      const queued=await request('/api/reception/receive-group/start',{expectedPacket:group.packetId},202);
      assert.equal(queued.registrationIsNotDispatch,true);
      const end=Date.now()+90000;
      for(;;){
        const seen=await state();
        if(!seen.reception.controllerActive)return seen;
        if(Date.now()>end)throw new Error('group_workbench_receiver_did_not_settle '+JSON.stringify(seen.reception));
        // Use the workbench's polling interval while the receiver checks sources.
        await delay(2000);
      }
    }};
}

test('the normal composition task page prepares, authorizes and continues the original group review',realCompositionDocker,async t=>{
  let close=async()=>{};t.after(()=>close());
  const x=await ownCompositionReviewFixture(t),{f,group,plan}=x;
  const page=await compositionWorkbench(f.delivery,group,{config:plan.config,scopeIssue:plan.issue.number,workflowRevision:plan.workflowRevision,
    peer:plan.peer,budgets:plan.budgets},f.remote!.profile.repositoryId);close=page.close;
  const route='/api/reception/receive-group/review-',base={expectedPacket:group.packetId},zero=await x.modelInputs();
  assert.equal(zero.correctness+zero.impact+zero.receiver,0);
  assert.equal((await page.state()).review.state,'waiting');
  assert.equal((await page.request('/api/reception/receive-group/start',base,503)).error,'reception_not_configured');
  await page.request(route+'prepare',base,503,{'X-Tongxu-Account':'999'});
  await page.request(route+'prepare',base,403,{Origin:'http://unrelated.invalid'});
  const rejectedId=await page.request('/api/reception/member/review-prepare',base,503);
  assert.equal(rejectedId.error,'reception_source_not_selected');
  assert.equal((await page.request(route+'prepare',{expectedPacket:group.packetId+500},503)).error,'formal_composition_review_candidate_changed');
  const prepared=await page.request(route+'prepare',base);
  const cli=await x.run('review-prepare');
  assert.equal(prepared.workSha256,cli.workSha256);
  assert.equal(prepared.newModelInputs,0);
  assert.equal((await page.request(route+'prepare',base)).proposalSha256,prepared.proposalSha256);
  assert.deepEqual(await x.modelInputs(),zero);
  const selected={...base,proposalSha256:prepared.proposalSha256};
  assert.equal((await page.request(route+'start',selected,503)).error,'formal_composition_review_exact_authority_required');
  const source=await f.delivery.owner.publish(prepared.proposalSha256);
  const bad={...base,proposalSha256:'0'.repeat(64),sourceUrl:source.url};
  assert.equal((await page.request(route+'owner-apply',bad,503)).error,'formal_composition_review_exact_authority_required');
  await page.request(route+'owner-apply',{...selected,sourceUrl:source.url});
  await page.reopen();
  assert.equal((await page.state()).reception.review.proposal.applied,true);
  const database=new DatabaseSync(join(f.delivery.store,'queue.sqlite'));
  try{
    const original=database.prepare('SELECT bytes FROM blobs WHERE hash=?').get(group.report.planHash)!.bytes as Uint8Array;
    const change=database.prepare('UPDATE blobs SET bytes=? WHERE hash=?');
    change.run(Buffer.from('{}'),group.report.planHash);
    try{await page.request(route+'start',selected,503);assert.deepEqual(await x.modelInputs(),zero);}
    finally{change.run(original,group.report.planHash);}
  }finally{database.close();}
  const raw=await f.remote!.get(),repo=f.first.live.candidate.repository,issueKey=`repos/${repo}/issues/${plan.issue.number}`;
  const originalIssue=raw.related[issueKey];
  const edited={...originalIssue,body:originalIssue.body+'\n\nThe exact group must also demonstrate the revised delivery requirement.'};
  await f.remote!.change({related:{...raw.related,[issueKey]:edited}});
  assert.equal((await page.request(route+'start',selected,503)).error,'formal_composition_review_exact_authority_required');
  assert.deepEqual(await x.modelInputs(),zero);
  await f.remote!.change({related:raw.related});
  const settled=async(predicate:(s:Awaited<ReturnType<typeof page.state>>)=>boolean)=>{
    const deadline=Date.now()+90000;
    for(;;){const s=await page.state();if(predicate(s))return s;
      if(Date.now()>deadline||s.reception.review?.problem)assert.fail(JSON.stringify(s));
      await delay(2000);
    }
  };
  const queued=await page.request(route+'start',selected,202);
  assert.equal(queued.registrationIsNotDispatch,true);
  const pass=await settled(s=>s.review.state==='pass'&&!s.reception.review.active);
  const finished=await page.report(pass.review.operation);
  assert.equal(finished.originalsVerified,true);
  assert.deepEqual(finished.result.reviews.map((r:any)=>[r.company,r.report.report]),[['OpenAI',x.correctness],['Moonshot',x.impact]]);
  const counts=await x.modelInputs();assert.deepEqual(counts,{correctness:2,impact:2,receiver:0});
  await page.reopen();
  await page.request(route+'resume',{...base,operation:pass.review.operation},202);
  await settled(s=>!s.reception.review.active);
  assert.deepEqual(await x.modelInputs(),counts);

  await f.remote!.change({related:{...raw.related,[issueKey]:edited}});
  const renewed=await page.request(route+'prepare',base);
  assert.ok(renewed.packet>base.expectedPacket);
  assert.equal((await page.report(pass.review.operation)).state,'historical');
  assert.deepEqual((await page.report(pass.review.operation)).result,finished.result);
  const fresh={expectedPacket:renewed.packet,proposalSha256:renewed.proposalSha256};
  const proof=await f.delivery.owner.publish(renewed.proposalSha256);
  await page.request(route+'owner-apply',{...fresh,sourceUrl:proof.url});
  const beforeInput=t.mock.method(QueueStore.prototype,'beginCompositionReviewCapture',()=>{throw new Error('fixture_pause_group_before_capture');});
  try{
    await page.request(route+'start',fresh,202);
    const pending=await settled(s=>s.review.state==='pending_or_unknown'&&!s.reception.review.active);
    assert.equal(pending.reception.review.problem,'fixture_pause_group_before_capture');
    const original={expectedPacket:renewed.packet,operation:pending.review.operation};
    page.setOffline(true);await page.reopen(false,true);const queries=page.queries();
    await page.request(route+'stop',original,503,{'X-Tongxu-Project':'999'});
    await page.request(route+'stop',original,503,{'X-Tongxu-Account':'999'});
    assert.equal((await page.request(route+'stop',original)).stopped,true);
    assert.equal(page.queries(),queries);
    page.setOffline(false);
    await page.reopen();
    await page.request(route+'resume',original,202);
    const stopped=await settled(s=>s.review.state==='stopped'&&!s.review.holdsTarget&&!s.reception.review.active);
    assert.equal(stopped.review.operation,original.operation);
  }finally{beforeInput.mock.restore();}
  assert.deepEqual(await x.modelInputs(),counts);

  const retry=await page.request(route+'prepare',{expectedPacket:renewed.packet});
  assert.ok(retry.packet>renewed.packet,JSON.stringify(retry));
  assert.ok(retry.proposalSha256);
  assert.equal(retry.newModelInputs,0);
  const retryBase={expectedPacket:retry.packet};
  const retried=await page.request(route+'prepare',retryBase);
  assert.equal(retried.proposalSha256,retry.proposalSha256);
  assert.equal((await page.request(route+'start',{...retryBase,proposalSha256:renewed.proposalSha256},503)).error,
    'formal_composition_review_exact_authority_required');
  const retryProof=await f.delivery.owner.publish(retry.proposalSha256);
  const retryStart={...retryBase,proposalSha256:retry.proposalSha256};
  await page.request(route+'owner-apply',{...retryStart,sourceUrl:retryProof.url});
  await page.request(route+'start',retryStart,202);
  const retriedPass=await settled(s=>s.review.state==='pass'&&!s.reception.review.active);
  assert.notEqual(retriedPass.review.operation,(f.delivery.q.compositionReviewState(group.item,renewed.packet))!.record.operation);
  const retryReport=await page.report(retriedPass.review.operation);
  assert.deepEqual(retryReport.subject,finished.subject);
  assert.equal(f.delivery.q.compositionReviewState(group.item,renewed.packet)!.unstarted?.originalsSha256,null);
  const afterRetry=await x.modelInputs();
  assert.deepEqual(afterRetry,{correctness:4,impact:4,receiver:0});

  await f.remote!.change({related:{...raw.related,[issueKey]:{...edited,body:edited.body+'\nKeep the import available after errors.'}}});
  const third=await page.request(route+'prepare',retryBase);
  assert.ok(third.packet>retry.packet);
  const unsure={expectedPacket:third.packet,proposalSha256:third.proposalSha256},decision=await f.delivery.owner.publish(third.proposalSha256);
  await page.request(route+'owner-apply',{...unsure,sourceUrl:decision.url});
  const beginCapture=QueueStore.prototype.beginCompositionReviewCapture;
  const lost=t.mock.method(QueueStore.prototype,'beginCompositionReviewCapture',function(this:QueueStore,record:Parameters<typeof beginCapture>[0]){
    beginCapture.call(this,record);
    throw new Error('fixture_group_capture_registered_but_originals_unknown');
  });
  try{
    await page.request(route+'start',unsure,202);
    const pending=await settled(s=>s.review.state==='pending_or_unknown'&&!s.reception.review.active);
    assert.equal(pending.reception.review.problem,'fixture_group_capture_registered_but_originals_unknown');
    const original={expectedPacket:third.packet,operation:pending.review.operation};
    const newerPlan=join(f.delivery.root,'same-group-new-verification.json'),definition=JSON.parse(await readFile(f.tests,'utf8'));
    await writeFile(newerPlan,canonical({...definition,tools:definition.tools.map((tool:any)=>({...tool,timeoutMs:tool.timeoutMs+1}))}));
    const reimported=await f.makeComposition('same-group-new-verification',f.snapshots,newerPlan);
    assert.equal(reimported.item,group.item);
    assert.deepEqual(reimported.composition.subject.members,group.composition.subject.members);
    assert.equal(reimported.composition.subject.testedTree,group.composition.subject.testedTree);
    assert.notEqual(reimported.packet.reportHash,group.packet.reportHash);
    assert.equal(f.delivery.q.formalReviews().currentSource(group.item).packet,reimported.packetId);
    const {summary}=f.delivery.q.status().items.find((row:any)=>row.id===group.item)!;
    assert.match(summary.compositionReviewRequirements.issue.bodySha256,/^[a-f0-9]{64}$/);
    assert.throws(()=>f.delivery.q.formalReceptionReview(group.item,reimported.packetId,'fixture'),/formal_delivery_composition_review_required/);
    const stillPending=await page.state();
    assert.equal(stillPending.review.packet,reimported.packetId);
    assert.equal(stillPending.review.operationPacket,third.packet);
    assert.equal(stillPending.review.operation,original.operation);
    assert.equal(stillPending.review.holdsTarget,true);
    assert.equal((await page.request(route+'prepare',{expectedPacket:reimported.packetId},503)).error,
      'formal_composition_review_original_active_or_unknown');
    assert.equal((await page.request(route+'stop',{...original,expectedPacket:reimported.packetId},503)).error,
      'formal_composition_review_original_required');
    await page.request(route+'stop',original);
    await page.reopen();
    await page.request(route+'resume',original,202);
    const unknown=await settled(s=>s.review.state==='stopped'&&!s.reception.review.active);
    assert.equal(unknown.review.holdsTarget,true);
    assert.equal(unknown.review.operation,original.operation);
  }finally{lost.mock.restore();}
  assert.deepEqual(await x.modelInputs(),afterRetry);
  const release=f.delivery.q.compositionReviewState(group.item,group.packetId)!;
  t.diagnostic(JSON.stringify({testedHead:finished.subject.testedHead,testedTree:finished.subject.testedTree,verification:group.packet.reportHash,
    operation:pass.review.operation,revisedPacket:renewed.packet,unknownPacket:third.packet,originalDirectory:release.record.directory,counts,reviewOnly:true}));
});

test('the reference behavior change waits for both exact group reports before independent reception',realCompositionDocker,async t=>{
  // Drain the original controller before fixture teardown can remove its source readers.
  let closeWorkbench=async()=>{};
  t.after(()=>closeWorkbench());
  const x=await ownCompositionReviewFixture(t),{f,group,plan}=x;
  assert.notEqual(group.composition.subject.testedHead,f.H2);
  const proof=compositionGitProof(join(group.verification,'objects'),group.composition,
    compositionPrefixes(group.composition,group.report.stages as any),group.packet.reportHash);
  assert.equal(proof.reuse,'independent-deltas');
  assert.ok(proof.members.every(member=>member.reviewedDeltaSha256===member.appliedDeltaSha256));
  const mode=(report:typeof group.report)=>report.stages.map(stage=>stage.tools[0]!.sampleSet!.samples.find(sample=>sample.id==='operating-mode')!.content);
  assert.deepEqual(f.standalone.map(member=>mode(member.report)),[['disabled','disabled'],['disabled','disabled']]);
  assert.deepEqual(mode(group.report),['disabled','disabled','enabled']);
  await assert.rejects(group.run,/formal_delivery_composition_review_required/);
  assert.deepEqual(await x.modelInputs(),{correctness:0,impact:0,receiver:0});
  const page=await compositionWorkbench(f.delivery,group);closeWorkbench=page.close;
  assert.equal((await page.state()).review.state,'waiting');
  const checked=await page.request('/api/reception/receive-group/check',{});
  assert.equal(checked.sourcesChecked,2);
  assert.equal(checked.newModelInputs,0);
  const beforeReview=await page.receive();
  assert.equal(beforeReview.review.state,'waiting');
  assert.deepEqual(beforeReview.review.reports,[]);
  assert.equal(beforeReview.reception.problem,'formal_delivery_composition_review_required');
  assert.deepEqual(await x.modelInputs(),{correctness:0,impact:0,receiver:0});
  t.diagnostic(JSON.stringify({git:proof.reuse,standalone:f.standalone.map(member=>mode(member.report)),composition:mode(group.report),receiverInputs:0}));
  await assert.rejects(x.run('review'),/formal_composition_review_exact_authority_required/);
  await assert.rejects(x.run('review',{...plan,peer:{...plan.peer,tool:'codex'}}),/formal_composition_review_plan_invalid/);
  const prepared=await x.authorize();
  assert.equal(prepared.subject.testedHead,group.composition.subject.testedHead);
  assert.equal(prepared.action.candidate.subjectSha256,group.composition.sha256);
  await f.remoteB!.change({body:'Concurrent change before the original review starts'});
  try{await assert.rejects(x.run('review'),/formal_composition_review_member_source_changed/);}
  finally{await f.remoteB!.change({body:f.originalBody});}
  assert.deepEqual(await x.modelInputs(),{correctness:0,impact:0,receiver:0});
  const loop=await x.refresh(),completed=await x.run('review');
  await loop.drain();
  assert.equal(completed.state,'pass',JSON.stringify(completed));
  assert.equal(completed.current,true);
  assert.equal(completed.result.reviews.length,2);
  assert.notEqual(completed.result.reviews[0].sessionId,completed.result.reviews[1].sessionId);
  const original=f.delivery.q.compositionReviewState(group.item,group.packetId)!;
  assert.equal((await page.state()).review.state,'pass');
  const displayed=await page.report(original.record.operation);
  assert.deepEqual(displayed.result,completed.result);
  assert.equal(displayed.originalsVerified,true);
  assert.equal(displayed.executionKind,'fixture');
  assert.equal(JSON.stringify(displayed).includes(f.delivery.store),false);
  await page.request('/api/composition-review-report/member/'+original.record.operation,undefined,404);
  const read=async(directory:string,method:string)=> (await readFile(join(original.record.directory,directory,'stdin.ndjson'),'utf8')).trim().split('\n')
    .map(line=>JSON.parse(line)).filter(frame=>frame.method===method).map(frame=>JSON.parse((frame.params.input??frame.params.prompt)[0].text));
  const a=await read('correctness','turn/start'),b=await read('minimality','session/prompt');
  assert.deepEqual([a.length,b.length],[2,2]);
  assert.deepEqual(a[0],b[0]);assert.equal(a[0].peer,null);
  assert.equal(a[0].material.head,group.composition.subject.testedHead);
  assert.equal(a[0].material.integration.tree,group.composition.subject.testedTree);
  assert.equal(a[0].material.integration.registeredTests.planSha256,group.report.planHash);
  assert.deepEqual(a[0].material.integration.registeredTests.registeredTools[0].argv,group.report.stages[0]!.tools[0]!.argv);
  assert.deepEqual(a[0].material.integration.registeredTests.stages.map((s:any)=>s.tools[0].structured),
    group.report.stages.map(s=>({sha256:s.tools[0]!.result!.sha256,observations:s.tools[0]!.sampleSet!})));
  assert.deepEqual(a[0].material.orderedComposition.subject.members,group.composition.subject.members);
  assert.equal(a[0].material.orderedComposition.git.verificationSha256,group.packet.reportHash);
  assert.deepEqual(a[1].peer.reports.map((r:any)=>r.report),[x.impact]);
  assert.deepEqual(b[1].peer.reports.map((r:any)=>r.report),[x.correctness]);
  const notes=join(original.record.directory,'minimality','stdout.ndjson'),removed=notes+'-missing';
  await rename(notes,removed);
  try{
    await assert.rejects(group.run,/formal_composition_review_originals_unavailable/);
    const historical=await page.report(original.record.operation);
    assert.equal(historical.state,'historical');
    assert.equal(historical.originalsVerified,false);
    assert.deepEqual(historical.result,completed.result);
  }
  finally{await rename(removed,notes);}
  assert.deepEqual(await x.modelInputs(),{correctness:2,impact:2,receiver:0});
  await f.remoteB!.change({body:'Changed member discussion after the complete report'});
  try{
    assert.equal((await x.run('review-status')).state,'historical');
    await assert.rejects(receiverMain(['run','--plan',group.path]),/formal_composition_review_member_source_changed/);
  }finally{await f.remoteB!.change({body:f.originalBody});}
  const originalRequirements=await f.remote!.get(),groupIssueKey=`repos/${f.first.live.candidate.repository}/issues/${plan.issue.number}`;
  await f.remote!.change({related:{...originalRequirements.related,[groupIssueKey]:{...originalRequirements.related[groupIssueKey],body:'Substantive change to integration acceptance'}}});
  try{
    assert.equal((await x.run('review-status')).state,'historical');
    await assert.rejects(group.run,/formal_composition_review_requirements_changed/);
    assert.deepEqual(await x.modelInputs(),{correctness:2,impact:2,receiver:0});
  }finally{await f.remote!.change({related:originalRequirements.related});}
  const received=(await page.receive()).reception;
  assert.equal(received.problem,null);
  assert.equal(received.phase,'returned');
  assert.equal(received.verdict,'ACCEPT_WITHIN_SCOPE');
  const state=f.delivery.q.receiverState(received.operation),wire=JSON.parse(state.input.toString());
  assert.equal(wire.data.formalCompositionReview.reference.kind,'ordered-composition-review');
  assert.deepEqual(wire.data.formalCompositionReview.reports,[completed.result]);
  assert.deepEqual(await readFile(join(state.receiver.directory,'claude','stdin.ndjson')),state.input);
  t.diagnostic(JSON.stringify({head:group.composition.subject.testedHead,tree:group.composition.subject.testedTree,
    members:group.composition.subject.members.length,reports:completed.result.reviews.map((seat:any)=>seat.reportSha256),receiverInputs:await f.delivery.count()}));
  assert.equal(state.receiver.judgment.consumedFormalComposition,wire.binding.formalCompositionSha256);
  await page.reopen();
  assert.equal((await page.receive()).reception.operation,received.operation);
  assert.deepEqual(await x.modelInputs(),{correctness:2,impact:2,receiver:1});

  const reversed=await f.makeComposition('different-member-order',[...f.snapshots].reverse());
  const replacement=(g:typeof group)=>({...plan,item:g.item,packet:g.packetId,subjectSha256:g.composition.sha256});
  await sourceTick(f.first.store);await sourceTick(f.second.store);
  await assert.rejects(x.run('review',replacement(reversed)),/owner_confirmation_exact_action_mismatch/);
  await assert.rejects(reversed.run,/formal_delivery_composition_review_required/);
  assert.deepEqual(await x.modelInputs(),{correctness:2,impact:2,receiver:1});

  const w2=JSON.parse(await readFile(f.tests,'utf8')),newPlan=join(f.delivery.root,'changed-group-verifier.json');
  w2.tools[0].id='updated-registered-check';await writeFile(newPlan,canonical(w2));
  const rechecked=await f.makeComposition('different-verification',f.snapshots,newPlan);
  assert.equal(rechecked.item,group.item);
  assert.notEqual(rechecked.packetId,group.packetId);
  assert.equal(rechecked.composition.subject.testedTree,group.composition.subject.testedTree);
  assert.equal((await x.run('review-status')).state,'historical');
  const newView=(await page.state()).review;
  assert.equal(newView.state,'waiting');
  assert.ok(newView.reports.some((report:any)=>report.operation===original.record.operation&&report.packet===group.packetId));
  assert.equal((await page.report(original.record.operation)).state,'historical');
  await sourceTick(f.first.store);await sourceTick(f.second.store);
  await assert.rejects(x.run('review',replacement(rechecked)),/owner_confirmation_exact_action_mismatch/);
  await assert.rejects(rechecked.run,/formal_delivery_composition_review_required/);
  await x.run('review-stop');
  assert.equal((await x.run('review-status')).state,'stopped');
  assert.equal(f.delivery.q.receiverState(received.operation).result.receiver.currentMaterialMatches,false);
  assert.deepEqual(await x.modelInputs(),{correctness:2,impact:2,receiver:1});
});

test('a composition records the original Google exchange before independent reception',realCompositionDocker,async t=>{
  const x=await ownCompositionReviewFixture(t,false,'normal',undefined,false,false,true),{f,group,plan}=x;
  await assert.rejects(group.run,/formal_delivery_composition_review_required/);
  const profile={config:plan.config,scopeIssue:plan.issue.number,workflowRevision:plan.workflowRevision,peer:plan.peer,budgets:plan.budgets};
  const page=await compositionWorkbench(f.delivery,group,profile);
  t.after(page.close);
  await x.authorize();const loop=await x.refresh();
  const completed=await x.run('review');
  assert.equal(completed.state,'pass',JSON.stringify(completed));
  assert.deepEqual(completed.result.reviews.map((seat:any)=>seat.company),['OpenAI','Google']);
  const operation=f.delivery.q.compositionReviewState(group.item,group.packetId)!.record.operation;
  await page.reopen();
  const cold=await page.report(operation);
  assert.equal(cold.originalsVerified,true);
  assert.deepEqual(cold.result,completed.result);
  assert.deepEqual(await x.modelInputs(),{correctness:2,impact:2,receiver:0});
  const received=await group.run();
  assert.equal(received.status,'receiver_evaluated');
  assert.equal(received.receiver.judgment.verdict,'ACCEPT_WITHIN_SCOPE');
  const sent=JSON.parse(f.delivery.q.receiverState(received.operation).input.toString());
  assert.deepEqual(sent.data.formalCompositionReview.reports,[completed.result]);
  assert.deepEqual(await x.modelInputs(),{correctness:2,impact:2,receiver:1});
  await loop.drain();
});

test('the composition workbench answers an exact Google native permission in the original review',realCompositionDocker,async t=>{
  let close=async()=>{};
  t.after(()=>close());
  const x=await ownCompositionReviewFixture(t,false,'normal',undefined,false,false,true),{f,group,plan,peer}=x;
  const binary=await readFile(peer.binary,'utf8');
  const start='if(!m.method)return;';
  const result="if(!(mode==='unsolicited-between-inputs'&&turn===2))emit(chunk(outputText));";
  assert.ok(binary.includes(start)&&binary.includes(result));
  await writeFile(peer.binary,binary.replace('let session=','let waiting;let session=')
    .replace(start,`if(!m.method){
      if(waiting&&m.id===waiting.permission&&m.result?.outcome?.optionId==='allow'){
        emit(waiting.chunk);emit({id:waiting.id,result:{stopReason:'end_turn'}});waiting=null;
      }
      return;
    }`)
    .replace(result,`if(turn===1){
      const file=JSON.parse(input).taskAndEvidence.originalInput.path;
      waiting={id:m.id,permission:'composition-review-file',chunk:chunk(outputText)};
      emit({method:'session/request_permission',id:waiting.permission,params:{sessionId:session,
        toolCall:{toolCallId:'composition-review-file',kind:'read',status:'pending',rawInput:{Path:file}},
        options:[{kind:'allow_once',optionId:'allow'},{kind:'reject_once',optionId:'deny'}]}});
      return;
    }
    ${result}`));
  const page=await compositionWorkbench(f.delivery,group,{config:plan.config,scopeIssue:plan.issue.number,
    workflowRevision:plan.workflowRevision,peer:plan.peer,budgets:plan.budgets});
  close=page.close;
  const route='/api/reception/receive-group/review-',base={expectedPacket:group.packetId};
  const prepared=await page.request(route+'prepare',base);
  const selected={...base,proposalSha256:prepared.proposalSha256};
  const owner=await f.delivery.owner.publish(prepared.proposalSha256);
  await page.request(route+'owner-apply',{...selected,sourceUrl:owner.url});
  await page.request(route+'start',selected,202);
  const wait=async(condition:(state:Awaited<ReturnType<typeof page.state>>)=>boolean)=>{
    const deadline=Date.now()+90000;
    for(;;){
      const state=await page.state();
      if(condition(state))return state;
      if(Date.now()>deadline)assert.fail(JSON.stringify(state));
      await delay(1000);
    }
  };
  const waiting=await wait(state=>!!state.reception.review.nativeCommand||!!state.reception.review.problem);
  const command=waiting.reception.review.nativeCommand;
  assert.ok(command,JSON.stringify(waiting.reception));
  assert.equal(command.operation,waiting.review.operation);
  assert.match(command.command,/读取 .*review-input-1\.json$/);
  assert.deepEqual(await x.modelInputs(),{correctness:1,impact:1,receiver:0});
  const answer={...base,operation:command.operation,sha256:command.sha256,decision:'accept'};
  assert.equal((await page.request(route+'command',{...answer,sha256:'0'.repeat(64)},503)).error,'native_command_approval_changed');
  assert.equal((await page.request(route+'command',answer)).newModelInputs,0);
  const finished=await wait(state=>!state.reception.review.active);
  assert.equal(finished.review.state,'pass',JSON.stringify(finished.reception));
  assert.equal((await page.request(route+'command',answer,503)).error,'native_command_approval_changed');
  assert.deepEqual(await x.modelInputs(),{correctness:2,impact:2,receiver:0});
});

test('an explicit Google refusal closes its original composition and settles the analysis claim',realCompositionDocker,async t=>{
  const x=await ownCompositionReviewFixture(t,true,'normal',undefined,false,false,true);
  const {f,group,peer}=x,message='This is the original explicit refusal in the controlled protocol fixture.';
  const binary=await readFile(peer.binary,'utf8');
  await writeFile(peer.binary,binary.replace('emit(chunk(outputText));','emit(chunk('+JSON.stringify(message)+'));')
    .replace("result={stopReason:mode==='cancelled'?'cancelled':'end_turn'};","result={stopReason:'refusal'};"));
  await x.authorize();const loop=await x.refresh();
  const ended=await x.run('review');
  assert.equal(ended.state,'needs_evidence',JSON.stringify(ended));
  assert.equal(ended.holdsTarget,false);
  assert.equal(ended.partialUnjudged.reason,'native_model_refused');
  assert.equal(ended.partialUnjudged.refusal,message);
  assert.equal(ended.result,null);
  assert.equal(ended.partialReview.company,'OpenAI');
  assert.deepEqual(await x.modelInputs(),{correctness:1,impact:1,receiver:0});
  const resource=f.delivery.q.compositionReviewState(group.item,group.packetId)!.record.resources[0]!;
  const {resourceRequestHash}=await import('../../src/resource-contract.js');
  assert.equal(f.delivery.q.resources().settledOutcome(resourceRequestHash(resource)),true);
  assert.deepEqual(await x.run('review'),ended);
  assert.deepEqual(await x.modelInputs(),{correctness:1,impact:1,receiver:0});
  await assert.rejects(group.run,/formal_delivery_composition_review_required/);
  await loop.drain();
});

test('a composition refusal by the primary settles once and never dispatches its peer',realCompositionDocker,async t=>{
  const x=await ownCompositionReviewFixture(t,true),{f,group}=x;
  const exe=f.delivery.n.config.codexExecutable;
  await writeFile(exe,(await readFile(exe,'utf8')).replace('const finish=(report)=>{',`const finish=(report)=>{
    emit({method:'turn/completed',params:{threadId:thread.id,turn:{id:current,status:'failed',items:[],
      error:{codexErrorInfo:'cyberPolicy',message:'Explicit composition refusal'}}}});return;`));
  await x.authorize();const loop=await x.refresh();
  const ended=await x.run('review');
  assert.equal(ended.state,'needs_evidence');
  assert.equal(ended.holdsTarget,false);assert.equal(ended.result,null);
  assert.equal(ended.partialReview,undefined);
  assert.equal(ended.partialUnjudged.seat,'correctness');
  assert.equal(ended.partialUnjudged.refusal,'Explicit composition refusal');
  assert.deepEqual(await x.run('review'),ended);
  const report=await QueueStore.observeCompositionReview(f.delivery.store,group.item,ended.operation);
  assert.ok('originalsVerified' in report&&report.originalsVerified);
  assert.equal(report.partialUnjudged?.refusal,'Explicit composition refusal');
  assert.equal(x.resource!.state().settlements.length,1);
  await loop.drain();
  await assert.rejects(group.run,/formal_delivery_composition_review_required/);
  assert.deepEqual(await x.modelInputs(),{correctness:1,impact:0,receiver:0});
});

test('changing the review packet by retry keeps same-subject P1s open at reception',realCompositionDocker,async t=>{
  const x=await ownCompositionReviewFixture(t,false,'normal',undefined,true,true),{f,group,peer}=x;
  const {prepareCompositionReviewAction}=await import('../../src/composition-review.js');
  await x.authorize();const loop=await x.refresh();
  const first=await x.run('review');
  assert.equal(first.state,'needs_evidence');
  const report=await QueueStore.observeCompositionReview(f.delivery.store,group.item,first.operation);
  assert.ok('turns' in report&&report.turns?.some(turn=>turn.phase==='page'));
  assert.deepEqual(report.turns?.map(turn=>turn.review.reportSha256),first.turns.map((turn:any)=>turn.review.reportSha256));
  const {authorization,...plan}=x.plan;
  const code=await readFile(peer.binary,'utf8');
  await writeFile(peer.binary,code.replaceAll('envelope.peer===null?', 'false?'));
  const next=await prepareCompositionReviewAction(f.delivery.q,plan,true);
  assert.notEqual(next.plan.packet,group.packetId);
  assert.equal(next.plan.subjectSha256,plan.subjectSha256);
  assert.ok(next.material.orderedComposition?.priorBlockers?.some(f=>f.id.endsWith('missing-interface')));
  const grant=await f.delivery.owner.adopt({kind:'confirm_action',adoption:f.delivery.owner.scope.sha,performerRole:'background',
    request:next.action,expiresAt:new Date(Date.now()+3600000).toISOString()});
  assert.notEqual(grant.sha,authorization);
  const retried=await x.run('review',{...next.plan,authorization:grant.sha});
  assert.equal(retried.state,'needs_evidence');
  assert.equal(retried.result.approved,false);
  assert.ok(retried.result.reviews.every((seat:any)=>seat.report.verdict==='PASS'));
  assert.ok(retried.result.unresolvedFindings.some((f:any)=>f.id.endsWith('missing-interface')));
  assert.throws(()=>f.delivery.q.formalReceptionReview(group.item,next.plan.packet,'fixture'),/formal_delivery_composition_review_required/);
  await loop.drain();
  assert.equal(await f.delivery.count(),0);
});

// Use the real composition, both wire captures and the receiver admission
// check. Only the reviewers and the receiving program are protocol fixtures.
for(const mode of ['p1','paged-p1','gap','paged-gap','paged-early-gap','owner-question','supplied-source','paged-supplied-source','bad-source'] as const)
test('composition exchange retains the first concern through reception '+mode,realCompositionDocker,async t=>{
  const paged=mode.startsWith('paged-'),blocker=mode.endsWith('p1'),resolved=mode.endsWith('supplied-source');
  const source=resolved||mode==='bad-source',gap='Missing the catalog test for the delivered reference';
  const x=await ownCompositionReviewFixture(t,false,'normal',undefined,paged,true);
  if(!blocker){
    const original=await readFile(x.peer.binary,'utf8');
    const start=original.indexOf('verdict:',original.indexOf("if(responseKind==='message')output={candidateH:envelope.material.head"));
    const end=original.indexOf('ownerQuestions:[]};',start);
    assert.ok(start>=0&&end>start);
    const missing=mode==='paged-early-gap'?'turn===2':'envelope.peer===null';
    const resolvedFinding=(input:string)=>`${input}.peer?.gaps?.map(g=>({id:g.id,priority:2,
      description:'The submitted test directly checks both catalog entries.',
      evidence:[${input}.material.additionalSources[0].sha256]}))??[]`;
    const owner=mode==='owner-question',concerns=JSON.stringify([gap,...(source?['source:test.mjs']:[])]);
    const answer=source?resolvedFinding('envelope'):'[]';
    await writeFile(x.peer.binary,original.slice(0,start)+`verdict:${missing}?'REWORK_REQUIRED':'PASS',
      report:${missing}?'Missing catalog coverage':'Review finished',
      findings:${answer},coverageGaps:${missing}&&${!owner}?${concerns}:[],ownerQuestions:${missing}&&${owner}?['Keep prior catalog compatibility?']:[]`+
      original.slice(end+'ownerQuestions:[]'.length));
    if(source){
      const path=x.f.delivery.n.config.codexExecutable,program=await readFile(path,'utf8');
      const proof=resolvedFinding('context');
      const revised=program.replace('findings:problem?',`findings:context.peer?(${resolved?proof:proof.replace('context.material.additionalSources[0].sha256',"'incorrect hash'")}):problem?`);
      assert.notEqual(revised,program);
      await writeFile(path,revised);
    }
  }
  await x.authorize();
  const loop=await x.refresh();
  const result=await x.run('review'),expected=resolved?'pass':'needs_evidence';
  assert.equal(result.state,expected);
  const record=x.f.delivery.q.compositionReviewState(x.group.item,x.group.packetId)!.record;
  assert.equal(!!record.material.integration?.reviewPages,paged);
  const wire=async(seat:string)=>(await readFile(join(record.directory,seat,'stdin.ndjson'),'utf8')).trim().split('\n')
    .map(row=>JSON.parse(row)).filter(frame=>['turn/start','session/prompt'].includes(frame.method))
    .map(frame=>JSON.parse((frame.params.input??frame.params.prompt)[0].text));
  const [a,b]=await Promise.all([wire('correctness'),wire('minimality')]);
  for(const [own,other] of [[a,b],[b,a]] as const){
    const reports=own.at(-1).peer.reports;
    assert.equal(reports.length,other.length-1);
    assert.ok(reports.every((report:{candidateH:string})=>report.candidateH===record.material.head));
  }
  const delivered=a.at(-1).peer.reports[mode==='paged-early-gap'?1:0];
  if(mode==='owner-question')assert.deepEqual(delivered.ownerQuestions,['Keep prior catalog compatibility?']);
  else assert.ok(blocker?delivered.findings.some((f:any)=>f.id==='missing-interface'):delivered.coverageGaps.includes(gap));
  const before=await x.modelInputs(),reopened=await x.run('review-status');
  assert.equal(reopened.state,expected);
  assert.deepEqual(reopened.result,result.result);
  assert.deepEqual(await x.modelInputs(),before);
  // Reception runs its own source tick. Hand it the controller before
  // asserting the admission outcome, including on slow Docker hosts.
  await loop.drain();
  if(resolved)await x.group.run();
  else{
    assert.ok(result.result.unresolvedFindings.some((f:any)=>f.id===(blocker?'minimality:missing-interface':mode==='owner-question'?'owner:'+hash('Keep prior catalog compatibility?'):'coverage:'+hash(gap))));
    await assert.rejects(x.group.run,/formal_delivery_composition_review_required/);
  }
  const after=await x.modelInputs();
  assert.deepEqual(after,{...before,receiver:resolved?1:0});
  t.diagnostic(JSON.stringify({mode,paged,otherReports:a.at(-1).peer.reports.length,received:true,
    state:result.state,reopened:reopened.state,receiver:after.receiver}));
});

for(const lost of [false,true])test('a group review with '+(lost?'a dropped initial blocker':'a blocking seat conclusion')+' settles its own resource and leaves reception waiting',realCompositionDocker,async t=>{
  const x=await ownCompositionReviewFixture(t,true,'normal',undefined,false,lost);
  await x.authorize();const loop=await x.refresh();
  const group=await x.run('review');await loop.drain();
  assert.equal(group.state,'needs_evidence',JSON.stringify(group));
  assert.deepEqual(group.result.reviews.map((seat:any)=>seat.report.verdict),['PASS',lost?'PASS':'REWORK_REQUIRED']);
  if(lost)assert.deepEqual(group.result.unresolvedFindings.map((f:any)=>f.id),['minimality:missing-interface']);
  const ref=x.f.delivery.q.compositionReviewState(x.group.item,x.group.packetId)!.record.resources[0]!;
  const {resourceRequestHash}=await import('../../src/resource-contract.js');
  assert.equal(x.f.delivery.q.resources().status(resourceRequestHash(ref)).state,'consumed');
  await assert.rejects(x.group.run,/formal_delivery_composition_review_required/);
  assert.deepEqual(await x.modelInputs(),{correctness:2,impact:2,receiver:0});
});

test('a stopped group recovers both ended reports and closes its original ledger after interruption',realCompositionDocker,async t=>{
  const x=await ownCompositionReviewFixture(t,true),{f,group,plan}=x;
  let close=async()=>{};t.after(()=>close());
  await x.authorize();const loop=await x.refresh();
  const interrupted=t.mock.method(QueueStore.prototype,'finishCompositionReview',()=>{throw new Error('interrupted_before_original_group_result');});
  const {runCompositionReview}=await import('../../src/composition-review.js');
  await assert.rejects(runCompositionReview(f.delivery.q,plan),/interrupted_before_original_group_result/);
  interrupted.mock.restore();
  const pending=f.delivery.q.compositionReviewState(group.item,group.packetId)!;
  assert.equal(pending.result,null);assert.equal(pending.holdsTarget,true);
  assert.deepEqual(await x.modelInputs(),{correctness:2,impact:2,receiver:0});
  await x.run('review-stop');
  const restored=await x.run('review');
  assert.equal(restored.state,'stopped');assert.equal(restored.operation,pending.record.operation);
  assert.equal(restored.knownUnsent,false);assert.equal(restored.holdsTarget,false);
  assert.deepEqual(restored.result.reviews.map((seat:any)=>seat.report.verdict),['PASS','REWORK_REQUIRED']);
  assert.equal(x.resource!.state().settlements.length,1);
  assert.deepEqual(await x.modelInputs(),{correctness:2,impact:2,receiver:0});
  const page=await compositionWorkbench(f.delivery,group,{config:plan.config,scopeIssue:plan.issue.number,
    workflowRevision:plan.workflowRevision,peer:plan.peer,budgets:plan.budgets});
  close=page.close;
  const route='/api/reception/receive-group/review-',base={expectedPacket:group.packetId};
  const fresh=await page.request(route+'prepare',{...base,retry:true});
  assert.ok(fresh.packet>base.expectedPacket&&fresh.proposalSha256);
  assert.equal(fresh.newModelInputs,0);
  const old=await page.report(pending.record.operation);
  assert.deepEqual(old.subject,restored.subject);
  assert.deepEqual(old.result,restored.result);
  assert.deepEqual(await x.modelInputs(),{correctness:2,impact:2,receiver:0});
  await loop.drain();
});

for(const stoppedAfter of ['first-seat','both-seats','one-exchange','first-page'] as const)test(`the normal task page closes a stopped group after ${stoppedAfter}`,realCompositionDocker,async t=>{
  let close=async()=>{};t.after(()=>close());
  const x=await ownCompositionReviewFixture(t,true,'normal',undefined,stoppedAfter==='first-page'),{f,group,plan}=x;
  const page=await compositionWorkbench(f.delivery,group,{config:plan.config,scopeIssue:plan.issue.number,
    workflowRevision:plan.workflowRevision,peer:plan.peer,budgets:plan.budgets},f.remote!.profile.repositoryId);
  close=page.close;
  const route='/api/reception/receive-group/review-',base={expectedPacket:group.packetId};
  const prepared=await page.request(route+'prepare',base),originalApproval=await f.delivery.owner.publish(prepared.proposalSha256);
  const start={...base,proposalSha256:prepared.proposalSha256};
  await page.request(route+'owner-apply',{...start,sourceUrl:originalApproval.url});
  const {ExtraCliSession}=await import('../../src/additional-cli.js'),prompt=ExtraCliSession.prototype.prompt;
  const expected={correctness:stoppedAfter==='one-exchange'||stoppedAfter==='first-page'?2:1,impact:stoppedAfter==='first-seat'?0:1,receiver:0};
  const stopAtPrefix=async()=>{
    const original=f.delivery.q.compositionReviewState(group.item,group.packetId)!;
    assert.deepEqual(await x.modelInputs(),expected);
    await page.request(route+'stop',{...base,operation:original.record.operation});
  };
  let prompts=0;
  const boundary=t.mock.method(ExtraCliSession.prototype,'prompt',async function(this:typeof ExtraCliSession.prototype,...args:Parameters<typeof prompt>){
    prompts++;
    if(stoppedAfter==='first-page'||stoppedAfter==='one-exchange'&&prompts===1)return prompt.apply(this,args);
    const result=stoppedAfter==='both-seats'?await prompt.apply(this,args):null;
    await stopAtPrefix();
    if(result)return result;
    return prompt.apply(this,args);
  });
  const {BoundedCodexSession}=await import('../../src/repair-native.js'),turn=BoundedCodexSession.prototype.turn;
  let pagedTurns=0;
  const pageBoundary=stoppedAfter==='first-page'?t.mock.method(BoundedCodexSession.prototype,'turn',async function(this:typeof BoundedCodexSession.prototype,...args:Parameters<typeof turn>){
    const result=await turn.apply(this,args);
    if(JSON.parse(args[0]).page&&++pagedTurns===1)await stopAtPrefix();
    return result;
  }):null;
  const wait=async()=>{
    const deadline=Date.now()+60000;
    for(;;){
      const s=await page.state();
      if(!s.reception.review.active)return s;
      if(Date.now()>deadline)assert.fail(JSON.stringify(s));
      await delay(1500);
    }
  };
  try{
    await page.request(route+'start',start,202);
    const stopped=await wait();
    assert.equal(stopped.review.state,'stopped',JSON.stringify(stopped));
    assert.equal(stopped.review.holdsTarget,true);
    assert.equal(boundary.mock.callCount(),stoppedAfter==='one-exchange'?2:1);
    if(pageBoundary)assert.equal(pagedTurns,1);
  }finally{boundary.mock.restore();pageBoundary?.mock.restore();}
  await page.reopen();
  const original=f.delivery.q.compositionReviewState(group.item,group.packetId)!,operation=original.record.operation;
  const end=join(original.record.directory,'minimality','exit.json');
  await rename(end,end+'.saved');
  try{
    await page.request(route+'resume',{...base,operation},202);
    assert.equal((await wait()).review.holdsTarget,true);
    assert.equal(f.delivery.q.compositionReviewState(group.item,group.packetId)!.partial,undefined);
    assert.equal(x.resource!.state().settlements.length,0);
  }finally{await rename(end+'.saved',end);}
  await page.request(route+'resume',{...base,operation},202);
  const settled=await wait();
  assert.equal(settled.review.holdsTarget,false,JSON.stringify(settled));
  const old=await page.report(operation);
  assert.equal(old.originalsVerified,true);
  assert.equal(old.result,null);
  assert.equal(old.partialReview.company,'OpenAI');
  if(stoppedAfter!=='first-seat')assert.deepEqual(old.partialTurns.map((turn:any)=>[turn.review.company,turn.phase]),
    [['OpenAI','initial'],['Moonshot','initial'],...(stoppedAfter==='one-exchange'?[['OpenAI','exchange']]:stoppedAfter==='first-page'?[['OpenAI','page']]:[])]);
  assert.equal(old.subject.testedHead,group.composition.subject.testedHead);
  const settlements=x.resource!.state().settlements;
  assert.equal(settlements.length,1);
  assert.equal(JSON.parse(settlements[0]!.body as string).state,'failed');
  await page.request(route+'resume',{...base,operation},202);await wait();
  assert.deepEqual(x.resource!.state().settlements,settlements);
  await assert.rejects(group.run,/formal_delivery_composition_review_required/);
  const fresh=await page.request(route+'prepare',{...base,retry:true});
  assert.ok(fresh.packet>base.expectedPacket&&fresh.proposalSha256);
  assert.notEqual(fresh.proposalSha256,prepared.proposalSha256);
  assert.deepEqual(await page.report(operation),old);
  assert.deepEqual(await x.modelInputs(),expected);
});

test('an original group stop at its review send boundary settles verified zero inputs after reopening',realCompositionDocker,async t=>{
  let closeWorkbench=async()=>{};
  t.after(()=>closeWorkbench());
  const x=await ownCompositionReviewFixture(t,true,'release-cancelled'),{f,group,plan}=x;
  await x.authorize();const loop=await x.refresh();
  const page=await compositionWorkbench(f.delivery,group);closeWorkbench=page.close;
  const effect=QueueStore.prototype.compositionReviewEffect;
  const boundary=t.mock.method(QueueStore.prototype,'compositionReviewEffect',function(this:QueueStore,...args:Parameters<typeof effect>){
    const stopped=JSON.parse(execFileSync(process.execPath,[fileURLToPath(new URL('../../src/composition-cli.js',import.meta.url)),
      'review-stop','--plan',join(f.delivery.root,'fixed-group-review.json')],{encoding:'utf8',timeout:10000}));
    assert.equal(stopped.stopped,true);
    return effect.apply(this,args);
  });
  const {runCompositionReview}=await import('../../src/composition-review.js');
  await assert.rejects(runCompositionReview(f.delivery.q,plan),/formal_composition_review_stopped_or_unresolved/);
  assert.equal(boundary.mock.callCount(),1);
  const original=f.delivery.q.compositionReviewState(group.item,group.packetId)!;
  const originalCapture=join(original.record.directory,'correctness','stdin.ndjson'),held=x.resource!.state();
  assert.equal(held.remaining,0);assert.equal(held.claims.length,1);assert.equal(held.settlements.length,0);
  await page.reopen();
  assert.equal((await page.state()).review.holdsTarget,true);
  const other=await f.makeComposition('next-after-stop',[...f.snapshots].reverse());
  await rename(originalCapture,originalCapture+'.missing');
  try{
    assert.equal((await x.run('review')).state,'stopped');
    assert.deepEqual(f.delivery.q.begin(other.item,'verify-still-occupied').blocked,['target_occupied_or_unknown']);
    assert.deepEqual(x.resource!.state(),held);
  }finally{await rename(originalCapture+'.missing',originalCapture);}
  const stopped=await x.run('review');
  assert.equal(stopped.state,'stopped');assert.equal(stopped.operation,original.record.operation);
  const settled=x.resource!.state();
  assert.equal(settled.remaining,1);assert.equal(settled.claims.length,1);assert.equal(settled.settlements.length,1);
  assert.equal(JSON.parse((settled.settlements[0] as {body:string}).body).state,'cancelled');
  assert.equal((await x.run('review')).operation,original.record.operation);
  assert.deepEqual(x.resource!.state(),settled);
  assert.equal((await page.state()).review.holdsTarget,false);
  const next=f.delivery.q.begin(other.item,'next-after-proven-stop');assert.ok(next.operation,JSON.stringify(next));
  f.delivery.q.evaluate(next.operation);
  await loop.drain();
  await assert.rejects(group.run,/formal_delivery_composition_review_required/);
  assert.deepEqual(await x.modelInputs(),{correctness:0,impact:0,receiver:0});
});

test('a new verified common Issue revision reuses the tested group but needs its own review and authorization',realCompositionDocker,async t=>{
  let closeWorkbench=async()=>{};
  t.after(()=>closeWorkbench());
  const x=await ownCompositionReviewFixture(t),{f,group,plan}=x;
  await x.authorize();const loop=await x.refresh();
  const page=await compositionWorkbench(f.delivery,group);closeWorkbench=page.close;
  const {runCompositionReview}=await import('../../src/composition-review.js');
  const interrupted=t.mock.method(QueueStore.prototype,'finishCompositionReview',()=>{throw new Error('original_group_result_not_registered');});
  await assert.rejects(runCompositionReview(f.delivery.q,plan),/original_group_result_not_registered/);
  interrupted.mock.restore();
  const initial=f.delivery.q.compositionReviewState(group.item,group.packetId)!;
  assert.equal(initial.result,null);assert.equal(initial.holdsTarget,true);
  const originalInputs=await x.modelInputs();
  assert.deepEqual(originalInputs,{correctness:2,impact:2,receiver:0});
  const originals=['correctness','minimality'].map(seat=>join(initial.record.directory,seat,'stdin.ndjson'));
  const originalWires=await Promise.all(originals.map(path=>readFile(path)));

  const remote=await f.remote!.get(),key='repos/'+f.first.live.candidate.repository+'/issues/'+plan.issue.number;
  const body='Revised common acceptance. Independently review the applicability of the same tested integration.';
  await f.remote!.change({related:{...remote.related,[key]:{...remote.related[key],body}}});
  const {authorization,...data}=plan,revised={...data,issue:{...plan.issue,bodySha256:hash(body)}};
  await assert.rejects(x.run('review-prepare',revised),/formal_composition_review_original_active_or_unknown/);
  assert.equal((await page.state()).review.packet,group.packetId);
  const original=await x.run('review');
  assert.equal(original.state,'historical');assert.equal(original.operation,initial.record.operation);
  assert.equal(original.result.approved,true);
  assert.deepEqual(await x.modelInputs(),originalInputs);

  const prepared=await x.run('review-prepare',revised),next=prepared.plan as CompositionReviewPlan;
  assert.notEqual(next.packet,group.packetId);
  assert.equal(next.subjectSha256,plan.subjectSha256);
  assert.equal(prepared.subject.testedHead,group.composition.subject.testedHead);
  assert.equal(prepared.subject.testedTree,group.composition.subject.testedTree);
  const q=f.delivery.q,basis=q.compositionReviewBasis(group.item,next.packet,'fixture');
  assert.equal(basis.git.proof.verificationSha256,group.packet.reportHash);
  assert.equal(basis.verification.planSha256,group.report.planHash);
  assert.deepEqual((await x.run('review-prepare',revised)).plan,next);
  assert.throws(()=>q.formalReceptionReview(group.item,next.packet,'fixture'),/formal_delivery_composition_review_required/);
  await assert.rejects(x.run('review',{...next,authorization}),/owner_confirmation_exact_action_mismatch/);
  assert.deepEqual(await x.modelInputs(),originalInputs);
  const grant=await f.delivery.owner.adopt({kind:'confirm_action',adoption:f.delivery.owner.scope.sha,performerRole:'background',
    request:prepared.action,expiresAt:new Date(Date.now()+3600000).toISOString()});
  const authorised={...next,authorization:grant.sha},result=await x.run('review',authorised);
  assert.equal(result.state,'pass',JSON.stringify(result));assert.notEqual(result.operation,original.operation);
  const current=q.compositionReviewState(group.item,next.packet)!;
  assert.equal(current.record.material.issue.body,body);
  assert.deepEqual(current.record.material.orderedComposition?.subject,initial.record.material.orderedComposition?.subject);
  for(const [seat,method] of [['correctness','turn/start'],['minimality','session/prompt']] as const){
    const raw=await readFile(join(current.record.directory,seat,'stdin.ndjson'),'utf8');
    const inputs=raw.trim().split('\n').map(line=>JSON.parse(line)).filter(frame=>frame.method===method)
      .map(frame=>JSON.parse((frame.params.input??frame.params.prompt)[0].text));
    assert.equal(inputs.length,2);
    assert.equal(inputs[0].peer,null);assert.equal(inputs[0].material.issue.body,body);
    assert.equal(inputs[0].material.head,group.composition.subject.testedHead);
    assert.equal(inputs[1].material.issue.body,body);
  }
  assert.deepEqual(await x.modelInputs(),{correctness:4,impact:4,receiver:0});
  assert.equal((await x.run('review',authorised)).operation,result.operation);
  assert.equal((await x.run('review')).operation,original.operation);
  assert.deepEqual(await x.modelInputs(),{correctness:4,impact:4,receiver:0});
  assert.deepEqual(await Promise.all(originals.map(path=>readFile(path))),originalWires);
  await page.reopen();
  const oldReport=await page.report(original.operation);
  assert.equal(oldReport.state,'historical');assert.deepEqual(oldReport.result,original.result);
  assert.deepEqual((await page.report(result.operation)).result,result.result);
  t.diagnostic(JSON.stringify({H:prepared.subject.testedHead,T:prepared.subject.testedTree,verification:group.packet.reportHash,
    previous:{operation:original.operation,issue:plan.issue.bodySha256},current:{operation:result.operation,issue:next.issue.bodySha256},
    inputs:await x.modelInputs()}));
  await loop.drain();
});

test('a prepared ordinary requirement makes the original group review historical until its newly tested scope is reviewed',
  {...realCompositionDocker,timeout:480000},async t=>{
  const {firstUseProjectWork}=await import('../project-repair/first-use-fixture.js'),{fixtureRoots}=await import('../project-repair/fixture.js');
  const roots:string[]=[];
  fixtureRoots.set(t,roots);
  // This installation already has task linking enabled when its first
  // ordinary operations are registered. Use the normal idle migration.
  const enable=QueueStore.prototype.enableTasks;
  t.mock.method(QueueStore.prototype,'enableTasks',function(this:QueueStore){
    const format=enable.call(this);
    if(!format.duplicate)this.enableTaskLinks();
    return format;
  });
  let closeGroup=async()=>{};
  t.after(async()=>{
    await closeGroup();
    if(('passed' in t&&t.passed===true)&&process.env.TONGXU_MESSAGE_TEST_PRESERVE!=='1')for(const root of roots)await rm(root,{recursive:true,force:true});
    else for(const root of roots)t.diagnostic('Ordinary work originals: '+root);
  });
  await firstUseProjectWork(t,'project-development',false,undefined,undefined,undefined,async member=>{
    const x=await ownCompositionReviewFixture(t,false,'normal',member),{f,group,plan}=x;
    const loop=await x.refresh(),page=await compositionWorkbench(f.delivery,group);
    closeGroup=async()=>{await loop.drain();await page.close();};
    await x.authorize();
    const old=await x.run('review');
    assert.equal(old.state,'pass',JSON.stringify(old));
    const original=f.delivery.q.compositionReviewState(group.item,group.packetId)!;
    const previousWire=await Promise.all(['correctness','minimality'].map(seat=>readFile(join(original.record.directory,seat,'stdin.ndjson'))));
    const before=await x.modelInputs();
    const memberFacts=async()=>{
      const {H,B,target,body,related}=await f.remote!.get();
      return {H,B,target,body,related};
    };
    const originalFacts=await memberFacts();
    const {authorization:_,...fixed}=plan;
    return {
      pending:async()=>{
        assert.deepEqual(await memberFacts(),originalFacts);
        t.diagnostic(JSON.stringify({oldGroupReview:old.operation,memberPR:{H:originalFacts.H,B:originalFacts.B,unchanged:true},ordinaryPreparedAndAwaitingCoverage:true}));
        await assert.rejects(group.run,/formal_composition_work_verification_pending/);
        assert.deepEqual(await x.modelInputs(),before);
        await page.reopen();
        const saved=await page.report(old.operation);
        assert.equal(saved.state,'historical');assert.deepEqual(saved.result,old.result);
        await assert.rejects(x.run('review-prepare',fixed),/formal_composition_work_verification_pending/);
      },
      settled:async criteria=>{
        assert.deepEqual(await memberFacts(),originalFacts);
        const oldCriteria=JSON.parse(previousWire[0]!.toString().trim().split('\n').map(line=>JSON.parse(line))
          .find(frame=>frame.method==='turn/start').params.input[0].text).material.orderedComposition.sources[0].work.criteria;
        assert.notEqual(criteria.requirements.requirementSha256,oldCriteria.requirements.requirementSha256);
        assert.notEqual(criteria.testPlanSha256,oldCriteria.testPlanSha256);
        const reread=await x.run('review-status');
        assert.equal(reread.state,'historical');assert.deepEqual(reread.result,old.result);
        const prepared=await x.run('review-prepare',fixed),next=prepared.plan as CompositionReviewPlan;
        assert.notEqual(next.packet,plan.packet);assert.deepEqual(next.issue,plan.issue);
        assert.equal(prepared.subject.testedHead,group.composition.subject.testedHead);
        assert.equal(prepared.subject.testedTree,group.composition.subject.testedTree);
        assert.equal(f.delivery.q.compositionReviewBasis(group.item,next.packet,'fixture').git.proof.verificationSha256,group.packet.reportHash);
        const grant=await f.delivery.owner.adopt({kind:'confirm_action',adoption:f.delivery.owner.scope.sha,performerRole:'background',
          request:prepared.action,expiresAt:new Date(Date.now()+3600000).toISOString()});
        const newReview=await x.run('review',{...next,authorization:grant.sha}),q=f.delivery.q;
        assert.equal(newReview.state,'pass',JSON.stringify(newReview));assert.notEqual(newReview.operation,old.operation);
        const review=q.compositionReviewState(group.item,next.packet)!;
        for(const [seat,method] of [['correctness','turn/start'],['minimality','session/prompt']] as const){
          const wire=(await readFile(join(review.record.directory,seat,'stdin.ndjson'),'utf8')).trim().split('\n').map(frame=>JSON.parse(frame));
          const input=wire.find(frame=>frame.method===method).params;
          const [ordinary,unassociated]=JSON.parse((input.input??input.prompt)[0].text).material.orderedComposition.sources;
          assert.deepEqual(ordinary.work.criteria,criteria);
          assert.equal(unassociated.work,undefined);
        }
        assert.deepEqual(await Promise.all(['correctness','minimality'].map(seat=>readFile(join(original.record.directory,seat,'stdin.ndjson')))),previousWire);
        assert.deepEqual((await page.report(old.operation)).result,old.result);
        const {intent}=await reserve(f.delivery,'receive',group.item),path=join(f.delivery.root,'new-requirements-reception.json');
        await writeFile(path,canonical({...group.receiver,governance:{authorityIntent:intent,resourceRequests:[]}}));
        const accepted=await receiverMain(['run','--plan',path]);
        assert.equal(accepted.status,'receiver_evaluated',JSON.stringify(accepted));
        const wire=q.receiverState(accepted.operation).input;
        assert.equal(JSON.parse(wire.toString()).data.formalCompositionReview.reference.review.workSha256,review.record.workSha256);
        assert.deepEqual(await x.modelInputs(),{correctness:4,impact:4,receiver:1});
        t.diagnostic(JSON.stringify({member:member.H,group:prepared.subject.testedHead,first:old.operation,
          review:newReview.operation,criteria,receiver:accepted.operation,wireSha256:hash(wire)}));
        await loop.drain();
      }
    };
  });
});

for(const changesBehavior of [false,true])test('same reviewed prefix trees '+(changesBehavior?'cannot carry a new registered behavior':'reuse matching registered behavior'),realCompositionDocker,async t=>{
  const f=await orderedFormalReception(t,false,changesBehavior?'stacked-parent-behavior':'stacked-observed');
  const originals=f.standalone.map(({report})=>report);
  if(!changesBehavior){
    const plan=JSON.parse(await readFile(f.tests,'utf8')),differentPlan=join(f.delivery.root,'changed-definition.json');
    await writeFile(differentPlan,canonical({...plan,tools:plan.tools.map((tool:any)=>({...tool,timeoutMs:tool.timeoutMs+1000}))}));
    const different=await f.makeComposition('changed-definition',f.snapshots,differentPlan);
    assert.deepEqual(different.report.stages.slice(1).map(stage=>stage.tree),originals.map(report=>report.stages.at(-1)!.tree));
    await assert.rejects(different.run,/formal_delivery_composition_review_required/);
    const alternate=process.env.TONGXU_TEST_COMPOSITION_ALTERNATE_IMAGE;
    if(alternate){
      const runtimePlan=join(f.delivery.root,'changed-runtime.json');
      await writeFile(runtimePlan,canonical({...plan,executor:{...plan.executor,image:alternate}}));
      const other=await f.makeComposition('changed-runtime',f.snapshots,runtimePlan);
      const image=async(output:string)=>JSON.parse(await readFile(join(output,'docker-runtime','connection.json'),'utf8')).imageId;
      assert.notEqual(await image(other.verification),await image(f.standalone[1]!.output));
      assert.deepEqual(other.report.stages.at(-1)!.tools[0]!.sampleSet,originals[1]!.stages.at(-1)!.tools[0]!.sampleSet);
      await assert.rejects(other.run,/formal_delivery_composition_review_required/);
      t.diagnostic(JSON.stringify({reviewedImage:await image(f.standalone[1]!.output),combinedImage:await image(other.verification)}));
    }
    assert.equal(await f.delivery.count(),0);
  }
  const group=await f.makeComposition('exact-tree',f.snapshots),final=group.report.stages.at(-1)!;
  assert.deepEqual(originals.map(report=>report.stages.at(-1)!.tree),group.report.stages.slice(1).map(stage=>stage.tree));
  assert.notEqual(final.head,f.H2);
  assert.ok([group.report,...originals].every(report=>report.planHash===group.report.planHash&&report.stages.every(stage=>stage.tools.every(tool=>tool.exitCode===0))));
  const mode=(stage:typeof final)=>stage.tools[0]!.sampleSet!.samples.find(sample=>sample.id==='operating-mode')!.content;
  t.diagnostic(JSON.stringify({trees:group.report.stages.slice(1).map(stage=>stage.tree),standalone:originals.map(report=>mode(report.stages.at(-1)!)),
    combined:group.report.stages.slice(1).map(mode),verification:group.packet.reportHash,plan:group.report.planHash}));
  if(changesBehavior){
    assert.deepEqual(originals.map(report=>mode(report.stages.at(-1)!)),['standard','standard']);
    assert.equal(mode(final),'new-route');
    await assert.rejects(group.run,/formal_delivery_composition_review_required/);
    assert.equal(await f.delivery.count(),0);
  }else{
    const received=await group.run();
    assert.equal(received.status,'receiver_evaluated',JSON.stringify(received));
    const state=f.delivery.q.receiverState(received.operation),wire=await readFile(join(state.receiver.directory,'claude','stdin.ndjson'));
    assert.deepEqual(wire,state.input);
    assert.equal(JSON.parse(wire.toString()).data.formalCompositionReview.reference.git.reuse,'exact-reviewed-trees');
    assert.equal(await f.delivery.count(),1);
  }
});

for(const split of [false,true])test('current ordered formal member reports reach actual composition reception in '+(split?'split queues':'one queue'),realCompositionDocker,async t=>{
  const f=await orderedFormalReception(t,split),group=await f.makeComposition('approved-order',f.snapshots);
  if(split){
    // The final live reader checks this change before using any captured PR
    // report. Refresh the fixture's unchanged registered packet first.
    await sourceTick(f.first.store);
    await f.remote!.change({body:'Changed remote discussion with the original head'});
    try{await assert.rejects(receiverMain(['run','--plan',group.path]),/formal_delivery_source_changed/);}
    finally{await f.remote!.change({body:f.originalBody});}
    await f.remote!.change({target:'other-target'});
    try{await assert.rejects(receiverMain(['run','--plan',group.path]),/formal_delivery_source_changed/);}
    finally{await f.remote!.change({target:f.first.live.candidate.target});}
    const path=join(f.second.store,'queue.sqlite'),missing=path+'.fixture-offline';
    await rename(path,missing);
    try{await assert.rejects(group.run,/formal_delivery_source_unavailable/);}
    finally{await rename(missing,path);}
    assert.equal(await f.delivery.count(),0);
  }else{
    const reversed=await f.makeComposition('reversed-order',[...f.snapshots].reverse());
    assert.notEqual(reversed.composition.sha256,group.composition.sha256);
    await assert.rejects(reversed.run,/formal_delivery_composition_review_required/);
    assert.equal(await f.delivery.count(),0);
  }
  const wrongPlan=join(f.delivery.root,'old-member-order.json');
  await writeFile(wrongPlan,canonical({...group.receiver,memberSources:group.memberSources.map((row,index)=>({...row,
    manifestHash:group.memberSources[1-index]!.manifestHash}))}));
  await assert.rejects(receiverMain(['run','--plan',wrongPlan]),/receiver_subject_plan_mismatch/);
  assert.equal(await f.delivery.count(),0);
  const atEffect:string[]=[];
  const original=QueueStore.prototype.receiverEffect;
  const boundary=t.mock.method(QueueStore.prototype,'receiverEffect',function<T>(this:QueueStore,
    id:string,bindingHash:string,observations:Parameters<typeof original>[2],effect:()=>T,delivery?:Parameters<typeof original>[4]):T{
    return original.call(this,id,bindingHash,observations,()=>{
      for(const member of [f.first,f.second])atEffect.push(stopFormalInOtherProcess(member.store,member===f.first?f.reviewA.operation:f.reviewB.operation));
      return effect();
    },delivery) as T;
  });
  const received=await group.run(),state=f.delivery.q.receiverState(received.operation);
  assert.equal(received.status,'receiver_evaluated',JSON.stringify({status:received.status,reason:received.reason,atEffect}));
  assert.equal(received.receiver.judgment.verdict,'ACCEPT_WITHIN_SCOPE');
  assert.equal(boundary.mock.callCount(),1);
  assert.deepEqual(atEffect,['busy','busy']);
  const sentBytes=await readFile(join(state.receiver.directory,'claude','stdin.ndjson'));
  assert.deepEqual(sentBytes,state.input);
  const sent=JSON.parse(sentBytes.toString()),material=sent.data.formalCompositionReview,reference=material.reference;
  assert.equal(sent.data.formalReview,undefined);
  assert.equal(sent.data.formalReviewReports,undefined);
  assert.deepEqual([reference.subjectSha256,reference.testedHead,reference.testedTree],[group.composition.sha256,group.report.stages.at(-1)!.head,group.report.stages.at(-1)!.tree]);
  assert.deepEqual(reference.prefixes,group.report.stages.map(({index,inputHead,parent,head,tree})=>({index,inputHead,parent,head,tree})));
  assert.deepEqual(reference.members.map((member:any)=>member.manifestSha256),group.composition.subject.members.map(member=>member.manifestHash));
  assert.deepEqual(reference.members.map((member:any)=>member.review.operation),[f.reviewA.operation,f.reviewB.operation]);
  assert.notEqual(reference.members[0].review.operation,reference.members[1].review.operation);
  assert.deepEqual(material.reports.map((member:any)=>member.reviews.map((review:any)=>[review.company,review.report.report])),
    f.reports.map(([a,b])=>[['OpenAI',a],['Moonshot',b]]));
  assert.equal(sent.binding.formalCompositionSha256,hash(canonical(reference)));
  assert.equal(received.receiver.judgment.consumedFormalComposition,sent.binding.formalCompositionSha256);
  assert.equal(received.receiver.judgment.reviewedSubjectSha256,group.composition.sha256);
  assert.equal((await group.run()).receiver.bindingHash,received.receiver.bindingHash);
  assert.equal(await f.delivery.count(),1);

  // The complete original judgment remains readable after a member stop.
  assert.equal(stopFormalInOtherProcess(f.second.store,f.reviewB.operation),'committed');
  const stale=await group.run();
  assert.equal(stale.receiver.judgment.verdict,'ACCEPT_WITHIN_SCOPE');
  assert.equal(stale.receiver.currentMaterialMatches,false);
  assert.equal(await f.delivery.count(),1);
});

test('a newly combined tree still needs its own formal conclusions after both members passed',realCompositionDocker,async t=>{
  const f=await orderedFormalReception(t,false,'separate'),group=await f.makeComposition('new-tree',f.snapshots);
  assert.notEqual(group.composition.subject.testedTree,f.git('rev-parse',f.H2+'^{tree}').trim());
  await assert.rejects(group.run,/formal_delivery_composition_review_required/);
  assert.equal(await f.delivery.count(),0);
  assert.equal(f.delivery.q.status().claims.length,0);
});

test('a formally reviewed final prefix cannot replace an earlier reviewed change',realCompositionDocker,async t=>{
  const f=await orderedFormalReception(t,false,'overwrite'),group=await f.makeComposition('overwritten-prefix',f.snapshots);
  assert.equal(group.composition.subject.testedTree,f.git('rev-parse',f.H2+'^{tree}').trim());
  assert.equal(f.git('diff','--name-only',f.first.live.candidate.H,f.H2,'--','sample.js').trim(),'sample.js');
  await assert.rejects(group.run,/formal_delivery_composition_review_required/);
  assert.equal(await f.delivery.count(),0);
  assert.equal(f.delivery.q.status().claims.length,0);
});

test('two versions of one formal PR keep both prefixes and wait for a composition review',realCompositionDocker,async t=>{
  const f=await orderedFormalReception(t,false),{pr,B}=f.first.live.candidate;
  await f.first.packet({pr,H:f.H2,B});
  const group=await f.makeComposition('historical-member',[f.snapshots[0]!,join(f.first.root,'snapshot-3')]);
  assert.deepEqual(group.composition.subject.members.map(m=>[m.candidate.pr,m.candidate.H]),[[pr,f.first.live.candidate.H],[pr,f.H2]]);
  assert.equal(group.report.stages.length,3);
  await assert.rejects(group.run,/formal_delivery_composition_historical_member_requires_review/);
  assert.equal(await f.delivery.count(),0);
  assert.equal(f.delivery.q.status().claims.length,0);
});

test('a changed head in the separate formal source cannot supply its old composition approval',realCompositionDocker,async t=>{
  const f=await orderedFormalReception(t,true),group=await f.makeComposition('before-new-head',f.snapshots);
  await f.advanceSecond();
  await assert.rejects(group.run,/formal_delivery_review_required/);
  assert.equal(await f.delivery.count(),0);
  assert.equal(f.delivery.q.status().claims.length,0);
});

test('a member stop committed immediately before composition send prevents all actual inputs',realCompositionDocker,async t=>{
  const f=await orderedFormalReception(t,true),group=await f.makeComposition('late-member-stop',f.snapshots);
  const original=QueueStore.prototype.receiverEffect;
  const boundary=t.mock.method(QueueStore.prototype,'receiverEffect',function(this:QueueStore,...args:Parameters<typeof original>){
    assert.equal(stopFormalInOtherProcess(f.second.store,f.reviewB.operation),'committed');
    return original.apply(this,args);
  });
  const result=await group.run();
  assert.equal(boundary.mock.callCount(),1);
  assert.equal(result.reason,'formal_delivery_review_required');
  assert.equal(result.newTaskSent,false);
  assert.equal(await f.delivery.count(),0);
  assert.equal(f.delivery.q.receiverState(result.operation).receiver.phase,'reserved');
  const again=await group.run();
  assert.equal(again.operation,result.operation);
  assert.equal(again.newTaskSent,false);
  assert.equal(boundary.mock.callCount(),1);
  assert.equal(await f.delivery.count(),0);
});

test('registered PR and Issue sources are re-read before new reception or merge effects',async t=>{
  const f=await formalFixture(t),remote=await sourceFixture(t,f.live.candidate.repository);
  const {H,B,target}=f.live.candidate,issue=f.live.issue,issuePath='repos/'+f.live.candidate.repository+'/issues/'+issue.number;
  const setIssue=(body:string)=>remote.change({related:{[issuePath]:{number:issue.number,body,html_url:issue.url}}});
  await remote.change({H,B,target,body:'Original reviewed PR discussion'});
  await setIssue(issue.body);
  f.q.events().configure(Buffer.from(canonical(remote.profile)));
  const review=await dualReview(t,f,{registeredSource:true}),receiver=await receive(f);
  assert.equal(review.phase,'pass',JSON.stringify(review.detail));
  await remote.change({body:'Edited discussion, unchanged commits'});
  await assert.rejects(receiver.run,/formal_delivery_source_changed/);
  await remote.change({body:'Original reviewed PR discussion'});
  await setIssue('Edited requirements, unchanged commits and PR');
  await assert.rejects(receiver.run,/formal_delivery_requirements_changed/);
  assert.equal(await receiver.count(),0);
  assert.equal(f.q.status().claims.length,0);
  await setIssue(issue.body);
  const accepted=await receiver.run(),managed=await merge(t,f,accepted.operation);
  assert.equal(accepted.receiver.judgment.verdict,'ACCEPT_WITHIN_SCOPE');
  await setIssue('A later requirement after reception');
  await assert.rejects(managed.prepare,/formal_delivery_requirements_changed/);
  assert.equal(managed.publisher.requests.some(r=>r.method==='PUT'),false);
  assert.equal(f.q.status().claims.length,0);
  assert.equal((await receiver.run()).receiver.bindingHash,accepted.receiver.bindingHash);
  assert.equal(await receiver.count(),1);
});

test('a labeled emergency pass is retained and cannot authorize either consumer',async t=>{
  const f=await formalFixture(t),receiver=await receive(f),original=await receiver.run(),managed=await merge(t,f,original.operation);
  const emergency=await dualReview(t,f,{emergency:true});
  assert.equal(emergency.phase,'pass',JSON.stringify(emergency.detail));
  assert.equal(emergency.formalPeer?.crossCompany,false);
  assert.equal(emergency.result.formalPeer.mode,'same_company_codex');
  await assert.rejects(managed.prepare,/formal_delivery_review_required/);
  assert.equal(managed.publisher.state().merges,0);
  const current=await f.packet({H:emergency.candidate.H,B:emergency.candidate.B});
  await assert.rejects((await receive(f,current.item)).run,/formal_delivery_review_required/);
  const reopened=await receiverMain(['reconcile','--store',f.store,'--operation',original.operation]);
  assert.equal(reopened.receiver.bindingHash,original.receiver.bindingHash);
  assert.equal(await receiver.count(),1);
});
