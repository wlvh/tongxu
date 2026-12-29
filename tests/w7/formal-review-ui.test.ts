import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createContext,runInContext} from 'node:vm';
import {randomUUID} from 'node:crypto';
import {page} from './github-projects-ui-fixture.js';
async function ui(extra:Record<string,unknown>={}){const calls:any[]=[],context=createContext({crypto:{randomUUID},gh:{account:{id:7},selected:{id:1}},key:'fixture-key',readableReason:(s:string)=>s,render:()=>{},setTimeout:()=>0,api:async()=>({available:true,entries:[]}),workspaceFetch:(path:string,options:any)=>new Promise(resolve=>calls.push({path,options,resolve})),...extra});runInContext(await readFile(new URL('../../../web/workbench/formal-review.js',import.meta.url),'utf8'),context);return {calls,run:(s:string)=>runInContext(s,context)};}
test('a formal action error survives its successful follow-up GET refresh',async()=>{const f=await ui(),run=f.run("formalWork('registered','prepare')");assert.equal(f.calls.length,1);f.calls[0].resolve({ok:false,json:async()=>({error:'formal_current_candidate_material_not_imported'})});await run;assert.equal(f.run('formalData().error'),'当前 PR 材料还没有与最新来源核对，请补查原来源后继续。');assert.equal(f.run('formalData().pending'),false);});
test('a settled formal PASS card omits the earlier resource warning without changing the original detail',async()=>{
 const f=await page();
 f.run(await readFile(new URL('../../../web/workbench/formal-review.js',import.meta.url),'utf8'));
 const reason='resource_provider_timeout_result_unknown';
 const request={operation:'original',phase:'waiting',round:1,detail:{reason},holdsTarget:true,resourcesSettled:false,
   candidate:{H:'a'.repeat(40),B:'b'.repeat(40),target:'main',pr:1}};
 const entry={source:'project',id:'registered',requests:[request]};
 const render=()=>{
   f.run('Object.assign(formalData(),'+JSON.stringify({entries:[entry],available:true,loaded:true})+')');
   type Element={textContent:string;children:Element[]};
   const collect=(node:Element):string[]=>[node.textContent,...node.children.flatMap(collect)];
   return collect(f.run("formalReviewPanel('project')")).join('\n');
 };
 const waiting=render();
 assert.match(waiting,/沿原执行核对/);
 assert.match(waiting,/resource_provider_timeout_result_unknown/);
 Object.assign(request,{phase:'pass',holdsTarget:false,resourcesSettled:true});
 const passed=render();
 assert.match(passed,/正式 PASS/);
 assert.doesNotMatch(passed,/resource_provider_timeout_result_unknown|占用该目标分支/);
 assert.equal(f.run('formalData().entries[0].requests[0].detail.reason'),reason);
});
test('a project switch during formal preparation cannot start its prepared operation or post an old notice',async()=>{const f=await ui(),run=f.run("formalWork('registered','prepare')");f.run('gh.selected={id:2}');f.calls[0].resolve({ok:true,json:async()=>({operation:'original-operation'})});await run;assert.equal(f.calls.length,1);assert.equal(f.run('formalData().error'),null);const before=f.calls.length;await f.run("formalWork('registered','start','old-operation','7:1')");assert.equal(f.calls.length,before);});
for(const fix of [false,true])test('formal owner report displays the original question and Issue handoff; fix='+fix,async()=>{
 const elements:Record<string,any>={},element=(id:string)=>elements[id]??={textContent:'',hidden:true},question='Choose acceptance requirement A or B',report={candidate:{pr:1,H:'h',B:'b',target:'main'},phase:'owner_decision',material:{issue:{url:'https://github.com/fixture/reception/issues/72'}},fullStages:[{role:fix?'verifier_fact':'reviewer',key:fix?'round-1/fix':'round-1/refutation-review',result:{report:fix?question:'All prior findings refuted; a business choice remains'}}],result:fix?{report:{decision:'needs_owner',report:question}}:{review:{ownerQuestions:[question]}}},f=await ui({reportNonce:0,$:element,showWorkbenchReport:()=>{},document:{querySelector:()=>element('summary')},api:async()=>report});
 await f.run("formalReport('registered','original')");assert.match(element('report-body').textContent,/Choose acceptance requirement A or B/);assert.match(element('report-body').textContent,/需要本人决定/);assert.match(element('report-body').textContent,/https:\/\/github.com\/fixture\/reception\/issues\/72/);assert.match(element('report-body').textContent,/影响范围和答复理由/);assert.equal(element('report-original').hidden,false);
});

