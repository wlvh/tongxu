import test from 'node:test';
import assert from 'node:assert/strict';
import {dualReviewDecision,verifiedRepairBasis,verifiedRepairScope,dualFormalBatch,formalBatch,formalReviewNext,formalSynthesisNext,formalDisagreements,sameFormalCandidate,validateFormalReview,validateFormalVerification,type FormalReview} from '../../src/formal-review-contract.js';
const candidate={repository:'fixture/review',pr:7,H:'a'.repeat(40),B:'b'.repeat(40),target:'main',requirementsSha256:'c'.repeat(64)},input='d'.repeat(64);
const report=(extra:Partial<FormalReview>={}):FormalReview=>({candidateH:candidate.H,reviewedInputSha256:input,verdict:'PASS',report:'Explicit protocol fixture, no real review.',findings:[],coverageGaps:[],ownerQuestions:[],...extra});
for(const findings of [[],[{id:'P2',priority:2 as const,description:'Recorded optional concern',evidence:['fixture:caller']}]] )test('complete direct formal PASS ends without verification or repair: '+findings.length,()=>{
 const r=validateFormalReview(report({findings}),candidate.H,input);assert.equal(formalReviewNext(r).stage,'pass');assert.equal(formalReviewNext(r).newVerificationRequired,false);assert.throws(()=>formalBatch(candidate,r),/empty_batch/);
});
test('empty findings with missing coverage or Owner work cannot manufacture PASS or an empty verification batch',()=>{
 for(const extra of [{coverageGaps:['Need the actual upstream caller']},{ownerQuestions:['Choose the actual business requirement']}])assert.throws(()=>validateFormalReview(report(extra),candidate.H,input),/unresolved_work/);
 const pending=validateFormalReview(report({verdict:'REWORK_REQUIRED',coverageGaps:['Need source']}),candidate.H,input);assert.equal(formalReviewNext(pending).stage,'needs_evidence');assert.throws(()=>formalBatch(candidate,pending),/empty_batch/);
});
test('all P0/P1 enter one immutable batch and each independent verification must cover the exact whole batch',()=>{
 const r=report({verdict:'REWORK_REQUIRED',findings:[{id:'F1',priority:0,description:'First',evidence:['fixture:one']},{id:'F2',priority:1,description:'Second',evidence:['fixture:two']},{id:'P2',priority:2,description:'Optional',evidence:['fixture:three']}]});
 const batch=formalBatch(candidate,validateFormalReview(r,candidate.H,input));assert.deepEqual(batch.findings.map(f=>f.id),['F1','F2']);assert.equal(r.findings.length,3);
 const fact={candidateH:candidate.H,batchSha256:batch.sha256,report:'Fact counterevidence is not permission to skip impact.',assessments:batch.findings.map(f=>({id:f.id,decision:'refuted' as const,report:'Actual controlled fixture evidence',evidence:['fixture:probe']}))};
 assert.equal(validateFormalVerification(fact,batch).assessments.length,2);assert.throws(()=>validateFormalVerification({...fact,assessments:fact.assessments.slice(0,1)},batch),/complete_batch/);assert.throws(()=>validateFormalVerification({...fact,assessments:[fact.assessments[0],fact.assessments[0]]},batch),/complete_batch/);
 const impact={...fact,assessments:fact.assessments.map(a=>({...a,decision:'confirmed' as const}))};assert.deepEqual(formalDisagreements(fact,impact),['F1','F2']);assert.equal(formalSynthesisNext(fact,['F1','F2'],2),'exchange_evidence');assert.equal(formalSynthesisNext(fact,['F1','F2'],3),'needs_evidence');assert.equal(formalSynthesisNext(fact,[],0),'reviewer_refutation_conclusion');assert.equal(formalSynthesisNext(impact,[],0),'authorized_fix');assert.throws(()=>formalSynthesisNext(fact,[],4),/exchange_bound/);
});
test('a replacement pair must verify unresolved blockers from earlier sessions on this exact candidate',()=>{
 const original=report({verdict:'REWORK_REQUIRED',findings:[{id:'old',priority:1,description:'Previous objection',evidence:['sample.js']}]});
 const stage={key:'round-1/correctness-initial',candidate,materialSha256:input};
 const stages=[{stage,returned:{result:original}},
   {stage:{...stage,key:'round-1/impact-exchange'},returned:{result:{report:original}}},
   {stage:{...stage,key:'round-2/correctness-material-2'},returned:{result:original}}];
 const run=()=>dualReviewDecision({candidate,material:{sha256:input}},[report()],[report()],{round:3,stages});
 assert.deepEqual(run().batch?.findings.map(f=>f.id),['correctness:old','impact:old']);
 stage.materialSha256='e'.repeat(64);
 assert.throws(run,/formal_original_reviews_required/);
});
test('H, B, target and adopted requirements changes each invalidate the previous formal candidate',()=>{
 for(const change of [{H:'e'.repeat(40)},{B:'e'.repeat(40)},{target:'release'},{requirementsSha256:'f'.repeat(64)}])assert.equal(sameFormalCandidate(candidate,{...candidate,...change}),false);
 assert.equal(sameFormalCandidate(candidate,{...candidate}),true);
});

