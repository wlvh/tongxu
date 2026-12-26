import {verifiedWriterChecks} from './formal-review-writer.js';
import {selectExternalExecutable,assertExternalExecutable} from './external-executable.js';
import {reviewFileBytes} from './implementation-capture.js';
import {factStage,impactExchangeStage,reviewSegment,reviewSegmentPath} from './formal-review-segments.js';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {canonical} from './comparison.js';
import {hash} from './snapshot.js';
import {LiveProcess,checkCapture,newStage} from './live-process.js';
import {cancelledAgyPage,cancelledAgyVerification} from './formal-capture-gap.js';
import {agyClosedSession} from './agy-permissions.js';
import {verifyFormalAgyPeer} from './formal-peer.js';
import {exists,gitReadOnly,ownedProcessGroupEnded,regular} from './repair-workspace.js';
import {closedFormalReviewThread,interruptedReviewPage,verifyCapturedImplementationResume,nativeCaptureFileLimit} from './repair-native.js';
import type {QueueFormalRoundHost} from './formal-review-host.js';
import {primaryReviewPageFile} from './formal-review-material.js';

type Cancellation=ReturnType<typeof cancelledAgyPage>|ReturnType<typeof cancelledAgyVerification>;
const fail=():never=>{throw new Error('formal_resume_original_changed');};
const frames=(b:Buffer)=>b.toString().trim().split('\n').map(line=>JSON.parse(line));

export type ReviewContinuation=NonNullable<Awaited<ReturnType<typeof originalReviewBeforePage>>>;

