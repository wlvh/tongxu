import test from 'node:test';
import assert from 'node:assert/strict';
import {hash} from '../../src/snapshot.js';
import {canonical} from '../../src/comparison.js';
import {correctionInput,correctedVerification} from '../../src/formal-verification-correction.js';

function example(){
 const H='5'.repeat(40),ids=['impact:review-1','impact:original-ab34','impact:review-3'];
 const fields={candidate:{H},reviewSha256:'c'.repeat(64),findings:ids.map(id=>({id}))};
 const batch={...fields,sha256:hash(canonical(fields))};
 const attachment=Buffer.from(canonical({batch,other:null}));
 const input=canonical({expectedResponse:{candidateH:H,batchSha256:batch.sha256},
   taskAndEvidence:{phase:'impact-0-part-2',originalInput:{bytes:attachment.length,sha256:hash(attachment)}}});
 const original={candidateH:H,batchSha256:batch.sha256,report:'Prior independent review',assessments:ids.map((id,i)=>({
   id:i===1?'impact:original-a34':id,decision:i?'refuted':'confirmed',report:'review '+i,evidence:['src/example.ts#'+(i+1)]}))};
 const answer={decision:'confirm_original_with_this_id_correction',position:2,report:'The second assessment is for original-ab34.'};
 return {attachment,input,original,ids,answer};
}
test('only the original author confirmation permits a single exact verification ID substitution',()=>{
 const {attachment,input,original,ids,answer}=example(),prior=canonical(original);
 const wire=correctionInput(input,prior,attachment);
 const result=correctedVerification(input,prior,attachment,wire,canonical(answer));
 assert.deepEqual(result,{...original,assessments:original.assessments.map((a,i)=>({...a,id:ids[i]}))});
 assert.equal(canonical(original),prior);
 for(const reply of [{...answer,decision:'cannot_confirm'},{...answer,position:3},{...answer,extra:true},{...answer,report:''},original])
   assert.throws(()=>correctedVerification(input,prior,attachment,wire,canonical(reply)));
 for(const data of [prior+' ',canonical({...original,report:'modified'})])
   assert.throws(()=>correctedVerification(input,data,attachment,wire,canonical(answer)));
 assert.throws(()=>correctedVerification(input,prior,attachment,wire+' ',canonical(answer)));
 assert.throws(()=>correctedVerification(input,prior,Buffer.from('[]'),wire,canonical(answer)));
});
test('no correction prompt for an already valid batch, multiple changes, wrong scope or alternate decision',()=>{
 const {attachment,input,original,ids}=example(),[a,b,c]=original.assessments;
 for(const assessments of [[a,{...b,id:ids[1]},c],[b,a,c],[a,b],[a,b,{...c,id:'impact:review-'}],
   [a,{...b,id:ids[0]},c],[a,{...b,id:'impact:original-Z34'},c],[a,{...b,decision:'approved'},c]]){
   assert.throws(()=>correctionInput(input,canonical({...original,assessments}),attachment));
 }
 assert.throws(()=>correctionInput(input.replace('impact-0','impact-1'),canonical(original),attachment));
 assert.throws(()=>correctionInput(input,canonical({...original,candidateH:'6'.repeat(40)}),attachment));
});
