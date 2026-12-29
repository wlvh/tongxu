import {lstatSync,readFileSync,readdirSync,realpathSync} from 'node:fs';
import {basename,dirname,join} from 'node:path';
import {checkMetadataModelRequests} from './ai-execution.js';
import {exactKeys} from './authority-contract.js';
import {cliVersion} from './cli-capabilities.js';
import {canonical} from './comparison.js';
import type {ResultBinding} from './codex-results.js';
import {capturedExternalExecutable} from './external-executable.js';
import {readCaptureGapOriginals} from './formal-capture-gap.js';
import {reviewFileBytes} from './implementation-capture.js';
import {codexSubscriptionProvider} from './live-codex.js';
import {boundedConfigWarning} from './project-work-current.js';
import {closedFormalReviewThread,interruptedReviewPage,nativeCaptureFileLimit,verifyImplementationHistory} from './repair-native.js';
import {readingReviewHistory} from './review-process-history.js';
import {ownedProcessGroupEnded,regular} from './repair-workspace.js';
import {hash} from './snapshot.js';

const invalid=():never=>{throw new Error('formal_resume_original_changed');};
const probe='thread-before-resume';
const streams=['stdin.ndjson','stdout.ndjson','stderr.txt'];
const common=[...streams,'process.json','exit.json','launch.json','capture-status.json'];
const primary=[...common,'executable.json','expected-requests.json'];
type Frame=Record<string,any>;

function notification(frame:Frame){
  if(frame.method==='configWarning'||frame.method==='deprecationNotice')return boundedConfigWarning(frame);
  const stamp=Object.hasOwn(frame,'emittedAtMs');
  if(!exactKeys(frame,stamp?['method','params','emittedAtMs']:['method','params'])||
     stamp&&(!Number.isSafeInteger(frame.emittedAtMs)||frame.emittedAtMs<0))return false;
  switch(frame.method){
    case 'skills/changed':return exactKeys(frame.params,[]);
    case 'account/updated':return frame.params?.authMode==='chatgpt'&&exactKeys(frame.params,['authMode','planType','reason']);
    case 'remoteControl/status/changed':return exactKeys(frame.params,['status','serverName','installationId','environmentId']);
    default:return false;
  }
}

// Capture the complete inventory. A new turn intent, partial file or extra
// directory also invalidates a previously observed refusal.
function capture(directory:string,files:Record<string,string>,kind:'probe'|'fix-account'|'primary'='primary',archived=false){
  const query=kind==='probe';
  const root=query?join(directory,probe):directory,names=query?common:primary;
  const inventory=kind==='primary'?[...primary,probe]:[...names];
  if(!lstatSync(root).isDirectory()||realpathSync(root)!==root||
     canonical(readdirSync(root).sort())!==canonical(inventory.sort()))invalid();
  const refs=readCaptureGapOriginals(root,names,undefined,false,archived);
  for(const [name,ref] of Object.entries(refs)){
    if(ref.bytes>reviewFileBytes(name,nativeCaptureFileLimit))invalid();
    files[query?join(probe,name):name]=ref.sha256;
  }
  const read=(name:string)=>{
    const bytes=readFileSync(join(root,name));
    if(hash(bytes)!==refs[name]?.sha256)invalid();
    return bytes.toString();
  };
  const json=(name:string)=>JSON.parse(read(name));
  const pid=json('process.json').pid,launch=json('launch.json'),exit=json('exit.json');
  const start=Date.parse(launch.startedAt),end=Date.parse(exit.at);
  if(!archived&&!ownedProcessGroupEnded(pid)||launch.status!=='launch_registered'||
     !Number.isFinite(start)||!Number.isFinite(end)||start>end)invalid();
  return {read,json,launch,pid,start,end,refs};
}

function transcript(lane:ReturnType<typeof capture>,expected:Frame[],version:string,real:boolean){
  const frames=(name:string):Frame[]=>{
    const raw=lane.read(name);
    if(!raw.endsWith('\n'))invalid();
    return raw.slice(0,-1).split('\n').map(line=>JSON.parse(line));
  };
  const sent=frames('stdin.ndjson'),received=frames('stdout.ndjson');
  const replies=received.filter(m=>!Object.hasOwn(m,'method'));
  if(canonical(sent)!==canonical(expected)||received.some(m=>Object.hasOwn(m,'method')&&!notification(m))||
     replies.length!==sent.length-1||received.at(-1)!==replies.at(-1)||
     replies.some((m,i)=>m.id!==i+1||i<replies.length-1&&(!exactKeys(m,['id','result'])||!m.result))||
     real&&!replies[0]?.result?.userAgent?.includes('/'+version+' '))invalid();
  return replies;
}

