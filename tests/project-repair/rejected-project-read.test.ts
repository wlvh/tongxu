import assert from 'node:assert/strict';
import test from 'node:test';
import {checkRejectedProjectReads} from '../../src/implementation-readonly-failure.js';

test('an old failed first lookup proves only the exact batch of rejected project reads',()=>{
  const binding={threadId:'thread',turnIds:['turn']};
  const initial={'caller.ts':{bytes:0,text:'',sha256:'0'.repeat(64)}};
  const requests=['new.ts','caller.ts'].map((path,id)=>({id,method:'item/tool/call',
    params:{tool:'tongxu_read_file',callId:'call-'+id,threadId:'thread',turnId:'turn',arguments:{path}}}));
  const replies=requests.map(({id})=>({id,error:{code:-32603,message:'read_path_outside_material'}}));
  const items=new Map(requests.map(({params})=>{
    const item={id:params.callId,type:'dynamicToolCall',tool:params.tool,arguments:params.arguments};
    return [params.callId,{start:{params:{item:{...item,status:'inProgress'}}},
      end:{params:{item:{...item,status:'failed',success:false,contentItems:[{type:'inputText',text:'dynamic tool request failed'}]}}}}] as const;
  }));
  checkRejectedProjectReads(requests,replies,items,initial,binding);
  for(const patch of [{tool:'tongxu_create_file'},{turnId:'another'},{arguments:{path:'../outside'}},
    {arguments:{path:'caller.ts'}},{callId:requests[1]!.params.callId}]){
    const changed=[{...requests[0]!,params:{...requests[0]!.params,...patch}},requests[1]!];
    assert.throws(()=>checkRejectedProjectReads(changed,replies,items,initial,binding));
  }
  for(const changed of [replies.slice(1),[...replies].reverse(),[replies[0]!,{id:1,result:{success:true}}]])
    assert.throws(()=>checkRejectedProjectReads(requests,changed,items,initial,binding));
  const completed=new Map([...items].map(([key,entry])=>[key,key==='call-1'
    ? {...entry,end:{params:{item:{...entry.end.params.item,status:'completed',success:true}}}} : entry] as const));
  assert.throws(()=>checkRejectedProjectReads(requests,replies,completed,initial,binding));
  assert.throws(()=>checkRejectedProjectReads(requests,replies,new Map(),initial,binding));
});
