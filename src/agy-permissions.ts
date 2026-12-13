import {canonical} from './comparison.js';
import {hash} from './snapshot.js';
import {isAbsolute,resolve} from 'node:path';

export type AgyPermissionDecision='accept'|'decline';

const identifier=(value:unknown): value is string=>typeof value==='string'&&!!value&&value.length<=512&&!value.includes('\0');

// Other ACP implementations expose lowercase command/cwd. Only the
// implementation adapter opts into this format. Never select a durable rule.
export function agyCommandPermission(frame:any,sessionId:string,implementationWorkspace?:string){
  const params=frame?.params,tool=params?.toolCall,input=tool?.rawInput;
  const path=tool?.kind==='read'&&typeof input?.Path==='string'&&isAbsolute(input.Path)&&
    resolve(input.Path)===input.Path&&!/[\0\r\n]/.test(input.Path)&&
    (input.ByteOffset===undefined||Number.isSafeInteger(input.ByteOffset)&&input.ByteOffset>=0)?input.Path:undefined;
  if(implementationWorkspace&&(
    tool?.kind!=='execute'||!input||typeof input!=='object'||Array.isArray(input)||
    Object.keys(input).some(key=>!['command','CommandLine','cwd','description'].includes(key))||
    Object.hasOwn(input,'command')===Object.hasOwn(input,'CommandLine')||
    input.cwd!==undefined&&input.cwd!==implementationWorkspace))return null;
  const command=tool?.kind==='execute'?(input?.CommandLine??(implementationWorkspace?input?.command:undefined)):
    path===undefined?undefined:'读取 '+path;
  if(frame?.jsonrpc!=='2.0'||frame.method!=='session/request_permission'||
     !(identifier(frame.id)||Number.isSafeInteger(frame.id))||params?.sessionId!==sessionId||
     !identifier(tool?.toolCallId)||
     typeof command!=='string'||!command.trim()||command.length>32768||command.includes('\0')||
     !Array.isArray(params.options)||params.options.length!==2&&!implementationWorkspace)return null;
  if(implementationWorkspace){
    const kinds=params.options.map((o:any)=>o?.kind),ids=params.options.map((o:any)=>o?.optionId);
    if(new Set(kinds).size!==kinds.length||new Set(ids).size!==ids.length||!ids.every(identifier)||
       !kinds.every((kind:string)=>['allow_once','reject_once','allow_always','reject_always'].includes(kind)))return null;
  }
  const allow=params.options.find((option:any)=>option.kind==='allow_once')?.optionId;
  const deny=params.options.find((option:any)=>option.kind==='reject_once')?.optionId;
  if(!identifier(allow)||!identifier(deny)||allow===deny)return null;
  return {id:frame.id,toolCallId:tool.toolCallId,sha256:hash(canonical(frame)),command,allow,deny,
    ...(path===undefined?{}:{path})};
}

export function agyPermissionTranscript(sent:any[],received:any[],sessionId:string,implementationWorkspace?:string){
  const requests=new Map<string,NonNullable<ReturnType<typeof agyCommandPermission>>>();
  for(const frame of received){
    if(!frame.method||!Object.hasOwn(frame,'id'))continue;
    const request=agyCommandPermission(frame,sessionId,implementationWorkspace),id=JSON.stringify(frame.id);
    if(!request||requests.has(id))throw new Error('agy_native_permission_binding_changed');
    requests.set(id,request);
  }
  const answered:Array<{request:NonNullable<ReturnType<typeof agyCommandPermission>>;accepted:boolean}>=[];
  for(const frame of sent){
    if(frame.method)continue;
    const id=JSON.stringify(frame.id),request=requests.get(id),option=frame.result?.outcome?.optionId;
    if(!request||![request.allow,request.deny].includes(option)||
       canonical(frame)!==canonical({jsonrpc:'2.0',id:request.id,result:{outcome:{outcome:'selected',optionId:option}}}))
      throw new Error('agy_native_permission_binding_changed');
    answered.push({request,accepted:option===request.allow});
    requests.delete(id);
  }
  return {answered,unanswered:[...requests.values()]};
}

