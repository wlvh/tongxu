import {readFileSync,lstatSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {hash} from './snapshot.js';
// An audit keeps one logical session per seat. A transport may be reopened
// after a verified interruption. Never select a directory by scanning for
// the most recent files: they may describe an unconfirmed dispatch.
type Stage={stage:{key:string;role:string;directory?:string};returned?:{proof:Record<string,any>}|null};
export function reviewSegment(record:Stage,round:readonly Stage[]):number{
  const proof=record.returned?.proof;
  if(!proof?.originals?.['source-continuation.json'])return 0;
  if(proof.captureSegment!==undefined){
    if(!Number.isSafeInteger(proof.captureSegment)||proof.captureSegment<1||proof.captureSegment>round.length+1)
      throw new Error('formal_resume_original_changed');
    // Early peer-page continuations recorded the cancelled segment number.
    // Resolve the one known off-by-one case from both sealed wires. Do not
    // guess when either segment or any actor identity does not match.
    if(proof.captureSegment===1&&record.stage.role==='verifier_impact'){
      const marker=proof.originals['source-continuation.json'].sha256;
      const page=round.find(r=>r.stage.key.endsWith('/impact-material-1')&&r.returned?.proof.followupSha256&&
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

// Only independent verification exchanges can continue a cancelled peer
// attachment read. Initial judgments and final verdicts have other gates.
export function impactExchangeStage(key:string){
  const m=/^round-[1-9]\d*\/impact-([1-3])(?:-part-([2-4]))?$/.exec(key);
  return m?{round:Number(m[1]),part:Number(m[2]??1)}:null;
}

// For a stage which did not return a report there is no returned proof.
// Use the queue's authenticated send or continuation event, never a newest
// directory lookup. Original inputs keep their own digest throughout.
export type ReviewDispatch={segment?:number;followupSha256?:string;sessionId?:string;priorTurnId?:string};
export function dispatchedReviewStage<T extends Stage['stage']>(row:{stage:T;dispatch?:ReviewDispatch}){
  return {...row.stage,dispatch:row.dispatch};
}
export function pendingReviewSegment(stage:Stage['stage']&{dispatch?:ReviewDispatch},prior:Stage[]){
  const last=prior.at(-1),base=last?reviewSegment(last,prior):0;
  const resumed=!!stage.dispatch?.followupSha256;
  const step=resumed&&stage.role==='verifier_impact'&&!impactExchangeStage(stage.key)?2:1;
  const segment=stage.dispatch?.segment??(base+(resumed?step:0));
  if(!Number.isSafeInteger(segment)||segment<base||segment>prior.length+3||resumed&&segment!==base+step)
    throw new Error('formal_resume_original_changed');
  return segment;
}
