import {implementationFileBytes,implementationOutputBytes} from './implementation-capture.js';
import {readdir,lstat} from 'node:fs/promises';
import {readFileSync,lstatSync,realpathSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {canonical} from './comparison.js';
import {hash} from './snapshot.js';
import {regular,exists,tree,treeHash,checkRepairIndex,gitReadOnly,processState,ownedProcessGroupEnded,changedWorkspacePaths,projectFilePath,missingProjectFile,type Tree,type Lease} from './repair-workspace.js';
import {checkCapture,LiveProcess,newStage} from './live-process.js';
import {checkConfig,disabledFeatures} from './live-codex.js';
import {parseCodexResult,resultCliVersion,codexCommandApprovalMethod,commandTerminals} from './codex-results.js';
import {boundedRoleDeveloperInstructions,implementationOutputSchema,canonicalReplies} from './repair-native.js';
import {readFirstSendBaseline,readFirstSendMaterial,implementationCaptureDirectory} from './implementation-first-send.js';
import {implementationFirstInput} from './implementation-first-input.js';
import {projectModelTestResult,projectTestPlan} from './project-repair.js';
import {capturedExternalExecutable} from './external-executable.js';
import {implementationChoice,implementationTools,verifyImplementationModel} from './implementation-ai.js';
import {codexThreadChoice,codexTurnChoice,modelChoice,checkMetadataModelRequests} from './ai-execution.js';
import {assertFixedWorkspaceSnapshot,checkSupplementSetups,readFailedValidationTests,readLatestProjectToolValidation} from './implementation-validation.js';
import {exactKeys} from './authority-contract.js';
import {assertRejectedEditInventory,checkRejectedProjectEdit,rejectedEditKind,rejectedEditReason} from './implementation-rejected-edit.js';
type Row=Record<string,any>;
export type EvidenceCheck={checkId:string;generation:number;controllerReturned:boolean;retained?:Row;supplementRecovery?:true};
export type EndedHostFailureProof={record:Row;observation:Row;proofSha256:string;plan:Row;initial:Tree;current:Tree;lease:Lease;testClients:number[]};
type TestResult={callId:string;passed:boolean;exitCode:number;toolsRequested:number};
const issued=new WeakMap<object,string>(),json=async(path:string)=>JSON.parse((await regular(path,implementationFileBytes(path,32*1024*1024))).toString());
const immutable=<T>(value:T):T=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const v of Object.values(value))immutable(v);Object.freeze(value);}return value;};
const fail=(reason:string):never=>{throw new Error('implementation_readonly_'+reason);};
const rejectedReadReason='read_path_outside_material';
export type ReadonlyFailureKind='ended_readonly_timeout'|'ended_project_read_rejection';
export const isHostReadonlyFailure=(kind:unknown):kind is ReadonlyFailureKind=>
 kind==='ended_readonly_timeout'||kind==='ended_project_read_rejection';
// These originals describe a failed host callback. Do not admit them as a completed capture.
export const endedNativeTimeout='ended_native_implementation_timeout' as const;
export type HostFailureCheckKind='readonly'|'rejected_edit'|'native_timeout';
export const hostFailureCheckKind=(kind:unknown):HostFailureCheckKind=>
 kind===rejectedEditKind?'rejected_edit':kind===endedNativeTimeout?'native_timeout':'readonly';
export const isRestartableHostFailure=(kind:unknown):kind is 'ended_readonly_timeout'|typeof rejectedEditKind|typeof endedNativeTimeout=>
 kind==='ended_readonly_timeout'||kind===rejectedEditKind||kind===endedNativeTimeout;
export const isEndedHostFailure=(kind:unknown)=>isHostReadonlyFailure(kind)||isRestartableHostFailure(kind);
export const recordedHostFailure=(s:Row)=>s.result?.failureKind===endedNativeTimeout?s.nativeTimeoutFailure:
 s.result?.failureKind===rejectedEditKind?s.rejectedEditFailure:s.readonlyFailure;
