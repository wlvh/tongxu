// Loaded with the workbench. Project context, access key and native boundaries
// are owned by the existing host; this page supplies only conversational input.
const projectChats=new Map();let chatRefresh=null;
const secretaryMedia=typeof matchMedia==='function'?matchMedia('(max-width:1120px)'):null;
let secretaryOpen=!secretaryMedia?.matches;
function setSecretaryOpen(open,focus=true){
  secretaryOpen=open;renderProjectChat();
  if(open){const data=chatData();if(data&&!data.ready&&!data.loading)void loadProjectChat();if(focus)$('project-chat-input')?.focus({preventScroll:true});}
  else if(focus)$('secretary-toggle').focus({preventScroll:true});
}
function secretaryChrome(){
  const enabled=!!entryInfo?.githubProjects,dock=$('secretary-dock'),toggle=$('secretary-toggle'),data=chatData();
  document.body.classList.toggle('with-secretary',enabled);document.body.classList.toggle('secretary-open',enabled&&secretaryOpen);
  dock.hidden=!enabled||!secretaryOpen;toggle.hidden=!enabled||secretaryOpen;toggle.setAttribute('aria-expanded',String(enabled&&secretaryOpen));
  toggle.textContent=data?.busy?.length?'秘书处理中…':'工作秘书';toggle.setAttribute('aria-label',data?.busy?.length?'展开工作秘书，查看正在处理的对话':'展开工作秘书');
  $('secretary-project').textContent=gh.selected?.fullName||'选择项目后开始对话';$('secretary-refresh').disabled=!data||data.loading;
  if(!dock.dataset.bound){dock.dataset.bound='true';toggle.onclick=()=>setSecretaryOpen(true);$('secretary-close').onclick=()=>setSecretaryOpen(false);$('secretary-refresh').onclick=()=>loadProjectChat();dock.onkeydown=e=>{if(e.key==='Escape'&&!e.isComposing&&secretaryMedia?.matches){setSecretaryOpen(false);e.preventDefault();}};secretaryMedia?.addEventListener('change',e=>setSecretaryOpen(!e.matches,false));}
  return enabled&&secretaryOpen;
}
const chatKey=()=>gh.account&&gh.selected?gh.account.id+':'+gh.selected.id:null;
function chatData(){const key=chatKey();if(!key)return null;if(!projectChats.has(key))projectChats.set(key,{conversationId:null,conversations:[],messages:[],busy:[],drafts:new Map(),loading:false,ready:false,available:false,error:null,submitting:false,version:0,selectionVersion:0,reloadRequested:false,initialLoaded:false,userSelected:false,restoreConversationId:null});return projectChats.get(key);}
const sharedSupplementOption=JSON.stringify({kind:'shared_supplement'});
const chatWorkTarget=draft=>{if(!draft?.target)return null;const p=JSON.parse(draft.target);return p.kind==='project_work'?p.target:null;};
function chatDraft(data){if(!data.conversationId)data.conversationId=crypto.randomUUID();if(!data.drafts.has(data.conversationId))data.drafts.set(data.conversationId,{question:'',requestId:crypto.randomUUID()});return data.drafts.get(data.conversationId);}
function appendSupplementAssociation(data,message,row,targets){
  if(!message.canAssociateSupplement||!targets.length&&!data.associations?.get(message.id)?.targets.size)return;
  const control=append(el('details'),el('summary','关联受影响的工作'));
  const drafts=data.associations??=new Map();
  if(!drafts.has(message.id))drafts.set(message.id,{open:false,targets:new Set()});
  const draft=drafts.get(message.id),selected=new Map(),save=el('button','保存原话与所选工作的关联','outline');
  control.open=draft.open;control.ontoggle=()=>{draft.open=control.open;};
  const enable=()=>{
    const count=draft.targets.size;
    for(const input of selected.values())input.disabled=!input.checked&&count>=8;
    save.disabled=count===0||[...draft.targets].some(value=>!selected.has(value));
  };
  for(const {title,value} of targets){
    const checkbox=el('input');checkbox.type='checkbox';checkbox.checked=draft.targets.has(value);
    checkbox.onchange=()=>{
      if(checkbox.checked)draft.targets.add(value);else draft.targets.delete(value);
      enable();
    };
    selected.set(value,checkbox);
    control.append(append(el('label'),checkbox,document.createTextNode(title)));
  }
  for(const value of draft.targets)if(!selected.has(value)){
    const remove=el('button','移除此目标','outline');remove.type='button';
    const warning=append(el('p','已选工作暂不可读，恢复后可提交。'+value,'github-error'),remove);
    remove.onclick=()=>{draft.targets.delete(value);warning.hidden=true;enable();};
    control.append(warning);
  }
  save.type='button';enable();
  save.onclick=()=>!save.disabled&&projectSupplementAction('associate-supplement',{requestId:message.id,
    targets:[...draft.targets].map(value=>JSON.parse(value))});
  control.append(save);row.append(control);
}
const chatError=e=>({
  project_review_native_restriction_unsupported:'当前第二席无法落实你保存的项目能力限制。这轮审核尚未派发。',
  project_supplement_test_environment_changed:'原工作登记的验证环境已变化，补充保留，等待核对。',
  project_shared_supplement_test_environment_changed:'原工作的验证环境已变化，或两项工作不能使用同一验证环境，补充保留。',
  project_shared_supplement_test_environment_incompatible:'两项工作的验证环境不兼容，共同验证等待核对。',
  project_shared_supplement_original_review_required:'请从原共同收件选择对已保存的双审补核环境。',
  project_shared_supplement_member_already_bound:'已有成员接续或正式修复占用原收件，原决定与证据保留。',
  project_shared_supplement_member_pending:'成员的原审查、执行或收尾仍待核对。',
  formal_repair_supplement_publication_required:'等待正式修复提交和修复记录的实际发布读回。',formal_repair_supplement_review_current_required:'正式修复提交仍需通过当前双审，才能作为接续起点。',formal_repair_supplement_test_config_changed:'正式修复与原实施的验证配置不同。补充保留，需先核对两套验收能否在同一环境继续。',formal_repair_supplement_ordinary_ready:'原核实修复执行已核清，且评审与原工作的提交一致。可显式交回原实施责任，在新会话继续。',formal_repair_supplement_current_base_required:'正式修复与原工作当前的接续起点不一致。须先核实正式修复提交的交接，并对当前候选取得适用需求审查。',formal_repair_supplement_writer_unresolved:'原核实修复的结束、写入或证据尚未核清，暂不能移交。',formal_repair_supplement_ordinary_active_or_unknown:'这项工作的补充已交回原实施。须核清该执行并确认当前正式候选包含其成果后，才能开始另一轮写入。',formal_repair_supplement_lineage_pending:'补充已保存。需核实原实施如何接到最新正式修复提交，核实前暂不能审查或继续。',formal_repair_supplement_current_base_ready:'修复后的提交已核实。补充仍待送达和采用。',formal_repair_supplement_source_unavailable:'补充已保存。当前正式承办状态待核，确认原责任前暂缓接续。',formal_repair_supplement_waiting_checkpoint:'已关联原正式审查，等待原核实修复会话到达可接收的检查点。',formal_repair_supplement_next_checkpoint:'已收件，当前批次已固定。等待下一个可接收的检查点。',formal_repair_supplement_waiting_release:'已收件，尚未送达。本次修复没有剩余交接机会，待原工作释放并核对最新代码后继续办理。',formal_repair_supplement_delivery_pending:'补充已进入这次修复的输入准备，等待原会话给出完整记录。',formal_repair_supplement_requires_adoption:'已送达原核实修复会话。补充的正式采用和候选覆盖仍待验证。',formal_repair_supplement_coverage_pending:'原修复已采用审查通过的补充，等待准确候选的专项验证。',formal_fixed_supplement_tests_failed:'原修复已采用补充，专项测试失败，候选覆盖尚未成立。',formal_repair_supplement_evidence_missing:'已采用补充，缺少可核对的原始验证记录，候选覆盖待核。',formal_repair_supplement_already_reserved:'补充已经进入原正式审查的检查点，不能按未发送待办撤回。',implementation_history_not_configured:'原报告所在队列未接入当前项目，暂时无法读取。',implementation_history_project_mismatch:'原报告与当前项目不符，无法读取。',implementation_history_ambiguous:'发现多个同名原记录，需要先核清来源。',implementation_history_incomplete:'原执行尚无完整结束记录，请先核对原执行。',project_work_original_mismatch:'原实施与这次保存的工作目标或原话身份不符，未读取或控制该实施；请核对原工作记录。',project_work_original_is_fixed:'这条工作已关联原实施，不能换成另一项。',project_work_original_not_registered:'尚未核实这次工作的原实施；原请求保留，没有控制其他工作。',project_work_target_not_supported:'这项工作不在当前项目的已审定支持范围，尚未创建实施任务。',project_work_cancelled_or_changed:'本次工作请求已撤回或变化，原记录保留，未继续派发。',project_work_original_already_ended:'原实施已有终态，不能把已有结果改记为未发送撤回。',implementation_project_work_original_ambiguous:'发现多个可能的准确原责任，尚未新建；请从已有任务核对原请求。',implementation_original_responsibility_pending:'原实施责任仍在途或未知，新工作保留等待，不另派竞争实施。',project_supplement_earlier_request_pending:'这项工作还有更早的补充待处理。前一项完成或撤回后，可以为当前候选准备本项审查。',project_supplement_review_required:'补充已保存，等待绑定原文和候选的需求审查。当前候选仍按原要求验收。',project_supplement_review_binding_changed:'审查材料与原补充或候选不一致，尚未采用和派发。',project_chat_withdrawal_state_changed:'消息状态已变化。请查看最新记录后再决定是否停止已启动的回合。',project_supplement_original_pending_or_unknown:'补充已保存；原任务仍在执行或结果未知，尚未启动后续。',project_supplement_requires_successful_commit:'原回合尚无确证成功的新提交；原文与现场保留，等待处理。',project_supplement_committed_result_changed:'原成功提交或工作区已变化，先核对原记录，尚未启动后续。',project_supplement_id_is_fixed:'该补充已按原目标和原文保存，不能用相同编号替换。',project_supplement_context_limit:'原报告和补充已达到可完整传递的长度，尚未新增执行。',project_supplement_target_not_registered:'补充目标不属于当前项目已登记的原责任，尚未收件。',project_supplement_consumer_unavailable:'当前项目尚未配置可接补充的实施入口，原对话仍可查看。',implementation_stopped:'原实施已停止，补充继续保留，不会启动后续写入。',implementation_original_resources_unresolved:'原执行的资源结果仍待核清，补充尚未送入新上下文。',native_turn_interrupted:'本轮已中断，未形成完整回答；原问题与原始记录保留。',executor_wait_timeout:'本轮达到等待上限，未取得完整回答；原问题和不完整输出已保留，不会自动重发。',executor_rpc_timeout:'与本机 AI 工具的通信等待超时，原请求保留；请核对原运行状态，不会自动重发。',project_chat_not_configured:'本机尚未配置项目秘书执行入口。已有项目与报告仍可查看。',project_chat_reply_pending:'本项目已有一轮在处理，请先查看其结果或停止该轮。',project_chat_parent_changed:'对话已有新记录，请刷新后继续。',project_chat_request_changed:'这条请求已经保存，不能换成另一个问题。',project_chat_context_limit:'这段对话已达到可完整传递的长度，请新开对话；原全文会保留。',project_chat_history_limit:'项目对话历史已达到当前容量，请继续已有对话。',ordinary_usage_unavailable:'当前订阅内可用限额不足，未切换付费渠道。请稍后再发起新问题。',included_subscription_not_confirmed:'当前Codex订阅登录未能确认，请先核对本机登录。',api_billing_override_present:'检测到API计费覆盖，当前入口已停止发送。请先核对运行配置。',project_chat_stopped:'本轮已停止，原问题和捕获记录保留。',project_chat_process_unknown:'原执行的进程记录尚未核清，保留等待；不会发起新一轮。',project_chat_controller_ended_before_launch:'原入口在发送前结束了；原问题保留，可明确发起新问题。',project_chat_original_incomplete:'原执行已结束，但没有取得完整回答；原记录保留，不会自动重发。',project_chat_tool_limit:'本轮工具调用未获允许：项目秘书每轮最多调用24次，且只能使用当前模式已登记的工具。原请求未形成完整回答，记录保留。可以新开对话，限定到本次需要的具体条目后明确提问。',project_chat_material_limit:'本轮材料超过可完整读取的范围，请把问题限定到具体Issue、PR或报告。',invalid_secretary_report:'本轮最终回答的格式或证据引用不符合要求，未形成完整回答。最终引用须为1至8条有效观察；原问题与原始记录保留，不会自动重发。',project_chat_execution_incomplete:'本轮未取得完整回答，原记录已经保留。'}[e?.message??e]||githubErrors[e?.message??e]||readableReason(e?.message??e));
