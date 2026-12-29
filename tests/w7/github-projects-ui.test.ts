import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createContext,runInContext} from 'node:vm';

/** Execute the actual page's request/state functions with a controlled network.
 * Browser rendering and real GitHub are checked separately in the local trial. */
async function page(implementation=false){
  const full=await readFile(new URL('../../../web/workbench/app.js',import.meta.url),'utf8'),end=full.lastIndexOf("document.querySelectorAll('[data-view]').forEach");assert.ok(end>0);
  const calls:Array<{path:string;resolve:(value:any)=>void;reject:(error:Error)=>void}>=[];
  class Element{
    [key:string]:any;children:any[]=[];attributes=new Map<string,string>();dataset:Record<string,string>={};open=false;textContent='';
    constructor(readonly tag:string){}
    append(...children:any[]){this.children.push(...children);}
    contains(node:any):boolean{return this===node||this.children.some(c=>c?.contains?.(node));}
    replaceChildren(...children:any[]){if(this.children.some(c=>c?.contains?.(document.activeElement)))document.activeElement=null;this.children=children;}
    get id(){return this.elementId;}
    set id(value:string){this.elementId=value;nodes.set(value,this);}
    focus(){document.activeElement=this;}
    setSelectionRange(start:number,end:number){this.selectionStart=start;this.selectionEnd=end;}

    get firstChild(){return this.children[0];}
    setAttribute(k:string,v:string){this.attributes.set(k,v);}
    removeAttribute(k:string){this.attributes.delete(k);}
    show(){this.open=true;this.modal=false;}
    showModal(){this.open=true;this.modal=true;}
    close(){this.open=false;}
  }
  const nodes=new Map<string,Element>(),get=(id:string)=>{if(!nodes.has(id))nodes.set(id,new Element(id));return nodes.get(id)!;},navigation=['projects','github','local-history','overview','tasks','events'].map(view=>{const n=new Element('button');n.dataset.view=view;return n;});
  const document:{[key:string]:any}={activeElement:null,getElementById:get,createElement:(tag:string)=>new Element(tag),createTextNode:(text:string)=>Object.assign(new Element('text'),{textContent:text}),querySelector:(selector:string)=>get(selector),querySelectorAll:()=>navigation};
  const fetchCalls:Array<{path:string;options:any;resolve:(value:any)=>void;reject:(error:Error)=>void}>=[];
  const context=createContext({queueMicrotask,TextEncoder,crypto:{randomUUID:()=> '11111111-1111-4111-8111-111111111111',subtle:crypto.subtle},formalReviewPanel:()=>new Element('section'),implementationPanel:()=>new Element('section'),renderProjectChat:()=>{},loadProjectChat:()=>{},chatData:()=>({}),setSecretaryOpen:()=>{},fetch:(path:string,options:any)=>new Promise((resolve,reject)=>fetchCalls.push({path,options,resolve,reject})),location:{hash:'#'+'a'.repeat(64)},document,setTimeout,clearTimeout});runInContext(full.slice(0,end),context);runInContext(await readFile(new URL('../../../web/workbench/reception.js',import.meta.url),'utf8'),context);if(implementation)runInContext(await readFile(new URL('../../../web/workbench/implementation.js',import.meta.url),'utf8'),context);
  (context as any).fakeRead=(path:string)=>new Promise((resolve,reject)=>calls.push({path,resolve,reject}));
  runInContext("githubApi=fakeRead;gh.account={id:7,login:'fixture'};entryInfo={githubProjects:true};",context);
  const run=(text:string)=>runInContext(text,context),state=()=>JSON.parse(run('JSON.stringify(gh)'));const findFilter=():Element=>{const visit=(n:Element):Element|undefined=>n.tag==='input'&&n.type==='search'?n:n.children.map((x:Element)=>visit(x)).find(Boolean);return visit(get('content'))!;};return {calls,fetchCalls,run,state,nodes,document,findFilter};
}
const data=(id:number,kind:string,number:number)=>({repository:{id,fullName:'fixture/repo'+id,description:'Fixture repository',private:true,archived:false,url:'https://github.com/fixture/repo'+id},kind,items:[{number,title:'repo'+id,labels:[],state:'open',updatedAt:'2026-10-30T00:00:00Z',author:'fixture',url:'https://github.com/fixture/repo'+id+'/issues/'+number}],page:1,hasNext:false,connection:{account:{id:7,login:'fixture'},checkedAt:'2026-10-30T00:00:00Z'}});
const flush=()=>new Promise(resolve=>setImmediate(resolve));
for(const kind of ['issues','pulls'])test('GitHub '+kind+' detail updates integration notice across older lists and project switches',async()=>{
  const p=await page(true),H0='a'.repeat(40),advanced='b'.repeat(40),repository={...data(1,kind,74).repository,defaultHead:H0};
  const option={id:'approved-project',H0,projectFiles:true,protectedPaths:[],issues:[{number:74,goal:'Fixture',bodySha256:createHash('sha256').update('adopted').digest('hex')}]};
  p.run(`entryInfo.issueImplementation=true;view='github';render=()=>{};chooseGithubProject(${JSON.stringify(repository)});Object.assign(implementationData(),{loaded:true,available:true,options:[${JSON.stringify(option)}]});`);
  const text=(node:any):string=>[node.textContent,...node.children.map(text)].join(' ');
  const panel=()=>text(p.run("implementationPanel()"));
  p.calls[0]!.resolve({...data(1,'issues',74),repository,connection:{...data(1,'issues',74).connection,sequence:1}});await flush();
  assert.doesNotMatch(panel(),/仍需核对/);
  const detail=p.run(`openGithubItem('${kind}',{number:74,title:'Existing work'})`);
  const item={...data(1,kind,74).items[0],body:'adopted'};
  p.calls[2]!.resolve({repository:{...repository,defaultHead:advanced},item,connection:{sequence:3}});await detail;
  p.calls[1]!.resolve({...data(1,'pulls',94),repository,connection:{...data(1,'pulls',94).connection,sequence:2}});await flush();
  assert.equal(p.state().pulls.items[0].number,94);
  assert.equal(p.state().selected.defaultHead,advanced);
  assert.match(panel(),/从 a{12} 开始/);
  assert.match(panel(),/GitHub 默认分支 b{12} · 仍需核对/);
  assert.equal(p.run('implementationData().options[0].H0'),H0);
  assert.equal(p.fetchCalls.length,0);
  // The later provider observation belongs to a request started earlier.
  const latest='c'.repeat(40), list=p.run("loadGithubItems('issues')");
  const earlierObserved=p.run(`openGithubItem('${kind}',{number:74,title:'Earlier provider snapshot'})`);
  p.calls[3]!.resolve({...data(1,'issues',74),repository:{...repository,defaultHead:latest},connection:{...data(1,'issues',74).connection,sequence:5}});await list;
  p.calls[4]!.resolve({repository:{...repository,defaultHead:advanced},item,connection:{sequence:4}});await earlierObserved;
  assert.equal(p.state().selected.defaultHead,latest);
  const late=p.run(`openGithubItem('${kind}',{number:74,title:'Pending detail'})`);
  p.run("chooseGithubProject({id:2,defaultHead:'other'})");
  p.calls[5]!.resolve({repository:{...repository,defaultHead:'d'.repeat(40)},item,connection:{sequence:6}});await late;
  assert.equal(p.state().selected.defaultHead,'other');
  assert.equal(p.nodes.get('report-dialog')!.open,false);
  assert.equal(p.fetchCalls.length,0);
});
for(const exactBody of [true,false])test(`GitHub Issue detail uses the project grant only for the exact adopted Issue body (${exactBody?'exact':'changed'})`,async()=>{
  const p=await page(true),body='## 已审定需求\n支持默认标签。',repository=data(1,'issues',74).repository;
  const option={id:'approved-project',projectFiles:true,issues:[{number:74,bodySha256:createHash('sha256').update(body).digest('hex')}]};
  p.run(`entryInfo.issueImplementation=true;entryInfo.projectWork=true;gh.selected=${JSON.stringify(repository)};view='github';render=()=>{};`);
  const opened=p.run("openGithubItem('issues',{number:74,title:'Existing goal'})");
  p.calls[0]!.resolve({repository,item:{...data(1,'issues',74).items[0],body:exactBody?body:body+'\n新要求。'}});
  await flush();
  assert.equal(p.fetchCalls[0]!.path,'/api/implementation');
  const response={available:true,options:[option],entries:[]};
  p.fetchCalls[0]!.resolve({ok:true,status:200,json:async()=>response});
  await opened;
  assert.equal(p.fetchCalls.length,1);
  const action=p.nodes.get('report-meta')!.children.find(child=>child.tag==='button');
  assert.equal(action?.textContent,exactBody?'开始实施':'交给同序准备');
  if(!exactBody)return;
  const starting=action.onclick();
  action.onclick();
  assert.equal(p.fetchCalls.length,2);
  assert.equal(p.fetchCalls[1]!.path,'/api/implementation/approved-project/prepare');
  const request=JSON.parse(p.fetchCalls[1]!.options.body);
  assert.equal(request.issueNumber,74);
  assert.equal(p.fetchCalls[1]!.options.headers['X-Tongxu-Project'],'1');
  p.fetchCalls[1]!.resolve({ok:true,status:200,json:async()=>({phase:'prepared',id:request.requestId,repositoryObservation:{repository:{...repository,defaultHead:'b'.repeat(40)},sequence:3}})});
  await flush();
  assert.equal(p.fetchCalls[2]!.path,'/api/implementation/approved-project/start');
  assert.equal(p.state().selected.defaultHead,'b'.repeat(40));
  assert.deepEqual(JSON.parse(p.fetchCalls[2]!.options.body),{requestId:request.requestId});
  p.fetchCalls[2]!.resolve({ok:true,status:202,json:async()=>({})});
  await flush();
  p.fetchCalls[3]!.resolve({ok:true,status:200,json:async()=>response});
  await starting;
});
test('project reports are nonmodal so the companion can remain usable; legacy standalone reports keep their modal behavior',async()=>{
  const p=await page();p.run('showWorkbenchReport()');assert.equal(p.nodes.get('report-dialog')!.modal,false);assert.equal(p.nodes.get('report-dialog')!.dataset.projectPanel,'true');p.run("$('report-dialog').close();entryInfo={githubProjects:false};showWorkbenchReport()");assert.equal(p.nodes.get('report-dialog')!.modal,true);
});
test('opening the companion keeps the current page and report, while page navigation closes the report',async()=>{
  const p=await page();p.run("chooseGithubProject({id:1,fullName:'fixture/repo1'});state={tasks:[]};render=()=>{};showWorkbenchReport()");
  await p.run("enterView('secretary')");assert.equal(p.run('view'),'github');assert.equal(p.nodes.get('report-dialog')!.open,true);
  await p.run("enterView('tasks')");assert.equal(p.run('view'),'tasks');assert.equal(p.nodes.get('report-dialog')!.open,false);assert.equal(p.fetchCalls.length,0);
});
test('project workspace reads and writes carry the chosen account and repository, and discard late JSON bodies',async()=>{
  const p=await page();p.run("chooseGithubProject({id:1,fullName:'fixture/repo1'})");
  const pending=p.run("api('/api/state')");assert.equal(p.fetchCalls[0]!.options.headers['X-Tongxu-Project'],'1');assert.equal(p.fetchCalls[0]!.options.headers['X-Tongxu-Account'],'7');
  let release!:(value:any)=>void;p.fetchCalls[0]!.resolve({ok:true,status:200,json:()=>new Promise(r=>release=r)});await flush();
  p.run("state={tasks:[{id:'original'}]};selected='original';chooseGithubProject({id:2,fullName:'fixture/repo2'})");
  assert.equal(p.run('state'),null);assert.equal(p.run('selected'),null);const rejected=assert.rejects(pending,/workbench_project_changed/);release({tasks:[{id:'original'}]});await rejected;
  const action=p.run("workspaceFetch('/api/secretary/new/ask',{method:'POST',headers:{Authorization:'Bearer test'},body:'{}'})");assert.equal(p.fetchCalls[1]!.options.headers['X-Tongxu-Project'],'2');assert.equal(p.fetchCalls[1]!.options.method,'POST');p.fetchCalls[1]!.resolve({ok:true,status:202,json:async()=>({})});await action;
});
test('changing project closes an original report and a late task-state reply cannot repopulate the new project',async()=>{
  const p=await page();p.run("chooseGithubProject({id:1,fullName:'fixture/repo1'});view='overview';render=()=>{}");
  const pending=p.run('refresh()');p.run("$('report-dialog').showModal();chooseGithubProject({id:2,fullName:'fixture/repo2'})");assert.equal(p.nodes.get('report-dialog')!.open,false);
  p.fetchCalls[0]!.resolve({ok:true,status:200,json:async()=>({tasks:[{id:'wrong-project'}]})});await pending;assert.equal(p.run('state'),null);assert.equal(p.state().selected.id,2);
});
test('a project without tasks renders an explicit task/report empty state instead of indexing an absent task',async()=>{
  const p=await page();p.run("state={tasks:[],project:{repository:{fullName:'fixture/empty'}}};selected=null");
  assert.ok(p.run('taskView()'));assert.ok(p.run('overview()'));assert.equal(p.run('selected'),null);
});
for(const failed of [false,true])test('an old project action '+(failed?'failure':'success')+' cannot announce itself after its follow-up refresh crosses a project switch',async()=>{
  const p=await page();p.run("chooseGithubProject({id:1,fullName:'fixture/repo1'});view='overview';render=()=>{}");
  const pending=p.run("setScopeControl({id:'scope-a',revision:0},'stopped')");p.fetchCalls[0]!.resolve({ok:!failed,status:failed?503:200,json:async()=>failed?{error:'fixture_operation_failed'}:{duplicate:false}});await flush();
  assert.equal(p.fetchCalls[1]!.path,'/api/state');p.run("chooseGithubProject({id:2,fullName:'fixture/repo2'})");
  if(failed)p.run("chooseGithubProject({id:1,fullName:'fixture/repo1'})"); // Returning to A is a new page context too.
  p.fetchCalls[1]!.resolve({ok:true,status:200,json:async()=>({tasks:[]})});await pending;assert.equal(p.nodes.get('notice')!.textContent,'');
});
test('the baseline-review form also binds its success notice to the submitting project through the follow-up refresh',async()=>{
  const p=await page();p.run("chooseGithubProject({id:1,fullName:'fixture/repo1'});view='overview';render=()=>{};overallBaselineDrafts.set('review-a',{requestId:'fixed-question',baseline:'a'.repeat(64)})");
  const pending=p.run("overallBaselinePreparation({id:'review-a',source:'task-a',current:true,canPrepareFromBaseline:true,baselineChoices:[{proposalSha256:'a'.repeat(64),createdAt:'2026-10-30T00:00:00Z'}]}).children.find(node=>node.tag==='form').onsubmit({preventDefault(){}})");
  assert.equal(p.fetchCalls[0]!.path,'/api/overall-baseline/review-a/prepare');p.fetchCalls[0]!.resolve({ok:true,status:200,json:async()=>({duplicate:false})});await flush();assert.equal(p.fetchCalls[1]!.path,'/api/state');
  p.run("chooseGithubProject({id:2,fullName:'fixture/repo2'})");p.fetchCalls[1]!.resolve({ok:true,status:200,json:async()=>({tasks:[]})});await pending;assert.equal(p.nodes.get('notice')!.textContent,'');
});
test('switching projects while both lists are pending cannot let old responses overwrite the chosen repository',async()=>{
  const p=await page();p.run("chooseGithubProject({id:1,fullName:'fixture/repo1'})");assert.equal(p.calls.length,2);p.run("chooseGithubProject({id:2,fullName:'fixture/repo2'})");assert.equal(p.calls.length,4);
  p.calls[2]!.resolve(data(2,'issues',22));p.calls[3]!.resolve(data(2,'pulls',23));await flush();p.calls[0]!.resolve(data(1,'issues',11));p.calls[1]!.resolve(data(1,'pulls',12));await flush();
  assert.equal(p.state().selected.id,2);assert.deepEqual(p.state().issues.items.map((x:any)=>x.number),[22]);assert.deepEqual(p.state().pulls.items.map((x:any)=>x.number),[23]);
});
test('one failed list preserves the other successful list and retry remains scoped to the selected project',async()=>{
  const p=await page();p.run("chooseGithubProject({id:1,fullName:'fixture/repo1'})");p.calls[0]!.resolve(data(1,'issues',9));p.calls[1]!.reject(new Error('github_access_denied'));await flush();
  assert.equal(p.state().issues.items.length,1);assert.equal(p.run('gh.pulls.error.message'),'github_access_denied');const retry=p.run("loadGithubItems('pulls')");assert.match(p.calls[2]!.path,/repositories\/1\/pulls\?account=7/);p.calls[2]!.resolve(data(1,'pulls',65));await retry;assert.equal(p.state().pulls.items.length,1);
});
test('an account-change error clears prior private repository state and late successful responses cannot restore it',async()=>{
  const p=await page();p.run("gh.projects=[{id:1,fullName:'fixture/private'}];chooseGithubProject(gh.projects[0])");p.calls[0]!.reject(new Error('github_account_changed'));await flush();p.calls[1]!.resolve(data(1,'pulls',65));await flush();
  assert.equal(p.state().account,null);assert.equal(p.state().selected,null);assert.deepEqual(p.state().projects,[]);assert.equal(p.state().pulls,null);assert.equal(p.run('view'),'projects');
});
test('filter changes discard previously loaded rows and duplicate pending requests do not create another read',async()=>{
  const p=await page();p.run("chooseGithubProject({id:1,fullName:'fixture/repo1'})");p.run("loadGithubItems('issues')");assert.equal(p.calls.length,2);p.calls[0]!.resolve(data(1,'issues',9));p.calls[1]!.resolve(data(1,'pulls',65));await flush();
  const pending=p.run("gh.issues.state='closed';gh.issues.items=[];gh.issues.page=0;loadGithubItems('issues')");assert.match(p.calls[2]!.path,/state=closed&page=1$/);assert.deepEqual(p.state().issues.items,[]);p.calls[2]!.resolve({...data(1,'issues',3),items:[]});await pending;assert.equal(p.state().issues.loading,false);
});


