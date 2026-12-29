import {canonical} from './comparison.js';
import {hash} from './snapshot.js';
import {
  combineVerification,formalDisagreements,validateFormalVerification,
  validateFormalVerificationReport,verificationParts,verifiedRepairBasis,
  type FormalVerification,type formalBatch
} from './formal-review-contract.js';

type Batch=ReturnType<typeof formalBatch>;
type Seat='fact'|'impact';
type Lane={full:FormalVerification;replies:Map<number,FormalVerification>;changes:Set<string>;evidence:Map<string,Set<string>>};
export type VerificationPair={fact:Lane;impact:Lane;round:number};
const invalid=():never=>{throw Error('formal_complete_batch_verification_required');};
const digest=(v:unknown)=>hash(canonical(v));
const evidenceKey=(value:string)=>value.trim().replace(/\s+/g,' ');

// The live receiver and the interrupted-report reader consume the same
// immutable per-page contract. A carried finding is optional, but never
// accepted twice or on evidence already cited by either reviewer.
export function validateVerificationPart(raw:unknown,batch:Batch,focus?:{
  carried:string[];evidence?:Record<string,string[]>;answered?:string[]
}){
  if(!focus)return validateFormalVerification(raw,batch);
  const reply=validateFormalVerificationReport(raw,batch.candidate.H,batch.sha256);
  const required=new Set(batch.findings.map(f=>f.id));
  for(const a of reply.assessments){
    if(required.delete(a.id))continue;
    if(!focus.carried.includes(a.id)||focus.answered?.includes(a.id))invalid();
    if(focus.evidence){
      const old=focus.evidence[a.id];
      if(!Array.isArray(old)||!a.evidence.some(e=>!old.includes(hash(evidenceKey(e)))))invalid();
    }
  }
  if(required.size)invalid();
  return reply;
}

export function moreVerification(pair:VerificationPair,carryAgreed=false){
  return pair.round===0||pair.round<3&&(!!formalDisagreements(pair.fact.full,pair.impact.full).length||
    !carryAgreed&&pair.fact.full.assessments.some(a=>a.decision==='needs_evidence'));
}

