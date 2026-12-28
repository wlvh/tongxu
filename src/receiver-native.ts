import {join,resolve} from 'node:path';
import {hash} from './snapshot.js';
import {canonical} from './comparison.js';
import {verifyNativeClaudeProject} from './live-claude-project.js';
import {verifyNativeAcpTurn} from './additional-cli.js';
import {nativeProjectInput} from './repair-native.js';
import type {ReceiverPlan} from './receiver.js';

type Row=Record<string,any>;
type ReadBlob=(sha:string)=>Buffer;
export function nativeReceiverSchema(input:Record<string,any>){
  const properties:Record<string,unknown>={};
  for(const [name,value] of Object.entries(input.responseShape)){
    properties[name]=name==='verdict'?{type:'string',enum:['ACCEPT_WITHIN_SCOPE','RETURN_FOR_WORK','INSUFFICIENT_EVIDENCE']}:
      name==='report'?{type:'string'}:
      name==='findings'?{type:'array',items:{type:'object',properties:{priority:{type:'integer',enum:[0,1,2]},description:{type:'string'}},
        required:['priority','description'],additionalProperties:false}}:
      {type:typeof value==='number'?'integer':'string',enum:[value]};
  }
  return {type:'object',properties,required:Object.keys(properties),additionalProperties:false};
}
export function nativeReceiverWorkspace(stage:string){return resolve(stage,'..','native-worktree');}

export function judgment(text: string, state: any): any {
  // Some supported native responses wrap the single JSON result in a Markdown
  // fence. Accept only a whole-output fence; never search prose for a result.
  const trimmed = text.trim(), fence = /^```(?:json)?\r?\n([\s\S]*)\r?\n```$/.exec(trimmed);
  let j: any; try { j = JSON.parse(fence ? fence[1]! : trimmed); } catch { throw new Error('receiver_invalid_json'); }
  const r = state.receiver;
  if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error('receiver_final_binding_or_judgment_invalid');
  if (j.schemaVersion !== (r.subject?2:1) || (r.subject?j.reviewedSubjectSha256!==r.subjectSha256:j.reviewedSubjectSha256!==undefined) || j.operation !== state.operation || j.judgmentId !== r.judgmentId || j.bindingHash !== r.bindingHash || !['ACCEPT_WITHIN_SCOPE', 'RETURN_FOR_WORK', 'INSUFFICIENT_EVIDENCE'].includes(j.verdict) || typeof j.report !== 'string' || !j.report.trim() || j.report.length > 128000 || !Array.isArray(j.findings) || j.findings.length > 30 || j.findings.some((x: any) => !x || typeof x !== 'object' || Array.isArray(x) || ![0, 1, 2].includes(x.priority) || typeof x.description !== 'string' || !x.description.trim()) || j.verdict === 'ACCEPT_WITHIN_SCOPE' && j.findings.some((x: any) => x.priority < 2)) throw new Error('receiver_final_binding_or_judgment_invalid');
  if(r.memberRefutationSha256?j.consumedMemberRefutation!==r.memberRefutationSha256:j.consumedMemberRefutation!==undefined)throw new Error('receiver_member_refutation_not_consumed');
  if (r.prerequisite ? j.consumedPrerequisite !== r.prerequisite.receiptSha256 : j.consumedPrerequisite !== undefined) throw new Error('receiver_prerequisite_not_consumed');
  if (r.integrationSha256 ? j.consumedIntegration !== r.integrationSha256 : j.consumedIntegration !== undefined) throw new Error('receiver_integration_not_consumed');
  if(j.consumedFormalComposition!==r.formalCompositionSha256)throw new Error('receiver_formal_composition_not_consumed');
  return { schemaVersion: j.schemaVersion,...(r.memberRefutationSha256?{consumedMemberRefutation:j.consumedMemberRefutation}:{}), ...(r.integrationSha256?{consumedIntegration:j.consumedIntegration}:{}),
    ...(r.formalCompositionSha256?{consumedFormalComposition:j.consumedFormalComposition}:{}),...(r.subject?{reviewedSubjectSha256:j.reviewedSubjectSha256}:{}), ...(r.prerequisite ? { consumedPrerequisite: j.consumedPrerequisite } : {}), operation: j.operation, judgmentId: j.judgmentId, bindingHash: j.bindingHash, verdict: j.verdict, report: j.report, findings: j.findings.map((x: any) => ({ priority: x.priority, description: x.description })) };
}

