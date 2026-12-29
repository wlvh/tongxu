import {validateVerificationPart} from './formal-verification.js';
import {factStage,impactExchangeStage,reviewSegment,reviewSegmentPath,pendingReviewSegment,type ReviewDispatch,type VerificationCorrection,type InitialContinuation,initialResumeLimit} from './formal-review-segments.js';
import {correctionInput,correctedVerification} from './formal-verification-correction.js';
import {sealedWriterRefusal} from './formal-review-writer.js';
import {reviewFileBytes,reviewOutputBytes} from './implementation-capture.js';
import {createHash,randomUUID} from 'node:crypto';
import {closeSync,constants,fstatSync,lstatSync,openSync,readFileSync,readdirSync,readSync,realpathSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {homedir} from 'node:os';
import {safeRelativePath} from './authority-contract.js';
import {ownedProcessGroupEnded,processState} from './repair-workspace.js';
import {acpOptions,kimiOriginalProviderFailure,parseAcpPrompt,personalAntigravityTier,readAgyRefusalText} from './additional-cli.js';
import {formalReviewSchema,formalVerificationSchema,parseFormalReportText,validateFormalReview,validateFormalVerification,validateFormalVerificationReport} from './formal-review-contract.js';
import {verifyFormalAgyPeer,type PeerRequest} from './formal-peer.js';
import {hash} from './snapshot.js';
import {canonical} from './comparison.js';
import {LiveProcess,newStage} from './live-process.js';
import {capturedExternalExecutable,selectExternalExecutable,type ExternalExecutable} from './external-executable.js';
import {formalEchoInputs,parseCodexResult,commandApprovalPair,commandTerminals,type ResultBinding} from './codex-results.js';
import {codexCyberPolicyRefusal,delegatedReviewHistory,interruptedReviewAgents,verifyInterruptedReviewAgents,interruptedReviewPage,reviewChildIds,verifyImplementationHistory} from './repair-native.js';
import {agyClosedPendingPrompt,agyClosedPromptTerminal,agyClosedSession,agyCommandPermission,agyPermissionTimedOut,agyPermissionTranscript,verifyAgyPermissionReplies} from './agy-permissions.js';
import type {FormalCaptureGap,FormalStage} from './formal-review-store.js';

type Lane=FormalCaptureGap['lanes'][number];
type PendingStage=FormalStage&{dispatch?:ReviewDispatch};
type ReturnedStageCapture={stage:FormalStage;proof:{native:{sessionId:string;threadId?:string;turnId?:string;requestId?:number};
  originals:Lane['files'];inputSha256?:string;followupSha256?:string;captureSegment?:number;initialContinuations?:readonly InitialContinuation[];
  verificationCorrection?:VerificationCorrection;verificationContinuations?:readonly InitialContinuation[];sameSegmentMaterial?:true;peerContinuations?:readonly InitialContinuation[];firstPeer?:Awaited<ReturnType<typeof observeInterruptedAgyPermission>>}};
const streams=['stdin.ndjson','stdout.ndjson','stderr.txt'];
const missingAgyPermission='native_platform_input_or_approval_required';

export function requireUnsentCapture(directory:string,role:Lane['role'],codex=role==='reviewer'){
  const names=readdirSync(directory);
  if(codex
    ?names.some(name=>name==='inputs.json'||/^turn-\d+-intent\.json$/.test(name))
    :names.includes('prompt-boundaries.ndjson'))
    throw new Error('formal_capture_gap_unbound');
}

/** Read large originals with bounded memory, including at the resource
 * provider's synchronous dispatch check. */
export function readCaptureGapOriginals(directory:string,names:string[],expected?:Lane['files'],agy=false,archived=false):Lane['files']{
  const files=readClosedCapture(directory,names,expected,agy?'agy-closed':'complete',archived);
  if(agy){
    const exit=JSON.parse(capturedRead(directory,files)('exit.json'));
    if(exit.signal!==null)assertAgySessionShutdown(directory,files);
  }
  return files;
}

function assertAgySessionShutdown(directory:string,files:Lane['files']){
  const last=(name:string)=>{
    const ref=files[name];
    if(!ref)throw interruptedUnverified();
    const length=Math.min(ref.bytes,8192),tail=Buffer.allocUnsafe(length);
    const fd=openSync(join(directory,name),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
    try{
      const stat=fstatSync(fd);
      if(!stat.isFile()||stat.size!==ref.bytes||
         readSync(fd,tail,0,length,ref.bytes-length)!==length||tail.at(-1)!==10)throw interruptedUnverified();
      return JSON.parse(tail.toString('utf8').split('\n').at(-2)!);
    }finally{closeSync(fd);}
  };
  const sent=last('stdin.ndjson'),received=last('stdout.ndjson'),sessionId=sent?.params?.sessionId;
  if(typeof sessionId!=='string'||!sessionId||!agyClosedSession([sent],[received],sessionId))
    throw interruptedUnverified();
}

function readClosedCapture(directory:string,names:string[],expected?:Lane['files'],
  kind:'complete'|'old-agy-permission'|'agy-closed'='complete',archived=false):Lane['files']{
  const buffer=Buffer.allocUnsafe(128*1024),files:Lane['files']={};
  for(const name of new Set(names)){
    if(!safeRelativePath(name))throw new Error('formal_capture_gap_unbound');
    const path=join(directory,name),before=lstatSync(path,{bigint:true}),ref=expected?.[name];
    if(!before.isFile()||before.nlink!==1n||realpathSync(path)!==path||ref&&before.size!==BigInt(ref.bytes))
      throw new Error('formal_capture_gap_unbound');
    const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK),digest=createHash('sha256');
    let bytes=0;
    try{
      const opened=fstatSync(fd,{bigint:true});
      if(!opened.isFile()||opened.dev!==before.dev||opened.ino!==before.ino)throw new Error('formal_capture_gap_unbound');
      for(let count;(count=readSync(fd,buffer))>0;){
        bytes+=count;
        if(BigInt(bytes)>before.size)throw new Error('formal_capture_gap_unbound');
        digest.update(buffer.subarray(0,count));
      }
    }finally{closeSync(fd);}
    const after=lstatSync(path,{bigint:true}),sha256=digest.digest('hex');
    if(BigInt(bytes)!==before.size||after.size!==before.size||after.dev!==before.dev||after.ino!==before.ino||
       after.mtimeNs!==before.mtimeNs||after.ctimeNs!==before.ctimeNs||ref&&sha256!==ref.sha256)
      throw new Error('formal_capture_gap_unbound');
    files[name]={sha256,bytes};
  }
  const receipt=(name:string)=>{
    const ref=files[name];
    if(!ref||ref.bytes>16*1024*1024)throw new Error('formal_capture_gap_unbound');
    const bytes=readFileSync(join(directory,name));
    if(bytes.length!==ref.bytes||hash(bytes)!==ref.sha256)throw new Error('formal_capture_gap_unbound');
    return JSON.parse(bytes.toString());
  };
  const exit=receipt('exit.json'),process=receipt('process.json'),status=receipt('capture-status.json');
  const oldAgyPermission=kind==='old-agy-permission';
  const agyClosed=kind==='agy-closed';
  const validExit=oldAgyPermission?exit.code===null&&exit.signal==='SIGKILL':
    exit.code===0&&exit.signal===null||agyClosed&&exit.code===null&&['SIGTERM','SIGKILL'].includes(exit.signal);
  if(!validExit||process.status!=='spawn_attempted'||!Number.isSafeInteger(process.pid)||process.pid<2||
     (archived?!Number.isFinite(Date.parse(exit.at)):processState(process.pid)!=='ended'))
    throw new Error('formal_capture_gap_process_unresolved');
  const validStatus=oldAgyPermission?status.status==='failed'&&status.failure===missingAgyPermission&&
    receipt('capture-failure.json').reason===missingAgyPermission:
    !readdirSync(directory).includes('capture-failure.json')&&status.status==='complete'&&status.failure===null;
  if(!validStatus||streams.some(name=>!files[name]||files[name].sha256!==status.files?.[name]))
    throw new Error('formal_capture_gap_unbound');
  if(files['native-tool-transports.json']){
    const transports=receipt('native-tool-transports.json');
    if(!Array.isArray(transports)||transports.some(t=>!Array.isArray(t.observedHelperPids)||
       t.observedHelperPids.some((pid:unknown)=>processState(pid)!=='ended')))
      throw new Error('formal_capture_gap_process_unresolved');
  }
  return files;
}

const closedCaptureFiles=[...streams,'launch.json','process.json','exit.json','capture-status.json'];
const reviewOriginalFiles=[...closedCaptureFiles,'binding.json','thread.json','expected-requests.json'];
const lookupInitialize={clientInfo:{name:'tongxu-formal-interrupted-readback',version:'0.1.0'},capabilities:{experimentalApi:true}};
const lookupArgs=['app-server','--listen','stdio://'];
const interruptedReadName=/^interrupted-review-read-[a-f0-9-]{36}$/;
const interruptedUnverified=()=>new Error('formal_original_interrupted_review_unverified');
const agyReadName=/^agy-permission-read-[a-f0-9-]{36}$/;
const agyOriginalFiles=[...closedCaptureFiles,'initialize.json','session.json','executable.json',
  'native-project.json','profile.json','prompt-boundaries.ndjson'];
const agyFailedOriginals=['capture-failure.json','native-interaction-request.json'];
const agyInputAttachment='agy-review-input.json';
const agyCaptureNames=(failed:boolean,attached=false)=>[
  ...agyOriginalFiles,...(failed?agyFailedOriginals:[]),...(attached?[agyInputAttachment]:[])
];
type AgyInterruption='formal_agy_permission_interrupted'|'formal_agy_prompt_interrupted';

function capturedRead(directory:string,files:Lane['files']){
  return (name:string)=>{
    const bytes=readFileSync(join(directory,name)),ref=files[name];
    if(!ref||ref.bytes!==bytes.length||ref.sha256!==hash(bytes))throw interruptedUnverified();
    return bytes.toString();
  };
}

// A refusal can follow completed reads. Account for every command and
// approval in the original stream, including those before a material page.
// Never turn a pending command or an unknown request into a closed review.
function refusedReviewToolsEnded(binding:ResultBinding,sent:any[],received:any[]){
  const terminal=commandTerminals(binding,sent,received);
  const started=new Map<string,string>(),ended=new Set<string>(),approved:{turnId:string;itemId:string}[]=[];
  const replies=new Map<string|number,any>();
  for(const row of sent)if(!row.method&&Object.hasOwn(row,'id')){
    if(replies.has(row.id))return false;
    replies.set(row.id,row);
  }
  for(const row of received){
    const p=row.params;
    if(row.method&&Object.hasOwn(row,'id')){
      const response=replies.get(row.id);
      if(!response||response.error||!commandApprovalPair({request:row,response},binding))return false;
      if(response.result.decision==='accept')approved.push(p);
      replies.delete(row.id);
    }
    if(row.method==='turn/completed'&&p?.turn?.items?.some((item:any)=>item.type==='commandExecution'&&
       (started.get(item.id)!==p.turn.id||!ended.has(item.id)||(item.status==='declined'?!terminal(item,p.turn.id):!['completed','failed'].includes(item.status)))))return false;
    if(!['item/started','item/completed'].includes(row.method)||p?.item?.type!=='commandExecution')continue;
    const {id}=p.item;
    if(p.threadId!==binding.threadId||!binding.turnIds.includes(p.turnId)||typeof id!=='string'||!id)return false;
    if(row.method==='item/started'){
      if(started.has(id))return false;
      started.set(id,p.turnId);
    }else{
      if(started.get(id)!==p.turnId||ended.has(id)||!terminal(p.item,p.turnId))
        return false;
      ended.add(id);
    }
  }
  return !replies.size&&started.size===ended.size&&approved.every(p=>started.get(p.itemId)===p.turnId);
}

const rejectedFiles=['native-boundary-failure.json','reconciled-tools.json'];
const delegatedInitialFiles=[...rejectedFiles,'inputs.json','turn-1-intent.json'];
// Older primary verifiers checked the batch after the native turn had
// already closed. Only its exact successful transport can replace the
// rejection receipt, and only for a provably mismatched verification batch.
const closedVerificationFiles=(count:number)=>['completed.json','reconciled-tools.json','turn-'+count+'-final.json'];
function readEndedReviewOriginal(directory:string,files:Lane['files'],refused:boolean|'invalid'=false,count=1,continued=false,prior?:Lane['files']){
  const read=capturedRead(directory,files);
  const binding=JSON.parse(read('binding.json')),launch=JSON.parse(read('launch.json')),thread=JSON.parse(read('thread.json')).thread;
  const sent=read('stdin.ndjson').trimEnd().split('\n').map(line=>JSON.parse(line));
  const received=read('stdout.ndjson').trimEnd().split('\n').map(line=>JSON.parse(line));
  const turns=sent.filter(row=>row.method==='turn/start');
  const ids=binding.turnIds;
  if(!count||!Array.isArray(ids)||ids.length!==count||turns.length!==count||
     new Set(ids).size!==count||new Set(turns.map(t=>t.id)).size!==count)throw interruptedUnverified();
  const inputs=turns.map((start,i)=>{
    const input=start.params?.input?.[0]?.text;
    if(typeof input!=='string'||start.params.input.length!==1||start.params.threadId!==binding.threadId||
       received.filter(row=>row.id===start.id&&row.result?.turn?.id===ids[i]).length!==1)throw interruptedUnverified();
    return hash(input);
  });
  // The launch event belongs to the parent, but is not a terminal
  // receipt for the child. Resolve every declared child by a read of
  // that exact native thread before allowing the original review to resume.
  let agents:ReturnType<typeof interruptedReviewAgents>;
  if(!refused&&count===1&&received.some(row=>row.params?.item?.type==='subAgentActivity'||
     row.params?.threadId&&row.params.threadId!==binding.threadId)){
    try{agents=interruptedReviewAgents(binding,received,JSON.parse(read('exit.json')).at);}
    catch{throw interruptedUnverified();}
    if(!agents)throw interruptedUnverified();
  }
  // A later verification can reuse children from earlier turns on the
  // same client. Only a verified delegation explains foreign terminals.
  const completed=received.filter(row=>row.method==='turn/completed');
  let allTerminals=completed;
  if(continued&&!refused&&count>1&&completed.some(row=>row.params?.threadId!==binding.threadId)){
    let history:ReturnType<typeof delegatedReviewHistory>;
    try{history=delegatedReviewHistory(binding,received,JSON.parse(read('exit.json')).at);}
    catch{throw interruptedUnverified();}
    if(!history?.delegated)throw interruptedUnverified();
    allTerminals=completed.filter(row=>row.params?.threadId===binding.threadId);
  }
  // Earlier completed turns belong to the same reviewer. Only the last
  // turn may be interrupted. Never discard a report already returned.
  for(let i=0;i<count-1;i++){
    const params=allTerminals[i]?.params;
    if(params?.threadId!==binding.threadId||params.turn?.id!==ids[i]||params.turn.status!=='completed')
      throw interruptedUnverified();
  }
  const terminals=allTerminals.slice(count-1);
  const terminal=terminals[0],turn=terminal?.params?.turn;
  const sameTerminal=terminals.length===1&&terminal.params?.threadId===binding.threadId&&turn?.id===ids.at(-1);
  const items=[...(Array.isArray(turn?.items)?turn.items:[]),...received.flatMap(row=>
    (row.method==='item/started'||row.method==='item/completed')&&(count===1||row.params?.turnId===ids.at(-1))?[row.params?.item]:[])];
  const final=items.some(item=>item?.type==='agentMessage'&&item.phase==='final_answer');
  const knownTerminal=refused==='invalid'?sameTerminal&&turn.status==='completed'&&
    refusedReviewToolsEnded(binding,sent,received):refused?
    sameTerminal&&!!codexCyberPolicyRefusal(terminal,received)&&
      items.every(item=>['userMessage','reasoning','agentMessage','commandExecution'].includes(item?.type))&&
      refusedReviewToolsEnded(binding,sent,received):
    !terminals.length||sameTerminal&&turn.status==='interrupted';
  if(binding.role!=='reviewer'||thread?.id!==binding.threadId||thread.sessionId!==binding.sessionId||
     thread.cwd!==binding.workspace||thread.ephemeral!==false||launch.cwd!==binding.workspace||
     !capturedExternalExecutable(launch.executableSelection,launch.command)||canonical(launch.args)!==canonical(lookupArgs)||
     canonical(sent)!==canonical(JSON.parse(read('expected-requests.json')))||
     !ownedProcessGroupEnded(JSON.parse(read('process.json')).pid)||!knownTerminal||refused!=='invalid'&&final&&(count>1||terminal)&&(!continued||!!terminal||received.some(event=>event.method==='item/completed'&&
       event.params?.turnId===ids.at(-1)&&event.params?.item?.phase==='final_answer')))
    throw interruptedUnverified();
  let invalidText:string|undefined;
  if(refused==='invalid'){
    const parsed=parseCodexResult(Buffer.from(read('stdout.ndjson')),binding,JSON.parse(read('reconciled-tools.json')),{formalInputs:formalEchoInputs(sent)});
    const last=parsed.turns.at(-1),schema=turns.at(-1).params.outputSchema;
    const verification=canonical(schema)===canonical(formalVerificationSchema);
    if(parsed.status!=='final_observed'||last?.id!==ids.at(-1)||!last?.final||
       !verification&&canonical(schema)!==canonical(formalReviewSchema))throw interruptedUnverified();
    let reason:string;
    if(files['native-boundary-failure.json']){
      const boundary=JSON.parse(read('native-boundary-failure.json'));
      if(boundary.stage!=='turn_rejected'||canonical(boundary.turnIds)!==canonical(ids))throw interruptedUnverified();
      reason=boundary.reason;
    }else{
      if(!verification||lstatSync(join(directory,'native-boundary-failure.json'),{throwIfNoEntry:false}))throw interruptedUnverified();
      const exit=JSON.parse(read('exit.json')),report=JSON.parse(last.final.text);
      validateFormalVerificationReport(report,binding.candidate.H,report.batchSha256);
      if(exit.code!==0||exit.signal!==null||
         canonical(JSON.parse(read('turn-'+count+'-final.json')))!==canonical({turnId:last.id,subjectCandidate:binding.candidate,final:last.final,report})||
         canonical(JSON.parse(read('completed.json')))!==canonical({kind:'controlled-codex-execution',binding,
           rawSha256:files['stdout.ndjson']!.sha256,inputSha256:files['stdin.ndjson']!.sha256,
           contractSha256:files['expected-requests.json']!.sha256,reconciledSha256:files['reconciled-tools.json']!.sha256,
           finalAnswers:parsed.turns.map(t=>t.final),processExit:{code:0,signal:null}}))throw interruptedUnverified();
      reason='formal_complete_batch_verification_required';
    }
    const wire=JSON.parse(turns.at(-1).params.input[0].text);
    let request=wire.taskAndEvidence??wire;
    if(request.phase==='continue-interrupted-verification'){
      if(!prior)throw interruptedUnverified();
      const saved=capturedRead(directory.slice(0,-'-continued'.length),prior)('stdin.ndjson');
      const original=rpcFrames(saved).findLast(m=>m.method==='turn/start')?.params.input[0].text;
      if(!original||hash(original)!==request.originalInputSha256)throw interruptedUnverified();
      request=JSON.parse(original).taskAndEvidence;
    }
    const batch=request?.batch;
    if(canonical(schema)===canonical(formalVerificationSchema)&&
       (!batch||batch.candidate?.H!==binding.candidate.H||!Array.isArray(batch.findings)))throw interruptedUnverified();
    try{
      const report=JSON.parse(last.final.text);
      if(canonical(schema)===canonical(formalReviewSchema))
        validateFormalReview(report,binding.candidate.H,report?.reviewedInputSha256);
      else validateVerificationPart(report,batch,request.verificationFocus);
    }catch(e){
      if(e instanceof Error&&e.message===reason)invalidText=last.final.text;
    }
    if(!invalidText)throw interruptedUnverified();
  }
  return {binding,launch,inputSha256:inputs.at(-1)!,inputs,invalidText,agents,commandEnded:commandTerminals(binding,sent,received)};
}

// A peer can finish its last part before the primary opens a client
// for the next exchange. A later part already has a live primary.
export function reviewWriterResumeStage(key:string){
  const fact=factStage(key);
  return fact?fact.round>0&&fact.part===1:/^round-[1-9]\d*\/(?:correctness-exchange|repair-scope)$/.test(key);
}

// A writer refusal has no binding and no turns. Preserve its two complete
// inventories at the physical segment index. Only a later sealed resume
// from the last real client can establish which intervening clients belong.
function refusedReviewClients(initial:string,start:number,sourceFiles:Lane['files'],end:number,targetFiles:Lane['files']){
  if(start<1||end<=start||end-start>128||!sourceFiles['binding.json'])throw interruptedUnverified();
  const source=reviewSegmentPath(initial,start-1),target=reviewSegmentPath(initial,end);
  const read=capturedRead(source,sourceFiles),binding=JSON.parse(read('binding.json')) as ResultBinding;
  const executable=JSON.parse(read('launch.json')).command,link=JSON.parse(capturedRead(target,targetFiles)('implementation-resume.json'));
  const expected=link.writerRefusal;
  if(binding.run!==dirname(initial)||binding.role!=='reviewer'||binding.candidate.kind!=='github-pr'||!binding.formalMaterialPaging||
     link.source!==source||link.fixAccountCheck!==undefined||link.interruption!==undefined||
     ![link.proofSha256,link.before].every(value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value))||
     !Array.isArray(expected)||expected.length!==end-start)throw interruptedUnverified();
  return expected.map((digest:string,j:number)=>sealedWriterRefusal(reviewSegmentPath(initial,start+j),source,binding,executable,digest));
}

