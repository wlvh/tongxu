import {claudeSetupOnly} from './live-claude-project.js';
import {acpOptions,nativeInitializeParams} from './additional-cli.js';
import {implementationFileBytes,implementationOutputBytes} from './implementation-capture.js';
import {inspectRolePrompt} from './role-prompts.js';
import {implementationFirstInput} from './implementation-first-input.js';
import type {RepairPlan} from './repair.js';
import {replayImplementationWrite} from './implementation-edits.js';
import {implementationEditProfile,replacementText} from './repair-edits.js';
import {type SupplementRecoveryReference,implementationPolicySource,implementationTools,readExternalImplementation,readImplementationCapture,verifyImplementationModel} from './implementation-ai.js';
import {readdir} from 'node:fs/promises';
import {basename,dirname,join} from 'node:path';
import {canonical,samples} from './comparison.js';
import {hash} from './snapshot.js';
import {regular,exists,gitReadOnly,tree,treeHash,scopeChanges,changedWorkspacePaths,processState,ownedProcessGroupEnded,checkRepairIndex,projectTestNamespace,indexedFileStat,projectFilePath,type Tree,type Grant,type Lease} from './repair-workspace.js';
import {checkProjectOutputs,projectTestPlan,projectModelTestResult} from './project-repair.js';
import {dockerTerminalEvidence,dockerEvidenceMatches} from './docker-sandbox.js';
import {implementationOutputSchema} from './repair-native.js';
import {implementationCaptureDirectory} from './implementation-first-send.js';
import {fingerprint} from './verification.js';
import {execFile,execFileSync} from 'node:child_process';
import {readFileSync,lstatSync,readdirSync,existsSync,realpathSync,type Stats} from 'node:fs';
import {promisify} from 'node:util';
import {safeEnv,projectRepairToolsFor} from './repair-workspace.js';
type Row=Record<string,any>;
const exec=promisify(execFile),gitRead=async(w:string,a:string[])=>(await exec('/usr/bin/git',['--no-replace-objects','-c','core.hooksPath=/dev/null','-c','core.fsmonitor=false','-C',w,...a],{env:{...safeEnv,GIT_OPTIONAL_LOCKS:'0',GIT_NO_LAZY_FETCH:'1'},timeout:15000,maxBuffer:8*1024*1024})).stdout.trim();
const json=async(p:string)=>JSON.parse((await regular(p,implementationFileBytes(p,32*1024*1024))).toString());
export type ValidationLogSelection={tool:string;stream:'stdout'|'stderr'};
type LogOriginal={bytes:number;sha256:string;previewTruncated:boolean};
export async function verifyValidationFiles(record:Row){for(const [p,sha] of Object.entries(record.files))if(hash(await regular(p,implementationFileBytes(p,32*1024*1024)))!==sha)throw new Error('implementation_validation_original_changed');}
// The client exit was observed before the final container inspection and
// removal. A sealed result outlives the numeric PID. Reconciliation and
// admission of new work also require that no live client can still write.
export type ValidationUse='execution'|'recorded';
function dockerClientClosed(record:Row,use:ValidationUse){
 const {clientPid,clientExit,exitCode,finishedAt}=record;
 return Number.isSafeInteger(clientPid)&&clientPid>=2&&Number.isInteger(exitCode)&&
   (clientExit===0||clientExit===exitCode)&&Number.isFinite(Date.parse(finishedAt))&&
   (use==='recorded'||processState(clientPid)==='ended');
}

/** A completed healthy failed test is distinct from a broken/unknown run.
 * This reads original Docker evidence only; it never launches/reconciles. */
