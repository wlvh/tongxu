import {hasIssueAcceptancePlan} from '../../src/project-issue-review.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validateFormalReview} from '../../src/formal-review-contract.js';
import {ProjectWork} from '../../src/project-work.js';
import {hash} from '../../src/snapshot.js';
import {page} from './github-projects-ui-fixture.js';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const find=(node:any,text:string):any=>node?.tag==='button'&&node.textContent===text?node:(node?.children??[]).map((c:any)=>find(c,text)).find(Boolean);
async function workPage(){const p=await page();p.run(await readFile(new URL('../../../web/workbench/project-work.js',import.meta.url),'utf8'));p.run("entryInfo={githubProjects:true,projectWork:true};gh.selected={id:1,nodeId:'R1',fullName:'fixture/repo1'};state={tasks:[],project:{repository:gh.selected}};projectWorkData().ready=true;projectWorkData().available=true;");return p;}
const summary={id:'22222222-2222-4222-8222-222222222222',conversationId:'11111111-1111-4111-8111-111111111111',issue:{number:201,title:'A useful issue'},version:0,stage:'draft',updatedAt:'2026-11-12T00:00:00Z',active:false};
const list={available:true,settings:null,works:[summary]},detail={draft:{...summary,goal:'original goal',events:[]},execution:null};
const respond=(p:Awaited<ReturnType<typeof workPage>>,index:number,body:unknown,status=200)=>
  p.fetchCalls[index]!.resolve({ok:status<400,status,json:async()=>body});
const bodyText=(node:any):string=>[node.textContent,...(node.children??[]).map(bodyText)].join('\n');
test('a saved shared delivery opens while the workspace reception snapshot is loading',async()=>{
 const p=await workPage(),H='a'.repeat(40),B='b'.repeat(40),T='c'.repeat(40),target='refs/heads/main';
 const delivery={H,B,T,target,criteria:{testPlanSha256:'d'.repeat(64)},
   formalWork:{source:'shared-pr',candidate:{repository:'fixture/repo1',pr:72,H,B,targetRef:target}}};
 const d={...detail,sharedRequests:[{requestId:'shared-receipt',conversationId:summary.conversationId,delivery}]};
 p.run('Object.assign(projectWorkData(),'+JSON.stringify({selected:summary.id,detail:d,works:[summary]})+
   ");state=null;formalReviewPanel=()=>el('p','原正式审核记录');view='project-work';renderProjectWork();");
 const content=p.nodes.get('content');
 assert.match(bodyText(content),/共同组合成果/);
 assert.match(bodyText(content),/原正式审核记录/);
 p.run("state={receptions:[{source:'shared-pr',candidate:projectWorkData().detail.sharedRequests[0].delivery.formalWork.candidate}],tasks:[{id:'shared-pr'}]};receptionPanel=()=>el('p','原接收记录');renderProjectWork();");
 assert.match(bodyText(content),/原接收记录/);
 assert.equal(p.fetchCalls.length,0);
});
for(const reason of ['native_model_cyber_policy_refused','native_model_refused'])test('ordinary work reveals '+reason+' without reporting a test result or sending work',async()=>{
 const p=await workPage(),id='refused-request';
 p.run(await readFile(new URL('../../../web/workbench/implementation.js',import.meta.url),'utf8'));
 const execution={id,phase:'active_or_unknown',controllerActive:false,reason},draft={...detail.draft,stage:'execution'};
 const refusal={reason,message:'The original platform refusal remains visible.',provider:'fixture',model:'fixture',candidateH:'a'.repeat(40)};
 p.run('Object.assign(projectWorkData(),'+JSON.stringify({selected:summary.id,works:[{...summary,execution}],
   detail:{...detail,draft,execution:{requests:[execution],reports:[{requestId:id,status:'model_refused',refusal}]}}})
   +");view='project-work';renderProjectWork();");
 const text=bodyText(p.nodes.get('content'));
 assert.match(text,reason==='native_model_refused'?/查看模型对原回合的拒绝/:/查看模型对原回合的网络安全拒绝/);
 assert.match(text,/The original platform refusal remains visible/);
 assert.doesNotMatch(text,/登记验证明确失败|实现与注册测试完成/);
 assert.equal(p.fetchCalls.filter(call=>call.options.method==='POST').length,0);
});
test('an active native command is shown without sending until its exact action is chosen',async()=>{
 const p=await workPage(),id='pending-command',sha256='a'.repeat(64),draft={...detail.draft,stage:'execution'};
 p.run(await readFile(new URL('../../../web/workbench/implementation.js',import.meta.url),'utf8'));
 const request={id,phase:'active_or_unknown',controllerActive:true,nativeCommand:{sha256,provider:'OpenCode',allowOnce:true,
   command:'node --test file.test.mjs',cwd:'/isolated/worktree',reason:'The original native reason'}};
 const {nativeCommand,...listed}=request;
 const show=(execution:typeof listed,detailEntry:typeof request)=>p.run('Object.assign(projectWorkData(),'+
   JSON.stringify({selected:summary.id,works:[{...summary,execution}],
     detail:{...detail,draft,execution:{requests:[detailEntry],reports:[]}}})+
   ");view='project-work';renderProjectWork();render=()=>{};");
 show({...listed,id:'replacement'},request);
 assert.doesNotMatch(bodyText(p.nodes.get('content')),/node --test/);
 show(listed,{...request,controllerActive:false});
 assert.doesNotMatch(bodyText(p.nodes.get('content')),/node --test/);
 show(listed,request);
 assert.equal(p.fetchCalls.filter(call=>call.options.method==='POST').length,0);
 const view=p.nodes.get('content');assert.match(bodyText(view),/node --test file\.test\.mjs/);
 assert.match(bodyText(view),/OpenCode 正等待这条命令的决定/);
 const approve=find(view,'允许此命令一次');assert.ok(approve);
 const action=approve.onclick(),call=p.fetchCalls[0]!;
 assert.equal(call.path,'/api/project-work/'+summary.id+'/native-command');
 assert.deepEqual(JSON.parse(call.options.body),{requestId:id,sha256,decision:'accept'});
 respond(p,0,{error:'native_command_approval_changed'},503);await action;
 assert.match(p.run('projectWorkData().actionError'),/原命令请求已经结束或发生变化/);
});
for(const [kind,provider,label] of [['issue','Antigravity',' Issue 审核'],['preparation','Codex','工程准备'],['explanation','Codex','交付解读']])
test('command decisions identify the active project role '+kind,async()=>{
 const p=await workPage(),requestId='issue-review-request',sha256='d'.repeat(64),H='a'.repeat(40);
 p.run(await readFile(new URL('../../../web/workbench/implementation.js',import.meta.url),'utf8'));
 const reviewCommands=[{kind,provider,H,sha256,allowOnce:true,command:'git status --short',cwd:'/isolated/review'}];
 p.run('Object.assign(projectWorkData(),'+JSON.stringify({selected:summary.id,works:[summary],
   detail:{...detail,draft:{...detail.draft,requestId},reviewCommands}})+
   ");view='project-work';renderProjectWork();render=()=>{};");
 const view=p.nodes.get('content');
 assert.ok(bodyText(view).includes(provider+' 正等待'+label+'的命令决定'));
 assert.match(bodyText(view),new RegExp(H));
 assert.equal(p.fetchCalls.length,0);
 const action=find(view,'拒绝此命令').onclick(),call=p.fetchCalls[0]!;
 assert.equal(call.path,'/api/project-work/'+summary.id+'/native-command');
 assert.deepEqual(JSON.parse(call.options.body),{requestId,sha256,decision:'decline',review:kind});
 respond(p,0,{error:'native_command_approval_changed'},503);await action;
});
test('empty project offers a usable start path and an Issue detail opens the same saved work without a POST',async()=>{
  const p=await workPage(),home=p.run('overview()');assert.ok(find(home,'从 Issue 开始一项工作'));
  p.run('projectWorkData().works='+JSON.stringify([summary]));const pending=p.run("openGithubItem('issues',{number:201,title:'A useful issue'})");
  p.calls[0]!.resolve({repository:{fullName:'fixture/repo1'},item:{number:201,body:'original issue',url:'https://github.com/fixture/repo1/issues/201'}});await pending;
  const button=find(p.nodes.get('report-meta'),'交给同序准备');assert.ok(button);button.onclick();assert.equal(p.run('view'),'project-work');assert.equal(p.run('projectWorkData().selected'),summary.id);assert.equal(p.fetchCalls.length,1);assert.equal(p.fetchCalls[0]!.options.method,undefined);
  p.fetchCalls[0]!.resolve({ok:true,status:200,json:async()=>list});await flush();p.fetchCalls[1]!.resolve({ok:true,status:200,json:async()=>detail});await flush();assert.equal(p.fetchCalls.filter(c=>c.options.method==='POST').length,0);
});
test('typing another Issue number does not submit the selected work goal',async()=>{
  const p=await workPage();
  p.run(await readFile(new URL('../../../web/workbench/implementation.js',import.meta.url),'utf8'));
  p.run('Object.assign(projectWorkData(),'+JSON.stringify({selected:summary.id,works:[summary],issue:'201',goal:detail.draft.goal,detail})+
    ");view='project-work';renderProjectWork();render=()=>{};");
  const content=p.nodes.get('content');
  const byId=(node:any):any=>node.id==='work-issue'?node:(node.children??[]).map(byId).find(Boolean);
  const input=byId(content);input.value='202';input.oninput();
  const action=find(content,'保存或打开这项工作').onclick();
  const body=JSON.parse(p.fetchCalls[0]!.options.body);
  assert.equal(body.issueNumber,202);assert.equal(body.goal,'');
  respond(p,0,{error:'fixture'},503);await action;
});
test('double create uses one request, and a late create reply cannot select a conversation after an ABA project switch',async()=>{
  const p=await workPage();p.run("projectWorkData().issue='201';projectWorkData().goal='keep this';view='project-work';renderProjectWork();render=()=>{};");
  const button=find(p.nodes.get('content'),'保存或打开这项工作');assert.ok(button);const first=button.onclick();const second=button.onclick();assert.equal(p.fetchCalls.length,1);assert.equal(p.fetchCalls[0]!.options.method,'POST');const body=JSON.parse(p.fetchCalls[0]!.options.body);assert.equal(body.issueNumber,201);assert.equal(body.goal,'keep this');
  p.run("let changedConversation=false;chooseProjectConversation=()=>{changedConversation=true;};gh.epoch++;gh.selected={id:2,nodeId:'R2',fullName:'fixture/repo2'};gh.epoch++;gh.selected={id:1,nodeId:'R1',fullName:'fixture/repo1'};");
  p.fetchCalls[0]!.resolve({ok:true,status:200,json:async()=>({...summary,conversationId:'33333333-3333-4333-8333-333333333333'})});await Promise.all([first,second]);assert.equal(p.run('changedConversation'),false);assert.equal(p.fetchCalls.length,1);assert.equal(p.run('projectWorkData().selected'),null);
});
test('failed create retains its identity, successful ordinary opens rotate only the transport ID, and new work is explicit',async()=>{
  const p=await workPage();p.run("projectWorkData().issue='201';projectWorkData().goal='keep this';view='project-work';renderProjectWork();render=()=>{};");const button=find(p.nodes.get('content'),'保存或打开这项工作');assert.ok(button);
  const failed=button.onclick(),first=JSON.parse(p.fetchCalls[0]!.options.body);p.fetchCalls[0]!.reject(new Error('project_work_repository_location_required'));await failed;
  assert.equal(p.run('projectWorkData().createId'),first.requestId);assert.equal(p.run('projectWorkData().newWork'),false);
  const retry=button.onclick(),replayed=JSON.parse(p.fetchCalls[1]!.options.body);assert.deepEqual(replayed,first);p.fetchCalls[1]!.resolve({ok:true,status:200,json:async()=>summary});await flush();
  p.fetchCalls[2]!.resolve({ok:true,status:200,json:async()=>list});await flush();p.fetchCalls[3]!.resolve({ok:true,status:200,json:async()=>detail});await retry;
  assert.equal(p.run('projectWorkData().selected'),summary.id);assert.notEqual(p.run('projectWorkData().createId'),first.requestId);assert.equal(p.run('projectWorkData().newWork'),false);
  const repeated=button.onclick(),ordinary=JSON.parse(p.fetchCalls[4]!.options.body);assert.equal(ordinary.newWork,false);assert.notEqual(ordinary.requestId,first.requestId);p.fetchCalls[4]!.reject(new Error('project_work_repository_location_required'));await repeated;
  p.run('renderProjectWork()');const fresh=find(p.nodes.get('content'),'为这条 Issue 再新建一次工作');assert.ok(fresh);fresh.onclick();p.run('renderProjectWork()');const save=find(p.nodes.get('content'),'保存一次新的工作');assert.ok(save);
  const creating=save.onclick(),explicit=JSON.parse(p.fetchCalls[5]!.options.body);assert.equal(explicit.newWork,true);assert.equal(explicit.goal,'');assert.notEqual(explicit.requestId,ordinary.requestId);p.fetchCalls[5]!.reject(new Error('project_work_repository_location_required'));await creating;
  assert.equal(p.fetchCalls.every(c=>c.options.method!=='POST'||c.path==='/api/project-work/create'),true);
});
test('action failure remains after subsequent successful reads and missing location does not become an empty history',async()=>{
  const p=await workPage();p.run("render=()=>{};projectWorkData().selected="+JSON.stringify(summary.id));
  const action=p.run("projectWorkAction(()=>projectWorkPost('/'+projectWorkData().selected+'/prepare',{goal:'original'}))");p.fetchCalls[0]!.resolve({ok:false,status:503,json:async()=>({error:'project_work_repository_location_required'})});await action;assert.match(p.run('projectWorkData().actionError'),/草案已经保留/);
  const refresh=p.run('loadProjectWorks(true)');p.fetchCalls[1]!.resolve({ok:true,status:200,json:async()=>({...list,works:[{...summary,stage:'needs_input',problem:'project_work_repository_location_required'}]})});await flush();p.fetchCalls[2]!.resolve({ok:true,status:200,json:async()=>detail});await refresh;
  assert.match(p.run('projectWorkData().actionError'),/草案已经保留/);assert.equal(p.run('projectWorkData().works.length'),1);assert.equal(p.run('projectWorkData().selected'),summary.id);
});

