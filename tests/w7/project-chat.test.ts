import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,realpath,writeFile,readFile,readdir,rm,appendFile,stat,link,unlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {startWorkbench} from '../../src/workbench.js';
import {ProjectChat} from '../../src/project-chat.js';
import {chatId} from '../../src/project-chat-contract.js';
import {supplementPlanningDirectory} from '../../src/project-supplement-planning.js';
import {readReviewedSupplement} from '../../src/project-supplement-review.js';
import type {GitHubReaderFactory} from '../../src/github-projects.js';
import {hash} from '../../src/snapshot.js';
import {canonical} from '../../src/comparison.js';
import type {AIProvider} from '../../src/ai-catalog.js';
import {BoundedCodexSession,projectSecretarySchema,secretarySchema,isSecretaryOutputSchema} from '../../src/repair-native.js';

async function fixture(t:test.TestContext,mode='normal'){
  const root=await realpath(await mkdtemp(join(tmpdir(),'tongxu-project-chat-'))),trace=join(root,'trace.ndjson'),binary=join(root,'codex.mjs');await writeFile(trace,'');
  const code=`#!${process.execPath}
import fs from 'node:fs';import readline from 'node:readline';
const trace=${JSON.stringify(trace)},mode=${JSON.stringify(mode)},emit=x=>process.stdout.write(JSON.stringify(x)+'\\n'),log=x=>fs.appendFileSync(trace,JSON.stringify(x)+'\\n');
if(process.argv.includes('--version')){console.log('codex-cli 0.163.0-alpha.10.2');process.exit(0)}
let thread,turn,context,toolReplies=0,observationIds=[],commentBodies=[];
const query=index=>emit({id:'query-'+index,method:'item/tool/call',params:{threadId:thread.id,turnId:turn,callId:'query-'+index,tool:mode==='budget-overrun'&&index===25?'tongxu_project_item':'tongxu_project_info',namespace:null,arguments:mode==='budget-overrun'&&index===25?{kind:'issues',number:999}:{}}});
const queryComments=(index,args)=>emit({id:'comments-'+index,method:'item/tool/call',params:{threadId:thread.id,turnId:turn,callId:'comments-'+index,tool:'tongxu_project_comments',namespace:null,arguments:args}});
const finish=observation=>{
const counts={'citation-one':1,'citation-empty':0,'citation-nine':9};
const references=mode.startsWith('citation-')?observationIds.slice(0,counts[mode]??8):[observation.observationId];
if(mode==='citation-invalid-hex')references[0]='invalid-hex';
if(mode==='citation-unobserved')references[0]='f'.repeat(64);
const report={candidateH:mode==='citation-wrong-candidate'?'wrong-candidate':context.candidate.H,report:'明确测试回答：'+context.question+'；历史问题：'+(context.conversation[0]?.question??'无')+'；历史完整回答：'+(context.conversation[0]?.answer??'无')+(mode==='comments'?'；评论原文：'+commentBodies.join(' | '):'')+(mode==='grow-history'&&!context.conversation.length?'x'.repeat(195*1024):''),observationIds:references};
if(mode==='grow-history-boundary'&&!context.conversation.length){
  const oldHistory=[{question:context.question,answer:report.report,status:'completed'}];
  report.report+='x'.repeat(192*1024-7-Buffer.byteLength(JSON.stringify(oldHistory)));
}
const item={id:'answer',type:'agentMessage',phase:mode==='partial'?'commentary':'final_answer',text:JSON.stringify(report)};emit({method:'item/completed',params:{threadId:thread.id,turnId:turn,completedAtMs:100,item}});emit({method:'turn/completed',params:{threadId:thread.id,turn:{id:turn,status:'completed',rootTurnId:turn,items:[item],itemsView:'full',error:null}}});};
const lines=readline.createInterface({input:process.stdin});
lines.on('line',line=>{const m=JSON.parse(line);if(!m.method&&typeof m.id==='string'){if(m.error)return;const observation=JSON.parse(m.result.contentItems[0].text);if(mode==='comments'){log({kind:'comment-result',observation});commentBodies.push(...observation.data.comments.map(c=>c.body));toolReplies++;if(toolReplies===1){queryComments(2,{kind:'issues',number:9,page:2,cursor:observation.data.nextCursor});return;}if(toolReplies===2){queryComments(3,{kind:'pulls',number:65});return;}finish(observation);return;}if(mode.startsWith('citation-')){observationIds.push(observation.observationId);toolReplies++;if(toolReplies===21){finish(observation);return;}query(toolReplies+1);return;}if(mode==='time-budget'){log({kind:'time-result',observation});toolReplies++;if(toolReplies<3){const gate=trace+'.time-'+toolReplies,waiting=setInterval(()=>{if(fs.existsSync(gate)){clearInterval(waiting);query(toolReplies+1);}},5);return;}finish(observation);return;}if(mode.startsWith('budget-')){log({kind:'tool-result',budget:observation.toolBudget});toolReplies++;if(mode==='budget-aware'&&observation.toolBudget?.remaining===0){finish(observation);return;}query(toolReplies+1);return;}finish(observation);return;}if(!('id'in m))return;let result={};
if(m.method==='model/list')result={data:[{model:'fixture-astra',displayName:'Fixture Astra',supportedReasoningEfforts:[{reasoningEffort:'max'}],defaultReasoningEffort:'max'}],nextCursor:null};
if(m.method==='account/read')result={account:{type:'chatgpt'}};
if(m.method==='account/rateLimits/read')result={ordinaryUsageAllowed:mode!=='quota'};
if(m.method==='config/read')result={config:{mcp_servers:{},web_search:'disabled',model_provider:'openai',service_tier:'default',features:Object.fromEntries(process.argv.filter(x=>x.startsWith('features.')).map(x=>[x.slice(9).split('=')[0],x.split('=')[1]==='true']))}};
if(m.method==='thread/start'){thread={id:'project-fixture-'+process.pid,sessionId:'project-fixture-'+process.pid,cwd:m.params.cwd,reasoningEffort:m.params.config?.model_reasoning_effort??'xhigh',source:'appServer',cliVersion:'0.163.0-alpha.10.2',parentThreadId:null,forkedFromId:null};log({kind:'tools',tools:m.params.dynamicTools.map(t=>t.name),instructions:m.params.developerInstructions});emit({id:m.id,result:{thread,model:mode==='wrong-selected-model'?'wrong':m.params.model??'fixture-default',reasoningEffort:thread.reasoningEffort,cwd:thread.cwd,modelProvider:'openai',approvalPolicy:'never',sandbox:{type:'readOnly',networkAccess:false},instructionSources:[]}});emit({method:'thread/started',params:{thread}});return;}
if(m.method==='turn/start'){turn='project-turn';context=JSON.parse(m.params.input[0].text);log({kind:'input',schema:m.params.outputSchema,context,model:m.params.model,effort:m.params.effort,effectiveEffort:m.params.effort??thread.reasoningEffort});emit({id:m.id,result:{turn:{id:turn}}});emit({method:'turn/started',params:{threadId:thread.id,turn:{id:turn,status:'inProgress',items:[],rootTurnId:turn}}});observationIds=[context.initialObservation.observationId];if(mode==='hold'||mode==='timeout'||mode.startsWith('hold-first')&&context.question==='查看已有开发进度')return;if(mode.startsWith('grow-history')&&!context.conversation.length){
  const waiting=setInterval(()=>{if(fs.existsSync(trace+'.release-answer')){clearInterval(waiting);finish(context.initialObservation);}},5);
  return;
}
if(mode==='comments'){queryComments(1,{kind:'issues',number:9});return;}if(mode.startsWith('citation-')){query(1);return;}if(mode.startsWith('budget-')||mode==='time-budget'){query(1);return;}emit({id:'query-1',method:'item/tool/call',params:{threadId:thread.id,turnId:turn,callId:'query-1',tool:mode==='forbidden'?'shell':'tongxu_project_info',namespace:null,arguments:{}}});return;}
if(m.method==='turn/interrupt'){
  log({kind:'interrupt'});emit({id:m.id,result:{}});
  const interrupted=()=>emit({method:'turn/completed',params:{threadId:thread.id,turn:{id:turn,status:'interrupted',rootTurnId:turn,items:[],itemsView:'full',error:null}}});
  // Acknowledge the interrupt, then make the turn fail while close is waiting for the process.
  if(mode==='hold-first-slow-close')lines.once('close',()=>{interrupted();setTimeout(()=>{},500);});
  else interrupted();
  return;
}
emit({id:m.id,result});});
`;
  await writeFile(binary,code,{mode:0o700});let account=7,offline=false,offlineChecks=0,projectReadsUntilOffline=Infinity;
  let pauseProjectRead:(()=>Promise<void>)|undefined;
  const pauseNextProjectRead=()=>{
    let entered!:()=>void,release!:()=>void;
    const started=new Promise<void>(resolve=>{entered=resolve;}),paused=new Promise<void>(resolve=>{release=resolve;});
    pauseProjectRead=async()=>{entered();await paused;};
    return {started,release};
  };
  const repo=(id:number)=>({id,nodeId:'R_'+id,full_name:'fixture/project-'+id,description:'Explicit project fixture',private:true,archived:false,defaultBranchRef:id===2?null:{name:'main',target:{oid:'a'.repeat(40)}},updated_at:'2026-10-30T00:00:00Z'});
  const reader:GitHubReaderFactory=async()=>({query:async(op,v)=>{if(mode==='budget-overrun')await appendFile(trace,JSON.stringify({kind:'read-op',op,args:v})+'\n');if(op==='project'&&pauseProjectRead){const pause=pauseProjectRead;pauseProjectRead=undefined;await pause();}if(op==='project'&&--projectReadsUntilOffline===0)offline=true;if(offline){offlineChecks++;throw new Error('github_connection_unavailable');}
    const selected=repo(v.id==='R_2'?2:1),pull=op==='pull_comments',commentId=pull?3:v.before?1:2;
    const comments={number:v.number,comments:{totalCount:pull?1:2,edges:[{cursor:'comment-'+commentId,node:{databaseId:commentId,author:pull?null:{login:'fixture'},createdAt:'2026-10-30T00:00:00Z',updatedAt:'2026-10-31T00:00:00Z',url:'https://github.com/'+selected.full_name+'/'+(pull?'pull':'issues')+'/'+v.number+'#issuecomment-'+commentId,body:pull?'PR ordinary conversation':'Issue comment '+commentId}}],pageInfo:{hasPreviousPage:!pull&&!v.before,startCursor:'comment-'+commentId}}};
    return {status:200,headers:{},provenance:'gh-http-body',body:JSON.stringify({data:op==='projects'?{account:{id:account,login:'fixture',projects:{nodes:[repo(1),repo(2)],pageInfo:{hasNextPage:false,endCursor:null}}}}:{account:{id:account,login:'fixture'},repository:{...selected,...(op==='issue_comments'||op==='pull_comments'?{item:comments}:{})}}})};}});
  const plan={schemaVersion:1,kind:'tongxu-local-workbench',title:'Project chat fixture',goal:'No task registration required',sources:[],githubProjects:true,aiSettings:{root:join(root,'ai-settings'),configured:[{tool:'codex',path:binary}],disabledMcpServers:[]},projectSecretary:{root:join(root,'chats'),codexExecutable:binary,disabledMcpServers:[],allowedInstructionSources:[],timeoutMs:mode==='timeout'?1000:3000,billing:'existing_subscription_only',executionKind:'fixture'}},path=join(root,'workbench.json');await writeFile(path,JSON.stringify(plan));
  const launch=async()=>{const app=await startWorkbench(path,undefined,{githubReader:reader,aiProbe:async(tool,path,directory):Promise<AIProvider>=>({id:hash(JSON.stringify([tool,path])).slice(0,24),tool,path,version:'explicit fixture',available:path===binary,reason:path===binary?null:'explicit_fixture_not_selected',authentication:'subscription',models:[{id:'fixture-astra',resolvedId:null,name:'Fixture Astra',description:'Explicit fixture',efforts:['max'],defaultEffort:'max',isDefault:true}],defaults:{model:'fixture-default',effort:'xhigh',source:'codex_config_read'},observedAt:new Date().toISOString(),capabilities:{readonlyMessages:true,scopedTools:tool==='codex',ownedControl:tool==='codex'},evidence:directory})}),u=new URL(app.url),auth={Authorization:'Bearer '+u.hash.slice(1)};let ended=false;const close=async()=>{if(!ended){ended=true;await app.close();}};const headers=(id=1)=>({...auth,'X-Tongxu-Account':String(account),'X-Tongxu-Project':String(id)});await fetch(u.origin+'/api/github/projects',{headers:auth});return {app,u,auth,headers,close,get:async(path:string,id=1)=>{const r=await fetch(u.origin+path,{headers:headers(id)});return {status:r.status,data:await r.json() as any};},post:async(path:string,body:any,id=1)=>{const r=await fetch(u.origin+path,{method:'POST',headers:{...headers(id),Origin:u.origin,'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,data:await r.json() as any};}};};
  const current=await launch();t.after(async()=>{await current.close();await rm(root,{recursive:true,force:true});});
  const logs=async()=>((await readFile(trace,'utf8')).trim().split('\n').filter(Boolean).map(x=>JSON.parse(x)));
  const wait=async(id:string,predicate:(messages:any[])=>boolean)=>{for(let n=0;n<150;n++){const r=await current.get('/api/project-secretary/conversations/'+id);if(predicate(r.data.messages??[]))return r.data;await new Promise(r=>setTimeout(r,25));}throw new Error('fixture_chat_timeout');};
  const waitForInput=async(question:string)=>{
    for(let n=0;n<120;n++){
      if((await logs()).some(r=>r.kind==='input'&&r.context.question===question))return;
      await new Promise(r=>setTimeout(r,25));
    }
    assert.fail('the fixture did not receive the expected model input');
  };
  return {...current,root,path,plan,logs,wait,waitForInput,launch,setOffline:(v:boolean)=>{offline=v;},offlineOnProjectRead:(number:number)=>{projectReadsUntilOffline=number;},offlineChecks:()=>offlineChecks,pauseNextProjectRead,setAccount:(v:number)=>{account=v;}};
}
const question=(text='当前项目有哪些待办？',parent:string|null=null,conversationId=randomUUID())=>({requestId:randomUUID(),conversationId,parent,question:text});
for(const [legacy,limit] of [[false,null],[true,null],[false,'members'],[false,'bytes']] as const)
test('an unsent shared receipt continues with the verified successor and keeps its original targets, legacy='+legacy+(limit?', full '+limit:''),async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'tongxu-shared-continuation-')));
  const scope={account:{id:7},repository:{id:1,nodeId:'R_1',fullName:'fixture/repo'}} as Parameters<ProjectChat['list']>[0];
  const target=(source:string)=>({source,requestId:randomUUID(),task:'task-'+source,operation:randomUUID()});
  const a=target('A'),oldB=target('B-prior'),currentB=target('B-current'),conversationId=randomUUID(),originalId=randomUUID();
  let replacement=false,checks=0,stateUnavailable=false;
  const reviewed:string[]=[];
  const chat=await ProjectChat.open({root,codexExecutable:process.execPath,disabledMcpServers:[],allowedInstructionSources:[],
    timeoutMs:3000,billing:'existing_subscription_only',executionKind:'fixture'},async()=>{},async()=>{},{
    targets:async()=>({supplementTargets:[]}),
    registered:async(_scope,target)=>[a,oldB,currentB].some(candidate=>canonical(candidate)===canonical(target)),
    read:async()=>({ready:false,successful:false}),
    work:async()=>assert.fail('continuation must not send a member input'),
    review:async(_scope,_target,id,_text,check)=>{check();reviewed.push(id);return {state:'reviewed'};},
    cancel:async()=>assert.fail('original receipts must remain'),
    group:{
      state:async()=>{
        if(stateUnavailable)throw new Error('github_connection_unavailable');
        return {state:'awaiting_requirements'};
      },
      review:async(_scope,_group,_member,claim)=>{claim();return {state:'awaiting_requirements'};},
      verify:async()=>assert.fail('the original never had a common verdict'),
      continuedMembers:async(_scope,group)=>{
        const member=group.members.find(row=>row.target.source===oldB.source);
        return replacement&&member?[{member:member.id,target:currentB,proofSha256:'a'.repeat(64),check:()=>{checks++;}}]:[];
      }
    }
  });
  t.after(async()=>{await chat.drain();await rm(root,{recursive:true,force:true});});
  const text=limit==='bytes'?'测'.repeat(8192):'Generate large reports in the background before download.';
  await chat.receiveSupplement(scope,{conversationId,requestId:originalId,targets:[a,oldB],text});
  const saved=chat.supplementGroup(scope,originalId)!;
  const saveLegacyIds=(group:typeof saved)=>{
    const db=new DatabaseSync(join(root,'conversations.sqlite'),{enableForeignKeyConstraints:false});
    try{
      db.exec('BEGIN');
      for(const member of group.members){
        const original=hash(canonical([group.id,canonical(member.target)])).slice(0,32);
        db.prepare('UPDATE task_supplement_members SET member=? WHERE member=?').run(original,member.id);
        db.prepare('UPDATE task_supplements SET id=? WHERE id=?').run(original,member.id);
      }
      db.exec('COMMIT');
    }finally{db.close();}
  };
  if(legacy)saveLegacyIds(saved);
  else assert.ok(saved.members.every(member=>chatId(member.id)));
  const anchor=chat.supplementGroup(scope,originalId)!.members.find(member=>member.target.source===a.source)!;
  if(legacy)assert.match(anchor.id,/^[a-f0-9]{32}$/);
  await chat.reviewSupplement(scope,anchor.id);
  assert.deepEqual(reviewed,[anchor.id]);
  const compiled='supplement-'+anchor.id;
  assert.equal(supplementPlanningDirectory(root,{requestId:compiled}),join(root,'supplement-planning',compiled));
  assert.equal(await readReviewedSupplement(root,{repository:scope.repository.fullName,target:a,
    H1:'a'.repeat(40),requestId:compiled,text},'fixture'),null);
  if(legacy){
    await assert.rejects(chat.cancelSupplement(scope,'f'.repeat(32)),/project_supplement_invalid/);
    const cancelledId=randomUUID();
    await chat.receiveSupplement(scope,{conversationId,requestId:cancelledId,targets:[a,oldB],text});
    saveLegacyIds(chat.supplementGroup(scope,cancelledId)!);
    const extra=chat.supplementGroup(scope,cancelledId)!.members[0]!;
    assert.match(extra.id,/^[a-f0-9]{32}$/);
    assert.equal((await chat.cancelSupplement(scope,extra.id)).newModelInputs,0);
  }
  await chat.reviewSupplementGroup(scope,originalId,anchor.id);
  const original=chat.supplementGroup(scope,originalId)!;
  const additional=()=>chat.receiveSupplement(scope,{conversationId,requestId:randomUUID(),targets:[a,oldB],text});
  if(limit){
    // Leave no room for another independent copy of this same request.
    for(let n=0;n<(limit==='members'?15:6);n++)await additional();
    await assert.rejects(additional(),/project_supplement_history_limit/);
  }
  replacement=true;
  const [first,repeated]=await Promise.all([chat.reviewSupplementGroup(scope,originalId,anchor.id),
    chat.reviewSupplementGroup(scope,originalId,anchor.id)]);
  assert.deepEqual(first,repeated);
  const successor=Reflect.get(first,'continuedBy');
  assert.ok(successor&&successor!==originalId);
  assert.equal(checks,1);
  if(limit){
    assert.equal(Reflect.get(first,'newModelInputs'),0);
    await assert.rejects(additional(),/project_supplement_history_limit/);
    assert.deepEqual(await chat.reviewSupplementGroup(scope,originalId,anchor.id),first);
  }
  assert.deepEqual(chat.supplementGroup(scope,originalId),original);
  const continued=chat.supplementGroup(scope,successor)!;
  assert.equal(continued.text,text);
  assert.deepEqual(continued.members.map(member=>canonical(member.target)).sort(),[a,currentB].map(canonical).sort());
  assert.ok(continued.members.every(member=>chatId(member.id)));
  stateUnavailable=true;
  const unavailable=(await chat.conversation(scope,conversationId)).sharedSupplements?.find(group=>group.id===successor);
  assert.equal(unavailable?.state,'pending_or_unknown');
  assert.equal(unavailable?.reason,'github_connection_unavailable');
  assert.equal(unavailable?.continuedFrom,originalId);
  assert.deepEqual(unavailable?.members,continued.members);
  assert.equal(unavailable?.decision,undefined);
  stateUnavailable=false;
  const cancelled=await chat.cancelSupplement(scope,continued.members[1]!.id);
  assert.equal(cancelled.newModelInputs,0);
  assert.equal((await chat.cancelSupplement(scope,continued.members[1]!.id)).duplicate,true);
  const view=await chat.conversation(scope,conversationId);
  assert.equal(view.sharedSupplements?.find(group=>group.id===originalId)?.state,'continued');
  assert.equal(view.sharedSupplements?.find(group=>group.id===successor)?.continuedFrom,originalId);
  await assert.rejects(chat.verifySupplementGroup(scope,originalId),/binding_changed/);
});
test('automatic supplement admission and duplicate Continue share the same saved request',async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'tongxu-supplement-admission-')));
  const scope={account:{id:7},repository:{id:1,nodeId:'R_1',fullName:'fixture/repo'}} as Parameters<ProjectChat['list']>[0];
  const target={source:'A',requestId:randomUUID(),task:'task-A',operation:randomUUID()};
  const first=randomUUID(),second=randomUUID(),conversationId=randomUUID(),coveringCandidate='a'.repeat(40);
  let reading!:()=>void,allowRead!:()=>void,preparing!:()=>void,allowRegistration!:()=>void;
  const readStarted=new Promise<void>(resolve=>{reading=resolve;});
  const readAllowed=new Promise<void>(resolve=>{allowRead=resolve;});
  const preparingStarted=new Promise<void>(resolve=>{preparing=resolve;});
  const registrationAllowed=new Promise<void>(resolve=>{allowRegistration=resolve;});
  const sent:string[]=[];
  const chat=await ProjectChat.open({root,codexExecutable:process.execPath,disabledMcpServers:[],allowedInstructionSources:[],timeoutMs:3000,billing:'existing_subscription_only',executionKind:'fixture'},
    async()=>{},async()=>{},{
      targets:async()=>({supplementTargets:[{...target,title:'A'}]}),
      registered:async(_scope,saved)=>canonical(saved)===canonical(target),
      read:async(_scope,_target,compiled,_text,id)=>{
        if(id===first)return compiled?{successful:true,H1:null,coveringCandidate}:{ready:true};
        if(!compiled){reading();await readAllowed;return {ready:true};}
        return {resumable:!sent.includes(compiled)};
      },
      work:async(_scope,_target,id,_text,check)=>{
        check();
        if(id==='supplement-'+second){preparing();await registrationAllowed;check();}
        sent.push(id);return id;
      },
      cancel:async()=>assert.fail('no receipt was cancelled')
    });
  t.after(async()=>{allowRead();allowRegistration();await chat.drain();await rm(root,{recursive:true,force:true});});
  await chat.receiveSupplement(scope,{requestId:first,text:'First clarification',conversationId,target});
  await chat.receiveSupplement(scope,{requestId:second,text:'Second clarification',conversationId,target});
  await chat.processSupplements(scope,target);
  const automatic=chat.processSupplements(scope,target);
  await readStarted;
  const firstClick=chat.processSupplements(scope,target,true);
  allowRead();
  await preparingStarted;
  const secondClick=chat.processSupplements(scope,target,true);
  allowRegistration();
  const replies=await Promise.all([automatic,firstClick,secondClick]);
  assert.ok(replies.every(reply=>reply.originalRequestsRetained));
  assert.deepEqual(sent,['supplement-'+first,'supplement-'+second]);
});
test('late formal supplement handoff fences concurrent formal repair and fails closed after proof loss',async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'tongxu-late-chat-')));
  const scope={account:{id:7},repository:{id:1,nodeId:'R_1',fullName:'fixture/repo'}} as Parameters<ProjectChat['list']>[0];
  const target={source:'A',requestId:randomUUID(),task:'task-A',operation:randomUUID()};
  const requestId=randomUUID(),text='Review finished after the checkpoint.',conversationId=randomUUID();
  const original={operation:'formal-a',round:1,H:'a'.repeat(40),sessionId:'original-session',report:{decision:'no_change'}};
  let proof=true,compete=false,sendCount=0;
  const chat=await ProjectChat.open({root,codexExecutable:process.execPath,disabledMcpServers:[],allowedInstructionSources:[],timeoutMs:3000,billing:'existing_subscription_only',executionKind:'fixture'},
    async()=>{},async()=>{}, {targets:async()=>({supplementTargets:[{...target,title:'A'}]}),registered:async(_scope,saved)=>canonical(saved)===canonical(target),read:async(_scope,_target,compiled)=>{
      if(compete){compete=false;chat.repairInbox(scope,target,'newer-formal',1,[requestId]);}
      return {ready:!compiled,resumable:!!compiled,...(proof?{endedRepair:original}:{})};
    },work:async(_scope,_target,_id,_text,check)=>{check();sendCount++;assert.throws(()=>chat.repairInbox(scope,target,'racing-formal',1),/formal_repair_supplement_ordinary_active_or_unknown/);throw Error('fixture_registration_interrupted');},cancel:async()=>assert.fail('the original receipt was delivered')});
  t.after(async()=>{await chat.drain();await rm(root,{recursive:true,force:true});});
  await chat.receiveSupplement(scope,{requestId,text,conversationId,target});
  const snapshot=chat.repairInbox(scope,target,original.operation,1);
  await chat.processSupplements(scope,target);assert.equal(sendCount,0);
  compete=true;
  await assert.rejects(chat.processSupplements(scope,target,true),/formal_repair_supplement_already_reserved/);
  assert.equal(sendCount,0);
  original.operation='newer-formal';
  await assert.rejects(chat.processSupplements(scope,target,true),/fixture_registration_interrupted/);
  assert.equal(sendCount,1);
  proof=false;
  await chat.processSupplements(scope,target,true);assert.equal(sendCount,1);
  await assert.rejects(chat.cancelSupplement(scope,requestId),/formal_repair_supplement_already_reserved/);
  assert.deepEqual(snapshot.map(row=>row.text),[text]);
});
test('normal project secretary reads both ordinary comment kinds, pages and verified history without opening old queues',async t=>{
  const f=await fixture(t,'comments');
  const plan={...f.plan,sources:[{id:'unavailable',title:'Unavailable legacy source',store:join(f.root,'absent-queue'),item:'b'.repeat(64)}]};
  await f.close();await writeFile(f.path,JSON.stringify(plan));const app=await f.launch();
  try{
    const q=question('当前工作已交付什么，还有什么待做？请以当前有效记录为准。');
    assert.equal((await app.post('/api/project-secretary/ask',q)).status,202);
    let state:any;
    for(let n=0;n<150;n++){state=await app.get('/api/project-secretary/conversations/'+q.conversationId);if(state.data.messages?.[0]?.status==='completed')break;await new Promise(r=>setTimeout(r,25));}
    const message=state.data.messages[0];assert.equal(message.status,'completed');assert.match(message.answer,/Issue comment 2 \| Issue comment 1 \| PR ordinary conversation/);
    const observations=JSON.parse(await readFile(join(f.root,'chats',q.requestId,'observations.json'),'utf8'));
    assert.equal(observations.length,4);assert.deepEqual(observations.slice(1).map((o:any)=>o.observation.data.hasNext),[true,false,false]);
    assert.deepEqual(observations.slice(1).map((o:any)=>o.observation.toolBudget.remaining),[23,22,21]);
    for(const o of observations.slice(1)){assert.equal(o.tool,'tongxu_project_comments');assert.equal(o.id,hash(canonical(o.observation)));}
    const logs=await f.logs();assert.ok(logs.find(x=>x.kind==='tools').tools.includes('tongxu_project_comments'));assert.equal(logs.filter(x=>x.kind==='input').length,1);
    assert.equal((await app.post('/api/project-secretary/ask',q)).status,202);await app.close();
    const cold=await f.launch();try{const restored=await cold.get('/api/project-secretary/conversations/'+q.conversationId);assert.equal(restored.data.messages[0].answer,message.answer);assert.deepEqual(restored.data.messages[0].receipt,message.receipt);assert.equal((await f.logs()).filter(x=>x.kind==='input').length,1);}finally{await cold.close();}
  }finally{await app.close();}
});
test('a project with no registered task supports two saved turns, full history, duplicate rejection and cold re-entry',async t=>{
  const f=await fixture(t),a=question();assert.equal((await f.get('/api/project-secretary')).data.available,true);
  const replies=await Promise.all([f.post('/api/project-secretary/ask',a),f.post('/api/project-secretary/ask',a)]);assert.ok(replies.some(r=>r.status===202));
  const first=await f.wait(a.conversationId,m=>m[0]?.status==='completed');assert.equal((await f.logs()).filter(x=>x.kind==='input').length,1);
  assert.equal((await f.post('/api/project-secretary/ask',{...a,question:'不能换原问题'})).status,503);
  const b=question('请根据上一个回答继续解释',a.requestId,a.conversationId);assert.equal((await f.post('/api/project-secretary/ask',b)).status,202);const second=await f.wait(a.conversationId,m=>m[1]?.status==='completed');assert.ok(second.messages[1].answer.includes(first.messages[0].answer));
  const inputs=(await f.logs()).filter(x=>x.kind==='input');assert.equal(inputs.length,2);assert.equal(inputs[1].context.conversation[0].answer,first.messages[0].answer);
  assert.equal((await f.get('/api/project-secretary/conversations/'+a.conversationId,2)).status,503);assert.equal((await f.post('/api/project-secretary/ask',a,2)).status,503);
  await f.close();const reopened=await f.launch();try{const restored=await reopened.get('/api/project-secretary/conversations/'+a.conversationId);assert.equal(restored.data.messages[1].answer,second.messages[1].answer);assert.equal((await f.logs()).filter(x=>x.kind==='input').length,2);}finally{await reopened.close();}
});
test('an empty GitHub repository uses no invented commit and can still converse',async t=>{
  const f=await fixture(t),q=question('帮我梳理项目规划');assert.equal((await f.post('/api/project-secretary/ask',q,2)).status,202);
  let result:any;for(let i=0;i<120;i++){result=await f.get('/api/project-secretary/conversations/'+q.conversationId,2);if(result.data.messages?.[0]?.status==='completed')break;await new Promise(r=>setTimeout(r,25));}
  assert.equal(result.data.messages[0].status,'completed');const input=(await f.logs()).find(x=>x.kind==='input').context;assert.equal(input.candidate.kind,'project-conversation');assert.equal(input.candidate.H,'');assert.equal(input.candidate.pr,null);
});
for(const mode of ['quota','partial','forbidden'])test(mode+' never becomes a full answer or an automatic repeat',async t=>{
  const f=await fixture(t,mode),q=question();assert.equal((await f.post('/api/project-secretary/ask',q)).status,202);const final=await f.wait(q.conversationId,m=>m[0]&&!m[0].active);assert.notEqual(final.messages[0].status,'completed');assert.equal(final.messages[0].answer,null);const before=(await f.logs()).filter(x=>x.kind==='input').length;assert.equal(before,mode==='quota'?0:1);
  assert.equal((await f.post('/api/project-secretary/ask',q)).status,202);assert.equal((await f.logs()).filter(x=>x.kind==='input').length,before);
});
test('stop uses the owned turn, remains available without GitHub, and preserves incomplete history',async t=>{
  const f=await fixture(t,'hold'),q=question();await f.post('/api/project-secretary/ask',q);for(let i=0;i<120;i++){if((await f.logs()).some(x=>x.kind==='input'))break;await new Promise(r=>setTimeout(r,25));}
  f.setOffline(true);
  const withdrawal=await f.post('/api/project-secretary/stop',{requestId:q.requestId,withdrawQueued:true});
  assert.deepEqual([withdrawal.status,withdrawal.data.error],[409,'project_chat_withdrawal_state_changed']);
  assert.equal((await f.logs()).filter(x=>x.kind==='interrupt').length,0);
  const stopped=await f.post('/api/project-secretary/stop',{requestId:q.requestId});assert.equal(stopped.status,200);f.setOffline(false);
  const state=await f.wait(q.conversationId,m=>m[0]?.status==='interrupted');assert.equal(state.messages[0].answer,null);assert.equal((await f.logs()).filter(x=>x.kind==='input').length,1);assert.equal((await f.logs()).filter(x=>x.kind==='interrupt').length,1);
});
test('a queued withdrawal that loses to automatic claim leaves the running native turn alone',async t=>{
  const f=await fixture(t,'hold'),first=question('正在处理的第一条'),next=question('后台即将领取的第二条',first.requestId,first.conversationId);
  assert.equal((await f.post('/api/project-secretary/ask',first)).status,202);
  await f.waitForInput(first.question);
  assert.equal((await f.post('/api/project-secretary/ask',next)).data.status,'queued');
  assert.equal((await f.post('/api/project-secretary/stop',{requestId:first.requestId})).status,200);
  await f.waitForInput(next.question);

  f.setOffline(true);
  const stale=await f.post('/api/project-secretary/stop',{requestId:next.requestId,withdrawQueued:true});
  assert.deepEqual([stale.status,stale.data.error],[409,'project_chat_withdrawal_state_changed']);
  assert.equal((await f.logs()).filter(x=>x.kind==='interrupt').length,1);
  await assert.rejects(readFile(join(f.root,'chats',next.requestId,'stop-request.json')),{code:'ENOENT'});
  f.setOffline(false);
  const original=await f.wait(first.conversationId,m=>m[1]?.status==='running');
  assert.equal(original.messages[1].id,next.requestId);
  assert.equal((await f.post('/api/project-secretary/stop',{requestId:next.requestId})).status,200);
  await f.wait(first.conversationId,m=>m[1]?.status==='interrupted');
  assert.equal((await f.logs()).filter(x=>x.kind==='interrupt').length,2);
});
for(const {check,nativeState,cold} of [
  {check:2,nativeState:'not_started',cold:true},
  {check:5,nativeState:'ended',cold:false},
])test('a queued question can continue with its original ID after a verified pre-input outage ('+nativeState+')',async t=>{
  const f=await fixture(t,'hold-first-slow-close'),first=question('查看已有开发进度');
  assert.equal((await f.post('/api/project-secretary/ask',first)).status,202);
  await f.waitForInput(first.question);
  const next=question('继续核对这个项目',first.requestId,first.conversationId);
  assert.equal((await f.post('/api/project-secretary/ask',next)).data.status,'queued');
  // Checks after the stop are auto-claim, pre-launch, after initialization,
  // native tool gate, and the native check just before the first input.
  f.offlineOnProjectRead(check);
  assert.equal((await f.post('/api/project-secretary/stop',{requestId:first.requestId})).status,200);
  const chats=join(f.root,'chats'),db=new DatabaseSync(join(chats,'conversations.sqlite'),{readOnly:true});
  try{
    const row=db.prepare('SELECT phase,problem,owner,pid FROM messages WHERE id=?');
    for(let i=0;i<150&&!row.get(next.requestId)?.problem;i++)await new Promise(r=>setTimeout(r,25));
    assert.deepEqual({...row.get(next.requestId)},{phase:'queued',problem:'github_connection_unavailable',owner:null,pid:null});
  }finally{db.close();}
  const attempts=(await readdir(chats)).filter(name=>name.startsWith(next.requestId+'.unstarted-'));
  assert.equal(attempts.length,1);
  const attempt=join(chats,attempts[0]!);
  const proof=JSON.parse(await readFile(join(attempt,'outcome.json'),'utf8'));
  assert.deepEqual([proof.status,proof.nativeProcessState,proof.automaticResend],['queued',nativeState,false]);
  if(nativeState==='ended'){
    const wire=(await readFile(join(attempt,'native','stdin.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line));
    assert.ok(wire.some(entry=>entry.method==='thread/start'));
    assert.ok(!wire.some(entry=>entry.method==='turn/start'));
  }
  assert.deepEqual((await f.logs()).filter(x=>x.kind==='input').map(x=>x.context.question),[first.question]);

  f.setOffline(false);
  if(cold)await f.close();
  const resumed=cold?await f.launch():f,conversation='/api/project-secretary/conversations/'+first.conversationId;
  try{
    const saved=(await resumed.get(conversation)).data.messages[1];
    assert.deepEqual([saved.id,saved.parent,saved.question,saved.status],[next.requestId,first.requestId,next.question,'queued']);
    const duplicate=await resumed.post('/api/project-secretary/ask',next);
    assert.deepEqual([duplicate.data.duplicate,duplicate.data.newModelInputs],[true,0]);
    const results=await Promise.all(Array.from({length:2},()=>resumed.post('/api/project-secretary/continue-question',{requestId:next.requestId})));
    assert.equal(results.filter(r=>r.data.newModelInputs===null).length,1);
    await f.waitForInput(next.question);
    for(let i=0;i<120;i++){
      if((await resumed.get(conversation)).data.messages[1]?.status==='completed')break;
      await new Promise(r=>setTimeout(r,25));
    }
    assert.equal((await resumed.get(conversation)).data.messages[1].status,'completed');
    assert.deepEqual((await f.logs()).filter(x=>x.kind==='input').map(x=>x.context.question),[first.question,next.question]);
    assert.equal(await readFile(join(attempt,'outcome.json'),'utf8').then(JSON.parse).then(v=>v.nativeProcessState),nativeState);
  }finally{if(cold)await resumed.close();}
});
test('a project outage after a queued question sends its first input does not requeue it',async t=>{
  const f=await fixture(t,'hold-first-slow-close'),first=question('查看已有开发进度');
  assert.equal((await f.post('/api/project-secretary/ask',first)).status,202);
  await f.waitForInput(first.question);
  const next=question('发送后失联的原话',first.requestId,first.conversationId);
  assert.equal((await f.post('/api/project-secretary/ask',next)).data.status,'queued');
  // The sixth project check belongs to the first tool call, after turn/start.
  f.offlineOnProjectRead(6);
  assert.equal((await f.post('/api/project-secretary/stop',{requestId:first.requestId})).status,200);
  await f.waitForInput(next.question);
  const db=new DatabaseSync(join(f.root,'chats','conversations.sqlite'),{readOnly:true});
  try{
    const row=db.prepare('SELECT phase,problem FROM messages WHERE id=?');
    for(let i=0;i<150&&!row.get(next.requestId)?.problem;i++)await new Promise(r=>setTimeout(r,25));
    assert.deepEqual({...row.get(next.requestId)},{phase:'failed',problem:'github_connection_unavailable'});
  }finally{db.close();}
  f.setOffline(false);
  const original=await f.post('/api/project-secretary/continue-question',{requestId:next.requestId});
  assert.deepEqual([original.data.status,original.data.duplicate,original.data.newModelInputs],['failed',true,0]);
  assert.deepEqual((await f.logs()).filter(x=>x.kind==='input').map(x=>x.context.question),[first.question,next.question]);
});

test('cold recovery completes a recorded zero-input archive move before returning the same request to the queue',async t=>{
  const f=await fixture(t,'hold-first-slow-close'),first=question('查看已有进度'),next=question('按原请求继续核对',first.requestId,first.conversationId);
  assert.equal((await f.post('/api/project-secretary/ask',first)).status,202);
  await f.waitForInput(first.question);
  assert.equal((await f.post('/api/project-secretary/ask',next)).data.status,'queued');
  const prototype=ProjectChat.prototype as unknown as {requeue(id:string,owner:string,problem:string):boolean};
  const requeue=prototype.requeue;let cut=false;
  t.mock.method(prototype,'requeue',function(this:ProjectChat,id:string,owner:string,problem:string){
    if(id===next.requestId&&!cut){cut=true;throw Error('fixture_controller_lost_after_archive_move');}
    return requeue.call(this as unknown as typeof prototype,id,owner,problem);
  });
  f.offlineOnProjectRead(5);
  assert.equal((await f.post('/api/project-secretary/stop',{requestId:first.requestId})).status,200);
  for(let i=0;i<150&&!cut;i++)await new Promise(r=>setTimeout(r,25));
  assert.equal(cut,true);
  await f.close();
  const chats=join(f.root,'chats'),database=new DatabaseSync(join(chats,'conversations.sqlite'));
  try{
    const transfer=database.prepare('SELECT body FROM unstarted_attempt_moves WHERE id=?').get(next.requestId) as {body:string};
    const {archive}=JSON.parse(transfer.body),attempt=join(chats,next.requestId+'.unstarted-'+archive);
    const {pid}=JSON.parse(await readFile(join(attempt,'native','process.json'),'utf8'));
    assert.throws(()=>process.kill(pid,0),{code:'ESRCH'});
    // Represent the ended prior controller using a real ended process identity.
    database.prepare('UPDATE messages SET pid=? WHERE id=?').run(pid,next.requestId);
  }finally{database.close();}
  f.setOffline(false);
  const reopened=await f.launch(),conversation='/api/project-secretary/conversations/'+first.conversationId;
  try{
    const pending=(await reopened.get(conversation)).data.messages[1];
    assert.deepEqual([pending.id,pending.status,pending.problem],[next.requestId,'queued','github_connection_unavailable']);
    assert.deepEqual((await f.logs()).filter(row=>row.kind==='input').map(row=>row.context.question),[first.question]);
    assert.equal((await reopened.post('/api/project-secretary/continue-question',{requestId:next.requestId})).status,202);
    await f.waitForInput(next.question);
    assert.deepEqual((await f.logs()).filter(row=>row.kind==='input').map(row=>row.context.question),[first.question,next.question]);
  }finally{await reopened.close();}
});
test('busy intake persists the exact words, then sends original pending questions once and in order',async t=>{
  const f=await fixture(t,'hold-first-slow-close'), first=question('查看已有开发进度');
  assert.equal((await f.post('/api/project-secretary/ask',first)).status,202);
  await f.waitForInput(first.question);
  const second=question('大报表改为后台生成后下载',first.requestId,first.conversationId);
  const third=question('补充下载结果有效期',second.requestId,first.conversationId);
  const submissions=await Promise.all([f.post('/api/project-secretary/ask',second),f.post('/api/project-secretary/ask',second)]);
  assert.ok(submissions.every(r=>r.status===202&&r.data.status==='queued'&&r.data.newModelInputs===0));
  assert.deepEqual(submissions.map(r=>r.data.duplicate).sort(),[false,true]);
  assert.equal((await f.post('/api/project-secretary/ask',{...second,question:'替换旧原话'})).status,503);
  assert.equal((await f.post('/api/project-secretary/ask',third)).data.status,'queued');
  const saved=await f.get('/api/project-secretary/conversations/'+first.conversationId);
  assert.deepEqual(saved.data.messages.slice(1).map((r:any)=>[r.id,r.question,r.status]),[[second.requestId,second.question,'queued'],[third.requestId,third.question,'queued']]);
  assert.equal((await f.logs()).filter(r=>r.kind==='input').length,1);
  assert.equal((await f.post('/api/project-secretary/stop',{requestId:first.requestId})).status,200);
  // Observe the model input before any GET can reconcile the old row.
  await f.waitForInput(third.question);
  const outcome=JSON.parse(await readFile(join(f.root,'chats',first.requestId,'outcome.json'),'utf8'));
  assert.deepEqual([outcome.status,outcome.nativeProcessState,outcome.reason],['interrupted','ended','native_turn_interrupted']);
  const end=await f.wait(first.conversationId,m=>m[2]?.status==='completed');
  assert.deepEqual(end.messages.map((r:any)=>r.status),['interrupted','completed','completed']);
  const inputs=(await f.logs()).filter(r=>r.kind==='input').map(r=>r.context);
  assert.deepEqual(inputs.map(r=>r.question),[first.question,second.question,third.question]);
  assert.deepEqual(inputs[1].conversation.map((r:any)=>r.requestId),[first.requestId]);
  assert.deepEqual(inputs[2].conversation.map((r:any)=>r.requestId),[first.requestId,second.requestId]);
});
for(const {cold,boundary} of [
  {cold:false,boundary:false},
  {cold:true,boundary:false},
  {cold:false,boundary:true}
])test('queued history growth blocks model input on '+(cold?'manual continuation after reopening':boundary?'automatic claim when request ID crosses the limit':'automatic claim'),async t=>{
  const f=await fixture(t,boundary?'grow-history-boundary':'grow-history');
  const first=question('请给出完整记录');
  const followup=question('请继续解释',first.requestId,first.conversationId);
  const conversation='/api/project-secretary/conversations/'+first.conversationId;
  const historyBytes=(message:any)=>Buffer.byteLength(canonical([{question:message.question,answer:message.answer,status:message.status}]));
  assert.equal((await f.post('/api/project-secretary/ask',first)).status,202);
  const running=await f.wait(first.conversationId,m=>m[0]?.status==='running');
  assert.ok(historyBytes(running.messages[0])<=192*1024);

  // A different controller can save the pending row while the first still
  // owns the running turn. Closing that receiver leaves a cold pending row.
  const receiver=cold?await f.launch():f;
  try{
    const receipt=await receiver.post('/api/project-secretary/ask',followup);
    assert.equal(receipt.status,202);
    assert.equal(receipt.data.status,'queued');
  }finally{if(cold)await receiver.close();}
  await writeFile(join(f.root,'trace.ndjson.release-answer'),'');
  const answered=await f.wait(first.conversationId,m=>m[0]?.status==='completed');
  const {id,question:originalQuestion,answer,status}=answered.messages[0];
  const actualBytes=Buffer.byteLength(canonical([{requestId:id,question:originalQuestion,answer,status}]));
  assert.ok(actualBytes>192*1024&&actualBytes<256*1024);
  if(boundary)assert.equal(historyBytes(answered.messages[0]),192*1024-7);
  else assert.ok(historyBytes(answered.messages[0])>192*1024);

  if(cold)await f.close();
  const active=cold?await f.launch():f;
  try{
    if(cold){
      assert.equal((await active.get(conversation)).data.messages[1].status,'queued');
      assert.equal((await f.logs()).filter(x=>x.kind==='input').length,1);
      assert.equal((await active.post('/api/project-secretary/continue-question',{requestId:followup.requestId})).data.status,'registered');
    }
    let message;
    for(let n=0;n<150;n++){
      message=(await active.get(conversation)).data.messages[1];
      if(message?.status==='failed'||message?.status==='completed')break;
      await new Promise(r=>setTimeout(r,25));
    }
    assert.equal(message?.status,'failed');
    assert.equal(message.problem,'project_chat_context_limit');
    assert.equal(message.id,followup.requestId);
    // Once idle, intake must persist even though the same history is too long.
    const idle={...followup,requestId:randomUUID(),parent:message.id,question:'Keep this original request too'};
    const received=await active.post('/api/project-secretary/ask',idle);
    assert.equal(received.data.requestId,idle.requestId);
    let saved;
    for(let n=0;n<150;n++){
      saved=(await active.get(conversation)).data.messages.at(-1);
      if(saved?.status==='failed')break;
      await new Promise(resolve=>setTimeout(resolve,25));
    }
    assert.equal(saved.status,'failed');
    assert.equal(saved.id,idle.requestId);assert.equal(saved.question,idle.question);
    assert.equal(saved.problem,'project_chat_context_limit');
    assert.equal(message.question,followup.question);
    assert.equal(message.answer,null);
    const duplicate=await active.post('/api/project-secretary/ask',followup);
    assert.equal(duplicate.data.duplicate,true);
    assert.equal(duplicate.data.newModelInputs,0);
    assert.deepEqual((await f.logs()).filter(x=>x.kind==='input').map(x=>x.context.question),[first.question]);
  }finally{if(cold)await active.close();}
});
test('cold reopening keeps pending intake readable; explicit continuation or cancellation acts on the saved row',async t=>{
  const f=await fixture(t,'hold-first'), first=question('查看已有开发进度');
  assert.equal((await f.post('/api/project-secretary/ask',first)).status,202);
  await f.wait(first.conversationId,m=>m[0]?.status==='running');
  const cancelled=question('这条待处理消息撤回',first.requestId,first.conversationId);
  const waiting=question('冷重开后原话仍可处理',cancelled.requestId,first.conversationId);
  assert.equal((await f.post('/api/project-secretary/ask',cancelled)).data.status,'queued');
  assert.equal((await f.post('/api/project-secretary/ask',waiting)).data.status,'queued');
  await f.close();
  const reopened=await f.launch();
  try{
    await reopened.get('/api/project-secretary');
    const before=await reopened.get('/api/project-secretary/conversations/'+first.conversationId);
    assert.deepEqual(before.data.messages.slice(1).map((m:any)=>[m.question,m.status]),[[cancelled.question,'queued'],[waiting.question,'queued']]);
    assert.equal((await reopened.post('/api/project-secretary/ask',waiting)).data.duplicate,true);
    assert.equal((await reopened.post('/api/project-secretary/continue-question',{requestId:waiting.requestId})).data.status,'queued');
    for(let repeat=0;repeat<2;repeat++){
      const withdrawal=await reopened.post('/api/project-secretary/stop',{requestId:cancelled.requestId,withdrawQueued:true});
      assert.deepEqual([withdrawal.status,withdrawal.data.stopRequested,withdrawal.data.newModelInputs],[200,true,0]);
    }
    assert.equal((await f.logs()).filter(r=>r.kind==='input').length,1);
    const actions=await Promise.all(Array.from({length:2},()=>reopened.post('/api/project-secretary/continue-question',{requestId:waiting.requestId})));
    assert.equal(actions.filter(r=>r.data.newModelInputs===null).length,1);
    let result=before;
    for(let n=0;n<120;n++){
      result=await reopened.get('/api/project-secretary/conversations/'+first.conversationId);
      if(result.data.messages[2].status==='completed')break;
      await new Promise(r=>setTimeout(r,25));
    }
    assert.equal(result.data.messages[2].status,'completed');
    const withdrawn=result.data.messages[1];
    assert.deepEqual([withdrawn.id,withdrawn.question,withdrawn.status,withdrawn.problem],[cancelled.requestId,cancelled.question,'interrupted','project_chat_queued_cancelled']);
    assert.equal(result.data.messages[2].parent,cancelled.requestId);
    const inputs=(await f.logs()).filter(r=>r.kind==='input').map(r=>r.context);
    assert.deepEqual(inputs.map(r=>r.question),[first.question,waiting.question]);
    assert.deepEqual(inputs[1].conversation,[{requestId:first.requestId,question:first.question,status:'interrupted',answer:null}]);
  }finally{await reopened.close();}
});
for(const offline of [false,true])test(offline?'withdrawing a cold queue head offline preserves pending requests for same-ID continuation':'withdrawing a cold queue head advances current-process intake without a manual continuation',async t=>{
  const f=await fixture(t,'hold-first'),first=question('查看已有开发进度');
  assert.equal((await f.post('/api/project-secretary/ask',first)).status,202);
  await f.waitForInput(first.question);
  const old=question('重启前的待办',first.requestId,first.conversationId);
  assert.equal((await f.post('/api/project-secretary/ask',old)).data.status,'queued');
  await f.close();
  const reopened=await f.launch(),conversation='/api/project-secretary/conversations/'+first.conversationId;
  try{
    const project=await reopened.get('/api/project-secretary');
    assert.deepEqual(project.data.busy,[]);
    assert.equal(project.data.nextQuestion.requestId,old.requestId);
    const next=question('重启后保存的原话',old.requestId,first.conversationId);
    assert.equal((await reopened.post('/api/project-secretary/ask',next)).data.status,'queued');
    assert.deepEqual((await reopened.get(conversation)).data.messages.map((m:any)=>m.status),['interrupted','queued','queued']);
    const later=question('离线时还在等待的原话',next.requestId,first.conversationId);
    if(offline)assert.equal((await reopened.post('/api/project-secretary/ask',later)).data.status,'queued');
    const inputs=async()=>(await f.logs()).filter(r=>r.kind==='input').map(r=>r.context);
    assert.deepEqual((await inputs()).map(r=>r.question),[first.question]);

    f.setOffline(offline);
    const preflight=offline?null:f.pauseNextProjectRead();
    try{
      const receipt=await reopened.post('/api/project-secretary/stop',{requestId:old.requestId,withdrawQueued:true});
      assert.equal(receipt.status,200);
      assert.equal(receipt.data.stopRecordSaved,true);
      if(preflight){
        await preflight.started;
        const duringClaim=(await reopened.get('/api/project-secretary')).data;
        assert.deepEqual(duringClaim.busy,[]);
        assert.deepEqual(duringClaim.nextQuestion,{conversationId:first.conversationId,requestId:next.requestId,checking:true});
        assert.deepEqual((await inputs()).map(r=>r.question),[first.question]);
      }
    }finally{preflight?.release();}
    if(offline){
      for(let n=0;n<120&&!f.offlineChecks();n++)await new Promise(r=>setTimeout(r,25));
      assert.ok(f.offlineChecks(),'automatic continuation reached the offline GitHub check');
      for(const pending of [next,later])await assert.rejects(readFile(join(f.root,'chats',pending.requestId,'request.json')),{code:'ENOENT'});
      assert.deepEqual((await inputs()).map(r=>r.question),[first.question]);
      f.setOffline(false);
      const queued=(await reopened.get(conversation)).data.messages.slice(2);
      assert.deepEqual(queued.map((m:any)=>[m.id,m.question,m.status]),[next,later].map(q=>[q.requestId,q.question,'queued']));
      assert.equal((await reopened.get('/api/project-secretary')).data.nextQuestion.checking,false);
      const actions=await Promise.all(Array.from({length:2},()=>reopened.post('/api/project-secretary/continue-question',{requestId:next.requestId})));
      assert.ok(actions.every(r=>r.status===202&&r.data.requestId===next.requestId));
      assert.equal(actions.filter(r=>r.data.newModelInputs===null).length,1);
    }
    const outcomePath=join(f.root,'chats',(offline?later:next).requestId,'answer.json');
    let result;
    for(let n=0;n<120;n++){
      try{result=JSON.parse(await readFile(outcomePath,'utf8'));break;}
      catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
      await new Promise(r=>setTimeout(r,25));
    }
    assert.ok(result,'eligible pending requests should progress without any further HTTP request');
    const saved=(await reopened.get(conversation)).data.messages;
    assert.deepEqual([saved[1].id,saved[1].question,saved[1].problem],[old.requestId,old.question,'project_chat_queued_cancelled']);
    const processed=offline?[next,later]:[next];
    assert.deepEqual(saved.slice(2).map((m:any)=>[m.id,m.question,m.status]),processed.map(q=>[q.requestId,q.question,'completed']));
    const actual=await inputs();
    assert.deepEqual(actual.map(r=>r.question),[first,...processed].map(q=>q.question));
    assert.deepEqual(actual[1].conversation,[{requestId:first.requestId,question:first.question,status:'interrupted',answer:null}]);
    if(offline)assert.deepEqual(actual[2].conversation.map((r:any)=>r.requestId),[first.requestId,next.requestId]);
  }finally{f.setOffline(false);await reopened.close();}
});
test('intake saves a question when pending history already exceeds the byte limit and continues its original ID after withdrawal',async t=>{
  const f=await fixture(t,'hold-first'),first=question('查看已有开发进度');
  const conversation='/api/project-secretary/conversations/'+first.conversationId;
  assert.equal((await f.post('/api/project-secretary/ask',first)).status,202);
  await f.waitForInput(first.question);
  const pending=[];
  let parent=first.requestId;
  for(let index=0;index<8;index++){
    const request=question('撤'.repeat(8192),parent,first.conversationId);
    assert.equal((await f.post('/api/project-secretary/ask',request)).data.status,'queued');
    pending.push(request);
    parent=request.requestId;
  }
  const before=(await f.get(conversation)).data.messages;
  const projected=before.map((m:any)=>({requestId:m.id,question:m.question,status:m.status,answer:m.answer}));
  assert.ok(Buffer.byteLength(canonical(projected))>192*1024);
  const next=question('历史缩小后处理这一条原话',parent,first.conversationId);
  const receipt=await f.post('/api/project-secretary/ask',next);
  assert.equal(receipt.status,202);
  assert.deepEqual([receipt.data.requestId,receipt.data.status,receipt.data.newModelInputs],[next.requestId,'queued',0]);

  await f.close();
  const reopened=await f.launch();
  try{
    const saved=(await reopened.get(conversation)).data.messages.at(-1);
    assert.deepEqual([saved.id,saved.question,saved.parent,saved.status],[next.requestId,next.question,parent,'queued']);
    for(const request of pending){
      assert.equal((await reopened.post('/api/project-secretary/stop',{requestId:request.requestId})).data.stopRecordSaved,true);
    }
    assert.deepEqual((await f.logs()).filter(r=>r.kind==='input').map(r=>r.context.question),[first.question]);
    const continued=await reopened.post('/api/project-secretary/continue-question',{requestId:next.requestId});
    assert.deepEqual([continued.status,continued.data.requestId,continued.data.status],[202,next.requestId,'registered']);
    let message;
    for(let n=0;n<120;n++){
      message=(await reopened.get(conversation)).data.messages.at(-1);
      if(message?.status==='completed')break;
      await new Promise(r=>setTimeout(r,25));
    }
    assert.deepEqual([message?.id,message?.status],[next.requestId,'completed']);
    const actual=(await f.logs()).filter(r=>r.kind==='input').map(r=>r.context);
    assert.deepEqual(actual.map(r=>r.question),[first.question,next.question]);
    assert.deepEqual(actual[1].conversation,[{requestId:first.requestId,question:first.question,status:'interrupted',answer:null}]);
    assert.ok(Buffer.byteLength(canonical(actual[1].conversation))<=192*1024);
  }finally{await reopened.close();}
});
test('tampered original capture is unavailable, cannot seed follow-up context, and triggers no model',async t=>{
  const f=await fixture(t),q=question();await f.post('/api/project-secretary/ask',q);await f.wait(q.conversationId,m=>m[0]?.status==='completed');await appendFile(join(f.root,'chats',q.requestId,'native','stdout.ndjson'),'broken capture');
  const state=await f.get('/api/project-secretary/conversations/'+q.conversationId);assert.equal(state.data.messages[0].status,'unavailable');assert.equal(state.data.messages[0].answer,null);
  const next=question('继续',q.requestId,q.conversationId);assert.equal((await f.post('/api/project-secretary/ask',next)).status,202);
  const preserved=await f.wait(q.conversationId,m=>m[1]?.status==='failed');
  assert.equal(preserved.messages[1].question,next.question);assert.equal(preserved.messages[1].answer,null);
  assert.equal((await f.logs()).filter(x=>x.kind==='input').length,1);
});
for(const mode of ['missing','truncated'])test('lost original '+mode+' process identity stays unknown until the actual child is proved ended',async t=>{
  const f=await fixture(t);await f.get('/api/project-secretary');
  const endedHost=spawnSync(process.execPath,['-e','process.exit(0)']).pid,child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});assert.ok(child.pid);const exited=new Promise<void>(r=>child.once('exit',()=>r()));t.after(async()=>{child.kill();await exited;});
  const q=question(),native=join(f.root,'chats',q.requestId,'native');await mkdir(native,{recursive:true});const original={pid:child.pid,status:'spawn_attempted'};
  if(mode==='truncated')await writeFile(join(native,'process.json'),'{"pid":');
  const db=new DatabaseSync(join(f.root,'chats','conversations.sqlite'));db.prepare('INSERT INTO conversations VALUES (?,?,?,?,?,?,?)').run(q.conversationId,7,1,'R_1','fixture/project-1','Explicit interrupted fixture',new Date().toISOString());db.prepare("INSERT INTO messages(id,conversation,parent,question,phase,created_at,pid,owner) VALUES (?,?,NULL,?,'running',?,?,'ended-fixture-host')").run(q.requestId,q.conversationId,q.question,new Date().toISOString(),endedHost);db.close();
  const unknown=await f.get('/api/project-secretary/conversations/'+q.conversationId);assert.equal(unknown.data.messages[0].status,'unknown');const next=question('不能绕过未知旧执行');assert.equal((await f.post('/api/project-secretary/ask',next)).data.status,'queued');assert.equal((await f.post('/api/project-secretary/continue-question',{requestId:next.requestId})).data.status,'queued');assert.equal((await f.logs()).filter(x=>x.kind==='input').length,0);
  await writeFile(join(native,'process.json'),JSON.stringify(original));assert.equal((await f.get('/api/project-secretary/conversations/'+q.conversationId)).data.messages[0].status,'unknown');child.kill();await exited;
  const ended=await f.get('/api/project-secretary/conversations/'+q.conversationId);assert.equal(ended.data.messages[0].status,'interrupted');assert.equal(ended.data.messages[0].answer,null);assert.equal((await f.logs()).filter(x=>x.kind==='input').length,0);assert.equal((await f.post('/api/project-secretary/continue-question',{requestId:next.requestId})).data.status,'registered');await f.wait(next.conversationId,m=>m[0]?.status==='completed');assert.equal((await f.logs()).filter(x=>x.kind==='input').length,1);
});
test('initialization rejection after creating a native stage does not infer an ended child from a missing session object',async t=>{
  const f=await fixture(t),originalStart=BoundedCodexSession.start,child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});assert.ok(child.pid);const exited=new Promise<void>(r=>child.once('exit',()=>r()));
  t.after(async()=>{BoundedCodexSession.start=originalStart;child.kill();await exited;});
  BoundedCodexSession.start=async options=>{await mkdir(options.directory,{recursive:true});await writeFile(join(options.directory,'process.json'),'{truncated');throw new Error('fixture_start_rejected_after_native_stage');};
  const q=question('启动故障夹具');assert.equal((await f.post('/api/project-secretary/ask',q)).status,202);const unknown=await f.wait(q.conversationId,m=>m[0]&&m[0].status!=='registered'&&!m[0].owned);assert.equal(unknown.messages[0].status,'unknown');assert.equal(unknown.messages[0].active,false);const outcome=JSON.parse(await readFile(join(f.root,'chats',q.requestId,'outcome.json'),'utf8'));assert.equal(outcome.status,'unknown');assert.equal(outcome.nativeProcessState,'unknown');
  assert.equal((await f.post('/api/project-secretary/ask',question('不得越过未知启动'))).data.status,'queued');assert.equal((await f.logs()).filter(x=>x.kind==='input').length,0);
  await writeFile(join(f.root,'chats',q.requestId,'native','process.json'),JSON.stringify({pid:child.pid,status:'spawn_attempted'}));assert.equal((await f.get('/api/project-secretary/conversations/'+q.conversationId)).data.messages[0].status,'unknown');child.kill();await exited;BoundedCodexSession.start=originalStart;
  assert.equal((await f.get('/api/project-secretary/conversations/'+q.conversationId)).data.messages[0].status,'interrupted');
});