export async function readFailedValidationTests(directory:string,plan:Row,requireFailed=true,logSelection?:ValidationLogSelection,use:ValidationUse='execution'){
 const result=await json(join(directory,'result.json')),input=await json(join(directory,'input.json')),intent=await json(join(directory,'test-intent.json')),progress=await json(join(directory,'test-progress.json')),fixed=await projectTestPlan(plan.project),tested=await tree(join(directory,!plan.project.projectFiles&&plan.project.materialView?'material-work':'work'),true,false,!!fixed.dependencies),frozen=treeHash(tested);
 checkProjectOutputs(tested,fixed.generatedDirectories);
 if(canonical(intent.generatedDirectories)!==canonical(fixed.generatedDirectories))throw new Error('implementation_validation_test_unknown');
 const last=result.tools.at(-1);
 // The runner stops at the first failed command, so a rejected prefix can be complete evidence.
 const earlyFailure=result.passed===false&&result.tools.length<fixed.plan.tools.length&&
  last?.status==='failed'&&Number.isInteger(last.exitCode)&&last.exitCode!==0&&
  result.tools.slice(0,-1).every((t:any)=>t.status==='completed'&&t.exitCode===0);
 if((requireFailed&&result.passed!==false)||typeof result.passed!=='boolean'||result.exit?.code!==(result.passed?0:1)||result.executionHealthy!==true||result.failure!==null||result.candidateTreeSha256!==frozen||input.candidateTreeSha256!==frozen||intent.candidateTreeSha256!==frozen||intent.directory!==directory||intent.workspace!==plan.workspace||intent.kind!=='registered-project-tests-v1'||progress.phase!=='completed'||progress.toolsRequested!==result.tools.length||(!earlyFailure&&result.tools.length!==fixed.plan.tools.length)||[result,input,intent].some(x=>x.testPlanSha256!==plan.project.testPlanSha256)||canonical(input.sourceCandidate)!==canonical(plan.project.sourceCandidate)||result.sourceInput?.sourceHead!==plan.candidate.H||input.H!==result.H||input.T!==result.T||await gitRead(join(directory,'work'),['rev-parse','HEAD'])!==result.H||await gitRead(join(directory,'work'),['rev-parse','HEAD^{tree}'])!==result.T||await fingerprint(join(directory,'work'),Object.keys(tested))!==input.preFingerprint||input.dependencyHash!==plan.project.dependencyHash||canonical(input.protectedPaths)!==canonical(plan.project.protectedPaths))throw new Error('implementation_validation_test_unknown');
 if(Boolean(result.sourceInput.nativeWorkingTree)!==Boolean(plan.project.nativeWorkingTree))throw new Error('implementation_validation_test_unknown');
 const checkout=result.sourceInput.executionView==='project_candidate_checkout'?join(directory,'candidate-checkout'):null;
 if(checkout&&(!plan.project.projectFiles||result.sourceInput.gitMetadataMounted!==false||await exists(join(checkout,'.git'))||treeHash(await tree(checkout,true,false,!!fixed.dependencies))!==frozen))throw new Error('implementation_validation_test_unknown');
 const probeDir=join(directory,'runtime/probe'),probeBytes=await regular(join(probeDir,'execution.json')),probe=JSON.parse(probeBytes.toString());
 if(plan.project.expectedImage!==undefined&&probe.connection?.imageId!==plan.project.expectedImage)
  throw new Error('project_work_test_image_changed');
 if(dockerTerminalEvidence(probeBytes,fixed.plan.executor!,probeDir)!=='ended'||!dockerClientClosed(probe,use)||probe.after?.State?.ExitCode!==0||probe.after.State.OOMKilled===true||probe.status!=='completed'||probe.exitCode!==0||probe.capture?.complete!==true||hash(await regular(join(probeDir,'stdout')))!==probe.capture.stdoutSha256||hash(await regular(join(probeDir,'stderr')))!==probe.capture.stderrSha256)throw new Error('implementation_validation_test_unknown');
 const clients:number[]=[probe.clientPid];
 const originals:Array<{stdoutOriginal:LogOriginal;stderrOriginal:LogOriginal}>=[];
 let log:Buffer|undefined;
 for(const [i,t] of result.tools.entries()){
  const dir=join(directory,'tool-'+i),raw=await regular(join(dir,'execution.json')),r=JSON.parse(raw.toString()),out=await regular(join(dir,'stdout'),4*1024*1024),err=await regular(join(dir,'stderr'),4*1024*1024);
  const stdout=out.toString(),stderr=err.toString();
  const stdoutOriginal={bytes:out.length,sha256:hash(out),previewTruncated:stdout.length>16000};
  const stderrOriginal={bytes:err.length,sha256:hash(err),previewTruncated:stderr.length>16000};
  const tool=fixed.plan.tools[i]!,ids=tool.expectedSampleIds??[];
  const generated=plan.project.generatedDirectories.map((path:string,index:number)=>({path,source:join(directory,'generated-'+index),
    writable:tool.writableOutputs?.includes(path)??false}));
  if(generated.length&&(r.paths?.readOnlyWork!==true||canonical(r.paths.outputMounts)!==canonical(generated)))
    throw new Error('implementation_validation_test_unknown');
  let sampleSet;
  if(ids.length){
   const resultPath=join(directory,'output',String(i),'result.json');
   const material=await exists(resultPath)?await regular(resultPath,4*1024*1024):null;
   let value:unknown;
   try{if(material)value=JSON.parse(material.toString());}catch{/* Missing sample coverage matches the runner. */}
   sampleSet=samples(value,ids,t.exitCode===0);
  }
  if(checkout&&r.paths?.work!==checkout||canonical(r.connection)!==canonical(probe.connection)||!dockerClientClosed(r,use)||r.after?.State?.OOMKilled===true||hash(raw)!==t.dockerRecordSha256||stdoutOriginal.sha256!==t.stdoutSha256||stderrOriginal.sha256!==t.stderrSha256||t.stdout!==stdout.slice(0,16000)||t.stderr!==stderr.slice(0,16000)||!t.inputUnchanged||!t.dependenciesUnchanged||canonical(t.sampleSet)!==canonical(sampleSet)||canonical(t.registeredSampleIds)!==canonical(ids)||t.id!==tool.id||canonical(t.argv)!==canonical(tool.argv)||!dockerEvidenceMatches(raw,fixed.plan.executor!,{run:frozen,stage:i,tool:t.id,head:result.H,tree:result.T,planHash:plan.project.testPlanSha256},{...t,dockerExecutionDirectory:'tool-'+i,stdout:stdoutOriginal,stderr:stderrOriginal},tool.timeoutMs))throw new Error('implementation_validation_test_unknown');
  clients.push(r.clientPid);
  originals.push({stdoutOriginal,stderrOriginal});
  if(logSelection&&logSelection.tool===t.id)log=logSelection.stream==='stdout'?out:err;
 }
 if(result.passed!==(result.tools.length===fixed.plan.tools.length&&result.tools.every((t:any)=>t.exitCode===0&&t.status==='completed'&&(!t.sampleSet||t.sampleSet.complete&&t.sampleSet.samples.every((sample:any)=>sample.status==='ok'))))||result.sourceInput.frozenWorkingTreeSha256!==frozen||result.sourceInput.testedCommit!==result.H||result.sourceInput.testedTree!==result.T||result.sourceInput.sourceHeadTree!==await gitRead(plan.workspace,['rev-parse',plan.candidate.H+'^{tree}']))throw new Error('implementation_validation_test_unknown');
 const unexecutedTools=fixed.plan.tools.slice(result.tools.length).map(tool=>tool.id);
 for(let i=result.tools.length;i<fixed.plan.tools.length;i++)if(await exists(join(directory,'tool-'+i))||await exists(join(directory,'output',String(i))))throw new Error('implementation_validation_test_unknown');
 return {result,tested,controllerPid:intent.controllerPid,unexecutedTools,originals,clients,log,imageId:probe.connection.imageId as string};
}

/** Read after validating the native capture. Its tool order determines which
 * execution is current, even if an earlier execution of the same tree passed. */
export async function readLatestProjectToolValidation(operation:string,native:string,plan:Row,logSelection?:ValidationLogSelection,
  capture?:{pairs:Row[];turns:ReadonlySet<string>},use:ValidationUse='execution'){
 const pairs:Row[]=capture?.pairs??await json(join(native,'reconciled-tools.json'));
 const executions=new Map<string,Row>();
 for(const item of pairs){
  const request=item.request.params;
  if(request.tool!=='tongxu_run_tests'||capture&&!capture.turns.has(request.turnId))continue;
  if(typeof request.callId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(request.callId))throw new Error('implementation_validation_calls_unknown');
  const prior=executions.get(request.callId);
  if(prior){
   if(canonical(prior.request.params)!==canonical(request)||canonical(prior.response.result)!==canonical(item.response.result))throw new Error('implementation_validation_calls_unknown');
   continue;
  }
  executions.set(request.callId,item);
 }
 const pair=[...executions.values()].at(-1);
 if(!pair)throw new Error('implementation_actual_change_and_tests_required');
 const callId=pair.request.params.callId;
 const receipt=await json(join(operation,'calls',callId+'.json'));
 const observed=JSON.parse(receipt.response.contentItems[0].text);
 const directory=join(operation,'tests','tool-'+callId);
 const validation=await readFailedValidationTests(directory,plan,false,logSelection,use);
 if(receipt.request.callId!==callId||receipt.request.tool!=='tongxu_run_tests'||
    canonical(receipt.request.arguments)!==canonical(pair.request.params.arguments)||
    canonical(receipt.response)!==canonical(pair.response.result)||
    receipt.afterTreeSha256!==treeHash(validation.tested)||
    canonical(observed)!==canonical(projectModelTestResult(validation.result)))throw new Error('implementation_validation_calls_unknown');
 return {...validation,callId,directory};
}

