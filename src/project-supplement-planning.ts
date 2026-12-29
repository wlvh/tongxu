import type {WorkValidation,PreviousValidations} from './project-work-contract.js';
import {dirname,join} from 'node:path';
import {readdir} from 'node:fs/promises';
import {canonical} from './comparison.js';
import {hash,privateDirectory} from './snapshot.js';
import {exists,regular,processState} from './repair-workspace.js';
import {fixedGit,prepareWorkProposal,readWorkProposal,type FixedRepository} from './project-work-preparation.js';
import {reviewNeedsOwner,readRecordedRequirementReview,readProjectIssueReview,recordedIssueReviewMaterial,runProjectIssueReview,type IssueReviewCommandControl,type RelatedReviewCandidate,type ReviewMaterial} from './project-issue-review.js';
import {reviewAttempt} from './project-review-recovery.js';
import {writeFixed} from './project-work-runtime.js';
import {assertWorkEnvironmentEnded,prepareWorkEnvironment,readWorkEnvironment,type WorkEnvironment} from './project-work-environment.js';
import {withQueueRepairLock} from './queue-repair.js';
import type {SupplementReviewInput,ReviewedSupplement,SharedSupplementDecision} from './project-supplement-review.js';
import type {SupplementGroup} from './project-chat.js';
import type {AIRuntimeChoice} from './ai-settings.js';
import type {RepairConfig} from './repair.js';
import {parseDockerConfig,type DockerConfig} from './docker-sandbox.js';
import type {BoundedCodexSession} from './repair-native.js';
import {firstCodingWorkflowRevision,type CodingWorkflowPrompt} from './coding-workflow-source.js';
import {compiledSupplementId,legacySupplementMemberId} from './project-chat-contract.js';

export type SupplementPlanningSource={
  previousValidations?:PreviousValidations;input:SupplementReviewInput;source:FixedRepository;issue:{number:number;body:string;bodySha256:string;url:string};workflowPrompt?:CodingWorkflowPrompt;
  context?:SupplementPlanningContext;verification?:SupplementVerification;registeredInitialHead?:string;
};
export type SupplementVerification={executor:DockerConfig;testPlanSha256:string;imageId?:string;dependencySha256?:string|null};
export function sameSupplementEnvironment(a:SupplementVerification,b:SupplementVerification){
  const fixed=!!a.imageId&&!!b.imageId;
  return canonical({...a.executor,image:fixed?a.imageId:a.executor.image})===canonical({...b.executor,image:fixed?b.imageId:b.executor.image})&&
    (a.dependencySha256??null)===(b.dependencySha256??null);
}
export type SupplementPlanningContext=
  {kind:'shared';group:SupplementGroup;material:Array<{issue:{number:number;body:string;bodySha256:string;url?:string};head:string|null}>}
  |{kind:'member';decision:SharedSupplementDecision};
export type SharedSupplementRetainedMember={kind:'ordinary'|'formal';operation:string|null;state:'registered'|'ended';
  requestSha256?:string;requirementSha256?:string;reviewRun?:string;decisionSha256?:string;coveringCandidate:string|null};
export type SupplementEnvironmentReview=
  {kind:'shared';members:Array<{id:string;head:string;verification:SupplementVerification;retained?:SharedSupplementRetainedMember}>}
  |{kind:'member';previousDecision:SharedSupplementDecision};
