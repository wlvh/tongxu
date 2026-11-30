const pendingReceptions=new Set();
const receptionReason=value=>({
  formal_delivery_composition_review_required:'当前受测组合缺少适用的正式依据。请核对原成员审核覆盖的行为，或取得组合自己的两席正式报告。',
  formal_composition_review_originals_unavailable:'组合原报告已保存，原会话捕获仍待核对。',
  formal_composition_review_stop_settlement_pending:'组审核已停止，原目标仍在占用。请沿原操作核对实际派发、退出和资源结算。',
  formal_composition_review_candidate_changed:'原组审适用于另一份组合、验证或来源记录。',
  formal_composition_review_member_source_changed:'组合成员的来源或材料已变化，待核对。',
  formal_composition_review_requirements_changed:'组合采用的 Issue 正文已发生变化，待核对适用范围。',
  formal_delivery_composition_historical_member_requires_review:'同一 PR 的历史前缀仍缺适用依据，需要组合审核。',
  formal_delivery_source_unavailable:'组合的原成员来源不可读，待核对。',
  formal_delivery_composition_objects_unavailable:'受测组合的原 Git 对象不可读，待核对。',
  formal_delivery_reports_unavailable:'接收等待两席完整的原审核报告。请核对原件、摘要和适用范围。',
  receiver_formal_review_input_limit:'两席完整报告与接收材料合计超过 1 MiB，接收仍在等待。原报告全文保留。',
  source_tick_controller_active:'原来源补查正在进行；请稍后再补查。',owner_action_stopped:'当前范围的原授权已停止新增动作；原工作与报告保留。',new_investment_stopped:'当前范围停止新增投入，原操作与报告保留。',target_occupied_or_unknown:'同一目标仍被原工作占用或结果未知；请先核原工作，不能另起竞争接收。',reception_seats_full:'已配置的接收席位仍被原工作占用；先等待或核对其真实状态。',reception_material_changed_refresh_required:'来源已形成另一份材料，请刷新后核对新的接收对象。',reception_control_template_binding_invalid:'本入口的接收配置与选定任务不一致，尚未执行。',reception_control_catalog_changed:'接收配置已变化，请沿原安装记录核对。',owner_confirmation_already_reserved:'原一次确认已经用于先前操作，不能沿用到这份新材料；需当前操作的准确授权。'
}[value]||readableReason(value));
const receptionProject=()=>gh.selected?gh.account?.id+':'+gh.selected.id:'legacy';
const compositionReviewLabel=state=>({
  waiting:'组合等待适用的审核依据',pending_or_unknown:'组审核已登记，原结果待核',
  needs_evidence:'组审核已返回，仍需处理结论',stopped:'原组审核已停止',
  historical:'原组审核为历史记录，当前适用性待核',pass:'两席组审核已通过，接收前仍须核对来源',
  members_applicable:'已有适用的成员审核依据，整组等待独立接收',not_required:'当前登记范围沿原组合接收流程'
}[state]||'组审核状态待核');
function compositionReviewPanel(task){
  const review=task.compositionReview;
  if(!review)return null;
  const panel=append(el('section',null,'collaboration'),el('h3','组合正式审核'),el('strong',compositionReviewLabel(review.state)));
  if(review.executionKind==='fixture')panel.append(el('p','明确协议样例','small'));
  if(review.reason)panel.append(el('p',receptionReason(review.reason),'small'));
  const project=receptionProject();
  for(const report of review.reports){
    const current=report.packet===task.currentPacket&&review.state!=='historical';
    const button=el('button',current?'查看两席组审核原报告':'查看历史组审核原报告','outline');
    button.onclick=()=>openCompositionReviewReport(task,report,project);panel.append(button);
  }
  return panel;
}
async function openCompositionReviewReport(task,report,project){
  if(project!==receptionProject())return;
  const nonce=++reportNonce;$('report-title').textContent=task.title+' · 组审核原报告';$('report-meta').textContent='读取原记录…';
  $('report-body').textContent='';$('report-raw').textContent='';$('report-original').hidden=true;$('report-original').open=false;showWorkbenchReport();
  try{
    const r=await api('/api/composition-review-report/'+encodeURIComponent(task.id)+'/'+encodeURIComponent(report.operation));
    if(nonce!==reportNonce||project!==receptionProject()||!$('report-dialog').open)return;
    $('report-meta').textContent=compositionReviewLabel(r.state)+(r.executionKind==='fixture'?' · 明确协议样例':'')+
      ' · 受测 H '+r.subject.testedHead+' · 受测树 '+r.subject.testedTree+(r.originalsVerified?'':' · 原会话捕获待核');
    $('report-body').textContent=r.result.reviews.map(seat=>seat.company+' · '+seat.report.verdict+'\n'+seat.report.report).join('\n\n────────\n\n');
    $('report-raw').textContent=JSON.stringify(r,null,2);document.querySelector('#report-original summary').textContent='查看准确组合、两席原件摘要与结论';
    $('report-original').hidden=false;
  }catch(error){if(nonce===reportNonce&&project===receptionProject())$('report-body').textContent=receptionReason(error.message);}
}
async function receptionAction(entry,action,expectedProject=receptionProject()){
  if(expectedProject!==receptionProject())return;
  const identity=expectedProject+':'+entry.id,epoch=gh.epoch,notify=projectNotifier(),current=()=>expectedProject===receptionProject()&&epoch===gh.epoch;if(pendingReceptions.has(identity))return;pendingReceptions.add(identity);render();
  let problem=null;
  try{const response=await workspaceFetch('/api/reception/'+encodeURIComponent(entry.id)+'/'+action,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(action==='start'?{expectedPacket:entry.packet}:{}),cache:'no-store'}),value=await response.json();if(!response.ok)throw new Error(value.error||'reception_unavailable');}
  catch(error){problem=receptionReason(error.message);}finally{pendingReceptions.delete(identity);if(current()){await refresh();if(problem)notify(problem);}}
}
function receptionPanel(task){
  const entries=(state.receptions||[]).filter(e=>e.source===task.id);if(!entries.length)return null;
  const project=receptionProject(),panel=append(el('section',null,'collaboration'),el('h3','来源补查与独立技术接收'),el('p','先核来源，再按当前材料和准确授权进入既有接收。来源补查本身不启动模型；技术接收不等于正式 PR 审核或本人接受。','small'));
  for(const entry of entries){const current=entry.currentMaterialMatches!==false,phase=entry.phase==='returned'?(current?'当前材料已有独立技术判断':'旧判断属于历史材料，当前不适用'):entry.controllerActive?'正在处理原接收请求':entry.phase==='not_started'?'当前材料尚未接收':'原接收已登记或结果待核';
    panel.append(el('strong',entry.investmentStopped?'当前范围已停止新增投入，原接收继续保留。':phase),el('p',entry.executionKind==='fixture'?'明确模型协议样例；非真实模型验收。':'使用已配置的原生接收入口。','small'));if(entry.eventSource?.some(s=>s.current===false))panel.append(el('p','来源当前不可核对，或H/B/目标已变化；请重新补查，必要时固定并验证新候选。旧报告继续保留。','small'));if(entry.problem)panel.append(el('p',receptionReason(entry.problem),'small'));
    const actions=el('div',null,'actions'),check=el('button','补查来源','outline');check.disabled=pendingReceptions.has(project+':'+entry.id);check.onclick=()=>receptionAction(entry,'check',project);actions.append(check);
    const registered=!!entry.operation&&['reserved','dispatch_registered','returned','closed_unresolved'].includes(entry.phase),start=el('button',registered?'查回当前原接收':'接收当前材料');start.disabled=!entry.available||(entry.investmentStopped&&!registered)||entry.controllerActive||pendingReceptions.has(project+':'+entry.id);start.onclick=()=>receptionAction(entry,'start',project);actions.append(start);
    if(entry.operation&&entry.phase==='returned'){const report=el('button','查看原接收全文','outline');report.onclick=()=>openReport(task,{id:entry.operation});actions.append(report);}
    panel.append(actions);
  }return panel;
}
