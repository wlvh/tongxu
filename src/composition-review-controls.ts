import {randomUUID} from 'node:crypto';
import {canonical} from './comparison.js';
import {exactKeys,isAuthorityDigest} from './authority-contract.js';
import {compositionReviewSourcesSha,parseCompositionReviewPlan,type CompositionReviewBasis,type CompositionReviewPlan} from './composition-review-contract.js';
import {observeCompositionReviewIssue,prepareCompositionReview,prepareCompositionReviewAction,reconcileCompositionReview,runCompositionReview} from './composition-review.js';
import {assertFormalDeliveryFile} from './formal-delivery-context.js';
import {OwnerControls} from './owner-controls.js';
import type {QueueStore} from './queue-store.js';
import {hash} from './snapshot.js';

export type CompositionReviewProfile=Pick<CompositionReviewPlan,'config'|'workflowRevision'|'peer'|'budgets'>&{scopeIssue:number};
export type CompositionReviewAction='prepare'|'owner-apply'|'start'|'resume'|'stop';
type Source={id:string;store:string;item:string};
type Context={source:Source;profile:CompositionReviewProfile;fixed:()=>Promise<void>;assertFixed:()=>void;admit:()=>void;
  refresh:(q:QueueStore,packet:number)=>Promise<void>;catalog:string;repositoryId?:number};
type Body=Record<string,any>;

function planFor(source:Source,profile:CompositionReviewProfile,packet:number,subjectSha256:string,bodySha256:string){
  const {scopeIssue,...settings}=profile;
  return parseCompositionReviewPlan(Buffer.from(canonical({...settings,issue:{number:scopeIssue,bodySha256},
    schemaVersion:1,kind:'tongxu-ordered-composition-review',store:source.store,item:source.item,packet,subjectSha256})));
}
export function validateCompositionReviewProfile(source:Source,profile:CompositionReviewProfile){
  if(!exactKeys(profile,['config','scopeIssue','workflowRevision','peer','budgets']))throw new Error('formal_composition_review_profile_invalid');
  planFor(source,profile,1,'0'.repeat(64),'0'.repeat(64));
}
export function compositionReviewProposalPrefix(source:Source,catalog:string,packet:number){
  return 'workbench-composition-'+hash(canonical([catalog,source.id,source.item,packet])).slice(0,40)+'-';
}