test('a stale detail dialog error cannot erase the new account after a successful recheck',async()=>{
  const p=await page();p.run("chooseGithubProject({id:1,fullName:'fixture/repo1'})");p.calls[0]!.resolve(data(1,'issues',9));p.calls[1]!.resolve(data(1,'pulls',65));await flush();
  const detail=p.run("openGithubItem('issues',{number:9,title:'Old account detail'})");assert.equal(p.nodes.get('report-dialog')!.open,true);
  const recheck=p.run('loadGithubProjects()');p.calls[3]!.resolve({connection:{account:{id:8,login:'new-account'},checkedAt:'2026-10-30T00:00:01Z'},repositories:[{id:3,fullName:'new-account/private',description:'new',private:true,archived:false,updatedAt:'2026-10-30T00:00:00Z',url:'https://github.com/new-account/private'}],page:1,hasNext:false});await recheck;
  assert.equal(p.nodes.get('report-dialog')!.open,false);p.calls[2]!.reject(new Error('github_account_changed'));await detail;
  assert.equal(p.state().account.id,8);assert.equal(p.state().projects[0].id,3);assert.equal(p.state().error,null);assert.equal(p.run('view'),'projects');
});


test('an old project response does not replace the project filter while the user is typing',async()=>{
  const p=await page();p.run("chooseGithubProject({id:1,fullName:'fixture/repo1'});void enterView('projects')");const input=p.findFilter();input.value='repo';input.oninput();input.focus();input.setSelectionRange(2,2);
  p.calls[0]!.resolve(data(1,'issues',9));p.calls[1]!.resolve(data(1,'pulls',65));await flush();assert.equal(p.findFilter(),input);assert.equal(p.document.activeElement,input);assert.equal(input.selectionStart,2);
});

