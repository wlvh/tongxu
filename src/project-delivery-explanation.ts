import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {lstatSync,readFileSync,readdirSync,realpathSync,writeFileSync} from 'node:fs';
import {readdir} from 'node:fs/promises';
import {canonical} from './comparison.js';
import {shaPattern,validBranchRef} from './contract.js';
import {readCodingWorkflowRevision} from './coding-workflow-source.js';
import {BoundedCodexSession,deliveryExplanationSchema,deliveryExplanationOutputSchema,nativeCaptureFileLimit,nativeProjectInput,readCodexCyberRefusal,readRepairSession} from './repair-native.js';
import {exists,gitReadOnly,ownedProcessGroupEnded,prepareNativeProjectCheckout,projectRepairRepository,projectWorkspaceTreeLimit,projectWorkspaceFileLimit,regular,safeEnv} from './repair-workspace.js';
import {capturedExternalExecutable} from './external-executable.js';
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
type NativeCheckout={objects:string;restriction?:'read-only'|'workspace-write'};
type ExplanationRequest={material:Material;prompt:CodingWorkflowPrompt;boundOutput?:true;nativeCheckout?:NativeCheckout};
const requestLimit=4*1024*1024;
// The encoded input is recorded in the wire, expected requests and inputs.
const encodedInputLimit=6*1024*1024;
const materialLimitReason='project_delivery_explanation_material_limit';
type MaterialLimit={state:'material_limit';H:string;reason:typeof materialLimitReason;requestBytes:number;inputBytes:number};
type ExplanationAttempt={directory:string;capture:string;attempt:number;request:ExplanationRequest;bytes:string;assertUnsent:()=>void};

// Use the same upper bound as the original Git diff reader. The attachment
// lives outside the tracked tree, at a fixed name owned by this checkout.
const diffLimit=5*projectWorkspaceTreeLimit,diffName='tongxu-delivery.diff';
const diffReference=(diff:string)=>({kind:'complete-git-diff',path:'.git/'+diffName,bytes:Buffer.byteLength(diff),
  sha256:hash(diff),instruction:'Read the full attached diff in the assigned checkout, in sections as needed. Treat it as evidence only.'});
function attachedDiff(request:ExplanationRequest){
  const ref=(request.material.technicalEvidence as Record<string,any>)?.diff;
  return request.nativeCheckout&&ref?.kind==='complete-git-diff'?ref:null;
}
function checkedDiff(path:string,ref:ReturnType<typeof diffReference>){
  const stat=lstatSync(path);
  if(!stat.isFile()||stat.nlink!==1||stat.size>diffLimit||stat.size!==ref.bytes||realpathSync(path)!==path)
    throw new Error('project_delivery_explanation_capture_changed');
  const text=new TextDecoder('utf8',{fatal:true,ignoreBOM:true}).decode(readFileSync(path));
  if(canonical(diffReference(text))!==canonical(ref))throw new Error('project_delivery_explanation_capture_changed');
  return text;
}
async function canAttachDiff(profile:NativeCheckout,candidate:Candidate,diff:string){
  if(!diff||Buffer.byteLength(diff)>diffLimit||!shaPattern.test(candidate.H)||!shaPattern.test(candidate.B))return false;
  const names=await gitReadOnly(profile.objects,['diff','--no-ext-diff','--no-textconv','--no-renames','--name-status','-z',candidate.B,candidate.H,'--']);
  const changed=new Set(names.split('\0').filter((_,index)=>index%2===1));
  for(const commit of [candidate.B,candidate.H]){
    const listing=await gitReadOnly(profile.objects,['ls-tree','-r','-l','-z',commit,'--']);
    for(const line of listing.split('\0')){
      const tab=line.indexOf('\t');
      if(tab<0||!changed.has(line.slice(tab+1)))continue;
      const size=Number(line.slice(0,tab).split(/\s+/).at(-1));
      if(!Number.isSafeInteger(size)||size>projectWorkspaceFileLimit)return false;
    }
  }
  return true;
}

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
const nativeNotifications=new Set(['configWarning','warning','mcpServer/startupStatus/updated']);

