import test from 'node:test';
import type {AIProgram} from '../../src/ai-programs.js';
import assert from 'node:assert/strict';
import {cp,mkdir,readFile,mkdtemp,realpath,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {hash} from '../../src/snapshot.js';
import {captureCorrectionBootstrap} from '../../src/implementation-validation.js';
import {implementationOutputSchema} from '../../src/repair-native.js';
import {parseAIModels,requireModelChoice,codexModelList,inspectAIProvider,type AIProvider} from '../../src/ai-catalog.js';
import {AISettings,captureFormalReviewAI,withAIPreferences,currentAIChoice,currentAIPreferences,modelsForAIRole,participantWithAI} from '../../src/ai-settings.js';
import {capturedCodexModels,checkCodexSelected,codexTurnChoice,codexThreadChoice,recordedCodexTurnChoice,claudeChoiceArgs} from '../../src/ai-execution.js';
import {captureImplementationAI,parseImplementationAI,implementationChoice,openExternalImplementation,readExternalImplementation,readExternalImplementationRefusal} from '../../src/implementation-ai.js';
import {setup as receiverFixture} from '../w3/receiver-fixture.js';
import {formalFixture} from '../w5/formal-round-fixture.js';
import {FormalReviewControls,type FormalSource} from '../../src/formal-review-controls.js';
import {FormalReviews,type FormalDeliveryReference} from '../../src/formal-review-store.js';
import {ProjectWork} from '../../src/project-work.js';
import {ProjectChat} from '../../src/project-chat.js';
import {QueueStore} from '../../src/queue-store.js';
import {gitReadOnly,git} from '../../src/repair-workspace.js';
import {eventMaterialHash,interpretEventSource,type SourceRead} from '../../src/event-source.js';
import type {EventProfile} from '../../src/event-contract.js';
import {mergePayload} from '../../src/merge-contract.js';
import type {ReceiverPlan} from '../../src/receiver.js';
import {receiverMain} from '../../src/receiver-cli.js';
import {managedMergeAction,validateManagedMerge} from '../../src/managed-merge.js';
import {verify} from '../../src/verification.js';
import {readPacket} from '../../src/queue-evidence.js';
import {DatabaseSync} from 'node:sqlite';
import {MergeRecords} from '../../src/merge-store.js';
import {messageFixture} from '../w6/message-fixture.js';
import {messageAuthority} from '../w6/message-authority-fixture.js';
import {merge,reserve} from '../merge/formal-delivery-fixture.js';
import {canonical} from '../../src/comparison.js';
import {startWorkbench} from '../../src/workbench.js';
import {firstCodingWorkflowRevision,readCodingWorkflowRevision} from '../../src/coding-workflow-source.js';
import {randomUUID} from 'node:crypto';
import {codexCyberPolicyRefusal,readCodexCyberRefusal} from '../../src/repair-native.js';
import {probeAdditionalProgram,ExtraCliSession,hasAdditionalRouteOverride,kimiOriginalProviderFailure,parseAcpPrompt,readNativeAcpTurn} from '../../src/additional-cli.js';
import {agyClosedPendingPrompt,agyClosedPromptTerminal,agyCommandPermission,agyPermissionTimedOut,verifyAgyPermissionReplies} from '../../src/agy-permissions.js';
import {additionalFixture} from './additional-cli-fixture.js';
import {captureWorkBilling} from '../../src/project-work-current.js';
import {openNativeClaudeProject,readNativeClaudeProject} from '../../src/live-claude-project.js';

const scope=(id=1)=>({account:{id:7},repository:{id,nodeId:'R_'+id,fullName:'fixture/project-'+id}});
test('Claude native discovery survives missing legacy flags and reports account separately from dispatch',async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'tongxu-claude-native-catalog-')));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const exe=join(root,'claude'),trace=join(root,'trace.ndjson');
  await writeFile(exe,`#!${process.execPath}
import fs from 'node:fs';
const args=process.argv.slice(2);
if(args[0]==='--version')console.log('2.1.331 (Claude Code)');
else if(args[0]==='--help')console.log('--input-format --output-format --replay-user-messages --session-id --json-schema');
else if(args[0]==='auth')console.log(JSON.stringify({loggedIn:true,authMethod:'api_key',apiProvider:'firstParty'}));
else{
  const input=JSON.parse(fs.readFileSync(0,'utf8'));
  fs.appendFileSync(${JSON.stringify(trace)},JSON.stringify({args,input})+'\\n');
  if(input.type!=='control_request'||input.request.subtype!=='initialize')process.exit(1);
  console.log(JSON.stringify({type:'control_response',response:{subtype:'success',request_id:input.request_id,response:
    {session_state:'idle',claude_code_version:'2.1.331',current_permission_mode:'default',commands:['native-command'],
     models:[{value:'sonnet',displayName:'Sonnet'}]}}}));
}
`,{mode:0o700});
  const observation=await inspectAIProvider('claude',exe,join(root,'catalog'));
  assert.equal(observation.available,true,JSON.stringify(observation));
  assert.equal(observation.capabilities.nativeProject,true);
  assert.equal(observation.capabilities.readonlyMessages,false);
  assert.equal(observation.capabilities.receptionReports,false);
  assert.equal(observation.authentication,'existing_account');
  const settings=await AISettings.open({root:join(root,'settings'),configured:[{tool:'claude',path:exe}],disabledMcpServers:[]},
    async(tool,path,directory)=>({...observation,tool,path,evidence:directory,id:hash(path),available:path===exe}));
  try{
    await settings.scan(scope());
    const seen=settings.state(scope()).catalog.find(p=>p.path===exe)!;
    assert.equal(seen.implementationProblem,'project_work_billing_route_unverified');
    await assert.rejects(settings.change(scope(),{revision:0,role:'implementer',choice:{providerId:seen.id,model:'sonnet',effort:null}}),
      /project_work_billing_route_unverified/);
    assert.equal(settings.snapshot(scope()).roles.implementer,undefined);
  }finally{await settings.close();}
  assert.deepEqual(observation.models.map(model=>model.id),['sonnet']);
  const inputs=(await readFile(trace,'utf8')).trim().split('\n').map(line=>JSON.parse(line));
  assert.equal(inputs.length,1);
  assert.equal(inputs[0].input.type,'control_request');
  assert.ok(!inputs[0].args.includes('--tools'));
});
for(const scenario of ['empty-native','invalid-legacy'] as const)test('Claude catalogue preserves the healthy execution profile: '+scenario,async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'tongxu-claude-profile-catalog-')));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const exe=join(root,'claude'),nativeHealthy=scenario==='invalid-legacy';
  const help='--safe-mode --setting-sources --tools --permission-mode --strict-mcp-config --mcp-config --no-chrome --no-session-persistence --disable-slash-commands --output-format --verbose --system-prompt --input-format --replay-user-messages --session-id --json-schema';
  await writeFile(exe,`#!${process.execPath}
import fs from 'node:fs';
const args=process.argv.slice(2), legacy=args.includes('--safe-mode');
if(args[0]==='--version')console.log('2.1.331 (Claude Code)');
else if(args[0]==='--help')console.log(${JSON.stringify(help)});
else if(args[0]==='auth')console.log(JSON.stringify({loggedIn:true,authMethod:'claude.ai',apiProvider:'firstParty',subscriptionType:'max'}));
else{
  const input=JSON.parse(fs.readFileSync(0,'utf8'));
  if(input.type!=='control_request'||input.request.subtype!=='initialize')process.exit(1);
  const model=legacy?${JSON.stringify(nativeHealthy?[{value:'invalid model'}]:[{value:'legacy-model'}])}:
    ${JSON.stringify(nativeHealthy?[{value:'native-model'}]:[])};
  console.log(JSON.stringify({type:'control_response',response:{subtype:'success',request_id:input.request_id,
    pending_permission_requests:[],pending_user_dialog_requests:[],response:{session_state:'idle',claude_code_version:'2.1.331',
    current_permission_mode:legacy?'dontAsk':'default',commands:[],fast_mode_state:'off',models:model}}}));
}
`,{mode:0o700});
  const result=await inspectAIProvider('claude',exe,join(root,'observation'));
  assert.equal(result.available,true,JSON.stringify(result));
  assert.equal(result.capabilities.nativeProject,nativeHealthy);
  assert.equal(result.capabilities.readonlyMessages,!nativeHealthy);
  assert.equal(result.capabilities.receptionReports,true);
  const role=nativeHealthy?'implementer':'issue_owner';
  assert.deepEqual(modelsForAIRole(result,role).map(model=>model.id),[nativeHealthy?'native-model':'legacy-model']);
});
test('Claude model choices stay with the runtime that observed them',()=>{
  const row=(id:string,supportedEffortLevels:string[])=>({value:id,supportedEffortLevels});
  const provider={
    tool:'claude',models:parseAIModels('claude',[row('native-only',[]),row('shared',['low','max'])]),
    legacyModels:parseAIModels('claude',[row('legacy-only',[]),row('shared',['low'])])
  } as AIProvider;
  assert.deepEqual(modelsForAIRole(provider,'issue_owner').map(model=>model.id),['legacy-only','shared']);
  assert.throws(()=>requireModelChoice(modelsForAIRole(provider,'acceptance'),{model:'native-only',effort:null}),/ai_model_no_longer_available/);
  assert.deepEqual(modelsForAIRole(provider,'implementer').map(model=>model.id),['native-only','shared']);
  assert.deepEqual(modelsForAIRole(provider,'receiver').map(model=>[model.id,model.efforts]),
    [['native-only',[]],['shared',['low','max']]]);
  const disjoint={...provider,capabilities:{...provider.capabilities,nativeProject:true},legacyModels:provider.legacyModels!.slice(0,1)};
  assert.deepEqual(modelsForAIRole(disjoint,'receiver'),provider.models);
  assert.deepEqual(modelsForAIRole({...disjoint,capabilities:{...disjoint.capabilities,nativeProject:false}},'receiver'),disjoint.legacyModels);
  assert.throws(()=>requireModelChoice(disjoint.legacyModels,{model:'native-only',effort:null}),/ai_model_no_longer_available/);
});
test('a cyber policy result requires the failed terminal of its original turn',()=>{
  const threadId='local-thread',turnId='local-turn',error={codexErrorInfo:'cyberPolicy',message:'The original provider refusal.'};
  const terminal={method:'turn/completed',params:{threadId,turn:{id:turnId,status:'failed'}}};
  const notice={method:'error',params:{threadId,turnId,willRetry:false,error}};
  assert.deepEqual(codexCyberPolicyRefusal(terminal,[notice]),{threadId,turnId,error});
  assert.equal(codexCyberPolicyRefusal(terminal,[{...notice,params:{...notice.params,willRetry:true}}]),null);
  assert.equal(codexCyberPolicyRefusal(terminal,[{...notice,params:{...notice.params,turnId:'different'}}]),null);
  assert.equal(codexCyberPolicyRefusal(terminal,[{...notice,params:{...notice.params,error:{...error,codexErrorInfo:'rateLimitExceeded'}}}]),null);
});
test('a cold cyber policy refusal is tied to the actual submitted input and its native acknowledgment',async t=>{
 const directory=await realpath(await mkdtemp(join(tmpdir(),'tongxu-original-refusal-')));
 t.after(()=>rm(directory,{recursive:true,force:true}));
 const operation=join(directory,'operation'),H='a'.repeat(40),threadId='source-thread',turnId='source-turn';
 const input='Inspect the fixed local project',error={codexErrorInfo:'cyberPolicy',message:'Original refusal text.'};
 const line=(value:unknown)=>JSON.stringify(value)+'\n';
 const put=(name:string,value:unknown)=>writeFile(join(directory,name),line(value));
 const provider={thread:{id:threadId},modelProvider:'openai',model:'fixture'};
 const original=line({id:6,method:'thread/start'})+line({id:7,method:'turn/start',params:{threadId,input:[{type:'text',text:input}]}});
 const stdout=line({id:6,result:provider})+line({id:7,result:{turn:{id:turnId}}})+
   line({method:'turn/completed',params:{threadId,turn:{id:turnId,status:'failed',error}}});
 const streams=async (stdin:string)=>{
   const files={'stdin.ndjson':stdin,'stdout.ndjson':stdout,'stderr.txt':''};
   await Promise.all(Object.entries(files).map(([name,content])=>writeFile(join(directory,name),content)));
   await put('capture-status.json',{status:'complete',failure:null,files:Object.fromEntries(Object.entries(files).map(([name,content])=>[name,hash(content)]))});
 };
 await streams(original);
 await put('inputs.json',[{input}]);
 await put('native-cyber-refusal.json',{threadId,turnId,inputSha256:hash(input),error,candidate:{H},modelProvider:'openai',model:'fixture',observedAt:new Date().toISOString()});
 await put('binding.json',{run:operation,candidate:{H},threadId,turnIds:[turnId]});
 await put('thread.json',provider);
 assert.equal((await readCodexCyberRefusal(directory,{operation,H})).message,error.message);
 await streams(original.replace(input,'A crossed request'));
 await assert.rejects(readCodexCyberRefusal(directory,{operation,H}),/native_refusal_original_changed/);
 await streams(original);
 const changed={modelProvider:'other-provider',model:'other-model'};
 await put('thread.json',{...provider,...changed});
 await put('native-cyber-refusal.json',{threadId,turnId,inputSha256:hash(input),error,candidate:{H},...changed,observedAt:new Date().toISOString()});
 await assert.rejects(readCodexCyberRefusal(directory,{operation,H}),/native_refusal_original_changed/);
});
test('project native execution preference survives reopening and restores inheritance', async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'tongxu-native-settings-')));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const config={root,configured:[],disabledMcpServers:[]},selected=scope();
  let settings=await AISettings.open(config);
  try{
    assert.equal(settings.state(selected).nativeExecution,'inherit');
    const restricted=settings.changeNativeExecution(selected,{revision:0,mode:'read-only'});
    assert.equal(restricted.nativeExecution,'read-only');
    assert.equal(settings.snapshot(selected).nativeExecution,'read-only');
    assert.equal(settings.state(scope(2)).nativeExecution,'inherit');
    assert.throws(()=>settings.changeNativeExecution(selected,{revision:0,mode:'inherit'}),/ai_settings_revision_changed/);
  }finally{await settings.close();}
  settings=await AISettings.open(config);
  try{
    assert.equal(settings.state(selected).nativeExecution,'read-only');
    assert.equal(settings.changeNativeExecution(selected,{revision:1,mode:'inherit'}).nativeExecution,'inherit');
    assert.equal(settings.snapshot(selected).nativeExecution,undefined);
  }finally{await settings.close();}
});

