import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {BoundedCodexSession} from '../../src/repair-native.js';
import {formalReviewSchema} from '../../src/formal-review-contract.js';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {fixture} from './repair-fixture.js';
import {captureWorkBilling} from '../../src/project-work-current.js';
import {canonical} from '../../src/comparison.js';
import {hash} from '../../src/snapshot.js';
import {prepareExistingCreditApproval,observeFormalSubscription,subscriptionLimit,checkOriginalBilling} from '../../src/formal-subscription.js';
import {QueueFormalRoundHost,type FormalFrozenRequest} from '../../src/formal-review-host.js';

const cap={limit:'0',unit:'credit',used:'0.00',remainingPercent:0,resetsAt:Math.floor(Date.now()/1000)+86400};
const snapshot={planType:'business',limitId:'codex',spendControlReached:true,individualLimit:cap};
const account={account:{type:'chatgpt',planType:'business'},userId:'user'};
const usage={accountId:'workspace',ordinaryUsageAllowed:true,rateLimits:snapshot};
const provider={model_provider:'openai'};
test('ordinary allowance, credits and an arbitrary configuration value are not a zero spend control',()=>{
 assert.equal(subscriptionLimit(account,usage),null);
 for(const individualLimit of [null,{}, {...cap,limit:'unlimited'},{...cap,limit:'1'},{...cap,unit:'usd'},{...cap,resetsAt:1},{...cap,remainingPercent:90}]){
   assert.equal(subscriptionLimit(account,{...usage,rateLimits:{...snapshot,individualLimit,credits:{hasCredits:true},usageCreditsEnabled:false}}),
      'formal_subscription_no_credit_limit');
 }
 assert.equal(subscriptionLimit({account:{planType:'pro'}},usage),'formal_subscription_no_credit_limit');
 assert.equal(subscriptionLimit(account,{...usage,ordinaryUsageAllowed:false}),'ordinary_usage_unavailable');
 assert.equal(subscriptionLimit(account,{...usage,rateLimitsByLimitId:{codex:{...snapshot,spendControlReached:false}}}),'formal_subscription_no_credit_limit');
});

async function subscription(t:Parameters<typeof fixture>[0],limited:boolean,personal=false){
 const f=await fixture(t);
 const cwd=f.root,exe=f.config.codexExecutable;
 const data=personal?available:{...usage,rateLimits:{...snapshot,individualLimit:limited?cap:null,credits:{hasCredits:true}}};
 const script=(await readFile(exe,'utf8'))
   .replace("result={account:{type:'chatgpt'}}","result="+JSON.stringify(personal?pro:account))
   .replace("result={ordinaryUsageAllowed:true}","result="+JSON.stringify(data));
 await writeFile(exe,script);
 const old=join(cwd,'original');
 const seen=await captureWorkBilling(f.config,old,()=>{});
 const evidence=join(old,'capture-status.json'),bytes=await readFile(evidence);
 const config={...f.config,billing:{...f.config.billing,evidence,evidenceSha256:hash(bytes),
     observedAt:new Date(Date.parse(seen.observedAt)-2*86400000).toISOString()}};
 const path=join(cwd,'config-current.json');await writeFile(path,canonical(config));
 const request={config,configRef:{path,sha256:hash(canonical(config))},candidate:{repository:'fixture/project'},
   executionKind:'native_capture',nativePrimaryWorkspace:{},workflowReview:{},directory:cwd,
   authorization:{receive:'receive',implement:'write',test:'test'},workSha256:'a'.repeat(64),aiSelections:{}} as unknown as FormalFrozenRequest;
 return {request,config,evidence,bytes,trace:f.trace,exe,script};
}

