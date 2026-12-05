'use strict';
function taskSourceLabel(t) { if(t.candidate.kind !== 'development-task')return 'PR #' + t.candidate.pr;const links=(t.developmentTask?.candidateLinks||[]).filter(l=>l.current);return links.length===1?'开发任务 · PR #'+links[0].pr:links.length>1?'开发任务 · 多个候选待选择':'开发任务 · 尚无当前 PR 关联'; }
const key = location.hash.slice(1);
const $ = id => document.getElementById(id);
let state = null, view = 'overview', selected = null, reportNonce = 0,controlRefresh=null;
let entryInfo=null,githubDetailEpoch=null,entryLoading=false;
let githubRepositorySequence=0;
const gh={account:null,projects:[],page:0,nextCursor:null,hasNext:false,loading:false,error:null,checkedAt:null,filter:'',selected:null,epoch:0,listRequest:0,issues:null,pulls:null};
const pendingControls=new Set();
const pendingScopeControls=new Set();
const pendingOutcomes=new Set(),outcomeDrafts=new Map(),outcomeComments=new Map();
const ownerDrafts=new Map(),ownerSources=new Map(),pendingOwner=new Set();
const pendingOrganization=new Set();
const pendingFollowups=new Set(),followupDrafts=new Map(),followupGrants=new Map();
const pendingOverall=new Set();
const pendingReturnWork=new Set();
const outcomeLabels={accepted:'接受成果',rejected:'退回处理',needs_evidence:'补充证据',stopped:'停止后续投入'};
const taskControlPhases={not_registered:'尚未登记',queued:'已登记，待处理',prepared:'已准备，待发送',waiting:'等待前置',active_or_unknown:'正在执行或状态待核',unresolved:'原结果待恢复',returned:'完整回复已保存',cancelled:'未发送请求已撤回',interrupted:'已观察到中断，原请求未完成',interrupted_closed:'中断结果已保留，原请求已结束'};
const readableReason=value=>({owner_feedback_original_pending_or_unknown:'原负责人 A 的工作或资源结果尚未安全结束；问题已收件，尚未交给 A。',owner_contact_current_proof_required:'原工作已结束，继续原联系时核对当前提交，再交给 A 回答。',owner_contact_cancelled:'这次联系已撤回；已有问题和答复原件保留。',owner_feedback_source_no_longer_current:'A 的提交或文件已变化，旧答复保留，不能作为当前接口确认继续使用。',owner_feedback_adopted_requirement_changed:'已采用的需求已变化，旧联系保留，等待核对当前需求。',owner_feedback_original_result_superseded:'原负责人已有后续工作，旧目标不能自动替换成最新结果。',owner_feedback_index_changed:'原工作区暂存内容已变化，尚未确认当前可用提交。',owner_contact_implementation_consumer_required:'此入口尚未连接原 Issue 实施负责人，未启动替代角色。',owner_contact_not_registered:'原问题尚未登记等待交付。',claude_authentication_failed:'Claude 服务端未接受已有登录。原请求保留，请刷新同一 CLI 的登录；不会自动重发。',claude_access_denied:'Claude 服务端拒绝这次访问；原请求保留。',claude_rate_limit_or_capacity:'Claude 当前限额或服务容量不足；没有切换计费或重发。',claude_api_error:'Claude 本次请求失败，尚无完整结果；原件保留。',workbench_project_sources_changed:'本项目的任务归属已变化，请保留原记录并重新打开入口。',workbench_project_sources_unknown:'本项目部分任务归属尚未核清，暂未执行这次操作。',secretary_runtime_or_billing_changed:'本次登记使用的程序或费用依据已变化，原请求尚未发送。可核查未发送并关闭，再提交新请求；原选择不会被替换。',secretary_question_id_changed:'原问题或登记文件不一致，不能覆盖原请求。请核对已有记录。',secretary_registration_incomplete:'原登记材料不完整，保留现场等待核对。',task_choice_option_not_allowed:'原A选择了未登记的联系，未启动其他角色；原回复保留。',task_choice_request_invalid:'原联系请求与固定范围不匹配，未按报告扩大执行。',task_choice_request_not_structured:'原A的联系请求格式尚未核实，原回答保留，未继续派发。',task_choice_original_request_changed:'原联系输入已变化，不能用同一请求替换原任务。',original_task_result_or_resources_unresolved:'原任务回答或资源结果仍待核实。',original_contact_result_or_resources_unresolved:'所选角色的原回答或资源结果仍待核实。',original_return_result_or_resources_unresolved:'返回原A的综合结果或资源结果仍待核实。',task_control_server_closing:'入口已关闭，不再启动后续角色。',baseline_contents_invalid:'请完整填写三类基线原文，每类不超过6000字。',baseline_not_selected:'这份基线不属于当前选定范围。',overall_workbench_request_is_fixed:'此请求已绑定原基线和材料，不能换成另一份输入。',overall_workbench_history_limit:'原任务已达到64条不同复盘准备记录；已有记录继续保留，同材料可查回。',overall_original_pending_or_unknown:'原复盘已经发送或仍待核实；先查回原运行，不能另起替代任务。',overall_prepared_file_changed:'已固定的复盘输入文件发生变化，原记录保留，等待核清。',owner_authority_not_enabled:'该原任务尚未配置可独立核对的本人来源。已有任务与报告可查；需要本人来源的采用、委托和执行确认尚未开放。',delivery_execution_no_registered_run_to_close:'这只是已保存的验证提案，原验证器尚未登记运行；没有可关闭的原运行，也未记作已撤回。',delivery_workbench_execution_history_limit:'本批已达到64条执行准备历史；此次未新增，原记录及运行仍保留。',delivery_preparation_batch_limit:'该成员已有8个当前成果批次；此次未新增，已有批次仍可查回和明确修订。',delivery_execution_current_material_required:'当前批次或证据已变化，请保留草稿并核对新的准确材料。',delivery_execution_profile_no_longer_selected:'此原能力已不在当前受信配置中；可以查回原记录，不能据旧配置发起新输入。',verified_owner_decision_missing:'这份准确动作尚未核到本人来源，未启动执行。',delivery_validation_authority_binding_mismatch:'原验证授权不匹配准确候选或测试动作。',delivery_preparation_history_limit:'本入口已达到64条所选历史的容量；此次未新增，已有成果和原决定仍可查回。',delivery_preparation_current_adoption_required:'目标采用与所选任务范围不一致，先核原目标和任务后续。',delivery_preparation_source_not_selected:'该来源不在本入口已选任务内。',delivery_preparation_member_not_selected:'成员不在已选任务及其原记录后续工作中。',delivery_member_current_material_mismatch:'成员材料已经变化，草稿保留；核当前候选后重新准备。',delivery_previous_version_changed:'这批成果已有新版本，旧草稿不能覆盖后来版本。',delivery_preparation_form_invalid:'成果草稿字段不完整或含不受支持的内容。',task_scope_original_work_not_ended:'原负责人仍有未完成或状态未核清的工作；先核原运行，或撤回已确认未发送的请求。',task_scope_original_operation_not_ended:'原任务还有未结束的操作，后续工作等待核清。',task_scope_original_source_changed:'原任务材料已改变，请重新核对当前材料后准备。',task_scope_new_adopted_scope_required:'需要与本次后续工作匹配的当前新目标采用记录。',task_scope_task_not_selected:'这项工作不在本入口的已选任务及其明确后续工作内。',task_scope_workbench_closing:'入口正在关闭，未登记新的执行。',owner_control_revision_changed:'此停止或恢复项已被其他操作更新，请刷新后重新准备准确请求。',fresh_original_held_resource_claim_required:'原资源当前未确认占用。先查回原申请；供应方明确拒绝时，可按原 ID 显式重试。',native_resume_scope_or_capture_changed:'原会话的范围或捕获引用不再匹配，本次未改用新会话。',native_resume_original_resources_unsettled:'原运行的资源结果仍待核实，暂不开始新输入。',native_resume_history_changed_or_active:'原生会话历史变化或仍在运行，不能据旧记录续接。',native_resume_original_process_or_binding_changed:'原进程或原会话绑定尚未核清，不能续接。',overall_native_execution_started_or_unknown:'已有模型输入或原捕获尚未核清，不能按未发送任务关闭。',overall_native_process_active_or_unknown:'原执行进程仍在运行或状态未知，先查原运行。',overall_exact_resource_set_required:'复盘的资源引用与原授权不一致，修正配置后可继续原请求。',overall_original_action_is_fixed:'该授权已绑定原复盘请求，不能换成另一份计划。',overall_selected_plan_changed:'启动时选定的复盘清单已变化，本次没有改用新清单。',coordination_exact_previous_revision_required:'组织安排已被另一入口更新，请刷新后核对。',coordination_task_candidate_or_material_changed:'任务候选或材料已更新，需要按当前证据重新登记安排。',local_scope_control_revision_changed:'控制状态已被其它入口更新，请核对刷新后的修订。',local_scope_control_scope_changed:'范围定义已改变，旧配置不能继续操作。',local_scope_control_adopted_version_changed:'本人已采用新的范围版本，旧范围记录不能继续操作。',verified_owner_stop_requires_verified_resume:'这是已验证的本人停止，必须按原来源恢复。',new_investment_stopped:'本范围已停止新增投入。',owner_action_stopped:'原本人控制已停止该动作。',task_controller_history_bound:'原诊断历史已达到上限，需保留历史后由负责人处理。',task_execution_incomplete:'原执行未取得完整结果，请核对原运行。',task_prepared_file_changed:'已准备的输入文件发生变化，原请求保留并等待核实。',task_or_candidate_packet_changed:'任务、候选或观察方式已更新，这条关联仅作历史保留。',task_link_staged_selected_changes:'选定文件的暂存内容已变化。',task_link_selected_mode_changed:'选定文件的所有者执行位已变化。',task_control_candidate_changed:'任务材料已变化，请核对后更新联系请求。',task_original_execution_active_or_unknown:'原执行已开始或尚未查清，不能当作未发送请求撤回。',task_original_resource_investment_must_be_resolved:'原资源投入仍须核实，不能直接撤回。',task_request_not_queued:'请求尚未登记，没有可撤回的待办。',task_request_cancelled:'该请求已撤回，原记录保留。',task_original_responsibility_pending:'原负责人还有未完成或未知的执行，后续请求等待。'}[value]||value);
const stages = { local_inspection_pending: ['本地材料待核', 'wait'], not_dispatched: ['尚未派发接收', 'neutral'], preparing: ['接收准备中', 'wait'], submitted_or_unknown: ['已登记发送，结果待核', 'wait'], historical_result: ['历史判断，当前不适用', 'neutral'], returned: ['报告已返回', ''], returned_invalid: ['执行已结束，判断无效', 'wait'], closed_unresolved: ['原结果未解决', 'wait'] };
const verdicts = { ACCEPT_WITHIN_SCOPE: '限定范围内接受', RETURN_FOR_WORK: '退回处理', INSUFFICIENT_EVIDENCE: '证据不足', INVALID_RESULT: '原输出无效，未形成接收判断' };
const eventNames = { receiver_reserved: '接收准备已登记', receiver_dispatch_registered: '原发送已登记', receiver_judgment_recorded: '完整接收判断已保存', receiver_closed_unresolved: '原操作保留未解决结果', receiver_invalid_result_recorded: '原执行已结束，完整输出无效', receiver_correction_registered: '一次有界结果纠正已登记', pair_registered: '两个任务与阶段安排已固定', pair_independent_inspection: '下游已核对独立本地材料', pair_shared_waiting: '共享接收等待上游判断', pair_shared_consumed: '下游已返回上游结果的消费引用' };
function el(tag, value, className) { const n = document.createElement(tag); if (value !== undefined && value !== null) n.textContent = String(value); if (className) n.className = className; return n; }
function append(parent, ...nodes) { nodes.filter(Boolean).forEach(n => parent.append(n)); return parent; }
function pill(text, kind = '') { return el('span', text, 'pill ' + kind); }
function subjectText(subject) { return '组合：' + subject.members.map(m => 'PR #' + m.candidate.pr + '@' + m.candidate.H.slice(0, 8)).join(' → '); }
function date(value) { if (!value || Number.isNaN(Date.parse(value))) return '未登记'; return new Date(value).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }); }
function statusOf(task) {
  if (!task.available) return ['来源无法读取', 'problem'];
  if (task.observationConflict) return ['材料观察有冲突', 'wait'];
  if (task.compositionCurrent === false) return ['组合成员状态待核实', 'wait'];
  if((task.collaboration?.messages||[]).some(r=>!r.available))return ['协作原件待核','wait'];
  const closed=new Set((task.developmentTask?.inbox||[]).filter(r=>r.phase==='interrupted_closed').map(r=>r.run));
  const runs=(task.collaboration?.messages||[]).filter(r=>r.available&&r.current&&r.messages.length>0&&!closed.has(r.run));
  if(runs.some(r=>r.messages.some(m=>m.sendRegistered&&m.state!=='Reply')))return ['协作已投入，结果待核','wait'];
  if(runs.some(r=>r.messages.some(m=>m.state!=='Reply'&&!m.continuedIn)))return ['协作仍有待发送消息','wait'];
  if(runs.some(r=>r.resourcesSettled===false))return ['报告已返回，结算待核','wait'];
  const inboxPending=(task.developmentTask?.inbox||[]).filter(r=>!['returned','cancelled','interrupted_closed'].includes(r.phase));
  if(inboxPending.some(r=>['active_or_unknown','unresolved'].includes(r.phase)))return ['负责人原执行待核','wait'];
  if(inboxPending.length)return ['负责人待办尚未完成','wait'];
  if(runs.length)return ['协作报告已返回',''];
  const o = task.operations.filter(o => o.currentPacket).at(-1);
  if (!o) return ['尚未派发接收', 'neutral'];
  if (o.stage === 'returned') return [verdicts[o.judgment?.verdict] || '未知判断', o.judgment?.verdict === 'ACCEPT_WITHIN_SCOPE' ? '' : 'wait'];
  return stages[o.stage] || ['阶段待核', 'wait'];
}
// A page owns its project context; another tab or a late reply cannot replace
// it. Original requests keep their own scope even when the user switches away.
async function workspaceFetch(path,options={}){
  if(!entryInfo?.githubProjects||path==='/api/entry')return fetch(path,options);
  const project=gh.selected,account=gh.account,epoch=gh.epoch;
  if(!project||!account)throw new Error('github_project_not_selected');
  const current=()=>epoch===gh.epoch&&gh.selected?.id===project.id&&gh.account?.id===account.id;
  const check=()=>{if(!current())throw new Error('workbench_project_changed');};
  const response=await fetch(path,{...options,headers:{...options.headers,'X-Tongxu-Project':String(project.id),'X-Tongxu-Account':String(account.id)}});check();
  return {ok:response.ok,status:response.status,json:async()=>{const value=await response.json();check();if(!response.ok&&handleGithubError(new Error(value.error||'')))render();return value;},blob:async()=>{const value=await response.blob();check();return value;}};
}
async function api(path) {
  const response = await workspaceFetch(path, { headers: { Authorization: 'Bearer ' + key }, cache: 'no-store' });
  if (!response.ok) { const e = await response.json().catch(() => ({})); throw new Error(e.error || '读取失败'); }
  return response.json();
}
function projectNotifier(){const epoch=gh.epoch;return text=>{if(!entryInfo?.githubProjects||gh.epoch===epoch)notice(text);};}
function notice(text) { if(text.includes('workbench_project_changed'))return;$('notice').textContent = text; $('notice').hidden = !text; }
async function taskControl(id,action){
  const notify=projectNotifier();
  if(pendingControls.has(id))return;pendingControls.add(id);render();
  try{const response=await workspaceFetch('/api/task-control/'+encodeURIComponent(id)+'/'+action,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:'{}',cache:'no-store'}),result=await response.json();if(!response.ok){const message=readableReason(result.error||'操作未完成')+(result.diagnosticRecorded===false?' 本次诊断未保存：'+readableReason(result.diagnosticError)+'；历史记录不代表这次返回。':'');await refresh();throw new Error(message);}await refresh();notify(action==='start'?'已核对原请求；登记、实际送达和完整回复请以下方原记录为准。':action==='close-interrupted'?'原中断结果已保留；后续请求可由原负责人按原授权继续，当前请求仍未完成。':'未发送待办已撤回。原记录保留；这不表示终止了已执行进程。');}
  catch(e){notify('操作未完成：'+readableReason(e.message));}
  finally{pendingControls.delete(id);render();}
}
function contactControls(t){
  const list=(state.taskControls||[]).filter(c=>c.source===t.id);if(!list.length)return null;const investmentStopped=t.controls.some(c=>c.kind==='investment'&&c.stopped);const panel=el('section',null,'note-card');append(panel,el('h3','联系任务负责人'),el('p','只发送启动时已固定的联系材料。沿用原负责人待办、工具限制与授权；关闭页面不会停止已发出的任务。','small'));
  if(investmentStopped)panel.append(el('p','本范围已停止新增投入；恢复并满足原授权后才能联系。','small'));for(const c of list){const row=el('div',null,'report-row contact-row'),left=el('div');append(left,el('strong',c.title),el('p',c.available?(c.controllerActive?'本机正在处理 · ':'')+(taskControlPhases[c.phase]||'状态待核')+(c.executionKind==='fixture'?' · 明确测试夹具':''):'来源不可用','small'));if(c.nativeResumeRequested)left.append(el('p',c.nativeSessionResumed?'执行器已核对并接回原会话；问题是否完成以原消息记录为准。':'请求明确选择原会话；原进程、捕获或历史未核清时拒绝，不自动新建替代会话。','small'));if(c.contactChoice){const allowed=append(el('details'),el('summary','可联系范围（固定输入与只读权限）'));for(const option of c.contactChoice.options)append(allowed,el('p',option.title+' · '+option.tool+' / '+option.actor,'wrap'),el('p',option.question,'wrap'));left.append(allowed);left.append(el('p',c.contactChoice.selectedContact?'原A选择联系：'+(c.contactChoice.options.find(o=>o.id===c.contactChoice.selectedContact)?.title||c.contactChoice.selectedContact):c.contactChoice.complete?'原A未提出联系请求。':'由原A判断是否需要固定联系，不经秘书转发。','small'));if(c.contactChoice.ownerFeedback){const owner=c.contactChoice.ownerFeedback;left.append(el('p',owner.cancelled?'原联系已撤回，历史原件保留。':!owner.bound?'B 的问题已登记；等待 A 安全结束后，以新的只读上下文回答并返回原 B。':c.contactChoice.complete?'A 的完整答复已交给原 B；当前性以本页材料检查为准。':'A 的当前提交已核对；原联系继续沿同一请求执行。','small'));}for(const step of c.contactChoice.steps)left.append(el('p',step.id+' · '+(taskControlPhases[step.phase]||step.phase),'small'));}if(c.reason)left.append(el('p',readableReason(c.reason),'small'));if(c.available&&!c.currentMaterial)left.append(el('p','对应材料已变化，原请求保留。','small'));const d=c.lastControllerReturn;if(d)append(left,el('p','最近入口记录 · '+date(d.recordedAt)+'：'+(d.completed?'执行器已返回'+(d.resourcesSettled===false?'，原资源结果待核':''):readableReason(d.reason||'task_execution_incomplete')),'small'),el('p','这条记录说明入口返回了什么；不替代上方原消息是否送达、完成或未知的状态。','small'));if(c.unsavedControllerReturn)append(left,el('p','最新入口诊断未保存：'+readableReason(c.unsavedControllerReturn.reason)+' '+readableReason(c.unsavedControllerReturn.diagnosticError)+' 此提示仅保留在当前服务中。','small'));row.append(left);const actions=el('div',null,'actions'),start=el('button',c.phase==='returned'?'已取得完整回复':c.nativeResumeRequested?'继续原会话':c.contactChoice?(c.contactChoice.steps.length>1?'继续原联系':'启动原任务与必要联系'):'联系负责人','outline');start.type='button';start.disabled=investmentStopped||!c.available||!c.currentMaterial||c.controllerActive||pendingControls.has(c.id)||['returned','cancelled','active_or_unknown','unresolved','interrupted','interrupted_closed'].includes(c.phase);start.onclick=()=>taskControl(c.id,'start');actions.append(start);if(c.contactChoice){const report=el('button','查看联系过程与完整报告','outline');report.onclick=()=>openTaskContactReport(c);actions.append(report);if(c.available&&!c.controllerActive&&['active_or_unknown','unresolved'].includes(c.phase)){const recover=el('button','核对原联系结果','quiet');recover.disabled=pendingControls.has(c.id);recover.onclick=()=>taskControl(c.id,'start');actions.append(recover);}}if(c.available&&['queued','prepared','waiting'].includes(c.phase)&&(!c.contactChoice||c.contactChoice.steps.at(-1)?.phase!=='not_registered')){const cancel=el('button','撤回未发送请求','quiet');cancel.type='button';cancel.disabled=pendingControls.has(c.id);cancel.onclick=()=>taskControl(c.id,'cancel');actions.append(cancel);}if(c.available&&c.phase==='interrupted'&&!c.controllerActive){const close=el('button','保留中断结果并结束此请求','quiet');close.type='button';close.disabled=pendingControls.has(c.id);close.onclick=()=>taskControl(c.id,'close-interrupted');actions.append(close);}row.append(actions);panel.append(row);const native=nativeControlPanel(c,investmentStopped);if(native)panel.append(native);}
  return panel;
}
async function openTaskContactReport(c){
  const nonce=++reportNonce;$('report-title').textContent=c.title+' · 联系过程与完整报告';$('report-meta').textContent='读取原任务记录…';$('report-body').textContent='';$('report-raw').textContent='';$('report-original').hidden=true;$('report-original').open=false;showWorkbenchReport();
  try{const v=await api('/api/task-control-report/'+encodeURIComponent(c.id));if(nonce!==reportNonce||!$('report-dialog').open)return;const parts=[];for(const [index,s] of v.steps.entries()){const label=index===0?'原A检查与联系选择':index===1?'所选B的独立回复':'返回原A综合';parts.push(label+' · '+(taskControlPhases[s.phase]||s.phase)+'\n原请求 '+s.id+(s.run?' · 原运行 '+s.run:'')+'\n'+(s.report?'会话 '+s.report.sessionId+(s.report.turnId?' · 轮次 '+s.report.turnId:'')+'\n'+(!s.report.completeCapture||!s.report.consumptionConfirmed?'此原文尚未完成捕获或材料消费核实，不能作为完整处理结论。\n':'')+s.report.reportText:'尚无完整最终报告；原执行和部分记录保留。'));}if(!v.complete)parts.push('联系过程尚未完成：'+readableReason(v.waiting||'task_execution_incomplete'));$('report-body').textContent=parts.join('\n\n');$('report-meta').textContent=returnExecutionLabel(v.executionKind)+' · '+(v.selectedContact?'原A选择 '+v.selectedContact:v.complete?'原A未请求联系':'尚待原A完整选择')+' · 不授予写权或本人批准';$('report-raw').textContent=JSON.stringify(v,null,2);document.querySelector('#report-original summary').textContent='查看准确任务、会话、原文与消费关联';$('report-original').hidden=false;}
  catch(e){if(nonce===reportNonce)$('report-body').textContent='原联系报告尚不可读：'+readableReason(e.message);}
}
async function controlNative(c,option){
  const notify=projectNotifier();
  const n=c.nativeControl;if(!n?.currentTurnActive||pendingControls.has(c.id))return;pendingControls.add(c.id);render();
  try{const response=await workspaceFetch('/api/task-control/'+encodeURIComponent(c.id)+'/native',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({option:option.id,threadId:n.threadId,sessionId:n.sessionId,turnId:n.turnId}),cache:'no-store'}),result=await response.json();if(!response.ok)throw new Error(result.error||'会话操作未完成');await refresh();notify(result.duplicate?'已读取原控制记录，没有再次发送。':option.action==='interrupt'?'中断请求已确认。是否终止和原结果以下方捕获记录为准。':'补充问题已发送到所示轮次；完整回复还须确认实际处理了该补充。');}
  catch(e){await refresh();notify('会话控制未完成：'+readableReason(e.message));}finally{pendingControls.delete(c.id);render();}
}
function nativeControlPanel(c,investmentStopped,send=controlNative){
  if(!c.nativeControl&&!(c.nativeControlHistory||[]).length)return null;const box=el('div',null,'note-card'),n=c.nativeControl;
  append(box,el('h4','当前会话控制'),el('p','仅控制此入口实际拥有的轮次。补充内容由原任务固定；暂停和外部会话接管不可用。','small'));
  if(n?.currentTurnActive){if(c.nativeControlOwner)box.append(el('p','当前执行者 '+c.nativeControlOwner.actor+' · 原请求 '+c.nativeControlOwner.id,'small'));append(box,el('p',(n.nativeSessionResumed?'实际续接原会话 ':'实际会话 ')+n.sessionId+' · 轮次 '+n.turnId,'small'));for(const option of n.options){const row=el('div',null,'report-row'),label=el('div');append(label,el('strong',option.title),option.text?el('p',option.text,'small'):el('p','只请求中断已有执行，不启动下一轮。','small'));const button=el('button',option.action==='interrupt'?'中断当前轮次':'发送补充问题','outline');button.type='button';button.disabled=pendingControls.has(c.id)||option.action==='steer'&&(investmentStopped||!c.currentMaterial);button.onclick=()=>send(c,option);append(row,label,button);box.append(row);}}
  else box.append(el('p','当前页面没有可控制的活跃轮次。历史会话 ID 不授予控制权限。','small'));
  for(const h of c.nativeControlHistory||[])box.append(el('p',(h.request.action==='interrupt'?'中断':'补充')+' · '+(h.acknowledged?'执行器已确认':'发送已登记，回执待核')+' · '+(h.turnTerminationVerified?'该轮终态已核实':'终态尚未核实'),'small'));
  return box;
}
async function setScopeControl(c,value){
  const notify=projectNotifier();if(pendingScopeControls.has(c.id))return;pendingScopeControls.add(c.id);render();try{const response=await workspaceFetch('/api/scope-control/'+encodeURIComponent(c.id)+'/'+value,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({revision:c.revision}),cache:'no-store'}),result=await response.json();if(!response.ok)throw new Error(result.error||'范围控制未完成');await refresh();notify(result.duplicate?'已读回原控制回执；当前状态以下方最新记录为准。':'本机控制已登记并读回。已发操作、权限与资源记录继续保留。');}catch(e){await refresh();notify('控制未改变：'+readableReason(e.message));}finally{pendingScopeControls.delete(c.id);render();}}
