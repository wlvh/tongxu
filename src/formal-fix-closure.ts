import {readReviewHistory} from './review-process-history.js';
import {impactExchangeStage,reviewSegment,reviewSegmentPath} from './formal-review-segments.js';
import {lstatSync,readdirSync,readFileSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {canonical} from './comparison.js';
import {hash} from './snapshot.js';
import {reviewWriterResumeStage,cancelledAgyMaterial,cancelledAgyPage,cancelledAgyVerification,endedAgyCorrectionSource,verifyAgyVerificationChain,readCaptureGapOriginals,verifyInterruptedInitialPeer} from './formal-capture-gap.js';
import {correctedVerification} from './formal-verification-correction.js';
import {formalPeerIsAgy,verifyFormalAgyPeer} from './formal-peer.js';
import {primaryReviewPageFile} from './formal-review-material.js';
import type {FormalCaptureGap,FormalReviews} from './formal-review-store.js';
import type {FixContinuation} from './formal-review-resume.js';
import {verifiedWriterChecks} from './formal-review-writer.js';
import type {RepairPlan} from './repair.js';
import {reviewExtraBytes,reviewFileBytes} from './implementation-capture.js';
import {interruptedReviewPage,readRecoveredScope,readRepairSession} from './repair-native.js';
import {assertFixedWorkspaceSnapshot,readFailedValidationTests} from './implementation-validation.js';
import {checkPreparedProjectTest,projectModelTestResult,validateProjectContract,type ProjectContract} from './project-repair.js';
import {formalRepairEnvironment,formalRepairRevisions,type AdoptedRepairRevision} from './formal-repair-inbox.js';
import {changedWorkspacePaths,gitReadOnly,checkRepairIndex,ownedProcessGroupEnded,processState,regular,tree,treeHash,type Lease} from './repair-workspace.js';

type Row=Record<string,any>;
type State=ReturnType<FormalReviews['state']>;
type Stage=ReturnType<FormalReviews['stage']>;
export type FormalFixTest={kind:'independent'|'ordinary'|'supplement';directory:string;project:ProjectContract;resultSha256:string;callId?:string};
export type FormalFixValidation={round:number;stage:string;reportStage:string;lease:Lease;treeSha256:string;tests:FormalFixTest[];preservedIndexSha256?:string};
export type FormalFixClosure={validation:FormalFixValidation;H:string;indexSha256:string;lockSha256:string;
  files:Record<string,string>;directories:Record<string,string[]>;recoveryOriginals?:Record<string,string>};
export type FormalFixClosureProof={record:FormalFixClosure;check:(outcome?:string)=>void};
const reasons={independent:'formal_fixed_candidate_tests_failed',ordinary:'formal_fixed_project_work_tests_failed',supplement:'formal_fixed_supplement_tests_failed'} as const;
export const formalFixFailureReason=(validation:FormalFixValidation)=>reasons[validation.tests.at(-1)!.kind];
const unknown=():never=>{throw new Error('formal_fix_original_effect_unverified');};
const present=(path:string)=>!!lstatSync(path,{throwIfNoEntry:false});
const captureFiles=['stdin.ndjson','stdout.ndjson','stderr.txt','exit.json','capture-status.json','process.json'];
const verified=new WeakMap<FormalFixClosureProof,string>();
export function requireFormalFixClosure(proof:FormalFixClosureProof){
  if(verified.get(proof)!==hash(canonical(proof.record)))unknown();
}

function fixedBytes(path:string){
  const stat=lstatSync(path);
  if(!stat.isFile()||stat.nlink!==1||stat.size>reviewFileBytes(path,32*1024*1024)||realpathSync(path)!==path)unknown();
  const bytes=readFileSync(path);
  if(bytes.length!==stat.size)unknown();
  return bytes;
}
function directoryNames(path:string){
  if(!lstatSync(path).isDirectory()||realpathSync(path)!==path)unknown();
  return readdirSync(path).sort();
}
const leaseArchive=(lease:Lease)=>join(lease.operation,'ownership-history',lease.generation);
function archiveMatches(lease:Lease,outcome:string,lockSha256:string){
  const archive=leaseArchive(lease);
  const released=JSON.parse(fixedBytes(archive+'-released.json').toString());
  const original=fixedBytes(archive+'-lock.json');
  if(hash(original)!==lockSha256||canonical(JSON.parse(original.toString()))!==canonical(lease)||
     canonical(released.lease)!==canonical(lease)||released.outcome!==outcome||!Number.isFinite(Date.parse(released.at)))unknown();
}

const interruptedInput=(index:number)=>'interrupted-stdin'+(index?'-'+index:'')+'.ndjson';
function fixChain(state:State,lease:Lease):FixContinuation[]{
  const chain:FixContinuation[]=state.fixContinuations??(state.fixContinuation?[state.fixContinuation]:[]);
  if(!Array.isArray(chain)||canonical(chain.at(-1)??null)!==canonical(state.fixContinuation??null))unknown();
  const key='round-'+state.executionRound+'/fix';
  const fix=(state.stages as Stage[]).find(s=>s.stage.key===key);
  const turns=new Set<string>(),inputs=new Set([fix?.stage.inputSha256]);
  for(const [i,c] of chain.entries()){
    if(c.operation!==state.operation||c.key!==key||!fix?.dispatched||fix.stage.role!=='fix'||
       c.leaseGeneration!==lease.generation||!Number.isSafeInteger(c.controllerPid)||c.controllerPid<2||
       !c.sessionId||!c.priorTurnId||turns.has(c.priorTurnId)||inputs.has(c.followupSha256)||
       c.inputSha256!==fix.stage.inputSha256||(c.previousInputSha256??c.inputSha256)!==(i?chain[i-1]!.followupSha256:c.inputSha256)||
       [c.interruptedCaptureSha256,c.followupSha256,c.scopeSha256,c.indexSha256,c.treeSha256]
         .some(value=>!/^[a-f0-9]{64}$/.test(value)))unknown();
    turns.add(c.priorTurnId);inputs.add(c.followupSha256);
  }
  return chain;
}

// Keep the original handoff; only the controller of the returned repair
// could have started the final registered test.
export function formalTestController(state:State,lease:Lease):number{
  const chain=fixChain(state,lease),last=chain.at(-1);
  const proof=(state.stages as Stage[]).find(s=>s.stage.key==='round-'+state.executionRound+'/fix')?.returned?.proof;
  if(!last){
    if(proof?.followupSha256)unknown();
    return lease.controllerPid;
  }
  if(!proof?.native?.turnId||proof.followupSha256!==last.followupSha256||!proof.originals['implementation-resume.json']||
     chain.some((c,i)=>c.sessionId!==proof.native.sessionId||c.priorTurnId===proof.native.turnId||
        !proof.originals[interruptedInput(i)]))unknown();
  return last.controllerPid;
}

type InterruptedFix={history:Awaited<ReturnType<typeof interruptedReviewPage>>;primarySource:string;originalSource:string;
  input:Row;scopeSha256:string;previousInputSha256:string};
function checkRepairContinuation(wire:string,c:FixContinuation,original:InterruptedFix,system:string){
  const envelope=JSON.parse(wire),body=envelope.taskAndEvidence;
  if(hash(wire)!==c.followupSha256||envelope.rolePolicy?.source!=='adopted_workflow'||hash(envelope.rolePolicy.text)!==system||
     body?.stage!=='continue-interrupted-repair'||body.originalInputSha256!==c.inputSha256||body.previousTurnId!==c.priorTurnId||
     body.treeSha256!==c.treeSha256||body.indexSha256!==c.indexSha256||body.projectSupplements||
     canonical(body.authorizedFiles)!==canonical(original.input.authorizedFiles)||
     canonical(body.repairScope)!==canonical(original.input.repairScope))unknown();
}

// A closed review client is re-read one segment at a time. Separate only
// the prefixes already authenticated by a returned review receipt from
// fresh output, commands, test evidence and the latest client of each seat.
export function reviewOutputAccounting(stages:Stage[],directory:string,round:number,expanded:boolean){
  const prior=new Map<string,{bytes:number;sha256:string}>();
  if(expanded)for(const role of ['reviewer','verifier_impact']){
    const rows=stages.filter(row=>row.stage.role===role&&row.returned);
    if(rows.length<2)continue;
    const source=join(directory,'round-'+round+(role==='reviewer'?'-correctness-initial':'-impact-initial'));
    if(rows[0]!.stage.directory!==source)unknown();
    const latest=reviewSegment(rows.at(-1)!,rows);
    for(const row of rows){
      const segment=reviewSegment(row,rows),ref=row.returned!.proof.originals['stdout.ndjson'];
      if(segment>=latest||!ref)continue;
      const file=join(reviewSegmentPath(source,segment),'stdout.ndjson');
      if(!Number.isSafeInteger(ref.bytes)||ref.bytes<1||ref.bytes<(prior.get(file)?.bytes??0))unknown();
      prior.set(file,ref);
    }
  }
  const limit=192*1024*1024+(expanded?2*reviewExtraBytes:0);
  let retained=0,current=0;
  return (path:string,raw:Buffer)=>{
    const ref=prior.get(path);
    if(ref&&(ref.bytes>raw.length||hash(raw.subarray(0,ref.bytes))!==ref.sha256))unknown();
    retained+=ref?.bytes??0;
    current+=raw.length-(ref?.bytes??0);
    if(retained>limit||current>limit)unknown();
    return {retained,current,limit};
  };
}

async function verifyFixTransports(state:State,validation:Pick<FormalFixValidation,'round'|'stage'|'reportStage'|'lease'|'preservedIndexSha256'>,
    recoveryOriginals?:Record<string,string>,pendingFix=false){
  const {round,stage,lease}=validation,request=state.request,prefix='round-'+round+'/';
  const root=join(request.directory,round===request.round?'project':'project-round-'+round);
  const operation=join(root,'operation'),workspace=join(root,'workspace'),lock=join(workspace,'.git','tongxu-writer.json');
  const preserved=validation.preservedIndexSha256!==undefined;
  if(!request.workflowReview||round!==state.executionRound||lease.operation!==operation||lease.status!=='held'||
     !/^[a-f0-9-]{36}$/.test(lease.generation)||lease.controllerPid!==process.pid&&processState(lease.controllerPid)!=='ended')unknown();
  const chain=fixChain(state,lease),controller=pendingFix?lease.controllerPid:formalTestController(state,lease);
  if(chain.some(c=>(pendingFix||c!==chain.at(-1)||c.controllerPid!==process.pid)&&processState(c.controllerPid)!=='ended'))unknown();
  const stages=(state.stages as Stage[]).filter(s=>s.dispatched&&s.stage.key.startsWith(prefix)&&s.stage.role!=='test');
  const last=stages.at(-1);
  const pending=pendingFix?last:undefined;
  const scope=stages.at(-2);
  if((pendingFix||chain.length)&&(!last||pending?.returned||last.stage.key!==prefix+'fix'||
     scope?.stage.key!==prefix+'repair-scope'||scope.stage.role!=='reviewer'||!scope.returned||
     stages.slice(0,-1).some(s=>s.stage.role==='fix')))unknown();
  const repaired=stages.findLast(s=>s.stage.role==='fix'&&s.returned?.result.decision==='repaired');
  if(preserved&&(last?.stage.key!==prefix+'fix-supplement'||!['needs_owner','needs_evidence'].includes(last.returned?.result.decision)||
     hash(await gitReadOnly(workspace,['ls-files','--stage','-z']))!==validation.preservedIndexSha256))unknown();
  if(last?.stage.key!==stage||last.stage.role!=='fix'||!pendingFix&&repaired?.stage.key!==validation.reportStage||
     stages.some(s=>!s.returned&&s!==pending))unknown();
  const files:Record<string,string>={},directories:Record<string,string[]>={};
  // Match the two output reserves used during native dual review. Retain
  // the original limits on individual files, directory count and inventory.
  const expanded=request.nativePrimaryWorkspace&&request.material.reviewPages&&request.nativePeerWorkspace&&formalPeerIsAgy(request);
  const account=reviewOutputAccounting(stages,request.directory,round,!!expanded);
  const remember=(path:string,raw=fixedBytes(path))=>{
    const digest=hash(raw);
    if(files[path]!==undefined){if(files[path]!==digest)unknown();}
    else{
      if(Object.keys(files).length>=4096)unknown();
      account(path,raw);
      files[path]=digest;
    }
    return raw;
  };
  const json=(path:string)=>JSON.parse(remember(path).toString());
  for(const [path,digest] of Object.entries(recoveryOriginals??{})){
    if(hash(remember(path))!==digest)unknown();
  }
  // Save the inventory of host files as well as the captured bytes. Test
  // mounts are checked by the registered test reader, not treated as logs.
  const scan=(directory:string,skip:ReadonlySet<string>)=>{
    if(Object.keys(directories).length>=1024)unknown();
    const names=directories[directory]=directoryNames(directory);
    if(names.includes('launch.json')){
      const child=json(join(directory,'process.json')),exit=json(join(directory,'exit.json'));
      if(processState(child.pid)!=='ended'||exit.code!==0||exit.signal!==null)unknown();
    }
    for(const name of names){
      const path=join(directory,name),stat=lstatSync(path);
      if(stat.isSymbolicLink())unknown();
      if(stat.isDirectory()){if(name!=='client-config'&&!skip.has(path))scan(path,skip);}
      else if(name!=='controller.sqlite')remember(path);
    }
  };

  const plan=json(join(root,'plan.json')) as RepairPlan,project=plan.project!;
  if(!project||plan.workspace!==workspace||plan.grant!==join(root,'grant.json')||plan.candidate.H!==request.candidate.H||
     canonical(project.sourceCandidate)!==canonical(request.project.candidate)||project.testPlanSha256!==request.project.testPlanSha256||
     canonical(json(root+'-request.json'))!==canonical({...request.project,executionRoot:root}))unknown();
  const grant=json(plan.grant),handoff=json(join(operation,'handoff-'+lease.generation+'-1.json'));
  const native=(pendingFix?scope:last)!.returned!.proof.native;
  if(handoff.to!==native.sessionId||handoff.sessionContinuity!=='same_fact_verifier_session'||
     canonical(handoff.lease)!==canonical(lease)||canonical(handoff.grant)!==canonical(grant)||handoff.verifiedTreeSha256!==grant.treeSha256)unknown();
  let revisions=request.material.sourceEvidence?.adoptedProjectSupplements as AdoptedRepairRevision[]|undefined;
  const turnImages=new Map<string,string>();
  const priorClients:number[]=[],interruptedSources:string[]=[],accountChecks:(()=>void)[]=[];
  let interruptedFix:InterruptedFix|undefined;
  for(const lane of ['correctness','impact'] as const){
    const initial=join(request.directory,'round-'+round+'-'+lane+'-initial'),codex=lane==='correctness'||!!request.peerMode;
    const all=stages.filter(s=>s!==pending&&(s.stage.role==='verifier_impact')===(lane==='impact'));
    if(!all.length||all[0]!.stage.directory!==initial)unknown();
    const position=(stage:typeof all[number])=>reviewSegment(stage,stage.stage.role==='fix'?stages:all);
    const sections=[...new Set(all.map(position))].map(segment=>({segment,rows:all.filter(stage=>position(stage)===segment)}));
    const first=all[0]!,firstProof=first.returned!.proof;
    const initialCount=position(first);
    const peerInitial=lane==='impact'&&!codex&&initialCount>0&&first.stage.key===prefix+'impact-initial'&&
      request.nativePeerWorkspace&&request.agyLocalEvidence&&formalPeerIsAgy(request);
    const resumes=(peerInitial?first.dispatch?.peerContinuations:first.dispatch?.initialContinuations)??[];
    const retained=peerInitial?firstProof.peerContinuations:firstProof.initialContinuations;
    if(!sections[0]?.rows.length||sections.flatMap(s=>s.rows).some((stage,i)=>stage!==all[i])||
       resumes.length!==initialCount&&!(initialCount===1&&!resumes.length)||
       (initialCount>1||retained!==undefined)&&canonical(resumes)!==canonical(retained)||
       !!initialCount!==!!firstProof.followupSha256||
       initialCount&&!peerInitial&&(lane!=='correctness'||!firstProof.originals['implementation-resume.json']))unknown();
    // Each earlier Google client sent just one initial prompt. The last
    // independent history read must account for those exact prompts.
    const peerInputs:Record<string,Buffer>={};
    const checkPeerInput=(text:string,i:number)=>{
      const task=JSON.parse(text).taskAndEvidence;
      const previous=i>1?resumes[i-2]!.followupSha256:first.stage.inputSha256;
      if(hash(text)!==(resumes[i-1]?.followupSha256??firstProof.followupSha256)||
         task?.phase!=='continue-interrupted-initial'||task.originalInputSha256!==first.stage.inputSha256||
         (i>1||task.previousInputSha256!==undefined)&&task.previousInputSha256!==previous)unknown();
    };
    if(peerInitial){
      const {proof,lane:prior,reason}:{proof:NonNullable<FormalCaptureGap['interruptedReadback']>;
        lane:FormalCaptureGap['lanes'][number];reason:string}=first.firstPeer??unknown();
      const original=verifyInterruptedInitialPeer(request.directory,first.stage,proof,prior);
      const earlier=[...prior.history?.prior??[],prior.files];
      if(reason!=='formal_agy_permission_interrupted'||firstProof.captureSegment!==initialCount||earlier.length!==initialCount||
         !firstProof.originals['source-continuation.json']||canonical(firstProof.firstPeer)!==canonical(first.firstPeer)||
         original.executable!==request.aiSelections.verifier_impact.executable||
         original.sessionId!==firstProof.native.sessionId||first.dispatch?.sessionId!==original.sessionId||
         first.dispatch?.segment!==initialCount||first.dispatch.followupSha256!==firstProof.followupSha256||
         first.dispatch.priorTurnId!==String(original.requestId)||hash(original.input)!==first.stage.inputSha256||
         resumes.length&&resumes.at(-1)!.interruptedCaptureSha256!==firstProof.originals['source-continuation.json'].sha256||
         firstProof.originals['agy-review-input.json']?.sha256!==original.attachmentSha256)unknown();
      const retain=(dir:string,refs:typeof prior.files)=>{
        directories[dir]=directoryNames(dir);
        for(const [name,ref] of Object.entries(refs)){
          const bytes=remember(join(dir,name));
          if(bytes.length!==ref.bytes||hash(bytes)!==ref.sha256)unknown();
        }
      };
      retain(join(request.directory,proof.name),proof.files);
      for(const [i,refs] of earlier.entries()){
        const dir=reviewSegmentPath(initial,i),name=interruptedInput(i),event=resumes[i];
        retain(dir,refs);
        const stdin=peerInputs[name]=remember(join(dir,'stdin.ndjson'));
        const prompts=stdin.toString().trim().split('\n').map(line=>JSON.parse(line)).filter(row=>row.method==='session/prompt');
        const prompt=prompts[0],text=prompt?.params?.prompt?.[0]?.text;
        if(canonical(refs['stdin.ndjson'])!==canonical(firstProof.originals[name])||
           prompts.length!==1||prompt.params?.sessionId!==original.sessionId||typeof text!=='string'||
           event&&(event.segment!==i+1||event.sessionId!==original.sessionId||event.priorTurnId!==String(prompt.id)))unknown();
        if(i)checkPeerInput(text,i);
        else if(text!==original.input)unknown();
      }
    }
    // Each interrupted initial input occupies one transport, but only the
    // last transport owns a returned stage. Legacy single resumes predate
    // the full event list on the returned proof.
    if(codex)for(let i=initialCount-1;i>=0;i--)sections.unshift({segment:i,rows:[]});
    const initialTurns:string[]=[];
    // Each refusal belongs to the immediately preceding real client.
    // A long review can encounter several distinct groups of refusals.
    if(lane==='correctness')for(let index=1;index<sections.length;index++){
      const {segment,rows}=sections[index]!,previous=sections[index-1]!.segment;
      if(segment<=previous)unknown();
      if(segment===previous+1)continue;
      const resumed=rows[0]??unknown(),proof=resumed.returned!.proof;
      // Material page recovery has its own authenticated prior input.
      // Its gap can contain a dispatched turn, never a writer refusal.
      if(proof.followupSha256&&/^round-[1-9]\d*\/correctness-material-[1-9]\d*$/.test(resumed.stage.key)&&
         proof.originals['interrupted-stdin.ndjson']&&proof.originals['implementation-resume.json']&&
         !json(join(reviewSegmentPath(initial,segment),'implementation-resume.json')).writerRefusal)continue;
      // Interrupted repairs have their own per-attempt account checks below.
      if(chain.length&&resumed===last&&resumed.stage.role==='fix')continue;
      if(!request.nativePrimaryWorkspace||resumed.stage.role!=='reviewer'||!reviewWriterResumeStage(resumed.stage.key)||
         proof.followupSha256||resumed.dispatch?.segment!==segment||proof.captureSegment!==segment||
         !proof.originals['source-continuation.json'])unknown();
      const source=reviewSegmentPath(initial,previous);
      const bytes=remember(join(reviewSegmentPath(initial,segment),'implementation-resume.json'));
      const link=JSON.parse(bytes.toString()),ref=proof.originals['implementation-resume.json'];
      if(link.source!==source||link.fixAccountCheck!==undefined||link.interruption!==undefined||
         ![link.proofSha256,link.before].every(value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value))||
         !Array.isArray(link.writerRefusal)||link.writerRefusal.length!==segment-previous-1||
         ref?.bytes!==bytes.length||ref.sha256!==hash(bytes))unknown();
      const executable=request.aiSelections?.reviewer?.executable??request.config.codexExecutable;
      // These rejected clients are already followed by a sealed, successful
      // resume. Verify every refusal digest, without reusing their old PIDs
      // as the identity of the current writer.
      const verified=await readReviewHistory(()=>verifiedWriterChecks(source,request.directory,executable,link.writerRefusal));
      accountChecks.push(verified.assertCurrent);
      for(const [i,refs] of verified.originals.entries()){
        const dir=reviewSegmentPath(source,i+1),probe=join(dir,'thread-before-resume');
        directories[dir]=directoryNames(dir);
        directories[probe]=directoryNames(probe);
        for(const [name,digest] of Object.entries(refs))if(hash(remember(join(dir,name)))!==digest)unknown();
      }
      verified.assertCurrent();
    }
    // A scope recovered from a complete native reply closed its transport
    // before the handoff. The first repair then starts on the next client.
    const planRow=lane==='correctness'?all.find(s=>s.stage.key===prefix+'repair-scope'):undefined;
    const recoveredScope=planRow?.returned?.proof.originals['native-boundary-failure.json']?planRow:undefined;
    const recoveredSegment=recoveredScope?position(recoveredScope):-1;
    if(recoveredScope){
      const repair=stages[stages.indexOf(recoveredScope)+1]??unknown();
      const prior=all[all.indexOf(recoveredScope)-1]??unknown();
      const link=json(join(reviewSegmentPath(initial,recoveredSegment+1),'implementation-resume.json'));
      if(!request.nativePrimaryWorkspace||!recoveredSegment||recoveredScope.dispatch?.segment!==recoveredSegment||
         recoveredScope.returned!.proof.followupSha256||recoveredScope.stage.role!=='reviewer'||
         position(prior)!==recoveredSegment||canonical(prior.returned!.proof.originals['source-continuation.json'])!==
           canonical(recoveredScope.returned!.proof.originals['source-continuation.json'])||
         repair.stage.key!==prefix+'fix'||repair.stage.role!=='fix'||
         link.source!==reviewSegmentPath(initial,recoveredSegment)||!link.before||link.writerRefusal!==undefined||
         !chain.length&&!pendingFix&&position(repair)!==recoveredSegment+1)unknown();
    }
    // Only the final repair has a returned queue stage. Account for every
    // earlier wire in order, including those with no completed turns.
    const gaps=lane==='correctness'?chain.length+Number(pendingFix):0;
    const start=gaps?position(scope!)+Number(!!recoveredScope):-1;
    const fixSegments:number[]=[];
    if(gaps){
      const offset=sections.findIndex(s=>s.segment===position(scope!));
      if(offset<0||sections[offset]!.rows.at(-1)!==scope)unknown();
      let segment=start;
      for(let i=0;i<gaps;i++){
        const source=reviewSegmentPath(initial,segment);
        fixSegments.push(segment);
        interruptedSources.push(source);
        if(i||recoveredScope)sections.splice(offset+i+Number(!!recoveredScope),0,{segment,rows:[]});
        const sent=chain[i];
        if(!sent)break; // The host checks any unsent attempts after the last interrupted input.
        const expected=sent.writerRefusal;
        if(expected!==undefined){
          const executable=request.aiSelections?.reviewer?.executable??request.config.codexExecutable;
          const verified=await verifiedWriterChecks(source,request.directory,executable,expected,'fix-account');
          if(verified.originals.length!==expected.length)unknown();
          accountChecks.push(verified.assertCurrent);
          for(const [j,refs] of verified.originals.entries()){
            const dir=reviewSegmentPath(source,j+1);
            directories[dir]=directoryNames(dir);
            if(canonical(directories[dir])!==canonical(Object.keys(refs).sort())||hash(canonical(refs))!==expected[j])unknown();
            for(const [name,digest] of Object.entries(refs))if(hash(remember(join(dir,name)))!==digest)unknown();
          }
        }
        segment+=1+(expected?.length??0);
        const link=json(join(reviewSegmentPath(initial,segment),'implementation-resume.json'));
        if(expected!==undefined||link.writerRefusal!==undefined||link.fixAccountCheck!==undefined){
          if(!expected||link.fixAccountCheck!==true||link.source!==source||link.proofSha256!==sent.interruptedCaptureSha256||
             canonical(link.writerRefusal)!==canonical(expected))unknown();
        }
      }
      if(!pendingFix&&position(last!)!==segment)unknown();
    }
    const verificationChecks=new Map<number,(input:string)=>void>();
    for(const [index,{segment,rows:laneStages}] of sections.entries()){
      const step=fixSegments.indexOf(segment),isFix=step>=0;
      const initialGap=segment<initialCount;
      const previous=isFix?last:initialGap?first:sections[index+1]?.rows[0],prior=!!previous;
      const directory=reviewSegmentPath(initial,segment);
      if(pendingFix)directories[directory]=directoryNames(directory);
      const interrupted=codex&&prior&&(isFix||initialGap||!!previous!.returned!.proof.followupSha256&&position(previous!)===segment+1);
      const priorInput=initialGap&&segment?resumes[segment-1]!.followupSha256:
        isFix&&step?chain[step-1]!.followupSha256:previous?.stage.inputSha256;
      const complete=codex&&present(join(directory,'completed.json'));
      const recovered=segment===recoveredSegment?recoveredScope:undefined;
      if(planRow&&laneStages.includes(planRow)&&!complete&&!interrupted&&!recovered)unknown();
      const names=[...captureFiles,...(codex?[recovered||prior&&!complete?'native-boundary-failure.json':'completed.json','binding.json','expected-requests.json','reconciled-tools.json']:['prompt-boundaries.ndjson'])];
      if(codex&&index)names.push('implementation-resume.json');
      if(present(join(directory,'native-tool-transports.json')))names.push('native-tool-transports.json');
      if(interrupted){
        const history=await interruptedReviewPage(directory,isFix&&pendingFix?'resume':'history');
        if(hash(history.previousMessages.at(-1)!.input)!==priorInput)unknown();
        if(initialGap){
          const event=resumes[segment],turn=history.previousMessages.at(-1)!,binding=history.binding;
          const ref=firstProof.originals[interruptedInput(segment)],bytes=remember(join(directory,'stdin.ndjson'));
          const link=json(join(reviewSegmentPath(initial,segment+1),'implementation-resume.json'));
          if(complete||history.previousMessages.length!==segment+1||turn.final!==null||
             binding.run!==request.directory||binding.workspace!==workspace||binding.candidate.H!==request.candidate.H||
             binding.inputManifestSha256!==request.material.sha256||binding.threadId!==firstProof.native.threadId||
             binding.sessionId!==firstProof.native.sessionId||canonical(binding.turnIds)!==canonical([turn.turnId])||
             initialTurns.includes(turn.turnId)||turn.turnId===firstProof.native.turnId||
             ref?.bytes!==bytes.length||ref.sha256!==hash(bytes)||link.source!==directory||link.proofSha256!==history.proofSha256||
             event&&(event.segment!==segment+1||event.priorTurnId!==turn.turnId||event.sessionId!==binding.sessionId||
               event.interruptedCaptureSha256!==history.proofSha256))unknown();
          initialTurns.push(turn.turnId);
        }
        if(isFix){
          for(const name of ['native-project.json','inputs.json','launch.json','thread.json',
            'turn-'+history.binding.turnIds.length+'-intent.json'])remember(join(directory,name));
          const {binding,previousMessages:messages}=history,turn=messages.at(-1)!;
          const envelope=JSON.parse(turn.input),input=interruptedFix?.input??envelope.taskAndEvidence;
          if(step)checkRepairContinuation(turn.input,chain[step-1]!,interruptedFix!,previous!.stage.systemSha256);
          const pid=json(join(directory,'process.json')).pid;
          priorClients.push(pid);
          if(complete||turn.final!==null||binding.run!==request.directory||binding.workspace!==workspace||
             binding.sessionId!==native.sessionId||binding.threadId!==native.threadId||binding.candidate.H!==request.candidate.H||
             binding.inputManifestSha256!==request.material.sha256||turn.turnId!==binding.turnIds.at(-1)||
             !ownedProcessGroupEnded(pid)||
             !input?.repairScope?.selected?.length||input.stage!=='authorized-repair'||input.projectSupplements||
             envelope.rolePolicy?.source!=='adopted_workflow'||hash(envelope.rolePolicy.text)!==previous!.stage.systemSha256)unknown();
          const priorReports=all.filter(s=>s.stage.role==='reviewer'),finals=messages.filter(m=>m.final!==null);
          if(priorReports.length!==finals.length||priorReports.at(-1)!==scope||
             input.repairScope.reportSha256!==hash(canonical(scope!.returned!.result))||
             finals.some((m,i)=>{
               const row=priorReports[i]!,receipt=row.returned!;
               return m.turnId!==receipt.proof.native.turnId||hash(m.input)!==(receipt.proof.followupSha256??row.stage.inputSha256)||
                 canonical(JSON.parse(m.final!))!==canonical(receipt.result);
             }))unknown();
          const scopeSha256=hash(canonical(input.repairScope));
          const next=chain[step];
          if(next&&(next.sessionId!==binding.sessionId||next.interruptedCaptureSha256!==history.proofSha256||
             next.priorTurnId!==turn.turnId||next.scopeSha256!==scopeSha256))unknown();
          if(!pendingFix){
            const ref=previous!.returned!.proof.originals[interruptedInput(step)];
            const stdin=remember(join(directory,'stdin.ndjson'));
            if(!next||ref?.sha256!==hash(stdin)||ref.bytes!==stdin.length)unknown();
          }
          interruptedFix={history,primarySource:directory,originalSource:reviewSegmentPath(initial,start),input,scopeSha256,
            previousInputSha256:priorInput!};
        }
        if(present(join(directory,'capture-failure.json')))names.push('capture-failure.json');
      }
      // A cancelled page can follow complete replies on the very same
      // transport. Only its last prompt may be missing a returned stage.
      const page=laneStages.find(s=>s.returned?.proof.sameSegmentMaterial!==undefined||s.dispatch?.sameSegmentMaterial!==undefined);
      if(page){
        const proof=page.returned!.proof,dispatch=page.dispatch;
        if(codex||!formalPeerIsAgy(request)||!request.nativePeerWorkspace||!request.agyLocalEvidence||
           !index||page!==laneStages[0]||segment!==sections[index-1]!.segment+1||
           !/^round-[1-9]\d*\/impact-material-[1-9]\d*$/.test(page.stage.key)||
           proof.sameSegmentMaterial!==true||dispatch?.sameSegmentMaterial!==true||
           proof.captureSegment!==segment||dispatch.segment!==segment||!proof.followupSha256||
           proof.followupSha256!==dispatch.followupSha256||dispatch.sessionId!==firstProof.native.sessionId||
           !proof.originals['source-continuation.json'])unknown();
      }
      const samePage=previous?.returned?.proof.sameSegmentMaterial===true;
      const verification=previous?.dispatch?.verificationContinuations;
      const correction=previous?.dispatch?.verificationCorrection;
      const source=correction?endedAgyCorrectionSource(directory,previous!.stage,correction,laneStages.at(-1)!.returned!.proof):null;
      if(source&&correction){
        const dispatch=previous!.dispatch!,{proof,result}=previous!.returned!;
        if(codex||verification||samePage||!formalPeerIsAgy(request)||!request.nativePeerWorkspace||!request.agyLocalEvidence||
           correction.segment!==segment+1||position(previous!)!==correction.segment||proof.captureSegment!==correction.segment||
           dispatch.segment!==correction.segment||dispatch.sessionId!==correction.sessionId||dispatch.priorTurnId!==correction.priorTurnId||
           dispatch.followupSha256!==correction.followupSha256||proof.followupSha256!==correction.followupSha256||
           canonical(proof.verificationCorrection)!==canonical(correction)||proof.originals['agy-review-input.json']?.sha256!==source.attachmentSha256||
           proof.originals['rejected-verification.json']?.sha256!==correction.invalidFinalSha256||
           proof.originals['rejected-verification.json'].bytes!==Buffer.byteLength(source.invalidFinal)||
           proof.originals['source-continuation.json']?.sha256!==correction.interruptedCaptureSha256)unknown();
        verificationChecks.set(correction.segment,text=>{
          const report=correctedVerification(source.input,source.invalidFinal,source.attachment,text,result.finalText);
          if(canonical(report)!==canonical(result.report))unknown();
        });
      }
      // When the first prompt on a separate client was cancelled, keep
      // that client's full inventory without consuming the previous reply.
      const standalone=verification?.[0]?.standalone===true;
      const base=segment+Number(standalone);
      const cancelled=source??(!codex&&previous?.returned?.proof.followupSha256&&!standalone&&(samePage||impactExchangeStage(previous.stage.key))&&
        position(previous)===segment+(verification?.length??1)&&formalPeerIsAgy(request)?
        (samePage?cancelledAgyMaterial:cancelledAgyVerification)(directory,previous.stage,join(request.directory,'round-'+round+'-impact-project-worktree'),
          request.aiSelections.verifier_impact.executable,all[0]!.returned!.proof.native.sessionId,laneStages.at(-1)!.returned!.proof):null);
      if(verification){
        const dispatch=previous!.dispatch!,last=verification.at(-1);
        if(codex||samePage||correction||!formalPeerIsAgy(request)||!request.nativePeerWorkspace||!request.agyLocalEvidence||
           !last||position(previous!)!==base+verification.length||dispatch.segment!==last.segment||dispatch.sessionId!==last.sessionId||
           dispatch.priorTurnId!==last.priorTurnId||dispatch.followupSha256!==last.followupSha256)unknown();
        const executable=request.aiSelections.verifier_impact.executable;
        const aborted=standalone?cancelledAgyVerification(reviewSegmentPath(initial,base),previous!.stage,
          join(request.directory,'round-'+round+'-impact-project-worktree'),executable,firstProof.native.sessionId,{}):cancelled??unknown();
        const checked=verifyAgyVerificationChain(initial,base,previous!.stage,executable,
          firstProof.native.sessionId,aborted,verification,previous!.returned!.proof);
        verificationChecks.set(position(previous!),checked.checkFinal);
        const extra=standalone?[aborted.files,...checked.middle]:checked.middle;
        for(const [i,refs] of extra.entries()){
          const dir=reviewSegmentPath(initial,segment+i+1);
          directories[dir]=directoryNames(dir);
          for(const [name,ref] of Object.entries(refs)){
            const bytes=remember(join(dir,name));
            if(bytes.length!==ref.bytes||hash(bytes)!==ref.sha256)unknown();
          }
        }
      }
      if(samePage&&(!cancelled||previous!.dispatch?.priorTurnId!==String(cancelled.requestId)||
         previous!.returned!.proof.originals['agy-review-input.json']?.sha256!==cancelled.attachmentSha256))unknown();
      if(cancelled&&(canonical(cancelled.files['stdin.ndjson'])!==canonical(previous!.returned!.proof.originals['interrupted-stdin.ndjson'])||
        hash(remember(join(previous!.stage.directory,'agy-review-input.json')))!==cancelled.attachmentSha256))unknown();
      if(!codex&&pendingFix&&!page&&laneStages[0]!==first&&laneStages[0]?.returned?.proof.followupSha256&&!impactExchangeStage(laneStages[0].stage.key)){
        const row=laneStages[0],source=reviewSegmentPath(initial,segment-1);
        const original=cancelledAgyPage(source,row.stage,join(request.directory,'round-'+round+'-impact-project-worktree'),
          request.aiSelections.verifier_impact.executable,row.returned!.proof.native.sessionId);
        if(canonical(original.files['stdin.ndjson'])!==canonical(row.returned!.proof.originals['interrupted-stdin.ndjson'])||
           hash(remember(join(row.stage.directory,'agy-review-input.json')))!==original.attachmentSha256)unknown();
        for(const [name,ref] of Object.entries(original.files))if(hash(remember(join(source,name)))!==ref.sha256)unknown();
      }
      // A recovered scope has a sealed exit and transcript on its returned
      // stage, independently checked against the later original write session.
      const originals=cancelled?cancelled.files:interrupted||recovered?Object.fromEntries(names.map(n=>[n,{sha256:hash(fixedBytes(join(directory,n)))}])):
        readCaptureGapOriginals(directory,names,undefined,lane==='impact'&&formalPeerIsAgy(request),!!prior&&codex&&complete);
      const wire:Record<string,Buffer>={};
      for(const [name,ref] of Object.entries(originals)){
        const path=join(directory,name);wire[name]=remember(path);
        if(files[path]!==ref.sha256)unknown();
      }
      const inputs=wire['stdin.ndjson']!.toString().trim().split('\n').map(line=>JSON.parse(line))
        .filter(frame=>frame.method===(codex?'turn/start':'session/prompt'))
        .map(frame=>(codex?frame.params.input[0].text:frame.params.prompt[0].text) as string);
      const verificationCheck=verificationChecks.get(segment);
      for(const row of laneStages){
        const proof=row.returned!.proof,links=row.dispatch?.verificationContinuations;
        if((row.dispatch?.verificationCorrection||proof.verificationCorrection)&&(row!==laneStages[0]||!verificationCheck||
           links||proof.verificationContinuations||canonical(proof.verificationCorrection)!==canonical(row.dispatch?.verificationCorrection)))unknown();
        if((links||proof.verificationContinuations)&&(row!==laneStages[0]||!verificationCheck||!links||
           proof.verificationContinuations&&canonical(proof.verificationContinuations)!==canonical(links)))unknown();
      }
      verificationCheck?.(inputs[0]!);
      if(page||verificationCheck||peerInitial&&segment===initialCount){
        // The same client may already hold more pages. Verify the precise
        // prefix sealed with its first complete reply, not the final page.
        const row=page??(verificationCheck?laneStages[0]!:first),proof=row.returned!.proof;
        const evidence:Record<string,Buffer>=row===first?{...peerInputs}:{};
        if(row===first)Object.assign(wire,peerInputs);
        for(const name of ['stdin.ndjson','stdout.ndjson','prompt-boundaries.ndjson','process.json','launch.json',
            'executable.json','native-project.json','session.json','initialize.json','selection.json','profile.json','agy-review-input.json']){
          const ref=proof.originals[name];
          const bytes=wire[name]??remember(join(name==='agy-review-input.json'?row.stage.directory:directory,name));
          if(!ref||ref.bytes>bytes.length||!name.endsWith('.ndjson')&&ref.bytes!==bytes.length||
             hash(bytes.subarray(0,ref.bytes))!==ref.sha256)unknown();
          evidence[name]=bytes.subarray(0,ref.bytes);
        }
        if(page){
          const body=JSON.parse(inputs[0]!).taskAndEvidence;
          if(body?.phase!=='continue-interrupted-material'||body.originalInputSha256!==page.stage.inputSha256||
             body.originalInput?.sha256!==proof.originals['agy-review-input.json'].sha256)unknown();
        }else if(row===first)checkPeerInput(inputs[0]!,segment);
        const sent=evidence['stdin.ndjson']!.toString().trim().split('\n').map(line=>JSON.parse(line));
        if(sent[1]?.method!=='session/resume'||sent[1].params?.sessionId!==firstProof.native.sessionId)unknown();
        verifyFormalAgyPeer(request,{...row.stage,inputSha256:proof.followupSha256},proof.native,
          evidence,row.returned!.result.finalText);
      }
      if(codex&&initialCount&&segment<=initialCount){
        const envelope=JSON.parse(inputs[0]!),body=envelope.taskAndEvidence;
        const expected=segment?resumes[segment-1]?.followupSha256??firstProof.followupSha256:first.stage.inputSha256;
        if(hash(inputs[0]!)!==expected||envelope.rolePolicy?.source!=='adopted_workflow'||
           hash(envelope.rolePolicy.text)!==first.stage.systemSha256||body?.material?.sha256!==first.stage.materialSha256||
           (segment?body.phase!=='continue-interrupted-initial'||body.originalInputSha256!==first.stage.inputSha256||
             body.previousTurnId!==initialTurns[segment-1]:body.phase!=='independent-initial')||
           segment===initialCount&&(firstProof.followupSha256!==expected||
             firstProof.originals['implementation-resume.json'].sha256!==files[join(directory,'implementation-resume.json')]))unknown();
      }
      if((interrupted||cancelled)&&hash(inputs.pop()!)!==priorInput)unknown();
      if(canonical(inputs.map(input=>hash(input)))!==canonical(laneStages.map(s=>s.returned!.proof.followupSha256??s.stage.inputSha256)))unknown();
      if(lane==='correctness')for(const [index,s] of laneStages.entries())if(s.stage.role==='fix'){
        if(chain.length){
          const refs=s.returned!.proof.originals,continued=chain.at(-1)!;
          checkRepairContinuation(inputs[index]!,continued,interruptedFix??unknown(),s.stage.systemSha256);
          if(refs['source-continuation.json']?.sha256!==hash(canonical(continued))||
             refs['implementation-resume.json']?.sha256!==files[join(directory,'implementation-resume.json')])unknown();
        }
        const input=JSON.parse(inputs[index]!),logical=request.nativePrimaryWorkspace?input.taskAndEvidence:input;
        if(request.nativePrimaryWorkspace&&!ownedProcessGroupEnded(JSON.parse(wire['process.json']!.toString()).pid))unknown();
        revisions=formalRepairRevisions(revisions,logical.projectSupplements?.items??[]);
        const image=formalRepairEnvironment(revisions)?.imageId;
        if(image)turnImages.set(s.returned!.proof.native.turnId,image);
      }
      for(const s of laneStages){
        if(s!==page&&(s.returned!.proof.sameSegmentMaterial!==undefined||s.dispatch?.sameSegmentMaterial!==undefined))unknown();
        if(s.returned!.proof.native.sessionId!==all[0]!.returned!.proof.native.sessionId)unknown();
        if(pendingFix){
          for(const name of ['agy-review-input.json',primaryReviewPageFile]){
            const ref=s.returned!.proof.originals[name];
            if(ref&&hash(remember(join(s.stage.directory,name)))!==ref.sha256)unknown();
          }
        }
        for(const name of ['process.json','stdin.ndjson','stdout.ndjson']){
          const ref=s.returned!.proof.originals[name],value=wire[name]!;
          if(!ref||ref.bytes>value.length||hash(value.subarray(0,ref.bytes))!==ref.sha256)unknown();
        }
      }
      if(pendingFix&&!codex&&!prior){
        const row=laneStages.at(-1)!,{proof,result}=row.returned!;
        for(const name of ['launch.json','executable.json','native-project.json','session.json','initialize.json','selection.json','profile.json','agy-review-input.json']){
          const ref=proof.originals[name];
          if(!ref)continue;
          wire[name]=remember(join(name==='agy-review-input.json'?row.stage.directory:directory,name));
          if(hash(wire[name]!)!==ref.sha256)unknown();
        }
        verifyFormalAgyPeer(request,{...row.stage,inputSha256:proof.followupSha256??row.stage.inputSha256},
          proof.native,wire,result.finalText,true);
      }
      if(codex&&(recovered||!prior||complete)){
        const capture=recovered?await readReviewHistory(()=>readRecoveredScope(directory,'history')):null;
        if(capture&&recovered){
          const {proof,result}=recovered.returned!;
          if(complete||interrupted||laneStages.at(-1)!==recovered||capture.turnId!==proof.native.turnId||
             capture.binding.threadId!==proof.native.threadId||capture.binding.sessionId!==proof.native.sessionId||
             hash(capture.input.input)!==recovered.stage.inputSha256||canonical(capture.report)!==canonical(result))unknown();
          for(const [name,bytes] of Object.entries(capture.originals)){
            const ref=proof.originals[name],path=join(directory,name);
            if(!files[path])remember(path);
            if(!ref||bytes.length!==ref.bytes||files[path]!==ref.sha256||hash(bytes)!==ref.sha256)unknown();
          }
        }
        // The writer itself must have exited. Only its sealed predecessor
        // history is replayed without looking up old process identifiers.
        const afterScope=!!recoveredScope&&segment===recoveredSegment+1;
        if(afterScope&&!ownedProcessGroupEnded(json(join(directory,'process.json')).pid))unknown();
        const completed=capture?.parsed??(afterScope||prior?await readReviewHistory(()=>readRepairSession(directory)):
          await readRepairSession(directory));
        if(completed.binding.run!==request.directory||completed.binding.inputManifestSha256!==request.material.sha256||
           completed.binding.sessionId!==laneStages[0]!.returned!.proof.native.sessionId||completed.turns.length!==laneStages.length||
           completed.turns.some((turn,i)=>{
             const result=laneStages[i]!.returned!.result;
             return !turn.final||canonical(JSON.parse(turn.final.text))!==canonical(lane==='impact'?result.report:result);
           }))unknown();
      }
    }
  }

  if((pendingFix||state.fixContinuation)&&!interruptedFix)unknown();
  return {request,stages,last:last!,root,workspace,operation,lock,lease,grant,plan,project,controller,native,interruptedFix,chain,priorClients,
    files,directories,remember,scan,json,turnImages,revisions,interruptedSources,accountChecks};
}

