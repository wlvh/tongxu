import {reviewBlockers,type FormalReview} from './formal-review-contract.js';
import {formalReviewWait} from './formal-review-wait.js';
import {observeFormalSubscription,SubscriptionInspectionError} from './formal-subscription.js';
import {randomUUID} from 'node:crypto';
import {isAbsolute,join,resolve} from 'node:path';
import {scopeBodyHash,type ActionRequest} from './authority-contract.js';
import {readOwnerSource} from './authority-source.js';
import {readCodingWorkflowRevision} from './coding-workflow-source.js';
import {canonical} from './comparison.js';
import {assertCompositionGit} from './composition-git.js';
import {compositionMemberWorkSha256,compositionReviewSourcesSha,compositionSourceStores,type CompositionReviewBasis,type CompositionReviewPlan,type CompositionReviewPartial,type CompositionReviewRecord,type CompositionReviewResult,type CompositionReviewSource,type CompositionReviewState} from './composition-review-contract.js';
import type {Composition} from './composition.js';
import {eventMaterialHash,readEventSource} from './event-source.js';
import {assertExternalExecutable,selectExternalExecutable} from './external-executable.js';
import {readFormalIssue} from './formal-candidate.js';
import {assertFormalDeliveryFile} from './formal-delivery-context.js';
import {projectFormalIssue,storedDeliveryWork} from './formal-delivery-work.js';
import {assertFormalTestPlan} from './formal-project-work-tests.js';
import {formalWorkCriteria} from './project-work.js';
import {formalCombinationEvidence} from './formal-review-material.js';
import {readFirstCompositionReviewTurn,readProjectIssueReview,readStoppedCompositionReview,runProjectIssueReview,type IssueReviewApproval,type IssueReviewCommandControl,type ReviewMaterial} from './project-issue-review.js';
import {assertReviewCaptureFiles,reviewAttempt,withProjectReviewLock} from './project-review-recovery.js';
import type {QueueStore} from './queue-store.js';
import type {RepairConfig} from './repair.js';
import {prepareResourceRequest,resourceAction} from './resource-claims.js';
import {resourceRequestHash,type ResourceRequest} from './resource-contract.js';
import {hash,privateDirectory} from './snapshot.js';
import {regular} from './repair-workspace.js';
import {parsePlan} from './verification.js';
import {independentPeerCompany} from './formal-peer-policy.js';

function fixedConfig(plan:CompositionReviewPlan){
  const config=JSON.parse(assertFormalDeliveryFile(plan.config).toString()) as RepairConfig;
  const path=(value:unknown):value is string=>typeof value==='string'&&isAbsolute(value)&&resolve(value)===value;
  if(!['native_capture','fixture'].includes(config.executionKind??'native_capture')||!path(config.codexExecutable)||!path(plan.peer.executable)||
     config.codexExecutable===plan.peer.executable||!Array.isArray(config.disabledMcpServers)||!Array.isArray(config.allowedInstructionSources)||
     typeof config.scopeSource!=='string')
    throw new Error('formal_composition_review_configuration_invalid');
  formalReviewWait(config);
  const billing=config.billing,age=Date.now()-Date.parse(billing?.observedAt);
  if(billing?.mode!=='existing_subscription_only'||billing.usageCreditsEnabled!==false||!Number.isFinite(age)||age< -60000||config.executionKind==='fixture'&&age>86400000)
    throw new Error('formal_billing_boundary_unavailable');
  assertFormalDeliveryFile({path:billing.evidence,sha256:billing.evidenceSha256});
  for(const ref of config.allowedInstructionSources)assertFormalDeliveryFile(ref);
  return config;
}

async function readCompositionIssue(source:CompositionReviewSource,c:Composition['subject']['members'][number]['candidate'],
  ref:CompositionReviewPlan['issue'],directory:string){
  const issue=await readFormalIssue(source.profile,{repository:c.repository,pr:c.pr,H:c.H,B:c.B,target:c.targetRef},ref.number,directory);
  if(hash(issue.body)!==ref.bodySha256)throw new Error('formal_composition_review_requirements_changed');
  return {number:issue.number,body:issue.body,bodySha256:ref.bodySha256,url:issue.url};
}