export function verifyAgyPermissionReplies(sent:any[],received:any[],sessionId:string){
  const {unanswered}=agyPermissionTranscript(sent,received,sessionId);
  if(unanswered.some(request=>{
    const offeredAt=received.findIndex(frame=>frame.method==='session/request_permission'&&frame.id===request.id);
    return !agyPermissionEnded(received,sessionId,request,offeredAt);
  }))throw new Error('agy_native_permission_binding_changed');
}

/** Antigravity reports a permission timeout before invoking the command. The
 * shell result and an explicit denial use different protocol evidence. */
export function agyPermissionTimedOut(update:any,command:string){
 const raw=update?.rawOutput;
 const prefix='permission check failed for command '+JSON.stringify(command)+
   ": Permission prompt for action 'command' on target '"+command+"' ";
 return update?.kind==='execute'&&update.status==='failed'&&typeof raw==='string'&&raw.startsWith(prefix)&&
  /^timed out waiting for user response after [1-9][0-9]*s; the user did not respond, which is not an explicit denial\./.test(raw.slice(prefix.length))&&
  canonical(update.content)===canonical([{type:'content',content:{type:'text',text:raw}}]);
}

export function agyPermissionEnded(events:any[],sessionId:string,permission:{toolCallId:string;command:string},offeredAt:number){
  if(offeredAt<0)return false;
  const last=events.findLast((frame,index)=>{
    const update=frame.params?.update;
    return index>offeredAt&&frame.method==='session/update'&&frame.params?.sessionId===sessionId&&
      ['tool_call','tool_call_update'].includes(update?.sessionUpdate)&&update.toolCallId===permission.toolCallId;
  });
  return last?.params.update.sessionUpdate==='tool_call_update'&&agyPermissionTimedOut({kind:'execute',...last.params.update},permission.command);
}

export function agyClosedSession(sent:any[],received:any[],sessionId:string){
 const close=sent.at(-1);
 return close?.method==='session/close'&&Number.isSafeInteger(close.id)&&
  canonical(close.params)===canonical({sessionId})&&
  canonical(received.at(-1))===canonical({jsonrpc:'2.0',id:close.id,result:{}});
}

/** A complete prompt response can precede a timed-out close. Recovery
 * callers separately verify the capture and that the process group ended. */
export function agyClosedPromptTerminal(sent:any[],received:any[],sessionId:string,promptId:number,
                                       exit:{code:number|null;signal:string|null}){
 const close=sent.at(-1);
 if(close?.jsonrpc!=='2.0'||close.method!=='session/close'||!Number.isSafeInteger(close.id)||
    !Number.isSafeInteger(promptId)||close.id<=promptId||canonical(close.params)!==canonical({sessionId}))return null;
 const acknowledged=agyClosedSession(sent,received,sessionId);
 const terminated=exit.code===null&&['SIGTERM','SIGKILL'].includes(exit.signal??'');
 if(!acknowledged&&(!terminated||received.some(row=>!row.method&&row.id===close.id)))return null;
 const index=received.length-(acknowledged?2:1),frame=received[index];
 if(frame?.jsonrpc!=='2.0'||frame.method||frame.id!==promptId||!frame.result||Object.hasOwn(frame,'error')||
    received.some((row,at)=>at!==index&&!row.method&&row.id===promptId))return null;
 return {index,frame};
}

export function agyClosedPendingPrompt(close:any,prompt:any,suffix:any[],sessionId:string){
 if(close?.method!=='session/close'||!Number.isSafeInteger(close.id)||close.id===prompt?.id||
    canonical(close.params)!==canonical({sessionId})||!Number.isSafeInteger(prompt?.id))return false;
 const acknowledgements=suffix.filter(row=>canonical(row)===canonical({jsonrpc:'2.0',id:close.id,result:{}}));
 if(acknowledgements.length!==1||suffix.length>2)return false;
 if(suffix.length===1)return true;
 const cancelled=suffix.find(row=>row!==acknowledgements[0]),result=cancelled?.result,usage=result?.usage;
 return cancelled?.id===prompt.id&&result?.stopReason==='cancelled'&&
   (usage===undefined||usage!==null&&typeof usage==='object'&&!Array.isArray(usage)&&
     Object.values(usage).every(value=>Number.isSafeInteger(value)&&Number(value)>=0))&&
   canonical(cancelled)===canonical({jsonrpc:'2.0',id:prompt.id,result:{stopReason:'cancelled',...(usage===undefined?{}:{usage})}});
}
