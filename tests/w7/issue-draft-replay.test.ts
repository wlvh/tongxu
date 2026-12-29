import assert from 'node:assert/strict';
import test from 'node:test';
import {join} from 'node:path';
import {readFile,writeFile} from 'node:fs/promises';
import {ProjectWork} from '../../src/project-work.js';
import {ProjectWorkStore} from '../../src/project-work-store.js';
import {randomUUID} from 'node:crypto';
import {formalFixture} from '../w5/formal-round-fixture.js';
import {firstCodingWorkflowRevision} from '../../src/coding-workflow-source.js';
import {runProjectIssueDraft,readProjectIssueDraft} from '../../src/project-issue-draft.js';
import type {BoundedCodexSession} from '../../src/repair-native.js';

for(const mode of ['history','writer','author-refusal','plan-refusal','permission','stop','stop-running'] as const)
test('native draft and acceptance plan: '+mode,async t=>{
 const f=await formalFixture(t),bin=f.n.config.codexExecutable;
 const {H,repository}=f.live.candidate;
 const marker="if(mode==='host-unavailable'&&turn===1)";
 const code=(await readFile(bin,'utf8')).replace('context.candidate??=context.material.candidate;','context=context.taskAndEvidence??context;')
   .replace("approvalPolicy:'never'","approvalPolicy:'on-request'");
 const result="finish({candidateH:'"+H+"',...(m.params.outputSchema.properties.title?{title:'Export reports'}:{}),report:'Verify the download.'});return;";
 const action=mode.endsWith('refusal')?`if(!!m.params.outputSchema.properties.title===${mode==='author-refusal'}){
   emit({method:'turn/completed',params:{threadId:thread.id,turn:{id:current,status:'failed',error:{codexErrorInfo:'cyberPolicy',message:'Original draft refusal.'}}}});return;}`+result:
   mode==='stop-running'?'return;':
   mode==='permission'||mode==='stop'?`waiting=m;emit({id:'confirm',method:'item/commandExecution/requestApproval',params:{threadId:thread.id,turnId:current,itemId:'check-node',command:'node --version',cwd:thread.cwd}});return;`:result;
 assert.ok(code.includes(marker));
 await writeFile(bin,code.replace(marker,action+marker)
   .replace("rl.on('line',","let waiting;rl.on('line',")
   .replace("const m=JSON.parse(line);","let m=JSON.parse(line);if(!m.method&&m.id==='confirm'){if(m.result.decision!=='accept')throw Error('unexpected response');m=waiting;"+result+"}"));
 const requestId=randomUUID(),dir=join(f.root,requestId);
 const scope={repository:{id:1,nodeId:'fixture',fullName:repository,defaultHead:H},account:{id:2}};
 const store=await ProjectWorkStore.open(f.root);t.after(()=>store.close());
 const work=Object.assign(Object.create(ProjectWork.prototype),{store,issueProposals:new Map(),issueDraftRoot:()=>f.root,
   verify:async()=>{},selectedWorkflow:()=>{throw Error('must not select a new workflow');}});
 const goal='Export',body={requestId,goal};
 const read=()=>readProjectIssueDraft(dir,requestId,repository);
 const sessions:BoundedCodexSession[]=[];
 const run=()=>runProjectIssueDraft(dir,{requestId,repository,head:H,goal:'Export'},f.n.config,async()=>{},()=>{},
   s=>sessions.push(s),firstCodingWorkflowRevision,{objects:f.entry.objects,preference:'inherit'});
 const original=process.kill;
 const occupied=()=>t.mock.method(process,'kill',(pid:number,signal?:number|string)=>
   pid<0&&signal===0?true:original(pid,signal as NodeJS.Signals));
 if(mode==='stop'||mode==='stop-running'){
   const {git,exists}=await import('../../src/repair-workspace.js');
   await git(f.entry.objects,['remote','add','draft-fixture','https://github.com/'+repository+'.git']);
   t.mock.method(store,'settings',()=>({repositoryPath:f.entry.objects}));
   Object.assign(work,{config:{owner:{}},accepting:true,selectedWorkflow:()=>firstCodingWorkflowRevision,executor:async()=>f.n.config});
   const unrelated=randomUUID();
   const started=async(id:string)=>{
     assert.equal((await work.draftIssue(scope,{...body,requestId:id})).state,'running');
     const job=work.issueProposals.get(join(f.root,id));
     for(let i=0;i<500;i++){
       if(job.session?.controlState().currentTurnActive&&
          (mode==='stop-running'||job.session.currentCommandApproval()))return job;
       await new Promise(r=>setTimeout(r,10));
     }
     assert.fail('draft did not reach its requested state');
   };
   const other=await started(unrelated);
   const job=await started(requestId);
   assert.equal(!!(await work.issueDraftState(scope)).nativeCommand,mode==='stop');
   await work.stopIssueDraft(scope,requestId);
   await job.promise;
   assert.ok(other.session.controlState().currentTurnActive);
   assert.equal(store.issueProposal(scope as any,unrelated)?.stopped,0);
   assert.equal(await exists(join(dir,'plan')),false);
   const wire=await readFile(join(dir,'author/stdin.ndjson'),'utf8');
   assert.equal(wire.trim().split('\n').filter(l=>JSON.parse(l).method==='turn/start').length,1);
   await work.stopIssueDraft(scope,unrelated);await other.promise;
   const reopen=await ProjectWorkStore.open(f.root);t.after(()=>reopen.close());
   const restored=Object.assign(Object.create(ProjectWork.prototype),{store:reopen,issueProposals:new Map(),issueDraftRoot:()=>f.root});
   assert.equal((await restored.issueDraftState(scope)).state,'stopped');
   assert.equal((await restored.draftIssue(scope,body)).state,'stopped');
   assert.equal(await exists(join(dir,'plan')),false);
   assert.equal(await readFile(join(dir,'author/stdin.ndjson'),'utf8'),wire);
   assert.throws(()=>reopen.sealIssueProposal(scope as any,requestId,'0'.repeat(64)),/original_changed/);
   return;
 }
 if(mode==='writer'){
   const mock=occupied();
   try{await assert.rejects(run(),/project_issue_draft_original_changed/);}finally{mock.mock.restore();}
   assert.equal(sessions.length,1);assert.equal((await read())?.state,'pending_or_unknown');return;
 }
 if(mode.endsWith('refusal')){
   await assert.rejects(run(),/native_model_cyber_policy_refused/);
   const reply=await read();
   assert.equal(Reflect.get(reply!,'refusal')?.message,'Original draft refusal.');assert.equal(reply?.state,'refused');
   assert.equal(sessions.length,mode==='author-refusal'?1:2);
   assert.deepEqual(await read(),reply);return;
 }
 if(mode==='permission'){
   const pending=run();
   for(const i of [0,1]){
     for(let n=0;n<500&&!sessions[i]?.currentCommandApproval();n++)
       await Promise.race([pending.then(()=>assert.fail('no permission')),new Promise(r=>setTimeout(r,10))]);
     const s=sessions[i]!,request=s.currentCommandApproval()!;
     assert.ok(request.allowOnce);
     assert.throws(()=>s.respondToCommandApproval('0'.repeat(64),'accept'),/native_command_approval_changed/);
     s.respondToCommandApproval(request.sha256,'accept');
     assert.throws(()=>s.respondToCommandApproval(request.sha256,'accept'),/native_command_approval_changed/);
   }
   await pending;
 }else await run();
 const result1=await read();assert.equal(result1?.state,'ready');
 const before=await f.calls(),mock=occupied();
 if(mode==='history'){
   // Both authors have returned, but the workbench has not committed the draft receipt.
   store.registerIssueProposal(scope as any,requestId,goal,H,firstCodingWorkflowRevision);
   const reopen=await ProjectWorkStore.open(f.root);t.after(()=>reopen.close());
   work.store=reopen;
   assert.equal(reopen.issueProposal(scope as any,requestId)?.workflow_revision,firstCodingWorkflowRevision);
   assert.throws(()=>reopen.registerIssueProposal(scope as any,requestId,goal,H,'a'.repeat(40)),/original_changed/);
   assert.equal((await work.issueDraftState(scope)).needsSeal,true);
   await assert.rejects(work.beginIssuePublication(scope,{requestId}),/original_changed/);
   await assert.rejects(work.draftIssue(scope,{requestId:randomUUID(),goal,sealOnly:true}),/original_changed/);
   assert.equal((await work.draftIssue(scope,{...body,sealOnly:true})).bodySha256,result1.bodySha256);
   assert.equal((await work.issueDraftState(scope)).needsSeal,undefined);
   assert.deepEqual(await work.beginIssuePublication(scope,{requestId}),{publicationPending:true});
   assert.deepEqual(await f.calls(),before);
 }
 try{
   assert.deepEqual(await read(),result1);
   for(const seat of ['author','plan']){
     const path=join(dir,seat,'exit.json'),exit=await readFile(path);
     await writeFile(path,'{}');
     assert.equal((await read())?.state,'pending_or_unknown');
     await writeFile(path,exit);
   }
   assert.deepEqual(await read(),result1);assert.deepEqual(await f.calls(),before);
 }finally{mock.mock.restore();}
});
