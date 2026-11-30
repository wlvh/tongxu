import test from 'node:test';
import type {AIProgram} from '../../src/ai-programs.js';
import assert from 'node:assert/strict';
import {cp,readFile,mkdtemp,realpath,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {hash} from '../../src/snapshot.js';
import {parseAIModels,requireModelChoice,codexModelList,type AIProvider} from '../../src/ai-catalog.js';
import {AISettings,captureFormalReviewAI,withAIPreferences,currentAIChoice,participantWithAI} from '../../src/ai-settings.js';
import {capturedCodexModels,checkCodexSelected,codexTurnChoice,codexThreadChoice,recordedCodexTurnChoice,claudeChoiceArgs} from '../../src/ai-execution.js';
import {captureImplementationAI,parseImplementationAI,implementationChoice} from '../../src/implementation-ai.js';
import {setup as receiverFixture} from '../w3/receiver-fixture.js';
import {formalFixture} from '../w5/formal-round-fixture.js';
import {FormalReviewControls} from '../../src/formal-review-controls.js';
import {FormalReviews} from '../../src/formal-review-store.js';
import {ProjectWork} from '../../src/project-work.js';
import {canonical} from '../../src/comparison.js';
import {startWorkbench} from '../../src/workbench.js';
import {firstCodingWorkflowRevision,readCodingWorkflowRevision} from '../../src/coding-workflow-source.js';
import {randomUUID} from 'node:crypto';

const scope=(id=1)=>({account:{id:7},repository:{id,nodeId:'R_'+id,fullName:'fixture/project-'+id}});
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
 const files=await Promise.all(initial.sources.map(async entry=>[entry.path,hash(await readFile(join(packages,next,entry.path)))]));
 const nextDigest=hash(canonical(files));
 await writeFile(join(packages,'releases.json'),canonical({[next]:nextDigest}));
 const workflowPackage=(selected=revision)=>readCodingWorkflowRevision(selected,packages);
 t.mock.method(FormalReviews.prototype,'forEntry',(id:string)=>{
   assert.equal(id,'installed');checked++;
   return [{operation,item:release.item,resourcesSettled:true,terminal:{result:{status:'pass'}},
     request:{candidate,project:{objects:release.plan.objects,demonstrationFixture:false,...workTest},executionKind:kind,
       workflowReview:{correctness:{revision:provedRevision,packageSha256:provedRevision===next?nextDigest:initial.identity.packageSha256}},
       material,...(linked?{projectWork,projectCombination:combination,projectWorkTest:workTest}:{})}}];
 });
 const catalog=await FormalReviewControls.installedWorkflowCatalog(ref,sources,async()=>live);
 const proof=()=>catalog.workflowReleaseProof(revision,c.H,hash('runtime'));
 assert.equal(await proof(),null);kind='native_capture';
 assert.equal(await catalog.workflowReleaseProof(revision,c.B,hash('runtime')),null);
 if(mode==='controller'){
   const settings=await AISettings.open({root:join(business.root,'scoped-default'),configured:[],disabledMcpServers:[]},undefined,undefined,workflowPackage);
   t.after(()=>settings.close());
   const requestId=randomUUID(),businessScope=scope(2);
   await settings.checkWorkflow(businessScope,{requestId,mode:'first-adoption'},async()=>{},async()=>({main:revision,firstMerged:true}));
   const result=await settings.activateWorkflow(businessScope,{checkRequestId:requestId,revision},async()=>{},proof);
   assert.equal(result.evidence.operation,operation);
   assert.notEqual(settings.workflowRevision(scope(1)),settings.workflowRevision(businessScope));
   const nextRequest=randomUUID();
   await settings.checkWorkflow(businessScope,{requestId:nextRequest,mode:'upstream-main'},async()=>{},async()=>({main:next,firstMerged:true}));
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
 const app=await startWorkbench(workbenchPath,runtime,{formalSourceReader:async()=>live,workflowUpstream:async()=>({main,firstMerged:true}),workflowPackage,
   githubReader:async()=>({query:async (op,variables)=>{
     const installation=op==='project'&&variables.id===install.nodeId;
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
   }})});
 t.after(()=>app.close());
 const url=new URL(app.url),request=async(route:string,body?:object,expected=200)=>{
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
 const nextRequest=randomUUID(); main=next;
 const choice=await request(checkRoute,{requestId:nextRequest,mode:'upstream-main'});
 assert.equal(choice.selectedRevision,next);assert.equal(choice.packageSha256,nextDigest);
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
 assert.equal((await request('/api/ai-settings/workflow/engineering_owner')).assembly.revision,next);
 assert.equal((await workflowPackage(revision)).prompt('engineering_owner').sha256,initial.prompt('engineering_owner').sha256);
 const checks=checked;
 assert.deepEqual(await request(activate,{checkRequestId:nextRequest,revision:next}),upgraded);
 assert.equal(checked,checks);
 await request(activate,{checkRequestId:requestId,revision},503);

});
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
  const fixed={...missing,packageSha256:candidate.identity.packageSha256,reason:'coding_workflow_controls_pending',initialCheck:missing};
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
    testReport:'Only the settings proof contract is exercised here.'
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
    const adopted=await settings.activateWorkflow(selected,input,current,async revision=>{assert.equal(revision,input.revision);return evidence;});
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
  let main='a'.repeat(40),firstMerged=true,observations=0,packageAvailable=true;
  const dependencies:NonNullable<Parameters<typeof startWorkbench>[2]>={
    githubReader:async()=>({query:async op=>({
      status:200,headers:{},provenance:'gh-http-body',
      body:JSON.stringify({data:op==='projects'?{account:{...account,projects:{nodes:[repo],pageInfo:{hasNextPage:false,endCursor:null}}}}:{account,repository:repo}})
    })}),
    workflowUpstream:async()=>{observations++;return {main,firstMerged};},
    workflowPackage:revision=>packageAvailable?readCodingWorkflowRevision(revision):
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

test('implementer is a distinct Codex setting; frozen project selection does not impose an Owner Issue number',async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'tongxu-implementer-setting-')));t.after(()=>rm(root,{recursive:true,force:true}));
 const codex=join(root,'codex'),claude=join(root,'claude');for(const file of [codex,claude])await writeFile(file,'#!/bin/sh\nexit 0\n',{mode:0o700});
 const probe=async(tool:AIProgram,path:string,directory:string):Promise<AIProvider>=>({id:path===codex?'codex':path===claude?'claude':hash(path),tool,path,version:'fixture',available:[codex,claude].includes(path),reason:null,authentication:'subscription',models:['model-a','model-b'].map(id=>({id,resolvedId:null,name:id,description:'fixture',efforts:['max'],defaultEffort:'max',isDefault:false})),observedAt:new Date().toISOString(),capabilities:{readonlyMessages:true,scopedTools:true,ownedControl:true},evidence:directory});
 const settings=await AISettings.open({root:join(root,'settings'),configured:[{tool:'codex',path:codex},{tool:'claude',path:claude}],disabledMcpServers:[]},probe);t.after(()=>settings.close());await settings.scan(scope());
 await settings.change(scope(),{revision:0,role:'issue_owner',choice:{providerId:'codex',model:'model-b',effort:'max'}});withAIPreferences(settings.snapshot(scope()),()=>assert.equal(captureImplementationAI(scope().repository.fullName),undefined));
 await assert.rejects(settings.change(scope(),{revision:1,role:'implementer',choice:{providerId:'claude',model:'model-a',effort:'max'}}),/implementer_codex/);
 await settings.change(scope(),{revision:1,role:'implementer',choice:{providerId:'codex',model:'model-a',effort:'max'}});const frozen=withAIPreferences(settings.snapshot(scope()),()=>captureImplementationAI(scope().repository.fullName))!;
 await settings.change(scope(),{revision:2,role:'implementer',choice:{providerId:'codex',model:'model-b',effort:'max'}});
 const request={implementationAI:frozen,adoptedScope:{source:'https://github.com/fixture/project-1/issues/9#issuecomment-101'},issue:{number:74}},plan={implementationAI:frozen};withAIPreferences(settings.snapshot(scope()),()=>assert.equal(implementationChoice(request,plan,{implementationAI:frozen})!.model,'model-a'));
 withAIPreferences(settings.snapshot(scope()),()=>assert.throws(()=>captureImplementationAI('fixture/another-project'),/outside_project/));
 assert.throws(()=>parseImplementationAI({...frozen,roles:{implementer:{...frozen.roles.implementer!,tool:'claude'}}}),/implementer_codex/);
 assert.throws(()=>implementationChoice(request,{implementationAI:settings.snapshot(scope())}),/original_model_changed/);
 assert.equal(implementationChoice({},{}),undefined);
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
