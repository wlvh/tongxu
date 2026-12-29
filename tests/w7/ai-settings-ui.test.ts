import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

test('two editors: refresh replaces untouched choices, while edited drafts retain their original revision until explicitly discarded',async()=>{
  const source=await readFile(new URL('../../../web/workbench/ai-settings.js',import.meta.url),'utf8'),context:any={};
  runInNewContext(source+'\nthis.sync=syncAISettings;this.reset=resetAIRoleDraft;',context);
  const page:any={drafts:new Map(),dirty:new Set(),draftRevisions:new Map()},choice=(model:string)=>({providerId:'provider',model,effort:'max'}),state=(revision:number,model:string)=>({revision,roles:[{id:'secretary'},{id:'issue_owner'}],choices:{secretary:choice(model)}});
  context.sync(page,state(1,'old'));context.sync(page,state(2,'changed-in-second-window'));assert.equal(page.drafts.get('secretary').model,'changed-in-second-window');assert.equal(page.draftRevisions.get('secretary'),2);
  page.dirty.add('secretary');page.drafts.set('secretary',choice('my-unsaved-edit'));context.sync(page,state(3,'another-editor-change'));
  assert.equal(page.value.revision,3);assert.equal(page.draftRevisions.get('secretary'),2);assert.equal(page.drafts.get('secretary').model,'my-unsaved-edit');assert.notEqual(page.draftRevisions.get('secretary'),page.value.revision);
  context.reset(page,'secretary');assert.equal(page.drafts.get('secretary').model,'another-editor-change');assert.equal(page.draftRevisions.get('secretary'),3);assert.equal(page.dirty.has('secretary'),false);
});

test('configuration preview separates observed program defaults, explicit role choices and unknown task plans',async()=>{
  const source=await readFile(new URL('../../../web/workbench/ai-settings.js',import.meta.url),'utf8'),context:any={date:(s:string)=>s};runInNewContext(source+'\nthis.summary=aiChoiceSummary;',context);
  const defaults={model:'configured-model',effort:'xhigh',source:'codex_config_read'},value={defaults:{secretary:{tool:'codex',path:'/current/codex',observed:defaults,observedAt:'2026-10-31T00:00:00Z'}},catalog:[{id:'c',tool:'codex',path:'/current/codex',defaults,models:[{id:'chosen-model',resolvedId:null}],observedAt:'2026-10-31T00:00:00Z'},{id:'a',tool:'claude',path:'/current/claude',models:[{id:'sonnet',resolvedId:'sonnet-current'}],observedAt:'2026-10-31T00:00:00Z'}]};
  let result=context.summary('secretary',null,value);assert.equal(result.model,'configured-model');assert.equal(result.effort,'xhigh');assert.match(result.source,/启动配置/);assert.match(result.source,/最近检测/);
  result=context.summary('issue_owner',null,value);assert.equal(result.program,'由具体任务决定');assert.equal(result.model,'由具体任务决定');assert.ok(!result.source.includes('configured-model'));
  result=context.summary('secretary',{providerId:'c',model:'chosen-model',effort:'max'},value);assert.equal(result.model,'chosen-model');assert.equal(result.effort,'max');
  result=context.summary('secretary',{providerId:'c',model:'chosen-model',effort:null},value);assert.equal(result.effort,'程序默认（最近检测：xhigh）');
  result=context.summary('issue_owner',{providerId:'a',model:'sonnet',effort:null},value);assert.match(result.model,/sonnet-current/);assert.match(result.effort,/未回报具体值/);assert.ok(!result.effort.includes('xhigh'));assert.match(result.source,/程序目录最近检测/);assert.match(result.source,/未回报默认强度/);assert.ok(!result.source.includes('程序默认最近检测'));
  result=context.summary('secretary',null,{defaults:{secretary:{tool:'codex',path:'/current/codex',observed:null}}});assert.match(result.model,/未回报/);assert.match(result.source,/尚未检测/);
});

test('metadata scan refreshes the persistent secretary summary without sending or saving a model choice',async()=>{
  const source=await readFile(new URL('../../../web/workbench/ai-settings.js',import.meta.url),'utf8'),paths:string[]=[],context:any={gh:{epoch:1,account:{id:7},selected:{id:1}},key:'fixture',view:'ai-settings',render(){},chatReads:0,loadProjectChat(){context.chatReads++;},workspaceFetch:async(path:string)=>{paths.push(path);return {ok:true,json:async()=>({revision:0,roles:[],choices:{},catalog:[]})};}};
  runInNewContext(source+'\nthis.scan=()=>loadAISettings(true);',context);await context.scan();assert.equal(context.chatReads,1);assert.deepEqual(paths,['/api/ai-settings/scan']);
});

