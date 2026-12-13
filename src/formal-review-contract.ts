import {canonical} from './comparison.js';
import {hash} from './snapshot.js';
import {exactKeys,isAuthorityDigest} from './authority-contract.js';
import {repoPattern,shaPattern,validBranchRef} from './contract.js';

export type FormalCandidate={repository:string;pr:number;H:string;B:string;target:string;requirementsSha256:string};
export type FormalFinding={id:string;priority:0|1|2;description:string;evidence:string[]};
export type FormalReview={candidateH:string;reviewedInputSha256:string;verdict:'PASS'|'REWORK_REQUIRED'|'OWNER_DECISION_REQUIRED';report:string;findings:FormalFinding[];coverageGaps:string[];ownerQuestions:string[]};
export type BatchAssessment={id:string;decision:'confirmed'|'refuted'|'needs_evidence';report:string;evidence:string[]};
export type FormalVerification={candidateH:string;batchSha256:string;report:string;assessments:BatchAssessment[]};
export const isReviewPageRequest=(gap:string)=>gap.startsWith('material:')||gap.startsWith('source:');
export const isFormalCoverageFinding=(id:string)=>id.startsWith('coverage:');
const text=(v:unknown,max=128000):v is string=>typeof v==='string'&&!!v.trim()&&v.length<=max&&!v.includes('\0');
const strings=(v:unknown,max:number):v is string[]=>Array.isArray(v)&&v.length<=max&&v.every(s=>text(s,16000));
export const formalMaterialPageTurns=48;
const reviewFindingLimit=20;
export const formalVerificationFindingLimit=2*reviewFindingLimit;
const findingIdLimit=128;
const object=(properties:Record<string,unknown>)=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const str={type:'string'},texts={type:'array',items:str};
export const formalReviewSchema=object({candidateH:str,reviewedInputSha256:str,verdict:{type:'string',enum:['PASS','REWORK_REQUIRED','OWNER_DECISION_REQUIRED']},report:str,findings:{type:'array',items:object({id:str,priority:{type:'integer',enum:[0,1,2]},description:str,evidence:texts})},coverageGaps:texts,ownerQuestions:texts});
export const formalVerificationSchema=object({candidateH:str,batchSha256:str,report:str,assessments:{type:'array',items:object({id:str,decision:{type:'string',enum:['confirmed','refuted','needs_evidence']},report:str,evidence:texts})}});
export function validateFormalCandidate(c:FormalCandidate){
  if(!exactKeys(c,['repository','pr','H','B','target','requirementsSha256'])||!repoPattern.test(c.repository)||!Number.isSafeInteger(c.pr)||c.pr<1||!shaPattern.test(c.H)||!shaPattern.test(c.B)||!validBranchRef(c.target)||!isAuthorityDigest(c.requirementsSha256))throw new Error('formal_candidate_binding_invalid');return structuredClone(c);
}

export function validateFormalReview(value:unknown,H:string,inputSha256:string):FormalReview{
  const r=value as FormalReview;
  if(!exactKeys(r,['candidateH','reviewedInputSha256','verdict','report','findings','coverageGaps','ownerQuestions'])||r.candidateH!==H||r.reviewedInputSha256!==inputSha256||!isAuthorityDigest(inputSha256)||!['PASS','REWORK_REQUIRED','OWNER_DECISION_REQUIRED'].includes(r.verdict)||!text(r.report)||!Array.isArray(r.findings)||r.findings.length>reviewFindingLimit||r.findings.some(f=>!exactKeys(f,['id','priority','description','evidence'])||!text(f.id,findingIdLimit)||![0,1,2].includes(f.priority)||!text(f.description,16000)||!strings(f.evidence,20)||!f.evidence.length)||new Set(r.findings.map(f=>f.id)).size!==r.findings.length||!strings(r.coverageGaps,20)||!strings(r.ownerQuestions,20))throw new Error('formal_review_binding_or_report_invalid');
  if(r.verdict==='PASS'&&(r.findings.some(f=>f.priority<2)||r.coverageGaps.length||r.ownerQuestions.length))throw new Error('formal_pass_has_unresolved_work');
  if(r.verdict==='OWNER_DECISION_REQUIRED'&&!r.ownerQuestions.length)throw new Error('formal_owner_question_required');
  return structuredClone(r);
}
/** An empty blocking list is not PASS. Never create an empty verification batch
 * to manufacture a route around missing review coverage or an Owner decision. */