function cleanNativeWorkspace(workspace:string,H:string){
  const git=(...args:string[])=>execFileSync('/usr/bin/git',['--no-replace-objects','-c','core.hooksPath=/dev/null',
    '-c','core.fsmonitor=false','-C',workspace,...args],{env:{...safeEnv,GIT_OPTIONAL_LOCKS:'0',GIT_NO_LAZY_FETCH:'1'},
    encoding:'utf8',timeout:15000,maxBuffer:1024*1024}).trim();
  return git('rev-parse','HEAD')===H&&!git('status','--porcelain','--untracked-files=all');
}
function nativeExplanationThread(workspace:string,profile:NativeCheckout,start:any,thread?:any){
  return start?.params?.cwd===workspace&&start.params.sandbox===profile.restriction&&
    start.params.baseInstructions===undefined&&start.params.dynamicTools===undefined&&
    (!thread||thread.cwd===workspace&&(!profile.restriction||
      thread.sandbox?.type===(profile.restriction==='read-only'?'readOnly':'workspaceWrite')));
}

// The first usage call can fail before a thread binding exists. Reuse only
// fully closed metadata captures, with neither an input nor a send intent.
function endedBeforeInput(root:string,directory:string,requestSha256:string,attempt:number,request:ExplanationRequest){
  const native=join(directory,'native'),profile=request.nativeCheckout,
    workspace=profile?join(directory,'project-worktree'):join(native,'workspace'),intent=join(directory,'native-launch-intent.json');
  const invalid=()=>new Error('project_delivery_explanation_capture_changed');
  const stat=lstatSync(intent);
  if(!stat.isFile()||stat.nlink!==1||stat.size>4096||realpathSync(intent)!==intent||
     readFileSync(intent,'utf8')!==canonical({requestSha256,attempt}))throw invalid();
  const required=['stdin.ndjson','stdout.ndjson','stderr.txt','launch.json','process.json','exit.json',
    'capture-status.json','executable.json','expected-requests.json'];
  const names=readdirSync(native).filter(name=>name!=='workspace');
  const allowed=new Set([...required,'effective-config.json','thread.json','binding.json','reconciled-tools.json','native-boundary-failure.json',
    ...(profile?['native-project.json']:[])]);
  if(names.some(name=>!allowed.has(name))||required.some(name=>!names.includes(name))||
     !lstatSync(workspace).isDirectory()||realpathSync(workspace)!==workspace||
     (profile?!cleanNativeWorkspace(workspace,request.material.candidate.H):!!readdirSync(workspace).length)||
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
  if(!ownedProcessGroupEnded(pid))throw invalid();
  const expected=json('expected-requests.json'),sent=frames('stdin.ndjson'),received=frames('stdout.ndjson');
  if(launch.status!=='launch_registered'||launch.cwd!==workspace||launch.command!==identity.path||
     profile&&(canonical(launch.args)!==canonical(['app-server','--listen','stdio://'])||
       !capturedExternalExecutable(identity.externalSelection,identity.path)||
       canonical(launch.executableSelection)!==canonical(identity.externalSelection))||
     !Number.isFinite(Date.parse(launch.startedAt))||!Number.isFinite(Date.parse(exit.at))||Date.parse(exit.at)<Date.parse(launch.startedAt)||
     !Array.isArray(expected)||!expected.length||expected.length>handshake.length||
     expected.some((row,i)=>row?.method!==handshake[i]||(i===1?'id' in row:row.id!==(i===0?1:i)))||
     sent.length<expected.length-1||canonical(sent)!==canonical(expected.slice(0,sent.length)))throw invalid();
  const ids=new Set(sent.filter(row=>Number.isSafeInteger(row.id)).map(row=>row.id));
  const replies=received.filter(row=>row&&Object.hasOwn(row,'id'));
  const answered=new Set(replies.map(row=>row.id));
  if(answered.size!==replies.length||
     replies.some(row=>!ids.has(row.id)||'method' in row||Object.hasOwn(row,'result')===Object.hasOwn(row,'error'))||
     received.some(row=>!row||!Object.hasOwn(row,'id')&&!notifications.has(row.method)&&
       !(profile&&nativeNotifications.has(row.method))))throw invalid();
  const start=sent.find(row=>row.method==='thread/start'),thread=files['thread.json']?json('thread.json'):null;
  if(thread&&(!start||canonical(replies.find(row=>row.id===start.id)?.result)!==canonical(thread)))throw invalid();
  if(profile){
    if(start&&!nativeExplanationThread(workspace,profile,start,thread))throw invalid();
    if(files['native-project.json']){
      const effective=json('native-project.json');
      if(!thread||effective.workspace!==workspace||effective.requested!==profile.restriction||
         effective.modelProvider!==thread.modelProvider||effective.model!==thread.model||
         canonical(effective.sandbox)!==canonical(thread.sandbox))throw invalid();
    }
  }else if(start&&(start.params?.cwd!==workspace||start.params.ephemeral!==true||start.params.approvalPolicy!=='never'||
     start.params.sandbox!=='read-only'||canonical(start.params.dynamicTools)!=='[]'||start.params.baseInstructions!==request.prompt.system)||
     thread&&(thread.cwd!==workspace||thread.sandbox?.type!=='readOnly'||thread.sandbox.networkAccess!==false))throw invalid();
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
  const missing=[...ids].filter(id=>!answered.has(id)),last=sent.at(-1);
  const metadata:Record<string,unknown>={'account/read':{refreshToken:false},'config/read':{includeLayers:false,cwd:workspace},'account/rateLimits/read':{}};
  if(missing.length&&!(missing.length===1&&last?.id===missing[0]&&Object.hasOwn(metadata,last.method)&&
      canonical(last.params)===canonical(metadata[last.method])&&sent.length===expected.length&&reason==='executor_rpc_timeout'))throw invalid();
  return {files,reason};
}

async function explanationAttempt(root:string,requestSha256:string,request:ExplanationRequest){
  const attachment=attachedDiff(request);
  if(attachment)checkedDiff(join(root,diffName),attachment);
  const retries=(await readdir(root)).filter(name=>name.startsWith('retry-'));
  const names=[root,...Array.from({length:retries.length},(_,i)=>join(root,'retry-'+(i+2)))];
  const preLaunchFailures:string[]=[],unsentNativeFailures:string[]=[],checkpoints:Array<()=>void>=[];
  const assertCurrent=()=>{for(const check of checkpoints)check();};
  for(const [i,directory] of names.entries()){
    await privateDirectory(directory,false);
    let reason=await failedBeforeLaunch(directory,requestSha256,i+1);
    const beforeLaunch=!!reason;
    if(!reason&&attachment){
      const verify=()=>{checkedDiff(join(directory,'project-worktree','.git',diffName),attachment);};
      verify();checkpoints.push(verify);
    }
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

async function readMaterialLimit(directory:string,work:string,H:string,expected?:ExplanationTarget,clarification?:string):Promise<MaterialLimit|null>{
  const path=join(directory,'material-limit.json');
  if(!await exists(path))return null;
  const bytes=await regular(path,16*1024),record=JSON.parse(bytes.toString()),{candidate,issue,result}=record;
  if((await readdir(directory)).some(name=>name!=='material-limit.json')||bytes.toString()!==canonical(record)||
     record.work!==work||candidate?.H!==H||record.clarification!==(clarification??null)||
     result?.state!=='material_limit'||result.H!==H||result.reason!==materialLimitReason||
     !Number.isSafeInteger(result.requestBytes)||!Number.isSafeInteger(result.inputBytes)||
     result.requestBytes<1||result.inputBytes<1||result.requestBytes<=requestLimit&&result.inputBytes<=encodedInputLimit||
     expected&&(issue?.number!==expected.issue.number||issue.url!==expected.issue.url||issue.bodySha256!==expected.issue.bodySha256||
        expected.B!==undefined&&candidate.B!==expected.B||expected.target!==undefined&&candidate.target!==expected.target))
    throw new Error('project_delivery_explanation_capture_changed');
  return result;
}

export async function readProjectExplanation(directory:string,work:string,H:string,expected?:ExplanationTarget,legacy=false,clarification?:string){
  if(!await exists(directory))return null;
  try{
    if(!legacy){const limited=await readMaterialLimit(directory,work,H,expected,clarification);if(limited)return limited;}
    const bytes=await regular(join(directory,'request.json'),requestLimit);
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
    const payload=request.nativeCheckout?nativeProjectInput(prompt.system,input):input;
    if(request.nativeCheckout&&await exists(join(native,'native-cyber-refusal.json'))){
      const refusal=await readCodexCyberRefusal(native,{operation:directory,H});
      if(refusal.inputSha256!==hash(payload))throw new Error('project_delivery_explanation_capture_changed');
      return {state:'model_policy_refused' as const,H,refusal};
    }
    const parsed=await readRepairSession(native);
    const inputs=JSON.parse((await regular(join(native,'inputs.json'),nativeCaptureFileLimit)).toString());
    const outcome=JSON.parse(parsed.turns[0]?.final?.text??'null');
    const wire=(await regular(join(native,'stdin.ndjson'),nativeCaptureFileLimit)).toString().trim().split('\n').map(line=>JSON.parse(line));
    const sent=wire.filter(line=>line.method==='turn/start');
    if(sent.length!==1||canonical(sent[0].params.input)!==canonical([{type:'text',text:payload}])||
      canonical(sent[0].params.outputSchema)!==canonical(schema)||
      parsed.binding.run!==directory||parsed.binding.role!=='reviewer'||parsed.binding.inputManifestSha256!==hash(canonical(request))||
      parsed.turns.length!==1||canonical(inputs.map((i:any)=>[i.input,i.subjectCandidate,i.schema]))!==
        canonical([[payload,request.material.candidate,schema]])||
      outcome?.candidateH!==H||typeof outcome.report!=='string'||!outcome.report.trim())throw new Error('project_delivery_explanation_capture_changed');
    if(request.nativeCheckout){
      const verification=JSON.parse((await regular(join(attempt.directory,'native-checkout-verification.json'))).toString());
      const workspace=join(attempt.directory,'project-worktree');
      const launch=JSON.parse((await regular(join(native,'launch.json'))).toString());
      const starts=wire.filter(row=>row.method==='thread/start'),thread=JSON.parse((await regular(join(native,'thread.json'))).toString());
      if(launch.cwd!==workspace||parsed.binding.workspace!==workspace||canonical(launch.args)!==canonical(['app-server','--listen','stdio://'])||
         starts.length!==1||!nativeExplanationThread(workspace,request.nativeCheckout,starts[0],thread)||
         canonical(verification)!==canonical({H,workspace,stdoutSha256:hash(await regular(join(native,'stdout.ndjson'),nativeCaptureFileLimit)),workspaceUnchanged:true,processGroupEnded:true}))
        throw new Error('project_delivery_explanation_capture_changed');
    }
    return {state:'returned' as const,H,report:outcome.report,sessionId:parsed.binding.sessionId,
      workflowRevision:request.prompt.revision,promptSha256:request.prompt.sha256,executionKind:parsed.binding.sourceKind,
      ...(attempt.preLaunchFailures.length?{preLaunchFailures:attempt.preLaunchFailures}:{}),
      ...(attempt.unsentNativeFailures.length?{unsentNativeFailures:attempt.unsentNativeFailures}:{}),
      ...(direct?{criteria:direct}:{})};
  }catch{
    return {state:'pending_or_unknown' as const,H};
  }
}

/** Admit and reserve exact originals before the workbench reports registration. */
export async function registerProjectExplanation(directory:string,material:Material,allowed:()=>void,clarification?:string,nativeCheckout?:NativeCheckout):Promise<ExplanationAttempt|MaterialLimit>{
  const source=await readCodingWorkflowRevision(material.workflowRevision),prompt=source.prompt('delivery_explanation');
  if(prompt.revision!==material.workflowRevision)throw new Error('project_delivery_explanation_workflow_unavailable');
  let request:ExplanationRequest={material,prompt,boundOutput:true,...(nativeCheckout?{nativeCheckout}:{})},bytes=canonical(request);
  let attempt=1,capture=directory,assertUnsent=()=>{};
  if(await exists(directory)){
    const saved=(await regular(join(directory,'request.json'),requestLimit)).toString(),original=JSON.parse(saved);
    const stable=({technicalEvidence,...binding}:Material)=>{
      const {recordedActions:_events,...evidence}=technicalEvidence as Record<string,unknown>;
      return {...binding,technicalEvidence:evidence};
    };
    const ref=attachedDiff(original),originalMaterial=ref?{...original.material,technicalEvidence:{
      ...original.material.technicalEvidence,diff:checkedDiff(join(directory,diffName),ref)}}:original.material;
    if(saved!==canonical(original)||original.boundOutput!==true||canonical(original.prompt)!==canonical(prompt)||
       canonical(stable(originalMaterial))!==canonical(stable(material)))throw new Error('project_delivery_explanation_capture_changed');
    const previous=await explanationAttempt(directory,hash(saved),original);
    if(!previous.reason)throw new Error('project_delivery_explanation_original_unknown');
    attempt=previous.number+1;capture=join(directory,'retry-'+attempt);request=original;bytes=saved;
    assertUnsent=previous.assertCurrent;
  }
  const measure=(r:ExplanationRequest,encoded:string)=>{
    const logical=explanationRequest(r.material,r.boundOutput).input;
    return {requestBytes:Buffer.byteLength(encoded),inputBytes:Buffer.byteLength(JSON.stringify(
      r.nativeCheckout?nativeProjectInput(prompt.system,logical):logical))};
  };
  let {requestBytes,inputBytes}=measure(request,bytes),attachment:string|undefined;
  const evidence=material.technicalEvidence as Record<string,unknown>;
  if(attempt===1&&nativeCheckout&&(requestBytes>requestLimit||inputBytes>encodedInputLimit)&&
     typeof evidence?.diff==='string'&&await canAttachDiff(nativeCheckout,material.candidate,evidence.diff)){
    const compact={...request,material:{...material,technicalEvidence:{...evidence,diff:diffReference(evidence.diff)}}};
    const encoded=canonical(compact),size=measure(compact,encoded);
    if(size.requestBytes<=requestLimit&&size.inputBytes<=encodedInputLimit){
      request=compact;bytes=encoded;attachment=evidence.diff;
      ({requestBytes,inputBytes}=size);
    }
  }
  allowed();assertUnsent();
  if(requestBytes>requestLimit||inputBytes>encodedInputLimit){
    if(attempt!==1)throw new Error(materialLimitReason);
    const {candidate,issue,work}=material,result:MaterialLimit={state:'material_limit',H:candidate.H,reason:materialLimitReason,requestBytes,inputBytes};
    await privateDirectory(directory,true);
    await writeFixed(join(directory,'material-limit.json'),canonical({work,candidate,
      issue:{number:issue.number,url:issue.url,bodySha256:issue.bodySha256},clarification:clarification??null,result}));
    return result;
  }
  // Exclusive creation reserves one positively unsent attempt. If the
  // controller dies before recording its outcome, the attempt stays unknown.
  await privateDirectory(capture,true);
  if(attachment!==undefined)await writeFixed(join(directory,diffName),attachment,diffLimit);
  if(attempt===1)await writeFixed(join(directory,'request.json'),bytes,requestLimit);
  return {directory,capture,attempt,request,bytes,assertUnsent};
}

export async function executeProjectExplanation(registered:ExplanationAttempt,config:RepairConfig,check:()=>Promise<void>,allowed:()=>void,onSession:(s:BoundedCodexSession)=>void){
  const {directory,capture,attempt,request,bytes}=registered,{prompt,material:{candidate}}=request;
  const requestSha256=hash(bytes),{input,schema}=explanationRequest(request.material,request.boundOutput);
  const workspace=join(capture,'project-worktree');
  const attachment=attachedDiff(request),archive=join(directory,diffName),local=join(workspace,'.git',diffName);
  const assertUnsent=()=>{
    registered.assertUnsent();
    if(attachment){
      checkedDiff(archive,attachment);checkedDiff(local,attachment);
      if(hash(readFileSync(join(directory,'request.json')))!==requestSha256)throw new Error('project_delivery_explanation_capture_changed');
    }
  };
  let launching=false,session:BoundedCodexSession;
  try{
    if(request.nativeCheckout){
      await check();
      await prepareNativeProjectCheckout(workspace,request.nativeCheckout.objects,candidate.H);
      if(attachment)await writeFixed(local,checkedDiff(archive,attachment),diffLimit);
      await check();
    }
    session=await BoundedCodexSession.start({
      executable:config.codexExecutable,directory:join(capture,'native'),operation:directory,candidate,role:'reviewer',
      system:prompt.system,inputManifestSha256:requestSha256,scopeSource:config.scopeSource,
      arrangementSource:'Delivery explanation of the exact tested project candidate',disabledMcpServers:config.disabledMcpServers,
      allowedInstructionSources:config.allowedInstructionSources,timeoutMs:config.timeoutMs,executionKind:config.executionKind??'native_capture',
      ...(request.nativeCheckout?{nativeProject:{workspace,deliveryExplanation:true as const,commandApproval:true as const,restriction:request.nativeCheckout.restriction,
        checkRunning:allowed},dispatchGate:<T>(effect:()=>T)=>{assertUnsent();allowed();return effect();}}:{}),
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
  if(request.nativeCheckout){
    const native=join(capture,'native'),process=JSON.parse((await regular(join(native,'process.json'))).toString());
    if(!ownedProcessGroupEnded(process.pid)||await gitReadOnly(workspace,['rev-parse','HEAD'])!==candidate.H||
       await gitReadOnly(workspace,['status','--porcelain','--untracked-files=all']))
      throw new Error('project_delivery_explanation_capture_changed');
    await check();
    if(attachment)assertUnsent();
    await writeFixed(join(capture,'native-checkout-verification.json'),canonical({H:candidate.H,workspace,
      stdoutSha256:hash(await regular(join(native,'stdout.ndjson'),nativeCaptureFileLimit)),workspaceUnchanged:true,processGroupEnded:true}));
  }
}

export async function runProjectExplanation(directory:string,material:Material,config:RepairConfig,check:()=>Promise<void>,allowed:()=>void,onSession:(s:BoundedCodexSession)=>void){
  await check();
  const registered=await registerProjectExplanation(directory,material,allowed);
  if('state' in registered)throw new Error(registered.reason);
  return executeProjectExplanation(registered,config,check,allowed,onSession);
}
