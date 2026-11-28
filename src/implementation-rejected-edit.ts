import {canonical} from './comparison.js';
import {exactKeys} from './authority-contract.js';
import {projectPathWritable,type ProjectFiles,type Tree} from './repair-workspace.js';
import {readdirSync} from 'node:fs';
import {join} from 'node:path';

type Row=Record<string,any>;
export const rejectedEditKind='ended_project_edit_rejected_before_registration';
export const rejectedEditReason='write_outside_grant_or_stale_input';

/** Account for empty directories too. A pending write or an untracked helper
 * cannot disappear from the proof merely because it has no captured bytes. */
export function assertRejectedEditInventory(operation:string,helpers:number[],modelSelection:boolean,afterClose=false){
 const exact=(directory:string,names:string[])=>{
  if(canonical(readdirSync(directory).sort())!==canonical(names.sort()))throw new Error('implementation_rejected_edit_originals_changed');
 };
 const names=readdirSync(operation),handoffs=names.filter(n=>/^handoff-[a-f0-9-]{36}-1\.json$/.test(n));
 if(handoffs.length!==1)throw new Error('implementation_rejected_edit_originals_changed');
 exact(operation,['attempt-1','calls','failure.json','implementer','initial-tree.json','input-manifest.json',...handoffs,
  ...(afterClose?names.filter(n=>n==='failure-close'||n==='ownership-history'):[])]);
 if(afterClose){
  const generation=handoffs[0]!.slice('handoff-'.length,-'-1.json'.length);
  for(const [folder,allowed] of [['ownership-history',[generation+'-lock.json',generation+'-released.json']],['failure-close',['result.json']]] as const)
   if(names.includes(folder)&&readdirSync(join(operation,folder)).some(n=>!(allowed as readonly string[]).includes(n)))throw new Error('implementation_rejected_edit_originals_changed');
 }
 exact(join(operation,'attempt-1'),[]);
 const native=join(operation,'implementer');
 exact(native,['binding.json','capture-failure.json','capture-status.json','effective-config.json','executable.json','exit.json',
  'expected-requests.json','inputs.json','launch.json','native-boundary-failure.json','native-tool-transports.json','process.json',
  'reconciled-tools.json','stderr.txt','stdin.ndjson','stdout.ndjson','thread.json','tool-host.json','turn-1-intent.json','workspace',
  ...(modelSelection?['model-choice.json']:[]),...helpers.map(pid=>'tool-host-'+pid)]);
 exact(join(native,'workspace'),[]);
 for(const pid of helpers)exact(join(native,'tool-host-'+pid),['launch.json','process.json']);
}

/** A failed RPC alone cannot locate a write. This historical tool profile checked
 * the required digest before creating either the write receipt or the pending file. */
export function checkRejectedProjectEdit(server:Row[],sent:Row[],items:Map<string,{start?:Row;end?:Row}>,
 initial:Tree,binding:Row,scope:ProjectFiles,callNames:string[]){
 const reject=():never=>{throw new Error('implementation_rejected_edit_unproven');};
 const prior=server.slice(0,-1),last=server.at(-1),p=last?.params,a=p?.arguments;
 if(!prior.length||!last||last.method!=='item/tool/call'||p?.tool!=='tongxu_replace_file'||
    !exactKeys(p,['threadId','turnId','callId','namespace','tool','arguments'])||p.namespace!=null||
    p.threadId!==binding.threadId||p.turnId!==binding.turnIds[0]||typeof p.callId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(p.callId)||
    !exactKeys(a,['path','edits'])||!projectPathWritable(scope,a.path)||!Object.hasOwn(initial,a.path)||
    !Array.isArray(a.edits)||!a.edits.length||a.edits.length>16||Buffer.byteLength(JSON.stringify(a))>64*1024||
    !a.edits.every((edit:Row)=>exactKeys(edit,['oldText','newText'])&&typeof edit.oldText==='string'&&edit.oldText.length>0&&typeof edit.newText==='string'))reject();
 if(prior.some(r=>r.params?.tool!=='tongxu_read_file')||
    !prior.some(r=>r.params.arguments?.path===a.path)||
    new Set(server.map(r=>r.params.callId)).size!==server.length||
    canonical([...callNames].sort())!==canonical(prior.map(r=>r.params.callId+'.json').sort()))reject();
 const replies=sent.filter(frame=>!frame.method);
 if(replies.length!==server.length||!server.every((r,i)=>replies[i]?.id===r.id)||
    canonical(sent.at(-1))!==canonical({id:last!.id,error:{code:-32603,message:rejectedEditReason}}))reject();
 const item=items.get(p.callId),start=item?.start?.params.item,end=item?.end?.params.item;
 if(!start||!end||[start,end].some(x=>x.id!==p.callId||x.type!=='dynamicToolCall'||x.tool!==p.tool||x.namespace!=null||canonical(x.arguments)!==canonical(a))||
    start.status!=='inProgress'||end.status!=='failed'||end.success!==false||
    canonical(end.contentItems)!==canonical([{type:'inputText',text:'dynamic tool request failed'}]))reject();
 return {callId:p.callId as string,path:a.path as string,reason:'expected_sha256_missing' as const};
}