test('project discovery preserves typed filter and caret when its asynchronous result arrives',async()=>{
  const p=await page();p.run("view='projects';render()");const pending=p.run('loadGithubProjects()'),input=p.findFilter();input.value='repo';input.oninput();input.focus();input.setSelectionRange(1,3);
  p.calls[0]!.resolve({connection:{account:{id:7,login:'fixture'},checkedAt:'2026-10-30T00:00:00Z'},repositories:[],page:1,hasNext:false,nextCursor:null});await pending;
  assert.equal(p.document.activeElement,p.findFilter());assert.equal(p.findFilter().value,'repo');assert.equal(p.findFilter().selectionStart,1);assert.equal(p.findFilter().selectionEnd,3);
});

test('retry after startup metadata failure retries the GitHub entry instead of silently loading legacy state',async()=>{
  const p=await page();p.run("entryInfo=null;view='overview';api=fakeRead");const first=p.run('startEntry()');assert.equal(p.calls[0]!.path,'/api/entry');p.calls[0]!.reject(new Error('temporary_unavailable'));await first;
  const retry=p.run('refresh()');assert.equal(p.calls[1]!.path,'/api/entry');p.calls[1]!.resolve({githubProjects:true,hasLocalSources:true,runtime:null});await flush();assert.equal(p.calls[2]!.path,'/api/github/projects?page=1');p.calls[2]!.resolve({connection:{account:{id:7,login:'fixture'},checkedAt:'2026-10-30T00:00:00Z'},repositories:[],page:1,hasNext:false,nextCursor:null});await retry;assert.equal(p.run('view'),'projects');assert.equal(p.calls.some(c=>c.path==='/api/state'),false);
});


