import {join} from 'node:path';
import {lstatSync,readFileSync,readdirSync,realpathSync,writeFileSync} from 'node:fs';
import {readdir} from 'node:fs/promises';
import {canonical} from './comparison.js';
import {shaPattern,validBranchRef} from './contract.js';
import {readCodingWorkflowRevision} from './coding-workflow-source.js';
import {BoundedCodexSession,deliveryExplanationSchema,deliveryExplanationOutputSchema,readRepairSession} from './repair-native.js';
import {exists,projectRepairRepository,regular} from './repair-workspace.js';
import {hash,privateDirectory} from './snapshot.js';
import {writeFixed} from './project-work-runtime.js';
import {readCaptureGapOriginals} from './formal-capture-gap.js';
import type {CodingWorkflowPrompt} from './coding-workflow-source.js';
import type {RepairConfig} from './repair.js';
import type {Candidate} from './live-codex.js';

import type {WorkIntegrationCriteria} from './project-work-integration-preview.js';

type Material={
  work:string;issue:{number:number;title:string;url:string;body:string;bodySha256:string};
  candidate:Candidate;goal:string;workflowRevision:string;technicalEvidence:unknown;criteria?:WorkIntegrationCriteria;
};
type ExplanationTarget={issue:Pick<Material['issue'],'number'|'url'|'bodySha256'>;B?:string;target?:string;
  criteria?:WorkIntegrationCriteria;directCriteria?:WorkIntegrationCriteria;shared?:unknown};
type ExplanationRequest={material:Material;prompt:CodingWorkflowPrompt;boundOutput?:true};

function explanationRequest(material:Material,boundOutput?:true){
  return {input:canonical(boundOutput?{...material,candidateH:material.candidate.H}:material),
    schema:boundOutput?deliveryExplanationOutputSchema(material.candidate.H):deliveryExplanationSchema};
}
const safeFailure=(value:unknown):value is string=>typeof value==='string'&&/^[a-zA-Z0-9_]{1,100}$/.test(value);

async function failedBeforeLaunch(directory:string,requestSha256:string,attempt:number){
  const path=join(directory,'failed-before-native.json');
  if(!await exists(path))return null;
  const value=JSON.parse((await regular(path,4096)).toString());
  if(!safeFailure(value.reason)||
     canonical(value)!==canonical({requestSha256,attempt,phase:'before_native_launch',reason:value.reason})||
     await exists(join(directory,'native-launch-intent.json'))||
     await exists(join(directory,'native','launch.json'))||await exists(join(directory,'native','stdin.ndjson')))
    throw new Error('project_delivery_explanation_capture_changed');
  return value.reason as string;
}

const handshake=['initialize','initialized','account/read','config/read','account/rateLimits/read','thread/start','account/rateLimits/read'];
const notifications=new Set(['thread/started','thread/status/changed','account/updated','account/rateLimits/updated','remoteControl/status/changed']);

