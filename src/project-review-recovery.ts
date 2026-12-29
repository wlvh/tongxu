import {reviewFileBytes} from './implementation-capture.js';
import {closedReviewCommands} from './codex-results.js';
import {readingReviewHistory} from './review-process-history.js';
import {lstatSync,readFileSync,readdirSync,realpathSync,writeFileSync} from 'node:fs';
import {readdir} from 'node:fs/promises';
import {dirname,join,relative} from 'node:path';
import {canonical} from './comparison.js';
import {hash,privateDirectory} from './snapshot.js';
import {exists,processState,regular} from './repair-workspace.js';
import {withQueueRepairLock} from './queue-repair.js';
import {safeRelativePath} from './authority-contract.js';
import {agyClosedSession} from './agy-permissions.js';

const reviewRequestLimit=16*1024*1024;
const seats=['correctness','minimality'] as const;
const setupMethods={
  correctness:new Set(['initialize','initialized','account/read','config/read','account/rateLimits/read','model/list','thread/start']),
  minimality:new Set(['initialize','session/new','session/set_model','session/set_config_option','session/close'])
};
const fail=()=>new Error('project_issue_review_original_unknown');
const fixed=(path:string,value:unknown)=>writeFileSync(path,canonical(value),{flag:'wx',mode:0o600});
export function registerReviewController(directory:string,requestSha256:string){
  const controller={requestSha256,pid:process.pid};
  fixed(join(directory,'review-controller.json'),controller);
  return {
    launch:(seat:typeof seats[number])=>fixed(join(directory,seat+'-launch-intent.json'),{requestSha256,seat}),
    close:()=>fixed(join(directory,'review-controller-ended.json'),controller)
  };
}

function childrenEnded(pid:number){
  if(readingReviewHistory())return Number.isSafeInteger(pid)&&pid>=2;
  if(processState(pid)!=='ended')return false;
  try{process.kill(-pid,0);return false;}
  catch(error){return (error as NodeJS.ErrnoException).code==='ESRCH';}
}
function optional(path:string){
  try{
    const stat=lstatSync(path);
    if(!stat.isFile()||stat.nlink!==1||stat.size>reviewFileBytes(path,16*1024*1024)||realpathSync(path)!==path)throw fail();
    const bytes=readFileSync(path);
    if(bytes.length!==stat.size)throw fail();
    return bytes;
  }catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return null;throw error;}
}
const frames=(bytes:Buffer)=>{
  const wire=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  if(wire&&!wire.endsWith('\n'))throw fail();
  return wire.split('\n').filter(Boolean).map(line=>JSON.parse(line));
};
const json=(bytes:Buffer|null)=>bytes&&JSON.parse(bytes.toString());

export type ReviewCaptureFiles=Array<[path:string,sha256:string|null]>;
export function assertReviewCaptureFiles(directory:string,files:ReviewCaptureFiles){
  for(const [name,digest] of files){
    if(!safeRelativePath(name))throw fail();
    const bytes=optional(join(directory,name));
    if((bytes?hash(bytes):null)!==digest)throw fail();
  }
}

/** Account for the actual wire and both processes. A closed first turn may
 * coexist with an unstarted peer, but an incomplete capture stays unknown. */