async function registeredChildrenEnded(directory:string,operation:string,workspace:string,testPlanSha256:string){
 const launch=await exists(join(directory,'launch.json')),processFile=join(directory,'process.json');
 if(launch){if(await exists(processFile)){if(processState((await json(processFile)).pid)!=='ended')throw new Error('implementation_validation_child_active_or_unknown');}else if(!await exists(join(directory,'blocked-before-spawn.json')))throw new Error('implementation_validation_child_active_or_unknown');}
 const entries=await readdir(directory,{withFileTypes:true});
 let registeredTest=false;
 if(projectTestNamespace(operation,directory)&&entries.some(e=>e.isDirectory()&&e.name==='candidate-checkout')){
  const intentPath=join(directory,'test-intent.json');
  if(await exists(intentPath)){
   const intent=await json(intentPath);
   registeredTest=intent?.kind==='registered-project-tests-v1'&&intent.directory===directory&&intent.workspace===workspace&&intent.testPlanSha256===testPlanSha256;
  }
 }
 for(const e of entries){
  if(!e.isDirectory()||['work','material-work','output','workspace'].includes(e.name)||e.name.startsWith('generated-')||registeredTest&&e.name==='candidate-checkout')continue;
  await registeredChildrenEnded(join(directory,e.name),operation,workspace,testPlanSha256);
 }
}
const issued=new WeakMap<object,string>();
const closureReady=new WeakMap<object,string>();
export type ValidationFailureProof={record:Row;initial:Tree;current:Tree;plan:Row;manifest:Row;lease:Lease};
type ValidationReadback=ValidationFailureProof&{readback?:{diff:string;tests:Row};log?:Buffer};
export function requireValidationFailure(p:ValidationFailureProof){if(issued.get(p)!==hash(canonical(p.record))||treeHash(p.current)!==p.record.treeSha256||treeHash(p.initial)!==p.record.initialTreeSha256)throw new Error('implementation_validation_proof_required');return p.record;}
/** No current workspace/liveness requirement is needed to read a retained
 * failure. Sending is admitted separately, under the original operation lock. */
