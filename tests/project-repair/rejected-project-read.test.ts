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

test('a rejected replace is one attempted write only when the original digest is entirely absent before registration',async()=>{
  const {checkRejectedProjectEdit,rejectedEditReason}=await import('../../src/implementation-rejected-edit.js');
  const binding={threadId:'thread',turnIds:['turn']},initial={'caller.ts':{text:'old',bytes:3,sha256:'0'.repeat(64)}};
  const read={id:1,method:'item/tool/call',params:{threadId:'thread',turnId:'turn',callId:'read',tool:'tongxu_read_file',namespace:null,arguments:{path:'caller.ts'}}};
  const args={path:'caller.ts',edits:[{oldText:'old',newText:'new'}]};
  const edit={id:2,method:'item/tool/call',params:{...read.params,callId:'edit',tool:'tongxu_replace_file',arguments:args}};
  const start={id:'edit',type:'dynamicToolCall',tool:'tongxu_replace_file',namespace:null,arguments:args,status:'inProgress'};
  const end={...start,status:'failed',success:false,contentItems:[{type:'inputText',text:'dynamic tool request failed'}]};
  const items=new Map([['edit',{start:{params:{item:start}},end:{params:{item:end}}}]]);
  const replies=[{id:1,result:{}},{id:2,error:{code:-32603,message:rejectedEditReason}}];
  const proof=(requests:unknown[]=[read,edit],responses:unknown[]=replies,names=['read.json'],protectedPaths:string[]=[])=>checkRejectedProjectEdit(requests as typeof read[],responses as typeof replies,items,initial,binding,{protectedPaths},names);
  assert.deepEqual(proof(),{callId:'edit',path:'caller.ts',reason:'expected_sha256_missing'});
  for(const patch of [{expectedSha256:''},{expectedSha256:'0'.repeat(64)},{extra:1},{path:'new.ts'},{edits:[]}]){
    assert.throws(()=>proof([read,{...edit,params:{...edit.params,arguments:{...args,...patch}}}]));
  }
  assert.throws(()=>proof([edit]));
  assert.throws(()=>proof([{...read,params:{...read.params,tool:'tongxu_run_tests'}},edit]));
  assert.throws(()=>proof([read,{...edit,params:{...edit.params,callId:'read'}}]));
  assert.throws(()=>proof(undefined,[replies[0],{id:2,result:{success:false}}]));
  assert.throws(()=>proof(undefined,undefined,['read.json','edit.pending']));
  assert.throws(()=>proof(undefined,undefined,['read.json','edit.json']));
  assert.throws(()=>proof(undefined,undefined,['read.json'],['caller.ts']));
});