function contextSuffix(context:SupplementPlanningContext){
  const guide=context.kind==='shared'
    ?'Define the common interface and failure semantics once. The validation script runs with all selected work commits combined. It must exercise the actual interaction, including the important failure, without substituting implementations or requiring either isolated member to contain the other.'
    :'Use the already reviewed shared interface decision as a fixed requirement. Confirm the obligation of this work and plan a test that runs in this work alone. The shared validation will separately test the combined interaction and its failure.';
  return '\n\n## Shared supplement coordination\n\n'+guide+'\n\n'+canonical(context);
}
export function withSupplementContext(source:SupplementPlanningSource,context:SupplementPlanningContext):SupplementPlanningSource{
  const body=source.issue.body+contextSuffix(context);
  return {...source,context,issue:{...source.issue,body,bodySha256:hash(body)}};
}
type Requirement=Pick<ReviewedSupplement,'requirement'|'acceptance'|'validation'>;
type ReturnedReview=Extract<NonNullable<Awaited<ReturnType<typeof readProjectIssueReview>>>,{state:'returned'}>;
type ReviewedVersion={recordedDigest?:string;revision:Requirement;material:Parameters<typeof readProjectIssueReview>[1];review:ReturnedReview;verification?:SupplementVerification};
function reviewSha256(version:ReviewedVersion){
  const {originalInputTruncation:_display,...review}=version.review;
  return hash(canonical({material:version.material,review}));
}
// Before rework findings were exposed to supplement authors, a successor
// was bound to the two reports without that derived list. Match the sealed
// digest exactly and use the older projection only for the saved input.
// The history and all new revisions keep the actual unresolved findings.
export function recordedRevisionInput(version:ReviewedVersion,recorded:string):ReviewedVersion{
  if(reviewSha256(version)===recorded)return version;
  const {unresolvedFindings,...prior}=version.review;
  if(!prior.approved&&!prior.recordedApproved&&unresolvedFindings?.length&&
      [prior.correctness.exchanged,prior.minimality.exchanged].some(r=>r.verdict==='REWORK_REQUIRED')){
    const old={...version,review:prior};
    if(reviewSha256(old)===recorded)return old;
  }
  throw new Error('project_supplement_review_binding_changed');
}
function canRevise({review}:ReviewedVersion){
  const verdicts=[review.correctness.exchanged.verdict,review.minimality.exchanged.verdict];
  return (verdicts.includes('REWORK_REQUIRED')||!!review.unresolvedFindings)&&!reviewNeedsOwner(review);
}
const revisionSource=(source:SupplementPlanningSource,previous?:ReviewedVersion,changedEnvironment=false)=>{
  if(source.registeredInitialHead){
    const body=source.issue.body+'\n\n## Registered starting commit for this work\n\n'+canonical({
      work:source.input.target,initialHead:source.registeredInitialHead,reviewedHead:source.input.H1
    });
    source={...source,issue:{...source.issue,body,bodySha256:hash(body)}};
  }
  if(!previous)return source;
  const purpose=changedEnvironment?'Recheck the retained requirements in the original work’s registered environment':'Amend this supplement using both complete exchanged reviews';
  const body=source.issue.body+'\n\n## '+purpose+'\n\n'+canonical({
    previousReviewSha256:reviewSha256(previous),previousRequirement:previous.revision,
    correctness:previous.review.correctness.exchanged,minimality:previous.review.minimality.exchanged,
    ...(previous.review.unresolvedFindings?{unresolvedFindings:previous.review.unresolvedFindings}:{})
  });
  return {...source,issue:{...source.issue,body,bodySha256:hash(body)}};
};
export function supplementPlanningDirectory(root:string,input:Pick<SupplementReviewInput,'requestId'|'formalBase'>){
  if(!compiledSupplementId(input.requestId)||input.formalBase!==undefined&&!/^[a-f0-9]{64}$/.test(input.formalBase))
    throw new Error('project_supplement_review_binding_changed');
  return join(root,'supplement-planning',input.requestId+(input.formalBase?'-'+input.formalBase:''));
}
async function preparationAttempt(directory:string,kind:'preparation'|'environment'='preparation'){
  const numbered=new RegExp('^'+kind+'-([2-9]\\d*|1\\d+)$');
  const entries=(await readdir(directory)).flatMap(name=>{
    if(name===kind)return [1];
    const n=numbered.exec(name)?.[1];
    return n&&Number.isSafeInteger(Number(n))?[Number(n)]:[];
  });
  const attempt=Math.max(0,...entries);
  if(kind==='environment'&&entries.length!==attempt)throw new Error('project_supplement_review_binding_changed');
  return {attempt,path:join(directory,attempt>1?kind+'-'+attempt:kind)};
}
async function unsentPreparation(path:string,verification:DockerConfig){
  if(!await exists(path))return true;
  try{
    await assertWorkEnvironmentEnded(join(path,'environment'),verification);
    const native=join(path,'native');
    if(!await exists(native))return true;
    if(await exists(join(native,'turn-1-intent.json')))return false;
    const stdin=join(native,'stdin.ndjson');
    if(await exists(stdin)){
      const wire=(await regular(stdin,16*1024*1024)).toString();
      if(wire&&!wire.endsWith('\n')||wire.trim().split('\n').filter(Boolean).some(line=>JSON.parse(line).method==='turn/start'))return false;
    }
    if(!await exists(join(native,'launch.json')))return !await exists(join(native,'process.json'));
    const process=JSON.parse((await regular(join(native,'process.json'))).toString());
    const exit=JSON.parse((await regular(join(native,'exit.json'))).toString());
    return process.status==='spawn_attempted'&&Number.isSafeInteger(process.pid)&&process.pid>0&&
      processState(process.pid)==='ended'&&await exists(stdin)&&(Number.isInteger(exit.code)||typeof exit.signal==='string');
  }catch{return false;}
}
async function assertReviewedPreparation(directory:string,source:SupplementPlanningSource,previous?:ReviewedVersion){
  if(source.previousValidations||source.context||previous){
    const actual=JSON.parse((await regular(join(directory,'input.json'),512*1024)).toString());
    if(canonical(actual.previousValidations)!==canonical(source.previousValidations)||canonical(actual.issue)!==canonical(source.issue)||
       actual.userGoal!==source.input.text||canonical(actual.workflowPrompt)!==canonical(source.workflowPrompt))throw new Error('project_supplement_review_binding_changed');
  }
}
function reviewedMaterial(source:SupplementPlanningSource,revision:Requirement,environment?:WorkEnvironment,
  historical=false,sharedMembers?:Extract<SupplementEnvironmentReview,{kind:'shared'}>['members']){
  if(revision.validation.replaces?.some(change=>!source.previousValidations?.definitions.some(def=>def.ref===change.ref)))throw new Error('project_supplement_validation_replacement_changed');
  const selected=historical?undefined:source.verification;
  if(selected&&(!environment||environment.configurationSha256!==hash(canonical(selected.executor))||selected.imageId&&environment.imageId!==selected.imageId))
    throw new Error('project_supplement_test_environment_changed');
  const validationEnvironment=selected&&environment?{registeredTestPlanSha256:selected.testPlanSha256,
    configurationSha256:environment.configurationSha256,imageId:environment.imageId,nodePath:selected.executor.node,
    dependencySha256:selected.dependencySha256??null,observed:environment.observed}:undefined;
  const sharedValidationMembers=sharedMembers?.map(({id,head,verification,retained})=>({id,head,imageId:verification.imageId,
    registeredTestPlanSha256:verification.testPlanSha256,configurationSha256:hash(canonical(verification.executor)),
    nodePath:verification.executor.node,dependencySha256:verification.dependencySha256??null,...(retained?{retained}:{})}));
  const body=source.issue.body+'\n\n## 追加要求和验收版本\n\n'+canonical({input:source.input,
    ...(source.previousValidations?{previousValidations:source.previousValidations}:{}),...(validationEnvironment?{validationEnvironment}:{}),
    ...(sharedValidationMembers?{sharedValidationMembers}:{}),...revision});
  return {revision,...(selected&&environment?{verification:{...selected,imageId:environment.imageId}}:{}),
    material:{work:source.input.target.source,repository:source.input.repository,head:source.input.H1,goal:source.input.text,
    ...(source.workflowPrompt&&source.workflowPrompt.revision!==firstCodingWorkflowRevision?{workflowRevision:source.workflowPrompt.revision}:{}),
    issue:{number:source.issue.number,body,bodySha256:hash(body),url:source.issue.url}}};
};
async function readRequirementReview(directory:string,reviewed:Omit<ReviewedVersion,'review'>,history:boolean){
  const review=history?await readRecordedRequirementReview(directory,reviewed.material,true):
    await readProjectIssueReview(directory,reviewed.material,undefined,undefined,true);
  if(review?.state!=='returned')return {state:review?.state??(await exists(directory)?'pending_or_unknown' as const:'ready_to_retry' as const),
    ...(review?.reason?{reason:review.reason}:{}),...(review?.state==='refused'?{refusal:review.refusal}:{})};
  return {state:'returned' as const,...reviewed,review};
}
const requirement=(proposal:{goal:string;acceptance:string[];validation:WorkValidation}):Requirement=>
  ({requirement:proposal.goal,acceptance:proposal.acceptance,validation:proposal.validation});