function readActualMergeIssue(q:QueueStore,basis:CompositionReviewBasis,number:number,directory:string){
  const {profile}=q.authority().configuration(),member=basis.composition.subject.members[0]!.candidate;
  if(profile.repository.toLowerCase()!==member.repository.toLowerCase())
    throw new Error('formal_composition_review_repository_changed');
  return readFormalIssue(profile,{repository:member.repository,pr:member.pr,H:member.H,B:member.B,target:member.targetRef},number,directory);
}

export async function observeCompositionReviewIssue(q:QueueStore,basis:CompositionReviewBasis,number:number){
  const directory=join(q.directory,'composition-review-issue-'+randomUUID());
  if(basis.actualMerge){
    const issue=await readActualMergeIssue(q,basis,number,directory);
    return {number,bodySha256:hash(issue.body)};
  }
  const first=basis.sources[0]!,c=basis.composition.subject.members[first.index]!.candidate;
  const issue=await readFormalIssue(first.profile,{repository:c.repository,pr:c.pr,H:c.H,B:c.B,target:c.targetRef},number,directory);
  return {number,bodySha256:hash(issue.body)};
}

/** The synthetic merge head never participates in a remote member read. */
export async function readCompositionMembers(directory:string,composition:Composition,sources:CompositionReviewSource[],checks?:Array<()=>void>){
  await privateDirectory(directory,true);
  const members=[];
  for(const source of sources){
    const c=composition.subject.members[source.index]!.candidate;
    const live=await readEventSource(source.profile,c.pr,join(directory,'member-'+source.index),source.knownPublished);
    const latest=live.result.candidate;
    if(!live.result.complete||latest?.state!=='open'||latest.H!==c.H||latest.B!==c.B||latest.targetRef!==c.targetRef||
       eventMaterialHash(live.result.semantic)!==source.materialSha256)throw new Error('formal_composition_review_member_source_changed');
    const candidate={repository:c.repository,pr:c.pr,H:c.H,B:c.B,target:c.targetRef};
    const observed=source.issue?await readFormalIssue(source.profile,candidate,source.issue.number,join(directory,'issue-'+source.index)):null;
    const adopted=observed&&projectFormalIssue(source.work?.context.projectWork,candidate,source.issue!,observed);
    if(adopted&&hash(adopted.issue.body)!==source.issue!.bodySha256)throw new Error('formal_composition_review_requirements_changed');
    let work;
    if(source.work){
      if(!observed)throw new Error('formal_composition_work_verification_pending');
      const {context,work:original,binding,workflowRevision}=source.work;
      const pr=live.records.find(record=>record.kind==='pr');
      const defaultBranch=pr&&JSON.parse(pr.body.toString()).base?.repo?.default_branch;
      const read=storedDeliveryWork(context,{projectWork:original,projectCombination:binding,candidate,previousOperation:null,
        executionKind:source.profile.executionKind==='fixture'?'fixture':'native_capture'},
      {...observed,title:'',defaultBranch,defaultHead:defaultBranch===candidate.target?candidate.B:null});
      const checkpoint=await read.verify(binding),criteria=formalWorkCriteria(binding),test=checkpoint.test;
      if(!test||!criteria||test.testPlanSha256!==criteria.testPlanSha256)
        throw new Error('formal_composition_work_verification_pending');
      const bytes=await regular(test.testPlan);
      if(hash(bytes)!==criteria.testPlanSha256)throw new Error('formal_composition_work_verification_pending');
      const definition=parsePlan(JSON.parse(bytes.toString()));
      const check=()=>{checkpoint();assertFormalTestPlan(test,'formal_composition_work_verification_pending');};
      check();checks?.push(check);
      work={id:original.id,version:binding.version,head:binding.H,workflowRevision,criteria,
        verification:{dependencySha256:test.dependencyHash,tools:definition.tools}};
    }
    members.push({index:source.index,materialSha256:source.materialSha256,source:live.result.semantic,
      issue:adopted?{...adopted.issue,bodySha256:source.issue!.bodySha256}:null,
      ...(adopted?.issueVersion?{issueVersion:adopted.issueVersion}:{}),...(work?{work}:{})});
  }
  return members;
}