async function checkRejectedCapture(native:string,reason:string){
 const failure=await json(join(native,'capture-failure.json')),status=await json(join(native,'capture-status.json'));
 if(!exactKeys(failure,['reason'])||failure.reason!==reason||!exactKeys(status,['status','failure','files'])||
    status.status!=='failed'||status.failure!==reason||!exactKeys(status.files,['stdin.ndjson','stdout.ndjson','stderr.txt']))fail('capture_mismatch');
 for(const file of Object.keys(status.files))
  if(hash(await regular(join(native,file),implementationFileBytes(file,16*1024*1024)))!==status.files[file])fail('capture_mismatch');
}
export function checkRejectedProjectReads(server:Row[],sent:Row[],items:Map<string,{start?:Row;end?:Row}>,initial:Tree,binding:Row){
 const replies=sent.filter(frame=>!frame.method);
 if(!server.length||server.length>30||replies.length!==server.length||new Set(server.map(x=>canonical(x.id))).size!==server.length||
    Object.hasOwn(initial,server[0]?.params?.arguments?.path))fail('reply_unknown');
 const callIds=new Set<string>();
 for(const [index,request] of server.entries()){
  const p=request.params,reply=replies[index],item=items.get(p?.callId);
  if(request.method!=='item/tool/call'||p?.tool!=='tongxu_read_file'||p.threadId!==binding.threadId||p.turnId!==binding.turnIds[0]||p.namespace!=null||!exactKeys(p.arguments,['path'])||
     !projectFilePath(p.arguments.path)||typeof p.callId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(p.callId)||callIds.has(p.callId))fail('forbidden_effect');
  callIds.add(p.callId);
  if(canonical(reply)!==canonical({id:request.id,error:{code:-32603,message:rejectedReadReason}}))fail('reply_unknown');
  const start=item?.start?.params.item,end=item?.end?.params.item;
  if(!start||!end||[start,end].some(x=>x.id!==p.callId||x.type!=='dynamicToolCall'||x.tool!==p.tool||x.namespace!=null||canonical(x.arguments)!==canonical(p.arguments))||
     start.status!=='inProgress'||end.status!=='failed'||end.success!==false||
     canonical(end.contentItems)!==canonical([{type:'inputText',text:'dynamic tool request failed'}]))fail('reply_unknown');
 }
}
const frames=(raw:Buffer)=>{if(!raw.length||raw.at(-1)!==10)fail('partial_capture');return new TextDecoder('utf8',{fatal:true}).decode(raw).trim().split('\n').map(x=>JSON.parse(x));};
const multiAgentDeprecation='`[features].multi_agent` is deprecated. It still controls the V1 fallback. `[agents].enabled = false` disables subagent tools even when the model selects a subagent version, unless `[features].multi_agent_v2` is enabled.';
function notificationEnvelope(notification:Row){
 const stamped=Object.hasOwn(notification,'emittedAtMs');
 return exactKeys(notification,stamped?['method','params','emittedAtMs']:['method','params'])&&
  (!stamped||Number.isSafeInteger(notification.emittedAtMs)&&notification.emittedAtMs>=0);
}
function knownDeprecationNotice(notification:Row,threadId:string){
 if(!notificationEnvelope(notification))return false;
 const p=notification.params;
 return notification.method==='configWarning'
  ? exactKeys(p,['summary','details'])&&p.summary===multiAgentDeprecation&&p.details===null
  : exactKeys(p,['threadId','message'])&&p.threadId===threadId&&p.message===multiAgentDeprecation;
}
/** An unfinished answer can occupy the end of the capture, with only its own text deltas following it. */
function trailingPartialFinal(received:Row[],binding:Row){
 const index=received.findIndex(m=>m.method==='item/started'&&m.params?.item?.type==='agentMessage'&&m.params.item.phase==='final_answer');
 if(index<0)return null;
 const start=received[index]!,p=start.params,item=p.item,threadId=binding.threadId,turnId=binding.turnIds[0];
 if(!notificationEnvelope(start)||!exactKeys(p,['threadId','turnId','item','startedAtMs'])||p.threadId!==threadId||p.turnId!==turnId||
    !exactKeys(item,['id','type','phase','text','delivery','questions','moderation','memoryCitation','startedAtMs','completedAtMs'])||
    typeof item.id!=='string'||!/^[^\x00-\x1f]{1,256}$/.test(item.id)||item.text!==''||item.delivery!==null||item.questions!==null||
    item.moderation!==null||item.memoryCitation!==null||item.completedAtMs!==null||
    !Number.isSafeInteger(p.startedAtMs)||p.startedAtMs<0||item.startedAtMs!==p.startedAtMs)fail('unknown_event');
 const deltas=received.slice(index+1);
 for(const delta of deltas){
  const q=delta.params;
  if(delta.method!=='item/agentMessage/delta'||!notificationEnvelope(delta)||!exactKeys(q,['threadId','turnId','itemId','delta'])||
     q.threadId!==threadId||q.turnId!==turnId||q.itemId!==item.id||typeof q.delta!=='string')fail('pending_event');
 }
 return {index,evidence:{itemId:item.id,deltaCount:deltas.length}};
}
async function digests(directory:string,verifiedSupplement=false){const files:Record<string,string>={};let total=0;const walk=async(d:string)=>{for(const e of await readdir(d,{withFileTypes:true})){const path=join(d,e.name);if(e.isSymbolicLink())fail('unsafe_original');if(e.isDirectory()){if(d===directory&&(e.name==='failure-close'||verifiedSupplement&&e.name==='supplement-recovery'))continue;await walk(path);}else{const b=await regular(path,implementationFileBytes(path,32*1024*1024));if((total+=b.length)>128*1024*1024+implementationOutputBytes)fail('evidence_limit');files[path]=hash(b);}}};await walk(directory);return files;}
async function childrenEnded(directory:string,dataDirectories:ReadonlySet<string>){
 if(await exists(join(directory,'launch.json'))){if(!await exists(join(directory,'process.json'))||processState((await json(join(directory,'process.json'))).pid)!=='ended')fail('child_active_or_unknown');}
 for(const e of await readdir(directory,{withFileTypes:true})){if(e.isSymbolicLink())fail('unsafe_original');const path=join(directory,e.name);if(e.isDirectory()&&e.name!=='failure-close'&&!dataDirectories.has(path))await childrenEnded(path,dataDirectories);}
}
const testName=(callId:string)=>'tool-'+callId;
function testDataDirectories(root:string,tests:TestResult[],generatedDirectories:string[]){
 return new Set(tests.flatMap(({callId})=>['work','candidate-checkout','output',...generatedDirectories.map((_,i)=>'generated-'+i)]
  .map(name=>join(root,testName(callId),name))));
}
function assertTestDirectories(actual:string[]|null,tests:TestResult[]){
 const expected=tests.length?tests.map(({callId})=>testName(callId)).sort():null;
 if(canonical(actual?.sort()??null)!==canonical(expected))fail('test_original_unverified');
}
export function assertRetainedReadonlyTests(record:Row){
 const operation=record.operationRoot,root=join(operation,'tests'),tests:TestResult[]=record.testToolResults??[];
 if(record.testToolCalls!==tests.length)fail('test_original_unverified');
 const present=readdirSync(operation).includes('tests');
 if(present&&(!lstatSync(root).isDirectory()||realpathSync(root)!==root))fail('test_original_unverified');
 assertTestDirectories(present?readdirSync(root):null,tests);
}
async function readOriginalTest(directory:string,plan:Row,lease:Lease,treeSha256:string,call:Row){
 try{
  const {result,tested,controllerPid}=await readFailedValidationTests(directory,plan,false);
  const intent=await json(join(directory,'test-intent.json')),input=await json(join(directory,'input.json'));
  if(result.kind!=='registered-project-tests-v1'||!result.tools.length||result.exit.signal!==null||controllerPid!==lease.controllerPid||
     treeHash(tested)!==treeSha256||result.sourceInput.executionView!=='project_candidate_checkout'||
     result.sourceInput.matchesSourceHeadTree!==true||result.T!==result.sourceInput.sourceHeadTree||
     canonical(intent.generatedDirectories)!==canonical(plan.project.generatedDirectories)||
     hash(canonical(await json(join(directory,'input-state.json'))))!==input.preFingerprint||
     canonical(JSON.parse(call.response.contentItems[0].text))!==canonical(projectModelTestResult(result)))fail('test_original_unverified');
  const names=await readdir(directory,{withFileTypes:true});
  const toolNames=result.tools.map((_:Row,i:number)=>'tool-'+i),setup=names.filter(e=>e.isDirectory()&&/^git-setup-\d+$/.test(e.name));
  const expected=['work','candidate-checkout','runtime','output',...toolNames,
   ...plan.project.generatedDirectories.map((_:string,i:number)=>'generated-'+i),...setup.map((_,i)=>'git-setup-'+i)];
  if(setup.length<5||canonical(names.filter(e=>e.isDirectory()).map(e=>e.name).sort())!==canonical(expected.sort()))fail('test_original_unverified');
  const dirs=['runtime/probe',...toolNames];
  const clients:number[]=[];
  for(const dir of dirs){
   const r=await json(join(directory,dir,'execution.json'));
   if(r.directory!==join(directory,dir)||r.controllerPid!==controllerPid)fail('test_original_unverified');
   clients.push(r.clientPid);
  }
  const exportedPaths:string[]=[];
  for(const {name} of setup){
   const dir=join(directory,name),launch=await json(join(dir,'launch.json')),exit=await json(join(dir,'exit.json'));
   if(launch.command!=='/usr/bin/git'||launch.cwd!==join(directory,'work')||launch.status!=='launch_registered'||exit.code!==0||exit.signal!==null)fail('test_original_unverified');
   const args=launch.args.slice(6);
   if(args[0]==='checkout-index')exportedPaths.push(...args.slice(args.indexOf('--')+1));
   await regular(join(dir,'stdout.txt'),2*1024*1024);await regular(join(dir,'stderr.txt'),2*1024*1024);
   clients.push((await json(join(dir,'process.json'))).pid);
  }
  if(canonical(exportedPaths.sort())!==canonical(Object.keys(tested).sort()))fail('test_original_unverified');
  return {summary:{callId:call.request.callId,passed:result.passed,exitCode:result.exit.code,toolsRequested:result.tools.length},clients};
 }catch{return fail('test_original_unverified');}
}
function rawPromises(value:any,indexSha256:string){
 if(!value||typeof value!=='object')return;
 for(const [key,v] of Object.entries(value)){if(/index.*(?:sha256|hash)|(?:sha256|hash).*index/i.test(key)&&typeof v==='string'&&v!==indexSha256)fail('immutable_index_changed');if(/index(?:Raw|Base64)$/i.test(key)&&typeof v==='string'&&hash(Buffer.from(v,'base64'))!==indexSha256)fail('immutable_index_changed');if(v&&typeof v==='object')rawPromises(v,indexSha256);}
}
/** The raw index is a sample of this observation, not an invented old promise. */
export async function observeReadonlyWorkspace(plan:Row,initial:Tree,operation:string){
 const workspace=plan.workspace,index=hash(await regular(join(workspace,'.git/index'),8*1024*1024));
 if(await exists(join(workspace,'.git/index.lock'))||await gitReadOnly(workspace,['rev-parse','HEAD'])!==plan.candidate.H||treeHash(await tree(workspace,true))!==treeHash(initial))fail('workspace_changed');
 const project=plan.project.projectFiles===true,material=[...plan.project.materialPaths,...plan.project.protectedPaths];
 await checkRepairIndex(workspace,operation,project?[]:plan.project.materialPaths,initial,project?undefined:{materialView:'selected_files',materialPaths:material},true);
 const stage=await gitReadOnly(workspace,['ls-files','--stage','-z']);
 const paths=(await gitReadOnly(workspace,['ls-tree','-r','--name-only','-z',plan.candidate.H])).split('\0').filter(Boolean);
 const selected=new Set<string>(project?paths:material),flags:Record<string,string>={};
 for(const flag of ['-t','-v','-f']){const raw=await gitReadOnly(workspace,['ls-files',flag,'-z']),seen=new Set<string>();for(const row of raw.split('\0').filter(Boolean)){const m=/^([HS]) ([A-Za-z0-9_.\/-]+)$/.exec(row);if(!m||seen.has(m[2]!)||m[1]!== (selected.has(m[2]!)?'H':'S'))fail('index_flags_changed');seen.add(m![2]!);}if(seen.size!==paths.length||paths.some(p=>!seen.has(p)))fail('index_flags_changed');flags[flag]=hash(raw);}
 const sparsePath=join(workspace,'.git/info/sparse-checkout');
 if(project){
  if(await exists(sparsePath)||paths.length!==Object.keys(initial).length)fail('workspace_changed');
  // Git status can trust cached stat data. Compare every original working
  // byte and executable bit directly to the index already matched to H0.
  for(const row of stage.split('\0').filter(Boolean)){
   const entry=/^(100644|100755) ([a-f0-9]{40}) 0\t(.+)$/.exec(row),file=entry&&Object.hasOwn(initial,entry[3]!)?initial[entry[3]!]:undefined;
   if(!entry||!file||Boolean(file.executable!&0o100)!==(entry[1]==='100755'))fail('workspace_changed');
   const b=await regular(join(workspace,entry![3]!),512*1024);
   if(hash(b)!==file!.sha256||createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex')!==entry![2])fail('workspace_changed');
  }
 }else{
  for(const [key,value] of [['core.sparseCheckout','true'],['core.sparseCheckoutCone','false'],['index.sparse','false']])if(await gitReadOnly(workspace,['config','--local','--get',key!])!==value)fail('index_flags_changed');
  if((await regular(sparsePath)).toString()!==[...selected].sort().map(p=>'/'+p).join('\n')+'\n')fail('index_flags_changed');
  if(await gitReadOnly(workspace,['status','--porcelain','--untracked-files=all','--ignored'])||await gitReadOnly(workspace,['diff','--no-ext-diff','--no-textconv','HEAD','--'])||await gitReadOnly(workspace,['diff','--no-ext-diff','--no-textconv','--cached','HEAD','--']))fail('workspace_changed');
 }
 if(index!==hash(await regular(join(workspace,'.git/index'),8*1024*1024)))throw new Error('repair_index_changed_during_observation');
 return {indexSha256:index,flags,stageSha256:hash(stage),H:plan.candidate.H,treeSha256:treeHash(initial)};
}
/** The continuation reader has already verified the original and archived bytes. */
async function historicalHandoffs(s:Row,active:Lease,grant:Row){
 const proof=s.firstInputContinuation?.proof;
 if(!proof)return [];
 const op=active.operation,history=join(op,'ownership-history'),archive=join(op,'first-input-history');
 const retired=await exists(archive)?await readdir(archive):[];
 const original=proof.lease.generation,generations=[original,...retired];
 if(generations.includes(active.generation)||new Set(generations).size!==generations.length||
    generations.some(name=>!/^[a-f0-9-]{36}$/.test(name)))fail('handoff_changed');
 const expected=generations.flatMap(name=>[name+'-lock.json',name+'-released.json']).sort();
 if(canonical((await readdir(history)).sort())!==canonical(expected))fail('handoff_changed');
 const handoffs:string[]=[];
 for(const name of generations){
  const previous=await json(join(history,name+'-lock.json')),release=await json(join(history,name+'-released.json'));
  const first=name===original,outcome=first?(proof.dispatchIntentSha256?'verified_unstarted_dispatch':'verified_unstarted_metadata'):'verified_unstarted_replacement';
  if(previous.operation!==op||previous.status!=='held'||previous.generation!==name||!Number.isSafeInteger(previous.controllerPid)||previous.controllerPid<2||
     first&&canonical(previous)!==canonical(proof.lease)||canonical(release.lease)!==canonical(previous)||
     release.outcome!==outcome||!Number.isFinite(Date.parse(release.at)))fail('handoff_changed');
  const file='handoff-'+name+'-1.json',bound=(first?proof.files:s.firstInputRetired)?.['operation/'+file];
  if(bound===undefined)continue;
  const bytes=await regular(join(op,file)),handoff=JSON.parse(bytes.toString());
  if(hash(bytes)!==bound||canonical(handoff.lease)!==canonical(previous)||canonical(handoff.grant)!==canonical(grant)||
     handoff.verifiedTreeSha256!==grant.treeSha256||handoff.from!=='trusted-preparer'||
     handoff.sessionContinuity!=='new_implementer_context'||handoff.backgroundCommands!=='none-active-in-managed-workspace')fail('handoff_changed');
  handoffs.push(file);
 }
 return handoffs;
}
/** Strict initial-turn timeout reader. It never accepts a missing model final. */
export function readEndedReadonlyImplementationFailure(s:Row,options:EvidenceCheck){
 return readEndedFailure(s,options,false);
}
export function readEndedProjectEditRejection(s:Row,options:EvidenceCheck){
 return readEndedFailure(s,options,true);
}
async function readEndedFailure(s:Row,options:EvidenceCheck,rejectedEdit:boolean):Promise<EndedHostFailureProof>{
 const fixed=s.plan,request=fixed?.request.workspaceRequest,project=request?.projectFiles===true;
 if(!fixed||fixed.request.continuation||s.validationCorrection||s.validationFailure||!s.operation||
    (project?request.materialView!==undefined||request.allowedPaths.length:request.materialView!=='selected_files'))fail('initial_required');
 const indexBefore=hash(await regular(join(fixed.workspace,'.git/index'),8*1024*1024));
 try{
 const earlyLease=await json(join(fixed.workspace,'.git/tongxu-writer.json'));
 if(earlyLease.operation!==fixed.operationRoot||earlyLease.status!=='held'||!/^[a-f0-9-]{36}$/.test(earlyLease.generation)||
    processState(earlyLease.controllerPid)!=='ended'&&!(options.controllerReturned&&earlyLease.controllerPid===process.pid))fail('controller_active_or_unknown');
 const originalHandoff=await json(join(fixed.operationRoot,'handoff-'+earlyLease.generation+'-1.json'));if(canonical(originalHandoff.lease)!==canonical(earlyLease))fail('original_changed');
 const nativeHint=s.firstInputContinuation?.nativeDirectory??join(fixed.operationRoot,'implementer');if(!await exists(join(nativeHint,'process.json'))||processState((await json(join(nativeHint,'process.json'))).pid)!=='ended')fail('child_active_or_unknown');
 const before=await digests(fixed.operationRoot),baseline=project?null:await readFirstSendBaseline(fixed);
 const {plan,manifest,initial}=baseline??await readFirstSendMaterial(fixed),op=fixed.operationRoot;
 if(project){
  if((await readdir(request.executionRoot)).some(n=>n.startsWith('preflight-tests-')))fail('unexpected_project_baseline');
  await projectTestPlan(plan.project!);
 }
 const executionRoot=request.executionRoot,preparation=await json(join(executionRoot,'preparation-intent.json')),requestBytes=await regular(join(executionRoot,'request.json')),configBytes=await regular(join(executionRoot,'config.json'));if(preparation.requestSha256!==hash(requestBytes)||preparation.configSha256!==hash(configBytes)||canonical(JSON.parse(requestBytes.toString()))!==canonical(request))fail('original_changed');const grant=await json(plan.grant),managed=await json(join(plan.workspace,'.git/tongxu-managed.json')),lease=await json(join(plan.workspace,'.git/tongxu-writer.json')) as Lease;
 if(canonical(earlyLease)!==canonical(lease)||grant.H!==plan.candidate.H||grant.treeSha256!==treeHash(initial)||canonical(grant.allowedPaths)!==canonical(request.allowedPaths)||lease.operation!==op||lease.status!=='held'||baseline&&lease.controllerPid!==baseline.controllerPid||processState(lease.controllerPid)!=='ended'&&!(options.controllerReturned&&lease.controllerPid===process.pid))fail('controller_active_or_unknown');
 if(project&&(!fixed.request.workflowPrompt||plan.project?.materialView!==undefined||canonical(plan.project?.protectedPaths)!==canonical(request.protectedPaths)||canonical(grant.projectFiles)!==canonical({protectedPaths:request.protectedPaths})))fail('profile_changed');
 if(managed.kind!=='owned-project-workspace'||managed.initialH!==grant.H||managed.initialTreeSha256!==grant.treeSha256||managed.executionRoot!==fixed.request.workspaceRequest.executionRoot||managed.requestSha256!==hash(canonical(fixed.request.workspaceRequest)))fail('original_changed');
 const native=await implementationCaptureDirectory({...s,result:s.firstInputContinuation?{firstInputContinuation:s.firstInputContinuation}:null}),binding=await json(join(native,'binding.json')),exit=await json(join(native,'exit.json')),proc=await json(join(native,'process.json')),boundary=await json(join(native,'native-boundary-failure.json')),thread=await json(join(native,'thread.json')),inputs=await json(join(native,'inputs.json')),identity=await json(join(native,'executable.json')),launch=await json(join(native,'launch.json')),configuration=await json(join(native,'effective-config.json')),pairs=await json(join(native,'reconciled-tools.json')),contract=await json(join(native,'expected-requests.json'));
 const rejectedRead=project&&boundary.reason===rejectedReadReason;
 if(rejectedRead&&s.reason!==rejectedReadReason&&s.result?.failureKind!=='ended_project_read_rejection')fail('capture_mismatch');
 if(rejectedEdit&&(!project||boundary.reason!==rejectedEditReason||s.reason!==rejectedEditReason||
    s.firstInputContinuation||manifest.writeHandoffVersion!==1||manifest.editProfile!=='literal-edits-v1'||
    !grant.allowRepair||grant.profile!=='project-v1'||grant.treeSha256!==treeHash(initial)))fail('forbidden_effect');
 const failedCallback=rejectedRead||rejectedEdit;
 if(failedCallback)await checkRejectedCapture(native,boundary.reason);else await checkCapture(native);
 checkConfig(configuration.config,true);
 if(await exists(join(native,'completed.json'))||(!failedCallback&&boundary.reason!=='executor_wait_timeout')||boundary.stage!=='turn_rejected'||exit.code!==0||exit.signal!==null||processState(proc.pid)!=='ended'||binding.role!=='implementer'||binding.run!==op||binding.workspace!==join(native,'workspace')||binding.scopeSource!==plan.scopeSource||binding.arrangementSource!=='Explicit Issue implementation; one new bounded implementer context; no finding or native resume'||binding.sourceKind!==(plan.executionKind??'native_capture')||binding.turnIds.length!==1||canonical(boundary.turnIds)!==canonical(binding.turnIds)||canonical(binding.candidate)!==canonical(plan.candidate)||binding.inputManifestSha256!==manifest.inputManifestSha256)fail('capture_mismatch');
 if(inputs.length!==1||canonical(inputs[0].subjectCandidate)!==canonical(plan.candidate)||canonical(inputs[0].schema)!==canonical(implementationOutputSchema(plan.candidate.H))||binding.promptSha256!==hash(JSON.stringify({system:manifest.prompt.system,inputs})))fail('input_changed');
 if(project&&inputs[0].input!==implementationFirstInput(fixed.request,plan,initial,null,JSON.parse(inputs[0].input).validationDefinition,manifest.writeHandoffVersion))fail('input_changed');
 const failurePath=s.firstInputContinuation?join(op,'first-input/failure.json'):join(op,'failure.json');if((await json(failurePath)).reason!==boundary.reason||(await readdir(join(op,'attempt-1'))).length)fail('forbidden_effect');
 const retainedHandoffs=await historicalHandoffs(s,lease,grant);
 const names=await readdir(op),handoffName='handoff-'+lease.generation+'-1.json',allowed=new Set(['attempt-1','calls','failure.json','implementer','initial-tree.json','input-manifest.json',handoffName,...retainedHandoffs,...(project?['tests']:[]),...(s.firstInputContinuation?['first-input','ownership-history',...(project?['first-input-history']:[])]:[]),...(isHostReadonlyFailure(s.result?.failureKind)?['failure-close']:[])]);
 if(names.some(n=>!allowed.has(n))||!names.includes(handoffName))fail('forbidden_effect');const handoff=await json(join(op,handoffName));if(handoff.to!==binding.sessionId||handoff.sessionContinuity!=='new_implementer_context'||canonical(handoff.grant)!==canonical(grant)||canonical(handoff.lease)!==canonical(lease)||handoff.verifiedTreeSha256!==treeHash(initial)||handoff.backgroundCommands!=='none-active-in-managed-workspace')fail('handoff_changed');
 const sent=frames(await regular(join(native,'stdin.ndjson'),16*1024*1024)),received=frames(await regular(join(native,'stdout.ndjson'),implementationOutputBytes));if(canonical(failedCallback?sent.slice(0,contract.length):sent)!==canonical(contract)||rejectedRead&&contract.some((f:Row)=>!f.method)||
    rejectedEdit&&(sent.length!==contract.length+1||contract.filter((f:Row)=>!f.method).length!==pairs.length))fail('wire_changed');
 const requests=sent.filter(x=>x.method&&Object.hasOwn(x,'id')),server=received.filter(x=>x.method&&Object.hasOwn(x,'id')),reply=(request:Row)=>{const r=received.filter(x=>!x.method&&x.id===request?.id);if(r.length!==1||r[0].error||!Object.hasOwn(r[0],'result'))fail('reply_unknown');return r[0].result;};
 if(new Set(requests.map(x=>x.id)).size!==requests.length||received.some(x=>!x.method&&(!requests.some(r=>r.id===x.id)||Object.hasOwn(x,'error'))))fail('reply_unknown');requests.forEach(reply);checkMetadataModelRequests(sent);
 const selected=implementationChoice(fixed.request,plan,manifest),model=selected?modelChoice(selected):undefined,methods=['initialize','initialized','account/read','config/read','account/rateLimits/read',...(model?requests.filter(x=>x.method==='model/list').map(()=> 'model/list'):[]),'thread/start','account/rateLimits/read','turn/start'];
 if(canonical(sent.filter(x=>x.method).map(x=>x.method))!==canonical(methods))fail('wire_changed');const start=requests.find(x=>x.method==='thread/start')!,turn=requests.find(x=>x.method==='turn/start')!,cwd=binding.workspace;
 if(canonical(start.params)!==canonical({...codexThreadChoice(model),cwd,ephemeral:true,approvalPolicy:'never',sandbox:'read-only',baseInstructions:manifest.prompt.system,developerInstructions:boundedRoleDeveloperInstructions,dynamicTools:implementationTools(fixed.request,plan,manifest),environments:[],selectedCapabilityRoots:[],runtimeWorkspaceRoots:[cwd]})||canonical(reply(start))!==canonical(thread)||thread.thread?.id!==binding.threadId||thread.thread?.sessionId!==binding.sessionId||thread.thread?.cwd!==cwd||thread.thread?.cliVersion!==resultCliVersion(binding)||thread.thread.parentThreadId!=null||thread.thread.forkedFromId!=null||thread.cwd!==cwd||thread.approvalPolicy!=='never'||thread.sandbox?.type!=='readOnly'||thread.sandbox.networkAccess!==false||thread.modelProvider!=='openai')fail('profile_changed');
 if(canonical(turn.params)!==canonical({threadId:binding.threadId,input:[{type:'text',text:inputs[0].input}],approvalPolicy:'never',sandboxPolicy:{type:'readOnly',networkAccess:false},...codexTurnChoice(model),outputSchema:implementationOutputSchema(plan.candidate.H)})||reply(turn).turn?.id!==binding.turnIds[0]||reply(requests.find(x=>x.method==='account/read')!).account?.type!=='chatgpt'||canonical(reply(requests.find(x=>x.method==='config/read')!))!==canonical(configuration)||requests.filter(x=>x.method==='account/rateLimits/read').some(x=>reply(x).ordinaryUsageAllowed!==true))fail('profile_changed');
 for(const path of thread.instructionSources??[]){const ref=plan.allowedInstructionSources.find((x:Row)=>x.path===path);if(!ref||hash(await regular(path))!==ref.sha256)fail('profile_changed');}
 const args=disabledFeatures.flatMap(n=>['-c',`features.${n}=${n==='code_mode_host'}`]);for(const n of plan.disabledMcpServers)args.push('-c',`mcp_servers.${n}.enabled=false`);args.push('-c','web_search="disabled"','-c','project_doc_max_bytes=0','-c','model_provider="openai"','-c','service_tier="default"','app-server','--listen','stdio://');
 if(!capturedExternalExecutable(identity.externalSelection,plan.codexExecutable)||identity.externalSelection.sha256!==identity.sha256||launch.command!==identity.path||identity.path!==plan.codexExecutable||launch.cwd!==cwd||canonical(launch.args)!==canonical(args)||canonical(launch.executableSelection)!==canonical(identity.externalSelection))fail('profile_changed');await verifyImplementationModel(fixed.request,plan,manifest,native);
 const notifications=new Set(['account/rateLimits/updated','account/updated','item/agentMessage/delta','item/completed','item/started','remoteControl/status/changed','thread/started','thread/status/changed','thread/tokenUsage/updated','turn/moderationMetadata','turn/started']),items=new Map<string,{start?:Row;end?:Row}>();
 const partial=trailingPartialFinal(received,binding),prefix=partial?received.slice(0,partial.index):received;
 for(const m of prefix.filter(x=>x.method&&!Object.hasOwn(x,'id'))){
  if(m.method==='configWarning'||m.method==='warning'){
   if(!knownDeprecationNotice(m,binding.threadId))fail('unknown_event');
   continue;
  }
  if(!notifications.has(m.method))fail('unknown_event');const p=m.params;if(!p||!['account/rateLimits/updated','account/updated','remoteControl/status/changed','thread/started'].includes(m.method)&&p.threadId!==binding.threadId||['item/started','item/completed','item/agentMessage/delta','thread/tokenUsage/updated','turn/moderationMetadata'].includes(m.method)&&p.turnId!==binding.turnIds[0]||p.threadId!==undefined&&p.threadId!==binding.threadId||p.turnId!==undefined&&p.turnId!==binding.turnIds[0])fail('unknown_event');
  if(m.method==='thread/started'&&canonical(p.thread)!==canonical(thread.thread)||m.method==='turn/started'&&(p.threadId!==binding.threadId||p.turn?.id!==binding.turnIds[0]||p.turn?.status!=='inProgress'||p.turn.error!=null)||m.method==='thread/status/changed'&&(!['idle','active'].includes(p.status?.type)||(p.status.activeFlags??[]).length)||m.method==='remoteControl/status/changed'&&(p.status!=='disabled'||p.environmentId!==null)||m.method==='account/updated'&&p.authMode!=='chatgpt')fail('unknown_event');
  if(m.method==='item/agentMessage/delta'&&(typeof p.delta!=='string'||typeof p.itemId!=='string')||m.method==='thread/tokenUsage/updated'&&(!p.tokenUsage||typeof p.tokenUsage!=='object')||m.method==='turn/moderationMetadata'&&(!p.metadata||typeof p.metadata!=='object'))fail('unknown_event');
  if(m.method==='item/started'||m.method==='item/completed'){const item=p.item;if(!item||typeof item.id!=='string'||!['userMessage','reasoning','agentMessage','dynamicToolCall'].includes(item.type)||item.questions!=null||item.type==='agentMessage'&&item.phase!=='commentary')fail('unknown_event');const value=items.get(item.id)??{},part=m.method==='item/started'?'start':'end';if(value[part])fail('unknown_event');value[part]=m;items.set(item.id,value);}
 }
 if(prefix.filter(x=>x.method==='thread/started').length!==1||prefix.filter(x=>x.method==='turn/started').length!==1)fail('unknown_event');
 if(partial&&(failedCallback||items.has(partial.evidence.itemId)))fail('unknown_event');
 for(const m of prefix.filter(x=>x.method==='item/agentMessage/delta')){const item=items.get(m.params.itemId);if(!item||!['reasoning','agentMessage'].includes(item.start?.params.item.type))fail('unknown_event');}
 for(const item of items.values())if(!item.start||!item.end||item.start.params.item.type!==item.end.params.item.type)fail('pending_event');
 if(!server.length||server.length>30||(rejectedRead?pairs.length!==0:server.length!==pairs.length+(rejectedEdit?1:0))||new Set(server.map(x=>canonical(x.id))).size!==server.length)fail('reply_unknown');const callNames=await readdir(join(op,'calls'));if(callNames.length!==pairs.length||callNames.some(n=>!n.endsWith('.json')))fail('reply_unknown');const calls=await Promise.all(callNames.map(n=>json(join(op,'calls',n))));
 const initialHash=treeHash(initial),testRoot=join(op,'tests'),testToolResults:TestResult[]=[],testClients:number[]=[];
 const rejectedReplacement=rejectedEdit?checkRejectedProjectEdit(server,sent,items,initial,binding,grant.projectFiles,callNames):null;
 const reconciled=rejectedEdit?server.slice(0,-1):server;
 let missingReads=0;
 if(rejectedRead)checkRejectedProjectReads(server,sent,items,initial,binding);
 else for(const request of reconciled){
  const p=request.params,isTest=project&&p?.tool==='tongxu_run_tests';
  if(request.method!=='item/tool/call'||p?.namespace!=null||p?.threadId!==binding.threadId||p?.turnId!==binding.turnIds[0])fail('forbidden_effect');
  if(isTest){
   if(typeof p.callId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(p.callId)||canonical(p.arguments)!=='{}'||testToolResults.some(t=>t.callId===p.callId))fail('test_original_unverified');
  }else if(p.tool!=='tongxu_read_file'||(project
    ? !projectFilePath(p.arguments?.path)||Object.keys(p.arguments).join()!=='path'
    : !Object.hasOwn(initial,p.arguments?.path)))fail('forbidden_effect');
  const missing=project&&!isTest&&!Object.hasOwn(initial,p.arguments.path);
  const matches=pairs.filter((x:Row)=>canonical(x.request)===canonical(request)),responses=sent.filter(x=>!x.method&&x.id===request.id),call=calls.filter(x=>x.request?.callId===p.callId),item=items.get(p.callId);
  if(matches.length!==1||responses.length!==1||call.length!==1||canonical(responses[0])!==canonical(matches[0].response)||canonical(call[0].response)!==canonical(matches[0].response.result)||call[0].request.tool!==p.tool||canonical(call[0].request.arguments)!==canonical(p.arguments)||call[0].afterTreeSha256!==initialHash||call[0].response?.success!==!missing||Object.keys(call[0]).sort().join()!=='afterTreeSha256,request,response'||!item?.start||!item.end||item.start.params.item.type!=='dynamicToolCall'||item.end.params.item.type!=='dynamicToolCall'||canonical(item.start.params.item.arguments)!==canonical(p.arguments)||canonical(item.end.params.item.arguments)!==canonical(p.arguments)||item.start.params.item.namespace!=null||item.end.params.item.namespace!=null||item.start.params.item.status!=='inProgress'||item.start.params.item.tool!==p.tool||item.end.params.item.tool!==p.tool||!(item.end.params.item.status==='completed'||missing&&item.end.params.item.status==='failed')||item.end.params.item.success!==!missing||canonical(item.end.params.item.contentItems)!==canonical(call[0].response.contentItems))fail('reply_unknown');
  if(isTest){
   const {summary,clients}=await readOriginalTest(join(testRoot,testName(p.callId)),plan,lease,initialHash,call[0]);
   testToolResults.push(summary);testClients.push(...clients);
  }else if(missing){
   const expected={success:false,contentItems:[{type:'inputText',text:JSON.stringify(missingProjectFile(p.arguments.path))}]};
   if(canonical(call[0].response)!==canonical(expected))fail('original_changed');
   missingReads++;
  }else{
   const actual=JSON.parse(call[0].response.contentItems[0]?.text??'null');if(canonical(actual)!==canonical(initial[p.arguments.path]))fail('original_changed');
  }
 }
 if(project)assertTestDirectories(names.includes('tests')?await readdir(testRoot):null,testToolResults);
 if(sent.some(x=>!x.method&&!server.some(s=>s.id===x.id))||[...items.values()].filter(x=>x.start?.params.item.type==='dynamicToolCall').length!==server.length)fail('reply_unknown');
 // The transport reaches the tool gate once. The sticky callback failure rejects later queued requests before that gate.
 const admitted=rejectedRead?server.slice(0,1):server;
 const transports=await json(join(native,'native-tool-transports.json'));if(transports.length!==admitted.length)fail('transport_unknown');
 if(rejectedRead&&(transports[0]?.callId!==server[0].params.callId||transports[0].threadId!==binding.threadId||transports[0].turnId!==binding.turnIds[0]))fail('transport_unknown');
 for(const request of admitted){const t=transports.filter((x:Row)=>x.requestSha256===hash(JSON.stringify(request))),start=items.get(request.params.callId)?.start;if(t.length!==1||!start||t[0].startSha256!==hash(JSON.stringify(start))||(rejectedEdit&&(t[0].callId!==request.params.callId||t[0].threadId!==binding.threadId||t[0].turnId!==binding.turnIds[0]))||t[0].appServerPid!==proc.pid||t[0].appServerExecutableSha256!==identity.sha256||t[0].transport!=='owned-app-server-dynamic-rpc'||!Array.isArray(t[0].observedHelperPids))fail('transport_unknown');for(const pid of t[0].observedHelperPids)if((await json(join(native,'tool-host-'+pid,'process.json'))).pid!==pid||processState(pid)!=='ended')fail('child_active_or_unknown');}
 const editInventory=rejectedEdit?{helpers:[...new Set<number>(transports.flatMap((t:Row)=>t.observedHelperPids))].sort((a,b)=>a-b),modelSelection:!!model}:null;
 if(editInventory)assertRejectedEditInventory(op,editInventory.helpers,editInventory.modelSelection);
 if(testClients.some(pid=>processState(pid)!=='ended'))fail('child_active_or_unknown');
 await childrenEnded(op,testDataDirectories(testRoot,testToolResults,plan.project!.generatedDirectories));const parsed=parseCodexResult(await regular(join(native,'stdout.ndjson'),implementationOutputBytes),binding,pairs);const expectedGaps=failedCallback?['native_server_request_requires_reconciliation']:[];if(parsed.status!=='unknown'||canonical(parsed.gaps)!==canonical(expectedGaps)||parsed.waiting.length||parsed.turns.length!==1||parsed.turns[0]?.terminal||parsed.turns[0]?.final)fail('unknown_event');
 const observation=await observeReadonlyWorkspace(plan,initial,op);if(observation.indexSha256!==indexBefore)throw new Error('repair_index_changed_during_observation');rawPromises([grant,fixed.request,plan,manifest,managed],indexBefore);
 const files={...before,[join(executionRoot,'request.json')]:hash(requestBytes),[join(executionRoot,'config.json')]:hash(configBytes),[join(executionRoot,'preparation-intent.json')]:hash(await regular(join(executionRoot,'preparation-intent.json'))),[fixed.path]:hash(await regular(fixed.path)),[plan.grant]:hash(await regular(plan.grant)),[plan.project!.testPlan]:hash(await regular(plan.project!.testPlan)),[join(plan.workspace,'.git/tongxu-managed.json')]:hash(await regular(join(plan.workspace,'.git/tongxu-managed.json'))),[join(plan.workspace,'.git/config')]:hash(await regular(join(plan.workspace,'.git/config'))),...(baseline?{[join(plan.workspace,'.git/info/sparse-checkout')]:hash(await regular(join(plan.workspace,'.git/info/sparse-checkout'))),[join(baseline.directory,'result.json')]:hash(await regular(join(baseline.directory,'result.json')))}:{})};
 if(canonical(before)!==canonical(await digests(op)))fail('original_changed');if(indexBefore!==hash(await regular(join(plan.workspace,'.git/index'),8*1024*1024)))throw new Error('repair_index_changed_during_observation');
 const failureKind:ReadonlyFailureKind|typeof rejectedEditKind=rejectedEdit?rejectedEditKind:rejectedRead?'ended_project_read_rejection':'ended_readonly_timeout';
 const record={schemaVersion:1,failureKind,operationRoot:op,operation:s.operation,requestSha256:s.requestSha256,planSha256:fixed.sha256,H0:plan.candidate.H,initialTreeSha256:initialHash,inputManifestSha256:manifest.inputManifestSha256,nativeDirectory:native,sessionId:binding.sessionId,readToolCalls:rejectedRead?0:reconciled.length-testToolResults.length-missingReads,...(missingReads?{unavailableReadToolCalls:missingReads}:{}),...(rejectedRead?{rejectedReadToolCalls:server.length}:{}),...(rejectedReplacement?{rejectedReplacement,editInventory,registeredWrites:0,appliedWrites:0}:{}),writeToolCalls:rejectedReplacement?1:0,testToolCalls:testToolResults.length,...(testToolResults.length?{testToolResults}:{}),...(partial?{partialFinalAnswer:partial.evidence}:{}),baselineDirectory:baseline?.directory??null,...(project?{projectFiles:true}:{}),lease,files};
 const observed={...observation,checkId:options.checkId,generation:options.generation};if(options.retained&&canonical(options.retained.record)!==canonical(record))fail('original_changed');if(options.retained&&(options.retained.observation.generation!==options.generation||options.retained.observation.indexSha256!==indexBefore))fail('observation_changed');
 const proof={record,observation:options.retained?.observation??observed,proofSha256:'',plan,initial,current:initial,lease,testClients};proof.proofSha256=hash(canonical({record:proof.record,observation:proof.observation}));immutable(proof);issued.set(proof,proof.proofSha256);return proof;
 }catch(error){const e=error as Error&{indexObservation?:Row};if(['repair_index_changed_during_observation','implementation_readonly_observation_changed'].includes(e.message)){let after:string|null=null;try{after=hash(await regular(join(fixed.workspace,'.git/index'),8*1024*1024));}catch{}e.indexObservation={before:indexBefore,after};}throw error;}
}
// A tool answer can be complete even though the enclosing assistant turn
// was interrupted. Match every call, reply and Docker receipt independently.
// An earlier tested tree is evidence only for itself, never for later edits.
async function interruptedTests(op:string,native:string,plan:Row,lease:Lease,binding:Row,pairs:Row[]){
 const tests:TestResult[]=[],clients:number[]=[],turns=new Set<string>(binding.turnIds);
 for(const pair of pairs){
   const {method,params}=pair.request;
   if(method===codexCommandApprovalMethod)continue; // validated by parseCodexResult
   if(method!=='item/tool/call'||params.tool!=='tongxu_run_tests'||params.namespace!=null||
      params.threadId!==binding.threadId||!turns.has(params.turnId)||canonical(params.arguments)!=='{}'||
      tests.some(t=>t.callId===params.callId)||pair.response?.result?.success!==true)
     fail('test_original_unverified');
   const validation=await readLatestProjectToolValidation(op,native,plan,undefined,{pairs:[pair],turns});
   if(validation.controllerPid!==lease.controllerPid||validation.callId!==params.callId)fail('test_original_unverified');
   const {result}=validation;
   clients.push(...validation.clients);
   tests.push({callId:params.callId,passed:result.passed,exitCode:result.exit.code,toolsRequested:result.tools.length});
 }
 const calls=join(op,'calls'),paths=await exists(calls)?await readdir(calls):[];
 if(canonical(paths.sort())!==canonical(tests.map(t=>t.callId+'.json').sort()))fail('test_original_unverified');
 assertTestDirectories(await exists(join(op,'tests'))?await readdir(join(op,'tests')):null,tests);
 return {tests,clients};
}
function terminalNativeItems(items:Row[],tests:TestResult[],commandEnded:(item:Row)=>boolean){
 const allowed=['userMessage','agentMessage','reasoning','commandExecution','fileChange','dynamicToolCall','contextCompaction'];
 if(new Set(items.map(i=>i.id)).size!==items.length||items.some(i=>typeof i.id!=='string'||!allowed.includes(i.type)||
    i.type==='contextCompaction'&&i.status!=null&&i.status!=='completed'||
    i.type==='agentMessage'&&i.phase==='final_answer'||
    i.type==='fileChange'&&i.status!=='completed'||
    i.type==='dynamicToolCall'&&(i.status!=='completed'||i.success!==true||i.tool!=='tongxu_run_tests'||
      i.namespace!=null||canonical(i.arguments)!=='{}'||!tests.some(t=>t.callId===i.id))||
    i.type==='commandExecution'&&!commandEnded(i)))fail('native_turn_unresolved');
 return items.map(i=>({id:i.id,type:i.type,status:i.status,phase:i.phase,exitCode:i.exitCode})).sort((a,b)=>a.id.localeCompare(b.id));
}

/** Prove the original Codex turn ended with its changes retained. The lookup
 * reads history only, so this cannot consume another model input. */
export async function readEndedNativeImplementationFailure(s:Row,options:EvidenceCheck):Promise<EndedHostFailureProof>{
 const fixed=s.plan,request=fixed?.request,op=fixed?.operationRoot;
 const ordinarySupplement=options.supplementRecovery&&request?.continuation?.amendment&&!request.continuation.endedRepair;
 if(!fixed||!request?.nativeExecution||Boolean(request.continuation)!==Boolean(ordinarySupplement)||s.firstInputContinuation||s.validationFailure||
    (ordinarySupplement?!s.supplementTimedOut:s.reason!=='executor_wait_timeout')||!/^[0-9a-f-]{36}$/.test(options.checkId))fail('native_timeout_original_required');
 const {plan,manifest,initial,grant}=await readFirstSendMaterial(fixed);
 const workspace=plan.workspace,native=join(op,'implementer'),path=join(workspace,'.git','tongxu-writer.json');
 if(!plan.project?.nativeWorkingTree||!grant.projectFiles||!await exists(path))throw new Error('implementation_readonly_native_timeout_original_required');
 const lease=await json(path) as Lease;
 if(lease.operation!==op||lease.status!=='held'||
    processState(lease.controllerPid)!=='ended'&&!(options.controllerReturned&&lease.controllerPid===process.pid))fail('controller_active_or_unknown');
 const managed=await json(join(workspace,'.git','tongxu-managed.json'));
 if(managed.kind!=='owned-project-workspace'||managed.initialH!==grant.H||managed.initialTreeSha256!==grant.treeSha256||
    managed.executionRoot!==request.workspaceRequest.executionRoot||managed.requestSha256!==hash(canonical(request.workspaceRequest)))fail('original_changed');
 const read=(name:string)=>json(join(native,name));
 const [proc,exit,binding,launch,boundary,inputs,pairs,contract]=await Promise.all(
  ['process.json','exit.json','binding.json','launch.json','native-boundary-failure.json','inputs.json','reconciled-tools.json','expected-requests.json'].map(read));
 if(exit.code!==0||exit.signal!==null||!ownedProcessGroupEnded(proc.pid)||await exists(join(native,'completed.json'))||
    boundary.reason!=='executor_wait_timeout'||boundary.stage!=='turn_rejected'||canonical(boundary.turnIds)!==canonical(binding.turnIds)||
    binding.role!=='implementer'||binding.run!==op||binding.workspace!==workspace||binding.inputManifestSha256!==manifest.inputManifestSha256||
    canonical(binding.candidate)!==canonical(plan.candidate)||inputs.length!==1||binding.turnIds.length!==1||!Array.isArray(pairs)||
    binding.promptSha256!==hash(JSON.stringify({system:manifest.prompt.system,inputs})))fail('capture_mismatch');
 const handoff=await json(join(op,'handoff-'+lease.generation+'-1.json')),retained=request.retainedNative;
 if(canonical(handoff)!==canonical({from:'trusted-preparer',to:binding.sessionId,
    sessionContinuity:retained?'resumed_implementer_session':'new_implementer_context',
    grant,lease,verifiedTreeSha256:retained?.treeSha256??treeHash(initial),backgroundCommands:'none-active-in-managed-workspace'}))fail('handoff_changed');
 await checkCapture(native);
 await verifyImplementationModel(request,plan,manifest,native);
 const raw=await regular(join(native,'stdout.ndjson'),implementationOutputBytes),received=frames(raw),
   sent=frames(await regular(join(native,'stdin.ndjson'),16*1024*1024));
 const requests=received.filter(f=>f.method&&Object.hasOwn(f,'id'));
 if(canonical(sent)!==canonical(contract)||canonical(canonicalReplies(sent,raw,pairs,true))!==canonical(contract)||
    requests.some(f=>!['item/tool/call',codexCommandApprovalMethod].includes(f.method))||
    pairs.some((pair:Row)=>!requests.some(f=>canonical(f)===canonical(pair.request)))||
    (await readdir(join(op,'attempt-1'))).length)fail('forbidden_effect');
 const input=sent.find(f=>f.method==='turn/start');
 if(input?.params?.threadId!==binding.threadId||canonical(input.params.input)!==canonical([{type:'text',text:inputs[0].input}])||
    canonical(input.params.outputSchema)!==canonical(inputs[0].schema))fail('input_changed');
 const parsed=parseCodexResult(raw,binding,pairs);
 if(parsed.status!=='unknown'||parsed.gaps.length||parsed.waiting.length||parsed.turns.length!==1||
    parsed.turns[0]?.final||parsed.turns[0]?.terminal)fail('native_turn_unresolved');
 const items=(method:string)=>received.filter(f=>f.method===method&&f.params?.threadId===binding.threadId&&
    f.params?.turnId===binding.turnIds[0]).map(f=>f.params.item);
 const {tests,clients}=await interruptedTests(op,native,plan,lease,binding,pairs);
 const terminal=commandTerminals(binding,sent,received);
 const ended=(item:Row)=>terminal(item,binding.turnIds[0]);
 const completed=terminalNativeItems(items('item/completed'),tests,ended);
 const starts=items('item/started'),byId=new Map(completed.map(item=>[item.id,item.type]));
 if(starts.length!==byId.size||starts.some(item=>byId.get(item.id)!==item.type||!byId.delete(item.id)))
   fail('native_turn_unresolved');
 const history=join(op,'native-timeout-read-'+options.checkId),params={threadId:binding.threadId,includeTurns:true};
 const initialize={clientInfo:{name:'tongxu-native-timeout-readback',version:'1.0.0'},capabilities:{experimentalApi:true}};
 if(!options.retained){
  await newStage(history);
  const reader=new LiveProcess(history,launch.command,launch.args,workspace,process.env,undefined,launch.executableSelection);
  reader.useImplementationOutput();
  try{
   await reader.request('initialize',initialize,12000);
   reader.send({method:'initialized',params:{}});
   await reader.request('thread/read',params,12000);
  }
  finally{await reader.close();}
 }
 await checkCapture(history);
 const lookup=await json(join(history,'launch.json')),lookupPid=(await json(join(history,'process.json'))).pid;
 const reads=frames(await regular(join(history,'stdin.ndjson'),16*1024*1024)),
   replies=frames(await regular(join(history,'stdout.ndjson'),implementationOutputBytes));
 const thread=replies.find(f=>f.id===2&&!f.method)?.result?.thread,turn=thread?.turns?.at(-1);
 if(!ownedProcessGroupEnded(lookupPid)||lookup.cwd!==workspace||lookup.command!==launch.command||
    canonical(lookup.executableSelection)!==canonical(launch.executableSelection)||canonical(lookup.args)!==canonical(launch.args)||
    canonical(reads)!==canonical([{id:1,method:'initialize',params:initialize},{method:'initialized',params:{}},{id:2,method:'thread/read',params}])||
    replies.some(f=>f.method&&Object.hasOwn(f,'id'))||replies.filter(f=>!f.method&&f.id===2).length!==1||
    thread?.id!==binding.threadId||thread.cwd!==workspace||thread.turns.length!==(retained?2:1)||
    turn.id!==binding.turnIds[0]||turn.status!=='interrupted'||canonical(terminalNativeItems(turn.items,tests,ended))!==canonical(completed))
    fail('native_turn_unresolved');
 const indexSha256=hash(await regular(join(workspace,'.git','index'),8*1024*1024));
 const current=await tree(workspace,true,true),changed=changedWorkspacePaths(initial,current,grant);
 await checkRepairIndex(workspace,op,changed,current,undefined,'verify-matching',true);
 const prepared=ordinarySupplement&&options.retained?s.supplementRecovery:undefined;
 if(prepared){
   const setups=checkSupplementSetups(prepared.ref,prepared.setupDigests??[]);
   for(const path of setups.prior)await verifyImplementationModel(request,plan,manifest,path,true,prepared.ref);
 }
 const files=await digests(op,!!prepared);
 for(const path of [fixed.path,plan.grant,plan.project.testPlan,join(workspace,'.git','tongxu-managed.json'),join(workspace,'.git','config')])
  files[path]=hash(await regular(path,implementationFileBytes(path,32*1024*1024)));
 const record={schemaVersion:1,failureKind:endedNativeTimeout,operationRoot:op,operation:s.operation,
  requestSha256:s.requestSha256,planSha256:fixed.sha256,H0:grant.H,initialTreeSha256:treeHash(initial),
  treeSha256:treeHash(current),changed,nativeDirectory:native,history,sessionId:binding.sessionId,
  nativeProcessPid:proc.pid,historyProcessPid:lookupPid,lease,files,
  ...(tests.length?{testToolCalls:tests.length,testToolResults:tests}:{})};
 const observation={checkId:options.checkId,generation:options.generation,indexSha256};
 if(options.retained&&(canonical(options.retained.record)!==canonical(record)||canonical(options.retained.observation)!==canonical(observation)))
  fail('original_changed');
 const proof={record,observation,plan,initial,current,lease,testClients:clients,proofSha256:hash(canonical({record,observation}))};
 immutable(proof);issued.set(proof,proof.proofSha256);assertEndedHostCurrent(proof);return proof;
}

export function requireEndedHostProof(proof:EndedHostFailureProof){if(issued.get(proof)!==proof.proofSha256||hash(canonical({record:proof.record,observation:proof.observation}))!==proof.proofSha256)fail('proof_required');return proof;}
export function assertEndedHostCurrent(proof:EndedHostFailureProof){
 requireEndedHostProof(proof);
 if(proof.record.failureKind===rejectedEditKind)assertRejectedEditInventory(proof.record.operationRoot,proof.record.editInventory.helpers,proof.record.editInventory.modelSelection);
 for(const [path,sha] of Object.entries(proof.record.files) as Array<[string,string]>){const s=lstatSync(path);if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||s.size>implementationFileBytes(path,32*1024*1024)||realpathSync(path)!==path||hash(readFileSync(path))!==sha)fail('original_changed');}
 if(proof.record.failureKind===endedNativeTimeout){
  if(proof.record.testToolCalls)assertRetainedReadonlyTests(proof.record);
  if(proof.testClients.some(pid=>processState(pid)!=='ended'))fail('child_active_or_unknown');
  if(!ownedProcessGroupEnded(proof.record.nativeProcessPid)||!ownedProcessGroupEnded(proof.record.historyProcessPid)||
     processState(proof.lease.controllerPid)!=='ended'&&proof.lease.controllerPid!==process.pid)fail('child_active_or_unknown');
  assertFixedWorkspaceSnapshot(proof.plan.workspace,proof.plan.candidate.H,proof.current,proof.observation.indexSha256,proof.lease,true);
  return;
 }
 if(proof.record.projectFiles){
  const root=proof.record.operationRoot,testRoot=join(root,'tests'),tests=proof.record.testToolResults??[];
  const dataDirectories=testDataDirectories(testRoot,tests,proof.plan.project.generatedDirectories);
  const visit=(directory:string,checkProcesses:boolean)=>{
   const entries=readdirSync(directory,{withFileTypes:true});
   const names=new Set(entries.map(e=>e.name));
   if(checkProcesses&&names.has('launch.json')&&(!names.has('process.json')||processState(JSON.parse(readFileSync(join(directory,'process.json'),'utf8')).pid)!=='ended'))fail('child_active_or_unknown');
   for(const entry of entries){
    const path=join(directory,entry.name);
    if(entry.isSymbolicLink()||!entry.isDirectory()&&!Object.hasOwn(proof.record.files,path))fail('original_changed');
    if(entry.isDirectory())visit(path,checkProcesses&&!dataDirectories.has(path));
   }
  };
  if(processState(proof.lease.controllerPid)!=='ended'&&proof.lease.controllerPid!==process.pid)fail('controller_active_or_unknown');
  assertRetainedReadonlyTests(proof.record);
  if(proof.testClients.some(pid=>processState(pid)!=='ended'))fail('child_active_or_unknown');
  visit(root,true);
 }
 assertFixedWorkspaceSnapshot(proof.plan.workspace,proof.plan.candidate.H,proof.current,proof.observation.indexSha256,proof.lease);
}
/** Historical host evidence remains distinct from a complete model report. */
export async function readEndedHostReport(s:Row){
 const value=recordedHostFailure(s),result=s.result;if(!value||!isEndedHostFailure(result?.failureKind)||value.record.failureKind!==result.failureKind||result.completeCapture!==false||result.report!==null||result.H1!==null||!result.hostEvidenceComplete||result.proofSha256!==value.proofSha256||hash(canonical({record:value.record,observation:value.observation}))!==value.proofSha256||value.record.requestSha256!==s.requestSha256||value.record.planSha256!==s.plan.sha256)fail('host_evidence_changed');
 for(const [path,sha] of Object.entries(value.record.files) as Array<[string,string]>)if(hash(await regular(path,implementationFileBytes(path,32*1024*1024)))!==sha)fail('original_changed');
 if(result.failureKind===endedNativeTimeout)return {id:s.id,task:s.task,issue:s.issue,operation:s.operation,...result,
  reason:'executor_wait_timeout',changed:value.record.changed,originalExecutionRetained:true,
  ...(value.record.testToolCalls?{testToolCalls:value.record.testToolCalls,testToolResults:value.record.testToolResults}:{}),
  hostReport:'已核实原生实施中断，原工作树及改动已保留。'+
    (value.record.testToolCalls?'已完成的登记测试记录已保留。':'')+'实施者尚未交回完整终稿。'};
 const {readToolCalls,testToolCalls,partialFinalAnswer}=value.record,testToolResults:TestResult[]=value.record.testToolResults??[];
 const failures=testToolResults.filter(t=>!t.passed).length;
 const tests=testToolCalls?`登记测试 ${testToolCalls} 次，其中 ${failures} 次未通过。原测试仅作为本次记录保留。`:'没有在本次实施中调用测试。';
 const partial=partialFinalAnswer?'原件中保留了不完整的模型输出。':'';
 if(result.failureKind===rejectedEditKind){
  const {writeToolCalls,registeredWrites,appliedWrites,rejectedReplacement,unavailableReadToolCalls=0,editInventory}=value.record;
  assertRejectedEditInventory(value.record.operationRoot,editInventory.helpers,editInventory.modelSelection,true);
  const calls=join(value.record.operationRoot,'calls');
  if(readdirSync(calls).some(name=>!Object.hasOwn(value.record.files,join(calls,name))))fail('host_evidence_changed');
  if(writeToolCalls!==1||registeredWrites!==0||appliedWrites!==0||testToolCalls!==0||rejectedReplacement?.reason!=='expected_sha256_missing')fail('host_evidence_changed');
  return {id:s.id,task:s.task,issue:s.issue,operation:s.operation,...result,reason:rejectedEditReason,readToolCalls,unavailableReadToolCalls,
    writeToolCalls,registeredWrites,appliedWrites,testToolCalls,rejectedReplacement,
    hostReport:'实施者尝试替换文件时缺少原文件摘要。宿主已核实该请求在登记写入前被拒绝，原文件和提交均已逐项核对。',originalExecutionRetained:true};
 }
 if(result.failureKind==='ended_project_read_rejection')return {id:s.id,task:s.task,issue:s.issue,operation:s.operation,...result,reason:rejectedReadReason,readToolCalls,writeToolCalls:0,testToolCalls,rejectedReadToolCalls:value.record.rejectedReadToolCalls,hostReport:'项目文件查询被拒绝，本次实施已结束。宿主核实所有读取都被拒绝，工作树保持原提交。',originalExecutionRetained:true};
 return {id:s.id,task:s.task,issue:s.issue,operation:s.operation,...result,reason:'executor_wait_timeout',readToolCalls,...(value.record.unavailableReadToolCalls?{unavailableReadToolCalls:value.record.unavailableReadToolCalls}:{}),writeToolCalls:0,testToolCalls,testToolResults,...(partialFinalAnswer?{partialFinalAnswer}:{}),hostReport:`本次实施已超时结束。${tests}${partial}没有写入、成功提交或完整模型报告。`,originalExecutionRetained:true};
}