test('each project and item load-more request carries the cursor returned to that view',async()=>{
  const p=await page();p.run("view='projects';gh.page=1;gh.hasNext=true;gh.nextCursor='projects/cursor A'");const projects=p.run('loadGithubProjects(true)');assert.match(p.calls[0]!.path,/cursor=projects%2Fcursor%20A$/);p.calls[0]!.resolve({connection:{account:{id:7,login:'fixture'},checkedAt:'2026-10-30T00:00:00Z'},repositories:[],page:2,hasNext:false,nextCursor:null});await projects;
  p.run("chooseGithubProject({id:1,fullName:'fixture/repo1'})");p.calls[1]!.resolve({...data(1,'issues',9),hasNext:true,nextCursor:'issues/cursor A'});p.calls[2]!.resolve(data(1,'pulls',65));await flush();const items=p.run("loadGithubItems('issues',true)");assert.match(p.calls[3]!.path,/cursor=issues%2Fcursor%20A$/);p.calls[3]!.resolve({...data(1,'issues',10),page:2,hasNext:false,nextCursor:null});await items;assert.deepEqual(p.state().issues.items.map((x:any)=>x.number),[9,10]);
});


test('implementation UI keeps one request through duplicate clicks and does not start after a project switch',async()=>{
 const p=await page(true),option={id:'impl',H0:'a'.repeat(40),allowedPaths:['src/value.mjs'],executionKind:'fixture',issues:[{number:74,goal:'A bounded change'}]};
 p.run(`gh.selected={id:1,fullName:'fixture/repo1'};view='github';Object.assign(implementationData(),{loaded:true,available:true,options:[${JSON.stringify(option)}],entries:[]});`);
 const panel=p.run('implementationPanel()'),buttons:any[]=[];const collect=(node:any)=>{if(node.tag==='button')buttons.push(node);for(const child of node.children??[])collect(child);};collect(panel);
 const start=buttons.find(b=>b.textContent==='新建本次工作'),pending=start.onclick();start.onclick();assert.equal(p.fetchCalls.length,1);
 const sent=JSON.parse(p.fetchCalls[0]!.options.body);assert.equal(sent.issueNumber,74);assert.ok(sent.requestId);assert.deepEqual(Object.keys(sent).sort(),['issueNumber','requestId']);
 p.run("chooseGithubProject({id:2,fullName:'fixture/repo2'})");p.fetchCalls[0]!.resolve({ok:true,status:200,json:async()=>({phase:'prepared',id:sent.requestId})});await pending;await flush();assert.equal(p.fetchCalls.filter(c=>c.options.method==='POST').length,1);
 start.onclick();await flush();assert.equal(p.fetchCalls.filter(c=>c.options.method==='POST').length,1,'a stale project-1 button cannot create work under project 2');
});

