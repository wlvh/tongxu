import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { QueueStore } from './queue-store.js';
import { privateDirectory } from './snapshot.js';
import { regular } from './repair-workspace.js';
import { readEventSource } from './event-source.js';

/** One bounded foreground check. A caller can schedule ticks, but this module
 * installs no daemon and contains no merge/model dispatch loop. */
export async function sourceTick(store:string,advanceLocalEvaluation=false,selected?:{items:string[];prs:number[];waitForController?:boolean;formalFixRunning?:()=>boolean}){
  await privateDirectory(store,false);const path=join(store,'event-controller.sqlite');try{await writeFile(path,'',{flag:'wx',mode:0o600});}catch(e:any){if(e.code!=='EEXIST')throw e;}await regular(path,4*1024*1024);
  const lock=new DatabaseSync(path);
  // Foreground consumers can wait for the read already in progress. Wait
  // asynchronously because that reader can belong to this same process.
  const deadline=performance.now()+(selected?.waitForController?15000:0);
  try{
    for(;;){
      try{lock.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE');break;}
      catch(error){
        if((error as {errcode?:number}).errcode!==5)throw error;
        if(performance.now()>=deadline)throw new Error('source_tick_controller_active');
        await delay(100);
      }
    }
  }catch(error){lock.close();throw error;}
  let q:QueueStore|null=null;
  try{
    q=await QueueStore.open(store);
    const e=q.events(),profile=e.configuration(),due=e.due(selected?.prs),results=[];
    for(const subject of due.subjects){
      const directory=join(store,`source-poll-${subject.pr}-${randomUUID()}`),start=e.beginPoll(subject.pr,directory);if(!start.started)continue;
      try{
        const running=!advanceLocalEvaluation&&selected?.items.length===1&&selected.prs.length===1&&
          start.reason==='periodic_backfill'?selected.formalFixRunning:undefined;
        // Freeze the existing deadline, never a new period from now. The
        // writer's independent stop, authority and freshness checks stay live.
        const previous=running?.()?e.source(subject.pr):undefined;
        const window=running&&previous?.complete&&previous.sequence===start.sequence&&Date.parse(previous.validUntilAt)>Date.now()
          ?{until:Date.parse(previous.validUntilAt),running}:undefined;
        const observation=await readEventSource(profile,subject.pr,directory,start.knownPublished,window);
        results.push(e.observe(subject.pr,start.sequence!,observation));
      }
      catch(error){results.push(e.problem(subject.pr,start.sequence!,error instanceof Error?error.message:'source_read_failed'));}
    }
    const materials=e.reconcilePackets(selected?.items.slice(0,8));
    if(selected&&selected.items.length>8)materials.items.push(...e.reconcilePackets(selected.items.slice(8)).items);
    let localEvaluation=null;
    if(advanceLocalEvaluation){const selection=q.selectEvaluation('tick-'+randomUUID());localEvaluation=selection.operation?{selection,result:q.evaluate(selection.operation)}:{selection};}
    return {checked:results,deferred:due.deferred,materials,localEvaluation,ranking:q.scheduling(selected?.items),state:e.status(selected?.prs),modelTasksStarted:0,mergeRequestsSent:0,sourceChecksOnly:!advanceLocalEvaluation};
  }finally{q?.close();lock.exec('ROLLBACK');lock.close();}
}