test('a new observation preserves the expired original and refuses a changed scope, workspace or live limit',async t=>{
 const {request,config,evidence,bytes,trace}=await subscription(t,true);
 assert.ok(await checkOriginalBilling(request)>86400000);
 const proof=await observeFormalSubscription('example',request,()=>{});
 assert.equal(proof.receipt.originalExpired,true);assert.equal(proof.receipt.creditLimitVerified,true);
 assert.equal(proof.receipt.modelInputs,0);proof.assertCurrent();
 proof.verifyLive(account,provider,usage);
 assert.throws(()=>proof.verifyLive(account,provider,{...usage,accountId:'different'}),/route_changed/);
 assert.throws(()=>proof.verifyLive({...account,userId:'other'},provider,usage),/route_changed/);
 assert.throws(()=>proof.verifyLive(account,{...provider,chatgpt_base_url:'https://example.invalid/'},usage),/route_changed/);
 assert.throws(()=>proof.verifyLive(account,provider,{...usage,rateLimits:{...snapshot,individualLimit:null}}),/no_credit_limit/);
 assert.deepEqual(await readFile(evidence),bytes);
 assert.equal((await readFile(trace,'utf8')).includes('model-input'),false);
 request.authorization.receive='changed';
 assert.throws(proof.assertCurrent,/changed/);
 request.authorization.receive='receive';
 request.candidate.H='f'.repeat(40);assert.throws(proof.assertCurrent,/route_changed/);
 Reflect.deleteProperty(request.candidate,'H');
 proof.assertCurrent();
 const frozen=Date.parse(proof.receipt.observedAt);
 const clock=t.mock.method(Date,'now',()=>frozen+86400001);
 try{assert.throws(proof.assertCurrent,/expired/);}finally{clock.mock.restore();}
 await writeFile(config.billing.evidence,'{}');
 assert.throws(proof.assertCurrent,/changed/);
 await assert.rejects(observeFormalSubscription('example',request,()=>{}),/formal_billing_boundary_unavailable/);
});

test('the host records a blocked read once, never dispatches and does not reinterpret an account balance',async t=>{
 const {request,trace,exe,script}=await subscription(t,false);
 const observations:unknown[]=[];
 const store={state:()=>({stopped:false,workSha256:request.workSha256}),check:()=>{},subscriptionObserved:(_id:string,value:unknown)=>observations.push(value)};
 const q={formalReviews:()=>store};
 const host=new QueueFormalRoundHost(q as never,'example',{...request,prompts:{prompts:{}}} as FormalFrozenRequest,async()=>{},()=>{});
 const check=()=>host['ensureSubscription']();
 await assert.rejects(check,/formal_subscription_no_credit_limit/);
 await assert.rejects(check,/formal_subscription_no_credit_limit/);
 assert.equal(observations.length,1);
 let inputs=0;
 assert.throws(()=>host.submit({} as never,()=>inputs++),/formal_subscription_no_credit_limit/);
 assert.equal(inputs,0);
 await writeFile(exe,script.replace('"individualLimit":null','"individualLimit":'+JSON.stringify(cap)));
 host.retrySubscription();
 await check();
 assert.equal(observations.length,2);
 assert.equal(host['subscription']?.renewAt,cap.resetsAt*1000);
 host.retrySubscription();
 await check();assert.equal(observations.length,2);
 assert.equal((await readFile(trace,'utf8')).includes('model-input'),false);
});

test('a stopped review cannot run a renewal and a new account cannot inherit it',async t=>{
 const {request,trace,exe,script}=await subscription(t,true);
 const before=await readFile(trace);
 await assert.rejects(observeFormalSubscription('example',request,()=>{throw Error('formal_stopped')}),/formal_stopped/);
 assert.deepEqual(await readFile(trace),before);
 await writeFile(exe,script.replace('"accountId":"workspace"','"accountId":"new-workspace"'));
 const changed=await observeFormalSubscription('example',request,()=>{});
 assert.equal(changed.receipt.sameRoute,false);
 assert.throws(changed.assertCurrent,/route_changed/);
});

test('a different login in the same workspace after the source wait blocks the first actual input',async t=>{
 const {request,exe,trace,script}=await subscription(t,true);
 const operation=request.directory,workspace=join(operation,'checkout'),changed=join(operation,'changed');
 await mkdir(workspace);
 await writeFile(exe,script.replace('"userId":"user"','"userId":fs.existsSync('+JSON.stringify(changed)+')?"changed":"user"'));
 const verified=await observeFormalSubscription('example',request,()=>{});
 const candidate={kind:'github-pr' as const,repository:'fixture/project',H:'a'.repeat(40),B:'b'.repeat(40),pr:1,target:'main'};
 let inputs=0;
 const session=await BoundedCodexSession.start({executable:exe,directory:join(operation,'session'),operation,candidate,
   role:'reviewer',system:'Fixture only',inputManifestSha256:hash('fixture'),scopeSource:'fixture',arrangementSource:'fixture',
   disabledMcpServers:[],allowedInstructionSources:[],timeoutMs:3000,executionKind:'fixture',
   nativeProject:{workspace,formalReview:true,verifySubscription:verified.verifyLive},
   beforeTurn:async()=>{await writeFile(changed,'changed');},dispatchGate:effect=>{inputs++;return effect();}});
 try{await assert.rejects(session.turn('{}',candidate,formalReviewSchema),/formal_subscription_route_changed/);}
 finally{await session.close();}
 assert.equal(inputs,0);
 assert.equal((await readFile(trace,'utf8')).includes('model-input'),false);
});

