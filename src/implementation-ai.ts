import {implementationEditProfile} from './repair-edits.js';
import {projectFileMovesVersion,projectRepairToolsFor,regular} from './repair-workspace.js';
import {captureRoleAI,currentAIPreferences,parseAIPreferences,type AIPreferenceSnapshot} from './ai-settings.js';
import {canonical} from './comparison.js';
import {join} from 'node:path';
import {modelChoice,codexThreadChoice,codexTurnChoice,capturedCodexModels,checkCodexSelected} from './ai-execution.js';
import {capturedExternalExecutable} from './external-executable.js';
import {codexSubscriptionProvider} from './live-codex.js';
type Row=Record<string,any>;
export type ImplementationAI=AIPreferenceSnapshot;
export async function readImplementationNativeRuntime(directory:string,requested:string){
 const effective=JSON.parse((await regular(join(directory,'native-project.json'))).toString());
 return {source:effective.source,requested,sandbox:effective.sandbox?.type,approvalPolicy:effective.approvalPolicy,
  provider:effective.modelProvider,model:effective.model,billingRoute:effective.billingRoute};
}
export function parseImplementationAI(value:unknown,repository?:string){
 const snapshot=parseAIPreferences(value),choice=snapshot.roles.implementer;
 if(!choice||Object.keys(snapshot.roles).join()!=='implementer'||Object.keys(snapshot.errors??{}).length||choice.tool!=='codex'||repository&&snapshot.scope.repository.fullName.toLowerCase()!==repository.toLowerCase())throw new Error('ai_implementation_selection_invalid');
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
/** Frozen settings are proved against original wire replies, never today's UI. */
export async function verifyImplementationModel(request:Row,plan:Row,manifest:Row,directory:string,unsent=false){
 const choice=implementationChoice(request,plan,manifest),tools=request.nativeExecution?[]:implementationTools(request,plan,manifest);
 const read=async(name:string)=>JSON.parse((await regular(join(directory,name),16*1024*1024)).toString()),frames=async(name:string)=>(await regular(join(directory,name),16*1024*1024)).toString().trim().split('\n').map(x=>JSON.parse(x));
 const sent=await frames('stdin.ndjson'),received=await frames('stdout.ndjson'),starts=sent.filter(x=>x.method==='thread/start'),turns=sent.filter(x=>x.method==='turn/start');
 const selection=choice?await read('model-choice.json'):null,identity=choice?await read('executable.json'):null;
 if(request.nativeExecution){
  const start=starts[0], launch=await read('launch.json'), effective=await read('native-project.json');
  const expected=request.nativeExecution==='inherit'?undefined:request.nativeExecution;
  const reply=received.filter(x=>!x.method&&x.id===start?.id);
  const configRequests=sent.filter(x=>x.method==='config/read'),accountRequests=sent.filter(x=>x.method==='account/read');
  const configReplies=received.filter(x=>!x.method&&x.id===configRequests[0]?.id);
  const accountReplies=received.filter(x=>!x.method&&x.id===accountRequests[0]?.id);
  if(starts.length!==1||canonical(launch.args)!==canonical(['app-server','--listen','stdio://'])||
     launch.cwd!==plan.workspace||start.params.cwd!==plan.workspace||start.params.sandbox!==expected||
     ['dynamicTools','environments','selectedCapabilityRoots','approvalPolicy','baseInstructions','developerInstructions'].some(key=>Object.hasOwn(start.params,key))||
     turns.length!==(unsent?0:1)||turns.some(turn=>Object.hasOwn(turn.params,'approvalPolicy')||Object.hasOwn(turn.params,'sandboxPolicy'))||
     reply.length!==1||configRequests.length!==1||configReplies.length!==1||accountRequests.length!==1||accountReplies.length!==1||
     accountReplies[0].result?.account?.type!=='chatgpt'||effective.billingRoute!=='chatgpt_subscription'||
     !codexSubscriptionProvider(configReplies[0].result?.config,reply[0].result?.modelProvider)||effective.workspace!==plan.workspace||
     effective.requested!==expected||effective.source!==(expected?'project_user_preference':'native_configuration')||
     effective.modelProvider!==reply[0].result.modelProvider||effective.model!==reply[0].result.model||
     canonical(effective.sandbox)!==canonical(reply[0].result.sandbox)||
     canonical(effective.instructionSources)!==canonical(reply[0].result.instructionSources??[]))
    throw new Error('implementation_native_execution_changed');
  if(!unsent){
   const input=JSON.parse(turns[0].params.input[0].text);
   if(input.rolePolicy?.source!=='adopted_workflow'||input.rolePolicy.text!==manifest.prompt.system||
      input.taskAndEvidence?.task?.issue?.bodySha256!==request.issue.bodySha256||
      input.taskAndEvidence.project?.candidateH!==plan.candidate.H||
      input.taskAndEvidence.project?.workspace!==plan.workspace||
      canonical(input.taskAndEvidence.continuationEvidence??null)!==canonical(request.continuation??null))
    throw new Error('implementation_native_input_changed');
  }
 }else if(starts.length!==1||canonical(starts[0].params.dynamicTools)!==canonical(tools))throw new Error('implementation_edit_profile_changed');
 if(!choice)return tools;
 const requested=modelChoice(choice);if(starts.length!==1||(unsent?turns.length!==0:turns.length!==1)||!capturedExternalExecutable(identity.externalSelection,choice.executable)||identity.path!==choice.executable||canonical(selection.requested)!==canonical(requested))throw new Error('implementation_original_model_changed');
 for(const [key,value] of Object.entries(codexThreadChoice(requested)))if(canonical(starts[0].params[key])!==canonical(value))throw new Error('implementation_original_model_changed');
 for(const turn of turns)for(const [key,value] of Object.entries(codexTurnChoice(requested)))if(canonical(turn.params[key])!==canonical(value))throw new Error('implementation_original_model_changed');
 const replies=received.filter(x=>!x.method&&x.id===starts[0].id);if(replies.length!==1||replies[0].error)throw new Error('implementation_original_model_changed');checkCodexSelected(replies[0].result,requested);capturedCodexModels(sent,received,requested);
 if(selection.actualModel!==replies[0].result.model||selection.actualEffort!==replies[0].result.reasoningEffort)throw new Error('implementation_original_model_changed');
 return tools;
}