export async function observeValidationFailure(s:Row,projectFilesReadback=false,logSelection?:ValidationLogSelection):Promise<ValidationReadback>{
 const fixed=s.plan,op=fixed.operationRoot,planBytes=await regular(fixed.path),plan=JSON.parse(planBytes.toString()),initial=await json(join(op,'initial-tree.json')),manifest=await json(join(op,'input-manifest.json')),{inputManifestSha256,...original}=manifest;
 const projectFiles=fixed.request.workspaceRequest.projectFiles===true,nativeProject=typeof fixed.request.nativeExecution==='string';
 // Only a previously sealed, byte-for-byte matching failure may outlive
 // its PIDs. A display proof never authorizes a correction or closure.
 const use:ValidationUse=projectFiles&&(projectFilesReadback||logSelection)&&s.validationFailure?'recorded':'execution';
 if(projectFiles!==Boolean(plan.project?.projectFiles))throw new Error('implementation_validation_original_changed');
 if(hash(planBytes)!==fixed.sha256||(!projectFiles&&plan.project?.materialView!=='selected_files')||canonical(manifest.request)!==canonical(fixed.request)||manifest.planSha256!==fixed.sha256||hash(canonical(original))!==inputManifestSha256)throw new Error('implementation_validation_original_changed');
 const grant:Grant=await json(plan.grant);if(projectFiles&&(!grant.projectFiles||grant.allowedPaths.length||canonical(grant.projectFiles.protectedPaths)!==canonical(fixed.request.workspaceRequest.protectedPaths)||canonical(plan.project.protectedPaths)!==canonical(grant.projectFiles.protectedPaths)))throw new Error('implementation_validation_original_changed');
 if(projectFiles){
  if(nativeProject&&!fixed.request.workflowPrompt)inspectRolePrompt(manifest.prompt,'implementer');
  else if(canonical(manifest.prompt)!==canonical(fixed.request.workflowPrompt))throw new Error('implementation_validation_original_changed');
 }
 if(grant.H!==plan.candidate.H||treeHash(initial)!==grant.treeSha256)throw new Error('implementation_validation_original_changed');
 const native=await implementationCaptureDirectory({...s,result:s.firstInputContinuation?{firstInputContinuation:s.firstInputContinuation}:null}),
   acp=await readExternalImplementation(fixed.request,plan,manifest,native),
   capture=await readImplementationCapture(fixed.request,plan,manifest,native,op),
   report=JSON.parse(capture.turns[0]?.final?.text??'null'),nativeProcess=await json(join(native,'process.json'));
 const tools=await verifyImplementationModel(fixed.request,plan,manifest,native);
 const unchanged=projectFiles&&report?.decision==='no_change';
 if(capture.turns.length!==1||capture.binding.role!=='implementer'||capture.binding.run!==op||capture.binding.inputManifestSha256!==inputManifestSha256||!unchanged&&report?.decision!=='implemented'||report.candidateH!==plan.candidate.H||use==='execution'&&(processState(nativeProcess.pid)!=='ended'||nativeProject&&!ownedProcessGroupEnded(nativeProcess.pid)))throw new Error('implementation_validation_capture_unknown');
 if(!acp){
  const inputs=await json(join(native,'inputs.json')),sent=(await regular(join(native,'stdin.ndjson'),16*1024*1024)).toString().trim().split('\n').map(x=>JSON.parse(x)),start=sent.filter(x=>x.method==='thread/start'||nativeProject&&x.method==='thread/resume');
  if(inputs.length!==1||canonical(inputs[0].subjectCandidate)!==canonical(plan.candidate)||canonical(inputs[0].schema)!==canonical(implementationOutputSchema(plan.candidate.H))||start.length!==1||!nativeProject&&(start[0].params.baseInstructions!==manifest.prompt.system||canonical(start[0].params.dynamicTools)!==canonical(tools)))throw new Error('implementation_validation_capture_unknown');
  if(projectFiles&&!nativeProject){
   const turns=sent.filter(item=>item.method==='turn/start'),input=inputs[0].input,binding=await json(join(native,'binding.json'));
   if(turns.length!==1||canonical(turns[0].params.input)!==canonical([{type:'text',text:input}])||canonical(turns[0].params.outputSchema)!==canonical(inputs[0].schema)||
      binding.promptSha256!==hash(JSON.stringify({system:manifest.prompt.system,inputs}))||
      input!==implementationFirstInput(fixed.request,plan as RepairPlan,initial,null,JSON.parse(input).validationDefinition,manifest.writeHandoffVersion))throw new Error('implementation_validation_capture_unknown');
  }
 }
 if(await exists(join(native,'native-tool-transports.json'))){for(const t of await json(join(native,'native-tool-transports.json'))){if(t.appServerPid!==nativeProcess.pid||!Array.isArray(t.observedHelperPids))throw new Error('implementation_validation_child_active_or_unknown');for(const pid of t.observedHelperPids){if(!Number.isSafeInteger(pid)||pid<=0||(await json(join(native,'tool-host-'+pid,'process.json'))).pid!==pid||use==='execution'&&processState(pid)!=='ended')throw new Error('implementation_validation_child_active_or_unknown');}}}
 if(use==='execution'){
  await registeredChildrenEnded(native,op,plan.workspace,plan.project.testPlanSha256);
  await registeredChildrenEnded(join(op,'attempt-1'),op,plan.workspace,plan.project.testPlanSha256);
 }
 const failurePath=s.firstInputContinuation?join(op,'first-input/failure.json'):join(op,'failure.json');
 const failure=await json(failurePath);
 if(failure.reason!=='implementation_registered_tests_failed')throw new Error('implementation_validation_failure_reason_unknown');
 const originalTest=projectFiles&&failure.projectValidationCallId!==undefined?await readLatestProjectToolValidation(op,native,plan,logSelection,undefined,use):null;
 if(originalTest&&(originalTest.callId!==failure.projectValidationCallId||originalTest.result.passed))throw new Error('implementation_validation_test_unknown');
 const testsDirectory=originalTest?.directory??join(op,'attempt-1/post-repair-1');
 const tests=originalTest??await readFailedValidationTests(testsDirectory,plan,true,logSelection,use);
 const changed=projectFiles?changedWorkspacePaths(initial,tests.tested,grant):scopeChanges(initial,tests.tested,fixed.request.workspaceRequest.allowedPaths);
 if((unchanged?changed.length!==0||!originalTest&&!nativeProject:!changed.length)||plan.project.protectedPaths.some((p:string)=>initial[p]?.sha256!==tests.tested[p]?.sha256))throw new Error('implementation_validation_tree_changed');
 const callsDirectory=join(op,'calls'),nativeWorkingTree=join(op,'native-working-tree.json');
 if(nativeProject){
   const recorded=await json(nativeWorkingTree);
   if(plan.project.nativeWorkingTree!==true||canonical(recorded)!==canonical({
      candidate:plan.candidate,treeSha256:treeHash(tests.tested),changed,sessionId:capture.binding.sessionId,inputManifestSha256,
      captureSha256:hash(await regular(join(native,'stdout.ndjson'),implementationOutputBytes))
   }))throw new Error('implementation_validation_native_tree_changed');
 }
 const callNames=nativeProject&&!await exists(callsDirectory)?[]:await readdir(callsDirectory);
 const calls:Row[]=[];for(const n of callNames){if(!n.endsWith('.json'))throw new Error('implementation_validation_calls_unknown');const path=join(op,'calls',n),c=await json(path);if(!c.response||c.status==='write_registered')throw new Error('implementation_validation_calls_unknown');calls.push(c);}
 const all:Row[]=acp?[]:await json(join(native,'reconciled-tools.json'));
 const pairs=nativeProject?all.filter(pair=>pair.request.method==='item/tool/call'):all;
 if(nativeProject&&pairs.some(pair=>pair.request.params.tool!=='tongxu_run_tests'))
   throw new Error('implementation_validation_calls_unknown');
 if(nativeProject&&pairs.length&&!originalTest){
   // A post-turn test is justified only after a different final snapshot.
   const latest=await readLatestProjectToolValidation(op,native,plan,undefined,undefined,use);
   if(treeHash(latest.tested)===treeHash(tests.tested))throw new Error('implementation_validation_calls_unknown');
 }
 let expected=structuredClone(nativeProject?tests.tested:initial) as Tree;
 const inspected=new Set<string>(),testDirectories=new Set<string>();
 for(const pair of pairs){const c:Row|undefined=calls.find((c:Row)=>c.request.callId===pair.request.params.callId);if(!c||c.request.tool!==pair.request.params.tool||canonical(c.request.arguments)!==canonical(pair.request.params.arguments)||canonical(c.response)!==canonical(pair.response.result))throw new Error('implementation_validation_calls_unknown');
   if(inspected.has(c.request.callId)){if(projectFiles)continue;throw new Error('implementation_validation_calls_unknown');}
   inspected.add(c.request.callId);
   if(nativeProject){
    // Native edits need not appear as host calls. Each registered test
    // proves its own snapshot. Only the last one can bind the failure.
    if(!/^[A-Za-z0-9_-]{1,128}$/.test(c.request.callId)||canonical(c.request.arguments)!=='{}')
      throw new Error('implementation_validation_calls_unknown');
    const dir=join(op,'tests','tool-'+c.request.callId);
    const original=await readFailedValidationTests(dir,plan,false,undefined,use);
    if(c.afterTreeSha256!==treeHash(original.tested)||
       canonical(JSON.parse(c.response.contentItems[0].text))!==canonical(projectModelTestResult(original.result)))
      throw new Error('implementation_validation_calls_unknown');
    testDirectories.add(dir);
    continue;
   }
   if(projectFiles){
    if(!tools.some(tool=>tool.name===c.request.tool))throw new Error('implementation_validation_calls_unknown');
    expected=replayImplementationWrite(expected,c.request,c,grant.allowedPaths,implementationEditProfile(fixed.request,plan,manifest),grant.projectFiles);
   }
   else if(c.request.tool==='tongxu_replace_file'){const p=c.request.arguments.path;if(!fixed.request.workspaceRequest.allowedPaths.includes(p)||c.status!=='applied'||expected[p]?.sha256!==c.beforeSha256||c.request.arguments.expectedSha256!==c.beforeSha256||hash(c.beforeText)!==c.beforeSha256||hash(c.afterText)!==c.afterSha256||replacementText(c.request.arguments,Buffer.from(c.beforeText),implementationEditProfile(fixed.request,plan,manifest))!==c.afterText||c.beforeExecutable!==expected[p]?.executable||c.afterExecutable!==expected[p]?.executable)throw new Error('implementation_validation_unregistered_change');expected[p]={...expected[p]!,text:plan.editProfile?new TextDecoder('utf8',{fatal:true}).decode(Buffer.from(c.afterText)):c.afterText,sha256:c.afterSha256,bytes:Buffer.byteLength(c.afterText)};}
   if(c.request.tool==='tongxu_run_tests'){const directory=join(op,'tests','tool-'+c.request.callId);testDirectories.add(directory);const t=await readFailedValidationTests(directory,plan,false,undefined,use);if(treeHash(t.tested)!==treeHash(expected)||canonical(JSON.parse(c.response.contentItems[0].text))!==canonical(projectModelTestResult(t.result)))throw new Error('implementation_validation_calls_unknown');}
   if(c.afterTreeSha256!==treeHash(expected))throw new Error('implementation_validation_unregistered_change');
 }
 if(inspected.size!==calls.length)throw new Error('implementation_validation_calls_unknown');
 if(treeHash(expected)!==treeHash(tests.tested))throw new Error('implementation_validation_unregistered_change');
 if((await readdir(join(op,'attempt-1'))).some(n=>n!=='post-repair-1')||await exists(join(op,'result.json')))throw new Error('implementation_validation_commit_or_result_exists');
 const files:Record<string,string>={};let total=0;async function seal(p:string){for(const e of await readdir(p,{withFileTypes:true})){const path=join(p,e.name);if(e.isSymbolicLink())throw new Error('implementation_validation_unsafe_original');if(e.isDirectory())await seal(path);else{const b=await regular(path,implementationFileBytes(path,32*1024*1024));if((total+=b.length)>128*1024*1024+implementationOutputBytes)throw new Error('implementation_validation_evidence_limit');files[path]=hash(b);}}}
 for(const p of [native,...(await exists(callsDirectory)?[callsDirectory]:[]),join(op,'attempt-1')])await seal(p);
 if(nativeProject)files[nativeWorkingTree]=hash(await regular(nativeWorkingTree));
 if(originalTest||nativeProject)for(const directory of testDirectories)await seal(directory);
 for(const p of [failurePath,fixed.path,plan.grant,plan.project.testPlan,join(op,'input-manifest.json'),join(op,'initial-tree.json')])files[p]=hash(await regular(p,implementationFileBytes(p,32*1024*1024)));
 const lease=await exists(join(plan.workspace,'.git/tongxu-writer.json'))?await json(join(plan.workspace,'.git/tongxu-writer.json')):null;
 const record={schemaVersion:1,operationRoot:op,requestSha256:s.requestSha256,planSha256:fixed.sha256,inputManifestSha256,nativeDirectory:native,sessionId:capture.binding.sessionId,report,tests:projectModelTestResult(tests.result),testsDirectory,initialTreeSha256:treeHash(initial),treeSha256:treeHash(tests.tested),changed,controllerPid:tests.controllerPid,files};
 if(s.validationFailure&&canonical(s.validationFailure)!==canonical(record))throw new Error('implementation_validation_original_changed');
 const proof={record,initial,current:tests.tested,plan,manifest,lease};
 // Display-only proof never enters the set accepted by correction or closure.
 if(projectFiles&&logSelection)return {...proof,log:tests.log};
 if(projectFiles&&projectFilesReadback)return {...proof,readback:{
  diff:await gitReadOnly(join(testsDirectory,'work'),['diff','--no-ext-diff','--no-textconv','--no-renames','--binary',plan.candidate.H,tests.result.H,'--']),
  tests:{...projectModelTestResult(tests.result),tools:tests.result.tools.map((tool:Row,index:number)=>({id:tool.id,status:tool.status,exitCode:tool.exitCode,stdout:tool.stdout,stderr:tool.stderr,...tests.originals[index]})),unexecutedTools:tests.unexecutedTools}
 }};
 issued.set(proof,hash(canonical(record)));return proof;
}
export async function readRecordedValidationFailure(s:Row){
 const record=s.validationFailure;if(!record||record.operationRoot!==s.plan.operationRoot||record.requestSha256!==s.requestSha256||record.planSha256!==s.plan.sha256)throw new Error('implementation_validation_original_changed');await verifyValidationFiles(record);
 const native=await implementationCaptureDirectory({...s,result:s.firstInputContinuation?{firstInputContinuation:s.firstInputContinuation}:null});
 const capture=await readImplementationCapture(s.plan.request,await json(s.plan.path),await json(join(record.operationRoot,'input-manifest.json')),native,record.operationRoot);
 if(native!==record.nativeDirectory||capture.turns.length!==1||capture.binding.sessionId!==record.sessionId||canonical(JSON.parse(capture.turns[0]!.final!.text))!==canonical(record.report))throw new Error('implementation_validation_capture_changed');return record;
}
export async function checkValidationTree(p:ValidationFailureProof){
 requireValidationFailure(p);await verifyValidationFiles(p.record);const {plan,record,lease}=p;
 if(await gitRead(plan.workspace,['rev-parse','HEAD'])!==plan.candidate.H||treeHash(await tree(plan.workspace,true,plan.project.nativeWorkingTree===true))!==record.treeSha256)throw new Error('implementation_validation_tree_changed');
 const projectFiles=plan.project.projectFiles===true;
 await checkRepairIndex(plan.workspace,record.operationRoot,projectFiles?record.changed:p.manifest.request.workspaceRequest.allowedPaths,p.current,
   projectFiles?undefined:{materialView:'selected_files',materialPaths:[...plan.project.materialPaths,...plan.project.protectedPaths]},
   projectFiles&&plan.project.nativeWorkingTree?'verify-matching':true,projectFiles);
}
export async function checkValidationWorkspace(p:ValidationFailureProof,ownController=false){
 const indexSha256=hash(await regular(join(p.plan.workspace,'.git/index')));
 await checkValidationTree(p);const {plan,record,lease}=p;
 if(!lease||lease.operation!==record.operationRoot||lease.status!=='held'||lease.controllerPid!==record.controllerPid||canonical(await json(join(plan.workspace,'.git/tongxu-writer.json')))!==canonical(lease)||processState(lease.controllerPid)!=='ended'&&!(ownController&&lease.controllerPid===process.pid))throw new Error('implementation_validation_writer_active_or_unknown');
 if(hash(readFileSync(join(plan.workspace,'.git/index')))!==indexSha256)throw new Error('implementation_validation_tree_changed');closureReady.set(p,indexSha256);
}
export function validValidationCorrectionDirectory(operation:string,nativeDirectory:string){
 return typeof nativeDirectory==='string'&&dirname(nativeDirectory)===join(operation,'validation-correction')&&
   /^native(?:-retry-[a-f0-9-]{36})?$/.test(basename(nativeDirectory));
}

