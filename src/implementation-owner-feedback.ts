import {implementationFileBytes} from './implementation-capture.js';
import {bindProjectTestToCandidate,projectModelTestResult,type ProjectContract} from './project-repair.js';
import {verifyImplementationEdits} from './implementation-edits.js';
import {readImplementationCapture,readImplementationNativeRuntime,verifyImplementationModel,supplementOwnerDecision} from './implementation-ai.js';
import {endedNativeTimeout,readEndedHostReport,isEndedHostFailure} from './implementation-readonly-failure.js';
import {assertFirstInputHistory} from './implementation-first-send.js';
import {checkRecordedSupplementSetups,validationResultCapture,readRecordedValidationFailure,readFailedValidationTests,readLatestProjectToolValidation,verifyValidationFiles} from './implementation-validation.js';
import {assertUnselectedGitUnchanged} from './repair-workspace.js';
import {lstatSync,readFileSync,readdirSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {canonical} from './comparison.js';
import {hash} from './snapshot.js';
import {exactKeys,isAuthorityDigest} from './authority-contract.js';
import {messageId} from './message-contract.js';
import {regular,tree,treeHash,orderedProjectTree,indexedFileStat,projectFilePath,projectWorkspaceFileLimit,projectWorkspaceTreeLimit,type Tree} from './repair-workspace.js';
import {observeTaskWorkspace,taskGitReadSync,type TaskObservation} from './task-source.js';
import type {DevelopmentTask} from './task-contract.js';
import type {ImplementationRequest} from './issue-implementation.js';
import type {WorkIntegrationCriteria} from './project-work-integration-preview.js';

type Row=Record<string,any>;
export type ImplementationOwnerTarget={source:string;requestId:string;task:string;operation:string;requestSha256:string};
export type OwnerContactReference={task:string;key:string};
export type ImplementationOwnerSnapshot={target:ImplementationOwnerTarget;state:Row;request:Row;definition:DevelopmentTask;family:Row[];resourcesSettled:boolean;currentAdoption:string|null};
type FileRef={path:string;sha256:string|null};
export type ImplementationOwnerProof={target:ImplementationOwnerTarget;logicalOwner:string;resultSha256:string;H:string;treeSha256:string;adoption:string;observation:TaskObservation;files:FileRef[];definition:DevelopmentTask;material:Row;nativeGitFiles?:true};
const issued=new WeakMap<object,string>();

export function implementationOwnerTarget(value:unknown):value is ImplementationOwnerTarget{
 const t=value as Row;
 return !!t&&exactKeys(t,['source','requestId','task','operation','requestSha256'])&&messageId(t.source)&&messageId(t.requestId)&&isAuthorityDigest(t.task)&&messageId(t.operation)&&isAuthorityDigest(t.requestSha256);
}
export function ownerContactReference(value:unknown):value is OwnerContactReference{
 const r=value as Row;return !!r&&exactKeys(r,['task','key'])&&isAuthorityDigest(r.task)&&isAuthorityDigest(r.key);
}

/** Only the completed request can name its new commit or the existing commit it actually tested. */
export function implementationResultHead(result:Row|undefined):string|null{
 if(result?.status==='completed'&&typeof result.H1==='string')return result.H1;
 return result?.status==='no_change'&&result.H1===null&&typeof result.H0==='string'&&result.coveringCandidate===result.H0?result.H0:null;
}

export function implementationFormalCriteria(request:ImplementationRequest,task:Pick<DevelopmentTask,'goal'|'acceptance'>,report:Row):WorkIntegrationCriteria|undefined{
  const H=implementationResultHead(report),testPlanSha256=report.tests?.testPlanSha256;
  if(!H||report.tests?.passed!==true||report.completeCapture!==true||!isAuthorityDigest(testPlanSha256)||
     testPlanSha256!==request.workspaceRequest.testPlanSha256||report.testCandidateBinding?.candidate?.H!==H||
     report.testCandidateBinding.testPlanSha256!==testPlanSha256)return;
  const {goal,acceptance}=task;
  return {requestId:request.id,testPlanSha256,requirements:{goal,acceptance,
    requirementSha256:request.continuation?.amendment?.inputSha256??request.issue.bodySha256}};
}

// The resume link only lists the protocol files. The queue also sealed both
// exits and stream captures before handing over the writer. Recheck those
// originals without requiring today's checkout to match the pre-resume tree.
async function verifySupplementRecovery(state:Row){
 const recovery=state.result.supplementRecovery,prepared=state.supplementRecovery;
 const proof=prepared?.proof,record=proof?.record,capture=recovery.capture;
 if(state.phase!=='returned'||!state.result.nativeSessionResumed||
    !['completed','failed','no_change'].includes(state.result.status)&&!supplementOwnerDecision(state.result,record?.initialTreeSha256)||
    state.result.status==='no_change'&&state.result.coveringCandidate!==state.H0||
    !record||record.failureKind!==endedNativeTimeout||hash(canonical(proof))!==recovery.proofSha256||
    record.operationRoot!==state.plan.operationRoot||record.operation!==state.operation||
    record.requestSha256!==state.requestSha256||record.planSha256!==state.plan.sha256||
    record.sessionId!==state.result.sessionId||recovery.sessionId!==record.sessionId||
    prepared.ref.nativeDirectory!==join(record.operationRoot,'supplement-recovery','native')||!capture?.sameSupplement||
    capture.directory!==record.nativeDirectory||capture.history!==record.history||
    canonical(recovery)!==canonical(checkRecordedSupplementSetups(prepared.ref,prepared.setupDigests??[])))
   throw new Error('implementation_supplement_recovery_binding_changed');
 const files:Record<string,string>={};
 for(const directory of [capture.directory,capture.history]){
  for(const name of ['process.json','exit.json','capture-status.json','stdin.ndjson','stdout.ndjson','stderr.txt']){
   const path=join(directory,name);
   files[path]=record.files[path];
  }
 }
 await verifyValidationFiles({files});
}

/** The original implementation result is checked against its actual ended
 * native capture. Its SQLite result remains authoritative; no new model runs. */
export async function readImplementationResult(state:Row,inspectTestImage?:(imageId:string,capture:{directory:string;plan:{project:ProjectContract};tests:ReturnType<typeof projectModelTestResult>})=>void){
 if(!state.result)throw new Error('implementation_original_report_not_available');
 const use=state.phase==='returned'?'recorded':'execution';
 const validationCallId=state.result.projectValidationCallId;
 const covered=state.result.coveringCandidate!==undefined;
 if(covered&&(!validationCallId&&!state.plan.request.nativeExecution||state.result.status!=='no_change'||state.result.H1!==null||
    state.result.coveringCandidate!==state.H0||!state.plan.request.continuation?.amendment))
   throw new Error('implementation_validation_capture_changed');
 if(validationCallId!==undefined&&(!state.result.completeCapture||!covered&&state.result.status!=='completed'||
    state.plan.request.workspaceRequest.projectFiles!==true||typeof validationCallId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(validationCallId)))
  throw new Error('implementation_validation_capture_changed');
 if(isEndedHostFailure(state.result.failureKind))return readEndedHostReport(state);
 // Closing the initial failure does not create a correction session.
 // Its queue record seals the entire original capture and the selected test.
 const closedInitial=state.result.status==='failed'&&!state.result.validationCorrection&&!state.result.supplementRecovery;
 if(closedInitial){
  const failed=state.validationFailure;
  if(!failed||!state.result.completeCapture||state.result.failureClosure?.failureSha256!==hash(canonical(failed))||
     failed.testsDirectory!==state.result.testsDirectory||failed.treeSha256!==state.result.treeSha256)
    throw new Error('implementation_validation_original_changed');
  await readRecordedValidationFailure(state);
 }
 if(state.result.completeCapture){
  const root=state.plan.operationRoot,recovery=state.result.supplementRecovery;
  if(recovery)await verifySupplementRecovery(state);
  const native=recovery?.nativeDirectory??await validationResultCapture(state);
  const manifest=JSON.parse((await regular(join(root,'input-manifest.json'))).toString()),{inputManifestSha256,...original}=manifest;
  const plan=JSON.parse((await regular(state.plan.path)).toString());
  const capture=await readImplementationCapture(state.plan.request,plan,manifest,native,root);
  await verifyImplementationModel(state.plan.request,plan,manifest,native,false,recovery);await verifyImplementationEdits(state,plan,manifest,native);
  if(recovery||state.result.validationCorrection||state.plan.request.retainedNative){
   const resumed='nativeResumeReplyId' in capture.binding&&capture.binding.nativeResumeReplyId!==undefined;
   if(resumed!==(state.result.nativeSessionResumed===true)||state.result.newNativeContext===resumed)
    throw new Error('implementation_validation_capture_changed');
  }
  if(state.plan.request.nativeExecution){
   const observed=await readImplementationNativeRuntime(native,state.plan.request.nativeExecution,state.plan.request,plan,manifest);
   // A first-failure closure stores the runtime in the sealed capture,
   // without a second copy on the terminal result.
   if(!(closedInitial&&state.result.nativeRuntime===undefined)&&canonical(state.result.nativeRuntime)!==canonical(observed)){
    // Earlier Codex subscription receipts omitted these two display fields.
    // The provider, approval policy and sandbox still have to match the capture.
    if(!('sandbox' in observed)||observed.billingRoute!=='chatgpt_subscription')
     throw new Error('implementation_native_execution_changed');
    const {networkAccess:_network,instructionSourceCount:_instructions,...legacy}=observed;
    if(canonical(state.result.nativeRuntime)!==canonical(legacy))throw new Error('implementation_native_execution_changed');
   }
  }
  if(hash(canonical(original))!==inputManifestSha256||capture.binding.inputManifestSha256!==inputManifestSha256||capture.binding.role!=='implementer'||capture.binding.sessionId!==state.result.sessionId||manifest.planSha256!==state.plan.sha256||canonical(manifest.request)!==canonical(state.plan.request)||capture.turns.length!==1||canonical(JSON.parse(capture.turns[0]!.final!.text))!==canonical(state.result.report))throw new Error('implementation_original_capture_changed');
  if(state.result.baselineFailure){
   const baseline=await readLatestProjectToolValidation(root,native,plan,undefined,undefined,use);
   if(state.result.status!=='owner_decision_required'||state.result.H1!==null||baseline.result.passed||
      baseline.callId!==state.result.baselineFailure.callId||canonical(baseline.result)!==canonical(state.result.baselineFailure.tests))
     throw new Error('implementation_validation_capture_changed');
  }
  if(recovery&&state.result.status!=='owner_decision_required'){
   const post=join(root,'supplement-recovery','post-repair');
   const prior=state.supplementRecovery.proof.record.testToolResults?.at(-1);
   if(state.result.treeSha256!==state.result.tests?.candidateTreeSha256||
      state.result.report.decision!==(state.result.changed.length?'implemented':'no_change')||
      state.result.testsDirectory!==post&&(!prior||state.result.testsDirectory!==join(root,'tests','tool-'+prior.callId)||
        state.result.tests.sourceInput.gitMetadataMounted!==false||
        state.result.status!=='failed'&&validationCallId!==prior.callId)||
      state.result.testsDirectory===post&&validationCallId!==undefined)
     throw new Error('implementation_validation_capture_changed');
  }
  if((covered||state.result.status==='completed')&&manifest.request.workspaceRequest.projectFiles){
   try{
    const postRepair=recovery?join(root,'supplement-recovery','post-repair'):state.result.validationCorrection?join(root,'validation-correction','post-repair'):join(root,'attempt-1','post-repair-1');
    const validation=validationCallId===undefined
     ? await readFailedValidationTests(postRepair,plan,false,undefined,use)
     : await readLatestProjectToolValidation(state.result.validationCorrection?join(root,'validation-correction'):root,recovery?.capture.directory??native,plan,undefined,undefined,use);
    if(covered&&(plan.candidate.H!==state.H0||!validation.result.tools.some((tool:Row)=>tool.id==='supplement-'+manifest.request.continuation.amendment.inputSha256.slice(0,20)&&tool.exitCode===0)||
       canonical(await bindProjectTestToCandidate(plan.workspace,plan.candidate,validation.result))!==canonical(state.result.testCandidateBinding)))throw new Error('implementation_validation_capture_changed');
    if(validationCallId!==undefined&&(!('callId' in validation)||validation.callId!==validationCallId)||
       !validation.result.passed||canonical(validation.result)!==canonical(state.result.tests)||
       hash(canonical(validation.result))!==state.result.testCandidateBinding?.testResultCanonicalSha256)throw new Error('implementation_validation_capture_changed');
    inspectTestImage?.(validation.imageId,{directory:'directory' in validation?validation.directory as string:postRepair,
      plan:{project:plan.project},tests:projectModelTestResult(validation.result)});
   }catch{throw new Error('implementation_validation_capture_changed');}
  }
 }
 if(state.result.status==='completed'&&state.plan.request.workspaceRequest.materialView==='selected_files'){
  const project=state.plan.request.workspaceRequest;
  await assertUnselectedGitUnchanged(state.plan.workspace,state.H0,state.result.H1,[...project.materialPaths,...project.protectedPaths]);
  if(project.expectedImage){
   const plan=JSON.parse((await regular(state.plan.path)).toString()),root=state.plan.operationRoot;
   const directory=state.result.validationCorrection?join(root,'validation-correction','post-repair'):join(root,'attempt-1','post-repair-1');
   const observed=await readFailedValidationTests(directory,plan,false,undefined,use);
   if(plan.project.expectedImage!==project.expectedImage||observed.imageId!==project.expectedImage||!observed.result.passed||
      canonical(observed.result)!==canonical(state.result.tests)||hash(canonical(observed.result))!==state.result.testCandidateBinding?.testResultCanonicalSha256)
    throw new Error('implementation_validation_capture_changed');
   inspectTestImage?.(observed.imageId,{directory,plan:{project:plan.project},tests:projectModelTestResult(observed.result)});
  }
 }
 if(state.result.status==='failed'){
  const p=JSON.parse((await regular(state.plan.path)).toString()),directory=state.result.testsDirectory;
  const root=state.plan.operationRoot,recovery=state.result.supplementRecovery;
  const attempt=closedInitial||recovery?root:join(root,'validation-correction');
  const post=join(attempt,recovery?'supplement-recovery/post-repair':closedInitial?'attempt-1/post-repair-1':'post-repair');
  const native=recovery?.capture.directory??(closedInitial?state.validationFailure.nativeDirectory:state.result.validationCorrection.nativeDirectory);
  const t=directory===post?await readFailedValidationTests(directory,p,true,undefined,use):
    await readLatestProjectToolValidation(attempt,native,p,undefined,undefined,use);
  if(('directory' in t&&t.directory!==directory)||t.result.passed!==false||canonical(t.result)!==canonical(state.result.tests)||state.result.H1!==null)throw new Error('implementation_validation_capture_changed');
  inspectTestImage?.(t.imageId,{directory,plan:{project:p.project},tests:projectModelTestResult(t.result)});
 }
 return {id:state.id,task:state.task,issue:state.issue,operation:state.operation,...state.result,...(state.validationFailure?{originalValidationFailure:{report:state.validationFailure.report,tests:state.validationFailure.tests,sessionId:state.validationFailure.sessionId}}:{})};
}

/** These are reads of the completed, bounded workspace, including ignored and
 * untracked files. Git's working-tree filters and hooks are never executed. */
function sourceTreeSync(definition:DevelopmentTask,nativeGitFiles=false):Tree{
 const {workspace}=definition;
 if(realpathSync(workspace)!==workspace)throw new Error('owner_feedback_workspace_changed');
 const result:Tree=Object.create(null);let bytes=0;
 const record=(path:string,full:string,s:ReturnType<typeof lstatSync>)=>{
  if(!s?.isFile()||s.nlink!==1||Number(s.size)>projectWorkspaceFileLimit||realpathSync(full)!==full)throw new Error('owner_feedback_workspace_changed');
  const b=readFileSync(full);if(b.length!==s.size)throw new Error('owner_feedback_workspace_changed');if((bytes+=b.length)>projectWorkspaceTreeLimit)throw new Error('owner_feedback_source_limit');
  result[path]={sha256:hash(b),bytes:b.length,text:new TextDecoder('utf8',{fatal:true}).decode(b),executable:Number(s.mode)&0o111};
  if(Object.keys(result).length>2048)throw new Error('owner_feedback_source_limit');
 };
 const walk=(sub:string)=>{for(const name of readdirSync(join(workspace,sub)).sort()){
  if(!sub&&name==='.git')continue;
  const path=sub?sub+'/'+name:name,full=join(workspace,path),s=lstatSync(full);
  if(s.isSymbolicLink()||!projectFilePath(path))throw new Error('owner_feedback_workspace_changed');
  if(s.isDirectory())walk(path);
  else record(path,full,s);
 }};
 if(nativeGitFiles){
   for(const path of new Set(taskGitReadSync(definition,['ls-files','-z','--cached','--others','--exclude-standard']).split('\0').filter(Boolean))){
     if(!projectFilePath(path))throw new Error('owner_feedback_workspace_changed');
     const full=join(workspace,path),s=indexedFileStat(full);
     if(s)record(path,full,s);
   }
 }else walk('');
 if(Buffer.byteLength(JSON.stringify(result))>projectWorkspaceTreeLimit)throw new Error('owner_feedback_source_limit');
 return nativeGitFiles?orderedProjectTree(result):result;
}
function absent(path:string){try{lstatSync(path);return false;}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return true;throw e;}}
export function assertImplementationOwnerSourceSync(proof:ImplementationOwnerProof){
 const p=proof.definition;
 if(taskGitReadSync(p,['rev-parse','--verify','HEAD^{commit}']).trim()!==proof.H||!absent(join(p.workspace,'.git','tongxu-writer.json'))||!absent(join(p.workspace,'.git','index.lock'))||treeHash(sourceTreeSync(p,proof.nativeGitFiles))!==proof.treeSha256)throw new Error('owner_feedback_source_no_longer_current');
 try{taskGitReadSync(p,['diff-index','--cached','--quiet',proof.H,'--']);}catch{throw new Error('owner_feedback_index_changed');}
 for(const f of proof.files){if(f.sha256===null){if(!absent(f.path))throw new Error('owner_feedback_original_capture_changed');continue;}const s=lstatSync(f.path);if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||s.size>implementationFileBytes(f.path,32*1024*1024)||realpathSync(f.path)!==f.path||hash(readFileSync(f.path))!==f.sha256)throw new Error('owner_feedback_original_capture_changed');}
}
export function checkImplementationOwnerSnapshot(snapshot:ImplementationOwnerSnapshot,proof?:ImplementationOwnerProof){
 const {target:t,state:s,request:r}=snapshot;
 if(!implementationOwnerTarget(t)||s.source!==t.source||s.id!==t.requestId||s.task!==t.task||s.operation!==t.operation||s.requestSha256!==t.requestSha256||r.task!==t.task||r.id!==t.requestId)throw new Error('owner_feedback_original_target_changed');
 if(s.stopped||s.phase!=='returned'||!['completed','no_change'].includes(s.result?.status)||!s.result.completeCapture||!snapshot.resourcesSettled)throw new Error('owner_feedback_original_pending_or_unknown');
 const latest=snapshot.family.filter(x=>x.logicalOwner===s.logicalOwner&&x.result?.status!=='cancelled_unstarted').at(-1);
 if(!latest||latest.id!==s.id||latest.operation!==s.operation)throw new Error('owner_feedback_original_result_superseded');
 if(snapshot.currentAdoption!==r.adoptedScope.adoption)throw new Error('owner_feedback_adopted_requirement_changed');
 if(proof){
  if(canonical(proof.target)!==canonical(t)||proof.logicalOwner!==s.logicalOwner||proof.resultSha256!==hash(canonical(s.result))||proof.adoption!==snapshot.currentAdoption||proof.H!==(s.result.H1??s.result.H0))throw new Error('owner_feedback_fixed_result_changed');
  assertFirstInputHistory(s);
 }
}

