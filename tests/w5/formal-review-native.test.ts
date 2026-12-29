import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {fixture} from './repair-fixture.js';
import {BoundedCodexSession,readRepairSession} from '../../src/repair-native.js';
import {formalVerificationSchema,formalReviewSchema} from '../../src/formal-review-contract.js';
import {hash} from '../../src/snapshot.js';

test('bounded original fact turns have immutable prefix originals and keep the same actually owned native context for synthesis',async t=>{
 const f=await fixture(t,'',false),script=await readFile(f.config.codexExecutable,'utf8');await writeFile(f.config.codexExecutable,script.replace("if(m.params.outputSchema.properties.verdict){","if(m.params.outputSchema.properties.assessments){finish(context.nextReport);return;}if(m.params.outputSchema.properties.verdict){"));
 const operation=join(f.root,'formal-native');await mkdir(operation);const candidate=JSON.parse(await readFile(f.plan,'utf8')).candidate,system='Explicit bounded formal fact protocol fixture; no actual model.',batchSha256=hash('exact whole batch'),nextReport={candidateH:candidate.H,batchSha256,report:'Full synthetic factual verification, not production acceptance.',assessments:[{id:'F1',decision:'refuted',report:'Fixture counterevidence',evidence:['fixture:source']},{id:'F2',decision:'confirmed',report:'Fixture evidence',evidence:['fixture:caller']}]};
 const session=await BoundedCodexSession.start({executable:f.config.codexExecutable,directory:join(operation,'fact'),operation,candidate,role:'verifier_fact',system,inputManifestSha256:hash('actual fixed manifest'),scopeSource:'explicit fixture scope',disabledMcpServers:[],allowedInstructionSources:[],timeoutMs:3000,executionKind:'fixture'});t.after(async()=>{await session.close();await rm(f.root,{recursive:true,force:true});});
 await session.turn(JSON.stringify({candidate,nextReport}),candidate,formalVerificationSchema);const first=await session.snapshotCompletedTurn(),firstRawHash=hash(first.originals['stdout.ndjson']!);assert.equal(first.wholeProcessCompleted,false);assert.equal(first.ownedContextCanContinue,true);assert.equal(first.binding.role,'verifier_fact');assert.equal(first.report.assessments.length,2);
 await session.turn(JSON.stringify({candidate,nextReport:{...nextReport,report:'Synthesis in this same context after the independent impact report.'}}),candidate,formalVerificationSchema);const second=await session.snapshotCompletedTurn();assert.equal(second.binding.sessionId,first.binding.sessionId);assert.equal(second.binding.threadId,first.binding.threadId);assert.notEqual(second.turnId,first.turnId);assert.equal(second.binding.turnIds.length,2);assert.equal(hash(first.originals['stdout.ndjson']!),firstRawHash);assert.ok(second.originals['stdout.ndjson']!.subarray(0,first.originals['stdout.ndjson']!.length).equals(first.originals['stdout.ndjson']!));
 await session.close();const closed=await readRepairSession(join(operation,'fact'));assert.equal(closed.turns.length,2);assert.equal(closed.binding.sessionId,first.binding.sessionId);
});

test('formal reviewer output remains the native reviewer role and a missing-coverage PASS is rejected',async t=>{
 const f=await fixture(t,'',false),script=await readFile(f.config.codexExecutable,'utf8');await writeFile(f.config.codexExecutable,script.replace("if(m.params.outputSchema.properties.verdict){","if(m.params.outputSchema.properties.reviewedInputSha256){finish(context.nextReport);return;}if(m.params.outputSchema.properties.verdict){"));
 const operation=join(f.root,'formal-review');await mkdir(operation);const candidate=JSON.parse(await readFile(f.plan,'utf8')).candidate,session=await BoundedCodexSession.start({executable:f.config.codexExecutable,directory:join(operation,'review'),operation,candidate,role:'reviewer',system:'Explicit formal reviewer fixture',inputManifestSha256:hash('manifest'),scopeSource:'fixture:review',disabledMcpServers:[],allowedInstructionSources:[],timeoutMs:3000,executionKind:'fixture'});t.after(async()=>{await session.close();await rm(f.root,{recursive:true,force:true});});
 const nextReport={candidateH:candidate.H,reviewedInputSha256:hash('complete material'),verdict:'PASS',report:'Explicit incomplete PASS fixture',findings:[],coverageGaps:['The caller was not read'],ownerQuestions:[]};await assert.rejects(session.turn(JSON.stringify({candidate,nextReport}),candidate,formalReviewSchema),/formal_pass_has_unresolved_work/);await assert.rejects(session.snapshotCompletedTurn(),/formal_pass_has_unresolved_work|not_complete/);
});

