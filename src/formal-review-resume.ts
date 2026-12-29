import {correctedVerification,correctionInput} from './formal-verification-correction.js';
import {endedAgyCorrectionSource} from './formal-capture-gap.js';
import {formalReviewWait} from './formal-review-wait.js';
import {verifiedWriterChecks} from './formal-review-writer.js';
import {selectExternalExecutable,assertExternalExecutable} from './external-executable.js';
import {reviewFileBytes} from './implementation-capture.js';
import {dispatchedReviewStage,factStage,impactExchangeStage,initialResumeLimit,pendingReviewSegment,reviewSegment,reviewSegmentPath} from './formal-review-segments.js';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {canonical} from './comparison.js';
import {hash} from './snapshot.js';
import {LiveProcess,checkCapture,newStage} from './live-process.js';
import {interruptedAgyVerificationFollowup,cancelledAgyMaterial,cancelledAgyPage,cancelledAgyVerification,verifyInterruptedInitialPeer,type observeInterruptedAgyPermission} from './formal-capture-gap.js';
import {agyClosedSession} from './agy-permissions.js';
import {verifyFormalAgyPeer} from './formal-peer.js';
import {exists,gitReadOnly,ownedProcessGroupEnded,regular} from './repair-workspace.js';
import {closedFormalReviewThread,interruptedReviewPage,verifyCapturedImplementationResume,nativeCaptureFileLimit} from './repair-native.js';
import type {QueueFormalRoundHost} from './formal-review-host.js';
import {primaryReviewPageFile} from './formal-review-material.js';

