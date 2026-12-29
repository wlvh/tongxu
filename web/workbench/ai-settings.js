// Local settings only. The host owns executable discovery, role capabilities,
// authorization and immutable per-run selection; browser values are validated.
const aiPages=new Map();
const aiKey=()=>gh.account&&gh.selected?gh.account.id+':'+gh.selected.id:null;
function aiPage(){const key=aiKey();if(!key)return null;if(!aiPages.has(key))aiPages.set(key,{value:null,drafts:new Map(),dirty:new Set(),draftRevisions:new Map(),loading:false,saving:null,error:null,notice:null});return aiPages.get(key);}
const aiError=e=>{const message=e?.message??e;if(/^claude_capability_missing_|^codex_capability_missing_/.test(message))return '这个入口缺少同序当前需要的受限执行能力，暂不用于自动运行。';return ({project_work_billing_route_unverified:'已检测到原生程序和登录账号。尚未核实可用于实施的计费方式，不能派发实施。',ai_program_not_installed:'本机尚未检测到该程序。使用其官方安装与登录入口后，重新检测即可。',external_cli_acp_capability_missing:'这个程序尚未提供本次受限接入需要的 ACP 接口或限制参数。',external_cli_probe_unavailable:'这个程序的接口检测未完成；没有将它冒充可运行。',kimi_custom_startup_not_isolated:'Kimi 配置了额外启动扩展，当前受限材料流程尚未隔离这些扩展。',opencode_billing_route_unknown:'OpenCode 尚未确认可沿用的现有 OAuth 账号路线，未启用 API 付费调用。',external_cli_readonly_profile_missing:'程序没有加载同序限定的只读角色，暂不发送输入。',acp_model_catalog_unavailable:'程序没有返回可核对的模型目录。',ai_provider_native_restriction_unsupported:'此程序当前无法应用同序设定的沙箱。可使用该程序自己的权限设置，或在项目里恢复沿用原生配置。',ai_settings_not_configured:'本机尚未连接 AI 设置存储。',ai_settings_revision_changed:'设置已在另一处更新，请刷新后再保存。',ai_selected_provider_unavailable:'所选入口当前不可用，请重新检测并核对登录或能力。',ai_model_no_longer_available:'当前入口已不提供所选模型，请重新选择。',ai_effort_not_supported:'这个模型不支持所选推理强度。',ai_role_tools_not_supported:'同序当前尚未为这个入口接入该角色需要的执行接口。',ai_subscription_not_confirmed:'未能确认现有订阅登录；没有切换其他计费渠道。',ai_probe_unavailable:'当前入口的能力检查未完成。',included_subscription_not_confirmed:'未能确认订阅登录。',api_billing_override_present:'当前环境存在 API 计费覆盖，未将它作为订阅入口启用。',ai_settings_outside_project:'设置与当前项目不一致。',ai_existing_control_profile_not_supported:'这个已有任务还要求原生轮次控制，所选入口不能执行该任务。'}[e?.message??e]||githubErrors[e?.message??e]||readableReason(e?.message??e));};
const roleSupported=(p,role)=>!!p&&!(role.id==='implementer'&&p.implementationProblem)&&aiRoleModels(role.id,p).length>0&&
  (p.capabilities[role.need]||role.id==='implementer'&&p.tool==='codex'&&p.capabilities.scopedTools);
