/** Milliseconds per review turn. Node timers above 2^31-1 wrap to 1 ms. */
export function formalReviewWait(config:{timeoutMs:number;reviewIdleTimeoutMs?:number}){
  const {timeoutMs,reviewIdleTimeoutMs=Math.min(timeoutMs,900_000)}=config;
  if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1000||timeoutMs>2_147_483_647||
     !Number.isSafeInteger(reviewIdleTimeoutMs)||reviewIdleTimeoutMs<1000||reviewIdleTimeoutMs>timeoutMs)
    throw new Error('formal_executor_configuration_invalid');
  return {timeoutMs,reviewIdleTimeoutMs};
}

// This independent inactivity check never extends the caller's total
// deadline. Only events in this turn count. Do not count status heartbeats,
// usage notifications or traffic for another session.
type ProgressSource={threadId:string;turnId:string}|{sessionId:string};
export function reviewProgress(events:readonly any[],source:ProgressSource,limit:number,start=performance.now()){
  let cursor=events.length,last=start;
  return (waitingForPermission=false,now=performance.now())=>{
    if(waitingForPermission)last=now;
    while(cursor<events.length){
      const event=events[cursor++],p=event?.params;
      if(!p)continue;
      if('sessionId' in source){
        if(event.method!=='session/update'||p.sessionId!==source.sessionId)continue;
        const update=p.update;
        if(['agent_message_chunk','agent_thought_chunk'].includes(update?.sessionUpdate)&&update.content?.text||
           ['tool_call','tool_call_update'].includes(update?.sessionUpdate)&&update.toolCallId)last=now;
      }else if(p.threadId===source.threadId&&p.turnId===source.turnId&&
        (['item/started','item/completed'].includes(event.method)&&p.item?.id||
          event.method?.startsWith('item/')&&event.method.endsWith('/delta')&&p.delta||
          event.method==='item/commandExecution/outputDelta'&&typeof p.itemId==='string'&&p.itemId&&
          typeof p.delta==='string'&&p.delta.length)){
        last=now;
      }
    }
    if(now-last>=limit)throw new Error('sessionId' in source?'executor_rpc_timeout':'executor_wait_timeout');
  };
}
