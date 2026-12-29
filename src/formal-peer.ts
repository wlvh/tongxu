import {dirname,join} from 'node:path';
import {sameCompanyCodex,formalPeerLabel,type FormalPeerMode,type FormalPeerSystems} from './formal-peer-policy.js';
export {sameCompanyCodex,formalPeerLabel,formalSeatPrompt,type FormalPeerMode,type FormalPeerSystems} from './formal-peer-policy.js';
import {capturedCodexModels,checkCodexSelected} from './ai-execution.js';
import {validateModelChoice,type AIModelChoice} from './ai-catalog.js';
import {canonical} from './comparison.js';
import {hash} from './snapshot.js';
import {exists,gitReadOnly,ownedProcessGroupEnded,processState,regular} from './repair-workspace.js';
import {codexTurnCaptureFiles,nativeCaptureFileLimit,nativeProjectTurnCaptureFiles,nativeTurnCaptureLimit,readRepairSession} from './repair-native.js';
import {acpOptions,googleAntigravityModel,parseAcpPrompt,personalAntigravityTier,readAgyRefusalText} from './additional-cli.js';
import {agyClosedPromptTerminal,verifyAgyPermissionReplies} from './agy-permissions.js';
import {capturedExternalExecutable} from './external-executable.js';
import {codexSubscriptionProvider} from './live-codex.js';
import type {FormalStage,FormalReviews} from './formal-review-store.js';

type Row=Record<string,any>;
export type PeerRequest={peerMode?:FormalPeerMode;aiSelections?:Row;workflowReview?:{impact:{system:string};correctness:{system:string}};
  effectiveSystems?:FormalPeerSystems;nativePeerWorkspace?:true;agyLocalEvidence?:true;nativePrimaryWorkspace?:{restriction?:'read-only'|'workspace-write'}};
