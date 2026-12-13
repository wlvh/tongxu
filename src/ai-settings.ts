import {aiPrograms,additionalPrograms,isAdditionalProgram,type AIProgram} from './ai-programs.js';
import {formalSeatPrompt,sameCompanyCodex} from './formal-peer-policy.js';
import {AsyncLocalStorage} from 'node:async_hooks';
import {DatabaseSync} from 'node:sqlite';
import {mkdir,writeFile} from 'node:fs/promises';
import {isAbsolute,resolve,join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {exactKeys,isAuthorityDigest} from './authority-contract.js';
import {canonical} from './comparison.js';
import {chatId} from './project-chat-contract.js';
import {hash,privateDirectory} from './snapshot.js';
import {discoverAIEntries,inspectAIProvider,requireModelChoice,validateModelChoice,type AIProvider,type AIModelChoice,type AICatalogConfig} from './ai-catalog.js';
import {selectExternalExecutable} from './external-executable.js';
import {externalExecutableFamily} from './external-executable.js';
import type {MessageParticipant} from './message-contract.js';
import {assembleRolePrompt, upstreamRevision} from './role-prompts.js';
import {assertCodingWorkflowControls,firstCodingWorkflowRevision,readCodingWorkflowRevision,readCodingWorkflowUpstream} from './coding-workflow-source.js';
import {compareCodingWorkflow} from './coding-workflow-comparison.js';

export const aiRoles=[
  {id:'secretary',name:'工作秘书',need:'scopedTools',description:'读取项目原报告，或协调用户明确选定的已审定工作'},
  {id:'issue_owner',name:'任务负责人',need:'readonlyMessages',description:'原任务的分析、联系与综合；写入权限另按原任务执行'},
  {id:'implementer',name:'实施者（写代码）',need:'nativeProject',description:'在分配的独立工作树中，使用已选择程序的原生配置实施和测试'},
  {id:'reviewer',name:'独立审核者',need:'controlledReports',description:'独立阅读固定材料并返回审核报告'},
  {id:'formal_peer',name:'正式 PR 第二审核席',need:'formalPeerReports',description:'独立评估改动的影响，使用与第一席不同的审核提示。'},
  {id:'verifier_fact',name:'事实核实与修复',need:'scopedTools',description:'使用原执行器的受限文件、测试及授权修复工具'},
  {id:'verifier_impact',name:'影响核实者',need:'impactReports',description:'分析已核实问题的影响和修正范围'},
  {id:'receiver',name:'独立技术接收者',need:'receptionReports',description:'接收准确候选与材料，返回独立技术判断；不替代正式审核或本人接受'},
  {id:'acceptance',name:'接收与综合',need:'readonlyMessages',description:'解释证据与汇总结果；不替代本人接受'}
] as const;
export type AIRole=typeof aiRoles[number]['id'];
// Discovery can prove the CLI's native interface even when its account
// cannot be matched to a supported charge route for new implementation.
function implementationProblem(provider:AIProvider){
  return provider.tool==='claude'&&provider.authentication==='existing_account'&&provider.capabilities.nativeProject?
    'project_work_billing_route_unverified':undefined;
}
export function modelsForAIRole(provider:AIProvider,role:AIRole){
  if(provider.tool==='agy'&&role!=='formal_peer')return [];
  if(!provider.legacyModels||role==='implementer')return provider.models;
  if(role!=='receiver')return provider.legacyModels;
  // The selected receiver may be called through a stored legacy plan or a
  // native checkout. Require a choice both consumers can use.
  return provider.models.flatMap(model=>{
    const legacy=provider.legacyModels!.find(row=>row.id===model.id);
    if(!legacy||legacy.resolvedId&&model.resolvedId&&legacy.resolvedId!==model.resolvedId)return [];
    return [{...model,efforts:model.efforts.filter(effort=>legacy.efforts.includes(effort))}];
  });
}
const aiRoleUsage:Record<AIRole,{view:string;entry:string;interaction:string}>={
  secretary:{view:'secretary',entry:'右侧工作秘书：输入问题并发送',interaction:'读取所选项目的资料、Issues/PR、原接收及协作报告。普通聊天不启动开发；用户明确选定已审定工作时，只增加固定目标协调工具，实施者仍由原消费者核权限资源。旧任务秘书继续其已固定配置。'},
  issue_owner:{view:'tasks',entry:'任务与报告：选择原任务，再使用已登记的联系或补查入口',interaction:'程序发送该任务的完整材料和前序报告，角色返回完整消息；当前联系角色没有任意文件或命令工具。没有已登记任务时不能仅靠保存设置启动。'},
  implementer:{view:'project-work',entry:'项目工作：准备准确范围并经本人确认后开始',interaction:'新实施请求固定本项目的程序、模型和推理强度。原请求、修正与补充保持原选择。写入、费用和发布按各自的实际授权处理。'},
  reviewer:{view:'retrospective',entry:'判断与复盘：准备并运行已登记的整体复盘；独立再审也由原修复链触发',interaction:'新的独立上下文阅读固定源码和证据并返回判断。该只读审核不持有写入权限，也不把未执行的测试写成本轮实测。'},
  formal_peer:{view:'project-work',entry:'项目工作 → 关联 PR → 正式审核',interaction:'选择 Antigravity CLI 的 Gemini 模型或 Kimi 使用跨公司审核。同一选择适用于新建的正式 Issue、补充要求和本地组合审核。正式 PR 选择 Codex 时，两席同属 OpenAI，各自开启独立会话，标注临时应急。'},
  verifier_fact:{view:'tasks',entry:'任务与报告：在对应 RETURN 的核实与修复入口启动',interaction:'原执行器先开放限定文件读取和测试；写入责任及授权成立后才开放替换文件工具。新候选交独立审核，不自批。'},
  verifier_impact:{view:'tasks',entry:'任务与报告：正式 PR 批次验证或已接入的原局部核实链',interaction:'正式 PR 用固定候选和整批材料独立核影响，可选已检测 Kimi；初次不输入事实结论。完整原文交原事实会话综合；无写入或任意网络工具，局部链沿各自支持范围。'},
  receiver:{view:'tasks',entry:'任务与报告：所选候选的来源补查与独立技术接收',interaction:'新接收可选已检测的 Claude 或 Kimi，固定实际选择和准确材料。已接入原生的接收在独立检出使用所选程序的新会话。实际启动仍需原接收权限、资源及适用费用证据；查回沿原记录。未设置沿用原 Claude。'},
  acceptance:{view:'deliveries',entry:'成果与验收：选择原成果和已登记的验证方案',interaction:'程序装配成果证据，由验收角色解释并返回完整报告；不代替本人接受。这里的选择不修改旧 PR 技术接收器的固定计划。'}
};
export type AISettingChoice=AIModelChoice&{providerId:string};
export type AIRuntimeChoice=AIModelChoice&{tool:AIProgram;executable:string;resolvedModel:string|null;settingsRevision:number;role:AIRole;project:{account:number;repository:number;nodeId:string};catalogObservedAt:string};
export type AISettingsConfig=AICatalogConfig&{disabledMcpServers:string[]};
export type AISettingsScope={account:{id:number};repository:{id:number;nodeId:string;fullName:string}};
export type ProjectExecutionPreference='inherit'|'read-only'|'workspace-write';
export type AIPreferenceSnapshot={revision:number;scope:AISettingsScope;roles:Partial<Record<AIRole,AIRuntimeChoice>>;errors?:Partial<Record<AIRole,string>>;nativeExecution?:ProjectExecutionPreference};
export function projectExecutionPreference(value:unknown):value is ProjectExecutionPreference {
  return value==='inherit'||value==='read-only'||value==='workspace-write';
}
export type WorkflowActivationEvidence={runtimeHead:string;runtimeFilesSha256:string;operation:string;materialSha256:string;testReport:string;
  release?:{repository:string;pr:number;H:string;B:string;target:string;tree:string;merge?:{operation:string;commit:string;targetTip:string};
    actual?:{base:string;tree:string;validationSha256:string;review:'equivalent'|'actual-merge-review'}}};
export type WorkflowActivationProof=WorkflowActivationEvidence&{withCurrent:<T>(commit:()=>T)=>T};
type WorkflowObservation={mode:'first-adoption'|'upstream-main';main:string;firstMerged:boolean;observedAt:string};
const context=new AsyncLocalStorage<AIPreferenceSnapshot>();
export const withAIPreferences=<T>(snapshot:AIPreferenceSnapshot,fn:()=>T):T=>context.run(structuredClone(snapshot),fn);
export const currentAIPreferences=(roles?:AIRole[])=>{const snapshot=context.getStore();if(!snapshot)return null;const copy=structuredClone(snapshot);if(roles){copy.roles=Object.fromEntries(Object.entries(copy.roles).filter(([role])=>roles.includes(role as AIRole)));copy.errors=Object.fromEntries(Object.entries(copy.errors??{}).filter(([role])=>roles.includes(role as AIRole)));}return copy;};
/** Only execution preferences cross an owned worker boundary, never authority,
 * credentials, arbitrary arguments or tools. The original consumer still
 * validates repository, role profile, billing and its frozen operation. */
export function parseAIPreferences(value:unknown):AIPreferenceSnapshot{
  const v=value as AIPreferenceSnapshot;
  if(!v||!exactKeys(v,['revision','scope','roles',...(Object.hasOwn(v,'errors')?['errors']:[]),...(Object.hasOwn(v,'nativeExecution')?['nativeExecution']:[])])||v.nativeExecution!==undefined&&!projectExecutionPreference(v.nativeExecution)||!Number.isSafeInteger(v.revision)||v.revision<0||!v.scope||!exactKeys(v.scope,['account','repository'])||!exactKeys(v.scope.account,['id'])||!exactKeys(v.scope.repository,['id','nodeId','fullName'])||typeof v.scope.repository.fullName!=='string'||!/^[-\w.]+\/[-\w.]+$/.test(v.scope.repository.fullName))throw new Error('ai_worker_preferences_invalid');
  scopeKey(v.scope);if(typeof v.scope.repository.nodeId!=='string'||v.scope.repository.nodeId.length>256)throw new Error('ai_worker_preferences_invalid');
  if(!v.roles||typeof v.roles!=='object'||Array.isArray(v.roles)||Object.keys(v.roles).some(id=>!aiRoles.some(r=>r.id===id)))throw new Error('ai_worker_preferences_invalid');
  for(const [role,c] of Object.entries(v.roles)){
    if(!c||!exactKeys(c,['tool','executable','model','effort','resolvedModel','settingsRevision','role','project','catalogObservedAt'])||c.role!==role||c.settingsRevision!==v.revision||!aiPrograms.includes(c.tool)||!path(c.executable)||!(c.resolvedModel===null||typeof c.resolvedModel==='string')||!Number.isFinite(Date.parse(c.catalogObservedAt))||!exactKeys(c.project,['account','repository','nodeId'])||c.project.account!==v.scope.account.id||c.project.repository!==v.scope.repository.id||c.project.nodeId!==v.scope.repository.nodeId)throw new Error('ai_worker_preferences_invalid');
    validateModelChoice({model:c.model,effort:c.effort});
    if(role==='formal_peer'&&!['codex','kimi','agy'].includes(c.tool)||c.tool==='agy'&&role!=='formal_peer')throw new Error('ai_role_tools_not_supported');
  }
  if(Object.hasOwn(v,'errors')&&(!v.errors||typeof v.errors!=='object'||Array.isArray(v.errors)||Object.keys(v.errors).some(id=>!aiRoles.some(r=>r.id===id))||Object.values(v.errors).some(e=>typeof e!=='string'||!e||e.length>2048||e.includes('\0'))))throw new Error('ai_worker_preferences_invalid');
  return structuredClone(v);
}
export const currentAIChoice=(role:AIRole):AIRuntimeChoice|undefined=>{const c=context.getStore();if(c?.errors?.[role])throw new Error(c.errors[role]);const value=c?.roles[role];return value?structuredClone(value):undefined;};
export function captureRoleAI(roles:AIRole[],repository:string){const selected:Partial<Record<AIRole,AIRuntimeChoice>>={};for(const role of roles){const choice=currentAIChoice(role);if(!choice)continue;if(context.getStore()!.scope.repository.fullName.toLowerCase()!==repository.toLowerCase())throw new Error('ai_settings_outside_project');selected[role]=choice;}return selected;}
export function captureFormalReviewAI(repository:string){
  const selected=captureRoleAI(['reviewer','verifier_fact','formal_peer'],repository);
  const peer=selected.formal_peer??captureRoleAI(['verifier_impact'],repository).verifier_impact;
  const {formal_peer:_,...roles}=selected;
  if(peer)roles.verifier_impact=peer;
  return roles;
}
function supportsFormalPeer(provider:Pick<AIProvider,'tool'|'capabilities'>){
  return provider.tool==='codex'&&provider.capabilities.controlledReports===true||
    provider.tool==='kimi'&&provider.capabilities.impactReports===true||
    provider.tool==='agy'&&provider.capabilities.nativeProject===true;
}
export function selectedProviderOptions(choice:AIRuntimeChoice|undefined,tool:'codex'|'claude',fallback:string){if(!choice)return {executable:fallback};if(choice.tool!==tool)throw new Error('ai_selected_provider_not_supported_by_operation');return {executable:choice.executable,aiModel:{model:choice.model,effort:choice.effort}};}
export function participantWithAI(original:MessageParticipant,repository:string){
  const c=context.getStore(),choice=currentAIChoice(original.role);if(!choice)return {participant:original,selection:null};
  if(c!.scope.repository.fullName.toLowerCase()!==repository.toLowerCase())throw new Error('ai_settings_outside_project');
  const selected=selectExternalExecutable(choice.executable);
  const participant:MessageParticipant={...original,tool:choice.tool,executable:choice.executable,executableSha256:selected.sha256,aiModel:{model:choice.model,effort:choice.effort},...(choice.tool!=='codex'?{disabledMcpServers:[],allowedInstructionSources:[]}:{})};
  return {participant,selection:choice};
}
export function frozenParticipantMatches(original:MessageParticipant,selection:AIRuntimeChoice,actual:MessageParticipant){
  if(!selection||selection.role!==original.role||!aiPrograms.includes(selection.tool)||!path(selection.executable))return false;
  const expected={...original,tool:selection.tool,executable:selection.executable,executableSha256:actual.executableSha256,aiModel:{model:selection.model,effort:selection.effort},...(selection.tool!=='codex'?{disabledMcpServers:[],allowedInstructionSources:[]}:{})};return canonical(actual)===canonical(expected);
}
const path=(s:unknown):s is string=>typeof s==='string'&&isAbsolute(s)&&resolve(s)===s&&!/[\0\r\n]/.test(s);
export function validateAISettingsConfig(c:unknown):asserts c is AISettingsConfig{
  const v=c as AISettingsConfig;if(!exactKeys(v,['root','configured','disabledMcpServers'])||!path(v.root)||!Array.isArray(v.configured)||v.configured.length>16||v.configured.some(e=>!exactKeys(e,['tool','path'])||!aiPrograms.includes(e.tool)||!path(e.path))||!Array.isArray(v.disabledMcpServers)||v.disabledMcpServers.some(s=>typeof s!=='string'||!/^[-\w]+$/.test(s)))throw new Error('ai_settings_configuration_invalid');
}
const scopeKey=(s:AISettingsScope)=>{if(!Number.isSafeInteger(s.account.id)||s.account.id<1||!Number.isSafeInteger(s.repository.id)||s.repository.id<1||!s.repository.nodeId)throw new Error('ai_settings_project_invalid');return canonical([s.account.id,s.repository.id,s.repository.nodeId]);};
/** Settings express a local choice of execution program/model. They never
 * supply tools, filesystem permissions, credentials, billing or merge rights. */
export class AISettings{
  private scanning:Promise<AIProvider[]>|undefined;
  private workflowRequests=new Map<string,{mode:string;result:Promise<unknown>}>();
  private constructor(private config:AISettingsConfig,private db:DatabaseSync,private probe:typeof inspectAIProvider,private secretaryExecutable?:string,private workflowPackage=readCodingWorkflowRevision){}
  static async open(config:AISettingsConfig,probe=inspectAIProvider,secretaryExecutable?:string,workflowPackage=readCodingWorkflowRevision){validateAISettingsConfig(config);await mkdir(config.root,{recursive:true,mode:0o700});await privateDirectory(config.root,false);const file=join(config.root,'settings.sqlite');try{await writeFile(file,'',{flag:'wx',mode:0o600});}catch(e:any){if(e.code!=='EEXIST')throw e;}const db=new DatabaseSync(file);db.exec('PRAGMA busy_timeout=1000; CREATE TABLE IF NOT EXISTS catalogs(id INTEGER PRIMARY KEY AUTOINCREMENT,observed TEXT NOT NULL,body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS preferences(scope TEXT PRIMARY KEY,revision INTEGER NOT NULL,body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS changes(id INTEGER PRIMARY KEY AUTOINCREMENT,scope TEXT NOT NULL,revision INTEGER NOT NULL,body TEXT NOT NULL,at TEXT NOT NULL); CREATE TABLE IF NOT EXISTS workflow_checks(scope TEXT NOT NULL,request TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(scope,request)); CREATE TABLE IF NOT EXISTS workflow_observations(scope TEXT NOT NULL,request TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(scope,request)); CREATE TABLE IF NOT EXISTS workflow_adoption(scope TEXT PRIMARY KEY,body TEXT NOT NULL)');return new AISettings(config,db,probe,secretaryExecutable,workflowPackage);}
  private catalog(){const row=this.db.prepare('SELECT body FROM catalogs ORDER BY id DESC LIMIT 1').get() as {body:string}|undefined;return row?JSON.parse(row.body) as AIProvider[]:[];}
  private prefs(scope:AISettingsScope){
    const row=this.db.prepare('SELECT revision,body FROM preferences WHERE scope=?').get(scopeKey(scope)) as {revision:number;body:string}|undefined;
    const {nativeExecution='inherit',...choices}=JSON.parse(row?.body??'{}') as Partial<Record<AIRole,AISettingChoice>>&{nativeExecution?:ProjectExecutionPreference};
    if(!projectExecutionPreference(nativeExecution))throw new Error('ai_settings_request_invalid');
    return {revision:row?.revision??0,choices,nativeExecution};
  }
  defaultSecretary(){
    if(!this.secretaryExecutable)return null;
    const provider=this.catalog().find(p=>p.tool==='codex'&&externalExecutableFamily(p.path)===externalExecutableFamily(this.secretaryExecutable!));
    return {tool:'codex' as const,path:this.secretaryExecutable,source:'project_secretary_startup' as const,observed:provider?.defaults??null,observedAt:provider?.defaults?provider.observedAt:null,available:provider?.available??false};
  }
  state(scope:AISettingsScope){return {defaults:{secretary:this.defaultSecretary()},roles:aiRoles.map(r=>({...r,...aiRoleUsage[r.id]})),catalog:this.catalog().map(provider=>{
    const {evidence,legacyModels,...p}=provider;
    return {...p,...(implementationProblem(provider)?{implementationProblem:implementationProblem(provider)}:{}),capabilities:{...p.capabilities,formalPeerReports:supportsFormalPeer(p)},
      ...(legacyModels||p.tool==='agy'?{modelsByRole:Object.fromEntries(aiRoles.map(role=>[role.id,modelsForAIRole(provider,role.id)]))}:{})};
  }),...this.prefs(scope),project:scope.repository,scanning:!!this.scanning,modelInputsFromDiscovery:0,appliesTo:'new_unstarted_runs',historicalRunsUnchanged:true};}
  async prompt(role:string,scope?:AISettingsScope){
    if(role==='formal_peer'){
      const revision=scope?this.adoptedWorkflow(scope)?.revision:undefined;
      const assembly=(await this.workflowPackage(revision??firstCodingWorkflowRevision)).prompt('pr_review_impact');
      const selected=scope?this.snapshot(scope).roles.formal_peer:undefined;
      const effectiveSystem=formalSeatPrompt(assembly.system,selected?.tool==='codex'?sameCompanyCodex:undefined,selected?.tool==='agy');
      return {role,assembly:{...assembly,role},effectiveSystem,meaning:'按已保存的第二席设置预览项目工作流的影响审查提示。每次正式审核把实际工作流版本、提示和模型选择保存在该轮原件中。',modelInputs:0};
    }
    if(!aiRoles.some(r=>r.id===role))throw new Error('ai_role_not_found');return {role,assembly:await assembleRolePrompt(role as Exclude<AIRole,'formal_peer'>),meaning:'当前公共边界、角色与固定上游提示全文。每次实际执行还会加入该任务的材料、工具和输出要求，并随原运行保存；此处不是某次历史运行的完整输入。',modelInputs:0};}
  private workflowCheck(scope:AISettingsScope,request?:string){
    const key=scopeKey(scope);
    const result=request
      ?this.db.prepare('SELECT body FROM workflow_checks WHERE scope=? AND request=?').get(key,request)
      :this.db.prepare('SELECT body FROM workflow_checks WHERE scope=? ORDER BY rowid DESC LIMIT 1').get(key);
    return result?JSON.parse(result.body as string):null;
  }
  private pendingWorkflowChecks(scope:AISettingsScope){
    const rows=this.db.prepare(`SELECT o.request,o.body,c.body AS checked FROM workflow_observations o
      LEFT JOIN workflow_checks c ON c.scope=o.scope AND c.request=o.request
      WHERE o.scope=? AND (c.request IS NULL OR
        (json_extract(c.body,'$.packageSha256') IS NULL AND json_extract(c.body,'$.reason')<>'coding_workflow_first_revision_not_merged'))
      ORDER BY o.rowid DESC`).all(scopeKey(scope)) as {request:string;body:string;checked:string|null}[];
    return rows.map(row=>{
      const {mode,main,observedAt}=JSON.parse(row.body) as WorkflowObservation;
      return {requestId:row.request,mode,observedMain:main,observedAt,
        selectedRevision:mode==='first-adoption'?firstCodingWorkflowRevision:main,
        reason:row.checked?JSON.parse(row.checked).reason as string:'coding_workflow_check_incomplete'};
    });
  }
  async checkWorkflow(scope:AISettingsScope,input:unknown,verify:()=>Promise<void>,observe=readCodingWorkflowUpstream){
    const b=input as {requestId:string;mode:string};
    if(!exactKeys(b,['requestId','mode'])||!chatId(b.requestId)||!['first-adoption','upstream-main'].includes(b.mode))throw new Error('coding_workflow_request_invalid');
    const key=canonical([scopeKey(scope),b.requestId]),active=this.workflowRequests.get(key);
    if(active){
      if(active.mode!==b.mode)throw new Error('coding_workflow_request_changed');
      return active.result;
    }
    const result=this.finishWorkflowCheck(scope,b,verify,observe).finally(()=>this.workflowRequests.delete(key));
    this.workflowRequests.set(key,{mode:b.mode,result});
    return result;
  }
  private async finishWorkflowCheck(scope:AISettingsScope,b:{requestId:string;mode:string},verify:()=>Promise<void>,observe:typeof readCodingWorkflowUpstream){
    const current=()=>{
      const saved=this.workflowCheck(scope,b.requestId);
      if(saved&&saved.mode!==b.mode)throw new Error('coding_workflow_request_changed');
      return saved;
    };
    const original=current();
    if(original&&(original.packageSha256&&typeof original.compatible==='boolean'||original.reason==='coding_workflow_first_revision_not_merged'))return original;
    const scopeId=scopeKey(scope);
    const observation=()=>{
      const row=this.db.prepare('SELECT body FROM workflow_observations WHERE scope=? AND request=?').get(scopeId,b.requestId);
      if(!row)return null;
      const value=JSON.parse(row.body as string) as WorkflowObservation;
      if(value.mode!==b.mode)throw new Error('coding_workflow_request_changed');
      return value;
    };
    // A saved check also fixes the observation, including old null-package rows.
    let observed=original?{main:original.observedMain,observedAt:original.observedAt,firstMerged:true}:observation();
    if(!observed){
      const upstream=await observe();
      if(!/^[a-f0-9]{40}$/.test(upstream.main)||typeof upstream.firstMerged!=='boolean')throw new Error('coding_workflow_upstream_invalid');
      this.db.prepare('INSERT OR IGNORE INTO workflow_observations VALUES (?,?,?)').run(scopeId,b.requestId,canonical({...upstream,mode:b.mode,observedAt:new Date().toISOString()}));
      observed=observation()!;
    }
    const selected=b.mode==='first-adoption'?firstCodingWorkflowRevision:observed.main;
    if(original&&original.selectedRevision!==selected)throw new Error('coding_workflow_request_changed');
    let packageSha256:string|null=null,compatible=false,reason:string;
    if(b.mode==='first-adoption'&&!observed.firstMerged)reason='coding_workflow_first_revision_not_merged';
    else try{
      const selectedPackage=await this.workflowPackage(selected),{identity}=selectedPackage;
      if(identity.revision!==selected||!isAuthorityDigest(identity.packageSha256)||original?.packageSha256&&original.packageSha256!==identity.packageSha256)
        throw new Error('coding_workflow_checked_candidate_required');
      packageSha256=identity.packageSha256;
      assertCodingWorkflowControls(selectedPackage);compatible=true;reason='coding_workflow_controls_pending';
    }catch(error){reason=error instanceof Error?error.message:'coding_workflow_source_unavailable';}
    await verify();
    const record={requestId:b.requestId,mode:b.mode,selectedRevision:selected,observedMain:observed.main,
      observedAt:observed.observedAt,packageSha256,compatible,reason,activeRevision:this.workflowRevision(scope),activated:false,modelInputs:0};
    this.db.prepare('INSERT OR IGNORE INTO workflow_checks(scope,request,body) VALUES (?,?,?)').run(scopeKey(scope),b.requestId,canonical(record));
    const saved=current();
    if((!saved.packageSha256||saved.compatible===undefined&&saved.packageSha256===packageSha256)&&packageSha256&&saved.selectedRevision===selected&&saved.observedMain===observed.main&&
       saved.observedAt===observed.observedAt&&saved.reason!=='coding_workflow_first_revision_not_merged'){
      this.db.prepare('UPDATE workflow_checks SET body=? WHERE scope=? AND request=? AND body=?')
        .run(canonical({...saved,packageSha256,compatible,reason,initialCheck:saved}),scopeId,b.requestId,canonical(saved));
    }
    return current();
  }
  private adoptedWorkflow(scope:AISettingsScope){
    const saved=this.db.prepare('SELECT body FROM workflow_adoption WHERE scope=?').get(scopeKey(scope));
    return saved?JSON.parse(saved.body as string):null;
  }
  workflowRevision(scope:AISettingsScope){return (this.adoptedWorkflow(scope)?.revision??upstreamRevision) as string;}
  async activateWorkflow(scope:AISettingsScope,input:unknown,verify:()=>Promise<void>,
    proof:(revision:string,packageSha256:string)=>Promise<WorkflowActivationProof|null>){
    const b=input as {checkRequestId:string;revision:string};
    if(!exactKeys(b,['checkRequestId','revision'])||!chatId(b.checkRequestId)||typeof b.revision!=='string'||!/^[a-f0-9]{40}$/.test(b.revision))
      throw new Error('coding_workflow_request_invalid');
    const check=this.workflowCheck(scope,b.checkRequestId);
    if(!check||check.selectedRevision!==b.revision||!check.packageSha256)throw new Error('coding_workflow_checked_candidate_required');
    const selected=await this.workflowPackage(b.revision),{identity}=selected;
    if(identity.revision!==b.revision||check.packageSha256!==identity.packageSha256)
      throw new Error('coding_workflow_checked_candidate_required');
    const original=this.adoptedWorkflow(scope);
    if(original?.revision===b.revision&&original.packageSha256===identity.packageSha256)return original;
    assertCodingWorkflowControls(selected);
    const priorRevision=original?.revision??upstreamRevision;
    if(check.activeRevision!==priorRevision||
       (priorRevision===upstreamRevision?(check.mode!=='first-adoption'||b.revision!==firstCodingWorkflowRevision):check.mode!=='upstream-main'))
      throw new Error('coding_workflow_checked_candidate_required');
    await verify();
    const observed=await proof(b.revision,identity.packageSha256);
    if(!observed||typeof observed.withCurrent!=='function')throw new Error('coding_workflow_activation_evidence_required');
    const {withCurrent,...evidence}=observed;
    if(!/^[a-f0-9]{40}$/.test(evidence.runtimeHead)||!/^[a-f0-9]{64}$/.test(evidence.runtimeFilesSha256)||!chatId(evidence.operation)||
       !/^[a-f0-9]{64}$/.test(evidence.materialSha256)||typeof evidence.testReport!=='string'||!evidence.testReport)
      throw new Error('coding_workflow_activation_evidence_required');
    await verify();
    const refreshedPackage=await this.workflowPackage(b.revision),refreshed=refreshedPackage.identity;
    if(refreshed.revision!==b.revision||refreshed.packageSha256!==identity.packageSha256)
      throw new Error('coding_workflow_checked_candidate_required');
    assertCodingWorkflowControls(refreshedPackage);
    const adoption={revision:b.revision,previousRevision:priorRevision,packageSha256:identity.packageSha256,
      checkRequestId:b.checkRequestId,evidence,activatedAt:new Date().toISOString()};
    const key=scopeKey(scope);
    return withCurrent(()=>{
      this.db.exec('BEGIN IMMEDIATE');
      try{
        const current=this.adoptedWorkflow(scope);
        if(current?.revision===b.revision&&current.packageSha256===identity.packageSha256){this.db.exec('COMMIT');return current;}
        if(canonical(current)!==canonical(original))throw new Error('coding_workflow_checked_candidate_required');
        this.db.exec('CREATE TABLE IF NOT EXISTS workflow_adoption_history(scope TEXT NOT NULL,request TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(scope,request))');
        if(current)this.db.prepare('INSERT OR IGNORE INTO workflow_adoption_history VALUES (?,?,?)').run(key,current.checkRequestId,canonical(current));
        this.db.prepare('INSERT INTO workflow_adoption VALUES (?,?) ON CONFLICT(scope) DO UPDATE SET body=excluded.body').run(key,canonical(adoption));
        this.db.exec('COMMIT');
        return adoption;
      }catch(error){this.db.exec('ROLLBACK');throw error;}
    });
  }
  async workflow(use?: string,scope?:AISettingsScope,proof?:(revision:string,packageSha256:string)=>Promise<WorkflowActivationEvidence|null>,request?:string) {
    if(request!==undefined&&(!scope||!chatId(request)))throw new Error('coding_workflow_request_invalid');
    const adopted=scope?this.adoptedWorkflow(scope):null;
    const check=scope?this.workflowCheck(scope,request):null,pendingChecks=scope?this.pendingWorkflowChecks(scope):[];
    const pending=request?pendingChecks.find(row=>row.requestId===request):undefined;
    if(request&&!check&&!pending)throw new Error('coding_workflow_request_invalid');
    const activeRevision=adopted?.revision??upstreamRevision;
    const selected=check?.selectedRevision||(pending?pending.selectedRevision:adopted?.revision??firstCodingWorkflowRevision);
    const state={activeRevision,status:adopted?'active':'controls_pending',
      ...(adopted?{adopted}:{}),...(scope?{check,pendingChecks}:{}),modelInputs:0};
    type Side='active'|'candidate';
    const unavailable=(side:Side,reason:string)=>({status:'unavailable' as const,side,reason});
    const errorReason=(error:unknown)=>error instanceof Error?error.message:'coding_workflow_source_unavailable';
    const load=async(revision:string,digest?:string)=>{
      const pkg=await this.workflowPackage(revision);
      if(pkg.identity.revision!==revision||(digest&&pkg.identity.packageSha256!==digest))
        throw new Error('coding_workflow_source_digest_mismatch');
      return pkg;
    };
    if(pending||check?.packageSha256===null)return {...state,candidate:null,assembly:undefined,
      comparison:unavailable('candidate',pending?.reason??check.reason)};
    let loaded;
    try{loaded=await load(selected,check?.packageSha256??adopted?.packageSha256);}
    catch(error){
      if(!check&&!pendingChecks.length)throw error;
      return {...state,candidate:null,assembly:undefined,comparison:unavailable('candidate',errorReason(error))};
    }
    const {prompt,source:_,entrypointSource:__,...source}=loaded;
    const identity=source.identity;
    let comparison;
    if(check&&use==='engineering_owner'){
      try{
        const active=adopted?(activeRevision===selected&&adopted.packageSha256===identity.packageSha256?
          loaded:await load(activeRevision,adopted.packageSha256)):null;
        comparison=await compareCodingWorkflow(active,loaded);
      }catch(error){comparison=unavailable('active',errorReason(error));}
    }
    let compatibility:{ready:boolean;reason?:string};
    try{assertCodingWorkflowControls(loaded);compatibility={ready:true};}
    catch(error){compatibility={ready:false,reason:errorReason(error)};}
    const canAdopt=compatibility.ready&&check?.compatible!==false&&check?.selectedRevision===identity.revision&&check.packageSha256===identity.packageSha256&&
      check.activeRevision===activeRevision&&identity.revision!==activeRevision&&
      (adopted?check.mode==='upstream-main':check.mode==='first-adoption'&&identity.revision===firstCodingWorkflowRevision);
    const installationEvidence=canAdopt&&proof?await proof(identity.revision,identity.packageSha256).catch(()=>null):null;
    return {...state,candidate:source,compatibility,...(use?{assembly:prompt(use)}:{}),...(comparison?{comparison}:{}),...(canAdopt&&proof?{installationEvidence}:{})};
  }
  async scan(scope:AISettingsScope){if(!this.scanning){this.scanning=(async()=>{const entries=await discoverAIEntries(this.config.configured),out:AIProvider[]=[];for(const entry of entries){const directory=join(this.config.root,'discovery',randomUUID());await mkdir(join(this.config.root,'discovery'),{recursive:true,mode:0o700});out.push(await this.probe(entry.tool,entry.path,directory,this.config.disabledMcpServers));}for(const tool of additionalPrograms)if(!entries.some(e=>e.tool===tool))out.push({id:'missing-'+tool,tool,path:'',installed:false,version:null,available:false,reason:'ai_program_not_installed',authentication:'unknown',models:[],observedAt:new Date().toISOString(),capabilities:{readonlyMessages:false,scopedTools:false,ownedControl:false,controlledReports:false,impactReports:false},evidence:''});this.db.prepare('INSERT INTO catalogs(observed,body) VALUES (?,?)').run(new Date().toISOString(),canonical(out));return out;})().finally(()=>{this.scanning=undefined;});}await this.scanning;return this.state(scope);}
  async change(scope:AISettingsScope,body:unknown){
    const b=body as any;if(!exactKeys(b,['revision','role','choice'])||!Number.isSafeInteger(b.revision)||b.revision<0||!aiRoles.some(r=>r.id===b.role)||!(b.choice===null||exactKeys(b.choice,['providerId','model','effort'])&&typeof b.choice.providerId==='string'))throw new Error('ai_settings_request_invalid');
    if(b.choice!==null)this.resolveChoice(scope,b.role,b.choice,b.revision+1);
    this.db.exec('BEGIN IMMEDIATE');try{const old=this.prefs(scope);if(old.revision!==b.revision)throw new Error('ai_settings_revision_changed');const choices={...old.choices};if(b.choice===null)delete choices[b.role as AIRole];else choices[b.role as AIRole]=b.choice;const revision=old.revision+1;
      this.writePreferences(scope,revision,choices,old.nativeExecution,{role:b.role,choice:b.choice});this.db.exec('COMMIT');
    }catch(e){this.db.exec('ROLLBACK');throw e;}return this.state(scope);
  }
  changeNativeExecution(scope:AISettingsScope, body:unknown) {
    const change=body as {revision:number;mode:ProjectExecutionPreference};
    if(!exactKeys(change,['revision','mode'])||!Number.isSafeInteger(change.revision)||change.revision<0||!projectExecutionPreference(change.mode))
      throw new Error('ai_settings_request_invalid');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const old=this.prefs(scope);
      if(old.revision!==change.revision)throw new Error('ai_settings_revision_changed');
      if(old.nativeExecution!==change.mode)this.writePreferences(scope,old.revision+1,old.choices,change.mode,{nativeExecution:change.mode});
      this.db.exec('COMMIT');
    } catch(error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    return this.state(scope);
  }
  private writePreferences(scope:AISettingsScope,revision:number,choices:Partial<Record<AIRole,AISettingChoice>>,nativeExecution:ProjectExecutionPreference,change:unknown){
    const body=nativeExecution==='inherit'?choices:{...choices,nativeExecution};
    this.db.prepare('INSERT INTO preferences VALUES (?,?,?) ON CONFLICT(scope) DO UPDATE SET revision=excluded.revision,body=excluded.body').run(scopeKey(scope),revision,canonical(body));
    this.db.prepare('INSERT INTO changes(scope,revision,body,at) VALUES (?,?,?,?)').run(scopeKey(scope),revision,canonical(change),new Date().toISOString());
  }
  private resolveChoice(scope:AISettingsScope,role:AIRole,choice:AISettingChoice,revision:number):AIRuntimeChoice{
    const provider=this.catalog().find(p=>p.id===choice.providerId);if(!provider?.available)throw new Error('ai_selected_provider_unavailable');
    if(role==='implementer'&&implementationProblem(provider))throw new Error(implementationProblem(provider));
    if(provider.tool==='agy'&&role!=='formal_peer')throw new Error('ai_role_tools_not_supported');const need=aiRoles.find(r=>r.id===role)!.need;if(!(need==='formalPeerReports'?supportsFormalPeer(provider):provider.capabilities[need]||need==='nativeProject'&&provider.tool==='codex'&&provider.capabilities.scopedTools))throw new Error('ai_role_tools_not_supported');const model=requireModelChoice(modelsForAIRole(provider,role),{model:choice.model,effort:choice.effort});return {tool:provider.tool,executable:provider.path,model:choice.model,effort:choice.effort,resolvedModel:model.resolvedId,settingsRevision:revision,role,project:{account:scope.account.id,repository:scope.repository.id,nodeId:scope.repository.nodeId},catalogObservedAt:provider.observedAt};
  }
  snapshot(scope:AISettingsScope):AIPreferenceSnapshot{const p=this.prefs(scope),roles:AIPreferenceSnapshot['roles']={},errors:AIPreferenceSnapshot['errors']={};for(const [role,choice] of Object.entries(p.choices))try{roles[role as AIRole]=this.resolveChoice(scope,role as AIRole,choice,p.revision);}catch(e){errors[role as AIRole]=e instanceof Error?e.message:'ai_selected_provider_unavailable';}return {revision:p.revision,scope:structuredClone(scope),roles,errors,...(p.nativeExecution!=='inherit'?{nativeExecution:p.nativeExecution}:{})};}
  async close(){await this.scanning?.catch(()=>{});await Promise.allSettled([...this.workflowRequests.values()].map(r=>r.result));this.db.close();}
}