// The old transports are closed and immutable. Establish continuity from
// the actual wire and the provider's own history before sending a new page.
export async function originalReviewBeforePage(host:QueueFormalRoundHost){
 const prior=await host.endedReviewBeforePage();
 if(!prior)return null;
 const {stages,ended}=prior,primary=stages[0]!,peer=stages[1]!,next=stages.at(-1)!;
 const repair=prior.repair;
 if('first' in prior&&prior.first){
   const initial=primary.stage.directory,impact=join(host.directory,'round-'+host.round+'-impact-initial');
   const history=await interruptedReviewPage(initial,'resume'),{binding}=history;
   if(stages.length!==1||!primary.dispatched||primary.returned||binding.run!==host.directory||
      binding.workspace!==prior.workspace!.workspace||binding.sessionId!==prior.first.lane.sessionId||
      binding.inputManifestSha256!==host.material.sha256||binding.candidate.H!==host.request.candidate.H||
      history.previousMessages.length!==1||history.previousMessages[0]!.final!==null||
      hash(history.previousMessages[0]!.input)!==primary.stage.inputSha256)fail();
   const currentPeer=async()=>{
     if(await exists(impact)||await exists(join(host.directory,'round-'+host.round+'-impact-project-worktree')))fail();
   };
   await currentPeer();
   const summary={head:host.request.candidate.H,operation:host.operation,ended,next:primary.stage.key,
     inputSha256:primary.stage.inputSha256,primarySession:binding.sessionId,firstReadback:prior.first.proof};
   return {initial,impact,summary,sessionId:undefined,exchange:false,verification:false,primarySource:initial,
     peerDestination:impact,repair:null,primarySegment:1,peerSegment:0,interrupted:{
       turnId:binding.turnIds[0]!,sessionId:binding.sessionId,proofSha256:history.proofSha256
     },previousKeys:new Set<string>(),currentPeer,first:true as const};
 }
 const active=repair?stages:stages.slice(0,-1);
 const exchange=next.stage.key.endsWith('/correctness-exchange');
 const verification=!!factStage(next.stage.key);
 const priorPrimary=active.findLast(row=>row.stage.role==='reviewer')!;
 const priorPeer=active.findLast(row=>row.stage.role==='verifier_impact')!;
 const firstResumed=!!primary.returned?.proof.followupSha256;
 const peerPage=!repair&&next.stage.role==='verifier_impact';
 const lateVerification=peerPage&&impactExchangeStage(next.stage.key);
 const writerCheck=!repair&&next.stage.key.endsWith('/repair-scope')&&!next.dispatched;
 const checkedInterruption=!repair&&next.dispatched&&(lateVerification||'deadlineOrAuthority' in prior&&prior.deadlineOrAuthority);
 const lastPrimary=writerCheck||checkedInterruption||exchange||repair||firstResumed?reviewSegment(priorPrimary,active):Number(next.dispatched);
 const lastPeer=reviewSegment(priorPeer,active);
 const primarySource=reviewSegmentPath(primary.stage.directory,lastPrimary);
 // A cancelled first material page occupied a separate empty transport.
 // A cancelled exchange follows successful prompts in the last transport.
 const peerSegment=lastPeer+(repair||writerCheck?0:peerPage&&!lateVerification?2:1);
 const peerDestination=reviewSegmentPath(peer.stage.directory,peerSegment);
 const interrupted=!repair&&!peerPage&&next.dispatched?await interruptedReviewPage(primarySource,'resume'):null;
 if(interrupted&&(hash(interrupted.previousMessages.at(-1)!.input)!==next.stage.inputSha256||
   interrupted.binding.sessionId!==primary.returned!.proof.native.sessionId||
   interrupted.binding.threadId!==primary.returned!.proof.native.threadId||
   interrupted.binding.inputManifestSha256!==next.stage.materialSha256||
   interrupted.binding.candidate.H!==next.stage.candidate.H))fail();
 const refusal=writerCheck?await verifiedWriterChecks(primarySource,
   host.directory,host.request.aiSelections.reviewer?.executable??host.request.config.codexExecutable):null;
 if(refusal&&lastPrimary+1+refusal.digests.length>stages.length+1)fail();
 const initial=primary.stage.directory,impact=peer.stage.directory;
 const get=(d:string,name:string)=>regular(join(d,name),reviewFileBytes(name,nativeCaptureFileLimit));
 const json=async(d:string,name:string)=>JSON.parse((await get(d,name)).toString());
 const read=async(d:string)=>({input:await get(d,'stdin.ndjson'),output:await get(d,'stdout.ndjson')});
 const original=await read(initial),other=await read(impact);
 const turns=frames(original.input).filter(r=>r.method==='turn/start');
 const sealedInitial=!!repair&&lastPrimary===0;
 const binding=await json(initial,'binding.json'),boundary=sealedInitial?null:await json(initial,'native-boundary-failure.json');
 const returned=active.filter(s=>s.stage.role==='reviewer'&&!s.returned!.proof.originals['source-continuation.json']);
 const firstInterrupted=firstResumed||checkedInterruption&&lastPrimary===0;
 if(binding.run!==host.directory||binding.workspace!==prior.workspace!.workspace||
    binding.inputManifestSha256!==host.material.sha256||!binding.formalMaterialPaging||
    !sealedInitial&&((!firstInterrupted&&boundary.reason!=='formal_live_source_incomplete')||boundary.stage!=='turn_rejected'||
       canonical(boundary.turnIds)!==canonical(binding.turnIds))||
    turns.length!==returned.length+Number(firstInterrupted)||binding.turnIds.length!==turns.length||
    await exists(join(initial,'turn-'+(turns.length+1)+'-intent.json')))fail();
 const inputs=await json(initial,'inputs.json');
 if(inputs.length!==turns.length)fail();
 const primaryEvents=frames(original.output);
 for(const [i,entry] of returned.entries()){
   const {stage,returned:receipt}=entry,identity=receipt!.proof.native;
   const input=turns[i].params?.input?.[0]?.text;
   const finals=primaryEvents.filter(e=>e.method==='item/completed'&&e.params.threadId===binding.threadId&&
     e.params.turnId===identity.turnId&&e.params.item.type==='agentMessage'&&e.params.item.phase==='final_answer');
   if(identity.sessionId!==binding.sessionId||identity.threadId!==binding.threadId||identity.turnId!==binding.turnIds[i]||
      stage.materialSha256!==host.material.sha256||inputs[i]?.input!==input||hash(input)!==stage.inputSha256||
      finals.length!==1||canonical(JSON.parse(finals[0].params.item.text))!==canonical(receipt!.result))fail();
   const page=receipt!.proof.originals[primaryReviewPageFile];
   if(page&&hash(await get(stage.directory,primaryReviewPageFile))!==page.sha256)fail();
 }
 if(!firstInterrupted&&!sealedInitial){
   const last=returned.at(-1)!.returned!.proof.originals;
   for(const name of ['binding.json','reconciled-tools.json','thread.json','native-project.json','inputs.json','launch.json','executable.json']){
     if(hash(await get(initial,name))!==last[name]?.sha256)fail();
   }
   // A failed source check now precedes the live billing reads. The input
   // stream must match the sealed reply exactly, or have only the single
   // successful usage read sent before the source check by older hosts.
   const prior=last['stdin.ndjson'];
   if(!prior||hash(original.input.subarray(0,prior.bytes))!==prior.sha256)fail();
   if(original.input.length!==prior.bytes){
     const tail=frames(original.input.subarray(prior.bytes));
     if(tail.length!==1||tail[0].method!=='account/rateLimits/read'||
        primaryEvents.filter(e=>!e.method&&e.id===tail[0].id&&e.result?.ordinaryUsageAllowed===true).length!==1)fail();
   }
 }
 const sessionId=peer.returned!.proof.native.sessionId;
 const workspace=join(host.directory,'round-'+host.round+'-impact-project-worktree');
 const currentPeer=async()=>{
   if(await gitReadOnly(workspace,['rev-parse','HEAD'])!==host.request.candidate.H||
      await gitReadOnly(workspace,['status','--porcelain','--untracked-files=all']))fail();
 };
 await currentPeer();
 const expectedInputs:string[]=[],expectedReplies:string[]=[];
 if(exchange||checkedInterruption||repair||writerCheck){
   const closed=writerCheck||repair||peerPage?await closedFormalReviewThread(primarySource,'resume'):interrupted;
   if(!closed||!repair&&(exchange&&!checkedInterruption)!==!!closed.previousMessages.at(-1)?.interruptedAnswer)fail();
   const earlier=active.filter(row=>row.stage.role==='reviewer');
   const messages=closed!.previousMessages.filter(m=>m.final!==null);
   if(messages.length!==earlier.length)fail();
   for(const [i,entry] of earlier.entries()){
     const message=messages[i]!,known=entry.returned!;
     if(message.turnId!==known.proof.native.turnId||known.proof.native.sessionId!==binding.sessionId||
        hash(message.input)!==(known.proof.followupSha256??entry.stage.inputSha256)||
        canonical(JSON.parse(message.final!))!==canonical(known.result))fail();
     const attachment=known.proof.originals[primaryReviewPageFile];
     if(attachment&&hash(await get(entry.stage.directory,primaryReviewPageFile))!==attachment.sha256)fail();
   }
 }
 const launch=await json(impact,'launch.json');
 const previousPeer=active.filter(row=>row.stage.role==='verifier_impact');
 const parts=new Map<number,typeof previousPeer>();
 const cancelled:Cancellation[]=[];
 const resumedReads=new Map<number,typeof next>();
 let position=-1;
 for(const row of previousPeer){
   const segment=reviewSegment(row,active);
   const continued=!!row.returned?.proof.followupSha256;
   if(continued&&impactExchangeStage(row.stage.key)){
     if(position<0||segment!==position+1)fail();
     resumedReads.set(position,row);
   }else if(continued?segment!==position+2:segment!==position&&segment!==position+1)fail();
   position=segment;
   if(!parts.has(segment))parts.set(segment,[]);
   parts.get(segment)!.push(row);
 }
 if(lateVerification)resumedReads.set(lastPeer,next);
 let aborted:Cancellation|null=null;
 for(const [segment,late] of parts){
   const dir=reviewSegmentPath(impact,segment),wire=segment?await read(dir):other,tx=frames(wire.input),rx=frames(wire.output);
   await checkCapture(dir);
   const requests=tx.filter(r=>r.method==='session/prompt');
   const cancelledRead=resumedReads.get(segment);
   if(!late.length||requests.length!==late.length+Number(!!cancelledRead)||!cancelledRead&&!agyClosedSession(tx,rx,sessionId)||
      !ownedProcessGroupEnded((await json(dir,'process.json')).pid))fail();
   for(const [index,stage] of late.entries()){
     const saved=stage.returned!,proof=saved.proof;
     const digest=proof.followupSha256??stage.stage.inputSha256;
     if(proof.native.sessionId!==sessionId||hash(requests[index].params.prompt[0].text)!==digest)fail();
     if(proof.followupSha256&&!impactExchangeStage(stage.stage.key)){
       const original=cancelledAgyPage(reviewSegmentPath(impact,segment-1),stage.stage,workspace,launch.command,sessionId);
       if(index||original.files['stdin.ndjson']!.sha256!==proof.originals['interrupted-stdin.ndjson']?.sha256)fail();
       expectedInputs.push(original.input);cancelled.push(original);
     }
     const evidence:Record<string,Buffer>={};
     for(const name of Object.keys(proof.originals)){
       if(name==='source-continuation.json'||name==='exchange-continuation.json'||name==='interrupted-stdin.ndjson'&&proof.followupSha256)continue;
       const b=await get(name==='agy-review-input.json'?stage.stage.directory:dir,name);
       const ref=proof.originals[name];
       if(!ref||ref.bytes>b.length||hash(b.subarray(0,ref.bytes))!==ref.sha256)fail();
       evidence[name]=b.subarray(0,ref.bytes);
     }
     const closing=index===late.length-1&&!cancelledRead;
     if(closing)Object.assign(evidence,{'exit.json':await get(dir,'exit.json'),'stdin.ndjson':wire.input,'stdout.ndjson':wire.output});
     verifyFormalAgyPeer(host.request,{...stage.stage,inputSha256:digest},proof.native,evidence,saved.result.finalText,closing);
     expectedInputs.push(requests[index].params.prompt[0].text);expectedReplies.push(saved.result.finalText);
   }
   if(cancelledRead){
     const original=cancelledAgyVerification(dir,cancelledRead.stage,workspace,launch.command,sessionId,late.at(-1)!.returned!.proof);
     const key=cancelledRead.stage.key;
     const otherKey=key.replace(/\/impact-([1-3])/,(_,round)=>'/fact-'+(Number(round)-1));
     const fact=active.find(s=>s.stage.key===otherKey);
     if(!host.request.focusedVerification&&(!fact?.returned||canonical(original.other)!==canonical(fact.returned.result)))fail();
     if(cancelledRead===next&&!repair)aborted=original;
     else{
       const proof=cancelledRead.returned!.proof;
       if(!proof.followupSha256||canonical(original.files['stdin.ndjson'])!==canonical(proof.originals['interrupted-stdin.ndjson']))fail();
       cancelled.push(original);
     }
     expectedInputs.push(original.input);
   }
 }
 if(peerPage&&!lateVerification){
   aborted=cancelledAgyPage(reviewSegmentPath(impact,lastPeer+1),next.stage,workspace,launch.command,sessionId);
   expectedInputs.push(aborted.input);
 }
 if(peerPage&&!aborted)fail();
 const location=join(host.directory,'peer-history-'+randomUUID());
 await newStage(location);
 // The previous executable was verified above as an historical record.
 // For this new read resolve only the same configured entry, and pin it
 // through the read and the next resume of this peer.
 const executable=host.request.aiSelections.verifier_impact.executable;
 if(launch.command!==executable||canonical(launch.args)!=='["acp"]')fail();
 const selected=selectExternalExecutable(executable);
 const reader=new LiveProcess(location,executable,['acp'],workspace,process.env,undefined,selected,'acp');
 reader.useFormalReviewOutput();
 try{
   const agent=await reader.request('initialize',frames(other.input)[0].params,30000);
   if(agent?.protocolVersion!==1||agent.agentInfo?.name!=='Antigravity ACP Server'||
      !agent.agentCapabilities?.sessionCapabilities?.resume)fail();
   await reader.request('session/load',{sessionId,cwd:workspace,mcpServers:[]},60000);
   await reader.request('session/close',{sessionId},30000);
 }finally{await reader.close();}
 await checkCapture(location);assertExternalExecutable(selected);
 const replay=await read(location),events=frames(replay.output),methods=frames(replay.input);
 const updates=events.filter(e=>e.method==='session/update');
 const chunks=(kind:string)=>updates.filter(u=>u.params.update.sessionUpdate===kind).map(u=>u.params.update.content?.text).join('');
 if(!ownedProcessGroupEnded((await json(location,'process.json')).pid)||
    canonical(methods.map(r=>r.method))!==canonical(['initialize','session/load','session/close'])||
    !agyClosedSession(methods,events,sessionId)||updates.some(u=>u.params.sessionId!==sessionId)||
    chunks('user_message_chunk')!==expectedInputs.join('')||chunks('agent_message_chunk')!==expectedReplies.join(''))
    throw new Error('formal_resume_peer_history_changed');
 await currentPeer();
 for(const original of cancelled){
   const index=updates.findIndex(u=>u.params.update.sessionUpdate==='user_message_chunk'&&u.params.update.content?.text===original.input);
   if(index<0)fail();
   const after=updates.findIndex((u,i)=>i>index&&u.params.update.sessionUpdate==='user_message_chunk');
   if(after<0)fail();
   checkCancelledTool(updates.slice(index,after),original);
 }
 if(aborted)checkCancelledTool(updates,aborted);
 if(resumedReads.size){
   // Do not allow the same concatenated text to conceal an inserted,
   // missing or split user turn, or an answer to a cancelled prompt.
   const replies=events.filter(e=>!e.method);
   if(events.some(e=>e.method&&(e.method!=='session/update'||Object.hasOwn(e,'id')))||
      replies.length!==methods.length||replies.some((r,i)=>r.id!==methods[i].id||r.error||!r.result)||
      replies[1].result.sessionId!==undefined&&replies[1].result.sessionId!==sessionId)fail();
   const pending=new Set([...cancelled,...(aborted?[aborted]:[])].map(x=>x.input));
   const expected:string[]=[];
   let i=0;
   for(const input of expectedInputs){
     expected.push('user:'+input);
     if(!pending.has(input))expected.push('agent:'+expectedReplies[i++]);
   }
   const messages=updates.map(u=>u.params.update).filter(u=>['user_message_chunk','agent_message_chunk'].includes(u.sessionUpdate));
   const actual=messages.map(u=>(u.sessionUpdate==='user_message_chunk'?'user:':'agent:')+u.content?.text);
   if(i!==expectedReplies.length||canonical(actual)!==canonical(expected))fail();
 }
 const summary={head:host.request.candidate.H,operation:host.operation,ended,location,historySha256:hash(replay.output),
   next:repair?'round-'+host.round+'/repair-scope':next.stage.key,inputSha256:repair?repair.priorResultSha256:next.stage.inputSha256,
   sessionId,primarySession:binding.sessionId,...(refusal?{writerRefusal:refusal.digests}:{}),
   ...(aborted?{cancelled:{files:aborted.files,requestId:aborted.requestId,attachmentSha256:aborted.attachmentSha256}}:{})};
 return {initial,impact,sessionId,summary,exchange,verification,primarySource,peerDestination,repair,first:false as const,aborted,
   primarySegment:lastPrimary+1+(refusal?.digests.length??0),peerSegment,interrupted:interrupted?{
   turnId:interrupted.binding.turnIds.at(-1)!,sessionId:interrupted.binding.sessionId,proofSha256:interrupted.proofSha256
 }:null,previousKeys:new Set(active.map(s=>s.stage.key)),currentPeer:async()=>{await currentPeer();assertExternalExecutable(selected);refusal?.assertCurrent();}};
}

