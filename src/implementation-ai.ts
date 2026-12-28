import {implementationFileBytes,implementationOutputBytes} from './implementation-capture.js';
import {implementationEditProfile} from './repair-edits.js';
import {projectFileMovesVersion,projectRepairToolsFor,regular,exists} from './repair-workspace.js';
import {captureRoleAI,currentAIPreferences,parseAIPreferences,type AIPreferenceSnapshot} from './ai-settings.js';
import {canonical} from './comparison.js';
import {join} from 'node:path';
import {modelChoice,codexThreadChoice,codexTurnChoice,capturedCodexModels,checkCodexSelected} from './ai-execution.js';
import {capturedExternalExecutable} from './external-executable.js';
import {recordedCodexApiAccount,codexSubscriptionProvider} from './live-codex.js';
import {assertWorkCurrent} from './project-work-current.js';
import {ExtraCliSession,readNativeAcpTurn} from './additional-cli.js';
import {openNativeClaudeProject,readNativeClaudeProject} from './live-claude-project.js';
import {isAdditionalProgram} from './ai-programs.js';
import type {AIRuntimeChoice} from './ai-settings.js';
import type {Candidate} from './live-codex.js';
import {assertRepairNotRevoked,registeredValidationTools,implementationOutputSchema,readRepairSession,verifyCapturedImplementationResume,type InterruptedImplementationCapture} from './repair-native.js';
import {hash} from './snapshot.js';
import {checkCapture} from './live-process.js';
type Row=Record<string,any>;
export type ImplementationAI=AIPreferenceSnapshot;
export type SupplementRecoveryReference={nativeDirectory:string;proofSha256:string;inputSha256:string;
  sessionId:string;capture:InterruptedImplementationCapture;reportWaitMs:number};

// A request for an owner decision ends the turn without granting coverage.
export function supplementOwnerDecision(result:Row,initialTreeSha256:string){
 return result.status==='owner_decision_required'&&result.report?.decision==='needs_owner'&&
   result.H1===null&&Array.isArray(result.changed)&&!result.changed.length&&
   typeof initialTreeSha256==='string'&&result.treeSha256===initialTreeSha256&&
   ['tests','testsDirectory','projectValidationCallId','testCandidateBinding','coveringCandidate','candidate','validationFailed']
     .every(field=>!Object.hasOwn(result,field));
}

export async function readImplementationNativeRuntime(directory:string,requested:string,request?:Row,plan?:Row,manifest?:Row){
 if(request&&plan&&manifest){
   const capture=await readExternalImplementation(request,plan,manifest,directory);
   if(capture) return {source:'native_configuration',requested,provider:capture.provider,model:capture.model,
      billingRoute:capture.billingRoute,effort:capture.effort,
      ...('permissionMode' in capture&&capture.permissionMode?{permissionMode:capture.permissionMode}:{})};
 }
 const effective=JSON.parse((await regular(join(directory,'native-project.json'))).toString());
 return {source:effective.source,requested,sandbox:effective.sandbox?.type,approvalPolicy:effective.approvalPolicy,
  ...(typeof effective.sandbox?.networkAccess==='boolean'?{networkAccess:effective.sandbox.networkAccess}:{}),
  ...(Array.isArray(effective.instructionSources)?{instructionSourceCount:effective.instructionSources.length}:{}),
  ...(effective.apiAccount?{serviceOrigin:effective.apiAccount.serviceOrigin}:{}),
  provider:effective.modelProvider,model:effective.model,billingRoute:effective.billingRoute};
}
export function parseImplementationAI(value:unknown,repository?:string){
 const snapshot=parseAIPreferences(value),choice=snapshot.roles.implementer;
 if(!choice||Object.keys(snapshot.roles).join()!=='implementer'||Object.keys(snapshot.errors??{}).length||
    repository&&snapshot.scope.repository.fullName.toLowerCase()!==repository.toLowerCase())
   throw new Error('ai_implementation_selection_invalid');
 return snapshot;
}
export function captureImplementationAI(repository:string){
 const choice=captureRoleAI(['implementer'],repository).implementer;if(!choice)return undefined;
 const value=currentAIPreferences(['implementer'])!;
 return parseImplementationAI({revision:value.revision,scope:{account:{id:value.scope.account.id},repository:{id:value.scope.repository.id,nodeId:value.scope.repository.nodeId,fullName:value.scope.repository.fullName}},roles:{implementer:choice},...(value.errors?{errors:value.errors}:{})},repository);
}
export function implementationChoice(request:Row,plan:Row,manifest?:Row){
 if(canonical(request.implementationAI??null)!==canonical(plan.implementationAI??null)||manifest&&canonical(manifest.implementationAI??null)!==canonical(request.implementationAI??null))throw new Error('implementation_original_model_changed');
 if(!request.implementationAI)return undefined;return parseImplementationAI(request.implementationAI).roles.implementer!;
}
export function implementationProjectFileToolsVersion(request:Row,manifest:Row){
 const version=manifest.projectFileToolsVersion;
 if(version===undefined)return undefined;
 if(version!==projectFileMovesVersion||request.workspaceRequest?.projectFiles!==true)throw new Error('implementation_edit_profile_changed');
 return projectFileMovesVersion;
}
export function implementationTools(request:Row,plan:Row,manifest:Row){
 return projectRepairToolsFor(implementationEditProfile(request,plan,manifest),request.workspaceRequest?.projectFiles,implementationProjectFileToolsVersion(request,manifest));
}
export const implementationPolicySource=(request:Row)=>request.workflowPrompt?'adopted_workflow' as const:'tongxu_implementation' as const;