test('the candidate report displays readable reasons for missing files and mismatched bytes',async()=>{
  const source=await readFile(new URL('../../../web/workbench/ai-settings.js',import.meta.url),'utf8');
  const nodes=new Map<string,{textContent:string;open?:boolean;hidden?:boolean}>();
  const get=(id:string)=>{
    if(!nodes.has(id))nodes.set(id,{textContent:''});
    return nodes.get(id)!;
  };
  let error='coding_workflow_source_unavailable';
  const context:any={reportNonce:0,$:get,api:async()=>{throw new Error(error);},showWorkbenchReport:()=>{get('report-dialog').open=true;}};
  runInNewContext(source+'\nthis.openSource=openCodingWorkflowSource;',context);
  await context.openSource();
  assert.equal(get('report-meta').textContent,'来源核对未完成');
  assert.match(get('report-body').textContent,/本机源文件缺失/);
  error='coding_workflow_source_digest_mismatch';
  await context.openSource();
  assert.match(get('report-body').textContent,/摘要不一致/);
});

test('a cold workflow report can recheck the same selected request while its package is unavailable',async()=>{
  const source=await readFile(new URL('../../../web/workbench/ai-settings.js',import.meta.url),'utf8'),nodes=new Map<string,any>();
  const el=(tag:string,textContent:string)=>({tag,textContent,children:[] as any[],open:false,append(...children:any[]){this.children.push(...children);},
    replaceChildren(...children:any[]){this.children.splice(0,this.children.length,...children);}});
  const get=(id:string)=>{
    if(!nodes.has(id))nodes.set(id,el('div',''));
    return nodes.get(id);
  };
  const check={requestId:'persisted-check',mode:'upstream-main',selectedRevision:'b'.repeat(40),observedMain:'b'.repeat(40),
    packageSha256:null,reason:'coding_workflow_candidate_package_unavailable'},requests:unknown[]=[];
  let issued=0;
  const state={activeRevision:'a'.repeat(40),candidate:null,check};
  const context:any={el,$:get,key:'fixture',gh:{epoch:1,account:{id:7},selected:{id:1}},reportNonce:0,
    crypto:{randomUUID:()=>{issued++;return 'new-check';}},
    api:async()=>state,showWorkbenchReport:()=>{get('report-dialog').open=true;},
    workspaceFetch:async(path:string,init:any)=>{requests.push([path,JSON.parse(init.body)]);return {ok:true,json:async()=>check};}};
  runInNewContext(source+'\nthis.openSource=openCodingWorkflowSource;',context);
  await context.openSource();
  assert.match(get('report-body').textContent,/尚无对应的兼容源包/);
  const button=(label:string)=>get('report-meta').children.find((child:any)=>child.textContent===label);
  assert.equal(button('启用这个固定版本'),undefined);
  await button('重新核对这个固定版本').onclick();
  assert.deepEqual(requests,[['/api/ai-settings/workflow/check',{requestId:check.requestId,mode:check.mode}]]);
  assert.equal(issued,0);
  await button('核对上游 main 当前版本').onclick();
  assert.deepEqual(requests.at(-1),['/api/ai-settings/workflow/check',{requestId:'new-check',mode:check.mode}]);
  assert.equal(issued,1);
});