test('the project settings HTTP entry saves a restriction and restores native defaults after reopening',async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'tongxu-native-settings-http-')));
  const plan=join(root,'workbench.json'),account={id:7,login:'fixture'},repository={
    id:1,nodeId:'R_1',full_name:'fixture/project-1',description:'Native preference fixture',private:false,archived:false,
    defaultBranchRef:{name:'main',target:{oid:'a'.repeat(40)}},updated_at:new Date().toISOString()
  };
  await writeFile(plan,canonical({schemaVersion:1,kind:'tongxu-local-workbench',title:'Native preference fixture',
    goal:'Save and reopen the project execution setting',sources:[],githubProjects:true,
    aiSettings:{root:join(root,'settings'),configured:[],disabledMcpServers:[]},
    projectSecretary:{root:join(root,'chat'),codexExecutable:process.execPath,disabledMcpServers:[],allowedInstructionSources:[],
      timeoutMs:3000,billing:'existing_subscription_only',executionKind:'fixture'}}));
  const supplementModes:Array<string|undefined>=[];
  t.mock.method(ProjectChat.prototype,'processSupplements',async ()=>{
    supplementModes.push(currentAIPreferences()?.nativeExecution);
    return {controllerActive:false};
  });
  const dependencies:NonNullable<Parameters<typeof startWorkbench>[2]>={githubReader:async()=>({
    query:async op=>({status:200,headers:{},provenance:'gh-http-body',body:canonical({data:op==='projects'?
      {account:{...account,projects:{nodes:[repository],pageInfo:{hasNextPage:false,endCursor:null}}}}:{account,repository}})})
  })};
  let app=await startWorkbench(plan,undefined,dependencies);
  t.after(async()=>{await app.close();await rm(root,{recursive:true,force:true});});
  const request=async(path:string,body?:object,status=200)=>{
    const url=new URL(app.url);
    const response=await fetch(url.origin+path,{
      headers:{Authorization:'Bearer '+url.hash.slice(1),'X-Tongxu-Account':'7','X-Tongxu-Project':'1',
        ...(body?{Origin:url.origin,'Content-Type':'application/json'}:{})},
      ...(body?{method:'POST',body:canonical(body)}:{})
    });
    assert.equal(response.status,status);
    return response.json() as Promise<{revision:number;nativeExecution:string;modelInputsFromDiscovery:number}>;
  };
  await request('/api/github/projects');
  assert.equal((await request('/api/ai-settings')).nativeExecution,'inherit');
  assert.equal((await request('/api/ai-settings/native-execution',{revision:0,mode:'read-only'})).nativeExecution,'read-only');
  await app.close();
  app=await startWorkbench(plan,undefined,dependencies);
  await request('/api/github/projects');
  const cold=await request('/api/ai-settings');
  assert.equal(cold.nativeExecution,'read-only');
  await request('/api/project-secretary/continue-supplements',{target:{source:'fixture-work'}},202);
  const restored=await request('/api/ai-settings/native-execution',{revision:cold.revision,mode:'inherit'});
  assert.equal(restored.nativeExecution,'inherit');
  assert.equal(restored.modelInputsFromDiscovery,0);
  await request('/api/project-secretary/continue-supplements',{target:{source:'fixture-work'}},202);
  assert.deepEqual(supplementModes,['read-only',undefined]);
});
for(const mode of ['controller','listed','unlisted'] as const)test('installed Tongxu proof is looked up across repositories '+mode,async t=>{
 const business=await formalFixture(t),release=await receiverFixture(t,'complete',1,true,'wlvh/tongxu');
 const item=release.q.status().items.find((row:any)=>row.id===release.item)!,c=item.candidate;
 const candidate={repository:c.repository,pr:c.pr,H:c.H,B:c.B,target:c.targetRef},issue=business.live.issue,revision=firstCodingWorkflowRevision;
 const entry={...business.entry,id:'installed',source:'installed',objects:release.plan.objects,
   issue:{...business.entry.issue,bodySha256:hash(issue.body)}},material={sha256:hash('material'),sourceEvidence:{materialSha256:hash('live'),candidateMaterial:[{item:release.item,summary:item.summary}]}};
 const path=join(business.root,'install-catalog.json'),sources=[...business.sources,{id:'installed',store:release.store,item:release.item}];
 await writeFile(path,canonical({schemaVersion:1,kind:'tongxu-formal-review-catalog',entries:[business.entry,entry]}));
 const ref={path,sha256:hash(await readFile(path))},live={candidate,issue,evidence:{materialSha256:hash('live')}};
 // The external review is a synthetic upstream record. Repo lookup, Git tree, packet, live-source and activation checks run normally.
 const operation=randomUUID();let kind='fixture',checked=0,main=revision,provedRevision=revision,linked=false;
 const workTest={testPlan:entry.repair.testPlan,testPlanSha256:entry.repair.testPlanSha256,dependencyHash:null};
 const projectWork={id:randomUUID(),account:7,repository:1,nodeId:'R_INSTALL',
   target:{source:'installed-work',requestId:'tested-installation',task:hash('fixture install task'),operation:randomUUID()}};
 const combination={kind:'direct',workId:projectWork.id,version:1,issueBodySha256:hash(issue.body),H:c.H,
   source:{repository:c.repository,H0:c.B,H:c.H,B:c.B,target:c.targetRef},criteria:{requestId:projectWork.target.requestId,
     testPlanSha256:workTest.testPlanSha256,requirements:{goal:'Install candidate verified in ordinary work',
       acceptance:['Use the registered installation test'],requirementSha256:hash('install requirement')}}};
 const initial=await readCodingWorkflowRevision(),next='2'.repeat(40),packages=join(business.root,'workflow-candidates');
 await cp(new URL('../../../workflow-candidates/'+revision,import.meta.url),join(packages,revision),{recursive:true});
 await cp(join(packages,revision),join(packages,next),{recursive:true});
 const file='zh/prompts/engineering_owner.md',candidateFile=join(packages,next,file);
 await writeFile(candidateFile,(await readFile(candidateFile,'utf8'))+'\nCompatible candidate fixture.\n');
 const adoptionDoc=join(packages,next,initial.adoption);
 await writeFile(adoptionDoc,(await readFile(adoptionDoc,'utf8'))+'\nExplain the candidate release boundary.\n');
 const files=await Promise.all(initial.sources.map(async entry=>[entry.path,hash(await readFile(join(packages,next,entry.path)))]));
 const nextDigest=hash(canonical(files));
 await writeFile(join(packages,'releases.json'),canonical({[next]:nextDigest}));
 const workflowPackage=(selected=revision)=>readCodingWorkflowRevision(selected,packages);
 const releaseState=()=>({operation,item:release.item,resourcesSettled:true,terminal:{result:{status:'pass'}},
     request:{candidate,project:{objects:release.plan.objects,demonstrationFixture:false,...workTest},executionKind:kind,
       workflowReview:{correctness:{revision:provedRevision,packageSha256:provedRevision===next?nextDigest:initial.identity.packageSha256}},
       material,...(linked?{projectWork,projectCombination:combination,projectWorkTest:workTest}:{})}});
 t.mock.method(FormalReviews.prototype,'forEntry',(id:string)=>{
   assert.equal(id,'installed');checked++;
   return [releaseState()];
 });
 const originalState=FormalReviews.prototype.state;
 t.mock.method(FormalReviews.prototype,'state',function(this:FormalReviews,id:string){
   return id===operation?releaseState():originalState.call(this,id);
 });
 const catalog=await FormalReviewControls.installedWorkflowCatalog(ref,sources,async()=>live);
 const proof=()=>catalog.workflowReleaseProof(revision,c.H,hash('runtime'));
 assert.equal(await proof(),null);kind='native_capture';
 assert.equal(await catalog.workflowReleaseProof(revision,c.B,hash('runtime')),null);
 if(mode==='controller'){
   const extra={...entry,id:'offline-install-source',source:'offline-install-source'};
   const offline={id:extra.source,store:join(business.root,'offline-queue'),item:release.item};
   await mkdir(offline.store,{mode:0o700});
   const extraBytes=Buffer.from(canonical({schemaVersion:1,kind:'tongxu-formal-review-catalog',entries:[entry,extra]}));
   const extraRef={path:join(business.root,'offline-release-catalog.json'),sha256:hash(extraBytes)};
   await writeFile(extraRef.path,extraBytes);
   const select=async(repository?:string)=>
     FormalReviewControls.installedWorkflowCatalog(extraRef,[sources[1]!,{...offline,...(repository?{formalPR:{repository,pr:c.pr}}:{})}],async()=>live);
   for(const repository of [undefined,'wlvh/tongxu'])
     await assert.rejects(select(repository),/coding_workflow_installation_source_unavailable/);
   assert.equal((await (await select('fixture/unrelated')).workflowReleaseProof(revision,c.H,hash('runtime')))?.operation,operation);
   const settings=await AISettings.open({root:join(business.root,'scoped-default'),configured:[],disabledMcpServers:[]},undefined,undefined,workflowPackage);
   t.after(()=>settings.close());
   const requestId=randomUUID(),businessScope=scope(2);
   await settings.checkWorkflow(businessScope,{requestId,mode:'first-adoption'},async()=>{},async()=>({main:revision,firstMerged:true}));
   const result=await settings.activateWorkflow(businessScope,{checkRequestId:requestId,revision},async()=>{},proof);
   assert.equal(result.evidence.operation,operation);
   assert.notEqual(settings.workflowRevision(scope(1)),settings.workflowRevision(businessScope));
   const nextRequest=randomUUID();
   await settings.checkWorkflow(businessScope,{requestId:nextRequest,mode:'upstream-main'},async()=>{},async()=>({main:next,firstMerged:true}));
   const activeFile=join(packages,revision,file),activeBytes=await readFile(activeFile);
   await writeFile(activeFile,'changed active source');
   try{
     const unreadable=await settings.workflow('engineering_owner',businessScope);
     assert.deepEqual(unreadable.comparison,{status:'unavailable',side:'active',reason:'coding_workflow_source_digest_mismatch'});
     assert.equal(unreadable.candidate!.identity.revision,next);
   }finally{await writeFile(activeFile,activeBytes);}
   const checkedProof=(releaseRevision:string,digest:string)=>catalog.workflowReleaseProof(releaseRevision,c.H,hash('runtime'),digest);
   const activateNext=()=>settings.activateWorkflow(businessScope,{checkRequestId:nextRequest,revision:next},async()=>{},checkedProof);
   await assert.rejects(activateNext(),/activation_evidence_required/);
   assert.equal(settings.workflowRevision(businessScope),revision);
   const saved=await readFile(candidateFile);
   await writeFile(candidateFile,'changed');
   await assert.rejects(activateNext(),/source_digest_mismatch/);
   await writeFile(candidateFile,saved);
   provedRevision=next;
   const upgraded=await activateNext();
   assert.equal(upgraded.previousRevision,revision);
   assert.equal(upgraded.packageSha256,nextDigest);
   assert.equal((await settings.workflow('engineering_owner',businessScope)).assembly?.revision,next);
   assert.equal((await workflowPackage(revision)).prompt('engineering_owner').sha256,initial.prompt('engineering_owner').sha256);
   assert.deepEqual(await activateNext(),upgraded);
   await assert.rejects(settings.activateWorkflow(businessScope,{checkRequestId:requestId,revision},async()=>{},checkedProof),/checked_candidate_required/);
   return;
 }
 const workbenchPath=join(business.root,'install-workbench.json'),settingsRoot=join(business.root,'settings');
 const plan=canonical({schemaVersion:1,kind:'tongxu-controlled-workbench',title:'Two registered repositories',goal:'Test installed-source activation',sources:sources.map(s=>({...s,title:s.id})),
   githubProjects:true,aiSettings:{root:settingsRoot,configured:[],disabledMcpServers:[]},formalReview:ref,projectWork:business.entry.config,
   projectSecretary:{root:join(business.root,'chats'),codexExecutable:business.n.config.codexExecutable,disabledMcpServers:[],allowedInstructionSources:[],timeoutMs:30000,billing:'existing_subscription_only',executionKind:'fixture'}});
 await writeFile(workbenchPath,plan);
 const runtime={sourceHead:c.H,nodeVersion:process.version,nodeExecutable:process.execPath,minimumNodeVersion:'24.0.0',buildNodeVersion:process.version,planSha256:hash(plan),
   runtimeFilesSha256:hash('runtime'),buildProofKind:'tsc-complete-modules-v2' as const,emittedModulesSha256:hash('modules'),reproducedRuntimeFilesSha256:hash('runtime'),verifiedAt:new Date().toISOString()};
 const account={id:7,login:'fixture'},repo={id:2,nodeId:'R_2',full_name:business.live.candidate.repository,private:true,archived:false,description:'Business project',
   defaultBranchRef:{name:'main',target:{oid:business.live.candidate.H}},updated_at:runtime.verifiedAt};
 const install={...repo,id:1,nodeId:projectWork.nodeId,full_name:c.repository,description:'Installed Tongxu',
   defaultBranchRef:{name:c.targetRef,target:{oid:c.B}}};
 let installedReads=0,installationPages=0,installationProblem:'denied'|'account'|'repo'|null=null;
 let failNextPackage=false,failBusinessVerification=false;
 const observedUpstream:string[]=[],readPackages:string[]=[];
 const dependencies:NonNullable<Parameters<typeof startWorkbench>[2]>={formalSourceReader:async()=>live,
   workflowUpstream:async()=>{observedUpstream.push(main);return {main,firstMerged:true};},
   workflowPackage:async(selected=revision)=>{
     readPackages.push(selected);
     if(selected===next&&failNextPackage){failNextPackage=false;failBusinessVerification=true;throw new Error('coding_workflow_candidate_package_unavailable');}
     return workflowPackage(selected);
   },
   githubReader:async()=>({query:async (op,variables)=>{
     const installation=op==='project'&&variables.id===install.nodeId;
     if(op==='project'&&variables.id===repo.nodeId&&failBusinessVerification){
       failBusinessVerification=false;return {status:503,headers:{},provenance:'gh-http-body',body:'{}'};
     }
     if(installation){
       installedReads++;
       if(installationProblem==='denied')return {status:403,headers:{},provenance:'gh-http-body',body:'{}'};
     }
     if(op==='projects'&&variables.after)installationPages++;
     const pages=mode==='unlisted'?(variables.after?{nodes:[install],pageInfo:{hasNextPage:false,endCursor:null}}:
       {nodes:[repo],pageInfo:{hasNextPage:true,endCursor:'install-on-next-page'}}):{nodes:[repo,install],pageInfo:{hasNextPage:false,endCursor:null}};
     return {status:200,headers:{},provenance:'gh-http-body',
       body:JSON.stringify({data:op==='projects'?{account:{...account,projects:pages}}:
         {account:installation&&installationProblem==='account'?{...account,id:8}:account,
          repository:installation?(installationProblem==='repo'?{...install,id:71}:install):repo}})};
   }})};
 let app=await startWorkbench(workbenchPath,runtime,dependencies);
 t.after(()=>app.close());
 const request=async(route:string,body?:object,expected=200)=>{
   const url=new URL(app.url);
   const res=await fetch(url.origin+route,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+url.hash.slice(1),'X-Tongxu-Account':'7','X-Tongxu-Project':'2',
     ...(body?{Origin:url.origin,'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
   const data=await res.json() as any;assert.equal(res.status,expected,JSON.stringify(data));return data;
 };
 await request('/api/github/projects');const requestId=randomUUID();
 await request('/api/ai-settings/workflow/check',{requestId,mode:'first-adoption'});
 const result=await request('/api/ai-settings/workflow/activate',{checkRequestId:requestId,revision});
 assert.equal(result.evidence.runtimeHead,c.H);assert.equal(result.evidence.operation,operation);assert.ok(checked>=3);
 const checkRoute='/api/ai-settings/workflow/check',activate='/api/ai-settings/workflow/activate';
 const preview='/api/ai-settings/workflow/engineering_owner';
 const nextRequest=randomUUID(),fixed={requestId:nextRequest,mode:'upstream-main'}; main=next;
 if(mode==='listed'){
   failNextPackage=true;
   await request(checkRoute,fixed,503);
   await app.close();app=await startWorkbench(workbenchPath,runtime,dependencies);
   await request('/api/github/projects');
   main='3'.repeat(40);
   const reopened=await request(preview);
   assert.equal(reopened.activeRevision,revision);
   assert.equal(reopened.check.requestId,requestId);
   assert.deepEqual(reopened.pendingChecks.map((row:any)=>[row.requestId,row.selectedRevision,row.observedMain,row.reason]),
     [[nextRequest,next,next,'coding_workflow_check_incomplete']]);
   const original=await request(preview+'?checkRequestId='+nextRequest);
   assert.equal(original.candidate,null);
   assert.deepEqual(original.comparison,{status:'unavailable',side:'candidate',reason:'coding_workflow_check_incomplete'});
   assert.deepEqual(observedUpstream,[revision,next]);
 }
 const beforeRetry=readPackages.length;
 const choice=await request(checkRoute,fixed);
 assert.equal(choice.selectedRevision,next);assert.equal(choice.packageSha256,nextDigest);
 assert.deepEqual(readPackages.slice(beforeRetry),[next]);
 assert.deepEqual(observedUpstream,[revision,next]);
 const denied=await request(activate,{checkRequestId:nextRequest,revision:next},503);
 assert.equal(denied.error,'coding_workflow_activation_evidence_required');
 assert.equal((await request('/api/ai-settings/workflow')).activeRevision,revision);
 provedRevision=next;linked=true;
 const noWork=await request(activate,{checkRequestId:nextRequest,revision:next},503);
 assert.equal(noWork.error,'coding_workflow_activation_evidence_required');
 // The independent formal record and this stored-work reader are fixtures.
 // The installation route still has to confirm the real selected repo in
 // the limited GH protocol and read the exact recorded ordinary test.
 let workChecks=0;
 t.mock.method(ProjectWork,'open',async (...args:Parameters<typeof ProjectWork.open>)=>{
   assert.deepEqual(args[0],business.entry.config);
   assert.equal(args[6],true);
   return {
    storedDeliveryScope(actual:unknown,repository:string){
      assert.deepEqual(actual,projectWork);assert.equal(repository,c.repository);
      return {account,repository:{id:install.id,nodeId:install.nodeId,fullName:install.full_name}};
    },
    storedDeliveryCheckpoint(actual:ReturnType<typeof scope>,work:unknown,binding:unknown){
      assert.deepEqual(actual.repository,{id:install.id,nodeId:install.nodeId,fullName:install.full_name,private:install.private,
        archived:install.archived,description:install.description,defaultBranch:install.defaultBranchRef.name,
        defaultHead:install.defaultBranchRef.target.oid,updatedAt:install.updated_at,url:'https://github.com/'+install.full_name});
      assert.deepEqual(work,projectWork);assert.deepEqual(binding,combination);
      return Object.assign(()=>{workChecks++;},{test:workTest});
    },
    async drain(){}
   } as unknown as ProjectWork;
 });
 const inspect=async()=>request(preview);
 if(mode==='unlisted')for(const problem of ['denied','repo','account'] as const){
   installationProblem=problem;
   const waiting=await inspect();
   assert.equal(waiting.installationEvidence,null);
   assert.equal(waiting.check.selectedRevision,next);
   assert.equal(waiting.activeRevision,revision);
   if(problem==='account')await request('/api/github/projects');
   const refused=await request(activate,{checkRequestId:nextRequest,revision:next},503);
   assert.equal(refused.error,'coding_workflow_activation_evidence_required');
   if(problem==='account')await request('/api/github/projects');
 }
 installationProblem=null;
 const before=installedReads,ready=await inspect();
 assert.equal(ready.activeRevision,revision);
 assert.equal(ready.check.requestId,nextRequest);assert.equal(ready.candidate.identity.packageSha256,nextDigest);
 assert.equal(ready.installationEvidence.operation,operation);assert.equal(ready.installationEvidence.runtimeHead,c.H);
 assert.deepEqual([ready.comparison.active.packageSha256,ready.comparison.candidate.packageSha256,ready.comparison.contract],
   [initial.identity.packageSha256,nextDigest,'same_declared_contract']);
 assert.deepEqual(ready.comparison.roles.map((role:any)=>role.use),['engineering_owner']);
 assert.deepEqual(ready.comparison.roles[0].scenarios,['S1','S2','S3','S4']);
 assert.deepEqual(ready.comparison.changes.map((entry:any)=>[entry.path,entry.kind,entry.after.trim()]),[
   [initial.adoption,'documentation','Explain the candidate release boundary.'],
   [file,'prompt','Compatible candidate fixture.']
 ]);
 if(mode==='unlisted'){
   const undiscovered=await request('/api/github/repositories/1?account=7',undefined,503);
   assert.equal(undiscovered.error,'github_project_not_selected');
 }
 main='3'.repeat(40);
 const later=await request(checkRoute,{requestId:randomUUID(),mode:'upstream-main'});
 assert.equal(later.reason,'coding_workflow_candidate_package_unavailable');
 const upgraded=await request(activate,{checkRequestId:nextRequest,revision:next});
 assert.equal(upgraded.previousRevision,revision);assert.equal(upgraded.revision,next);
 assert.equal(installedReads,before+2);assert.ok(workChecks>=2);
 assert.equal(installationPages,0);
 const latest=await request(preview);
 assert.equal(latest.activeRevision,next);assert.equal(latest.candidate,null);
 assert.equal(latest.comparison.side,'candidate');
 assert.equal((await request(preview+'?checkRequestId='+nextRequest)).assembly.revision,next);
 assert.equal((await workflowPackage(revision)).prompt('engineering_owner').sha256,initial.prompt('engineering_owner').sha256);
 const checks=checked;
 assert.deepEqual(await request(activate,{checkRequestId:nextRequest,revision:next}),upgraded);
 assert.equal(checked,checks);
 await request(activate,{checkRequestId:requestId,revision},503);
 if(mode==='listed')t.diagnostic(JSON.stringify({originalDefault:revision,originalPackage:initial.identity.packageSha256,
   originalCheck:nextRequest,fixedRevision:choice.selectedRevision,observedMain:choice.observedMain,comparedPackage:nextDigest,
   laterRevision:later.selectedRevision,changedSources:ready.comparison.changes.map((row:any)=>row.path),realExternalEffects:0}));

});
for(const mode of ['exact','equivalent','changed-baseline'] as const){
 const actualResult=mode!=='exact';
 test('normal workflow adoption '+(mode==='changed-baseline'?'waits for its own review when the registered baseline comparison changes':
   'consumes '+(actualResult?'a verified same-tree actual merge':'the original authorized exact merge and its actual tree')),
 {skip:actualResult&&!process.env.TONGXU_TEST_DOCKER_CONFIG},async t=>{
 const business=await formalFixture(t),f=await messageFixture(t,'complete',false,false,'wlvh/tongxu'),owner=await messageAuthority(f);
 owner.a.enableGovernedReceiver();owner.a.enableFormalReviewResources();
 const planPath=join(f.root,'plan.json'),receivePlan=JSON.parse(await readFile(planPath,'utf8')) as ReceiverPlan,objects=receivePlan.objects;
 const registered=join(f.root,'release-tests.json');
 const testCandidate=async(index:number)=>{
   const snapshot=join(f.root,'snapshot-'+index),output=join(f.root,'release-tests-'+index);
   const run=await verify({snapshots:[snapshot],objects,output,plan:registered});assert.equal(run.exit,0,JSON.stringify(run.report.gaps));
   return {report:run.report,packet:await readPacket(snapshot,output,join(f.root,'context-'+index+'.json'))};
 };
 let originalTest:Awaited<ReturnType<typeof testCandidate>>|undefined;
 if(actualResult){
   const executor=JSON.parse(await readFile(process.env.TONGXU_TEST_DOCKER_CONFIG!,'utf8'));
   const script="const fs=require('node:fs');const content=Number(fs.readFileSync('sample.js','utf8').match(/value=(\\d+)/)[1]);"+
     "require('node:test')('load the exact worktree',()=>require('node:assert').ok(content>0));"+
     "fs.writeFileSync(process.env.TONGXU_RESULT_FILE,JSON.stringify({samples:[{id:'value',status:'ok',content,identity:'module-value',source:'sample.js',sideEffects:null}]}));";
   await writeFile(registered,canonical({schemaVersion:2,executor,tools:[{id:'declared-release-check',timeoutMs:20000,
     argv:[executor.node,'-e',script],expectedSampleIds:['value']}]}));
   originalTest=await testCandidate(1);assert.equal(f.q.import(originalTest.packet).item,f.item);
 }
 const release={...f,owner},stored=f.q.status().items.find((row:any)=>row.id===f.item)!,{repository,pr,H,B,targetRef:target}=stored.candidate;
 const tree=stored.summary.tree,packet=stored.currentPacket,repositoryId=99;
 const revision=firstCodingWorkflowRevision,{identity}=await readCodingWorkflowRevision();
 const issue={number:8,url:`https://github.com/${repository}/issues/8`,body:'Use the exact proved installation.'};
 const candidate={repository,pr,H,B,target,requirementsSha256:hash('fixture requirements')},operation=randomUUID();
 const profile={repository,repositoryId} as EventProfile;
 let state='open',reportedMerge:string|null=null,merged=false,tip=B,body='Original formal review material',stop=false;
 let pass:{status:string;different?:boolean}={status:'pass'};
 const liveSource=():FormalSource=>{
   const observedAt=new Date().toISOString();
   const read=(kind:string,value:unknown):SourceRead=>({kind,endpoint:'',page:1,status:200,body:Buffer.from(JSON.stringify(value)),headers:{},directory:f.root});
   const pull=read('pr',{number:pr,state,draft:false,merged,merge_commit_sha:reportedMerge,body,comments:0,review_comments:0,
     head:{sha:H,repo:{id:repositoryId}},base:{ref:target,repo:{id:repositoryId,full_name:repository}}});
   const ref=read('target',{ref:'refs/heads/'+target,object:{type:'commit',sha:tip}});
   const records=[pull,ref,read('comments',[]),read('inline',[]),read('reviews',[]),read('checks',{total_count:0,check_runs:[]}),read('statuses',[]),ref,pull];
   const result=interpretEventSource(profile,pr,records,null,[]);assert.equal(result.complete,true);
   return {candidate:{repository,pr,H,B:tip,target},issue,evidence:{materialSha256:eventMaterialHash(result.semantic)},
     observation:{profileSha256:hash('fixture event profile'),pr,records,result,transportGap:null,knownPublished:[],observedAt}};
 };
 const entry={...business.entry,id:'installed-exact',source:'installed',objects,issue:{...business.entry.issue,number:8,bodySha256:hash(issue.body)}};
 const catalogPath=join(business.root,'installed.json');
 await writeFile(catalogPath,canonical({schemaVersion:1,kind:'tongxu-formal-review-catalog',entries:[entry]}));
 const formalReview={path:catalogPath,sha256:hash(await readFile(catalogPath))};
 const workTest={testPlan:entry.repair.testPlan,testPlanSha256:entry.repair.testPlanSha256,dependencyHash:null};
 const projectWork={id:randomUUID(),account:7,repository:repositoryId,nodeId:'R_INSTALL',target:{source:'install-work',requestId:'install-work',task:hash('test task'),operation:randomUUID()}};
 const projectCombination={kind:'direct',workId:projectWork.id,version:1,issueBodySha256:hash(issue.body),H,
   source:{repository,H0:B,H,B,target},criteria:{requestId:projectWork.target.requestId,testPlanSha256:workTest.testPlanSha256,
     requirements:{goal:issue.body,acceptance:['Use the tested installation'],requirementSha256:candidate.requirementsSha256}}};
 const frozen={entry:entry.id,candidate,project:{objects,demonstrationFixture:false,...workTest},executionKind:'native_capture',
   projectWork,projectWorkTest:workTest,projectCombination,
   workflowReview:{correctness:identity},material:{issue,adoptedScope:{adoption:owner.scope.sha},sha256:hash('frozen formal material'),
     sourceEvidence:{...liveSource().evidence as object,candidateMaterial:[{item:f.item,summary:stored.summary}]}}};
 const reference:FormalDeliveryReference={operation,packet,requestSha256:hash(canonical(frozen)),terminalSha256:hash(canonical(pass)),
   materialSha256:frozen.material.sha256,requirementsSha256:candidate.requirementsSha256,adoption:owner.scope.sha,
   workflowRevision:revision,workflowPackageSha256:identity.packageSha256};
 // The two upstream seats are simulated. The receipt, authority, merge dispatch
 // and immutable readback below go through the actual store and publisher protocol.
 const formalState=()=>({operation,packet,item:f.item,requestSha256:reference.requestSha256,resourcesSettled:true,
   holdsTarget:false,stopped:stop,request:frozen,terminal:{result:pass}});
 t.mock.method(FormalReviews.prototype,'forEntry',(id:string)=>{assert.equal(id,entry.id);return [formalState()];});
 const originalState=FormalReviews.prototype.state;
 t.mock.method(FormalReviews.prototype,'state',function(this:FormalReviews,id:string){return id===operation?formalState():originalState.call(this,id);});
 const account={id:7,login:'fixture'};
 const saved={account,repository:{id:repositoryId,nodeId:projectWork.nodeId,fullName:repository}};
 let archivedWorkChecks=0;
 t.mock.method(ProjectWork,'open',async (...args:Parameters<typeof ProjectWork.open>)=>{
   assert.equal(args[6],true);
   return {
     storedDeliveryScope(work:unknown,name:string){assert.deepEqual(work,projectWork);assert.equal(name,repository);return saved;},
     async storedDeliveryCheckpoint(scope:Parameters<ProjectWork['storedDeliveryCheckpoint']>[0],work:unknown,binding:unknown){
       assert.deepEqual(work,projectWork);assert.deepEqual(binding,projectCombination);
       if(state==='closed'){
         assert.equal(scope.repository.defaultHead,tip);
         assert.equal((await args[1](scope,issue.number)).defaultHead,B);
         archivedWorkChecks++;
       }
       return Object.assign(()=>{},{test:workTest});
     },
     async drain(){}
   } as unknown as ProjectWork;
 });
 const {id,version}=stored.context.scope;
 const proposal=owner.a.inspectRecordedDecision(owner.scope.sha).proposal;
 assert.equal(proposal.kind,'adopt_scope');
 const reports={candidate,tree,issue,scope:{id,version,body:proposal.body},reviews:(['OpenAI','Moonshot'] as const).map((company,index)=>({
   company,stage:index===0?'round-1/correctness-exchange':'round-1/impact-exchange',
   report:{candidateH:H,reviewedInputSha256:reference.materialSha256,verdict:'PASS' as const,report:company+' fixture report',findings:[],coverageGaps:[],ownerQuestions:[]}
 })).map(row=>({...row,reportSha256:hash(canonical(row.report))}))};
 const originalDelivery=QueueStore.prototype.formalDeliveryReview;
 t.mock.method(QueueStore.prototype,'formalDeliveryReview',function(this:QueueStore,...args:Parameters<typeof originalDelivery>){
   if(this.directory!==f.store||args[0]!==f.item)return originalDelivery.call(this,...args);
   assert.equal(args[1],packet);assert.equal(args[2],'fixture');
   return {request:frozen,reference,reports,origin:{store:f.store,item:f.item,context:{plan:{path:planPath,sha256:hash('isolated plan fixture')},
     catalog:formalReview,projectWork:business.entry.config,unresolved:false,
     sources:[{id:'installed',entry:entry.id,store:f.store,item:f.item,required:true,repository,pr}]}}};
 });
 const open=async(runtimeHead:string,suffix:string)=>{
   const workbenchPath=join(business.root,'adoption-'+suffix+'.json');
   const plan=canonical({schemaVersion:1,kind:'tongxu-controlled-workbench',title:'Install after verification',goal:'Test the default adoption entry',
     sources:[{id:'installed',title:'Installed',store:f.store,item:f.item}],githubProjects:true,aiSettings:{root:join(business.root,'settings-'+suffix),configured:[],disabledMcpServers:[]},
     formalReview,projectWork:business.entry.config,projectSecretary:{root:join(business.root,'chats'),codexExecutable:business.n.config.codexExecutable,
       disabledMcpServers:[],allowedInstructionSources:[],timeoutMs:30000,billing:'existing_subscription_only',executionKind:'fixture'}});
   const runtime={sourceHead:runtimeHead,nodeVersion:process.version,nodeExecutable:process.execPath,minimumNodeVersion:'24.0.0',buildNodeVersion:process.version,
     planSha256:hash(plan),runtimeFilesSha256:hash('runtime'),buildProofKind:'tsc-complete-modules-v2' as const,emittedModulesSha256:hash('modules'),
     reproducedRuntimeFilesSha256:hash('runtime'),verifiedAt:new Date().toISOString()};
   await writeFile(workbenchPath,plan);
   const repo={id:2,nodeId:'R_BUSINESS',full_name:business.live.candidate.repository,private:true,archived:false,description:'Business project',
     defaultBranchRef:{name:'main',target:{oid:business.live.candidate.H}},updated_at:runtime.verifiedAt};
   const app=await startWorkbench(workbenchPath,runtime,{formalSourceReader:async()=>liveSource(),workflowUpstream:async()=>({main:revision,firstMerged:true}),
     githubReader:async()=>({query:async(op,variables)=>({status:200,headers:{},provenance:'gh-http-body',
       body:JSON.stringify({data:op==='projects'?{account:{...account,projects:{nodes:[repo],pageInfo:{hasNextPage:false,endCursor:null}}}}:
         {account,repository:variables.id===projectWork.nodeId?{...repo,id:repositoryId,nodeId:projectWork.nodeId,full_name:repository,
           defaultBranchRef:{name:target,target:{oid:tip}}}:repo}})})})});
   t.after(()=>app.close());
   const url=new URL(app.url),http=async(route:string,input?:object,expected=200)=>{
     const res=await fetch(url.origin+route,{method:input?'POST':'GET',headers:{Authorization:'Bearer '+url.hash.slice(1),'X-Tongxu-Account':'7','X-Tongxu-Project':'2',
       ...(input?{Origin:url.origin,'Content-Type':'application/json'}:{})},body:input?JSON.stringify(input):undefined});
     const data=await res.json() as any;assert.equal(res.status,expected,JSON.stringify(data));return data;
   };
   const checkRequestId=randomUUID();await http('/api/github/projects');
   await http('/api/ai-settings/workflow/check',{requestId:checkRequestId,mode:'first-adoption'});
   return {preview:()=>http('/api/ai-settings/workflow/engineering_owner'),
     activate:(expected=200)=>http('/api/ai-settings/workflow/activate',{checkRequestId,revision},expected)};
 };
 const original=await open(H,'reviewed-head');
 assert.deepEqual((await original.preview()).installationEvidence.release,{repository,pr,H,B,target,tree});
 const waiting=async()=>{
   assert.equal((await original.preview()).installationEvidence,null);
   assert.equal((await original.activate(503)).error,'coding_workflow_activation_evidence_required');
 };
 state='closed';await waiting();state='open';
 const receiving=await reserve(release,'receive',f.item);
 await writeFile(planPath,canonical({...receivePlan,governance:{authorityIntent:receiving.intent,resourceRequests:[]}}));
 const receipt=await receiverMain(['run','--plan',planPath]);
 const commit=(parents:string[],message:string)=>git(objects,['-c','user.name=fixture','-c','user.email=fixture@localhost','commit-tree',tree,
   ...parents.flatMap(parent=>['-p',parent]),'-m',message]);
 const base=actualResult?await git(objects,['-c','user.name=fixture','-c','user.email=fixture@localhost','commit-tree',mode==='changed-baseline'?tree:B+'^{tree}',
   '-p',B,'-m','observed target advance']):B;
 const action=await merge(t,release,receipt.operation,undefined,async binding=>{
   const M=await commit([base,binding.H],mergePayload(binding).commit_message);
   return actualResult?{commit:M,base,tree}:M;
 });
 await action.prepare();
 const run=await action.run(),M=run.merge.readback.result.mergeCommit;
 assert.equal(run.merge.phase,actualResult?'merged_pending_verification':'exact_merge_result_verified');
 assert.equal(await gitReadOnly(objects,['rev-list','--parents','-n','1',M]),`${M} ${base} ${H}`);
 assert.equal(await gitReadOnly(objects,['rev-parse',M+'^{tree}']),tree);
 const lookup={repository,repositoryId,pr,mergeCommit:M},observe=QueueStore.observeManagedRelease.bind(QueueStore);
 state='closed';merged=true;reportedMerge=M;tip=M;
 if(actualResult){
   const installed=await open(M,'actual-merge'),blocked=async()=>{
     assert.equal((await installed.preview()).installationEvidence,null);
     assert.equal((await installed.activate(503)).error,'coding_workflow_activation_evidence_required');
   };
   assert.equal(await observe(f.store,lookup),null);await blocked();
   const originalRead=f.q.merges().validationInput(receipt.operation),readback=join(f.root,'verified-actual-readback.json'),s=join(f.root,'actual-validation-queue');
   await writeFile(readback,originalRead);
   await f.packet({B:base,executionAt:new Date().toISOString()});
   const tested=await testCandidate(2);assert.equal(tested.report.stages.at(-1)!.tree,tree);
   const q=await QueueStore.create(s,repository);t.after(()=>q.close());q.enableReceiver();
   const imported=q.import(tested.packet),actualPlan=join(f.root,'actual-merge-receive.json');
   await writeFile(actualPlan,canonical({...receivePlan,store:s,item:imported.item,material:[{path:readback,sha256:hash(originalRead)}]}));
   const accepted=await receiverMain(['run','--plan',actualPlan]);
   assert.deepEqual(tested.report.stages.at(-1)!.tools[0]!.sampleSet,originalTest!.report.stages.at(-1)!.tools[0]!.sampleSet);
   if(mode==='changed-baseline'){
     const comparison=(report:typeof tested.report)=>report.stages.at(-1)!.comparisons[0]!.results[0]!.result;
     assert.equal(comparison(originalTest!.report),'CHANGED_OK');assert.equal(comparison(tested.report),'SAME_OK');
     await assert.rejects(validateManagedMerge(f.store,receipt.operation,s,accepted.operation),/actual_merge_formal_review_required/);
     assert.equal(f.q.merges().status(receipt.operation).merge.phase,'merged_pending_verification');
     await blocked();assert.equal(action.publisher.requests.filter(row=>row.method==='PUT').length,1);
     return;
   }
   const originalTool=originalTest!.report.stages.at(-1)!.tools[0]!;
   assert.notEqual(originalTool.stdout!.sha256,originalTool.stderr!.sha256);
   const origin=new DatabaseSync(join(f.store,'queue.sqlite'));
   try{
     const replace=origin.prepare('UPDATE blobs SET bytes=? WHERE hash=?');
     for(const stream of [originalTool.stdout!,originalTool.stderr!]){
       const bytes=originalTest!.packet.blobs.get(stream.sha256)!;
       assert.equal(replace.run(Buffer.from('corrupted real original'),stream.sha256).changes,1);
       try{await assert.rejects(validateManagedMerge(f.store,receipt.operation,s,accepted.operation),/stored_evidence_hash_mismatch/);}
       finally{replace.run(bytes,stream.sha256);}
     }
     assert.equal(f.q.merges().status(receipt.operation).merge.phase,'merged_pending_verification');
     assert.equal(f.q.status().claims.length,1);
   }finally{origin.close();}
   assert.equal((await validateManagedMerge(f.store,receipt.operation,s,accepted.operation)).merge.phase,'actual_merge_result_verified');
   const proof=await observe(f.store,lookup);assert.ok(proof?.actual);
   assert.deepEqual(proof.formal,reference);
   assert.equal(proof.actual.report,tested.report.id);
   await managedMergeAction(f.store,receipt.operation,'reconcile');
   assert.deepEqual((await observe(f.store,lookup))?.actual,proof.actual);
   assert.equal(proof.executionKind,'fixture');await blocked();
   const readProof=MergeRecords.prototype.releaseProof;
   t.mock.method(MergeRecords.prototype,'releaseProof',function(this:MergeRecords,query:Parameters<typeof readProof>[0]){
     const receipt=readProof.call(this,query);return receipt&&{...receipt,executionKind:'external'};
   });
   reportedMerge=await commit([base,H],'same tree unverified commit');await blocked();reportedMerge=M;
   const db=new DatabaseSync(join(s,'queue.sqlite'));t.after(()=>db.close());
   const conflict=db.prepare('UPDATE items SET observation_conflict=? WHERE id=?');
   conflict.run(1,imported.item);
   try{await blocked();}finally{conflict.run(0,imported.item);}
   assert.equal(q.receiverState(accepted.operation).currentPacket,imported.packet);
   tip=await commit([M],'the published target advances again');
   const result=(await installed.preview()).installationEvidence;
   assert.equal(result.testReport,tested.report.id);
   assert.deepEqual(result.release,{repository,pr,H,B,target,tree,merge:{operation:receipt.operation,commit:M,targetTip:tip},
     actual:{base,tree,review:'equivalent',validationSha256:proof.actual.validationSha256}});
   const workflowRelease=FormalReviewControls.prototype.workflowReleaseProof;
   const late=t.mock.method(FormalReviewControls.prototype,'workflowReleaseProof',async function(this:FormalReviewControls,...args:Parameters<typeof workflowRelease>){
     const result=await workflowRelease.apply(this,args);assert.ok(result);
     return {...result,withCurrent:<T>(apply:()=>T)=>{
       conflict.run(1,imported.item);
       try{return result.withCurrent(apply);}finally{conflict.run(0,imported.item);}
     }};
   });
   try{assert.equal((await installed.activate(503)).error,'coding_workflow_activation_evidence_required');}finally{late.mock.restore();}
   const adopted=await installed.activate();assert.deepEqual(adopted.evidence.release,result.release);
   assert.deepEqual(await installed.activate(),adopted);
   assert.notEqual(originalTest!.report.stages.at(-1)!.tools[0]!.stdout!.sha256,tested.report.stages.at(-1)!.tools[0]!.stdout!.sha256);
   assert.equal(action.publisher.requests.filter(row=>row.method==='PUT').length,1);
   t.diagnostic(JSON.stringify({H,B,base,tree,M,verification:[originalTest!.report.id,tested.report.id],mergePuts:1,actualOriginal:proof.actual.validationSha256}));
   return;
 }
 const record=await observe(f.store,lookup);assert.ok(record);assert.deepEqual(record.formal,reference);
 assert.equal(record.executionKind,'fixture');assert.equal(await observe(f.store,{...lookup,repositoryId:71}),null);
 await waiting(); // The app must refuse the actual fixture receipt as a release credential.
 const releaseProof=MergeRecords.prototype.releaseProof;
 t.mock.method(MergeRecords.prototype,'releaseProof',function(this:MergeRecords,query:Parameters<typeof releaseProof>[0]){
   const proof=releaseProof.call(this,query);return proof&&{...proof,executionKind:'external'};
 });
 // Change one original fact at a time. Only the presentation of external provenance is simulated.
 const otherTip=await commit([B,H],'different merge with the same tree');
 tip=otherTip;await waiting();tip=M;
 reportedMerge=otherTip;await waiting();reportedMerge=M;
 body='New unaudited formal material';await waiting();body='Original formal review material';
 pass={status:'pass',different:true};await waiting();pass={status:'pass'};
 stop=true;await waiting();stop=false;
 const endpoint=`/repos/${repository}/git/commits/${M}`;
 action.publisher.setReply(endpoint,{sha:M,tree:{sha:'f'.repeat(40)},parents:[{sha:B},{sha:H}],message:mergePayload(action.binding).commit_message});
 const latest=await managedMergeAction(f.store,receipt.operation,'reconcile');
 assert.equal(latest.merge.readback.result.reason,'actual_version_requires_own_validation');await waiting();
 action.publisher.setReply(endpoint,{sha:M,tree:{sha:tree},parents:[{sha:B},{sha:H}],message:mergePayload(action.binding).commit_message});
 await managedMergeAction(f.store,receipt.operation,'reconcile');
 const released={repository,pr,H,B,target,tree,merge:{operation:receipt.operation,commit:M,targetTip:M}};
 assert.deepEqual((await original.preview()).installationEvidence.release,released);
 assert.deepEqual((await original.activate()).evidence.release,released);
 tip=await commit([M],'new target commit containing the verified merge');
 const installed=await open(M,'merge-head'),adopted=await installed.activate();
 assert.deepEqual(adopted.evidence.release,{...released,merge:{...released.merge,targetTip:tip}});
 assert.equal(adopted.evidence.runtimeHead,M);assert.deepEqual(await installed.activate(),adopted);
 assert.equal(archivedWorkChecks,3);
 assert.equal(action.publisher.requests.filter(row=>row.method==='PUT').length,1);
 t.diagnostic(JSON.stringify({H,B,merge:M,tree,operation,recordedMerge:receipt.operation,fixturePuts:1,realExternalEffects:0}));
});
}
test('overlapping workflow checks and cold retries keep the first observed main',async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'tongxu-workflow-race-')));
  const config={root,configured:[],disabledMcpServers:[]};
  const initial=await AISettings.open(config);
  t.after(()=>rm(root,{recursive:true,force:true}));
  const body={requestId:randomUUID(),mode:'upstream-main'};
  let enter!:()=>void,release!:()=>void,observations=0;
  const verifying=new Promise<void>(done=>{enter=done;}),finish=new Promise<void>(done=>{release=done;});
  const first=initial.checkWorkflow(scope(),body,async()=>{enter();await finish;throw new Error('fixture_source_unavailable');},async()=>{
    observations++;return {main:'a'.repeat(40),firstMerged:true};
  });
  await verifying;
  const retry=initial.checkWorkflow(scope(),body,async()=>{},async()=>{observations++;return {main:'b'.repeat(40),firstMerged:true};});
  release();
  for(const result of await Promise.allSettled([first,retry])){
    assert.equal(result.status,'rejected');
    if(result.status==='rejected')assert.match(result.reason.message,/fixture_source_unavailable/);
  }
  assert.equal(observations,1);
  await initial.close();
  const reopened=await AISettings.open(config);
  try{
    assert.deepEqual((await reopened.workflow(undefined,scope(2))).pendingChecks,[]);
    await assert.rejects(reopened.workflow('engineering_owner',scope(2),undefined,body.requestId),/coding_workflow_request_invalid/);
    const result=await reopened.checkWorkflow(scope(),body,async()=>{},async()=>{observations++;return {main:'c'.repeat(40),firstMerged:true};}) as {selectedRevision:string};
    assert.equal(result.selectedRevision,'a'.repeat(40));
    assert.equal(observations,1);
  }finally{await reopened.close();}
});