// A cancelled attachment read and each interrupted answer are separate
// clients of the same session. Only the terminal client can own the result.
export function verifyAgyVerificationChain(initial:string,base:number,stage:FormalStage,executable:string,sessionId:string,
  first:{input:string;requestId:number;files:Lane['files'];attachmentSha256:string},
  links:readonly InitialContinuation[],proof?:ReturnedStageCapture['proof']){
  const last=links.at(-1),source=JSON.parse(first.input);
  const standalone=links[0]?.standalone===true;
  if(standalone&&impactExchangeStage(stage.key)?.part!==1||links.some((link,i)=>i===0&&standalone?
     link.interruptedFilesSha256!==hash(canonical(first.files)):
     link.standalone!==undefined||link.interruptedFilesSha256!==undefined))throw interruptedUnverified();
  if(!last||links.length>initialResumeLimit||!impactExchangeStage(stage.key)||stage.role!=='verifier_impact'||
     hash(first.input)!==stage.inputSha256||proof&&(proof.captureSegment!==last.segment||
       proof.followupSha256!==last.followupSha256||proof.native.sessionId!==sessionId||
       proof.originals[agyInputAttachment]?.sha256!==first.attachmentSha256||
       proof.originals['source-continuation.json']?.sha256!==last.interruptedCaptureSha256||
       (links.length>1||standalone)&&canonical(proof.verificationContinuations)!==canonical(links)))throw interruptedUnverified();
  const middle:Lane['files'][]=[];
  let prior:ReturnType<typeof interruptedAgyVerificationFollowup>|undefined;
  const check=(text:string,link:InitialContinuation)=>{
    const envelope=JSON.parse(text),task=envelope.taskAndEvidence;
    if(hash(text)!==link.followupSha256||typeof task?.instructions!=='string'||!task.instructions||
       canonical(envelope)!==canonical({...source,taskAndEvidence:{...source.taskAndEvidence,
         phase:'continue-interrupted-verification',originalInputSha256:stage.inputSha256,instructions:task.instructions,
         ...(prior?{previousInputSha256:hash(prior.input),partialSha256:hash(prior.partial)}:{})}}))throw interruptedUnverified();
  };
  for(const [i,link] of links.entries()){
    const previous=prior??first,name='interrupted-stdin'+(i?'-'+i:'')+'.ndjson';
    if(link.segment!==base+i+1||link.sessionId!==sessionId||link.priorTurnId!==String(previous.requestId)||
       !/^[a-f0-9]{64}$/.test(link.interruptedCaptureSha256)||
       proof&&canonical(proof.originals[name])!==canonical(previous.files['stdin.ndjson']))throw interruptedUnverified();
    if(i+1===links.length)break;
    const part=interruptedAgyVerificationFollowup(reviewSegmentPath(initial,link.segment),stage,source.workspace,
      executable,sessionId,link.followupSha256);
    check(part.input,link);
    middle.push(part.files);
    prior=part;
  }
  return {middle,previousId:String(prior?.requestId??first.requestId),checkFinal:(text:string)=>check(text,last)};
}

// A reply seals the prefix of the client which received it, not the first
// client of the conversation. Recheck in execution order. Keep the logical
// queue inputs separate from the wire used for any particular continuation.
function inspectHistory(root:string,records:ReturnedStageCapture[],pending?:PendingStage,prefixOnly=false){
  const first=records[0]?.stage??pending;
  if(!first)throw interruptedUnverified();
  const peer=first.role==='verifier_impact',role=peer?'verifier_impact':'reviewer';
  const round=first.key.split('/')[0]!,initial=join(root,round+(peer?'-impact-initial':'-correctness-initial'));
  const rows=records.map(({stage,proof})=>({stage,returned:{proof}}));
  const steps:Array<{stage:FormalStage;proof?:ReturnedStageCapture['proof'];segment:number;follow?:string;same?:boolean;correction?:VerificationCorrection;verification?:readonly InitialContinuation[]}>=records.map((entry,i)=>({stage:entry.stage,proof:entry.proof,segment:reviewSegment(rows[i]!,rows),
    follow:entry.proof.followupSha256,same:entry.proof.sameSegmentMaterial,correction:entry.proof.verificationCorrection,verification:entry.proof.verificationContinuations}));
  if(pending)steps.push({stage:pending,proof:undefined,segment:pendingReviewSegment(pending,rows),
    follow:pending.dispatch?.followupSha256,same:pending.dispatch?.sameSegmentMaterial,correction:pending.dispatch?.verificationCorrection,verification:pending.dispatch?.verificationContinuations});
  const last=steps.at(-1)!,sessionId=records[0]?.proof.native.sessionId??pending?.dispatch?.sessionId;
  const history:NonNullable<Lane['history']>={prior:[],local:[],attachments:{}};
  if(first.directory!==initial||steps.some(({stage,segment,proof,follow,same},i)=>
      stage.role!==role||!stage.key.startsWith(round+'/')||stage.materialSha256!==first.materialSha256||
      canonical(stage.candidate)!==canonical(first.candidate)||stage.directory!==join(root,stage.key.replace('/','-'))||
      i>0&&segment<steps[i-1]!.segment||follow&&(!segment||i&&segment===steps[i-1]!.segment)||
      same!==undefined&&(same!==true||!peer||!follow||!i||!/^impact-material-[1-9]\d*$/.test(stage.key.split('/')[1]!)||
        segment!==steps[i-1]!.segment+1)||
      proof&&(proof.native.sessionId!==sessionId||proof.inputSha256!==stage.inputSha256||
       !!follow!==!!proof.originals['interrupted-stdin.ndjson'])))throw interruptedUnverified();
  const opening=steps[0]!,initialProof=opening.proof;
  const chain=peer?initialProof?.peerContinuations:initialProof?.initialContinuations??(!records.length?pending?.dispatch?.initialContinuations:undefined);
  if((peer?initialProof?.initialContinuations:initialProof?.peerContinuations)||
     chain&&(!chain.length||chain.length>initialResumeLimit||chain.length!==opening.segment||chain.at(-1)?.followupSha256!==opening.follow||
       chain.some((c,i)=>c.segment!==i+1||c.sessionId!==sessionId)))throw interruptedUnverified();
  let firstPeer:ReturnType<typeof verifyInterruptedInitialPeer>|undefined;
  if(peer&&opening.follow){
    const info=initialProof?.firstPeer;
    if(!opening.stage.key.endsWith('/impact-initial')||opening.segment!==(chain?.length??1)||
       initialProof?.captureSegment!==opening.segment||!initialProof.originals['source-continuation.json']||
       info?.reason!=='formal_agy_permission_interrupted')throw interruptedUnverified();
    firstPeer=verifyInterruptedInitialPeer(root,opening.stage,info.proof,info.lane);
    if(firstPeer.sessionId!==sessionId||firstPeer.inputs.length!==opening.segment||
       firstPeer.attachmentSha256!==initialProof.originals[agyInputAttachment]?.sha256)throw interruptedUnverified();
  }else if(initialProof?.firstPeer||initialProof?.peerContinuations)throw interruptedUnverified();
  const corrections=new Map<number,ReturnType<typeof endedAgyCorrectionSource>>();
  const resumed=new Map<number,typeof last>(),finalChecks=new Map<number,(input:string)=>void>();
  for(const [i,step] of steps.entries()){
    const {correction,proof}=step;
    if(correction&&(!peer||!i||step.verification||step.same||!step.follow||step.segment!==steps[i-1]!.segment+1||
       step.segment!==correction.segment||correction.sessionId!==sessionId||step.follow!==correction.followupSha256||
       proof&&(proof.captureSegment!==step.segment||proof.originals['source-continuation.json']?.sha256!==correction.interruptedCaptureSha256)))
      throw interruptedUnverified();
    const links=step.verification;
    if(!links)continue;
    // A new client may have sent just this prompt and closed before its
    // first reply. In that case the preceding client ended normally.
    const previous=steps[i-1]?.segment,offset=Number(links[0]?.standalone===true);
    if(!peer||previous===undefined||step.same||!step.follow||!impactExchangeStage(step.stage.key)||!links.length||
       step.segment!==previous+offset+links.length||links.at(-1)?.followupSha256!==step.follow)throw interruptedUnverified();
    resumed.set(previous+offset,step);
  }
  let previousId:string|undefined,checkedSession:string|undefined;
  for(let i=0;i<=last.segment;i++){
    const directory=reviewSegmentPath(initial,i),current=i===last.segment;
    const local=steps.filter(x=>x.segment===i),next=steps.find(x=>x.segment===i+1);
    const interruptedInitial=chain&&i<chain.length;
    const cancelled=interruptedInitial?opening:resumed.get(i)??(next?.follow?next:undefined);
    if(!local.length&&!cancelled){
      const after=steps.find(s=>s.segment>i),before=history.prior.at(-1);
      if(peer||!before||!after?.proof||after.follow||after.proof.captureSegment!==after.segment||
         !after.proof.originals['source-continuation.json']||!after.proof.originals['implementation-resume.json']||
         !reviewWriterResumeStage(after.stage.key))throw interruptedUnverified();
      history.prior.push(...refusedReviewClients(initial,i,before,after.segment,after.proof.originals));
      i=after.segment-1;
      continue;
    }
    const names=peer?[...agyOriginalFiles,'selection.json']:[...reviewOriginalFiles,...(i?['implementation-resume.json']:[])];
    const files=readClosedCapture(directory,names,undefined,peer?'agy-closed':'complete');
    if(files['stdout.ndjson']!.bytes+files['stderr.txt']!.bytes>reviewOutputBytes||
       files['stdin.ndjson']!.bytes>24*1024*1024)throw interruptedUnverified();
    const read=capturedRead(directory,files),json=(name:string)=>JSON.parse(read(name));
    const tx=rpcFrames(read('stdin.ndjson')),rx=rpcFrames(read('stdout.ndjson'));
    const wire=tx.filter(m=>m.method===(peer?'session/prompt':'turn/start'));
    const binding=json(peer?'session.json':'binding.json'),session=binding.sessionId;
    if(!session||sessionId&&session!==sessionId||checkedSession&&checkedSession!==session||
       !ownedProcessGroupEnded(json('process.json').pid)||
       !prefixOnly&&wire.length!==local.length+Number(!!cancelled))throw interruptedUnverified();
    checkedSession=session;
    const inputs=wire.map(m=>{
      const input=peer?m.params.prompt:m.params.input;
      if(input?.length!==1||typeof input[0]?.text!=='string'||
         (peer?m.params.sessionId!==session:m.params.threadId!==binding.threadId))throw interruptedUnverified();
      return hash(input[0].text);
    });
    if(peer){
      if(json('profile.json').tool!=='agy'||tx[1]?.method!==(i?'session/resume':'session/new')||
         i&&tx[1]?.params?.sessionId!==session)throw interruptedUnverified();
    }else{
      const thread=records[0]?.proof.native.threadId??binding.threadId;
      const source=history.prior.findLastIndex(refs=>!!refs['binding.json']);
      const link=i?json('implementation-resume.json'):null;
      if(binding.threadId!==thread||binding.run!==root||binding.inputManifestSha256!==first.materialSha256||
         binding.turnIds.length!==wire.length||canonical(tx)!==canonical(json('expected-requests.json'))||
         i&&(source<0||link.source!==reviewSegmentPath(initial,source)||(link.writerRefusal!==undefined)!==(source<i-1)||
           source<i-1&&canonical(local[0]?.proof?.originals['implementation-resume.json'])!==canonical(files['implementation-resume.json']))||
         i&&chain?.[i-1]&&link.proofSha256!==chain[i-1]!.interruptedCaptureSha256)
        throw interruptedUnverified();
    }
    const buffers=Object.fromEntries([...streams.slice(0,2),...(peer?['prompt-boundaries.ndjson']:[])].map(name=>[name,Buffer.from(read(name))]));
    for(const [index,{stage,proof,follow,same,correction}] of local.entries()){
      const m=wire[index];
      if(!m||inputs[index]!==(follow??stage.inputSha256))throw interruptedUnverified();
      if(follow){
        const text=(peer?m.params.prompt:m.params.input)[0].text;
        finalChecks.get(i)?.(text);
        const body=JSON.parse(text).taskAndEvidence;
        if(index||!previousId||body.originalInputSha256!==stage.inputSha256||
           same&&body.phase!=='continue-interrupted-material'||
           peer&&stage.key.endsWith('/impact-initial')&&(body.phase!=='continue-interrupted-initial'||
             (i>1||body.previousInputSha256!==undefined)&&body.previousInputSha256!==hash(firstPeer!.inputs[i-1]!))||
           !peer&&body.previousTurnId!==previousId||
           !proof&&(pending?.dispatch?.priorTurnId!==previousId||pending.dispatch.sessionId!==session))
          throw interruptedUnverified();
      }
      const original=corrections.get(i);
      if(correction&&(!original||index||proof&&(proof.originals[agyInputAttachment]?.sha256!==original.attachmentSha256||
         proof.originals['rejected-verification.json']?.sha256!==correction.invalidFinalSha256||
         proof.originals['rejected-verification.json'].bytes!==Buffer.byteLength(original.invalidFinal))))
        throw interruptedUnverified();
      if(!proof)continue;
      if(peer){
        if(proof.native.requestId!==m.id||rx.filter(e=>!e.method&&e.id===m.id&&e.result?.stopReason==='end_turn').length!==1)
          throw interruptedUnverified();
      }else{
        const id=binding.turnIds[index];
        if(proof.native.threadId!==binding.threadId||proof.native.turnId!==id||
           rx.filter(e=>e.method==='turn/completed'&&e.params?.threadId===binding.threadId&&e.params.turn?.id===id&&
             e.params.turn.status==='completed').length!==1)throw interruptedUnverified();
      }
      for(const name of ['process.json','launch.json',...(peer?['session.json']:['thread.json',...(i?['implementation-resume.json']:[])])])
        if(canonical(proof.originals[name])!==canonical(files[name]))throw interruptedUnverified();
      for(const [name,bytes] of Object.entries(buffers)){
        const ref=proof.originals[name];
        if(!ref||ref.bytes>bytes.length||hash(bytes.subarray(0,ref.bytes))!==ref.sha256)throw interruptedUnverified();
      }
      if(correction){
        const prefix=(name:string)=>rpcFrames(buffers[name]!.subarray(0,proof.originals[name]!.bytes).toString());
        const boundary=prefix('prompt-boundaries.ndjson'),events=prefix('stdout.ndjson'),end=events.at(-1);
        if(boundary.length!==1||boundary[0].requestId!==m.id||end?.id!==m.id||end.method||
           !Number.isSafeInteger(boundary[0].stdoutEvents)||boundary[0].stdoutEvents<0||boundary[0].stdoutEvents>=events.length||
           hash(buffers['stdout.ndjson']!.subarray(0,boundary[0].stdoutBytes))!==boundary[0].stdoutSha256)
          throw interruptedUnverified();
        const answer=parseAcpPrompt(events.slice(boundary[0].stdoutEvents),session,end.result,json('selection.json').requested,true,true);
        correctedVerification(original!.input,original!.invalidFinal,original!.attachment,m.params.prompt[0].text,answer);
      }
      const name=peer?agyInputAttachment:'primary-review-page.json',ref=proof.originals[name];
      if(ref){
        const relative=stage.key.replace('/','-')+'/'+name;
        if(ref.bytes>16*1024*1024)throw interruptedUnverified();
        capturedRead(root,{[relative]:ref})(relative);
        history.attachments[relative]=ref;
      }
    }
    if(cancelled){
      const expected=interruptedInitial&&i?chain[i-1]!.followupSha256:cancelled.stage.inputSha256;
      const saved=interruptedInitial&&i?'interrupted-stdin-'+i+'.ndjson':'interrupted-stdin.ndjson';
      if(inputs.at(-1)!==expected||cancelled.proof&&canonical(cancelled.proof.originals[saved])!==canonical(files['stdin.ndjson']))
        throw interruptedUnverified();
      if(interruptedInitial&&i&&!peer){
        const body=JSON.parse(wire[0].params.input[0].text).taskAndEvidence;
        if(body.phase!=='continue-interrupted-initial'||body.originalInputSha256!==first.inputSha256||
           body.previousTurnId!==previousId)throw interruptedUnverified();
      }
      if(peer){
        const launch=json('launch.json'),workspace=join(root,round+'-impact-project-worktree');
        if(cancelled.stage.key.endsWith('/impact-initial')){
          if(!firstPeer||cancelled!==opening||wire.length!==1||inputs[0]!==hash(firstPeer.inputs[i]!)||
             wire[0].id!==firstPeer.requestIds[i]||chain&&chain[i]!.priorTurnId!==String(wire[0].id))
            throw interruptedUnverified();
          previousId=String(wire[0].id);
        }else if(cancelled.correction){
          const source=endedAgyCorrectionSource(directory,cancelled.stage,cancelled.correction,local.at(-1)?.proof??{});
          previousId=String(source.requestId);
          corrections.set(cancelled.segment,source);
        }else{
          const previous=local.at(-1)?.proof??{};
          if(impactExchangeStage(cancelled.stage.key)&&
             ((!local.length)!==(cancelled.verification?.[0]?.standalone===true)||!local.length&&wire.length!==1))
            throw interruptedUnverified();
          const aborted=cancelled.same?cancelledAgyMaterial(directory,cancelled.stage,workspace,launch.command,session,previous):
            impactExchangeStage(cancelled.stage.key)?cancelledAgyVerification(directory,cancelled.stage,workspace,launch.command,session,previous):
              cancelledAgyPage(directory,cancelled.stage,workspace,launch.command,session);
          if(cancelled.same&&cancelled.proof&&aborted.attachmentSha256!==cancelled.proof.originals[agyInputAttachment]?.sha256)
            throw interruptedUnverified();
          previousId=String(aborted.requestId);
          if(cancelled.verification){
            if(!local.length&&canonical(aborted.files)!==canonical(files))throw interruptedUnverified();
            const result=verifyAgyVerificationChain(initial,i,cancelled.stage,launch.command,session,aborted,
              cancelled.verification,cancelled.proof);
            previousId=result.previousId;
            finalChecks.set(cancelled.segment,result.checkFinal);
            history.prior.push(files,...result.middle);
            i=cancelled.segment-1;
            continue;
          }
        }
      }else{
        const prior=readEndedReviewOriginal(directory,files,false,wire.length,true);
        previousId=prior.binding.turnIds.at(-1);
        if(interruptedInitial&&chain[i]!.priorTurnId!==previousId)throw interruptedUnverified();
      }
    }else if(peer&&(!current||!pending)&&!prefixOnly){
      if(!agyClosedPromptTerminal(tx,rx,session,wire.at(-1)?.id,json('exit.json')))throw interruptedUnverified();
      verifyAgyPermissionReplies(tx,rx,session);
    }
    if(!current)history.prior.push(files);
    else {
      history.local=inputs;
      return {directory,sessionId:session as string,files,inputs:steps.map(s=>s.stage.inputSha256),history,
        pendingCorrection:pending?.dispatch?.verificationCorrection?corrections.get(i):undefined};
    }
  }
  throw interruptedUnverified();
}