function writerTranscript(directory:string,source:string,executable:string,binding:ResultBinding,modelProvider:string,archived=false){
  const {threadId,workspace:cwd}=binding;
  const files:Record<string,string>={};
  const main=capture(directory,files,'primary',archived),lookup=capture(directory,files,'probe',archived);
  const identity=main.json('executable.json'),version=cliVersion(identity.version,'codex'),real=binding.sourceKind==='native_capture';
  if(main.pid===lookup.pid||main.start>lookup.start||lookup.end>main.end||
     identity.path!==executable||!capturedExternalExecutable(identity.externalSelection,executable)||
     identity.realpath!==identity.externalSelection.realpath||identity.sha256!==identity.externalSelection.sha256||
     [main,lookup].some(({launch})=>launch.command!==executable||launch.cwd!==cwd||
       canonical(launch.args)!=='["app-server","--listen","stdio://"]'||
       canonical(launch.executableSelection)!==canonical(identity.externalSelection)))invalid();
  const initialize=(name:string,version:string)=>[
    {id:1,method:'initialize',params:{clientInfo:{name,version},capabilities:{experimentalApi:true}}},
    {method:'initialized',params:{}}
  ];
  const history=transcript(lookup,[...initialize('tongxu-formal-review-readback','1.0.0'),
    {id:2,method:'thread/read',params:{threadId,includeTurns:true}}],version,real)[1]!;
  if(!exactKeys(history,['id','result'])||!['notLoaded','idle'].includes(history.result?.thread?.status?.type))invalid();

  const contract:Frame[]=main.json('expected-requests.json');
  const models=contract.slice(5,-1);
  checkMetadataModelRequests(models);
  const requested=JSON.parse(readFileSync(join(source,'native-project.json'),'utf8')).requested;
  const resumeId=5+models.length;
  const expected=[...initialize('tongxu-controlled-repair','0.1.0'),
    {id:2,method:'account/read',params:{refreshToken:false}},
    {id:3,method:'config/read',params:{includeLayers:false,cwd}},
    {id:4,method:'account/rateLimits/read',params:{}},
    ...models.map((row,i)=>({id:5+i,method:'model/list',params:row.params})),
    {id:resumeId,method:'thread/resume',params:{threadId,cwd,excludeTurns:true,...(requested?{sandbox:requested}:{})}}
  ];
  if(canonical(contract)!==canonical(expected))invalid();
  const replies=transcript(main,expected,version,real);
  if(replies[1]?.result?.account?.type!=='chatgpt'||!codexSubscriptionProvider(replies[2]?.result?.config,modelProvider)||
     replies[3]?.result?.ordinaryUsageAllowed!==true||canonical(replies.at(-1))!==canonical({
       id:resumeId,error:{code:-32600,message:'thread '+threadId+' already has an active writer'}}))invalid();
  const refs={...main.refs};
  for(const [name,ref] of Object.entries(lookup.refs))refs[join(probe,name)]=ref;
  return {files,thread:history.result.thread,refs};
}

// The asynchronous check below is required before taking the thread. An
// immutable resume link seals its exact inventory. Re-check that inventory
// and the same refusal protocol when reading a later stage synchronously.
export function sealedWriterRefusal(directory:string,source:string,binding:ResultBinding,executable:string,digest:string){
  const settings=JSON.parse(readFileSync(join(source,'native-project.json'),'utf8'));
  const {files,thread,refs}=writerTranscript(directory,source,executable,binding,settings.modelProvider);
  if(hash(canonical(files))!==digest||thread.id!==binding.threadId||thread.sessionId!==binding.sessionId||
     thread.cwd!==binding.workspace||thread.ephemeral!==false||!Array.isArray(thread.turns)||
     !binding.turnIds.length||canonical(thread.turns.slice(-binding.turnIds.length).map((t:Frame)=>[t.id,t.status]))!==
       canonical(binding.turnIds.map(id=>[id,'completed'])))invalid();
  return refs;
}

// This proves only what the rejected client did, never that another writer
// has ended. A new attempt must still obtain the original thread and lease.
export async function verifyReviewWriterRefusal(directory:string,source:string,operationDirectory:string,executable:string,ordinal=1){
  try{
    if(!Number.isInteger(ordinal)||ordinal<1||ordinal>128||directory!==source+'-continued'.repeat(ordinal)||dirname(source)!==operationDirectory||
       !/^round-[1-9]\d*-correctness-initial(?:-continued)*$/.test(basename(source)))invalid();
    const archived=readingReviewHistory();
    const original=await closedFormalReviewThread(source,archived?'history':'resume');
    if(original.binding.run!==operationDirectory||original.executable!==executable)invalid();
    const {files,thread}=writerTranscript(directory,source,executable,original.binding,original.modelProvider,archived);
    verifyImplementationHistory(thread,original,original.binding.workspace);
    const fixed=canonical(files);
    const assertCurrent=()=>{
      try{
        const now:Record<string,string>={};
        capture(directory,now,'primary',archived);capture(directory,now,'probe',archived);
        if(canonical(now)!==fixed)invalid();
      }catch{invalid();}
    };
    assertCurrent();
    return {files:Object.freeze(files),assertCurrent};
  }catch{return invalid();}
}