test('normal project AI settings feed actual native model/effort and stay fixed on history replay',async t=>{
  const f=await fixture(t),scan=await f.post('/api/ai-settings/scan',{});assert.equal(scan.status,200);assert.equal((await f.logs()).length,0);
  const provider=scan.data.catalog.find((p:any)=>p.available);const saved=await f.post('/api/ai-settings/role',{revision:0,role:'secretary',choice:{providerId:provider.id,model:'fixture-astra',effort:'max'}});assert.equal(saved.status,200);assert.equal((await f.get('/api/ai-settings',2)).data.revision,0);
  const q=question('使用本项目选择的模型');await f.post('/api/project-secretary/ask',q);const answer=await f.wait(q.conversationId,m=>m[0]?.status==='completed');assert.equal(answer.messages[0].receipt.aiExecution.actualModel,'fixture-astra');assert.equal(answer.messages[0].receipt.aiExecution.actualEffort,'max');const input=(await f.logs()).find(x=>x.kind==='input');assert.equal(input.model,'fixture-astra');assert.equal(input.effort,'max');
  await f.post('/api/ai-settings/role',{revision:1,role:'secretary',choice:null});const before=await f.logs();await f.post('/api/project-secretary/ask',q);await f.close();const reopened=await f.launch();try{const restored=await reopened.get('/api/project-secretary/conversations/'+q.conversationId);assert.deepEqual(restored.data.messages[0].receipt.aiExecution,answer.messages[0].receipt.aiExecution);assert.deepEqual(await f.logs(),before);}finally{await reopened.close();}
});

