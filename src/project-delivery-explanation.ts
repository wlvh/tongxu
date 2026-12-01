import {join} from 'node:path';
import {writeFileSync} from 'node:fs';
import {readdir} from 'node:fs/promises';
import {canonical} from './comparison.js';
import {shaPattern,validBranchRef} from './contract.js';
import {readCodingWorkflowRevision} from './coding-workflow-source.js';
import {BoundedCodexSession,deliveryExplanationSchema,deliveryExplanationOutputSchema,readRepairSession} from './repair-native.js';
import {exists,projectRepairRepository,regular} from './repair-workspace.js';
import {hash,privateDirectory} from './snapshot.js';
import {writeFixed} from './project-work-runtime.js';
import type {RepairConfig} from './repair.js';
import type {Candidate} from './live-codex.js';

import type {WorkIntegrationCriteria} from './project-work-integration-preview.js';

type Material={
  work:string;issue:{number:number;title:string;url:string;body:string;bodySha256:string};
  candidate:Candidate;goal:string;workflowRevision:string;technicalEvidence:unknown;criteria?:WorkIntegrationCriteria;
};
type ExplanationTarget={issue:Pick<Material['issue'],'number'|'url'|'bodySha256'>;B?:string;target?:string;
  criteria?:WorkIntegrationCriteria;directCriteria?:WorkIntegrationCriteria;shared?:unknown};

function explanationRequest(material:Material,boundOutput?:true){
  return {input:canonical(boundOutput?{...material,candidateH:material.candidate.H}:material),
    schema:boundOutput?deliveryExplanationOutputSchema(material.candidate.H):deliveryExplanationSchema};
}

async function failedBeforeLaunch(directory:string,requestSha256:string,attempt:number){
  const path=join(directory,'failed-before-native.json');
  if(!await exists(path))return null;
  const value=JSON.parse((await regular(path,4096)).toString());
  if(typeof value.reason!=='string'||!/^[a-zA-Z0-9_]{1,100}$/.test(value.reason)||
     canonical(value)!==canonical({requestSha256,attempt,phase:'before_native_launch',reason:value.reason})||
     await exists(join(directory,'native-launch-intent.json'))||
     await exists(join(directory,'native','launch.json'))||await exists(join(directory,'native','stdin.ndjson')))
    throw new Error('project_delivery_explanation_capture_changed');
  return value.reason as string;
}

async function explanationAttempt(root:string,requestSha256:string){
  const retries=(await readdir(root)).filter(name=>name.startsWith('retry-'));
  const names=[root,...Array.from({length:retries.length},(_,i)=>join(root,'retry-'+(i+2)))];
  const failures:string[]=[];
  for(const [i,directory] of names.entries()){
    await privateDirectory(directory,false);
    const reason=await failedBeforeLaunch(directory,requestSha256,i+1);
    if(i===names.length-1)return {directory,number:i+1,reason,failures};
    if(!reason)throw new Error('project_delivery_explanation_capture_changed');
    failures.push(reason);
  }
  throw new Error('project_delivery_explanation_capture_changed');
}