test('the settings report resumes a persisted observation and compares the actual current and selected sources',async()=>{
  const source=await readFile(new URL('../../../web/workbench/ai-settings.js',import.meta.url),'utf8'),nodes=new Map<string,any>();
  const el=(tag:string,textContent:string)=>({tag,textContent,children:[] as any[],open:false,append(...children:any[]){this.children.push(...children);},
    replaceChildren(...children:any[]){this.children=[...children];}});
  const get=(id:string)=>{if(!nodes.has(id))nodes.set(id,el('div',''));return nodes.get(id)!;};
  const active='a'.repeat(40),X='b'.repeat(40),Y='c'.repeat(40),digest='d'.repeat(64),path='zh/prompts/engineering_owner.md';
  const pending={requestId:'persisted-observation',mode:'upstream-main',selectedRevision:X,observedMain:X,reason:'coding_workflow_check_incomplete'};
  const requests:unknown[]=[],reads:string[]=[];
  const projection={activeRevision:active,candidate:null,check:null,pendingChecks:[pending]};
  const compared={
    activeRevision:active,
    adopted:{revision:active,evidence:{runtimeHead:'current-install',operation:'current-review',testReport:'current-test'}},
    candidate:{identity:{repository:'wlvh/coding-workflow',revision:X,packageSha256:digest},
      entrypoint:'README.md',adoption:'adoption.md',manifest:[{use:'engineering_owner',promptPaths:[path]}]},
    assembly:{system:'candidate system'},comparison:{status:'compared',contract:'same_declared_contract',
      active:{revision:active,packageSha256:'e'.repeat(64)},candidate:{revision:X,packageSha256:digest,executionContract:'coding-loop-v2'},
      roles:[{use:'engineering_owner',before:{parts:[path]},after:{parts:[path]},scenarios:['S1','S2']}],
      changes:[{path,kind:'prompt',fromLine:12,beforeSha256:'old-digest',afterSha256:'new-digest',before:'old line',after:'new line'}]},
    check:{...pending,packageSha256:digest,activeRevision:active},pendingChecks:[]
  };
  const context:any={el,$:get,key:'fixture',gh:{epoch:1},reportNonce:0,crypto:{randomUUID:()=> 'explicit-new-observation'},
    document:{createTextNode:(text:string)=>el('text',text),querySelector:get},
    api:async(route:string)=>{
      reads.push(route);
      return route.endsWith(pending.requestId)?compared:route.endsWith('explicit-new-observation')?
        {...projection,pendingChecks:[],check:{...pending,selectedRevision:Y,observedMain:Y,packageSha256:null}}:projection;
    },
    showWorkbenchReport:()=>{get('report-dialog').open=true;},
    workspaceFetch:async(route:string,init:any)=>{requests.push([route,JSON.parse(init.body)]);return {ok:true,json:async()=>({})};}};
  runInNewContext(source+'\nthis.openSource=openCodingWorkflowSource;',context);
  const button=(label:string)=>get('report-meta').children.find((child:any)=>child.textContent===label);
  await context.openSource();
  assert.equal(requests.length,0);
  assert.match(get('report-body').textContent,/persisted-observation/);
  await button('继续原检查 '+X.slice(0,12)).onclick();
  assert.deepEqual(requests[0],['/api/ai-settings/workflow/check',{requestId:pending.requestId,mode:pending.mode}]);
  assert.match(reads.at(-1)!,/checkRequestId=persisted-observation$/);
  assert.match(get('report-body').textContent,/engineering_owner · S1、S2/);
  assert.match(get('report-body').textContent,/适配与验证仍待候选安装依据确认/);
  assert.match(get('report-raw').textContent,/old line\n候选 SHA-256 new-digest\nnew line/);
  await button('核对上游 main 当前版本').onclick();
  assert.deepEqual(requests[1],['/api/ai-settings/workflow/check',{requestId:'explicit-new-observation',mode:pending.mode}]);
  assert.match(get('report-body').textContent,new RegExp(Y));
  assert.equal(button('启用这个固定版本'),undefined);
  const show=async(value:object)=>{
    context.api=async()=>value;await context.openSource();return get('report-body').textContent as string;
  };
  const installed={...compared,activeRevision:X,adopted:{...compared.adopted,revision:X},
    check:{...compared.check,activeRevision:X},
    comparison:{...compared.comparison,active:{revision:X,packageSha256:digest},changes:[]}};
  const current=await show(installed);
  assert.match(current,/安装提交 current-install[\s\S]*正式审核 current-review[\s\S]*验证报告 current-test/);
  assert.doesNotMatch(current,/仍待候选安装依据|候选安装依据待核/);
  assert.equal(button('启用这个固定版本'),undefined);
  assert.match(await show({...installed,adopted:{revision:X,evidence:null}}),/当前采用版本的安装和验证依据待核/);
  assert.match(await show({...installed,adopted:{revision:X,evidence:{runtimeHead:'only-install'}}}),/当前采用版本的安装和验证依据待核/);
  assert.match(await show({...compared,installationEvidence:null}),/候选安装依据待核/);
  assert.match(await show({...compared,installationEvidence:compared.adopted.evidence}),/已查到候选安装依据/);
  assert.match(await show({...installed,check:{...installed.check,selectedRevision:Y}}),/检查版本与当前采用版本不同/);
  assert.equal(requests.length,2);
});

