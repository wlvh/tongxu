import {randomUUID} from 'node:crypto';
import {canonical} from './comparison.js';
import {exactKeys,isAuthorityDigest} from './authority-contract.js';
import {compositionReviewSourcesSha,parseCompositionReviewPlan,type CompositionReviewBasis,type CompositionReviewPlan,type CompositionReviewRecord} from './composition-review-contract.js';
import {observeCompositionReviewIssue,prepareCompositionReview,prepareCompositionReviewAction,reconcileCompositionReview,runCompositionReview} from './composition-review.js';
import {assertFormalDeliveryFile} from './formal-delivery-context.js';
import {OwnerControls} from './owner-controls.js';
import type {QueueStore} from './queue-store.js';
import {hash} from './snapshot.js';
import type {IssueReviewCommandControl} from './project-issue-review.js';

export type CompositionReviewProfile=Pick<CompositionReviewPlan,'config'|'workflowRevision'|'peer'|'budgets'>&{scopeIssue:number};
export type CompositionReviewAction='prepare'|'owner-apply'|'start'|'resume';
type Source={id:string;store:string;item:string};
type Project=NonNullable<CompositionReviewRecord['workbenchProject']>;
type Context={source:Source;profile:CompositionReviewProfile;fixed:()=>Promise<void>;assertFixed:()=>void;admit:()=>void;
  onNativeCommand?:(binding:{packet:number;operation:string},control:IssueReviewCommandControl)=>void;
  checkDispatch?:()=>void;
  refresh:(q:QueueStore,packet:number)=>Promise<void>;catalog:string;project?:Project};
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

function originalReview(q:QueueStore,source:Source,body:Body){
  const {expectedPacket:packet,operation}=body??{};
  if(!exactKeys(body,['expectedPacket','operation'])||!Number.isSafeInteger(packet)||packet<1||
     typeof operation!=='string'||!/^[a-f0-9-]{36}$/.test(operation))throw new Error('formal_composition_review_form_invalid');
  const review=q.compositionReviewState(source.item,packet);
  if(!review||review.record.operation!==operation)throw new Error('formal_composition_review_original_required');
  return review;
}

export function stopOriginalCompositionReview(q:QueueStore,source:Source,body:Body,project?:Pick<Project,'account'|'repository'>,legacyProject?:Project){
  const {record}=originalReview(q,source,body),bound=record.workbenchProject??legacyProject;
  if(project||bound){
    if(!project||!bound||project.account!==bound.account||project.repository!==bound.repository||
       bound.fullName.toLowerCase()!==record.material.repository.toLowerCase())throw new Error('formal_composition_review_stop_outside_project');
  }
  return q.stopCompositionReview(source.item,record.plan.packet);
}

export async function controlCompositionReview(q:QueueStore,c:Context,action:CompositionReviewAction,body:Body,
  queue:(run:()=>Promise<unknown>)=>unknown){
  const {source,profile,catalog,admit,refresh,fixed,assertFixed}=c;
  const {expectedPacket:packet,proposalSha256,sourceUrl,retry}=body??{};
  const keys=action==='resume'?['operation']:action==='prepare'?(retry===undefined?[]:['retry']):action==='start'?['proposalSha256']:['proposalSha256','sourceUrl'];
  if(!exactKeys(body,['expectedPacket',...keys])||!Number.isSafeInteger(packet)||packet<1||
     keys.includes('retry')&&retry!==true||
     keys.includes('proposalSha256')&&!isAuthorityDigest(proposalSha256))throw new Error('formal_composition_review_form_invalid');
  const current=(original=q)=>{
    admit();
    const selected=original.formalReviews().currentSource(source.item);
    if(selected.packet!==packet)throw new Error('formal_composition_review_candidate_changed');
    if(selected.subjectSha256)return selected.subjectSha256;
    const actual=original.actualMergeReviewSubject(source.item,packet);
    if(!actual)throw new Error('formal_composition_review_candidate_changed');
    if(c.project&&actual.repositoryId!==c.project.repository)throw new Error('formal_composition_review_repository_changed');
    return actual.sha256;
  };
  const executionKind=()=>JSON.parse(assertFormalDeliveryFile(profile.config).toString()).executionKind??'native_capture';
  const review=q.compositionReviewState(source.item,packet);
  const refreshSelected=async(selectedPacket:number)=>{await fixed();await refresh(q,selectedPacket);admit();};
  const checkBasis=(basis:CompositionReviewBasis)=>{
    if(c.project&&(basis.composition.subject.repository.toLowerCase()!==c.project.fullName.toLowerCase()||
       basis.actualMerge&&basis.actualMergeRepositoryId!==c.project.repository||
       basis.sources.some(source=>source.profile.repositoryId!==c.project!.repository)))
      throw new Error('formal_composition_review_repository_changed');
  };
  const gateFor=(plan:CompositionReviewPlan)=>({refresh:fixed,checkBasis,project:c.project,onNativeCommand:c.onNativeCommand,admit:()=>{
    admit();assertFixed();
    if(action==='start'||action==='resume')c.checkDispatch?.();
    if(q.formalReviews().currentSource(source.item).packet!==plan.packet)throw new Error('formal_composition_review_candidate_changed');
  }});
  if(action==='resume'){
    const original=originalReview(q,source,body),{plan}=original.record;
    // Older, stopped and already returned rounds can only settle or read back.
    if(original.stopped||original.result||q.formalReviews().currentSource(source.item).packet!==packet)
      return queue(()=>reconcileCompositionReview(q,original.record));
    return queue(()=>runCompositionReview(q,plan,gateFor(plan)));
  }
  const assertNoOlderReview=(selectedPacket:number)=>{
    const original=q.holdingCompositionReview(source.item);
    if(original&&original.record.plan.packet!==selectedPacket)throw new Error('formal_composition_review_original_active_or_unknown');
  };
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
  assertNoOlderReview(packet);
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
  const plan=planFor(source,profile,packet,selected,issue.bodySha256);
  const prepared=action==='prepare'?await prepareCompositionReviewAction(q,plan,retry===true):{...await prepareCompositionReview(q,plan),plan};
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
    assertNoOlderReview(prepared.plan.packet);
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
