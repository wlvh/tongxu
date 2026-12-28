import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createContext,runInContext} from 'node:vm';
import {randomUUID} from 'node:crypto';
import {registerHooks} from 'node:module';

// The frozen project acceptance runs this file directly as TypeScript in a
// source-only checkout. Use the same review validator in that run and in dist.
const sourceRun=import.meta.url.endsWith('.ts');
const sourceRoot=new URL('../../src/',import.meta.url).href;
const sourceImports=sourceRun?registerHooks({resolve(specifier,context,next){
  if(context.parentURL&&specifier.startsWith('.')&&specifier.endsWith('.js')&&new URL(specifier,context.parentURL).href.startsWith(sourceRoot))
    return next(specifier.slice(0,-3)+'.ts',context);
  return next(specifier,context);
}}):null;
const {validateFormalReview}=await import('../../src/formal-review-contract.js').finally(()=>sourceImports?.deregister());

async function page(){
  class Element{[key:string]:any;children:Element[]=[];dataset:Record<string,string>={};value='';textContent='';constructor(readonly tag:string){}append(...children:Element[]){for(const child of children)child.parentElement=this;this.children.push(...children);}replaceChildren(...children:Element[]){const detach=(n:Element)=>{if(n.id&&nodes.get(n.id)===n)nodes.delete(n.id);for(const c of n.children)detach(c);};for(const child of this.children)if(!children.includes(child))detach(child);this.children=[];this.append(...children);}setAttribute(k:string,v:string){this[k]=v;}set id(v:string){this.elementId=v;nodes.set(v,this);}get id(){return this.elementId??'';}focus(){document.activeElement=this;}setSelectionRange(start:number,end:number){this.selectionStart=start;this.selectionEnd=end;}}
  const nodes=new Map<string,Element>(),get=(id:string)=>{if(!nodes.has(id))nodes.set(id,new Element(id));return nodes.get(id)!;},calls:Array<{path:string;resolve:(v:any)=>void;reject:(e:Error)=>void}>=[];
  const document:any={activeElement:null,body:{classList:{toggle:()=>{}}}},timers=new Map<number,()=>unknown>();let sequence=0,mainRenders=0;const sends:Array<{path:string;options:any;resolve:(v:any)=>void}>=[];
  const context=createContext({crypto:{randomUUID},entryInfo:{githubProjects:true},gh:{account:{id:7},selected:{id:1,fullName:'fixture/project'},epoch:1},view:'github',key:'key',state:null,document,setTimeout:(fn:()=>unknown)=>{timers.set(++sequence,fn);return sequence;},clearTimeout:(id:number)=>timers.delete(id),githubErrors:{},rememberWorkbenchPosition:()=>{},forgetWorkbenchPosition:()=>{},readableReason:(x:any)=>x,date:(x:any)=>x,openSecretaryReport:()=>{},$:get,el:(tag:string,text?:string)=>Object.assign(new Element(tag),{textContent:text??''}),append:(e:Element,...items:Element[])=>{e.append(...items);return e;},intro:()=>new Element('intro'),renderGithub:()=>{mainRenders++;},api:(path:string)=>new Promise((resolve,reject)=>calls.push({path,resolve,reject})),render:()=>{mainRenders++;}});
  (context as any).workspaceFetch=(path:string,options:any)=>new Promise(resolve=>sends.push({path,options,resolve}));
  runInContext(await readFile(new URL(sourceRun?'../../web/workbench/project-chat.js':'../../../web/workbench/project-chat.js',import.meta.url),'utf8'),context);return {run:(s:string)=>runInContext(s,context),calls,sends,nodes,document,timers,mainRenders:()=>mainRenders,fireTimer:()=>{const [id,fn]=[...timers][0]!;timers.delete(id);return fn();}};
}
const A='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',B='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const list={available:true,conversations:[{id:A,title:'A'},{id:B,title:'B'}],busy:[],executionKind:'fixture'};
const messages=(id:string)=>[{id:id+'-answer',question:'question '+id,status:'completed',answer:'answer '+id,receipt:{reportSha256:id},active:false}];
const flush=()=>new Promise(r=>setImmediate(r));
for(const asking of [[],['OpenAI'],['Moonshot'],['OpenAI','Moonshot']])test('supplement review displays exact Owner questions from '+(asking.join(' and ')||'neither company'),async()=>{
  const p=await page(),H='a'.repeat(40),digest='b'.repeat(64),target={source:'A',requestId:A,task:'task-A',operation:A};
  const question=(company:string)=>company+' asks whether the download deadline remains inclusive.';
  const review=(company:string)=>{
    const ownerQuestions=asking.includes(company)?[question(company)]:[];
    return validateFormalReview({candidateH:H,reviewedInputSha256:digest,verdict:ownerQuestions.length?'OWNER_DECISION_REQUIRED':'PASS',
      report:company+' final report',findings:[],coverageGaps:[],ownerQuestions},H,digest);
  };
  const planning={state:'returned',approved:!asking.length,openai:review('OpenAI'),moonshot:review('Moonshot')};
  const supplement={id:B,target,text:'Adjust the download deadline',original:{planning,ready:!asking.length,adopted:false}};
  p.run(`entryInfo.projectWork=true;Object.assign(chatData(),${JSON.stringify({...list,ready:true,initialLoaded:true,conversationId:A,supplements:[supplement]})});renderProjectChat()`);
  const row=p.nodes.get('project-chat-supplements')!.children[0]!;
  const texts=(node:any):string[]=>[node.textContent,...node.children.flatMap(texts)];
  for(const company of ['OpenAI','Moonshot']){
    const asked=asking.includes(company),heading=company+' · '+(asked?'OWNER_DECISION_REQUIRED':'PASS');
    const panel=row.children.find(node=>node.tag==='details'&&node.children[0]?.textContent===heading);
    assert.ok(panel);
    const content=texts(panel);
    assert.ok(content.includes(company+' final report'));
    assert.equal(content.includes('等待本人决定'),asked);
    assert.equal(content.includes(question(company)),asked);
    assert.ok(!content.includes(question(company==='OpenAI'?'Moonshot':'OpenAI')));
  }
  assert.equal(row.children.some(node=>node.textContent==='继续原补充'),!asking.length);
  assert.ok(!texts(row).some(text=>text.includes('已采用需求')));
  assert.deepEqual([p.calls.length,p.sends.length],[0,0]);
});
test('a completed formal adoption needs no ordinary request number to display its tested commit',async()=>{
  const p=await page(),target={source:'A',requestId:A,task:'task-A',operation:A},H='b'.repeat(40);
  const row={id:B,target,compiledRequest:null,text:'Keep the completed result',original:{formalRepair:true,
    completeCapture:true,successful:true,delivered:true,adopted:true,reason:null,requirementSha256:'a'.repeat(64),
    coveringCandidate:H,recipient:{sessionId:'the-current-fixer'},issue:72,report:{report:'Applied.'}}};
  p.run(`Object.assign(chatData(),${JSON.stringify({...list,ready:true,initialLoaded:true,conversationId:A,supplements:[row]})});renderProjectChat()`);
  const text=p.nodes.get('project-chat-supplements')!.children[0]!.children.map(el=>el.textContent).join(' ');
  assert.match(text,/已采用/);assert.ok(text.includes(H)&&text.includes('the-current-fixer'));
  assert.doesNotMatch(text,/等待原回合|收件不等于送达/);
  assert.deepEqual([p.calls.length,p.sends.length],[0,0]);
});
test('a delivered late supplement offers explicit ordinary continuation without showing adoption or coverage',async()=>{
  const p=await page(),target={source:'A',requestId:A,task:'task-A',operation:A};
  const row={id:B,target,text:'Late validated change',original:{formalRepair:true,completeCapture:true,delivered:true,adopted:false,
    coveringCandidate:null,ready:true,endedRepair:{operation:A},recipient:{sessionId:'original-review'},issue:72,report:{report:'Original reply'}}};
  p.run(`Object.assign(chatData(),${JSON.stringify({...list,ready:true,initialLoaded:true,conversationId:A,supplements:[row]})});renderProjectChat()`);
  const children=p.nodes.get('project-chat-supplements')!.children[0]!.children;
  assert.ok(children.some(el=>el.textContent.includes('original-review')));
  assert.ok(children.some(el=>el.textContent==='Original reply'));
  assert.equal(children.some(el=>/已采用需求|验证通过的候选/.test(el.textContent)),false);
  assert.equal(p.sends.length,0);
  const action=children.find(el=>el.textContent==='交回原实施并继续补充')!.onclick();
  assert.equal(p.sends[0]!.path,'/api/project-secretary/continue-supplements');
  assert.deepEqual(JSON.parse(p.sends[0]!.options.body),{target});
  p.sends[0]!.resolve({ok:true,status:202,json:async()=>({})});await flush();
  p.calls[0]!.resolve(list);await flush();p.calls[1]!.resolve({messages:[],supplements:[row]});await action;
});
test('a shared supplement exposes its own reviewed contract, exact revision action and separate joint result',async()=>{
  const p=await page(),target={source:'A',requestId:A,task:'task-A',operation:A},revise='c'.repeat(64);
  const receipt={id:B,target,originalRequestId:A,text:'The original group request',
    original:{issue:72,H1:'a'.repeat(40),canRequestReview:true,planning:{state:'returned',canRevise:true,reviewSha256:revise}}};
  const group={id:A,state:'awaiting_shared_review',members:[{id:B,target}]};
  p.run(`entryInfo.projectWork=true;Object.assign(chatData(),${JSON.stringify({...list,ready:true,initialLoaded:true,
    conversationId:A,supplements:[receipt],sharedSupplements:[group]})});renderProjectChat()`);
  const buttons=()=>p.nodes.get('project-chat-supplements')!.children.flatMap(row=>row.children).filter(el=>el.tag==='button');
  const finish=async(index:number,action:Promise<unknown>,projection:object)=>{
    p.sends[index]!.resolve({ok:false,status:503,json:async()=>({error:'fixture'})});
    await flush();p.calls[index*2]!.resolve(list);
    await flush();p.calls[index*2+1]!.resolve({messages:[],supplements:[receipt],sharedSupplements:[projection]});
    await action;
  };
  assert.equal(buttons().some(el=>el.textContent==='按原双审意见修订并重审'),false);
  const begin=buttons().find(el=>el.textContent.includes('准备并审查共同约定'))!.onclick();
  assert.equal(p.sends[0]!.path,'/api/project-secretary/review-shared-supplement');
  assert.deepEqual(JSON.parse(p.sends[0]!.options.body),{requestId:A,member:B});
  await finish(0,begin,group);
  const accepted={...group,state:'reviewed',decision:{requirement:'Use the same report ID',acceptance:['Queued reports cannot download']},canVerify:true};
  p.run(`chatData().sharedSupplements=[${JSON.stringify(accepted)}];renderProjectChat()`);
  const revision=buttons().find(el=>el.textContent==='按原双审意见修订并重审')!.onclick();
  assert.equal(p.sends[1]!.path,'/api/project-secretary/review-supplement');
  assert.deepEqual(JSON.parse(p.sends[1]!.options.body),{requestId:B,revise});
  await finish(1,revision,accepted);
  const verify=buttons().find(el=>el.textContent==='验证各项工作的共同场景')!.onclick();
  assert.equal(p.sends[2]!.path,'/api/project-secretary/verify-shared-supplement');
  assert.deepEqual(JSON.parse(p.sends[2]!.options.body),{requestId:A});
  await finish(2,verify,accepted);
  p.run(`Object.assign(chatData().sharedSupplements[0],{validation:{state:'failed',H:'tested-head'},canVerify:false});renderProjectChat()`);
  const groupText=p.nodes.get('project-chat-supplements')!.children[0]!.children.map(el=>el.textContent);
  assert.ok(groupText.includes('组合登记测试失败：tested-head'));
  assert.equal(buttons().some(el=>el.textContent==='验证各项工作的共同场景'),false);
  const historical={...group,anchor:B,state:'returned',historicalDecision:{...accepted.decision,sha256:'old'},
    planning:{state:'returned',environmentRecheck:true,canRevise:true,reviewSha256:revise}};
  p.run(`chatData().sharedSupplements=[${JSON.stringify(historical)}];renderProjectChat()`);
  const recheck=buttons().find(el=>el.textContent==='补审原共同约定的验证环境')!.onclick();
  assert.equal(p.sends[3]!.path,'/api/project-secretary/review-shared-supplement');
  assert.deepEqual(JSON.parse(p.sends[3]!.options.body),{requestId:A,member:B,revise});
  await finish(3,recheck,historical);
});
test('a shared supplement review polls until its report returns even after all member receipts are complete',async()=>{
  const p=await page(),receipt={id:B,target:{source:'A',requestId:A,task:'task-A',operation:A},originalRequestId:A,
    text:'Keep the request visible',original:{completeCapture:true}};
  const group={id:A,state:'running',members:[{id:B,target:receipt.target}],planning:{state:'running'}};
  p.run(`Object.assign(chatData(),${JSON.stringify({...list,ready:true,initialLoaded:true,conversationId:A})})`);
  const load=p.run('loadProjectChat()');
  p.calls[0]!.resolve(list);await flush();
  p.calls[1]!.resolve({messages:[],supplements:[receipt],sharedSupplements:[group]});await load;
  assert.equal(p.timers.size,1);
  const poll=p.fireTimer();
  p.calls[2]!.resolve(list);await flush();
  p.calls[3]!.resolve({messages:[],supplements:[receipt],sharedSupplements:[{...group,state:'reviewed',planning:{state:'returned'}}]});
  await poll;
  assert.equal(p.run('chatData().sharedSupplements[0].planning.state'),'returned');
  assert.equal(p.timers.size,0);
  assert.equal(p.sends.length,0);
});
test('shared preparation identifies the member lacking a tested candidate without adopting the request',async()=>{
  const p=await page(),id=randomUUID(),first=randomUUID(),second=randomUUID();
  const a={source:'A',requestId:A,task:'task-A',operation:A},b={source:'B',requestId:B,task:'task-B',operation:B};
  const members=[{id:first,target:a},{id:second,target:b}];
  const group={id,state:'awaiting_requirements',members,planning:{state:'awaiting_requirements',missingCandidateMembers:[second]}};
  const receipts=members.map(member=>({...member,originalRequestId:id,text:'Generate the report in the background',original:{issue:123}}));
  p.run(`entryInfo.projectWork=true;Object.assign(chatData(),${JSON.stringify({...list,ready:true,initialLoaded:true,
    conversationId:A,supplements:receipts,sharedSupplements:[group]})});renderProjectChat()`);
  const children=p.nodes.get('project-chat-supplements')!.children[0]!.children;
  assert.ok(children.some(el=>el.textContent==='Issue #123 · 收件分项 '+second+' · 准备时缺少受测候选'));
  assert.ok(!children.some(el=>el.textContent.includes(first)));
  assert.ok(!children.some(el=>el.textContent.includes('已采用共同约定')||el.tag==='button'));
  assert.equal(p.sends.length,0);
});
test('the real conversation selector queues a new read and never paints a delayed A reply under B',async()=>{
  const p=await page();p.run(`Object.assign(chatData(),${JSON.stringify({...list,ready:true,initialLoaded:true,conversationId:A,messages:messages(A)})});renderProjectChat()`);
  const pending=p.run('loadProjectChat()');p.calls[0]!.resolve(list);await flush();assert.ok(p.calls[1]!.path.endsWith(A));
  p.nodes.get('project-chat-history')!.value=B;p.nodes.get('project-chat-history')!.onchange();p.calls[1]!.resolve({messages:messages(A)});await pending;await flush();
  assert.equal(p.run('chatData().conversationId'),B);assert.deepEqual(JSON.parse(p.run('JSON.stringify(chatData().messages)')),[]);assert.equal(p.calls[2]!.path,'/api/project-secretary');
  p.calls[2]!.resolve(list);await flush();assert.ok(p.calls[3]!.path.endsWith(B));p.calls[3]!.resolve({messages:messages(B)});await flush();assert.equal(p.run('chatData().messages[0].question'),'question '+B);
});
test('switching away and back during a read schedules the current project instead of leaving its composer loading forever',async()=>{
  const p=await page();p.run(`Object.assign(chatData(),${JSON.stringify({...list,ready:true,initialLoaded:true,conversationId:A,messages:messages(A)})});renderProjectChat()`);
  const pending=p.run('loadProjectChat()');p.calls[0]!.resolve(list);await flush();p.run("gh.epoch+=2;void loadProjectChat()");p.calls[1]!.resolve({messages:messages(A)});await pending;await flush();assert.equal(p.calls[2]!.path,'/api/project-secretary');p.calls[2]!.resolve(list);await flush();p.calls[3]!.resolve({messages:messages(A)});await flush();assert.equal(p.run('chatData().loading'),false);
});
test('refresh keeps the actual input element and draft while displaying a new answer',async()=>{
  const p=await page();p.run(`Object.assign(chatData(),${JSON.stringify({...list,ready:true,initialLoaded:true,conversationId:A,messages:[]})});renderProjectChat()`);const input=p.nodes.get('project-chat-input')!;input.value='我正在输入追问';input.oninput();const pending=p.run('loadProjectChat()');p.calls[0]!.resolve(list);await flush();p.calls[1]!.resolve({messages:messages(A)});await pending;assert.equal(p.nodes.get('project-chat-input'),input);assert.equal(input.value,'我正在输入追问');
});

