import {dirname,join} from 'node:path';
import {sameCompanyCodex,formalPeerLabel,type FormalPeerMode,type FormalPeerSystems} from './formal-peer-policy.js';
export {sameCompanyCodex,formalPeerLabel,formalSeatPrompt,type FormalPeerMode,type FormalPeerSystems} from './formal-peer-policy.js';
import {capturedCodexModels,checkCodexSelected} from './ai-execution.js';
import {validateModelChoice,type AIModelChoice} from './ai-catalog.js';
import {canonical} from './comparison.js';
import {hash} from './snapshot.js';
import {exists,gitReadOnly,ownedProcessGroupEnded,processState,regular} from './repair-workspace.js';
import {codexTurnCaptureFiles,nativeCaptureFileLimit,nativeProjectTurnCaptureFiles,nativeTurnCaptureLimit,readRepairSession} from './repair-native.js';
import {codexSubscriptionProvider} from './live-codex.js';
import type {FormalStage,FormalReviews} from './formal-review-store.js';

type Row=Record<string,any>;
type PeerRequest={peerMode?:FormalPeerMode;aiSelections?:Row;workflowReview?:{impact:{system:string};correctness:{system:string}};
  effectiveSystems?:FormalPeerSystems;nativePeerWorkspace?:true;nativePrimaryWorkspace?:{restriction?:'read-only'|'workspace-write'}};
export function selectFormalPeerMode(choice:Row|undefined):FormalPeerMode|undefined{
  if(choice?.tool==='kimi')return undefined;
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
export function formalPeerNative(request:PeerRequest,native:Row|undefined){
  const choice=formalPeerSummary(request);
  return native?.promptBoundaryVerified===true&&!!native.sessionId&&(choice?
    native.company===choice.company&&native.role===choice.role&&native.model===choice.model&&native.effort===choice.effort&&
      typeof native.threadId==='string'&&!!native.threadId&&typeof native.turnId==='string'&&!!native.turnId
    :native.company==='Moonshot');
}
export function verifyFormalCodexPeer(request:PeerRequest,stage:FormalStage,native:Row,originals:Record<string,Buffer>){
  const system=request.effectiveSystems?.peer;
  const choice=formalPeerSummary(request)!;
  const read=(name:string)=>JSON.parse(originals[name]!.toString());
  const frames=(name:string)=>originals[name]!.toString().trim().split('\n').map(line=>JSON.parse(line));
  const wire=frames('stdin.ndjson');
  const starts=wire.filter(row=>row.method==='thread/start'),start=starts[0]?.params,thread=read('thread.json'),binding=read('binding.json');
  const received=frames('stdout.ndjson');
  capturedCodexModels(wire,received,{model:choice.model,effort:choice.effort});
  checkCodexSelected(thread,choice);
  const last=wire.findLast(row=>row.method==='turn/start')?.params;
  const text=last?.input?.[0]?.text;
  if(!system||!formalPeerNative(request,native)||hash(system)!==stage.systemSha256||starts.length!==1||
     start.model!==choice.model||canonical(start.config)!==canonical(choice.effort===null?undefined:{model_reasoning_effort:choice.effort})||
     binding.role!=='reviewer'||binding.inputManifestSha256!==stage.materialSha256||binding.sessionId!==native.sessionId||
     binding.threadId!==native.threadId||thread.thread?.sessionId!==native.sessionId||thread.thread?.id!==native.threadId||
     binding.turnIds.at(-1)!==native.turnId||canonical(read('reconciled-tools.json'))!=='[]'||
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