type InitialPeer=Awaited<ReturnType<typeof observeInterruptedAgyPermission>>;
type InitialAbort=Awaited<ReturnType<typeof verifyInterruptedInitialPeer>>&{files:InitialPeer['lane']['files'];readTool:undefined};
type MaterialAbort=ReturnType<typeof cancelledAgyMaterial>&{readTool:undefined};
type PartialVerification=ReturnType<typeof interruptedAgyVerificationFollowup>;
type Correction=ReturnType<typeof endedAgyCorrectionSource>;
type Cancellation=Correction|ReturnType<typeof cancelledAgyPage>|ReturnType<typeof cancelledAgyVerification>|InitialAbort|MaterialAbort;
const fail=():never=>{throw new Error('formal_resume_original_changed');};
const frames=(b:Buffer)=>b.toString().trim().split('\n').map(line=>JSON.parse(line));
const materialKey=(key:string)=>/^round-[1-9]\d*\/impact-material-[1-9]\d*$/.test(key);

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
   const chain=primary.dispatch?.initialContinuations??[];
   const primarySource=reviewSegmentPath(initial,chain.length);
   const history=await interruptedReviewPage(primarySource,'resume'),{binding}=history;
   if(stages.length!==1||!primary.dispatched||primary.returned||binding.run!==host.directory||
      binding.workspace!==prior.workspace!.workspace||binding.sessionId!==prior.first.lane.sessionId||
      binding.inputManifestSha256!==host.material.sha256||binding.candidate.H!==host.request.candidate.H||
      history.previousMessages.length!==chain.length+1||history.previousMessages.some(m=>m.final!==null)||
      chain.some((e,i)=>e.priorTurnId!==history.previousMessages[i]!.turnId||e.sessionId!==binding.sessionId||
        hash(history.previousMessages[i+1]!.input)!==e.followupSha256)||
      hash(history.previousMessages[0]!.input)!==primary.stage.inputSha256)fail();
   const currentPeer=async()=>{
     if(await exists(impact)||await exists(join(host.directory,'round-'+host.round+'-impact-project-worktree')))fail();
   };
   await currentPeer();
   const summary={head:host.request.candidate.H,operation:host.operation,ended,next:primary.stage.key,
     inputSha256:primary.stage.inputSha256,primarySession:binding.sessionId,firstReadback:prior.first.proof};
   return {initial,impact,summary,sessionId:undefined,exchange:false,verification:false,primarySource,
     peerDestination:impact,repair:null,primarySegment:chain.length+1,peerSegment:0,interrupted:{
       ...(!chain.length?{}:{previousInputSha256:chain.at(-1)!.followupSha256}),
       turnId:history.previousMessages.at(-1)!.turnId,sessionId:binding.sessionId,proofSha256:history.proofSha256
     },previousKeys:new Set<string>(),currentPeer,first:true as const};
 }
 const active=repair?stages:stages.slice(0,-1);
 const firstPeer='firstPeer' in prior?prior.firstPeer:undefined;
 const peerChain=peer.dispatch?.peerContinuations??[];
 if(firstPeer&&(repair||stages.length!==2||!primary.returned||peer!==next||peer.returned||!peer.dispatched||
    peer.stage.key!=='round-'+host.round+'/impact-initial'||peer.stage.role!=='verifier_impact'||
    peerChain.length>=initialResumeLimit||(peer.dispatch?.segment??0)!==peerChain.length||
    firstPeer.reason!=='formal_agy_permission_interrupted'))return fail();
 const exchangeStage=next.stage.key==='round-'+host.round+'/correctness-exchange';
 // A client refused at thread/resume never sent the exchange. Keep the
 // prepared input; only a dispatched exchange may use a follow-up prompt.
 const exchange=exchangeStage&&next.dispatched;
 const unsentExchange=!repair&&exchangeStage&&!next.dispatched;
 if(unsentExchange&&(next.returned||next.dispatch||next.stage.role!=='reviewer'||
    next.stage.materialSha256!==host.material.sha256||next.stage.candidate.H!==host.request.candidate.H||
    !primary.returned||!peer?.returned||active.some(s=>!s.dispatched||!s.returned||
      !/^round-[1-9]\d*\/(?:correctness|impact)-(?:initial|material-[1-9]\d*)$/.test(s.stage.key))))return fail();
 const verification=!!factStage(next.stage.key);
 const unsentFact=!repair&&!next.dispatched&&/\/fact-[1-3]$/.test(next.stage.key);
 if(unsentFact){
   const round=factStage(next.stage.key)!.round-1;
   const prior=active.findLast(row=>row.stage.key.startsWith('round-'+host.round+'/fact-'+round));
   if(!prior||active.at(-1)?.stage.key!==prior.stage.key.replace('/fact-','/impact-')||
      next.returned||next.dispatch||next.stage.role!=='reviewer'||next.stage.materialSha256!==host.material.sha256||
      next.stage.candidate.H!==host.request.candidate.H||active.some(s=>!s.dispatched||!s.returned))fail();
 }
 const priorPrimary=active.findLast(row=>row.stage.role==='reviewer')!;
 const priorPeer=active.findLast(row=>row.stage.role==='verifier_impact')!;
 const firstResumed=!!primary.returned?.proof.followupSha256;
 const peerPage=!repair&&next.stage.role==='verifier_impact';
 const lateVerification=peerPage&&impactExchangeStage(next.stage.key);
 const writerCheck=unsentExchange||unsentFact||!repair&&next.stage.key.endsWith('/repair-scope')&&!next.dispatched;
 const readingScope=!repair&&next.dispatched&&!next.returned&&next.stage.key==='round-'+host.round+'/repair-scope';
 let recoveredScope:(import('./repair-native.js').RecoveredScope&{segment:number;marker:Buffer;proofSha256:string})|undefined;
 const checkedInterruption=!repair&&next.dispatched&&(!!firstPeer||lateVerification||'deadlineOrAuthority' in prior&&prior.deadlineOrAuthority);
 const peerResumed=!!peer.returned?.proof.followupSha256;
 const lastPrimary=peerResumed&&!repair&&next.dispatched&&!peerPage?
   pendingReviewSegment(dispatchedReviewStage(next),active.filter(s=>s.stage.role==='reviewer')):
   writerCheck||checkedInterruption||exchange||repair||firstResumed||peerResumed?
   reviewSegment(priorPrimary,active):Number(next.dispatched);
 const lastPeer=firstPeer?peerChain.length:reviewSegment(priorPeer,active);
 const primarySource=reviewSegmentPath(primary.stage.directory,lastPrimary);
 const correction='correction' in prior?prior.correction:undefined;
 const attempts=lateVerification?next.dispatch?.verificationContinuations??[]:[];
 const ownClient=!!lateVerification&&(attempts.length?!!attempts[0]?.standalone:next.dispatch?.segment===lastPeer+1);
 const verificationBase=lastPeer+Number(ownClient);
 if(lateVerification&&(!next.dispatched||next.returned||attempts.length>=initialResumeLimit||
    !!attempts.length!==!!next.dispatch?.followupSha256||(next.dispatch?.segment??0)!==verificationBase+attempts.length||ownClient&&lateVerification.part!==1))fail();
 const previousPeer=active.filter(row=>row.stage.role==='verifier_impact');
 // A dedicated cancelled page occupies its own segment. If this prompt
 // shares a wire with earlier reports, continue immediately after it.
 let sameSegmentMaterial=false;
 if(peerPage&&next.dispatched&&materialKey(next.stage.key)){
   if(next.dispatch?.followupSha256||next.returned)fail();
   if(next.dispatch?.segment!==undefined)sameSegmentMaterial=next.dispatch.segment===lastPeer;
   else{
     const wire=await regular(join(reviewSegmentPath(peer.stage.directory,lastPeer),'stdin.ndjson'),nativeCaptureFileLimit);
     const prompts=frames(wire).filter(row=>row.method==='session/prompt');
     const count=previousPeer.filter(row=>reviewSegment(row,active)===lastPeer).length;
     if(prompts.length!==count){
       if(prompts.length!==count+1||hash(prompts.at(-1)?.params.prompt[0].text)!==next.stage.inputSha256)fail();
       sameSegmentMaterial=true;
     }
   }
   if(!sameSegmentMaterial&&(next.dispatch?.segment!==undefined&&next.dispatch.segment!==lastPeer+1||
      !next.stage.key.endsWith('/impact-material-1')))fail();
 }
 // The peer has no further input when opening a repair scope. An unsent
 // exchange still needs the next peer client, after the primary responds.
 const peerSegment=verificationBase+attempts.length+(repair||readingScope||writerCheck&&!unsentExchange&&!unsentFact?0:peerPage&&!firstPeer&&!lateVerification&&!sameSegmentMaterial?2:1);
 const peerDestination=reviewSegmentPath(peer.stage.directory,peerSegment);
 if((unsentExchange||unsentFact)&&await exists(peerDestination))fail();
 const interrupted=!repair&&!readingScope&&!peerPage&&next.dispatched?await interruptedReviewPage(primarySource,'resume'):null;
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
 const sealedInitial=!!repair&&lastPrimary===0||!!(firstPeer||peerResumed||unsentExchange||unsentFact||lateVerification)&&!firstResumed&&await exists(join(initial,'completed.json'));
 const binding=await json(initial,'binding.json'),boundary=sealedInitial?null:await json(initial,'native-boundary-failure.json');
 const returned=active.filter(s=>s.stage.role==='reviewer'&&!s.returned!.proof.originals['source-continuation.json']);
 const firstInterrupted=firstResumed||!peerPage&&checkedInterruption&&lastPrimary===0;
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
 const sessionId=firstPeer?.lane.sessionId??peer.returned!.proof.native.sessionId;
 const workspace=join(host.directory,'round-'+host.round+'-impact-project-worktree');
 const currentPeer=async()=>{
   if(await gitReadOnly(workspace,['rev-parse','HEAD'])!==host.request.candidate.H||
      await gitReadOnly(workspace,['status','--porcelain','--untracked-files=all']))fail();
 };
 await currentPeer();
 const expectedInputs:string[]=[],expectedReplies:string[]=[];
 if(exchange||checkedInterruption||repair||writerCheck||peerResumed||readingScope){
   const closed=readingScope||writerCheck||repair||peerPage||peerResumed&&!interrupted?await closedFormalReviewThread(primarySource,'resume'):interrupted;
   if(!closed||!repair&&(exchange&&!checkedInterruption)!==!!closed.previousMessages.at(-1)?.interruptedAnswer)fail();
   const earlier=active.filter(row=>row.stage.role==='reviewer');
   const messages=closed!.previousMessages.filter(m=>m.final!==null);
   if(readingScope){
     const capture=closed&&'recoveredScope' in closed?closed.recoveredScope:undefined;
     const last=messages.pop(),proof=priorPrimary.returned?.proof;
     if(!capture||!last||!proof||!lastPrimary||next.dispatch?.segment!==lastPrimary||
        next.dispatch.followupSha256||next.stage.role!=='reviewer'||next.stage.resources.length||
        last.turnId!==capture.turnId||last.input!==capture.input.input||hash(last.input)!==next.stage.inputSha256||
        capture.binding.inputManifestSha256!==host.material.sha256||capture.binding.candidate.H!==host.request.candidate.H||
        capture.binding.run!==host.directory||capture.binding.workspace!==prior.workspace!.workspace||
        reviewSegment(priorPrimary,active)!==lastPrimary||active.some(s=>!s.dispatched||!s.returned))return fail();
     for(const name of ['process.json','launch.json','executable.json','thread.json','native-project.json',
        'implementation-resume.json','stdin.ndjson','stdout.ndjson']){
       const ref=proof.originals[name],bytes=capture.originals[name];
       if(!ref||!bytes||ref.bytes>bytes.length||!name.endsWith('.ndjson')&&ref.bytes!==bytes.length||
          hash(bytes.subarray(0,ref.bytes))!==ref.sha256)fail();
     }
     const marker=host.q.formalReviews().originalReviewContinuation(host.operation,priorPrimary.stage.key);
     recoveredScope={...capture,segment:lastPrimary,marker,proofSha256:closed!.proofSha256};
   }
   if(messages.length!==earlier.length)fail();
   if(firstPeer||peerResumed){
     const chain=primary.dispatch?.initialContinuations??[],history=closed!.previousMessages;
     if(binding.threadId!==closed!.binding.threadId||binding.sessionId!==closed!.binding.sessionId||
        hash(history[0]!.input)!==primary.stage.inputSha256||
        chain.some((c,i)=>history[i]?.final!==null||history[i]?.turnId!==c.priorTurnId||
          c.sessionId!==binding.sessionId||hash(history[i+1]!.input)!==c.followupSha256))fail();
   }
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
 const executable=host.request.aiSelections.verifier_impact.executable;
 if(launch.command!==executable||canonical(launch.args)!=='["acp"]'||launch.cwd!==workspace)fail();
 const selected=selectExternalExecutable(executable);
 const peerSummary=(firstPeer:InitialPeer)=>({head:host.request.candidate.H,operation:host.operation,ended,next:peer.stage.key,
   inputSha256:peer.stage.inputSha256,sessionId,primarySession:binding.sessionId,firstPeer,
   location:join(host.directory,firstPeer.proof.name),historySha256:firstPeer.proof.files['stdout.ndjson']!.sha256});
 const originalPeer=async(info:InitialPeer):Promise<InitialAbort>=>{
   const original=await verifyInterruptedInitialPeer(host.directory,peer.stage,info.proof,info.lane);
   const {inputs,requestIds,toolPages}=original;
   // ACP request numbers are local to a transport. Match each link to
   // its own prompt and predecessor, even if the numbers are identical.
   if(info.reason!=='formal_agy_permission_interrupted'||!sessionId||original.sessionId!==sessionId||
      original.executable!==executable||hash(original.input)!==peer.stage.inputSha256||
      peer.stage.materialSha256!==host.material.sha256||
      original.attachmentSha256!==hash(await get(impact,'agy-review-input.json'))||
      inputs[0]!==original.input||inputs.length!==(info.lane.history?.prior.length??0)+1||
      inputs.length!==requestIds.length||inputs.length!==toolPages.length||inputs.length>initialResumeLimit||
      requestIds.at(-1)!==original.requestId||new Set(inputs).size!==inputs.length||
      peerChain.length!==inputs.length-Number(!!firstPeer)||
      peerChain.some((link,i)=>link.segment!==i+1||link.sessionId!==sessionId||
        link.priorTurnId!==String(requestIds[i])||link.followupSha256!==
          (i+1<inputs.length?hash(inputs[i+1]!):peer.returned?.proof.followupSha256)))fail();
   return {...original,files:info.lane.files,readTool:undefined};
 };
 // The first peer prompt never produced a report. Keep its original
 // permission decisions and resume only the same ACP session.
 if(firstPeer){
   const aborted=await originalPeer(firstPeer),summary=peerSummary(firstPeer);
   if(await exists(peerDestination)||await exists(reviewSegmentPath(primarySource,1)))fail();
   return {initial,impact,sessionId,summary,exchange:false,verification:false,primarySource,peerDestination,
     previousInputSha256:peerChain.at(-1)?.followupSha256,
     repair:null,first:false as const,firstPeer:true as const,aborted,primarySegment:lastPrimary+1,peerSegment,
     interrupted:null,previousKeys:new Set([primary.stage.key]),currentPeer:async()=>{
       await currentPeer();assertExternalExecutable(selected);
       if(canonical(await originalPeer(firstPeer))!==canonical(aborted))fail();
     }};
 }
 const parts=new Map<number,typeof previousPeer>();
 const cancelled:(Cancellation|PartialVerification)[]=[];
 const partials:PartialVerification[]=[];
 const resumedReads=new Map<number,typeof next>();
 let position=-1;
 for(const row of previousPeer){
   const segment=reviewSegment(row,active);
   const continued=!!row.returned?.proof.followupSha256;
   const material=row.returned?.proof.sameSegmentMaterial===true;
   if(material!==(row.dispatch?.sameSegmentMaterial===true)||material&&(!continued||!materialKey(row.stage.key)))fail();
   if(continued&&row.stage.key.endsWith('/impact-initial')){
     if(row!==peer||position!==-1||segment!==peerChain.length||!row.firstPeer||
        (segment>1||row.returned!.proof.peerContinuations!==undefined)&&
          canonical(row.returned!.proof.peerContinuations)!==canonical(peerChain))fail();
   }else if(continued&&(impactExchangeStage(row.stage.key)||material)){
     const links=row.dispatch?.verificationContinuations;
     const base=position+Number(!!links?.[0]?.standalone);
     if(position<0||segment!==base+(links?.length??1))fail();
     if(base!==position)parts.set(base,[]);
     resumedReads.set(base,row);
   }else if(continued?segment!==position+2:segment!==position&&segment!==position+1)fail();
   position=segment;
   if(!parts.has(segment))parts.set(segment,[]);
   parts.get(segment)!.push(row);
 }
 if(ownClient)parts.set(verificationBase,[]);
 if(lateVerification||sameSegmentMaterial)resumedReads.set(verificationBase,next);
 let aborted:Cancellation|null=null;
 for(const [segment,late] of parts){
   const dir=reviewSegmentPath(impact,segment),wire=segment?await read(dir):other,tx=frames(wire.input),rx=frames(wire.output);
   await checkCapture(dir);
   const requests=tx.filter(r=>r.method==='session/prompt');
   const cancelledRead=resumedReads.get(segment);
   const standalone=!late.length&&!!cancelledRead&&!!impactExchangeStage(cancelledRead.stage.key)&&
     (cancelledRead===next?ownClient:!!cancelledRead.dispatch?.verificationContinuations?.[0]?.standalone);
   if(!late.length&&!standalone||requests.length!==late.length+Number(!!cancelledRead)||!cancelledRead&&!agyClosedSession(tx,rx,sessionId)||
      !ownedProcessGroupEnded((await json(dir,'process.json')).pid))fail();
   for(const [index,stage] of late.entries()){
     const saved=stage.returned!,proof=saved.proof;
     const digest=proof.followupSha256??stage.stage.inputSha256;
     if(proof.native.sessionId!==sessionId||hash(requests[index].params.prompt[0].text)!==digest)fail();
     const evidence:Record<string,Buffer>={};
     if(proof.followupSha256&&stage.stage.key.endsWith('/impact-initial')){
       const info=stage.firstPeer,body=JSON.parse(requests[index].params.prompt[0].text).taskAndEvidence;
       if(!info||index||segment!==peerChain.length||body?.phase!=='continue-interrupted-initial'||
          body.originalInputSha256!==stage.stage.inputSha256||
          body.previousInputSha256!==peerChain.at(-2)?.followupSha256)return fail();
       const original=await originalPeer(info);
       for(const [i,input] of original.inputs.entries()){
         const name=i?'interrupted-stdin-'+i+'.ndjson':'interrupted-stdin.ndjson';
         evidence[name]=i?await get(reviewSegmentPath(impact,i),'stdin.ndjson'):other.input;
         expectedInputs.push(input);
         cancelled.push({...original,input,tools:original.toolPages[i]!});
       }
       evidence['source-continuation.json']=Buffer.from(canonical(peerSummary(info)));
       if(hash(evidence['source-continuation.json'])!==peerChain.at(-1)?.interruptedCaptureSha256)fail();
       for(const [name,bytes] of Object.entries(evidence)){
         const ref=proof.originals[name];
         if(bytes.length!==ref?.bytes||hash(bytes)!==ref.sha256)fail();
       }
     }else if(proof.sameSegmentMaterial){
       const body=JSON.parse(requests[index].params.prompt[0].text).taskAndEvidence;
       if(index||body?.phase!=='continue-interrupted-material'||body.originalInputSha256!==stage.stage.inputSha256||
          body.originalInput?.sha256!==proof.originals['agy-review-input.json']?.sha256)fail();
     }else if(proof.followupSha256&&!impactExchangeStage(stage.stage.key)){
       const original=cancelledAgyPage(reviewSegmentPath(impact,segment-1),stage.stage,workspace,launch.command,sessionId);
       if(index||original.files['stdin.ndjson']!.sha256!==proof.originals['interrupted-stdin.ndjson']?.sha256)fail();
       expectedInputs.push(original.input);cancelled.push(original);
     }
     for(const name of Object.keys(proof.originals)){
       if(name==='rejected-verification.json'&&stage.dispatch?.verificationCorrection)continue;
       if(Object.hasOwn(evidence,name)||name==='source-continuation.json'||name==='exchange-continuation.json'||/^interrupted-stdin(?:-[1-9]\d*)?\.ndjson$/.test(name)&&proof.followupSha256)continue;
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
     const previousProof=standalone?{}:late.at(-1)!.returned!.proof;
     const key=cancelledRead.stage.key;
     let original:Cancellation;
     const update=cancelledRead===next&&!repair?correction:cancelledRead.dispatch?.verificationCorrection;
     if(update){
       const source=endedAgyCorrectionSource(dir,cancelledRead.stage,update,previousProof);
       const fact=active.find(s=>s.stage.key===key.replace('/impact-','/fact-'));
       const body=JSON.parse(source.attachment.toString());
       if(!fact?.returned||fact.stage.role!=='reviewer'||body.batch.sha256!==fact.returned.result.batchSha256||
          update.sessionId!==sessionId||update.segment!==segment+1||source.requestId!==requests.at(-1).id)fail();
       expectedInputs.push(source.input);expectedReplies.push(source.invalidFinal);
       if(cancelledRead===next&&!repair)aborted=source;
       else{
         const saved=cancelledRead.returned!,proof=saved.proof;
         const priorDir=reviewSegmentPath(impact,update.segment);
         const wire=frames(await get(priorDir,'stdin.ndjson')).find(m=>m.method==='session/prompt').params.prompt[0].text;
         if(canonical(proof.verificationCorrection)!==canonical(update)||
            proof.originals['rejected-verification.json']?.sha256!==hash(source.invalidFinal)||
            canonical(proof.originals['interrupted-stdin.ndjson'])!==canonical(source.files['stdin.ndjson'])||
            canonical(correctedVerification(source.input,source.invalidFinal,source.attachment,wire,saved.result.finalText))!==
             canonical(saved.result.report))fail();
       }
       continue;
     }
     if(materialKey(key)){
       original={...cancelledAgyMaterial(dir,cancelledRead.stage,workspace,launch.command,sessionId,previousProof),readTool:undefined};
       if(hash(original.input)!==cancelledRead.stage.inputSha256||original.requestId!==requests.at(-1).id)fail();
     }else{
       const prior=cancelledAgyVerification(dir,cancelledRead.stage,workspace,launch.command,sessionId,previousProof);
       const part=impactExchangeStage(key);
       const fact=active.find(s=>s.stage.key===key.replace('/impact-','/fact-'));
       const batch=JSON.parse(prior.input).expectedResponse?.batchSha256;
       if(standalone){
         const selection=(await json(dir,'selection.json')).requested,selectedPeer=host.request.aiSelections.verifier_impact;
         if(selection.model!==selectedPeer.model||selection.effort!==selectedPeer.effort||
            cancelledRead.dispatch?.verificationContinuations?.[0]&&
              hash(canonical(prior.files))!==cancelledRead.dispatch.verificationContinuations[0].interruptedFilesSha256)fail();
       }
       if(!part||hash(prior.input)!==cancelledRead.stage.inputSha256||prior.requestId!==requests.at(-1).id||
          !fact?.returned||fact.stage.role!=='reviewer'||!batch||batch!==fact.returned.result.batchSha256) return fail();
       // Round zero must never expose the first seat's answer to the peer.
       // The two independent inputs match by part and batch digest only.
       if(part.round===0){
         if(prior.other!==null)fail();
       }else if(!host.request.focusedVerification){
         const otherKey=key.replace('/impact-'+part.round,'/fact-'+(part.round-1));
         const previousFact=active.find(s=>s.stage.key===otherKey);
         if(!previousFact?.returned||canonical(prior.other)!==canonical(previousFact.returned.result))fail();
       }
       original=prior;
     }
     const pending=cancelledRead===next&&!repair,chain=cancelledRead.dispatch?.verificationContinuations;
     const count=chain?(pending?chain.length:chain.length-1):0;
     if(pending)aborted=original;
     if(!pending||count)cancelled.push(original);
     expectedInputs.push(original.input);
     const proof=cancelledRead.returned?.proof;
     if(!pending&&(!proof?.followupSha256||canonical(original.files['stdin.ndjson'])!==canonical(proof.originals['interrupted-stdin.ndjson'])||
        original.attachmentSha256!==proof.originals['agy-review-input.json']?.sha256||
        !chain&&cancelledRead.dispatch?.priorTurnId!==String(original.requestId)||cancelledRead.dispatch?.sessionId!==sessionId))fail();
     // A partial answer belongs to its own prompt, never to the cancelled
     // attachment request or the subsequent complete assessment.
     let previous:PartialVerification|undefined;
     for(const [i,link] of (chain??[]).entries()){
       if(!impactExchangeStage(key)||link.segment!==segment+i+1||link.sessionId!==sessionId||
          link.priorTurnId!==String(previous?.requestId??original.requestId))fail();
       if(i>=count)break;
       const path=reviewSegmentPath(impact,link.segment);
       const partial=interruptedAgyVerificationFollowup(path,cancelledRead.stage,workspace,launch.command,sessionId,link.followupSha256);
       const envelope=JSON.parse(original.input),follow=JSON.parse(partial.input);
       if(canonical(follow)!==canonical({...envelope,taskAndEvidence:{...envelope.taskAndEvidence,
         phase:'continue-interrupted-verification',originalInputSha256:hash(original.input),instructions:follow.taskAndEvidence.instructions,
         ...(previous?{previousInputSha256:hash(previous.input),partialSha256:hash(previous.partial)}:{})}})||
          !pending&&canonical(partial.files['stdin.ndjson'])!==canonical(proof!.originals['interrupted-stdin-'+(i+1)+'.ndjson']))fail();
       previous=partial;
       if(pending)partials.push(partial);
       expectedInputs.push(partial.input);expectedReplies.push(partial.partial);
       cancelled.push(partial);
     }
     if(!pending&&previous){
       const final=JSON.parse(frames((await read(reviewSegmentPath(impact,chain!.at(-1)!.segment))).input)
         .find(m=>m.method==='session/prompt').params.prompt[0].text).taskAndEvidence;
       if(final.previousInputSha256!==hash(previous.input)||final.partialSha256!==hash(previous.partial))fail();
     }
   }
 }
 if(peerPage&&!lateVerification&&!sameSegmentMaterial){
   aborted=cancelledAgyPage(reviewSegmentPath(impact,lastPeer+1),next.stage,workspace,launch.command,sessionId);
   expectedInputs.push(aborted.input);
 }
 if(peerPage&&!aborted)fail();
 const location=join(host.directory,'peer-history-'+randomUUID());
 await newStage(location);
 // The previous executable was verified above as an historical record.
 // For this new read resolve only the same configured entry, and pin it
 // through the read and the next resume of this peer.
 const reader=new LiveProcess(location,executable,['acp'],workspace,process.env,undefined,selected,'acp');
 reader.useFormalReviewOutput();
 try{
   const agent=await reader.request('initialize',frames(other.input)[0].params,30000);
   if(agent?.protocolVersion!==1||agent.agentInfo?.name!=='Antigravity ACP Server'||
      !agent.agentCapabilities?.sessionCapabilities?.resume)fail();
   // A cold load replays all prior reports and native tools. It sends
   // no prompt. Respect the selected review wait for large histories,
   // then check the exact responses before opening either provider.
   const historyTimeout=host.request.executionKind==='native_capture'?
     formalReviewWait(host.request.config).reviewIdleTimeoutMs:60000;
   await reader.request('session/load',{sessionId,cwd:workspace,mcpServers:[]},historyTimeout);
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
   if(after<0&&original!==partials.at(-1))fail();
   checkCancelledTool(updates.slice(index,after<0?undefined:after),original);
 }
 if(aborted&&!('invalidFinal' in aborted)&&!partials.length)checkCancelledTool(updates,aborted);
 if(resumedReads.size||peerResumed){
   // Do not allow the same concatenated text to conceal an inserted,
   // missing or split user turn, or an answer to a cancelled prompt.
   const replies=events.filter(e=>!e.method);
   if(events.some(e=>e.method&&(e.method!=='session/update'||Object.hasOwn(e,'id')))||
      replies.length!==methods.length||replies.some((r,i)=>r.id!==methods[i].id||r.error||!r.result)||
      replies[1].result.sessionId!==undefined&&replies[1].result.sessionId!==sessionId)fail();
   const pending=new Set([...cancelled,...(aborted?[aborted]:[])].filter(x=>!('partial' in x)&&!('invalidFinal' in x)).map(x=>x.input));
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
 const materialFlag=sameSegmentMaterial?{sameSegmentMaterial:true as const}:{};
 const summary={head:host.request.candidate.H,operation:host.operation,ended,location,historySha256:hash(replay.output),...materialFlag,
   next:repair?'round-'+host.round+'/repair-scope':next.stage.key,inputSha256:repair?repair.priorResultSha256:next.stage.inputSha256,
   sessionId,primarySession:binding.sessionId,...(refusal?{writerRefusal:refusal.digests}:{}),
   ...(partials.length?{partialVerifications:partials.map(x=>({files:x.files,requestId:x.requestId,partialSha256:hash(x.partial)}))}:{}),
   ...(correction?{correction}:{}),
   ...(aborted&&!('invalidFinal' in aborted)?{cancelled:{files:aborted.files,requestId:aborted.requestId,attachmentSha256:aborted.attachmentSha256}}:{})};
 return {initial,impact,sessionId,summary,exchange,verification,primarySource,peerDestination,repair,first:false as const,aborted,partials,recoveredScope,...materialFlag,
   primarySegment:lastPrimary+1+(refusal?.digests.length??0),peerSegment,interrupted:interrupted?{
   turnId:interrupted.binding.turnIds.at(-1)!,sessionId:interrupted.binding.sessionId,proofSha256:interrupted.proofSha256
 }:null,previousKeys:new Set(active.map(s=>s.stage.key)),currentPeer:async()=>{await currentPeer();assertExternalExecutable(selected);refusal?.assertCurrent();}};
}

function checkCancelledTool(updates:any[],aborted:Cancellation|PartialVerification){
 if('invalidFinal' in aborted)return fail();
 const index=updates.findLastIndex(u=>u.params.update.sessionUpdate==='user_message_chunk');
 const tail=updates.slice(index+1).map(u=>u.params.update);
 const calls=tail.filter(u=>u.sessionUpdate==='tool_call'),tool=calls[0];
 if('tools' in aborted){
   if('partial' in aborted){
     const answer=tail.pop();
     if(answer?.sessionUpdate!=='agent_message_chunk'||answer.messageId!==aborted.messageId||answer.content?.text!==aborted.partial)fail();
   }
   if(index<0||updates[index].params.update.content?.text!==aborted.input||
      tail.some(u=>!['agent_thought_chunk','tool_call','usage_update','session_info_update','available_commands_update'].includes(u.sessionUpdate))||
      canonical(calls.map(item=>hash(canonical(item))))!==canonical(aborted.tools))fail();
   return;
 }
 if('readTools' in aborted){
   // A single prompt may request several ranges concurrently. Permission
   // responses are not ordered, but replay must match all started tools.
   const reads=aborted.readTools;
   if(index<0||updates[index].params.update.content?.text!==aborted.input||
      !reads.length||calls.length!==reads.length+aborted.completedReads||
      canonical(calls.map(item=>hash(canonical(item))))!==canonical(aborted.verifiedReads)||
      new Set(reads.map(t=>t.toolCallId)).size!==reads.length||
      tail.some(u=>!['agent_thought_chunk','usage_update','tool_call'].includes(u.sessionUpdate))||
      reads.some(read=>!calls.some(item=>canonical(item)===canonical({...read,status:'failed'}))))fail();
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
 seat?:'impact';previousInputSha256?:string;sameSegmentMaterial?:true;standalone?:true;interruptedFilesSha256?:string;
 operation:string;key:string;inputSha256:string;followupSha256:string;sessionId:string;priorTurnId:string;
 interruptedCaptureSha256:string;
};
const checkedPages=new WeakSet<ConfirmedPageContinuation>();
export function checkPageContinuation(value:ConfirmedPageContinuation){
 if(!checkedPages.has(value))throw new Error('formal_review_interruption_unconfirmed');
}
export async function confirmPeerContinuation(c:ReviewContinuation,directory:string,sessionId:string,followupSha256:string){
 if(c.first||!c.aborted||directory!==c.peerDestination||sessionId!==c.sessionId)return fail();
 const {summary,aborted}=c;
 const previous=directory.slice(0,-'-continued'.length);
 const sameMaterial='sameSegmentMaterial' in c&&c.sameSegmentMaterial;
 if('firstPeer' in c&&c.firstPeer||sameMaterial||'invalidFinal' in aborted||'readTools' in aborted){
   const read=async(name:string)=>regular(join(directory,name),nativeCaptureFileLimit);
   const sent=frames(await read('stdin.ndjson')),opened=sent[1],launch=JSON.parse((await read('launch.json')).toString());
   const resumed=JSON.parse((await read('session.json')).toString());
   const source=JSON.parse((await regular(join(previous,'launch.json'))).toString());
   const workspace=join(c.impact,'..',summary.next.split('/')[0]+'-impact-project-worktree');
   if(previous!==reviewSegmentPath(c.impact,c.peerSegment-1)||
      !/^[a-f0-9]{64}$/.test(followupSha256)||resumed.sessionId!==sessionId||
      launch.cwd!==workspace||launch.command!==source.command||
      sent[0]?.method!=='initialize'||opened?.method!=='session/resume'||
      canonical(opened.params)!==canonical({sessionId,cwd:workspace,mcpServers:[]})||
      sent.slice(2).some(row=>row.method!=='session/set_config_option'||row.params?.sessionId!==sessionId)||
      await exists(join(directory,'prompt-boundaries.ndjson')))fail();
   if('firstPeer' in c&&c.firstPeer&&(c.peerSegment!==c.aborted.inputs.length||
      c.previousInputSha256!==(c.peerSegment>1?hash(c.aborted.inputs.at(-1)!):undefined)||
      c.aborted.inputs.some(input=>hash(input)===followupSha256)))fail();
 }
 if('invalidFinal' in aborted){
   const attachment=join(c.initial,'..',summary.next.replace('/','-'),'agy-review-input.json');
   if(!('correction' in summary)||!summary.correction||summary.correction.followupSha256!==followupSha256||
      hash(correctionInput(aborted.input,aborted.invalidFinal,aborted.attachment))!==followupSha256||
      hash(await regular(attachment,nativeCaptureFileLimit))!==aborted.attachmentSha256||
      hash(await regular(join(summary.location,'stdout.ndjson'),reviewFileBytes('stdout.ndjson',nativeCaptureFileLimit)))!==summary.historySha256)fail();
 }
 if('readTools' in aborted){
   const attachment=join(c.initial,'..',summary.next.replace('/','-'),'agy-review-input.json');
   if(!impactExchangeStage(summary.next)||followupSha256===summary.inputSha256||
      aborted.permission.path!==attachment||aborted.readTools.some(t=>t.rawInput?.Path!==attachment)||
      hash(await regular(attachment,nativeCaptureFileLimit))!==aborted.attachmentSha256||
      hash(await regular(join(summary.location,'stdout.ndjson'),reviewFileBytes('stdout.ndjson',nativeCaptureFileLimit)))!==summary.historySha256)fail();
 }
 if(sameMaterial){
   const attachment=join(c.initial,'..',summary.next.replace('/','-'),'agy-review-input.json');
   if(!materialKey(summary.next)||!('tools' in aborted)||'inputs' in aborted||
      followupSha256===summary.inputSha256||
      hash(await regular(attachment,nativeCaptureFileLimit))!==aborted.attachmentSha256||
      hash(await regular(join(summary.location,'stdout.ndjson'),reviewFileBytes('stdout.ndjson',nativeCaptureFileLimit)))!==summary.historySha256)fail();
 }
 const partials='partials' in c?c.partials:[];
 for(const [i,entry] of [aborted,...partials].entries()){
   const path=reviewSegmentPath(c.impact,c.peerSegment-1-partials.length+i);
   for(const [name,ref] of Object.entries(entry.files)){
     if(hash(await regular(join(path,name),reviewFileBytes(name,nativeCaptureFileLimit)))!==ref.sha256)fail();
   }
 }
 if(partials.some(p=>hash(p.input)===followupSha256))fail();
 await c.currentPeer();
 const proof=Object.freeze({seat:'impact' as const,operation:summary.operation,key:summary.next,inputSha256:summary.inputSha256,
   ...('sameSegmentMaterial' in c&&c.sameSegmentMaterial?{sameSegmentMaterial:true as const}:{}),
   ...('firstPeer' in c&&c.firstPeer&&c.previousInputSha256?{previousInputSha256:c.previousInputSha256}:{}),
   ...(!partials.length&&'standalone' in aborted&&aborted.standalone?
     {standalone:true as const,interruptedFilesSha256:hash(canonical(aborted.files))}:{}),
   ...(partials.length?{previousInputSha256:hash(partials.at(-1)!.input)}:{}),
   followupSha256,sessionId,priorTurnId:String(partials.at(-1)?.requestId??aborted.requestId),interruptedCaptureSha256:hash(canonical(summary))});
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
   ...(continuation.first&&continuation.interrupted?.previousInputSha256?
      {previousInputSha256:continuation.interrupted.previousInputSha256}:{}),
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
