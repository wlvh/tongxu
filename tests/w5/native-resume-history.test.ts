import test, {type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {mkdtemp, mkdir, readFile, realpath, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {canonical} from '../../src/comparison.js';
import {readImplementationResult} from '../../src/implementation-owner-feedback.js';
import {endedNativeTimeout} from '../../src/implementation-readonly-failure.js';
import {hash} from '../../src/snapshot.js';
import {BoundedCodexSession, verifyCapturedImplementationResume} from '../../src/repair-native.js';
import {ownedProcessGroupEnded, takeRetainedWorkspace} from '../../src/repair-workspace.js';

async function processGroup(t:TestContext){
  const child=spawn(process.execPath,['-e','setInterval(()=>{},10000)'],{detached:true,stdio:'ignore'});
  const closed=once(child,'close');
  t.after(async()=>{child.kill();await closed;});
  await once(child,'spawn');
  assert.equal(ownedProcessGroupEnded(child.pid),false);
  return child.pid!;
}

// A real, unrelated process occupies the group number in this archived
// transcript. No PID recycling, model call or clock manipulation is needed.
async function supplement(t:TestContext){
  const root=await mkdtemp(join(await realpath(tmpdir()),'tx-resume-'));
  t.after(()=>rm(root,{force:true,recursive:true}));
  const directory=join(root,'implementer'),history=join(root,'native-timeout-read-'+randomUUID());
  const resumed=join(root,'supplement-recovery/native'),workspace=join(root,'workspace');
  for(const dir of [directory,history,resumed,join(workspace,'.git')])await mkdir(dir,{recursive:true});
  const writer=await processGroup(t),lookup=await processGroup(t);
  const candidate={kind:'local-git' as const,repository:'local/project-repair',pr:null,H:'a'.repeat(40),B:'a'.repeat(40),target:'main'};
  const threadId=randomUUID(),sessionId=randomUUID(),turn=randomUUID();
  const binding={schemaVersion:1 as const,protocol:'codex-app-server/thread-turn-v1' as const,runtimeVersion:'fixture',
    sourceKind:'fixture' as const,role:'implementer' as const,run:root,candidate,threadId,sessionId,workspace,
    turnIds:[turn],inputManifestSha256:hash('original'),promptSha256:hash('input'),scopeSource:'fixture',arrangementSource:'fixture'};
  const thread={id:threadId,sessionId,cwd:workspace,cliVersion:'fixture',ephemeral:false,status:{type:'idle'},turns:[{id:turn,status:'interrupted'}]};
  const settings={workspace,billingRoute:'chatgpt_subscription',model:'fixture',modelProvider:'fixture'};
  const launch={command:process.execPath,cwd:workspace};
  const lookupRequest={id:2,method:'thread/read',params:{threadId,includeTurns:true}};
  const lookupReply={id:2,result:{thread}};
  const wire=(rows:object[])=>rows.map(row=>JSON.stringify(row)).join('\n')+'\n';
  const files:Record<string,string>={};
  const save=async(dir:string,name:string,data:unknown,sealed=true)=>{
    const path=join(dir,name),bytes=typeof data==='string'?data:JSON.stringify(data);
    if(sealed)files[path]=hash(bytes);
    await writeFile(path,bytes);
  };
  for(const [dir,pid] of [[directory,writer],[history,lookup]] as const){
    const stdin=dir===history?wire([{method:'initialize'},{method:'initialized'},lookupRequest]):wire([{method:'turn/start'}]);
    const stdout=dir===history?wire([lookupReply]):'';
    await save(dir,'process.json',{pid,status:'spawn_attempted'});
    await save(dir,'exit.json',{code:0,signal:null,at:'2026-01-01T00:00:00.000Z'},false);
    await save(dir,'stdin.ndjson',stdin,dir===history);
    await save(dir,'stdout.ndjson',stdout,dir===history);
    await save(dir,'stderr.txt','',false);
    await save(dir,'capture-status.json',{status:'complete',failure:null,files:{
      'stdin.ndjson':hash(stdin),'stdout.ndjson':hash(stdout),'stderr.txt':hash('')}},false);
  }
  await save(directory,'binding.json',binding);
  await save(directory,'native-project.json',settings);
  await save(directory,'native-boundary-failure.json',{reason:'executor_wait_timeout',stage:'turn_rejected',turnIds:[turn]});
  await save(directory,'launch.json',launch);
  const interruption={directory,history,files,sameSupplement:true as const};
  await save(resumed,'implementation-resume.json',{interruption,proofSha256:hash(canonical(interruption))},false);
  await save(resumed,'launch.json',launch,false);
  const sent=[lookupRequest,{id:3,method:'thread/resume',params:{threadId,cwd:workspace,excludeTurns:true}},
    {...lookupRequest,id:4},{id:5,method:'turn/start'}];
  const replies=Buffer.from(wire([lookupReply,{id:3,result:{...settings,thread}},{...lookupReply,id:4}]));
  const read=()=>verifyCapturedImplementationResume(resumed,{...binding,turnIds:[randomUUID()],nativeResumeReplyId:3},sent,replies);
  return {root,workspace,writer,binding,interruption,read};
}

test('reused process groups do not invalidate a recorded supplement resume, but changed originals still do',async t=>{
  const {interruption,read}=await supplement(t);
  await read();
  for(const dir of [interruption.directory,interruption.history]){
    const exit=join(dir,'exit.json'),original=await readFile(exit);
    await writeFile(exit,JSON.stringify({code:1,signal:null}));
    await assert.rejects(read);
    await rm(exit);
    await assert.rejects(read);
    await writeFile(exit,original);
  }
  await read();
  await writeFile(join(interruption.directory,'binding.json'),'{}');
  await assert.rejects(read,/native_resume_original_scope_changed/);
});

test('a clean-looking replacement exit cannot stand in for the sealed supplement receipt',async t=>{
  const {interruption,root,binding}=await supplement(t);
  const plan={operationRoot:root,sha256:hash('plan')},operation=randomUUID(),requestSha256=hash('request');
  const {directory,history}=interruption,{sessionId}=binding;
  const files:Record<string,string>={...interruption.files};
  for(const dir of [directory,history]){
    for(const name of ['exit.json','capture-status.json','stdin.ndjson','stdout.ndjson','stderr.txt']){
      const path=join(dir,name);
      files[path]=hash(await readFile(path));
    }
  }
  const proof={record:{files,operation,requestSha256,operationRoot:root,planSha256:plan.sha256,sessionId,
    nativeDirectory:directory,history,failureKind:endedNativeTimeout},observation:{checkId:randomUUID()}};
  const ref={nativeDirectory:join(root,'supplement-recovery/native'),sessionId,capture:interruption,proofSha256:hash(canonical(proof))};
  const state={phase:'returned',operation,plan,requestSha256,supplementRecovery:{ref,proof},
    result:{sessionId,status:'completed',nativeSessionResumed:true,completeCapture:true,supplementRecovery:ref}};
  for(const dir of [directory,history]){
    const exit=join(dir,'exit.json'),original=await readFile(exit);
    await writeFile(exit,JSON.stringify({code:0,signal:null,at:'2026-01-02T00:00:00.000Z'}));
    await assert.rejects(readImplementationResult(state),/implementation_validation_original_changed/);
    await writeFile(exit,original);
  }
  proof.observation.checkId=randomUUID();
  await assert.rejects(readImplementationResult(state),/implementation_supplement_recovery_binding_changed/);
});

test('an active original writer blocks live resume and lease transfer before any dispatch',async t=>{
  const {root,workspace,writer,binding,interruption}=await supplement(t);
  const lock=join(workspace,'.git/tongxu-writer.json');
  const lease={operation:root,generation:randomUUID(),controllerPid:writer,status:'held' as const};
  await writeFile(lock,JSON.stringify(lease));
  let dispatched=0,launched=0;
  await assert.rejects(BoundedCodexSession.start({
    executable:process.execPath,directory:join(root,'retry'),operation:root,candidate:binding.candidate,role:'implementer',
    system:'fixture',inputManifestSha256:binding.inputManifestSha256,scopeSource:'fixture',arrangementSource:'fixture',
    disabledMcpServers:[],allowedInstructionSources:[],timeoutMs:1000,executionKind:'fixture',
    nativeProject:{workspace,resumeInterruptedFrom:interruption},beforeTurn:async()=>{},
    beforeNativeLaunch(){launched++;throw Error('unexpected launch');},
    dispatchGate(){dispatched++;throw Error('unexpected dispatch');}
  }),/native_resume_original_scope_changed/);
  assert.throws(()=>takeRetainedWorkspace(workspace,lease),/writer_active_or_unknown/);
  assert.equal(await readFile(lock,'utf8'),JSON.stringify(lease));
  assert.equal(launched,0);
  assert.equal(dispatched,0);
});