// The first usage call can fail before a thread binding exists. Reuse only
// fully closed metadata captures, with neither an input nor a send intent.
function endedBeforeInput(root:string,directory:string,requestSha256:string,attempt:number,request:ExplanationRequest){
  const native=join(directory,'native'),workspace=join(native,'workspace'),intent=join(directory,'native-launch-intent.json');
  const invalid=()=>new Error('project_delivery_explanation_capture_changed');
  const stat=lstatSync(intent);
  if(!stat.isFile()||stat.nlink!==1||stat.size>4096||realpathSync(intent)!==intent||
     readFileSync(intent,'utf8')!==canonical({requestSha256,attempt}))throw invalid();
  const required=['stdin.ndjson','stdout.ndjson','stderr.txt','launch.json','process.json','exit.json',
    'capture-status.json','executable.json','expected-requests.json'];
  const names=readdirSync(native).filter(name=>name!=='workspace');
  const allowed=new Set([...required,'effective-config.json','thread.json','binding.json','reconciled-tools.json','native-boundary-failure.json']);
  if(names.some(name=>!allowed.has(name))||required.some(name=>!names.includes(name))||
     !lstatSync(workspace).isDirectory()||realpathSync(workspace)!==workspace||readdirSync(workspace).length||
     names.reduce((size,name)=>size+lstatSync(join(native,name)).size,0)>24*1024*1024)throw invalid();
  const files=readCaptureGapOriginals(native,names);
  const read=(name:string)=>{
    const bytes=readFileSync(join(native,name));
    if(hash(bytes)!==files[name]?.sha256)throw invalid();
    return new TextDecoder('utf8',{fatal:true}).decode(bytes);
  };
  const json=(name:string)=>JSON.parse(read(name)),frames=(name:string)=>{
    const wire=read(name);
    if(wire&&!wire.endsWith('\n'))throw invalid();
    return wire.split('\n').filter(Boolean).map(line=>JSON.parse(line));
  };
  const launch=json('launch.json'),identity=json('executable.json'),exit=json('exit.json');
  const pid=json('process.json').pid;
  try{process.kill(-pid,0);throw invalid();}catch(error){if((error as NodeJS.ErrnoException).code!=='ESRCH')throw error;}
  const expected=json('expected-requests.json'),sent=frames('stdin.ndjson'),received=frames('stdout.ndjson');
  if(launch.status!=='launch_registered'||launch.cwd!==workspace||launch.command!==identity.path||
     !Number.isFinite(Date.parse(launch.startedAt))||!Number.isFinite(Date.parse(exit.at))||Date.parse(exit.at)<Date.parse(launch.startedAt)||
     !Array.isArray(expected)||!expected.length||expected.length>handshake.length||
     expected.some((row,i)=>row?.method!==handshake[i]||(i===1?'id' in row:row.id!==(i===0?1:i)))||
     sent.length<expected.length-1||canonical(sent)!==canonical(expected.slice(0,sent.length)))throw invalid();
  const ids=new Set(sent.filter(row=>Number.isSafeInteger(row.id)).map(row=>row.id));
  const replies=received.filter(row=>row&&Object.hasOwn(row,'id'));
  if(replies.length!==ids.size||new Set(replies.map(row=>row.id)).size!==ids.size||
     replies.some(row=>!ids.has(row.id)||'method' in row||Object.hasOwn(row,'result')===Object.hasOwn(row,'error'))||
     received.some(row=>!row||!Object.hasOwn(row,'id')&&!notifications.has(row.method)))throw invalid();
  const start=sent.find(row=>row.method==='thread/start'),thread=files['thread.json']?json('thread.json'):null;
  if(start&&(start.params?.cwd!==workspace||start.params.ephemeral!==true||start.params.approvalPolicy!=='never'||
     start.params.sandbox!=='read-only'||canonical(start.params.dynamicTools)!=='[]'||start.params.baseInstructions!==request.prompt.system)||
     thread&&(!start||canonical(replies.find(row=>row.id===start.id)?.result)!==canonical(thread)||
       thread.cwd!==workspace||thread.sandbox?.type!=='readOnly'||thread.sandbox.networkAccess!==false))throw invalid();
  if(files['binding.json']){
    const binding=json('binding.json');
    if(!thread||binding.run!==root||binding.role!=='reviewer'||binding.inputManifestSha256!==requestSha256||
       binding.workspace!==workspace||binding.promptSha256!==request.prompt.sha256||canonical(binding.turnIds)!=='[]'||
       canonical(binding.candidate)!==canonical(request.material.candidate)||thread.thread?.id!==binding.threadId||
       thread.thread?.sessionId!==binding.sessionId||canonical(json('reconciled-tools.json'))!=='[]')throw invalid();
  }
  const failure=files['native-boundary-failure.json']?json('native-boundary-failure.json'):null;
  if(failure&&(failure.stage!=='turn_rejected'||canonical(failure.turnIds)!=='[]'||typeof failure.reason!=='string'))throw invalid();
  const path=join(directory,'native-start-error.json');
  const diagnostic=lstatSync(path,{throwIfNoEntry:false});
  let reason=safeFailure(failure?.reason)?failure.reason:'native_input_not_started';
  if(diagnostic){
    if(!diagnostic.isFile()||diagnostic.nlink!==1||diagnostic.size>4096||realpathSync(path)!==path)throw invalid();
    const bytes=readFileSync(path,'utf8'),original=JSON.parse(bytes);
    if(!safeFailure(original.reason)||bytes!==canonical({requestSha256,attempt,reason:original.reason}))throw invalid();
    reason=original.reason;
  }
  return {files,reason};
}

