import {canonical} from './comparison.js';
import type {FormalDeliveryCheckpoint,FormalDeliveryReference,FormalDeliveryReports,FormalDeliveryReview} from './formal-review-store.js';
import {requireDeliveryCheckpoint} from './formal-review-store.js';
import type {CompositionGitOriginal,CompositionGitProof,CompositionPrefix} from './composition-git.js';
import type {Composition} from './composition.js';

export type FormalCompositionReference={
  kind:'ordered-member-review-reuse';
  subjectSha256:string;packet:number;verificationSha256:string;
  testedHead:string;testedTree:string;
  prefixes:CompositionPrefix[];git?:CompositionGitProof;
  members:Array<{index:number;manifestSha256:string;sourceSha256:string;review:FormalDeliveryReference}>;
  workflowRevision:string;workflowPackageSha256:string;
};
export type FormalCompositionReview={
  composition:FormalCompositionReference;
  git?:{original:CompositionGitOriginal;subject:Composition};
  members:Array<{store:string;proof:FormalDeliveryReview}>;
};
export type ReceiverFormalReview=FormalDeliveryReview|FormalCompositionReview;
export type ReceiverFormalCheckpoint=FormalDeliveryCheckpoint|{
  composition:FormalCompositionReference;reports:FormalDeliveryReports[];
  issueVersions:Array<FormalDeliveryCheckpoint['issueVersion']|null>;originStores:string[];assertCurrent:()=>void;
};

export function compositionReviewStores(review:FormalCompositionReview){
  return [...new Set(review.members.map(member=>member.store))].sort();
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
