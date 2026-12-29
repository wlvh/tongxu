import {implementationOutputBytes} from './implementation-capture.js';
import {implementationEditProfile,type EditProfile} from './repair-edits.js';
import {implementationChoice,implementationPolicySource,implementationProjectFileToolsVersion,openExternalImplementation,readImplementationCapture,readImplementationNativeRuntime,verifyImplementationModel,type ImplementationAI,type SupplementRecoveryReference} from './implementation-ai.js';
import {selectedProviderOptions,type AIRuntimeChoice} from './ai-settings.js';
import {implementationFirstInput} from './implementation-first-input.js';
import {assertFirstSendFilesSync,checkFirstSendFiles,forgetEndedFirstSendReplacements,recordEndedFirstSendReplacement,ImplementationIssueSourceError,type FirstSendProof} from './implementation-first-send.js';
import {checkSupplementSetups,requireValidationFailure,verifyValidationFiles,checkValidationWorkspace,validValidationCorrectionDirectory,captureCorrectionBootstrap,type CorrectionBootstrapEvidence,type ValidationFailureProof,readFailedValidationTests,readLatestProjectToolValidation,assertFixedWorkspaceSnapshot} from './implementation-validation.js';
import {projectWorkOrigin,type ProjectWorkOrigin} from './project-chat-contract.js';
import {mkdir,writeFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {basename,join} from 'node:path';
import {canonical} from './comparison.js';
import {hash,privateDirectory} from './snapshot.js';
import {save} from './live-process.js';
import {assembleRolePrompt} from './role-prompts.js';
import type {CodingWorkflowPrompt} from './coding-workflow-source.js';
import {assertRepairNotRevoked,BoundedCodexSession,implementationOutputSchema,type InterruptedImplementationCapture,type NativeCommandDecision} from './repair-native.js';
import {prepareProjectRepair,validateProjectContract,projectTestPlan,projectMaterial,projectModelTestResult,testProject,bindProjectTestToCandidate,type ProjectRequest} from './project-repair.js';
import {regular,exists,git,gitReadOnly,tree,treeHash,changedWorkspacePaths,acquireWorkspace,releaseWorkspace,takeRetainedWorkspace,RepairTools,commitScopedCandidate,assertUnselectedGitUnchanged,projectFileMovesVersion,ownedProcessGroupEnded,type Grant,type Tree} from './repair-workspace.js';
import type {ReviewedSupplement} from './project-supplement-review.js';
import type {EndedRepairSupplement} from './project-chat.js';
import type {ScopeBody} from './authority-contract.js';
import type {RepairPlan} from './repair.js';
import {assertEndedHostCurrent,requireEndedHostProof,type EndedHostFailureProof} from './implementation-readonly-failure.js';
import {assertWorkCurrent,workCurrentCheckBytes} from './project-work-current.js';
import type {CodexApiAccount} from './live-codex.js';

type Row=Record<string,any>;
export type RetainedNativeImplementation={
  source:string;requestId:string;operation:string;logicalOwner:string;
  workspace:string;treeSha256:string;changed:string[];capture:InterruptedImplementationCapture;
};
type PredecessorCandidate={H1:string;coveringCandidate?:never}|{H1:null;coveringCandidate:string};
export type ImplementationRequest={schemaVersion:1;kind:'tongxu-issue-implementation';id:string;task:string;adoptedScope:{adoption:string;body:ScopeBody;bodySha256:string;source:string};issue:{number:number;body:string;bodySha256:string;adjudication:string};workspaceRequest:ProjectRequest;workflowPrompt?:CodingWorkflowPrompt;issueReviewSha256?:string;editProfile?:EditProfile;implementationAI?:ImplementationAI;nativeExecution?:'inherit'|'read-only'|'workspace-write';origin?:ProjectWorkOrigin;retainedNative?:RetainedNativeImplementation;continuation?:{logicalOwner:string;originalTarget:{source:string;requestId:string;task:string;operation:string};predecessor:{requestId:string;operation:string;resultSha256:string}&PredecessorCandidate;supplement:{id:string;text:string};amendment?:ReviewedSupplement;endedRepair?:EndedRepairSupplement;history:Array<{requestId:string;operation:string;H0:string;H1:string|null;coveringCandidate?:string;sessionId:string;report:Row;supplement?:{id:string;text:string}}>}};
export type ImplementationCommandSession=Pick<BoundedCodexSession,'sessionId'|'currentCommandApproval'|'respondToCommandApproval'>;
export type ImplementationGate={refresh():Promise<void>;refreshIssue?():Promise<void>;unsent():void;check(effect?:()=>void,sharedWriteTransaction?:boolean):void;dispatch():void;beforeFirstInput?():void;turnStarted?():void;dispatchGate?<T>(record:()=>void,send:(sharedWriteTransaction:boolean)=>T):T;validationDefinition?:unknown;testImage?:string;
  retainedBootstrap?:{unsent:()=>boolean;closeUnsent:()=>void};
  nativeCommandSession?:(session:ImplementationCommandSession,respond:(sha256:string,decision:NativeCommandDecision)=>Promise<void>)=>void};
type ValidationCorrectionGate=ImplementationGate&{beforeFirstInput():void;correctionBootstrapEnded(evidence:CorrectionBootstrapEvidence):void};
async function implementationBillingRoute(plan:RepairPlan,request:ImplementationRequest,choice?:AIRuntimeChoice){
 const billing=plan.billing,age=Date.now()-Date.parse(billing?.observedAt);
 // The original record fixes the subscription-only route. A continued Codex
 // run observes the account and included usage again before sending any input.
 const checksCurrentSubscription=billing?.mode==='existing_subscription_only'&&
   !!request.continuation?.amendment&&(!choice||choice.tool==='codex');
 if(billing?.usageCreditsEnabled!==false||!Number.isFinite(age)||age< -60000||age>86400000&&!checksCurrentSubscription||
    hash(await regular(billing.evidence,basename(billing.evidence)==='check.json'?workCurrentCheckBytes:undefined))!==billing.evidenceSha256)throw new Error('implementation_billing_unavailable');
 if(billing.mode==='existing_subscription_only')return {accountRoute:'subscription' as const};
 if(billing.mode!=='selected_native_account'||!request.nativeExecution||
    (choice&&choice.tool!=='codex'&&(request.nativeExecution!=='inherit'||choice.tool!=='gemini'&&choice.tool!=='opencode')))
   throw new Error('implementation_billing_unavailable');
 const current=assertWorkCurrent({path:billing.evidence,sha256:billing.evidenceSha256});
 if(current.accountRoute!=='existing_account'||current.observedAt!==billing.observedAt||
    canonical(current.binding.implementationAI?.roles.implementer??null)!==canonical(choice??null))
   throw new Error('project_work_billing_route_unverified');
 if((!choice||choice.tool==='codex')&&!current.codexApiAccount?.accountSha256)throw new Error('project_work_billing_route_unverified');
 if(current.codexApiAccount){
   const approved=billing.apiApproval;
   if(!approved||approved.routeSha256!==hash(canonical(current.codexApiAccount))||
      approved.adoption!==request.adoptedScope.adoption||!(Date.parse(approved.expiresAt)>Date.now())||
      !(Date.parse(approved.approvedAt)<=Date.now())||!/^[a-f0-9]{64}$/.test(approved.delegation))
     throw new Error('project_work_api_confirmation_required');
 }
 return {accountRoute:'existing_account' as const,codexApiAccount:current.codexApiAccount as CodexApiAccount|undefined};
}
// First implementation, test correction and interrupted supplements expose
// the same one-shot decision. Recheck the original lease at the effect.
function connectNativeCommands(session:ImplementationCommandSession,external:ImplementationGate,operation:string,
  writer:()=>void,refresh=()=>external.refresh()){
  external.nativeCommandSession?.(session,async(digest,decision)=>{
    await refresh();await external.refreshIssue?.();
    external.check(()=>{writer();assertRepairNotRevoked(operation);session.respondToCommandApproval(digest,decision);});
  });
}
function dispatchImplementation<T>(gate:ImplementationGate,send:()=>T,beforeTransport?:()=>void):T{
  // Keep intent durable if transport or the following commit fails. A second
  // write transaction orders stops and revocations with the synchronous send.
  const checkedSend=(sharedWriteTransaction=false)=>{
    let sent:{value:T}|undefined;
    gate.check(()=>{beforeTransport?.();sent={value:send()};},sharedWriteTransaction);
    if(!sent)throw new Error('implementation_dispatch_effect_not_invoked');
    return sent.value;
  };
  if(gate.dispatchGate)return gate.dispatchGate(gate.dispatch,checkedSend);
  gate.dispatch();
  return checkedSend();
}

/** The existing fixed-project preparer is used with an empty finding list.
 * Execution below is a new implementer consumer, never the repair/fact loop. */
export async function prepareIssueImplementation(config:string,request:ImplementationRequest,root:string){
  if(request.schemaVersion!==1||request.kind!=='tongxu-issue-implementation'||!request.id||!/^[a-f0-9]{64}$/.test(request.task)||!Number.isSafeInteger(request.issue?.number)||request.issue.number<1||typeof request.issue.body!=='string'||hash(request.issue.body)!==request.issue.bodySha256||!request.issue.adjudication?.trim()||!request.adoptedScope||hash(canonical(request.adoptedScope.body))!==request.adoptedScope.bodySha256||!request.adoptedScope.source||request.workspaceRequest.findings.length||request.workspaceRequest.executionRoot!==root||request.origin!==undefined&&!projectWorkOrigin(request.origin,request.id))throw new Error('issue_implementation_request_invalid');
  if (request.nativeExecution !== undefined &&
    (!['inherit','read-only','workspace-write'].includes(request.nativeExecution) ||
     !request.workspaceRequest.projectFiles || request.workspaceRequest.nativeWorkingTree !== true || request.editProfile)) {
    throw new Error('implementation_native_execution_invalid');
  }
  if(request.retainedNative&&(!request.nativeExecution||request.continuation||request.workspaceRequest.authorization.maxRepairRounds!==0))
    throw new Error('implementation_retained_native_scope_changed');
  if(request.workspaceRequest.projectFiles&&!request.workflowPrompt&&!request.nativeExecution)throw new Error('implementation_workflow_prompt_missing');
  const requestPath=join(root+'-request.json');
  const bytes=Buffer.from(canonical(request.workspaceRequest));
  if(await exists(requestPath)){if(hash(await regular(requestPath))!==hash(bytes))throw new Error('issue_implementation_original_changed');}
  else await writeFile(requestPath,bytes,{flag:'wx',mode:0o600});
  if(![0,1,2,3].includes(request.workspaceRequest.authorization.maxRepairRounds))throw new Error('issue_implementation_rounds_invalid');
  const editProfile=implementationEditProfile(request,{editProfile:request.editProfile});
  let effectiveConfig=config;
  if(request.implementationAI||editProfile){const value=JSON.parse((await regular(config)).toString()),choice=implementationChoice(request,{implementationAI:request.implementationAI});if(value.implementationAI&&canonical(value.implementationAI)!==canonical(request.implementationAI)||value.editProfile&&value.editProfile!==editProfile)throw new Error('implementation_original_model_changed');
    if(choice&&choice.tool!=='codex'&&request.nativeExecution!=='inherit')throw new Error('ai_provider_native_restriction_unsupported');
    const bytes=canonical({...value,...(choice?{implementationAI:request.implementationAI}:{}),...(choice?.tool==='codex'?{codexExecutable:choice.executable}:{}),...(editProfile?{editProfile}:{})});effectiveConfig=root+'-implementation-config.json';if(await exists(effectiveConfig)){if((await regular(effectiveConfig)).toString()!==bytes)throw new Error('implementation_original_model_changed');}else await writeFile(effectiveConfig,bytes,{flag:'wx',mode:0o600});}
  const prepared=await prepareProjectRepair(effectiveConfig,requestPath,root,true);
  // A registered request may have failed queue admission after preparation.
  // Re-read its original files; never bind a modified plan merely because the
  // preparer found an existing directory. Config and request are fixed inputs.
  const r=request.workspaceRequest,plan=JSON.parse((await regular(prepared.plan)).toString()) as RepairPlan;
  const expected={...JSON.parse((await regular(effectiveConfig)).toString()),schemaVersion:1,kind:'tongxu-controlled-repair',workspace:join(root,'workspace'),candidate:{kind:'local-git',repository:'local/project-repair',pr:null,H:r.candidate.H,B:r.candidate.H,target:'project-base'},grant:join(root,'grant.json'),findings:[],test:'registered-project-tests-v1',demonstrationFixture:r.demonstrationFixture,project:{sourceCandidate:r.candidate,materialPaths:r.materialPaths,protectedPaths:r.protectedPaths,contract:r.contract,testPlan:join(root,'test-plan.json'),testPlanSha256:r.testPlanSha256,dependencyHash:plan.project?.dependencyHash,generatedDirectories:r.generatedDirectories,...(r.expectedImage?{expectedImage:r.expectedImage}:{}),...(r.materialView?{materialView:r.materialView}:{}),...(r.projectFiles?{projectFiles:true}:{}),...(r.nativeWorkingTree?{nativeWorkingTree:true}:{})}};
  if(canonical(plan)!==canonical(expected))throw new Error('implementation_original_plan_changed');
  await projectTestPlan(plan.project!);
  return {...prepared,request,kind:'tongxu-issue-implementation' as const};
}

// Only a real host-issued call can supply a registered result. Never
// search older calls on failure. A proven test of another native tree is
// still historical evidence, but the final files need their own test.
async function currentValidation(operation:string,capture:string,plan:RepairPlan,current:Tree,native:boolean,
  exercised:string[],expectedImage?:string){
  if(!plan.project?.projectFiles||!exercised.includes('tongxu_run_tests'))return null;
  const latest=await readLatestProjectToolValidation(operation,capture,plan);
  if(expectedImage&&latest.imageId!==expectedImage)throw new Error('project_supplement_test_environment_changed');
  if(treeHash(current)===treeHash(latest.tested))return latest;
  if(!native)throw new Error('implementation_agent_did_not_test_current_tree');
  return null;
}

/** One bounded, nonpersistent implementer turn. Uncertain or failed runs are
 * retained for inspection. Only a complete, unchanged input-only preparation
 * can continue its first dispatch; native/failed writer recovery is excluded. */
export async function runIssueImplementation(planPath:string,expectedPlanSha256:string,request:ImplementationRequest,operation:string,external:ImplementationGate,firstSend?:{proof:FirstSendProof;reference:Row},retainedTree?:Tree){
  if(request.issueReviewSha256&&!external.beforeFirstInput)throw new Error('project_issue_review_approval_pending');
  const planBytes=await regular(planPath),plan=JSON.parse(planBytes.toString()) as RepairPlan;
  if(!Number.isSafeInteger(plan.timeoutMs)||plan.timeoutMs<1000||plan.timeoutMs>(request.nativeExecution?2_147_483_647:900000)||!['fixture','native_capture',undefined].includes(plan.executionKind)||!plan.scopeSource||hash(planBytes)!==expectedPlanSha256||plan.findings.length||!plan.project||plan.test!=='registered-project-tests-v1'||plan.project.priorReview||plan.project.queueOperation)throw new Error('issue_implementation_plan_changed');
  const selectedAI=implementationChoice(request,plan),editProfile=implementationEditProfile(request,plan);
  const native = request.nativeExecution,retained=request.retainedNative;
  if(Boolean(retained)!==Boolean(retainedTree)||retained&&(firstSend||!native||selectedAI&&selectedAI.tool!=='codex'||
    treeHash(retainedTree!)!==retained.treeSha256||await gitReadOnly(retained.workspace,['rev-parse','HEAD'])!==plan.candidate.H))
    throw new Error('implementation_retained_native_scope_changed');
  if (!!native !== (plan.project.nativeWorkingTree === true) || !!native !== (request.workspaceRequest.nativeWorkingTree === true))
    throw new Error('implementation_native_execution_changed');
  const grant=JSON.parse((await regular(plan.grant)).toString()) as Grant;
  validateProjectContract(plan.project,grant);await projectTestPlan(plan.project);
  if(plan.project.projectFiles!==request.workspaceRequest.projectFiles||plan.project.expectedImage!==request.workspaceRequest.expectedImage)
    throw new Error('implementation_project_file_scope_changed');
  if(plan.workspace!==grant.workspace||grant.H!==plan.candidate.H||grant.H!==request.workspaceRequest.candidate.H||grant.maxRepairRounds!==request.workspaceRequest.authorization.maxRepairRounds||canonical(grant.allowedPaths)!==canonical(request.workspaceRequest.allowedPaths)||canonical(plan.project.materialPaths)!==canonical(request.workspaceRequest.materialPaths)||canonical(plan.project.protectedPaths)!==canonical(request.workspaceRequest.protectedPaths)||plan.project.contract!==request.workspaceRequest.contract||plan.project.testPlanSha256!==request.workspaceRequest.testPlanSha256)throw new Error('implementation_original_scope_changed');
  const {accountRoute,codexApiAccount}=await implementationBillingRoute(plan,request,selectedAI);
  external.unsent();
  if(operation!==join(request.workspaceRequest.executionRoot,'operation'))throw new Error('implementation_original_operation_changed');
  const recoveryIndex=firstSend?.proof.record.indexSha256;
  const initial=await tree(plan.workspace,true);if(treeHash(initial)!==grant.treeSha256||await git(plan.workspace,['rev-parse','HEAD'])!==grant.H||await (recoveryIndex?gitReadOnly:git)(plan.workspace,['status','--porcelain','--untracked-files=all','--ignored']))throw new Error('implementation_initial_tree_changed');
  if(retainedTree&&canonical(changedWorkspacePaths(initial,retainedTree,grant))!==canonical(retained?.changed))
    throw new Error('implementation_retained_native_tree_changed');
  const alreadyPrepared=await exists(operation),manifestPath=join(operation,'input-manifest.json');
  let projectFileToolsVersion:typeof projectFileMovesVersion|undefined,writeHandoffVersion:1|undefined;
  if(plan.project.projectFiles&&!native){
    const saved=alreadyPrepared?JSON.parse((await regular(manifestPath)).toString()):undefined;
    projectFileToolsVersion=saved?implementationProjectFileToolsVersion(request,saved):projectFileMovesVersion;
    writeHandoffVersion=saved?saved.writeHandoffVersion:1;
    if(writeHandoffVersion!==undefined&&writeHandoffVersion!==1)throw new Error('implementation_write_handoff_profile_changed');
  }
  const prompt=firstSend?firstSend.proof.manifest.prompt:request.workflowPrompt??await assembleRolePrompt('implementer');
  const original={request,planSha256:expectedPlanSha256,prompt,...(request.implementationAI?{implementationAI:request.implementationAI}:{}),...(editProfile?{editProfile}:{}),...(projectFileToolsVersion?{projectFileToolsVersion}:{}),...(writeHandoffVersion?{writeHandoffVersion}:{})};
  const inputManifestSha256=hash(canonical(original)),manifest={...original,inputManifestSha256};
  const readPreparation=async()=>{
    await privateDirectory(operation,false);await privateDirectory(join(operation,'attempt-1'),false);
    if((await readdir(operation)).sort().join()!=='attempt-1,initial-tree.json,input-manifest.json'||(await readdir(join(operation,'attempt-1'))).length)throw new Error('implementation_original_operation_must_be_read');
    if(canonical(JSON.parse((await regular(manifestPath)).toString()))!==canonical(manifest)||canonical(JSON.parse((await regular(join(operation,'initial-tree.json'),20*1024*1024)).toString()))!==canonical(initial))throw new Error('implementation_original_input_changed');
    if(treeHash(await tree(plan.workspace,true))!==treeHash(initial)||await git(plan.workspace,['rev-parse','HEAD'])!==grant.H||await git(plan.workspace,['status','--porcelain','--untracked-files=all','--ignored']))throw new Error('implementation_initial_tree_changed');
  };
  if(firstSend)await checkFirstSendFiles(firstSend.proof,request.workspaceRequest.executionRoot);
  else if(alreadyPrepared)await readPreparation();
  else{
    await privateDirectory(operation,true);await mkdir(join(operation,'attempt-1'),{mode:0o700});
    await writeFile(join(operation,'initial-tree.json'),JSON.stringify(initial),{flag:'wx',mode:0o600});
    await writeFile(manifestPath,JSON.stringify(manifest),{flag:'wx',mode:0o600});
  }
  const originalPreparation=()=>firstSend?checkFirstSendFiles(firstSend.proof,request.workspaceRequest.executionRoot):readPreparation();
  await external.refresh();external.unsent();await originalPreparation();
  // Baseline failures stay before the native-dispatch boundary and writer
  // lease. The same original request can retry preparation after conditions
  // recover; every explicit check retains its own immutable test evidence.
  const baseline=firstSend?firstSend.proof.baseline:plan.project.materialView?await testProject(plan.workspace,join(request.workspaceRequest.executionRoot,'preflight-tests-'+randomUUID()),plan.project,{refresh:async()=>{await external.refresh();external.unsent();},start:effect=>{external.unsent();external.check(effect);}}):null;
  if(baseline&&!baseline.executionHealthy)throw new Error('implementation_baseline_environment_failed');
  await external.refresh();external.unsent();await originalPreparation();
  const lease=await acquireWorkspace(plan.workspace,operation,false,grant);
  let session:BoundedCodexSession|Awaited<ReturnType<typeof openExternalImplementation>>|undefined;
  let projectValidationCallId:string|undefined,failedReplacement=false;
  const testGate={refresh:()=>external.refresh(),start:(effect:()=>void)=>external.check(effect),expectedImage:external.testImage};
  const gate=new RepairTools(plan.workspace,operation,grant,lease,plan.nodeExecutable,structuredClone(initial),plan.candidate.H,
    async (directory,before)=>{const result=await testProject(plan.workspace,directory,plan.project!,{...testGate,start:effect=>testGate.start(()=>{before?.();return effect();})});if(!result.executionHealthy)throw new Error('project_test_environment_or_capture_failed');return projectModelTestResult(result);},
    effect=>external.check(effect),()=>external.refresh(),plan.project.materialView?{materialView:'selected_files',materialPaths:[...plan.project.materialPaths,...plan.project.protectedPaths]}:undefined,editProfile,initial,Boolean(native));
  try{
    const nativeDirectory=firstSend?.reference.nativeDirectory??join(operation,'implementer');
    const checkWriteHandoff=()=>{if(writeHandoffVersion||native)gate.assertInitialImplementationHandoff(session?.sessionId,retained?.treeSha256);};
    const verifyFirstSend=()=>{
      if(!firstSend)return;
      if(recoveryIndex)assertFixedWorkspaceSnapshot(plan.workspace,plan.candidate.H,initial,recoveryIndex,lease);
      assertFirstSendFilesSync(firstSend.proof,request.workspaceRequest.executionRoot);
    };
    const beforeSend=()=>{verifyFirstSend();external.check();checkWriteHandoff();};
    // Ordinary first sends also need the final transaction, even with no recovery proof.
    const beforeTurn=async()=>{await external.refresh();await external.refreshIssue?.();};
    const dispatchGate=<T>(send:()=>T)=>dispatchImplementation(external,send,()=>{verifyFirstSend();external.beforeFirstInput?.();checkWriteHandoff();});
    if(selectedAI&&selectedAI.tool!=='codex'){
      if(native!=='inherit'||firstSend)throw new Error('ai_provider_native_restriction_unsupported');
      session=await openExternalImplementation({commandApproval:!!external.nativeCommandSession,choice:selectedAI,workspace:plan.workspace,directory:nativeDirectory,
        system:prompt.system,rolePolicySource:implementationPolicySource(request),operation,inputManifestSha256,candidateH:plan.candidate.H,executionKind:plan.executionKind??'native_capture',accountRoute,
        timeoutMs:plan.timeoutMs,checkRunning:()=>external.check(),beforeTurn,beforeSendSync:beforeSend,
        dispatchGate:send=>dispatchGate(()=>{const sent=send();external.turnStarted?.();return sent;})});
    }else{
      const codex=await BoundedCodexSession.start({...selectedProviderOptions(selectedAI,'codex',plan.codexExecutable),directory:nativeDirectory,operation,candidate:plan.candidate,role:'implementer',system:prompt.system,inputManifestSha256,scopeSource:plan.scopeSource,arrangementSource:native?'Issue implementation in its assigned project checkout':'Explicit Issue implementation; one new bounded implementer context; no finding or native resume',disabledMcpServers:plan.disabledMcpServers,allowedInstructionSources:plan.allowedInstructionSources,timeoutMs:plan.timeoutMs,executionKind:plan.executionKind??'native_capture',...(native ? {toolResponseGate:effect=>external.check(effect),nativeProject:{workspace:plan.workspace,
          ...(native!=='read-only'&&grant.projectFiles?{registeredTest:gate.registeredNativeTest.bind(gate)}:{}),checkRunning:()=>external.check(),rolePolicySource:request.workflowPrompt?undefined:'tongxu_implementation' as const,...(retained?{resumeInterruptedFrom:retained.capture}:{}),...(external.nativeCommandSession?{commandApproval:true as const}:{}),...(codexApiAccount?{apiAccount:codexApiAccount}:{}),...(native==='inherit'?{}:{restriction:native})}} :
        {projectRepair:true,projectFiles:plan.project.projectFiles,projectFileToolsVersion,editProfile,gate}),afterTurnStarted:external.turnStarted,beforeTurn,beforeSendSync:beforeSend,dispatchGate});
      session=codex;
    }
    if(native)connectNativeCommands(session,external,operation,checkWriteHandoff);
    if(retainedTree)await gate.seedRetainedNativeChanges(retainedTree,retained!.workspace);
    await gate.handoff(session.sessionId,retained?'resumed_implementer_session':'new_implementer_context');
    // This report belongs to its original H0. A test tool may also identify a
    // temporary tested commit; only the host can form the final H1 afterwards.
    const outputSchema=implementationOutputSchema(plan.candidate.H);
    const input=native ? canonical({
      task: {goal:plan.project.contract, issue:{...request.issue, source:request.adoptedScope.source}},
      authorization: {source:request.adoptedScope.source, adoptedScope:request.adoptedScope.body,
        currentAction:retained?
          'Continue and verify the retained implementation in the assigned checkout. The host handles later GitHub actions separately.':
          'Implement and test the adopted Issue in the assigned checkout. The host handles any later GitHub operation through its own authorization.'},
      project: {workspace:plan.workspace, sourceCandidate:plan.project.sourceCandidate, candidateH:plan.candidate.H, protectedPaths:plan.project.protectedPaths},
      validation: {definition:external.validationDefinition??null, purpose:'Use normal project commands as needed. If tongxu_run_tests is offered, it runs the registered definition on the current files. The host verifies that result against the final tree or runs the missing test.'},
      ...(retained?{retainedImplementation:{changed:retained.changed,treeSha256:retained.treeSha256,originalOutcome:'interrupted'}}:{}),
      ...(request.continuation?{continuationEvidence:request.continuation,
        evidenceUse:'Original reports describe prior work. The adopted scope and its reviewed amendment define the current requirement.'}:{}),
      result: {candidateH:plan.candidate.H, purpose:'Report the actual work and commands run for this Issue. Commit and publication are separate host actions.'}
    }) : firstSend?firstSend.proof.input:implementationFirstInput(request,plan,initial,baseline,external.validationDefinition,writeHandoffVersion);
    const report=await session.turn(input,plan.candidate,outputSchema);
    const sessionId=session.sessionId,exercised=session.exercisedTools;await session.close();session=undefined;
    const capture=await readImplementationCapture(request,plan,manifest,nativeDirectory,operation);await verifyImplementationModel(request,plan,manifest,nativeDirectory);
    if(capture.binding.role!=='implementer'||capture.binding.inputManifestSha256!==inputManifestSha256||capture.turns.length!==1||canonical(JSON.parse(capture.turns[0]!.final!.text))!==canonical(report))throw new Error('implementation_complete_capture_required');
    const runtime=native?{nativeRuntime:await readImplementationNativeRuntime(nativeDirectory,native,request,plan,manifest)}:{};
    if(native && !ownedProcessGroupEnded(JSON.parse((await regular(join(nativeDirectory,'process.json'))).toString()).pid))
      throw new Error('implementation_native_process_group_active_or_unknown');
    const current=native?await gate.observeEndedNativeChanges():await gate.check(),changed=gate.writableChanges(current);
    if(native)save(join(operation,'native-working-tree.json'),{
      candidate:plan.candidate,treeSha256:treeHash(current),changed,sessionId,inputManifestSha256,
      captureSha256:hash(await regular(join(nativeDirectory,'stdout.ndjson'),implementationOutputBytes))
    });
    const validation=await currentValidation(operation,nativeDirectory,plan,current,!!native,exercised,external.testImage);
    if(validation){
      projectValidationCallId=validation.callId;
      if(report.decision!=='needs_owner'&&!validation.result.passed)throw new Error('implementation_registered_tests_failed');
    }
    if(report.decision!=='implemented'){
      if(changed.length)throw new Error('implementation_report_change_mismatch');
      const status:'no_change'|'owner_decision_required'=report.decision==='no_change'?'no_change':'owner_decision_required';
      const amendment=request.continuation?.amendment;
      const test=amendment&&status==='no_change'&&native&&!validation
        ?await testProject(plan.workspace,join(operation,'attempt-1','post-repair-1'),plan.project,testGate)
        :validation?.result;
      if(native&&test&&(!test.executionHealthy||!test.passed&&status!=='owner_decision_required'))throw new Error('implementation_registered_tests_failed');
      const covered=status==='no_change'&&amendment&&test?.passed&&
        test.tools.some((tool:Row)=>tool.id==='supplement-'+amendment.inputSha256.slice(0,20)&&tool.exitCode===0);
      const evidence=native&&status==='owner_decision_required'&&validation&&!validation.result.passed
        ?{baselineFailure:{callId:validation.callId,tests:validation.result}}
        :covered?{coveringCandidate:plan.candidate.H,...(validation?{projectValidationCallId:validation.callId}:{}),
        tests:test,treeSha256:treeHash(current),testCandidateBinding:await bindProjectTestToCandidate(plan.workspace,plan.candidate,test)}:{};
      const result={status,requestId:request.id,task:request.task,H0:plan.project.sourceCandidate.H,H1:null,report,sessionId,completeCapture:true,newNativeContext:!retained,...(retained?{nativeSessionResumed:true}:{}),...runtime,...evidence,...(firstSend?{firstInputContinuation:firstSend.reference}:{})};
      save(join(operation,'result.json'),result);gate.phase='closed';await releaseWorkspace(plan.workspace,lease,result.status);return result;
    }
    const writes=grant.projectFiles?['tongxu_replace_file','tongxu_create_file','tongxu_delete_file','tongxu_rename_file']:['tongxu_replace_file'];
    if(!changed.length||!native&&(!['tongxu_read_file','tongxu_run_tests'].every(name=>exercised.includes(name))||!writes.some(name=>exercised.includes(name))))throw new Error('implementation_actual_change_and_tests_required');
    let tests;
    if(grant.projectFiles&&(!native||validation)){
      if(!validation)throw new Error('implementation_actual_change_and_tests_required');
      tests=validation.result;
    }else tests=await testProject(plan.workspace,join(operation,'attempt-1','post-repair-1'),plan.project,testGate);
    if(!tests.passed||!tests.executionHealthy)throw new Error('implementation_registered_tests_failed');
    if(!grant.projectFiles){
      const calls=await Promise.all((await readdir(join(operation,'calls'))).filter(name=>name.endsWith('.json')).map(async name=>JSON.parse((await regular(join(operation,'calls',name))).toString())));
      if(!calls.some(call=>call.request?.tool==='tongxu_run_tests'&&call.response&&JSON.parse(call.response.contentItems[0].text).passed===true&&JSON.parse(call.response.contentItems[0].text).candidateTreeSha256===treeHash(current)))throw new Error('implementation_agent_did_not_test_current_tree');
    }
    const committed=await commitScopedCandidate(plan.workspace,operation,'attempt-1',1,plan.candidate,current,grant,gate,'implement: adopted Issue #'+request.issue.number,'tongxu controlled implementation runner');
    if(plan.project.materialView)await assertUnselectedGitUnchanged(plan.workspace,plan.project.sourceCandidate.H,committed.candidate.H,[...plan.project.materialPaths,...plan.project.protectedPaths]);
    const testCandidateBinding=await bindProjectTestToCandidate(plan.workspace,committed.candidate,tests);
    const diff=native?await gitReadOnly(plan.workspace,['diff','--no-ext-diff','--no-textconv','--binary',plan.project.sourceCandidate.H,committed.candidate.H,'--']):committed.diff;
    const result={status:'completed' as const,requestId:request.id,task:request.task,H0:plan.project.sourceCandidate.H,H1:committed.candidate.H,candidate:committed.candidate,changed,diff,treeSha256:treeHash(current),testCandidateBinding,tests,modelTests:projectModelTestResult(tests),report,sessionId,completeCapture:true,newNativeContext:!retained,nativeSessionResumed:!!retained,formalReview:false,published:false,userAccepted:false,...(firstSend?{firstInputContinuation:firstSend.reference}:{})};
    const recorded={...result,...runtime,...(projectValidationCallId?{projectValidationCallId}:{})};
    save(join(operation,'result.json'),recorded);gate.phase='closed';await releaseWorkspace(plan.workspace,lease,'completed');return recorded;
  }catch(error){
    const failure=canonical({
      reason:error instanceof Error?error.message:'implementation_unknown',originalFilesPreserved:true,automaticRetry:false,
      ...(error instanceof ImplementationIssueSourceError?error.failureFields():{}),
      ...(projectValidationCallId?{projectValidationCallId}:{})
    });
    await writeFile(join(operation,firstSend?'first-input/failure.json':'failure.json'),failure,{flag:'wx',mode:0o600});
    if(!firstSend&&error instanceof ImplementationIssueSourceError)error.originalFailureSha256=hash(failure);
    failedReplacement=!!firstSend;
    if(retained&&external.retainedBootstrap?.unsent()){
      await session?.close();
      session=undefined;
      const directory=join(operation,'implementer'),processPath=join(directory,'process.json');
      const childEnded=await exists(processPath)?
        ownedProcessGroupEnded(JSON.parse((await regular(processPath)).toString()).pid):!await exists(join(directory,'launch.json'));
      const sent=await exists(join(directory,'stdin.ndjson'))?(await regular(join(directory,'stdin.ndjson'),16*1024*1024)).toString():'';
      if(childEnded&&!sent.split('\n').filter(Boolean).some(line=>JSON.parse(line).method==='turn/start')&&
         await gitReadOnly(plan.workspace,['rev-parse','HEAD'])===grant.H&&external.retainedBootstrap.unsent()){
        await releaseWorkspace(plan.workspace,lease,'verified_unsent_retained_native_bootstrap',true);
        external.retainedBootstrap.closeUnsent();
      }
    }
    throw error;
  }finally{
    await session?.close();
    if(firstSend){
      if(failedReplacement)await recordEndedFirstSendReplacement(firstSend.proof,lease,external.validationDefinition).catch(()=>{
        // The original error remains visible. An unsealed attempt is ineligible.
      });
      else forgetEndedFirstSendReplacements(operation);
    }
  }
}

export function validationCorrectionInput(proof:ValidationFailureProof,request:ImplementationRequest,definition:unknown){
 requireValidationFailure(proof);
 if(request.nativeExecution)return canonical({
  kind:'project_implementation_correction',
  task:{goal:proof.plan.project.contract,issue:{...request.issue,source:request.adoptedScope.source}},
  authorization:{source:request.adoptedScope.source,adoptedScope:request.adoptedScope.body,
    currentAction:'Correct and test the retained implementation in its assigned checkout. The host handles any later GitHub operation through its own authorization.'},
  project:{workspace:proof.plan.workspace,candidateH:proof.plan.candidate.H,protectedPaths:proof.plan.project.protectedPaths},
  originalEvidence:{report:proof.record.report,failedTests:proof.record.tests,retainedPaths:proof.record.changed,retainedTreeSha256:proof.record.treeSha256},
  ...(request.continuation?{continuationEvidence:request.continuation,
    evidenceUse:'Original reports describe prior work. The adopted scope and its reviewed amendment define the current requirement.'}:{}),
  validation:{definition,purpose:'Correct the retained implementation. When available, tongxu_run_tests checks the current files against the registered definition. The host verifies the final tree and supplies any missing test.'},
  result:{candidateH:proof.plan.candidate.H,purpose:'Report the actual change and commands run. Commit and publication are separate host actions.'}
 });
 if(request.workspaceRequest.projectFiles)return canonical({
  kind:'project_implementation_correction',request,candidate:proof.plan.candidate,contract:proof.plan.project.contract,
  retainedChanges:{paths:proof.record.changed,treeSha256:proof.record.treeSha256},originalReport:proof.record.report,
  failedTests:proof.record.tests,validationDefinition:definition,
  protocol:{candidateH:proof.plan.candidate.H,workspace:'same_private_project_checkout',validation:'registered_project_tools',publishing:false}
 });
 return 'Explicitly correct the retained implementation within the same adopted scope. This is one new bounded context, not a resume, repeated original input, new task or authority grant. Preserve the original H0 and protected files. Read the frozen validation definition but never edit it. Actually use the registered tools to fix and test the current tree. A lexical check failing does not prove a business requirement should change; never weaken the validator. Return implemented with your complete honest report; only the host can form H1 after passing tests.\n'+canonical({request,candidate:proof.plan.candidate,contract:proof.plan.project.contract,source:projectMaterial(proof.current,proof.plan.project),allowedPaths:request.workspaceRequest.allowedPaths,protectedPaths:proof.plan.project.protectedPaths,originalReport:proof.record.report,failedTests:proof.record.tests,validationDefinition:definition});
}
/** One explicit correction of a proved healthy validation failure. All new
 * artifacts are children; the original initial tree remains the commit base. */
export async function runValidationCorrection(proof:ValidationFailureProof,request:ImplementationRequest,reference:Row,input:string,firstInputContinuation:Row|null,external:ValidationCorrectionGate,admit?:()=>Promise<void>){
 const record=requireValidationFailure(proof),plan=proof.plan as RepairPlan,operation=record.operationRoot,directory=join(operation,'validation-correction');
 const native=request.nativeExecution;
 if(!validValidationCorrectionDirectory(operation,reference.nativeDirectory))throw new Error('implementation_validation_binding_changed');
 let session:BoundedCodexSession|Awaited<ReturnType<typeof openExternalImplementation>>|undefined,sessionId:string,dispatched=false,dispatchRegistered=false,launchAttempted=false,turnEntered=false;
 let program:CorrectionBootstrapEvidence['external'];
 try{
  const grant=JSON.parse((await regular(plan.grant)).toString()) as Grant;
  const projectFiles=plan.project?.projectFiles===true,projectFileToolsVersion=projectFiles?implementationProjectFileToolsVersion(request,proof.manifest):undefined;
  await verifyValidationFiles(record);validateProjectContract(plan.project!,grant);
  if(reference.failureSha256!==hash(canonical(record))||reference.inputSha256!==hash(input)||grant.maxRepairRounds!==1||!projectFiles&&plan.project?.materialView!=='selected_files')throw new Error('implementation_validation_binding_changed');
  const choice=implementationChoice(request,plan,proof.manifest),{accountRoute,codexApiAccount}=await implementationBillingRoute(plan,request,choice);
  const editProfile=implementationEditProfile(request,plan,proof.manifest);
  const refresh=async()=>{await external.refresh();await verifyValidationFiles(record);if(await exists(join(operation,'revoked.json')))throw new Error('repair_revoked');};
  const writerGate=(lease:Awaited<ReturnType<typeof acquireWorkspace>>)=>new RepairTools(plan.workspace,directory,grant,lease,plan.nodeExecutable,structuredClone(proof.current),plan.candidate.H,async (d,before)=>{const t=await testProject(plan.workspace,d,plan.project!,{refresh,start:effect=>external.check(()=>{before?.();return effect();}),expectedImage:external.testImage});if(!t.executionHealthy)throw new Error('project_test_environment_or_capture_failed');return projectModelTestResult(t);},effect=>external.check(effect),refresh,projectFiles?undefined:{materialView:'selected_files',materialPaths:[...plan.project!.materialPaths,...plan.project!.protectedPaths]},editProfile,proof.initial,Boolean(native));
  const openWriter=async()=>{
   await admit?.();
   const lease=await acquireWorkspace(plan.workspace,operation,false,grant);
   const gate=writerGate(lease);
   await gate.handoff(sessionId,'new_implementer_context');
   return {gate,lease};
  };
  let writer:ReturnType<typeof openWriter>|undefined;
  const getWriter=()=>{if(!dispatched)throw new Error('implementation_validation_correction_not_admitted');return writer??=openWriter();};
  const beforeTransport=()=>{
    external.beforeFirstInput();
    if(!native)return;
    if(!proof.lease)throw new Error('implementation_validation_writer_active_or_unknown');
    const lease=takeRetainedWorkspace(plan.workspace,proof.lease),gate=writerGate(lease);
    gate.handoffVerifiedNativeCorrection(sessionId,continuity);
    writer=Promise.resolve({gate,lease});
  };
  const beforeTurn=async()=>{if(admit||native)await checkValidationWorkspace(proof,true);await refresh();await external.refreshIssue?.();};
  const dispatchGate=<T>(send:()=>T)=>dispatchImplementation({...external,dispatch:()=>{external.dispatch();dispatchRegistered=true;}},
    ()=>{dispatched=true;return send();},beforeTransport);
  const resumeCompletedFrom=native&&(!choice||choice.tool==='codex')?record.nativeDirectory as string:undefined;
  const continuity=resumeCompletedFrom?'resumed_implementer_session':'new_implementer_context';
  if(choice&&choice.tool!=='codex'){
    if(native!=='inherit')throw new Error('ai_provider_native_restriction_unsupported');
    launchAttempted=true;
    program={tool:choice.tool,executable:choice.executable,model:choice.model,effort:choice.effort,candidateH:plan.candidate.H};
    session=await openExternalImplementation({commandApproval:!!external.nativeCommandSession,choice,workspace:plan.workspace,directory:reference.nativeDirectory,
      system:proof.manifest.prompt.system,rolePolicySource:implementationPolicySource(request),operation,inputManifestSha256:proof.manifest.inputManifestSha256,
      candidateH:plan.candidate.H,
      executionKind:plan.executionKind??'native_capture',accountRoute,timeoutMs:plan.timeoutMs,checkRunning:()=>external.check(),
      beforeTurn,beforeSendSync:()=>external.check(),
      dispatchGate:send=>dispatchGate(()=>{const sent=send();external.turnStarted?.();return sent;})});
  }else session=await BoundedCodexSession.start({...selectedProviderOptions(choice,'codex',plan.codexExecutable),directory:reference.nativeDirectory,operation,candidate:plan.candidate,role:'implementer',system:proof.manifest.prompt.system,inputManifestSha256:proof.manifest.inputManifestSha256,scopeSource:plan.scopeSource,arrangementSource:'Explicit correction of the retained Issue implementation',disabledMcpServers:plan.disabledMcpServers,allowedInstructionSources:plan.allowedInstructionSources,timeoutMs:plan.timeoutMs,executionKind:plan.executionKind??'native_capture',
   ...(native?{toolResponseGate:effect=>external.check(effect),nativeProject:{workspace:plan.workspace,
     ...(native!=='read-only'&&projectFiles?{registeredTest:async(id:string,before:()=>void)=>(await getWriter()).gate.registeredNativeTest(id,before)}:{}),
     checkRunning:()=>external.check(),rolePolicySource:request.workflowPrompt?undefined:'tongxu_implementation' as const,
     ...(external.nativeCommandSession?{commandApproval:true as const}:{}),
     ...(resumeCompletedFrom?{resumeCompletedFrom}:{}),...(codexApiAccount?{apiAccount:codexApiAccount}:{}),...(native==='inherit'?{}:{restriction:native})}}:{
     projectRepair:true,...(projectFiles?{projectFiles:true,projectFileToolsVersion}:{}),editProfile,
     gate:{editProfile,check:refresh,call:async(params,before)=>(await getWriter()).gate.call(params,before)}}),
   beforeNativeLaunch:()=>{launchAttempted=true;},afterTurnStarted:external.turnStarted,beforeTurn,beforeSendSync:()=>external.check(),dispatchGate});
  sessionId=session.sessionId;turnEntered=true;
  if(native){
    let current:RepairTools|undefined;
    connectNativeCommands(session,external,operation,()=>{
      if(!current)throw new Error('implementation_validation_correction_not_admitted');
      current.assertInitialImplementationHandoff(sessionId,record.treeSha256,continuity);
    },async()=>{await refresh();current=(await getWriter()).gate;});
  }
  const report=await session.turn(input,plan.candidate,implementationOutputSchema(plan.candidate.H)),exercised=session.exercisedTools;await session.close();session=undefined;
  const {gate,lease}=await getWriter();
  await mkdir(join(directory,'commit'),{mode:0o700});
  const capture=await readImplementationCapture(request,plan,proof.manifest,reference.nativeDirectory,operation);await verifyImplementationModel(request,plan,proof.manifest,reference.nativeDirectory);if(capture.turns.length!==1||canonical(JSON.parse(capture.turns[0]!.final!.text))!==canonical(report))throw new Error('implementation_validation_complete_implemented_required');
  const runtime=native?{nativeRuntime:await readImplementationNativeRuntime(reference.nativeDirectory,native,request,plan,proof.manifest)}:{};
  if(native&&!ownedProcessGroupEnded(JSON.parse((await regular(join(reference.nativeDirectory,'process.json'))).toString()).pid))
    throw new Error('implementation_native_process_group_active_or_unknown');
  const current=native?await gate.observeEndedNativeChanges():await gate.check(),changed=gate.writableChanges(current);
  const latest=await currentValidation(directory,reference.nativeDirectory,plan,current,!!native,exercised,external.testImage);
  if(projectFiles&&!native&&!latest)throw new Error('implementation_actual_change_and_tests_required');
  const testsDirectory=latest?.directory??join(directory,'post-repair');
  const tests=latest?.result??await testProject(plan.workspace,testsDirectory,plan.project!,{refresh,start:effect=>external.check(effect),expectedImage:external.testImage});
  if(!tests.executionHealthy)throw new Error('project_test_environment_or_capture_failed');
  const common={requestId:request.id,task:request.task,H0:request.workspaceRequest.candidate.H,report,sessionId,completeCapture:true,
    newNativeContext:!resumeCompletedFrom,nativeSessionResumed:!!resumeCompletedFrom,validationCorrection:reference,
    ...(firstInputContinuation?{firstInputContinuation}:{}),testsDirectory,tests,modelTests:projectModelTestResult(tests),treeSha256:treeHash(current),...runtime};
  if(!tests.passed){await readFailedValidationTests(testsDirectory,plan);const result={...common,status:'failed' as const,H1:null};save(join(directory,'result.json'),result);gate.phase='closed';await releaseWorkspace(plan.workspace,lease,'failed');return result;}
  const amendment=request.continuation?.amendment;
  if(report.decision==='no_change'&&!changed.length&&amendment&&(latest||native)&&tests.tools.some((t:Row)=>t.id==='supplement-'+amendment.inputSha256.slice(0,20)&&t.exitCode===0)){
   const result={...common,status:'no_change' as const,H1:null,coveringCandidate:plan.candidate.H,...(latest?{projectValidationCallId:latest.callId}:{}),
     testCandidateBinding:await bindProjectTestToCandidate(plan.workspace,plan.candidate,tests)};
   save(join(directory,'result.json'),result);gate.phase='closed';await releaseWorkspace(plan.workspace,lease,'no_change');return result;
  }
  if(report.decision!=='implemented'||!changed.length||!native&&(!['tongxu_read_file','tongxu_run_tests'].every(n=>exercised.includes(n))||!(projectFiles?['tongxu_replace_file','tongxu_create_file','tongxu_delete_file','tongxu_rename_file']:['tongxu_replace_file']).some(name=>exercised.includes(name))))throw new Error('implementation_actual_change_and_tests_required');
  if(!projectFiles){
   const calls=await Promise.all((await readdir(join(directory,'calls'))).filter(n=>n.endsWith('.json')).map(async n=>JSON.parse((await regular(join(directory,'calls',n))).toString())));
   if(!calls.some(c=>c.request.tool==='tongxu_run_tests'&&JSON.parse(c.response.contentItems[0].text).passed===true&&JSON.parse(c.response.contentItems[0].text).candidateTreeSha256===treeHash(current)))throw new Error('implementation_agent_did_not_test_current_tree');
  }
  const committed=await commitScopedCandidate(plan.workspace,directory,'commit',1,plan.candidate,current,grant,gate,'implement: correct registered validation for adopted Issue #'+request.issue.number,'tongxu controlled implementation runner');
  if(!projectFiles)await assertUnselectedGitUnchanged(plan.workspace,request.workspaceRequest.candidate.H,committed.candidate.H,[...plan.project!.materialPaths,...plan.project!.protectedPaths]);
  const diff=native?await gitReadOnly(plan.workspace,['diff','--no-ext-diff','--no-textconv','--binary',request.workspaceRequest.candidate.H,committed.candidate.H,'--']):committed.diff;
  const result={...common,...(latest?{projectValidationCallId:latest.callId}:{}),status:'completed' as const,H1:committed.candidate.H,candidate:committed.candidate,changed,diff,testCandidateBinding:await bindProjectTestToCandidate(plan.workspace,committed.candidate,tests),formalReview:false,published:false,userAccepted:false};save(join(directory,'result.json'),result);gate.phase='closed';await releaseWorkspace(plan.workspace,lease,'completed');return result;
 }catch(error){
  const reason=error instanceof Error?error.message:'implementation_unknown';
  try{
    await writeFile(dispatchRegistered?join(directory,'failure.json'):reference.nativeDirectory+'-bootstrap-failure.json',
      canonical({reason,automaticRetry:false,originalFilesPreserved:true}),{flag:'wx',mode:0o600});
    await session?.close();session=undefined;
    if(!dispatchRegistered)
      external.correctionBootstrapEnded(captureCorrectionBootstrap(reference.nativeDirectory,
        turnEntered?'before_input':launchAttempted?'initializing':'before_launch',reason,reference.inputSha256,program));
  }catch(proofError){
    if(!dispatchRegistered)throw new Error('implementation_validation_bootstrap_unknown',{cause:proofError});
    // The original dispatch was registered. Never classify it as unsent.
  }
  throw error;
 }finally{await session?.close();}
}

/** A single further turn on the very same interrupted native session, with
 * the original request, candidate base, checkout and permissions retained. */
export async function runNativeSupplementRecovery(proof:EndedHostFailureProof,request:ImplementationRequest,manifest:Row,
  ref:SupplementRecoveryReference,input:string,external:ImplementationGate&{priorSetups?:string[];beforeNativeLaunch?:()=>void}){
 const {record,initial,current}=requireEndedHostProof(proof),plan=proof.plan as RepairPlan;
 const operation=record.operationRoot,directory=join(operation,'supplement-recovery');
 const native=request.nativeExecution,choice=implementationChoice(request,plan,manifest);
 if(!native||choice&&choice.tool!=='codex'||!request.continuation?.amendment||request.continuation.endedRepair||
    ref.proofSha256!==proof.proofSha256||ref.inputSha256!==hash(input)||
    checkSupplementSetups({...ref,nativeDirectory:join(directory,'native')},external.priorSetups??[]).next.nativeDirectory!==ref.nativeDirectory)
   throw new Error('implementation_supplement_recovery_binding_changed');
 const {codexApiAccount}=await implementationBillingRoute(plan,request,choice);
 const grant=JSON.parse((await regular(plan.grant)).toString()) as Grant;
 validateProjectContract(plan.project!,grant);
 await mkdir(directory,{mode:0o700,recursive:true});
 let writer:RepairTools|undefined,lease:Awaited<ReturnType<typeof acquireWorkspace>>|undefined;
 let session:BoundedCodexSession|undefined;
 const refresh=async()=>{await external.refresh();if(await exists(join(operation,'revoked.json')))throw new Error('repair_revoked');};
 const testGate={refresh,start:(effect:()=>void)=>external.check(effect),expectedImage:external.testImage};
 const beforeTransport=()=>{
   assertEndedHostCurrent(proof);
   if(session?.sessionId!==ref.sessionId)throw new Error('implementation_supplement_recovery_session_changed');
   lease=takeRetainedWorkspace(plan.workspace,proof.lease);
   writer=new RepairTools(plan.workspace,directory,grant,lease,plan.nodeExecutable,structuredClone(current),plan.candidate.H,
     async testDirectory=>projectModelTestResult(await testProject(plan.workspace,testDirectory,plan.project!,testGate)),
     effect=>external.check(effect),refresh,undefined,undefined,initial,true);
   writer.handoffVerifiedNativeCorrection(ref.sessionId,'resumed_implementer_session');
 };
 try{
   assertEndedHostCurrent(proof);
   session=await BoundedCodexSession.start({...selectedProviderOptions(choice,'codex',plan.codexExecutable),directory:ref.nativeDirectory,
     operation,candidate:plan.candidate,role:'implementer',system:manifest.prompt.system,inputManifestSha256:manifest.inputManifestSha256,
     scopeSource:plan.scopeSource,arrangementSource:'Continue one verified interrupted supplement in its original assigned checkout',
     disabledMcpServers:plan.disabledMcpServers,allowedInstructionSources:plan.allowedInstructionSources,
     timeoutMs:ref.reportWaitMs,executionKind:plan.executionKind??'native_capture',beforeNativeLaunch:external.beforeNativeLaunch,
     nativeProject:{workspace:plan.workspace,checkRunning:()=>external.check(),resumeInterruptedFrom:ref.capture,
       rolePolicySource:request.workflowPrompt?undefined:'tongxu_implementation',
       ...(external.nativeCommandSession?{commandApproval:true}:{}),
       ...(codexApiAccount?{apiAccount:codexApiAccount}:{}),...(native==='inherit'?{}:{restriction:native})},
     beforeTurn:async()=>{await refresh();await external.refreshIssue?.();assertEndedHostCurrent(proof);},
     beforeSendSync:()=>external.check(),
     dispatchGate:send=>dispatchImplementation(external,send,beforeTransport)});
   connectNativeCommands(session,external,operation,()=>{
     if(!writer)throw new Error('implementation_supplement_recovery_session_changed');
     writer.assertInitialImplementationHandoff(ref.sessionId,record.treeSha256);
   },refresh);
   const report=await session.turn(input,plan.candidate,implementationOutputSchema(plan.candidate.H));
   await session.close();session=undefined;
   if(!writer||!lease||!['implemented','no_change','needs_owner'].includes(report.decision)||
      !ownedProcessGroupEnded(JSON.parse((await regular(join(ref.nativeDirectory,'process.json'))).toString()).pid))
     throw new Error('implementation_supplement_recovery_complete_report_required');
   const capture=await readImplementationCapture(request,plan,manifest,ref.nativeDirectory,operation);
   await verifyImplementationModel(request,plan,manifest,ref.nativeDirectory,false,ref);
   if(capture.binding.sessionId!==ref.sessionId||capture.turns.length!==1||
      canonical(JSON.parse(capture.turns[0]!.final!.text))!==canonical(report))throw new Error('implementation_complete_capture_required');
   const observed=await writer.observeEndedNativeChanges(),changed=writer.writableChanges(observed);
   const returned={requestId:request.id,task:request.task,H0:plan.project!.sourceCandidate.H,
     changed,treeSha256:treeHash(observed),report,sessionId:ref.sessionId,completeCapture:true,newNativeContext:false,
     nativeSessionResumed:true,supplementRecovery:ref,formalReview:false,published:false,userAccepted:false,
     nativeRuntime:await readImplementationNativeRuntime(ref.nativeDirectory,native,request,plan,manifest)};
   if(report.decision==='needs_owner'){
     if(changed.length||returned.treeSha256!==record.initialTreeSha256)throw new Error('implementation_report_change_mismatch');
     const result={...returned,status:'owner_decision_required' as const,H1:null};
     await writer.check();
     save(join(directory,'result.json'),result);writer.phase='closed';
     await releaseWorkspace(plan.workspace,lease,result.status);
     return result;
   }
   const unchanged=report.decision==='no_change';
   if(unchanged!==!changed.length)throw new Error('implementation_report_change_mismatch');
   // The original capture was sealed in tool order. The resume has no test
   // tool, so only the last verified original call could still be current.
   const last=record.testToolResults?.at(-1);
   const prior=last&&external.testImage?await readLatestProjectToolValidation(operation,record.nativeDirectory,plan):null;
   if(prior&&prior.callId!==last.callId)throw new Error('implementation_validation_calls_unknown');
   const reuse=prior&&prior.imageId===external.testImage&&treeHash(prior.tested)===treeHash(observed)&&
     prior.result.sourceInput.executionView==='project_candidate_checkout'&&prior.result.sourceInput.gitMetadataMounted===false?prior:null;
   const testsDirectory=reuse?.directory??join(directory,'post-repair');
   const tests=reuse?.result??await testProject(plan.workspace,testsDirectory,plan.project!,testGate);
   if(!tests.executionHealthy)throw new Error('project_test_environment_or_capture_failed');
   const common={...returned,tests,testsDirectory,modelTests:projectModelTestResult(tests)};
   if(!tests.passed||unchanged){
     const evidence=await readFailedValidationTests(testsDirectory,plan,false);
     if(treeHash(evidence.tested)!==common.treeSha256||canonical(evidence.result)!==canonical(tests)||
        external.testImage&&evidence.imageId!==external.testImage)throw new Error('implementation_validation_capture_changed');
     if(tests.passed&&!tests.tools.some((t:Row)=>t.id==='supplement-'+request.continuation!.amendment!.inputSha256.slice(0,20)&&t.exitCode===0))
       throw new Error('implementation_validation_capture_changed');
     const result=tests.passed?{...common,status:'no_change' as const,H1:null,coveringCandidate:plan.candidate.H,
       ...(reuse?{projectValidationCallId:reuse.callId}:{}),testCandidateBinding:await bindProjectTestToCandidate(plan.workspace,plan.candidate,tests)}:
       {...common,status:'failed' as const,H1:null,validationFailed:true};
     await writer.check();
     save(join(directory,'result.json'),result);writer.phase='closed';
     await releaseWorkspace(plan.workspace,lease,result.status);
     return result;
   }
   await mkdir(join(directory,'commit'),{mode:0o700});
   const committed=await commitScopedCandidate(plan.workspace,directory,'commit',1,plan.candidate,observed,grant,writer,
     'implement: finish original supplement for Issue #'+request.issue.number,'tongxu controlled implementation runner');
   const testCandidateBinding=await bindProjectTestToCandidate(plan.workspace,committed.candidate,tests);
   const diff=await gitReadOnly(plan.workspace,['diff','--no-ext-diff','--no-textconv','--binary',plan.project!.sourceCandidate.H,committed.candidate.H,'--']);
   const result={...common,status:'completed' as const,H1:committed.candidate.H,candidate:committed.candidate,diff,
     ...(reuse?{projectValidationCallId:reuse.callId}:{}),testCandidateBinding};
   save(join(directory,'result.json'),result);writer.phase='closed';
   await releaseWorkspace(plan.workspace,lease,'completed');
   return result;
 }finally{await session?.close();}
}