test('the work page previews a factual appendix, accepts its exact digest and shows the saved version on reopen',async()=>{
  const p=await workPage(),appendix='## 工程事实记录\n- 原登记验证失败。',before='a'.repeat(64),after='b'.repeat(64);
  const draft={...detail.draft,stage:'execution',version:1,catalog:{path:'/fixture/implementation.json'}};
  const readback={...detail,draft,canCheckIssueFacts:true};
  const revision={beforeSha256:before,bodySha256:after,appendix,recordedAt:'2026-11-30T00:00:00Z'};
  p.run(`Object.assign(projectWorkData(),{selected:${JSON.stringify(summary.id)},detail:${JSON.stringify(readback)},works:${JSON.stringify([summary])}});loadProjectChat=()=>{};render=()=>{};view='project-work';renderProjectWork()`);
  const content=p.nodes.get('content'),check=find(content,'核对工程事实追加');assert.ok(check);
  assert.equal(find(content,'接回这版事实记录'),undefined);
  const preview=check.onclick();
  assert.equal(p.fetchCalls[0]!.path,'/api/project-work/'+summary.id+'/check-issue-facts');
  assert.deepEqual(JSON.parse(p.fetchCalls[0]!.options.body),{});
  respond(p,0,{state:'ready',appendix,revision});await flush();respond(p,1,list);await flush();respond(p,2,readback);await preview;
  p.run('renderProjectWork()');assert.match(bodyText(content),/原审定要求、登记测试和既有执行记录继续适用/);
  const accept=find(content,'接回这版事实记录');assert.ok(accept);
  const saved=accept.onclick(),issueVersion={reviewedBodySha256:before,observedBodySha256:after,revisions:[revision]};
  assert.equal(p.fetchCalls[3]!.path,'/api/project-work/'+summary.id+'/accept-issue-facts');
  assert.deepEqual(JSON.parse(p.fetchCalls[3]!.options.body),{bodySha256:after});
  respond(p,3,{state:'accepted',issueVersion});await flush();respond(p,4,list);await flush();respond(p,5,{...readback,issueVersion});await saved;
  p.run('renderProjectWork()');assert.ok(bodyText(content).includes(after));assert.ok(bodyText(content).includes(appendix));
  assert.equal(find(content,'接回这版事实记录'),undefined);
});

test('an explicit second Issue never inherits the prior work or goal; generic, same Issue, direct ID and new work keep their own selection',async()=>{
  const p=await workPage();p.run('projectWorkData().works='+JSON.stringify([summary])+';render=()=>{};openProjectWork(202);');
  p.fetchCalls[0]!.resolve({ok:true,status:200,json:async()=>list});await flush();
  assert.equal(p.fetchCalls.length,1);assert.equal(p.run('projectWorkData().selected'),null);assert.equal(p.run('projectWorkData().goal'),'');assert.equal(p.run('projectWorkData().issue'),'202');
  p.run('openProjectWork(201)');p.fetchCalls[1]!.resolve({ok:true,status:200,json:async()=>list});await flush();p.fetchCalls[2]!.resolve({ok:true,status:200,json:async()=>detail});await flush();assert.equal(p.run('projectWorkData().selected'),summary.id);
  p.run("projectWorkData().selected=null;openProjectWork();");p.fetchCalls[3]!.resolve({ok:true,status:200,json:async()=>list});await flush();p.fetchCalls[4]!.resolve({ok:true,status:200,json:async()=>detail});await flush();assert.equal(p.run('projectWorkData().selected'),summary.id);
  p.run('openProjectWork(null,'+JSON.stringify(summary.id)+')');p.fetchCalls[5]!.resolve({ok:true,status:200,json:async()=>list});await flush();p.fetchCalls[6]!.resolve({ok:true,status:200,json:async()=>detail});await flush();assert.equal(p.run('projectWorkData().selected'),summary.id);
  p.run("projectWorkData().selected=null;projectWorkData().newWork=true;projectWorkData().detail=null;projectWorkData().goal='';");const refresh=p.run('loadProjectWorks(true)');p.fetchCalls[7]!.resolve({ok:true,status:200,json:async()=>list});await refresh;assert.equal(p.fetchCalls.length,8);assert.equal(p.run('projectWorkData().selected'),null);assert.equal(p.run('projectWorkData().goal'),'');
});

test('original authorizing version has an explicit same-version lookup action; stopped and unfixed input cannot start',async()=>{
  const p=await workPage(),proposal={goal:'exact scope',acceptance:[],allowedPaths:['code.mjs'],protectedPaths:[],questions:[],validation:{description:'exact test',script:'test'},report:'original'};
  const item={...detail.draft,stage:'authorizing',version:1,preparation:{proposal,proposalDigest:'a'.repeat(64)},problem:'project_work_owner_source_unknown'};
  p.run('projectWorkData().selected='+JSON.stringify(summary.id)+';projectWorkData().detail='+JSON.stringify({draft:item})+';projectWorkData().works='+JSON.stringify([{...summary,stage:'authorizing'}])+";view='project-work';renderProjectWork();render=()=>{};");
  const resume=find(p.nodes.get('content'),'核对原批准并继续原工作');assert.ok(resume);assert.equal(p.fetchCalls.length,0);const action=resume.onclick();assert.equal(JSON.parse(p.fetchCalls[0]!.options.body).version,1);assert.equal(JSON.parse(p.fetchCalls[0]!.options.body).proposalSha256,'a'.repeat(64));p.fetchCalls[0]!.resolve({ok:false,status:503,json:async()=>({error:'project_work_owner_source_unknown'})});await action;
  for(const change of [{stopRequested:true},{preparation:{proposal:{...proposal,questions:['clarify']}}}]){
    p.run('projectWorkData().detail='+JSON.stringify({draft:{...item,...change}})+';renderProjectWork();');assert.equal(find(p.nodes.get('content'),'核对原批准并继续原工作'),undefined);
  }
});

test('a stopped work offers only its exact unsent Issue revision closeout',async()=>{
  const p=await workPage(),draft={...detail.draft,stopRequested:true};
  const binding={issueBodySha256:'a'.repeat(64),proposalSha256:'b'.repeat(64)};
  p.run('Object.assign(projectWorkData(),'+JSON.stringify({selected:draft.id,works:[draft],
    detail:{draft,issueRevisionCloseout:binding}})+");view='project-work';renderProjectWork();render=()=>{};");
  const close=find(p.nodes.get('content'),'结清已停止的未发送修订');
  assert.ok(close);assert.equal(p.fetchCalls.length,0);
  const action=close.onclick(),call=p.fetchCalls[0]!;
  assert.equal(call.path,'/api/project-work/'+draft.id+'/close-unsent-issue-revision');
  assert.deepEqual(JSON.parse(call.options.body),binding);
  call.resolve({ok:false,status:503,json:async()=>({error:'project_issue_revision_send_unknown'})});await action;
  assert.match(p.run('projectWorkData().actionError'),/原修订可能已经发送/);
  p.run('projectWorkData().detail.issueRevisionCloseout=null;renderProjectWork();');
  assert.equal(find(p.nodes.get('content'),'结清已停止的未发送修订'),undefined);
});
test('Issue review displays the execution kind and offers a new review after a mode switch',async()=>{
 const p=await workPage(),item={...detail.draft,issueReviewRequired:true,issue:{...summary.issue,bodySha256:'a'.repeat(64),url:'https://github.com/fixture/repo1/issues/201'}};
 const texts=(n:any):string=>[n.textContent,...(n.children??[]).map(texts)].join(' ');
 const render=(issueReview:object)=>{
   p.run('projectWorkData().selected='+JSON.stringify(item.id)+';projectWorkData().detail='+JSON.stringify({draft:item,issueAcceptancePlan:true,issueReview})+';projectWorkData().works='+JSON.stringify([summary])+";view='project-work';renderProjectWork();");
   return p.nodes.get('content');
 };
 for(const executionKind of ['native_capture','fixture']){
   const content=render({executionKind,state:'returned',approved:true});
   assert.match(texts(content),executionKind==='fixture'?/协议样例已交换并通过/:/两家公司已对本版需求交换并通过/);
   if(executionKind==='fixture')assert.doesNotMatch(texts(content),/两家公司已对本版需求交换并通过/);
 }
 const mismatch=render({executionKind:'fixture',state:'returned',approved:false,historicalApproval:true,requiredExecutionKind:'native_capture'});
 assert.match(texts(mismatch),/协议样例已交换并通过/);assert.ok(find(mismatch,'对这版 Issue 发起双公司审查'));assert.equal(p.fetchCalls.length,0);
 assert.equal(find(render({state:'pending_or_unknown'}),'继续原 Issue 双公司审查'),undefined);
 for(const [reason,expected] of [['project_issue_review_peer_format_recovery_available',/已返回报告/],
   ['project_issue_review_interrupted_exchange_readback_available',/交换回复中断/]] as const){
   const text=bodyText(render({state:'ready_to_retry',reason}));
   assert.match(text,expected);assert.doesNotMatch(text,/两席均已核实未发送/);
 }
 const retry=find(render({state:'ready_to_retry'}),'继续原 Issue 双公司审查');
 assert.ok(retry);
 const action=retry.onclick();
 assert.equal(p.fetchCalls[0]!.path,'/api/project-work/'+item.id+'/review-issue');
 assert.deepEqual(JSON.parse(p.fetchCalls[0]!.options.body),{issueBodySha256:item.issue.bodySha256});
 respond(p,0,{error:'project_issue_review_binding_changed'},503);await action;
});

