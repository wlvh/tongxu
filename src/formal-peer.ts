import {join} from 'node:path';
import * as settings from './ai-settings.js';
import {capturedCodexModels,checkCodexSelected} from './ai-execution.js';
import {validateModelChoice,type AIModelChoice} from './ai-catalog.js';
import {canonical} from './comparison.js';
import {hash} from './snapshot.js';
import {exists,processState,regular} from './repair-workspace.js';
import {codexTurnCaptureFiles,nativeCaptureFileLimit,nativeTurnCaptureLimit,readRepairSession} from './repair-native.js';
import type {FormalStage,FormalReviews} from './formal-review-store.js';

type Row=Record<string,any>;
type PeerRequest={peerMode?:FormalPeerMode;aiSelections?:Row;workflowReview?:{impact:{system:string};correctness:{system:string}};
  effectiveSystems?:FormalPeerSystems};
export const sameCompanyCodex='same_company_codex';
export type FormalPeerMode=typeof sameCompanyCodex;
export type FormalPeerSystems={correctness:string;peer:string};
export const formalPeerLabel='临时应急 · 同公司不同提示';

// The settings integration exports the authoritative selector. Until that
// change is present, use the same scoped preferences and override precedence.
export function captureFormalReviewAI(repository:string):Row{
  const selector=(settings as typeof settings&{captureFormalReviewAI?:(repository:string)=>Row}).captureFormalReviewAI;
  if(selector)return selector(repository);
  const role='formal_peer' as settings.AIRole;
  const overrides=settings.captureRoleAI([role],repository);
  const original=settings.captureRoleAI(overrides[role]?['reviewer','verifier_fact']:['reviewer','verifier_fact','verifier_impact'],repository);
  return overrides[role]?{...original,verifier_impact:overrides[role]}:original;
}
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
export function formalSeatPrompt(system:string,mode?:FormalPeerMode){
  if(!mode)return system;
  return 'CONTROLLING MODE FOR THIS ROUND: Temporary contingency · same company, distinct prompts (临时应急 · 同公司不同提示). Both seats in this round are OpenAI. Any instructions below referring to two different companies, a Moonshot seat, or cross-company publication eligibility are superseded for this round alone. Preserve each seat’s independent work, role, evidence, and original session. Identify conclusions as same-company contingency evidence.\n\n'+system;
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
  capturedCodexModels(wire,frames('stdout.ndjson'),{model:choice.model,effort:choice.effort});
  checkCodexSelected(thread,choice);
  const last=wire.findLast(row=>row.method==='turn/start')?.params;
  if(!system||!formalPeerNative(request,native)||hash(system)!==stage.systemSha256||starts.length!==1||start.baseInstructions!==system||
     start.model!==choice.model||canonical(start.config)!==canonical(choice.effort===null?undefined:{model_reasoning_effort:choice.effort})||start.sandbox!=='read-only'||
     start.approvalPolicy!=='never'||start.ephemeral!==true||canonical(start.dynamicTools)!=='[]'||thread.modelProvider!=='openai'||
     thread.sandbox?.networkAccess!==false||thread.sandbox?.type!=='readOnly'||thread.approvalPolicy!=='never'||
     binding.role!=='reviewer'||binding.inputManifestSha256!==stage.materialSha256||binding.sessionId!==native.sessionId||
     binding.threadId!==native.threadId||thread.thread?.sessionId!==native.sessionId||thread.thread?.id!==native.threadId||
     binding.turnIds.at(-1)!==native.turnId||canonical(read('reconciled-tools.json'))!=='[]'||
     last?.threadId!==native.threadId||last.model!==choice.model||(last.effort??null)!==choice.effort||last.approvalPolicy!=='never'||
     canonical(last.sandboxPolicy)!==canonical({type:'readOnly',networkAccess:false})||
     last.input?.length!==1||last.input[0].type!=='text'||typeof last.input[0].text!=='string'||hash(last.input[0].text)!==stage.inputSha256)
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
     await exists(join(directory,'capture-failure.json'))||await exists(join(directory,'native-tool-transports.json')))
    throw new Error('formal_original_impact_capture_unbound');
  const data:Record<string,Buffer>={};
  let size=0;
  for(const name of codexTurnCaptureFiles){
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