// No thread was opened by this client. Only an independently verified
// interrupted repair can use this gap, never a review awaiting a writer.
async function interruptedRepairAccounts(source:string,root:string,executable:string){
  const prior=await interruptedReviewPage(source,'resume'),last=prior.previousMessages.at(-1);
  if(prior.binding.run!==root||prior.executable!==executable||prior.status!=='interrupted'||
     !last?.repairInputSha256||last.final!==null||last.turnId!==prior.binding.turnIds.at(-1))invalid();
  const original=JSON.parse((await regular(join(source,'executable.json'))).toString());
  let after=Date.parse(JSON.parse((await regular(join(source,'exit.json'))).toString()).at);
  const expected=[
    {id:1,method:'initialize',params:{clientInfo:{name:'tongxu-controlled-repair',version:'0.1.0'},capabilities:{experimentalApi:true}}},
    {method:'initialized',params:{}},
    {id:2,method:'account/read',params:{refreshToken:false}}
  ];
  return (directory:string)=>{
    const files:Record<string,string>={},main=capture(directory,files,'fix-account');
    const {launch}=main,identity=main.json('executable.json'),version=cliVersion(identity.version,'codex');
    if(!Number.isFinite(after)||main.start<after||launch.command!==executable||launch.cwd!==prior.binding.workspace||
       canonical(launch.args)!=='["app-server","--listen","stdio://"]'||
       !exactKeys(launch,['command','executableSelection','args','cwd','startedAt','status'])||
       !exactKeys(main.json('process.json'),['pid','status'])||!exactKeys(main.json('exit.json'),['code','signal','at'])||
       !exactKeys(main.json('capture-status.json'),['status','failure','files'])||
       !exactKeys(main.json('capture-status.json').files,[...streams])||
       identity.path!==executable||!capturedExternalExecutable(identity.externalSelection,executable)||
       identity.realpath!==identity.externalSelection.realpath||identity.sha256!==identity.externalSelection.sha256||
       canonical(launch.executableSelection)!==canonical(identity.externalSelection)||
       canonical(identity)!==canonical(original)||canonical(main.json('expected-requests.json'))!==canonical(expected))invalid();
    const replies=transcript(main,expected,version,prior.binding.sourceKind==='native_capture');
    if(canonical(replies[1])!==canonical({id:2,error:{code:-32603,message:'workspace routing discovery failed'}}))invalid();
    after=main.end;
    const fixed=canonical(files);
    return {files:Object.freeze(files),assertCurrent:()=>{
      try{
        const now:Record<string,string>={};
        capture(directory,now,'fix-account');
        if(canonical(now)!==fixed)invalid();
      }catch{invalid();}
    }};
  };
}

// Each manual recheck can itself be refused. Account for every intervening
// launch in order; never jump over a partial transport or an unknown send.
export async function verifiedWriterChecks(source:string,root:string,executable:string,expected?:readonly string[],mode?:'fix-account'){
  if(expected!==undefined&&(!Array.isArray(expected)||!expected.length||expected.length>128)||
     mode!==undefined&&mode!=='fix-account')return invalid();
  const checks:(()=>void)[]=[],digests:string[]=[];
  const originals:Readonly<Record<string,string>>[]=[];
  const account=mode==='fix-account'?await interruptedRepairAccounts(source,root,executable).catch(invalid):null;
  for(let n=1;n<=(expected?.length??128);n++){
    const path=source+'-continued'.repeat(n);
    if(!expected&&!lstatSync(path,{throwIfNoEntry:false}))break;
    let proof;
    try{proof=account?account(path):await verifyReviewWriterRefusal(path,source,root,executable,n);}
    catch{return invalid();}
    const digest=hash(canonical(proof.files));
    if(expected&&expected[n-1]!==digest)return invalid();
    checks.push(proof.assertCurrent);digests.push(digest);originals.push(proof.files);
  }
  if(!checks.length)return invalid();
  if(account)checks.forEach(check=>check());
  return {digests,originals,assertCurrent:()=>checks.forEach(check=>check())};
}