export function formalReviewNext(review:FormalReview){
  if(review.verdict==='PASS')return {stage:'pass' as const,findings:[],newVerificationRequired:false};
  if(review.ownerQuestions.length)return {stage:'owner_decision' as const,findings:[],newVerificationRequired:false};
  const findings=review.findings.filter(f=>f.priority<2);
  return {stage:findings.length?'verify_batch' as const:'needs_evidence' as const,findings,newVerificationRequired:!!findings.length};
}
export function formalBatch(candidate:FormalCandidate,review:FormalReview){
  candidate=validateFormalCandidate(candidate);if(review.candidateH!==candidate.H)throw new Error('formal_batch_wrong_candidate');
  const findings=formalReviewNext(review).findings;if(!findings.length)throw new Error('formal_empty_batch_not_allowed');
  const value={candidate,reviewSha256:hash(canonical(review)),findings};return {...value,sha256:hash(canonical(value))};
}
/** A reused label and description can point to different evidence. Keep the
 * original report bytes for a repeated finding so a complete old batch still verifies. */
export function reviewBlockers(reports:readonly FormalReview[]):FormalFinding[]{
  const findings=new Map<string,{claim:string;finding:FormalFinding}>();
  const ids=new Set<string>();
  for(const report of reports.toReversed())for(const finding of report.findings){
    if(finding.priority>=2)continue;
    ids.add(finding.id);
    const claim=canonical([finding.id,finding.description]);
    const key=canonical([claim,[...new Set(finding.evidence)].sort()]);
    const later=findings.get(key);
    if(!later||finding.priority<later.finding.priority)findings.set(key,{claim,finding});
  }
  const used=new Set<string>(),claims=new Set<string>();
  return [...findings].map(([key,{claim,finding}])=>{
    const aliasBasis=claims.has(claim)?key:claim;
    claims.add(claim);
    if(!used.has(finding.id)){
      used.add(finding.id);
      return finding;
    }
    const original='original-'+hash(aliasBasis);
    let id=original;
    for(let suffix=2;ids.has(id);suffix++)id=original+'-'+suffix;
    ids.add(id);
    return {...finding,id};
  });
}
// A later PASS cannot retract a real evidence gap. Page requests are
// protocol messages, handled by the reader of the exact candidate.
export function coverageFindings(seats:readonly (readonly [string,readonly FormalReview[]])[],
  request=(gap:string)=>isReviewPageRequest(gap.replace(/^withdraw:/,''))){
  const gaps=new Map<string,FormalFinding>();
  for(const [seat,reports] of seats)for(const report of reports)for(const gap of report.coverageGaps){
    if(request(gap)||gaps.has(gap))continue;
    gaps.set(gap,{id:'coverage:'+hash(gap),priority:1,description:gap,evidence:[seat+' review '+hash(canonical(report))]});
  }
  return [...gaps.values()];
}