async function explanationAttempt(root:string,requestSha256:string,request:ExplanationRequest){
  const retries=(await readdir(root)).filter(name=>name.startsWith('retry-'));
  const names=[root,...Array.from({length:retries.length},(_,i)=>join(root,'retry-'+(i+2)))];
  const preLaunchFailures:string[]=[],unsentNativeFailures:string[]=[],checkpoints:Array<()=>void>=[];
  const assertCurrent=()=>{for(const check of checkpoints)check();};
  for(const [i,directory] of names.entries()){
    await privateDirectory(directory,false);
    let reason=await failedBeforeLaunch(directory,requestSha256,i+1);
    const beforeLaunch=!!reason;
    if(!reason&&await exists(join(directory,'native-launch-intent.json'))){
      const read=()=>endedBeforeInput(root,directory,requestSha256,i+1,request);
      const original=(()=>{try{return read();}catch{return null;}})();
      if(original){
        reason=original.reason;
        checkpoints.push(()=>{
          if(canonical(read())!==canonical(original))throw new Error('project_delivery_explanation_capture_changed');
        });
      }
    }
    if(i===names.length-1)return {directory,number:i+1,reason,preLaunchFailures,unsentNativeFailures,assertCurrent};
    if(!reason)throw new Error('project_delivery_explanation_capture_changed');
    (beforeLaunch?preLaunchFailures:unsentNativeFailures).push(reason);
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
    const attempt=await explanationAttempt(directory,hash(bytes),request);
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
      ...(attempt.preLaunchFailures.length?{preLaunchFailures:attempt.preLaunchFailures}:{}),
      ...(attempt.unsentNativeFailures.length?{unsentNativeFailures:attempt.unsentNativeFailures}:{}),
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
  let attempt=1,capture=directory,assertUnsent=()=>{};
  if(await exists(directory)){
    const saved=(await regular(join(directory,'request.json'),512*1024)).toString(),original=JSON.parse(saved);
    const stable=({technicalEvidence,...binding}:Material)=>{
      const {recordedActions:_events,...evidence}=technicalEvidence as Record<string,unknown>;
      return {...binding,technicalEvidence:evidence};
    };
    if(saved!==canonical(original)||original.boundOutput!==true||canonical(original.prompt)!==canonical(prompt)||
       canonical(stable(original.material))!==canonical(stable(material)))throw new Error('project_delivery_explanation_capture_changed');
    const previous=await explanationAttempt(directory,hash(saved),original);
    if(!previous.reason)throw new Error('project_delivery_explanation_original_unknown');
    attempt=previous.number+1;capture=join(directory,'retry-'+attempt);request=original;bytes=saved;
    assertUnsent=previous.assertCurrent;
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
        assertUnsent();allowed();
        writeFileSync(join(capture,'native-launch-intent.json'),canonical({requestSha256,attempt}),{flag:'wx',mode:0o600});
        launching=true;
      },beforeTurn:check,beforeSendSync:()=>{assertUnsent();allowed();}
    });
  }catch(error){
    const cause=error as NodeJS.ErrnoException,code=cause.code??cause.message;
    const reason=safeFailure(code)?code:'native_start_failed';
    if(!launching){
      await writeFixed(join(capture,'failed-before-native.json'),canonical({requestSha256,attempt,phase:'before_native_launch',reason}));
    }else await writeFixed(join(capture,'native-start-error.json'),canonical({requestSha256,attempt,reason}));
    throw error;
  }
  onSession(session);
  try{await session.turn(input,candidate,schema);}
  finally{await session.close();}
}