async function refreshSources(q:QueueStore,plan:CompositionReviewPlan,basis:CompositionReviewBasis,checks?:Array<()=>void>){
  const directory=join(q.directory,'composition-review-source-'+randomUUID());
  if(basis.actualMerge){
    await privateDirectory(directory,true);
    const issue=await readActualMergeIssue(q,basis,plan.issue.number,join(directory,'scope-issue'));
    if(hash(issue.body)!==plan.issue.bodySha256)throw new Error('formal_composition_review_requirements_changed');
    return {issue:{...issue,bodySha256:plan.issue.bodySha256},members:[basis.actualMerge]};
  }
  const members=await readCompositionMembers(directory,basis.composition,basis.sources,checks),first=basis.sources[0]!;
  return {issue:await readCompositionIssue(first,basis.composition.subject.members[first.index]!.candidate,plan.issue,join(directory,'scope-issue')),members};
}

function sameBasis(q:QueueStore,record:CompositionReviewRecord){
  const {plan}=record,basis=q.compositionReviewBasis(plan.item,plan.packet,record.executionKind);
  if(compositionReviewSourcesSha(basis)!==record.sourceSha256||basis.composition.sha256!==plan.subjectSha256||
     canonical(basis.git.proof)!==canonical(record.material.orderedComposition?.git))throw new Error('formal_composition_review_candidate_changed');
  return basis;
}

async function readCompositionCapture(record:CompositionReviewRecord){
  let approval:IssueReviewApproval|undefined;
  const report=await readProjectIssueReview(record.directory,record.material,a=>{approval=a;},record.executionKind);
  if(report?.state!=='returned'||!approval||report.executionKind!==record.executionKind)return null;
  const company=independentPeerCompany(record.plan.peer.tool);
  if(company!==(report.minimality.company??'Moonshot')||
     company==='Google'&&report.minimality.model!==record.plan.peer.model)return null;
  const reviews=[{company:'OpenAI' as const,sessionId:report.correctness.sessionId,report:report.correctness.exchanged},
    {company,sessionId:report.minimality.sessionId,report:report.minimality.exchanged}]
    .map(review=>({...review,reportSha256:hash(canonical(review.report))}));
  const result:CompositionReviewResult={approved:report.approved,originalsSha256:approval.sha256,
    materialSha256:reviews[0]!.report.reviewedInputSha256,reviews,
    ...(report.unresolvedFindings?{unresolvedFindings:report.unresolvedFindings}:{})};
  // Keep the stored exchange digest unchanged. Derive the display history
  // from the verified turn sequence, including legacy paged originals.
  const a=report.correctness.reports,b=report.minimality.reports;
  if(!a||!b)return null;
  type Turn=NonNullable<CompositionReviewPartial['turns']>[number];
  const turn=(seat:Turn['seat'],phase:Turn['phase'],report:FormalReview):Turn=>({
    seat,phase,materialSha256:report.reviewedInputSha256,
    review:{...reviews[seat==='correctness'?0:1]!,report,reportSha256:hash(canonical(report))}
  });
  const turns=[turn('correctness','initial',a[0]!),turn('impact','initial',b[0]!),
    ...a.slice(1,-1).map(r=>turn('correctness','page',r)),...b.slice(1,-1).map(r=>turn('impact','page',r)),
    turn('correctness','exchange',a.at(-1)!),turn('impact','exchange',b.at(-1)!)];
  return {result,turns,assertOriginals:approval.assertCurrent};
}

// A new authorization or requirement packet leaves the tested subject intact.
// Walk every predecessor, including stopped rounds, never just the latest PASS.
async function priorCompositionBlockers(q:QueueStore,plan:CompositionReviewPlan){
  const checks:Array<()=>void>=[],reports:{correctness:FormalReview[];impact:FormalReview[]}={correctness:[],impact:[]};
  for(const {record,result,partial} of q.priorCompositionReviews(plan).reverse()){
    if(result){
      const original=await readCompositionCapture(record);
      if(!original)throw new Error('formal_composition_review_originals_unavailable');
      const {unresolvedFindings,...returned}=original.result;
      if(canonical(result)!==canonical(original.result)&&(!unresolvedFindings||canonical(result)!==canonical({...returned,approved:true})))
        throw new Error('formal_composition_review_original_changed');
      checks.push(original.assertOriginals);
      for(const turn of original.turns)reports[turn.seat].push(turn.review.report);
    }else if(partial){
      checks.push(()=>assertReviewCaptureFiles(record.directory,partial.files));
      if(partial.turns)for(const turn of partial.turns)reports[turn.seat].push(turn.review.report);
      else if(partial.review)reports.correctness.push(partial.review.report);
    }
  }
  const blockers=(['correctness','impact'] as const).flatMap(seat=>reviewBlockers(reports[seat])
    .map(f=>({...f,id:'previous:'+seat+':'+f.id})));
  const assertCurrent=()=>{for(const check of checks)check();};
  assertCurrent();
  return {blockers,assertCurrent};
}

