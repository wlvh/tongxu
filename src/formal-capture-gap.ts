import {factStage,impactExchangeStage,reviewSegment,reviewSegmentPath,pendingReviewSegment,type ReviewDispatch} from './formal-review-segments.js';
import {reviewFileBytes,reviewOutputBytes} from './implementation-capture.js';
import {createHash,randomUUID} from 'node:crypto';
import {closeSync,constants,fstatSync,lstatSync,openSync,readFileSync,readdirSync,readSync,realpathSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {safeRelativePath} from './authority-contract.js';
import {ownedProcessGroupEnded,processState} from './repair-workspace.js';
import {kimiOriginalProviderFailure,parseAcpPrompt,personalAntigravityTier,readAgyRefusalText} from './additional-cli.js';
import {formalReviewSchema,formalVerificationSchema,parseFormalReportText,validateFormalReview,validateFormalVerification,validateFormalVerificationReport} from './formal-review-contract.js';
import {verifyFormalAgyPeer,type PeerRequest} from './formal-peer.js';
import {hash} from './snapshot.js';
import {canonical} from './comparison.js';
import {LiveProcess,newStage} from './live-process.js';
import {capturedExternalExecutable,selectExternalExecutable,type ExternalExecutable} from './external-executable.js';
import {parseCodexResult,commandApprovalPair,commandTerminals,type ResultBinding} from './codex-results.js';
import {codexCyberPolicyRefusal} from './repair-native.js';
import {agyClosedPendingPrompt,agyClosedPromptTerminal,agyClosedSession,agyCommandPermission,agyPermissionTimedOut,agyPermissionTranscript,verifyAgyPermissionReplies} from './agy-permissions.js';
import type {FormalCaptureGap,FormalStage} from './formal-review-store.js';

type Lane=FormalCaptureGap['lanes'][number];
type PendingStage=FormalStage&{dispatch?:ReviewDispatch};
type ReturnedStageCapture={stage:FormalStage;proof:{native:{sessionId:string;threadId?:string;turnId?:string;requestId?:number};
  originals:Lane['files'];inputSha256?:string;followupSha256?:string;captureSegment?:number}};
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
export function readCaptureGapOriginals(directory:string,names:string[],expected?:Lane['files'],agy=false):Lane['files']{
  const files=readClosedCapture(directory,names,expected,agy?'agy-closed':'complete');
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
  kind:'complete'|'old-agy-permission'|'agy-closed'='complete'):Lane['files']{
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
  if(!validExit||process.status!=='spawn_attempted'||processState(process.pid)!=='ended')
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
  const allTerminals=received.filter(row=>row.method==='turn/completed');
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
    const parsed=parseCodexResult(Buffer.from(read('stdout.ndjson')),binding,JSON.parse(read('reconciled-tools.json')));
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
      else if(!request.verificationFocus)validateFormalVerification(report,batch);
      else{
        const answer=validateFormalVerificationReport(report,binding.candidate.H,batch.sha256);
        const required=new Set(batch.findings.map((f:{id:string})=>f.id));
        if(answer.assessments.some(a=>!required.delete(a.id)&&!request.verificationFocus.carried.includes(a.id))||required.size)
          throw new Error('formal_complete_batch_verification_required');
      }
    }catch(e){
      if(e instanceof Error&&e.message===reason)invalidText=last.final.text;
    }
    if(!invalidText)throw interruptedUnverified();
  }
  return {binding,launch,inputSha256:inputs.at(-1)!,inputs,invalidText,commandEnded:commandTerminals(binding,sent,received)};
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
  const steps:Array<{stage:FormalStage;proof?:ReturnedStageCapture['proof'];segment:number;follow?:string}>=records.map((entry,i)=>({stage:entry.stage,proof:entry.proof,segment:reviewSegment(rows[i]!,rows),
    follow:entry.proof.followupSha256}));
  if(pending)steps.push({stage:pending,proof:undefined,segment:pendingReviewSegment(pending,rows),
    follow:pending.dispatch?.followupSha256});
  const last=steps.at(-1)!,sessionId=records[0]?.proof.native.sessionId??pending?.dispatch?.sessionId;
  const history:NonNullable<Lane['history']>={prior:[],local:[],attachments:{}};
  if(first.directory!==initial||steps.some(({stage,segment,proof,follow},i)=>
      stage.role!==role||!stage.key.startsWith(round+'/')||stage.materialSha256!==first.materialSha256||
      canonical(stage.candidate)!==canonical(first.candidate)||stage.directory!==join(root,stage.key.replace('/','-'))||
      i>0&&segment<steps[i-1]!.segment||follow&&(!segment||i&&segment===steps[i-1]!.segment)||
      proof&&(proof.native.sessionId!==sessionId||proof.inputSha256!==stage.inputSha256||
       !!follow!==!!proof.originals['interrupted-stdin.ndjson'])))throw interruptedUnverified();
  let previousId:string|undefined,checkedSession:string|undefined;
  for(let i=0;i<=last.segment;i++){
    const directory=reviewSegmentPath(initial,i),current=i===last.segment;
    const local=steps.filter(x=>x.segment===i),next=steps.find(x=>x.segment===i+1);
    const cancelled=next?.follow?next:undefined;
    if(!local.length&&!cancelled)throw interruptedUnverified();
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
      if(binding.threadId!==thread||binding.run!==root||binding.inputManifestSha256!==first.materialSha256||
         binding.turnIds.length!==wire.length||canonical(tx)!==canonical(json('expected-requests.json'))||
         i&&json('implementation-resume.json').source!==reviewSegmentPath(initial,i-1))throw interruptedUnverified();
    }
    const buffers=Object.fromEntries([...streams.slice(0,2),...(peer?['prompt-boundaries.ndjson']:[])].map(name=>[name,Buffer.from(read(name))]));
    for(const [index,{stage,proof,follow}] of local.entries()){
      const m=wire[index];
      if(!m||inputs[index]!==(follow??stage.inputSha256))throw interruptedUnverified();
      if(follow){
        const body=JSON.parse((peer?m.params.prompt:m.params.input)[0].text).taskAndEvidence;
        if(index||!previousId||body.originalInputSha256!==stage.inputSha256||
           !peer&&body.previousTurnId!==previousId||
           !proof&&(pending?.dispatch?.priorTurnId!==previousId||pending.dispatch.sessionId!==session))
          throw interruptedUnverified();
      }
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
      const name=peer?agyInputAttachment:'primary-review-page.json',ref=proof.originals[name];
      if(ref){
        const relative=stage.key.replace('/','-')+'/'+name;
        if(ref.bytes>16*1024*1024)throw interruptedUnverified();
        capturedRead(root,{[relative]:ref})(relative);
        history.attachments[relative]=ref;
      }
    }
    if(cancelled){
      if(inputs.at(-1)!==cancelled.stage.inputSha256||
         cancelled.proof&&canonical(cancelled.proof.originals['interrupted-stdin.ndjson'])!==canonical(files['stdin.ndjson']))
        throw interruptedUnverified();
      if(peer){
        const launch=json('launch.json'),workspace=join(root,round+'-impact-project-worktree');
        const aborted=impactExchangeStage(cancelled.stage.key)?
          cancelledAgyVerification(directory,cancelled.stage,workspace,launch.command,session,local.at(-1)?.proof??{}):
          cancelledAgyPage(directory,cancelled.stage,workspace,launch.command,session);
        previousId=String(aborted.requestId);
      }else{
        const prior=readEndedReviewOriginal(directory,files,false,wire.length,true);
        previousId=prior.binding.turnIds.at(-1);
      }
    }else if(peer&&(!current||!pending)&&!prefixOnly){
      if(!agyClosedPromptTerminal(tx,rx,session,wire.at(-1)?.id,json('exit.json')))throw interruptedUnverified();
      verifyAgyPermissionReplies(tx,rx,session);
    }
    if(!current)history.prior.push(files);
    else {
      history.local=inputs;
      return {directory,sessionId:session as string,files,inputs:steps.map(s=>s.stage.inputSha256),history};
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
  const {binding,launch,inputSha256,inputs,invalidText}=readEndedReviewOriginal(original,files,refused,count,false,checked?.history.prior.at(-1));
  if(!checked&&earlier.length)checkMaterialPrefix(directory,stage,earlier,{role:'reviewer',sessionId:binding.sessionId,inputs,files});
  if(binding.run!==directory||binding.workspace!==workspace||launch.command!==executable||inputSha256!==(stage.dispatch?.followupSha256??stage.inputSha256)||
     binding.inputManifestSha256!==stage.materialSha256||binding.candidate?.H!==stage.candidate.H||
     binding.candidate?.B!==stage.candidate.B||binding.candidate?.target!==stage.candidate.target||
     binding.candidate?.repository!==stage.candidate.repository||binding.candidate?.pr!==stage.candidate.pr)
    throw interruptedUnverified();
  for(const previous of readdirSync(directory).filter(name=>interruptedReadName.test(name))){
    const path=join(directory,previous);
    if(!lstatSync(join(path,'launch.json'),{throwIfNoEntry:false}))continue;
    const receipt=join(path,'process.json');
    if(!lstatSync(receipt,{throwIfNoEntry:false})||!ownedProcessGroupEnded(JSON.parse(readFileSync(receipt,'utf8')).pid))
      throw interruptedUnverified();
  }
  if(stage.role!=='reviewer'&&stage.role!=='verifier_impact')throw interruptedUnverified();
  const lane:Lane={role:stage.role,sessionId:binding.sessionId,inputs:checked?.inputs??inputs,files,
    ...(checked?{history:checked.history}:{})};
  return {binding,launch,lane,original,invalidText};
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

export async function observeInterruptedFormalReview(directory:string,stage:PendingStage,workspace:string,executable:string,earlier:ReturnedStageCapture[]=[]){
  const {binding,launch,lane,original}=checkEndedFormalReview(directory,stage,workspace,executable,false,earlier);
  // The installation may have updated in place after the original process
  // ended. The new process can look up the original thread, never prompt it.
  const selected=selectExternalExecutable(launch.command);
  if(!sameReadbackExecutablePath(launch.executableSelection,selected))throw interruptedUnverified();
  const name='interrupted-review-read-'+randomUUID(),location=join(directory,name);
  await newStage(location);
  const reader=new LiveProcess(location,launch.command,lookupArgs,workspace,process.env,undefined,selected);
  try{
    await reader.request('initialize',lookupInitialize,12000);
    reader.send({method:'initialized',params:{}});
    await reader.request('thread/read',{threadId:binding.threadId,includeTurns:true},12000);
  }finally{await reader.close();}
  const proof={name,files:readCaptureGapOriginals(location,closedCaptureFiles)};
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
    try{validateFormalVerification(report,batch);}
    catch{return rejected;}
  }
  throw interruptedUnverified();
}