function syncAISettings(page,value){
  page.dirty??=new Set();page.draftRevisions??=new Map();
  for(const role of value.roles){if(!page.dirty.has(role.id)){const saved=value.choices[role.id]??null;page.drafts.set(role.id,saved?{...saved}:null);page.draftRevisions.set(role.id,value.revision);}}
  page.value=value;
}
function resetAIRoleDraft(page,role){const saved=page.value.choices[role]??null;page.drafts.set(role,saved?{...saved}:null);page.dirty.delete(role);page.draftRevisions.set(role,page.value.revision);}
async function loadAISettings(scan=false){const page=aiPage(),epoch=gh.epoch;if(!page||page.loading)return;page.loading=true;page.error=null;render();try{let value;if(scan){const response=await workspaceFetch('/api/ai-settings/scan',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:'{}',cache:'no-store'});value=await response.json();if(!response.ok)throw new Error(value.error);}else value=await api('/api/ai-settings');if(epoch!==gh.epoch)return;syncAISettings(page,value);if(scan){page.notice='检测完成。只读取了程序、模型目录和可回报的默认配置，没有发送模型问题。';void loadProjectChat();}}catch(e){if(epoch===gh.epoch)page.error=aiError(e);}finally{page.loading=false;if(epoch===gh.epoch&&view==='ai-settings')render();}}
async function saveAIRole(role,choice){const page=aiPage(),epoch=gh.epoch;if(!page?.value||page.saving)return;page.saving=role;page.error=null;render();try{const response=await workspaceFetch('/api/ai-settings/role',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({revision:page.draftRevisions.get(role)??page.value.revision,role,choice}),cache:'no-store'}),value=await response.json();if(!response.ok)throw new Error(value.error);if(epoch!==gh.epoch)return;page.dirty.delete(role);syncAISettings(page,value);page.notice='已保存。从之后新准备的运行开始使用；原任务、已发送输入和历史结果保留原选择。';void loadProjectChat();}catch(e){if(epoch===gh.epoch)page.error=aiError(e);}finally{page.saving=null;if(epoch===gh.epoch&&view==='ai-settings')render();}}
function aiSelect(labelText,items,value,onchange){const label=el('label',labelText),select=el('select');select.setAttribute('aria-label',labelText);for(const item of items){const option=el('option',item.label);option.value=item.value;option.disabled=!!item.disabled;select.append(option);}select.value=value;select.onchange=()=>onchange(select.value);label.append(select);return label;}
const aiProgramName=tool=>({codex:'Codex CLI',claude:'Claude Code CLI',kimi:'Kimi Code CLI',gemini:'Gemini CLI',opencode:'OpenCode',agy:'Antigravity CLI'}[tool]||'尚未确定');
const aiRoleModels=(role,provider)=>provider?.modelsByRole?.[role]??provider?.models??[];
function aiChoiceSummary(role,draft,value){
  if(!draft){
    if(role==='formal_peer'){
      const inherited=value.choices?.verifier_impact;
      if(inherited)return {...aiChoiceSummary('verifier_impact',inherited,value,false),source:'使用本项目影响核实者的选择。可为正式第二席单独选用 Antigravity 或 Kimi。'};
      return {program:'沿用影响核实者',model:'随影响核实者',effort:'随影响核实者',source:'请为影响核实者选择 Kimi，或在此单独指定正式 PR 第二席。'};
    }
    const fallback=role==='secretary'?value.defaults?.secretary:null;
    if(!fallback)return {program:'由具体任务决定',model:'由具体任务决定',effort:'由具体任务决定',source:role==='secretary'?'尚未配置项目秘书入口。':'来源：启动该任务时使用其已有执行计划。本页尚未选择具体任务，不显示一个推测的统一默认值。'};
    return {program:aiProgramName(fallback.tool),path:fallback.path,model:fallback.observed?.model||'程序未回报，请检测本机 AI',effort:fallback.observed?.effort||'程序未回报，发送前由程序决定',source:'来源：本机项目秘书启动配置；模型与强度'+(fallback.observedAt?'最近检测于 '+date(fallback.observedAt):'尚未检测')+'。默认值可随程序配置改变，每次实际运行另存原记录。'};
  }
  const provider=(value.catalog||[]).find(p=>p.id===draft.providerId),model=aiRoleModels(role,provider).find(m=>m.id===draft.model),observed=provider?.defaults?.effort;
  return {program:aiProgramName(provider?.tool),path:provider?.path,model:model?.resolvedId?draft.model+' → '+model.resolvedId:draft.model,effort:draft.effort||'程序默认'+(observed?'（最近检测：'+observed+'）':'（未回报具体值，发送时确认）'),source:'来源：本项目的角色选择'+(!draft.effort&&provider?.observedAt?'；'+(provider.defaults?'程序配置':'程序目录')+'最近检测于 '+date(provider.observedAt)+(provider.defaults?'':'，未回报默认强度'):'')+'。修改只用于新准备的运行，已开始的运行保留原记录。'};
}
function aiChoicePreview(role,draft,value,dirty){
  const summary=aiChoiceSummary(role,draft,value),box=el('div',null,'ai-choice-preview');box.append(el('strong',dirty?'待保存的选择':'新运行的配置'));
  for(const [label,text] of [['调用程序',summary.program],['模型',summary.model],['推理强度',summary.effort]])box.append(el('p',label+'：'+text,'small'));
  if(role==='formal_peer'&&value.catalog?.find(p=>p.id===draft?.providerId)?.tool==='codex')box.append(el('p','临时应急 · 同公司不同提示。第一席与第二席分别运行，并保留各自的原始报告。','small'));
  if(summary.path)box.append(el('p',summary.path,'small wrap'));box.append(el('p',summary.source,'small'));return box;
}
async function openAIRolePrompt(role){
  const nonce=++reportNonce;$('report-title').textContent=role.name+' · 角色提示词';$('report-meta').textContent='读取当前角色政策…';$('report-body').textContent='';$('report-raw').textContent='';$('report-original').hidden=true;$('report-original').open=false;showWorkbenchReport();
  try{const result=await api('/api/ai-settings/prompts/'+role.id);if(nonce!==reportNonce||!$('report-dialog').open)return;$('report-meta').textContent=result.meaning;$('report-body').textContent=result.effectiveSystem??result.assembly.system;}
  catch(e){if(nonce===reportNonce)$('report-body').textContent='提示词读取未完成：'+aiError(e);}
}
const workflowCheckReasons={
  coding_workflow_controls_pending:'固定源包及工作台必需入口已核对。',
  coding_workflow_check_incomplete:'已固定上游观察，尚未完成这次检查。',
  coding_workflow_first_revision_not_merged:'已选的首次采用提交无法证明在上游 main 中。',
  coding_workflow_candidate_package_unavailable:'已固定本次选择的提交，本机尚无对应的兼容源包。',
  coding_workflow_upstream_unavailable:'本次无法读取上游 main，请保留原请求并重试。',
  coding_workflow_source_unavailable:'本机源文件缺失或无法读取。',
  coding_workflow_source_digest_mismatch:'本机源文件与固定提交的摘要不一致。',
  coding_workflow_source_invalid:'本机源文件内容无效。',
  coding_workflow_index_invalid:'源索引无法解析。',
  coding_workflow_index_unsupported:'源索引或执行契约不受支持，待适配。',
  coding_workflow_uses_mismatch:'源索引缺少必要角色或包含未知角色。',
  coding_workflow_use_invalid:'源索引中的角色配置无效。',
  coding_workflow_source_path_invalid:'源索引包含无效文件路径。',
  coding_workflow_acceptance_plan_prompt_missing:'源包可读，但无法找到唯一可用的 Issue 验收计划指令，暂不能启用。',
  coding_workflow_control_source_invalid:'源包可读，但宿主所需角色无法从登记来源装配，暂不能启用。',
  coding_workflow_checked_candidate_required:'请先核对本轮要采用的准确提交。',
  coding_workflow_activation_evidence_required:'当前安装还缺准确候选的验证记录或独立双审，启用待完成。',
  coding_workflow_installation_source_unavailable:'可能对应当前安装的原队列暂不可核对，启用待核。',
};
async function checkCodingWorkflow(mode,nonce,buttons,fixedRequestId){
  const epoch=gh.epoch,requestId=fixedRequestId??crypto.randomUUID();
  for(const button of buttons)button.disabled=true;
  try{
    const response=await workspaceFetch('/api/ai-settings/workflow/check',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({requestId,mode}),cache:'no-store'}),record=await response.json();
    if(!response.ok)throw Error(record.error);
    if(epoch!==gh.epoch||nonce!==reportNonce||!$('report-dialog').open)return;
    await openCodingWorkflowSource(requestId);
  }catch(error){
    if(epoch===gh.epoch&&nonce===reportNonce&&$('report-dialog').open)
      await openCodingWorkflowSource(undefined,workflowCheckReasons[error.message]||aiError(error));
  }
  finally{for(const button of buttons)button.disabled=false;}
}
async function activateCodingWorkflow(check,nonce,button){
  const epoch=gh.epoch;button.disabled=true;
  try{
    const response=await workspaceFetch('/api/ai-settings/workflow/activate',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:JSON.stringify({checkRequestId:check.requestId,revision:check.selectedRevision}),cache:'no-store'});
    const result=await response.json();
    if(!response.ok)throw Error(result.error);
    if(epoch===gh.epoch&&nonce===reportNonce&&$('report-dialog').open)await openCodingWorkflowSource();
  }catch(error){if(epoch===gh.epoch&&nonce===reportNonce&&$('report-dialog').open)$('report-meta').append(el('p',workflowCheckReasons[error.message]||aiError(error),'github-error'));}
  finally{button.disabled=false;}
}
function workflowInstallationDetails(evidence){
  const {release}=evidence;
  return ['安装提交 '+evidence.runtimeHead,
    ...(release?[release.repository+' PR #'+release.pr+' · '+(release.merge?'已核对受管合并':'开放 PR 的受测候选'),
      '审核候选 '+release.H,'审核时目标 '+release.target+' '+release.B,'验证树 '+release.tree,
      ...(release.merge?['合并提交 '+release.merge.commit,'合并操作 '+release.merge.operation,'核对时目标 '+release.merge.targetTip]:[]),
      ...(release.actual?['实际合并基线 '+release.actual.base,'实际受测树 '+release.actual.tree,
        release.actual.review==='equivalent'?'补验与原审核依据等价':'实际合并对象已单独审核']:[])]:[]),
    '正式审核 '+evidence.operation,'验证报告 '+evidence.testReport].join('\n');
}
const workflowSourceKinds={documentation:'流程说明',prompt:'提示',role_index:'角色装配索引',host_preparation:'旧宿主准备提示'};
function workflowProofPresent(proof){
  return !!(proof?.runtimeHead&&proof.operation&&proof.testReport);
}
function workflowComparisonDetails(comparison,installationEvidence,activeRevision,adopted){
  if(!comparison)return '';
  if(comparison.status==='unavailable')return '\n\n来源比较待核 · '+(comparison.side==='active'?'当前版':'候选版')+' · '+
    (workflowCheckReasons[comparison.reason]||comparison.reason);
  const {active,candidate,changes,roles,contract}=comparison;
  const installation=candidate.revision===activeRevision&&adopted?.revision===activeRevision
    ?(workflowProofPresent(adopted.evidence)?'此版本已采用，安装和验证依据见上方记录。':'当前采用版本的安装和验证依据待核。')
    :workflowProofPresent(installationEvidence)?'已查到候选安装依据。影响以其配套验证和原审查为准。':'适配与验证仍待候选安装依据确认。';
  const control=contract==='changed_contract'
    ?'从旧版分开的准备与实施切换到已登记的 '+candidate.executionContract+'；须核对连续实施、审查和受测组合控制。'
    :'两包声明 '+candidate.executionContract+'。流程说明与提示的变化仍须按受影响入口核对相应控制。';
  return '\n\n当前版与候选版比较\n当前 '+active.revision+' · '+(active.packageSha256||'旧版实际基础提示和准备指令')+
    '\n候选 '+candidate.revision+' · '+candidate.packageSha256+
    '\n\n执行控制 · '+control+'\n'+installation+
    '\n\n来源变化\n'+(changes.map(change=>(workflowSourceKinds[change.kind]||change.kind)+' · '+change.path).join('\n')||'源文件字节一致。')+
    '\n\n受影响的提示、入口和场景\n'+(roles.map(role=>role.use+' · '+role.scenarios.join('、')+(role.controls?' · '+role.controls:'')+'\n  当前 '+
      (role.before?role.before.parts.join(' → '):'无已核对的同用途装配')+'\n  候选 '+role.after.parts.join(' → ')).join('\n')||'有序提示装配一致。');
}
async function openCodingWorkflowSource(requestId,error){
  const nonce=++reportNonce;
  $('report-title').textContent='编程工作流来源';
  $('report-meta').textContent='正在核对固定提交和源文件…';
  $('report-body').textContent='';$('report-raw').textContent='';$('report-original').hidden=true;$('report-original').open=false;
  showWorkbenchReport();
  try{
    const {activeRevision,candidate,assembly,check,adopted,installationEvidence,comparison,compatibility,pendingChecks=[]}=await api(
      '/api/ai-settings/workflow/engineering_owner'+(requestId?'?checkRequestId='+encodeURIComponent(requestId):''));
    if(nonce!==reportNonce||!$('report-dialog').open)return;
    const {identity,manifest}=candidate??{};
    const upstream=identity&&'https://github.com/'+identity.repository+'/blob/';
    const link=(name,revision,path)=>{const a=el('a',name+' '+revision.slice(0,7));a.href=upstream+revision+'/'+path;a.target='_blank';a.rel='noopener noreferrer';return a;};
    $('report-meta').replaceChildren(...(identity
      ?[link('当前提示来源',activeRevision,candidate.entrypoint),document.createTextNode(' · '),link('候选来源',identity.revision,candidate.entrypoint),document.createTextNode(' · '),link('采用说明',identity.revision,candidate.adoption)]
      :[el('p','当前提示来源 '+activeRevision,'small')]));
    const first=el('button','核对首次采用的固定版本','outline'),latest=el('button','核对上游 main 当前版本','outline');
    const buttons=[first,latest];
    first.type=latest.type='button';
    first.onclick=()=>checkCodingWorkflow('first-adoption',nonce,buttons);
    latest.onclick=()=>checkCodingWorkflow('upstream-main',nonce,buttons);
    if(check?.packageSha256===null&&check.reason!=='coding_workflow_first_revision_not_merged'){
      const retry=el('button','重新核对这个固定版本','outline');
      retry.type='button';
      retry.onclick=()=>checkCodingWorkflow(check.mode,nonce,buttons,check.requestId);
      buttons.push(retry);
    }
    for(const pending of pendingChecks.filter(row=>row.requestId!==check?.requestId)){
      const retry=el('button','继续原检查 '+pending.selectedRevision.slice(0,12),'outline');
      retry.type='button';
      retry.title=pending.requestId;
      retry.onclick=()=>checkCodingWorkflow(pending.mode,nonce,buttons,pending.requestId);
      buttons.push(retry);
    }
    $('report-meta').append(...buttons);
    if(error)$('report-meta').append(el('p',error,'github-error'));
    if(compatibility?.ready===false&&compatibility.reason!==check?.reason)
      $('report-meta').append(el('p',workflowCheckReasons[compatibility.reason]||compatibility.reason,'github-error'));
    if(compatibility?.ready!==false&&check?.compatible!==false&&identity&&check?.selectedRevision===identity.revision&&check.packageSha256===identity.packageSha256&&check.activeRevision===activeRevision&&activeRevision!==identity.revision&&check.mode===(adopted?'upstream-main':'first-adoption')){
      const activate=el('button','启用这个固定版本','outline');
      activate.type='button';activate.onclick=()=>activateCodingWorkflow(check,nonce,activate);
      $('report-meta').append(activate);
    }
    const checked=check?'已选定 '+check.selectedRevision+'\n本次观察到的上游 main '+check.observedMain+'\n'+(workflowCheckReasons[check.reason]||check.reason)+'\n\n':'';
    const pending=pendingChecks.filter(row=>row.requestId!==check?.requestId).map(row=>'原检查 '+row.requestId+' · 固定 '+row.selectedRevision+
      '\n上游观察 '+row.observedMain+' · '+(workflowCheckReasons[row.reason]||row.reason)+'\n\n').join('');
    const adoption=adopted?'新建工作采用 '+adopted.revision+'。\n'+(workflowProofPresent(adopted.evidence)?workflowInstallationDetails(adopted.evidence):'当前采用版本的安装和验证依据待核。'):
      identity?'候选来源可读，等待采用。':check||pending?'已保留选定的候选，等待核对。':'当前使用旧版来源。';
    const difference=check?.selectedRevision&&adopted?.revision===activeRevision&&check.selectedRevision!==activeRevision
      ?'检查版本与当前采用版本不同。\n':'';
    const preview=identity&&identity.revision===activeRevision&&adopted?.revision===activeRevision?'':workflowProofPresent(installationEvidence)?'\n\n候选安装依据\n'+workflowInstallationDetails(installationEvidence):
      installationEvidence===null?'\n候选安装依据待核。':'';
    $('report-body').textContent=checked+pending+difference+adoption+preview+workflowComparisonDetails(comparison,installationEvidence,activeRevision,adopted)+
      (identity?'\n\n候选源包 SHA-256 '+identity.packageSha256+'\n\n'+manifest.map(({use,promptPaths})=>use+'\n'+promptPaths.map(path=>'  '+path).join('\n')).join('\n\n')+'\n\n工程负责人候选提示原文\n\n'+assembly.system:'');
    if(comparison?.changes?.length){
      document.querySelector('#report-original summary').textContent='查看发生变化的原文';
      $('report-original').hidden=false;
      $('report-raw').textContent=comparison.changes.map(change=>change.path+' · 从第 '+change.fromLine+' 行起'+
        '\n当前 SHA-256 '+(change.beforeSha256||'无此源文件')+'\n'+change.before+
        '\n候选 SHA-256 '+(change.afterSha256||'无此源文件')+'\n'+change.after).join('\n\n');
    }
  }catch(e){
    if(nonce!==reportNonce||!$('report-dialog').open)return;
    $('report-meta').textContent='来源核对未完成';
    $('report-body').textContent=workflowCheckReasons[e.message]||aiError(e);
  }
}
async function saveProjectExecution(mode){
  const page=aiPage(),epoch=gh.epoch;
  if(!page?.value||page.saving)return;
  const revision=page.value.revision;
  page.saving='nativeExecution';page.error=null;render();
  try{
    const response=await workspaceFetch('/api/ai-settings/native-execution',{
      method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:JSON.stringify({revision,mode}),cache:'no-store'
    });
    const value=await response.json();
    if(!response.ok)throw new Error(value.error);
    if(epoch===gh.epoch){syncAISettings(page,value);page.notice='执行设置已保存。';}
  }catch(error){if(epoch===gh.epoch)page.error=aiError(error);}
  finally{page.saving=null;if(epoch===gh.epoch&&view==='ai-settings')render();}
}