test('the whole paged batch with more than forty questions requires every original ID',()=>{
 const page=(letter:string)=>validateFormalReview(report({verdict:'REWORK_REQUIRED',
   findings:Array.from({length:15},(_,i)=>({id:letter+i,priority:1 as const,description:'Case '+letter+i,evidence:['input '+i]})),
   coverageGaps:['missing proof '+letter]}),candidate.H,input);
 const batch=dualFormalBatch(candidate,[page('A'),page('B')],[page('C')],true);
 assert.ok(batch);
 assert.equal(batch.findings.length,48);
 const assessments=batch.findings.map(f=>({id:f.id,decision:'confirmed',report:'Independent observation',evidence:['verified '+f.id]}));
 const value={candidateH:candidate.H,batchSha256:batch.sha256,report:'Every finding was checked',assessments};
 assert.equal(validateFormalVerification(value,batch).assessments.length,48);
 for(const changed of [assessments.slice(0,40),assessments.concat(assessments[0]!),
    [...assessments.slice(0,-1),assessments[0]!],[...assessments.slice(0,-1),{...assessments.at(-1),id:'other'}]])
    assert.throws(()=>validateFormalVerification({...value,assessments:changed},batch),/complete_batch/);
});

test('limited repair cannot select gaps, disagreement, unconfirmed work or an issue without its own evidence',()=>{
 const batch=dualFormalBatch(candidate,[report({verdict:'REWORK_REQUIRED',coverageGaps:['missing receipt'],
   findings:['yes','conditional','disputed','unproven','refuted'].map(id=>({id,priority:1,description:id,evidence:['test.mjs']}))})],[report()],true)!;
 const reply=(peer:boolean)=>validateFormalVerification({candidateH:candidate.H,batchSha256:batch.sha256,report:'individual assessment',
   assessments:batch.findings.map(({id})=>({id,report:'fixture basis',evidence:['sample.js'],
     decision:id.endsWith(':refuted')||peer&&id.endsWith(':disputed')?'refuted':id.endsWith(':unproven')?'needs_evidence':'confirmed'}))},batch);
 const basis=verifiedRepairBasis(batch,reply(false),reply(true));
 assert.deepEqual(basis.eligible,['correctness:yes','correctness:conditional']);
 assert.equal(basis.unresolved.length,3);
 const approved={id:'correctness:yes',independent:true,basis:'Unit behavior fixed by the fixture',evidence:['test.mjs']};
 const wait={id:'correctness:conditional',independent:false,basis:'Requires the missing receipt',evidence:[]};
 const scope={candidateH:candidate.H,batchSha256:batch.sha256,items:[approved,wait]};
 const bounded=verifiedRepairScope(basis,scope);
 assert.deepEqual(bounded.selected,[approved.id]);assert.equal(bounded.publication,false);
 assert.deepEqual(bounded.withheld,[...basis.unresolved,wait.id]);
 for(const id of [...basis.unresolved,'correctness:refuted','invented'])
   assert.throws(()=>verifiedRepairScope(basis,{...scope,items:[{...approved,id},wait]}),/formal_repair_scope_unverified/);
 for(const changed of [{candidateH:'1'.repeat(40)},{batchSha256:input},{items:[approved]},
     {items:[approved,approved]},{items:[{...approved,evidence:[]},wait]},{items:[{...approved,independent:null},wait]}])
   assert.throws(()=>verifiedRepairScope(basis,{...scope,...changed}),/formal_repair_scope_unverified/);
});

test('dual verification can answer every finding from two valid reports',()=>{
 const candidate={repository:'fixture/reception',pr:1,H:'a'.repeat(40),B:'b'.repeat(40),target:'main',requirementsSha256:'c'.repeat(64)};
 const inputSha256='d'.repeat(64);
 const report=(size:number)=>validateFormalReview({candidateH:candidate.H,reviewedInputSha256:inputSha256,verdict:'REWORK_REQUIRED',
  report:'Explicit protocol findings',findings:Array.from({length:size},(_,i)=>({id:String(i).padStart(128,'a'),priority:1,description:'Observed concern',evidence:['test.mjs']})),coverageGaps:[],ownerQuestions:[]},candidate.H,inputSha256);
 const a=report(11),b=report(10);
 const findings=[...a.findings.map(f=>({...f,id:'correctness:'+f.id})),...b.findings.map(f=>({...f,id:'impact:'+f.id}))];
 const batch=formalBatch(candidate,{...a,findings});
 const assessments=findings.map(f=>({id:f.id,decision:'confirmed',report:'Evidence checked',evidence:['test.mjs']}));
 const result={candidateH:candidate.H,batchSha256:batch.sha256,report:'Verified whole batch',assessments};
 assert.equal(validateFormalVerification(result,batch).assessments.length,21);
 assert.throws(()=>validateFormalVerification({...result,assessments:assessments.slice(0,20)},batch),/formal_complete_batch_verification_required/);
});

test('formal refutation identity reuses the original digest for reordered and repeated evidence',()=>{
 const H='a'.repeat(40),requirementsSha256='b'.repeat(64),candidate={repository:'fixture/reception',pr:1,H,B:'c'.repeat(40),target:'fixture',requirementsSha256};
 const pass={candidateH:H,reviewedInputSha256:requirementsSha256,verdict:'PASS' as const,report:'Original exchange',findings:[],coverageGaps:[],ownerQuestions:[]};
 const finding={id:'F1',priority:1 as const,description:'The same finding',evidence:['sample-1.txt','sample-0.txt','sample-0.txt']};
 const page={...pass,verdict:'REWORK_REQUIRED' as const,findings:[finding]};
 const earlier={...page,findings:[{...finding,evidence:['sample-0.txt','sample-1.txt']}]};
 const originalBatch=dualFormalBatch(candidate,[page,pass],[pass]);
 assert.deepEqual(dualFormalBatch(candidate,[earlier,page,pass],[pass]),originalBatch);
 assert.deepEqual(originalBatch?.findings,[{...finding,id:'correctness:F1'}]);
});