export async function readProjectExplanation(directory:string,work:string,H:string,expected?:ExplanationTarget,legacy=false,clarification?:string){
  if(!await exists(directory))return null;
  try{
    const bytes=await regular(join(directory,'request.json'),1024*1024);
    const request=JSON.parse(bytes.toString());
    const {material,prompt}=request,candidate=material.candidate;
    if(material.work!==work||candidate.H!==H||prompt.use!=='delivery_explanation')
      throw new Error('project_delivery_explanation_capture_changed');
    if(clarification){
      const evidence=material.technicalEvidence,tested=evidence?.tested,binding=evidence?.testCandidateBinding;
      if(evidence?.validationRequest!==clarification||evidence.H1!==null||evidence.coveringCandidate!==H||
          tested?.passed!==true||binding?.candidate?.H!==H||!(/^[a-f0-9]{64}$/).test(tested.testPlanSha256)||
          tested.testPlanSha256!==binding.testPlanSha256)
        throw new Error('project_delivery_explanation_capture_changed');
    }
    if(expected?.criteria){
      const evidence=material.technicalEvidence;
      if(canonical(evidence?.combination?.criteria??null)!==canonical(expected.criteria)||
         evidence?.tested?.testPlanSha256!==expected.criteria.testPlanSha256||evidence.tested.passed!==true)
        throw new Error('project_delivery_explanation_capture_changed');
    }
    if(expected?.shared&&canonical(material.technicalEvidence?.combination?.shared)!==canonical(expected.shared))
      throw new Error('project_delivery_explanation_capture_changed');
    const direct=expected?.directCriteria??(material.criteria as WorkIntegrationCriteria|undefined);
    if(direct){
      const evidence=material.technicalEvidence,binding=evidence?.testCandidateBinding;
      if(canonical(material.criteria)!==canonical(direct)||material.goal!==direct.requirements.goal||
         evidence?.validationRequest!==direct.requestId||evidence.tested?.passed!==true||
         evidence.tested.testPlanSha256!==direct.testPlanSha256||canonical(binding?.candidate)!==canonical(candidate)||
         binding.testPlanSha256!==direct.testPlanSha256)
        throw new Error('project_delivery_explanation_capture_changed');
    }
    // The local capture uses the implementation's candidate label. The
    // scoped work and its fixed Issue identify the project repository.
    if(expected&&(candidate.kind!=='local-git'||candidate.repository!==projectRepairRepository||candidate.pr!==null||
       material.issue?.number!==expected.issue.number||material.issue.url!==expected.issue.url||
       typeof material.issue.body!=='string'||material.issue.bodySha256!==expected.issue.bodySha256||
       hash(material.issue.body)!==expected.issue.bodySha256))throw new Error('project_delivery_explanation_capture_changed');
    if(expected&&(expected.B!==undefined&&candidate.B!==expected.B||expected.target!==undefined&&candidate.target!==expected.target)){
      if(!legacy||bytes.toString()!==canonical(request)||typeof candidate.B!=='string'||!shaPattern.test(candidate.B)||!validBranchRef(candidate.target)||
         typeof material.goal!=='string'||
         !Object.hasOwn(material,'technicalEvidence')||typeof prompt.system!=='string'||hash(prompt.system)!==prompt.sha256||
         !shaPattern.test(prompt.revision??'')||prompt.revision!==material.workflowRevision||
         (request.boundOutput!==undefined&&request.boundOutput!==true))throw new Error('project_delivery_explanation_capture_changed');
      return null;
    }
    const attempt=await explanationAttempt(directory,hash(bytes));
    if(attempt.reason&&!legacy)return {state:'ready_to_retry' as const,H,reason:attempt.reason,failedAttempts:attempt.number};
    const {input,schema}=explanationRequest(request.material,request.boundOutput),native=join(attempt.directory,'native');
    const parsed=await readRepairSession(native);
    const inputs=JSON.parse((await regular(join(native,'inputs.json'),1024*1024)).toString());
    const outcome=JSON.parse(parsed.turns[0]?.final?.text??'null');
    const wire=(await regular(join(native,'stdin.ndjson'),16*1024*1024)).toString().trim().split('\n').map(line=>JSON.parse(line));
    const sent=wire.filter(line=>line.method==='turn/start');
    if(sent.length!==1||canonical(sent[0].params.input)!==canonical([{type:'text',text:input}])||
      canonical(sent[0].params.outputSchema)!==canonical(schema)||
      parsed.binding.run!==directory||parsed.binding.role!=='reviewer'||parsed.binding.inputManifestSha256!==hash(canonical(request))||
      parsed.turns.length!==1||canonical(inputs.map((i:any)=>[i.input,i.subjectCandidate,i.schema]))!==
        canonical([[input,request.material.candidate,schema]])||
      outcome?.candidateH!==H||typeof outcome.report!=='string'||!outcome.report.trim())throw new Error('project_delivery_explanation_capture_changed');
    return {state:'returned' as const,H,report:outcome.report,sessionId:parsed.binding.sessionId,
      workflowRevision:request.prompt.revision,promptSha256:request.prompt.sha256,executionKind:parsed.binding.sourceKind,
      ...(attempt.failures.length?{preLaunchFailures:attempt.failures}:{}),
      ...(direct?{criteria:direct}:{})};
  }catch{
    return {state:'pending_or_unknown' as const,H};
  }
}