test('a historical combination review offers an explicit fresh review for the same tested candidate',async()=>{
  const p=await workPage();
  const H='a'.repeat(40),B='b'.repeat(40);
  const seat={initial:{report:'Original independent review'},exchanged:{verdict:'PASS',report:'Original exchange'}};
  const historic={state:'returned',approved:false,recordedApproved:true,canStartFresh:true,correctness:seat,minimality:seat};
  const value={...detail,resultStatus:{current:true},integrationSource:{H0:'c'.repeat(40),B,target:'main'},
    integrationPreview:{state:'clean',tree:'tree'},integrationValidation:{state:'tested',H,B},integrationReview:historic};
  p.run('Object.assign(projectWorkData(),'+JSON.stringify({selected:summary.id,works:[summary],detail:value})
    +");view='project-work';renderProjectWork();render=()=>{};");
  const content=p.nodes.get('content'),start=find(content,'对同一组合重新发起双公司审查');
  assert.ok(start);assert.equal(p.fetchCalls.length,0);
  const texts=(node:any):string=>[node.textContent,...(node.children??[]).map(texts)].join(' ');
  assert.match(texts(content),/历史报告，材料交付待核/);
  assert.match(texts(content),/Original exchange/);
  const action=start.onclick();
  assert.equal(p.fetchCalls[0]!.path,'/api/project-work/'+summary.id+'/integration-review');
  assert.deepEqual(JSON.parse(p.fetchCalls[0]!.options.body),{H,B,target:'main',fresh:true});
  p.fetchCalls[0]!.resolve({ok:false,status:503,json:async()=>({error:'project_work_integration_fresh_review_unavailable'})});await action;
  assert.match(p.run('projectWorkData().actionError'),/当前无法发起新审查/);
  p.run("projectWorkData().detail.integrationReview={state:'pending_or_unknown'};renderProjectWork();");
  assert.equal(find(p.nodes.get('content'),'对同一组合重新发起双公司审查'),undefined);
  assert.equal(find(p.nodes.get('content'),'继续原组合双公司审查'),undefined);
  p.run("projectWorkData().detail.integrationReview={state:'ready_to_retry'};renderProjectWork();");
  const retry=find(p.nodes.get('content'),'继续原组合双公司审查');
  assert.ok(retry);
  const continueReview=retry.onclick();
  assert.equal(p.fetchCalls[1]!.path,'/api/project-work/'+summary.id+'/integration-review');
  assert.deepEqual(JSON.parse(p.fetchCalls[1]!.options.body),{H,B,target:'main'});
  respond(p,1,{error:'project_work_integration_preview_changed'},503);await continueReview;
});

test('a pending combination does not swallow stopping another work in this project',async()=>{
 const p=await workPage(),H='a'.repeat(40),B='b'.repeat(40);
 const b={...summary,id:'33333333-3333-4333-8333-333333333333',issue:{number:202,title:'B'},issueReviewActive:true,ownsIssueReview:true};
 const draft={...detail.draft,stage:'delivered',projectDevelopment:true,catalog:{path:'fixture'},delivery:{status:'received',H}};
 const combined={...detail,draft,resultStatus:{current:true},integrationSource:{H0:'c'.repeat(40),H,B,target:'main'},
   integrationPreview:{state:'clean',tree:'fixture-tree'},integrationValidation:null};
 const works=[draft,b];
 p.run('Object.assign(projectWorkData(),'+JSON.stringify({works,selected:summary.id,detail:combined})+");view='project-work';renderProjectWork();");
 const view=p.nodes.get('content'),wait=find(view,'生成组合提交并运行登记测试').onclick();
 assert.match(p.fetchCalls[0]!.path,/integration-verify$/);
 find(view,'打开 #202 B').onclick();respond(p,1,{works});await flush();
 const active={...detail,draft:{...detail.draft,...b},ownsIssueReview:true};
 respond(p,2,active);await flush();
 assert.equal(p.run('projectWorkDetailRunning(projectWorkData())'),true);
 const stop=find(view,'停止这项工作的后续动作');
 const action=stop.onclick();stop.onclick();
 assert.equal(p.fetchCalls.length,4);assert.equal(p.fetchCalls[3]!.path,'/api/project-work/'+b.id+'/stop');
 respond(p,3,{stopRequested:true});await flush();
 respond(p,4,{works});await flush();respond(p,5,{...active,draft:{...active.draft,stopRequested:true}});await action;
 assert.match(bodyText(view),/已请求停止/);
 respond(p,0,{error:'project_work_stopped'},503);await wait;
 assert.equal(p.fetchCalls.filter(call=>call.options.method==='POST').length,2);
});
test('a clean combination uses the project mode from detail and sends the exact work head and target',async()=>{
  const p=await workPage(),H='a'.repeat(40),B='b'.repeat(40);
  const draft={...detail.draft,stage:'delivered',projectDevelopment:true,catalog:{path:'fixture'},delivery:{status:'received',H}};
  const host=Object.assign(Object.create(ProjectWork.prototype),{
    store:{list:()=>[draft],settings:()=>null,development:()=>null,issueProposal:()=>null,pendingIssuePublication:()=>null},
    active:new Map(),requiresIssueReview:()=>false,controls:async()=>({state:async()=>[]}),
  });
  const state=await host.state({});
  assert.equal(Object.hasOwn(state.works[0],'projectDevelopment'),false);
  const value={...detail,draft,resultStatus:{current:true},integrationSource:{H0:'c'.repeat(40),H,B,target:'main'},
    integrationPreview:{state:'clean',tree:'fixture-tree'},integrationValidation:null};
  p.run('openProjectWork(null,'+JSON.stringify(draft.id)+')');
  respond(p,0,state);await flush();
  assert.equal(p.fetchCalls[1]!.path,'/api/project-work/'+draft.id);
  respond(p,1,value);await flush();
  const content=p.nodes.get('content'),label='生成组合提交并运行登记测试';
  const verify=find(content,label);assert.ok(verify);assert.equal(verify.disabled,false);
  const action=verify.onclick();
  assert.equal(p.fetchCalls[2]!.path,'/api/project-work/'+draft.id+'/integration-verify');
  assert.equal(p.fetchCalls[2]!.options.method,'POST');
  assert.deepEqual(JSON.parse(p.fetchCalls[2]!.options.body),{H,B,target:'main'});
  respond(p,2,{error:'project_work_stopped'},503);await action;
  assert.equal(p.fetchCalls.length,3);
  p.run("projectWorkData().detail.integrationValidation={state:'not_started'};renderProjectWork();");
  const continuation=find(content,'继续验证同一组合');assert.ok(continuation);
  assert.equal(p.fetchCalls.length,3);
  const retry=continuation.onclick();
  assert.equal(p.fetchCalls[3]!.path,'/api/project-work/'+draft.id+'/integration-verify');
  assert.deepEqual(JSON.parse(p.fetchCalls[3]!.options.body),{H,B,target:'main'});
  respond(p,3,{error:'project_work_stopped'},503);await retry;
  const receiptLabel='补记原组合验证结果';
  p.run("projectWorkData().detail.integrationValidation={state:'receipt_pending',outcome:'tested'};renderProjectWork();");
  const receipt=find(content,receiptLabel);assert.ok(receipt);
  const recover=receipt.onclick();
  assert.equal(p.fetchCalls[4]!.path,'/api/project-work/'+draft.id+'/integration-verify');
  assert.deepEqual(JSON.parse(p.fetchCalls[4]!.options.body),{H,B,target:'main'});
  respond(p,4,{error:'project_work_stopped'},503);await recover;
  p.run("projectWorkData().detail.integrationValidation={state:'pending_or_unknown'};renderProjectWork();");
  assert.equal(find(content,'继续验证同一组合'),undefined);
  assert.equal(find(content,receiptLabel),undefined);
  assert.equal(find(content,label),undefined);
  p.run("projectWorkData().detail.integrationPreview={state:'pending_or_unknown'};renderProjectWork();");
  assert.equal(find(content,'继续检查同一组合'),undefined);
  p.run("projectWorkData().detail.integrationPreview={state:'not_started'};renderProjectWork();");
  const preview=find(content,'继续检查同一组合');assert.ok(preview);
  assert.equal(p.fetchCalls.length,5);
  const restartPreview=preview.onclick();
  assert.equal(p.fetchCalls[5]!.path,'/api/project-work/'+draft.id+'/integration-preview');
  assert.deepEqual(JSON.parse(p.fetchCalls[5]!.options.body),{H,B,target:'main'});
  respond(p,5,{error:'project_work_stopped'},503);await restartPreview;
  p.run("projectWorkData().detail.integrationPreview={state:'clean',tree:'fixture-tree'};");
  p.run('projectWorkData().detail.integrationValidation=null;');
  for(const change of [{projectDevelopment:false},{stopRequested:true}]){
    p.run('Object.assign(projectWorkData().detail.draft,'+JSON.stringify({...draft,...change})+');renderProjectWork()');
    assert.equal(find(content,label),undefined);
  }
});

for(const state of [undefined,'ready_to_retry','pending_or_unknown','material_limit','model_policy_refused'])test('delivery explanation at '+(state??'first request')+' preserves the displayed combination commit, base and target',async()=>{
  const p=await workPage(),H='a'.repeat(40),B='b'.repeat(40),combined='d'.repeat(40);
  const draft={...detail.draft,stage:'delivered',delivery:{status:'received',H}};
  const value={...detail,draft,resultStatus:{current:true},execution:{requests:[{H1:H,workflow:{revision:'fixture'}}]},
    integrationSource:{H0:'c'.repeat(40),H,B,target:'release'},integrationPreview:{state:'clean',tree:'tree'},
    integrationValidation:{state:'tested',H:combined,B,target:'release'},explanationHead:combined,
    explanation:state?{state,H:combined,...(state==='ready_to_retry'?{reason:'executor_rpc_error'}:state==='material_limit'?{reason:'project_delivery_explanation_material_limit'}:
      state==='model_policy_refused'?{refusal:{provider:'fixture-provider',model:'fixture-model',message:'Original policy refusal'}}:{})}:undefined};
  p.run('Object.assign(projectWorkData(),'+JSON.stringify({selected:draft.id,works:[summary],detail:value})+
    ");view='project-work';renderProjectWork();render=()=>{};");
  const explain=find(p.nodes.get('content'),state?'接续交付解读':'生成交付解读');
  if(state==='pending_or_unknown'||state==='material_limit'||state==='model_policy_refused'){
    assert.equal(explain,undefined);assert.equal(p.fetchCalls.length,0);
    if(state==='material_limit')assert.match(bodyText(p.nodes.get('content')),/完整解读材料超过本机输入上限。.*project_delivery_explanation_material_limit/);
    if(state==='model_policy_refused')assert.match(bodyText(p.nodes.get('content')),/模型拒绝解读此候选。来源 fixture-provider \/ fixture-model。原文 Original policy refusal/);
    return;
  }
  if(state==='ready_to_retry')assert.match(bodyText(p.nodes.get('content')),/上次解读已核实未发出模型输入。 原失败记录 executor_rpc_error/);
  assert.ok(explain);
  const action=explain.onclick();
  assert.equal(p.fetchCalls[0]!.path,'/api/project-work/'+draft.id+'/explain');
  assert.deepEqual(JSON.parse(p.fetchCalls[0]!.options.body),{H:combined,B,target:'release'});
  respond(p,0,{error:'project_work_integration_preview_changed'},503);await action;
});

