import {retainW2TerminalCapture} from './w2-terminal-capture.js';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {Snapshot,hash,privateDirectory} from './snapshot.js';
import {canonical} from './comparison.js';
import {collect} from './collector.js';
import {readFixedObjects} from './git.js';
import {verify,loadBundle} from './verification.js';
import {proveUnstartedCandidateVerification} from './formal-candidate-evidence.js';
import {readPacket} from './queue-evidence.js';
import {regular,exists} from './repair-workspace.js';
import {PublicationHttp,ordinaryFile} from './publication-http.js';
import {readEventSource,type EventSourceObservation} from './event-source.js';
import type {EventProfile} from './event-contract.js';
import {readOwnerSource,type OwnerObservation} from './authority-source.js';
import {prepareResourceRequest,resourceAction} from './resource-claims.js';
import {resourceRequestHash,type ResourceRequest} from './resource-contract.js';
import {withQueueRepairLock} from './queue-repair.js';
import type {QueueStore} from './queue-store.js';
import type {FormalEntry,FormalSource} from './formal-review-controls.js';
import type {FormalStage} from './formal-review-store.js';
type Row=Record<string,any>;

export async function readFormalIssue(profile:EventProfile,candidate:FormalSource['candidate'],number:number,directory:string):Promise<FormalSource['issue']>{
  await privateDirectory(directory,true);
  const http=new PublicationHttp(directory,profile.ghExecutable,profile.ghSha256,profile.repository,candidate.pr,candidate.H,candidate.target,
    true,profile.executionKind==='github',{issues:[number],collection:false});
  const response=await http.request('GET',`repos/${profile.repository}/issues/${number}`),issue=response.value;
  const exit=JSON.parse((await ordinaryFile(join(response.directory,'exit.json'),64*1024)).toString());
  if(exit.code!==0||exit.signal!==null||exit.failure!==null||response.status!==200||issue.number!==number||typeof issue.body!=='string'||
     issue.html_url!==`https://github.com/${profile.repository}/issues/${number}`)
    throw new Error('formal_issue_source_invalid');
  return {number:issue.number,body:issue.body,url:issue.html_url};
}

/** The existing collector/verifier produce real next-candidate originals.
 * A verifier's actual running report can bind test permission before its first
 * container launch. It is imported as incomplete, never fabricated W2/PASS.
 * Completion and terminal packet import share a queue transaction. */