export type CorrectionBootstrapBinding={
 nativeDirectory:string;operation:string;requestSha256:string;failureSha256:string;
 inputSha256:string;definitionSha256:string;lease:Lease;
};
type ExternalBootstrap={tool:string;model:string;effort:string|null;executable:string;candidateH:string};
export type CorrectionBootstrapEvidence={
 external?:ExternalBootstrap;
 phase:'before_launch'|'initializing'|'before_input';reason:string;
 files:Record<string,string>|null;refusalSha256:string;pid:number|null;
};
export type CorrectionBootstrapAttempt={binding:CorrectionBootstrapBinding;evidence?:CorrectionBootstrapEvidence};

function unknownCorrectionBootstrap():never{throw new Error('implementation_validation_bootstrap_unknown');}
const correctionMetadataFiles=new Set(['binding.json','capture-status.json','effective-config.json','executable.json',
 'exit.json','expected-requests.json','inputs.json','launch.json','model-choice.json','native-boundary-failure.json','process.json',
 'reconciled-tools.json','stderr.txt','stdin.ndjson','stdout.ndjson','thread.json','tool-host.json','turn-1-intent.json','native-project.json',
 'implementation-resume.json']);
const correctionMetadataMethods=new Set(['initialize','initialized','account/read','config/read',
 'account/rateLimits/read','model/list','thread/start','thread/read','thread/resume']);

function correctionFile(path:string,limit=implementationFileBytes(path,16*1024*1024)){
 const stat=lstatSync(path);
 if(!stat.isFile()||stat.nlink!==1||stat.size>limit||realpathSync(path)!==path)unknownCorrectionBootstrap();
 return readFileSync(path);
}
function correctionNames(path:string){
 if(!lstatSync(path).isDirectory()||realpathSync(path)!==path)unknownCorrectionBootstrap();
 return readdirSync(path).sort();
}
function correctionFrames(raw:Buffer){
 if(raw.length&&raw.at(-1)!==10)unknownCorrectionBootstrap();
 return raw.length?new TextDecoder('utf8',{fatal:true}).decode(raw).trim().split('\n').map(line=>JSON.parse(line)):[];
}