// A requirements exchange cannot itself make an Owner decision. Ordinary
// Issue and supplement reviews have no page or evidence supply protocol.
export function requirementHolds(correctness:FormalReview[],minimality:FormalReview[],includeCoverage=true){
  const seats=[['correctness',correctness],['minimality',minimality]] as const;
  const holds=seats.flatMap(([seat,reports])=>reviewBlockers(reports).map(f=>({...f,id:seat+':'+f.id})));
  const questions=new Set<string>();
  for(const [seat,reports] of seats)for(const report of reports)for(const question of report.ownerQuestions){
    if(questions.has(question))continue;
    questions.add(question);
    holds.push({id:'owner:'+hash(question),priority:1,description:question,evidence:[seat+' review '+hash(canonical(report))]});
  }
  if(includeCoverage)holds.push(...coverageFindings(seats,()=>false));
  return holds;
}
export function dualFormalBatch(candidate:FormalCandidate,correctness:FormalReview[],impact:FormalReview[],verifyCoverage=false){
  const findings=[...reviewBlockers(correctness).map(f=>({...f,id:'correctness:'+f.id})),
    ...reviewBlockers(impact).map(f=>({...f,id:'impact:'+f.id}))];
  if(verifyCoverage)findings.push(...coverageFindings([['correctness',correctness],['impact',impact]]));
  return findings.length?formalBatch(candidate,{...correctness.at(-1)!,verdict:'REWORK_REQUIRED',findings,ownerQuestions:[]}):null;
}
// Apply the same hold before sending verification, replaying a PASS or
// recovering a fix. Only paged readers can consume the page request syntax.
// Older or inline requests have no evidence verification protocol.
export function dualReviewDecision(request:{candidate:FormalCandidate;material:{reviewPages?:unknown};verifyReviewCoverage?:true},
  correctness:FormalReview[],impact:FormalReview[]){
  const reports=[...correctness,...impact];
  if(reports.some(report=>report.ownerQuestions.length))return {hold:'owner_decision' as const};
  const paged=!!request.material.reviewPages;
  if([correctness.at(-1)!,impact.at(-1)!].some(report=>report.coverageGaps.some(isReviewPageRequest))||
    !request.verifyReviewCoverage&&reports.some(report=>report.coverageGaps.some(gap=>
      !paged||!isReviewPageRequest(gap.replace(/^withdraw:/,'')))))
    return {hold:'needs_evidence' as const};
  return {batch:dualFormalBatch(request.candidate,correctness,impact,request.verifyReviewCoverage===true)};
}
type VerificationBatch=ReturnType<typeof formalBatch>;
// Keep the original digest in every part's identity. Old single-part requests
// and stage names stay byte compatible. Each model reply still has a 40 item cap.
export const formalVerificationParts=4;
export const extraVerificationTurns=(formalVerificationParts-1)*4;
export function verificationParts(batch:VerificationBatch){
  const count=Math.ceil(batch.findings.length/formalVerificationFindingLimit);
  if(!count||count>formalVerificationParts)throw new Error('formal_dual_blocking_findings_limit');
  return Array.from({length:count},(_,index)=>{
    if(count===1)return {batch,suffix:'',parent:undefined};
    const parent={batchSha256:batch.sha256,total:batch.findings.length,index:index+1,count};
    const start=index*formalVerificationFindingLimit;
    const value={candidate:batch.candidate,reviewSha256:hash(canonical(parent)),
      findings:batch.findings.slice(start,start+formalVerificationFindingLimit)};
    return {batch:{...value,sha256:hash(canonical(value))},suffix:index?'-part-'+(index+1):'',parent};
  });
}
export function combineVerification(batch:VerificationBatch,replies:unknown[]):FormalVerification{
  const parts=verificationParts(batch);
  if(parts.length!==replies.length)throw new Error('formal_complete_batch_verification_required');
  const verified=parts.map((part,i)=>validateFormalVerification(replies[i],part.batch));
  if(verified.length===1)return verified[0]!;
  const assessments=verified.flatMap(v=>v.assessments);
  if(new Set(assessments.map(a=>a.id)).size!==batch.findings.length)throw new Error('formal_complete_batch_verification_required');
  return {candidateH:batch.candidate.H,batchSha256:batch.sha256,assessments,
    report:verified.map((v,i)=>'Part '+(i+1)+' '+hash(canonical(v))).join('\n')};
}
export function validateFormalVerification(value:unknown,batch:ReturnType<typeof formalBatch>):FormalVerification{
  const r=validateFormalVerificationReport(value,batch.candidate.H,batch.sha256);
  if(r.assessments.length!==batch.findings.length||r.assessments.some(a=>!batch.findings.some(f=>f.id===a.id)))throw new Error('formal_complete_batch_verification_required');
  return structuredClone(r);
}
export function validateFormalVerificationReport(value:unknown,H:string,batchSha256:string):FormalVerification{
  const r=value as FormalVerification;
  if(!exactKeys(r,['candidateH','batchSha256','report','assessments'])||r.candidateH!==H||r.batchSha256!==batchSha256||!isAuthorityDigest(batchSha256)||!text(r.report)||!Array.isArray(r.assessments)||r.assessments.length>formalVerificationFindingLimit||new Set(r.assessments.map(a=>a.id)).size!==r.assessments.length||r.assessments.some(a=>!exactKeys(a,['id','decision','report','evidence'])||!text(a.id,findingIdLimit+'correctness:'.length)||!['confirmed','refuted','needs_evidence'].includes(a.decision)||!text(a.report)||!strings(a.evidence,20)||a.decision!=='needs_evidence'&&!a.evidence.length))throw new Error('formal_complete_batch_verification_required');return structuredClone(r);
}
export function sameFormalCandidate(a:FormalCandidate,b:FormalCandidate){return canonical(a)===canonical(b);}
export function formalDisagreements(fact:FormalVerification,impact:FormalVerification){
  return fact.assessments.filter(f=>f.decision!==impact.assessments.find(i=>i.id===f.id)?.decision).map(f=>f.id);
}
export function formalSynthesisNext(synthesis:FormalVerification,disagreements:string[],exchangeRounds:number){
  if(!Number.isSafeInteger(exchangeRounds)||exchangeRounds<0||exchangeRounds>3)throw new Error('formal_exchange_bound');
  if(disagreements.length&&exchangeRounds<3)return 'exchange_evidence' as const;
  if(disagreements.length||synthesis.assessments.some(a=>a.decision==='needs_evidence'))return 'needs_evidence' as const;
  return synthesis.assessments.some(a=>a.decision==='confirmed')?'authorized_fix' as const:'reviewer_refutation_conclusion' as const;
}
export const parseFormalReportText=(raw:string)=>JSON.parse(/^\s*\x60{3}(?:json)?\s*([\s\S]*?)\s*\x60{3}\s*$/.exec(raw)?.[1]??raw);
