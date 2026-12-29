import {readFile,writeFile} from 'node:fs/promises';
import {readCodingWorkflowSource} from '../../src/coding-workflow-source.js';
import type {ReceiverPlan} from '../../src/receiver.js';

/** Adapt only the local Claude protocol double to the native checkout contract. */
export async function nativeClaudeFixture(plan:ReceiverPlan){
  const program=await readFile(plan.claudeExecutable,'utf8');
  await writeFile(plan.claudeExecutable,program
    .replace('--session-id\');process.exit','--session-id --json-schema\');process.exit')
    .replace("session_state:'idle'","session_state:'idle',models:[{value:'explicit-fixture'}],account:{apiProvider:'firstParty',tokenSource:'none'}")
    .replace('const x=JSON.parse(m.message.content);','const x=JSON.parse(m.message.content).taskAndEvidence;')
    .replace("stop_reason:'end_turn',result:formatted","stop_reason:mode==='refused'?'refusal':'end_turn',structured_output:judgment,result:mode==='refused'?'The fixture agent declined this original request.':formatted"));
}
export async function nativePlan(plan:ReceiverPlan){
  const workflowPrompt=(await readCodingWorkflowSource()).prompt('integration_acceptance');
  return {...plan,nativeProject:true as const,workflowRevision:workflowPrompt.revision,workflowPrompt,timeoutMs:2_700_000};
}