test('main navigation and folding retain one composer, its draft and caret without a send or main-page redraw',async()=>{
  const p=await page();p.run(`Object.assign(chatData(),${JSON.stringify({...list,ready:true,initialLoaded:true,conversationId:A,messages:[]})});renderProjectChat()`);
  const input=p.nodes.get('project-chat-input')!,root=p.nodes.get('project-chat-root')!;input.value='边看 PR 边输入的草稿';input.oninput();input.focus();input.setSelectionRange(3,7);input.oncompositionstart();
  for(const view of ['github','tasks','ai-settings','retrospective']){p.run(`view=${JSON.stringify(view)};renderProjectChat()`);assert.equal(p.nodes.get('project-chat-input'),input);assert.equal(p.document.activeElement,input);assert.equal(input.selectionStart,3);assert.equal(input.value,'边看 PR 边输入的草稿');}
  p.run('setSecretaryOpen(false)');assert.equal(p.nodes.get('secretary-dock')!.hidden,true);p.run('setSecretaryOpen(true)');assert.equal(p.nodes.get('project-chat-root'),root);assert.equal(p.nodes.get('project-chat-input'),input);assert.equal(p.calls.length,0);assert.equal(p.mainRenders(),0);
});
test('active progress continues on another main page and while folded, without touching the main view or adding input',async()=>{
  const p=await page(),active={...list,busy:[{conversationId:A,requestId:'active',status:'running'}]};p.run(`Object.assign(chatData(),${JSON.stringify({...active,ready:true,initialLoaded:true,conversationId:A,messages:[]})});view='tasks';renderProjectChat()`);
  const first=p.run('loadProjectChat()');p.calls[0]!.resolve(active);await flush();p.calls[1]!.resolve({messages:[{id:'active',question:'q',status:'running',answer:null,active:true,owned:true}]});await first;assert.equal(p.timers.size,1);
  p.run('setSecretaryOpen(false)');assert.match(p.nodes.get('secretary-toggle')!.textContent,/处理中/);const poll=p.fireTimer();p.calls[2]!.resolve(list);await flush();p.calls[3]!.resolve({messages:messages(A)});await poll;
  assert.equal(p.run('view'),'tasks');assert.equal(p.run('chatData().messages[0].status'),'completed');assert.equal(p.timers.size,0);p.run('setSecretaryOpen(true)');assert.equal(p.nodes.get('project-chat-send')!.disabled,false);assert.equal(p.mainRenders(),0);assert.ok(p.calls.every(c=>c.path.startsWith('/api/project-secretary')));
});
for(const settlesAs of ['completed','queued'])test('an in-flight queue check keeps reading until it settles as '+settlesAs,async()=>{
  const p=await page(),queued={id:'queued',question:'saved question',status:'queued'},nextQuestion={conversationId:A,requestId:queued.id,checking:true};
  p.run(`Object.assign(chatData(),${JSON.stringify({ready:true,initialLoaded:true,conversationId:A})})`);
  const checking=p.run('loadProjectChat()');
  p.calls[0]!.resolve({...list,nextQuestion});await flush();
  p.calls[1]!.resolve({messages:[queued]});await checking;
  assert.equal(p.timers.size,1);
  const poll=p.fireTimer();
  p.calls[2]!.resolve({...list,nextQuestion:settlesAs==='queued'?{...nextQuestion,checking:false}:null});await flush();
  p.calls[3]!.resolve({messages:[settlesAs==='queued'?queued:{...queued,status:'completed',answer:'saved answer',receipt:{reportSha256:'fixture'}}]});
  await poll;
  assert.equal(p.run('chatData().messages[0].status'),settlesAs);
  assert.equal(p.timers.size,0);
  assert.equal(p.sends.length,0);
});
test('a stale withdrawal asks to withdraw only and reads back the running turn after a conflict',async()=>{
  const p=await page(),message={id:'queued',question:'saved question',status:'queued'};
  p.run(`Object.assign(chatData(),${JSON.stringify({...list,ready:true,initialLoaded:true,conversationId:A,messages:[message]})});renderProjectChat()`);
  const findButton=(text:string)=>p.nodes.get('project-chat-lines')!.children.flatMap(m=>m.children).find(el=>el.textContent===text);
  const clicked=findButton('撤回待处理消息')!.onclick();
  const withdrawal=p.sends[0]!;
  assert.equal(withdrawal.path,'/api/project-secretary/stop');
  assert.deepEqual(JSON.parse(withdrawal.options.body),{requestId:message.id,withdrawQueued:true});
  withdrawal.resolve({status:409,ok:false,json:async()=>({error:'project_chat_withdrawal_state_changed'})});
  await flush();p.calls[0]!.resolve({...list,busy:[{status:'running'}]});await flush();
  p.calls[1]!.resolve({messages:[{...message,status:'running',active:true,owned:true}]});await clicked;
  assert.match(p.nodes.get('project-chat-notice')!.textContent,/撤回没有停止本轮/);
  assert.equal(findButton('撤回待处理消息'),undefined);
  assert.equal(p.sends.length,1);
  const stop=findButton('停止本轮')!.onclick();
  assert.deepEqual(JSON.parse(p.sends[1]!.options.body),{requestId:message.id});
  p.sends[1]!.resolve({ok:true,json:async()=>({stopRequested:true})});
  await flush();p.calls[2]!.resolve(list);await flush();
  p.calls[3]!.resolve({messages:[{...message,status:'interrupted',problem:'native_turn_interrupted'}]});await stop;
});
test('an interrupted owned turn is readable in the companion and never presented as a final answer',async()=>{
  const p=await page();p.run(`Object.assign(chatData(),${JSON.stringify({...list,ready:true,initialLoaded:true,conversationId:A,messages:[{id:'stopped',question:'q',status:'interrupted',problem:'native_turn_interrupted',answer:null,active:false,owned:false}]})});renderProjectChat()`);
  const text=(e:any):string=>e.textContent+e.children.map(text).join('');const result=text(p.nodes.get('project-chat-lines'));assert.match(result,/本轮已中断，未形成完整回答/);assert.doesNotMatch(result,/native_turn_interrupted|停止本轮/);assert.equal(p.calls.length,0);
});
test('a late reply from another project cannot replace the visible conversation or its unsent draft',async()=>{
  const p=await page();p.run(`Object.assign(chatData(),${JSON.stringify({...list,ready:true,initialLoaded:true,conversationId:A,messages:[]})});renderProjectChat()`);const original=p.nodes.get('project-chat-input')!;original.value='项目 A 草稿';original.oninput();const pending=p.run('loadProjectChat()');p.calls[0]!.resolve(list);await flush();
  p.run("gh.epoch++;gh.selected={id:2,fullName:'fixture/other'};renderProjectChat();");const other=p.nodes.get('project-chat-input')!;assert.notEqual(other,original);assert.equal(other.value,'');other.value='项目 B 草稿';other.oninput();p.calls[1]!.resolve({messages:messages(A)});await pending;assert.equal(other.value,'项目 B 草稿');assert.deepEqual(JSON.parse(p.run('JSON.stringify(chatData().messages)')),[]);
  p.run("gh.epoch++;gh.selected={id:1,fullName:'fixture/project'};renderProjectChat()");assert.equal(p.nodes.get('project-chat-input')!.value,'项目 A 草稿');assert.equal(p.mainRenders(),0);
});