export function selectFormalPeerMode(choice:Row|undefined):FormalPeerMode|undefined{
  if(choice?.tool==='kimi')return undefined;
  if(choice?.tool==='agy'&&choice.role==='formal_peer'&&googleAntigravityModel(choice.model)){
    validateModelChoice({model:choice.model,effort:choice.effort});
    return undefined;
  }
  if(choice?.tool==='codex'&&choice.role==='formal_peer'){
    validateModelChoice({model:choice.model,effort:choice.effort});
    return sameCompanyCodex;
  }
  throw new Error(choice?'formal_peer_selection_invalid':'formal_second_company_not_configured');
}
export function formalPeerSelection(choice:AIModelChoice){
  return {mode:sameCompanyCodex,label:formalPeerLabel,role:'formal_peer',company:'OpenAI',model:choice.model,effort:choice.effort,crossCompany:false};
}
export function formalPeerSummary(request:PeerRequest){
  if(request.peerMode===undefined)return undefined;
  const choice=request.aiSelections?.verifier_impact;
  if(request.peerMode!==sameCompanyCodex||!request.workflowReview||!choice||selectFormalPeerMode(choice)!==sameCompanyCodex)
    throw new Error('formal_peer_selection_invalid');
  return formalPeerSelection({model:choice.model,effort:choice.effort});
}
export const formalPeerIsAgy=(request:PeerRequest)=>request.aiSelections?.verifier_impact?.tool==='agy';
export const formalPeerCompany=(request:PeerRequest)=>request.peerMode?'OpenAI' as const:formalPeerIsAgy(request)?'Google' as const:'Moonshot' as const;
export const formalPeerClosureKey=(request:PeerRequest)=>request.peerMode?'codexPeer' as const:formalPeerIsAgy(request)?'google' as const:'moonshot' as const;
export function formalPeerNative(request:PeerRequest,native:Row|undefined){
  const choice=formalPeerSummary(request);
  return native?.promptBoundaryVerified===true&&!!native.sessionId&&(choice?
    native.company===choice.company&&native.role===choice.role&&native.model===choice.model&&native.effort===choice.effort&&
      typeof native.threadId==='string'&&!!native.threadId&&typeof native.turnId==='string'&&!!native.turnId
    :native.company===formalPeerCompany(request)&&(!formalPeerIsAgy(request)||
      native.tool==='agy'&&native.model===request.aiSelections?.verifier_impact.model&&
      native.effort===request.aiSelections?.verifier_impact?.effort&&native.billingRoute==='google_ai_subscription'));
}
export function verifyFormalAgyPeer(request:PeerRequest,stage:FormalStage,native:Row,originals:Record<string,Buffer>,finalText:string,closed=false,refused=false){
  const selected=request.aiSelections?.verifier_impact;
  const fail=()=>{throw new Error('formal_original_impact_capture_unbound');};
  const read=(name:string)=>JSON.parse(originals[name]!.toString());
  const frames=(bytes:Buffer)=>bytes.toString().trim().split('\n').map(line=>JSON.parse(line));
  const input=originals['stdin.ndjson']!,output=originals['stdout.ndjson']!;
  const sent=frames(input),received=frames(output),launch=read('launch.json'),profile=read('profile.json');
  const identity=read('executable.json'),session=read('session.json'),initialize=read('initialize.json');
  const response=(id:number)=>{const replies=received.filter(row=>!row.method&&row.id===id);
    if(replies.length!==1||!replies[0].result||replies[0].error)fail();return replies[0];};
  const one=(method:string)=>{const matches=sent.filter(row=>row.method===method);if(matches.length!==1)fail();return matches[0];};
  const continued=sent.some(row=>row.method==='session/resume');
  if(continued&&(sent.some(row=>row.method==='session/new')||
     !initialize.agentCapabilities?.sessionCapabilities?.resume))fail();
  const opened=one(continued?'session/resume':'session/new'),started=one('initialize');
  const cwd=join(dirname(stage.directory),stage.key.split('/')[0]+'-impact-project-worktree');
  const optionChanges=sent.filter(row=>row.method==='session/set_config_option');
  const modelRequest=optionChanges.find(row=>row.params?.configId===acpOptions(session.configOptions,'model')?.id&&row.params?.value===selected.model);
  const effortRequest=optionChanges.find(row=>row.params?.configId===acpOptions(session.configOptions,'thought_level')?.id&&row.params?.value===selected.effort);
  const turn=sent.findLast(row=>row.method==='session/prompt');
  const boundaries=frames(originals['prompt-boundaries.ndjson']!).filter(row=>row.requestId===turn?.id);
  const boundary=boundaries[0],text=turn?.params?.prompt?.[0]?.text;
  if(continued&&stage.key.endsWith('/impact-initial')){
    const envelope=JSON.parse(text),body=envelope.taskAndEvidence;
    if(!request.agyLocalEvidence||sent.filter(r=>r.method==='session/prompt').length!==1||
       body?.phase!=='continue-interrupted-initial'||!/^([a-f0-9]{64})$/.test(body.originalInputSha256)||
       envelope.workspace!==cwd||envelope.rolePolicy?.source!=='adopted_workflow'||
       hash(envelope.rolePolicy.text)!==stage.systemSha256)fail();
  }
  const closedTerminal=closed?agyClosedPromptTerminal(sent,received,native.sessionId,turn?.id,read('exit.json')):null;
  if(closed&&(!closedTerminal||!ownedProcessGroupEnded(read('process.json').pid)))fail();
  if(request.agyLocalEvidence){
    const ref=JSON.parse(text).taskAndEvidence?.originalInput,material=originals['agy-review-input.json'];
    if(!material||ref?.path!==join(stage.directory,'agy-review-input.json')||ref.bytes!==material.length||ref.sha256!==hash(material))
      throw new Error('formal_original_impact_capture_unbound');
    if(JSON.parse(material.toString()).material?.sha256!==stage.materialSha256)fail();
  }
  if(!formalPeerNative(request,native)||!request.nativePeerWorkspace||launch.cwd!==cwd||launch.command!==selected.executable||
     canonical(launch.args)!==canonical(['acp'])||profile.tool!=='agy'||profile.auth!=='subscription'||canonical(profile.files)!=='{}'||
     !capturedExternalExecutable(identity.externalSelection,selected.executable)||
     canonical(identity.externalSelection)!==canonical(launch.executableSelection)||
     initialize.agentInfo?.name!=='Antigravity ACP Server'||canonical(response(started.id).result)!==canonical(initialize)||
     canonical(opened.params)!==canonical({cwd,mcpServers:[],...(continued?{sessionId:native.sessionId}:{})})||canonical(response(opened.id).result)!==canonical(session)||
     session.sessionId!==native.sessionId||personalAntigravityTier(session)!==native.subscriptionTier||!native.subscriptionTier||
     !googleAntigravityModel(selected.model)||!modelRequest||modelRequest.params.sessionId!==native.sessionId||
     acpOptions(response(modelRequest.id).result.configOptions,'model')?.currentValue!==selected.model||
     selected.effort!==null&&(!effortRequest||effortRequest.params.sessionId!==native.sessionId||
       acpOptions(response(effortRequest.id).result.configOptions,'thought_level')?.currentValue!==selected.effort)||
     !turn||sent.slice(sent.indexOf(turn)+1,closed?-1:undefined).some(row=>row.method)||
     turn.id!==native.requestId||typeof text!=='string'||hash(text)!==stage.inputSha256||
     canonical(turn.params)!==canonical({sessionId:native.sessionId,prompt:[{type:'text',text}]})||
     boundaries.length!==1||boundary.schemaVersion!==1||
     !Number.isSafeInteger(boundary.stdinBytes)||boundary.stdinBytes<0||boundary.stdinBytes>=input.length||
     !Number.isSafeInteger(boundary.stdoutBytes)||boundary.stdoutBytes<0||boundary.stdoutBytes>=output.length||
     hash(input.subarray(0,boundary.stdinBytes))!==boundary.stdinSha256||hash(output.subarray(0,boundary.stdoutBytes))!==boundary.stdoutSha256||
     input.subarray(boundary.stdinBytes).toString().split('\n')[0]!==JSON.stringify(turn)||
     hash(JSON.stringify(turn)+'\n')!==boundary.requestSha256)
    fail();
  verifyAgyPermissionReplies(sent,received,native.sessionId);
  const terminal=response(turn.id),start=frames(output.subarray(0,boundary.stdoutBytes)).length;
  const end=received.indexOf(terminal);
  const effective=received.slice(received.indexOf(response(modelRequest.id))+1,end)
    .filter(row=>row.method==='session/update'&&row.params?.update?.sessionUpdate==='config_option_update');
  const framesForTurn=received.slice(start,end+1);
  const observed=closed&&refused?readAgyRefusalText(framesForTurn,native.sessionId,terminal.result,selected):
    parseAcpPrompt(framesForTurn,native.sessionId,terminal.result,selected,true,true,closed);
  if(start!==boundary.stdoutEvents||start>end||closed&&end!==closedTerminal?.index||effective.some(row=>{
    const model=acpOptions(row.params.update.configOptions,'model');
    return row.params.sessionId!==native.sessionId||model&&model.currentValue!==selected.model;
  })||observed!==finalText)fail();
}
import {commandApprovalPair,type ReconciledToolCall} from './codex-results.js';
export function verifyFormalCodexPeer(request:PeerRequest,stage:FormalStage,native:Row,originals:Record<string,Buffer>){
  const system=request.effectiveSystems?.peer;
  const choice=formalPeerSummary(request)!;
  const read=(name:string)=>JSON.parse(originals[name]!.toString());
  const frames=(name:string)=>originals[name]!.toString().trim().split('\n').map(line=>JSON.parse(line));
  const wire=frames('stdin.ndjson');
  const starts=wire.filter(row=>row.method==='thread/start'),start=starts[0]?.params,thread=read('thread.json'),binding=read('binding.json');
  const received=frames('stdout.ndjson');
  const pairs:ReconciledToolCall[]=read('reconciled-tools.json');
  const originalsFor=(rows:Row[],frame:Row)=>rows.filter(r=>canonical(r)===canonical(frame)).length===1;
  const approvals=Array.isArray(pairs)&&new Set(pairs.map(p=>p.request?.id)).size===pairs.length&&
    pairs.every(pair=>request.nativePeerWorkspace&&commandApprovalPair(pair,binding)&&
      pair.response.id===pair.request.id&&typeof pair.request.params.command==='string'&&
      originalsFor(received,pair.request)&&originalsFor(wire,pair.response));
  capturedCodexModels(wire,received,{model:choice.model,effort:choice.effort});
  checkCodexSelected(thread,choice);
  const last=wire.findLast(row=>row.method==='turn/start')?.params;
  const text=last?.input?.[0]?.text;
  if(!system||!formalPeerNative(request,native)||hash(system)!==stage.systemSha256||starts.length!==1||
     start.model!==choice.model||canonical(start.config)!==canonical(choice.effort===null?undefined:{model_reasoning_effort:choice.effort})||
     binding.role!=='reviewer'||binding.inputManifestSha256!==stage.materialSha256||binding.sessionId!==native.sessionId||
     binding.threadId!==native.threadId||thread.thread?.sessionId!==native.sessionId||thread.thread?.id!==native.threadId||
     binding.turnIds.at(-1)!==native.turnId||!approvals||
     last?.threadId!==native.threadId||last.model!==choice.model||(last.effort??null)!==choice.effort||
     last.input?.length!==1||last.input[0].type!=='text'||typeof text!=='string'||hash(text)!==stage.inputSha256)
    throw new Error('formal_original_impact_capture_unbound');
  if(request.nativePeerWorkspace){
    const workspace=join(dirname(stage.directory),stage.key.split('/')[0]+'-impact-project-worktree');
    const effective=read('native-project.json'),launch=read('launch.json'),input=JSON.parse(text);
    const configRequest=wire.find(row=>row.method==='config/read'),accountRequest=wire.find(row=>row.method==='account/read');
    const response=(id:number)=>received.find(row=>!row.method&&row.id===id)?.result;
    if(!configRequest||!accountRequest||response(accountRequest.id)?.account?.type!=='chatgpt'||
       !codexSubscriptionProvider(response(configRequest.id)?.config,thread.modelProvider)||
       [launch.cwd,start.cwd,thread.cwd,binding.workspace,effective.workspace].some(cwd=>cwd!==workspace)||
       canonical(launch.args)!==canonical(['app-server','--listen','stdio://'])||
       effective.billingRoute!=='chatgpt_subscription'||effective.modelProvider!==thread.modelProvider||effective.model!==thread.model||
       start.sandbox!==request.nativePrimaryWorkspace?.restriction||
       ['baseInstructions','developerInstructions','dynamicTools','approvalPolicy'].some(field=>Object.hasOwn(start,field))||
       Object.hasOwn(last,'approvalPolicy')||Object.hasOwn(last,'sandboxPolicy')||
       canonical(input.rolePolicy)!==canonical({source:'adopted_workflow',text:system}))
      throw new Error('formal_original_impact_capture_unbound');
  }else if(start.baseInstructions!==system||start.sandbox!=='read-only'||start.approvalPolicy!=='never'||start.ephemeral!==true||
    canonical(start.dynamicTools)!=='[]'||thread.modelProvider!=='openai'||thread.sandbox?.networkAccess!==false||
    thread.sandbox?.type!=='readOnly'||thread.approvalPolicy!=='never'||last.approvalPolicy!=='never'||
    canonical(last.sandboxPolicy)!==canonical({type:'readOnly',networkAccess:false}))
    throw new Error('formal_original_impact_capture_unbound');
}