const agyNativeSubagent=(item:any)=>item.kind==='other'&&item.title==='Run invoke_subagent'&&
  ['completed','failed'].includes(item.status)&&Object.keys(item.rawInput??{}).sort().join()=== 'Prompt,Role,TypeName'&&
  Object.values(item.rawInput).every(value=>typeof value==='string'&&value.length>0);
function readEndedAgyPermission(directory:string,files:Lane['files'],resumed?:string){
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
     updates.some(update=>update?.sessionUpdate==='agent_message_chunk')||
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

// The last successful prompt is sealed by the queue. The only admissible
// suffix is one verification prompt, one unanswered read of its own evidence,
// and a confirmed cancellation. No shell command or other tool is resumable
// under this rule.
export function cancelledAgyVerification(directory:string,stage:FormalStage,workspace:string,executable:string,
  sessionId:string,previous:Record<string,any>){
  const files=readClosedCapture(directory,[...agyOriginalFiles,'selection.json'],undefined,'agy-closed');
  const read=capturedRead(directory,files),launch=JSON.parse(read('launch.json'));
  if(!impactExchangeStage(stage.key)||stage.role!=='verifier_impact'||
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
  const [prompt,close]=tx.tail,[boundary]=boundaries.tail,input=prompt?.params?.prompt?.[0]?.text;
  if(tx.prior.findLast(frame=>frame.method==='session/prompt')?.id!==previous.native.requestId||
     rx.prior.at(-1)?.id!==previous.native.requestId||rx.prior.at(-1)?.result?.stopReason!=='end_turn'||
     tx.tail.length!==2||prompt.method!=='session/prompt'||typeof input!=='string'||hash(input)!==stage.inputSha256||
     canonical(prompt)!==canonical({jsonrpc:'2.0',id:prompt.id,method:'session/prompt',params:prompt.params})||
     canonical(close)!==canonical({jsonrpc:'2.0',id:close.id,method:'session/close',params:{sessionId}})||
     prompt.id!==previous.native.requestId+1||close.id!==prompt.id+1||
     canonical(prompt.params)!==canonical({sessionId,prompt:[{type:'text',text:input}]})||
     boundaries.tail.length!==1||boundaries.prior.at(-1)?.requestId!==previous.native.requestId||
     boundary.schemaVersion!==1||boundary.requestId!==prompt.id||boundary.stdoutEvents!==rx.prior.length||
     boundary.stdinBytes!==prefix['stdin.ndjson'].bytes||boundary.stdinSha256!==prefix['stdin.ndjson'].sha256||
     boundary.stdoutBytes!==prefix['stdout.ndjson'].bytes||boundary.stdoutSha256!==prefix['stdout.ndjson'].sha256||
     boundary.requestSha256!==hash(JSON.stringify(prompt)+'\n')||
     !read('stdin.ndjson').endsWith(JSON.stringify(prompt)+'\n'+JSON.stringify(close)+'\n')||
     !agyClosedPendingPrompt(close,prompt,rx.tail.slice(-2),sessionId))throw interruptedUnverified();
  const request=rx.tail.at(-3),permission=agyCommandPermission(request,sessionId);
  const updates=rx.tail.slice(0,-3),tool=request?.params?.toolCall,raw=tool?.rawInput;
  const attachment=readReviewAttachment(stage.directory),path=join(stage.directory,agyInputAttachment);
  const envelope=JSON.parse(input),ref=envelope.taskAndEvidence?.originalInput,body=JSON.parse(attachment.content.toString());
  if(!permission||permission.path!==path||tool.kind!=='read'||tool.name!=='read_file'||tool.status!=='pending'||
     tool.sessionUpdate!=='tool_call'||tool.rawOutput!==undefined||tool.content!==undefined||
     !Number.isSafeInteger(raw?.StartLine)||raw.StartLine<1||!Number.isSafeInteger(raw.EndLine)||raw.EndLine<raw.StartLine||
     canonical(raw)!==canonical({Path:path,StartLine:raw.StartLine,EndLine:raw.EndLine})||
     canonical(tool.args)!==canonical(raw)||canonical(tool.locations)!==canonical([{path}])||
     updates.length<2||updates.some(row=>row.method!=='session/update'||Object.hasOwn(row,'id')||row.params?.sessionId!==sessionId)||
     updates.slice(0,-2).some(row=>!['agent_thought_chunk','usage_update'].includes(row.params.update?.sessionUpdate))||
     canonical(updates.at(-2).params.update)!==canonical({...tool,status:'in_progress'})||
     canonical(updates.at(-1).params.update)!==canonical({...tool,sessionUpdate:'tool_call_update'})||
     rx.prior.some(row=>row.params?.update?.toolCallId===permission.toolCallId||
       row.method==='session/request_permission'&&row.id===permission.id)||
     ref?.path!==path||ref.sha256!==attachment.sha256||ref.bytes!==attachment.bytes||envelope.workspace!==workspace||
     envelope.taskAndEvidence.phase!==stage.key.split('/')[1]||body.material?.sha256!==stage.materialSha256||
     canonical(body.batch?.candidate)!==canonical(stage.candidate)||envelope.expectedResponse?.candidateH!==stage.candidate.H||
     envelope.expectedResponse.batchSha256!==body.batch.sha256||
     hash(canonical({candidate:body.batch.candidate,reviewSha256:body.batch.reviewSha256,findings:body.batch.findings}))!==body.batch.sha256)
    throw interruptedUnverified();
  return {input:input as string,requestId:prompt.id as number,permission,files,attachmentSha256:attachment.sha256,
    readTool:tool,other:body.other};
}

export async function observeInterruptedAgyPermission(directory:string,stage:FormalStage,workspace:string,executable:string,attached=false){
  const failed=!!lstatSync(join(stage.directory,'capture-failure.json'),{throwIfNoEntry:false});
  const files=readClosedCapture(stage.directory,agyCaptureNames(failed,attached),undefined,failed?'old-agy-permission':'agy-closed');
  const original=readEndedAgyPermission(stage.directory,files),{launch,sessionId}=original;
  if(stage.role!=='verifier_impact'||launch.cwd!==workspace||launch.command!==executable||original.inputSha256!==stage.inputSha256)
    throw interruptedUnverified();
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
  const proof={name,files:readClosedCapture(location,closedCaptureFiles,undefined,'agy-closed')};
  const lane:Lane={role:'verifier_impact',sessionId,inputs:[stage.inputSha256],files};
  verifyInterruptedAgyPermission(directory,stage.directory,lane,proof,original.reason);
  return {proof,lane,reason:original.reason};
}

function verifyInterruptedAgyPermission(directory:string,original:string,lane:Lane,
  proof:NonNullable<FormalCaptureGap['interruptedReadback']>,reason:AgyInterruption){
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
  const text=updates.filter(p=>p?.update?.sessionUpdate==='user_message_chunk').map(p=>p.update.content?.text).join('');
  const tools=updates.filter(p=>p?.update?.sessionUpdate==='tool_call').map(p=>p.update);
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
}

function verifyInterruptedReview(directory:string,original:string,lane:Lane,proof:NonNullable<FormalCaptureGap['interruptedReadback']>){
  const local=lane.history?.local??lane.inputs;
  if(!interruptedReadName.test(proof.name)||
     canonical(Object.keys(proof.files).sort())!==canonical([...closedCaptureFiles].sort())||
     canonical(Object.keys(lane.files).sort())!==canonical([...reviewOriginalFiles,
       ...(lane.history?.prior.length?['implementation-resume.json']:[])].sort()))
    throw interruptedUnverified();
  const {binding,launch,inputs,commandEnded}=readEndedReviewOriginal(original,lane.files,false,local.length);
  const prior:{id:string;status:string}[]=[];
  if(lane.history){
    for(const [i,refs] of lane.history.prior.entries()){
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
    {id:2,method:'thread/read',params:{threadId:binding.threadId,includeTurns:true}}];
  const response=received.filter(row=>row.id===2),thread=response[0]?.result?.thread,turn=thread?.turns?.at(-1);
  const allowed=new Set(['userMessage','reasoning','agentMessage','commandExecution']);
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
     received.some(row=>row.method?!allowedNotifications.has(row.method)||Object.hasOwn(row,'id'):
       !Object.hasOwn(row,'result')||!requestIds.has(row.id))||
     received.filter(row=>row.id===start.id&&canonical(row.result)===canonical(thread)).length!==1)
    throw new Error('formal_closeout_original_effect_unverified');
  return {files,sessionId:binding.sessionId,threadId:binding.threadId};
}