async function environmentTree(source:SupplementPlanningSource){
  const tree=(await fixedGit(source.source,['rev-parse','--verify',source.source.H+'^{tree}'])).toString().trim();
  if(!/^[a-f0-9]{40}$/.test(tree))throw new Error('project_supplement_review_binding_changed');
  return tree;
}
async function reviewEnvironment(directory:string,source:SupplementPlanningSource){
  const attempt=await preparationAttempt(directory,'environment'),H=source.source.H,T=await environmentTree(source);
  const executor=source.verification?.executor;
  if(!executor)throw new Error('project_shared_supplement_test_environment_changed');
  for(let index=1;index<attempt.attempt;index++){
    const earlier=join(directory,index===1?'environment':'environment-'+index);
    if(await exists(join(earlier,'observation.json')))throw new Error('project_supplement_review_binding_changed');
    await assertWorkEnvironmentEnded(earlier,executor);
  }
  if(await exists(join(attempt.path,'observation.json')))
    return {...attempt,H,T,environment:await readWorkEnvironment(attempt.path,H,T)};
  if(attempt.attempt)await assertWorkEnvironmentEnded(attempt.path,executor);
  return {...attempt,H,T,environment:null};
}
async function readVersion(directory:string,source:SupplementPlanningSource,verification?:DockerConfig,previous?:ReviewedVersion,
  changedEnvironment=false,environmentReview?:SupplementEnvironmentReview,recorded=false){
  const request=revisionSource(source,previous,changedEnvironment);
  const review=join(directory,'review');
  if(environmentReview&&previous&&(previous.review.approved||environmentReview.kind==='shared')){
    try{
      const {environment}=await reviewEnvironment(directory,source);
      if(!environment)return {state:await exists(review)?'pending_or_unknown' as const:'ready_to_retry' as const};
      return readRequirementReview(review,reviewedMaterial(request,previous.revision,environment,false,
        environmentReview.kind==='shared'?environmentReview.members:undefined),recorded);
    }catch{return {state:'pending_or_unknown' as const};}
  }
  const preparation=await preparationAttempt(directory),proposal=await readWorkProposal(preparation.path,request.source).catch(()=>null);
  const executor=source.verification?.executor??verification;
  if(!proposal){
    const retry=executor&&!await exists(join(directory,'review'))&&await unsentPreparation(preparation.path,executor);
    return {state:retry?'ready_to_retry' as const:'pending_or_unknown' as const};
  }
  if(!proposal.ready||proposal.validationProblem){
    if(executor&&preparation.attempt===1&&proposal.validationProblem==='project_work_validation_esm_syntax_required'&&
       !await exists(review)){
      await assertReviewedPreparation(preparation.path,request,previous);
      return {state:'ready_to_retry' as const,reason:'project_supplement_validation_syntax_correction_available'};
    }
    return {state:'awaiting_requirements' as const};
  }
  await assertReviewedPreparation(preparation.path,request,previous);
  const revision=requirement(proposal.proposal);
  let reviewed=reviewedMaterial(request,revision,proposal.validationEnvironment);
  if(previous&&!changedEnvironment&&canonical(previous.revision)===canonical(revision))return {state:'awaiting_requirements' as const};
  if(reviewed.verification&&await exists(review)){
    // A registered Docker executor predates binding its image in both seats'
    // inputs. Authenticate only the exact old envelope and its own captures.
    const historical=reviewedMaterial(request,revision,undefined,true);
    const recorded=await recordedIssueReviewMaterial(review).catch(()=>null);
    if(canonical(recorded)===canonical(historical.material))reviewed=historical;
  }
  return readRequirementReview(review,reviewed,recorded);
}
async function requirementVersions(directory:string,source:SupplementPlanningSource,verification?:DockerConfig,recorded=false){
  const folders=(await readdir(directory)).filter(name=>name.startsWith('requirement-'));
  let path=directory,previous:ReviewedVersion|undefined,changedEnvironment=false,environmentReview:SupplementEnvironmentReview|undefined;
  const history:ReviewedVersion[]=[];
  for(let version=2;version<=folders.length+1;version++){
    const name='requirement-'+version;
    if(!folders.includes(name))throw new Error('project_supplement_review_binding_changed');
    const observed=await legacyEnvironment(path,source),result=await readVersion(path,source,observed?.executor??verification,previous,changedEnvironment,environmentReview,recorded);
    if(result.state!=='returned')throw new Error('project_supplement_review_binding_changed');
    const next=join(directory,name);
    await privateDirectory(next,false);
    const raw=(await regular(join(next,'previous.json'),1024*1024)).toString(),saved=JSON.parse(raw),nextSource=saved.source as SupplementPlanningSource|undefined;
    const registeredInitialHead=saved.registeredInitialHead;
    const predecessor=recordedRevisionInput(result,saved.reviewSha256);
    const sharedRetry=environmentReview?.kind==='shared'&&canRevise(result)&&nextSource&&samePlanningSource(source,nextSource)&&
      canonical(source.verification)===canonical(nextSource.verification)&&canonical(environmentReview)===canonical(saved.environmentReview);
    if(!sharedRetry&&(environmentReview?.kind==='shared'||environmentReview&&saved.environmentReview))throw new Error('project_supplement_review_binding_changed');
    environmentReview=saved.environmentReview;
    changedEnvironment=!!nextSource&&(!environmentReview||result.review.approved||!!sharedRetry);
    if(registeredInitialHead!==undefined&&(source.registeredInitialHead||nextSource?.registeredInitialHead||
         typeof registeredInitialHead!=='string'||!/^[a-f0-9]{40}$/.test(registeredInitialHead))||
       raw!==canonical({reviewSha256:reviewSha256(predecessor),...(nextSource?{source:nextSource}:{}),...(environmentReview?{environmentReview}:{}),
         ...(registeredInitialHead===undefined?{}:{registeredInitialHead})})||
       (environmentReview?!(sharedRetry||nextSource&&canReviewEnvironment(source,result,nextSource,environmentReview)):
         nextSource?!legacyEnvironmentChanged(source,observed,nextSource.verification)||!samePlanningSource(source,nextSource):!canRevise(result)))
      throw new Error('project_supplement_review_binding_changed');
    history.push({...result,recordedDigest:saved.reviewSha256});previous=predecessor;path=next;
    if(nextSource)source=nextSource;
    if(registeredInitialHead!==undefined)source={...source,registeredInitialHead};
  }
  const observed=await legacyEnvironment(path,source);
  return {path,source,observed,changedEnvironment,environmentReview,previous,history,version:folders.length+1,
    result:await readVersion(path,source,observed?.executor??verification,previous,changedEnvironment,environmentReview,recorded)};
}
async function readPlanning(root:string,input:SupplementReviewInput,verification?:DockerConfig,recorded=false){
  const directory=supplementPlanningDirectory(root,input),ref=join(directory,'request.json');
  if(!await exists(ref))return null;
  const request=JSON.parse((await regular(ref,1024*1024)).toString()) as SupplementPlanningSource;
  if(canonical(request.input)!==canonical(input))throw new Error('project_supplement_review_binding_changed');
  return requirementVersions(directory,request,verification,recorded);
}
/** Legacy attempts may have recorded an executor before the request included
 * it. Use the original candidate-local Docker launch for readback. */