// Historical queries may check an earlier prefix after the same client
// has already received later turns. This summary cannot settle a lane.
export function readReturnedReviewPrefix(root:string,rows:ReturnedStageCapture[]){
  const {directory,sessionId,inputs,history}=inspectHistory(root,rows,undefined,true);
  return {directory,sessionId,inputs,segment:history.prior.length};
}

function retainHistory(root:string,role:Lane['role'],rows:ReturnedStageCapture[]):Lane{
  const {sessionId,files,inputs,history}=inspectHistory(root,rows);
  return {role,sessionId,files,inputs,history};
}

const multi=(records:ReturnedStageCapture[],pending?:PendingStage)=>
  !!pending?.dispatch?.segment||!!pending?.dispatch?.followupSha256||
  records.some(r=>!!r.proof.captureSegment||!!r.proof.originals['source-continuation.json']||!!r.proof.followupSha256);
function checkEndedFormalReview(directory:string,stage:PendingStage,workspace:string,executable:string,refused:boolean|'invalid'=false,earlier:ReturnedStageCapture[]=[]){
  const checked=multi(earlier,stage)?inspectHistory(directory,earlier,stage):null;
  const original=checked?.directory??earlier[0]?.stage.directory??stage.directory;
  const count=checked?.history.local.length??earlier.length+1;
  const rejection=refused==='invalid'&&factStage(stage.key)&&!lstatSync(join(original,'native-boundary-failure.json'),{throwIfNoEntry:false})?
    closedVerificationFiles(count):rejectedFiles;
  const files=refused==='invalid'?readCaptureGapOriginals(original,[...Object.keys(checked?.files??{}),...reviewOriginalFiles,...rejection],checked?.files):
    checked?.files??readCaptureGapOriginals(original,reviewOriginalFiles);
  const {binding,launch,inputSha256,inputs,invalidText,agents}=readEndedReviewOriginal(original,files,refused,count,false,checked?.history.prior.at(-1));
  if(agents){
    if(earlier.length||stage.role!=='reviewer'||!stage.key.endsWith('/correctness-initial')||
       original!==stage.directory||stage.dispatch?.followupSha256||binding.sourceKind!=='native_capture')
      throw interruptedUnverified();
    Object.assign(files,readCaptureGapOriginals(original,[...reviewOriginalFiles,...delegatedInitialFiles],files));
    const read=capturedRead(original,files),entries=JSON.parse(read('inputs.json')),entry=entries[0];
    const intent=JSON.parse(read('turn-1-intent.json')),boundary=JSON.parse(read('native-boundary-failure.json'));
    const request=rpcFrames(read('stdin.ndjson')).find(m=>m.method==='turn/start')?.params;
    const {rolePolicy,taskAndEvidence:task}=JSON.parse(entry.input);
    if(entries.length!==1||hash(entry.input)!==stage.inputSha256||intent.inputSha256!==stage.inputSha256||
       intent.status!=='send_registered'||canonical(intent.subjectCandidate)!==canonical(binding.candidate)||
       canonical(entry.subjectCandidate)!==canonical(binding.candidate)||canonical(entry.schema)!==canonical(formalReviewSchema)||
       canonical(request.outputSchema)!==canonical(entry.schema)||canonical(task.responseShape)!==canonical(entry.schema)||
       canonical(task.material.candidate)!==canonical(stage.candidate)||task.material.sha256!==stage.materialSha256||
       task.phase!=='independent-initial'||rolePolicy.source!=='adopted_workflow'||hash(rolePolicy.text)!==stage.systemSha256||
       hash(JSON.stringify({system:rolePolicy.text,inputs:entries}))!==binding.promptSha256||
       canonical(boundary.turnIds)!==canonical(binding.turnIds)||boundary.stage!=='turn_rejected'||
       canonical(JSON.parse(read('reconciled-tools.json')))!=='[]')throw interruptedUnverified();
  }
  if(!checked&&earlier.length)checkMaterialPrefix(directory,stage,earlier,{role:'reviewer',sessionId:binding.sessionId,inputs,files});
  if(binding.run!==directory||binding.workspace!==workspace||launch.command!==executable||inputSha256!==(stage.dispatch?.followupSha256??stage.inputSha256)||
     binding.inputManifestSha256!==stage.materialSha256||binding.candidate?.H!==stage.candidate.H||
     binding.candidate?.B!==stage.candidate.B||binding.candidate?.target!==stage.candidate.target||
     binding.candidate?.repository!==stage.candidate.repository||binding.candidate?.pr!==stage.candidate.pr)
    throw interruptedUnverified();
  if(stage.role!=='reviewer'&&stage.role!=='verifier_impact')throw interruptedUnverified();
  const lane:Lane={role:stage.role,sessionId:binding.sessionId,inputs:checked?.inputs??inputs,files,
    ...(checked?{history:checked.history}:{})};
  return {binding,launch,lane,original,invalidText,agents};
}

function checkRetainedWire(earlier:ReturnedStageCapture[],sessionId:string,originals:Record<string,Buffer>){
  for(const {proof} of earlier){
    if(proof.native.sessionId!==sessionId)throw interruptedUnverified();
    for(const name of streams.slice(0,2)){
      const old=proof.originals[name],bytes=originals[name];
      if(!old||!bytes||old.bytes>bytes.length||hash(bytes.subarray(0,old.bytes))!==old.sha256)throw interruptedUnverified();
    }
  }
}

// A read-only page can be interrupted after both seats returned their
// initial reports. Keep the two closed wires, including every earlier
// response prefix, rather than treating the last turn as a new session.
export function checkMaterialPrefix(root:string,last:PendingStage,earlier:ReturnedStageCapture[],lane:Lane){
  if(multi(earlier,last)){
    const checked=inspectHistory(root,earlier,last);
    if(lane.role!=='reviewer'||canonical(lane.inputs)!==canonical(checked.inputs)||canonical(lane.history)!==canonical(checked.history)||
       lane.sessionId!==checked.sessionId||Object.entries(checked.files).some(([name,ref])=>canonical(lane.files[name])!==canonical(ref)))throw interruptedUnverified();
    return;
  }
  const prefix=last.key.split('/')[0]!;
  const dir=join(root,prefix+'-correctness-initial');
  const later=last.key===prefix+'/correctness-exchange'||!!factStage(last.key)||last.key===prefix+'/repair-scope';
  if(!earlier.length||earlier[0]!.stage.directory!==dir||last.role!=='reviewer'||
     !later&&last.key!==prefix+'/correctness-material-'+earlier.length||
     lane.role!=='reviewer'||canonical(lane.inputs)!==canonical([...earlier.map(s=>s.stage.inputSha256),last.inputSha256]))
    throw interruptedUnverified();
  const read=capturedRead(dir,lane.files),binding=JSON.parse(read('binding.json'));
  if(binding.run!==root||binding.sessionId!==lane.sessionId||binding.inputManifestSha256!==last.materialSha256||
     earlier.some(({stage,proof},i)=>stage.role!=='reviewer'||stage.materialSha256!==last.materialSha256||
       (!later?stage.key!==prefix+(i?'/correctness-material-'+i:'/correctness-initial'):
         !stage.key.startsWith(prefix+'/')||i===0&&stage.key!==prefix+'/correctness-initial')||
       (proof.native as {turnId?:string}).turnId!==binding.turnIds[i]))
    throw interruptedUnverified();
  checkRetainedWire(earlier,binding.sessionId,{'stdin.ndjson':Buffer.from(read('stdin.ndjson')),
    'stdout.ndjson':Buffer.from(read('stdout.ndjson'))});
}

export function retainReturnedAgyInitial(root:string,initial:ReturnedStageCapture,later:ReturnedStageCapture[]=[]):Lane{
  if(multi([initial,...later]))return retainHistory(root,'verifier_impact',[initial,...later]);
  const {stage,proof}=initial;
  if(stage.role!=='verifier_impact'||!/^round-[1-9][0-9]*\/impact-initial$/.test(stage.key)||
     stage.directory!==join(root,stage.key.replace('/','-')))throw interruptedUnverified();
  const dir=stage.directory;
  const files=readCaptureGapOriginals(dir,[...new Set([...closedCaptureFiles,...Object.keys(proof.originals)])],undefined,true);
  const read=capturedRead(dir,files),sessionId=JSON.parse(read('session.json')).sessionId;
  const sent=rpcFrames(read('stdin.ndjson')),received=rpcFrames(read('stdout.ndjson'));
  const prompts=sent.filter(row=>row.method==='session/prompt'),prompt=prompts.at(-1);
  const records=[initial,...later];
  const inputs=records.map(row=>row.stage.inputSha256);
  if(JSON.parse(read('profile.json')).tool!=='agy'||!ownedProcessGroupEnded(JSON.parse(read('process.json')).pid)||
     prompts.length!==records.length||prompts.some((row,i)=>row.params?.sessionId!==sessionId||
       row.params.prompt?.length!==1||hash(row.params.prompt[0].text)!==inputs[i]||
       received.filter(reply=>!reply.method&&reply.id===row.id&&reply.result?.stopReason==='end_turn').length!==1)||
     !agyClosedPromptTerminal(sent,received,sessionId,prompt.id,JSON.parse(read('exit.json'))))
    throw interruptedUnverified();
  verifyAgyPermissionReplies(sent,received,sessionId);
  for(const row of records){
    if(row.stage.role!=='verifier_impact'||row.stage.materialSha256!==stage.materialSha256||
       row.stage.directory!==join(root,row.stage.key.replace('/','-'))||row.proof.native.sessionId!==sessionId)
      throw interruptedUnverified();
    for(const [name,ref] of Object.entries(row.proof.originals)){
      const bytes=name===agyInputAttachment&&row!==initial?readReviewAttachment(row.stage.directory).content:Buffer.from(read(name));
      const prefix=streams.includes(name)||name==='prompt-boundaries.ndjson';
      if(!prefix&&bytes.length!==ref.bytes||bytes.length<ref.bytes||hash(bytes.subarray(0,ref.bytes))!==ref.sha256)
        throw interruptedUnverified();
    }
  }
  return {role:'verifier_impact',sessionId,inputs,files};
}

export function retainReturnedReviewLane(stage:FormalStage,proof:ReturnedStageCapture['proof'],earlier:ReturnedStageCapture[]=[]):Lane{
  const directory=join(dirname(stage.directory),stage.key.split('/')[0]+'-correctness-initial');
  const returned=[...earlier,{stage,proof}];
  if(multi(returned))return retainHistory(dirname(stage.directory),'reviewer',returned);
  const files=readCaptureGapOriginals(directory,reviewOriginalFiles);
  const read=capturedRead(directory,files),binding=JSON.parse(read('binding.json'));
  const wire=read('stdin.ndjson').trimEnd().split('\n').map(line=>JSON.parse(line));
  const prompts=wire.filter(row=>row.method==='turn/start');
  const inputs=prompts.map(prompt=>hash(prompt.params?.input?.[0]?.text??''));
  if(returned.some(({stage})=>stage.role!=='reviewer')||canonical(inputs)!==canonical(returned.map(({stage})=>stage.inputSha256))||
     !ownedProcessGroupEnded(JSON.parse(read('process.json')).pid))
    throw interruptedUnverified();
  checkRetainedWire(returned,binding.sessionId,Object.fromEntries(streams.slice(0,2).map(name=>[name,Buffer.from(read(name))])));
  return {role:'reviewer',sessionId:binding.sessionId,inputs,files};
}
export function proveInvalidFormalReview(directory:string,stage:PendingStage,workspace:string,executable:string,earlier:ReturnedStageCapture[]=[]){
  const {lane,invalidText}=checkEndedFormalReview(directory,stage,workspace,executable,'invalid',earlier);
  return {lane,invalidText};
}

export function proveRefusedFormalReview(directory:string,stage:PendingStage,workspace:string,executable:string,earlier:ReturnedStageCapture[]=[]){
  return checkEndedFormalReview(directory,stage,workspace,executable,true,earlier).lane;
}

function sameReadbackExecutablePath(original:ExternalExecutable,reader:ExternalExecutable){
  return capturedExternalExecutable(reader,original.configuredPath)&&
    reader.entrypoint===original.entrypoint&&reader.realpath===original.realpath;
}

// The first logical review can span several failed clients. The queue
// determines which attempts exist. Confirm every link to the same initial
// material before doing another read-only native history observation.
async function repeatedInitialHistory(directory:string,stage:PendingStage,workspace:string,executable:string,segment:number){
  const dispatch=stage.dispatch,chain=dispatch?.initialContinuations,initial=stage.directory;
  if(stage.role!=='reviewer'||!/^round-[1-9]\d*\/correctness-initial$/.test(stage.key)||
     initial!==join(directory,stage.key.replace('/','-'))||!dispatch||!chain||!Number.isSafeInteger(segment)||
     segment<1||segment>=initialResumeLimit||dispatch.segment!==segment||chain.length!==segment||
     dispatch.followupSha256!==chain.at(-1)?.followupSha256||dispatch.priorTurnId!==chain.at(-1)?.priorTurnId)
    throw interruptedUnverified();
  const current=reviewSegmentPath(initial,segment),history=await interruptedReviewPage(current,'resume');
  const {binding,previousMessages:messages}=history;
  if(history.executable!==executable||binding.run!==directory||binding.workspace!==workspace||
     binding.sessionId!==dispatch.sessionId||binding.inputManifestSha256!==stage.materialSha256||
     binding.turnIds.length!==1||binding.turnIds[0]!==messages.at(-1)?.turnId||
     messages.length!==segment+1||new Set(messages.map(m=>m.turnId)).size!==messages.length)
    throw interruptedUnverified();
  const prior:Lane['files'][]=[];
  for(const [i,message] of messages.entries()){
    const record=chain[i-1],source=reviewSegmentPath(initial,i);
    const files=readCaptureGapOriginals(source,[...reviewOriginalFiles,...delegatedInitialFiles,...(i?['implementation-resume.json']:[])]);
    const read=capturedRead(source,files),launch=JSON.parse(read('launch.json')),identity=JSON.parse(read('binding.json'));
    const {rolePolicy,taskAndEvidence:task}=JSON.parse(message.input);
    if(message.final!==null||message.interruptedAnswer!==undefined||
       hash(message.input)!==(i?record?.followupSha256:stage.inputSha256)||
       rolePolicy?.source!=='adopted_workflow'||hash(rolePolicy.text)!==stage.systemSha256||
       task?.material?.sha256!==stage.materialSha256||canonical(task.material.candidate)!==canonical(stage.candidate)||
       canonical(task.responseShape)!==canonical(formalReviewSchema)||task.phase!==(i?'continue-interrupted-initial':'independent-initial')||
       !ownedProcessGroupEnded(JSON.parse(read('process.json')).pid)||launch.command!==executable||launch.cwd!==workspace||
       identity.sessionId!==binding.sessionId||identity.threadId!==binding.threadId||identity.workspace!==workspace||
       canonical(identity.turnIds)!==canonical([message.turnId]))throw interruptedUnverified();
    if(i){
      const link=JSON.parse(read('implementation-resume.json'));
      if(!record||record.segment!==i||record.sessionId!==binding.sessionId||record.priorTurnId!==messages[i-1]!.turnId||
         link.source!==reviewSegmentPath(initial,i-1)||link.proofSha256!==record.interruptedCaptureSha256||
         task.previousTurnId!==record.priorTurnId||task.originalInputSha256!==stage.inputSha256)
        throw interruptedUnverified();
    }
    prior.push(files);
  }
  return {history,prior};
}

