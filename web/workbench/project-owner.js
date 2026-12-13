const token=location.hash.slice(1);history.replaceState(null,'',location.pathname);const view=document.getElementById('preview'),status=document.getElementById('status'),approve=document.getElementById('approve'),decline=document.getElementById('decline');let pending=false;
const decisionStatus={processing:'确认正在处理，请回原工作台核对。',approved:'本窗口已确认，请回原工作台查看原记录。',declined:'此次未批准，原提议保留。',unresolved:'确认结果仍待核。请回原工作台核对原记录。'};
async function call(action){const r=await fetch('/api/project-owner'+action,{method:action?'POST':'GET',headers:{Authorization:'Owner '+token,...(action?{'Content-Type':'application/json'}:{})},...(action?{body:'{}'}:{})});const j=await r.json();if(!r.ok)throw new Error(j.error);return j;}
call('').then(j=>{const p=j.preview;view.replaceChildren();if(p.sharedTestApproval){
  document.querySelector('h1').textContent='确认这次组合验收测试';
  document.getElementById('scope-description').textContent='确认后，同序会记录并核对一次组合验收测试许可。测试对象是下面这一个提交和固定的验证定义。';
  approve.textContent='批准运行组合验收测试';
  for(const [label,value] of [['项目',p.project],['Issue',p.issue],['原共同收件',p.group],
    ['组合提交',p.candidate.H],['文件树',p.tree],['登记验证 SHA-256',p.validationSha256],
    ['到期时间',new Date(p.expiresAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})+'（北京时间）']]){
    const title=document.createElement('h3'),text=document.createElement('pre');title.textContent=label;text.textContent=value;view.append(title,text);
  }
  approve.disabled=decline.disabled=j.used;
  status.textContent=decisionStatus[j.decision]??'请核对这次测试的准确对象。';
  return;
}if(p.supplementRenewal){
  document.querySelector('h1').textContent='确认续办原补充';
  document.getElementById('scope-description').textContent='确认后，同序会用已登记的 GitHub 账号记录并核对这几项一次性许可。你可从原工作停止后续动作，也可撤销已登记的许可。';
  approve.textContent='批准并续办这些原补充';
  for(const work of p.works){
    const heading=document.createElement('h2');heading.textContent='Issue #'+work.issue+' · '+work.title;view.append(heading);
    for(const [label,value] of [['原工作',work.work],['原收件',work.receipt],['已审定要求',work.requirement],
      ['实施起点',work.candidateH],['允许动作',work.actions.map(action=>({implement:'实施',test:'登记测试'}[action])).join('、')],
      ['到期时间',new Date(work.expiresAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})+'（北京时间）']]){
      const title=document.createElement('h3'),text=document.createElement('pre');title.textContent=label;text.textContent=value;view.append(title,text);
    }
  }
  approve.disabled=decline.disabled=j.used;
  status.textContent=decisionStatus[j.decision]??'请核对每条原收件及本次许可。';
  return;
}if(p.formalScope||p.formalReception||p.formalRepair){
  document.querySelector('h1').textContent=p.formalScope?'核对并采用正式范围':p.formalRepair?'核对正式修复与测试权限':'核对正式接收权限';
  document.getElementById('scope-description').textContent=p.formalScope?'确认后，同序会用已登记的 GitHub 账号记录这份范围决定并读回原评论。正式审查、技术接收、发布、合入及本人验收各自沿原流程核对。':
    p.formalRepair?'确认后，同序会记录本范围内的实施与登记测试委托。原核实修复会话取得独立工作树写入责任后才可行动。':
    '确认后，同序会记录这项接收权限并读回原评论。派发前仍会核对候选、角色、费用和原材料。';
  approve.textContent=p.formalScope?'采用这份准确范围':p.formalRepair?'确认正式修复与测试':'确认这项接收权限';
  const rows=p.formalScope?[['范围版本',p.scopeVersion],['目标',p.goals],['不在范围内',p.nonGoals],['需要保留',p.preserve],['验收',p.acceptance],['限制',p.constraints]]:
    [['授权方式',p.formalRepair?'本范围的项目文件委托':p.proposal.kind==='delegate'?'所选分支的有限委托':'一次准确动作'],
     ['适用角色',(p.proposal.roles??[p.proposal.performerRole]).map(role=>({background:'正式审查的后台执行者',receiver:'独立技术接收者',implementer:'正式核实后的实施者'}[role]??role))],
     ['动作',p.formalRepair?'实施与登记测试':'正式审核与独立接收'],
     ['有效期',p.proposal.expiresAt===null?'此项 Issue 结束或本人撤销前':new Date(p.proposal.expiresAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})],
     ['完整固定提议',JSON.stringify(p.proposal,null,2)]];
  if(p.formalRepair)rows.push(['适用范围','本委托随已采用范围生效。当前任务分支仅用于定位，实际写入由原核实修复会话使用独立工作树执行。']);
  for(const [label,value] of [['项目',p.project],['Issue',p.issue],['工作范围',p.scopeId],[p.formalRepair?'当前任务分支':'目标分支',p.target],...rows,
    ['打开时读到的 Issue 正文摘要',p.issueBodySha256],['提议摘要',p.proposalSha256]]){
    const title=document.createElement('h3'),text=document.createElement('pre');title.textContent=label;
    text.textContent=Array.isArray(value)?value.join('\n'):value;view.append(title,text);
  }
  approve.disabled=decline.disabled=j.used;
  status.textContent=decisionStatus[j.decision]??'请核对这次决定的完整范围。';
  return;
}if(p.issueRevision){
  document.querySelector('h1').textContent='核对并发布 Issue 修订';
  document.getElementById('scope-description').textContent='确认后将更新这条 GitHub Issue 并读回正文，随后仍需两家公司复核。';
  approve.textContent='发布这份准确正文';
  for(const [label,value] of [['项目',p.project],['Issue',p.issue],['原正文',p.previousBody],['拟发布正文',p.body]]){
    const title=document.createElement('h3'),text=document.createElement('pre');title.textContent=label;text.textContent=value;view.append(title,text);
  }
  approve.disabled=decline.disabled=j.used;status.textContent=j.used?'本窗口已处理，请返回原工作台查看。':'请核对这次正文修改。';return;
}if(p.apiFee?.needsConfirmation){
  const fee=p.apiFee,a=fee.account;
  const heading=document.createElement('h3'),detail=document.createElement('p');
  heading.textContent='确认按量计费';
  detail.textContent='本项目使用 '+a.provider+' 的 API，费用由服务商按实际用量收取。账号标识 '+a.accountSha256.slice(0,12)+
    '，服务地址 '+a.serviceOrigin+'，完整地址标识 '+a.endpointSha256.slice(0,12)+'。'+
    '这次费用确认只在当前项目的同一份开发委托内复用。账号、地址或委托变更时需要重新确认。委托到期时间为 '+
    new Date(fee.expiresAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})+'（北京时间）。';
  view.append(heading,detail);
}if(p.nativeExecution){
  const mode=document.createElement('p');
  mode.textContent='本次项目执行设置为'+({inherit:'沿用原生配置，权限以实际程序和运行环境为准。',
    'read-only':'只读，原生实施者无法写入项目文件。','workspace-write':'允许在原生程序指定的工作区内写入。'}[p.nativeExecution]);
  view.append(mode);
}if(p.implementationModel){const model=document.createElement('p');model.textContent='实施模型：'+p.implementationModel;view.append(model);}if(p.restartNotice){const notice=document.createElement('p');notice.textContent=p.restartNotice;view.append(notice);}for(const [title,value] of [['项目',p.project],['Issue',p.issue],['本次目标',p.goal],['原话',p.originalGoal],['完成标准',p.acceptance.join(String.fromCharCode(10))],['获准修改',p.projectDevelopment?'授权本项目的实施与测试。当前工作及授权期内从此工作台明确启动的其他 Issue 各用独立工作区。受保护文件与冻结验证定义保持只读。':p.allowedPaths.join(String.fromCharCode(10))],['验证目标',p.validation],['批准账号模式',p.identity],['本次实施／测试许可到期',new Date(p.expiresAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})+'（北京时间）']]){const h=document.createElement('h3'),text=document.createElement('pre');h.textContent=title;text.textContent=value;view.append(h,text);}if(p.readableDefinition){const h=document.createElement('h3'),text=document.createElement('pre');h.textContent='验收定义的只读材料同意';text.textContent=p.readableDefinition.notice+'\nSHA-256: '+p.readableDefinition.sha256+'\n'+p.readableDefinition.script;view.append(h,text);}if(p.projectDevelopment){document.querySelector('h1').textContent='授权本项目并开始这项工作';approve.textContent='授权本项目的实施与测试';}if(p.apiFee?.needsConfirmation&&!j.apiConfirmed){
  const existing=!!p.apiFee.developmentSha256;
  document.querySelector('h1').textContent=existing?'确认本项目的 API 费用':'先确认 API 费用，再核对项目授权';
  document.getElementById('scope-description').textContent=existing?
    '项目已有实施和测试委托。确认按量费用后，将按原委托启动这项工作。':
    '确认费用后仍需单独授权项目开发。仅确认费用不会启动工作。';
  approve.textContent=existing?'确认按量计费并开始本次工作':'确认按量计费，继续核对授权';
  approve.onclick=()=>choose('/approve-api');
}if(p.materialOnly){document.querySelector('h1').textContent='确认原验收定义的只读提供';approve.textContent='同意只读提供，并按原范围修正验证';}approve.disabled=decline.disabled=j.used;status.textContent=j.used?'本窗口已处理，请返回原工作台查看。':'请核对目标和实际范围。';}).catch(()=>{view.textContent='这次确认不可用或已经过期。请回原工作台重新打开，原草案仍保留。';});
async function choose(action){
  if(pending)return;
  pending=true;approve.disabled=decline.disabled=true;status.textContent='正在记录这次明确选择…';
  try{
    const result=await call(action);
    if(result.apiConfirmed){
      document.querySelector('h1').textContent='授权本项目并开始这项工作';
      document.getElementById('scope-description').textContent='已经确认本次费用选择。请核对项目开发委托，未授权前不会开始工作。';
      approve.textContent='授权本项目的实施与测试';
      approve.onclick=()=>choose('/approve');
      status.textContent='请确认是否授予这份项目开发委托。';
      pending=false;approve.disabled=decline.disabled=false;
      return;
    }
    status.textContent=decisionStatus[result.state]??(result.alreadyApproved||result.accepted?decisionStatus.approved:decisionStatus.declined);
  }catch(e){
    status.textContent=e.message==='project_work_execution_preference_changed'?
      '确认期间项目执行设置已改变。这次没有启动，请回工作台重新核对。':
      ['project_work_api_confirmation_changed','project_work_billing_route_changed','project_work_billing_route_unverified'].includes(e.message)?
      '账号、服务地址或委托需要重新核对。请回工作台核对当前条件。':decisionStatus.unresolved;
  }
}
approve.onclick=()=>choose('/approve');decline.onclick=()=>choose('/decline');
