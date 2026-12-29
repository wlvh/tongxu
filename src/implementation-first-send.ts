import {implementationEditProfile} from './repair-edits.js';
import {implementationChoice,implementationTools,verifyImplementationModel} from './implementation-ai.js';
import {modelChoice,codexThreadChoice,codexTurnChoice,checkMetadataModelRequests} from './ai-execution.js';
import {existsSync,lstatSync,mkdirSync,readFileSync,readdirSync,realpathSync,renameSync} from 'node:fs';
import {readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {execFile,execFileSync} from 'node:child_process';
import {promisify} from 'node:util';
import {canonical} from './comparison.js';
import {exactKeys} from './authority-contract.js';
import {hash} from './snapshot.js';
import {regular,exists,tree,treeHash,processState,checkRepairIndex,safeEnv,type Lease,type Tree} from './repair-workspace.js';
import {fingerprint} from './verification.js';
import {projectTestPlan,validateProjectContract} from './project-repair.js';
import {dockerEvidenceMatches,dockerTerminalEvidence} from './docker-sandbox.js';
import {checkCapture} from './live-process.js';
import {disabledFeatures,checkConfig} from './live-codex.js';
import {boundedRoleDeveloperInstructions,implementationOutputSchema} from './repair-native.js';
import {capturedExternalExecutable} from './external-executable.js';
import {cliVersion} from './cli-capabilities.js';
import {resultCliVersion} from './codex-results.js';
import {inspectRolePrompt} from './role-prompts.js';
import {implementationFirstInput} from './implementation-first-input.js';
import {assertFixedWorkspaceSnapshot} from './implementation-validation.js';
import {boundedConfigWarning} from './project-work-current.js';
import type {RepairPlan} from './repair.js';
type Row=Record<string,any>;
export type FirstSendProof={record:Row;input:string;baseline:Row|null;manifest:Row;lease:Lease;currentLease:Lease|null;released:boolean;retired:Record<string,string>};
const issueReadUnavailable='github_connection_unavailable';
const transientSourceFailures=[issueReadUnavailable,'github_service_unavailable','github_rate_limited'] as const;
type IssueSourceFailure='implementation_issue_source_changed'|typeof transientSourceFailures[number];
type SourceRead='issue'|'project';
export type ImplementationSourceRefusal={reason:IssueSourceFailure;read:SourceRead};
export function implementationSourceReadError(error:unknown,read:SourceRead):never {
  if(error instanceof Error&&isTransientSourceFailure(error.message))throw new ImplementationIssueSourceError(error.message,read);
  throw error;
}
function isTransientSourceFailure(value:unknown):value is typeof transientSourceFailures[number] {
  return transientSourceFailures.some(reason=>reason===value);
}
function sourceRefusal(value:unknown,reason:unknown):value is ImplementationSourceRefusal {
  const refusal=value as ImplementationSourceRefusal|undefined;
  return !!refusal&&exactKeys(refusal,['reason','read'])&&refusal.reason===reason&&
    (refusal.read==='issue'||refusal.read==='project')&&isTransientSourceFailure(reason);
}
type FirstSendSourceFailure='owner_original_source_unavailable'|IssueSourceFailure;
export type FirstSendOrigin={dispatchEvent:number}|{ownerSourceFailureEvent:number}|
  {issueSourceFailureEvent:number;issueReadUnavailable?:true;issueFailureSha256?:string;sourceRefusal?:ImplementationSourceRefusal};
export class ImplementationIssueSourceError extends Error {
  originalFailureSha256?:string;
  constructor(readonly reason:IssueSourceFailure,private read:SourceRead='issue'){super(reason);}
  get refusal():ImplementationSourceRefusal|undefined {
    // Preserve the existing record shapes for the two original Issue outcomes.
    return this.reason==='implementation_issue_source_changed'||this.reason===issueReadUnavailable&&this.read==='issue'
      ? undefined : {reason:this.reason,read:this.read};
  }
  failureFields(){return this.refusal?{sourceRefusal:this.refusal}:this.reason===issueReadUnavailable?{issueReadUnavailable:true}:{};}
}
const issued=new WeakMap<object,string>();
const intentSnapshots=new WeakMap<FirstSendProof,{plan:RepairPlan;initial:Tree;index:string;nativePid:number;ownController:boolean;replacementOwnEnded:boolean;allowed:string[];nativeNames:string[];cleanupFiles:Record<string,string>;pending?:{path:string;archive:string};retiredRoot:string}>();
const exec=promisify(execFile),readGit=async(workspace:string,args:string[])=>(await exec('/usr/bin/git',['--literal-pathspecs','--no-replace-objects','-c','core.hooksPath=/dev/null','-c','core.fsmonitor=false','-C',workspace,...args],{env:{...safeEnv,GIT_OPTIONAL_LOCKS:'0',GIT_NO_LAZY_FETCH:'1'},timeout:15000,maxBuffer:8*1024*1024})).stdout.trim();
const proofDigest=(proof:FirstSendProof)=>hash(canonical({record:proof.record,lease:proof.lease,currentLease:proof.currentLease,released:proof.released,retired:proof.retired}));
export function requireFirstSendProof(proof:FirstSendProof){if(issued.get(proof)!==proofDigest(proof)||hash(proof.input)!==proof.record.firstInputSha256||hash(canonical(proof.baseline))!==proof.record.baselineCanonicalSha256||hash(canonical(proof.manifest))!==proof.record.manifestCanonicalSha256)throw new Error('implementation_first_send_proof_required');return proof.record;}
const firstSendFileBytes=24*1024*1024;
const json=async(path:string)=>JSON.parse((await regular(path,firstSendFileBytes)).toString());
const frames=(b:Buffer)=>{if(!b.length||b.at(-1)!==10)throw new Error('implementation_metadata_partial_frame');return new TextDecoder('utf8',{fatal:true}).decode(b).trim().split('\n').map(l=>JSON.parse(l));};
export async function readFirstSendMaterial(fixed:Row){
  const planBytes=await regular(fixed.path),plan=JSON.parse(planBytes.toString()) as RepairPlan,root=fixed.request.workspaceRequest.executionRoot,op=fixed.operationRoot;
  if(hash(planBytes)!==fixed.sha256||op!==join(root,'operation')||plan.workspace!==fixed.workspace||
     !plan.project||(!plan.project.projectFiles&&plan.project.materialView!=='selected_files')||
     plan.project.projectFiles!==fixed.request.workspaceRequest.projectFiles)throw new Error('implementation_first_send_plan_changed');
  const initial=await json(join(op,'initial-tree.json')),manifest=await json(join(op,'input-manifest.json')),{inputManifestSha256,...original}=manifest;
  if(manifest.planSha256!==fixed.sha256||canonical(manifest.request)!==canonical(fixed.request)||hash(canonical(original))!==inputManifestSha256)throw new Error('implementation_first_send_manifest_changed');
  if(fixed.request.workflowPrompt){
    if(canonical(manifest.prompt)!==canonical(fixed.request.workflowPrompt))throw new Error('implementation_first_send_manifest_changed');
  }else inspectRolePrompt(manifest.prompt,'implementer');
  implementationChoice(fixed.request,plan,manifest);implementationEditProfile(fixed.request,plan,manifest);
  const grant=await json(plan.grant);
  validateProjectContract(plan.project,grant);
  if(grant.workspace!==plan.workspace||grant.H!==plan.candidate.H||grant.treeSha256!==treeHash(initial))
    throw new Error('implementation_first_send_source_changed');
  return {plan,initial,manifest,grant};
}
/** Read one original baseline without launching or reconciling Docker. */
export async function readFirstSendBaseline(fixed:Row){
  const {plan,initial,manifest,grant}=await readFirstSendMaterial(fixed),root=fixed.request.workspaceRequest.executionRoot;
  if(plan.project?.materialView!=='selected_files')throw new Error('implementation_first_send_plan_changed');
  const names=(await readdir(root)).filter(n=>n.startsWith('preflight-tests-'));if(names.length!==1)throw new Error('implementation_first_send_baseline_not_unique');
  const directory=join(root,names[0]!),intent=await json(join(directory,'test-intent.json')),input=await json(join(directory,'input.json')),resultBytes=await regular(join(directory,'result.json'),firstSendFileBytes),
    result=JSON.parse(resultBytes.toString()),progress=await json(join(directory,'test-progress.json')),test=await projectTestPlan(plan.project),frozen=treeHash(initial),T=await readGit(plan.workspace,['rev-parse',plan.candidate.H+'^{tree}']);
  if(intent.directory!==directory||intent.workspace!==plan.workspace||intent.kind!=='registered-project-tests-v1'||intent.candidateTreeSha256!==frozen||result.candidateTreeSha256!==frozen||frozen!==grant.treeSha256||canonical(input.sourceCandidate)!==canonical(plan.project.sourceCandidate)||[intent,input,result].some(x=>x.testPlanSha256!==plan.project!.testPlanSha256)||progress.phase!=='completed'||progress.toolsRequested!==test.plan.tools.length||result.tools.length!==test.plan.tools.length||result.executionHealthy!==true||result.failure!==null||result.sourceInput?.sourceHead!==plan.candidate.H||result.sourceInput.sourceHeadTree!==T||result.T!==T||input.T!==T||input.H!==result.H||await fingerprint(join(directory,'work'),Object.keys(initial))!==input.preFingerprint||await readGit(join(directory,'work'),['rev-parse','HEAD'])!==result.H||treeHash(await tree(join(directory,'material-work'),true))!==frozen)throw new Error('implementation_first_send_baseline_changed');
  const expectedPassed=result.tools.every((t:any)=>t.status==='completed'&&t.exitCode===0&&!t.sampleSet);
  if(result.passed!==expectedPassed||result.exit?.code!==(expectedPassed?0:1)||result.sourceInput.frozenWorkingTreeSha256!==frozen||result.sourceInput.testedCommit!==result.H||result.sourceInput.testedTree!==result.T||input.dependencyHash!==plan.project.dependencyHash||canonical(input.protectedPaths)!==canonical(plan.project.protectedPaths))throw new Error('implementation_first_send_baseline_changed');
  const probeDir=join(directory,'runtime/probe'),probe=await regular(join(probeDir,'execution.json'));
  const probeRecord=JSON.parse(probe.toString()),probeOut=await regular(join(probeDir,'stdout')),probeErr=await regular(join(probeDir,'stderr'));
  if(dockerTerminalEvidence(probe,test.plan.executor!,probeDir)!=='ended'||processState(probeRecord.clientPid)!=='ended'||probeRecord.status!=='completed'||probeRecord.exitCode!==0||probeRecord.capture?.complete!==true||hash(probeOut)!==probeRecord.capture.stdoutSha256||hash(probeErr)!==probeRecord.capture.stderrSha256)throw new Error('implementation_first_send_baseline_active');
  for(const [i,tool] of result.tools.entries()){
    const dir=join(directory,'tool-'+i),raw=await regular(join(dir,'execution.json')),record=JSON.parse(raw.toString()),out=await regular(join(dir,'stdout'),4*1024*1024),err=await regular(join(dir,'stderr'),4*1024*1024);
    if(canonical(record.connection)!==canonical(probeRecord.connection)||tool.id!==test.plan.tools[i]!.id||canonical(tool.argv)!==canonical(test.plan.tools[i]!.argv)||processState(record.clientPid)!=='ended'||hash(raw)!==tool.dockerRecordSha256||hash(out)!==tool.stdoutSha256||hash(err)!==tool.stderrSha256||!tool.inputUnchanged||!tool.dependenciesUnchanged||tool.stdout!==out.toString().slice(0,16000)||tool.stderr!==err.toString().slice(0,16000)||canonical(tool.registeredSampleIds)!=='[]'||tool.sampleSet||!dockerEvidenceMatches(raw,test.plan.executor!,{run:frozen,stage:i,tool:tool.id,head:result.H,tree:result.T,planHash:plan.project.testPlanSha256},{...tool,dockerExecutionDirectory:'tool-'+i,stdout:{sha256:hash(out),bytes:out.length},stderr:{sha256:hash(err),bytes:err.length}},test.plan.tools[i]!.timeoutMs))throw new Error('implementation_first_send_baseline_changed');
  }
  return {plan,initial,manifest,grant,baseline:result,baselineResultSha256:hash(resultBytes),directory,controllerPid:intent.controllerPid,input:implementationFirstInput(fixed.request,plan,initial,result)};
}
function controllerEnded(lease:Lease,ownController:boolean){
  return processState(lease.controllerPid)==='ended'||ownController&&lease.controllerPid===process.pid;
}
function fixedLease(lease:unknown,operation:string):lease is Lease{
  const l=lease as Lease;
  return exactKeys(l,['operation','controllerPid','generation','status'])&&l.operation===operation&&l.status==='held'&&
    Number.isSafeInteger(l.controllerPid)&&l.controllerPid>0&&typeof l.generation==='string'&&/^[a-f0-9-]{36}$/.test(l.generation);
}
function initialThreadWarning(m:Row,threadId:string){
  const stamped=Object.hasOwn(m,'emittedAtMs'),p=m.params;
  return exactKeys(m,stamped?['method','params','emittedAtMs']:['method','params'])&&
    (!stamped||Number.isSafeInteger(m.emittedAtMs)&&m.emittedAtMs>=0)&&exactKeys(p,['threadId','message'])&&
    p.threadId===threadId&&typeof p.message==='string'&&Buffer.byteLength(p.message)<=4096;
}

const initializePrefix=[
  {id:1,method:'initialize',params:{clientInfo:{name:'tongxu-controlled-repair',version:'0.1.0'},capabilities:{experimentalApi:true}}},
  {method:'initialized',params:{}},{id:2,method:'account/read',params:{refreshToken:false}}
];
function disabledRemoteControl(m:Row){
  const p=m.params;
  return exactKeys(p,['status','serverName','installationId','environmentId'])&&p.status==='disabled'&&p.environmentId===null&&
    typeof p.serverName==='string'&&p.serverName.length<=256&&typeof p.installationId==='string'&&/^[-A-Za-z0-9]{1,128}$/.test(p.installationId);
}

async function checkFirstSendLaunch(plan:RepairPlan,native:string,cwd:string,version?:string){
  const identity=await json(join(native,'executable.json')),launch=await json(join(native,'launch.json'));
  const args=disabledFeatures.flatMap(n=>['-c',`features.${n}=${n==='code_mode_host'}`]);
  for(const n of plan.disabledMcpServers)args.push('-c',`mcp_servers.${n}.enabled=false`);
  args.push('-c','web_search="disabled"','-c','project_doc_max_bytes=0','-c','model_provider="openai"','-c','service_tier="default"','app-server','--listen','stdio://');
  if(!capturedExternalExecutable(identity.externalSelection,plan.codexExecutable)||identity.externalSelection.sha256!==identity.sha256||
     identity.externalSelection.realpath!==identity.realpath||version!==undefined&&cliVersion(identity.version,'codex')!==version||
     identity.path!==plan.codexExecutable||launch.command!==identity.path||launch.cwd!==cwd||canonical(launch.args)!==canonical(args)||
     canonical(launch.executableSelection??null)!==canonical(identity.externalSelection??null))
    throw new Error('implementation_first_send_launch_changed');
  return launch;
}

async function checkFirstSendHandoff(path:string,sessionId:string,grant:Row,lease:Lease,initial:Tree){
  if(canonical(await json(path))!==canonical({from:'trusted-preparer',to:sessionId,sessionContinuity:'new_implementer_context',
    grant,lease,verifiedTreeSha256:treeHash(initial),backgroundCommands:'none-active-in-managed-workspace'}))
    throw new Error('implementation_first_send_intent_changed');
}

async function readUnsentThread(fixed:Row,plan:RepairPlan,initial:Tree,manifest:Row,grant:Row,lease:Lease,
  native:string,cwd:string,handoffPath:string,failurePath:string,hasIntent:boolean,sourceFailure:FirstSendSourceFailure|undefined,
  baseline:Row|null,baselineInput:string|null,validationDefinition:unknown,refusal?:ImplementationSourceRefusal){
  const op=fixed.operationRoot,fenced=hasIntent||!!sourceFailure;
  if(fenced&&!await exists(join(native,'capture-status.json')))throw new Error('implementation_first_send_capture_incomplete');
  await checkCapture(native);
  const read=(n:string)=>json(join(native,n)),binding=await read('binding.json'),exit=await read('exit.json'),processRecord=await read('process.json'),thread=await read('thread.json'),configuration=await read('effective-config.json');
  checkConfig(configuration.config,true);
  const ended=hasIntent
    ? processRecord.status==='spawn_attempted'&&Number.isFinite(Date.parse(exit.at))&&
      (Number.isInteger(exit.code)&&exit.signal===null||exit.code===null&&/^SIG[A-Z0-9]+$/.test(exit.signal))
    : exit.code===0&&exit.signal===null&&(!sourceFailure||processRecord.status==='spawn_attempted'&&Number.isFinite(Date.parse(exit.at)));
  if(!ended||processState(processRecord.pid)!=='ended'||binding.role!=='implementer'||binding.scopeSource!==plan.scopeSource||binding.arrangementSource!=='Explicit Issue implementation; one new bounded implementer context; no finding or native resume'||binding.run!==op||binding.sourceKind!==(plan.executionKind??'native_capture')||binding.workspace!==cwd||canonical(binding.candidate)!==canonical(plan.candidate)||binding.inputManifestSha256!==manifest.inputManifestSha256||binding.promptSha256!==hash(manifest.prompt.system)||canonical(binding.turnIds)!=='[]'||canonical(await read('reconciled-tools.json'))!=='[]')throw new Error('implementation_first_send_metadata_changed');
  const nativeNames=await readdir(native);
  if(nativeNames.some(n=>n==='completed.json'||n.startsWith('tool-host-')||n==='native-tool-transports.json'||
    n.startsWith('turn-')&&(!hasIntent||n!=='turn-1-intent.json')||
    !hasIntent&&n==='inputs.json'||!fenced&&n==='native-boundary-failure.json'))throw new Error('implementation_first_send_input_possible');
  if(fenced){
    const known=['binding.json','capture-status.json','effective-config.json','executable.json','exit.json',
      'expected-requests.json','inputs.json','launch.json','model-choice.json','native-boundary-failure.json',
      'process.json','reconciled-tools.json','stderr.txt','stdin.ndjson','stdout.ndjson','thread.json',
      'tool-host.json','turn-1-intent.json'];
    if(nativeNames.some(name=>name!=='workspace'&&(!known.includes(name))))
      throw new Error('implementation_first_send_input_possible');
  }
  const selected=implementationChoice(fixed.request,plan,manifest),model=selected?modelChoice(selected):undefined;
  const sent=frames(await regular(join(native,'stdin.ndjson'))),received=frames(await regular(join(native,'stdout.ndjson')));checkMetadataModelRequests(sent);
  let id=2;const request=(method:string,params:any)=>({id:++id,method,params});
  const expected=[...initializePrefix,request('config/read',{includeLayers:false,cwd}),request('account/rateLimits/read',{}),
    ...(model?sent.filter(m=>m.method==='model/list').map(m=>request('model/list',m.params)):[]),
    request('thread/start',{...codexThreadChoice(model),cwd,ephemeral:true,approvalPolicy:'never',sandbox:'read-only',
      baseInstructions:manifest.prompt.system,developerInstructions:boundedRoleDeveloperInstructions,
      dynamicTools:implementationTools(fixed.request,plan,manifest),environments:[],selectedCapabilityRoots:[],runtimeWorkspaceRoots:[cwd]})];
  const threadRequestId=id;
  const freshUsage=hasIntent||!!sourceFailure&&sent.length===expected.length+1;
  if(freshUsage)expected.push(request('account/rateLimits/read',{}));
  const expectedRequests=await read('expected-requests.json');
  let input=baselineInput;
  const hasHandoff=await exists(handoffPath);
  if(hasIntent||sourceFailure&&hasHandoff)
    await checkFirstSendHandoff(handoffPath,binding.sessionId,grant,lease,initial);
  if(sourceFailure){
    if(canonical(await json(failurePath))!==canonical({reason:sourceFailure,originalFilesPreserved:true,automaticRetry:false,
       ...(refusal?{sourceRefusal:refusal}:sourceFailure===issueReadUnavailable?{issueReadUnavailable:true}:{})})||
       (hasHandoff?canonical(await read('native-boundary-failure.json'))!==canonical({reason:sourceFailure,stage:'turn_rejected',turnIds:[]})
         :freshUsage||nativeNames.includes('native-boundary-failure.json')))
      throw new Error('implementation_first_send_operation_not_metadata');
    input=implementationFirstInput(fixed.request,plan,initial,baseline,validationDefinition,manifest.writeHandoffVersion);
  }
  if(hasIntent){
    const [saved,...other]=await read('inputs.json'),schema=implementationOutputSchema(plan.candidate.H);
    const intent=await read('turn-1-intent.json');
    if(!saved||other.length||typeof saved.input!=='string'||canonical(saved.subjectCandidate)!==canonical(plan.candidate)||
       canonical(saved.schema)!==canonical(schema)||canonical(intent)!==canonical({subjectCandidate:plan.candidate,inputSha256:hash(saved.input),status:'send_registered'}))
      throw new Error('implementation_first_send_intent_changed');
    const {validationDefinition}=JSON.parse(saved.input.slice(saved.input.lastIndexOf('\n')+1));
    if(saved.input!==implementationFirstInput(fixed.request,plan,initial,baseline,validationDefinition,manifest.writeHandoffVersion))
      throw new Error('implementation_first_send_intent_changed');
    input=saved.input;
    const attempted={id:id+1,method:'turn/start',params:{threadId:binding.threadId,input:[{type:'text',text:input}],approvalPolicy:'never',sandboxPolicy:{type:'readOnly',networkAccess:false},...codexTurnChoice(model),outputSchema:schema}};
    if(canonical(expectedRequests)!==canonical(expected)&&canonical(expectedRequests)!==canonical([...expected,attempted]))
      throw new Error('implementation_first_send_intent_changed');
    if(nativeNames.includes('native-boundary-failure.json')){
      const boundary=await read('native-boundary-failure.json');
      const approvalBlocked=!fixed.request.continuation&&(fixed.request.issueReviewSha256||fixed.request.workflowPrompt)&&
        boundary.reason==='project_issue_review_approval_pending'&&
        canonical(await json(failurePath))===canonical({reason:boundary.reason,originalFilesPreserved:true,automaticRetry:false});
      if(canonical(boundary)!==canonical({reason:approvalBlocked?'project_issue_review_approval_pending':'executor_closed',stage:'turn_rejected',turnIds:[]}))
        throw new Error('implementation_first_send_input_possible');
    }
  }
  const replies=new Map<number,any>(),accountUpdates:Row[]=[];
  if(canonical(sent)!==canonical(expected)||!hasIntent&&canonical(expectedRequests)!==canonical(expected))throw new Error('implementation_first_send_metadata_unknown');
  for(const m of received){
    if(sourceFailure&&(m.method==='configWarning'||m.method==='warning')){
      if(!(m.method==='configWarning'?boundedConfigWarning(m):initialThreadWarning(m,binding.threadId)))
        throw new Error('implementation_first_send_metadata_unknown');
      continue;
    }
    if(Object.hasOwn(m,'id')){if(m.method||!Number.isSafeInteger(m.id)||m.id<1||m.id>id||replies.has(m.id)||!Object.hasOwn(m,'result')||Object.hasOwn(m,'error'))throw new Error('implementation_first_send_metadata_unknown');replies.set(m.id,m.result);}else if(m.method==='thread/started'){if(canonical(m.params?.thread)!==canonical(thread.thread))throw new Error('implementation_first_send_metadata_unknown');}else if(m.method==='thread/status/changed'){if(m.params?.threadId!==binding.threadId||m.params?.status?.type!=='idle')throw new Error('implementation_first_send_metadata_unknown');}else if(m.method==='account/updated'){if(!exactKeys(m.params,['authMode','planType']))throw new Error('implementation_first_send_metadata_unknown');accountUpdates.push(m.params);}else if(m.method==='remoteControl/status/changed'){if(!disabledRemoteControl(m))throw new Error('implementation_first_send_metadata_unknown');}else if(m.method!=='account/rateLimits/updated')throw new Error('implementation_first_send_metadata_unknown');}
  const t=thread.thread;
  if(accountUpdates.some(p=>p.authMode!=='chatgpt'||p.planType!==replies.get(2)?.account?.planType)||replies.size!==id||replies.get(2)?.account?.type!=='chatgpt'||replies.get(4)?.ordinaryUsageAllowed!==true||canonical(replies.get(3))!==canonical(configuration)||freshUsage&&replies.get(id)?.ordinaryUsageAllowed!==true||canonical(replies.get(threadRequestId))!==canonical(thread)||t?.id!==binding.threadId||t?.sessionId!==binding.sessionId||t?.cwd!==cwd||t?.cliVersion!==resultCliVersion(binding)||t?.parentThreadId!=null||t?.forkedFromId!=null||thread.approvalPolicy!=='never'||thread.sandbox?.type!=='readOnly'||thread.sandbox.networkAccess!==false||thread.modelProvider!=='openai'||thread.cwd!==cwd)throw new Error('implementation_first_send_metadata_changed');
  await verifyImplementationModel(fixed.request,plan,manifest,native,true);
  for(const path of thread.instructionSources??[]){const ref=plan.allowedInstructionSources.find(x=>x.path===path);if(!ref||hash(await regular(path))!==ref.sha256)throw new Error('implementation_first_send_instructions_changed');}
  await checkFirstSendLaunch(plan,native,cwd,resultCliVersion(binding));
  return {input,nativeNames:nativeNames.sort(),nativePid:processRecord.pid};
}

async function readUnsentReplacement(fixed:Row,plan:RepairPlan,initial:Tree,manifest:Row,grant:Row,
  lease:Lease,directory:string,definition:unknown,ownController:boolean){
  const native=join(directory,'native'),cwd=join(fixed.operationRoot,'first-input/native/workspace');
  const failure=join(directory,'failure.json'),handoff=join(fixed.operationRoot,'handoff-'+lease.generation+'-1.json');
  const {reason,sourceRefusal:refusal}=await json(failure);
  if(!controllerEnded(lease,ownController)||
     canonical((await readdir(directory)).sort())!==canonical(['failure.json','native']))
    throw new Error('implementation_first_send_checkpoint_changed');
  const files:Record<string,string>={};
  let bytes=0;
  for(const name of await readdir(native)){
    if(name==='workspace')continue;
    const file=await regular(join(native,name),4*1024*1024);
    if((bytes+=file.length)>8*1024*1024)throw new Error('implementation_first_send_evidence_limit');
    files['native/'+name]=hash(file);
  }
  if(reason==='implementation_issue_source_changed'||isTransientSourceFailure(reason)||reason==='owner_original_source_unavailable'){
    if((refusal!==undefined||isTransientSourceFailure(reason)&&reason!==issueReadUnavailable)&&!sourceRefusal(refusal,reason))
      throw new Error('implementation_first_send_checkpoint_changed');
    await readUnsentThread(fixed,plan,initial,manifest,grant,lease,native,cwd,handoff,failure,false,reason,null,null,definition,refusal);
  }else{
    const required=['capture-status.json','executable.json','exit.json','expected-requests.json','launch.json','process.json','stderr.txt','stdin.ndjson','stdout.ndjson'];
    if(reason!=='executor_rpc_error'||await exists(handoff)||
       Object.keys(files).some(name=>!required.includes(name.slice('native/'.length))&&name!=='native/tool-host.json')||
       required.some(name=>!Object.hasOwn(files,'native/'+name))||
       canonical(await json(failure))!==canonical({reason,originalFilesPreserved:true,automaticRetry:false}))
      throw new Error('implementation_first_send_checkpoint_changed');
    await checkCapture(native);
    const proc=await json(join(native,'process.json')),exit=await json(join(native,'exit.json'));
    if(proc.status!=='spawn_attempted'||processState(proc.pid)!=='ended'||exit.code!==0||exit.signal!==null||!Number.isFinite(Date.parse(exit.at)))
      throw new Error('implementation_first_send_checkpoint_changed');
    const launch=await checkFirstSendLaunch(plan,native,cwd);
    if(launch.status!=='launch_registered'||!Number.isFinite(Date.parse(launch.startedAt))||Date.parse(exit.at)<Date.parse(launch.startedAt))
      throw new Error('implementation_first_send_launch_changed');
    const sent=frames(await regular(join(native,'stdin.ndjson'))),received=frames(await regular(join(native,'stdout.ndjson')));
    const replies=received.filter(m=>Object.hasOwn(m,'id')),init=replies[0],account=replies[1];
    if(canonical(sent)!==canonical(initializePrefix)||canonical(await json(join(native,'expected-requests.json')))!==canonical(sent)||
       replies.length!==2||!exactKeys(init,['id','result'])||init.id!==1||!init.result||typeof init.result!=='object'||
       !exactKeys(account,['id','error'])||account.id!==2||!exactKeys(account.error,['code','message'])||
       account.error.code!==-32603||typeof account.error.message!=='string'||!account.error.message||Buffer.byteLength(account.error.message)>4096||
       received.some(m=>!Object.hasOwn(m,'id')&&!(m.method==='configWarning'&&boundedConfigWarning(m)||m.method==='remoteControl/status/changed'&&disabledRemoteControl(m))))
      throw new Error('implementation_first_send_metadata_unknown');
  }
  files['failure.json']=hash(await regular(failure));
  for(const [name,sha] of Object.entries(files))assertEvidenceFile(join(directory,name),sha);
  assertNativeFileSet(native,Object.keys(files).filter(name=>name.startsWith('native/')).map(name=>name.slice('native/'.length)));
  return files;
}

// A warm workbench can outlive an attempt. Only the original runner can
// record its return, after closing the native child and sealing its capture.
const endedReplacements=new Map<string,Map<string,{lease:Lease;checkpoint:string;files:string}>>();
export async function recordEndedFirstSendReplacement(proof:FirstSendProof,lease:Lease,definition:unknown){
  const checkpoint=hash(canonical(requireFirstSendProof(proof))),snapshot=intentSnapshots.get(proof);
  if(!snapshot||!fixedLease(lease,proof.record.operationRoot)||lease.controllerPid!==process.pid)
    throw new Error('implementation_first_send_checkpoint_changed');
  const {plan,initial}=snapshot,grant=await json(plan.grant);
  const files=await readUnsentReplacement({operationRoot:lease.operation,request:proof.manifest.request},plan,initial,proof.manifest,
    grant,lease,join(lease.operation,'first-input'),definition,true);
  let attempts=endedReplacements.get(lease.operation);
  if(!attempts)endedReplacements.set(lease.operation,attempts=new Map());
  attempts.set(lease.generation,{lease,checkpoint,files:hash(canonical(files))});
}

export function forgetEndedFirstSendReplacements(operation:string){endedReplacements.delete(operation);}

function ownEndedReplacement(lease:Lease,checkpoint:Row|undefined,ownController:boolean){
  const receipt=endedReplacements.get(lease.operation)?.get(lease.generation);
  return ownController&&lease.controllerPid===process.pid&&receipt?.checkpoint===checkpoint?.proofSha256&&
    !!receipt&&canonical(receipt.lease)===canonical(lease)?receipt:undefined;
}

function evidenceNames(dir:string){
  const stat=lstatSync(dir);
  if(!stat.isDirectory()||realpathSync(dir)!==dir)throw new Error('implementation_first_send_original_changed');
  return readdirSync(dir).sort();
}
function assertNativeFileSet(native:string,files:string[]){
  if(canonical(evidenceNames(native))!==canonical([...files,'workspace'].sort())||evidenceNames(join(native,'workspace')).length)
    throw new Error('implementation_first_send_original_changed');
}
function assertEvidenceFile(path:string,sha:string){
  const stat=lstatSync(path);
  if(!stat.isFile()||stat.nlink!==1||stat.size>firstSendFileBytes||realpathSync(path)!==path||hash(readFileSync(path))!==sha)
    throw new Error('implementation_first_send_original_changed');
}
function assertRetiredAttempts(op:string,root:string,files:Record<string,string>,pending?:{path:string;archive:string}){
  const directory=join(op,'first-input-history'),names=new Set<string>();
  for(const path of Object.keys(files)){
    if(path.startsWith('operation/first-input-history/'))names.add(path.split('/')[2]!);
  }
  const expected=[...names].filter(n=>join(directory,n)!==pending?.archive).sort();
  if(canonical(existsSync(directory)?evidenceNames(directory):[])!==canonical(expected))
    throw new Error('implementation_first_send_original_changed');
  for(const name of names){
    const archive=join(directory,name),attempt=pending?.archive===archive?pending.path:archive;
    const prefix='operation/first-input-history/'+name+'/native/';
    if(canonical(evidenceNames(attempt))!==canonical(['failure.json','native']))
      throw new Error('implementation_first_send_original_changed');
    assertNativeFileSet(join(attempt,'native'),Object.keys(files).filter(key=>key.startsWith(prefix)).map(key=>key.slice(prefix.length)));
  }
  for(const [path,sha] of Object.entries(files)){
    const archivePath=join(root,path);
    assertEvidenceFile(pending&&archivePath.startsWith(pending.archive+'/')?join(pending.path,archivePath.slice(pending.archive.length+1)):archivePath,sha);
  }
}

/** Keep all original bytes at their new archival location before releasing the
 * replacement lease. The rename is a single step, including on cold recovery. */
export function retainFirstSendReplacement(proof:FirstSendProof,root:string){
  requireFirstSendProof(proof);
  const snapshot=intentSnapshots.get(proof),pending=snapshot?.pending;
  if(!snapshot||!pending)return;
  assertRetiredAttempts(proof.record.operationRoot,root,proof.retired,pending);
  if(!existsSync(snapshot.retiredRoot))mkdirSync(snapshot.retiredRoot,{mode:0o700});
  if(existsSync(pending.archive))throw new Error('implementation_first_send_checkpoint_changed');
  renameSync(pending.path,pending.archive);
}

/** Verify metadata and the complete transported prefix, then bind the exact
 * original dispatch. A prepared request in the contract is not a wire frame. */
export async function readFirstSendProof(fixed:Row,origin:FirstSendOrigin,ownController=false,checkpoint?:Row,validationDefinition?:unknown,recordedRetired?:Record<string,string>):Promise<FirstSendProof>{
  const op=fixed.operationRoot,native=join(op,'implementer'),root=fixed.request.workspaceRequest.executionRoot;
  const hasIntent=await exists(join(native,'turn-1-intent.json'));
  const ownerFailure='ownerSourceFailureEvent' in origin;
  const issueFailure='issueSourceFailureEvent' in origin;
  const sourceFailure=ownerFailure?'owner_original_source_unavailable':
    'issueSourceFailureEvent' in origin?(origin.sourceRefusal?.reason??(origin.issueReadUnavailable?issueReadUnavailable:'implementation_issue_source_changed')):undefined;
  const refusal='issueSourceFailureEvent' in origin?origin.sourceRefusal:undefined;
  if(refusal&&!sourceRefusal(refusal,sourceFailure))throw new Error('implementation_first_send_operation_not_metadata');
  if(sourceFailure&&hasIntent||ownerFailure&&(!fixed.request.workspaceRequest.projectFiles||fixed.request.continuation))
    throw new Error('implementation_first_send_operation_not_metadata');
  const fenced=hasIntent||!!sourceFailure,ownsOriginal=(hasIntent||issueFailure)&&ownController;
  const data=fixed.request.workspaceRequest.projectFiles
    ? {...await readFirstSendMaterial(fixed),baseline:null,baselineResultSha256:null,directory:null,controllerPid:null,input:null}
    : await readFirstSendBaseline(fixed);
  const {plan,initial,manifest,grant}=data,lock=join(plan.workspace,'.git/tongxu-writer.json');
  const currentLease=await exists(lock)?await json(lock) as Lease:null;
  const lease=checkpoint?checkpoint.proof?.lease:currentLease,cleanupFiles:Record<string,string>={};
  const released=!!checkpoint&&canonical(currentLease)!==canonical(lease);
  const replacementOwnEnded=!!currentLease&&!!ownEndedReplacement(currentLease,checkpoint,ownController);
  if(!fixedLease(lease,op)||
     data.controllerPid!==null&&lease.controllerPid!==data.controllerPid||
     !controllerEnded(lease,ownsOriginal))throw new Error('implementation_original_controller_active_or_unknown');
  const handoffName='handoff-'+lease.generation+'-1.json',failure=await exists(join(op,'failure.json'));
  const followup=join(op,'first-input'),history=join(op,'ownership-history'),retiredRoot=join(op,'first-input-history');
  const hasRetired=await exists(retiredRoot),hasFollowup=await exists(followup);
  const retired:Record<string,string>={},successors=new Map<string,Lease>();
  let pending:{path:string;archive:string}|undefined;
  const hasPending=hasFollowup&&(await readdir(followup)).length>0;
  if(checkpoint){
    if(checkpoint.proofSha256!==hash(canonical(checkpoint.proof))||canonical(checkpoint.proof.lease)!==canonical(lease)||
       checkpoint.nativeDirectory!==join(followup,'native')||(hasRetired||hasPending)&&
       (!released||checkpoint.replacementDispatchGuard!=='v1'))
      throw new Error('implementation_first_send_checkpoint_changed');
    const releaseName=lease.generation+'-released.json',lockName=lease.generation+'-lock.json';
    const outcome=hasIntent?'verified_unstarted_dispatch':'verified_unstarted_metadata';
    const names=await exists(history)?(await readdir(history)).sort():[];
    const earlier=names.filter(name=>name.startsWith(lease.generation+'-'));
    if(released&&canonical(earlier)!==canonical([lockName,releaseName].sort())||
       !released&&names.length&&canonical(names)!==canonical([releaseName])||
       currentLease&&released&&(checkpoint.replacementDispatchGuard!=='v1'||!fixedLease(currentLease,op)||
         (!hasFollowup&&!hasRetired)||!controllerEnded(currentLease,replacementOwnEnded)))throw new Error('implementation_first_send_checkpoint_changed');
    const readHistory=async(name:string)=>{
      const bytes=await regular(join(history,name)),value=JSON.parse(bytes.toString());
      cleanupFiles[join(history,name)]=hash(bytes);
      return value;
    };
    for(const name of earlier){
      const value=await readHistory(name);
      if(name===lockName?canonical(value)!==canonical(lease):
         canonical(value.lease)!==canonical(lease)||value.outcome!==outcome||!Number.isFinite(Date.parse(value.at)))
        throw new Error('implementation_first_send_checkpoint_changed');
    }
    const successorNames=names.filter(name=>!earlier.includes(name));
    for(const name of successorNames.filter(name=>name.endsWith('-released.json'))){
      const value=await readHistory(name),next=value.lease;
      if(checkpoint.replacementDispatchGuard!=='v1'||!fixedLease(next,op)||name!==next.generation+'-released.json'||
         value.outcome!=='verified_unstarted_replacement'||!Number.isFinite(Date.parse(value.at)))
        throw new Error('implementation_first_send_checkpoint_changed');
      successors.set(next.generation,next);
      const afterName=next.generation+'-lock.json';
      if(next.generation===currentLease?.generation&&!successorNames.includes(afterName)){
        if(canonical(next)!==canonical(currentLease))throw new Error('implementation_first_send_checkpoint_changed');
      }else if(!successorNames.includes(afterName)||canonical(await readHistory(afterName))!==canonical(next))
        throw new Error('implementation_first_send_checkpoint_changed');
    }
    if(Object.keys(cleanupFiles).length!==names.length)throw new Error('implementation_first_send_checkpoint_changed');
  }
  if(released&&currentLease)successors.set(currentLease.generation,currentLease);
  const archivedNames=hasRetired?await readdir(retiredRoot):[];
  if(hasPending&&(!currentLease||!released||archivedNames.includes(currentLease.generation)))
    throw new Error('implementation_first_send_checkpoint_changed');
  const retainedHandoffs:string[]=[];
  const observeAttempt=async(name:string,directory:string)=>{
    const next=successors.get(name);
    if(!next)throw new Error('implementation_first_send_checkpoint_changed');
    const receipt=ownEndedReplacement(next,checkpoint,ownController);
    const files=await readUnsentReplacement(fixed,plan,initial,manifest,grant,next,directory,validationDefinition,!!receipt);
    if(receipt&&receipt.files!==hash(canonical(files)))throw new Error('implementation_first_send_original_changed');
    for(const [file,sha] of Object.entries(files))retired['operation/first-input-history/'+name+'/'+file]=sha;
    const handoff='handoff-'+name+'-1.json',path=join(op,handoff);
    if(await exists(path)){retainedHandoffs.push(handoff);retired['operation/'+handoff]=hash(await regular(path));}
  };
  for(const name of archivedNames)await observeAttempt(name,join(retiredRoot,name));
  if(recordedRetired&&Object.entries(retired).some(([name,sha])=>recordedRetired[name]!==sha))
    throw new Error('implementation_first_send_original_changed');
  if(hasPending){
    const generation=currentLease!.generation;
    pending={path:followup,archive:join(retiredRoot,generation)};
    await observeAttempt(generation,followup);
  }
  if(recordedRetired&&Object.entries(recordedRetired).some(([name,sha])=>retired[name]!==sha))
    throw new Error('implementation_first_send_original_changed');
  const allowed=['attempt-1','implementer','initial-tree.json','input-manifest.json',...(failure?['failure.json']:[]),...(hasIntent||sourceFailure&&await exists(join(op,handoffName))?[handoffName]:[]),
    ...(checkpoint&&await exists(history)?['ownership-history']:[]),...(checkpoint&&hasFollowup?['first-input']:[]),...(checkpoint&&hasRetired?['first-input-history']:[]),...retainedHandoffs].sort();
  if(!hasIntent&&(!failure||!sourceFailure&&!data.baseline)||canonical((await readdir(op)).sort())!==canonical(allowed)||
     (await readdir(join(op,'attempt-1'))).length||!data.baseline&&(await readdir(root)).some(n=>n.startsWith('preflight-tests-')))
    throw new Error('implementation_first_send_operation_not_metadata');
  const index=fenced||checkpoint?hash(await regular(join(plan.workspace,'.git/index'),8*1024*1024)):'';
  const files:Record<string,string>={};let total=0;
  const seal=async(dir:string)=>{for(const e of await readdir(dir,{withFileTypes:true})){if(dir===root&&e.name==='workspace')continue;const path=join(dir,e.name);if(e.isSymbolicLink())throw new Error('implementation_first_send_unsafe_evidence');if(checkpoint&&(path===history||path===followup||path===retiredRoot||Object.hasOwn(retired,path.slice(root.length+1))))continue;if(e.isDirectory())await seal(path);else{const b=await regular(path,firstSendFileBytes);total+=b.length;if(total>48*1024*1024)throw new Error('implementation_first_send_evidence_limit');files[path.slice(root.length+1)]=hash(b);}}};await seal(root);
  const cwd=join(native,'workspace'),{input,nativeNames,nativePid}=await readUnsentThread(fixed,plan,initial,manifest,grant,lease,
    native,cwd,join(op,handoffName),join(op,'failure.json'),hasIntent,sourceFailure,data.baseline,data.input,validationDefinition,refusal);
  if('issueSourceFailureEvent' in origin&&origin.issueFailureSha256&&
     origin.issueFailureSha256!==files['operation/failure.json'])throw new Error('implementation_first_send_original_changed');
  if(await readGit(plan.workspace,['rev-parse','HEAD'])!==plan.candidate.H||await readGit(plan.workspace,['status','--porcelain','--untracked-files=all','--ignored'])||treeHash(await tree(plan.workspace,true))!==treeHash(initial))throw new Error('implementation_first_send_source_changed');
  const view=plan.project!.materialView;
  await checkRepairIndex(plan.workspace,op,[],initial,view?{materialView:view,materialPaths:[...plan.project!.materialPaths,...plan.project!.protectedPaths]}:undefined,true);
  if(fenced){
    const tracked=(await readGit(plan.workspace,['ls-tree','-r','--name-only','-z',plan.candidate.H])).split('\0').filter(Boolean);
    const expectedFlags=tracked.map(path=>(Object.hasOwn(initial,path)?'H ':'S ')+path).sort();
    for(const flag of ['-v','-f']){
      const actual=(await readGit(plan.workspace,['ls-files',flag,'-z'])).split('\0').filter(Boolean).sort();
      if(canonical(actual)!==canonical(expectedFlags))throw new Error('implementation_first_send_index_flags_changed');
    }
    if(await readGit(plan.workspace,['symbolic-ref','HEAD'])!=='refs/heads/repair-project'||
       await readGit(plan.workspace,['rev-parse','refs/heads/project-base'])!==plan.candidate.H||
       hash(await regular(join(plan.workspace,'.git/index'),8*1024*1024))!==index||
       (await readdir(cwd)).length)throw new Error('implementation_first_send_source_changed');
  }
  if(input===null)throw new Error('implementation_first_send_input_possible');
  // The seal must cover the bytes we actually parsed, including whitespace.
  if(data.directory&&files[join(data.directory,'result.json').slice(root.length+1)]!==data.baselineResultSha256)
    throw new Error('implementation_first_send_original_changed');
  const record={schemaVersion:1,...origin,operationRoot:op,requestSha256:hash(canonical(fixed.request)),planSha256:fixed.sha256,inputManifestSha256:manifest.inputManifestSha256,baselineDirectory:data.directory,baselineResultSha256:data.baselineResultSha256,baselineCanonicalSha256:hash(canonical(data.baseline)),manifestCanonicalSha256:hash(canonical(manifest)),firstInputSha256:hash(input),nativeDirectory:join(op,'first-input','native'),lease,files,...(hasIntent?{dispatchIntentSha256:files['operation/implementer/turn-1-intent.json']}: {}),...(sourceFailure?{indexSha256:index}:{})};
  if(checkpoint&&canonical(checkpoint.proof)!==canonical(record))throw new Error('implementation_first_send_checkpoint_changed');
  const proof={record,input,baseline:data.baseline,manifest,lease,currentLease,released,retired};
  issued.set(proof,proofDigest(proof));
  if(fenced||checkpoint)intentSnapshots.set(proof,{plan,initial,index,nativePid,ownController:ownsOriginal,replacementOwnEnded,allowed,nativeNames:nativeNames.sort(),cleanupFiles,pending,retiredRoot});
  await checkFirstSendFiles(proof,root);
  assertFirstSendCurrent(proof,root);
  if(!controllerEnded(lease,ownsOriginal))throw new Error('implementation_original_controller_active_or_unknown');
  return proof;
}

/** The operation lock is held when the caller consumes this observation. */
export function assertFirstSendCurrent(proof:FirstSendProof,root:string,expectedInput?:{validationDefinition:unknown}){
  const record=requireFirstSendProof(proof),snapshot=intentSnapshots.get(proof);
  if(!snapshot)return;
  const {plan,initial,index,nativePid,ownController,replacementOwnEnded,allowed,nativeNames,cleanupFiles}=snapshot;
  if(!controllerEnded(proof.lease,ownController)||processState(nativePid)!=='ended')
    throw new Error('implementation_original_controller_active_or_unknown');
  if((record.dispatchIntentSha256||record.ownerSourceFailureEvent||record.issueSourceFailureEvent)&&expectedInput&&proof.input!==implementationFirstInput(proof.manifest.request,plan,initial,proof.baseline,expectedInput.validationDefinition,proof.manifest.writeHandoffVersion))
    throw new Error('implementation_first_send_intent_changed');
  const op=record.operationRoot,native=join(op,'implementer');
  if(canonical(readdirSync(op).sort())!==canonical(allowed)||readdirSync(join(op,'attempt-1')).length||
     canonical(readdirSync(native).sort())!==canonical(nativeNames)||readdirSync(join(native,'workspace')).length)
    throw new Error('implementation_first_send_original_changed');
  if(!snapshot.pending&&allowed.includes('first-input')&&readdirSync(join(op,'first-input')).length)throw new Error('implementation_first_send_checkpoint_changed');
  if(allowed.includes('ownership-history')&&canonical(readdirSync(join(op,'ownership-history')).sort())!==
     canonical(Object.keys(cleanupFiles).map(path=>path.split('/').at(-1)).sort()))throw new Error('implementation_first_send_checkpoint_changed');
  for(const [path,sha] of Object.entries(cleanupFiles))if(hash(readFileSync(path))!==sha)throw new Error('implementation_first_send_checkpoint_changed');
  if(proof.released&&proof.currentLease&&!controllerEnded(proof.currentLease,replacementOwnEnded))
    throw new Error('implementation_first_send_checkpoint_changed');
  assertFixedWorkspaceSnapshot(plan.workspace,plan.candidate.H,initial,index,proof.currentLease);
  assertFirstSendFilesSync(proof,root,snapshot.pending);
}
function assertFirstSendRefs(plan:RepairPlan){
  const gitRefs=execFileSync('/usr/bin/git',['--no-replace-objects','-c','core.hooksPath=/dev/null','-c','core.fsmonitor=false',
    '-C',plan.workspace,'rev-parse','--symbolic-full-name','HEAD'],{env:{...safeEnv,GIT_OPTIONAL_LOCKS:'0',GIT_NO_LAZY_FETCH:'1'},timeout:15000,maxBuffer:4096,encoding:'utf8'}).trim();
  const base=execFileSync('/usr/bin/git',['--no-replace-objects','-C',plan.workspace,'rev-parse','refs/heads/project-base'],
    {env:{...safeEnv,GIT_OPTIONAL_LOCKS:'0',GIT_NO_LAZY_FETCH:'1'},timeout:15000,maxBuffer:4096,encoding:'utf8'}).trim();
  if(gitRefs!=='refs/heads/repair-project'||base!==plan.candidate.H)throw new Error('implementation_first_send_source_changed');
}
function assertOriginalNativeFiles(record:Row){
  const prefix='operation/implementer/';
  assertNativeFileSet(join(record.operationRoot,'implementer'),
    Object.keys(record.files).filter(path=>path.startsWith(prefix)).map(path=>path.slice(prefix.length)));
}
/** Recheck the original and archived captures using the queue's bound evidence.
 * The same evidence applies after a validation correction. */
export function assertFirstInputHistory(state:Row){
  const ref=state.firstInputContinuation;
  if(!ref)return;
  assertRetiredAttempts(state.plan.operationRoot,state.plan.request.workspaceRequest.executionRoot,state.firstInputRetired??{});
  assertOriginalNativeFiles(ref.proof);
}
export function assertFirstSendFilesSync(proof:FirstSendProof,root:string,pending?:{path:string;archive:string}){
  const record=requireFirstSendProof(proof);
  const snapshot=intentSnapshots.get(proof);
  if(snapshot)assertFirstSendRefs(snapshot.plan);
  for(const [name,sha] of Object.entries(record.files) as Array<[string,string]>)assertEvidenceFile(join(root,name),sha);
  assertRetiredAttempts(record.operationRoot,root,proof.retired,pending);
  assertOriginalNativeFiles(record);
}
export async function checkFirstSendFiles(proof:FirstSendProof,root:string){requireFirstSendProof(proof);for(const [name,sha] of Object.entries(proof.record.files))if(hash(await regular(join(root,name),firstSendFileBytes))!==sha)throw new Error('implementation_first_send_original_changed');}
/** Legacy results retain their old path; continuations must match the original store event. */
export async function implementationCaptureDirectory(state:Row){
  const root=state.plan.operationRoot,ref=state.result?.firstInputContinuation;if(!ref)return join(root,'implementer');
  const recorded=state.firstInputContinuation;
  if(!recorded||ref.proof?.operationRoot!==root||ref.proof.requestSha256!==state.requestSha256||canonical(ref)!==canonical(recorded)||ref.nativeDirectory!==join(root,'first-input','native')||ref.requestSha256!==state.requestSha256||ref.planSha256!==state.plan.sha256)throw new Error('implementation_first_send_capture_changed');
  if(hash(canonical(ref.proof))!==ref.proofSha256)throw new Error('implementation_first_send_capture_changed');
  for(const [name,sha] of Object.entries(ref.proof.files) as Array<[string,string]>)if(hash(await regular(join(state.plan.request.workspaceRequest.executionRoot,name),firstSendFileBytes))!==sha)throw new Error('implementation_first_send_original_changed');
  const inputs=await json(join(ref.nativeDirectory,'inputs.json')),binding=await json(join(ref.nativeDirectory,'binding.json')),manifest=await json(join(root,'input-manifest.json')),plan=await json(state.plan.path),sent=frames(await regular(join(ref.nativeDirectory,'stdin.ndjson'),16*1024*1024)),turns=sent.filter(m=>m.method==='turn/start'),starts=sent.filter(m=>m.method==='thread/start');
  if(inputs.length!==1||hash(inputs[0].input)!==ref.firstInputSha256||turns.length!==1||starts.length!==1||canonical(turns[0].params.input)!==canonical([{type:'text',text:inputs[0].input}])||canonical(inputs[0].subjectCandidate)!==canonical(plan.candidate)||canonical(inputs[0].schema)!==canonical(implementationOutputSchema(plan.candidate.H))||starts[0].params.baseInstructions!==manifest.prompt.system||canonical(starts[0].params.dynamicTools)!==canonical(implementationTools(state.plan.request,plan,manifest))||binding.role!=='implementer'||binding.run!==root||binding.workspace!==join(ref.nativeDirectory,'workspace')||canonical(binding.candidate)!==canonical(plan.candidate)||binding.inputManifestSha256!==manifest.inputManifestSha256||binding.promptSha256!==hash(JSON.stringify({system:manifest.prompt.system,inputs})))throw new Error('implementation_first_send_capture_changed');
  assertFirstInputHistory(state);
  return ref.nativeDirectory;
}
