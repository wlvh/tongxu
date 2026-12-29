import {implementationFileBytes} from './implementation-capture.js';
import {mkdir,readdir,writeFile} from 'node:fs/promises';
import {readFileSync,readdirSync,lstatSync,realpathSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {canonical} from './comparison.js';
import {exactKeys} from './authority-contract.js';
import {hash,privateDirectory} from './snapshot.js';
import {regular,exists,processState,treeHash,git,ownedProcessGroupEnded,projectFilePath,indexedFileStat,orderedProjectTree,type Tree} from './repair-workspace.js';
import {assertFixedWorkspaceSnapshot} from './implementation-validation.js';
import {assertRejectedEditInventory,rejectedEditKind} from './implementation-rejected-edit.js';
import {assertRetainedReadonlyTests,endedNativeTimeout,hostFailureCheckKind,isRestartableHostFailure} from './implementation-readonly-failure.js';
import {executable,LiveProcess,checkCapture} from './live-process.js';
import {codexDiscoveryArgs} from './ai-catalog.js';
import {checkConfig,codexAccountGeneration,codexApiAccount,recordedCodexApiAccount,codexSubscriptionProvider} from './live-codex.js';
import {assertExternalExecutable,capturedExternalExecutable} from './external-executable.js';
import {assertWorkEnvironmentEnded} from './project-work-environment.js';
import type {DockerConfig} from './docker-sandbox.js';
import {DatabaseSync} from 'node:sqlite';
import type {RepairConfig} from './repair.js';
import type {AIRuntimeChoice} from './ai-settings.js';
import {ExtraCliSession} from './additional-cli.js';
import {isAdditionalProgram} from './ai-programs.js';
import {modelChoice} from './ai-execution.js';
import {confirmedNativeClaudeSubscription,nativeClaudeProjectIdentity} from './live-claude-project.js';
export const workCurrentCheckBytes=32*1024*1024;
export type CurrentCheckRef={path:string;sha256:string};
type Row=Record<string,any>;
const read=(path:string)=>{const s=lstatSync(path);if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||s.size>implementationFileBytes(path,workCurrentCheckBytes)||realpathSync(path)!==path)throw new Error('project_work_current_check_changed');return readFileSync(path);};
const frames=(path:string)=>read(path).toString().trim().split('\n').filter(Boolean).map(x=>JSON.parse(x));
function predecessor(value:Row,live:boolean){
 const p=value.binding.predecessor;if(!p)return;const q=new DatabaseSync(join(p.store,'queue.sqlite'),{readOnly:true});
 try{
  const key='issue-implementation:'+hash(canonical([p.source,p.requestId])),events=q.prepare('SELECT kind,data FROM events WHERE object=? ORDER BY id').all(key).map((x:any)=>({kind:x.kind,data:JSON.parse(x.data).value}));
  const registered=events.find(x=>x.kind==='issue_implementation_registered')?.data,fixed=events.find(x=>x.kind==='issue_implementation_prepared')?.data,terminal=events.find(x=>x.kind==='issue_implementation_terminal')?.data;
  const blob=(sha:string)=>{const r=q.prepare('SELECT bytes FROM blobs WHERE hash=?').get(sha) as Row|undefined,b=r&&Buffer.from(r.bytes);if(!b||hash(b)!==sha)throw new Error('project_work_restart_predecessor_changed');return JSON.parse(b.toString());};
  if(registered?.requestSha256!==p.requestSha256||fixed?.plan.sha256!==p.planSha256||fixed?.operation!==p.operation||!terminal||events.some(x=>['issue_implementation_stopped','issue_implementation_validation_correction'].includes(x.kind)))throw new Error('project_work_restart_predecessor_changed');
  const request=blob(registered.requestSha256),result=blob(terminal.resultSha256),auth=[...Object.values(fixed.plan.authorization),request.adoptedScope.adoption];
  const rounds=request.workspaceRequest.authorization.maxRepairRounds;
  const eligible=p.resumeNative===true?p.project&&result.failureKind===endedNativeTimeout&&!request.retainedNative&&[0,1].includes(rounds):rounds===1;
  if(!eligible||result.status!=='failed'||result.H1!==null||result.failureClosure?.failureSha256!==p.failureSha256||fixed.plan.resourceRequests.length||q.prepare('SELECT 1 FROM claims WHERE operation=?').get(p.operation)||q.prepare("SELECT 1 FROM meta WHERE key LIKE 'resource-ledger:%'").get()||q.prepare("SELECT 1 FROM controls WHERE scope=? AND kind IN ('implementation','investment') AND stopped=1").get(blob(request.adoptedScope.adoption).proposal.scopeId))throw new Error('project_work_restart_predecessor_changed');
  if(p.project){
    const native=result.failureKind===endedNativeTimeout,edit=result.failureKind===rejectedEditKind;
    const proof=events.findLast(x=>x.kind==='issue_implementation_'+hostFailureCheckKind(result.failureKind)+'_failure_recorded')?.data;
    if(p.store!==p.project.store||request.workspaceRequest.projectFiles!==true||p.project.adoption!==request.adoptedScope.adoption||
       p.project.delegation!==fixed.plan.authorization.implement||p.project.delegation!==fixed.plan.authorization.test||
       !isRestartableHostFailure(result.failureKind)||p.failureKind!==result.failureKind||proof?.record.failureKind!==result.failureKind||result.H0!==value.binding.H||(native?!request.nativeExecution:!proof?.record.projectFiles)||
       proof.proofSha256!==result.proofSha256||hash(canonical({record:proof.record,observation:proof.observation}))!==result.proofSha256||
       hash(canonical(proof.record))!==p.failureSha256||proof.record.operationRoot!==fixed.plan.operationRoot||
       // The frozen failure digest binds the entire inventory, including
       // every test checkout. Re-read its originals even for compact checks.
       Object.entries(proof.record.files).some(([path,sha])=>
         (native&&!Object.hasOwn(value.files,path)?hash(read(path)):value.files[path])!==sha))throw new Error('project_work_restart_predecessor_changed');
    if(edit){
      const record=proof.record;
      assertRejectedEditInventory(record.operationRoot,record.editInventory.helpers,record.editInventory.modelSelection,true);
      if(readdirSync(join(record.operationRoot,'calls')).some(name=>!Object.hasOwn(record.files,join(record.operationRoot,'calls',name))))throw new Error('project_work_restart_predecessor_changed');
    }
    const initial=JSON.parse(read(join(fixed.plan.operationRoot,'initial-tree.json')).toString()) as Tree;
    if(treeHash(initial)!==proof.record.initialTreeSha256)throw new Error('project_work_restart_predecessor_changed');
    if(native){
      const {nativeProcessPid,historyProcessPid,changed,treeSha256}=proof.record;
      if(live&&(!ownedProcessGroupEnded(nativeProcessPid)||!ownedProcessGroupEnded(historyProcessPid))||
         !Array.isArray(changed)||changed.some(p=>!projectFilePath(p)))throw new Error('project_work_restart_predecessor_changed');
      const retained={...initial};
      for(const path of changed){
        const file=join(fixed.plan.workspace,path),stat=indexedFileStat(file);
        if(!stat){delete retained[path];continue;}
        const bytes=read(file);
        retained[path]={sha256:hash(bytes),bytes:bytes.length,text:new TextDecoder('utf8',{fatal:true}).decode(bytes),executable:stat.mode&0o111};
      }
      const current=orderedProjectTree(retained);
      if(treeHash(current)!==treeSha256||result.retainedTreeSha256!==treeSha256)throw new Error('project_work_restart_predecessor_changed');
      assertFixedWorkspaceSnapshot(fixed.plan.workspace,result.H0,current,proof.observation.indexSha256,null,true);
    }else{
      assertRetainedReadonlyTests(proof.record);
      assertFixedWorkspaceSnapshot(fixed.plan.workspace,result.H0,initial,proof.observation.indexSha256,null);
    }
  }
  for(const row of q.prepare("SELECT data FROM events WHERE kind='authority_revoked'").all() as Row[])if(auth.includes(JSON.parse(row.data).decision))throw new Error('owner_decision_revoked');
 }finally{q.close();}
}
export function boundedConfigWarning(notification:Row){
 const stamped=Object.hasOwn(notification,'emittedAtMs'),params=notification.params;
 const boundedText=(value:unknown)=>typeof value==='string'&&Buffer.byteLength(value)<=4096;
 return exactKeys(notification,stamped?['method','params','emittedAtMs']:['method','params'])&&
  (!stamped||Number.isSafeInteger(notification.emittedAtMs)&&notification.emittedAtMs>=0)&&
  exactKeys(params,['summary','details'])&&boundedText(params.summary)&&(params.details===null||boundedText(params.details));
}
// Native discovery may notify all clients of a skill-list change even
// during account/read. It supplies no account data and must not be an RPC.
function skillListNotification(frame:Row){
 const stamped=Object.hasOwn(frame,'emittedAtMs');
 return exactKeys(frame,stamped?['method','params','emittedAtMs']:['method','params'])&&
   (!stamped||Number.isSafeInteger(frame.emittedAtMs)&&frame.emittedAtMs>=0)&&exactKeys(frame.params,[]);
}
function metadata(directory:string,live=true,choice?:AIRuntimeChoice){
 if(choice?.tool==='claude'){
  const identity=JSON.parse(read(join(directory,'executable.json')).toString()),auth=JSON.parse(read(join(directory,'auth-route.json')).toString());
  if(identity.executable!==choice.executable||!capturedExternalExecutable(identity.externalSelection,choice.executable)||
     !identity.supportsNativeProject||!confirmedNativeClaudeSubscription(auth)||!Number.isFinite(Date.parse(auth.observedAt)))
    throw new Error('project_work_billing_metadata_invalid');
  if(live)assertExternalExecutable(identity.externalSelection);
  return {observedAt:auth.observedAt as string,identity,accountRoute:'subscription' as const};
 }
 if(choice&&isAdditionalProgram(choice.tool)){
  const native=join(directory,'native'),json=(name:string)=>JSON.parse(read(join(native,name)).toString());
  const identity=json('executable.json'),launch=json('launch.json'),profile=json('profile.json'),process=json('process.json');
  const sent=frames(join(native,'stdin.ndjson')),received=frames(join(native,'stdout.ndjson')),status=json('capture-status.json'),exit=json('exit.json');
  const methods=['initialize','session/new','session/set_model','session/set_config_option','session/close'];
  const selection=json('selection.json');
  if(identity.path!==choice.executable||!capturedExternalExecutable(identity.externalSelection,choice.executable)||
     canonical(launch.executableSelection)!==canonical(identity.externalSelection)||launch.cwd!==join(directory,'workspace')||
     profile.tool!==choice.tool||profile.auth!==((choice.tool==='gemini'||choice.tool==='opencode')?'existing_account':'subscription')||
     canonical(profile.files)!=='{}'||
     canonical(selection.requested)!==canonical(modelChoice(choice))||!selection.modelSelectionAcknowledged||
     sent.some(s=>!methods.includes(s.method))||sent[0]?.method!=='initialize'||sent[1]?.method!=='session/new'||
     !sent.some(s=>['session/set_model','session/set_config_option'].includes(s.method))||
     !sent.every(s=>received.filter(r=>!r.method&&r.id===s.id&&!r.error).length===1)||
     exit.code!==0||exit.signal!==null||live&&!ownedProcessGroupEnded(process.pid)||!Number.isFinite(Date.parse(exit.at))||
     status.status!=='complete'||status.failure!==null)
    throw new Error('project_work_billing_metadata_invalid');
  for(const name of ['stdin.ndjson','stdout.ndjson','stderr.txt'])if(hash(read(join(native,name)))!==status.files?.[name])throw new Error('project_work_current_check_changed');
  if(live)assertExternalExecutable(identity.externalSelection);
  return {observedAt:exit.at as string,identity,accountRoute:profile.auth as 'subscription'|'existing_account'};
 }
 const sent=frames(join(directory,'stdin.ndjson')),received=frames(join(directory,'stdout.ndjson')),methods=['initialize','initialized','account/read','config/read'];
 const replies=sent.filter(x=>x.id!==undefined).map(s=>{const r=received.filter(x=>x.id===s.id&&!x.method);if(r.length!==1||r[0].error||!r[0].result)throw new Error('project_work_billing_metadata_invalid');return r[0].result;});
 if(received.some(x=>Object.hasOwn(x,'method')&&(x.method==='configWarning'?!boundedConfigWarning(x):
  x.method==='skills/changed'?!skillListNotification(x):
  !['account/updated','account/rateLimits/updated','remoteControl/status/changed'].includes(x.method))))throw new Error('project_work_billing_metadata_invalid');
 const status=JSON.parse(read(join(directory,'capture-status.json')).toString()),exit=JSON.parse(read(join(directory,'exit.json')).toString()),launch=JSON.parse(read(join(directory,'launch.json')).toString());
 const config=replies[2]?.config;
 const receipt=join(directory,'api-account.json');
 const saved=existsSync(receipt)?JSON.parse(read(receipt).toString()):undefined;
 const apiAccount=recordedCodexApiAccount(replies[1],config,saved);
 if(live&&!apiAccount&&['OPENAI_API_KEY','CODEX_API_KEY','OPENAI_BASE_URL'].some(k=>process.env[k]))
   throw new Error('project_work_billing_route_changed');
 if(live&&apiAccount&&(!saved?.accountSha256||
    canonical(codexApiAccount(replies[1],config,codexAccountGeneration()))!==canonical(saved)))
   throw new Error('project_work_billing_route_changed');
 if(canonical(sent.map(x=>x.method))!==canonical(apiAccount?methods:[...methods,'account/rateLimits/read']))
   throw new Error('project_work_billing_metadata_invalid');
 if(!apiAccount&&(replies[1]?.account?.type!=='chatgpt'||replies[3]?.ordinaryUsageAllowed!==true))throw new Error('ordinary_usage_unavailable');
 if(canonical(launch.args)===canonical(codexDiscoveryArgs())){
  if(!apiAccount&&!codexSubscriptionProvider(config,config?.model_provider))throw new Error('project_work_billing_route_unverified');
 }else checkConfig(config);
 if(status.status!=='complete'||status.failure!==null||exit.code!==0||exit.signal!==null||!Number.isFinite(Date.parse(exit.at))||Date.parse(exit.at)<Date.parse(launch.startedAt))throw new Error('project_work_billing_metadata_invalid');
 for(const name of ['stdin.ndjson','stdout.ndjson','stderr.txt'])if(hash(read(join(directory,name)))!==status.files?.[name])throw new Error('project_work_current_check_changed');
 const identity=JSON.parse(read(join(directory,'executable.json')).toString());
 if((choice?.tool==='codex'&&identity.path!==choice.executable)||launch.command!==identity.path||
    !capturedExternalExecutable(identity.externalSelection,identity.path)||
    canonical(launch.executableSelection)!==canonical(identity.externalSelection))throw new Error('project_work_billing_metadata_invalid');
 if(live)assertExternalExecutable(identity.externalSelection);
 return {observedAt:exit.at as string,identity,...(apiAccount?{accountRoute:'existing_account' as const,apiAccount}:{accountRoute:'subscription' as const})};
}
/** Explicit recheck may replace only a positively ended read-only attempt. */
export async function assertCurrentAttemptEnded(directory:string,verification:DockerConfig){
 const native=join(directory,'billing');if(await exists(join(native,'launch.json'))){
  if(!await exists(join(native,'process.json'))||processState(JSON.parse((await regular(join(native,'process.json'))).toString()).pid)!=='ended')throw new Error('project_work_current_check_incomplete');
  const methods=frames(join(native,'stdin.ndjson')).map(x=>x.method);if(methods.some(x=>!['initialize','initialized','account/read','config/read','account/rateLimits/read'].includes(x)))throw new Error('project_work_current_check_incomplete');
 }
 const acp=join(native,'native');
 if(await exists(join(acp,'launch.json'))){
  if(!await exists(join(acp,'process.json'))||!ownedProcessGroupEnded(JSON.parse((await regular(join(acp,'process.json'))).toString()).pid)||
     frames(join(acp,'stdin.ndjson')).some(x=>x.method==='session/prompt'))
    throw new Error('project_work_current_check_incomplete');
 }
 if(await exists(join(directory,'environment')))await assertWorkEnvironmentEnded(join(directory,'environment'),verification);
}
/** Official metadata only. No thread, prompt, turn or project execution. */
export async function captureWorkBilling(config:RepairConfig,directory:string,check:()=>void,choice?:AIRuntimeChoice){
 if(choice?.tool==='claude'){
  if(await exists(directory)){const prior=metadata(directory,true,choice);check();return prior;}
  await privateDirectory(directory,true);check();
  await nativeClaudeProjectIdentity(choice.executable,directory,directory);
  check();return metadata(directory,true,choice);
 }
 if(choice&&isAdditionalProgram(choice.tool)){
  if(await exists(directory)){const prior=metadata(directory,true,choice);check();return prior;}
  await privateDirectory(directory,true);
  const cwd=join(directory,'workspace');
  await mkdir(cwd,{mode:0o700});await git(cwd,['init','--quiet']);check();
  const session=await ExtraCliSession.open(choice.tool,choice.executable,join(directory,'native'),'',config.executionKind==='fixture',false,check,cwd);
  try{await session.select(modelChoice(choice));}
  finally{await session.close();}
  check();return metadata(directory,true,choice);
 }
 const environmentOverride=['OPENAI_API_KEY','CODEX_API_KEY','OPENAI_BASE_URL'].some(key=>process.env[key]);

 const selectedExecutable=choice?.tool==='codex'?choice.executable:config.codexExecutable;
 if(await exists(directory)){const prior=metadata(directory,true,choice);if(prior.identity.path!==selectedExecutable)throw new Error('project_work_billing_metadata_invalid');check();return prior;}
 await privateDirectory(directory,true);const identity=await executable(selectedExecutable,{tool:'codex',profile:'native-project',methods:['initialize','account/read','config/read','account/rateLimits/read']},config.executionKind??'native_capture');
 await writeFile(join(directory,'executable.json'),canonical(identity),{flag:'wx',mode:0o600});const cwd=join(directory,'workspace');await mkdir(cwd,{mode:0o700});check();
 const generation=codexAccountGeneration();
 const rpc=new LiveProcess(directory,selectedExecutable,codexDiscoveryArgs(),cwd,process.env,undefined,identity.externalSelection);
 try{await rpc.request('initialize',{clientInfo:{name:'tongxu-project-work-current-billing',version:'0.1.0'},capabilities:{experimentalApi:true}});rpc.send({method:'initialized',params:{}});
  const account=await rpc.request('account/read',{refreshToken:false}),configured=await rpc.request('config/read',{includeLayers:false,cwd});
  const apiAccount=codexApiAccount(account,configured.config,generation);
  if(apiAccount)await writeFile(join(directory,'api-account.json'),canonical(apiAccount),{flag:'wx',mode:0o600});
  if(environmentOverride&&!apiAccount)throw new Error('api_billing_override_present');
  if(!apiAccount)await rpc.request('account/rateLimits/read',{});
 }finally{await rpc.close();}
 await checkCapture(directory);check();return metadata(directory,true,choice);
}
/** Seal current observations, keeping every historical source untouched. */
export async function sealWorkCurrent(path:string,binding:Row,observedAt:string,duration:number,directories:string[],extraFiles:string[]=[]){
 const files:Record<string,string>={};let bytes=0;
 const seal=async(path:string)=>{if(files[path])return;const b=await regular(path,implementationFileBytes(path,32*1024*1024));if((bytes+=b.length)>256*1024*1024||Object.keys(files).length>=4096)throw new Error('project_work_current_check_limit');files[path]=hash(b);};
 const walk=async(directory:string)=>{for(const e of await readdir(directory,{withFileTypes:true})){const p=join(directory,e.name);if(e.isSymbolicLink())throw new Error('project_work_current_check_changed');if(e.isDirectory())await walk(p);else await seal(p);}};
 for(const directory of directories)await walk(directory);
 for(const path of extraFiles)await seal(path);
 const value={schemaVersion:1,kind:'tongxu-project-work-current-check',binding,observedAt,expiresAt:new Date(Date.parse(observedAt)+duration).toISOString(),duration,files};
 const raw=canonical(value);if(Buffer.byteLength(raw)>workCurrentCheckBytes)throw new Error('project_work_current_check_limit');
 await writeFile(path,raw,{flag:'wx',mode:0o600});const ref={path,sha256:hash(raw)};assertWorkCurrent(ref,binding);return ref;
}
/** Synchronous last-effect guard; freshness never slides on reentry. */
export function assertWorkCurrent(ref:CurrentCheckRef,binding?:Row,historical=false){
 const raw=read(ref.path);if(hash(raw)!==ref.sha256)throw new Error('project_work_current_check_changed');const value=JSON.parse(raw.toString());
 if(value.schemaVersion!==1||value.kind!=='tongxu-project-work-current-check'||binding&&canonical(value.binding)!==canonical(binding)||!Number.isSafeInteger(value.duration)||value.duration<1000||value.duration>86400000||!Number.isFinite(Date.parse(value.observedAt))||Date.parse(value.observedAt)>Date.now()+60000||Date.parse(value.expiresAt)!==Date.parse(value.observedAt)+value.duration||!historical&&Date.parse(value.expiresAt)<=Date.now())throw new Error('project_work_current_check_expired');
 for(const [path,sha] of Object.entries(value.files) as Array<[string,string]>)if(hash(read(path))!==sha)throw new Error('project_work_current_check_changed');
 if(value.binding.queueDirectory&&existsSync(join(value.binding.queueDirectory,'queue.sqlite'))){const q=new DatabaseSync(join(value.binding.queueDirectory,'queue.sqlite'),{readOnly:true});try{if(q.prepare("SELECT 1 FROM meta WHERE key LIKE 'resource-ledger:%'").get())throw new Error('implementation_validation_empty_budget_required');}finally{q.close();}}
 predecessor(value,!historical);
 const receipt=join(value.binding.metadataDirectory,'api-account.json');
 if(existsSync(receipt)&&!value.files[receipt])throw new Error('project_work_current_check_changed');
 const observed=metadata(value.binding.metadataDirectory,!historical,value.binding.implementationAI?.roles.implementer);if(observed.observedAt!==value.observedAt)throw new Error('project_work_billing_metadata_invalid');
 return {...value,accountRoute:observed.accountRoute,...('apiAccount' in observed?{codexApiAccount:observed.apiAccount}:{})} as Row;
}