function chooseProjectConversation(id){const data=chatData();if(!data)return;data.userSelected=true;data.restoreConversationId=null;data.conversationId=id;data.selectionVersion++;rememberWorkbenchPosition(data.conversations.some(c=>c.id===id)?id:null);data.messages=[];data.supplements=[];data.sharedSupplements=[];data.workRequests=[];data.error=null;renderProjectChat();void loadProjectChat();}
async function loadProjectChat(){
  const data=chatData(),epoch=gh.epoch;if(!data)return;if(data.loading){data.reloadRequested=true;return;}const selection=data.selectionVersion;data.loading=true;data.reloadRequested=false;data.error=null;renderProjectChat();
  try{const result=await api('/api/project-secretary');if(epoch!==gh.epoch)return;Object.assign(data,{available:result.available,ready:true,conversations:result.conversations||[],busy:result.busy||[],nextQuestion:result.nextQuestion??null,supplementTargets:result.supplementTargets||[],supplementTargetProblems:result.supplementTargetProblems||[],workOptions:result.work?.options||[],projectWorks:result.projectWorks||[],executionKind:result.executionKind,aiChoice:result.aiChoice??null,aiDefault:result.aiDefault??null,timeoutMs:result.timeoutMs??null});if(!result.available){data.error=chatError(result.reason);return;}
    if(selection!==data.selectionVersion)return;
    if(!data.initialLoaded){
      if(!data.userSelected&&!data.composing&&!chatDraft(data).question){
        const restored=data.conversations.find(c=>c.id===data.restoreConversationId);
        if(data.restoreConversationId&&!restored)forgetWorkbenchPosition();
        data.conversationId=restored?.id??data.conversations[0]?.id??data.conversationId;
      }
      data.restoreConversationId=null;data.initialLoaded=true;
    }
    if(!data.conversationId)data.conversationId=crypto.randomUUID();
    if(data.conversations.some(c=>c.id===data.conversationId)){const requested=data.conversationId,conversation=await api('/api/project-secretary/conversations/'+requested);if(epoch!==gh.epoch||selection!==data.selectionVersion||data.conversationId!==requested)return;data.messages=conversation.messages;data.supplements=conversation.supplements||[];data.sharedSupplements=conversation.sharedSupplements||[];data.workRequests=conversation.workRequests||[];}else{data.messages=[];data.supplements=[];data.sharedSupplements=[];data.workRequests=[];}
    const draft=chatDraft(data);if(data.messages.some(m=>m.id===draft.requestId&&m.question===draft.question)||(data.supplements||[]).some(m=>(m.originalRequestId??m.id)===draft.requestId&&m.text===draft.question)){draft.question='';draft.requestId=crypto.randomUUID();}
    rememberWorkbenchPosition(data.conversations.some(c=>c.id===data.conversationId)?data.conversationId:null);
  }catch(e){if(epoch===gh.epoch&&selection===data.selectionVersion)data.error=chatError(e);}finally{data.loading=false;if(chatData()===data){renderProjectChat();if(chatRefresh!==null)clearTimeout(chatRefresh);chatRefresh=null;if(data.reloadRequested||epoch!==gh.epoch||selection!==data.selectionVersion){data.reloadRequested=false;void loadProjectChat();}else chatRefresh=(data.busy.length||data.nextQuestion?.checking||(data.supplements||[]).some(r=>!r.cancelled&&(!r.original?.completeCapture||r.original?.planning?.state==='running'))||(data.sharedSupplements||[]).some(group=>group.planning?.state==='running')||(data.workRequests||[]).some(r=>r.original&&!r.original.historical&&(r.original.controllerActive||r.original.phase==='active_or_unknown'&&!r.original.status||r.original.status&&r.original.resourcesSettled===false)))?setTimeout(loadProjectChat,1500):null;}}
}
async function sendProjectChat(){
  const data=chatData(),draft=data&&chatDraft(data),workTarget=chatWorkTarget(draft),epoch=gh.epoch;if(!data||!draft.question.trim()||data.submitting||data.loading)return;
  if(draft.target&&!workTarget){
    const shared=draft.target===sharedSupplementOption;
    if(shared&&((draft.targets?.length??0)<2||draft.targets.some(value=>
      !(data.supplementTargets||[]).some(({title,...target})=>JSON.stringify(target)===value))))return;
    await projectSupplementAction('supplement',{conversationId:data.conversationId,requestId:draft.requestId,text:draft.question,
      ...(shared?{targets:draft.targets.map(value=>JSON.parse(value))}:{target:JSON.parse(draft.target)})});
    return;
  }
  const body={conversationId:data.conversationId,requestId:draft.requestId,parent:data.messages.at(-1)?.id??null,question:draft.question,...(workTarget?{workTarget}:{})};data.submitting=true;data.error=null;renderProjectChat();
  try{const response=await workspaceFetch('/api/project-secretary/ask',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'}),result=await response.json();if(!response.ok)throw new Error(result.error||'project_chat_execution_incomplete');await loadProjectChat();}
  catch(e){if(epoch===gh.epoch){const problem=chatError(e);await loadProjectChat();if(epoch===gh.epoch)data.error=problem;}}
  finally{data.submitting=false;if(epoch===gh.epoch)renderProjectChat();}
}
async function projectSupplementAction(action,body){
 const data=chatData(),epoch=gh.epoch,conversation=data?.conversationId;
 if(!data)return;
 const stopping=action==='stop-work',stops=data.stoppingWorks??=new Set();
 if(stopping?stops.has(body.requestId):data.submitting)return;
 if(stopping)stops.add(body.requestId);else data.submitting=true;
 data.error=null;renderProjectChat();
 try{const response=await workspaceFetch('/api/project-secretary/'+action,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'}),value=await response.json();if(!response.ok)throw new Error(value.error||'project_supplement_incomplete');await loadProjectChat();if(value.waitingForOwner&&epoch===gh.epoch&&conversation===data.conversationId)data.error='已打开本人确认窗口。批准后按原收件续办。';}
 catch(e){if(epoch===gh.epoch&&conversation===data.conversationId){const problem=chatError(e);await loadProjectChat();if(epoch===gh.epoch&&conversation===data.conversationId)data.error=problem;}}
 finally{
   if(stopping)stops.delete(body.requestId);else data.submitting=false;
   if(epoch===gh.epoch)renderProjectChat();
 }
}
async function stopProjectChat(id,withdrawQueued=false){
  const data=chatData(),epoch=gh.epoch,selection=data?.selectionVersion;if(!data)return;
  const current=()=>epoch===gh.epoch&&selection===data.selectionVersion;
  try{
    const r=await workspaceFetch('/api/project-secretary/stop',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({requestId:id,...(withdrawQueued?{withdrawQueued:true}:{})}),cache:'no-store'}),v=await r.json();
    if(!current())return;
    if(r.ok){await loadProjectChat();return;}
    if(r.status===409&&v.error==='project_chat_withdrawal_state_changed'){
      await loadProjectChat();
      if(current()){data.error='消息已不在待处理队列。这次撤回没有停止本轮，请查看当前状态。';renderProjectChat();}
      return;
    }
    throw new Error(v.error);
  }catch(e){if(current()){data.error=chatError(e);renderProjectChat();}}
}
function appendSupplementReview(row,planning){
  if(!planning)return;
  if(planning.history?.length){
    const history=append(el('details'),el('summary','查看原要求及双审报告'));
    for(const original of planning.history)appendSupplementReview(history,original);
    row.append(history);
  }
  if(planning.state==='running'){
    row.append(el('p','正在准备验收定义并进行双公司审查。','small'));
    if(planning.workId){
      const open=el('button','前往负责的工作查看命令许可或停止审查','outline');
      open.onclick=()=>openProjectWork(null,planning.workId);row.append(open);
    }
  }
  else if(planning.state==='awaiting_requirements')row.append(el('p',planning.missingCandidateMembers?.length
    ?'共同准备时有成员缺少受测候选，原补充仍在等待采用。':'原准备需要补足要求或验收定义。','small'));
  else if(planning.state==='pending_or_unknown')row.append(el('p',planning.reason==='project_issue_review_original_writer_active'
    ?'原审查会话仍被占用。这次接续在发送前停止，原报告已保留。'
    :'原审查已登记，完整结论待核。','small'));
  else if(planning.state==='refused'&&planning.refusal){
    const label=planning.reason==='native_model_cyber_policy_refused'?'原生模型报告网络安全拒绝':'原生模型拒绝本轮审核';
    row.append(append(el('details'),el('summary',label+' · '+planning.refusal.company+' '+planning.refusal.model),
      el('p',planning.refusal.message,'chat-text')));
  }
  else if(planning.state==='ready_to_retry')row.append(el('p',planning.reason==='project_issue_review_attachment_required'
    ?'原第二席报告收到的材料被截断，原件已保存。可沿同一收件用完整材料继续审查。'
    :planning.reason==='project_issue_review_original_resume_available'
      ?'第二席在命令未获许可后结束，原回合没有报告。可连接两席原会话继续审查。'
      :planning.reason==='project_issue_review_read_resume_available'
        ?'第二席的附件读取许可未得到答复。可连接两席原会话继续审查。'
        :planning.reason==='project_issue_review_peer_exchange_available'
          ?'首席交换意见已从原会话读回。可连接第二席原会话完成其交换。'
          :planning.reason==='project_issue_review_peer_initial_unsent'
            ?'首席初审已保留。GitHub 连接曾中断，第二席的原请求经核实尚未发出，可从原会话继续。'
            :planning.reason==='project_issue_review_peer_format_recovery_available'
              ?'第二席已返回原报告，格式无法解析。可从原会话补正格式并保留原件。'
              :planning.reason==='project_issue_review_interrupted_exchange_readback_available'
                ?'第二席的交换回复中途结束。可查回已保留的内容，从原会话续完交换。'
                :planning.reason==='project_issue_review_peer_interrupted_readback_available'
                  ?'第二席的初审中途结束。可先核对原会话与发送记录，再续完初审。'
                  :planning.reason==='project_issue_review_original_writer_recheck_available'
                    ?'上次接续因原会话被占用，在派发前结束。可重新连接一次，由原会话核对写入权。'
                    :planning.reason==='project_issue_review_primary_timeout_readback_available'
                      ?'首席在初审时达到等待上限，第二席尚未收到输入。可核对首席原会话后接续。'
                      :planning.reason==='project_supplement_validation_syntax_correction_available'
                        ?'原验收脚本未通过语法检查。可保留初稿与原收件，补正脚本后再送审。'
                        :'原补充保存，可沿同一条收件继续准备或审查。','small'));
  else if(planning.state==='returned'){
    for(const finding of planning.unresolvedFindings||[]){
      const item=append(el('details'),el('summary','待解决 · '+finding.id),el('p',finding.description,'chat-text'));
      for(const evidence of finding.evidence||[])item.append(el('p',evidence,'small'));
      row.append(item);
    }
    if(planning.originalInputTruncation)row.append(el('p','原输入截断与原报告已保存。以下结论来自补齐材料后的审核。','small'));
    if(planning.environmentRecheck)row.append(el('p','旧报告已查回。请用原工作登记的环境补审这一版原要求。','small'));
    else if(planning.environmentChanged)row.append(el('p','原双审报告继续保留。请在原工作登记的验证环境中重新审查。','small'));
    else if(planning.recordedApproved)row.append(el('p','原意见通过，当前采用依据待核。','small'));
    if(planning.candidateH)row.append(el('p','报告对应提交 '+planning.candidateH,'small'));
    const peer=planning.impactCompany||'Moonshot';
    for(const [company,report] of [['OpenAI 初审',planning.initial?.openai],[peer+' 初审',planning.initial?.moonshot],
        ['OpenAI',planning.openai],[peer,planning.moonshot]]){
      if(!report)continue;
      const detail=append(el('details'),el('summary',company+' · '+report.verdict),el('p',report.report,'chat-text'));
      for(const finding of report.findings??[]){
        detail.append(el('p','P'+finding.priority+' · '+finding.id+' · '+finding.description,'chat-text'));
        for(const evidence of finding.evidence??[])detail.append(el('p',evidence,'small'));
      }
      for(const gap of report.coverageGaps??[])detail.append(el('p','待补证据 · '+gap,'small'));
      const questions=report.ownerQuestions??[];
      if(questions.length)detail.append(el('p','等待本人决定','small'),append(el('ul'),...questions.map(question=>el('li',question))));
      row.append(detail);
    }
  }
}
function appendSharedSupplement(host,group,receipts){
  const row=append(el('article',null,'chat-message'),el('strong','共同接口约定'),el('p','原收件编号：'+(group.continuedFrom??group.id),'small'));
  if(group.continuedFrom)row.append(el('p','本次续办 '+group.id,'small'));
  if(group.continuedBy){
    row.append(el('p','当前承办者的受测候选已接上原收件。续办 '+group.continuedBy,'small'));
    host.append(row);
    return;
  }
  if(group.evidenceUnavailable){
    row.append(el('p','共同成果的本地原件未能核实，已保留登记记录。请检查原件。','github-error'));
    host.append(row);return;
  }
  appendSupplementReview(row,group.planning);
  for(const member of group.members??[]){
    if(!group.planning?.missingCandidateMembers?.includes(member.id))continue;
    const receipt=receipts.find(value=>value.id===member.id),issue=receipt?.original?.issue;
    row.append(el('p',(issue?'Issue #'+issue+' · ':'')+'收件分项 '+member.id+' · 准备时缺少受测候选','small'));
  }
  if(group.historicalDecision){
    const historical=group.historicalDecision;
    row.append(append(el('details'),el('summary','查看原共同决定'),el('p',historical.requirement,'chat-text'),
      append(el('ul'),...historical.acceptance.map(line=>el('li',line))),el('p','原决定 '+historical.sha256,'small')));
  }
  if(group.decision){
    row.append(el('p',group.decision.requirement,'chat-text'),append(el('ul'),...group.decision.acceptance.map(line=>el('li',line))));
    for(const member of group.members||[]){
      const receipt=receipts.find(value=>value.id===member.id),original=receipt?.original;
      row.append(el('p','Issue #'+(original?.issue??'—')+' · '+(original?.adopted?'已采用共同约定':'待采用')+
        (original?.recipient?' · 会话 '+original.recipient.sessionId:'')+(member.H?' · '+member.H:''),'small'));
    }
    const validation=group.validation;
    if(validation?.state==='tested'||validation?.state==='failed')
      row.append(el('p',(validation.state==='tested'?'组合登记测试通过：':'组合登记测试失败：')+validation.H,validation.state==='failed'?'github-error':'small'));
    else if(validation?.state==='conflicts')row.append(el('p','这些文件有组合冲突','github-error'),el('pre',validation.paths.join('\n')));
    else if(validation?.state==='git_failed')row.append(el('p','Git 未形成可验证的组合，请查看原记录。','github-error'));
    else if(validation?.state==='pending_or_unknown')row.append(el('p','原组合验证待核。','small'));
    else if(!group.canVerify)row.append(el('p',group.reason?chatError(group.reason):'等待各项工作采用并验证同一约定。','small'));
    if(group.delivery){
      const history=group.delivery.applicability&&group.delivery.applicability!=='current';
      if(history){
        const changed=group.delivery.applicability==='changed';
        row.append(el('p',changed?'项目或要求已变化。这里保留原版本的验收结果。':'暂时无法连接 GitHub，尚未确认原成果是否适用于当前项目。','small'));
        const retry=el('button','重新核对当前状态','outline');
        retry.onclick=()=>loadProjectChat();row.append(retry);
      }
      const open=el('button',history?'查看历史成果':'打开共同组合成果','outline');
      open.onclick=()=>openProjectWork(null,group.delivery.workId);row.append(open);
    }
    for(const original of group.historicalFailures||[]){
      const open=el('button','查看失败的共同验证 · '+original.target+' '+original.B.slice(0,12),'outline');
      open.onclick=()=>openProjectWork(null,original.workId);
      row.append(el('p','验证失败 '+original.H,'github-error'),open);
    }
    for(const original of group.historicalDeliveries||[]){
      const open=el('button','查看历史成果 · '+original.target+' '+original.B.slice(0,12),'outline');
      open.onclick=()=>openProjectWork(null,original.workId);
      row.append(el('p','历史登记 '+original.H+'，不代表当前组合已通过。','small'),open);
    }
    if(!validation&&group.canVerify)row.append(el('p','当前组合尚未验证。','small'));
    if(!group.canVerify&&validation?.state==='pending_or_unknown'&&/^[0-9a-f]{64}$/.test(group.interruptedPreparation)){
      const retry=el('button','核对原准备并重新准备共同验证','outline');
      retry.onclick=()=>projectSupplementAction('verify-shared-supplement',{requestId:group.id,reprepare:group.interruptedPreparation});
      row.append(retry);
    }
    if(group.canVerify){
      const button=el('button',validation?.state==='receipt_pending'?'补记共同验收结果':'验证各项工作的共同场景','outline');
      button.onclick=()=>projectSupplementAction('verify-shared-supplement',{requestId:group.id});row.append(button);
    }
  }else if(group.canContinue){
    const button=el('button','核对恢复的分项并继续原收件','outline');
    button.onclick=()=>projectSupplementAction('review-shared-supplement',{requestId:group.id,member:group.anchor});
    row.append(button);
  }else if(group.state==='awaiting_shared_review'||group.state==='ready_to_retry'||group.planning?.canRevise){
    for(const member of group.members||[]){
      if(group.anchor&&group.anchor!==member.id)continue;
      const original=receipts.find(value=>value.id===member.id)?.original;
      if(!original?.issue||!(original.H1||original.H0||group.planning?.candidateH))continue;
      const revise=group.planning?.canRevise&&group.planning.reviewSha256;
      const button=el('button',group.planning?.environmentRecheck?'补审原共同约定的验证环境':
        revise?'修订共同约定并重审':'由 Issue #'+original.issue+' 的工程责任准备并审查共同约定','outline');
      button.onclick=()=>projectSupplementAction('review-shared-supplement',{requestId:group.id,member:member.id,...(revise?{revise}:{})});row.append(button);
    }
  }else if(group.state==='cancelled')row.append(el('p','有分项已取消，原共同收件保留。','small'));
  else if(!group.planning&&group.state==='pending_or_unknown')row.append(el('p','共同要求的原记录待核。','small'));
  host.append(row);
}
function renderProjectChat(){
  if(!secretaryChrome())return;const host=$('secretary-dock-content'),data=chatData();if(!data){if(host.dataset.project!=='none'){host.replaceChildren(el('p','先选择一个 GitHub 项目，秘书会围绕该项目与你沟通。','empty'));host.dataset.project='none';}return;}
  const draft=chatDraft(data),identity=chatKey()+':'+data.conversationId;let root=$('project-chat-root');
  if(!root||root.dataset.chat!==identity){
    root=el('div',null,'project-chat');root.id='project-chat-root';root.dataset.chat=identity;
    const toolbar=el('div',null,'chat-toolbar'),label=el('label','对话历史'),select=el('select');select.id='project-chat-history';select.setAttribute('aria-label','对话历史');select.onchange=()=>chooseProjectConversation(select.value);label.append(select);
    const fresh=el('button','新对话','outline');fresh.type='button';fresh.onclick=()=>chooseProjectConversation(crypto.randomUUID());append(toolbar,label,fresh);if(entryInfo?.projectWork){const prepare=el('button','准备项目工作','outline');prepare.type='button';prepare.onclick=()=>openProjectWork(gh.selectedIssue?.epoch===gh.epoch?gh.selectedIssue.number:null);toolbar.append(prepare);}root.append(toolbar);const modelRow=el('div',null,'chat-model-row'),selectedAI=el('p',null,'small');selectedAI.id='project-chat-ai';const settings=el('button','设置','quiet');settings.type='button';settings.setAttribute('aria-label','设置秘书的模型');settings.onclick=()=>enterView('ai-settings');append(modelRow,selectedAI,settings);root.append(modelRow);
    const info=el('p',null,'chat-notice');info.id='project-chat-notice';info.setAttribute('role','status');root.append(info);
    const lines=el('section',null,'chat-lines');lines.id='project-chat-lines';lines.setAttribute('aria-label','对话消息');lines.tabIndex=0;root.append(lines);
    const recipients=el('select');recipients.id='project-chat-recipient';recipients.setAttribute('aria-label','提问或补充原任务');recipients.onchange=()=>{draft.target=recipients.value;draft.requestId=crypto.randomUUID();renderProjectChat();};root.append(append(el('label','发送给'),recipients));
    const unavailable=el('div',null,'small');unavailable.id='project-chat-target-problems';root.append(unavailable);
    const sharedTargets=el('fieldset');sharedTargets.id='project-chat-shared-targets';root.append(sharedTargets);
    const prepared=el('section');prepared.id='project-chat-preparations';root.append(prepared);const supplements=el('section');supplements.id='project-chat-supplements';root.append(supplements);const work=el('section');work.id='project-chat-work';root.append(work);
    const form=el('form',null,'chat-composer'),prompt=el('label','向项目秘书提问'),input=el('textarea');input.id='project-chat-input';prompt.id='project-chat-prompt-label';input.rows=3;input.maxLength=8192;input.placeholder='边看边问，例如：这个项目下一步需要处理什么？';input.value=draft.question;prompt.htmlFor=input.id;
    input.oncompositionstart=()=>{data.composing=true;};input.oncompositionend=()=>{data.composing=false;};
    input.oninput=()=>{const d=chatDraft(data);d.question=input.value;d.requestId=crypto.randomUUID();};const send=el('button','发送','primary');send.id='project-chat-send';send.type='submit';form.onsubmit=e=>{e.preventDefault();void sendProjectChat();};const limit=el('p',null,'small');limit.id='project-chat-limit';append(form,prompt,input,append(el('div',null,'chat-send-row'),limit,send));root.append(form);
    const history=el('details',null,'panel');history.append(el('summary','原任务历史与跟进'));const open=el('button','读取原任务的历史与跟进','outline');open.type='button';open.onclick=async()=>{const epoch=gh.epoch;try{const snapshot=await api('/api/state');if(epoch!==gh.epoch)return;state=snapshot;const list=el('div');for(const s of snapshot.secretaries||[])for(const q of s.questions||[]){const row=append(el('div',null,'report-row'),el('strong',q.question));if(q.phase==='completed'){const read=el('button','查看完整回答','outline');read.type='button';read.onclick=()=>openSecretaryReport(s.source,q);row.append(read);}else row.append(el('p',questionPhases[q.phase]||q.phase,'small'));list.append(row);}if(!list.children.length)list.append(el('p','本项目尚无原任务秘书的历史回答。','empty'));appendSecretaryFollowups(list);history.replaceChildren(el('summary','原任务历史与跟进'),list);history.open=true;}catch(e){data.error=chatError(e);renderProjectChat();}};history.append(open);root.append(history);host.replaceChildren(root);host.dataset.project=chatKey();
  }
  const select=$('project-chat-history'),options=JSON.stringify([data.conversationId,data.conversations.map(c=>[c.id,c.title])]);if(select.dataset.options!==options){select.replaceChildren();if(!data.conversations.some(c=>c.id===data.conversationId)){const option=el('option','新对话');option.value=data.conversationId;select.append(option);}for(const c of data.conversations){const option=el('option',c.title);option.value=c.id;select.append(option);}select.value=data.conversationId;select.dataset.options=options;}
  const recipients=$('project-chat-recipient'),targetOptions=JSON.stringify([data.supplementTargets||[],data.workOptions||[]]);if(recipients.dataset.options!==targetOptions){recipients.replaceChildren(Object.assign(el('option','向项目秘书提问'),{value:''}));for(const target of data.supplementTargets||[]){const {title,...identity}=target;recipients.append(Object.assign(el('option','补充原任务：'+title),{value:JSON.stringify(identity)}));}if((data.supplementTargets||[]).length>=2||draft.target===sharedSupplementOption)recipients.append(Object.assign(el('option','补充多项工作'),{value:sharedSupplementOption}));for(const option of data.workOptions||[])recipients.append(Object.assign(el('option','办理已审定工作：'+option.title),{value:JSON.stringify({kind:'project_work',target:{source:option.source,issueNumber:option.issueNumber}})}));recipients.dataset.options=targetOptions;}recipients.value=draft.target||'';
  $('project-chat-target-problems').replaceChildren(...(data.supplementTargetProblems||[]).map(problem=>
    el('p',problem.title+' 暂不可读 · '+chatError(problem.reason))));
  const shared=draft.target===sharedSupplementOption,sharedTargets=$('project-chat-shared-targets');
  sharedTargets.hidden=!shared;
  const available=(data.supplementTargets||[]).map(({title,...target})=>({title,value:JSON.stringify(target)}));
  if(shared){
    draft.targets??=[];
    const signature=JSON.stringify([available,draft.targets]);
    if(sharedTargets.dataset.options!==signature){
      sharedTargets.replaceChildren(el('legend','选择受影响的工作'));
      for(const value of draft.targets)if(!available.some(target=>target.value===value)){
        const remove=el('button','移除此目标','outline');remove.type='button';
        remove.onclick=()=>{draft.targets=draft.targets.filter(target=>target!==value);draft.requestId=crypto.randomUUID();renderProjectChat();};
        sharedTargets.append(append(el('p','已选工作暂不可读，恢复后可提交。'+value,'github-error'),remove));
      }
      for(const {title,value} of available){
        const checkbox=el('input');checkbox.type='checkbox';checkbox.checked=draft.targets.includes(value);checkbox.disabled=!checkbox.checked&&draft.targets.length>=8;
        checkbox.onchange=()=>{
          draft.targets=checkbox.checked?[...draft.targets,value]:draft.targets.filter(target=>target!==value);
          draft.requestId=crypto.randomUUID();renderProjectChat();
        };
        sharedTargets.append(append(el('label'),checkbox,document.createTextNode(title)));
      }
      sharedTargets.dataset.options=signature;
    }
  }
  const prepared=$('project-chat-preparations');if(prepared){prepared.replaceChildren();for(const work of data.projectWorks||[]){if(work.conversationId!==data.conversationId)continue;const link=el('button','项目工作：Issue #'+work.issue.number+' · '+(typeof projectWorkLabels==='object'?projectWorkLabels[work.stage]||work.stage:work.stage),'outline');link.onclick=()=>openProjectWork(null,work.id);prepared.append(link);}}
  const supplementLines=$('project-chat-supplements'),supplementSignature=JSON.stringify([data.supplements||[],data.sharedSupplements||[]]);if(supplementLines.dataset.signature!==supplementSignature){supplementLines.replaceChildren();for(const group of data.sharedSupplements||[])appendSharedSupplement(supplementLines,group,data.supplements||[]);const seen=new Set();for(const receipt of data.supplements||[]){const original=receipt.original||{},row=append(el('article',null,'chat-message'),el('strong',receipt.cancelled?'补充已取消':original.completeCapture?(original.formalRepair?'已送达原核实修复会话':'原负责人完整回复'):'补充已收件'),el('p',receipt.originalRequestId&&seen.has(receipt.originalRequestId)?'同一条补充的另一项工作':receipt.text,'chat-text'),el('p','原收件编号：'+(receipt.originalRequestId??receipt.id),'small'),el('p',receipt.cancelled?'原文保留，未派发处理请求。':receipt.continuedBy?'受测候选已接上续办，原收件保留。':original.status==='validation_failed'?'补充已派发，登记验证失败，等待修正。':original.reason?chatError(original.reason):original.formalRepair&&original.delivered?
(original.adopted?'原修复会话已采用这条补充。':'原修复会话已收到这条补充，尚未确认采用。'):receipt.compiledRequest?original.nativeSessionResumed?'已关联原执行，补充实施沿用原 Codex 会话。':original.newNativeContext&&original.sessionId?'已关联原执行，使用新原生会话。':'已关联原执行，会话接续情况待核。':'等待原回合成功结束并形成实际提交；收件不等于送达。','small'));if(receipt.originalRequestId)seen.add(receipt.originalRequestId);if(original.issue)row.append(el('p','关联工作 Issue #'+original.issue+(original.coveringCandidate===null&&original.H1?' · 原要求候选 '+original.H1.slice(0,12):''),'small'));if(original.changedBase&&original.continuationBase)row.append(el('p','接续提交 '+original.continuationBase+'。旧审批留在原记录，追加需求须按这个提交审查。','small'));if(original.recipient)row.append(el('p','已送达 Issue #'+original.issue+' 的'+(original.formalRepair?'原核实修复':'实施接续')+'会话 '+original.recipient.sessionId,'small'));if(original.dispatchRecorded&&!original.delivered)row.append(el('p','已登记派发，送达待核。','small'));if(original.adopted)row.append(el('p','已采用需求 '+original.requirementSha256.slice(0,12)+(original.coveringCandidate?' · 验证通过的候选 '+original.coveringCandidate:' · 尚无通过验证的候选'),'small'));if(original.historical)row.append(el('p','历史完整报告。对应来源已退出当前执行目录，仅供查看。','small'));if(original.originalFormalDelivery?.recipient){const history=append(el('details'),el('summary','查看原核实修复的送达和回复'),el('p','原会话 '+original.originalFormalDelivery.recipient.sessionId,'small'));const report=original.originalFormalDelivery.report;if(report)history.append(el('div',report.report||JSON.stringify(report),'chat-text'));row.append(history);}if(original.report)row.append(el('div',original.report.report||JSON.stringify(original.report),'chat-text'));appendSupplementReview(row,original.planning);if(!original.historical&&!receipt.cancelled&&!receipt.continuedBy){if(!original.completeCapture&&!original.dispatchRecorded&&!original.delivered&&original.status!=='validation_failed'&&!original.endedRepair){const cancel=el('button','取消未发送补充','outline');cancel.onclick=()=>projectSupplementAction('cancel-supplement',{requestId:receipt.id});row.append(cancel);}if(original.canRequestReview&&entryInfo?.projectWork&&(!(data.sharedSupplements||[]).some(group=>group.id===receipt.originalRequestId)||data.sharedSupplements.some(group=>group.id===receipt.originalRequestId&&group.decision))){const revise=original.planning?.canRevise&&original.planning.reviewSha256;const review=el('button',original.planning?.environmentRecheck?'沿原报告补审成员验证环境':revise?'按原双审意见修订并重审':'准备并审查这项追加需求','outline');review.onclick=()=>projectSupplementAction('review-supplement',{requestId:receipt.id,...(revise?{revise}:{})});row.append(review);}if(original.ready||original.resumable){const resume=el('button',original.recoveryAvailable?'续办已中断的原会话':original.endedRepair?'交回原实施并继续补充':'继续原补充','outline');resume.onclick=()=>projectSupplementAction('continue-supplements',{target:receipt.target});row.append(resume);}}supplementLines.append(row);}supplementLines.dataset.signature=supplementSignature;}
  const workLines=$('project-chat-work'),workSignature=JSON.stringify(data.workRequests||[]);if(workLines.dataset.signature!==workSignature){workLines.replaceChildren();for(const receipt of data.workRequests||[]){const original=receipt.original,closed=receipt.cancelRequested&&!receipt.problem&&(!original||original.status==='cancelled_unstarted'),phase=original?.status||original?.phase||'received',label=closed?'原未发送工作已撤回':receipt.problem&&!original?'原工作状态待核':({completed:'原实施已有完整结果',no_change:'原实施没有产生改动',owner_decision_required:'原实施需要业务决定',active_or_unknown:'原实施已开始或状态待核',registered:'已登记，待准备',prepared:'原实施已准备',received:'工作请求已保存'})[phase]||phase,row=append(el('article',null,'chat-message'),el('strong',label),el('p',receipt.text,'chat-text'));
    if(original?.controllerActive&&!original.stopped&&!original.historical){
      const approvals=el('button','到项目实施记录查看命令许可','outline');
      approvals.onclick=()=>{if(chatData()!==data)return;view='github';render();void loadImplementations();};row.append(approvals);
    }
    if(original?.historical)row.append(el('p','历史完整报告。对应来源已退出当前执行目录，仅供查看。','small'));
    if(receipt.linkedExisting)row.append(el('p','已关联准确的既有责任；本次新增文字没有冒称被旧实施消费，如有补充请选原任务补充。','small'));
    if(original?.stopped)row.append(el('p','原实施后续动作已停止；实际执行和资源结果继续按原记录核查。','small'));
    if(original?.H1)row.append(el('p','实施提交 '+original.H1.slice(0,12),'small'));else if(original?.status==='no_change')row.append(el('p','未产生新提交，结果基于原提交 '+original.H0.slice(0,12),'small'));
    if(original?.reason||receipt.problem)row.append(el('p',chatError(receipt.problem||original.reason),'small'));
    if(original?.report){row.append(el('div',original.report.report.report||JSON.stringify(original.report.report),'chat-text'));if(!original.resourcesSettled)row.append(el('p','已取得原完整报告；原资源结果仍待核，尚未作为工作完成。','small'));}
    if(!original?.historical&&!closed){if(!receipt.secretaryStatus&&!original?.controllerActive&&!['active_or_unknown','returned'].includes(original?.phase)){const resume=el('button','继续原工作请求','outline');resume.onclick=()=>projectSupplementAction('continue-work',{requestId:receipt.id});row.append(resume);}if(!original||['registered','prepared'].includes(original.phase)){const cancel=el('button','撤回原未发送工作','outline');cancel.onclick=()=>projectSupplementAction('cancel-work',{requestId:receipt.id});row.append(cancel);}if(original&&!original.stopped&&!original.status){const stop=el('button','停止原实施后续动作','outline');stop.onclick=()=>projectSupplementAction('stop-work',{requestId:receipt.id});row.append(stop);}}
    workLines.append(row);}workLines.dataset.signature=workSignature;}
  const chatNotice=data.error||(!data.ready?'正在读取项目对话…':data.executionKind==='fixture'?'明确测试样例，不是真实模型回答。':data.busy.some(b=>b.status==='unknown')?'原执行状态尚未核清。新消息可以先保存，待原执行核清后处理。':data.busy.length?'秘书正在处理上一轮。你可以先提交新消息。':'可以继续追问。对话保存在当前项目中，刷新或重开不会重复发送。');if($('project-chat-notice').textContent!==chatNotice)$('project-chat-notice').textContent=chatNotice;
  const signature=JSON.stringify([!!data.busy.length,data.nextQuestion?.requestId,available,data.messages.map(m=>[m.id,m.status,m.problem,m.receipt?.reportSha256,m.active,m.owned,m.canAssociateSupplement])]);const lines=$('project-chat-lines');if(lines.dataset.messages!==signature){const followBottom=lines.scrollHeight-lines.scrollTop-lines.clientHeight<80;lines.replaceChildren();for(const m of data.messages){const user=append(el('article',null,'chat-message chat-user'),el('strong','你'),el('p',m.question,'chat-text'),el('small',date(m.createdAt)));appendSupplementAssociation(data,m,user,available);lines.append(user);const answer=append(el('article',null,'chat-message chat-assistant'),el('strong','工作秘书'));
      if(m.status==='completed'){append(answer,el('div',m.answer,'chat-text'));const detail=append(el('details'),el('summary','查看来源与运行记录'),el('pre',JSON.stringify(m.receipt,null,2),'chat-evidence'));answer.append(detail);}
      else if(m.status==='queued'){
        const awaitingConnection=['github_connection_unavailable','github_service_unavailable'].includes(m.problem);
        answer.append(el('p',awaitingConnection?'原话已保存。连接恢复后可处理这条待办。':'原话已保存，等待秘书处理。','small'));
        if(!data.busy.length&&data.nextQuestion?.requestId===m.id){const resume=el('button','处理这条待办','outline');resume.type='button';resume.onclick=()=>projectSupplementAction('continue-question',{requestId:m.id});answer.append(resume);}
        const cancel=el('button','撤回待处理消息','outline');cancel.type='button';cancel.onclick=()=>stopProjectChat(m.id,true);answer.append(cancel);
      }
      else{answer.append(el('p',m.problem==='project_chat_queued_cancelled'?'已撤回待处理消息，原话保留。':m.active?'正在读取资料并回答…':chatError(m.problem||'project_chat_execution_incomplete'),'small'));if(m.owned){const stop=el('button','停止本轮','outline');stop.type='button';stop.onclick=()=>stopProjectChat(m.id);answer.append(stop);}}
      lines.append(answer);
    }if(!data.messages.length)lines.append(el('p','可以直接提问，不需要先登记开发任务。','empty'));lines.dataset.messages=signature;if(followBottom)lines.scrollTop=lines.scrollHeight;}
  $('project-chat-ai').textContent=data.aiChoice?(data.aiChoice.tool==='claude'?'Claude':'Codex')+' · '+(data.aiChoice.resolvedModel||data.aiChoice.model)+' · '+(data.aiChoice.effort||'默认强度'):data.aiDefault?'默认：Codex · '+(data.aiDefault.observed?.model||'模型待检测')+' · '+(data.aiDefault.observed?.effort||'强度由程序决定'):'默认配置尚未读取';
  $('project-chat-ai').title=data.aiChoice?'本项目角色选择；实际运行各自保存原记录':'来源：本机项目秘书启动配置；显示最近检测结果，可在设置中重新检测。';
  const workTarget=chatWorkTarget(draft);$('project-chat-prompt-label').textContent=workTarget?'请秘书办理已选已审定工作':draft.target?'补充原任务的内容':'向项目秘书提问';
  $('project-chat-limit').textContent=workTarget?'仅办理所选已审定范围；额外文字不增加权限、预算或已采用需求':draft.target?'本次只收件；处理按原任务权限与限额':'订阅内限额'+(data.timeoutMs?' · 最长 '+Math.ceil(data.timeoutMs/60000)+' 分钟':'')+' · 只读';
  const input=$('project-chat-input'),send=$('project-chat-send'),busy=data.busy.length||data.nextQuestion;
  if(input.value!==draft.question&&document.activeElement!==input)input.value=draft.question;
  input.disabled=data.submitting||data.ready&&!data.available;
  send.disabled=!data.ready||!data.available||data.loading||data.submitting||shared&&(draft.targets.length<2||draft.targets.some(value=>!available.some(target=>target.value===value)));
  send.textContent=data.submitting?'正在提交…':workTarget?(busy?'保存待办理工作':'交给秘书办理'):draft.target?'保存任务补充':busy?'保存待处理消息':'发送';
}
