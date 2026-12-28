// The normal project page supplies an adopted option and request identity.
// Paths, commands, permissions and native role remain with the trusted host.
const implementationProjects=new Map();
const implementationReason=value=>({
  native_model_cyber_policy_refused:'模型因网络安全规则拒绝了原回合，可查看原始拒绝信息。',
  native_model_refused:'模型拒绝了原回合，可查看原始拒绝信息。',
  native_command_approval_changed:'原命令请求已经结束或发生变化。请刷新查看原工作。',
  native_command_approval_checkout_changed:'命令的工作目录已变化，原请求仍保留。',
  native_provider_subscription_quota_exhausted:'所选 Kimi 订阅的本期额度已用尽。当前请求已送达，原失败已保留。',
  native_provider_failed:'原生提供方报告执行失败。原回合已保留。',
  project_work_billing_route_unverified:'无法核对当前登录账号和计费服务地址。请检查原生配置，再重新核对当前条件。',
  project_work_billing_route_changed:'计费账号或服务地址已改变，原费用确认不适用。请重新核对当前条件。',
  project_work_api_project_required:'按量 API 需要项目开发授权，请选择项目范围并核对费用。',
  project_work_api_confirmation_changed:'计费选择或项目委托已变化。请重新核对当前条件。',
  project_work_api_confirmation_required:'本次按量计费尚待本人确认。请从原工作重新核对。',
  project_work_execution_preference_changed:'执行限制已改变。请重新打开原工作，核对新的项目设置。',
  ai_provider_native_restriction_unsupported:'所选程序当前无法应用项目的显式沙箱设置。',
  native_platform_input_or_approval_required:'原生执行器在等待输入或批准。请查看原执行。',
  native_subscription_route_not_confirmed:'当前原生提供方的订阅路径尚未核实。',
  ordinary_usage_unavailable:'当前订阅的普通用量不可用。',
  executor_wait_timeout:'等待原生模型结果超时，原回合结果待核。',
task_observation_size_limit:'本次任务的完整来源记录超过当前保存范围，尚未发送；请核对所选文件和原准备现场。',reception_seats_full:'原队列席位正在占用；原请求已保留，席位释放后可继续原请求。',implementation_original_plan_changed:'原准备计划与固定输入不同，已保留原件并暂停。',implementation_original_input_changed:'原输入清单或初始文件树改变，不能继续发送。',implementation_initial_tree_changed:'原工作区或暂存内容已经改变，不能作为未发准备继续。',implementation_original_operation_must_be_read:'原操作含有准备之外的执行证据，请先核对原执行，不会重发。',writer_active_or_unknown:'工作区仍有写者占用或状态未知，不能开始新的写入。',fresh_original_held_resource_claim_required:'原资源领取未能确认为当前有效，等待原提供者核实。',implementation_issue_source_changed:'Issue 正文与审定版本不同，已暂停发送。请先核对采用的要求。',implementation_issue_not_adopted:'这张 Issue 还没有本入口可核对的审定依据。',implementation_original_responsibility_pending:'已有同一入口的任务尚未结束；请查看原请求。',implementation_original_resources_unresolved:'原执行的资源结果仍未核清，暂不启动下一项工作。',implementation_sent_or_unknown_never_resend:'原输入已发送或仍待核实；请查看原运行，不会另发一次。',implementation_stopped:'本次实施已请求停止，已有文件和原记录保留。',implementation_resource_binding_required:'当前资源账本还没有绑定这次实施，尚未启动。',implementation_original_catalog_changed:'本次请求采用的配置已经改变，原请求保留，不能静默换绑。',implementation_original_capture_changed:'原始捕获未能通过完整性核对，不能显示为完整成果。'}[value]||readableReason(value));
function implementationKey(){return gh.account&&gh.selected?gh.account.id+':'+gh.selected.id:null;}
function implementationData(){const key=implementationKey();if(!key)return null;if(implementationProjects.get(key)?.epoch!==gh.epoch)implementationProjects.set(key,{epoch:gh.epoch,loaded:false,loading:false,pending:false,error:null,actionError:null,options:[],entries:[]});return implementationProjects.get(key);}
function loadImplementations(){
  const data=implementationData(),key=implementationKey(),epoch=gh.epoch,current=()=>key===implementationKey()&&epoch===gh.epoch;
  if(!data||data.loading)return data?.loading;
  data.loading=(async()=>{
    try{const result=await api('/api/implementation');if(current())Object.assign(data,result,{loaded:true,error:null});}
    catch(error){if(current()){data.error=implementationReason(error.message);data.loaded=true;}}
    finally{data.loading=null;if(current()&&view==='github')render();}
    if(current()&&data.entries.some(e=>e.requests.some(r=>r.controllerActive)))setTimeout(()=>{if(current())void loadImplementations();},1500);
  })();
  return data.loading;
}
async function projectFileIssueChoice(item){
  const data=implementationData();
  if(!data||typeof item.body!=='string')return null;
  if(!data.loaded)await loadImplementations();
  if(data!==implementationData()||!data.available||data.error)return null;
  const matches=data.options.flatMap(option=>option.projectFiles?option.issues.filter(issue=>issue.number===item.number).map(issue=>({option,issue})):[]);
  if(!matches.length)return null;
  const bytes=new TextEncoder().encode(item.body);
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),byte=>byte.toString(16).padStart(2,'0')).join('');
  const approved=matches.filter(({issue})=>issue.bodySha256===digest);
  return approved.length===1?approved[0]:null;
}
function implementationEntryBusy(data,option){
  return data.pending||data.entries.some(entry=>entry.id===option.id&&entry.requests.some(request=>request.phase!=='returned'));
}
async function implementationAction(entry,action,body){
  const epoch=gh.epoch;
  const response=await workspaceFetch('/api/implementation/'+encodeURIComponent(entry)+'/'+action,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'}),result=await response.json();
  if(!response.ok)throw new Error(result.error||'implementation_unavailable');
  const observation=result.repositoryObservation;
  if(epoch===gh.epoch&&observation&&observeSelectedGithubRepository(observation.repository,observation.sequence)&&view==='github')render();
  return result;
}
async function startIssueWork(option,issue,expectedProject=implementationKey()){
  if(expectedProject!==implementationKey())return;
  const data=implementationData(),selected=implementationKey(),epoch=gh.epoch,current=()=>selected===implementationKey()&&epoch===gh.epoch;if(!data||data.pending)return;data.pending=true;data.error=null;data.actionError=null;render();
  const requestId=crypto.randomUUID();
  try{await implementationAction(option.id,'prepare',{requestId,issueNumber:issue.number});if(!current())return;await implementationAction(option.id,'start',{requestId});}
  catch(error){if(current())data.actionError=implementationReason(error.message);}
  finally{data.pending=false;if(current())await loadImplementations();}
}
async function continueIssueWork(entry,request,action,expectedProject=implementationKey(),extra={}){
  if(expectedProject!==implementationKey())return;
  const data=implementationData();if(!data||data.pending)return;data.pending=true;data.error=null;data.actionError=null;render();
  const selected=implementationKey(),epoch=gh.epoch,current=()=>selected===implementationKey()&&epoch===gh.epoch;
  try{if(action==='prepare'){const prepared=await implementationAction(entry,'prepare',{requestId:request.id,issueNumber:request.issue});if(!current()||prepared.phase!=='prepared'||prepared.stopped)return;await implementationAction(entry,'start',{requestId:request.id});}else await implementationAction(entry,action,{...extra,requestId:request.id});}catch(error){if(current())data.actionError=implementationReason(error.message);}finally{data.pending=false;if(current())await loadImplementations();}
}
async function downloadImplementationLog(path,name,nonce,project){
  const current=()=>nonce===reportNonce&&project===implementationKey()&&$('report-dialog').open;
  if(!current())return;
  try{
    const response=await workspaceFetch(path,{headers:{Authorization:'Bearer '+key},cache:'no-store'});
    if(!response.ok)throw new Error((await response.json()).error||'读取失败');
    const blob=await response.blob();if(!current())return;
    const url=URL.createObjectURL(blob),link=el('a');
    link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(error){if(current())$('implementation-log-error').textContent='原始日志读取失败。'+readableReason(error.message);}
}
async function openImplementationReport(entry,request,expectedProject=implementationKey()){
  if(expectedProject!==implementationKey())return;
  const nonce=++reportNonce,project=implementationKey();$('report-title').textContent='Issue #'+request.issue+' · 实施成果';$('report-meta').textContent='读取原执行和完整成果…';$('report-body').textContent='';$('report-original').hidden=true;showWorkbenchReport();
  const reportPath='/api/implementation-report/'+encodeURIComponent(entry)+'/'+encodeURIComponent(request.id);
  try{const result=await api(reportPath);if(nonce!==reportNonce||project!==implementationKey())return;
    $('report-meta').textContent=(result.status==='completed'?'实现与注册测试完成；尚未正式审核、发布或本人验收。':'原执行结果：'+(result.status==='validation_failed'?'注册测试未通过':result.status==='no_change'?'核对完成，无需修改':result.status==='owner_decision_required'?'需要本人决定':result.status))+' 原提交 '+result.H0.slice(0,12)+(result.H1?' → 成果提交 '+result.H1.slice(0,12):'');
    $('report-body').textContent=result.report?.report||result.hostReport||(result.observationOnly?'尚无可核对的完整报告；以下是保留工作区的只读差异观察，不表示原执行已结束。':'本请求在发送前撤回，未产生模型报告。');
    if(result.baselineFailure)$('report-body').textContent+='\n\n改动前的登记测试未通过。本次未修改文件，等待本人决定。';
    if(result.nativeRuntime){
      const runtime=result.nativeRuntime;
      const routes={chatgpt_subscription:'ChatGPT 订阅',claude_subscription:'Claude 订阅',subscription:'现有订阅',existing_account:'现有账号',native_api_account:'已配置的 API 账号'};
      const approval={never:'原生命令审批 · 从不请求','on-request':'原生命令审批 · 按请求','on-failure':'原生命令审批 · 失败时请求',untrusted:'原生命令审批 · 核对非信任命令'};
      const details=[runtime.provider+' / '+runtime.model,runtime.effort,runtime.sandbox??runtime.permissionMode,
        typeof runtime.networkAccess==='boolean'?(runtime.networkAccess?'网络访问已启用':'网络访问受限'):null,
        runtime.approvalPolicy?(approval[runtime.approvalPolicy]??'原生命令审批 · '+runtime.approvalPolicy):null,
        Number.isSafeInteger(runtime.instructionSourceCount)?'已载入指令来源 '+runtime.instructionSourceCount+' 份':null,
        routes[runtime.billingRoute]??runtime.billingRoute,runtime.serviceOrigin,
        runtime.source==='native_configuration'?'沿用原生配置':'项目手动限制'];
      $('report-body').textContent+='\n\n实际执行配置 '+details.filter(Boolean).join(' · ');
    }
    if(result.refusal){
      const label=result.refusal.reason==='native_model_refused'?'模型拒绝':'模型因网络安全规则拒绝';
      $('report-meta').textContent=label+' · '+result.refusal.provider+' / '+result.refusal.model;
      $('report-body').textContent=(result.refusal.message||'平台标记为拒绝，原响应没有文字。')+'\n\n原回合 '+result.refusal.turnId+' · 候选 '+result.refusal.candidateH;
    }
    if(result.diff){const label=result.validationFailed?'受测失败树差异':result.observationOnly?'保留工作区差异（只读观察）':'本次代码差异';$('report-body').textContent+='\n\n'+label+'\n'+result.diff;}
    if(result.observationOnly&&result.retainedAdditions?.length)$('report-body').textContent+='\n\n尚未暂存的新增文件（含改名后的新路径）\n'+result.retainedAdditions.join('\n');
    if(result.evidenceGap==='retained_workspace_unverified')$('report-body').textContent+='\n\n当前工作区无法核对，以上为原中断记录。';
    if(result.evidenceGap==='retained_additions_unverified')$('report-body').textContent+='\n\n新增文件证据待核。已显示可读取的 Git 差异。';
    const logs=[];
    if(result.tests){
      $('report-body').textContent+='\n\n注册测试：'+(result.tests.passed?'通过':'未通过')+'。'+(result.testCandidateBinding?'运行测试的文件内容及可执行标记已与成果提交核对；未推定不同提交的元信息等价。':'尚无成果提交与测试的完整绑定。');
      for(const tool of result.tests.tools||[]){
        $('report-body').textContent+='\n\n'+tool.id+'\n'+(tool.stdout||'')+(tool.stderr?'\n错误输出\n'+tool.stderr:'');
        for(const stream of ['stdout','stderr']){
          const original=tool[stream+'Original'];if(!original?.bytes)continue;
          if(original.previewTruncated)$('report-body').textContent+='\n'+stream+' 预览已截断，请下载原始日志。';
          const button=el('button','下载 '+tool.id+' '+stream+' 原件','outline');button.type='button';
          button.onclick=()=>{ $('implementation-log-error').textContent='';return downloadImplementationLog(reportPath+'/logs/'+encodeURIComponent(tool.id)+'/'+stream,tool.id+'-'+stream+'.log',nonce,project);};
          logs.push(append(el('div'),button,el('p',original.bytes+' 字节 · SHA-256 '+original.sha256,'small mono wrap')));
        }
      }
    }
    if(logs.length){
      const section=$('implementation-report-logs'),error=el('p');error.id='implementation-log-error';error.setAttribute('role','status');
      section.replaceChildren(...logs,error);section.hidden=false;
    }
    if(result.tests?.unexecutedTools?.length)$('report-body').textContent+='\n\n注册测试遇到失败后未执行：'+result.tests.unexecutedTools.join('、');
    $('report-raw').textContent=JSON.stringify(result,null,2);document.querySelector('#report-original summary').textContent='核对本次原结果、测试与提交绑定';$('report-original').hidden=false;
  }catch(error){if(nonce===reportNonce)$('report-body').textContent=error.message==='implementation_validation_capture_changed'?'已保存候选的验证原件待核，当前无法确认原测试通过。':readableReason(error.message);}
}
function implementationPanel(){
  const project=implementationKey(),data=implementationData(),panel=append(el('section',null,'panel'),el('h2','已审定 Issue 的受控实现'));
  if(!data)return panel;
  if(!data.loaded){panel.append(el('p','正在读取本项目已配置的实施范围…','small'));if(!data.loading)queueMicrotask(loadImplementations);return panel;}
  if(!data.available){panel.append(el('p','此项目尚未配置受控实施入口。现有任务和报告仍从原入口查看。','small'));return panel;}
  panel.append(el('p','选择一项已审定工作，从固定提交新建本次任务。程序在准确实施、测试权限和资源具备后执行；登记不表示已经发送。','small'));
  if(data.actionError||data.error)panel.append(el('p',data.actionError||data.error,'github-error'));
  for(const option of data.options){
    const entries=data.entries.find(e=>e.id===option.id)?.requests||[];
    const defaultHead=gh.selected?.defaultHead;
    const integrationNotice=option.projectFiles&&defaultHead&&defaultHead!==option.H0
      ? 'GitHub 默认分支 '+defaultHead.slice(0,12)+' · 仍需核对候选与当前分支的整合结果'
      : '';
    for(const issue of option.issues){const scope=option.projectFiles?'项目级读写委托 · 受保护文件 '+option.protectedPaths.join('、'):'获准修改 '+option.allowedPaths.join('、');const row=append(el('div',null,'report-row'),append(el('div'),el('strong','Issue #'+issue.number+' · '+issue.goal),el('p','从 '+option.H0.slice(0,12)+' 开始 · '+scope+(option.executionKind==='fixture'?' · 明确模型协议样例':option.demonstrationFixture?' · Codex 实施，演练源项目':' · Codex 实施'),'small'))),button=el('button','新建本次工作');
      if(integrationNotice)row.firstChild.append(el('p',integrationNotice,'small'));
      button.disabled=implementationEntryBusy(data,option);button.onclick=()=>startIssueWork(option,issue,project);row.append(button);panel.append(row);
    }
    for(const request of entries){const label=request.status==='completed'?'实现完成，待正式审核':request.status==='no_change'?'核对完成，无需修改':request.status==='owner_decision_required'?'需要本人决定':request.status==='cancelled_unstarted'?'已撤回，未发送':request.stopped?'已请求停止，沿原执行核对':request.controllerActive?'正在处理':request.phase==='active_or_unknown'?'原执行待核，不自动重发':request.phase==='prepared'?'已准备，待执行':'已登记，待补准备';
      const row=append(el('div',null,'report-row'),append(el('div'),el('strong',(request.supplement?'原任务补充 · Issue #':'Issue #')+request.issue+' · '+label),el('p',request.reason?implementationReason(request.reason):request.H1?'成果提交 '+request.H1.slice(0,12):'原材料和请求会保留。','small'))),actions=el('div',null,'actions');
      const command=request.nativeCommand;
      if(command&&request.controllerActive&&!request.stopped){
        const epoch=gh.epoch;
        row.firstChild.append(el('strong',command.provider+' 正等待这条命令的决定'),el('pre',command.command),el('p',command.cwd,'small'));
        if(command.reason)row.firstChild.append(el('p',command.reason));
        for(const [label,decision] of [['允许此命令一次','accept'],['拒绝此命令','decline']]){
          if(decision==='accept'&&!command.allowOnce)continue;
          const button=el('button',label);button.disabled=data.pending;
          button.onclick=()=>{if(epoch===gh.epoch&&implementationData()===data)
            return continueIssueWork(option.id,request,'native-command',project,{sha256:command.sha256,decision});};
          actions.append(button);
        }
      }
      if(request.workflow){
        const source=el('a',request.workflow.revision.slice(0,12));
        source.href='https://github.com/wlvh/coding-workflow/commit/'+encodeURIComponent(request.workflow.revision);
        row.firstChild.append(append(el('p',null,'small'),el('span','本次请求固定的工作流 '),source,el('span',' · '+request.workflow.executionContract)));
      }
      if(request.lastRecordedAt)row.firstChild.append(el('p','最近记录 '+new Date(request.lastRecordedAt).toLocaleString(),'small'));
      if(['registered','prepared'].includes(request.phase)&&!request.controllerActive&&!request.stopped){const start=el('button','继续原请求');start.disabled=data.pending;start.onclick=()=>continueIssueWork(option.id,request,request.phase==='registered'?'prepare':'start',project);actions.append(start);}
      if(['registered','prepared'].includes(request.phase)&&!request.controllerActive){const cancel=el('button','撤回未发请求','outline');cancel.disabled=data.pending;cancel.onclick=()=>continueIssueWork(option.id,request,'cancel',project);actions.append(cancel);}
      if(request.phase!=='returned'&&!request.stopped){const stop=el('button','停止本次实施','outline');stop.disabled=data.pending;stop.onclick=()=>continueIssueWork(option.id,request,'stop',project);actions.append(stop);}
      if(request.phase==='returned'||request.phase==='active_or_unknown'){const report=el('button',request.phase==='returned'?'查看原成果与全文':'查看保留现场','outline');report.onclick=()=>openImplementationReport(option.id,request,project);actions.append(report);}
      row.append(actions);panel.append(row);
    }
  }
  const refresh=el('button','刷新实施记录','outline');refresh.disabled=data.loading;refresh.onclick=()=>loadImplementations();panel.append(refresh);return panel;
}