export async function readCompositionReviewOriginal(record:CompositionReviewRecord,q:QueueStore){
  const original=await readCompositionCapture(record);
  if(!original)return null;
  const prior=await priorCompositionBlockers(q,record.plan),archived=original.result;
  const assertOriginals=()=>{original.assertOriginals();prior.assertCurrent();};
  // A previously recorded PASS without the inherited evidence stays readable
  // as history but cannot authorize reception.
  const supplied=record.material.orderedComposition?.priorBlockers??[];
  if(canonical(supplied)!==canonical(prior.blockers)&&supplied.length)
    throw new Error('formal_composition_review_original_changed');
  const result=prior.blockers.length&&!supplied.length?{...archived,approved:false,
    unresolvedFindings:[...archived.unresolvedFindings??[],...prior.blockers]}:archived;
  return {result,archived,turns:original.turns,assertOriginals};
}

export async function checkOwnCompositionReview(q:QueueStore,record:CompositionReviewRecord,result:CompositionReviewResult){
  return checkCompositionSources(q,record,result,await readCompositionReviewOriginal(record,q));
}

async function checkCompositionSources(q:QueueStore,record:CompositionReviewRecord,result:CompositionReviewResult,
  original:Awaited<ReturnType<typeof readCompositionReviewOriginal>>){
  const basis=sameBasis(q,record),{plan}=record,checks:Array<()=>void>=[];
  const live=await refreshSources(q,plan,basis,checks);
  if(!result.approved||canonical(live)!==canonical({issue:record.material.issue,members:record.material.orderedComposition?.sources})||
     !original||canonical(original.result)!==canonical(result))throw new Error('formal_composition_review_originals_unavailable');
  return ()=>{assertCompositionGit(basis.git,basis.composition);original.assertOriginals();for(const check of checks)check();};
}

export async function prepareCompositionReview(q:QueueStore,plan:CompositionReviewPlan){
  const config=fixedConfig(plan),executionKind=config.executionKind??'native_capture',basis=q.compositionReviewBasis(plan.item,plan.packet,executionKind);
  if(basis.composition.sha256!==plan.subjectSha256||q.directory!==plan.store)throw new Error('formal_composition_review_candidate_changed');
  const executables=[selectExternalExecutable(config.codexExecutable),selectExternalExecutable(plan.peer.executable)];
  if(executables[0]!.sha256===executables[1]!.sha256)throw new Error('formal_composition_review_second_company_required');
  const {identity:{packageSha256:workflowPackageSha256}}=await readCodingWorkflowRevision(plan.workflowRevision);
  assertCompositionGit(basis.git,basis.composition);
  const live=await refreshSources(q,plan,basis),owner=q.authority().inspectRecordedDecision(basis.scope);
  if(owner.proposal.kind!=='adopt_scope')throw new Error('formal_adopted_scope_required');
  const {repository,B,targetRef,testedHead:H,testedTree:T}=basis.composition.subject;
  const originalBase=basis.actualMerge?.previousBase??B;
  const {inline,paged}=await formalCombinationEvidence(basis.git.objects,originalBase,B,H!,true);
  const prior=await priorCompositionBlockers(q,plan);
  const base={work:basis.composition.sha256,repository,issue:live.issue,goal:owner.proposal.body.goals.join('\n'),head:H!,workflowRevision:plan.workflowRevision,
    orderedComposition:{subject:basis.composition.subject,git:basis.git.proof,adoptedScope:{adoption:basis.scope,body:owner.proposal.body},sources:live.members,
      ...(prior.blockers.length?{priorBlockers:prior.blockers}:{})}};
  const integration={previousWorkHead:B,originalBase,base:B,tree:T!,target:targetRef,registeredTests:basis.verification};
  const full={...base,integration:{...integration,...inline}};
  const material:ReviewMaterial=!paged.reviewPages.sources.some(file=>file.bytes>256*1024)&&Buffer.byteLength(canonical(full))<=1024*1024?
    full:{...base,integration:{...integration,...paged}};
  if(Buffer.byteLength(canonical(material))>1024*1024)throw new Error('formal_complete_material_limit');
  const sourceSha256=compositionReviewSourcesSha(basis),memberWorkSha256=compositionMemberWorkSha256(basis.sources),workSha256=hash(canonical({material,sourceSha256,
    config:plan.config.sha256,peer:plan.peer,executables,budgets:plan.budgets,packet:basis.packet,fingerprint:basis.fingerprint,workflowPackageSha256,executionKind}));
  // The action is anchored on the queue's immutable member-backed item. Its
  // subject and work digests bind the actual synthetic head, not a PR head.
  const c=basis.composition.subject.members.at(-1)!.candidate,scope=basis.context.scope;
  const action:ActionRequest={schemaVersion:1,scopeId:scope.id,scopeVersion:scope.version,scopeBodySha256:scopeBodyHash(owner.proposal.body),
    repository,target:targetRef,action:'receive',item:plan.item,candidate:{H:c.H,B,subjectSha256:basis.actualMerge?null:plan.subjectSha256},paths:[],
    resourceRefs:plan.budgets.map(b=>b.resourceRef),formalWorkSha256:workSha256};
  return {config,executionKind,basis,material,sourceSha256,memberWorkSha256,workSha256,workflowPackageSha256,executables,action,assertPrior:prior.assertCurrent};
}