function checkCancelledTool(updates:any[],aborted:Cancellation){
 const index=updates.findLastIndex(u=>u.params.update.sessionUpdate==='user_message_chunk');
 const tail=updates.slice(index+1).map(u=>u.params.update);
 const calls=tail.filter(u=>u.sessionUpdate==='tool_call'),tool=calls[0];
 if(aborted.readTool){
   if(index<0||updates[index].params.update.content?.text!==aborted.input||
      tail.slice(0,-1).some(u=>!['agent_thought_chunk','usage_update'].includes(u.sessionUpdate))||
      !tail.length||canonical(tail.at(-1))!==canonical({...aborted.readTool,status:'failed'}))fail();
   return;
 }
 // Require the original closed prompt plus a fresh native replay of the
 // precise failed command. No reply was sent. Never infer this from failed alone.
 if(index<0||calls.length!==1||tail.some(u=>!['agent_thought_chunk','tool_call','usage_update','session_info_update','available_commands_update'].includes(u.sessionUpdate))||
    tool.kind!=='execute'||tool.status!=='failed'||tool.toolCallId!==aborted.permission.toolCallId||
    tool.rawInput?.CommandLine!==aborted.permission.command||canonical(tool.rawOutput)!==canonical({output:''})||
    tool.content!==undefined&&canonical(tool.content)!==canonical([{type:'content',content:{type:'text',text:''}}]))fail();
}
export type ConfirmedPageContinuation={
 seat?:'impact';
 operation:string;key:string;inputSha256:string;followupSha256:string;sessionId:string;priorTurnId:string;
 interruptedCaptureSha256:string;
};
const checkedPages=new WeakSet<ConfirmedPageContinuation>();
export function checkPageContinuation(value:ConfirmedPageContinuation){
 if(!checkedPages.has(value))throw new Error('formal_review_interruption_unconfirmed');
}
export async function confirmPeerContinuation(c:ReviewContinuation,directory:string,sessionId:string,followupSha256:string){
 if(!('aborted' in c)||!c.aborted||directory!==c.peerDestination||sessionId!==c.sessionId)return fail();
 const {summary,aborted}=c;
 const previous=directory.slice(0,-'-continued'.length);
 if(aborted.readTool){
   const attachment=join(c.initial,'..',summary.next.replace('/','-'),'agy-review-input.json');
   if(aborted.permission.path!==attachment||hash(await regular(attachment,nativeCaptureFileLimit))!==aborted.attachmentSha256||
      hash(await regular(join(summary.location,'stdout.ndjson'),reviewFileBytes('stdout.ndjson',nativeCaptureFileLimit)))!==summary.historySha256)fail();
 }
 for(const [name,ref] of Object.entries(aborted.files)){
   if(hash(await regular(join(previous,name),reviewFileBytes(name,nativeCaptureFileLimit)))!==ref.sha256)fail();
 }
 await c.currentPeer();
 const proof=Object.freeze({seat:'impact' as const,operation:summary.operation,key:summary.next,inputSha256:summary.inputSha256,
   followupSha256,sessionId,priorTurnId:String(aborted.requestId),interruptedCaptureSha256:hash(canonical(summary))});
 checkedPages.add(proof);return proof;
}
// Mint a one-stage proof only after both fresh thread/read observations
// surrounding thread/resume have independently confirmed the interrupted turn.
export async function confirmPageContinuation(continuation:ReviewContinuation,directory:string,followupSha256:string){
 const original=continuation.interrupted,summary=continuation.summary;
 if(!original||directory!==continuation.primarySource+'-continued')return fail();
 const read=(name:string)=>regular(join(directory,name),reviewFileBytes(name,nativeCaptureFileLimit));
 const binding=JSON.parse((await read('binding.json')).toString()),sent=frames(await read('stdin.ndjson'));
 const link=JSON.parse((await read('implementation-resume.json')).toString());
 if(binding.sessionId!==original.sessionId||binding.run!==join(continuation.initial,'..')||
    binding.turnIds.length||!binding.nativeResumeReplyId||sent.some(frame=>frame.method==='turn/start')||
    link.proofSha256!==original.proofSha256||link.source!==continuation.primarySource)return fail();
 await verifyCapturedImplementationResume(directory,binding,sent,await read('stdout.ndjson'));
 const proof=Object.freeze({operation:summary.operation,key:summary.next,inputSha256:summary.inputSha256,followupSha256,
   sessionId:original.sessionId,priorTurnId:original.turnId,interruptedCaptureSha256:original.proofSha256});
 checkedPages.add(proof);
 return proof;
}