// The closed Codex peer must reproduce its last turn and its registered wire
// prefixes. No replacement process or inferred result participates here.
export async function closedFormalCodexPeer(directory:string,returned:NonNullable<ReturnType<FormalReviews['stage']>['returned']>,request:PeerRequest){
  const native=returned.proof.native;
  const names=['stdin.ndjson','stdout.ndjson','stderr.txt','exit.json','capture-status.json','process.json'];
  const parts=Object.fromEntries(await Promise.all(names.map(async name=>[name,await regular(join(directory,name),nativeCaptureFileLimit)] as const)));
  const process=JSON.parse(parts['process.json']!.toString());
  if(!formalPeerNative(request,native)||process.status!=='spawn_attempted'||processState(process.pid)!=='ended'||
     request.nativePeerWorkspace&&!ownedProcessGroupEnded(process.pid)||
     await exists(join(directory,'capture-failure.json'))||await exists(join(directory,'native-tool-transports.json')))
    throw new Error('formal_original_impact_capture_unbound');
  const data:Record<string,Buffer>={};
  let size=0;
  for(const name of request.nativePeerWorkspace?nativeProjectTurnCaptureFiles:codexTurnCaptureFiles){
    const bytes=parts[name]??(data[name]=await regular(join(directory,name),nativeCaptureFileLimit));
    const saved=returned.proof.originals[name],stream=name==='stdin.ndjson'||name==='stdout.ndjson';
    if((size+=bytes.length)>nativeTurnCaptureLimit||!saved||bytes.length<saved.bytes||!stream&&bytes.length!==saved.bytes||
       hash(bytes.subarray(0,saved.bytes))!==saved.sha256)
      throw new Error('formal_original_impact_capture_unbound');
  }
  data['completed.json']=await regular(join(directory,'completed.json'));
  if(JSON.parse(data['completed.json'].toString()).toolTransportsSha256!==undefined)
    throw new Error('formal_original_impact_capture_unbound');
  const capture=await readRepairSession(directory),last=capture.turns.at(-1);
  if(request.nativePeerWorkspace&&(await gitReadOnly(capture.binding.workspace,['rev-parse','HEAD'])!==capture.binding.candidate.H||
     await gitReadOnly(capture.binding.workspace,['status','--porcelain','--untracked-files=all'])))
    throw new Error('formal_original_impact_workspace_changed');
  if(capture.binding.sessionId!==native.sessionId||capture.binding.threadId!==native.threadId||last?.id!==native.turnId||
     !last?.final||canonical(JSON.parse(last.final.text))!==canonical(returned.result.report))
    throw new Error('formal_original_impact_capture_unbound');
  return {directory,parts,data,sessionId:native.sessionId as string};
}

type FormalPeerSummary=ReturnType<typeof formalPeerSelection>;
export type PublishedFormalPeerEvidence={repairPeer?:FormalPeerSummary;reviewPeer?:FormalPeerSummary};
export function publishedFormalPeerEvidence(repair:PeerRequest,review:PeerRequest):PublishedFormalPeerEvidence{
  const repairPeer=formalPeerSummary(repair),reviewPeer=formalPeerSummary(review);
  return {...(repairPeer?{repairPeer}:{}),...(reviewPeer?{reviewPeer}:{})};
}