for(const openAI of [false,true])for(const moonshot of [false,true])test('formal Owner handoff labels questions; OpenAI='+openAI+', Moonshot='+moonshot,async()=>{
 const elements:Record<string,any>={},element=(id:string)=>elements[id]??={textContent:'',hidden:true};
 const a='Should old exports remain available?',b='Which users should migrate first?';
 const review={report:'Correctness report',ownerQuestions:openAI?[a]:[]};
 const peerReview={report:'Impact report',ownerQuestions:moonshot?[b]:[]};
 const report={candidate:{pr:1,H:'h',B:'b',target:'main'},phase:'owner_decision',
   material:{issue:{url:'https://github.com/fixture/reception/issues/72'}},result:{review,peerReview},
   fullStages:[{role:'reviewer',key:'round-1/correctness-exchange',result:review},
     {role:'verifier_impact',key:'round-1/impact-exchange',result:{report:peerReview}}]};
 let reads=0;
 const f=await ui({reportNonce:0,$:element,showWorkbenchReport:()=>{},document:{querySelector:()=>element('summary')},
   api:async()=>{reads++;return report;}});
 await f.run("formalReport('registered','original')");
 const visible=element('report-body').textContent;
 assert.equal(visible.includes('OpenAI · '+a),openAI);
 assert.equal(visible.includes('Moonshot · '+b),moonshot);
 assert.equal(visible.includes('原报告未单列问题'),!openAI&&!moonshot);
 assert.deepEqual(JSON.parse(element('report-raw').textContent),report);
 assert.equal(reads,1);
 assert.deepEqual(f.calls,[]);
});

test('a non-terminal review shows outstanding questions from an earlier material stage',async()=>{
 const elements:Record<string,any>={},element=(id:string)=>elements[id]??={textContent:'',hidden:true};
 const report={candidate:{pr:1,H:'h',B:'b',target:'main'},phase:'waiting',fullStages:[
   {role:'reviewer',key:'round-1/correctness-material-1',result:{report:'Original',ownerQuestions:['Which format?']}},
   {role:'reviewer',key:'round-1/correctness-material-2'}]};
 const f=await ui({reportNonce:0,$:element,showWorkbenchReport:()=>{},document:{querySelector:()=>element('summary')},api:async()=>report});
 await f.run("formalReport('registered','original')");
 assert.match(element('report-body').textContent,/Which format/);
 assert.deepEqual(f.calls,[]);
});

test('an Owner decision shows initial and final questions once per seat and only from the current round',async()=>{
 const elements:Record<string,any>={},element=(id:string)=>elements[id]??={textContent:'',hidden:true};
 const first={ownerQuestions:['Who can download?']},last={ownerQuestions:['Which file format?']};
 const report={candidate:{pr:1,H:'h',B:'b',target:'main'},phase:'owner_decision',formalPeerCompany:'Google',
   material:{issue:{url:'https://github.com/fixture/reception/issues/72'}},result:{reviewKey:'round-2/correctness-exchange',review:last},
   fullStages:[{role:'reviewer',key:'round-1/correctness-initial',result:{ownerQuestions:['Old question']}},
     {role:'verifier_impact',key:'round-2/impact-initial',result:{report:first}},
     {role:'reviewer',key:'round-2/correctness-exchange',result:last}]};
 const f=await ui({reportNonce:0,$:element,showWorkbenchReport:()=>{},document:{querySelector:()=>element('summary')},api:async()=>report});
 await f.run("formalReport('registered','original')");
 const visible=element('report-body').textContent;
 assert.equal(visible.split('Google · Who can download?').length,2);
 assert.equal(visible.split('OpenAI · Which file format?').length,2);
 assert.ok(!visible.includes('Old question'));
 assert.deepEqual(f.calls,[]);
});

