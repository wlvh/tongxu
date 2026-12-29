import test from 'node:test';
import assert from 'node:assert/strict';
import {formalBatch,verifiedRepairBasis,type BatchAssessment,type FormalVerification} from '../../src/formal-review-contract.js';
import {moreVerification,replayVerification,verificationRound,type VerificationPair} from '../../src/formal-verification.js';

const candidate={repository:'fixture/review',pr:7,H:'a'.repeat(40),B:'b'.repeat(40),target:'main',requirementsSha256:'c'.repeat(64)};
const findings=(code:number,gaps=0)=>formalBatch(candidate,{
  candidateH:candidate.H,reviewedInputSha256:'d'.repeat(64),verdict:'REWORK_REQUIRED',report:'Fixture reports',coverageGaps:[],ownerQuestions:[],
  findings:Array.from({length:code+gaps},(_,i)=>({id:i<code?'correctness:F'+i:'coverage:G'+(i-code),
    priority:1,description:'Check '+i,evidence:['file-'+i]}))
});
const judgment=(id:string,decision:BatchAssessment['decision']='confirmed',source='original'):BatchAssessment=>
  ({id,decision,evidence:[source],report:'Fixture observed '+id+' at '+source});
type Round=ReturnType<typeof verificationRound>;
type Decision=(id:string)=>BatchAssessment;
const replies=(plan:Round,decide:Decision):FormalVerification[]=>plan.requests.map(({batch})=>({
  candidateH:candidate.H,batchSha256:batch.sha256,report:'Fixture checked the requested evidence',
  assessments:batch.findings.map(f=>decide(f.id))
}));
const completed=(plan:Round,fact:FormalVerification[],impact:FormalVerification[]):VerificationPair=>({
  round:plan.round,fact:plan.complete('fact',fact),impact:plan.complete('impact',impact)
});

test('focused verification keeps every original, transfers both independent reports and rechecks only unresolved IDs',()=>{
  const batch=findings(36,18),initial=verificationRound(batch,true);
  const left=replies(initial,id=>judgment(id,id==='correctness:F35'||/^coverage:G(1[1-7])$/.test(id)?'refuted':'confirmed'));
  const right=replies(initial,id=>judgment(id,/^coverage:G(1[5-7])$/.test(id)?'refuted':'confirmed'));
  assert.deepEqual(initial.requests.map(p=>p.batch.findings.length),[40,14]);
  for(const part of initial.requests)assert.deepEqual(part.context('fact'),{other:null});
  const original=completed(initial,left,right),first=verificationRound(batch,true,original);
  assert.deepEqual(first.requests.map(p=>p.batch.findings.length),[5,11]);
  for(const [i,part] of first.requests.entries()){
    assert.deepEqual(part.context('fact').other,right[i]);
    assert.deepEqual(part.context('impact').other,left[i]);
    assert.notEqual(part.batch.sha256,initial.requests[i]!.batch.sha256);
  }
  const a=replies(first,id=>judgment(id,'confirmed','exchange'));
  const b=replies(first,id=>judgment(id,'confirmed','exchange'));
  const agreed=completed(first,a,b);
  assert.equal(moreVerification(agreed),false);
  const basis=verifiedRepairBasis(batch,agreed.fact.full,agreed.impact.full);
  assert.equal(basis.eligible.length,36);assert.equal(basis.unresolved.length,15);
  assert.deepEqual(agreed.fact.full.assessments[0],left[0]!.assessments[0]);
  const all:Record<string,FormalVerification>={};
  for(const [n,lane] of [[0,left],[1,a]] as const)for(const [index,value] of lane.entries())all['fact-'+n+(index?'-part-2':'')]=value;
  for(const [n,lane] of [[0,right],[1,b]] as const)for(const [index,value] of lane.entries())all['impact-'+n+(index?'-part-2':'')]=value;
  const read=()=>replayVerification(batch,true,1,name=>all[name]);
  const cold=read();
  assert.deepEqual(cold.fact,agreed.fact.full);assert.deepEqual(cold.peer,agreed.impact.full);assert.equal(cold.lastKey,'impact-1-part-2');
  left[0]!.assessments[0]!.evidence=['modified'];
  assert.throws(read,/complete_batch/);
  left[0]!.assessments[0]!.evidence=['original'];
  delete all['impact-0-part-2'];assert.throws(read,/complete_batch/);
});