test('either member page requests the same joint candidate and original receipt for explanation',async()=>{
  const p=await workPage(),H='a'.repeat(40),B='b'.repeat(40),memberHead='c'.repeat(40),sharedRequestId=summary.conversationId;
  const draft={...detail.draft,stage:'delivered',delivery:{status:'received',H:memberHead}};
  const delivery={workId:'33333333-3333-4333-8333-333333333333',H,B,target:'release',T:'d'.repeat(40),criteria:{testPlanSha256:'e'.repeat(64)}};
  const value={...detail,draft,resultStatus:{current:true},sharedRequests:[{requestId:sharedRequestId,conversationId:summary.conversationId,delivery}]};
  p.run('Object.assign(projectWorkData(),'+JSON.stringify({selected:draft.id,works:[summary],detail:value})+
    ");view='project-work';renderProjectWork();render=()=>{};");
  assert.equal(p.fetchCalls.length,0);
  assert.ok(find(p.nodes.get('content'),'查看共同补充 '+sharedRequestId));
  const explain=find(p.nodes.get('content'),'解读共同成果');assert.ok(explain);
  const pending=explain.onclick();
  assert.equal(p.fetchCalls[0]!.path,'/api/project-work/'+draft.id+'/explain');
  assert.deepEqual(JSON.parse(p.fetchCalls[0]!.options.body),{H,B,target:'release',sharedRequestId});
  respond(p,0,{error:'project_work_integration_preview_changed'},503);await pending;
});

test('ordinary combination opens only its target’s formal report and shows both seats’ structured evidence',async()=>{
  const p=await workPage(),H='a'.repeat(40),B='b'.repeat(40),candidate={repository:'fixture/repo1',pr:7,H,B,target:'release'};
  p.run(await readFile(new URL('../../../web/workbench/formal-review.js',import.meta.url),'utf8'));
  const draft={...detail.draft,stage:'delivered'},source='fixture-pr',entry='formal-review';
  const work={entry,source,projectWorkId:draft.id,candidate};
  const old={candidate:{...candidate,target:'main'},operation:'old',phase:'pass',round:1};
  const current={candidate,operation:'current',phase:'needs_evidence',round:2};
  const value={...detail,draft,resultStatus:{current:true},integrationSource:{H0:'c'.repeat(40),B,target:'release'},
    integrationPreview:{state:'clean',tree:'tree'},integrationValidation:{state:'tested',H,B,target:'release'},integrationFormalWork:work};
  const seat=(company:string)=>validateFormalReview({candidateH:H,reviewedInputSha256:hash('fixed material'),
    verdict:'REWORK_REQUIRED',report:'Reviewed. Work remains.',findings:[{id:company+'-finding',priority:1,
      description:company+' found an export defect',evidence:[company+' inspected the old caller']}],
    coverageGaps:[company+' needs the acceptance log'],ownerQuestions:[]},H,hash('fixed material'));
  const a=seat('OpenAI'),b=seat('Moonshot');
  const report={candidate,phase:'needs_evidence',fullStages:[
    {key:'round-2/correctness-exchange',proof:{native:{company:'OpenAI'}},result:a},
    {key:'round-2/impact-exchange',proof:{native:{company:'Moonshot'}},result:{finalText:JSON.stringify(b),report:b}}]};
  p.run('Object.assign(formalData(),'+JSON.stringify({loaded:true,available:true,entries:[{id:entry,source,requests:[old,current]}]})+');');
  p.run('Object.assign(projectWorkData(),'+JSON.stringify({selected:draft.id,works:[summary],detail:value})+
    ");view='project-work';renderProjectWork();");
  const content=p.nodes.get('content');
  assert.match(bodyText(content),/第 2 轮/);
  assert.doesNotMatch(bodyText(content),/第 1 轮|正式 PASS| · main/);
  assert.equal(p.fetchCalls.length,0);
  const action=find(content,'查看完整原报告').onclick();
  assert.equal(p.fetchCalls[0]!.path,'/api/formal-review-report/'+entry+'/current');
  respond(p,0,report);await action;
  const visible=bodyText(p.nodes.get('report-body'));
  for(const r of [a,b])for(const finding of r.findings)
    for(const field of ['P1 · '+finding.id,finding.description,...finding.evidence,...r.coverageGaps])assert.ok(visible.includes(field),visible);
  assert.deepEqual(JSON.parse(p.nodes.get('report-raw')!.textContent),report);
  assert.equal(p.fetchCalls.length,1);
});

test('ordinary combination exposes the blocking original and targets its explicit closeout',async()=>{
  const p=await workPage(),H='a'.repeat(40),B='b'.repeat(40),candidate={repository:'fixture/repo1',pr:7,H,B,target:'release'};
  p.run(await readFile(new URL('../../../web/workbench/formal-review.js',import.meta.url),'utf8'));
  const draft={...detail.draft,stage:'delivered'},source='fixture-pr',entry='formal-review';
  const stale={candidate:{...candidate,B:'c'.repeat(40)},operation:'old',phase:'waiting',round:1,holdsTarget:true,canCloseUnstarted:true};
  const assigned={loaded:true,available:true,entries:[{id:entry,source,requests:[stale]}]};
  p.run('Object.assign(formalData(),'+JSON.stringify(assigned)+');');
  p.run('Object.assign(projectWorkData(),'+JSON.stringify({selected:draft.id,works:[summary],detail:{...detail,draft,resultStatus:{current:true},
    integrationSource:{H0:'d'.repeat(40),B,target:'release'},integrationPreview:{state:'clean',tree:'tree'},integrationValidation:{state:'tested',H,B,target:'release'},
    integrationFormalWork:{entry,source,projectWorkId:draft.id,candidate}}})+");view='project-work';renderProjectWork();render=()=>{};");
  const content=p.nodes.get('content');
  assert.equal(find(content,'启动正式审核').disabled,true);
  assert.match(bodyText(content),/历史候选.*占用该目标分支/s);
  assert.ok(find(content,'查看完整原报告'));assert.ok(find(content,'停止后续动作'));
  p.run("formalData().entries[0].requests[0].candidate.target='main';renderProjectWork();");
  assert.equal(find(content,'启动正式审核').disabled,false);
  p.run("formalData().entries[0].requests[0].candidate.target='release';formalData().entries[0].requests[0].stopped=true;renderProjectWork();");
  assert.equal(find(content,'启动正式审核').disabled,true);
  const close=find(content,'核实并结清未派发的过期审核').onclick();
  assert.equal(p.fetchCalls[0]!.path,'/api/formal-review/'+entry+'/close-unstarted');
  assert.deepEqual(JSON.parse(p.fetchCalls[0]!.options.body),{operation:'old'});
  const history={...stale,phase:'closed_unstarted',holdsTarget:false,canCloseUnstarted:false,stopped:true};
  respond(p,0,history);await flush();
  respond(p,1,{...assigned,entries:[{id:entry,source,requests:[history]}]});await close;
  p.run('renderProjectWork();');
  assert.equal(find(content,'启动正式审核').disabled,false);
  assert.equal(find(content,'核实并结清未派发的过期审核'),undefined);
  assert.ok(find(content,'查看完整原报告'));assert.match(bodyText(content),/已核实未派发并结清/);
});