test('each AI setting exposes a usable destination and complete role policy without starting a model',async t=>{
  const f=await fixture(t),state=await f.get('/api/ai-settings');assert.equal(state.status,200);assert.deepEqual(state.data.roles.map((r:any)=>r.id),['secretary','issue_owner','implementer','reviewer','formal_peer','verifier_fact','verifier_impact','receiver','acceptance']);
  for(const role of state.data.roles){assert.ok(['secretary','tasks','project-work','retrospective','deliveries'].includes(role.view));assert.ok(role.entry.length>0);assert.ok(role.interaction.length>0);
    const prompt=await f.get('/api/ai-settings/prompts/'+role.id);assert.equal(prompt.status,200);assert.equal(prompt.data.assembly.role,role.id);if(role.id==='formal_peer'){
      assert.equal(prompt.data.assembly.use,'pr_review_impact');
      assert.deepEqual(prompt.data.assembly.parts.map((p:{path:string})=>p.path),['zh/prompts/pr_review_system.md','zh/prompts/pr_review_impact.md']);
      assert.equal(prompt.data.effectiveSystem,prompt.data.assembly.system);
    }else assert.ok(prompt.data.assembly.system.includes('全文已由运行器放入系统提示'));assert.equal(prompt.data.modelInputs,0);}
  assert.equal((await f.get('/api/ai-settings/prompts/not_a_role')).status,503);assert.equal((await f.logs()).filter(x=>x.kind==='input').length,0);
});