// Only setup RPCs can precede the dispatch gate. Neither an empty answer
// nor a normal process exit can establish that the prompt was never sent.
function externalSetupOnly(program:ExternalBootstrap,read:(name:string)=>Row,files:Record<string,string>,
 launch:Row,sent:Row[],received:Row[],phase:CorrectionBootstrapEvidence['phase']){
 const {tool,model,effort,executable,candidateH}=program,choice={model,effort};
 const identity=read('executable.json');
 if(launch.command!==executable||identity.externalSelection?.configuredPath!==executable||
    canonical(identity.externalSelection)!==canonical(launch.executableSelection))unknownCorrectionBootstrap();
 if(tool==='claude'){
   if(identity.executable!==executable||!identity.supportsNativeProject||
      !claudeSetupOnly(launch.args,choice,implementationOutputSchema(candidateH),sent,received)||
      phase==='before_input'&&read('native-project.json').workspace!==launch.cwd)unknownCorrectionBootstrap();
   return;
 }
 const profile=read('profile.json'),args=tool==='gemini'?['--acp']:['acp'];
 if(!['kimi','gemini','opencode'].includes(tool)||profile.tool!==tool||identity.path!==executable||
    identity.capabilities?.kind!=='acp-native-project-v1'||canonical(launch.args)!==canonical(args)||
    canonical(profile.args)!==canonical(args)||!sent.length||sent.length>5||
    sent.some((frame,i)=>frame.id!==i+1||frame.jsonrpc!=='2.0')||
    received.some(frame=>frame.jsonrpc!=='2.0'||frame.method!==undefined&&
      (frame.method!=='session/update'||frame.id!==undefined||frame.params?.update?.sessionUpdate!=='config_option_update')))unknownCorrectionBootstrap();
 const replies=received.filter(frame=>!frame.method);
 if(replies.length!==sent.length||replies.some((frame,i)=>frame.id!==i+1||
    Object.hasOwn(frame,'result')===Object.hasOwn(frame,'error')))unknownCorrectionBootstrap();
 const same=(i:number,method:string,params:Row)=>canonical(sent[i])===canonical({jsonrpc:'2.0',id:i+1,method,params});
 if(!same(0,'initialize',nativeInitializeParams())||sent.length>1&&!same(1,'session/new',{cwd:launch.cwd,mcpServers:[]})||
    files['initialize.json']&&canonical(read('initialize.json'))!==canonical(replies[0]?.result))unknownCorrectionBootstrap();
 if(!files['session.json']){
   if(phase!=='initializing'||sent.length>2||received.length!==replies.length||files['selection.json']||files['native-project.json'])unknownCorrectionBootstrap();
   return;
 }
 const session=read('session.json'),sessionId=session.sessionId;
 if(typeof sessionId!=='string'||!sessionId||canonical(session)!==canonical(replies[1]?.result)||
    received.some(frame=>frame.method&&frame.params?.sessionId!==sessionId))unknownCorrectionBootstrap();
 const end=sent.length-Number(same(sent.length-1,'session/close',{sessionId}));
 const option=acpOptions(session.configOptions??[],'model');
 if(end<2||end>4||end>=3&&!(option?same(2,'session/set_config_option',{sessionId,configId:option.id,value:model}):
   same(2,'session/set_model',{sessionId,modelId:model})))unknownCorrectionBootstrap();
 if(end===4){
   const depth=acpOptions((option?replies[2]?.result?.configOptions:session.configOptions)??[],'thought_level');
   if(!depth||effort===null||!same(3,'session/set_config_option',{sessionId,configId:depth.id,value:effort}))unknownCorrectionBootstrap();
 }
 if(phase==='before_input'){
   const native=read('native-project.json'),selected=read('selection.json');
   if(native.workspace!==launch.cwd||native.tool!==tool||end!==(effort===null?3:4)||
      replies.slice(0,end).some(reply=>reply.error)||canonical(selected.requested)!==canonical(choice)||
      selected.modelSelectionAcknowledged!==true)unknownCorrectionBootstrap();
 }
}

/** Capture the phase observed by the executing controller after its native
 * child has closed. A directory left by an interrupted controller is unknown. */