const creditDecision=()=>({ownerDecisionSha256:hash('Explicit owner consent for existing credits'),
 checkedAt:new Date().toISOString(),autoReload:false,otherAutomaticPurchases:false,acceptsUncappedExistingUsage:true,
 until:'first-tested-fix'} as const);
const pro={...account,account:{...account.account,planType:'pro'}};
const available={...usage,rateLimits:{...snapshot,planType:'pro',individualLimit:null,spendControlReached:false,
 credits:{hasCredits:true,unlimited:false,balance:'15.6'}}};

test('a Pro decision permits existing credits in the original review only and records no fictitious cap',async t=>{
 const {request,trace,evidence,bytes}=await subscription(t,false,true);
 const before=await observeFormalSubscription('original',request,()=>{});
 assert.throws(before.assertCurrent,/no_credit_limit/);
 const approval=await prepareExistingCreditApproval('original',1,request,creditDecision());
 const permission={round:1,approval};
 const observed=await observeFormalSubscription('original',request,()=>{},permission);
 observed.assertCurrent();
 assert.equal(observed.receipt.creditLimitVerified,false);
 assert.equal(observed.receipt.existingCreditsApprovalSha256,hash(canonical(approval)));
 assert.equal(observed.receipt.modelInputs,0);
 assert.equal(observed.renewAt,Date.parse(observed.receipt.observedAt)+86400000);
 observed.verifyLive(pro,provider,available);
 assert.throws(()=>observed.verifyLive(account,provider,available),/route_changed/);
 assert.throws(()=>observed.verifyLive(pro,{...provider,chatgpt_base_url:'https://other.invalid'},available),/route_changed/);
 assert.throws(()=>observed.verifyLive(pro,provider,{...available,ordinaryUsageAllowed:false}),/ordinary_usage/);
 for(const change of [{limitId:'other'},{spendControlReached:true},{credits:null},
   {credits:{...available.rateLimits.credits,balance:'-4'}},{credits:{...available.rateLimits.credits,unlimited:true}}])
   assert.throws(()=>observed.verifyLive(pro,provider,{...available,rateLimits:{...available.rateLimits,...change}}),/credit_status_unknown/);
 assert.deepEqual(await readFile(evidence),bytes);
 const original=await readFile(trace);
 for(const [id,round,scope] of [['other',1,request],['original',2,request],
   ['original',1,{...request,authorization:{...request.authorization,receive:'changed'}}],
   ['original',1,{...request,candidate:{...request.candidate,H:'c'.repeat(40)}}],
   ['original',1,{...request,workSha256:hash('other')}]] as const)
   await assert.rejects(observeFormalSubscription(id,scope,()=>{},{round,approval}),/credit_scope_changed/);
 for(const delta of [{autoReload:true},{otherAutomaticPurchases:true},{acceptsUncappedExistingUsage:false},
     {ownerDecisionSha256:null},{until:'publish'},{route:hash('foreign')},{api:true}]){
   await assert.rejects(observeFormalSubscription('original',request,()=>{},
     {round:1,approval:{...approval,...delta} as typeof approval}),/credit_scope_changed/);
 }
 assert.deepEqual(await readFile(trace),original);
});

test('revoking the credit decision inside either send transaction prevents the model input',async t=>{
 const {request}=await subscription(t,false,true);
 request.round=1;
 const approval=await prepareExistingCreditApproval('original',1,request,creditDecision());
 const stage={role:'reviewer',key:'round-1/fact-1-part-2',action:{}} as any;
 for(const resumed of [false,true]){
   let inputs=0,revoked=false;
   const submit=(...args:any[])=>{revoked=true;args.find(a=>typeof a==='function')();};
   const store={state:()=>({stopped:false,workSha256:request.workSha256,existingCredits:approval}),
     check:()=>{},subscriptionObserved:()=>{},existingCreditApproval:()=>revoked?undefined:approval,
     effect:submit,continueInterruptedPage:submit};
   const host=new QueueFormalRoundHost({formalReviews:()=>store} as never,'original',
     {...request,prompts:{prompts:{}},material:{}} as FormalFrozenRequest,async()=>{},()=>{});
   if(resumed)host.pageContinuation={key:stage.key} as never;
   await host['ensureSubscription']();
   assert.throws(()=>host.submit(stage,()=>inputs++),/credit_scope_changed/);
   assert.equal(inputs,0);assert.equal(revoked,true);
 }
});