test('the project workbench exposes the fixed candidate and ordered source without activating it', async t => {
  const f = await fixture(t);
  const result = await f.get('/api/ai-settings/workflow/pr_review_correctness');
  assert.equal(result.status, 200);
  const {activeRevision, candidate, assembly, status, modelInputs} = result.data;
  assert.equal(activeRevision, '1772cd2c25bfc42b7a89cf38b35bf19d3dc22000');
  assert.equal(candidate.identity.revision, '11cf57b34698e6f7b38ee73468e84103cde8f963');
  assert.equal(candidate.identity.executionContract, 'coding-loop-v2');
  assert.equal(candidate.sources.length, 15);
  assert.equal(status, 'controls_pending');
  assert.equal(modelInputs, 0);
  assert.deepEqual(assembly.parts.map((p: {path: string}) => p.path), [
    'zh/prompts/pr_review_system.md', 'zh/prompts/pr_review_correctness.md',
  ]);
  assert.equal(assembly.system, assembly.parts.map((p: {text: string}) => p.text).join('\n\n'));
  assert.equal(assembly.sha256, hash(assembly.system));
  assert.equal((await f.get('/api/ai-settings/workflow/unknown_use')).status, 503);
  assert.equal((await f.logs()).filter(x => x.kind === 'input').length, 0);
});