function withCompositionReviewLock<T>(q:QueueStore,packet:number,action:()=>Promise<T>){
  return withProjectReviewLock(join(q.directory,'composition-review-packet-'+packet),action);
}

export async function prepareCompositionReviewAction(q:QueueStore,plan:CompositionReviewPlan,retry=false){
  if(q.directory!==plan.store)throw new Error('formal_composition_review_candidate_changed');
  const packet=q.preparedCompositionReviewPacket(plan);
  return withCompositionReviewLock(q,packet,async()=>{
    const holding=q.holdingCompositionReview(plan.item);
    if(holding&&holding.record.plan.packet!==packet)throw new Error('formal_composition_review_original_active_or_unknown');
    const selected={...plan,packet},prepared=await prepareCompositionReview(q,selected);
    const previous=q.compositionReviewState(plan.item,packet);
    const newRound=!!(previous?.unstarted&&!previous.holdsTarget||retry&&(previous?.result||previous?.partial));
    if(!previous||!newRound&&canonical(previous.record.plan.issue)===canonical(selected.issue)&&previous.record.memberWorkSha256===prepared.memberWorkSha256)
      return {...prepared,plan:selected};
    if(plan.authorization)throw new Error('formal_composition_review_exact_authority_required');
    const next=q.reviseCompositionReviewRequirements(previous.record,prepared.basis,selected.issue,newRound);
    const revised={...selected,packet:next};
    return {...await prepareCompositionReview(q,revised),plan:revised};
  });
}

async function settleCompositionReview(q:QueueStore,state:CompositionReviewState,assertOriginals:()=>void){
  const {record,unstarted}=state,resources=q.resources();
  for(const ref of record.resources){
    const id=resourceRequestHash(ref),old=resources.preparedStatus(id);
    if(unstarted&&(!old||old.state==='prepared_not_sent'&&!old.claimAttempts))continue;
    if(!old)throw new Error('formal_composition_review_resource_unresolved');
    if(resources.settledOutcome(id))continue;
    if(unstarted||old.pendingResultAttempt)await resourceAction(q.directory,id,'lookup',ref.role);
    if(resources.settledOutcome(id)||unstarted&&resources.unclaimedForCancellation(id,record.operation,record.intent,true))continue;
    if(unstarted&&resources.status(id).state==='claim_unknown')throw new Error('formal_composition_review_resource_unresolved');
    assertOriginals();
    await resourceAction(q.directory,id,'record-result',ref.role);
  }
  return q.releaseCompositionReview(record,assertOriginals);
}