function nativeImplementationInput(envelope:Row,request:Row,plan:Row,manifest:Row){
 const retained=request.retainedNative;
 if(envelope.rolePolicy?.source!==implementationPolicySource(request)||envelope.rolePolicy.text!==manifest.prompt.system||
    envelope.taskAndEvidence?.task?.issue?.bodySha256!==request.issue.bodySha256||
    envelope.taskAndEvidence.project?.candidateH!==plan.candidate.H||
    envelope.taskAndEvidence.project?.workspace!==plan.workspace||
    canonical(envelope.taskAndEvidence.continuationEvidence??null)!==canonical(request.continuation??null)||
    canonical(envelope.taskAndEvidence.retainedImplementation??null)!==
      canonical(retained?{changed:retained.changed,treeSha256:retained.treeSha256,originalOutcome:'interrupted'}:null))
   throw new Error('implementation_native_input_changed');
 return envelope.taskAndEvidence;
}
function externalImplementationChoice(request:Row,plan:Row,manifest:Row){
 const choice=implementationChoice(request,plan,manifest);
 return request.nativeExecution&&choice?.tool!=='codex'?choice:undefined;
}
function implementationAcpReport(text:string,H:string){
 const report=JSON.parse(text);
 if(!report||Object.keys(report).sort().join()!=='candidateH,decision,report'||report.candidateH!==H||
    !['implemented','no_change','needs_owner'].includes(report.decision)||typeof report.report!=='string'||!report.report.trim())
   throw new Error('implementation_complete_capture_required');
 return report;
}
const implementationAcpSchema=(H:string)=>({
 candidateH:H,decision:['implemented','no_change','needs_owner'],report:'complete text'
});
export async function openExternalImplementation(o:{commandApproval?:boolean;choice:AIRuntimeChoice;workspace:string;directory:string;system:string;rolePolicySource:ReturnType<typeof implementationPolicySource>;executionKind:string;candidateH:string;
  accountRoute:'subscription'|'existing_account';
  operation:string;inputManifestSha256:string;checkRunning():void;timeoutMs:number;
  beforeTurn():Promise<void>;beforeSendSync():void;dispatchGate<T>(effect:()=>T):T}){
 const checkRunning=()=>{assertRepairNotRevoked(o.operation);o.checkRunning();};
 const dispatchGate=<T>(send:()=>T)=>o.dispatchGate(()=>{assertRepairNotRevoked(o.operation);return send();});
 const envelope=(input:string,H:string)=>JSON.stringify({
   rolePolicy:{source:o.rolePolicySource,text:o.system},
   taskAndEvidence:JSON.parse(input),
   executionBinding:{role:'implementer',operation:hash(o.operation),inputManifestSha256:o.inputManifestSha256},
   responseInstruction:'Return one JSON object matching responseSchema, with the exact candidateH, one decision, and the complete report.',
   responseSchema:implementationAcpSchema(H)
 });
 if(o.choice.tool==='claude'){
   if(o.accountRoute!=='subscription')throw new Error('project_work_billing_route_unverified');
   const session=await openNativeClaudeProject({...o,checkRunning,dispatchGate,implementation:true,
     // The command reply is already inside the implementation queue transaction.
     checkCommand:()=>assertRepairNotRevoked(o.operation),executable:o.choice.executable,choice:modelChoice(o.choice),
     resolvedModel:o.choice.resolvedModel,schema:implementationOutputSchema(o.candidateH)});
   return {...session,async turn(input:string,candidate:Candidate){
     return implementationAcpReport(await session.turn(envelope(input,candidate.H)),candidate.H);
   }};
 }
 if(!isAdditionalProgram(o.choice.tool))throw new Error('ai_selected_provider_not_supported_by_operation');
 const session=await ExtraCliSession.open(o.choice.tool,o.choice.executable,o.directory,o.system,o.executionKind==='fixture',false,undefined,o.workspace,o.commandApproval?'implementation':false);
 try{
   session.rpc.useImplementationOutput();
   if(session.profile.auth!==o.accountRoute)throw new Error('project_work_billing_route_unverified');
   await session.select(modelChoice(o.choice));
 }catch(error){await session.close();throw error;}
 return {
   sessionId:session.session.sessionId as string,exercisedTools:[] as string[],
   close:()=>session.close(),
   currentCommandApproval(){
     const offer=session.currentCommandApproval();
     return offer?{...offer,reason:null}:null;
   },
   respondToCommandApproval:(digest:string,decision:'accept'|'decline')=>session.respondToAgyCommand(digest,decision),
   async turn(input:string,candidate:Candidate){
     const result=await session.prompt(envelope(input,candidate.H),o.timeoutMs,o.beforeSendSync,o.beforeTurn,dispatchGate,checkRunning);
     return implementationAcpReport(result.final,candidate.H);
   }
 };
}
async function readExternalImplementationCapture(request:Row,plan:Row,manifest:Row,directory:string,outcome:'reply'|'refusal',expectedInputSha256?:string){
 const choice=externalImplementationChoice(request,plan,manifest);
 if(!choice)return null;
 if(request.nativeExecution!=='inherit')throw new Error('ai_provider_native_restriction_unsupported');
 const selected=modelChoice(choice);
 const capture=choice.tool==='claude'?await readNativeClaudeProject({directory,workspace:plan.workspace,
   executable:choice.executable,choice:selected,resolvedModel:choice.resolvedModel,schema:implementationOutputSchema(plan.candidate.H)},outcome):
   isAdditionalProgram(choice.tool)?await readNativeAcpTurn(directory,plan.workspace,choice.tool,choice.executable,selected,outcome):null;
 if(!capture)throw new Error('ai_selected_provider_not_supported_by_operation');
 if(choice.tool!=='claude'&&capture.billingRoute!==(plan.billing?.mode==='selected_native_account'?'existing_account':'subscription'))
   throw new Error('project_work_billing_route_unverified');
 const envelope=JSON.parse(capture.input),logicalInput=nativeImplementationInput(envelope,request,plan,manifest);
 if(expectedInputSha256!==undefined&&hash(canonical(logicalInput))!==expectedInputSha256)
   throw new Error('implementation_native_input_changed');
 const {inputManifestSha256,...original}=manifest;
 if(canonical(original.request)!==canonical(request)||hash(canonical(original))!==inputManifestSha256||
    canonical(envelope.executionBinding)!==canonical({role:'implementer',operation:hash(join(request.workspaceRequest.executionRoot,'operation')),inputManifestSha256})||
    canonical(envelope.responseSchema)!==canonical(implementationAcpSchema(plan.candidate.H)))
   throw new Error('implementation_native_input_changed');
 return {...capture,logicalInput};
}
export async function readExternalImplementation(request:Row,plan:Row,manifest:Row,directory:string){
 const capture=await readExternalImplementationCapture(request,plan,manifest,directory,'reply');
 return capture&&{...capture,report:implementationAcpReport(capture.final,plan.candidate.H)};
}
export async function readExternalImplementationRefusal(request:Row,plan:Row,manifest:Row,directory:string,correctionInputSha256?:string){
 const capture=await readExternalImplementationCapture(request,plan,manifest,directory,'refusal',correctionInputSha256);
 return capture&&{reason:'native_model_refused' as const,message:capture.final,provider:capture.provider,model:capture.model,
   sessionId:capture.sessionId,turnId:capture.turnId,candidateH:plan.candidate.H,inputSha256:hash(capture.input),observedAt:capture.observedAt};
}
export async function readImplementationCapture(request:Row,plan:Row,manifest:Row,directory:string,operation:string){
 const native=await readExternalImplementation(request,plan,manifest,directory);
 if(!native)return readRepairSession(directory);
 if(operation!==join(request.workspaceRequest.executionRoot,'operation'))throw new Error('implementation_native_input_changed');
 return {binding:{role:'implementer',run:operation,sessionId:native.sessionId,inputManifestSha256:manifest.inputManifestSha256},
   turns:[{final:{text:JSON.stringify(native.report)}}]};
}
/** The original acknowledgement proves delivery even when the implementation
 * never returned a complete report. Approval and outcomes are checked by the
 * original consumer, independently of this observation. */