async function legacyEnvironment(directory:string,source:SupplementPlanningSource){
  if(source.verification)return source.verification;
  const attempt=await preparationAttempt(directory);
  const path=join(attempt.path,'environment','runtime','probe','execution.json');
  if(!await exists(path))return undefined;
  const {config,imageId}=JSON.parse((await regular(path)).toString()).connection;
  return {executor:parseDockerConfig(config),imageId:typeof imageId==='string'&&/^sha256:[a-f0-9]{64}$/.test(imageId)?imageId:undefined};
}
function legacyEnvironmentChanged(source:SupplementPlanningSource,observed?:{executor:DockerConfig;imageId?:string},selected?:SupplementVerification){
  return !source.verification&&!!observed&&!!selected&&(canonical(observed.executor)!==canonical(selected.executor)||
    !!observed.imageId&&!!selected.imageId&&observed.imageId!==selected.imageId);
}
function samePlanningSource(a:SupplementPlanningSource,b:SupplementPlanningSource){
  const {verification:av,previousValidations:ap,registeredInitialHead:ah,...left}=a,
    {verification:bv,previousValidations:bp,registeredInitialHead:bh,...right}=b;
  return canonical(left)===canonical(right)&&(!ap||canonical(ap)===canonical(bp))&&(!ah||ah===bh);
}
function beforeContext(source:SupplementPlanningSource){
  if(!source.context)return source;
  const suffix=contextSuffix(source.context),{context:_,...base}=source;
  if(!source.issue.body.endsWith(suffix)||hash(source.issue.body)!==source.issue.bodySha256)
    throw new Error('project_supplement_review_binding_changed');
  const body=source.issue.body.slice(0,-suffix.length);
  return {...base,issue:{...source.issue,body,bodySha256:hash(body)}};
}
const fixedImage=(value:SupplementVerification|undefined)=>!!value&&/^sha256:[a-f0-9]{64}$/.test(value.imageId??'');
function sameSharedRequirement(a:SharedSupplementDecision,b:SharedSupplementDecision){
  return canonical([a.group,a.requirement,a.acceptance,a.validation])===canonical([b.group,b.requirement,b.acceptance,b.validation]);
}
function canReviewEnvironment(original:SupplementPlanningSource,result:ReviewedVersion,selected:SupplementPlanningSource,recheck:SupplementEnvironmentReview){
  if(!selected.verification||!fixedImage(selected.verification))return false;
  if(recheck.kind==='member')return (result.review.approved||canRevise(result))&&original.context?.kind==='member'&&selected.context?.kind==='member'&&
    canonical(original.context.decision)===canonical(recheck.previousDecision)&&
    selected.context.decision.inputSha256!==recheck.previousDecision.inputSha256&&
    sameSharedRequirement(recheck.previousDecision,selected.context.decision)&&
    samePlanningSource(beforeContext(original),beforeContext(selected));
  if(recheck.kind!=='shared'||!result.review.approved||original.context?.kind!=='shared'||result.verification?.imageId||
     !samePlanningSource(original,selected))return false;
  const {group,material}=original.context;
  return recheck.members.length===group.members.length&&recheck.members.every(({id,head,verification},index)=>
    id===group.members[index]?.id&&/^[a-f0-9]{40}$/.test(head)&&(!material[index]?.head||head===material[index]?.head)&&
    fixedImage(verification)&&sameSupplementEnvironment(verification,selected.verification!)&&
    (id!==group.anchor||head===original.input.H1&&canonical(verification)===canonical(selected.verification)));
}
const reviewStatus=(result:ReviewedVersion)=>({state:'returned' as const,approved:result.review.approved,
  initial:{openai:result.review.correctness.initial,moonshot:result.review.minimality.initial},
  openai:result.review.correctness.exchanged,moonshot:result.review.minimality.exchanged,executionKind:result.review.executionKind,
  ...(result.review.minimality.company?{impactCompany:result.review.minimality.company}:{}),
  reviewSha256:result.recordedDigest??reviewSha256(result),candidateH:result.material.head,canRevise:canRevise(result),
  ...(result.review.originalInputTruncation?{originalInputTruncation:true as const}:{}),
  ...(result.review.unresolvedFindings?{unresolvedFindings:result.review.unresolvedFindings,reason:result.review.reason}:{})});
