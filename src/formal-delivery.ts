import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {canonical} from './comparison.js';
import {privateDirectory} from './snapshot.js';
import {readFormalIssue} from './formal-candidate.js';
import {eventMaterialHash,readEventSource} from './event-source.js';
import {projectFormalIssue,storedDeliveryWork} from './formal-delivery-work.js';
import {hash} from './snapshot.js';
import {FormalReviewControls} from './formal-review-controls.js';
import type {FormalDeliveryCheckpoint} from './formal-review-store.js';
import type {FormalFrozenRequest} from './formal-review-host.js';
import type {ProjectIssue} from './project-work-store.js';
import {QueueStore} from './queue-store.js';

export type FormalDeliveryWorkCheck=(q:QueueStore,operation:string)=>Promise<()=>void>;

/** Refresh the registered PR and Issue without updating the delivery's original
 * record. The consumer checks the resulting reference again inside its effect. */
export async function checkFormalDelivery(q:QueueStore,item:string,packet:number,executionKind:string,
  checkWork?:FormalDeliveryWorkCheck):Promise<FormalDeliveryCheckpoint|null>{
  const review=q.formalDeliveryReview(item,packet,executionKind);
  if(!review)return null;
  const {reference,request}=review,{candidate,material}=request;
  const original=review.origin&&review.origin.store!==q.directory?await QueueStore.open(review.origin.store):q;
  try{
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
    return {reference,reports:review.reports,...(original!==q?{originStore:original.directory}:{}),...(issueVersion?{issueVersion}:{}),assertCurrent};
  }finally{if(original!==q)original.close();}
}