test('a fixed workflow check can acquire its missing package after main advances and two stores reopen',async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'tongxu-workflow-package-retry-')));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const config={root,configured:[],disabledMcpServers:[]},project=scope();
  const X=firstCodingWorkflowRevision,Y='2'.repeat(40),candidate=await readCodingWorkflowRevision(X);
  let main=X,available=false,wrong=false;
  const observations:string[]=[],reads:string[]=[];
  const observe=async()=>{observations.push(main);return {main,firstMerged:true};};
  const installed=async(revision=X)=>{
    reads.push(revision);
    if(!available||revision!==X)throw new Error('coding_workflow_candidate_package_unavailable');
    return wrong?{...candidate,identity:{...candidate.identity,revision:Y}}:candidate;
  };
  const verify=async()=>{},open=()=>AISettings.open(config,undefined,undefined,installed);
  const request={requestId:randomUUID(),mode:'first-adoption'},activation={checkRequestId:request.requestId,revision:X};
  const original=await open(),active=original.workflowRevision(project);
  const missing=await original.checkWorkflow(project,request,verify,observe);
  assert.equal(missing.packageSha256,null);
  assert.equal((await original.workflow('engineering_owner',project)).check.requestId,request.requestId);
  await original.close();
  assert.deepEqual(observations,[X]);

  main=Y;available=true;wrong=true;
  const left=await open(),right=await open();
  t.after(async()=>{await left.close();await right.close();});
  assert.deepEqual(await left.checkWorkflow(project,request,verify,observe),missing);
  await assert.rejects(left.activateWorkflow(project,activation,verify,async()=>assert.fail('unverified package reached adoption proof')),/checked_candidate_required/);
  wrong=false;
  const before=reads.length;
  const completed=await Promise.all([left,right].map(s=>s.checkWorkflow(project,request,verify,observe)));
  const fixed={...missing,packageSha256:candidate.identity.packageSha256,compatible:true,reason:'coding_workflow_controls_pending',initialCheck:missing};
  assert.deepEqual(completed,[fixed,fixed]);
  assert.deepEqual(reads.slice(before),[X,X]);
  assert.deepEqual(observations,[X]);
  assert.equal(right.workflowRevision(project),active);
  assert.deepEqual(await right.checkWorkflow(project,request,verify,observe),fixed);
  await assert.rejects(left.activateWorkflow(project,activation,verify,async()=>null),/activation_evidence_required/);
  assert.equal(right.workflowRevision(project),active);
  const newer=await right.checkWorkflow(project,{requestId:randomUUID(),mode:'upstream-main'},verify,observe);
  assert.equal(newer.selectedRevision,Y);
  assert.equal(newer.packageSha256,null);
  const configured=await left.activateWorkflow(project,activation,verify,async()=>({
    runtimeHead:'a'.repeat(40),runtimeFilesSha256:'b'.repeat(64),operation:randomUUID(),materialSha256:'c'.repeat(64),
    testReport:'Only the settings proof contract is exercised here.',withCurrent:<T>(commit:()=>T)=>commit()
  }));
  assert.equal(configured.revision,X);
  assert.equal(configured.checkRequestId,request.requestId);
  assert.equal(right.workflowRevision(project),X);
  assert.deepEqual(observations,[X,Y]);
});

