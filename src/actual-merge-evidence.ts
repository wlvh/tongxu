import {canonical} from './comparison.js';
import {shaPattern,type Candidate} from './contract.js';
import type {Composition} from './composition.js';
import {assertGitTreeParents} from './composition-git.js';
import {mergeBindingHash,parseMergeBinding} from './merge-contract.js';
import type {QueueContext} from './queue-evidence.js';
import {hash} from './snapshot.js';

export type ActualMergePacket={referenceSha256:string;objects:string;mergeObjects:string};
export type ActualMergeReviewBasis={referenceSha256:string;commit:string;previousBase:string;scopeBodySha256:string};

/** The original merge readback and a new W2 result must independently name
 * the same tree on the actual first parent. */
export function actualMergeSubject(reference:Buffer,candidate:Candidate,context:QueueContext,manifestSha256:string,
  report:Record<string,any>,objects:string){
  const value=JSON.parse(reference.toString()),binding=parseMergeBinding(value.binding),actual=value.actual;
  const stage=report.stages.at(-1),{actualBase,actualHead,actualTree,mergeCommit}=actual??{};
  if(value.kind!=='tongxu-actual-merge-validation'||value.operation!==binding.operation||
     value.bindingSha256!==mergeBindingHash(binding)||value.readback?.bindingSha256!==value.bindingSha256||
     canonical(value.readback?.result)!==canonical(actual)||
     actual?.reason!=='actual_version_requires_own_validation'||actualHead!==binding.H||actual.target!==binding.targetRef||
     ![actualBase,actualHead,actualTree,mergeCommit].every(sha=>typeof sha==='string'&&shaPattern.test(sha))||
     candidate.repository!==binding.repository||candidate.pr!==binding.pr||candidate.H!==actualHead||
     candidate.B!==actualBase||candidate.targetRef!==actual.target||
     context.scope.id!==binding.scope.id||context.scope.version!==binding.scope.version||
     context.arrangement.id!==binding.arrangement.id||context.arrangement.version!==binding.arrangement.version||
     report.schemaVersion!==2||report.status!=='complete'||report.executionComplete!==true||report.observedSampleFailures!==0||
     !Number.isFinite(Date.parse(value.readback?.checkedAt))||Date.parse(report.startedAt)<Date.parse(value.readback.checkedAt)||
     report.inputs.length!==1||report.inputs[0].manifestHash!==manifestSha256||canonical(report.inputs[0].candidate)!==canonical(candidate)||
     stage.tree!==actualTree||!shaPattern.test(stage.head)||!stage.tools.length||stage.tools.some((tool:Record<string,any>)=>!tool.sandbox))
    throw new Error('actual_version_test_binding_mismatch');
  assertGitTreeParents(objects,mergeCommit,actualTree,[actualBase,actualHead]);
  const actualMerge:ActualMergeReviewBasis={referenceSha256:hash(reference),commit:mergeCommit,previousBase:binding.B,
    scopeBodySha256:binding.scope.bodySha256};
  const subject:Composition['subject']={kind:'actual-merged-verification',repository:candidate.repository,B:actualBase,targetRef:actual.target,
    members:[{index:0,candidate,manifestHash:manifestSha256,sourceGaps:report.inputs[0].sourceGaps}],
    testedHead:stage.head,testedTree:actualTree,individualAcceptanceInferred:false};
  return {actualMerge,repositoryId:binding.repositoryId,
    composition:{key:actualMerge.referenceSha256,sha256:hash(canonical({subject,actualMerge})),subject}};
}