export async function observeRepeatedInitialReview(directory:string,stage:PendingStage,workspace:string,executable:string,segment:number){
  const {history,prior}=await repeatedInitialHistory(directory,stage,workspace,executable,segment);
  const {binding}=history,files=prior.pop()!,local=[stage.dispatch!.followupSha256!];
  const lane:Lane={role:'reviewer',sessionId:binding.sessionId,files,inputs:[stage.inputSha256],
    history:{local,prior,attachments:{}}};
  const launch=JSON.parse(capturedRead(reviewSegmentPath(stage.directory,segment),files)('launch.json'));
  const children=reviewChildIds(history.previousMessages);
  const proof=await observeThread(directory,workspace,binding,launch,children);
  const read=capturedRead(join(directory,proof.name),proof.files);
  const replies=rpcFrames(read('stdout.ndjson')).filter(row=>Object.hasOwn(row,'id'));
  if(replies.length!==children.length+2||replies.some((row,i)=>row.method||row.id!==i+1||row.error||!row.result))
    throw interruptedUnverified();
  try{
    verifyImplementationHistory(replies[1].result.thread,history,workspace,undefined,replies.slice(2).map(row=>row.result.thread));
  }catch{throw interruptedUnverified();}
  return {proof,lane,history};
}

async function observeThread(directory:string,workspace:string,binding:ResultBinding,launch:{command:string;executableSelection:ExternalExecutable},children:string[]){
  for(const previous of readdirSync(directory).filter(name=>interruptedReadName.test(name))){
    const path=join(directory,previous);
    if(!lstatSync(join(path,'launch.json'),{throwIfNoEntry:false}))continue;
    const receipt=join(path,'process.json');
    if(!lstatSync(receipt,{throwIfNoEntry:false})||!ownedProcessGroupEnded(JSON.parse(readFileSync(receipt,'utf8')).pid))
      throw interruptedUnverified();
  }
  // The installation may have updated in place after the original process
  // ended. The new process can look up the original thread, never prompt it.
  const selected=selectExternalExecutable(launch.command);
  if(!sameReadbackExecutablePath(launch.executableSelection,selected))throw interruptedUnverified();
  const name='interrupted-review-read-'+randomUUID(),location=join(directory,name);
  await newStage(location);
  const reader=new LiveProcess(location,launch.command,lookupArgs,workspace,process.env,undefined,selected);
  if(children.length||binding.nativeResumeReplyId!==undefined)reader.useFormalReviewOutput();
  try{
    await reader.request('initialize',lookupInitialize,12000);
    reader.send({method:'initialized',params:{}});
    await reader.request('thread/read',{threadId:binding.threadId,includeTurns:true},12000);
    for(const threadId of children)await reader.request('thread/read',{threadId,includeTurns:true},12000);
  }finally{await reader.close();}
  const files=readCaptureGapOriginals(location,closedCaptureFiles);
  const read=capturedRead(location,files),opened=JSON.parse(read('launch.json'));
  const requests=[{id:1,method:'initialize',params:lookupInitialize},{method:'initialized',params:{}},
    ...[binding.threadId,...children].map((threadId,i)=>({id:i+2,method:'thread/read',params:{threadId,includeTurns:true}}))];
  if(!ownedProcessGroupEnded(JSON.parse(read('process.json')).pid)||opened.command!==launch.command||
     opened.cwd!==workspace||canonical(opened.args)!==canonical(lookupArgs)||
     !sameReadbackExecutablePath(launch.executableSelection,opened.executableSelection)||
     canonical(rpcFrames(read('stdin.ndjson')))!==canonical(requests))throw interruptedUnverified();
  return {name,files};
}

export async function observeInterruptedFormalReview(directory:string,stage:PendingStage,workspace:string,executable:string,earlier:ReturnedStageCapture[]=[]){
  const {binding,launch,lane,original,agents}=checkEndedFormalReview(directory,stage,workspace,executable,false,earlier);
  const proof=await observeThread(directory,workspace,binding,launch,agents?.children.map(c=>c.threadId)??[]);
  verifyInterruptedReview(directory,original,lane,proof);
  return {proof,lane};
}

const rpcFrames=(wire:string)=>wire.trimEnd().split('\n').map(line=>JSON.parse(line));

// An older host only recorded "executor_rpc_error". Recover its original
// inspection boundary only from a unique closed, read-only history query
// between those two progress events. Never infer this from an RPC code alone.
export function peerLoginRequired(root:string,round:number,executable:string,sessionId:string,since:string,until:string){
  try{
    const from=Date.parse(since),to=Date.parse(until);
    const workspace=join(root,'round-'+round+'-impact-project-worktree');
    const matches=readdirSync(root).filter(n=>/^peer-history-[a-f0-9-]{36}$/.test(n)).filter(n=>{
      const path=join(root,n,'launch.json'),stat=lstatSync(path);
      if(!stat.isFile()||stat.size>65536||stat.nlink!==1||realpathSync(path)!==path)return false;
      const at=Date.parse(JSON.parse(readFileSync(path,'utf8')).startedAt);
      return at>=from&&at<=to;
    });
    if(matches.length!==1||!sessionId)return false;
    const path=join(root,matches[0]!);
    const files=readClosedCapture(path,closedCaptureFiles);
    const read=capturedRead(path,files);
    const launch=JSON.parse(read('launch.json')),end=Date.parse(JSON.parse(read('exit.json')).at);
    const sent=rpcFrames(read('stdin.ndjson')),replies=rpcFrames(read('stdout.ndjson'));
    return launch.command===executable&&launch.cwd===workspace&&canonical(launch.args)==='["acp"]'&&
      capturedExternalExecutable(launch.executableSelection,executable)&&
      Date.parse(launch.startedAt)>=from&&Date.parse(launch.startedAt)<=end&&end<=to&&
      sent.length===2&&sent[0].method==='initialize'&&sent[1].method==='session/load'&&sent[0].id!==sent[1].id&&
      canonical(sent[1].params)===canonical({sessionId,cwd:workspace,mcpServers:[]})&&
      replies.length===2&&!replies.some(row=>row.method)&&replies[0].id===sent[0].id&&
      replies[0].result?.agentInfo?.name==='Antigravity ACP Server'&&replies[1].id===sent[1].id&&
      !replies[1].result&&replies[1].error?.code===-32000&&replies[1].error.message==='Authentication required';
  }catch{return false;}
}

/** Recheck the original Google seat and exact input before closing a refusal,
 * missing final answer, or malformed answer without a formal judgment. */
function readReviewAttachment(directory:string){
  const path=join(directory,agyInputAttachment),stat=lstatSync(path);
  if(!stat.isFile()||stat.nlink!==1||stat.size>16*1024*1024||realpathSync(path)!==path)throw interruptedUnverified();
  const content=readFileSync(path);
  if(content.length!==stat.size)throw interruptedUnverified();
  return {sha256:hash(content),bytes:content.length,content};
}
export function readClosedAgyReplyWithoutJudgment(request:PeerRequest,stage:PendingStage,expected?:Lane,earlier:ReturnedStageCapture[]=[]){
  const checked=multi(earlier,stage)?inspectHistory(dirname(stage.directory),earlier,stage):null;
  const directory=checked?.directory??join(dirname(stage.directory),stage.key.split('/')[0]+'-impact-initial');
  const late=stage.directory!==directory;
  const files=readClosedCapture(directory,agyCaptureNames(false,!!request.agyLocalEvidence&&!late),expected?.files,'agy-closed');
  if(files['stdout.ndjson']!.bytes+files['stderr.txt']!.bytes>reviewOutputBytes)throw interruptedUnverified();
  const originals=Object.fromEntries(Object.entries(files).map(([name,ref])=>{
    if(ref.bytes>reviewFileBytes(name,16*1024*1024))throw interruptedUnverified();
    const bytes=readFileSync(join(directory,name));
    if(bytes.length!==ref.bytes||hash(bytes)!==ref.sha256)throw interruptedUnverified();
    return [name,bytes];
  }));
  const read=(name:string)=>JSON.parse(originals[name]!.toString());
  const sent=rpcFrames(originals['stdin.ndjson']!.toString()),received=rpcFrames(originals['stdout.ndjson']!.toString());
  const prompt=sent.filter(row=>row.method==='session/prompt');
  const session=read('session.json'),process=read('process.json'),selected=request.aiSelections?.verifier_impact;
  const boundaries=rpcFrames(originals['prompt-boundaries.ndjson']!.toString()),boundary=boundaries.at(-1),lastPrompt=prompt.at(-1);
  const terminal=agyClosedPromptTerminal(sent,received,session.sessionId,lastPrompt?.id,read('exit.json'));
  if(stage.role!=='verifier_impact'||selected?.tool!=='agy'||!ownedProcessGroupEnded(process.pid)||
     prompt.length<1||!late&&prompt.length!==1||boundaries.length!==prompt.length||!Number.isSafeInteger(boundary?.stdoutEvents)||
     boundary.stdoutEvents<0||!terminal)
    throw interruptedUnverified();
  const inputs=prompt.map(row=>hash(row.params?.prompt?.[0]?.text??''));
  if(checked?canonical(checked.history.local)!==canonical(inputs):earlier.length&&canonical(inputs)!==canonical([...earlier.map(({stage})=>stage.inputSha256),stage.inputSha256]))
    throw interruptedUnverified();
  if(!checked)checkRetainedWire(earlier,session.sessionId,originals);
  let attachment:FormalCaptureGap['latePeerAttachment'];
  if(late&&request.agyLocalEvidence){
    const {content,...ref}=readReviewAttachment(stage.directory);
    originals[agyInputAttachment]=content;attachment=ref;
  }
  const reply=terminal.frame.result,refused=reply.stopReason==='refusal',events=received.slice(boundary.stdoutEvents,terminal.index+1);
  const final=refused?readAgyRefusalText(events,session.sessionId,reply,selected):
    parseAcpPrompt(events,session.sessionId,reply,selected,true,true,true);
  const native={company:'Google',tool:'agy',sessionId:session.sessionId,requestId:lastPrompt.id,
    model:selected.model,effort:selected.effort,promptBoundaryVerified:true,
    billingRoute:'google_ai_subscription',subscriptionTier:personalAntigravityTier(session)};
  verifyFormalAgyPeer(request,{...stage,inputSha256:stage.dispatch?.followupSha256??stage.inputSha256},native,originals,final,true,refused);
  const lane:Lane={role:'verifier_impact',sessionId:session.sessionId,inputs:checked?.inputs??inputs,files,
    ...(checked?{history:checked.history}:{})};
  if(expected&&canonical(expected)!==canonical(lane))throw interruptedUnverified();
  if(refused)return {lane,final,attachment,reason:'native_model_refused' as const};
  const rejected={lane,final,attachment,reason:final.trim()?'formal_agy_response_format_invalid' as const:'formal_agy_response_missing' as const};
  // A confirmation answers the correction proposal, not the original
  // assessment schema. Never classify a valid confirmation as a gap.
  if(stage.dispatch?.verificationCorrection){
    const source=checked?.pendingCorrection;
    if(!source||source.attachmentSha256!==attachment?.sha256)throw interruptedUnverified();
    try{correctedVerification(source.input,source.invalidFinal,source.attachment,lastPrompt.params.prompt[0].text,final);}
    catch{return rejected;}
    throw interruptedUnverified();
  }
  let report:unknown;
  try{report=parseFormalReportText(final);}
  catch(error){
    if(!(error instanceof SyntaxError))throw error;
    return rejected;
  }
  const input=JSON.parse(lastPrompt.params.prompt[0].text);
  const material=request.agyLocalEvidence?read(agyInputAttachment):input.taskAndEvidence;
  if(material?.material?.sha256!==stage.materialSha256)throw interruptedUnverified();
  const schema=canonical(material.responseShape);
  if(schema===canonical(formalReviewSchema)){
    try{validateFormalReview(report,stage.candidate.H,stage.materialSha256);}
    catch{return rejected;}
  }else if(schema===canonical(formalVerificationSchema)){
    const {batch}=material;
    if(!batch||canonical(batch.candidate)!==canonical(stage.candidate)||!Array.isArray(batch.findings)||
       hash(canonical({candidate:batch.candidate,reviewSha256:batch.reviewSha256,findings:batch.findings}))!==batch.sha256)
      throw interruptedUnverified();
    try{validateVerificationPart(report,batch,material.verificationFocus);}
    catch{return rejected;}
  }
  throw interruptedUnverified();
}

const agyNativeSubagent=(item:any)=>item.kind==='other'&&item.title==='Run invoke_subagent'&&
  ['completed','failed'].includes(item.status)&&Object.keys(item.rawInput??{}).sort().join()=== 'Prompt,Role,TypeName'&&
  Object.values(item.rawInput).every(value=>typeof value==='string'&&value.length>0);
function readEndedAgyPermission(directory:string,files:Lane['files'],resumed?:string,fragment=false){
  const read=capturedRead(directory,files),launch=JSON.parse(read('launch.json'));
  const session=JSON.parse(read('session.json')),initialize=JSON.parse(read('initialize.json'));
  const profile=JSON.parse(read('profile.json')),identity=JSON.parse(read('executable.json'));
  const nativeProject=JSON.parse(read('native-project.json')),sessionId=session.sessionId;
  const input=read('stdin.ndjson'),output=read('stdout.ndjson');
  const sent=rpcFrames(input),received=rpcFrames(output);
  const failed=!!files['capture-failure.json'];
  const receivedRequests=received.filter(frame=>frame.method&&Object.hasOwn(frame,'id'));
  const {answered,unanswered}=agyPermissionTranscript(sent,received,sessionId);
  const request=receivedRequests.at(-1),permission=agyCommandPermission(request,sessionId);
  const prompts=sent.filter(frame=>frame.method==='session/prompt'),prompt=prompts[0],text=prompt?.params?.prompt?.[0]?.text;
  const close=failed?null:sent.at(-1),last=received.at(-1);
  const boundaries=rpcFrames(read('prompt-boundaries.ndjson')),boundary=boundaries[0];
  const reply=(id:unknown)=>received.find(frame=>!frame.method&&frame.id===id)?.result;
  const updates=received.filter(frame=>frame.method==='session/update').map(frame=>frame.params?.update);
  const observedTools=new Map<string,any>();
  for(const update of updates){
    if(!['tool_call','tool_call_update'].includes(update?.sessionUpdate))continue;
    if(typeof update.toolCallId!=='string'||!update.toolCallId)throw interruptedUnverified();
    observedTools.set(update.toolCallId,{...observedTools.get(update.toolCallId),...update});
  }
  const lastUpdate=received.findLastIndex(frame=>!!frame.method);
  const terminal=failed?canonical(request)===canonical(JSON.parse(read('native-interaction-request.json')))&&
    canonical(last)===canonical(request):
    agyClosedPendingPrompt(close,prompt,received.slice(lastUpdate+1),sessionId);
  const permissionIds=[...answered.map(row=>row.request.toolCallId),...unanswered.map(row=>row.toolCallId)];
  if(new Set(permissionIds).size!==permissionIds.length||
     receivedRequests.some(row=>row.params.toolCall.status!=='pending')||
     failed&&(!permission||unanswered.length!==1||unanswered[0]?.sha256!==permission.sha256)||
     failed&&answered.length>0||
     !terminal||
     !ownedProcessGroupEnded(JSON.parse(read('process.json')).pid)||initialize.agentInfo?.name!=='Antigravity ACP Server'||
     !initialize.agentCapabilities?.loadSession||canonical(launch.args)!==canonical(['acp'])||
     !capturedExternalExecutable(launch.executableSelection,launch.command)||
     canonical(identity.externalSelection)!==canonical(launch.executableSelection)||
     profile.tool!=='agy'||profile.auth!=='subscription'||canonical(profile.env)!=='{}'||canonical(profile.files)!=='{}'||
     nativeProject.tool!=='agy'||nativeProject.workspace!==launch.cwd||
     sent[0]?.method!=='initialize'||canonical(reply(sent[0].id))!==canonical(initialize)||
     sent[1]?.method!==(resumed?'session/resume':'session/new')||
     resumed&&(!initialize.agentCapabilities?.sessionCapabilities?.resume||sessionId!==resumed)||
     canonical(sent[1].params)!==canonical({cwd:launch.cwd,mcpServers:[],...(resumed?{sessionId:resumed}:{})})||
     canonical(reply(sent[1].id))!==canonical(session)||
     sent.slice(2,sent.indexOf(prompt)).some(frame=>frame.method!=='session/set_config_option'||frame.params?.sessionId!==sessionId)||
     sent.slice(sent.indexOf(prompt)+1,failed?undefined:-1).some(frame=>frame.method)||
     prompts.length!==1||
     prompt?.method!=='session/prompt'||typeof text!=='string'||canonical(prompt.params)!==canonical({sessionId,prompt:[{type:'text',text}]})||
     received.slice(0,lastUpdate+1).some(frame=>!frame.method&&frame.id===prompt.id)||
     !fragment&&updates.some(update=>update?.sessionUpdate==='agent_message_chunk')||
     unanswered.some(request=>{
       const item=observedTools.get(request.toolCallId);
       if(request.path!==undefined)return !item||item.kind!=='read'||item.rawInput?.Path!==request.path||
         !['pending','in_progress'].includes(item.status);
       return !item||item.kind!=='execute'||item.rawInput?.CommandLine!==request.command||
         !['pending','in_progress'].includes(item.status)&&!agyPermissionTimedOut(item,request.command);
     })||
     answered.some(({request})=>{
       const item=observedTools.get(request.toolCallId);
       return !['completed','failed'].includes(item?.status)||
         (request.path===undefined
           ?item.kind!=='execute'||item.rawInput?.CommandLine!==request.command
           :item.kind!=='read'||item.rawInput?.Path!==request.path);
     })||
     [...observedTools.values()].some(item=>item.kind!=='read'&&!permissionIds.includes(item.toolCallId)&&!agyNativeSubagent(item))||
     boundaries.length!==1||boundary.schemaVersion!==1||boundary.requestId!==prompt.id||
     !Number.isSafeInteger(boundary.stdinBytes)||boundary.stdinBytes<0||
     !Number.isSafeInteger(boundary.stdoutBytes)||boundary.stdoutBytes<0||boundary.stdoutBytes>=Buffer.byteLength(output)||
     hash(Buffer.from(output).subarray(0,boundary.stdoutBytes))!==boundary.stdoutSha256||
     hash(Buffer.from(input).subarray(0,boundary.stdinBytes))!==boundary.stdinSha256||
     Buffer.from(input).subarray(boundary.stdinBytes).toString().split('\n')[0]!==JSON.stringify(prompt)||
     hash(JSON.stringify(prompt)+'\n')!==boundary.requestSha256)
    throw interruptedUnverified();
  const attachment=files[agyInputAttachment];
  if(attachment){
    const ref=JSON.parse(text).taskAndEvidence?.originalInput;
    if(ref?.path!==join(directory,agyInputAttachment)||ref.bytes!==attachment.bytes||ref.sha256!==attachment.sha256)
      throw interruptedUnverified();
    read(agyInputAttachment);
  }
  const reason:AgyInterruption=unanswered.length?'formal_agy_permission_interrupted':'formal_agy_prompt_interrupted';
  return {launch,sessionId,unanswered,answered,observedTools,initialize:sent[0].params,inputSha256:hash(text),reason};
}