for(const action of ['new-prepare','new-start','prepare','start','cancel','stop'])for(const overlap of [false,true])test(`implementation action failure ${action} survives ${overlap?'overlapping':'follow-up'} source refresh`,async()=>{
 const p=await page(true);p.run("gh.selected={id:1,fullName:'fixture/repo1'};view='github';render=()=>{};Object.assign(implementationData(),{loaded:true,available:true});");
 const pending=p.run(action.startsWith('new-')?"startIssueWork({id:'impl'},{number:111})":`continueIssueWork('impl',{id:'original',issue:111},'${action}')`);
 let failing=0;if(action==='new-start'){p.fetchCalls[0]!.resolve({ok:true,status:200,json:async()=>({phase:'prepared'})});await flush();failing=1;}
 let read:Promise<unknown>|undefined,readIndex=-1;if(overlap){read=p.run('loadImplementations()');readIndex=p.fetchCalls.length-1;}
 p.fetchCalls[failing]!.resolve({ok:false,status:503,json:async()=>({error:'task_observation_size_limit'})});await flush();
 if(!overlap)readIndex=p.fetchCalls.length-1;assert.equal(p.fetchCalls[readIndex]!.path,'/api/implementation');p.fetchCalls[readIndex]!.resolve({ok:true,status:200,json:async()=>({available:true,options:[],entries:[]})});await read;await pending;
 const text=(n:any):string=>n.textContent+(n.children||[]).map(text).join('');assert.match(text(p.run('implementationPanel()')),/来源记录超过|task_observation_size_limit/);
 assert.equal(p.fetchCalls.filter(c=>c.options.method==='POST').length,action==='new-start'?2:1);assert.equal(p.run('implementationData().pending'),false);
});

for(const stage of ['response','refresh'])for(const action of ['new','continue'])test(`implementation ${action} failure after A-B-A during ${stage} does not affect reopened A`,async()=>{
 const p=await page(true);p.run("gh.selected={id:1,fullName:'fixture/repo1'};view='github';render=()=>{};Object.assign(implementationData(),{loaded:true,available:true});");
 const pending=p.run(action==='new'?"startIssueWork({id:'impl'},{number:111})":"continueIssueWork('impl',{id:'original',issue:111},'prepare')");
 if(stage==='refresh'){p.fetchCalls[0]!.resolve({ok:false,status:503,json:async()=>({error:'old_prepare_failure'})});await flush();assert.equal(p.fetchCalls[1]!.path,'/api/implementation');}
 p.run("chooseGithubProject({id:2,fullName:'fixture/repo2'});chooseGithubProject({id:1,fullName:'fixture/repo1'});");
 if(stage==='response')p.fetchCalls[0]!.resolve({ok:false,status:503,json:async()=>({error:'old_prepare_failure'})});
 else p.fetchCalls[1]!.resolve({ok:true,status:200,json:async()=>({available:true,options:[],entries:[]})});
 await flush();
 // An old implementation read is not allowed to schedule another read in A.
 if(stage==='response'&&p.fetchCalls.at(-1)?.path==='/api/implementation')p.fetchCalls.at(-1)!.resolve({ok:true,status:200,json:async()=>({available:true,options:[],entries:[]})});
 await pending;const text=(n:any):string=>n.textContent+(n.children||[]).map(text).join('');assert.doesNotMatch(text(p.run('implementationPanel()')),/old_prepare_failure|workbench_project_changed/);assert.equal(p.fetchCalls.filter(c=>c.options.method==='POST').length,1);
});

test('a successful preparation response from the previous A cannot start work after A-B-A',async()=>{
 const p=await page(true);p.run("gh.selected={id:1,fullName:'fixture/repo1'};view='github';render=()=>{};Object.assign(implementationData(),{loaded:true,available:true});");const pending=p.run("startIssueWork({id:'impl'},{number:111})");
 p.run("chooseGithubProject({id:2,fullName:'fixture/repo2'});chooseGithubProject({id:1,fullName:'fixture/repo1'});");p.fetchCalls[0]!.resolve({ok:true,status:200,json:async()=>({phase:'prepared'})});await flush();
 if(p.fetchCalls.length>1)p.fetchCalls.at(-1)!.resolve({ok:true,status:200,json:async()=>({available:true,options:[],entries:[]})});await pending;assert.equal(p.fetchCalls.filter(c=>c.options.method==='POST').length,1);
});

test('a successful original action clears the previous action failure and retains terminal controls',async()=>{
 const p=await page(true);p.run("gh.selected={id:1,fullName:'fixture/repo1'};view='github';render=()=>{};Object.assign(implementationData(),{loaded:true,available:true,actionError:'old_action_failure'});");
 const pending=p.run("continueIssueWork('impl',{id:'original',issue:111},'cancel')");p.fetchCalls[0]!.resolve({ok:true,status:200,json:async()=>({})});await flush();
 p.fetchCalls[1]!.resolve({ok:true,status:200,json:async()=>({available:true,options:[{id:'impl',H0:'a'.repeat(40),allowedPaths:['sample.js'],issues:[]}],entries:[{id:'impl',requests:[{id:'original',issue:111,phase:'returned',status:'cancelled_unstarted',controllerActive:false}]}]})});await pending;
 const panel=p.run('implementationPanel()'),text=(n:any):string=>n.textContent+(n.children||[]).map(text).join('');assert.doesNotMatch(text(panel),/old_action_failure|继续原请求|停止本次实施/);assert.match(text(panel),/已撤回，未发送/);assert.equal(p.fetchCalls.filter(c=>c.options.method==='POST').length,1);
});

for(const supplement of [false,true])for(const [status,label] of [['no_change','核对完成，无需修改'],['owner_decision_required','需要本人决定']] as const)test(`terminal implementation ${status} is visible for ${supplement?'supplement':'initial work'} without offering a retry`,async()=>{
 const p=await page(true),option={id:'impl',H0:'a'.repeat(40),allowedPaths:['src/value.mjs'],executionKind:'fixture',issues:[{number:74,goal:'A bounded change'}]},request={id:'original-returned',issue:74,phase:'returned',status,stopped:false,controllerActive:false,supplement,H0:'b'.repeat(40),H1:null};
 p.run(`gh.selected={id:1,fullName:'fixture/repo1'};view='github';Object.assign(implementationData(),{loaded:true,available:true,options:[${JSON.stringify(option)}],entries:[{id:'impl',requests:[${JSON.stringify(request)}]}]});`);
 const buttons:any[]=[],labels:string[]=[];const collect=(n:any)=>{if(n.tag==='button')buttons.push(n);if(n.tag==='strong')labels.push(n.textContent);for(const child of n.children??[])collect(child);};collect(p.run('implementationPanel()'));
 assert.ok(labels.some(text=>text===(supplement?'原任务补充 · Issue #':'Issue #')+'74 · '+label));assert.ok(!labels.some(text=>/待补准备|待执行|正在处理/.test(text)));assert.ok(!buttons.some(b=>/继续原请求|撤回未发请求|停止本次实施/.test(b.textContent)));
 const pending=buttons.find(b=>b.textContent==='查看原成果与全文').onclick();assert.equal(p.fetchCalls.length,1);assert.equal(p.fetchCalls[0]!.path,'/api/implementation-report/impl/original-returned');assert.ok(!p.fetchCalls[0]!.options.method||p.fetchCalls[0]!.options.method==='GET');
 p.fetchCalls[0]!.resolve({ok:true,status:200,json:async()=>({status,H0:request.H0,H1:null,report:{report:'FULL ORIGINAL TERMINAL REPORT'}})});await pending;assert.match(p.nodes.get('report-meta')!.textContent,new RegExp(label));assert.equal(p.nodes.get('report-body')!.textContent,'FULL ORIGINAL TERMINAL REPORT');assert.equal(p.fetchCalls.length,1);
});

