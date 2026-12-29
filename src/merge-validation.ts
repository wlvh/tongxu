import { QueueStore } from './queue-store.js';
import { canonical } from './comparison.js';
import { hash } from './snapshot.js';
import { reconcileReception } from './receiver.js';
import {checkFormalReception} from './formal-delivery.js';
import type {FormalCompositionReference} from './formal-composition-delivery.js';
import {basename} from 'node:path';

type Row=Record<string,any>;
export type ActualMergeValidation={referenceSha256:string;executionKind:'fixture'|'external';proof:Buffer;observedAt:string;proofSha256:string;
  store:string;operation:string;assertCurrent:(q:QueueStore)=>void};
const validations=new WeakSet<object>();
export type ActualMergeRelease={store:string;operation:string;base:string;tree:string;report:string;validationSha256:string;
  executionKind:'fixture'|'external';reference:string;recordedProof:string;originalIdentity:string};

/** Ignore clock measurements emitted by the two built-in Node test reporters.
 * Keep result lines, diagnostics, summaries, and arbitrary command output. */
function verificationStdout(tool:Row,read:(sha256:string)=>Buffer){
  const sha256=tool.stdout?.sha256??null;
  const inlineTest=Array.isArray(tool.argv)&&tool.argv[1]==='-e'&&typeof tool.argv[2]==='string'&&
    /\brequire\(\s*(['"])node:test\1\s*\)/.test(tool.argv[2]);
  if(!sha256||tool.status!=='completed'||tool.exitCode!==0||!Array.isArray(tool.argv)||
     typeof tool.argv[0]!=='string'||basename(tool.argv[0])!=='node'||!tool.argv.includes('--test')&&!inlineTest)
    return sha256;
  const raw=read(sha256);
  if(hash(raw)!==sha256)throw new Error('actual_version_test_binding_mismatch');
  const text=raw.toString('utf8');
  if(!Buffer.from(text).equals(raw))return sha256;
  if(/^TAP version 13\r?\n/.test(text)&&/^(?:1\.\.[0-9]+)\r?$/m.test(text)&&
     /\n# duration_ms [0-9]+(?:\.[0-9]+)?\r?\n$/.test(text))
    return hash(text
      .replace(/(^([ \t]*)(?:ok|not ok) [0-9]+[^\r\n]*\r?\n\2  ---\r?\n\2  duration_ms: )[0-9]+(?:\.[0-9]+)?(?=\r?$)/gm,'$1<elapsed>')
      .replace(/(\n# duration_ms )[0-9]+(?:\.[0-9]+)?(?=\r?\n$)/,'$1<elapsed>'));
  const summary=/\nℹ tests ([0-9]+)\r?\nℹ suites ([0-9]+)\r?\nℹ pass ([0-9]+)\r?\nℹ fail 0\r?\nℹ cancelled [0-9]+\r?\nℹ skipped [0-9]+\r?\nℹ todo [0-9]+\r?\nℹ duration_ms [0-9]+(?:\.[0-9]+)?\r?\n$/.exec(text);
  if(summary){
    // Inline programs share stdout with the reporter. An extra checkmark
    // could be a business value; retain the entire stream on ambiguity.
    const results=text.match(/^[ \t]*[✔﹣▶] [^\r\n]* \([0-9]+(?:\.[0-9]+)?ms\)(?=\r?$)/gm)??[];
    if(results.length!==Number(summary[1])+Number(summary[2])||
       results.filter(line=>line.trimStart().startsWith('✔')).length!==Number(summary[3])+Number(summary[2]))return sha256;
    return hash(text
      .replace(/(^[ \t]*[✔﹣▶] [^\r\n]*) \([0-9]+(?:\.[0-9]+)?ms\)(?=\r?$)/gm,'$1 (<elapsed>)')
      .replace(/(\nℹ duration_ms )[0-9]+(?:\.[0-9]+)?(?=\r?\n$)/,'$1<elapsed>'));
  }
  return sha256;
}

/** A matching tree can reuse the original comparison only while its actual
 * verification definition, runtime and declared results still match. The W2
 * reader validates stream originals separately from this comparison. */
export function mergeVerificationIdentity(report:Row,read:(sha256:string)=>Buffer){
  const stages=report.stages as Row[],docker=report.schemaVersion===2&&stages.every(stage=>stage.tools.length&&stage.tools.every((tool:Row)=>tool.sandbox));
  const runtime=docker?Object.fromEntries(Object.entries(report.toolVersions??{}).filter(([key])=>key.startsWith('runner_'))):report.toolVersions;
  const outcomes=stages.map(stage=>({index:stage.index,status:stage.status,comparisons:stage.comparisons,
    tools:stage.tools.map((tool:Row)=>{
      const connection=tool.sandbox&&JSON.parse(read(tool.sandbox.sha256).toString()).connection;
      return {id:tool.id,argv:tool.argv,status:tool.status,exit:tool.exitCode,
        stdoutSha256:verificationStdout(tool,read),stderrSha256:tool.stderr?.sha256??null,
        ...(tool.sampleSet?{samples:tool.sampleSet}:{}),
        environment:connection&&{image:connection.imageId??connection.config.image,engine:connection.engineId,
          server:connection.serverVersion,config:connection.config,client:connection.clientSha256,
          user:[connection.uid,connection.gid],imageEnvironment:connection.imageEnv}};
    })}));
  return hash(canonical({plan:report.planHash,dependencies:report.dependencyHash,runtime,
    comparisonComplete:report.comparisonComplete,stages:outcomes}));
}

function acceptedActualMerge(q:QueueStore,operation:string,reference:Buffer,kind:'fixture'|'external'){
  const text=reference.toString(),referenceSha256=hash(reference),expected=JSON.parse(text),b=expected.binding,actual=expected.actual;
  if(expected.kind!=='tongxu-actual-merge-validation'||operation===expected.operation||actual.reason!=='actual_version_requires_own_validation'||actual.target!==b.targetRef)
    throw new Error('separate_actual_version_validation_required');
  const state=q.receiverState(operation),e=q.receiverEvidence(operation),r=state.receiver,j=r?.judgment;
  if(state.status!=='complete'||r?.phase!=='returned'||j?.verdict!=='ACCEPT_WITHIN_SCOPE'||j.findings.some((x:Row)=>x.priority<2)||
     !state.result.evidenceComplete||state.result.receiver?.currentMaterialMatches!==true||r.bindingHash!==j.bindingHash||
     (kind==='fixture')!==(r.executionKind==='fixture'))throw new Error('actual_version_accepted_independent_result_required');
  const c=e.manifest.candidate;
  if(e.packet!==state.currentPacket||c.repository!==b.repository||c.pr!==b.pr||c.H!==actual.actualHead||c.B!==actual.actualBase||
     c.targetRef!==actual.target||e.report.stages.at(-1)?.tree!==actual.actualTree||e.report.status!=='complete'||
     e.report.executionComplete!==true||e.report.observedSampleFailures!==0)throw new Error('actual_version_test_binding_mismatch');
  if(e.context.scope.id!==b.scope.id||e.context.scope.version!==b.scope.version||
     e.context.arrangement.id!==b.arrangement.id||e.context.arrangement.version!==b.arrangement.version)throw new Error('actual_version_scope_mismatch');
  const input=JSON.parse(state.input.toString()),checkedAt=Date.parse(expected.readback.checkedAt);
  if(!input.data.material.some((m:Row)=>m.sha256===referenceSha256&&m.text===text)||
     Date.parse(r.registeredAt)<checkedAt||Date.parse(e.report.startedAt)<checkedAt)throw new Error('actual_version_original_readback_not_consumed');
  const captures=new Map<string,Row>();
  for(const {originals:{sandbox,stdout}} of e.outputs)
    for(const source of [sandbox,stdout])if(source)captures.set(source.sha256,source);
  const verificationIdentity=mergeVerificationIdentity(e.report,sha=>{
    const source=captures.get(sha);
    if(!source||!['utf8','base64'].includes(source.encoding))throw new Error('actual_version_test_binding_mismatch');
    const bytes=Buffer.from(source.text,source.encoding);
    if(hash(bytes)!==sha)throw new Error('actual_version_test_binding_mismatch');
    return bytes;
  });
  const plan=JSON.parse(state.plan.toString()),originals={kind:'independent_actual_merge_validation',store:q.directory,operation,
    referenceSha256,executionKind:kind,candidate:c,actualTree:actual.actualTree,judgment:j,receiverBindingHash:r.bindingHash,input,receiverBlobs:r.blobs,verification:e.report};
  return {e,r,plan,actual,originals,verificationIdentity};
}

async function actualMergeFormal(q:QueueStore,read:ReturnType<typeof acceptedActualMerge>){
  const {plan,e,r,actual,originals}=read;
  if(r.formalComposition?.kind!=='actual-merge-review')return {formal:undefined,assertCurrent:(_locked:QueueStore)=>{}};
  const current=await checkFormalReception(q,plan.item,e.packet,r.executionKind,plan.objects);
  if(!current||!('composition' in current)||current.composition.kind!=='actual-merge-review'||
     current.composition.actualMerge.referenceSha256!==originals.referenceSha256||current.composition.actualMerge.commit!==actual.mergeCommit||
     canonical(r.formalComposition)!==canonical(current.composition))throw new Error('actual_merge_formal_review_required');
  const formal:FormalCompositionReference=current.composition;
  return {formal,assertCurrent:(locked:QueueStore)=>{
    const review=locked.formalReceptionReview(plan.item,e.packet,r.executionKind);
    if(!review||!('composition' in review)||canonical(review.composition)!==canonical(formal))
      throw new Error('actual_merge_formal_review_required');
    current.assertCurrent();
  }};
}

function assertSameAcceptedActualMerge(locked:QueueStore,operation:string,reference:Buffer,kind:'fixture'|'external',read:ReturnType<typeof acceptedActualMerge>){
  const current=acceptedActualMerge(locked,operation,reference,kind);
  if(current.e.packet!==read.e.packet||current.e.fingerprint!==read.e.fingerprint||canonical(current.r)!==canonical(read.r)||
     canonical(current.originals)!==canonical(read.originals)||current.verificationIdentity!==read.verificationIdentity)
    throw new Error('actual_version_test_binding_mismatch');
}

/** Consume an independently completed receiver and its two sets of originals
 * under the settlement locks. */
export async function inspectActualMergeValidation(store:string,operation:string,reference:Buffer,kind:'fixture'|'external'):Promise<ActualMergeValidation>{
  const expected=JSON.parse(reference.toString());
  if(operation===expected.operation)throw new Error('separate_actual_version_validation_required');
  await reconcileReception(store,operation);
  const q=await QueueStore.open(store);
  try{
    const read=acceptedActualMerge(q,operation,reference,kind),review=await actualMergeFormal(q,read);
    const proof=Buffer.from(canonical({...read.originals,verificationIdentity:read.verificationIdentity,...(review.formal?{formal:review.formal}:{})}));
    const assertCurrent=(locked:QueueStore)=>{
      assertSameAcceptedActualMerge(locked,operation,reference,kind,read);
      review.assertCurrent(locked);
    };
    const value=Object.freeze({referenceSha256:read.originals.referenceSha256,executionKind:kind,proof,proofSha256:hash(proof),
      observedAt:new Date().toISOString(),store:q.directory,operation,assertCurrent});
    validations.add(value);return value;
  }finally{q.close();}
}

/** Re-read the archived independent acceptance with today's equivalence check.
 * Older receipts retain their original digest and cannot certify changed inputs. */
export async function inspectActualMergeRelease(release:ActualMergeRelease){
  const kind=release.executionKind,reference=Buffer.from(release.reference),q=await QueueStore.open(release.store);
  try{
    const read=acceptedActualMerge(q,release.operation,reference,kind),review=await actualMergeFormal(q,read);
    const {verificationIdentity:_historical,...saved}=JSON.parse(release.recordedProof);
    const equivalent=read.actual.actualTree===JSON.parse(release.reference).binding.T&&read.verificationIdentity===release.originalIdentity;
    if(canonical(saved)!==canonical({...read.originals,...(review.formal?{formal:review.formal}:{})})||
       release.base!==read.actual.actualBase||release.tree!==read.actual.actualTree||release.report!==read.e.report.id||!equivalent&&!review.formal)
      throw new Error('actual_merge_release_validation_required');
    return {equivalent,formal:review.formal,assertCurrent:(locked:QueueStore)=>{
      assertSameAcceptedActualMerge(locked,release.operation,reference,kind,read);
      review.assertCurrent(locked);
    }};
  }finally{q.close();}
}
export function requireActualMergeValidation(v:ActualMergeValidation,reference:Buffer,kind:'fixture'|'external'){
  if(!validations.has(v)||v.referenceSha256!==hash(reference)||v.executionKind!==kind||hash(v.proof)!==v.proofSha256||Date.now()-Date.parse(v.observedAt)>60000)throw new Error('actual_independent_merge_validation_required');
  const proof=JSON.parse(v.proof.toString());
  if(proof.referenceSha256!==v.referenceSha256||proof.executionKind!==kind||proof.store!==v.store||proof.operation!==v.operation)
    throw new Error('actual_merge_validation_proof_changed');
  return proof;
}