export async function runProjectExplanation(directory:string,material:Material,config:RepairConfig,check:()=>Promise<void>,allowed:()=>void,onSession:(s:BoundedCodexSession)=>void){
  const source=await readCodingWorkflowRevision(material.workflowRevision),prompt=source.prompt('delivery_explanation'),candidate=material.candidate;
  if(prompt.revision!==material.workflowRevision)throw new Error('project_delivery_explanation_workflow_unavailable');
  let request={material,prompt,boundOutput:true as const},bytes=canonical(request);
  if(Buffer.byteLength(bytes)>512*1024)throw new Error('project_delivery_explanation_material_limit');
  await check();
  let attempt=1,capture=directory;
  if(await exists(directory)){
    const saved=(await regular(join(directory,'request.json'),512*1024)).toString(),original=JSON.parse(saved);
    const stable=({technicalEvidence,...binding}:Material)=>{
      const {recordedActions:_events,...evidence}=technicalEvidence as Record<string,unknown>;
      return {...binding,technicalEvidence:evidence};
    };
    if(saved!==canonical(original)||original.boundOutput!==true||canonical(original.prompt)!==canonical(prompt)||
       canonical(stable(original.material))!==canonical(stable(material)))throw new Error('project_delivery_explanation_capture_changed');
    const previous=await explanationAttempt(directory,hash(saved));
    if(!previous.reason)throw new Error('project_delivery_explanation_original_unknown');
    attempt=previous.number+1;capture=join(directory,'retry-'+attempt);request=original;bytes=saved;
  }
  // Exclusive directory creation claims only this positively unsent attempt.
  // A controller death or missing receipt leaves the current attempt unknown.
  await privateDirectory(capture,true);
  if(attempt===1)await writeFixed(join(directory,'request.json'),bytes);
  const requestSha256=hash(bytes),{input,schema}=explanationRequest(request.material,request.boundOutput);
  let launching=false,session:BoundedCodexSession;
  try{
    session=await BoundedCodexSession.start({
      executable:config.codexExecutable,directory:join(capture,'native'),operation:directory,candidate,role:'reviewer',
      system:prompt.system,inputManifestSha256:requestSha256,scopeSource:config.scopeSource,
      arrangementSource:'Read-only delivery explanation of the exact tested project candidate',disabledMcpServers:config.disabledMcpServers,
      allowedInstructionSources:config.allowedInstructionSources,timeoutMs:config.timeoutMs,executionKind:config.executionKind??'native_capture',
      beforeNativeLaunch:()=>{
        allowed();
        writeFileSync(join(capture,'native-launch-intent.json'),canonical({requestSha256,attempt}),{flag:'wx',mode:0o600});
        launching=true;
      },beforeTurn:check,beforeSendSync:allowed
    });
  }catch(error){
    if(!launching){
      const cause=error as NodeJS.ErrnoException,code=cause.code??cause.message;
      const reason=typeof code==='string'&&/^[a-zA-Z0-9_]{1,100}$/.test(code)?code:'native_start_failed';
      await writeFixed(join(capture,'failed-before-native.json'),canonical({requestSha256,attempt,phase:'before_native_launch',reason}));
    }
    throw error;
  }
  onSession(session);
  try{await session.turn(input,candidate,schema);}
  finally{await session.close();}
}