test('implementation report shows truncated previews, exact log download and a distinct retained-evidence gap',async()=>{
 const p=await page(true),H0='a'.repeat(40),sha256='b'.repeat(64);
 p.run(`gh.selected={id:1,fullName:'fixture/repo1'};
   globalThis.URL={createObjectURL:blob=>{globalThis.downloadBytes=blob;return 'blob:fixture';},revokeObjectURL:()=>{}};
   const newElement=document.createElement;
   document.createElement=tag=>{const node=newElement(tag);node.click=()=>{globalThis.downloadName=node.download;};return node;};
   globalThis.setTimeout=fn=>fn();`);
 const pending=p.run("openImplementationReport('impl',{id:'retained',issue:74})");
 p.fetchCalls[0]!.resolve({ok:true,status:200,json:async()=>({status:'validation_failed',validationFailed:true,H0,H1:null,tests:{passed:false,tools:[{id:'unit',stdout:'short preview',stdoutOriginal:{sha256,bytes:20000,previewTruncated:true}}],unexecutedTools:['later']}})});
 await pending;
 assert.match(p.nodes.get('report-body')!.textContent,/stdout 预览已截断/);
 assert.match(p.nodes.get('report-body')!.textContent,/未执行：later/);
 const logs=p.nodes.get('implementation-report-logs')!;
 assert.equal(logs.hidden,false);assert.match(logs.children[0].children[1].textContent,new RegExp(sha256));
 const download=logs.children[0].children[0].onclick();
 const request=p.fetchCalls[1]!;assert.equal(request.path,'/api/implementation-report/impl/retained/logs/unit/stdout');assert.equal(request.options.headers['X-Tongxu-Project'],'1');
 const raw=new Blob(['exact original log']);request.resolve({ok:true,status:200,blob:async()=>raw});await download;
 assert.equal(p.run('downloadBytes'),raw);assert.equal(p.run('downloadName'),'unit-stdout.log');
 const fallback=p.run("openImplementationReport('impl',{id:'retained',issue:74})");
 p.fetchCalls[2]!.resolve({ok:true,status:200,json:async()=>({status:'partial_or_unknown',observationOnly:true,H0,H1:null,evidenceGap:'retained_additions_unverified',diff:'tracked file diff'})});
 await fallback;
 assert.match(p.nodes.get('report-body')!.textContent,/tracked file diff/);assert.match(p.nodes.get('report-body')!.textContent,/新增文件证据待核/);
 assert.equal(logs.hidden,true);assert.equal(logs.children.length,0);
});

for(const supplement of [false,true])for(const switchProject of [false,true])test(`registered ${supplement?'supplement':'implementation'} UI continues its original ID and guards project changes (${switchProject?'switch':'same'})`,async()=>{
 const p=await page(true),option={id:'impl',H0:'a'.repeat(40),allowedPaths:['src/value.mjs'],executionKind:'fixture',issues:[{number:74,goal:'A bounded change'}]},request={id:'original-registered',issue:74,phase:'registered',stopped:false,controllerActive:false,supplement};
 const workflow={revision:'b'.repeat(40),executionContract:'coding-loop-v2',promptSha256:'c'.repeat(64)};
 Object.assign(request,{workflow:supplement?null:workflow,lastRecordedAt:'2026-11-19T06:05:00.000Z'});
 p.run(`gh.selected={id:1,fullName:'fixture/repo1'};view='github';Object.assign(implementationData(),{loaded:true,available:true,options:[${JSON.stringify(option)}],entries:[{id:'impl',requests:[${JSON.stringify(request)}]}]});`);
 const buttons:any[]=[],labels:string[]=[];const collect=(n:any)=>{if(n.tag==='button')buttons.push(n);if(n.tag==='strong')labels.push(n.textContent);for(const child of n.children??[])collect(child);};collect(p.run('implementationPanel()'));assert.ok(labels.some(text=>text.startsWith((supplement?'原任务补充 · Issue #':'Issue #')+'74 · 已登记，待补准备')));
 const rendered=p.run('implementationPanel()'),links:string[]=[],text=(n:any):string=>{if(n.tag==='a')links.push(n.href);return n.textContent+(n.children??[]).map(text).join('');};
 const visible=text(rendered);assert.match(visible,/最近记录/);
 if(supplement)assert.doesNotMatch(visible,/本次请求固定的工作流/);
 else{assert.match(visible,/本次请求固定的工作流 bbbbbbbbbbbb · coding-loop-v2/);assert.ok(links.includes('https://github.com/wlvh/coding-workflow/commit/'+workflow.revision));}
 const button=buttons.find(b=>b.textContent==='继续原请求'),pending=button.onclick();button.onclick();assert.equal(p.fetchCalls.length,1);assert.deepEqual(JSON.parse(p.fetchCalls[0]!.options.body),{requestId:request.id,issueNumber:74});
 if(switchProject)p.run("chooseGithubProject({id:2,fullName:'fixture/repo2'})");
 p.fetchCalls[0]!.resolve({ok:true,status:200,json:async()=>({phase:'prepared',id:request.id})});await flush();
 if(!switchProject){assert.match(p.fetchCalls[1]!.path,/\/start$/);assert.deepEqual(JSON.parse(p.fetchCalls[1]!.options.body),{requestId:request.id});p.fetchCalls[1]!.resolve({ok:true,status:202,json:async()=>({})});await flush();p.fetchCalls[2]!.resolve({ok:true,status:200,json:async()=>({options:[],entries:[]})});}
 await pending;await flush();assert.equal(p.fetchCalls.filter(c=>c.options.method==='POST').length,switchProject?1:2);
 if(switchProject){button.onclick();assert.equal(p.fetchCalls.filter(c=>c.options.method==='POST').length,1);}
});