function scopeControlPanel(t){const entries=(state.scopeControls||[]).filter(c=>c.source===t.id);if(!entries.length)return null;const panel=el('section',null,'note-card');append(panel,el('h3','本范围的停止与恢复'),el('p','影响本范围的相关任务。恢复只解除本机停止，原授权、用量和资源仍逐项检查；不终止已经发出的执行。','small'));for(const c of entries){const row=el('div',null,'report-row'),left=el('div');append(left,el('strong',c.title),el('p',c.available?'范围 '+c.scopeId+' / '+c.scopeVersion+' · 修订 '+c.revision:'范围来源待核','small'));if(!c.available)left.append(el('p',readableReason(c.reason),'small'));else{append(left,el('p',c.verifiedOwnerStop?'原记录为已验证本人停止，需按原来源恢复。':c.recorded?(c.state==='stopped'?'本机已登记停止。':'本机已登记开放，原权限仍须成立。'):'尚未登记本机停止；不等于获得额外权限。','small'));const buttons=el('div',null,'actions'),stop=el('button','停止','outline'),resume=el('button','恢复','quiet');stop.type=resume.type='button';stop.disabled=c.state==='stopped'||pendingScopeControls.has(c.id);resume.disabled=c.state!=='stopped'||c.verifiedOwnerStop||pendingScopeControls.has(c.id);stop.onclick=()=>setScopeControl(c,'stopped');resume.onclick=()=>setScopeControl(c,'open');append(buttons,stop,resume);row.append(buttons);}row.prepend(left);panel.append(row);}return panel;}
function intro(title, description, badge) { return append(el('section', null, 'intro'), append(el('div'), el('span', '同序 / 原始记录', 'eyebrow'), el('h1', title), el('p', description)), badge ? pill(badge, 'neutral') : null); }
const organizationModes={parallel:'并行推进',stage_serial:'按阶段串行',unified_owner:'统一负责人'};
const organizationStages={investigate:'调查',implement:'实施',receive:'接收',publish:'发布',enable:'启用'};
async function applyOrganization(group,choice){
  const notify=projectNotifier();
  if(pendingOrganization.has(group.id))return;pendingOrganization.add(group.id);render();
  try{const response=await workspaceFetch('/api/organization/'+encodeURIComponent(group.id)+'/apply',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({choice:choice.id,expectedPrevious:group.expectedPrevious}),cache:'no-store'}),result=await response.json();if(!response.ok)throw new Error(result.error||'组织安排未登记');await refresh();notify(result.duplicate?'已读回原安排；没有重新登记，也没有启动任务。':'安排已登记到原任务记录。实际派发、写权交接和共享前置仍须满足，不会因登记而自动获得权限。');}
  catch(e){await refresh();notify('组织安排未改变：'+readableReason(e.message));}finally{pendingOrganization.delete(group.id);render();}
}
function organizationView(){
  const page=append(el('div'),intro('组织方式','为明确选择的任务安排并行、阶段串行或统一负责人。复用原协调记录，保留旧安排和原执行。'));
  for(const g of state.organization||[]){const card=append(el('section',null,'note-card'),el('h2',g.title));page.append(card);
    if(!g.available){card.append(el('p','原安排来源不可用：'+readableReason(g.reason),'small'));continue;}
    append(card,el('p',g.current?'当前登记：'+organizationModes[g.current.mode]+' · '+g.current.revision:'尚未登记本组安排。','small'),el('p',g.ownerSourceConfigured?'登记时重新核对原范围委托；查看钥匙不能代签本人决定。':'本机固定安排。没有据此创建本人采用或新的写入权限。','small'));
    if(g.ownerSourceConfigured&&!g.delegationConfigured)card.append(el('p','尚未配置本组已有委托的准确引用，相关登记保持不可用。','small'));
    if(g.current&&!g.current.currentMaterials)card.append(el('p','任务材料已更新，旧安排的绑定已失效。可重新选择相同安排，核对后登记新的准确修订；旧记录仍保留。','small'));
    for(const c of g.choices){const box=append(el('div',null,'execution-card'),el('h3',c.title+' · '+organizationModes[c.mode]));card.append(box);
      for(const task of c.tasks)append(box,el('p',task.title+'：'+(task.actor===task.originActor?'原负责人 '+task.actor+' 继续':'拟交给 '+task.actor+'；原执行结束与责任交接须另行核实'),'small'),el('p','阶段：'+task.stages.map(s=>organizationStages[s]||s).join(' → '),'small'));
      const taskName=id=>c.tasks.find(t=>t.id===id)?.title||id;
      for(const d of c.dependencies)box.append(el('p',taskName(d.task)+'的'+(organizationStages[d.stage]||d.stage)+'等待'+taskName(d.producer)+'的准确产物 '+d.capability,'small'));
      for(const shared of c.shared){const details=append(el('details'),el('summary','共享部分 '+shared.id+' · '+shared.blockedStages.map(s=>organizationStages[s]||s).join(' / ')+' 前须核反馈'),el('p',shared.contract),el('p','范围：'+shared.paths.join('、'),'small'));box.append(details);}
      const button=el('button',g.currentChoice===c.id?'已登记此安排':'登记此安排','outline');button.type='button';button.disabled=pendingOrganization.has(g.id)||g.ownerSourceConfigured&&!g.delegationConfigured||g.currentChoice===c.id;button.onclick=()=>applyOrganization(g,c);box.append(button);
    }
    for(const task of g.current?.stages||[]){const title=g.current.tasks.find(t=>t.id===task.id)?.title||task.id;for(const stage of task.stages)card.append(el('p',title+' · '+(organizationStages[stage.stage]||stage.stage)+'：'+(stage.phasePrerequisitesMet?'技术前置已满足；仍需实际执行许可':stage.blockers.map(readableReason).join('；')),'small'));}
    card.append(el('p','新安排不会释放活跃或未知的原写者。实际写权、模型投入和成果接受继续使用各自的原记录。','small'));
  }
  return page;
}
const overallBaselineDrafts=new Map(),overallGrantChoices=new Map();
const overallPhases={not_prepared:'尚未准备',prepared_not_sent:'材料已准备，尚未派发',submitted_or_unknown:'原发送已登记，执行或结果待核',confirmed_unstarted:'已核清未向模型发任务，原记录保留',review_recorded:'完整复盘已保存'};
const materialLabels={acceptedBaseline:'上一接受基线',cumulativeChanges:'累计变化',currentBehavior:'当前行为',currentDocuments:'当前文档'};
async function overallAction(entry,action){
  const notify=projectNotifier();
  if(pendingOverall.has(entry.id))return;pendingOverall.add(entry.id);render();
  try{const response=await workspaceFetch('/api/overall-review/'+entry.id+'/'+action,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(action==='run'&&entry.preparedFromBaseline&&overallGrantChoices.has(entry.id)?{authorization:overallGrantChoices.get(entry.id)}:{}),cache:'no-store'}),r=await response.json();if(!response.ok)throw new Error(r.error||'复盘操作未完成');await refresh();notify(action==='run'?'已交给原复盘执行器。请看实际进度和完整结果；请求被接收还不代表模型完成。':action==='prepare'?'正在核对四类材料；准备操作不会派发模型。':action==='reconcile'?'正在查原运行和原结果，不重发未知输入。':'正在检查原启动记录；只会关闭已证实没有向模型发出任务的那一次；初始化进程也必须已结束。');}
  catch(e){notify('复盘操作未完成：'+readableReason(e.message));}finally{pendingOverall.delete(entry.id);render();}
}
function overallBaselinePreparation(entry){
 if(!entry.canPrepareFromBaseline)return null;
 const panel=append(el('section',null,'execution-card'),el('h3','以已接受基线准备复盘'),el('p','沿用上面已固定的累计变化、当前行为和文档，选择三类已接受基线原文。原复盘记录保留，新调用仍需准确执行授权。','small'));
 if(entry.baselinePreparationExecutionKind==='fixture')panel.append(pill('明确测试来源，不代表真实本人采用','neutral'));
 if(!entry.baselineChoices.length){const button=el('button','到目标与边界准备基线','outline');button.type='button';button.onclick=()=>{view='goals';render();$('content').focus({preventScroll:true});};append(panel,el('p','当前没有已记录接受的基线。','small'),button);return panel;}
 const d=overallBaselineDrafts.get(entry.id)||{requestId:'overall-'+crypto.randomUUID(),baseline:entry.baselineChoices.at(-1).proposalSha256};overallBaselineDrafts.set(entry.id,d);const form=el('form',null,'outcome-form'),label=el('label','使用哪份已记录接受的基线'),select=el('select');for(const c of entry.baselineChoices){const option=el('option',date(c.createdAt)+' · '+c.proposalSha256.slice(0,12));option.value=c.proposalSha256;select.append(option);}select.value=d.baseline;select.onchange=()=>d.baseline=select.value;label.append(select);form.append(label);
 const read=el('button','核对所选基线全文','quiet');read.type='button';read.onclick=()=>openOwnerBaseline({source:entry.source},{proposalSha256:d.baseline});form.append(read);const submit=el('button','准备这次基线复盘','outline');submit.type='submit';submit.disabled=pendingOverall.has(entry.id)||!entry.current||!entry.baselineChoices.some(c=>c.proposalSha256===d.baseline);form.append(submit);
 form.onsubmit=async e=>{const notify=projectNotifier();e.preventDefault();if(pendingOverall.has(entry.id))return;pendingOverall.add(entry.id);render();try{const response=await workspaceFetch('/api/overall-baseline/'+entry.id+'/prepare',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(d),cache:'no-store'}),r=await response.json();if(!response.ok)throw new Error(r.error);overallBaselineDrafts.delete(entry.id);await refresh();notify(r.duplicate?'同一基线与固定材料已有原复盘请求，已查回；没有另起或重发模型。':'基线复盘请求和三类原文已固定；没有启动模型。请在新请求核对准确执行授权。');}catch(error){notify('基线复盘准备未完成：'+readableReason(error.message));}finally{pendingOverall.delete(entry.id);render();}};panel.append(form);return panel;
}
function overallPreparedAuthority(entry){
 if(!entry.preparedFromBaseline)return {panel:null,chosen:null};const owner=entry.owner;if(!owner?.available)return {panel:el('p','本次准确授权来源尚不可读，原结果可继续查回。','small'),chosen:null};
 const proposal=owner.requests.find(r=>r.proposalSha256===entry.proposalSha256)?.proposal,grants=owner.requests.filter(r=>r.applied&&!r.revoked&&r.proposal.adoption===proposal?.adoption&&r.proposal.adoption===owner.currentAdoption&&Date.parse(r.proposal.expiresAt)>Date.now()&&(r.proposal.kind==='confirm_action'?r.proposalSha256===entry.proposalSha256:r.proposal.kind==='delegate'&&r.proposal.roles.includes('coordinator')&&r.proposal.actions.includes('coordinate')&&r.proposal.targets.includes(proposal.request.target)&&proposal.request.resourceRefs.every(ref=>r.proposal.resourceRefs.includes(ref))));let chosen=overallGrantChoices.get(entry.id);if(!grants.some(g=>g.proposalSha256===chosen))chosen=grants.find(g=>g.proposalSha256===entry.proposalSha256)?.proposalSha256||grants[0]?.proposalSha256;if(chosen)overallGrantChoices.set(entry.id,chosen);else overallGrantChoices.delete(entry.id);
 const panel=el('section',null,'note-card');if(owner.executionKind==='fixture')panel.append(pill('明确测试来源，不代表真实本人决定','neutral'));if(grants.length){const label=el('label','本次复盘使用的已记录授权'),select=el('select');for(const grant of grants){const option=el('option',grant.proposal.kind==='delegate'?'已有范围委托':'本次准确动作确认');option.value=grant.proposalSha256;select.append(option);}select.value=chosen;select.onchange=()=>overallGrantChoices.set(entry.id,select.value);label.append(select);panel.append(label);}panel.append(ownerRequests({...owner,source:entry.source,requests:owner.requests.filter(r=>r.proposalSha256===entry.proposalSha256&&!r.applied)},'authority'));return {panel,chosen};
}
function retrospectiveView(){
  const page=append(el('div'),intro('判断与整体复盘','查回原判断之后的观察、反证和负责人回应，保留各自的候选、版本与观察范围。没有后续记录，不表示判断正确。'),judgmentFeedbackView());
  if(!state.overallReviews?.length)page.append(append(el('section',null,'note-card'),el('h2','按需整体复盘'),el('p','本入口尚未选择整体复盘材料；原判断与反馈仍可查看。缺接受基线时不能声称没有整体偏移。','small')));
  for(const r of state.overallReviews||[]){const card=append(el('section',null,'note-card'),el('h2',r.title));page.append(card);if(!r.available){card.append(el('p','原复盘来源不可读：'+readableReason(r.reason),'small'));continue;}
    append(card,pill(r.active?'本进程正在处理原操作':overallPhases[r.phase],r.phase==='review_recorded'?'':'wait'),el('p',r.trigger.reason),el('p','准确候选：'+r.candidate.H+' · '+(r.current?'当前材料仍适用':'历史材料，不能启动新复盘'),'mono'),el('p',r.baselineStatus==='verified_owner_source'?'接受基线有本人来源，仍须按原哈希核对；不等于技术通过。':r.baselineStatus==='missing'?'缺少上一接受基线；本次不能得出没有整体漂移的结论。':'基线材料已提供，但本人采用来源未核实。','small'));
    for(const [kind,refs] of Object.entries(r.material)){const detail=append(el('details'),el('summary',materialLabels[kind]+' · '+refs.length+'份'));if(!refs.length)detail.append(el('p','本类别尚无材料。','small'));for(const ref of refs)append(detail,el('p',ref.name),el('p',ref.sha256,'mono'));card.append(detail);}
    append(card,overallBaselinePreparation(r));if(r.derivedPreparationProblem)card.append(el('p','原复盘准备记录待核：'+readableReason(r.derivedPreparationProblem),'small'));const grant=overallPreparedAuthority(r);if(grant.panel)card.append(grant.panel);
    if(r.lastProblem||r.currentControllerProblem)card.append(el('p','此前操作记录：'+readableReason(r.currentControllerProblem||r.lastProblem),'small'));
    for(const resource of r.resources)card.append(el('p','原资源：'+resource.state+' · '+(resource.settled?'结果已回读':'原结果尚待核实；不推断退款'),'small'));
    const actions=el('div',null,'actions'),busy=r.active||pendingOverall.has(r.id),needsAuthority=r.preparedFromBaseline?!grant.chosen:r.ownerSourceConfigured&&!r.governanceConfigured,investmentStopped=state.tasks.find(t=>t.id===r.source)?.controls?.some(c=>c.kind==='investment'&&c.stopped);
    if(r.adoptedScopeCurrent===false)card.append(el('p','目标采用已改变，当前任务材料未对应新范围；请选用当前范围的复盘材料，原记录仍可查。','small'));
    if(needsAuthority)card.append(el('p',r.preparedFromBaseline?'本次基线复盘尚未核准准确执行动作；接受基线不等于允许新调用。':'此队列已启用本人来源，尚未绑定本次复盘的准确授权；准备与原结果读取可用，派发不可用。','small'));
    if(investmentStopped)card.append(el('p','本范围仍停止新增投入。可查原结果或核清未发送任务；需先在原范围解除该停止，才可启动。','small'));
    for(const [action,label] of [['prepare','核对并准备材料'],['run','启动一次复盘'],['reconcile','查回原运行'],['close-unstarted','核清并关闭未发送任务']]){const button=el('button',label,'outline');button.type='button';button.disabled=busy||(action==='run'&&(!r.current||r.adoptedScopeCurrent===false||needsAuthority||investmentStopped||!['not_prepared','prepared_not_sent','confirmed_unstarted'].includes(r.phase)))||(action==='prepare'&&(r.phase!=='not_prepared'||r.adoptedScopeCurrent===false))||(action==='reconcile'&&r.phase==='not_prepared')||(action==='close-unstarted'&&r.phase!=='submitted_or_unknown');button.onclick=()=>overallAction(r,action);actions.append(button);}
    if(r.phase==='review_recorded'){const button=el('button','打开完整复盘报告','outline');button.type='button';button.onclick=()=>openOverallReport(r);actions.append(button);}
    append(card,actions,el('p','简化反思、技术复盘与本人接受成果分别保留。模型结论不会自动改目标、授予权限或合并。','small'));
  }return page;
}
const feedbackKindLabels={observation:'后续观察',counterexample:'反证',new_requirement:'新需求',later_code:'后续代码',attribution_dispute:'归因争议',responsible_response:'负责人回应',assessment:'回应后的评价'};
function judgmentFeedbackView(){
 const page=el('section');
 for(const task of state.tasks.filter(t=>t.available)){const card=append(el('section',null,'note-card'),el('h2',task.title)),view=task.judgmentFeedback;page.append(card);
  if(!view?.available){card.append(el('p',view?.reason==='review_records_not_enabled'?'此原队列尚未启用判断反馈记录。原接收报告仍可查，不据此推断判断正确或错误。':'判断反馈来源待核：'+readableReason(view?.reason||'source_unavailable'),'small'));continue;}
  if(!view.judgments.length)card.append(el('p','尚无登记的判断反馈对象。没有观察不等于正确，也不形成准确率。','small'));
  for(const j of view.judgments){const box=append(el('section',null,'execution-card'),el('h3','原判断 '+j.judgmentId),el('p','原结论：'+(verdicts[j.verdict]||j.verdict)+' · '+(j.executionKind==='fixture'?'明确测试夹具':'原生执行记录'),'small')),facts=el('dl',null,'facts');
   fact(facts,'原候选 H / B',j.candidate.H+' / '+j.candidate.B,true);fact(facts,'任务类 / 风险类',j.classification.taskClass+' / '+j.classification.riskClass);fact(facts,'原覆盖范围',j.classification.coverageWindow);fact(facts,'模型 / 工具版本',(j.model||'原记录未提供')+' / '+(j.toolVersion||'原记录未提供'));fact(facts,'提示原文摘要',j.systemSha256,true);fact(facts,'分类出处',j.classification.source);box.append(facts);
   const severities=[...new Set(j.findings.map(f=>f.priority))].sort().map(p=>'P'+p+'：'+j.findings.filter(f=>f.priority===p).length);box.append(el('p',severities.length?'原发现严重性 · '+severities.join(' · '):'原判断没有登记发现；不能据此计算准确率。','small'));
   if(!j.feedback.length)box.append(el('p','后续结果尚未观察。原结论保留，未推断正确或收益。','small'));
   for(const f of j.feedback){const row=el('div',null,'report-row'),text=append(el('div'),el('strong',feedbackKindLabels[f.kind]||f.kind),el('p','观察范围：'+f.coverageWindow),el('p','观察候选 H / B：'+f.candidate.H+' / '+f.candidate.B,'mono'),el('p','出处：'+f.source+' · '+date(f.recordedAt),'small'));if(f.references.length)text.append(el('p','引用原反馈：'+f.references.join('、'),'small'));const button=el('button','阅读完整反馈','outline');button.type='button';button.onclick=()=>openJudgmentFeedback(task,j,f);append(row,text,button);box.append(row);}
   box.append(el('p','观察、反证、新需求、后续代码和归因争议分别保留。反馈原文是证据，不改原结论，也不授予权限。','small'));card.append(box);
  }
  for(const sample of view.samples){const d=append(el('details'),el('summary','原选样 · '+date(sample.recordedAt)));if(sample.partialSelection)d.append(el('p','这组选样还包含本页未选任务，未显示其内容。所见部分不能当作完整样本或准确率。','small'));else append(d,el('p',sample.reason),el('p','选样出处：'+sample.source,'small'));for(const s of sample.selections)d.append(el('p',s.judgmentId+' · '+s.taskClass+' / '+s.riskClass+' · '+s.verdict,'small'));card.append(d);}
 }return page;
}
async function openJudgmentFeedback(task,judgment,feedback){
 const nonce=++reportNonce;$('report-title').textContent=task.title+' · '+feedbackKindLabels[feedback.kind];$('report-meta').textContent='读取原反馈…';$('report-body').textContent='';$('report-original').hidden=true;$('report-original').open=false;document.querySelector('#report-original summary').textContent='查看原判断与反馈记录';showWorkbenchReport();
 try{const response=await workspaceFetch('/api/judgment-feedback-report/'+task.id+'?judgment='+encodeURIComponent(judgment.judgmentId)+'&feedback='+encodeURIComponent(feedback.id),{headers:{Authorization:'Bearer '+key},cache:'no-store'}),r=await response.json();if(!response.ok)throw new Error(r.error);if(nonce!==reportNonce)return;$('report-meta').textContent='原判断 '+r.original.judgmentId+' · '+r.feedback.coverageWindow+' · 反馈原件已核摘要；不是新的正确性判断或权限';$('report-body').textContent=r.report;$('report-raw').textContent=JSON.stringify({original:r.original,feedback:r.feedback},null,2);$('report-original').hidden=false;}catch(e){if(nonce===reportNonce){$('report-meta').textContent='原反馈尚不可读';$('report-body').textContent=readableReason(e.message);}}
}
async function openOverallReport(entry){
  const nonce=++reportNonce;$('report-title').textContent=entry.title+' · 完整复盘';$('report-meta').textContent='读取原报告…';$('report-body').textContent='';$('report-original').hidden=true;$('report-original').open=false;showWorkbenchReport();
  try{const r=await api('/api/overall-report/'+entry.id);if(nonce!==reportNonce||!$('report-dialog').open)return;$('report-meta').textContent=(r.executionKind==='fixture'?'明确测试输出':'原生执行捕获')+' · '+r.verdict+' · '+(r.current?'当前材料':'历史材料')+' · 原文 SHA256 '+r.reportSha256+' · 不代表本人接受成果';$('report-body').textContent=r.report;}catch(e){if(nonce===reportNonce)$('report-body').textContent='原复盘无法读取：'+readableReason(e.message);}
}
async function ownerAction(entry,action,body){
  const notify=projectNotifier();
  if(pendingOwner.has(entry.source))return;pendingOwner.add(entry.source);
  try{const response=await workspaceFetch('/api/owner-control/'+entry.source+'/'+action,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'}),r=await response.json();if(!response.ok)throw new Error(r.error||'本人决定未完成');await refresh();notify(r.ownerWindowOpened?'已打开本机确认窗口，请核对完整决定。':action==='prepare'?'请求已保存。核对完整内容后，仍需从原本人来源确认；没有自动授予权限。':r.duplicate?'已查回原决定，没有重复执行。':r.executionKind==='fixture'?'明确测试来源已记录，不能作为本人采用。':'原本人来源与准确请求已核对，决定已保存。');}
  catch(e){notify('操作未完成：'+readableReason(e.message));}finally{pendingOwner.delete(entry.source);render();}
}
const baselineLabels={goals:'目标与边界',rules:'规则与限制',capabilities:'已经具备的能力及其证据'};
function baselinePreparationPanel(entry){
 if(!entry.currentAdoption)return null;
 const key='baseline:'+entry.source,draft=ownerDrafts.get(key)||{adoption:entry.currentAdoption,contents:{goals:JSON.stringify({goals:entry.currentScope.body.goals,nonGoals:entry.currentScope.body.nonGoals,acceptance:entry.currentScope.body.acceptance},null,2),rules:JSON.stringify({preserve:entry.currentScope.body.preserve,constraints:entry.currentScope.body.constraints},null,2),capabilities:''}};ownerDrafts.set(key,draft);const stale=draft.adoption!==entry.currentAdoption;
 const panel=append(el('section',null,'note-card'),el('h3','准备接受基线'),el('p','把准备接受的目标、规则和能力说明固定下来，供后续整体复盘比较。草稿和已有目标采用都不等于本人已接受这份基线。','small')),form=el('form',null,'outcome-form');form.setAttribute('aria-label','接受基线材料');
 for(const [role,label] of Object.entries(baselineLabels)){const field=el('label',label),input=el('textarea');input.rows=4;input.maxLength=6000;input.required=true;input.value=draft.contents[role];input.oninput=()=>draft.contents[role]=input.value;field.append(input);form.append(field);}
 if(stale){const reload=el('button','按当前采用重新准备基线','quiet');reload.type='button';reload.onclick=()=>{ownerDrafts.delete(key);render();};append(form,el('p','目标采用已经改变。此草稿保留，核对当前采用后再准备。','small'),reload);}
 const submit=el('button','固定基线原文并准备确认','outline');submit.type='submit';submit.disabled=stale||pendingOwner.has(entry.source);form.append(submit);form.onsubmit=e=>{e.preventDefault();void ownerAction(entry,'prepare',{kind:'baseline',adoption:draft.adoption,contents:draft.contents});};panel.append(form);return panel;
}
async function openOwnerBaseline(entry,request){
 const nonce=++reportNonce;$('report-title').textContent='三类固定基线原文';$('report-meta').textContent='读取原记录…';$('report-body').textContent='';$('report-original').hidden=true;$('report-original').open=false;document.querySelector('#report-original summary').textContent='查看基线引用与原来源记录';showWorkbenchReport();
 try{const r=await api('/api/owner-baseline/'+entry.source+'/'+request.proposalSha256);if(nonce!==reportNonce||!$('report-dialog').open)return;$('report-meta').textContent=(r.executionKind==='fixture'?'明确测试来源 · ':'')+(r.applied?'已有原来源接受记录；使用前须重新核原来源':'已准备，尚未取得本人接受')+' · '+r.scopeVersion;$('report-body').textContent=r.material.map(m=>baselineLabels[m.role]+' · '+m.name+'\nSHA256 '+m.sha256+'\n\n'+m.text).join('\n\n────────\n\n');$('report-raw').textContent=JSON.stringify(r,null,2);$('report-original').hidden=false;}catch(e){if(nonce===reportNonce){$('report-meta').textContent='基线原文尚不可读';$('report-body').textContent=readableReason(e.message);}}
}
const ownerSourceIdentityAllowed=entry=>entry.ownerSourceIdentityAllowed===true||entry.ownerDistinctFromExecutor===true;
function sharedAccountNote(entry){
 if(entry?.ownerApprovalMode!=='shared_account')return null;
 return append(el('div',null,'note-card'),el('p','共享账号批准：同一 GitHub 账号，未证明实际操作人与执行者分离。'),el('p','启用模式的决定记录摘要：'+(entry.sharedAccountDecisionReference?.sha256||'引用待核')+'；仅登记引用，本次未复验该决定。共享模式不产生权限，仍须核对每份准确提案的原评论。','small wrap'));
}
const acceptedOutcomeLabel=batch=>batch.outcomes.at(-1)?.ownerApprovalMode==='shared_account'?'本人已接受（共享账号，未证明操作人分离）':'本人已接受';
function ownerRequests(entry,kind,send=ownerAction){
  const box=el('section'),shared=sharedAccountNote(entry);if(shared)box.append(shared);for(const r of [...entry.requests].reverse().filter(r=>kind==='goals'?['adopt_scope','accept_baseline'].includes(r.proposal.kind):['delegate','confirm_action','revoke','control'].includes(r.proposal.kind))){
    const detail=append(el('details',null,'outcome-request'),el('summary',(r.applied?'已记录决定':'待本人确认')+' · '+date(r.createdAt)+(r.revoked?' · 已撤销':'')));
    const p=r.proposal,projectFiles=r.appliesTo==='project_files';
    const scopeText={project_files:'此委托适用于已采用范围内的项目文件，具体目标由任务与候选核对。',whole_scope:'此决定适用于整个范围及其相关任务。',selected_target:'此委托适用于当前范围中所选目标分支。'}[r.appliesTo]??'此请求只适用于准确选定的任务与候选。';
    detail.append(el('p',scopeText,'small'));
    if(p.kind==='adopt_scope'){for(const [field,label] of [['goals','目标'],['nonGoals','不做的事'],['preserve','必须保留'],['acceptance','验收结果'],['constraints','限制']]){detail.append(el('h3',label));const list=el('ul');p.body[field].forEach(v=>list.append(el('li',v)));detail.append(list);}}else if(p.kind==='accept_baseline'){append(detail,el('h3','接受这三类固定基线材料'),el('p','这里记录本人接受的对照依据，不等于代码正确、授权执行或合入。','small'));for(const [role,ref] of Object.entries(p.material))append(detail,el('p',baselineLabels[role]+' · '+ref.name),el('p',ref.sha256,'mono wrap'));const read=el('button','阅读三类完整基线原文','outline');read.type='button';read.onclick=()=>openOwnerBaseline(entry,r);detail.append(read);}
    else if(p.kind==='delegate'){
      const roleLabels={background:'后台执行',implementer:'实现者',receiver:'接收审核',secretary:'秘书',coordinator:'协调者'};
      const actionLabels={implement:'修改',test:'测试',receive:'接收',publish:'发布',merge:'合入',coordinate:'协调'};
      append(detail,el('p','角色：'+p.roles.map(role=>roleLabels[role]||role).join('、')),el('p','动作：'+p.actions.map(action=>actionLabels[action]||action).join('、')));
      if(projectFiles)detail.append(el('p',p.actions.includes('implement')?'允许读写项目内普通文件，受保护对象与工作区边界仍适用。':'允许按项目文件范围执行已登记的测试。'));
      else append(detail,el('p','目标分支：'+p.targets.join('、')),el('p','允许路径：'+(p.paths.join('、')||'未授予文件修改')));
      append(detail,el('p','资源引用：'+(p.resourceRefs.join('、')||'无')),
        el('p',p.expiresAt===null?'有效期：此项 Issue 结束或本人撤销前':'截止：'+p.expiresAt));
    }else if(p.kind==='control'){const action=({investment:'新增投入',implementation:'新增实施',merge:'新合入'}[p.control]||p.control);append(detail,el('h3',(p.state==='stopped'?'停止':'恢复')+action),el('p',p.state==='open'?'解除这一个范围停止项；不会恢复其他已撤销权限，也不会重发未知任务。':'停止后续对应动作；已发生执行和原结果继续保留。'));}else if(p.kind==='confirm_action'){const a=p.request;append(detail,el('h3','确认一次准确动作'),el('p','动作：'+({implement:'修改',test:'测试',receive:'接收',publish:'发布',merge:'合入',coordinate:'协调'}[a.action]||a.action)),el('p','角色：'+p.performerRole+' · 目标：'+a.target),el('p','允许路径：'+(a.paths.join('、')||'无')),el('p','资源引用：'+(a.resourceRefs.join('、')||'无')),el('p','截止：'+p.expiresAt));}else detail.append(el('p','撤销原委托或单次授权；原执行和结果仍保留。'));
    detail.append(append(el('details'),el('summary','核对完整固定请求'),el('pre',JSON.stringify(p,null,2),'outcome-original')));
    if(r.sourceUrl){const link=el('a','查看原决定 ↗');link.href=r.sourceUrl;link.target='_blank';link.rel='noreferrer noopener';detail.append(link);}
    if(r.applied&&['delegate','confirm_action'].includes(p.kind)&&!r.revoked){const button=el('button','准备撤销此委托','outline');button.type='button';button.disabled=pendingOwner.has(entry.source);button.onclick=()=>send(entry,'prepare',{kind:'revoke',decision:r.proposalSha256});detail.append(button);}
    if(!r.applied&&p.kind==='adopt_scope'&&entry.executionKind==='github'&&entry.ownerApprovalMode==='shared_account'&&gh.selected){
      const button=el('button','打开本机窗口核对并采用范围','outline');
      button.type='button';button.disabled=pendingOwner.has(entry.source);
      button.onclick=()=>send(entry,'confirm-scope',{proposalSha256:r.proposalSha256});detail.append(button);
    }
    const receptionRole=role=>role==='receiver'||role==='background';
    const reception=p.kind==='delegate'&&p.actions.length===1&&p.actions[0]==='receive'&&p.roles.every(receptionRole)||
      p.kind==='confirm_action'&&p.request.action==='receive'&&receptionRole(p.performerRole);
    const repair=p.kind==='delegate'&&projectFiles&&p.actions.length===2&&p.actions.includes('implement')&&p.actions.includes('test');
    if(r.applied&&!r.revoked&&p.kind==='delegate'&&(repair||reception)&&p.adoption===entry.currentAdoption){
      const form=el('form',null,'outcome-source'),label=el('label','选择同范围委托的有效期'),duration=el('select');
      for(const [value,name] of [['','请选择'],['until-end','持续到工作结束或本人撤销'],['24','24 小时'],['4','4 小时'],['1','1 小时']]){
        const option=el('option',name);option.value=value;duration.append(option);
      }
      duration.required=true;label.append(duration);
      const button=el('button','准备同范围委托','outline');button.type='submit';button.disabled=pendingOwner.has(entry.source);
      form.onsubmit=e=>{e.preventDefault();if(!duration.value)return;
        void send(entry,'prepare',{kind:'extend-formal-delegation',decision:r.proposalSha256,
          expiresAt:duration.value==='until-end'?null:new Date(Date.now()+Number(duration.value)*3600000).toISOString()});
      };
      append(form,label,button);detail.append(form);
    }
    if(!r.applied&&(reception||repair)&&p.adoption===entry.currentAdoption&&entry.executionKind==='github'&&entry.ownerApprovalMode==='shared_account'&&gh.selected){
      const button=el('button',repair?'打开本机窗口核对修复与测试权限':'打开本机窗口核对接收权限','outline');
      button.type='button';button.disabled=pendingOwner.has(entry.source);
      button.onclick=()=>send(entry,repair?'confirm-repair':'confirm-receive',{proposalSha256:r.proposalSha256});detail.append(button);
    }
    if(!r.applied){append(detail,el('p','以下确认内容由程序生成，绑定上面的完整请求。页面访问钥匙不能代替本人签署。','small'),el('pre',r.ownerComment,'outcome-original'));const link=el('a','打开本人确认来源 ↗');link.href='https://github.com/'+entry.repository+'/issues/'+entry.issue;link.target='_blank';link.rel='noreferrer noopener';detail.append(link);const form=el('form',null,'outcome-source'),label=el('label','本人确认评论的完整链接'),input=el('input');input.type='url';input.required=true;input.value=ownerSources.get(r.proposalSha256)||'';input.oninput=()=>ownerSources.set(r.proposalSha256,input.value);label.append(input);const button=el('button','核对原来源并记录','outline');button.type='submit';button.disabled=pendingOwner.has(entry.source)||!ownerSourceIdentityAllowed(entry);form.onsubmit=e=>{e.preventDefault();void send(entry,'apply',{proposalSha256:r.proposalSha256,sourceUrl:input.value.trim()});};append(form,label,button);detail.append(form);}
    box.append(detail);
  }return box;
}
async function scopeFollowupAction(source,action,body){
  const notify=projectNotifier();
  if(pendingFollowups.has(source))return;pendingFollowups.add(source);render();
  try{const response=await workspaceFetch('/api/scope-followup/'+source+'/'+action,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'}),result=await response.json();if(!response.ok)throw new Error(result.error||'接续操作未完成');await refresh();notify(action==='observe'?'原已选路径的新观察已保存。旧材料和报告保留，草稿需要明确采用新观察后再准备。':action==='prepare'?'后续工作已准备，原任务和报告保留。发送仍需准确权限与既有用量条件。':action==='owner-apply'?'原来源已核对；实际执行另看原任务状态。':'请求已交给原控制入口；登记、实际发送和完整结果分别显示。');}
  catch(e){await refresh();notify('接续未完成：'+readableReason(e.message));}finally{pendingFollowups.delete(source);render();}
}
async function openScopeFollowupReport(source,f){
  const nonce=++reportNonce;$('report-title').textContent='后续工作 · 已保存原输出';$('report-meta').textContent='读取原运行…';$('report-body').textContent='';$('report-raw').textContent='';$('report-original').hidden=true;$('report-original').open=false;showWorkbenchReport();
  try{const r=await api('/api/scope-followup-report/'+source+'/'+f.task);if(nonce!==reportNonce||!$('report-dialog').open)return;$('report-meta').textContent=(r.executionKind==='fixture'?'明确进程夹具':'原模型捕获')+' · '+(r.completeCapture?'完整捕获已核':'捕获待核')+(r.consumptionConfirmed?' · 已确认消费指定材料':' · 材料消费未确认，以下保留原始输出')+' · 新受管会话 '+r.sessionId+' · 原文 SHA256 '+r.reportSha256;$('report-body').textContent=r.reportText;$('report-raw').textContent=r.report;$('report-original').hidden=false;}catch(e){if(nonce===reportNonce)$('report-body').textContent='原结果尚不可读：'+readableReason(e.message);}
}
function scopeFollowupPanel(entry){
  const s=(state.scopeFollowups||[]).find(s=>s.source===entry.source);if(!s||!entry.currentScope)return null;if(!s.available){const task=state.tasks.find(t=>t.id===entry.source);return task?.available&&task.candidate.kind!=='development-task'?null:append(el('section',null,'note-card'),el('h3','后续工作来源待核'),el('p','原记录当前无法读取：'+readableReason(s.reason)));}
  const panel=append(el('section',null,'note-card'),el('h3','按当前目标继续原任务'),el('p','后续工作明确关联原任务，沿用原负责人并保留旧范围、完整原报告和工作区。准备不启动模型；新的受管会话会如实记录。','small'));
  const latest=s.followups.at(-1)?.view||s.original;const observe=el('button','重新观察已选文件','quiet');observe.type='button';observe.disabled=pendingFollowups.has(entry.source);observe.onclick=()=>scopeFollowupAction(entry.source,'observe',{task:latest.task});append(panel,el('p','当前材料观察：'+date(latest.sourceObservedAt)+' · 候选 '+latest.candidateH.slice(0,12),'small'),observe);
  if(latest.scope.version!==entry.currentScope.scopeVersion){
    const key=entry.source+':'+latest.task+':'+entry.currentAdoption,draft=followupDrafts.get(key)||{goal:latest.goal,acceptance:latest.acceptance.join('\n'),packet:latest.packet,sourceSha256:latest.sourceSha256};followupDrafts.set(key,draft);const stale=draft.packet!==latest.packet||draft.sourceSha256!==latest.sourceSha256,form=el('form',null,'outcome-form');form.setAttribute('aria-label','新目标后续工作');
    const label=el('label','接下来要处理什么'),goal=el('textarea');goal.value=draft.goal;goal.rows=3;goal.maxLength=16000;goal.required=true;goal.oninput=()=>draft.goal=goal.value;label.append(goal);const checks=el('label','本次结果怎样确认（每行一项）'),acceptance=el('textarea');acceptance.rows=3;acceptance.value=draft.acceptance;acceptance.required=true;acceptance.oninput=()=>draft.acceptance=acceptance.value;checks.append(acceptance);append(form,el('p','原任务范围 '+latest.scope.version+' → 当前采用 '+entry.currentScope.scopeVersion,'small'),label,checks);
    if(stale){const reload=el('button','载入当前材料后重新准备','quiet');reload.type='button';reload.onclick=()=>{draft.packet=latest.packet;draft.sourceSha256=latest.sourceSha256;render();};append(form,el('p','当前材料已变化，保留草稿并等待重新核对。','small'),reload);}
    const button=el('button','准备新目标下的后续工作','outline');button.type='submit';button.disabled=stale||pendingFollowups.has(entry.source);form.append(button);form.onsubmit=e=>{e.preventDefault();void scopeFollowupAction(entry.source,'prepare',{task:latest.task,adoption:entry.currentAdoption,expectedPacket:draft.packet,expectedSourceSha256:draft.sourceSha256,goal:draft.goal,acceptance:draft.acceptance.split('\n').map(x=>x.trim()).filter(Boolean)});};panel.append(form);
  }
  for(const f of [...s.followups].reverse()){
    const choiceKey=entry.source+':'+f.task,task=f.inbox.find(i=>i.id===f.ownerRequest),phase=f.control?.phase||task?.phase||'not_registered',current=f.adoption===entry.currentAdoption,box=append(el('section',null,'execution-card'),el('h3','后续工作 · '+f.view.scope.version),el('p',(current?'对应当前目标':'历史目标')+' · '+(taskControlPhases[phase]||phase),'small'),el('p',f.view.goal),el('p','原负责人 '+(task?.actor||'待核')+' · '+(task?.tool||'')+(task?.sessionId?' · 新受管会话 '+task.sessionId:' · 尚无新会话完成证明'),'small'));
    if(f.owner?.executionKind==='fixture')box.append(pill('隔离测试来源','neutral'));if(f.currentControllerProblem)box.append(el('p','入口待核：'+readableReason(f.currentControllerProblem),'small'));if(f.control?.lastControllerReturn?.reason)box.append(el('p','原入口记录：'+readableReason(f.control.lastControllerReturn.reason),'small'));
    const exact=f.owner?.requests?.find(r=>r.proposalSha256===f.proposalSha256)?.proposal,grants=(f.owner?.requests||[]).filter(r=>r.applied&&!r.revoked&&r.proposal.adoption===f.adoption&&Date.parse(r.proposal.expiresAt)>Date.now()&&(r.proposal.kind==='confirm_action'?r.proposal.request.item===f.task&&r.proposal.request.payloadSha256===f.run:r.proposal.kind==='delegate'&&r.proposal.roles.includes('coordinator')&&r.proposal.actions.includes('coordinate')&&r.proposal.targets.includes(f.owner.target)&&(exact?.request.resourceRefs||[]).every(ref=>r.proposal.resourceRefs.includes(ref))));
    let grant=followupGrants.get(choiceKey);if(!grants.some(r=>r.proposalSha256===grant))grant=grants.find(r=>r.proposalSha256===f.proposalSha256)?.proposalSha256||grants[0]?.proposalSha256;if(grant)followupGrants.set(choiceKey,grant);
    if(grants.length){const label=el('label','使用已记录的准确授权'),select=el('select');for(const r of grants){const option=el('option',(r.proposal.kind==='delegate'?'已有范围委托':'本次准确动作确认')+' · '+date(r.createdAt));option.value=r.proposalSha256;select.append(option);}select.value=grant;select.onchange=()=>followupGrants.set(choiceKey,select.value);label.append(select);box.append(label);}
    const actions=el('div',null,'actions'),start=el('button',phase==='returned'?'查回原完整结果':['active_or_unknown','unresolved'].includes(phase)?'核对原运行结果':'让原负责人继续','outline');start.type='button';start.disabled=pendingFollowups.has(entry.source)||f.controllerActive||['cancelled','interrupted','interrupted_closed'].includes(phase)||!['returned','active_or_unknown','unresolved'].includes(phase)&&(!current||!grant);start.onclick=()=>phase==='returned'?openScopeFollowupReport(entry.source,f):scopeFollowupAction(entry.source,'start',{task:f.task,...(followupGrants.get(choiceKey)?{authorization:followupGrants.get(choiceKey)}:{})});actions.append(start);
    if(f.run&&['active_or_unknown','unresolved','interrupted','interrupted_closed'].includes(phase)){const report=el('button','查看已保存原输出','quiet');report.type='button';report.onclick=()=>openScopeFollowupReport(entry.source,f);actions.append(report);}
    if(['queued','prepared','waiting'].includes(phase)){const cancel=el('button','撤回未发送请求','quiet');cancel.type='button';cancel.disabled=pendingFollowups.has(entry.source)||f.controllerActive;cancel.onclick=()=>scopeFollowupAction(entry.source,'cancel',{task:f.task});actions.append(cancel);}box.append(actions);
    if(f.control)box.append(nativeControlPanel(f.control,false,(c,option)=>{const n=c.nativeControl;return scopeFollowupAction(entry.source,'native',{task:f.task,request:{option:option.id,threadId:n.threadId,sessionId:n.sessionId,turnId:n.turnId}});})||el('span'));if(phase==='interrupted'&&!f.controllerActive){const close=el('button','保留中断原件并结束此请求','quiet');close.type='button';close.disabled=pendingFollowups.has(entry.source);close.onclick=()=>scopeFollowupAction(entry.source,'close-interrupted',{task:f.task});box.append(close);}
    if(current&&f.owner?.available){const details=append(el('details'),el('summary','核对这项后续工作的授权与原来源'));details.append(ownerRequests({...f.owner,source:choiceKey},'authority',async(_entry,action,request)=>{pendingOwner.add(choiceKey);try{await scopeFollowupAction(entry.source,'owner-'+action,{task:f.task,request});}finally{pendingOwner.delete(choiceKey);render();}}));box.append(details);}panel.append(box);
  }return panel;
}
function ownerView(kind){
  const page=append(el('div'),intro(kind==='goals'?'目标与边界':'委托与停止',kind==='goals'?'修改要达成的结果、验收方式与保留项。草稿、本人采用和技术验证分别记录。':'委托使用原权限记录。停止不会抹去已经发生的执行；恢复也不会自动增加权限。'));
  for(const entry of state.ownerControls||[]){const task=state.tasks.find(t=>t.id===entry.source),card=append(el('section',null,'panel delivery-card'),el('h2',task?.title||entry.source));page.append(card);if(!entry.available){card.append(el('p','尚不能读取该任务的本人来源配置：'+readableReason(entry.reason),'small'));continue;}
    if(entry.executionKind==='fixture')card.append(pill('隔离测试来源，不代表本人采用','neutral'));
    if(entry.currentScope&&entry.currentScope.scopeVersion!==entry.taskScope.version)card.append(el('p','已采用目标与任务当前范围版本不同；执行仍需按原后端核对安排与权限。','small'));
    if(!ownerSourceIdentityAllowed(entry))card.append(el('p','当前执行身份与本人来源未分开，不能据此签署新权限；仍可准备请求和查看原结果。','small'));
    const basedOn=kind==='goals'?(entry.latestAdoption??entry.currentAdoption):entry.currentAdoption;
    const draftKey=kind+':'+entry.source,draft=ownerDrafts.get(draftKey)||{body:structuredClone(entry.currentScope?.body||{goals:[],nonGoals:[],preserve:[],acceptance:[],constraints:[]}),scopeVersion:'S-'+Date.now(),basedOn,activeAdoption:entry.currentAdoption,expiresAt:new Date(Date.now()+3600000).toISOString(),role:'implementer',actions:['test'],paths:'',resourceRefs:'',hours:1};ownerDrafts.set(draftKey,draft);const draftStale=draft.basedOn!==basedOn||draft.activeAdoption!==entry.currentAdoption;if(draftStale){const reload=el('button','载入当前目标后重新准备','outline');reload.type='button';reload.onclick=()=>{ownerDrafts.delete(draftKey);render();};append(card,el('p','目标已被另一决定更新，当前草稿暂不提交；原内容保留在本页。','small'),reload);}
    if(kind==='authority'){if(task?.available)card.append(scopeControlPanel(task)||el('p','此入口尚未配置本机停止操作；当前停止记录仍显示在任务页。','small'));if(!entry.currentAdoption){card.append(el('p','目标尚未采用；委托须等准确目标成立。','small'));card.append(ownerRequests(entry,kind));continue;}
      const panel=append(el('section',null,'note-card'),el('h3','准备本人停止或恢复决定'),el('p','适用于整个范围。准备只固定请求，须读取本人原来源后才生效；恢复一项不会恢复其他限制、撤销的权限或重发原任务。','small'));
      for(const c of entry.controls||[]){const name={implementation:'新增实施',investment:'新增投入',merge:'新合入'}[c.control],row=el('div',null,'report-row'),action=c.state==='stopped'?'open':'stopped',button=el('button','准备'+(action==='open'?'恢复':'停止')+name,'outline');button.type='button';button.disabled=pendingOwner.has(entry.source)||draftStale;button.onclick=()=>ownerAction(entry,'prepare',{kind:'control',adoption:entry.currentAdoption,control:c.control,state:action,expectedRevision:c.revision});append(row,append(el('div'),el('strong',name),el('p',(c.state==='stopped'?(c.verifiedOwnerStop?'本人已确认停止':'本机已登记停止'):'当前未停止；不等于动作已获授权')+' · 修订 '+c.revision,'small')),button);panel.append(row);}card.append(panel);
    }
    const form=el('form',null,'outcome-form');form.setAttribute('aria-label',kind==='goals'?'目标请求':'委托请求');
    if(kind==='goals'){
      for(const [field,labelText] of [['goals','要完成什么（每行一项）'],['nonGoals','这次不做什么'],['preserve','必须保留什么'],['acceptance','怎样确认完成'],['constraints','费用、权限与其他限制']]){const label=el('label',labelText),input=el('textarea');input.rows=field==='goals'||field==='acceptance'?3:2;input.required=field==='goals'||field==='acceptance';input.value=draft.body[field].join('\n');input.oninput=()=>{draft.body[field]=input.value.split('\n').map(x=>x.trim()).filter(Boolean);};label.append(input);form.append(label);}
    }else{
      const roleLabel=el('label','执行角色'),roles=el('select');for(const [value,text] of [['implementer','实现者'],['receiver','接收审核者'],['secretary','秘书'],['coordinator','协调者'],['background','后台执行']]){const option=el('option',text);option.value=value;roles.append(option);}roles.value=draft.role;roles.onchange=()=>draft.role=roles.value;roleLabel.append(roles);form.append(roleLabel);
      const actions=append(el('fieldset'),el('legend','允许的动作'));for(const [value,text] of [['implement','修改限定文件'],['test','运行测试'],['receive','接收审核'],['publish','发布正式结果'],['merge','合入'],['coordinate','协调任务']]){const label=el('label'),input=el('input');input.type='checkbox';input.checked=draft.actions.includes(value);input.onchange=()=>{draft.actions=input.checked?[...draft.actions,value]:draft.actions.filter(a=>a!==value);};append(label,input,el('span',text));actions.append(label);}form.append(actions);
      for(const [field,labelText] of [['paths','允许修改的相对路径（每行一项）'],['resourceRefs','已登记资源引用（没有则留空）']]){const label=el('label',labelText),input=el('textarea');input.rows=2;input.value=draft[field];input.oninput=()=>draft[field]=input.value;label.append(input);form.append(label);}
      const label=el('label','有效小时数'),hours=el('input');hours.type='number';hours.min='1';hours.max='744';hours.value=draft.hours;hours.oninput=()=>{draft.hours=Number(hours.value);if(Number.isFinite(draft.hours)&&draft.hours>0)draft.expiresAt=new Date(Date.now()+draft.hours*3600000).toISOString();};label.append(hours);form.append(label);form.append(el('p','仅适用于当前目标分支 '+entry.target+'；准备请求不会启动模型或修改代码。','small'));
    }
    const button=el('button',kind==='goals'?'保存目标请求':'保存委托请求','outline');button.type='submit';button.disabled=pendingOwner.has(entry.source)||draftStale;form.append(button);
    form.onsubmit=e=>{e.preventDefault();if(button.disabled)return;const body=kind==='goals'?{kind:'goal',scopeVersion:draft.scopeVersion,body:draft.body,previousAdoption:draft.basedOn,activeAdoption:draft.activeAdoption}:{kind:'delegate',adoption:draft.basedOn,roles:[draft.role],actions:draft.actions,paths:draft.paths.split('\n').map(x=>x.trim()).filter(Boolean),resourceRefs:draft.resourceRefs.split('\n').map(x=>x.trim()).filter(Boolean),expiresAt:draft.expiresAt};void ownerAction(entry,'prepare',body);};append(card,form,kind==='goals'?baselinePreparationPanel(entry):null,ownerRequests(entry,kind),kind==='goals'?scopeFollowupPanel(entry):null);
  }return page;
}
async function openAssessmentReport(entry,assessment){
  const nonce=++reportNonce;$('report-title').textContent=entry.batch.title+' · 独立领域判断';$('report-meta').textContent='读取准确原报告…';$('report-body').textContent='';$('report-raw').textContent='';$('report-original').hidden=true;$('report-original').open=false;showWorkbenchReport();
  try{const r=await api('/api/delivery-report/'+entry.id+'/'+encodeURIComponent(assessment.id));if(nonce!==reportNonce||!$('report-dialog').open)return;const result=r.result,j=result.report;$('report-meta').textContent=(result.executionKind==='fixture'?'明确进程夹具，非真实模型':'原模型捕获')+' · 会话 '+result.sessionId+' · 输入证据 '+r.inputEvidenceSha256+' · 判断不代表本人接受';$('report-body').textContent=j?[j.report,...j.coverage.map(c=>'场景 '+c.scenario+'：'+({pass:'判断通过',reject:'判断退回',needs_evidence:'判断需补证据'}[c.verdict]||c.verdict)+'\n方法：'+c.method+'\n依据：'+c.reason+'\n原件：'+c.evidence.join('、')),'限制：\n'+j.limitations.join('\n')].join('\n\n'):'原最终输出已保存，但格式无效，未形成可用领域判断。\n'+readableReason(result.invalidReason);$('report-raw').textContent=r.rawFinal;$('report-original').hidden=false;}catch(e){if(nonce===reportNonce)$('report-body').textContent='原判断无法读取：'+readableReason(e.message);}
}
async function deliveryAction(entry,action,body){
  const notify=projectNotifier();
  if(pendingOutcomes.has(entry.id))return;pendingOutcomes.add(entry.id);render();
  try{const response=await workspaceFetch('/api/delivery/'+entry.id+'/'+action,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'}),result=await response.json();if(!response.ok)throw new Error(result.error||'成果决定未完成');await refresh();notify(action==='prepare'?'固定决定请求已保存；尚未代表本人采用。请核对下方的原来源确认内容。':result.duplicate?'已读回原决定，未再次读取远端来源。':result.executionKind==='fixture'?'隔离示例来源已核对并保存；不代表真实本人决定。':'本人原来源已核对，决定和原证据已保存。');}
  catch(e){await refresh();const text={delivery_outcome_evidence_changed:'证据已更新，请核对新的结果后重新准备决定。',delivery_outcome_previous_changed:'已有较新的决定，请先核对原记录。',delivery_outcome_current_batch_required:'本批版本、材料或采用范围已变化，旧请求不能继续。',shared_account_is_not_owner_confirmation:'当前来源与执行者是同一身份，不能作为独立本人确认。'}[e.message]||readableReason(e.message);notify('决定未改变：'+text);}finally{pendingOutcomes.delete(entry.id);render();}
}
const pendingBatchPreparation=new Set(),batchDrafts=new Map();
const batchMember=m=>({source:m.source,packet:m.packet,fingerprint:m.fingerprint});
const batchEligible=m=>m.current&&m.ownerAvailable&&m.currentScope?.kind==='adopt_scope'&&m.currentScope.scopeVersion===m.scope.version&&m.currentAdoption;
function batchDraft(m){return {requestId:'batch-'+crypto.randomUUID(),anchor:m.source,title:'',issue:m.issue,previous:null,adoption:m.currentAdoption,members:[batchMember(m)],scenarios:[{id:'scenario-1',title:'',expected:'',sources:[m.source]}]};}
async function registerBatch(group,d){
  const notify=projectNotifier();
  if(pendingBatchPreparation.has(group.source))return;pendingBatchPreparation.add(group.source);render();
  try{const {anchor,...body}=d,response=await workspaceFetch('/api/delivery-preparation/'+anchor+'/register',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'}),r=await response.json();if(!response.ok)throw new Error(r.error||'delivery_preparation_failed');await refresh();batchDrafts.delete(group.source);notify(r.duplicate?'已查回同一批固定材料，没有重复登记或执行。':'成果材料已固定并加入下方原成果记录；尚未运行测试、调用模型或取得本人接受。');}
  catch(e){await refresh();notify('成果准备未完成：'+readableReason(e.message));}finally{pendingBatchPreparation.delete(group.source);render();}
}
function batchPreparationView(){
  const out=el('section');for(const group of state.deliveryPreparation||[]){const box=append(el('section',null,'panel delivery-card'),el('h2','从当前任务准备一批成果'),el('p','只选择本入口原任务及其明确后续工作。目标和非目标来自准确采用记录；准备固定材料，验证、独立判断和本人接受另行记录。','small'));out.append(box);
    if(!group.available){box.append(el('p','原来源待核：'+readableReason(group.reason),'small'));continue;}const options=group.members.filter(batchEligible);if(!options.length){box.append(el('p','当前所选任务还没有与其范围一致的有效目标采用。新目标可先在“目标与边界”准备原负责人的后续工作；缺本人来源时仍保留原记录。','small'));continue;}
    const d=batchDrafts.get(group.source)||batchDraft(options.at(-1));batchDrafts.set(group.source,d);const anchor=group.members.find(m=>m.source===d.anchor),compatible=group.members.filter(m=>batchEligible(m)&&m.currentAdoption===anchor?.currentAdoption&&m.candidate.repository===anchor?.candidate.repository),stale=!anchor||!batchEligible(anchor)||anchor.currentAdoption!==d.adoption||d.members.some(v=>{const m=compatible.find(m=>m.source===v.source);return !m||m.packet!==v.packet||m.fingerprint!==v.fingerprint;});
    const form=el('form',null,'outcome-form');form.setAttribute('aria-label','固定成果准备');box.append(form);const anchorLabel=el('label','本批目标对应的任务'),select=el('select');for(const m of options){const o=el('option',m.title+' · '+m.scope.version+' · '+m.candidate.H.slice(0,8));o.value=m.source;select.append(o);}select.value=d.anchor;select.onchange=()=>{const m=options.find(m=>m.source===select.value);d.anchor=m.source;d.adoption=m.currentAdoption;d.members=[batchMember(m)];for(const s of d.scenarios)s.sources=[m.source];render();};anchorLabel.append(select);form.append(anchorLabel);
    if(d.previous)form.append(el('p','正在准备所选成果的下一版。原版本、验证和本人决定继续保留；不会转移旧版通过结论。','small'));
    for(const [field,label,max] of [['title','本批成果名称',160],['issue','所属 Issue 编号',null]]){const l=el('label',label),input=el('input');input.type=field==='issue'?'number':'text';input.required=true;if(max)input.maxLength=max;else{input.min='1';input.step='1';}input.value=d[field];input.oninput=()=>d[field]=field==='issue'?Number(input.value):input.value;l.append(input);form.append(l);}
    if(anchor?.currentScope){const scope=append(el('details'),el('summary','核对本批采用的目标与非目标'));for(const [key,label] of [['goals','目标'],['nonGoals','不包含']]){scope.append(el('h3',label));const list=el('ul');anchor.currentScope.body[key].forEach(v=>list.append(el('li',v)));scope.append(list);}form.append(scope);}
    const members=append(el('fieldset'),el('legend','本批包含哪些已选任务'));for(const m of compatible){const label=el('label'),check=el('input');check.type='checkbox';check.checked=d.members.some(v=>v.source===m.source);check.disabled=m.source===d.anchor;check.onchange=()=>{d.members=check.checked?[...d.members,batchMember(m)]:d.members.filter(v=>v.source!==m.source);for(const s of d.scenarios)s.sources=s.sources.filter(id=>d.members.some(m=>m.source===id));render();};append(label,check,el('span',m.title+' · '+m.candidate.targetRef+' · '+m.candidate.H.slice(0,8)));members.append(label);}form.append(members);
    if(stale){const reload=el('button','核对并载入当前成员材料','quiet');reload.type='button';reload.onclick=()=>{if(!anchor||!batchEligible(anchor))return;d.adoption=anchor.currentAdoption;d.members=d.members.map(v=>compatible.find(m=>m.source===v.source)).filter(Boolean).map(batchMember);if(!d.members.some(v=>v.source===d.anchor))d.members.unshift(batchMember(anchor));for(const s of d.scenarios)s.sources=s.sources.filter(id=>d.members.some(m=>m.source===id));render();};append(form,el('p','目标或成员材料已经变化。草稿保留，必须重新核对；旧材料不会静默换成新材料。','small'),reload);}
    d.scenarios.forEach((s,i)=>{const row=append(el('fieldset',null,'batch-scenario'),el('legend','验收场景 '+(i+1)));for(const [field,label,max] of [['title','场景名称',160],['expected','怎样确认这个场景完成',8192]]){const l=el('label',label),input=el(field==='title'?'input':'textarea');input.required=true;input.maxLength=max;input.value=s[field];if(field!=='title')input.rows=3;input.oninput=()=>s[field]=input.value;l.append(input);row.append(l);}row.append(el('p','该场景对应的成员','small'));for(const v of d.members){const m=group.members.find(m=>m.source===v.source),label=el('label',null,'batch-member-choice'),check=el('input');check.type='checkbox';check.checked=s.sources.includes(v.source);check.onchange=()=>{s.sources=check.checked?[...s.sources,v.source]:s.sources.filter(id=>id!==v.source);};append(label,check,el('span',m?.title||'原成员待核'));row.append(label);}if(d.scenarios.length>1){const remove=el('button','移除此草稿场景','quiet');remove.type='button';remove.onclick=()=>{d.scenarios.splice(i,1);render();};row.append(remove);}form.append(row);});
    const add=el('button','增加一个验收场景','quiet');add.type='button';add.disabled=d.scenarios.length>=52;add.onclick=()=>{d.scenarios.push({id:'scenario-'+crypto.randomUUID(),title:'',expected:'',sources:[d.anchor]});render();};form.append(add);const submit=el('button',d.previous?'固定下一版成果材料':'固定本批成果材料','outline');submit.type='submit';submit.disabled=stale||pendingBatchPreparation.has(group.source);form.append(submit);form.onsubmit=e=>{e.preventDefault();if(d.scenarios.some(s=>!s.sources.length)){notice('每个场景需选择至少一个已选成员。');return;}void registerBatch(group,d);};
    const reset=el('button','重新准备另一批成果','quiet');reset.type='button';reset.disabled=pendingBatchPreparation.has(group.source);reset.onclick=()=>{batchDrafts.delete(group.source);render();};form.append(reset);
  }return out;
}
function prepareBatchRevision(entry){const b=entry.batch,group=(state.deliveryPreparation||[]).find(g=>g.available&&g.members.some(v=>v.source===entry.source)&&b.members.every(m=>g.members.some(v=>v.item===m.item)));if(!group)return;const selected=b.members.map(m=>({...m,source:group.members.find(v=>v.item===m.item).source})),anchor=group.members.find(m=>m.item===b.members[0].item);batchDrafts.set(group.source,{requestId:'batch-'+crypto.randomUUID(),anchor:anchor.source,title:b.title,issue:b.issue,previous:b.batchSha256,adoption:anchor.currentAdoption,members:selected.map(({source,packet,fingerprint})=>({source,packet,fingerprint})),scenarios:b.scenarios.map(s=>({id:s.id,title:s.title,expected:s.expected,sources:s.members.map(item=>group.members.find(m=>m.item===item).source)}))});render();$('content').focus({preventScroll:false});}

const pendingDeliveryWork=new Set(),deliveryWorkDrafts=new Map(),deliveryWorkGrants=new Map();
async function deliveryWorkAction(entry,action,body){
  const notify=projectNotifier();
 if(pendingDeliveryWork.has(entry.id))return;pendingDeliveryWork.add(entry.id);render();
 try{const response=await workspaceFetch('/api/delivery-work/'+entry.id+'/'+action,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'}),r=await response.json();if(!response.ok)throw new Error(r.error||'delivery_execution_failed');await refresh();if(action==='prepare')deliveryWorkDrafts.delete(entry.id+':'+body.profile);notify(action==='prepare'?'准确执行请求已准备，尚未测试或发送模型；核对原来源授权后再执行。':action==='owner-apply'?'本次准确授权来源已核对；实际执行另看原运行记录。':'请求已交原执行器，正在核原任务或运行结果；登记不等于完成。');}catch(e){await refresh();notify('成果执行未完成：'+readableReason(e.message));}finally{pendingDeliveryWork.delete(entry.id);render();}
}
async function openDeliveryWorkReport(entry,r){
 const nonce=++reportNonce;$('report-title').textContent='成果核验 · 已保存原输出';$('report-meta').textContent='读取原运行…';$('report-body').textContent='';$('report-raw').textContent='';$('report-original').hidden=true;$('report-original').open=false;showWorkbenchReport();
 try{const value=await api('/api/delivery-work-report/'+entry.id+'/'+r.id);if(nonce!==reportNonce||!$('report-dialog').open)return;if(value.kind==='assessment'){$('report-meta').textContent=(value.executionKind==='fixture'?'明确进程夹具':'实际模型捕获')+' · '+(value.completeCapture?'完整捕获已核':'捕获待核')+' · '+(value.consumptionConfirmed?'消费已确认':'消费未确认，保留原输出')+' · 原文 SHA256 '+value.reportSha256;$('report-body').textContent=value.reportText;$('report-raw').textContent=value.report;}else{const s=value.state.result,original=value.originals.find(o=>o.sha256===s.reportSha256);$('report-meta').textContent=(s.demonstrationFixture?'明确隔离场景':'固定场景执行')+' · 原运行 '+s.run+' · '+(s.captureComplete?'完整捕获已核':'捕获有缺口')+' · 不等于本人接受';$('report-body').textContent=JSON.stringify({testedHead:s.testedHead,testedTree:s.testedTree,scenarios:s.scenarios,gaps:s.gaps},null,2);$('report-raw').textContent=original?.content||'原报告缺失';}$('report-original').hidden=false;}catch(e){if(nonce===reportNonce)$('report-body').textContent='原输出尚不可读：'+readableReason(e.message);}
}
function deliveryExecutionPanel(entry){
 const record=(state.deliveryExecution||[]).find(v=>v.batchId===entry.id);if(!record)return null;const panel=append(el('section',null,'note-card'),el('h3','验证与独立判断'),el('p','选择已配置的测试或判断能力。实际测试、角色结论和本人接受分别保存；报告不能提供新命令或权限。','small'));if(!record.available)return append(panel,el('p','执行来源待核：'+readableReason(record.reason),'small'));
 const b=entry.batch,current=b.currentVersion&&b.currentMaterials&&b.scope.currentAdoption;
 if(current)for(const profile of record.profiles){const draftKey=entry.id+':'+profile.id,initialMember=profile.members[0],eligibleFor=member=>profile.kind==='validation'?b.scenarios.filter(s=>s.members.length===1&&s.members[0]===member.item):b.scenarios;
   const d=deliveryWorkDrafts.get(draftKey)||{requestId:'execution-'+crypto.randomUUID(),profile:profile.id,memberSource:initialMember.source,evidenceSha256:b.evidenceSha256,scenarios:eligibleFor(initialMember).map(s=>s.id),validations:(b.validations||[]).filter(v=>v.phase==='recorded'&&v.terminalExecutionProven).map(v=>v.id),mappings:[],question:profile.kind==='assessment'?'根据所选场景的完整原件说明通过、退回或缺少的证据；不代替本人接受。':''};deliveryWorkDrafts.set(draftKey,d);const member=profile.members.find(m=>m.source===d.memberSource)||initialMember,eligible=eligibleFor(member),stale=d.evidenceSha256!==b.evidenceSha256,form=append(el('form',null,'outcome-form'),el('h3',profile.title),el('p',profile.kind==='validation'?'运行已配置的隔离测试并保留原输出；本动作不调用模型。':'由原受限执行器读取完整验证原件；该角色不执行测试、不签本人决定。','small'));form.setAttribute('aria-label',profile.kind==='validation'?'准备场景验证':'准备独立判断');
   const label=el('label','执行对应的成员'),select=el('select');for(const m of profile.members){const o=el('option',m.title);o.value=m.source;select.append(o);}select.value=d.memberSource;select.onchange=()=>{d.memberSource=select.value;d.scenarios=eligibleFor(profile.members.find(m=>m.source===select.value)).map(s=>s.id);d.mappings=[];render();};label.append(select);form.append(label);
   if(!eligible.length)form.append(el('p','此能力没有可匹配的单成员场景；核对批次成员及已配置测试能力。','small'));
   for(const s of eligible){const row=el('div',null,'report-row'),choice=el('label'),check=el('input');check.type='checkbox';check.checked=d.scenarios.includes(s.id);check.onchange=()=>{d.scenarios=check.checked?[...d.scenarios,s.id]:d.scenarios.filter(id=>id!==s.id);render();};append(choice,check,el('span',s.title));row.append(choice);if(profile.kind==='validation'&&check.checked){const label=el('label','固定检查工具'),tools=el('select');for(const t of profile.tools){const o=el('option',t.id+' · '+t.samples.length+' 个固定样本');o.value=t.id;tools.append(o);}const mapping=d.mappings.find(m=>m.scenario===s.id)||{scenario:s.id,tool:profile.tools[0].id,samples:profile.tools[0].samples};if(!d.mappings.some(m=>m.scenario===s.id))d.mappings.push(mapping);tools.value=mapping.tool;tools.onchange=()=>{const t=profile.tools.find(t=>t.id===tools.value);mapping.tool=t.id;mapping.samples=t.samples;};label.append(tools);row.append(label);}form.append(row);}
   if(profile.kind==='assessment'){const proof=append(el('fieldset'),el('legend','读取哪些实际验证原件'));for(const v of (b.validations||[]).filter(v=>v.phase==='recorded'&&v.terminalExecutionProven)){const label=el('label'),check=el('input');check.type='checkbox';check.checked=d.validations.includes(v.id);check.onchange=()=>d.validations=check.checked?[...d.validations,v.id]:d.validations.filter(id=>id!==v.id);append(label,check,el('span',v.id+' · '+(v.captureComplete?'捕获完整':'材料有限')));proof.append(label);}form.append(proof);const label=el('label','请判断者重点核对什么'),input=el('textarea');input.rows=3;input.maxLength=8192;input.required=true;input.value=d.question;input.oninput=()=>d.question=input.value;label.append(input);form.append(label);}
   if(stale){const reload=el('button','核对并采用当前证据集合','quiet');reload.type='button';reload.onclick=()=>{d.evidenceSha256=b.evidenceSha256;d.validations=d.validations.filter(id=>(b.validations||[]).some(v=>v.id===id&&v.phase==='recorded'&&v.terminalExecutionProven));render();};append(form,el('p','本批证据已经改变。草稿保留，明确核对后再准备。','small'),reload);}
   const submit=el('button',profile.kind==='validation'?'准备准确的场景验证':'准备准确的独立判断','outline');submit.type='submit';submit.disabled=stale||pendingDeliveryWork.has(entry.id)||!eligible.length;form.append(submit);form.onsubmit=e=>{e.preventDefault();if(!d.scenarios.length||profile.kind==='assessment'&&!d.validations.length){notice('请明确选择要核对的场景和原验证材料。');return;}void deliveryWorkAction(entry,'prepare',{...d,mappings:profile.kind==='validation'?d.mappings.filter(m=>d.scenarios.includes(m.scenario)):[]});};panel.append(form);
 }
 for(const r of record.executions){const phase=r.original.phase,labels={prepared_not_registered:'材料已准备，尚未启动验证',registered_not_started:'原验证已登记，尚未启动',prepared_not_started:'判断材料已准备，尚未发送',known_unstarted:'原执行已核实零输入',recorded:'原结果已保存',returned_invalid:'原输出保留，判断无效',closed_unstarted:'未发送请求已关闭',started_or_unknown:'原执行或结果待核'},box=append(el('section',null,'execution-card'),el('h3',r.profileTitle),el('p',(r.active?'本入口正在处理 · ':'')+(labels[phase]||phase),'small'));const problem=r.currentControllerProblem||r.problems?.at(-1)?.reason;if(problem)box.append(el('p',(r.currentControllerProblem?'本次入口待核：':'历史问题记录：')+readableReason(problem),'small'));
   const proposal=r.owner?.requests?.find(x=>x.proposalSha256===r.proposalSha256)?.proposal,grants=(r.owner?.requests||[]).filter(x=>x.applied&&!x.revoked&&Date.parse(x.proposal.expiresAt)>Date.now()&&x.proposal.adoption===proposal?.adoption&&(x.proposal.kind==='confirm_action'?x.proposalSha256===r.proposalSha256:x.proposal.kind==='delegate'&&x.proposal.roles.includes(proposal.performerRole)&&x.proposal.actions.includes(proposal.request.action)&&x.proposal.targets.includes(proposal.request.target)&&proposal.request.resourceRefs.every(ref=>x.proposal.resourceRefs.includes(ref))));const key=entry.id+':'+r.id;let chosen=deliveryWorkGrants.get(key);if(!grants.some(g=>g.proposalSha256===chosen))chosen=grants.find(g=>g.proposalSha256===r.proposalSha256)?.proposalSha256||grants[0]?.proposalSha256;if(chosen)deliveryWorkGrants.set(key,chosen);
   if(grants.length){const label=el('label','本次使用的已记录授权'),select=el('select');grants.forEach(g=>{const o=el('option',g.proposal.kind==='delegate'?'已有范围委托':'本次准确动作确认');o.value=g.proposalSha256;select.append(o);});select.value=chosen;select.onchange=()=>deliveryWorkGrants.set(key,select.value);label.append(select);box.append(label);}
   const actions=el('div',null,'actions'),unstarted=['prepared_not_registered','registered_not_started','prepared_not_started','known_unstarted'].includes(phase),ended=['recorded','returned_invalid','closed_unstarted'].includes(phase);
   if(unstarted){const investmentStopped=(r.owner?.controls||[]).some(c=>c.control==='investment'&&c.state==='stopped');if(investmentStopped)box.append(el('p','本范围已停止新增投入；这份原请求保持未发送。可查原材料，先在“委托与停止”恢复该范围后再按原授权继续。','small'));const run=el('button',r.kind==='validation'?'运行这次场景验证':'发送这次独立判断','outline');run.type='button';run.disabled=pendingDeliveryWork.has(entry.id)||r.active||!current||!r.profileAvailable||!chosen||investmentStopped;run.onclick=()=>deliveryWorkAction(entry,'run',{execution:r.id,authorization:deliveryWorkGrants.get(key)});actions.append(run);}
   if(phase!=='prepared_not_registered'){const read=el('button','核对原运行','quiet');read.type='button';read.disabled=pendingDeliveryWork.has(entry.id)||r.active;read.onclick=()=>deliveryWorkAction(entry,'reconcile',{execution:r.id});actions.append(read);}
   if(!ended&&['registered_not_started','prepared_not_started','known_unstarted'].includes(phase)){const close=el('button','核清并关闭未发送请求','quiet');close.type='button';close.disabled=pendingDeliveryWork.has(entry.id)||r.active;close.onclick=()=>deliveryWorkAction(entry,'close-unstarted',{execution:r.id});actions.append(close);}
   if(r.run||r.original.run){const report=el('button','查看这次保存的原输出','quiet');report.type='button';report.onclick=()=>openDeliveryWorkReport(entry,r);actions.append(report);}box.append(actions);
   const requests=(r.owner?.requests||[]).filter(x=>x.proposalSha256===r.proposalSha256&&!x.applied);if(requests.length){const owner={...r.owner,source:key,requests};box.append(ownerRequests(owner,'authority',async(_o,action,request)=>{if(action!=='apply')return;pendingOwner.add(key);try{await deliveryWorkAction(entry,'owner-apply',{execution:r.id,...request});}finally{pendingOwner.delete(key);render();}}));}panel.append(box);
 }
 return panel;
}

function deliveryView(){
  const n=el('div');n.append(intro('成果与验收','每批成果保留明确目标、实际验证和本人决定。场景通过、成果接受与后续合入分别记录。'));n.append(batchPreparationView());
  for(const entry of state.deliveries||[]){const card=el('section',null,'panel delivery-card');n.append(card);if(!entry.available){append(card,el('h2','成果来源待核'),el('p',readableReason(entry.reason),'small'));continue;}const b=entry.batch,last=b.outcomes.at(-1);append(card,append(el('div',null,'panel-head'),append(el('div'),el('span',b.id+' · 第 '+b.revision+' 版','eyebrow'),el('h2',b.title)),pill(b.userOutcomeAccepted?acceptedOutcomeLabel(b):b.acceptedWithinRecordedSource?'示例来源已接受':'尚无当前本人接受',b.userOutcomeAccepted?'':'neutral')));
    if(b.currentVersion&&(state.deliveryPreparation||[]).some(g=>g.available&&g.members.some(v=>v.source===entry.source)&&b.members.every(m=>g.members.some(v=>v.item===m.item)))){const revision=el('button','准备本批下一版','quiet');revision.type='button';revision.onclick=()=>prepareBatchRevision(entry);card.append(revision);}
    if(!b.currentVersion||!b.currentMaterials||b.scope.adoption&&!b.scope.currentAdoption)card.append(el('p','本批材料或范围已变化，旧记录作为历史保留。','small'));
    const goals=el('ul',null,'delivery-goals');b.goals.forEach(g=>goals.append(el('li',g)));append(card,el('h3','本批要交付的成果'),goals);
    if(b.nonGoals.length){const d=append(el('details'),el('summary','本批不包含的内容')),list=el('ul');b.nonGoals.forEach(g=>list.append(el('li',g)));d.append(list);card.append(d);}
    append(card,append(el('div',null,'section-title delivery-section'),el('h3','场景验证'),pill(b.scenarioAssertionsPassed?'已记录的检查通过':'仍有未通过或待核项',b.scenarioAssertionsPassed?'':'wait')));
    for(const s of b.scenarios){const proof=b.scenarioEvidence.find(x=>x.scenario===s.id),label=proof.executionVerified?(proof.passed?'实际检查通过':'实际检查未通过'):proof.phase==='not_executed'?'尚未执行验证':'结果仍待核实',row=el('div',null,'report-row');append(row,append(el('div'),el('strong',s.title),el('p',s.expected),proof.demonstrationFixture?el('p','明确隔离示例；不作为真实业务场景完成。','small'):null),pill(label,proof.passed===true?'':'wait'));card.append(row);}
    card.append(deliveryExecutionPanel(entry)||el('span'));
    if(b.assessments?.length){const judgments=append(el('section',null,'collaboration'),el('h3','独立领域判断'),el('p','判断者解释所选场景的原证据，不替代实际执行或本人接受。每份报告保留当时的准确输入。','small'));for(const a of b.assessments){const row=el('div',null,'report-row'),left=el('div'),label={recorded:'完整判断已保存',returned_invalid:'原输出无效',started_or_unknown:'原执行或结果待核',prepared_not_started:'已准备，尚未发送',known_unstarted:'已核实未发送，可继续或关闭原请求',closed_unstarted:'未发送请求已关闭'}[a.phase]||a.phase;append(left,el('strong',(a.executionKind==='fixture'?'示例 · ':'')+label),el('p','所选场景：'+a.requestedScenarios.join('、'),'small'),a.verdict?el('p','判断：'+({pass:'通过',reject:'退回',needs_evidence:'补证据'}[a.verdict]||a.verdict),'small'):null);row.append(left);if(a.finalSha256){const button=el('button','阅读完整判断','outline');button.type='button';button.onclick=()=>openAssessmentReport(entry,a);row.append(button);}judgments.append(row);}card.append(judgments);}
    const facts=el('dl',null,'facts');fact(facts,'固定批次',b.batchSha256,true);fact(facts,'本次证据集合',b.evidenceSha256,true);card.append(append(el('details'),el('summary','核对固定批次与证据摘要'),facts));
    const shared=sharedAccountNote(last?.ownerApprovalMode?last:b.scope);if(shared)card.append(shared);if(last){const box=el('div',null,'note-card');append(box,el('h3',(last.executionKind==='fixture'?'示例来源 · ':last.ownerApprovalMode==='shared_account'?'共享账号本人来源 · ':'本人来源 · ')+(outcomeLabels[last.proposal.outcome]||last.proposal.outcome)),el('p',last.proposal.rationale),el('p',last.revoked?'该决定已撤销，历史保留。':!last.sourceOriginalsVerified?'原来源待核：'+readableReason(last.reason):b.currentOutcome?'对应当前批次与证据；本次查看未重新读取远端。':'该决定对应旧材料或旧证据，继续保留。','small'));card.append(box);}
    if(b.outcomes.length>1){const history=append(el('details'),el('summary','历史成果决定（'+b.outcomes.length+'）'));for(const o of [...b.outcomes].reverse())append(history,append(el('div',null,'report-row'),append(el('div'),el('strong',(o.executionKind==='fixture'?'示例 · ':o.ownerApprovalMode==='shared_account'?'共享账号 · ':'')+outcomeLabels[o.proposal.outcome]),el('p',o.proposal.rationale),el('p',date(o.recordedAt)+(o.revoked?' · 已撤销':'')+(!o.sourceOriginalsVerified?' · 原来源待核':''),'small'))));card.append(history);}
    if(entry.canPrepare){const draft=outcomeDrafts.get(entry.id)||{outcome:'needs_evidence',rationale:''};outcomeDrafts.set(entry.id,draft);const form=el('form',null,'outcome-form'),select=el('select'),reason=el('textarea'),submit=el('button','准备固定决定','outline');select.id='outcome-choice-'+entry.id;reason.id='outcome-reason-'+entry.id;for(const [v,label] of Object.entries(outcomeLabels)){const option=el('option',label);option.value=v;select.append(option);}select.value=draft.outcome;select.onchange=()=>draft.outcome=select.value;reason.value=draft.rationale;reason.rows=3;reason.maxLength=4096;reason.required=true;reason.oninput=()=>draft.rationale=reason.value;const choiceLabel=el('label','对本批成果的决定'),reasonLabel=el('label','理由与需要处理的事项');choiceLabel.htmlFor=select.id;reasonLabel.htmlFor=reason.id;submit.type='submit';submit.disabled=pendingOutcomes.has(entry.id);append(form,el('h3','准备本人决定'),choiceLabel,select,reasonLabel,reason,el('p','准备只保存请求。采用时另核本人原来源；“停止后续投入”影响本批所属范围。','small'),submit);form.onsubmit=e=>{e.preventDefault();void deliveryAction(entry,'prepare',{outcome:select.value,rationale:reason.value,evidenceSha256:b.evidenceSha256,previousOutcome:b.latestOutcomeDecision});};card.append(form);}
    else if(state.mode!=='read_only')card.append(el('p','需先具备当前批次材料和有效本人范围来源，才可准备成果决定。','small'));
    const pending=(entry.requests||[]).filter(r=>!r.applied);for(const r of pending){const box=el('div',null,'outcome-request');card.append(box);if(!r.available){append(box,el('h3','原决定请求待核'),el('p',readableReason(r.reason),'small'));continue;}append(box,el('h3','待确认 · '+outcomeLabels[r.proposal.outcome]),el('p',r.proposal.rationale,'small'));const details=append(el('details'),el('summary','核对本人原来源的确认内容'),el('pre',r.ownerComment,'outcome-original'));const link=el('a','打开本人决定所在 Issue ↗');link.href='https://github.com/'+r.repository+'/issues/'+r.issue;link.target='_blank';link.rel='noreferrer noopener';append(details,link,el('p','由配置的本人身份确认上述固定请求；页面不会代发。','small'));box.append(details);
      if(!r.current){box.append(el('p','批次、证据或前一决定已变化，此请求保留为历史。','small'));continue;}
      if(state.mode!=='read_only'){const form=el('form',null,'outcome-source'),input=el('input'),button=el('button','读取并核对本人决定','outline'),label=el('label','本人确认评论编号');input.id='outcome-comment-'+r.proposalSha256;label.htmlFor=input.id;input.type='text';input.inputMode='numeric';input.pattern='[1-9][0-9]*';input.required=true;input.value=outcomeComments.get(r.proposalSha256)||'';input.oninput=()=>outcomeComments.set(r.proposalSha256,input.value);button.type='submit';button.disabled=pendingOutcomes.has(entry.id);append(form,label,input,button);form.onsubmit=e=>{e.preventDefault();const commentId=Number(input.value);if(!Number.isSafeInteger(commentId)||commentId<=0){notice('请填写准确的本人评论编号。');return;}void deliveryAction(entry,'apply',{proposalSha256:r.proposalSha256,commentId});};box.append(form);}}
  }return n;
}
function metric(number, label, note) { return append(el('div', null, 'metric'), el('strong', number), el('span', label), el('small', note)); }
function openTask(id) { selected = id; view = 'tasks'; render(); $('content').focus({ preventScroll: true }); }
function card(t) {
  const [label, kind] = statusOf(t), n = el('button', null, 'task-card'); n.type = 'button'; n.dataset.task = t.id; n.dataset.stage = label; n.onclick = () => openTask(t.id);
  const replies=(t.collaboration?.messages||[]).filter(r=>r.available&&r.current).flatMap(r=>r.messages).filter(m=>m.state==='Reply').length;
  append(n, append(el('div', null, 'card-top'), el('span', t.available ? t.composition ? '固定组合 · ' + t.composition.subject.members.length + ' 个成员' : taskSourceLabel(t) : '本地来源', 'pr'), pill(label, kind)), el('h3', t.title), el('p', t.available ? t.candidate.repository + ' · ' + t.candidate.targetRef : '当前来源不可用，未将空记录当作完成。', 'sub'), append(el('div', null, 'card-bottom'), el('span', t.available ? 'H ' + t.candidate.H.slice(0, 8) + ' · 接收判断 ' + t.operations.filter(o => o.judgment).length + ' · 协作回复 '+replies : t.error), el('span', '↗', 'arrow'))); return n;
}
function ownerOverview(){
  const owners=state.ownerControls||[],deliveries=state.deliveries||[];if(!owners.length&&!deliveries.length)return null;
  const section=el('section'),grid=el('div',null,'task-grid');append(section,append(el('div',null,'section-title'),el('h2',state.project?'本项目目标与成果':'本批目标与成果'),el('span','采用、验证和控制分别记录')),grid);
  const open=(label,next)=>{const button=el('button',label,'outline');button.type='button';button.onclick=()=>{view=next;render();$('content').focus({preventScroll:true});};return button;},groups=new Map();
  for(const o of owners){if(!o.available){grid.append(append(el('div',null,'note-card'),el('h3',state.tasks.find(t=>t.id===o.source)?.title||o.source),el('p','本人记录当前不可读：'+readableReason(o.reason)),open('查看目标来源','goals')));continue;}
    // Equal labels from different local sources do not imply equal decisions.
    // Only identical adopted content and observed controls share one card.
    const identity=JSON.stringify([o.recordSourceId||o.source,o.repository,o.issue,o.scopeId,o.currentAdoption,o.currentScope,o.controls,o.requests]);let g=groups.get(identity);if(!g){g={entry:o,sources:[],sourceIds:[],requests:new Map(),oldTaskScope:false};groups.set(identity,g);}g.sources.push(state.tasks.find(t=>t.id===o.source)?.title||o.source);g.sourceIds.push(o.source);for(const r of o.requests)g.requests.set(r.proposalSha256,r);if(o.currentScope&&o.taskScope.version!==o.currentScope.scopeVersion)g.oldTaskScope=true;
  }
  for(const g of groups.values()){const o=g.entry,scope=o.currentScope,card=append(el('div',null,'note-card'),el('h3',scope?'已记录的目标 · '+scope.scopeVersion:'目标尚未采用'),el('p',g.sources.join('、'),'small'));
    if(o.executionKind==='fixture')card.append(pill('隔离示例来源','neutral'));const shared=sharedAccountNote(o);if(shared)card.append(shared);
    if(scope){const goals=el('ul');scope.body.goals.slice(0,3).forEach(text=>goals.append(el('li',text)));card.append(goals);if(scope.body.goals.length>3)card.append(el('p','另有 '+(scope.body.goals.length-3)+' 项，完整目标保留在原入口。','small'));if(scope.body.nonGoals.length)card.append(el('p','本批不做：'+scope.body.nonGoals.slice(0,2).join('；')+(scope.body.nonGoals.length>2?'（其余见完整边界）':''),'small'));}
    if(g.oldTaskScope){const prepared=new Set((state.scopeFollowups||[]).filter(s=>g.sourceIds.includes(s.source)).flatMap(s=>s.followups||[]).filter(f=>f.adoption===o.currentAdoption).map(f=>f.task)).size;card.append(el('p',prepared?'原任务保留旧范围；已登记 '+prepared+' 项对应新目标的后续工作，执行与授权见目标入口。':'部分所选任务仍绑定旧范围；新目标不自动改写其原执行，后续工作尚待准备。','small'));}
    const stopped=o.controls.filter(c=>c.state==='stopped').map(c=>({implementation:'新增实施',investment:'新增投入',merge:'新合入'}[c.control]));card.append(el('p',stopped.length?'当前停止：'+stopped.join('、'):'当前没有登记停止项；执行权限仍须单独核对。'));
    const pending=[...g.requests.values()].filter(r=>!r.applied).length;if(pending)card.append(el('p','已保存 '+pending+' 份尚未采用的请求；草稿不代表本人决定。','small'));
    append(card,append(el('div',null,'actions'),open('查看完整目标与边界','goals'),open('查看委托与控制','authority')));grid.append(card);
  }
  for(const d of deliveries){const b=d.batch,card=append(el('div',null,'note-card'),el('h3',b?.title||'成果来源待核'));
    if(!d.available||!b)card.append(el('p','当前成果记录不可读：'+readableReason(d.reason||'source_unavailable')));
    else{const last=b.outcomes.at(-1);card.append(el('p',b.userOutcomeAccepted?'当前成果：'+acceptedOutcomeLabel(b):b.currentOutcome&&last?(last.executionKind==='fixture'?'示例来源 · ':'原本人记录 · ')+(outcomeLabels[last.proposal.outcome]||last.proposal.outcome):'当前批次尚无适用的本人决定'));
      card.append(el('p',b.scenarioAssertionsPassed?'已记录场景检查通过；不代替成果接受或启用。':'场景仍有未通过或待核项，完整证据见原成果入口。','small'));if(!b.currentVersion||!b.currentMaterials)card.append(el('p','批次版本或材料已变化，原判断按历史保留。','small'));}
    card.append(open('查看成果与完整证据','deliveries'));grid.append(card);
  }return section;
}
function overview() {
  if(entryInfo?.projectWork&&state.project&&!state.tasks.length)return append(el('div'),intro(state.project.repository.fullName,'当前项目的工作、报告与秘书。'),projectWorkLauncher(),state.project.unresolvedSourceCount?el('p','原任务来源暂不可读，历史状态尚未核清；原记录保留。','github-error'):null);
  if(state.project&&!state.tasks.length){const page=append(el('div'),intro(state.project.repository.fullName,'当前项目的任务、报告、协作与秘书。')),box=append(el('section',null,'panel'),el('h2','这个项目尚无已关联的同序任务'),el('p',state.project.unresolvedSourceCount?'部分本机来源尚无法核实，不能据此断定历史任务为空。':'GitHub 的 Issues 和 PR 可以查看；同序执行产生的任务和报告会保留在对应项目中。'),el('p','不会显示其他项目的任务或测试样例，也不会因选择项目自动创建执行。','small')),button=el('button','查看本项目 Issues 与 PR','outline');button.onclick=()=>{void enterView('github');};box.append(button);page.append(box);return page;}

  const valid = state.tasks.filter(t => t.available), allOps = valid.flatMap(t => t.operations), current = allOps.filter(o => o.currentPacket && o.stage === 'returned'), waiting = allOps.filter(o => !['returned', 'historical_result'].includes(o.stage) && (o.currentPacket || o.stage !== 'returned_invalid'));
  const messages=valid.flatMap(t=>(t.collaboration?.messages||[]).filter(r=>r.available&&r.current&&!(t.developmentTask?.inbox||[]).some(i=>i.run===r.run&&i.phase==='interrupted_closed')).flatMap(r=>r.messages)),replies=messages.filter(m=>m.state==='Reply').length,pending=messages.filter(m=>m.state!=='Reply'&&!m.continuedIn).length;
  const inboxPending=valid.reduce((count,t)=>{const represented=new Set((t.collaboration?.messages||[]).filter(r=>r.available&&r.current).flatMap(r=>r.messages.map(m=>r.run+':'+m.id)));return count+(t.developmentTask?.inbox||[]).filter(r=>!['returned','cancelled','interrupted_closed'].includes(r.phase)&&!represented.has(r.run+':'+r.id)).length;},0);
  const scopeTasks=[...new Map((state.scopeFollowups||[]).flatMap(s=>(s.followups||[]).map(f=>[JSON.stringify([f.owner?.recordSourceId||s.source,f.task]),f]))).values()],scopeReturned=scopeTasks.filter(f=>f.inbox.find(r=>r.id===f.ownerRequest)?.phase==='returned').length,scopePending=scopeTasks.filter(f=>!['returned','cancelled','interrupted_closed'].includes(f.inbox.find(r=>r.id===f.ownerRequest)?.phase)).length;
  const overall=state.overallReviews||[],overallReturned=overall.filter(r=>r.available&&r.current&&r.phase==='review_recorded').length,overallPending=overall.filter(r=>!r.available||r.active||r.derivedPreparationProblem||r.phase!=='review_recorded'||r.resources.some(x=>!x.settled)).length;
  const n = el('div'); append(n, intro(state.title, state.goal, state.mode==='read_only'?state.project?'当前项目 · 只读':'所选原队列 · 只读':state.project?'当前项目 · 受控入口':'所选原队列 · 受控入口'),ownerOverview(), append(el('section', null, 'metrics'), metric(state.tasks.length, '已连接任务', valid.length + ' 项当前可读取'), metric(current.length+replies+overallReturned, '已返回的报告', '接收 '+current.length+' · 协作回复 '+replies+' · 复盘 '+overallReturned+'，不代表批准'), metric(waiting.length+pending+inboxPending+overallPending, '待核 / 尚未完成', '接收 '+waiting.length+' · 消息 '+pending+' · 其他负责人待办 '+inboxPending+' · 复盘 '+overallPending),scopeTasks.length?metric(scopeTasks.length,'新目标后续工作',scopeReturned+' 份完整回复 · '+scopePending+' 项待核'):null), append(el('div', null, 'section-title'), el('h2', '当前任务'), el('span', '选择任务查看完整报告')));
  const cards = el('section', null, 'task-grid'); state.tasks.forEach(t => cards.append(card(t))); n.append(cards);
  append(n, append(el('section', null, 'note-card'), el('h3', '结论与限制，一起保留'), el('p', '每份报告对应原候选与原操作。旧判断、首次失败、等待和恢复不会因为后来通过而消失。发布记录中的 pending 也不自动表示仍有模型在运行。')));
  const recent = state.events.slice(-4).reverse(); if (recent.length) append(n, append(el('div', null, 'section-title'), el('h2', '最近协作'), el('span', '来自原队列事件')), timeline(recent));
  return n;
}
function fact(list, title, value, mono = false) { append(list, el('dt', title), el('dd', value, mono ? 'mono' : '')); }
function executionText(x) {
  if (!x || x.state === 'not_dispatched') return '原执行版本：尚无派发记录';
  const kind = x.executionKind === 'fixture' ? '测试夹具 · ' : '';
  return kind + (x.state === 'recorded' ? '原执行：' + x.tool + ' ' + x.version + ' · 模型 ' + x.model + ' · 会话 ' + x.session : '原执行版本：未知，原登记证据不可得或校验未通过');
}
function publicationText(p) {
  const phase = value => ({ verified: '已读回', problem: '待核 / 异常', pending: '尚无读回证明' }[value] || '未知');
  return '发布记录：评论 ' + phase(p.comment) + ' · 状态 ' + phase(p.status) + (p.status === 'verified' ? ' · 原读回值 ' + p.recordedGithubState + '（' + date(p.recordedAt) + '，本次未刷新远端）' : ' · 拟发布值 ' + p.plannedGithubState + '（不代表已发送）') + (p.materialDigest === 'historical_derived_digest_mismatch' ? ' · 保留历史摘要差异' : '');
}
function collaborationView(t) {
  const n=el('section',null,'collaboration'),c=t.collaboration;if(!c)return n;
  const total=c.coordination.length+c.messages.length+c.repairs.length;if(!total)return n;
  append(n,append(el('div',null,'section-title'),el('h3','任务协作与实际执行'),el('span','同一队列的原始记录')));
  c.coordination.slice().reverse().forEach(a=>{const box=el('div',null,'execution-card');if(!a.available){append(box,pill('安排原件待核','wait'),el('p',a.error,'small'));n.append(box);return;}
    append(box,append(el('div',null,'label-line'),el('strong','安排 '+a.revision),pill(a.current?'当前安排':'历史安排',a.current?'':'neutral')));
    a.tasks.forEach(task=>{append(box,el('p','任务 '+task.id+' · 执行角色 '+task.actor,'small'),el('p',task.dispatch==='owner_backlog'?'已按角色顺序安排；尚无联络外部原负责人的证明。':'使用独立受管上下文处理，不代表接管外部原会话。','small'));
      task.stages.forEach(s=>append(box,el('p',({investigate:'调查',implement:'实施',test:'测试',receive:'接收',merge:'合入'}[s.stage]||s.stage)+'：'+(a.current&&s.phasePrerequisitesMet?'已满足登记的技术前置':'等待前置或属于历史安排')+(s.blockers.length?' · '+s.blockers.join('；'):''),'small')));});
    a.shared.forEach(s=>append(box,el('p','共享部分 '+s.id+'：'+s.agreed+'/'+s.requiredFeedback+' 项反馈适用'+(s.conflict?' · 有分歧':'')+(s.unknown?' · 有缺失或待核反馈':''),'small')));n.append(box);
  });
  c.repairs.forEach(r=>{const box=el('div',null,'execution-card');if(!r.available){append(box,pill('修复原件待核','wait'),el('p',r.error,'small'));n.append(box);return;}
    append(box,append(el('div',null,'label-line'),el('strong','受管修复'),pill(r.phase==='returned'?'结果已返回':'原运行待核',r.phase==='returned'?'':'wait')),el('p','操作 '+r.operation.slice(0,8)+(r.currentMaterial?' · 当前材料':' · 历史材料'),'small'));
    if(r.result){const x=r.result;append(box,el('p',(x.demonstrationFixture?'明确测试场景 · ':'')+(x.actualRepairPerformed?'已发生代码修改':'未登记实际修改'),'small'),el('p',(x.beforeH||'未知').slice(0,12)+' → '+(x.afterH||'未知').slice(0,12),'mono'),el('p','实际测试：'+(x.testsPassed?'通过':'未通过或未知')+' · 独立审核：'+(x.reviewVerdict||'未取得'),'small'));}
    if(r.resources.length)append(box,el('p','原资源结果：'+(r.resources.every(x=>x.settled)?'结算凭据匹配':'仍有未结算或未知结果'),'small'));n.append(box);
  });
  c.messages.slice().reverse().forEach(run=>{const box=el('div',null,'execution-card');if(!run.available){append(box,pill('消息原件待核','wait'),el('p',run.error,'small'));n.append(box);return;}
    append(box,append(el('div',null,'label-line'),el('strong','消息运行 '+run.run.slice(0,8)),pill(run.executionKind==='fixture'?'测试夹具':'真实模型记录','neutral'),pill(run.current?'当前材料':'历史材料',run.current?'':'neutral')));
    if((t.developmentTask?.inbox||[]).some(i=>i.run===run.run&&i.phase==='interrupted_closed'))box.append(el('p','该请求已明确结束，中断原件仍保留；没有把它计为完整回复。','small'));
    if(run.resourcesSettled!==null)append(box,el('p','原资源结算：'+(run.resourcesSettled?'本次结果凭据匹配':'未完成，保留原认领'),'small'));
    if(!run.messages.length)append(box,el('p','尚无实际发给本任务的消息；其他任务的回复不计为本任务完成。','small'));
    run.participants.forEach(p=>append(box,el('p',p.tool+' · '+p.id+' · '+(p.started?(p.ended?(p.completeCapture?'完整捕获已核':'执行结束，捕获待核'):'执行中或结束状态未知'):'尚未启动')+(p.sessionId?' · 会话 '+p.sessionId:''),'small wrap')));
    run.messages.forEach(m=>{const row=el('div',null,'report-row'),left=el('div'),label=run.closedUnstarted?'未发送请求已关闭，原记录保留':m.continuedIn?'原消息未发送，已由新上下文补齐':{Held:'待发送',Unknown:'发送或结果未知',Delivered:'已送达，等待完整回复',Refused:'明确拒绝',Reply:'完整回复已登记',Interrupted:'已观察到中断，不是完整回复'}[m.state]||'状态待核';append(left,el('strong',m.id+' → '+m.to),el('p',label+' · '+(m.continuedIn?'接续运行 '+m.continuedIn.slice(0,8):m.consumptionConfirmed?'已确认消费指定材料':'消费尚未确认'),'small'));row.append(left);if(m.replyRecorded){const b=el('button','阅读完整消息','outline');b.type='button';b.onclick=()=>openMessageReport(t,run,m);row.append(b);}box.append(row);});
    if(run.continuation)append(box,el('p','另有新上下文接续记录；不能据此认定原会话已恢复。','small'));n.append(box);
  });return n;
}
function taskView() {
  if(entryInfo?.projectWork&&state.project&&!state.tasks.length)return append(el('div'),intro('项目工作与完整报告','准备中的工作和已接回成果都保留在当前项目。'),projectWorkLauncher());
  if(!state.tasks.length)return append(el('div'),intro('任务与完整报告',state.project?.unresolvedSourceCount?'本机来源归属尚未核清，暂未列出任务和报告。':'当前项目尚无已关联的同序任务和报告。'),el('p','可先查看本项目的 Issues 与 PR；其他项目的历史记录不会混入这里。','empty'));
  if (!selected || !state.tasks.some(t => t.id === selected)) selected = state.tasks[0].id;
  const n = el('div'); n.append(intro('任务与完整报告', '查看准确候选、接收状态及报告原文。来源不可用时会明确显示缺口。'));
  const layout = el('div', null, 'task-layout'), picker = el('div', null, 'task-picker');
  state.tasks.forEach(t => { const b = el('button', t.title); b.type = 'button'; b.setAttribute('aria-pressed', String(t.id === selected)); b.append(el('small', t.available ? taskSourceLabel(t) + ' · ' + statusOf(t)[0] : '来源无法读取')); b.onclick = () => { selected = t.id; render(); }; picker.append(b); });
  const t = state.tasks.find(t => t.id === selected), panel = el('section', null, 'panel'); append(layout, picker, panel); n.append(layout);
  if (!t.available) { append(panel, el('h2', t.title), el('p', '当前来源无法读取：' + t.error, 'empty')); return n; }
  const [label, kind] = statusOf(t), head = append(el('div', null, 'panel-head'), append(el('div'), el('h2', t.title), el('p', t.candidate.repository + ' · ' + taskSourceLabel(t))), pill(label, kind)); panel.append(head);
  if (t.composition) append(panel, el('p', subjectText(t.composition.subject)), el('p', '独立接收对应整个固定组合。受测最终树：' + (t.composition.subject.testedTree || '未取得'), 'small'),compositionReviewPanel(t));
  else if(t.compositionReview)panel.append(compositionReviewPanel(t));
  else panel.append(formalReviewPanel(t.id));
  const facts = el('dl', null, 'facts'); fact(facts, '登记候选 H', t.candidate.H, true); fact(facts, '固定基线 B', t.candidate.B, true); fact(facts, '真实目标', t.candidate.targetRef); fact(facts, '来源观察', date(t.sourceObservedAt)); fact(facts, '本次查看', date(t.observedAt)); fact(facts, '登记范围', t.scope.id + ' / ' + t.scope.version); panel.append(facts);
  if (/^[\w.-]+\/[\w.-]+$/.test(t.candidate.repository) && Number.isSafeInteger(t.candidate.pr)) { const a = el('a', '查看原 PR ↗'); a.href = 'https://github.com/' + t.candidate.repository + '/pull/' + t.candidate.pr; a.target = '_blank'; a.rel = 'noreferrer noopener'; panel.append(a); }
  for(const entry of state.issueImplementations||[])for(const request of entry.requests)if(request.task===t.candidate.taskId){const row=append(el('div',null,'report-row'),append(el('div'),el('strong',request.status==='completed'?'受控实现已完成，待正式审核':request.stopped?'本次实施已请求停止':'受控实施原记录'),el('p',request.H1?'成果提交 '+request.H1.slice(0,12):request.reason?implementationReason(request.reason):'执行状态仍以原请求记录为准。','small')));const button=el('button',request.completeCapture?'查看原成果与全文':'查看保留现场','outline'),project=implementationKey();button.onclick=()=>openImplementationReport(entry.id,request,project);row.append(button);panel.append(row);}
  if (t.developmentTask) {
    const d = t.developmentTask, phases = {queued:'待处理',prepared:'已装配，尚未发送',waiting:'等待前置',active_or_unknown:'执行中或状态待核',unresolved:'原结果待恢复',returned:'完整回复已保存',cancelled:'已撤销未发送待办',interrupted:'已中断，原请求未完成',interrupted_closed:'已保留中断结果并结束请求'};
    panel.append(el('p', '开发任务保持原身份。只观察了指定文件；关联候选、测试结果与正式接受分别记录。', 'small'));
    const links=d.candidateLinks||[];
    if(!links.length)panel.append(el('p','尚未关联真实 PR 候选材料。','small'));
    for(const linked of links){const row=el('div',null,'report-row'),left=el('div');left.append(el('strong','PR #'+linked.pr+' · '+(linked.current?'对应当前已记录材料':'历史关联')));left.append(el('p','H '+linked.H+' · B '+linked.B+' · '+linked.target,'small'));if(linked.reason)left.append(el('p',readableReason(linked.reason),'small'));left.append(el('p','关联不授予接收、写入或合并权限；当前性基于原队列最近观察。','small'));row.append(left);if(/^[\w.-]+\/[\w.-]+$/.test(linked.repository)&&Number.isSafeInteger(linked.pr)&&linked.pr>0){const a=el('a','打开关联 PR ↗');a.href='https://github.com/'+linked.repository+'/pull/'+linked.pr;a.target='_blank';a.rel='noreferrer noopener';row.append(a);}panel.append(row);}

    const inbox=el('section',null,'panel');inbox.append(el('h3','负责人待办'));
    if (!d.inbox.length) inbox.append(el('p','尚未安排负责人调查。','small'));
    for (const r of d.inbox) inbox.append(append(el('div',null,'report-row'),append(el('div'),el('strong',r.id+' · '+(phases[r.phase]||r.phase)),el('p',r.actor+' / '+r.tool+' · '+(r.currentMaterial?'对应当前材料':'历史材料'),'small'),r.reason?el('p',r.reason,'small'):null,r.sessionId?el('p','实际会话 '+r.sessionId+' · '+(r.nativeSessionResumed?'准确续接原会话'+(r.resumedFrom?.messageId?' · 原请求 '+r.resumedFrom.messageId:''):'新上下文，未接管外部会话'),'small'):null)));
    panel.append(inbox);
  }
  append(panel,receptionPanel(t),scopeControlPanel(t),contactControls(t),returnWorkPanel(t),collaborationView(t));
  panel.append(append(el('div', null, 'section-title'), el('h3', '正式接收操作与报告'), el('span', t.operations.length + ' 条记录')));
  if (!t.operations.length) panel.append(el('p', '尚无正式接收操作记录。协作回复不自动成为接收判断。', 'small'));
  [...t.operations].reverse().forEach(o => {
    const stage = stages[o.stage] || ['阶段待核', 'wait'], text = o.judgment ? verdicts[o.judgment.verdict] || o.judgment.verdict : stage[0], row = el('div', null, 'report-row'), left = el('div');
    append(left, append(el('div', null, 'label-line'), el('strong', text), pill(o.currentPacket ? stage[0] : '历史材料', o.currentPacket ? stage[1] : 'neutral')), el('p', date(o.finishedAt || o.startedAt) + ' · 操作 ' + o.id.slice(0, 8) + ' · 材料包 ' + o.packet));
    if (o.consumedPrerequisite) left.append(el('p', '已返回准确上游报告的消费引用。', 'small'));
    left.append(el('p', executionText(o.nativeExecution), 'small'));
    if (o.subject) left.append(el('p', subjectText(o.subject) + ' · 组合判断，非逐成员放行', 'small'));
    if (o.publication) left.append(el('p', publicationText(o.publication), 'small'));
    if (o.correctionOf) left.append(el('p', '纠正原操作 ' + o.correctionOf + ' 的无效输出；原文保留。', 'small'));
    row.append(left); if (o.judgment || o.invalidOutput) { const b = el('button', o.invalidOutput ? '阅读无效原输出' : '阅读完整报告', 'outline'); b.type = 'button'; b.onclick = () => openReport(t, o); row.append(b); } panel.append(row);
  });
  const details = append(el('details'), el('summary', '已有停止状态与观察边界'));
  append(details, el('p', t.controls.length ? t.controls.map(c => ({ investment: '新增投入', implementation: '新增实施', merge: '新合并' }[c.kind] || c.kind) + '：' + (c.stopped ? '已登记停止' : '本机记录开放') + '（修订 ' + c.revision + '）').join('；') : '该任务范围没有登记停止条目。这不等于取得了额外权限。', 'small'), el('p', (state.scopeControls?.length?'本页仅能改变已配置的本机停止状态；不签署本人决定或执行生产动作。':'本页没有改写范围控制或生产动作的接口。')+'来源与测试观察来自不同时间，本次查看不刷新远端事实。', 'small')); panel.append(details); return n;
}
function timeline(events) {
  const list = el('div', null, 'timeline'); if (!events.length) return el('p', '尚无所选任务的协作记录。', 'empty');
  events.forEach(e => append(list, append(el('article', null, 'timeline-row'), el('time', date(e.observedAt)), el('span', null, 'timeline-line'), append(el('div'), el('strong', eventNames[e.kind] || '原操作事件'), el('p', e.title))))); return list;
}
const secretaryDrafts=new Map(),pendingSecretary=new Set(),pendingQueueActions=new Map();
const questionPhases={registered_not_sent:'问题已保存，尚未确认送出',submitted_or_unknown:'已有原捕获，结果仍待核实',completed:'完整回答已核实',closed_unstarted:'已核未发送并关闭'};
async function askSecretary(source,requestId,question){
  const notify=projectNotifier();
  if(pendingSecretary.has(source))return;pendingSecretary.add(source);render();
  try{const r=await workspaceFetch('/api/secretary/'+encodeURIComponent(source)+'/ask',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({requestId,question}),cache:'no-store'}),v=await r.json();if(!r.ok)throw new Error(v.error||'问题未登记');const draft=secretaryDrafts.get(source);if(draft&&draft.question===question)draft.id=v.requestId;await refresh();notify('已保存并核对原问题。是否已经发送、是否取得完整回答，以下方原记录为准。');}
  catch(e){await refresh();notify('提问尚未完成：'+readableReason(e.message));}finally{pendingSecretary.delete(source);render();}
}
async function closeSecretaryQuestion(source,id){
  const notify=projectNotifier();
  if(pendingSecretary.has(source))return;pendingSecretary.add(source);render();
  try{const r=await workspaceFetch('/api/secretary/'+encodeURIComponent(source)+'/close-unstarted',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({requestId:id}),cache:'no-store'}),v=await r.json();if(!r.ok)throw new Error(v.error||'原执行仍需核查');const draft=secretaryDrafts.get(source);if(draft?.id===id)draft.id=crypto.randomUUID();await refresh();notify('已核实未发送并保留原问题。现在可提交一个新请求；不会重发已关闭的原请求。');}
  catch(e){notify('原问题未关闭：'+readableReason(e.message));}finally{pendingSecretary.delete(source);render();}
}
async function openSecretaryReport(source,q){
  const nonce=++reportNonce;$('report-title').textContent='工作秘书 · 完整回答';$('report-meta').textContent='读取原捕获…';$('report-body').textContent='';$('report-raw').textContent='';$('report-original').hidden=true;$('report-original').open=false;showWorkbenchReport();
  try{const v=await api('/api/secretary-report/'+encodeURIComponent(source)+'/'+encodeURIComponent(q.requestId));if(nonce!==reportNonce||!$('report-dialog').open)return;if(v.phase!=='completed'||!v.result)throw new Error('secretary_original_unknown');$('report-meta').textContent=(v.executionKind==='fixture'?'明确测试夹具 · ':'')+'会话 '+v.sessionId+' · 原文摘要 '+v.reportSha256;$('report-body').textContent=v.result.report;$('report-raw').textContent=JSON.stringify({question:v.question,sessionId:v.sessionId,turnId:v.turnId,observations:v.result.observations,queueReceipts:v.result.queueReceipts,contactExecutions:v.result.contactExecutions},null,2);document.querySelector('#report-original summary').textContent='查看原问题、会话和工具回执';$('report-original').hidden=false;}
  catch(e){if(nonce===reportNonce)$('report-body').textContent='原回答仍待核实：'+readableReason(e.message);}
}
async function runQueueAction(id){
  const notify=projectNotifier();
  const prior=pendingQueueActions.get(id);if(prior?.active)return;const request=prior||{id:crypto.randomUUID(),active:false};request.active=true;pendingQueueActions.set(id,request);render();
  try{const r=await workspaceFetch('/api/queue-action/'+encodeURIComponent(id)+'/run',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({requestId:request.id}),cache:'no-store'}),v=await r.json();if(!r.ok)throw new Error(v.error||'队列动作未完成');pendingQueueActions.delete(id);await refresh();notify(v.record?.effect==='local_queue_preference_applied'?'原获准队列偏好已保存；这不表示任务已经执行。':'核查提醒已登记；这不表示接收者已经收到或完成模型任务。');}
  catch(e){request.active=false;await refresh();notify('队列动作仍待核对：'+readableReason(e.message));}finally{render();}
}
async function returnWorkAction(entry,action){
  const notify=projectNotifier();
  if(pendingReturnWork.has(entry.id))return;pendingReturnWork.add(entry.id);render();
  try{const response=await workspaceFetch('/api/return-work/'+entry.id+'/'+action,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(entry.preparation?{selectionSha256:entry.preparation.selectionSha256}:{}),cache:'no-store'}),value=await response.json();if(!response.ok)throw new Error(value.error);await refresh();notify(action==='start'?'已按所选原退回固定本次计划并交给原执行器；实际修复、测试和独立判断以下方原记录为准。':action==='reconcile'?'正在核对原执行及已发生的修改；未知输入不会另起任务重发。':'正在核对原执行是否确证未开始；只有原后端确认后才会关闭。');}
  catch(e){notify('退回处理仍待核对：'+readableReason(e.message));}finally{pendingReturnWork.delete(entry.id);render();}
}
async function openReturnReport(entry){
  const nonce=++reportNonce;$('report-title').textContent=entry.title+' · 原退回与完整结果';$('report-meta').textContent='读取原记录…';$('report-body').textContent='';$('report-raw').textContent='';$('report-original').hidden=true;$('report-original').open=false;showWorkbenchReport();
  try{const v=await api('/api/return-report/'+entry.id);if(nonce!==reportNonce||!$('report-dialog').open)return;if(!v.available)throw new Error(v.reason);const r=v.repair,result=r.originalResult,parts=['原接收者退回报告\n'+r.originalReturn.report];
    if(v.originalReports?.available){if(v.originalReports.recoveryHistory?.writerTerminal==='unknown_or_interrupted')parts.push('原实施会话中断或终态未知；下方保留中断前已完成轮次和完整影响核实。它们不表示原实施会话完成，恢复后的候选由新的独立审核核实。');for(const report of v.originalReports.reports){const label=report.role==='verifier_fact'?'事实核实与实施':report.role==='verifier_impact'?'独立影响核实':'独立再审';parts.push(label+(report.historicalBeforeRecovery?' · 恢复前原记录':'')+' · 原会话第 '+report.turn+' 轮\n会话 '+report.sessionId+(report.turnId?' · 轮次 '+report.turnId:'')+'\n'+report.finalText);}}
    else if(result)parts.push('部分原报告尚不可核读；下列保存结果不能替代完整原文：'+readableReason(v.originalReports?.reason||'original_return_work_unavailable'));
    if(result){const data=result.data||{};for(const [label,value] of [['保存的事实核实结论',data.factReport],['保存的综合结论',data.decision],['保存的独立再审结论',data.review],['测试结果',data.tests||data.baseline]])if(value)parts.push(label+'\n'+(value.report||value.finalText||JSON.stringify(value,null,2)));}
    if(v.refutation?.report)parts.push('反证后的新接收报告\n'+v.refutation.report.report);
    $('report-meta').textContent='原接收：'+returnExecutionLabel(r.executionKind)+(result?' · 处理：'+returnExecutionLabel(result.executionKind):'')+' · 原操作 '+r.operation+' · '+(r.current?'对应当前材料':'历史材料，不能沿用新执行权')+' · 不代表本人接受或合并';$('report-body').textContent=parts.join('\n\n');$('report-raw').textContent=JSON.stringify({originalReturn:r.originalReturn,result,originalReports:v.originalReports,refutation:v.refutation,resources:r.resources,repairHistory:r.repairHistory},null,2);document.querySelector('#report-original summary').textContent='查看完整结构化结果与原关联';$('report-original').hidden=false;
  }catch(e){if(nonce===reportNonce)$('report-body').textContent='原处理结果尚不可读：'+readableReason(e.message);}
}
function returnExecutionLabel(kind){return kind==='fixture'?'明确模型夹具':kind==='native_capture'?'原生执行记录':'来源待核';}
function returnWorkPanel(task){
  const entries=(state.returnWork||[]).filter(e=>e.source===task.id);if(!entries.length)return null;
  const section=append(el('section',null,'collaboration'),el('h3','处理原退回'),el('p','核实意见、必要修复与新独立审核沿原计划执行。报告不能授予写权；没有问题不制造返工。','small'));
  const phases={not_started:'尚未启动处理',reserved:'原处理已登记',prepared:'原工作区已准备',dispatched:'原处理已启动',unknown:'原执行或结果待核',returned:'原处理结果已保存',closed_unstarted:'已核未开始并关闭'};
  for(const entry of entries){const box=append(el('div',null,'note-card return-work-card'),el('h4',entry.title));if(!entry.available){box.append(el('p','此项不可执行：'+readableReason(entry.reason),'small'));section.append(box);continue;}
    if(entry.waitingForReturn){box.append(el('p','尚无已完成的普通退回。新结果进入原队列后刷新即可选择；不会自动启动修复。','small'));section.append(box);continue;}
    const r=entry.repair,busy=entry.active||pendingReturnWork.has(entry.id),stopped=task.controls.some(c=>c.stopped&&['investment','implementation'].includes(c.kind));
    box.append(el('p',(phases[r.phase]||'原阶段待核')+(busy?' · 当前入口正在处理':''),'small'));
    box.append(el('p','原接收：'+returnExecutionLabel(r.executionKind)+(r.result?' · 处理：'+returnExecutionLabel(r.result.executionKind):''),'small'));
    box.append(el('p','材料包 '+r.packet+' · 原候选 '+r.candidate.H.slice(0,12)+' · 目标 '+r.candidate.targetRef,'small'));
    if(entry.preparation)box.append(el('p',(entry.preparation.prepared?'本次计划已按原退回固定，重复进入沿用原操作。':'本次计划将由程序根据所选原退回与已固定范围准备，无需另写计划文件。')+' 原操作 '+r.operation,'small'));
    const scope=append(el('details'),el('summary','核对修改范围与原依据'),el('p','受管目录：'+entry.selectedWork.executionRoot,'small'),el('p','允许修改：'+entry.selectedWork.allowedPaths.join('、'),'small'),el('p','保护路径：'+entry.selectedWork.protectedPaths.join('、'),'small'),el('p',entry.selectedWork.contract,'wrap'),el('p','原权限来源：'+entry.selectedWork.authorizationSource+'；实际执行前仍需通过原权限、资源和写者检查。','small'));box.append(scope);
    if(!r.current)box.append(el('p','原材料已变化或适用性待核；历史报告保留，不据此启动新的处理。','small'));if(stopped)box.append(el('p','本范围已登记停止新增投入或实施；已发结果继续保存，解除对应停止前不开始新工作。','small'));if(entry.currentControllerProblem||r.originalProblem)box.append(el('p','原处理待核：'+readableReason(entry.currentControllerProblem||r.originalProblem),'small'));
    if(r.result){const result=r.result;box.append(el('p','结果：'+result.status+' · '+(result.actualRepairPerformed?'已发生代码修改':'没有代码修改'),'small'));box.append(el('p','候选 '+(result.beforeH||'未核')+' → '+(result.afterH||'未核'),'small'));box.append(el('p','定向测试：'+(result.testsPassed?'通过':'请读原结果')+' · 新独立审核：'+(result.reviewVerdict||'未记录')+' · 审核候选 '+(result.reviewCandidateH||'未记录'),'small'));}
    if(entry.refutedNeedsNewReception)box.append(el('p',entry.refutationConfigured?'反证后的新接收尚未返回完整判断；沿原计划核对并接续。':'反证已记录，但尚无配置好的新接收入口；不把反证自述当作独立通过。','small'));if(entry.refutation)box.append(el('p','反证接收：'+(entry.refutation.verdict||entry.refutation.phase)+' · 原退回保留。','small'));
    const actions=el('div',null,'actions'),report=el('button','查看原退回与完整结果','outline');report.onclick=()=>openReturnReport(entry);actions.append(report);
    if(r.phase==='not_started'){const start=el('button','核实并处理退回','outline');start.disabled=busy||!r.current||stopped;start.onclick=()=>returnWorkAction(entry,'start');actions.append(start);}
    else if(r.phase!=='closed_unstarted'){const reconcile=el('button','核对并接续原执行','outline');reconcile.disabled=busy;reconcile.onclick=()=>returnWorkAction(entry,'reconcile');actions.append(reconcile);if(r.phase!=='returned'){const close=el('button','核查未开始并关闭','quiet');close.disabled=busy;close.onclick=()=>returnWorkAction(entry,'close-unstarted');actions.append(close);}}
    box.append(actions);section.append(box);
  }return section;
}

function secretaryView(){
  const n=append(el('div'),intro('工作秘书与跟进','围绕所选原任务提问，完整回答与实际回执一起保存。秘书的解释不代替本人采用或技术审核。'));
  for(const s of state.secretaries||[]){
    const section=append(el('section',null,'note-card'),el('h2',s.title),el('p',s.executionKind==='fixture'?'明确测试夹具，未使用真实模型。':'每个新问题使用受限秘书上下文，沿用已配置的订阅与工具边界。','small'));
    if(!s.available){section.append(el('p',readableReason(s.reason),'small'));n.append(section);continue;}
    const draft=secretaryDrafts.get(s.source)||{id:crypto.randomUUID(),question:''};secretaryDrafts.set(s.source,draft);
    const form=el('form',null,'outcome-form'),label=el('label','向此任务的秘书提问'),input=el('textarea');input.rows=3;input.maxLength=8192;input.id='secretary-question-'+s.source;input.value=draft.question;label.htmlFor=input.id;input.oninput=()=>{if(input.value!==draft.question){draft.question=input.value;draft.id=crypto.randomUUID();}};
    const submit=el('button','提交问题','outline');submit.type='submit';submit.disabled=pendingSecretary.has(s.source)||(s.questions||[]).some(q=>q.active);form.onsubmit=e=>{e.preventDefault();if(draft.question.trim())askSecretary(s.source,draft.id,draft.question);};append(form,label,input,submit);section.append(form);
    for(const q of s.questions||[]){const row=el('div',null,'report-row'),body=append(el('div'),el('strong',q.question,'wrap'),el('p',(q.registrationRecoveredAt?'登记恢复于 '+date(q.registrationRecoveredAt)+'（原提问时间未知）':date(q.createdAt))+' · '+(questionPhases[q.phase]||'原问题待核')+(q.active?' · 当前入口正在处理':''),'small'));if(q.reason)body.append(el('p',readableReason(q.reason),'small'));if(q.controllerRecordProblem)body.append(el('p','入口诊断保存失败：'+readableReason(q.controllerRecordProblem),'small'));const buttons=el('div',null,'actions');
      if(q.phase==='completed'){const full=el('button','查看完整回答','outline');full.onclick=()=>openSecretaryReport(s.source,q);buttons.append(full);}
      else if(q.phase!=='closed_unstarted'){const resume=el('button',q.phase==='registered_not_sent'?'继续原问题':'核对原捕获','outline');resume.disabled=q.active||pendingSecretary.has(s.source);resume.onclick=()=>askSecretary(s.source,q.requestId,q.question);buttons.append(resume);if(['registered_not_sent','submitted_or_unknown'].includes(q.phase)){const close=el('button','核查未发送并关闭','quiet');close.disabled=resume.disabled;close.onclick=()=>closeSecretaryQuestion(s.source,q.requestId);buttons.append(close);}}
      append(row,body,buttons);section.append(row);
    }n.append(section);
  }
  return appendSecretaryFollowups(n);
}
function appendSecretaryFollowups(n){
  if(state.queueActions?.length){const section=append(el('section',null,'note-card'),el('h2','直接跟进原任务'),el('p','与秘书使用同一动作和原回执。提醒只请求核查，队列偏好仅改变已获准的安排。','small'));
    for(const a of state.queueActions){const row=el('div',null,'report-row'),body=append(el('div'),el('strong',a.title),el('p',a.available?(a.executionKind==='fixture'?'明确测试夹具 · ':'')+((a.receipts||[]).length?'已有 '+a.receipts.length+' 条原回执':'尚未登记此动作'):readableReason(a.reason),'small')),button=el('button',a.kind==='hint'?'登记核查提醒':'应用获准偏好','outline');button.disabled=!a.available||pendingQueueActions.get(a.id)?.active;button.onclick=()=>runQueueAction(a.id);append(row,body,button);section.append(row);for(const receipt of (a.receipts||[]).slice(0,3))section.append(el('p',date(receipt.recordedAt)+' · '+(receipt.effect==='local_queue_preference_applied'?'原队列偏好已生效':'提醒已登记，未据此派发任务')+' · 回执 '+receipt.eventId,'small'));}n.append(section);
  }
  for(const p of state.sourcePolling||[])n.append(append(el('section',null,'note-card'),el('h2','来源补查'),el('p','PR '+p.prs.join('、')+' · '+(p.executionKind==='fixture'?'明确测试来源 · ':'')+(p.active?'正在检查来源':p.limitReached?'本次检查次数已到上限':'按原配置等待下一次检查')),el('p','最近检查 '+date(p.lastStartedAt)+' · 已完成 '+p.checksFinished+' 次入口检查。实际来源状态以原任务记录为准。','small'),p.lastError?el('p',readableReason(p.lastError),'small'):null,el('p','只检查来源，不启动模型。关闭本机入口后停止新检查，原结果保留。','small')));
  return n;
}


const githubErrors={github_not_signed_in:'GitHub 登录已失效。请在本机终端完成 gh auth login，再点击重新检查。',github_cli_missing:'未找到 GitHub CLI（gh）。请先安装官方 GitHub CLI 并登录，再点击重新检查。',github_cli_entry_invalid:'配置的 GitHub 程序入口不可用，请核对本机入口设置。',github_cli_capabilities_unavailable:'当前 GitHub CLI 未提供所需读取能力，请更新后重试。',github_connection_unavailable:'暂时无法连接 GitHub。请检查网络和本机 GitHub 登录状态后重试。',github_rate_limited:'GitHub 暂时限制了请求频率，请稍后重试。',github_access_denied:'当前 GitHub 身份没有读取这项内容的权限。',github_repository_unavailable:'这个项目已不可访问，可能被移除或权限发生变化。请重新选择项目。',github_account_changed:'GitHub 登录身份已变化，请重新检查并选择项目。',github_project_not_selected:'项目选择已失效，请从项目列表重新进入。',github_cli_changed_during_read:'GitHub CLI 在读取过程中更新了，请重试本次读取。',github_response_invalid:'GitHub 返回的内容无法完整核对，请重试。',github_page_limit:'已达到本次读取的页数上限，当前列表尚未完整。',github_page_not_discovered:'分页位置已失效，请重新读取项目列表。',github_read_superseded:'当前身份已重新核对，请重新选择项目。',github_reader_closed:'本机入口已经停止，请重新启动。',viewer_key_required:'本机访问钥匙已失效，请使用本次启动打开的新页面。'};
const githubError=e=>githubErrors[e?.message]||'暂时无法读取 GitHub，请稍后重试。';
const githubView=()=>view==='projects'||view==='github';
function githubLink(label,url){const a=el('a',label,'github-link');a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;}
async function githubApi(path){const response=await fetch(path,{headers:{Authorization:'Bearer '+key},cache:'no-store'}),value=await response.json();if(!response.ok){const e=new Error(value.error||'github_service_unavailable');e.retryAfterSeconds=value.retryAfterSeconds;throw e;}return value;}
function dismissGithubDetail(){if(githubDetailEpoch!==null){githubDetailEpoch=null;reportNonce++;if($('report-dialog').open)$('report-dialog').close();}}
// Session storage is an origin/tab-local navigation hint, never access proof.
const workbenchPositionKey='tongxu-workbench-position';
function validWorkbenchPosition(p){
  return !!p&&typeof p==='object'&&!Array.isArray(p)
    &&Number.isSafeInteger(p.accountId)&&p.accountId>0
    &&Number.isSafeInteger(p.repositoryId)&&p.repositoryId>0
    &&typeof p.repositoryNodeId==='string'&&p.repositoryNodeId.length>0
    &&typeof p.repositoryFullName==='string'&&/^[\w.-]+\/[\w.-]+$/.test(p.repositoryFullName)
    &&(p.conversationId===null||typeof p.conversationId==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p.conversationId));
}
function forgetWorkbenchPosition(){try{sessionStorage.removeItem(workbenchPositionKey);}catch{}}
function readWorkbenchPosition(){
  try{const raw=sessionStorage.getItem(workbenchPositionKey);if(raw===null)return null;const p=JSON.parse(raw);if(validWorkbenchPosition(p))return p;}catch{}
  forgetWorkbenchPosition();return null;
}
function rememberWorkbenchPosition(conversationId=null){
  const p={accountId:gh.account?.id,repositoryId:gh.selected?.id,repositoryNodeId:gh.selected?.nodeId,repositoryFullName:gh.selected?.fullName,conversationId};
  if(!entryInfo?.githubProjects||!validWorkbenchPosition(p)){forgetWorkbenchPosition();return;}
  try{sessionStorage.setItem(workbenchPositionKey,JSON.stringify(p));}catch{forgetWorkbenchPosition();}
}
function resetGithubIdentity(error){forgetWorkbenchPosition();clearProjectView();gh.epoch++;gh.listRequest++;gh.account=null;gh.projects=[];gh.selected=null;gh.page=0;gh.nextCursor=null;gh.hasNext=false;gh.loading=false;gh.issues=null;gh.pulls=null;gh.error=error;view='projects';}
function handleGithubError(error){if(['github_not_signed_in','github_account_changed','github_project_not_selected','github_project_selection_changed','github_repository_unavailable'].includes(error.message)){resetGithubIdentity(error);return true;}return false;}
async function loadGithubProjects(more=false){
  if(gh.loading)return;const request=++gh.listRequest,epoch=gh.epoch,page=more?gh.page+1:1;gh.loading=true;gh.error=null;if(githubView())render();
  try{const data=await githubApi('/api/github/projects?page='+page+(more?'&account='+gh.account.id+'&cursor='+encodeURIComponent(gh.nextCursor):''));if(request!==gh.listRequest||epoch!==gh.epoch)return;
    if(gh.account&&gh.account.id!==data.connection.account.id){forgetWorkbenchPosition();clearProjectView();gh.epoch++;gh.projects=[];gh.selected=null;gh.issues=null;gh.pulls=null;view='projects';}
    gh.account=data.connection.account;gh.projects=more?[...new Map([...gh.projects,...data.repositories].map(r=>[r.id,r])).values()]:data.repositories;gh.page=page;gh.hasNext=data.hasNext;gh.nextCursor=data.nextCursor??null;gh.checkedAt=data.connection.checkedAt;
    return {request,account:data.connection.account,repositories:data.repositories};
  }catch(error){if(request!==gh.listRequest||epoch!==gh.epoch)return;if(!handleGithubError(error))gh.error=error;}
  finally{if(request===gh.listRequest)gh.loading=false;if(githubView())render();}
}
function clearProjectView(){
  if(typeof chatRefresh!=='undefined'&&chatRefresh!==null){clearTimeout(chatRefresh);chatRefresh=null;}
  state=null;selected=null;reportNonce++;githubDetailEpoch=null;if($('report-dialog').open)$('report-dialog').close();
  if(controlRefresh!==null){clearTimeout(controlRefresh);controlRefresh=null;}notice('');
}
function chooseGithubProject(repo,restoreConversationId=null){
  clearProjectView();gh.epoch++;gh.selected=repo;githubRepositorySequence=0;gh.issues={items:[],page:0,nextCursor:null,hasNext:false,loading:false,error:null,state:'open',request:0};gh.pulls={items:[],page:0,nextCursor:null,hasNext:false,loading:false,error:null,state:'open',request:0};chatData().restoreConversationId=restoreConversationId;rememberWorkbenchPosition(restoreConversationId);view='github';render();void loadGithubItems('issues');void loadGithubItems('pulls');void loadProjectChat();
}
function observeSelectedGithubRepository(repository,sequence){
  if(repository.id!==gh.selected?.id||!Number.isSafeInteger(sequence)||sequence<=githubRepositorySequence)return false;
  githubRepositorySequence=sequence;gh.selected=repository;return true;
}
async function loadGithubItems(kind,more=false){
  const pane=gh[kind],repo=gh.selected,account=gh.account,epoch=gh.epoch;if(!pane||!repo||!account||pane.loading)return;
  const request=++pane.request,page=more?pane.page+1:1;pane.loading=true;pane.error=null;if(view==='github'&&gh.selected?.id===repo.id)render();
  try{const data=await githubApi('/api/github/repositories/'+repo.id+'/'+kind+'?account='+account.id+'&state='+pane.state+'&page='+page+(more?'&cursor='+encodeURIComponent(pane.nextCursor):''));
    if(epoch!==gh.epoch||gh.account?.id!==account.id||request!==pane.request||gh.selected?.id!==repo.id)return;
    observeSelectedGithubRepository(data.repository,data.connection?.sequence);pane.items=more?[...new Map([...pane.items,...data.items].map(item=>[item.number,item])).values()]:data.items;pane.page=page;pane.hasNext=data.hasNext;pane.nextCursor=data.nextCursor??null;pane.checkedAt=data.connection.checkedAt;
  }catch(error){if(epoch!==gh.epoch||request!==pane.request)return;if(handleGithubError(error))render();else pane.error=error;}
  finally{pane.loading=false;if(epoch===gh.epoch&&request===pane.request&&view==='github'&&gh.selected?.id===repo.id)render();}
}
function githubProjectCards(container){
  container.replaceChildren();const q=gh.filter.trim().toLocaleLowerCase(),rows=gh.projects.filter(r=>(r.fullName+' '+r.description).toLocaleLowerCase().includes(q));
  for(const r of rows){const button=el('button',null,'task-card github-project-card');button.type='button';button.setAttribute('aria-label','进入项目 '+r.fullName);const top=append(el('div',null,'card-top'),pill(r.private?'私有':'公开','neutral'));if(r.archived)top.append(pill('已归档','wait'));append(button,top,el('h3',r.fullName),el('p',r.description||'暂无项目说明','sub'),append(el('div',null,'card-bottom'),el('span','更新于 '+date(r.updatedAt)),el('span','进入项目 →')));button.onclick=()=>chooseGithubProject(r);container.append(button);}
  if(!rows.length&&!gh.loading)container.append(el('p',gh.projects.length?'已加载的项目中没有匹配项；可以修改筛选或继续加载。':gh.error?'尚未取得项目列表。':'当前 GitHub 身份没有返回可访问的项目。','empty'));
}
function projectsView(){
  const page=append(el('div'),intro('选择 GitHub 项目','选择仓库后，任务、报告、协作和秘书都围绕这个项目；Issues 与 PR 从 GitHub 读取。'));
  const connection=append(el('section',null,'github-connection panel'),el('div',null,'github-connection-info')),info=connection.firstChild;
  append(info,el('h2',gh.loading&&!gh.account?'正在检查 GitHub…':gh.account?'已连接 · '+gh.account.login:'GitHub 连接待确认'),el('p',gh.checkedAt?'最近成功读取：'+date(gh.checkedAt):'使用本机现有 GitHub CLI 登录，不需要在网页填写密钥。','small'));
  const retry=el('button',gh.loading?'正在读取…':'重新检查 GitHub','outline');retry.disabled=gh.loading;retry.onclick=()=>loadGithubProjects();connection.append(retry);page.append(connection);
  if(gh.error)page.append(append(el('div',null,'github-error'),el('strong',githubError(gh.error)),el('p',gh.projects.length?'下方保留上次成功读取的项目，尚未重新核实。':'未把读取失败当作空项目列表。','small')));
  const controls=append(el('div',null,'github-filter'),el('label','筛选已加载的项目'));const input=el('input');input.type='search';input.id='github-project-filter';input.placeholder='仓库名称或说明';input.value=gh.filter;input.setAttribute('aria-label','筛选已加载的项目');controls.firstChild.append(input);controls.append(el('p','已加载 '+gh.projects.length+' 个项目'+(gh.hasNext?' · 还有更多项目':'')+' · 按 GitHub 最近更新时间排列','small'));page.append(controls);
  const cards=el('div',null,'task-grid github-project-grid');input.oninput=()=>{gh.filter=input.value;githubProjectCards(cards);};githubProjectCards(cards);page.append(cards);
  if(gh.hasNext){const more=el('button',gh.loading?'正在加载…':'加载更多项目','outline');more.disabled=gh.loading;more.onclick=()=>loadGithubProjects(true);page.append(more);}
  if(gh.loading&&!gh.projects.length)page.append(el('p','正在读取当前身份与可访问的仓库…','loading'));
  return page;
}
function githubItemsPanel(kind){
  const pane=gh[kind],label=kind==='issues'?'Issues':'PR',panel=el('section',null,'panel github-items');if(!pane)return panel;
  const top=append(el('div',null,'panel-head'),el('h2',label),pill(pane.items.length+' 条已加载','neutral'));panel.append(top);
  const filter=el('label',label+' 状态','github-state-filter'),select=el('select');select.setAttribute('aria-label',label+' 状态');for(const [value,text] of [['open','开放'],['closed',kind==='pulls'?'已关闭或合并':'已关闭'],['all','全部']]){const o=el('option',text);o.value=value;select.append(o);}select.value=pane.state;select.disabled=pane.loading;
  select.onchange=()=>{pane.state=select.value;pane.items=[];pane.page=0;pane.nextCursor=null;pane.hasNext=false;void loadGithubItems(kind);};filter.append(select);panel.append(filter);
  if(pane.error){const box=append(el('div',null,'github-error'),el('p',githubError(pane.error)),el('p',pane.items.length?'下方是上次成功读取的内容。':'这部分读取失败，不能据此判断没有条目。','small'));const retry=el('button','重试读取 '+label,'outline');retry.onclick=()=>loadGithubItems(kind);box.append(retry);panel.append(box);}
  if(pane.checkedAt)panel.append(el('p','GitHub 最近成功读取：'+date(pane.checkedAt),'small'));
  for(const item of pane.items){const row=el('article',null,'github-item'),status=kind==='pulls'?(item.merged?'已合并':item.state==='closed'?'已关闭':item.draft?'草稿':'开放'):item.state==='open'?'开放':'已关闭';
    const title=el('button','#'+item.number+' '+item.title,'github-item-title');title.onclick=()=>openGithubItem(kind,item);append(row,append(el('div',null,'label-line'),pill(status,item.state==='open'?'neutral':'wait'),el('span',item.author||'作者未知','small')),title);
    if(item.head)row.append(el('p',item.head+' → '+item.base,'small'));if(item.labels.length)row.append(el('p',item.labels.join(' · '),'small'));row.append(el('p','更新于 '+date(item.updatedAt),'small'));row.append(githubLink('在 GitHub 打开',item.url));panel.append(row);
  }
  if(pane.loading)panel.append(el('p','正在从 GitHub 读取 '+label+'…','loading'));
  else if(!pane.items.length&&!pane.error)panel.append(el('p',pane.hasNext?'当前页没有独立 '+label+'，还有后续页面可读取。':'当前筛选下没有 '+label+'。','empty'));
  if(pane.hasNext){const more=el('button',pane.loading?'正在加载…':'加载更多 '+label,'outline');more.disabled=pane.loading;more.onclick=()=>loadGithubItems(kind,true);panel.append(more);}
  return panel;
}
function selectedGithubView(){
  if(!gh.selected)return projectsView();
  const page=append(el('div'),intro(gh.selected.fullName,gh.selected.description||'当前项目的 Issues 与 PR；任务与报告从左侧查看，右侧秘书随时提问。',gh.selected.private?'私有项目':'公开项目')),actions=el('div',null,'actions github-project-actions'),back=el('button','切换项目','outline');back.onclick=()=>{void enterView('projects');};append(actions,back,githubLink('打开 GitHub 仓库',gh.selected.url));page.append(actions);
  if(gh.selected.archived)page.append(el('p','这个仓库已归档，仍可查看已有条目。','github-error'));
  if(entryInfo?.projectWork)page.append(projectWorkLauncher());page.append(implementationPanel());page.append(append(el('div',null,'github-columns'),githubItemsPanel('issues'),githubItemsPanel('pulls')));return page;
}
async function openGithubItem(kind,item){
  const repo=gh.selected,account=gh.account,epoch=gh.epoch,nonce=++reportNonce;gh.selectedIssue=null;githubDetailEpoch=epoch;$('report-title').textContent='#'+item.number+' '+item.title;$('report-meta').textContent='正在读取 GitHub 原文…';$('report-body').textContent='';$('report-raw').textContent='';$('report-original').hidden=true;showWorkbenchReport();
  const current=()=>nonce===reportNonce&&epoch===gh.epoch&&gh.account?.id===account.id&&gh.selected?.id===repo.id&&$('report-dialog').open;
  try{const data=await githubApi('/api/github/repositories/'+repo.id+'/'+kind+'/'+item.number+'?account='+account.id);if(!current())return;
    if(observeSelectedGithubRepository(data.repository,data.connection?.sequence)&&view==='github')render();
    $('report-meta').replaceChildren(el('span',data.repository.fullName+' · '+(kind==='issues'?'Issue':'PR')+' · 更新于 '+date(data.item.updatedAt)+' · '),githubLink('在 GitHub 查看原条目',data.item.url));$('report-body').textContent=data.item.body||'这个条目没有填写正文。';
    if(kind!=='issues')return;
    const direct=entryInfo?.issueImplementation?await projectFileIssueChoice(data.item):null;
    if(!current())return;
    if(direct){
      const work=el('button','开始实施','outline'),project=implementationKey();
      work.disabled=implementationEntryBusy(implementationData(),direct.option);
      work.onclick=()=>{
        if(!current()||implementationEntryBusy(implementationData(),direct.option))return;
        $('report-dialog').close();
        return startIssueWork(direct.option,direct.issue,project);
      };
      $('report-meta').append(work);
    }else if(entryInfo?.projectWork){
      gh.selectedIssue={epoch,number:item.number};
      const work=el('button','交给同序准备','outline');
      work.onclick=()=>{if(current())openProjectWork(item.number);};
      $('report-meta').append(work);
    }
  }catch(error){if(!current())return;$('report-body').textContent=githubError(error);if(handleGithubError(error))render();}
}
function renderGithub(){
  const focused=document.activeElement,filterSelection=view==='projects'&&focused?.id==='github-project-filter'?{start:focused.selectionStart,end:focused.selectionEnd}:null;
  document.querySelector('.side-note').replaceChildren(el('span','', 'dot'),document.createTextNode(gh.selected?.fullName||'选择项目'),el('p',gh.selected?'任务、报告和秘书均使用当前项目。切换只改变查看范围，不取消已发出的执行。':'选择一个项目开始；已有记录保留在各自项目中。'));
  $('access-mode').textContent=entryInfo?.issueImplementation?'项目读取与受控实施':'GitHub 只读';$('access-description').textContent=entryInfo?.issueImplementation?'GitHub 记录只读；本机实施须由用户选择已配置工作，并满足原权限和资源。':'项目选择决定工作范围；实际执行仍按原任务与权限。浏览不会启动模型。';$('observed').textContent=gh.account?(gh.selected?gh.selected.fullName+' · ':'')+'GitHub · '+gh.account.login:'正在检查 GitHub';$('observation-boundary').textContent='Issues 与 PR 来自 GitHub；项目任务和报告来自各自原记录。选择和查看不启动模型。';
  const runtime=entryInfo?.runtime;$('runtime-version').hidden=!runtime;if(runtime)$('runtime-version').textContent='本次运行版本 '+runtime.sourceHead.slice(0,12);
  document.querySelectorAll('[data-view]').forEach(b=>{b.hidden=['local-history','secretary'].includes(b.dataset.view)||(b.dataset.view!=='projects'&&!gh.selected);if(b.dataset.view==='github')b.disabled=!gh.selected;if(b.dataset.view===view)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
  $('content').replaceChildren(view==='github'?selectedGithubView():projectsView());if(filterSelection){const input=$('github-project-filter');input.focus({preventScroll:true});input.setSelectionRange(filterSelection.start,filterSelection.end);}$('refresh').disabled=gh.loading||(view==='github'&&(gh.issues?.loading||gh.pulls?.loading));
}
async function enterView(next){
  const notify=projectNotifier();
  if(next==='local-history')next='overview';
  if(next==='secretary'&&entryInfo?.githubProjects){setSecretaryOpen(true);return;}
  if(next!==view&&$('report-dialog').open)$('report-dialog').close();
  if(entryInfo?.githubProjects&&next!=='projects'&&!gh.selected){view='projects';render();return;}
  if(next==='projects'){forgetWorkbenchPosition();clearProjectView();gh.epoch++;gh.selected=null;gh.issues=null;gh.pulls=null;}
  if(['projects','github'].includes(next)){if(next==='github'&&!gh.selected)return;view=next;if(controlRefresh!==null){clearTimeout(controlRefresh);controlRefresh=null;}notify('');render();if(next==='github'&&gh.issues&&!gh.issues.page&&!gh.issues.loading){void loadGithubItems('issues');void loadGithubItems('pulls');}return;}
  view=next;if(entryInfo?.githubProjects&&next==='ai-settings'){if(controlRefresh!==null){clearTimeout(controlRefresh);controlRefresh=null;}render();await loadAISettings();return;}if(!state)await refresh();else render();
}
async function startEntry(){
  const notify=projectNotifier();
  if(entryLoading)return;entryLoading=true;$('refresh').disabled=true;
  try{entryInfo=await api('/api/entry');if(entryInfo.githubProjects){
    const position=readWorkbenchPosition(),epoch=gh.epoch;view='projects';render();const result=await loadGithubProjects();
    // Only this successful, still-current first page can justify restoration.
    // A manual project choice (or return to the picker) changes the epoch.
    if(epoch!==gh.epoch||gh.selected)return;
    const repo=position&&result&&result.request===gh.listRequest&&result.account.id===position.accountId?result.repositories.find(r=>r.id===position.repositoryId&&r.nodeId===position.repositoryNodeId&&r.fullName===position.repositoryFullName):null;
    if(repo)chooseGithubProject(repo,position.conversationId);else if(position)forgetWorkbenchPosition();
  }else await refresh();}
  catch(error){notify('无法打开当前入口。'+(error.message==='viewer_key_required'?'请使用本次启动生成的新页面。':'请检查本机服务后重试。'));$('content').replaceChildren(el('p','入口信息尚未读取。','empty'));}
  finally{entryLoading=false;$('refresh').disabled=false;}
}

function render() {
  if(entryInfo?.githubProjects&&view==='secretary')view=gh.selected?'github':'projects';
  renderProjectChat();
  if(entryInfo?.githubProjects&&view==='project-work'&&gh.selected){renderProjectWork();return;}
  if(entryInfo?.githubProjects&&view==='ai-settings'&&gh.selected){renderAISettings();return;}
  if(entryInfo?.githubProjects&&githubView()){renderGithub();return;}
  if (!state) return;
  document.querySelector('.side-note').replaceChildren(el('span','', 'dot'),document.createTextNode(gh.selected?.fullName||'本机原任务'),el('p',gh.selected?'只显示本项目的任务、报告和操作。切换项目不取消已经发出的执行。':'查看原执行和完整报告。'));
  for(const name of ['overview','tasks','events'])document.querySelector('[data-view="'+name+'"]').hidden=false;
  for(const name of ['projects','github'])document.querySelector('[data-view="'+name+'"]').hidden=!entryInfo?.githubProjects;
  document.querySelector('[data-view="github"]').disabled=!gh.selected;document.querySelector('[data-view="local-history"]').hidden=true;
  $('runtime-version').hidden=!state.runtime;if(state.runtime)$('runtime-version').textContent='本次运行版本 '+state.runtime.sourceHead.slice(0,12)+' · 配置 '+state.runtime.planSha256.slice(0,12)+' · 已匹配固定源码、构建与配置记录';
  const abilities=[state.ownerControls?.length?'目标与委托':null,state.organization?.length?'组织方式':null,state.deliveries?.length||state.deliveryPreparation?.length?'成果准备与决定':null,state.taskControls?.length?'任务联系':null,state.scopeControls?.length?'范围停止':null,state.overallReviews?.length?'整体复盘':null,state.secretaries?.length?'秘书提问':null,state.queueActions?.length?'获准跟进':null,state.sourcePolling?.length?'来源补查':null,state.returnWork?.length?'退回处理':null,state.mode==='bounded_formal_review'?'正式 PR 审核':null,state.receptions?.length?'来源与独立接收':null].filter(Boolean);
  $('access-mode').textContent=state.mode==='read_only'?'只读':'受控入口';$('access-description').textContent=state.mode==='read_only'?'当前页面提供查看与核对；没有批准、合并或派发入口。':'已配置：'+abilities.join('、')+'。实际动作按原范围、权限与资源执行；页面钥匙不代替本人签署。';
  document.querySelector('[data-view="secretary"]').hidden=!state.secretaries?.length&&!state.queueActions?.length&&!state.sourcePolling?.length;
  $('observation-boundary').textContent=state.sourcePolling?.length?'来源是本机原记录；已配置的前台补查按自己的周期核对来源。刷新页面不启动模型，各队列分别观测。':'来源是本机保存的运行记录。刷新只读取已有结果，不启动模型。各队列分别观测。';
  document.querySelector('[data-view="deliveries"]').hidden=!state.deliveries?.length&&!state.deliveryPreparation?.length;
  document.querySelector('[data-view="organization"]').hidden=!state.organization?.length;
  document.querySelector('[data-view="retrospective"]').hidden=!state.tasks.some(t=>t.available)&&!state.overallReviews?.length;
  for(const name of ['goals','authority'])document.querySelector('[data-view="'+name+'"]').hidden=!state.ownerControls?.length;
  document.querySelectorAll('[data-view]').forEach(b => { if (b.dataset.view === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  if(entryInfo?.githubProjects&&gh.selected)document.querySelectorAll('[data-view]').forEach(b=>{b.hidden=['local-history','secretary'].includes(b.dataset.view);});
  $('content').replaceChildren(view === 'overview' ? overview() : view === 'tasks' ? taskView() : view==='deliveries'?deliveryView():view==='organization'?organizationView():view==='retrospective'?retrospectiveView():view==='secretary'?secretaryView():['goals','authority'].includes(view)?ownerView(view):append(el('div'), intro('协作记录', '保留原阶段顺序。独立材料检查、等待、实际发送和返回分别登记。'), timeline([...state.events].reverse())));
}
async function refresh() {
  if(entryInfo?.githubProjects&&gh.selected)void loadProjectChat();
  if(entryInfo?.githubProjects&&view==='ai-settings'){await loadAISettings();return;}
  if(entryInfo===null){await startEntry();return;}
  if(entryInfo?.githubProjects&&githubView()){if(view==='projects')await loadGithubProjects();else await Promise.all([loadGithubItems('issues'),loadGithubItems('pulls')]);return;}
  if(controlRefresh!==null){clearTimeout(controlRefresh);controlRefresh=null;}
  const epoch=gh.epoch,projectId=gh.selected?.id,current=()=>!entryInfo?.githubProjects||epoch===gh.epoch&&projectId===gh.selected?.id;
  $('refresh').disabled = true;
  try {
    if (!/^[a-f0-9]{64}$/.test(key)) throw new Error('viewer_key_required');
    const snapshot = await api('/api/state');if(!current())return;state=snapshot; const at = state.tasks.map(t => t.observedAt).sort().at(-1); $('observed').textContent = (gh.selected?gh.selected.fullName+' · ':'')+'本机读取 · ' + date(at||new Date().toISOString());
    notice(state.project?.unresolvedSourceCount?'有 '+state.project.unresolvedSourceCount+' 项本机来源归属尚未核清；未混入本项目。'+(state.project.controlsDeferred?'相关操作暂缓，来源恢复后刷新即可继续。':''):state.tasks.some(t => !t.available) ? '部分来源无法读取；相关任务已明确标记，未用空数据或旧结论代替。' : ''); render();
  } catch (e) { if(!current())return;notice((state ? '刷新失败，下面仍是上次读取的数据。' : '无法读取当前数据。') + (e.message === 'viewer_key_required' ? '请从本次启动生成的完整本机入口打开。' : '来源返回：' + e.message)); if (!state) $('content').replaceChildren(el('p', '尚未取得真实队列数据。', 'empty')); }
  finally { if(!current())return;$('refresh').disabled = false;if(!githubView()&&((state?.receptions||[]).some(r=>r.controllerActive||r.review?.active)||(state?.returnWork||[]).some(r=>r.active)||(state?.secretaries||[]).some(s=>s.questions.some(q=>q.active))||(state?.sourcePolling||[]).some(p=>p.accepting&&!p.limitReached)||(state?.deliveryExecution||[]).some(c=>(c.executions||[]).some(e=>e.active))||(state?.taskControls||[]).some(c=>c.controllerActive)||(state?.overallReviews||[]).some(c=>c.active)||(state?.scopeFollowups||[]).some(s=>(s.followups||[]).some(f=>f.controllerActive))))controlRefresh=setTimeout(refresh,2000); }
}
function showWorkbenchReport(){
  const logs=$('implementation-report-logs');logs.hidden=true;logs.replaceChildren();
  const dialog=$('report-dialog');if(dialog.open)return;
  if(entryInfo?.githubProjects){dialog.dataset.projectPanel='true';if(typeof secretaryMedia!=='undefined'&&secretaryMedia?.matches)setSecretaryOpen(false,false);dialog.show();}
  else{delete dialog.dataset.projectPanel;dialog.showModal();}
}
async function openReport(t, o) {
  const nonce = ++reportNonce; $('report-title').textContent = t.title + ' · 完整报告'; $('report-meta').textContent = '读取原操作…'; $('report-body').textContent = ''; $('report-raw').textContent='';$('report-original').hidden=true;$('report-original').open=false; showWorkbenchReport();
  try { const r = await api('/api/report/' + t.id + '/' + o.id); if (nonce !== reportNonce || !$('report-dialog').open) return; $('report-meta').textContent = (r.subject ? subjectText(r.subject) + ' · 非逐成员放行 · ' : '') + (verdicts[r.verdict] || r.verdict) + (r.judgmentId ? ' · 判断 ' + r.judgmentId : ' · 原操作 ' + r.operation) + ' · 原文 SHA256 ' + r.reportSha256 + ' · ' + executionText(r.nativeExecution); $('report-body').textContent = r.report; }
  catch (e) { if (nonce === reportNonce) $('report-body').textContent = '原报告无法读取：' + e.message; }
}
async function openMessageReport(t,run,m){
  const nonce=++reportNonce;$('report-title').textContent=t.title+' · 完整消息';$('report-meta').textContent='读取原消息…';$('report-body').textContent='';$('report-raw').textContent='';$('report-original').hidden=true;$('report-original').open=false;showWorkbenchReport();
  try{const r=await api('/api/message-report/'+t.id+'/'+run.run+'/'+encodeURIComponent(m.id));if(nonce!==reportNonce||!$('report-dialog').open)return;$('report-meta').textContent=(r.current?'当前材料':'历史材料')+' · '+(r.completeCapture?'完整捕获已核':'捕获尚未核实')+(r.consumptionConfirmed?' · 已确认消费指定材料':' · 材料消费未确认，以下保留原始输出')+(r.nativeSessionResumed?' · 准确续接原会话 ':' · 会话 ')+r.sessionId+' · 传输原文 SHA256 '+r.reportSha256;$('report-body').textContent=r.reportText;$('report-raw').textContent=r.report;$('report-original').hidden=false;}catch(e){if(nonce===reportNonce)$('report-body').textContent='原消息无法读取：'+e.message;}
}
document.querySelectorAll('[data-view]').forEach(b => { b.onclick = () => { void enterView(b.dataset.view); }; });
$('report-dialog').addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.isComposing){$('report-dialog').close();e.preventDefault();}});
$('close-report').onclick = () => $('report-dialog').close(); $('report-dialog').addEventListener('close', () => { reportNonce++;githubDetailEpoch=null;document.querySelector('#report-original summary').textContent='查看完整传输原文（含消息引用）'; });
$('refresh').onclick = refresh;
document.querySelector('.skip').onclick = e => { e.preventDefault(); $('content').focus(); $('content').scrollIntoView(); };
let initial = matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light'; try { initial = localStorage.getItem('tongxu-view-theme') || initial; } catch {}; document.documentElement.dataset.theme = initial === 'dark' ? 'dark' : 'light';
$('theme').onclick = () => { const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = theme; try { localStorage.setItem('tongxu-view-theme', theme); } catch {} };
void startEntry();
