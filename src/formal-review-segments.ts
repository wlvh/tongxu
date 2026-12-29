import {readFileSync,lstatSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {hash} from './snapshot.js';
// An audit keeps one logical session per seat. A transport may be reopened
// after a verified interruption. Never select a directory by scanning for
// the most recent files: they may describe an unconfirmed dispatch.
type Stage={stage:{key:string;role:string;directory?:string};returned?:{proof:Record<string,any>}|null};
// One verification can reopen several times. Only credit the additional
// positions accounted for by a contiguous, sealed chain for that stage.
function extraPeerAttempts(rows:readonly Stage[]){
  let extra=0;
  for(const row of rows){
    const proof=row.returned?.proof,links=proof?.verificationContinuations;
    if(links===undefined)continue;
    if(!proof||row.stage.role!=='verifier_impact'||!impactExchangeStage(row.stage.key)||
       !Array.isArray(links)||links.length<(links[0]?.standalone?1:2)||links.length>initialResumeLimit||
       links.some((link,i)=>link?.standalone!==undefined&&(i!==0||link.standalone!==true||
         !/^[a-f0-9]{64}$/.test(link.interruptedFilesSha256)))||
       links.at(-1)?.followupSha256!==proof.followupSha256||
       links.some((c,i)=>c?.segment!==proof.captureSegment-links.length+1+i||
          c?.sessionId!==proof.native?.sessionId||!proof.originals?.['interrupted-stdin'+(i?'-'+i:'')+'.ndjson']))
      throw Error('formal_resume_original_changed');
    extra+=links.length-1+Number(!!links[0]?.standalone);
  }
  return extra;
}
export function reviewSegment(record:Stage,round:readonly Stage[]):number{
  const proof=record.returned?.proof;
  if(!proof?.originals?.['source-continuation.json'])return 0;
  if(proof.captureSegment!==undefined){
    const peer=record.stage.role==='verifier_impact';
    const start=round.find(r=>r.stage.key.endsWith(peer?'/impact-initial':'/correctness-initial'))?.returned?.proof;
    const previous=peer?start?.peerContinuations:start?.initialContinuations;
    const extra=Array.isArray(previous)?previous.length-1:0;
    if(extra<0||extra>=initialResumeLimit||!Number.isSafeInteger(proof.captureSegment)||proof.captureSegment<1||
       proof.captureSegment>round.length+1+extra+(peer?extraPeerAttempts(round):0))
      throw new Error('formal_resume_original_changed');
    // Early peer-page continuations recorded the cancelled segment number.
    // Resolve the one known off-by-one case from both sealed wires. Do not
    // guess when either segment or any actor identity does not match.
    if(proof.captureSegment===1&&record.stage.role==='verifier_impact'){
      const marker=proof.originals['source-continuation.json'].sha256;
      const page=round.find(r=>r.stage.key.endsWith('/impact-material-1')&&!r.returned?.proof.sameSegmentMaterial&&r.returned?.proof.followupSha256&&
        r.returned.proof.originals?.['source-continuation.json']?.sha256===marker);
      if(page){
        const original=round.find(r=>r.stage.key.endsWith('/impact-initial'))?.stage.directory;
        const first=page.returned!.proof;
        if(!original||!marker||!proof.native?.sessionId||proof.native.sessionId!==first.native?.sessionId||
           proof.originals['process.json']?.sha256!==first.originals['process.json']?.sha256)
          throw new Error('formal_resume_original_changed');
        const check=(segment:number,name:string,ref:{bytes:number;sha256:string}|undefined)=>{
          const path=join(reviewSegmentPath(original,segment),name);
          const st=lstatSync(path,{throwIfNoEntry:false});
          if(!ref||!st?.isFile()||st.nlink!==1||realpathSync(path)!==path||st.size!==ref.bytes||
             st.size>24*1024*1024||hash(readFileSync(path))!==ref.sha256)throw new Error('formal_resume_original_changed');
        };
        check(1,'stdin.ndjson',first.originals['interrupted-stdin.ndjson']);
        check(2,'process.json',proof.originals['process.json']);
        check(2,'launch.json',proof.originals['launch.json']);
        return 2;
      }
    }
    return proof.captureSegment;
  }
  // Legacy receipts name the event that reopened the transport.
  const primary=record.stage.role!=='verifier_impact';
  if(proof.originals['exchange-continuation.json'])return primary?3:2;
  return primary&&round.some(r=>/\/correctness-material-/.test(r.stage.key)&&r.returned?.proof.followupSha256)?2:1;
}
export function reviewSegmentPath(initial:string,segment:number){
  return initial+'-continued'.repeat(segment);
}

// The first part has the historic name. A follow-up resumes only the
// interrupted part, after the previous part or the peer's entire round.
export function factStage(key:string){
  const m=/^round-[1-9]\d*\/fact-([0-3])(?:-part-([2-4]))?$/.exec(key);
  return m?{round:Number(m[1]),part:Number(m[2]??1)}:null;
}

// Round 0 verifies the frozen batch independently. Rounds 1–3 exchange
// earlier assessments. All four may encounter a cancelled attachment read.
// Initial review reports and final verdicts have different prerequisites.
export function impactExchangeStage(key:string){
  const m=/^round-[1-9]\d*\/impact-([0-3])(?:-part-([2-4]))?$/.exec(key);
  return m?{round:Number(m[1]),part:Number(m[2]??1)}:null;
}

// For a stage which did not return a report there is no returned proof.
// Use the queue's authenticated send or continuation event, never a newest
// directory lookup. Original inputs keep their own digest throughout.
// A primary capture stores 11 native files, its previous-source proof and
// its resume link. Each prior interruption also needs its own input file.
// Reserve all originals within the existing 20-file receipt, before sending.
export const initialResumeLimit=20-11-2;
export type InitialContinuation={standalone?:true;interruptedFilesSha256?:string;segment:number;sessionId:string;priorTurnId:string;followupSha256:string;interruptedCaptureSha256:string};
export type VerificationCorrection=InitialContinuation&{formerInputSha256:string;invalidFinalSha256:string;files:Record<string,{sha256:string;bytes:number}>};
export type ReviewDispatch={verificationCorrection?:VerificationCorrection;verificationContinuations?:InitialContinuation[];sameSegmentMaterial?:true;peerContinuations?:InitialContinuation[];initialContinuations?:InitialContinuation[];segment?:number;followupSha256?:string;sessionId?:string;priorTurnId?:string};
export function dispatchedReviewStage<T extends Stage['stage']>(row:{stage:T;dispatch?:ReviewDispatch}){
  return {...row.stage,dispatch:row.dispatch};
}
export function pendingReviewSegment(stage:Stage['stage']&{dispatch?:ReviewDispatch},prior:Stage[]){
  const last=prior.at(-1),base=last?reviewSegment(last,prior):0;
  const resumed=!!stage.dispatch?.followupSha256;
  const initial=stage.key.endsWith('/correctness-initial')?stage.dispatch?.initialContinuations:
    stage.key.endsWith('/impact-initial')?stage.dispatch?.peerContinuations:undefined;
  if(initial&&stage.dispatch){
    const chain=initial,last=chain.at(-1);
    if(prior.length||!resumed||stage.role!==(stage.key.endsWith('/impact-initial')?'verifier_impact':'reviewer')||!last||chain.length>initialResumeLimit||
       last.segment!==stage.dispatch.segment||last.followupSha256!==stage.dispatch.followupSha256||
       last.priorTurnId!==stage.dispatch.priorTurnId||last.sessionId!==stage.dispatch.sessionId||
       chain.some((v,i)=>v.segment!==i+1||v.sessionId!==last.sessionId))
      throw Error('formal_resume_original_changed');
    return last.segment;
  }
  const verification=stage.dispatch?.verificationContinuations;
  if(verification){
    const last=verification.at(-1)!;
    if(!resumed||stage.role!=='verifier_impact'||!impactExchangeStage(stage.key)||!last||verification.length>initialResumeLimit||
       last.segment!==stage.dispatch!.segment||last.sessionId!==stage.dispatch!.sessionId||
       last.followupSha256!==stage.dispatch!.followupSha256||last.priorTurnId!==stage.dispatch!.priorTurnId||
       verification.some((c,i)=>c.segment!==base+Number(!!verification[0]?.standalone)+i+1||!c.sessionId||c.sessionId!==last.sessionId))
      throw Error('formal_resume_original_changed');
    return last.segment;
  }
  const step=resumed&&stage.role==='verifier_impact'&&!stage.key.endsWith('/impact-initial')&&!stage.dispatch?.sameSegmentMaterial&&!impactExchangeStage(stage.key)?2:1;
  const segment=stage.dispatch?.segment??(base+(resumed?step:0));
  const chain=stage.role==='verifier_impact'?prior.find(r=>r.stage.key.endsWith('/impact-initial'))?.returned?.proof.peerContinuations:
    prior.find(r=>r.stage.key.endsWith('/correctness-initial'))?.returned?.proof.initialContinuations;
  const extra=Array.isArray(chain)?chain.length-1:0;
  if(extra<0||extra>=initialResumeLimit||!Number.isSafeInteger(segment)||segment<base||segment>prior.length+3+extra+(stage.role==='verifier_impact'?extraPeerAttempts(prior):0)||resumed&&segment!==base+step)
    throw new Error('formal_resume_original_changed');
  return segment;
}
