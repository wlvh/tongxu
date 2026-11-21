import {readdir,lstat} from 'node:fs/promises';
import {readFileSync,lstatSync,realpathSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {canonical} from './comparison.js';
import {hash} from './snapshot.js';
import {regular,exists,tree,treeHash,checkRepairIndex,gitReadOnly,processState,projectFilePath,type Tree,type Lease} from './repair-workspace.js';
import {checkCapture} from './live-process.js';
import {checkConfig,disabledFeatures} from './live-codex.js';
import {parseCodexResult,resultCliVersion} from './codex-results.js';
import {boundedRoleDeveloperInstructions,implementationOutputSchema} from './repair-native.js';
import {readFirstSendBaseline,readFirstSendMaterial,implementationCaptureDirectory} from './implementation-first-send.js';
import {implementationFirstInput} from './implementation-first-input.js';
import {projectTestPlan} from './project-repair.js';
import {capturedExternalExecutable} from './external-executable.js';
import {implementationChoice,implementationTools,verifyImplementationModel} from './implementation-ai.js';
import {codexThreadChoice,codexTurnChoice,modelChoice,checkMetadataModelRequests} from './ai-execution.js';
import {assertFixedWorkspaceSnapshot} from './implementation-validation.js';
type Row=Record<string,any>;
export type EndedReadonlyProof={record:Row;observation:Row;proofSha256:string;plan:Row;initial:Tree;current:Tree;lease:Lease};
const issued=new WeakMap<object,string>(),json=async(path:string)=>JSON.parse((await regular(path,32*1024*1024)).toString());
const immutable=<T>(value:T):T=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const v of Object.values(value))immutable(v);Object.freeze(value);}return value;};
const fail=(reason:string):never=>{throw new Error('implementation_readonly_'+reason);};
const frames=(raw:Buffer)=>{if(!raw.length||raw.at(-1)!==10)fail('partial_capture');return new TextDecoder('utf8',{fatal:true}).decode(raw).trim().split('\n').map(x=>JSON.parse(x));};
async function digests(directory:string){const files:Record<string,string>={};let total=0;const walk=async(d:string)=>{for(const e of await readdir(d,{withFileTypes:true})){const path=join(d,e.name);if(e.isSymbolicLink())fail('unsafe_original');if(e.isDirectory()){if(d===directory&&e.name==='failure-close')continue;await walk(path);}else{const b=await regular(path,32*1024*1024);if((total+=b.length)>128*1024*1024)fail('evidence_limit');files[path]=hash(b);}}};await walk(directory);return files;}
async function childrenEnded(directory:string){
 if(await exists(join(directory,'launch.json'))){if(!await exists(join(directory,'process.json'))||processState((await json(join(directory,'process.json'))).pid)!=='ended')fail('child_active_or_unknown');}
 for(const e of await readdir(directory,{withFileTypes:true})){if(e.isSymbolicLink())fail('unsafe_original');if(e.isDirectory()&&e.name!=='failure-close')await childrenEnded(join(directory,e.name));}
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
/** Strict initial-turn timeout reader. It never accepts a missing model final. */
export async function readEndedReadonlyImplementationFailure(s:Row,options:{checkId:string;generation:number;controllerReturned:boolean;retained?:Row}):Promise<EndedReadonlyProof>{
 const fixed=s.plan,request=fixed?.request.workspaceRequest,project=request?.projectFiles===true;
 if(!fixed||fixed.request.continuation||s.validationCorrection||s.validationFailure||s.stopped||!s.operation||
    (project?request.materialView!==undefined||request.allowedPaths.length:request.materialView!=='selected_files'))fail('initial_required');
 const indexBefore=hash(await regular(join(fixed.workspace,'.git/index'),8*1024*1024));
 try{
 const earlyLease=await json(join(fixed.workspace,'.git/tongxu-writer.json'));
 if(earlyLease.operation!==fixed.operationRoot||earlyLease.status!=='held'||!/^[a-f0-9-]{36}$/.test(earlyLease.generation)||
    processState(earlyLease.controllerPid)!=='ended'&&!(options.controllerReturned&&earlyLease.controllerPid===process.pid))fail('controller_active_or_unknown');
 const originalHandoff=await json(join(fixed.operationRoot,'handoff-'+earlyLease.generation+'-1.json'));if(canonical(originalHandoff.lease)!==canonical(earlyLease))fail('original_changed');
 const nativeHint=s.firstInputContinuation?.nativeDirectory??join(fixed.operationRoot,'implementer');if(!await exists(join(nativeHint,'process.json'))||processState((await json(join(nativeHint,'process.json'))).pid)!=='ended')fail('child_active_or_unknown');
 if(project&&await exists(join(fixed.operationRoot,'tests')))fail('project_test_effect_unreconciled');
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
 await checkCapture(native);checkConfig(configuration.config,true);
 if(await exists(join(native,'completed.json'))||boundary.reason!=='executor_wait_timeout'||boundary.stage!=='turn_rejected'||exit.code!==0||exit.signal!==null||processState(proc.pid)!=='ended'||binding.role!=='implementer'||binding.run!==op||binding.workspace!==join(native,'workspace')||binding.scopeSource!==plan.scopeSource||binding.arrangementSource!=='Explicit Issue implementation; one new bounded implementer context; no finding or native resume'||binding.sourceKind!==(plan.executionKind??'native_capture')||binding.turnIds.length!==1||canonical(boundary.turnIds)!==canonical(binding.turnIds)||canonical(binding.candidate)!==canonical(plan.candidate)||binding.inputManifestSha256!==manifest.inputManifestSha256)fail('capture_mismatch');
 if(inputs.length!==1||canonical(inputs[0].subjectCandidate)!==canonical(plan.candidate)||canonical(inputs[0].schema)!==canonical(implementationOutputSchema(plan.candidate.H))||binding.promptSha256!==hash(JSON.stringify({system:manifest.prompt.system,inputs})))fail('input_changed');
 if(project&&inputs[0].input!==implementationFirstInput(fixed.request,plan,initial,null,JSON.parse(inputs[0].input).validationDefinition))fail('input_changed');
 const failurePath=s.firstInputContinuation?join(op,'first-input/failure.json'):join(op,'failure.json');if((await json(failurePath)).reason!=='executor_wait_timeout'||(await readdir(join(op,'attempt-1'))).length)fail('forbidden_effect');
 const names=await readdir(op),handoffName='handoff-'+lease.generation+'-1.json',allowed=new Set(['attempt-1','calls','failure.json','implementer','initial-tree.json','input-manifest.json',handoffName,...(s.firstInputContinuation?['first-input','ownership-history',...(project?['first-input-history']:[])]:[]),...(s.result?.failureKind==='ended_readonly_timeout'?['failure-close']:[])]);
 if(names.some(n=>!allowed.has(n))||!names.includes(handoffName))fail('forbidden_effect');const handoff=await json(join(op,handoffName));if(handoff.to!==binding.sessionId||handoff.sessionContinuity!=='new_implementer_context'||canonical(handoff.grant)!==canonical(grant)||canonical(handoff.lease)!==canonical(lease)||handoff.verifiedTreeSha256!==treeHash(initial)||handoff.backgroundCommands!=='none-active-in-managed-workspace')fail('handoff_changed');
 const sent=frames(await regular(join(native,'stdin.ndjson'),16*1024*1024)),received=frames(await regular(join(native,'stdout.ndjson'),16*1024*1024));if(canonical(sent)!==canonical(contract))fail('wire_changed');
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
 for(const m of received.filter(x=>x.method&&!Object.hasOwn(x,'id'))){if(!notifications.has(m.method))fail('unknown_event');const p=m.params;if(!p||!['account/rateLimits/updated','account/updated','remoteControl/status/changed','thread/started'].includes(m.method)&&p.threadId!==binding.threadId||['item/started','item/completed','item/agentMessage/delta','thread/tokenUsage/updated','turn/moderationMetadata'].includes(m.method)&&p.turnId!==binding.turnIds[0]||p.threadId!==undefined&&p.threadId!==binding.threadId||p.turnId!==undefined&&p.turnId!==binding.turnIds[0])fail('unknown_event');
  if(m.method==='thread/started'&&canonical(p.thread)!==canonical(thread.thread)||m.method==='turn/started'&&(p.threadId!==binding.threadId||p.turn?.id!==binding.turnIds[0]||p.turn?.status!=='inProgress'||p.turn.error!=null)||m.method==='thread/status/changed'&&(!['idle','active'].includes(p.status?.type)||(p.status.activeFlags??[]).length)||m.method==='remoteControl/status/changed'&&(p.status!=='disabled'||p.environmentId!==null)||m.method==='account/updated'&&p.authMode!=='chatgpt')fail('unknown_event');
  if(m.method==='item/agentMessage/delta'&&(typeof p.delta!=='string'||typeof p.itemId!=='string')||m.method==='thread/tokenUsage/updated'&&(!p.tokenUsage||typeof p.tokenUsage!=='object')||m.method==='turn/moderationMetadata'&&(!p.metadata||typeof p.metadata!=='object'))fail('unknown_event');
  if(m.method==='item/started'||m.method==='item/completed'){const item=p.item;if(!item||typeof item.id!=='string'||!['userMessage','reasoning','agentMessage','dynamicToolCall'].includes(item.type)||item.questions!=null||item.type==='agentMessage'&&item.phase!=='commentary')fail('unknown_event');const value=items.get(item.id)??{},part=m.method==='item/started'?'start':'end';if(value[part])fail('unknown_event');value[part]=m;items.set(item.id,value);}
 }
 if(received.filter(x=>x.method==='thread/started').length!==1||received.filter(x=>x.method==='turn/started').length!==1)fail('unknown_event');
 for(const m of received.filter(x=>x.method==='item/agentMessage/delta')){const item=items.get(m.params.itemId);if(!item||!['reasoning','agentMessage'].includes(item.start?.params.item.type))fail('unknown_event');}
 for(const item of items.values())if(!item.start||!item.end||item.start.params.item.type!==item.end.params.item.type)fail('pending_event');
 if(!server.length||server.length>30||server.length!==pairs.length||new Set(server.map(x=>canonical(x.id))).size!==server.length)fail('reply_unknown');const callNames=await readdir(join(op,'calls'));if(callNames.length!==pairs.length||callNames.some(n=>!n.endsWith('.json')))fail('reply_unknown');const calls=await Promise.all(callNames.map(n=>json(join(op,'calls',n))));
 for(const request of server){const p=request.params;if(project&&p?.tool==='tongxu_run_tests')fail('project_test_effect_unreconciled');if(request.method!=='item/tool/call'||p?.tool!=='tongxu_read_file'||p.namespace!=null||p.threadId!==binding.threadId||p.turnId!==binding.turnIds[0]||!Object.hasOwn(initial,p.arguments?.path)||project&&(!projectFilePath(p.arguments?.path)||Object.keys(p.arguments).join()!=='path'))fail('forbidden_effect');const matches=pairs.filter((x:Row)=>canonical(x.request)===canonical(request)),responses=sent.filter(x=>!x.method&&x.id===request.id),call=calls.filter(x=>x.request?.callId===p.callId),item=items.get(p.callId);
  if(matches.length!==1||responses.length!==1||call.length!==1||canonical(responses[0])!==canonical(matches[0].response)||canonical(call[0].response)!==canonical(matches[0].response.result)||call[0].request.tool!=='tongxu_read_file'||canonical(call[0].request.arguments)!==canonical(p.arguments)||call[0].afterTreeSha256!==treeHash(initial)||call[0].response?.success!==true||Object.keys(call[0]).sort().join()!=='afterTreeSha256,request,response'||!item?.start||!item.end||item.start.params.item.type!=='dynamicToolCall'||item.end.params.item.type!=='dynamicToolCall'||canonical(item.start.params.item.arguments)!==canonical(p.arguments)||canonical(item.end.params.item.arguments)!==canonical(p.arguments)||item.start.params.item.namespace!=null||item.end.params.item.namespace!=null||item.start.params.item.status!=='inProgress'||item.start.params.item.tool!=='tongxu_read_file'||item.end.params.item.tool!=='tongxu_read_file'||item.end.params.item.status!=='completed'||item.end.params.item.success!==true||canonical(item.end.params.item.contentItems)!==canonical(call[0].response.contentItems))fail('reply_unknown');
  const actual=JSON.parse(call[0].response.contentItems[0]?.text??'null');if(canonical(actual)!==canonical(initial[p.arguments.path]))fail('original_changed');
 }
 if(sent.some(x=>!x.method&&!server.some(s=>s.id===x.id))||[...items.values()].filter(x=>x.start?.params.item.type==='dynamicToolCall').length!==server.length)fail('reply_unknown');
 const transports=await json(join(native,'native-tool-transports.json'));if(transports.length!==server.length)fail('transport_unknown');
 for(const request of server){const t=transports.filter((x:Row)=>x.requestSha256===hash(JSON.stringify(request))),start=items.get(request.params.callId)?.start;if(t.length!==1||!start||t[0].startSha256!==hash(JSON.stringify(start))||t[0].appServerPid!==proc.pid||t[0].appServerExecutableSha256!==identity.sha256||t[0].transport!=='owned-app-server-dynamic-rpc'||!Array.isArray(t[0].observedHelperPids))fail('transport_unknown');for(const pid of t[0].observedHelperPids)if((await json(join(native,'tool-host-'+pid,'process.json'))).pid!==pid||processState(pid)!=='ended')fail('child_active_or_unknown');}
 await childrenEnded(op);const parsed=parseCodexResult(await regular(join(native,'stdout.ndjson'),16*1024*1024),binding,pairs);if(parsed.status!=='unknown'||parsed.gaps.length||parsed.waiting.length||parsed.turns.length!==1||parsed.turns[0]?.terminal||parsed.turns[0]?.final)fail('unknown_event');
 const observation=await observeReadonlyWorkspace(plan,initial,op);if(observation.indexSha256!==indexBefore)throw new Error('repair_index_changed_during_observation');rawPromises([grant,fixed.request,plan,manifest,managed],indexBefore);
 const files={...before,[join(executionRoot,'request.json')]:hash(requestBytes),[join(executionRoot,'config.json')]:hash(configBytes),[join(executionRoot,'preparation-intent.json')]:hash(await regular(join(executionRoot,'preparation-intent.json'))),[fixed.path]:hash(await regular(fixed.path)),[plan.grant]:hash(await regular(plan.grant)),[plan.project!.testPlan]:hash(await regular(plan.project!.testPlan)),[join(plan.workspace,'.git/tongxu-managed.json')]:hash(await regular(join(plan.workspace,'.git/tongxu-managed.json'))),[join(plan.workspace,'.git/config')]:hash(await regular(join(plan.workspace,'.git/config'))),...(baseline?{[join(plan.workspace,'.git/info/sparse-checkout')]:hash(await regular(join(plan.workspace,'.git/info/sparse-checkout'))),[join(baseline.directory,'result.json')]:hash(await regular(join(baseline.directory,'result.json')))}:{})};
 if(canonical(before)!==canonical(await digests(op)))fail('original_changed');if(indexBefore!==hash(await regular(join(plan.workspace,'.git/index'),8*1024*1024)))throw new Error('repair_index_changed_during_observation');
 const record={schemaVersion:1,failureKind:'ended_readonly_timeout',operationRoot:op,operation:s.operation,requestSha256:s.requestSha256,planSha256:fixed.sha256,H0:plan.candidate.H,initialTreeSha256:treeHash(initial),inputManifestSha256:manifest.inputManifestSha256,nativeDirectory:native,sessionId:binding.sessionId,readToolCalls:server.length,writeToolCalls:0,testToolCalls:0,baselineDirectory:baseline?.directory??null,...(project?{projectFiles:true}:{}),lease,files};
 const observed={...observation,checkId:options.checkId,generation:options.generation};if(options.retained&&canonical(options.retained.record)!==canonical(record))fail('original_changed');if(options.retained&&(options.retained.observation.generation!==options.generation||options.retained.observation.indexSha256!==indexBefore))fail('observation_changed');
 const proof={record,observation:options.retained?.observation??observed,proofSha256:'',plan,initial,current:initial,lease};proof.proofSha256=hash(canonical({record:proof.record,observation:proof.observation}));immutable(proof);issued.set(proof,proof.proofSha256);return proof;
 }catch(error){const e=error as Error&{indexObservation?:Row};if(['repair_index_changed_during_observation','implementation_readonly_observation_changed'].includes(e.message)){let after:string|null=null;try{after=hash(await regular(join(fixed.workspace,'.git/index'),8*1024*1024));}catch{}e.indexObservation={before:indexBefore,after};}throw error;}
}
export function requireEndedReadonlyProof(proof:EndedReadonlyProof){if(issued.get(proof)!==proof.proofSha256||hash(canonical({record:proof.record,observation:proof.observation}))!==proof.proofSha256)fail('proof_required');return proof;}
export function assertEndedReadonlyCurrent(proof:EndedReadonlyProof){
 requireEndedReadonlyProof(proof);for(const [path,sha] of Object.entries(proof.record.files) as Array<[string,string]>){const s=lstatSync(path);if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||s.size>32*1024*1024||realpathSync(path)!==path||hash(readFileSync(path))!==sha)fail('original_changed');}
 if(proof.record.projectFiles){
  const root=proof.record.operationRoot;
  const visit=(directory:string)=>{
   const entries=readdirSync(directory,{withFileTypes:true});
   const names=new Set(entries.map(e=>e.name));
   if(names.has('launch.json')&&(!names.has('process.json')||processState(JSON.parse(readFileSync(join(directory,'process.json'),'utf8')).pid)!=='ended'))fail('child_active_or_unknown');
   for(const entry of entries){
    const path=join(directory,entry.name);
    if(entry.isSymbolicLink()||!entry.isDirectory()&&!Object.hasOwn(proof.record.files,path))fail('original_changed');
    if(entry.isDirectory())visit(path);
   }
  };
  if(processState(proof.lease.controllerPid)!=='ended'&&proof.lease.controllerPid!==process.pid)fail('controller_active_or_unknown');
  if(readdirSync(root).includes('tests'))fail('project_test_effect_unreconciled');
  visit(root);
 }
 assertFixedWorkspaceSnapshot(proof.plan.workspace,proof.plan.candidate.H,proof.current,proof.observation.indexSha256,proof.lease);
}
/** Historical host evidence remains distinct from a complete model report. */
export async function readHostReadonlyFailure(s:Row){
 const value=s.readonlyFailure,result=s.result;if(!value||result?.failureKind!=='ended_readonly_timeout'||result.completeCapture!==false||result.report!==null||result.H1!==null||!result.hostEvidenceComplete||result.proofSha256!==value.proofSha256||hash(canonical({record:value.record,observation:value.observation}))!==value.proofSha256||value.record.requestSha256!==s.requestSha256||value.record.planSha256!==s.plan.sha256)fail('host_evidence_changed');
 for(const [path,sha] of Object.entries(value.record.files) as Array<[string,string]>)if(hash(await regular(path,32*1024*1024))!==sha)fail('original_changed');
 return {id:s.id,task:s.task,issue:s.issue,operation:s.operation,...result,hostReport:'本次实施已超时结束；受控本机记录仅有完整读取，没有写入、后续测试或成功提交。没有完整模型报告。',originalExecutionRetained:true};
}
