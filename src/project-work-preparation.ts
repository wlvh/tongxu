import {preparationValidationFacts,workValidationProblem} from './work-validation-invocation.js';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,writeFile} from 'node:fs/promises';
import {readFileSync,lstatSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {BoundedCodexSession,findingSchema,nativeProjectInput,readRepairSession} from './repair-native.js';
import {canonical} from './comparison.js';
import {hash,privateDirectory} from './snapshot.js';
import {regular,safeEnv,exists,projectFilePath,projectWorkspaceFileLimit,ownedProcessGroupEnded,prepareNativeProjectCheckout} from './repair-workspace.js';
import {exactKeys,isAuthorityDigest} from './authority-contract.js';
import {parseWorkProposal,preparationToolsFor,workPreparationInstructions,workPreparationVersion,workPreparationSchema,parseWorkPreparationOutput,sourcedPreparationInstructions,nativePreparationInstructions,type WorkProposal,type PreviousValidations} from './project-work-contract.js';
import {readCodingWorkflowRevision,type CodingWorkflowPrompt} from './coding-workflow-source.js';
import type {RepairConfig} from './repair.js';
import {checkConfig,type Candidate} from './live-codex.js';
import {prepareWorkEnvironment,readWorkEnvironment} from './project-work-environment.js';
import {parseDockerConfig,type DockerConfig} from './docker-sandbox.js';
import {checkCapture} from './live-process.js';
import {parseCodexResult} from './codex-results.js';
import {currentAIChoice,currentAIPreferences} from './ai-settings.js';
import {modelChoice} from './ai-execution.js';
import {legacyNodeSuite,projectNodeTestScript} from './project-node-tests.js';
import {projectTestPlan} from './project-repair.js';
const exec=promisify(execFile);
export type FixedRepository={path:string;H:string;repository:string};
export const workAcceptancePlan=(executor:DockerConfig,script:string)=>({schemaVersion:2,executor,
  tools:[{id:'work-acceptance',argv:[executor.node,'--input-type=module','--eval',script],timeoutMs:30000}]});
export type RegisteredWorkValidation=
  |{source:string;requestId:string;catalogSha256:string;preparationSha256:string;testPlanSha256:string;issueReviewSha256:string}
  |{kind:'reviewed_issue_test';path:string;scriptSha256:string;testPlanSha256:string;issueReviewSha256:string}
  |{kind:'project_node_tests';testPlanSha256:string;issueReviewSha256:string}
  |{kind:'project_registered_tests';testPlanSha256:string;issueReviewSha256:string;generatedDirectories:string[];dependencyHash:string|null};
const registeredPreparationKind='project_work_registered_validation';
export const registeredPlanFile='registered-test-plan.json';
/** Supplied only by the current scoped draft, never a browser-selected path. */
export type PreviousPreparation={directory:string;source:FixedRepository;issue:{number:number;bodySha256:string};goal:string};
type PreviousContext={omitted?:string;accepted?:boolean;errorCode?:string;inputSha256?:string;captureSha256?:string;reportSha256?:string;report?:string};
export function preparationInputBytes(input:unknown){const bytes=canonical(input);if(Buffer.byteLength(bytes)>512*1024)throw new Error('project_work_preparation_input_limit');return bytes;}
export async function fixedGit(source:FixedRepository,args:string[]){return (await exec('/usr/bin/git',['--literal-pathspecs','--no-replace-objects','-c','core.hooksPath=/dev/null','-c','core.fsmonitor=false','-c','core.attributesFile=/dev/null','-C',source.path,...args],{env:{...safeEnv,GIT_NO_LAZY_FETCH:'1',GIT_OPTIONAL_LOCKS:'0'},encoding:'buffer',timeout:15000,maxBuffer:8*1024*1024})).stdout;}
export async function repositoryFiles(source:FixedRepository){
  const raw=(await fixedGit(source,['ls-tree','-r','-l','-z',source.H])).toString();
  return raw.split('\0').filter(Boolean).map(line=>{const m=/^([0-7]{6}) (blob|commit) ([a-f0-9]{40}) +([0-9-]+)\t(.+)$/.exec(line);if(!m)throw new Error('project_work_source_manifest_invalid');return {path:m[5]!,mode:m[1]!,object:m[3]!,bytes:Number(m[4])};});
}
function readable(path:string){return projectFilePath(path)&&!/(?:^|\/)(?:\.env(?:\..*)?|credentials|id_rsa|id_ed25519)(?:$|\/)|\.(?:pem|key|p12|pfx)$/i.test(path);}
type TrackedFile=Awaited<ReturnType<typeof repositoryFiles>>[number];
const wholeFileLimit=256*1024,sliceLimit=64*1024;
async function readTrackedBlob(source:FixedRepository,file:TrackedFile){
  const bytes=await fixedGit(source,['cat-file','blob',file.object]);if(bytes.length!==file.bytes)throw new Error('project_work_source_changed');
  return bytes;
}
export async function repositoryFile(source:FixedRepository,path:string){
  return readWholeTrackedFile(source,path,wholeFileLimit);
}

/** Keep the reviewed acceptance text. Fenced examples and other sections
 * cannot select an executable input through a registered link. */
function issuePlanSections(body:string){
  let level=0,plans=0,fence='';
  const criteria:string[]=[],links:string[]=[];
  for(const line of body.replace(/<!--[\s\S]*?(?:-->|$)/g,'').split(/\r?\n/)){
    const marker=/^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if(fence){
      if(marker&&marker[1]![0]===fence[0]&&marker[1]!.length>=fence.length&&!marker[2]!.trim())fence='';
      if(level)criteria.push(line);
      continue;
    }
    if(marker){fence=marker[1]!;if(level)criteria.push(line);continue;}
    const heading=/^(#{1,6})[ \t]+(.+?)[ \t]*$/.exec(line);
    if(heading&&level&&heading[1]!.length<=level)level=0;
    if(heading&&!level&&/^用户视角验收计划(?:与关闭条件)?$/.test(heading[2]!)){
      level=heading[1]!.length;plans++;continue;
    }
    if(!level)continue;
    if(/^\s*[-*+] \[登记验证\]/.test(line))links.push(line.trim());
    else criteria.push(line);
  }
  return {plans,links,acceptance:criteria.join('\n').trim().split(/\n[ \t]*\n+/)};
}

function registeredIssuePlan(body:string){
  const {plans,links,acceptance}=issuePlanSections(body);
  if(!links.length)return null;
  const link=/^[-*+] \[登记验证\]\((https:\/\/github\.com\/[^\s()]+)\)$/.exec(links[0]!);
  if(plans!==1||links.length!==1||!link)throw new Error('project_work_reviewed_test_reference_ambiguous');
  if(!acceptance[0]||acceptance.length>12||acceptance.some(text=>text.length>2048))throw new Error('project_work_reviewed_test_acceptance_unavailable');
  return {url:link[1]!,acceptance};
}

export const hasRegisteredIssueTest=(body:string)=>issuePlanSections(body).links.length>0;

export async function reviewedIssueTest(source:FixedRepository,issue:{body:string;title:string},goal:string,verification:DockerConfig,issueReviewSha256:string){
  const plan=registeredIssuePlan(issue.body);
  if(!plan)return null;
  const prefix=`https://github.com/${source.repository}/blob/${source.H}/`,path=plan.url.slice(prefix.length);
  if(!plan.url.startsWith(prefix)||!readable(path)||!path.endsWith('.mjs'))throw new Error('project_work_reviewed_test_source_changed');
  let file;
  try{file=await repositoryFile(source,path);}
  catch(error){throw new Error('project_work_reviewed_test_material_unavailable',{cause:error});}
  const files=await repositoryFiles(source),names=new Set(files.map(file=>file.path));
  const parts=path.split('/'),instructions=parts.map((_,i)=>[...parts.slice(0,i),'AGENTS.md'].join('/')).filter(path=>names.has(path));
  const materialPaths=[path,...instructions];
  if(!files.some(file=>materialPaths.includes(file.path)&&file.bytes<=64*1024))throw new Error('project_work_observation_material_limit');
  // Running the protected module preserves its project-relative imports. The
  // frozen plan also checks the original test bytes inside the mounted tree.
  const script=["import {readFileSync} from 'node:fs';","import {createHash} from 'node:crypto';",
    `const path = ${JSON.stringify('./'+path)};`,
    `if (createHash('sha256').update(readFileSync(path)).digest('hex') !== ${JSON.stringify(file.sha256)}) throw new Error('registered_issue_test_changed');`,
    'await import(path);'].join('\n');
  const proposal=parseWorkProposal({goal:goal.trim()?goal:issue.title,acceptance:plan.acceptance,allowedPaths:[],materialPaths,protectedPaths:materialPaths,
    validation:{description:'Run '+path+' from the reviewed acceptance plan.',script},questions:[],
    report:'The reviewed acceptance plan points to a tracked project test at the fixed starting commit. Its first execution is still pending.'},true);
  await checkWorkMaterial(source,proposal,true);
  const reference:RegisteredWorkValidation={kind:'reviewed_issue_test',path,scriptSha256:file.sha256,
    testPlanSha256:hash(canonical(workAcceptancePlan(verification,script))),issueReviewSha256};
  return {proposal,reference};
}

type ReviewedWorkIssue={number:number;body:string;title:string};
async function projectValidationProposal(source:FixedRepository,issue:ReviewedWorkIssue,goal:string,validation:WorkProposal['validation'],report:string){
  const {links,acceptance}=issuePlanSections(issue.body);
  if(links.length)throw new Error('project_work_registered_validation_changed');
  // The full frozen Issue is always supplied to the implementer. Oversized
  // plans retain their exact source reference in the bounded task summary.
  const criteria=acceptance[0]&&acceptance.length<=12&&acceptance.every(text=>text.length<=2048)?acceptance:
    [`Apply the approved user acceptance plan in the full Issue #${issue.number} input, body SHA-256 ${hash(issue.body)}.`];
  const files=await repositoryFiles(source),names=new Set(files.map(file=>file.path));
  const protectedPaths=['AGENTS.md','SOP.md'].filter(path=>names.has(path));
  let representative:string|undefined;
  for(const file of files){
    if(!['100644','100755'].includes(file.mode)||!file.bytes||file.bytes>64*1024||!projectFilePath(file.path)||!readable(file.path))continue;
    const bytes=await readTrackedBlob(source,file);
    if(bytes.includes(0))continue;
    try{new TextDecoder('utf8',{fatal:true}).decode(bytes);}catch{continue;}
    representative=file.path;break;
  }
  if(!representative)throw new Error('project_work_observation_material_limit');
  const materialPaths=[...new Set([...protectedPaths,representative])];
  const proposal=parseWorkProposal({goal:goal.trim()?goal:issue.title,
    acceptance:criteria,allowedPaths:[],materialPaths,protectedPaths,questions:[],validation,report},true);
  await checkWorkMaterial(source,proposal,true);
  return {proposal,files};
}

/** Repository declarations can show that the plain runner is unsuitable.
 * They cannot select an executable command or mount a dependency directory. */
export async function requirePlainNodeValidation(source:FixedRepository){
  const files=await repositoryFiles(source),manifest=files.find(file=>file.path==='package.json');
  if(files.some(file=>/\.(?:[cm]?ts|tsx)$/.test(file.path)&&!file.path.endsWith('.d.ts')))
    throw new Error('project_work_registered_test_plan_required');
  if(!manifest)return;
  const {text}=await readWholeTrackedFile(source,'package.json',wholeFileLimit);
  const p=JSON.parse(text);
  if(p?.scripts?.build||p?.scripts?.pretest||p?.scripts?.posttest||p?.scripts?.test&&p.scripts.test!=='node --test'||
     [p?.dependencies,p?.devDependencies,p?.optionalDependencies].some(deps=>deps&&Object.keys(deps).length))
    throw new Error('project_work_registered_test_plan_required');
}

export async function projectNodeValidation(source:FixedRepository,issue:ReviewedWorkIssue,goal:string,
  verification:DockerConfig,issueReviewSha256:string,legacy=false){
  const script=legacy?legacyNodeSuite.script:projectNodeTestScript;
  const {proposal}=await projectValidationProposal(source,issue,goal,
    {description:'Run the Node test suite discovered in the actual project checkout; use or extend its behavioral test cases for the approved Issue.',script},
    'The host registers the Node test runner. The engineering owner can investigate the checkout and add or extend the needed behavior tests before validating the candidate.');
  const reference:RegisteredWorkValidation={kind:'project_node_tests',testPlanSha256:hash(canonical(workAcceptancePlan(verification,script))),issueReviewSha256};
  return {proposal,reference};
}

export async function installedProjectValidation(source:FixedRepository,issue:ReviewedWorkIssue,goal:string,
  issueReviewSha256:string,ref:{path:string;sha256:string}){
  await regular(ref.path).catch(error=>{throw new Error('project_work_registered_test_plan_unavailable',{cause:error});});
  const {plan,bytes,dependencyHash,generatedDirectories}=await projectTestPlan({testPlan:ref.path,testPlanSha256:ref.sha256}).catch(error=>{
    if(error.code==='ENOENT'||['invalid_dependency_directory','dependency_snapshot_limit'].includes(error.message))
      throw new Error('project_work_registered_test_dependencies_unavailable',{cause:error});
    throw error;
  });
  // This text is the readable definition. The host executes the frozen plan's
  // argv entries through the existing project verifier, including its mounts.
  const {proposal,files}=await projectValidationProposal(source,issue,goal,{
    description:'Run the installation-registered project commands in order against the exact checkout.',
    script:canonical({kind:'registered_project_commands',tools:plan.tools,generatedDirectories,dependencyHash})
  },'The host fixed the registered project build and tests. The engineering owner uses this definition to validate the approved Issue in the same work.');
  if(files.some(file=>generatedDirectories.some(path=>file.path===path||file.path.startsWith(path+'/')||path.startsWith(file.path+'/'))||
     dependencyHash!==null&&(file.path==='node_modules'||file.path.startsWith('node_modules/'))))throw new Error('project_output_overlaps_source');
  const reference:RegisteredWorkValidation={kind:'project_registered_tests',testPlanSha256:ref.sha256,issueReviewSha256,generatedDirectories,dependencyHash};
  return {proposal,reference,testPlanBytes:bytes.toString(),verification:plan.executor};
}
async function readWholeTrackedFile(source:FixedRepository,path:string,maxBytes:number){
  if(!readable(path))throw new Error('project_work_file_not_readable');
  const file=(await repositoryFiles(source)).find(f=>f.path===path);
  if(!file||!['100644','100755'].includes(file.mode)||file.bytes>maxBytes)throw new Error('project_work_file_not_readable');
  const bytes=await readTrackedBlob(source,file);
  return {path,text:new TextDecoder('utf8',{fatal:true}).decode(bytes),sha256:hash(bytes),bytes:bytes.length};
}
async function lookupPreparationFile(source:FixedRepository,files:TrackedFile[],args:{path:string;startByte?:number;byteCount?:number;contains?:string}){
  const {path,startByte,byteCount,contains}=args;
  if(path.length>4096||!readable(path))throw new Error('project_work_file_not_readable');
  const basis={path,H:source.H},file=files.find(row=>row.path===path);
  if(!file||!['100644','100755'].includes(file.mode))return {...basis,unavailable:'not_regular_tracked_file'};
  const identity={...basis,object:file.object,totalBytes:file.bytes};
  if(file.bytes>8*1024*1024)return {...identity,unavailable:'repository_blob_limit'};
  const start=startByte??0,validStart=Number.isSafeInteger(start)&&start>=0&&start<=file.bytes;
  if(Object.hasOwn(args,'contains')){
    if(typeof contains!=='string'||!contains.length||contains.length>128||contains.includes('\0')||Object.hasOwn(args,'byteCount')||!validStart)
      return {...identity,unavailable:'invalid_text_search'};
    const raw=await readTrackedBlob(source,file);
    if(raw.includes(0))return {...identity,unavailable:'not_utf8_text'};
    const query=Buffer.from(contains),matches:Array<{startByte:number;byteCount:number}>=[];
    let position=raw.indexOf(query,start);
    while(position>=0&&matches.length<8){
      matches.push({startByte:position,byteCount:query.length});
      position=raw.indexOf(query,position+query.length);
    }
    return {...identity,matches,nextByte:position<0?null:position};
  }
  const ranged=Object.hasOwn(args,'startByte')||Object.hasOwn(args,'byteCount');
  if(!ranged&&file.bytes>wholeFileLimit)return {...identity,unavailable:'range_required',startByte:0,maximumByteCount:sliceLimit};
  if(ranged&&(typeof startByte!=='number'||!validStart||
      typeof byteCount!=='number'||!Number.isSafeInteger(byteCount)||byteCount<1||byteCount>sliceLimit))
    return {...identity,unavailable:'invalid_byte_range',maximumByteCount:sliceLimit};
  const raw=await readTrackedBlob(source,file);
  if(raw.includes(0))return {...identity,unavailable:'not_utf8_text'};
  const continuation=(offset:number)=>offset<raw.length&&(raw[offset]!&0xc0)===0x80;
  if(continuation(start))return {...identity,unavailable:'start_byte_not_character_boundary'};
  let end=Math.min(raw.length,start+(byteCount??raw.length));
  while(end>start&&continuation(end))end--;
  if(end===start&&start<raw.length)return {...identity,unavailable:'byte_count_too_short_for_character'};
  const slice=raw.subarray(start,end);
  let text:string;
  try{text=new TextDecoder('utf8',{fatal:true,ignoreBOM:ranged}).decode(slice);}catch{return {...identity,unavailable:'not_utf8_text'};}
  return {...identity,text,bytes:slice.length,sha256:hash(slice),...(ranged?{startByte:start,nextByte:end<raw.length?end:null}:{})};
}
export async function checkWorkMaterial(source:FixedRepository,proposal:WorkProposal,projectFiles=false){
  const maxBytes=projectFiles?projectWorkspaceFileLimit:wholeFileLimit;
  let total=0,editable=0;const material:Record<string,unknown>={};for(const path of proposal.materialPaths){const f=await readWholeTrackedFile(source,path,maxBytes);total+=f.bytes;material[path]=f;if(proposal.allowedPaths.includes(path))editable+=f.bytes;}
  // This is the initial editable/material budget. Generic observations use a
  // representative file; execution still checks the complete selected tree.
  if(editable>384*1024||Buffer.byteLength(canonical(material))>768*1024)throw new Error('project_work_material_limit');
  return total;
}
export async function prepareWorkProposal(o:{source:FixedRepository;issue:unknown;goal:string;directory:string;config:RepairConfig;verification:DockerConfig;expectedImage?:string;check:(boundary?:'source')=>Promise<void>;stopped:()=>boolean;onSession:(s:BoundedCodexSession)=>void;previous?:PreviousPreparation;workflowPrompt?:CodingWorkflowPrompt;previousValidations?:PreviousValidations}){
  const workflowPrompt=o.workflowPrompt;
  if(workflowPrompt)await checkPreparationWorkflow(workflowPrompt);
  const native=o.config.executionKind!=='fixture';
  const restriction=native?currentAIPreferences()?.nativeExecution:undefined;
  const nativeProjectScope=native&&!workflowPrompt;
  const system=native?nativePreparationInstructions(workflowPrompt,nativeProjectScope):
    workflowPrompt?sourcedPreparationInstructions(workflowPrompt):workPreparationInstructions;
  await privateDirectory(o.directory,true);const files=native?[]:await repositoryFiles(o.source);
  if(files.length>8192)throw new Error('project_work_repository_listing_limit');
  const assertRunning=()=>{if(o.stopped())throw new Error('project_work_preparation_stopped');};
  const checkCurrent=async(boundary?:'source')=>{assertRunning();await o.check(boundary);assertRunning();};
  const check=()=>checkCurrent(),checkSource=()=>checkCurrent('source');
  const T=(await fixedGit(o.source,['rev-parse',o.source.H+'^{tree}'])).toString().trim();
  const validationEnvironment=await prepareWorkEnvironment(o.verification,join(o.directory,'environment'),o.source.H,T,{refresh:check,expectedImage:o.expectedImage,start:effect=>{if(o.stopped())throw new Error('project_work_preparation_stopped');effect();}});
  if(o.expectedImage&&validationEnvironment.imageId!==o.expectedImage)throw new Error('project_supplement_test_environment_changed');
  await check();
  const previous=await previousPreparationContext(o.previous,o.source,o.issue,o.goal);
  const input={preparationVersion:workflowPrompt?5:4,
    ...(native?{preparationExecution:'native_project',...(restriction&&restriction!=='inherit'?{nativeRestriction:restriction}:{})}:{repositoryFileSlices:'search'}),
    ...(nativeProjectScope?{nativeProjectScope:true as const}:{}),...(workflowPrompt?{workflowPrompt}:{}),...(previous.context?{previousPreparation:previous.context}:{}),...(o.previousValidations?{previousValidations:o.previousValidations,revisionInstructions:'An additive change has validation.replaces=[]. Only an explicitly superseded requirement can retire an exact prior definition. Identify its ref, the retired assertion and all retained assertions. In that case return the complete revised goal, acceptance and a script covering every still-applicable assertion from the retired definition. The two independent reviewers must be able to verify this against the prior requirements. If evidence is insufficient, keep the old definition or report a question.'}:{}),...preparationValidationFacts(o.verification.node,!!workflowPrompt||nativeProjectScope),validationEnvironment,kind:'project_work_engineering_preparation',source:o.source,issue:o.issue,userGoal:o.goal,
    ...(native?{supportedValidation:'The host separately runs the registered Docker Node invocation below against the exact candidate.'}:
      {files:files.map(({path,mode,bytes})=>({path,mode,bytes})),supportedValidation:'Registered Docker Node validation with the observed optional in-container capabilities below; no installation,network or host shell',toolLimit:32}),
    timeLimitMs:o.config.timeoutMs};
  const bytes=preparationInputBytes(input);
  await writeFile(join(o.directory,'input.json'),bytes,{flag:'wx',mode:0o600});
  const candidate:Candidate={kind:'local-git',repository:'local/project-work-preparation',pr:null,H:o.source.H,B:o.source.H,target:'preparation'},observations:unknown[]=[];let calls=0,total=0,turnStarted:number|null=null;
  const limit=768*1024;
  const charge=(text:string)=>{
    const size=Buffer.byteLength(text);
    if(total+size>limit)throw new Error('project_work_preparation_response_budget_exhausted');
    total+=size;
  };
  const gate={check,beforeToolReplay:(result:unknown)=>{
    // Exact retransmissions keep the original reply but still consume wire bytes.
    charge((result as {contentItems:[{text:string}]}).contentItems[0].text);
  },call:async(p:{tool:string;arguments:any;callId:string},before?:()=>void)=>{
    assertRunning();before?.();if(++calls>32)throw new Error('project_work_preparation_tool_limit');let data:unknown;
    if(p.tool==='tongxu_repository_files'&&exactKeys(p.arguments,[]))data=files.map(({path,mode,bytes})=>({path,mode,bytes}));
    else if(p.tool==='tongxu_repository_file'&&p.arguments&&typeof p.arguments.path==='string'&&
      exactKeys(p.arguments,['path',...['startByte','byteCount','contains'].filter(key=>Object.hasOwn(p.arguments,key))]))
      data=await lookupPreparationFile(o.source,files,p.arguments);
    else throw new Error('project_work_preparation_tool_not_allowed');
    const elapsedMs=turnStarted===null?null:Math.max(0,Math.floor(performance.now()-turnStarted));
    const timeBudget={limitMs:o.config.timeoutMs,elapsedMs,remainingMs:elapsedMs===null?null:Math.max(0,o.config.timeoutMs-elapsedMs)};
    const encode=(args:unknown,observation:unknown,fallback=false)=>{
      const payload=(remainingDataBytes:number)=>canonical({tool:p.tool,arguments:args,
        data:fallback?{unavailable:'preparation_material_budget_remaining',H:o.source.H,remainingDataBytes}:observation});
      const base=payload(0);
      const metadata=(used:number,remaining:number)=>canonical({remainingTools:32-calls,
        materialBudget:{limitBytes:limit,usedDataBytes:used,remainingDataBytes:remaining},timeBudget});
      const baseBytes=Buffer.byteLength(base)-1; // Drop the closing brace and replace the metadata's opening brace with a comma.
      const minimum=baseBytes+Buffer.byteLength(metadata(0,0));
      // Each counter needs at most six digits. At a digit boundary the
      // serialization can have no exact fixed length. JSON whitespace fills that gap.
      const maximum=Math.min(minimum+(fallback?15:10),limit-total);
      for(let size=minimum;size<=maximum;size++){
        const remaining=limit-total-size, suffix=metadata(total+size,remaining);
        const extra=fallback?String(remaining).length-1:0;
        const padding=size-baseBytes-Buffer.byteLength(suffix)-extra;
        if(padding>=0)return (fallback?payload(remaining):base).slice(0,-1)+','+suffix.slice(1)+' '.repeat(padding);
      }
    };
    const args=Buffer.byteLength(canonical(p.arguments))<=8192?p.arguments:{};
    const text=encode(args,data)??encode({},null,true);
    if(text===undefined)throw new Error('project_work_preparation_response_budget_exhausted');
    observations.push(JSON.parse(text));await writeFile(join(o.directory,'observations.json'),canonical(observations),{mode:0o600});await check();before?.();
    charge(text);
    return {success:true,contentItems:[{type:'inputText',text}]};
  }};
  const choice=currentAIChoice('secretary');if(choice&&choice.tool!=='codex')throw new Error('project_work_preparation_codex_required');
  let session:BoundedCodexSession|undefined;
  try{
    const workspace=join(o.directory,'project-worktree');
    if(native){
      await prepareNativeProjectCheckout(workspace,o.source.path,o.source.H);
      await checkSource();
    }
    const beforeSend=()=>{assertRunning();previous.assertCurrent();};
    session=await BoundedCodexSession.start({executable:choice?.executable??o.config.codexExecutable,...(choice?{aiModel:modelChoice(choice)}:{}),directory:join(o.directory,'native'),operation:o.directory,candidate,role:'verifier_fact',
      ...(native?{projectPreparation:'native-project' as const,nativeProject:{workspace,commandApproval:true as const,checkRunning:assertRunning,
        ...(!workflowPrompt?{rolePolicySource:'tongxu_project_preparation' as const}:{}),...(restriction&&restriction!=='inherit'?{restriction}:{})},
        dispatchGate:<T>(effect:()=>T)=>{beforeSend();return effect();}}:{projectPreparation:'file-search' as const,gate}),
      system,inputManifestSha256:hash(bytes),scopeSource:'User requested engineering preparation for '+o.source.repository,arrangementSource:'Engineering investigation and proposal for the exact project and Issue',disabledMcpServers:o.config.disabledMcpServers,allowedInstructionSources:o.config.allowedInstructionSources,timeoutMs:o.config.timeoutMs,executionKind:o.config.executionKind??'native_capture',beforeTurn:checkSource,beforePreparationComplete:checkSource,afterTurnStarted:()=>{turnStarted=performance.now();},beforeSendSync:beforeSend});o.onSession(session);
    await session.turn(bytes,candidate,workPreparationSchema(candidate.H,!!o.previousValidations));await session.close();session=undefined;
    if(native&&!ownedProcessGroupEnded(JSON.parse((await regular(join(o.directory,'native','process.json'))).toString()).pid))
      throw new Error('project_work_preparation_native_process_group_active_or_unknown');
    return await readWorkProposal(o.directory,o.source);
  }finally{await session?.close();}
}

async function checkPreparationWorkflow(workflow:CodingWorkflowPrompt){
  const shipped=(await readCodingWorkflowRevision(workflow.revision)).prompt('engineering_owner');
  if(canonical(shipped)!==canonical(workflow))throw new Error('project_work_preparation_workflow_changed');
}
async function readPreparationFinal(directory:string,source:FixedRepository,inputBytes?:Buffer){
  if(resolve(directory)!==directory)throw new Error('project_work_preparation_path_invalid');
  const original=await readPreparationInput(directory,source,inputBytes),capture=await readRepairSession(join(directory,'native'));
  if(capture.binding.role!=='verifier_fact'||capture.binding.inputManifestSha256!==hash(original.bytes)||capture.turns.length!==1||!capture.turns[0]?.final)throw new Error('project_work_preparation_capture_changed');
  await checkPreparationBinding(directory,source,original.bytes,original.instructions,original.schema,capture.binding);
  const result=JSON.parse(capture.turns[0].final.text);if(!['confirmed','needs_owner'].includes(result.decision)||result.candidateH!==source.H)throw new Error('project_work_preparation_invalid_result');
  return {...original,capture,result};
}
export async function readWorkProposal(directory:string,source:FixedRepository,scope:'project'|'files'='project'){
  const inputBytes=await regular(join(directory,'input.json'),512*1024);
  const recorded=JSON.parse(inputBytes.toString());
  if(recorded.kind===registeredPreparationKind){
    const {issue,workflowPrompt,registeredValidation,verification}=recorded;
    const proposal=parseWorkProposal(recorded.proposal,true);
    const config=parseDockerConfig(verification);
    if(canonical(recorded.source)!==canonical(source)||typeof issue?.body!=='string'||hash(issue.body)!==issue.bodySha256||
       proposal.allowedPaths.length||proposal.questions.length||
       ![registeredValidation?.testPlanSha256,registeredValidation?.issueReviewSha256].every(isAuthorityDigest))
      throw new Error('project_work_registered_validation_changed');
    let testPlanBytes:string|undefined,registeredVerification:DockerConfig|undefined;
    if(registeredValidation.kind==='project_registered_tests'){
      const fresh=await installedProjectValidation(source,issue,proposal.goal,registeredValidation.issueReviewSha256,
        {path:join(directory,registeredPlanFile),sha256:registeredValidation.testPlanSha256});
      if(canonical(fresh.verification)!==canonical(config))throw new Error('project_work_registered_test_environment_changed');
      if(canonical(fresh.reference)!==canonical(registeredValidation)||canonical(fresh.proposal)!==canonical(proposal))
        throw new Error('project_work_registered_validation_changed');
      testPlanBytes=fresh.testPlanBytes;
      registeredVerification=fresh.verification;
    }else if(hash(canonical(workAcceptancePlan(config,proposal.validation.script)))!==registeredValidation.testPlanSha256){
      throw new Error('project_work_registered_validation_changed');
    }else if(['reviewed_issue_test','project_node_tests'].includes(registeredValidation.kind)){
      const fresh=registeredValidation.kind==='reviewed_issue_test'
        ?await reviewedIssueTest(source,issue,proposal.goal,config,registeredValidation.issueReviewSha256)
        :await projectNodeValidation(source,issue,proposal.goal,config,registeredValidation.issueReviewSha256,proposal.validation.script===legacyNodeSuite.script);
      if(!fresh||canonical(fresh.reference)!==canonical(registeredValidation)||canonical(fresh.proposal)!==canonical(proposal))
        throw new Error('project_work_registered_validation_changed');
    }else if(!exactKeys(registeredValidation,['source','requestId','catalogSha256','preparationSha256','testPlanSha256','issueReviewSha256'])||
        ![registeredValidation.catalogSha256,registeredValidation.preparationSha256].every(isAuthorityDigest))
      throw new Error('project_work_registered_validation_changed');
    await checkPreparationWorkflow(workflowPrompt);
    const validationProblem=testPlanBytes===undefined?workValidationProblem(proposal.validation.script):null;
    if(validationProblem)throw new Error(validationProblem);
    const inputSha256=hash(inputBytes);
    return {proposal,workflowPrompt:workflowPrompt as CodingWorkflowPrompt,issueBodySha256:issue.bodySha256 as string,
      fileScopedProblem:'project_work_registered_validation_project_required',validationProblem:undefined,
      proposalDigest:hash(canonical(proposal)),inputSha256,captureSha256:inputSha256,ready:true,preparationVersion:5,nativeProjectScope:undefined,
      validationEnvironment:undefined,registeredValidation:registeredValidation as RegisteredWorkValidation,testPlanBytes,registeredVerification};
  }
  const {bytes,input,version,capture,result}=await readPreparationFinal(directory,source,inputBytes);
  let value;if(version>=4)value=result.proposal;else try{value=JSON.parse(result.report);}catch{throw new Error('project_work_proposal_json_invalid');}
  const nativeProjectScope=input.nativeProjectScope===true;
  const projectScope=version===5||nativeProjectScope;
  const proposal=version>=4?parseWorkPreparationOutput(result,source.H,projectScope,projectScope&&!!input.previousValidations):parseWorkProposal(value);if(input.preparationExecution!=='native_project'&&result.decision==='confirmed'&&!proposal.questions.length){const names=new Set((await repositoryFiles(source)).map(f=>f.path));for(const path of proposal.allowedPaths.length?proposal.allowedPaths:proposal.materialPaths){const parts=path.split('/');for(let n=0;n<parts.length;n++){const instruction=[...parts.slice(0,n),'AGENTS.md'].join('/');if(names.has(instruction)&&(!proposal.materialPaths.includes(instruction)||!proposal.protectedPaths.includes(instruction)))throw new Error('project_work_instructions_material_required');}}}
  await checkWorkMaterial(source,proposal,projectScope&&scope==='project');
  const fileList=await repositoryFiles(source);
  const observationFits=(paths:string[])=>paths.some(path=>fileList.some(f=>f.path===path&&f.bytes<=64*1024));
  const fileScopedProblem=projectScope&&!proposal.questions.length
    ?fileList.some(f=>f.bytes>wholeFileLimit&&proposal.materialPaths.includes(f.path))?'project_work_file_not_readable'
      :!observationFits(proposal.allowedPaths)?'project_work_observation_material_limit':null
    :null;
  const validationProblem=(proposal.validation.script?workValidationProblem(proposal.validation.script):null)??(!proposal.questions.length&&!observationFits(projectScope?proposal.materialPaths:proposal.allowedPaths)?'project_work_observation_material_limit':null);
  return {proposal,...(nativeProjectScope?{nativeProjectScope:true as const}:{}),...(version===5?{workflowPrompt:input.workflowPrompt as CodingWorkflowPrompt}:{}),...(typeof input.issue?.body==='string'?{issueBodySha256:hash(input.issue.body)}:{}),...(fileScopedProblem?{fileScopedProblem}:{}),...(validationProblem?{validationProblem}:{}),proposalDigest:hash(canonical(proposal)),inputSha256:hash(bytes),captureSha256:hash(await regular(join(directory,'native','completed.json'))),ready:result.decision==='confirmed'&&!proposal.questions.length&&!validationProblem,...(version>=2?{preparationVersion:version,validationEnvironment:input.validationEnvironment}:{})};
}

export async function prepareRegisteredWork(directory:string,source:FixedRepository,issue:unknown,workflowPrompt:CodingWorkflowPrompt,
  verification:DockerConfig,proposal:WorkProposal,registeredValidation:RegisteredWorkValidation,testPlanBytes?:string){
  const bytes=preparationInputBytes({kind:registeredPreparationKind,source,issue,workflowPrompt,verification,proposal,registeredValidation});
  await privateDirectory(directory,true);
  if(testPlanBytes!==undefined)await writeFile(join(directory,registeredPlanFile),testPlanBytes,{flag:'wx',mode:0o600});
  await writeFile(join(directory,'input.json'),bytes,{flag:'wx',mode:0o600});
  const {testPlanBytes:_,registeredVerification:__,...result}=await readWorkProposal(directory,source);
  return result;
}

async function readPreparationInput(directory:string,source:FixedRepository,inputBytes?:Buffer){
  const bytes=inputBytes??await regular(join(directory,'input.json'),512*1024),input=JSON.parse(bytes.toString());
  if(canonical(input.source)!==canonical(source))throw new Error('project_work_preparation_capture_changed');
  const sent=(await regular(join(directory,'native','stdin.ndjson'),16*1024*1024)).toString().trim().split('\n').map(l=>JSON.parse(l)),starts=sent.filter((m:any)=>m.method==='thread/start'),turns=sent.filter((m:any)=>m.method==='turn/start');
  if(starts.length!==1||turns.length!==1)throw new Error('project_work_preparation_capture_changed');
  const native=input.preparationExecution==='native_project';
  const instructions=native?nativePreparationInstructions(input.workflowPrompt,input.nativeProjectScope===true):starts[0].params.baseInstructions;
  const version=workPreparationVersion(instructions,input,source.H),schema=version>=4?workPreparationSchema(source.H,(version===5||input.nativeProjectScope===true)&&!!input.previousValidations):findingSchema;
  if(version===5)await checkPreparationWorkflow(input.workflowPrompt);
  if(version>=2){
    const T=(await fixedGit(source,['rev-parse',source.H+'^{tree}'])).toString().trim();
    if(canonical(input.validationEnvironment)!==canonical(await readWorkEnvironment(join(directory,'environment'),source.H,T)))throw new Error('project_work_environment_binding_changed');
    if(version>=3){
      const evidence=JSON.parse((await regular(join(directory,'environment/observation.json'))).toString());
      // Older V5 captures used the same file-only description as V3/V4.
      const scopeAware=input.nativeProjectScope===true||version===5&&input.validationInvocation?.kind==='node-esm-eval-cwd-v2';
      const expected=preparationValidationFacts(evidence.configuration.node,scopeAware);
      if(canonical(input.validationInvocation)!==canonical(expected.validationInvocation)||canonical(input.materialBudgets)!==canonical(expected.materialBudgets))
        throw new Error('project_work_validation_invocation_changed');
    }
  }
  const text=native?nativeProjectInput(instructions,bytes.toString(),input.workflowPrompt?'adopted_workflow':'tongxu_project_preparation'):bytes.toString();
  const expectedTools=native?undefined:preparationToolsFor(input.repositoryFileSlices??false);
  if(!isDeepStrictEqual(starts[0].params.dynamicTools,expectedTools)||turns[0].params.input?.[0]?.text!==text||!isDeepStrictEqual(turns[0].params.outputSchema,schema))throw new Error('project_work_preparation_capture_changed');
  if(native){
    const dir=join(directory,'native'),json=async(name:string)=>JSON.parse((await regular(join(dir,name))).toString());
    const [launch,observed,thread]=await Promise.all([json('launch.json'),json('native-project.json'),json('thread.json')]);
    const workspace=join(directory,'project-worktree');
    if(launch.cwd!==workspace||canonical(launch.args)!==canonical(['app-server','--listen','stdio://'])||
       starts[0].params.cwd!==workspace||starts[0].params.sandbox!==input.nativeRestriction||
       ['baseInstructions','developerInstructions','approvalPolicy'].some(key=>Object.hasOwn(starts[0].params,key))||
       observed.workspace!==workspace||observed.requested!==input.nativeRestriction||observed.billingRoute!=='chatgpt_subscription'||
       observed.modelProvider!==thread.modelProvider||observed.model!==thread.model||!isDeepStrictEqual(observed.sandbox,thread.sandbox))
      throw new Error('project_work_preparation_capture_changed');
  }
  return {bytes,input,instructions,version,schema,sent,start:starts[0],turn:turns[0]};
}
async function checkPreparationBinding(directory:string,source:FixedRepository,bytes:Buffer,instructions:string,schema:unknown,binding:any){
  const candidate={kind:'local-git',repository:'local/project-work-preparation',pr:null,H:source.H,B:source.H,target:'preparation'},native=join(directory,'native'),inputs=JSON.parse((await regular(join(native,'inputs.json'))).toString());
  const logical=JSON.parse(bytes.toString()),nativeProject=logical.preparationExecution==='native_project';
  const input=nativeProject?nativeProjectInput(instructions,bytes.toString(),logical.workflowPrompt?'adopted_workflow':'tongxu_project_preparation'):bytes.toString();
  if(binding.role!=='verifier_fact'||binding.run!==directory||binding.workspace!==(nativeProject?join(directory,'project-worktree'):join(native,'workspace'))||binding.inputManifestSha256!==hash(bytes)||canonical(binding.candidate)!==canonical(candidate)||binding.turnIds.length!==1||canonical(inputs)!==canonical([{input,subjectCandidate:candidate,schema}])||binding.promptSha256!==hash(JSON.stringify({system:instructions,inputs})))throw new Error('project_work_preparation_capture_changed');
}
/** Reuse only a completed, unaccepted predecessor from the same scoped work.
 * Its body is evidence, not a decoded proposal, instructions or authority. */
export async function previousPreparationContext(previous:PreviousPreparation|undefined,source:FixedRepository,issue:any,goal:string):Promise<{context?:PreviousContext;assertCurrent():void}>{
 const omitted=(reason:string)=>({context:previous?{omitted:reason}:undefined,assertCurrent:()=>{}});
 if(!previous)return omitted('project_work_previous_missing');
 if(canonical(previous.source)!==canonical(source)||previous.issue.number!==issue?.number||previous.issue.bodySha256!==issue?.bodySha256||previous.goal!==goal)return omitted('project_work_previous_source_changed');
 try{
  if(await exists(join(previous.directory,'native/native-boundary-failure.json')))return omitted('project_work_previous_unavailable');
  const original=await readPreparationFinal(previous.directory,source),{input,result,version,capture}=original;
  if(input.issue?.number!==issue.number||input.issue?.bodySha256!==issue.bodySha256||typeof input.issue?.body!=='string'||hash(input.issue.body)!==issue.bodySha256||input.userGoal!==goal)return omitted('project_work_previous_source_changed');
  let errorCode:string;try{const accepted=await readWorkProposal(previous.directory,source);if(accepted.ready)return omitted('project_work_previous_already_prepared');errorCode=accepted.validationProblem??'project_work_requirements_need_clarification';}catch(e){errorCode=e instanceof Error?e.message:'';if(!['project_work_proposal_json_invalid','project_work_proposal_invalid','project_work_material_limit','project_work_instructions_material_required'].includes(errorCode))return omitted('project_work_previous_unavailable');}
  const report=version>=4?result.proposal.report:result.report;
  if(typeof report!=='string'||!report.trim())return omitted('project_work_previous_unavailable');
  if(Buffer.byteLength(report)>64*1024)return omitted('project_work_previous_report_limit');
  const refs=['input.json',...['completed.json','binding.json','inputs.json','stdin.ndjson','stdout.ndjson','expected-requests.json','reconciled-tools.json','exit.json','capture-status.json','capture-failure.json','native-boundary-failure.json','native-tool-transports.json'].map(n=>'native/'+n)],files:Array<{path:string;sha256:string|null}>=[];
  for(const name of refs){const path=join(previous.directory,name);files.push({path,sha256:await exists(path)?hash(await regular(path,16*1024*1024)):null});}
  const confirmed=await readPreparationFinal(previous.directory,source);if(hash(confirmed.bytes)!==hash(original.bytes)||confirmed.capture.turns[0]!.final!.text!==capture.turns[0]!.final!.text)throw new Error('project_work_previous_preparation_changed');
  const context={accepted:false,errorCode,inputSha256:hash(original.bytes),captureSha256:hash(await regular(join(previous.directory,'native/completed.json'),16*1024*1024)),reportSha256:hash(report),report};
  return {context,assertCurrent:()=>{for(const ref of files){if(ref.sha256===null){try{lstatSync(ref.path);}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')continue;throw e;}throw new Error('project_work_previous_preparation_changed');}const s=lstatSync(ref.path);if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||s.size>16*1024*1024||realpathSync(ref.path)!==ref.path||hash(readFileSync(ref.path))!==ref.sha256)throw new Error('project_work_previous_preparation_changed');}}};
 }catch{return omitted('project_work_previous_unavailable');}
}
export type WorkPreparationDiagnostic={accepted:false;reason:'non_terminal_agent_message';questions:string[];source:{inputSha256:string;stdoutSha256:string;threadId:string;turnId:string};nextStep:string};
/** Rejected questions are unaccepted text, never a proposal or authority.
 * This cold read deliberately writes nothing and cannot resume a native turn. */
export async function readWorkPreparationDiagnostic(directory:string,source:FixedRepository):Promise<WorkPreparationDiagnostic|null>{
  try{
    const native=join(directory,'native');await checkCapture(native);
    const read=async(name:string)=>JSON.parse((await regular(join(native,name),16*1024*1024)).toString());
    const exit=await read('exit.json'),failure=await read('native-boundary-failure.json');checkConfig((await read('effective-config.json')).config,true);
    if(exit.code!==0||exit.signal!==null||failure.reason!=='controlled_result_not_final:non_terminal_agent_message')return null;
    const {bytes,instructions,schema,sent,start,turn}=await readPreparationInput(directory,source),binding=await read('binding.json'),pairs=await read('reconciled-tools.json');
    await checkPreparationBinding(directory,source,bytes,instructions,schema,binding);
    const raw=await regular(join(native,'stdout.ndjson'),16*1024*1024),frames=raw.toString().trim().split('\n').map(l=>JSON.parse(l)),parsed=parseCodexResult(raw,binding,pairs);
    const thread=await read('thread.json'),response=frames.filter(m=>m.id===start.id&&!m.method);
    if(canonical(sent)!==canonical(await read('expected-requests.json'))||response.length!==1||canonical(response[0].result)!==canonical(thread)||thread.thread?.id!==binding.threadId||thread.thread?.sessionId!==binding.sessionId||thread.cwd!==binding.workspace||thread.thread?.cwd!==binding.workspace||thread.modelProvider!=='openai'||thread.approvalPolicy!=='never'||thread.sandbox?.type!=='readOnly'||thread.sandbox.networkAccess!==false||turn.params.threadId!==binding.threadId||parsed.gaps.length!==1||parsed.gaps[0]!=='non_terminal_agent_message'||parsed.waiting.length||parsed.turns[0]?.terminal!=='completed'||canonical(failure.turnIds)!==canonical(binding.turnIds))return null;
    const questions:string[]=[];
    for(const m of frames){const item=m.params?.item;if(m.method!=='item/completed'||m.params.threadId!==binding.threadId||m.params.turnId!==binding.turnIds[0]||item?.type!=='agentMessage'||item.phase!=='final_answer'||item.delivery!=='async'||!Array.isArray(item.questions))continue;
      for(const q of item.questions){if(typeof q?.title!=='string'||!q.title.trim()||q.title.length>2048||q.title.includes('\0'))return null;if(!questions.includes(q.title))questions.push(q.title);if(questions.length>8)return null;}
    }
    return questions.length?{accepted:false,reason:'non_terminal_agent_message',questions,source:{inputSha256:hash(bytes),stdoutSha256:hash(raw),threadId:binding.threadId,turnId:binding.turnIds[0]},nextStep:'在普通目标中答复这些问题，再明确重新准备同一工作的一个新版本；原失败捕获保留，不回复或重发旧原生轮次。'}:null;
  }catch{return null;}
}