test('an agreed batch needs an actual two-way exchange; a new counterexample reopens a carried decision',()=>{
  const batch=findings(2),initial=verificationRound(batch,true),base=replies(initial,id=>judgment(id));
  const previous=completed(initial,base,base),first=verificationRound(batch,true,previous);
  assert.ok(moreVerification(previous));
  assert.equal(first.requests.length,1);assert.deepEqual(first.requests[0]!.batch.findings,[]);
  assert.deepEqual(first.requests[0]!.context('impact').other,base[0]);
  const ack=replies(first,id=>judgment(id));
  assert.throws(()=>first.complete('impact',[]),/complete_batch/);
  assert.throws(()=>first.complete('impact',base),/complete_batch/);
  assert.throws(()=>replayVerification(batch,true,0,()=>base[0]),/complete_batch/);
  const same=completed(first,ack,ack);
  assert.equal(same.fact.full.assessments.length,2);
  assert.equal(verifiedRepairBasis(batch,same.fact.full,same.impact.full).eligible.length,2);
  for(const bad of [judgment('unknown','confirmed','new'),judgment('correctness:F0','refuted'),
    judgment('correctness:F0','needs_evidence',' original '),judgment('correctness:F0','confirmed')])
    assert.throws(()=>first.complete('impact',[{...ack[0],assessments:[bad]}]),/complete_batch/);
  const update={...ack[0]!,assessments:[judgment('correctness:F0','refuted','counterexample')]};
  const open=completed(first,ack,[update]);
  assert.ok(moreVerification(open));
  assert.equal(verifiedRepairBasis(batch,open.fact.full,open.impact.full).eligible.length,1);
  const second=verificationRound(batch,true,open);
  assert.deepEqual(second.requests[0]!.batch.findings.map(f=>f.id),['correctness:F0']);
  assert.deepEqual(second.requests[0]!.context('fact').other,update);
  assert.throws(()=>second.complete('fact',[{...update,batchSha256:second.requests[0]!.batch.sha256,assessments:[]}]),/complete_batch/);
  const resolved=replies(second,id=>judgment(id,'refuted','verified counterexample'));
  assert.equal(moreVerification(completed(second,resolved,resolved)),false);
});

test('later exchanges skip resolved pages but new evidence can return an ID to its original page',()=>{
  const batch=findings(41),initial=verificationRound(batch,true);
  const fact=replies(initial,id=>judgment(id,id==='correctness:F40'?'needs_evidence':'confirmed'));
  const peer=replies(initial,id=>judgment(id));
  const first=verificationRound(batch,true,completed(initial,fact,peer));
  const left=replies(first,id=>judgment(id,'needs_evidence')),right=replies(first,id=>judgment(id));
  const stronger=judgment('correctness:F1','confirmed','test previously unexecuted now failed');
  left[0]!.assessments.push(stronger);
  const second=verificationRound(batch,true,completed(first,left,right));
  assert.deepEqual(second.requests.map(p=>[p.index,p.suffix]),[[1,'']]);
  const more=second.requests[0]!.context('impact');
  assert.ok('additionalPeerAssessments' in more);
  assert.deepEqual(more.additionalPeerAssessments,[stronger]);
  const late=replies(second,id=>judgment(id));
  const newProof=judgment('correctness:F0','refuted','new counterexample');
  late[0]!.assessments.push(newProof);
  const pair=completed(second,late,replies(second,id=>judgment(id)));
  const third=verificationRound(batch,true,pair);
  assert.deepEqual(third.requests.map(p=>[p.index,p.suffix]),[[0,'']]);
  const incoming=third.requests[0]!.context('impact');
  assert.ok('additionalPeerAssessments' in incoming);
  assert.deepEqual(incoming.additionalPeerAssessments,[late[0]!.assessments[0],newProof]);
  const end=completed(third,replies(third,id=>judgment(id,'refuted')),replies(third,id=>judgment(id)));
  assert.equal(moreVerification(end),false);
  assert.deepEqual(verifiedRepairBasis(batch,end.fact.full,end.impact.full).unresolved,['correctness:F0']);
  assert.throws(()=>verificationRound(batch,true,end),/complete_batch/);
});

test('old frozen contracts still verify every original on every exchange, with or without splitting',()=>{
  const batch=findings(52);
  for(const digest of [undefined,batch.sha256]){
    const initial=verificationRound(batch,false,undefined,digest),answer=replies(initial,id=>judgment(id));
    const next=verificationRound(batch,false,completed(initial,answer,answer),digest);
    assert.deepEqual(next.requests.map(p=>p.batch),initial.requests.map(p=>p.batch));
    assert.deepEqual(next.requests.map(p=>p.batch.findings.length),digest?[52]:[40,12]);
    for(const [i,p] of next.requests.entries())assert.deepEqual(p.context('fact'),{other:answer[i]});
    const read=(name:string)=>answer[name.endsWith('-part-2')?1:0];
    assert.deepEqual(replayVerification(batch,false,1,read).fact,initial.complete('fact',answer).full);
    assert.throws(()=>replayVerification(batch,true,1,read),/complete_batch/);
    const dissent=replies(initial,id=>judgment(id,id==='correctness:F0'?'refuted':'confirmed'));
    const cold=replayVerification(batch,false,3,(name,peer)=>
      (peer?dissent:answer)[name.endsWith('-part-2')?1:0]);
    assert.equal(cold.lastKey,digest?'impact-3':'impact-3-part-2');
    assert.deepEqual(cold.fact,initial.complete('fact',answer).full);
    assert.deepEqual(verifiedRepairBasis(batch,cold.fact,cold.peer).unresolved,['correctness:F0']);
  }
});

