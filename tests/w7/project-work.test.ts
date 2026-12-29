import {hasIssueAcceptancePlan} from '../../src/project-issue-review.js';
import {workValidationProblem,workValidationInvocation} from '../../src/work-validation-invocation.js';
import test from 'node:test';
import childProcess from 'node:child_process';
import fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import assert from 'node:assert/strict';
import {cp,mkdtemp,mkdir,writeFile,readFile,rm,readdir,rename,symlink,utimes} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {tmpdir} from 'node:os';
import {Worker} from 'node:worker_threads';
import {once} from 'node:events';
import {git,gitReadOnly,exists,checkRepairIndex,tree,projectFilePath,projectPathWritable} from '../../src/repair-workspace.js';
import {QueueStore} from '../../src/queue-store.js';
import {hash} from '../../src/snapshot.js';
import {canonical} from '../../src/comparison.js';
import {ProjectWorkStore,type ProjectWorkDraft} from '../../src/project-work-store.js';
import {FormalWorkCriteriaChanged,ProjectWork,sharedCombinationEvidence} from '../../src/project-work.js';
import type {PublishedSupplementCheck} from '../../src/formal-repair-inbox.js';
import {readProjectExplanation,runProjectExplanation} from '../../src/project-delivery-explanation.js';
import {LiveProcess} from '../../src/live-process.js';
import {dockerProtocolFixture} from '../w2/docker-protocol-fixture.js';
import {dependencyDigest} from '../../src/sandbox.js';
import {implementationOutputBytes} from '../../src/implementation-capture.js';
import {BoundedCodexSession,implementationOutputSchema,nativeProjectInput,readRepairSession} from '../../src/repair-native.js';
import {firstCodingWorkflowRevision,readCodingWorkflowRevision,readCodingWorkflowSource} from '../../src/coding-workflow-source.js';
import {integrationOriginals,previewWorkIntegration,readWorkIntegrationPreview,readWorkIntegrationValidation,sharedWorkIntegration,validateWorkIntegration} from '../../src/project-work-integration-preview.js';
import {ProjectWorkOwner} from '../../src/project-work-owner.js';
import {parseWorkProposal} from '../../src/project-work-contract.js';
import {nativePreparationInstructions,workPreparationSchema,workPreparationInstructions,workPreparationInstructionsV1,workPreparationInstructionsV2,workPreparationInstructionsV3,workPreparationVersion,parseWorkPreparationOutput} from '../../src/project-work-contract.js';
import {preparationInputBytes,previousPreparationContext} from '../../src/project-work-preparation.js';
import {verifyRepositoryPath,receiveWorkResult,publishWorkIssueRevision} from '../../src/project-work-runtime.js';
import {repositoryFiles,repositoryFile,checkWorkMaterial} from '../../src/project-work-preparation.js';
import type {ProjectChatScope} from '../../src/project-chat.js';
import type {AIRuntimeChoice} from '../../src/ai-settings.js';
import {captureWorkBilling,sealWorkCurrent,assertWorkCurrent,assertCurrentAttemptEnded} from '../../src/project-work-current.js';
import {fixture as repairFixture} from '../w5/repair-fixture.js';
import {recordedRevisionInput,supplementPlanningDirectory,supplementPlanningStatus} from '../../src/project-supplement-planning.js';

test('a saved rework revision accepts only its exact old or full input and keeps the original objections',()=>{
  const material={head:'a'.repeat(40)},rework={verdict:'REWORK_REQUIRED',report:'Check the download'};
  const prior={approved:false,correctness:{exchanged:rework},minimality:{exchanged:rework}};
  const findings=[{id:'download',description:'Missing failure receipt'}];
  const digest=(review:unknown)=>hash(canonical({material,review}));
  const version=(review:typeof prior)=>({material,review:{...review,unresolvedFindings:findings}} as unknown as Parameters<typeof recordedRevisionInput>[0]);
  const v=version(prior),old=digest(prior),current=digest(v.review);
  assert.notEqual(old,current);
  assert.deepEqual(recordedRevisionInput(v,old).review,prior);
  assert.equal(recordedRevisionInput(v,current),v);
  assert.deepEqual(v.review.unresolvedFindings,findings);
  const mismatch=/project_supplement_review_binding_changed/;
  assert.throws(()=>recordedRevisionInput(v,'0'.repeat(64)),mismatch);
  assert.throws(()=>recordedRevisionInput(version({...prior,correctness:{exchanged:{...rework,report:'Changed'}}}),old),mismatch);
  const pass={exchanged:{verdict:'PASS',report:'OK'}};
  for(const r of [{...prior,approved:true},{...prior,recordedApproved:true},{...prior,correctness:pass,minimality:pass}])
    assert.throws(()=>recordedRevisionInput(version(r),digest(r)),mismatch);
});