test('formal needs-evidence report displays the complete rejected native text and its separate rejection record',async()=>{
 const elements:Record<string,any>={},element=(id:string)=>elements[id]??={textContent:'',hidden:true};
 const original=JSON.stringify({verdict:'PASS',report:'Explicit complete native fixture text',coverageGaps:['The caller was not checked']});
 const report={candidate:{pr:1,H:'h',B:'b',target:'main'},phase:'needs_evidence',
  fullStages:[{role:'reviewer',key:'round-1/review',result:{report:original,protocolRejection:'formal_pass_has_unresolved_work',formalJudgmentAccepted:false}}],
  result:{status:'needs_evidence',reason:'formal_pass_has_unresolved_work',formalJudgmentAccepted:false}};
 const f=await ui({reportNonce:0,$:element,showWorkbenchReport:()=>{},document:{querySelector:()=>element('summary')},api:async()=>report});
 await f.run("formalReport('registered','original')");
 assert.ok(element('report-body').textContent.includes(original));
 assert.ok(!element('report-body').textContent.includes('[object Object]'));
 assert.match(element('report-meta').textContent,/needs_evidence/);
 assert.match(element('report-raw').textContent,/formal_pass_has_unresolved_work/);
 assert.equal(JSON.parse(element('report-raw').textContent).result.formalJudgmentAccepted,false);
 assert.equal(element('report-original').hidden,false);
});

for(const mode of ['exhausted','waiting','active','legacy'])test('formal waiting refresh follows automatic continuation state: '+mode,async()=>{
 let timers=0;
 const request={operation:'original',phase:'awaiting_publication',stopped:false,controllerActive:mode==='active',
  ...(mode==='legacy'?{}:{automaticContinuation:{used:mode==='waiting'?1:360,limit:360,exhausted:mode!=='waiting'}})};
 const f=await ui({setTimeout:()=>{timers++;return 0;},api:async()=>({available:true,entries:[{requests:[request]}]})});
 await f.run('loadFormalReviews()');
 assert.equal(timers,mode==='exhausted'?0:1);
});

test('formal automatic exhaustion shows its limit and leaves the manual check usable',async()=>{
 type Element={tag:string;textContent:string;children:Element[];disabled:boolean;onclick?:()=>Promise<void>;append:(...children:Element[])=>void};
 const element=(tag:string,text='',className=''):Element=>({tag,textContent:text,children:[],disabled:false,
  append(...children:Element[]){this.children.push(...children);}});
 const request={operation:'original',phase:'awaiting_publication',stopped:false,controllerActive:false,round:1,
  candidate:{H:'a'.repeat(40),target:'main'},automaticContinuation:{used:360,limit:360,exhausted:true}};
 const entry={id:'registered',source:'source',requests:[request]};
 const f=await ui({el:element,append:(node:Element,...children:Element[])=>{node.append(...children);return node;},
  api:async()=>({available:true,entries:[entry]})});
 await f.run('loadFormalReviews()');
 const panel=f.run("formalReviewPanel('source')") as Element;
 const nodes:Element[]=[];
 const visit=(node:Element)=>{nodes.push(node);node.children.forEach(visit);};visit(panel);
 assert.match(nodes.map(node=>node.textContent).join('\n'),/自动核对.*360.*手动/);
 const manual=nodes.find(node=>node.tag==='button'&&node.textContent==='核对已发布的新候选');
 assert.ok(manual);assert.equal(manual.disabled,false);
 const action=manual.onclick!();
 assert.equal(f.calls.length,1);assert.match(f.calls[0].path,/registered\/check$/);
 f.calls[0].resolve({ok:true,json:async()=>({})});await action;
});