async function recoverCompositionReview(q:QueueStore,previous:CompositionReviewState){
  const {record}=previous;
  if(!previous.holdsTarget&&(previous.unstarted||previous.partial))return publicCompositionReview(previous);
  if(!previous.holdsTarget&&previous.result&&!record.resources.length)return inspectCompositionReview(q,record.plan);
  return withProjectReviewLock(record.directory,async()=>{
    const original=await readCompositionReviewOriginal(record,q);
    if(original){
      const {unresolvedFindings,...read}=original.result;
      // The existing event is immutable. Its archived result still suffices to
      // settle costs if the same complete originals now show a blocked verdict.
      const recorded=unresolvedFindings&&canonical(previous.result)===canonical({...read,approved:true})?previous.result:null;
      const returned=q.finishCompositionReview(record,recorded??original.result,original.assertOriginals);
      await settleCompositionReview(q,returned,original.assertOriginals);
      return inspectCompositionReview(q,record.plan);
    }
    if(previous.result)throw new Error('formal_composition_review_originals_unavailable');
    if(!previous.stopped){
      const recorded=await (async()=>{
        const integrationObjects=q.originalCompositionReviewGit(record);
        return readStoppedCompositionReview(record.directory,{material:record.material,peer:record.plan.peer,
          executionKind:record.executionKind,integrationObjects},record.plan.workflowRevision,record.workflowPackageSha256);
      })().catch(()=>null);
      if(!recorded?.unjudged)return null;
      const {assertCurrent,...partial}=recorded;
      const closed=q.closePartialCompositionReview(record,partial,assertCurrent);
      return publicCompositionReview(await settleCompositionReview(q,closed,assertCurrent));
    }
    let assertOriginals=()=>{},closed:CompositionReviewState|undefined;
    if(!previous.partial)try{
      const attempt=await reviewAttempt(record.directory);
      if(attempt){
        const request=JSON.parse(attempt.request.toString());
        if(canonical(request.material)!==canonical(record.material)||canonical(request.peer)!==canonical(record.plan.peer)||
           request.executionKind!==record.executionKind)throw new Error('formal_composition_review_original_changed');
      }
      const proof:IssueReviewApproval|undefined=attempt?.proveUnstarted(true);
      closed=q.closeUnstartedCompositionReview(record,proof);
      if(proof)assertOriginals=proof.assertCurrent;
    }catch{/* An ended first turn needs its own proof. */}
    if(!closed){
      try{
        const integrationObjects=q.originalCompositionReviewGit(record);
        const expected={material:record.material,peer:record.plan.peer,executionKind:record.executionKind,integrationObjects};
        const {assertCurrent,...partial}=await readFirstCompositionReviewTurn(record.directory,expected,
          record.plan.workflowRevision,record.workflowPackageSha256).catch(()=>readStoppedCompositionReview(record.directory,expected,
            record.plan.workflowRevision,record.workflowPackageSha256));
        closed=q.closePartialCompositionReview(record,partial,assertCurrent);
        assertOriginals=assertCurrent;
      }catch{
        return {...publicCompositionReview(previous),reason:'formal_composition_review_originals_unavailable'};
      }
    }
    return publicCompositionReview(await settleCompositionReview(q,closed,assertOriginals));
  });
}

type WorkbenchReviewGate={refresh:()=>Promise<void>;admit:()=>void;checkBasis:(basis:CompositionReviewBasis)=>void;
  onNativeCommand?:(binding:{packet:number;operation:string},control:IssueReviewCommandControl)=>void;
  project?:CompositionReviewRecord['workbenchProject']};

export async function reconcileCompositionReview(q:QueueStore,record:CompositionReviewRecord){
  return withCompositionReviewLock(q,record.plan.packet,()=>{
    const saved=q.compositionReviewState(record.plan.item,record.plan.packet);
    if(saved?.record.operation!==record.operation)throw new Error('formal_composition_review_original_required');
    return recoverCompositionReview(q,saved).then(result=>result??publicCompositionReview(saved));
  });
}

export async function runCompositionReview(q:QueueStore,plan:CompositionReviewPlan,gate?:WorkbenchReviewGate){
  if(!plan.authorization)throw new Error('formal_composition_review_exact_authority_required');
  if(q.directory!==plan.store)throw new Error('formal_composition_review_candidate_changed');
  const authorization=plan.authorization;
  return withCompositionReviewLock(q,plan.packet,()=>runOriginalCompositionReview(q,plan,authorization,gate));
}