/** Re-establish the original repair under its existing lease. No model,
 * test, or Git mutation is started by this inspection. */
export async function inspectInterruptedFix(state:State){
  const round=state.executionRound,request=state.request,stage='round-'+round+'/fix';
  const root=join(request.directory,round===request.round?'project':'project-round-'+round);
  const lease=JSON.parse(fixedBytes(join(root,'workspace','.git','tongxu-writer.json')).toString()) as Lease;
  if(!state.holdsTarget||state.stopped||state.terminal||state.failedFix||state.fixWorkspaceRelease||state.captureGap||
     !request.nativePrimaryWorkspace||!request.nativePeerWorkspace||!formalPeerIsAgy(request)||
     request.nativePrimaryWorkspace.restriction==='read-only'||request.projectWorkTest||request.projectWork||
     request.projectCombination||request.supplementVerification||request.material.sourceEvidence?.adoptedProjectSupplements?.length||
     request.budgets.length||state.stages.at(-1)?.stage.key!==stage||processState(lease.controllerPid)!=='ended'||
     (state.stages as Stage[]).some(s=>s.stage.key.startsWith('round-'+round+'/')&&!s.dispatched))unknown();
  const verified=await verifyFixTransports(state,{round,stage,reportStage:stage,lease},undefined,true);
  const {operation,workspace,plan,project,grant,files,directories,last,json,remember,lock,native,chain,priorClients}=verified;
  const interrupted=verified.interruptedFix??unknown();
  const config=remember(join(root,'config.json'));
  if(last.stage.actorRole!=='implementer'||last.stage.action.action!=='implement'||last.stage.resources.length||
     last.stage.authorization!==request.authorization.implement||last.stage.materialSha256!==request.material.sha256||
     project.testPlan!==join(root,'test-plan.json')||hash(remember(project.testPlan))!==project.testPlanSha256||
     !project.nativeWorkingTree||!project.projectFiles||!grant.allowRepair||grant.workspace!==workspace||
     !sameProjectContract(project,request.project)||grant.H!==request.candidate.H||plan.candidate.B!==grant.H||
     plan.test!=='registered-project-tests-v1'||project.expectedImage!==request.project.expectedImage||
     canonical(json(join(root,'request.json')))!==canonical({...request.project,executionRoot:root})||
     hash(config)!==request.configRef.sha256||plan.nodeExecutable!==JSON.parse(config.toString()).nodeExecutable)unknown();
  validateProjectContract(project,grant);
  const initial=json(join(root,'initial-tree.json')),current=await tree(workspace,true,true);
  if(treeHash(initial)!==grant.treeSha256)unknown();
  const indexSha256=hash(fixedBytes(join(workspace,'.git/index')));
  await checkRepairIndex(workspace,operation,changedWorkspacePaths(initial,current,grant),current,undefined,'verify-matching',true);
  const handoff='handoff-'+lease.generation+'-1.json';
  // The running command monitor calls this several times per second. Pin
  // identity to this inspection only; the send and closure hash all bytes.
  const checked=new Map<string,string>();
  const identity=(path:string)=>{
    const s=lstatSync(path,{bigint:true});
    if(!s.isFile()||s.nlink!==1n||realpathSync.native(path)!==path)unknown();
    return [s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join('/');
  };
  const checkOriginals=()=>{
    if(processState(lease.controllerPid)!=='ended'||chain.some(c=>processState(c.controllerPid)!=='ended')||
       priorClients.some(pid=>!ownedProcessGroupEnded(pid))||present(join(operation,'revoked.json'))||
       fixedBytes(lock).toString()!==JSON.stringify(lease)||directoryNames(operation).some(n=>n.startsWith('handoff-')&&n!==handoff))unknown();
    for(const [dir,names] of Object.entries(directories))if(canonical(directoryNames(dir))!==canonical(names))unknown();
    for(const [path,digest] of Object.entries(files)){
      const before=identity(path);
      if(checked.get(path)===before)continue;
      if(hash(fixedBytes(path))!==digest||identity(path)!==before)unknown();
      checked.set(path,before);
    }
  };
  const check=()=>{
    checked.clear();
    for(const assertCurrent of verified.accountChecks)assertCurrent();
    checkOriginals();
    if(directoryNames(operation).some(n=>n!==handoff&&n!=='index-observations')||
       ['project-work-tests','supplement-tests'].some(n=>present(join(root,n))))unknown();
    assertFixedWorkspaceSnapshot(workspace,grant.H,current,indexSha256,lease,true);
  };
  check();
  return {lease,grant,plan,workspace,operation,initial,current,stage:last.stage,native,check,checkOriginals,
    treeSha256:treeHash(current),indexSha256,interruptedSources:verified.interruptedSources,...interrupted};
}

// A no-change follow-up owns the final turn, but the preceding repair
// still owns the report for the tested bytes. Never skip an intervening turn.
export function returnedRepairStages(rows:Stage[],prefix:string,allowBlocked=false){
  const current=rows.filter(s=>s.stage.key.startsWith(prefix));
  const fixes=current.filter(s=>s.stage.role==='fix');
  const [repaired,followup]=fixes;
  if(!repaired||fixes.length>2||repaired.stage.key!==prefix+'fix'||repaired.returned?.result.decision!=='repaired'||
     current.at(-fixes.length)!==repaired||fixes.some(s=>!s.dispatched||!s.returned)||
     followup&&(followup.stage.key!==prefix+'fix-supplement'||current.at(-1)!==followup||
       !['repaired','no_change',...(allowBlocked?['needs_owner','needs_evidence']:[])].includes(followup.returned!.result.decision)))return;
  return {repaired,followup,activeStage:followup??repaired,
    reportStage:followup?.returned?.result.decision==='repaired'?followup:repaired,prior:current.at(-fixes.length-1)};
}

export async function inspectPreparedFixTest(state:State){
  const round=state.executionRound,request=state.request;
  const {activeStage,reportStage}=returnedRepairStages(state.stages,'round-'+round+'/')??unknown();
  const stage=activeStage.stage.key;
  const root=join(request.directory,round===request.round?'project':'project-round-'+round);
  const lease=JSON.parse(fixedBytes(join(root,'workspace','.git','tongxu-writer.json')).toString()) as Lease;
  if(!state.holdsTarget||state.stopped||state.terminal||state.failedFix||state.fixWorkspaceRelease||!state.canCheckEndedFix||
     !request.nativePrimaryWorkspace||request.nativePrimaryWorkspace.restriction==='read-only'||request.peerMode||
     state.stages.at(-1)?.stage.key!==stage||processState(lease.controllerPid)!=='ended')unknown();
  const verified=await verifyFixTransports(state,{round,stage,reportStage:reportStage.stage.key,lease});
  const {operation,workspace,plan,project,grant,files,last,json,controller}=verified;
  const testDirectory=join(operation,'tests','formal-final');
  if(canonical(directoryNames(join(operation,'tests')))!==canonical(['formal-final'])||
     directoryNames(join(operation,'final')).length||present(join(operation,'revoked.json'))||
     present(join(operation,'calls'))||project.testPlan!==join(root,'test-plan.json')||
     !project.nativeWorkingTree||!project.projectFiles||!grant.allowRepair||
     !sameProjectContract(project,request.project)||grant.H!==request.candidate.H||
     hash(fixedBytes(join(root,'config.json')))!==request.configRef.sha256)unknown();
  const prior=await checkPreparedProjectTest(workspace,testDirectory,project,controller);
  const initial=json(join(root,'initial-tree.json'));
  if(treeHash(initial)!==grant.treeSha256||!changedWorkspacePaths(initial,prior.current,grant).length)unknown();
  await checkRepairIndex(workspace,operation,changedWorkspacePaths(initial,prior.current,grant),prior.current,undefined,'verify-matching',true);
  const check=()=>{
    if(processState(lease.controllerPid)!=='ended'||processState(controller)!=='ended'||present(join(operation,'revoked.json'))||
       canonical(JSON.parse(fixedBytes(verified.lock).toString()))!==canonical(lease))unknown();
    for(const assertCurrent of verified.accountChecks)assertCurrent();
    for(const [path,digest] of Object.entries(files))if(hash(fixedBytes(path))!==digest)unknown();
  };
  check();
  return {plan,lease,grant,initial,current:prior.current,workspace,operation,stage:last.stage,report:reportStage.returned!.result,
    native:last.returned!.proof.native,check,testDirectory,treeSha256:prior.inputHash,controller};
}
function sameProjectContract(project:ProjectContract,requested:Row){
  return project.contract===requested.contract&&project.projectFiles===requested.projectFiles&&
    project.nativeWorkingTree===requested.nativeWorkingTree&&canonical(project.materialPaths)===canonical(requested.materialPaths)&&
    canonical(project.protectedPaths)===canonical(requested.protectedPaths)&&
    canonical(project.generatedDirectories)===canonical(requested.generatedDirectories);
}

/** Verify the completed repair and the original test executions. This only
 * opens files and reads Git. Incomplete Docker or native records stay held. */
export async function observeFormalFixClosure(state:State,validation:FormalFixValidation,H:string,failed:boolean,
  retained?:FormalFixClosure,outcome?:string,recoveryOriginals=retained?.recoveryOriginals):Promise<FormalFixClosureProof>{
  const {tests,round}=validation,preserved=validation.preservedIndexSha256!==undefined;
  if((preserved?failed||!recoveryOriginals||H!==state.request.candidate.H||tests.length!==0:
       tests.length<1||tests.length>3||tests[0]?.kind!=='independent')||
     new Set(tests.map(t=>t.kind)).size!==tests.length||
     tests.some((test,i)=>i>0&&test.kind==='independent'||test.kind==='ordinary'&&i!==1))unknown();
  const {request,stages,last,root,workspace,operation,lock,lease,grant,plan,project,files,directories,
    remember,scan,json,turnImages,revisions,controller}=await verifyFixTransports(state,validation,recoveryOriginals);
  // The original intent keeps its author. Work-specific tests registered
  // after the exclusive continuation belong to its new controller.
  const continuationPath=join(operation,'tests/formal-final/test-continuation.json');
  let laterController=controller;
  if(present(continuationPath)){
    const c=json(continuationPath);
    if(c.priorController!==controller||c.inputHash!==validation.treeSha256||c.testPlanSha256!==project.testPlanSha256||
       !Number.isSafeInteger(c.controllerPid)||c.controllerPid<2||c.controllerPid!==process.pid&&processState(c.controllerPid)!=='ended')unknown();
    laterController=c.controllerPid;
  }
  const inspected=new Set<string>();
  const inspect=async(directory:string,selected:ProjectContract)=>{
    const skip=new Set(['work','material-work','candidate-checkout',...selected.generatedDirectories.map((_,i)=>'generated-'+i)]
      .map(name=>join(directory,name)));
    scan(directory,skip);
    const validated=await readFailedValidationTests(directory,{...plan,project:selected},false);
    if(validated.controllerPid!==(directory.startsWith(operation+'/tests/')?controller:laterController)||validated.result.exit.signal!==null)unknown();
    inspected.add(directory);return validated;
  };
  const toolRoot=join(operation,'tests');
  const primary=reviewSegmentPath('round-'+round+'-correctness-initial',reviewSegment(last!,stages));
  const pairs:Row[]=JSON.parse(fixedBytes(join(request.directory,primary,'reconciled-tools.json')).toString());
  const calls=join(operation,'calls');
  if(present(calls)){
    scan(calls,new Set());
    for(const name of directories[calls]!){
      const call=json(join(calls,name)),pair=pairs.find(p=>p.request.params.callId===call.request?.callId);
      if(!pair||name!==call.request.callId+'.json'||call.status==='write_registered'||
         pair.request.params.tool!==call.request.tool||canonical(pair.request.params.arguments)!==canonical(call.request.arguments)||
         canonical(pair.response.result)!==canonical(call.response))unknown();
    }
  }
  for(const pair of pairs){
    if(pair.request.params.tool!=='tongxu_run_tests')continue;
    const callId=pair.request.params.callId;
    if(typeof callId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(callId))unknown();
    const directory=join(toolRoot,'tool-'+callId),call=json(join(operation,'calls',callId+'.json'));
    const expectedImage=turnImages.get(pair.request.params.turnId);
    const result=await inspect(directory,expectedImage?{...project,expectedImage}:project);
    if(call.request.callId!==callId||call.request.tool!=='tongxu_run_tests'||canonical(call.response)!==canonical(pair.response.result)||
       call.afterTreeSha256!==treeHash(result.tested)||canonical(JSON.parse(call.response.contentItems[0].text))!==canonical(projectModelTestResult(result.result)))unknown();
  }
  const expectedImage=formalRepairEnvironment(revisions??[])?.imageId,independent=expectedImage?{...project,expectedImage}:project;
  for(const [i,test] of tests.entries()){
    const directory=test.kind==='independent'?join(toolRoot,test.callId?'tool-'+test.callId:'formal-final'):
      join(root,test.kind==='ordinary'?'project-work-tests':'supplement-tests');
    if(test.directory!==directory||test.kind==='independent'&&canonical(test.project)!==canonical(independent)||
       expectedImage&&test.project.expectedImage!==expectedImage||
       test.callId&&!inspected.has(directory))unknown();
    const {result,tested}=await inspect(directory,test.project);
    if(files[join(directory,'result.json')]!==test.resultSha256||treeHash(tested)!==validation.treeSha256||
       result.passed!==(i!==tests.length-1||!failed))unknown();
    if(test.callId&&canonical(json(join(root,'reuse-test-runtime','connection.json')))!==
       canonical(json(join(directory,'runtime','probe','execution.json')).connection))unknown();
  }
  const absent:string[]=[];
  if(preserved&&!present(toolRoot))absent.push(toolRoot);
  else directories[toolRoot]=directoryNames(toolRoot);
  if(canonical(directories[toolRoot]??[])!==canonical([...inspected].filter(path=>path.startsWith(toolRoot+'/')).map(path=>path.slice(toolRoot.length+1)).sort())||
     ['project-work-tests','supplement-tests'].some(name=>present(join(root,name))!==inspected.has(join(root,name))))unknown();
  const final=join(operation,'final');
  if(preserved&&!present(final))absent.push(final);
  else scan(final,new Set());
  if((failed||preserved)&&directories[final]?.length)unknown();
  remember(project.testPlan);
  for(const test of tests)remember(test.project.testPlan);
  const native=project.nativeWorkingTree===true;
  const current=await tree(workspace,true,native),indexSha256=hash(fixedBytes(join(workspace,'.git/index')));
  if(treeHash(current)!==validation.treeSha256)unknown();
  const initial=native?json(join(root,'initial-tree.json')):null;
  if(initial&&treeHash(initial)!==grant.treeSha256)unknown();
  await checkRepairIndex(workspace,operation,initial?changedWorkspacePaths(initial,current,grant):[],current,undefined,native?'verify-matching':true,native);
  const lockSha256=hash(fixedBytes(present(lock)?lock:leaseArchive(lease)+'-lock.json'));
  const record={validation,H,indexSha256,lockSha256,files,directories,...(absent.length?{absent}:{}),...(recoveryOriginals?{recoveryOriginals}:{})};
  if(retained&&canonical(record)!==canonical(retained))unknown();
  const check=(released?:string)=>{
    if(absent.some(present))unknown();
    for(const [path,sha256] of Object.entries(files))if(hash(fixedBytes(path))!==sha256)unknown();
    for(const [path,names] of Object.entries(directories))if(canonical(directoryNames(path))!==canonical(names))unknown();
    assertFixedWorkspaceSnapshot(workspace,H,current,indexSha256,released?null:lease,native);
    if(released)archiveMatches(lease,released,lockSha256);
    else if(hash(fixedBytes(lock))!==lockSha256)unknown();
  };
  check(present(lock)?undefined:outcome??unknown());
  const proof=Object.freeze({record,check});verified.set(proof,hash(canonical(record)));
  return proof;
}