test('a busy secretary keeps the bounded task supplement composer available and posts only a saved intent',async()=>{
 const p=await page(),target={source:'implementation',requestId:'original',task:'a'.repeat(64),operation:'12345678-1234-4234-8234-123456789abc'},receipt={id:'new',text:'保留原结果补充',target,cancelled:false,compiledRequest:null,original:{ready:false,reason:'project_supplement_original_pending_or_unknown'}};
 p.run(`Object.assign(chatData(),${JSON.stringify({...list,ready:true,initialLoaded:true,conversationId:A,messages:[],busy:[{requestId:'secretary-busy',status:'running'}],supplementTargets:[{...target,title:'原任务A'}]})});renderProjectChat()`);
 assert.equal(p.nodes.get('project-chat-send')!.disabled,false);const choose=p.nodes.get('project-chat-recipient')!;choose.value=JSON.stringify(target);choose.onchange();assert.equal(p.nodes.get('project-chat-send')!.disabled,false);const input=p.nodes.get('project-chat-input')!;input.value=receipt.text;input.oninput();p.run('loadProjectChat=async()=>{}');const pending=p.run('sendProjectChat()');assert.equal(p.sends.length,1);assert.equal(p.sends[0]!.path,'/api/project-secretary/supplement');const body=JSON.parse(p.sends[0]!.options.body);assert.deepEqual(body.target,target);assert.equal(body.text,receipt.text);assert.equal(body.conversationId,A);assert.equal(Object.hasOwn(body,'parent'),false);p.sends[0]!.resolve({ok:true,json:async()=>({received:true,newModelInputs:0})});await pending;
 p.run(`chatData().supplements=[${JSON.stringify(receipt)}];renderProjectChat()`);assert.equal(p.nodes.get('project-chat-supplements')!.children[0]!.children[0]!.textContent,'补充已收件');assert.equal(p.mainRenders(),0);
});