test('a verified workflow adoption sets the scoped default atomically and survives reopening',async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'tongxu-workflow-adoption-'))),config={root,configured:[],disabledMcpServers:[]};
  t.after(()=>rm(root,{recursive:true,force:true}));
  const settings=await AISettings.open(config),requestId=randomUUID(),selected=scope();
  const before=settings.workflowRevision(selected),input={checkRequestId:requestId,revision:firstCodingWorkflowRevision};
  const current=async()=>{},missing=async()=>null;
  try{
    await assert.rejects(settings.activateWorkflow(selected,input,current,missing),/checked_candidate_required/);
    await settings.checkWorkflow(selected,{requestId,mode:'first-adoption'},current,async()=>({main:'1234'.repeat(10),firstMerged:true}));
    await assert.rejects(settings.activateWorkflow(selected,input,current,missing),/activation_evidence_required/);
    assert.equal(settings.workflowRevision(selected),before);
    const evidence={runtimeHead:'b'.repeat(40),runtimeFilesSha256:'c'.repeat(64),operation:randomUUID(),materialSha256:'a'.repeat(64),testReport:'fixture accepted report reference'};
    const adopted=await settings.activateWorkflow(selected,input,current,async revision=>{
      assert.equal(revision,input.revision);return {...evidence,withCurrent:<T>(commit:()=>T)=>commit()};
    });
    assert.deepEqual(adopted.evidence,evidence);
    assert.equal(settings.workflowRevision(selected),firstCodingWorkflowRevision);
    assert.equal(settings.workflowRevision(scope(2)),before);
  }finally{await settings.close();}
  const cold=await AISettings.open(config);
  try{
    const repeated=await cold.activateWorkflow(selected,input,current,async()=>{throw new Error('duplicate observed new proof');});
    assert.equal(repeated.revision,firstCodingWorkflowRevision);
    assert.equal((await cold.workflow(undefined,selected)).status,'active');
    assert.equal((await cold.workflow(undefined,scope(2))).status,'controls_pending');
  }finally{await cold.close();}
});