test('the visible wait limit interrupts the exact owned turn, records timeout rather than user stop, and never repeats input',async t=>{
  const f=await fixture(t,'timeout'),q=question('明确超时样例');assert.equal((await f.get('/api/project-secretary')).data.timeoutMs,1000);
  await f.post('/api/project-secretary/ask',q);const result=await f.wait(q.conversationId,m=>m[0]?.status==='failed'&&!m[0]?.owned);
  assert.equal(result.messages[0].problem,'executor_wait_timeout');assert.equal(result.messages[0].answer,null);
  const logs=await f.logs();assert.equal(logs.filter(x=>x.kind==='input').length,1);assert.equal(logs.filter(x=>x.kind==='interrupt').length,1);
  const record=JSON.parse(await readFile(join(f.root,'chats',q.requestId,'timeout-stop-request.json'),'utf8'));assert.equal(record.source,'configured_wait_limit');
  const outcome=JSON.parse(await readFile(join(f.root,'chats',q.requestId,'outcome.json'),'utf8'));assert.equal(outcome.invocationOutcome,'timeout');
  await f.post('/api/project-secretary/ask',q);assert.equal((await f.logs()).filter(x=>x.kind==='input').length,1);
});

for(const cause of ['timeout','user'] as const)test('failed '+cause+' metadata write cannot skip exact owned interruption and process cleanup',async t=>{
  const f=await fixture(t,cause==='timeout'?'timeout':'hold'),q=question('明确停止记录失败样例');await f.post('/api/project-secretary/ask',q);
  for(let i=0;i<120;i++){if((await f.logs()).some(x=>x.kind==='input'))break;await new Promise(r=>setTimeout(r,10));}
  const directory=join(f.root,'chats',q.requestId),native=join(directory,'native');
  // Only this explanatory record's atomic rename fails; original capture remains writable.
  await mkdir(join(directory,cause==='timeout'?'timeout-stop-request.json':'stop-request.json'));
  if(cause==='user'){const stop=await f.post('/api/project-secretary/stop',{requestId:q.requestId});assert.equal(stop.status,200);assert.equal(stop.data.stopRecordSaved,false);}
  const result=await f.wait(q.conversationId,m=>m[0]&&['failed','interrupted'].includes(m[0].status)&&!m[0].owned);
  assert.equal(result.messages[0].answer,null);const sent=(await readFile(join(native,'stdin.ndjson'),'utf8')).trim().split('\n').map(x=>JSON.parse(x)),thread=JSON.parse(await readFile(join(native,'thread.json'),'utf8')).thread,interrupt=sent.find(m=>m.method==='turn/interrupt');
  assert.ok(interrupt);assert.equal(interrupt.params.threadId,thread.id);assert.equal(interrupt.params.turnId,'project-turn');assert.equal(sent.filter(m=>m.method==='turn/start').length,1);
  const exited=JSON.parse(await readFile(join(native,'exit.json'),'utf8'));assert.equal(exited.code,0);const outcome=JSON.parse(await readFile(join(directory,'outcome.json'),'utf8'));assert.equal(outcome.nativeProcessState,'ended');
  if(cause==='timeout')assert.equal(outcome.cleanupRecordProblem,'timeout_record_unavailable');
  await f.post('/api/project-secretary/ask',q);assert.equal((await f.logs()).filter(x=>x.kind==='input').length,1);
});
test('a provider that silently substitutes the selected model is rejected before any model input',async t=>{
 const f=await fixture(t,'wrong-selected-model'),scan=await f.post('/api/ai-settings/scan',{}),provider=scan.data.catalog.find((p:any)=>p.available);await f.post('/api/ai-settings/role',{revision:0,role:'secretary',choice:{providerId:provider.id,model:'fixture-astra',effort:'max'}});const q=question('拒绝换模型');await f.post('/api/project-secretary/ask',q);const state=await f.wait(q.conversationId,m=>m[0]&&!m[0].active);assert.notEqual(state.messages[0].status,'completed');assert.equal((await f.logs()).filter(x=>x.kind==='input').length,0);
});