test('integration preparation accepts a metadata refresh but rejects changed bytes',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'tongxu-prepare-evidence-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const path=join(directory,'request.json');
  await writeFile(path,'original');
  const unchanged=integrationOriginals(directory,false,['request.json'],true);
  const fixedTime=new Date('2001-01-01T00:00:00Z');
  await utimes(path,fixedTime,fixedTime);
  unchanged();
  await writeFile(path,'modified');
  await utimes(path,fixedTime,fixedTime);
  assert.throws(unchanged,/project_work_integration_review_evidence_changed/);
});
for(const preparation of [false,true])test('integration evidence checks actual bytes when file times coincide, preparation='+preparation,async t=>{
  const directory=await mkdtemp(join(tmpdir(),'tongxu-equal-stamps-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const path=join(directory,'request.json');
  await writeFile(path,'original');
  // Docker can expose the same timestamp on two successive writes. Keep
  // size, inode and both file times identical without delaying the writer.
  const first=fs.lstatSync(path,{bigint:true}),stat=fs.lstatSync;
  const same=t.mock.method(fs,'lstatSync',(...args:Parameters<typeof stat>)=>
    args[0]===path?first:stat(...args));
  syncBuiltinESMExports();
  try{
    const check=integrationOriginals(directory,false,['request.json'],preparation);
    check();
    await writeFile(path,'modified');
    assert.throws(check,/project_work_integration_review_evidence_changed/);
  }finally{same.mock.restore();syncBuiltinESMExports();}
});
test('the final display check sees newly added execution evidence',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'tongxu-display-evidence-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  await writeFile(join(directory,'request.json'),'fixed');
  const check=integrationOriginals(directory,false,()=>fs.readdirSync(directory));
  check();
  await writeFile(join(directory,'failure.json'),'later receipt');
  assert.throws(check,/project_work_integration_review_evidence_changed/);
});
import {projectSupplementReviewMessages,readReviewedSupplement} from '../../src/project-supplement-review.js';
import {additionalFixture} from './additional-cli-fixture.js';
import {runMessages} from '../../src/messages.js';

for(const mode of ['gap','owner','pass'])test('legacy supplement approval uses the initial reports as well as the exchange: '+mode,async t=>{
 const f=await additionalFixture(t,'kimi'),name='project-supplement-requirement.json';
 const input={repository:'fixture/reception',target:{source:'source',requestId:'import',task:'sample',operation:randomUUID()},
   H1:'a'.repeat(40),requestId:'supplement-'+randomUUID(),text:'Only download when ready.'};
 const bytes=canonical({kind:'tongxu-project-supplement-requirement-v1',input,requirement:input.text,
   acceptance:['Wait for the user to click.'],validation:{description:'Ready',script:'console.log("ready")'}});
 const material=join(f.root,name);await writeFile(material,bytes);
 const approved={candidateH:input.H1,reviewedInputSha256:hash(bytes),verdict:'PASS',report:'End of exchange',findings:[],coverageGaps:[],ownerQuestions:[]};
 const initial=mode==='pass'?approved:{...approved,verdict:'REWORK_REQUIRED',
   ownerQuestions:mode==='owner'?['Keep the old download button?']:[],coverageGaps:mode==='gap'?['Download failure evidence']:[]};
 const codex=await readFile(f.codex,'utf8'),kimi=await readFile(f.binary,'utf8');
 const a=codex.replace(/report:'明确标记的进程夹具[^\n]+\+x.messageId/,'report:'+JSON.stringify(canonical(approved)));
 const b=kimi.replace("report:'Explicit '+tool+' fixture complete material report '+turn",
   'report:turn===1?'+JSON.stringify(canonical(initial))+':'+JSON.stringify(canonical(approved)));
 assert.notEqual(a,codex);assert.notEqual(b,kimi);await writeFile(f.codex,a);await writeFile(f.binary,b);
 const original=f.plan.participants[0]!,{aiModel:_,...defaults}=original;
 const completion={...defaults,id:'review-completion',role:'reviewer',tool:'codex',executable:f.codex,executableSha256:hash(a)};
 const minimality={...original,id:'review-minimality',role:'verifier_impact',executableSha256:hash(b)};
 const plan=canonical({...f.plan,participants:[completion,minimality],messages:await projectSupplementReviewMessages(completion.id,minimality.id),
   material:[{name,path:material,sha256:hash(bytes)}],consumeMaterial:[name]});
 await writeFile(f.path,plan);
 const result=await runMessages(f.store,f.path);
 assert.ok(result.completed,JSON.stringify(result.problems));assert.equal(result.messages.length,4);
 const dir=join(f.root,'supplement-reviews');
 await mkdir(dir);
 await writeFile(join(dir,input.requestId+'.json'),canonical({store:f.store,path:f.path,sha256:hash(plan)}));
 const before=await f.calls();
 for(let i=0;i<2;i++)assert.equal(!!await readReviewedSupplement(f.root,input,'fixture'),mode==='pass');
 assert.deepEqual(await f.calls(),before);
});
import {IssueImplementationControls,supplementTestPlan} from '../../src/issue-implementation-controls.js';
const scope={account:{id:1,login:'fixture'},repository:{id:2,nodeId:'REPO2',fullName:'fixture/project'}} as ProjectChatScope;
test('a formal successor has its own supplement review version and does not consume a legacy approval',async t=>{
 const root=await mkdtemp(join(tmpdir(),'tongxu-supplement-review-versions-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const old={repository:'fixture/project',target:{source:'A',requestId:randomUUID(),task:'A',operation:randomUUID()},H1:'a'.repeat(40),requestId:'supplement-'+randomUUID(),text:'one saved request'};
 const next={...old,H1:'b'.repeat(40),formalBase:'c'.repeat(64)};
 const original=supplementPlanningDirectory(root,old),successor=supplementPlanningDirectory(root,next);
 assert.notEqual(original,successor);
 assert.notEqual(successor,supplementPlanningDirectory(root,{...next,formalBase:'d'.repeat(64)}));
 await mkdir(original,{recursive:true});const stored=canonical({input:old});await writeFile(join(original,'request.json'),stored);
 await mkdir(join(root,'supplement-reviews'));await writeFile(join(root,'supplement-reviews',old.requestId+'.json'),'invalid fixture legacy locator');
 assert.equal(await readReviewedSupplement(root,next,'fixture'),null);
 await assert.rejects(readReviewedSupplement(root,old,'fixture'),SyntaxError);
 assert.equal(await supplementPlanningStatus(root,next,{} as any),null);
 assert.equal((await readFile(join(original,'request.json'))).toString(),stored);
});
test('published repair planning reads the tested Git successor and retains the ordinary origin requirements',async t=>{
 const repo=await mkdtemp(join(tmpdir(),'tongxu-supplement-planning-base-'));t.after(()=>rm(repo,{recursive:true,force:true}));
 await git(repo,['init']);const save=async(text:string)=>{
   await writeFile(join(repo,'sample.txt'),text);await git(repo,['add','sample.txt']);
   await git(repo,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m',text]);
   return git(repo,['rev-parse','HEAD']);
 };
 const registeredInitialHead=await save('original registered starting point');
 const H0=await save('original ordinary result'),H1=await save('actual formal repair');
 const target={source:'A',requestId:randomUUID(),task:'A',operation:randomUUID()},id=randomUUID();
 const issue={number:72,body:'Original adopted issue',url:'https://github.com/fixture/project/issues/72'};
 const published={previousH:H0,workspace:repo,reviewOperation:'fresh-dual-review',reviewMaterialSha256:'a'.repeat(64),requirementsSha256:'b'.repeat(64),
   publicationSha256:'c'.repeat(64),fixSha256:'d'.repeat(64),testPlans:[],protectedPaths:[],image:'sha256:'+'e'.repeat(64),
   contract:'Verified repair contract',revisions:[{requirement:'Keep A working',acceptance:['A test remains applicable']}]};
 const ended={operation:'formal-original',round:1,H:H1,sessionId:'original-writer',report:{decision:'repaired'},published};
 const ordinary=join(repo,'ordinary-plan.json'),formal=join(repo,'formal-plan.json');
 const executor={kind:'docker',image:'fixture/current',node:'/usr/bin/node',client:'/fixture/docker',endpoint:'unix:///fixture/docker.sock'};
 const oldTest={id:'work-acceptance',argv:[executor.node,'--test','old.mjs'],timeoutMs:30000};
 const fixedTest={id:'formal-test',argv:[executor.node,'--test','fix.mjs'],timeoutMs:30000};
 const oldBytes=canonical({schemaVersion:2,executor,tools:[oldTest]});await writeFile(ordinary,oldBytes);
 const original={testPlan:ordinary,testPlanSha256:hash(oldBytes)},writePlan=async(config:unknown)=>{
   const bytes=canonical(config);await writeFile(formal,bytes);return {...published,testPlans:[{path:formal,sha256:hash(bytes)}]};
 };
 const criteria={goal:issue.body,acceptance:['A works'],tools:new Map([['work-acceptance',{requirement:issue.body,acceptance:['A works']}]])};
 let observedIssue=issue;
 const controls:IssueImplementationControls=Object.assign(Object.create(IssueImplementationControls.prototype),{
   supplementSource:async()=>({
     ready:true,criteria,root:{issue:issue.number,H0:registeredInitialHead},
     rootRequest:{issue:{number:issue.number,bodySha256:hash(issue.body)},workspaceRequest:{candidate:{H:registeredInitialHead}}},
     entry:{id:'A',repository:'fixture/project',projectFiles:true,workRequestId:target.requestId},
     latest:{result:{status:'completed',H1:H0},plan:{workspace:repo}},request:{workflowPrompt:{},workspaceRequest:original}
   }),
   generated:new Map([['A',{}]]),
   read:async(number:number)=>{assert.equal(number,issue.number);return observedIssue;},
   checkEndedRepair:async(_target:unknown,_id:string,_text:string,H:string)=>assert.equal(H,H1)
 });
 const plan=await controls.supplementPlanningInput(target,id,'late change',ended);
 assert.equal(plan.input.requestId,'supplement-'+id);assert.equal(plan.input.H1,H1);
 assert.equal(plan.registeredInitialHead,registeredInitialHead);
 assert.equal(plan.input.formalBase,hash(canonical(published)));
 assert.deepEqual(plan.previousValidations?.definitions,[{ref:'work-acceptance@'+hash(canonical(oldTest)),requirement:issue.body,acceptance:['A works']}]);
 assert.equal(await git(plan.source.path,['show',plan.source.H+':sample.txt']),'actual formal repair');
 assert.match(plan.issue.body,/Original adopted issue[\s\S]*Verified repair contract[\s\S]*A test remains applicable/);
 await assert.rejects(controls.supplementPlanningInput(target,id,'late change',
   {...ended,published:{...published,previousH:'0'.repeat(40)}}),/formal_repair_supplement_current_base_required/);
 observedIssue={...issue,body:'Changed adopted issue'};
 await assert.rejects(controls.supplementPlanningInput(target,id,'late change',ended),/implementation_issue_source_changed/);
 const amendment={inputSha256:'f'.repeat(64),reviewRun:'a'.repeat(64),validation:{description:'late check',script:'0'},requirement:'late change',acceptance:['late check runs'],replies:[]};
 const {formalRepairSupplementDefinition,formalRepairRevisions}=await import('../../src/formal-repair-inbox.js');
 const {parsePlan,projectPlanBatches}=await import('../../src/verification.js');
 const previous=Array.from({length:16},(_,i)=>({requestId:randomUUID(),originalRequestId:randomUUID(),
   revision:{...amendment,inputSha256:hash('reviewed '+i)}}));
 const latest={revision:amendment,requestId:randomUUID(),originalRequestId:randomUUID(),text:'new',receivedAt:new Date().toISOString()};
 const project={...original,protectedPaths:[],generatedDirectories:[],dependencyHash:null,
   sourceCandidate:{kind:'local-git' as const,repository:'fixture/project',pr:null,H:H1,B:H0,target:'main'},materialPaths:[],contract:'fixture'};
 for(const [prior,newly] of [[16,0],[17,0],[16,1]] as const){
   const all=formalRepairRevisions(prior===16?previous:[...previous,latest],newly?[latest]:[]);
   const def=await formalRepairSupplementDefinition(project,formal,all);
   const raw=JSON.parse(def!.bytes),batches=projectPlanBatches(raw);
   assert.deepEqual(batches.map(p=>p.tools.length),prior+newly===16?[16]:[16,1]);
   assert.deepEqual(batches.flatMap(p=>p.tools.map(t=>t.id)),all.map(item=>'supplement-'+item.revision.inputSha256.slice(0,20)));
   if(all.length===16)continue;
   assert.throws(()=>parsePlan({schemaVersion:2,executor,tools:batches.flatMap(p=>p.tools)}),/invalid_test_plan/);
   for(const invalid of [[raw.tools[0]],[],Array(17).fill(raw.tools[0]),[fixedTest]])
     assert.throws(()=>projectPlanBatches({...raw,supplementBatches:[invalid]}));
   const inherited=await writePlan(raw),extra={...amendment,inputSha256:hash('next ordinary receipt')};
   const later=await supplementTestPlan(original,extra,inherited);
   const receipt=projectPlanBatches(JSON.parse(later));
   assert.deepEqual(receipt.map(p=>p.tools.length),[16,3]);
   assert.equal(receipt[1]!.tools.at(-1)!.id,'supplement-'+extra.inputSha256.slice(0,20));
 }
 const proof=await writePlan({schemaVersion:2,executor,tools:[fixedTest]});
 const merged=JSON.parse(await supplementTestPlan(original,amendment,proof));
 assert.deepEqual(merged.tools.slice(0,2),[oldTest,fixedTest]);assert.equal(merged.executor.image,published.image);assert.equal(merged.tools.length,3);
 const replaces=[{ref:'work-acceptance@'+hash(canonical(oldTest)),retired:'The deadline is 24 hours',retained:['A works']}];
 const revision={...amendment,validation:{...amendment.validation,replaces}};
 const replacement=JSON.parse(await supplementTestPlan(original,revision,proof));
 assert.deepEqual(replacement.tools.map((t:any)=>t.id),[fixedTest.id,'supplement-'+amendment.inputSha256.slice(0,20)]);
 assert.equal(await readFile(ordinary,'utf8'),oldBytes);
 await assert.rejects(supplementTestPlan(original,{...revision,validation:{...revision.validation,replaces:[{...replaces[0]!,ref:'work-acceptance@'+'0'.repeat(64)}]}}),/replacement_changed/);
 const stillRequired=await writePlan({schemaVersion:2,executor,tools:[oldTest]});
 await assert.rejects(supplementTestPlan(original,revision,stillRequired),/test_still_required/);
 await assert.rejects(supplementTestPlan(original,revision,undefined,stillRequired.testPlans),/test_still_required/);
 const changed=await writePlan({schemaVersion:2,executor:{...executor,endpoint:'unix:///different.sock'},tools:[fixedTest]});
 await assert.rejects(supplementTestPlan(original,amendment,changed),/formal_repair_supplement_test_config_changed/);
 await assert.rejects(supplementTestPlan(original,amendment,proof),/formal_repair_supplement_evidence_missing/);
});
test('large implementation originals stay readable at restart and during combination snapshots',async t=>{
 const f=await repairFixture(t),directory=join(f.root,'billing'),observed=await captureWorkBilling(f.config,directory,()=>{});
 const native=join(f.root,'retained'),file=join(native,'stdout.ndjson');
 await mkdir(native);
 const frames=Math.min(1040,Math.floor(implementationOutputBytes/65536));
 const frame=JSON.stringify({text:'x'.repeat(65524)})+'\n';
 await writeFile(file,frame.repeat(frames));
 const stat=fs.statSync(file);assert.equal(stat.size,frames*65536);t.diagnostic('retained bytes '+stat.size);
 const ref=await sealWorkCurrent(join(f.root,'current.json'),{metadataDirectory:directory},observed.observedAt,86400000,[directory],[file]);
 const check=integrationOriginals(native,false,['stdout.ndjson'],true);
 assert.equal(assertWorkCurrent(ref).observedAt,observed.observedAt);check();
 const fd=fs.openSync(file,'r+');
 try{fs.writeSync(fd,Buffer.from('z'),0,1,stat.size-5);}finally{fs.closeSync(fd);}
 assert.throws(check,/project_work_integration_review_evidence_changed/);
 assert.throws(()=>assertWorkCurrent(ref),/project_work_current_check_changed/);
});
test('current billing observations use only official metadata and immutable expiry; partial active attempts cannot be replaced',async t=>{
 const f=await repairFixture(t),parent=join(f.root,'attempt');await mkdir(parent);
 const warning={method:'configWarning',params:{summary:'Fixture ignored a configuration entry',details:null},emittedAtMs:100};
 const changedSkills={method:'skills/changed',params:{},emittedAtMs:101};
 const executable=f.config.codexExecutable,original=await readFile(executable,'utf8'),accountRead="if(m.method==='account/read')";
 assert.ok(original.includes(accountRead));
 await writeFile(executable,original.replace(accountRead,accountRead+'{emit('+JSON.stringify(warning)+');emit('+JSON.stringify(changedSkills)+');}'+accountRead));
 const directory=join(parent,'billing'),observed=await captureWorkBilling(f.config,directory,()=>{}),sent=(await readFile(join(directory,'stdin.ndjson'),'utf8')).trim().split('\n').map(x=>JSON.parse(x));
 assert.deepEqual(sent.map(x=>x.method),['initialize','initialized','account/read','config/read','account/rateLimits/read']);assert.equal((await readFile(f.trace,'utf8')).includes('model-input'),false);
 const ref=await sealWorkCurrent(join(f.root,'current.json'),{metadataDirectory:directory},observed.observedAt,86400000,[directory]);assert.equal(assertWorkCurrent(ref).observedAt,observed.observedAt);
 const clock=Date.now;try{Date.now=()=>Date.parse(observed.observedAt)+86400001;assert.throws(()=>assertWorkCurrent(ref),/expired/);assert.equal(assertWorkCurrent(ref,undefined,true).observedAt,observed.observedAt);}finally{Date.now=clock;}
 const processPath=join(directory,'process.json'),processBytes=await readFile(processPath);await writeFile(processPath,canonical({pid:process.pid}));await assert.rejects(assertCurrentAttemptEnded(parent,{} as any),/incomplete/);await writeFile(processPath,processBytes);
 const output=join(directory,'stdout.ndjson'),statusPath=join(directory,'capture-status.json');
 const stdout=await readFile(output,'utf8'),status=JSON.parse(await readFile(statusPath,'utf8')),warningLine=JSON.stringify(warning);
 assert.ok(stdout.split('\n').includes(warningLine));
 assert.ok(stdout.split('\n').includes(JSON.stringify(changedSkills)));
 const replaceWarning=async(replacement:unknown)=>{
   const changed=stdout.replace(warningLine,JSON.stringify(replacement));
   await writeFile(output,changed);
   // The metadata parser must reject malformed frames even when capture hashes agree.
   await writeFile(statusPath,canonical({...status,files:{...status.files,'stdout.ndjson':hash(changed)}}));
 };
 for(const invalid of [
   {...changedSkills,id:5},
   {...changedSkills,params:{account:'unexpected'}},
   {...changedSkills,emittedAtMs:-1},
   {...changedSkills,result:{}},
   {...warning,id:5},
   {...warning,emittedAtMs:-1},
   {...warning,params:{...warning.params,summary:42}},
   {...warning,params:{...warning.params,details:'界'.repeat(1366)}},
   {...warning,params:{...warning.params,turnId:'unexpected'}},
   {...warning,method:'turn/started'},
   {...warning,method:'unknown/notification'},
 ]) {
   await replaceWarning(invalid);
   await assert.rejects(captureWorkBilling(f.config,directory,()=>{}),/project_work_billing_metadata_invalid/);
 }
 await replaceWarning({...warning,params:{...warning.params,summary:'Altered warning text'}});
 assert.throws(()=>assertWorkCurrent(ref),/project_work_current_check_changed/);
 await writeFile(ref.path,'{}');assert.throws(()=>assertWorkCurrent(ref),/changed/);
});
test('current billing follows the selected Codex executable and binds the original metadata to it',async t=>{
 const f=await repairFixture(t),selected=join(f.root,'selected-codex.mjs'),directory=join(f.root,'selected-billing');
 await cp(f.config.codexExecutable,selected);
 const choice:AIRuntimeChoice={tool:'codex',executable:selected,model:'fixture',effort:null,resolvedModel:'fixture',
   role:'implementer',project:{account:1,repository:2,nodeId:'REPO2'},settingsRevision:1,catalogObservedAt:new Date().toISOString()};
 const observed=await captureWorkBilling(f.config,directory,()=>{},choice);
 assert.equal(observed.identity.path,selected);
 assert.equal(JSON.parse(await readFile(join(directory,'launch.json'),'utf8')).command,selected);
 assert.equal((await captureWorkBilling(f.config,directory,()=>{},choice)).observedAt,observed.observedAt);
 await assert.rejects(captureWorkBilling(f.config,directory,()=>{},{...choice,executable:f.config.codexExecutable}),/project_work_billing_metadata_invalid/);
 const binding={metadataDirectory:directory,implementationAI:{roles:{implementer:choice}}};
 const ref=await sealWorkCurrent(join(f.root,'selected-current.json'),binding,observed.observedAt,86400000,[directory]);
 assert.equal(assertWorkCurrent(ref,binding,true).observedAt,observed.observedAt);
 const mismatched={...binding,implementationAI:{roles:{implementer:{...choice,executable:f.config.codexExecutable}}}};
 await assert.rejects(sealWorkCurrent(join(f.root,'wrong-current.json'),mismatched,observed.observedAt,86400000,[directory]),/project_work_billing_metadata_invalid/);
 assert.equal((await readFile(f.trace,'utf8')).includes('model-input'),false);
});
test('an explicitly selected Codex API account keeps its observed endpoint through native implementation',async t=>{
 const native=await repairFixture(t),project=await repository(t),executable=native.config.codexExecutable;
 const oldHome=process.env.CODEX_HOME;
 process.env.CODEX_HOME=native.root;
 t.after(()=>{if(oldHome===undefined)delete process.env.CODEX_HOME;else process.env.CODEX_HOME=oldHome;});
 await writeFile(join(native.root,'auth.json'),'synthetic account');
 const endpoint=join(native.root,'endpoint'),originalEndpoint='https://api.example.test/v1';
 await writeFile(endpoint,originalEndpoint);
 const source=await readFile(executable,'utf8');
 const configured="model_provider:'openai'";
 assert.ok(source.includes(configured)&&source.includes("account:{type:'chatgpt'}"));
 await writeFile(executable,source.replace("account:{type:'chatgpt'}","account:{type:'apiKey'}")
   .replace(configured,configured+',openai_base_url:fs.readFileSync('+JSON.stringify(endpoint)+',"utf8")')
   .replace("if(mode==='host-unavailable'&&turn===1)",
     "if(context.taskAndEvidence?.fixtureNativeAPI){finish({candidateH:context.taskAndEvidence.H,decision:'no_change',report:'Fixture original answer'});return;}if(mode==='host-unavailable'&&turn===1)"));
 const choice:AIRuntimeChoice={tool:'codex',executable,model:'fixture-astra',effort:'max',resolvedModel:null,
   role:'implementer',project:{account:1,repository:2,nodeId:'REPO2'},settingsRevision:1,catalogObservedAt:new Date().toISOString()};
 const directory=join(native.root,'selected-api'),observed=await captureWorkBilling(native.config,directory,()=>{},choice);
 assert.equal(observed.accountRoute,'existing_account');
 const binding={metadataDirectory:directory,implementationAI:{roles:{implementer:choice}}};
 const ref=await sealWorkCurrent(join(native.root,'api-current.json'),binding,observed.observedAt,86400000,[directory]);
 const checked=assertWorkCurrent(ref,binding);
 assert.match(checked.codexApiAccount.accountSha256,/^[0-9a-f]{64}$/);
 assert.deepEqual(checked.codexApiAccount,{accountSha256:checked.codexApiAccount.accountSha256,provider:'openai',serviceOrigin:'https://api.example.test',endpointSha256:hash(originalEndpoint)});
 const metadata=(await readFile(join(directory,'stdin.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line));
 assert.deepEqual(metadata.map(frame=>frame.method),['initialize','initialized','account/read','config/read']);
 const candidate={kind:'local-git' as const,repository:'local/project-repair',pr:null,H:project.H,B:project.H,target:'main'};
 const config={executable,operation:join(native.root,'operation'),candidate,role:'implementer' as const,system:'Inspect the exact fixture.',
   inputManifestSha256:'b'.repeat(64),scopeSource:'Fixture native API account evidence',arrangementSource:'Fixture project work',
   disabledMcpServers:[],allowedInstructionSources:[],timeoutMs:3000,executionKind:'fixture' as const,
   nativeProject:{workspace:project.source,apiAccount:checked.codexApiAccount},beforeTurn:async()=>{},
   dispatchGate:<T>(effect:()=>T)=>effect()};
 await writeFile(endpoint,'https://different.example.test/v1');
 await assert.rejects(BoundedCodexSession.start({...config,directory:join(native.root,'changed-route')}),/project_work_billing_route_unverified/);
 assert.equal((await readFile(native.trace,'utf8')).includes('model-input'),false);
 await writeFile(endpoint,originalEndpoint);
 const captured=join(native.root,'exact-route'),session=await BoundedCodexSession.start({...config,directory:captured});
 try{assert.equal((await session.turn(canonical({fixtureNativeAPI:true,H:project.H}),candidate,implementationOutputSchema(project.H))).decision,'no_change');}
 finally{await session.close();}
 const effective=JSON.parse(await readFile(join(captured,'native-project.json'),'utf8'));
 assert.equal(effective.billingRoute,'native_api_account');
 assert.deepEqual(effective.apiAccount,checked.codexApiAccount);
 await writeFile(join(native.root,'auth.json'),'different synthetic account');
 assert.throws(()=>assertWorkCurrent(ref,binding),/billing_route_changed/);
 assert.deepEqual(assertWorkCurrent(ref,binding,true).codexApiAccount,checked.codexApiAccount);
 assert.ok(!(await readFile(join(directory,'api-account.json'),'utf8')).includes('synthetic account'));
 assert.equal((await readFile(native.trace,'utf8')).split('\n').filter(line=>line.includes('model-input')).length,1);
});
test('API class and endpoint without an identifiable credential cannot authorize a new implementation',async t=>{
 const f=await repairFixture(t),source=await readFile(f.config.codexExecutable,'utf8');
 await writeFile(f.config.codexExecutable,source.replace("account:{type:'chatgpt'}","account:{type:'apiKey'}"));
 const env=['OPENAI_API_KEY','CODEX_API_KEY','CODEX_HOME'];
 for(const name of env){
   const old=process.env[name];delete process.env[name];
   t.after(()=>{if(old===undefined)delete process.env[name];else process.env[name]=old;});
 }
 process.env.CODEX_HOME=f.root;
 await assert.rejects(captureWorkBilling(f.config,join(f.root,'unknown-api'),()=>{}),/billing_route_unverified/);
 assert.equal((await readFile(f.trace,'utf8')).includes('model-input'),false);
});
for(const fault of ['account','usage','configuration'])test('current metadata refuses unavailable '+fault+' without a thread or model input',async t=>{
 const f=await repairFixture(t),original=await readFile(f.config.codexExecutable,'utf8'),bad=fault==='account'?original.replace("account:{type:'chatgpt'}","account:null"):fault==='usage'?original.replace('ordinaryUsageAllowed:true','ordinaryUsageAllowed:false'):original.replace("model_provider:'openai'","model_provider:'other'");assert.notEqual(bad,original);await writeFile(f.config.codexExecutable,bad);
 await assert.rejects(captureWorkBilling(f.config,join(f.root,'bad-metadata'),()=>{}),
  fault==='configuration'?/project_work_billing_route_unverified/:/ordinary_usage_unavailable/);
 assert.equal((await readFile(f.trace,'utf8')).includes('model-input'),false);
});
test('API confirmation binds the selected credential even when both keys are present',async t=>{
  const {codexApiAccount,codexAccountGeneration}=await import('../../src/live-codex.js');
  for(const key of ['OPENAI_API_KEY','CODEX_API_KEY']){
    const old=process.env[key];process.env[key]='fixture-'+key;
    t.after(()=>{if(old===undefined)delete process.env[key];else process.env[key]=old;});
  }
  const account=(env_key:string)=>codexApiAccount({account:{type:'apiKey'}},
    {model_provider:'fixture',model_providers:{fixture:{env_key,base_url:'https://example.test/v1'}}},codexAccountGeneration())!;
  const first=account('OPENAI_API_KEY'),second=account('CODEX_API_KEY');
  assert.notEqual(first.accountSha256,second.accountSha256);
  process.env.CODEX_API_KEY='rotated';
  assert.deepEqual(first,account('OPENAI_API_KEY'));
  assert.notEqual(second.accountSha256,account('CODEX_API_KEY').accountSha256);
  delete process.env.CODEX_API_KEY;
  assert.throws(()=>account('CODEX_API_KEY'),/billing_route_unverified/);
});

test('API fee reuse follows the selected key when both keys and the service stay present',async t=>{
 const {codexAccountGeneration,codexApiAccount,recordedCodexApiAccount}=await import('../../src/live-codex.js');
 const f=await repository(t),root=join(f.root,'billing');
 for(const name of ['CODEX_HOME','OPENAI_API_KEY','CODEX_API_KEY','OPENAI_BASE_URL']){
   const old=process.env[name];delete process.env[name];
   t.after(()=>{if(old===undefined)delete process.env[name];else process.env[name]=old;});
 }
 process.env.CODEX_HOME=f.root;
 process.env.OPENAI_API_KEY='synthetic-first';
 process.env.CODEX_API_KEY='synthetic-second';
 const account={account:{type:'apiKey'}},generation=codexAccountGeneration()!;
 const config=(env_key:string|null)=>({model_provider:'fixture',model_providers:{fixture:{
   base_url:'https://api.example.test/v1',env_key,requires_openai_auth:true}}});
 const select=(key:string|null)=>codexApiAccount(account,config(key),generation)!;
 const a=select('OPENAI_API_KEY'),b=select('CODEX_API_KEY'),automatic=select(null);
 assert.equal(a.endpointSha256,b.endpointSha256);
 assert.equal(new Set([a,b,automatic].map(x=>x.accountSha256)).size,3);
 assert.ok(!canonical([a,b]).includes('synthetic-'));
 const previous={...a,accountSha256:generation};
 assert.deepEqual(recordedCodexApiAccount(account,config('OPENAI_API_KEY'),previous),previous);
 const expiresAt=new Date(Date.now()+3600000).toISOString();
 const authorization={work:randomUUID(),version:1,issue:1,expiresAt};
 let store=await ProjectWorkStore.open(root);
 store.reserveDevelopment(scope,authorization);
 const grant=store.confirmDevelopment(scope,authorization,{adoption:hash('adopt'),delegation:hash('delegate')});
 const preview=(value:typeof a)=>store.apiFeePreview(scope,grant,value,expiresAt);
 store.authorizeApi(scope,grant,preview(a),hash('initial'),true);store.close();
 store=await ProjectWorkStore.open(root);t.after(()=>store.close());
 assert.ok(!preview(select('OPENAI_API_KEY')).needsConfirmation);
 for(const value of [b,automatic]){
   assert.equal(preview(value).needsConfirmation,true);
   assert.throws(()=>store.authorizeApi(scope,grant,preview(value),hash('later'),false),/api_confirmation_required/);
 }
 store.authorizeApi(scope,grant,preview(b),hash('new-confirmation'),true);
 assert.ok(!preview(b).needsConfirmation);assert.ok(preview(a).needsConfirmation);
 delete process.env.CODEX_API_KEY;
 assert.throws(()=>codexApiAccount(account,config('CODEX_API_KEY'),codexAccountGeneration()),/billing_route_unverified/);
});
test('API fees follow the exact project grant, account and full endpoint across reopening',async t=>{
  const f=await repository(t),root=join(f.root,'project'),expiresAt=new Date(Date.now()+86400000).toISOString();
  let store=await ProjectWorkStore.open(root);t.after(()=>store.close());
  const authorization={work:randomUUID(),version:1,issue:1,expiresAt};
  const account={provider:'openai',serviceOrigin:'https://api.example.test',accountSha256:hash('A'),endpointSha256:hash('/v1')};
  const preview=store.apiFeePreview(scope,null,account,expiresAt);
  assert.equal(preview.needsConfirmation,true);
  store.reserveDevelopment(scope,authorization);
  const grant=store.confirmDevelopment(scope,authorization,{adoption:hash('adopt'),delegation:hash('delegate')});
  assert.throws(()=>store.authorizeApi(scope,grant,preview,hash('work1'),false),/api_confirmation_required/);
  const approval=store.authorizeApi(scope,grant,preview,hash('work1'),true);
  store.close();store=await ProjectWorkStore.open(root);
  const same=store.apiFeePreview(scope,grant,account,expiresAt);
  assert.equal(same.needsConfirmation,false);
  assert.deepEqual(store.authorizeApi(scope,grant,same,hash('work2'),false),approval);
  assert.deepEqual(store.development(scope),grant);
  const other={...scope,repository:{...scope.repository,id:3}};
  assert.equal(store.apiFeePreview(other,grant,account,expiresAt).needsConfirmation,true);
  assert.equal(store.apiFeePreview(scope,{...grant,approval:{...grant.approval,delegation:hash('renew')}},account,expiresAt).needsConfirmation,true);
  const changed=store.apiFeePreview(scope,grant,{...account,accountSha256:hash('B')},expiresAt);
  const endpoint=store.apiFeePreview(scope,grant,{...account,endpointSha256:hash('/v2')},expiresAt);
  assert.ok(changed.needsConfirmation&&endpoint.needsConfirmation);
  assert.throws(()=>store.authorizeApi(scope,grant,changed,hash('work3'),false),/api_confirmation_required/);
  store.authorizeApi(scope,grant,changed,hash('work3'),true);
  assert.throws(()=>store.authorizeApi(scope,grant,endpoint,hash('work4'),true),/api_confirmation_changed/);
  assert.throws(()=>store.authorizeApi(scope,grant,same,hash('work2'),false),/api_confirmation_changed/);
  assert.equal(store.apiFeePreview(scope,grant,account,expiresAt).needsConfirmation,true);
});
test('a fee-only Owner window cannot be used as an ordinary approval or replayed after declining',async()=>{
  const opened:string[]=[],owner=new ProjectWorkOwner(()=> '127.0.0.1:1',async url=>{opened.push(url);});
  const apiFee={previous:0,developmentSha256:hash('scope'),needsConfirmation:true,expiresAt:new Date().toISOString(),
    account:{provider:'openai',serviceOrigin:'https://api.example.test',accountSha256:hash('A'),endpointSha256:hash('/v1')}};
  const payload={version:2,proposalSha256:hash('proposal'),apiFee};
  const request=async()=>{await owner.request(scope,'work',payload,{apiFee});return opened.at(-1)!.split('#')[1]!;};
  let starts=0;
  const perform=async(_scope:ProjectChatScope,_id:string,p:any)=>{assert.equal(p.apiConfirmed,true);starts++;};
  const declined=await request();
  await assert.rejects(owner.approve(declined,perform),/api_confirmation_required/);
  owner.decline(declined);
  await assert.rejects(owner.approve(declined,perform,true),/confirmation_declined/);
  assert.equal(starts,0);
  const token=await request();
  await owner.approve(token,perform,true);
  assert.equal((await owner.approve(token,perform,true)).duplicate,true);
  assert.equal(starts,1);
});
test('read-only requests never receive Owner secrets; exact local confirmation is single use and declined/expired windows cannot act',async()=>{
  const opened:string[]=[],owner=new ProjectWorkOwner(()=> '127.0.0.1:1',async url=>{opened.push(url);}),payload={version:1,proposalSha256:'a'.repeat(64)};
  const response=await owner.request(scope,'work',payload,{goal:'exact'}),token=opened[0]!.split('#')[1]!;
  assert.ok(!JSON.stringify(response).includes(token));assert.equal(owner.view(token).used,false);await owner.request(scope,'work',payload,{goal:'exact'});assert.equal(opened[1],opened[0]);
  let calls=0;const perform=async(s:ProjectChatScope,id:string,p:typeof payload)=>{calls++;assert.deepEqual(s,scope);assert.equal(id,'work');assert.deepEqual(p,payload);};
  const [first,repeated]=await Promise.all([owner.approve(token,perform),owner.approve(token,perform)]);
  assert.equal(first.accepted,true);
  assert.deepEqual(repeated,{accepted:false,state:'processing',duplicate:true});
  assert.equal(calls,1);assert.equal(owner.decline(token).declined,false);
  await owner.request(scope,'other',payload,{});const other=opened.at(-1)!.split('#')[1]!;owner.decline(other);await assert.rejects(owner.approve(other,perform),/declined/);assert.equal(calls,1);
  owner.close();assert.throws(()=>owner.view(token),/expired/);await assert.rejects(owner.approve(other,perform),/expired/);
});
async function repository(t:any){const root=await mkdtemp(join(tmpdir(),'tongxu-first-use-'));t.after(()=>rm(root,{recursive:true,force:true}));const source=join(root,'source');await mkdir(source);await git(source,['init','--initial-branch=main']);await writeFile(join(source,'code.mjs'),'export const value=1;\n');await writeFile(join(source,'unrelated-large.txt'),'x'.repeat(300000));await writeFile(join(source,'unrelated.bin'),Buffer.from([0,255,254]));await git(source,['add','.']);await git(source,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','source']);await git(source,['remote','add','origin','https://github.com/fixture/project.git']);return {root,source,H:await git(source,['rev-parse','HEAD'])};}
test('work settings and original draft survive cold reopen with exact project and request identity',async t=>{
  const f=await repository(t),path=join(f.root,'settings');let store=await ProjectWorkStore.open(path);const id=randomUUID(),conversationId=randomUUID(),at=new Date().toISOString();
  store.setSettings(scope,{repositoryPath:f.source});const draft={id,conversationId,issue:{number:1,title:'actual issue',body:'body',url:'https://github.com/fixture/project/issues/1',bodySha256:hash('body')},goal:'keep this exact request',createdAt:at,updatedAt:at,revision:0,version:0,requestId:randomUUID(),stage:'needs_input',problem:'project_work_repository_location_required',events:[]};
  store.create(scope,draft);assert.deepEqual(store.create(scope,draft),draft);store.close();store=await ProjectWorkStore.open(path);
  assert.deepEqual(store.get(scope,id),draft);assert.equal(store.settings(scope)?.repositoryPath,f.source);
  const other={...scope,repository:{...scope.repository,id:3}};assert.throws(()=>store.get(other,id),/outside_project/);assert.throws(()=>store.create(scope,{...draft,issue:{...draft.issue,number:2}}),/id_is_fixed/);
  const saved=store.save(scope,{...draft,problem:null},0);assert.equal(saved.revision,1);assert.throws(()=>store.save(scope,draft,0),/revision_changed/);store.close();
});
function openingDraft(stage='draft'):ProjectWorkDraft{
  const at=new Date().toISOString();return {id:randomUUID(),conversationId:randomUUID(),issue:{number:201,title:'Synthetic saved work',body:'fixed public fixture',url:'https://github.com/fixture/project/issues/201',bodySha256:hash('fixed public fixture')},goal:'preserve the saved goal',createdAt:at,updatedAt:at,revision:0,version:stage==='draft'?0:1,requestId:randomUUID(),stage,problem:null,events:[]};
}
const openingRequest=(d:ProjectWorkDraft)=>({requestId:randomUUID(),conversationId:d.conversationId,issueNumber:d.issue.number,goal:d.goal,newWork:false});
async function openingFixture(t:any,readIssue?:(_scope:ProjectChatScope,n:number)=>Promise<unknown>){
  const root=await mkdtemp(join(tmpdir(),'tongxu-work-opening-'));t.after(()=>rm(root,{recursive:true,force:true}));const store=await ProjectWorkStore.open(root);let open=true;
  const close=()=>{if(open){open=false;store.close();}};t.after(close);let issueReads=0;
  const work=Object.assign(Object.create(ProjectWork.prototype),{store,active:new Map(),accepting:true,config:{root},verify:async()=>{},readIssue:async(s:ProjectChatScope,n:number)=>{issueReads++;return readIssue?readIssue(s,n):{...openingDraft().issue,number:n};},controls:async()=>assert.fail('opening a saved work must not enter the implementation consumer')});
  return {root,store,work,close,issueReads:()=>issueReads};
}
test('legacy formal recovery distinguishes original direct delivery from missing combination or foreign work',async t=>{
  const f=await openingFixture(t),draft=openingDraft('delivered'),H='a'.repeat(40),B='b'.repeat(40),source='original-work';
  const target={source,requestId:draft.requestId,task:randomUUID(),operation:randomUUID()};
  const work={id:draft.id,account:scope.account.id,repository:scope.repository.id,nodeId:scope.repository.nodeId,target};
  f.store.create(scope,{...draft,source,preparation:{directory:f.root,repositoryPath:f.root,H:B,inputSha256:hash('preparation')},
    delivery:{H,previous:null,branch:'fixture-work',workspace:f.root,status:'received',problem:null}});
  f.work.controls=async()=>({matchesOriginalTarget:async (original:typeof target)=>canonical(original)===canonical(target)});
  f.work.implementationState=async()=>({requests:[{id:draft.requestId,status:'completed',H1:H}],
    reports:[{id:draft.requestId,H1:H,tests:{passed:true}}]});
  const candidate={repository:scope.repository.fullName,H,B,target:'explicit-release',pr:7,requirementsSha256:hash('scope and issue')};
  assert.equal(await f.work.recoverFormalCombination(scope,work,candidate,draft.issue),null);
  await assert.rejects(f.work.recoverFormalCombination(scope,work,{...candidate,H:'c'.repeat(40)},draft.issue),/formal_original_project_work_changed/);
  await assert.rejects(f.work.recoverFormalCombination(scope,{...work,nodeId:'other'},candidate,draft.issue),/formal_original_project_work_changed/);
  await assert.rejects(f.work.recoverFormalCombination(scope,{...work,target:{...target,operation:randomUUID()}},candidate,draft.issue),/formal_original_project_work_changed/);
  await assert.rejects(f.work.recoverFormalCombination(scope,work,candidate,{...draft.issue,body:'new body'}),/formal_original_project_work_changed/);
  assert.equal(f.issueReads(),0);
});

for(const timing of ['source read','admission'])test('combination refuses a default branch rename at '+timing+' with the same base',async t=>{
  const f=await openingFixture(t),H='a'.repeat(40),B='b'.repeat(40),H0='c'.repeat(40),draft=openingDraft('delivered');
  const selection={...scope,repository:{...scope.repository,defaultBranch:'main',defaultHead:B}};
  f.store.create(selection,{...draft,projectDevelopment:true,source:'fixture',catalog:{path:'fixture',sha256:hash('fixture')},
    preparation:{directory:f.root,repositoryPath:f.root,H:H0,inputSha256:hash('preparation')},
    delivery:{H,previous:null,branch:'fixture-result',workspace:f.root,status:'received',problem:null}});
  let observed='main',renameDuringRead=false,starts=0;
  f.work.readIssue=async()=>{
    if(renameDuringRead){await Promise.resolve();observed='release';}
    return {...draft.issue,defaultBranch:observed,defaultHead:B};
  };
  f.work.assertIntegrationTarget=(_scope:ProjectChatScope,frozen:{target:string;B:string})=>{
    if(frozen.target!==observed||frozen.B!==B)throw new Error('project_work_integration_preview_changed');
  };
  f.work.implementationState=async()=>({requests:[{id:draft.requestId,status:'completed',H1:H}],
    reports:[{id:draft.requestId,H1:H,tests:{passed:true}}]});
  f.work.controls=async()=>({testIntegration:async(_source:string,_request:string,_input:unknown,check:()=>Promise<void>,admit:()=>void)=>{
    renameDuringRead=timing==='source read';
    await check();
    if(timing==='admission')observed='release';
    admit();starts++;
  }});
  await assert.rejects(f.work.integrationPreview(selection,draft.id,{H,B,target:'main'},true),/project_work_integration_preview_changed/);
  assert.equal(observed,'release');
  assert.equal(starts,0);
});
test('an unfinished old-target explanation stays pending for its own target and permits the new target to reach validation',async t=>{
  const f=await openingFixture(t),draft=openingDraft('delivered'),H='a'.repeat(40),B='b'.repeat(40),H0='c'.repeat(40),workHead='d'.repeat(40);
  const selection={...scope,repository:{...scope.repository,defaultBranch:'release',defaultHead:B}};
  f.store.create(selection,{...draft,preparation:{directory:f.root,repositoryPath:f.root,H:H0,inputSha256:hash('preparation')},
    delivery:{H:workHead,previous:null,branch:'fixture-result',workspace:f.root,status:'received',problem:null}});
  const directory=f.work.explanationDirectory(draft,H,null);
  await mkdir(directory,{recursive:true,mode:0o700});
  const path=join(directory,'request.json'),prompt=(await readCodingWorkflowSource()).prompt('delivery_explanation');
  const material={work:draft.id,issue:draft.issue,candidate:{kind:'local-git',repository:'local/project-repair',pr:null,H,B,target:'main'},
    goal:draft.goal,workflowRevision:prompt.revision,technicalEvidence:{}};
  const bytes=canonical({material,prompt,boundOutput:true});await writeFile(path,bytes);
  const pending={state:'pending_or_unknown',H};
  assert.deepEqual(await readProjectExplanation(directory,draft.id,H,{issue:draft.issue,B,target:'main'}),pending);
  f.work.explanations=new Map();let validations=0;
  f.work.implementationState=async()=>{validations++;throw new Error('fixture_reached_current_validation');};
  const integration=f.work.integrationInput(selection,f.store.get(selection,draft.id));
  assert.equal(await f.work.readExplanation(draft,H,integration),null);
  assert.equal(validations,0);
  await assert.rejects(f.work.explain(selection,draft.id,{H,B,target:'release'}),/fixture_reached_current_validation/);
  assert.equal(validations,1);
  assert.equal((await readFile(path)).toString(),bytes);
  for(const change of [
    {candidate:{...material.candidate,target:null}},
    {candidate:{...material.candidate,repository:'local/other-work'}},
    {issue:{...material.issue,url:'https://github.com/fixture/another-project/issues/'+material.issue.number}},
    {issue:{...material.issue,body:'a different issue body'}},
  ]){
    await writeFile(path,canonical({material:{...material,...change},prompt,boundOutput:true}));
    assert.deepEqual(await f.work.readExplanation(draft,H,integration),pending);
    await assert.rejects(f.work.explain(selection,draft.id,{H,B,target:'release'}),/fixture_reached_current_validation/);
  }
  assert.equal(validations,5);
});

test('ordinary explanations follow the latest tested clarification on the same commit',async t=>{
  const f=await openingFixture(t),native=await repairFixture(t),draft=openingDraft('delivered');
  const H='a'.repeat(40),H0='b'.repeat(40),candidate={kind:'local-git',repository:'local/project-repair',pr:null,H,B:H0,target:'project-base'};
  f.store.create(scope,{...draft,delivery:{H,previous:null,branch:'fixture-result',workspace:f.root,status:'received',problem:null}});
  const executable=native.config.codexExecutable,source=await readFile(executable,'utf8'),marker="if(mode==='host-unavailable'&&turn===1)";
  const inputs=async()=> (await readFile(native.trace,'utf8')).trim().split('\n').filter(line=>line&&JSON.parse(line).kind==='model-input');
  assert.ok(source.includes(marker));
  const interrupted=native.trace+'.interrupt-explanation';
  await writeFile(executable,source.replace(marker,"if(context.technicalEvidence){if(fs.existsSync("+JSON.stringify(interrupted)+"))process.exit(47);finish({candidateH:context.candidate.H,report:'Captured clarification explanation'});return;}"+marker));
  const workflow={revision:(await readCodingWorkflowSource()).identity.revision};
  const producer={id:draft.requestId,requestId:draft.requestId,status:'completed',candidate,H0,H1:H,diff:'Retained code change',tests:{passed:true}};
  let reports:Record<string,any>[]=[producer];
  Object.assign(f.work,{explanations:new Map(),executor:async()=>native.config,
    implementationState:async()=>({reports,requests:reports.map(({id,status,H1})=>({id,status,H1,workflow,phase:'returned'}))})});
  t.after(async()=>{await Promise.allSettled([...f.work.explanations.values()].map((j:any)=>j.promise));});
  const old=f.work.explanationDirectory(draft,H,null);
  await mkdir(old,{recursive:true,mode:0o700});
  const oldPath=join(old,'request.json'),legacy=canonical({material:{work:draft.id,candidate,technicalEvidence:{tested:null}},prompt:{use:'delivery_explanation'}});
  await writeFile(oldPath,legacy);
  for(const index of [1,2,3]){
    const id='supplement-'+randomUUID(),planSha256=hash('plan-'+index);
    const tests={passed:true,executionHealthy:true,testPlanSha256:planSha256,tools:[
      {id:'work-acceptance',exitCode:0,status:'completed',stdout:'private test output'},
      ...Array.from({length:index},(_,i)=>({id:'clarification-'+(i+1),exitCode:0,status:'completed'}))
    ]};
    const testCandidateBinding={candidate:{...candidate,B:H},testPlanSha256:planSha256};
    reports=[...reports,{id,requestId:id,status:'no_change',H0:H,H1:null,coveringCandidate:H,tests,testCandidateBinding,report:{decision:'no_change'}}];
    const path=f.work.explanationDirectory(draft,H,null,id);
    const drain=()=>Promise.all([...f.work.explanations.values()].map((j:any)=>j.promise));
    if(index===1){
      const hidden=executable+'.unavailable';await rename(executable,hidden);
      try{
        assert.equal((await f.work.explain(scope,draft.id,{H})).state,'registered');await drain();
      }finally{await rename(hidden,executable);}
      const request=await readFile(join(path,'request.json')),failurePath=join(path,'failed-before-native.json');
      const failure=await readFile(failurePath);
      assert.equal(await exists(join(path,'native')),false);
      assert.equal((await inputs()).length,0);
      const read=()=>f.work.readExplanation(draft,H,null,id);
      assert.equal((await read()).state,'ready_to_retry');
      // Even with the executable restored, no receipt means the outcome is unknown.
      await rm(failurePath);
      assert.equal((await f.work.explain(scope,draft.id,{H})).state,'pending_or_unknown');
      assert.equal(await exists(join(path,'retry-2')),false);
      await writeFile(failurePath,failure,{mode:0o600});
      const both=await Promise.all([f.work.explain(scope,draft.id,{H}),f.work.explain(scope,draft.id,{H})]);
      assert.deepEqual(both.map(value=>value.state).sort(),['registered','running']);
      await drain();
      assert.deepEqual(await readFile(join(path,'request.json')),request);
      assert.deepEqual(await readFile(failurePath),failure);
      assert.equal(await exists(join(path,'retry-2','native','completed.json')),true);
      assert.equal(await exists(join(path,'retry-3')),false);
      assert.equal((await inputs()).length,1);
      assert.deepEqual((await read()).preLaunchFailures,[JSON.parse(failure.toString()).reason]);
    }else if(index===3){
      await writeFile(interrupted,'The fixture exits after receiving its original input.');
      try{assert.equal((await f.work.explain(scope,draft.id,{H})).state,'registered');await drain();}
      finally{await rm(interrupted);}
      assert.equal((await inputs()).length,3);
      assert.equal(await exists(join(path,'native-launch-intent.json')),true);
      assert.equal(await exists(join(path,'failed-before-native.json')),false);
      assert.equal((await f.work.explain(scope,draft.id,{H})).state,'pending_or_unknown');
      assert.equal((await inputs()).length,3);
      assert.equal(await exists(join(path,'retry-2')),false);
      continue;
    }else{
      const nativeDirectory=join(path,'native');
      const request=LiveProcess.prototype.request;
      let refusals=0;
      const refused=t.mock.method(LiveProcess.prototype,'request',function(this:LiveProcess,method:Parameters<LiveProcess['request']>[0],...args:any[]){
        if(this.directory===nativeDirectory&&method==='account/rateLimits/read'){
          refusals++;
          return Promise.reject(new Error('fixture_temporary_limits_unavailable'));
        }
        return Reflect.apply(request,this,[method,...args]);
      });
      try{assert.equal((await f.work.explain(scope,draft.id,{H})).state,'registered');await drain();}
      finally{refused.mock.restore();}
      assert.equal(refusals,1);
      const wire=await readFile(join(nativeDirectory,'stdin.ndjson'),'utf8');
      assert.match(wire,/"method":"initialize"/);
      assert.doesNotMatch(wire,/"method":"turn\/start"/);
      assert.equal((await inputs()).length,1);
      const read=()=>readProjectExplanation(path,draft.id,H,undefined,false,id);
      const retry=await read();
      assert.equal(retry?.state,'ready_to_retry');
      assert.equal(retry.reason,'fixture_temporary_limits_unavailable');
      const error=join(path,'native-start-error.json');
      await rename(error,error+'.fixture');
      try{
        const historical=await read();
        assert.equal(historical?.state,'ready_to_retry');
        assert.equal(historical.reason,'native_input_not_started');
      }finally{await rename(error+'.fixture',error);}
      const exit=join(nativeDirectory,'exit.json');
      await rename(exit,exit+'.fixture');
      try{
        assert.equal((await f.work.explain(scope,draft.id,{H})).state,'pending_or_unknown');
        assert.equal(await exists(join(path,'retry-2')),false);
      }finally{await rename(exit+'.fixture',exit);}
      const intent=join(nativeDirectory,'turn-1-intent.json');
      await writeFile(intent,'{}');
      try{assert.equal((await read())?.state,'pending_or_unknown');}
      finally{await rm(intent);}
      const both=await Promise.all([f.work.explain(scope,draft.id,{H}),f.work.explain(scope,draft.id,{H})]);
      assert.deepEqual(both.map(value=>value.state).sort(),['registered','running']);
      await drain();
      assert.equal((await inputs()).length,2);
      assert.equal(await exists(join(path,'retry-2','native','completed.json')),true);
      assert.equal(await exists(join(path,'retry-3')),false);
      assert.equal(await readFile(join(nativeDirectory,'stdin.ndjson'),'utf8'),wire);
      const finished=await read();
      assert.equal(finished?.state,'returned');
      assert.deepEqual(finished.unsentNativeFailures,['fixture_temporary_limits_unavailable']);
    }
    const evidence=JSON.parse(await readFile(join(path,'request.json'),'utf8')).material.technicalEvidence;
    assert.equal(evidence.validationRequest,id);
    assert.equal(evidence.H1,null);
    assert.equal(evidence.coveringCandidate,H);
    assert.equal(evidence.tested.testPlanSha256,planSha256);
    assert.deepEqual(evidence.tested.tools.map((tool:any)=>[tool.id,tool.successfulExit]),tests.tools.map(tool=>[tool.id,true]));
    assert.equal(JSON.stringify(evidence).includes('private test output'),false);
    assert.deepEqual(evidence.codeChange,{H0,H1:H,requestId:producer.id});
    assert.equal(evidence.diff,producer.diff);
    const saved=await f.work.readExplanation(draft,H,null,id);
    assert.equal(saved?.state,'returned');
    assert.deepEqual(await f.work.explain(scope,draft.id,{H}),saved);
    assert.equal((await readProjectExplanation(path,draft.id,H,undefined,false,'a different request'))?.state,'pending_or_unknown');
  }
  assert.equal(await readFile(oldPath,'utf8'),legacy);
});

for(const projectCheckout of [false,true])test('an ended native explanation with exactly one unanswered last metadata request can continue'+
  (projectCheckout?' in the assigned checkout':''),async t=>{
  const f=await openingFixture(t),native=await repairFixture(t);
  const project=projectCheckout?await repository(t):null;
  const config=project?{...native.config,executionKind:'native_capture' as const}:native.config;
  if(project){
    const initialize=BoundedCodexSession.start;
    t.mock.method(BoundedCodexSession,'start',(options:Parameters<typeof initialize>[0])=>{
      assert.ok(options.nativeProject?.deliveryExplanation);
      return initialize({...options,executionKind:'fixture'});
    });
  }
  const binary=config.codexExecutable,missing=native.trace+'.metadata-to-omit';
  const original=await readFile(binary,'utf8'),usage="if(m.method==='account/rateLimits/read')";
  assert.ok(original.includes(usage));
  await writeFile(binary,original.replace(usage,`if(m.method==='account/rateLimits/read'){
    globalThis.usageCount=(globalThis.usageCount??0)+1;
    if(fs.existsSync(${JSON.stringify(missing)})&&Number(fs.readFileSync(${JSON.stringify(missing)},'utf8'))===globalThis.usageCount)return;
  }`+usage).replace("if(mode==='host-unavailable'&&turn===1)","const explanation=context.taskAndEvidence??context;if(explanation.technicalEvidence){finish({candidateH:explanation.candidate.H,report:'Reopened exact original explanation'});return;}if(mode==='host-unavailable'&&turn===1)"));
  const request=LiveProcess.prototype.request;
  t.mock.method(LiveProcess.prototype,'request',function(this:LiveProcess,method:string,params:unknown,ms?:number,before?:Parameters<LiveProcess['request']>[3],gate?:Parameters<LiveProcess['request']>[4]){
    const timeout=method==='account/rateLimits/read'&&this.directory.startsWith(f.root+'/')?120:ms;
    return request.call(this,method,params,timeout,before,gate);
  });
  const workflow={revision:(await readCodingWorkflowSource()).identity.revision};
  const draft={...openingDraft('delivered'),version:1},H=project?.H??'e'.repeat(40),B=project?.H??'b'.repeat(40);
  let work=draft;
  Object.assign(f.work,{explanations:new Map(),executor:async()=>config,implementationState:async()=>{
    const candidate={kind:'local-git',repository:'local/project-repair',pr:null,H,B,target:'project-base'};
    const report={id:work.requestId,requestId:work.requestId,status:'completed',candidate,H0:B,H1:H,diff:'Fixed test diff',tests:{passed:true}};
    return {reports:[report],requests:[{id:report.id,status:report.status,H1:H,workflow,phase:'returned'}]};
  }});
  const drain=()=>Promise.all([...f.work.explanations.values()].map((j:any)=>j.promise));
  t.after(drain);
  let starts=0;
  const count=async()=>(await readFile(native.trace,'utf8')).split('\n').filter(line=>line&&JSON.parse(line).kind==='model-input').length;
  for(const position of [1,2]){
    work={...draft,id:randomUUID(),requestId:randomUUID()};
    f.store.create(scope,{...work,delivery:{H,previous:null,branch:'fixture-result',workspace:project?.source??f.root,status:'received',problem:null}});
    const path=f.work.explanationDirectory(work,H,null),capture=join(path,'native');
    await mkdir(join(path,'..'),{recursive:true,mode:0o700});
    await writeFile(missing,String(position));
    assert.equal((await f.work.explain(scope,work.id,{H})).state,'registered');
    await drain();await rm(missing);
    const req=await readFile(join(path,'request.json')),wire=await readFile(join(capture,'stdin.ndjson'),'utf8');
    const last=JSON.parse(wire.trim().split('\n').at(-1)!);
    assert.equal(last.method,'account/rateLimits/read');
    assert.doesNotMatch(wire,/"method":"turn\/start"/);
    const replies=(await readFile(join(capture,'stdout.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line));
    assert.equal(replies.some(reply=>reply.id===last.id),false);
    assert.equal(JSON.parse(await readFile(join(capture,'exit.json'),'utf8')).code,0);
    const read=()=>f.work.readExplanation(work,H,null);
    assert.equal((await read()).state,'ready_to_retry');
    assert.equal((await read()).reason,'executor_rpc_timeout');
    const exit=join(capture,'exit.json'),intent=join(capture,'turn-1-intent.json');
    await rename(exit,exit+'.fixture');
    try{assert.equal((await f.work.explain(scope,work.id,{H})).state,'pending_or_unknown');}
    finally{await rename(exit+'.fixture',exit);}
    await writeFile(intent,'{}');
    try{assert.equal((await f.work.explain(scope,work.id,{H})).state,'pending_or_unknown');}
    finally{await rm(intent);}
    if(project){
      const changed=join(path,'project-worktree','code.mjs'),original=await readFile(changed);
      await writeFile(changed,'the retained checkout has another effect');
      try{assert.equal((await read()).state,'pending_or_unknown');}
      finally{await writeFile(changed,original);}
    }
    assert.equal(await count(),starts);
    const d=f.store.get(scope,work.id);
    const stopped=f.store.save(scope,{...d,stopRequested:true},d.revision);
    await assert.rejects(f.work.explain(scope,work.id,{H}),/project_delivery_explanation_candidate_changed/);
    f.store.save(scope,{...stopped,stopRequested:false},stopped.revision);
    assert.equal((await f.work.explain(scope,work.id,{H})).state,'registered');
    await drain();
    assert.equal(await count(),++starts);
    assert.deepEqual((await read()).unsentNativeFailures,['executor_rpc_timeout']);
    assert.deepEqual(await readFile(join(path,'request.json')),req);
    assert.equal(await readFile(join(capture,'stdin.ndjson'),'utf8'),wire);
    assert.equal((await f.work.explain(scope,work.id,{H})).state,'returned');
    assert.equal(await count(),starts);
  }
});

test('the original native command waits for an exact decision and only approved execution can write',async t=>{
  const f=await repairFixture(t,'',true,6000),binary=f.config.codexExecutable,code=await readFile(binary,'utf8');
  const marker="if(mode==='host-unavailable'&&turn===1)";
  await writeFile(binary,code.replace("approvalPolicy:'never'","approvalPolicy:'on-request'")
    .replace("const m=JSON.parse(line);","const m=JSON.parse(line);if(m.id==='approval-request'&&!m.method){if(m.result.decision==='accept')fs.writeFileSync('approval-receipt.txt','allowed once');emit({method:'thread/status/changed',params:{threadId:thread.id,status:{type:'active',activeFlags:[]}}});finish({candidateH:context.taskAndEvidence.H,decision:'no_change',report:'Fixture exact approval decision '+m.result.decision});return;}")
    .replace(marker,"emit({method:'thread/status/changed',params:{threadId:thread.id,status:{type:'active',activeFlags:['waitingOnApproval']}}});emit({id:'approval-request',method:'item/commandExecution/requestApproval',params:{threadId:thread.id,turnId:current,itemId:'local-command',startedAtMs:1,command:'write the isolated receipt',cwd:thread.cwd,reason:'The original native request'}});return;"+marker));
  const H=await gitReadOnly(f.workspace,['rev-parse','HEAD']),candidate={kind:'local-git' as const,repository:'local/project-repair',pr:null,H,B:H,target:'project-base'};
  const receipt=join(f.workspace,'approval-receipt.txt');
  for(const decision of ['stopped','decline','accept'] as const){
    const restricted=decision==='decline',directory=join(f.root,'native-command-'+decision);
    const session=await BoundedCodexSession.start({executable:binary,directory,operation:f.root,candidate,role:'implementer',
      system:'Fixture exercise for the original native approval',inputManifestSha256:hash(H),scopeSource:'isolated fixture',arrangementSource:'original native command',
      disabledMcpServers:[],allowedInstructionSources:[],timeoutMs:3500,executionKind:'fixture',
      nativeProject:{workspace:f.workspace,commandApproval:true,...(restricted?{restriction:'read-only' as const}:{})},beforeTurn:async()=>{},dispatchGate:effect=>effect()});
    try{
      const done=session.turn(canonical({H}),candidate,implementationOutputSchema(H));
      let request=session.currentCommandApproval();
      for(let check=0;check<100&&!request;check++){
        await new Promise(resolve=>setTimeout(resolve,15));request=session.currentCommandApproval();
      }
      assert.ok(request);assert.equal(request.allowOnce,!restricted);assert.equal(await exists(receipt),false);
      if(decision==='stopped'){
        const revoked=join(f.root,'revoked.json');await writeFile(revoked,'{}');
        assert.throws(()=>session.respondToCommandApproval(request.sha256,'accept'),/repair_revoked/);
        await assert.rejects(done,/repair_revoked/);await session.close();await rm(revoked);
        assert.doesNotMatch(await readFile(join(directory,'stdin.ndjson'),'utf8'),/"id":"approval-request"/);
        assert.equal(await exists(receipt),false);
        continue;
      }
      assert.throws(()=>session.respondToCommandApproval('0'.repeat(64),decision),/native_command_approval_changed/);
      if(restricted)assert.throws(()=>session.respondToCommandApproval(request.sha256,'accept'),/native_command_approval_changed/);
      assert.equal(session.currentCommandApproval()?.sha256,request.sha256);
      session.respondToCommandApproval(request.sha256,decision);
      assert.throws(()=>session.respondToCommandApproval(request.sha256,decision),/native_command_approval_changed/);
      assert.equal((await done).report,'Fixture exact approval decision '+decision);
    }finally{await session.close();}
    const input=(await readFile(join(directory,'stdin.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line));
    assert.equal(input.filter(frame=>frame.method==='turn/start').length,1);
    assert.deepEqual(input.filter(frame=>frame.id==='approval-request'),[{id:'approval-request',result:{decision}}]);
    assert.equal((await readRepairSession(directory)).status,'final_observed');
    assert.equal(await exists(receipt),!restricted);
  }
});

test('a native explanation supplies and rechecks the complete diff across twelve valid files',async t=>{
  const f=await openingFixture(t),repo=await repository(t),native=await repairFixture(t);
  const draft={...openingDraft('delivered'),version:1},B=repo.H;
  for(let i=0;i<12;i++){
    const body=('File '+String(i).padStart(2,'0')+' '+'x'.repeat(95)+'\n').repeat(4000);
    assert.equal(Buffer.byteLength(body),416000);
    await writeFile(join(repo.source,'sample-'+i+'.txt'),body);
  }
  await git(repo.source,['add','--','.']);
  await git(repo.source,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','twelve valid files']);
  const H=await git(repo.source,['rev-parse','HEAD']),diff=await gitReadOnly(repo.source,['diff','--no-ext-diff',B,H,'--']);
  assert.ok(Buffer.byteLength(diff)>4*1024*1024);
  const candidate={kind:'local-git',repository:'local/project-repair',pr:null,H,B,target:'project-base'};
  const report={id:draft.requestId,requestId:draft.requestId,status:'completed',candidate,H0:B,H1:H,diff,tests:{passed:true}};
  const workflow={revision:(await readCodingWorkflowSource()).identity.revision};
  const start=BoundedCodexSession.start;
  t.mock.method(BoundedCodexSession,'start',(options:Parameters<typeof start>[0])=>{
    assert.ok(options.nativeProject?.deliveryExplanation);
    return start({...options,executionKind:'fixture'});
  });
  const binary=native.config.codexExecutable,script=await readFile(binary,'utf8'),marker="if(mode==='host-unavailable'&&turn===1)";
  assert.ok(script.includes(marker));
  await writeFile(binary,script.replace(marker,`if(context.taskAndEvidence?.technicalEvidence){
    const material=context.taskAndEvidence,ref=material.technicalEvidence.diff;
    const original=fs.readFileSync(ref.path);
    if(ref.bytes!==original.length||ref.sha256!==${JSON.stringify(hash(diff))}||!original.toString().includes('File 11 '))throw Error('incomplete_diff');
    finish({candidateH:material.candidate.H,report:'Verified complete attachment '+ref.sha256});return;
  }`+marker));
  f.store.create(scope,{...draft,delivery:{H,previous:null,branch:'fixture-result',workspace:repo.source,status:'received',problem:null}});
  Object.assign(f.work,{explanations:new Map(),executor:async()=>({...native.config,executionKind:'native_capture'}),
    implementationState:async()=>({reports:[report],requests:[{id:report.id,status:report.status,H1:H,workflow,phase:'returned'}]})});
  const directory=f.work.explanationDirectory(draft,H,null);
  await mkdir(join(directory,'..'),{recursive:true,mode:0o700});
  assert.equal((await f.work.explain(scope,draft.id,{H})).state,'registered');
  await Promise.all([...f.work.explanations.values()].map((j:any)=>j.promise));
  const request=JSON.parse(await readFile(join(directory,'request.json'),'utf8')),ref=request.material.technicalEvidence.diff;
  assert.equal(ref.sha256,hash(diff));assert.equal(ref.bytes,Buffer.byteLength(diff));
  assert.equal(ref.path,'.git/tongxu-delivery.diff');
  const cold=()=>readProjectExplanation(directory,draft.id,H,{issue:draft.issue,B,target:candidate.target});
  const saved=await cold();assert.ok(saved?.state==='returned',JSON.stringify(saved));
  assert.equal(saved.report,'Verified complete attachment '+hash(diff));
  const captures=async()=>(await readFile(native.trace,'utf8')).split('\n').filter(line=>line&&JSON.parse(line).kind==='model-input').length;
  assert.equal(await captures(),1);
  for(const path of [join(directory,'tongxu-delivery.diff'),join(directory,'project-worktree',ref.path)]){
    assert.equal(await readFile(path,'utf8'),diff);
    await writeFile(path,diff.slice(0,-1)+'!');
    assert.equal((await cold())?.state,'pending_or_unknown');
    assert.equal((await f.work.explain(scope,draft.id,{H})).state,'pending_or_unknown');
    await writeFile(path,diff);
    assert.deepEqual(await cold(),saved);
  }
  assert.equal(await captures(),1);
});

for(const executionKind of ['fixture','native_capture'] as const)
test('an explanation material refusal is saved for cold read without starting native execution '+executionKind,async t=>{
  const f=await openingFixture(t),repo=await repository(t),draft={...openingDraft('delivered'),version:1};
  const body='large exact line inserted for a bounded Git fixture\n'.repeat(96000);
  await writeFile(join(repo.source,'big.txt'),body);
  await git(repo.source,['add','--','big.txt']);
  await git(repo.source,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','add above-cap Git input']);
  const H=await git(repo.source,['rev-parse','HEAD']),B=repo.H,diff=await gitReadOnly(repo.source,['diff','--no-ext-diff',B,H,'--']);
  const candidate={kind:'local-git',repository:'local/project-repair',pr:null,H,B,target:'project-base'};
  assert.ok(Buffer.byteLength(diff)>4*1024*1024);
  f.store.create(scope,{...draft,delivery:{H,previous:null,branch:'fixture-result',workspace:repo.source,status:'received',problem:null}});
  const workflow={revision:(await readCodingWorkflowSource()).identity.revision},report={id:draft.requestId,requestId:draft.requestId,status:'completed',candidate,H0:B,H1:H,diff,tests:{passed:true}};
  Object.assign(f.work,{explanations:new Map(),executor:async()=>({executionKind,codexExecutable:'/fixture/no-native-explanation-should-launch'}),
    implementationState:async()=>({reports:[report],requests:[{id:report.id,status:report.status,H1:H,workflow,phase:'returned'}]})});
  const directory=f.work.explanationDirectory(draft,H,null);
  await mkdir(join(directory,'..'),{recursive:true,mode:0o700});
  const result=await f.work.explain(scope,draft.id,{H});
  assert.equal(result.state,'material_limit');
  assert.equal(result.reason,'project_delivery_explanation_material_limit');
  assert.ok(result.requestBytes>4*1024*1024);
  const cold=()=>readProjectExplanation(directory,draft.id,H,{issue:draft.issue,B,target:candidate.target});
  assert.deepEqual(await cold(),result);
  assert.deepEqual(await f.work.explain(scope,draft.id,{H}),result);
  assert.deepEqual(await readdir(directory),['material-limit.json']);
  assert.equal(f.work.explanations.size,0);
});

test('a captured combination explanation keeps its local candidate and reads back under the scoped project Issue',async t=>{
  const f=await repairFixture(t),draft=openingDraft('delivered'),H='a'.repeat(40),B='b'.repeat(40);
  const directory=join(f.root,'combination-explanation'),executable=f.config.codexExecutable;
  const script=await readFile(executable,'utf8'),marker="if(mode==='host-unavailable'&&turn===1)";
  assert.ok(script.includes(marker));
  await writeFile(executable,script.replace(marker,"if(context.technicalEvidence){finish({candidateH:context.candidate.H,report:'Captured combination explanation'});return;}"+marker));
  const candidate={kind:'local-git' as const,repository:'local/project-repair',pr:null,H,B,target:'release'};
  const workflowRevision=(await readCodingWorkflowSource()).identity.revision;
  await runProjectExplanation(directory,{work:draft.id,issue:draft.issue,candidate,goal:draft.goal,workflowRevision,technicalEvidence:{}},
    f.config,async()=>{},()=>{},()=>{});
  const result=await readProjectExplanation(directory,draft.id,H,{issue:draft.issue,B,target:candidate.target});
  assert.equal(result?.state,'returned');
  assert.equal(result.report,'Captured combination explanation');
  assert.deepEqual(await readProjectExplanation(directory,draft.id,H,{issue:draft.issue,B,target:'main'}),{state:'pending_or_unknown',H});
});

for(const stage of ['init','merge'] as const)test('a refused preview '+stage+' is read-only on reopen and starts exactly one ordered continuation',async t=>{
  const f=await repository(t),directory=join(f.root,'preview'),original=join(directory,stage),retry=join(directory,stage+'-2');
  const input={repository:scope.repository.fullName,target:'main',H0:f.H,H:f.H,B:f.H};
  const begin=(check:()=>Promise<void>=async()=>{})=>previewWorkIntegration(directory,input,f.source,check);
  await assert.rejects(begin(async()=>{
    if(await exists(join(original,'launch.json')))throw new Error('fixture_preview_last_guard_refused');
  }),/fixture_preview_last_guard_refused/);
  const files=['launch.json','stdin.bin','not-started.json'];
  const saved=await Promise.all(files.map(name=>readFile(join(original,name))));
  assert.deepEqual(JSON.parse(saved[2]!.toString()),{reason:'fixture_preview_last_guard_refused',spawnInvoked:false});
  assert.deepEqual((await readdir(original)).sort(),files.slice().sort());
  assert.equal((await readWorkIntegrationPreview(directory,input))?.state,'not_started');
  assert.equal(await exists(retry),false);
  const waiting=async()=>{
    assert.equal((await begin())?.state,'pending_or_unknown');
    assert.equal(await exists(retry),false);
  };
  for(const [name,bytes] of [['not-started.json',null],['launch.json',Buffer.from('{}')],['process.json',Buffer.from('{}')]] as const){
    const path=join(original,name);
    if(bytes===null)await rm(path);else await writeFile(path,bytes);
    try{await waiting();}
    finally{
      const index=files.indexOf(name);
      if(index>=0)await writeFile(path,saved[index]!);else await rm(path);
    }
  }
  if(stage==='merge'){
    const alternates=join(directory,'objects.git','objects','info','alternates'),bytes=await readFile(alternates);
    await writeFile(alternates,Buffer.concat([bytes,Buffer.from('/unregistered/objects\n')]));
    try{await waiting();}finally{await writeFile(alternates,bytes);}
  }
  assert.equal((await previewWorkIntegration(directory,{...input,target:'different'},f.source,async()=>{}))?.state,'pending_or_unknown');
  assert.equal(await exists(retry),false);
  await assert.rejects(begin(async()=>{throw new Error('fixture_preview_authority_no_longer_current');}),/fixture_preview_authority_no_longer_current/);
  assert.equal(await exists(retry),false);
  let next=retry,secondRefusal:Buffer|undefined;
  if(stage==='merge'){
    await assert.rejects(begin(async()=>{
      if(await exists(join(retry,'launch.json')))throw new Error('fixture_preview_second_guard_refused');
    }),/fixture_preview_second_guard_refused/);
    secondRefusal=await readFile(join(retry,'not-started.json'));
    assert.deepEqual(JSON.parse(secondRefusal.toString()),{reason:'fixture_preview_second_guard_refused',spawnInvoked:false});
    next=join(directory,stage+'-3');
    assert.equal((await readWorkIntegrationPreview(directory,input))?.state,'not_started');
    assert.equal(await exists(next),false);
  }

  let entered!:()=>void,release!:()=>void;
  const claimed=new Promise<void>(resolve=>{entered=resolve;}),continueStart=new Promise<void>(resolve=>{release=resolve;});
  let launches=0;
  const spawn=childProcess.spawn;
  const observe=t.mock.method(childProcess,'spawn',function(...args:Parameters<typeof spawn>){
    if(args[0]==='/usr/bin/git'&&args[1]?.includes(join(directory,'objects.git'))&&args[1].includes(stage==='init'?'init':'merge-tree'))launches++;
    return spawn(...args);
  });
  syncBuiltinESMExports();
  try{
    const first=begin(async()=>{
      if(await exists(join(next,'launch.json'))){entered();await continueStart;}
    });
    await Promise.race([claimed,first.then(value=>assert.fail('retry did not claim its Git step: '+JSON.stringify(value)))]);
    try{
      assert.equal((await readWorkIntegrationPreview(directory,input))?.state,'pending_or_unknown');
      assert.equal((await begin())?.state,'pending_or_unknown');
      assert.equal(launches,0);
    }finally{release();}
    const completed=await first;
    assert.equal(completed?.state,'clean');
    assert.equal(launches,1);
    assert.deepEqual(await begin(),completed);
    assert.deepEqual(await readWorkIntegrationPreview(directory,input),completed);
    assert.equal(launches,1);
    assert.equal(await exists(join(directory,stage+(stage==='init'?'-3':'-4'))),false);
    assert.deepEqual(await Promise.all(files.map(name=>readFile(join(original,name)))),saved);
    if(secondRefusal)assert.deepEqual(await readFile(join(retry,'not-started.json')),secondRefusal);
  }finally{observe.mock.restore();syncBuiltinESMExports();}
});

test('a refused shared preview prefix recovers the same ordered Git candidate',async t=>{
  const f=await repository(t),directory=join(f.root,'shared'),first=join(directory,'member-1','prefix-commit');
  await mkdir(directory,{mode:0o700});
  const binding={repository:scope.repository.fullName,target:'main',H0:f.H,B:f.H};
  await writeFile(join(f.source,'next.txt'),'Next shared member');
  await git(f.source,['add','next.txt']);
  await git(f.source,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','second member']);
  const H=await git(f.source,['rev-parse','HEAD']);
  const members=[{H:f.H,workspace:f.source},{H,workspace:f.source}];
  const read=()=>sharedWorkIntegration(directory,binding,f.source,members);
  await assert.rejects(sharedWorkIntegration(directory,binding,f.source,members,async()=>{
    if(await exists(join(first,'launch.json')))throw new Error('fixture_preview_prefix_guard_refused');
  }),/fixture_preview_prefix_guard_refused/);
  const path=join(first,'not-started.json'),refusal=await readFile(path);
  const retry=first+'-2';
  assert.equal((await read()).preview?.state,'not_started');
  assert.equal(await exists(retry),false);
  const result=await sharedWorkIntegration(directory,binding,f.source,members,async()=>{});
  assert.equal(result.preview?.state,'clean');
  assert.equal(result.input.B,(await readFile(join(retry,'stdout.bin'),'utf8')).trim());
  assert.equal(result.input.H,H);
  assert.deepEqual(await read(),result);
  assert.deepEqual(await sharedWorkIntegration(directory,binding,f.source,members,async()=>{}),result);
  assert.equal(await exists(first+'-3'),false);
  assert.deepEqual(await readFile(path),refusal);
});

test('a preview Git startup error has no unstarted proof and is never retried',async t=>{
  const f=await repository(t),directory=join(f.root,'failed-start');
  const input={repository:scope.repository.fullName,target:'main',H0:f.H,H:f.H,B:f.H};
  const start=()=>previewWorkIntegration(directory,input,f.source,async()=>{});
  const spawn=childProcess.spawn;
  let invoked=0;
  const observe=t.mock.method(childProcess,'spawn',function(...args:Parameters<typeof spawn>){
    if(args[0]==='/usr/bin/git'&&args[1]?.includes(join(directory,'objects.git'))){
      invoked++;throw new Error('fixture_preview_spawn_error');
    }
    return spawn(...args);
  });
  syncBuiltinESMExports();
  try{
    await assert.rejects(start,/fixture_preview_spawn_error/);
    assert.deepEqual((await readdir(join(directory,'init'))).sort(),['launch.json','stdin.bin']);
    assert.equal((await readWorkIntegrationPreview(directory,input))?.state,'pending_or_unknown');
    assert.equal((await start())?.state,'pending_or_unknown');
    assert.equal(invoked,1);
    assert.equal(await exists(join(directory,'init-2')),false);
  }finally{observe.mock.restore();syncBuiltinESMExports();}
});

for(const [index,step] of ['candidate','init','checkout','observation'].entries())test('a proven unstarted combination validation cold-reads, preserves its refusal and admits only one continuation: '+step,async t=>{
  const f=await repository(t),directory=join(f.root,'combination');
  await git(f.source,['rm','--','unrelated.bin']);
  await git(f.source,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','Project test input uses supported files']);
  const H0=await git(f.source,['rev-parse','HEAD']);
  const commit=async(path:string)=>{
    await writeFile(join(f.source,path),path);await git(f.source,['add','--',path]);
    await git(f.source,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m',path]);
    return git(f.source,['rev-parse','HEAD']);
  };
  const B=await commit('base.txt');await git(f.source,['checkout','--detach',H0]);const H=await commit('work.txt');
  const input={repository:scope.repository.fullName,target:'main',H0,H,B};
  const executor={kind:'docker',image:'fixture/current',node:'/usr/bin/node',client:'/fixture/docker',endpoint:'unix:///fixture/docker.sock'};
  const bytes=canonical({schemaVersion:2,executor,tools:[{id:'registered',argv:[executor.node,'--test','file.mjs'],timeoutMs:10000}]});
  const testPlan=join(f.root,'registered-tests.json');await writeFile(testPlan,bytes);
  const project:Parameters<typeof validateWorkIntegration>[2]={projectFiles:true,
    sourceCandidate:{kind:'github-pr',repository:input.repository,pr:1,H,B,target:input.target},
    materialPaths:[],protectedPaths:[],contract:'Fixture registration',testPlan,testPlanSha256:hash(bytes),dependencyHash:null,generatedDirectories:[]};
  assert.equal((await previewWorkIntegration(directory,input,f.source,async()=>{}))?.state,'clean');
  const verification=join(directory,'validation');
  let checks=0,authorized=0;
  if(step==='observation'){
    const configured=process.env.TONGXU_TEST_DOCKER_CONFIG;
    const docker=await dockerProtocolFixture(t,configured?JSON.parse(await readFile(configured,'utf8')).endpoint:undefined);
    const dependencyDirectory=join(f.root,'node_modules');
    await mkdir(dependencyDirectory);
    const script="import fs from 'node:fs';for(const p of ['base.txt','work.txt'])if(fs.readFileSync(p,'utf8')!==p)process.exit(1)";
    const plan=canonical({schemaVersion:2,executor:docker.config,dependencyDirectory,
      tools:[{id:'registered',argv:[docker.config.node,'--input-type=module','--eval',script],timeoutMs:10000}]});
    await writeFile(testPlan,plan);
    const registered={...project,testPlanSha256:hash(plan),dependencyHash:await dependencyDigest(dependencyDirectory),generatedDirectories:['dist']};
    const image=(await docker.read()).image;
    const read=()=>readWorkIntegrationValidation(directory,input,undefined,image);
    const verify=()=>validateWorkIntegration(directory,input,registered,async()=>{},async()=>{authorized++;return {};},image);
    await docker.set({observeUnavailable:true});
    await assert.rejects(verify,/docker_existing_runtime_unavailable/);
    const capture=join(verification,'tests'),runtime=join(capture,'runtime');
    const call=join(runtime,(await readdir(runtime)).find(n=>n.startsWith('call-'))!);
    const original=await readFile(call);
    await docker.set({observeUnavailable:false});
    assert.equal((await read())?.state,'not_started');
    const unknown=async()=>{
      assert.equal((await read())?.state,'pending_or_unknown');
      assert.equal((await verify())?.state,'pending_or_unknown');
      assert.equal(authorized,1);
    };
    await rm(call);await unknown();await writeFile(call,original);
    await mkdir(join(runtime,'probe'));await unknown();await rm(join(runtime,'probe'),{recursive:true});
    for(const dir of ['work/node_modules','candidate-checkout/dist','generated-0']){
      const extra=join(capture,dir,'extra');await writeFile(extra,'unexpected');await unknown();await rm(extra);
    }
    assert.deepEqual((await docker.read()).calls.map((argv:string[])=>argv[0]),['info','image']);
    assert.equal((await verify())?.state,'tested');assert.equal(authorized,2);
    assert.equal((await read())?.state,'tested');assert.deepEqual(await readFile(call),original);
    return;
  }
  const authorize=async()=>{
    authorized++;
    // A partial effect cannot be explained by a pre-start denial.
    await mkdir(join(verification,'tests'));
    throw new Error('fixture_reached_test_authorization');
  };
  await assert.rejects(validateWorkIntegration(directory,input,project,async()=>{
    if(++checks===2+index)throw new Error('project_work_integration_preview_changed');
  },authorize),/project_work_integration_preview_changed/);
  const first=join(directory,'validation',step),refusalPath=join(first,'not-started.json'),refusal=await readFile(refusalPath);
  assert.deepEqual(JSON.parse(refusal.toString()),{reason:'project_work_integration_preview_changed',spawnInvoked:false});
  assert.equal((await readWorkIntegrationValidation(directory,input))?.state,'not_started');
  assert.equal(authorized,0);
  for(const invalid of ['missing','corrupt','possible effect']){
    const process=join(first,'process.json');
    if(invalid==='missing')await rm(refusalPath);
    if(invalid==='corrupt')await writeFile(refusalPath,'{}');
    if(invalid==='possible effect')await writeFile(process,'{}');
    assert.equal((await readWorkIntegrationValidation(directory,input))?.state,'pending_or_unknown');
    assert.equal((await validateWorkIntegration(directory,input,project,async()=>{},authorize))?.state,'pending_or_unknown');
    assert.equal(authorized,0);
    await writeFile(refusalPath,refusal);await rm(process,{force:true});
  }
  const begin=()=>validateWorkIntegration(directory,input,project,async()=>{},authorize);
  const attempts=await Promise.allSettled([begin(),begin()]);
  assert.equal(attempts.filter(result=>result.status==='rejected'&&result.reason.message==='fixture_reached_test_authorization').length,1,
    JSON.stringify(attempts.map(result=>result.status==='rejected'?String(result.reason):result.value)));
  assert.equal(authorized,1);
  assert.deepEqual(await readFile(refusalPath),refusal);
  assert.equal((await readWorkIntegrationValidation(directory,input))?.state,'pending_or_unknown');
  assert.equal((await begin())?.state,'pending_or_unknown');
  assert.equal(authorized,1);
  for(const name of ['tests-admission.json','tests-refusal.json','tests'])await rm(join(verification,name),{recursive:true});
  for(const legacy of [false,true]){
    if(legacy)await rm(join(verification,'setup.json'));
    assert.equal((await readWorkIntegrationValidation(directory,input))?.state,'pending_or_unknown');
    assert.equal((await begin())?.state,'pending_or_unknown');
    assert.equal(authorized,1,'a missing test capture cannot prove the absence of launch, even with complete Git setup');
  }
});
for(const startsSecond of [false,true])test('stopping a non-initiating work preserves the shared review, starter '+(startsSecond?'second':'first'),async t=>{
  const f=await openingFixture(t),a=openingDraft(),b=openingDraft();
  f.store.create(scope,{...a,issueReviewRequired:true});f.store.create(scope,{...b,issueReviewRequired:true});
  const [initiator,observer]=startsSecond?[b,a]:[a,b];
  const path=join(f.root,'original-review.json'),bytes=canonical({work:a.id,bodySha256:a.issue.bodySha256});
  await writeFile(path,bytes);
  let closed=0;
  const job={ownerWork:initiator.id,stop:false,session:{close:async()=>{closed++;}},stopPeer:async()=>{closed++;}};
  const explanation={ownerWork:initiator.id,stop:false,session:{close:async()=>{closed++;}}};
  f.work.issueReviews=new Map([[path,job]]);f.work.explanations=new Map([[join(f.root,'candidate-explanation'),explanation]]);
  await f.work.stop(scope,observer.id);
  assert.equal(f.store.get(scope,observer.id).stopRequested,true);
  assert.equal(f.store.get(scope,initiator.id).stopRequested,undefined);
  assert.equal(closed,0);assert.equal(job.stop,false);assert.equal(explanation.stop,false);
  assert.equal((await readFile(path)).toString(),bytes);
  await f.work.stop(scope,initiator.id);
  assert.equal(closed,3);assert.equal(job.stop,true);assert.equal(explanation.stop,true);
  assert.equal((await readFile(path)).toString(),bytes);
});
test('an unresolved revision reservation survives reopening and refuses another work on the same Issue',async t=>{
  const original=openingDraft();
  const f=await openingFixture(t,async()=>original.issue);f.store.create(scope,original);
  const value={directory:join(f.root,'revision'),previousBodySha256:original.issue.bodySha256,proposalSha256:hash('new remote body')};
  f.store.reserveIssueRevision(scope,original,value);
  const other=await ProjectWorkStore.open(f.root);t.after(()=>other.close());
  assert.deepEqual(other.pendingIssueRevision(scope,original.issue.number),{work:original.id,value});
  const sealed={...value,inputSha256:hash('exact author input')};
  assert.deepEqual(other.reserveIssueRevision(scope,original,sealed),value);
  assert.throws(()=>other.reserveIssueRevision(scope,{...original,id:randomUUID()},sealed),/project_issue_revision_publication_pending/);
  const request={...openingRequest(original),newWork:true};
  await assert.rejects(f.work.create(scope,request),/project_issue_revision_publication_pending/);
  assert.equal(f.store.list(scope).length,1);
  assert.deepEqual(other.pendingIssueRevision(scope,original.issue.number),{work:original.id,value});
});
test('abandoned Issue publication remains saved and releases only its own pending slot',async t=>{
  const fresh=openingDraft(),remote={...fresh.issue,githubIssue:{id:20201,authorId:scope.account.id,createdAt:new Date().toISOString()}};
  const f=await openingFixture(t,async()=>remote);
  const first=randomUUID(),second=randomUUID(),H='a'.repeat(40);
  f.store.registerIssueProposal(scope,first,'Original abandoned draft goal',H);
  f.store.sealIssueProposal(scope,first,fresh.issue.bodySha256);
  f.store.registerIssueProposal(scope,second,'Next draft goal',H);
  f.store.beginIssuePublication(scope,first);
  await assert.rejects(f.work.create(scope,openingRequest(fresh)),/project_issue_proposal_association_required/);
  assert.throws(()=>f.store.beginIssuePublication(scope,second),/project_issue_publication_already_registered/);
  assert.deepEqual(await f.work.abandonIssuePublication(scope,{requestId:first}),{publicationAbandoned:true});
  const reopened=await ProjectWorkStore.open(f.root);t.after(()=>reopened.close());
  assert.equal(reopened.issuePublicationAbandoned(scope,first),true);
  assert.equal(reopened.issueProposal(scope,first)?.goal,'Original abandoned draft goal');
  assert.equal(reopened.publishedIssueForProposal(scope,first),null);
  assert.equal((await f.work.create(scope,openingRequest(fresh))).issueReviewRequired,undefined);
  reopened.beginIssuePublication(scope,second);
  await f.work.abandonIssuePublication(scope,{requestId:first});
  assert.equal(reopened.pendingIssuePublication(scope)?.proposal,second);
});

async function issueRevisionProvider(root:string,body:string,issue:number){
  const trace=join(root,'patches'),readback=join(root,'body'),binary=join(root,'fixture-gh.mjs');
  const script=String.raw`#!${process.execPath}
import {appendFileSync,readFileSync,writeFileSync} from 'node:fs';
if(process.argv.includes('PATCH')){
  appendFileSync(${JSON.stringify(trace)},'PATCH\n');
  writeFileSync(${JSON.stringify(readback)},JSON.parse(readFileSync(process.argv.at(-1),'utf8')).body);
  process.exit(17);
}
console.log('{"id":7}');
`;
  await writeFile(binary,script,{mode:0o700});
  await writeFile(readback,body);
  const profile={repository:'fixture/project',issue,ownerId:7,executorId:7,ghExecutable:binary,ghSha256:hash(script),sharedAccountApproval:true} as any;
  return {trace,readback,profile};
}
test('an explicit Issue revision retry sends once after a final read failure and preserves the original intent',async t=>{
  const root=await mkdtemp(join(tmpdir(),'tongxu-revision-dispatch-'));t.after(()=>rm(root,{recursive:true,force:true}));
  const {trace,readback,profile}=await issueRevisionProvider(root,'old',1);
  const intent=join(root,'publish-intent.json'),fence=join(root,'publish-dispatch.json');
  let fail=true;
  const read=async()=>{
    if(fail&&await exists(intent)){fail=false;throw new Error('fixture_final_read_failed');}
    return readFile(readback,'utf8');
  };
  const publish=()=>publishWorkIssueRevision(profile,root,'old','new',read,()=>{});
  await assert.rejects(publish(),/fixture_final_read_failed/);
  const original=await readFile(intent);
  assert.equal(await exists(fence),false);assert.equal(await exists(trace),false);
  await publish();await publish();
  assert.equal(await readFile(trace,'utf8'),'PATCH\n');
  assert.deepEqual(await readFile(intent),original);
  assert.equal(JSON.parse(await readFile(fence,'utf8')).intentSha256,hash(original));
  await writeFile(readback,'old');
  await assert.rejects(publish(),/project_issue_revision_send_unknown/);
  assert.equal(await readFile(trace,'utf8'),'PATCH\n');
});

for(const thirdBody of [false,true])test('stopped Issue revision closes out only a provably unsent intent on a cold SQLite reopen; third body='+thirdBody,async t=>{
  const draft=openingDraft(),repository=scope.repository.fullName;
  const githubIssue={id:1000+draft.issue.number,createdAt:draft.createdAt,authorId:101};
  draft.issue.githubIssue=githubIssue;
  let observedId=githubIssue.id;
  const f=await openingFixture(t,async()=>({...draft.issue,githubIssue:{...githubIssue,id:observedId},body:await readFile(readback,'utf8')}));
  f.work.issueReviews=new Map();f.work.explanations=new Map();
  const directory=join(f.root,'revision');await mkdir(directory);
  const before=draft.issue.body,after='revised fixture body',issue=draft.issue.number;
  const {trace,readback,profile}=await issueRevisionProvider(directory,before,issue);
  const pending={directory,previousBodySha256:hash(before),proposalSha256:hash(after)};
  const binding={issueBodySha256:pending.previousBodySha256,proposalSha256:pending.proposalSha256};
  const intent=join(directory,'publish-intent.json'),dispatch=join(directory,'publish-dispatch.json');
  f.store.create(scope,draft);f.store.reserveIssueRevision(scope,draft,pending);
  await assert.rejects(f.work.closeUnsentIssueRevision(scope,draft.id,binding),/project_issue_review_binding_changed/);
  let entered!:()=>void,release!:()=>void;
  const waiting=new Promise<void>(resolve=>{entered=resolve;});
  const hold=new Promise<void>(resolve=>{release=resolve;});
  const send=publishWorkIssueRevision(profile,directory,before,after,async()=>{
    if(await exists(intent)){entered();await hold;}
    return before;
  },()=>{},effect=>f.store.dispatchIssueRevision(scope,draft,pending,effect));
  const denied=assert.rejects(send,/project_issue_review_binding_changed/);
  try{
    await waiting;
    assert.equal((await f.work.stop(scope,draft.id)).stopRequested,true);
  }finally{release();}
  await denied;
  const original=await readFile(intent);
  assert.equal(await exists(dispatch),false);assert.equal(await exists(trace),false);
  f.close();
  const cold=await ProjectWorkStore.open(f.root);t.after(()=>cold.close());
  f.work.store=cold;
  const newRequest={...openingRequest(draft),newWork:true};
  await assert.rejects(f.work.create(scope,newRequest),/project_issue_revision_publication_pending/);

  // A stale action must keep the exact reservation if a possible send or an
  // old-format intent is present, even when the provider still returns I0.
  await writeFile(dispatch,'recorded possible dispatch');
  await assert.rejects(f.work.closeUnsentIssueRevision(scope,draft.id,binding),/project_issue_revision_send_unknown/);
  await rm(dispatch);
  await writeFile(intent,canonical({repository,issue,previousBodySha256:pending.previousBodySha256,
    bodySha256:pending.proposalSha256,automaticResend:false}));
  await assert.rejects(f.work.closeUnsentIssueRevision(scope,draft.id,binding),/project_issue_revision_send_unknown/);
  await writeFile(intent,original);
  observedId++;
  await assert.rejects(f.work.closeUnsentIssueRevision(scope,draft.id,binding),/project_issue_revision_remote_changed/);
  observedId=githubIssue.id;
  const currentBody=thirdBody?'Independent remote edit':before;
  await writeFile(readback,currentBody);
  assert.deepEqual(cold.pendingIssueRevision(scope,issue),{work:draft.id,value:pending});
  assert.equal((await f.work.closeUnsentIssueRevision(scope,draft.id,binding)).closedUnsent,true);
  assert.equal(cold.pendingIssueRevision(scope,issue),undefined);
  const stopped=cold.get(scope,draft.id);
  assert.equal(stopped.stopRequested,true);
  assert.equal(stopped.events.at(-1)?.kind,'issue_revision_closed_unsent');
  const evidence=JSON.parse(stopped.events.at(-1)!.detail).evidence;
  assert.equal(evidence.intentSha256,hash(original));
  assert.equal(evidence.issue.bodySha256,hash(currentBody));
  assert.equal(stopped.issue.body,before);
  assert.deepEqual(await readFile(intent),original);
  const successor=await f.work.create(scope,newRequest);
  assert.notEqual(successor.id,draft.id);
  assert.equal(successor.issue.body,currentBody);
  if(thirdBody){
    await assert.rejects(f.work.closeUnsentIssueRevision(scope,draft.id,binding),/project_issue_review_binding_changed/);
    assert.equal(await exists(dispatch),false);assert.equal(await exists(trace),false);
    return;
  }
  cold.reserveIssueRevision(scope,successor,pending);
  assert.throws(()=>cold.dispatchIssueRevision(scope,draft,pending,()=>assert.fail('closed sender must not run')),
    /project_issue_revision_original_changed/);
  await assert.rejects(f.work.closeUnsentIssueRevision(scope,draft.id,binding),/project_issue_review_binding_changed/);
  const retry=()=>publishWorkIssueRevision(profile,directory,before,after,()=>readFile(readback,'utf8'),()=>{},
    effect=>cold.dispatchIssueRevision(scope,successor,pending,effect));
  await retry();await retry();
  assert.equal(await readFile(trace,'utf8'),'PATCH\n');
  assert.deepEqual(await readFile(intent),original);
});

for(const stage of ['delivered','cancelled','no_change'])test('ordinary opening retains the newest '+stage+' work and its goal in both lookup layers',async t=>{
  const f=await openingFixture(t),older=openingDraft(),original=openingDraft(stage);f.store.create(scope,older);f.store.create(scope,original);
  for(let i=0;i<2;i++)assert.deepEqual(await f.work.create(scope,{...openingRequest(original),goal:'unprepared words must not overwrite the saved goal'}),original);
  assert.deepEqual(f.store.create(scope,openingDraft(),true),original);assert.deepEqual(f.store.list(scope),[original,older]);assert.equal(f.issueReads(),0);assert.equal(f.work.active.size,0);assert.equal(await exists(join(f.root,'works')),false);
});
for(const stage of ['delivered','cancelled','no_change'])test('ordinary opening reuses a '+stage+' work created by another connection during Issue reading',async t=>{
  let entered!:()=>void,release!:()=>void;const reading=new Promise<void>(r=>entered=r),wait=new Promise<void>(r=>release=r),original=openingDraft(stage);
  const f=await openingFixture(t,async()=>{entered();await wait;return original.issue;}),other=await ProjectWorkStore.open(f.root);t.after(()=>other.close());
  const pending=f.work.create(scope,openingRequest(original));await reading;other.create(scope,original);release();assert.deepEqual(await pending,original);assert.deepEqual(f.store.list(scope),[original]);assert.equal(f.issueReads(),1);assert.equal(f.work.active.size,0);
});
test('two real SQLite connections racing ordinary creation return one saved work',{timeout:15000},async t=>{
  const f=await openingFixture(t),workers:Worker[]=[];t.after(()=>Promise.all(workers.map(w=>w.terminate())));
  const code=`import {parentPort,workerData} from 'node:worker_threads';const {ProjectWorkStore}=await import(workerData.module);const store=await ProjectWorkStore.open(workerData.root);parentPort.postMessage('ready');parentPort.once('message',()=>{try{parentPort.postMessage({draft:store.create(workerData.scope,workerData.draft,true)});}catch(error){parentPort.postMessage({error:error.message});}finally{store.close();parentPort.close();}});`;
  // Open both handles first; only the create transactions compete, not schema initialization.
  for(let i=0;i<2;i++){const w=new Worker(new URL('data:text/javascript,'+encodeURIComponent(code)),{workerData:{module:new URL('../../src/project-work-store.js',import.meta.url).href,root:f.root,scope,draft:openingDraft()}});workers.push(w);assert.equal((await once(w,'message'))[0],'ready');}
  const replies=workers.map(w=>once(w,'message'));for(const w of workers)w.postMessage('create');const [a,b]=await Promise.all(replies);assert.equal(a![0].error,undefined);assert.equal(b![0].error,undefined);assert.deepEqual(a![0].draft,b![0].draft);assert.deepEqual(f.store.list(scope),[a![0].draft]);
});
test('a created request survives a lost response and later explicit new work while keeping project and Issue boundaries',async t=>{
  const f=await openingFixture(t),request=openingRequest(openingDraft());await f.work.create(scope,request); // The client loses this committed response.
  const saved=f.store.get(scope,request.requestId),freshRequest={...request,requestId:randomUUID(),conversationId:randomUUID(),newWork:true},fresh=await f.work.create(scope,freshRequest);
  assert.notEqual(fresh.id,saved.id);assert.deepEqual(await f.work.create(scope,request),saved);assert.deepEqual(await f.work.create(scope,freshRequest),fresh);assert.deepEqual(await f.work.create(scope,{...request,requestId:randomUUID()}),fresh);
  await assert.rejects(f.work.create(scope,{...request,goal:'changed fixed request'}),/id_is_fixed/);await assert.rejects(f.work.create(scope,{...request,issueNumber:202}),/id_is_fixed/);
  const other={...scope,repository:{...scope.repository,id:3,nodeId:'R3',fullName:'fixture/other'}};await assert.rejects(f.work.create(other,request),/outside_project/);assert.deepEqual(f.store.list(other),[]);
  const otherWork=await f.work.create(other,{...request,requestId:randomUUID()}),otherIssue=await f.work.create(scope,{...request,requestId:randomUUID(),issueNumber:202});assert.notEqual(otherWork.id,saved.id);assert.notEqual(otherIssue.id,fresh.id);assert.equal(otherIssue.issue.number,202);assert.equal(f.store.list(scope).length,3);assert.equal(f.store.list(other).length,1);assert.equal(f.work.active.size,0);assert.equal(await exists(join(f.root,'works')),false);
});
test('ordinary opening retains a failed zero-round successor and cannot reset it through prepare',async t=>{
  const f=await openingFixture(t),d=openingDraft('execution');d.version=2;d.restart={predecessor:{version:1,source:'original',requestId:randomUUID(),operation:randomUUID(),requestSha256:'a'.repeat(64),planSha256:'b'.repeat(64),failureSha256:'c'.repeat(64)},successor:{version:2,requestId:d.requestId}};f.store.create(scope,d);
  assert.deepEqual(await f.work.create(scope,openingRequest(d)),d);await assert.rejects(f.work.prepare(scope,d.id,{goal:'do not replenish the correction budget'}),{message:'project_work_restart_predecessor_changed'});assert.deepEqual(f.store.get(scope,d.id),d);assert.equal(f.work.active.size,0);
});
test('fixed material reads preserve exact Git bytes and omit unrelated large/binary files',async t=>{
  const f=await repository(t),source={path:f.source,H:f.H,repository:'fixture/project'},files=await repositoryFiles(source);
  assert.equal(files.length,3);assert.equal((await repositoryFile(source,'code.mjs')).text,'export const value=1;\n');
  await assert.rejects(repositoryFile(source,'unrelated-large.txt'),/file_not_readable/);await assert.rejects(repositoryFile(source,'unrelated.bin'));
  await assert.rejects(repositoryFile(source,'../outside'),/file_not_readable/);
  const proposal=parseWorkProposal({goal:'value two',acceptance:['value equals2'],allowedPaths:['code.mjs'],materialPaths:['code.mjs'],protectedPaths:[],validation:{description:'actual value',script:"import assert from 'node:assert/strict';import{value}from './code.mjs';assert.equal(value,2);"},questions:[],report:'source observed'});
  assert.equal(await checkWorkMaterial(source,proposal),Buffer.byteLength('export const value=1;\n'));assert.throws(()=>parseWorkProposal({...proposal,allowedPaths:['outside.mjs']}),/proposal_invalid/);assert.throws(()=>parseWorkProposal({...proposal,protectedPaths:['code.mjs']}),/proposal_invalid/);
  await writeFile(join(f.source,'code.mjs'),'uncommitted user work');assert.equal((await repositoryFile(source,'code.mjs')).text,'export const value=1;\n');
});
test('project location verifies the selected repository without modifying a dirty user checkout',async t=>{
  const f=await repository(t);await writeFile(join(f.source,'code.mjs'),'user dirty');const index=await readFile(join(f.source,'.git','index'));
  assert.equal(await verifyRepositoryPath(scope,f.source),f.source);await assert.rejects(verifyRepositoryPath({...scope,repository:{...scope.repository,fullName:'fixture/other'}},f.source),/identity_mismatch/);
  await git(f.source,['remote','rename','origin','github']);
  await git(f.source,['remote','add','origin',f.root]);
  const config=await readFile(join(f.source,'.git','config'));
  assert.equal(await verifyRepositoryPath(scope,f.source),f.source);
  await assert.rejects(verifyRepositoryPath({...scope,repository:{...scope.repository,fullName:'fixture/other'}},f.source),/identity_mismatch/);
  assert.deepEqual(await readFile(join(f.source,'.git','config')),config);
  assert.equal(await readFile(join(f.source,'code.mjs'),'utf8'),'user dirty');assert.deepEqual(await readFile(join(f.source,'.git','index')),index);
});
test('complete results return to a real project branch; receipt recovery never overwrites dirty source or external result changes',async t=>{
  const f=await repository(t),execution=join(f.root,'execution');await mkdir(execution);await git(execution,['init']);await git(execution,['fetch',f.source,f.H]);await git(execution,['checkout','--detach','FETCH_HEAD']);await writeFile(join(execution,'code.mjs'),'export const value=2;\n');await git(execution,['add','code.mjs']);await git(execution,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','real result']);const H1=await git(execution,['rev-parse','HEAD']);
  await writeFile(join(f.source,'code.mjs'),'user unpublished work');const index=await readFile(join(f.source,'.git','index'));
  const options={repositoryPath:f.source,executionWorkspace:execution,H:H1,previous:null,branch:'tongxu/work-fixture',workspace:join(f.root,'result'),evidence:join(f.root,'evidence')};
  const result=await receiveWorkResult(options);assert.equal(result.H,H1);assert.equal(await git(f.source,['rev-parse','HEAD']),f.H);assert.equal(await readFile(join(f.source,'code.mjs'),'utf8'),'user unpublished work');assert.deepEqual(await readFile(join(f.source,'.git','index')),index);
  assert.equal(await git(f.source,['rev-parse','tongxu/work-fixture']),H1);assert.equal(await git(options.workspace,['rev-parse','HEAD^{tree}']),await git(execution,['rev-parse','HEAD^{tree}']));
  assert.equal((await receiveWorkResult(options)).H,H1);
  await writeFile(join(execution,'code.mjs'),'export const value=3;\n');await git(execution,['add','code.mjs']);await git(execution,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','supplement']);const H2=await git(execution,['rev-parse','HEAD']);
  await writeFile(join(options.workspace,'code.mjs'),'external unpublished result edit');await assert.rejects(receiveWorkResult({...options,H:H2,previous:H1}),/workspace_changed/);assert.equal(await git(f.source,['rev-parse','tongxu/work-fixture']),H1);
  await writeFile(join(options.workspace,'code.mjs'),'export const value=2;\n');await receiveWorkResult({...options,H:H2,previous:H1});assert.equal(await git(f.source,['rev-parse','tongxu/work-fixture']),H2);
  await git(f.source,['update-ref','refs/heads/tongxu/work-fixture',f.H,H2]);await assert.rejects(receiveWorkResult({...options,H:H2,previous:H1}),/branch_changed/);assert.equal(await git(f.source,['rev-parse','tongxu/work-fixture']),f.H);
});

for(const point of ['init','fetch','checkout','checkout-applied'])test('same receipt resumes only its ended empty result checkout: '+point,async t=>{
  const f=await repository(t),execution=join(f.root,'execution');await mkdir(execution);await git(execution,['init']);await git(execution,['fetch',f.source,f.H]);await git(execution,['checkout','--detach','FETCH_HEAD']);
  await writeFile(join(execution,'code.mjs'),'export const value=2;\n');await git(execution,['add','.']);await git(execution,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','H1']);const H=await git(execution,['rev-parse','HEAD']);
  await writeFile(join(f.source,'code.mjs'),'original dirty checkout');const index=await readFile(join(f.source,'.git','index'));
  const options={repositoryPath:f.source,executionWorkspace:execution,H,previous:null,branch:'tongxu/result',workspace:join(f.root,'result'),evidence:join(f.root,'receipt')};
  const spawn=childProcess.spawn;let injected=false;
  childProcess.spawn=((command:any,args:any,opts:any)=>{
    if(command==='/usr/bin/git'&&args.includes(options.workspace)&&args.includes(point==='checkout-applied'?'checkout':point)&&!injected){
      injected=true;if(point!=='checkout-applied')throw Error('injected_result_interruption');
      const child=spawn(command,args,opts),once=child.once.bind(child);child.once=((event:any,listener:any)=>event==='close'?once(event,()=>listener(71,null)):once(event,listener)) as any;return child;
    }
    return spawn(command,args,opts);
  }) as typeof spawn;syncBuiltinESMExports();
  try{await assert.rejects(receiveWorkResult(options),/injected_result_interruption|git_mutation_incomplete/);}finally{childProcess.spawn=spawn;syncBuiltinESMExports();}
  assert.equal(injected,true);assert.equal(await git(f.source,['rev-parse',options.branch]),H);
  assert.equal((await receiveWorkResult(options)).H,H);assert.equal((await receiveWorkResult(options)).alreadyReceived,true);
  assert.equal(await git(options.workspace,['rev-parse','HEAD^{tree}']),await git(execution,['rev-parse',H+'^{tree}']));assert.equal(await git(f.source,['rev-parse','HEAD']),f.H);assert.deepEqual(await readFile(join(f.source,'.git','index')),index);assert.equal(await readFile(join(f.source,'code.mjs'),'utf8'),'original dirty checkout');
});

for(const external of ['file','index','ref','unknown-process','wrong-intent','foreign-directory','config'])test('incomplete result receipt preserves external or unknown state: '+external,async t=>{
  const f=await repository(t),options={repositoryPath:f.source,executionWorkspace:f.source,H:f.H,previous:null,branch:'tongxu/result',workspace:join(f.root,'result'),evidence:join(f.root,'receipt')};
  const spawn=childProcess.spawn;childProcess.spawn=((command:any,args:any,opts:any)=>{if(command==='/usr/bin/git'&&args.includes(options.workspace)&&args.includes('checkout'))throw Error('injected_checkout_interruption');return spawn(command,args,opts);}) as typeof spawn;syncBuiltinESMExports();
  try{await assert.rejects(receiveWorkResult(options),/injected_checkout_interruption/);}finally{childProcess.spawn=spawn;syncBuiltinESMExports();}
  if(external==='file')await writeFile(join(options.workspace,'external.txt'),'keep me');
  if(external==='config')await git(options.workspace,['config','core.worktree',f.source]);
  if(external==='index')await git(options.workspace,['read-tree',f.H]);
  if(external==='ref')await git(options.workspace,['update-ref','refs/heads/external',f.H]);
  if(external==='unknown-process')for(const name of await readdir(options.evidence))if(name.startsWith('git-')){const blocked=join(options.evidence,name,'blocked-before-spawn.json');await rm(blocked,{force:true});}
  if(external==='wrong-intent')await writeFile(join(options.evidence,'receipt-'+f.H+'.json'),'{}');
  if(external==='foreign-directory')await writeFile(join(options.evidence,'workspace-created.json'),canonical({workspace:options.workspace,dev:-1,ino:-1}));
  await assert.rejects(receiveWorkResult(options),/workspace_changed|git_unknown|fixed_input_changed/);
  if(external==='file')assert.equal(await readFile(join(options.workspace,'external.txt'),'utf8'),'keep me');
  assert.equal(await git(f.source,['rev-parse','HEAD']),f.H);
});

test('missing preparation conditions preserve new initial words without rewriting any fixed or unknown version',async t=>{
  const f=await repository(t),root=join(f.root,'works'),store=await ProjectWorkStore.open(root),at=new Date().toISOString();
  const config={root,executor:{path:join(f.root,'unused.json'),sha256:'a'.repeat(64)},verification:{kind:'docker',client:'/usr/bin/unused-docker',endpoint:'unix:///unused.sock',image:'sha256:'+'a'.repeat(64),node:'/usr/bin/node'},owner:{ownerId:1,executorId:1,ghExecutable:'/usr/bin/unused-gh',ghSha256:'a'.repeat(64),executionKind:'fixture',maxObservationAgeMs:300000,maxGrantDurationMs:86400000,sharedAccountApproval:{decisionReference:{kind:'recorded_user_decision',sha256:'a'.repeat(64)}}}};
  let ready=false,fixedId='';const path=join(f.root,'work.json');await writeFile(path,canonical(config));const work=await ProjectWork.open({path,sha256:hash(canonical(config))},async(_scope,number)=>{if(!ready)throw Error('must_not_read_issue');return {number,title:'exact issue',body:'fixed',url:'https://github.com/fixture/project/issues/'+number,defaultHead:f.H};},async()=>{},async()=>{throw Error('must_not_start_controls');});
  t.after(()=>work.drain());
  for(const version of [0,1]){
    const id=randomUUID(),draft={id,conversationId:randomUUID(),issue:{number:version+1,title:'exact issue',body:'fixed',url:'https://github.com/fixture/project/issues/'+(version+1),bodySha256:hash('fixed')},goal:version?'frozen approved goal':'',createdAt:at,updatedAt:at,revision:0,version,requestId:randomUUID(),stage:version?'authorizing':'draft',problem:null,stopRequested:version?true:undefined,preparation:version?{directory:join(root,'fixed'),H:f.H,repositoryPath:f.source,inputSha256:'b'.repeat(64)}:undefined,events:[]};
    store.create(scope,draft);if(version)fixedId=id;await work.prepare(scope,id,{goal:'new words before missing location'});
    let result:any;for(let i=0;i<100;i++){result=(await work.detail(scope,id)).draft;if(result.problem==='project_work_repository_location_required')break;await new Promise(r=>setTimeout(r,5));}
    assert.equal(result.problem,'project_work_repository_location_required');assert.equal(result.goal,version?'frozen approved goal':'new words before missing location');assert.equal(result.draftGoal??undefined,version?'new words before missing location':undefined);assert.equal(result.version,version);assert.equal(result.stopRequested??undefined,draft.stopRequested);assert.deepEqual(result.preparation??undefined,draft.preparation);
  }
  ready=true;store.setSettings(scope,{repositoryPath:f.source,verified:true});await work.prepare(scope,fixedId,{goal:'new words before missing location'});
  let next:any;for(let i=0;i<100;i++){const state=await work.state(scope);if(!state.works.find(w=>w.id===fixedId)?.active){next=(await work.detail(scope,fixedId)).draft;break;}await new Promise(r=>setTimeout(r,5));}
  assert.equal(next.version,2);assert.equal(next.goal,'new words before missing location');assert.equal(next.draftGoal==null,true);assert.equal(next.prior[0].version,1);
  store.close();
});

// Explicit queue/report boundary samples below exercise selection and real Git
// receipt recovery; they do not claim these rows came from a model execution.
async function pendingWork(t:any,latestKind:string){
  const f=await repository(t),execution=join(f.root,'execution');await mkdir(execution);await git(execution,['init']);await git(execution,['fetch',f.source,f.H]);await git(execution,['checkout','--detach','FETCH_HEAD']);
  const commit=async(value:number)=>{await writeFile(join(execution,'code.mjs'),`export const value=${value};\n`);await git(execution,['add','.']);await git(execution,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','explicit result sample '+value]);return git(execution,['rev-parse','HEAD']);};
  const H1=await commit(2),H2=await commit(3),root=join(f.root,'work'),id=randomUUID(),directory=join(root,'works',id,'version-1'),workspace=join(directory,'result'),branch='tongxu/result',evidence=join(directory,'receipt-'+H1);
  const options={repositoryPath:f.source,executionWorkspace:execution,H:H1,previous:null,branch,workspace,evidence},spawn=childProcess.spawn;
  childProcess.spawn=((command:any,args:any,opts:any)=>{if(command==='/usr/bin/git'&&args.includes(workspace)&&args.includes('checkout'))throw Error('fixture_original_receipt_interruption');return spawn(command,args,opts);}) as typeof spawn;syncBuiltinESMExports();
  try{await assert.rejects(receiveWorkResult(options),/fixture_original_receipt_interruption/);}finally{childProcess.spawn=spawn;syncBuiltinESMExports();}
  const original={id:'original',plan:{workspace:execution,resourceRequests:['resource-original']},result:{status:'completed',completeCapture:true,H1}},latest={id:'latest',plan:{workspace:execution,resourceRequests:['resource-latest']},...(latestKind==='incomplete'?{}:{result:latestKind==='completed'?{status:'completed',completeCapture:true,H1:H2}:latestKind==='no_change'?{status:'no_change',completeCapture:true,H1:null}:{status:'active_or_unknown',completeCapture:false,H1:null}})};
  let rows:any[]=[original,latest],unsettled='',badReport='';const reports:string[]=[],resources:string[]=[];
  t.mock.method(QueueStore,'open',async()=>({issueImplementations:()=>({requests:()=>rows}),resources:()=>({settledOutcome:(id:string)=>{resources.push(id);return id!==unsettled;}}),close:()=>{}}));
  const controls={report:async(_source:string,id:string)=>{reports.push(id);if(id===badReport)throw Error('fixture_original_report_changed');return {};}};
  const catalog={entries:[{store:join(f.root,'explicit-queue-sample'),objects:f.source,target:branch}]},catalogPath=join(f.root,'catalog.json');await writeFile(catalogPath,canonical(catalog));
  const store=await ProjectWorkStore.open(root),at=new Date().toISOString();t.after(()=>store.close());store.create(scope,{id,conversationId:randomUUID(),issue:{number:1,title:'explicit receipt sample',body:'fixed',url:'https://github.com/fixture/project/issues/1',bodySha256:hash('fixed')},goal:'fixed',createdAt:at,updatedAt:at,revision:0,version:1,requestId:'original',stage:'waiting_return',problem:'fixture_original_receipt_interruption',source:'work',catalog:{path:catalogPath,sha256:hash(canonical(catalog))},delivery:{H:H1,previous:null,branch,workspace,status:'pending',problem:'fixture_original_receipt_interruption'},events:[]});
  const config={root,executor:{path:join(f.root,'unused.json'),sha256:'a'.repeat(64)},verification:{kind:'docker',client:'/usr/bin/unused-docker',endpoint:'unix:///unused.sock',image:'sha256:'+'a'.repeat(64),node:'/usr/bin/node'},owner:{ownerId:1,executorId:1,ghExecutable:'/usr/bin/unused-gh',ghSha256:'a'.repeat(64),executionKind:'fixture',maxObservationAgeMs:300000,maxGrantDurationMs:86400000,sharedAccountApproval:{decisionReference:{kind:'recorded_user_decision',sha256:'a'.repeat(64)}}}},path=join(f.root,'config.json');await writeFile(path,canonical(config));
  const work=await ProjectWork.open({path,sha256:hash(canonical(config))},async()=>{throw Error('must_not_read_issue');},async()=>{},async()=>controls as any);t.after(()=>work.drain());
  return {...f,work,id,H1,H2,workspace,branch,directory,evidence,reports,resources,state:()=>store.get(scope,id),setRows:(value:any[])=>{rows=value;},original,latest,setUnsettled:(value:string)=>{unsettled=value;},setBadReport:(value:string)=>{badReport=value;}};
}
for(const latest of ['no_change','incomplete','unknown'])for(const blocked of [false,true])test('pending receipt precedes explicit '+latest+' latest sample, original blocked='+blocked,async t=>{
  const f=await pendingWork(t,latest),intent=await readFile(join(f.evidence,'receipt-'+f.H1+'.json'));
  if(blocked)await writeFile(join(f.workspace,'external.txt'),'retain external work');
  if(blocked)await assert.rejects(f.work.receive(scope,f.id),/workspace_changed/);else if(latest==='no_change')assert.deepEqual(await f.work.receive(scope,f.id),{status:'no_change',newCommit:false});else await assert.rejects(f.work.receive(scope,f.id),/result_not_complete/);
  const d=f.state();assert.equal(d.delivery!.H,f.H1);assert.equal(d.delivery!.status,blocked?'pending':'received');assert.equal(d.stage,blocked||latest!=='no_change'?'waiting_return':'delivered');assert.equal(await git(f.source,['rev-parse',f.branch]),f.H1);if(!blocked)assert.equal(await git(f.workspace,['rev-parse','HEAD']),f.H1);
  const verifiedNoChange=!blocked&&latest==='no_change';
  assert.deepEqual(f.reports,verifiedNoChange?['original','latest']:['original']);assert.deepEqual(f.resources,verifiedNoChange?['resource-original','resource-latest']:['resource-original']);assert.deepEqual(await readFile(join(f.evidence,'receipt-'+f.H1+'.json')),intent);assert.equal(await exists(join(f.directory,'receipt-'+f.H2)),false);
});
for(const match of ['missing','ambiguous'])test('pending receipt refuses '+match+' original result sample',async t=>{
  const f=await pendingWork(t,'completed');f.setRows(match==='missing'?[f.latest]:[f.original,{...f.original,id:'other'},f.latest]);await assert.rejects(f.work.receive(scope,f.id),/pending_result_not_unique/);assert.equal(f.state().delivery!.H,f.H1);assert.equal(f.state().delivery!.status,'pending');assert.deepEqual(f.reports,[]);assert.equal(await exists(join(f.directory,'receipt-'+f.H2)),false);
});
for(const target of ['original','latest'])for(const gate of ['report','resources'])for(const latest of target==='latest'?['completed','no_change']:['completed'])test('pending receipt retains exact result at explicit '+target+' '+gate+' refusal ('+latest+')',async t=>{
  const f=await pendingWork(t,latest);if(gate==='report')f.setBadReport(target);else f.setUnsettled('resource-'+target);
  await assert.rejects(f.work.receive(scope,f.id),gate==='report'?/report_changed/:/resources_unresolved/);assert.equal(f.state().delivery!.H,f.H1);assert.equal(f.state().delivery!.status,target==='original'?'pending':'received');assert.equal(await exists(join(f.directory,'receipt-'+f.H2)),false);assert.equal(await git(f.source,['rev-parse',f.branch]),f.H1);
});
test('a canceled newest supplement leaves the earlier complete result eligible after its predecessor receipt',async t=>{
  const f=await pendingWork(t,'completed');
  f.setRows([f.original,f.latest,{id:'withdrawn',result:{status:'cancelled_unstarted'}}]);
  assert.equal((await f.work.receive(scope,f.id) as any).H,f.H2);
  assert.deepEqual(f.reports,['original','latest']);
  assert.deepEqual(f.resources,['resource-original','resource-latest']);
  assert.equal(f.state().delivery?.status,'received');
});
test('a failed latest receipt retains H2 pending with the truly received H1 predecessor',async t=>{
  const f=await pendingWork(t,'completed'),spawn=childProcess.spawn;
  childProcess.spawn=((command:any,args:any,opts:any)=>{if(command==='/usr/bin/git'&&args.includes(f.workspace)&&args.includes('merge'))throw Error('fixture_latest_receipt_interruption');return spawn(command,args,opts);}) as typeof spawn;syncBuiltinESMExports();
  try{await assert.rejects(f.work.receive(scope,f.id),/fixture_latest_receipt_interruption/);}finally{childProcess.spawn=spawn;syncBuiltinESMExports();}
  const d=f.state();assert.equal(d.delivery!.H,f.H2);assert.equal(d.delivery!.previous,f.H1);assert.equal(d.delivery!.status,'pending');assert.equal(d.stage,'waiting_return');assert.equal(d.events.filter(e=>e.kind==='result_received').length,1);assert.equal(await git(f.workspace,['rev-parse','HEAD']),f.H1);
  assert.equal((await f.work.receive(scope,f.id) as any).H,f.H2);assert.equal(f.state().delivery!.status,'received');assert.equal(await git(f.workspace,['rev-parse','HEAD']),f.H2);
});

// Synthetic preparation captures; no private project source or real model.
async function preparationCapture(t:any,kind:'complete'|'questions'|'unknown'|'version-mismatch'='complete',validationScript?:string,rawReport?:string){
  const f=await repository(t),{fixture}=await import('../w5/repair-fixture.js'),native=await fixture(t),{BoundedCodexSession,findingSchema}=await import('../../src/repair-native.js'),{workPreparationInstructionsV1,preparationToolSpecs}=await import('../../src/project-work-contract.js');
  const directory=join(f.root,'preparation');await mkdir(directory);
  const proposal={goal:'Set the selected value',acceptance:['value equals2'],allowedPaths:['code.mjs'],materialPaths:['code.mjs'],protectedPaths:[],validation:{description:'Independent fixed assertion',script:validationScript??"import assert from 'node:assert/strict';import{value}from './code.mjs';assert.equal(value,2);"},questions:kind==='questions'?['Synthetic old premise conflicts with the adopted result.']:[],report:'Explicit protocol fixture, not a real project result.'};
  const source={path:f.source,H:f.H,repository:'fixture/project'},input={kind:'project_work_engineering_preparation',source,issue:{number:1,body:'fixed',bodySha256:hash('fixed')},userGoal:'exact',files:[],...(kind==='version-mismatch'?{preparationVersion:2}:{})},bytes=canonical(input);await writeFile(join(directory,'input.json'),bytes);
  let code=await readFile(native.config.codexExecutable,'utf8');code=code.replace("if(stage==='tongxu_read_file'){",`if(stage==='tongxu_repository_file'){${kind==='questions'?`emit({method:'item/completed',params:{threadId:thread.id,turnId:current,completedAtMs:99,item:{id:current+'-question',type:'agentMessage',phase:'final_answer',delivery:'async',questions:[{title:'Synthetic old premise conflicts with the adopted result.',options:null}],text:'This is a synthetic question, not a final result.'}}});`:''}finish({candidateH:context.source.H,decision:'${kind==='questions'?'needs_owner':'confirmed'}',report:${rawReport===undefined?'JSON.stringify('+JSON.stringify(proposal)+')':JSON.stringify(rawReport)}});return;}if(stage==='tongxu_read_file'){`);
  code=code.replace("if(mode==='host-unavailable'&&turn===1)","if(context.kind==='project_work_engineering_preparation'){tool('tongxu_repository_file',{path:'code.mjs'});return;}if(mode==='host-unavailable'&&turn===1)");await writeFile(native.config.codexExecutable,code);
  const system=kind==='unknown'?workPreparationInstructionsV1+' unknown-version':workPreparationInstructionsV1,candidate={kind:'local-git' as const,repository:'local/project-work-preparation',pr:null,H:f.H,B:f.H,target:'preparation'};
  const session=await BoundedCodexSession.start({executable:native.config.codexExecutable,directory:join(directory,'native'),operation:directory,candidate,role:'verifier_fact',projectPreparation:true,system,inputManifestSha256:hash(bytes),scopeSource:'Synthetic preparation fixture',arrangementSource:'Read-only fixture; no permission',disabledMcpServers:[],allowedInstructionSources:[],timeoutMs:3000,executionKind:'fixture',beforeTurn:async()=>{},gate:{check:async()=>{},call:async()=>({success:true,contentItems:[{type:'inputText',text:'{}'}]})}});
  try{if(kind==='questions')await assert.rejects(session.turn(bytes,candidate,findingSchema),/non_terminal_agent_message/);else await session.turn(bytes,candidate,findingSchema);}finally{await session.close();}
  const start=(await readFile(join(directory,'native','stdin.ndjson'),'utf8')).trim().split('\n').map(x=>JSON.parse(x)).find(x=>x.method==='thread/start');assert.deepEqual(start.params.dynamicTools,preparationToolSpecs);
  return {...f,directory,source,proposal,trace:native.trace};
}
test('known V1 full capture retains detail, confirmation and start preflight after V2 prompt introduction',async t=>{
  const f=await preparationCapture(t),{readWorkProposal}=await import('../../src/project-work-preparation.js'),read=await readWorkProposal(f.directory,f.source),at=new Date().toISOString(),trace=await readFile(f.trace);
  assert.equal(read.ready,true);const draft={...openingDraft('prepared'),issue:{number:1,title:'Synthetic V1',body:'fixed',bodySha256:hash('fixed'),
    url:'https://github.com/fixture/project/issues/1'},goal:'exact',preparation:{directory:f.directory,H:f.H,repositoryPath:f.source.path,...read,observedAt:at}};
  const {id}=draft,store=await ProjectWorkStore.open(join(f.root,'saved-work'));t.after(()=>store.close());store.create(scope,draft);
  const owner={ownerId:1,executorId:1,ghExecutable:'/usr/bin/unused-gh',ghSha256:'a'.repeat(64),executionKind:'fixture',maxObservationAgeMs:300000,maxGrantDurationMs:86400000,sharedAccountApproval:{decisionReference:{kind:'recorded_user_decision',sha256:'a'.repeat(64)}}};
  const work=Object.assign(Object.create(ProjectWork.prototype),{store,active:new Map(),issueReviews:new Map(),explanations:new Map(),config:{owner,root:f.root},verify:async()=>{},readIssue:async()=>({...draft.issue,defaultHead:f.H}),save:(_scope:any,d:any)=>d,initializeQueue:async()=>{throw Error('synthetic_start_preflight_passed');},job:(_scope:any,_id:any,fn:any)=>fn({stop:false})});
  const detail=await work.detail(scope,id);assert.equal(detail.draft.preparation.proposalDigest,read.proposalDigest);
  const payload={version:1,proposalSha256:read.proposalDigest};assert.deepEqual((await work.confirmation(scope,id,payload)).allowedPaths,['code.mjs']);
  await assert.rejects(work.start(scope,id,payload),/synthetic_start_preflight_passed/);assert.deepEqual(await readFile(f.trace),trace);assert.equal(await exists(join(f.directory,'environment')),false);
});
for(const kind of ['unknown','version-mismatch'] as const)test('unknown or mismatched preparation instructions never adopt a plan: '+kind,async t=>{
  await assert.rejects(preparationCapture(t,kind),/preparation_version/);
});
test('ended rejected V1 questions are cold readable as unaccepted diagnostics with zero mutations or inputs',async t=>{
  const f=await preparationCapture(t,'questions'),{readWorkPreparationDiagnostic,readWorkProposal}=await import('../../src/project-work-preparation.js'),before=await readFile(join(f.directory,'native','stdout.ndjson')),trace=await readFile(f.trace);
  await assert.rejects(readWorkProposal(f.directory,f.source),/ENOENT|controlled/);
  const diagnostic=await readWorkPreparationDiagnostic(f.directory,f.source);assert.equal(diagnostic?.accepted,false);assert.deepEqual(diagnostic?.questions,f.proposal.questions);assert.equal((diagnostic as any).proposal,undefined);assert.equal((diagnostic as any).ready,undefined);assert.equal(await exists(join(f.directory,'native','completed.json')),false);
  const draft={...openingDraft(),id:'fixture',stage:'needs_input',version:1,problem:'controlled_result_not_final:non_terminal_agent_message',
    preparation:{directory:f.directory,repositoryPath:f.source.path,H:f.H,inputSha256:''}};
  const store=await ProjectWorkStore.open(join(f.root,'saved-work'));t.after(()=>store.close());store.create(scope,draft);
  const work=Object.assign(Object.create(ProjectWork.prototype),{store,active:new Map(),issueReviews:new Map(),explanations:new Map()});
  assert.deepEqual((await work.detail(scope,'fixture')).preparationDiagnostic,diagnostic);assert.deepEqual((await work.detail(scope,'fixture')).preparationDiagnostic,diagnostic);assert.deepEqual(await readFile(f.trace),trace);assert.deepEqual(await readFile(join(f.directory,'native','stdout.ndjson')),before);
  const bindingPath=join(f.directory,'native','binding.json'),original=await readFile(bindingPath),binding=JSON.parse(original.toString());await writeFile(bindingPath,canonical({...binding,role:'reviewer'}));assert.equal(await readWorkPreparationDiagnostic(f.directory,f.source),null);await writeFile(bindingPath,original);
  assert.equal(await readWorkPreparationDiagnostic(f.directory,{...f.source,H:'f'.repeat(40)}),null);await writeFile(bindingPath,canonical({...binding,turnIds:['wrong-original-turn']}));assert.equal(await readWorkPreparationDiagnostic(f.directory,f.source),null);await writeFile(bindingPath,original);
  await writeFile(join(f.directory,'native','stdout.ndjson'),Buffer.concat([before,Buffer.from('bad\n')]));assert.equal(await readWorkPreparationDiagnostic(f.directory,f.source),null);await writeFile(join(f.directory,'native','stdout.ndjson'),before);
  await rm(join(f.directory,'native','exit.json'));assert.equal(await readWorkPreparationDiagnostic(f.directory,f.source),null);
});
test('a changed project test can be proposed, while protected paths and the frozen verifier remain distinct',()=>{
  const base={goal:'Synchronize an adopted premise',acceptance:['new behavior'],allowedPaths:['code.mjs','test/existing.test.mjs'],materialPaths:['code.mjs','test/existing.test.mjs','AGENTS.md'],protectedPaths:['AGENTS.md'],validation:{description:'Independent frozen verification',script:'import assert from "node:assert/strict";assert.ok(true);'},questions:[],report:'Path control fixture only; it does not prove the test semantics.'};
  assert.deepEqual(parseWorkProposal(base).allowedPaths,base.allowedPaths);assert.throws(()=>parseWorkProposal({...base,protectedPaths:['AGENTS.md','test/existing.test.mjs']}),/proposal_invalid/);
});

test('selected Git view preserves only unchanged omitted links; all link changes and gitlinks are refused',async t=>{
 const f=await repository(t);await symlink('synthetic-never-read-target',join(f.source,'omitted-link'));await git(f.source,['add','omitted-link']);await git(f.source,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','synthetic link']);const H=await git(f.source,['rev-parse','HEAD']),workspace=join(f.root,'sparse'),operation=join(f.root,'index-operation');await mkdir(workspace);await mkdir(operation);await git(workspace,['init','--template=']);await git(workspace,['config','core.sparseCheckout','true']);await git(workspace,['config','core.sparseCheckoutCone','false']);await git(workspace,['config','index.sparse','false']);await mkdir(join(workspace,'.git/info'),{recursive:true});await writeFile(join(workspace,'.git/info/sparse-checkout'),'/code.mjs\n');await git(workspace,['fetch',f.source,H]);await git(workspace,['checkout','--detach','FETCH_HEAD']);
 const current=await tree(workspace,true),view={materialView:'selected_files' as const,materialPaths:['code.mjs']},index=await readFile(join(workspace,'.git/index')),object=await git(workspace,['rev-parse','HEAD:omitted-link']);assert.equal(await exists(join(workspace,'omitted-link')),false);
 await checkRepairIndex(workspace,operation,['code.mjs'],current,view);await assert.rejects(checkRepairIndex(workspace,operation,['code.mjs'],current),/unsupported/);await assert.rejects(checkRepairIndex(workspace,operation,['code.mjs'],current,{...view,materialPaths:['code.mjs','omitted-link']}),/unsupported/);
 for(const change of ['delete','object','mode','new','stage','gitlink'] as const){
  if(change==='delete')await git(workspace,['update-index','--force-remove','omitted-link']);
  if(change==='object'){await writeFile(join(f.root,'new-link-target'),'changed');const oid=await git(workspace,['hash-object','-w',join(f.root,'new-link-target')]);await git(workspace,['update-index','--cacheinfo','120000,'+oid+',omitted-link']);}
  if(change==='mode')await git(workspace,['update-index','--cacheinfo','100644,'+object+',omitted-link']);
  if(change==='new')await git(workspace,['update-index','--add','--cacheinfo','120000,'+object+',added-link']);
  if(change==='gitlink')await git(workspace,['update-index','--add','--cacheinfo','160000,'+H+',module']);
  if(change==='stage'){await git(workspace,['update-index','--force-remove','omitted-link']);childProcess.execFileSync('/usr/bin/git',['-C',workspace,'update-index','--index-info'],{input:'120000 '+object+' 1\tomitted-link\n'});}
  await assert.rejects(checkRepairIndex(workspace,operation,['code.mjs'],current,view),/unsupported|reconciliation/);await writeFile(join(workspace,'.git/index'),index);
 }
 await symlink('synthetic-never-read-target',join(workspace,'omitted-link'));await assert.rejects(tree(workspace,true),/unsafe_workspace_entry/);await assert.rejects(checkRepairIndex(workspace,operation,['code.mjs'],current,view),/unsupported/);await rm(join(workspace,'omitted-link'));assert.deepEqual(await readFile(join(workspace,'.git/index')),index);
});

test('fixed validation invocation explains ESM/cwd/no argv and narrowly refuses the two unsupported forms without execution',()=>{
 assert.deepEqual(workValidationInvocation('/fixed/node').argv,['/fixed/node','--input-type=module','--eval','<frozen validation.script>']);assert.equal(workValidationInvocation('/fixed/node').cwd,'/work');assert.equal(workValidationInvocation('/fixed/node').timeoutMs,30000);
 assert.equal(workValidationProblem("const fs=require('node:fs');"),'project_work_validation_esm_import_required');assert.equal(workValidationProblem("import assert from 'node:assert/strict';assert.equal(process.argv.length,3);"),'project_work_validation_no_script_arguments');assert.equal(workValidationProblem("const root=process.argv[2];"),'project_work_validation_no_script_arguments');
 assert.equal(workValidationProblem("import fs from 'node:fs';const root=process.cwd();"),null);assert.equal(workValidationProblem("// require('data'); process.argv[2]\nconst text='require process.argv';"),null);assert.equal(workValidationProblem("import{createRequire}from'node:module';const require=createRequire(import.meta.url);require('node:fs');"),null);
});

for(const script of ["const fs=require('node:fs');", "const root=process.argv[2];"])test('legacy complete proposal stays readable but known incompatible invocation cannot start: '+script,async t=>{
 const f=await preparationCapture(t,'complete',script),{readWorkProposal}=await import('../../src/project-work-preparation.js'),r=await readWorkProposal(f.directory,f.source),trace=await readFile(f.trace);assert.equal(r.ready,false);assert.ok(r.validationProblem);assert.equal(r.proposal.validation.script,script);assert.equal(r.proposalDigest,hash(canonical(f.proposal)));const d={version:1,stage:'prepared',stopRequested:false,issue:{number:1,body:'fixed',bodySha256:hash('fixed')},preparation:{directory:f.directory,repositoryPath:f.source.path,H:f.H,proposal:r.proposal}};
 const w=Object.assign(Object.create(ProjectWork.prototype),{store:{get:()=>structuredClone(d),issueReviewOwner:()=>undefined,issueProposalAssociation:()=>undefined,pendingIssueRevision:()=>undefined,matchingIssueProposals:()=>[]},active:new Map(),verify:async()=>{},readIssue:async()=>({...d.issue,defaultHead:f.H})});await assert.rejects(w.confirmation(scope,'fixture',{version:1,proposalSha256:r.proposalDigest}),/project_work_validation_/);assert.deepEqual(await readFile(f.trace),trace);
});

test('complete legacy bad inner JSON is retained as unaccepted data with exact hashes and no new input',async t=>{
 const raw=String.raw`{"validation":{"script":"const re=/\d/;"}}`,f=await preparationCapture(t,'complete',undefined,raw),{readWorkProposal}=await import('../../src/project-work-preparation.js');
 await assert.rejects(readWorkProposal(f.directory,f.source),/project_work_proposal_json_invalid/);
 const before=await readFile(f.trace),issue={number:1,bodySha256:hash('fixed')},prior={directory:f.directory,source:f.source,issue,goal:'exact'},read=await previousPreparationContext(prior,f.source,issue,'exact'),c=read.context as any;
 assert.equal(c.report,raw);assert.equal(c.accepted,false);assert.equal(c.errorCode,'project_work_proposal_json_invalid');assert.equal(c.reportSha256,hash(Buffer.from(raw)));assert.equal(c.inputSha256,hash(await readFile(join(f.directory,'input.json'))));assert.equal(c.captureSha256,hash(await readFile(join(f.directory,'native/completed.json'))));read.assertCurrent();
 for(const [p,source,changedIssue,goal] of [[{...prior,goal:'other'},f.source,issue,'exact'],[prior,{...f.source,H:'f'.repeat(40)},issue,'exact'],[prior,f.source,{...issue,bodySha256:hash('changed')},'exact'],[prior,f.source,issue,'changed']] as const){assert.equal((await previousPreparationContext(p,source,changedIssue,goal)).context?.omitted,'project_work_previous_source_changed');}
 const path=join(f.directory,'native/inputs.json'),saved=await readFile(path);await writeFile(path,'[]');assert.throws(read.assertCurrent,/previous_preparation_changed/);assert.equal((await previousPreparationContext(prior,f.source,issue,'exact')).context?.omitted,'project_work_previous_unavailable');await writeFile(path,saved);read.assertCurrent();
 assert.deepEqual(await readFile(f.trace),before);assert.equal((read as any).proposal,undefined);
});

for(const bytes of [65536,65537])test('previous report uses UTF8 bytes, no truncation at '+bytes,async t=>{
 const prefix=String.raw`{"bad":"\d`,remaining=bytes-Buffer.byteLength(prefix),raw=prefix+'中'.repeat(Math.floor(remaining/3))+'x'.repeat(remaining%3),f=await preparationCapture(t,'complete',undefined,raw),issue={number:1,bodySha256:hash('fixed')};
 assert.equal(Buffer.byteLength(raw),bytes);const r=await previousPreparationContext({directory:f.directory,source:f.source,issue,goal:'exact'},f.source,issue,'exact');if(bytes===65536)assert.equal((r.context as any).report,raw);else{assert.equal(r.context?.omitted,'project_work_previous_report_limit');assert.equal((r.context as any).report,undefined);}
});

test('preparation full input keeps the 512KiB UTF8 boundary after previous context',()=>{
 const base={previousPreparation:{report:''}},overhead=Buffer.byteLength(canonical(base)),remaining=512*1024-overhead,body='中'.repeat(Math.floor(remaining/3))+'x'.repeat(remaining%3);assert.equal(Buffer.byteLength(preparationInputBytes({previousPreparation:{report:body}})),512*1024);assert.throws(()=>preparationInputBytes({previousPreparation:{report:body+'中'}}),/preparation_input_limit/);
});

test('prior reader never accepts missing, partial or async question captures',async t=>{
 const f=await preparationCapture(t,'questions'),issue={number:1,bodySha256:hash('fixed')};assert.equal((await previousPreparationContext({directory:f.directory,source:f.source,issue,goal:'exact'},f.source,issue,'exact')).context?.omitted,'project_work_previous_unavailable');assert.equal((await previousPreparationContext({directory:join(f.root,'absent'),source:f.source,issue,goal:'exact'},f.source,issue,'exact')).context?.omitted,'project_work_previous_unavailable');
});

test('V1 to V4 prompt and input versions are exact, never inferred from a JSON-looking report',()=>{
 const H='a'.repeat(40),base={kind:'project_work_engineering_preparation',source:{H}};
 for(const [version,system] of [[1,workPreparationInstructionsV1],[2,workPreparationInstructionsV2],[3,workPreparationInstructionsV3],[4,workPreparationInstructions]] as const){const input={...base,...(version>1?{preparationVersion:version,validationEnvironment:{}}:{}),...(version>=3?{validationInvocation:{},materialBudgets:{}}:{})};assert.equal(workPreparationVersion(system,input,H),version);assert.throws(()=>workPreparationVersion(system,{...input,preparationVersion:version===4?3:4},H),/version_changed/);}
});

test('native ordinary preparation keeps the same output version without inventing a workflow adoption',()=>{
 const H='a'.repeat(40),base={kind:'project_work_engineering_preparation',source:{H},preparationVersion:4,
  validationEnvironment:{},validationInvocation:{},materialBudgets:{}};
 const native={...base,preparationExecution:'native_project'},instructions=nativePreparationInstructions();
 assert.equal(workPreparationVersion(workPreparationInstructions,base,H),4);
 assert.equal(workPreparationVersion(instructions,native,H),4);
 assert.throws(()=>workPreparationVersion(workPreparationInstructions,native,H),/version_unknown/);
 assert.throws(()=>workPreparationVersion(instructions,base,H),/version_unknown/);
 assert.deepEqual(JSON.parse(nativeProjectInput(instructions,canonical(native),'tongxu_project_preparation')),
  {rolePolicy:{source:'tongxu_project_preparation',text:instructions},taskAndEvidence:native});
 const project={...native,nativeProjectScope:true};
 const projectInstructions=nativePreparationInstructions(undefined,true);
 assert.equal(workPreparationVersion(projectInstructions,project,H),4);
 assert.throws(()=>workPreparationVersion(instructions,project,H),/version_unknown/);
 assert.throws(()=>workPreparationVersion(projectInstructions,native,H),/version_unknown/);
 const generatedFile={candidateH:H,decision:'confirmed',proposal:{
  goal:'Create the new report endpoint',acceptance:['Returns the sample report'],allowedPaths:[],
  materialPaths:['AGENTS.md'],protectedPaths:['AGENTS.md'],
  validation:{description:'Request the new sample URL',script:'import assert from "node:assert/strict";'},
  questions:[],report:'This change creates a new file in the assigned project checkout'
 }};
 assert.deepEqual(parseWorkPreparationOutput(generatedFile,H,true),generatedFile.proposal);
 assert.throws(()=>parseWorkPreparationOutput(generatedFile,H),/project_work_proposal_invalid/);
});

test('ordinary confirmation requires a plan and exchanged approval for frozen V5 work',async t=>{
 const root=await mkdtemp(join(tmpdir(),'tongxu-issue-admission-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const store=await ProjectWorkStore.open(root);t.after(()=>store.close());
 const workflowPrompt=(await readCodingWorkflowSource()).prompt('engineering_owner');
 const missing='Fixture Issue with no acceptance plan.';
 const planned=missing+'\n## 用户视角验收计划\n- Verify the expected result.';
 const id=randomUUID(),H='a'.repeat(40),proposal={
   goal:'Fixture',acceptance:['Exact result'],allowedPaths:['src/sample.js'],materialPaths:['src/sample.js'],
   protectedPaths:[],validation:{description:'Expected result',script:'fixture'},questions:[],report:'Fixture proposal'
 };
 const draft:ProjectWorkDraft={id,issue:{number:42,title:'Existing unassociated Issue',body:missing,bodySha256:hash(missing),
   url:'https://github.com/fixture/project/issues/42',defaultHead:H},conversationId:randomUUID(),goal:proposal.goal,
   createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),revision:0,version:1,requestId:randomUUID(),stage:'prepared',problem:null,events:[],
   preparation:{directory:root,H,repositoryPath:root,inputSha256:'fixture',proposal,workflowPrompt}};
 store.create(scope,draft);
 const work=Object.assign(Object.create(ProjectWork.prototype),{store,config:{root},active:new Map(),issueReviews:new Map(),
   verify:async()=>assert.fail('an unreviewed draft must not reach Owner preparation')}) as ProjectWork;
 const input={version:1,proposalSha256:hash(canonical(proposal))};
 await assert.rejects(work.confirmation(scope,id,input),/project_issue_review_acceptance_plan_required/);
 const current=store.get(scope,id);
 store.save(scope,{...current,issue:{...current.issue,body:planned,bodySha256:hash(planned)}},current.revision);
 await assert.rejects(work.confirmation(scope,id,input),/project_issue_review_approval_pending/);
 assert.equal(store.get(scope,id).stage,'prepared');
 assert.equal(store.get(scope,id).catalog,undefined);

 // The original HTTP confirmation can still route both stored V4 formats to
 // their registered request when a newer V5 work owns the same Issue review.
 store.save(scope,{...store.get(scope,id),issueReviewRequired:true},store.get(scope,id).revision);
 for(const obligation of [undefined,false]){
   const legacy={...current,id:randomUUID(),requestId:randomUUID(),issue:{...current.issue,body:planned,bodySha256:hash(planned)},
     catalog:{path:join(root,'previously-registered.json'),sha256:hash('fixture')},
     preparation:{...draft.preparation!,workflowPrompt:undefined,preparationVersion:4,...(obligation===false?{issueReviewRequired:false}:{})}};
   store.create(scope,legacy);
   assert.equal((await work.confirmation(scope,legacy.id,input)).alreadyAuthorized,true);
 }
 await assert.rejects(work.confirmation(scope,id,input),/project_issue_review_approval_pending/);
});

test('ordinary Issue review recognizes authored acceptance plan headings and rejects missing plans',async()=>{
  assert.equal(hasIssueAcceptancePlan('## 用户视角验收计划\n- Verify the result.'),true);
  assert.equal(hasIssueAcceptancePlan('## 用户视角验收计划与关闭条件\n- Verify in the ordinary workbench.'),true);
  assert.equal(hasIssueAcceptancePlan('## 用户目标\n- Ship the result.'),false);
  assert.equal(hasIssueAcceptancePlan('## 用户视角验收计划与关闭条件\n'),false);
  assert.equal(hasIssueAcceptancePlan('## 用户视角验收计划与关闭条件\n\n## 后续\nUnrelated content.'),false);
  assert.equal(hasIssueAcceptancePlan('## 用户视角验收计划\n<!-- Only an invisible marker. -->\n## 后续\nUnrelated content.'),false);
  assert.equal(hasIssueAcceptancePlan('## 用户视角验收计划\n### 关键场景\n- Use the normal entry.'),true);
  const snapshot=process.env.TONGXU_TEST_ISSUE_123_SNAPSHOT;
  if(snapshot){
    const issue=JSON.parse(await readFile(snapshot,'utf8'));
    assert.equal(issue.number,123);
    assert.equal(hash(issue.body),'87f69d165746c30336a842803af8cc3706f01d2cc21473df57a34bc7087e0917');
    assert.equal(hasIssueAcceptancePlan(issue.body),true);
  }
});

test('same Git combination switches to the latest proved supplemental criteria and rejects stale active use',async t=>{
 const f=await openingFixture(t),draft=openingDraft('delivered'),H='a'.repeat(40),B='b'.repeat(40),H0='c'.repeat(40);
 const selection={...scope,repository:{...scope.repository,defaultBranch:'main',defaultHead:B}};
 const saved={...draft,preparation:{directory:f.root,repositoryPath:f.root,H:H0,inputSha256:hash('preparation')},
   delivery:{H,previous:null,branch:'fixture-result',workspace:f.root,status:'received' as const,problem:null}};
 f.store.create(selection,saved);
 const producer={id:draft.requestId,status:'completed',H1:H,tests:{passed:true,testPlanSha256:hash('old')}};
 const clarification={id:'supplement-'+randomUUID(),status:'no_change',H0:H,H1:null,coveringCandidate:H,tests:{passed:true,testPlanSha256:hash('new')},
   effectiveRequirements:{goal:'New limit applies',acceptance:['Check the actual limit'],requirementSha256:hash('updated criterion')}};
 const old={requests:[producer],reports:[producer]},current={requests:[producer,clarification],reports:[producer,clarification]};
 const oldInput=f.work.integrationInput(selection,saved,old),input=f.work.integrationInput(selection,saved,current);
 assert.equal(oldInput.H,input.H);
 assert.notEqual(f.work.integrationDirectory(saved,oldInput),f.work.integrationDirectory(saved,input));
 assert.deepEqual(input.criteria,{requestId:clarification.id,testPlanSha256:clarification.tests.testPlanSha256,requirements:clarification.effectiveRequirements});
 assert.equal(f.work.combinationIsCurrent(saved,current,oldInput),false);
 assert.equal(f.work.combinationIsCurrent(saved,current,input),true);
 assert.equal(f.work.integrationDirectory(saved,input),f.work.integrationDirectory(saved,f.work.integrationInput(selection,saved,structuredClone(current))));
 const oldDirectory=f.work.explanationDirectory(saved,'d'.repeat(40),oldInput);
 await mkdir(oldDirectory,{recursive:true,mode:0o700});
 await writeFile(join(oldDirectory,'request.json'),'old contents');
 Object.assign(f.work,{explanations:new Map(),implementationState:async()=>current});
 await assert.rejects(f.work.explain(selection,saved.id,{H:'d'.repeat(40),B,target:'main'}),/project_delivery_explanation_candidate_changed/);
 assert.equal(await readFile(join(oldDirectory,'request.json'),'utf8'),'old contents');
});

for(const operation of ['delete','rename'] as const)test('a proved '+operation+' of a project seed is usable in the next supplement',async t=>{
 const repo=await mkdtemp(join(tmpdir(),'tongxu-supplement-seeds-'));t.after(()=>rm(repo,{recursive:true,force:true}));
 await git(repo,['init']);
 const commit=async()=>{await git(repo,['add','-A']);await git(repo,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m',operation]);return git(repo,['rev-parse','HEAD']);};
 await writeFile(join(repo,'old.mjs'),'original');await writeFile(join(repo,'entry.mjs'),'surviving');
 const before=await commit();
 if(operation==='rename')await git(repo,['mv','old.mjs','renamed.mjs']);
 else await git(repo,['rm','old.mjs']);
 const after=await commit();
 const controls=Object.create(IssueImplementationControls.prototype);
 const entry={repository:'fixture/project',materialPaths:['old.mjs','entry.mjs']};
 const source={path:repo,H:after};
 assert.deepEqual(await controls.supplementMaterial(entry,source,[{before,after}]),['entry.mjs']);
 await assert.rejects(controls.supplementMaterial(entry,source,[]),/project_material_missing/);
 await assert.rejects(controls.supplementMaterial({...entry,materialPaths:[...entry.materialPaths,'never-tracked']},source,[{before,after}]),/project_material_missing/);
 assert.deepEqual(entry.materialPaths,['old.mjs','entry.mjs']);
});

test('the project default upgrade leaves prepared and already saved work pinned',async t=>{
 const f=await openingFixture(t),template=openingDraft();
 let active=firstCodingWorkflowRevision;
 f.work.workflowRevision=()=>active;
 const first=await f.work.create(scope,{...openingRequest(template),newWork:true});
 assert.equal(first.workflowRevision,firstCodingWorkflowRevision);
 const frozen=(await readCodingWorkflowSource()).prompt('engineering_owner');
 const prepared={...openingDraft('prepared'),workflowRevision:firstCodingWorkflowRevision,preparation:{
   directory:f.root,H:'a'.repeat(40),repositoryPath:f.root,inputSha256:hash('fixed original'),workflowPrompt:frozen}};
 f.store.create(scope,prepared);
 active='2'.repeat(40);
 const next=await f.work.create(scope,{...openingRequest(template),newWork:true});
 assert.equal(next.workflowRevision,active);
 assert.equal(f.work.workWorkflow(f.store.get(scope,first.id)),firstCodingWorkflowRevision);
 assert.equal(f.work.workWorkflow(f.store.get(scope,prepared.id)),frozen.revision);
 assert.deepEqual(f.store.get(scope,prepared.id).preparation?.workflowPrompt,frozen);
 assert.equal(f.work.workWorkflow(next),active);
});

test('direct formal currentness rejects old criteria only when both original and adopted receipts are proved',async t=>{
 const f=await openingFixture(t),draft=openingDraft('delivered'),H='a'.repeat(40),H0='c'.repeat(40),B=H0;
 const source='A',saved:ProjectWorkDraft={...draft,source,preparation:{directory:f.root,repositoryPath:f.root,H:H0,inputSha256:hash('preparation')},
   delivery:{H,previous:null,branch:'result',workspace:f.root,status:'received',problem:null}};
 f.store.create(scope,saved);
 const candidate={repository:scope.repository.fullName,H,B,target:'selected-release',pr:1,requirementsSha256:hash('scope')};
 const requirements={goal:'Prior requirements',acceptance:['Original test'],requirementSha256:draft.issue.bodySha256};
 const criteria={requestId:draft.requestId,requirements,testPlanSha256:hash('P0')};
 const original={id:draft.requestId,status:'completed',H1:H,tests:{passed:true},formalCriteria:criteria};
 const next={id:'supplement-'+randomUUID(),status:'no_change',H0:H,H1:null,coveringCandidate:H,tests:{passed:true},
   formalCriteria:{requestId:'next',requirements:{...requirements,requirementSha256:hash('new requirement')},testPlanSha256:hash('P1')}};
 const adopted={...next,formalCriteria:{...next.formalCriteria,requestId:next.id}};
 let requests:Array<typeof original|typeof adopted>=[original],reports=requests,revision=0;
 const target={source,requestId:draft.requestId,task:randomUUID(),operation:randomUUID()};
 f.work.controls=async()=>({matchesOriginalTarget:async (original:typeof target)=>canonical(original)===canonical(target),formalCriteriaCheckpoint:()=>{
   const at=revision;
   return ()=>{if(at!==revision)throw new Error('formal_original_project_work_changed');};
 }});
 f.work.implementationState=async()=>({requests,reports});
 const work={id:draft.id,account:scope.account.id,repository:scope.repository.id,nodeId:scope.repository.nodeId,target};
 const binding=await f.work.formalReviewBinding({draft:saved,resultStatus:{current:true},formalCriteria:criteria},candidate);
 assert.equal(binding.kind,'direct');
 assert.deepEqual(await f.work.recoverFormalCombination(scope,work,candidate,draft.issue,criteria.testPlanSha256),binding);
 const effect=await f.work.checkFormalCombination(scope,binding);effect();
 requests=[original,adopted];
 reports=requests;revision++;
 assert.throws(effect,/formal_original_project_work_changed/);
 await assert.rejects(f.work.checkFormalCombination(scope,binding),(err:unknown)=>{
   assert.ok(err instanceof FormalWorkCriteriaChanged);assert.deepEqual(err.evidence.currentCriteria,adopted.formalCriteria);return true;
 });
 const fresh=await f.work.formalReviewBinding({draft:saved,resultStatus:{current:true},formalCriteria:adopted.formalCriteria},candidate);
 (await f.work.checkFormalCombination(scope,fresh))();
 assert.equal(await f.work.formalReviewBinding({draft:saved,resultStatus:{current:true}},candidate),null);
 reports=[adopted];
 await assert.rejects(f.work.checkFormalCombination(scope,binding),{message:'formal_original_project_work_changed'});
});

test('joint evidence credits the actual formal adoption and the separate ordinary adoption',()=>{
 const target=(work:string)=>({source:work,requestId:work+'-original',task:work+'-task',operation:work+'-operation'});
 const group={id:'joint',text:'The shared scenario',anchor:'A-receipt',members:['A','B'].map(source=>({id:source+'-receipt',target:target(source)}))};
 const executor={kind:'docker' as const,client:'/fixture/docker',endpoint:'unix:///fixture.sock',image:'sha256:'+hash('image'),node:'/fixture/node'};
 const result=(source:string)=>({source,root:target(source).requestId,H:hash(source).slice(0,40),originalHead:'a'.repeat(40),authorityHead:'b'.repeat(40),
   workspace:'/fixture/'+source,store:'/fixture/queue',requestId:source+'-ordinary',testPlanSha256:hash(source+'-ordinary-plan'),
   planSha256:hash(source+'-execution-plan'),executor,dependencyDirectory:undefined});
 const formalAdoption={operation:'A-formal-repair',round:2,requirementSha256:hash('A-adopted-change'),reviewRun:hash('A-review'),testPlanSha256:hash('A-formal-test')};
 const validation={testPlanSha256:hash('joint-verification'),passed:true,tools:[{id:'shared-acceptance',status:'completed',successfulExit:true}]};
 const evidence=sharedCombinationEvidence({group,decisionSha256:hash('joint-requirement'),reviewRun:hash('joint-review'),validation,
   members:[{workId:'A',version:1,issueBodySha256:hash('A-issue'),result:{...result('A'),formalAdoption}},
     {workId:'B',version:1,issueBodySha256:hash('B-issue'),result:result('B')}]});
 assert.deepEqual(evidence.members.map(member=>'formalAdoption' in member?
   [undefined,member.originalAuthorityRequest,member.formalAdoption]:[member.adoptedRequest,undefined,undefined]),
   [[undefined,'A-ordinary',formalAdoption],['B-ordinary',undefined,undefined]]);
 assert.deepEqual(evidence.validation,validation);
});

test('only the exact registered published supplement can recheck its received predecessor',async t=>{
 const draft=openingDraft('delivered'),f=await openingFixture(t,async()=>draft.issue);
 const source='work-A',H='a'.repeat(40),H0='b'.repeat(40),H2='c'.repeat(40);
 const target={source,requestId:draft.requestId,task:randomUUID(),operation:randomUUID()};
 const ended={operation:randomUUID(),round:2,H:H2,sessionId:randomUUID(),report:{},
   published:{previousH:'d'.repeat(40),workspace:f.root,reviewOperation:randomUUID(),reviewMaterialSha256:hash('review'),
     requirementsSha256:hash('requirements'),publicationSha256:hash('publication'),fixSha256:hash('fix'),
     testPlans:[],protectedPaths:[],image:'sha256:'+hash('image'),contract:'fixture',revisions:[],
     ancestors:[{operation:randomUUID(),round:1,previousH:H,H:'d'.repeat(40),publicationSha256:hash('prior publication'),fixSha256:hash('prior fix')}]}};
 const saved={...draft,source,preparation:{directory:f.root,repositoryPath:f.root,H:H0,inputSha256:hash('preparation')},
   delivery:{H,previous:null,branch:'received',workspace:f.root,status:'received' as const,problem:null}};
 f.store.create(scope,saved);
 const check:PublishedSupplementCheck={target,requestId:'supplement-'+randomUUID(),text:'exact received supplement',ended};
 const root={...target,id:target.requestId,stopped:false,logicalOwner:target.task,result:{status:'completed',H1:H0,completeCapture:true}};
 const parent={...root,id:'supplement-'+randomUUID(),operation:randomUUID(),result:{...root.result,H1:H}};
 const pending={...parent,id:check.requestId,phase:'prepared',operation:randomUUID(),result:null};
 const request={continuation:{originalTarget:target,logicalOwner:root.task,supplement:{id:check.requestId,text:check.text},
     amendment:{},endedRepair:ended,predecessor:{requestId:parent.id,operation:parent.operation,resultSha256:hash(canonical(parent.result)),H1:H}},
   workspaceRequest:{candidate:{H:H2},objects:ended.published.workspace}};
 const family=[root,parent,pending];
 const records={requests:()=>family,state:(_source:string,id:string)=>family.find(row=>row.id===id),original:(_source:string,id:string)=>{
   if(id!==pending.id)throw new Error('formal_original_project_work_changed');return request;
 }};
 t.mock.method(QueueStore,'open',async()=>({issueImplementations:()=>records,close:()=>{}}));
 let revision=0;
 const controls=Object.assign(Object.create(IssueImplementationControls.prototype),{entries:[{id:source,store:f.root}],generated:new Map([[source,{}]]),retired:new Set(),
   formalCriteriaCheckpoint:()=>{const at=revision;return ()=>{if(revision!==at)throw new Error('formal_original_project_work_changed');};}});
 const criteria={requestId:parent.id,testPlanSha256:hash('current receipt plan'),
   requirements:{goal:'Current adopted goal',acceptance:['registered test'],requirementSha256:hash('adopted requirement')}};
 const binding={workId:saved.id,version:saved.version,issueBodySha256:saved.issue.bodySha256,H,kind:'direct' as const,criteria,
   source:{repository:scope.repository.fullName,H0,H,B:H0,target:'main'}};
 const report={...parent.result,id:parent.id,tests:{passed:true},formalCriteria:criteria};
 let reports=[report];
 f.work.controls=async()=>controls;
 f.work.implementationState=async()=>({requests:family.map(row=>({id:row.id,H1:row.result?.H1??null,status:row.result?.status??null})),reports});
 const verify=(input:PublishedSupplementCheck=check)=>f.work.checkFormalCombination(scope,binding,false,input);
 const denied=/formal_original_project_work_changed/;
 const stillCurrent=await verify();stillCurrent();
 assert.equal(f.work.resultStatus(saved,await f.work.implementationState()).current,false);
 await assert.rejects(f.work.checkFormalCombination(scope,binding),denied);
 pending.phase='registered';
 (await verify())();
 pending.phase='prepared';
 await assert.rejects(verify({...check,text:'different original'}),denied);
 await assert.rejects(verify({...check,requestId:'supplement-'+randomUUID()}),denied);
 await assert.rejects(verify({...check,ended:{...ended,published:{...ended.published,reviewOperation:randomUUID()}}}),denied);
 pending.phase='active_or_unknown';revision++;
 assert.throws(stillCurrent,denied);
 await assert.rejects(verify(),denied);
 await assert.rejects(verify({...check,liveOperation:randomUUID()}),denied);
 (await verify({...check,liveOperation:pending.operation}))();
 pending.phase='prepared';
 pending.stopped=true;
 await assert.rejects(verify(),denied);
 pending.stopped=false;
 family.push({...pending,id:'different-follow-up'});
 await assert.rejects(verify(),denied);
 family.pop();
 reports=[];
 await assert.rejects(verify(),denied);
 reports=[report];
 parent.result.completeCapture=false;
 await assert.rejects(verify(),denied);
});

test('explicit new work on a published old Issue prepares with the currently adopted compatible package',async t=>{
 const gitFixture=await repository(t),issueBase=openingDraft().issue,issueId=777,at=new Date().toISOString();
 const live={...issueBase,defaultHead:gitFixture.H,defaultBranch:'main',githubIssue:{id:issueId,createdAt:at,authorId:1}};
 const f=await openingFixture(t,async()=>live);
 const first=firstCodingWorkflowRevision,next='2'.repeat(40),oldPackage=await readCodingWorkflowRevision(first);
 const packages=join(f.root,'packages'),file='zh/prompts/engineering_owner.md';
 await cp(new URL('../../../workflow-candidates/'+first,import.meta.url),join(packages,next),{recursive:true});
 await writeFile(join(packages,next,file),oldPackage.prompt('engineering_owner').parts[0]!.text+'\nCompatible next project rules.\n');
 const hashes=await Promise.all(oldPackage.sources.map(async item=>[item.path,hash(await readFile(join(packages,next,item.path)))]));
 await writeFile(join(packages,'releases.json'),canonical({[next]:hash(canonical(hashes))}));
 const nextPrompt=(await readCodingWorkflowRevision(next,packages)).prompt('engineering_owner');
 const owner={ownerId:1,executorId:1,ghExecutable:'/usr/bin/unused-gh',ghSha256:'a'.repeat(64),executionKind:'fixture',maxObservationAgeMs:300000,maxGrantDurationMs:86400000,sharedAccountApproval:{decisionReference:{kind:'recorded_user_decision',sha256:'a'.repeat(64)}}};
 Object.assign(f.work,{workflowRevision:()=>next,readWorkflow:(revision:string)=>readCodingWorkflowRevision(revision,packages),config:{root:f.root,owner},
   executor:async()=>{throw new Error('fixture_stop_before_model_input');}});
 f.store.setSettings(scope,{repositoryPath:gitFixture.source,verified:true,problem:null});
 const association={proposalId:randomUUID(),issueId,number:live.number,url:live.url,authorId:1,createdAt:at,observedBodySha256:hash(live.body),
   proposalHead:gitFixture.H,proposalBodySha256:hash(live.body),originalGoalSha256:hash('old goal'),
   workflowRevision:first,authorSession:'old-author',plannerSession:'old-planner'};
 f.store.associateIssueProposal(scope,association,false);
 const old={...openingDraft('prepared'),issue:live,workflowRevision:first,preparation:{directory:f.root,repositoryPath:gitFixture.source,H:gitFixture.H,
   inputSha256:hash('old capture'),workflowPrompt:oldPackage.prompt('engineering_owner')}};
 f.store.create(scope,old);
 assert.equal((await f.work.create(scope,openingRequest(old))).id,old.id);
 const fresh=await f.work.create(scope,{...openingRequest(old),newWork:true});
 assert.equal(fresh.workflowRevision,next);assert.notEqual(fresh.id,old.id);
 await f.work.prepare(scope,fresh.id,{goal:fresh.goal});
 await f.work.active.get(fresh.id)?.promise;
 const prepared=f.store.get(scope,fresh.id);
 assert.equal(prepared.problem,'fixture_stop_before_model_input');
 assert.deepEqual(prepared.preparation?.workflowPrompt,nextPrompt);
 assert.deepEqual(f.store.get(scope,old.id).preparation?.workflowPrompt,old.preparation.workflowPrompt);
 assert.deepEqual(f.store.issueProposalAssociation(scope,live.number),association);
});

test('project file names keep Unicode paths within the same protection boundaries',()=>{
  assert.equal(projectFilePath('资料/报表 说明.md'),true);
  for(const path of ['../越界','资料/.git/config','资料/.GiT/HEAD','资料//空白','资料/../越界','资料/\u0000','资料/恶意\n脚本','资料/node_modules/a.js','资料/末尾空格 '])
    assert.equal(projectFilePath(path),false,path);
  const scope={protectedPaths:['文档/Résumé']};
  assert.equal(projectPathWritable(scope,'文档/Re\u0301sume\u0301/test.js'),false);
  assert.equal(projectPathWritable(scope,'文档/说明.md'),true);
});

test('Node discovery counts file-named assertions and rejects empty, skipped and todo files',async t=>{
  const {projectNodeTestScript}=await import('../../src/project-node-tests.js');
  const cwd=await mkdtemp(join(tmpdir(),'node-discovery-'));
  t.after(()=>rm(cwd,{recursive:true,force:true}));
  const name='example.test.mjs';
  for(const [body,expected] of [
    ["test(import.meta.filename,()=>assert.equal(2+2,4))",0],
    ["test('example.test.mjs',()=>assert.equal(2+2,4))",0],
    ["test('example.test.mjs',()=>assert.fail())",1],
    ["test.skip('skip',()=>{})",1],["test.todo('todo')",1],['',1]
  ] as const){
    await writeFile(join(cwd,name),"import test from 'node:test';import assert from 'node:assert/strict';\n"+body);
    const result=childProcess.spawnSync(process.execPath,['--input-type=module','-e',projectNodeTestScript],{cwd,encoding:'utf8',env:{...process.env,NODE_TEST_CONTEXT:undefined}});
    assert.equal(result.status,expected,body+result.stdout+result.stderr);
  }
});

test('both members read the current shared validation without a verification or a delivery',async t=>{
 const {ProjectChat}=await import('../../src/project-chat.js');
 const group={id:'receipt',members:[{id:'A'},{id:'B'}]};
 let current:any=null,checks=0,unavailable=false;
 t.mock.method(ProjectChat,'observeSharedSupplementMember',()=>group);
 t.mock.method(ProjectChat,'sharedCombinationCheckpoint',()=>()=>{checks++});
 const work=Object.assign(Object.create(ProjectWork.prototype),{
   sharedSource:{root:'fixture'},sharedSupplementPlanning:async()=>({decision:{group}}),
   sharedMembers:async()=>group.members,sharedSupplementCombination:async(...args:unknown[])=>{
     assert.equal(args.length,3);assert.equal(args[2],group.members);return current;
   },checkSharedVerificationSource:async()=>{if(unavailable)throw Error('github_connection_unavailable');}
 });
 const scope={repository:{defaultHead:'new-base',defaultBranch:'main'}};
 for(const member of group.members){
   current=null;
   assert.deepEqual(await work.sharedMemberValidation(scope,group.id,member.id),{state:'not_started',B:'new-base',target:'main'});
   current={state:'failed',H:'failed-current',privateLog:'never exposed'};
   assert.deepEqual(await work.sharedMemberValidation(scope,group.id,member.id),{state:'failed',H:'failed-current',B:'new-base',target:'main'});
 }
 assert.equal(checks,4);
 current=null;unavailable=true;
 await assert.rejects(work.sharedMemberValidation(scope,group.id,'A'),/github_connection_unavailable/);
 await assert.rejects(work.sharedMemberValidation(scope,group.id,'C'),/binding_changed/);
 await assert.rejects(work.sharedMemberValidation(scope,'foreign','B'),/binding_changed/);
});

for(const passed of [false,true])test('shared history verifies the original Git tree and test receipt after a member moves, passed='+passed,async t=>{
 const {ProjectChat}=await import('../../src/project-chat.js');
 const f=await repository(t),docker=await dockerProtocolFixture(t),image=(await docker.read()).image;
 await git(f.source,['rm','--','unrelated.bin']);
 const commit=async(name:string)=>{
   await writeFile(join(f.source,name),name);
   await git(f.source,['add','--',name]);
   await git(f.source,['-c','user.name=fixture','-c','user.email=f@local','commit','-m',name]);
   return git(f.source,['rev-parse','HEAD']);
 };
 const B=await commit('base.txt'),a=await commit('a.txt');
 await git(f.source,['checkout','--detach',B]);
 const b=await commit('b.txt'),dependencyDirectory=join(f.root,'node_modules');
 await mkdir(dependencyDirectory);
 const targets=[a,b].map((H,i)=>({id:randomUUID(),target:{source:'source-'+i,requestId:randomUUID()},H}));
 const group={id:randomUUID(),anchor:targets[0]!.id,members:targets.map(({H,...member})=>member)};
 const decision={group,inputSha256:hash('shared'),reviewRun:hash('joint review'),requirement:'both changes',acceptance:['both files'],
   validation:{script:"import fs from 'node:fs';for(const p of ['a.txt','b.txt'])if(!fs.existsSync(p))process.exit(7);process.exit("+(passed?0:1)+")"}};
 const members=targets.map(({H,target})=>({source:target.source,root:target.requestId,originalHead:B,authorityHead:H,H,
   executor:docker.config,dependencyDirectory,workspace:f.source}));
 const drafts=targets.map(({target,H},i)=>({...target,id:randomUUID(),version:1,projectDevelopment:true,stopRequested:false,
   preparation:{repositoryPath:f.source,H:B},issue:{bodySha256:hash('issue '+i)},delivery:{status:'received',H}}));
 const active={...scope,repository:{...scope.repository,defaultHead:B,defaultBranch:'main'}};
 t.mock.method(ProjectChat,'sharedCombinationCheckpoint',()=>()=>{});
 const store:any={list:()=>drafts,get:(_:unknown,id:string)=>drafts.find(d=>d.id===id),deliveryCheckpoint:()=>()=>{}};
 const work=Object.assign(Object.create(ProjectWork.prototype),{store,config:{root:f.root},sharedSource:{root:f.root},accepting:true,
   sharedSupplementPlanning:async()=>({decision,verification:{imageId:image}}),explanations:new Map(),
   explanationDirectory:()=>f.root,readExplanation:async()=>null,coveredMembers:()=>assert.fail('must not authorize current members')});
 const inputs=work.sharedIntegrationInputs(active,decision,members);
 await mkdir(inputs.directory,{recursive:true,mode:0o700});await writeFile(inputs.testPlan,inputs.bytes);
 const combo=await sharedWorkIntegration(inputs.directory,inputs.binding,f.source,members,async()=>{});
 const project:Parameters<typeof validateWorkIntegration>[2]={projectFiles:true,
   sourceCandidate:{kind:'github-pr',repository:scope.repository.fullName,pr:1,H:b,B,target:'main'},
   materialPaths:[],protectedPaths:[],contract:'Fixture registration',testPlan:inputs.testPlan,testPlanSha256:inputs.testPlanSha256,
   dependencyHash:await dependencyDigest(dependencyDirectory),generatedDirectories:['dist']};
 const result=await validateWorkIntegration(combo.directory,combo.input,project,async()=>{},async()=>({}),image);
 assert.equal(result.state,passed?'tested':'failed');
 const binding=work.sharedReviewBinding(decision,members,inputs,result);
 store.sharedIntegrations=()=>[binding];
 const prior=(await docker.read()).calls;
 drafts[0]!.stopRequested=true;drafts[0]!.delivery.H=await commit('later.txt');
 assert.throws(()=>work.sharedIntegrationInputs(active,decision,members),/member_pending/);
 assert.equal(await work.sharedDelivery(active,group.id,undefined,drafts[1]!.id,true),null);
 if(passed){
   drafts[0]!.stopRequested=false;
   const next=structuredClone(binding);
   next.H='c'.repeat(40);
   next.shared.members[0].result.authorityHead=drafts[0]!.delivery.H;
   store.sharedIntegrations=()=>[binding,next];
   assert.equal(work.sharedReference(active,group.id,undefined,drafts[1]!.id,true),next);
   store.sharedIntegrations=()=>[binding];
 }
 assert.equal(work.sharedHistory(active,group.id,drafts[1]!.id)[0].passed,passed);
 assert.deepEqual(work.sharedHistory(active,group.id,drafts[1]!.id,binding.H),[]);
 const read=()=>work.sharedDelivery(active,group.id,binding.H,drafts[1]!.id,true);
 const original=await read();
 assert.equal(original.applicability(),'changed');
 assert.equal(original.validation.state,result.state);
 assert.equal(original.validation.H,binding.H);
 await writeFile(join(combo.directory,'validation/receipt.json'),'{}');
 await assert.rejects(read,/binding_changed/);
 assert.deepEqual((await docker.read()).calls,prior);
});
