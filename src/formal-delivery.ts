import {randomUUID} from 'node:crypto';
import {realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {canonical} from './comparison.js';
import {hash,privateDirectory} from './snapshot.js';
import {readFormalIssue} from './formal-candidate.js';
import {eventMaterialHash,readEventSource} from './event-source.js';
import {projectFormalIssue,storedDeliveryWork} from './formal-delivery-work.js';
import {FormalReviewControls} from './formal-review-controls.js';
import type {FormalDeliveryCheckpoint,FormalDeliveryReview} from './formal-review-store.js';
import {compositionReviewStores,type FormalCompositionReview,type ReceiverFormalCheckpoint} from './formal-composition-delivery.js';
import type {FormalFrozenRequest} from './formal-review-host.js';
import type {ProjectIssue} from './project-work-store.js';
import {QueueStore} from './queue-store.js';
import {gitReadOnly} from './repair-workspace.js';
import {assertCompositionGit} from './composition-git.js';
import {checkOwnCompositionReview} from './composition-review.js';
import {formalIntegrationStores,readFormalIntegrationReview} from './formal-integration-review.js';

export type FormalDeliveryWorkCheck=(q:QueueStore,operation:string)=>Promise<()=>void>;

/** Refresh the registered PR and Issue without updating the delivery's original
 * record. The consumer checks the resulting reference again inside its effect. */
export async function checkFormalDelivery(q:QueueStore,item:string,packet:number,executionKind:string,
  checkWork?:FormalDeliveryWorkCheck):Promise<FormalDeliveryCheckpoint|null>{
  const review=q.formalDeliveryReview(item,packet,executionKind);
  return review?checkFormalReport(q,review,executionKind,checkWork):null;
}

export async function checkFormalReception(q:QueueStore,item:string,packet:number,executionKind:string,objects:string,
  checkWork?:FormalDeliveryWorkCheck):Promise<ReceiverFormalCheckpoint|null>{
  const review=q.formalReceptionReview(item,packet,executionKind);
  if(!review)return null;
  if(!('composition' in review))return checkFormalReport(q,review,executionKind,checkWork);
  if('own' in review){
    const {record,result}=review.own,assertCurrent=await checkOwnCompositionReview(q,record,result);
    const checkoutObjects=q.compositionReviewBasis(item,packet,executionKind).git.objects;
    return {composition:review.composition,reports:[result],issueVersions:[],originStores:compositionReviewStores(review),checkoutObjects,assertCurrent};
  }
  const git=review.git;
  if(git)assertCompositionGit(git.original,git.subject);
  else await checkReviewedTrees(review,objects);
  const checkpoints:FormalDeliveryCheckpoint[]=[];
  // A member retains its own work/source configuration. A consumer's local
  // work lookup could point to a different entry from the original member.
  for(const member of review.members)checkpoints.push(await checkFormalReport(q,member.proof,executionKind));
  return {composition:review.composition,reports:checkpoints.map(checkpoint=>checkpoint.reports),
    issueVersions:checkpoints.map(checkpoint=>checkpoint.issueVersion??null),
    originStores:compositionReviewStores(review),checkoutObjects:git?.original.objects??objects,assertCurrent:()=>{
      if(git)assertCompositionGit(git.original,git.subject);
      for(const checkpoint of checkpoints)checkpoint.assertCurrent();
    }};
}

async function checkReviewedTrees(review:Extract<FormalCompositionReview,{members:unknown}>,objects:string){
  const needed=()=>new Error('formal_delivery_composition_review_required');
  if(await realpath(objects)!==objects)throw needed();
  const readGit=async(args:string[])=>{
    try{return await gitReadOnly(objects,args);}
    catch(cause){throw new Error('formal_delivery_composition_objects_unavailable',{cause});}
  };
  const final=review.members.at(-1)!.proof.reports.candidate,base=review.composition.prefixes[0]!;
  if(await readGit(['rev-parse',final.B+'^{tree}'])!==base.tree)throw needed();
  for(const {proof} of review.members){
    const {candidate,tree}=proof.reports,changed=proof.request.material.changedPaths;
    if(await readGit(['rev-parse',candidate.H+'^{tree}'])!==tree||
       !Array.isArray(changed)||!changed.length||changed.length>256||changed.some(path=>typeof path!=='string'))
      throw needed();
    // Exact prefix trees cover interactions already reviewed at each prefix.
    // Check that the final prefix also retains every earlier reviewed delta.
    if(candidate.H!==final.H&&await readGit(
      ['diff','--name-only','--no-ext-diff','--no-textconv','--no-renames',candidate.H,final.H,'--',...changed]))throw needed();
  }
}

async function checkFormalReport(q:QueueStore,review:FormalDeliveryReview,executionKind:string,
  checkWork?:FormalDeliveryWorkCheck):Promise<FormalDeliveryCheckpoint>{
  const {reference,request}=review,{candidate,material}=request;
  const original=review.origin&&review.origin.store!==q.directory?await QueueStore.open(review.origin.store):q;
  try{
    const integration=review.integration,memberChecks:Array<()=>void>=[];
    if(integration&&canonical(await readFormalIntegrationReview(q.directory,integration,memberChecks))!==canonical(material.sourceEvidence?.integrationReview))
      throw new Error('formal_integration_review_material_changed');
    let profile,issue:ProjectIssue={...material.issue,title:'',defaultBranch:candidate.target,defaultHead:candidate.B};
    let issueVersion:FormalDeliveryCheckpoint['issueVersion'];
    let readMemberIssue:((number:number)=>Promise<ProjectIssue>)|undefined;
    try{profile=original.events().configuration();}
    catch(error){
      if(executionKind!=='fixture'||(error as Error).message!=='bounded_event_source_not_configured')throw error;
    }
    if(profile){
      if(profile.repository.toLowerCase()!==candidate.repository.toLowerCase()||!profile.prs.includes(candidate.pr)||
         (profile.executionKind==='fixture')!==(executionKind==='fixture'))
        throw new Error('formal_delivery_source_changed');
      const directory=join(q.directory,'formal-delivery-source-'+randomUUID());
      const selected=profile;
      readMemberIssue=async number=>({...await readFormalIssue(selected,candidate,number,join(directory,'issue-'+number+'-'+randomUUID())),title:''});
      await privateDirectory(directory,true);
      const source=await readEventSource(profile,candidate.pr,join(directory,'pr'));
      const live=source.result.candidate;
      if(!source.result.complete||live?.state!=='open'||live.H!==candidate.H||live.B!==candidate.B||
         live.targetRef!==candidate.target||eventMaterialHash(source.result.semantic)!==material.sourceEvidence?.materialSha256)
        throw new Error('formal_delivery_source_changed');
      const liveIssue=await readFormalIssue(profile,candidate,material.issue.number,join(directory,'issue'));
      const adopted=projectFormalIssue(review.origin?.context.projectWork,candidate,
        {number:material.issue.number,bodySha256:hash(material.issue.body)},liveIssue);
      if(canonical(adopted.issue)!==canonical(material.issue))throw new Error('formal_delivery_requirements_changed');
      issueVersion=adopted.issueVersion;
      const pr=source.records.find(read=>read.kind==='pr');
      const defaultBranch=pr&&JSON.parse(pr.body.toString()).base?.repo?.default_branch;
      issue={...liveIssue,title:'',defaultBranch,defaultHead:defaultBranch===live.targetRef?live.B:null};
    }
    let assertCurrent=()=>{};
    if(request.projectWork||request.projectCombination||request.projectWorkTest||request.supplementVerification){
      if(checkWork)assertCurrent=await checkWork(original,reference.operation);
      else{
        const context=review.origin?.context,source=context?.sources.find(s=>s.store===original.directory&&s.entry===request.entry);
        if(!context?.projectWork||!source)throw new Error('formal_delivery_current_work_source_required');
        const {path,sha256}=context.catalog;
        const controls=await FormalReviewControls.load(path,sha256,[source],new Set([source.id]));
        assertCurrent=await controls.deliveryWorkCheckpoint(original,reference.operation,storedDeliveryWork(context,request as FormalFrozenRequest,issue,undefined,readMemberIssue));
      }
    }
    // All database consumers compare this same reference again at their
    // synchronous send gate, including the recorded source for a split queue.
    const originStore=original!==q?original.directory:undefined;
    return {reference,reports:review.reports,...(originStore?{originStore}:{}),...(issueVersion?{issueVersion}:{}),
      ...(integration?{integrationStores:formalIntegrationStores(integration,originStore)}:{}),
      assertCurrent:()=>{assertCurrent();for(const check of memberChecks)check();}};
  }finally{if(original!==q)original.close();}
}