async function runOriginalCompositionReview(q:QueueStore,plan:CompositionReviewPlan,authorization:string,gate?:WorkbenchReviewGate){
  const previous=q.compositionReviewState(plan.item,plan.packet);
  if(previous&&canonical(previous.record.plan)!==canonical(plan))throw new Error('formal_composition_review_original_is_fixed');
  if(previous){
    const recovered=await recoverCompositionReview(q,previous);
    if(recovered)return recovered;
  }
  await gate?.refresh();
  const {config,executionKind,basis,material,sourceSha256,memberWorkSha256,workSha256,workflowPackageSha256,executables,action,assertPrior}=await prepareCompositionReview(q,plan);
  gate?.checkBasis(basis);
  if(previous&&(previous.record.workSha256!==workSha256||previous.record.sourceSha256!==sourceSha256))
    throw new Error('formal_composition_review_original_is_fixed');
  const authority=q.authority(),profile=authority.configuration().profile;
  const observeOwner=async()=>{
    const directory=join(q.directory,'composition-review-owner-'+randomUUID());
    await privateDirectory(directory,true);
    const observations=[];
    for(const [index,ref] of authority.sourceRequests(authorization).entries())
      observations.push(await readOwnerSource(profile,ref.proposalSha256,ref.commentId,join(directory,'source-'+index)));
    return observations;
  };
  let observations=await observeOwner();
  gate?.admit();
  const begun=q.begin(plan.item,'formal-composition-review');
  if(!begun.operation)throw new Error(begun.blocked?.[0]??'formal_composition_review_shadow_evaluation_required');
  if(!begun.duplicate)q.evaluate(begun.operation);
  const operation=begun.operation as string,intent='composition-review-'+hash(canonical([operation,workSha256])).slice(0,48);
  const reserved=authority.reserveAction(intent,action,'background',authorization,observations);
  const resources:ResourceRequest[]=plan.budgets.map(b=>({schemaVersion:1,...b,repository:action.repository,operation,
    authorityIntent:intent,role:'background',actionSha256:reserved.requestSha256}));
  if(resources.length){authority.enableGovernedReceiver();authority.enableFormalReviewResources();authority.enableCompositionReviewResources();}
  const record:CompositionReviewRecord=previous?.record??{plan,workSha256,sourceSha256,material,operation,intent,executionKind,workflowPackageSha256,resources,
    directory:join(q.directory,'composition-review-'+operation),captureStartRequired:true,...(memberWorkSha256?{memberWorkSha256}:{}),
    ...(gate?.project?{workbenchProject:gate.project}:{})};
  const stores=compositionSourceStores(basis.sources);
  let sourceChecks:Array<()=>void>=[];
  const checkOriginal=()=>{
    gate?.admit();
    fixedConfig(plan);assertPrior();
    for(const executable of executables)assertExternalExecutable(executable);
    assertCompositionGit(basis.git,basis.composition);
    for(const check of sourceChecks)check();
  };
  q.registerCompositionReview(record,stores,observations,checkOriginal);
  for(const resource of resources){
    const state=await prepareResourceRequest(q.directory,Buffer.from(canonical(resource)),resource.role);
    const claimed=state.state==='prepared_not_sent'?await resourceAction(q.directory,state.id,'claim',resource.role):await resourceAction(q.directory,state.id,'lookup',resource.role);
    if(claimed.state!=='held')throw new Error('formal_composition_review_resource_unresolved');
  }
  let captureStarted=false;
  let subscription:Awaited<ReturnType<typeof observeFormalSubscription>>|undefined;
  const assertSubscription=()=>{
    if(!subscription)throw Error('formal_billing_boundary_unavailable');
    subscription.assertCurrent();
    return subscription;
  };
  const executor:Parameters<typeof runProjectIssueReview>[3]={...config,verifySubscription:executionKind==='native_capture'?
    (account,settings,usage)=>assertSubscription().verifyLive(account,settings,usage):undefined};
  const verify=async()=>{
    await gate?.refresh();
    if(q.compositionReviewState(plan.item,plan.packet)?.stopped)throw new Error('formal_composition_review_stopped_or_unresolved');
    observations=await observeOwner();
    for(const ref of resources)await resourceAction(q.directory,resourceRequestHash(ref),'lookup',ref.role);
    const latest=sameBasis(q,record);
    gate?.checkBasis(latest);
    const checks:Array<()=>void>=[];
    if(canonical(await refreshSources(q,plan,latest,checks))!==canonical({issue:material.issue,members:material.orderedComposition!.sources}))
      throw new Error('formal_composition_review_requirements_changed');
    sourceChecks=checks;
    if(executionKind==='native_capture'){
      try{
        if(!subscription||Date.now()>=subscription.renewAt){
          subscription=await observeFormalSubscription(operation,{config,configRef:plan.config,directory:q.directory,workSha256,
            candidate:{H:material.head,B:material.integration!.base,subjectSha256:plan.subjectSha256},
            authorization:{receive:authorization}},()=>{admit();checkOriginal();});
        }
        assertSubscription();
      }catch(error){admit();throw new SubscriptionInspectionError(error);}
    }
    if(!captureStarted){q.beginCompositionReviewCapture(record);captureStarted=true;}
  };
  const admit=()=>{
    gate?.admit();
    if(q.compositionReviewState(plan.item,plan.packet)?.stopped)throw new Error('formal_composition_review_stopped_or_unresolved');
  };
  try{
    await runProjectIssueReview(record.directory,material,plan.peer,executor,verify,admit,()=>{},()=>{},basis.git.objects,
      (seat,effect)=>q.compositionReviewEffect(record,stores,observations,seat,()=>{
        checkOriginal();if(executionKind==='native_capture')assertSubscription();
      },effect),
      config.executionKind==='fixture'&&plan.peer.tool!=='agy'?undefined:{objects:basis.git.objects},
      gate?.onNativeCommand?control=>gate.onNativeCommand!({operation,packet:plan.packet},control):undefined);
  }catch(error){
    const pending=q.compositionReviewState(plan.item,plan.packet);
    const refused=error instanceof Error&&error.message==='native_model_cyber_policy_refused';
    const settled=(plan.peer.tool==='agy'||refused)&&pending?.record.operation===operation&&!pending.stopped?
      await recoverCompositionReview(q,pending):null;
    if(settled&&'holdsTarget' in settled&&!settled.holdsTarget)return settled;
    throw error;
  }
  const original=await readCompositionReviewOriginal(record,q);
  if(!original)throw new Error('formal_composition_review_originals_unavailable');
  const returned=q.finishCompositionReview(record,original.result,original.assertOriginals);
  await settleCompositionReview(q,returned,original.assertOriginals);
  return inspectCompositionReview(q,plan);
}