test('unconfigured project secretary exposes the actual default source and does not submit a hidden high override',async t=>{
  const f=await fixture(t);const before=(await f.get('/api/ai-settings')).data;assert.equal(before.defaults.secretary.path,f.plan.projectSecretary.codexExecutable);assert.equal(before.defaults.secretary.observed,null);
  const scanned=await f.post('/api/ai-settings/scan',{});assert.equal(scanned.status,200);assert.deepEqual(scanned.data.defaults.secretary.observed,{model:'fixture-default',effort:'xhigh',source:'codex_config_read'});
  const list=await f.get('/api/project-secretary');assert.equal(list.data.aiChoice,null);assert.equal(list.data.aiDefault.observed.effort,'xhigh');
  const q=question('明确测试：使用程序当前默认值');await f.post('/api/project-secretary/ask',q);await f.wait(q.conversationId,m=>m[0]?.status==='completed');const input=(await f.logs()).find(x=>x.kind==='input');assert.equal(input.effort,undefined);assert.equal(input.model,undefined);assert.equal(input.effectiveEffort,'xhigh');
  const calls=await f.logs();await f.get('/api/project-secretary/conversations/'+q.conversationId);assert.deepEqual(await f.logs(),calls);
});



test('actual secretary input and hashed tool observations carry the existing wait budget and nonnegative remaining snapshots',async t=>{
 let clock=1000;t.mock.method(performance,'now',()=>clock);
 const f=await fixture(t,'time-budget'),q=question('在已有时限内读取当前资料并完成回答');await f.post('/api/project-secretary/ask',q);
 // Poll the real fixture process independently of the simulated host clock.
 const toolResult=async(count:number)=>{for(let n=0;n<500;n++){if((await f.logs()).filter(x=>x.kind==='time-result').length>=count)return;await new Promise(r=>setTimeout(r,10));}throw new Error('time_budget_fixture_tool_not_returned');};
 await toolResult(1);clock=1800;await writeFile(join(f.root,'trace.ndjson.time-1'),'release second tool');await toolResult(2);clock=5000;await writeFile(join(f.root,'trace.ndjson.time-2'),'release third tool');
 const final=await f.wait(q.conversationId,m=>m[0]?.status==='completed'),logs=await f.logs(),input=logs.find(x=>x.kind==='input').context;
 assert.deepEqual(input.initialObservation.timeBudget,{limitMs:3000,elapsedMs:null,remainingMs:null});
 assert.match(logs.find(x=>x.kind==='tools').instructions,/host wait limit remains authoritative/);
 const results=logs.filter(x=>x.kind==='time-result').map(x=>x.observation);
 assert.deepEqual(results.map(x=>x.timeBudget),[{limitMs:3000,elapsedMs:0,remainingMs:3000},{limitMs:3000,elapsedMs:800,remainingMs:2200},{limitMs:3000,elapsedMs:4000,remainingMs:0}]);
 const saved=JSON.parse(await readFile(join(f.root,'chats',q.requestId,'observations.json'),'utf8'));
 for(const result of results){const {observationId,...observation}=result;assert.equal(hash(canonical(observation)),observationId);assert.deepEqual(saved.find((x:any)=>x.id===observationId).observation,observation);}
 const answer=final.messages[0];await f.close();const reopened=await f.launch();try{const restored=await reopened.get('/api/project-secretary/conversations/'+q.conversationId);assert.equal(restored.data.messages[0].answer,answer.answer);assert.deepEqual(restored.data.messages[0].receipt,answer.receipt);assert.equal((await f.logs()).filter(x=>x.kind==='input').length,1);}finally{await reopened.close();}
});