for(const end of ['return','stop','work-switch','project-switch','queued-project-switch'])test('ordinary combination review follows its owning work until '+end,async()=>{
  const p=await workPage(),H='a'.repeat(40),B='b'.repeat(40);
  const value={...detail,resultStatus:{current:true},integrationSource:{H0:'c'.repeat(40),B,target:'main'},
    integrationPreview:{state:'clean',tree:'tree'},integrationValidation:{state:'tested',H,B},integrationReview:null};
  const respond=(index:number,body:unknown)=>p.fetchCalls[index]!.resolve({ok:true,status:200,json:async()=>body});
  p.run('Object.assign(projectWorkData(),'+JSON.stringify({selected:summary.id,works:[summary],detail:value})
    +");view='project-work';renderProjectWork();const ticks=[];setTimeout=fn=>ticks.push(fn);");
  const content=p.nodes.get('content'),stopText='停止这项工作的后续动作';
  const start=find(content,'对组合变更发起双公司审查');assert.ok(start);
  const action=start.onclick();
  assert.equal(p.fetchCalls[0]!.path,'/api/project-work/'+summary.id+'/integration-review');
  assert.deepEqual(JSON.parse(p.fetchCalls[0]!.options.body),{H,B,target:'main'});
  respond(0,{state:'running',H});await flush();
  respond(1,list);await flush();
  respond(2,{...value,integrationReview:{state:'running',H}});await action;
  p.run('renderProjectWork()');
  const stop=find(content,stopText);
  assert.ok(stop);
  assert.equal(p.run('ticks.length'),1);

  if(end==='project-switch'){
    p.run("gh.epoch++;gh.selected={id:2,nodeId:'R2',fullName:'fixture/repo2'};ticks.shift()();");
    assert.equal(p.fetchCalls.length,3);
  }else if(end==='work-switch'||end==='queued-project-switch'){
    const other={...summary,id:'33333333-3333-4333-8333-333333333333',issue:{number:202,title:'Another work'}};
    const both={...list,works:[summary,other]};
    p.run('ticks.shift()()');respond(3,both);await flush();
    assert.equal(p.fetchCalls[4]!.path,'/api/project-work/'+summary.id);
    p.run('renderProjectWork()');
    const open=find(content,'打开 #202 Another work');assert.ok(open);open.onclick();
    assert.equal(find(content,stopText),undefined);
    assert.equal(p.fetchCalls.length,5);
    if(end==='queued-project-switch')p.run("gh.epoch++;gh.selected={id:2,nodeId:'R2',fullName:'fixture/repo2'};");
    respond(4,{...value,integrationReview:{state:'running',H}});await flush();
    if(end==='work-switch'){
      assert.equal(p.run('projectWorkData().selected'),other.id);
      assert.equal(p.run('projectWorkData().detail'),null);
      assert.equal(p.fetchCalls[5]!.path,'/api/project-work');
      respond(5,both);await flush();
      assert.equal(p.fetchCalls[6]!.path,'/api/project-work/'+other.id);
      respond(6,{...detail,draft:{...detail.draft,...other}});await flush();
      p.run('renderProjectWork()');
      assert.equal(p.run('projectWorkData().detail.draft.id'),other.id);
      assert.match(bodyText(content),/Issue #202 · Another work/);
      assert.equal(find(content,stopText),undefined);
      assert.equal(p.fetchCalls.length,7);
    }else{
      assert.equal(p.fetchCalls.length,5);
      assert.equal(p.run('projectWorkData().detail'),null);
    }
    assert.equal(p.run('ticks.length'),0);
  }else if(end==='stop'){
    const stopped=stop.onclick();
    assert.equal(p.fetchCalls[3]!.path,'/api/project-work/'+summary.id+'/stop');
    respond(3,{stopRequested:true});await flush();
    respond(4,list);await flush();
    respond(5,{...value,draft:{...detail.draft,stopRequested:true},integrationReview:{state:'pending_or_unknown'}});await stopped;
    p.run('renderProjectWork()');
    assert.equal(find(content,stopText),undefined);
  }else{
    p.run('ticks.shift()();');
    respond(3,list);await flush();
    assert.equal(p.fetchCalls[4]!.path,'/api/project-work/'+summary.id);
    const seat={initial:{report:'Initial full report'},exchanged:{verdict:'PASS',report:'Original exchange'}};
    respond(4,{...value,integrationReview:{state:'returned',approved:true,correctness:seat,minimality:seat}});await flush();
    p.run('renderProjectWork()');
    const texts=(node:any):string=>[node.textContent,...(node.children??[]).map(texts)].join(' ');
    assert.match(texts(content),/两家公司已交换并通过该组合的变更审查/);
    assert.equal(find(content,stopText),undefined);
    assert.equal(p.run('ticks.length'),0);
  }
  assert.equal(p.fetchCalls.filter(c=>c.options.method==='POST').length,end==='stop'?2:1);
});

test('ordinary Issue review action displays for the current plan heading and requires plan text',async()=>{
  const snapshot=process.env.TONGXU_TEST_ISSUE_123_SNAPSHOT;
  const body=snapshot?JSON.parse(await readFile(snapshot,'utf8')).body:'## 用户视角验收计划与关闭条件\n- Use the workbench.';
  const p=await workPage();
  const issue={...summary.issue,body,bodySha256:hash(body),url:'https://github.com/fixture/repo1/issues/123'};
  p.run('projectWorkData().selected='+JSON.stringify(summary.id)+';projectWorkData().works='+JSON.stringify([summary])+
    ';projectWorkData().detail='+JSON.stringify({...detail,draft:{...detail.draft,issue},issueAcceptancePlan:hasIssueAcceptancePlan(body)})+";view='project-work';renderProjectWork();");
  const content=p.nodes.get('content'),label='对这版 Issue 发起双公司审查';
  assert.ok(find(content,label));
  for(const empty of ['## 用户视角验收计划与关闭条件\n','## 用户视角验收计划与关闭条件\n\n## 后续\nUnrelated content.']){
    p.run('projectWorkData().detail.draft.issue.body='+JSON.stringify(empty)+
      ';projectWorkData().detail.issueAcceptancePlan='+hasIssueAcceptancePlan(empty)+';renderProjectWork();');
    assert.equal(find(content,label),undefined);
  }
});

test('ordinary author revision polls until ready and requests Owner confirmation only on an exact click',async()=>{
  const p=await workPage(),body='## 用户视角验收计划\nVerify the original feature.',issueBodySha256=hash(body);
  const revised=body+'\nVerify the new boundary.',proposalSha256=hash(revised);
  const issue={...summary.issue,body,bodySha256:issueBodySha256,url:'https://github.com/fixture/repo1/issues/201'};
  const seat={initial:{report:'Initial report'},exchanged:{verdict:'REWORK_REQUIRED',report:'Clarify boundary',ownerQuestions:[]}};
  const value={...detail,draft:{...detail.draft,issue},canReviseIssue:true,
    issueAcceptancePlan:true,issueReview:{state:'returned',approved:false,correctness:seat,minimality:seat},issueRevision:null};
  const activeList={...list,works:[{...summary,issueReviewActive:true,ownsIssueReview:true}]};
  p.run("const ticks=[];setTimeout=fn=>ticks.push(fn);openProjectWork(null,"+JSON.stringify(summary.id)+");");
  respond(p,0,list);await flush();respond(p,1,value);await flush();
  const content=p.nodes.get('content'),label='请本人核对并发布修订';
  const revise=find(content,'让作者根据两份审核报告修订');assert.ok(revise);
  const started=revise.onclick();
  assert.equal(p.fetchCalls[2]!.path,'/api/project-work/'+summary.id+'/revise-issue');
  assert.deepEqual(JSON.parse(p.fetchCalls[2]!.options.body),{issueBodySha256});
  respond(p,2,{state:'running'},202);await flush();respond(p,3,activeList);await flush();
  respond(p,4,{...value,issueRevision:{state:'running'}});await started;
  assert.match(bodyText(content),/作者正在修订/);assert.equal(find(content,label),undefined);
  assert.equal(p.run('ticks.length'),1);
  p.run('ticks.shift()()');respond(p,5,activeList);await flush();
  assert.equal(p.fetchCalls[6]!.path,'/api/project-work/'+summary.id);
  // The job can finish between the list GET and the detail GET.
  respond(p,6,{...value,issueRevision:{state:'ready',body:revised,bodySha256:proposalSha256}});await flush();
  assert.ok(bodyText(content).includes(revised));
  assert.equal(p.fetchCalls.filter(c=>c.options.method==='POST').length,1);
  assert.equal(p.run('ticks.length'),1);
  p.run('ticks.shift()()');respond(p,7,list);await flush();
  assert.equal(p.run('ticks.length'),0);
  const publish=find(content,label);assert.ok(publish);assert.equal(publish.disabled,false);
  const confirmation=publish.onclick();
  assert.equal(p.fetchCalls[8]!.path,'/api/project-work/'+summary.id+'/publish-issue-revision');
  assert.equal(p.fetchCalls[8]!.options.method,'POST');
  assert.deepEqual(JSON.parse(p.fetchCalls[8]!.options.body),{issueBodySha256,proposalSha256});
  respond(p,8,{error:'project_issue_revision_remote_changed'},503);await confirmation;
  assert.equal(p.fetchCalls.filter(c=>c.options.method==='POST').length,2);
});

for(const kind of ['issueReview','integrationReview'])
test('ordinary '+kind+' shows the original refusal without starting a replacement',async()=>{
  const p=await workPage(),H='a'.repeat(40),B='b'.repeat(40);
  const refusal={company:'OpenAI',model:'test-model',message:'This is the original refusal message.'};
  const value={...detail,[kind]:{state:'refused',reason:'native_model_cyber_policy_refused',refusal},
    ...(kind==='integrationReview'?{resultStatus:{current:true},integrationSource:{H0:'c'.repeat(40),H,B,target:'main'},
      integrationPreview:{state:'clean',tree:'fixture-tree'},integrationValidation:{state:'tested',H,B}}:{})};
  p.run('openProjectWork(null,'+JSON.stringify(summary.id)+')');
  respond(p,0,list);await flush();respond(p,1,value);await flush();
  const text=bodyText(p.nodes.get('content'));
  assert.ok(text.includes('原生模型报告网络安全拒绝 · OpenAI test-model'));
  assert.ok(text.includes(refusal.message));
  assert.equal(p.fetchCalls.filter(c=>c.options.method==='POST').length,0);
});

for(const kind of ['issueReview','integrationReview'])for(const sources of [[],['OpenAI'],['Moonshot'],['OpenAI','Moonshot'],['findings only'],['Moonshot','initial only']])
test('ordinary '+kind+' renders structured reports for '+(sources.join(' and ')||'neither company'),async()=>{
  const p=await workPage(),H='a'.repeat(40),B='b'.repeat(40),body='## 用户视角验收计划\nVerify the result.';
  const issue={...summary.issue,body,bodySha256:hash(body),url:'https://github.com/fixture/repo1/issues/201'};
  const question=(company:string)=>company+' asks whether to keep the old behavior.';
  const findingsOnly=sources.includes('findings only'),early=sources.includes('initial only');
  const finding=(company:string)=>({id:company+'-export',priority:1,description:company+' found a legacy export mismatch.',evidence:[company+' inspected legacy-export.mjs.']});
  const gap=(company:string)=>company+' still needs an archived export example.';
  const report=(company:string,stage:string)=>{
    const ownerQuestions=sources.includes(company)&&(!early||stage==='initial')?[question(company)]:[];
    return validateFormalReview({candidateH:H,reviewedInputSha256:hash(body),verdict:findingsOnly?'REWORK_REQUIRED':ownerQuestions.length?'OWNER_DECISION_REQUIRED':'PASS',
      report:company+' '+stage+' original report',findings:findingsOnly?[finding(company)]:[],coverageGaps:findingsOnly?[gap(company)]:[],ownerQuestions},H,hash(body));
  };
  const seat=(company:string)=>({initial:report(company,'initial'),exchanged:report(company,'exchanged')});
  const value={...detail,draft:{...detail.draft,issue},canReviseIssue:false,[kind]:{state:'returned',approved:!sources.length,
    correctness:seat('OpenAI'),minimality:seat('Moonshot')},...(kind==='integrationReview'?{resultStatus:{current:true},
    integrationSource:{H0:'c'.repeat(40),H,B,target:'main'},integrationPreview:{state:'clean',tree:'fixture-tree'},
    integrationValidation:{state:'tested',H,B}}:{})};
  p.run('openProjectWork(null,'+JSON.stringify(summary.id)+')');
  respond(p,0,list);await flush();respond(p,1,value);await flush();
  const content=p.nodes.get('content');
  for(const company of ['OpenAI','Moonshot']){
    const asked=sources.includes(company),heading=company+' · '+(findingsOnly?'REWORK_REQUIRED':asked&&!early?'OWNER_DECISION_REQUIRED':'PASS');
    const reportNode=(node:any):any=>node.tag==='details'&&node.children[0]?.textContent===heading?node:node.children.map(reportNode).find(Boolean);
    const panel=reportNode(content);assert.ok(panel);
    const texts=bodyText(panel);
    assert.ok(texts.includes(company+' initial original report'));
    assert.ok(texts.includes(company+' exchanged original report'));
    assert.equal(texts.includes('等待本人决定'),asked);
    assert.equal(texts.includes(question(company)),asked);
    const other=company==='OpenAI'?'Moonshot':'OpenAI',actual=finding(company);
    assert.ok(!texts.includes(question(other)));
    for(const field of ['P1 · '+actual.id,actual.description,...actual.evidence,gap(company)])assert.equal(texts.includes(field),findingsOnly);
    assert.ok(!texts.includes(finding(other).id)&&!texts.includes(gap(other)));
  }
  assert.equal(find(content,'让作者根据两份审核报告修订'),undefined);
  assert.equal(find(content,'请本人核对并发布修订'),undefined);
  assert.equal(p.fetchCalls.filter(c=>c.options.method==='POST').length,0);
});

test('existing project authorization shows the verified V4 file-only action and V5 project action',async()=>{
  const p=await workPage();
  const proposal={goal:'fixed',acceptance:[],allowedPaths:['code.mjs'],protectedPaths:[],questions:[],validation:{description:'exact test',script:'test'}};
  const item={...detail.draft,stage:'prepared',version:1,preparation:{preparationVersion:4,proposal,proposalDigest:'a'.repeat(64)}};
  p.run('Object.assign(projectWorkData(),'+JSON.stringify({selected:item.id,works:[item],development:{work:'another work'},
    detail:{draft:item,preparationModes:{files:true,project:false}}})+");view='project-work';renderProjectWork();render=()=>{};");
  const content=p.nodes.get('content'),legacy=find(content,'仅确认这项工作的文件范围');
  assert.ok(legacy);assert.equal(find(content,'使用项目授权开始这项工作'),undefined);
  const texts=(node:any):string=>[node.textContent,...(node.children??[]).map(texts)].join(' ');
  assert.match(texts(content),/另行确认工作流迁移/);
  const action=legacy.onclick();
  assert.deepEqual(JSON.parse(p.fetchCalls[0]!.options.body),{version:1,proposalSha256:'a'.repeat(64)});
  p.fetchCalls[0]!.resolve({ok:false,status:503,json:async()=>({error:'project_work_stopped'})});await action;
  p.run('projectWorkData().detail.preparationModes={files:false,project:true};projectWorkData().detail.draft.preparation.preparationVersion=5;renderProjectWork();');
  assert.equal(find(content,'仅确认这项工作的文件范围'),undefined);
  assert.match(texts(content),/计费渠道待核/);
  p.run("projectWorkData().detail.billing={route:'api',serviceOrigin:'https://api.example.test',needsConfirmation:false};renderProjectWork();");
  assert.match(texts(content),/按量计费 API.*api.example.test.*可复用/);assert.doesNotMatch(texts(content),/和订阅/);
  const project=find(content,'使用项目授权开始这项工作');assert.ok(project);
  const next=project.onclick();
  assert.deepEqual(JSON.parse(p.fetchCalls[1]!.options.body),{version:1,proposalSha256:'a'.repeat(64),projectDevelopment:true});
  p.fetchCalls[1]!.resolve({ok:false,status:503,json:async()=>({error:'project_work_stopped'})});await next;
});

test('failed preparation shows pending words on cold read while the old proposal and version remain fixed',async()=>{
  const p=await workPage();p.run('render=()=>{};projectWorkData().selected='+JSON.stringify(summary.id));const read=p.run('loadProjectWorks(true)');p.fetchCalls[0]!.resolve({ok:true,status:200,json:async()=>list});await flush();
  const fixed={...detail.draft,version:1,stage:'authorizing',goal:'original approved goal',draftGoal:'new words retained after missing conditions'};
  p.fetchCalls[1]!.resolve({ok:true,status:200,json:async()=>({draft:fixed,execution:null})});await read;assert.equal(p.run('projectWorkData().goal'),fixed.draftGoal);assert.equal(p.run('projectWorkData().detail.draft.goal'),'original approved goal');assert.equal(p.run('projectWorkData().detail.draft.version'),1);
});

for(const matchingConversation of [false,true])test('second Issue create sends only its empty new goal despite prior conversation fallback: '+matchingConversation,async()=>{
  const p=await workPage();p.run('projectWorkData().works='+JSON.stringify([summary])+';chatData=()=>({conversationId:'+JSON.stringify(matchingConversation?summary.conversationId:'unrelated')+'});render=()=>{};openProjectWork(202);');
  p.fetchCalls[0]!.resolve({ok:true,status:200,json:async()=>list});await flush();assert.equal(p.fetchCalls.length,1);assert.equal(p.run('projectWorkData().detail'),null);p.run('renderProjectWork()');
  const button=find(p.nodes.get('content'),'保存或打开这项工作');assert.ok(button);const creating=button.onclick();assert.equal(p.fetchCalls.length,2);assert.equal(p.fetchCalls[1]!.options.method,'POST');const body=JSON.parse(p.fetchCalls[1]!.options.body);assert.equal(body.issueNumber,202);assert.equal(body.goal,'');assert.equal(body.newWork,false);p.fetchCalls[1]!.resolve({ok:false,status:503,json:async()=>({error:'project_work_repository_location_required'})});await creating;
});

test('rejected preparation questions are visibly unaccepted and answers use an explicit same-work new preparation',async()=>{
  const p=await workPage(),diagnostic={accepted:false,reason:'non_terminal_agent_message',questions:['Synthetic premise requires clarification.'],nextStep:'在普通目标中答复，再明确准备新版本。'};
  const item={...detail.draft,version:1,stage:'needs_input',problem:'controlled_result_not_final:non_terminal_agent_message',preparation:{directory:'/private/fixture'}};
  p.run('projectWorkData().selected='+JSON.stringify(summary.id)+';projectWorkData().detail='+JSON.stringify({draft:item,preparationDiagnostic:diagnostic,history:[{version:0,preparationDiagnostic:diagnostic}]})+';projectWorkData().works='+JSON.stringify([{...summary,stage:'needs_input'}])+";view='project-work';renderProjectWork();render=()=>{};");
  const texts=(n:any):string=>[n.textContent,...(n.children??[]).map(texts)].join('\n'),shown=texts(p.nodes.get('content'));assert.match(shown,/未接受的准备问题/);assert.match(shown,/不是已接受方案或批准/);assert.match(shown,/Synthetic premise/);assert.match(shown,/历史版本 0/);assert.equal(find(p.nodes.get('content'),'请本人确认范围并开始'),undefined);assert.equal(p.fetchCalls.length,0);
  p.run("projectWorkData().goal='Answer for the explicit next version';");const action=find(p.nodes.get('content'),'重新核对并准备').onclick();assert.ok(p.fetchCalls[0]!.path.includes(summary.id+'/prepare'));assert.deepEqual(JSON.parse(p.fetchCalls[0]!.options.body),{goal:'Answer for the explicit next version'});p.fetchCalls[0]!.resolve({ok:false,status:503,json:async()=>({error:'project_work_original_active_or_unknown'})});await action;
});

test('only verified zero-input eligibility offers an explicit first input action',async()=>{
 const p=await workPage(),item={...detail.draft,version:1,stage:'execution',catalog:{path:'fixture'},source:'fixture'},current={...summary,stage:'execution',execution:{phase:'active_or_unknown',controllerActive:false}};
 p.run('projectWorkData().selected='+JSON.stringify(summary.id)+';projectWorkData().detail='+JSON.stringify({draft:item,firstInputContinuation:{eligible:false}})+';projectWorkData().works='+JSON.stringify([current])+";view='project-work';renderProjectWork();render=()=>{};");assert.equal(find(p.nodes.get('content'),'继续原工作的首次输入'),undefined);assert.equal(p.fetchCalls.length,0);
 p.run('projectWorkData().detail.firstInputContinuation={eligible:true};renderProjectWork();');const button=find(p.nodes.get('content'),'继续原工作的首次输入');assert.ok(button);const action=button.onclick();assert.ok(p.fetchCalls[0]!.path.endsWith(summary.id+'/continue-first-input'));assert.deepEqual(JSON.parse(p.fetchCalls[0]!.options.body),{});p.fetchCalls[0]!.resolve({ok:false,status:503,json:async()=>({error:'implementation_original_controller_active_or_unknown'})});await action;assert.equal(p.fetchCalls.length,1);
});

test('known validation failure shows the retained final and offers only an explicit bounded correction',async()=>{
 const p=await workPage(),item={...detail.draft,version:1,stage:'execution',catalog:{path:'fixture'},source:'fixture'},failure={eligible:false,reason:'implementation_validation_tree_changed',report:{decision:'implemented',report:'Honest synthetic final: registered validation failed.'},tests:{passed:false}};
 p.run('projectWorkData().selected='+JSON.stringify(summary.id)+';projectWorkData().detail='+JSON.stringify({draft:item,validationFailure:failure})+';projectWorkData().works='+JSON.stringify([{...summary,stage:'execution',execution:{phase:'validation_failed',controllerActive:false}}])+";view='project-work';renderProjectWork();render=()=>{};");assert.equal(find(p.nodes.get('content'),'按原范围修正验证'),undefined);assert.equal(p.fetchCalls.length,0);
 p.run('projectWorkData().detail.validationFailure.eligible=true;projectWorkData().detail.validationFailure.requestId="supplement-exact";renderProjectWork();');const action=find(p.nodes.get('content'),'按原范围修正验证').onclick();assert.ok(p.fetchCalls[0]!.path.endsWith(summary.id+'/correct-validation'));assert.deepEqual(JSON.parse(p.fetchCalls[0]!.options.body),{requestId:'supplement-exact'});p.fetchCalls[0]!.resolve({ok:false,status:503,json:async()=>({error:'work_validation_material_consent_required'})});await action;assert.equal(p.fetchCalls.length,1);
});

test('stopped work offers the exact released correction only while its original evidence is available',async()=>{
 const p=await workPage(),requestId='original-implementation',draft={...detail.draft,requestId,stage:'execution',stopRequested:true};
 p.run('const implementationReason=reason=>reason');
 const request={id:requestId,phase:'active_or_unknown',controllerActive:false,validationCorrectionRegistered:true};
 const recovered={requestId,status:'failed',H:null};
 p.run('projectWorkData().selected='+JSON.stringify(summary.id)+';projectWorkData().detail='+JSON.stringify({
   draft,execution:{requests:[request]},validationRecovery:recovered
 })+';projectWorkData().works='+JSON.stringify([{...summary,execution:request}])+";view='project-work';renderProjectWork();render=()=>{};");
 const content=()=>p.nodes.get('content'),stopped='核对并结清已停止的原验证修正',first='核对并结清已停止的原失败',running='核对并记录原验证修正';
 assert.equal(p.fetchCalls.length,0);
 assert.equal(find(content(),first),undefined);
 assert.equal(find(content(),running),undefined);
 assert.equal(find(content(),'按原范围修正验证'),undefined);
 const action=find(content(),stopped).onclick();
 assert.equal(p.fetchCalls[0]!.path,'/api/project-work/'+draft.id+'/reconcile-validation');
 assert.deepEqual(JSON.parse(p.fetchCalls[0]!.options.body),{requestId});
 respond(p,0,{error:'implementation_validation_recovery_evidence_required'},503);await action;
 p.run('projectWorkData().detail.validationRecovery=null;renderProjectWork();');
 assert.equal(find(content(),stopped),undefined);
 assert.equal(find(content(),first),undefined);
 p.run('projectWorkData().detail.draft.stopRequested=false;projectWorkData().detail.validationRecovery='+JSON.stringify(recovered)+';renderProjectWork();');
 assert.ok(find(content(),running));
 assert.equal(find(content(),stopped),undefined);
 assert.equal(p.fetchCalls.length,1);
 p.run('projectWorkData().detail.draft.stopRequested=true;projectWorkData().detail.validationRecovery=null;delete projectWorkData().detail.execution.requests[0].validationCorrectionRegistered;renderProjectWork();');
 assert.ok(find(content(),first));
});

test('expired preparation and known failure recovery use explicit separate actions and preserve the clean-H0 restart explanation',async()=>{
 const p=await workPage(),proposal={goal:'same goal',acceptance:[],allowedPaths:[],protectedPaths:[],questions:[],validation:{description:'fixed',script:'test'},report:'old full proposal'},item={...detail.draft,version:1,stage:'prepared',preparation:{proposal}};
 p.run('projectWorkData().selected='+JSON.stringify(summary.id)+';projectWorkData().detail='+JSON.stringify({draft:item})+';projectWorkData().works='+JSON.stringify([{...summary,stage:'prepared'}])+";view='project-work';renderProjectWork();render=()=>{};");assert.equal(p.fetchCalls.length,0);
 const check=find(p.nodes.get('content'),'只重新核对当前条件，不重做模型调查');assert.ok(check);const checking=check.onclick();assert.ok(p.fetchCalls[0]!.path.endsWith('/recheck'));assert.deepEqual(JSON.parse(p.fetchCalls[0]!.options.body),{});p.fetchCalls[0]!.resolve({ok:false,status:503,json:async()=>({error:'project_work_current_check_incomplete'})});await checking;
 const restart={predecessor:{version:1},successor:{version:2}},next={...item,version:2,restart};p.run('projectWorkData().detail='+JSON.stringify({draft:next})+';renderProjectWork();');const texts=(n:any):string=>[n.textContent,...(n.children??[]).map(texts)].join('\n');assert.match(texts(p.nodes.get('content')),/原代码起点（H0）/);assert.match(texts(p.nodes.get('content')),/不迁移旧改动/);assert.equal(find(p.nodes.get('content'),'按原范围修正验证'),undefined);
});

test('a rejected project lookup offers settlement for the original request',async()=>{
 const p=await workPage(),title='核对并结清项目读取失败';
 p.run('const implementationReason=reason=>reason');
 const draft={...detail.draft,requestId:summary.id,version:2,stage:'execution',projectDevelopment:true,catalog:{path:'fixture'}};
 const execution={reason:'read_path_outside_material',phase:'active_or_unknown',controllerActive:false};
 p.run('projectWorkData().selected='+JSON.stringify(summary.id)+';projectWorkData().detail='+JSON.stringify({draft})+';projectWorkData().works='+JSON.stringify([{...summary,execution}])+";view='project-work';renderProjectWork();render=()=>{};");
 assert.equal(p.fetchCalls.length,0);
 const action=find(p.nodes.get('content'),title).onclick();
 assert.ok(p.fetchCalls[0]!.path.endsWith('/close-rejected-read'));
 assert.deepEqual(JSON.parse(p.fetchCalls[0]!.options.body),{requestId:draft.requestId});
 p.fetchCalls[0]!.resolve({ok:false,status:503,json:async()=>({error:'project_work_rejected_read_required'})});await action;
 p.run("projectWorkData().works[0].execution.phase='returned';renderProjectWork();");
 assert.equal(find(p.nodes.get('content'),title),undefined);
});

test('a failed replace offers an explicit check on its own work, and rendering never sends it',async()=>{
 const p=await workPage(),title='核查替换请求，结清后从原起点重做一次';
 p.run('const implementationReason=reason=>reason');
 const draft={...detail.draft,requestId:summary.id,version:4,stage:'execution',projectDevelopment:true,catalog:{path:'fixture'}};
 const execution={reason:'write_outside_grant_or_stale_input',phase:'active_or_unknown',controllerActive:false};
 p.run('projectWorkData().selected='+JSON.stringify(summary.id)+';projectWorkData().detail='+JSON.stringify({draft})+';projectWorkData().works='+JSON.stringify([{...summary,execution}])+";view='project-work';renderProjectWork();render=()=>{};");
 assert.equal(p.fetchCalls.length,0);assert.equal(find(p.nodes.get('content'),'核对并结清项目读取失败'),undefined);
 const action=find(p.nodes.get('content'),title).onclick();assert.ok(p.fetchCalls[0]!.path.endsWith('/restart-failure'));
 p.fetchCalls[0]!.resolve({ok:false,status:503,json:async()=>({error:'implementation_rejected_edit_unproven'})});await action;
 p.run("projectWorkData().works[0].execution.readonlyFailureBlocked='implementation_rejected_edit_unproven';renderProjectWork();");
 assert.equal(find(p.nodes.get('content'),title),undefined);
});

test('project timeout offers proof checking, retains a test blocker, and starts only with the original project mode',async()=>{
 const p=await workPage(),title='核对只读超时，结清后从原起点重做一次';
 p.run('const implementationReason=reason=>reason');
 const draft={...detail.draft,version:1,stage:'execution',projectDevelopment:true,catalog:{path:'fixture'}},execution={reason:'executor_wait_timeout',phase:'active_or_unknown'};
 p.run('projectWorkData().selected='+JSON.stringify(summary.id)+';projectWorkData().detail='+JSON.stringify({draft})+';projectWorkData().works='+JSON.stringify([{...summary,execution}])+";view='project-work';renderProjectWork();render=()=>{};");
 const action=find(p.nodes.get('content'),title).onclick();
 assert.ok(p.fetchCalls[0]!.path.endsWith('/restart-failure'));
 p.fetchCalls[0]!.resolve({ok:false,status:503,json:async()=>({error:'implementation_readonly_project_test_effect_unreconciled'})});
 await action;
 p.run("projectWorkData().works[0].execution.readonlyFailureBlocked='implementation_readonly_project_test_effect_unreconciled';renderProjectWork();");
 assert.equal(find(p.nodes.get('content'),title),undefined);
 const proposal={goal:'same goal',acceptance:[],allowedPaths:[],protectedPaths:[],questions:[],validation:{description:'fixed',script:'test'},report:'old proposal'};
 const next={...draft,catalog:undefined,version:2,stage:'prepared',preparation:{proposal,proposalDigest:'original'},restart:{predecessor:{version:1,project:{}},successor:{version:2}}};
 p.run('projectWorkData().detail='+JSON.stringify({draft:next})+';projectWorkData().works[0].execution=null;renderProjectWork();');
 assert.equal(find(p.nodes.get('content'),'使用原项目授权从原起点重做一次'),undefined);
 p.run('projectWorkData().detail.draft.currentCheck={};renderProjectWork();');
 const start=find(p.nodes.get('content'),'使用原项目授权从原起点重做一次').onclick();
 assert.deepEqual(JSON.parse(p.fetchCalls[1]!.options.body),{version:2,proposalSha256:'original',projectDevelopment:true});
 p.fetchCalls[1]!.resolve({ok:false,status:503,json:async()=>({error:'project_work_restart_project_authorization_changed'})});
 await start;
});

for(const testToolCalls of [0,1])test('readonly host failure is visibly incomplete and has no success or supplement action; registered tests='+testToolCalls,async()=>{
 const p=await workPage(),item={...detail.draft,version:1,stage:'execution',catalog:{path:'fixture'},source:'fixture'},report={requestId:summary.id,status:'failed',H0:'a'.repeat(40),H1:null,completeCapture:false,hostEvidenceComplete:true,failureKind:'ended_readonly_timeout',report:null,testToolCalls,hostReport:testToolCalls?'本次实施已超时结束。登记测试 1 次，其中 1 次未通过。没有完整模型报告。':'本次实施已超时结束。没有在本次实施中调用测试。没有完整模型报告。'};
 p.run('projectWorkData().selected='+JSON.stringify(summary.id)+';projectWorkData().detail='+JSON.stringify({draft:item,execution:{reports:[report]},history:[{version:0,execution:{reports:[report]}}]})+';projectWorkData().works='+JSON.stringify([{...summary,stage:'execution',execution:{phase:'returned',status:'failed',failureKind:'ended_readonly_timeout',controllerActive:false}}])+";view='project-work';renderProjectWork();render=()=>{};");
 const texts=(n:any):string=>[n.textContent,...(n.children??[]).map(texts)].join('\n'),shown=texts(p.nodes.get('content'));assert.match(shown,/宿主失败证据（无完整模型报告）/);assert.match(shown,/原结果没有成功提交/);assert.equal(find(p.nodes.get('content'),'对原任务补充说明'),undefined);assert.equal(find(p.nodes.get('content'),'接收本次改动'),undefined);assert.equal(p.fetchCalls.length,0);
 assert.match(shown,testToolCalls?/登记测试 1 次，其中 1 次未通过/:/没有在本次实施中调用测试/);
 assert.doesNotMatch(shown,/受控本机仅发生读取|实际注册测试：通过/);
});

test('newer unfinished execution leaves the old result as history and an exact ended result can be received after reopening',async()=>{
 const p=await workPage(),oldH='a'.repeat(40),newH='b'.repeat(40),receipt={H:newH,requestId:'same-original-supplement'};
 const delivery={status:'received',H:oldH,branch:'candidate',workspace:'/private/fixture-result'};
 const item={...detail.draft,version:1,stage:'delivered',delivery,catalog:{path:'fixture'},source:'fixture'};
 const show=(latest:object,receivable:object|null)=>p.run('projectWorkData().selected='+JSON.stringify(summary.id)+';projectWorkData().works='+JSON.stringify([{...summary,stage:item.stage,delivery}])+
   ';projectWorkData().detail='+JSON.stringify({draft:item,execution:{requests:[{H1:oldH,workflow:{revision:'fixed'}}]},resultStatus:{current:false,receipt:receivable,latest},
     integrationSource:{H0:'c'.repeat(40),H:oldH,B:newH,target:'main'},formalWork:{source:'registered'}})+";view='project-work';renderProjectWork();render=()=>{};");
 const texts=(node:any):string=>[node?.textContent,...(node?.children??[]).map(texts)].join('\n');
 for(const phase of ['validation_failed','active_or_unknown']){
  show({phase,requestId:receipt.requestId},null);
  const root=p.nodes.get('content');assert.match(texts(root),/已接回的历史候选/);assert.doesNotMatch(texts(root),/完整成果已接回项目/);
  assert.equal(find(root,'生成交付解读'),undefined);
  assert.equal(find(root,'检查与当前默认分支能否整合'),undefined);
  assert.equal(find(root,'继续接回原成果'),undefined);
 }
 show({phase:'returned',status:'completed',requestId:receipt.requestId,H:newH},receipt);
 const action=find(p.nodes.get('content'),'继续接回原成果').onclick();
 assert.ok(p.fetchCalls[0]!.path.endsWith('/receive'));assert.deepEqual(JSON.parse(p.fetchCalls[0]!.options.body),receipt);
 p.fetchCalls[0]!.resolve({ok:false,status:503,json:async()=>({error:'project_work_result_receipt_changed'})});await action;
});

test('a pending Issue draft shows only its exact one-time command and never auto-accepts',async()=>{
 const p=await workPage(),requestId='33333333-3333-4333-8333-333333333333',sha256=hash('issue-author');
 p.run(await readFile(new URL('../../../web/workbench/implementation.js',import.meta.url),'utf8'));
 const issueProposal={requestId,state:'running',nativeCommand:{sha256,command:'git status --short',cwd:'/isolated/author',allowOnce:true}};
 p.run('Object.assign(projectWorkData(),'+JSON.stringify({works:[],issueProposal})+");view='project-work';renderProjectWork();render=()=>{};");
 const view=p.nodes.get('content');
 assert.match(bodyText(view),/git status --short/);assert.equal(p.fetchCalls.length,0);
 assert.ok(find(view,'拒绝此命令'));
 const action=find(view,'允许此命令一次').onclick(),call=p.fetchCalls[0]!;
 assert.equal(call.path,'/api/project-work/draft-command');
 assert.deepEqual(JSON.parse(call.options.body),{requestId,sha256,decision:'accept'});
 respond(p,0,{error:'native_command_approval_changed'},503);await action;
});

test('a refusal from the acceptance planner is visible without creating a replacement draft',async()=>{
 const p=await workPage(),issueProposal={state:'refused',stage:'plan',refusal:{message:'Original planner refusal'}};
 p.run('Object.assign(projectWorkData(),'+JSON.stringify({works:[],issueProposal})+");view='project-work';renderProjectWork();");
 const content=p.nodes.get('content');
 assert.match(bodyText(content),/Original planner refusal/);assert.match(bodyText(content),/验收计划拟定者/);
 assert.equal(find(content,'在 GitHub 打开待提交的 Issue'),undefined);assert.equal(p.fetchCalls.length,0);
});

test('cold read of an uncertain Issue draft checks the original and only dispatches an edited goal',async()=>{
 const p=await workPage(),issueProposal={requestId:summary.id,state:'pending_or_unknown',goal:'original'};
 p.run(await readFile(new URL('../../../web/workbench/implementation.js',import.meta.url),'utf8'));
 p.run('Object.assign(projectWorkData(),'+JSON.stringify({works:[],issueProposal})+");view='project-work';renderProjectWork();render=()=>{};");
 const content=p.nodes.get('content'),goal=p.nodes.get('work-issue-proposal-goal')!;
 goal.value='changed';goal.oninput();goal.value='original';goal.oninput();
 const check=find(content,'核对原草案请求').onclick();
 assert.equal(p.run('projectWorkData().issueProposalId'),issueProposal.requestId);
 assert.equal(p.fetchCalls[0]!.path,'/api/project-work');assert.notEqual(p.fetchCalls[0]!.options.method,'POST');
 respond(p,0,{works:[],issueProposal});await check;
 p.run('renderProjectWork()');
 const fresh=p.nodes.get('work-issue-proposal-goal')!;fresh.value='new request';fresh.oninput();
 const submit=find(content,'为新目标拟定 Issue 和验收计划').onclick();
 const posted=JSON.parse(p.fetchCalls[1]!.options.body);
 assert.equal(posted.goal,'new request');assert.ok(posted.requestId);assert.notEqual(posted.requestId,issueProposal.requestId);
 respond(p,1,{error:'github_connection_unavailable'},503);await submit;
});
test('Issue revision refusal and shared explanation approval location remain visible on the member page',async()=>{
 const p=await workPage(),H='a'.repeat(40);
 const delivery={H,B:'b'.repeat(40),T:'c'.repeat(40),target:'main',criteria:{testPlanSha256:hash('plan')},
   workId:'33333333-3333-4333-8333-333333333333',explanation:{state:'running'}};
 const value={...detail,canReviseIssue:true,issueReview:{state:'returned',approved:false},issueRevision:{
   state:'refused',reason:'native_model_cyber_policy_refused',refusal:{company:'OpenAI',model:'fixture',message:'original revision refusal'}},
   sharedRequests:[{requestId:'shared-receipt',conversationId:summary.conversationId,delivery}]};
 p.run('Object.assign(projectWorkData(),'+JSON.stringify({works:[summary],selected:summary.id,detail:value})+");view='project-work';renderProjectWork();");
 const content=p.nodes.get('content');assert.match(bodyText(content),/original revision refusal/);
 find(content,'前往负责的工作查看解读命令许可').onclick();
 assert.equal(p.run('projectWorkData().selected'),delivery.workId);
 assert.equal(p.fetchCalls.filter(c=>c.options.method==='POST').length,0);
});
test('standalone native commands are answered on their own catalog and request, never after a selection change',async()=>{
 const p=await workPage(),sha256=hash('command'),id='example-request',entry='catalog';
 p.run(await readFile(new URL('../../../web/workbench/implementation.js',import.meta.url),'utf8'));
 const nativeCommand={sha256,allowOnce:true,provider:'Codex',cwd:'/fixture/workspace',command:'git status --short'};
 const data={loaded:true,available:true,options:[{id:entry,issues:[],projectFiles:true}],entries:[{id:entry,requests:[
   {id,phase:'active_or_unknown',issue:1,controllerActive:true,nativeCommand}]}]};
 const panel=p.run('Object.assign(implementationData(),'+JSON.stringify(data)+');render=()=>{};implementationPanel()');
 assert.match(bodyText(panel),/git status --short/);assert.match(bodyText(panel),/fixture.workspac/);
 const approve=find(panel,'允许此命令一次'),deny=find(panel,'拒绝此命令');
 const action=deny.onclick();assert.equal(p.fetchCalls[0]!.path,'/api/implementation/catalog/native-command');
 assert.deepEqual(JSON.parse(p.fetchCalls[0]!.options.body),{requestId:id,sha256,decision:'decline'});
 respond(p,0,{});await flush();respond(p,1,data);await action;
 p.run('gh.epoch++');approve.onclick();assert.equal(p.fetchCalls.length,2);
});

test('each member sees the current shared attempt alongside older deliveries without sending a request',async()=>{
 const old='f'.repeat(40),H='9'.repeat(40),B='8'.repeat(40);
 for(const state of ['failed','not_started','pending_or_unknown','tested']){
   const p=await workPage();
   const data={...detail,sharedRequests:[{requestId:'shared',conversationId:summary.conversationId,
     history:[{H:old,B:'old-base',target:'main'}],validation:{state,H,B,target:'main'}}]};
   p.run('Object.assign(projectWorkData(),'+JSON.stringify({selected:summary.id,detail:data,works:[summary]})+
     ");state=null;view='project-work';renderProjectWork();");
   const root=p.nodes.get('content'),text=bodyText(root);
   assert.ok(find(root,'查看共同补充 shared'));assert.ok(find(root,'核对历史成果 '+old));
   assert.ok(text.includes(state==='failed'?'当前共同验证失败，提交 '+H:state==='not_started'?'当前组合尚未验证':
      state==='tested'?'当前共同验证已通过，交付登记待核':'当前共同验证状态待核'));
   assert.doesNotMatch(text,/共同组合成果/);assert.equal(p.fetchCalls.length,0);
 }
});

test('a selected active work refreshes detail even if its list timestamp and execution summary did not change',async()=>{
  const p=await workPage(),active={...list,works:[{...summary,active:true}]};
  p.run("render=()=>{};projectWorkData().selected="+JSON.stringify(summary.id));
  for(const index of [0,2]){
    const poll=p.run('loadProjectWorks()');
    respond(p,index,active);await flush();
    assert.equal(p.fetchCalls[index+1]!.path,'/api/project-work/'+summary.id);
    respond(p,index+1,{...detail,draft:{...detail.draft,goal:'observed '+index}});
    await poll;
    assert.equal(p.run('projectWorkData().detail.draft.goal'),'observed '+index);
  }
  const settled=p.run('loadProjectWorks()');respond(p,4,list);await settled;
  assert.equal(p.fetchCalls.length,5);
  assert.ok(p.fetchCalls.every(call=>call.options.method!=='POST'));
});

test('review details retain every intermediate page with its findings, evidence, gaps and questions in order',async()=>{
  const p=await workPage(),initial={report:'First review'},exchanged={report:'Exchanged review',verdict:'NEEDS_EVIDENCE'};
  const pages=[1,2].map(index=>({report:'Additional text '+index,ownerQuestions:['Question '+index],coverageGaps:['Gap '+index],
    findings:[{id:'R'+index,priority:1,description:'Finding '+index,evidence:['Proof '+index]}]}));
  const seat={initial,exchanged,reports:[initial,...pages,exchanged]};
  const panel=p.run("projectWorkReviewReport('OpenAI',"+JSON.stringify(seat)+')');
  const text=bodyText(panel);
  assert.match(text,/First review[\s\S]*Additional text 1[\s\S]*Additional text 2[\s\S]*Exchanged review/);
  for(const i of [1,2]){
    const block=panel.children.find((n:any)=>n.children?.[0]?.textContent==='补读 '+i);
    assert.ok(block);
    for(const field of ['Additional text','Finding','Proof','Gap','Question'])assert.ok(bodyText(block).includes(field+' '+i));
    assert.ok(!bodyText(block).includes('Question '+(3-i)));
  }
  assert.equal(p.fetchCalls.length,0);
});

test('stopping an Issue draft and sealing its existing result act on the original request and goal only',async()=>{
  const p=await workPage(),requestId=summary.id,goal='saved draft goal';
  const render=(state:string,extra:object={})=>p.run('Object.assign(projectWorkData(),'+JSON.stringify({
    works:[],issueProposal:{requestId,goal,state,title:'Existing title',body:'Existing body',...extra}})+
    ");view='project-work';renderProjectWork();render=()=>{};");
  render('running');
  const root=p.nodes.get('content');
  assert.equal(p.fetchCalls.length,0);
  const stop=find(root,'停止拟定这份草案').onclick();
  assert.equal(p.fetchCalls[0]!.path,'/api/project-work/'+requestId+'/stop-draft');
  assert.deepEqual(JSON.parse(p.fetchCalls[0]!.options.body),{});
  respond(p,0,{stopped:true});await flush();respond(p,1,{works:[],issueProposal:{state:'stopped',requestId,goal}});await stop;
  p.run('renderProjectWork()');
  assert.match(bodyText(root),/已停止后续拟定，原草案请求和已发出的输入保留/);
  assert.equal(find(root,'停止拟定这份草案'),undefined);
  render('ready',{needsSeal:true});
  assert.equal(find(root,'在 GitHub 打开待提交的 Issue'),undefined);
  const editor=p.nodes.get('work-issue-proposal-goal')!;editor.value='unsubmitted edit';editor.oninput();
  const seal=find(root,'核对并登记已有草案，不重新拟定').onclick();
  assert.equal(p.fetchCalls[2]!.path,'/api/project-work/draft-issue');
  assert.deepEqual(JSON.parse(p.fetchCalls[2]!.options.body),{requestId,goal,sealOnly:true});
  respond(p,2,{error:'project_issue_proposal_association_changed'},503);await seal;
  render('ready',{needsSeal:false});
  assert.ok(find(root,'在 GitHub 打开待提交的 Issue'));
  assert.equal(p.fetchCalls.filter(call=>call.options.method==='POST').length,2);
});

test('an interrupted retained restart uses the original Codex intent throughout recovery and successor start',async()=>{
  const p=await workPage(),restart={predecessor:{version:1,resumeNative:true,project:{}},successor:{version:2}};
  const draft={...detail.draft,version:1,stage:'execution',restart,projectDevelopment:true,catalog:{path:'fixture'}};
  const execution={reason:'executor_wait_timeout',phase:'active_or_unknown',nativeExecution:true,failureKind:'ended_native_implementation_timeout'};
  p.run('const implementationReason=value=>value;Object.assign(projectWorkData(),'+JSON.stringify({
    selected:summary.id,works:[{...summary,execution}],detail:{draft}})+");view='project-work';renderProjectWork();render=()=>{};");
  const root=p.nodes.get('content');
  assert.doesNotMatch(bodyText(root),/不迁移旧改动|从原起点重做一次/);
  assert.equal(find(root,'保留改动并继续原 Codex 会话'),undefined);
  assert.equal(p.fetchCalls.length,0);
  const resume=find(root,'继续结清原失败，保留改动并继续原 Codex 会话').onclick();
  assert.equal(p.fetchCalls[0]!.path,'/api/project-work/'+summary.id+'/restart-failure');
  assert.deepEqual(JSON.parse(p.fetchCalls[0]!.options.body),{resumeNative:true});
  respond(p,0,{error:'project_work_restart_project_authorization_changed'},503);await resume;
  const proposal={goal:'same goal',acceptance:[],allowedPaths:[],protectedPaths:[],questions:[],
    validation:{description:'fixed',script:'test'},report:'old proposal'};
  const next={...draft,version:2,catalog:undefined,stage:'prepared',preparation:{proposal,proposalDigest:'original'}};
  const title='使用原项目授权保留改动并继续原 Codex 会话';
  p.run('projectWorkData().detail='+JSON.stringify({draft:next})+';projectWorkData().works[0].execution=null;renderProjectWork();');
  assert.equal(find(root,title),undefined);
  p.run('projectWorkData().detail.draft.currentCheck={};renderProjectWork();');
  const start=find(root,title).onclick();
  assert.deepEqual(JSON.parse(p.fetchCalls[1]!.options.body),{version:2,proposalSha256:'original',projectDevelopment:true});
  respond(p,1,{error:'project_work_restart_project_authorization_changed'},503);await start;
});

test('a historical failed joint verification is read on the original member, distinct from current delivery',async()=>{
  const p=await workPage(),H='a'.repeat(40),B='b'.repeat(40),target='main',requestId='shared-failed';
  const receipt={requestId,conversationId:summary.conversationId,history:[{H,B,target,passed:false}],validation:{state:'not_started'}};
  p.run('Object.assign(projectWorkData(),'+JSON.stringify({selected:summary.id,detail:{...detail,sharedRequests:[receipt]},works:[summary]})+
    ");view='project-work';renderProjectWork();");
  const root=p.nodes.get('content');
  assert.equal(find(root,'核对历史成果 '+H),undefined);assert.equal(p.fetchCalls.length,0);
  const open=find(root,'核对历史验证失败 '+H).onclick();
  assert.equal(p.fetchCalls[0]!.path,'/api/project-work/'+summary.id+'/shared-history/'+requestId+'/'+H);
  assert.notEqual(p.fetchCalls[0]!.options.method,'POST');
  respond(p,0,{H,B,target,T:'c'.repeat(40),criteria:{testPlanSha256:'d'.repeat(64)},
    validation:{passed:false,tools:[{id:'scenario-a',status:'failed'},{id:'scenario-b',status:'passed'}]}});await open;
  assert.match(bodyText(root),/历史验证失败 · scenario-a failed，scenario-b passed/);
  assert.match(bodyText(root),/当前组合尚未验证/);assert.doesNotMatch(bodyText(root),/当前共同验证已通过/);
});