for(const materialChanged of [false,true])test('a stale verifier closes through the parent entry; material changed='+materialChanged,async()=>{
 type Element={tag:string;textContent:string;children:Element[];disabled:boolean;onclick?:()=>Promise<void>;append:(...children:Element[])=>void};
 const element=(tag:string,text=''):Element=>({tag,textContent:text,children:[],disabled:false,
   append(...children:Element[]){this.children.push(...children);}});
 const candidate={H:'a'.repeat(40),B:'b'.repeat(40),repository:'fixture/reception',pr:1,target:'main'};
 const parent={operation:'review',phase:'awaiting_publication',stopped:false,round:1,candidate};
 const verifier={operation:'verifier',previousOperation:'review',phase:'prepared',stopped:false,round:2,candidate,
   holdsTarget:true,canCloseUnstarted:true,candidateMaterialOnly:true};
 const entry={id:'registered',source:'source',queue:'the-queue',requests:[parent,verifier]};
 const f=await ui({el:element,append:(node:Element,...children:Element[])=>{node.append(...children);return node;},
   api:async()=>({available:true,entries:[entry]})});
 await f.run('loadFormalReviews()');
 const panel=f.run("formalReviewPanel('source')") as Element,nodes:Element[]=[];
 const visit=(node:Element)=>{nodes.push(node);node.children.forEach(visit);};visit(panel);
 assert.match(nodes.map(n=>n.textContent).join('\n'),/新候选验证待核对/);
 assert.equal(nodes.find(n=>n.textContent==='启动正式审核')?.disabled,true);
 assert.ok(nodes.some(n=>n.textContent==='核对已发布的新候选'));
 const close=nodes.find(n=>n.textContent==='核实并结清未启动的过期验证');
 assert.ok(close?.onclick);
 const action=close.onclick();
 assert.match(f.calls[0].path,/registered\/close-unstarted$/);
 assert.deepEqual(JSON.parse(f.calls[0].options.body),{operation:'verifier'});
 Object.assign(verifier,{phase:'closed_unstarted',holdsTarget:false,canCloseUnstarted:false,candidateCancelling:true,candidateMaterialChanged:materialChanged});
 f.calls[0].resolve({ok:true,json:async()=>({})});await action;
 nodes.length=0;visit(f.run("formalReviewPanel('source')"));
 assert.equal(nodes.find(n=>n.textContent==='启动正式审核')?.disabled,false);
 const check=nodes.find(n=>n.textContent==='核对已发布的新候选');
 assert.equal(!!check,materialChanged);
 if(check){
   assert.equal(check.disabled,false);
   const replacement=check.onclick!();
   assert.match(f.calls[1].path,/registered\/check$/);
   f.calls[1].resolve({ok:true,json:async()=>({})});await replacement;
 }
});

test('known unstarted historical audit exposes explicit closeout for the original operation',async()=>{
 const candidate={repository:'fixture/project',pr:7,H:'a'.repeat(40),B:'b'.repeat(40),target:'main'};
 type Element={text:string;children:Element[];disabled?:boolean;onclick?:()=>Promise<unknown>;append:(...nodes:Element[])=>void};
 const el=(_tag:string,text:string|null)=>{const children:Element[]=[];return {text:text??'',children,append:(...nodes:Element[])=>children.push(...nodes)};};
 const old={operation:'legacy',round:1,candidate,phase:'prepared',holdsTarget:true,canCloseUnstarted:true,legacyWorkTestMissing:true,stages:[]};
 const entries=[{id:'entry',source:'project',requests:[old]}];
 const f=await ui({el,append:(node:Element,...children:Element[])=>{node.append(...children);return node;},api:async()=>({available:true,entries})});
 await f.run('loadFormalReviews()');
 const flatten=(node:Element):Element[]=>[node,...node.children.flatMap(flatten)];
 const find=(text:string)=>flatten(f.run("formalReviewPanel('project')")).find(node=>node.text===text);
 assert.equal(find('启动正式审核')?.disabled,true);
 const request=find('核实并结清缺少普通测试的未派发审核')?.onclick?.();
 assert.ok(request);
 assert.match(f.calls[0].path,/entry\/close-unstarted$/);
 assert.deepEqual(JSON.parse(f.calls[0].options.body),{operation:'legacy'});
 Object.assign(old,{phase:'closed_unstarted',holdsTarget:false,canCloseUnstarted:false});
 f.calls[0].resolve({ok:true,json:async()=>({})});
 await request;
 assert.equal(find('启动正式审核')?.disabled,false);
});