// Every exchange starts with both *previous* receipts. The second seat
// cannot see a response from the current round before sending its own.
export function verificationRound(batch:Batch,focused:boolean,previous?:VerificationPair,legacyDigest?:string,carryAgreed=false){
  if(previous&&!moreVerification(previous,carryAgreed))return invalid();
  const round=previous?previous.round+1:0;
  const parts=verificationParts(batch,focused?undefined:legacyDigest);
  const prior=focused?previous:undefined;
  const open=prior?new Set(carryAgreed?formalDisagreements(prior.fact.full,prior.impact.full):verifiedRepairBasis(batch,prior.fact.full,prior.impact.full).unresolved):undefined;
  const carried=prior?batch.findings.filter(f=>!open!.has(f.id)).map(f=>f.id):[];
  const base=prior?{batchSha256:batch.sha256,round,previousFact:digest(prior.fact.full),
    previousImpact:digest(prior.impact.full),carried}:undefined;
  // Original evidence remains in sealed reports. Record only normalized
  // fingerprints so a closed client can repeat the same admission check.
  const evidence=prior&&carryAgreed?Object.fromEntries(carried.map(id=>[id,
    [...new Set([...(prior.fact.evidence.get(id)??[]),...(prior.impact.evidence.get(id)??[])])].map(hash)])):undefined;
  const firstActive=!open||round<=1?0:parts.findIndex(p=>p.batch.findings.some(f=>open.has(f.id)));
  const requests=parts.flatMap(({batch:original,parent},index)=>{
    const findings=original.findings.filter(f=>!open||open.has(f.id));
    // The first exchange must transfer every independent report, even if a
    // page only needs a brief acknowledgment. Later rounds omit settled pages.
    if(round>1&&!findings.length)return [];
    const focus=base?{...base,originalPartSha256:original.sha256}:undefined;
    const value={candidate:batch.candidate,reviewSha256:focus?digest(focus):original.reviewSha256,findings};
    const packet=focus?{...value,sha256:digest(value)}:original;
    const constraints=(earlier:readonly FormalVerification[])=>focus&&evidence?
      {...focus,evidence,answered:earlier.flatMap(reply=>reply.assessments.filter(a=>carried.includes(a.id)).map(a=>a.id))}:focus;
    const context=(seat:Seat,earlier:readonly FormalVerification[]=[])=>{
      const peer=seat==='fact'?previous?.impact:previous?.fact;
      const other=peer?.replies.get(index)??null;
      if(!focus)return {other};
      // Reopened IDs may originate on another page. If a supplement
      // strengthens an unchanged decision on a now-settled page, forward
      // it once on the first remaining page without requiring another vote.
      const affected=new Set(findings.map(f=>f.id));
      const additional=[...peer!.replies.entries()].filter(([i])=>i!==index)
        .flatMap(([i,r])=>r.assessments.filter(a=>affected.has(a.id)||
          index===firstActive&&peer!.changes.has(a.id)&&!open!.has(a.id)&&
          !parts[i]!.batch.findings.some(f=>open!.has(f.id))));
      return {other,verificationFocus:constraints(earlier),...(additional.length?{additionalPeerAssessments:additional}:{}),
        verificationInstructions:(carryAgreed?'Agreed missing evidence remains blocking even when omitted. Reopen only with a new check. Skip IDs already in verificationFocus.answered. ':'')+'The immutable full batch is retained in this session. Read the other seat’s prior report as evidence. '+
          'Return assessments for every ID in batch.findings. Cite new evidence to supplement or reopen a carried ID, adding it only once across all parts. '+
          'Keep all other agreed decisions unchanged and omit those IDs. When nothing remains, acknowledge the exchange in report and return an empty assessments array. Use this request’s batch.sha256.'};
    };
    const validate=(seat:Seat,raw:unknown,earlier:readonly FormalVerification[]=[])=>{
      if(carryAgreed)return validateVerificationPart(raw,packet,constraints(earlier));
      if(!prior)return validateFormalVerification(raw,packet);
      const answer=validateFormalVerificationReport(raw,batch.candidate.H,packet.sha256);
      const required=new Set(findings.map(f=>f.id));
      for(const a of answer.assessments){
        if(required.delete(a.id))continue;
        if(!carried.includes(a.id))invalid();
        if(!a.evidence.some(e=>!prior.fact.evidence.get(a.id)?.has(evidenceKey(e))&&
          !prior.impact.evidence.get(a.id)?.has(evidenceKey(e))))invalid();
      }
      if(required.size)invalid();
      return answer;
    };
    return [{index,batch:packet,parent,context,validate}];
  }).map((p,i)=>({...p,suffix:i?'-part-'+(i+1):''}));
  if(!requests.length)return invalid();
  const complete=(seat:Seat,raw:unknown[]):Lane=>{
    if(raw.length!==requests.length)return invalid();
    const replies=new Map<number,FormalVerification>();
    for(const [i,p] of requests.entries())replies.set(p.index,p.validate(seat,raw[i],[...replies.values()]));
    const values=[...replies.values()];
    const changes=new Set<string>();
    // A later reply may cite only its latest observation. Keep prior citations
    // for every round so that cycling back to an old one cannot reopen an ID.
    const evidence=new Map(prior?.[seat].evidence);
    const updates=values.flatMap(r=>r.assessments);
    for(const a of updates)evidence.set(a.id,new Set([...(evidence.get(a.id)??[]),...a.evidence.map(evidenceKey)]));
    if(!prior)return {replies,full:combineVerification(batch,values),changes,evidence};
    const byId=new Map(updates.map(a=>[a.id,a]));
    if(byId.size!==updates.length)invalid();
    const original=prior[seat].full;
    const assessments=original.assessments.map(before=>{
      const next=byId.get(before.id);
      if(!next)return before;
      // A required answer can also settle an entire page. Its new evidence
      // still belongs in the peer's next exchange even if that page is gone.
      if(next.decision!==before.decision||next.evidence.some(e=>!prior[seat].evidence.get(next.id)?.has(evidenceKey(e))))
        changes.add(before.id);
      return next;
    });
    // This is a derived full judgment. Each reviewer’s original prose and
    // evidence remain in its own immutable stage; bind them here by digest.
    const report=canonical({round,prior:digest(original),reports:values.map(digest)});
    const full=validateFormalVerification({candidateH:batch.candidate.H,batchSha256:batch.sha256,assessments,report},batch);
    return {replies,full,changes,evidence};
  };
  return {round,requests,complete};
}

// Reconstruct the same sequence for cold approval, writer handoff and fix
// recovery. An exchange never substitutes for a missing original assessment.
export function replayVerification(batch:Batch,focused:boolean,rounds:number,read:(name:string,impact:boolean)=>any,carryAgreed=false){
  if(!Number.isInteger(rounds)||rounds<1||rounds>3)return invalid();
  const legacyDigest=focused?undefined:read('fact-0',false)?.batchSha256;
  let pair:VerificationPair|undefined,lastKey='';
  for(let round=0;round<=rounds;round++){
    const plan=verificationRound(batch,focused,pair,legacyDigest,carryAgreed);
    const lane=(seat:Seat)=>plan.complete(seat,plan.requests.map(part=>{
      lastKey=seat+'-'+round+part.suffix;
      return read(lastKey,seat==='impact');
    }));
    pair={round,fact:lane('fact'),impact:lane('impact')};
  }
  if(!pair||moreVerification(pair,carryAgreed))return invalid();
  return {fact:pair.fact.full,peer:pair.impact.full,lastKey};
}