export async function inspectCompositionReview(q:QueueStore,plan:CompositionReviewPlan){
  const saved=q.compositionReviewState(plan.item,plan.packet),archived=publicCompositionReview(saved);
  if(!saved?.result)return archived;
  let turns:CompositionReviewPartial['turns'];
  try{
    const original=await readCompositionReviewOriginal(saved.record,q);
    if(!original||canonical(original.archived)!==canonical(saved.result))
      throw new Error('formal_composition_review_originals_unavailable');
    original.assertOriginals();
    turns=original.turns;
    if(!saved.result.approved||saved.stopped)return {...archived,turns};
    if(!original.result.approved)return {...archived,turns,state:'needs_evidence',current:false,
      heldFindings:original.result.unresolvedFindings,reason:'formal_composition_review_prior_blockers'};
    const current=q.formalReceptionReview(plan.item,plan.packet,saved.record.executionKind);
    if(!current||!('own' in current))throw new Error('formal_composition_review_originals_unavailable');
    const assertCurrent=await checkCompositionSources(q,saved.record,saved.result,original);
    assertCurrent();
    return {...archived,turns,current:true};
  }catch(error){
    if(!saved.result.approved||saved.stopped)return archived;
    return {...archived,...(turns?{turns}:{}),state:'historical',current:false,
      reason:error instanceof Error?error.message:'formal_composition_review_originals_unavailable'};
  }
}

export function publicCompositionReview(state:import('./composition-review-contract.js').CompositionReviewState|null){
  if(!state)return {state:'unprepared',newModelInputs:0};
  return {operation:state.record.operation,subject:state.record.material.orderedComposition!.subject,
    workSha256:state.record.workSha256,stopped:state.stopped,holdsTarget:state.holdsTarget,knownUnsent:!!state.unstarted,result:state.result,
    ...(state.partial?{partialReview:state.partial.review,...(state.partial.turns?{partialTurns:state.partial.turns}:{}),
      ...(state.partial.unjudged?{partialUnjudged:state.partial.unjudged}:{})}:{}),
    state:state.stopped?'stopped':state.partial?.unjudged?'needs_evidence':!state.result?'pending_or_unknown':state.result.approved?'pass':'needs_evidence'};
}