test('same PR and Git coordinates render an old-criteria PASS as history while a new formal preparation remains available',async()=>{
 const candidate={repository:'fixture/project',pr:7,H:'a'.repeat(40),B:'b'.repeat(40),target:'main'};
 type Element={text:string;children:Element[];append:(...nodes:Element[])=>void};
 const el=(_tag:string,text:string|null)=>{const children:Element[]=[];return {text:text??'',children,append:(...nodes:Element[])=>children.push(...nodes)};};
 const report={candidate,phase:'pass',projectCriteriaStatus:'historical',material:{issue:{url:'https://github.com/fixture/project/issues/72'}},
   fullStages:[{role:'reviewer',key:'round-1/correctness-exchange',result:{report:'Original accepted report'}}],result:{status:'pass'}};
 const elements:Record<string,any>={},element=(id:string)=>elements[id]??={textContent:'',hidden:true};
 const f=await ui({el,append:(node:Element,...children:Element[])=>{node.append(...children);return node;},
   reportNonce:0,$:element,showWorkbenchReport:()=>{},document:{querySelector:()=>element('summary')},api:async()=>report});
 const work={entry:'entry',criteriaSha256:'current-criteria',candidate};
 const old={operation:'old',round:1,candidate,phase:'pass',stages:[],executionKind:'fixture'};
 f.run(`Object.assign(formalData(),${JSON.stringify({loaded:true,available:true,entries:[{id:'entry',source:'project',requests:[old]}]})})`);
 const panel=f.run(`formalReviewPanel('project',${JSON.stringify(work)})`) as Element;
 const flatten=(node:Element):string[]=>[node.text,...node.children.flatMap(flatten)];
 const lines=flatten(panel);
 assert.ok(lines.includes('历史候选 · 第 1 轮 · 正式 PASS'));
 assert.ok(!lines.includes('第 1 轮 · 正式 PASS'));
 assert.equal((panel.children.find(node=>node.text==='启动正式审核') as any)?.disabled,false);
 await f.run("formalReport('entry','old')");
 assert.match(element('report-meta').textContent,/历史判据 · 原结论 pass/);
 assert.match(element('report-body').textContent,/Original accepted report/);
});

test('emergency Codex peer is identified in preparation, waiting and the retained report',async()=>{
 const candidate={repository:'fixture/project',pr:7,H:'a'.repeat(40),B:'b'.repeat(40),target:'main'};
 const formalPeer={mode:'same_company_codex',label:'临时应急 · 同公司不同提示',company:'OpenAI',role:'formal_peer',
   model:'gpt-6.2-sol',effort:'max',crossCompany:false};
 type Element={text:string;children:Element[];append:(...nodes:Element[])=>void};
 const el=(_tag:string,text:string|null)=>{const children:Element[]=[];return {text:text??'',children,get firstChild(){return children[0];},append:(...nodes:Element[])=>children.push(...nodes)};};
 const elements:Record<string,any>={},element=(id:string)=>elements[id]??={textContent:'',hidden:true};
 const report={candidate,phase:'pass',formalPeer,material:{issue:{url:'https://github.com/fixture/project/issues/72'}},
   fullStages:[{role:'verifier_impact',key:'round-1/impact-exchange',proof:{native:{company:'OpenAI',role:'formal_peer'}},
     result:{report:'Separate peer review'}}],result:{status:'pass',formalPeer}};
 const request={operation:'emergency',round:1,candidate,phase:'waiting',formalPeer,workflowRevision:'fixed',
   stages:[{key:'round-1/impact-initial',dispatched:true,returned:false}],detail:{reason:'repair_revoked'}};
 const f=await ui({el,append:(node:Element,...children:Element[])=>{node.append(...children);return node;},
   reportNonce:0,$:element,showWorkbenchReport:()=>{},document:{querySelector:()=>element('summary')},api:async()=>report});
 f.run(`Object.assign(formalData(),${JSON.stringify({loaded:true,available:true,entries:[{id:'entry',source:'project',
   workflowContract:'coding-loop-v2',nextFormalPeer:formalPeer,requests:[request]}]})})`);
 const panel=f.run("formalReviewPanel('project')") as Element;
 const flatten=(node:Element):string[]=>[node.text,...node.children.flatMap(flatten)];
 const lines=flatten(panel).join('\n');
 assert.match(lines,/gpt-6\.2-sol \/ max/);
 assert.match(lines,/沿原执行核对.*临时应急 · 同公司不同提示/);
 assert.match(lines,/OpenAI 第二席 · 临时应急 · 同公司不同提示 初审/);
 assert.doesNotMatch(lines,/Moonshot/);
 await f.run("formalReport('entry','emergency')");
 assert.match(element('report-meta').textContent,/临时应急 · 同公司不同提示.*无跨公司发布资格/);
 assert.match(element('report-body').textContent,/OpenAI 第二席 · 临时应急 · 同公司不同提示/);
 assert.doesNotMatch(element('report-body').textContent,/Moonshot/);
});

