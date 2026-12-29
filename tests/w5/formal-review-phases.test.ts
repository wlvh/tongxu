import assert from 'node:assert/strict';
import test from 'node:test';
import {canonical} from '../../src/comparison.js';
import {hash} from '../../src/snapshot.js';
import {formalAcceptanceScope,reviewPageProtocol} from '../../src/formal-review-material.js';
import {dualReviewDecision,validateFormalReview,verifiedRepairBasis,type FormalReview} from '../../src/formal-review-contract.js';

const pages={diffs:[],sources:[]};
const candidate={repository:'fixture/project',pr:7,target:'main',H:'a'.repeat(40),B:'b'.repeat(40),requirementsSha256:hash('adopted')};
const input=hash('fixed material');
const later='Independent reception and deployment are pending. User acceptance is due at issue closure.';
const now='Missing evidence that the workbench accurately displays pending user acceptance.';
const pass:FormalReview={candidateH:candidate.H,reviewedInputSha256:input,verdict:'PASS',findings:[],ownerQuestions:[],
  coverageGaps:[],report:'Verified the current pending status. '+later};
const review=(fields:Partial<FormalReview>)=>validateFormalReview({...pass,...fields},candidate.H,input);

test('new PR reviews distinguish current proof from later receipts with and without pages',()=>{
  const scope=formalAcceptanceScope(true);
  assert.ok(scope.acceptanceScope);
  assert.match(scope.acceptanceScope,/Split mixed claims/);
  assert.match(scope.acceptanceScope,/coverageGaps/);
  assert.match(scope.acceptanceScope,/in report only/);
  assert.match(scope.acceptanceScope,/reception follows PR approval/);
  assert.match(scope.acceptanceScope,/daily activation/);
  assert.match(scope.acceptanceScope,/personal acceptance/);
  assert.deepEqual(reviewPageProtocol(undefined,undefined,false,true),scope);
  for(const batched of [true,false]){
    const protocol=reviewPageProtocol(pages,3,batched,true);
    assert.equal(protocol.acceptanceScope,scope.acceptanceScope);
    assert.ok('reviewEvidenceAccess' in protocol);
    assert.match(protocol.reviewEvidenceAccess,/current PR verdict as REWORK_REQUIRED/);
    assert.match(protocol.reviewEvidenceAccess,/Omission does not withdraw a request/);
  }
});

test('old inline, paged and attached review instructions retain the pre-change wire digest',()=>{
  assert.deepEqual(reviewPageProtocol(),{});
  assert.deepEqual(formalAcceptanceScope(),{});
  for(const [version,batched,digest] of [
    [undefined,false,'ecf1ac0064c4d5b2794b9b6f7082da8191973eb9cbf9a51807b794c26be25768'],
    [2,false,'0c56667ac0717e54888fba8cbad3b7938505d2f8ed3a996431ce0ca1a1b02fed'],
    [3,true,'6250d290767685aec7c7b7d833c7e90ad493f06ad992257d06cb6acbccaadb8c'],
  ] as const)assert.equal(hash(canonical(reviewPageProtocol(pages,version,batched))),digest);
});

test('later obligations stay readable while current, mixed and previously recorded gaps always block',()=>{
  const request={candidate,material:{reviewPages:pages},verifyReviewCoverage:true as const,stagedAcceptance:true as const};
  const complete=review({});
  assert.ok(complete.report.includes(later));
  assert.equal(dualReviewDecision(request,[complete],[complete]).batch,null);
  for(const gap of [now,now+' '+later,later]){
    const open=review({verdict:'REWORK_REQUIRED',coverageGaps:[gap]});
    assert.throws(()=>review({coverageGaps:[gap]}),/formal_pass_has_unresolved_work/);
    const {batch}=dualReviewDecision(request,[open,complete],[complete]);
    assert.ok(batch);
    assert.deepEqual(batch.findings.map(f=>f.description),[gap]);
    const confirmed={candidateH:candidate.H,batchSha256:batch.sha256,report:gap,
      assessments:[{id:batch.findings[0]!.id,decision:'confirmed' as const,report:gap,evidence:['original review']}]};
    const basis=verifiedRepairBasis(batch,confirmed,confirmed);
    assert.deepEqual(basis.eligible,[]);
    assert.deepEqual(basis.unresolved,['coverage:'+hash(gap)]);
    assert.equal(dualReviewDecision({candidate,material:{}},[open,complete],[complete]).hold,'needs_evidence');
  }
  const owner=review({verdict:'OWNER_DECISION_REQUIRED',ownerQuestions:['Change the supported user workflow?']});
  assert.equal(dualReviewDecision(request,[owner,complete],[complete]).hold,'owner_decision');
  assert.throws(()=>review({report:''}),/formal_review_binding_or_report_invalid/);
});