test('normal workflow check pins the first adoption even after upstream main moves and keeps an explicit later check fixed',async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'tongxu-workflow-check-')));
  const path=join(root,'workbench.json'),repo={
    id:1,nodeId:'R_1',full_name:'fixture/project-1',description:'Workflow check fixture',private:false,archived:false,
    defaultBranchRef:{name:'main',target:{oid:'c'.repeat(40)}},updated_at:new Date().toISOString()
  };
  const account={id:7,login:'fixture'};
  const initial=await readCodingWorkflowRevision(),broken='e'.repeat(40),packages=join(root,'packages');
  await cp(new URL('../../../workflow-candidates/'+firstCodingWorkflowRevision,import.meta.url),join(packages,broken),{recursive:true});
  const readme=join(packages,broken,initial.entrypoint);
  await writeFile(readme,(await readFile(readme,'utf8')).replace('另一个 LLM 对话制定用户视角验收计划','已移走原验收计划入口'));
  const brokenDigest=hash(canonical(await Promise.all(initial.sources.map(async ({path})=>[path,hash(await readFile(join(packages,broken,path)))]))));
  await writeFile(join(packages,'releases.json'),canonical({[broken]:brokenDigest}));
  let main='a'.repeat(40),firstMerged=true,observations=0,packageAvailable=true;
  const dependencies:NonNullable<Parameters<typeof startWorkbench>[2]>={
    githubReader:async()=>({query:async op=>({
      status:200,headers:{},provenance:'gh-http-body',
      body:JSON.stringify({data:op==='projects'?{account:{...account,projects:{nodes:[repo],pageInfo:{hasNextPage:false,endCursor:null}}}}:{account,repository:repo}})
    })}),
    workflowUpstream:async()=>{observations++;return {main,firstMerged};},
    workflowPackage:revision=>packageAvailable?(revision===broken?readCodingWorkflowRevision(revision,packages):readCodingWorkflowRevision(revision)):
      Promise.reject(new Error('coding_workflow_candidate_package_unavailable'))
  };
  await writeFile(path,JSON.stringify({
    schemaVersion:1,kind:'tongxu-local-workbench',title:'Workflow check fixture',goal:'Pin the observed upstream version',sources:[],
    githubProjects:true,aiSettings:{root:join(root,'settings'),configured:[],disabledMcpServers:[]}
  }));
  let app=await startWorkbench(path,undefined,dependencies);
  t.after(async()=>{await app.close();await rm(root,{recursive:true,force:true});});
  const http=async(route:string,body?:object)=>{
    const url=new URL(app.url),response=await fetch(url.origin+route,{
      headers:{Authorization:'Bearer '+url.hash.slice(1),'X-Tongxu-Account':'7','X-Tongxu-Project':'1',
        ...(body?{Origin:url.origin,'Content-Type':'application/json'}:{})},
      ...(body?{method:'POST',body:JSON.stringify(body)}:{})
    });
    return {status:response.status,data:await response.json() as any};
  };
  await http('/api/github/projects');
  const route='/api/ai-settings/workflow/check',first={requestId:randomUUID(),mode:'first-adoption'};
  const chosen=await http(route,first);
  assert.equal(chosen.status,200);
  assert.deepEqual([chosen.data.selectedRevision,chosen.data.observedMain,chosen.data.activated,chosen.data.modelInputs],
    [firstCodingWorkflowRevision,main,false,0]);
  assert.equal(chosen.data.reason,'coding_workflow_controls_pending');
  const inactive=await http('/api/ai-settings/workflow/activate',{checkRequestId:first.requestId,revision:firstCodingWorkflowRevision});
  assert.equal(inactive.status,503);
  assert.equal(inactive.data.error,'coding_workflow_activation_evidence_required');
  main='b'.repeat(40);
  assert.deepEqual(await http(route,first),chosen);
  assert.equal(observations,1);
  assert.equal((await http(route,{...first,mode:'upstream-main'})).data.error,'coding_workflow_request_changed');
  await app.close();app=await startWorkbench(path,undefined,dependencies);await http('/api/github/projects');
  const reopened=await http('/api/ai-settings/workflow/engineering_owner');
  assert.deepEqual(reopened.data.check,chosen.data);
  assert.equal(reopened.data.activeRevision,chosen.data.activeRevision);
  assert.equal(reopened.data.comparison.contract,'changed_contract');
  assert.equal(reopened.data.comparison.active.revision,chosen.data.activeRevision);
  assert.ok(reopened.data.comparison.changes.some((change:any)=>change.kind==='host_preparation'&&change.before.includes('Prepare one bounded implementation')));
  assert.ok(reopened.data.comparison.roles.find((role:any)=>role.use==='engineering_owner').before.parts.includes('tongxu:prompts/implementer.md'));
  assert.equal(observations,1);
  const followup={requestId:randomUUID(),mode:'upstream-main'},found=await http(route,followup);
  assert.equal(found.data.selectedRevision,main);
  assert.equal(found.data.reason,'coding_workflow_candidate_package_unavailable');
  assert.equal(found.data.activated,false);
  main='d'.repeat(40);firstMerged=false;
  assert.deepEqual(await http(route,followup),found);
  assert.equal((await http(route,{...first,requestId:randomUUID()})).data.reason,'coding_workflow_first_revision_not_merged');
  assert.equal(observations,3);

  const pinned={...first,requestId:randomUUID()};
  firstMerged=true;packageAvailable=false;
  const missing=(await http(route,pinned)).data;
  assert.equal(missing.selectedRevision,firstCodingWorkflowRevision);
  assert.equal(missing.packageSha256,null);
  main='f'.repeat(40);
  await app.close();app=await startWorkbench(path,undefined,dependencies);await http('/api/github/projects');
  const waiting=await http('/api/ai-settings/workflow/engineering_owner');
  assert.equal(waiting.status,200);assert.equal(waiting.data.candidate,null);assert.deepEqual(waiting.data.check,missing);
  packageAvailable=true;
  const retry=await http(route,pinned);
  assert.equal(retry.status,200);
  assert.deepEqual([retry.data.selectedRevision,retry.data.observedMain,retry.data.observedAt],
    [missing.selectedRevision,missing.observedMain,missing.observedAt]);
  assert.equal(retry.data.packageSha256,(await readCodingWorkflowRevision()).identity.packageSha256);
  assert.deepEqual(retry.data.initialCheck,missing);
  assert.equal(retry.data.activeRevision,chosen.data.activeRevision);
  assert.equal(observations,4);
  main=broken;
  const invalid={requestId:randomUUID(),mode:'upstream-main'},checkedBroken=(await http(route,invalid)).data;
  assert.deepEqual([checkedBroken.selectedRevision,checkedBroken.packageSha256,checkedBroken.compatible,checkedBroken.reason],
    [broken,brokenDigest,false,'coding_workflow_acceptance_plan_prompt_missing']);
  const preview=(await http('/api/ai-settings/workflow/engineering_owner?checkRequestId='+invalid.requestId)).data;
  assert.equal(preview.candidate.identity.revision,broken);
  assert.equal(preview.compatibility.ready,false);
  assert.ok(preview.comparison.changes.some((change:any)=>change.path===initial.entrypoint));
  assert.equal((await http('/api/ai-settings/workflow/activate',{checkRequestId:invalid.requestId,revision:broken})).data.error,
    'coding_workflow_acceptance_plan_prompt_missing');
  assert.deepEqual((await http(route,invalid)).data,checkedBroken);
  assert.equal(observations,5);
});
test('current tool catalogs determine model IDs and per-model efforts, without a release or model-name allowlist',async()=>{
  const codex=parseAIModels('codex',[{model:'future-model-z',displayName:'Future',supportedReasoningEfforts:[{reasoningEffort:'new-depth'}],defaultReasoningEffort:'new-depth'}]);
  requireModelChoice(codex,{model:'future-model-z',effort:'new-depth'});assert.throws(()=>requireModelChoice(codex,{model:'gpt-6-astra',effort:'max'}),/no_longer_available/);assert.throws(()=>requireModelChoice(codex,{model:'future-model-z',effort:'xhigh'}),/effort_not_supported/);
  const claude=parseAIModels('claude',[{value:'sonnet',resolvedModel:'claude-sonnet-next',supportedEffortLevels:['low','xhigh']}]);assert.equal(claude[0]!.resolvedId,'claude-sonnet-next');assert.deepEqual(claude[0]!.efforts,['low','xhigh']);assert.deepEqual(claudeChoiceArgs({model:'sonnet',effort:'xhigh'}),['--model','sonnet','--effort','xhigh']);
  assert.throws(()=>parseAIModels('codex',[{model:'x',supportedReasoningEfforts:[{reasoningEffort:'bad value'}]}]),/invalid/);
  const calls:any[]=[];const models=await codexModelList(async(m,p)=>{calls.push([m,p]);return p.cursor?{data:[{model:'b'}],nextCursor:null}:{data:[{model:'a'}],nextCursor:'next'};});assert.deepEqual(models.map(m=>m.id),['a','b']);assert.equal(calls.length,2);assert.ok(calls.every(c=>c[0]==='model/list'));
  await assert.rejects(()=>codexModelList(async()=>({data:[],nextCursor:'loop'})),/pagination_invalid/);
});
test('project settings are revision checked, preserved on reopen, and do not change captured operation choices',async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'tongxu-ai-settings-')));t.after(()=>rm(root,{recursive:true,force:true}));const codex=join(root,'codex'),claude=join(root,'claude');for(const p of [codex,claude])await writeFile(p,'#!/bin/sh\nexit 0\n',{mode:0o700});
  let fail=false;const config={root:join(root,'settings'),configured:[{tool:'codex' as const,path:codex},{tool:'claude' as const,path:claude}],disabledMcpServers:[]};
  const probe=async(tool:AIProgram,path:string,directory:string):Promise<AIProvider>=>({id:hash(JSON.stringify([tool,path])).slice(0,24),tool,path,version:'future version',available:!fail&&[codex,claude].includes(path),reason:fail?'ai_probe_unavailable':null,authentication:'subscription',models:[{id:tool==='codex'?'fixture-astra':'sonnet',resolvedId:tool==='claude'?'fixture-sonnet':null,name:'Explicit fixture',description:'No model call',efforts:['max','xhigh'],defaultEffort:null,isDefault:true}],observedAt:new Date().toISOString(),capabilities:{readonlyMessages:true,scopedTools:tool==='codex',ownedControl:tool==='codex'},evidence:directory});
  let settings=await AISettings.open(config,probe);await settings.scan(scope());const catalog=settings.state(scope()).catalog,c=catalog.find(p=>p.path===codex)!,a=catalog.find(p=>p.path===claude)!;
  await settings.change(scope(),{revision:0,role:'secretary',choice:{providerId:c.id,model:'fixture-astra',effort:'max'}});const original=settings.snapshot(scope());
  await assert.rejects(()=>settings.change(scope(),{revision:0,role:'secretary',choice:null}),/revision_changed/);
  await assert.rejects(()=>settings.change(scope(),{revision:1,role:'secretary',choice:{providerId:a.id,model:'sonnet',effort:'xhigh'}}),/tools_not_supported/);
  await settings.change(scope(),{revision:1,role:'issue_owner',choice:{providerId:a.id,model:'sonnet',effort:'xhigh'}});assert.equal(settings.state(scope(2)).revision,0);
  const selected=settings.snapshot(scope());withAIPreferences(selected,()=>{assert.equal(currentAIChoice('issue_owner')!.tool,'claude');const p=participantWithAI({id:'owner',item:'a'.repeat(64),role:'issue_owner',tool:'codex',parent:null,executable:codex,executableSha256:'0'.repeat(64),disabledMcpServers:['fixture'],allowedInstructionSources:[{path:'/original/instruction',sha256:'0'.repeat(64)}]},scope().repository.fullName);assert.equal(p.participant.tool,'claude');assert.deepEqual(p.participant.aiModel,{model:'sonnet',effort:'xhigh'});assert.deepEqual(p.participant.allowedInstructionSources,[]);assert.throws(()=>participantWithAI(p.participant,'fixture/other'),/outside_project/);});
  withAIPreferences(original,()=>assert.equal(currentAIChoice('issue_owner'),undefined));assert.equal(currentAIChoice('secretary'),undefined);
  await settings.close();settings=await AISettings.open(config,probe);assert.equal(settings.snapshot(scope()).roles.issue_owner!.model,'sonnet');fail=true;await settings.scan(scope());const failed=settings.snapshot(scope());withAIPreferences(failed,()=>{assert.throws(()=>currentAIChoice('issue_owner'),/unavailable/);assert.equal(currentAIChoice('acceptance'),undefined);});await settings.close();
});
test('captured model selection verifies returned availability and actual launch, rather than a settings label',()=>{
  const choice={model:'fixture-astra',effort:'max'},sent=[{id:1,method:'model/list',params:{limit:50,includeHidden:false}}],received=[{id:1,result:{data:[{model:'fixture-astra',supportedReasoningEfforts:[{reasoningEffort:'max'}]}],nextCursor:null}}];
  capturedCodexModels(sent,received,choice);assert.throws(()=>capturedCodexModels([],received,choice),/proof_missing/);assert.throws(()=>capturedCodexModels(sent,[...received,...received],choice),/proof_changed/);assert.throws(()=>checkCodexSelected({model:'fallback',reasoningEffort:'max'},choice),/not_applied/);assert.throws(()=>checkCodexSelected({model:'fixture-astra',reasoningEffort:'high'},choice),/not_applied/);assert.deepEqual(codexTurnChoice(choice),{model:'fixture-astra',effort:'max'});
});
test('new default requests leave model and effort to the program; resuming derives values from the original turn',()=>{
  assert.deepEqual(codexThreadChoice(),{});assert.deepEqual(codexTurnChoice(),{});
  assert.deepEqual(codexTurnChoice({model:'future-model',effort:null}),{model:'future-model'});
  const thread={model:'original-model',reasoningEffort:'xhigh'};
  assert.deepEqual(recordedCodexTurnChoice(thread,{effort:'high'}),{model:'original-model',effort:'high'});
  assert.deepEqual(recordedCodexTurnChoice(thread,{}),{model:'original-model',effort:'xhigh'});
  assert.deepEqual(codexTurnChoice(recordedCodexTurnChoice(thread,{effort:'high'})),{model:'original-model',effort:'high'});
});