test('a subscription check distinguishes a missing cap from a different account after refresh',async()=>{
 const f=await ui();
 for(const [reason,message] of [
   ['formal_subscription_no_credit_limit',/暂停发送.*已有点数/],
   ['formal_subscription_route_changed',/计费账号.*地址.*未切换/],
   ['formal_subscription_original_unverified',/原费用凭据.*未发送/]
 ] as const){
   const action=f.run("formalWork('entry','start','original')");
   f.calls.at(-1).resolve({ok:false,json:async()=>({error:reason})});
   await action;
   assert.match(f.run('formalData().error'),message);
   assert.equal(f.run('formalData().pending'),false);
 }
});

test('a formal stop bypasses an in-flight action, suppresses repeats and replaces the stale poll',async()=>{
  const reads:Array<(v:unknown)=>void>=[],flush=()=>new Promise(resolve=>setImmediate(resolve));
  const f=await ui({api:()=>new Promise(resolve=>reads.push(resolve))});
  const poll=f.run('loadFormalReviews()');
  const start=f.run("formalWork('seat','start','original')");
  const stop=f.run("formalWork('seat','stop','original')");
  await f.run("formalWork('seat','stop','original')");
  assert.equal(f.calls.length,2);
  assert.match(f.calls[1].path,/seat\/stop$/);
  assert.deepEqual(JSON.parse(f.calls[1].options.body),{operation:'original'});
  f.calls[1].resolve({ok:true,json:async()=>({})});await flush();
  assert.equal(f.run('formalData().pending'),true);
  assert.equal(f.run('formalData().reloadRequested'),true);
  reads[0]!({entries:[{id:'pre-stop',requests:[]}]});await flush();
  assert.equal(reads.length,2);
  assert.equal(f.run("formalData().entries.some(e=>e.id==='pre-stop')"),false);
  reads[1]!({entries:[{id:'after-stop',requests:[]}]});await Promise.all([poll,stop]);
  assert.equal(f.run('formalData().entries[0].id'),'after-stop');
  f.calls[0].resolve({ok:true,json:async()=>({})});await flush();
  reads[2]!({entries:[{id:'settled',requests:[]}]});await start;
  assert.equal(f.run('formalData().entries[0].id'),'settled');
  assert.equal(f.run('formalData().pending'),false);
  assert.equal(f.calls.length,2);
});

test('a repair scope report keeps each selected and withheld item with its own basis and evidence',async()=>{
  const f=await ui(),items=[{id:'R1',independent:true,basis:'Bounded fix',evidence:['code:2','test:8']},
    {id:'R2',independent:false,basis:'Unresolved requirement',evidence:['issue:21']}];
  const text=f.run('formalStageText('+JSON.stringify({key:'round-2/repair-scope',role:'reviewer',result:{report:{items}}})+',true)');
  assert.match(text,/R1 · 可独立修复\nBounded fix\ncode:2\ntest:8\n\nR2 · 暂缓\nUnresolved requirement\nissue:21/);
  assert.doesNotMatch(text,/尚无可核对/);
  assert.equal(f.calls.length,0);
});