test('a required answer that closes its page still delivers new evidence to the other seat',()=>{
  const batch=findings(41),initial=verificationRound(batch,true);
  const left=replies(initial,id=>judgment(id,['correctness:F0','correctness:F40'].includes(id)?'needs_evidence':'refuted'));
  const right=replies(initial,id=>judgment(id,'refuted'));
  const first=verificationRound(batch,true,completed(initial,left,right));
  const a=replies(first,id=>id==='correctness:F0'?judgment(id,'refuted','fresh check A'):judgment(id,'needs_evidence'));
  const b=replies(first,id=>judgment(id,'refuted'));
  const second=verificationRound(batch,true,completed(first,a,b));
  assert.deepEqual(second.requests.map(r=>r.index),[1]);
  const peer=second.requests[0]!.context('impact');
  assert.ok('additionalPeerAssessments' in peer);
  assert.deepEqual(peer.additionalPeerAssessments,a[0]!.assessments);
  assert.deepEqual(second.requests[0]!.batch.findings.map(f=>f.id),['correctness:F40']);
});

test('a citation from any earlier round or either seat cannot reopen a settled ID as new evidence',()=>{
  const batch=findings(2),initial=verificationRound(batch,true);
  const first=verificationRound(batch,true,completed(initial,
    replies(initial,id=>judgment(id,id.endsWith('1')?'needs_evidence':'confirmed','source A')),
    replies(initial,id=>judgment(id,'confirmed','source B'))));
  const update=(proof:string)=>{
    const answer=replies(first,id=>judgment(id,'needs_evidence'));
    answer[0]!.assessments.push(judgment('correctness:F0','confirmed',proof));
    return answer;
  };
  const second=verificationRound(batch,true,completed(first,update('C'),update('D')));
  for(const evidence of ['source  A',' source B ','C','D','genuine new evidence']){
    const reply=replies(second,id=>judgment(id,'refuted'));
    reply[0]!.assessments.push(judgment('correctness:F0','refuted',evidence));
    const check=()=>second.complete('fact',reply);
    if(evidence==='genuine new evidence')assert.doesNotThrow(check);
    else assert.throws(check,/complete_batch/);
  }
});

test('agreed gaps still block and both protocol readers reject a duplicate supplement or a recycled citation',async()=>{
 const {validateVerificationPart}=await import('../../src/formal-verification.js');
 const batch=findings(43,2),initial=verificationRound(batch,true,undefined,undefined,true);
 const decide=(id:string)=>judgment(id);
 const second=(id:string)=>['correctness:F2','correctness:F41'].includes(id)?judgment(id,'refuted'):decide(id);
 const pair=completed(initial,replies(initial,decide),replies(initial,second));
 const plan=verificationRound(batch,true,pair,undefined,true);
 assert.deepEqual(plan.requests.map(r=>r.batch.findings.length),[1,1]);
 for(const lane of ['fact','impact'] as const){
  const [p,q]=plan.requests,[a,b]=replies(plan,decide);
  const gap='coverage:G0';
  a!.assessments.push(judgment(gap,'refuted',' original '));
  const test=(page:typeof p,value:FormalVerification,prior:FormalVerification[])=>{
    const wire=page!.context(lane,prior);
    assert.ok("verificationFocus" in wire);
    for(const check of [()=>page!.validate(lane,value,prior),
      ()=>validateVerificationPart(value,page!.batch,wire.verificationFocus)])
      assert.throws(check,/formal_complete_batch_verification_required/);
  };
  test(p,a!,[]);
  a!.assessments.pop();a!.assessments.push(judgment(gap,'refuted','new measured result'));
  p!.validate(lane,a!,[]);
  b!.assessments.push(judgment(gap,'refuted','another new result'));
  test(q,b!,[a!]);assert.throws(()=>plan.complete(lane,[a!,b!]));
  b!.assessments.pop();
  const full=plan.complete(lane,[a!,b!]).full;
  assert.equal(full.assessments.find(x=>x.id===gap)?.decision,'refuted');
  assert.deepEqual(verifiedRepairBasis(batch,full,full).unresolved,['coverage:G1']);
 }
 const agreed=completed(initial,replies(initial,decide),replies(initial,decide));
 const exchange=verificationRound(batch,true,agreed,undefined,true);
 assert.equal(exchange.requests.length,2);
 assert.ok(exchange.requests.every(p=>p.context('impact').other&&p.context('fact').other&&!p.batch.findings.length));
 const final=completed(exchange,replies(exchange,decide),replies(exchange,decide));
 assert.equal(moreVerification(final,true),false);
 assert.equal(verifiedRepairBasis(batch,final.fact.full,final.impact.full).unresolved.length,2);
});