test('a tool observation without an observed native turn start does not invent elapsed or remaining time',async t=>{
 const originalStart=BoundedCodexSession.start;t.after(()=>{BoundedCodexSession.start=originalStart;});
 BoundedCodexSession.start=options=>originalStart({...options,afterTurnStarted:undefined});
 const f=await fixture(t,'time-budget'),q=question('起点尚不可用的明确协议样例');await writeFile(join(f.root,'trace.ndjson.time-1'),'release');await writeFile(join(f.root,'trace.ndjson.time-2'),'release');await f.post('/api/project-secretary/ask',q);await f.wait(q.conversationId,m=>m[0]?.status==='completed');
 for(const result of (await f.logs()).filter(x=>x.kind==='time-result'))assert.deepEqual(result.observation.timeBudget,{limitMs:3000,elapsedMs:null,remainingMs:null});
 assert.equal((await f.logs()).filter(x=>x.kind==='input').length,1);
});

test('a budget-aware model can use all24 tool calls then deliver one verified answer and cold replay',async t=>{
 const f=await fixture(t,'budget-aware'),q=question('读取当前所需资料并在预算内形成交接');assert.equal((await f.post('/api/project-secretary/ask',q)).status,202);
 const final=await f.wait(q.conversationId,m=>m[0]&&!m[0].active);assert.equal(final.messages[0].status,'completed');assert.ok(final.messages[0].answer);
 const logs=await f.logs(),inputs=logs.filter(x=>x.kind==='input'),results=logs.filter(x=>x.kind==='tool-result');assert.equal(inputs.length,1);assert.deepEqual(inputs[0].context.initialObservation.toolBudget,{limit:24,used:0,remaining:24});assert.match(logs.find(x=>x.kind==='tools').instructions,/at most 24 total project-secretary tool calls/);assert.equal(results.length,24);for(const [i,r] of results.entries())assert.deepEqual(r.budget,{limit:24,used:i+1,remaining:23-i});
 const saved=JSON.parse(await readFile(join(f.root,'chats',q.requestId,'observations.json'),'utf8'));assert.equal(saved.length,25);assert.deepEqual(saved.at(-1).observation.toolBudget,{limit:24,used:24,remaining:0});
 const original=final.messages[0];await f.close();const reopened=await f.launch();try{const restored=await reopened.get('/api/project-secretary/conversations/'+q.conversationId);assert.equal(restored.data.messages[0].answer,original.answer);assert.deepEqual(restored.data.messages[0].receipt,original.receipt);assert.equal((await f.logs()).filter(x=>x.kind==='input').length,1);}finally{await reopened.close();}
});
test('a model ignoring remaining0 is refused before its25th reader call and original retry adds no input',async t=>{
 const f=await fixture(t,'budget-overrun'),q=question('明确超量协议样例');assert.equal((await f.post('/api/project-secretary/ask',q)).status,202);
 const final=await f.wait(q.conversationId,m=>m[0]&&!m[0].active);assert.equal(final.messages[0].status,'failed');assert.equal(final.messages[0].problem,'project_chat_tool_limit');assert.equal(final.messages[0].answer,null);
 const logs=await f.logs();assert.equal(logs.filter(x=>x.kind==='input').length,1);assert.equal(logs.filter(x=>x.kind==='tool-result').length,24);assert.ok(!logs.some(x=>x.kind==='read-op'&&Object.values(x.args??{}).some(v=>String(v)==='999')));const saved=JSON.parse(await readFile(join(f.root,'chats',q.requestId,'observations.json'),'utf8'));assert.equal(saved.length,25);
 assert.equal((await f.post('/api/project-secretary/ask',q)).status,202);assert.equal((await f.logs()).filter(x=>x.kind==='input').length,1);
});

for (const mode of ['citation-one', 'citation-eight', 'citation-empty', 'citation-nine', 'citation-invalid-hex', 'citation-wrong-candidate', 'citation-unobserved']) {
  test(mode + ' after 21 reads respects the final reference boundary without another turn', async t => {
    const f = await fixture(t, mode), q = question('读取相关资料后选择最终引用');
    assert.equal((await f.post('/api/project-secretary/ask', q)).status, 202);
    const state = await f.wait(q.conversationId, messages => messages[0] && !messages[0].active);
    const message = state.messages[0], accepted = mode === 'citation-one' || mode === 'citation-eight';
    assert.equal(message.status, accepted ? 'completed' : 'failed');
    const logs = await f.logs(), input = logs.find(x => x.kind === 'input');
    assert.deepEqual(input.schema, projectSecretarySchema);
    assert.deepEqual(input.schema.properties.observationIds, {
      type: 'array', minItems: 1, maxItems: 8, items: { type: 'string', pattern: '^[a-f0-9]{64}$' }
    });
    assert.match(logs.find(x => x.kind === 'tools').instructions, /Select 1 to 8/);
    const directory = join(f.root, 'chats', q.requestId);
    const observations = JSON.parse(await readFile(join(directory, 'observations.json'), 'utf8'));
    assert.equal(observations.length, 22);
    assert.deepEqual(observations.at(-1).observation.toolBudget, { limit: 24, used: 21, remaining: 3 });
    if (accepted) {
      assert.equal(message.receipt.observationIds.length, mode === 'citation-one' ? 1 : 8);
      assert.equal(message.receipt.observations.length, message.receipt.observationIds.length);
    } else {
      const problem = mode === 'citation-wrong-candidate' ? 'structured_report_wrong_candidate'
        : mode === 'citation-unobserved' ? 'project_chat_answer_unverified' : 'invalid_secretary_report';
      assert.equal(message.problem, problem);
      assert.equal(message.answer, null);
      assert.equal(message.receipt, null);
      await assert.rejects(readFile(join(directory, 'answer.json')), { code: 'ENOENT' });
    }
    assert.equal(logs.filter(x => x.kind === 'input').length, 1);
    assert.equal((await f.post('/api/project-secretary/ask', q)).data.duplicate, true);
    await f.close();
    const reopened = await f.launch();
    try {
      const restored = (await reopened.get('/api/project-secretary/conversations/' + q.conversationId)).data.messages[0];
      assert.equal(restored.status, message.status);
      assert.equal(restored.answer, message.answer);
      assert.deepEqual(restored.receipt, message.receipt);
      assert.deepEqual(await f.logs(), logs);
    } finally { await reopened.close(); }
  });
}

test('native live profiles reject crossed, copied and non-secretary output schemas before input', async () => {
  const cases = [
    { role: 'secretary', projectSecretary: true, schema: secretarySchema },
    { role: 'secretary', projectSecretary: false, schema: projectSecretarySchema },
    { role: 'secretary', projectSecretary: true, schema: structuredClone(projectSecretarySchema) },
    { role: 'reviewer', projectSecretary: false, schema: projectSecretarySchema },
    { role: 'reviewer', projectSecretary: false, schema: secretarySchema }
  ];
  for (const { role, projectSecretary, schema } of cases) {
    const session = Object.create(BoundedCodexSession.prototype);
    session.o = { role, projectSecretary };
    await assert.rejects(session.runTurn('', { H: 'a'.repeat(40) }, schema), /native_role_output_schema_mismatch/);
  }
});