test('a saved ordinary question can select two affected works while the secretary is busy',async()=>{
  const p=await page(),targets=[{source:'work-a',requestId:A,task:'A',operation:A},{source:'work-b',requestId:B,task:'B',operation:B}];
  p.document.createTextNode=(text:string)=>({textContent:text,children:[]});
  const message={id:B,question:'  保留这条原话，再补充两项工作。\n',status:'queued',canAssociateSupplement:true};
  p.run(`Object.assign(chatData(),${JSON.stringify({...list,ready:true,initialLoaded:true,conversationId:A,messages:[message],
    busy:[{requestId:A,status:'running'}],supplementTargets:targets.map((target,i)=>({...target,title:'工作 '+(i+1)}))})});renderProjectChat()`);
  const control=()=>p.nodes.get('project-chat-lines')!.children[0]!.children.find(el=>el.tag==='details')!;
  const button=()=>control().children.find(el=>el.tag==='button')!;
  assert.equal(control().children[0]!.textContent,'关联受影响的工作');
  assert.equal(button().disabled,true);
  control().open=true;control().ontoggle();
  for(const label of control().children.filter(el=>el.tag==='label')){
    const input=label.children[0]!;input.checked=true;input.onchange();
  }
  p.run("const retainedTargets=chatData().supplementTargets;chatData().supplementTargets=retainedTargets.slice(0,1);renderProjectChat()");
  assert.equal(button().disabled,true);
  assert.equal(p.sends.length,0);
  p.run("chatData().supplementTargets=retainedTargets;chatData().messages[0].active=true;renderProjectChat();loadProjectChat=async()=>{}");
  assert.equal(control().open,true);
  assert.equal(button().disabled,false);
  const save=button().onclick();
  assert.equal(p.sends[0]!.path,'/api/project-secretary/associate-supplement');
  assert.deepEqual(JSON.parse(p.sends[0]!.options.body),{requestId:B,targets});
  p.sends[0]!.resolve({ok:true,json:async()=>({received:true,newModelInputs:0})});await save;
  p.run('chatData().messages[0].canAssociateSupplement=false;renderProjectChat()');
  assert.equal(control(),undefined);
  assert.equal(p.sends.length,1);
});