export async function readImplementationOwnerProof(snapshot:ImplementationOwnerSnapshot):Promise<ImplementationOwnerProof>{
 checkImplementationOwnerSnapshot(snapshot);
 const {state:s,request:r,definition}=snapshot,result=await readImplementationResult(s),H=result.H1??result.H0;
 if(result.H0!==r.workspaceRequest.candidate.H||result.status==='completed'&&(!result.H1||result.H1===result.H0||result.testCandidateBinding?.candidate?.H!==H)||definition.workspace!==s.plan.workspace)throw new Error('owner_feedback_original_result_changed');
 const current=await tree(definition.workspace,true,!!r.nativeExecution),expected=result.status==='completed'?result.treeSha256:treeHash(JSON.parse((await regular(join(s.plan.operationRoot,'initial-tree.json'),20*1024*1024)).toString()));
 if(treeHash(current)!==expected)throw new Error('owner_feedback_source_no_longer_current');
 const native=await validationResultCapture(s),names=['completed.json','binding.json','reconciled-tools.json','expected-requests.json','exit.json','stdout.ndjson','stdin.ndjson','stderr.txt','capture-status.json','capture-failure.json','native-tool-transports.json'];
 if(r.nativeExecution)names.push('launch.json','process.json','executable.json','native-project.json','profile.json','profile-observed.json','session.json','selection.json','prompt-boundaries.ndjson');
 if(s.firstInputContinuation||s.validationCorrection)names.push('inputs.json','thread.json','executable.json','effective-config.json','launch.json','process.json');
 const files:FileRef[]=[];for(const name of new Set(names)){const path=join(native,name);try{files.push({path,sha256:hash(await regular(path,implementationFileBytes(path,32*1024*1024)))});}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;files.push({path,sha256:null});}}
 for(const name of ['input-manifest.json','initial-tree.json']){const path=join(s.plan.operationRoot,name);files.push({path,sha256:hash(await regular(path,20*1024*1024))});}
 for(const [name,sha256] of Object.entries(s.firstInputContinuation?.proof.files??{}) as Array<[string,string]>)files.push({path:join(r.workspaceRequest.executionRoot,name),sha256});
 for(const [path,sha256] of Object.entries(s.validationFailure?.files??{}) as Array<[string,string]>)files.push({path,sha256});
 const observation=await observeTaskWorkspace(definition);
 if(observation.head!==H)throw new Error('owner_feedback_source_no_longer_current');
 const proof:ImplementationOwnerProof={target:snapshot.target,logicalOwner:s.logicalOwner,resultSha256:hash(canonical(s.result)),H,treeSha256:expected,adoption:r.adoptedScope.adoption,definition,observation,files,...(r.nativeExecution?{nativeGitFiles:true as const}:{}),
  material:{kind:'tongxu-original-implementation-owner-feedback',originalTarget:snapshot.target,logicalOwner:s.logicalOwner,originalNativeSession:result.sessionId,newReadonlyContext:true,nativeSessionResumed:false,H0:result.H0,H1:result.H1,effectiveHead:H,issue:{number:r.issue.number,bodySha256:r.issue.bodySha256,adoption:r.adoptedScope.adoption,scopeBodySha256:r.adoptedScope.bodySha256},originalReport:result.report,originalResultSha256:hash(canonical(s.result)),permissionsGranted:false}};
 assertImplementationOwnerSourceSync(proof);assertFirstInputHistory(s);
 issued.set(proof,hash(canonical(proof)));return proof;
}
export function requireIssuedImplementationOwnerProof(proof:ImplementationOwnerProof){if(issued.get(proof)!==hash(canonical(proof)))throw new Error('owner_feedback_actual_source_proof_required');assertImplementationOwnerSourceSync(proof);return proof;}
