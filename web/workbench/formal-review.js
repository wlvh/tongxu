const formalPeerName=record=>record.formalPeer?'OpenAI 第二席 · '+record.formalPeer.label:record.formalPeerCompany||'Moonshot';
const formalMaterialLabel=status=>status==='historical'?'历史材料':status==='unknown'?'材料待核':'';
const formalTestReasons={
  formal_live_source_incomplete:'未取得本次完整的 GitHub 来源。已返回的报告保留，下一批材料尚未发送。',
  formal_resume_original_changed:'原审核的会话、报告或工作目录未通过核对。已保留原记录，未重新派发初审。',
  formal_resume_peer_history_changed:'第二席的原会话记录与已收到的报告不一致。请核对原件。',
  formal_read_only_repair_unavailable:'本轮首席以只读方式启动。已保留核实结论，未派发写入。需要修复时，请在允许项目写入的设置下另行启动审核。',
  project_review_native_restriction_unsupported:'当前第二席无法落实你保存的项目能力限制。正式审核尚未派发。',
  native_command_approval_changed:'原命令许可已改变或结束，请查看当前记录。',
  native_model_refused:'Antigravity 拒绝了原回合。原输入和拒绝回执已保留。',
  native_model_cyber_policy_refused:'模型因网络安全规则拒绝了原回合。可在完整原报告查看拒绝原文。',
  formal_original_refused_review_unverified:'尚无法核实原拒绝的结清条件，继续保留占用。',
  formal_original_native_turn_interrupted:'已核实原生会话中断，原输入和现场已保留。',
  formal_original_native_input_unsent:'已核实原生审核在发送模型输入前终止，启动记录已保留。',
  formal_second_seat_input_unsent:'已核实第二席未收到输入，第一席原报告已保留。',
  owner_authorization_expired:'正式委托已到期，保留已收到的原报告，剩余阶段未完成。',
  formal_agy_response_missing:'Antigravity 回合已结束，原会话没有最终答复。原记录已保留，本轮需要重新取得正式结论。',
  formal_primary_response_format_invalid:'OpenAI 已交回原文，报告格式未通过校验。请查看原文，仍需正式结论。',
  formal_agy_response_format_invalid:'Antigravity 已交回原文，回复格式未通过校验。原件已保留，本轮需要重新取得可接收的正式结论。',
  formal_agy_permission_interrupted:'已核实 Antigravity 原回合中断，一次性原生许可未获答复，原输入及已收到的报告已保留。',
  formal_original_source_interrupted:'来源连接中断后已核清原审查。保留已收到的报告，本轮审核未完成。',
  formal_agy_prompt_interrupted:'已核实 Antigravity 原审查中断。已答复的原生许可、原输入及已收到的报告均已保留；本席没有返回结论。',
  formal_original_interrupted_review_unverified:'尚无法核实原生会话中断及同组进程已退出，继续保留占用。',
  native_provider_subscription_quota_exhausted:'Kimi 已收到本轮输入并报告本期订阅额度用尽。原失败已保留，可在额度恢复后重新准备正式审核。',
  formal_native_peer_process_group_active_or_unknown:'第二席的原会话已返回，仍有同组进程活动或待核。当前审核占用保留。',
  formal_peer_selection_invalid:'第二席选择无法核对。使用 Codex 时须在正式审核第二席显式选择。',
  formal_peer_prompt_not_distinct:'两个审核会话的实际提示未区分，本轮暂停。',
  formal_peer_session_not_distinct:'两个审核席位的原会话身份冲突，本轮暂停。',
  formal_peer_history_login_required:'Google 要求重新登录才能核对原审核会话。请登录原订阅账号后继续，已交回报告和原进度均保留。',
  formal_existing_credit_scope_changed:'原审核、轮次或费用授权已变化，暂停使用已有点数。',
  formal_existing_credit_status_unknown:'无法核实原 Pro 账号的已有点数或消费状态，已暂停发送。',
  formal_subscription_inspection_unavailable:'暂时无法完成订阅核验。原审核及已交回报告已保留，费用核验恢复后可继续。',
  formal_subscription_original_unverified:'未能从原费用凭据核实订阅账号和服务地址。已保留原审核，未发送新输入。',
  formal_subscription_route_changed:'计费账号、工作区、服务提供方或地址与原委托不一致。请核对原账号，未切换费用渠道。',
  formal_subscription_no_credit_limit:'已核实原订阅，但服务方未证明已禁止使用额外点数。暂停发送并保留原审核。关闭自动充值仍可能消耗已有点数。',
  formal_dual_blocking_findings_unresolved:'原始审查的阻断问题缺少两席逐项反证。原结论已保留，当前不能用于交付。',
  formal_dual_blocking_findings_limit:'待处理的问题超过一次核实可保留的数量。原阶段已保留，当前审核待补证。',
  formal_dual_coverage_unresolved:'两席核实确认仍有缺失证据，正式审核待补证。',
  formal_project_work_test_source_unverified:'尚无法从当前已采用的工作回执核对登记测试。',
  formal_project_work_test_plan_changed:'项目工作登记的测试方案缺失或已经变化。',
  formal_independent_test_plan_changed:'正式目录登记的独立测试方案缺失或已经变化。',
  formal_project_work_test_environment_incompatible:'两份登记测试的执行环境无法核实为一致。',
  formal_project_work_test_definition_conflict:'两份登记测试中有编号相同、定义不同的命令。',
  formal_fixed_candidate_tests_failed:'修复候选未通过正式目录登记的独立测试。',
  formal_fixed_project_work_tests_failed:'修复候选未通过当前项目工作登记的测试。',
  formal_fixed_supplement_tests_failed:'修复候选未通过本次采用的补充验收测试。',
  formal_fix_original_effect_unverified:'原修复的进程、验证、资源或写入记录待核，原占用保留。',
  formal_fix_original_controller_active:'原修复控制进程仍活动，原占用保留。',
  formal_project_work_test_capture_changed:'修复候选的项目工作测试原件待核。'
};
const formalReason=value=>formalTestReasons[value]||({formal_project_work_test_binding_missing:'旧审核缺少普通工作的测试计划。原请求已结清，可重新准备审核。',formal_historical_work_test_explicit_required:'旧修复缺少普通测试记录。请明确准备复审，按原工作计划补验已发布的提交。',formal_project_work_criteria_changed:'同一提交的采用要求或登记计划已经改变，原审核保留。',formal_closeout_source_binding_pending:'已保留原结清证据，等待核实并绑定当前 PR 材料。',formal_closeout_original_effect_unverified:'原操作可能已派发或有未核清的效果，继续保留原占用。',formal_closeout_stale_candidate_unverified:'无法确认此候选已过期，原请求保留。',project_work_integration_preview_changed:'组合的目标分支或基线已变化，请刷新核对当前组合。',formal_original_project_work_changed:'原工作或组合验证已变化，请核对同一工作的当前成果。',formal_review_capture_retention_limit:'原执行已结束，完整回执超过登记额度。原始通信和结束凭据已保留，当前审核待补证。',formal_capture_gap_originals_unavailable:'原始通信或退出凭据缺失或变化，原审核仍待核对。',formal_review_capture_budget:'下一轮材料超过原件留存额度，已发送的材料和回复已保留。',formal_material_page_budget:'本轮材料超过分页额度，已发送的材料和回复已保留。',"formal_legacy_paged_material_unsupported":"旧版正式审核无法完整交付分段差异，本轮需要可核对的完整材料。","formal_paged_material_coverage_unverified":"原分段审查缺少完整的源码请求交付证明，需要重新核对。",formal_second_company_not_configured:'等待本项目配置独立第二审核席。',formal_original_reviewer_context_not_owned:'原 OpenAI 审查会话当前无法确认归属，保留记录等待核清。',formal_original_impact_capture_unbound:'原第二席回执缺少可核对的输入边界。',formal_original_impact_context_not_owned:'原第二席审查会话当前无法确认归属，保留记录等待核清。',"formal_requirements_binding_invalid":"原审核缺少完整、可核对的采用要求；原件保留，请先核对要求并重新准入。","formal_stop_outside_project":"当前账号或项目无法对应本次原操作；旧记录需先恢复项目身份再停止。","formal_current_candidate_material_not_imported": "当前 PR 材料还没有与最新来源核对，请补查原来源后继续。", "formal_candidate_or_requirements_changed": "PR 提交、基线、目标或采用要求已经改变；原报告保留，当前动作暂停。", "formal_original_sent_or_unknown_no_resend": "原任务已经发送或结果未知，不能另发一次；请核对原执行。", "formal_original_fact_context_not_owned": "当前控制器已不能确认持有原事实会话，保留原件并等待核对。", "formal_remote_fix_and_record_not_verified": "尚未同时核对远端新提交和对应的 PR 修复记录，继续等待发布。", "formal_next_collection_incomplete": "新候选采集不完整；原始材料和具体覆盖缺口已保留。", "formal_next_source_refresh_not_due": "新候选材料已保留，等待原来源下一次有效补查。", "formal_resource_binding_required": "尚无本阶段准确的原资源领取，未启动执行。", "formal_billing_boundary_unavailable": "已有订阅的费用来源证据不可用或已过期，未启动后续调用。", "simplification_reflection_due": "已实际发布超过三批返工，请先沿原入口完成简化反思。", "formal_stopped": "本次流程已停止后续动作，原报告和已发生修改保留。", "formal_original_execution_stopped_or_unknown": "原执行已停止或状态待核，不能自动推进。", "formal_next_verifier_preparation_requires_original_inspection": "新候选的原验证准备需要检查，不会重新执行已有目录。", "formal_original_next_verifier_unknown": "尚未核清新候选原容器的结束状态，不会补造验证结果。"})[value]||readableReason(value);
const formalProjects=new Map();
const eagerSuccessor=(entry,request)=>entry.requests.find(n=>!n.candidateMaterialOnly&&n.previousOperation===request.operation);
const verifierCloseout=(entry,request,explicit=false)=>entry.requests.some(n=>n.candidateMaterialOnly&&n.previousOperation===request.operation&&(n.phase==='closed_unstarted'?(!explicit||!n.candidateMaterialChanged):n.candidateCancelling));
const formalProject=()=>gh.account&&gh.selected?gh.account.id+':'+gh.selected.id:'local';
function formalData(){const id=formalProject();if(!formalProjects.has(id))formalProjects.set(id,{loaded:false,loading:false,pending:false,entries:[],error:null});return formalProjects.get(id);}
async function loadFormalReviews(afterAction=false){
  const project=formalProject(),data=formalData();
  if(data.loading){
    if(afterAction===true)data.reloadRequested=true;
    return data.refresh;
  }
  data.loading=true;
  data.refresh=(async()=>{
    try{
      do{
        data.reloadRequested=false;
        try{
          const value=await api('/api/formal-review');
          if(project===formalProject()&&!data.reloadRequested)Object.assign(data,value,{loaded:true,error:null});
        }catch(error){
          if(!data.reloadRequested){data.loaded=true;data.error=formalReason(error.message);}
        }
      }while(data.reloadRequested&&project===formalProject());
    }finally{data.loading=false;if(project===formalProject())render();}
    if(project===formalProject()&&data.entries.some(e=>e.requests.some(r=>r.controllerActive||
        r.phase==='awaiting_publication'&&!r.stopped&&!r.automaticContinuation?.exhausted&&!eagerSuccessor(e,r)&&!verifierCloseout(e,r))))
      setTimeout(()=>{if(project===formalProject())void loadFormalReviews();},1500);
  })();
  return data.refresh;
}
async function formalAction(entry,action,body){const result=await workspaceFetch('/api/formal-review/'+encodeURIComponent(entry)+'/'+action,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'}),value=await result.json();if(!result.ok)throw new Error(value.error||'formal_review_unavailable');return value;}
async function formalWork(entry,action,operation,expectedProject=formalProject(),options){if(expectedProject!==formalProject())return;const project=formalProject(),data=formalData();const stopping=action==='stop';
  const stops=data.stops??=new Set();
  if(stopping?stops.has(operation):data.pending)return;
  if(stopping)stops.add(operation);else data.pending=true;
  data.error=null;render();let failure=null;try{if(action==='prepare'){const s=await formalAction(entry,'prepare',{requestId:crypto.randomUUID(),...(options?{expectedCandidate:options.candidate,projectWorkId:options.projectWorkId}:{})});if(project!==formalProject())return;await formalAction(entry,'start',{operation:s.operation});}else await formalAction(entry,action,action==='check'?{}:action==='replace-ended'?{operation,round:options}:action==='command-decision'?{operation,...options}:{operation});}catch(error){failure=formalReason(error.message);}finally{if(stopping)stops.delete(operation);else data.pending=false;if(project===formalProject()){await loadFormalReviews(true);if(project===formalProject()&&failure){data.error=failure;render();}}}}
function formalStageText(stage,showQuestions){
  const raw=stage.result,report=raw?.report&&typeof raw.report==='object'?raw.report:raw;
  if(stage.rejectedPrimaryReport)return ['OpenAI · '+stage.key,formalReason('formal_primary_response_format_invalid'),stage.rejectedPrimaryReport].join('\n');
  if(stage.rejectedAgyReport)return ['Google · '+stage.key,formalReason('formal_agy_response_format_invalid'),stage.rejectedAgyReport].join('\n');
  if(stage.refusal)return [stage.role+' · '+stage.key,formalReason(stage.refusal.reason),
    stage.refusal.provider+' · '+stage.refusal.model,stage.refusal.message].join('\n');
  const text=[(stage.proof?.native?.role==='formal_peer'?'OpenAI 第二席 · 临时应急 · 同公司不同提示':stage.proof?.native?.company||stage.role)+' · '+stage.key,
    report?.items?.map(item=>[item.id+' · '+(item.independent?'可独立修复':'暂缓'),item.basis,...item.evidence].join('\n')).join('\n\n')||
    report?.report||raw?.finalText||'尚无可核对的完整结果'];
  if(report?.findings?.length)text.push(report.findings.map(f=>'P'+f.priority+' · '+f.id+'\n'+f.description+'\n'+f.evidence.join('\n')).join('\n\n'));
  if(report?.coverageGaps?.length)text.push('待补证据\n'+report.coverageGaps.join('\n'));
  if(showQuestions&&report?.ownerQuestions?.length)text.push('审核者提出的本人问题\n'+report.ownerQuestions.join('\n'));
  return text.join('\n');
}
async function formalReport(entry,operation,expectedProject=formalProject()){if(expectedProject!==formalProject())return;const nonce=++reportNonce,project=formalProject();$('report-title').textContent='正式 PR 审核 · 完整原报告';$('report-meta').textContent='核对本轮候选与角色原件…';$('report-body').textContent='';$('report-original').hidden=true;showWorkbenchReport();try{const r=await api('/api/formal-review-report/'+encodeURIComponent(entry)+'/'+encodeURIComponent(operation));if(nonce!==reportNonce||project!==formalProject())return;const material=formalMaterialLabel(r.materialStatus);$('report-meta').textContent='PR #'+r.candidate.pr+' · H '+r.candidate.H+' · B '+r.candidate.B+' · '+r.candidate.target+' · '+(material?material+' · 原结论 '+(r.result?.recordedStatus??r.phase):r.projectCriteriaStatus==='historical'?'历史判据 · 原结论 '+r.phase:r.projectCriteriaStatus==='unknown'?'判据适用性待核 · 原结论 '+r.phase:r.phase)+(r.formalPeer?' · '+r.formalPeer.label+' · '+r.formalPeer.model+(r.formalPeer.effort?' / '+r.formalPeer.effort:'')+' · 无跨公司发布资格':'')+(r.executionKind==='fixture'?' · 明确协议样例':'')+'。正式 PASS 仍不授予合并或本人接受。';$('report-body').textContent=r.phase==='closed_unstarted'?(r.candidateMaterialOnly?'已核实原验证未启动并结清。':'已核实未派发并结清。')+'原请求仍可核对。\n'+formalReason(r.result?.reason):r.fullStages.map(stage=>formalStageText(stage,r.phase!=='owner_decision')).join('\n\n────────\n\n');if(r.result?.reason&&(r.result.recordedStatus==='pass'||['formal_read_only_repair_unavailable','formal_review_capture_budget','formal_review_capture_retention_limit','formal_material_page_budget','formal_original_native_turn_interrupted','formal_original_native_input_unsent','formal_second_seat_input_unsent','formal_original_source_interrupted','formal_agy_permission_interrupted','formal_agy_prompt_interrupted','formal_agy_response_format_invalid','formal_agy_response_missing','native_model_cyber_policy_refused','native_model_refused'].includes(r.result.reason)))$('report-body').textContent+='\n\n'+formalReason(r.result.reason);if(r.phase==='owner_decision'){
  const round=r.result?.reviewKey?.split('/')[0],peerName=formalPeerName(r);
  const reports=[['OpenAI',r.result?.review],[peerName,r.result?.peerReview]];
  if(round)for(const stage of r.fullStages){
    if(!stage.key.startsWith(round+'/'))continue;
    if(stage.role==='reviewer')reports.push(['OpenAI',stage.result]);
    if(stage.role==='verifier_impact')reports.push([peerName,stage.result?.report]);
  }
  const questions=[...new Set(reports.flatMap(([company,report])=>
    (report?.ownerQuestions||[]).map(question=>company+' · '+question)))];
  $('report-body').textContent+='\n\n需要本人决定\n'+(questions.join('\n')||'原报告未单列问题，请查看上方报告。')
    +'\n请沿 '+r.material.issue.url+' 记录问题、影响范围和答复理由。';
}if(r.result?.preservedRepair)$('report-body').textContent+='\n\n原修复改动已保留，尚未作为验证通过的提交。\n'+r.result.preservedRepair.changedPaths.join('\n');
if(r.result?.fix)$('report-body').textContent+='\n\n修复记录\n'+JSON.stringify(r.result.fix,null,2);$('report-raw').textContent=JSON.stringify(r,null,2);document.querySelector('#report-original summary').textContent='核对完整结果、固定材料与会话绑定';$('report-original').hidden=false;}catch(error){if(nonce===reportNonce)$('report-body').textContent=formalReason(error.message);}}
function formalReviewPanel(source,work){const project=formalProject(),panel=el('section',null,'formal-review-panel'),data=formalData();if(!data.loaded){if(!data.loading)queueMicrotask(loadFormalReviews);return panel;}if(!data.available)return panel;const entries=data.entries.filter(e=>e.source===source&&(!work||e.id===work.entry));if(!entries.length)return panel;panel.append(el('h3','正式 PR 审核'));if(data.error)panel.append(el('p',data.error,'github-error'));for(const entry of entries){
  if(entry.problem){panel.append(el('p',formalReason(entry.problem),'github-error'));continue;}
  panel.append(el('p',entry.nextFormalPeer?entry.nextFormalPeer.label+' · '+entry.nextFormalPeer.company+' 第二席 · '+entry.nextFormalPeer.model+(entry.nextFormalPeer.effort?' / '+entry.nextFormalPeer.effort:'')+'。两席各自在原会话完整审核与交流。':entry.workflowContract==='coding-loop-v2'?'两席分别完整审核同一候选，随后在各自原会话交换。跨公司第二席可使用 Antigravity 或 Kimi。确证需要修复时由原 OpenAI 会话继续。':work?.workflowRevision?'按本工作固定的版本 '+work.workflowRevision.slice(0,7)+' 发起两席审核。实际席位见审核记录。':'沿原 Codex 审核和事实、影响核实流程处理本配置。','small'));
  if(entry.blockedReviewMode)panel.append(el('p','新审核暂不能启动。当前第二席无法确认能落实项目'+
    (entry.blockedReviewMode==='read-only'?'只读':'工作区写入')+'限制。已开启的审核仍沿用原配置。','github-error'));
  const sameTarget=r=>!work||(r.candidate.repository?.toLowerCase()===work.candidate.repository?.toLowerCase()&&r.candidate.target===work.candidate.target);
  const sameCandidate=r=>!!work&&sameTarget(r)&&['H','B','pr'].every(key=>r.candidate[key]===work.candidate[key]);
  const matches=r=>!work||sameCandidate(r)&&r.criteriaSha256===work.criteriaSha256;
  const holdsCurrentTarget=r=>r.holdsTarget&&sameTarget(r);
  const open=r=>!r.candidateMaterialOnly&&!r.stopped&&!['pass','needs_evidence','owner_decision','closed_unstarted','fix_validation_failed'].includes(r.phase);
  const requests=entry.requests.filter(r=>matches(r)||sameCandidate(r)||r.holdsTarget||r.phase==='closed_unstarted').map(r=>({r,owner:entry}));
  if(work&&entry.queue)for(const other of data.entries)if(other.id!==entry.id&&other.queue===entry.queue)for(const r of other.requests)
    if(holdsCurrentTarget(r))requests.push({r,owner:other});
  const start=el('button','启动正式审核');
  start.disabled=!!entry.blockedReviewMode||data.pending||requests.some(({r,owner})=>holdsCurrentTarget(r)||matches(r)&&open(r)&&!eagerSuccessor(owner,r)&&!verifierCloseout(owner,r));
  start.onclick=()=>formalWork(entry.id,'prepare',undefined,project,work);panel.append(start);
  const formalPass=({r,owner})=>owner===entry&&matches(r)&&r.phase==='pass'&&!r.stopped&&!r.formalPeer&&
    r.projectCriteriaStatus!=='historical'&&r.projectCriteriaStatus!=='unknown';
  if(requests.some(original=>formalPass(original)&&original.r.materialStatus==='historical')&&
    !requests.some(original=>formalPass(original)&&original.r.materialStatus==='current'))
    panel.append(el('p','当前材料待适用的正式审核。','small'));
  for(const {r,owner} of requests){
    const material=formalMaterialLabel(r.materialStatus);
    const historical=owner!==entry||!matches(r)||r.projectCriteriaStatus==='historical'||r.projectCriteriaStatus==='unknown'||!!material;
    const successor=eagerSuccessor(owner,r),verifierClosed=verifierCloseout(owner,r,true);
    const labels={pass:material?(r.formalPeer?'原结论 应急双席 PASS':'原结论 PASS'):r.formalPeer?'应急双席 PASS':'正式 PASS',needs_evidence:'待补充具体证据',owner_decision:'需要业务决定',awaiting_publication:'本地修复完成，待发布与新候选材料',waiting:'沿原执行核对，不能盲目重发',closed_unstarted:'已核实未派发并结清',
      fix_validation_failed:'登记验证失败，原修复已结清',workspace_release_pending:'原终态已保存，写入占用待结清'};
    const nativeCloseout=r.phase==='needs_evidence'&&!r.holdsTarget&&
      (['formal_primary_response_format_invalid','formal_agy_response_format_invalid','formal_agy_response_missing'].includes(r.detail?.reason)?'原报告格式异常已结清':['native_model_cyber_policy_refused','native_model_refused'].includes(r.detail?.reason)?'原审查拒绝已结清':['formal_original_native_turn_interrupted','formal_original_native_input_unsent','formal_second_seat_input_unsent','formal_original_source_interrupted','formal_agy_permission_interrupted','formal_agy_prompt_interrupted'].includes(r.detail?.reason)?'原审查中断已结清':null);
    const phase=nativeCloseout||(r.phase==='closed_unstarted'?labels.closed_unstarted:r.candidateCancelling?'新候选验证正在核对原资源':r.stopped?'已请求停止':r.controllerActive?'正在处理':successor?'已发布，已进入第 '+successor.round+' 轮':r.candidateMaterialOnly?'新候选验证待核对':labels[r.phase]||r.phase);
    const {pr,H,B,target}=r.candidate;
    const coordinates=[pr&&'PR #'+pr,'H '+H.slice(0,12),B&&'B '+B.slice(0,12),target].filter(Boolean).join(' · ');
    const reason=r.phase==='pass'?null:r.detail?.reason;
    const prefix=material?material+' · ':r.projectCriteriaStatus==='unknown'?'判据待核 · ':historical?'历史候选 · ':'';
    const row=append(el('div',null,'report-row'),append(el('div'),el('strong',prefix+'第 '+r.round+' 轮 · '+phase+(r.formalPeer?' · '+r.formalPeer.label:r.formalPeerCompany?' · '+r.formalPeerCompany:'')),
      el('p',coordinates+(r.holdsTarget?' · 占用该目标分支':'')+(r.executionKind==='fixture'?' · 明确模型协议样例':'')+(reason?' · '+formalReason(reason):'')+
        (r.detail?.closeoutReason?' · '+formalReason(r.detail.closeoutReason):''),'small')));
    if(r.canResumeReviewPage&&r.stages?.at(-1)?.key?.endsWith('/repair-scope'))
      row.append(el('p','修复范围请求尚未发出。请先核对原审查会话的占用状态。只有确认前次没有发送新任务且原线程可接续时才会继续。','small'));
    if(r.existingCreditUse==='through-first-tested-fix')row.append(el('p','本人已确认关闭自动购买。仅本轮审核至首个受测修复候选可用原账号已有点数，无法单独限制本任务用量。停止后不再派发。','small'));
    if(r.reviewExecution)row.append(el('p','本轮首席启动时的设置 · '+({inherit:'沿用原生配置','read-only':'只读','workspace-write':'工作区写入'}[r.reviewExecution]),'small'));
    const command=r.nativeCommand;
    if(command&&r.controllerActive&&!r.stopped){
      const seat=command.seat==='correctness'?'首席':'第二席';
      const prompt=append(el('div'),el('strong',(command.provider??'Antigravity')+' '+seat+'正等待这条命令的许可'),
        el('pre',command.command),el('p',command.cwd,'small'));
      const decisions=command.allowOnce?[['允许此命令一次','accept'],['拒绝此命令','decline']]:[['拒绝此命令','decline']];
      for(const [label,decision] of decisions){
        const button=el('button',label,'outline');button.disabled=data.pending;
        button.onclick=()=>formalWork(owner.id,'command-decision',r.operation,project,{sha256:command.sha256,decision});
        prompt.append(button);
      }
      row.append(prompt);
    }
    const actions=el('div',null,'actions'),report=el('button','查看完整原报告','outline');
    report.onclick=()=>formalReport(owner.id,r.operation,project);actions.append(report);
    if(r.canCloseUnstarted&&(r.candidateMaterialOnly||historical||r.phase==='waiting'||r.stopped||r.legacyWorkTestMissing)){
      const close=el('button',r.candidateMaterialOnly?'核实并结清未启动的过期验证':r.legacyWorkTestMissing?'核实并结清缺少普通测试的未派发审核':'核实并结清未派发的过期审核','outline');
      close.disabled=data.pending;close.onclick=()=>formalWork(owner.id,'close-unstarted',r.operation,project);actions.append(close);
    }
  if(r.workflowRevision&&!r.candidateMaterialOnly){
    const peer=formalPeerName(r);
    const labels={'correctness-initial':'OpenAI 初审','impact-initial':peer+' 初审','correctness-exchange':'OpenAI 交流','impact-exchange':peer+' 交流','fix':'原 OpenAI 会话修复'};
    const list=el('ul',null,'small');
    for(const stage of r.stages??[]){
      const phase=stage.key.split('/').at(-1),number=phase.match(/^(fact|impact)-(\d)$/);
      const name=labels[phase]||(number?(number[1]==='fact'?'OpenAI':peer)+' 核实第 '+number[2]+' 轮':phase);
      const ended=r.holdsTarget===false&&!r.controllerActive||r.executionRound&&stage.key.split('/')[0]!=='round-'+r.executionRound;
      const status=stage.returned?'原报告已记录':nativeCloseout?
        (stage.dispatched?'本轮已结清，未取得有效结果':'本轮已结清，未派发'):
        ended?(stage.dispatched?'本轮已结束，未取得完整报告':'本轮已结束，未派发'):
        (stage.dispatched?'已派发，等待完整结果':'等待派发');
      list.append(el('li',name+' · '+status));
    }
    if(list.children.length)row.firstChild.append(list);
  }
  if(r.workflowRevision&&!r.candidateMaterialOnly&&r.phase==='waiting'&&!r.controllerActive&&!r.ownsOriginalSessions&&!r.stopped&&['formal_original_reviewer_context_not_owned','formal_original_impact_context_not_owned','formal_original_impact_capture_unbound'].includes(r.detail?.reason)){
    const replace=el('button','核清已结束会话并准备新一轮','outline');
    replace.disabled=data.pending;replace.onclick=()=>formalWork(owner.id,'replace-ended',r.operation,project,r.executionRound);actions.append(replace);
  }
  if(r.canOpenVerifiedRepair&&!r.controllerActive&&!r.stopped){
    const repair=el('button','核对原会话并修复已确认的问题','outline');
    repair.disabled=data.pending;
    repair.onclick=()=>formalWork(owner.id,'repair-confirmed',r.operation,project);
    actions.append(repair,el('p','仅处理两席一致确认，而且不依赖缺失证据的问题。未解决的事项继续阻止通过、接收和发布。','small'));
  }
  if(r.result?.repairScope)actions.append(el('p','本轮只作本地修复。已选 '+r.result.repairScope.selected.length+' 项，仍保留 '+r.result.repairScope.withheld.length+' 项待核。'+(r.result.testsPassed===true?'登记测试通过。':r.result.testsPassed===false?'登记测试失败。':'')+'接收和发布仍暂停。','small'));
  if(!r.controllerActive&&r.canResumePreparedTest){
    const run=el('button','核对原修复并继续尚未启动的登记测试','outline');
    run.disabled=data.pending;run.onclick=()=>formalWork(owner.id,'resume-prepared-test',r.operation,project);
    actions.append(run);
  }
  if(!r.controllerActive&&!r.canResumePreparedTest&&(r.canCloseEndedFix||r.canCloseExpiredDual||r.canCloseUnsentPeer||r.canCloseSourceInterruptedReview||r.canCheckInterruptedReview||r.canCheckRefusedReview||open(r)&&r.phase!=='awaiting_publication'&&!['native_model_cyber_policy_refused','native_model_refused'].includes(r.detail?.reason))){const resume=el('button',r.canResumeInterruptedFix?'核对原修改并继续同一修复':r.canResumeReviewPage?(r.stages?.at(-1)?.key?.endsWith('/repair-scope')?'核对原线程占用并继续修复范围判断':r.stages?.at(-1)?.key?.includes('/impact-material-')?'核对许可终态并继续第二席补读':['fresh_provider_owner_observation_required','fresh_exact_owner_source_required'].includes(r.detail?.reason)?(r.stages?.length===1?'重新核对委托并继续原初审':'重新核对委托并继续原审核意见核实'):r.detail?.reason==='executor_output_limit'?'核对原会话并继续中断的意见交换':r.detail?.reason==='executor_wait_timeout'?'核对委托和原会话，继续本次未完成的审核':r.detail?.reason==='formal_controller_closing'?'核对原回合并继续中断的补读':'核对两席原会话并继续未发的补读'):r.canCloseEndedFix?'核对并结清原修复占用':r.canCloseExpiredDual?'核对并结清到期审核':r.canCloseUnsentPeer?'核对第二席未派发并结清':r.canCloseSourceInterruptedReview?'核对来源中断并结清':r.canCheckInterruptedReview?'核对原审查中断并结清':r.canCheckRefusedReview?'核对原审查拒绝并结清':'核对并继续原执行','outline');resume.disabled=data.pending;resume.onclick=()=>formalWork(owner.id,'start',r.operation,project);actions.append(resume);}if(!successor&&open(r)){const stop=el('button','停止后续动作','outline');stop.disabled=!!data.stops?.has(r.operation);stop.onclick=()=>formalWork(owner.id,'stop',r.operation,project);actions.append(stop);}if(r.phase==='awaiting_publication'&&!r.stopped&&!successor&&!verifierClosed){if(r.automaticContinuation?.exhausted)row.append(el('p','自动核对已达 '+r.automaticContinuation.limit+' 次，可点击下方按钮手动核对已发布的新候选。','small'));const check=el('button','核对已发布的新候选','outline');check.disabled=data.pending;check.onclick=()=>formalWork(owner.id,'check',undefined,project);actions.append(check);}row.append(actions);panel.append(row);}}const refresh=el('button','刷新正式审核记录','outline');refresh.disabled=data.loading;refresh.onclick=loadFormalReviews;panel.append(refresh);return panel;}