test('S2 supplement readback preserves full original receipt IDs and cancellation identity', async () => {
  const p = await page();
  const legacyId = '12345678-1234-4234-8234-123456789ab1';
  const sharedOriginalId = '12345678-1234-4234-8234-123456789ab2';
  const partId = 'abcdef90-1234-4234-8234-123456789ab3';
  const supplements = [
    {id: legacyId, text: '旧单项原文', cancelled: false},
    {id: partId, originalRequestId: sharedOriginalId, text: '共同原件的一条分项', cancelled: false},
  ];
  const readConversation = async (call: number) => {
    assert.equal(p.calls[call]!.path, '/api/project-secretary');
    p.calls[call]!.resolve(list);
    await flush();
    assert.equal(p.calls[call + 1]!.path, '/api/project-secretary/conversations/' + A);
    p.calls[call + 1]!.resolve({messages: messages(A), supplements});
  };
  const cards = () => p.nodes.get('project-chat-supplements')!.children;
  const text = (node: any): string => node.textContent + node.children.map(text).join('');
  const checkCards = () => {
    assert.equal(cards().length, 2);
    assert.ok(cards()[0]!.children.some(node => node.textContent === '原收件编号：' + legacyId));
    assert.ok(cards()[1]!.children.some(node => node.textContent === '原收件编号：' + sharedOriginalId));
    assert.ok(!text(cards()[0]).includes(sharedOriginalId));
    assert.ok(!text(cards()[1]).includes(legacyId));
    assert.ok(!text(cards()[1]).includes(partId));
    for (const card of cards()) assert.match(text(card), /收件不等于送达/);
  };

  // Open the ordinary conversation from an empty page, then view it again.
  const before = p.sends.length;
  let pending = p.run('loadProjectChat()');
  await readConversation(0);
  await pending;
  checkCards();
  assert.equal(p.sends.length, before);

  pending = p.run('loadProjectChat()');
  await readConversation(2);
  await pending;
  checkCards();
  assert.equal(p.sends.length, before);

  const cancel = cards()[1]!.children.find(node => node.tag === 'button' && node.textContent === '取消未发送补充');
  assert.ok(cancel);
  pending = cancel.onclick();
  assert.equal(p.sends.length, before + 1);
  const action = p.sends[before]!;
  assert.equal(action.path, '/api/project-secretary/cancel-supplement');
  assert.equal(action.options.method, 'POST');
  assert.deepEqual(JSON.parse(action.options.body), {requestId: partId});

  supplements[1]!.cancelled = true;
  action.resolve({ok: true, json: async () => ({requestId: partId, cancelled: true, newModelInputs: 0})});
  await flush();
  await readConversation(4);
  await pending;
  assert.match(text(cards()[0]), /补充已收件/);
  assert.match(text(cards()[1]), /补充已取消/);
  assert.ok(cards()[1]!.children.some(node => node.textContent === '原收件编号：' + sharedOriginalId));
  assert.equal(p.sends.length, before + 1);
});