test('native implementer setting holds the selected provider and model independently from the task owner',async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'tongxu-implementer-setting-')));t.after(()=>rm(root,{recursive:true,force:true}));
 const configured=(['codex','claude','kimi'] as const).map(tool=>({tool,path:join(root,tool)}));
 for(const {path} of configured)await writeFile(path,'#!/bin/sh\nexit 0\n',{mode:0o700});
 const probe=async(tool:AIProgram,path:string,directory:string):Promise<AIProvider>=>({id:configured.find(entry=>entry.path===path)?.tool??hash(path),tool,path,version:'fixture',available:configured.some(entry=>entry.path===path),reason:null,authentication:'subscription',models:['model-a','model-b'].map(id=>({id,resolvedId:null,name:id,description:'fixture',efforts:['max'],defaultEffort:'max',isDefault:false})),observedAt:new Date().toISOString(),capabilities:{readonlyMessages:true,scopedTools:tool==='codex',nativeProject:tool==='kimi',ownedControl:true},evidence:directory});
 const settings=await AISettings.open({root:join(root,'settings'),configured,disabledMcpServers:[]},probe);t.after(()=>settings.close());await settings.scan(scope());
 await settings.change(scope(),{revision:0,role:'issue_owner',choice:{providerId:'codex',model:'model-b',effort:'max'}});withAIPreferences(settings.snapshot(scope()),()=>assert.equal(captureImplementationAI(scope().repository.fullName),undefined));
 await assert.rejects(settings.change(scope(),{revision:1,role:'implementer',choice:{providerId:'claude',model:'model-a',effort:'max'}}),/ai_role_tools_not_supported/);
 await settings.change(scope(),{revision:1,role:'implementer',choice:{providerId:'codex',model:'model-a',effort:'max'}});const frozen=withAIPreferences(settings.snapshot(scope()),()=>captureImplementationAI(scope().repository.fullName))!;
 await settings.change(scope(),{revision:2,role:'implementer',choice:{providerId:'kimi',model:'model-b',effort:'max'}});
 const selected=withAIPreferences(settings.snapshot(scope()),()=>captureImplementationAI(scope().repository.fullName))!;
 assert.equal(selected.roles.implementer!.tool,'kimi');
 const request={implementationAI:frozen,adoptedScope:{source:'https://github.com/fixture/project-1/issues/9#issuecomment-101'},issue:{number:74}},plan={implementationAI:frozen};withAIPreferences(settings.snapshot(scope()),()=>assert.equal(implementationChoice(request,plan,{implementationAI:frozen})!.model,'model-a'));
 withAIPreferences(settings.snapshot(scope()),()=>assert.throws(()=>captureImplementationAI('fixture/another-project'),/outside_project/));
 assert.equal(parseImplementationAI({...frozen,roles:{implementer:{...frozen.roles.implementer!,tool:'claude'}}}).roles.implementer?.tool,'claude');
 assert.throws(()=>implementationChoice(request,{implementationAI:settings.snapshot(scope())}),/original_model_changed/);
 assert.equal(implementationChoice({},{}),undefined);
});
test('ACP native results retain same-session tool activity and distinguish explicit refusal',()=>{
 const sessionId='selected-session';
 const update=(sessionUpdate:string,properties={})=>({method:'session/update',
   params:{sessionId,update:{sessionUpdate,...properties}}});
 const events=[update('tool_call',{toolCallId:'read-source'}),update('tool_call_update',{toolCallId:'read-source',status:'completed'}),
   update('agent_message_chunk',{content:{type:'text',text:'Complete result'}})];
 assert.equal(parseAcpPrompt(events,sessionId,{stopReason:'end_turn'},undefined,true),'Complete result');
 assert.throws(()=>parseAcpPrompt(events,sessionId,{stopReason:'end_turn'}),/external_cli_tool_boundary_failed/);
 assert.throws(()=>parseAcpPrompt(events,'other',{stopReason:'end_turn'},undefined,true),/external_cli_wrong_session/);
 assert.throws(()=>parseAcpPrompt(events,sessionId,{stopReason:'refusal'},undefined,true),/native_model_refused/);
});
test('Antigravity permission interruption recognizes one close reply and the exact cancelled turn in either order',()=>{
 const sessionId='original-session',prompt={id:5,method:'session/prompt'},close={id:6,method:'session/close',params:{sessionId}};
 const acknowledgement={jsonrpc:'2.0',id:6,result:{}};
 const cancelled={jsonrpc:'2.0',id:5,result:{stopReason:'cancelled',usage:{inputTokens:27460,outputTokens:1625}}};
 assert.equal(agyClosedPendingPrompt(close,prompt,[acknowledgement],sessionId),true);
 assert.equal(agyClosedPendingPrompt(close,prompt,[acknowledgement,cancelled],sessionId),true);
 assert.equal(agyClosedPendingPrompt(close,prompt,[cancelled,acknowledgement],sessionId),true);
 for(const suffix of [[cancelled],[acknowledgement,acknowledgement],
   [acknowledgement,{...cancelled,id:7}],
   [acknowledgement,{...cancelled,result:{stopReason:'end_turn'}}],
   [acknowledgement,cancelled,{method:'session/update'}]])
  assert.equal(agyClosedPendingPrompt(close,prompt,suffix,sessionId),false);
});
test('Antigravity permission timeouts are tied to the exact original command and provider text',()=>{
 const command='git status --short';
 const rawOutput=`permission check failed for command "${command}": Permission prompt for action 'command' on target '${command}' timed out waiting for user response after 60s; the user did not respond, which is not an explicit denial.`;
 const content=[{type:'content',content:{type:'text',text:rawOutput}}];
 const terminal={kind:'execute',status:'failed',rawOutput,content};
 assert.equal(agyPermissionTimedOut(terminal,command),true);
 assert.equal(agyPermissionTimedOut(terminal,'git log -n 1'),false);
 assert.equal(agyPermissionTimedOut({...terminal,rawOutput:'Command exited with status 1'},command),false);
 assert.equal(agyPermissionTimedOut({...terminal,content:[]},command),false);
 assert.equal(agyPermissionTimedOut({...terminal,status:'completed'},command),false);
});
test('Antigravity closeout needs the unique terminal prompt before a clean close or host termination',()=>{
 const sessionId='reported-session',jsonrpc='2.0';
 const prompt={jsonrpc,id:5,method:'session/prompt',params:{sessionId}};
 const close={jsonrpc,id:6,method:'session/close',params:{sessionId}};
 const final={jsonrpc,id:5,result:{stopReason:'end_turn'}};
 const ack={jsonrpc,id:6,result:{}};
 const clean={code:0,signal:null},terminated={code:null,signal:'SIGTERM'};
 const sent=[prompt,close],terminal={index:0,frame:final};
 assert.deepEqual(agyClosedPromptTerminal(sent,[final,ack],sessionId,5,clean),terminal);
 assert.deepEqual(agyClosedPromptTerminal(sent,[final],sessionId,5,terminated),terminal);
 assert.equal(agyClosedPromptTerminal(sent,[final],sessionId,5,clean),null);
 assert.equal(agyClosedPromptTerminal(sent,[final],sessionId,4,terminated),null);
 assert.equal(agyClosedPromptTerminal([prompt],[final],sessionId,5,terminated),null);
 for(const responses of [[final,final],[final,{jsonrpc,method:'session/update'}],
   [final,{jsonrpc,id:6,error:{code:-32603}}]]) {
   assert.equal(agyClosedPromptTerminal(sent,responses,sessionId,5,terminated),null);
 }
});
test('an expired Antigravity permission has a retained outcome without an invented approval reply',()=>{
 const sessionId='real-seat',toolCallId='read-status',command='git status --short';
 const request={jsonrpc:'2.0',id:'ask-1',method:'session/request_permission',params:{sessionId,
   toolCall:{toolCallId,kind:'execute',rawInput:{CommandLine:command}},
   options:[{kind:'allow_once',optionId:'allow'},{kind:'reject_once',optionId:'reject'}]}};
 const rawOutput=`permission check failed for command "${command}": Permission prompt for action 'command' on target '${command}' timed out waiting for user response after 60s; the user did not respond, which is not an explicit denial.`;
 const event={method:'session/update',params:{sessionId,update:{sessionUpdate:'tool_call_update',toolCallId,status:'failed',
   rawOutput,content:[{type:'content',content:{type:'text',text:rawOutput}}]}}};
 verifyAgyPermissionReplies([],[request,event],sessionId);
 assert.throws(()=>verifyAgyPermissionReplies([],[event,request],sessionId),/agy_native_permission_binding_changed/);
 const contradictory={...event,params:{...event.params,update:{...event.params.update,status:'completed'}}};
 assert.throws(()=>verifyAgyPermissionReplies([],[request,event,contradictory],sessionId),/agy_native_permission_binding_changed/);
});
test('Antigravity preserves a native read permission for the exact supplied file and byte offset',()=>{
 const sessionId='original-review',path='/private/fixture/review-input.json';
 const request={jsonrpc:'2.0',id:'read-1',method:'session/request_permission',params:{sessionId,
   toolCall:{toolCallId:'read-input',kind:'read',rawInput:{Path:path,ByteOffset:512}},
   options:[{kind:'allow_once',optionId:'allow'},{kind:'reject_once',optionId:'deny'}]}};
 const parsed=agyCommandPermission(request,sessionId);
 assert.equal(parsed?.path,path);
 assert.equal(parsed?.command,'读取 '+path);
 const changed=structuredClone(request);
 changed.params.toolCall.rawInput.ByteOffset=513;
 assert.notEqual(agyCommandPermission(changed,sessionId)?.sha256,parsed?.sha256);
 changed.params.toolCall.rawInput.Path='/private/fixture/../original.json';
 assert.equal(agyCommandPermission(changed,sessionId),null);
 verifyAgyPermissionReplies([{jsonrpc:'2.0',id:'read-1',result:{outcome:{outcome:'selected',optionId:'allow'}}}],[request],sessionId);
});
test('concurrent native review shutdown sends one session close',async t=>{
 const f=await additionalFixture(t,'gemini'),workspace=join(f.root,'assigned'),directory=join(f.root,'native');
 await mkdir(workspace,{mode:0o700});
 await git(workspace,['init','--quiet']);
 const session=await ExtraCliSession.open('gemini',f.binary,directory,'',true,false,undefined,workspace);
 await Promise.all([session.close(),session.close()]);
 const requests=(await readFile(join(directory,'stdin.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line));
 assert.equal(requests.filter(frame=>frame.method==='session/close').length,1);
});
test('Kimi native receiver discovery does not require the legacy message probe',async t=>{
 const f=await additionalFixture(t,'kimi'),directory=join(f.root,'discovery');
 t.mock.method(ExtraCliSession,'open',async(...args:Parameters<typeof ExtraCliSession.open>)=>{
   if(!args[7]){await mkdir(directory);throw Error('legacy_unavailable');}
   return {identity:{version:'fixture'},session:{},profile:{auth:'subscription'},models:async()=>[],close:async()=>{}};
 });
 const result=await probeAdditionalProgram('kimi',f.binary,directory);
 assert.equal(result.capabilities.nativeProject,true);
 assert.equal(result.capabilities.receptionReports,true);
 assert.equal(result.capabilities.readonlyMessages,false);
 assert.equal(result.capabilities.impactReports,false);
});
test('native ACP profiles check only the settings that can select their billing route',()=>{
 const openai={OPENAI_API_KEY:'explicit-test-placeholder'};
 for(const tool of ['agy','gemini','kimi'] as const)assert.equal(hasAdditionalRouteOverride(tool,true,openai),false);
 assert.equal(hasAdditionalRouteOverride('agy',true,{GOOGLE_APPLICATION_CREDENTIALS:'explicit-test-config'}),true);
 assert.equal(hasAdditionalRouteOverride('gemini',true,{GOOGLE_GENAI_USE_VERTEXAI:'true'}),true);
 assert.equal(hasAdditionalRouteOverride('kimi',true,{KIMI_CODE_BASE_URL:'explicit-test-config'}),true);
 assert.equal(hasAdditionalRouteOverride('opencode',true,openai),false);
 assert.equal(hasAdditionalRouteOverride('opencode',false,openai),true);
 assert.equal(hasAdditionalRouteOverride('gemini',false,openai),true);
});
test('OpenCode uses the selected OAuth integration when a different provider has an environment connection',async t=>{
 const f=await additionalFixture(t,'opencode'),work=join(f.root,'project-worktree');
 await mkdir(work,{mode:0o700});await git(work,['init','--quiet']);
 const prior=process.env.GEMINI_API_KEY;
 process.env.GEMINI_API_KEY='explicit-test-placeholder';
 t.after(()=>{if(prior===undefined)delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=prior;});
 const original=await readFile(f.binary,'utf8');
 const marker="if(process.argv.includes('--version'))";
 assert.ok(original.includes(marker));
 const auth=join(f.root,'open-code-auth-fixture.json');
 await writeFile(f.binary,original.replace(marker,`if(process.argv.includes('auth')){process.stdout.write(fs.readFileSync(${JSON.stringify(auth)}));process.exit(0)}
 ${marker}`));
 const oauth={type:'credential',method:'oauth'},environment={type:'environment'};
 const observe=(selected:unknown[])=>writeFile(auth,JSON.stringify([
   {id:'fixture',connections:selected},{id:'google',connections:[environment]}
 ]));
 await observe([oauth]);
 const session=await ExtraCliSession.open('opencode',f.binary,join(f.root,'oauth-native'),'',false,false,undefined,work);
 try{
  await session.select({model:'fixture/model-next',effort:'future-depth'});
  assert.equal(session.profile.auth,'existing_account');
  assert.deepEqual(session.profile.allowedModelPrefixes,['fixture/']);
  const input=JSON.stringify({messageId:'test-id',replyReferences:[]});
  await session.prompt(input,3000);
  await observe([oauth,environment]);
  await assert.rejects(session.prompt(input,3000),/opencode_billing_route_changed/);
  assert.equal((await f.calls()).length,1);
 }finally{await session.close();}
});
for(const tool of ['gemini','opencode'] as const)test(tool+' uses the frozen native account for implementation without changing its route',async t=>{
 const f=await additionalFixture(t,tool),directory=join(f.root,'native-account-check');
 const selected=scope(),choice={tool:'opencode' as const,executable:f.binary,model:'fixture/model-next',effort:'future-depth',
   resolvedModel:null,settingsRevision:0,role:'implementer' as const,project:{account:selected.account.id,repository:selected.repository.id,nodeId:selected.repository.nodeId},
   catalogObservedAt:new Date().toISOString()};
 const config={executionKind:'fixture'} as Parameters<typeof captureWorkBilling>[0];
 const chosen={...choice,tool},verified=await captureWorkBilling(config,directory,()=>{},chosen);
 assert.equal(verified.accountRoute,'existing_account');
 const profile=JSON.parse(await readFile(join(directory,'native','profile.json'),'utf8'));
 assert.equal(profile.auth,'existing_account');
 const input=await readFile(join(directory,'native','stdin.ndjson'),'utf8');
 assert.deepEqual(JSON.parse(input.split('\n')[0]!).params.clientCapabilities,{});
 assert.doesNotMatch(input,/"method":"session\/prompt"/);
 assert.equal((await f.calls()).length,0);
 const source=await readFile(f.binary,'utf8');
 await writeFile(f.binary,source.replace("report:'Explicit '+tool+' fixture complete material report '+turn",
   "candidateH:envelope.responseSchema.candidateH,decision:'implemented',report:'Original native fixture report'")
   .replace('messageId:envelope.messageId,consumed:envelope.replyReferences,','')
   .replace('turn++;','turn++;fs.writeFileSync("result.txt","Native project change");'));
 const workspace=join(directory,'workspace'),H='a'.repeat(40);
 const options={choice:chosen,workspace,system:'Preserve the assigned checkout.',rolePolicySource:'adopted_workflow' as const,
   executionKind:'fixture',candidateH:H,operation:'fixture-operation',inputManifestSha256:'b'.repeat(64),timeoutMs:3000,
   checkRunning:()=>{},beforeTurn:async()=>{},beforeSendSync:()=>{},dispatchGate:<T>(effect:()=>T)=>effect()};
 await assert.rejects(openExternalImplementation({...options,directory:join(f.root,'wrong-route'),accountRoute:'subscription'}),/project_work_billing_route_unverified/);
 assert.equal((await f.calls()).length,0);
 const {writeFileSync}=await import('node:fs');
 const revoked=await openExternalImplementation({...options,operation:f.root,directory:join(f.root,'revoked-route'),
   accountRoute:'existing_account',dispatchGate:<T>(send:()=>T)=>{
     writeFileSync(join(f.root,'revoked.json'),'{}');return send();
   }});
 try{
   await assert.rejects(revoked.turn(JSON.stringify({task:'Stopped before transport'}),
     {repository:selected.repository.fullName,pr:137,H,B:H,target:'main'}),/repair_revoked/);
 }finally{await revoked.close();}
 assert.equal((await f.calls()).length,0);
 const native=join(f.root,'selected-route'),session=await openExternalImplementation({...options,directory:native,accountRoute:'existing_account'});
 const candidate={repository:selected.repository.fullName,pr:137,H,B:H,target:'main'};
 try{
   assert.equal((await session.turn(JSON.stringify({task:'Implement the fixture change'}),candidate)).decision,'implemented');
 }finally{await session.close();}
 assert.equal((await f.calls()).length,1);
 assert.equal(await readFile(join(workspace,'result.txt'),'utf8'),'Native project change');
 const original=await readNativeAcpTurn(native,workspace,tool,f.binary,{model:chosen.model,effort:chosen.effort});
 assert.equal(original.billingRoute,'existing_account');
 assert.equal(original.model,chosen.model);
});
test('one-shot ACP commands reject a changed session or directory, ambiguous choices, and persistent answers',async()=>{
 const {agyCommandPermission,agyPermissionTranscript}=await import('../../src/agy-permissions.js');
 const base={jsonrpc:'2.0',id:1,method:'session/request_permission',params:{sessionId:'session',toolCall:{kind:'execute',
   rawInput:{command:'git status --short',cwd:'/assigned'},toolCallId:'tool-1'},options:[
   {kind:'allow_once',optionId:'once'},{kind:'allow_always',optionId:'persist'},{kind:'reject_once',optionId:'no'}]}};
 const call=(frame:any)=>agyCommandPermission(frame,'session','/assigned');
 assert.equal(call(base)?.command,'git status --short');
 assert.equal(agyCommandPermission(base,'other','/assigned'),null);
 assert.equal(agyCommandPermission(base,'session','/different'),null);
 const ambiguous=structuredClone(base);ambiguous.params.options[1]!.optionId='once';
 assert.equal(call(ambiguous),null);
 const reply={jsonrpc:'2.0',id:1,result:{outcome:{outcome:'selected',optionId:'persist'}}};
 assert.throws(()=>agyPermissionTranscript([reply],[base],'session','/assigned'),/permission_binding_changed/);
});
test('a withdrawn native ACP permission cannot be answered on the original work',async t=>{
 const f=await additionalFixture(t,'kimi'),workspace=join(f.root,'assigned'),directory=join(f.root,'expired');
 await mkdir(workspace,{mode:0o700});await git(workspace,["init","--quiet"]);
 const source=await readFile(f.binary,'utf8');
 await writeFile(f.binary,source.replace("if(mode==='partial')return;",`
   emit({id:1,method:'session/request_permission',params:{sessionId:session,toolCall:{toolCallId:'cmd',kind:'execute',
    rawInput:{command:'git status --short'}},options:[{kind:'reject_once',optionId:'deny'},{kind:'allow_once',optionId:'yes'}]}});
   setTimeout(()=>emit({method:'session/update',params:{sessionId:session,update:{sessionUpdate:'tool_call_update',
     toolCallId:'cmd',status:'failed'}}}),300);return;`));
 const session=await ExtraCliSession.open('kimi',f.binary,directory,'',true,false,undefined,workspace,'implementation');
 try{
   await session.select({model:'fixture/model-next',effort:'future-depth'});
   const finished=session.prompt('{}',800,undefined,undefined,undefined,()=>{}).catch(e=>e);
   for(let i=0;i<100&&!session.currentCommandApproval();i++)await new Promise(resolve=>setTimeout(resolve,10));
   const command=session.currentCommandApproval();assert.ok(command);
   for(let i=0;i<100&&session.currentCommandApproval();i++)await new Promise(resolve=>setTimeout(resolve,10));
   assert.equal(session.currentCommandApproval(),null);
   assert.throws(()=>session.respondToAgyCommand(command.sha256,'accept'),/native_command_approval_changed/);
   assert.match((await finished).message,/executor_rpc_timeout/);
 }finally{await session.close();}
});

async function respondOnce(control:{currentCommandApproval:()=>{command:string;sha256:string}|null;
 respondToCommandApproval:(digest:string,decision:'accept'|'decline')=>void},decision:'accept'|'decline'){
 for(let i=0;i<200&&!control.currentCommandApproval();i++)await new Promise(resolve=>setTimeout(resolve,10));
 const offer=control.currentCommandApproval();
 assert.equal(offer?.command,'git status --short');
 assert.throws(()=>control.respondToCommandApproval('0'.repeat(64),decision),/native_command_approval_changed/);
 control.respondToCommandApproval(offer!.sha256,decision);
 assert.equal(control.currentCommandApproval(),null);
 assert.throws(()=>control.respondToCommandApproval(offer!.sha256,decision),/native_command_approval_changed/);
}
for(const tool of ['kimi','gemini','opencode'] as const)for(const decision of ['accept','decline'] as const)
test(tool+' native implementation one-shot command '+decision+' remains verifiable',async t=>{
 const f=await additionalFixture(t,tool),workspace=join(f.root,'assigned'),directory=join(f.root,'native');
 await mkdir(workspace,{mode:0o700});await git(workspace,['init','--quiet']);
 const H='a'.repeat(40),candidate={repository:'fixture/project-1',pr:137,H,B:H,target:'main'};
 const selected=scope(),choice={tool,executable:f.binary,model:'fixture/model-next',effort:'future-depth',
   resolvedModel:null,settingsRevision:0,role:'implementer' as const,project:{account:selected.account.id,repository:selected.repository.id,nodeId:selected.repository.nodeId},
   catalogObservedAt:new Date().toISOString()};
 const source=await readFile(f.binary,'utf8');
 await writeFile(f.binary,source.replace('if(!m.method)return;',`if(!m.method){
   if(m.id!==1||m.result?.outcome?.optionId!==${JSON.stringify(decision)})throw Error('wrong_permission');
   emit({method:'session/update',params:{sessionId:session,update:{sessionUpdate:'agent_message_chunk',content:{type:'text',
    text:JSON.stringify({candidateH:'${H}',decision:'no_change',report:'Command decision consumed'})}}}});
   emit({id:globalThis.promptId,result:{stopReason:'end_turn'}});return;}`)
   .replace("if(mode==='partial')return;",`globalThis.promptId=m.id;
   emit({id:1,method:'session/request_permission',params:{sessionId:session,toolCall:{toolCallId:'cmd',kind:'execute',
    rawInput:{command:'git status --short',cwd:process.cwd()}},options:[{kind:'allow_always',optionId:'never-select'},
    {kind:'reject_once',optionId:'decline'},{kind:'allow_once',optionId:'accept'}]}});return;`));
 const session=await openExternalImplementation({accountRoute:tool==='kimi'?'subscription':'existing_account',
   commandApproval:true,choice,workspace,directory,system:'Verify original work',rolePolicySource:'tongxu_implementation',
   executionKind:'fixture',candidateH:H,operation:join(f.root,'operation'),inputManifestSha256:'c'.repeat(64),timeoutMs:3000,
   checkRunning:()=>{},beforeTurn:async()=>{},beforeSendSync:()=>{},dispatchGate:effect=>effect()});
 try{
   const result=session.turn(canonical({task:'Verify original work'}),candidate);
   await Promise.race([respondOnce(session,decision),result.then(()=>assert.fail('reply before permission'))]);
   assert.equal((await result).decision,'no_change');
 }finally{await session.close();}
 assert.equal((await f.calls()).length,1);
 const saved=await readNativeAcpTurn(directory,workspace,tool,f.binary,{model:choice.model,effort:choice.effort});
 assert.equal(JSON.parse(saved.final).report,'Command decision consumed');
});
async function checkUnsentSetup(root:string,program:NonNullable<Parameters<typeof captureCorrectionBootstrap>[4]>){
 const directory=join(root,'operation','validation-correction','native'),reason='github_connection_unavailable';
 await writeFile(directory+'-bootstrap-failure.json',canonical({reason,automaticRetry:false,originalFilesPreserved:true}));
 const capture=()=>captureCorrectionBootstrap(directory,'before_input',reason,hash('unsent'),program);
 const proof=capture();
 assert.ok(proof.pid);assert.deepEqual(capture(),proof);
 const path=join(directory,'stdin.ndjson'),status=join(directory,'capture-status.json');
 const sent=await readFile(path,'utf8')+JSON.stringify(program.tool==='claude'?{type:'user'}:{jsonrpc:'2.0',method:'session/prompt',id:5})+'\n';
 const old=JSON.parse(await readFile(status,'utf8'));old.files['stdin.ndjson']=hash(sent);
 await writeFile(path,sent);await writeFile(status,canonical(old));
 assert.throws(capture,/implementation_validation_bootstrap_unknown/);
}
for(const tool of ['kimi','gemini','opencode'] as const)test(tool+' seals only setup before a correction input',async t=>{
 const f=await additionalFixture(t,tool,'refused'),workspace=join(f.root,'workspace'),operation=join(f.root,'operation');
 await mkdir(join(operation,'validation-correction'),{recursive:true});await mkdir(workspace,{mode:0o700});await git(workspace,['init','--quiet']);
 const selected=scope(),H='a'.repeat(40),program={tool,executable:f.binary,model:'fixture/model-next',effort:'future-depth',candidateH:H};
 const choice={...program,resolvedModel:null,settingsRevision:0,role:'implementer' as const,project:{
   account:selected.account.id,repository:selected.repository.id,nodeId:selected.repository.nodeId},catalogObservedAt:new Date().toISOString()};
 const session=await openExternalImplementation({accountRoute:tool==='kimi'?'subscription':'existing_account',choice,workspace,
   directory:join(operation,'validation-correction','native'),system:'Fixture correction',rolePolicySource:'tongxu_implementation',
   executionKind:'fixture',candidateH:H,operation,inputManifestSha256:hash('manifest'),timeoutMs:3000,checkRunning:()=>{},
   beforeTurn:async()=>{throw Error('github_connection_unavailable');},beforeSendSync:()=>assert.fail(),dispatchGate:()=>assert.fail()});
 try{await assert.rejects(session.turn('{}',{repository:'fixture/repo',H,B:H,pr:1,target:'main'}),/github_connection_unavailable/);}
 finally{await session.close();}
 await checkUnsentSetup(f.root,program);assert.equal((await f.calls()).length,0);
});
for(const tool of ['kimi','gemini','opencode'] as const)test(tool+' reports an original native refusal without accepting it as an implementation reply',async t=>{
 const f=await additionalFixture(t,tool,'refused'),workspace=join(f.root,'assigned'),directory=join(f.root,'native');
 await mkdir(workspace,{mode:0o700});await git(workspace,['init','--quiet']);
 const H='a'.repeat(40),candidate={repository:'fixture/project-1',pr:137,H,B:H,target:'main'};
 const selected=scope(),choice={tool,executable:f.binary,model:'fixture/model-next',effort:'future-depth',
   resolvedModel:null,settingsRevision:0,role:'implementer' as const,project:{account:selected.account.id,repository:selected.repository.id,nodeId:selected.repository.nodeId},
   catalogObservedAt:new Date().toISOString()};
 const implementationAI={revision:0,scope:selected,roles:{implementer:choice}};
 const accountRoute=tool==='kimi'?'subscription':'existing_account';
 const request={nativeExecution:'inherit',implementationAI,issue:{bodySha256:'b'.repeat(64)},workspaceRequest:{executionRoot:f.root}};
 const system='Carry out the assigned fixture work.',prompt={system},fixed={request,implementationAI,prompt};
 const manifest={...fixed,inputManifestSha256:hash(canonical(fixed))};
 const plan={implementationAI,workspace,candidate,billing:{mode:accountRoute==='subscription'?'existing_subscription_only':'selected_native_account'}};
 const input={task:{issue:request.issue},project:{candidateH:H,workspace}};
 const session=await openExternalImplementation({accountRoute,choice,workspace,directory,system,rolePolicySource:'tongxu_implementation',
   executionKind:'fixture',candidateH:H,operation:join(f.root,'operation'),inputManifestSha256:manifest.inputManifestSha256,timeoutMs:3000,
   checkRunning:()=>{},beforeTurn:async()=>{},beforeSendSync:()=>{},dispatchGate:effect=>effect()});
 try{await assert.rejects(session.turn(canonical(input),candidate),/native_model_refused/);}
 finally{await session.close();}
 const observed=await readExternalImplementationRefusal(request,plan,manifest,directory);
 assert.equal(observed?.message,'The fixture agent declined this original request.');
 assert.equal(observed?.provider,{kimi:'Moonshot',gemini:'Google',opencode:'fixture'}[tool]);
 assert.equal(observed?.candidateH,H);
 assert.equal(observed?.sessionId,session.sessionId);
 assert.equal((await f.calls()).length,1);
 await assert.rejects(readExternalImplementation(request,plan,manifest,directory),/native_model_refused/);
 await assert.rejects(readExternalImplementationRefusal(request,plan,manifest,directory,'0'.repeat(64)),/implementation_native_input_changed/);
});
test('Claude native project execution captures the selected account, structured output and original refusal',async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'tongxu-native-claude-project-')));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const executable=join(root,'claude.mjs'),workspace=join(root,'workspace'),directory=join(root,'native');
 await mkdir(workspace,{mode:0o700});
 await writeFile(join(workspace,'AGENTS.md'),'Read the local instructions before editing.');
 const source=`#!${process.execPath}
import {createInterface} from 'node:readline';
import {readFileSync,writeFileSync} from 'node:fs';
if(process.argv.includes('--version')){console.log('2.1.331 (Claude Code)');process.exit(0);}
if(process.argv.includes('--help')){console.log('--input-format --output-format --replay-user-messages --session-id --json-schema');process.exit(0);}
if(process.argv.includes('auth')){console.log(JSON.stringify({loggedIn:true,authMethod:'claude.ai',apiProvider:'firstParty',subscriptionType:'max'}));process.exit(0);}
if(['--safe-mode','--tools','--setting-sources','--strict-mcp-config','--permission-mode'].some(flag=>process.argv.includes(flag)))throw Error('unexpected_permission_override');
const id=process.argv[process.argv.indexOf('--session-id')+1],send=frame=>console.log(JSON.stringify(frame));
let original;
for await(const line of createInterface({input:process.stdin})){
 let m=JSON.parse(line);
 if(m.type==='control_response'){
  if(m.response.request_id!=='ask'||m.response.response.behavior!==(original.message.content==='accept'?'allow':'deny'))throw Error('wrong_decision');
  if(original.message.content==='accept'&&m.response.response.updatedInput.command!=='git status --short')throw Error('wrong_input');
  m=original;
 }
 if(m.type==='control_request'){
  send({type:'control_response',response:{request_id:m.request_id,subtype:'success',
    response:{claude_code_version:'2.1.331',current_permission_mode:'default',session_state:'idle',
      account:{apiProvider:'firstParty',tokenSource:'none'},models:[{value:'fixture-model'}]}}});
  continue;
 }
 if(m.session_id!==id||!readFileSync('AGENTS.md','utf8').startsWith('Read the local'))throw Error('wrong_native_project');
 if(!original)send({type:'user',session_id:id,uuid:m.uuid,message:m.message});
 if(!original&&['accept','decline'].includes(m.message.content)){
   original=m;
   send({type:'control_request',session_id:id,request_id:'ask',request:{subtype:'can_use_tool',tool_name:'Bash',
     input:{command:'git status --short'},tool_use_id:'cmd'}});
   continue;
 }
 send({type:'system',subtype:'init',session_id:id,model:'fixture-model',apiKeySource:'none',
   permissionMode:'default',tools:['Read','Edit','Bash'],mcp_servers:[]});
 const refused=m.message.content==='Refused fixture input';
 if(!refused)writeFileSync('change.txt','Edited by the native protocol fixture');
 send({type:'result',session_id:id,subtype:'success',is_error:false,terminal_reason:'completed',stop_reason:refused?'refusal':'end_turn',
   user_message_uuid:m.uuid,user_message_uuids:[m.uuid],queued_turn_count:0,
   ...(refused?{result:'Claude fixture declined the original request.'}:{structured_output:{report:'Native fixture complete'}})});
 send({type:'command_lifecycle',session_id:id,command_uuid:m.uuid,state:'completed'});
}
`;
 await writeFile(executable,source,{mode:0o700});
 const bound={directory,workspace,executable,choice:{model:'fixture-model',effort:null},
   resolvedModel:null,schema:{type:'object',properties:{report:{type:'string'}}}};
 let dispatches=0;
 const program={tool:'claude',executable,...bound.choice,candidateH:'f'.repeat(40)};
 const staging=join(root,'operation','validation-correction');
 await mkdir(staging,{recursive:true});
 const setup=await openNativeClaudeProject({...bound,implementation:true,directory:join(staging,'native'),timeoutMs:3000,
   schema:implementationOutputSchema(program.candidateH),beforeTurn:async()=>{throw Error('github_connection_unavailable');},
   beforeSendSync:()=>assert.fail(),checkRunning:()=>{},dispatchGate:()=>assert.fail()});
 try{await assert.rejects(setup.turn('unsent'),/github_connection_unavailable/);}finally{await setup.close();}
 await checkUnsentSetup(root,program);
 const session=await openNativeClaudeProject({...bound,timeoutMs:3000,beforeTurn:async()=>{},beforeSendSync:()=>{},
   checkRunning:()=>{},dispatchGate:effect=>{dispatches++;return effect();}});
 try{assert.equal(await session.turn('Fixture input'),JSON.stringify({report:'Native fixture complete'}));}
 finally{await session.close();}
 const result=await readNativeClaudeProject(bound);
 assert.equal(result.input,'Fixture input');
 assert.equal(result.provider,'Anthropic');
 assert.equal(result.billingRoute,'claude_subscription');
 assert.equal(dispatches,1);
 assert.equal(await readFile(join(workspace,'change.txt'),'utf8'),'Edited by the native protocol fixture');
 await assert.rejects(readNativeClaudeProject(bound,'refusal'),/claude_native_original_result_unverified/);
 const refused={...bound,directory:join(root,'refused-native')};
 const refusalSession=await openNativeClaudeProject({...refused,timeoutMs:3000,beforeTurn:async()=>{},beforeSendSync:()=>{},
   checkRunning:()=>{},dispatchGate:effect=>{dispatches++;return effect();}});
 try{await assert.rejects(refusalSession.turn('Refused fixture input'),/native_model_refused/);}
 finally{await refusalSession.close();}
 const refusal=await readNativeClaudeProject(refused,'refusal');
 assert.equal(refusal.input,'Refused fixture input');
 assert.equal(refusal.final,'Claude fixture declined the original request.');
 assert.equal(refusal.sessionId,refusalSession.sessionId);
 assert.equal(dispatches,2);
 for(const decision of ['accept','decline'] as const){
   const evidence={...bound,directory:join(root,'command-'+decision)};
   const db=new DatabaseSync(':memory:');
   const check=(effect?:()=>void)=>{
     db.exec('BEGIN IMMEDIATE');
     try{effect?.();db.exec('COMMIT');}catch(error){db.exec('ROLLBACK');throw error;}
   };
   const command=await openNativeClaudeProject({...evidence,implementation:true,commandApproval:true,timeoutMs:3000,
     beforeTurn:async()=>{},beforeSendSync:()=>{},checkRunning:check,checkCommand:()=>assert.ok(db.isTransaction),dispatchGate:effect=>effect()});
   const guarded={currentCommandApproval:command.currentCommandApproval,
     respondToCommandApproval:(digest:string,choice:'accept'|'decline')=>check(()=>command.respondToCommandApproval(digest,choice))};
   try{
     const result=command.turn(decision);
     await Promise.race([respondOnce(guarded,decision),result.then(()=>assert.fail('reply before permission'))]);
     assert.equal(await result,JSON.stringify({report:'Native fixture complete'}));
   }finally{await command.close();db.close();}
   assert.equal((await readNativeClaudeProject(evidence)).input,decision);
 }
 await assert.rejects(readNativeClaudeProject(refused),/claude_native_original_result_unverified/);
});
test('Kimi ACP empty terminal can be tied to the original native provider failure',()=>{
 const input='Preserve the actual input',promptId='original-prompt',agentId='main',turnId=0;
 const rows=[{type:'turn.prompt',agentId,turnId,promptId,time:1,origin:{kind:'user'},input:[{type:'text',text:input}]},
   {type:'turn.ended',agentId,turnId,time:2,reason:'failed',error:{name:'APIProviderQuotaExhaustedError',code:'provider.api_error',message:'Monthly quota used',retryable:false,details:{statusCode:429}}},
   {type:'prompt.completed',agentId,promptId,time:3,reason:'failed'}];
 const wire=(events:unknown[])=>Buffer.from(events.map(row=>JSON.stringify(row)).join('\n')+'\n');
 assert.equal(kimiOriginalProviderFailure(wire(rows),input)?.reason,'native_provider_subscription_quota_exhausted');
 assert.equal(kimiOriginalProviderFailure(wire(rows),input+' changed'),null);
 assert.equal(kimiOriginalProviderFailure(wire(rows.slice(0,2)),input),null);
 assert.equal(kimiOriginalProviderFailure(wire([rows[0],{...rows[1],turnId:1},rows[2]]),input),null);
});