export function captureCorrectionBootstrap(path:string,phase:CorrectionBootstrapEvidence['phase'],reason:string,inputSha256:string,external?:ExternalBootstrap):CorrectionBootstrapEvidence{
 const refusal=correctionFile(path+'-bootstrap-failure.json',65536);
 if(canonical(JSON.parse(refusal.toString()))!==canonical({reason,automaticRetry:false,originalFilesPreserved:true}))
   unknownCorrectionBootstrap();
 return closedBootstrap(path,phase,reason,inputSha256,refusal,external);
}
function closedBootstrap(path:string,phase:CorrectionBootstrapEvidence['phase'],reason:string,inputSha256:string,
 refusal:Buffer,external?:ExternalBootstrap,supplement?:SupplementRecoveryReference,recorded=false):CorrectionBootstrapEvidence{
 const names=existsSync(path)?correctionNames(path):null,files:Record<string,string>|null=names?{}:null;
 if(names?.includes('workspace')){
   if(correctionNames(join(path,'workspace')).length)unknownCorrectionBootstrap();
   files!.workspace=hash('');
 }
 const originals=new Map<string,Buffer>();
 const allowed=external?new Set(['executable.json','launch.json','process.json','exit.json','capture-status.json',
   'stdin.ndjson','stdout.ndjson','stderr.txt','native-project.json',...(external.tool==='claude'?['auth-route.json']:
   ['profile.json','initialize.json','session.json','selection.json',...(external.tool==='kimi'?['profile-observed.json']:[])])]):correctionMetadataFiles;
 let output=0;
 for(const name of names??[]){
   if(name==='workspace')continue;
   if(!allowed.has(name))unknownCorrectionBootstrap();
   const bytes=correctionFile(join(path,name));
   if((name==='stdout.ndjson'||name==='stderr.txt')&&(output+=bytes.length)>implementationOutputBytes)unknownCorrectionBootstrap();
   originals.set(name,bytes);files![name]=hash(bytes);
 }
 if(phase==='before_launch'){
   if([...originals.keys()].some(name=>name!=='executable.json'&&name!=='tool-host.json'))unknownCorrectionBootstrap();
   return {phase,reason,files,refusalSha256:hash(refusal),pid:null};
 }
 const read=(name:string)=>{
   const original=originals.get(name);if(!original)unknownCorrectionBootstrap();
   return JSON.parse(original.toString());
 };
 const launch=read('launch.json'),process=read('process.json'),exit=read('exit.json'),capture=read('capture-status.json');
 const nativeWorkspace=join(dirname(dirname(dirname(path))),'workspace');
 const correctWorkspace=external?!files?.workspace&&launch.cwd===nativeWorkspace&&ownedProcessGroupEnded(process.pid):
   files?.workspace?launch.cwd===join(path,'workspace'):
   launch.cwd===nativeWorkspace&&canonical(launch.args)===canonical(['app-server','--listen','stdio://'])&&(recorded||ownedProcessGroupEnded(process.pid));
 if(!correctWorkspace||launch.status!=='launch_registered'||!Number.isFinite(Date.parse(launch.startedAt))||
    process.status!=='spawn_attempted'||!Number.isSafeInteger(process.pid)||process.pid<=0||!recorded&&processState(process.pid)!=='ended'||
    !Number.isFinite(Date.parse(exit.at))||Date.parse(exit.at)<Date.parse(launch.startedAt)||exit.code!==0||exit.signal!==null||
    capture.status!=='complete'||capture.failure!==null)unknownCorrectionBootstrap();
 for(const name of ['stdin.ndjson','stdout.ndjson','stderr.txt']){
   if(!originals.has(name)||files![name]!==capture.files?.[name])unknownCorrectionBootstrap();
 }
 const sent=correctionFrames(originals.get('stdin.ndjson')!),received=correctionFrames(originals.get('stdout.ndjson')!);
 if(external){
   externalSetupOnly(external,read,files!,launch,sent,received,phase);
   return {phase,reason,files,refusalSha256:hash(refusal),pid:process.pid,external};
 }
 const attachments=sent.filter(frame=>frame.method==='thread/resume'),history=sent.filter(frame=>frame.method==='thread/read');
 if(!sent.length||sent.some(frame=>!correctionMetadataMethods.has(frame.method))||
    ((attachments.length||history.length)&&!!files?.workspace)||attachments.length>1||history.length>2||
    attachments.some(frame=>frame.params?.cwd!==nativeWorkspace||frame.params?.excludeTurns!==true||typeof frame.params?.threadId!=='string')||
    history.some(frame=>frame.params?.includeTurns!==true||typeof frame.params?.threadId!=='string'||
      attachments.length&&frame.params.threadId!==attachments[0].params.threadId)||
    canonical(sent)!==canonical(read('expected-requests.json'))||
    received.some(frame=>frame.method?.startsWith('turn/')||frame.method?.startsWith('item/')||
      frame.method==='error'||frame.method&&Object.hasOwn(frame,'id')))unknownCorrectionBootstrap();
 if(phase==='before_input'){
   const binding=read('binding.json'),thread=read('thread.json');
   if(binding.role!=='implementer'||binding.run!==dirname(dirname(path))||binding.workspace!==launch.cwd||
      typeof binding.threadId!=='string'||binding.threadId!==thread.thread?.id||
      typeof binding.sessionId!=='string'||binding.sessionId!==thread.thread?.sessionId)unknownCorrectionBootstrap();
   if(supplement){
     const link=read('implementation-resume.json');
     if(files?.workspace||attachments.length!==1||history.length!==2||sent.some(frame=>frame.method==='thread/start')||
        originals.has('inputs.json')||originals.has('turn-1-intent.json')||
        binding.sessionId!==supplement.sessionId||binding.threadId!==attachments[0].params.threadId||
        canonical(link.interruption)!==canonical(supplement.capture)||link.proofSha256!==hash(canonical(supplement.capture)))
       unknownCorrectionBootstrap();
   }
   if(originals.has('inputs.json')||originals.has('turn-1-intent.json')){
     const inputs=read('inputs.json'),intent=read('turn-1-intent.json'),input=inputs[0];
     const logicalInput=files?.workspace?input?.input:canonical(JSON.parse(input?.input).taskAndEvidence);
     if(inputs.length!==1||typeof input?.input!=='string'||hash(logicalInput)!==inputSha256||
        canonical(input.subjectCandidate)!==canonical(binding.candidate)||
        canonical(intent)!==canonical({subjectCandidate:binding.candidate,inputSha256:hash(input.input),status:'send_registered'}))
       unknownCorrectionBootstrap();
   }
   if(canonical(read('native-boundary-failure.json'))!==canonical({reason,stage:'turn_rejected',turnIds:[]})||
      canonical(binding.turnIds)!=='[]'||canonical(read('reconciled-tools.json'))!=='[]'||
      !sent.some(frame=>frame.method==='thread/start'||!files?.workspace&&frame.method==='thread/resume'&&
        frame.id===binding.nativeResumeReplyId&&frame.params?.threadId===binding.threadId&&frame.params?.cwd===launch.cwd))
      unknownCorrectionBootstrap();
 }else if(originals.has('native-boundary-failure.json')||originals.has('binding.json')||originals.has('inputs.json')||originals.has('turn-1-intent.json')){
   unknownCorrectionBootstrap();
 }
 return {phase,reason,files,refusalSha256:hash(refusal),pid:process.pid};
}

// A retry preserves each closed, setup-only transport at its original
// location. Its identity derives from the sealed preceding captures.
export function supplementTransport(ref:SupplementRecoveryReference,prior:string[]){
 return prior.length?{...ref,nativeDirectory:ref.nativeDirectory+'-retry-'+hash(canonical(prior))}:ref;
}
function supplementSetupDigest(path:string,ref:SupplementRecoveryReference,reason?:string,recorded=false){
 const refusal=correctionFile(join(path,'native-boundary-failure.json'),65536);
 const observed=JSON.parse(refusal.toString()).reason;
 if(typeof observed!=='string'||!observed||reason!==undefined&&observed!==reason)unknownCorrectionBootstrap();
 return hash(canonical(closedBootstrap(path,'before_input',observed,ref.inputSha256,refusal,undefined,ref,recorded)));
}
export function checkRecordedSupplementSetups(ref:SupplementRecoveryReference,sealed:string[]){
 const prior:string[]=[];
 for(const digest of sealed){
   const path=supplementTransport(ref,prior).nativeDirectory;
   if(supplementSetupDigest(path,ref,undefined,true)!==digest)unknownCorrectionBootstrap();
   prior.push(digest);
 }
 return supplementTransport(ref,sealed);
}
export function checkSupplementSetups(ref:SupplementRecoveryReference,sealed:string[],options:{failure?:string;active?:string}={}){
 const root=dirname(ref.nativeDirectory);
 const names=lstatSync(root,{throwIfNoEntry:false})?correctionNames(root):[];
 const digests:string[]=[];
 const prior:string[]=[];
 const count=names.length-Number(!!options.active);
 if(count<sealed.length||count>sealed.length+Number(!!options.failure))unknownCorrectionBootstrap();
 for(let index=0;index<count;index++){
   const path=supplementTransport(ref,digests).nativeDirectory;
   const digest=supplementSetupDigest(path,ref,index===sealed.length?options.failure:undefined);
   if(index<sealed.length&&sealed[index]!==digest)unknownCorrectionBootstrap();
   digests.push(digest);prior.push(path);
 }
 const next=supplementTransport(ref,digests);
 if(options.active&&(options.active!==next.nativeDirectory||!lstatSync(options.active).isDirectory()||realpathSync(options.active)!==options.active))unknownCorrectionBootstrap();
 const expected=[...prior.map(path=>basename(path)),...(options.active?[basename(options.active)]:[])];
 if(canonical(names)!==canonical(expected.sort()))unknownCorrectionBootstrap();
 return {next,prior,digests};
}