export async function prepareFormalCandidate(q:QueueStore,entry:FormalEntry,previous:Row,live:FormalSource,checkLive:()=>Promise<{assertCurrent:()=>void}>,explicit=false){
 return withQueueRepairLock(q.directory,previous.operation,async()=>{
  const fix=previous.terminal?.result.fix,c=live.candidate;if(!fix||!live.observation||c.H!==fix.H1||c.B!==previous.request.candidate.B||c.target!==previous.request.candidate.target)throw new Error('formal_exact_published_fix_required');
  q.formalReviews().admitPublication(previous.operation,live.observation,q.events().configuration());q.reviewRecords().publishedFormalRepair(previous.operation);
  const root=join(previous.request.directory,'next-candidate'),snapshot=join(root,'snapshot'),contextPath=join(root,'context.json'),profile=q.events().configuration(),records=q.formalReviews(),parentSource=records.currentSource(previous.item),context=parentSource.context;
  if(!await exists(root))await privateDirectory(root,true);else await privateDirectory(root,false);
  if(!await exists(contextPath))await writeFile(contextPath,canonical(context),{flag:'wx',mode:0o600});else if((await regular(contextPath)).toString()!==canonical(context))throw new Error('formal_next_candidate_context_changed');
  if(!await exists(snapshot)){
   const s=await Snapshot.create(snapshot,c.repository,c.pr,[entry.issue.number],[]),httpRoot=join(root,'collection-http');await privateDirectory(httpRoot,true);const http=new PublicationHttp(httpRoot,profile.ghExecutable,profile.ghSha256,c.repository,c.pr,c.H,c.target,true,profile.executionKind==='github',{issues:[entry.issue.number],collection:true});
   try{const exit=await collect(s,{get:async endpoint=>{await checkLive();const r=await http.request('GET',endpoint);return {status:r.status,body:r.body.toString(),headers:r.headers,provenance:'gh-http-body'};}},candidate=>readFixedObjects(candidate,fix.workspace));if(exit!==0)throw new Error('formal_next_collection_incomplete');}finally{await s.close();}
  }
  const bundle=await loadBundle(snapshot);if(bundle.sourceGaps.length||bundle.candidate.H!==c.H||bundle.candidate.B!==c.B||bundle.candidate.targetRef!==c.target)throw new Error('formal_original_next_collection_incomplete_or_changed');
  const verificationEntry=entry.id+':candidate-material';
  const latest=records.forEntry(verificationEntry).findLast(s=>s.request.previousOperation===previous.operation);
  const closed=latest?.terminal?.result.status==='closed_unstarted'?latest:undefined;
  const prior=closed?undefined:latest;
  if(prior?.candidateCancelling||closed&&(!explicit||closed.terminal.result.superseded||closed.terminal.result.stale?.materialPacket!==closed.packet))
   throw new Error('formal_original_next_verifier_closed_or_cancelling');
  const planBytes=await regular(entry.repair.testPlan),planSha256=hash(planBytes),manifestSha256=hash(bundle.bytes);
  if(planSha256!==entry.repair.testPlanSha256)throw new Error('formal_next_test_plan_changed');
  const candidate={...c,requirementsSha256:previous.request.candidate.requirementsSha256},workSha256=hash(canonical({previous:previous.operation,candidate,snapshotSha256:manifestSha256,planSha256,scope:context.scope}));
  const initialDirectory=join(root,closed?'verification-after-closeout-'+hash(closed.operation).slice(0,24):'verification');
  const registered=prior?records.candidateVerification(prior.operation,planBytes):undefined;
  const retained=registered??records.candidateRecovery(previous.operation,root,initialDirectory,planBytes,manifestSha256);
  const original=registered?.original;
  let operation=prior?.operation as string|undefined,stage:FormalStage|undefined=original?.stage,observations:OwnerObservation[]=[],firstInput=true;
  let output=retained.directory,assertCurrent:()=>void;
  let startEvidence:{operation:string;stage:string;first:CandidateSources;last:CandidateSources}|undefined;
  type CandidateSources={pr:EventSourceObservation;issue:FormalSource['issue']};
  const observeSources=async(directory:string):Promise<CandidateSources>=>{
   const [pr,issue]=await Promise.allSettled([
    readEventSource(profile,c.pr,directory+'-pr'),
    readFormalIssue(profile,c,entry.issue.number,directory+'-issue'),
   ]);
   if(pr.status==='rejected')throw pr.reason;
   if(issue.status==='rejected')throw issue.reason;
   return {pr:pr.value,issue:issue.value};
  };
  if(operation&&!original?.dispatched&&records.progressHistory(operation,'registered_test_intent').length)
   throw new Error('formal_original_next_verifier_unknown');
  if(!original?.dispatched){
   const present=await exists(output);
   if(!present&&!retained.pendingPreparation&&(operation||retained.attempted||retained.directories.length>1))
    throw new Error('formal_original_next_verifier_unknown');
   if(retained.pendingPreparation||present){
    if(!explicit)throw new Error(operation?'formal_next_verifier_unstarted_original_requires_inspection':'formal_next_verifier_preparation_requires_original_inspection');
    if(!retained.pendingPreparation){
     const {evidence,nextDirectory}=proveUnstartedCandidateVerification(root,output,planBytes,manifestSha256);
     (await checkLive()).assertCurrent();
     const evidenceIndexSha256=records.retainEvidence(operation??previous.operation,evidence);
     if(operation)records.progress(operation,'candidate_validation_not_started',{stage:stage?.key??null,directory:output,
       originals:[...evidence.keys()],evidenceIndexSha256,nextDirectory,explicitCheck:true,attemptProtocol:1});
     else records.progress(previous.operation,'candidate_preparation_not_started',{initialDirectory,directory:output,
       originals:[...evidence.keys()],evidenceIndexSha256,nextDirectory,explicitCheck:true,attemptProtocol:1});
     output=nextDirectory;
    }
   }
  }
  const refreshOwner=async()=>{({assertCurrent}=await checkLive());const a=q.authority(),{profile}=a.configuration();observations=[];for(const ref of a.sourceRequests(entry.authorization.test))observations.push(await readOwnerSource(profile,ref.proposalSha256,ref.commentId,join(root,'owner-'+randomUUID())));};
  const admit=async()=>{
   await refreshOwner();if(!operation){
    const packet=await readPacket(snapshot,output,contextPath);assertCurrent();
    // The replacement packet already retains the frozen W1 and original partial W2.
    // Register against its current source binding before starting the new W2.
    const item=closed?.item??q.import(packet).item;
    const events=q.events(),pollDir=join(q.directory,`source-poll-${c.pr}-${randomUUID()}`),poll=events.beginPoll(c.pr,pollDir,true);
    if(!poll.started)throw new Error('formal_next_source_refresh_not_due');
    const sourceObservation=await readEventSource(profile,c.pr,pollDir,poll.knownPublished);
    if(events.observe(c.pr,poll.sequence,sourceObservation).archived)throw new Error('formal_candidate_no_longer_current');
    if(closed)events.reconcilePackets([item],{item,packet:closed.packet,operation:closed.operation});
    else events.reconcilePackets();
    assertCurrent();
    const replacement=closed?{operation:closed.operation,packet:records.currentSource(item).packet}:undefined;
    const identity=hash(canonical([previous.operation,c.H,...(replacement?[replacement]:[])])).slice(0,60);
    const request={...previous.request,id:'candidate-'+(replacement?identity:previous.operation),entry:verificationEntry,item,
      previousOperation:previous.operation,candidate,workSha256,directory:root,round:previous.request.round+1,
      candidateMaterialOnly:true,candidateVerificationDirectory:output,...(replacement?{candidateReplacement:replacement}:{})};
    operation=records.register('cv-'+identity,item,request).operation;
   }
   const source=records.currentSource(records.state(operation!).item),adoption=q.authority().forScope(source.context.scope.id,{item:source.item,target:c.target}).currentAdoption;if(adoption!==previous.request.material.adoptedScope.adoption)throw new Error('formal_next_adopted_scope_changed');const scopeBody=(q.authority().inspectRecordedDecision(adoption).proposal as Row).body,intent='fc-'+hash(operation!).slice(0,48),action={schemaVersion:1 as const,scopeId:context.scope.id,scopeVersion:context.scope.version,scopeBodySha256:hash(canonical(scopeBody)),repository:c.repository,target:c.target,action:'test' as const,item:source.item,candidate:{H:c.H,B:c.B,subjectSha256:null},paths:entry.repair.materialPaths,resourceRefs:entry.budgets.filter(b=>b.phase==='candidate').map(b=>b.resourceRef),payloadSha256:hash(planBytes),formalWorkSha256:workSha256};
   assertCurrent();
   q.authority().reserveAction(intent,action,'background',entry.authorization.test,observations);const resources:ResourceRequest[]=entry.budgets.filter(b=>b.phase==='candidate').map(({phase:_phase,...b})=>({schemaVersion:1,...b,repository:c.repository,operation:operation!,authorityIntent:intent,role:'background',actionSha256:hash(canonical(action))}));
   stage={key:'round-'+(previous.request.round+1)+'/test-1',role:'test',candidate,inputSha256:hash(bundle.bytes),systemSha256:hash('existing fixed W2 verifier; no model'),materialSha256:hash(bundle.bytes),actorRole:'background',directory:output,authorityIntent:intent,budgetIntent:intent,action,authorization:entry.authorization.test,resources};records.prepareStage(operation!,stage);
   await checkResources(stage);
  };
  const checkResources=async(stage:FormalStage)=>{
   for(const r of stage.resources){
    const s=q.resources().preparedStatus(resourceRequestHash(r))??await prepareResourceRequest(q.directory,Buffer.from(canonical(r)),'background');
    assertCurrent();
    if(s.state==='prepared_not_sent')await resourceAction(q.directory,s.id,'claim','background');
    else await resourceAction(q.directory,s.id,'lookup','background');
   }
   records.checkStage(operation!,stage.key,observations);
  };
  const complete=async()=>{
   if(!operation||!stage)throw new Error('formal_original_next_verifier_binding_required');
   const packet=await readPacket(snapshot,output,contextPath),reportBytes=packet.blobs.get(packet.reportHash)!;
   const report=await retainW2TerminalCapture(packet,output,records.progressHistory(operation,'registered_test_intent').map(e=>e.intent));
   if(!['complete','partial'].includes(report.status)||!report.finishedAt||
      report.stages.some((s:Row)=>s.tools.some((t:Row)=>['running','unknown'].includes(t.status))))
    throw new Error('formal_original_next_verifier_unknown');
   const evidenceIndexSha256=records.retainEvidence(operation,packet.blobs);
   const reportResult={reportSha256:packet.reportHash,evidenceComplete:packet.summary.evidenceComplete,gaps:packet.summary.gaps};
   records.returned(operation,stage.key,{...reportResult,status:report.status,run:report.id,executionComplete:report.executionComplete},
    {evidenceIndexSha256,role:'test',candidate,inputSha256:stage.inputSha256,systemSha256:stage.systemSha256,
     completeCapture:true,executionKind:previous.request.executionKind},{'verification.json':reportBytes,'manifest.json':bundle.bytes});
   records.completeResourcePhase(operation,stage.budgetIntent);
   for(const r of stage.resources)if(!q.resources().settledOutcome(resourceRequestHash(r)))
    await resourceAction(q.directory,resourceRequestHash(r),'record-result','background');
   const imported=q.importFormalCandidate(packet,operation,{status:'candidate_material_recorded',candidate,...reportResult});
   return {item:imported.item,operation,reportSha256:packet.reportHash};
  };
  if(original?.dispatched){
   if(prior.terminal){
    const packet=await readPacket(snapshot,output,contextPath);
    return {item:q.importFormalCandidate(packet,operation!).item,operation,reportSha256:packet.reportHash};
   }
   return complete();
  }
  if(operation){
   (await checkLive()).assertCurrent();
   records.check(operation);
   // This durable event precedes any preparation effect in the linked path.
   records.progress(operation,'candidate_validation_attempt',{directory:output});
  }else records.progress(previous.operation,'candidate_preparation_attempt',{initialDirectory,directory:output});
  let refreshFailure:string|undefined;
  const {report}=await verify({snapshots:[snapshot],objects:fix.workspace,plan:entry.repair.testPlan,output},{registered:()=>{},
   executionRegistered:async intent=>{if(operation)records.progress(operation,'registered_test_intent',{intent});},
   startGate:{refresh:async()=>{
    startEvidence=undefined;
    try{
     if(!stage)await admit();
     else{await refreshOwner();await checkResources(stage);}
     const attempt=join(root,'before-docker-'+randomUUID());
     // Both first captures finish before either final read starts. Validate
     // both pairs against the same immutable requirements and packet at spawn.
     const first=await observeSources(attempt+'-first'),last=await observeSources(attempt+'-last');
     startEvidence={operation:operation!,stage:stage!.key,first,last};
    }catch(error){
     refreshFailure=error instanceof Error&&/^[a-z0-9_]{1,128}$/.test(error.message)?error.message:'formal_candidate_refresh_failed';
     throw error;
    }
   },start:effect=>{
    const evidence=startEvidence;startEvidence=undefined;
    if(!stage||!operation||evidence?.operation!==operation||evidence.stage!==stage.key)
     throw new Error('formal_original_next_verifier_binding_required');
    records.effect(operation,stage.key,observations,()=>{
     assertCurrent();
     for(const {pr,issue} of [evidence.first,evidence.last]){
      if(canonical(issue)!==canonical(previous.request.material.issue))
       throw new Error('formal_candidate_or_requirements_changed');
      records.checkCandidateMaterial(operation!,pr,profile);
     }
     effect();
    },firstInput);
    firstInput=false;
   }}});
  if(firstInput)records.progress(previous.operation,'candidate_preparation_blocked',{
   directory:output,verifierOperation:operation??null,reportId:report.id,gaps:report.gaps,
   ...(refreshFailure?{refreshFailure}:{})});
  if(!operation)throw new Error('formal_next_verifier_not_started');await checkLive();
  if(firstInput)throw new Error('formal_next_verifier_unstarted_original_requires_inspection');
  return complete();
 });
}