// A write continuation is never a second dispatch or an analysis page.
// Mint its proof only after the same thread has answered both history probes.
export type FixContinuation=Omit<ConfirmedPageContinuation,'seat'>&{
 controllerPid:number;leaseGeneration:string;scopeSha256:string;treeSha256:string;indexSha256:string;
 previousInputSha256?:string;writerRefusal?:readonly string[];
};
const checkedFixes=new WeakSet<FixContinuation>();
export function assertFixContinuation(value:FixContinuation){
 if(!checkedFixes.has(value)||value.controllerPid!==process.pid)fail();
}
export async function confirmFixContinuation(operation:string,
 inspected:Awaited<ReturnType<typeof import('./formal-fix-closure.js').inspectInterruptedFix>>,
 directory:string,wire:string,writerRefusal?:readonly string[]){
 const followupSha256=hash(wire);
 const {primarySource,stage,native,history,lease,scopeSha256,treeSha256,indexSha256}=inspected;
 const previous=history.previousMessages.at(-1)!;
 if(directory!==reviewSegmentPath(primarySource,1+(writerRefusal?.length??0))||hash(previous.input)!==inspected.previousInputSha256||previous.final!==null||
    !stage.key.endsWith('/fix')||stage.role!=='fix'||stage.inputSha256===followupSha256)return fail();
 const read=(name:string)=>regular(join(directory,name),reviewFileBytes(name,nativeCaptureFileLimit));
 const binding=JSON.parse((await read('binding.json')).toString()),sent=frames(await read('stdin.ndjson'));
 const link=JSON.parse((await read('implementation-resume.json')).toString());
 if(binding.sessionId!==native.sessionId||binding.threadId!==native.threadId||binding.run!==history.binding.run||
    binding.workspace!==history.binding.workspace||binding.turnIds.length||!binding.nativeResumeReplyId||
    sent.some(frame=>frame.method==='turn/start'||frame.method==='thread/start')||
    link.proofSha256!==history.proofSha256||link.source!==primarySource||!link.before||
    canonical(link.writerRefusal??null)!==canonical(writerRefusal??null)||!!link.fixAccountCheck!==!!writerRefusal)return fail();
 await verifyCapturedImplementationResume(directory,binding,sent,await read('stdout.ndjson'),wire);
 inspected.check();
 const proof=Object.freeze({operation,key:stage.key,inputSha256:stage.inputSha256,followupSha256,sessionId:native.sessionId,
   ...(writerRefusal?{writerRefusal:Object.freeze([...writerRefusal])}:{}),
   previousInputSha256:inspected.previousInputSha256,priorTurnId:previous.turnId,interruptedCaptureSha256:history.proofSha256,controllerPid:process.pid,
   leaseGeneration:lease.generation,scopeSha256,treeSha256,indexSha256});
 checkedFixes.add(proof);
 return proof;
}