function planningStatus(versions:NonNullable<Awaited<ReturnType<typeof readPlanning>>>,selected?:SupplementVerification,
  recheck?:SupplementEnvironmentReview){
  const {result,version,history}=versions;
  const environmentChanged=result.state==='returned'&&legacyEnvironmentChanged(versions.source,versions.observed,selected);
  const requiresSharedEnvironment=result.state==='returned'&&result.review.approved&&versions.source.context?.kind==='shared'&&!result.verification?.imageId;
  const requiresMemberReview=result.state==='returned'&&result.review.approved&&recheck?.kind==='member'&&
    versions.source.context?.kind==='member'&&canonical(versions.source.context.decision)===canonical(recheck.previousDecision);
  return {...(result.state==='returned'?reviewStatus(result):{state:result.state,...('reason' in result?{reason:result.reason}:{}),
    ...('refusal' in result&&result.refusal?{refusal:result.refusal}:{})}),version,
    ...(versions.source.context?.kind==='member'?{memberDecisionSha256:versions.source.context.decision.inputSha256}:{}),
    ...(environmentChanged?{approved:false,canRevise:true,environmentChanged:true}:{}),
    ...(requiresSharedEnvironment||requiresMemberReview?{approved:false,recordedApproved:true,canRevise:true,environmentRecheck:true}:{}),
    ...(history.length?{history:history.map(reviewStatus)}:{})};
}
export async function supplementPlanningStatus(root:string,input:SupplementReviewInput,verification:DockerConfig,selected?:SupplementVerification,
  recheck?:SupplementEnvironmentReview){
  const versions=await readPlanning(root,input,verification,true);
  return versions?planningStatus(versions,selected,recheck):null;
}
function approvedRequirement(result:NonNullable<Awaited<ReturnType<typeof readPlanning>>>['result'],executionKind:string,shared?:SharedSupplementDecision):ReviewedSupplement|null{
  if(result.state!=='returned'||!result.review.approved||result.review.executionKind!==executionKind)return null;
  const {review,revision,material}=result;
  const replies=[review.correctness,review.minimality].flatMap((p,index)=>[
    {seat:index?'minimality':'completion',sessionId:p.sessionId,sha256:hash(canonical(p.initial))},
    {seat:index?'minimality-exchange':'completion-exchange',sessionId:p.sessionId,sha256:hash(canonical(p.exchanged))}
  ]);
  return {inputSha256:material.issue.bodySha256,reviewRun:hash(canonical({material,replies})),...revision,replies,
    ...(shared?{shared}:{})};
}
export async function readPlannedSupplement(root:string,input:SupplementReviewInput,executionKind:string,context?:SupplementPlanningContext,verification?:SupplementVerification,
  freezeEnvironment=false):Promise<ReviewedSupplement|null>{
  const planning=await readPlanning(root,input);
  if(!planning||canonical(planning.source.context??null)!==canonical(context??null))return null;
  if(verification&&planning.source.verification&&canonical(verification)!==canonical(planning.source.verification))
    throw new Error('project_supplement_test_environment_changed');
  if(legacyEnvironmentChanged(planning.source,planning.observed,verification))throw new Error('project_supplement_test_environment_changed');
  const approved=approvedRequirement(planning.result,executionKind,context?.kind==='member'?context.decision:undefined);
  if(!freezeEnvironment||!approved)return approved;
  const environment=planning.result.state==='returned'?planning.result.verification:undefined;
  return environment?.imageId?{...approved,validationEnvironment:{...environment,imageId:environment.imageId}}:null;
}
export async function readSharedSupplementPlanning(root:string,group:SupplementGroup,verification:DockerConfig,executionKind:string,recorded=false){
  if(!group.anchor)return null;
  const requestId='supplement-'+group.id,path=join(supplementPlanningDirectory(root,{requestId}),'request.json');
  if(!await exists(path))return null;
  const original=JSON.parse((await regular(path,1024*1024)).toString()) as SupplementPlanningSource;
  if(original.input.requestId!==requestId||original.input.text!==group.text||original.input.formalBase||original.context?.kind!=='shared'||
     canonical(original.context.group)!==canonical(group)||
     canonical(group.members.find(member=>member.id===group.anchor)?.target)!==canonical(original.input.target))
    throw new Error('project_shared_supplement_binding_changed');
  const versions=await requirementVersions(dirname(path),original,verification,recorded),status=planningStatus(versions);
  const context=versions.source.context;
  const missingCandidateMembers=status.state==='awaiting_requirements'&&context?.kind==='shared'
    ?group.members.filter((_,index)=>context.material[index]?.head===null).map(member=>member.id):[];
  const approved=approvedRequirement(versions.result,executionKind);
  if(approved?.validation.replaces?.length)throw new Error('project_shared_supplement_binding_changed');
  const currentVerification=versions.result.state==='returned'?versions.result.verification:undefined;
  const oldReview=versions.environmentReview?.kind==='shared'?versions.history.findLast(value=>value.review.approved&&!value.verification?.imageId):undefined;
  const historical=oldReview?approvedRequirement({state:'returned',...oldReview},executionKind):!currentVerification?.imageId?approved:null;
  return {input:original.input,source:versions.source,status:{...status,...(missingCandidateMembers.length?{missingCandidateMembers}:{})},verification:currentVerification,
    environmentReview:versions.environmentReview?.kind==='shared'?versions.environmentReview:undefined,
    historicalDecision:historical?{...historical,group}:null,
    decision:approved&&currentVerification?.imageId?{...approved,group} as SharedSupplementDecision:null};
}
export async function planAndReviewSupplement(root:string,source:SupplementPlanningSource,peer:AIRuntimeChoice,config:RepairConfig,verification:DockerConfig,
  check:()=>Promise<void>,admit:()=>void,stopped:()=>boolean,onSession:(s:BoundedCodexSession)=>void,onPeer:(stop:()=>Promise<void>)=>void,
  revise?:string,recheck?:SupplementEnvironmentReview,onNativeCommand?:(control:IssueReviewCommandControl,H:string)=>void,
  related?:RelatedReviewCandidate[]){
  const directory=supplementPlanningDirectory(root,source.input);
  const receipt=source.input.requestId.slice('supplement-'.length);
  // Older shared members keep their compact receipt IDs in all saved evidence.
  const operation=legacySupplementMemberId(receipt)
    ?receipt.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5')
    :receipt;
  return withQueueRepairLock(join(root,'supplement-planning'),operation,async()=>{
    await check();await privateDirectory(directory,!await exists(directory));
    const path=join(directory,'request.json');
    const saved=await exists(path)?JSON.parse((await regular(path,1024*1024)).toString()) as SupplementPlanningSource:source;
    await writeFixed(path,canonical(saved));
    const versions=await requirementVersions(directory,saved,verification),original=versions.source;
    const proposed=source,selected=proposed.verification,executor=selected?.executor??verification;
    const mismatch=legacyEnvironmentChanged(original,versions.observed,selected);
    const reviewingAgain=versions.environmentReview?.kind==='shared'&&versions.result.state==='returned'&&canRevise(versions.result)&&
      canonical(versions.environmentReview)===canonical(recheck)&&samePlanningSource(original,proposed)&&
      canonical(original.verification)===canonical(selected);
    const addingProof=!!revise&&!!recheck&&versions.result.state==='returned'&&
      (reviewingAgain||canReviewEnvironment(original,versions.result,proposed,recheck));
    if(!addingProof){
      if(!samePlanningSource(original,proposed))throw new Error('project_supplement_review_binding_changed');
      if(original.verification&&canonical(original.verification)!==canonical(selected))throw new Error('project_supplement_test_environment_changed');
      if(mismatch&&!revise)throw new Error('project_supplement_test_environment_changed');
    }
    source=original;
    let current=versions.path,prior=versions.previous,changedEnvironment=versions.changedEnvironment,environmentReview=versions.environmentReview;
    const review=(material:ReviewMaterial)=>runProjectIssueReview(join(current,'review'),material,peer,config,check,admit,onSession,onPeer,undefined,undefined,
      config.executionKind==='fixture'&&peer.tool!=='agy'?undefined:{
        objects:source.source.path,reachableHistory:true,...(related?.length?{related}:{})
      },
      onNativeCommand?control=>onNativeCommand(control,material.head):undefined);
    if(revise){
      if(environmentReview?.kind==='shared'&&!reviewingAgain||versions.result.state!=='returned'||!addingProof&&!mismatch&&!canRevise(versions.result)||
         reviewSha256(versions.result)!==revise)return {state:versions.result.state};
      environmentReview=undefined;
      if(addingProof){
        const run=await reviewAttempt(join(current,'review'));
        if(!run)throw new Error('project_issue_review_original_unknown');
        run.assertReturnedEnded();
        environmentReview=recheck;
      }
      prior=versions.result;current=join(directory,'requirement-'+(versions.version+1));
      await privateDirectory(current,true);
      changedEnvironment=mismatch||addingProof&&(prior.review.approved||reviewingAgain);
      if(addingProof||mismatch)source=proposed;
      const registeredInitialHead=!source.registeredInitialHead?proposed.registeredInitialHead:undefined;
      await writeFixed(join(current,'previous.json'),canonical({reviewSha256:revise,...(addingProof||mismatch?{source}:{}),
        ...(environmentReview?{environmentReview}:{}),...(registeredInitialHead===undefined?{}:{registeredInitialHead})}));
      if(registeredInitialHead!==undefined)source={...source,registeredInitialHead};
    }else if(versions.result.state!=='ready_to_retry')return {state:versions.result.state};
    if(environmentReview&&canonical(environmentReview)!==canonical(recheck))
      throw new Error('project_supplement_review_binding_changed');
    if(environmentReview&&prior&&(prior.review.approved||environmentReview.kind==='shared')){
      const observed=await reviewEnvironment(current,source);
      if(!observed.environment&&await exists(join(current,'review')))throw new Error('project_issue_review_original_unknown');
      const next=observed.attempt?join(current,'environment-'+(observed.attempt+1)):observed.path;
      const environment=observed.environment??await prepareWorkEnvironment(executor,next,observed.H,observed.T,
        {refresh:check,expectedImage:selected!.imageId,start:effect=>{admit();effect();}});
      const {material}=reviewedMaterial(revisionSource(source,prior,changedEnvironment),prior.revision,environment,false,
        environmentReview.kind==='shared'?environmentReview.members:undefined);
      await review(material);
      return {state:'returned'};
    }
    source=revisionSource(source,prior,changedEnvironment);
    const previous=await preparationAttempt(current);
    let preparedDirectory=previous.path;
    let prepared=await readWorkProposal(preparedDirectory,source.source).catch(()=>null);
    const firstDirectory=join(current,'preparation');
    const first=previous.attempt===1?prepared:!prepared&&previous.attempt>1?
      await readWorkProposal(firstDirectory,source.source).catch(()=>null):null;
    const correctSyntax=first?.validationProblem==='project_work_validation_esm_syntax_required'&&
      !await exists(join(current,'review'));
    if(!prepared||correctSyntax){
      if(correctSyntax){
        await assertReviewedPreparation(firstDirectory,source,prior);
        for(let index=2;index<=previous.attempt;index++)
          if(!await unsentPreparation(join(current,'preparation-'+index),executor))throw new Error('project_supplement_original_preparation_unknown');
      }else if(!await unsentPreparation(previous.path,executor))throw new Error('project_supplement_original_preparation_unknown');
      const attempt=previous.attempt?join(current,'preparation-'+(previous.attempt+1)):previous.path;
      preparedDirectory=attempt;
      prepared=await prepareWorkProposal({source:source.source,issue:source.issue,goal:source.input.text,directory:attempt,
        config,verification:executor,expectedImage:selected?.imageId,check,stopped,onSession,workflowPrompt:source.workflowPrompt,
        previousValidations:source.previousValidations,...(correctSyntax?{previous:{directory:firstDirectory,source:source.source,
          issue:source.issue,goal:source.input.text}}:{})});
    }
    if(!prepared.ready||prepared.validationProblem)return {state:'awaiting_requirements'};
    await assertReviewedPreparation(preparedDirectory,source,prior);
    const revision=requirement(prepared.proposal),{material}=reviewedMaterial(source,revision,prepared.validationEnvironment);
    if(prior&&!changedEnvironment&&canonical(prior.revision)===canonical(revision))return {state:'awaiting_requirements'};
    await review(material);
    return {state:'returned'};
  });
}