export async function controlCompositionReview(q:QueueStore,c:Context,action:CompositionReviewAction,body:Body,
  queue:(run:()=>Promise<unknown>)=>unknown){
  const {source,profile,catalog,admit,refresh,fixed,assertFixed}=c;
  const {expectedPacket:packet,operation,proposalSha256,sourceUrl}=body??{};
  const keys=action==='stop'||action==='resume'?['operation']:action==='prepare'?[]:action==='start'?['proposalSha256']:['proposalSha256','sourceUrl'];
  if(!exactKeys(body,['expectedPacket',...keys])||!Number.isSafeInteger(packet)||packet<1||
     keys.includes('operation')&&(typeof operation!=='string'||!/^[a-f0-9-]{36}$/.test(operation))||
     keys.includes('proposalSha256')&&!isAuthorityDigest(proposalSha256))throw new Error('formal_composition_review_form_invalid');
  const current=(original=q)=>{
    admit();
    const selected=original.formalReviews().currentSource(source.item);
    if(selected.packet!==packet||!selected.subjectSha256)throw new Error('formal_composition_review_candidate_changed');
    return selected;
  };
  const executionKind=()=>JSON.parse(assertFormalDeliveryFile(profile.config).toString()).executionKind??'native_capture';
  const review=q.compositionReviewState(source.item,packet);
  const refreshSelected=async(selectedPacket:number)=>{await fixed();await refresh(q,selectedPacket);admit();};
  const checkBasis=(basis:CompositionReviewBasis)=>{
    if(c.repositoryId!==undefined&&basis.sources.some(source=>source.profile.repositoryId!==c.repositoryId))
      throw new Error('formal_composition_review_repository_changed');
  };
  const gateFor=(plan:CompositionReviewPlan)=>({refresh:fixed,checkBasis,admit:()=>{
    admit();assertFixed();
    if(q.formalReviews().currentSource(source.item).packet!==plan.packet)throw new Error('formal_composition_review_candidate_changed');
  }});
  if(action==='stop'||action==='resume'){
    if(!review||review.record.operation!==operation)throw new Error('formal_composition_review_original_required');
    if(action==='stop'){admit();return q.stopCompositionReview(source.item,packet);}
    const {plan}=review.record;
    // Older, stopped and already returned rounds can only settle or read back.
    if(review.stopped||review.result||q.formalReviews().currentSource(source.item).packet!==packet)
      return queue(()=>reconcileCompositionReview(q,review.record));
    return queue(()=>runCompositionReview(q,plan,gateFor(plan)));
  }
  const authorized=(original:QueueStore,expectedPacket:number)=>original.compositionReviewOwner(source.item,
    compositionReviewProposalPrefix(source,catalog,expectedPacket));
  if(action==='owner-apply'){
    const check=(original:QueueStore)=>{
      current(original);
      const owner=authorized(original,packet);
      if(!owner.requests.some(r=>r.proposalSha256===proposalSha256&&'adoption' in r.proposal&&r.proposal.adoption===owner.adoption&&!r.revoked))
        throw new Error('formal_composition_review_exact_authority_required');
    };
    check(q);
    return new OwnerControls([source.id],[source]).apply(source.id,{proposalSha256,sourceUrl},check);
  }
  current();
  const owner=action==='start'?authorized(q,packet):null;
  const confirmed=owner?.requests.find(r=>r.proposalSha256===proposalSha256&&r.applied&&!r.revoked&&r.proposal.kind==='confirm_action'&&
    r.proposal.adoption===owner.adoption&&Date.parse(r.proposal.expiresAt)>Date.now());
  if(action==='start'&&!confirmed)throw new Error('formal_composition_review_exact_authority_required');
  if(action==='start'&&review){
    if(review.record.plan.authorization!==proposalSha256)throw new Error('formal_composition_review_original_is_fixed');
    return queue(()=>review.stopped||review.result?reconcileCompositionReview(q,review.record):
      runCompositionReview(q,review.record.plan,gateFor(review.record.plan)));
  }
  await refreshSelected(packet);
  const selected=current(),kind=executionKind(),basis=q.compositionReviewBasis(source.item,packet,kind);
  checkBasis(basis);
  const issue=await observeCompositionReviewIssue(q,basis,profile.scopeIssue);
  const plan=planFor(source,profile,packet,selected.subjectSha256!,issue.bodySha256);
  const prepared=action==='prepare'?await prepareCompositionReviewAction(q,plan):{...await prepareCompositionReview(q,plan),plan};
  const assertPrepared=gateFor(prepared.plan).admit;
  if(action==='start'){
    const proposal=confirmed!.proposal;
    if(proposal.kind!=='confirm_action'||canonical(proposal.request)!==canonical(prepared.action))
      throw new Error('formal_composition_review_exact_authority_required');
    assertPrepared();
    const exact={...prepared.plan,authorization:proposalSha256};
    return queue(()=>runCompositionReview(q,exact,gateFor(exact)));
  }
  const {basis:checked,action:request,workSha256}=prepared;
  const result=q.withOwnerTask(source.item,request.scopeId,request.target,authority=>{
    assertPrepared();
    const latest=q.compositionReviewBasis(source.item,prepared.plan.packet,kind);
    if(latest.fingerprint!==checked.fingerprint||compositionReviewSourcesSha(latest)!==prepared.sourceSha256)
      throw new Error('formal_composition_review_candidate_changed');
    const original=q.compositionReviewState(source.item,prepared.plan.packet);
    if(original)return {packet:prepared.plan.packet,operation:original.record.operation,originalRetained:true};
    const owner=authorized(q,prepared.plan.packet),adoption=owner.adoption;
    if(adoption!==checked.scope)throw new Error('formal_adopted_scope_required');
    const prior=owner.requests.findLast(r=>r.proposal.kind==='confirm_action'&&r.proposal.adoption===adoption&&
      canonical(r.proposal.request)===canonical(request)&&!r.revoked&&Date.parse(r.proposal.expiresAt)>Date.now());
    const expiresAt=new Date(Date.now()+authority.configuration().profile.maxGrantDurationMs).toISOString();
    const receipt=prior?{proposalSha256:prior.proposalSha256,ownerComment:prior.ownerComment,duplicate:true}:
      authority.prepare(compositionReviewProposalPrefix(source,catalog,prepared.plan.packet)+randomUUID(),
        Buffer.from(canonical({kind:'confirm_action',adoption,performerRole:'background',request,expiresAt})));
    return {packet:prepared.plan.packet,workSha256,proposalSha256:receipt.proposalSha256,ownerComment:receipt.ownerComment,duplicate:receipt.duplicate};
  });
  return {...result,newModelInputs:0};
}
