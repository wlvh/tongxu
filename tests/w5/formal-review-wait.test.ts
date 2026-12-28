import {test} from 'node:test';
import assert from 'node:assert/strict';
import {formalReviewWait,reviewProgress} from '../../src/formal-review-wait.js';

test('large formal review accepts an explicit 45 minute turn without changing other configurations',()=>{
  assert.deepEqual(formalReviewWait({timeoutMs:2700000}),{timeoutMs:2700000,reviewIdleTimeoutMs:900000});
  assert.equal(formalReviewWait({timeoutMs:5000}).reviewIdleTimeoutMs,5000);
  for(const invalid of [{timeoutMs:0},{timeoutMs:2147483648},{timeoutMs:12000,reviewIdleTimeoutMs:13000},
    {timeoutMs:12000,reviewIdleTimeoutMs:NaN},{timeoutMs:12000,reviewIdleTimeoutMs:0}])
    assert.throws(()=>formalReviewWait(invalid),/formal_executor_configuration_invalid/);
});

test('a completed command near minute 15 counts for the same thread and turn, unrelated traffic cannot renew it',()=>{
  const source={threadId:'current',turnId:'review'},events:any[]=[];
  const check=reviewProgress(events,source,900000,0);
  events.push({method:'item/completed',params:{...source,item:{type:'commandExecution',id:'one'}}});
  check(false,890000);
  check(false,910000);
  events.push({method:'item/completed',params:{...source,turnId:'other',item:{id:'two'}}},
    {method:'item/completed',params:{...source,threadId:'other',item:{id:'three'}}},
    {method:'thread/status/changed',params:{...source}});
  assert.throws(()=>check(false,1790000),/executor_wait_timeout/);
});

test('command output renews only the running thread and turn with nonempty deltas',()=>{
  const source={threadId:'current',turnId:'review'},events:any[]=[];
  const check=reviewProgress(events,source,1000,0);
  const output=(extra:object)=>events.push({method:'item/commandExecution/outputDelta',params:{...source,itemId:'check',delta:'running',...extra}});
  for(let now=500;now<=3000;now+=500){output({});check(false,now);}
  output({turnId:'other'});output({threadId:'other'});output({delta:''});output({itemId:null});
  assert.throws(()=>check(false,4000),/executor_wait_timeout/);
});

test('the second seat accounts for permission waits, tool progress and real stalls separately',()=>{
  const events:any[]=[],check=reviewProgress(events,{sessionId:'second'},5000,0);
  check(true,20000);
  events.push({method:'session/update',params:{sessionId:'second',update:{sessionUpdate:'tool_call_update',toolCallId:'t'}}});
  check(false,24000);
  events.push({method:'session/update',params:{sessionId:'wrong',update:{sessionUpdate:'agent_message_chunk',content:{text:'late'}}}});
  assert.throws(()=>check(false,29001),/executor_rpc_timeout/);
});
