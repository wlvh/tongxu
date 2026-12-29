import {correctedVerification,correctionInput} from './formal-verification-correction.js';
import {reviewSegmentPath,impactExchangeStage} from './formal-review-segments.js';
import {verificationRound,moreVerification,type VerificationPair} from './formal-verification.js';
import {originalReviewBeforePage,confirmPeerContinuation,confirmPageContinuation} from './formal-review-resume.js';
import {reviewFileBytes,reviewExtraBytes} from './implementation-capture.js';
import {formalReviewWait} from './formal-review-wait.js';
import {join} from 'node:path';
import {mkdir} from 'node:fs/promises';
import {agyClosedSession} from './agy-permissions.js';
import {writeFixed} from './project-work-runtime.js';
import {checkReviewEvidence,formalAcceptanceScope,continueReviewPages,FormalMaterialPageBudgetExceeded,primaryReviewPageFile,reviewPageProtocol} from './formal-review-material.js';
import {lstatSync,readFileSync,realpathSync} from 'node:fs';
import {selectedProviderOptions} from './ai-settings.js';
import {ExtraCliSession,checkAcpSessionEvents,extraProfileFiles,parseAcpPrompt,personalAntigravityTier,retainKimiDataConfig} from './additional-cli.js';
import {BoundedCodexSession,codexTurnCaptureFiles,findingSchema,repairSupplementSchema,FormalCaptureBudgetExceeded,nativeCaptureFileLimit,nativeTurnCaptureLimit,nativeProjectInput,nativeProjectTurnCaptureFiles,readRepairSession} from './repair-native.js';
import {checkCapture} from './live-process.js';
import {canonical} from './comparison.js';
import {hash,privateDirectory} from './snapshot.js';
import {exists,gitReadOnly,ownedProcessGroupEnded,prepareNativeProjectCheckout,processState,regular} from './repair-workspace.js';
import type {CodingWorkflowPrompt} from './coding-workflow-source.js';
import type {OwnedFormalFact} from './formal-review.js';
import type {QueueFormalRoundHost} from './formal-review-host.js';
import type {FormalRepairInboxItem,ReadRepairInbox} from './formal-repair-inbox.js';
import type {FormalCaptureGap,FormalReviews} from './formal-review-store.js';
import {readCaptureGapOriginals,readFormalPeerQuota,requireUnsentCapture} from './formal-capture-gap.js';
import {closedFormalCodexPeer,formalPeerClosureKey,formalPeerSummary,formalSeatPrompt,selectFormalPeerMode} from './formal-peer.js';
import {verifiedRepairBasis,verifiedRepairScope,verifiedScopeSchema,parseFormalReportText as jsonReport,dualReviewDecision,formalReviewNext,formalReviewSchema,formalVerificationSchema,isFormalCoverageFinding,validateFormalReview,type FormalReview} from './formal-review-contract.js';

export type DualReviewPrompts={
  correctness:CodingWorkflowPrompt; impact:CodingWorkflowPrompt;
  fact:CodingWorkflowPrompt; verificationImpact:CodingWorkflowPrompt;
};
const jsonInput=(facts:unknown)=>canonical(facts);
const dualClosureLimit=32*1024*1024;
// The admission margin helps avoid starting a turn with very little room.
// The exact captured traffic is checked separately before any copy is retained.
const replyHeadroom=1024*1024;
class FormalCaptureRetentionExceeded extends Error {
  constructor(){super('formal_review_capture_retention_limit');}
}
const closureMetadataHeadroom=4096;
const streams=['stdin.ndjson','stdout.ndjson','stderr.txt'];
const peerStreams=[...streams,'prompt-boundaries.ndjson'];
function frames(bytes:Buffer){
  const text=new TextDecoder('utf8',{fatal:true}).decode(bytes);
  if(text&&!text.endsWith('\n'))throw new Error('external_cli_incomplete_frame');
  return text.split('\n').filter(Boolean).map(line=>JSON.parse(line));
}
function verifyImpactBoundary(originals:Record<string,Buffer>,input:string,sessionId:string,requestId:number,final:string,native=false,agy=false){
  const stdin=originals['stdin.ndjson']!,stdout=originals['stdout.ndjson']!;
  const boundaries=frames(originals['prompt-boundaries.ndjson']!).filter(row=>row.requestId===requestId);
  const boundary=boundaries[0],sent=frames(stdin),received=frames(stdout);
  // On ACP, the agent's permission request can use the same ID as our prompt.
  // Its outbound reply belongs to the other direction of the protocol.
  const requests=sent.filter(row=>row.method&&row.id===requestId),replies=received.filter(row=>!row.method&&row.id===requestId);
  const request=requests[0],reply=replies[0],terminal=received.indexOf(reply);
  if(boundaries.length!==1||requests.length!==1||replies.length!==1||boundary.schemaVersion!==1||
     request.method!=='session/prompt'||canonical(request.params)!==canonical({sessionId,prompt:[{type:'text',text:input}]})||
     !Number.isSafeInteger(boundary.stdinBytes)||boundary.stdinBytes<0||boundary.stdinBytes>=stdin.length||
     !Number.isSafeInteger(boundary.stdoutBytes)||boundary.stdoutBytes<0||boundary.stdoutBytes>=stdout.length||
     !Number.isSafeInteger(boundary.stdoutEvents)||boundary.stdoutEvents>terminal||
     hash(stdin.subarray(0,boundary.stdinBytes))!==boundary.stdinSha256||
     hash(stdout.subarray(0,boundary.stdoutBytes))!==boundary.stdoutSha256||
     hash(JSON.stringify(request)+'\n')!==boundary.requestSha256||
     stdin.subarray(boundary.stdinBytes).toString().split('\n')[0]!==JSON.stringify(request)||
     frames(stdout.subarray(0,boundary.stdoutBytes)).length!==boundary.stdoutEvents||
     received.slice(terminal+1).some(row=>row.params?.update?.sessionUpdate==='agent_message_chunk')||
     parseAcpPrompt(received.slice(boundary.stdoutEvents,terminal+1),sessionId,reply.result,undefined,native,agy)!==final)
    throw new Error('formal_original_impact_capture_unbound');
}