export async function readAcceptedNativeImplementation(state:Row){
 const fixed=state.plan,request=fixed?.request,operation=fixed?.operationRoot;
 if(!request?.nativeExecution||!request.continuation?.amendment||
    !['active_or_unknown','returned'].includes(state.phase)||state.firstInputContinuation||request.retainedNative)return null;
 const planBytes=await regular(fixed.path),plan=JSON.parse(planBytes.toString());
 const read=async(path:string)=>JSON.parse((await regular(path,16*1024*1024)).toString());
 const manifest=await read(join(operation,'input-manifest.json'));
 const {inputManifestSha256,...material}=manifest;
 if(hash(planBytes)!==fixed.sha256||manifest.planSha256!==fixed.sha256||
    canonical(manifest.request)!==canonical(request)||hash(canonical(material))!==inputManifestSha256||
    externalImplementationChoice(request,plan,manifest))return null;
 const directory=join(operation,'implementer');
 if(await exists(join(directory,'capture-status.json')))await checkCapture(directory);
 const binding=await read(join(directory,'binding.json')),inputs=await read(join(directory,'inputs.json'));
 if(binding.role!=='implementer'||binding.run!==operation||binding.workspace!==plan.workspace||
    binding.inputManifestSha256!==inputManifestSha256||binding.sourceKind!==(plan.executionKind??'native_capture')||
    canonical(binding.candidate)!==canonical(plan.candidate)||binding.turnIds.length!==1||inputs.length!==1||
    binding.promptSha256!==hash(JSON.stringify({system:manifest.prompt.system,inputs})))return null;
 const frames=async(name:string)=>(await regular(join(directory,name),implementationFileBytes(name,16*1024*1024))).toString().trim().split('\n').map(line=>JSON.parse(line));
 const sent=await frames('stdin.ndjson'),received=await frames('stdout.ndjson');
 const starts=sent.filter(frame=>frame.method==='thread/start');
 const prompts=sent.filter(frame=>frame.method==='turn/start');
 const replies=(id:unknown)=>received.filter(frame=>!frame.method&&frame.id===id);
 if(starts.length!==1||prompts.length!==1)return null;
 const thread=replies(starts[0].id),turn=replies(prompts[0].id),input=inputs[0];
 if(thread.length!==1||thread[0].error||thread[0].result?.thread?.id!==binding.threadId||
    thread[0].result?.thread?.sessionId!==binding.sessionId||typeof binding.sessionId!=='string'||
    prompts[0].params?.threadId!==binding.threadId||typeof input.input!=='string'||
    canonical(prompts[0].params?.input)!==canonical([{type:'text',text:input.input}])||
    canonical(input.subjectCandidate)!==canonical(plan.candidate)||
    canonical(input.schema)!==canonical(implementationOutputSchema(plan.candidate.H))||
    canonical(prompts[0].params.outputSchema)!==canonical(input.schema)||
    turn.length!==1||turn[0].error||turn[0].result?.turn?.id!==binding.turnIds[0])return null;
 await verifyImplementationModel(request,plan,manifest,directory);
 return {sessionId:binding.sessionId as string};
}
/** Frozen settings are proved against original wire replies, never today's UI. */
export async function verifyImplementationModel(request:Row,plan:Row,manifest:Row,directory:string,unsent=false,recovery?:SupplementRecoveryReference){
 const choice=implementationChoice(request,plan,manifest),tools=request.nativeExecution?[]:implementationTools(request,plan,manifest);
 if(externalImplementationChoice(request,plan,manifest)){
   if(unsent)throw new Error('implementation_native_acp_first_input_unverified');
   await readExternalImplementation(request,plan,manifest,directory);
   return tools;
 }
 const read=async(name:string)=>JSON.parse((await regular(join(directory,name),implementationFileBytes(name,16*1024*1024))).toString()),frames=async(name:string)=>(await regular(join(directory,name),implementationFileBytes(name,16*1024*1024))).toString().trim().split('\n').map(x=>JSON.parse(x));
 const sent=await frames('stdin.ndjson'),received=await frames('stdout.ndjson'),resumes=sent.filter(x=>x.method==='thread/resume'),
   starts=sent.filter(x=>x.method==='thread/start'||request.nativeExecution&&x.method==='thread/resume'),turns=sent.filter(x=>x.method==='turn/start');
 const selection=choice?await read('model-choice.json'):null,identity=choice?await read('executable.json'):null;
 if(request.nativeExecution){
  const start=starts[0], launch=await read('launch.json'), effective=await read('native-project.json');
  if(resumes.length){
   if(unsent&&!recovery||resumes.length!==1)throw new Error('implementation_native_execution_changed');
   const binding=await read('binding.json');
   const resumption=await read('implementation-resume.json');
   if(binding.nativeResumeReplyId!==resumes[0].id||
      canonical(resumption.interruption??null)!==canonical(recovery?.capture??request.retainedNative?.capture??null))
     throw new Error('implementation_native_execution_changed');
   await verifyCapturedImplementationResume(directory,binding,sent,await regular(join(directory,'stdout.ndjson'),implementationOutputBytes));
  }
  if((request.retainedNative||recovery)&&!resumes.length)throw new Error('implementation_native_execution_changed');
  const expected=request.nativeExecution==='inherit'?undefined:request.nativeExecution;
  const reply=received.filter(x=>!x.method&&x.id===start?.id);
  const configRequests=sent.filter(x=>x.method==='config/read'),accountRequests=sent.filter(x=>x.method==='account/read');
  const configReplies=received.filter(x=>!x.method&&x.id===configRequests[0]?.id);
  const accountReplies=received.filter(x=>!x.method&&x.id===accountRequests[0]?.id);
  const apiAccount=plan.billing?.mode==='selected_native_account'&&(!choice||choice.tool==='codex')?
   assertWorkCurrent({path:plan.billing.evidence,sha256:plan.billing.evidenceSha256},undefined,true).codexApiAccount:null;
  const routeCurrent=apiAccount?
   effective.billingRoute==='native_api_account'&&canonical(effective.apiAccount)===canonical(apiAccount)&&
     canonical(recordedCodexApiAccount(accountReplies[0]?.result,configReplies[0]?.result?.config,apiAccount))===canonical(apiAccount)&&
     reply[0]?.result?.modelProvider===apiAccount.provider:
   accountReplies[0]?.result?.account?.type==='chatgpt'&&effective.billingRoute==='chatgpt_subscription'&&
     codexSubscriptionProvider(configReplies[0]?.result?.config,reply[0]?.result?.modelProvider);
  if(starts.length!==1||canonical(launch.args)!==canonical(['app-server','--listen','stdio://'])||
     launch.cwd!==plan.workspace||start.params.cwd!==plan.workspace||start.params.sandbox!==expected||
     Object.hasOwn(start.params,'dynamicTools')&&(start.method!=='thread/start'||expected==='read-only'||!plan.project?.projectFiles||
       canonical(start.params.dynamicTools)!==canonical(registeredValidationTools))||
     ['environments','selectedCapabilityRoots','approvalPolicy','baseInstructions','developerInstructions'].some(key=>Object.hasOwn(start.params,key))||
     turns.length!==(unsent?0:1)||turns.some(turn=>Object.hasOwn(turn.params,'approvalPolicy')||Object.hasOwn(turn.params,'sandboxPolicy'))||
     reply.length!==1||configRequests.length!==1||configReplies.length!==1||accountRequests.length!==1||accountReplies.length!==1||
     !routeCurrent||effective.workspace!==plan.workspace||
     effective.requested!==expected||effective.source!==(expected?'project_user_preference':'native_configuration')||
     effective.modelProvider!==reply[0].result.modelProvider||effective.model!==reply[0].result.model||
     canonical(effective.sandbox)!==canonical(reply[0].result.sandbox)||
     canonical(effective.instructionSources)!==canonical(reply[0].result.instructionSources??[]))
    throw new Error('implementation_native_execution_changed');
  if(!unsent){
   const input=JSON.parse(turns[0].params.input[0].text);
   if(recovery){
     const binding=await read('binding.json');
     if(binding.sessionId!==recovery.sessionId||recovery.nativeDirectory!==directory||
        hash(canonical(input.taskAndEvidence))!==recovery.inputSha256||
        input.rolePolicy?.source!==implementationPolicySource(request)||
        input.rolePolicy?.text!==manifest.prompt.system||
        input.taskAndEvidence?.receipt!==request.id||
        input.taskAndEvidence?.requirementSha256!==request.continuation?.amendment?.inputSha256)
       throw new Error('implementation_native_input_changed');
   }else nativeImplementationInput(input,request,plan,manifest);
  }
 }else if(starts.length!==1||canonical(starts[0].params.dynamicTools)!==canonical(tools))throw new Error('implementation_edit_profile_changed');
 if(!choice)return tools;
 const requested=modelChoice(choice);if(starts.length!==1||(unsent?turns.length!==0:turns.length!==1)||!capturedExternalExecutable(identity.externalSelection,choice.executable)||identity.path!==choice.executable||canonical(selection.requested)!==canonical(requested))throw new Error('implementation_original_model_changed');
 if(!resumes.length)for(const [key,value] of Object.entries(codexThreadChoice(requested)))if(canonical(starts[0].params[key])!==canonical(value))throw new Error('implementation_original_model_changed');
 for(const turn of turns)for(const [key,value] of Object.entries(codexTurnChoice(requested)))if(canonical(turn.params[key])!==canonical(value))throw new Error('implementation_original_model_changed');
 const replies=received.filter(x=>!x.method&&x.id===starts[0].id);if(replies.length!==1||replies[0].error)throw new Error('implementation_original_model_changed');checkCodexSelected(replies[0].result,requested);capturedCodexModels(sent,received,requested);
 if(selection.actualModel!==replies[0].result.model||selection.actualEffort!==replies[0].result.reasoningEffort)throw new Error('implementation_original_model_changed');
 return tools;
}
