import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {canonical} from './comparison.js';
import {privateDirectory} from './snapshot.js';
import {readFormalIssue} from './formal-candidate.js';
import {eventMaterialHash,readEventSource} from './event-source.js';
import type {FormalDeliveryCheckpoint} from './formal-review-store.js';
import type {QueueStore} from './queue-store.js';

export type FormalDeliveryWorkCheck=(q:QueueStore,operation:string)=>Promise<()=>void>;

/** Refresh the registered PR and Issue without updating the delivery's original
 * record. The consumer checks the resulting reference again inside its effect. */
export async function checkFormalDelivery(q:QueueStore,item:string,packet:number,executionKind:string,
  checkWork?:FormalDeliveryWorkCheck):Promise<FormalDeliveryCheckpoint|null>{
  const review=q.formalDeliveryReview(item,packet,executionKind);
  if(!review)return null;
  const {reference,request}=review,{candidate,material}=request;
  let profile;
  try{profile=q.events().configuration();}
  catch(error){
    if(executionKind!=='fixture'||(error as Error).message!=='bounded_event_source_not_configured')throw error;
  }
  if(profile){
    if(profile.repository.toLowerCase()!==candidate.repository.toLowerCase()||!profile.prs.includes(candidate.pr)||
       (profile.executionKind==='fixture')!==(executionKind==='fixture'))
      throw new Error('formal_delivery_source_changed');
    const directory=join(q.directory,'formal-delivery-source-'+randomUUID());
    await privateDirectory(directory,true);
    const source=await readEventSource(profile,candidate.pr,join(directory,'pr'));
    const live=source.result.candidate;
    if(!source.result.complete||live?.state!=='open'||live.H!==candidate.H||live.B!==candidate.B||
       live.targetRef!==candidate.target||eventMaterialHash(source.result.semantic)!==material.sourceEvidence?.materialSha256)
      throw new Error('formal_delivery_source_changed');
    const issue=await readFormalIssue(profile,candidate,material.issue.number,join(directory,'issue'));
    if(canonical(issue)!==canonical(material.issue))throw new Error('formal_delivery_requirements_changed');
  }
  let assertCurrent=()=>{};
  if(request.projectWork||request.projectCombination||request.projectWorkTest||request.supplementVerification){
    if(!checkWork)throw new Error('formal_delivery_current_work_source_required');
    assertCurrent=await checkWork(q,reference.operation);
  }
  return {reference,assertCurrent};
}