// A later transport can contain exactly one cancelled material prompt. It
// must have closed while awaiting a single never-answered command. Do not
// use this proof for implementations, edits, new sessions or silent retries.
export function cancelledAgyPage(directory:string,stage:FormalStage,workspace:string,executable:string,sessionId:string){
  const files=readClosedCapture(directory,agyCaptureNames(false,false),undefined,'agy-closed');
  const ended=readEndedAgyPermission(directory,files,sessionId);
  const attachment=readReviewAttachment(stage.directory);
  const raw=capturedRead(directory,files)('stdin.ndjson'),sent=rpcFrames(raw);
  const prompt=sent.find(r=>r.method==='session/prompt'),input=prompt.params.prompt[0].text;
  const ref=JSON.parse(input).taskAndEvidence?.originalInput,body=JSON.parse(attachment.content.toString());
  const permission=ended.unanswered[0];
  if(stage.role!=='verifier_impact'||!/^round-[1-9]\d*\/impact-material-[1-9]\d*$/.test(stage.key)||
      !sessionId||ended.launch.cwd!==workspace||ended.launch.command!==executable||ended.inputSha256!==stage.inputSha256||
      ended.answered.length||ended.unanswered.length!==1||!permission||permission.path!==undefined||
      ended.observedTools.size!==1||!ended.observedTools.has(permission.toolCallId)||
      !Number.isSafeInteger(prompt.id)||ref?.path!==join(stage.directory,agyInputAttachment)||
      ref.sha256!==attachment.sha256||ref.bytes!==attachment.bytes||
      body.phase!=='fixed-review-material'||body.material?.sha256!==stage.materialSha256)
    throw interruptedUnverified();
  return {input,requestId:prompt.id as number,permission,files,attachmentSha256:attachment.sha256,readTool:undefined};
}

// Split this client at its last sealed successful reply. No unbound
// input, partial earlier output or intervening prompt may enter the suffix.
function agyPromptSuffix(directory:string,stage:FormalStage,workspace:string,executable:string,
  sessionId:string,previous:Record<string,any>){
  const files=readClosedCapture(directory,[...agyOriginalFiles,'selection.json'],undefined,'agy-closed');
  const read=capturedRead(directory,files),launch=JSON.parse(read('launch.json'));
  if(stage.role!=='verifier_impact'||
     !sessionId||previous.native?.sessionId!==sessionId||!Number.isSafeInteger(previous.native.requestId)||
     launch.cwd!==workspace||launch.command!==executable||!ownedProcessGroupEnded(JSON.parse(read('process.json')).pid))
    throw interruptedUnverified();
  const prefix=previous.originals;
  for(const name of ['process.json','launch.json','session.json','initialize.json','executable.json','native-project.json','profile.json','selection.json']){
    if(!prefix?.[name]||canonical(files[name])!==canonical(prefix[name]))throw interruptedUnverified();
  }
  const split=(name:string)=>{
    const bytes=Buffer.from(read(name)),ref=prefix[name];
    if(!ref||!Number.isSafeInteger(ref.bytes)||ref.bytes<=0||ref.bytes>=bytes.length||bytes[ref.bytes-1]!==10||
       bytes.at(-1)!==10||hash(bytes.subarray(0,ref.bytes))!==ref.sha256)throw interruptedUnverified();
    return {prior:rpcFrames(bytes.subarray(0,ref.bytes).toString()),tail:rpcFrames(bytes.subarray(ref.bytes).toString())};
  };
  const tx=split('stdin.ndjson'),rx=split('stdout.ndjson'),boundaries=split('prompt-boundaries.ndjson');
  const prompt=tx.tail[0],close=tx.tail.at(-1),[boundary]=boundaries.tail,input=prompt?.params?.prompt?.[0]?.text;
  if(tx.prior.findLast(frame=>frame.method==='session/prompt')?.id!==previous.native.requestId||
     rx.prior.at(-1)?.id!==previous.native.requestId||rx.prior.at(-1)?.result?.stopReason!=='end_turn'||
     tx.tail.length<2||tx.tail.slice(1,-1).some(m=>m.method)||prompt.method!=='session/prompt'||
     typeof input!=='string'||hash(input)!==stage.inputSha256||
     canonical(prompt)!==canonical({jsonrpc:'2.0',id:prompt.id,method:'session/prompt',params:prompt.params})||
     canonical(close)!==canonical({jsonrpc:'2.0',id:close.id,method:'session/close',params:{sessionId}})||
     prompt.id!==previous.native.requestId+1||close.id!==prompt.id+1||
     canonical(prompt.params)!==canonical({sessionId,prompt:[{type:'text',text:input}]})||
     boundaries.tail.length!==1||boundaries.prior.at(-1)?.requestId!==previous.native.requestId||
     boundary.schemaVersion!==1||boundary.requestId!==prompt.id||boundary.stdoutEvents!==rx.prior.length||
     boundary.stdinBytes!==prefix['stdin.ndjson'].bytes||boundary.stdinSha256!==prefix['stdin.ndjson'].sha256||
     boundary.stdoutBytes!==prefix['stdout.ndjson'].bytes||boundary.stdoutSha256!==prefix['stdout.ndjson'].sha256||
     boundary.requestSha256!==hash(JSON.stringify(prompt)+'\n')||
     !read('stdin.ndjson').endsWith(tx.tail.map(m=>JSON.stringify(m)+'\n').join('')))throw interruptedUnverified();
  return {files,read,launch,tx,rx,prompt,close,input:input as string};
}

// A complete answer with an invalid ID is immutable. Reopen its exact
// suffix after the preceding sealed reply, including all tool traffic.
// Its author must confirm the sole proposed change in a separate prompt.
export function endedAgyCorrectionSource(directory:string,stage:FormalStage,correction:VerificationCorrection,
  previous:Record<string,any>){
  const {sessionId,segment}=correction,round=stage.key.split('/')[0]!,root=dirname(stage.directory);
  const workspace=join(root,round+'-impact-project-worktree'),initial=join(root,round+'-impact-initial');
  if(impactExchangeStage(stage.key)?.round!==0||stage.directory!==join(root,stage.key.replace('/','-'))||
     !Number.isSafeInteger(segment)||segment<1||directory.length!==initial.length+(segment-1)*'-continued'.length||
     directory!==reviewSegmentPath(initial,segment-1)||
     correction.formerInputSha256!==stage.inputSha256||!previous.originals?.['launch.json'])throw interruptedUnverified();
  const executable=JSON.parse(capturedRead(directory,previous.originals)('launch.json')).command;
  const {files:all,read,tx,rx,prompt,input}=agyPromptSuffix(directory,stage,workspace,executable,sessionId,previous);
  const {'selection.json':selection,...files}=all;
  if(canonical(files)!==canonical(correction.files)||canonical(selection)!==canonical(previous.originals['selection.json'])||
     String(prompt.id)!==correction.priorTurnId||files['stdout.ndjson']!.bytes+files['stderr.txt']!.bytes>reviewOutputBytes||
     files['stdin.ndjson']!.bytes>24*1024*1024)throw interruptedUnverified();
  const terminal=agyClosedPromptTerminal([...tx.prior,...tx.tail],[...rx.prior,...rx.tail],sessionId,prompt.id,JSON.parse(read('exit.json')));
  const choice=JSON.parse(read('selection.json')).requested;
  if(terminal?.frame.result.stopReason!=='end_turn'||choice?.model!==previous.native.model||
     choice.effort!==previous.native.effort)throw interruptedUnverified();
  const invalidFinal=parseAcpPrompt(rx.tail.slice(0,terminal.index-rx.prior.length+1),sessionId,terminal.frame.result,choice,true,true);
  const {content:attachment,sha256:attachmentSha256}=readReviewAttachment(stage.directory);
  const envelope=JSON.parse(input),body=JSON.parse(attachment.toString());
  if(hash(invalidFinal)!==correction.invalidFinalSha256||envelope.workspace!==workspace||
     envelope.rolePolicy?.source!=='adopted_workflow'||hash(envelope.rolePolicy.text)!==stage.systemSha256||
     envelope.taskAndEvidence?.phase!==stage.key.split('/')[1]||canonical(body.batch?.candidate)!==canonical(stage.candidate)||
     hash(correctionInput(input,invalidFinal,attachment))!==correction.followupSha256)throw interruptedUnverified();
  const originals=Object.fromEntries(Object.keys(files).map(name=>[name,Buffer.from(read(name))]));
  originals[agyInputAttachment]=attachment;
  verifyFormalAgyPeer({nativePeerWorkspace:true,agyLocalEvidence:true,aiSelections:{verifier_impact:{...choice,tool:'agy',executable}}},
    stage,{...previous.native,requestId:prompt.id},originals,invalidFinal,true);
  return {input,invalidFinal,requestId:prompt.id as number,files,attachmentSha256,attachment};
}

// Only the material immediately after an existing reply in this same
// client may use this route. The caller must match these tool fingerprints
// against the independent session/load before continuing.
export function cancelledAgyMaterial(directory:string,stage:FormalStage,workspace:string,executable:string,
  sessionId:string,previous:Record<string,any>){
  if(!/^round-[1-9]\d*\/impact-material-[1-9]\d*$/.test(stage.key)||
     stage.directory!==join(dirname(directory),stage.key.replace('/','-'))||
     workspace!==join(dirname(directory),stage.key.split('/')[0]+'-impact-project-worktree'))throw interruptedUnverified();
  const {files,read,launch,tx,rx,prompt,close,input}=agyPromptSuffix(directory,stage,workspace,executable,sessionId,previous);
  const last=rx.tail.findLastIndex(m=>!!m.method);
  const priorIds=new Set(rx.prior.filter(m=>m.method==='session/request_permission').map(m=>m.id));
  const priorTools=new Set(rx.prior.map(m=>m.params?.update?.toolCallId).filter(Boolean));
  const envelope=JSON.parse(input),ref=envelope.taskAndEvidence?.originalInput,attachment=readReviewAttachment(stage.directory);
  const body=JSON.parse(attachment.content.toString()),profile=JSON.parse(read('profile.json'));
  const prior=tx.prior.findLast(m=>m.method==='session/prompt');
  if(prior?.params?.sessionId!==sessionId||hash(prior.params.prompt[0].text)!==(previous.followupSha256??previous.inputSha256)||
     JSON.parse(read('session.json')).sessionId!==sessionId||profile.tool!=='agy'||profile.auth!=='subscription'||
     JSON.parse(read('native-project.json')).workspace!==workspace||canonical(launch.args)!=='["acp"]'||
     !agyClosedPendingPrompt(close,prompt,rx.tail.slice(last+1),sessionId)||
     rx.tail.slice(0,last+1).some(m=>m.params?.sessionId!==sessionId||
       (m.method==='session/request_permission'?priorIds.has(m.id)||priorTools.has(m.params.toolCall?.toolCallId):
        m.method!=='session/update'||Object.hasOwn(m,'id')||priorTools.has(m.params.update?.toolCallId)||
        !['agent_thought_chunk','usage_update','tool_call','tool_call_update'].includes(m.params.update?.sessionUpdate)))||
     ref?.path!==join(stage.directory,agyInputAttachment)||ref.sha256!==attachment.sha256||ref.bytes!==attachment.bytes||
     envelope.workspace!==workspace||envelope.rolePolicy?.source!=='adopted_workflow'||hash(envelope.rolePolicy.text)!==stage.systemSha256||
     envelope.taskAndEvidence.phase!=='fixed-review-material'||body.phase!=='fixed-review-material'||
     body.material?.sha256!==stage.materialSha256||canonical(body.material.candidate)!==canonical(stage.candidate)||
     envelope.expectedResponse?.candidateH!==stage.candidate.H||envelope.expectedResponse.reviewedInputSha256!==stage.materialSha256||
     canonical(envelope.expectedResponse.schema)!==canonical(body.responseShape))throw interruptedUnverified();
  const transcript=agyPermissionTranscript(tx.tail,rx.tail,sessionId),permission=transcript.unanswered[0];
  if(!permission)throw interruptedUnverified();
  const tools=interruptedPeerTools(stage,{...transcript,launch,sessionId},tx.tail,rx.tail,new Map(),directory,JSON.parse(read('exit.json')).at);
  return {input,requestId:prompt.id as number,permission,files,attachmentSha256:attachment.sha256,
    tools:tools.map(t=>hash(canonical(t))),readTool:undefined};
}

// A verifier can finish some attachment ranges and still lose another
// permission. Match all ranges in tool-start order against session/load.
export function cancelledAgyVerification(directory:string,stage:FormalStage,workspace:string,executable:string,
  sessionId:string,previous:Record<string,any>){
  if(stage.role!=='verifier_impact'||!impactExchangeStage(stage.key)||stage.directory!==join(dirname(directory),stage.key.replace('/','-'))||
     workspace!==join(dirname(directory),stage.key.split('/')[0]+'-impact-project-worktree'))throw interruptedUnverified();
  const standalone=!Object.keys(previous).length;
  const {files,read,launch,tx,rx,prompt,close,input}=standalone?
    standaloneVerification(directory,stage,workspace,executable,sessionId):
    agyPromptSuffix(directory,stage,workspace,executable,sessionId,previous);
  const stop=rx.tail.findLastIndex(m=>m.method)+1;
  if(!agyClosedPendingPrompt(close,prompt,rx.tail.slice(stop),sessionId)||
     !standalone&&rx.tail.length-stop!==2)throw interruptedUnverified();
  const attachment=readReviewAttachment(stage.directory),path=join(stage.directory,agyInputAttachment);
  const envelope=JSON.parse(input),ref=envelope.taskAndEvidence?.originalInput,body=JSON.parse(attachment.content.toString());
  if(ref?.path!==path||ref.sha256!==attachment.sha256||ref.bytes!==attachment.bytes||envelope.workspace!==workspace||
     envelope.taskAndEvidence.phase!==stage.key.split('/')[1]||body.material?.sha256!==stage.materialSha256||
     canonical(body.batch?.candidate)!==canonical(stage.candidate)||envelope.expectedResponse?.candidateH!==stage.candidate.H||
     envelope.expectedResponse.batchSha256!==body.batch.sha256||
     hash(canonical({candidate:body.batch.candidate,reviewSha256:body.batch.reviewSha256,findings:body.batch.findings}))!==body.batch.sha256)
    throw interruptedUnverified();
  const ids=new Set(rx.prior.filter(m=>m.method==='session/request_permission').map(m=>m.id));
  const prior=new Set(rx.prior.map(m=>m.params?.update?.toolCallId).filter(Boolean));
  const transcript=agyPermissionTranscript(tx.tail,rx.tail,sessionId);
  const {answered,unanswered}=transcript;
  if(!unanswered.length||[...unanswered,...answered.map(a=>a.request)].some(r=>r.path!==path||ids.has(r.id)))
    throw interruptedUnverified();
  const requests=new Set(unanswered.map(r=>r.toolCallId)),readTools:any[]=[];
  for(const row of rx.tail.slice(0,stop)){
    if(row.params?.sessionId!==sessionId)throw interruptedUnverified();
    if(row.method==='session/request_permission')continue;
    const u=row.params.update;
    if(row.method!=='session/update'||Object.hasOwn(row,'id')||
       !['agent_thought_chunk','usage_update','tool_call','tool_call_update'].includes(u?.sessionUpdate))
      throw interruptedUnverified();
    if(u.sessionUpdate==='tool_call'){
      if(prior.has(u.toolCallId)||u.kind!=='read'||u.name!=='read_file'||u.rawInput?.Path!==path)throw interruptedUnverified();
      if(requests.has(u.toolCallId))readTools.push({...u,status:'pending'});
    }
  }
  const evidence=interruptedPeerTools(stage,{...transcript,sessionId,launch},tx.tail,rx.tail,new Map(),
    directory,JSON.parse(read('exit.json')).at,attachment.content);
  const permission=unanswered.find(r=>r.toolCallId===readTools[0]?.toolCallId);
  if(!permission||readTools.length!==unanswered.length||evidence.length!==answered.length+unanswered.length)
    throw interruptedUnverified();
  return {input,requestId:prompt.id as number,permission,files,attachmentSha256:attachment.sha256,
    readTool:readTools[0],readTools,other:body.other,completedReads:answered.length,
    standalone,verifiedReads:evidence.map(t=>hash(canonical(t)))};
}

