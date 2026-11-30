import type {WorkValidation,PreviousValidations} from './project-work-contract.js';
import {dirname,join} from 'node:path';
import {readdir} from 'node:fs/promises';
import {canonical} from './comparison.js';
import {hash,privateDirectory} from './snapshot.js';
import {exists,regular,processState} from './repair-workspace.js';
import {prepareWorkProposal,readWorkProposal,type FixedRepository} from './project-work-preparation.js';
import {readProjectIssueReview,runProjectIssueReview} from './project-issue-review.js';
import {writeFixed} from './project-work-runtime.js';
import {assertWorkEnvironmentEnded,type WorkEnvironment} from './project-work-environment.js';
import {withQueueRepairLock} from './queue-repair.js';
import type {SupplementReviewInput,ReviewedSupplement,SharedSupplementDecision} from './project-supplement-review.js';
import type {SupplementGroup} from './project-chat.js';
import type {AIRuntimeChoice} from './ai-settings.js';
import type {RepairConfig} from './repair.js';
import {parseDockerConfig,type DockerConfig} from './docker-sandbox.js';
import type {BoundedCodexSession} from './repair-native.js';
import {firstCodingWorkflowRevision,type CodingWorkflowPrompt} from './coding-workflow-source.js';

export type SupplementPlanningSource={
  previousValidations?:PreviousValidations;input:SupplementReviewInput;source:FixedRepository;issue:{number:number;body:string;bodySha256:string;url:string};workflowPrompt:CodingWorkflowPrompt;
  context?:SupplementPlanningContext;verification?:SupplementVerification;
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
export function withSupplementContext(source:SupplementPlanningSource,context:SupplementPlanningContext):SupplementPlanningSource{
  const guide=context.kind==='shared'
    ?'Define the common interface and failure semantics once. The validation script runs with all selected work commits combined. It must exercise the actual interaction, including the important failure, without substituting implementations or requiring either isolated member to contain the other.'
    :'Use the already reviewed shared interface decision as a fixed requirement. Confirm the obligation of this work and plan a test that runs in this work alone. The shared validation will separately test the combined interaction and its failure.';
  const body=source.issue.body+'\n\n## Shared supplement coordination\n\n'+guide+'\n\n'+canonical(context);
  return {...source,context,issue:{...source.issue,body,bodySha256:hash(body)}};
}
type Requirement=Pick<ReviewedSupplement,'requirement'|'acceptance'|'validation'>;
type ReturnedReview=Extract<NonNullable<Awaited<ReturnType<typeof readProjectIssueReview>>>,{state:'returned'}>;
type ReviewedVersion={revision:Requirement;material:Parameters<typeof readProjectIssueReview>[1];review:ReturnedReview};
function reviewSha256(version:ReviewedVersion){
  return hash(canonical({material:version.material,review:version.review}));
}
function canRevise({review}:ReviewedVersion){
  const verdicts=[review.correctness.exchanged.verdict,review.minimality.exchanged.verdict];
  return verdicts.includes('REWORK_REQUIRED')&&!verdicts.includes('OWNER_DECISION_REQUIRED');
}
const revisionSource=(source:SupplementPlanningSource,previous?:ReviewedVersion)=>{
  if(!previous)return source;
  const body=source.issue.body+'\n\n## Amend this supplement using both complete exchanged reviews\n\n'+canonical({
    previousReviewSha256:reviewSha256(previous),previousRequirement:previous.revision,
    correctness:previous.review.correctness.exchanged,minimality:previous.review.minimality.exchanged
  });
  return {...source,issue:{...source.issue,body,bodySha256:hash(body)}};
};
export function supplementPlanningDirectory(root:string,input:Pick<SupplementReviewInput,'requestId'|'formalBase'>){
  if(!/^supplement-[a-f0-9-]{36}$/.test(input.requestId)||input.formalBase!==undefined&&!/^[a-f0-9]{64}$/.test(input.formalBase))
    throw new Error('project_supplement_review_binding_changed');
  return join(root,'supplement-planning',input.requestId+(input.formalBase?'-'+input.formalBase:''));
}
async function preparationAttempt(directory:string){
  const entries=(await readdir(directory)).flatMap(name=>{
    if(name==='preparation')return [1];
    const n=/^preparation-([2-9]\d*|1\d+)$/.exec(name)?.[1];
    return n&&Number.isSafeInteger(Number(n))?[Number(n)]:[];
  });
  const attempt=Math.max(0,...entries);
  return {attempt,path:join(directory,attempt>1?'preparation-'+attempt:'preparation')};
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
const reviewedMaterial=async(directory:string,source:SupplementPlanningSource,proposal:{goal:string;acceptance:string[];validation:WorkValidation},
  environment?:WorkEnvironment,previous?:ReviewedVersion)=>{
  if(source.previousValidations||source.context||previous){
    const actual=JSON.parse((await regular(join(directory,'input.json'),512*1024)).toString());
    if(canonical(actual.previousValidations)!==canonical(source.previousValidations)||canonical(actual.issue)!==canonical(source.issue)||
       actual.userGoal!==source.input.text||canonical(actual.workflowPrompt)!==canonical(source.workflowPrompt))throw new Error('project_supplement_review_binding_changed');
  }
  if(proposal.validation.replaces?.some(change=>!source.previousValidations?.definitions.some(def=>def.ref===change.ref)))throw new Error('project_supplement_validation_replacement_changed');
  const revision={requirement:proposal.goal,acceptance:proposal.acceptance,validation:proposal.validation};
  const selected=source.verification;
  if(selected&&(!environment||environment.configurationSha256!==hash(canonical(selected.executor))||selected.imageId&&environment.imageId!==selected.imageId))
    throw new Error('project_supplement_test_environment_changed');
  const validationEnvironment=selected&&environment?{registeredTestPlanSha256:selected.testPlanSha256,
    configurationSha256:environment.configurationSha256,imageId:environment.imageId,nodePath:selected.executor.node,
    dependencySha256:selected.dependencySha256??null,observed:environment.observed}:undefined;
  const body=source.issue.body+'\n\n## 追加要求和验收版本\n\n'+canonical({input:source.input,
    ...(source.previousValidations?{previousValidations:source.previousValidations}:{}),...(validationEnvironment?{validationEnvironment}:{}),...revision});
  return {revision,material:{work:source.input.target.source,repository:source.input.repository,head:source.input.H1,goal:source.input.text,
    ...(source.workflowPrompt.revision!==firstCodingWorkflowRevision?{workflowRevision:source.workflowPrompt.revision}:{}),
    issue:{number:source.issue.number,body,bodySha256:hash(body),url:source.issue.url}}};
};
async function readVersion(directory:string,source:SupplementPlanningSource,verification?:DockerConfig,previous?:ReviewedVersion){
  const request=revisionSource(source,previous);
  const preparation=await preparationAttempt(directory),proposal=await readWorkProposal(preparation.path,request.source).catch(()=>null);
  const executor=source.verification?.executor??verification;
  if(!proposal){
    const retry=executor&&!await exists(join(directory,'review'))&&await unsentPreparation(preparation.path,executor);
    return {state:retry?'ready_to_retry' as const:'pending_or_unknown' as const};
  }
  if(!proposal.ready||proposal.validationProblem)return {state:'awaiting_requirements' as const};
  const {revision,material}=await reviewedMaterial(preparation.path,request,proposal.proposal,proposal.validationEnvironment,previous);
  if(previous&&canonical(previous.revision)===canonical(revision))return {state:'awaiting_requirements' as const};
  const review=await readProjectIssueReview(join(directory,'review'),material);
  if(review?.state!=='returned')return {state:review?.state??(await exists(join(directory,'review'))?'pending_or_unknown' as const:'ready_to_retry' as const)};
  return {state:'returned' as const,revision,material,review};
}
async function requirementVersions(directory:string,source:SupplementPlanningSource,verification?:DockerConfig){
  const folders=(await readdir(directory)).filter(name=>name.startsWith('requirement-'));
  let path=directory,previous:ReviewedVersion|undefined;
  const history:ReviewedVersion[]=[];
  for(let version=2;version<=folders.length+1;version++){
    const name='requirement-'+version;
    if(!folders.includes(name))throw new Error('project_supplement_review_binding_changed');
    const result=await readVersion(path,source,verification,previous);
    if(result.state!=='returned'||!canRevise(result))throw new Error('project_supplement_review_binding_changed');
    history.push(result);previous=result;path=join(directory,name);
    await privateDirectory(path,false);
    if((await regular(join(path,'previous.json'))).toString()!==canonical({reviewSha256:reviewSha256(result)}))
      throw new Error('project_supplement_review_binding_changed');
  }
  return {path,previous,history,version:folders.length+1,result:await readVersion(path,source,verification,previous)};
}
async function readPlanning(root:string,input:SupplementReviewInput,verification?:DockerConfig){
  const directory=supplementPlanningDirectory(root,input),ref=join(directory,'request.json');
  if(!await exists(ref))return null;
  const request=JSON.parse((await regular(ref,1024*1024)).toString()) as SupplementPlanningSource;
  if(canonical(request.input)!==canonical(input))throw new Error('project_supplement_review_binding_changed');
  return {...await requirementVersions(directory,request,await legacyExecutor(directory,request,verification)),source:request};
}
/** Legacy attempts may have recorded an executor before the request included
 * it. Use the original candidate-local Docker launch for readback. */
async function legacyExecutor(directory:string,source:SupplementPlanningSource,fallback?:DockerConfig){
  if(source.verification)return source.verification.executor;
  const version=1+(await readdir(directory)).filter(name=>name.startsWith('requirement-')).length;
  const attempt=await preparationAttempt(version===1?directory:join(directory,'requirement-'+version));
  const path=join(attempt.path,'environment','runtime','probe','execution.json');
  if(!await exists(path))return fallback;
  return parseDockerConfig(JSON.parse((await regular(path)).toString()).connection.config);
}
const reviewStatus=(result:ReviewedVersion)=>({state:'returned' as const,approved:result.review.approved,
  openai:result.review.correctness.exchanged,moonshot:result.review.minimality.exchanged,executionKind:result.review.executionKind,
  reviewSha256:reviewSha256(result),canRevise:canRevise(result)});
function planningStatus(versions:NonNullable<Awaited<ReturnType<typeof readPlanning>>>){
  const {result,version,history}=versions;
  return {...(result.state==='returned'?reviewStatus(result):{state:result.state}),version,
    ...(history.length?{history:history.map(reviewStatus)}:{})};
}
export async function supplementPlanningStatus(root:string,input:SupplementReviewInput,verification:DockerConfig){
  const versions=await readPlanning(root,input,verification);
  return versions?planningStatus(versions):null;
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
export async function readPlannedSupplement(root:string,input:SupplementReviewInput,executionKind:string,context?:SupplementPlanningContext,verification?:SupplementVerification):Promise<ReviewedSupplement|null>{
  const planning=await readPlanning(root,input);
  if(planning&&verification&&planning.source.verification&&canonical(verification)!==canonical(planning.source.verification))
    throw new Error('project_supplement_test_environment_changed');
  if(planning&&verification&&!planning.source.verification){
    const directory=supplementPlanningDirectory(root,input);
    const legacy=await legacyExecutor(directory,planning.source);
    if(legacy&&canonical(legacy)!==canonical(verification.executor))throw new Error('project_supplement_test_environment_changed');
  }
  return planning&&canonical(planning.source.context??null)===canonical(context??null)?
    approvedRequirement(planning.result,executionKind,context?.kind==='member'?context.decision:undefined):null;
}
export async function readSharedSupplementPlanning(root:string,group:SupplementGroup,verification:DockerConfig,executionKind:string){
  if(!group.anchor)return null;
  const requestId='supplement-'+group.id,path=join(supplementPlanningDirectory(root,{requestId}),'request.json');
  if(!await exists(path))return null;
  const original=JSON.parse((await regular(path,1024*1024)).toString()) as SupplementPlanningSource;
  if(original.input.requestId!==requestId||original.input.text!==group.text||original.input.formalBase||original.context?.kind!=='shared'||
     canonical(original.context.group)!==canonical(group)||
     canonical(group.members.find(member=>member.id===group.anchor)?.target)!==canonical(original.input.target))
    throw new Error('project_shared_supplement_binding_changed');
  const versions=await requirementVersions(dirname(path),original,await legacyExecutor(dirname(path),original,verification)),status=planningStatus({...versions,source:original});
  const approved=approvedRequirement(versions.result,executionKind);
  if(approved?.validation.replaces?.length)throw new Error('project_shared_supplement_binding_changed');
  return {input:original.input,source:original,status,decision:approved?{...approved,group} as SharedSupplementDecision:null};
}
export async function planAndReviewSupplement(root:string,source:SupplementPlanningSource,peer:AIRuntimeChoice,config:RepairConfig,verification:DockerConfig,
  check:()=>Promise<void>,admit:()=>void,stopped:()=>boolean,onSession:(s:BoundedCodexSession)=>void,onPeer:(stop:()=>Promise<void>)=>void,revise?:string){
  const directory=supplementPlanningDirectory(root,source.input);
  return withQueueRepairLock(join(root,'supplement-planning'),source.input.requestId.slice('supplement-'.length),async()=>{
    await check();await privateDirectory(directory,!await exists(directory));
    const path=join(directory,'request.json');
    const selected=source.verification;
    const executor=selected?.executor??verification;
    if(await exists(path)){
      const saved=JSON.parse((await regular(path,1024*1024)).toString());
      if(!Object.hasOwn(saved,'previousValidations')){const {previousValidations:_,...legacy}=source;source=legacy;}
      if(!Object.hasOwn(saved,'verification')){
        const observed=await legacyExecutor(directory,saved,executor);
        if(canonical(observed)!==canonical(executor))throw new Error('project_supplement_test_environment_changed');
        const {verification:_,...legacy}=source;source=legacy;
      }
      else if(canonical(saved.verification)!==canonical(selected))throw new Error('project_supplement_test_environment_changed');
    }
    await writeFixed(path,canonical(source));
    const versions=await requirementVersions(directory,source,executor);
    let current=versions.path,prior=versions.previous;
    if(revise){
      if(versions.result.state!=='returned'||!canRevise(versions.result)||reviewSha256(versions.result)!==revise)return {state:versions.result.state};
      prior=versions.result;current=join(directory,'requirement-'+(versions.version+1));
      await privateDirectory(current,true);
      await writeFixed(join(current,'previous.json'),canonical({reviewSha256:revise}));
    }else if(versions.result.state!=='ready_to_retry')return {state:versions.result.state};
    source=revisionSource(source,prior);
    const previous=await preparationAttempt(current);
    let preparedDirectory=previous.path;
    let prepared=await readWorkProposal(preparedDirectory,source.source).catch(()=>null);
    if(!prepared){
      if(!await unsentPreparation(previous.path,executor))throw new Error('project_supplement_original_preparation_unknown');
      const attempt=previous.attempt?join(current,'preparation-'+(previous.attempt+1)):previous.path;
      preparedDirectory=attempt;
      prepared=await prepareWorkProposal({source:source.source,issue:source.issue,goal:source.input.text,directory:attempt,
        config,verification:executor,expectedImage:selected?.imageId,check,stopped,onSession,workflowPrompt:source.workflowPrompt,previousValidations:source.previousValidations});
    }
    if(!prepared.ready||prepared.validationProblem)return {state:'awaiting_requirements'};
    const {material,revision}=await reviewedMaterial(preparedDirectory,source,prepared.proposal,prepared.validationEnvironment,prior);
    if(prior&&canonical(prior.revision)===canonical(revision))return {state:'awaiting_requirements'};
    await runProjectIssueReview(join(current,'review'),material,peer,config,check,admit,onSession,onPeer);
    return {state:'returned'};
  });
}
