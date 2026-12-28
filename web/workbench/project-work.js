// All three entry points open this same durable project work. These records
// describe preparation; actual execution and reports come from the old consumer.
const projectWorkProjects=new Map();
const projectWorkLabels={draft:'工作草案已保存',preparing:'同序正在调查并准备',prepared:'工程准备已完成，等待确认',authorizing:'正在核对本次批准',needs_input:'等待补齐条件',execution:'已交给原实施流程',waiting_return:'实施已有结果，等待接回项目',delivered:'完整成果已接回项目',no_change:'原核对未产生新提交'};
const projectWorkError=code=>({project_review_native_restriction_unsupported:'当前第二席无法落实你保存的项目能力限制。这轮审核尚未派发。',project_work_registered_test_plan_required:'这个项目需要登记可运行的构建和测试。请由安装者补齐项目验证配置，再沿这项工作准备。',project_work_registered_test_plan_unavailable:'无法读取安装时登记的项目验证计划。请核对原文件和摘要。',project_work_registered_test_dependencies_unavailable:'安装时登记的项目依赖目录缺失或无法核实。待依赖就绪后可沿同一工作准备。',project_work_registered_test_environment_changed:'这项工作的原登记计划与固定的 Docker 环境不一致。请核对原准备及验证原件。',project_dependencies_changed:'原登记依赖已变化，请核对准备时固定的环境。',project_issue_draft_workflow_not_adopted:"启用编程工作流后可以拟定新草案。已有 Issue 仍可直接办理。",project_work_registered_validation_required:"原尝试在这个版本缺少可用的登记验证。请从已审定计划重新核对开工条件。",project_work_node_test_capability_required:"登记的 Docker 环境未能运行实际 Node 测试用例。请核对项目验证环境后继续同一准备。",project_work_reviewed_test_reference_ambiguous:"已审定验收计划中须有唯一一条可读的登记验证链接。",project_work_reviewed_test_source_changed:"登记验证必须指向本项目原代码起点的 .mjs 文件。",project_work_reviewed_test_material_unavailable:"在固定提交上无法读取登记验证文件。",project_work_reviewed_test_acceptance_unavailable:"不能从已审正文取得可直接执行的验收条款。",project_work_registered_validation_changed:"登记验收定义或原审核依据已变化，请核对原工作。",project_work_registered_validation_ambiguous:"同一要求有多份不同的登记验收定义，请先核清适用的一份。",project_work_registered_validation_project_required:"登记验收须在项目开发范围内运行。尚无委托时，准备需要已审计划固定的验证或安装时登记的项目测试。",project_work_integration_preview_changed:'组合的目标分支、基线或工作已变化。请刷新后核对当前组合。',implementation_readonly_project_test_effect_unreconciled:'旧版未核对原登记测试，可重新核对原件。',implementation_readonly_test_original_unverified:'原登记测试的完整证据无法核对。原超时、测试原件和写者占用保留。',project_work_restart_project_authorization_changed:'原项目委托已变化或到期，不能启动这项工作的恢复后继。',project_issue_proposal_association_required:'这条 Issue 可能对应待关联的草案。请核对编号后使用「关联草案并打开」。',project_issue_proposal_association_changed:'草案和 GitHub Issue 的来源未能对应。请核对原项目、编号和发布账号。',project_issue_publication_already_registered:'这个项目已有待关联的草案，请先核对原发布。',project_issue_publication_window_unavailable:'浏览器未打开 GitHub 窗口，请允许本机工作台打开新窗口。',project_issue_revision_send_unknown:'原修订可能已经发送。请核对 GitHub 正文并读取原发布结果。',project_issue_substantive_change_requires_review:"这版正文不符合原执行的事实追加。按 Issue 核清实质变化并复审后再采用。",project_issue_facts_source_changed:"GitHub 正文或原工作已变化，请重新核对事实记录。",project_issue_facts_evidence_required:"当前原执行尚缺可核对的登记验证结果。",project_issue_facts_original_required:"事实记录须关联已审定并已开工的原 Issue。",project_issue_facts_engineering_owner_required:"请从登记的工程负责人账号核对原执行。",project_issue_facts_original_changed:"当前工作和原登记验证未能对应。",project_issue_revision_remote_changed:'GitHub 正文已变化。请先核对当前 Issue。',project_issue_revision_publication_pending:'正在等待查回同一 Issue 的原正文更新。未得到准确读回前暂不启动。',project_work_integration_fresh_review_unavailable:'旧组合审查的原件尚未核清，当前无法发起新审查。请刷新查看原报告。',project_work_result_receipt_changed:'原成果记录已经变化，请刷新后核对要接回的准确候选。',project_work_workflow_migration_required:'这项工作按旧工作流准备。可按原文件范围启动。使用项目级工具前，须另行确认工作流迁移。',project_issue_review_acceptance_plan_required:'请先在 GitHub Issue 中填写用户验收计划。',project_issue_review_approval_pending:'这版 Issue 的双公司审核尚未通过，等待保留的本版审查结果。',project_issue_review_second_company_required:'请先为本项目选择可用的 Antigravity 正式第二席，或 Kimi 影响核实者。',project_issue_review_binding_changed:'Issue 正文或采用的验收版本发生变化，请按原入口读取并审查新版本。',implementation_readonly_prior_substantive_rejection:'原检查已发现实质性不一致，这条只读失败收尾不适用；原件和占用保留。',repair_index_changed_during_observation:'本次观察窗口内索引发生变化，未签发证明；原拒绝保留，后续须明确新的检查。',implementation_readonly_observation_changed:'原证明的当前状态已变化，本次不结清；旧观察保留，不在后台重扫重签。',implementation_readonly_child_active_or_unknown:'原生程序或已观察子过程尚未正面证明结束，不释放或重发。',implementation_readonly_controller_active_or_unknown:'原请求的控制权尚未核清，不释放或重发。',project_work_authorizing_current_check_fixed:'本次批准仍须查回原来源；请使用核对原批准入口，不更换条件或重新发送。',project_work_preparation_expired_recheck:'原准备的时效依据已过期；可显式重新核对当前条件，再请本人确认原方案。不会自动重新调查或执行。',project_work_current_check_expired:'这次当前条件核对已过期；请明确重新核对后办理新的有限批准。',project_work_current_check_changed:'当前核对原件或执行器已变化，保留原件，暂不执行。',project_work_restart_limit:'本工作的这一次重做已使用；原失败与报告保留，不再增加修正机会。可明确新建一项任务。',project_work_restart_requires_current_check:'原失败后继不通过普通重新准备增加机会；请使用当前条件核对或原记录继续入口。',project_work_current_check_incomplete:'上次当前核对尚不能完整核清；原件保留，不自动替换或执行。',project_work_proposal_json_invalid:'上次准备已完整结束，但方案中的 JSON 字符串无法读取；原报告保留，请沿同一工作重新准备。',project_work_previous_preparation_changed:'上次准备原件在发送前发生变化，当前准备已停止；请核对原记录。',project_work_preparation_input_limit:'本次准备输入超过原有完整材料上限，原工作保留；不会截断或自动重发。',project_work_observation_material_limit:'本次获准文件无法装配有余量的任务观察，原方案保留。请沿原工作重新核对工程范围，不扩大写权或关闭预算检查。',implementation_observation_material_missing:'本次获准材料不能在原观察预算内装配，原件保留，尚未发送实施。',project_work_validation_esm_syntax_required:'冻结验证定义不是登记的 ESM 脚本语法；原方案保留，请沿本工作重新准备。',project_work_validation_esm_import_required:'登记验证使用 ESM import，没有全局 require；原方案保留，请沿本工作重新准备。',project_work_validation_no_script_arguments:'登记验证从当前目录读取材料，不附加脚本参数；原方案保留，请沿本工作重新准备。',implementation_validation_tree_changed:'原工作文件或索引已变化，原报告与改动保留，暂不发送修正。',implementation_validation_original_changed:'原验证证据已变化，暂不发送修正。',implementation_validation_correction_consumed:'原工作的一次验证修正已经登记，请查看原结果；不会再次发送。',implementation_validation_empty_budget_required:'这条有界修正只支持原条件性空预算且无账本的工作，当前配置不满足。',work_validation_material_consent_required:'需要在本机本人窗口确认这份准确验收定义可只读提供给原实施者。',implementation_validation_writer_active_or_unknown:'原写者或控制程序仍活跃或状态未明，暂不接续修正。',implementation_validation_request_active:'原请求仍在运行，请等待原执行返回。',implementation_original_controller_active_or_unknown:'原控制程序仍在运行或状态未明，暂不发送实施任务。',implementation_first_send_baseline_not_unique:'原测试基线不能唯一核清，原件保留，暂不发送实施任务。',repair_index_file_type_unsupported:'原工作区的完整 Git 索引未通过检查；已有记录保留，不自动重新发送。','controlled_result_not_final:non_terminal_agent_message':'本次准备未通过严格的最终结果核验；原问题和捕获保留，不代表已形成可执行方案。',project_work_environment_changed_prepare_again:'登记的验证环境已变化，请沿原工作明确重新准备；原方案和捕获保留。',project_work_environment_probe_failed:'登记的隔离验证环境探测未完成，请先核对原环境；不会发送实施。',project_work_environment_original_unknown:'原验证环境探测是否结束尚未核清，保留原件，暂不新增准备。',project_work_stopped:'原工作已停止，原件保留。继续处理需明确重新核对这项工作。',project_work_repository_location_required:'先填写并保存这个项目的本机文件夹。草案已经保留。',project_work_repository_identity_mismatch:'这个文件夹的 GitHub 仓库与当前项目不符，请选择正确的项目文件夹。',project_work_repository_path_invalid:'没有找到有效的本机 Git 仓库，请核对文件夹位置。',project_work_source_fetch_failed:'尚未取得这次固定主干资料。请检查网络与现有 GitHub 登录后，继续准备同一工作。',project_work_repository_commit_required:'当前仓库没有可核对的固定提交，草案仍然保留。',project_work_local_owner_window_unavailable:'本机确认窗口未能打开，尚未批准或执行。请检查本机浏览器后重试。',project_work_source_changed_prepare_again:'Issue 或代码起点已变化，请重新准备这项工作。原材料和结果继续保留。',project_work_original_active_or_unknown:'原执行仍在处理或状态未明，先查看原执行；不会另发一次。',project_work_preparation_active_or_unknown:'原准备仍在运行或状态未明，请先刷新查回原记录。',project_work_preparation_interrupted:'前次准备没有完整结束，原件已保留。确认后可重新准备一个版本。',project_work_requirements_need_clarification:'准备发现尚待明确的事项，请看下方问题，补充目标后继续。',project_work_result_branch_changed:'成果分支已被其他操作移动，原成果仍保留；需要先核对该分支。',project_work_result_branch_in_use:'这条成果分支正在其他工作区使用，尚未改动它。',project_work_result_workspace_changed:'成果工作区有外部修改，已保留，尚未覆盖。',project_work_result_git_unknown:'上次成果接回是否结束仍未核清，原现场已保留，暂不新增接回动作。',project_work_owner_source_unknown:'批准评论发送结果尚未核清。继续只查回原评论，不会重复发布。',project_work_preparation_changed:'准备内容已变化，请刷新后核对当前版本。',project_work_owner_identity_not_configured:'当前账号与已登记的批准身份不符，尚未开始执行。',project_work_preparation_stopped:'已停止本次准备；原话与捕获保留。',project_work_previous_result_not_received:'请先接回原完整成果，再核对下一次准备。'}[code]||implementationReason(code));
function projectWorkKey(){return gh.account&&gh.selected?gh.account.id+':'+gh.selected.id+':'+gh.selected.nodeId:null;}
function projectWorkData(){const id=projectWorkKey();if(!id)return null;let d=projectWorkProjects.get(id);if(!d||d.epoch!==gh.epoch){d={epoch:gh.epoch,ready:false,loading:false,reloadDetail:false,pending:false,works:[],settings:null,selected:null,detail:null,error:null,actionError:null,issue:'',goal:'',repositoryPath:'',createId:crypto.randomUUID(),newWork:false,requestedIssue:null,composing:false};projectWorkProjects.set(id,d);}return d;}
async function projectWorkPost(path,body){const r=await workspaceFetch('/api/project-work'+path,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'}),j=await r.json();if(!r.ok)throw new Error(j.error||'project_work_unavailable');return j;}
function projectWorkDetailRunning(d){
  const detail=d.detail;
  return detail?.draft&&detail.draft.id===d.selected&&
    (detail.ownsIssueReview||[detail.explanation,detail.issueReview,detail.issueRevision,detail.integrationReview,
      ...(detail.sharedRequests||[]).map(receipt=>receipt.delivery?.explanation)].some(job=>job?.state==='running')||
      detail.execution?.requests?.some(request=>request.controllerActive)||!!detail.reviewCommands?.length);
}
function projectReviewRefusal(review){
  const label=review.reason==='native_model_cyber_policy_refused'?'原生模型报告网络安全拒绝':'原生模型拒绝本轮审核';
  return append(el('details',null,'panel'),el('summary',label+' · '+review.refusal.company+' '+review.refusal.model),
    el('p',review.refusal.message,'chat-text'));
}
function projectExplanationRetry(explanation){
  const reason=explanation.reason;
  return el('p','上次解读已核实未发出模型输入。'+(reason&&reason!=='native_input_not_started'?' 原失败记录 '+reason:''),'small');
}
function projectExplanationStatus(explanation,shared=false){
  if(explanation.state==='material_limit')return el('p','完整解读材料超过本机输入上限。本次发出 0 条模型输入。原错误 '+explanation.reason,'small');
  if(explanation.state==='model_policy_refused'){
    const {provider,model,message}=explanation.refusal;
    return el('p','模型拒绝解读此候选。来源 '+[provider,model].filter(Boolean).join(' / ')+'。原文 '+message,'small');
  }
  if(explanation.state==='running')return el('p',shared?'正在解读共同成果。':'正在生成此候选的交付解读。','small');
  return el('p',shared?'原解读结果待核。':'原交付解读请求已保留，完整结果待核。','small');
}
async function loadProjectWorks(detail=false){
  const d=projectWorkData(),identity=projectWorkKey(),epoch=gh.epoch,current=()=>identity===projectWorkKey()&&epoch===gh.epoch;
  if(!d)return;
  if(d.loading){
    // Opening work or finishing an action may request fresher detail during a poll.
    if(detail)d.reloadDetail=true;
    return;
  }
  d.loading=true;
  try{const value=await api('/api/project-work');if(!current())return;Object.assign(d,value,{ready:true,error:null});
    if(!d.repositoryPath&&value.settings)d.repositoryPath=value.settings.repositoryPath;
    if(d.reloadDetail)return;
    if(!d.selected&&!d.newWork){const conversation=chatData()?.conversationId;d.selected=d.requestedIssue!==null?value.works.find(w=>w.issue.number===d.requestedIssue)?.id??null:value.works.find(w=>w.conversationId===conversation)?.id??value.works[0]?.id??null;}
    const summary=value.works.find(w=>w.id===d.selected),signature=JSON.stringify([summary?.updatedAt,summary?.execution?.phase,summary?.execution?.status,summary?.execution?.H1,summary?.execution?.lastRecordedAt,summary?.execution?.reason]);
    if(d.selected&&(detail||summary?.active||summary?.issueReviewActive||signature!==d.detailSignature||projectWorkDetailRunning(d))){
      const result=await api('/api/project-work/'+d.selected);
      if(!current()||d.reloadDetail||d.selected!==result.draft.id)return;
      d.detail=result;d.detailSignature=signature;if(!d.goalEdited)d.goal=result.draft.draftGoal??result.draft.goal;
    }
  }catch(e){if(current()&&!d.reloadDetail){d.error=projectWorkError(e.message);d.ready=true;}}
  finally{
    d.loading=false;
    if(current()){
      if(d.reloadDetail){
        d.reloadDetail=false;
        await loadProjectWorks(true);
      }else{
        if(!d.composing)render();
        // A detail can be ready while its preceding list still shows a running review.
        if(d.works.some(w=>w.active||w.execution?.controllerActive||w.id===d.selected&&w.issueReviewActive)||(d.ownerPending||[]).length||
           d.issueProposal?.state==='running'||projectWorkDetailRunning(d))
          setTimeout(()=>{if(current())void loadProjectWorks();},1500);
      }
    }
  }
}
async function projectWorkAction(action,busy='pending'){
  const d=projectWorkData(),identity=projectWorkKey(),epoch=gh.epoch,current=()=>identity===projectWorkKey()&&epoch===gh.epoch;if(!d||d[busy])return;d[busy]=true;d.actionError=null;render();
  try{await action(d,current);if(!current())return;await loadProjectWorks(true);if(current())void loadProjectChat();}
  catch(e){if(current())d.actionError=projectWorkError(e.message);}
  finally{d[busy]=false;if(current())render();}
}
// A different work's validation can keep the ordinary action pending for minutes.
async function stopProjectWork(d,id){
  if(projectWorkData()!==d||d.selected!==id||d.detail?.draft.id!==id)return;
  const stops=d.stops??=new Map();
  if(stops.get(id)?.pending)return;
  stops.set(id,{pending:true,message:'正在提交停止请求。'});render();
  try{
    await projectWorkPost('/'+id+'/stop',{});
    stops.set(id,{message:'已请求停止，正在核对原执行结果。'});
    if(projectWorkData()===d){await loadProjectWorks(true);if(projectWorkData()===d)void loadProjectChat();}
  }catch(e){stops.set(id,{error:true,message:'未能确认停止。'+projectWorkError(e.message)});}
  finally{if(projectWorkData()===d)render();}
}
function openProjectWork(number=null,id=null){
  const d=projectWorkData();if(!d)return;if($('report-dialog').open)$('report-dialog').close();
  if(number!==null){d.issue=String(number);const existing=d.works.find(w=>w.issue.number===number);d.selected=existing?.id??null;d.detail=null;d.detailSignature=null;d.goal='';d.goalEdited=false;d.newWork=false;}
  if(id){d.selected=id;d.detail=null;d.detailSignature=null;d.goalEdited=false;d.newWork=false;}
  d.requestedIssue=id?null:number;view='project-work';render();void loadProjectWorks(true);
}
function projectWorkLauncher(){
  const panel=append(el('section',null,'panel'),el('h2','在这个项目中处理工作'),el('p','从一条 Issue 开始。同序调查材料、准备实施，并把完整成果接回这个项目。','small'));
  if(!entryInfo?.projectWork){panel.append(el('p','此设备尚未启用项目工作准备；已有任务与报告仍可查看。','small'));return panel;}
  const d=projectWorkData(),start=el('button','从 Issue 开始一项工作');start.onclick=()=>openProjectWork();panel.append(start);
  if(d&&!d.ready&&!d.loading)queueMicrotask(()=>loadProjectWorks());
  if(d?.error)panel.append(el('p',d.error,'github-error'));
  for(const w of d?.works.slice(0,5)||[]){const button=el('button','Issue #'+w.issue.number+' · '+projectWorkLabels[w.stage],'outline');button.onclick=()=>openProjectWork(null,w.id);panel.append(button);}return panel;
}
function projectWorkReviewReport(company,seat,historical=false){
  const report=append(el('details',null,'panel'),el('summary',[company,seat.model,seat.exchanged.verdict].filter(Boolean).join(' · ')),
    historical?el('p','历史报告，材料交付待核。','small'):null,
    el('p',seat.initial.report,'chat-text'));
  const reports=seat.reports??[seat.initial,seat.exchanged];
  for(const [index,page] of reports.slice(1,-1).entries()){
    const part=append(el('details'),el('summary','补读 '+(index+1)),el('p',page.report,'chat-text'));
    for(const finding of page.findings??[])part.append(el('p',finding.id+' · '+finding.description),el('pre',finding.evidence.join('\n')));
    for(const gap of page.coverageGaps??[])part.append(el('p','待补证据 · '+gap));
    for(const question of page.ownerQuestions??[])part.append(el('p','本人问题 · '+question));
    report.append(part);
  }
  report.append(el('p',seat.exchanged.report,'chat-text'));
  const findings=[...new Map(reports.flatMap(r=>r.findings??[]).map(f=>[JSON.stringify(f),f])).values()];
  const gaps=[...new Set(reports.flatMap(r=>r.coverageGaps??[]))];
  if(findings.length){
    const list=el('ul');
    for(const finding of findings)list.append(append(el('li'),el('strong','P'+finding.priority+' · '+finding.id),
      el('p',finding.description,'chat-text'),append(el('ul'),...finding.evidence.map(evidence=>el('li',evidence)))));
    report.append(el('p','审查发现','small'),list);
  }
  if(gaps.length)report.append(el('p','待补证据','small'),append(el('ul'),...gaps.map(gap=>el('li',gap))));
  const questions=[...new Set(reports.flatMap(r=>r.ownerQuestions??[]))];
  if(questions.length){
    report.append(el('p','等待本人决定','small'),append(el('ul'),...questions.map(question=>el('li',question))));
  }
  return report;
}
function renderProjectWork(){
  const d=projectWorkData();if(!d||d.composing)return;
  const focus=document.activeElement,caret=focus&&['work-goal','work-repository','work-issue','work-issue-proposal-goal'].includes(focus.id)?{id:focus.id,start:focus.selectionStart,end:focus.selectionEnd}:null;
  renderGithub();const page=append(el('div'),intro(gh.selected.fullName+' · 项目工作','保存准备、实际执行和完整成果分别保留；切换或刷新不会重复发送。'));
  const back=el('button','返回 Issues 与 PR','outline');back.onclick=()=>enterView('github');page.append(back);
  if(!d.ready){page.append(el('p','正在读取原工作…'));$('content').replaceChildren(page);if(!d.loading)queueMicrotask(()=>loadProjectWorks(true));return;}
  if(d.ownerPending?.length)page.append(el('p','已在本机浏览器打开本人确认窗口。请在那里核对并确认；这里会自动读取后续进度。','note-card'));
  if(d.actionError||d.error)page.append(el('p',d.actionError||d.error,'github-error'));
  const setup=append(el('section',null,'panel'),el('h2',d.settings?.verified===false?'项目位置已保存，等待核对':d.settings?'项目设置（已保存，可复用）':'首次设置：本机项目文件夹'),el('p','只需为这个项目设置一次。同序核对仓库身份，使用固定提交准备独立工作区，不覆盖你当前未提交的工作。','small'));
  const path=el('input');path.id='work-repository';path.value=d.repositoryPath;path.placeholder='填写本机 Git 项目文件夹的绝对路径';path.oninput=()=>{d.repositoryPath=path.value;};const save=el('button','保存并核对项目位置');save.disabled=d.pending;save.onclick=()=>projectWorkAction(x=>projectWorkPost('/settings',{repositoryPath:x.repositoryPath}));setup.append(append(el('label','本机项目文件夹'),path),save);if(d.settings?.problem)setup.append(el('p',projectWorkError(d.settings.problem),'github-error'));page.append(setup);
  if(d.development)page.append(el('p','项目开发授权已登记，后续工作启动时会核对原批准。','note-card'));
  const proposal=append(el('details',null,'panel'),el('summary','从目标拟定新的 Issue'));
  proposal.open=!!d.issueProposalOpen;
  proposal.ontoggle=()=>{d.issueProposalOpen=proposal.open;};
  const originalProposal=d.issueProposal;
  const proposalGoal=el('textarea');proposalGoal.id='work-issue-proposal-goal';proposalGoal.rows=3;proposalGoal.maxLength=2048;
  proposalGoal.value=d.issueProposalGoal??originalProposal?.goal??'';
  proposal.append(append(el('label','说明希望项目实现的行为'),proposalGoal));
  const createProposal=el('button','拟定 Issue 和验收计划','outline');
  const sameGoal=()=>originalProposal?.requestId&&originalProposal.goal?.trim()===proposalGoal.value.trim();
  const readOnly=()=>sameGoal()&&originalProposal.state!=='saved';
  function showProposalAction(){
    if(sameGoal())d.issueProposalId=originalProposal.requestId;
    createProposal.textContent=readOnly()?'核对原草案请求':sameGoal()?'继续拟定原草案':originalProposal?'为新目标拟定 Issue 和验收计划':'拟定 Issue 和验收计划';
    createProposal.disabled=d.pending||!readOnly()&&(d.issueDraftAvailable===false||originalProposal?.state==='running'||originalProposal?.publicationPending);
  }
  proposalGoal.oninput=()=>{d.issueProposalGoal=proposalGoal.value;d.issueProposalId=null;showProposalAction();};
  showProposalAction();
  createProposal.onclick=()=>{
    if(projectWorkData()!==d||d.issueProposal!==originalProposal)return;
    if(readOnly())return loadProjectWorks(true);
    const requestId=d.issueProposalId??=crypto.randomUUID(),goal=sameGoal()?originalProposal.goal:proposalGoal.value;
    return projectWorkAction(()=>projectWorkPost('/draft-issue',{requestId,goal}));
  };
  proposal.append(createProposal);
  if(d.issueDraftAvailable===false)proposal.append(el('p','启用编程工作流后可拟定新草案。已有草案和 GitHub Issue 仍可打开。','small'));
  if(originalProposal?.state==='running'){
    proposal.append(el('p','正在拟定 Issue 和验收计划。','small'));
    const stopDraft=el('button','停止拟定这份草案','outline');
    stopDraft.disabled=!!d.stoppingDraft;
    stopDraft.onclick=()=>projectWorkAction(()=>projectWorkPost('/'+originalProposal.requestId+'/stop-draft',{}),'stoppingDraft');
    proposal.append(stopDraft);
    const command=originalProposal.nativeCommand;
    if(command){
      proposal.open=true;
      proposal.append(el('h3','Codex 等待这条命令的决定'),el('pre',command.command),el('p',command.cwd,'small'));
      if(command.reason)proposal.append(el('p',command.reason));
      for(const [label,decision] of [['允许此命令一次','accept'],['拒绝此命令','decline']]){
        if(decision==='accept'&&!command.allowOnce)continue;
        const button=el('button',label);button.disabled=d.pending;
        button.onclick=()=>projectWorkAction(()=>projectWorkPost('/draft-command',{requestId:originalProposal.requestId,sha256:command.sha256,decision}));
        proposal.append(button);
      }
    }
  }else if(originalProposal?.state==='stopped'){
    proposal.append(el('p','已停止后续拟定，原草案请求和已发出的输入保留。','small'));
  }else if(originalProposal?.state==='refused'){
    proposal.open=true;
    proposal.append(el('h3',originalProposal.stage==='author'?'Issue 作者明确拒绝了本次请求':'验收计划拟定者明确拒绝了本次请求'),
      el('pre',originalProposal.refusal.message||'原生程序未返回说明。'),el('p','原请求已保留，未自动重试。','small'));
  }
  else if(originalProposal?.state==='ready'){
    proposal.append(el('h3',originalProposal.title),el('pre',originalProposal.body),el('p','草案已包含独立对话制定的验收计划，等待在 GitHub 提交并进行正式需求审核。','small'));
    const destination=new URL('https://github.com/'+gh.selected.fullName+'/issues/new');
    destination.searchParams.set('title',originalProposal.title);destination.searchParams.set('body',originalProposal.body+'\n\n<!-- tongxu-issue-proposal:'+originalProposal.requestId+' -->');
    const githubDraft=el('button','在 GitHub 打开待提交的 Issue','outline');
    githubDraft.disabled=d.pending;
    githubDraft.onclick=()=>projectWorkAction(async(_,current)=>{
      const popup=window.open('about:blank','_blank');
      if(!popup)throw new Error('project_issue_publication_window_unavailable');
      popup.opener=null;
      try{
        await projectWorkPost('/issue-publication',{requestId:originalProposal.requestId});
        if(current())popup.location.replace(destination.href);else popup.close();
      }catch(error){popup.close();throw error;}
    });
    if(originalProposal.needsSeal){
      const seal=el('button','核对并登记已有草案，不重新拟定','outline');seal.disabled=d.pending;
      seal.onclick=()=>projectWorkAction(()=>projectWorkPost('/draft-issue',{requestId:originalProposal.requestId,goal:originalProposal.goal,sealOnly:true}));
      proposal.append(seal);
    }else if(originalProposal.publishedIssue)proposal.append(el('p','已关联 GitHub Issue #'+originalProposal.publishedIssue+'。','small'));
    else if(!originalProposal.publicationAbandoned)proposal.append(githubDraft);
    else proposal.append(el('p','已结束这次待关联的发布，草案仍保留。','small'));
    if(originalProposal.publicationPending){
      const abandon=el('button','结束未提交的发布','outline');abandon.disabled=d.pending;
      abandon.onclick=()=>projectWorkAction(()=>projectWorkPost('/abandon-issue-publication',{requestId:originalProposal.requestId}));
      proposal.append(el('p','若已提交，在下方填写实际 Issue 编号。若没有在 GitHub 提交，可以结束这次发布。','small'),abandon);
    }
  }else if(originalProposal)proposal.append(el('p','原草案请求已保存，完整结果待核。','small'));
  page.append(proposal);
  const choose=append(el('section',null,'panel'),el('h2','选择一项 Issue 工作')),number=el('input');number.id='work-issue';number.type='number';number.min='1';number.value=d.issue;number.oninput=()=>{if(d.issue!==number.value)d.createId=crypto.randomUUID();d.issue=number.value;};choose.append(append(el('label','Issue 编号'),number));
  const openWork=(label,issueProposalId)=>{
    const button=el('button',label);button.disabled=d.pending;
    button.onclick=()=>projectWorkAction(async(x,current)=>{
      const chat=chatData(),conversationId=chat?.conversationId||crypto.randomUUID();
      const work=await projectWorkPost('/create',{requestId:x.createId,conversationId,issueNumber:Number(x.issue),goal:issueProposalId?originalProposal.goal:x.newWork||x.detail&&x.detail.draft.issue.number!==Number(x.issue)?'':x.goal,newWork:x.newWork,...(issueProposalId?{issueProposalId}:{})});
      if(!current())return;
      x.selected=work.id;x.newWork=false;x.createId=crypto.randomUUID();x.goalEdited=false;
      if(chat&&chat.conversationId!==work.conversationId)chooseProjectConversation(work.conversationId);
    });
    choose.append(button);
  };
  openWork(d.newWork?'保存一次新的工作':'保存或打开这项工作');
  if(originalProposal?.publicationPending)openWork('关联草案并打开',originalProposal.requestId);
  for(const w of d.works){const open=el('button','打开 #'+w.issue.number+' '+w.issue.title,'quiet');open.onclick=()=>openProjectWork(null,w.id);choose.append(open);}page.append(choose);
  const item=d.detail?.draft;
  if(item&&item.id===d.selected){
    const resultStatus=d.detail.resultStatus,current=d.works.find(w=>w.id===item.id),active=!!(current?.active||current?.issueReviewActive||current?.execution?.controllerActive),section=append(el('section',null,'panel'),el('h2','Issue #'+item.issue.number+' · '+item.issue.title),el('p',item.delivery?.status==='received'&&resultStatus?.latest&&!resultStatus.current?'此工作有更新一轮，成果状态待核':projectWorkLabels[current?.stage||item.stage]||item.stage));
    const issueReview=d.detail.issueReview;
    for(const choice of d.detail.issueProposalChoices||[]){
      const attach=el('button','确认原草案：'+choice.goal,'outline');attach.disabled=d.pending||active;
      attach.onclick=()=>projectWorkAction(()=>projectWorkPost('/create',{requestId:crypto.randomUUID(),conversationId:item.conversationId,
        issueNumber:item.issue.number,goal:choice.goal,newWork:false,issueProposalId:choice.id}));
      section.append(attach);
    }
    if(item.issueReviewRequired&&!d.detail.issueAcceptancePlan&&!item.catalog&&!item.stopRequested)
      section.append(el('p','请先在 GitHub Issue 中填写用户验收计划。','small'));
    const canReviewIssue=d.detail.issueAcceptancePlan&&!item.catalog&&!item.stopRequested;
    for(const receipt of d.detail.sharedRequests||[]){
      const open=el('button',(receipt.cancelled?'已撤回的共同补充 ':'查看共同补充 ')+receipt.requestId,'outline');
      open.onclick=()=>chooseProjectConversation(receipt.conversationId);
      section.append(open);
      if(receipt.evidenceUnavailable)section.append(el('p','共同成果的本地原件未能核实，已保留登记记录。','github-error'));
      if(!receipt.cancelled&&!receipt.delivery&&receipt.validation){
        const v=receipt.validation;
        const message=v.state==='failed'?'当前共同验证失败，提交 '+v.H:
          v.state==='not_started'?'当前组合尚未验证':
          v.state==='tested'?'当前共同验证已通过，交付登记待核':'当前共同验证状态待核';
        section.append(el('p',message+(v.B?' · 目标 '+v.target+' '+v.B:''),v.state==='failed'?'github-error':'small'));
      }
      for(const ref of receipt.history||[]){
        const history=el('section',null,'collaboration'),open=el('button',(ref.passed===false?'核对历史验证失败 ':'核对历史成果 ')+ref.H,'outline');
        history.append(el('p','原目标 '+ref.target+' '+ref.B,'small'),open);section.append(history);
        open.onclick=async()=>{
          if(projectWorkData()!==d||d.selected!==item.id||open.disabled)return;
          open.disabled=true;
          try{
            const original=await api('/api/project-work/'+item.id+'/shared-history/'+receipt.requestId+'/'+ref.H);
            if(original.H!==ref.H||original.B!==ref.B||original.target!==ref.target)throw Error('project_shared_supplement_binding_changed');
            history.append(el('p','历史受测树 '+original.T+' · 登记计划 '+original.criteria.testPlanSha256,'small'));
            if(original.validation?.passed===false)history.append(el('p','历史验证失败 · '+original.validation.tools.map(t=>t.id+' '+t.status).join('，'),'github-error'));
            if(original.explanation?.state==='returned')history.append(el('div',original.explanation.report,'chat-text'));
          }catch{history.append(el('p','历史成果原件未能核实。','github-error'));open.disabled=false;}
        };
      }
      const result=receipt.delivery;
      if(!result)continue;
      const shared=append(el('section',null,'collaboration'),el('h3','共同组合成果'),
        el('p','受测提交 '+result.H+' · 目标 '+result.target+' '+result.B,'small'),
        el('p','受测树 '+result.T+' · 登记计划 '+result.criteria.testPlanSha256,'small'));
      const history=result.applicability&&result.applicability!=='current';
      if(history){
        shared.append(el('p',result.applicability==='changed'?'项目或要求已变化。显示历史验收结果。':'暂时无法连接 GitHub，显示历史验收结果。当前交付条件待核实。','small'));
        const retry=el('button','重新核对当前状态','outline');
        retry.onclick=()=>openProjectWork(null,item.id);shared.append(retry);
      }
      if(!history&&result.formalWork){
        shared.append(formalReviewPanel(result.formalWork.source,result.formalWork));
        const candidate=result.formalWork.candidate;
        const sources=new Set((state?.receptions||[]).filter(entry=>{
          const c=entry.candidate;
          return c?.repository===candidate.repository&&c.pr===candidate.pr&&c.H===result.H&&c.B===result.B&&c.targetRef===result.target;
        }).map(entry=>entry.source));
        for(const task of state?.tasks||[])if(sources.has(task.id)){
          const reception=receptionPanel(task);
          if(reception)shared.append(reception);
        }
      }
      const explanation=result.explanation;
      if(explanation?.state==='returned')shared.append(el('div',explanation.report,'chat-text'));
      else if(explanation&&explanation.state!=='ready_to_retry'){
        shared.append(projectExplanationStatus(explanation,true));
        if(explanation.state==='running'&&result.workId&&result.workId!==item.id){
          const open=el('button','前往负责的工作查看解读命令许可','outline');
          open.onclick=()=>openProjectWork(null,result.workId);shared.append(open);
        }
      }
      else if(!history&&!item.stopRequested){
        if(explanation)shared.append(projectExplanationRetry(explanation));
        const explain=el('button',explanation?'接续共同成果解读':'解读共同成果','outline');explain.disabled=d.pending;
        explain.onclick=()=>projectWorkAction(()=>projectWorkPost('/'+item.id+'/explain',
          {H:result.H,B:result.B,target:result.target,sharedRequestId:receipt.requestId}));
        shared.append(explain);
      }
      section.append(shared);
    }
    if(canReviewIssue){
      const source=el('a','打开 GitHub 上的 Issue 和验收计划');
      source.href=item.issue.url;source.target='_blank';source.rel='noopener noreferrer';section.append(source);
    }
    if(d.detail.issueVersion||d.detail.canCheckIssueFacts){
      const facts=append(el('section',null,'panel'),el('h3','Issue 事实记录'));
      const version=d.detail.issueVersion;
      if(version){
        const accepted=append(el('details'),el('summary','查看已接回的事实版本'),
          el('p','原审定正文 '+version.reviewedBodySha256,'small'),el('p','当前正文 '+version.observedBodySha256,'small'));
        for(const {appendix} of version.revisions)accepted.append(el('pre',appendix));
        facts.append(accepted);
      }
      if(d.detail.canCheckIssueFacts){
        const check=el('button','核对工程事实追加','outline');check.disabled=d.pending;
        check.onclick=()=>projectWorkAction(async page=>{
          page.issueFactsPreview=null;
          page.issueFactsPreview={id:item.id,...await projectWorkPost('/'+item.id+'/check-issue-facts',{})};
        });facts.append(check);
        const preview=d.issueFactsPreview?.id===item.id?d.issueFactsPreview:null;
        if(preview?.appendix){
          facts.append(el('p',preview.state==='ready'?'GitHub 已读回这条事实，可接回原工作。原审定要求、登记测试和既有执行记录继续适用。':
            '可由工程负责人把以下原执行事实追加到 GitHub Issue，然后再次核对。','small'),el('pre',preview.appendix));
          if(preview.state==='ready'){
            const accept=el('button','接回这版事实记录');accept.disabled=d.pending;
            accept.onclick=()=>projectWorkAction(async page=>{
              await projectWorkPost('/'+item.id+'/accept-issue-facts',{bodySha256:preview.revision.bodySha256});page.issueFactsPreview=null;
            });facts.append(accept);
          }
        }
      }
      section.append(facts);
    }
    if(canReviewIssue&&(!issueReview||issueReview.requiredExecutionKind||issueReview.state==='ready_to_retry')){
      const review=el('button',issueReview?.state==='ready_to_retry'?'继续原 Issue 双公司审查':'对这版 Issue 发起双公司审查','outline');review.disabled=d.pending||active;
      review.onclick=()=>projectWorkAction(()=>projectWorkPost('/'+item.id+'/review-issue',{issueBodySha256:item.issue.bodySha256}));section.append(review);
    }
    if(issueReview?.state==='returned'){
      section.append(el('p',issueReview.executionKind==='fixture'?((issueReview.historicalApproval??issueReview.approved)?'协议样例已交换并通过。':'协议样例尚待返工或确认。'):(issueReview.historicalApproval??issueReview.approved)?'两家公司已对本版需求交换并通过。':'本版需求尚待返工或确认。','small'));
      if(issueReview.requiredExecutionKind)section.append(el('p','历史审查与本次执行方式不同，请发起本次审查。','small'));
      if(issueReview.historical)section.append(el('p',issueReview.historical.executionKind==='fixture'?'先前的协议样例回执已保留。':'先前的原生双审回执已保留。','small'));
      if(issueReview.unresolvedFindings?.length)section.append(append(el('details',null,'panel'),el('summary','查看原审查仍待处理的问题'),
        append(el('ul'),...issueReview.unresolvedFindings.map(f=>el('li','P'+f.priority+' · '+f.description)))));
      for(const [company,record] of [['OpenAI',issueReview.correctness],[issueReview.minimality?.company||'Moonshot',issueReview.minimality]]){
        if(record)section.append(projectWorkReviewReport(company,record));
      }
      if(d.detail.canReviseIssue&&!item.catalog&&!item.stopRequested){
        const revision=d.detail.issueRevision;
        if(!revision){
          const revise=el('button','让作者根据两份审核报告修订','outline');revise.disabled=d.pending||active;
          revise.onclick=()=>projectWorkAction(()=>projectWorkPost('/'+item.id+'/revise-issue',{issueBodySha256:item.issue.bodySha256}));section.append(revise);
        }else if(revision.state==='ready'){
          section.append(append(el('details',null,'panel'),el('summary','查看作者提出的修订正文'),el('pre',revision.body)));
          const publish=el('button','请本人核对并发布修订','outline');publish.disabled=d.pending||active;
          publish.onclick=()=>projectWorkAction(()=>projectWorkPost('/'+item.id+'/publish-issue-revision',{
            issueBodySha256:item.issue.bodySha256,proposalSha256:revision.bodySha256}));section.append(publish);
        }else if(revision.state==='refused'&&revision.refusal){
          section.append(el('p','作者拒绝了本次修订，原请求不会自动重发。','small'),projectReviewRefusal(revision));
        }else section.append(el('p',revision.state==='running'?'作者正在修订。':'原修订请求已保留，结果待核。','small'));
      }
    }else if(issueReview?.state==='refused'&&issueReview.refusal){
      section.append(projectReviewRefusal(issueReview));
    }else if(issueReview){
      section.append(el('p',issueReview.state==='ready_to_retry'?
        !issueReview.reason?'两席均已核实未发送审查输入，可继续本版审查。':({
          project_issue_review_attachment_required:'第二席收到的材料被截断，原件已保存。可用完整材料继续本版审查。',
          project_issue_review_primary_timeout_readback_available:'首席初审超时，第二席尚未收到输入。可核对首席原会话后接续。',
          project_issue_review_peer_initial_unsent:'首席初审已保留，第二席尚未收到输入。可继续第二席初审。',
          project_issue_review_peer_format_recovery_available:'第二席已返回报告，格式无法解析。可在原会话补正格式。',
          project_issue_review_interrupted_exchange_readback_available:'两席已完成初审，第二席的交换回复中断。可核对原件后继续交换。',
          project_issue_review_peer_exchange_available:'首席的交换意见已保存，可继续第二席交换。',
          project_issue_review_peer_interrupted_readback_available:'第二席初审已中断，可先核对原会话后接续。',
          project_issue_review_original_resume_available:'第二席未交回报告，可核对原命令和会话后接续。',
          project_issue_review_read_resume_available:'第二席的附件读取许可未得到答复，可接续原会话。',
          project_issue_review_original_writer_recheck_available:'原会话仍被占用，可重新核对写入权。'
        }[issueReview.reason]||'原审查记录已保留，请核对发送进度后接续。'):
        issueReview.state==='running'?'正在进行本版 Issue 的独立审查和交流。':'本版 Issue 的原审查保留，完整结论待核。','small'));
      if(issueReview.reason==='formal_pass_has_unresolved_work')
        section.append(el('p','原审查的通过结论和它列出的未解决项冲突。需要核实该审查结论。','github-error'));
    }
    const closeoutBinding=d.detail.issueRevisionCloseout;
    if(closeoutBinding){
      const closeout=el('button','结清已停止的未发送修订','outline');closeout.disabled=d.pending;
      closeout.onclick=()=>projectWorkAction(()=>projectWorkPost('/'+item.id+'/close-unsent-issue-revision',closeoutBinding));
      section.append(closeout);
    }
    if(current?.problem||item.problem)section.append(el('p',projectWorkError(current?.problem||item.problem),'github-error'));
    if(item.events?.some(event=>event.kind==='expired_grant_failure_closed'&&event.detail===item.requestId))section.append(el('p','原超时已结清，原失败记录保留。项目委托已到期。可在同一工作选择「重新核对并准备」，再由本人确认新授权后开始实施。','small'));
    const goal=el('textarea');goal.id='work-goal';goal.rows=4;goal.maxLength=2048;goal.value=d.goal;goal.placeholder='补充希望得到的结果或必须保留的行为；无需列出工程文件和命令。';goal.oninput=()=>{d.goal=goal.value;d.goalEdited=true;};goal.oncompositionstart=()=>{d.composing=true;};goal.oncompositionend=()=>{d.composing=false;};section.append(append(el('label','本次目标与必要补充'),goal));if(item.draftGoal!=null)section.append(el('p','补充原话已保留为待准备草案；下方范围仍属于原版本，重新准备完成前不会采用这些补充。','small'));
    const canReuse=d.detail.canPrepareRegisteredValidation;
    if(canReuse){
      const reuse=el('button','按已审计划准备开工');
      reuse.disabled=d.pending||active;
      reuse.onclick=()=>projectWorkAction(x=>projectWorkPost('/'+item.id+'/prepare',{goal:x.goal,projectDevelopment:true}));
      section.append(reuse);
    }
    if(item.preparation?.registeredValidation?.kind==='reviewed_issue_test'){
      const test=el('a','查看已冻结的项目验证');
      test.href='https://github.com/'+item.issue.url.split('/').slice(3,5).join('/')+'/blob/'+item.preparation.H+'/'+item.preparation.registeredValidation.path;
      test.target='_blank';test.rel='noopener noreferrer';section.append(test);
    }
    if(item.preparation?.registeredValidation?.kind==='project_registered_tests'){
      const plan=item.preparation.registeredValidation;
      section.append(append(el('details',null,'panel'),el('summary','查看已登记的项目构建和测试'),
        el('p','验证计划 '+plan.testPlanSha256,'small'),el('pre',item.preparation.proposal.validation.script)));
    }
    const prepare=el('button',canReuse?'独立准备一份验收定义':item.preparation?'重新核对并准备':'让同序准备这项工作',canReuse?'outline':undefined);
    prepare.disabled=d.pending||active;
    prepare.onclick=()=>projectWorkAction(x=>projectWorkPost('/'+item.id+'/prepare',{goal:x.goal}));
    section.append(prepare);
    if(item.preparation?.proposal&&!item.catalog&&!item.stopRequested){const recheck=el('button','只重新核对当前条件，不重做模型调查');recheck.disabled=d.pending||active;recheck.onclick=()=>projectWorkAction(()=>projectWorkPost('/'+item.id+'/recheck',{}));section.append(recheck);}if(item.restart){const retained=item.restart.predecessor.resumeNative;
      section.append(el('p',retained?'保留原工作区改动并继续原 Codex 会话，原失败及报告保留。':'原失败及原改动、报告保留；后继从原代码起点（H0）在同一工作新版本重做一次，不迁移旧改动，不再增加修正。','small'));if(item.version===item.restart.predecessor.version&&!item.stopRequested){const resume=el('button',retained?'继续结清原失败，保留改动并继续原 Codex 会话':'继续结清原失败并准备一次新版本');resume.disabled=d.pending||active;resume.onclick=()=>projectWorkAction(()=>projectWorkPost('/'+item.id+'/restart-failure',retained?{resumeNative:true}:{}));section.append(resume);}}
    const showDiagnostic=(diagnostic,label)=>{if(!diagnostic)return;const box=append(el('section',null,'note-card'),el('h3',label+' · 未接受的准备问题'),el('p','原准备未通过严格解析；以下仅为原过程提出的问题，不是已接受方案或批准。'));for(const q of diagnostic.questions)box.append(el('p',q,'github-error'));if(diagnostic.source)box.append(append(el('details'),el('summary','查看原问题来源（只读）'),el('p','原输入：'+diagnostic.source.inputSha256),el('p','原输出：'+diagnostic.source.stdoutSha256),el('p','原轮次：'+diagnostic.source.turnId)));box.append(el('p',diagnostic.nextStep,'small'));section.append(box);};
    showDiagnostic(d.detail.preparationDiagnostic,'本版本');for(const old of d.detail.history||[])showDiagnostic(old.preparationDiagnostic,'历史版本 '+old.version);
    if(d.detail.validationProblem)section.append(el('p',projectWorkError(d.detail.validationProblem),'github-error'));
    const base=d.detail.startingCommit;
    if(base&&base.H0!==base.current)section.append(el('p','本工作固定起点 '+base.H0+'，当前 '+(base.target||'默认分支')+' 为 '+base.current+'。开工时核对提交历史，交付前另验当前组合。','small'));
    const proposal=item.preparation?.proposal,workflow=item.preparation?.preparationVersion===5?item.preparation.workflowPrompt:null;
    if(workflow){
      const link=el('a','本工作准备时固定的实施提示 '+workflow.revision.slice(0,7));
      link.href='https://github.com/'+workflow.repository+'/commit/'+workflow.revision;link.target='_blank';link.rel='noopener noreferrer';
      section.append(link);
    }
    if(proposal){section.append(el('h3','同序提出的工作范围'),el('p',proposal.goal),el('p','验证目标：'+proposal.validation.description));for(const line of proposal.acceptance)section.append(el('p','完成标准：'+line));for(const q of proposal.questions)section.append(el('p','需要明确：'+q,'github-error'));
      const details=append(el('details'),el('summary','查看文件范围、验证建议和准备依据'),el('p','拟修改：'+proposal.allowedPaths.join('、')),el('p','只读材料与测试：'+proposal.protectedPaths.join('、')),el('pre',proposal.validation.script),el('p',proposal.report));section.append(details);
      if(!item.catalog&&!item.stopRequested&&!d.detail.validationProblem&&(!item.issueReviewRequired||issueReview?.approved)&&!proposal.questions.length&&['prepared','authorizing'].includes(item.stage)){
        const billing=d.detail.billing;
        const cost=billing?.route==='api'?'按量计费 API · '+billing.serviceOrigin+'。'+
          (billing.needsConfirmation?'启动前须单独确认费用。':'可复用此项目当前委托下的本人费用确认。'):
          billing?.route==='subscription'?'本次核对使用现有订阅。':billing?.route==='existing_account'?'本次核对使用现有账号，具体费用以该账号为准。':'计费渠道待核，启动前将核对账号与费用。';
        section.append(el('p',cost+' 每项工作保留独立目录、固定的代码起点和验收定义。','small'));
        const confirmation={version:item.version,proposalSha256:item.preparation.proposalSha256||item.preparation.proposalDigest};
        const addStart=(label,projectDevelopment)=>{const start=el('button',label);start.disabled=d.pending||active;start.onclick=()=>projectWorkAction(()=>projectWorkPost('/'+item.id+'/start',{...confirmation,...(projectDevelopment?{projectDevelopment:true}:{})}));section.append(start);};
        if(item.stage==='authorizing')addStart('核对原批准并继续原工作',item.projectDevelopment);
        else if(item.restart){if(!item.projectDevelopment||item.currentCheck)addStart(item.restart.predecessor.resumeNative?'使用原项目授权保留改动并继续原 Codex 会话':item.projectDevelopment?'使用原项目授权从原起点重做一次':'确认本次重做的原文件范围',item.projectDevelopment);}
        else{
          const modes=d.detail.preparationModes;
          if(modes?.project)addStart(d.development?'使用项目授权开始这项工作':'授权本项目并开始',true);
          if(modes?.files&&(!modes.project||!d.development))addStart('仅确认这项工作的文件范围',false);
          if(modes?.files&&!modes.project)section.append(el('p',projectWorkError('project_work_workflow_migration_required'),'small'));
        }}
    }
    if(current?.execution?.status==='failed')section.append(el('p',current.execution.failureKind==='ended_project_edit_rejected_before_registration'?'实施者尝试替换文件时缺少原摘要，宿主在登记写入前拒绝了该次调用。原文件已核实，尚无成功提交。':current.execution.failureKind==='ended_project_read_rejection'?'本次项目读取被拒绝，已核实原执行结束，文件保持原提交。':current.execution.failureKind==='ended_readonly_timeout'?'本次实施超时已结束。没有完整模型报告、改动或成功提交。':current.execution.failureKind==='ended_native_implementation_timeout'?'原生实施已中断，现场已保留。当前没有完整实施报告或受测提交。':'登记验证明确失败。完整报告与原改动保留，未生成成功提交。','github-error'));
    if(current?.execution?.reason&&!active)section.append(el('p',projectWorkError(current.execution.reason),'github-error'));
    // The summary identifies the current request. Only the matching live
    // detail carries its one-time command and the digest for this decision.
    const running=current?.execution;
    const implementationCommand=running?.controllerActive&&running.id&&!current.stopRequested?
      d.detail.execution?.requests?.find(request=>request.id===running.id&&request.controllerActive)?.nativeCommand:null;
    const nativeCommands=[
      ...(implementationCommand?[{title:(implementationCommand.provider||'Codex')+' 正等待这条命令的决定',
        command:implementationCommand,requestId:running.id}]:[]),
      ...(d.detail.reviewCommands||[]).map(command=>({title:(command.provider||'Antigravity')+' 正等待'+({issue:' Issue 审核',integration:'组合审核',supplement:'补充要求审核',preparation:'工程准备',explanation:'交付解读'}[command.kind])+'的命令决定',
        command,requestId:item.requestId,review:command.kind}))
    ];
    for(const {title,command,requestId,review} of item.stopRequested?[]:nativeCommands){
      const prompt=append(el('div'),el('h3',title),el('pre',command.command),el('p',command.cwd,'small'));
      if(command.H)prompt.append(el('p','审核候选 '+command.H,'small'));
      if(command.reason)prompt.append(el('p',command.reason));
      const decisions=command.allowOnce?[['允许此命令一次','accept'],['拒绝此命令','decline']]:[['拒绝此命令','decline']];
      for(const [label,decision] of decisions){const button=el('button',label);button.disabled=d.pending;
        button.onclick=()=>projectWorkAction(()=>projectWorkPost('/'+item.id+'/native-command',
          {requestId,sha256:command.sha256,decision,...(review?{review}:{})}));prompt.append(button);}
      section.append(prompt);
    }
    const refusal=d.detail.execution?.reports?.find(report=>report.requestId===current?.execution?.id)?.refusal;
    if(refusal){
      const label=refusal.reason==='native_model_refused'?'查看模型对原回合的拒绝':'查看模型对原回合的网络安全拒绝';
      section.append(append(el('details'),el('summary',label),
        el('p',[refusal.provider,refusal.model,'候选 '+refusal.candidateH].join(' · ')),el('pre',refusal.message||'平台标记为拒绝，原响应没有文字。')));
    }
    if(d.detail.validationFailure){const failure=d.detail.validationFailure;section.append(el('h3','验证明确失败，原改动和完整报告保留'),el('pre',failure.report.report),el('p','原始测试输出保持私有；同范围修正只读取准确同意的冻结验收定义。失败不产生成功提交。','small'));if(failure.reason)section.append(el('p',projectWorkError(failure.reason),'github-error'));if(failure.eligible&&!active&&!item.stopRequested){const fix=el('button','按原范围修正验证');fix.disabled=d.pending;fix.onclick=()=>projectWorkAction(()=>projectWorkPost('/'+item.id+'/correct-validation',failure.requestId?{requestId:failure.requestId}:{}));section.append(fix);if(!item.projectDevelopment){const restart=el('button','结清原失败，从原代码起点重做一次','outline');restart.disabled=d.pending;restart.onclick=()=>projectWorkAction(()=>projectWorkPost('/'+item.id+'/restart-failure',{}));section.append(restart);}}}
    if(current?.execution?.readonlyFailureBlocked&&item.projectDevelopment)section.append(el('p',projectWorkError(current.execution.readonlyFailureBlocked),'github-error'));
    const stoppedFirst=d.detail.execution?.requests?.find(request=>request.id===item.requestId);
    if(item.stopRequested&&!active&&stoppedFirst&&!stoppedFirst.controllerActive&&!stoppedFirst.validationCorrectionRegistered&&
       (stoppedFirst.failureClosureRecorded||['validation_failed','active_or_unknown'].includes(stoppedFirst.phase))){
      const close=el('button','核对并结清已停止的原失败','outline');close.disabled=d.pending;
      close.onclick=()=>projectWorkAction(()=>projectWorkPost('/'+item.id+'/reconcile-validation',{requestId:item.requestId}));section.append(close);
    }
    if(item.catalog&&item.projectDevelopment&&!item.stopRequested&&!active&&!current?.execution?.readonlyFailureBlocked&&!current?.execution?.supplement&&current?.execution?.phase==='active_or_unknown'&&current.execution.reason==='read_path_outside_material'){const close=el('button','核对并结清项目读取失败','outline');close.disabled=d.pending;close.onclick=()=>projectWorkAction(()=>projectWorkPost('/'+item.id+'/close-rejected-read',{requestId:item.requestId}));section.append(close);}
    if(item.catalog&&item.projectDevelopment&&!item.stopRequested&&!active&&!current?.execution?.readonlyFailureBlocked&&!current?.execution?.supplement&&current?.execution?.phase==='active_or_unknown'&&current.execution.reason==='write_outside_grant_or_stale_input'){
      const edit=el('button',item.restart?'核查本次替换是否在写入前被拒绝':'核查替换请求，结清后从原起点重做一次','outline');
      edit.disabled=d.pending;edit.onclick=()=>projectWorkAction(()=>projectWorkPost('/'+item.id+'/restart-failure',{}));section.append(edit);
    }
    if(!item.restart?.predecessor?.resumeNative&&item.catalog&&!item.stopRequested&&!active&&!current?.execution?.readonlyFailureBlocked&&!current?.execution?.supplement&&current?.execution?.reason==='executor_wait_timeout'){
      const native=!!current.execution.nativeExecution;
      const label=native?'核对原生回合，结清后从原起点重做一次':item.restart?'核对并结清已结束的只读超时':'核对只读超时，结清后从原起点重做一次';
      const ended=el('button',label,'outline');ended.disabled=d.pending;ended.onclick=()=>projectWorkAction(()=>projectWorkPost('/'+item.id+'/restart-failure',{}));
      section.append(ended,el('p',native?'先读回原会话、核对进程及工作树。中断时已写入的改动保留在原工作树。':'先严格核对完整原件、所有受控进程与只读效果；条件不足时保留原未知，不释放或重发。','small'));
    }
    if(item.projectDevelopment&&!item.stopRequested&&!active&&(!item.restart||item.version!==item.restart.predecessor.version)&&
       current?.execution?.failureKind==='ended_native_implementation_timeout'){
      const resume=el('button','保留改动并继续原 Codex 会话','outline');
      resume.disabled=d.pending;
      resume.onclick=()=>projectWorkAction(()=>projectWorkPost('/'+item.id+'/restart-failure',{resumeNative:true}));
      section.append(resume);
    }
    if(item.catalog&&!item.stopRequested&&!active&&d.detail.firstInputContinuation?.eligible){const first=el('button','继续原工作的首次输入');first.disabled=d.pending;first.onclick=()=>projectWorkAction(()=>projectWorkPost('/'+item.id+'/continue-first-input',{requestId:d.detail.firstInputContinuation.requestId}));section.append(first);}
    if(d.detail.validationRecovery&&!active){
      const recovery=el('button',item.stopRequested?'核对并结清已停止的原验证修正':'核对并记录原验证修正','outline');recovery.disabled=d.pending;
      recovery.onclick=()=>projectWorkAction(()=>projectWorkPost('/'+item.id+'/reconcile-validation',{requestId:d.detail.validationRecovery.requestId}));
      section.append(recovery);
    }
    if(item.catalog&&!item.stopRequested&&!active&&['registered','prepared'].includes(current?.execution?.phase)){const resume=el('button','继续原工作');resume.onclick=()=>projectWorkAction(()=>projectWorkPost('/'+item.id+'/start',{version:item.version,proposalSha256:item.preparation.proposalSha256||item.preparation.proposalDigest,...(item.projectDevelopment?{projectDevelopment:true}:{})}));section.append(resume);}
    const stopStatus=d.stops?.get(item.id);
    if(stopStatus)section.append(el('p',stopStatus.message,stopStatus.error?'github-error':'small'));
    if(current?.active||current?.ownsIssueReview||d.detail.ownsIssueReview||current?.execution?.controllerActive||!item.stopRequested&&(d.detail.integrationReview?.state==='running'||d.detail.ownsExplanation||d.detail.ownsExplanation===undefined&&d.detail.explanation?.state==='running')){const stop=el('button','停止这项工作的后续动作','outline');stop.disabled=!!stopStatus?.pending;stop.onclick=()=>stopProjectWork(d,item.id);section.append(stop);}
    const receipt=resultStatus?.receipt;
    if(receipt||(current?.stage||item.stage)==='waiting_return'){
      const receive=el('button','继续接回原成果');receive.disabled=d.pending;
      receive.onclick=()=>projectWorkAction(()=>projectWorkPost('/'+item.id+'/receive',receipt||{}));
      section.append(receive);
    }
    const reportGaps=d.detail.execution?.reportGaps||[],delivery=current?.delivery||item.delivery,currentDelivery=resultStatus?.current===true;
    if(delivery){
      const title=delivery.status==='pending'?'成果接回状态':currentDelivery?'真实项目成果':'已接回的历史候选';
      section.append(el('h3',title),el('p','分支：'+delivery.branch),el('p','提交：'+delivery.H),el('p','成果工作区：'+delivery.workspace));
      if(currentDelivery)section.append(el('p','实现与测试结果已接回。正式审核、合并、启用和本人成果接受分别办理。','small'));
      else if(delivery.status==='received')section.append(el('p','这份记录可查看。本轮结果以更新的实施和验证记录为准。','small'));
    }
    const formalWork=d.detail.formalWork;
    if(currentDelivery){
      const linked=formalWork?.candidate||(d.detail.linkedPRs?.length===1?d.detail.linkedPRs[0]:null);
      if(linked){
        const pr=el('a','查看成果对应的 PR #'+linked.pr);
        pr.href='https://github.com/'+linked.repository+'/pull/'+linked.pr;pr.target='_blank';pr.rel='noopener noreferrer';section.append(pr);
      }
      if(formalWork){
        if(formalWork.tested)section.append(el('p','PR 登记验证报告 '+formalWork.tested.report+' · 受测树 '+formalWork.tested.tree,'small'));
        section.append(formalReviewPanel(formalWork.source,formalWork));
      }else if(d.detail.formalWorkProblem){
        const waiting={project_work_multiple_current_prs:'有多条当前 PR，须核清原成果对应哪一条。',
          project_work_pr_link_historical:'原 PR 链接已成为历史，当前候选仍待核对。',
          project_work_integration_review_evidence_required:'目标基线已前进。请先确认整合树，或验证准确的整合候选。',
          project_work_formal_test_evidence_required:'当前成果的正式测试依据待核。',
          project_work_formal_source_unavailable:'当前成果的正式来源暂不可核对。',
          project_work_formal_source_required:'当前成果尚缺匹配的正式 PR 来源。'};
        section.append(el('p',waiting[d.detail.formalWorkProblem]||'当前成果的正式审核入口待核。','small'));
      }
    }
    const integration=d.detail.integrationSource,preview=d.detail.integrationPreview,validation=d.detail.integrationValidation;
    if(currentDelivery&&integration){
      section.append(el('h3','与当前默认分支整合'),el('p','原工作起点 '+integration.H0+' · 当前 '+integration.target+' '+integration.B,'small'));
      if(integration.criteria)section.append(el('p','当前要求 '+integration.criteria.requirements.requirementSha256+' · 登记计划 '+integration.criteria.testPlanSha256,'small'));
      for(const historical of d.detail.integrationHistory||[]){
        const old=historical.validation,panel=append(el('details'),el('summary','查看旧组合验证 '+(old.H||historical.source.H)),
          el('p',old.state==='tested'?'原登记计划通过':old.state==='failed'?'原登记计划失败':'原结果待核','small'));
        if(old.tests?.testPlanSha256)panel.append(el('p','登记计划 '+old.tests.testPlanSha256,'small'));
        if(historical.review?.state==='returned')for(const [company,seat] of [['OpenAI',historical.review.correctness],[historical.review.minimality?.company||'Moonshot',historical.review.minimality]])
          panel.append(projectWorkReviewReport(company,seat,historical.review.recordedApproved));
        if(historical.explanation?.state==='returned')panel.append(el('div',historical.explanation.report,'chat-text'));
        section.append(panel);
      }
      if(preview?.state==='clean'){
        section.append(el('p','Git 已在隔离目录生成组合文件树 '+preview.tree,'small'));
        if(validation?.state==='tested'){
          section.append(el('p','组合提交 '+validation.H+' 通过本工作登记的测试。','small'));
          const review=d.detail.integrationFormalWork;
          if(review)section.append(formalReviewPanel(review.source,review));
          if(!review){
            const localReview=d.detail.integrationReview;
            if(localReview?.state==='returned'){
              section.append(el('p',localReview.reason==='project_review_unresolved_original_findings'?'原审查仍有待处理的问题，组合尚未通过。':
                localReview.recordedApproved?'旧审查报告已保留，缺少完整的材料请求交付证明。':
                localReview.executionKind==='fixture'?(localReview.approved?'协议样例已交换并通过该组合的变更审查。':'组合审查样例待核。'):localReview.approved?'两家公司已交换并通过该组合的变更审查。':'该组合的变更仍待返工或确认。','small'));
            }else if(localReview?.state==='refused'&&localReview.refusal){
              section.append(projectReviewRefusal(localReview));
            }else if(localReview)section.append(el('p',localReview.state==='running'?'正在审查该组合的变更。':'该组合的原审查记录待核。','small'));
            for(const original of [localReview?.historical,localReview].filter(value=>value?.state==='returned')){
              if(original.unresolvedFindings?.length)section.append(append(el('details',null,'panel'),el('summary','查看组合审查仍待处理的问题'),
                append(el('ul'),...original.unresolvedFindings.map(f=>el('li',f.description)))));
              for(const [company,seat] of [['OpenAI',original.correctness],[original.minimality?.company||'Moonshot',original.minimality]]){
                section.append(projectWorkReviewReport(company,seat,original.recordedApproved));
              }
            }
            if(!item.stopRequested&&(!localReview||localReview.canStartFresh||localReview.state==='ready_to_retry')){
              const fresh=localReview?.canStartFresh===true;
              const start=el('button',localReview?.state==='ready_to_retry'?'继续原组合双公司审查':fresh?'对同一组合重新发起双公司审查':'对组合变更发起双公司审查','outline');start.disabled=d.pending;
              start.onclick=()=>projectWorkAction(()=>projectWorkPost('/'+item.id+'/integration-review',{H:validation.H,B:validation.B,target:integration.target,...(fresh?{fresh:true}:{})}));
              section.append(start);
            }
          }
        }
        else if(validation?.state==='failed')section.append(el('p','组合提交 '+validation.H+' 的登记测试失败。','github-error'));
        else if(validation&&validation.state!=='not_started'&&validation.state!=='receipt_pending')section.append(el('p','本次组合验证的原始结果待核。','small'));
        else {
          const receipt=validation?.state==='receipt_pending';
          if(receipt)section.append(el('p',validation.outcome==='tested'?'原组合的登记测试通过，回执待补。':'原组合的登记测试失败，回执待补。','small'));
          if(item.projectDevelopment&&!item.stopRequested){
            if(validation?.state==='not_started')section.append(el('p','原组合验证未启动，可继续核对并验证同一组合。','small'));
            const test=el('button',receipt?'补记原组合验证结果':validation?'继续验证同一组合':'生成组合提交并运行登记测试','outline');test.disabled=d.pending;
            test.onclick=()=>projectWorkAction(()=>projectWorkPost('/'+item.id+'/integration-verify',{H:integration.H,B:integration.B,target:integration.target}));
            section.append(test);
          }
        }
      }
      else if(preview?.state==='conflicts')section.append(el('p','Git 在这些文件检测到冲突','github-error'),el('pre',preview.paths.join('\n')));
      else if(preview&&preview.state!=='not_started')section.append(el('p',preview.state==='git_failed'?'本次 Git 整合检查没有得到可用结果。':'整合检查原件待核。','small'));
      else if(!item.stopRequested&&!reportGaps.some(gap=>gap.H1===delivery?.H)){
        const check=el('button',preview?'继续检查同一组合':'检查与当前默认分支能否整合','outline');check.disabled=d.pending;
        check.onclick=()=>projectWorkAction(()=>projectWorkPost('/'+item.id+'/integration-preview',{H:integration.H,B:integration.B,target:integration.target}));
        section.append(check);
      }
    }
    for(const old of d.detail.explanationHistory||[]){
      const result=old.explanation;
      section.append(append(el('details',null,'panel'),el('summary','历史交付解读 · '+old.requestId),
        el('p','候选 '+result.H+(result.criteria?' · 要求 '+result.criteria.requirements.requirementSha256:'')+
          (old.issueBodySha256?' · 正文 '+old.issueBodySha256:''),'small'),el('div',result.report,'chat-text')));
    }
    if(d.detail.explanation?.state==='returned'||currentDelivery&&d.detail.execution?.requests.some(r=>r.H1===delivery?.H&&r.workflow)){
      const explanation=d.detail.explanation;
      if(explanation?.state==='returned'){
        const panel=append(el('details',null,'panel'),el('summary','Tech Lead 交付解读'),el('p','候选 '+explanation.H+' · 工作流 '+explanation.workflowRevision,'small'));
        if(explanation.criteria){
          const {requestId,testPlanSha256,requirements}=explanation.criteria;
          panel.append(el('p','生效目标 '+requirements.goal),append(el('ul'),...requirements.acceptance.map(text=>el('li',text))),
            el('p','原请求 '+requestId+' · 要求 '+requirements.requirementSha256+' · 登记计划 '+testPlanSha256,'small'));
        }
        panel.append(el('div',explanation.report,'chat-text'));section.append(panel);
      }
      else if(explanation&&explanation.state!=='ready_to_retry')section.append(projectExplanationStatus(explanation));
      else if(currentDelivery&&!item.stopRequested){
        if(explanation)section.append(projectExplanationRetry(explanation));
        const explain=el('button',explanation?'接续交付解读':'生成交付解读','outline');explain.disabled=d.pending||active;
        const H=d.detail.explanationHead||delivery.H;
        const candidate=H===delivery.H?{H}:{H,B:integration.B,target:integration.target};
        explain.onclick=()=>projectWorkAction(()=>projectWorkPost('/'+item.id+'/explain',candidate));section.append(explain);
      }
    }
    for(const gap of reportGaps)section.append(el('p','验证原件待核'+(gap.H1?' · '+gap.H1:'')+'，当前无法确认注册测试通过。','github-error'));
    for(const result of d.detail.execution?.reports||[]){
      const report=append(el('details',null,'panel'),el('summary',(result.requestId===item.requestId?'原实施':'原任务补充')+(result.hostEvidenceComplete?' · 宿主失败证据（无完整模型报告）':' · 完整报告与实际改动')));
      if(result.nativeSessionResumed||result.newNativeContext){
        const action=result.validationCorrection?'验证修正':result.supplementRecovery?'补充实施接续':'实施';
        report.append(el('p',action+(result.nativeSessionResumed?'沿用原 Codex 会话':'使用新原生会话')+(result.sessionId?' · '+result.sessionId:''),'small'));
      }
      append(report,el('div',result.hostReport||result.report?.report||'','chat-text'),el('pre',result.diff||''),el('p',result.tests?'实际注册测试：'+(result.tests.passed?'通过':'未通过'):'本记录没有成功测试声明'));
      section.append(report);
    }
    for(const old of d.detail.history||[]){for(const result of old.execution?.reports||[]){section.append(append(el('details',null,'panel'),el('summary','历史版本 '+old.version+' · '+(result.hostEvidenceComplete?'只读超时宿主证据（无完整模型报告）':'原失败与完整报告')),el('p',result.H1?'原提交：'+result.H1:'原结果没有成功提交。','small'),el('div',result.hostReport||result.report?.report||'','chat-text'),el('pre',result.diff||'')));}}
    if(d.detail.execution?.reports?.some(r=>r.status==='completed'&&r.H1||r.status==='no_change')){const supplement=el('button','在原对话中提出补充','outline');supplement.onclick=()=>openWorkSupplement(item);section.append(supplement);}
    const fresh=el('button','为这条 Issue 再新建一次工作','outline');fresh.disabled=d.pending||active;fresh.onclick=()=>{d.issue=String(item.issue.number);d.selected=null;d.detail=null;d.goal='';d.goalEdited=false;d.newWork=true;d.createId=crypto.randomUUID();render();};section.append(fresh);page.append(section);
  }
  const refresh=el('button','刷新原工作记录','outline');refresh.disabled=d.loading;refresh.onclick=()=>loadProjectWorks(true);page.append(refresh);$('content').replaceChildren(page);
  if(caret){const input=$(caret.id);if(input){input.focus({preventScroll:true});if(caret.start!==null&&input.type!=='number')input.setSelectionRange(caret.start,caret.end);}}
}

async function openWorkSupplement(item){
  const identity=projectWorkKey(),epoch=gh.epoch;
  try{const result=await api('/api/project-secretary');if(identity!==projectWorkKey()||epoch!==gh.epoch)return;
    const target=(result.supplementTargets||[]).find(t=>t.source===item.source&&t.requestId===item.requestId);if(!target)throw new Error('project_supplement_target_not_registered');
    chooseProjectConversation(item.conversationId);const data=chatData();data.supplementTargets=result.supplementTargets;const {title,...selected}=target,draft=chatDraft(data);draft.target=JSON.stringify(selected);draft.requestId=crypto.randomUUID();setSecretaryOpen(true);renderProjectChat();
  }catch(e){if(identity===projectWorkKey()&&epoch===gh.epoch){projectWorkData().actionError=projectWorkError(e.message);render();}}
}