export function checkCorrectionBootstraps(operation:string,attempts:CorrectionBootstrapAttempt[],active?:string){
 try{
   const expected:string[]=[];
   for(const {binding,evidence} of attempts){
     const path=binding.nativeDirectory;
     if(binding.operation!==operation||!validValidationCorrectionDirectory(operation,path))unknownCorrectionBootstrap();
     if(path===active&&!evidence){expected.push(basename(path));continue;}
     if(!evidence||canonical(captureCorrectionBootstrap(path,evidence.phase,evidence.reason,binding.inputSha256,evidence.external))!==canonical(evidence))
       unknownCorrectionBootstrap();
     expected.push(basename(path)+'-bootstrap-failure.json');
     if(evidence.files!==null)expected.push(basename(path));
   }
   const directory=join(operation,'validation-correction');
   if(canonical(existsSync(directory)?correctionNames(directory):[])!==canonical(expected.sort()))unknownCorrectionBootstrap();
   return attempts.length>0;
 }catch{unknownCorrectionBootstrap();}
}
/** Final synchronous proof consumption before releasing the queue claim. */
export function assertFixedWorkspaceSnapshot(workspace:string,H:string,current:Tree,index:string,lease:Row|null,nativeGitFiles=false){
 const lock=join(workspace,'.git/tongxu-writer.json');
 if(!index||existsSync(join(workspace,'.git/index.lock'))||hash(readFileSync(join(workspace,'.git/index')))!==index||
    (lease===null?existsSync(lock):canonical(JSON.parse(readFileSync(lock,'utf8')))!==canonical(lease)))throw new Error('implementation_failure_close_proof_required');
 const git=(args:string[])=>execFileSync('/usr/bin/git',['--no-replace-objects','-c','core.hooksPath=/dev/null','-c','core.fsmonitor=false','-C',workspace,...args],{env:{...safeEnv,GIT_OPTIONAL_LOCKS:'0',GIT_NO_LAZY_FETCH:'1'},timeout:15000,maxBuffer:8*1024*1024,encoding:'utf8'});
 const seen:string[]=[];
 const verify=(path:string,full:string,s:Stats)=>{
   const expected=current[path];
   if(!s.isFile()||s.nlink!==1||realpathSync(full)!==full||!expected||s.size!==expected.bytes||(s.mode&0o111)!==expected.executable||hash(readFileSync(full))!==expected.sha256)
     throw new Error('implementation_validation_tree_changed');
   seen.push(path);
 };
 if(nativeGitFiles){
   for(const path of new Set(git(['ls-files','-z','--cached','--others','--exclude-standard']).split('\0').filter(Boolean))){
     if(!projectFilePath(path))throw new Error('implementation_validation_tree_changed');
     const full=join(workspace,path),s=indexedFileStat(full);
     if(s)verify(path,full,s);
   }
 }else{
   const walk=(sub:string)=>{for(const name of readdirSync(join(workspace,sub)).sort()){
     if(!sub&&name==='.git')continue;
     const path=sub?sub+'/'+name:name,full=join(workspace,path),s=lstatSync(full);
     if(s.isDirectory())walk(path);else verify(path,full,s);
   }};
   walk('');
 }
 if(canonical(seen.sort())!==canonical(Object.keys(current).sort())||git(['rev-parse','HEAD']).trim()!==H)
   throw new Error('implementation_validation_tree_changed');
}
export function assertValidationClosure(p:ValidationFailureProof){
 requireValidationFailure(p);assertFixedWorkspaceSnapshot(p.plan.workspace,p.plan.candidate.H,p.current,closureReady.get(p)??'',p.lease,p.plan.project.nativeWorkingTree===true);
 for(const [path,sha] of Object.entries(p.record.files) as Array<[string,string]>){const s=lstatSync(path);if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||s.size>implementationFileBytes(path,32*1024*1024)||realpathSync(path)!==path||hash(readFileSync(path))!==sha)throw new Error('implementation_validation_original_changed');}
}

/** Correction result readers verify both immutable original failure evidence
 * and the unique registered successor capture. */
export async function validationResultCapture(s:Row){
 const ref=s.result?.validationCorrection;if(!ref)return implementationCaptureDirectory(s);
 if(canonical(ref)!==canonical(s.validationCorrection)||!s.validationFailure||ref.failureSha256!==hash(canonical(s.validationFailure))||!validValidationCorrectionDirectory(s.plan.operationRoot,ref.nativeDirectory))throw new Error('implementation_validation_capture_changed');
 await readRecordedValidationFailure(s);
 const manifest=await json(join(s.plan.operationRoot,'input-manifest.json')),plan=await json(s.plan.path);
 const acp=await readExternalImplementation(s.plan.request,plan,manifest,ref.nativeDirectory);
 if(acp){
   if(hash(canonical(acp.logicalInput))!==ref.inputSha256||acp.logicalInput.kind!=='project_implementation_correction'||
      acp.logicalInput.originalEvidence?.retainedTreeSha256!==s.validationFailure.treeSha256)
     throw new Error('implementation_validation_capture_changed');
   return ref.nativeDirectory;
 }
 const wire=(await regular(join(ref.nativeDirectory,'stdin.ndjson'),16*1024*1024)).toString().trim().split('\n').map(x=>JSON.parse(x)),
   starts=wire.filter(x=>x.method==='thread/start'||s.plan.request.nativeExecution&&x.method==='thread/resume');
 const turns=wire.filter(x=>x.method==='turn/start'),inputs=await json(join(ref.nativeDirectory,'inputs.json')),binding=await json(join(ref.nativeDirectory,'binding.json'));
 if(starts.length!==1||inputs.length!==1||turns.length!==1||canonical(turns[0].params.input)!==canonical([{type:'text',text:inputs[0].input}])||canonical(turns[0].params.outputSchema)!==canonical(inputs[0].schema)||binding.run!==s.plan.operationRoot||binding.role!=='implementer'||binding.inputManifestSha256!==manifest.inputManifestSha256||canonical(inputs[0].schema)!==canonical(implementationOutputSchema(plan.candidate.H))||canonical(inputs[0].subjectCandidate)!==canonical(plan.candidate))throw new Error('implementation_validation_capture_changed');
 if(s.plan.request.nativeExecution){
   const envelope=JSON.parse(inputs[0].input);
   if(starts[0].method==='thread/resume'){
     const link=await json(join(ref.nativeDirectory,'implementation-resume.json'));
     if(link.source!==s.validationFailure.nativeDirectory||starts[0].id!==binding.nativeResumeReplyId)
       throw new Error('implementation_validation_capture_changed');
   }
   if(hash(canonical(envelope.taskAndEvidence))!==ref.inputSha256||envelope.taskAndEvidence?.kind!=='project_implementation_correction'||
      canonical(envelope.rolePolicy)!==canonical({source:implementationPolicySource(s.plan.request),text:manifest.prompt.system})||
      envelope.taskAndEvidence.originalEvidence?.retainedTreeSha256!==s.validationFailure.treeSha256)
     throw new Error('implementation_validation_capture_changed');
 }else if(hash(inputs[0].input)!==ref.inputSha256||starts[0].params.baseInstructions!==manifest.prompt.system||
   canonical(starts[0].params.dynamicTools)!==canonical(s.plan.request.workspaceRequest.projectFiles?implementationTools(s.plan.request,plan,manifest):projectRepairToolsFor(implementationEditProfile(s.plan.request,plan,manifest)))){
   throw new Error('implementation_validation_capture_changed');
 }
 return ref.nativeDirectory;
}