function reviewLimitNotice(settings,mode){
  if(mode==='inherit')return '';
  const peer=settings.choices?.formal_peer??settings.choices?.verifier_impact;
  const provider=settings.catalog?.find(row=>row.id===peer?.providerId);
  const scope=mode==='read-only'?'只读':'工作区写入';
  const blocked='新发起的组合审查和技术接收会在派发前暂停。已开始的任务保留原设置。';
  if(!provider||provider.tool==='codex')return '选择'+scope+'后，'+blocked;
  const reason=provider.tool==='agy'?'Antigravity 的终端限制无法证明全部文件操作都符合项目限制。':'当前第二席尚不能确认该限制会生效。';
  return reason+'选择'+scope+'后，新发起的需求、共同补充和正式双审会在派发前暂停。'+blocked;
}

function renderAISettings(){
  renderGithub();const page=aiPage(),root=el('div',null,'ai-settings');root.append(intro('AI 与角色设置','为 '+gh.selected.fullName+' 的不同角色选择调用程序、模型与推理强度。调用程序是本机的 Codex CLI、Claude Code CLI、Kimi Code CLI、Gemini CLI、OpenCode 等入口，负责发送问题和收取回答。'));
  const scan=el('button',page.loading?'正在读取本机工具…':'检测本机 AI','refresh');scan.type='button';scan.disabled=page.loading||!!page.saving;scan.onclick=()=>loadAISettings(true);root.append(scan);
  if(page.error)root.append(el('p',page.error,'notice'));else if(page.notice)root.append(el('p',page.notice,'notice'));
  root.append(el('p','模型和强度来自当前 CLI 返回的目录。检测与保存不发送模型问题；服务端认证和额度以实际请求结果为准，执行仍检查任务范围和权限。','small'));
  if(!page.value){root.append(el('p',page.loading?'正在读取设置…':'尚未读取设置。','empty'));$('content').replaceChildren(root);$('refresh').disabled=page.loading;return;}
  const execution=el('section',null,'panel ai-role-card');
  const label=el('label','项目编程执行设置');
  const mode=el('select');
  for(const [value,name] of [['inherit','沿用原生配置'],['read-only','只读'],['workspace-write','使用原生工作区写入沙箱']]){
    const option=el('option',name);option.value=value;mode.append(option);
  }
  mode.value=page.value.nativeExecution??'inherit';
  mode.disabled=page.loading||!!page.saving;
  label.append(mode);
  const save=el('button','保存执行设置','outline');save.type='button';save.disabled=mode.disabled;
  save.onclick=()=>saveProjectExecution(mode.value);
  execution.append(label,save,el('p','之后启动的编程工作和审核会读取此设置。所选程序无法落实手动限制时，工作台会在发送前显示原因。选择沿用原生配置时，实际权限由所选程序和运行环境决定。','small'));
  const limit=el('p',null,'github-error');
  const preview=()=>{limit.textContent=reviewLimitNotice(page.value,mode.value);limit.hidden=!limit.textContent;};
  mode.onchange=preview;preview();execution.append(limit);
  root.append(execution);
  const workflow=el('button','查看编程工作流来源','outline');workflow.type='button';workflow.onclick=()=>openCodingWorkflowSource();root.append(workflow);
  const providers=page.value.catalog||[],list=el('details',null,'ai-provider-list');list.append(el('summary','本机调用程序 · '+providers.filter(p=>p.available).length+' 个可用入口 · '+providers.filter(p=>!p.available).length+' 个待处理（展开查看路径与版本）'));list.append(el('p','同一个程序的不同安装路径会分别列出；入口数量不代表模型数量。','small'));
  if(!providers.length)list.append(el('p','点击“检测本机 AI”，查找已有的 Codex、Claude、Kimi、Gemini、OpenCode 及其当前模型。','empty'));
  for(const provider of providers){const card=el('article',null,'note-card');append(card,el('h3',aiProgramName(provider.tool)+' · '+(provider.installed===false?'未安装':provider.implementationProblem?'实施计费方式待核':provider.available?'可选择':'尚不可用')),el('p',provider.path||'本机尚未检测到该程序；安装并登录后重新检测。','wrap small'),el('p',(provider.version||'版本尚未取得')+' · '+(provider.authentication==='subscription'?'本机报告订阅登录':provider.authentication==='existing_account'?'现有账号入口':provider.authentication==='not_logged_in'?'未登录':provider.authentication==='other'?'其他认证路线':'认证待核'),'small'));if(provider.reason||provider.implementationProblem)card.append(el('p',aiError(provider.reason||provider.implementationProblem),'small'));card.append(el('p',provider.models.length+' 个模型选项 · 检测于 '+date(provider.observedAt),'small'));list.append(card);}root.append(list);
  const roles=el('section',null,'ai-role-list');roles.append(el('h2','本项目的角色'));
  for(const role of page.value.roles){const saved=page.value.choices[role.id]??null;if(!page.drafts.has(role.id))page.drafts.set(role.id,saved?{...saved}:null);let draft=page.drafts.get(role.id);const card=el('article',null,'panel ai-role-card');append(card,el('h3',role.name),el('p',role.description,'small'));
    card.append(el('p',role.entry,'small'),el('p',role.interaction,'small'));const entry=el('button','打开'+role.name+'的使用入口','outline');entry.type='button';entry.onclick=()=>enterView(role.view);const prompt=el('button','查看'+role.name+'的角色提示词','outline');prompt.type='button';prompt.onclick=()=>openAIRolePrompt(role);card.append(entry,prompt);
    const provider=providers.find(p=>p.id===draft?.providerId),models=aiRoleModels(role.id,provider),model=models.find(m=>m.id===draft?.model);const change=v=>{if(!page.dirty.has(role.id))page.draftRevisions.set(role.id,page.value.revision);page.dirty.add(role.id);page.drafts.set(role.id,v);render();};
    const providerOptions=[{value:'',label:role.id==='formal_peer'?'沿用影响核实者（常规跨公司）':'使用默认配置'},...providers.map(p=>({value:p.id,label:aiProgramName(p.tool)+(p.path?' · '+p.path:'')+(p.installed===false?'（未安装）':!p.available?'（尚不可用）':role.id==='implementer'&&p.implementationProblem?'（实施计费方式待核）':!roleSupported(p,role)?'（当前未接入所需接口）':''),disabled:!p.available||!roleSupported(p,role)}))];if(draft&&!provider)providerOptions.push({value:draft.providerId,label:'原选择已不在当前检测结果中',disabled:true});
    const form=el('div',null,'ai-role-fields');form.append(aiSelect(role.name+' · 调用程序',providerOptions,draft?.providerId||'',id=>{const p=providers.find(p=>p.id===id),options=aiRoleModels(role.id,p),m=options.find(m=>m.id===p?.defaults?.model)||options.find(m=>m.isDefault)||options[0];change(p&&m?{providerId:p.id,model:m.id,effort:null}:null);}));
    if(draft){const options=models.map(m=>({value:m.id,label:m.name+(m.resolvedId?' · '+m.resolvedId:'')}));if(!model)options.unshift({value:draft.model,label:draft.model+'（当前不可用）'});form.append(aiSelect(role.name+' · 模型',options,draft.model,id=>change({...draft,model:id,effort:null})));
      const efforts=[{value:'',label:'使用程序默认'},...(model?.efforts||[]).map(e=>({value:e,label:e}))];if(draft.effort&&!efforts.some(e=>e.value===draft.effort))efforts.push({value:draft.effort,label:draft.effort+'（当前不支持）'});form.append(aiSelect(role.name+' · 推理强度',efforts,draft.effort||'',value=>change({...draft,effort:value||null})));
      if(model?.resolvedId&&model.id!==model.resolvedId)card.append(el('p','此选项使用工具的 '+model.id+' 名称，当前对应 '+model.resolvedId+'。工具更新后会重新检查，并记录每次实际模型。','small'));
    }
    for(const select of form.querySelectorAll('select'))select.disabled=page.loading||!!page.saving;card.append(form,aiChoicePreview(role.id,draft,page.value,page.dirty.has(role.id)));if(!draft&&saved)card.append(el('p','保存后会清除本项目此角色的单独选择，恢复上面显示的默认来源；历史运行不改变。','small'));const saveButton=el('button',page.saving===role.id?'正在保存…':'保存'+role.name,'outline');saveButton.type='button';saveButton.disabled=page.loading||!!page.saving||!!draft&&(!provider?.available||!roleSupported(provider,role)||!model||draft.effort!==null&&!model.efforts.includes(draft.effort));saveButton.onclick=()=>saveAIRole(role.id,draft);const conflict=page.dirty.has(role.id)&&page.draftRevisions.get(role.id)!==page.value.revision;if(conflict){saveButton.disabled=true;card.append(el('p','设置已在其他保存中更新。这份草稿保留原版本，不能直接覆盖最新选择。','small'));const reset=el('button','读取'+role.name+'的最新设置','outline');reset.type='button';reset.onclick=()=>{resetAIRoleDraft(page,role.id);render();};card.append(reset);}card.append(saveButton);roles.append(card);
  }
  root.append(roles,el('p','角色选择不会扩大工具权限。要求受限文件/测试工具或原生会话控制的任务，仍须由具备该能力的执行器处理。已准备或已发送的运行不会因这里改设置而换绑；恢复时读取它自己的原记录。','small'));
  $('content').replaceChildren(root);$('observed').textContent=gh.selected.fullName+' · AI 设置';$('refresh').disabled=page.loading;$('access-mode').textContent='本机 AI 配置';$('access-description').textContent='设置只选择已有执行器、模型和强度。不会新增认证、开启额外用量或启动模型。';
}
