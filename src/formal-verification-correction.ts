import {exactKeys} from './authority-contract.js';
import {canonical} from './comparison.js';
import {hash} from './snapshot.js';
import {parseFormalReportText,validateFormalVerification,validateFormalVerificationReport} from './formal-review-contract.js';

const invalid=():never=>{throw Error('formal_verification_correction_unverified');};

// Only the author can ratify a correction. The host may propose exactly
// one deleted character, with the original order and every other ID intact.
function proposal(originalInput:string,invalidFinal:string,attachment:Buffer){
 const original=JSON.parse(originalInput),task=original.taskAndEvidence,body=JSON.parse(attachment.toString());
 const batch=body.batch,ref=task?.originalInput;
 if(!batch||!Array.isArray(batch.findings)||!/^impact-0(?:-part-[2-4])?$/.test(task?.phase)||
    body.other!==null||ref?.sha256!==hash(attachment)||ref.bytes!==attachment.length||
    original.expectedResponse?.candidateH!==batch.candidate.H||original.expectedResponse?.batchSha256!==batch.sha256||
    hash(canonical({candidate:batch.candidate,reviewSha256:batch.reviewSha256,findings:batch.findings}))!==batch.sha256)
   return invalid();
 const report=validateFormalVerificationReport(parseFormalReportText(invalidFinal),batch.candidate.H,batch.sha256);
 const ids=batch.findings.map((f:{id:string})=>f.id) as string[];
 const mismatch=report.assessments.flatMap((a,i)=>a.id===ids[i]?[]:[i]);
 if(ids.length!==report.assessments.length||new Set(ids).size!==ids.length||mismatch.length!==1)return invalid();
 const index=mismatch[0]!,wrongId=report.assessments[index]!.id,exactId=ids[index]!;
 if(ids.includes(wrongId)||wrongId.length+1!==exactId.length||
    !Array.from(exactId).some((_,i)=>wrongId===exactId.slice(0,i)+exactId.slice(i+1)))return invalid();
 const correction={wrongId,exactId,invalidFinalSha256:hash(invalidFinal),position:index+1};
 return {original,batch,report,correction};
}

export function correctionInput(originalInput:string,invalidFinal:string,attachment:Buffer){
 const {original,correction}=proposal(originalInput,invalidFinal,attachment);
 return canonical({...original,taskAndEvidence:{...original.taskAndEvidence,
   phase:'confirm-verification-id-correction',originalInputSha256:hash(originalInput),correction,
   instructions:'Your previous response in this session ended normally, but one ID did not match. Review the indicated 1-based position against the originalInput attachment and your last complete response. Confirm ONLY if your assessment at wrongId was intended for exactId and you stand by the entire original report, all decisions, reasons and evidence with that single ID replaced. No other edits are allowed. If unsure or any other changes are necessary, decline. Do not repeat the investigation. For this confirmation only, reply with exactly the three fields in the new expectedResponse schema and briefly explain your decision.'},
   expectedResponse:{candidateH:original.expectedResponse.candidateH,batchSha256:original.expectedResponse.batchSha256,
     schema:{type:'object',required:['decision','position','report'],additionalProperties:false,
       properties:{decision:{type:'string',enum:['confirm_original_with_this_id_correction','cannot_confirm']},
         position:{type:'integer',enum:[correction.position]},report:{type:'string'}}}}});
}

export function checkCorrectionInput(originalInput:string,invalidFinal:string,attachment:Buffer,followupInput:string){
 if(correctionInput(originalInput,invalidFinal,attachment)!==followupInput)invalid();
}

export function correctedVerification(originalInput:string,invalidFinal:string,attachment:Buffer,followupInput:string,answer:string){
 checkCorrectionInput(originalInput,invalidFinal,attachment,followupInput);
 const {report,batch,correction}=proposal(originalInput,invalidFinal,attachment);
 const reply=parseFormalReportText(answer);
 if(!exactKeys(reply,['decision','position','report'])||reply.decision!=='confirm_original_with_this_id_correction'||
    reply.position!==correction.position||typeof reply.report!=='string'||!reply.report.trim())return invalid();
 // Only in the derived view. Both provider messages and their native
 // request/response bindings remain byte-for-byte intact in the receipt.
 report.assessments[correction.position-1]!.id=correction.exactId;
 return validateFormalVerification(report,batch);
}