test('selected approved work can be saved while busy and cold-read at the original request',async()=>{
 const p=await page(),target={source:'implementation',issueNumber:74};
 const previous={id:B,question:'Original request',status:'running',active:true};
 const busyList={...list,busy:[{id:B,status:'running'}],workOptions:[{...target,title:'Issue #74'}]};
 p.run(`Object.assign(chatData(),${JSON.stringify({...busyList,ready:true,initialLoaded:true,conversationId:A,messages:[previous]})});renderProjectChat()`);
 const choose=p.nodes.get('project-chat-recipient')!;
 choose.value=JSON.stringify({kind:'project_work',target});choose.onchange();
 assert.equal(p.nodes.get('project-chat-send')!.disabled,false);
 assert.match(p.nodes.get('project-chat-limit')!.textContent,/额外文字不增加权限/);
 const input=p.nodes.get('project-chat-input')!,question='保留这段完整原话并办理所选工作';
 input.value=question;input.oninput();
 const pending=p.run('sendProjectChat()');
 assert.equal(p.sends[0]!.path,'/api/project-secretary/ask');
 const {requestId,...body}=JSON.parse(p.sends[0]!.options.body);
 assert.deepEqual(body,{workTarget:target,question,conversationId:A,parent:B});
 const queued={id:requestId,question,status:'queued',active:false};
 const receipt={id:requestId,text:question,target,originalRequestId:requestId,original:null};
 const detail={messages:[previous,queued],workRequests:[receipt]};
 p.sends[0]!.resolve({ok:true,status:202,json:async()=>({requestId,status:'queued'})});
 await flush();p.calls[0]!.resolve(busyList);
 await flush();p.calls[1]!.resolve(detail);await pending;
 assert.equal(input.value,'');
 assert.equal(p.run('chatData().workRequests[0].id'),requestId);
 assert.equal(p.run('chatData().messages[1].status'),'queued');
 assert.equal(p.sends.length,1);

 const cold=await page();
 cold.run(`Object.assign(chatData(),${JSON.stringify({initialLoaded:true,conversationId:A})})`);
 const reading=cold.run('loadProjectChat()');
 cold.calls[0]!.resolve(busyList);await flush();
 assert.equal(cold.calls[1]!.path,'/api/project-secretary/conversations/'+A);
 cold.calls[1]!.resolve(detail);await reading;
 assert.equal(cold.run('chatData().workRequests[0].id'),requestId);
 assert.equal(cold.run('chatData().messages[1].id'),requestId);
 assert.equal(cold.run('chatData().messages[1].status'),'queued');
 assert.equal(cold.sends.length,0);
});

test('secretary answer completion cannot replace original work state or its unsettled complete report',async()=>{
 const p=await page(),receipt={id:A,text:'work',target:{source:'implementation',issueNumber:74},originalRequestId:A,linkedExisting:true,cancelRequested:false,original:{phase:'active_or_unknown',status:null,controllerActive:true,resourcesSettled:false,report:null}};p.run(`Object.assign(chatData(),${JSON.stringify({...list,ready:true,initialLoaded:true,conversationId:A,messages:messages(A),workRequests:[receipt]})});renderProjectChat()`);const text=(e:any):string=>e.textContent+e.children.map(text).join('');assert.match(text(p.nodes.get('project-chat-work')),/原实施已开始或状态待核/);assert.match(text(p.nodes.get('project-chat-work')),/新增文字没有冒称被旧实施消费/);assert.doesNotMatch(text(p.nodes.get('project-chat-work')),/原实施已有完整结果/);p.run(`chatData().workRequests[0].original=${JSON.stringify({phase:'returned',status:'completed',H0:'a'.repeat(40),H1:'b'.repeat(40),controllerActive:false,resourcesSettled:false,report:{completeCapture:true,report:{report:'FULL ORIGINAL ROLE REPORT'}}})};renderProjectChat()`);assert.match(text(p.nodes.get('project-chat-work')),/FULL ORIGINAL ROLE REPORT/);assert.match(text(p.nodes.get('project-chat-work')),/原资源结果仍待核/);assert.match(text(p.nodes.get('project-chat-work')),/实施提交 bbbbbbbbbbbb/);p.run("Object.assign(chatData().workRequests[0].original,{status:'no_change',H1:null});renderProjectChat()");assert.match(text(p.nodes.get('project-chat-work')),/未产生新提交，结果基于原提交 aaaaaaaaaaaa/);p.run("chatData().workRequests[0].original=null;chatData().workRequests[0].problem='implementation_issue_source_changed';renderProjectChat()");assert.match(text(p.nodes.get('project-chat-work')),/原工作状态待核/);assert.equal(p.sends.length,0);
});

