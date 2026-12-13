import assert from 'node:assert/strict';
import test from 'node:test';
import {join} from 'node:path';
import {readFile,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {formalFixture} from '../w5/formal-round-fixture.js';
import {firstCodingWorkflowRevision} from '../../src/coding-workflow-source.js';
import {runProjectIssueDraft,readProjectIssueDraft} from '../../src/project-issue-draft.js';
import type {BoundedCodexSession} from '../../src/repair-native.js';

for(const mode of ['history','writer','author-refusal','plan-refusal','permission'] as const)
test('native draft and acceptance plan: '+mode,async t=>{
 const f=await formalFixture(t),bin=f.n.config.codexExecutable;
 const {H,repository}=f.live.candidate;
 const marker="if(mode==='host-unavailable'&&turn===1)";
 const code=(await readFile(bin,'utf8')).replace('context.candidate??=context.material.candidate;','context=context.taskAndEvidence??context;')
   .replace("approvalPolicy:'never'","approvalPolicy:'on-request'");
 const result="finish({candidateH:'"+H+"',...(m.params.outputSchema.properties.title?{title:'Export reports'}:{}),report:'Verify the download.'});return;";
 const action=mode.endsWith('refusal')?`if(!!m.params.outputSchema.properties.title===${mode==='author-refusal'}){
   emit({method:'turn/completed',params:{threadId:thread.id,turn:{id:current,status:'failed',error:{codexErrorInfo:'cyberPolicy',message:'Original draft refusal.'}}}});return;}`+result:
   mode==='permission'?`waiting=m;emit({id:'confirm',method:'item/commandExecution/requestApproval',params:{threadId:thread.id,turnId:current,itemId:'check-node',command:'node --version',cwd:thread.cwd}});return;`:result;
 assert.ok(code.includes(marker));
 await writeFile(bin,code.replace(marker,action+marker)
   .replace("rl.on('line',","let waiting;rl.on('line',")
   .replace("const m=JSON.parse(line);","let m=JSON.parse(line);if(!m.method&&m.id==='confirm'){if(m.result.decision!=='accept')throw Error('unexpected response');m=waiting;"+result+"}"));
 const dir=join(f.root,'issue'),requestId=randomUUID();
 const read=()=>readProjectIssueDraft(dir,requestId,repository);
 const sessions:BoundedCodexSession[]=[];
 const run=()=>runProjectIssueDraft(dir,{requestId,repository,head:H,goal:'Export'},f.n.config,async()=>{},()=>{},
   s=>sessions.push(s),firstCodingWorkflowRevision,{objects:f.entry.objects,preference:'inherit'});
 const original=process.kill;
 const occupied=()=>t.mock.method(process,'kill',(pid:number,signal?:number|string)=>
   pid<0&&signal===0?true:original(pid,signal as NodeJS.Signals));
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