// The first prompt after a transport change has no preceding report in
// this client. Its own resumed session, selection and byte boundary bind it.
function standaloneVerification(directory:string,stage:FormalStage,workspace:string,executable:string,sessionId:string){
  const files=readClosedCapture(directory,[...agyOriginalFiles,'selection.json'],undefined,'agy-closed');
  const ended=readEndedAgyPermission(directory,files,sessionId),read=capturedRead(directory,files);
  const sent=rpcFrames(read('stdin.ndjson')),received=rpcFrames(read('stdout.ndjson'));
  const index=sent.findIndex(r=>r.method==='session/prompt'),prompt=sent[index],close=sent.at(-1);
  const boundary=rpcFrames(read('prompt-boundaries.ndjson'))[0],n=boundary.stdoutEvents;
  const input:string=prompt.params.prompt[0].text,envelope=JSON.parse(input);
  const bytes=Buffer.from(read('stdout.ndjson')),prefix=bytes.subarray(0,boundary.stdoutBytes);
  const selection=JSON.parse(read('selection.json')),choice=selection.requested;
  const expected=choice?.effort===null?['model']:['model','thought_level'];
  const changes=sent.slice(2,index);
  let options=JSON.parse(read('session.json')).configOptions;
  if(selection.modelSelectionAcknowledged!==true||!choice?.model||changes.length!==expected.length)
    throw interruptedUnverified();
  for(const [i,name] of expected.entries()){
    const request=changes[i],value=name==='model'?choice.model:choice.effort;
    if(request.params?.configId!==acpOptions(options,name)?.id||request.params?.value!==value)
      throw interruptedUnverified();
    options=received.find(m=>!m.method&&m.id===request.id)?.result?.configOptions;
    if(acpOptions(options,name)?.currentValue!==value)throw interruptedUnverified();
  }
  if(acpOptions(options,'model')?.currentValue!==choice.model||selection.reportedModel!==choice.model||
     choice.effort!==null&&selection.reportedEffort!==choice.effort)throw interruptedUnverified();
  if(!sessionId||ended.launch.cwd!==workspace||ended.launch.command!==executable||ended.inputSha256!==stage.inputSha256||
     !ended.unanswered.length||envelope.rolePolicy?.source!=='adopted_workflow'||hash(envelope.rolePolicy.text)!==stage.systemSha256||
     !Number.isSafeInteger(prompt.id)||close.id!==prompt.id+1||!Number.isSafeInteger(n)||n<1||n>=received.length||
     prefix.at(-1)!==10||rpcFrames(prefix.toString()).length!==n||
     received.slice(0,n).some(row=>row.method&&(row.method!=='session/update'||row.params?.sessionId!==sessionId||
       !['available_commands_update','usage_update','session_info_update','config_option_update'].includes(row.params.update?.sessionUpdate)))||
     sent.slice(0,index).some(m=>received.slice(0,n).filter(r=>!r.method&&r.id===m.id&&r.result&&!r.error).length!==1)||
     received.slice(0,n).filter(r=>!r.method).length!==index)
    throw interruptedUnverified();
  return {files,read,launch:ended.launch,prompt,close,input,tx:{prior:sent.slice(0,index),tail:sent.slice(index)},
    rx:{prior:received.slice(0,n),tail:received.slice(n)}};
}

// The native reader stops before a split UTF-8 character. The next byte
// offset can therefore be a few bytes below a multiple of the 45 KiB cap.
function checkVerificationRead(bytes:Buffer,raw:any,result:string){
  const lines=bytes.toString().replace(/\n$/,'').split('\n');
  const start=raw.StartLine,last=Math.min(raw.EndLine,start+799,lines.length),offset=raw.ByteOffset??0;
  const range=Buffer.from(lines.slice(start-1,last).join('\n'));
  if(!Number.isSafeInteger(offset)||offset<0||offset>=range.length||(range[offset]!&192)===128)
    throw interruptedUnverified();
  let limit=Math.min(offset+46080,range.length);
  while(limit<range.length&&(range[limit]!&192)===128)limit--;
  const description=start+'-'+last+' of '+lines.length;
  const shown=range.length<=46080?'Showing lines '+description:
    'Partial read (lines '+description+'). Showing bytes '+offset+'-'+limit+' of '+range.length+' in this line range'+
    (limit===range.length?'.':', truncated at the 46080-byte limit. To read the rest of this line range, call this tool again with the same StartLine and EndLine and ByteOffset='+limit+'.');
  if(!Buffer.from(result).equals(Buffer.concat([Buffer.from(shown+'\n'),range.subarray(offset,limit)])))
    throw interruptedUnverified();
}