// Native captures contain the provider transcript, not a legacy completed.json.
// Verify the very same buffers that will be registered or have been loaded from
// the immutable queue. Never consult the currently configured executable.
export function verifyNativeReceiver(r:Row,p:ReceiverPlan,input:Buffer,system:Buffer,originals:Record<string,Buffer>,
    outcome:'reply'|'refusal'='reply'){
  const choice=p.ai?.roles.receiver,tool=choice?.tool??'claude',executable=choice?.executable??p.claudeExecutable;
  const logical=JSON.parse(input.toString()),binding=logical.binding;
  if(!p.nativeProject||!['claude','kimi'].includes(tool)||hash(input)!==r.inputSha256||hash(system)!==r.systemSha256||
     !p.workflowPrompt||p.workflowPrompt.system!==system.toString()||hash(canonical(p.workflowPrompt))!==r.promptAssemblySha256||
     binding.promptAssemblySha256!==r.promptAssemblySha256||binding.systemSha256!==r.systemSha256||
     binding.aiPreferencesSha256!==(p.ai?hash(canonical(p.ai)):undefined)||binding.judgmentId!==r.judgmentId||
     logical.bindingHash!==r.bindingHash||hash(canonical(binding))!==r.bindingHash||binding.materialSha256!==hash(canonical(logical.data))||
     r.directory!==join(p.store,'receiver-'+binding.operation))throw Error('receiver_original_input_or_tool_policy_changed');
  const read=(name:string)=>{const bytes=originals[name];if(!bytes)throw Error('receiver_original_bytes_missing');return bytes;};
  const json=(name:string)=>JSON.parse(read(name).toString());
  const capture=json('capture-status.json'),process=json('process.json'),identity=json('executable.json');
  if(originals['capture-failure.json']||capture.status!=='complete'||capture.failure!==null||
     ['stdin.ndjson','stdout.ndjson','stderr.txt'].some(name=>capture.files?.[name]!==hash(read(name)))||
     process.status!=='spawn_attempted'||!Number.isSafeInteger(process.pid)||process.pid<2||
     typeof identity.version!=='string'||!identity.version.trim())throw Error('receiver_original_bytes_changed');
  const directory=join(r.directory,tool),workspace=nativeReceiverWorkspace(directory);
  const model=choice?{model:choice.model,effort:choice.effort}:undefined;
  const checked=tool==='claude'?verifyNativeClaudeProject({directory,workspace,executable,choice:model,
    resolvedModel:choice?.resolvedModel??null,schema:nativeReceiverSchema(logical)},read,outcome):
    verifyNativeAcpTurn(read,workspace,'kimi',executable,model!,outcome);
  if(checked.input!==nativeProjectInput(system.toString(),input.toString()))
    throw Error('receiver_original_input_or_tool_policy_changed');
  return {finalText:checked.final,inputSha256:r.inputSha256,systemPromptSha256:r.systemSha256,
    model:checked.model,provider:checked.provider,sessionId:checked.sessionId,turnId:checked.turnId,observedAt:checked.observedAt,
    version:identity.version,evidenceSha256:hash(read('stdout.ndjson')),wireInputSha256:hash(checked.input)};
}

export function registeredNativeReceiver(r:Row,blob:ReadBlob,originals?:Record<string,Buffer>,outcome:'reply'|'refusal'='reply'){
  const bytes=blob(r.planSha256);
  if(hash(bytes)!==r.planSha256)throw Error('receiver_original_bytes_changed');
  const plan=JSON.parse(bytes.toString()) as ReceiverPlan;
  if(!plan.nativeProject)return null;
  if(hash(blob(r.promptAssemblySha256))!==r.promptAssemblySha256)throw Error('receiver_original_bytes_changed');
  const captured=originals??Object.fromEntries(Object.entries(r.blobs).map(([name,ref]:[string,any])=>{
    const bytes=blob(ref.sha256);
    if(hash(bytes)!==ref.sha256||bytes.length!==ref.bytes)throw Error('receiver_original_bytes_changed');
    return [name,bytes];
  }));
  const input=blob(r.inputSha256),receipt=verifyNativeReceiver(r,plan,input,blob(r.systemSha256),captured,outcome);
  if(r.judgment&&canonical(judgment(receipt.finalText,{operation:JSON.parse(input.toString()).binding.operation,receiver:r}))!==canonical(r.judgment))
    throw Error('receiver_saved_judgment_changed');
  if(r.invalidResult&&(hash(receipt.finalText)!==r.invalidResult.finalTextSha256||
     !captured['invalid-final.txt']?.equals(Buffer.from(receipt.finalText))))throw Error('receiver_original_bytes_changed');
  return receipt;
}
