import {implementationFileBytes} from './implementation-capture.js';
import {execFile} from 'node:child_process';
import {realpathSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {canonical} from './comparison.js';
import {LiveProcess,checkCapture,newStage,save} from './live-process.js';
import {capturedExternalExecutable,selectExternalExecutable} from './external-executable.js';
import {claudeChoiceArgs} from './ai-execution.js';
import {cliVersion} from './cli-capabilities.js';
import {messageClaudeInput,claudeExecutionFailure} from './message-claude.js';
import {regular} from './repair-workspace.js';
import {hash} from './snapshot.js';
import type {AIModelChoice} from './ai-catalog.js';

const exec=promisify(execFile);
const overrides=['ANTHROPIC_API_KEY','ANTHROPIC_AUTH_TOKEN','CLAUDE_CODE_OAUTH_TOKEN','ANTHROPIC_BASE_URL',
 'CLAUDE_CODE_USE_BEDROCK','CLAUDE_CODE_USE_VERTEX','CLAUDE_CODE_USE_FOUNDRY'];
export const hasClaudeBillingOverride=()=>overrides.some(name=>Boolean(process.env[name]));
const argsFor=(sessionId:string,choice:AIModelChoice|undefined,schema:unknown)=>[
 '-p','--input-format','stream-json','--output-format','stream-json','--replay-user-messages','--verbose',
 '--session-id',sessionId,'--json-schema',JSON.stringify(schema),...claudeChoiceArgs(choice)
];
const initialization={type:'control_request',request_id:'tongxu-native-project',request:{subtype:'initialize'}};
export const confirmedNativeClaudeSubscription=(auth:any)=>auth?.loggedIn===true&&auth.authMethod==='claude.ai'&&auth.apiProvider==='firstParty'&&
 auth.authenticationExit===0&&['pro','max','team','enterprise'].includes(auth.subscriptionType);
function nativeInitialization(events:any[],version:string,modelId?:string){
 const responses=events.filter(frame=>frame.type==='control_response'&&frame.response?.request_id===initialization.request_id);
 const response=responses[0]?.response,observed=response?.response;
 if(responses.length!==1||response.subtype!=='success'||observed?.session_state!=='idle'||
    observed.claude_code_version!==cliVersion(version,'claude')||observed.account?.apiProvider!=='firstParty'||
    observed.account.tokenSource!=='none'||typeof observed.current_permission_mode!=='string'||
    !Array.isArray(observed.models)||modelId&&!observed.models.some((model:any)=>[model.value,model.id,model.model].includes(modelId)))
   throw new Error('claude_native_project_metadata_changed');
 return observed;
}

/** Confirm the account used by the existing executable without a model input.
 * An authenticated account alone supplies no evidence of the billing route. */
export async function observeClaudeAccount(path:string,workspace:string){
 const account=await exec(path,['auth','status','--json'],{cwd:workspace,timeout:15000,maxBuffer:2*1024*1024}).then(value=>({stdout:value.stdout,code:0}),error=>{
   // Claude can return a structured signed-out observation with exit 1.
   if(error.code===1&&typeof error.stdout==='string'&&error.stdout.trimStart().startsWith('{'))
      return {stdout:error.stdout as string,code:1};
   throw error;
 });
 const raw=JSON.parse(account.stdout);
 return {loggedIn:raw.loggedIn===true,authMethod:raw.authMethod??null,
   apiProvider:raw.apiProvider??null,subscriptionType:raw.subscriptionType??null,authenticationExit:account.code,observedAt:new Date().toISOString()};
}
export async function nativeClaudeProjectIdentity(executable:string,directory:string,workspace:string){
 const selected=selectExternalExecutable(executable);
 const observe=(args:string[])=>exec(selected.realpath,args,{cwd:workspace,timeout:15000,maxBuffer:2*1024*1024});
 if(hasClaudeBillingOverride())throw new Error('project_work_billing_route_unverified');
 const [version,help,auth]=await Promise.all([observe(['--version']),observe(['--help']),observeClaudeAccount(selected.realpath,workspace)]);
 const identity={version:version.stdout.trim(),executable,externalSelection:selected,supportsNativeProject:
   ['--input-format','--output-format','--replay-user-messages','--session-id','--json-schema'].every(flag=>help.stdout.includes(flag))};
 cliVersion(identity.version,'claude');
 save(join(directory,'executable.json'),identity);
 save(join(directory,'auth-route.json'),auth);
 if(!identity.supportsNativeProject)throw new Error('claude_native_project_interface_unavailable');
 if(!confirmedNativeClaudeSubscription(auth))throw new Error('project_work_billing_route_unverified');
 return identity;
}

// Only a concrete Bash command in this session can be answered. Echo
// exactly that input and never include a persistent permission update.
function claudeCommand(frame:any,sessionId:string){
 const request=frame?.request,input=request?.input;
 if(frame?.type!=='control_request'||frame.session_id!==undefined&&frame.session_id!==sessionId||
    typeof frame.request_id!=='string'||!frame.request_id||request?.subtype!=='can_use_tool'||
    request.tool_name!=='Bash'||typeof request.tool_use_id!=='string'||!request.tool_use_id||
    typeof input?.command!=='string'||!input.command.trim()||input.command.length>32768||input.command.includes('\0')||
    Object.keys(input).some(key=>!['command','description','timeout'].includes(key))||
    input.timeout!==undefined&&(!Number.isSafeInteger(input.timeout)||input.timeout<=0))return null;
 return {id:frame.request_id,sha256:hash(canonical({sessionId,frame})),command:input.command as string,
   reply:(allow:boolean)=>({type:'control_response',response:{subtype:'success',request_id:frame.request_id,
     response:allow?{behavior:'allow',updatedInput:input}:{behavior:'deny',message:'The user declined this command.'}}})};
}
function verifyClaudeCommands(wire:any[],events:any[],sessionId:string){
 const commands=events.filter(frame=>frame.type==='control_request');
 if(wire.length!==commands.length+2||new Set(commands.map(frame=>frame.request_id)).size!==commands.length)
   throw new Error('claude_native_original_result_unverified');
 const begin=events.findIndex(e=>e.type==='user'&&e.uuid===wire[1]?.uuid&&e.session_id===sessionId);
 const end=events.findIndex(e=>e.type==='result'&&e.session_id===sessionId);
 for(const [i,frame] of commands.entries()){
   const command=claudeCommand(frame,sessionId),reply=wire[i+2];
   if(!command||begin<0||events.indexOf(frame)<=begin||events.indexOf(frame)>=end||
      events.some(e=>e.type==='control_cancel_request'&&e.request_id===command.id)||
      canonical(reply)!==canonical(command.reply(reply?.response?.response?.behavior==='allow')))
     throw new Error('claude_native_original_result_unverified');
 }
}
type NativeClaudeOptions={implementation?:true;commandApproval?:boolean;directory:string;workspace:string;executable:string;choice?:AIModelChoice;
 resolvedModel:string|null;schema:unknown;timeoutMs:number;beforeTurn():Promise<void>;beforeSendSync():void;
 checkCommand?():void;checkRunning():void;dispatchGate<T>(effect:()=>T):T};
export function claudeSetupOnly(args:string[],choice:AIModelChoice,schema:unknown,sent:any[],received:any[]){
 const session=args[8];
 return !!session&&/^[a-f0-9-]{36}$/.test(session)&&canonical(args)===canonical(argsFor(session,choice,schema))&&
   canonical(sent)===canonical([initialization])&&received.length===1&&received[0].type==='control_response'&&
   received[0].response?.request_id===initialization.request_id;
}
export async function openNativeClaudeProject(o:NativeClaudeOptions){
 await newStage(o.directory);
 const identity=await nativeClaudeProjectIdentity(o.executable,o.directory,o.workspace),sessionId=randomUUID();
 const runtime=new LiveProcess(o.directory,o.executable,argsFor(sessionId,o.choice,o.schema),o.workspace,process.env,
   undefined,identity.externalSelection);
 try{
  if(o.implementation)runtime.useImplementationOutput();
  runtime.send(initialization);
  await runtime.waitFor(frame=>frame.type==='control_response'&&frame.response?.request_id===initialization.request_id,15000);
  const observed=nativeInitialization(runtime.events,identity.version,o.choice?.model);
  save(join(o.directory,'native-project.json'),{workspace:o.workspace,source:'native_configuration',
    provider:'Anthropic',model:o.choice?.model??null,billingRoute:'claude_subscription',permissionMode:observed.current_permission_mode});
 }catch(error){await runtime.close();throw error;}
 let used=false,active=false;
 const answered=new Set<string>(),wire:any[]=[initialization];
 const current=()=>{
   if(!active||!o.implementation||!o.commandApproval||runtime.exit||runtime.failure||
      runtime.events.some(e=>e.type==='result'||e.type==='control_cancel_request'))return null;
   const offers=runtime.events.filter(e=>e.type==='control_request');
   if(new Set(offers.map(e=>e.request_id)).size!==offers.length)return null;
   const frame=offers.find(e=>!answered.has(e.request_id));
   const begin=runtime.events.findIndex(e=>e.type==='user'&&e.uuid===wire[1]?.uuid&&e.session_id===sessionId);
   return begin>=0&&runtime.events.indexOf(frame)>begin?claudeCommand(frame,sessionId):null;
 };
 return {
  currentCommandApproval(){
    const offer=current();
    return offer?{sha256:offer.sha256,command:offer.command,cwd:o.workspace,reason:null,allowOnce:true}:null;
  },
  respondToCommandApproval(sha256:string,decision:'accept'|'decline'){
    const command=current();
    if(!command||command.sha256!==sha256||!['accept','decline'].includes(decision)||
       realpathSync(o.workspace)!==o.workspace)throw new Error('native_command_approval_changed');
    (o.checkCommand??o.checkRunning)();
    const reply=command.reply(decision==='accept');
    answered.add(command.id);wire.push(reply);runtime.send(reply);
  },
  sessionId,exercisedTools:[] as string[],close:()=>runtime.close(),
  async turn(input:string){
   if(used)throw new Error('claude_original_input_already_used');
   const uuid=randomUUID(),request=messageClaudeInput(cliVersion(identity.version,'claude'),sessionId,uuid,input,'composed-command-v1');
   await o.beforeTurn();
   o.beforeSendSync();
   o.dispatchGate(()=>{used=true;wire.push(request);runtime.send(request);active=true;});
   const wait=(predicate:(frame:any)=>boolean)=>runtime.waitFor(predicate,o.timeoutMs,o.checkRunning);
   let terminal;
   try{
     terminal=await wait(frame=>frame.type==='result'&&frame.session_id===sessionId||frame.type==='control_cancel_request'||
       frame.type==='control_request'&&(!o.implementation||!o.commandApproval||!claudeCommand(frame,sessionId)));
   }finally{active=false;}
   if(terminal.type!=='result'){
     save(join(o.directory,'native-interaction-request.json'),terminal);
     throw new Error('native_platform_input_or_approval_required');
   }
   verifyClaudeCommands(wire,runtime.events,sessionId);
   const failure=claudeExecutionFailure(terminal);
   if(failure){
     save(join(o.directory,'provider-failure.json'),{reason:failure,sessionId,uuid,inputSha256:hash(input),
       original:terminal,automaticResend:false});
     throw new Error(failure);
   }
   await wait(frame=>frame.type==='command_lifecycle'&&frame.command_uuid===uuid&&frame.state==='completed');
   if(terminal.stop_reason==='refusal'){
     nativeClaudeTurn(runtime.events,sessionId,request,o.choice,o.resolvedModel,'refusal');
     throw new Error('native_model_refused');
   }
   return nativeClaudeTurn(runtime.events,sessionId,request,o.choice,o.resolvedModel).final;
  }
 };
}

function nativeClaudeTurn(events:any[],sessionId:string,request:any,choice:AIModelChoice|undefined,resolvedModel:string|null,
    outcome:'reply'|'refusal'='reply'){
 const echoes=events.filter(frame=>frame.type==='user'&&frame.uuid===request.uuid);
 const inits=events.filter(frame=>frame.type==='system'&&frame.subtype==='init'&&frame.session_id===sessionId);
 const results=events.filter(frame=>frame.type==='result'&&frame.session_id===sessionId);
 const result=results[0],init=inits[0],finished=events.filter(frame=>frame.type==='command_lifecycle'&&
   frame.command_uuid===request.uuid&&frame.state==='completed'&&frame.session_id===sessionId);
 if(echoes.length!==1||echoes[0].session_id!==sessionId||canonical(echoes[0].message)!==canonical(request.message)||
    inits.length!==1||init.apiKeySource!=='none'||!Array.isArray(init.tools)||!Array.isArray(init.mcp_servers)||
    typeof init.model!=='string'||!init.model||choice&&![choice.model,resolvedModel].includes(init.model)||results.length!==1||result.subtype!=='success'||
    result.is_error!==false||result.terminal_reason!=='completed'||result.stop_reason!==(outcome==='refusal'?'refusal':'end_turn')||result.api_error_status!=null||
    result.user_message_uuid!==request.uuid||canonical(result.user_message_uuids)!==canonical([request.uuid])||
    result.queued_turn_count!==0||finished.length!==1||events.indexOf(echoes[0])>events.indexOf(result)||
    events.indexOf(finished[0])<events.indexOf(result)||outcome==='reply'&&!result.structured_output)
   throw new Error('claude_native_original_result_unverified');
 const final=outcome==='reply'?JSON.stringify(result.structured_output):
   typeof result.result==='string'&&result.result.trim()?result.result:
   typeof result.stop_details?.explanation==='string'?result.stop_details.explanation:'';
 return {input:request.message.content,final,sessionId,turnId:request.uuid as string,
   provider:'Anthropic',billingRoute:'claude_subscription',model:init.model,effort:init.effort??choice?.effort??null,
   permissionMode:init.permissionMode as string|undefined};
}

type ClaudeProjectCapture={directory:string;workspace:string;executable:string;choice?:AIModelChoice;resolvedModel:string|null;schema:unknown};
export async function readNativeClaudeProject(o:ClaudeProjectCapture,outcome:'reply'|'refusal'='reply'){
 await checkCapture(o.directory);
 const names=['stdin.ndjson','stdout.ndjson','executable.json','auth-route.json','launch.json','exit.json','native-project.json'];
 const originals=Object.fromEntries(await Promise.all(names.map(async name=>[name,
   await regular(join(o.directory,name),implementationFileBytes(name,16*1024*1024))] as const)));
 return verifyNativeClaudeProject(o,name=>originals[name]!,outcome);
}

/** Apply the same protocol checks to a directory capture and to immutable queue blobs. */
export function verifyNativeClaudeProject(o:ClaudeProjectCapture,read:(name:string)=>Buffer,outcome:'reply'|'refusal'='reply'){
 const json=(name:string)=>JSON.parse(read(name).toString());
 const frames=(name:string)=>read(name).toString().trim().split('\n').map(line=>JSON.parse(line));
 const wire=frames('stdin.ndjson'),raw=frames('stdout.ndjson'),identity=json('executable.json'),
   account=json('auth-route.json'),launch=json('launch.json'),exit=json('exit.json'),effective=json('native-project.json');
 const input=wire[1],sessionId=input?.session_id;
 verifyClaudeCommands(wire,raw,sessionId);
 if(wire.length<2||canonical(wire[0])!==canonical(initialization)||typeof sessionId!=='string'||typeof input.uuid!=='string'||
    typeof input.message?.content!=='string'||canonical(input)!==canonical(messageClaudeInput(
      cliVersion(identity.version,'claude'),sessionId,input.uuid,input.message.content,'composed-command-v1'))||
    !confirmedNativeClaudeSubscription(account)||!identity.supportsNativeProject||!capturedExternalExecutable(identity.externalSelection,o.executable)||
    launch.command!==o.executable||launch.cwd!==o.workspace||canonical(launch.args)!==canonical(argsFor(sessionId,o.choice,o.schema))||
    canonical(launch.executableSelection)!==canonical(identity.externalSelection)||exit.code!==0||exit.signal!==null||
    !Number.isFinite(Date.parse(exit.at))||Date.parse(exit.at)<Date.parse(launch.startedAt))
   throw new Error('claude_native_original_result_unverified');
 const observed=nativeInitialization(raw,identity.version,o.choice?.model);
 if(canonical(effective)!==canonical({workspace:o.workspace,source:'native_configuration',provider:'Anthropic',
    model:o.choice?.model??null,billingRoute:'claude_subscription',permissionMode:observed.current_permission_mode}))
   throw new Error('claude_native_project_metadata_changed');
 return {...nativeClaudeTurn(raw,sessionId,input,o.choice,o.resolvedModel,outcome),observedAt:exit.at as string};
}