function reviewClosure(directory:string,expected:Buffer,mode:'unsent'|'prepared-unsent'|'first-returned'='unsent'){
  const proof=new Map<string,string|null>();
  const firstReturned=mode==='first-returned',allowPreparedInput=mode==='prepared-unsent';
  const read=(name:string)=>{
    const data=optional(join(directory,name));proof.set(name,data?hash(data):null);
    return data;
  };
  if(!read('request.json')?.equals(expected))throw fail();
  const nativeReview=!!JSON.parse(expected.toString()).nativeReview;
  const requestSha256=hash(expected),controller=json(read('review-controller.json')),closed=json(read('review-controller-ended.json'));
  if(closed&&!controller||controller&&(canonical(controller)!==canonical({requestSha256,pid:controller.pid})||
    !Number.isSafeInteger(controller.pid)||controller.pid<2||
    (closed?canonical(closed)!==canonical(controller):processState(controller.pid)!=='ended')))throw fail();
  if(firstReturned&&!controller)throw fail();
  const stageEntries=(seat:string)=>{
    try{
      const path=join(directory,seat);
      if(realpathSync(path)!==path)throw fail();
      const names=readdirSync(path);
      const prepared=(name:string)=>seat==='correctness'&&(allowPreparedInput&&
        ['inputs.json','turn-1-intent.json','native-boundary-failure.json'].includes(name)||firstReturned&&
        ['inputs.json','turn-1-intent.json','turn-1-final.json','completed.json'].includes(name));
      if(names.some(name=>!prepared(name)&&/^turn-[0-9]+-|^inputs\.json$|^completed\.json$|^native-boundary-failure\.json$/.test(name)))throw fail();
      return names;
    }catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return [];throw error;}
  };
  for(const seat of seats){
    stageEntries(seat);
    // A stopped composition may have prepared its first input before the
    // send gate refused it. Seal the intent but judge delivery by the wire.
    if(allowPreparedInput&&seat==='correctness'){
      read(seat+'/inputs.json');read(seat+'/turn-1-intent.json');
      const boundaryFailure=read(seat+'/native-boundary-failure.json');
      if(boundaryFailure&&canonical(json(boundaryFailure))!==canonical({reason:'formal_composition_review_stopped_or_unresolved',stage:'turn_rejected',turnIds:[]}))
        throw fail();
    }
    const first=firstReturned&&seat==='correctness';
    if(first){
      for(const name of ['inputs.json','turn-1-intent.json','turn-1-final.json','completed.json','binding.json','expected-requests.json','reconciled-tools.json'])
        if(!read(seat+'/'+name))throw fail();
      if(read(seat+'/native-boundary-failure.json')||read(seat+'/native-tool-transports.json'))throw fail();
    }
    const intent=json(read(seat+'-launch-intent.json'));
    if(intent&&(!controller||canonical(intent)!==canonical({requestSha256,seat})))throw fail();
    const launch=json(read(seat+'/launch.json')),child=json(read(seat+'/process.json')),exit=json(read(seat+'/exit.json'));
    const capture=json(read(seat+'/capture-status.json')),failure=read(seat+'/capture-failure.json');
    const sent=read(seat+'/stdin.ndjson'),received=read(seat+'/stdout.ndjson'),errors=read(seat+'/stderr.txt');
    const boundaries=read(seat+'/prompt-boundaries.ndjson');
    if(boundaries?.length||failure)throw fail();
    if(controller&&!intent){
      if(firstReturned)throw fail();
      if(launch||child||exit||capture||sent||received||errors)throw fail();
      continue;
    }
    const workspace=nativeReview?join(directory,seat+'-checkout'):join(directory,seat,'workspace');
    if(launch?.status!=='launch_registered'||launch.cwd!==workspace||
       child?.status!=='spawn_attempted'||!childrenEnded(child.pid)||!exit||
       !(Number.isInteger(exit.code)&&exit.signal===null||exit.code===null&&typeof exit.signal==='string')||
       capture?.status!=='complete'||capture.failure!==null||!sent||!received||!errors||
       canonical(capture.files)!==canonical({'stdin.ndjson':hash(sent),'stdout.ndjson':hash(received),'stderr.txt':hash(errors)}))
      throw fail();
    const requests=frames(sent);
    if(first&&!closedReviewCommands(json(read(seat+'/binding.json')),requests,frames(received),
      json(read(seat+'/reconciled-tools.json'))))throw fail();
    if(requests.filter(frame=>frame?.method==='turn/start').length!==(first?1:0)||
       requests.some(frame=>!setupMethods[seat].has(frame?.method)&&!(first&&(frame?.method==='turn/start'||nativeReview&&!frame?.method)))||
       !first&&frames(received).some(frame=>!frame||typeof frame!=='object'||/^(?:turn|item)\//.test(frame.method??'')||
         /^(?:agent_message_chunk|tool_call|tool_call_update)$/.test(frame.params?.update?.sessionUpdate??'')))throw fail();
  }
  const assertCurrent=()=>{
    for(const seat of seats)stageEntries(seat);
    assertReviewCaptureFiles(directory,[...proof]);
  };
  return {sha256:hash(canonical([...proof])),assertCurrent,files:[...proof] as ReviewCaptureFiles};
}