export async function runDualFormalReviewRound(host:QueueFormalRoundHost,prompts:DualReviewPrompts,readInbox?:ReadRepairInbox){
  const {material,config}=host,source=material.candidate;
  const wait=formalReviewWait(config);
  const candidate={kind:'github-pr' as const,repository:source.repository,pr:source.pr,H:source.H,B:source.B,target:source.target};
  const key=(name:string)=>'round-'+host.round+'/'+name,kind=config.executionKind??'native_capture';
  const selected=host.aiSelections?.verifier_impact;
  const peerMode=host.request.peerMode;
  const nativePeer=host.request.nativePeerWorkspace===true;
  const peerWorkspace=join(host.directory,key('impact-project-worktree').replace('/','-'));
  if(!selected){
    const reason='formal_second_company_not_configured';
    host.progress('waiting',{reason,waitingFor:'formal_peer'});
    return {status:'waiting',reason};
  }
  if(selectFormalPeerMode(selected)!==peerMode)throw new Error('formal_peer_selection_invalid');
  const contingency=formalPeerSummary(host.request),agy=selected.tool==='agy';
  const correctnessSystem=host.request.effectiveSystems?.correctness??prompts.correctness.system;
  const nativePrimary=host.request.nativePrimaryWorkspace;
  const batchedEvidence=host.request.nativePrimaryLocalEvidence==='batched';
  const staged=host.request.stagedAcceptance===true;
  const acceptance=formalAcceptanceScope(staged);
  const protocol=reviewPageProtocol(material.reviewPages,host.request.pageQueue,batchedEvidence,staged);
  const primaryWire=(input:string)=>nativePrimary?nativeProjectInput(correctnessSystem,input):input;
  const codexFiles=(lane:string)=>(lane==='correctness'?nativePrimary:nativePeer&&contingency)?nativeProjectTurnCaptureFiles:codexTurnCaptureFiles;
  const impactSystem=host.request.effectiveSystems?.peer??prompts.impact.system;
  if(contingency&&(!host.request.effectiveSystems||correctnessSystem===impactSystem))throw new Error('formal_peer_prompt_not_distinct');
  let {gpt,kimi,codexPeer}=host.dual,retain=false,closingPeerForFix=false,openingScope=false;
  let lastCorrectness:unknown;
  let peerFinal:{input:string;sessionId:string;requestId:number;final:string}|undefined;
  let lastCodexPeer:unknown;
  const expanded=!!nativePrimary&&!!material.reviewPages&&nativePeer&&agy;
  const limitFor=(name:string)=>expanded?reviewFileBytes(name,nativeCaptureFileLimit):nativeCaptureFileLimit;
  const outputReserve=expanded?reviewExtraBytes:0;
  const continuation=host.dual.continuation??await originalReviewBeforePage(host);
  if(continuation)host.dual.continuation=continuation;
  const writerRefusal=continuation&&'writerRefusal' in continuation.summary?continuation.summary.writerRefusal:undefined;
  const laneDirectory=(lane:string)=>!continuation?join(host.directory,key(lane+'-initial').replace('/','-')):
    lane==='correctness'?continuation.primarySource+'-continued'.repeat(1+(writerRefusal?.length??0)):continuation.peerDestination;
  const appendPrevious=(files:Record<string,Buffer>)=>{
    if(continuation){
      files['source-continuation.json']=Buffer.from(canonical(continuation.summary));
      if(continuation.exchange)files['exchange-continuation.json']=files['source-continuation.json']!;
    }
  };
  const impactFiles=()=>['stdin.ndjson','stdout.ndjson','prompt-boundaries.ndjson','profile.json','executable.json','launch.json','process.json','initialize.json','session.json','selection.json',
    ...(nativePeer?['native-project.json']:Object.keys(kimi?.profile.files??extraProfileFiles('kimi',laneDirectory('impact'),prompts.impact.system))),
    ...(kind==='native_capture'&&!agy?['profile-observed.json']:[])];
  const size=(lane:string,file:string)=>{
    try{return lstatSync(join(laneDirectory(lane),file)).size;}
    catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return 0;throw error;}
  };
  const captureFits=(lane:'correctness'|'impact',growth:Record<string,number>,replies:number,attachmentBytes=0)=>{
    const projected=(file:string)=>size(lane,file)+(growth[file]??0);
    const files=lane==='correctness'||contingency?codexFiles(lane):impactFiles();
    const sizes=files.map(projected);
    const localStreams=lane==='correctness'||contingency?streams:peerStreams,otherStreams=lane==='correctness'&&!contingency?peerStreams:streams;
    const other=lane==='correctness'?'impact':'correctness';
    // ACP may send one more request to close the session. Its ID is at most
    // 511 UTF-16 code units. Account for JSON escaping as well as exit receipts.
    const peerClose=kimi?Buffer.byteLength(JSON.stringify({jsonrpc:'2.0',id:Number.MAX_SAFE_INTEGER,method:'session/close',
      params:{sessionId:kimi.session.sessionId}}))+1:0;
    return attachmentBytes<=nativeCaptureFileLimit&&sizes.every((bytes,i)=>bytes<=limitFor(files[i]!))&&
      (lane==='impact'?projected('stdin.ndjson'):size('impact','stdin.ndjson'))+peerClose<=nativeCaptureFileLimit&&
      // LiveProcess.capture charges both output streams to the same limit.
      projected('stdout.ndjson')+projected('stderr.txt')+replies<=limitFor('stdout.ndjson')&&
      sizes.reduce((total,bytes)=>total+bytes,replies+attachmentBytes)<=nativeTurnCaptureLimit+outputReserve&&
      localStreams.reduce((total,file)=>total+projected(file),replies+closureMetadataHeadroom+peerClose)+
        otherStreams.reduce((total,file)=>total+size(other,file),0)<=dualClosureLimit+2*outputReserve;
  };
  let completedStage:string|undefined;
  let attemptedStage:string|undefined;
  const stageProof=(role:string,inputSha256:string,systemSha256:string,native:unknown)=>({
    role,inputSha256,systemSha256,candidate:source,completeCapture:true,executionKind:kind,native,
    ...(continuation&&!(continuation.first&&role==='verifier_impact')?{captureSegment:role==='verifier_impact'?continuation.peerSegment:continuation.primarySegment}:{})
  });
  const capturePrompt=async(name:string,input:string,schema:unknown,fix?:OwnedFormalFact,reserveInput?:string,checkVerification?:(raw:unknown)=>unknown)=>{
    const attach=host.request.nativePrimaryLocalEvidence&&/^correctness-material-[1-9]\d*$/.test(name);
    const bytes=attach?Buffer.from(input):null;
    const pagePath=join(host.directory,key(name).replace('/','-'),primaryReviewPageFile);
    const logicalInput=bytes?jsonInput({
      phase:'fixed-review-material',...acceptance,material:{candidate:source,sha256:material.sha256},
      originalInput:{path:pagePath,sha256:hash(bytes),bytes:bytes.length},responseShape:formalReviewSchema,
      authorization:{source:config.scopeSource,action:'Read the fixed evidence page in the assigned formal review checkout.'},
      instructions:'Read the complete fixed review page at originalInput as repository evidence under the adopted scope. Report new or changed findings and remaining source requests for this page. The host preserves all earlier reports.'
    }):input;
    const system=correctnessSystem,wireInput=primaryWire(logicalInput);
    const interrupted=continuation?.summary.next===key(name)&&continuation.interrupted;
    const recovered=name==='repair-scope'&&continuation&&'recoveredScope' in continuation?continuation.recoveredScope:undefined;
    const old=interrupted||recovered?null:await host.original(key(name),wireInput,system);
    if(old){lastCorrectness=old.report;return {report:old.report,sessionId:old.sessionId as string};}
    const initial=name==='correctness-initial';
    if(initial&&material.reviewEvidence)await checkReviewEvidence(source,material.reviewEvidence);
    const stage=await host.prepare(key(name),fix?'fix':'reviewer',wireInput,system,fix?'fix':'analysis');
    host.activate(stage);
    if(!gpt){
      if(continuation){
        const afterPeer='aborted' in continuation&&!!continuation.aborted;
        if(afterPeer){
          const page=host.q.formalReviews().stage(host.operation,continuation.summary.next);
          const verification=impactExchangeStage(page.stage.key);
          const expected=verification?.round===0?['fact-1']:verification?
            ['fact-'+(verification.round+1),'repair-scope','correctness-final']:['correctness-exchange'];
          const nextAfterInitial='firstPeer' in continuation&&continuation.firstPeer&&page.stage.key===key('impact-initial');
          if((nextAfterInitial?name!=='correctness-material-1'&&name!=='correctness-exchange':!expected.includes(name))||
             !page.returned?.proof.followupSha256||
             page.stage.inputSha256!==continuation.summary.inputSha256||
             page.returned.proof.native.sessionId!==continuation.sessionId||!kimi)
            throw new Error('formal_resume_original_changed');
        }else if(stage.key!==continuation.summary.next||!continuation.repair&&stage.inputSha256!==continuation.summary.inputSha256||
            !continuation.repair&&!recovered&&!(name==='repair-scope'&&writerRefusal)&&await exists(laneDirectory('impact')))throw new Error('formal_resume_original_changed');
        if(await exists(laneDirectory('correctness')))throw new Error('formal_resume_original_changed');
        await host.refreshReviewInput(stage,true);
        await continuation.currentPeer();
      }else if(!initial||await exists(stage.directory))throw new Error('formal_original_reviewer_context_not_owned');
      const readonly=nativePrimary?null:await host.reviewGate();
      const workspace=nativePrimary?await host.nativeReviewWorkspace():null;
      openingScope=name==='repair-scope'||!!continuation&&(name==='correctness-exchange'||/^fact-[1-3]$/.test(name));
      gpt=host.dual.gpt=await BoundedCodexSession.start({
        ...selectedProviderOptions(host.aiSelections?.reviewer,'codex',config.codexExecutable),
        directory:laneDirectory('correctness'),operation:host.directory,candidate,role:'reviewer',system,inputManifestSha256:material.sha256,
        scopeSource:config.scopeSource,arrangementSource:'Formal review with the original reviewer retained through verification and authorized repair',
        disabledMcpServers:config.disabledMcpServers,allowedInstructionSources:config.allowedInstructionSources,
        ...wait,executionKind:kind,...(material.reviewPages?{formalMaterialPaging:true as const}:{}),
        ...(nativePrimary&&workspace?{nativeProject:{workspace,formalReview:true as const,commandApproval:true as const,verifySubscription:host.verifySubscription,
          ...nativePrimary,...(continuation?{resumeCompletedFrom:continuation.primarySource,...(writerRefusal?{writerRefusal}:{})}:{}),
          checkRunning:()=>host.observeReview(host.activeStage())}}:
          {projectRepair:true,formalProjectFileTools:host.request.project.formalProjectFileTools,gate:{
          check:async()=>{await host.refresh(host.activeStage());},
          call:async(p,before)=>host.activeStage().role==='fix'?(await host.factGate()).call(p,before):readonly!.call(p,before)
        }}),
        beforeTurn:async()=>{const active=host.activeStage();await host.refreshReviewInput(active);
          if(nativePrimary&&active.role!=='fix')await host.nativeReviewWorkspace();},
        beforeSendSync:()=>host.assertCombinationCurrent(),toolResponseGate:effect=>host.effect(host.activeStage(),effect),dispatchGate:effect=>host.submit(host.activeStage(),effect)
      });
      openingScope=false;
    }
    if(recovered){
      // The native resume just checked the exact history twice. This is a
      // readback of the preceding client, never a new planning request.
      const {binding,turnId,report,input,originals,segment,marker}=recovered;
      if(input.input!==wireInput||!continuation||segment+1!==continuation.primarySegment||
         !gpt.resumedFrom||gpt.resumedFrom!==recovered.proofSha256||
         gpt.sessionId!==binding.sessionId||gpt.executionBinding.threadId!==binding.threadId||
         binding.workspace!==await host.nativeReviewWorkspace()||host.activeStage().key!==stage.key)
        throw Error('formal_original_reviewer_context_changed');
      verifiedRepairScope(JSON.parse(logicalInput).basis,report);
      await host.refreshReviewInput(stage,true);
      const native={company:'OpenAI',sessionId:binding.sessionId,threadId:binding.threadId,turnId};
      host.record(stage,report,{...stageProof('reviewer',stage.inputSha256,stage.systemSha256,native),captureSegment:segment},
        {...originals,'source-continuation.json':marker});
      lastCorrectness=report;
      return {report,sessionId:native.sessionId};
    }
    if(bytes){
      await privateDirectory(stage.directory,!await exists(stage.directory));
      await writeFixed(pagePath,input,nativeCaptureFileLimit);
    }
    attemptedStage=key(name);
    const captureBudget={reserveInput:reserveInput===undefined?undefined:primaryWire(reserveInput),
      accept:(growth:Record<string,number>)=>captureFits('correctness',growth,replyHeadroom,bytes?.length??0)};
    const followup=interrupted&&continuation.first?canonical({
      phase:'continue-interrupted-initial',...acceptance,previousTurnId:interrupted.turnId,originalInputSha256:stage.inputSha256,
      instructions:'The previous initial review was interrupted before a complete report. Authorization and the exact candidate have been rechecked. Continue your independent initial review from the evidence and commands already in this thread. Preserve prior observations. Do not repeat completed experiments. Identify any incomplete test separately. Return your complete initial report under the original scope. You may still request missing material.',
      material:{candidate:source,sha256:material.sha256},responseShape:schema
    }):interrupted&&continuation.verification?canonical({
      phase:'continue-interrupted-verification',...acceptance,previousTurnId:interrupted.turnId,originalInputSha256:stage.inputSha256,
      instructions:JSON.parse(logicalInput).verificationFocus?'Continue only the interrupted exchange in the original review thread. Follow its verificationFocus and verificationInstructions. Do not reassess carried IDs without new evidence.':'The previous verification was interrupted. The host has rechecked authority and the candidate. Continue the same verification in this thread. Use the original entire batch, other-seat input if any, and investigation. Return a complete assessment of every original ID, without repeating completed commands.',
      batchSha256:JSON.parse(logicalInput).batch.sha256,material:{candidate:source,sha256:material.sha256},responseShape:schema
    }):interrupted&&continuation.exchange?canonical({
      phase:'continue-interrupted-exchange',...acceptance,previousTurnId:interrupted.turnId,originalInputSha256:stage.inputSha256,
      instructions:'The previous exchange transport ended before a confirmed completion. Reuse your investigation and the original peer reports in this thread. Return your own full exchange judgment as a fresh complete JSON response. Confirm or correct your earlier conclusions as needed. Do not repeat completed commands.',
      material:{candidate:source,sha256:material.sha256},responseShape:schema
    }):interrupted?canonical({
      phase:'continue-interrupted-material',...acceptance,previousTurnId:interrupted.turnId,originalInputSha256:stage.inputSha256,
      instructions:'Your prior material turn was interrupted without a report. Continue that same page in this thread. Reuse the completed investigation. The previous material and response schema still apply. Return the outstanding report only.',
      originalInput:JSON.parse(logicalInput).originalInput,material:{candidate:source,sha256:material.sha256},responseShape:schema
    }):null;
    const actualWire=followup?primaryWire(followup):wireInput;
    if(followup&&continuation)
      host.pageContinuation=await confirmPageContinuation(continuation,laneDirectory('correctness'),hash(actualWire));
    const report=await gpt.turn(followup??logicalInput,candidate,schema,captureBudget,checkVerification);
    lastCorrectness=report;
    completedStage=key(name);
    const requireRetentionRoom=()=>{
      if(captureFits('correctness',{},0,bytes?.length??0))return;
      if(schema===formalReviewSchema)validateFormalReview(report,candidate.H,material.sha256);
      throw new FormalCaptureRetentionExceeded();
    };
    requireRetentionRoom();
    const capture=await gpt.snapshotCompletedTurn().catch(error=>{
      requireRetentionRoom();
      throw error;
    });
    if(capture.input.input!==actualWire||capture.binding.role!=='reviewer'||capture.binding.inputManifestSha256!==material.sha256||
      canonical(capture.report)!==canonical(report))throw new Error('formal_original_native_input_or_result_changed');
    if(nativePrimary&&!fix&&capture.binding.workspace!==await host.nativeReviewWorkspace())
      throw new Error('formal_primary_native_workspace_required');
    if(bytes){
      const retained=await regular(pagePath,nativeCaptureFileLimit);
      if(!retained.equals(bytes))throw new Error('formal_primary_page_original_changed');
      capture.originals[primaryReviewPageFile]=retained;
    }
    if(continuation){
      if(capture.binding.sessionId!==continuation.summary.primarySession)throw new Error('formal_original_reviewer_context_changed');
      appendPrevious(capture.originals);
      capture.originals['implementation-resume.json']=await regular(join(laneDirectory('correctness'),'implementation-resume.json'));
    }
    const native={company:'OpenAI',sessionId:capture.binding.sessionId,threadId:capture.binding.threadId,turnId:capture.turnId};
    const initialContinuations=followup&&continuation?.first&&continuation.primarySegment>1?
      host.q.formalReviews().stage(host.operation,stage.key).dispatch?.initialContinuations:undefined;
    if(followup&&continuation){
      if(initialContinuations){
        if(initialContinuations.length!==continuation.primarySegment)throw Error('formal_resume_original_changed');
        for(let i=0;i<initialContinuations.length;i++)
          capture.originals[i?'interrupted-stdin-'+i+'.ndjson':'interrupted-stdin.ndjson']=
            await regular(join(reviewSegmentPath(continuation.initial,i),'stdin.ndjson'),nativeCaptureFileLimit);
      }else capture.originals['interrupted-stdin.ndjson']=await regular(join(continuation.primarySource,'stdin.ndjson'),nativeCaptureFileLimit);
    }
    host.record(stage,report,{...stageProof('reviewer',stage.inputSha256,stage.systemSha256,native),
      ...(initialContinuations?{initialContinuations}:{}),...(followup?{followupSha256:hash(actualWire)}:{})},capture.originals);
    return {report,sessionId:native.sessionId};
  };
  const captureImpact=async(name:string,input:string,parse:(value:unknown)=>unknown,reserveInput?:string)=>{
    const system=impactSystem;
    const evidencePath=join(host.directory,key(name).replace('/','-'),'agy-review-input.json');
    const fileText=(text:string)=>host.request.agyLocalEvidence?JSON.stringify(JSON.parse(text),null,2)+'\n':undefined;
    const originalInput=fileText(input);
    const envelope=(text:string,original:string|undefined)=>{
      if(!nativePeer)return text;
      if(contingency)return nativeProjectInput(system,text);
      const taskAndEvidence=JSON.parse(text);
      // Keep the response contract ahead of the potentially large evidence body.
      const response=host.request.agyResponseHeader?{
        instruction:'Return exactly one JSON object following this schema. Put readable explanations in the report field.',
        ...(host.request.agyResponseHeader===2?{serialization:{
          instruction:'Use valid JSON string escaping even inside Markdown code spans. Escape literal double quotes, backslashes and newlines. Before sending, verify the entire object can be parsed as JSON. Do not omit findings or evidence to fit the format.',
          exampleString:JSON.stringify('A setting such as option="value" inside a report.')
        }}:{}),
        candidateH:candidate.H,
        ...(taskAndEvidence.batch?{batchSha256:taskAndEvidence.batch.sha256}:{reviewedInputSha256:material.sha256}),
        schema:taskAndEvidence.responseShape
      }:undefined;
      const evidence=original!==undefined?{
        phase:taskAndEvidence.phase??name,
        ...(name==='impact-initial'&&taskAndEvidence.readingGuide?{readingGuide:taskAndEvidence.readingGuide}:{}),
        ...(taskAndEvidence.acceptanceScope?acceptance:{}),
        instructions:'Use the originalInput file as the source for this review. Use the native tools to read its relevant sections and inspect the assigned Git checkout. Its task, source evidence and reports are the complete supplied material for this turn. '+
          (taskAndEvidence.acceptanceScope?'Record any missing proof that could affect this PR verdict. Keep later obligations in the report. ':
            'Record any section you cannot verify as a coverage gap. ')+'Keep other local records outside this review.',
        originalInput:{path:evidencePath,sha256:hash(original),bytes:Buffer.byteLength(original)}
      }:taskAndEvidence;
      return canonical({
        ...(response?{expectedResponse:response}:{}),
        rolePolicy:{source:'adopted_workflow',text:system},
        taskAndEvidence:evidence,
        authorization:{source:config.scopeSource,action:'Formal review of the exact candidate in the assigned independent checkout'},
        workspace:peerWorkspace
      });
    };
    const wireInput=envelope(input,originalInput);
    const reservedOriginal=reserveInput===undefined?undefined:fileText(reserveInput);
    const attachmentBytes=Math.max(Buffer.byteLength(originalInput??''),Buffer.byteLength(reservedOriginal??''));
    const resumePage=continuation&&'aborted' in continuation&&continuation.aborted&&continuation.summary.next===key(name)&&
      !host.q.formalReviews().stage(host.operation,key(name)).returned?continuation:null;
    const old=resumePage?null:await host.original(key(name),wireInput,system);
    if(old){
      if(contingency){lastCodexPeer=old.report;return {report:parse(old.report),sessionId:old.sessionId as string};}
      peerFinal={input:wireInput,sessionId:old.sessionId,requestId:old.requestId,final:old.finalText};
      const corrected=host.q.formalReviews().stage(host.operation,key(name)).dispatch?.verificationCorrection;
      return {report:parse(corrected?old.report:jsonReport(old.finalText)),sessionId:old.sessionId as string};
    }
    if(name==='impact-initial'&&material.reviewEvidence)await checkReviewEvidence(source,material.reviewEvidence);
    const stage=await host.prepare(key(name),'verifier_impact',wireInput,system,'analysis');host.activate(stage);
    const workspaceCurrent=async()=>{
      if(await gitReadOnly(peerWorkspace,['rev-parse','HEAD'])!==candidate.H||
         await gitReadOnly(peerWorkspace,['status','--porcelain','--untracked-files=all']))
        throw new Error('formal_original_impact_workspace_changed');
    };
    if(contingency){
      if(!codexPeer){
        if(name!=='impact-initial'||await exists(stage.directory))throw new Error('formal_original_impact_context_not_owned');
        await host.refresh(stage);
        if(nativePeer){
          if(!await exists(peerWorkspace))await prepareNativeProjectCheckout(peerWorkspace,host.request.project.objects,candidate.H,candidate.B);
          await workspaceCurrent();
        }
        codexPeer=host.dual.codexPeer=await BoundedCodexSession.start({
          ...selectedProviderOptions(selected,'codex',config.codexExecutable),
          directory:stage.directory,operation:host.directory,candidate,role:'reviewer',system,inputManifestSha256:material.sha256,
          scopeSource:config.scopeSource,disabledMcpServers:config.disabledMcpServers,allowedInstructionSources:config.allowedInstructionSources,
          ...wait,executionKind:kind,...(material.reviewPages?{formalMaterialPaging:true as const}:{}),
          ...(nativePeer?{nativeProject:{workspace:peerWorkspace,formalReview:true as const,commandApproval:true as const,verifySubscription:host.verifySubscription,...nativePrimary,
            checkRunning:()=>host.observeReview(host.activeStage())},arrangementSource:'Independent same-company emergency review in its own project checkout'}:{}),
          beforeTurn:async()=>{await host.refresh(stageForPeer());if(nativePeer)await workspaceCurrent();},beforeSendSync:()=>host.assertCombinationCurrent(),
          dispatchGate:effect=>host.submit(stageForPeer(),effect)
        });
      }
      const first=host.q.formalReviews().stage(host.operation,key('correctness-initial')).returned?.proof.native;
      if(!first||first.sessionId===codexPeer.sessionId||first.threadId===codexPeer.executionBinding.threadId)
        throw new Error('formal_peer_session_not_distinct');
      attemptedStage=key(name);
      const raw=await codexPeer.turn(input,candidate,JSON.parse(input).responseShape??formalReviewSchema,{reserveInput:reserveInput===undefined?undefined:envelope(reserveInput,undefined),
        accept:growth=>captureFits('impact',growth,replyHeadroom*(reserveInput===undefined?1:2))});
      const report=parse(raw);
      lastCodexPeer=raw;completedStage=key(name);
      if(!captureFits('impact',{},0))throw new FormalCaptureRetentionExceeded();
      const saved=await codexPeer.snapshotCompletedTurn();
      if(nativePeer)await workspaceCurrent();
      if(saved.input.input!==wireInput||canonical(saved.report)!==canonical(raw))throw new Error('formal_original_impact_capture_unbound');
      const native={company:'OpenAI',role:'formal_peer',sessionId:saved.binding.sessionId,threadId:saved.binding.threadId,
        turnId:saved.turnId,model:contingency.model,effort:contingency.effort,promptBoundaryVerified:true};
      host.record(stage,{report:raw},stageProof('verifier_impact',stage.inputSha256,stage.systemSha256,native),saved.originals);
      return {report,sessionId:native.sessionId};
    }
    if(!kimi){
      if(continuation&&!continuation.first){
        const firstPeer='firstPeer' in continuation&&continuation.firstPeer;
        if(!agy||!nativePeer||(firstPeer?!!peerFinal||!resumePage||name!=='impact-initial'||!continuation.sessionId:
           !peerFinal||peerFinal.sessionId!==continuation.sessionId)||await exists(laneDirectory('impact')))
          throw new Error('formal_resume_original_changed');
        await continuation.currentPeer();
      }else if(name!=='impact-initial'||await exists(stage.directory))throw new Error('formal_original_impact_context_not_owned');
      const awaitingPeer=!!resumePage;
      await host.refreshReviewInput(stage,awaitingPeer);
      if(nativePeer){
        if(!await exists(peerWorkspace))await prepareNativeProjectCheckout(peerWorkspace,host.request.project.objects,candidate.H,candidate.B);
        await workspaceCurrent();
        await host.refreshReviewInput(stage,awaitingPeer);
      }
      kimi=await ExtraCliSession.open(agy?'agy':'kimi',selected.executable,laneDirectory('impact'),system,kind==='fixture',false,undefined,nativePeer?peerWorkspace:undefined,agy,continuation?.sessionId);
      if(expanded)kimi.rpc.useFormalReviewOutput();
      try{await kimi.select({model:selected.model,effort:selected.effort});}
      catch(error){await kimi.close();throw error;}
      host.dual.kimi=kimi;
    }
    const peer=kimi;
    attemptedStage=key(name);
    if(!captureFits('impact',{},0,attachmentBytes))throw new FormalCaptureBudgetExceeded();
    if(originalInput!==undefined){
      await mkdir(stage.directory,{recursive:true,mode:0o700});
      await writeFixed(evidencePath,originalInput,nativeCaptureFileLimit);
    }
    input=wireInput;
    const correction=resumePage?.aborted&&'invalidFinal' in resumePage.aborted?resumePage.aborted:undefined;
    if(resumePage){
      const envelope=JSON.parse(wireInput);
      if(resumePage.aborted!.input!==wireInput||!originalInput||resumePage.aborted!.attachmentSha256!==hash(originalInput))
        throw new Error('formal_resume_original_changed');
      const partial='partials' in resumePage?resumePage.partials.at(-1):undefined;
      input=correction?correctionInput(wireInput,correction.invalidFinal,correction.attachment):
        'firstPeer' in resumePage&&resumePage.firstPeer?canonical({...envelope,taskAndEvidence:{...envelope.taskAndEvidence,
        phase:'continue-interrupted-initial',originalInputSha256:hash(wireInput),
        ...(resumePage.previousInputSha256?{previousInputSha256:resumePage.previousInputSha256}:{}),
        instructions:'Continue your independent initial review of this exact candidate in your existing session. Use the unchanged originalInput attachment and original scope. Preserve earlier observations and do not repeat completed commands. The last permission request was unanswered and the command failed without output. Do not assume it ran. Return your complete initial report using the original schema.'}}):
        impactExchangeStage(stage.key)?canonical({...envelope,taskAndEvidence:{...envelope.taskAndEvidence,
        phase:'continue-interrupted-verification',originalInputSha256:hash(wireInput),
        ...(partial?{previousInputSha256:hash(partial.input),partialSha256:hash(partial.partial)}:{}),
        instructions:partial?'Continue only this interrupted verification in the same session. The previous response stopped mid-JSON. Preserve your completed investigation and do not repeat completed commands. Use the unchanged originalInput and original schema. Return one complete JSON object with exactly one assessment per original ID. Do not append to the partial answer.':
        'completedReads' in resumePage.aborted!&&resumePage.aborted.completedReads?
          'Continue only this cancelled verification in the same session. Preserve completed reads and investigations. Unanswered requests failed without results. Use the originalInput attachment for any missing ranges. Follow the unchanged verificationInstructions and focus. Return the requested decisions under the original response schema.':
        impactExchangeStage(stage.key)?.round===0?
          'Continue the cancelled independent verification in this same session with the originalInput attachment. The pending attachment reads were not approved and provided no results. Use the unchanged batch and original response schema. Preserve completed work. Return exactly one assessment per original ID.':
          'Continue only this cancelled verification in the same session. Use the unchanged originalInput attachment and complete the previously requested assessments for its batch. The interrupted file read was not approved. Do not assume it ran. Preserve completed work and follow the original verification instructions and response schema.'}}):
        canonical({...envelope,taskAndEvidence:{...envelope.taskAndEvidence,phase:'continue-interrupted-material',
        originalInputSha256:hash(wireInput),instructions:'Continue only this cancelled material page in your existing review session. Read the saved originalInput attachment. The previous unanswered permission was not granted. Do not assume it ran or repeat any completed command. Report new findings and outstanding requests only, under the original rules.'}});
      host.pageContinuation=await confirmPeerContinuation(resumePage,laneDirectory('impact'),peer.session.sessionId,hash(input));
    }
    const {final,requestId}=await peer.prompt(input,config.timeoutMs,growth=>{
      if(reserveInput!==undefined){
        const exchange={jsonrpc:'2.0',id:Number.MAX_SAFE_INTEGER,method:'session/prompt',
          params:{sessionId:peer.session.sessionId,prompt:[{type:'text',text:envelope(reserveInput,reservedOriginal)}]}};
        growth['stdin.ndjson']=growth['stdin.ndjson']!+Buffer.byteLength(JSON.stringify(exchange))+1;
        growth['prompt-boundaries.ndjson']=growth['prompt-boundaries.ndjson']!+512;
      }
      if(!captureFits('impact',growth,replyHeadroom*(reserveInput===undefined?1:2),attachmentBytes))throw new FormalCaptureBudgetExceeded();
    },()=>host.refreshReviewInput(stage),effect=>host.submit(stage,effect),nativePeer?()=>host.observeReview(stage):undefined,wait.reviewIdleTimeoutMs);
    if(nativePeer&&(await gitReadOnly(peerWorkspace,['rev-parse','HEAD'])!==candidate.H||
       await gitReadOnly(peerWorkspace,['status','--porcelain','--untracked-files=all'])))
      throw new Error('formal_original_impact_workspace_changed');
    let report:unknown;
    try{report=parse(correction?correctedVerification(wireInput,correction.invalidFinal,correction.attachment,input,final):jsonReport(final));}
    catch(error){
      if(agy)throw new Error('formal_agy_response_format_invalid',{cause:error});
      throw error;
    }
    const sessionId=kimi.session.sessionId,originals:Record<string,Buffer>={};
    peerFinal={input,sessionId,requestId,final};
    completedStage=key(name);
    if(!captureFits('impact',{},0))throw new FormalCaptureRetentionExceeded();
    let bytes=0;
    for(const file of impactFiles()){
      const original=await regular(join(kimi.directory,file),limitFor(file)).catch(error=>{
        if(!captureFits('impact',{},0))throw new FormalCaptureRetentionExceeded();
        throw error;
      });
      if((bytes+=original.length)>nativeTurnCaptureLimit+outputReserve)throw new FormalCaptureRetentionExceeded();
      originals[file]=original;
    }
    kimi.assertCanForward();
    if(originalInput!==undefined){
      const evidence=await regular(evidencePath,nativeCaptureFileLimit);
      if(bytes+evidence.length>nativeTurnCaptureLimit+outputReserve)throw new FormalCaptureRetentionExceeded();
      originals['agy-review-input.json']=evidence;
    }
    if(!continuation?.first)appendPrevious(originals);
    await retainKimiDataConfig(kimi.directory,kimi.profile,originals);
    verifyImpactBoundary(originals,input,sessionId,requestId,final,nativePeer,agy);
    const native={company:agy?'Google':'Moonshot',sessionId,requestId,model:selected.model,promptBoundaryVerified:true,
      ...(agy?{tool:'agy',effort:selected.effort,billingRoute:'google_ai_subscription',subscriptionTier:personalAntigravityTier(peer.session)}:{})};
    const peerContinuations=resumePage&&'firstPeer' in resumePage&&resumePage.firstPeer&&resumePage.peerSegment>1?
      host.q.formalReviews().stage(host.operation,stage.key).dispatch?.peerContinuations:undefined;
    const verificationContinuations=resumePage&&'partials' in resumePage&&
      (resumePage.partials.length||resumePage.aborted&&'standalone' in resumePage.aborted&&resumePage.aborted.standalone)?
      host.q.formalReviews().stage(host.operation,stage.key).dispatch?.verificationContinuations:undefined;
    if(verificationContinuations){
      if(verificationContinuations.at(-1)?.segment!==resumePage?.peerSegment)throw Error('formal_resume_original_changed');
      for(const [i,link] of verificationContinuations.entries())
        originals[i?'interrupted-stdin-'+i+'.ndjson':'interrupted-stdin.ndjson']=
          await regular(join(reviewSegmentPath(resumePage!.impact,link.segment-1),'stdin.ndjson'),nativeCaptureFileLimit);
    }else if(peerContinuations){
      if(peerContinuations.length!==resumePage?.peerSegment)throw Error('formal_resume_original_changed');
      for(let i=0;i<peerContinuations.length;i++)
        originals[i?'interrupted-stdin-'+i+'.ndjson':'interrupted-stdin.ndjson']=
          await regular(join(reviewSegmentPath(stage.directory,i),'stdin.ndjson'),nativeCaptureFileLimit);
    }else if(resumePage)originals['interrupted-stdin.ndjson']=await regular(join(laneDirectory('impact').slice(0,-'-continued'.length),'stdin.ndjson'),nativeCaptureFileLimit);
    const verificationCorrection=correction?host.q.formalReviews().stage(host.operation,stage.key).dispatch?.verificationCorrection:undefined;
    if(correction){
      if(!verificationCorrection)throw Error('formal_verification_correction_unverified');
      originals['rejected-verification.json']=Buffer.from(correction.invalidFinal);
    }
    host.record(stage,{finalText:final,report},{...stageProof('verifier_impact',stage.inputSha256,stage.systemSha256,native),
      ...(resumePage&&'firstPeer' in resumePage&&resumePage.firstPeer?{firstPeer:resumePage.summary.firstPeer}:{}),
      ...(resumePage&&'sameSegmentMaterial' in resumePage&&resumePage.sameSegmentMaterial?{sameSegmentMaterial:true}:{}),
      ...(verificationCorrection?{verificationCorrection}:{}),...(verificationContinuations?{verificationContinuations}:{}),...(peerContinuations?{peerContinuations}:{}),...(resumePage?{followupSha256:hash(input)}:{})},originals);
    return {report,sessionId};
  };
  const stageForPeer=()=>host.activeStage();
  const parseReview=(value:unknown)=>validateFormalReview(value,candidate.H,material.sha256);
  const revalidation=host.request.historicalWorkRevalidation?(host.request.projectWorkVerification??
    host.q.formalReviews().state(host.operation).stages.find((s:ReturnType<FormalReviews['stage']>)=>s.stage.key==='round-'+host.request.round+'/test-1')?.returned?.result):undefined;
  const reviewFor=(phase:string,context:unknown)=>jsonInput({phase,material,context,responseShape:formalReviewSchema,
    ...(phase==='independent-initial'&&material.readingGuide?{readingGuide:material.readingGuide}:{}),
    ...(revalidation?{publishedWorkRevalidation:{tests:revalidation.tests,binding:revalidation.binding}}:{}),
    ...protocol});
  const capture=async(directory:string,names:string[])=>Object.fromEntries(await Promise.all(names.map(async name=>[name,await regular(join(directory,name),limitFor(name))] as const)));
  const captureFiles=[...streams,'exit.json','capture-status.json'];
  const closedPeer=async()=>{
    const directory=laneDirectory('impact');
    const stages=host.q.formalReviews().state(host.operation).stages as ReturnType<FormalReviews['stage']>[];
    if(contingency){
      const last=stages.findLast(s=>s.stage.key.startsWith(key('impact-'))&&s.returned)?.returned;
      if(!last)throw new Error('formal_dual_terminal_capture_missing');
      return closedFormalCodexPeer(directory,last,host.request);
    }
    if(!peerFinal)throw new Error('formal_dual_terminal_capture_missing');
    await checkCapture(directory);
    const parts=await capture(directory,[...captureFiles,'prompt-boundaries.ndjson','process.json']);
    const data:Record<string,Buffer>={};
    await retainKimiDataConfig(directory,JSON.parse((await regular(join(directory,'profile.json'))).toString()),data);
    const status=JSON.parse(parts['capture-status.json']!.toString()),process=JSON.parse(parts['process.json']!.toString()),
      exit=JSON.parse(parts['exit.json']!.toString());
    if(nativePeer&&!ownedProcessGroupEnded(process.pid))
      throw new Error('formal_native_peer_process_group_active_or_unknown');
    const shutdown=agy&&exit.code===null&&['SIGTERM','SIGKILL'].includes(exit.signal)&&
      agyClosedSession(frames(parts['stdin.ndjson']!),frames(parts['stdout.ndjson']!),peerFinal.sessionId);
    if((!shutdown&&(exit.code!==0||exit.signal!==null))||status.status!=='complete'||status.failure!==null||process.status!=='spawn_attempted'||processState(process.pid)!=='ended'||
       captureFiles.slice(0,3).some(name=>hash(parts[name]!)!==status.files?.[name]))
      throw new Error('formal_original_impact_capture_unbound');
    checkAcpSessionEvents(frames(parts['stdout.ndjson']!),peerFinal.sessionId,nativePeer,agy);
    for(const stage of stages.filter(s=>s.stage.key.startsWith(key('impact-'))&&s.returned&&!continuation?.previousKeys.has(s.stage.key))){
      for(const name of ['stdin.ndjson','stdout.ndjson','prompt-boundaries.ndjson',...Object.keys(data)]){
        const saved=stage.returned!.proof.originals[name],bytes=parts[name]??data[name]!;
        if(!saved||saved.bytes>bytes.length||hash(bytes.subarray(0,saved.bytes))!==saved.sha256)
          throw new Error('formal_original_impact_capture_unbound');
      }
    }
    verifyImpactBoundary(parts,peerFinal.input,peerFinal.sessionId,peerFinal.requestId,peerFinal.final,nativePeer,agy);
    return {directory,parts,data,sessionId:peerFinal.sessionId};
  };
  const closedLanes=async(expected:unknown)=>{
    if(!peerFinal&&lastCodexPeer===undefined)throw new Error('formal_dual_terminal_capture_missing');
    await host.closeDual();
    const openai=laneDirectory('correctness');
    if(nativePrimary&&!ownedProcessGroupEnded(JSON.parse((await regular(join(openai,'process.json'))).toString()).pid))
      throw new Error('formal_native_primary_process_group_active_or_unknown');
    const completed=await readRepairSession(openai),conclusion=completed.turns.at(-1)?.final;
    if(!!completed.binding.formalMaterialPaging!==!!material.reviewPages||!conclusion||canonical(JSON.parse(conclusion.text))!==canonical(expected))throw new Error('formal_dual_terminal_capture_changed');
    const [a,{parts:b,sessionId}]=await Promise.all([capture(openai,captureFiles),closedPeer()]);
    delete b['process.json'];
    const refs=(parts:Record<string,Buffer>)=>Object.fromEntries(Object.entries(parts).map(([name,bytes])=>[name,hash(bytes)]));
    const originals=[...Object.values(a),...Object.values(b)];
    if(originals.reduce((bytes,value)=>bytes+value.length,0)>dualClosureLimit+2*outputReserve)throw new FormalCaptureRetentionExceeded();
    host.q.formalReviews().retainEvidence(host.operation,new Map(originals.map(bytes=>[hash(bytes),bytes])));
    const primary={sessionId:completed.binding.sessionId,files:refs(a)};
    return {openai:primary,[formalPeerClosureKey(host.request)]:{sessionId,files:refs(b)}};
  };
  // An over-limit snapshot can still have a complete original wire capture.
  // Keep the bytes in the owned directory and record only their exact digests.
  // Prove every sent input and both owned exits before permitting closeout.
  const captureGap=async(reason:FormalCaptureGap['reason'])=>{
    await host.closeDual();
    const records=host.q.formalReviews();
    const stages=(records.state(host.operation).stages as ReturnType<FormalReviews['stage']>[]).filter(s=>s.stage.key.startsWith(key('')));
    const quota=reason==='native_provider_subscription_quota_exhausted';
    const failedPeerPrompt=quota?frames(readFileSync(join(laneDirectory('impact'),'stdin.ndjson'))).findLast(row=>row.method==='session/prompt')?.id:undefined;
    if(quota&&(!nativePeer||!attemptedStage||!Number.isSafeInteger(failedPeerPrompt)||
       !stages.some(s=>s.stage.key===attemptedStage&&s.stage.role==='verifier_impact'&&s.dispatched&&!s.returned)))
      throw new Error('formal_capture_gap_unbound');
    const gap:FormalCaptureGap={round:host.round,reason,lanes:[],...(peerMode?{peerMode}:{}),
      ...(reason==='formal_review_capture_budget'&&attemptedStage?{unsentStage:attemptedStage}:{}),
      ...(quota?{unretainedStage:attemptedStage,failedPeerPrompt}:reason==='formal_review_capture_retention_limit'&&completedStage&&
        stages.some(s=>s.stage.key===completedStage&&s.dispatched&&!s.returned)?{unretainedStage:completedStage}:{})};
    for(const lane of ['correctness','impact'] as const){
      const directory=laneDirectory(lane);
      if(!await exists(directory))continue;
      await checkCapture(directory);
      if(lane==='impact'&&nativePeer&&!ownedProcessGroupEnded(JSON.parse((await regular(join(directory,'process.json'))).toString()).pid))
        throw new Error('formal_native_peer_process_group_active_or_unknown');
      if(lane==='correctness'&&nativePrimary&&!ownedProcessGroupEnded(JSON.parse((await regular(join(directory,'process.json'))).toString()).pid))
        throw new Error('formal_native_primary_process_group_active_or_unknown');
      const role=lane==='correctness'?'reviewer':'verifier_impact';
      const codex=lane==='correctness'||!!contingency;
      const inputMethod=codex?'turn/start':'session/prompt';
      const wire=readFileSync(join(directory,'stdin.ndjson'));
      const inputs=frames(wire).filter(m=>m.method===inputMethod).map(m=>
        hash(codex?m.params.input[0].text:m.params.prompt[0].text));
      const stagesForLane=stages.filter(s=>s.dispatched&&s.stage.role!=='test'&&(s.stage.role==='verifier_impact')===(role==='verifier_impact'));
      if(inputs.length!==stagesForLane.length)
        throw new Error('formal_capture_gap_unbound');
      let sessionId:string|null=null;
      if(inputs.length){
        if(codex){
          const completed=await readRepairSession(directory),last=completed.turns.at(-1)?.final;
          if(completed.binding.run!==host.directory||completed.binding.role!=='reviewer'||
             canonical(completed.binding.candidate)!==canonical(candidate)||completed.binding.inputManifestSha256!==material.sha256||!last||
             completed.turns.length!==inputs.length||canonical(JSON.parse(last.text))!==canonical(lane==='correctness'?lastCorrectness:lastCodexPeer))
            throw new Error('formal_capture_gap_unbound');
          sessionId=completed.binding.sessionId;
        }else if(quota){
          const failure=readFormalPeerQuota(directory,failedPeerPrompt);
          if(failure.inputSha256!==inputs.at(-1))throw new Error('formal_capture_gap_unbound');
          sessionId=failure.sessionId;
        }else{
          await closedPeer();
          sessionId=peerFinal!.sessionId;
        }
      }else requireUnsentCapture(directory,role,codex);
      const toolTransports=lane==='correctness'&&await exists(join(directory,'native-tool-transports.json'));
      const names=codex?[...codexFiles(lane).filter(file=>file!=='inputs.json'||inputs.length),
          ...captureFiles,...(inputs.length?['completed.json']:[]),...(toolTransports?['native-tool-transports.json']:[])]:
        [...impactFiles().filter(file=>file!=='prompt-boundaries.ndjson'||inputs.length),...captureFiles];
      if(quota&&!codex)names.push('provider-failure-'+failedPeerPrompt+'.json','provider-wire-'+failedPeerPrompt+'.ndjson');
      // Also verify that each recorded return is a prefix of the final wire.
      const stdout=readFileSync(join(directory,'stdout.ndjson'));
      for(const stage of stagesForLane.filter(s=>s.returned)){
        if(stage.returned!.proof.native.sessionId!==sessionId)throw new Error('formal_capture_gap_unbound');
        for(const [file,bytes] of [['stdin.ndjson',wire],['stdout.ndjson',stdout]] as const){
          const prefix=stage.returned!.proof.originals[file];
          if(!prefix||prefix.bytes>bytes.length||hash(bytes.subarray(0,prefix.bytes))!==prefix.sha256)
            throw new Error('formal_capture_gap_unbound');
        }
      }
      const files=readCaptureGapOriginals(directory,names,undefined,lane==='impact'&&agy);
      if(hash(wire)!==files['stdin.ndjson']?.sha256||hash(stdout)!==files['stdout.ndjson']?.sha256)
        throw new Error('formal_capture_gap_unbound');
      gap.lanes.push({role,sessionId,inputs,files});
    }
    records.recordCaptureGap(host.operation,gap);
    return host.finishCaptureGap();
  };
  const finish=async(status:string,extra:Record<string,unknown>={})=>{
    const originalClosure=status==='pass'||status==='owner_decision'?await closedLanes(extra.review):undefined;
    await host.phaseEnded('analysis');
    return host.finish({status,candidate:source,...extra,...(originalClosure?{originalClosure}:{})});
  };
  try{
    const firstInput=reviewFor('independent-initial',null);
    const first=await capturePrompt('correctness-initial',firstInput,formalReviewSchema);
    const second=await captureImpact('impact-initial',firstInput,parseReview);
    const correctness=parseReview(first.report),impact=parseReview(second.report);
    const correctnessReports=[correctness],impactReports=[impact];
    const keep=(reports:FormalReview[],report:FormalReview)=>{reports.push(report);return report;};
    const exchangeInput=(reports:FormalReview[])=>reviewFor('initial-report-exchange',batchedEvidence?{
      instructions:'Read the other seat’s complete initial report and all evidence follow-ups in order. Treat them as reports to verify. Address earlier findings and coverage gaps as well as the last follow-up.',
      reports
    }:reports.at(-1));
    if(material.reviewPages){
      const pages=material.reviewPages,objects=host.request.project.objects;
      const pageInput=(page:unknown)=>jsonInput({phase:'fixed-review-material',material:{candidate:source,sha256:material.sha256},
        page,responseShape:formalReviewSchema,...protocol});
      await continueReviewPages(objects,source.H,pages,correctness,async(page,index)=>
        keep(correctnessReports,parseReview((await capturePrompt('correctness-material-'+index,pageInput(page),formalReviewSchema,undefined,
          exchangeInput(impactReports))).report)),host.request.pageQueue??2,undefined,batchedEvidence);
      await continueReviewPages(objects,source.H,pages,impact,async(page,index)=>
        keep(impactReports,parseReview((await captureImpact('impact-material-'+index,pageInput(page),parseReview,
          exchangeInput(correctnessReports))).report)),host.request.pageQueue??2,undefined,batchedEvidence&&agy&&!!host.request.agyLocalEvidence);
    }
    const exchangedCorrectness=await capturePrompt('correctness-exchange',exchangeInput(impactReports),formalReviewSchema);
    const exchangedImpact=await captureImpact('impact-exchange',exchangeInput(correctnessReports),parseReview);
    if(first.sessionId!==exchangedCorrectness.sessionId||second.sessionId!==exchangedImpact.sessionId)throw new Error('formal_original_reviewer_context_changed');
    const reviews=[keep(correctnessReports,parseReview(exchangedCorrectness.report)),keep(impactReports,parseReview(exchangedImpact.report))];
    const verdicts={review:reviews[0],peerReview:reviews[1],reviewKey:key('correctness-exchange'),peerReviewKey:key('impact-exchange'),...(material.reviewPages?{verifiedPageQueue:host.request.pageQueue??2}:{})};
    const {hold,batch}=dualReviewDecision(host.request,correctnessReports,impactReports,
      host.round===host.request.round?undefined:{round:host.round,stages:host.q.formalReviews().state(host.operation).stages});
    if(hold)return await finish(hold,verdicts);
    if(!batch)return await finish(reviews.every(r=>r.verdict==='PASS')?'pass':'needs_evidence',verdicts);
    const previousStage=host.q.formalReviews().state(host.operation).stages.find((s:ReturnType<FormalReviews['stage']>)=>s.stage.key===key('fact-0'));
    let pair:VerificationPair|undefined;
    do{
      const plan=verificationRound(batch,host.request.focusedVerification===true,pair,previousStage?.returned?.result.batchSha256,host.request.carryAgreedGaps===true);
      const verify=async(lane:'fact'|'impact')=>{
        const prompt=lane==='fact'?prompts.fact:prompts.verificationImpact;
        const replies:import('./formal-review-contract.js').FormalVerification[]=[];
        for(const part of plan.requests){
          const name=lane+'-'+plan.round+part.suffix;
          const input=jsonInput({
            instructions:formalSeatPrompt(prompt.system,peerMode,agy),workflowSource:{revision:prompt.revision,use:prompt.use,sha256:prompt.sha256},
            ...(batch.findings.some(f=>isFormalCoverageFinding(f.id))?{
              coverageInstructions:'For a coverage finding, refuted means the earlier evidence gap has been closed. Cite the exact candidate-bound evidence that closes it. Confirm an unresolved gap or return needs_evidence if you cannot establish the outcome.'
            }:{}),
            ...acceptance,material,batch:part.batch,...(part.parent?{verificationPart:part.parent}:{}),
            ...part.context(lane,replies),responseShape:formalVerificationSchema
          });
          const check=(value:unknown)=>part.validate(lane,value,replies);
          const turn=lane==='fact'?await capturePrompt(name,input,formalVerificationSchema,undefined,undefined,check):await captureImpact(name,input,check);
          replies.push(check(turn.report));
        }
        return plan.complete(lane,replies);
      };
      pair={round:plan.round,fact:await verify('fact'),impact:await verify('impact')};
    }while(moreVerification(pair,host.request.carryAgreedGaps===true));
    const fact=pair.fact.full,assessed=pair.impact.full,rounds=pair.round;
    const basis=verifiedRepairBasis(batch,fact,assessed);
    if(continuation?.repair&&(canonical(continuation.repair.basis)!==canonical(basis)||continuation.repair.exchangeRounds!==rounds))
      throw new Error('formal_repair_scope_unverified');
    const unresolved=basis.unresolved.length>0;
    let repairScope:ReturnType<typeof verifiedRepairScope>|undefined;
    const decisions={...verdicts,batchSha256:batch.sha256,exchangeRounds:rounds,synthesis:fact};
    if(unresolved){
      if(!basis.eligible.length||peerMode||nativePrimary?.restriction==='read-only'||!host.allowsVerifiedRepair()){
        const coverage=fact.assessments.some(a=>isFormalCoverageFinding(a.id)&&a.decision==='confirmed');
        return await finish('needs_evidence',{...decisions,...(coverage?{reason:'formal_dual_coverage_unresolved'}:{})});
      }
      // This is a dependency check, not a fourth round of adjudication.
      // The original reviewer still has no write grant for this input.
      const input=jsonInput({stage:'repair-scope',material,batch,fact,assessed,basis,turnTimeoutMs:config.timeoutMs,
        instructions:'Read-only repair planning. Do not edit, publish, test the remote project or re-adjudicate the reviews. Return one item for every and only basis.eligible id. independent=true is permitted only when both reviewers confirmed that exact code defect and its repair can be implemented and tested from current evidence without resolving or assuming any withheld decision or missing evidence. Explain the independence and cite concrete existing evidence for each selected id. Mark any uncertain, mixed or dependent item false. The other items stay open. No publication or acceptance is permitted. Reuse the investigations already available here. For each decision cite a few concrete checks or file references.',
        responseShape:verifiedScopeSchema});
      const planned=await capturePrompt('repair-scope',input,verifiedScopeSchema);
      if(planned.sessionId!==first.sessionId)throw new Error('formal_original_reviewer_context_changed');
      repairScope=verifiedRepairScope(basis,planned.report);
      if(!repairScope.selected.length)return await finish('needs_evidence',{...decisions,repairScope,reason:'formal_no_independent_repair'});
    }
    const batchResult={...decisions,...(repairScope?{repairScope}:{})};
    if(!unresolved&&fact.assessments.every(a=>a.decision==='refuted')){
      const context={refutedBatch:batch,fact,assessed};
      const confirmed=await capturePrompt('correctness-final',reviewFor('conclude-unchanged-candidate',context),formalReviewSchema);
      const confirmedPeer=await captureImpact('impact-final',reviewFor('conclude-unchanged-candidate',context),parseReview);
      const a=parseReview(confirmed.report),b=parseReview(confirmedPeer.report);
      const status=[a,b].some(r=>formalReviewNext(r).stage==='owner_decision')?'owner_decision':
        a.verdict==='PASS'&&b.verdict==='PASS'?'pass':'needs_evidence';
      return await finish(status,{
        ...batchResult,review:a,peerReview:b,reviewKey:key('correctness-final'),peerReviewKey:key('impact-final')
      });
    }
    // A project restriction belongs to the original reviewer. A later
    // grant cannot turn its read-only session into a writer.
    if(nativePrimary?.restriction==='read-only')
      return await finish('needs_evidence',{...batchResult,reason:'formal_read_only_repair_unavailable'});
    await host.phaseEnded('analysis');
    if(!gpt)throw new Error('formal_original_reviewer_context_not_owned');
    if(gpt.sessionId!==first.sessionId)throw new Error('formal_original_reviewer_context_changed');
    const available=await host.fixAvailable();
    if(!available.available){
      retain=host.retainDual();
      const reason=available.reason??'formal_fix_authority_required';
      host.progress('waiting',{reason,waitingFor:'authorized_fix',batchSha256:batch.sha256});return {status:'waiting',reason};
    }
    // The peer's analysis is finished. Drain its transport while retaining the
    // owned primary session, then bind the closed peer capture to the write gate.
    closingPeerForFix=true;
    await kimi?.close();
    await codexPeer?.close();
    delete host.dual.kimi;
    delete host.dual.codexPeer;
    const {directory,parts,data}=await closedPeer();
    kimi?.assertCanForward();
    const checkFixPeer=()=>{
      try{lstatSync(join(directory,'capture-failure.json'));throw new Error('stage_capture_failed');}
      catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
      for(const [name,bytes] of Object.entries({...parts,...data})){
        const path=join(directory,name),stat=lstatSync(path);
        if(!stat.isFile()||stat.nlink!==1||stat.size!==bytes.length||realpathSync(path)!==path||!readFileSync(path).equals(bytes))
          throw new Error('formal_original_impact_capture_unbound');
      }
    };
    const inbox=await host.repairInbox(readInbox);
    const original:OwnedFormalFact={session:gpt,gate:await host.factGate(),firstSessionId:first.sessionId,firstThreadId:gpt.executionBinding.threadId};
    let revisions=await host.admitRepairRevisions(inbox);
    const supplements=(items:FormalRepairInboxItem[])=>({policy:'Acknowledge each related request by requestId and explain its impact or dependency. Only entries with a reviewed revision are adopted in this turn. Implement those within the authorized files. Preserve the original findings, the independent formal validation, and every ordinary requirement still applicable after an exact approved replacement. If the approved scope cannot cover a revision, report the blocker. The host verifies the registered acceptance against the resulting candidate separately.',items});
    const project=host.request.project;
    const fileScope=project.formalProjectFileTools||nativePrimary?{authorizedFiles:{
      repository:source.repository,candidate,range:'private_project_checkout',protectedPaths:project.protectedPaths,
      ...(!project.projectFiles?{allowedPaths:project.allowedPaths}:{}),
      ...(nativePrimary?{execution:'Use the selected program’s native tools in this assigned Git checkout. The host checks the resulting scope and runs the registered validation.'}:
        {toolVersion:project.formalProjectFileTools}),
      registeredTestPlanSha256:project.testPlanSha256,publishing:false
    }}:{};
    const limitation=repairScope?{repairScope,turnTimeoutMs:config.timeoutMs,
      repairBoundary:'Only implement and test the selected code issues from your recorded dependency check. All other findings and missing evidence remain open. If an edit would need an unresolved decision or evidence, defer it. Record what you actually fixed and tested by id, and any remaining limitations. Use your earlier investigations and work within this turn. Prioritize wrong approval, cost authorization, writer ownership and recovery. Run focused checks where applicable, keep the assigned checkout on its starting commit, and leave the final commit and registered tests to the host. Do not publish, merge, use paid accounts or mark acceptance.'}:{};
    const input=jsonInput({instructions:formalSeatPrompt(prompts.fact.system,peerMode,agy),stage:'authorized-repair',material,batch,fact,assessed,...fileScope,...limitation,
      ...(inbox.length?{projectSupplements:supplements(inbox)}:{}),
      responseShape:findingSchema});
    const stage=await host.prepare(key('fix'),'fix',primaryWire(input),correctnessSystem,'fix');
    host.activate(stage);await host.refresh(stage);
    host.bindDualFixPeer(checkFixPeer);
    const checkSelection=()=>{
      checkFixPeer();
      if(repairScope&&canonical(host.q.formalReviews().checkedRepairScope(host.operation))!==canonical(repairScope))
        throw new Error('formal_repair_scope_unverified');
    };
    checkSelection();
    await original.gate.handoff(original.firstSessionId,'same_fact_verifier_session',checkSelection);
    let result=await capturePrompt('fix',input,findingSchema,original);
    const indexDigest=async()=>hash(await gitReadOnly(original.gate.workspace,['ls-files','--stage','-z']));
    let previousRepair:{treeSha256:string;indexSha256:string;changedPaths:string[];report:unknown}|undefined;
    if(result.report.decision==='repaired'){
      const latest=await host.repairInbox(readInbox,'after-repair',inbox);
      if(latest.length){
        revisions=await host.admitRepairRevisions([...inbox,...latest]);
        if(nativePrimary){
          const checkpoint=await original.gate.observeEndedNativeChanges();
          const bytes=Buffer.from(JSON.stringify(checkpoint)),treeSha256=hash(bytes);
          const changedPaths=original.gate.writableChanges(checkpoint);
          host.q.formalReviews().retainEvidence(host.operation,new Map([[treeSha256,bytes]]));
          previousRepair={treeSha256,indexSha256:await indexDigest(),changedPaths,report:result.report};
        }
        const schema=nativePrimary?repairSupplementSchema:findingSchema;
        const followup=jsonInput({instructions:formalSeatPrompt(prompts.fact.system,peerMode,agy),stage:'authorized-repair',checkpoint:'after-original-repair',...fileScope,
          material,batch,...limitation,previousRepair:result.report,...(previousRepair?{previousTreeSha256:previousRepair.treeSha256,previousIndexSha256:previousRepair.indexSha256}:{}),projectSupplements:supplements(latest),responseShape:schema});
        const next=await capturePrompt('fix-supplement',followup,schema,original);
        if(next.report.decision!=='no_change')result=next;
        else if(previousRepair&&(hash(JSON.stringify(await original.gate.observeEndedNativeChanges()))!==previousRepair.treeSha256||
          await indexDigest()!==previousRepair.indexSha256))throw Error('formal_native_fix_report_change_mismatch');
      }
    }
    if(result.report.decision!=='repaired'){
      if(nativePrimary){
        const directory=gpt.controlState().directory;
        await gpt.close();
        if(!ownedProcessGroupEnded(JSON.parse((await regular(join(directory,'process.json'))).toString()).pid))
          throw new Error('formal_native_primary_process_group_active_or_unknown');
        const current=await original.gate.observeEndedNativeChanges();
        // A blocked follow-up cannot certify or discard the first turn's work.
        // Close only if it left the exact checkpoint and its index intact.
        if(previousRepair?hash(JSON.stringify(current))!==previousRepair.treeSha256||await indexDigest()!==previousRepair.indexSha256:
          original.gate.writableChanges(current).length!==0)
          throw new Error('formal_native_fix_report_change_mismatch');
      }
      if(previousRepair||result.report.decision==='needs_owner'){
        await host.closeDual();checkFixPeer();
        const original=await readRepairSession(laneDirectory('correctness')),final=original.turns.at(-1)?.final;
        if(!final||canonical(JSON.parse(final.text))!==canonical(result.report))throw new Error('formal_dual_terminal_capture_changed');
      }
      await host.phaseEnded('fix');
      return await host.finish({status:result.report.decision==='needs_owner'?'owner_decision':'needs_evidence',candidate:source,...batchResult,report:result.report,...(previousRepair?{preservedRepair:previousRepair}:{})});
    }
    const fixed=await host.commitFix(result.report,original,revisions);
    await host.closeDual();
    await host.phaseEnded('fix');
    return await host.finish({status:repairScope?'needs_evidence':'awaiting_publication',candidate:source,...batchResult,fix:fixed,
      ...(repairScope?{reason:'formal_local_repair_evidence_outstanding'}:{})});
  }catch(error){
    if(nativePeer&&error instanceof Error&&error.message==='native_provider_subscription_quota_exhausted')
      return await captureGap('native_provider_subscription_quota_exhausted');
    if(error instanceof FormalCaptureRetentionExceeded)return await captureGap('formal_review_capture_retention_limit');
    if(error instanceof FormalCaptureBudgetExceeded||error instanceof FormalMaterialPageBudgetExceeded){
      const reason=error instanceof FormalCaptureBudgetExceeded?'formal_review_capture_budget':'formal_material_page_budget';
      if((!peerFinal&&lastCodexPeer===undefined)||lastCorrectness===undefined||closingPeerForFix)return await captureGap(reason);
      let originalClosure;
      try{originalClosure=await closedLanes(lastCorrectness);}
      catch(closureError){
        if(closureError instanceof FormalCaptureRetentionExceeded)return await captureGap('formal_review_capture_retention_limit');
        throw closureError;
      }
      await host.phaseEnded('analysis',host.round);
      return await host.finish({status:'needs_evidence',candidate:source,reason,
        ...(error instanceof FormalCaptureBudgetExceeded?{unsentStage:attemptedStage}:{}),originalClosure});
    }
    // No prompt has left the registered scope check or exchange when opening its
    // original thread failed. Close the idle peer so cold recovery can
    // verify its exact history instead of waiting on an abandoned client.
    retain=!openingScope&&!(error instanceof Error&&['repair_revoked','formal_agy_response_format_invalid'].includes(error.message))&&
      !closingPeerForFix&&host.retainDual();
    throw error;
  }
  finally{if(!retain)await host.closeDual();}
}