test('the formal panel distinguishes finished rounds and an unrun test from active stages and failed tests',async()=>{
  const p=await page();
  p.run(await readFile(new URL('../../../web/workbench/formal-review.js',import.meta.url),'utf8'));
  const stages=[{key:'round-1/correctness-initial',dispatched:true},{key:'round-1/impact-initial',dispatched:false},
    {key:'round-2/correctness-exchange',dispatched:true,returned:true},{key:'round-2/fix',dispatched:true}];
  const request={operation:'review',round:1,executionRound:2,workflowRevision:'c'.repeat(40),phase:'waiting',holdsTarget:true,
    candidate:{H:'a'.repeat(40),B:'b'.repeat(40),target:'main',pr:1},stages,result:{repairScope:{selected:['R1'],withheld:['R2']}}};
  const entry={id:'configured',source:'source',requests:[request]};
  p.run('Object.assign(formalData(),'+JSON.stringify({available:true,loaded:true,pending:true,entries:[entry]})+')');
  const nodes=(el:any):any[]=>[el,...el.children.flatMap(nodes)];
  const panel=()=>nodes(p.run("formalReviewPanel('source')"));
  const text=()=>panel().map(n=>n.textContent).join('\n');
  assert.match(text(),/初审 · 本轮已结束，未取得完整报告/);
  assert.match(text(),/初审 · 本轮已结束，未派发/);
  assert.match(text(),/交流 · 原报告已记录/);
  assert.match(text(),/会话修复 · 已派发，等待完整结果/);
  assert.doesNotMatch(text(),/登记测试失败|登记测试通过/);
  assert.equal(panel().find(n=>n.textContent==='停止后续动作').disabled,false);
  p.run("Object.assign(formalData().entries[0].requests[0],{holdsTarget:false,phase:'needs_evidence'})");
  assert.doesNotMatch(text(),/等待完整结果|等待派发/);
  for(const passed of [false,true]){
    p.run('formalData().entries[0].requests[0].result.testsPassed='+passed);
    assert.match(text(),passed?/登记测试通过/:/登记测试失败/);
  }
  assert.equal(p.fetchCalls.length,0);
});

test('a closed review keeps prior reports and stops advertising an invalid reply as still running',async()=>{
 const f=await page();
 f.run(await readFile(new URL('../../../web/workbench/formal-review.js',import.meta.url),'utf8'));
 const render=(reason:string,closed:boolean)=>{
   const request={operation:'original',phase:closed?'needs_evidence':'waiting',round:1,workflowRevision:'fixed',
     formalPeerCompany:'Google',detail:{reason},holdsTarget:!closed,resourcesSettled:closed,
     candidate:{H:'a'.repeat(40),B:'b'.repeat(40),target:'main',pr:1},
     stages:[{key:'round-1/impact-0',dispatched:true,returned:true},
       {key:'round-1/impact-0-part-2',dispatched:true,returned:false}]};
   const entry={source:'project',id:'registered',requests:[request]};
   f.run('Object.assign(formalData(),'+JSON.stringify({entries:[entry],available:true,loaded:true})+')');
   type Element={textContent:string;children:Element[]};
   const collect=(node:Element):string[]=>[node.textContent,...node.children.flatMap(collect)];
   return collect(f.run("formalReviewPanel('project')")).join('\n');
 };
 for(const reason of ['formal_agy_response_format_invalid','formal_agy_response_missing','native_model_refused','formal_original_native_turn_interrupted']){
   assert.match(render(reason,false),/等待完整结果/);
   const closed=render(reason,true);
   assert.match(closed,/原报告已记录/);
   assert.match(closed,/本轮已结清，未取得有效结果/);
   assert.match(closed,/查看完整原报告/);
   assert.doesNotMatch(closed,/等待完整结果|占用该目标分支|正式 PASS/);
 }
});