test('history accepts the exact old generic schema but refuses coherently rehashed unknown profiles', async t => {
  const f = await fixture(t), q = question();
  await f.post('/api/project-secretary/ask', q);
  const original = (await f.wait(q.conversationId, messages => messages[0]?.status === 'completed')).messages[0];
  const logs = await f.logs(), directory = join(f.root, 'chats', q.requestId), native = join(directory, 'native');
  const request = JSON.parse(await readFile(join(directory, 'request.json'), 'utf8'));
  const sent = (await readFile(join(native, 'stdin.ndjson'), 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  const inputs = JSON.parse(await readFile(join(native, 'inputs.json'), 'utf8'));
  const binding = JSON.parse(await readFile(join(native, 'binding.json'), 'utf8'));
  const receipt = JSON.parse(await readFile(join(native, 'completed.json'), 'utf8'));
  const capture = JSON.parse(await readFile(join(native, 'capture-status.json'), 'utf8'));
  const unknown = structuredClone(projectSecretarySchema);
  unknown.properties.observationIds.maxItems = 9;
  const profiles = [
    { schema: secretarySchema, known: true },
    { schema: unknown, known: false },
    { schema: { ...secretarySchema, description: 'unregistered' }, known: false },
    { schema: projectSecretarySchema, known: true }
  ];
  let parent=q.requestId;
  for (const { schema, known } of profiles) {
    assert.equal(isSecretaryOutputSchema(schema), known);
    // Explicit historical-wire fixtures keep the original capture hashes coherent.
    sent.find(message => message.method === 'turn/start').params.outputSchema = schema;
    inputs[0].schema = schema;
    binding.promptSha256 = hash(JSON.stringify({ system: request.system, inputs }));
    const wire = sent.map(message => JSON.stringify(message)).join('\n') + '\n', contract = JSON.stringify(sent);
    receipt.binding = binding;
    receipt.inputSha256 = hash(wire);
    receipt.contractSha256 = hash(contract);
    capture.files['stdin.ndjson'] = hash(wire);
    for (const [name, content] of Object.entries({
      'stdin.ndjson': wire, 'expected-requests.json': contract, 'inputs.json': JSON.stringify(inputs),
      'binding.json': JSON.stringify(binding), 'completed.json': JSON.stringify(receipt), 'capture-status.json': JSON.stringify(capture)
    })) await writeFile(join(native, name), content);
    const restored = (await f.get('/api/project-secretary/conversations/' + q.conversationId)).data.messages[0];
    if (known) {
      assert.equal(restored.status, 'completed');
      assert.equal(restored.answer, original.answer);
      assert.deepEqual(restored.receipt, original.receipt);
    } else {
      assert.equal(restored.status, 'unavailable');
      assert.equal(restored.problem, 'project_chat_original_mismatch');
      assert.equal(restored.answer, null);
      const followup=question('不能用未知格式追问',parent,q.conversationId);
      assert.equal((await f.post('/api/project-secretary/ask',followup)).status,202);
      const preserved=await f.wait(q.conversationId,m=>m.at(-1)?.id===followup.requestId&&m.at(-1)?.status==='failed');
      assert.equal(preserved.messages.at(-1).question,followup.question);
      assert.equal(preserved.messages.at(-1).answer,null);
      parent=followup.requestId;
    }
    assert.deepEqual(await f.logs(), logs);
  }
});

test('a conversation database over 64 MiB can reopen and verify shared members without accepting extra links',async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'tongxu-large-chat-')));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const scope={account:{id:7},repository:{id:1,nodeId:'R_1',fullName:'fixture/repo'}} as Parameters<ProjectChat['list']>[0];
  const open=()=>ProjectChat.open({root,codexExecutable:process.execPath,disabledMcpServers:[],allowedInstructionSources:[],
    timeoutMs:3000,billing:'existing_subscription_only',executionKind:'fixture'},async()=>assert.fail(),async()=>{},{
    targets:async()=>({supplementTargets:[]}),registered:async()=>true,read:async()=>({ready:false}),
    work:async()=>assert.fail(),cancel:async()=>assert.fail(),
    group:{state:async()=>({state:'awaiting_requirements'}),review:async()=>assert.fail(),verify:async()=>assert.fail()}
  });
  const conversationId=randomUUID(),requestId=randomUUID();
  const targets=['A','B'].map(source=>({source,requestId:randomUUID(),task:'task-'+source,operation:randomUUID()}));
  const initial=await open();
  const group=await (async()=>{
    try{
      await initial.receiveSupplement(scope,{conversationId,requestId,targets,text:'Preserve both original receipts.'});
      return initial.supplementGroup(scope,requestId)!;
    }finally{await initial.drain();}
  })();
  const path=join(root,'conversations.sqlite'),alias=join(root,'another-name'),db=new DatabaseSync(path);
  try{
    db.exec('CREATE TABLE fixture_history(content BLOB); INSERT INTO fixture_history VALUES(zeroblob(67108864)); PRAGMA wal_checkpoint(TRUNCATE);');
  }finally{db.close();}
  assert.ok((await stat(path)).size>64*1024*1024);
  const reopened=await open();
  try{
    assert.deepEqual(reopened.supplementGroup(scope,requestId),group);
    assert.deepEqual(ProjectChat.observeSharedSupplementMember(root,scope,group.members[0]!.id),group);
    ProjectChat.sharedCombinationCheckpoint(root,scope,group)();
    assert.throws(()=>ProjectChat.observeSharedSupplementMember(root,{...scope,account:{...scope.account,id:9}},group.members[0]!.id));
  }finally{await reopened.drain();}
  await link(path,alias);
  try{
    await assert.rejects(open,/invalid_repair_file/);
    assert.throws(()=>ProjectChat.observeSharedSupplementMember(root,scope,group.members[0]!.id),/binding_changed/);
  }finally{await unlink(alias);}
});

test('offline stop-work uses the selected project and the saved secretary request without a live GitHub read',async t=>{
  const original=ProjectChat.open,stops:unknown[]=[];
  t.mock.method(ProjectChat,'open',(...args:Parameters<typeof original>)=>{
    args[4]={options:async()=>[],coordinate:async()=>assert.fail(),cancel:async()=>assert.fail(),read:async()=>null,
      stop:async(scope,target,request)=>{stops.push([scope.account.id,scope.repository.id,target,request]);return {stopped:true};}};
    return original(...args);
  });
  const f=await fixture(t),q=question('Stop this task'),originalId=randomUUID(),target={source:'fixture',issueNumber:23};
  assert.equal((await f.get('/api/project-secretary')).status,200);
  const db=new DatabaseSync(join(f.root,'chats','conversations.sqlite')),now=new Date().toISOString();
  try{
    db.prepare('INSERT INTO conversations VALUES(?,7,1,?,?,?,?)').run(q.conversationId,'R_1','fixture/project-1','Stop',now);
    db.prepare("INSERT INTO messages(id,conversation,question,phase,created_at) VALUES(?,?,?,'completed',?)")
      .run(q.requestId,q.conversationId,q.question,now);
    db.prepare('INSERT INTO task_work_requests(id,target,original_request,coordinated) VALUES(?,?,?,1)')
      .run(q.requestId,canonical(target),originalId);
  }finally{db.close();}
  f.setOffline(true);
  const route='/api/project-secretary/stop-work',body={requestId:q.requestId};
  assert.notEqual((await f.post(route,body,2)).status,200);
  assert.notEqual((await f.post(route,{...body,target})).status,200);
  assert.equal(stops.length,0);
  const result=await f.post(route,body);
  assert.equal(result.status,200);assert.equal(result.data.stopped,true);
  assert.deepEqual(stops,[[7,1,target,{origin:{kind:'project_secretary_work_request',conversationId:q.conversationId,
    requestId:q.requestId,text:q.question},original:{requestId:originalId,linked:false}}]]);
  assert.equal(f.offlineChecks(),0);assert.deepEqual(await f.logs(),[]);
});

for(const scenario of ['late','revision','65','long','seal'] as const)
test('two formal repair checkpoints retain every shared member across conversations: '+scenario,async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'tongxu-checkpoints-')));
  const scope={account:{id:7},repository:{id:1,nodeId:'R_1',fullName:'fixture/repo'}} as Parameters<ProjectChat['list']>[0];
  const targets=['A','B'].map(source=>({source,requestId:randomUUID(),task:'task-'+source,operation:randomUUID()}));
  const work=targets.map(target=>({id:randomUUID(),account:7,repository:1,nodeId:'R_1',target}));
  const verified=new Set<string>(),started=new Set<string>(),reviewed=new Set<string>();
  const open=()=>ProjectChat.open({root,codexExecutable:process.execPath,disabledMcpServers:[],allowedInstructionSources:[],
    timeoutMs:3000,billing:'existing_subscription_only',executionKind:'fixture'},async()=>assert.fail(),async()=>{},{
    targets:async()=>({supplementTargets:targets.map(target=>({...target,title:target.task}))}),registered:async()=>true,
    read:async(_s,_target,compiled,_text,id)=>({successful:verified.has(id!),ready:!compiled,resumable:false}),
    work:async(_s,_target,id,_text,check)=>{
      check();assert.ok(!started.has(id));started.add(id);return id;
    },cancel:async()=>assert.fail(),
    group:{state:async()=>({state:'awaiting_requirements'}),review:async()=>assert.fail(),verify:async()=>assert.fail()}
  });
  let chat=await open();
  t.after(async()=>{await chat.drain();await rm(root,{recursive:true,force:true});});
  const requests=new Map<number,string>(),originals:string[]=[];
  const add=async(n:number)=>{
    // Each shared request has one receipt per worker. Spread requests over
    // separate conversations, including 32 receipts on each worker.
    const key=Math.floor(n/(scenario==='long'?4:12));
    if(!requests.has(key))requests.set(key,randomUUID());
    const requestId=randomUUID(),text=scenario==='long'?'测'.repeat(8150):String(n).padStart(2,'0');
    const body={conversationId:requests.get(key),requestId,text,targets};
    await chat.receiveSupplement(scope,body);
    await chat.receiveSupplement(scope,body);
    originals.push(requestId);
  };
  const {freezeRepairInbox,readRepairInbox}=await import('../../src/formal-repair-inbox.js');
  const batch=async(index:number,after=false,recheck:string[]=[])=>{
    const owner=work[index]!,key=owner.id+(after?'/after-repair':'');
    return chat.reviewedRepairInbox(scope,owner,key,1,recheck,[],async row=>{
      reviewed.add(row.requestId);
      if(scenario!=='seal'&&!(scenario==='revision'&&after&&row.originalRequestId===originals[0]))return;
      return {inputSha256:hash(row.requestId),reviewRun:hash(row.requestId),requirement:row.text,
        acceptance:scenario==='seal'?Array.from({length:12},()=> 'a'.repeat(2048)):['this requirement'],replies:[],
        validation:{description:'current revision',script:'process.exit(0)'}};
    });
  };
  const n=scenario==='long'?8:scenario==='65'?65:32;
  for(let i=0;i<n;i++)await add(i);
  for(const index of [0,1]){
    const owner=work[index]!,dir=join(root,owner.id);await mkdir(dir);
    const [first,racing]=await Promise.all([batch(index),batch(index)]);
    assert.deepEqual(first,racing);
    if(scenario==='seal')assert.ok(first.length>0&&first.length<32);
    else assert.equal(first.length,scenario==='long'?7:32);
    assert.deepEqual(first.map(row=>row.originalRequestId),originals.slice(0,first.length));
    await freezeRepairInbox(dir,1,owner,first);
    assert.deepEqual(await readRepairInbox(dir,1,owner),first);
    assert.deepEqual(await batch(index),first);
    if(index===0&&(scenario==='late'||scenario==='revision'))await add(32);
    await chat.drain();chat=await open();
    assert.deepEqual(await batch(index),first);
    reviewed.clear();
    const recheck=first.filter(row=>!row.revision).map(row=>row.requestId);
    const second=await batch(index,true,recheck);
    assert.ok(recheck.every(r=>reviewed.has(r)));
    if(scenario==='revision'){
      assert.deepEqual(second.map(row=>row.originalRequestId),[originals[0],originals[32]]);
      assert.equal(second[0]?.requestId,first[0]?.requestId);assert.ok(second[0]?.revision);
      await assert.rejects(chat.reviewedRepairInbox(scope,owner,owner.id+'/after-repair',1,recheck,[],async()=>undefined),
        /formal_repair_inbox_binding_changed/);
    }else assert.deepEqual(second.map(row=>row.originalRequestId),originals.slice(first.length,first.length+32));
    assert.deepEqual(await batch(index,true,recheck),second);
    if(scenario==='65'){
      const remaining=chat.supplementGroup(scope,originals[64]!)!.members.find(member=>canonical(member.target)===canonical(owner.target))!;
      assert.ok(![...first,...second].some(row=>row.requestId===remaining.id));
      const ids=[...first,...second].map(row=>row.requestId);
      for(const id of ids.slice(0,-1))verified.add(id);
      await chat.processSupplements(scope,owner.target,true,remaining.id);
      assert.equal(started.size,index);
      verified.add(ids.at(-1)!);
      // Only this member has cleared its own predecessors. A simultaneous
      // wake-up and explicit Continue must admit one ordinary operation.
      await Promise.all([chat.processSupplements(scope,owner.target,true,remaining.id),chat.processSupplements(scope,owner.target)]);
      assert.ok(started.has('supplement-'+remaining.id));assert.equal(started.size,index+1);
      await chat.drain();chat=await open();
      await chat.processSupplements(scope,owner.target,true,remaining.id);
      assert.equal(started.size,index+1);
    }
  }
});