for(const mode of ['upgrade','changed-session','changed-thread-version','fresh-mismatch'] as const)
test('formal native reviewer keeps the original thread identity across a CLI upgrade: '+mode,async t=>{
 const f=await fixture(t),executable=f.config.codexExecutable,operation=join(f.root,'review');
 const initial=join(operation,'round-1-correctness-initial'),continued=initial+'-continued';
 const workspace=join(operation,'checkout');
 await mkdir(workspace,{recursive:true});
 const candidate={kind:'github-pr' as const,repository:'fixture/upgrade',pr:2,H:'a'.repeat(40),B:'b'.repeat(40),target:'main'};
 const material=hash('same candidate'),options={executable,operation,candidate,role:'reviewer' as const,
   system:'Synthetic reviewer',inputManifestSha256:material,scopeSource:'fixture',arrangementSource:'fixture',
   disabledMcpServers:[],allowedInstructionSources:[],formalMaterialPaging:true as const,timeoutMs:3000,
   executionKind:'fixture' as const,beforeTurn:async()=>{},dispatchGate:<T>(send:()=>T)=>send()};
 const project={workspace,formalReview:true as const};
 const launch=(resume:boolean)=>BoundedCodexSession.start({...options,directory:resume?continued:initial,
   nativeProject:resume?{...project,resumeCompletedFrom:initial}:project});
 const script=(await readFile(executable,'utf8'))
   .replace("source:'appServer',cliVersion:","source:'appServer',ephemeral:false,cliVersion:")
   .replace("if(m.params.outputSchema.properties.verdict){","if(m.params.outputSchema.properties.verdict){finish(context.taskAndEvidence);return;")
   .replace("if(m.method==='thread/start')",`if(m.method==='thread/read'||m.method==='thread/resume'){
     const load=k=>JSON.parse(fs.readFileSync(${JSON.stringify(initial)}+'/'+k+'.json','utf8'));
     const saved=load('thread'),binding=load('binding');
     thread=saved.thread;
     turn=1;
     if(m.method==='thread/resume'){
       if(${mode==='changed-session'})thread.sessionId='other-session';
       if(${mode==='changed-thread-version'})thread.cliVersion='0.999.0';
       emit({id:m.id,result:saved});return;
     }
     const items=[{type:'userMessage',content:[{type:'text',text:load('inputs')[0].input}]},
       {type:'agentMessage',phase:'final_answer',text:load('turn-1-final').final.text}];
     emit({id:m.id,result:{thread:{...thread,status:{type:'idle'},turns:[{id:binding.turnIds[0],status:'completed',items}]}}});
     return;
   }if(m.method==='thread/start')`);
 const upgraded=script.replace(/codex-cli [0-9.\w-]+/,'codex-cli 0.999.0');
 assert.notEqual(upgraded,script);
 await writeFile(executable,mode==='fresh-mismatch'?upgraded:script);
 if(mode==='fresh-mismatch'){
   await assert.rejects(launch(false),/native_root_identity_mismatch/);
   return;
 }
 const send=async(resume:boolean)=>{
   const session=await launch(resume);
   try{
     await session.turn(JSON.stringify({candidateH:candidate.H,reviewedInputSha256:material,verdict:'PASS',
       report:resume?'Second report':'First report',findings:[],coverageGaps:[],ownerQuestions:[]}),candidate,formalReviewSchema);
     return await session.snapshotCompletedTurn();
   }finally{await session.close();}
 };
 const first=await send(false);
 await writeFile(executable,upgraded);
 if(mode==='upgrade'){
   const second=await send(true);
   assert.equal(second.binding.runtimeVersion,first.binding.runtimeVersion);
   assert.equal(second.binding.threadId,first.binding.threadId);
   assert.equal(second.binding.sessionId,first.binding.sessionId);
   assert.equal(JSON.parse((await readFile(join(continued,'executable.json'),'utf8'))).version,'codex-cli 0.999.0');
   assert.equal((await readRepairSession(continued)).turns.length,1);
 }else await assert.rejects(launch(true),/native_resume_identity_changed/);
 const sent=(await readFile(join(continued,'stdin.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line).method);
 assert.deepEqual(sent.filter(m=>m==='thread/resume'||m==='thread/start'||m==='turn/start'),
   mode==='upgrade'?['thread/resume','turn/start']:['thread/resume']);
});