// These call the actual page controller; visual rendering is checked separately.
test('registered reception actions stay in their selected project and stale button closures cannot post',async()=>{
 const p=await page();p.run("gh.selected={id:1,fullName:'fixture/repo1'};state={tasks:[]};render=()=>{};refresh=async()=>{};globalThis.entry={id:'receive-current',packet:2}");
 const pending=p.run("receptionAction(entry,'start')");assert.equal(p.fetchCalls.length,1);assert.equal(p.fetchCalls[0]!.options.headers['X-Tongxu-Project'],'1');assert.deepEqual(JSON.parse(p.fetchCalls[0]!.options.body),{expectedPacket:2});
 p.run("gh.selected={id:2,fullName:'fixture/repo2'}");p.fetchCalls[0]!.resolve({ok:false,json:async()=>({error:'old_project_error'})});await pending;assert.equal(p.nodes.get('notice')?.textContent??'','');
 await p.run("receptionAction(entry,'start','7:1')");assert.equal(p.fetchCalls.length,1);
});

test('a reception waiting for formal originals or input capacity explains the wait',async()=>{
 const p=await page();
 assert.match(p.run("receptionReason('formal_delivery_reports_unavailable')"),/两席完整的原审核报告/);
 assert.match(p.run("receptionReason('receiver_formal_review_input_limit')"),/超过 1 MiB.*原报告全文保留/);
});

test('the composition panel separates member evidence, a waiting group and its historical originals',async()=>{
 const p=await page();
 p.run("gh.selected={id:1,fullName:'fixture/repo1'};globalThis.task={id:'group',title:'Ordered references',currentPacket:2}");
 const panel=(state:string,reports:unknown[]=[])=>p.run(`compositionReviewPanel({...task,compositionReview:${JSON.stringify({state,reports,executionKind:'fixture'})}})`);
 const text=(node:any):string=>[node.textContent,...node.children.map(text)].join(' ');
 assert.match(text(panel('waiting')),/组合等待适用的审核依据/);
 assert.match(text(panel('pending_or_unknown')),/原结果待核/);
 assert.match(text(panel('members_applicable')),/成员审核依据.*整组等待独立接收/);
 assert.doesNotMatch(text(panel('members_applicable')),/组审核已通过/);
 const history=panel('waiting',[{operation:'old-review',packet:1}]),button=history.children.find((node:any)=>node.tag==='button');
 assert.equal(button.textContent,'查看历史组审核原报告');
 const opening=button.onclick();
 assert.equal(p.fetchCalls[0]!.path,'/api/composition-review-report/group/old-review');
 const reply={state:'historical',executionKind:'fixture',subject:{testedHead:'original-head',testedTree:'original-tree'},
  originalsVerified:false,result:{reviews:[{company:'OpenAI',report:{verdict:'PASS',report:'Correctness original full text'}},
   {company:'Moonshot',report:{verdict:'PASS',report:'Impact original full text'}}]}};
 p.fetchCalls[0]!.resolve({ok:true,json:async()=>reply});
 await opening;
 assert.match(p.nodes.get('report-meta')!.textContent,/历史记录.*明确协议样例.*original-tree.*原会话捕获待核/);
 assert.match(p.nodes.get('report-body')!.textContent,/Correctness original full text[\s\S]*Impact original full text/);
 assert.equal(p.fetchCalls.length,1);
});

test('composition review actions use only the selected task, packet and recorded owner confirmation',async()=>{
 const p=await page();
 p.run(`gh.selected={id:1,fullName:'fixture/repo1'};render=()=>{};refresh=async()=>{};
   globalThis.task={id:'group',title:'Group',currentPacket:3,compositionReview:{state:'waiting',reports:[]}};
   state={tasks:[task],receptions:[{id:'other',source:'member',packet:3,review:{adopted:true}},
     {id:'group-review',source:'group',packet:3,review:{adopted:true,proposal:{sha256:'fixed',applied:false,comment:'Owner confirmation'}}}]};`);
 const button=(name:string)=>p.run(`compositionReviewPanel(task).children.flatMap(n=>n.children).find(b=>b.tag==='button'&&b.textContent===${JSON.stringify(name)})`);
 assert.equal(button('启动组合正式审核').disabled,true);
 const waiting=button('准备组合正式审核'),pending=waiting.onclick();
 assert.equal(p.fetchCalls[0]!.path,'/api/reception/group-review/review-prepare');
 assert.deepEqual(JSON.parse(p.fetchCalls[0]!.options.body),{expectedPacket:3});
 p.fetchCalls[0]!.resolve({ok:true,json:async()=>({})});await pending;
 p.run('state.receptions[1].review.proposal.applied=true');
 const start=button('启动组合正式审核');assert.equal(start.disabled,false);
 p.run("task.compositionReview={state:'pass',operation:'original',reports:[]}");
 assert.equal(button('核对当前组审材料').disabled,false);
 p.run("task.compositionReview={state:'stopped',operation:'original',holdsTarget:false,reports:[]}");
 const reprepare=button('准备组合正式审核').onclick();
 assert.deepEqual(JSON.parse(p.fetchCalls[1]!.options.body),{expectedPacket:3,retry:true});
 p.fetchCalls[1]!.resolve({ok:true,json:async()=>({})});await reprepare;
 p.run("task.compositionReview.holdsTarget=true");
 assert.equal(button('准备组合正式审核'),undefined);
 p.run("gh.selected={id:2,fullName:'fixture/repo2'}");await start.onclick();
 assert.equal(p.fetchCalls.length,2);
 p.run('state.receptions[1].packet=4');assert.equal(button('启动组合正式审核'),undefined);
});