test('rejected work cancellation keeps original execution and unsettled resources observable without new input',async()=>{
 const p=await page(),receipt={id:A,text:'selected work',target:{source:'implementation',issueNumber:74},originalRequestId:A,cancelRequested:true,problem:'implementation_sent_or_unknown_cannot_cancel',original:{phase:'active_or_unknown',status:null as string|null,controllerActive:true,resourcesSettled:false,report:null as any,H0:'a'.repeat(40),H1:null}};
 p.run(`Object.assign(chatData(),${JSON.stringify({...list,ready:true,initialLoaded:true,conversationId:A,messages:messages(A),workRequests:[receipt]})});renderProjectChat()`);const input=p.nodes.get('project-chat-input')!;input.value='保留当前草稿';input.oninput();
 let pending=p.run('loadProjectChat()');p.calls[0]!.resolve(list);await flush();p.calls[1]!.resolve({messages:messages(A),workRequests:[receipt]});await pending;assert.equal(p.timers.size,1);
 // An original whose controller ended but whose execution is unknown still
 // needs observation; cancellation intent is not a terminal execution fact.
 receipt.original.controllerActive=false;pending=p.fireTimer();p.calls[2]!.resolve(list);await flush();p.calls[3]!.resolve({messages:messages(A),workRequests:[receipt]});await pending;assert.equal(p.timers.size,1);
 receipt.original.phase='returned';receipt.original.status='no_change';receipt.original.report={completeCapture:true,report:{report:'LATE COMPLETE ORIGINAL REPORT'}};pending=p.fireTimer();p.calls[4]!.resolve(list);await flush();p.calls[5]!.resolve({messages:messages(A),workRequests:[receipt]});await pending;assert.equal(p.timers.size,1);const text=(e:any):string=>e.textContent+e.children.map(text).join('');assert.match(text(p.nodes.get('project-chat-work')),/LATE COMPLETE ORIGINAL REPORT/);assert.match(text(p.nodes.get('project-chat-work')),/原资源结果仍待核/);
 receipt.original.resourcesSettled=true;pending=p.fireTimer();p.calls[6]!.resolve(list);await flush();p.calls[7]!.resolve({messages:messages(A),workRequests:[receipt]});await pending;assert.equal(p.timers.size,0);assert.equal(p.nodes.get('project-chat-input'),input);assert.equal(input.value,'保留当前草稿');assert.equal(p.sends.length,0);assert.ok(p.calls.every(c=>c.path.startsWith('/api/project-secretary')));
});

test('cancelled work with no original or a settled unstarted terminal does not keep polling',async()=>{
 for(const original of [null,{phase:'returned',status:'cancelled_unstarted',controllerActive:false,resourcesSettled:true,report:null}]){
  const p=await page(),receipt={id:A,text:'cancelled intent',target:{source:'implementation',issueNumber:74},originalRequestId:original?A:null,cancelRequested:true,problem:null,original};p.run(`Object.assign(chatData(),${JSON.stringify({...list,ready:true,initialLoaded:true,conversationId:A,messages:messages(A)})})`);const pending=p.run('loadProjectChat()');p.calls[0]!.resolve(list);await flush();p.calls[1]!.resolve({messages:messages(A),workRequests:[receipt]});await pending;assert.equal(p.timers.size,0);assert.equal(p.sends.length,0);
 }
});


test('a tool-limit failure explains both the call budget and allowed tools without a false answer or resend',async()=>{
 const p=await page();p.run(`Object.assign(chatData(),${JSON.stringify({...list,ready:true,initialLoaded:true,conversationId:A,messages:[{id:'limited',question:'q',status:'failed',problem:'project_chat_tool_limit',answer:null,active:false,owned:false}]})});renderProjectChat()`);
 const text=(e:any):string=>e.textContent+e.children.map(text).join('');const result=text(p.nodes.get('project-chat-lines'));assert.match(result,/每轮最多调用24次/);assert.match(result,/当前模式已登记的工具/);assert.match(result,/未形成完整回答/);assert.doesNotMatch(result,/project_chat_tool_limit|正在读取资料并回答/);assert.equal(p.sends.length,0);assert.equal(p.timers.size,0);
});

test('an invalid secretary report explains the final reference requirement without a false answer or resend', async () => {
  const p = await page();
  p.run(`Object.assign(chatData(),${JSON.stringify({ ...list, ready: true, initialLoaded: true, conversationId: A, messages: [{ id: 'invalid', question: 'q', status: 'failed', problem: 'invalid_secretary_report', answer: null, active: false, owned: false }] })});renderProjectChat()`);
  const text = (element: any): string => element.textContent + element.children.map(text).join('');
  const result = text(p.nodes.get('project-chat-lines'));
  assert.match(result, /格式或证据引用不符合要求/);
  assert.match(result, /1至8条/);
  assert.match(result, /未形成完整回答/);
  assert.match(result, /原始记录保留/);
  assert.doesNotMatch(result, /invalid_secretary_report|正在读取资料并回答/);
  assert.equal(p.sends.length, 0);
  assert.equal(p.timers.size, 0);
});


test('historical complete work and supplement show their full reports without actions or polling', async () => {
  const p = await page();
  const work = {id: A, text: 'original work', cancelRequested: false, original: {
    historical: true, phase: 'returned', status: 'completed', controllerActive: false,
    resourcesSettled: false, H0: 'a'.repeat(40), H1: 'b'.repeat(40),
    report: {completeCapture: true, report: {report: 'COMPLETE HISTORICAL WORK'}}}};
  const supplement = {id: B, text: 'original supplement', cancelled: false, original: {
    historical: true, status: 'returned', ready: false, successful: false,
    completeCapture: true, report: {report: 'COMPLETE HISTORICAL SUPPLEMENT'}}};
  p.run(`Object.assign(chatData(),${JSON.stringify({...list, ready: true, initialLoaded: true, conversationId: A, messages: messages(A)})});renderProjectChat()`);
  const pending = p.run('loadProjectChat()');
  p.calls[0]!.resolve(list);
  await flush();
  p.calls[1]!.resolve({messages: messages(A), workRequests: [work], supplements: [supplement]});
  await pending;
  const text = (node: any): string => node.textContent + node.children.map(text).join('');
  const buttons = (node: any): any[] => [...(node.tag === 'button' ? [node] : []), ...node.children.flatMap(buttons)];
  for (const id of ['project-chat-work', 'project-chat-supplements']) {
    assert.match(text(p.nodes.get(id)), /历史完整报告/);
    assert.equal(buttons(p.nodes.get(id)).length, 0);
  }
  assert.match(text(p.nodes.get('project-chat-work')), /COMPLETE HISTORICAL WORK/);
  assert.match(text(p.nodes.get('project-chat-supplements')), /COMPLETE HISTORICAL SUPPLEMENT/);
  assert.equal(p.timers.size, 0);
  assert.equal(p.sends.length, 0);
});

