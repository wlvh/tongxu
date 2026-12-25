import {lstat,mkdir,readdir,realpath,writeFile} from 'node:fs/promises';
import {implementationFileBytes} from './implementation-capture.js';
import {openSync,readSync,closeSync,constants,lstatSync,readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {canonical} from './comparison.js';
import {captureIntegrationGit,readIntegrationGit,readIntegrationGitLaunch,readIntegrationGitRefusal,integrationGitCaptureSha,type GitStep} from './integration-git.js';
import {inspectObjectSource} from './integration-objects.js';
import {exists,regular,gitReadOnly,projectWorkspaceFileLimit,tree as workspaceTree,treeHash} from './repair-workspace.js';
import {hash,privateDirectory} from './snapshot.js';
import {readFailedValidationTests} from './implementation-validation.js';
import {proveUnstartedHistoricalWork} from './formal-candidate-evidence.js';
import {projectModelTestResult,projectTestPlan,testProject,type ProjectContract} from './project-repair.js';
import type {DockerStartGate} from './docker-sandbox.js';

export type WorkIntegrationCriteria={requestId:string;testPlanSha256:string;requirements:{goal:string;acceptance:string[];requirementSha256:string}};
export type WorkIntegrationPreviewInput={repository:string;target:string;H0:string;H:string;B:string;criteria?:WorkIntegrationCriteria};
type IntegrationPlan={workspace:string;candidate:ProjectContract['sourceCandidate'];project:ProjectContract};
const previewStages=['init','merge','prefix-commit'] as const;
type PreviewStage=typeof previewStages[number];
const previewStageFile=(name:string,stage:PreviewStage)=>name===stage||name.startsWith(stage+'-');

// Capture the original requests, receipts and tool output around their full
// read. The final transport gate can then detect replacements synchronously.
// File times may be identical after a same-size overwrite. Always read the
// bytes. Preparation permits timestamp refreshes, transport checks do not.
export function integrationOriginals(directory:string,validated:boolean,include?:readonly string[]|(()=>string[]),allowTimeRefresh=false){
  const changed=()=>new Error('project_work_integration_review_evidence_changed');
  let chunk:Buffer|undefined;
  const read=(path:string,files:readonly string[]|null=null,depth=0):unknown=>{
    if(depth>20)throw changed();
    const stat=lstatSync(path,{bigint:true,throwIfNoEntry:false});
    if(!stat)return null;
    if(stat.isFile()&&stat.nlink===1n){
      if(stat.size>BigInt(implementationFileBytes(path,64*1024*1024)))throw changed();
      const stamp=(value:typeof stat)=>[value.ino,value.dev,value.size,value.mtimeNs,value.ctimeNs].join(':');
      let digest:string;
      if(stat.size>1024n*1024n){
        chunk??=Buffer.allocUnsafe(1024*1024);
        const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
        try{
          const sum=createHash('sha256');
          for(let remaining=Number(stat.size);remaining>0;){
            const n=readSync(fd,chunk,0,Math.min(remaining,chunk.length),null);
            if(!n)throw changed();
            sum.update(chunk.subarray(0,n));remaining-=n;
          }
          digest=sum.digest('hex');
        }finally{closeSync(fd);}
      }else{
        const bytes=readFileSync(path);
        if(BigInt(bytes.length)!==stat.size)throw changed();
        digest=hash(bytes);
      }
      const after=lstatSync(path,{bigint:true});
      if(!after.isFile()||after.nlink!==1n||stamp(after)!==stamp(stat))throw changed();
      const identity=[stat.ino,stat.dev,stat.mode,stat.uid,stat.gid].map(String);
      return [...identity,allowTimeRefresh?null:stamp(stat),digest];
    }
    if(!stat.isDirectory())throw changed();
    const names=files??readdirSync(path).sort().filter(name=>depth
      ?!['worktree','candidate-checkout','work','.git'].includes(name)
      :name==='request.json'||validated&&name==='validation'||previewStages.some(stage=>previewStageFile(name,stage)));
    return [stat.ino.toString(),stat.dev.toString(),...names.map(name=>[name,read(join(path,name),null,depth+1)])];
  };
  const snapshot=()=>canonical(read(directory,typeof include==='function'?include().sort():include));
  const original=snapshot();
  return ()=>{if(snapshot()!==original)throw changed();};
}

const candidateStep=(directory:string,input:WorkIntegrationPreviewInput,tree:string):GitStep=>({
  cwd:join(directory,'objects.git'),args:['hash-object','-t','commit','-w','--stdin'],
  stdin:Buffer.from('tree '+tree+'\nparent '+input.B+'\nparent '+input.H+
    '\nauthor Tongxu integration <integration@example.invalid> 0 +0000\ncommitter Tongxu integration <integration@example.invalid> 0 +0000\n\nTongxu checked project integration\n')
});
const commitIdentity=(bytes:Buffer)=>createHash('sha1').update(Buffer.from('commit '+bytes.length+'\0')).update(bytes).digest('hex');

type ValidationStage='candidate'|'init'|'checkout';
const attemptName=(n:number,stage:ValidationStage='candidate')=>n===1?stage:stage+'-'+n;

async function validationAttempt(verification:string,step:GitStep,stage:ValidationStage='candidate'){
  await privateDirectory(verification,false);
  const files=await readdir(verification),count=files.filter(name=>name===stage||name.startsWith(stage+'-')).length;
  if(!count)throw new Error('project_work_integration_commit_unverified');
  const attempts=Array.from({length:count},(_,i)=>attemptName(i+1,stage)),names=new Set(files);
  if(!attempts.every(name=>names.has(name)))throw new Error('project_work_integration_commit_unverified');
  const refusal=async(name:string)=>{
    const path=join(verification,name);
    await privateDirectory(path,false);
    if(canonical((await readdir(path)).sort())!==canonical(['launch.json','not-started.json','stdin.bin']))
      throw new Error('project_work_integration_commit_unverified');
    const proof=await readIntegrationGitRefusal(path,step);
    if(proof.originals['not-started.json']?.toString()!==canonical({reason:proof.reason,spawnInvoked:false}))
      throw new Error('project_work_integration_commit_unverified');
    return proof;
  };
  for(const name of attempts.slice(0,-1))await refusal(name);
  const name=attemptName(count,stage),path=join(verification,name);
  if(!await exists(join(path,'not-started.json')))return {path};
  // Refuse a claimed non-start if any later step may have run.
  if(files.some(file=>!attempts.includes(file)&&!(stage!=='candidate'&&
      (file==='worktree'||/^candidate(-\d+)?$/.test(file)||stage==='checkout'&&/^init(-\d+)?$/.test(file)))))throw commitUnknown();
  return {path,notStarted:await refusal(name),next:attemptName(count+1,stage)};
}

async function validationPrefix(verification:string,step:GitStep,H:string){
  const workspace=join(verification,'worktree'),commands=verificationGit(workspace,H);
  const candidate=await validationAttempt(verification,step);
  if(candidate.notStarted)return {...candidate,stage:'candidate' as const};
  const result=await readIntegrationGit(candidate.path,step);
  if(!result.successful||result.stdout.toString().trim()!==H)throw commitUnknown();
  // After init this is itself a repository. privateDirectory is for
  // evidence directories outside Git, so check the owned checkout directly.
  const stat=await lstat(workspace);
  if(!stat.isDirectory()||await realpath(workspace)!==workspace||(stat.mode&0o077)||
     process.getuid&&stat.uid!==process.getuid())throw commitUnknown();
  const init=await validationAttempt(verification,commands.init,'init');
  if(init.notStarted){
    if((await readdir(workspace)).length)throw commitUnknown();
    return {...init,stage:'init' as const,candidate:candidate.path};
  }
  if(!(await readIntegrationGit(init.path,commands.init)).successful||
     (await regular(join(workspace,'.git','objects','info','alternates'))).toString()!==join(step.cwd,'objects')+'\n')
    throw commitUnknown();
  const checkout=await validationAttempt(verification,commands.checkout,'checkout');
  if(checkout.notStarted){
    if(canonical(await readdir(workspace))!==canonical(['.git'])||await exists(join(workspace,'.git','index'))||
       !(await regular(join(workspace,'.git','HEAD'))).toString().startsWith('ref: refs/heads/'))throw commitUnknown();
    return {...checkout,stage:'checkout' as const,candidate:candidate.path};
  }
  return {...candidate,stage:'complete' as const};
}

const commitUnknown=()=>new Error('project_work_integration_commit_unverified');
const testsUnknown=()=>new Error('project_work_integration_test_candidate_changed');
const pending=(input:WorkIntegrationPreviewInput)=>({state:'pending_or_unknown' as const,B:input.B});
const testName=(n:number)=>n===1?'tests':'tests-'+n;
const verificationGit=(workspace:string,H:string)=>({
  init:{cwd:workspace,args:['init','--object-format=sha1','--template='],stdin:Buffer.alloc(0)},
  checkout:{cwd:workspace,args:['checkout','--detach',H],stdin:Buffer.alloc(0)}
});
function integrationPlan(workspace:string,project:ProjectContract,input:WorkIntegrationPreviewInput,H:string):IntegrationPlan{
  const candidate={...project.sourceCandidate,H,B:input.B,target:input.target};
  return {workspace,candidate,project:{...project,sourceCandidate:candidate}};
}

async function checkoutTree(workspace:string,H:string,T:string){
  if(await gitReadOnly(workspace,['rev-parse','HEAD','HEAD^{tree}'])!==H+'\n'+T)
    throw commitUnknown();
  const files=await workspaceTree(workspace,true),rows=(await gitReadOnly(workspace,['ls-tree','-r','-z',H])).split('\0').filter(Boolean);
  if(rows.length!==Object.keys(files).length)throw commitUnknown();
  for(const row of rows){
    const [entry,path]=row.split('\t'),file=path&&files[path];
    if(!file)throw commitUnknown();
    const bytes=await regular(join(workspace,path),projectWorkspaceFileLimit);
    const object=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
    if(hash(bytes)!==file.sha256||entry!==((file.executable??0)&0o100?'100755':'100644')+' blob '+object)
      throw commitUnknown();
  }
  return treeHash(files);
}

async function readValidationSetup(directory:string,input:WorkIntegrationPreviewInput,T:string,attemptPath:string,project?:ProjectContract){
  const verification=join(directory,'validation'),step=candidateStep(directory,input,T),H=commitIdentity(step.stdin);
  const workspace=join(verification,'worktree'),git=verificationGit(workspace,H);
  const [candidate,init,checkout]=await Promise.all([
    readIntegrationGit(attemptPath,step),readIntegrationGit((await validationAttempt(verification,git.init,'init')).path,git.init),
    readIntegrationGit((await validationAttempt(verification,git.checkout,'checkout')).path,git.checkout)
  ]);
  if(!candidate.successful||candidate.stdout.toString().trim()!==H||!init.successful||!checkout.successful||
     (await regular(join(workspace,'.git','objects','info','alternates'))).toString()!==join(directory,'objects.git','objects')+'\n')
    throw commitUnknown();
  const bytes=await regular(join(verification,'plan.json')),plan=JSON.parse(bytes.toString()) as IntegrationPlan;
  if(!plan.project.projectFiles||plan.workspace!==workspace||
     bytes.toString()!==canonical(integrationPlan(workspace,project??plan.project,input,H))||
     input.criteria&&plan.project.testPlanSha256!==input.criteria.testPlanSha256)
    throw testsUnknown();
  const sourceTreeSha256=await checkoutTree(workspace,H,T);
  const binding={input,H,T,sourceTreeSha256,planSha256:hash(bytes),git:[candidate,init,checkout].map(integrationGitCaptureSha)};
  const setup=join(verification,'setup.json'),sealed=await exists(setup);
  if(sealed&&(await regular(setup)).toString()!==canonical(binding))throw commitUnknown();
  return {plan,binding,sealed};
}

type ValidationSetup=Awaited<ReturnType<typeof readValidationSetup>>;
async function readValidationTests(verification:string,{plan,binding,sealed}:ValidationSetup,startingFirstAttempt=false,expectedImage?:string,readOnly=false){
  const files=new Set(await readdir(verification)),attempts=new Set<string>();
  for(const name of files){
    if(!/^tests(?:-|$)/.test(name))continue;
    const match=/^(tests(?:-[0-9]+)?)(?:-(?:admission|refusal)\.json)?$/.exec(name);
    if(!match)throw testsUnknown();
    attempts.add(match[1]!);
  }
  const receiptPath=join(verification,'receipt.json'),hasReceipt=files.has('receipt.json');
  let previousSha256:string|null=null,reason='project_work_integration_tests_not_started';
  const setupSha256=hash(canonical(binding));
  const admission=(name:string)=>({setupSha256,name,previousSha256});
  for(let n=1;n<=attempts.size;n++){
    const name=testName(n),directory=join(verification,name),last=n===attempts.size;
    const registered=files.has(name+'-admission.json'),refused=files.has(name+'-refusal.json');
    if(!attempts.has(name)||(!registered&&(sealed||n!==1||refused))||(n===1&&registered&&!sealed)||
       registered&&(await regular(directory+'-admission.json')).toString()!==canonical(admission(name)))
      throw testsUnknown();
    if(refused){
      const bytes=await regular(directory+'-refusal.json'),proof=JSON.parse(bytes.toString());
      if(files.has(name)||typeof proof.reason!=='string'||bytes.toString()!==canonical({admission:admission(name),reason:proof.reason,testInvoked:false}))
        throw testsUnknown();
      reason=proof.reason;previousSha256=hash(bytes);continue;
    }
    if(!files.has(name))throw testsUnknown(); // A registered request may still be on its way to the runner.
    await privateDirectory(directory,false);
    if(await exists(join(directory,'result.json'))){
      if(!last)throw testsUnknown();
      const original=await readFailedValidationTests(directory,plan,false,undefined,readOnly&&hasReceipt?'recorded':'execution');
      const {H,T,input,planSha256,sourceTreeSha256}=binding;
      const captures=(await readdir(directory)).filter(path=>path.startsWith('tool-')).sort();
      const expected=Array.from({length:original.result.tools.length},(_,i)=>'tool-'+i).sort();
      if(expectedImage&&original.imageId!==expectedImage||original.result.T!==T||original.result.sourceInput.executionView!=='project_candidate_checkout'||
         treeHash(original.tested)!==sourceTreeSha256||canonical(captures)!==canonical(expected))
        throw testsUnknown();
      const receipt={input,H,T,planSha256,resultSha256:hash(canonical(original.result))};
      if(hasReceipt&&(await regular(receiptPath)).toString()!==canonical(receipt))throw testsUnknown();
      const result={state:original.result.passed?'tested' as const:'failed' as const,H,B:input.B,target:input.target,T,
        tests:projectModelTestResult(original.result),formalReview:'not_run',published:false};
      return {kind:'result' as const,receipt,result,hasReceipt};
    }
    // A failed read-only observation and a refused probe have different
    // originals. Missing results alone prove neither kind of non-start.
    const probe=join(directory,'runtime/probe');
    if(!await exists(join(directory,'runtime')))throw testsUnknown();
    const originals=await proveUnstartedHistoricalWork(directory,plan.workspace,plan.project,false,undefined,expectedImage);
    if(await exists(probe)){
      if((await regular(join(probe,'stdout'))).length||(await regular(join(probe,'stderr'))).length)throw testsUnknown();
      reason=JSON.parse((await regular(join(probe,'execution.json'))).toString()).reason;
    }else reason='docker_existing_runtime_unavailable';
    if(typeof reason!=='string')throw testsUnknown();
    previousSha256=hash(canonical({admission:admission(name),originals:[...originals.keys()]}));
  }
  // Only the controller that just finished setup can start with no attempt
  // records. A later reader cannot tell an empty slot from missing evidence.
  if(hasReceipt||!attempts.size&&!startingFirstAttempt)throw testsUnknown();
  await projectTestPlan(plan.project);
  const name=testName(attempts.size+1);
  return {kind:'unstarted' as const,name,admission:admission(name),reason};
}

export async function readWorkIntegrationValidation(directory:string,input:WorkIntegrationPreviewInput,onTested?:(project:ProjectContract)=>void,expectedImage?:string){
  const verification=join(directory,'validation');
  if(!await exists(verification))return null;
  try{
    const preview=await readWorkIntegrationPreview(directory,input);
    if(preview?.state!=='clean')throw commitUnknown();
    const step=candidateStep(directory,input,preview.tree);
    const attempt=await validationPrefix(verification,step,commitIdentity(step.stdin));
    if(attempt.notStarted)return {state:'not_started' as const,B:input.B,reason:attempt.notStarted.reason};
    const setup=await readValidationSetup(directory,input,preview.tree,attempt.path);
    const tests=await readValidationTests(verification,setup,false,expectedImage,true);
    if(tests.kind==='unstarted')return {state:'not_started' as const,B:input.B,reason:tests.reason};
    if(tests.hasReceipt&&tests.result.state==='tested')onTested?.(setup.plan.project);
    return tests.hasReceipt?tests.result:{...tests.result,state:'receipt_pending' as const,outcome:tests.result.state};
  }catch{return pending(input);}
}

export async function validateWorkIntegration(directory:string,input:WorkIntegrationPreviewInput,
  project:ProjectContract,check:()=>Promise<void>,authorize:(workspace:string,H:string)=>Promise<DockerStartGate>,expectedImage?:string){
  const preview=await readWorkIntegrationPreview(directory,input);
  if(input.criteria&&project.testPlanSha256!==input.criteria.testPlanSha256)throw testsUnknown();
  if(preview?.state!=='clean'||!project.projectFiles)throw new Error('project_work_integration_clean_preview_required');
  const verification=join(directory,'validation'),step=candidateStep(directory,input,preview.tree),H=commitIdentity(step.stdin);
  const put=(path:string,value:unknown)=>writeFile(path,canonical(value),{flag:'wx',mode:0o600});
  const mutexPath=join(directory,'validation-controller.sqlite');
  await privateDirectory(directory,false);
  try{await writeFile(mutexPath,'',{flag:'wx',mode:0o600});}
  catch(error){if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error;}
  await regular(mutexPath);
  // Only this combination is serialized across awaits. Work and queue
  // authority locks are acquired later, just for the synchronous Docker start.
  const mutex=new DatabaseSync(mutexPath);
  try{
    try{mutex.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE');}
    catch(error){if((error as {errcode?:number}).errcode===5)return pending(input);throw error;}
    await check();
    let previous:Awaited<ReturnType<typeof validationPrefix>>|null=null;
    if(await exists(verification)){
      try{previous=await validationPrefix(verification,step,H);}catch{return pending(input);}
    }else await privateDirectory(verification,true);
    let path=previous&&'candidate' in previous?previous.candidate:previous?.path;
    const fresh=!previous||previous.next!==undefined;
    const workspace=join(verification,'worktree');
    if(fresh){
      const stage=previous?.stage??'candidate';
      const name=(key:ValidationStage)=>key===stage?previous?.next??key:key;
      const git=async(destination:string,command:GitStep,before=check)=>{
        const result=await captureIntegrationGit(join(verification,destination),command,effect=>effect(),before);
        if(!result.successful)throw new Error('project_work_integration_git_unavailable');
        return result.stdout.toString().trim();
      };
      if(stage==='candidate'){
        path=join(verification,name('candidate'));
        if(await git(name('candidate'),step,async()=>{
          if((await validationAttempt(verification,step)).path!==path)throw commitUnknown();
          await check();
        })!==H)throw commitUnknown();
        await mkdir(workspace,{mode:0o700});
      }
      const setup=verificationGit(workspace,H);
      if(stage!=='checkout'){
        await git(name('init'),setup.init);
        await mkdir(join(workspace,'.git','objects','info'),{recursive:true,mode:0o700});
        await writeFile(join(workspace,'.git','objects','info','alternates'),join(directory,'objects.git','objects')+'\n',{flag:'wx',mode:0o600});
      }
      await git(name('checkout'),setup.checkout);
      await put(join(verification,'plan.json'),integrationPlan(workspace,project,input,H));
    }
    const setup=await readValidationSetup(directory,input,preview.tree,path!,project).catch(error=>{
      if(fresh)throw error;
      return null;
    });
    if(!setup)return pending(input);
    if(fresh){await put(join(verification,'setup.json'),setup.binding);setup.sealed=true;}
    let tests=await readValidationTests(verification,setup,fresh,expectedImage).catch(error=>{if(fresh)throw error;return null;});
    if(!tests)return pending(input);
    if(tests.kind==='unstarted'){
      const testDirectory=join(verification,tests.name);
      await put(testDirectory+'-admission.json',tests.admission);
      let gate:DockerStartGate;
      try{await check();gate=await authorize(workspace,H);}
      catch(error){
        const reason=error instanceof Error?error.message:'project_work_integration_test_authority_unavailable';
        await put(testDirectory+'-refusal.json',{admission:tests.admission,reason,testInvoked:false});
        throw error;
      }
      await testProject(workspace,testDirectory,setup.plan.project,{...gate,expectedImage:expectedImage??gate.expectedImage});
      tests=await readValidationTests(verification,setup,false,expectedImage);
      if(tests.kind!=='result')throw testsUnknown();
    }
    if(!tests.hasReceipt){
      await check();
      const receiptPath=join(verification,'receipt.json');
      try{await put(receiptPath,tests.receipt);}
      catch(error){
        if((error as NodeJS.ErrnoException).code!=='EEXIST'||(await regular(receiptPath)).toString()!==canonical(tests.receipt))throw error;
      }
    }
    return tests.result;
  }finally{if(mutex.isTransaction)mutex.exec('ROLLBACK');mutex.close();}
}

const previewInit=(directory:string):GitStep=>({cwd:join(directory,'objects.git'),
  args:['init','--bare','--object-format=sha1','--template='],stdin:Buffer.alloc(0)});

/** Recognize an interrupted first preparation with no later stage or test to replay. */
export async function inspectSharedPreparation(directory:string,input:WorkIntegrationPreviewInput,bytes:string){
  const member=join(directory,'member-1'),init=join(member,'init'),step=previewInit(member);
  const layout=[[directory,['member-1','shared-tests.json']],
    [member,['init','objects.git','request.json']],[init,['launch.json','stdin.bin']],[step.cwd,[]]] as const;
  for(const [path,expected] of layout){
    await privateDirectory(path,false);
    if(canonical((await readdir(path)).sort())!==canonical(expected))throw previewChanged();
  }
  const checkpoint=integrationOriginals(directory,false,['shared-tests.json','member-1'],true);
  const unchanged=()=>{
    for(const [path,expected] of layout)if(canonical(readdirSync(path).sort())!==canonical(expected))throw previewChanged();
    checkpoint();
  };
  const request=await regular(join(member,'request.json')),tests=await regular(join(directory,'shared-tests.json'));
  if(request.toString()!==canonical(input)||tests.toString()!==bytes)throw previewChanged();
  const launch=await readIntegrationGitLaunch(init,step);
  unchanged();
  return {sha256:hash(canonical({directory,requestSha256:hash(request),testPlanSha256:hash(tests),launch})),unchanged};
}
const mergeStep=(directory:string,source:WorkIntegrationPreviewInput):GitStep=>({cwd:join(directory,'objects.git'),
  args:['merge-tree','--write-tree','--name-only','-z',source.B,source.H],stdin:Buffer.alloc(0),maxBytes:1024*1024});
const previewWaiting=(input:WorkIntegrationPreviewInput)=>({state:'pending_or_unknown' as const,...input});
const previewRefused=(input:WorkIntegrationPreviewInput,reason:string)=>({state:'not_started' as const,...input,reason});
const previewChanged=()=>new Error('project_work_integration_preview_changed');

async function readPreviewGitAttempt(directory:string,stage:PreviewStage,step:GitStep){
  const names=new Set((await readdir(directory)).filter(name=>previewStageFile(name,stage)));
  const name=(index:number)=>index===0?stage:stage+'-'+(index+1);
  const ordered=Array.from({length:names.size},(_,i)=>name(i));
  if(ordered.some(attempt=>!names.has(attempt)))throw previewChanged();
  const assertOriginal=integrationOriginals(directory,false,ordered,true);
  let reason:string|undefined;
  for(const [index,attempt] of ordered.entries()){
    const path=join(directory,attempt);
    await privateDirectory(path,false);
    if(index===ordered.length-1&&!await exists(join(path,'not-started.json'))){
      const capture=await readIntegrationGit(path,step);
      assertOriginal();
      return {capture,assertOriginal};
    }
    if(canonical((await readdir(path)).sort())!==canonical(['launch.json','not-started.json','stdin.bin']))throw previewChanged();
    const proof=await readIntegrationGitRefusal(path,step);
    const launch=proof.originals['launch.json']!.toString();
    if(launch!==canonical(JSON.parse(launch))||
       proof.originals['not-started.json']?.toString()!==canonical({reason:proof.reason,spawnInvoked:false}))throw previewChanged();
    reason=proof.reason;
  }
  assertOriginal();
  return {next:name(names.size),reason,assertOriginal};
}

async function startPreviewGit(directory:string,step:GitStep,
  attempt:{next:string;assertOriginal:()=>void},check:()=>Promise<void>,assertInput:()=>void){
  const path=join(directory,attempt.next);
  try{
    // The capture's exclusive directory creation admits one writer for this attempt across requests.
    return await captureIntegrationGit(path,step,effect=>{
      attempt.assertOriginal();
      assertInput();
      return effect();
    },check);
  }catch(error){
    const problem=error as NodeJS.ErrnoException;
    if(problem.code==='EEXIST'&&problem.syscall==='mkdir'&&problem.path===path)return null;
    throw error;
  }
}

async function readPreviewStages(directory:string,input:WorkIntegrationPreviewInput){
  await privateDirectory(directory,false);
  const assertRequest=integrationOriginals(directory,false,['request.json'],true);
  if((await regular(join(directory,'request.json'))).toString()!==canonical(input))throw previewChanged();
  const init=await readPreviewGitAttempt(directory,'init',previewInit(directory));
  const merge=await readPreviewGitAttempt(directory,'merge',mergeStep(directory,input));
  assertRequest();
  return {init,merge,assertRequest};
}

async function previewAlternates(repositories:string[]){
  const objects=(await Promise.all(repositories.map(inspectObjectSource))).map(source=>source.objectDirectory);
  return [...new Set(objects)].join('\n')+'\n';
}
const alternatesFile='objects.git/objects/info/alternates';
async function previewObjectCheckpoint(directory:string,repositories:string[]){
  const paths=[alternatesFile,'objects.git/HEAD','objects.git/config'];
  const assertOriginal=integrationOriginals(directory,false,paths,true);
  const [alternates]=await Promise.all(paths.map(path=>regular(join(directory,path))));
  if(alternates!.toString()!==await previewAlternates(repositories))throw previewChanged();
  assertOriginal();
  return assertOriginal;
}

export async function readWorkIntegrationPreview(directory:string,source:WorkIntegrationPreviewInput){
  if(!await exists(directory))return null;
  try{
    const {init,merge}=await readPreviewStages(directory,source);
    if(!init.capture?.successful){
      if(init.reason!==undefined&&merge.next==='merge'){
        await privateDirectory(previewInit(directory).cwd,false);
        if(!(await readdir(previewInit(directory).cwd)).length)return previewRefused(source,init.reason);
      }
      return previewWaiting(source);
    }
    if(!merge.capture){
      if(merge.reason===undefined)return previewWaiting(source);
      await regular(join(directory,alternatesFile));
      return previewRefused(source,merge.reason);
    }
    const git=merge.capture;
    const captureSha256=integrationGitCaptureSha(git),[tree,...rest]=git.stdout.toString().split('\0');
    if(tree&&/^[a-f0-9]{40}$/.test(tree)&&git.successful)return {state:'clean' as const,...source,tree,captureSha256};
    if(/^[a-f0-9]{40}$/.test(tree??'')&&git.exit.code===1&&git.exit.signal===null&&!git.exit.limited&&!git.exit.spawnError&&!git.exit.gateError){
      const boundary=rest.indexOf('');
      if(boundary>0)return {state:'conflicts' as const,...source,paths:rest.slice(0,boundary),captureSha256};
    }
    return {state:'git_failed' as const,...source,captureSha256};
  }catch{return previewWaiting(source);}
}

export async function previewWorkIntegration(directory:string,source:WorkIntegrationPreviewInput,repository:string|string[],check:()=>Promise<void>){
  if(![source.H0,source.H,source.B].every(sha=>/^[a-f0-9]{40}$/.test(sha)))throw previewChanged();
  await check();
  let fresh=true;
  try{await privateDirectory(directory,true);}
  catch(error){if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error;fresh=false;}
  const initStep=previewInit(directory);
  if(fresh){
    await writeFile(join(directory,'request.json'),canonical(source),{flag:'wx',mode:0o600});
    await mkdir(initStep.cwd,{mode:0o700});
  }
  const repositories=typeof repository==='string'?[repository]:repository;
  const stages=await readPreviewStages(directory,source).catch(()=>null);
  if(!stages)return previewWaiting(source);
  const {init,merge,assertRequest}=stages;
  let assertInit=init.assertOriginal;
  let initializedNow=false;
  if(init.next!==undefined){
    if((!fresh&&init.reason===undefined)||merge.next!=='merge')return previewWaiting(source);
    const empty=await privateDirectory(initStep.cwd,false).then(()=>readdir(initStep.cwd)).catch(()=>null);
    if(!empty||empty.length)return previewWaiting(source);
    const result=await startPreviewGit(directory,initStep,init,check,()=>{
      assertRequest();
      if(readdirSync(initStep.cwd).length)throw previewChanged();
    });
    if(!result)return previewWaiting(source);
    if(!result.successful)throw new Error('project_work_integration_git_unavailable');
    const initialized=await readPreviewGitAttempt(directory,'init',initStep).catch(()=>null);
    if(!initialized?.capture||integrationGitCaptureSha(initialized.capture)!==integrationGitCaptureSha(result))return previewWaiting(source);
    assertInit=initialized.assertOriginal;
    await mkdir(join(initStep.cwd,'objects','info'),{recursive:true,mode:0o700});
    await writeFile(join(directory,alternatesFile),await previewAlternates(repositories),{flag:'wx',mode:0o600});
    initializedNow=true;
  }else if(!init.capture.successful)return previewWaiting(source);
  // The controller that finished init owns the first merge. A cold retry needs a recorded refusal.
  if(merge.next!==undefined&&(initializedNow||merge.reason!==undefined)){
    const assertObjects=await previewObjectCheckpoint(directory,repositories).catch(()=>null);
    if(!assertObjects)return previewWaiting(source);
    await startPreviewGit(directory,mergeStep(directory,source),merge,check,()=>{
      assertRequest();
      assertInit();
      assertObjects();
    });
  }
  return readWorkIntegrationPreview(directory,source);
}

/** Fold the current project base and each independent work commit in the
 * fixed receipt order. Each intermediate commit has its own Git capture;
 * the last step uses ordinary combination validation and receipt recovery. */
export async function sharedWorkIntegration(directory:string,binding:Omit<WorkIntegrationPreviewInput,'H'>,
  baseRepository:string,members:Array<{H:string;workspace:string}>,check?:()=>Promise<void>){
  let previous=binding.B;
  const repositories=[baseRepository];
  for(const [index,member] of members.entries()){
    const step=join(directory,'member-'+(index+1)),input={...binding,B:previous,H:member.H};
    repositories.push(member.workspace);
    const preview=check?await previewWorkIntegration(step,input,repositories,check):await readWorkIntegrationPreview(step,input);
    if(preview?.state!=='clean')return {preview,input,directory:step};
    if(index===members.length-1)return {preview,input,directory:step};
    const command=candidateStep(step,input,preview.tree);
    const attempt=await readPreviewGitAttempt(step,'prefix-commit',command).catch(()=>null);
    let capture=attempt?.capture;
    if(attempt?.next!==undefined){
      const following=join(directory,'member-'+(index+2));
      if(await exists(following))return {preview:previewWaiting(input),input,directory:step};
      if(!check)return {preview:attempt.reason===undefined?previewWaiting(input):previewRefused(input,attempt.reason),input,directory:step};
      const assertObjects=await previewObjectCheckpoint(step,repositories).catch(()=>null);
      if(!assertObjects)return {preview:previewWaiting(input),input,directory:step};
      const names=(await readdir(step)).filter(name=>name==='request.json'||
        previewStageFile(name,'init')||previewStageFile(name,'merge'));
      const assertPreview=integrationOriginals(step,false,names,true);
      capture=await startPreviewGit(step,command,attempt,async()=>{
        await check();
        if(canonical(await readWorkIntegrationPreview(step,input))!==canonical(preview))throw previewChanged();
      },()=>{assertPreview();assertObjects();})??undefined;
    }
    previous=commitIdentity(command.stdin);
    if(!capture?.successful||capture.stdout.toString().trim()!==previous)
      return {preview:{state:'pending_or_unknown' as const},input,directory:step};
    repositories.push(join(step,'objects.git'));
  }
  throw new Error('project_shared_supplement_members_required');
}