export async function reviewAttempt(directory:string){
  if(!await exists(directory))return null;
  await privateDirectory(directory,false);
  const request=await regular(join(directory,'request.json'),reviewRequestLimit),attempts=join(directory,'attempts');
  const histories:Array<{path:string;proof:ReturnType<typeof reviewClosure>}>=[];
  let path=directory;
  const names=await exists(attempts)?new Set(await readdir(attempts)):new Set<string>();
  for(let i=2;i<=names.size+1;i++){
    const name='attempt-'+i;
    if(!names.has(name))throw fail();
    const proof=reviewClosure(path,request);
    histories.push({path,proof});
    path=join(attempts,name);
    await privateDirectory(path,false);
    if((await regular(join(path,'previous.json'))).toString()!==canonical({sha256:proof.sha256})||
       !(await regular(join(path,'request.json'),reviewRequestLimit)).equals(request))throw fail();
  }
  const assertHistory=()=>{for(const {proof} of histories)proof.assertCurrent();};
  const sealReturnedFiles=(current:ReviewCaptureFiles)=>{
    const files:ReviewCaptureFiles=[...histories.map(({path,proof})=>({path,files:proof.files})),{path,files:current}].flatMap(({path,files},index)=>{
      const result:ReviewCaptureFiles=files.map(([file,digest])=>[relative(directory,join(path,file)),digest]);
      if(index)result.push([relative(directory,join(path,'previous.json')),hash(canonical({sha256:histories[index-1]!.proof.sha256}))]);
      return result;
    });
    const assertCurrent=()=>{assertHistory();assertReviewCaptureFiles(directory,files);};
    assertCurrent();
    return {files,assertCurrent};
  };
  const next=async()=>{
    const proof=reviewClosure(path,request);
    assertHistory();
    if(!await exists(attempts))await privateDirectory(attempts,true);
    const directory=join(attempts,'attempt-'+(names.size+2));
    await privateDirectory(directory,true);
    fixed(join(directory,'previous.json'),{sha256:proof.sha256});
    return directory;
  };
  return {path,request,assertHistory,next,sealReturnedFiles,proveUnstarted:(allowPreparedInput=false)=>{
    const proof=reviewClosure(path,request,allowPreparedInput?'prepared-unsent':'unsent');
    if(!allowPreparedInput)return proof;
    return {sha256:hash(canonical([...histories.map(({proof})=>proof.sha256),proof.sha256])),
      assertCurrent:()=>{assertHistory();proof.assertCurrent();}};
  },assertReturnedEnded:(allowInterruptedPeerCloseRetry=false)=>{
    assertHistory();
    const controller=json(optional(join(path,'review-controller.json')));
    const closed=json(optional(join(path,'review-controller-ended.json')));
    if(!controller||canonical(controller)!==canonical({requestSha256:hash(request),pid:controller.pid})||
       !Number.isSafeInteger(controller.pid)||controller.pid<2||
       (closed?canonical(closed)!==canonical(controller):processState(controller.pid)!=='ended'))throw fail();
    const agy=JSON.parse(request.toString()).peer?.tool==='agy';
    for(const seat of seats){
      const intent=json(optional(join(path,seat+'-launch-intent.json')));
      const child=json(optional(join(path,seat,'process.json')));
      const exit=json(optional(join(path,seat,'exit.json')));
      if(canonical(intent)!==canonical({requestSha256:hash(request),seat})||child?.status!=='spawn_attempted'||
         !Number.isSafeInteger(child.pid)||child.pid<2||!childrenEnded(child.pid)||!exit)throw fail();
      if(exit.code===0&&exit.signal===null)continue;
      if(!agy||seat!=='minimality'||exit.code!==null||!['SIGTERM','SIGKILL'].includes(exit.signal))throw fail();
      const session=json(optional(join(path,seat,'session.json')));
      const input=optional(join(path,seat,'stdin.ndjson')),output=optional(join(path,seat,'stdout.ndjson'));
      if(!session?.sessionId||!input||!output)throw fail();
      const sent=frames(input),received=frames(output);
      if(agyClosedSession(sent,received,session.sessionId))continue;
      const retry=sent.at(-1),first=sent.at(-2);
      // An interrupted review could issue close from both shutdown paths.
      // The first acknowledgement still belongs to this exact ended session.
      if(!allowInterruptedPeerCloseRetry||retry?.method!=='session/close'||first?.method!=='session/close'||
         !Number.isSafeInteger(retry.id)||retry.id<=first.id||canonical(retry.params)!==canonical({sessionId:session.sessionId})||
         received.some(row=>!row.method&&row.id===retry.id)||
         !agyClosedSession(sent.slice(0,-1),received,session.sessionId))throw fail();
    }
  },proveFirstReturned:()=>{
    const proof=reviewClosure(path,request,'first-returned');
    const sealed=sealReturnedFiles(proof.files),assertCurrent=()=>{proof.assertCurrent();sealed.assertCurrent();};
    assertCurrent();
    return {...sealed,assertCurrent};
  }};
}

export function withProjectReviewLock<T>(directory:string,action:()=>Promise<T>){
  const operation=hash(directory).slice(0,32).replace(/^(........)(....)(....)(....)(............)$/,'$1-$2-$3-$4-$5');
  return withQueueRepairLock(dirname(directory),operation,action);
}