test('the composition task keeps polling and stops the exact older packet after an import',async()=>{
 const p=await page();
 p.run(`chooseGithubProject({id:1,fullName:'fixture/repo1'});view='tasks';render=()=>{};
   globalThis.scheduled=[];globalThis.setTimeout=(fn,ms)=>scheduled.push({fn,ms});
   globalThis.task={id:'group',title:'Group',currentPacket:5,compositionReview:{state:'pending_or_unknown',
     packet:5,operationPacket:3,operation:'original',holdsTarget:true,stopped:false,reports:[]}};
   state={tasks:[task],receptions:[{id:'group-review',source:'group',packet:5,review:{active:true,adopted:true}}]};`);
 const refresh=p.run('refresh()');
 const snapshot=p.run('state');
 assert.equal(p.fetchCalls[0]!.path,'/api/state');
 p.fetchCalls[0]!.resolve({ok:true,json:async()=>snapshot});await refresh;
 assert.equal(p.run('scheduled[0]?.ms'),2000);
 p.run('state.receptions[0].review.active=false');
 const panel=p.run('compositionReviewPanel(task)');
 const button=panel.children.flatMap((n:any)=>n.children).find((n:any)=>n.textContent==='停止原组审');
 assert.ok(button);
 const stopping=button.onclick();
 assert.equal(p.fetchCalls[1]!.path,'/api/reception/group-review/review-stop');
 assert.deepEqual(JSON.parse(p.fetchCalls[1]!.options.body),{expectedPacket:3,operation:'original'});
 p.fetchCalls[1]!.resolve({ok:true,json:async()=>({stopped:true})});
 await flush();p.fetchCalls[2]!.resolve({ok:true,json:async()=>snapshot});await stopping;
});

for(const action of ['check','start'])for(const networkFailure of [false,true])test('reception '+action+' '+(networkFailure?'network':'HTTP')+' failure remains visible after its actual refresh',async()=>{
 const p=await page();p.run("gh.selected={id:1,fullName:'fixture/repo1'};view='tasks';state={tasks:[]};render=()=>{};globalThis.entry={id:'receive-current',packet:2}");
 const pending=p.run(`receptionAction(entry,'${action}')`);
 if(networkFailure)p.fetchCalls[0]!.reject(new Error('network_unavailable'));else p.fetchCalls[0]!.resolve({ok:false,status:503,json:async()=>({error:'reception_control_catalog_changed'})});
 await flush();assert.equal(p.fetchCalls[1]!.path,'/api/state');p.fetchCalls[1]!.resolve({ok:true,status:200,json:async()=>({tasks:[]})});await pending;
 assert.match(p.nodes.get('notice')!.textContent,networkFailure?/network_unavailable/:/接收配置已变化/);assert.equal(p.nodes.get('notice')!.hidden,false);assert.equal(p.run('pendingReceptions.size'),0);
});

for(const switchAt of ['response','refresh'])test('a reception failure arriving across A to B to A during '+switchAt+' cannot notify the reopened project',async()=>{
 const p=await page();p.run("chooseGithubProject({id:1,fullName:'fixture/repo1'});view='tasks';state={tasks:[]};render=()=>{};globalThis.entry={id:'receive-current',packet:2}");
 const pending=p.run("receptionAction(entry,'check')");
 if(switchAt==='refresh'){p.fetchCalls[0]!.resolve({ok:false,status:503,json:async()=>({error:'old_page_failure'})});await flush();assert.equal(p.fetchCalls[1]!.path,'/api/state');}
 p.run("chooseGithubProject({id:2,fullName:'fixture/repo2'});chooseGithubProject({id:1,fullName:'fixture/repo1'})");
 if(switchAt==='response')p.fetchCalls[0]!.resolve({ok:false,status:503,json:async()=>({error:'old_page_failure'})});else p.fetchCalls[1]!.resolve({ok:true,status:200,json:async()=>({tasks:[]})});
 await pending;assert.equal(p.nodes.get('notice')!.textContent,'');assert.equal(p.run('pendingReceptions.size'),0);assert.equal(p.fetchCalls.length,switchAt==='response'?1:2);
});

test('stopped reception recovery requires an original receiver and keeps active or unreadable work blocked',async()=>{
 const p=await page();p.run("gh.selected={id:1,fullName:'fixture/repo1'}");
 for(const example of [
  {operation:null,phase:'not_started',canRecover:false},
  {operation:'shadow-only',phase:'not_started',canRecover:false},
  {operation:'original',phase:'dispatch_registered',canRecover:true},
  {operation:'original',phase:'dispatch_registered',controllerActive:true,canRecover:false},
  {operation:'original',phase:'dispatch_registered',available:false,canRecover:false},
 ]){
  p.run('state={receptions:['+JSON.stringify({id:'receive-current',source:'selected',available:true,investmentStopped:true,controllerActive:false,...example})+']}');
  const panel=p.run("receptionPanel({id:'selected'})"),actions=panel.children.find((n:any)=>n.className==='actions'),button=actions.children[1];
  assert.equal(button.disabled,!example.canRecover,JSON.stringify(example));if(example.canRecover)assert.equal(button.textContent,'查回当前原接收');
 }
});

for(const mode of ['waiting','cancelled','stale','complete'])test('original owner feedback page explains '+mode+' without mistaking collection for delivery',async()=>{
 const p=await page(),complete=mode==='complete',cancelled=mode==='cancelled',stale=mode==='stale';
 const control={id:'feedback',title:'联系原负责人',source:'b',available:true,currentMaterial:!stale,phase:complete?'returned':cancelled?'cancelled':'waiting',controllerActive:false,executionKind:'fixture',contactChoice:{complete,selectedContact:'original-a',options:[{id:'original-a',title:'原负责人 A',tool:'codex',actor:'A',question:'确认当前接口'}],steps:[{id:'b-question',phase:'returned'},{id:'a-answer',phase:cancelled?'cancelled':'waiting'}],ownerFeedback:{bound:complete||stale,cancelled,current:!stale}}};
 p.run('state={taskControls:['+JSON.stringify(control)+']};gh.selected={id:1,fullName:"fixture/repo1"}');
 const panel=p.run("contactControls({id:'b',controls:[]})"),all:any[]=[];const visit=(n:any)=>{all.push(n);for(const c of n.children??[])visit(c);};visit(panel);const words=all.map(n=>n.textContent).join(' '),buttons=all.filter(n=>n.tag==='button');
 assert.match(words,cancelled?/原联系已撤回/:complete?/完整答复已交给原 B/:stale?/对应材料已变化/:/B 的问题已登记/);
 const start=buttons.find(b=>b.textContent===(complete?'已取得完整回复':'继续原联系'));assert.ok(start);assert.equal(start.disabled,complete||cancelled||stale);
 if(mode==='waiting')assert.ok(buttons.some(b=>b.textContent==='撤回未发送请求'));
});