// A closed transport with an incomplete verification answer is not a
// judgment. The caller must match every completed tool and the exact text
// against a separate session/load before continuing the original prompt.
export function interruptedAgyVerificationFollowup(directory:string,stage:FormalStage,workspace:string,
  executable:string,sessionId:string,expectedSha256:string){
  if(!impactExchangeStage(stage.key)||stage.role!=='verifier_impact'||!sessionId||
     stage.directory!==join(dirname(directory),stage.key.replace('/','-'))||
     workspace!==join(dirname(directory),stage.key.split('/')[0]+'-impact-project-worktree'))throw interruptedUnverified();
  const files=readClosedCapture(directory,[...agyOriginalFiles,'selection.json'],undefined,'agy-closed');
  const ended=readEndedAgyPermission(directory,files,sessionId,true);
  const read=capturedRead(directory,files),tx=rpcFrames(read('stdin.ndjson')),rx=rpcFrames(read('stdout.ndjson'));
  const prompt=tx.find(m=>m.method==='session/prompt'),input:string=prompt.params.prompt[0].text;
  const envelope=JSON.parse(input),task=envelope.taskAndEvidence,ref=task?.originalInput;
  const attachment=readReviewAttachment(stage.directory),body=JSON.parse(attachment.content.toString());
  const boundary=rpcFrames(read('prompt-boundaries.ndjson'))[0],start=boundary.stdoutEvents;
  const close=tx.at(-1);
  if(!Number.isSafeInteger(prompt.id)||close.id!==prompt.id+1||!agyClosedSession(tx,rx,sessionId)||
     ended.launch.command!==executable||ended.launch.cwd!==workspace||ended.unanswered.length||
     ended.inputSha256!==expectedSha256||expectedSha256===stage.inputSha256||
     task?.phase!=='continue-interrupted-verification'||task.originalInputSha256!==stage.inputSha256||
     envelope.workspace!==workspace||envelope.rolePolicy?.source!=='adopted_workflow'||
     hash(envelope.rolePolicy.text)!==stage.systemSha256||
     ref?.path!==join(stage.directory,agyInputAttachment)||ref.bytes!==attachment.bytes||ref.sha256!==attachment.sha256||
     body.material?.sha256!==stage.materialSha256||canonical(body.batch?.candidate)!==canonical(stage.candidate)||
     envelope.expectedResponse?.candidateH!==stage.candidate.H||envelope.expectedResponse.batchSha256!==body.batch.sha256||
     hash(canonical({candidate:body.batch.candidate,reviewSha256:body.batch.reviewSha256,findings:body.batch.findings}))!==body.batch.sha256||
     !Number.isSafeInteger(start)||start<1||start>=rx.length||rx.some(m=>!m.method&&m.id===prompt.id)||
     rx.slice(0,start).some(m=>m.method&&(m.method!=='session/update'||m.params?.sessionId!==sessionId||
       !['usage_update','session_info_update','available_commands_update','config_option_update'].includes(m.params.update?.sessionUpdate)))||
     !Number.isSafeInteger(boundary.stdoutBytes)||boundary.stdoutBytes<1||
     Buffer.from(read('stdout.ndjson'))[boundary.stdoutBytes-1]!==10||
     rpcFrames(Buffer.from(read('stdout.ndjson')).subarray(0,boundary.stdoutBytes).toString()).length!==start)
    throw interruptedUnverified();
  const stream=rx.slice(start,-1),index=stream.findIndex(m=>m.params?.update?.sessionUpdate==='agent_message_chunk');
  const messageId=stream[index]?.params?.update?.messageId;
  if(index<0||!messageId||typeof messageId!=='string'||stream.some((m,i)=>{
    const u=m.params?.update;
    if(m.params?.sessionId!==sessionId)return true;
    if(i<index&&m.method==='session/request_permission')return false;
    if(m.method!=='session/update'||Object.hasOwn(m,'id'))return true;
    return i<index?!['agent_thought_chunk','usage_update','tool_call','tool_call_update'].includes(u?.sessionUpdate):
      u?.sessionUpdate!=='agent_message_chunk'||u.messageId!==messageId||u.content?.type!=='text'||typeof u.content.text!=='string';
  }))throw interruptedUnverified();
  const partial=stream.slice(index).map(m=>m.params.update.content.text).join('');
  // Accept only a prefix cut inside the report string. Never return a
  // reconstructed JSON value, even to the report parser.
  const prefix=JSON.stringify({candidateH:stage.candidate.H,batchSha256:body.batch.sha256}).slice(0,-1)+',"report":"';
  if(!partial.startsWith(prefix)||!/^([^"\\\x00-\x1f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))+$/.test(partial.slice(prefix.length)))
    throw interruptedUnverified();
  const tools=interruptedPeerTools(stage,ended,tx,rx,new Map(),directory,JSON.parse(read('exit.json')).at,attachment.content);
  return {files,input,requestId:prompt.id as number,partial,messageId:messageId as string,tools:tools.map(t=>hash(canonical(t)))};
}

export async function observeInterruptedAgyPermission(directory:string,stage:FormalStage,workspace:string,executable:string,attached=false){
  const failed=!!lstatSync(join(stage.directory,'capture-failure.json'),{throwIfNoEntry:false});
  const files=readClosedCapture(stage.directory,agyCaptureNames(failed,attached),undefined,failed?'old-agy-permission':'agy-closed');
  const original=readEndedAgyPermission(stage.directory,files),{launch,sessionId}=original;
  if(stage.role!=='verifier_impact'||launch.cwd!==workspace||launch.command!==executable||original.inputSha256!==stage.inputSha256)
    throw interruptedUnverified();
  const proof=await observeAgyHistory(directory,original);
  const lane:Lane={role:'verifier_impact',sessionId,inputs:[stage.inputSha256],files};
  verifyInterruptedAgyPermission(directory,stage.directory,lane,proof,original.reason);
  return {proof,lane,reason:original.reason};
}

async function observeAgyHistory(directory:string,original:ReturnType<typeof readEndedAgyPermission>){
  const {launch,sessionId}=original,workspace=launch.cwd;
  for(const previous of readdirSync(directory).filter(name=>agyReadName.test(name))){
    const path=join(directory,previous);
    if(lstatSync(join(path,'launch.json'),{throwIfNoEntry:false})&&
       !ownedProcessGroupEnded(JSON.parse(readFileSync(join(path,'process.json'),'utf8')).pid))throw interruptedUnverified();
  }
  const name='agy-permission-read-'+randomUUID(),location=join(directory,name);
  await newStage(location);
  const reader=new LiveProcess(location,launch.command,launch.args,workspace,process.env,undefined,launch.executableSelection,'acp');
  try{
    await reader.request('initialize',original.initialize,12000);
    await reader.request('session/load',{sessionId,cwd:workspace,mcpServers:[]},12000);
    await reader.request('session/close',{sessionId},12000);
  }finally{await reader.close();}
  return {name,files:readClosedCapture(location,closedCaptureFiles,undefined,'agy-closed')};
}

// Antigravity can return a preview of a long command and later read its
// full output in chunks. Only an earlier permitted command in this very
// session can introduce such a file. Bind both receipts to its actual bytes.
type PeerOutputs=Map<string,{preview:string;started:number;exited:number;source:string;event:number}>;
const previewLead="The tool's output was truncated due to being too long. You can find the full output in a file at file://";
const previewSuffix='.\n\nHere is a preview with the middle of the output truncated:\n';
const textResult=(text:string)=>[{type:'content',content:{type:'text',text}}];
function checkPeerOutput(outputs:PeerOutputs,sessionId:string,source:string,event:number,raw:any,result:any){
  const {Path:path,StartLine:start,EndLine:end,ByteOffset:offset=0}=raw;
  const command=outputs.get(path),step=path.split('/').at(-2);
  if(!command||command.source===source&&command.event>=event||
     !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(sessionId)||!/^[1-9]\d*$/.test(step)||
     path!==join(homedir(),'.gemini','antigravity-cli','brain',sessionId,'.system_generated','steps',step,'output.txt')||
     !Number.isSafeInteger(start)||start<1||!Number.isSafeInteger(end)||end<start||
     !Number.isSafeInteger(offset)||offset<0||offset%46080||
     canonical(raw)!==canonical({Path:path,StartLine:start,EndLine:end,...(offset?{ByteOffset:offset}:{})})||
     canonical(result.content)!==canonical(textResult(result.rawOutput)))throw interruptedUnverified();
  const header=previewLead+path+previewSuffix,preview=command.preview.slice(header.length);
  const markers=[...preview.matchAll(/\n<truncated ([1-9]\d*) of ([1-9]\d*) bytes from the middle of the output>\n/g)];
  const marker=markers[0],size=Number(marker?.[2]),stat=lstatSync(path);
  if(!command.preview.startsWith(header)||!preview.startsWith('Command exited with code 0.\n\n')||
     markers.length!==1||!marker||!Number.isSafeInteger(size)||size>16*1024*1024||
     !stat.isFile()||stat.nlink!==1||stat.size!==size||realpathSync(path)!==path||
     !(command.started<=stat.birthtimeMs&&stat.birthtimeMs<=stat.mtimeMs&&stat.mtimeMs<=command.exited&&stat.ctimeMs<=command.exited))
    throw interruptedUnverified();
  const left=Buffer.from(preview.slice(0,marker.index)),right=Buffer.from(preview.slice(marker.index+marker[0].length));
  if(Math.min(left.length,right.length)<4096||Math.abs(left.length-right.length)>3||
     left.length+Number(marker[1])+right.length!==size)throw interruptedUnverified();
  const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  let bytes:Buffer;
  try{
    const file=fstatSync(fd);
    if(file.ino!==stat.ino||file.dev!==stat.dev||file.size!==size)throw interruptedUnverified();
    bytes=readFileSync(fd);
  }finally{closeSync(fd);}
  const after=lstatSync(path);
  if(after.ino!==stat.ino||after.dev!==stat.dev||after.ctimeMs!==stat.ctimeMs||after.mtimeMs!==stat.mtimeMs||
     bytes.length!==size||!bytes.subarray(0,left.length).equals(left)||!bytes.subarray(-right.length).equals(right)||
     bytes.at(-1)!==10||!Buffer.from(bytes.toString()).equals(bytes))throw interruptedUnverified();
  // The native tool caps each line range at 800 lines and each chunk at 45 KiB.
  const lines=bytes.toString().slice(0,-1).split('\n'),last=Math.min(end,start+799,lines.length);
  const range=Buffer.from(lines.slice(start-1,last).join('\n')),limit=Math.min(offset+46080,range.length);
  const description=start+'-'+last+' of '+lines.length;
  const shown=range.length<=46080?'Showing lines '+description:
    'Partial read (lines '+description+'). Showing bytes '+offset+'-'+limit+' of '+range.length+' in this line range'+
    (limit===range.length?'.':', truncated at the 46080-byte limit. To read the rest of this line range, call this tool again with the same StartLine and EndLine and ByteOffset='+limit+'.');
  if(offset>=limit||!Buffer.from(result.rawOutput).equals(Buffer.concat([Buffer.from(shown+'\n'),range.subarray(offset,limit)])))
    throw interruptedUnverified();
}

// Tools may overlap. Preserve start order for session/load, but check
// each call's kind, offer, decision and terminal evidence in its own order.
function interruptedPeerTools(stage:FormalStage,ended:Pick<ReturnType<typeof readEndedAgyPermission>,'answered'|'unanswered'|'sessionId'|'launch'>,tx:any[],rx:any[],
  outputs:PeerOutputs,source:string,exitAt:string,attachment?:Buffer){
  const {answered,unanswered,sessionId}=ended;
  if(answered.some(a=>!a.accepted))throw interruptedUnverified();
  // agyPermissionTranscript already bound every decision to its RPC id.
  const granted=new Set(answered.map(a=>a.request.toolCallId));
  const permissions=new Map([...answered.map(a=>a.request),...unanswered].map(p=>[p.toolCallId,p]));
  const calls=new Map<string,any[]>(),tools:any[]=[];
  for(const frame of rx){
    const offer=frame.method==='session/request_permission',update=frame.params?.update;
    if(!offer&&!['tool_call','tool_call_update'].includes(update?.sessionUpdate))continue;
    const id=offer?frame.params?.toolCall?.toolCallId:update.toolCallId;
    if(!offer&&update.sessionUpdate==='tool_call'){
      if(calls.has(id))throw interruptedUnverified();
      calls.set(id,[]);
    }
    const events=calls.get(id);
    if(!events)throw interruptedUnverified();
    events.push(frame);
  }
  if(permissions.size!==answered.length+unanswered.length||[...permissions.keys()].some(id=>!calls.has(id)))
    throw interruptedUnverified();
  const closed=agyClosedSession(tx,rx,sessionId),workspace=ended.launch.cwd;
  for(const [id,events] of calls){
    const request=permissions.get(id),accepted=granted.has(id);
    const start=events[0]?.params?.update,second=events[1]?.params?.update,offer=events[2];
    if(start?.status!=='in_progress'||start.rawOutput!==undefined||start.content!==undefined)throw interruptedUnverified();
    // A read without an offer needs either the checkout or a verified command result.
    if(!request){
      const file=start.rawInput?.Path;
      if(events.length!==2||start.kind!=='read'||start.name!=='read_file'||canonical(start.args)!==canonical(start.rawInput)||
         typeof file!=='string'||
         canonical(start.locations)!==canonical([{path:file}])||typeof second?.rawOutput!=='string'||
         canonical(second)!==canonical({...start,sessionUpdate:'tool_call_update',status:'completed',
           rawOutput:second.rawOutput,content:second.content}))throw interruptedUnverified();
      if(!file.startsWith(workspace+'/')||!safeRelativePath(file.slice(workspace.length+1)))
        checkPeerOutput(outputs,sessionId,source,rx.indexOf(events[0]),start.rawInput,second);
      tools.push({...second,sessionUpdate:'tool_call'});
      continue;
    }
    const tool=offer?.params?.toolCall;
    if(events.length!==(accepted?5:3)||offer?.method!=='session/request_permission'||offer.id!==request.id||
       hash(canonical(offer))!==request.sha256||tool?.toolCallId!==id||tool.sessionUpdate!=='tool_call'||
       tool.status!=='pending'||tool.rawOutput!==undefined||tool.content!==undefined||
       canonical(start)!==canonical({...tool,status:'in_progress'})||
       canonical(second)!==canonical({...tool,sessionUpdate:'tool_call_update'}))throw interruptedUnverified();
    if(request.path!==undefined){
      const path=join(stage.directory,agyInputAttachment),raw=tool.rawInput;
      if(request.path!==path||tool.kind!=='read'||tool.name!=='read_file'||
         !Number.isSafeInteger(raw?.StartLine)||raw.StartLine<1||!Number.isSafeInteger(raw.EndLine)||raw.EndLine<raw.StartLine||
         canonical(raw)!==canonical({Path:path,StartLine:raw.StartLine,EndLine:raw.EndLine,
           ...(attachment&&raw.ByteOffset!==undefined?{ByteOffset:raw.ByteOffset}:{})})||
         raw.ByteOffset!==undefined&&(!attachment||!Number.isSafeInteger(raw.ByteOffset)||raw.ByteOffset<0||raw.ByteOffset>=attachment.length)||
         canonical(tool.args)!==canonical(raw)||canonical(tool.locations)!==canonical([{path}]))throw interruptedUnverified();
      if(accepted){
        const running=events[3]?.params?.update,done=events[4]?.params?.update;
        if(!attachment||canonical(running)!==canonical({...start,sessionUpdate:'tool_call_update'})||
           typeof done?.rawOutput!=='string'||canonical(done)!==canonical({...running,status:'completed',
             rawOutput:done.rawOutput,content:textResult(done.rawOutput)}))throw interruptedUnverified();
        checkVerificationRead(attachment,raw,done.rawOutput);
        tools.push({...done,sessionUpdate:'tool_call'});
      }else tools.push({...tool,status:'failed'});
      continue;
    }
    if(!closed||tool.kind!=='execute'||tool.name!=='run_command')throw interruptedUnverified();
    if(accepted){
      const running=events[3]?.params?.update,done=events[4]?.params?.update;
      if(canonical(running)!==canonical({...start,sessionUpdate:'tool_call_update'})||
         !Number.isSafeInteger(done?.rawOutput?.exit_code)||typeof done.rawOutput.output!=='string'||
         canonical(done)!==canonical({...tool,sessionUpdate:'tool_call_update',status:'completed',
           rawOutput:done.rawOutput,content:done.content}))throw interruptedUnverified();
      const text=done.rawOutput.output;
      if(done.rawOutput.exit_code===0&&text.startsWith(previewLead)&&text.includes(previewSuffix)&&
         canonical(done.content)===canonical(textResult(text))){
        const path=text.slice(previewLead.length,text.indexOf(previewSuffix));
        if(outputs.has(path))throw interruptedUnverified();
        outputs.set(path,{preview:text,started:Date.parse(ended.launch.startedAt),exited:Date.parse(exitAt),source,event:rx.indexOf(events[4])});
      }
      tools.push({...done,sessionUpdate:'tool_call'});
    }else tools.push({...tool,status:'failed',rawOutput:{output:''},
      content:[{type:'content',content:{type:'text',text:''}}]});
  }
  return tools;
}

// The permission and tool rules depend on the captured work, not whether
// this was the first client or a continuation of the same session.
function interruptedPeerAttempt(stage:FormalStage,source:string,files:Lane['files'],outputs:PeerOutputs,sessionId?:string,original?:any){
  const ended=readEndedAgyPermission(source,files,sessionId);
  const read=capturedRead(source,files),tx=rpcFrames(read('stdin.ndjson')),rx=rpcFrames(read('stdout.ndjson'));
  const prompt=tx.find(m=>m.method==='session/prompt'),input:string=prompt.params.prompt[0].text;
  const body=JSON.parse(input),task=body.taskAndEvidence,permission=ended.unanswered[0];
  if(!permission||!Number.isSafeInteger(prompt.id)||
     rx.some(m=>m.method&&(m.params?.sessionId!==ended.sessionId||
       !(m.method==='session/request_permission'||m.method==='session/update'&&['agent_thought_chunk','tool_call','tool_call_update',
        'usage_update','session_info_update','available_commands_update','config_option_update'].includes(m.params.update?.sessionUpdate)))))
    throw interruptedUnverified();
  if(original){
    if(task?.phase!=='continue-interrupted-initial'||task.originalInputSha256!==stage.inputSha256||
       typeof task.instructions!=='string'||!task.instructions||
       canonical(body)!==canonical({...original,taskAndEvidence:{...original.taskAndEvidence,phase:task.phase,
         instructions:task.instructions,originalInputSha256:stage.inputSha256,
         ...(task.previousInputSha256!==undefined?{previousInputSha256:task.previousInputSha256}:{})}}))
      throw interruptedUnverified();
  }else{
    const attachment=JSON.parse(read(agyInputAttachment));
    if(body.workspace!==ended.launch.cwd||body.rolePolicy?.source!=='adopted_workflow'||hash(body.rolePolicy.text)!==stage.systemSha256||
       task?.phase!=='independent-initial'||attachment.phase!=='independent-initial'||
       attachment.material?.sha256!==stage.materialSha256||canonical(attachment.material.candidate)!==canonical(stage.candidate)||
       body.expectedResponse?.candidateH!==stage.candidate.H||body.expectedResponse.reviewedInputSha256!==stage.materialSha256||
       canonical(body.expectedResponse.schema)!==canonical(attachment.responseShape))throw interruptedUnverified();
  }
  const tools=interruptedPeerTools(stage,ended,tx,rx,outputs,source,JSON.parse(read('exit.json')).at);
  return {ended,input,requestId:prompt.id as number,tools,permission};
}

function peerAttempts(directory:string,stage:PendingStage,lane:Lane){
  const prior=lane.history?.prior??[],chain=stage.dispatch?.peerContinuations;
  if(stage.role!=='verifier_impact'||!/^round-[1-9]\d*\/impact-initial$/.test(stage.key)||
     stage.directory!==join(directory,stage.key.replace('/','-'))||!lane.sessionId||lane.role!=='verifier_impact'||
     canonical(lane.inputs)!==canonical([stage.inputSha256])||prior.length>=initialResumeLimit||
     lane.history&&(!prior.length||canonical(lane.history.attachments)!=='{}')||
     chain&&(!chain.length||chain.length<prior.length||chain.length>prior.length+1||stage.dispatch?.segment!==chain.length||
       stage.dispatch.sessionId!==lane.sessionId||stage.dispatch.followupSha256!==chain.at(-1)?.followupSha256||
       stage.dispatch.priorTurnId!==chain.at(-1)?.priorTurnId))
    throw interruptedUnverified();
  const original=prior[0]??lane.files;
  if(canonical(readClosedCapture(stage.directory,agyCaptureNames(false,true),original,'agy-closed'))!==canonical(original))
    throw interruptedUnverified();
  const outputs:PeerOutputs=new Map();
  const initial=interruptedPeerAttempt(stage,stage.directory,original,outputs),{ended:first,input,requestId}=initial;
  const body=JSON.parse(input),pages:ReturnType<typeof interruptedPeerAttempt>[]=[];
  if(first.sessionId!==lane.sessionId||first.inputSha256!==stage.inputSha256||
     first.launch.cwd!==join(directory,stage.key.split('/')[0]+'-impact-project-worktree'))throw interruptedUnverified();
  for(let i=1;i<=prior.length;i++){
    const source=reviewSegmentPath(stage.directory,i),files=prior[i]??lane.files,link=chain?.[i-1];
    if(canonical(readClosedCapture(source,[...agyOriginalFiles,'selection.json'],files,'agy-closed'))!==canonical(files))
      throw interruptedUnverified();
    const page=interruptedPeerAttempt(stage,source,files,outputs,lane.sessionId,body),{launch}=page.ended;
    const previous=pages.at(-1),prev=previous?.input??input,prevSha=JSON.parse(page.input).taskAndEvidence.previousInputSha256;
    if(launch.command!==first.launch.command||launch.cwd!==first.launch.cwd||
       canonical(launch.executableSelection)!==canonical(first.launch.executableSelection)||
       canonical(page.ended.initialize)!==canonical(first.initialize)||
       (i>1||prevSha!==undefined)&&prevSha!==hash(prev)||
       chain&&(!link||link.segment!==i||link.priorTurnId!==String(previous?.requestId??requestId)||link.sessionId!==lane.sessionId||
         link.followupSha256!==hash(page.input)||!/^[0-9a-f]{64}$/.test(link.interruptedCaptureSha256)))
      throw interruptedUnverified();
    pages.push(page);
  }
  // When storing a returned report, the queue also has its final send.
  // That successful segment cannot be part of the interrupted inventory.
  const next=chain?.[prior.length];
  if(next&&(next.segment!==prior.length+1||next.sessionId!==lane.sessionId||
     next.priorTurnId!==String(pages.at(-1)?.requestId??requestId)||
     ![next.interruptedCaptureSha256,next.followupSha256].every(value=>/^[0-9a-f]{64}$/.test(value))||
     [input,...pages.map(p=>p.input)].some(value=>hash(value)===next.followupSha256))||
     lane.history&&canonical(lane.history.local)!==canonical([hash(pages.at(-1)!.input)]))throw interruptedUnverified();
  return {original,first,initial,pages};
}

export async function observeRepeatedPeer(directory:string,stage:PendingStage,workspace:string,executable:string,segment:number){
  const dispatch=stage.dispatch;
  if(!dispatch?.sessionId||!dispatch.peerContinuations||!Number.isSafeInteger(segment)||segment<1||
     segment>=initialResumeLimit||dispatch.segment!==segment||dispatch.peerContinuations.length!==segment||
     !dispatch.followupSha256||stage.directory!==join(directory,stage.key.replace('/','-')))throw interruptedUnverified();
  const prior:Lane['files'][]=[];
  for(let i=0;i<=segment;i++)
    prior.push(readClosedCapture(reviewSegmentPath(stage.directory,i),i?[...agyOriginalFiles,'selection.json']:agyCaptureNames(false,true),undefined,'agy-closed'));
  const files=prior.pop()!,lane:Lane={role:'verifier_impact',sessionId:dispatch.sessionId,inputs:[stage.inputSha256],files,
    history:{prior,local:[dispatch.followupSha256],attachments:{}}};
  const {first}=peerAttempts(directory,stage,lane);
  if(first.launch.cwd!==workspace||first.launch.command!==executable)throw interruptedUnverified();
  const proof=await observeAgyHistory(directory,first);
  verifyInterruptedInitialPeer(directory,stage,proof,lane);
  return {proof,lane,reason:'formal_agy_permission_interrupted' as const};
}

// Require the provider history to match every earlier tool result, including
// the exact effect-free failure of each interrupted permission.
export function verifyInterruptedInitialPeer(directory:string,stage:PendingStage,
  proof:NonNullable<FormalCaptureGap['interruptedReadback']>,lane:Lane){
  const {original,initial,pages}=peerAttempts(directory,stage,lane);
  const {ended,tools,files,closed}=verifyInterruptedAgyPermission(directory,stage.directory,{...lane,files:original},proof,
    'formal_agy_permission_interrupted',pages);
  const {sessionId,launch}=ended;
  if(!closed||canonical(files)!==canonical(proof.files)||canonical(tools)!==canonical(initial.tools))throw interruptedUnverified();
  const attempts=[initial,...pages],inputs=attempts.map(p=>p.input),requestIds=attempts.map(p=>p.requestId);
  const toolPages=attempts.map(page=>page.tools.map(t=>hash(canonical(t))));
  return {input:initial.input,inputs,tools:toolPages.flat(),toolPages,requestIds,permission:attempts.at(-1)!.permission,
    sessionId:sessionId as string,requestId:requestIds.at(-1)!,attachmentSha256:original[agyInputAttachment]!.sha256,
    executable:launch.command as string};
}

function verifyInterruptedAgyPermission(directory:string,original:string,lane:Lane,
  proof:NonNullable<FormalCaptureGap['interruptedReadback']>,reason:AgyInterruption,pages?:{input:string;tools:any[]}[]){
  const failedCapture=!!lane.files['capture-failure.json'];
  if(!agyReadName.test(proof.name)||lane.role!=='verifier_impact'||
     canonical(Object.keys(proof.files).sort())!==canonical([...closedCaptureFiles].sort())||
     canonical(Object.keys(lane.files).sort())!==canonical(agyCaptureNames(failedCapture,!!lane.files[agyInputAttachment]).sort()))throw interruptedUnverified();
  const ended=readEndedAgyPermission(original,lane.files);
  if(ended.reason!==reason)throw interruptedUnverified();
  const {launch,sessionId,unanswered,answered,observedTools,initialize,inputSha256}=ended;
  const lookup=join(directory,proof.name),files=readClosedCapture(lookup,closedCaptureFiles,proof.files,'agy-closed');
  const read=capturedRead(lookup,files),readLaunch=JSON.parse(read('launch.json'));
  const sent=rpcFrames(read('stdin.ndjson')),received=rpcFrames(read('stdout.ndjson'));
  const expected=[{jsonrpc:'2.0',id:1,method:'initialize',params:initialize},
    {jsonrpc:'2.0',id:2,method:'session/load',params:{sessionId,cwd:launch.cwd,mcpServers:[]}}];
  const closed=sent.length===3;
  if(closed)expected.push({jsonrpc:'2.0',id:3,method:'session/close',params:{sessionId}});
  const loadResponse=received.findIndex(frame=>!frame.method&&frame.id===2);
  const updates=received.filter(frame=>frame.method==='session/update').map(frame=>frame.params);
  const initial=pages?updates.filter(p=>['user_message_chunk','tool_call'].includes(p?.update?.sessionUpdate)):updates;
  if(pages){
    const ids=initial.filter(p=>p.update.sessionUpdate==='tool_call').map(p=>p.update.toolCallId);
    if(new Set(ids).size!==ids.length)throw interruptedUnverified();
    for(const page of [...pages].reverse()){
      const end=initial.splice(-1-page.tools.length);
      if(end[0]?.update.sessionUpdate!=='user_message_chunk'||end[0]?.update.content?.text!==page.input||
         canonical(end.slice(1).map(p=>p.update))!==canonical(page.tools))throw interruptedUnverified();
    }
    if(initial[0]?.update.sessionUpdate!=='user_message_chunk'||initial.slice(1).some(p=>p.update.sessionUpdate!=='tool_call'))
      throw interruptedUnverified();
  }
  const text=initial.filter(p=>p?.update?.sessionUpdate==='user_message_chunk').map(p=>p.update.content?.text).join('');
  const tools=initial.filter(p=>p?.update?.sessionUpdate==='tool_call').map(p=>p.update);
  const executions=tools.filter(tool=>tool.kind==='execute'),native=tools.filter(agyNativeSubagent);
  const reads=tools.filter(item=>item.kind==='read');
  const unobservedReads=reads.filter(item=>!['completed','failed'].includes(observedTools.get(item.toolCallId)?.status));
  const permissionIds=[...answered.map(({request})=>request.toolCallId),...unanswered.map(request=>request.toolCallId)];
  const informational=['usage_update','session_info_update','available_commands_update'];
  const replies=received.filter(frame=>!frame.method);
  if(!ownedProcessGroupEnded(JSON.parse(read('process.json')).pid)||lane.sessionId!==sessionId||
     canonical(lane.inputs)!==canonical([inputSha256])||canonical(sent)!==canonical(expected)||
     readLaunch.cwd!==launch.cwd||readLaunch.command!==launch.command||canonical(readLaunch.args)!==canonical(launch.args)||
     canonical(readLaunch.executableSelection)!==canonical(launch.executableSelection)||
     replies.length!==(closed?3:2)||replies[0].id!==1||replies[0].result?.agentInfo?.name!=='Antigravity ACP Server'||
     replies[1].id!==2||replies[1].result?.sessionId!==sessionId||hash(text)!==inputSha256||
     closed&&canonical(replies[2])!==canonical({jsonrpc:'2.0',id:3,result:{}})||
     received.some(frame=>frame.method&&(frame.method!=='session/update'||Object.hasOwn(frame,'id')))||
     updates.some(p=>p?.sessionId!==sessionId||!['user_message_chunk','agent_thought_chunk','tool_call',
       ...informational].includes(p.update?.sessionUpdate))||
     received.slice(loadResponse+1).some(frame=>frame.method&&!informational.includes(frame.params?.update?.sessionUpdate))||
     tools.length!==executions.length+reads.length+native.length||executions.some(item=>!permissionIds.includes(item.toolCallId))||
     new Set(tools.map(item=>item.toolCallId)).size!==tools.length||
     answered.some(({request,accepted})=>{
       const item=(request.path===undefined?executions:reads).find(x=>x.toolCallId===request.toolCallId);
       const observed=observedTools.get(request.toolCallId);
       return !item||(request.path===undefined?item.rawInput?.CommandLine!==request.command:item.rawInput?.Path!==request.path)||
         item.status!==observed.status||!accepted&&item.status!=='failed';
     })||reads.some(item=>!unobservedReads.includes(item)&&observedTools.get(item.toolCallId)?.status!==item.status)||
     [...observedTools.values()].some(item=>item.kind==='read'&&['completed','failed'].includes(item.status)&&!reads.some(x=>x.toolCallId===item.toolCallId))||
     native.some(item=>{
       const observed=observedTools.get(item.toolCallId);
       return !observed||!agyNativeSubagent(observed)||item.status!==observed.status||canonical(item.rawInput)!==canonical(observed.rawInput);
     })||[...observedTools.values()].some(item=>agyNativeSubagent(item)&&!native.some(x=>x.toolCallId===item.toolCallId))||
     failedCapture&&reads.length>0||unobservedReads.some(item=>typeof item.toolCallId!=='string'||!item.toolCallId||
       item.status!=='failed'||item.content!==undefined||
       item.rawOutput!==undefined&&canonical(item.rawOutput)!=='{}')||
     unanswered.some(request=>{
       if(request.path!==undefined){
         const item=reads.find(tool=>tool.toolCallId===request.toolCallId);
         return !!item&&(item.rawInput?.Path!==request.path||!unobservedReads.includes(item));
       }
       const item=executions.find(tool=>tool.toolCallId===request.toolCallId);
       if(!item)return !agyPermissionTimedOut(observedTools.get(request.toolCallId),request.command);
       return item.status!=='failed'||item.rawInput?.CommandLine!==request.command||
         canonical(item.rawOutput)!==canonical({output:''})&&!agyPermissionTimedOut(item,request.command);
     }))throw interruptedUnverified();
  return {ended,tools,files,closed};
}

function verifyInterruptedReview(directory:string,original:string,lane:Lane,proof:NonNullable<FormalCaptureGap['interruptedReadback']>){
  const local=lane.history?.local??lane.inputs;
  if(!interruptedReadName.test(proof.name)||
     canonical(Object.keys(proof.files).sort())!==canonical([...closedCaptureFiles].sort()))
    throw interruptedUnverified();
  const {binding,launch,inputs,commandEnded,agents}=readEndedReviewOriginal(original,lane.files,false,local.length);
  if(canonical(Object.keys(lane.files).sort())!==canonical([...reviewOriginalFiles,
       ...(agents?delegatedInitialFiles:[]),...(lane.history?.prior.length?['implementation-resume.json']:[])].sort()))
    throw interruptedUnverified();
  const prior:{id:string;status:string}[]=[];
  if(lane.history){
    for(const [i,refs] of lane.history.prior.entries()){
      // inspectHistory / verifyCaptureGap checked every zero-turn refusal
      // against the next sealed link. They contribute no provider turns.
      if(!refs['binding.json']&&refs['thread-before-resume/exit.json'])continue;
      const dir=original.slice(0,-'-continued'.length*(lane.history.prior.length-i));
      const read=capturedRead(dir,refs),part=JSON.parse(read('binding.json'));
      const ends=rpcFrames(read('stdout.ndjson')).filter(m=>m.method==='turn/completed');
      if(part.threadId!==binding.threadId||part.sessionId!==binding.sessionId)throw interruptedUnverified();
      for(const id of part.turnIds){
        const status=ends.find(e=>e.params?.turn?.id===id)?.params.turn.status??'interrupted';
        if(!['completed','interrupted'].includes(status))throw interruptedUnverified();
        prior.push({id,status});
      }
    }
  }
  const lookup=join(directory,proof.name),files=readCaptureGapOriginals(lookup,closedCaptureFiles,proof.files);
  const read=capturedRead(lookup,files),readLaunch=JSON.parse(read('launch.json'));
  const sent=read('stdin.ndjson').trimEnd().split('\n').map(line=>JSON.parse(line));
  const received=read('stdout.ndjson').trimEnd().split('\n').map(line=>JSON.parse(line));
  const expected=[{id:1,method:'initialize',params:lookupInitialize},{method:'initialized',params:{}},
    {id:2,method:'thread/read',params:{threadId:binding.threadId,includeTurns:true}},
    ...(agents?.children??[]).map((child,i)=>({id:i+3,method:'thread/read',params:{threadId:child.threadId,includeTurns:true}}))];
  const response=received.filter(row=>row.id===2),thread=response[0]?.result?.thread,turn=thread?.turns?.at(-1);
  const allowed=new Set(['userMessage','reasoning','agentMessage','commandExecution']);
  if(agents){
    const users=turn?.items?.filter((item:any)=>item.type==='userMessage');
    const replies=received.filter(row=>Object.hasOwn(row,'id'));
    if(users?.length!==1||users[0].content?.length!==1||users[0].content[0].type!=='text'||
       hash(users[0].content[0].text)!==inputs[0]||replies.length!==2+agents.children.length||
       replies.some((row,i)=>row.method||row.id!==i+1||row.error||!row.result))
      throw interruptedUnverified();
    try{verifyInterruptedReviewAgents(binding,agents,thread,replies.slice(2).map(row=>row.result.thread));}
    catch{throw interruptedUnverified();}
    allowed.add('subAgentActivity');
  }
  if(!ownedProcessGroupEnded(JSON.parse(read('process.json')).pid)||binding.run!==directory||
     lane.sessionId!==binding.sessionId||canonical(local)!==canonical(inputs)||
     canonical(sent)!==canonical(expected)||response.length!==1||readLaunch.command!==launch.command||
     readLaunch.cwd!==launch.cwd||canonical(readLaunch.args)!==canonical(launch.args)||
     !sameReadbackExecutablePath(launch.executableSelection,readLaunch.executableSelection)||thread?.id!==binding.threadId||
     thread.sessionId!==binding.sessionId||thread.cwd!==binding.workspace||thread.ephemeral!==false||
     !['notLoaded','idle'].includes(thread.status?.type)||thread.turns.length!==prior.length+inputs.length||
     prior.some((known,i)=>thread.turns[i]?.id!==known.id||thread.turns[i]?.status!==known.status)||
     thread.turns.slice(prior.length).some((t:any,i:number)=>t.id!==binding.turnIds[i]||i<inputs.length-1&&t.status!=='completed')||
     turn.status!=='interrupted'||!Array.isArray(turn.items)||turn.items.some((item:any)=>
       !allowed.has(item.type)||item.type==='agentMessage'&&item.phase==='final_answer'||
       item.type==='commandExecution'&&!commandEnded(item,turn.id)))
    throw interruptedUnverified();
}

export function verifyCaptureGap(directory:string,gap:FormalCaptureGap){
  try{
    const withoutJudgment=['formal_agy_response_format_invalid','formal_agy_response_missing','native_model_refused'].includes(gap.reason);
    const lateStage=withoutJudgment&&new RegExp('^round-'+gap.round+'/impact-(?!initial$)[a-z0-9-]+$').test(gap.unretainedStage??'')
      ?gap.unretainedStage:undefined;
    if(gap.latePeerAttachment){
      if(!lateStage)throw interruptedUnverified();
      const {content:_content,...ref}=readReviewAttachment(join(directory,lateStage.replace('/','-')));
      if(canonical(ref)!==canonical(gap.latePeerAttachment))throw interruptedUnverified();
    }
    for(const lane of gap.lanes){
      const name=lane.role==='reviewer'?'correctness':'impact';
      const first=join(directory,`round-${gap.round}-${name}-initial`);
      const history=lane.history;
      if(history){
        for(const [i,files] of history.prior.entries()){
          if(lane.role==='reviewer'&&!files['binding.json']){
            const prior=history.prior,source=prior[i-1];
            if(!source)throw interruptedUnverified();
            if(source['binding.json']){
              let end=i+1;
              while(end<prior.length&&!prior[end]!['binding.json'])end++;
              const checked=refusedReviewClients(first,i,source,end,prior[end]??lane.files);
              if(canonical(checked)!==canonical(prior.slice(i,end)))throw interruptedUnverified();
            }
            continue;
          }
          const dir=reviewSegmentPath(first,i);
          readClosedCapture(dir,Object.keys(files),files,lane.role==='verifier_impact'?'agy-closed':'complete');
          if(!ownedProcessGroupEnded(JSON.parse(capturedRead(dir,files)('process.json')).pid))throw interruptedUnverified();
        }
        for(const path of Object.keys(history.attachments)){
          if(!safeRelativePath(path)||realpathSync(join(directory,path))!==join(directory,path))throw interruptedUnverified();
          capturedRead(directory,history.attachments)(path);
        }
      }
      const original=reviewSegmentPath(first,history?.prior.length??0);
      if(!lane.inputs.length)requireUnsentCapture(original,lane.role,lane.role==='reviewer'||!!gap.peerMode);
      const invalid=gap.reason==='formal_primary_response_format_invalid';
      const interruptedPage=name==='correctness'&&['formal_original_native_turn_interrupted','formal_primary_response_format_invalid','native_model_cyber_policy_refused'].includes(gap.reason)&&
        !!gap.unretainedStage?.startsWith('round-'+gap.round+'/correctness-material-');
      const refusedPrimary=name==='correctness'&&(invalid||gap.reason==='native_model_cyber_policy_refused')&&
        (gap.unretainedStage==='round-'+gap.round+'/correctness-exchange'||gap.unretainedStage==='round-'+gap.round+'/correctness-final'||gap.unretainedStage==='round-'+gap.round+'/repair-scope'||
          !!factStage(gap.unretainedStage??''));
      const unresolvedLane=interruptedPage||refusedPrimary||gap.unretainedStage===`round-${gap.round}/${name}-initial`;
      const agyInterruption=gap.reason==='formal_agy_permission_interrupted'||gap.reason==='formal_agy_prompt_interrupted'?gap.reason:null;
      const agyInterrupted=unresolvedLane&&agyInterruption;
      const agyWithoutJudgment=withoutJudgment&&(unresolvedLane||lateStage&&lane.role==='verifier_impact');
      if(agyInterrupted||agyWithoutJudgment){
        readClosedCapture(original,Object.keys(lane.files),lane.files,
          agyInterrupted&&lane.files['capture-failure.json']?'old-agy-permission':'agy-closed');
      }else{
        const agy=lane.role==='verifier_impact'&&lane.files['profile.json']&&
          JSON.parse(capturedRead(original,lane.files)('profile.json')).tool==='agy';
        readCaptureGapOriginals(original,Object.keys(lane.files),lane.files,!!agy);
      }
      if(gap.interruptedReadback&&unresolvedLane){
        if(agyInterrupted)verifyInterruptedAgyPermission(directory,original,lane,gap.interruptedReadback,agyInterrupted);
        else verifyInterruptedReview(directory,original,lane,gap.interruptedReadback);
      }
      if((invalid||gap.reason==='native_model_cyber_policy_refused')&&unresolvedLane){
        const local=history?.local??lane.inputs;
        const {binding,inputs}=readEndedReviewOriginal(original,lane.files,invalid?'invalid':true,local.length,false,history?.prior.at(-1));
        if(binding.run!==directory||binding.sessionId!==lane.sessionId||canonical(local)!==canonical(inputs)||
           canonical(Object.keys(lane.files).sort())!==canonical([...reviewOriginalFiles,
             ...(invalid?(lane.files['native-boundary-failure.json']?rejectedFiles:closedVerificationFiles(local.length)):[]),...(history?.prior.length?['implementation-resume.json']:[])].sort()))
          throw interruptedUnverified();
      }
      if(gap.failedPeerPrompt!==undefined&&lane.role==='verifier_impact'){
        const checked=readFormalPeerQuota(original,gap.failedPeerPrompt,lane.files);
        if(checked.sessionId!==lane.sessionId||checked.inputSha256!==lane.inputs.at(-1))throw new Error('formal_capture_gap_unbound');
      }
    }
  }catch(error){
    throw new Error('formal_capture_gap_originals_unavailable',{cause:error});
  }
}

export function readFormalPeerQuota(directory:string,requestId:number,files?:Lane['files']){
  if(!Number.isSafeInteger(requestId)||requestId<1)throw new Error('formal_capture_gap_unbound');
  const read=(name:string)=>{
    const path=join(directory,name),stat=lstatSync(path),ref=files?.[name];
    if(!stat.isFile()||stat.nlink!==1||realpathSync(path)!==path||stat.size>16*1024*1024||files&&!ref)
      throw new Error('formal_capture_gap_unbound');
    const bytes=readFileSync(path);
    if(ref&&(bytes.length!==ref.bytes||hash(bytes)!==ref.sha256))throw new Error('formal_capture_gap_unbound');
    return bytes;
  };
  const frames=(name:string)=>read(name).toString().trim().split('\n').filter(Boolean).map(line=>JSON.parse(line));
  const requests=frames('stdin.ndjson').filter(row=>row.method==='session/prompt');
  const request=requests.at(-1),sessionId=request?.params?.sessionId,input=request?.params?.prompt?.[0]?.text;
  const replies=frames('stdout.ndjson').filter(row=>!row.method&&row.id===requestId);
  const raw=read('provider-wire-'+requestId+'.ndjson'),record=JSON.parse(read('provider-failure-'+requestId+'.json').toString());
  const process=JSON.parse(read('process.json').toString());
  if(request?.id!==requestId||typeof sessionId!=='string'||typeof input!=='string'||replies.length!==1||
     replies[0].result?.stopReason!=='end_turn'||!ownedProcessGroupEnded(process.pid))throw new Error('formal_capture_gap_unbound');
  const failure=kimiOriginalProviderFailure(raw,input),inputSha256=hash(input);
  if(failure?.reason!=='native_provider_subscription_quota_exhausted'||
     canonical(record)!==canonical({...failure,sessionId,requestId,inputSha256,wireSha256:hash(raw),inputSubmitted:true,automaticResend:false}))
    throw new Error('formal_capture_gap_unbound');
  return {sessionId,inputSha256};
}

/** Only the original read-only reviewer handshake may precede this closeout. */
export function proveUnsentFormalReviewer(stage:FormalStage,operation:string,kind:string,executable:string,nativeWorkspace?:string){
  const directory=stage.directory,workspace=nativeWorkspace??join(directory,'workspace'),names=readdirSync(directory);
  const required=[...streams,'binding.json','capture-status.json',nativeWorkspace?'native-project.json':'effective-config.json','executable.json','exit.json',
    'expected-requests.json','launch.json','process.json','reconciled-tools.json','thread.json'];
  const allowed=new Set([...required,'model-choice.json','native-boundary-failure.json',...(!nativeWorkspace?['tool-host.json','workspace']:[])]);
  const workspaceStat=lstatSync(workspace);
  if(names.some(name=>!allowed.has(name))||required.some(name=>!names.includes(name))||
     !workspaceStat.isDirectory()||realpathSync(workspace)!==workspace||!nativeWorkspace&&readdirSync(workspace).length)
    throw new Error('formal_closeout_original_effect_unverified');
  requireUnsentCapture(directory,'reviewer');
  const originals=names.filter(name=>name!=='workspace');
  if(originals.reduce((size,name)=>size+lstatSync(join(directory,name)).size,0)>24*1024*1024)
    throw new Error('formal_closeout_original_effect_unverified');
  const files=readCaptureGapOriginals(directory,originals);
  const read=(name:string)=>{
    const bytes=readFileSync(join(directory,name)),file=files[name];
    if(!file||file.bytes!==bytes.length||file.sha256!==hash(bytes))throw new Error('formal_closeout_original_effect_unverified');
    return new TextDecoder('utf8',{fatal:true}).decode(bytes);
  };
  const json=(name:string)=>JSON.parse(read(name)),frames=(name:string)=>{
    const wire=read(name);
    if(!wire.endsWith('\n'))throw new Error('formal_closeout_original_effect_unverified');
    return wire.slice(0,-1).split('\n').map(line=>JSON.parse(line));
  };
  const {requirementsSha256:_,...candidate}=stage.candidate;
  const binding=json('binding.json'),identity=json('executable.json'),launch=json('launch.json'),thread=json('thread.json');
  const sent=frames('stdin.ndjson'),received=frames('stdout.ndjson');
  const starts=sent.filter(row=>row.method==='thread/start'),start=starts[0];
  const requestIds=new Set(sent.filter(row=>Number.isSafeInteger(row.id)).map(row=>row.id));
  const allowedRequests=new Set(['initialize','initialized','account/read','config/read','account/rateLimits/read','model/list','thread/start']);
  const allowedNotifications=new Set(['thread/started','thread/status/changed','account/updated','account/rateLimits/updated','remoteControl/status/changed']);
  if(nativeWorkspace)for(const method of ['configWarning','warning','mcpServer/startupStatus/updated'])allowedNotifications.add(method);
  // Codex can notify an idle native client before the first turn. Admit
  // only the empty notification, never a request, payload or extra field.
  const skillNotice=(row:Record<string,any>)=>{
    const stamped=Object.hasOwn(row,'emittedAtMs');
    return !!nativeWorkspace&&row.method==='skills/changed'&&Object.keys(row).length===(stamped?3:2)&&
      (!stamped||Number.isSafeInteger(row.emittedAtMs)&&row.emittedAtMs>=0)&&
      row.params!==null&&typeof row.params==='object'&&!Array.isArray(row.params)&&!Object.keys(row.params).length;
  };
  const workspaceBinding=nativeWorkspace?(()=>{
    const native=json('native-project.json'),boundary=json('native-boundary-failure.json');
    return native.workspace===workspace&&native.billingRoute==='chatgpt_subscription'&&
      native.modelProvider===thread.modelProvider&&native.model===thread.model&&
      canonical(native.sandbox)===canonical(thread.sandbox)&&native.approvalPolicy===thread.approvalPolicy&&
      start?.params?.baseInstructions===undefined&&start?.params?.ephemeral!==true&&thread.thread?.ephemeral===false&&
      capturedExternalExecutable(launch.executableSelection,executable)&&
      canonical(identity.externalSelection)===canonical(launch.executableSelection)&&
      ownedProcessGroupEnded(json('process.json').pid)&&
      typeof boundary?.reason==='string'&&boundary.reason.length>0&&boundary.reason.length<=4096&&
      canonical(boundary)===canonical({reason:boundary.reason,stage:'turn_rejected',turnIds:[]});
  })():start?.params?.ephemeral===true&&start.params.approvalPolicy==='never'&&start.params.sandbox==='read-only'&&
    typeof start.params.baseInstructions==='string'&&hash(start.params.baseInstructions)===stage.systemSha256&&
    thread.approvalPolicy==='never'&&thread.sandbox?.type==='readOnly'&&thread.sandbox.networkAccess===false;
  if(binding.run!==operation||binding.role!=='reviewer'||binding.sourceKind!==kind||binding.workspace!==workspace||
     binding.inputManifestSha256!==stage.materialSha256||canonical(binding.candidate)!==canonical({kind:'github-pr',...candidate})||
     canonical(binding.turnIds)!=='[]'||canonical(json('reconciled-tools.json'))!=='[]'||
     identity.path!==executable||launch.command!==executable||launch.cwd!==workspace||!Number.isFinite(Date.parse(json('exit.json').at))||
     starts.length!==1||start.params.cwd!==workspace||!workspaceBinding||
     binding.promptSha256!==stage.systemSha256||typeof binding.threadId!=='string'||!binding.threadId||
     typeof binding.sessionId!=='string'||!binding.sessionId||thread.thread?.id!==binding.threadId||thread.thread?.sessionId!==binding.sessionId||
     thread.cwd!==workspace||
     sent.some(row=>!allowedRequests.has(row.method))||canonical(sent)!==canonical(json('expected-requests.json'))||
     received.some(row=>row.method?Object.hasOwn(row,'id')||!allowedNotifications.has(row.method)&&!skillNotice(row):
       !Object.hasOwn(row,'result')||!requestIds.has(row.id))||
     received.filter(row=>row.id===start.id&&canonical(row.result)===canonical(thread)).length!==1)
    throw new Error('formal_closeout_original_effect_unverified');
  return {files,sessionId:binding.sessionId,threadId:binding.threadId};
}