test('a secretary work stop uses its own receipt while another action is submitting',async()=>{
  const p=await page(),receipt={id:A,text:'A',target:{issueNumber:74},original:{phase:'active_or_unknown',controllerActive:true}};
  p.run(`Object.assign(chatData(),${JSON.stringify({...list,initialLoaded:true,conversationId:A,ready:true,submitting:true,workRequests:[receipt]})});renderProjectChat()`);
  const button=p.nodes.get('project-chat-work')!.children[0]!.children.find(el=>el.textContent==='停止原实施后续动作')!;
  assert.equal(p.sends.length,0);
  const stopping=button.onclick();await button.onclick();
  assert.equal(p.sends.length,1);
  assert.equal(p.sends[0]!.path,'/api/project-secretary/stop-work');
  assert.deepEqual(JSON.parse(p.sends[0]!.options.body),{requestId:A});
  p.sends[0]!.resolve({ok:true,json:async()=>({})});await flush();
  p.calls[0]!.resolve(list);await flush();p.calls[1]!.resolve({messages:[],workRequests:[receipt]});await stopping;
  assert.equal(p.run('chatData().submitting'),true);
  assert.equal(p.run('chatData().stoppingWorks.size'),0);
});

test('supplement review preserves each initial and exchanged finding under the correct company',async()=>{
  const p=await page(),review=(id:string)=>({verdict:'NEEDS_EVIDENCE',report:'Original '+id,
    findings:[{id,priority:1,description:'Description '+id,evidence:['Evidence '+id]}],
    coverageGaps:['Gap '+id],ownerQuestions:['Question '+id]});
  const planning={state:'returned',impactCompany:'Google',initial:{openai:review('A1'),moonshot:review('B1')},
    openai:review('A2'),moonshot:review('B2')};
  const value={id:B,text:'Original need',original:{planning}};
  p.run(`Object.assign(chatData(),${JSON.stringify({...list,initialLoaded:true,conversationId:A,ready:true,supplements:[value]})});renderProjectChat()`);
  const details=p.nodes.get('project-chat-supplements')!.children[0]!.children.filter(el=>el.tag==='details');
  const contents=(el:any):string=>el.textContent+' '+el.children.map(contents).join(' ');
  assert.deepEqual(details.map(el=>el.children[0]!.textContent),['OpenAI 初审','Google 初审','OpenAI','Google'].map(s=>s+' · NEEDS_EVIDENCE'));
  for(const [index,id] of ['A1','B1','A2','B2'].entries()){
    const text=contents(details[index]!);
    for(const expected of ['Original ','Description ','Evidence ','Gap ','Question '])assert.ok(text.includes(expected+id),text);
    assert.match(text,/P1 · /);
  }
  assert.equal(p.sends.length,0);
});

test('interrupted joint preparation needs the recorded digest and a click before a second preparation',async()=>{
  const p=await page(),digest='c'.repeat(64),group={id:A,decision:{requirement:'Joint goal',acceptance:['Shared check']},
    validation:{state:'pending_or_unknown'},canVerify:false,historicalFailures:[{H:'h'.repeat(40),B:'b'.repeat(40),target:'main',workId:B}]};
  p.run(`Object.assign(chatData(),${JSON.stringify({...list,initialLoaded:true,conversationId:A,ready:true,sharedSupplements:[group]})});renderProjectChat()`);
  const nodes=()=>p.nodes.get('project-chat-supplements')!.children[0]!.children;
  const retry=()=>nodes().find(el=>el.textContent==='核对原准备并重新准备共同验证');
  assert.equal(retry(),undefined);
  assert.ok(nodes().some(el=>el.textContent==='验证失败 '+'h'.repeat(40)));
  assert.ok(nodes().some(el=>el.textContent==='查看失败的共同验证 · main '+'b'.repeat(12)));
  for(const [sha,state] of [[digest.slice(1),'pending_or_unknown'],[digest,'failed'],[digest,'pending_or_unknown']]){
    p.run(`Object.assign(chatData().sharedSupplements[0],${JSON.stringify({interruptedPreparation:sha,validation:{state}})});renderProjectChat()`);
    assert.equal(!!retry(),sha===digest&&state==='pending_or_unknown');
  }
  assert.equal(p.sends.length,0);
  const action=retry()!.onclick();
  assert.equal(p.sends[0]!.path,'/api/project-secretary/verify-shared-supplement');
  assert.deepEqual(JSON.parse(p.sends[0]!.options.body),{requestId:A,reprepare:digest});
  p.sends[0]!.resolve({ok:true,json:async()=>({})});await flush();
  p.calls[0]!.resolve(list);await flush();p.calls[1]!.resolve({messages:[],sharedSupplements:[group]});await action;
  assert.equal(p.sends.length,1);
});

test('a delivered or failed-validation supplement cannot be presented as cancellable unsent work',async()=>{
  const p=await page(),supplements=[{id:A,text:'sent',original:{delivered:true}},
    {id:B,text:'tested',original:{status:'validation_failed',reason:'validation_problem'}}];
  p.run(`Object.assign(chatData(),${JSON.stringify({...list,initialLoaded:true,conversationId:A,ready:true,supplements})});renderProjectChat()`);
  const rows=p.nodes.get('project-chat-supplements')!.children;
  assert.equal(rows.length,2);
  for(const row of rows)assert.equal(row.children.some(el=>el.textContent==='取消未发送补充'),false);
  assert.ok(rows[1]!.children.some(el=>el.textContent.includes('补充已派发，登记验证失败，等待修正')));
  assert.equal(p.sends.length,0);
});