test('formal peer has a project-scoped override, explicit revert and an independent impact prompt',async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'tongxu-formal-peer-settings-')));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const entries=(['codex','kimi','claude'] as const).map(tool=>({tool,path:join(root,tool)}));
  for(const entry of entries)await writeFile(entry.path,'#!/bin/sh\nexit 0\n',{mode:0o700});
  const config={root:join(root,'settings'),configured:entries,disabledMcpServers:[]};
  const probe=async(tool:AIProgram,path:string,directory:string):Promise<AIProvider>=>({
    id:tool,tool,path,version:'fixture',available:true,reason:null,authentication:'subscription',
    models:[{id:'catalog-model',resolvedId:null,name:'Catalog model',description:'',efforts:['max'],defaultEffort:null,isDefault:true}],
    observedAt:new Date().toISOString(),evidence:directory,
    capabilities:{readonlyMessages:true,scopedTools:tool==='codex',ownedControl:false,controlledReports:tool==='codex',impactReports:tool!=='codex'}
  });
  let settings=await AISettings.open(config,probe);t.after(()=>settings.close());
  await settings.scan(scope());
  const selection=(providerId:string)=>({providerId,model:'catalog-model',effort:'max'});
  const current=()=>withAIPreferences(settings.snapshot(scope()),()=>captureFormalReviewAI(scope().repository.fullName));
  await settings.change(scope(),{revision:0,role:'verifier_impact',choice:selection('kimi')});
  assert.equal(current().verifier_impact?.tool,'kimi');
  await assert.rejects(settings.change(scope(),{revision:1,role:'formal_peer',choice:selection('claude')}),/ai_role_tools_not_supported/);
  await settings.change(scope(),{revision:1,role:'formal_peer',choice:selection('codex')});
  const original=current();
  assert.equal(original.verifier_impact?.role,'formal_peer');
  assert.equal(original.verifier_impact?.effort,'max');
  assert.equal(settings.snapshot(scope()).roles.verifier_impact?.tool,'kimi');
  assert.equal(settings.snapshot(scope(2)).roles.formal_peer,undefined);
  const prompt=await settings.prompt('formal_peer',scope());
  const workflow=await readCodingWorkflowRevision(firstCodingWorkflowRevision);
  assert.ok('effectiveSystem' in prompt&&prompt.effectiveSystem?.includes('临时应急 · 同公司不同提示'));
  assert.equal(prompt.assembly.sha256,workflow.prompt('pr_review_impact').sha256);
  assert.notEqual(prompt.assembly.sha256,workflow.prompt('pr_review_correctness').sha256);
  await settings.close();settings=await AISettings.open(config,probe);
  assert.equal(current().verifier_impact?.tool,'codex');
  await settings.change(scope(),{revision:2,role:'formal_peer',choice:null});
  assert.equal(current().verifier_impact?.tool,'kimi');
  assert.equal(original.verifier_impact?.tool,'codex');
});
