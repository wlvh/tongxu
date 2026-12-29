import fileOps from 'node:fs/promises';
import {syncBuiltinESMExports} from 'node:module';
import {checkPreparedProjectTest} from '../../src/project-repair.js';
import {FormalWorkCriteriaChanged,type FormalCombinationBinding} from '../../src/project-work.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,rm,writeFile,readFile,rename,readdir,realpath} from 'node:fs/promises';
import {existsSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {runInNewContext} from 'node:vm';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {DatabaseSync} from 'node:sqlite';
import {ended,formalFixture,assertUnclaimedCapabilityTimeout,assertFormalImpactRevoked} from '../w5/formal-round-fixture.js';
import {startWorkbench} from '../../src/workbench.js';
import {hash} from '../../src/snapshot.js';
import {testProject,bindProjectTestToCandidate,projectModelTestResult} from '../../src/project-repair.js';
import type {AIProvider} from '../../src/ai-catalog.js';
import {canonical} from '../../src/comparison.js';
import {exists,git,ownedProcessGroupEnded,processState,RepairTools} from '../../src/repair-workspace.js';
import {LiveProcess} from '../../src/live-process.js';
import {DockerRuntime} from '../../src/docker-sandbox.js';
import {additionalFixture} from './additional-cli-fixture.js';
import {dualFormalBatch,formalBatch,formalReviewSchema,validateFormalReview,validateFormalVerification} from '../../src/formal-review-contract.js';
import {FormalReviewControls} from '../../src/formal-review-controls.js';
import {FormalReviews,type FormalCaptureGap} from '../../src/formal-review-store.js';
import {verifyCaptureGap} from '../../src/formal-capture-gap.js';
import {QueueFormalRoundHost} from '../../src/formal-review-host.js';
import {AISettings,withAIPreferences,type AIPreferenceSnapshot} from '../../src/ai-settings.js';
import {ProjectWork} from '../../src/project-work.js';
import type {ProjectWorkDraft} from '../../src/project-work-store.js';
import {formalCombinationEvidence,readFormalMaterialPage,reviewPageProtocol} from '../../src/formal-review-material.js';
import {readCombinationReview,readProjectIssueReview,readRecordedRequirementReview,runProjectIssueReview} from '../../src/project-issue-review.js';
import {readCodingWorkflowSource} from '../../src/coding-workflow-source.js';
import {ExtraCliSession} from '../../src/additional-cli.js';
import {IssueImplementationControls,supplementTestPlan} from '../../src/issue-implementation-controls.js';
import {BoundedCodexSession,findingSchema} from '../../src/repair-native.js';
import {QueueStore} from '../../src/queue-store.js';
import {OwnerControls} from '../../src/owner-controls.js';
import {AuthorityRecords} from '../../src/authority-store.js';
import {freezeRepairInbox,type PublishedSupplementCheck} from '../../src/formal-repair-inbox.js';
import {resourceAction} from '../../src/resource-claims.js';
import {resourceRequestHash} from '../../src/resource-contract.js';
import {ResourceRecords} from '../../src/resource-store.js';
import type {ImplementationRequest} from '../../src/issue-implementation.js';
import type {EndedRepairSupplement,SupplementGroup,SupplementTarget} from '../../src/project-chat.js';
import type {ReviewedSupplement,SharedSupplementDecision,SupplementReviewInput} from '../../src/project-supplement-review.js';
import type {SupplementPlanningContext,SupplementPlanningSource} from '../../src/project-supplement-planning.js';
import type {DockerConfig} from '../../src/docker-sandbox.js';
import {dockerProtocolFixture} from '../w2/docker-protocol-fixture.js';
import {receive} from '../merge/formal-delivery-fixture.js';
const unusedDockerFixture={kind:'docker' as const,client:'/fixture/docker-not-launched',endpoint:'unix:///fixture/docker.sock',image:'fixture/node',node:'/usr/bin/node'};
async function publishedH2Handoff(t:test.TestContext,revoke:boolean){
 const f=await formalFixture(t),candidate=f.live.candidate;
 const H1=await git(f.entry.objects,['rev-parse',candidate.H+'^']),H0=candidate.B;
 assert.notEqual(H0,H1);
 assert.equal(await git(f.entry.objects,['merge-base',H0,H1]),H0);
 const target={source:'work-A',requestId:randomUUID(),task:'ordinary-A',operation:randomUUID()};
 const work={id:randomUUID(),account:7,repository:1,nodeId:'R_1',target};
 const issueBodySha256=hash(f.live.issue.body);
 // The mocked publication history still needs a verifiable ordinary test at the reviewed H2.
 const endpoint=process.env.TONGXU_TEST_DOCKER_CONFIG?
   JSON.parse(await readFile(process.env.TONGXU_TEST_DOCKER_CONFIG,'utf8')).endpoint:undefined;
 const docker=await dockerProtocolFixture(t,endpoint),testPlan=join(f.root,'ordinary-h2-plan.json');
 const bytes=canonical({schemaVersion:2,executor:docker.config,tools:[
   {id:'ordinary-value',argv:[docker.config.node,'--input-type=module','--eval',
     "import assert from 'node:assert/strict';import {value} from './sample.js';assert.equal(value,2);"],timeoutMs:10000}
 ]});
 await writeFile(testPlan,bytes);
 const workTest={testPlan,testPlanSha256:hash(bytes),dependencyHash:null};
 const sourceCandidate={kind:'github-pr' as const,...candidate},workspace=f.entry.objects;
 const ordinaryPlan={workspace,candidate:sourceCandidate,project:{...workTest,sourceCandidate,projectFiles:true as const,
   generatedDirectories:[],materialPaths:[],protectedPaths:[],contract:'Run the registered ordinary H2 test.'}};
 const directory=join(f.root,'ordinary-h2-validation'),result=await testProject(workspace,directory,ordinaryPlan.project);
 assert.equal(result.passed,true);
 const workVerification={directory,plan:ordinaryPlan,tests:projectModelTestResult(result),
   binding:await bindProjectTestToCandidate(workspace,sourceCandidate,result)};
 const binding:FormalCombinationBinding={kind:'direct',workId:work.id,version:1,issueBodySha256,H:H0,
   source:{repository:candidate.repository,target:candidate.target,H0,H:H0,B:candidate.B},
   criteria:{requestId:target.requestId,testPlanSha256:workTest.testPlanSha256,requirements:{
     goal:'Preserve the ordinary sample value at the reviewed H2',acceptance:['Run the registered project tests'],requirementSha256:issueBodySha256}}};
 const requestId=randomUUID(),text='Keep this request in its original formal recipient';
 const items=await freezeRepairInbox(f.root,1,work,[{requestId,originalRequestId:requestId,text,receivedAt:new Date().toISOString()}]);
 const originalReport={report:'Original recipient returned without adopting the supplement'};
 const oldScope=f.owner.a.inspectRecordedDecision(f.owner.scope.sha).proposal;
 assert.equal(oldScope.kind,'adopt_scope');
 const scope=()=>f.q.authority().forScope(oldScope.scopeId,{item:f.item,target:candidate.target});
 assert.equal(scope().currentAdoption,f.owner.scope.sha);
 const material={issue:f.live.issue,adoptedScope:{adoption:f.owner.scope.sha},sha256:hash('H2 reviewed material'),sourceEvidence:{materialSha256:hash('H2 observed source')}};
 const independentPath=join(f.root,'independent-h2-plan.json');
 const independentBytes=canonical({schemaVersion:2,executor:docker.config,tools:[
   {id:'independent-review',argv:[docker.config.node,'--check','sample.js'],timeoutMs:10000}
 ]});
 await writeFile(independentPath,independentBytes);
 const project={testPlan:independentPath,testPlanSha256:hash(independentBytes)};
 const publicRecord='H2 repair publication';
 const observation={result:{complete:true},records:[{kind:'pr',body:Buffer.from(JSON.stringify({body:publicRecord}))}]};
 const live={...f.live,evidence:material.sourceEvidence,observation} as typeof f.live;
 const fix=(operation:string,round:number,H:string,nextH:string,previousOperation:string|null)=>({
   operation,executionRound:round,stopped:false,request:{candidate:{...candidate,H},directory:round===1?f.root:f.entry.root,projectWork:work,projectCombination:binding,project,previousOperation},
   stages:[{stage:{key:'round-'+round+'/fix',role:'fix'},dispatched:true,returned:{proof:{native:{company:'OpenAI',sessionId:'fixture-session-'+round}},result:originalReport}}],
   terminal:{result:{status:'awaiting_publication',fix:{H1:nextH,publicRecord,recordSha256:hash(operation)}}}
 });
 const first=fix('first-repair',1,H0,H1,null),second=fix('second-repair',2,H1,candidate.H,first.operation);
 const requirementsSha256=hash('H2 requirements'),reviewed={operation:'reviewed-H2',item:f.item,packet:f.q.formalReviews().currentSource(f.item).packet,stopped:false,resourcesSettled:true,stages:[],
   request:{candidate:{...candidate,requirementsSha256},previousOperation:second.operation,projectWork:work,projectCombination:binding,project,material,projectWorkTest:workTest,projectWorkVerification:workVerification},terminal:{result:{status:'pass'}}};
 const history=[first,second,reviewed],publicationSha=(operation:string)=>hash(operation+' publication');
 // The original publication and returned reports are fixed fixture inputs.
 // The handoff, local Owner projection, and both queue transactions are real.
 t.mock.method(FormalReviews.prototype,'forWorkTarget',(id:string,related:typeof target)=>{
   assert.equal(id,f.entry.id);
   assert.deepEqual(related,target);
   return history.slice();
 });
 t.mock.method(FormalReviews.prototype,'state',(id:string)=>history.find(s=>s.operation===id));
 t.mock.method(FormalReviews.prototype,'sourceForReviewRecords',(id:string)=>({published:{captureSha256:publicationSha(id)}}));
 t.mock.method(FormalReviews.prototype,'originalStageInputIncludes',(id:string,key:string,match:(input:unknown)=>boolean)=>
   id===first.operation&&key==='round-1/fix'&&match({projectSupplements:{items}}));
 t.mock.method(FormalReviewControls.prototype as any,'publishedRepairStep',async(_q:QueueStore,repair:typeof first,next:typeof reviewed)=>({
   operation:repair.operation,round:repair.executionRound,H:next.request.candidate.H,sessionId:'fixture-session-'+repair.executionRound,report:originalReport,
   published:{previousH:repair.request.candidate.H,workspace:f.entry.objects,reviewOperation:next.operation,reviewMaterialSha256:material.sha256,requirementsSha256,
     publicationSha256:publicationSha(repair.operation),fixSha256:repair.terminal.result.fix.recordSha256,testPlans:[],protectedPaths:[],image:'fixture-image',contract:'fixture contract',revisions:[]}
 } satisfies EndedRepairSupplement));
 let beforeRead=async()=>{};
 let knownCriteria=false,checkedCriteria=0,registered:PublishedSupplementCheck|undefined;
 const verifyCriteria=async(actual:FormalCombinationBinding,readTest?:boolean,supplement?:PublishedSupplementCheck)=>{
   assert.deepEqual(actual,binding);
   if(!knownCriteria||canonical(supplement??null)!==canonical(registered??null))throw new Error('formal_original_project_work_changed');
   return Object.assign(()=>{assert.equal(knownCriteria,true);checkedCriteria++;},readTest?{test:workTest}:{});
 };
 const controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>{await beforeRead();return live;},
   undefined,undefined,undefined,undefined,verifyCriteria);
 const read=()=>controls.workRepairInbox(target,requestId,text);
 assert.equal((await read())?.endedRepair,undefined,'a repair whose original criteria cannot be verified keeps its handoff unresolved');
 knownCriteria=true;
 const original=await read(),handoff=original?.endedRepair;
 assert.ok(checkedCriteria>0);
 assert.equal(handoff?.H,candidate.H);
 assert.ok(original&&'repairedH' in original);
 assert.equal(original.repairedH,candidate.H);
 const emergency={...reviewed,operation:'emergency-H2',request:{...reviewed.request,peerMode:'codex-impact'}};
 history[2]=emergency;
 try{
   assert.equal((await read())?.endedRepair,undefined);
   assert.throws(()=>f.q.formalReviews().requireCurrentHandoffReview(emergency),/formal_repair_supplement_current_base_required/);
 }finally{history.push(reviewed);}
 assert.equal((await controls.workRepairInbox(target,randomUUID(),text))?.endedRepair?.H,candidate.H);
 assert.deepEqual(handoff?.published?.ancestors?.map(step=>[step.previousH,step.H]),[[H0,H1]]);
 assert.ok(original&&'recipient' in original);assert.equal(original.recipient?.sessionId,'fixture-session-1');
 if(!revoke){
   // An expired observation lives in the persistent queue across controller
   // reopen. The reader refreshes it before the actual Owner/currentness gate.
   let fresh=false,reads=0;
   const requireCurrent=FormalReviews.prototype.requireCurrentHandoffReview;
   const expired=t.mock.method(FormalReviews.prototype,'requireCurrentHandoffReview',function(this:FormalReviews,...args:Parameters<typeof requireCurrent>){
     if(!fresh)throw new Error('formal_repair_supplement_current_base_required');
     return requireCurrent.apply(this,args);
   });
   try{
     const cold=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>{reads++;fresh=true;return live;},
       undefined,undefined,undefined,undefined,verifyCriteria);
     const restored=await cold.workRepairInbox(target,requestId,text);
     assert.equal(reads,1);
     assert.deepEqual(restored,original);
   }finally{expired.mock.restore();}
 }
 const catalog=join(f.root,'ordinary-catalog.json'),contents=canonical({schemaVersion:1,kind:'tongxu-issue-implementation-catalog',entries:[]});
 await writeFile(catalog,contents);
 const ordinary=await IssueImplementationControls.load(catalog,hash(contents),candidate.repository,async()=>({...f.live.issue,title:'Fixture Issue'}),async()=>{});
 ordinary.setEndedRepair(async(...args)=>(await controls.workRepairInbox(...args))?.endedRepair);
 const split=await QueueStore.create(join(f.root,'separate-ordinary-queue'),candidate.repository),probe=new DatabaseSync(join(f.store,'queue.sqlite'));
 t.after(()=>{probe.close();split.close();});
 const request={continuation:{originalTarget:target,supplement:{id:'supplement-'+requestId,text},endedRepair:handoff}} as ImplementationRequest;
 assert.ok(handoff);
 registered={target,requestId:'supplement-'+requestId,text,ended:handoff};
 assert.equal((await read())?.endedRepair,undefined);
 assert.equal((await controls.workRepairInbox(target,randomUUID(),text))?.endedRepair,undefined);
 await assert.rejects(controls.workRepairInbox(target,requestId,'different receipt text',handoff.operation,undefined,registered),/formal_repair_inbox_binding_changed/);
 assert.deepEqual((await controls.workRepairInbox(target,requestId,text,handoff.operation,undefined,registered))?.endedRepair,handoff);
 const shared=await ordinary['openPublishedHandoff'](f.q,request),separate=await ordinary['openPublishedHandoff'](split,request);
 registered=undefined;
 assert.ok(shared&&separate);t.after(()=>{shared.close();separate.close();});
 let recorded=0,sent=0;
 const send=()=>{assert.throws(()=>probe.exec('BEGIN IMMEDIATE'),/database is locked/);return ++sent;};
 assert.equal(shared.dispatch(()=>{f.q.enableReceiver();recorded++;},send),1);
 assert.equal(separate.dispatch(()=>{split.enableReceiver();recorded++;},send),2);
 try{
   assert.throws(()=>shared.dispatch(()=>{f.q.enableReceiver();recorded++;reviewed.stopped=true;},send),/formal_repair_supplement_current_base_required/);
   assert.deepEqual([recorded,sent],[3,2]);
 }finally{reviewed.stopped=false;}
 let entered!:()=>void,resume!:()=>void;
 const reached=new Promise<void>(resolve=>{entered=resolve;}),hold=new Promise<void>(resolve=>{resume=resolve;});
 beforeRead=async()=>{entered();await hold;};
 const pending=read(),unchanged=canonical(live);
 try{
   await Promise.race([reached,pending.then(result=>assert.fail('handoff did not reach the final awaited source read: '+JSON.stringify(result)))]);
   if(revoke){
     await f.owner.adopt({kind:'revoke',decision:f.owner.scope.sha});
     const revoked=scope();
     assert.equal(revoked.currentAdoption,null);
     assert.equal(revoked.currentScope,null);
     assert.equal(revoked.latestAdoption,f.owner.scope.sha);
     assert.equal(revoked.requests.find(row=>row.proposalSha256===f.owner.scope.sha)?.revoked,true);
     assert.deepEqual(f.q.authority().inspectRecordedDecision(f.owner.scope.sha).proposal,oldScope);
   }else{
     const replacement=await f.owner.adopt({...oldScope,scopeVersion:oldScope.scopeVersion+'-next',previousAdoption:f.owner.scope.sha});
     assert.equal(scope().currentAdoption,replacement.sha);
   }
   assert.equal(canonical(live),unchanged);
 }finally{beforeRead=async()=>{};resume();}
 const blocked=await pending;
 assert.equal(blocked?.reason,'formal_repair_supplement_lineage_pending');
 assert.equal(blocked?.endedRepair,undefined);
 assert.ok(blocked&&'recipient' in blocked);assert.deepEqual(blocked.recipient,original.recipient);
 assert.deepEqual(blocked.report,original.report);
 assert.equal(blocked.adopted,false);
 assert.equal((await read())?.endedRepair,undefined);
 assert.equal((await controls.workRepairInbox(target,randomUUID(),text))?.endedRepair,undefined);
 for(const fence of [shared,separate])assert.throws(()=>fence.dispatch(()=>{recorded++;},send),/formal_repair_supplement_current_base_required/);
 assert.deepEqual([recorded,sent],[3,2]);
 assert.equal((await f.calls()).length,0);
 t.diagnostic(JSON.stringify({scenario:revoke?'revoked':'replacement',candidate:candidate.H,
   ancestor:handoff.published?.ancestors?.[0]?.H,checkedCriteria,validatedSends:sent,
   postSourceChangeSends:0,blocked:blocked?.reason,newModelInputs:0}));
 if(revoke){
   const owner=new OwnerControls([f.sources[0]!.id],f.sources);
   const next=await owner.prepare(f.sources[0]!.id,{
     kind:'goal',scopeVersion:oldScope.scopeVersion+'-next',body:oldScope.body,previousAdoption:f.owner.scope.sha,activeAdoption:null
   });
   const proposal=f.owner.a.proposal(next.proposalSha256).proposal;
   assert.equal(proposal.kind,'adopt_scope');
   assert.equal(proposal.previousAdoption,f.owner.scope.sha);
   assert.equal(scope().currentAdoption,null);
 }
}
test('published H2 handoff rechecks adoption after the live read and holds the formal queue through dispatch',async t=>{
 await t.test('replacement adoption',t=>publishedH2Handoff(t,false));
 await t.test('revocation without replacement',t=>publishedH2Handoff(t,true));
});
async function page(t:test.TestContext){const f=await formalFixture(t),path=join(f.root,'formal-workbench.json');await writeFile(path,JSON.stringify({schemaVersion:1,kind:'tongxu-controlled-workbench',title:'Explicit formal review fixture',goal:'Protocol fixture; no real remote or model',sources:f.sources.map(s=>({...s,title:'Explicit PR #1'})),formalReview:{path:f.catalog,sha256:hash(await readFile(f.catalog))}}));const app=await startWorkbench(path,undefined,{formalSourceReader:async()=>f.live});let closed=false;const close=async()=>{if(!closed){closed=true;await app.close();}};t.after(close);const url=new URL(app.url),headers={Authorization:'Bearer '+url.hash.slice(1)},get=(p:string)=>fetch(url.origin+p,{headers}),post=(p:string,body:unknown,origin=url.origin)=>fetch(url.origin+p,{method:'POST',headers:{...headers,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});return {...f,path,app,url,get,post,close};}
test('a project work candidate can open its exact registered PR review and refuses a different base or requirement',async t=>{
 const f=await page(t),{H}=f.live.candidate,route='/api/formal-review/'+f.entry.id+'/prepare';
 const review=await f.controls.forWork(f.entry.issue,H);
 const current=f.q.formalReviews().currentSource(f.item);
 const registered=JSON.parse(await readFile(join(f.root,'verification-2','verification.json'),'utf8')),tree=await git(f.entry.objects,['rev-parse',H+'^{tree}']);
 assert.equal(current.current,true);
 assert.equal(current.evidenceComplete,true);
 assert.deepEqual(registered.inputs[0].candidate,current.candidate);
 assert.equal(registered.stages.at(-1).tree,tree);
 assert.deepEqual(review,{entry:f.entry.id,source:f.entry.source,candidate:f.live.candidate,tested:{report:registered.id,tree}});
 assert.equal(await f.controls.forWork({...f.entry.issue,bodySha256:'0'.repeat(64)},H),null);
 assert.equal(await f.controls.forWork(f.entry.issue,'0'.repeat(40)),null);
 const plan={requestId:'selected-work',expectedCandidate:review!.candidate};
 const stale=await f.post(route,{...plan,expectedCandidate:{...review!.candidate,B:'1'.repeat(40)}});
 assert.equal((await stale.json() as any).error,'formal_candidate_or_requirements_changed');
 assert.equal(f.q.formalReviews().forEntry(f.entry.id).length,0);
 assert.equal((await f.post(route,plan)).status,200);
 assert.equal((await f.post(route,{...plan,expectedCandidate:{...review!.candidate,B:'1'.repeat(40)}})).status,503);
 assert.equal((await f.calls()).length,0);
});
test('normal workbench freezes the complete formal input, executes one direct PASS, reads full originals and cold-reopens with zero extra inputs',async t=>{const f=await page(t),route='/api/formal-review/'+f.entry.id;const html=await(await fetch(f.url.origin+'/')).text();assert.match(html,/src="\/formal-review.js"/);assert.equal((await fetch(f.url.origin+'/formal-review.js')).status,200);assert.equal((await(await f.get('/api/state')).json() as any).mode,'bounded_formal_review');assert.equal((await f.calls()).length,0);assert.equal((await f.post(route+'/prepare',{requestId:'wrong-origin'},'http://other.invalid')).status,403);assert.equal((await f.post(route+'/prepare',{requestId:'bad-path',path:'/not-permitted'})).status,503);const p=await(await f.post(route+'/prepare',{requestId:'normal-page'})).json() as any;assert.ok(p.operation,JSON.stringify(p));assert.equal((await f.calls()).length,0);assert.equal((await f.post(route+'/start',{operation:p.operation})).status,202);
 let s:any;for(let i=0;i<300;i++){s=await(await f.get('/api/formal-review')).json();if(!s.entries[0].requests[0].controllerActive)break;await new Promise(r=>setTimeout(r,20));}assert.equal(s.entries[0].requests[0].phase,'pass',JSON.stringify(s));const r=await(await f.get('/api/formal-review-report/'+f.entry.id+'/'+p.operation)).json() as any;assert.equal(r.fullStages[0].result.verdict,'PASS');assert.equal((await(await f.get('/api/state')).json() as any).tasks[0].operations.length,0);assert.equal(r.material.localRepairScopeDoesNotLimitReview,true);assert.deepEqual(r.material.changedPaths.sort(),['AGENTS.md','SOP.md','sample.js','test.mjs']);assert.equal((await f.calls()).length,1);await f.close();const cold=await startWorkbench(f.path,undefined,{formalSourceReader:async()=>{throw new Error('read_must_not_query_live_source');}});t.after(()=>cold.close());const u=new URL(cold.url),before=await f.calls(),restored=await(await fetch(u.origin+'/api/formal-review-report/'+f.entry.id+'/'+p.operation,{headers:{Authorization:'Bearer '+u.hash.slice(1)}})).json() as any;assert.deepEqual(restored.fullStages,r.fullStages);assert.deepEqual(await f.calls(),before);
});

async function pagedFormalProject(t:test.TestContext,sameDescription:boolean,count=5){
   const workspace=await realpath(await mkdtemp(join(tmpdir(),'tongxu-blocking-page-')));
   t.after(()=>rm(workspace,{recursive:true,force:true}));
   await git(workspace,['init','--template=','--initial-branch=fixture']);
   const commit=async(message:string)=>{
     await git(workspace,['add','.']);
     await git(workspace,['-c','user.name=fixture','-c','user.email=fixture@localhost','commit','-m',message]);
     return git(workspace,['rev-parse','HEAD']);
   };
   await writeFile(join(workspace,'AGENTS.md'),'Keep the original project rules.');
   await writeFile(join(workspace,'SOP.md'),'Run the registered project checks.');
   if(sameDescription){
     await writeFile(join(workspace,'sample.js'),'export const value=2;\n');
     await writeFile(join(workspace,'test.mjs'),"import {value} from './sample.js'; if(value!==2) throw Error('fixture value');\n");
   }
   const B=await commit('fixture base'),text='A repeatable source line for the explicit paged review fixture.\n'.repeat(4200);
   for(let i=0;i<count;i++)await writeFile(join(workspace,'sample-'+i+'.txt'),text);
   const H=await commit('candidate material requiring pages');
   return {workspace,H,B,issue:{number:72,body:'Preserve the explicit fixture material in the review.',url:'https://github.com/fixture/reception/issues/72'}};
 }

async function dualPrograms(t:test.TestContext,mode:string,executor?:DockerConfig,project?:Parameters<typeof formalFixture>[4],withLedger=false,ledgerMode='normal',ownerObservationAgeMs?:number){
 const f=await formalFixture(t,mode==='fix-clean'?'fix-owner':mode==='fix-late-approved'?'fix-no-change':mode.startsWith('fix')||mode==='replace-fix-wait'?'confirmed':mode==='refuted'?'refuted':'pass',mode==='replace-ended'||withLedger,false,project,mode==='replace-ended'?'timeout-first-capabilities':ledgerMode,ownerObservationAgeMs);
 const peer=await additionalFixture(t,'kimi',mode==='late-peer'?'after-terminal-text':
  ['late-close','fix-late-close','fix-archived-failure'].includes(mode)?'text-during-close':'complete');
 const codex=await readFile(f.n.config.codexExecutable,'utf8');
 await writeFile(f.n.config.codexExecutable,codex.replace("context.candidate??=context.material.candidate;","context.candidate??=context.material.candidate;repairing||=context.stage==='authorized-repair';"));
 const peerCode=await readFile(peer.binary,'utf8');
 const source="if(responseKind==='message')output={messageId:envelope.messageId,consumed:envelope.replyReferences,report:'Explicit '+tool+' fixture complete material report '+turn};";
 const replacement="if(responseKind==='message')output=envelope.batch?{candidateH:envelope.material.candidate.H,batchSha256:envelope.batch.sha256,report:'Independent fixture impact verification',assessments:envelope.batch.findings.map(f=>({id:f.id,decision:'confirmed',report:'Fixture confirms the finding',evidence:['test.mjs']}))}:{candidateH:envelope.material.candidate.H,reviewedInputSha256:envelope.material.sha256,verdict:'PASS',report:'Independent fixture full review',findings:[],coverageGaps:[],ownerQuestions:[]};";
 assert.ok(peerCode.includes(source));await writeFile(peer.binary,peerCode.replace(source,replacement));
 const catalog=JSON.parse(await readFile(f.catalog,'utf8'));catalog.entries[0].workflowContract='coding-loop-v2';
 if(project){
   const entry=catalog.entries[0];
   entry.contextPaths=[];
   entry.repair={...entry.repair,allowedPaths:[],materialPaths:['AGENTS.md','SOP.md'],protectedPaths:[]};
 }
 if(mode==='fix-late-approved'||executor){
   const tests=canonical({schemaVersion:2,executor:executor??unusedDockerFixture,tools:[{id:'fixture-node-tests',argv:[(executor??unusedDockerFixture).node,'--test','test.mjs'],timeoutMs:10000}]});
   await writeFile(f.entry.repair.testPlan,tests);catalog.entries[0].repair.testPlanSha256=hash(tests);
 }
 await writeFile(f.catalog,canonical(catalog));
 return {f,peer};
}

for(const scenario of ['completed','active child','known quota'])test('formal Kimi peer uses an independent native checkout and checks its closure: '+scenario,async t=>{
 const activeChild=scenario==='active child',quota=scenario==='known quota';
 const {f,peer}=await dualPrograms(t,'pass');
 const original=await readFile(peer.binary,'utf8');
 const marker="envelope=JSON.parse(responseKind==='message'?input:input.slice(input.lastIndexOf('\\n')+1))";
 assert.ok(original.includes(marker));
 let code=original.replace(marker,"context=JSON.parse(input),envelope=context.taskAndEvidence")
   .replace("let output;","if(context.workspace!==process.cwd()||context.rolePolicy.source!=='adopted_workflow'||!fs.existsSync('.git'))throw Error('native_peer_workspace_missing');emit({method:'session/update',params:{sessionId:session,update:{sessionUpdate:'tool_call',toolCallId:'native-review-read',status:'completed'}}});let output;");
 if(activeChild)code=code.replace("import fs from 'node:fs';","import fs from 'node:fs';import {spawn} from 'node:child_process';")
   .replace("if(m.method==='session/close'&&","if(m.method==='session/close'){spawn(process.execPath,['-e','setTimeout(()=>{},20000)'],{stdio:'ignore'}).unref();}if(m.method==='session/close'&&");
 if(quota){
   code=code.replace("import fs from 'node:fs';","import fs from 'node:fs';import {createHash} from 'node:crypto';")
     .replace('let output;',''
       +"const dir=process.cwd().replace(/-project-worktree$/,'-initial'),promptId='fixture-provider-prompt',turnId=0,agentId='main';"
       +"const original={type:'turn.ended',agentId,turnId,time:2,reason:'failed',error:{name:'APIProviderQuotaExhaustedError',code:'provider.api_error',message:'Monthly quota used in explicit protocol fixture',retryable:false,details:{statusCode:429}}};"
       +"const promptCompletion={type:'prompt.completed',agentId,promptId,time:3,reason:'failed'};"
       +"const wire=[{type:'turn.prompt',agentId,turnId,promptId,time:1,origin:{kind:'user'},input:[{type:'text',text:input}]},original,promptCompletion].map(row=>JSON.stringify(row)+'\\n').join('');"
       +"const hash=value=>createHash('sha256').update(value).digest('hex');"
       +"fs.writeFileSync(dir+'/provider-wire-'+m.id+'.ndjson',wire);"
       +"fs.writeFileSync(dir+'/provider-failure-'+m.id+'.json',JSON.stringify({reason:'native_provider_subscription_quota_exhausted',turnId,promptId,original,promptCompletion,sessionId:session,requestId:m.id,inputSha256:hash(input),wireSha256:hash(wire),inputSubmitted:true,automaticResend:false}));"
       +"emit({id:m.id,result:{stopReason:'end_turn'}});return;let output;");
   const prompt=ExtraCliSession.prototype.prompt;
   t.mock.method(ExtraCliSession.prototype,'prompt',async function(this:ExtraCliSession,...args:Parameters<typeof prompt>){
     try{return await prompt.apply(this,args);}
     catch(error){
       if(error instanceof Error&&error.message==='external_cli_final_missing')
         throw new Error('native_provider_subscription_quota_exhausted');
       throw error;
     }
   });
 }
 await writeFile(peer.binary,code);
 const register=FormalReviews.prototype.register;
 t.mock.method(FormalReviews.prototype,'register',function(this:FormalReviews,...args:Parameters<typeof register>){
   args[2]={...args[2],nativePeerWorkspace:true};
   return register.apply(this,args);
 });
 const snapshot:AIPreferenceSnapshot={revision:0,scope:{account:{id:7},repository:{id:1,nodeId:'R_1',fullName:'fixture/reception'}},roles:{
  verifier_impact:{tool:'kimi',executable:peer.binary,model:'fixture/model-next',effort:'future-depth',resolvedModel:null,settingsRevision:0,
   role:'verifier_impact',project:{account:7,repository:1,nodeId:'R_1'},catalogObservedAt:new Date().toISOString()}
 }};
 const controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,async()=>{},undefined,()=>snapshot);
 t.after(()=>controls.drain());
 const prepared=await controls.prepare(f.entry.id,'native-peer');
 const state=f.q.formalReviews().state(prepared.operation);
 const workspace=join(state.request.directory,'round-1-impact-project-worktree');
 const capture=join(state.request.directory,'round-1-impact-initial');
 if(activeChild)t.after(async()=>{
   const path=join(capture,'process.json');
   if(!await exists(path))return;
   const pid=JSON.parse(await readFile(path,'utf8')).pid;
   try{process.kill(-pid,'SIGKILL');}catch(error){if((error as NodeJS.ErrnoException).code!=='ESRCH')throw error;}
 });
 await controls.begin(f.entry.id,prepared.operation);
 await waitFor(async()=>!(await controls.report(f.entry.id,prepared.operation)).controllerActive);
 const report=await controls.report(f.entry.id,prepared.operation);
 assert.equal(report.phase,activeChild?'waiting':quota?'needs_evidence':'pass',JSON.stringify(report.detail));
 if(activeChild){
   assert.equal(report.detail.reason,'formal_native_peer_process_group_active_or_unknown');
   assert.equal(report.result,null);
   assert.equal(report.holdsTarget,true);
 }
 assert.equal(await git(workspace,['rev-parse','HEAD']),report.candidate.H);
 assert.equal(JSON.parse(await readFile(join(capture,'launch.json'),'utf8')).cwd,workspace);
 assert.match(await readFile(join(capture,'stdout.ndjson'),'utf8'),/native-review-read/);
 if(quota){
   assert.equal(report.result.reason,'native_provider_subscription_quota_exhausted');
   assert.equal(report.result.captureGap.lanes.find((lane:any)=>lane.role==='verifier_impact').inputs.length,1);
   assert.equal(report.holdsTarget,false);
   const calls=await f.calls();
   await controls.begin(f.entry.id,prepared.operation);
   assert.deepEqual(await f.calls(),calls);
   const after=await controls.prepare(f.entry.id,'after-quota',undefined,true);
   assert.notEqual(after.operation,prepared.operation);
   assert.deepEqual(await f.calls(),calls);
   return;
 }
 assert.equal(new Set(report.fullStages.filter((stage:any)=>stage.role==='verifier_impact').map((stage:any)=>stage.proof.native.sessionId)).size,1);
});

function rewriteFormalTerminal(db:DatabaseSync,operation:string,edit:(result:Record<string,any>)=>void){
 const row=db.prepare("SELECT data FROM events WHERE kind='formal_review_terminal' AND object=?").get(operation) as {data:string};
 const terminal=JSON.parse(row.data).value;
 edit(terminal.result);
 const blob=(value:unknown)=>{
   const bytes=Buffer.from(canonical(value)),sha256=hash(bytes);
   db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(sha256,bytes);
   return sha256;
 };
 db.prepare("UPDATE events SET data=? WHERE kind='formal_review_terminal' AND object=?")
   .run(canonical({value:terminal,sha256:blob(terminal)}),operation);
 const stored=JSON.parse((db.prepare('SELECT result FROM operations WHERE id=?').get(operation) as {result:string}).result);
 const {recordSha256:_,...previous}=stored.formalReview,record={...previous,resultSha256:blob(terminal.result)};
 stored.formalReview={...record,recordSha256:blob(record)};
 const admitted={status:'complete',recordSha256:stored.formalReview.recordSha256};
 db.prepare("INSERT INTO events(kind,object,data,observed_at) VALUES('formal_review_operation_admitted',?,?,?)")
   .run(operation,canonical({value:admitted,sha256:blob(admitted)}),new Date().toISOString());
 db.prepare('UPDATE operations SET result=? WHERE id=?').run(canonical(stored),operation);
}

if(process.env.TONGXU_TEST_DOCKER_CONFIG)for(const passing of [true,false,'read-only','needs_owner','needs_evidence','changed-after-repair'] as const)test(
 passing==='read-only'?'a read-only formal reviewer returns confirmed findings without asking the same restricted session to write':
 'the original native formal reviewer edits its own checkout after handoff and the host tests its Git tree, passing='+passing,async t=>{
 const executor=JSON.parse(await readFile(process.env.TONGXU_TEST_DOCKER_CONFIG!,'utf8')) as DockerConfig;
 const {f,peer}=await dualPrograms(t,'fix-native',executor);
 const grant=await f.owner.adopt({kind:'delegate',adoption:f.owner.scope.sha,roles:['implementer'],
   targets:[],actions:['implement','test'],paths:[],projectFiles:true,resourceRefs:[],
   expiresAt:new Date(Date.now()+3600000).toISOString()});
 const catalog=JSON.parse(await readFile(f.catalog,'utf8'));
 catalog.entries[0].repair.allowedPaths=[];
 catalog.entries[0].authorization.implement=grant.sha;catalog.entries[0].authorization.test=grant.sha;
 const catalogBytes=canonical(catalog);
 await writeFile(f.catalog,catalogBytes);
 const nativePath=f.n.config.codexExecutable,code=await readFile(nativePath,'utf8');
 await writeFile(nativePath,code
   .replace("context.candidate??=context.material.candidate;","context= context.taskAndEvidence??context;context.candidate??=context.material.candidate;")
   .replace("if(m.params.outputSchema.properties.verdict){",
    "if(context.stage==='authorized-repair'){if(process.cwd()!==thread.cwd||!fs.existsSync('AGENTS.md'))throw Error('fixture_native_checkout_missing');fs.writeFileSync('sample.js','export const value="+(passing?4:3)+";\\n');finish({candidateH:context.candidate.H,decision:'repaired',report:'Native fixture change in the original reviewer session'});return;}if(m.params.outputSchema.properties.verdict){"));
 const later=passing==='needs_owner'||passing==='needs_evidence'||passing==='changed-after-repair';
 if(later){
   const original=await readFile(nativePath,'utf8');
   await writeFile(nativePath,original.replace("if(context.stage==='authorized-repair'){",
     `if(context.checkpoint==='after-original-repair'){
        if(!context.previousRepair||!context.projectSupplements.items.length)throw Error('missing original change');
        ${passing==='changed-after-repair'?"fs.appendFileSync('sample.js','// additional edit');":''}
        finish({candidateH:context.candidate.H,decision:'${passing==='needs_evidence'?passing:'needs_owner'}',report:'Follow-up depends on a business choice.'});return;
     }if(context.stage==='authorized-repair'){`));
   const requestId=randomUUID();
   t.mock.method(QueueFormalRoundHost.prototype,'repairInbox',async (_read:unknown,checkpoint?:string)=>
     checkpoint==='after-repair'?[{requestId,originalRequestId:requestId,text:'Change retention policy',receivedAt:new Date().toISOString()}]:[]);
 }
 const register=FormalReviews.prototype.register;
 t.mock.method(FormalReviews.prototype,'register',function(this:FormalReviews,...args:Parameters<typeof register>){
   assert.equal(args[2].project.projectFiles,true);
   args[2]={...args[2],nativePrimaryWorkspace:passing==='read-only'?{restriction:'read-only'}:{},project:{...args[2].project,nativeWorkingTree:true}};
   return register.apply(this,args);
 });
 const snapshot:AIPreferenceSnapshot={revision:0,scope:{account:{id:7},repository:{id:1,nodeId:'R_1',fullName:'fixture/reception'}},roles:{
  verifier_impact:{tool:'kimi',executable:peer.binary,model:'fixture/model-next',effort:'future-depth',resolvedModel:null,settingsRevision:0,
   role:'verifier_impact',project:{account:7,repository:1,nodeId:'R_1'},catalogObservedAt:new Date().toISOString()}
 }};
 const controls=await FormalReviewControls.load(f.catalog,hash(catalogBytes),f.sources,undefined,async()=>f.live,async()=>{},undefined,()=>snapshot);
 t.after(()=>controls.drain());
 const prepared=await controls.prepare(f.entry.id,'original-native-formal-fix');
 await controls.begin(f.entry.id,prepared.operation);
 await waitFor(async()=>!(await controls.report(f.entry.id,prepared.operation)).controllerActive);
 let report=await controls.report(f.entry.id,prepared.operation);
 const operation=f.q.formalReviews().state(prepared.operation).request.directory;
 if(later){
   const ws=join(operation,'project','workspace');
   assert.equal(await git(ws,['rev-parse','HEAD']),report.candidate.H);
   assert.match(await readFile(join(ws,'sample.js'),'utf8'),/value=4/);
   if(passing==='changed-after-repair'){
     assert.equal(report.detail.reason,'formal_native_fix_report_change_mismatch');
     assert.equal(report.holdsTarget,true);assert.equal(await exists(join(ws,'.git','tongxu-writer.json')),true);
     return;
   }
   assert.equal(report.phase,passing==='needs_owner'?'owner_decision':'needs_evidence',JSON.stringify(report.detail));
   assert.equal(report.result.report.decision,passing);
   assert.equal(report.result.fix,undefined);
   assert.equal(report.holdsTarget,false);
   assert.equal(report.resourcesSettled,true);
   assert.equal(await exists(join(ws,'.git','tongxu-writer.json')),false);
   assert.equal(report.fullStages.at(-2)?.result.decision,'repaired');
   assert.equal(report.fullStages.at(-1)?.key,'round-1/fix-supplement');
   assert.deepEqual(report.result.preservedRepair.changedPaths,['sample.js']);
   const calls=await f.calls();
   assert.deepEqual((await controls.report(f.entry.id,prepared.operation)).result,report.result);
   assert.deepEqual(await f.calls(),calls);
   return;
 }
 if(passing==='read-only'){
   assert.equal(report.phase,'needs_evidence',JSON.stringify(report.detail));
   assert.equal(report.result.reason,'formal_read_only_repair_unavailable');
   assert.equal(report.holdsTarget,false);assert.equal(report.resourcesSettled,true);
   assert.ok(report.result.synthesis.assessments.some((a:any)=>a.decision==='confirmed'));
   assert.equal(report.fullStages.some((s:any)=>s.role==='fix'),false);
   assert.equal(await git(join(operation,'project/workspace'),['rev-parse','HEAD']),report.candidate.H);
   assert.equal(await exists(join(operation,'project/workspace/.git/tongxu-writer.json')),false);
   return;
 }
 if(!passing){
   const calls=await f.calls();
   assert.equal(report.canCloseEndedFix,true,JSON.stringify(report.detail));
   await controls.begin(f.entry.id,prepared.operation);
   await waitFor(async()=>!(await controls.report(f.entry.id,prepared.operation)).controllerActive);
   report=await controls.report(f.entry.id,prepared.operation);
   assert.equal(report.phase,'fix_validation_failed',JSON.stringify(report.detail));
   assert.equal(report.result.fix,undefined);
   const workspace=join(operation,'project','workspace');
   assert.equal(await git(workspace,['rev-parse','HEAD']),report.candidate.H);
   assert.match(await readFile(join(workspace,'sample.js'),'utf8'),/value=3/);
   assert.equal(await exists(join(workspace,'.git','tongxu-writer.json')),false);
   assert.deepEqual(await f.calls(),calls);
   return;
 }
 assert.equal(report.phase,'awaiting_publication',JSON.stringify(report.detail));
 assert.equal(report.result.fix.tested.passed,true);
 assert.notEqual(report.result.fix.H1,report.candidate.H);
 const initial=report.fullStages.find((stage:any)=>stage.key==='round-1/correctness-initial');
 const fix=report.fullStages.find((stage:any)=>stage.key==='round-1/fix');
 assert.equal(fix.proof.native.sessionId,initial.proof.native.sessionId);
 assert.equal(fix.proof.native.threadId,initial.proof.native.threadId);
 const workspace=report.result.fix.workspace;
 const launch=JSON.parse(await readFile(join(operation,'round-1-correctness-initial','launch.json'),'utf8'));
 assert.equal(launch.cwd,workspace);
 assert.deepEqual(launch.args,['app-server','--listen','stdio://']);
 assert.equal(await git(workspace,['rev-parse','HEAD']),report.result.fix.H1);
 assert.equal(await exists(join(workspace,'.git','tongxu-writer.json')),false);
});

async function coldFormalFix(f:Awaited<ReturnType<typeof formalFixture>>,operation:string){
 const path=join(f.root,'failure-review-workbench.json'),route='/api/formal-review/'+f.entry.id;
 await writeFile(path,canonical({schemaVersion:1,kind:'tongxu-controlled-workbench',title:'Explicit formal failure fixture',
   goal:'Inspect the original fix only',sources:f.sources.map(s=>({...s,title:'Fixture PR'})),formalReview:{path:f.catalog,sha256:hash(await readFile(f.catalog))}}));
 await f.controls.drain();
 const app=await startWorkbench(path,undefined,{formalSourceReader:async()=>{throw new Error('fixture_live_source_not_available_for_close');}});
 const url=new URL(app.url),headers={Authorization:'Bearer '+url.hash.slice(1),Origin:url.origin,'Content-Type':'application/json'};
 const read=async()=>{
   const response=await fetch(url.origin+'/api/formal-review-report/'+f.entry.id+'/'+operation,{headers});
   assert.equal(response.status,200);
   return await response.json() as any;
 };
 const settle=async()=>{
   const response=await fetch(url.origin+route+'/start',{method:'POST',headers,body:canonical({operation})});
   assert.equal(response.status,202,await response.text());
   const deadline=Date.now()+20000;
   do{
     const report=await read();
     if(!report.controllerActive)return report;
     await new Promise(resolve=>setTimeout(resolve,35));
   }while(Date.now()<deadline);
   return assert.fail('formal fix close did not return');
 };
 return {read,settle,close:()=>app.close()};
}

async function assertFormalFailureClosed(t:test.TestContext,f:Awaited<ReturnType<typeof formalFixture>>,operation:string,
  kind:'independent'|'ordinary'|'supplement'){
 const before=f.q.formalReviews().state(operation),validation=before.failedFix?.validation;
 assert.ok(validation);assert.equal(validation.tests.at(-1)!.kind,kind);
 const root=join(before.request.directory,'project'),lock=join(root,'workspace/.git/tongxu-writer.json');
 const lease=await readFile(lock),calls=await f.calls(),testPath=join(validation.tests.at(-1)!.directory,'result.json');
 const wires=before.stages.filter((s:any)=>s.stage.key.endsWith('-initial')).map((s:any)=>join(s.stage.directory,'stdin.ndjson')) as string[];
 const initialWires=await Promise.all(wires.map(path=>readFile(path)));
 const test=await readFile(testPath),edited=await readFile(join(root,'workspace/sample.js'));
 const fixStage=before.stages.find((stage:any)=>stage.stage.key===validation.reportStage);
 const noTests=t.mock.method(DockerRuntime.prototype,'run',()=>assert.fail('cold close ran a new Docker test'));
 const app=await coldFormalFix(f,operation);
 try{
   assert.equal((await app.read()).phase,'waiting');
   const result=await app.settle();
   assert.equal(result.phase,'fix_validation_failed',JSON.stringify(result.detail));
   assert.equal(result.holdsTarget,false);assert.equal(result.resourcesSettled,true);assert.equal(result.canCloseEndedFix,false);
   assert.equal(result.result.validation.kind,kind);
   assert.deepEqual(result.result.report,fixStage.returned.result);
   assert.deepEqual((await app.settle()).result,result.result);
   assert.equal(await exists(lock),false);
   const saved=join(validation.lease.operation,'ownership-history',validation.lease.generation);
   assert.deepEqual(await readFile(saved+'-lock.json'),lease);
   assert.equal(JSON.parse(await readFile(saved+'-released.json','utf8')).outcome,'fix_validation_failed');
 }finally{await app.close();}
 assert.equal(noTests.mock.callCount(),0);noTests.mock.restore();
 assert.equal(f.q.status().claims.some((claim:any)=>claim.operation===operation),false);
 assert.equal(await git(join(root,'workspace'),['rev-parse','HEAD']),before.request.candidate.H);
 assert.deepEqual(await readFile(testPath),test);
 assert.deepEqual(await readFile(join(root,'workspace/sample.js')),edited);
 assert.deepEqual(await Promise.all(wires.map(path=>readFile(path))),initialWires);
 assert.deepEqual(await f.calls(),calls);
}

async function withholdOnlyFixtureTestStdout(operation:string){
 const root=join(operation,'tests'),tests=(await readdir(root)).filter(name=>name.startsWith('tool-'));
 assert.equal(tests.length,1);
 const stdout=join(root,tests[0]!,'tool-0','stdout');
 await rename(stdout,stdout+'.retained');
 return stdout;
}

for(const mode of ['authorized','latest-test-failed','latest-test-missing','latest-test-missing-exited-writer','fix-source-read-failed','file-scope','revoked','stopped'] as const)test('dual original project repair checks the declared files and current delegation '+mode,async t=>{
 const permitted=mode!=='file-scope';
 const exitedWriter=mode==='latest-test-missing-exited-writer',missingLatestTest=mode==='latest-test-missing'||exitedWriter;
 const config=JSON.parse(await readFile(process.env.TONGXU_TEST_DOCKER_CONFIG!,'utf8'));
 const docker=await dockerProtocolFixture(t,config.endpoint);
 const {f,peer}=await dualPrograms(t,'fix',docker.config,undefined,mode==='authorized'||mode==='latest-test-failed');
 if(f.ledger){
   // Three original claims: first analysis, authorized repair and independent second analysis.
   const db=new DatabaseSync(join(f.ledger.root,'original-fixture.sqlite'));
   try{db.prepare('UPDATE capacity SET n=3').run();}finally{db.close();}
 }
 const catalog=JSON.parse(await readFile(f.catalog,'utf8')),entry=catalog.entries[0];
 entry.repair.allowedPaths=[];
 entry.repair.protectedPaths=['test.mjs','AGENTS.md','SOP.md'];
 if(permitted){
   const grant=await f.owner.adopt({kind:'delegate',adoption:f.owner.scope.sha,roles:['implementer'],actions:['implement','test'],
     projectFiles:true,paths:[],targets:[],resourceRefs:f.ledger?[f.ledger.profile.resources[0]!.ref]:[],expiresAt:new Date(Date.now()+3600000).toISOString()});
   entry.authorization.implement=entry.authorization.test=grant.sha;
 }
 await writeFile(f.catalog,canonical(catalog));
 const script=await readFile(f.n.config.codexExecutable,'utf8'),marker="else if(stage==='tongxu_replace_file'){";
 assert.ok(script.includes(marker));
 let program=script.replace(marker,`else if(stage==='tongxu_replace_file'){
     tool('tongxu_create_file',{path:'temporary-test.mjs',text:'temporary',mode:'100644'});return;
   }else if(stage==='tongxu_create_file'&&v.path==='temporary-test.mjs'){
     tool('tongxu_rename_file',{path:v.path,destination:'renamed-test.mjs',expectedSha256:v.afterSha256});return;
   }else if(stage==='tongxu_rename_file'){
     tool('tongxu_delete_file',{path:v.destination,expectedSha256:v.beforeSha256});return;
   }else if(stage==='tongxu_delete_file'){
     tool('tongxu_create_file',{path:'final.test.mjs',text:"import assert from 'node:assert/strict';import {value} from './sample.js';assert.equal(value,4);",mode:'100644'});return;
   }else if(stage==='tongxu_create_file'){tool('tongxu_run_tests',{});return;}`+marker)
   .replace("stage=name;log({kind:'tool-request'","stage=name;const serial=globalThis.serial=(globalThis.serial??0)+1;log({kind:'tool-request'")
   .replace("id:'tool-'+current+'-'+name","id:'tool-'+current+'-'+name+'-'+serial")
   .replace("callId:'call-'+process.pid+'-'+turn+'-'+name","callId:'call-'+process.pid+'-'+turn+'-'+name+'-'+serial");
 if(mode==='latest-test-failed'){
   const afterTests="else finish({candidateH:context.candidate.H,decision:repairing?";
   assert.ok(program.includes(afterTests));
   program=program.replace(afterTests,`else if(repairing&&stage==='tongxu_run_tests'&&!globalThis.testedOnce){
       globalThis.testedOnce=true;tool('tongxu_read_file',{path:'sample.js'});return;
     }`+afterTests).replace("if(stage==='tongxu_read_file'){readHash",`if(stage==='tongxu_read_file'&&globalThis.testedOnce){
       tool('tongxu_replace_file',{path:'sample.js',expectedSha256:v.sha256,text:'export const value=5;'});return;
     }if(stage==='tongxu_read_file'){readHash`).replace("else if(stage==='tongxu_replace_file'){",`else if(stage==='tongxu_replace_file'&&globalThis.testedOnce){
       tool('tongxu_run_tests',{});return;
     }else if(stage==='tongxu_replace_file'){`);
 }
 await writeFile(f.n.config.codexExecutable,program);
 const snapshot:AIPreferenceSnapshot={revision:0,scope:{account:{id:7},repository:{id:1,nodeId:'R_1',fullName:'fixture/reception'}},roles:{
   verifier_impact:{tool:'kimi',executable:peer.binary,model:'fixture/model-next',effort:'future-depth',resolvedModel:null,settingsRevision:0,
   role:'verifier_impact',project:{account:7,repository:1,nodeId:'R_1'},catalogObservedAt:new Date().toISOString()}
 }};
 f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,async()=>{},undefined,()=>snapshot);
 let missingStdout:string|undefined,originalWriterPid=process.pid;
 if(mode==='latest-test-missing'){
   const commit=QueueFormalRoundHost.prototype.commitFix;
   t.mock.method(QueueFormalRoundHost.prototype,'commitFix',async function(this:QueueFormalRoundHost,...args:Parameters<typeof commit>){
     assert.equal(args[1].gate.lease.controllerPid,process.pid);
     missingStdout=await withholdOnlyFixtureTestStdout(args[1].gate.operation);
     return commit.apply(this,args);
   });
 }
 if(mode==='fix-source-read-failed'){
   const commit=QueueFormalRoundHost.prototype.commitFix;
   t.mock.method(QueueFormalRoundHost.prototype,'commitFix',async function(this:QueueFormalRoundHost,...args:Parameters<typeof commit>){
     const refresh=t.mock.method(this,'refresh',async()=>{throw new Error('fixture_original_source_unavailable');});
     try{return await commit.apply(this,args);}finally{refresh.mock.restore();}
   });
 }
 let checkedProtectedAndCollision=false;
 if(mode==='authorized'){
   const call=RepairTools.prototype.call;
   t.mock.method(RepairTools.prototype,'call',async function(this:RepairTools,...args:Parameters<typeof call>){
     const result=await call.apply(this,args),input=args[0];
     if(input.tool==='tongxu_create_file'&&input.arguments.path==='temporary-test.mjs'){
       const before=await this.check();
       await assert.rejects(call.call(this,{tool:'tongxu_delete_file',arguments:{path:'test.mjs',expectedSha256:before['test.mjs']!.sha256},callId:'protected-check'}),/project_file_change_denied/);
       await assert.rejects(call.call(this,{tool:'tongxu_rename_file',arguments:{path:'temporary-test.mjs',destination:'sample.js',expectedSha256:before['temporary-test.mjs']!.sha256},callId:'collision-check'}),/project_file_change_denied/);
       assert.deepEqual(await this.check(),before);
       checkedProtectedAndCollision=true;
     }
     return result;
   });
 }
 const readGate=QueueFormalRoundHost.prototype.reviewGate;
 let checkedReadOnly=false;
 t.mock.method(QueueFormalRoundHost.prototype,'reviewGate',async function(this:QueueFormalRoundHost){
   const gate=await readGate.call(this);
   await assert.rejects(gate.call({tool:'tongxu_create_file',arguments:{path:'pre-handoff.txt',mode:'100644',text:'fixture'},callId:'readonly-check'}),/formal_readonly_review_tool_required/);
   checkedReadOnly=true;return gate;
 });
 if(mode==='revoked'||mode==='stopped'){
   const check=QueueFormalRoundHost.prototype.fixAvailable;
   t.mock.method(QueueFormalRoundHost.prototype,'fixAvailable',async function(this:QueueFormalRoundHost){
     if(mode==='revoked')await f.owner.adopt({kind:'revoke',decision:entry.authorization.implement});
     else f.q.control('scope','implementation','stopped','Fixture stopped before repair');
     return check.call(this);
   });
 }
 const prepared=await f.controls.prepare(entry.id,'project-fix');
 if(exitedWriter){
   // The original writer must take its own real lock in the child. Cold
   // recovery will inspect the same lock and the same missing stdout.
   const launcher=join(f.root,'formal-writer-missing-stdout.mjs'),input=join(f.root,'formal-writer-missing-stdout.json');
   await writeFile(input,canonical({catalog:f.catalog,sources:f.sources,entry:entry.id,live:f.live,snapshot,operation:prepared.operation}));
   await writeFile(launcher,`
     import assert from 'node:assert/strict';
     import {readFile,readdir,rename} from 'node:fs/promises';
     import {join} from 'node:path';
     import {FormalReviewControls} from ${JSON.stringify(new URL('../../src/formal-review-controls.js',import.meta.url).href)};
     import {QueueFormalRoundHost} from ${JSON.stringify(new URL('../../src/formal-review-host.js',import.meta.url).href)};
     import {hash} from ${JSON.stringify(new URL('../../src/snapshot.js',import.meta.url).href)};
     ${withholdOnlyFixtureTestStdout.toString()}
     const data=JSON.parse(await readFile(process.argv[2],'utf8'));
     const controls=await FormalReviewControls.load(data.catalog,hash(await readFile(data.catalog)),data.sources,undefined,
       async()=>data.live,async()=>{},undefined,()=>data.snapshot);
     const commit=QueueFormalRoundHost.prototype.commitFix;
     let stdout;
     QueueFormalRoundHost.prototype.commitFix=async function(...args){
       assert.equal(this.operation,data.operation);
       assert.equal(args[1].gate.lease.controllerPid,process.pid);
       stdout=await withholdOnlyFixtureTestStdout(args[1].gate.operation);
       return commit.apply(this,args);
     };
     try{
       await controls.begin(data.entry,data.operation);
       const active=controls['active'].get(data.operation);
       assert.ok(active);
       await assert.rejects(active,/ENOENT.*stdout/);
       assert.ok(stdout);
     }finally{await controls.drain();}
     process.stdout.write(JSON.stringify({pid:process.pid,stdout})+'\\n');
   `);
   const {stdout}=await promisify(execFile)(process.execPath,[launcher,input],{timeout:90000,maxBuffer:1024*1024});
   const child=JSON.parse(stdout);
   originalWriterPid=child.pid;missingStdout=child.stdout;
   assert.notEqual(originalWriterPid,process.pid);
   assert.equal(processState(originalWriterPid),'ended');
 }else await f.controls.begin(entry.id,prepared.operation);
 // The authorized route also performs the file operations and registered Docker tests.
 const report=await ended(f,prepared.operation,mode==='authorized'?120000:undefined),state=f.q.formalReviews().state(prepared.operation);
 const stage=state.stages.find((s:any)=>s.stage.key==='round-1/correctness-initial')!;
 const wire=(await readFile(join(stage.stage.directory,'stdin.ndjson'),'utf8')).trim().split('\n').map(s=>JSON.parse(s));
 const declared=wire.find(s=>s.method==='thread/start').params.dynamicTools.map((s:any)=>s.name);
 if(!exitedWriter)assert.equal(checkedReadOnly,true);
 assert.equal(declared.includes('tongxu_rename_file'),permitted);
 const {freezeReceiverWorkflow}=await import('../../src/receiver.js');
 const plan=JSON.parse(await readFile(join(f.root,'plan.json'),'utf8'));
 await assert.rejects(freezeReceiverWorkflow({...plan,item:f.item},f.q,state.packet),/formal_delivery_review_required/);
 if(mode==='fix-source-read-failed'){
   assert.equal(report.phase,'waiting');assert.equal(report.detail.reason,'fixture_original_source_unavailable');
   assert.equal(state.failedFix,undefined);assert.equal(state.terminal,null);
   const raw=await f.calls(),dockerCalls=(await docker.read()).calls;
   const app=await coldFormalFix(f,prepared.operation);
   try{
     const observed=await app.settle();
     assert.equal(observed.result,null);
     assert.equal(observed.holdsTarget,true);
   }finally{await app.close();}
   assert.deepEqual(await f.calls(),raw);assert.deepEqual((await docker.read()).calls,dockerCalls);
   return;
 }
 if(mode==='latest-test-failed'||missingLatestTest){
   assert.equal(report.phase,'waiting',JSON.stringify(report.detail));
   assert.equal(state.terminal,null);
   const root=join(state.request.directory,'project','operation','tests');
   const results=await Promise.all((await readdir(root)).filter(name=>name.startsWith('tool-')).map(async name=>
     JSON.parse(await readFile(join(root,name,'result.json'),'utf8'))));
   assert.ok(results.some(result=>result.passed===true));
   if(mode==='latest-test-failed'){
     assert.equal(report.detail.reason,'formal_fixed_candidate_tests_failed');
     assert.ok(results.some(result=>result.executionHealthy&&result.passed===false));
   }else assert.match(report.detail.reason,/ENOENT.*stdout/);
   assert.equal(await exists(join(root,'formal-final')),false);
   assert.equal(await git(join(state.request.directory,'project','workspace'),['rev-parse','HEAD']),state.request.candidate.H);
   const operation=prepared.operation,claim=()=>f.q.status().claims.find((row:any)=>row.operation===operation);
   const originalClaim=claim(),inputs=await f.calls(),peerInputs=await peer.calls(),dockerCalls=(await docker.read()).calls;
   assert.ok(originalClaim);
   const app=await coldFormalFix(f,operation);
   try{
     if(mode==='latest-test-failed'){
       assert.ok(state.failedFix);assert.equal(state.failedFix.generation,originalClaim.generation);
       assert.equal(state.resourcesSettled,false);
       const failed=state.failedFix.validation.tests.at(-1)!;
       const output=join(failed.directory,'tool-0','stdout');
       await rename(output,output+'.hidden');
       try{
         const unknown=await app.settle();
         assert.equal(unknown.result,null);
         assert.deepEqual(claim(),originalClaim);
         assert.equal(unknown.resourcesSettled,false);
       }finally{await rename(output+'.hidden',output);}
       const resource=resourceRequestHash(state.stages.find((s:any)=>s.stage.key===state.failedFix!.validation.stage).stage.resources[0]);
       const observed=ResourceRecords.prototype.observe;
       const lost=t.mock.method(ResourceRecords.prototype,'observe',function(this:ResourceRecords,...args:Parameters<typeof observed>){
         if(args[0]===resource&&args[1].command==='record_result')throw new Error('fixture_result_recorded_without_receipt');
         return observed.apply(this,args);
       });
       try{
         assert.equal((await app.settle()).detail.reason,'fixture_result_recorded_without_receipt');
         assert.deepEqual(claim(),originalClaim);
         assert.equal(f.q.resources().status(resource).pendingResultAttempt,true);
       }finally{lost.mock.restore();}
     }else{
       assert.ok(missingStdout);
       assert.equal(await exists(missingStdout),false);
       const workspace=join(state.request.directory,'project','workspace'),leasePath=join(workspace,'.git','tongxu-writer.json');
       const lease=await readFile(leasePath),savedOutput=await readFile(missingStdout+'.retained');
       const resultPath=join(dirname(dirname(missingStdout)),'result.json');
       const lock=JSON.parse(lease.toString()),test=await readFile(resultPath);
       assert.equal(lock.controllerPid,originalWriterPid);
       assert.equal(lock.operation,join(state.request.directory,'project','operation'));
       assert.equal(processState(lock.controllerPid),exitedWriter?'ended':'alive');
       assert.equal(JSON.parse(test.toString()).passed,true);
       const sample=await readFile(join(workspace,'sample.js')),created=await readFile(join(workspace,'final.test.mjs'));
       assert.match(sample.toString(),/value=4/);
       const reason=exitedWriter?'formal_fix_original_effect_unverified':'formal_fix_original_controller_active';
       for(let i=0;i<2;i++){
         const unknown=await app.settle();
         assert.equal(unknown.phase,'waiting');
         assert.equal(unknown.result,null);
         assert.equal(unknown.detail.reason,reason);
         assert.equal(unknown.holdsTarget,true);
         assert.deepEqual(claim(),originalClaim);
       }
       const retained=f.q.formalReviews().state(operation);
       assert.equal(retained.terminal,null);assert.equal(retained.failedFix,undefined);assert.equal(retained.fixWorkspaceRelease,undefined);
       assert.deepEqual(await readFile(leasePath),lease);
       assert.deepEqual(await readFile(missingStdout+'.retained'),savedOutput);
       assert.equal(await exists(missingStdout),false);
       assert.deepEqual(await readFile(resultPath),test);
       assert.deepEqual(await readFile(join(workspace,'sample.js')),sample);
       assert.deepEqual(await readFile(join(workspace,'final.test.mjs')),created);
       assert.equal(await git(workspace,['rev-parse','HEAD']),state.request.candidate.H);
       t.diagnostic(JSON.stringify({operation,originalWriterPid,writer:exitedWriter?'ended':'alive',reason,
         terminal:null,claimRetained:true,writerLockSha256:hash(lease),testResultSha256:hash(test),newModelInputs:0,newDockerCalls:0}));
     }
   }finally{await app.close();}
   if(mode==='latest-test-failed'){
     await assertFormalFailureClosed(t,f,operation,'independent');
     const sealed=f.q.formalReviews().state(operation);
     const resource=resourceRequestHash(sealed.stages.find((s:any)=>s.stage.key===sealed.failedFix!.validation.stage).stage.resources[0]);
     assert.equal(f.q.resources().status(resource).resultAttempts,1);
     assert.equal(f.q.resources().settledOutcome(resource),true);
     f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,
       async()=>f.live,async()=>{},undefined,()=>snapshot);
     const next=await f.controls.prepare(entry.id,'explicit-new-review-after-close',undefined,true);
     assert.notEqual(next.operation,operation);
     assert.equal(f.q.formalReviews().state(next.operation).stages.length,0);
     assert.deepEqual(f.q.formalReviews().state(operation).terminal,sealed.terminal);
   }
   assert.deepEqual(await f.calls(),inputs);
   assert.deepEqual(await peer.calls(),peerInputs);
   assert.deepEqual((await docker.read()).calls,dockerCalls);
   return;
 }
 if(mode!=='authorized'){
   assert.equal(report.phase,'waiting',JSON.stringify(report.detail));assert.equal(state.stages.some((s:any)=>s.stage.role==='fix'&&s.dispatched),false);return;
 }
 assert.equal(report.phase,'awaiting_publication',JSON.stringify(report.detail));
 assert.equal(checkedProtectedAndCollision,true);
 const fix=state.terminal!.result.fix;
 const sentRepair=wire.filter(row=>row.method==='turn/start').map(row=>JSON.parse(row.params.input[0].text)).find(input=>input.stage==='authorized-repair');
 assert.deepEqual(sentRepair.authorizedFiles.protectedPaths,entry.repair.protectedPaths);
 assert.equal(sentRepair.authorizedFiles.candidate.H,fix.H0);assert.equal(sentRepair.authorizedFiles.toolVersion,state.request.project.formalProjectFileTools);
 assert.equal(fix.sessionId,stage.returned!.proof.native.sessionId);assert.equal(fix.threadId,stage.returned!.proof.native.threadId);
 assert.deepEqual([...fix.changedPaths].sort(),['final.test.mjs','sample.js']);
 assert.equal(fix.testCandidateBinding.candidate.H,fix.H1);assert.equal(fix.actualPublished,false);
 assert.match(fix.reviewFixRecord.independentTestCallId,/^call-/);
 assert.equal(await exists(join(fix.workspace,'..','operation','tests','formal-final')),false);
 assert.equal(await git(f.entry.objects,['rev-parse','HEAD']),fix.H0);
 // Advance only the fixture's GitHub source and temporary queue.
 await publishFixtureRepair(t,f,fix);
 await f.controls.advance(true,entry.id);
 const next=f.q.formalReviews().forEntry(entry.id).find(row=>row.request.previousOperation===state.operation);
 assert.ok(next,JSON.stringify(f.q.formalReviews().state(state.operation).detail));
 const fresh=await ended(f,next.operation);
 assert.equal(fresh.phase,'pass',JSON.stringify(fresh.detail));assert.equal(fresh.candidate.H,fix.H1);
 const nextSeats=f.q.formalReviews().state(next.operation).stages;
 for(const name of ['correctness','impact']){
   const seat=(rows:any[],round:number)=>rows.find(r=>r.stage.key==='round-'+round+'/'+name+'-initial').returned.proof.native;
   const previous=seat(state.stages,1),newSeat=seat(nextSeats,2);
   assert.equal(newSeat.company,previous.company);assert.notEqual(newSeat.sessionId,previous.sessionId);
 }
});

test('formal impact revocation after dispatch registration blocks dual-review Moonshot',async t=>{
 const {f,peer}=await dualPrograms(t,'pass');
 const snapshot:AIPreferenceSnapshot={revision:0,scope:{account:{id:7},repository:{id:1,nodeId:'R_1',fullName:'fixture/reception'}},roles:{
   verifier_impact:{tool:'kimi',executable:peer.binary,model:'fixture/model-next',effort:'future-depth',resolvedModel:null,settingsRevision:0,
     role:'verifier_impact',project:{account:7,repository:1,nodeId:'R_1'},catalogObservedAt:new Date().toISOString()}
 }};
 f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,async()=>{},undefined,()=>snapshot);
 const prepared=await f.controls.prepare(f.entry.id,'revoked-impact');
 await assertFormalImpactRevoked(t,f,prepared.operation,'round-1/impact-initial',peer.trace);
});

test('normal formal controller registers both original reviewers on the full PR 137 Git objects',async t=>{
 const workspace=await realpath(fileURLToPath(new URL('../../../',import.meta.url)));
 const H='d2cdf9114218309c9fc013ad211ce59fe17efa7a',B='255a0954fa266130b717a0c8474c6acf3589ea35';
 try{await git(workspace,['cat-file','-e',H+'^{commit}']);await git(workspace,['cat-file','-e',B+'^{commit}']);}
 catch{t.skip('full PR 137 Git objects are unavailable');return;}
 const issue={number:123,body:process.env.TONGXU_TEST_FORMAL_ISSUE_BODY?
   await readFile(process.env.TONGXU_TEST_FORMAL_ISSUE_BODY,'utf8'):'Fixture adoption for the exact complete PR 137 Git object pair.',
   url:'https://github.com/fixture/reception/issues/123'};
 const {f,peer}=await dualPrograms(t,'pass',undefined,{workspace,H,B,issue});
 const snapshot:AIPreferenceSnapshot={revision:0,scope:{account:{id:7},repository:{id:1,nodeId:'R_1',fullName:'fixture/reception'}},roles:{
   verifier_impact:{tool:'kimi',executable:peer.binary,model:'fixture/model-next',effort:'future-depth',resolvedModel:null,settingsRevision:0,
     role:'verifier_impact',project:{account:7,repository:1,nodeId:'R_1'},catalogObservedAt:new Date().toISOString()}
 }};
 const controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,async()=>{},undefined,()=>snapshot);
 t.after(()=>controls.drain());
 const start=performance.now(),prepared=await controls.prepare(f.entry.id,'full-pr-137'),op=prepared.operation as string;
 assert.equal((await f.calls()).length,0);
 await controls.begin(f.entry.id,op);
 await waitFor(async()=>!(await controls.report(f.entry.id,op)).controllerActive);
 const r=await controls.report(f.entry.id,op);
 assert.equal(r.phase,'pass',JSON.stringify(r.detail));
 assert.equal(r.material.candidate.H,H);assert.equal(r.material.candidate.B,B);
 assert.equal(r.material.changedPaths.length,182);assert.equal(r.material.issue.body,issue.body);
 assert.equal(r.material.reviewPages.diffs[0].bytes,4211898);
 const request=f.q.formalReviews().state(op).request,diffSha=r.material.diffSha256;
 for(const [lane,method] of [['correctness','turn/start'],['impact','session/prompt']] as const){
   const raw=await readFile(join(request.directory,'round-1-'+lane+'-initial','stdin.ndjson'));
   const turns=raw.toString().trim().split('\n').map(row=>JSON.parse(row))
     .filter(row=>row.method===method).map(row=>JSON.parse((row.params.input??row.params.prompt)[0].text));
   const pages=turns.filter(turn=>turn.page?.id==='d0').map(turn=>turn.page);
   assert.equal(pages.length,17);
   assert.equal(hash(pages.map(page=>page.text).join('')),diffSha);
   assert.equal(turns.at(-1).phase,'initial-report-exchange');
   t.diagnostic(lane+' original wire: '+raw.length+' bytes over '+turns.length+' turns');
 }
 t.diagnostic('Full-candidate protocol fixture elapsed '+Math.round(performance.now()-start)+' ms');
});

async function testedCombinationPacket(f:Awaited<ReturnType<typeof formalFixture>>,item:string,candidate:typeof f.live.candidate){
 const packet=f.q.status().items.find((row:{id:string})=>row.id===item);
 assert.ok(packet?.summary.evidenceComplete);
 const {repository,pr,H,B,targetRef}=packet.candidate;
 assert.deepEqual(candidate,{repository,pr,H,B,target:targetRef});
 const T=await git(f.entry.objects,['rev-parse',candidate.H+'^{tree}']);
 assert.equal(T,packet.summary.tree);
 return {state:'tested' as const,H,B,target:targetRef,T,item,packet:packet.currentPacket,reportId:packet.summary.reportId};
}

async function combinationFormalFixture(t:test.TestContext,mode='pass',executor?:DockerConfig,withLedger=false){
 const {f,peer}=await dualPrograms(t,mode,executor,undefined,withLedger),candidate={...f.live.candidate};
 const member=await git(f.entry.objects,['rev-parse',candidate.H+'^']);
 assert.notEqual(member,candidate.B);
 assert.equal(await git(f.entry.objects,['merge-base',member,candidate.B]),candidate.B);
 const binding:FormalCombinationBinding={workId:randomUUID(),version:1,issueBodySha256:hash(f.live.issue.body),H:candidate.H,
   source:{repository:candidate.repository,target:candidate.target,B:candidate.B,H0:candidate.B,H:member}};
 const work={id:binding.workId,account:7,repository:1,nodeId:'R_1',target:{source:'work-fixture',requestId:randomUUID(),task:'ordinary-work',operation:randomUUID()}};
 const snapshot:AIPreferenceSnapshot={revision:0,scope:{account:{id:7},repository:{id:1,nodeId:'R_1',fullName:candidate.repository}},roles:{
   verifier_impact:{tool:'kimi',executable:peer.binary,model:'fixture/model-next',effort:'future-depth',resolvedModel:null,settingsRevision:0,
     role:'verifier_impact',project:{account:7,repository:1,nodeId:'R_1'},catalogObservedAt:new Date().toISOString()}
 }};
 const observed={target:candidate.target,B:candidate.B};
 const open=async(recover?:'exact'|'missing'|'direct',item=f.item)=>{
   const controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),[{...f.sources[0]!,item}],undefined,async()=>f.live,
     async()=>{},undefined,()=>snapshot,undefined,async actual=>{
       assert.equal(actual.workId,binding.workId);
       const check=()=>{if(observed.target!==actual.source.target||observed.B!==actual.source.B)throw new Error('project_work_integration_preview_changed');};
       check();return check;
     },recover?async(original,pr,issue)=>{
       assert.deepEqual(original,work);
       assert.deepEqual({repository:pr.repository,pr:pr.pr,H:pr.H,B:pr.B,target:pr.target},candidate);
       assert.deepEqual(issue,f.live.issue);
       if(recover==='missing')throw new Error('formal_original_project_work_changed');
       return recover==='direct'?null:binding;
     }:undefined);
   return controls;
 };
 const advanceBase=async()=>{
   assert.notEqual(observed.B,binding.source.H0);
   const next={...candidate,B:observed.B};
   const imported=await f.packet(next),tested=await testedCombinationPacket(f,imported.item,next);
   f.live.candidate=next;
   const nextBinding={...binding,source:{...binding.source,B:observed.B},
     integration:{tree:tested.T,evidenceSha256:hash(canonical(tested))}};
   return {next,nextBinding};
 };
 return {f,peer,binding,work,candidate,observed,open,advanceBase};
}

for(const scenario of ['before start','between seats','legacy before start','legacy between seats','legacy unchanged','legacy direct','legacy unknown'])
test('work-associated formal dispatch checks the combination target '+scenario,async t=>{
 const {f,peer,candidate,binding,work,observed,open}=await combinationFormalFixture(t);
 const legacy=scenario.startsWith('legacy'),between=scenario.endsWith('between seats');
 const preparation=await open();
 const prepared=await preparation.prepare(f.entry.id,'work-associated-combination',undefined,true,candidate,legacy?work:undefined,legacy?undefined:binding);
 const originalRequest=f.q.formalReviews().state(prepared.operation).request;
 await preparation.drain();
 const controls=await open(scenario==='legacy unknown'?'missing':scenario==='legacy direct'?'direct':'exact');
 try{
   if(scenario.endsWith('before start')||scenario==='legacy direct')observed.target='release';
   if(between){
     const original=BoundedCodexSession.prototype.snapshotCompletedTurn;
     t.mock.method(BoundedCodexSession.prototype,'snapshotCompletedTurn',async function(this:BoundedCodexSession){
       const result=await original.call(this);observed.target='release';return result;
     });
   }
   await controls.begin(f.entry.id,prepared.operation);
   const read=()=>controls.report(f.entry.id,prepared.operation);
   await waitFor(async()=>!(await read()).controllerActive);
   const report=await read(),complete=['legacy unchanged','legacy direct'].includes(scenario);
   assert.equal(report.phase,complete?'pass':'waiting',JSON.stringify(report.detail));
   if(!complete)assert.equal(report.detail?.reason,scenario==='legacy unknown'?'formal_original_project_work_changed':'project_work_integration_preview_changed');
   assert.equal((await f.calls()).length,complete?2:between?1:0);
   assert.equal((await peer.calls()).length,complete?2:0);
   const stored=f.q.formalReviews().state(prepared.operation);
   assert.deepEqual(stored.request,originalRequest);
   assert.equal(stored.requestSha256,hash(canonical(originalRequest)));
   assert.deepEqual(stored.recoveredProjectCombination,scenario==='legacy direct'?null:legacy&&scenario!=='legacy unknown'?binding:undefined);
   assert.deepEqual(report.candidate.target,candidate.target);
   if(between)await assert.rejects(controls.closeUnstarted(f.entry.id,prepared.operation),/formal_closeout_original_effect_unverified/);
 }finally{await controls.drain();}
});

test('stale zero-dispatch formal closeout preserves history and lets the same branch take a new candidate',async t=>{
 const {f,peer,candidate,binding,observed,open,advanceBase}=await combinationFormalFixture(t);
 const controls=await open();
 let cold:FormalReviewControls|undefined;
 try{
   const prepared=await controls.prepare(f.entry.id,'stale-zero-dispatch',undefined,true,candidate,undefined,binding),op=prepared.operation;
   const request=f.q.formalReviews().state(op).request;
   await assert.rejects(controls.closeUnstarted(f.entry.id,op),/formal_closeout_stale_candidate_unverified/);
   observed.B=await git(f.entry.objects,['rev-parse',candidate.H+'^']);assert.notEqual(observed.B,candidate.B);
   await controls.begin(f.entry.id,op);
   const read=()=>controls.report(f.entry.id,op);
   await waitFor(async()=>!(await read()).controllerActive);
   assert.equal((await read()).detail.reason,'project_work_integration_preview_changed');
   await controls.stop(f.entry.id,op);
   assert.equal((await read()).holdsTarget,true);
   await controls.drain();
   const {next,nextBinding}=await advanceBase();
   cold=await open();
   await assert.rejects(cold.prepare(f.entry.id,'current-after-stale',undefined,true,next,undefined,nextBinding),/target_occupied_or_unknown/);
   const displaced=request.directory+'-displaced';
   await rename(request.directory,displaced);
   try{await assert.rejects(cold.closeUnstarted(f.entry.id,op),/formal_closeout_original_effect_unverified/);}
   finally{await rename(displaced,request.directory);}
   const possible=join(request.directory,'turn-1-intent.json');
   await writeFile(possible,'{}');
   await assert.rejects(cold.closeUnstarted(f.entry.id,op),/formal_closeout_original_effect_unverified/);
   assert.equal(f.q.formalReviews().state(op).holdsTarget,true);
   await rm(possible);
   const closed=await cold.closeUnstarted(f.entry.id,op);
   assert.equal(closed.phase,'closed_unstarted');assert.equal(closed.holdsTarget,false);
   await assert.rejects(cold.prepare(f.entry.id,'without-verified-tree',undefined,true,next,undefined,{...nextBinding,integration:undefined}),
     /project_work_integration_review_evidence_required/);
   const wrongTree=await git(f.entry.objects,['rev-parse',binding.source.H0+'^{tree}']);
   assert.notEqual(wrongTree,nextBinding.integration.tree);
   await assert.rejects(cold.prepare(f.entry.id,'different-verified-tree',undefined,true,next,undefined,
     {...nextBinding,integration:{...nextBinding.integration,tree:wrongTree}}),/project_work_integration_review_evidence_changed/);
   const current=await cold.prepare(f.entry.id,'current-after-stale',undefined,true,next,undefined,nextBinding);
   assert.equal(current.holdsTarget,true);assert.notEqual(current.operation,op);
   assert.equal((await cold.closeUnstarted(f.entry.id,op)).phase,'closed_unstarted');
   assert.equal(f.q.formalReviews().state(current.operation).holdsTarget,true);
   const history=await cold.report(f.entry.id,op);
   assert.equal(history.result.knownUnsent,true);assert.deepEqual(history.fullStages,[]);
   assert.deepEqual(f.q.formalReviews().state(op).request,request);
   assert.deepEqual([await f.calls(),await peer.calls()],[[],[]]);
 }finally{await controls.drain();await cold?.drain();}
});

for(const withLedger of [false,true])test('stale formal closeout checks the ended reviewer handshake with held resources='+withLedger,async t=>{
 const {f,peer,candidate,binding,observed,open,advanceBase}=await combinationFormalFixture(t,'pass',undefined,withLedger);
 const controls=await open();
 let cold:FormalReviewControls|undefined;
 try{
   const {operation}=await controls.prepare(f.entry.id,'stale-after-handshake',undefined,true,candidate,undefined,binding);
   const base=await git(f.entry.objects,['rev-parse',candidate.H+'^']);assert.notEqual(base,candidate.B);
   const start=BoundedCodexSession.start;
   t.mock.method(BoundedCodexSession,'start',async function(this:typeof BoundedCodexSession,...args:Parameters<typeof start>){
     const session=await start.apply(this,args);observed.B=base;return session;
   });
   await controls.begin(f.entry.id,operation);
   await waitFor(async()=>!(await controls.report(f.entry.id,operation)).controllerActive);
   const prior=await controls.report(f.entry.id,operation),fixed=f.q.formalReviews().state(operation);
   assert.equal(prior.detail.reason,'project_work_integration_preview_changed');
   assert.equal(prior.canCloseUnstarted,true);
   assert.deepEqual(prior.stages.map((s:{key:string;dispatched:boolean;returned:boolean})=>[s.key,s.dispatched,s.returned]),[['round-1/correctness-initial',false,false]]);
   const {directory}=fixed.stages[0]!.stage;
   const wire=await readFile(join(directory,'stdin.ndjson'));
   assert.doesNotMatch(wire.toString(),/"method":"turn\/start"/);
   assert.equal(JSON.parse((await readFile(join(directory,'exit.json'))).toString()).code,0);
   assert.equal(JSON.parse((await readFile(join(directory,'capture-status.json'))).toString()).status,'complete');
   await controls.stop(f.entry.id,operation);await controls.drain();
   const {next,nextBinding}=await advanceBase();
   cold=await open();
   const attempt=()=>cold!.closeUnstarted(f.entry.id,operation);
   const blocked=async()=>{
     await assert.rejects(attempt(),/formal_closeout_original_effect_unverified/);
     assert.equal(f.q.formalReviews().state(operation).holdsTarget,true);
   };
   if(withLedger){
     assert.equal(f.ledger!.state().claims.length,1);
     await blocked();
     assert.deepEqual([await f.calls(),await peer.calls()],[[],[]]);
     return;
   }
   // Probe one failure at a time on the retained original; none may clear the claim.
   const intent=join(directory,'turn-1-intent.json');
   await writeFile(intent,'{}');await blocked();await rm(intent);
   const project=join(fixed.request.directory,'project');
   await mkdir(project);await blocked();await rm(project,{recursive:true});
   const processPath=join(directory,'process.json'),record=await readFile(processPath);
   await writeFile(processPath,canonical({...JSON.parse(record.toString()),pid:process.pid}));
   await blocked();await writeFile(processPath,record);
   await writeFile(join(directory,'stdin.ndjson'),Buffer.concat([wire,Buffer.from('\n')]));
   await blocked();await writeFile(join(directory,'stdin.ndjson'),wire);
   const closed=await attempt();assert.equal(closed.phase,'closed_unstarted');assert.equal(closed.holdsTarget,false);
   const history=await cold.report(f.entry.id,operation);
   assert.equal(history.result.reviewer.key,'round-1/correctness-initial');
   assert.equal(history.result.reviewer.files['stdin.ndjson'].sha256,hash(wire));
   assert.deepEqual(f.q.formalReviews().state(operation).request,fixed.request);
   const current=await cold.prepare(f.entry.id,'after-stale-handshake',undefined,true,next,undefined,nextBinding);
   assert.equal(current.holdsTarget,true);
   assert.equal((await attempt()).phase,'closed_unstarted');
   assert.equal(f.q.formalReviews().state(current.operation).holdsTarget,true);
   assert.deepEqual([await f.calls(),await peer.calls()],[[],[]]);
 }finally{await controls.drain();await cold?.drain();}
});

for(const stale of ['packet','adoption'] as const)test('zero-stage formal closeout recognizes a changed '+stale+' without a combination',async t=>{
 const f=await formalFixture(t),live=f.live,{H,B,target}=live.candidate;
 const {operation}=await f.controls.prepare(f.entry.id,'before-'+stale);
 const records=f.q.formalReviews(),original=records.state(operation),scope=original.request.material.adoptedScope.proposal;
 let currentItem=original.item;
 const version=scope.scopeVersion+'-next';
 if(stale==='packet'){
   assert.equal((await f.packet({H,B})).item,original.item);
   assert.notEqual(records.currentSource(currentItem).packet,original.packet);
 }else{
   await f.owner.adopt({...scope,scopeVersion:version,previousAdoption:original.request.material.adoptedScope.adoption});
   assert.equal(records.currentSource(currentItem).packet,original.packet);
 }
 await f.controls.begin(f.entry.id,operation);
 await waitFor(async()=>!(await f.controls.report(f.entry.id,operation)).controllerActive);
 const prior=await f.controls.report(f.entry.id,operation);
 assert.equal(prior.detail.reason,stale==='packet'?'formal_candidate_no_longer_current':'formal_candidate_or_requirements_changed');
 assert.deepEqual(prior.fullStages,[]);
 await f.controls.stop(f.entry.id,operation);await f.controls.drain();
 if(stale==='adoption')currentItem=(await f.packet({H,B,target,scopeId:scope.scopeId,scopeVersion:version})).item;
 const cold=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),[{...f.sources[0]!,item:currentItem}],undefined,async()=>live);
 try{
   await assert.rejects(cold.prepare(f.entry.id,'after-'+stale),/target_occupied_or_unknown/);
   const closed=await cold.closeUnstarted(f.entry.id,operation);
   assert.equal(closed.phase,'closed_unstarted');assert.equal(closed.holdsTarget,false);
   const evidence=(await cold.report(f.entry.id,operation)).result.stale;
   if(stale==='packet')assert.deepEqual([evidence.originalPacket,evidence.currentPacket],[original.packet,records.currentSource(currentItem).packet]);
   else assert.deepEqual([evidence.originalAdoption,evidence.currentAdoption],[original.request.material.adoptedScope.adoption,
     f.q.authority().forScope(scope.scopeId,{item:currentItem,target}).currentAdoption]);
   const current=await cold.prepare(f.entry.id,'after-'+stale);
   assert.equal(current.holdsTarget,true);
   assert.equal((await cold.closeUnstarted(f.entry.id,operation)).phase,'closed_unstarted');
   assert.equal(records.state(current.operation).holdsTarget,true);
   assert.deepEqual(records.state(operation).request,original.request);
   assert.deepEqual(await f.calls(),[]);
 }finally{await cold.drain();}
});

for(const handshake of [false,true])test('revoked adoption closes a proven-unsent formal review; handshake='+handshake,async t=>{
 const {f,peer,open}=await combinationFormalFixture(t),controls=await open();
 t.after(()=>controls.drain());
 const {operation}=await controls.prepare(f.entry.id,'before-revocation');
 const records=f.q.formalReviews(),original=records.state(operation);
 const {adoption,proposal}=original.request.material.adoptedScope;
 const revoke=()=>f.owner.adopt({kind:'revoke',decision:adoption});
 let revocation:string|undefined;
 if(handshake){
   const start=BoundedCodexSession.start;
   t.mock.method(BoundedCodexSession,'start',async function(this:typeof BoundedCodexSession,...args:Parameters<typeof start>){
     const session=await start.apply(this,args);
     revocation=(await revoke()).sha;
     return session;
   });
 }else revocation=(await revoke()).sha;
 await controls.begin(f.entry.id,operation);
 await waitFor(async()=>!(await controls.report(f.entry.id,operation)).controllerActive);
 const prior=await controls.report(f.entry.id,operation);
 assert.equal(prior.detail.reason,'formal_candidate_or_requirements_changed');
 assert.deepEqual(prior.stages.map((stage:{dispatched:boolean})=>stage.dispatched),handshake?[false]:[]);
 const {H,B,target}=original.request.candidate,selection={item:original.item,target};
 assert.equal(f.q.authority().forScope(proposal.scopeId,selection).currentAdoption,null);
 assert.equal(records.currentSource(original.item).packet,original.packet);
 await controls.stop(f.entry.id,operation);await controls.drain();
 const cold=await open();t.after(()=>cold.drain());
 const closed=await cold.closeUnstarted(f.entry.id,operation);
 assert.equal(closed.phase,'closed_unstarted');assert.equal(closed.holdsTarget,false);
 const history=await cold.report(f.entry.id,operation);
 assert.deepEqual(history.result.stale,{reason:'formal_candidate_or_requirements_changed',originalAdoption:adoption,
   currentAdoption:null,latestAdoption:adoption,revocation,revocationSource:f.q.authority().inspectRecordedDecision(revocation!).source.sourceUrl});
 assert.equal(Boolean(history.result.reviewer),handshake);
 const scopeVersion=proposal.scopeVersion+'-after-revocation';
 await f.owner.adopt({...proposal,scopeVersion,previousAdoption:adoption});
 const next=(await f.packet({H,B,target,scopeId:proposal.scopeId,scopeVersion})).item;
 const current=await open(undefined,next);t.after(()=>current.drain());
 const replacement=await current.prepare(f.entry.id,'after-revocation');
 assert.equal(replacement.holdsTarget,true);
 assert.equal((await cold.closeUnstarted(f.entry.id,operation)).phase,'closed_unstarted');
 assert.equal(records.state(replacement.operation).holdsTarget,true);
 assert.deepEqual(records.state(operation).request,original.request);
 assert.deepEqual([await f.calls(),await peer.calls()],[[],[]]);
});

for(const reverted of [false,true])test('formal PR description-only closeout reconciles the current packet; reverted='+reverted,async t=>{
 const f=await formalFixture(t),{sourceFixture}=await import('../events/source-fixture.js'),
   {sourceTick}=await import('../../src/event-tick.js'),remote=await sourceFixture(t,'fixture/reception');
 remote.profile.pollIntervalMs=60000;
 await remote.change({H:f.live.candidate.H,B:f.live.candidate.B,target:f.live.candidate.target,
   related:{'repos/fixture/reception/issues/72':{number:72,body:f.live.issue.body,html_url:f.live.issue.url}}});
 f.q.events().configure(Buffer.from(canonical(remote.profile)));await sourceTick(f.store);
 const originalDescription=(await remote.get()).body;
 if(reverted)await remote.change({body:'Fixture PR description changed between source polls.'});
 const open=async()=>FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources);
 const controls=await open();t.after(()=>controls.drain());
 const {operation}=await controls.prepare(f.entry.id,'before-description-edit');
 const records=f.q.formalReviews(),original=records.state(operation);
 await remote.change({body:reverted?originalDescription:'Fixture maintainer changed only the PR description.'});
 await controls.begin(f.entry.id,operation);
 await waitFor(async()=>!(await controls.report(f.entry.id,operation)).controllerActive);
 const waiting=await controls.report(f.entry.id,operation);
 assert.equal(waiting.detail.reason,'formal_candidate_or_requirements_changed');
 assert.deepEqual(waiting.fullStages,[]);
 await controls.stop(f.entry.id,operation);await controls.drain();
 const cold=await open();t.after(()=>cold.drain());
 assert.equal(records.currentSource(original.item).packet,original.packet);
 await remote.change({mode:'forbidden-comments'});
 await assert.rejects(cold.closeUnstarted(f.entry.id,operation),/formal_live_source_incomplete/);
 assert.equal(records.state(operation).holdsTarget,true);
 await remote.change({mode:'normal'});
 const intent=join(original.request.directory,'turn-1-intent.json');
 await writeFile(intent,'{}');
 await assert.rejects(cold.closeUnstarted(f.entry.id,operation),/formal_closeout_original_effect_unverified/);
 assert.equal(records.state(operation).holdsTarget,true);
 await rm(intent);
 assert.equal((await cold.closeUnstarted(f.entry.id,operation)).phase,'closed_unstarted');
 const closed=await cold.report(f.entry.id,operation),replacement=await cold.prepare(f.entry.id,'after-description-edit');
 const next=records.state(replacement.operation);
 assert.ok(closed.result.stale.captureSha256);
 assert.equal(closed.result.stale.originalMaterialSha256,original.request.material.sourceEvidence.materialSha256);
 assert.equal(closed.result.stale.currentMaterialSha256,next.request.material.sourceEvidence.materialSha256);
 assert.notEqual(next.packet,original.packet);
 assert.deepEqual(next.request.candidate,original.request.candidate);
 assert.equal((await cold.closeUnstarted(f.entry.id,operation)).phase,'closed_unstarted');
 assert.equal(records.state(replacement.operation).holdsTarget,true);
 assert.deepEqual(records.state(operation).request,original.request);
 assert.deepEqual(await f.calls(),[]);
});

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
 const {page:ui}=await import('./github-projects-ui-fixture.js'),view=await ui();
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

for(const boundary of ['during Git read','before wire send','on replay'])test('work-associated formal source response is fenced '+boundary,async t=>{
 const replay=boundary==='on replay';
 const {f,peer,candidate,binding,observed,open}=await combinationFormalFixture(t);
 const executable=f.n.config.codexExecutable,script=await readFile(executable,'utf8');
 const final="finish({candidateH:context.candidate.H,reviewedInputSha256:context.material.sha256,verdict:'PASS',report:'Fixture source review',findings:[],coverageGaps:[],ownerQuestions:[]});return;";
 assert.ok(script.includes('finishReview({candidateH:'));assert.ok(script.includes("if(stage==='tongxu_read_file'){"));
 await writeFile(executable,script.replace('finishReview({candidateH:',"if(turn===1){tool('tongxu_read_file',{path:'sample.js'});return;}finishReview({candidateH:")
   .replace('if(m.error)return;', 'if(m.error){'+final+'}')
   .replace("if(stage==='tongxu_read_file'){", "if(stage==='tongxu_read_file'){"+(replay?"if(!globalThis.repeated){globalThis.repeated=true;tool('tongxu_read_file',{path:'sample.js'});return;}":'')+final));
 if(replay){
   const send=LiveProcess.prototype.send;
   t.mock.method(LiveProcess.prototype,'send',function(this:LiveProcess,message:{id?:unknown;result?:{success?:boolean}}){
     send.call(this,message);
     if(String(message.id).endsWith('tongxu_read_file')&&message.result?.success)observed.target='release';
   });
 }else{
   const read=QueueFormalRoundHost.prototype.reviewGate;
   t.mock.method(QueueFormalRoundHost.prototype,'reviewGate',async function(this:QueueFormalRoundHost){
     const gate=await read.call(this);
     return {...gate,call:(p:Parameters<typeof gate.call>[0],before?:()=>void)=>{
       let checkCount=0;
       return gate.call(p,()=>{
         before?.();if(boundary==='during Git read'&&++checkCount===1)queueMicrotask(()=>{observed.target='release';});
       }).then(result=>{if(boundary==='before wire send')observed.target='release';return result;});
     }};
   });
 }
 const controls=await open();
 try{
   const prepared=await controls.prepare(f.entry.id,'source-boundary',undefined,true,candidate,undefined,binding);
   await controls.begin(f.entry.id,prepared.operation);
   const read=()=>controls.report(f.entry.id,prepared.operation);
   await waitFor(async()=>!(await read()).controllerActive);
   const result=await read(),state=f.q.formalReviews().state(prepared.operation);
   const sent=(await readFile(join(state.request.directory,'round-1-correctness-initial','stdin.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line));
   const replies=sent.filter((frame:{id:unknown;result?:{success:boolean}})=>String(frame.id).endsWith('tongxu_read_file')&&frame.result?.success);
   assert.equal(observed.target,'release');assert.equal(result.phase,'waiting');assert.equal(replies.length,replay?1:0);
   assert.equal(f.q.formalReviews().progressHistory(prepared.operation,'additional_source_read').length,boundary==='during Git read'?0:1);
   assert.equal((await f.calls()).length,1);assert.equal((await peer.calls()).length,0);
   await controls.begin(f.entry.id,prepared.operation);
   await waitFor(async()=>!(await read()).controllerActive);
   assert.equal((await f.calls()).length,1);
 }finally{await controls.drain();}
});

for(const effect of ['write','test start'])test('work-associated formal repair fences the final '+effect,async t=>{
 const executorPath=process.env.TONGXU_TEST_DOCKER_CONFIG;
 if(!executorPath){t.skip('registered Docker configuration required to prepare formal repair');return;}
 const executor=JSON.parse(await readFile(executorPath,'utf8')) as DockerConfig;
 const docker=effect==='test start'?await dockerProtocolFixture(t,executor.endpoint):undefined;
 const {f,candidate,binding,observed,open}=await combinationFormalFixture(t,'fix',docker?.config??executor);
 const controls=await open();
 let attempted=0,record:Buffer|undefined;
 if(effect==='write'){
   const call=RepairTools.prototype.call;
   t.mock.method(RepairTools.prototype,'call',function(this:RepairTools,p:Parameters<RepairTools['call']>[0],before?:()=>void){
     let checked=0;
     return call.call(this,p,()=>{
       before?.();
       if(p.tool==='tongxu_replace_file'&&++checked===1){attempted++;queueMicrotask(()=>{observed.target='release';});}
     });
   });
 }else{
   const run=DockerRuntime.prototype.run;
   t.mock.method(DockerRuntime.prototype,'run',async function(this:DockerRuntime,o:Parameters<DockerRuntime['run']>[0]){
     const gate=o.startGate;
     if(!gate?.refresh||!gate.start)return run.call(this,o);
     const result=await run.call(this,{...o,startGate:{...gate,refresh:async()=>{
       await gate.refresh!();attempted++;observed.target='release';
     }}});
     record=result.record;return result;
   });
 }
 try{
   const prepared=await controls.prepare(f.entry.id,'repair-combination-boundary',undefined,true,candidate,undefined,binding);
   await controls.begin(f.entry.id,prepared.operation);
   const report=()=>controls.report(f.entry.id,prepared.operation);
   await waitFor(async()=>!(await report()).controllerActive);
   const result=await report(),stored=f.q.formalReviews().state(prepared.operation);
   assert.equal(attempted,1,JSON.stringify(result.detail));
   assert.equal(result.phase,'waiting');assert.equal(result.result,null);
   assert.ok(result.stages.some((stage:{key:string;dispatched:boolean})=>stage.key==='round-1/fix'&&stage.dispatched));
   if(effect==='write'){
     const original=await git(f.entry.objects,['show',candidate.H+':sample.js']);
     assert.equal((await readFile(join(stored.request.project.executionRoot,'workspace','sample.js'),'utf8')).trim(),original);
   }else{
     assert.ok(record);
     const capture=JSON.parse(record.toString());
     assert.equal(capture.startGateRejected,true);assert.equal(capture.clientPid,undefined);
     assert.equal(capture.phase,'not_started');assert.equal(capture.cleanup,'removed');
     assert.ok(docker);assert.equal((await docker.read()).calls.some((args:string[])=>args[0]==='start'),false);
   }
 }finally{await controls.drain();}
});

for(const scenario of ['short-3','short-7','attached-primary','attached-batched','attached-batched-open-coverage',
 'attached-batched-verified-coverage','attached-batched-split-coverage','native-fits','native-overflow','acp-fits','acp-overflow']){
 const split=scenario==='attached-batched-split-coverage';
 const coverage=scenario.endsWith('-coverage'),verifiedCoverage=split||scenario==='attached-batched-verified-coverage';
 const batched=scenario.startsWith('attached-batched'),attached=batched||scenario==='attached-primary';
 const acp=scenario.startsWith('acp'),long=!scenario.startsWith('short')&&!attached,over=scenario.endsWith('overflow');
 const requestedFiles=scenario==='short-7'||over?7:scenario==='native-fits'?1:3;
 test('formal controller keeps bounded complete originals '+scenario,async t=>{
 const workspace=await realpath(await mkdtemp(join(tmpdir(),'tongxu-capture-budget-')));
 t.after(()=>rm(workspace,{recursive:true,force:true}));
 await git(workspace,['init','--template=','--initial-branch=main']);
 const commit=async(message:string)=>{
   await git(workspace,['add','.']);
   await git(workspace,['-c','user.name=fixture','-c','user.email=fixture@localhost','commit','-m',message]);
   return git(workspace,['rev-parse','HEAD']);
 };
 await writeFile(join(workspace,'AGENTS.md'),'Synthetic project rules');
 await writeFile(join(workspace,'SOP.md'),'Synthetic procedure');
 const line=JSON.stringify({pattern:'a "quoted" value and a \\ path',message:'synthetic JSONL fixture'});
 const contents=(line+'\n').repeat(5600);
 const paths=Array.from({length:7},(_,index)=>'retained-'+index+'.jsonl');
 for(const path of paths)await writeFile(join(workspace,path),contents);
 const B=await commit('fixture base');
 for(let i=0;i<7;i++)await writeFile(join(workspace,'added-'+i+'.jsonl'),contents);
 const H=await commit('fixture candidate');
 const issue={number:72,body:'Fixture exact capture',url:'https://github.com/fixture/reception/issues/72'};
 const {f,peer}=await dualPrograms(t,'pass',attached?unusedDockerFixture:undefined,{workspace,H,B,issue},scenario==='native-overflow');
 if(attached){
   const register=FormalReviews.prototype.register;
   t.mock.method(FormalReviews.prototype,'register',function(this:FormalReviews,...args:Parameters<typeof register>){
     const {materialView:_,...project}=args[2].project;
     args[2]={...args[2],nativePrimaryWorkspace:{},nativePrimaryLocalEvidence:batched?'batched':true,
       ...(coverage?{verifyReviewCoverage:true}:{}),project:{...project,nativeWorkingTree:true,
       allowedPaths:['added-0.jsonl'],materialPaths:['AGENTS.md','SOP.md','added-0.jsonl'],protectedPaths:['AGENTS.md','SOP.md']}};
     return register.apply(this,args);
   });
 }
 const codex=await readFile(f.n.config.codexExecutable,'utf8');
 const earlierGap='Expected behavior on an ordinary workbench reopen has no evidence.';
 const requests='(context.phase==="independent-initial"?'+JSON.stringify(paths.slice(0,requestedFiles).map(path=>'source:'+path))+
   (coverage?':context.phase==="fixed-review-material"&&turn===2?'+JSON.stringify([earlierGap]):'')+':[])';
 if(acp){
   const code=await readFile(peer.binary,'utf8');
   const peerRequests=requests.replace('context.phase','envelope.phase');
   await writeFile(peer.binary,code
     .replace("verdict:'PASS',report:'Independent fixture full review',findings:[],coverageGaps:[]",
       "verdict:"+peerRequests+".length?'REWORK_REQUIRED':'PASS',report:'Independent fixture full review',findings:[],coverageGaps:"+peerRequests)
     .replace("if(!(mode==='unsolicited-between-inputs'&&turn===2))emit(chunk(outputText));",`
       if(turn===${over?26:9}){
         for(let i=0;i<${over?31:6};i++)
           emit({method:'session/update',params:{sessionId:session,update:{sessionUpdate:'agent_thought_chunk',content:{type:'text',text:'t'.repeat(${over?538000:525000})}}}});
         for(let i=0;i<outputText.length;i+=29)emit(chunk(outputText.slice(i,i+29)));
       }else emit(chunk(outputText));`));
 }else{
   let code=codex
     .replace("problem||incomplete?'REWORK_REQUIRED':'PASS'","problem||incomplete||"+requests+".length?'REWORK_REQUIRED':'PASS'")
     .replace("coverageGaps:incomplete?['Fixture missing caller evidence']:[]","coverageGaps:"+requests);
   if(attached)code=code.replace('context.candidate??=context.material.candidate;',
     'context=context.taskAndEvidence??context;if(context.originalInput){context=JSON.parse(fs.readFileSync(context.originalInput.path,"utf8"));}context.candidate??=context.material.candidate;');
   if(split){
     code=code.replace('const finish=(report)=>{',`const finish=(report)=>{
       if(report.verdict&&turn<=3)report={...report,verdict:'REWORK_REQUIRED',
         findings:Array.from({length:17},(_,i)=>({id:'item-'+turn+'-'+i,priority:1,description:'Finding '+i,evidence:['SOP.md']}))};`);
   }
   if(verifiedCoverage){
     code=code.replace("decision,report:'Fixture code/test evidence'","decision:'refuted',report:'Fixture code/test evidence'");
     await writeFile(peer.binary,(await readFile(peer.binary,'utf8'))
       .replace("decision:'confirmed',report:'Fixture confirms the finding'","decision:'refuted',report:'Fixture verifies the missing evidence'"));
   }
   await writeFile(f.n.config.codexExecutable,long?code.replace('const finish=(report)=>{',`const finish=(report)=>{
     if(turn===${over?20:12}){
       report={...report,report:'r'.repeat(110000),findings:Array.from({length:4},(_,i)=>({
         id:'P2-'+i,priority:2,description:'Fixture evidence '+i,
         evidence:Array.from({length:14},(_,j)=>('Excerpt '+j+' ').padEnd(16000,'e'))
       }))};
       const text=JSON.stringify(report);
       for(let i=0;i<text.length;i+=24000)
         emit({method:'item/agentMessage/delta',params:{threadId:thread.id,turnId:current,itemId:current+'-final',delta:text.slice(i,i+24000)}});
     }`):code);
 }
 const snapshot:AIPreferenceSnapshot={revision:0,scope:{account:{id:7},repository:{id:1,nodeId:'R_1',fullName:'fixture/reception'}},roles:{
   verifier_impact:{tool:'kimi',executable:peer.binary,model:'fixture/model-next',effort:'future-depth',resolvedModel:null,settingsRevision:0,
     role:'verifier_impact',project:{account:7,repository:1,nodeId:'R_1'},catalogObservedAt:new Date().toISOString()}
 }};
 const catalogSha=hash(await readFile(f.catalog));
 const open=()=>FormalReviewControls.load(f.catalog,catalogSha,f.sources,undefined,async()=>f.live,async()=>{},undefined,()=>snapshot);
 const controls=await open();
 t.after(()=>controls.drain());
 const {operation}=await controls.prepare(f.entry.id,'paged-capture-budget');
 await controls.begin(f.entry.id,operation);
 await waitFor(async()=>!(await controls.report(f.entry.id,operation)).controllerActive,150);
 const report=await controls.report(f.entry.id,operation),overflow=scenario==='short-7'||over;
 assert.equal(report.phase,overflow||coverage&&!verifiedCoverage?'needs_evidence':'pass',JSON.stringify(report.detail));
 const {directory}=f.q.formalReviews().state(operation).request;
 const a=join(directory,'round-1-correctness-initial','stdin.ndjson');
 const b=join(directory,'round-1-impact-initial','stdin.ndjson');
 const originals=await Promise.all([readFile(a),readFile(b)]);
 const inputs=originals.map(wire=>wire.toString().trim().split('\n').map(line=>JSON.parse(line))
   .filter(row=>['turn/start','session/prompt'].includes(row.method)).map(row=>{
     const input=JSON.parse((row.params.input??row.params.prompt)[0].text);
     return input.taskAndEvidence??input;
   }));
 const scope=inputs[0]![0].acceptanceScope;
 assert.match(scope,/Split mixed claims/);
 for(const lane of inputs){
   assert.equal(lane[0].phase,'independent-initial');
   for(const input of lane)assert.equal(input.acceptanceScope,scope,input.phase??'verification');
 }
 const pageTurns=await Promise.all(inputs[acp?1:0]!.filter(input=>input.phase==='fixed-review-material').map(async(input,index)=>{
   if(!attached)return input.page;
   const stage='round-1/correctness-material-'+(index+1),reference=input.originalInput;
   const document=await readFile(reference.path);
   assert.ok(Buffer.byteLength(canonical(input))<4096&&document.length>4096);
   assert.equal(JSON.parse(document.toString()).acceptanceScope,scope);
   assert.deepEqual(reference,{path:join(directory,stage.replace('/','-'),'primary-review-page.json'),sha256:hash(document),bytes:document.length});
   const retained=f.q.formalReviews().stage(operation,stage).returned.proof.originals['primary-review-page.json'];
   assert.deepEqual(retained,{sha256:hash(document),bytes:document.length});
   assert.ok(f.q.formalReviews().originalStageInputIncludes(operation,stage,logical=>canonical(logical)===document.toString()));
   return JSON.parse(document.toString()).page;
 }));
 const pages=pageTurns.flatMap(page=>page.pages??[page]);
 if(batched){
   assert.ok(pageTurns.some(turn=>turn.pages?.length>1));
   assert.ok(pageTurns.length<pages.length);
 }
 const stages=report.stages as Array<{key:string;dispatched:boolean;returned:boolean}>;
 const sent=stages.filter(stage=>stage.dispatched);
 assert.equal(sent.length,inputs[0]!.length+inputs[1]!.length);
 assert.equal(report.resourcesSettled,true);
 const pageBytes=pages.reduce((n,page)=>n+Buffer.byteLength(canonical(page)),0);
 const longStage='round-1/'+(acp?'impact':'correctness')+'-material-'+(acp?(over?25:8):(over?19:11));
 const stdoutPath=join(dirname(acp?b:a),'stdout.ndjson');
 const stdout=await readFile(stdoutPath);
 t.diagnostic(JSON.stringify({scenario,pageBytes,pages:pages.length,sentCount:sent.length,phase:report.phase,
   stdinBytes:originals.map(bytes=>bytes.length),stdoutBytes:stdout.length,reason:report.result?.reason,
   unsentStage:report.result?.unsentStage,unretainedStage:report.result?.captureGap?.unretainedStage}));
 if(long){
   const rows=stdout.toString().trim().split('\n').map(line=>JSON.parse(line));
   assert.ok(stdout.length>2*1024*1024);
   if(acp){
     assert.ok(rows.some(row=>row.params?.update?.sessionUpdate==='agent_thought_chunk'));
     assert.equal(rows.filter(row=>row.result?.stopReason==='end_turn').length,inputs[1]!.length);
   }else{
     assert.ok(rows.some(row=>row.method==='item/agentMessage/delta'&&row.params.delta.length===24000));
     assert.equal(rows.filter(row=>row.method==='turn/completed').length,inputs[0]!.length);
   }
   assert.equal(stages.find(stage=>stage.key===longStage)?.returned,!over);
 }
 if(over){
   assert.equal(report.result.reason,'formal_review_capture_retention_limit');
   const gap=report.result.captureGap,lane=gap.lanes.find((l:{role:string})=>l.role===(acp?'verifier_impact':'reviewer'));
   const turnFiles=acp?['stdin.ndjson','stdout.ndjson','prompt-boundaries.ndjson','profile.json','executable.json',
     'launch.json','process.json','initialize.json','session.json','selection.json','workspace/.kimi-code/agents/agent.md']:
     ['stdout.ndjson','stdin.ndjson','inputs.json','binding.json','reconciled-tools.json','expected-requests.json',
       'thread.json','executable.json','effective-config.json','launch.json','process.json'];
   assert.ok(turnFiles.reduce((n,file)=>n+lane.files[file].bytes,0)>24*1024*1024);
   assert.equal(gap.unretainedStage,longStage);
   assert.deepEqual(sent.filter(stage=>!stage.returned).map(stage=>stage.key),[longStage]);
   assert.deepEqual(lane.files['stdout.ndjson'],{sha256:hash(stdout),bytes:stdout.length});
   assert.equal(lane.inputs.length,inputs[acp?1:0]!.length);
   assert.ok(lane.files['exit.json']);
   assert.ok(lane.files['capture-status.json']);
   assert.ok(gap.lanes.every((l:{inputs:string[]})=>l.inputs.length>0));
   if(f.ledger){
     assert.equal(f.ledger.state().claims.length,1);
     assert.equal(f.ledger.state().settlements.length,1);
   }
 }else{
   assert.ok(sent.every(stage=>stage.returned));
   if(coverage){
     const verification=inputs[0]!.find(input=>Array.isArray(input.batch?.findings));
     if(split){
       const parts=inputs[0]!.filter(input=>input.verificationPart);
       // The original two parts are exchanged in full. Both seats have
       // already refuted every ID, so neither is asked to repeat 52 answers.
       assert.deepEqual(parts.map(p=>p.batch.findings.length),[40,12,0,0]);
       for(const lane of inputs){
         const verification=lane.filter(p=>p.verificationPart);
         assert.deepEqual(verification.slice(0,2).map(p=>p.other),[null,null]);
         assert.deepEqual(verification.slice(2).map(p=>p.other.assessments.length),[40,12]);
         assert.ok(verification.slice(2).every(p=>p.verificationFocus.carried.length===52));
       }
       assert.ok(parts.every(p=>p.verificationPart.batchSha256===report.result.batchSha256));
       assert.equal(new Set(report.result.synthesis.assessments.map((a:{id:string})=>a.id)).size,52);
       assert.ok(report.result.synthesis.assessments.some((a:{id:string})=>a.id==='coverage:'+hash(earlierGap)));
     }else assert.deepEqual(verification.batch.findings.map((finding:{id:string;description:string})=>[finding.id,finding.description]),
       [['coverage:'+hash(earlierGap),earlierGap]]);
     assert.equal(report.result.synthesis.assessments[0].decision,verifiedCoverage?'refuted':'confirmed');
     assert.ok(!sent.some(stage=>stage.key.endsWith('/fix')));
     if(!verifiedCoverage)assert.equal(report.result.reason,'formal_dual_coverage_unresolved');
   }
   if(!coverage||verifiedCoverage){
     assert.ok(report.result.originalClosure.openai.files['stdin.ndjson']);
     assert.ok(report.result.originalClosure.moonshot.files['stdin.ndjson']);
   }
   if(overflow){
     assert.equal(report.result.reason,'formal_review_capture_budget');
     const unsent=stages.find(stage=>stage.key===report.result.unsentStage);
     assert.equal(unsent?.key,'round-1/correctness-material-'+(pages.length+1));
     assert.equal(unsent.dispatched,false);
     assert.equal(unsent.returned,false);
     await assert.rejects(readFile(join(dirname(a),'turn-'+(inputs[0]!.length+1)+'-intent.json')),{code:'ENOENT'});
     assert.equal(inputs[1]!.length,1);
     assert.ok(pageBytes<8*1024*1024&&pages.length<48);
   }else{
     for(const path of paths.slice(0,requestedFiles))
       assert.equal(pages.filter(page=>page.path===path).map(page=>page.text).join(''),contents);
     if(!coverage){
       assert.equal(inputs[0]!.at(-1).phase,'initial-report-exchange');
       assert.equal(inputs[1]!.at(-1).phase,'initial-report-exchange');
     }
     if(batched){
       for(const [lane,other] of [[0,'impact'],[1,'correctness']] as const){
         const originals=sent.filter(stage=>stage.key.startsWith('round-1/'+other+'-material-')||
           stage.key==='round-1/'+other+'-initial').map(({key})=>{
             const returned=f.q.formalReviews().stage(operation,key).returned!;
             return other==='impact'?returned.result.report:returned.result;
           });
         assert.ok(originals.length>1);
         assert.deepEqual(inputs[lane]!.find(input=>input.phase==='initial-report-exchange').context.reports,originals);
       }
     }
   }
 }
 await controls.drain();
 const cold=await open();
 t.after(()=>cold.drain());
 const repeated=await cold.begin(f.entry.id,operation);
 assert.equal(repeated.phase,report.phase);
 assert.equal(repeated.controllerActive,false);
 assert.deepEqual((await cold.report(f.entry.id,operation)).result,report.result);
 assert.deepEqual(await Promise.all([readFile(a),readFile(b)]),originals);
 assert.deepEqual(await readFile(stdoutPath),stdout);
 if(over){
   await assert.rejects(cold.replaceEndedDual(f.entry.id,operation,1),/formal_dual_replacement_not_verified/);
   snapshot.roles.verifier_impact={...snapshot.roles.verifier_impact!,model:'fixture/model-a'};
   await rename(stdoutPath,stdoutPath+'.held');
   try{await assert.rejects(cold.prepare(f.entry.id,'missing-overflow-original'),/formal_original_operation_active_or_unknown/);}
   finally{await rename(stdoutPath+'.held',stdoutPath);}
   const next=await cold.prepare(f.entry.id,'switch-after-overflow');
   assert.notEqual(next.operation,operation);
   assert.equal(f.q.formalReviews().state(next.operation).request.aiSelections.verifier_impact.model,'fixture/model-a');
   assert.deepEqual((await cold.report(f.entry.id,operation)).result,report.result);
 }
 if(f.ledger)assert.equal(f.ledger.state().settlements.length,1);
 });
}

for(const scenario of ['native','acp','possible-send','possible-send-capability-timeout','cold-intact','cold-missing','cold-changed','cold-settled-reply'])test('formal capture-gap first-input closeout '+scenario,async t=>{
 const possible=scenario.startsWith('possible-send'),native=scenario==='native'||possible,interrupted=scenario.startsWith('cold-');
 const forceTimeout=scenario==='cold-changed'||scenario==='possible-send-capability-timeout';
 const {f,peer}=await dualPrograms(t,'pass',undefined,undefined,true,
   forceTimeout?'timeout-first-capabilities':scenario==='cold-settled-reply'?'hold-result-reply':'normal');
 const ledger=f.ledger!;
 const binary=native?f.n.config.codexExecutable:peer.binary;
 const code=await readFile(binary,'utf8');
 const marker=native?"if(m.method==='account/read')result={account:{type:'chatgpt'}};":"if(m.method==='session/new'){if(mode==='profile-delay')";
 const writeIntent=possible?"fs.writeFileSync('../turn-1-intent.json','{}');":'';
 const inject=native
   ? "if(m.method==='account/read'){"+writeIntent+"process.stderr.write('x'.repeat(16000000),()=>emit({id:m.id,result:{account:{type:'chatgpt'}}}));return;}\n"
   : "if(m.method==='session/new'){process.stderr.write('x'.repeat(16000000),()=>emit({id:m.id,result}));return;}\n";
 assert.ok(code.includes(marker));
 await writeFile(binary,code.replace(marker,inject+marker));
 const snapshot:AIPreferenceSnapshot={revision:0,scope:{account:{id:7},repository:{id:1,nodeId:'R_1',fullName:'fixture/reception'}},roles:{
   verifier_impact:{tool:'kimi',executable:peer.binary,model:'fixture/model-next',effort:'future-depth',resolvedModel:null,settingsRevision:0,
     role:'verifier_impact',project:{account:7,repository:1,nodeId:'R_1'},catalogObservedAt:new Date().toISOString()}
 }};
 const catalogSha=hash(await readFile(f.catalog));
 const open=()=>FormalReviewControls.load(f.catalog,catalogSha,f.sources,undefined,async()=>f.live,async()=>{},undefined,()=>snapshot);
 let controls=await open();t.after(()=>controls.drain());
 const {operation}=await controls.prepare(f.entry.id,'capture-gap-'+scenario);
 const fault='fixture_interruption_after_capture_gap';
 const interruption=interrupted?t.mock.method(QueueFormalRoundHost.prototype,'finishCaptureGap',async()=>{throw new Error(fault);}):null;
 const wait=async(c:FormalReviewControls)=>{
   await waitFor(async()=>!(await c.report(f.entry.id,operation)).controllerActive);
   return c.report(f.entry.id,operation);
 };
 let recoveredClaim: {id:string;stage:ReturnType<FormalReviews['stage']>['stage']}|undefined;
 assert.equal((await controls.begin(f.entry.id,operation)).controllerActive,true);
 let report=await wait(controls);
 if(forceTimeout||possible&&report.detail?.reason==='resource_provider_timeout_result_unknown'){
   const {id,stage,capture,startedAt,endedAt}=await assertUnclaimedCapabilityTimeout(f,report,operation,'round-1/correctness-initial');
   assert.equal((await peer.calls()).length,0);
   await controls.drain();
   controls=await open();
   assert.equal((await controls.report(f.entry.id,operation)).operation,operation);
   assert.equal((await f.calls()).length,0);
   assert.equal((await controls.begin(f.entry.id,operation)).controllerActive,true);
   report=await wait(controls);
   assert.equal(report.operation,operation);
   t.diagnostic(JSON.stringify({operation,capture,startedAt,endedAt,stage:stage.key,
     firstCapability:'resource_provider_timeout_result_unknown',resource:'prepared_not_sent',claimAttempts:0,
     sameOriginalOperation:true,claimsBeforeRecovery:0,resumedReason:report.detail?.reason}));
   recoveredClaim={id,stage};
 }
 interruption?.mock.restore();
 const state=f.q.formalReviews().state(operation),lane=native?'correctness':'impact';
 const stages=state.stages as ReturnType<FormalReviews['stage']>[];
 const directory=join(state.request.directory,'round-1-'+lane+'-initial'),key='round-1/'+lane+'-initial';
 const pending=JSON.stringify({operation,phase:report.phase,reason:report.detail?.reason??report.result?.reason,
   stages:report.stages,claims:ledger.state().claims.length,at:new Date().toISOString()});
 assert.equal(report.phase,interrupted||possible?'waiting':'needs_evidence',pending);
 assert.equal(report.detail?.reason??report.result?.reason,interrupted?fault:
   possible?'formal_capture_gap_unbound':'formal_review_capture_budget',pending);
 assert.ok(stages.some(s=>s.stage.key===key),pending);
 if(recoveredClaim){
   assert.deepEqual(f.q.formalReviews().stage(operation,recoveredClaim.stage.key).stage,recoveredClaim.stage);
   assert.equal(f.q.resources().status(recoveredClaim.id).claimAttempts,1);
 }
 const stdin=await readFile(join(directory,'stdin.ndjson')),stderr=await readFile(join(directory,'stderr.txt'));
 const sent=stdin.toString().trim().split('\n').map(row=>JSON.parse(row)).filter(row=>['turn/start','session/prompt'].includes(row.method));
 assert.equal(sent.length,0);
 assert.equal(stderr.length,16000000);
 const exit=await readFile(join(directory,'exit.json'));
 assert.equal(JSON.parse(exit.toString()).code,0);
 assert.equal(stages.find(s=>s.stage.key===key)?.dispatched,false);
 assert.equal(ledger.state().claims.length,1);
 const initialCalls=(await f.calls()).length;
 assert.equal(initialCalls,native?0:1);
 if(possible){
   assert.equal(report.phase,'waiting');
   assert.equal(report.detail?.reason,'formal_capture_gap_unbound');
   assert.equal(report.holdsTarget,true);
   assert.equal(state.terminal,null);
   assert.equal(state.captureGap,undefined);
   assert.equal(ledger.state().settlements.length,0);
   return;
 }
 const gap=state.captureGap as FormalCaptureGap;
 assert.equal(gap.unsentStage,key);
 assert.equal(gap.unretainedStage,undefined);
 const laneProof=gap.lanes.find(row=>row.role===(native?'reviewer':'verifier_impact'))!;
 assert.deepEqual(laneProof.inputs,[]);
 assert.equal(laneProof.files[native?'inputs.json':'prompt-boundaries.ndjson'],undefined);
 assert.deepEqual(laneProof.files['exit.json'],{bytes:exit.length,sha256:hash(exit)});
 await controls.drain();
 const cold=await open();t.after(()=>cold.drain());
 if(interrupted){
   assert.equal(report.phase,'waiting');
   assert.equal(report.detail?.reason,fault);
   assert.equal(ledger.state().settlements.length,0);
   if(scenario==='cold-settled-reply'){
     const exitPath=join(directory,'exit.json'),held=exitPath+'.held';
     const id=resourceRequestHash(stages[0]!.stage.resources[0]!);
     await cold.begin(f.entry.id,operation);
     try{
       await waitFor(()=>exists(ledger.resultRecorded));
       assert.equal(ledger.state().settlements.length,1);
       assert.equal(f.q.resources().status(id).state,'result_pending');
       await rename(exitPath,held);
       await ledger.releaseResult();
       const blocked=await wait(cold);
       assert.equal(blocked.phase,'waiting');
       assert.equal(blocked.detail.reason,'formal_capture_gap_originals_unavailable');
       assert.equal(blocked.result,null);
       assert.equal(blocked.holdsTarget,true);
       assert.equal(blocked.resourcesSettled,true);
       assert.equal(f.q.resources().status(id).resultAttempts,1);
       assert.equal((await f.calls()).length,initialCalls);
     }finally{
       await ledger.releaseResult();
       if(await exists(held))await rename(held,exitPath);
     }
     assert.deepEqual(await readFile(exitPath),exit);
   }else if(scenario!=='cold-intact'){
     const exitPath=join(directory,'exit.json');
     if(scenario==='cold-missing')await rename(exitPath,exitPath+'.held');
     else {
       const changed=Buffer.from(exit);changed[1]=0x09;
       assert.notEqual(hash(changed),hash(exit));
       assert.deepEqual(JSON.parse(changed.toString()),JSON.parse(exit.toString()));
       // Verify both result preparation and dispatch when phase completion
       // had already reached SQLite before the interruption.
       const stage=stages[0]!.stage;
       f.q.formalReviews().completeResourcePhase(operation,stage.budgetIntent,1);
       const id=resourceRequestHash(stage.resources[0]!);
       await writeFile(exitPath,changed);
       assert.throws(()=>f.q.resources().prepareOutcome(id),/formal_capture_gap_originals_unavailable/);
       await writeFile(exitPath,exit);
       f.q.resources().prepareOutcome(id);
       await writeFile(exitPath,changed);
       await assert.rejects(resourceAction(f.store,id,'record-result','background'),
         /formal_capture_gap_originals_unavailable/);
       assert.equal(f.q.resources().status(id).resultAttempts,0);
     }
     await cold.begin(f.entry.id,operation);
     const missing=await wait(cold);
     assert.equal(missing.phase,'waiting');
     assert.equal(missing.detail?.reason,'formal_capture_gap_originals_unavailable');
     assert.equal(missing.resourcesSettled,false);
     assert.equal(ledger.state().settlements.length,0);
     await assert.rejects(cold.replaceEndedDual(f.entry.id,operation,1),/formal_dual_replacement_not_verified/);
     assert.deepEqual(f.q.formalReviews().state(operation).captureGap,gap);
     assert.deepEqual(await readFile(join(directory,'stdin.ndjson')),stdin);
     assert.equal((await f.calls()).length,initialCalls);
     if(scenario==='cold-missing')await rename(exitPath+'.held',exitPath);
     else await writeFile(exitPath,exit);
   }
   await cold.begin(f.entry.id,operation);
   report=await wait(cold);
   if(scenario==='cold-settled-reply'){
     assert.equal(report.operation,operation);
     assert.equal(report.holdsTarget,false);
     assert.equal(f.q.resources().status(resourceRequestHash(stages[0]!.stage.resources[0]!)).resultAttempts,1);
   }
 }
 assert.equal(report.phase,'needs_evidence',JSON.stringify(report.detail));
 assert.equal(report.result.reason,'formal_review_capture_budget');
 assert.deepEqual(report.result.captureGap,gap);
 assert.equal(report.resourcesSettled,true);
 const settlements=ledger.state().settlements;
 assert.equal(settlements.length,1);
 assert.equal(JSON.parse(String(settlements[0]!.body)).state,native?'cancelled':'completed');
 const reopened=await cold.begin(f.entry.id,operation);
 assert.equal(reopened.controllerActive,false);
 assert.deepEqual((await cold.report(f.entry.id,operation)).result,report.result);
 await assert.rejects(cold.replaceEndedDual(f.entry.id,operation,1),/formal_dual_replacement_not_verified/);
 assert.deepEqual(ledger.state().settlements,settlements);
 assert.deepEqual(await readFile(join(directory,'stdin.ndjson')),stdin);
 assert.equal((await f.calls()).length,initialCalls);
});

for(const stage of ['mixed exchange','full refutation','mixed refutation','evidence gap only','initial gap','initial question'])for(const questionSource of
  stage==='evidence gap only'||stage==='initial gap'?['neither']:stage==='mixed refutation'||stage==='initial question'?['Moonshot']:['Moonshot','OpenAI','both'])
test('formal controller preserves '+questionSource+' Owner questions at '+stage+' in the normal report',async t=>{
 const refuted=stage.endsWith('refutation'),mixed=stage.startsWith('mixed'),gapOnly=questionSource==='neither',initial=stage.startsWith('initial');
 const mode=refuted?'refuted':'pass',phase=refuted?'conclude-unchanged-candidate':initial?'independent-initial':'initial-report-exchange';
 const {f,peer}=await dualPrograms(t,mode);
 const openaiQuestion='Should exports remain compatible with older consumers?';
 const moonshotQuestion='Which export compatibility option is required?';
 const asksOpenAI=!gapOnly&&questionSource!=='Moonshot',asksMoonshot=!gapOnly&&questionSource!=='OpenAI';
 const ownerVerdict=mixed?'REWORK_REQUIRED':'OWNER_DECISION_REQUIRED';
 const codex=await readFile(f.n.config.codexExecutable,'utf8');
 await writeFile(f.n.config.codexExecutable,codex
   .replace("text.startsWith('As the formal reviewer')","context.phase==='conclude-unchanged-candidate'")
   .replace("owner?['Choose the business acceptance requirement and record its impact and reason on Issue 72']:[]",
     'owner?['+JSON.stringify(openaiQuestion)+']:[]')
   .replace(`owner="${mode}"==='owner'||refutation&&"${mode}"==='refuted-owner'`,`owner=context.phase===${JSON.stringify(phase)}&&${asksOpenAI}`)
   .replace("verdict:owner?'OWNER_DECISION_REQUIRED'",`verdict:owner?'${ownerVerdict}'`)
   .replace('findings:problem?',`findings:(problem||owner&&${mixed})?`));
 const peerCode=await readFile(peer.binary,'utf8');
 await writeFile(peer.binary,peerCode.replaceAll("decision:'confirmed'","decision:'refuted'")
   .replace("verdict:'PASS',report:'Independent fixture full review',findings:[],coverageGaps:[],ownerQuestions:[]",
     `verdict:owner?'${ownerVerdict}':gap?'REWORK_REQUIRED':'PASS',report:'Independent fixture full review',`+
     `findings:owner&&${mixed}?[{id:'peer-blocker',priority:1,description:'Observed legacy export mismatch',evidence:['test.mjs']}]:[],`+
     `coverageGaps:gap?['Fixture evidence missing']:[],ownerQuestions:owner?[${JSON.stringify(moonshotQuestion)}]:[]`)
   .replace("if(responseKind==='message')output=envelope.batch?", `const owner=envelope.phase===${JSON.stringify(phase)}&&${asksMoonshot},gap=${gapOnly}&&(!${initial}||envelope.phase==='independent-initial');if(responseKind==='message')output=envelope.batch?`));
 const snapshot:AIPreferenceSnapshot={revision:0,scope:{account:{id:7},repository:{id:1,nodeId:'R_1',fullName:'fixture/reception'}},roles:{
   verifier_impact:{tool:'kimi',executable:peer.binary,model:'fixture/model-next',effort:'future-depth',resolvedModel:null,settingsRevision:0,
     role:'verifier_impact',project:{account:7,repository:1,nodeId:'R_1'},catalogObservedAt:new Date().toISOString()}
 }};
 const controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,async()=>{},undefined,()=>snapshot);
 t.after(()=>controls.drain());
 const {operation}=await controls.prepare(f.entry.id,'refuted-owner');
 await controls.begin(f.entry.id,operation);
 await waitFor(async()=>!(await controls.report(f.entry.id,operation)).controllerActive);
 const report=await controls.report(f.entry.id,operation);
 assert.equal(report.phase,gapOnly?'needs_evidence':'owner_decision',JSON.stringify(report.detail));
 assert.equal(report.result.exchangeRounds,refuted?1:undefined);
 assert.equal(report.result.review.verdict,asksOpenAI?ownerVerdict:'PASS');
 assert.equal(report.result.peerReview.verdict,initial?'PASS':gapOnly?'REWORK_REQUIRED':asksMoonshot?ownerVerdict:'PASS');
 assert.ok(report.fullStages.every((stage:{role:string})=>stage.role!=='fix'));
 if(!refuted)assert.deepEqual((report.stages as Array<{dispatched:boolean;key:string}>).filter(stage=>stage.dispatched).map(stage=>stage.key.split('/').at(-1)),
   ['correctness-initial','impact-initial','correctness-exchange','impact-exchange']);
 if(initial){
   const before=[await f.calls(),await peer.calls()];
   const cold=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,async()=>{},undefined,()=>snapshot);
   t.after(()=>cold.drain());
   const reopened=await cold.report(f.entry.id,operation);
   assert.equal(reopened.phase,report.phase);
   assert.deepEqual(reopened.result,report.result);
   assert.deepEqual([await f.calls(),await peer.calls()],before);
 }
 if(gapOnly){
   const original=initial?report.fullStages[1].result.report:report.result.peerReview;
   assert.deepEqual(original.coverageGaps,['Fixture evidence missing']);return;
 }
 assert.ok(report.result.originalClosure.openai);
 assert.ok(report.result.originalClosure.moonshot);
 assert.equal(report.result.fix,undefined);
 const before=[await f.calls(),await peer.calls()];
 const elements:Record<string,{textContent:string;hidden:boolean}>={};
 const element=(id:string)=>elements[id]??={textContent:'',hidden:true};
 const ui={reportNonce:0,gh:{account:{id:7},selected:{id:1}},$:element,showWorkbenchReport:()=>{},
   document:{querySelector:()=>element('original-summary')},entry:f.entry.id,operation,
   api:async(path:string)=>{
     assert.equal(path,'/api/formal-review-report/'+f.entry.id+'/'+operation);
     return controls.report(f.entry.id,operation);
   }};
 runInNewContext(await readFile(new URL('../../../web/workbench/formal-review.js',import.meta.url),'utf8'),ui);
 await runInNewContext('formalReport(entry,operation)',ui);
 const visible=element('report-body').textContent;
 assert.match(visible,/需要本人决定/);
 assert.ok(visible.includes(f.live.issue.url));
 assert.equal(visible.includes('OpenAI · '+openaiQuestion),asksOpenAI);
 assert.equal(visible.includes('Moonshot · '+moonshotQuestion),asksMoonshot);
 assert.deepEqual([await f.calls(),await peer.calls()],before);
});

test('legacy formal admission rejects compact material and cold readback refuses its old zero-page PASS',async t=>{
 const workspace=await realpath(fileURLToPath(new URL('../../../',import.meta.url)));
 const H='a3b6f209aedae4d659e4cfbeea37619716ffb88f',B='255a0954fa266130b717a0c8474c6acf3589ea35';
 try{await git(workspace,['cat-file','-e',H+'^{commit}']);await git(workspace,['cat-file','-e',B+'^{commit}']);}
 catch{t.skip('full PR 137 Git objects are unavailable');return;}
 const issue={number:72,body:'Fixture adoption for the exact large PR with a legacy review catalog.',
   url:'https://github.com/fixture/reception/issues/72'};
 const {f,peer}=await dualPrograms(t,'pass',undefined,{workspace,H,B,issue});
 const catalogBytes=await readFile(f.catalog),legacyCatalog=join(f.root,'legacy-formal-catalog.json');
 const parsed=JSON.parse(catalogBytes.toString());delete parsed.entries[0].workflowContract;
 const legacyBytes=canonical(parsed);await writeFile(legacyCatalog,legacyBytes);
 const legacy=()=>FormalReviewControls.load(legacyCatalog,hash(legacyBytes),f.sources,undefined,async()=>f.live);
 const controller=await legacy();t.after(()=>controller.drain());
 await assert.rejects(controller.prepare(f.entry.id,'legacy-full-pr'),/formal_legacy_paged_material_unsupported/);
 assert.equal(f.q.formalReviews().forEntry(f.entry.id).length,0);
 assert.equal((await f.calls()).length,0);

 // Seed the older stored request shape using the actual compact material.
 // Its source and adoption come from the real preparation path.
 const snapshot:AIPreferenceSnapshot={revision:0,scope:{account:{id:7},repository:{id:1,nodeId:'R_1',fullName:'fixture/reception'}},roles:{
   verifier_impact:{tool:'kimi',executable:peer.binary,model:'fixture/model-next',effort:'future-depth',resolvedModel:null,settingsRevision:0,
     role:'verifier_impact',project:{account:7,repository:1,nodeId:'R_1'},catalogObservedAt:new Date().toISOString()}
 }};
 const dual=await FormalReviewControls.load(f.catalog,hash(catalogBytes),f.sources,undefined,async()=>f.live,async()=>{},undefined,()=>snapshot);
 t.after(()=>dual.drain());
 const {operation}=await dual.prepare(f.entry.id,'historical-paged-legacy'),records=f.q.formalReviews();
 const {workflowReview:_,pageQueue:__,...request}=records.state(operation).request;
 assert.equal(request.material.diff,'');
 assert.ok(request.material.reviewPages.diffs[0].bytes>2**20);
 const db=new DatabaseSync(join(f.store,'queue.sqlite'));t.after(()=>db.close());
 const save=(value:unknown)=>{
   const bytes=Buffer.from(canonical(value)),sha=hash(bytes);
   db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(sha,bytes);return sha;
 };
 const original=db.prepare("SELECT data FROM events WHERE kind='formal_review_registered' AND object=?").get(operation) as {data:string};
 const {value}=JSON.parse(original.data);
 value.requestSha256=save(request);
 db.prepare("UPDATE events SET data=? WHERE kind='formal_review_registered' AND object=?")
   .run(canonical({value,sha256:save(value)}),operation);

 // A cold start of the registered legacy request must never send the compact
 // inline prompt. Even a correctly shaped prior PASS cannot close it now.
 await controller.begin(f.entry.id,operation);
 await waitFor(async()=>!(await controller.report(f.entry.id,operation)).controllerActive);
 const waiting=await controller.report(f.entry.id,operation);
 assert.equal(waiting.detail.reason,'formal_legacy_paged_material_unsupported');
 assert.equal(waiting.stages.length,0);assert.equal((await f.calls()).length,0);
 const report=validateFormalReview({candidateH:H,reviewedInputSha256:request.material.sha256,verdict:'PASS',
   report:'Synthetic old zero-page judgment',findings:[],coverageGaps:[],ownerQuestions:[]},H,request.material.sha256);
 const result={status:'pass',candidate:request.candidate,reviewKey:'round-1/review',review:report};
 assert.throws(()=>records.finish(operation,result),/formal_legacy_paged_material_unsupported/);
 const terminal={result};
 db.prepare('INSERT INTO events(kind,object,data,observed_at) VALUES(?,?,?,?)')
   .run('formal_review_terminal',operation,canonical({value:terminal,sha256:save(terminal)}),new Date().toISOString());
 const reopened=await legacy();t.after(()=>reopened.drain());
 const cold=await reopened.report(f.entry.id,operation);
 assert.equal(cold.phase,'needs_evidence');assert.equal(cold.result.recordedStatus,'pass');
 assert.equal(cold.result.reason,'formal_legacy_paged_material_unsupported');
 assert.deepEqual(cold.result.review,report);assert.equal((await f.calls()).length,0);
});

test('legacy formal inline material still completes on one direct reviewer report',async t=>{
 const f=await formalFixture(t);
 const {operation}=await f.controls.prepare(f.entry.id,'inline-legacy-review');
 await f.controls.begin(f.entry.id,operation);
 await waitFor(async()=>!(await f.controls.report(f.entry.id,operation)).controllerActive);
 const result=await f.controls.report(f.entry.id,operation);
 assert.ok(result.material.diff.length>0);assert.equal(result.material.reviewPages,undefined);
 assert.equal(result.phase,'pass',JSON.stringify(result.detail));
 assert.equal((await f.calls()).length,1);
});

for(const scenario of ['approval','native-approval','native-primary-approval','native-primary-unsent','unsent-refusal','unsent-preflight-format','native-agy','native-agy-refused','native-agy-invalid-initial','native-agy-exchange-timeout','native-agy-exchange-unsettled','blockers','early-gap','early-owner','second-work','native-second-work'] as const)test({
 approval:'Issue approval seals both original exchanges until the first-input check',
 'unsent-refusal':'Issue review reads a refusal from the original unsent peer on reconnect',
 'unsent-preflight-format':'Issue review binds a malformed peer after a proven unsent reconnect preflight',
 'native-primary-unsent':'Issue review preserves a large primary command and a proven unsent peer after an approval',
 'native-primary-approval':'Issue approval routes the first native reviewer command to the exact turn',
 'native-approval':'Issue approval reads both native reviews from separate exact checkouts',
 'native-agy':'Issue approval binds a selected Antigravity Gemini seat to its original exchange',
 'native-agy-refused':'Issue review reads the original Antigravity refusal and sends no second input',
 'native-agy-invalid-initial':'Issue review can correct a malformed original Google reply without replacing either seat',
 'native-agy-exchange-timeout':'A direct Issue review can resume only the original Google exchange after an RPC timeout',
 'native-agy-exchange-unsettled':'A direct Issue review sends no replacement exchange when Google tool readback disagrees',
 blockers:'Issue approval cannot drop an initial blocker in the exchange',
 'early-owner':'Issue approval cannot drop an initial Owner request or hand it to the author',
 'early-gap':'Issue approval cannot drop an initial evidence gap or authorize implementation',
 'second-work':'Issue revision reads back the original review and findings of the second work',
 'native-second-work':'Issue revision uses native source and preserves the original review of the second work'
}[scenario],async t=>{
 const secondWork=scenario==='second-work'||scenario==='native-second-work';
 const refused=scenario==='native-agy-refused',invalidInitial=scenario==='native-agy-invalid-initial';
 const toolReadbackMismatch=scenario==='native-agy-exchange-unsettled';
 const exchangeTimeout=scenario==='native-agy-exchange-timeout'||toolReadbackMismatch;
 const reconnect=scenario==='unsent-refusal'||scenario==='unsent-preflight-format',badFormat=scenario==='unsent-preflight-format';
 const unsentPeer=scenario==='native-primary-unsent'||reconnect;
 const google=unsentPeer||scenario==='native-agy'||refused||invalidInitial||exchangeTimeout;
 const primaryApproval=unsentPeer&&!reconnect||scenario==='native-primary-approval';
 const useNative=google||primaryApproval||scenario==='native-approval'||scenario==='native-second-work',originalBlocker=scenario==='blockers'||secondWork;
 const {f,peer}=await dualPrograms(t,'pass');
 const codex=await readFile(f.n.config.codexExecutable,'utf8');
 await writeFile(f.n.config.codexExecutable,codex.replace('context.candidate??=context.material.candidate;',
   'context=context.taskAndEvidence??context;context.candidate??={H:context.material.head};')
   .replace('reviewedInputSha256:context.material.sha256,verdict:','reviewedInputSha256:context.reviewedInputSha256,verdict:')
   .replace(/problem=!refutation[^;]+;/,originalBlocker?'problem=context.peer===null;':'$&'));
 if(primaryApproval){
   const exe=f.n.config.codexExecutable;
   const code=await readFile(exe,'utf8');
   const {reviewOutputBytes}=await import('../../src/implementation-capture.js');
   const frames=unsentPeer&&reviewOutputBytes>=18*1024*1024?264:1;
   await writeFile(exe,code.replace("approvalPolicy:'never'","approvalPolicy:'on-request'")
     .replace("rl.on('line',","let pendingReview,approved=false;const cmd=()=>({threadId:thread.id,turnId:current,item:{type:'commandExecution',id:'check',command:'git status --short',cwd:thread.cwd}});rl.on('line',")
     .replace("const m=JSON.parse(line);","const m=JSON.parse(line);if(!m.method&&m.id==='review-once'){approved=true;for(let i=0;i<"+frames+";i++)emit({method:'item/commandExecution/outputDelta',params:{threadId:thread.id,turnId:current,itemId:'check',delta:'x'.repeat(65536)}});const params=cmd();Object.assign(params.item,{status:'completed',exitCode:0});emit({method:'item/completed',params:{...params,completedAtMs:Date.now()}});finish(pendingReview);return;}")
     .replace('const finish=(report)=>{',`const finish=(report)=>{
       if(!approved){pendingReview=report;emit({method:'item/started',params:cmd()});emit({id:'review-once',method:'item/commandExecution/requestApproval',
         params:{threadId:thread.id,turnId:current,itemId:'check',command:'git status --short',cwd:thread.cwd}});return;}`));
 }
 const originalImpact=await readFile(peer.binary,'utf8'),model=google?'gemini-4-neon':'fixture/model-next';
 let impact=google?originalImpact.replaceAll('fixture/model-a','gemini-4-hydrogen').replaceAll('fixture/model-next',model)
   .replace('agentInfo:{name:tool','agentInfo:{name:"Antigravity ACP Server"')
   .replace('result={sessionId:session,configOptions:options()','result={sessionId:session,_meta:{antigravity:{tier:{id:"g1-ultra-lite-tier"}}},configOptions:options()')
   .replace("let session=","let waiting;let session=")
   .replace("if(!m.method)return;","if(!m.method){if(waiting&&m.id==='review-read'&&m.result?.outcome?.optionId==='allow'){emit(waiting.chunk);emit({id:waiting.id,result:{stopReason:'end_turn'}});waiting=null;}return;}")
   .replace('emit(chunk(outputText));',`{
     if(turn===1){
       waiting={id:m.id,chunk:chunk(outputText)};
       emit({id:'review-read',method:'session/request_permission',params:{sessionId:session,toolCall:{toolCallId:'review-read',
         kind:'execute',rawInput:{CommandLine:'git status --short'}},options:[{optionId:'allow',kind:'allow_once'},{optionId:'deny',kind:'reject_once'}]}});
       return;
     }
     emit(chunk(outputText));
   }`):
   originalImpact;
 const refusalMessage='Original native review refusal, explicitly reported by the provider.';
 if(refused)impact=impact.replace("waiting.chunk);emit({id:waiting.id,result:{stopReason:'end_turn'}})",
   "waiting.chunk);emit({id:waiting.id,result:{stopReason:'refusal'}})")
   .replace('waiting={id:m.id,chunk:chunk(outputText)}','waiting={id:m.id,chunk:chunk('+JSON.stringify(refusalMessage)+')}');
 if(unsentPeer)impact=impact.replace('sessionCapabilities:{close:{}}','sessionCapabilities:{close:{},resume:{}}');
 if(reconnect){
   const path=f.n.config.codexExecutable;
   await writeFile(path,(await readFile(path,'utf8')).replace("if(m.method==='thread/start'){",`
     if(m.method==='thread/read'||m.method==='thread/resume'){
       const original=JSON.parse(fs.readFileSync('../correctness/thread.json','utf8'));
       thread={...original.thread,ephemeral:false,status:{type:'idle'},turns:[{id:'fixture-turn-1',status:'completed'}]};
       turn=1;emit({id:m.id,result:{...original,thread}});return;
     }
     if(m.method==='thread/start'){`).replace("if(m.method==='account/rateLimits/read')result",`
     if(${badFormat}&&m.method==='account/rateLimits/read'&&fs.existsSync('../correctness/turn-1-final.json')&&!fs.existsSync('../preflight')){
       fs.writeFileSync('../preflight','failed');
       emit({id:m.id,error:{code:-32603,message:'failed to fetch codex rate limits: error sending request for url (https://chatgpt.com/backend-api/wham/usage)'}});return;
     }
     if(m.method==='account/rateLimits/read')result`));
   impact=impact.replace("if(m.method==='session/new')result=",`
     if(m.method==='session/resume'){session=m.params.sessionId;m.method='session/new';}
     if(m.method==='session/new')result=`).replace("if(turn===1){\n       waiting=",`
     if(turn===1&&!input.includes('in valid JSON')){
       emit(chunk(${badFormat?"'{invalid'":JSON.stringify(refusalMessage)}));
       emit({id:m.id,result:{stopReason:'${badFormat?'end_turn':'refusal'}'}});return;
     }
     if(false){waiting=`);
 }
 if(invalidInitial)impact=impact.replace('sessionCapabilities:{close:{}}','sessionCapabilities:{close:{},resume:{}}')
   .replace('waiting={id:m.id,chunk:chunk(outputText)}',
     'waiting={id:m.id,chunk:chunk('+JSON.stringify('{"verdict":"PASS","report":"Unescaped "quote" in a report"}')+')}');
 if(exchangeTimeout){
   const history=join(f.root,'google-review-history.json');
   impact=impact.replace('sessionCapabilities:{close:{}}','loadSession:true,sessionCapabilities:{close:{},resume:{}}')
     .replace('let waiting;let session=',`const history=${JSON.stringify(history)};let reattached=false;let waiting;let session=`)
     .replace('let result={};if(m.jsonrpc',`let result={};
       if(m.method==='session/load'||m.method==='session/resume'){
         const original=JSON.parse(fs.readFileSync(history,'utf8'));
         if(m.params.sessionId!==original.session)throw Error('wrong fixture session');
         session=original.session;reattached=true;
         if(m.method==='session/load'){
           if(${toolReadbackMismatch})original.updates.at(-1).params.update.status='in_progress';
           for(const update of original.updates)emit(update);
         }
         emit({id:m.id,result:{sessionId:session,_meta:{antigravity:{tier:{id:'g1-ultra-lite-tier'}}},configOptions:options()}});
         return;
       }
       if(m.jsonrpc`)
     .replace('if(turn===1){\n       waiting=',`if(!reattached){
       const state=turn===1?{session,updates:[]}:JSON.parse(fs.readFileSync(history,'utf8'));
       const update=(sessionUpdate,text)=>({method:'session/update',params:{sessionId:session,update:{sessionUpdate,content:{type:'text',text}}}});
       const answer=turn===1?outputText:'Incomplete exchange';
       state.updates.push(update('user_message_chunk',input),update('agent_message_chunk',answer));
       if(turn===2)state.updates.push({method:'session/update',params:{sessionId:session,update:{sessionUpdate:'tool_call',toolCallId:'review-read-2',status:'completed'}}});
       fs.writeFileSync(history,JSON.stringify(state));
       if(turn===2){emit(chunk(answer));emit(state.updates.at(-1));return;}
     }
     if(turn===1&&!reattached){
       waiting=`);
 }
 const early=scenario==='early-gap'||scenario==='early-owner',ownerQuestion=scenario==='early-owner';
 const concern=ownerQuestion?'Which version should be supported?':'Missing download failure evidence';
 if(early){
   const old="verdict:'PASS',report:'Independent fixture full review',findings:[],coverageGaps:[],ownerQuestions:[]";
   assert.ok(impact.includes(old));
   impact=impact.replace(old,`verdict:envelope.peer===null?'REWORK_REQUIRED':'PASS',report:'Original report',findings:[],
     coverageGaps:envelope.peer===null&&${!ownerQuestion}?[${JSON.stringify(concern)}]:[],
     ownerQuestions:envelope.peer===null&&${ownerQuestion}?[${JSON.stringify(concern)}]:[]`);
 }
 await writeFile(peer.binary,impact.replaceAll('envelope.material.candidate.H','envelope.material.head')
   .replace("envelope=JSON.parse(responseKind==='message'?input:input.slice(input.lastIndexOf('\\n')+1))",
     "received=JSON.parse(responseKind==='message'?input:input.slice(input.lastIndexOf('\\n')+1)),envelope=received.taskAndEvidence?.originalInput?JSON.parse(fs.readFileSync(received.taskAndEvidence.originalInput.path,'utf8')):received.taskAndEvidence??received")
   .replace('reviewedInputSha256:envelope.material.sha256,','reviewedInputSha256:envelope.reviewedInputSha256,'));
 const issue=f.live.issue,body=issue.body+(google?'x'.repeat(202000):'')+'\n\n## 用户视角验收计划\n- Verify the original behavior.';
 const material={work:randomUUID(),repository:f.live.candidate.repository,head:f.live.candidate.H,goal:'Verify the fixed Issue',
   issue:{...issue,body,bodySha256:hash(body)}};
 const choice={tool:google?'agy':'kimi',executable:peer.binary,model,effort:google?'max':'future-depth',resolvedModel:null,
   settingsRevision:0,role:'verifier_impact',project:{account:7,repository:1,nodeId:'R_1'},catalogObservedAt:new Date().toISOString()} as const;
 const {repository:_,issue:_issue,kind:_kind,schemaVersion:_schema,...owner}=f.owner.a.configuration().profile;
 const configPath=join(f.root,'ordinary-work.json'),config=canonical({root:join(f.root,'ordinary'),executor:f.entry.config,verification:unusedDockerFixture,owner});
 await writeFile(configPath,config);
 const scope={account:{id:7,login:'fixture'},repository:{id:1,nodeId:'R_1',fullName:material.repository,defaultHead:material.head},generation:1} as Parameters<ProjectWork['detail']>[0];
 const currentIssue={...material.issue,title:'Issue review',defaultHead:material.head};
 let observedIssue=currentIssue;
 const work=await ProjectWork.open({path:configPath,sha256:hash(config)},async()=>observedIssue,async()=>{},async()=>assert.fail('no implementation dispatch'));
 t.after(()=>work.drain());
 if(google){
  const settings:AIPreferenceSnapshot={revision:0,scope,roles:{formal_peer:{...choice,role:'formal_peer'}},nativeExecution:'read-only'};
  await assert.rejects(async()=>withAIPreferences(settings,()=>work['projectReviewPeer'](scope)),/project_review_native_restriction_unsupported/);
  assert.equal(withAIPreferences({...settings,nativeExecution:'inherit'},()=>work['projectReviewPeer'](scope)).tool,'agy');
  assert.equal((await peer.calls()).length,0);
 }
 const initial:ProjectWorkDraft={id:material.work,requestId:randomUUID(),conversationId:randomUUID(),issue:currentIssue,goal:material.goal,
   issueReviewRequired:true,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),revision:0,version:0,stage:'draft',problem:null,events:[]};
 const first=secondWork?work['store'].create(scope,{...initial,id:randomUUID(),goal:'Verify the first work’s different goal'}):undefined;
 const draft=work['store'].create(scope,{...initial,...(first?{issueReviewSourceWork:first.id}:{})},!first);
 const directory=work['issueReviewPath'](material);await mkdir(dirname(directory),{recursive:true});
 let commandControl:import('../../src/project-issue-review.js').IssueReviewCommandControl|undefined;
 const related=google?[{objects:f.entry.objects,H:f.live.candidate.B}]:undefined;
 const executor=exchangeTimeout?{...f.n.config,timeoutMs:1200}:f.n.config;
 const reviewing=runProjectIssueReview(directory,material,choice,executor,async()=>{
   if(unsentPeer&&await exists(join(directory,'correctness','turn-1-final.json')))throw Error('github_connection_unavailable');
 },()=>{},()=>{},()=>{},undefined,undefined,
   useNative?{objects:f.entry.objects,...(related?{related}:{}),
     ...(scenario==='native-approval'?{reachableHistory:true as const}:{})}:undefined,
   google||primaryApproval?control=>{commandControl=control;}:undefined);
 if(!reconnect&&(google||primaryApproval)){
  await Promise.race([reviewing.then(()=>assert.fail('native command should wait for a decision')),
    waitFor(async()=>!!commandControl?.current())]);
  const command=commandControl!.current()!;
  if(primaryApproval)assert.equal(Reflect.get(command,'provider'),'Codex');
  assert.equal(command.command,'git status --short');
  await assert.rejects(commandControl!.decide('0'.repeat(64),'accept'),/native_command_approval_changed/);
  await commandControl!.decide(command.sha256,'accept');
  await assert.rejects(commandControl!.decide(command.sha256,'accept'),/native_command_approval_changed/);
 }
 if(unsentPeer){
   await assert.rejects(reviewing,/github_connection_unavailable/);
   const check=()=>readProjectIssueReview(directory,material,()=>assert.fail('incomplete peer cannot approve'));
   const original=await check();
   assert.equal(original?.reason,'project_issue_review_peer_initial_unsent',JSON.stringify(original));
   assert.equal(original.state,'ready_to_retry');
   if(reconnect){
     const resume=()=>runProjectIssueReview(directory,material,choice,executor,async()=>{},()=>{},()=>{},()=>{},undefined,
       undefined,{objects:f.entry.objects,related},()=>{});
     if(badFormat){
       await assert.rejects(resume(),/executor_rpc_error/);
       assert.equal((await check())?.reason,'project_issue_review_rate_limit_read_retry_available');
     }
     await assert.rejects(resume(),badFormat?SyntaxError:/native_model_refused/);
     const after=await check();
     if(badFormat)assert.equal(after?.reason,'project_issue_review_peer_format_recovery_available');
     else{
       assert.equal(after?.state,'refused');
       assert.equal(after.refusal.message,refusalMessage);
       await assert.rejects(resume(),/project_issue_review_original_unknown/);
     }
     assert.equal((await peer.calls()).length,1);
     const file=join(directory,'original-session-peer-initial'+(badFormat?'-retry-2':''),'previous.json');
     const previous=await readFile(file);
     await writeFile(file,'{}');assert.equal((await check())?.state,'pending_or_unknown');
     await writeFile(file,previous);assert.deepEqual(await check(),after);
     if(badFormat){
       await resume();
       const final=await readProjectIssueReview(directory,material);
       assert.equal(final?.state,'returned',JSON.stringify(final));
       assert.equal(final.approved,true);
     }
     return;
   }
   const raw=await readFile(join(directory,'correctness','stdout.ndjson'));
   const {reviewOutputBytes}=await import('../../src/implementation-capture.js');
   if(reviewOutputBytes>=18*1024*1024)assert.ok(raw.length>16*1024*1024);
   const path=join(directory,'correctness','reconciled-tools.json'),bytes=await readFile(path);
   await writeFile(path,'[]');
   assert.equal((await check())?.state,'pending_or_unknown');
   await writeFile(path,bytes);
   assert.deepEqual(await check(),original);
   assert.equal((await peer.calls()).length,0);assert.equal((await f.calls()).length,1);
   return;
 }
 if(refused){
   await assert.rejects(reviewing,/native_model_refused/);
   const receipt=await readProjectIssueReview(directory,material,()=>assert.fail('a refusal cannot approve'));
   assert.equal(receipt?.state,'refused');
   assert.equal(receipt.refusal.company,'Google');
   assert.equal(receipt.refusal.model,model);
   assert.equal(receipt.refusal.message,refusalMessage);
   assert.equal((await peer.calls()).length,1);
   await assert.rejects(runProjectIssueReview(directory,material,choice,f.n.config,async()=>{},()=>{},()=>{},()=>{},
     undefined,undefined,{objects:f.entry.objects,...(related?{related}:{})}),/project_issue_review_original_unknown/);
   assert.equal((await peer.calls()).length,1);
   return;
 }
 if(invalidInitial){
   await assert.rejects(reviewing,SyntaxError);
   const raw=join(directory,'minimality','stdout.ndjson'),original=await readFile(raw);
   let approval=false;
   const receipt=await readProjectIssueReview(directory,material,()=>{approval=true;});
   assert.equal(approval,false);
   assert.equal(receipt?.state,'ready_to_retry');
   assert.equal(receipt.reason,'project_issue_review_peer_format_recovery_available');
   assert.deepEqual(await readProjectIssueReview(directory,material),receipt);
   assert.deepEqual(await readFile(raw),original);
   assert.equal((await f.calls()).length,1);
   assert.equal((await peer.calls()).length,1);
   return;
 }
 if(exchangeTimeout){
   await assert.rejects(reviewing,/executor_rpc_timeout/);
   const peerWire=join(directory,'minimality','stdout.ndjson'),originalPeer=await readFile(peerWire);
   const primaryWire=join(directory,'correctness','stdout.ndjson'),originalPrimary=await readFile(primaryWire);
   const originalInputs=await peer.calls();
   assert.equal(originalInputs.length,2);
   assert.equal((await f.calls()).length,2);
   const cold=await readProjectIssueReview(directory,material);
   assert.equal(cold?.state,'ready_to_retry',JSON.stringify(cold));
   assert.equal(cold.reason,'project_issue_review_interrupted_exchange_readback_available');

   const resume=()=>runProjectIssueReview(directory,material,choice,executor,async()=>{},()=>{},()=>{},()=>{},
     undefined,undefined,{objects:f.entry.objects,...(related?{related}:{})},()=>{});
   if(toolReadbackMismatch){
     await assert.rejects(resume(),/project_issue_review_original_unknown/);
     assert.equal((await f.calls()).length,2);
     assert.equal((await peer.calls()).length,2);
     assert.deepEqual(await readFile(peerWire),originalPeer);
     assert.deepEqual(await readFile(primaryWire),originalPrimary);
     return;
   }
   await resume();
   const readback=await readProjectIssueReview(directory,material);
   assert.equal(readback?.state,'returned',JSON.stringify(readback));
   assert.equal(readback.approved,true);
   assert.equal(readback.minimality.sessionId,originalInputs[0].session);
   assert.equal((await f.calls()).length,2);
   const peerInputs=await peer.calls();
   assert.equal(peerInputs.length,3);
   assert.ok(peerInputs.every(input=>input.session===originalInputs[0].session));
   assert.deepEqual(await readFile(peerWire),originalPeer);
   assert.deepEqual(await readFile(primaryWire),originalPrimary);
   await resume();
   assert.equal((await peer.calls()).length,3);
   return;
 }
 await reviewing;
 if(useNative){
  const original=async(seat:string)=> (await readFile(join(directory,seat,'stdin.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line));
  const first=await original('correctness'),second=await original('minimality');
  const primary=first.find(row=>row.method==='thread/start')!.params,impact=second.find(row=>row.method==='session/new')!.params;
  assert.notEqual(primary.cwd,impact.cwd);
  assert.equal(primary.baseInstructions,undefined);assert.equal(primary.dynamicTools,undefined);
  for(const cwd of [primary.cwd,impact.cwd])assert.equal(await git(cwd,['rev-parse','HEAD']),material.head);
  if(scenario==='native-approval')for(const cwd of [primary.cwd,impact.cwd]){
    assert.equal(await git(cwd,['rev-parse','--is-shallow-repository']),'false');
    assert.equal(await git(cwd,['rev-parse',f.live.candidate.B+'^{commit}']),f.live.candidate.B);
  }
  const firstWire=JSON.parse(first.find(row=>row.method==='turn/start')!.params.input[0].text);
  const secondWire=JSON.parse(second.find(row=>row.method==='session/prompt')!.params.prompt[0].text);
  assert.notEqual(firstWire.rolePolicy.text,secondWire.rolePolicy.text);
  if(google){
   const attachment=await readFile(secondWire.taskAndEvidence.originalInput.path,'utf8');
   assert.equal(hash(attachment),secondWire.taskAndEvidence.originalInput.sha256);
   assert.deepEqual(JSON.parse(attachment),firstWire.taskAndEvidence);
   assert.match(attachment,/Verify the original behavior/);
   assert.ok(Buffer.byteLength(JSON.stringify(secondWire))<10000);
   assert.deepEqual(secondWire.relatedCandidates,[{H:f.live.candidate.B,ref:'refs/tongxu/review-source-1'}]);
   for(const cwd of [primary.cwd,impact.cwd])assert.equal(await git(cwd,['rev-parse','refs/tongxu/review-source-1']),f.live.candidate.B);
  }else assert.deepEqual(firstWire.taskAndEvidence,secondWire.taskAndEvidence);
 }
 let approval:import('../../src/project-issue-review.js').IssueReviewApproval|undefined;
 const read=async()=>{
   approval=undefined;
   return readProjectIssueReview(directory,material,value=>{approval=value;});
 };
 const current=await read();assert.equal(current?.state,'returned');
 if(scenario==='native-agy'){
   const groups=await Promise.all(['correctness','minimality'].map(async seat=>
     -JSON.parse(await readFile(join(directory,seat,'process.json'),'utf8')).pid));
   const kill=process.kill;
   const occupied=t.mock.method(process,'kill',(pid:number,signal?:number|string)=>
     signal===0&&groups.includes(pid)?true:kill(pid,signal as NodeJS.Signals));
   try{
     const [recorded,live]=await Promise.all([readRecordedRequirementReview(directory,material),read()]);
     assert.deepEqual(recorded,current);
     const details=Object.assign(Object.create(ProjectWork.prototype),{
       issueReviewMaterial:()=>material,issueReviewPath:()=>directory,issueReviews:new Map(),
       store:{issueProposalAssociation:()=>true},executor:async()=>({executionKind:current.executionKind})
     });
     const draft={issueReviewRequired:true,issue:material.issue};
     assert.deepEqual(await details.issueReviewState({},draft,undefined,false,undefined,true),recorded);
     assert.notEqual((await details.issueReviewState({},draft)).state,'returned');
     assert.notEqual(live?.state,'returned');
     assert.equal(approval,undefined);
     const path=join(directory,'minimality','exit.json'),exit=await readFile(path);
     await writeFile(path,'{}');
     try{assert.notEqual((await readRecordedRequirementReview(directory,material))?.state,'returned');}
     finally{await writeFile(path,exit);}
   }finally{occupied.mock.restore();}
   assert.deepEqual(await read(),current);
 }
 if(google){
   assert.equal(current.minimality.company,'Google');
   assert.equal(current.minimality.model,model);
   const initial=current.correctness.initial.report,exchange=await readFile(join(directory,'minimality','review-input-2.json'),'utf8');
   assert.ok(exchange.includes(initial));
   assert.equal((await peer.calls()).length,2);
 }
 if(early){
   const before=[await f.calls(),await peer.calls()];
   assert.equal(current.correctness.exchanged.verdict,'PASS');
   assert.equal(current.minimality.exchanged.verdict,'PASS');
   const requireApproval=()=>work['requireIssueReview'](scope,draft,true,'fixture');
   const issued=!!await requireApproval().catch(()=>null);
   t.diagnostic(JSON.stringify({scenario,approved:current.approved,issued,ownerQuestion}));
   assert.equal(issued,false);
   assert.equal(current.approved,false);assert.equal(approval,undefined);
   assert.deepEqual(current.unresolvedFindings?.map(f=>f.id),[(ownerQuestion?'owner:':'coverage:')+hash(concern)]);
   await assert.rejects(requireApproval,/approval_pending/);
   const revision=await work['issueRevisionSource'](scope,draft);
   if(ownerQuestion)assert.equal(revision,null);
   else assert.equal(revision?.input.unresolvedFindings?.[0]?.description,concern);
   assert.deepEqual(await read(),current);
   assert.deepEqual([await f.calls(),await peer.calls()],before);
   return;
 }
 if(originalBlocker){
   assert.equal(current.approved,false);assert.equal(approval,undefined);
   assert.equal(current.correctness.exchanged.verdict,'PASS');assert.equal(current.minimality.exchanged.verdict,'PASS');
   assert.deepEqual(current.unresolvedFindings?.map(f=>f.id),['correctness:F1','correctness:F2']);
   await assert.rejects(work['requireIssueReview'](scope,draft,true,'fixture'),/approval_pending/);
   const revision=await work['issueRevisionSource'](scope,draft);
   assert.ok(revision);
   if(first){
     assert.equal(revision.input.material.work,draft.id);
     assert.equal(revision.input.material.goal,material.goal);
     const {runProjectIssueRevision,readProjectIssueRevision}=await import('../../src/project-issue-review.js');
     const proposal=body+'\n- Verify the caller and its original expected result.';
     const executable=f.n.config.codexExecutable,program=await readFile(executable,'utf8'),marker='if(m.params.outputSchema.properties.reviewedInputSha256)';
     assert.ok(program.includes(marker));
     if(useNative){
       const refused=revision.directory+'-refused',message='Fixture explicitly refused the revision.';
       await writeFile(executable,program.replace(marker,[
         "if(context.unresolvedFindings&&m.params.outputSchema.properties.report){",
         "emit({method:'turn/completed',params:{threadId:thread.id,turn:{id:current,status:'failed',items:[],",
         "error:{codexErrorInfo:'cyberPolicy',message:"+JSON.stringify(message)+"}}}});return;}",marker
       ].join('\n')));
       await assert.rejects(runProjectIssueRevision(refused,revision.input,f.n.config,async()=>{},()=>{},()=>{},
         {objects:f.entry.objects,restriction:'read-only'}),/native_model_cyber_policy_refused/);
       const read=()=>readProjectIssueRevision(refused,revision.input);
       const reply=await read();
       assert.equal(reply?.state,'refused');assert.equal(reply.refusal.message,message);
       const file=join(refused,'author','native-cyber-refusal.json'),bytes=await readFile(file);
       await writeFile(file,'{}');assert.equal((await read())?.state,'pending_or_unknown');
       await writeFile(file,bytes);assert.deepEqual(await read(),reply);
     }
     await writeFile(executable,program.replace(marker,`if(context.unresolvedFindings&&m.params.outputSchema.properties.report){
       finish({candidateH:context.material.head,title:'Revised second work',report:${JSON.stringify(proposal)}});return;}`+marker));
     await runProjectIssueRevision(revision.directory,revision.input,f.n.config,async()=>{},()=>{},()=>{},
       useNative?{objects:f.entry.objects,restriction:'read-only'}:undefined);
     assert.equal((await readProjectIssueRevision(revision.directory,revision.input))?.state,'ready');
     if(useNative){
       const launch=JSON.parse(await readFile(join(revision.directory,'author','launch.json'),'utf8'));
       assert.equal(launch.cwd,join(revision.directory,'author-checkout'));
       assert.equal(await git(launch.cwd,['rev-parse','HEAD']),material.head);
       const wire=(await readFile(join(revision.directory,'author','stdin.ndjson'),'utf8')).trim().split('\n').map(row=>JSON.parse(row));
       assert.equal(wire.find(row=>row.method==='thread/start')?.params.sandbox,'read-only');
     }
     const pending={directory:revision.directory,previousBodySha256:hash(body),proposalSha256:hash(proposal)};
     work['store'].reserveIssueRevision(scope,draft,pending);
     observedIssue={...currentIssue,body:proposal,bodySha256:hash(proposal)};
     assert.deepEqual(await work['readCurrentIssue'](scope,observedIssue.number),observedIssue);
     assert.equal(work['store'].get(scope,first.id).issue.bodySha256,hash(body));
     assert.deepEqual(work['store'].get(scope,draft.id).issueRevisions?.[0]?.unresolvedFindings,revision.input.unresolvedFindings);
     assert.equal(work['store'].pendingIssueRevision(scope,observedIssue.number),undefined);
   }
   return;
 }
 const original=approval!;
 assert.ok(original.sha256);
 const fixture=await work['requireIssueReview'](scope,draft,true,'fixture');assert.equal(fixture?.sha256,original.sha256);
 const native=await work['issueReviewState'](scope,draft,()=>assert.fail('a fixture cannot issue native approval'),false,'native_capture');
 assert.ok(native?.state==='returned'&&native.executionKind==='fixture'&&!native.approved&&'requiredExecutionKind' in native);
 await assert.rejects(work['requireIssueReview'](scope,draft,true,'native_capture'),/approval_pending/);
 assert.equal((await work['requireIssueReview'](scope,draft,true,'fixture'))?.sha256,original.sha256);
 // Exercise both mode transitions at the consuming gate. The native result here is a typed stand-in.
 const originalState=work['issueReviewState'].bind(work),fixtureState=await originalState(scope,draft,undefined,false,'fixture');
 const resolved=t.mock.method(work as any,'issueReviewState',async(_scope:unknown,_draft:unknown,bind?:(proof:typeof original)=>void)=>{
   bind?.(original);return {...fixtureState,executionKind:'native_capture'};
 });
 try{
   await assert.rejects(work['requireIssueReview'](scope,draft,true,'fixture'),/approval_pending/);
   assert.equal((await work['requireIssueReview'](scope,draft,true,'native_capture'))?.sha256,original.sha256);
 }finally{resolved.mock.restore();}
 const wire=join(directory,'minimality','stdout.ndjson'),hidden=wire+'.missing';
 await rename(wire,hidden);
 try{
   assert.throws(original.assertCurrent,/project_issue_review_approval_pending/);
   assert.equal((await read())?.state,'pending_or_unknown');
   assert.equal(approval,undefined);
 }finally{await rename(hidden,wire);}
 assert.equal((await read())?.state,'returned');
 assert.equal(approval!.sha256,original.sha256);
 original.assertCurrent();
});

test('planning and both Issue reviewers bind an ordinary supersession to the exact prior definition',async t=>{
 const endpoint=JSON.parse(await readFile(process.env.TONGXU_TEST_DOCKER_CONFIG!,'utf8')).endpoint;
 const docker=await dockerProtocolFixture(t,endpoint),{f,peer}=await dualPrograms(t,'pass',docker.config);
 const {planAndReviewSupplement,readPlannedSupplement,supplementPlanningDirectory}=await import('../../src/project-supplement-planning.js');
 const workflow=await readCodingWorkflowSource(),id='supplement-'+randomUUID(),H=f.live.candidate.H;
 const ref='work-acceptance@'+hash('exact previous 24-hour validation'),text='Keep downloads for 48 hours and retain the lower time boundary.';
 const source={input:{repository:f.live.candidate.repository,target:{source:'work-A',task:'task-A',operation:randomUUID(),requestId:randomUUID()},H1:H,requestId:id,text},
   source:{path:f.entry.objects,H,repository:f.live.candidate.repository},issue:{...f.live.issue,bodySha256:hash(f.live.issue.body)},workflowPrompt:workflow.prompt('engineering_owner'),
   previousValidations:{goal:'Downloads expire after 24 hours',acceptance:['Reject earlier than creation','Reject at 24 hours'],
     definitions:[{ref,requirement:'Downloads expire after 24 hours',acceptance:['Reject earlier than creation','Reject at 24 hours']}]}};
 const change={ref,retired:'Reject at 24 hours',retained:['Reject earlier than creation']};
 const proposal={goal:text,acceptance:['Reject earlier than creation','Reject at 48 hours'],allowedPaths:['sample.js'],materialPaths:['sample.js','AGENTS.md'],protectedPaths:['AGENTS.md'],
   questions:[],report:'The previous upper-bound assertion is explicitly superseded.',validation:{description:'Both time boundaries',replaces:[change],
    script:"import assert from 'node:assert/strict';import {available} from './sample.js';assert.equal(available(-1),false);assert.equal(available(48),false);assert.equal(available(24),true);"}};
 const codex=await readFile(f.n.config.codexExecutable,'utf8');
 await writeFile(f.n.config.codexExecutable,codex.replace('context.candidate??=context.material.candidate;','context.candidate??={H:context.source?.H??context.material.head};')
   .replace('reviewedInputSha256:context.material.sha256,verdict:','reviewedInputSha256:context.reviewedInputSha256,verdict:')
   .replace("if(mode==='host-unavailable'&&turn===1)","if(context.kind==='project_work_engineering_preparation'){tool('tongxu_repository_file',{path:'sample.js'});return;}if(mode==='host-unavailable'&&turn===1)")
   .replace('if(m.error)return;const v=',"if(context.kind==='project_work_engineering_preparation'){finish({candidateH:context.source.H,decision:'confirmed',proposal:"+JSON.stringify(proposal)+"});return;}if(m.error)return;const v="));
 const impact=await readFile(peer.binary,'utf8');
 await writeFile(peer.binary,impact.replaceAll('envelope.material.candidate.H','envelope.material.head')
   .replace('reviewedInputSha256:envelope.material.sha256,','reviewedInputSha256:envelope.reviewedInputSha256,'));
 const choice={tool:'kimi',executable:peer.binary,model:'fixture/model-next',effort:'future-depth',resolvedModel:null,
   settingsRevision:0,role:'verifier_impact',project:{account:7,repository:1,nodeId:'R_1'},catalogObservedAt:new Date().toISOString()} as const;
 const root=join(f.root,'ordinary-supplements');await mkdir(join(root,'supplement-planning'),{recursive:true,mode:0o700});
 const result=await planAndReviewSupplement(root,source,choice,f.n.config,docker.config,async()=>{},()=>{},()=>false,()=>{},()=>{});
 assert.equal(result.state,'returned');
 const review=await readPlannedSupplement(root,source.input,'fixture');
 assert.deepEqual(review?.validation.replaces,[change]);assert.equal(review?.replies.length,4);
 assert.equal(await readPlannedSupplement(root,source.input,'native_capture'),null);
 const directory=supplementPlanningDirectory(root,source.input),bytes=await readFile(join(directory,'review','request.json'),'utf8');
 const material=JSON.parse(bytes).material.issue.body;
 assert.ok(material.includes(ref)&&material.includes(change.retired)&&material.includes(proposal.validation.script));
 const wire=await readFile(join(directory,'preparation','native','stdin.ndjson'),'utf8');
 const sent=wire.trim().split('\n').map(line=>JSON.parse(line)).find(m=>m.method==='turn/start');
 assert.equal(sent.params.outputSchema.title,'tongxu-work-supplement-v1');
 assert.deepEqual(JSON.parse(sent.params.input[0].text).previousValidations,source.previousValidations);
});
for(const mode of ['current','legacy-partial','legacy-complete'])test(
 mode==='current'?'both original combination reviewers read the full PR 137 diff and requested large source':
 'historical combination exchange preserves the original '+mode+' source capture',async t=>{
 const legacy=mode!=='current',legacyComplete=mode==='legacy-complete';
 const workspace=await realpath(fileURLToPath(new URL('../../../',import.meta.url)));
 const H=legacy?'f4c2d08647e35b241c5fe32e7c8950c79378625c':'d2cdf9114218309c9fc013ad211ce59fe17efa7a',B='255a0954fa266130b717a0c8474c6acf3589ea35';
 try{await git(workspace,['cat-file','-e',H+'^{commit}']);await git(workspace,['cat-file','-e',B+'^{commit}']);}
 catch{t.skip('full PR 137 Git objects are unavailable');return;}
 const {f,peer}=await dualPrograms(t,'pass');
 const {paged}=await formalCombinationEvidence(workspace,B,B,H);
 const path='tests/project-repair/integration.test.ts';
 const fileIndex=paged.reviewPages.sources.findIndex(source=>source.path===path);
 assert.ok(fileIndex>=0);
 const sourceId='f'+fileIndex;
 const otherPath='src/project-work.ts';
 const otherIndex=paged.reviewPages.sources.findIndex(source=>source.path===otherPath);
 assert.ok(otherIndex>=0);
 const otherId='f'+otherIndex;
 const requests=(input:string)=>`((${input}.reviewEvidenceAccess||'').includes('Omission does not withdraw')
   ?(${input}.material.integration&&${input}.peer===null?['material:${sourceId}:0','material:${otherId}:0']:[])
   :(${input}.page?.id==='d0'&&${input}.page.nextOffset===null?['material:${sourceId}:0']:
     ${legacyComplete}&&${input}.page?.id==='${sourceId}'&&${input}.page.nextOffset!==null
       ?['material:${sourceId}:'+(${input}.page.nextOffset)]:[]))`;
 const codex=await readFile(f.n.config.codexExecutable,'utf8');
 await writeFile(f.n.config.codexExecutable,codex.replace('context.candidate??=context.material.candidate;',
   'context.candidate??={H:context.material.head};')
   .replace('reviewedInputSha256:context.material.sha256,verdict:','reviewedInputSha256:context.reviewedInputSha256,verdict:')
   .replace("problem||incomplete?'REWORK_REQUIRED':'PASS'","problem||incomplete||"+requests('context')+".length?'REWORK_REQUIRED':'PASS'")
   .replace("coverageGaps:incomplete?['Fixture missing caller evidence']:[]","coverageGaps:"+requests('context')));
 const impact=await readFile(peer.binary,'utf8');
 await writeFile(peer.binary,impact.replaceAll('envelope.material.candidate.H','envelope.material.head')
   .replace("reviewedInputSha256:envelope.material.sha256,verdict:'PASS'",
     "reviewedInputSha256:envelope.reviewedInputSha256,verdict:"+requests('envelope')+".length?'REWORK_REQUIRED':'PASS'")
   .replace('findings:[],coverageGaps:[],ownerQuestions:[]','findings:[],coverageGaps:'+requests('envelope')+',ownerQuestions:[]'));
 const body=!legacy&&process.env.TONGXU_TEST_FORMAL_ISSUE_BODY?
   await readFile(process.env.TONGXU_TEST_FORMAL_ISSUE_BODY,'utf8'):'Fixed requirements';
 const material={work:randomUUID(),repository:'wlvh/tongxu',head:H,goal:'Keep complete fixed evidence',
   issue:{number:123,body,bodySha256:hash(body),url:'https://github.com/wlvh/tongxu/issues/123'},
   integration:{previousWorkHead:H,originalBase:B,base:B,tree:await git(workspace,['rev-parse',H+'^{tree}']),target:'main',
     registeredTests:{fixture:true},...paged}};
 const choice={
   tool:'kimi' as const,executable:peer.binary,model:'fixture/model-next',effort:'future-depth',resolvedModel:null,settingsRevision:0,
   role:'verifier_impact',project:{account:7,repository:1,nodeId:'R_1'},catalogObservedAt:new Date().toISOString()
 } as const;
 const originalDirectory=join(f.root,'dual-review');
 let directory=originalDirectory;
 let originals:Buffer[]=[];
 const captures=[join(originalDirectory,'request.json'),...['correctness','minimality'].map(lane=>join(originalDirectory,lane,'stdin.ndjson'))];
 if(legacy){
   const source=await readCodingWorkflowSource();
   const request={material,correctness:source.prompt('pr_review_correctness'),minimality:source.prompt('pr_review_impact'),
     peer:choice,executionKind:'fixture',verdictProtocol:1,integrationObjects:workspace};
   const frozen=canonical(request),reviewedInputSha256=hash(canonical(material));
   const responseShape=formalReviewSchema,protocol=reviewPageProtocol(paged.reviewPages);
   const envelope=(peer:unknown)=>canonical({material,reviewedInputSha256,peer,responseShape,...protocol,verdictProtocol:{
     PASS:'Return PASS only with an empty coverageGaps and ownerQuestions array and zero priority 0 or 1 findings. Keep transferable nonblocking observations in priority 2 findings, if applicable.',
     REWORK_REQUIRED:'Use for any blocking defect or missing acceptance coverage.',OWNER_DECISION_REQUIRED:'Use for a decision that only the Owner can make. Include at least one concrete owner question.'}});
   const candidate={kind:'local-git' as const,repository:'local/project-integration-review',pr:null,H,B,target:'main'};
   await mkdir(originalDirectory,{mode:0o700});
   await writeFile(captures[0]!,frozen,{mode:0o600});
   const gpt=await BoundedCodexSession.start({executable:f.n.config.codexExecutable,directory:join(originalDirectory,'correctness'),
     operation:originalDirectory,candidate,role:'reviewer',system:request.correctness.system,inputManifestSha256:hash(frozen),
     scopeSource:f.n.config.scopeSource,arrangementSource:'Historical review fixture',disabledMcpServers:f.n.config.disabledMcpServers,
     allowedInstructionSources:f.n.config.allowedInstructionSources,timeoutMs:f.n.config.timeoutMs,executionKind:'fixture',formalMaterialPaging:true});
   let kimi:ExtraCliSession|undefined;
   try{
     const peerSession=kimi=await ExtraCliSession.open('kimi',choice.executable,join(originalDirectory,'minimality'),request.minimality.system,true);
     await kimi.select({model:choice.model,effort:choice.effort});
     const left=(text:string)=>gpt.turn(text,candidate,responseShape);
     const right=async(text:string)=>JSON.parse((await peerSession.prompt(text,f.n.config.timeoutMs)).final);
     for(const send of [left,right]){
       await send(envelope(null));
     }
     let a,b;
     for(const [i,ref] of paged.reviewPages.diffs.entries()){
       if(!ref.bytes)continue;
       for(let offset:number|null=0;offset!==null;){
         const page=await readFormalMaterialPage(workspace,paged.reviewPages,'d'+i,offset);
         const text=canonical({material:{head:H},reviewedInputSha256,page,responseShape,...protocol});
         a=await left(text);b=await right(text);offset=page.nextOffset;
       }
     }
     assert.deepEqual(a?.coverageGaps,['material:'+sourceId+':0']);
     assert.deepEqual(b?.coverageGaps,['material:'+sourceId+':0']);
     const firstPage=await readFormalMaterialPage(workspace,paged.reviewPages,sourceId,0);
     assert.ok(firstPage.nextOffset);
     const text=canonical({material:{head:H},reviewedInputSha256,page:firstPage,responseShape,...protocol});
     a=await left(text);b=await right(text);
     if(legacyComplete){
       assert.deepEqual(a.coverageGaps,['material:'+sourceId+':'+firstPage.nextOffset]);
       assert.deepEqual(b.coverageGaps,a.coverageGaps);
       const page=await readFormalMaterialPage(workspace,paged.reviewPages,sourceId,firstPage.nextOffset);
       assert.equal(page.nextOffset,null);
       const remainder=canonical({material:{head:H},reviewedInputSha256,page,responseShape,...protocol});
       a=await left(remainder);b=await right(remainder);
     }
     assert.equal(a.verdict,'PASS');assert.equal(b.verdict,'PASS');
     await left(envelope(b));await right(envelope(a));
   }finally{await Promise.allSettled([gpt.close(),kimi?.close()]);}
   originals=await Promise.all(captures.map(path=>readFile(path)));
   const historic=await readCombinationReview(f.root,material,()=>false);
   assert.equal(historic.review?.state,'returned');
   if(historic.review?.state!=='returned')assert.fail(JSON.stringify(historic));
   if(legacyComplete){
     assert.equal(historic.review.approved,true);
     assert.equal(historic.canStartFresh,false);
     assert.equal(historic.directory,originalDirectory);
     return;
   }
   assert.equal(historic.review.approved,false);
   assert.equal(historic.review.recordedApproved,true);
   assert.equal(historic.review.reason,'project_integration_review_legacy_paging_coverage_unverified');
   assert.equal(historic.review.correctness.exchanged.verdict,'PASS');
   assert.equal(historic.review.minimality.exchanged.verdict,'PASS');
   assert.equal(historic.canStartFresh,true);
   const missing=captures[1]!;
   await rename(missing,missing+'.missing');
   try{
     const unknown=await readCombinationReview(f.root,material,()=>false);
     assert.equal(unknown.review?.state,'pending_or_unknown');
     assert.equal(unknown.canStartFresh,false);
   }finally{await rename(missing+'.missing',missing);}
   directory=historic.directory;
   assert.notEqual(directory,originalDirectory);
 }
 await runProjectIssueReview(directory,material,choice,f.n.config,async()=>{},()=>{},()=>{},()=>{},workspace);
 const report=await readProjectIssueReview(directory,material);
 assert.equal(report?.state,'returned');
 if(report?.state!=='returned')assert.fail(JSON.stringify(report));
 assert.equal(report.approved,true);
 if(legacy){
   const fresh=await readCombinationReview(f.root,material,()=>false);
   assert.equal(fresh.review?.state,'returned');
   assert.equal(fresh.canStartFresh,false);
   assert.ok(fresh.review&&'historical' in fresh.review&&fresh.review.historical?.recordedApproved);
   assert.deepEqual(await Promise.all(captures.map(path=>readFile(path))),originals);
 }
 for(const [lane,method] of [['correctness','turn/start'],['minimality','session/prompt']] as const){
   const raw=await readFile(join(directory,lane,'stdin.ndjson'));
   const turns=raw.toString().trim().split('\n').map(row=>JSON.parse(row))
     .filter(row=>row.method===method).map(row=>JSON.parse((row.params.input??row.params.prompt)[0].text));
   const collected=(id:string)=>turns.filter(turn=>turn.page?.id===id).map(turn=>turn.page.text).join('');
   assert.equal(hash(collected('d0')),paged.reviewPages.diffs[0]!.sha256);
   if(!legacy)assert.equal(turns.filter(turn=>turn.page?.id==='d0').length,17);
   assert.equal(hash(collected(sourceId)),paged.reviewPages.sources[fileIndex]!.sha256);
   assert.equal(hash(collected(otherId)),paged.reviewPages.sources[otherIndex]!.sha256);
   assert.ok(turns.at(-1).peer);
   t.diagnostic(lane+' combination wire: '+raw.length+' bytes over '+turns.length+' turns');
 }
});

async function publishFixtureRepair(t:test.TestContext,f:Awaited<ReturnType<typeof formalFixture>>,fix:any,collect=false,
 existing?:Awaited<ReturnType<typeof import('../events/source-fixture.js').sourceFixture>>,publishedObjects?:string){
 const {sourceFixture}=await import('../events/source-fixture.js');
 const {readEventSource}=await import('../../src/event-source.js');
 const {sourceTick}=await import('../../src/event-tick.js');
 const remote=existing??await sourceFixture(t,'fixture/reception');
 if(!existing){
   const source=(await readFile(remote.profile.ghExecutable,'utf8'))
     .replace('comments:s.comments.length','commits:(s.collectionCommits??[]).length,changed_files:(s.collectionFiles??[]).length,comments:s.comments.length');
   await writeFile(remote.profile.ghExecutable,source);remote.profile.ghSha256=hash(source);
   f.q.events().configure(Buffer.from(canonical(remote.profile)));
 }
 const published={H:fix.H1,B:f.live.candidate.B,target:f.live.candidate.target,body:fix.proposedPRBody};
 if(collect){
   const base=await git(fix.workspace,['merge-base',published.B,published.H]);
   const commits=(await git(fix.workspace,['rev-list',base+'..'+published.H])).split('\n').map(sha=>({sha,commit:{message:'Actual fixture commit'}}));
   const files=(await git(fix.workspace,['diff','--name-only',base,published.H])).split('\n').map(filename=>({filename,status:'modified',patch:'Fixture listing'}));
   const prefix='repos/fixture/reception';
   await remote.change({...published,collectionCommits:commits,collectionFiles:files,related:{
     [prefix+'/pulls/1/commits?per_page=100&page=1']:commits,[prefix+'/pulls/1/files?per_page=100&page=1']:files,
     [prefix+'/issues/72']:{id:172,updated_at:new Date().toISOString(),...f.live.issue,html_url:f.live.issue.url,comments:0,title:'Fixture'},
     [prefix+'/issues/72/comments?per_page=100&page=1']:[],
   }});
 }else{
   await remote.change(published);
   await git(f.entry.objects,['fetch','--no-tags',publishedObjects??fix.workspace,publishedObjects?'refs/heads/fixture-pr':fix.H1]);
   if(publishedObjects)assert.equal(await git(f.entry.objects,['rev-parse','FETCH_HEAD']),fix.H1);
   await f.packet({H:fix.H1,B:f.live.candidate.B,sourceAt:new Date().toISOString(),executionAt:new Date().toISOString()});
 }
 await sourceTick(f.store);f.live.candidate.H=fix.H1;
 f.live.observation=await readEventSource(remote.profile,1,join(remote.root,'dual-review-publication-'+fix.H1));
 return remote;
}

for(const mode of ['fix-clean','fix-late-close','fix-archived-failure','fix-dispatch-late'])test('dual controller '+mode+' checks closed peer evidence at Codex fix admission',async t=>{
 const {f,peer}=await dualPrograms(t,mode);
 let handoffs=0,gateOpened=false;
 const failurePath=(host:QueueFormalRoundHost)=>join(host.directory,'round-1-impact-initial','capture-failure.json');
 t.mock.method(QueueFormalRoundHost.prototype,'fixAvailable',async function(this:QueueFormalRoundHost){
  if(mode==='fix-archived-failure'){await this.dual.kimi!.close();delete this.dual.kimi;}
  return {available:true,reason:null};
 });
 t.mock.method(QueueFormalRoundHost.prototype,'factGate',async function(this:QueueFormalRoundHost){
  gateOpened=true;
  return {handoff:async(_session:string,_continuity:string,beforeHandoff:()=>void)=>{
   beforeHandoff();
   handoffs++;
   if(mode==='fix-dispatch-late')await writeFile(failurePath(this),canonical({reason:'external_cli_text_outside_prompt'}));
  }};
 });
 const snapshot:AIPreferenceSnapshot={revision:0,scope:{account:{id:7},repository:{id:1,nodeId:'R_1',fullName:'fixture/reception'}},roles:{
  verifier_impact:{tool:'kimi',executable:peer.binary,model:'fixture/model-next',effort:'future-depth',resolvedModel:null,settingsRevision:0,
   role:'verifier_impact',project:{account:7,repository:1,nodeId:'R_1'},catalogObservedAt:new Date().toISOString()}
 }};
 const controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,async()=>{},undefined,()=>snapshot);
 t.after(()=>controls.drain());
 const prepared=await controls.prepare(f.entry.id,mode),op=prepared.operation as string;
 await controls.begin(f.entry.id,op);
 const report=()=>controls.report(f.entry.id,op);
 await waitFor(async()=>!(await report()).controllerActive);
 const state=await report();
 if(mode==='fix-clean'){
  assert.equal(state.phase,'owner_decision',JSON.stringify(state.detail));
  const repair=state.fullStages.find((stage:{key:string})=>stage.key==='round-1/fix');
  const initial=state.fullStages.find((stage:{key:string})=>stage.key==='round-1/correctness-initial');
  assert.ok(repair?.proof?.native?.sessionId);
  assert.equal(repair.proof.native.sessionId,initial.proof.native.sessionId);
  assert.equal(repair.proof.native.threadId,initial.proof.native.threadId);
  assert.equal(handoffs,1);assert.equal((await f.calls()).length,5);
  return;
 }
 assert.equal(state.phase,'waiting',JSON.stringify(state.detail));
 assert.equal(state.detail.reason,'stage_capture_failed');
 assert.equal(state.result,null);
 assert.ok(state.fullStages.some((stage:{key:string;proof:unknown})=>stage.key==='round-1/impact-1'&&stage.proof));
 assert.equal(state.stages.some((stage:{key:string;dispatched:boolean})=>stage.key==='round-1/fix'&&stage.dispatched),false);
 assert.equal((await f.calls()).length,4);
 assert.equal(gateOpened,mode==='fix-dispatch-late');
 assert.equal(handoffs,mode==='fix-dispatch-late'?1:0);
});

for(const scenario of ['pass','initial-dropped','page-dropped','initial-refuted','page-reused-id','page-reused-id-refuted','page-same-description','page-same-description-refuted','missing-peer','combination-stale','fix-late-approved','fix-late-published','native-fix-late-approved','native-fix-late-command','native-fix-early-approved','native-fix-late-published','fix-new-after-published',...(process.env.TONGXU_TEST_DOCKER_CONFIG?['fix']:[])])test('normal dual formal review '+scenario+' keeps the independent reports and original sessions',async t=>{
 const alreadyApproved=scenario==='native-fix-early-approved',nativeLate=scenario.startsWith('native-fix-');
 const commandHandoff=scenario==='native-fix-late-command';
 const mode=alreadyApproved||commandHandoff?'fix-late-approved':nativeLate?scenario.slice('native-'.length):scenario;
 const combined=mode==='combination-stale';
 const sameDescription=mode.startsWith('page-same-description');
 const reusedId=mode.startsWith('page-reused-id')||sameDescription,refuted=mode.endsWith('-refuted');
 const newAfter=mode==='fix-new-after-published',publishedLate=mode==='fix-late-published'||newAfter;
 const dockerConfig=process.env.TONGXU_TEST_DOCKER_CONFIG;
 const protocol=publishedLate&&!dockerConfig?await dockerProtocolFixture(t):null;
 const alternateImage=process.env.TONGXU_TEST_COMPOSITION_ALTERNATE_IMAGE;
 const docker=mode==='fix'&&dockerConfig&&alternateImage?JSON.parse(await readFile(dockerConfig,'utf8')) as DockerConfig:undefined;
 let testImage:Awaited<ReturnType<typeof setupRetag>>|undefined;
 async function setupRetag(original:DockerConfig,alternate:string){
   const settings=await realpath(await mkdtemp(join(tmpdir(),'tongxu-formal-image-'))),tag='tongxu-formal-fixture:'+randomUUID();
   const command=async(...args:string[])=>(await promisify(execFile)(original.client,['--host',original.endpoint,'--config',settings,...args])).stdout.trim();
   const imageId=(image:string)=>command('image','inspect','--format','{{.Id}}',image);
   const initial=await imageId(original.image),next=await imageId(alternate);
   assert.notEqual(initial,next);
   await command('image','tag',initial,tag);
   t.after(async()=>{await command('image','rm',tag);await rm(settings,{recursive:true,force:true});});
   return {initial,next,executor:{...original,image:tag},move:async()=>{
     await command('image','tag',next,tag);assert.equal(await imageId(tag),next);
   }};
 }
 if(docker&&alternateImage)testImage=await setupRetag(docker,alternateImage);
 const paged=mode==='page-dropped'||reusedId?await pagedFormalProject(t,sameDescription):undefined;
 const {f,peer}=await dualPrograms(t,newAfter?'fix-late-published':combined?'pass':mode,protocol?.config??testImage?.executor,paged);
 if(nativeLate){
   const grant=await f.owner.adopt({kind:'delegate',adoption:f.owner.scope.sha,roles:['implementer'],targets:[],
     actions:['implement','test'],paths:[],projectFiles:true,resourceRefs:[],expiresAt:new Date(Date.now()+3600000).toISOString()});
   const catalog=JSON.parse(await readFile(f.catalog,'utf8')),entry=catalog.entries[0];
   entry.repair.allowedPaths=[];entry.authorization.implement=grant.sha;entry.authorization.test=grant.sha;
   await writeFile(f.catalog,canonical(catalog));
   const exe=f.n.config.codexExecutable;
   let code=(await readFile(exe,'utf8')).replace('context.candidate??=context.material.candidate;',
     'context=context.taskAndEvidence??context;context.candidate??=context.material.candidate;');
   if(commandHandoff){
     code=code.replace("approvalPolicy:'never'","approvalPolicy:'on-request'")
       .replace("rl.on('line',","let heldReport,answered=false;rl.on('line',")
       .replace('const finish=(report)=>{',[
         'const finish=(report)=>{',
         "if(!answered&&report.decision==='no_change'){heldReport=report;",
         "const item={id:'fix-check',type:'commandExecution',command:'git status --short',cwd:thread.cwd};",
         "emit({method:'item/started',params:{threadId:thread.id,turnId:current,item}});",
         "emit({id:'fix-once',method:'item/commandExecution/requestApproval',params:{threadId:thread.id,turnId:current,itemId:item.id,command:item.command,cwd:item.cwd}});return;}"
       ].join('\n'))
       .replace('const m=JSON.parse(line);',[
         "const m=JSON.parse(line);if(!m.method&&m.id==='fix-once'){",
         "if(m.result.decision!=='decline'||answered)throw Error('unexpected_decision');answered=true;",
         "emit({method:'item/completed',params:{threadId:thread.id,turnId:current,completedAtMs:Date.now(),",
         "item:{id:'fix-check',type:'commandExecution',command:'git status --short',cwd:thread.cwd,status:'declined',exitCode:null}}});finish(heldReport);return;}"
       ].join('\n'));
   }
   if(publishedLate)code=code.replace('if(m.params.outputSchema.properties.verdict){',
     "if(context.stage==='authorized-repair'){fs.writeFileSync('sample.js','export const value=4;');finish({candidateH:context.candidate.H,decision:'repaired',report:'Fixture native repair'});return;}if(m.params.outputSchema.properties.verdict){");
   await writeFile(exe,code);
   const register=FormalReviews.prototype.register;
   t.mock.method(FormalReviews.prototype,'register',function(this:FormalReviews,...args:Parameters<typeof register>){
     if(!args[2].previousOperation)args[2]={...args[2],nativePrimaryWorkspace:{},project:{...args[2].project,nativeWorkingTree:true}};
     return register.apply(this,args);
   });
 }
 const lost=mode==='initial-dropped'||mode==='page-dropped'||mode==='initial-refuted'||reusedId;
 if(lost){
   const exercise=refuted||reusedId?'refuted':'needs_evidence';
   const original='Fixture value must be four',pageClaim='Verify the unrelated later material selector';
   const needsEvidence=sameDescription?"f.evidence.includes('sample-1.txt')":`f.description===${JSON.stringify(original)}`;
   const decision=reusedId&&!refuted?`${needsEvidence}?'needs_evidence':'refuted'`:JSON.stringify(exercise);
   const codex=await readFile(f.n.config.codexExecutable,'utf8');
   assert.match(codex,/problem=!refutation/);
   const pageProblem="context.phase==='fixed-review-material'&&context.page.offset===0",initial="context.phase==='independent-initial'";
   const problemPhase=reusedId?`(${initial}||${pageProblem})`:paged?pageProblem:initial;
   await writeFile(f.n.config.codexExecutable,codex.replace(/problem=!refutation[^;]+;/,'problem='+problemPhase+';')
     .replace("description:'"+original+"'",reusedId&&!sameDescription?`description:${initial}?${JSON.stringify(original)}:${JSON.stringify(pageClaim)}`:'$&')
     .replace("evidence:['sample.js']",sameDescription?`evidence:[${initial}?'sample-1.txt':'sample-0.txt']`:'$&')
     .replace('{id:f.id,decision,report:',`{id:f.id,decision:${decision},report:`));
   const impact=await readFile(peer.binary,'utf8');
   await writeFile(peer.binary,impact.replace("decision:'confirmed'","decision:"+decision)
     .replace("verdict:'PASS',report:'Independent fixture full review',findings:[]",`verdict:envelope.phase==='independent-initial'?'REWORK_REQUIRED':'PASS',report:'Independent fixture full review',findings:[{id:'peer-finding',priority:envelope.phase==='independent-initial'?1:2,description:'Retain the original caller concern',evidence:['test.mjs']}]`));
 }
 const approvedEnvironment=testImage?{executor:testImage.executor,imageId:testImage.initial,
   testPlanSha256:hash(await readFile(f.entry.repair.testPlan)),dependencySha256:null}:undefined;
 const ordinary={...f.live.candidate};
 let tested:Awaited<ReturnType<typeof testedCombinationPacket>>|undefined;
 if(combined){
   const B=await git(f.entry.objects,['rev-parse',ordinary.H+'^']),T=await git(f.entry.objects,['rev-parse',ordinary.H+'^{tree}']);
   assert.notEqual(B,ordinary.B);
   const H=await git(f.entry.objects,['-c','user.name=fixture','-c','user.email=fixture@localhost','commit-tree',T,'-p',B,'-p',ordinary.H,'-m','Explicitly tested work and target fixture']);
   f.live.candidate={...ordinary,B,H};
   const imported=await f.packet(f.live.candidate);
   tested=await testedCombinationPacket(f,imported.item,f.live.candidate);
 }
 const path=join(f.root,'dual-review-workbench.json'),account={id:7,login:'fixture'},repo={
   id:1,nodeId:'R_1',full_name:'fixture/reception',description:'Dual review fixture',private:true,archived:false,
   defaultBranchRef:{name:'fixture',target:{oid:f.live.candidate.B}},updated_at:new Date().toISOString()
 };
 const a={source:'work-A',requestId:randomUUID(),task:'ordinary-A',operation:randomUUID()};
 const b={source:'work-B',requestId:randomUUID(),task:'ordinary-B',operation:randomUUID()};
 const c={source:'work-C',requestId:randomUUID(),task:'ordinary-C',operation:randomUUID()};
 const workId=randomUUID(),conversationId=randomUUID(),groupId=randomUUID();
 const late=mode==='fix-late-approved'||publishedLate;
 const text='Generate large reports in the background before the download step.';
 let approved=alreadyApproved,handoffs:EndedRepairSupplement[]=[];
 let projectControls={};
 let checkedWorkLink=0;
 let sharedDecision:SharedSupplementDecision|undefined;
 let unavailableStore:string|undefined;
 const unreadable=new Set<string>(),ordinarySupplements:Array<{target:SupplementTarget;id:string;text:string}>=[];
 const workbenchSources=f.sources.map(s=>({...s,title:'Explicit fixture PR',formalPR:{repository:f.live.candidate.repository,pr:f.live.candidate.pr}}));
 let catalogPath=f.catalog;
 if(mode==='fix'){
   // The second PR has the same Issue, so only A's retained PR association
   // establishes that this other queue is unrelated to its exact supplement.
   const other=await formalFixture(t,'pass');
   const candidate={...other.live.candidate,pr:2},item=(await other.packet(candidate)).item;
   unavailableStore=other.store;
   const entry={...other.entry,id:'other-formal-pr',source:'other-formal-source',issue:f.entry.issue};
   workbenchSources.push({id:entry.source,store:other.store,item,title:'Other known PR',formalPR:{repository:candidate.repository,pr:candidate.pr}});
   catalogPath=join(f.root,'dual-outage-catalog.json');
   const catalog=JSON.parse(await readFile(f.catalog,'utf8'));
   await writeFile(catalogPath,canonical({...catalog,entries:[...catalog.entries,entry]}));
   const open=QueueStore.open,observe=QueueStore.observeWorkbenchRepository;
   t.mock.method(QueueStore,'open',async function(this:typeof QueueStore,store:string){
     if(unreadable.has(store))throw new Error('fixture_queue_unavailable');
     return open.call(this,store);
   });
   t.mock.method(QueueStore,'observeWorkbenchRepository',async function(this:typeof QueueStore,store:string,items:readonly string[]){
     if(unreadable.has(store))throw new Error('fixture_queue_unavailable');
     return observe.call(this,store,items);
   });
   t.mock.method(IssueImplementationControls.prototype,'formalSupplementSource',(target:SupplementTarget)=>({
     issue:target.source===c.source?f.entry.issue.number+1:f.entry.issue.number,
     links:target.source===a.source?[ordinary]:target.source===b.source?[{...ordinary,pr:3}]:[]
   }));
 }
 if(mode==='fix'||late||combined){
   const {repository:_,issue:_issue,kind:_kind,schemaVersion:_schema,...owner}=f.q.authority().configuration().profile;
   const configPath=join(f.root,'work-config.json');
   const verification=protocol?.config??testImage?.executor??(dockerConfig?JSON.parse(await readFile(dockerConfig,'utf8')):unusedDockerFixture);
   await writeFile(configPath,canonical({root:join(f.root,'works'),executor:f.entry.config,verification,owner}));
   projectControls={
     projectWork:{path:configPath,sha256:hash(await readFile(configPath))},
     projectSecretary:{root:join(f.root,'project-chat'),codexExecutable:f.n.config.codexExecutable,disabledMcpServers:[],allowedInstructionSources:[],timeoutMs:30000,billing:'existing_subscription_only',executionKind:'fixture'}
   };
   // The ordinary project implementation has its own Git/Docker integration
   // test. A repair may advance the PR while this delivery stays fixed.
   const received={...f.live.candidate};
   const testPlan=f.entry.repair.testPlan,ordinaryTest={testPlan,testPlanSha256:hash(await readFile(testPlan)),dependencyHash:null};
   assert.equal(ordinaryTest.testPlanSha256,JSON.parse(await readFile(f.catalog,'utf8')).entries[0].repair.testPlanSha256);
   const formalCriteria={requestId:a.requestId,testPlanSha256:ordinaryTest.testPlanSha256,
     requirements:{goal:'Fixture adopted task',acceptance:['Registered test'],requirementSha256:f.entry.issue.bodySha256}};
   t.mock.method(ProjectWork.prototype,'detail',async(scope:Parameters<ProjectWork['detail']>[0],id:string)=>{
     assert.equal(id,workId);
     assert.equal(scope.account.id,account.id);assert.equal(scope.repository.nodeId,repo.nodeId);
     const {B,target,repository}=received;
     return {draft:{id,version:1,source:a.source,requestId:a.requestId,issue:f.entry.issue,delivery:{H:ordinary.H,status:'received'},preparation:{H:ordinary.B}},
       resultStatus:{current:true},formalCriteria,
       ...(tested?{integrationSource:{H:ordinary.H,H0:ordinary.B,B,target,repository},integrationValidation:tested}:{})};
   });
   if(!combined){
     // Supply the ordinary receipt's registration at the same boundary as
     // its other read fixtures. ProjectWork and the formal source resolver
     // still have to select the correct request and registered PR packet.
     t.mock.method(IssueImplementationControls.prototype,'formalCandidateLinks',async(source:string,requests:readonly string[],H:string)=>{
       assert.equal(source,a.source);
       assert.deepEqual(requests,[a.requestId]);
       assert.equal(H,received.H);
       const original=f.q.formalReviews().currentSource(f.item);
       assert.equal(original.current,true);
       assert.equal(original.evidenceComplete,true);
       assert.deepEqual(received,{repository:original.candidate.repository,pr:original.candidate.pr,H:original.candidate.H,
         B:original.candidate.B,target:original.candidate.targetRef});
       checkedWorkLink++;
       return [{...received,task:a.task,candidateItem:f.item,candidatePacket:original.packet,
         current:true,scope:original.context.scope,permissionGranted:false}];
     });
   }
   t.mock.method(ProjectWork.prototype,'checkFormalCombination',async function(this:ProjectWork,scope:Parameters<ProjectWork['checkFormalCombination']>[0],binding:FormalCombinationBinding,readTest=false){
     assert.equal(binding.workId,workId);assert.equal(binding.H,received.H);
     assert.equal(binding.source.H,ordinary.H);
     const check=()=>{if(combined)this['assertIntegrationTarget']!(scope,binding.source);};check();return Object.assign(check,readTest?{test:ordinaryTest}:{});
   });
   t.mock.method(IssueImplementationControls.prototype,'supplementTargets',async()=>[{...a,title:'A'},{...b,title:'B'},...(mode==='fix'?[{...c,title:'C'}]:[])]);
   t.mock.method(IssueImplementationControls.prototype,'registeredSupplementTarget',async(target:SupplementTarget)=>
     [a,b,...(mode==='fix'?[c]:[])].some(original=>canonical(original)===canonical(target)));
   if(late){
     const ordinaryH=f.live.candidate.H;
     t.mock.method(IssueImplementationControls.prototype,'readSupplement',async(_target:unknown,_compiled:unknown,_text:unknown,_id:unknown,proof?:EndedRepairSupplement)=>{
       if(publishedLate&&proof?.published)assert.equal(await git(proof.published.workspace,['rev-parse','HEAD']),proof.H);
       return {ready:approved&&(!publishedLate||!!proof?.published),H1:proof?.H??ordinaryH,resumable:false,adopted:false,coveringCandidate:null};
     });
     t.mock.method(IssueImplementationControls.prototype,'workSupplement',async(target:any,id:string,requestText:string,check:()=>void,source?:EndedRepairSupplement)=>{
       check();assert.deepEqual(target,a);assert.equal(id,'supplement-'+groupId);assert.equal(requestText,text);assert.equal(source?.H,publishedLate?f.live.candidate.H:ordinaryH);
       if(publishedLate){assert.equal(source?.published?.previousH,ordinaryH);assert.equal(await git(source!.published!.workspace,['rev-parse','HEAD']),source?.H);}
       handoffs.push(source!);return id;
     });
   }else if(!combined){
     const binary=await readFile(f.n.config.codexExecutable,'utf8');
     const edit="export const value=4;\\n'";
     assert.ok(binary.includes(edit));
     await writeFile(f.n.config.codexExecutable,binary.replace(edit,edit+
       "+(context.projectSupplements?.items.some(item=>item.revision)?'\\nexport const generatedInBackground=true;':'')"));
     // The ordinary continuation's existing test suite verifies its Git and
     // Docker effects. This scenario checks which consumer the HTTP route admits.
     t.mock.method(IssueImplementationControls.prototype,'readSupplement',async(target:SupplementTarget,compiled:string|null)=>({
       H1:ordinary.H,ready:!compiled&&target.source!==b.source,resumable:false,
       successful:ordinarySupplements.some(row=>row.id===compiled)
     }));
     t.mock.method(IssueImplementationControls.prototype,'workSupplement',async(target:SupplementTarget,id:string,goal:string,check:()=>void)=>{
       check();ordinarySupplements.push({target,id,text:goal});return id;
     });
   }
   const amendment:ReviewedSupplement={
     inputSha256:hash('fixture approved exact revised requirement'),reviewRun:hash('fixture approved independent review pair'),
     requirement:'Generate the report in the background before download.',
     acceptance:['The download path exposes the background generation flag'],
     validation:{description:'New requirement must be implemented',script:"import assert from 'node:assert/strict';import{generatedInBackground}from './sample.js';assert.equal(generatedInBackground,true);"},
     replies:[]
   };
   if(mode==='fix'){
     const issue={...f.live.issue,bodySha256:f.entry.issue.bodySha256},workflowPrompt=(await readCodingWorkflowSource()).prompt('engineering_owner');
     const memberEnvironment=approvedEnvironment??{executor:verification,testPlanSha256:ordinaryTest.testPlanSha256,
       imageId:verification.image,dependencySha256:null};
     t.mock.method(IssueImplementationControls.prototype,'supplementMemberVerification',async(target:SupplementTarget)=>{
       assert.deepEqual(target,target.source===a.source?a:b);
       return memberEnvironment;
     });
     t.mock.method(IssueImplementationControls.prototype,'supplementPlanningInput',async(target:SupplementTarget,id:string,goal:string)=>{
       assert.deepEqual(target,b);assert.equal(id,groupId);assert.equal(goal,text);
       return {input:{repository:received.repository,target,H1:received.H,requestId:'supplement-'+id,text:goal},
         source:{path:f.entry.objects,H:received.H,repository:received.repository},issue,workflowPrompt,verification:memberEnvironment};
     });
     t.mock.method(IssueImplementationControls.prototype,'supplementMemberMaterial',async(target:SupplementTarget)=>{
       assert.deepEqual(target,target.source===a.source?a:b);
       return {issue,head:received.H};
     });
     // The actual HTTP group route records its chosen member. These fixtures
     // stand in for the ordinary planning and independent review originals.
     t.mock.method(ProjectWork.prototype,'reviewSupplement',async(_scope:unknown,source:SupplementPlanningSource,check:()=>void)=>{
       check();
       const {context,input}=source;
       assert.equal(context?.kind,'shared');
       assert.equal(context.group.id,groupId);
       assert.equal(context.group.text,text);
       assert.deepEqual(context.group.members.map(member=>canonical(member.target)).sort(),[canonical(a),canonical(b)].sort());
       assert.deepEqual(context.group.members.find(member=>member.id===context.group.anchor)?.target,b);
       assert.deepEqual(input.target,b);
       assert.equal(input.H1,received.H);
       assert.equal(input.requestId,'supplement-'+groupId);
       assert.equal(sharedDecision,undefined);
       sharedDecision={...amendment,inputSha256:hash(canonical(context.group)),group:context.group};
       return {state:'returned',requestId:input.requestId};
     });
     t.mock.method(ProjectWork.prototype,'sharedSupplementPlanning',async(group:SupplementGroup)=>{
       if(!sharedDecision)return null;
       assert.deepEqual(group,sharedDecision.group);
       return {status:{state:'returned'},decision:sharedDecision,verification:approvedEnvironment};
     });
   }
   t.mock.method(ProjectWork.prototype,'supplementReview',async(input:SupplementReviewInput,kind:string,context?:SupplementPlanningContext)=>{
     if(late&&!approved||input.target.source!==a.source||input.H1!==f.live.candidate.H||input.text!==text)return null;
     assert.deepEqual(input.target,a);
     assert.equal(kind,'fixture');
     if(mode!=='fix')return amendment;
     assert.equal(context?.kind,'member');
     assert.deepEqual(context.decision,sharedDecision);
     const member=context.decision.group.members.find(member=>input.requestId==='supplement-'+member.id);
     assert.deepEqual(member?.target,a);
     return {...amendment,shared:context.decision,...(approvedEnvironment?{validationEnvironment:approvedEnvironment}:{})};
   });
 }
 await writeFile(path,canonical({
   schemaVersion:1,kind:'tongxu-controlled-workbench',title:'Dual-review protocol fixture',goal:'Verify independent sessions and complete exchange',githubProjects:true,
   sources:workbenchSources,formalReview:{path:catalogPath,sha256:hash(await readFile(catalogPath))},
   aiSettings:{root:join(f.root,'dual-settings'),configured:[{tool:'kimi',path:peer.binary}],disabledMcpServers:[]},...projectControls
 }));
 const dependencies:NonNullable<Parameters<typeof startWorkbench>[2]>={
  formalSourceReader:async()=>f.live,
  githubReader:async()=>({query:async op=>({
   status:200,headers:{},provenance:'gh-http-body',
   body:JSON.stringify({data:op==='projects'?{account:{...account,projects:{nodes:[repo],pageInfo:{hasNextPage:false,endCursor:null}}}}:{account,repository:repo}})
  })}),
  aiProbe:async(tool,path,directory)=>({
   id:hash(path),tool,path,version:'explicit protocol fixture',available:path===peer.binary,reason:null,authentication:'subscription',
   models:[{id:'fixture/model-next',name:'Explicit fixture',description:'ACP tested',resolvedId:null,efforts:['future-depth'],defaultEffort:'future-depth',isDefault:true}],
   observedAt:new Date().toISOString(),capabilities:{readonlyMessages:true,scopedTools:false,ownedControl:false,impactReports:tool==='kimi'},evidence:directory
  })
 };
 const app=await startWorkbench(path,undefined,dependencies);
 let closed=false;
 const close=async()=>{if(!closed){closed=true;await app.close();}};
 t.after(close);
 const requestFrom=(address:string)=>{
   const url=new URL(address),headers={Authorization:'Bearer '+url.hash.slice(1),'X-Tongxu-Account':'7','X-Tongxu-Project':'1'};
   return async(route:string,body?:object)=>{
     const r=await fetch(url.origin+route,{headers:{...headers,...(body?{Origin:url.origin,'Content-Type':'application/json'}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
     return {status:r.status,data:await r.json() as any};
   };
 };
 const http=requestFrom(app.url);
 await http('/api/github/projects');
 const route='/api/formal-review/'+f.entry.id;
 if(mode==='missing-peer'){
  const refused=await http(route+'/prepare',{requestId:'dual-review-test'});
  assert.equal(refused.status,503);
  assert.equal(refused.data.error,'formal_second_company_not_configured');
  assert.deepEqual((await http('/api/formal-review')).data.entries[0].requests,[]);
  assert.equal((await f.calls()).length,0);
 }
 assert.equal((await http('/api/ai-settings/scan',{})).status,200);
 const selection=await http('/api/ai-settings/role',{revision:0,role:'verifier_impact',choice:{providerId:hash(peer.binary),model:'fixture/model-next',effort:'future-depth'}});
 assert.equal(selection.status,200,JSON.stringify(selection.data));
 const prepared=await http(route+'/prepare',{requestId:'dual-review-test',...(mode==='fix'||late||combined?{projectWorkId:workId,expectedCandidate:f.live.candidate}:{})});
 assert.equal(prepared.status,200,JSON.stringify(prepared.data));
 const operation=prepared.data.operation as string;
 if(mode==='fix'||late||combined){
   assert.equal(checkedWorkLink,combined?0:1);
   const frozen=f.q.formalReviews().state(operation).request;
   assert.deepEqual(frozen.projectWork,{id:workId,account:account.id,repository:repo.id,nodeId:repo.nodeId,target:a});
   assert.equal(frozen.projectWorkTest.testPlanSha256,frozen.projectCombination.criteria.testPlanSha256);
   if(tested)assert.deepEqual(frozen.material.sourceEvidence.projectIntegration,{H:tested.H,tree:tested.T,evidenceSha256:hash(canonical(tested))});
 }
 if(combined){
   assert.equal(repo.defaultBranchRef.name,f.live.candidate.target);
   repo.defaultBranchRef.name='release';
   assert.equal((await http(route+'/start',{operation})).status,202);
   const read=async()=>(await http('/api/formal-review-report/'+f.entry.id+'/'+operation)).data;
   await waitFor(async()=>!(await read()).controllerActive);
   const report=await read();
   assert.equal(report.phase,'waiting');assert.equal(report.detail.reason,'project_work_integration_preview_changed');
   assert.equal(report.candidate.target,f.live.candidate.target);assert.equal(report.candidate.B,repo.defaultBranchRef.target.oid);
   assert.equal(report.stages.some((stage:{dispatched:boolean})=>stage.dispatched),false);
   const closed=await http(route+'/close-unstarted',{operation});
   assert.equal(closed.status,200,JSON.stringify(closed.data));
   assert.equal(closed.data.phase,'closed_unstarted');assert.equal(closed.data.holdsTarget,false);
   assert.equal((await read()).result.knownUnsent,true);
   assert.equal((await f.calls()).length,0);assert.equal((await peer.calls()).length,0);
   return;
 }
 let release=()=>{};
 let reached=Promise.resolve();
 if(mode==='fix'){
   let entered=()=>{};
   reached=new Promise<void>(resolve=>{entered=resolve;});
   const hold=new Promise<void>(resolve=>{release=resolve;});t.after(release);
   const original=BoundedCodexSession.prototype.snapshotCompletedTurn;
   t.mock.method(BoundedCodexSession.prototype,'snapshotCompletedTurn',async function(this:BoundedCodexSession){
     const capture=await original.call(this),input=JSON.parse(capture.input.input);
     if(input.stage==='authorized-repair'&&!input.checkpoint){entered();await hold;}
     return capture;
   });
 }else if(late){
   let entered=()=>{};
   reached=new Promise<void>(resolve=>{entered=resolve;});
   const hold=new Promise<void>(resolve=>{release=resolve;});t.after(release);
   const original=QueueFormalRoundHost.prototype.fixAvailable;
   t.mock.method(QueueFormalRoundHost.prototype,'fixAvailable',async function(this:QueueFormalRoundHost){
     const available=await original.call(this);if(available.available){entered();await hold;}return available;
   });
 }
 if(mode==='initial-refuted'){
   const finish=QueueFormalRoundHost.prototype.finish;
   const attempt=t.mock.method(QueueFormalRoundHost.prototype,'finish',async function(this:QueueFormalRoundHost,result:Record<string,any>){
     assert.equal(result.status,'pass');
     const bypass={...result,reviewKey:'round-1/correctness-exchange',peerReviewKey:'round-1/impact-exchange'};
     await assert.rejects(finish.call(this,bypass),/formal_dual_blocking_findings_unresolved/);
     return finish.call(this,result);
   });
   t.after(()=>assert.equal(attempt.mock.callCount(),1));
 }
 assert.equal((await http(route+'/start',{operation})).status,202);
 const report=async()=>(await http('/api/formal-review-report/'+f.entry.id+'/'+operation)).data;
 const projectChat='/api/project-secretary',inbox=async()=>(await http(projectChat+'/conversations/'+conversationId)).data.supplements;
 if(late){
   try{
     await Promise.race([reached,waitFor(async()=>!(await report()).controllerActive).then(()=>assert.fail('repair checkpoint was not reached'))]);
     if(!newAfter)assert.equal((await http(projectChat+'/supplement',{requestId:groupId,conversationId,target:a,text})).status,202);
   }finally{release();}
   if(commandHandoff){
     await waitFor(async()=>!!(await report()).nativeCommand);
     const command=(await report()).nativeCommand;
     assert.equal(command.command,'git status --short');
     assert.equal((await http(route+'/command-decision',{operation,sha256:command.sha256,decision:'decline'})).status,200);
   }
   await waitFor(async()=>!(await report()).controllerActive);
   const original=f.q.formalReviews().state(operation);
   assert.equal(original.terminal?.result.status,publishedLate?'awaiting_publication':'needs_evidence',JSON.stringify(original.detail));
   const inboxPath=join(original.request.directory,'repair-inbox-1.json'),bytes=await readFile(inboxPath),originalInput=JSON.parse(bytes.toString());
   if(newAfter)assert.deepEqual(originalInput.items,[]);
   else{
     assert.equal(originalInput.items[0].requestId,groupId);
     assert.equal(!!originalInput.items[0].revision,alreadyApproved);
     assert.equal((await inbox())[0].original.adopted,alreadyApproved);
   }
   if(publishedLate){
     const fix=original.terminal!.result.fix,old=f.live.candidate.H,take=()=>http(projectChat+'/continue-supplements',{target:a});
     assert.notEqual(fix.H1,old);
     if(!newAfter)assert.equal((await inbox())[0].original.reason,'formal_repair_supplement_publication_required');
     assert.equal((await take()).status,202);assert.equal(handoffs.length,0);
     await publishFixtureRepair(t,f,fix);
     assert.equal((await take()).status,202);assert.equal(handoffs.length,0);
     assert.equal((await http(route+'/check',{})).status,200);
     const successor=async()=>(await http('/api/formal-review')).data.entries[0].requests.find((row:any)=>row.previousOperation===operation);
     await waitFor(async()=>{const next=await successor();return next?.phase==='pass'&&!next.controllerActive;});
     if(newAfter){
       // Supply only the next formal history at the store boundary. Ordinary
       // routing, saved receipts and Git ancestry still run through the host.
       const reviewed=f.q.formalReviews().state((await successor()).operation);
       const H2=await git(f.entry.objects,['-c','user.name=fixture','-c','user.email=fixture@local','commit-tree',fix.H1+'^{tree}','-p',fix.H1,'-m','second published repair fixture']);
       const secondFix={...reviewed,terminal:{result:{status:'awaiting_publication',fix:{H1:H2}}}};
       const finalReview={...reviewed,operation:randomUUID(),request:{...reviewed.request,previousOperation:reviewed.operation,candidate:{...reviewed.request.candidate,H:H2}}};
       const forWorkTarget=FormalReviews.prototype.forWorkTarget;
       const history=t.mock.method(FormalReviews.prototype,'forWorkTarget',function(this:FormalReviews,id:string,target:typeof a){
         const rows=forWorkTarget.call(this,id,target);
         if(id!==f.entry.id||canonical(target)!==canonical(a))return rows;
         assert.ok(rows.some(row=>row.operation===reviewed.operation));
         return [...rows.filter(row=>row.operation!==reviewed.operation),secondFix,finalReview];
       });
       const ordinary=t.mock.method(IssueImplementationControls.prototype as any,'supplementSource',async()=>({
         ready:true,latest:{result:{status:'completed',H1:old},plan:{workspace:f.entry.objects}}
       }));
       const requestId=randomUUID(),conversationId=randomUUID();
       const load=async()=>(await http(projectChat+'/conversations/'+conversationId)).data.supplements[0];
       f.live.candidate.H=H2;
       try{
         const calls=await f.calls();
         assert.equal((await http(projectChat+'/supplement',{requestId,conversationId,target:a,text})).status,202);
         const pending=await load();
         assert.equal(pending.original.reason,'formal_repair_supplement_lineage_pending',JSON.stringify(pending));
         assert.equal(pending.original.H1,null);
         assert.equal(pending.original.continuationBase,undefined);
         assert.equal(pending.original.canRequestReview,undefined);
         assert.equal(pending.original.ready,false);
         assert.equal(pending.compiledRequest,null);
         const review=await http(projectChat+'/review-supplement',{requestId});
         assert.equal(review.status,503);
         assert.equal(review.data.error,pending.original.reason);
         assert.equal((await take()).status,202);
         assert.deepEqual(await load(),pending);
         assert.deepEqual(await f.calls(),calls);
         assert.equal(handoffs.length,0);
         assert.deepEqual(f.q.formalReviews().state(operation).terminal,original.terminal);
         assert.deepEqual(await readFile(inboxPath),bytes);
         assert.equal((await http(projectChat+'/cancel-supplement',{requestId})).status,200);
       }finally{f.live.candidate.H=fix.H1;history.mock.restore();ordinary.mock.restore();}
     }
     if(newAfter)assert.equal((await http(projectChat+'/supplement',{requestId:groupId,conversationId,target:a,text})).status,202);
     const priorApproval=(await inbox())[0];assert.equal(priorApproval.original.ready,false);assert.equal(priorApproval.original.continuationBase,fix.H1);
     approved=true;
     const releaseDir=join(fix.workspace,'..','operation','ownership-history');
     const released=join(releaseDir,(await readdir(releaseDir)).find(name=>name.endsWith('-released.json'))!);
     for(const originalPath of [released,join(fix.workspace,'..','operation','tests','formal-final','tool-0','stderr'),join(original.request.directory,'round-1-correctness-initial','completed.json')]){
       await rename(originalPath,originalPath+'.missing');
       try{const view=(await inbox())[0].original;assert.equal(view.ready,false);assert.equal(view.coveringCandidate,null);assert.equal((await take()).status,202);assert.equal(handoffs.length,0);}
       finally{await rename(originalPath+'.missing',originalPath);}
     }
     f.live.candidate.H=old;
     assert.equal((await inbox())[0].original.reason,'formal_repair_supplement_current_base_required');
     assert.equal((await take()).status,202);assert.equal(handoffs.length,0);f.live.candidate.H=fix.H1;
     const ready=(await inbox())[0].original;assert.equal(ready.ready,true,JSON.stringify(ready));assert.equal(ready.adopted,false);
     assert.equal(ready.delivered,!newAfter);
     assert.equal((await take()).status,202);assert.equal((await take()).status,202);assert.equal(handoffs.length,1);
     assert.equal(handoffs[0]!.published!.reviewOperation,(await successor()).operation);assert.equal(handoffs[0]!.sessionId,fix.sessionId);
     t.diagnostic(JSON.stringify({request:groupId,original:old,repair:fix.H1,repairSession:fix.sessionId,
       successor:(await successor()).operation,docker:protocol?'protocol_fixture':'actual_daemon',ordinaryDispatch:'fixture_boundary'}));
     assert.deepEqual(await readFile(inboxPath),bytes);assert.deepEqual(f.q.formalReviews().state(operation).terminal,original.terminal);return;
   }
   approved=true;
   const take=()=>http(projectChat+'/continue-supplements',{target:a});
   const H=f.live.candidate.H;f.live.candidate.H='0'.repeat(40);
   assert.equal((await inbox())[0].original.reason,'formal_repair_supplement_current_base_required');
   assert.equal((await take()).status,202);assert.equal(handoffs.length,0);f.live.candidate.H=H;
   if(nativeLate){
     const settings=join(original.request.directory,'round-1-correctness-initial','native-project.json');
     const previous=await readFile(settings);
     try{
       await writeFile(settings,JSON.stringify({...JSON.parse(previous.toString()),workspace:f.entry.objects}));
       assert.equal((await inbox())[0].original.reason,'formal_repair_supplement_writer_unresolved');
       assert.equal((await take()).status,202);assert.equal(handoffs.length,0);
     }finally{await writeFile(settings,previous);}
   }
   const processPath=join(original.request.directory,'round-1-correctness-initial','process.json');
   await rename(processPath,processPath+'.missing');
   try{assert.equal((await inbox())[0].original.reason,'formal_repair_supplement_writer_unresolved');assert.equal((await take()).status,202);assert.equal(handoffs.length,0);}
   finally{await rename(processPath+'.missing',processPath);}
   const ready=(await inbox())[0];assert.equal(ready.original.delivered,true);assert.equal(ready.original.ready,true,JSON.stringify(ready));
   assert.equal(ready.original.adopted,alreadyApproved);assert.equal(ready.original.coveringCandidate,null);
   if(alreadyApproved){
     assert.equal(ready.original.endedRepair.adoptedRequirementSha256,hash(canonical(originalInput.items[0].revision)));
     assert.equal(ready.original.successful,false);
   }
   assert.equal(handoffs.length,0);
   assert.equal((await take()).status,202);assert.equal((await take()).status,202);
   assert.equal(handoffs.length,1);assert.equal(handoffs[0]!.sessionId,ready.original.recipient.sessionId);
   assert.deepEqual(await readFile(inboxPath),bytes);assert.deepEqual(f.q.formalReviews().state(operation).terminal,original.terminal);
   assert.equal((await f.calls()).filter((call:any)=>call.context?.checkpoint==='after-original-repair').length,0);return;
 }
 if(mode==='fix'){
   try{
     await Promise.race([reached,waitFor(async()=>!(await report()).controllerActive).then(()=>assert.fail('repair checkpoint was not reached'))]);
     const before=await f.calls(),peerBefore=await peer.calls();
     assert.ok(unavailableStore);
     unreadable.add(unavailableStore);
     // The original host still owns A's active repair. The fresh workbench
     // enters the secretary route before loading any formal controls.
     const cold=await startWorkbench(path,undefined,dependencies);t.after(()=>cold.close());
     const coldHttp=requestFrom(cold.url);
     assert.equal((await coldHttp('/api/github/projects')).status,200);
     const coldInbox=async()=>(await coldHttp(projectChat+'/conversations/'+conversationId)).data.supplements;
     const accepted=await coldHttp(projectChat+'/supplement',{requestId:groupId,conversationId,targets:[a,b],text});
     assert.equal(accepted.status,202,JSON.stringify(accepted.data));
     const saved=await coldInbox();
     assert.equal(saved.length,2);
     const held=saved.find((item:any)=>item.target.source===a.source);
     assert.equal(held.originalRequestId,groupId);
     assert.equal(held.original.reason,'formal_repair_supplement_next_checkpoint');
     assert.equal(held.original.delivered,false);
     assert.equal(held.compiledRequest,null);
     assert.equal((await coldHttp(projectChat+'/continue-supplements',{target:a})).status,202);
     assert.equal(ordinarySupplements.length,0);
     assert.deepEqual(await f.calls(),before);

     unreadable.add(f.store);
     try{
       const pending=(await coldInbox()).find((item:any)=>item.id===held.id);
       assert.equal(pending.original.reason,'formal_repair_supplement_source_unavailable');
       assert.equal(pending.compiledRequest,null);
       const refused=await coldHttp(projectChat+'/continue-supplements',{target:a});
       assert.equal(refused.status,503);assert.equal(refused.data.error,'formal_repair_supplement_source_unavailable');
       const independent={requestId:randomUUID(),conversationId:randomUUID(),target:c,text:'Preserve unrelated work C behavior.'};
       assert.equal((await coldHttp(projectChat+'/supplement',independent)).status,202);
       await waitFor(async()=>ordinarySupplements.length===1);
       assert.deepEqual(ordinarySupplements[0],{target:c,id:'supplement-'+independent.requestId,text:independent.text});
       assert.equal((await coldHttp(projectChat+'/continue-supplements',{target:c})).status,202);
       assert.deepEqual(await f.calls(),before);assert.deepEqual(await peer.calls(),peerBefore);
       assert.equal((await coldInbox()).find((item:any)=>item.id===held.id).compiledRequest,null);
     }finally{unreadable.delete(f.store);}
     assert.equal((await coldInbox()).find((item:any)=>item.id===held.id).original.reason,'formal_repair_supplement_next_checkpoint');
     assert.equal((await coldHttp(projectChat+'/continue-supplements',{target:a})).status,202);
     assert.deepEqual(ordinarySupplements.map(row=>row.target),[c]);
     const member=saved.find((item:any)=>item.target.source===b.source).id;
     const reviewed=await coldHttp(projectChat+'/review-shared-supplement',{requestId:groupId,member});
     assert.equal(reviewed.status,202,JSON.stringify(reviewed.data));
     assert.equal(reviewed.data.state,'returned');
     assert.equal(sharedDecision?.group.anchor,member);
     assert.deepEqual(await f.calls(),before);
     await testImage?.move();
     t.diagnostic(JSON.stringify({request:groupId,originalOperation:operation,unavailablePr:2,AUnknownModelInputs:0,ordinaryTargets:ordinarySupplements.map(row=>row.target.source)}));
   }finally{release();}
 }
 await waitFor(async()=>!(await report()).controllerActive);
 const complete=await report();
 assert.equal(complete.phase,mode==='fix'?'awaiting_publication':lost&&!refuted?'needs_evidence':'pass',JSON.stringify(complete.detail));
 const stages=complete.fullStages;
 const stage=(name:string)=>stages.find((s:any)=>s.key==='round-'+complete.executionRound+'/'+name);
 const first=stage('correctness-initial'),second=stage('impact-initial');
 assert.equal(first.proof.inputSha256,second.proof.inputSha256);
 assert.equal(first.proof.native.company,'OpenAI');assert.equal(second.proof.native.company,'Moonshot');
 assert.equal(first.proof.native.sessionId,stage('correctness-exchange').proof.native.sessionId);
 assert.equal(second.proof.native.sessionId,stage('impact-exchange').proof.native.sessionId);
 assert.notEqual(first.proof.native.sessionId,second.proof.native.sessionId);
 assert.equal(second.proof.native.promptBoundaryVerified,true);
 assert.ok(second.proof.originals['prompt-boundaries.ndjson']);
 if(lost){
   assert.equal(complete.holdsTarget,false);assert.equal(complete.resourcesSettled,true);
   assert.equal((paged?stage('correctness-material-1'):first).result.verdict,'REWORK_REQUIRED');
   assert.equal(stage('correctness-exchange').result.verdict,'PASS');
   assert.equal(stage('impact-exchange').result.report.verdict,'PASS');
   const assessments=stage('fact-0').result.assessments;
   if(reusedId){
     assert.equal(first.result.findings[0].id,'F1');
     assert.equal(stage('correctness-material-1').result.findings[0].id,'F1');
     const pagedFinding=stage('correctness-material-1').result.findings[0];
     if(sameDescription){
       assert.equal(first.result.findings[0].description,pagedFinding.description);
       assert.deepEqual(first.result.findings[0].evidence,['sample-1.txt']);
       assert.deepEqual(pagedFinding.evidence,['sample-0.txt']);
       for(const name of ['sample-1.txt','sample-0.txt'])assert.ok(await git(f.entry.objects,['show',complete.candidate.H+':'+name]));
     }else assert.notEqual(first.result.findings[0].description,pagedFinding.description);
     assert.equal(assessments.length,4);
     assert.equal(new Set(assessments.map((f:any)=>f.id)).size,4);
     const original=assessments.find((f:any)=>f.id.startsWith('correctness:original-'));
     assert.equal(original.decision,refuted?'refuted':'needs_evidence');
     assert.ok(assessments.filter((f:any)=>f!==original).every((f:any)=>f.decision==='refuted'));
   }else assert.deepEqual(assessments.map((f:any)=>f.id),['correctness:F1','correctness:F2','impact:peer-finding']);
   // Both seats agreed. Keep any missing evidence in the synthesis and
   // verify that neither seat had to repeat its answers to retain the hold.
   assert.equal(complete.result.exchangeRounds,1);
   assert.deepEqual(stage('fact-1').result.assessments,[]);
   assert.deepEqual(stage('impact-1').result.report.assessments,[]);
   assert.deepEqual(complete.result.synthesis.assessments,assessments);
   const receptionPacket=f.q.formalReviews().currentSource(f.item).packet;
   if(refuted)assert.ok(f.q.formalDeliveryReview(f.item,receptionPacket,'fixture'));
   else assert.throws(()=>f.q.formalDeliveryReview(f.item,receptionPacket,'fixture'),/formal_delivery_review_required/);
   const receiver=sameDescription?await receive(f):null;
   if(receiver){
     if(refuted)assert.equal((await receiver.run()).receiver.judgment.verdict,'ACCEPT_WITHIN_SCOPE');
     else await assert.rejects(receiver.run,/formal_delivery_review_required/);
     assert.equal(await receiver.count(),refuted?1:0);
   }
   if(refuted){
     const db=new DatabaseSync(join(f.store,'queue.sqlite'));
     try{
       const condensed=reusedId?dualFormalBatch(complete.candidate,[stage('correctness-material-1').result,stage('correctness-exchange').result],
         [second.result.report,stage('impact-exchange').result.report]):null;
       rewriteFormalTerminal(db,operation,result=>{
         if(condensed){
           assert.notEqual(result.batchSha256,condensed.sha256);
           result.batchSha256=condensed.sha256;
           result.synthesis={...result.synthesis,batchSha256:condensed.sha256,assessments:
             result.synthesis.assessments.filter((finding:any)=>condensed.findings.some(original=>original.id===finding.id))};
         }else Object.assign(result,{reviewKey:'round-1/correctness-exchange',peerReviewKey:'round-1/impact-exchange'});
       });
     }finally{db.close();}
     const beforeCold=await f.calls(),peerBeforeCold=await peer.calls();
     await close();const cold=await startWorkbench(path,undefined,dependencies);
     try{
       const http=requestFrom(cold.url);await http('/api/github/projects');
       const response=await http('/api/formal-review-report/'+f.entry.id+'/'+operation);
       assert.deepEqual(await f.calls(),beforeCold);assert.deepEqual(await peer.calls(),peerBeforeCold);
       if(receiver){
         const historical=await QueueStore.observeReceptionReport(f.store,f.item,operation);
         assert.equal(historical.stage,'historical_result');
         assert.equal(await receiver.count(),1);
       }
       assert.equal(response.status,200,JSON.stringify(response.data));
       const archived=response.data;
       assert.throws(()=>f.q.formalDeliveryReview(f.item,receptionPacket,'fixture'),/formal_delivery_review_required/);
       assert.equal(archived.phase,'needs_evidence');
       assert.equal(archived.result.recordedStatus,'pass');
       assert.equal(archived.result.reason,'formal_dual_blocking_findings_unresolved');
       if(reusedId){
         const calls=await f.calls();
         const next=await http(route+'/prepare',{requestId:'explicit-review-after-ambiguous-batch'});
         assert.equal(next.status,200,JSON.stringify(next.data));
         assert.notEqual(next.data.operation,operation);
         assert.deepEqual(await f.calls(),calls);
         assert.equal((await http(route+'/start',{operation:next.data.operation})).status,202);
         const read=()=>http('/api/formal-review-report/'+f.entry.id+'/'+next.data.operation);
         await waitFor(async()=>!(await read()).data.controllerActive);
         assert.equal((await read()).data.phase,'pass');
         assert.equal((await http('/api/formal-review-report/'+f.entry.id+'/'+operation)).data.result.recordedStatus,'pass');
       }
     }finally{await cold.close();}
   }
   return;
 }
 if(mode==='pass')assert.deepEqual(stages.map((s:any)=>s.key.split('/').at(-1)),['correctness-initial','impact-initial','correctness-exchange','impact-exchange']);
 if(mode==='fix'){
  assert.equal(stage('fix').proof.native.sessionId,first.proof.native.sessionId);
  assert.equal(stage('fix-supplement').proof.native.sessionId,first.proof.native.sessionId);
  assert.equal(stage('fact-1').proof.native.sessionId,first.proof.native.sessionId);
  assert.equal(stage('impact-1').proof.native.sessionId,second.proof.native.sessionId);
  assert.equal(complete.result.fix.tested.passed,true);
  assert.notEqual(complete.result.fix.H1,complete.candidate.H);
  if(testImage){
    const proof=complete.result.fix.reviewFixRecord.supplementVerification;
    const runtime=JSON.parse(await readFile(join(proof.directory,'tool-0','execution.json'),'utf8'));
    assert.equal(proof.plan.project.expectedImage,testImage.initial);
    assert.equal(runtime.before.Image,testImage.initial);
    assert.equal(runtime.connection.config.image,testImage.executor.image);
    assert.notEqual(runtime.before.Image,testImage.next);
    assert.equal(proof.binding.testedTree,complete.result.fix.testCandidateBinding.testedTree);
    t.diagnostic(JSON.stringify({reviewedImage:testImage.initial,retargetedImage:testImage.next,DockerImage:runtime.before.Image,H:proof.binding.candidate.H}));
  }
  const saved=await inbox(),arrived=saved.find((item:any)=>item.target.source===a.source);
  assert.equal(arrived.original.recipient.sessionId,first.proof.native.sessionId);
  assert.equal(arrived.original.recipient.role,'formal-repair');
  assert.equal(arrived.original.dispatchRecorded,true);
  assert.equal(arrived.original.delivered,true);
  assert.equal(arrived.original.adopted,true,JSON.stringify(arrived.original));
  assert.equal(arrived.original.sharedDecisionSha256,sharedDecision?.inputSha256);
  assert.equal(arrived.original.coveringCandidate,complete.result.fix.H1);
  assert.equal(arrived.compiledRequest,null);
  assert.deepEqual(ordinarySupplements.map(row=>row.target),[c]);
  assert.equal(saved.find((item:any)=>item.target.source===b.source).original?.recipient,undefined);
  assert.equal((await http(projectChat+'/cancel-supplement',{requestId:arrived.id})).data.error,'formal_repair_supplement_already_reserved');
  const q=f.q.formalReviews(),key='round-1/fix-supplement';
  assert.equal(q.originalStageInputIncludes(operation,key,input=>input.projectSupplements.items[0].text===text&&input.projectSupplements.items[0].originalRequestId===groupId&&input.projectSupplements.items[0].revision.acceptance.length===1&&input.projectSupplements.items.length===1),true);
  assert.equal(q.originalStageInputIncludes(operation,'round-1/correctness-initial',input=>Object.hasOwn(input,'projectSupplements')),false);
  assert.equal(q.originalStageInputIncludes(operation,'round-1/fix',input=>Object.hasOwn(input,'projectSupplements')),false);
  t.diagnostic(JSON.stringify({requirement:groupId,work:a.source,recipient:arrived.original.recipient.sessionId,
    baseline:complete.candidate.H,repairCandidate:complete.result.fix.H1,adopted:arrived.original.adopted,coveringCandidate:arrived.original.coveringCandidate}));
 }
 const calls=await f.calls(),peerCalls=await peer.calls();
 await report();
 assert.deepEqual(await f.calls(),calls);assert.deepEqual(await peer.calls(),peerCalls);
 if(mode==='fix'){
  const fix=complete.result.fix;
  await publishFixtureRepair(t,f,fix);
  assert.equal((await http(route+'/check',{})).status,200);
  const successor=async()=>{
    const state=(await http('/api/formal-review')).data;
    return state.entries[0].requests.find((r:any)=>r.previousOperation===operation);
  };
  await waitFor(async()=>{const next=await successor();return next?.phase==='pass'&&!next.controllerActive;});
  const checked=await successor();
  const followup=(await http('/api/formal-review-report/'+f.entry.id+'/'+checked.operation)).data;
  assert.equal(followup.candidate.H,fix.H1);
  assert.equal(followup.result.review.verdict,'PASS');
  assert.equal(followup.result.peerReview.verdict,'PASS');
  assert.equal(followup.material.sourceEvidence.adoptedProjectSupplements[0].originalRequestId,groupId);
  assert.equal(followup.material.sourceEvidence.supplementTests.candidate,fix.H1);
  for(const name of ['runtime/probe','tool-0']){
    const directory=fix.reviewFixRecord.supplementVerification.directory;
    const run=JSON.parse(await readFile(join(directory,name,'execution.json'),'utf8'));
    const kill=process.kill;
    const owner=t.mock.method(process,'kill',function(pid:number,signal?:NodeJS.Signals|number){
      if(pid===run.clientPid&&signal===0)return true;
      return kill(pid,signal);
    });
    try{
      const original=(await inbox()).find((item:any)=>item.target.source===a.source).original;
      assert.equal(original.coveringCandidate,fix.H1);
      const view=(await http('/api/formal-review-report/'+f.entry.id+'/'+checked.operation)).data;
      assert.equal(view.phase,'pass');assert.equal(view.candidate.H,fix.H1);
      const {readFailedValidationTests}=await import('../../src/implementation-validation.js');
      await assert.rejects(readFailedValidationTests(directory,fix.reviewFixRecord.supplementVerification.plan,false));
    }finally{owner.mock.restore();}
  }
  const raw=join(fix.reviewFixRecord.supplementVerification.directory,'tool-0','stderr');
  await rename(raw,raw+'.fixture');
  try{
   const damaged=(await inbox()).find((item:any)=>item.target.source===a.source).original;
   assert.equal(damaged.delivered,true);
   assert.equal(damaged.adopted,true);
   assert.equal(damaged.coveringCandidate,null);
   assert.equal(damaged.reason,'formal_repair_supplement_evidence_missing');
   const derived=(await http('/api/formal-review-report/'+f.entry.id+'/'+checked.operation)).data;
   assert.equal(derived.phase,'needs_evidence');
   assert.equal(derived.result.recordedStatus,'pass');
  }finally{await rename(raw+'.fixture',raw);}
  for(const [name,old] of [['correctness-initial',first],['impact-initial',second]] as const){
    const fresh=followup.fullStages.find((s:any)=>s.key.endsWith('/'+name));
    assert.notEqual(fresh.proof.native.sessionId,old.proof.native.sessionId);
  }
  t.diagnostic(JSON.stringify({reviewedH:complete.candidate.H,fixedH:fix.H1,originalReview:operation,newReview:checked.operation,
    sameOpenAIFixSession:first.proof.native.sessionId,retainedOriginalKimiSession:second.proof.native.sessionId}));
 }
});
for(const mode of ['missing-peer','late-peer','late-close','resume-live','replace-ended','replace-fix-wait'])test('dual controller '+mode+' verifies original capture and admission',async t=>{
 const {f,peer}=await dualPrograms(t,mode);
 const blankPair=join(f.root,'replacement-blank-review');
 if(mode==='replace-fix-wait'){
  const path=f.n.config.codexExecutable;
  await writeFile(path,(await readFile(path,'utf8')).replace('problem=!refutation','problem=!fs.existsSync('+JSON.stringify(blankPair)+')&&!refutation'));
  t.mock.method(QueueFormalRoundHost.prototype,'fixAvailable',async()=>({available:false,reason:'explicit_fixture_waiting_for_fix_authority'}));
 }
 let unavailable=mode==='resume-live'||mode==='replace-ended',operation:string|undefined;
 const snapshot:AIPreferenceSnapshot={revision:0,scope:{account:{id:7},repository:{id:1,nodeId:'R_1',fullName:'fixture/reception'}},roles:{}};
 const read=async()=>{
  if(unavailable&&operation&&f.q.formalReviews().state(operation).stages.some((stage:any)=>stage.stage.key==='round-1/impact-initial'&&stage.returned))
    throw new Error('explicit_fixture_source_unavailable');
  return f.live;
 };
 const catalogSha256=hash(await readFile(f.catalog));
 const open=()=>FormalReviewControls.load(f.catalog,catalogSha256,f.sources,undefined,read,async()=>{},undefined,()=>snapshot);
 let control=await open();t.after(()=>control.drain());
 const id=f.entry.id,requestId='dual-controller-fixture';
 if(mode==='missing-peer'){
  await assert.rejects(control.prepare(id,requestId),/formal_second_company_not_configured/);
  assert.deepEqual((await control.state())[0]!.requests,[]);
  assert.equal((await f.calls()).length,0);
 }
 snapshot.roles.verifier_impact={tool:'kimi',executable:peer.binary,model:'fixture/model-next',effort:'future-depth',
  resolvedModel:null,settingsRevision:0,role:'verifier_impact',project:{account:7,repository:1,nodeId:'R_1'},catalogObservedAt:new Date().toISOString()};
 const prepared=await control.prepare(id,requestId);
 const op=prepared.operation as string;operation=op;
 const report=()=>control.report(id,op);
 await control.begin(id,op);
 await waitFor(async()=>!(await report()).controllerActive);
 let original=await report();
 if(mode==='replace-ended'){
  assert.equal(original.detail.reason,'resource_provider_timeout_result_unknown');
  const firstAttempt=original;
  assert.ok(firstAttempt.stages.every((stage:any)=>!stage.dispatched&&!stage.returned));
  assert.equal(f.ledger!.state().claims.length,0);
  await control.drain();control=await open();
  await control.begin(id,op);await waitFor(async()=>!(await report()).controllerActive);
  original=await report();
 }
 if(mode==='replace-fix-wait'){
  assert.equal(original.detail.reason,'explicit_fixture_waiting_for_fix_authority');
  assert.equal(original.ownsOriginalSessions,true);
  const sent=await f.calls(),peerSent=await peer.calls();
  assert.ok(sent.length>2&&peerSent.length>2);
  await control.drain();control=await open();
  await control.begin(id,op);await waitFor(async()=>!(await report()).controllerActive);
  assert.equal((await report()).detail.reason,'formal_original_reviewer_context_not_owned');
  assert.equal((await control.replaceEndedDual(id,op,1)).executionRound,2);
  assert.deepEqual((await report()).fullStages,original.fullStages);
  assert.deepEqual(await f.calls(),sent);assert.deepEqual(await peer.calls(),peerSent);
  await writeFile(blankPair,'');
  await control.begin(id,op);await waitFor(async()=>!(await report()).controllerActive);
  const replacement=await report(),current=replacement.fullStages.filter((r:any)=>r.key.startsWith('round-2/'));
  await control.drain();
  assert.equal(replacement.detail?.reason,'explicit_fixture_waiting_for_fix_authority',JSON.stringify(replacement.detail));
  assert.equal(current.find((r:any)=>r.key.endsWith('correctness-exchange')).result.verdict,'PASS');
  const fact=current.find((r:any)=>r.key.endsWith('fact-0')).result;
  assert.deepEqual(fact.assessments.map((a:any)=>a.id),['correctness:F1','correctness:F2']);
  assert.equal(replacement.holdsTarget,true);
  return;
 }
 if(mode==='late-peer'){
  assert.equal(original.phase,'waiting');assert.equal(original.result,null);
  assert.equal(original.detail.reason,'external_cli_text_outside_prompt');
  assert.equal(original.fullStages.find((s:{key:string})=>s.key.endsWith('/impact-initial'))!.proof,null);
  await assert.rejects(control.replaceEndedDual(id,op,1),/formal_dual_replacement_not_verified/);
  await control.begin(id,op);await waitFor(async()=>!(await report()).controllerActive);
  assert.equal((await peer.calls()).length,1);return;
 }
 if(mode==='late-close'){
  assert.equal(original.phase,'waiting');assert.equal(original.result,null);
  assert.equal(original.detail.reason,'stage_capture_failed');
  assert.equal(original.fullStages.length,4);assert.ok(original.fullStages.every((s:{proof:unknown})=>s.proof));
  await control.drain();control=await open();await control.begin(id,op);
  await waitFor(async()=>!(await report()).controllerActive);
  const reopened=await report();assert.equal(reopened.phase,'waiting');assert.equal(reopened.result,null);
  assert.equal((await peer.calls()).length,2);return;
 }
 if(unavailable){
  assert.equal(original.detail.reason,'explicit_fixture_source_unavailable');assert.equal(original.ownsOriginalSessions,true);
  const priorCodex=await f.calls(),priorPeer=await peer.calls();
  assert.equal(priorCodex.length,1);assert.equal(priorPeer.length,1);
  await assert.rejects(control.replaceEndedDual(id,op,1),/formal_dual_replacement_not_verified/);
  unavailable=false;
  if(mode==='replace-ended'){
   await control.drain();control=await open();
   await control.begin(id,op);await waitFor(async()=>!(await report()).controllerActive);
   assert.equal((await report()).detail.reason,'formal_original_reviewer_context_not_owned');
   const replacement=await control.replaceEndedDual(id,op,1);assert.equal(replacement.executionRound,2);
   assert.equal(replacement.resourcesSettled,true);
   await assert.rejects(control.replaceEndedDual(id,op,1),/formal_dual_replacement_not_verified/);
   assert.deepEqual(await f.calls(),priorCodex);assert.deepEqual(await peer.calls(),priorPeer);
  }
  await control.begin(id,op);await waitFor(async()=>!(await report()).controllerActive);
 }
 const complete=await report();
 assert.equal(complete.phase,'pass',JSON.stringify(complete.detail));
 if(mode==='replace-ended'){
  assert.equal(f.ledger!.state().claims.length,2);
  assert.equal(f.ledger!.state().settlements.length,2);
 }
 const current=complete.fullStages.filter((s:{key:string})=>s.key.startsWith('round-'+complete.executionRound+'/'));
 assert.equal(current.length,4);assert.equal(current[1]!.proof.native.promptBoundaryVerified,true);
 assert.equal(current[0]!.proof.native.sessionId,current[2]!.proof.native.sessionId);
 assert.equal(current[1]!.proof.native.sessionId,current[3]!.proof.native.sessionId);
 assert.equal((await f.calls()).length,mode==='replace-ended'?3:2);
 assert.equal((await peer.calls()).length,mode==='replace-ended'?3:2);
 if(mode==='replace-ended'){
  const before=original.fullStages.filter((s:{proof:unknown})=>s.proof);assert.deepEqual(complete.fullStages.slice(0,2),before);
  for(let i=0;i<2;i++)assert.notEqual(current[i]!.proof.native.sessionId,before[i]!.proof.native.sessionId);
 }else if(mode==='resume-live')assert.deepEqual(current.slice(0,2),original.fullStages.filter((s:{proof:unknown})=>s.proof));
});

test('formal browser request cannot choose an unregistered source, authority or operation',async t=>{const f=await page(t);assert.equal((await f.post('/api/formal-review/not-selected/prepare',{requestId:'forged'})).status,503);const p=await(await f.post('/api/formal-review/'+f.entry.id+'/prepare',{requestId:'owned-stop'})).json() as any;assert.equal((await f.post('/api/formal-review/'+f.entry.id+'/stop',{operation:p.operation,authorization:'fake'})).status,503);assert.equal((await f.post('/api/formal-review/'+f.entry.id+'/stop',{operation:p.operation})).status,200);assert.equal((await f.post('/api/formal-review/'+f.entry.id+'/start',{operation:p.operation})).status,202);assert.equal((await f.calls()).length,0);});
test('normal configured source reader fetches the registered adopted Issue and PR originals through actual scoped GET processes',async t=>{const f=await formalFixture(t),{sourceFixture}=await import('../events/source-fixture.js'),{sourceTick}=await import('../../src/event-tick.js'),{canonical}=await import('../../src/comparison.js'),remote=await sourceFixture(t,'fixture/reception');await remote.change({H:f.live.candidate.H,B:f.live.candidate.B,target:f.live.candidate.target,related:{'repos/fixture/reception/issues/72':{number:72,body:f.live.issue.body,html_url:f.live.issue.url}}});f.q.events().configure(Buffer.from(canonical(remote.profile)));await sourceTick(f.store);const path=join(f.root,'actual-source-page.json');await writeFile(path,JSON.stringify({schemaVersion:1,kind:'tongxu-controlled-workbench',title:'Actual GET protocol fixture',goal:'No official models or remote',sources:f.sources.map(s=>({...s,title:'Explicit PR'})),formalReview:{path:f.catalog,sha256:hash(await readFile(f.catalog))}}));const app=await startWorkbench(path);t.after(()=>app.close());const u=new URL(app.url),headers={Authorization:'Bearer '+u.hash.slice(1),Origin:u.origin,'Content-Type':'application/json'},response=await fetch(u.origin+'/api/formal-review/'+f.entry.id+'/prepare',{method:'POST',headers,body:JSON.stringify({requestId:'original-scoped-reader'})}),r=await response.json() as any;assert.equal(response.status,200,JSON.stringify(r));const saved=await(await fetch(u.origin+'/api/formal-review-report/'+f.entry.id+'/'+r.operation,{headers})).json() as any;assert.equal(saved.material.issue.body,f.live.issue.body);assert.equal(saved.material.sourceEvidence.source,'original_registered_source_get');assert.ok((await remote.get()).requests.some((r:any)=>r.path==='repos/fixture/reception/issues/72'));assert.equal((await f.calls()).length,0);});

async function projectStopPage(t:test.TestContext){
 const f=await formalFixture(t,'refuted'),release=join(f.root,'release-review'),script=await readFile(f.n.config.codexExecutable,'utf8');
 await writeFile(f.n.config.codexExecutable,script.replace(/finishReview=r=>[^;]+;/,'finishReview=r=>{const wait=()=>{if(fs.existsSync('+JSON.stringify(release)+'))finish(r);else setTimeout(wait,10);};wait();};'));
 let offline=false,queries=0;const account={id:7,login:'fixture'},repository={id:1,nodeId:'R_1',full_name:'fixture/reception',description:'Explicit formal stop fixture',private:true,archived:false,defaultBranchRef:{name:'fixture',target:{oid:f.live.candidate.B}},updated_at:'2026-11-05T00:00:00Z'};
 const reader=async()=>({query:async(op:string)=>{queries++;if(offline)throw new Error('github_connection_unavailable');return {status:200,headers:{},provenance:'explicit local protocol fixture',body:JSON.stringify({data:op==='projects'?{account:{...account,projects:{nodes:[repository],pageInfo:{hasNextPage:false,endCursor:null}}}}:{account,repository}})};}});
 const path=join(f.root,'project-stop-page.json');await writeFile(path,JSON.stringify({schemaVersion:1,kind:'tongxu-controlled-workbench',title:'Formal stop fixture',goal:'No external model or remote writes',githubProjects:true,sources:f.sources.map(s=>({...s,title:'Explicit PR'})),formalReview:{path:f.catalog,sha256:hash(await readFile(f.catalog))}}));
 const open=async()=>{const app=await startWorkbench(path,undefined,{githubReader:reader,formalSourceReader:async()=>f.live}),url=new URL(app.url),headers={Authorization:'Bearer '+url.hash.slice(1),Origin:url.origin,'Content-Type':'application/json','X-Tongxu-Account':'7','X-Tongxu-Project':'1'};let closed=false;const close=async()=>{if(!closed){closed=true;await app.close();}};t.after(close);return {close,headers,get:(route:string)=>fetch(url.origin+route,{headers}),post:(action:string,body:unknown,overrides:Record<string,string>={},entry=f.entry.id)=>fetch(url.origin+'/api/formal-review/'+entry+'/'+action,{method:'POST',headers:{...headers,...overrides},body:JSON.stringify(body)})};};
 return {...f,open,release,setOffline:(v:boolean)=>{offline=v;},queries:()=>queries};
}
async function waitFor(check:()=>Promise<boolean>,interval=10){for(let i=0;i<1000;i++){if(await check())return;await new Promise(r=>setTimeout(r,interval));}throw new Error('formal_stop_fixture_timeout');}
for(const cold of [false,true])test('formal project stop is local, rejects wrong ownership and survives '+(cold?'cold offline reopen':'remote outage during reviewer'),async t=>{
 const f=await projectStopPage(t);let p=await f.open();assert.equal((await p.get('/api/github/projects')).status,200);const prepared=await(await p.post('prepare',{requestId:'offline-stop'})).json() as any;assert.ok(prepared.operation,JSON.stringify(prepared));const original=f.q.formalReviews().state(prepared.operation).request;
 if(cold){await p.close();p=await f.open();}else{assert.equal((await p.post('start',{operation:prepared.operation})).status,202);await waitFor(async()=>(await f.calls()).length===1);}
 f.setOffline(true);const before=f.queries(),body={operation:prepared.operation};
 for(const override of [{'X-Tongxu-Account':'8'},{'X-Tongxu-Project':'2'}] as Array<Record<string,string>>)assert.equal((await p.post('stop',body,override)).status,503);
 assert.equal((await p.post('stop',body,{},'not-selected')).status,503);assert.equal((await p.post('stop',{operation:'00000000-0000-4000-8000-000000000000'})).status,503);assert.equal((await p.post('stop',body,{Authorization:'Bearer invalid'})).status,401);assert.equal((await p.post('stop',body,{Origin:'http://wrong.invalid'})).status,403);assert.equal((await p.post('stop',{...body,source:'/not-permitted'})).status,503);assert.equal(f.q.formalReviews().state(prepared.operation).stopped,false);
 const stop=await p.post('stop',body);assert.equal(stop.status,200,JSON.stringify(await stop.json()));assert.equal(f.q.formalReviews().state(prepared.operation).stopped,true);assert.deepEqual(original.workbenchProject,{account:7,repository:1,fullName:'fixture/reception'});assert.equal((await p.post('stop',body)).status,200);assert.equal(f.queries(),before,'stop must not query GitHub or discover a project');assert.deepEqual(f.q.formalReviews().state(prepared.operation).request,original,'stop must not rewrite its frozen input');
 // Cleanup bypass is exclusive to stop; starting new work still queries source.
 assert.equal((await p.post('prepare',{requestId:'must-not-start-offline'})).status,503);assert.equal((await f.calls()).length,cold?0:1);if(!cold)assert.ok(f.queries()>before);
 f.setOffline(false);await writeFile(f.release,'return the held reviewer');if(cold){assert.equal((await p.get('/api/github/projects')).status,200);assert.equal((await p.post('start',body)).status,202);}
 await waitFor(async()=>{const state=await(await p.get('/api/formal-review')).json() as any;return !state.entries[0].requests[0].controllerActive;});assert.equal((await f.calls()).length,cold?0:1);const r=await(await p.get('/api/formal-review-report/'+f.entry.id+'/'+prepared.operation)).json() as any;assert.equal(r.stopped,true);assert.equal(r.result,null);assert.equal(r.fullStages.length,cold?0:1);await p.close();const restored=await f.open();await restored.get('/api/github/projects');assert.equal((await(await restored.get('/api/formal-review-report/'+f.entry.id+'/'+prepared.operation)).json() as any).stopped,true);assert.equal((await f.calls()).length,cold?0:1);
});
test('legacy formal request keeps its frozen input and needs an already discovered local project identity for offline stop',async t=>{
 const f=await projectStopPage(t),s=await f.controls.prepare(f.entry.id,'legacy-input'),original=f.q.formalReviews().state(s.operation).request;assert.equal(original.workbenchProject,undefined);let p=await f.open();f.setOffline(true);const before=f.queries(),body={operation:s.operation},rejected=await p.post('stop',body);assert.equal(rejected.status,503);assert.equal((await rejected.json() as any).error,'formal_stop_outside_project');assert.equal(f.queries(),before);assert.equal(f.q.formalReviews().state(s.operation).stopped,false);
 f.setOffline(false);assert.equal((await p.get('/api/github/projects')).status,200);f.setOffline(true);const known=f.queries();assert.equal((await p.post('stop',body,{'X-Tongxu-Project':'2'})).status,503);assert.equal((await p.post('stop',body)).status,200);assert.equal(f.queries(),known);assert.deepEqual(f.q.formalReviews().state(s.operation).request,original);assert.equal((await f.calls()).length,0);await p.close();p=await f.open();assert.equal((await p.post('stop',body)).status,503);assert.equal(f.q.formalReviews().state(s.operation).stopped,true);assert.equal((await f.calls()).length,0);
});

if(process.env.TONGXU_TEST_DOCKER_CONFIG)for(const mode of ['manual','timer','changed','default','unavailable'])test('formal project successor freezes current AI settings through the normal '+mode+' entry',async t=>{
 const f=await formalFixture(t,'confirmed'),account={id:7,login:'fixture'},repository={id:1,nodeId:'R_1',full_name:'fixture/reception',description:'Explicit AI setting fixture',private:true,archived:false,defaultBranchRef:{name:'fixture',target:{oid:f.live.candidate.B}},updated_at:'2026-11-05T00:00:00Z'},other={...repository,id:2,nodeId:'R_2',full_name:'fixture/other'};
 const reader=async()=>({query:async(op:string,variables:Record<string,unknown>)=>({status:200,headers:{},provenance:'explicit project protocol fixture',body:JSON.stringify({data:op==='projects'?{account:{...account,projects:{nodes:[repository,other],pageInfo:{hasNextPage:false,endCursor:null}}}}:{account,repository:variables.id==='R_2'?other:repository}})})});
 let unavailable=false;
 const aiProbe=async(tool:any,path:string,directory:string):Promise<AIProvider>=>({id:hash(canonical([tool,path])).slice(0,24),tool,path,version:'explicit protocol fixture',available:!unavailable&&[f.n.config.codexExecutable,f.n.config.claudeExecutable].includes(path),reason:unavailable?'fixture_unavailable':null,authentication:'subscription',models:[{id:tool==='codex'?'fixture-astra':'fixture',resolvedId:null,name:'Explicit fixture model',description:'No official model',efforts:['max'],defaultEffort:null,isDefault:true}],observedAt:new Date().toISOString(),capabilities:{readonlyMessages:true,scopedTools:tool==='codex',ownedControl:tool==='codex',controlledReports:tool==='codex',impactReports:tool==='claude'},evidence:directory});
 const path=join(f.root,'project-ai-page.json');await writeFile(path,canonical({schemaVersion:1,kind:'tongxu-controlled-workbench',title:'Formal AI fixture',goal:'Protocol models and remote only',githubProjects:true,sources:f.sources.map(s=>({...s,title:'Explicit PR'})),formalReview:{path:f.catalog,sha256:hash(await readFile(f.catalog))},aiSettings:{root:join(f.root,'settings'),configured:[{tool:'codex',path:f.n.config.codexExecutable},{tool:'claude',path:f.n.config.claudeExecutable}],disabledMcpServers:[]}}));
 const app=await startWorkbench(path,undefined,{githubReader:reader,aiProbe,formalSourceReader:async()=>f.live});t.after(()=>app.close());const url=new URL(app.url),headers={Authorization:'Bearer '+url.hash.slice(1),Origin:url.origin,'Content-Type':'application/json','X-Tongxu-Account':'7','X-Tongxu-Project':'1'},get=(p:string,project='1')=>fetch(url.origin+p,{headers:{...headers,'X-Tongxu-Project':project}}),post=async(p:string,body:unknown,project='1')=>{const r=await fetch(url.origin+p,{method:'POST',headers:{...headers,'X-Tongxu-Project':project},body:JSON.stringify(body)});return {status:r.status,body:await r.json() as any};},route='/api/formal-review/'+f.entry.id;
 const until=async(check:()=>Promise<boolean>)=>{const end=Date.now()+60000;while(Date.now()<end){if(await check())return;await new Promise(r=>setTimeout(r,25));}throw new Error('formal_ai_fixture_timeout');};
 const state=async()=>{const r=await get('/api/formal-review');assert.equal(r.status,200);return (await r.json() as any).entries[0].requests;};
 assert.equal((await get('/api/github/projects')).status,200);
 // Start the actual foreground controller before saving choices, so a startup snapshot is insufficient.
 assert.equal((await get('/api/formal-review')).status,200);
 const scanned=await post('/api/ai-settings/scan',{});assert.equal(scanned.status,200);let revision=0;
 const change=async(role:string,effort:string|null,project='1')=>{const provider=scanned.body.catalog.find((p:any)=>p.path===(role==='verifier_impact'?f.n.config.claudeExecutable:f.n.config.codexExecutable)),result=await post('/api/ai-settings/role',{revision:project==='1'?revision:0,role,choice:{providerId:provider.id,model:role==='verifier_impact'?'fixture':'fixture-astra',effort}},project);assert.equal(result.status,200,JSON.stringify(result));if(project==='1')revision=result.body.revision;};
 if(mode!=='default')for(const role of ['reviewer','verifier_fact'])await change(role,mode==='changed'?null:'max');
 const prepared=await post(route+'/prepare',{requestId:'project-ai-'+mode});assert.equal(prepared.status,200);const operation=prepared.body.operation,original=structuredClone(f.q.formalReviews().state(operation).request);
 assert.equal((await post(route+'/start',{operation})).status,202);await until(async()=>!(await state())[0].controllerActive);const first=await(await get('/api/formal-review-report/'+f.entry.id+'/'+operation)).json() as any;assert.equal(first.phase,'awaiting_publication',JSON.stringify(first.detail));
 if(mode!=='default'){
  for(const stage of f.q.formalReviews().state(operation).stages.filter((s:any)=>s.stage.key.endsWith('/review')||s.stage.key.endsWith('/fact'))){const sent=(await readFile(join(stage.stage.directory,'stdin.ndjson'),'utf8')).trim().split('\n').map(s=>JSON.parse(s)),thread=sent.find(m=>m.method==='thread/start'),turn=sent.find(m=>m.method==='turn/start');assert.equal(thread.params.model,'fixture-astra');assert.equal(turn.params.model,'fixture-astra');assert.equal(turn.params.effort,mode==='changed'?undefined:'max');}
 }
 if(mode==='changed')for(const role of ['reviewer','verifier_fact'])await change(role,'max');
 // The legacy impact protocol fixture has no live model catalog. Freeze its choice for
 // the new round without claiming an actual selected-model Claude invocation.
 if(mode!=='default')await change('verifier_impact','max');
 // Another project's current page/settings cannot become this controller's source.
 await change('reviewer',null,'2');assert.equal((await(await get('/api/formal-review','2')).json() as any).available,false);assert.equal((await post(route+'/prepare',{requestId:'foreign'},'2')).status,503);
 if(mode==='unavailable'){unavailable=true;assert.equal((await post('/api/ai-settings/scan',{})).status,200);}
 const {sourceFixture}=await import('../events/source-fixture.js'),{readEventSource}=await import('../../src/event-source.js'),{sourceTick}=await import('../../src/event-tick.js'),remote=await sourceFixture(t,'fixture/reception'),fix=first.result.fix;
 f.q.events().configure(Buffer.from(canonical(remote.profile)));await remote.change({H:fix.H1,B:first.candidate.B,target:first.candidate.target,body:fix.proposedPRBody});await git(f.entry.objects,['fetch','--no-tags',fix.workspace,fix.H1]);await f.packet({H:fix.H1,B:first.candidate.B,sourceAt:new Date().toISOString(),executionAt:new Date().toISOString()});await sourceTick(f.store);f.live.candidate.H=fix.H1;f.live.observation=await readEventSource(remote.profile,1,join(remote.root,'project-ai-publication'));
 if(mode==='manual')assert.equal((await post(route+'/check',{})).status,200);
 if(mode==='unavailable'){
  await until(async()=>(await state())[0].detail?.reason==='ai_selected_provider_unavailable');assert.equal((await state()).length,1);assert.equal((await f.calls()).length,5);assert.deepEqual(f.q.formalReviews().state(operation).request,original);return;
 }
 await until(async()=>(await state()).some((s:any)=>s.round===2&&!s.controllerActive&&s.phase!=='prepared'));const child=(await state()).find((s:any)=>s.round===2),stored=f.q.formalReviews().state(child.operation),result=await(await get('/api/formal-review-report/'+f.entry.id+'/'+child.operation)).json() as any;assert.equal(result.phase,'pass',JSON.stringify(result.detail));
 const choices=stored.request.aiSelections;if(mode==='default')assert.deepEqual(choices,{});else for(const role of ['reviewer','verifier_fact','verifier_impact']){assert.ok(choices[role],JSON.stringify(choices));assert.equal(choices[role].model,role==='verifier_impact'?'fixture':'fixture-astra');assert.equal(choices[role].effort,'max');assert.equal(choices[role].settingsRevision,revision);assert.deepEqual(choices[role].project,{account:7,repository:1,nodeId:'R_1'});}
 const sent=(await readFile(join(stored.stages[0].stage.directory,'stdin.ndjson'),'utf8')).trim().split('\n').map(s=>JSON.parse(s)),thread=sent.find(m=>m.method==='thread/start'),turn=sent.find(m=>m.method==='turn/start');assert.equal(thread.params.model,mode==='default'?undefined:'fixture-astra');assert.equal(thread.params.config?.model_reasoning_effort,mode==='default'?undefined:'max');assert.equal(turn.params.model,mode==='default'?undefined:'fixture-astra');assert.equal(turn.params.effort,mode==='default'?undefined:'max');assert.deepEqual(f.q.formalReviews().state(operation).request,original);assert.equal((await f.calls()).length,6);await get('/api/formal-review-report/'+f.entry.id+'/'+child.operation);assert.equal((await f.calls()).length,6);
});

for(const scope of ['project','files'] as const)test('formal primary gets its native checkout with review authority alone, scope='+scope,async t=>{
 const {f,peer}=await dualPrograms(t,'pass',unusedDockerFixture);
 const receive=await f.owner.adopt({kind:'delegate',adoption:f.owner.scope.sha,roles:['background'],
   targets:[f.live.candidate.target],actions:['receive'],paths:[],resourceRefs:[],
   expiresAt:new Date(Date.now()+3600000).toISOString()});
 const catalog=JSON.parse(await readFile(f.catalog,'utf8')),entry=catalog.entries[0];
 if(scope==='project')entry.repair.allowedPaths=[];
 const optional=entry.authorization.implement;
 entry.authorization.receive=receive.sha;
 const config=JSON.parse(await readFile(entry.config.path,'utf8'));
 config.executionKind='native_capture';
 const executor=canonical(config);
 await writeFile(entry.config.path,executor);
 entry.config.sha256=hash(executor);
 const bytes=canonical(catalog);
 await writeFile(f.catalog,bytes);
 const snapshot:AIPreferenceSnapshot={revision:0,scope:{account:{id:7},repository:{id:1,nodeId:'R_1',fullName:f.live.candidate.repository}},roles:{
   verifier_impact:{tool:'kimi',executable:peer.binary,model:'fixture/model-next',effort:'future-depth',resolvedModel:null,
     settingsRevision:0,role:'verifier_impact',project:{account:7,repository:1,nodeId:'R_1'},catalogObservedAt:new Date().toISOString()}
 }};
 f.controls=await FormalReviewControls.load(f.catalog,hash(bytes),f.sources,undefined,async()=>f.live,undefined,undefined,()=>snapshot);
 const prepared=await f.controls.prepare(f.entry.id,'review-authority-alone');
 const request=f.q.formalReviews().state(prepared.operation).request;
 assert.deepEqual(request.nativePrimaryWorkspace,{});
 assert.equal(request.project.projectFiles,scope==='project'?true:undefined);
 const host=new QueueFormalRoundHost(f.q,prepared.operation,request,async()=>{},()=>{});
 const path=await host.nativeReviewWorkspace();
 assert.notEqual(path,f.entry.objects);
 assert.equal(await git(path,['rev-parse','HEAD']),f.live.candidate.H);
 // This fixture has no provider subscription. Verify the refusal, then
 // isolate the original independent Owner delegation checks below.
 await assert.rejects(host.refresh(),/formal_subscription_original_unverified/);
 const billing=t.mock.method(host as any,'ensureSubscription',async()=>{});
 const sourceRequests=AuthorityRecords.prototype.sourceRequests;
 const sources=t.mock.method(AuthorityRecords.prototype,'sourceRequests',function(this:AuthorityRecords,grant:string){
   if(grant===optional)throw new Error('fixture_repair_authority_source_unavailable');
   return sourceRequests.call(this,grant);
 });
 await host.refresh();
 await host.renewOwnerSources();
 assert.ok(billing.mock.callCount()>0);
 assert.deepEqual(sources.mock.calls.map(call=>call.arguments[0]),[receive.sha,receive.sha]);
 assert.deepEqual(await host.fixAvailable(),{available:false,reason:'fixture_repair_authority_source_unavailable'});
 assert.equal((await f.calls()).length,0);
});

for(const mode of [null,'string','same-numeric-id','owner-waits','primary-permission','page-interrupted','page-refused','exchange-refused','fact-refused','fact-wrong-id','fact-old-wrong-id','page-active','large-refusal','gap-before-page','cold-initial','cold-initial-repeated','cold-initial-repeated-changed','cold-initial-refused','cold-initial-deadline','cold-initial-deadline-changed','cold-initial-active','cold-initial-other','cold-initial-stopped','cold-before-page','cold-peer-page','cold-peer-page-primary-refusal','cold-peer-page-primary-invalid','cold-peer-page-peer-refusal','cold-peer-page-peer-invalid','cold-peer-page-active','cold-peer-page-mismatch','cold-submitted','cold-output-limit','cold-output-changed',...(process.env.TONGXU_TEST_DOCKER_CONFIG?['cold-mixed','cold-mixed-reopen','cold-mixed-dependent','cold-mixed-test-recovery','cold-mixed-test-recovery-full','cold-mixed-reopen-split','cold-mixed-test-recovery-split','cold-verification-peer-fix-split','cold-verification-peer-writer-split','cold-verification-peer-writer-repeat-split','cold-verification-peer-writer-fix-gap-split','cold-verification-peer-writer-fix-gap-changed-split','cold-verification-peer-writer-fix-gap-repeat-split','cold-verification-peer-writer-fix-gap-repeat-changed-split','cold-verification-peer-writer-fix-gap-repeat-account-split']:[]),'cold-verification','cold-verification-split','cold-verification-peer-split','cold-verification-peer-mismatch-split','cold-verification-changed','cold-verification-fragment','cold-verification-json','cold-large-output','cold-command-busy','cold-terminal-changed','cold-peer-changed','cold-primary-changed','gap-recovered','gap-moved','gap-stop','gap-revoked','non-json','no-final','exchange-no-final','exchange-schema-invalid','exchange-close-timeout','refusal','expired-after-initial','unsent-peer','unsent-primary-held','unsent-primary-usage','unsent-primary-retry','unsent-primary-retry-intent','unsent-primary-retry-changed','unsent-primary-retry-notice'])test(
 mode==='gap-before-page'||mode?.startsWith('cold-')?'before the next review page '+mode:
 mode?.startsWith('gap-')?'active formal review source gap '+mode:
 mode==='fact-old-wrong-id'?'formal primary old wrong ID uses its closed original without a new input':
 mode==='fact-wrong-id'?'formal primary wrong verification ID closes the original operation without a new input':
 mode==='fact-refused'?'formal primary refusal at fact verification checks the peer exchange and releases the target':
 mode==='exchange-refused'?'formal primary refusal at exchange reads both original lanes and releases the target':
 mode==='large-refusal'?'Antigravity preserves a large refused capture on the paged round':
 mode==='page-refused'||mode==='page-active'?'a material follow-up preserves the original policy refusal '+mode:
 mode==='page-interrupted'?'native formal material interruption preserves both reports and releases only after a matching thread lookup':
 mode==='primary-permission'?'formal Codex primary accepts a bound native command decision in the original review session':
 mode==='non-json'?'Antigravity non-JSON terminal is preserved and closes without another input':
 mode==='no-final'?'Antigravity with no final report closes without another input':
 mode==='exchange-no-final'?'Antigravity with no exchange report closes without replaying either original seat':
 mode==='exchange-schema-invalid'?'Antigravity with JSON that fails the exchange schema closes without replaying either original seat':
 mode==='exchange-close-timeout'?'Antigravity retains a malformed exchange after the CLI close request times out':
 mode==='refusal'?'Antigravity preserves an explicit refusal and releases the target without another input':
 mode==='expired-after-initial'?'Antigravity and OpenAI initial reports can be closed when authority expires before exchange':
 mode==='unsent-peer'?'Antigravity second seat interrupted before dispatch releases its target through the original entry':
 mode?.startsWith('unsent-primary-retry')?'cold first dispatch '+mode:
 mode==='unsent-primary-held'?'a proven unsent primary with a held analysis resource releases its original target':
 mode==='unsent-primary-usage'?'a proven unsent primary releases the original target when the usage read is unavailable':
 'Antigravity completes a Google formal second seat and exchanges in its original checkout'+(mode?' after one explicit command decision ('+mode+')':''),async t=>{
 if(mode==='cold-before-page'){
   // Reproduce the original transport which read usage before checking the
   // source. The other cold paths exercise the new, byte-identical prefix.
   const start=BoundedCodexSession.start;
   t.mock.method(BoundedCodexSession,'start',async(options:Parameters<typeof start>[0])=>
     start(options.nativeProject?{...options,nativeProject:{...options.nativeProject,verifySubscription:undefined}}:options));
 }
 const retryPrimary=!!mode?.startsWith('unsent-primary-retry');
 const unsentPrimary=retryPrimary||mode==='unsent-primary-held'||mode==='unsent-primary-usage';
 const unsent=mode==='unsent-peer'||unsentPrimary;
 const unsentReason=retryPrimary?'publication_http_response_unknown':mode==='unsent-primary-usage'?'ordinary_usage_unavailable':'owner_original_source_unavailable';
 const primaryPermission=mode==='primary-permission'||mode==='page-refused';
 const invalidBatch=mode==='fact-wrong-id'||mode==='fact-old-wrong-id';
 if(mode==='fact-old-wrong-id'){
   const turn=BoundedCodexSession.prototype.turn;
   t.mock.method(BoundedCodexSession.prototype,'turn',async function(this:BoundedCodexSession,...args:Parameters<typeof turn>){
     const [input,candidate,schema,budget,verify]=args;
     const report=await turn.call(this,input,candidate,schema,budget);
     verify?.(report);
     return report;
   });
 }
 const deniedPage=invalidBatch||mode==='page-refused'||mode==='page-active'||mode==='exchange-refused'||mode==='fact-refused';
 const split=!!mode?.endsWith('-split');
 const repeatedWriter=mode==='cold-verification-peer-writer-repeat-split';
 const interruptedFix=!!mode?.startsWith('cold-verification-peer-writer-fix-gap-');
 const repeatFixGap=!!mode?.startsWith('cold-verification-peer-writer-fix-gap-repeat-');
 const failedFixAccount=mode==='cold-verification-peer-writer-fix-gap-repeat-account-split';
 const changedFixCommand=interruptedFix&&mode!.endsWith('-changed-split');
 const writerConflict=interruptedFix||repeatedWriter||mode==='cold-verification-peer-writer-split';
 const peerFix=writerConflict||mode==='cold-verification-peer-fix-split';
 const mixed=peerFix||!!mode?.startsWith('cold-mixed'),resumeMixed=!!mode?.startsWith('cold-mixed-reopen');
 const interruptedKey='/fact-0'+(split?'-part-2':'');
 const coldPage=!!mode?.startsWith('cold-'),beforePage=coldPage||mode==='gap-before-page';
 const peerCancelled=!!mode?.startsWith('cold-peer-page');
 const primaryInvalid=mode==='cold-peer-page-primary-invalid';
 const lateOutcome=primaryInvalid||mode==='cold-peer-page-primary-refusal'||mode==='cold-peer-page-peer-refusal'||mode==='cold-peer-page-peer-invalid';
 const primaryDenied=mode==='cold-peer-page-primary-refusal',peerInvalid=mode==='cold-peer-page-peer-invalid';
 const peerVerification=!!mode?.startsWith('cold-verification-peer-');
 const multipleStarts=!!mode?.startsWith('cold-initial-repeated');
 const firstInterrupted=!!mode?.startsWith('cold-initial');
 const pageDeadline=!!mode?.startsWith('cold-initial-deadline');
 const interruptedFact=!!mode?.startsWith('cold-verification');
 const closedExchange=interruptedFact||mode==='cold-output-limit'||mode==='cold-output-changed';
 const closedDuringPage=closedExchange||mode==='cold-submitted'||mode==='cold-command-busy'||mode==='cold-terminal-changed';
 let readFailures=0;
 const slow=!beforePage&&!!mode?.startsWith('gap-'),latePage=mode==='large-refusal'||deniedPage||mode==='page-interrupted'||slow||beforePage;
 const permission=unsent||primaryPermission||latePage||['non-json','no-final','exchange-no-final','exchange-schema-invalid','exchange-close-timeout','refusal','expired-after-initial'].includes(mode??'')?null:mode;
 const mixedDocker=mixed?JSON.parse(await readFile(process.env.TONGXU_TEST_DOCKER_CONFIG!,'utf8')):null;
 const {f,peer}=await dualPrograms(t,'pass',mixedDocker??(unsent||primaryPermission||latePage?unusedDockerFixture:undefined),
   latePage?await pagedFormalProject(t,mixed,9):undefined,mode==='expired-after-initial'||unsent&&!retryPrimary,'normal',slow?300000:undefined);
 const fullTest=mode==='cold-mixed-test-recovery-full';
 const testResume=peerFix&&!interruptedFix||!!mode?.startsWith('cold-mixed-test-recovery');
 if(testResume){
   const dep=join(f.root,'node_modules');await mkdir(dep);
   await writeFile(join(dep,'fixture.txt'),'dependency');
   const plan=f.entry.repair.testPlan,body=JSON.parse(await readFile(plan,'utf8'));
   await writeFile(plan,canonical({...body,dependencyDirectory:dep}));
   const config=JSON.parse(await readFile(f.catalog,'utf8'));
   config.entries[0].repair.testPlanSha256=hash(await readFile(plan));await writeFile(f.catalog,canonical(config));
   const original=fileOps.mkdir;
   const stop=t.mock.method(fileOps,'mkdir',async (...args:Parameters<typeof original>)=>{
     const value=await original(...args);
     if(String(args[0]).endsWith('/formal-final/candidate-checkout/node_modules'))throw Error('unsafe_workspace_entry');
     return value;
   });
   syncBuiltinESMExports();t.after(()=>{stop.mock.restore();syncBuiltinESMExports();});
 }
 const resumePage=join(f.root,'resume-page');
 let observing:QueueFormalRoundHost|undefined;
 let remote:Awaited<ReturnType<typeof import('../events/source-fixture.js')['sourceFixture']>>|undefined;
 if(slow){
   const {sourceFixture}=await import('../events/source-fixture.js');
   const {sourceTick}=await import('../../src/event-tick.js');
   remote=await sourceFixture(t,f.live.candidate.repository,true);
   const {H,B,target,repository}=f.live.candidate,{issue}=f.live;
   await remote.change({H,B,target,related:{['repos/'+repository+'/issues/'+issue.number]:{
     number:issue.number,body:issue.body,html_url:issue.url
   }}});
   f.q.events().configure(Buffer.from(canonical({...remote.profile,pollIntervalMs:60000})));
   await sourceTick(f.store);
 }
 const history=join(f.root,'page-history.json');
 const model='gemini-4-neon',repository=f.live.candidate.repository;
 const promptBudget=2000;
 if(permission==='owner-waits'||mode===null){
   const catalog=JSON.parse(await readFile(f.catalog,'utf8')),ref=catalog.entries[0].config;
   const config=JSON.parse(await readFile(ref.path,'utf8'));
   config.timeoutMs=mode===null?45*60_000:promptBudget;
   if(mode===null)config.reviewIdleTimeoutMs=15*60_000;
   const bytes=canonical(config);
   await writeFile(ref.path,bytes);
   ref.sha256=hash(bytes);
   await writeFile(f.catalog,canonical(catalog));
 }
 const original=await readFile(peer.binary,'utf8');
 const marker="envelope=JSON.parse(responseKind==='message'?input:input.slice(input.lastIndexOf('\\n')+1))";
 assert.ok(original.includes(marker));
 let peerCode=original.replaceAll('fixture/model-a','gemini-4-hydrogen').replaceAll('fixture/model-next',model)
   .replace('agentInfo:{name:tool','agentInfo:{name:"Antigravity ACP Server"')
   .replace('result={sessionId:session,configOptions:options()', 'result={sessionId:session,_meta:{antigravity:{tier:{id:"g1-ultra-lite-tier"}}},configOptions:options()')
   .replace(marker,"context=JSON.parse(input),envelope=JSON.parse(fs.readFileSync(context.taskAndEvidence.originalInput.path,'utf8'))")
   .replace("if(m.method==='session/prompt'){","if(m.method==='session/prompt'){if(!fs.existsSync('.git')||!fs.existsSync('AGENTS.md'))throw Error('fixture_checkout_missing');");
 const rejectedReport='# 原始审查稿\n\n需要返工。';
 if(mode==='non-json')peerCode=peerCode.replace('emit(chunk(outputText));','emit(chunk('+JSON.stringify(rejectedReport)+'));')+
   '\nsetInterval(()=>{},1000);';
 if(mode==='no-final')peerCode=peerCode.replace('emit(chunk(outputText));','{}');
 if(mode==='exchange-no-final')peerCode=peerCode.replace('emit(chunk(outputText));','{if(turn===1)emit(chunk(outputText));}');
 const rejectedJson=JSON.stringify({verdict:'PASS',report:'Missing the bound candidate and coverage.'});
 if(mode==='exchange-schema-invalid'||mode==='exchange-close-timeout')peerCode=peerCode.replace('emit(chunk(outputText));',
   'emit(chunk(turn===1?outputText:'+JSON.stringify(rejectedJson)+'));');
 if(mode==='exchange-close-timeout')peerCode=peerCode.replace('if(!m.method)return;let result={};',
   "if(!m.method||m.method==='session/close')return;let result={};")+'\nsetInterval(()=>{},1000);';
 const refusalMessage='The original Antigravity refusal.';
 if(mode==='refusal'||mode==='large-refusal')peerCode=peerCode.replace('emit(chunk(outputText));','emit(chunk('+JSON.stringify(refusalMessage)+'));')
   .replace("result={stopReason:mode==='cancelled'?'cancelled':'end_turn'};","result={stopReason:'refusal'};");
 if(mode==='large-refusal')peerCode=peerCode.replace("if(m.method==='session/prompt'){",
    "if(m.method==='session/prompt'){process.stderr.write('x'.repeat(17*1024*1024));");
 if(mode===null||mode==='expired-after-initial')peerCode+='\nsetInterval(()=>{},1000);';
 if(mode==='expired-after-initial'){
   const refresh=QueueFormalRoundHost.prototype.refresh;
   t.mock.method(QueueFormalRoundHost.prototype,'refresh',async function(this:QueueFormalRoundHost,...args:Parameters<typeof refresh>){
     if(args[0]?.key.endsWith('/correctness-exchange'))throw Error('owner_authorization_expired');
     return refresh.apply(this,args);
   });
 }
 if(unsent||primaryPermission||latePage){
   const grant=await f.owner.adopt({kind:'delegate',adoption:f.owner.scope.sha,roles:['implementer'],
     targets:[],actions:['implement','test'],paths:[],projectFiles:true,resourceRefs:[],
     expiresAt:new Date(Date.now()+3600000).toISOString()});
   const catalog=JSON.parse(await readFile(f.catalog,'utf8')),entry=catalog.entries[0];
   entry.repair.allowedPaths=[];
   entry.authorization.implement=grant.sha;
   entry.authorization.test=grant.sha;
   await writeFile(f.catalog,canonical(catalog));
   const executable=f.n.config.codexExecutable;
   let code=(await readFile(executable,'utf8')).replace('context.candidate??=context.material.candidate;',
     'context=context.taskAndEvidence??context;context.candidate??=context.material.candidate;')
     .replace('thread={id,sessionId:id,cwd:m.params.cwd,','thread={id,sessionId:id,cwd:m.params.cwd,ephemeral:false,');
   if(retryPrimary){
     const prefix="if(m.method==='thread/start'){",marker=JSON.stringify(join(f.root,'notified'));
     assert.ok(code.includes(prefix));
     code=code.replace(prefix,prefix+`if(!fs.existsSync(${marker})){
       fs.writeFileSync(${marker},'first');
       emit({method:'skills/changed',params:${mode==='unsent-primary-retry-notice'?"{unexpected:true}":"{}"},emittedAtMs:Date.now()});
     }`);
   }
   if(primaryPermission){
     const marker="const finish=(report)=>{";
     assert.ok(code.includes(marker)&&code.includes("approvalPolicy:'never'"));
     code=code.replace("approvalPolicy:'never'","approvalPolicy:'on-request'")
       .replace(marker,`let pendingReview,approved=false;
 const finish=(report)=>{
  if(turn===1&&!approved){
   pendingReview=report;
   emit({id:'primary-command',method:'item/commandExecution/requestApproval',
    params:{threadId:thread.id,turnId:current,itemId:'fixture-review-command',command:'git status --short',cwd:thread.cwd}});
   emit({method:'thread/status/changed',params:{threadId:thread.id,status:{type:'active',activeFlags:['waitingOnApproval']}}});
   return;
  }
 `)
       .replace("if(!('id'in m))return;let result={};",`if(!m.method&&m.id==='primary-command'){
  if(m.result?.decision!=='accept'||!pendingReview)throw Error('wrong_primary_command_decision');
  approved=true;emit({method:'thread/status/changed',params:{threadId:thread.id,status:{type:'active',activeFlags:[]}}});
  const item={id:'fixture-review-command',type:'commandExecution',command:'git status --short'};
  emit({method:'item/started',params:{threadId:thread.id,turnId:current,item:{...item,status:'inProgress'}}});
  emit({method:'item/completed',params:{threadId:thread.id,turnId:current,completedAtMs:Date.now(),item:{...item,status:'completed',exitCode:0}}});
  finish(pendingReview);pendingReview=null;return;
 }
 if(!('id'in m))return;let result={};`);
   }
   if(coldPage){
     peerCode=peerCode.replace('sessionCapabilities:{close:{}}','sessionCapabilities:{close:{},resume:{},load:{}}')
       .replace("if(m.method==='session/new'&&mode==='auth-required')",`if(m.method==='session/load'||m.method==='session/resume'){
         const dir='../round-1-impact-initial/';
         const original=JSON.parse(fs.readFileSync(dir+'session.json','utf8'));session=original.sessionId;
         if(m.params.sessionId!==session)throw Error('not_original_session');
         if(m.method==='session/load'){
           if(fs.existsSync('fixture-logged-out')){
             emit({id:m.id,error:{code:-32000,message:'Authentication required'}});return;
           }
           const frames=file=>fs.readFileSync(dir+file+'.ndjson','utf8').trim().split(String.fromCharCode(10)).map(line=>JSON.parse(line));
           const prompt=frames('stdin').find(x=>x.method==='session/prompt');
           emit({method:'session/update',params:{sessionId:session,update:{sessionUpdate:'user_message_chunk',content:prompt.params.prompt[0]}}});
           for(const row of frames('stdout'))if(row.params?.update?.sessionUpdate==='agent_message_chunk'){
             if(${mode==='cold-peer-changed'})row.params.update.content.text+='!';
             emit(row);
           }
           for(let segment=1;segment<=${writerConflict?4:peerVerification?3:2};segment++){
             const next=dir.slice(0,-1)+'-continued'.repeat(segment)+'/';
             if(!fs.existsSync(next+'stdin.ndjson'))continue;
             const read=file=>fs.readFileSync(next+file+'.ndjson','utf8').trim().split(String.fromCharCode(10)).map(line=>JSON.parse(line));
             if(${peerVerification}){
               const prompts=read('stdin').filter(x=>x.method==='session/prompt');
               const replies=read('stdout').filter(x=>x.params?.update?.sessionUpdate==='agent_message_chunk');
               if(segment===3&&(prompts.length!==3||replies.length!==2))throw Error('unexpected_verification_prefix');
               for(const [i,p] of prompts.entries()){
                 emit({method:'session/update',params:{sessionId:session,update:{sessionUpdate:'user_message_chunk',content:p.params.prompt[0]}}});
                 if(replies[i])emit(replies[i]);
               }
               if(segment===3){
                 const call=JSON.parse(fs.readFileSync(${JSON.stringify(history+'.peer-check')},'utf8'));
                 if(${mode==='cold-verification-peer-mismatch-split'})call.rawInput.Path+='-changed';
                 emit({method:'session/update',params:{sessionId:session,update:{...call,status:'failed'}}});
               }
               continue;
             }
             for(const p of read('stdin').filter(x=>x.method==='session/prompt'))
               emit({method:'session/update',params:{sessionId:session,update:{sessionUpdate:'user_message_chunk',content:p.params.prompt[0]}}});
             for(const row of read('stdout'))if(row.params?.update?.sessionUpdate==='agent_message_chunk')emit(row);
           }
           result={};
         }else{turn=1;result=original;}
       }if(m.method==='session/new'&&mode==='auth-required')`);
   }
   if(peerVerification){
     // The peer's third resumed transport completed both independent parts.
     // The next prompt was cancelled before a one-time read was answered.
     const path=history+'.peer-check';
     peerCode=peerCode.replace('agentCapabilities:{sessionCapabilities:', 'agentCapabilities:{loadSession:true,sessionCapabilities:')
       .replace("if(mode==='partial')return;",`if(context.taskAndEvidence.phase==='impact-1'){
         if(fs.existsSync(${JSON.stringify(path)}))throw Error('duplicate_original_peer_verification');
         const Path=context.taskAndEvidence.originalInput.path,args={Path,StartLine:1,EndLine:100};
         const call={sessionUpdate:'tool_call',toolCallId:'cancelled-read',name:'read_file',kind:'read',
           args,rawInput:args,title:'File ../round-1-impact-1/agy-review-input.json',locations:[{path:Path}],status:'pending'};
         const update=event=>emit({method:'session/update',params:{sessionId:session,update:event}});
         update({...call,status:'in_progress'});
         update({...call,sessionUpdate:'tool_call_update'});
         emit({method:'session/request_permission',id:'pending-read',params:{sessionId:session,toolCall:call,
           options:[{optionId:'allow',kind:'allow_once'},{optionId:'deny',kind:'reject_once'}]}});
         fs.writeFileSync(${JSON.stringify(path)},JSON.stringify(call));globalThis.incomplete=m.id;return;
       }`)
       .replace('if(!m.method)return;',`if(m.method==='session/close'&&globalThis.incomplete){
         emit({id:m.id,result:{}});emit({id:globalThis.incomplete,result:{stopReason:'cancelled'}});return;
       }if(!m.method)return;`);
   }
   if(peerCancelled){
     const path=history+'.peer-cancel';
     peerCode=peerCode.replace('agentCapabilities:{sessionCapabilities:', 'agentCapabilities:{loadSession:true,sessionCapabilities:')
       .replace("if(mode==='partial')return;",`if(envelope.phase==='fixed-review-material'&&!fs.existsSync(${JSON.stringify(path)})){
         const call={sessionUpdate:'tool_call',toolCallId:'cancelled-command',kind:'execute',status:'pending',rawInput:{CommandLine:'git status --short'}};
         emit({method:'session/update',params:{sessionId:session,update:call}});
         emit({method:'session/request_permission',id:'pending-1',params:{sessionId:session,toolCall:call,
           options:[{optionId:'allow',kind:'allow_once'},{optionId:'deny',kind:'reject_once'}]}});
         fs.writeFileSync(${JSON.stringify(path)},JSON.stringify(call));globalThis.incomplete=m.id;return;
       }`)
       .replace('if(!m.method)return;',`if(m.method==='session/close'&&globalThis.incomplete){
         emit({id:m.id,result:{}});emit({id:globalThis.incomplete,result:{stopReason:'cancelled'}});return;
       }if(!m.method)return;`)
       .replace('for(const row of read(\'stdout\'))if(row.params?.update?.sessionUpdate===\'agent_message_chunk\')emit(row);',`
       if(fs.existsSync(${JSON.stringify(path)})){
         const call=JSON.parse(fs.readFileSync(${JSON.stringify(path)},'utf8'));
         if(${mode==='cold-peer-page-mismatch'})call.rawInput.CommandLine='other';
         emit({method:'session/update',params:{sessionId:session,update:{...call,
           status:${mode==='cold-peer-page-active'?"'in_progress'":"'failed'"},rawOutput:{output:''}}}});
       }`);
     const observe=QueueFormalRoundHost.prototype.observeReview;
     t.mock.method(QueueFormalRoundHost.prototype,'observeReview',function(this:QueueFormalRoundHost,stage:Parameters<typeof observe>[0]){
       if(existsSync(path)&&!existsSync(path+'.noticed')){
         writeFileSync(path+'.noticed','expired');throw Error('fresh_provider_owner_observation_required');
       }
       return observe.call(this,stage);
     });
   }
   if(firstInterrupted){
     // The last command was started but its terminal never reached the local
     // stream. The lookup and both history reads must independently agree.
     code=code.replace("if(m.method==='thread/start')",`if(['thread/read','thread/resume'].includes(m.method)){
       const base='../../round-1-correctness-initial/',get=file=>JSON.parse(fs.readFileSync(base+file+'.json','utf8'));
       const saved=get('thread'),binding=get('binding'),inputs=get('inputs');
       thread=saved.thread;turn=1;
       const turnId=binding.turnIds[0],item=JSON.parse(fs.readFileSync(${JSON.stringify(history)},'utf8'));
       const prior={id:turnId,status:'interrupted',items:[
         {type:'userMessage',content:[{type:'text',text:${mode==='cold-initial-other'?"'other input'":"inputs[0].input"}}]},
         {...item,status:${mode==='cold-initial-active'?"'inProgress'":"'failed'"},exitCode:-1}]};
       const turns=[prior];
       if(${multipleStarts}&&fs.existsSync(${JSON.stringify(history+'.twice')})){
         const read=name=>JSON.parse(fs.readFileSync(base.slice(0,-1)+'-continued/'+name+'.json','utf8'));
         const id=read('binding').turnIds[0];turn++;
         turns.push({id,status:'interrupted',items:[{type:'userMessage',content:[
            {type:'text',text:${mode==='cold-initial-repeated-changed'?"'changed'":"read('inputs')[0].input"}}]}]});
       }
       if(${pageDeadline}&&fs.existsSync(${JSON.stringify(history+'.late')})){
         const read=name=>JSON.parse(fs.readFileSync(base.slice(0,-1)+'-continued/'+name+'.json','utf8'));
         const ids=read('binding').turnIds,inputs=read('inputs');
         for(const [i,id] of ids.entries()){
           const last=i===ids.length-1;turn++;
           const items=[{type:'userMessage',content:[{type:'text',text:inputs[i].input}]}];
           if(!last)items.push({type:'agentMessage',phase:'final_answer',text:read('turn-'+(i+1)+'-final').final.text});
           turns.push({id,status:last?${mode==='cold-initial-deadline-changed'?"'completed'":"'interrupted'"}:'completed',items});
         }
       }
       emit({id:m.id,result:m.method==='thread/resume'?saved:{thread:{...thread,turns,status:{type:'idle'}}}});return;
     }if(m.method==='thread/start')`)
     .replace("if(mode==='host-unavailable'&&turn===1)",`if(turn===1){
       const item={type:'commandExecution',command:'git status --short',id:'first-command',status:'inProgress'};
       emit({method:'item/started',params:{threadId:thread.id,turnId:current,item}});
       fs.writeFileSync(${JSON.stringify(history)},JSON.stringify(item));return;
     }
     if(turn===2&&context.phase!=='continue-interrupted-initial')throw Error('repeated_initial');
     if(${multipleStarts}&&turn===2){fs.writeFileSync(${JSON.stringify(history+'.twice')},current);return;}
     if(${multipleStarts}&&turn===3&&(context.phase!=='continue-interrupted-initial'||
        context.previousTurnId!==fs.readFileSync(${JSON.stringify(history+'.twice')},'utf8')))throw Error('repeated_initial');
     if(${mode==='cold-initial-refused'}&&turn===2){
       emit({method:'turn/completed',params:{threadId:thread.id,turn:{id:current,status:'failed',
         error:{codexErrorInfo:'cyberPolicy',message:'First resumed turn refused.'}}}});return;
     }
     if(${pageDeadline}&&turn===4){fs.writeFileSync(${JSON.stringify(history+'.late')},current);return;}
     if(${pageDeadline}&&turn===5&&context.phase!=='continue-interrupted-material')throw Error('repeated_page');
     if(mode==='host-unavailable'&&turn===1)`);
     const observe=QueueFormalRoundHost.prototype.observeReview;let paused=false;
     t.mock.method(QueueFormalRoundHost.prototype,'observeReview',function(this:QueueFormalRoundHost,stage:Parameters<typeof observe>[0]){
       if(!paused&&existsSync(history)){paused=true;throw Error('fresh_provider_owner_observation_required');}
       if(multipleStarts&&existsSync(history+'.twice')&&!existsSync(history+'.twice-stopped')){
         writeFileSync(history+'.twice-stopped','timeout');throw Error('fresh_provider_owner_observation_required');
       }
       if(pageDeadline&&existsSync(history+'.late')&&!existsSync(history+'.observed')){
         writeFileSync(history+'.observed','timeout');throw Error('executor_wait_timeout');
       }
       return observe.call(this,stage);
     });
   }else if(coldPage){
     const limitHistory=history+'.exchange',factHistory=history+'.verification',fixHistory=history+'.fix';
     if(failedFixAccount){
       const marker="if(m.method==='account/read')result={account:{type:'chatgpt'}};";
       assert.ok(code.includes(marker));
       code=code.replace(marker,`if(m.method==='account/read'&&fs.existsSync(${JSON.stringify(fixHistory+'.again')})&&
          !fs.existsSync(${JSON.stringify(fixHistory+'.account')})){
         fs.writeFileSync(${JSON.stringify(fixHistory+'.account')},'offline routing failure',{flag:'wx'});
         emit({error:{code:-32603,message:'workspace routing discovery failed'},id:m.id});return;
       }${marker}`);
     }
     if(mixed){
       peerCode=peerCode.replace("verdict:'PASS',report:'Independent fixture full review',findings:[],coverageGaps:[]",
         "verdict:envelope.phase==='initial-report-exchange'?'REWORK_REQUIRED':'PASS',report:'Independent fixture full review',findings:envelope.phase==='initial-report-exchange'?[{id:'fixed',priority:1,description:'fix value',evidence:['sample.js']},{id:'blocked',priority:1,description:'missing caller details',evidence:['test.mjs']}]:[],coverageGaps:envelope.phase==='initial-report-exchange'?['missing live receipt']:[]");
       if(fullTest)peerCode=peerCode.replace("coverageGaps:envelope.phase==='initial-report-exchange'?['missing live receipt']:[]","coverageGaps:[]");
       code=code.replace("if(mode==='host-unavailable'&&turn===1)",`if(context.stage==='repair-scope'){
         if(fs.existsSync('.git/tongxu-writer.json'))throw Error('writer_before_dependency_check');
         finish({candidateH:context.material.candidate.H,batchSha256:context.batch.sha256,items:context.basis.eligible.map(id=>({
           id,independent:id==='impact:fixed'&&${mode!=='cold-mixed-dependent'},basis:'Local test or awaits the missing receipt',evidence:['sample.js']
         }))});return;
       }
       const interruptFix=(path,id,command)=>{
         const step={id,type:'commandExecution',command,cwd:thread.cwd};
         emit({method:'item/started',params:{threadId:thread.id,turnId:current,item:{...step,status:'inProgress'}}});
         const item={...step,status:'completed',exitCode:0};
         emit({method:'item/completed',params:{threadId:thread.id,turnId:current,completedAtMs:Date.now(),item}});
         fs.writeFileSync(path,JSON.stringify({id:current,item,H:context.candidate.H}),{flag:'wx'});
       };
       if(context.stage==='authorized-repair'){
         if(!fs.existsSync('.git/tongxu-writer.json')||(${fullTest}?!!context.repairScope:context.repairScope.publication!==false||
            context.repairScope.selected.join(',')!=='impact:fixed'||!context.repairScope.withheld.includes('impact:blocked')))
           throw Error('missing local scope');
         fs.appendFileSync('sample.js','// independent fix');
         if(${interruptedFix})return interruptFix(${JSON.stringify(fixHistory)},'repair-command','git status --short');
         finish({candidateH:context.candidate.H,decision:'repaired',report:'local review fix'});return;
       }
       if(${interruptedFix}&&context.stage==='continue-interrupted-repair'){
         const path=${JSON.stringify(fixHistory)},again=fs.existsSync(path+'.again');
         const prior=JSON.parse(fs.readFileSync(again?path+'.again':path,'utf8'));
         const expected='// independent fix'+(again?' and resumed once':'');
         if(!fs.existsSync('.git/tongxu-writer.json')||!fs.readFileSync('sample.js','utf8').endsWith(expected)||
            context.previousTurnId!==prior.id||context.candidate.H!==prior.H)
           throw Error('missing original write');
         if(${repeatFixGap}&&!again){
           fs.appendFileSync('sample.js',' and resumed once');
           return interruptFix(path+'.again','second-repair-command','git diff -- sample.js');
         }
         fs.appendFileSync('sample.js',' and completed');
         finish({candidateH:prior.H,decision:'repaired',report:'completed the retained repair'});return;
       }
       if(mode==='host-unavailable'&&turn===1)`);
     }
     if(closedExchange)t.mock.method(LiveProcess.prototype,'useFormalReviewOutput',function(this:LiveProcess){
       if(!this.directory.endsWith('initial-continued-continued'))this.useImplementationOutput();
     });
     code=code.replace("if(m.method==='thread/start')",`if(['thread/read','thread/resume'].includes(m.method)){
       const base='../../round-1-correctness-initial/',get=file=>JSON.parse(fs.readFileSync(base+file+'.json','utf8'));
       const saved=get('thread'),binding=get('binding'),inputs=get('inputs');
       thread=saved.thread;turn=binding.turnIds.length;
       const turns=binding.turnIds.map((id,i)=>({id,status:'completed',items:[
        {type:'userMessage',content:[{type:'text',text:inputs[i].input}]},
        {type:'agentMessage',phase:'final_answer',text:${mode==='cold-primary-changed'?"'different'":"get('turn-'+(i+1)+'-final').final.text"}}]}));
       if(fs.existsSync(${JSON.stringify(history)})){
         const previous=JSON.parse(fs.readFileSync(${JSON.stringify(history)},'utf8'));turn++;
         turns.push({id:previous.id,status:${mode==='cold-terminal-changed'?"'completed'":"'interrupted'"},items:[
           {type:'userMessage',content:previous.content},{...previous.item,status:${mode==='cold-command-busy'?"'inProgress'":"'failed'"},exitCode:-1}]});
       }
       if(fs.existsSync(${JSON.stringify(limitHistory)})){
         const file=base.slice(0,-1)+'-continued-continued/',json=n=>JSON.parse(fs.readFileSync(file+n+'.json','utf8'));
         const values=json('inputs'),ids=json('binding').turnIds;
         for(const [i,id] of ids.entries()){
           const last=i===ids.length-1;turn++;
           turns.push({id,status:last?'interrupted':'completed',items:[
             {type:'userMessage',content:[{type:'text',text:values[i].input}]},
             {type:'agentMessage',phase:'final_answer',text:last?${mode==='cold-output-changed'?"'altered'":"'original draft'"}:json('turn-'+(i+1)+'-final').final.text}
           ]});
         }
       }
       if(${resumeMixed||peerCancelled}&&fs.existsSync(base.slice(0,-1)+'-continued/completed.json')){
         const file=base.slice(0,-1)+'-continued/',json=n=>JSON.parse(fs.readFileSync(file+n+'.json','utf8'));
         for(const [i,id] of json('binding').turnIds.entries()){
           turn++;
           turns.push({id,status:'completed',items:[{type:'userMessage',content:[{type:'text',text:json('inputs')[i].input}]},
             {type:'agentMessage',phase:'final_answer',text:json('turn-'+(i+1)+'-final').final.text}]});
         }
       }
       if(fs.existsSync(${JSON.stringify(factHistory)})){
         const file=base.slice(0,-1)+'-continued-continued-continued/',json=n=>JSON.parse(fs.readFileSync(file+n+'.json','utf8'));
         const values=json('inputs'),ids=json('binding').turnIds;
         for(const [i,id] of ids.entries()){
           const last=i===ids.length-1;turn++;
           const items=[{type:'userMessage',content:[{type:'text',text:values[i].input}]}];
           if(!last)items.push({type:'agentMessage',phase:'final_answer',text:json('turn-'+(i+1)+'-final').final.text});
           turns.push({id,status:last?${mode==='cold-verification-changed'?"'completed'":"'interrupted'"}:'completed',items});
         }
       }
       if(${peerVerification}&&fs.existsSync(${JSON.stringify(history+'.peer-check')})){
         const conflict=${JSON.stringify(history+'.writer-conflict')};
         const rejected=${repeatedWriter}&&fs.existsSync(conflict)?conflict+'.again':conflict;
         if(${writerConflict}&&m.method==='thread/resume'&&!fs.existsSync(rejected)){
           fs.writeFileSync(rejected,m.params.threadId,{flag:'wx'});
           emit({id:m.id,error:{code:-32600,message:'thread '+m.params.threadId+' already has an active writer'}});return;
         }
         const file=base.slice(0,-1)+'-continued-continued-continued-continued/',json=n=>JSON.parse(fs.readFileSync(file+n+'.json','utf8'));
         for(const [i,id] of json('binding').turnIds.entries()){
           turn++;
           turns.push({id,status:'completed',items:[{type:'userMessage',content:[{type:'text',text:json('inputs')[i].input}]},
             {type:'agentMessage',phase:'final_answer',text:json('turn-'+(i+1)+'-final').final.text}]});
         }
       }
       if(${interruptedFix}&&fs.existsSync(${JSON.stringify(fixHistory)})){
         const path=${JSON.stringify(fixHistory)},segments=fs.existsSync(path+'.again')?[path,path+'.again']:[path];
         for(const [index,marker] of segments.entries()){
           const prior=JSON.parse(fs.readFileSync(marker,'utf8'));
           const file=base.slice(0,-1)+'-continued'.repeat(6+index)+'/',json=n=>JSON.parse(fs.readFileSync(file+n+'.json','utf8'));
           const inputs=json('inputs'),ids=json('binding').turnIds;
           if(ids.length!==(index?1:2)||ids.at(-1)!==prior.id)throw Error('missing original scope or fix');
           // Change the oldest command only on the last attempted resumption.
           if(${changedFixCommand}&&!index&&segments.length===${repeatFixGap?2:1})prior.item.exitCode=1;
           for(const [i,id] of ids.entries()){
             turn++;
             turns.push({id,status:id===prior.id?'interrupted':'completed',items:[
               {type:'userMessage',content:[{type:'text',text:inputs[i].input}]},
               id===prior.id?prior.item:{type:'agentMessage',phase:'final_answer',text:json('turn-1-final').final.text}
             ]});
           }
         }
       }
       emit({id:m.id,result:m.method==='thread/resume'?saved:{thread:{...thread,turns,status:{type:'idle'}}}});return;
     }if(m.method==='thread/start')`);
     if(closedDuringPage){
       code=code.replace("if(mode==='host-unavailable'&&turn===1)",`if(turn===3){
          const item={type:'commandExecution',command:'git status',id:'command-1',status:'inProgress'};
          emit({method:'item/started',params:{threadId:thread.id,turnId:current,item}});
          fs.writeFileSync(${JSON.stringify(history)},JSON.stringify({id:current,content:m.params.input,item}));return;
         }
         if(turn===4&&context.phase!=='continue-interrupted-material')throw Error('duplicate_page');
         if(mode==='host-unavailable'&&turn===1)`);
       const observe=QueueFormalRoundHost.prototype.observeReview;
       let closed=false;
       t.mock.method(QueueFormalRoundHost.prototype,'observeReview',function(this:QueueFormalRoundHost,stage:Parameters<typeof observe>[0]){
         if(!closed&&existsSync(history)){closed=true;throw Error('formal_controller_closing');}
         if(interruptedFix&&stage.role==='fix')for(const marker of [fixHistory,fixHistory+'.again']){
           if(!existsSync(marker)||existsSync(marker+'.observed'))continue;
           writeFileSync(marker+'.observed','source unavailable');
           throw Error(marker===fixHistory?'formal_candidate_no_longer_current':'authority_current_candidate_or_scope_mismatch');
         }
         if(peerVerification&&stage.key.endsWith('/impact-1')&&existsSync(history+'.peer-check')&&!existsSync(history+'.peer-failed')){
           writeFileSync(history+'.peer-failed','expired');throw Error('fresh_provider_owner_observation_required');
         }
         if(interruptedFact&&existsSync(factHistory)&&stage.key.endsWith(interruptedKey)&&!existsSync(factHistory+'.observed')){
            writeFileSync(factHistory+'.observed','expired');throw Error('fresh_provider_owner_observation_required');
         }
         return observe.call(this,stage);
       });
     }
     if(interruptedFact){
       if(!peerFix)peerCode=peerCode.replace("verdict:'PASS',report:'Independent fixture full review',findings:[]",
         "verdict:envelope.phase==='initial-report-exchange'?'REWORK_REQUIRED':'PASS',report:'Independent fixture full review',findings:envelope.phase==='initial-report-exchange'?[{id:'peer-1',priority:1,description:'Inspect the fixture caller',evidence:['test.mjs']}]:[]")
         .replace("decision:'confirmed',report:'Fixture confirms the finding'","decision:'refuted',report:'Fixture disproves the finding'");
       code=code.replace("if(mode==='host-unavailable'&&turn===1)",`if(m.params.outputSchema.properties.assessments){
         const prior=${JSON.stringify(factHistory)};
         if(!fs.existsSync(prior)&&(!${split}||context.verificationPart?.index===2)){
           if(${mode==='cold-verification-fragment'||mode==='cold-verification-json'}){
             const item={id:'unfinished',type:'agentMessage',phase:'final_answer',text:''};
             emit({method:'item/started',params:{threadId:thread.id,turnId:current,item}});
             emit({method:'item/agentMessage/delta',params:{threadId:thread.id,turnId:current,itemId:item.id,
               delta:${mode==='cold-verification-json'?"'{}'":"'{'"}}});
           }
           fs.writeFileSync(prior,JSON.stringify(context.batch));return;
         }
         if(context.phase==='continue-interrupted-verification'){
           if(context.batch)throw Error('duplicate_batch');
           context.batch=JSON.parse(fs.readFileSync(prior));
           if(context.batch.sha256!==context.batchSha256)throw Error('wrong_batch');
         }else if(!context.other&&fs.existsSync(prior))throw Error('duplicate_verification_input');
         finish({candidateH:context.material.candidate.H,batchSha256:context.batch.sha256,report:'Same session checked',
           assessments:context.batch.findings.map(f=>({id:f.id,decision:${peerFix?"'confirmed'":"'refuted'"},report:'checked',evidence:['test.mjs']}))});
         return;
       }if(mode==='host-unavailable'&&turn===1)`);
     }
     if(split){
       // Initial, material and exchange reports retain 50 distinct gaps across a
       // 40-item part and a second part. Duplicate page gaps count only once.
       peerCode=peerCode.replace("verdict:envelope.phase==='initial-report-exchange'?'REWORK_REQUIRED':'PASS'","verdict:envelope.phase==='conclude-unchanged-candidate'?'PASS':'REWORK_REQUIRED'")
         .replace(mixed?"coverageGaps:envelope.phase==='initial-report-exchange'?['missing live receipt']:[]":"coverageGaps:[]",
           "coverageGaps:envelope.phase==='conclude-unchanged-candidate'?[]:Array.from({length:envelope.phase==='initial-report-exchange'?10:20},(_,i)=>envelope.phase+' missing evidence '+i)");
     }
     if(closedExchange||mode==='cold-large-output'){
       code=code.replace("if(mode==='host-unavailable'&&turn===1)",`if(context.phase==='initial-report-exchange'){
         if(${closedExchange}){
           process.on('SIGTERM',()=>process.exit(0));
           const item={id:'review-result',type:'agentMessage',phase:'final_answer',text:''};
           emit({method:'item/started',params:{threadId:thread.id,turnId:current,item}});
           emit({method:'item/agentMessage/delta',params:{threadId:thread.id,turnId:current,itemId:item.id,delta:'original draft'}});
           fs.writeFileSync(${JSON.stringify(limitHistory)},current);
           setTimeout(()=>process.stderr.write(Buffer.alloc(17*1024*1024,'x')),75);return;
         }
         for(let i=0;i<300;i++)emit({method:'account/rateLimits/updated',params:{note:'x'.repeat(60000)}});
       }if(mode==='host-unavailable'&&turn===1)`);
     }
     const live=QueueFormalRoundHost.prototype.refreshReviewInput;
     t.mock.method(QueueFormalRoundHost.prototype,'refreshReviewInput',async function(this:QueueFormalRoundHost,stage:Parameters<typeof live>[0]){
       if(stage.key.endsWith('/correctness-material-2')&&readFailures++===0)throw Error('formal_live_source_incomplete');
       return live.call(this,stage);
     });
   }
   if(latePage&&!beforePage){
     const file=JSON.stringify(history),original=QueueFormalRoundHost.prototype.effect;
     code=code.replace("if(m.method==='thread/start')",`if(m.method==='thread/read'){
       emit({id:m.id,result:{thread:JSON.parse(fs.readFileSync(${file},'utf8'))}});return;
     }if(m.method==='thread/start')`)
     .replace("if(mode==='host-unavailable'&&turn===1)",`if(turn===3){
       const turns=[1,2,3].map(i=>({id:'fixture-turn-'+i,status:i===3?'inProgress':'completed',items:[]}));
       fs.writeFileSync(${file},JSON.stringify({...thread,status:{type:'notLoaded'},turns}));return;
     }if(mode==='host-unavailable'&&turn===1)`)
     .replace("rl.on('line',","rl.on('close',()=>process.exit(0));rl.on('line',");
     if(invalidBatch)code=code.replace('if(turn===3){','if(false){').replace('assessments:context.batch.findings.map(f=>({id:f.id,',"assessments:context.batch.findings.map((f,i)=>({id:i?f.id:'correctness:wrong',");
     else if(deniedPage)code=code.replace('if(turn===3){',`if(${mode==='exchange-refused'?"context.phase==='initial-report-exchange'":mode==='fact-refused'?"context.batch":"turn===3"}){
       const item={id:'read-project',type:'commandExecution',status:'inProgress',command:'git status'};
       emit({method:'item/started',params:{threadId:thread.id,turnId:current,item}});
       if(${mode!=='page-active'})emit({method:'item/completed',params:{threadId:thread.id,turnId:current,completedAtMs:Date.now(),
        item:{...item,status:'completed',exitCode:0}}});
       emit({method:'turn/completed',params:{threadId:thread.id,turn:{id:current,status:'failed',
         error:{codexErrorInfo:'cyberPolicy',message:'The original material refusal.'}}}});
       return;`);
     if(invalidBatch||mode==='fact-refused')code=code.replace(/problem=!refutation[^;]+;/,"problem=turn===1;");
     if(mode==='large-refusal')code=code.replace('if(turn===3){','if(false){');
     if(slow){
       code=code.replace('if(turn===3){','if(false&&turn===3){').replace(/finishReview=r=>[^;]+;/,
         'finishReview=r=>{if(turn!==3)return finish(r);fs.writeFileSync('+file+',current);const resume=()=>{if(fs.existsSync('+JSON.stringify(resumePage)+'))finish(r);else setTimeout(resume,10);};resume();};');
     }
     t.mock.method(QueueFormalRoundHost.prototype,'effect',function(this:QueueFormalRoundHost,...args:Parameters<typeof original>){
       if(slow)observing=this;
       if(!slow&&args[0].key.endsWith('correctness-material-2')&&existsSync(history))throw Error('authority_current_candidate_or_scope_mismatch');
       return original.apply(this,args);
     });
   }
   if(primaryDenied)code=code.replace("if(mode==='host-unavailable'&&turn===1)",`if(context.phase==='initial-report-exchange'){
     emit({method:'turn/completed',params:{threadId:thread.id,turn:{id:current,status:'failed',
       error:{codexErrorInfo:'cyberPolicy',message:'Original resumed refusal.'}}}});return;
   }if(mode==='host-unavailable'&&turn===1)`);
   if(primaryInvalid)code=code.replace("if(mode==='host-unavailable'&&turn===1)",`if(context.phase==='initial-report-exchange'){
     finish(${rejectedJson});return;
   }if(mode==='host-unavailable'&&turn===1)`);
   if(lateOutcome&&!primaryDenied&&!primaryInvalid)peerCode=peerCode.replace("if(mode==='after-terminal-text'){",`
     if(context.taskAndEvidence.phase==='${peerInvalid?'initial-report-exchange':'continue-interrupted-material'}'){
       emit(chunk(${JSON.stringify(peerInvalid?rejectedJson:refusalMessage)}));
       emit({id:m.id,result:{stopReason:'${peerInvalid?'end_turn':'refusal'}'}});return;
     }if(mode==='after-terminal-text'){`);
   await writeFile(executable,code);
   const register=FormalReviews.prototype.register,refresh=QueueFormalRoundHost.prototype.refresh;
   t.mock.method(FormalReviews.prototype,'register',function(this:FormalReviews,...args:Parameters<typeof register>){
     args[2]={...args[2],nativePrimaryWorkspace:{},...(latePage?{nativePrimaryLocalEvidence:'batched' as const}:{}),...(mixed||split?{verifyReviewCoverage:true}:{}),project:{...args[2].project,nativeWorkingTree:true}};
     // The interrupted review used the original full verification protocol.
     if(peerVerification){delete args[2].carryAgreedGaps;delete args[2].focusedVerification;delete args[2].stagedAcceptance;}
     return register.apply(this,args);
   });
   t.mock.method(QueueFormalRoundHost.prototype,'refresh',async function(this:QueueFormalRoundHost,...args:Parameters<typeof refresh>){
     if(mode==='gap-before-page'&&args[0]?.key.endsWith('/correctness-material-2')&&readFailures++===0)
       throw Error('formal_live_source_incomplete');
     if(mode==='unsent-peer'&&args[0]?.key.endsWith('/impact-initial'))throw Error('source_tick_controller_active');
     if(unsentPrimary&&args[0]?.key.endsWith('/correctness-initial')&&
        await exists(join(args[0].directory,'thread.json'))&&(!retryPrimary||readFailures++===0))throw Error(unsentReason);
     if(mode==='unsent-primary-retry'&&args[0]?.key.endsWith('/correctness-initial')&&readFailures===2){
       readFailures++;
       throw Error('formal_live_source_incomplete');
     }
     return refresh.apply(this,args);
   });
 }
 if(permission)peerCode=peerCode
   .replace("let session=","let waiting;let session=")
   .replace("if(!m.method)return;","if(!m.method){if(waiting&&m.id===waiting.permissionId&&m.result?.outcome?.optionId==='allow'){emit(waiting.chunk);emit({id:waiting.id,result:{stopReason:'end_turn'}});waiting=null;}return;}")
   .replace(" if(!(mode==='unsolicited-between-inputs'&&turn===2))emit(chunk(outputText));",`
 if(turn===1){
  waiting={id:m.id,permissionId:${permission==='same-numeric-id'?'m.id':"'fixture-permission'"},chunk:chunk(outputText)};
  emit({method:'session/request_permission',id:waiting.permissionId,params:{sessionId:session,toolCall:{toolCallId:'fixture-git-status',
   kind:'execute',rawInput:{CommandLine:'git status --short'}},options:[{optionId:'allow',kind:'allow_once'},{optionId:'deny',kind:'reject_once'}]}});
  return;
 }
 if(!(mode==='unsolicited-between-inputs'&&turn===2))emit(chunk(outputText));`);
 await writeFile(peer.binary,peerCode);
 const snapshot:AIPreferenceSnapshot={revision:0,scope:{account:{id:7},repository:{id:1,nodeId:'R_1',fullName:repository}},roles:{
   formal_peer:{tool:'agy',executable:peer.binary,model,effort:'max',resolvedModel:null,settingsRevision:0,
     role:'formal_peer',project:{account:7,repository:1,nodeId:'R_1'},catalogObservedAt:new Date().toISOString()}
 }};
 f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
   undefined,undefined,()=>snapshot);
 const [preview]=await f.controls.state();
 assert.ok(preview&&'nextFormalPeer' in preview&&preview.nextFormalPeer?.company==='Google');
 snapshot.roles.formal_peer!.model='claude-opus-5-5';
 await assert.rejects(f.controls.prepare(f.entry.id,'wrong-model-company'),/formal_peer_selection_invalid/);
 snapshot.roles.formal_peer!.model=model;
 if(mode===null){
  snapshot.nativeExecution='read-only';
  const [blocked]=await f.controls.state();
  assert.ok(blocked&&'blockedReviewMode' in blocked&&blocked.blockedReviewMode==='read-only');
  await assert.rejects(f.controls.prepare(f.entry.id,'restricted-background-entry'),/project_review_native_restriction_unsupported/);
  assert.equal((await f.calls()).length,0);
  assert.equal((await peer.calls()).length,0);
  delete snapshot.nativeExecution;
 }
 // An already sealed review from before scoped fixes became available.
 const priorPolicy=resumeMixed?t.mock.method(QueueFormalRoundHost.prototype,'allowsVerifiedRepair',()=>false):null;
 const prepared=await f.controls.prepare(f.entry.id,'formal-google-original');
 await f.controls.begin(f.entry.id,prepared.operation);
 if(slow&&remote){
   await waitFor(()=>exists(history));
   const storage=f.q.formalReviews(),active=observing!,stage=active.activeStage();
   const original=storage.state(prepared.operation).stages;
   assert.deepEqual(original.map((s:any)=>!!s.returned),[true,true,true,false]);
   const transport=mode==='gap-recovered'||mode==='gap-revoked';
   if(transport){
     // Two failed GETs for both the original adoption and receive grant.
     await writeFile(f.owner.sourcePath,JSON.stringify({transport:'tls'}));
     await assert.rejects(active.renewOwnerSources(),/owner_original_source_unavailable/);
     active.observeReview(stage);
     let effects=0;
     assert.throws(()=>active.effect(stage,()=>effects++),/fresh_exact_owner_source_required/);
     assert.equal(effects,0);
     const expired=Date.now()+300001,clock=t.mock.method(Date,'now',()=>expired);
     try{assert.throws(()=>active.observeReview(stage),/fresh_provider_owner_observation_required/);}
     finally{clock.mock.restore();}
   }
   const validity=Date.parse(f.q.events().status().subjects[0]!.validUntilAt);
   // Exact 12 December timeline. This poll started with 59,302 ms left,
   // its first attempt timed out after 60,426 ms, recovery took 91,597 ms.
   const started=validity-59302;
   const events=f.q.events(),pr=f.live.candidate.pr;
   const poll=events.beginPoll(pr,join(f.store,'source-poll-'+pr+'-'+randomUUID()),true);
   assert.ok(poll.started);
   for(const now of [started+60426,validity+12643,validity+32286]){
     const time=t.mock.method(Date,'now',()=>now);
     try{
       assert.equal(storage.currentSource(f.item).current,false);
       assert.equal(storage.currentSource(f.item).observationPending,true);
       active.observeReview(stage);
       let writes=0;
       assert.throws(()=>active.effect(stage,()=>{writes++;}),/candidate_no_longer_current/);
       assert.equal(writes,0);
     }finally{time.mock.restore();}
   }
   const {readEventSource}=await import('../../src/event-source.js');
   if(mode==='gap-stop')await f.controls.stop(f.entry.id,prepared.operation);
   if(mode==='gap-revoked')await f.owner.adopt({kind:'revoke',decision:f.entry.authorization.receive});
   if(mode==='gap-moved')await remote.change({H:'d'.repeat(40)});
   if(mode==='gap-moved'||mode==='gap-recovered'){
     const observed=await readEventSource(events.configuration(),pr,poll.directory,poll.knownPublished);
     assert.equal(observed.result.complete,true);
     events.observe(pr,poll.sequence,observed);
     events.reconcilePackets([f.item]);
     assert.equal(storage.currentSource(f.item).current,mode==='gap-recovered');
     assert.ok(!storage.currentSource(f.item).observationPending);
   }
   if(mode==='gap-recovered'){
     assert.equal(storage.currentSource(f.item).current,true);
     await writeFile(f.owner.sourcePath,JSON.stringify(f.owner.records));
     await active.renewOwnerSources();
     active.observeReview(stage);
     await writeFile(resumePage,'continue the existing turn');
   }else{
     const pending=await ended(f,prepared.operation);
     assert.equal(pending.phase,'waiting');
     assert.equal(pending.detail.reason,mode==='gap-moved'?'formal_candidate_no_longer_current':
       mode==='gap-revoked'?'owner_decision_revoked':'formal_original_execution_stopped_or_unknown');
     assert.deepEqual(pending.stages.map((s:any)=>s.returned),[true,true,true,false]);
     assert.equal(pending.stages.length,4);
     t.diagnostic(JSON.stringify({mode,reason:pending.detail?.reason,priorReports:3,newInputs:0}));
     return;
   }
 }
 if(permission||primaryPermission){
  const get=async()=>(await f.controls.report(f.entry.id,prepared.operation)).nativeCommand;
  await waitFor(async()=>!!await get());
  const command=(await get())!;
  assert.equal(command.command,'git status --short');
  assert.equal(command.provider,primaryPermission?'Codex':'Antigravity');
  assert.equal(command.seat,primaryPermission?'correctness':'impact');
  assert.equal((await peer.calls()).length,primaryPermission?0:1);
  if(permission==='owner-waits'){
   await new Promise(resolve=>setTimeout(resolve,promptBudget+100));
   assert.deepEqual(await get(),command);
   assert.equal((await peer.calls()).length,1);
  }
  await assert.rejects(f.controls.answerNativeCommand(f.entry.id,prepared.operation,'0'.repeat(64),'accept'),/native_command_approval_changed/);
  await f.controls.answerNativeCommand(f.entry.id,prepared.operation,command.sha256,'accept');
  await assert.rejects(f.controls.answerNativeCommand(f.entry.id,prepared.operation,command.sha256,'accept'),/native_command_approval_changed/);
 }
 const report=await ended(f,prepared.operation);
 // Interruption and subscription checks are independent. A billing read can
 // fail twice before the original page is sent or its continuation is checked.
 const checkBlockedSubscription=async(old:any)=>{
   const before=(await f.calls()).length+(await peer.calls()).length;
   for(const [input,display] of [['executor_rpc_timeout','formal_subscription_inspection_unavailable'],
       ['formal_subscription_no_credit_limit','formal_subscription_no_credit_limit']] as const){
     const check=t.mock.method(QueueFormalRoundHost.prototype as any,'ensureSubscription',async()=>{throw Error(input);});
     try{
       await f.controls.begin(f.entry.id,prepared.operation);
       const blocked=await ended(f,prepared.operation);
       assert.equal(blocked.detail?.reason,old.detail.reason);
       assert.equal(blocked.detail?.closeoutReason,display);
       assert.equal(blocked.canResumeReviewPage,true);
       assert.deepEqual(blocked.fullStages,old.fullStages);
       assert.equal((await f.calls()).length+(await peer.calls()).length,before);
     }finally{check.mock.restore();}
   }
 };
 if(firstInterrupted){
   if(mode==='cold-initial')await checkBlockedSubscription(report);
   assert.equal(report.detail?.reason,'fresh_provider_owner_observation_required');
   assert.ok(report.canResumeReviewPage);assert.equal(report.canCheckInterruptedReview,false);
   assert.equal((await f.calls()).length,1);assert.equal((await peer.calls()).length,0);
   const original=f.q.formalReviews().state(prepared.operation).stages[0]!.stage;
   const stdin=join(original.directory,'stdin.ndjson'),input=await readFile(stdin);
   await f.controls.drain();
   f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
     undefined,undefined,()=>snapshot);
   if(mode==='cold-initial-stopped'){
     await f.controls.stop(f.entry.id,prepared.operation);
     assert.equal((await f.controls.report(f.entry.id,prepared.operation)).canResumeReviewPage,false);
   }else{
     await f.controls.begin(f.entry.id,prepared.operation);
     let restored=await ended(f,prepared.operation);
     if(multipleStarts){
       assert.ok(restored.canResumeReviewPage,JSON.stringify(restored.detail));
       assert.equal((await f.calls()).length,2);assert.equal((await peer.calls()).length,0);
       await f.controls.drain();
       f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
         undefined,undefined,()=>snapshot);
       await f.controls.begin(f.entry.id,prepared.operation);
       restored=await ended(f,prepared.operation);
       if(mode==='cold-initial-repeated-changed'){
         assert.equal(restored.phase,'waiting');assert.equal((await f.calls()).length,2);assert.equal((await peer.calls()).length,0);return;
       }
       assert.equal(restored.phase,'pass',JSON.stringify(restored.detail));
       assert.equal(restored.fullStages[0].proof.captureSegment,2);
       assert.equal(restored.fullStages[0].proof.initialContinuations.length,2);
       await f.controls.drain();
       f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
         undefined,undefined,()=>snapshot);
     }
     if(mode==='cold-initial-refused'){
       assert.equal(restored.canCheckRefusedReview,true,JSON.stringify(restored.detail));
       const current=f.q.formalReviews().state(prepared.operation).stages[0]!;
       assert.notEqual(current.dispatch?.followupSha256,original.inputSha256);
       assert.equal(restored.fullStages[0].refusal?.inputSha256,current.dispatch?.followupSha256);
       await f.controls.begin(f.entry.id,prepared.operation);
       const closed=await ended(f,prepared.operation);
       assert.equal(closed.phase,'needs_evidence',JSON.stringify(closed.detail));
       assert.equal(closed.holdsTarget,false);assert.equal((await peer.calls()).length,0);
       assert.equal(closed.fullStages[0].refusal.message,'First resumed turn refused.');
       assert.equal((await f.calls()).length,2);return;
     }
     if(pageDeadline){
       assert.equal(restored.detail?.reason,'executor_wait_timeout',JSON.stringify(restored.detail));
       assert.ok(restored.canResumeReviewPage);assert.equal(restored.stages.at(-1).key,'round-1/correctness-material-2');
       const reports=restored.fullStages.slice(0,-1),count=(await f.calls()).length+(await peer.calls()).length;
       await f.controls.drain();
       f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
         undefined,undefined,()=>snapshot);
       await f.controls.begin(f.entry.id,prepared.operation);
       restored=await ended(f,prepared.operation);
       assert.deepEqual(restored.fullStages.slice(0,reports.length),reports);
       if(mode==='cold-initial-deadline-changed'){
         assert.equal(restored.phase,'waiting');assert.equal((await f.calls()).length+(await peer.calls()).length,count);
         return;
       }
       assert.ok(restored.fullStages[reports.length]?.proof?.followupSha256,JSON.stringify(restored.detail));
     }
     if(mode==='cold-initial'||multipleStarts||pageDeadline){
       assert.equal(restored.phase,'pass',JSON.stringify(restored.detail));
       assert.equal(restored.fullStages[0].proof.inputSha256,original.inputSha256);
       assert.ok(restored.fullStages[0].proof.followupSha256);
       assert.equal(restored.stages.filter((s:any)=>s.key.endsWith('-initial')&&s.returned).length,2);
       assert.equal(restored.stages.filter((s:any)=>s.key.endsWith('-exchange')&&s.returned).length,2);
       assert.equal(new Set(restored.fullStages.map((s:any)=>s.proof.native.sessionId)).size,2);
       assert.equal(restored.stages.length+1+Number(pageDeadline)+Number(multipleStarts),(await f.calls()).length+(await peer.calls()).length);
       assert.equal((await f.controls.report(f.entry.id,prepared.operation)).phase,'pass');
     }else{
       assert.equal(restored.phase,'waiting');assert.ok(restored.holdsTarget);
     }
   }
   if(mode!=='cold-initial'&&!multipleStarts&&!pageDeadline){
     assert.equal((await f.calls()).length,1);assert.equal((await peer.calls()).length,0);
   }
   assert.deepEqual(await readFile(stdin),input);
   return;
 }
 if(beforePage){
   let restored=report;
   if(coldPage){
     assert.equal(report.phase,'waiting',JSON.stringify(report.detail));
     assert.equal(report.detail?.reason,'formal_live_source_incomplete');
     assert.deepEqual(report.stages.map((s:any)=>s.dispatched),[true,true,true,false]);
     assert.equal(report.canResumeReviewPage,true);
     assert.equal(report.ownsOriginalSessions,false);
     const original=report.fullStages.slice(0,3);
     if(mode==='cold-before-page')await checkBlockedSubscription(report);
     await f.controls.drain();
     f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
       undefined,undefined,()=>snapshot);
     await f.controls.begin(f.entry.id,prepared.operation);
     restored=await ended(f,prepared.operation);
     assert.deepEqual(restored.fullStages.slice(0,3),original);
     if(peerCancelled){
       assert.equal(restored.detail?.reason,'fresh_provider_owner_observation_required',JSON.stringify(restored.detail));
       assert.ok(restored.canResumeReviewPage);assert.equal(restored.stages.at(-1).key,'round-1/impact-material-1');
       const saved=restored.fullStages.slice(0,-1),inputs=(await f.calls()).length+(await peer.calls()).length;
       await f.controls.drain();
       f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
         undefined,undefined,()=>snapshot);
       await f.controls.begin(f.entry.id,prepared.operation);
       restored=await ended(f,prepared.operation);
       assert.deepEqual(restored.fullStages.slice(0,saved.length),saved);
       if(lateOutcome){
         const reason=primaryInvalid?'formal_review_binding_or_report_invalid':primaryDenied?'native_model_cyber_policy_refused':peerInvalid?'formal_agy_response_format_invalid':'native_model_refused';
         assert.equal(restored.detail?.reason,reason,JSON.stringify(restored.detail));
         const prior=restored.fullStages.slice(0,-1),count=async()=>[(await f.calls()).length,(await peer.calls()).length],before=await count();
         const reopen=async()=>{
           await f.controls.drain();
           f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
             undefined,undefined,()=>snapshot);
           const current=await f.controls.report(f.entry.id,prepared.operation);
           assert.deepEqual(current.fullStages.slice(0,-1),prior);
           assert.deepEqual(await count(),before);
           return current;
         };
         const cold=await reopen();
         assert.ok(peerInvalid||primaryInvalid?cold.canCheckInterruptedReview:cold.canCheckRefusedReview);
         const message=primaryDenied?'Original resumed refusal.':refusalMessage;
         if(!peerInvalid&&!primaryInvalid)assert.equal(cold.fullStages.at(-1).refusal?.message,message);
         if(primaryDenied){
           const stage=f.q.formalReviews().state(prepared.operation).stages[0]!.stage;
           const input=join(stage.directory,'stdin.ndjson'),bytes=await readFile(input);
           try{
             await writeFile(input,Buffer.concat([bytes,Buffer.from('\n')]));
             await f.controls.begin(f.entry.id,prepared.operation);
             const blocked=await ended(f,prepared.operation);
             assert.ok(blocked.holdsTarget);assert.equal(blocked.phase,'waiting');
             assert.deepEqual(await count(),before);
           }finally{await writeFile(input,bytes);}
         }
         await f.controls.begin(f.entry.id,prepared.operation);
         const closed=await ended(f,prepared.operation);
         assert.equal(closed.phase,'needs_evidence',JSON.stringify(closed.detail));
         assert.equal(closed.holdsTarget,false);assert.equal(closed.resourcesSettled,true);
         const after=await reopen(),final=after.fullStages.at(-1)!;
         if(primaryInvalid){
           assert.equal(after.result.reason,'formal_primary_response_format_invalid');
           assert.deepEqual(JSON.parse(final.rejectedPrimaryReport),JSON.parse(rejectedJson));return;
         }
         assert.equal(after.result.reason,reason);
         assert.equal(peerInvalid?final.rejectedAgyReport:final.refusal?.message,peerInvalid?rejectedJson:message);
         return;
       }
       if(mode!=='cold-peer-page'){
         assert.equal(restored.phase,'waiting');
         assert.equal((await f.calls()).length+(await peer.calls()).length,inputs);
       }else{
         assert.equal(restored.phase,'pass',JSON.stringify(restored.detail));
         const completed=restored.fullStages[saved.length];
         assert.ok(completed.proof.followupSha256);
         assert.equal(completed.proof.captureSegment,2);
         assert.equal(completed.proof.native.sessionId,saved[1].proof.native.sessionId);
         const {reviewSegment}=await import('../../src/formal-review-segments.js');
         const round=structuredClone(f.q.formalReviews().state(prepared.operation).stages);
         const legacy=round[saved.length]!;
         legacy.returned!.proof.captureSegment=1;
         assert.equal(reviewSegment(legacy,round),2);
         legacy.returned!.proof.originals['interrupted-stdin.ndjson'].sha256='0'.repeat(64);
         assert.throws(()=>reviewSegment(legacy,round),/formal_resume_original_changed/);
         assert.equal(restored.stages.length+1,(await f.calls()).length+(await peer.calls()).length);
         assert.equal((await f.controls.report(f.entry.id,prepared.operation)).phase,'pass');
       }
       return;
     }
     const checkMixed=async()=>{
       if(testResume){
         assert.equal(restored.detail?.reason,'unsafe_workspace_entry',JSON.stringify(restored.detail));
         assert.equal(restored.canResumePreparedTest,true);
         const original=restored.fullStages,inputs=(await f.calls()).length+(await peer.calls()).length;
         const state=f.q.formalReviews().state(prepared.operation);
         const root=join(state.request.directory,'project'),path=join(root,'operation/tests/formal-final');
         const plan=JSON.parse(await readFile(join(root,'plan.json'),'utf8'));
         const inspect=()=>checkPreparedProjectTest(plan.workspace,path,plan.project,process.pid);
         await assert.rejects(inspect,/project_test_preparation_not_verified/);
         // Only the ended controller is simulated. The worktree, handoff, input,
         // target lock, Docker test, final Git commit and cold read are real.
         const kill=process.kill;
         const endedPid=t.mock.method(process,'kill',(pid:number,signal?:number|string)=>{
           if(signal===0&&pid===process.pid)throw Object.assign(Error('ended'),{code:'ESRCH'});
           return kill(pid,signal as NodeJS.Signals);
         });
         try{
           const runtime=join(path,'runtime');
           await mkdir(runtime);await assert.rejects(inspect,/project_test_preparation_not_verified/);
           await rm(runtime,{recursive:true});
           const extra=join(path,'candidate-checkout/node_modules/untrusted');
           await writeFile(extra,'x');await assert.rejects(inspect,/project_dependency_mount_changed/);await rm(extra);
           await inspect();
           await f.controls.drain();
           f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
             undefined,undefined,()=>snapshot);
           const noBilling=t.mock.method(QueueFormalRoundHost.prototype as any,'ensureSubscription',
             async()=>assert.fail('an already returned tree needs no model subscription'));
           await f.controls.begin(f.entry.id,prepared.operation,undefined,false,true);
           restored=await ended(f,prepared.operation);
           assert.equal(noBilling.mock.callCount(),0);
           noBilling.mock.restore();
           assert.equal(restored.phase,fullTest?'awaiting_publication':'needs_evidence',JSON.stringify(restored.detail));
           assert.deepEqual(restored.fullStages,original);
           assert.equal((await f.calls()).length+(await peer.calls()).length,inputs);
           assert.ok(restored.result.fix.tested.passed);
           await assert.rejects(inspect,/project_test_preparation_not_verified/);
           await assert.rejects(f.controls.begin(f.entry.id,prepared.operation,undefined,false,true),/formal_prepared_fix_required/);
         }finally{endedPid.mock.restore();}
       }
       if(fullTest){
         assert.equal(restored.result.repairScope,undefined);
         assert.equal(restored.result.fix.actualPublished,false);
         return;
       }
       if(resumeMixed){
         assert.equal(restored.phase,'needs_evidence',JSON.stringify(restored.detail));
         assert.ok(restored.canOpenVerifiedRepair);
         const saved=restored.fullStages;
         const commands=(await f.calls()).length+(await peer.calls()).length;
         priorPolicy!.mock.restore();
         await f.controls.drain();
         f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
           undefined,undefined,()=>snapshot);
         await f.controls.begin(f.entry.id,prepared.operation);
         assert.equal((await f.calls()).length+(await peer.calls()).length,commands);
         await f.controls.begin(f.entry.id,prepared.operation,undefined,true);
         restored=await ended(f,prepared.operation);
         assert.deepEqual(restored.fullStages.slice(0,saved.length),saved);
         assert.equal(restored.priorReview?.status,'needs_evidence');
         assert.equal((await f.calls()).length+(await peer.calls()).length,commands+2,JSON.stringify(restored.detail));
       }
       assert.equal(restored.phase,'needs_evidence',JSON.stringify(restored.detail));
       assert.equal(restored.holdsTarget,false);
       assert.equal(restored.resourcesSettled,true);
       assert.equal(restored.canOpenVerifiedRepair,false);
       assert.equal(restored.result.repairScope.publication,false);
       const fixes=restored.fullStages.filter((r:any)=>r.role==='fix');
       if(mode==='cold-mixed-dependent'){
         assert.equal(fixes.length,0);assert.deepEqual(restored.result.repairScope.selected,[]);return;
       }
       assert.deepEqual(restored.result.repairScope.selected,['impact:fixed']);
       assert.equal(restored.result.repairScope.withheld.length,split?51:2);
       if(split)assert.equal(restored.result.synthesis.assessments.length,52);
       assert.equal(fixes.length,1);
       assert.equal(fixes[0].proof.native.sessionId,restored.fullStages[0].proof.native.sessionId);
       assert.equal(restored.result.fix.tested.passed,true);
       assert.equal(restored.result.fix.actualPublished,false);
       assert.notEqual(restored.result.fix.H1,restored.candidate.H);
       assert.ok(!await exists(join(restored.result.fix.workspace,'.git','tongxu-writer.json')));
       await assert.rejects(f.controls.begin(f.entry.id,prepared.operation,undefined,true),/formal_repair_original_not_available/);
       assert.throws(()=>f.q.formalReviews().admitPublication(prepared.operation,null as any,null as any),/formal_completed_fix_required/);
       assert.equal((await f.controls.report(f.entry.id,prepared.operation)).phase,'needs_evidence');
     };
     if(mixed&&!peerFix)return checkMixed();
     if(closedDuringPage){
       assert.equal(restored.detail?.reason,'formal_controller_closing',JSON.stringify(restored.detail));
       assert.ok(restored.canResumeReviewPage,JSON.stringify(restored.stages));
       assert.equal((await f.calls()).length+(await peer.calls()).length,4);
       await f.controls.drain();
       f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
         undefined,undefined,()=>snapshot);
       await f.controls.begin(f.entry.id,prepared.operation);
       restored=await ended(f,prepared.operation);
       assert.deepEqual(restored.fullStages.slice(0,3),original);
       if(closedExchange){
         assert.equal(restored.detail?.reason,'executor_output_limit',JSON.stringify(restored.detail));
         assert.ok(restored.canResumeReviewPage);
         const old=restored.fullStages.slice(0,-1);
         if(mode==='cold-output-limit')await checkBlockedSubscription(restored);
         const turns=(await f.calls()).length+(await peer.calls()).length;
         await f.controls.drain();
         f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
           undefined,undefined,()=>snapshot);
         await f.controls.begin(f.entry.id,prepared.operation);
         restored=await ended(f,prepared.operation);
         assert.deepEqual(restored.fullStages.slice(0,old.length),old);
         if(mode==='cold-output-changed'){
           assert.equal(restored.detail.reason,'native_resume_history_changed_or_active',JSON.stringify(restored.detail));
           assert.equal((await f.calls()).length+(await peer.calls()).length,turns);
           return;
         }
         assert.ok(restored.fullStages[old.length]?.proof?.followupSha256,JSON.stringify(restored.detail));
         if(interruptedFact){
           assert.equal(restored.detail?.reason,'fresh_provider_owner_observation_required',JSON.stringify(restored.detail));
           assert.equal(restored.stages.at(-1).key,'round-1'+interruptedKey);
           assert.ok(restored.canResumeReviewPage);
           const originals=restored.fullStages.slice(0,-1);
           if(mode==='cold-verification-split'){
             await checkBlockedSubscription(restored);
             const prior=f.q.formalReviews().state(prepared.operation);
             // Simulate a login failure without changing the review checkout.
             const loaded=join(f.root,'logged-out');
             const peerPath=prior.request.aiSelections.verifier_impact.executable;
             const peerScript=await readFile(peerPath,'utf8');
             const before=(await f.calls()).length+(await peer.calls()).length;
             await writeFile(peerPath,peerScript.replace("'fixture-logged-out'",JSON.stringify(loaded)));
             await writeFile(loaded,'expired');
             await f.controls.begin(f.entry.id,prepared.operation);
             const blocked=await ended(f,prepared.operation);
             assert.equal(blocked.detail.reason,'formal_peer_history_login_required',JSON.stringify(blocked.detail));
             assert.ok(blocked.canResumeReviewPage);
             assert.deepEqual(blocked.fullStages,restored.fullStages);
             assert.equal((await f.calls()).length+(await peer.calls()).length,before);
             await rm(loaded);
           }
           const before=(await f.calls()).length+(await peer.calls()).length;
           await f.controls.drain();
           f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
             undefined,undefined,()=>snapshot);
           await f.controls.begin(f.entry.id,prepared.operation);
           restored=await ended(f,prepared.operation);
           assert.deepEqual(restored.fullStages.slice(0,originals.length),originals);
           if(mode==='cold-verification-json'){
             assert.equal(restored.detail.reason,'formal_exchange_interruption_unconfirmed');
             assert.equal((await f.calls()).length+(await peer.calls()).length,before);
             return;
           }
           if(mode==='cold-verification-changed'){
             assert.equal(restored.detail.reason,'native_resume_history_changed_or_active',JSON.stringify(restored.detail));
             assert.equal((await f.calls()).length+(await peer.calls()).length,before);
             return;
           }
           assert.ok(restored.fullStages[originals.length]?.proof?.followupSha256,JSON.stringify(restored.detail));
           if(peerVerification){
             assert.equal(restored.detail?.reason,'fresh_provider_owner_observation_required',JSON.stringify(restored.detail));
             assert.equal(restored.stages.at(-1).key,'round-1/impact-1');assert.ok(restored.canResumeReviewPage);
             const saved=restored.fullStages.slice(0,-1);
             assert.deepEqual(saved.filter((s:any)=>s.proof.native.company==='Google'&&s.proof.captureSegment===3)
               .map((s:any)=>s.key),['round-1/impact-0','round-1/impact-0-part-2']);
             const prior=f.q.formalReviews().state(prepared.operation),interrupted=prior.stages.at(-1)!.stage;
             const base=prior.stages[1]!.stage.directory+'-continued'.repeat(3);
             const input=await readFile(join(base,'stdin.ndjson')),attachment=await readFile(join(interrupted.directory,'agy-review-input.json'));
             const originalPart=JSON.parse(attachment.toString());
             assert.equal(originalPart.batch.findings.length,40);
             assert.deepEqual(originalPart.other,saved.find((s:any)=>s.key==='round-1/fact-0').result);
             const count=(await f.calls()).length+(await peer.calls()).length;
             await f.controls.drain();
             f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
               undefined,undefined,()=>snapshot);
             await f.controls.begin(f.entry.id,prepared.operation);
             restored=await ended(f,prepared.operation);
             assert.deepEqual(restored.fullStages.slice(0,saved.length),saved);
             assert.deepEqual(await readFile(join(base,'stdin.ndjson')),input);
             assert.deepEqual(await readFile(join(interrupted.directory,'agy-review-input.json')),attachment);
             if(mode==='cold-verification-peer-mismatch-split'){
               assert.equal(restored.phase,'waiting');assert.ok(restored.holdsTarget);
               assert.equal((await f.calls()).length+(await peer.calls()).length,count);
               assert.ok(!restored.stages.at(-1).returned);
               return;
             }
             if(writerConflict){
               // Both seats have finished. The primary transport failed to
               // acquire the original thread before sending the scope check.
               assert.equal(restored.phase,'waiting',JSON.stringify(restored.detail));
               assert.equal(restored.detail?.reason,'executor_rpc_error');
               const unsent=restored.stages.at(-1);
               assert.equal(unsent.key,'round-1/repair-scope');
               assert.ok(!unsent.dispatched&&!unsent.returned&&restored.holdsTarget);
               const reports=restored.fullStages.slice(0,-1);
               assert.equal(reports.at(-1).key,'round-1/impact-1-part-2');
               assert.ok(reports.every((s:any)=>s.proof?.completeCapture));
               const failed=prior.stages[0]!.stage.directory+'-continued'.repeat(5);
               const stream=(dir:string,name:string)=>readFile(join(dir,name+'.ndjson'),'utf8');
               const frames=(raw:string)=>raw.trim().split('\n').map(line=>JSON.parse(line));
               const sent=await stream(failed,'stdin'),received=await stream(failed,'stdout');
               const commands=frames(sent),resume=commands.at(-1);
               assert.equal(resume.method,'thread/resume');
               assert.equal(resume.params.threadId,reports[0].proof.native.threadId);
               assert.ok(!commands.some(frame=>frame.method==='turn/start'||frame.method==='thread/start'));
               const rejection=frames(received).find(frame=>frame.id===resume.id&&!frame.method);
               assert.deepEqual(rejection.error,{code:-32600,message:'thread '+resume.params.threadId+' already has an active writer'});
               assert.equal(JSON.parse(await readFile(join(failed,'exit.json'),'utf8')).code,0);
               const {verifyReviewWriterRefusal}=await import('../../src/formal-review-writer.js');
               const rejected=await verifyReviewWriterRefusal(failed,failed.slice(0,-'-continued'.length),
                 prior.request.directory,f.n.config.codexExecutable);
               // No rejected resume can erase an independent intent to send.
               const unexpected=join(failed,'turn-1-intent.json');
               await writeFile(unexpected,'{}',{flag:'wx'});
               try{assert.throws(rejected.assertCurrent,/formal_resume_original_changed/);}
               finally{await rm(unexpected);}
               rejected.assertCurrent();
               const inputs=(await f.calls()).length,peerInputs=(await peer.calls()).length;
               await f.controls.drain();
               f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
                 undefined,undefined,()=>snapshot);
               const cold=await f.controls.report(f.entry.id,prepared.operation);
               assert.deepEqual(cold.fullStages,restored.fullStages);
               assert.ok(cold.canResumeReviewPage&&!cold.ownsOriginalSessions,JSON.stringify(cold.detail));
               await f.controls.begin(f.entry.id,prepared.operation);
               restored=await ended(f,prepared.operation);
               if(repeatedWriter){
                 assert.equal(restored.detail.reason,'executor_rpc_error');
                 assert.equal(restored.stages.at(-1).dispatched,false);
                 assert.equal((await f.calls()).length,inputs);
                 assert.equal((await peer.calls()).length,peerInputs);
                 assert.ok(restored.canResumeReviewPage);
                 await f.controls.begin(f.entry.id,prepared.operation);
                 restored=await ended(f,prepared.operation);
               }
               assert.deepEqual(restored.fullStages.slice(0,reports.length),reports);
               assert.equal(await stream(failed,'stdin'),sent);
               assert.equal(await stream(failed,'stdout'),received);
               assert.equal((await peer.calls()).length,peerInputs);
               assert.equal((await f.calls()).length,inputs+2,JSON.stringify(restored.detail));
               const added=restored.fullStages.slice(reports.length);
               assert.deepEqual(added.map((s:any)=>s.key),['round-1/repair-scope','round-1/fix']);
               assert.ok(added.slice(0,interruptedFix?1:2).every((s:any)=>s.proof.captureSegment===(repeatedWriter?7:6)&&
                 s.proof.native.threadId===resume.params.threadId&&s.proof.native.sessionId===reports[0].proof.native.sessionId));
               const repair=failed+'-continued'.repeat(repeatedWriter?2:1);
               const next=frames(await stream(repair,'stdin'));
               assert.equal(next.filter(frame=>frame.method==='thread/resume'&&frame.params.threadId===resume.params.threadId).length,1);
               assert.deepEqual(next.filter(frame=>frame.method==='turn/start')
                 .map(frame=>JSON.parse(frame.params.input[0].text).taskAndEvidence.stage),['repair-scope','authorized-repair']);
               if(interruptedFix){
                 const {inspectInterruptedFix}=await import('../../src/formal-fix-closure.js');
                 const prefix=restored.fullStages.slice(0,-1);
                 const originalFix=next.filter(frame=>frame.method==='turn/start')[1].params.input[0].text;
                 const scope=JSON.parse(originalFix).taskAndEvidence.repairScope;
                 assert.deepEqual(scope.selected,['impact:fixed']);
                 const workspace=join(prior.request.directory,'project/workspace');
                 const lock=join(workspace,'.git','tongxu-writer.json'),lease=await readFile(lock,'utf8');
                 const sample=join(workspace,'sample.js'),partial=await readFile(sample,'utf8');
                 assert.ok(partial.endsWith('// independent fix'));
                 const interrupted:{dir:string;stdin:string;stdout:string;pid:number;turnId:string}[]=[];
                 const followups:string[]=[];
                 const count=repeatFixGap?2:1;
                 for(let i=0;i<count;i++){
                   assert.equal(restored.phase,'waiting',JSON.stringify(restored.detail));
                   assert.equal(restored.detail.reason,i===0?'formal_candidate_no_longer_current':'authority_current_candidate_or_scope_mismatch');
                   assert.ok(restored.holdsTarget&&restored.stages.at(-1).dispatched&&!restored.stages.at(-1).returned);
                   const saved=partial+(i?' and resumed once':'');
                   assert.equal(await readFile(sample,'utf8'),saved);
                   assert.equal(await readFile(lock,'utf8'),lease);
                   const dir=repair+'-continued'.repeat(i);
                   const accountGap=failedFixAccount&&i===1;
                   let refusedDigest:string|undefined;
                   const turnId=JSON.parse(await readFile(history+'.fix'+(i?'.again':''),'utf8')).id;
                   const pid=JSON.parse(await readFile(join(dir,'process.json'),'utf8')).pid;
                   interrupted.push({dir,stdin:await stream(dir,'stdin'),stdout:await stream(dir,'stdout'),pid,turnId});
                   await f.controls.drain();
                   const state=f.q.formalReviews().state(prepared.operation);
                   // The previous host is still alive. It must not be replaced.
                   await assert.rejects(inspectInterruptedFix(state),/formal_fix_original_effect_unverified/);
                   for(const old of interrupted)assert.ok(ownedProcessGroupEnded(old.pid));
                   const kill=process.kill;
                   let activeGroup=0;
                   const endedPid=t.mock.method(process,'kill',(target:number,signal?:number|string)=>{
                     if(signal===0&&target===process.pid)throw Object.assign(Error('ended'),{code:'ESRCH'});
                     if(signal===0&&activeGroup&&target===-activeGroup)return true;
                     return kill(target,signal as NodeJS.Signals);
                   });
                   try{
                     // An earlier surviving subprocess must also block a second
                     // continuation, even when the most recent process has exited.
                     if(i)for(const old of interrupted){
                       activeGroup=old.pid;
                       await assert.rejects(inspectInterruptedFix(state),/formal_exchange_interruption_unconfirmed|formal_fix_original_effect_unverified/);
                       activeGroup=0;
                     }
                     const resumeFix=async()=>{
                       f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
                         undefined,undefined,()=>snapshot);
                       const reopened=await f.controls.report(f.entry.id,prepared.operation);
                       assert.ok(reopened.canResumeInterruptedFix,JSON.stringify(reopened.detail));
                       assert.deepEqual(reopened.fullStages,restored.fullStages);
                       await f.controls.begin(f.entry.id,prepared.operation);
                       restored=await ended(f,prepared.operation);
                     };
                     await resumeFix();
                     if(accountGap){
                       assert.equal(restored.phase,'waiting',JSON.stringify(restored.detail));
                       assert.equal(restored.detail.reason,'executor_rpc_error');
                       assert.ok(restored.holdsTarget&&!restored.stages.at(-1).returned);
                       assert.equal((await f.calls()).length,inputs+2+i);
                       assert.equal((await peer.calls()).length,peerInputs);
                       assert.equal(await readFile(sample,'utf8'),saved);
                       assert.equal(await readFile(lock,'utf8'),lease);
                       assert.deepEqual(f.q.formalReviews().state(prepared.operation).fixContinuations,state.fixContinuations);
                       await f.controls.drain();
                       const rejected=dir+'-continued';
                       const names=['capture-status.json','executable.json','exit.json','expected-requests.json',
                         'launch.json','process.json','stderr.txt','stdin.ndjson','stdout.ndjson'];
                       const digest=async()=>{
                         assert.deepEqual((await readdir(rejected)).sort(),names);
                         return hash(canonical(Object.fromEntries(await Promise.all(names.map(async name=>
                           [name,hash(await readFile(join(rejected,name)))])))));
                       };
                       refusedDigest=await digest();
                       const account=frames(await stream(rejected,'stdin'));
                       assert.deepEqual(account.map(row=>row.method),['initialize','initialized','account/read']);
                       assert.deepEqual(account.at(-1),{id:2,method:'account/read',params:{refreshToken:false}});
                       assert.deepEqual(frames(await stream(rejected,'stdout')).at(-1),
                         {error:{code:-32603,message:'workspace routing discovery failed'},id:2});
                       const exit=JSON.parse(await readFile(join(rejected,'exit.json'),'utf8'));
                       assert.equal(exit.code,0);assert.equal(exit.signal,null);
                       const {verifiedWriterChecks}=await import('../../src/formal-review-writer.js');
                       const checked=await verifiedWriterChecks(dir,prior.request.directory,f.n.config.codexExecutable,[refusedDigest],'fix-account');
                       const unexpected=join(rejected,'turn-1-intent.json');
                       await writeFile(unexpected,'{}',{flag:'wx'});
                       try{assert.throws(checked.assertCurrent,/formal_resume_original_changed/);}
                       finally{await rm(unexpected);}
                       checked.assertCurrent();
                       await resumeFix();
                       assert.equal(await digest(),refusedDigest);
                       const link=JSON.parse(await readFile(join(rejected+'-continued','implementation-resume.json'),'utf8'));
                       assert.equal(link.source,dir);
                       assert.equal(link.fixAccountCheck,true);
                       assert.deepEqual(link.writerRefusal,[refusedDigest]);
                     }
                   }finally{endedPid.mock.restore();}
                   assert.deepEqual(restored.fullStages.slice(0,prefix.length),prefix);
                   for(const old of interrupted){
                     assert.equal(await stream(old.dir,'stdin'),old.stdin);
                     assert.equal(await stream(old.dir,'stdout'),old.stdout);
                   }
                   assert.equal((await peer.calls()).length,peerInputs);
                   const wire=frames(await stream(dir+'-continued'.repeat(accountGap?2:1),'stdin'));
                   const turns=wire.filter(frame=>frame.method==='turn/start');
                   assert.ok(!wire.some(frame=>frame.method==='thread/start'));
                   const changed=changedFixCommand&&i===count-1;
                   if(!changed){
                     assert.equal((await f.calls()).length,inputs+3+i,JSON.stringify(restored.detail));
                     assert.equal(wire.filter(frame=>frame.method==='thread/resume'&&frame.params.threadId===resume.params.threadId).length,1);
                     assert.equal(turns.length,1);
                     assert.deepEqual(turns[0].params.outputSchema,findingSchema);
                     const followup=turns[0].params.input[0].text,task=JSON.parse(followup).taskAndEvidence;
                     assert.equal(task.stage,'continue-interrupted-repair');
                     assert.equal(task.originalInputSha256,hash(originalFix));
                     assert.deepEqual(task.repairScope,scope);
                     assert.equal(task.previousTurnId,turnId);
                     assert.ok(followup!==originalFix&&!followups.includes(followup));
                     followups.push(followup);
                   }
                   if(repeatFixGap){
                     const after=f.q.formalReviews().state(prepared.operation);
                     assert.ok('fixContinuations' in after&&Array.isArray(after.fixContinuations));
                     assert.equal(after.fixContinuations.length,followups.length);
                     for(const [index,proof] of after.fixContinuations.entries()){
                       assert.equal(proof.inputSha256,hash(originalFix));
                       assert.equal(proof.followupSha256,hash(followups[index]!));
                       assert.equal(proof.priorTurnId,interrupted[index]!.turnId);
                       assert.equal(proof.leaseGeneration,JSON.parse(lease).generation);
                       assert.equal(proof.sessionId,reports[0].proof.native.sessionId);
                       assert.deepEqual(proof.writerRefusal,index===1&&accountGap?[refusedDigest]:undefined);
                     }
                   }
                   if(changed){
                     assert.equal(restored.phase,'waiting');
                     assert.equal(restored.detail.reason,'native_resume_history_changed_or_active',JSON.stringify(restored.detail));
                     assert.ok(restored.holdsTarget&&!restored.stages.at(-1).returned);
                     assert.equal(turns.length,0);
                     assert.equal((await f.calls()).length,inputs+2+i);
                     assert.equal(await readFile(sample,'utf8'),saved);
                     assert.equal(await readFile(lock,'utf8'),lease);
                     return;
                   }
                 }
                 assert.equal(restored.phase,'needs_evidence',JSON.stringify(restored.detail));
                 const final=restored.fullStages.at(-1)!;
                 assert.equal(final.key,'round-1/fix');
                 assert.equal(final.proof.captureSegment,6+count+Number(failedFixAccount));
                 assert.equal(final.proof.native.threadId,resume.params.threadId);
                 assert.equal(final.proof.native.sessionId,reports[0].proof.native.sessionId);
                 assert.equal(final.proof.inputSha256,hash(originalFix));
                 assert.equal(final.proof.followupSha256,hash(followups.at(-1)!));
                 for(const [i,old] of interrupted.entries()){
                   const name=i?'interrupted-stdin-'+i+'.ndjson':'interrupted-stdin.ndjson';
                   assert.equal(final.proof.originals[name].sha256,hash(old.stdin));
                 }
                 assert.ok(restored.result?.fix?.H1,JSON.stringify(restored.detail));
                 assert.equal(await git(workspace,['show',restored.result.fix.H1+':sample.js']),
                   partial+(repeatFixGap?' and resumed once':'')+' and completed');
               }
             }
             if(peerFix)await checkMixed();
             else assert.equal(restored.phase,'pass',JSON.stringify(restored.detail));
             const completed=restored.fullStages[saved.length],proof=completed.proof;
             assert.equal(proof.captureSegment,4);assert.equal(proof.native.sessionId,saved[1].proof.native.sessionId);
             assert.equal(proof.inputSha256,interrupted.inputSha256);
             assert.equal(proof.originals['interrupted-stdin.ndjson'].sha256,hash(input));
             assert.equal(proof.originals['agy-review-input.json'].sha256,hash(attachment));
             const wire=(await readFile(join(base+'-continued','stdin.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line));
             const sent=wire.filter(x=>x.method==='session/prompt').map(x=>x.params.prompt[0].text);
             assert.equal(hash(sent[0]),proof.followupSha256);
             const continued=JSON.parse(sent[0]).taskAndEvidence;
             assert.equal(continued.phase,'continue-interrupted-verification');
             assert.equal(continued.originalInputSha256,interrupted.inputSha256);
             assert.equal(continued.originalInput.sha256,hash(attachment));
             assert.equal(sent.filter(s=>hash(s)===interrupted.inputSha256).length,0);
             assert.deepEqual(completed.result.report.assessments.map((a:any)=>a.id),
               originalPart.batch.findings.map((a:any)=>a.id));
           }
           assert.equal(restored.stages.filter((s:any)=>/\/(fact|impact)-[01](-part-2)?$/.test(s.key)&&s.returned).length,split?8:4);
           if(split)assert.equal(restored.result.synthesis.assessments.length,peerFix?52:51);
         }
       }else if(mode!=='cold-submitted'){
         assert.ok(restored.holdsTarget);
         assert.equal(restored.detail.reason,'native_resume_history_changed_or_active',JSON.stringify(restored.detail));
         assert.equal((await f.calls()).length+(await peer.calls()).length,4);
         return;
       }
       assert.ok(restored.fullStages[3].proof?.followupSha256,JSON.stringify(restored.detail));
     }else if(mode!=='cold-before-page'&&mode!=='cold-large-output'){
       assert.equal(restored.phase,'waiting',JSON.stringify(restored.detail));
       assert.equal(restored.detail.reason,mode==='cold-peer-changed'?'formal_resume_peer_history_changed':'native_resume_history_changed_or_active');
       assert.equal((await f.calls()).length+(await peer.calls()).length,3);
       assert.ok(restored.holdsTarget);
       return;
     }
   }
   assert.ok(readFailures>=1);
   const expectedPhase=peerFix?'needs_evidence':'pass';
   assert.equal(restored.phase,expectedPhase,JSON.stringify(restored.detail));
   assert.equal(restored.stages.filter((s:any)=>s.key.endsWith('-initial')).length,2);
   assert.equal(restored.stages.filter((s:any)=>s.key.endsWith('-exchange')&&s.returned).length,2);
   const followups=[closedDuringPage,closedExchange,interruptedFact,peerVerification,interruptedFix,repeatFixGap].filter(Boolean).length;
   assert.equal(restored.stages.length+followups,(await f.calls()).length+(await peer.calls()).length);
   assert.equal(new Set(restored.fullStages.map((s:any)=>s.proof.native.sessionId)).size,2);
   assert.equal((await f.controls.report(f.entry.id,prepared.operation)).phase,expectedPhase);
   return;
 }
 if(slow){
   assert.equal(report.phase,'pass',JSON.stringify(report.detail));
   const stages=report.stages;
   assert.equal(stages.filter((s:any)=>s.key.endsWith('-initial')).length,2);
   assert.equal(stages.filter((s:any)=>s.key.endsWith('-exchange')&&s.returned).length,2);
   assert.equal(stages.filter((s:any)=>s.key.endsWith('correctness-material-2')&&s.returned).length,1);
   assert.equal(new Set(stages.map((s:any)=>s.key)).size,stages.length);
   assert.equal((await f.calls()).length+(await peer.calls()).length,stages.length);
   t.diagnostic(JSON.stringify({mode,firstReports:2,overlapGapMs:32287,exchangeCompleted:true,stages:stages.length}));
   return;
 }
 if(deniedPage){
   assert.equal(report.detail?.reason,invalidBatch?'formal_complete_batch_verification_required':'native_model_cyber_policy_refused');
   assert.deepEqual(report.stages.map((s:any)=>s.returned),invalidBatch||mode==='fact-refused'?[true,true,true,true,true,true,true,true,false]:mode==='exchange-refused'?[true,true,true,true,true,true,false]:[true,true,true,false]);
   const before=[(await f.calls()).length,(await peer.calls()).length];
   const earlier=report.fullStages.slice(0,-1);
   await f.controls.drain();
   f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
     undefined,undefined,()=>snapshot);
   const cold=await f.controls.report(f.entry.id,prepared.operation);
   if(invalidBatch)assert.equal(cold.canCheckInterruptedReview,true);
   else{
     assert.equal(cold.canCheckRefusedReview,true);
     assert.equal(cold.fullStages.at(-1)?.refusal?.message,'The original material refusal.');
   }
   await f.controls.begin(f.entry.id,prepared.operation);
   const after=await ended(f,prepared.operation);
   assert.equal(after.holdsTarget,mode==='page-active',JSON.stringify(after.detail));
   if(mode!=='page-active'){
     assert.equal(after.phase,'needs_evidence');
     assert.equal(after.result.reason,invalidBatch?'formal_primary_response_format_invalid':'native_model_cyber_policy_refused');
     assert.equal(after.resourcesSettled,true);
   }
   assert.deepEqual(after.fullStages.slice(0,-1),earlier);
   assert.deepEqual([(await f.calls()).length,(await peer.calls()).length],before);
   return;
 }
 if(latePage&&mode!=='large-refusal'){
   assert.equal(report.detail?.reason,'authority_current_candidate_or_scope_mismatch',JSON.stringify(report.detail));
   assert.equal(report.canCheckInterruptedReview,true);
   assert.deepEqual(report.stages.map((s:any)=>s.returned),[true,true,true,false]);
   const before=[(await f.calls()).length,(await peer.calls()).length];
   const thread=JSON.parse(await readFile(history,'utf8'));
   await f.controls.drain();
   f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
     undefined,undefined,()=>snapshot);
   const check=async()=>{
     await f.controls.begin(f.entry.id,prepared.operation);
     const state=await ended(f,prepared.operation);
     assert.deepEqual([(await f.calls()).length,(await peer.calls()).length],before);
     assert.deepEqual(state.fullStages,report.fullStages);
     return state;
   };
   const active=await check();
   assert.equal(active.phase,'waiting');assert.ok(active.holdsTarget);
   thread.turns[2].status='interrupted';
   await writeFile(history,JSON.stringify({...thread,turns:thread.turns.slice(1)}));
   assert.equal((await check()).holdsTarget,true);
   await writeFile(history,JSON.stringify(thread));
   const initial=f.q.formalReviews().state(prepared.operation).stages[0]!;
   const bindingPath=join(initial.stage.directory,'binding.json'),saved=await readFile(bindingPath);
   const edited=JSON.parse(saved.toString());edited.turnIds[0]='different-initial-turn';
   await writeFile(bindingPath,canonical(edited));
   try{assert.equal((await check()).holdsTarget,true);}finally{await writeFile(bindingPath,saved);}
   const closed=await check();
   assert.equal(closed.phase,'needs_evidence',JSON.stringify(closed.detail));
   assert.equal(closed.result.reason,'formal_original_native_turn_interrupted');
   assert.equal(closed.result.captureGap.unretainedStage,'round-1/correctness-material-2');
   assert.equal(closed.holdsTarget,false);
   assert.ok(closed.resourcesSettled);
   assert.equal((await check()).phase,'needs_evidence');
   return;
 }
 if(retryPrimary){
   const op=prepared.operation,id=f.entry.id,records=f.q.formalReviews();
   const first=records.state(op).stages[0]!.stage,dir=first.directory;
   assert.equal(report.phase,'waiting',JSON.stringify(report.detail));
   assert.equal(report.detail?.reason,unsentReason);
   assert.equal(report.resourcesSettled,true);assert.deepEqual(first.resources,[]);
   assert.deepEqual(report.stages.map((s:{dispatched:boolean;returned:boolean})=>[s.dispatched,s.returned]),[[false,false]]);
   const frames=async(file:string)=>(await readFile(join(dir,file+'.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line));
   assert.deepEqual(JSON.parse(await readFile(join(dir,'binding.json'),'utf8')).turnIds,[]);
   assert.equal((await frames('stdin')).filter(r=>r.method==='thread/start').length,1);
   assert.equal((await frames('stdin')).some(r=>r.method==='turn/start'),false);
   assert.equal((await frames('stdout')).filter(r=>r.method==='skills/changed').length,1);
   const inventory=async(root:string)=>Object.fromEntries(await Promise.all((await readdir(root)).map(async name=>{
     const bytes=await readFile(join(root,name));return [name,{sha256:hash(bytes),bytes:bytes.length}];
   })));
   const files=await inventory(dir),archive=dir+'-unstarted-'+hash(canonical(files));
   const reopen=async()=>{
     await f.controls.drain();
     f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
       undefined,undefined,()=>snapshot);
     return f.controls.report(id,op);
   };
   if(mode==='unsent-primary-retry-intent')await writeFile(join(dir,'turn-1-intent.json'),'{}',{flag:'wx'});
   if(mode==='unsent-primary-retry-changed')await fileOps.appendFile(join(dir,'stdout.ndjson'),'\n');
   const cold=await reopen();
   assert.equal(cold.controllerActive,false);assert.equal(cold.ownsOriginalSessions,false);
   assert.equal((await f.calls()).length+(await peer.calls()).length,0);
   const retry=()=>f.controls.begin(id,op,undefined,false,false,true);
   const saved=()=>records.progressHistory(op,'unstarted_primary_retained');
   if(mode!=='unsent-primary-retry'){
     await retry().catch((error:Error)=>assert.match(error.message,/^formal_/));
     const blocked=await ended(f,op);
     assert.equal(blocked.holdsTarget,true,JSON.stringify(blocked.detail));
     assert.deepEqual(blocked.stages.map((s:{dispatched:boolean;returned:boolean})=>[s.dispatched,s.returned]),[[false,false]]);
     assert.equal((await f.calls()).length+(await peer.calls()).length,0);
     assert.deepEqual(saved(),[]);assert.equal(await exists(archive),false);assert.equal(await exists(dir),true);
     return;
   }
   await retry();
   const completed=await ended(f,op);
   assert.equal(completed.phase,'pass',JSON.stringify(completed.detail));
   assert.equal(completed.holdsTarget,false);assert.equal(completed.resourcesSettled,true);
   assert.equal(completed.formalPeerCompany,'Google');
   assert.deepEqual(completed.stages.map((s:{key:string})=>s.key),['correctness-initial','impact-initial','correctness-exchange','impact-exchange'].map(k=>'round-1/'+k));
   assert.ok(completed.stages.every((s:{dispatched:boolean;returned:boolean})=>s.dispatched&&s.returned));
   assert.deepEqual(records.state(op).stages[0]!.stage,first);
   assert.ok(readFailures>=3);assert.equal(saved().length,1);assert.equal(saved()[0].directory,archive);
   assert.deepEqual(saved()[0].files,files);assert.deepEqual(await inventory(archive),files);
   const turns=(await frames('stdin')).filter(r=>r.method==='turn/start');
   assert.equal(turns.length,2);assert.equal(hash(turns[0].params.input[0].text),first.inputSha256);
   assert.deepEqual((await reopen()).fullStages,completed.fullStages);
   assert.equal((await f.calls()).length,2);assert.equal((await peer.calls()).length,2);
   return;
 }
 if(unsentPrimary){
   assert.equal(report.phase,'waiting',JSON.stringify(report.detail));
   assert.equal(report.detail?.reason,unsentReason);
   assert.equal(report.resourcesSettled,false);
   assert.deepEqual(report.stages.map((s:{dispatched:boolean;returned:boolean})=>[s.dispatched,s.returned]),[[false,false]]);
   assert.equal((await f.calls()).length,0);
   assert.equal((await peer.calls()).length,0);
   await f.controls.begin(f.entry.id,prepared.operation);
   const closed=await ended(f,prepared.operation);
   assert.equal(closed.phase,'needs_evidence',JSON.stringify(closed.detail));
   assert.equal(closed.result.reason,'formal_original_native_input_unsent');
   assert.equal(closed.holdsTarget,false);
   assert.equal(closed.resourcesSettled,true);
   assert.equal((await f.calls()).length+(await peer.calls()).length,0);
   return;
 }
 if(mode==='unsent-peer'){
   assert.equal(report.phase,'waiting');
   assert.equal(report.detail?.reason,'source_tick_controller_active');
   assert.equal(report.holdsTarget,true);
   assert.deepEqual(report.stages.map((stage:{dispatched:boolean,returned:boolean})=>
     [stage.dispatched,stage.returned]),[[true,true],[false,false]]);
   assert.equal((await f.calls()).length,1);
   assert.equal((await peer.calls()).length,0);
   await f.controls.drain();
   f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
     undefined,undefined,()=>snapshot);
   assert.equal((await f.controls.report(f.entry.id,prepared.operation)).canCloseUnsentPeer,true);
   await f.controls.begin(f.entry.id,prepared.operation);
   const closed=await ended(f,prepared.operation);
   assert.equal(closed.phase,'needs_evidence',JSON.stringify(closed.detail));
   assert.equal(closed.result.reason,'formal_second_seat_input_unsent');
   assert.equal(closed.holdsTarget,false);
   assert.equal(closed.resourcesSettled,true);
   assert.equal(closed.result.newModelInputs,0);
   assert.deepEqual(closed.fullStages,report.fullStages);
   assert.equal((await f.calls()).length,1);
   assert.equal((await peer.calls()).length,0);
   const stored=f.q.formalReviews().state(prepared.operation);
   assert.throws(()=>f.q.formalDeliveryReview(f.item,stored.packet,'fixture'),/formal_delivery_review_required/);
   return;
 }
 if(mode==='refusal'||mode==='large-refusal'){
  assert.equal(report.phase,'waiting');
  assert.equal(report.detail?.reason,'native_model_refused');
  assert.equal(report.canCheckRefusedReview,true);
  assert.equal(report.holdsTarget,true);
  const original=report.fullStages.at(-1)!;
  assert.equal(original.result,null);
  assert.equal(Reflect.get(original,'refusal')?.message,refusalMessage);
  const state=f.q.formalReviews().state(prepared.operation);
  assert.equal(Reflect.get(original,'refusal')?.inputSha256,state.stages.at(-1)!.stage.inputSha256);
  await f.controls.drain();
  f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
    undefined,undefined,()=>snapshot);
  assert.deepEqual((await f.controls.report(f.entry.id,prepared.operation)).fullStages,report.fullStages);
  const unverified=join(state.request.directory,'round-1-impact-project-worktree','unverified-review-change');
  await writeFile(unverified,'Keep the target claimed while a source effect is unknown.');
  await f.controls.begin(f.entry.id,prepared.operation);
  const blocked=await ended(f,prepared.operation);
  assert.equal(blocked.holdsTarget,true);
  assert.equal(blocked.detail?.closeoutReason,'formal_original_refused_review_unverified');
  await rm(unverified);
  await f.controls.stop(f.entry.id,prepared.operation);
  await f.controls.begin(f.entry.id,prepared.operation);
  const closed=await ended(f,prepared.operation);
  assert.equal(closed.phase,'needs_evidence',JSON.stringify(closed.detail));
  assert.equal(closed.result.reason,'native_model_refused');
  assert.equal(closed.stopped,true);
  assert.equal(closed.holdsTarget,false);
  assert.equal(closed.resourcesSettled,true);
  assert.deepEqual(closed.fullStages,report.fullStages);
  assert.equal((await f.calls()).length,1);
  assert.equal((await peer.calls()).length,1);
  assert.throws(()=>f.q.formalDeliveryReview(f.item,state.packet,'fixture'),/formal_delivery_review_required/);
  return;
 }
 if(mode==='expired-after-initial'){
  assert.equal(report.phase,'waiting');
  assert.equal(report.detail?.reason,'owner_authorization_expired');
  assert.equal(report.holdsTarget,true);
  assert.deepEqual(report.stages.slice(0,2).map((stage:{returned:boolean})=>stage.returned),[true,true]);
  assert.ok(report.stages.slice(2).every((stage:{dispatched:boolean})=>!stage.dispatched));
  const reports=report.fullStages.slice(0,2),firstInputs=(await f.calls()).length,peerInputs=(await peer.calls()).length;
  assert.equal(firstInputs,1);assert.equal(peerInputs,1);
  await f.controls.drain();
  f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
    undefined,undefined,()=>snapshot);
  assert.equal(Reflect.get(await f.controls.report(f.entry.id,prepared.operation),'canCloseExpiredDual'),true);
  await f.controls.begin(f.entry.id,prepared.operation);
  const closed=await ended(f,prepared.operation);
  assert.equal(closed.phase,'needs_evidence',JSON.stringify(closed.detail));
  assert.equal(closed.holdsTarget,false);
  assert.equal(closed.result.reason,'owner_authorization_expired');
  assert.deepEqual(closed.fullStages.slice(0,2),reports);
  assert.equal((await f.calls()).length,firstInputs);
  assert.equal((await peer.calls()).length,peerInputs);
  const stored=f.q.formalReviews().state(prepared.operation);
  assert.throws(()=>f.q.formalDeliveryReview(f.item,stored.packet,'fixture'),/formal_delivery_review_required/);
  return;
 }
 if(mode==='non-json'||mode==='no-final'||mode==='exchange-no-final'||mode==='exchange-schema-invalid'||mode==='exchange-close-timeout'){
  const late=mode==='exchange-no-final'||mode==='exchange-schema-invalid'||mode==='exchange-close-timeout';
  const rejected=mode==='non-json'?rejectedReport:mode==='exchange-schema-invalid'||mode==='exchange-close-timeout'?rejectedJson:undefined;
  const reason=rejected?'formal_agy_response_format_invalid':'formal_agy_response_missing';
  const count=late?2:1;
  assert.equal(report.phase,'waiting');
  assert.equal(report.detail?.reason,rejected?reason:'external_cli_final_missing');
  assert.equal(report.canCheckInterruptedReview,true);
  assert.equal(report.holdsTarget,true);
  assert.equal((await peer.calls()).length,count);
  if(mode==='exchange-close-timeout'){
    const run=f.q.formalReviews().state(prepared.operation).request.directory,original=join(run,'round-1-impact-initial');
    const readFrames=async(name:string)=>(await readFile(join(original,name),'utf8')).trim().split('\n').map(line=>JSON.parse(line));
    const exit=JSON.parse(await readFile(join(original,'exit.json'),'utf8'));
    const close=(await readFrames('stdin.ndjson')).at(-1),received=await readFrames('stdout.ndjson');
    assert.equal(exit.signal,'SIGTERM');
    assert.equal(close.method,'session/close');
    assert.equal(received.some(frame=>frame.id===close.id&&!frame.method),false);
    assert.equal(received.at(-1).result.stopReason,'end_turn');
  }
  const firstSeatInputs=(await f.calls()).length;
  await f.controls.begin(f.entry.id,prepared.operation);
  const closed=await ended(f,prepared.operation);
  assert.equal(closed.phase,'needs_evidence',JSON.stringify(closed.detail));
  assert.equal(closed.result.reason,reason);
  assert.equal(closed.holdsTarget,false);
  assert.equal(closed.resourcesSettled,true);
  assert.equal(closed.fullStages.at(-1)?.rejectedAgyReport,rejected);
  assert.equal(closed.fullStages.at(-1)?.result,null);
  assert.equal((await peer.calls()).length,count);
  assert.equal((await f.calls()).length,firstSeatInputs);
  assert.equal(closed.fullStages.at(-1)?.key,late?'round-1/impact-exchange':'round-1/impact-initial');
  const stored=f.q.formalReviews().state(prepared.operation);
  if(late){
   const gap:FormalCaptureGap=stored.captureGap!;
   assert.equal(gap.unretainedStage,'round-1/impact-exchange');
   assert.deepEqual(gap.lanes.map(lane=>lane.inputs.length),[2,2]);
   assert.ok(gap.latePeerAttachment);
   verifyCaptureGap(stored.request.directory,gap);
   assert.throws(()=>verifyCaptureGap(stored.request.directory,{
    ...gap,latePeerAttachment:{...gap.latePeerAttachment!,sha256:'0'.repeat(64)}
   }),/formal_capture_gap_originals_unavailable/);
  }
  assert.throws(()=>f.q.formalDeliveryReview(f.item,stored.packet,'fixture'),/formal_delivery_review_required/);
  return;
 }
 assert.equal(report.phase,'pass',JSON.stringify(report.detail));
 if(primaryPermission){
   const primary=report.stages.filter((stage:{role:string})=>stage.role==='reviewer');
   assert.equal(primary.length,2);
   assert.equal(primary[0].sessionId,primary[1].sessionId);
   const path=join(f.q.formalReviews().state(prepared.operation).request.directory,'round-1-correctness-initial','stdin.ndjson');
   const originalFrames=(await readFile(path,'utf8')).trim().split('\n').map(line=>JSON.parse(line));
   assert.deepEqual(originalFrames.filter(frame=>frame.id==='primary-command'),[{id:'primary-command',result:{decision:'accept'}}]);
 }
 assert.equal(report.formalPeerCompany,'Google');
 assert.equal(report.formalPeer,undefined);
 assert.deepEqual(Object.keys(report.result.originalClosure).sort(),['google','openai']);
 const impact=report.stages.filter((stage:{role:string})=>stage.role==='verifier_impact');
 assert.deepEqual(impact.map((stage:{company:string})=>stage.company),['Google','Google']);
 assert.equal(impact[0].sessionId,impact[1].sessionId);
 const calls=await peer.calls();
 assert.equal(calls.length,2);
 const stateForAgy=f.q.formalReviews().state(prepared.operation);
 const originalReport=report.fullStages.find(stage=>stage.key.endsWith('/correctness-initial'))!.result;
 const stage=stateForAgy.stages.find((row:{stage:{role:string}})=>row.stage.role==='verifier_impact')!.stage;
 const prompts=(await readFile(join(stage.directory,'stdin.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line))
   .filter(frame=>frame.method==='session/prompt');
 const wireText=prompts[0].params.prompt[0].text,wireInput=JSON.parse(wireText);
 assert.equal(wireInput.expectedResponse.candidateH,stateForAgy.request.candidate.H);
 assert.equal(stateForAgy.request.agyResponseHeader,2);
 for(const frame of prompts){
   const {serialization}=JSON.parse(frame.params.prompt[0].text).expectedResponse;
   assert.ok(JSON.parse(serialization.exampleString).includes('option="value"'));
 }
 assert.equal(wireInput.expectedResponse.reviewedInputSha256,stateForAgy.request.material.sha256);
 const materialBytes=await readFile(wireInput.taskAndEvidence.originalInput.path);
 const materialInput=JSON.parse(materialBytes.toString());
 assert.equal(stateForAgy.request.stagedAcceptance,true);
 assert.match(materialInput.acceptanceScope,/Split mixed claims/);
 assert.equal(wireInput.taskAndEvidence.acceptanceScope,materialInput.acceptanceScope);
 assert.equal(wireInput.taskAndEvidence.originalInput.sha256,hash(materialBytes));
 assert.equal(wireInput.taskAndEvidence.originalInput.bytes,materialBytes.length);
 assert.deepEqual(wireInput.expectedResponse.schema,materialInput.responseShape);
 assert.equal(materialInput.material.sha256,stateForAgy.request.material.sha256);
 assert.ok(wireText.indexOf('"expectedResponse"')<wireText.indexOf('"taskAndEvidence"'));
 const checkout=wireInput.workspace;
 const {B,H}=stateForAgy.request.candidate;
 assert.equal(await git(checkout,['cat-file','-t',B]),'commit');
 assert.equal(await git(checkout,['merge-base',B,H]),await git(f.entry.objects,['merge-base',B,H]));
 assert.equal(await git(checkout,['rev-list','--count',B+'..'+H]),await git(f.entry.objects,['rev-list','--count',B+'..'+H]));
 const exchange=JSON.parse(prompts[1].params.prompt[0].text).taskAndEvidence;
 assert.equal(exchange.acceptanceScope,materialInput.acceptanceScope);
 const originalExchange=await readFile(exchange.originalInput.path,'utf8');
 assert.equal(JSON.parse(originalExchange).acceptanceScope,materialInput.acceptanceScope);
 assert.ok(originalExchange.includes(originalReport.report));
 assert.notEqual(impact[0].sessionId,report.stages[0].sessionId);
 const state=f.q.formalReviews().state(prepared.operation);
 assert.deepEqual(f.q.formalDeliveryReview(f.item,state.packet,'fixture')!.reports.reviews.map(review=>review.company),['OpenAI','Google']);
});

async function emergencyReviewSettings(f:Awaited<ReturnType<typeof formalFixture>>){
 const executable=f.n.config.codexExecutable,model='gpt-6.2-sol';
 await writeFile(executable,(await readFile(executable,'utf8')).replaceAll('fixture-astra',model));
 const project={account:7,repository:1,nodeId:'R_1'},catalogObservedAt=new Date().toISOString();
 const snapshot:AIPreferenceSnapshot={revision:0,scope:{account:{id:7},repository:{id:1,nodeId:'R_1',fullName:f.live.candidate.repository}},roles:{}};
 (snapshot.roles as Record<string,unknown>).formal_peer={tool:'codex',executable,model,effort:'max',resolvedModel:null,
   role:'formal_peer',project,settingsRevision:0,catalogObservedAt};
 return {snapshot,executable,model,project,catalogObservedAt};
}

for(const sourceChange of ['none','unchanged','moved','stopped','stopped-terminal','stopped-cli-updated','reader-active','owner-renewed','owner-transport','owner-removed','refused','peer-timeout'] as const)test('a native emergency Codex peer checks its original candidate: '+sourceChange,{skip:!process.env.TONGXU_TEST_DOCKER_CONFIG},async t=>{
 const executor=JSON.parse(await readFile(process.env.TONGXU_TEST_DOCKER_CONFIG!,'utf8')) as DockerConfig;
 const ownerScenario=sourceChange==='owner-renewed'||sourceChange==='owner-removed',ownerObservationAgeMs=sourceChange==='owner-transport'?12000:ownerScenario?4500:undefined;
 const {f,peer}=await dualPrograms(t,'pass',executor,undefined,false,'normal',ownerObservationAgeMs);
 const {snapshot,executable}=await emergencyReviewSettings(f);
 const grant=await f.owner.adopt({kind:'delegate',adoption:f.owner.scope.sha,roles:['implementer'],
   targets:[],actions:['implement','test'],paths:[],projectFiles:true,resourceRefs:[],expiresAt:new Date(Date.now()+3600000).toISOString()});
 const catalog=JSON.parse(await readFile(f.catalog,'utf8'));
 catalog.entries[0].repair.allowedPaths=[];
 catalog.entries[0].authorization.implement=grant.sha;catalog.entries[0].authorization.test=grant.sha;
 if(sourceChange==='peer-timeout'){
  const configPath=catalog.entries[0].config.path,config=JSON.parse(await readFile(configPath,'utf8'));
  config.timeoutMs=2000;
  const executorBytes=canonical(config);await writeFile(configPath,executorBytes);
  catalog.entries[0].config.sha256=hash(executorBytes);
 }
 const bytes=canonical(catalog);await writeFile(f.catalog,bytes);
 let executableSource=(await readFile(executable,'utf8')).replace('context.candidate??=context.material.candidate;',
   'context=context.taskAndEvidence??context;context.candidate??=context.material.candidate;');
 const release=join(f.root,'release-native-review');
 if(sourceChange==='peer-timeout')executableSource=executableSource.replace(/finishReview=r=>[^;]+;/,
   "finishReview=r=>{if(!process.cwd().endsWith('impact-project-worktree'))finish(r);};");
 else if(sourceChange!=='none')executableSource=executableSource.replace(/finishReview=r=>[^;]+;/,
   'finishReview=r=>{const check=()=>{if(fs.existsSync('+JSON.stringify(release)+'))finish(r);else setTimeout(check,10);};check();};');
 const storedThread=join(f.root,'stored-native-thread.json'),interrupted=join(f.root,'native-thread-interrupted');
 const stoppedScenario=sourceChange==='stopped'||sourceChange==='stopped-terminal'||sourceChange==='stopped-cli-updated'||sourceChange==='reader-active';
 const interruptedScenario=sourceChange==='moved'||stoppedScenario||sourceChange==='peer-timeout';
 const readerRelease=join(f.root,'release-reader-child'),readerChild=join(f.root,'reader-child.pid');
 if(sourceChange==='reader-active')t.after(()=>writeFile(readerRelease,'release').catch(()=>{}));
 if(interruptedScenario){
  const history=JSON.stringify(storedThread),verified=JSON.stringify(interrupted);
  const launchChild=sourceChange==='reader-active'?`
   if(!fs.existsSync(${JSON.stringify(readerChild)})){
    const child=spawn(process.execPath,['-e','const fs=require("node:fs");const timer=setInterval(()=>{if(fs.existsSync(process.argv[1]))clearInterval(timer);},25);setTimeout(()=>clearInterval(timer),15000).unref();',${JSON.stringify(readerRelease)}],{stdio:'ignore'});
    fs.writeFileSync(${JSON.stringify(readerChild)},String(child.pid));child.unref();
   }`:'';
  const close=sourceChange==='stopped-terminal'?
   "rl.on('close',()=>{if(thread&&current)emit({method:'turn/completed',params:{threadId:thread.id,turn:{id:current,status:'interrupted',items:[]}}});process.exit(0);});":
   "rl.on('close',()=>process.exit(0));";
  executableSource=executableSource.replace("import fs from 'node:fs';","import fs from 'node:fs';import {spawn} from 'node:child_process';")
    .replace("rl.on('line',", close+"rl.on('line',")
    .replace("source:'appServer',cliVersion:","source:'appServer',ephemeral:false,cliVersion:")
    .replace("if(m.method==='thread/start')",`if(m.method==='thread/read'){
     const thread=JSON.parse(fs.readFileSync(${history},'utf8'));
     if(fs.existsSync(${verified}))thread.turns[0].status='interrupted';
     ${launchChild}
     emit({id:m.id,result:{thread}});return;
    }if(m.method==='thread/start')`)
    .replace("current='fixture-turn-'+(++turn);",`current='fixture-turn-'+(++turn);
     fs.writeFileSync(${history},JSON.stringify({...thread,status:{type:'notLoaded'},turns:[{id:current,status:'inProgress',items:[]}]}));`);
 }
 if(sourceChange==='refused')executableSource=executableSource.replace("source:'appServer',cliVersion:","source:'appServer',ephemeral:false,cliVersion:")
  .replace('if(m.params.outputSchema.properties.reviewedInputSha256){',
   "if(m.params.outputSchema.properties.reviewedInputSha256){emit({method:'turn/completed',params:{threadId:thread.id,turn:{id:current,status:'failed',error:{codexErrorInfo:'cyberPolicy',message:'The original fixture policy refusal.'}}}});return;}if(m.params.outputSchema.properties.reviewedInputSha256){");
 await writeFile(executable,executableSource);
 const register=FormalReviews.prototype.register;
 t.mock.method(FormalReviews.prototype,'register',function(this:FormalReviews,...args:Parameters<typeof register>){
  assert.equal(args[2].project.projectFiles,true);
  args[2]={...args[2],nativePrimaryWorkspace:{},nativePeerWorkspace:true,project:{...args[2].project,nativeWorkingTree:true}};
  return register.apply(this,args);
 });
 const {sourceFixture}=await import('../events/source-fixture.js');
 const {sourceTick}=await import('../../src/event-tick.js');
 const remote=['none','refused','peer-timeout'].includes(sourceChange)?null:await sourceFixture(t,f.live.candidate.repository,true);
 if(remote){
  const {H,B,target,repository}=f.live.candidate,{issue}=f.live;
  await remote.change({H,B,target,related:{['repos/'+repository+'/issues/'+issue.number]:{
   number:issue.number,body:issue.body,html_url:issue.url
  }}});
  f.q.events().configure(Buffer.from(canonical({...remote.profile,pollIntervalMs:1000})));
  await sourceTick(f.store);
 }
 f.controls=await FormalReviewControls.load(f.catalog,hash(bytes),f.sources,undefined,remote?undefined:async()=>f.live,
   undefined,undefined,()=>snapshot);
 t.after(()=>f.controls.drain());
 let lostAt=0,restoredAt=0;
 if(sourceChange==='owner-transport'){
   const renew=QueueFormalRoundHost.prototype.renewOwnerSources;
   t.mock.method(QueueFormalRoundHost.prototype,'renewOwnerSources',async function(this:QueueFormalRoundHost){
     try{await renew.call(this);}
     catch(error){
       if(!lostAt&&(error as Error).message==='owner_original_source_unavailable'){
         lostAt=Date.now();
         await writeFile(f.owner.sourcePath,JSON.stringify(f.owner.records));
       }
       throw error;
     }
     if(lostAt)restoredAt=Date.now();
   });
 }
 const prepare=()=>f.controls.prepare(f.entry.id,'native-emergency-codex-peer');
 let prepared;
 if(sourceChange==='unchanged'){
  const lock=new DatabaseSync(join(f.store,'event-controller.sqlite'));
  lock.exec('BEGIN IMMEDIATE');
  let released=false;
  const release=()=>{if(!released){released=true;lock.exec('ROLLBACK');lock.close();}};
  const timer=setTimeout(release,250);
  try{prepared=await prepare();}
  finally{clearTimeout(timer);release();}
 }else prepared=await prepare();
 await f.controls.begin(f.entry.id,prepared.operation);
 if(remote){
  await waitFor(async()=>(await f.calls()).length===1);
 }
 if(stoppedScenario){
  assert.equal((await f.controls.stop(f.entry.id,prepared.operation)).stopped,true);
 }else if(sourceChange==='owner-transport'){
  await writeFile(f.owner.sourcePath,JSON.stringify({transport:'tls'}));
  await waitFor(async()=>!!lostAt);
  await waitFor(async()=>!!restoredAt);
  assert.ok(restoredAt-lostAt<ownerObservationAgeMs!/2);
  assert.equal((await f.calls()).length,1);
  await writeFile(release,'original owner observations restored');
 }else if(sourceChange==='owner-renewed'){
  const hold=remote!.statePath+'.hold-pull';
  const directory=f.q.formalReviews().state(prepared.operation).request.directory;
  const observations=async()=>(await readdir(directory)).filter(name=>name.startsWith('authority-')).sort();
  const before=await observations();
  await writeFile(hold,'hold the current PR GET');
  try{
   await waitFor(()=>exists(hold+'.waiting'));
   await new Promise(resolve=>setTimeout(resolve,ownerObservationAgeMs!+600));
   assert.ok((await observations()).length>before.length,'Owner sources must be checked while the PR GET is still pending');
   const interim=await f.controls.report(f.entry.id,prepared.operation);
   assert.equal(interim.controllerActive,true,JSON.stringify(interim.detail));
   assert.equal((await f.calls()).length,1);
  }finally{await rm(hold,{force:true});}
  await writeFile(release,'allow original result after authority renewal');
 }else if(sourceChange==='owner-removed'){
  const records=structuredClone(f.owner.records),[source]=f.owner.a.sourceRequests(f.entry.authorization.receive);
  delete records[source!.commentId];
  await writeFile(f.owner.sourcePath+'.next',JSON.stringify(records));
  await rename(f.owner.sourcePath+'.next',f.owner.sourcePath);
 }else if(remote){
  // A change between the two PR GETs can end the source check as incomplete.
  const boundary=sourceChange==='moved'?'lastFinishedAt':'lastGoodAt';
  const before=f.q.events().status().subjects[0]![boundary];
  if(sourceChange==='moved')await remote.change({H:'d'.repeat(40)});
  await waitFor(async()=>f.q.events().status().subjects[0]![boundary]!==before);
  if(sourceChange==='unchanged')await writeFile(release,'allow original result');
 }
 const report=await ended(f,prepared.operation);
 if(sourceChange==='refused'){
  assert.equal(report.phase,'waiting');
  assert.equal(report.detail?.reason,'native_model_cyber_policy_refused');
  assert.equal(report.result,null);
  const original=f.q.formalReviews().state(prepared.operation).stages[0];
  assert.equal(report.fullStages[0].result,null);
  assert.equal(report.fullStages[0].refusal.message,'The original fixture policy refusal.');
  assert.equal(report.fullStages[0].refusal.inputSha256,original.stage.inputSha256);
  await f.controls.drain();
  f.controls=await FormalReviewControls.load(f.catalog,hash(bytes),f.sources,undefined,async()=>f.live,undefined,undefined,()=>snapshot);
  const reopened=await f.controls.report(f.entry.id,prepared.operation);
  assert.deepEqual(reopened.fullStages,report.fullStages);
  assert.equal(reopened.canCheckRefusedReview,true);
  const directory=f.q.formalReviews().state(prepared.operation).request.directory;
  const changed=join(directory,'project','workspace','unverified-review-change');
  await writeFile(changed,'Unaccounted checkout change');
  await f.controls.begin(f.entry.id,prepared.operation);
  const blocked=await ended(f,prepared.operation);
  assert.equal(blocked.detail?.reason,'native_model_cyber_policy_refused');
  assert.equal(blocked.detail?.closeoutReason,'formal_original_refused_review_unverified');
  assert.equal(blocked.holdsTarget,true);
  await rm(changed);
  await f.controls.stop(f.entry.id,prepared.operation);
  await f.controls.begin(f.entry.id,prepared.operation);
  const settled=await ended(f,prepared.operation);
  assert.equal(settled.phase,'needs_evidence',JSON.stringify(settled.detail));
  assert.equal(settled.result.reason,'native_model_cyber_policy_refused');
  assert.deepEqual(settled.detail,{reason:'native_model_cyber_policy_refused'});
  assert.equal(settled.holdsTarget,false);
  assert.equal(settled.resourcesSettled,true);
  assert.equal(settled.stopped,true);
  assert.deepEqual(settled.fullStages,reopened.fullStages);
  await f.controls.begin(f.entry.id,prepared.operation);
  assert.deepEqual((await f.controls.report(f.entry.id,prepared.operation)).result,settled.result);
  assert.equal((await f.calls()).length,1);
  assert.equal((await peer.calls()).length,0);
  assert.ok(!(await readdir(directory)).some(name=>name.startsWith('interrupted-review-read-')));
  return;
 }
 if(sourceChange==='owner-removed'){
  assert.equal(report.phase,'waiting');
  assert.equal(report.detail?.reason,'fresh_exact_owner_source_required');
  assert.equal(report.canCheckInterruptedReview,true);
  assert.equal(report.holdsTarget,true);
  assert.equal((await f.calls()).length,1);
  assert.equal((await peer.calls()).length,0);
  return;
 }
 if(interruptedScenario){
  assert.equal(report.phase,'waiting');
  const reason=sourceChange==='peer-timeout'?'executor_wait_timeout':
    stoppedScenario?'formal_original_execution_stopped_or_unknown':'formal_candidate_no_longer_current';
  const originalInputs=sourceChange==='peer-timeout'?2:1;
  assert.equal(report.detail?.reason,reason);
  if(stoppedScenario){
   await f.controls.drain();
   f.controls=await FormalReviewControls.load(f.catalog,hash(bytes),f.sources,undefined,undefined,undefined,undefined,()=>snapshot);
   assert.equal((await f.controls.report(f.entry.id,prepared.operation)).stopped,true);
  }
  if(sourceChange==='stopped-terminal'){
   const original=f.q.formalReviews().state(prepared.operation).stages[0]!;
   const stdout=(await readFile(join(original.stage.directory,'stdout.ndjson'),'utf8')).trim().split('\n')
     .map(line=>JSON.parse(line));
   const terminals=stdout.filter(frame=>frame.method==='turn/completed');
   assert.equal(terminals.length,1);
   assert.equal(terminals[0].params.turn.status,'interrupted');
  }
  assert.deepEqual(report.stages.map((stage:{dispatched:boolean;returned:boolean})=>[stage.dispatched,stage.returned]),
    sourceChange==='peer-timeout'?[[true,true],[true,false]]:[[true,false]]);
  assert.equal(report.holdsTarget,true);
  assert.equal(report.canCheckInterruptedReview,true);
  if(sourceChange==='reader-active')await writeFile(interrupted,'authoritative fixture terminal');
  await f.controls.begin(f.entry.id,prepared.operation);
  const unknown=await ended(f,prepared.operation);
  assert.equal(unknown.phase,'waiting');
  assert.equal(unknown.detail?.reason,'formal_original_interrupted_review_unverified');
  assert.equal(unknown.holdsTarget,true);
  assert.equal((await f.calls()).length,originalInputs);
  if(sourceChange==='reader-active'){
   const directory=f.q.formalReviews().state(prepared.operation).request.directory;
   const first=(await readdir(directory)).find(name=>name.startsWith('interrupted-review-read-'))!;
   const {pid}=JSON.parse(await readFile(join(directory,first,'process.json'),'utf8'));
   assert.ok(!ownedProcessGroupEnded(pid),'the reader process group still owns its helper');
   await writeFile(readerRelease,'release');
   await waitFor(async()=>ownedProcessGroupEnded(pid));
  }else await writeFile(interrupted,'authoritative fixture terminal');
  if(sourceChange==='stopped-cli-updated')
   await writeFile(executable,(await readFile(executable,'utf8'))+'\n// Updated installation at the same path.\n');
  await f.controls.begin(f.entry.id,prepared.operation);
  const settled=await ended(f,prepared.operation);
  assert.equal(settled.phase,'needs_evidence',JSON.stringify(settled.detail));
  assert.equal(settled.result.reason,'formal_original_native_turn_interrupted');
  assert.equal(settled.holdsTarget,false);
  if(sourceChange==='peer-timeout')assert.deepEqual(settled.fullStages[0],report.fullStages[0]);
  assert.equal(settled.resourcesSettled,true);
  const directory=f.q.formalReviews().state(prepared.operation).request.directory;
  const reads=async()=>(await readdir(directory)).filter(name=>name.startsWith('interrupted-review-read-')).sort();
  const originals=await reads();
  assert.equal(originals.length,2);
  if(sourceChange==='stopped-cli-updated'){
   const capture=join(directory,'round-1-correctness-initial');
   const original=JSON.parse(await readFile(join(capture,'launch.json'),'utf8'));
   const reader=JSON.parse(await readFile(join(directory,settled.result.captureGap.interruptedReadback.name,'launch.json'),'utf8'));
   assert.equal(reader.command,original.command);
   assert.equal(reader.executableSelection.realpath,original.executableSelection.realpath);
   assert.notEqual(reader.executableSelection.sha256,original.executableSelection.sha256);
  }
  await f.controls.begin(f.entry.id,prepared.operation);
  assert.deepEqual(await reads(),originals);
  assert.equal((await f.calls()).length,originalInputs);
  assert.equal((await peer.calls()).length,0);
  return;
 }
 if(report.phase!=='pass'){
  const state=f.q.formalReviews().state(prepared.operation);
  const capture=join(state.request.directory,'round-1-impact-initial');
  const metadata=JSON.parse(await readFile(join(capture,'native-project.json'),'utf8').catch(()=>'null'));
  const wire=(await readFile(join(capture,'stdin.ndjson'),'utf8').catch(()=>'' )).trim().split('\n').filter(Boolean).map(line=>JSON.parse(line));
  t.diagnostic(JSON.stringify({metadata,thread:wire.find(frame=>frame.method==='thread/start')?.params,
    stage:state.stages.map((s:{stage:{key:string};returned?:unknown})=>({key:s.stage.key,returned:!!s.returned})),
    turns:wire.filter(frame=>frame.method==='turn/start').map(frame=>({model:frame.params.model,effort:frame.params.effort}))}));
 }
 assert.equal(report.phase,'pass',JSON.stringify(report.detail));
 assert.equal(report.result.formalPeer.crossCompany,false);
 assert.equal((await peer.calls()).length,0);
 const state=f.q.formalReviews().state(prepared.operation);
 const read=async(lane:string)=>{
  const directory=join(state.request.directory,'round-1-'+lane+'-initial');
  const wire=(await readFile(join(directory,'stdin.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line));
  const start=wire.find(row=>row.method==='thread/start').params,turns=wire.filter(row=>row.method==='turn/start');
  assert.equal(start.baseInstructions,undefined);assert.equal(start.dynamicTools,undefined);
  assert.equal(await git(start.cwd,['rev-parse','HEAD']),state.request.candidate.H);
  assert.equal(turns.length,2);
  return {workspace:start.cwd,inputs:turns.map(turn=>JSON.parse(turn.params.input[0].text))};
 };
 const [primary,second]=await Promise.all([read('correctness'),read('impact')]);
 assert.notEqual(primary.workspace,second.workspace);
 assert.notEqual(primary.inputs[0].rolePolicy.text,second.inputs[0].rolePolicy.text);
 assert.deepEqual((await f.controls.report(f.entry.id,prepared.operation)).result,report.result);
});

test('explicit Codex formal peer freezes a distinct read-only session and can later return to Moonshot',async t=>{
 const {f,peer}=await dualPrograms(t,'pass');
 const {snapshot,executable,model,project,catalogObservedAt}=await emergencyReviewSettings(f);
 const fallback={tool:'kimi' as const,executable:peer.binary,model:'fixture/model-next',effort:'future-depth',resolvedModel:null,
   role:'verifier_impact' as const,project,settingsRevision:0,catalogObservedAt};
 const codex={...fallback,tool:'codex' as const,executable,model,effort:'max'};
 const roles=snapshot.roles as Record<string,unknown>;
 const explicit=roles.formal_peer;
 delete roles.formal_peer;roles.verifier_impact=codex;
 const open=async()=>FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
   undefined,undefined,()=>snapshot);
 f.controls=await open();
 await assert.rejects(f.controls.prepare(f.entry.id,'wrong-role'),/formal_peer_selection_invalid/);
 roles.verifier_impact=fallback;
 (snapshot as {errors?:Record<string,string>}).errors={formal_peer:'ai_selected_provider_unavailable'};
 await assert.rejects(f.controls.prepare(f.entry.id,'unavailable-explicit-peer'),/ai_selected_provider_unavailable/);
 delete snapshot.errors;
 assert.deepEqual(f.q.formalReviews().forEntry(f.entry.id),[]);
 assert.equal((await f.calls()).length,0);
 roles.formal_peer=explicit;
 const [option]=await f.controls.state();assert.ok(option&&'nextFormalPeer' in option);
 assert.equal(option.nextFormalPeer?.model,model);
 const request=await f.controls.prepare(f.entry.id,'explicit-emergency');
 assert.deepEqual(request.formalPeer,{mode:'same_company_codex',company:'OpenAI',role:'formal_peer',
   label:'临时应急 · 同公司不同提示',model,effort:'max',crossCompany:false});
 // Restore the ordinary setting before start. This operation still consumes its own frozen selection.
 delete roles.formal_peer;roles.verifier_impact=fallback;
 await f.controls.begin(f.entry.id,request.operation);
 const report=await ended(f,request.operation);
 assert.equal(report.phase,'pass',JSON.stringify(report.detail));
 assert.deepEqual(report.result.formalPeer,request.formalPeer);
 assert.ok(report.result.originalClosure.codexPeer);
 assert.deepEqual(Object.keys(report.result.originalClosure).sort(),['codexPeer','openai']);
 const state=f.q.formalReviews().state(request.operation);
 const lane=(seat:string)=>join(state.request.directory,'round-1-'+seat+'-initial');
 const frames=async(seat:string)=> (await readFile(join(lane(seat),'stdin.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line));
 const a=await frames('correctness'),b=await frames('impact'),start=(wire:any[])=>wire.find(frame=>frame.method==='thread/start').params;
 assert.notEqual(start(a).baseInstructions,start(b).baseInstructions);
 assert.deepEqual(report.effectiveSystems,{correctness:start(a).baseInstructions,peer:start(b).baseInstructions});
 for(const wire of [a,b])assert.match(start(wire).baseInstructions,/CONTROLLING MODE.*临时应急 · 同公司不同提示/);
 assert.equal(start(b).model,model);assert.equal(start(b).config.model_reasoning_effort,'max');
 assert.deepEqual(start(b).dynamicTools,[]);assert.equal(start(b).sandbox,'read-only');
 assert.equal(b.filter(frame=>frame.method==='turn/start').length,2);
 assert.ok(state.stages.filter((stage:any)=>stage.stage.role==='verifier_impact').every((stage:any)=>
   stage.returned.proof.native.role==='formal_peer'&&stage.returned.proof.native.model===model&&stage.returned.proof.native.company==='OpenAI'));
 assert.notEqual(report.result.originalClosure.openai.sessionId,report.result.originalClosure.codexPeer.sessionId);
 assert.notEqual(JSON.parse(await readFile(join(lane('correctness'),'binding.json'),'utf8')).threadId,
   JSON.parse(await readFile(join(lane('impact'),'binding.json'),'utf8')).threadId);
 assert.equal((await peer.calls()).length,0);
 // A current emergency result, including one copied into a later operation,
 // cannot qualify even if the later request claims to use ordinary seats.
 const forEntry=FormalReviews.prototype.forEntry;
 const nativeState={...state,request:{...state.request,executionKind:'native_capture',
   candidate:{...state.request.candidate,repository:'wlvh/tongxu'},project:{...state.request.project,demonstrationFixture:false}}};
 let releaseHistory=[nativeState];
 const fakeHistory=t.mock.method(FormalReviews.prototype,'forEntry',()=>releaseHistory);
 const status=t.mock.method(QueueStore.prototype,'status',()=>assert.fail('current emergency result reached the release packet check'));
 try{
   const revision=nativeState.request.workflowReview.correctness.revision;
   assert.equal(await f.controls.workflowReleaseProof(revision,nativeState.request.candidate.H,hash('fixed runtime')),null);
   releaseHistory=[nativeState,{...nativeState,operation:randomUUID(),
     request:{...nativeState.request,peerMode:undefined,previousOperation:nativeState.operation}}];
   assert.equal(await f.controls.workflowReleaseProof(revision,nativeState.request.candidate.H,hash('fixed runtime')),null);
 }finally{status.mock.restore();fakeHistory.mock.restore();}
 assert.equal(FormalReviews.prototype.forEntry,forEntry);
 await f.controls.drain();f.controls=await open();
 const before=await f.calls();
 assert.deepEqual((await f.controls.report(f.entry.id,request.operation)).result,report.result);
 await f.controls.begin(f.entry.id,request.operation);
 assert.deepEqual(await f.calls(),before);
 const ordinary=await f.controls.prepare(f.entry.id,'later-cross-company-same-head');
 assert.equal(ordinary.formalPeer,undefined);
 await f.controls.begin(f.entry.id,ordinary.operation);
 const final=await ended(f,ordinary.operation);
 assert.equal(final.phase,'pass',JSON.stringify(final.detail));
 assert.ok(final.result.originalClosure.moonshot);
 assert.equal(final.result.formalPeer,undefined);
});

for(const change of ['Codex to Kimi','Kimi to Codex','Kimi model','Kimi effort'] as const)test('settled evidence gap permits explicit second seat change: '+change,async t=>{
 const {f,peer}=await dualPrograms(t,'pass'),{snapshot,executable,project,catalogObservedAt}=await emergencyReviewSettings(f);
 const codex=snapshot.roles.formal_peer!;
 const kimi={tool:'kimi' as const,executable:peer.binary,model:'fixture/model-next',effort:'future-depth',resolvedModel:null,
   role:'formal_peer' as const,project,settingsRevision:0,catalogObservedAt};
 const choice=change==='Codex to Kimi'?kimi:change==='Kimi to Codex'?codex:
   change==='Kimi model'?{...kimi,model:'fixture/model-a'}:{...kimi,effort:'max'};
 snapshot.roles.formal_peer=change==='Codex to Kimi'?codex:kimi;
 const originalCode=await readFile(executable,'utf8');
 assert.match(originalCode,/incomplete="pass"==='incomplete'/);
 await writeFile(executable,originalCode.replace(/incomplete="pass"==='incomplete'/,"incomplete=context.phase==='initial-report-exchange'"));
 const controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,undefined,undefined,()=>snapshot);
 f.controls=controls;
 const ready=await controls.prepare(f.entry.id,'before-second-seat-change');
 const initialChoice=snapshot.roles.formal_peer;
 snapshot.roles.formal_peer=choice;
 await controls.begin(f.entry.id,ready.operation);
 await assert.rejects(controls.prepare(f.entry.id,'in-flight-seat-change'),/formal_original_operation_active_or_unknown/);
 snapshot.roles.formal_peer=initialChoice;
 const report=await ended(f,ready.operation);
 assert.equal(report.phase,'needs_evidence',JSON.stringify(report.detail));
 const records=f.q.formalReviews(),old=records.state(ready.operation);
 assert.equal(old.resourcesSettled,true);
 assert.equal(old.holdsTarget,false);
 assert.ok(old.stages.every((s:any)=>s.dispatched&&s.returned));
 assert.equal(old.stages.length,4);
 // Changes to settingsRevision and an unrelated role do not change the frozen peer.
 snapshot.revision++;
 snapshot.roles.formal_peer={...snapshot.roles.formal_peer,settingsRevision:snapshot.revision};
 snapshot.roles.implementer={...codex,role:'implementer',settingsRevision:snapshot.revision};
 await assert.rejects(controls.prepare(f.entry.id,'unrelated-settings'),/formal_original_operation_active_or_unknown/);
 snapshot.roles.formal_peer={...choice,settingsRevision:snapshot.revision};
 assert.equal((await controls.prepare(f.entry.id,'before-second-seat-change')).operation,ready.operation);
 const before=await f.calls(),oldCapture=join(old.request.directory,'round-1-impact-initial','exit.json'),held=oldCapture+'.held';
 await rename(oldCapture,held);
 try{await assert.rejects(controls.prepare(f.entry.id,'missing-exit'),/formal_original_operation_active_or_unknown/);}
 finally{await rename(held,oldCapture);}
 const revoke=join(old.request.directory,'revoked.json');
 await writeFile(revoke,'{}');
 try{await assert.rejects(controls.prepare(f.entry.id,'revoked-seat'),/formal_original_operation_active_or_unknown/);}
 finally{await rm(revoke);}
 await assert.rejects(controls.prepare(f.entry.id,'background-seat-change',undefined,false),/formal_original_operation_active_or_unknown/);
 assert.deepEqual(await f.calls(),before);
 const next=await controls.prepare(f.entry.id,'after-second-seat-change');
 assert.notEqual(next.operation,ready.operation);
 const nextState=records.state(next.operation);
 assert.deepEqual(nextState.request.aiSelections.verifier_impact,snapshot.roles.formal_peer);
 assert.deepEqual(nextState.request.candidate,old.request.candidate);
 assert.deepEqual(await f.calls(),before);
 await controls.begin(f.entry.id,next.operation);
 const after=await ended(f,next.operation);
 assert.equal(after.phase,'needs_evidence',JSON.stringify(after.detail));
 const impact=records.stage(next.operation,'round-1/impact-initial').returned!.proof.native;
 assert.equal(impact.company,choice.tool==='codex'?'OpenAI':'Moonshot');
 assert.equal(impact.model,choice.model);
 const wire=await readFile(join(nextState.request.directory,'round-1-impact-initial','stdin.ndjson'),'utf8');
 if(change==='Kimi effort')assert.match(wire,/"value":"max"/);
 assert.deepEqual(records.state(ready.operation).request,old.request);
 assert.deepEqual(records.state(ready.operation).terminal,old.terminal);
});

for(const version of ['single','single linked work','dual old seal','dual sealed'] as const)test('explicit compatibility review preserves the original closed PASS '+version,async t=>{
 const {f,peer}=await dualPrograms(t,'pass'),{snapshot}=await emergencyReviewSettings(f);
 const linked=version==='single linked work',candidate=f.live.candidate;
 const work=linked?{id:randomUUID(),account:7,repository:1,nodeId:'R_ORIGINAL_WORK',
   target:{source:'original-work',requestId:'adopted-work',task:hash('original-work'),operation:randomUUID()}}:undefined;
 const testProof={testPlan:f.entry.repair.testPlan,testPlanSha256:f.entry.repair.testPlanSha256,dependencyHash:null};
 const binding:FormalCombinationBinding|undefined=work?{kind:'direct',workId:work.id,version:1,issueBodySha256:hash(f.live.issue.body),H:candidate.H,
   source:{repository:candidate.repository,H0:candidate.B,H:candidate.H,B:candidate.B,target:candidate.target},
   criteria:{requestId:work.target.requestId,testPlanSha256:testProof.testPlanSha256,
     requirements:{goal:'Original adopted work',acceptance:['Use its registered plan'],requirementSha256:hash('original requirement')}}}:undefined;
 let permitTest=true;
 const verify=linked?async(actual:FormalCombinationBinding,readTest?:boolean)=>{
   assert.deepEqual(actual,binding);
   return Object.assign(()=>{},readTest&&permitTest?{test:testProof}:{});
 }:undefined;
 if(linked){
   const roles=snapshot.roles as Record<string,unknown>,second=snapshot.roles.formal_peer!;
   roles.formal_peer={...second,tool:'kimi',executable:peer.binary,model:'fixture/model-next',effort:'future-depth'};
 }
 const dual=JSON.parse(await readFile(f.catalog,'utf8')),oldCatalog=structuredClone(dual);
 if(!version.startsWith('dual'))delete oldCatalog.entries[0].workflowContract;
 const controller=async(catalog:any)=>{
   await writeFile(f.catalog,canonical(catalog));
   return FormalReviewControls.load(f.catalog,hash(canonical(catalog)),f.sources,undefined,async()=>f.live,undefined,undefined,()=>snapshot,undefined,verify);
 };
 await f.controls.drain();
 f.controls=await controller(oldCatalog);
 const ready=await f.controls.prepare(f.entry.id,'original-pass',undefined,true,linked?candidate:undefined,work,binding);
 await f.controls.begin(f.entry.id,ready.operation);
 assert.equal((await ended(f,ready.operation)).phase,'pass');
 const records=f.q.formalReviews();
 if(version==='dual old seal'){
   // Recreate the earlier writer that persisted the result before there was
   // a terminal capture seal, including its original record hash.
   const db=new DatabaseSync(join(f.store,'queue.sqlite'));
   try{
     rewriteFormalTerminal(db,ready.operation,result=>{
       assert.ok(result.originalClosure);
       delete result.originalClosure;
     });
   }finally{db.close();}
 }
 const old=records.state(ready.operation),oldCalls=await f.calls();
 assert.equal(old.holdsTarget,false);assert.equal(old.resourcesSettled,true);
 if(linked){
   assert.deepEqual(old.request.projectCombination,binding);
   assert.equal(old.request.projectWork,undefined);
   assert.equal(old.request.projectWorkTest,undefined);
 }
 if(version==='dual old seal')assert.equal(old.terminal?.result.reason,'formal_dual_terminal_capture_missing');
 await f.controls.drain();const controls=f.controls=await controller(dual);
 const prepare=(id:string,explicit=true,selected=work)=>controls.prepare(f.entry.id,id,undefined,explicit,linked?candidate:undefined,selected,binding);
 await assert.rejects(prepare('not-explicit',false),/formal_original_operation_active_or_unknown/);
 if(work){
   await assert.rejects(prepare('another-work',true,{...work,id:randomUUID()}),/formal_original_operation_active_or_unknown/);
   permitTest=false;
   try{await assert.rejects(prepare('test-source-missing'),/formal_project_work_test_source_unverified/);}
   finally{permitTest=true;}
 }
 const lane=old.stages[0].stage.directory,exit=join(lane,'exit.json'),hidden=exit+'.fixture-missing';
 await rename(exit,hidden);
 try{await assert.rejects(prepare('evidence-missing'),/formal_original_operation_active_or_unknown/);}
 finally{await rename(hidden,exit);}
 const next=await prepare('explicit-new');
 assert.notEqual(next.operation,ready.operation);
 assert.equal((await prepare('explicit-new')).operation,next.operation);
 await assert.rejects(prepare('while-new-active'),/formal_original_operation_active_or_unknown|claim/);
 assert.deepEqual(await f.calls(),oldCalls);
 assert.deepEqual(records.state(ready.operation).request,old.request);
 assert.deepEqual(records.state(ready.operation).terminal,old.terminal);
 assert.equal(records.state(next.operation).request.material.sha256,old.request.material.sha256);
 if(work){
   assert.deepEqual(records.state(next.operation).request.projectWork,work);
   assert.deepEqual(records.state(next.operation).request.projectWorkTest,testProof);
   assert.equal(records.state(next.operation).request.aiSelections.verifier_impact.tool,'kimi');
   assert.deepEqual(records.forWorkTarget(f.entry.id,work.target).map(row=>row.operation),[next.operation]);
   assert.equal((await controls.report(f.entry.id,ready.operation)).phase,'pass');
 }
 await controls.begin(f.entry.id,next.operation);
 assert.equal((await ended(f,next.operation)).phase,'pass');
});

test('formal supplement lookup isolates missing historical evidence by its recorded work target',async t=>{
 const a=await formalFixture(t,'pass'),b=await formalFixture(t,'pass');
 const prior=await a.controls.prepare(a.entry.id,'unrelated-original');
 await a.controls.begin(a.entry.id,prior.operation);
 assert.equal((await ended(a,prior.operation)).phase,'pass');
 const target={source:'known-ordinary-work',requestId:'owned-request',task:hash('original bound work'),operation:randomUUID()};
 const work={id:randomUUID(),account:7,repository:1,nodeId:'R_1',target};
 const path=join(b.root,'separate-formal-entries.json');
 const currentEntry={...b.entry,id:'current-owner',source:'b',workflowContract:'coding-loop-v2'};
 const bytes=canonical({schemaVersion:1,kind:'tongxu-formal-review-catalog',
   entries:[{...a.entry,source:'a'},currentEntry]});
 await writeFile(path,bytes);
 const {snapshot}=await emergencyReviewSettings(b);
 const controls=await FormalReviewControls.load(path,hash(bytes),[{...a.sources[0]!,id:'a'},{...b.sources[0]!,id:'b'}],undefined,async()=>b.live,
   undefined,undefined,()=>snapshot);
 const active=await controls.prepare(currentEntry.id,'current-work',undefined,true,b.live.candidate,work);
 const remove=(store:string,operation:string,kind:string)=>{
   const db=new DatabaseSync(join(store,'queue.sqlite'));
   try{
     const row=db.prepare('SELECT data FROM events WHERE object=? AND kind=?').get(operation,kind) as any;
     const sha=JSON.parse(row.data).sha256 as string;
     const preserved=Buffer.from((db.prepare('SELECT bytes FROM blobs WHERE hash=?').get(sha) as any).bytes);
     db.prepare('DELETE FROM blobs WHERE hash=?').run(sha);
     return ()=>{const db=new DatabaseSync(join(store,'queue.sqlite'));try{db.prepare('INSERT INTO blobs VALUES(?,?)').run(sha,preserved);}finally{db.close();}};
   }finally{db.close();}
 };
 const aCatalog=await readFile(a.catalog,'utf8'),standalone=await FormalReviewControls.load(a.catalog,hash(aCatalog),a.sources);
 const restoreA=remove(a.store,prior.operation,'formal_review_terminal'),restoreRegistrationA=remove(a.store,prior.operation,'formal_review_registered');
 try{
   assert.equal(await standalone.workRepairInbox(target,randomUUID(),'Unrelated history must not block this work'),null);
   const pending=await controls.workRepairInbox(target,randomUUID(),'A related in-flight reviewer still owns the work');
   assert.equal(pending?.operation,active.operation);
   assert.equal(pending?.owned,true);
   const restoreB=remove(b.store,active.operation,'formal_review_registered');
   try{await assert.rejects(controls.workRepairInbox(target,randomUUID(),'Required work evidence is missing'),/formal_original_missing_or_changed/);}
   finally{restoreB();}
 }finally{restoreRegistrationA();restoreA();await standalone.drain();await controls.drain();}
});

test('settled evidence gap permits explicit second seat change after a proved no-change repair',async t=>{
 const {f,peer}=await dualPrograms(t,'fix-late-approved'),{snapshot,project,catalogObservedAt}=await emergencyReviewSettings(f);
 const emergency=snapshot.roles.formal_peer!;
 const controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,undefined,undefined,()=>snapshot);
 f.controls=controls;
 const ready=await controls.prepare(f.entry.id,'original-no-change');
 await controls.begin(f.entry.id,ready.operation);
 const report=await ended(f,ready.operation);
 assert.equal(report.phase,'needs_evidence',JSON.stringify(report.detail));
 assert.equal(report.result.report.decision,'no_change');
 const records=f.q.formalReviews(),original=records.state(ready.operation),effect=join(original.request.directory,'project','workspace','.git','tongxu-writer.json');
 snapshot.roles.formal_peer={...emergency,tool:'kimi',executable:peer.binary,model:'fixture/model-next',effort:'future-depth',project,catalogObservedAt};
 await writeFile(effect,'{}');
 try{await assert.rejects(controls.prepare(f.entry.id,'blocked-by-write-claim'),/formal_original_operation_active_or_unknown/);}
 finally{await rm(effect);}
 const next=await controls.prepare(f.entry.id,'new-after-no-change');
 assert.notEqual(next.operation,ready.operation);
 assert.equal(records.state(next.operation).request.aiSelections.verifier_impact.tool,'kimi');
 assert.deepEqual(records.state(ready.operation).terminal,original.terminal);
});

test('formal peer Codex cold partial reports require explicit proof of ended sessions',async t=>{
 const {f}=await dualPrograms(t,'pass'),{snapshot}=await emergencyReviewSettings(f);
 const controls=async()=>FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
   undefined,undefined,()=>snapshot);
 f.controls=await controls();
 const prepared=await f.controls.prepare(f.entry.id,'codex-peer-cold');
 const beforeExchange=FormalReviews.prototype.prepareStage;
 const wait=t.mock.method(FormalReviews.prototype,'prepareStage',function(this:FormalReviews,...args:Parameters<typeof beforeExchange>){
   if(args[1].key==='round-1/correctness-exchange')throw new Error('fixture_wait_before_exchange');
   return beforeExchange.apply(this,args);
 });
 await f.controls.begin(f.entry.id,prepared.operation);
 assert.equal((await ended(f,prepared.operation)).detail.reason,'fixture_wait_before_exchange');
 wait.mock.restore();
 const originals=await f.calls();
 assert.equal(originals.length,2);
 await f.controls.drain();f.controls=await controls();
 await f.controls.begin(f.entry.id,prepared.operation);
 const waiting=await ended(f,prepared.operation);
 assert.equal(waiting.phase,'waiting');
 assert.equal(waiting.detail.reason,'formal_original_reviewer_context_not_owned');
 assert.deepEqual(await f.calls(),originals);
 const reopened=await f.controls.replaceEndedDual(f.entry.id,prepared.operation,1);
 assert.equal(reopened.executionRound,2);
 assert.deepEqual(reopened.formalPeer,prepared.formalPeer);
 await f.controls.begin(f.entry.id,prepared.operation);
 const final=await ended(f,prepared.operation);
 assert.equal(final.phase,'pass',JSON.stringify(final.detail));
 const stage=f.q.formalReviews().state(prepared.operation).stages;
 const identities=['round-1/impact-initial','round-2/impact-initial'].map(key=>
   stage.find((row:any)=>row.stage.key===key).returned.proof.native);
 assert.notEqual(identities[0].sessionId,identities[1].sessionId);
 assert.notEqual(identities[0].threadId,identities[1].threadId);
});

test('formal peer Codex revocation blocks the registered first input and cold replay',async t=>{
 const {f,peer}=await dualPrograms(t,'pass'),{snapshot}=await emergencyReviewSettings(f);
 f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
   undefined,undefined,()=>snapshot);
 const prepared=await f.controls.prepare(f.entry.id,'codex-peer-revoked');
 await assertFormalImpactRevoked(t,f,prepared.operation,'round-1/impact-initial',undefined,true);
 assert.equal((await peer.calls()).length,0);
});

test('formal peer Codex capture limit closes both owners with zero peer inputs',async t=>{
 const {f,peer}=await dualPrograms(t,'pass'),{snapshot}=await emergencyReviewSettings(f);
 f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
   undefined,undefined,()=>snapshot);
 const turn=BoundedCodexSession.prototype.turn;
 t.mock.method(BoundedCodexSession.prototype,'turn',function(this:BoundedCodexSession,...args:Parameters<typeof turn>){
   const budget=args[3];
   if(this.o.directory.endsWith('-impact-initial')&&budget)
     args[3]={...budget,accept:growth=>budget.accept({...growth,'stdin.ndjson':16*1024*1024})};
   return turn.apply(this,args);
 });
 const prepared=await f.controls.prepare(f.entry.id,'codex-peer-bounded');
 await f.controls.begin(f.entry.id,prepared.operation);
 const result=await ended(f,prepared.operation);
 assert.equal(result.phase,'needs_evidence',JSON.stringify(result.detail));
 assert.equal(result.result.reason,'formal_review_capture_budget');
 assert.equal(result.result.captureGap.peerMode,'same_company_codex');
 assert.deepEqual(result.result.captureGap.lanes.map((lane:any)=>[lane.role,lane.inputs.length]),[['reviewer',1],['verifier_impact',0]]);
 assert.equal(result.ownsOriginalSessions,false);
 assert.equal((await f.calls()).length,1);assert.equal((await peer.calls()).length,0);
});

for(const mode of ['same peer','tamper','regular release','late release gate'] as const)test(
 'formal peer Codex repair '+({ 'same peer':'checks the original closed peer and reviews the published successor',tamper:'checks the original closed peer at write admission','regular release':'can release after an independent regular review of the published fix','late release gate':'rechecks a committed stop or changed original at the final adoption write'}[mode]),
 {skip:mode.endsWith('release')&&!process.env.TONGXU_TEST_DOCKER_CONFIG||mode==='late release gate'&&!process.env.TONGXU_TEST_DOCKER_CONFIG,timeout:240000},async t=>{
 const tamper=mode==='tamper',regularRelease=mode==='regular release'||mode==='late release gate';
 const endpoint=process.env.TONGXU_TEST_DOCKER_CONFIG?
   JSON.parse(await readFile(process.env.TONGXU_TEST_DOCKER_CONFIG,'utf8')).endpoint:undefined;
 const docker: DockerConfig=regularRelease?JSON.parse(await readFile(process.env.TONGXU_TEST_DOCKER_CONFIG!,'utf8')):
   (await dockerProtocolFixture(t,endpoint)).config;
 const {f,peer}=await dualPrograms(t,'fix',docker),{snapshot,project,catalogObservedAt}=await emergencyReviewSettings(f);
 if(regularRelease){
   const plan=JSON.parse(await readFile(f.entry.repair.testPlan,'utf8'));
   plan.tools[0].argv=[docker.node,'--input-type=module','--eval',
     "import fs from 'node:fs';import assert from 'node:assert/strict';if(fs.existsSync('test.mjs'))await import('./test.mjs');else assert.ok(fs.existsSync('sample.js'));"];
   const bytes=canonical(plan),catalog=JSON.parse(await readFile(f.catalog,'utf8'));
   catalog.entries[0].repair.testPlanSha256=hash(bytes);
   await writeFile(f.entry.repair.testPlan,bytes);await writeFile(f.catalog,canonical(catalog));
 }
 f.controls=await FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,async()=>f.live,
   undefined,undefined,()=>snapshot);
 const prepared=await f.controls.prepare(f.entry.id,'codex-peer-repair');
 if(tamper){
   const handoff=RepairTools.prototype.handoff;
   t.mock.method(RepairTools.prototype,'handoff',async function(this:RepairTools,...args:Parameters<typeof handoff>){
     const directory=f.q.formalReviews().state(prepared.operation).request.directory;
     await writeFile(join(directory,'round-1-impact-initial','thread.json'),'{}');
     return handoff.apply(this,args);
   });
 }
 await f.controls.begin(f.entry.id,prepared.operation);
 const report=await ended(f,prepared.operation);
 const state=f.q.formalReviews().state(prepared.operation);
 const stages=state.stages as Array<ReturnType<FormalReviews['stage']>>;
 const impact=stages.filter(s=>s.stage.role==='verifier_impact');
 assert.ok(impact.some(s=>s.stage.key==='round-1/impact-1'&&s.returned?.proof.native.role==='formal_peer'));
 assert.equal(new Set(impact.map(s=>s.returned?.proof.native.sessionId)).size,1);
 assert.equal((await peer.calls()).length,0);
 if(tamper){
   assert.equal(report.phase,'waiting');
   assert.equal(report.detail.reason,'formal_original_impact_capture_unbound');
   assert.ok(!stages.some(s=>s.stage.role==='fix'&&s.dispatched));
   return;
 }
 assert.equal(report.phase,'awaiting_publication',JSON.stringify(report.detail));
 const {fix}=report.result;
 assert.match(fix.publicRecord,/临时应急 · 同公司不同提示/);
 assert.equal(fix.reviewFixRecord.formalPeer.crossCompany,false);
 assert.equal(fix.sessionId,stages[0]!.returned?.proof.native.sessionId);
 let publishedObjects:string|undefined;
 if(regularRelease){
   publishedObjects=join(f.root,'released-fixture.git');await mkdir(publishedObjects,{mode:0o700});
   await git(publishedObjects,['init','--bare']);
   const pushed=await git(fix.workspace,['-c','core.hooksPath=/dev/null','push','--porcelain',publishedObjects,fix.H1+':refs/heads/fixture-pr']);
   assert.equal(await git(publishedObjects,['rev-parse','refs/heads/fixture-pr']),fix.H1);
   await writeFile(join(f.root,'local-git-publication.json'),canonical({repository:publishedObjects,ref:'refs/heads/fixture-pr',H:fix.H1,pushed}));
 }
 await publishFixtureRepair(t,f,fix,false,undefined,publishedObjects);
 if(regularRelease){
   const {verify}=await import('../../src/verification.js'),{readPacket}=await import('../../src/queue-evidence.js');
   const {eventMaterialHash}=await import('../../src/event-source.js'),{sourceTick}=await import('../../src/event-tick.js');
   const source=join(f.root,'snapshot-3'),verification=join(f.root,'published-own-w2');
   const tested=await verify({snapshots:[source],objects:f.entry.objects,output:verification,plan:f.entry.repair.testPlan});
   assert.equal(tested.exit,0,JSON.stringify(tested.report.gaps));
   const packet=await readPacket(source,verification,join(f.root,'context-3.json')),verified=f.q.import(packet);
   await sourceTick(f.store);
   const verifiedItem=f.q.status().items.find((row:any)=>row.id===verified.item);
   assert.equal(verifiedItem.summary.evidenceComplete,true);
   f.live.evidence={materialSha256:eventMaterialHash(f.live.observation!.result.semantic),
     candidateMaterial:[{item:verified.item,summary:verifiedItem.summary}]};
   delete snapshot.roles.formal_peer;
   snapshot.roles.verifier_impact={tool:'kimi',role:'verifier_impact',executable:peer.binary,model:'fixture/model-next',
     effort:'future-depth',project,catalogObservedAt,resolvedModel:null,settingsRevision:0};
   const child=await f.controls.prepare(f.entry.id,'ordinary-after-published-emergency');
   await f.controls.begin(f.entry.id,child.operation);
   const reviewed=await ended(f,child.operation);
   assert.equal(reviewed.phase,'pass',JSON.stringify(reviewed.detail));
   const records=f.q.formalReviews(),saved=records.state(child.operation);
   assert.equal(saved.request.previousOperation,prepared.operation);
   assert.equal(saved.request.candidate.H,fix.H1);
   assert.equal(saved.request.peerMode,undefined);assert.equal(reviewed.result.formalPeer,undefined);
   assert.deepEqual(Object.keys(reviewed.result.originalClosure).sort(),['moonshot','openai']);
   assert.notEqual(reviewed.result.originalClosure.openai.sessionId,fix.sessionId);
   assert.deepEqual(reviewed.material.sourceEvidence.previousFormalPeer,prepared.formalPeer);
   // Exercise the production release consumer with actual immutable fixture
   // captures. Only the installation trust classification is substituted.
   const readState=FormalReviews.prototype.state;
   t.mock.method(FormalReviews.prototype,'state',function(this:FormalReviews,id:string){
     const value=readState.call(this,id);
     return [prepared.operation,child.operation].includes(id)?{...value,request:{...value.request,executionKind:'native_capture',
       project:{...value.request.project,demonstrationFixture:false}}}:value;
   });
   const revision=saved.request.workflowReview.correctness.revision;
   const settings=await AISettings.open({root:join(f.root,'release-setting'),configured:[],disabledMcpServers:[]});
   t.after(()=>settings.close());
   const scope=snapshot.scope,checkRequestId=randomUUID(),check=async()=>{};
   await settings.checkWorkflow(scope,{requestId:checkRequestId,mode:'first-adoption'},check,async()=>({main:revision,firstMerged:true}));
   const proof=(r=revision,digest?:string)=>f.controls.workflowReleaseProof(r,fix.H1,hash('fixture runtime'),digest);
   const originalEvidence=f.live.evidence;
   f.live.evidence={materialSha256:hash('different publication'),candidateMaterial:[{item:verified.item,summary:verifiedItem.summary}]};
   assert.equal(await proof(),null);
   f.live.evidence=originalEvidence;
   const closure=reviewed.result.originalClosure.moonshot.files['exit.json'];
   const db=new DatabaseSync(join(f.store,'queue.sqlite'));
   try{
     const {bytes}=db.prepare('SELECT bytes FROM blobs WHERE hash=?').get(closure) as {bytes:Uint8Array};
     const restore=Buffer.from(bytes);
     db.prepare('DELETE FROM blobs WHERE hash=?').run(closure);
     try{assert.equal(await proof(),null);}finally{db.prepare('INSERT INTO blobs VALUES(?,?)').run(closure,restore);}
   }finally{db.close();}
   const adopted=await settings.activateWorkflow(scope,{checkRequestId,revision},check,proof);
   assert.equal(adopted.evidence.operation,child.operation);
   assert.equal(adopted.evidence.release.H,fix.H1);
   assert.equal(adopted.evidence.testReport,tested.report.id);
   if(mode==='late release gate'){
     const old=await formalFixture(t,'pass',false,false,{workspace:f.entry.objects,H:prepared.candidate.H,B:prepared.candidate.B,
       target:prepared.candidate.target,issue:f.live.issue,pr:99});
     const retiredEntry={...old.entry,id:'old-release',source:'old-release'},retiredSource={...old.sources[0]!,id:'old-release'};
     const retiredCatalog=join(old.root,'old-release-catalog.json'),retiredBytes=canonical({schemaVersion:1,kind:'tongxu-formal-review-catalog',entries:[retiredEntry]});
     await writeFile(retiredCatalog,retiredBytes);
     const retired=await FormalReviewControls.load(retiredCatalog,hash(retiredBytes),[retiredSource],undefined,async()=>old.live);
     await retired.prepare(retiredEntry.id,'different-release-source');await retired.drain();
     assert.notEqual(old.live.candidate.H,fix.H1);
     const catalog=join(f.root,'release-with-old-source.json'),catalogBytes=canonical({schemaVersion:1,kind:'tongxu-formal-review-catalog',
       entries:[retiredEntry,JSON.parse(await readFile(f.catalog,'utf8')).entries[0]]});
     await writeFile(catalog,catalogBytes);
     let oldReads=0;
     const withOld=await FormalReviewControls.load(catalog,hash(catalogBytes),[...f.sources,retiredSource],undefined,
       async(_entry,source)=>{if(source.id==='old-release'){oldReads++;throw Error('fixture_old_release_source_unavailable');}return f.live;});
     assert.equal((await withOld.workflowReleaseProof(revision,fix.H1,hash('fixture runtime')))?.operation,child.operation);
     assert.equal(oldReads,0);
     await assert.rejects(withOld.workflowReleaseProof(revision,old.live.candidate.H,hash('fixture runtime')),
       /fixture_old_release_source_unavailable/);
     assert.equal(oldReads,1);
     const apps=new Set<Awaited<ReturnType<typeof startWorkbench>>>();
     t.after(async()=>{for(const app of apps)await app.close();});
     const common={schemaVersion:1,kind:'tongxu-controlled-workbench',title:'Controlled release setting',
       goal:'Recheck the exact original at the settings write',sources:f.sources.map(source=>({...source,title:source.id})),
       formalReview:{path:f.catalog,sha256:hash(await readFile(f.catalog))}};
     const openStop=join(f.root,'workflow-stop-view.json');await writeFile(openStop,canonical(common));
     const stopView=await startWorkbench(openStop,undefined,{formalSourceReader:async()=>f.live});apps.add(stopView);
     const request=async(app:Awaited<ReturnType<typeof startWorkbench>>,route:string,body?:object)=>{
       const url=new URL(app.url),response=await fetch(url.origin+route,{method:body?'POST':'GET',
         headers:{Authorization:'Bearer '+url.hash.slice(1),'X-Tongxu-Account':String(scope.account.id),'X-Tongxu-Project':String(scope.repository.id),
           ...(body?{Origin:url.origin,'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
       return {status:response.status,body:await response.json() as any};
     };
     t.mock.method(FormalReviewControls,'installedWorkflowCatalog',async()=>f.controls);
     const reader=FormalReviewControls.prototype.workflowReleaseProof;
     let beforeWrite:(()=>Promise<void>)|undefined,proofReads=0;
     t.mock.method(FormalReviewControls.prototype,'workflowReleaseProof',async function(this:FormalReviewControls,...args:Parameters<typeof reader>){
       const evidence=await reader.apply(this,args);proofReads++;
       if(beforeWrite){assert.ok(evidence);const effect=beforeWrite;beforeWrite=undefined;await effect();}
       return evidence;
     });
     const openSettings=async(suffix:string)=>{
       const path=join(f.root,'workflow-view-'+suffix+'.json'),now=new Date().toISOString();
       const bytes=canonical({...common,githubProjects:true,projectWork:f.entry.config,
         projectSecretary:{root:join(f.root,'fixture-chats'),codexExecutable:f.n.config.codexExecutable,disabledMcpServers:[],allowedInstructionSources:[],
           timeoutMs:30000,billing:'existing_subscription_only',executionKind:'fixture'},
         aiSettings:{root:join(f.root,'fixture-settings-'+suffix),configured:[],disabledMcpServers:[]}});
       const repository={id:scope.repository.id,nodeId:scope.repository.nodeId,full_name:f.live.candidate.repository,private:true,archived:false,description:'Controlled project',
         defaultBranchRef:{name:fix.target??saved.request.candidate.target,target:{oid:fix.H1}},updated_at:now};
       const runtime={sourceHead:fix.H1,nodeVersion:process.version,nodeExecutable:process.execPath,minimumNodeVersion:'24.0.0',buildNodeVersion:process.version,
         planSha256:hash(bytes),runtimeFilesSha256:hash('fixture runtime files'),reproducedRuntimeFilesSha256:hash('fixture runtime files'),
         buildProofKind:'tsc-complete-modules-v2' as const,emittedModulesSha256:hash('fixture modules'),verifiedAt:now};
       await writeFile(path,bytes);
       const app=await startWorkbench(path,runtime,{workflowUpstream:async()=>({main:revision,firstMerged:true}),githubReader:async()=>({
         query:async op=>({status:200,headers:{},provenance:'gh-http-body',body:JSON.stringify({data:op==='projects'?{
           account:{id:scope.account.id,login:'fixture',projects:{nodes:[repository],pageInfo:{hasNextPage:false,endCursor:null}}}}:
           {account:{id:scope.account.id,login:'fixture'},repository}})})
       })});
       apps.add(app);assert.equal((await request(app,'/api/github/projects')).status,200);
       return app;
     };
     const workflow='/api/ai-settings/workflow',prepareInstall=async(app:Awaited<ReturnType<typeof startWorkbench>>)=>{
       const checkRequestId=randomUUID();
       assert.equal((await request(app,workflow+'/check',{requestId:checkRequestId,mode:'first-adoption'})).status,200);
       return {checkRequestId,revision};
     };
     const originalWork=await openSettings('positive'),install=await prepareInstall(originalWork);
     const originalDefault=(await request(originalWork,workflow)).body.activeRevision;
     const queuePath=join(f.store,'queue.sqlite'),originalDb=new DatabaseSync(queuePath);
     let changed,changedDefault;
     try{
       const {bytes}=originalDb.prepare('SELECT bytes FROM blobs WHERE hash=?').get(closure) as {bytes:Uint8Array};
       const retained=Buffer.from(bytes);
       beforeWrite=async()=>{originalDb.prepare('DELETE FROM blobs WHERE hash=?').run(closure);};
       try{
         changed=await request(originalWork,workflow+'/activate',install);
         changedDefault=(await request(originalWork,workflow)).body.activeRevision;
       }finally{originalDb.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(closure,retained);}
     }finally{originalDb.close();}
     const release=await request(originalWork,workflow+'/activate',install);
     assert.equal(release.status,200,JSON.stringify(release.body));assert.equal(release.body.revision,revision);
     await originalWork.close();apps.delete(originalWork);
     const cold=await openSettings('positive'),beforeReplay=proofReads;
     assert.deepEqual(await request(cold,workflow+'/activate',install),release);
     assert.equal(proofReads,beforeReplay);
     const another=await openSettings('stopped'),requested=await prepareInstall(another);
     beforeWrite=async()=>{
       const stopped=await request(stopView,'/api/formal-review/'+f.entry.id+'/stop',{operation:child.operation});
       assert.equal(stopped.status,200,JSON.stringify(stopped.body));
       assert.equal(f.q.formalReviews().state(child.operation).stopped,true);
     };
     const stopped=await request(another,workflow+'/activate',requested);
     const waiting=(await request(another,workflow)).body;
     t.diagnostic(JSON.stringify({originalOperation:child.operation,stopRecorded:true,lateOriginalChangeStatus:changed.status,lateStopStatus:stopped.status,
       oldDefault:originalDefault,changedDefault,stoppedDefault:waiting.activeRevision,reopenedReceipt:release.body.checkRequestId}));
     assert.deepEqual(changed,{status:503,body:{error:'coding_workflow_activation_evidence_required'}});
     assert.equal(changedDefault,originalDefault);
     assert.deepEqual(stopped,{status:503,body:{error:'coding_workflow_activation_evidence_required'}});
     assert.equal(waiting.activeRevision,originalDefault);assert.equal(waiting.adopted,undefined);
   }
   t.diagnostic(JSON.stringify({parent:prepared.operation,regular:child.operation,head:fix.H1,tree:packet.summary.tree,
     testReport:tested.report.id,released:adopted.revision,actualCompanies:'fixture'}));
   return;
 }
 await Promise.all([f.controls.advance(false,f.entry.id),f.controls.advance(true,f.entry.id)]);
 assert.equal(f.q.formalReviews().forEntry(f.entry.id).filter(row=>row.request.previousOperation===prepared.operation).length,1);
 const child=f.q.formalReviews().forEntry(f.entry.id).find(row=>row.request.previousOperation===prepared.operation);
 assert.ok(child);
 const reviewed=await ended(f,child.operation);
 assert.equal(reviewed.phase,'pass',JSON.stringify(reviewed.detail));
 assert.equal(reviewed.candidate.H,fix.H1);
 assert.deepEqual(reviewed.formalPeer,prepared.formalPeer);
 assert.deepEqual(reviewed.material.sourceEvidence.previousFormalPeer,prepared.formalPeer);
 const earlier=new Set([fix.sessionId,impact[0]!.returned?.proof.native.sessionId]);
 assert.ok(Object.values(reviewed.result.originalClosure).every((seat:any)=>!earlier.has(seat.sessionId)));
});

test('direct PR preserves the dual result on its original criteria and freezes the next effective plan',async t=>{
 const {f,peer}=await dualPrograms(t,'pass',{...unusedDockerFixture,kind:'docker'}),candidate=f.live.candidate;
 const snapshot:AIPreferenceSnapshot={revision:0,scope:{account:{id:7},repository:{id:1,nodeId:'R_1',fullName:candidate.repository}},roles:{
   verifier_impact:{tool:'kimi',executable:peer.binary,model:'fixture/model-next',effort:'future-depth',resolvedModel:null,settingsRevision:0,
     role:'verifier_impact',project:{account:7,repository:1,nodeId:'R_1'},catalogObservedAt:new Date().toISOString()}
 }};
 const formalBytes=await readFile(f.entry.repair.testPlan);
 const original={requestId:'original-work',testPlanSha256:hash(formalBytes),
   requirements:{goal:'Original goal',acceptance:['Original test'],requirementSha256:hash(f.live.issue.body)}};
 const originalPlan=JSON.parse(formalBytes.toString());
 const planned={...originalPlan,tools:[{...originalPlan.tools[0],id:'work-acceptance'}]};
 const nextPlan=join(f.root,'next-plan.json'),nextBytes=canonical(planned);
 await writeFile(nextPlan,nextBytes);
 const revised={requestId:'supplement-no-change',testPlanSha256:hash(nextBytes),
   requirements:{goal:'Changed requirement',acceptance:['New test'],requirementSha256:hash('approved supplement')}};
 const binding={workId:randomUUID(),version:1,H:candidate.H,issueBodySha256:hash(f.live.issue.body),kind:'direct' as const,
   source:{repository:candidate.repository,H0:candidate.B,H:candidate.H,B:candidate.B,target:candidate.target},criteria:original};
 let current=original,registered: string|undefined;
 const open=async()=>FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,
   async()=>f.live,async()=>{},undefined,()=>snapshot,undefined,async (actual,readTest)=>{
     if(canonical(actual.criteria)!==canonical(current))
       throw new FormalWorkCriteriaChanged({reason:'formal_project_work_criteria_changed',originalCombination:actual,
         originalCriteria:actual.criteria!,currentCriteria:current});
     const test=current===original?{testPlan:f.entry.repair.testPlan,testPlanSha256:original.testPlanSha256,dependencyHash:null}:
       registered?{testPlan:nextPlan,testPlanSha256:registered,dependencyHash:null}:undefined;
     return Object.assign(()=>{},readTest?{test}:{});
   });
 f.controls=await open();
 try{
   const old=await f.controls.prepare(f.entry.id,'direct-p0',undefined,true,candidate,undefined,binding);
   await f.controls.begin(f.entry.id,old.operation);
   assert.equal((await ended(f,old.operation)).phase,'pass');
   const before=await f.controls.report(f.entry.id,old.operation);
   assert.equal(before.projectCriteriaStatus,'current');
   assert.equal(before.result.status,'pass');
   assert.ok(before.fullStages.some((stage:any)=>stage.key.endsWith('/impact-exchange')));
   const oldRequest=f.q.formalReviews().state(old.operation).request;
   current=revised;
   const history=await f.controls.report(f.entry.id,old.operation);
   assert.equal(history.projectCriteriaStatus,'historical');
   assert.deepEqual(history.result,before.result);
   const prepareNext=()=>f.controls.prepare(f.entry.id,'direct-p1',undefined,true,candidate,undefined,{...binding,criteria:current});
   const originalCalls=await f.calls();
   await assert.rejects(prepareNext(),/formal_project_work_test_source_unverified/);
   registered=revised.testPlanSha256;
   await writeFile(nextPlan,nextBytes+'\n');
   await assert.rejects(prepareNext(),/formal_project_work_test_plan_changed/);
   const negatives=[
     [{...planned,executor:{...planned.executor,init:true}},/formal_project_work_test_environment_incompatible/],
     [{...planned,tools:[{...originalPlan.tools[0],timeoutMs:originalPlan.tools[0].timeoutMs+1}]},/formal_project_work_test_definition_conflict/]
   ] as const;
   for(const [plan,error] of negatives){
     const bytes=canonical(plan);
     await writeFile(nextPlan,bytes);
     registered=hash(bytes);current={...revised,testPlanSha256:registered};
     await assert.rejects(prepareNext(),error);
   }
   assert.equal(f.q.formalReviews().forEntry(f.entry.id).length,1);
   assert.deepEqual(await f.calls(),originalCalls);
   await writeFile(nextPlan,nextBytes);
   registered=revised.testPlanSha256;current=revised;
   const fresh=await prepareNext();
   assert.notEqual(old.criteriaSha256,fresh.criteriaSha256);
   assert.equal((await f.controls.forWork({number:f.live.issue.number,bodySha256:hash(f.live.issue.body)},candidate.H,revised))?.criteriaSha256,fresh.criteriaSha256);
   const saved=f.q.formalReviews().state(fresh.operation).request;
   assert.deepEqual(saved.projectCombination.criteria,revised);
   assert.deepEqual(saved.material.sourceEvidence.projectWorkCriteria,revised);
   assert.equal(saved.project.testPlanSha256,original.testPlanSha256);
   assert.equal(saved.projectWorkTest.testPlanSha256,revised.testPlanSha256);
   assert.equal((await prepareNext()).operation,fresh.operation);
   assert.deepEqual(f.q.formalReviews().state(old.operation).request,oldRequest);
   await writeFile(nextPlan,nextBytes+'\n');
   await f.controls.begin(f.entry.id,fresh.operation);
   const withheld=await ended(f,fresh.operation);
   assert.equal(withheld.phase,'waiting');
   assert.equal(withheld.detail.reason,'formal_project_work_test_plan_changed');
   assert.equal(withheld.stages.some((stage:any)=>stage.dispatched),false);
   assert.deepEqual(await f.calls(),originalCalls);
 }finally{await f.controls.drain();}
});

for(const scenario of ['both','same-issue-regression','replacement','shared replacement','shared same mount','shared different mount fails','shared independent fails','supplement fails',
 'shared registered build','interrupted success','interrupted emergency success','interrupted independent failure','interrupted ordinary failure','interrupted supplement failure'] as const)test('formal repair runs the independent and adopted work plans on its own tree '+scenario,
 {skip:scenario==='shared registered build'&&!process.env.TONGXU_TEST_DOCKER_CONFIG},async t=>{
 const configured:DockerConfig|undefined=process.env.TONGXU_TEST_DOCKER_CONFIG?
   JSON.parse(await readFile(process.env.TONGXU_TEST_DOCKER_CONFIG,'utf8')):undefined;
 const interrupted=scenario.startsWith('interrupted '),emergency=scenario==='interrupted emergency success',completed=scenario==='interrupted success'||emergency;
 const checkLiveWriter=completed&&!emergency;
 const independentFails=scenario==='interrupted independent failure';
 const generated=scenario==='shared registered build',generatedDirectories=generated?['dist']:[];
 const realDocker=interrupted||generated||['both','same-issue-regression','shared independent fails','supplement fails'].includes(scenario);
 const docker=realDocker&&configured?{config:configured}:await dockerProtocolFixture(t,configured?.endpoint);
 const {f,peer}=await dualPrograms(t,'fix',docker.config,undefined,independentFails);
 if(scenario==='interrupted success'){
   const executable=f.n.config.codexExecutable,program=await readFile(executable,'utf8');
   assert.ok(program.includes("verdict:owner?'OWNER_DECISION_REQUIRED'")&&program.includes('findings:problem?'));
   await writeFile(executable,program
     .replace("verdict:owner?'OWNER_DECISION_REQUIRED'","verdict:context.phase==='initial-report-exchange'?'PASS':owner?'OWNER_DECISION_REQUIRED'")
     .replace('findings:problem?',"findings:context.phase==='initial-report-exchange'?[]:problem?"));
 }
 const candidate=f.live.candidate,formalPlan=JSON.parse(await readFile(f.entry.repair.testPlan,'utf8'));
 if(independentFails){
   formalPlan.tools[0].argv=[docker.config.node,'--input-type=module','--eval',"import {value} from './sample.js';if(value!==2)process.exit(7);"];
   const catalog=JSON.parse(await readFile(f.catalog,'utf8')),bytes=canonical(formalPlan);
   await writeFile(f.entry.repair.testPlan,bytes);
   catalog.entries[0].repair.testPlanSha256=hash(bytes);await writeFile(f.catalog,canonical(catalog));
 }
 const sharedFailure=scenario==='shared independent fails';
 const sameMount=scenario==='shared same mount',differentMountFailure=scenario==='shared different mount fails';
 const shared=scenario.startsWith('shared '),passes=scenario!=='same-issue-regression'&&scenario!=='interrupted ordinary failure'&&!differentMountFailure,
   supplementFails=scenario==='supplement fails'||scenario==='interrupted supplement failure',
   replaces=scenario==='replacement'||completed||supplementFails||shared;
 const testPlan=join(f.root,'adopted-work.json'),tools=[
   {id:'work-acceptance',argv:[docker.config.node,'--input-type=module','--eval',sharedFailure?
     "import {value} from './sample.js';if(value!==2)process.exit(9);":shared?
     "import {value} from './sample.js';if(![1,2,4].includes(value))process.exit(9);":passes&&!replaces?
     "import {value} from './sample.js';if(value!==4)process.exit(9);":
     "import {value} from './sample.js';if(value!==1)process.exit(7);"],timeoutMs:2000},
   ...(generated?[{id:'build',argv:[docker.config.node,'--input-type=module','--eval',"import{writeFileSync}from'node:fs';import{value}from'./sample.js';writeFileSync('dist/value.txt',String(value));"],timeoutMs:30000,writableOutputs:['dist']}]:[]),
   {id:'supplement-current',argv:[docker.config.node,'--input-type=module','--eval',generated?
     "import{readFileSync}from'node:fs';import{value}from'./sample.js';if(readFileSync('dist/value.txt','utf8')!==String(value))process.exit(6);":differentMountFailure?
     "import { value } from './sample.js';import { existsSync } from 'node:fs';if(value===4&&!existsSync('.git'))process.exit(7);":
     "console.log('current supplement executed')"],timeoutMs:2000}
 ];
 const bytes=canonical({...formalPlan,tools}),testPlanSha256=hash(bytes);
 await writeFile(testPlan,bytes);
 if(shared){
   const catalog=JSON.parse(await readFile(f.catalog,'utf8'));
   await writeFile(f.entry.repair.testPlan,bytes);
   catalog.entries[0].repair.testPlanSha256=testPlanSha256;
   if(sameMount||generated){
     const grant=await f.owner.adopt({kind:'delegate',adoption:f.owner.scope.sha,roles:['implementer'],actions:['implement','test'],
       projectFiles:true,paths:[],targets:[],resourceRefs:[],expiresAt:new Date(Date.now()+3600000).toISOString()});
     catalog.entries[0].authorization.implement=catalog.entries[0].authorization.test=grant.sha;
     catalog.entries[0].repair.allowedPaths=[];
     catalog.entries[0].repair.generatedDirectories=generatedDirectories;
   }
   await writeFile(f.catalog,canonical(catalog));
 }
 const criteria={requestId:'adopted-work',testPlanSha256,
   requirements:{goal:'Adopted work requirement',acceptance:['Current supplement'],requirementSha256:hash(f.live.issue.body)}};
 const binding={workId:randomUUID(),version:1,H:candidate.H,issueBodySha256:hash(f.live.issue.body),kind:'direct' as const,
   source:{repository:candidate.repository,H0:candidate.B,H:candidate.H,B:candidate.B,target:candidate.target},criteria};
 const snapshot:AIPreferenceSnapshot=emergency?(await emergencyReviewSettings(f)).snapshot:{revision:0,scope:{account:{id:7},repository:{id:1,nodeId:'R_1',fullName:candidate.repository}},roles:{
   verifier_impact:{tool:'kimi',executable:peer.binary,model:'fixture/model-next',effort:'future-depth',resolvedModel:null,settingsRevision:0,
     role:'verifier_impact',project:{account:7,repository:1,nodeId:'R_1'},catalogObservedAt:new Date().toISOString()}
 }};
 const target={source:'work-A',requestId:'original',task:hash('task'),operation:randomUUID()};
 const projectWork={id:binding.workId,account:7,repository:1,nodeId:'R_1',target};
 const requestId=randomUUID(),revision={inputSha256:hash('reviewed exact replacement'),reviewRun:hash('dual exchange'),
   requirement:'Require value four',acceptance:['Value is four'],replies:[],
   validation:{description:'Replacement',script:"import {value} from './sample.js';if(value!=="+(supplementFails?'3':'4')+")process.exit(8);",
     replaces:[{ref:'work-acceptance@'+hash(canonical(tools[0])),retired:'Value is one',retained:[]}]}
 };
 const openSource=async()=>FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,
   async()=>f.live,async()=>{},undefined,()=>snapshot,replaces?async(_work,operation)=>operation.endsWith('/after-repair')?[]:
     [{requestId,originalRequestId:requestId,text:revision.requirement,receivedAt:new Date().toISOString(),revision}]:undefined,async (actual,readTest)=>{
     assert.deepEqual(actual,binding);
     return Object.assign(()=>{},readTest?{test:{testPlan,testPlanSha256,dependencyHash:null,...(generated?{generatedDirectories}:{})}}:{});
   });
 f.controls=await openSource();
 const action=await f.controls.prepare(f.entry.id,'joined-formal-fix',undefined,true,candidate,replaces?projectWork:undefined,binding);
 assert.equal(f.q.formalReviews().state(action.operation).request.projectWorkTest.testPlanSha256,testPlanSha256);
 const finish=FormalReviews.prototype.finish;
 const crash=scenario==='both'?t.mock.method(FormalReviews.prototype,'finish',function(this:FormalReviews,...args:Parameters<typeof finish>){
   const terminal=finish.apply(this,args);
   if(args[0]===action.operation&&args[1].status==='awaiting_publication')throw Error('fixture_after_formal_fix_terminal');
   return terminal;
 }):null;
 let boundaryPath:string|undefined;
 if(sharedFailure||interrupted){
   // Run the original writer in a separate host process. The cold HTTP
   // controller must see that exact PID ended, not merely its own idle map.
   const script=join(f.root,'original-formal-writer.mjs'),input=join(f.root,'original-formal-writer.json');
   boundaryPath=join(f.root,'interrupted-fix.json');
   const exitOriginal=checkLiveWriter?join(f.root,'exit-original-writer'):null;
   await writeFile(input,canonical({catalog:f.catalog,sources:f.sources,entry:f.entry.id,operation:action.operation,
     live:f.live,snapshot,binding,revision,requestId,workTest:{testPlan,testPlanSha256,dependencyHash:null},
     replaces,interrupted,completed,boundaryPath,exitOriginal}));
   await writeFile(script,`
     import assert from 'node:assert/strict';
     import {readFile} from 'node:fs/promises';
     import {existsSync,writeFileSync} from 'node:fs';
     import {FormalReviewControls} from ${JSON.stringify(new URL('../../src/formal-review-controls.js',import.meta.url).href)};
     import {FormalReviews} from ${JSON.stringify(new URL('../../src/formal-review-store.js',import.meta.url).href)};
     import {hash} from ${JSON.stringify(new URL('../../src/snapshot.js',import.meta.url).href)};
     const data=JSON.parse(await readFile(process.argv[2],'utf8'));
     const controls=await FormalReviewControls.load(data.catalog,hash(await readFile(data.catalog)),data.sources,undefined,
       async()=>data.live,async()=>{},undefined,()=>data.snapshot,data.replaces?async(_work,operation)=>operation.endsWith('/after-repair')?[]:
         [{requestId:data.requestId,originalRequestId:data.requestId,text:data.revision.requirement,receivedAt:new Date().toISOString(),revision:data.revision}]:undefined,
       async(binding,readTest)=>{assert.deepEqual(binding,data.binding);return Object.assign(()=>{},readTest?{test:data.workTest}:{});});
     const interrupt=(validation,fix)=>{
       assert.equal(validation.lease.controllerPid,process.pid);
       writeFileSync(data.boundaryPath,JSON.stringify({validation,fix}),{flag:'wx',mode:0o600});
       throw new Error('fixture_before_formal_fix_registration');
     };
     if(data.interrupted&&data.completed){
       const finish=FormalReviews.prototype.finish;
       FormalReviews.prototype.finish=function(operation,result,proof){
         if(operation===data.operation&&result.status==='awaiting_publication')interrupt(proof.record.validation,result.fix);
         return finish.call(this,operation,result,proof);
       };
     }else if(data.interrupted){
       const recordFailedFix=FormalReviews.prototype.recordFailedFix;
       FormalReviews.prototype.recordFailedFix=function(operation,validation){
         if(operation===data.operation)interrupt(validation,null);
         return recordFailedFix.call(this,operation,validation);
       };
     }
     try{
       await controls.begin(data.entry,data.operation);
       const result=await controls['active'].get(data.operation)?.catch(error=>error.message);
       if(data.interrupted)assert.equal(result,'fixture_before_formal_fix_registration');
     }finally{await controls.drain();}
     if(data.exitOriginal){
       writeFileSync(data.exitOriginal+'.ready','original process still alive');
       while(!existsSync(data.exitOriginal))await new Promise(resolve=>setTimeout(resolve,25));
     }
   `);
   const child=promisify(execFile)(process.execPath,[script,input],{timeout:110000,maxBuffer:1024*1024}).catch(error=>error);
   if(exitOriginal){
     try{
       for(let i=0;i<1500&&!await exists(exitOriginal+'.ready');i++)await new Promise(r=>setTimeout(r,20));
       assert.equal(await exists(exitOriginal+'.ready'),true);
       const {validation}=JSON.parse(await readFile(boundaryPath,'utf8'));
       assert.equal(processState(validation.lease.controllerPid),'alive');
       const claims=f.q.status().claims,app=await coldFormalFix(f,action.operation);
       try{
         assert.equal((await app.read()).detail.reason,'fixture_before_formal_fix_registration');
         const pending=await app.settle();
         assert.equal(pending.phase,'waiting');
         assert.equal(pending.detail.reason,'formal_fix_original_controller_active');
         assert.equal(pending.result,null);
         assert.deepEqual(f.q.status().claims,claims);
       }finally{await app.close();}
     }finally{await writeFile(exitOriginal,'allow the original process to exit');}
   }
   const childResult=await child;
   if(childResult instanceof Error)throw childResult;
   const original=f.q.formalReviews().state(action.operation);
   const validation=interrupted?JSON.parse(await readFile(boundaryPath,'utf8')).validation:original.failedFix?.validation;
   assert.ok(validation);
   const writer=validation.lease.controllerPid;
   assert.notEqual(writer,process.pid);
   assert.equal(processState(writer),'ended');
   t.diagnostic('The original formal repair controller exited before the cold HTTP close.');
 }else await f.controls.begin(f.entry.id,action.operation);
 // The generated-output scenario runs separate full Git/Docker validations
 // for the independent, ordinary and supplemental plans before closing.
 let final=await ended(f,action.operation,generated?180000:undefined);
 crash?.mock.restore();
 if(interrupted){
   const {validation,fix}=JSON.parse(await readFile(boundaryPath!,'utf8'));
   const records=f.q.formalReviews(),before=records.state(action.operation);
   assert.equal(before.terminal,null);assert.equal(before.failedFix,undefined);assert.equal(before.fixWorkspaceRelease,undefined);
   if(scenario==='interrupted success'){
     const primary=records.stage(action.operation,'round-1/correctness-initial').returned!.result;
     const exchange=records.stage(action.operation,'round-1/correctness-exchange').returned!.result;
     assert.ok(primary.findings.length);assert.deepEqual(exchange.findings,[]);
   }
   assert.equal(final.detail.reason,checkLiveWriter?'formal_fix_original_controller_active':'fixture_before_formal_fix_registration');
   const claim=f.q.status().claims.find((row:any)=>row.operation===action.operation);
   assert.ok(claim);
   const root=join(validation.lease.operation,'..'),workspace=join(root,'workspace');
   const head=await git(workspace,['rev-parse','HEAD']),edited=await readFile(join(workspace,'sample.js'));
   assert.equal(head,fix?.H1??candidate.H);
   assert.match(edited.toString(),/value\s*=\s*4/);
   const leasePath=join(workspace,'.git','tongxu-writer.json'),lease=await readFile(leasePath);
   const saved=join(validation.lease.operation,'ownership-history',validation.lease.generation);
   const tested=await Promise.all(validation.tests.map(async(test:any)=>{
     const path=join(test.directory,'result.json'),bytes=await readFile(path),result=JSON.parse(bytes.toString());
     assert.equal(result.executionHealthy,true);assert.equal(hash(bytes),test.resultSha256);
     return {kind:test.kind,path,bytes,exits:result.tools.map((tool:any)=>tool.exitCode)};
   })) as Array<{kind:string;path:string;bytes:Buffer;exits:number[]}>;
   const expectedKind=completed?'supplement':independentFails?'independent':supplementFails?'supplement':'ordinary';
   assert.equal(tested.at(-1)!.kind,expectedKind);
   assert.equal(tested.at(-1)!.exits.at(-1),completed?0:supplementFails?8:7);
   if(!completed)assert.deepEqual(await readdir(join(validation.lease.operation,'final')),[]);
   const inputs=await f.calls(),peerInputs=await readFile(peer.trace);
   const noDocker=t.mock.method(DockerRuntime.prototype,'run',()=>assert.fail('cold fix started a new Docker test'));
   const noModel=t.mock.method(BoundedCodexSession,'start',()=>assert.fail('cold fix opened a model'));
   const app=await coldFormalFix(f,action.operation);
   try{
     const read=await app.read();
     assert.equal(read.canCloseEndedFix,true);assert.equal(read.holdsTarget,true);
     const required=tested.at(-1)!;
     const missing=required.path+'.fixture-unavailable';
     await rename(required.path,missing);
     try{
       const pending=await app.settle();
       assert.equal(pending.phase,'waiting');
       assert.equal(pending.detail.reason,'formal_fix_original_effect_unverified');
       assert.equal(records.state(action.operation).failedFix,undefined);
       assert.deepEqual(f.q.status().claims.find((row:any)=>row.operation===action.operation),claim);
       assert.deepEqual(await readFile(leasePath),lease);
     }finally{await rename(missing,required.path);}
     if(independentFails){
       const same=await openSource();
       try{await assert.rejects(same.prepare(f.entry.id,'new-fix-at-same-head',undefined,true,candidate,undefined,binding),/formal_original_operation_active_or_unknown/);}
       finally{await same.drain();}
     }
     const closed=await app.settle(),status=completed?'awaiting_publication':'fix_validation_failed';
     assert.equal(closed.phase,status,JSON.stringify(closed.detail));
     assert.equal(closed.holdsTarget,false);assert.equal(closed.resourcesSettled,true);assert.equal(closed.canCloseEndedFix,false);
     assert.equal(closed.result.newModelInputs,0);
     if(completed){
       assert.deepEqual(closed.result.fix,fix);
       assert.equal(closed.result.fix.actualPublished,false);
       assert.equal(closed.result.fix.reviewFixRecord.supplementVerification.binding.candidate.H,head);
       assert.equal(closed.result.fix.reviewFixRecord.projectWorkVerification.binding.candidate.H,head);
       if(emergency){
         assert.equal(closed.result.formalPeer.label,'临时应急 · 同公司不同提示');
         assert.equal(closed.result.formalPeer.crossCompany,false);
       }
     }else{
       assert.equal(closed.result.validation.kind,expectedKind);
       assert.equal(closed.result.report.decision,'repaired');
       assert.deepEqual(records.state(action.operation).failedFix?.validation,validation);
     }
     assert.equal(await exists(leasePath),false);
     assert.deepEqual(await readFile(saved+'-lock.json'),lease);
     const archive=await readFile(saved+'-released.json');
     assert.equal(JSON.parse(archive.toString()).outcome,status);
     assert.deepEqual((await app.settle()).result,closed.result);
     assert.deepEqual(await readFile(saved+'-released.json'),archive);
   }finally{await app.close();noModel.mock.restore();noDocker.mock.restore();}
   assert.equal(noDocker.mock.callCount(),0);assert.equal(noModel.mock.callCount(),0);
   assert.equal(f.q.status().claims.some((row:any)=>row.operation===action.operation),false);
   assert.equal(await git(workspace,['rev-parse','HEAD']),head);
   assert.deepEqual(await readFile(join(workspace,'sample.js')),edited);
   for(const test of tested)assert.deepEqual(await readFile(test.path),test.bytes);
   assert.deepEqual(await f.calls(),inputs);assert.deepEqual(await readFile(peer.trace),peerInputs);
   if(independentFails){
     const claimRequests=before.stages.find((s:any)=>s.stage.role==='fix').stage.resources;
     assert.equal(claimRequests.length,1);
     assert.ok(f.q.resources().settledOutcome(resourceRequestHash(claimRequests[0])));
     const ledger=f.ledger!.state();
     assert.equal(ledger.claims.length,2);
     assert.equal(ledger.settlements.length,2);
     assert.ok(ledger.claims.every((r:any)=>JSON.parse(r.result).claim.state==='consumed'));
     const same=await openSource();
     try{
       const later=await same.prepare(f.entry.id,'new-fix-at-same-head',undefined,true,candidate,undefined,binding);
       assert.notEqual(later.operation,action.operation);
       assert.equal(records.state(later.operation).stages.length,0);
       assert.equal(records.state(action.operation).terminal?.result.status,'fix_validation_failed');
     }finally{await same.drain();}
   }
   t.diagnostic(JSON.stringify({operation:action.operation,H:head,kind:expectedKind,exits:tested.map(x=>[x.kind,x.exits]),
     originalWriterPid:validation.lease.controllerPid,newModelInputs:0,newDockerRuns:0}));
   return;
 }
 if(scenario==='both'){
   assert.equal(final.phase,'workspace_release_pending',JSON.stringify(final.detail));
   assert.equal(final.detail.reason,'fixture_after_formal_fix_terminal');
   assert.equal(final.result.status,'awaiting_publication');
   const saved=f.q.formalReviews().state(action.operation),release=saved.fixWorkspaceRelease!;
   const lease=release.record.validation.lease,lock=join(final.result.fix.workspace,'.git','tongxu-writer.json');
   const bytes=await readFile(lock),inputs=await f.calls();
   const claim=f.q.status().claims.find((row:any)=>row.operation===action.operation);
   assert.equal(claim.generation,release.generation);
   const noTests=t.mock.method(DockerRuntime.prototype,'run',()=>assert.fail('cold terminal read ran a new test'));
   let app=await coldFormalFix(f,action.operation);
   try{
     const reopened=await app.read();
     assert.equal(reopened.phase,'workspace_release_pending');
     assert.deepEqual(reopened.result,final.result);
     assert.deepEqual(await readFile(lock),bytes);
     await writeFile(lock,JSON.stringify({...lease,generation:randomUUID()}));
     try{
       const refused=await app.settle();
       assert.equal(refused.phase,'workspace_release_pending');
       assert.deepEqual(f.q.status().claims.find((row:any)=>row.operation===action.operation),claim);
     }finally{await writeFile(lock,bytes);}
     const complete=FormalReviews.prototype.completeFixWorkspaceRelease;
     const failArchive=t.mock.method(FormalReviews.prototype,'completeFixWorkspaceRelease',function(this:FormalReviews,...args:Parameters<typeof complete>){
       assert.equal(args[0],action.operation);
       throw new Error('fixture_after_formal_archive');
     });
     try{assert.equal((await app.settle()).detail.reason,'fixture_after_formal_archive');}
     finally{failArchive.mock.restore();}
     assert.equal(failArchive.mock.callCount(),1);
     assert.deepEqual(f.q.status().claims.find((row:any)=>row.operation===action.operation),claim);
     assert.equal(await exists(lock),false);
     const archived=join(lease.operation,'ownership-history',lease.generation);
     assert.deepEqual(await readFile(archived+'-lock.json'),bytes);
     const releaseReceipt=await readFile(archived+'-released.json');
     await app.close();
     app=await coldFormalFix(f,action.operation);
     final=await app.settle();
     assert.equal(final.phase,'awaiting_publication',JSON.stringify(final.detail));
     assert.equal(final.holdsTarget,false);
     assert.deepEqual((await app.settle()).result,final.result);
     assert.deepEqual(await readFile(archived+'-released.json'),releaseReceipt);
   }finally{await app.close();noTests.mock.restore();}
   assert.equal(noTests.mock.callCount(),0);assert.deepEqual(await f.calls(),inputs);
 }
 if(sharedFailure){
   assert.equal(final.phase,'waiting',JSON.stringify(final.detail));
   assert.equal(final.detail.reason,'formal_fixed_candidate_tests_failed');
   const root=join(f.q.formalReviews().state(action.operation).request.directory,'project');
   assert.equal(await git(join(root,'workspace'),['rev-parse','HEAD']),candidate.H);
   assert.equal(await exists(join(root,'supplement-tests')),false);
   await assertFormalFailureClosed(t,f,action.operation,'independent');
   return;
 }
 if(!passes){
   assert.equal(final.phase,'waiting',JSON.stringify(final.detail));
   assert.equal(final.detail.reason,'formal_fixed_project_work_tests_failed');
   assert.equal(final.result,null);
   const state=f.q.formalReviews().state(action.operation),root=join(state.request.directory,'project');
   const failed=JSON.parse(await readFile(join(root,'project-work-tests','result.json'),'utf8'));
   const independent=JSON.parse(await readFile(join(root,'operation/tests/formal-final/result.json'),'utf8'));
   assert.equal(independent.passed,true);
   assert.equal(failed.passed,false);
   assert.equal(failed.executionHealthy,true);
   assert.deepEqual(failed.tools.map((tool:any)=>[tool.id,tool.exitCode]),[[differentMountFailure?'supplement-current':'work-acceptance',7]]);
   assert.equal(await git(join(root,'workspace'),['rev-parse','HEAD']),candidate.H);
   await assertFormalFailureClosed(t,f,action.operation,'ordinary');
   return;
 }
 if(supplementFails){
   assert.equal(final.phase,'waiting',JSON.stringify(final.detail));
   assert.equal(final.detail.reason,'formal_fixed_supplement_tests_failed');
   const state=f.q.formalReviews().state(action.operation),root=join(state.request.directory,'project');
   const failed=JSON.parse(await readFile(join(root,'supplement-tests','result.json'),'utf8'));
   assert.equal(failed.executionHealthy,true);
   assert.equal(failed.passed,false);
   assert.deepEqual(failed.tools.map((tool:any)=>[tool.id,tool.exitCode]),[['supplement-'+revision.inputSha256.slice(0,20),8]]);
   await assertFormalFailureClosed(t,f,action.operation,'supplement');
   return;
 }
 assert.equal(final.phase,'awaiting_publication',JSON.stringify(final.detail));
 const {fix}=final.result,proof=fix.reviewFixRecord.projectWorkVerification;
 assert.notEqual(fix.H1,candidate.H);
 if(shared){
   assert.equal(fix.tested.testPlanSha256,testPlanSha256);
   assert.deepEqual(fix.tested.tools.map((tool:any)=>tool.id),tools.map(tool=>tool.id));
   assert.equal(proof.independent,sameMount?true:undefined);
   assert.deepEqual(proof.tests.tools.map((tool:any)=>tool.id),(sameMount?tools:tools.slice(1)).map(tool=>tool.id));
   const check=fix.reviewFixRecord.supplementVerification;
   assert.equal(check.tests.passed,true);
   assert.equal(await exists(join(fix.workspace,'..','project-work-tests')),!sameMount);
   await publishFixtureRepair(t,f,fix);
   await f.controls.advance(true,f.entry.id);
   const successor=f.q.formalReviews().forEntry(f.entry.id).find(s=>s.request.previousOperation===action.operation);
   assert.ok(successor);
   assert.equal((await ended(f,successor.operation,generated?180000:undefined)).phase,'pass');
   const handoff=(await f.controls.workRepairInbox(target,randomUUID(),'Read the current formal handoff for this supplement'))?.endedRepair?.published;
   assert.ok(handoff);
   const next={...revision,inputSha256:hash('later ordinary amendment'),validation:{description:'Later test',script:'void 0'}};
   const registered={testPlan,testPlanSha256,generatedDirectories};
   const continued=JSON.parse(await supplementTestPlan(registered,next,handoff));
   assert.equal(continued.tools.filter((tool:any)=>tool.id==='work-acceptance').length,1);
   assert.ok(continued.tools.some((tool:any)=>canonical(tool)===canonical(tools[0])));
   assert.equal(continued.tools.length,tools.length+2);
   // A subsequent attempt to remove a still-required independent obligation remains blocked.
   await assert.rejects(supplementTestPlan(registered,revision,handoff,handoff.testPlans),
     /formal_repair_supplement_test_still_required/);
   if(generated){
     const oldPlan=handoff.testPlans[0]!,planBytes=await readFile(oldPlan.path),altered=JSON.parse(planBytes.toString());
     const conflictPlan=join(f.root,'wrong-build-plan.json');
     for(const changer of [(p:any)=>p.tools.find((tool:any)=>tool.id==='build').writableOutputs=['unregistered'],
       (p:any)=>p.executor.endpoint='unix:///different-engine.sock']){
       const bad=structuredClone(altered);changer(bad);
       const bytes=canonical(bad);await writeFile(conflictPlan,bytes);
       await assert.rejects(supplementTestPlan(registered,next,{...handoff,testPlans:[{path:conflictPlan,sha256:hash(bytes)}]}),
         /formal_repair_supplement_test_config_changed/);
     }
     const {testProject}=await import('../../src/project-repair.js');
     const continuation=join(f.root,'ordinary-handoff-tests.json'),bytes=canonical(continued),directory=join(f.root,'ordinary-handoff-verification');
     await writeFile(continuation,bytes);
     const checked=await testProject(fix.workspace,directory,{...proof.plan.project,testPlan:continuation,testPlanSha256:hash(bytes)});
     assert.equal(checked.passed,true,JSON.stringify(checked));
     assert.equal(continued.tools.filter((tool:any)=>tool.id==='build').length,1);
     const mount=async(id:string)=>JSON.parse(await readFile(join(directory,'tool-'+continued.tools.findIndex((tool:any)=>tool.id===id),'execution.json'),'utf8')).paths.outputMounts;
     assert.deepEqual((await mount('build')).map(({path,writable}:any)=>[path,writable]),[['dist',true]]);
     assert.deepEqual((await mount('supplement-current')).map(({path,writable}:any)=>[path,writable]),[['dist',false]]);
     const current=f.q.formalReviews().state(successor.operation);
     for(const original of [fix.reviewFixRecord.projectWorkVerification,fix.reviewFixRecord.supplementVerification]){
       const assertOriginals:Array<(q:QueueStore)=>void>=[];
       assert.equal((await f.controls['currentView'](f.q,current,undefined,assertOriginals)).terminal.result.status,'pass');
       assert.ok(assertOriginals.length>=2);
       const resultPath=join(original.directory,'result.json'),unavailable=resultPath+'.held-for-late-read';
       await rename(resultPath,unavailable);
       try{assert.throws(()=>assertOriginals.forEach(assertOriginal=>assertOriginal(f.q)),/formal_historical_work_test_capture_changed/);}
       finally{await rename(unavailable,resultPath);}
     }
     t.diagnostic(JSON.stringify({H2:fix.H1,ordinaryImage:continued.executor.image,testedTree:checked.T,buildSteps:1,localProtocolReviewOnly:true}));
   }
   return;
 }
 assert.equal(fix.tested.testPlanSha256,hash(canonical(formalPlan)));
 assert.deepEqual(fix.tested.tools.map((tool:any)=>tool.id),['fixture-node-tests']);
 assert.equal(proof.tests.testPlanSha256===testPlanSha256,!replaces);
 assert.deepEqual(proof.tests.tools.map((tool:any)=>tool.id),(replaces?tools.slice(1):tools).map(tool=>tool.id));
 if(replaces){
   assert.deepEqual(fix.reviewFixRecord.supplementVerification.tests.tools.map((tool:any)=>tool.id),['supplement-'+revision.inputSha256.slice(0,20)]);
 }
 assert.equal(proof.binding.candidate.H,fix.H1);
 assert.equal(proof.binding.testedTree,fix.testCandidateBinding.testedTree);
 const {verifiedFormalWorkTests}=await import('../../src/formal-project-work-tests.js');
 const saved=f.q.formalReviews().state(action.operation).request.projectWorkTest;
 const revisions=replaces?[{requestId,originalRequestId:requestId,revision}]:[];
 await verifiedFormalWorkTests(saved,proof,fix.H1,revisions);
 await assert.rejects(verifiedFormalWorkTests(saved,proof,candidate.H,revisions),/formal_project_work_test_capture_changed/);
 const output=join(proof.directory,'tool-0/stdout');
 await writeFile(output,'changed after the test');
 await assert.rejects(verifiedFormalWorkTests(saved,proof,fix.H1,revisions),/formal_project_work_test_capture_changed/);
});

for(const outcome of ['unstarted','published','published with old PASS','published cold retry','published cold retry mounts','published before mkdir','published Git retry',
 'published switch after test','published second repair','published equivalent original','published different view','published revoked','published test debit revoked'] as const)test('historical repair missing its ordinary work test: '+outcome,async t=>{
 const executor=process.env.TONGXU_TEST_DOCKER_CONFIG?
   JSON.parse(await readFile(process.env.TONGXU_TEST_DOCKER_CONFIG,'utf8')) as DockerConfig:undefined;
 const docker=outcome==='unstarted'?undefined:await dockerProtocolFixture(t,executor?.endpoint);
 const {f,peer}=await dualPrograms(t,'fix',docker?.config??unusedDockerFixture);
 const candidate={...f.live.candidate},catalog=JSON.parse(await readFile(f.catalog,'utf8')),entry=catalog.entries[0];
 const grant=await f.owner.adopt({kind:'delegate',adoption:f.owner.scope.sha,roles:['implementer'],actions:['implement','test'],
   projectFiles:true,paths:[],targets:[],resourceRefs:[],expiresAt:new Date(Date.now()+3600000).toISOString()});
 const differentView=outcome==='published different view'||outcome==='published second repair';
 const shared=outcome==='published equivalent original'||differentView;
 if(!differentView){
   entry.authorization.implement=entry.authorization.test=grant.sha;
   entry.repair.allowedPaths=[];
 }
 await writeFile(f.catalog,canonical(catalog));
 const plan=JSON.parse(await readFile(entry.repair.testPlan,'utf8'));
 const mounts=outcome==='published cold retry mounts',dependencyDirectory=join(f.root,'node_modules');
 if(mounts){
   await mkdir(dependencyDirectory);
   plan.dependencyDirectory=dependencyDirectory;
   const independent=canonical(plan);
   await writeFile(entry.repair.testPlan,independent);entry.repair.testPlanSha256=hash(independent);
   await writeFile(f.catalog,canonical(catalog));
 }
 const dependencyHash=mounts?await (await import('../../src/sandbox.js')).dependencyDigest(dependencyDirectory):null;
 const bytes=canonical({...plan,tools:[{id:'work-acceptance',argv:[plan.executor.node,'--input-type=module','--eval',
   "import {value} from './sample.js';if(value!==4)process.exit(7)"],timeoutMs:10000}]});
 const testPlan=shared?entry.repair.testPlan:join(f.root,'ordinary-original.json');
 if(!shared)await writeFile(testPlan,bytes);
 const testPlanSha256=hash(await readFile(testPlan));
 const target={source:'work-legacy',requestId:'original',task:hash('ordinary task'),operation:randomUUID()};
 const work={id:randomUUID(),account:7,repository:1,nodeId:'R_1',target};
 const issueBodySha256=hash(f.live.issue.body);
 const binding:FormalCombinationBinding={workId:work.id,version:1,kind:'direct',issueBodySha256,H:candidate.H,
   source:{repository:candidate.repository,H0:candidate.B,H:candidate.H,B:candidate.B,target:candidate.target},
   criteria:{requestId:target.requestId,testPlanSha256,requirements:{goal:'Correct value',acceptance:['value is four'],requirementSha256:issueBodySha256}}};
 const snapshot:AIPreferenceSnapshot={revision:0,scope:{account:{id:7},repository:{id:1,nodeId:'R_1',fullName:candidate.repository}},roles:{
   verifier_impact:{tool:'kimi',executable:peer.binary,model:'fixture/model-next',effort:'future-depth',resolvedModel:null,
     role:'verifier_impact',project:{account:7,repository:1,nodeId:'R_1'},settingsRevision:0,catalogObservedAt:new Date().toISOString()}}};
 let sourceAvailable=true;
 const open=()=>FormalReviewControls.load(f.catalog,hash(canonical(catalog)),f.sources,undefined,async()=>f.live,undefined,
   undefined,()=>snapshot,async()=>[],async (value,read)=>{
     assert.deepEqual(value,binding);
     if(!sourceAvailable)throw new Error('formal_original_project_work_changed');
     return Object.assign(()=>{if(!sourceAvailable)throw new Error('formal_original_project_work_changed');},
       read?{test:{testPlan,testPlanSha256,dependencyHash,...(mounts?{generatedDirectories:['dist']}:{})}}:{});
   });
 f.controls=await open();
 // Build a real old request and its native/SQL records using the old
 // same-Issue plan selection rule. Restore the current gates before reading it.
 const legacyCheck=shared?undefined:t.mock.method(FormalReviewControls.prototype as any,'checkWorkTest',async()=>({test:null,check:()=>{}}));
 const legacyBind=shared?undefined:t.mock.method(FormalReviews.prototype as any,'bindChangedReviewInputs',()=>{});
 const commitFix=QueueFormalRoundHost.prototype.commitFix;
 const legacyFix=shared?t.mock.method(QueueFormalRoundHost.prototype,'commitFix',function(this:QueueFormalRoundHost,...args:Parameters<typeof commitFix>){
   return commitFix.apply(this,[args[0],args[1],{workTest:null,supplement:args[2]?.supplement??null}]);
 }):undefined;
 const first=await f.controls.prepare(f.entry.id,'legacy-without-plan',undefined,true,candidate,work,binding);
 const records=f.q.formalReviews(),legacyRequest=records.state(first.operation).request;
 assert.equal(legacyRequest.projectWorkTest?.testPlanSha256,shared?testPlanSha256:undefined);
 let oldReview:string|undefined;
 if(outcome!=='unstarted'){
   await f.controls.begin(f.entry.id,first.operation);
   assert.equal((await ended(f,first.operation)).phase,'awaiting_publication');
   if(outcome==='published with old PASS'){
     const previous=records.state(first.operation);
     await publishFixtureRepair(t,f,previous.terminal.result.fix);
     // Boot the child through the former scheduler's no-work-test path. The
     // saved child still has the original combination, without a test receipt.
     const legacyParent={...previous,request:{...previous.request,projectWorkTest:{testPlan,testPlanSha256,dependencyHash:null}}};
     const child=await f.controls.prepare(f.entry.id,'legacy-published-review',legacyParent);
     await f.controls.begin(f.entry.id,child.operation);
   assert.equal((await ended(f,child.operation)).phase,'needs_evidence');
   assert.equal(records.state(child.operation).terminal.result.status,'pass');
     oldReview=child.operation;
   }
 }
 legacyBind?.mock.restore();legacyCheck?.mock.restore();legacyFix?.mock.restore();
 await f.controls.drain();
 f.controls=await open();
 const before=await f.calls();
 if(outcome==='unstarted'){
   assert.equal((await f.controls.report(f.entry.id,first.operation)).legacyWorkTestMissing,true);
   sourceAvailable=false;
   await assert.rejects(f.controls.closeUnstarted(f.entry.id,first.operation),/formal_original_project_work_changed/);
   sourceAvailable=true;
   const unknown=join(legacyRequest.directory,'turn-1-intent.json');
   await writeFile(unknown,'{}');
   await assert.rejects(f.controls.closeUnstarted(f.entry.id,first.operation),/formal_closeout_original_effect_unverified/);
   await rm(unknown);
   const closed=await f.controls.closeUnstarted(f.entry.id,first.operation);
   assert.equal(closed.phase,'closed_unstarted');
   assert.equal((await f.controls.report(f.entry.id,first.operation)).result.reason,'formal_project_work_test_binding_missing');
   const begin=()=>f.controls.prepare(f.entry.id,'closeout-new-work-test',undefined,true,candidate,work,binding);
   const next=await begin();
   assert.notEqual(next.operation,first.operation);
   assert.equal(records.state(next.operation).request.projectWorkTest.testPlanSha256,testPlanSha256);
   assert.equal((await begin()).operation,next.operation);
   assert.deepEqual(records.state(first.operation).request,legacyRequest);
   assert.deepEqual(await f.calls(),before);
   return;
 }
 const historicalFix=records.state(first.operation).terminal.result.fix;
 assert.equal(historicalFix.reviewFixRecord.projectWorkVerification,undefined);
 const publication=oldReview?undefined:await publishFixtureRepair(t,f,historicalFix);
 if(differentView){
   // The old scoped repair tested the Git work directory. The current
   // ordinary obligation uses a Git-free checkout of the published commit.
   entry.authorization.implement=entry.authorization.test=grant.sha;
   entry.repair.allowedPaths=[];
   await writeFile(f.catalog,canonical(catalog));
   await f.controls.drain();f.controls=await open();
 }
 if(outcome==='published equivalent original'){
   const starts=(await docker!.read()).calls.filter((args:string[])=>args[0]==='start').length;
   await f.controls.advance(false,f.entry.id);
   const next=records.forEntry(f.entry.id).find(row=>row.request.previousOperation===first.operation);
   assert.ok(next?.request.projectWorkVerification?.independent);
   assert.equal(next.request.projectWorkVerification.binding.candidate.H,historicalFix.H1);
   assert.equal(next.request.historicalWorkRevalidation,undefined);
   assert.equal((await ended(f,next.operation)).phase,'pass');
   assert.equal((await docker!.read()).calls.filter((args:string[])=>args[0]==='start').length,starts);
   await f.controls.drain();f.controls=await open();
   assert.equal((await f.controls.report(f.entry.id,next.operation)).phase,'pass');
   await writeFile(join(next.request.projectWorkVerification.directory,'tool-0','stdout'),'damaged original');
   assert.equal((await f.controls.report(f.entry.id,next.operation)).phase,'needs_evidence');
   assert.deepEqual(records.state(first.operation).terminal.result.fix,historicalFix);
   return;
 }
 // Background polling must not launch this corrective admission.
 await f.controls.advance(false,f.entry.id);
 assert.equal(records.forEntry(f.entry.id).length,oldReview?2:1);
 assert.equal((await f.controls.workRepairInbox(target,randomUUID(),'Read the current formal handoff for this supplement'))?.endedRepair,undefined);
 const start=()=>f.controls.prepare(f.entry.id,'explicit-legacy-revalidation');
 const fresh=await start(),state=records.state(fresh.operation);
 assert.equal(state.request.previousOperation,first.operation);
 assert.equal(state.request.historicalWorkRevalidation,true);
 assert.equal(state.request.candidate.H,historicalFix.H1);
 assert.equal(state.request.projectWorkVerification,undefined);
 assert.equal((await start()).operation,fresh.operation);
 if(outcome==='published cold retry'||mounts||outcome==='published before mkdir'||outcome==='published Git retry'){
   const observerFailure=outcome==='published cold retry'||mounts,beforeMkdir=outcome==='published before mkdir';
   if(observerFailure)await docker!.set({observeUnavailable:true});
   const progress=FormalReviews.prototype.progress;
   const oldProgress=t.mock.method(FormalReviews.prototype,'progress',function(this:FormalReviews,id:string,phase:string,detail:Record<string,any>){
     if(observerFailure&&phase==='historical_work_test_observation_failed')return;
     progress.call(this,id,phase,detail);
     if(beforeMkdir&&phase==='historical_work_test_attempt')throw new Error('fixture_interrupted_after_attempt');
     if(outcome==='published Git retry'&&phase==='historical_work_test_git_intent')
       writeFileSync(join(detail.directory,'work','.git'),'invalid gitdir');
   });
   await f.controls.begin(f.entry.id,fresh.operation);
   const failed=await ended(f,fresh.operation);
   oldProgress.mock.restore();
   assert.equal(failed.detail.reason,observerFailure?'docker_existing_runtime_unavailable':beforeMkdir?'fixture_interrupted_after_attempt':'git_mutation_incomplete');
   assert.equal(records.stage(fresh.operation,'round-2/test-1').dispatched,false);
   const previous=join(state.request.directory,'historical-work','registered-test'),progressFile=join(previous,'test-progress.json');
   const originalProgress=beforeMkdir?null:await readFile(progressFile);
   const starts=(await docker!.read()).calls.filter((args:string[])=>args[0]==='start').length;
   if(observerFailure)await docker!.set({observeUnavailable:false});
   await f.controls.drain();
   f.controls=await open();
   if(beforeMkdir)assert.equal(await exists(previous),false);
   else{
     const probe=join(previous,'runtime','probe');
     if(observerFailure){await mkdir(probe);await writeFile(join(probe,'execution.json'),'{}');}
     else{
       const exit=JSON.parse(await readFile(join(previous,'git-setup-0','exit.json'),'utf8'));
       assert.ok(Number.isInteger(exit.code)&&exit.code!==0);
       await rename(previous,previous+'-hidden');
     }
     await f.controls.begin(f.entry.id,fresh.operation);
     assert.equal((await ended(f,fresh.operation)).detail.reason,'formal_historical_work_test_start_unknown');
     assert.equal((await docker!.read()).calls.filter((args:string[])=>args[0]==='start').length,starts);
     if(observerFailure)await rm(probe,{recursive:true});
     else await rename(previous+'-hidden',previous);
   }
   await f.controls.begin(f.entry.id,fresh.operation);
   assert.equal((await ended(f,fresh.operation)).phase,'pass');
   const tested=records.stage(fresh.operation,'round-2/test-1').returned!.result;
   assert.notEqual(tested.directory,previous);
   assert.equal(tested.binding.candidate.H,historicalFix.H1);
   if(originalProgress)assert.deepEqual(await readFile(progressFile),originalProgress);
   assert.equal((await docker!.read()).calls.filter((args:string[])=>args[0]==='start').length,starts+2);
   return;
 }
 if(outcome==='published switch after test'||outcome==='published second repair'){
   const code=await readFile(f.n.config.codexExecutable,'utf8');
   const changed=outcome==='published switch after test'?
     code.replace('incomplete="confirmed"===\'incomplete\'','incomplete=!!context.publishedWorkRevalidation'):
     code.replace(".includes('value=4'));", ".includes('value=4'))||!!context.publishedWorkRevalidation;")
       .replace('export const value=4;','export const value=4; // second repair');
   assert.notEqual(changed,code);
   await writeFile(f.n.config.codexExecutable,changed);
 }
 if(outcome==='published revoked')await writeFile(join(state.request.directory,'revoked.json'),'{}');
 if(outcome==='published test debit revoked')await f.owner.adopt({kind:'revoke',decision:grant.sha});
 await f.controls.begin(f.entry.id,fresh.operation);
 const result=await ended(f,fresh.operation);
 if(outcome==='published switch after test'){
   assert.equal(result.phase,'needs_evidence');
   assert.equal(result.resourcesSettled,true);
   const old=records.state(fresh.operation),tested=records.stage(fresh.operation,'round-2/test-1').returned!.result;
   const stdout=join(tested.directory,'tool-0','stdout'),original=await readFile(stdout);
   snapshot.roles.verifier_impact={...snapshot.roles.verifier_impact!,model:'fixture/model-a'};
   await writeFile(stdout,'changed');
   await assert.rejects(f.controls.prepare(f.entry.id,'switch-test-changed'),/formal_project_work_test_capture_changed/);
   await writeFile(stdout,original);
   const revoked=join(old.request.directory,'revoked.json');
   await writeFile(revoked,'{}');
   await assert.rejects(f.controls.prepare(f.entry.id,'switch-test-revoked'),/repair_revoked/);
   await rm(revoked);
   const calls=(await docker!.read()).calls.length;
   const next=await f.controls.prepare(f.entry.id,'switch-test-complete');
   assert.notEqual(next.operation,fresh.operation);
   assert.equal(records.state(next.operation).request.historicalWorkTestSource,fresh.operation);
   await f.controls.begin(f.entry.id,next.operation);
   assert.equal((await ended(f,next.operation)).phase,'needs_evidence');
   assert.equal(records.stage(next.operation,'round-2/impact-initial').returned!.proof.native.model,'fixture/model-a');
   assert.equal((await docker!.read()).calls.length,calls);
   assert.deepEqual(records.state(fresh.operation).terminal,old.terminal);
   await f.owner.adopt({kind:'revoke',decision:grant.sha});
   snapshot.roles.verifier_impact={...snapshot.roles.verifier_impact!,model:'fixture/model-next'};
   await assert.rejects(f.controls.prepare(f.entry.id,'switch-test-grant-revoked'),/formal_historical_work_test_authority_required/);
   assert.equal((await docker!.read()).calls.length,calls);
   return;
 }
 if(outcome==='published second repair'){
   assert.equal(result.phase,'awaiting_publication',JSON.stringify(result.detail));
   const fix=result.result.fix;
   assert.notEqual(fix.H1,historicalFix.H1);
   await publishFixtureRepair(t,f,fix,true,publication);
   await f.controls.advance(true,f.entry.id);
   const all=records.forEntry(f.entry.id,true);
   const verifier=all.find(row=>row.request.previousOperation===fresh.operation&&row.request.candidateMaterialOnly);
   assert.equal(verifier?.terminal.result.status,'candidate_material_recorded');
   assert.equal(verifier.request.historicalWorkRevalidation,undefined);
   const child=all.find(row=>row.request.previousOperation===fresh.operation&&!row.request.candidateMaterialOnly);
   assert.equal(child?.request.historicalWorkRevalidation,undefined);
   assert.equal(child?.request.projectWorkVerification.binding.candidate.H,fix.H1);
   assert.equal((await ended(f,child?.operation)).phase,'pass');
   return;
 }
 if(outcome==='published revoked'||outcome==='published test debit revoked'){
   assert.equal(result.phase,'waiting');
   assert.match(result.detail.reason,outcome==='published revoked'?/^repair_revoked$/:/decision_revoked/);
   assert.equal(records.state(fresh.operation).stages.some((s:any)=>s.dispatched),false);
   assert.deepEqual(await f.calls(),before);
   return;
 }
 assert.equal(result.phase,'pass',JSON.stringify(result.detail));
 const tested=records.stage(fresh.operation,'round-2/test-1').returned!.result;
 assert.equal(tested.binding.candidate.H,historicalFix.H1);
 assert.equal(tested.binding.testPlanSha256,testPlanSha256);
 assert.equal(tested.tests.passed,true);
 const reviewedInput=(await readFile(join(state.request.directory,'round-2-correctness-initial','stdin.ndjson'),'utf8'))
   .split('\n').filter(Boolean).map(frame=>JSON.parse(frame)).find(frame=>frame.method==='turn/start').params.input[0].text;
 assert.deepEqual(JSON.parse(reviewedInput).publishedWorkRevalidation,{tests:tested.tests,binding:tested.binding});
 if(oldReview)assert.equal(records.state(oldReview).terminal.result.status,'pass');
 assert.equal((await f.controls.workRepairInbox(target,randomUUID(),'Read the current formal handoff for this supplement'))?.endedRepair?.H,historicalFix.H1);
 assert.deepEqual(records.state(first.operation).terminal.result.fix,historicalFix);
 assert.equal((await start()).operation,fresh.operation);
 const trace=await f.calls();
 const stdout=join(tested.directory,'tool-0','stdout');
 await writeFile(stdout,'damaged test original');
 assert.equal((await f.controls.report(f.entry.id,fresh.operation)).phase,'needs_evidence');
 assert.equal((await f.controls.workRepairInbox(target,randomUUID(),'Read the current formal handoff for this supplement'))?.endedRepair,undefined);
 await f.controls.begin(f.entry.id,fresh.operation);
 assert.deepEqual(await f.calls(),trace);
});

test('same-head formal closeout accepts only proved criteria staleness and leaves other claims alone',async t=>{
 const f=await formalFixture(t),candidate=f.live.candidate;
 const original={requestId:'prior',testPlanSha256:f.entry.repair.testPlanSha256,
   requirements:{goal:'Original',acceptance:['Original'],requirementSha256:hash('old requirements')}};
 const current={...original,requestId:'supplement',requirements:{...original.requirements,requirementSha256:hash('new requirements')}};
 const binding={workId:randomUUID(),version:1,issueBodySha256:hash(f.live.issue.body),H:candidate.H,
   source:{repository:candidate.repository,target:candidate.target,H0:candidate.B,H:candidate.H,B:candidate.B},criteria:original};
 let mode='unchanged';
 const open=async()=>FormalReviewControls.load(f.catalog,hash(await readFile(f.catalog)),f.sources,undefined,
   async()=>f.live,undefined,undefined,undefined,undefined,async actual=>{
     if(mode==='unknown')throw new Error('formal_original_project_work_changed');
     if(mode==='changed')throw new FormalWorkCriteriaChanged({reason:'formal_project_work_criteria_changed',
       originalCombination:actual,originalCriteria:original,currentCriteria:current});
     return ()=>{};
   });
 const first=await open(),op=(await first.prepare(f.entry.id,'criteria-older',undefined,true,candidate,undefined,binding)).operation;
 const records=f.q.formalReviews(),request=records.state(op).request;
 await assert.rejects(first.closeUnstarted(f.entry.id,op),/formal_closeout_stale_candidate_unverified/);
 await first.drain();
 const cold=await open();t.after(()=>cold.drain());
 mode='unknown';
 await assert.rejects(cold.closeUnstarted(f.entry.id,op),/formal_original_project_work_changed/);
 assert.equal(records.state(op).holdsTarget,true);
 mode='changed';
 cold['active'].set(op,Promise.resolve());
 await assert.rejects(cold.closeUnstarted(f.entry.id,op),/formal_closeout_original_effect_unverified/);
 cold['active'].delete(op);
 const displaced=request.directory+'-damaged';
 await rename(request.directory,displaced);
 try{await assert.rejects(cold.closeUnstarted(f.entry.id,op),/formal_closeout_original_effect_unverified/);}
 finally{await rename(displaced,request.directory);}
 const uncertain=join(request.directory,'turn-1-intent.json');
 await writeFile(uncertain,'{}');
 await assert.rejects(cold.closeUnstarted(f.entry.id,op),/formal_closeout_original_effect_unverified/);
 assert.equal(records.state(op).holdsTarget,true);
 await rm(uncertain);
 const closed=await cold.closeUnstarted(f.entry.id,op);
 assert.equal(closed.holdsTarget,false);
 const report=await cold.report(f.entry.id,op);
 assert.deepEqual(report.result.stale,{reason:'formal_project_work_criteria_changed',originalCombination:binding,originalCriteria:original,currentCriteria:current});
 mode='unchanged';
 const next=await cold.prepare(f.entry.id,'criteria-newer',undefined,true,candidate,undefined,{...binding,criteria:current});
 assert.equal((await cold.closeUnstarted(f.entry.id,op)).phase,'closed_unstarted');
 assert.equal(records.state(next.operation).holdsTarget,true);
 assert.deepEqual(records.state(op).request,request);
 assert.deepEqual(await f.calls(),[]);
});
