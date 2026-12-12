import {canonical} from './comparison.js';
import type {FormalDeliveryCheckpoint,FormalDeliveryReference,FormalDeliveryReports,FormalDeliveryReview} from './formal-review-store.js';
import {requireDeliveryCheckpoint} from './formal-review-store.js';
import type {CompositionGitOriginal,CompositionGitProof,CompositionPrefix} from './composition-git.js';
import type {CompositionCoverageReference} from './composition-coverage.js';
import type {Composition} from './composition.js';
import type {CompositionReviewRecord,CompositionReviewResult} from './composition-review-contract.js';

type OwnReviewReference={workSha256:string;originalsSha256:string;materialSha256:string;sourceSha256:string};
type CompositionReference={
  subjectSha256:string;packet:number;verificationSha256:string;
  testedHead:string;testedTree:string;
  prefixes:CompositionPrefix[];git?:CompositionGitProof;
  workflowRevision:string;workflowPackageSha256:string;
};
export type FormalCompositionReference=CompositionReference & (
  {kind:'ordered-member-review-reuse';coverage?:CompositionCoverageReference;members:Array<{index:number;manifestSha256:string;sourceSha256:string;review:FormalDeliveryReference}>}|
  {kind:'ordered-composition-review';review:OwnReviewReference}|
  {kind:'actual-merge-review';review:OwnReviewReference;actualMerge:{commit:string;referenceSha256:string}});
type MemberReview={
  composition:FormalCompositionReference;
  git?:{original:CompositionGitOriginal;subject:Composition};
  members:Array<{store:string;proof:FormalDeliveryReview}>;
};
type OwnReview={composition:FormalCompositionReference;own:{record:CompositionReviewRecord;result:CompositionReviewResult};stores:string[]};
export type FormalCompositionReview=MemberReview|OwnReview;
export type ReceiverFormalReview=FormalDeliveryReview|FormalCompositionReview;
export type ReceiverFormalCheckpoint=FormalDeliveryCheckpoint|{
  composition:FormalCompositionReference;reports:Array<FormalDeliveryReports|CompositionReviewResult>;
  issueVersions:Array<FormalDeliveryCheckpoint['issueVersion']|null>;originStores:string[];checkoutObjects:string;assertCurrent:()=>void;
};

export function compositionReviewStores(review:FormalCompositionReview){
  return [...new Set('own' in review?review.stores:review.members.map(member=>member.store))].sort();
}

export function compositionReviewReports(review:FormalCompositionReview){
  return 'own' in review?[review.own.result]:review.members.map(member=>member.proof.reports);
}

export function requireReceiverFormalCheckpoint(review:ReceiverFormalReview|null,checkpoint?:ReceiverFormalCheckpoint|null){
  if(!review||!('composition' in review)){
    if(checkpoint&&'composition' in checkpoint)throw new Error('formal_delivery_review_required');
    return requireDeliveryCheckpoint(review,checkpoint);
  }
  if(!checkpoint||!('composition' in checkpoint)||
     canonical(checkpoint.composition)!==canonical(review.composition)||
     canonical(checkpoint.originStores)!==canonical(compositionReviewStores(review)))
    throw new Error('formal_delivery_review_required');
  checkpoint.assertCurrent();
}