test('formal PR peer preview distinguishes an explicit emergency choice from the inherited Kimi seat',async()=>{
  const source=await readFile(new URL('../../../web/workbench/ai-settings.js',import.meta.url),'utf8');
  const el=(tag:string,text:string)=>({tag,text,children:[] as any[],append(...nodes:any[]){this.children.push(...nodes);}});
  const context:any={el};runInNewContext(source+'\nthis.preview=aiChoicePreview;',context);
  const value={catalog:[{id:'openai',tool:'codex',models:[]},{id:'moon',tool:'kimi',models:[]}],choices:{verifier_impact:{providerId:'moon',model:'peer-model',effort:null}}};
  const labels=(draft:unknown)=>context.preview('formal_peer',draft,value,false).children.map((n:any)=>n.text).join('\n');
  assert.match(labels({providerId:'openai',model:'gpt-6.2-sol',effort:'max'}),/临时应急 · 同公司不同提示/);
  assert.match(labels(null),/Kimi Code CLI/);
  assert.doesNotMatch(labels(null),/临时应急/);
});

test('workflow preview and cold readback show the verified merge alongside the original review and test',async()=>{
  const source=await readFile(new URL('../../../web/workbench/ai-settings.js',import.meta.url),'utf8'),nodes=new Map<string,any>();
  const el=(tag:string,textContent:string)=>({tag,textContent,children:[] as any[],open:false,append(...children:any[]){this.children.push(...children);},
    replaceChildren(...children:any[]){this.children=[...children];}});
  const get=(id:string)=>{if(!nodes.has(id))nodes.set(id,el('div',''));return nodes.get(id)!;};
  const evidence={runtimeHead:'installation-sha',operation:'formal-original',testReport:'tested-original',release:{repository:'wlvh/tongxu',pr:137,
    H:'reviewed-head',B:'reviewed-base',target:'main',tree:'verified-tree',merge:{operation:'merge-original',commit:'release-sha',targetTip:'observed-tip'}}};
  const revision='a'.repeat(40);let state:object={activeRevision:'b'.repeat(40),installationEvidence:evidence};
  const context:any={el,$:get,reportNonce:0,api:async()=>state,showWorkbenchReport:()=>{get('report-dialog').open=true;}};
  runInNewContext(source+'\nthis.openSource=openCodingWorkflowSource;',context);
  const report=async()=>{await context.openSource();return get('report-body').textContent as string;};
  const preview=await report();
  for(const text of ['候选安装依据','已核对受管合并','审核时目标 main reviewed-base','验证树 verified-tree','合并提交 release-sha','合并操作 merge-original','正式审核 formal-original','验证报告 tested-original'])assert.ok(preview.includes(text),text);
  state={activeRevision:revision,adopted:{revision,evidence}};
  const saved=await report();assert.match(saved,/新建工作采用/);assert.match(saved,/安装提交 installation-sha/);assert.match(saved,/已核对受管合并/);
  state={activeRevision:revision,installationEvidence:null};assert.match(await report(),/候选安装依据待核/);
});

test('the review restriction preview follows the saved second seat and never switches providers',async()=>{
  const source=await readFile(new URL('../../../web/workbench/ai-settings.js',import.meta.url),'utf8'),context:any={};
  runInNewContext(source+'\nthis.notice=reviewLimitNotice;',context);
  const data={choices:{formal_peer:{providerId:'google'}},catalog:[{id:'google',tool:'agy'},{id:'first',tool:'codex'}]};
  assert.match(context.notice(data,'read-only'),/Antigravity.*只读.*派发前暂停/);
  assert.match(context.notice(data,'workspace-write'),/工作区写入/);
  assert.equal(context.notice(data,'inherit'),'');
  assert.equal(data.choices.formal_peer.providerId,'google');
  data.choices.formal_peer.providerId='first';
  assert.match(context.notice(data,'read-only'),/组合审查和技术接收.*派发前暂停/);
  assert.doesNotMatch(context.notice(data,'read-only'),/Antigravity|正式双审/);
});
