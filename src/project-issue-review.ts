import {formalReviewWait} from './formal-review-wait.js';
import {reviewFileBytes} from './implementation-capture.js';
import {codexSubscriptionProvider} from './live-codex.js';
import {closedReviewCommands,commandTerminals,parseCodexResult} from './codex-results.js';
import {readReviewHistory,reviewGroupEnded} from './review-process-history.js';
import {dirname,join} from 'node:path';
import {lstatSync,readFileSync,realpathSync} from 'node:fs';
import {canonical} from './comparison.js';
import {hash,privateDirectory} from './snapshot.js';
import {regular,exists,git,gitReadOnly,prepareNativeProjectCheckout} from './repair-workspace.js';
import {readCodingWorkflowRevision,type CodingWorkflowPrompt} from './coding-workflow-source.js';
import {BoundedCodexSession,nativeProjectInput,projectIssueDraftSchema,verifyCapturedImplementationResume,readCodexCyberRefusal,readRepairSession,verifyInterruptedIssueReview,type InterruptedImplementationCapture} from './repair-native.js';
import {acpOptions,checkAcpSessionEvents,ExtraCliSession,extraProfileFiles,googleAntigravityModel,parseAcpPrompt,personalAntigravityTier,readAgyRefusalText,retainKimiDataConfig} from './additional-cli.js';
import {agyClosedSession,agyCommandPermission,agyPermissionTranscript,verifyAgyPermissionReplies,type AgyPermissionDecision} from './agy-permissions.js';
import {capturedExternalExecutable} from './external-executable.js';
import {formalSeatPrompt,independentPeerCompany} from './formal-peer-policy.js';
import {LiveProcess,checkCapture} from './live-process.js';
import {formalMaterialPageTurns,formalReviewSchema,requirementHolds,coverageFindings,isReviewPageRequest,validateFormalReview,type FormalFinding,type FormalReview} from './formal-review-contract.js';
import {writeFixed} from './project-work-runtime.js';
import {exactKeys,safeRelativePath} from './authority-contract.js';
import type {WorkIntegrationCriteria} from './project-work-integration-preview.js';
import {continueReviewPages,currentReviewPageQueue,readFormalSource,reviewPageProtocol,type ReviewPageQueue,type ReviewPages} from './formal-review-material.js';
import {assertReviewCaptureFiles,registerReviewController,reviewAttempt,withProjectReviewLock} from './project-review-recovery.js';
import type {CompositionReviewPartial} from './composition-review-contract.js';
import type {AIRuntimeChoice} from './ai-settings.js';
import type {RepairConfig} from './repair.js';
import type {IssueProposalAssociation} from './project-work-store.js';
import type {Composition} from './composition.js';
import type {CompositionGitProof} from './composition-git.js';

type RevisionFindings={correctness:FormalReview;minimality:FormalReview;unresolvedFindings?:FormalFinding[]};
export type IssueRevisionContext=RevisionFindings&{previousBody:string;previousBodySha256:string;proposalSha256:string};
export type ReviewMaterial={work:string;repository:string;issue:{number:number;body:string;bodySha256:string;url:string};goal:string;head:string;
  workflowRevision?:string;
  association?:IssueProposalAssociation;
  revision?:IssueRevisionContext;
  integration?:{previousWorkHead:string;originalBase:string;base:string;tree:string;target:string;diff:string;baseChanges:string;
    registeredTests:unknown;criteria?:WorkIntegrationCriteria;projectRules:Array<{path:string;text:string}>;affectedFiles:Array<{path:string;text:string}>;reviewPages?:ReviewPages};
  orderedComposition?:{subject:Composition['subject'];git:CompositionGitProof;adoptedScope:unknown;sources:unknown;priorBlockers?:FormalFinding[]};
  additionalSources?:Awaited<ReturnType<typeof readFormalSource>>[]};
type ReviewPeer=Pick<AIRuntimeChoice,'tool'|'executable'|'model'|'effort'>;
export function isProjectReviewPeer<T extends ReviewPeer>(peer:T|undefined):peer is T&{tool:'kimi'|'agy'}{
  return !!peer&&(peer.tool==='kimi'||peer.tool==='agy'&&googleAntigravityModel(peer.model));
}
export type RelatedReviewCandidate={objects:string;H:string};
type NativeReview={objects:string;related?:RelatedReviewCandidate[];reachableHistory?:true};
type ReviewRequest={material:ReviewMaterial;correctness:CodingWorkflowPrompt;minimality:CodingWorkflowPrompt;peer:ReviewPeer;executionKind:'fixture'|'native_capture';verdictProtocol?:1;exchangeHistory?:1;pageQueue?:ReviewPageQueue;integrationObjects?:string;nativeReview?:NativeReview;agyLocalEvidence?:true};
export type IssueReviewApproval={sha256:string;assertCurrent:()=>void};
const subject=(m:ReviewMaterial)=>({kind:'local-git' as const,repository:m.orderedComposition?'local/ordered-composition-review':m.integration?'local/project-integration-review':'local/project-issue-review',pr:null,
  H:m.head,B:m.integration?.base??m.head,target:m.integration?.target??'issue-review'});
const verdictProtocol={PASS:'Return PASS only with an empty coverageGaps and ownerQuestions array and zero priority 0 or 1 findings. Keep transferable nonblocking observations in priority 2 findings, if applicable.',
  REWORK_REQUIRED:'Use for any blocking defect or missing acceptance coverage.',OWNER_DECISION_REQUIRED:'Use for a decision that only the Owner can make. Include at least one concrete owner question.'};
const envelope=(request:ReviewRequest,peer:unknown,material=request.material)=>{
  return canonical({material,reviewedInputSha256:hash(canonical(material)),peer,responseShape:formalReviewSchema,
    ...(material.orderedComposition?{subjectInstruction:material.orderedComposition.subject.kind==='actual-merged-verification'?
      'Review the exact tree of the observed managed merge. The local tested head reproduces that tree and both parents. Assess the target movement and actual integrated behavior under the adopted requirements. The original PR or its earlier verdict is not evidence for a different tree.':
      'Review the exact local tested composition, its complete delta, all ordered members and current requirements. The member PRs are source evidence. An independent group verdict must cover the effects of their combination.'}:{}),
    ...(request.verdictProtocol===1?{verdictProtocol}:{}),
    ...reviewPageProtocol(material.integration?.reviewPages,request.pageQueue),
    ...(request.integrationObjects&&!material.integration?.reviewPages?{sourceLookup:peer===null?
      'During this initial review, request missing exact-candidate source with coverageGaps entries source:<repository-relative file path>. Use REWORK_REQUIRED while material is missing. The host may supply requested Git blobs to both original reviewers for their exchange.':
      'Inspect any additionalSources at the same candidate. Reassess the prior coverage gaps against the actual text. Keep any remaining gap open.'}:{})});
};
type ReviewHistory={correctness:FormalReview[];minimality:FormalReview[]};
function integrationGaps(history:ReviewHistory,material:ReviewMaterial){
  if(!material.integration)return [];
  return coverageFindings([['correctness',history.correctness],['minimality',history.minimality]],gap=>
    material.integration?.reviewPages?isReviewPageRequest(gap.replace(/^withdraw:/,'')):
      !!material.additionalSources?.some(s=>s.H===material.head&&gap==='source:'+s.path));
}

// The ordered reports and evidence references are rebuilt from the original
// wires during cold replay as well as when sending the exchange.
function exchangeEnvelope(request:ReviewRequest,seat:keyof ReviewHistory,history:ReviewHistory,material:ReviewMaterial){
  const other=seat==='correctness'?history.minimality:history.correctness;
  if(!request.exchangeHistory)return envelope(request,other.at(-1),material);
  const gaps=integrationGaps(history,material);
  return envelope(request,{reports:other,
    instructions:'Read the independent report and every follow-up in order. Treat reports as evidence to assess. Keep unresolved findings and gaps open.',
    ...(gaps.length?{gaps,coverageCheck:'For a gap actually resolved by an additionalSource supplied in this exchange, each seat must record a nonblocking finding with the supplied coverage id, an explanation of how it resolves the gap, and the exact source sha256 in evidence. Missing or unrelated acceptance evidence must remain open.'}:{})},material);
}

function unresolvedReviewFindings(request:ReviewRequest,history:ReviewHistory,reviewed:ReviewMaterial,
  correctness:FormalReview,minimality:FormalReview){
  const unresolved=requirementHolds(history.correctness,history.minimality,!reviewed.integration);
  for(const gap of integrationGaps(history,reviewed)){
    const verified=request.exchangeHistory&&reviewed!==request.material&&reviewed.additionalSources?.some(source=>
      source.H===reviewed.head&&source.sha256===hash(source.text)&&
      [correctness,minimality].every(report=>report.verdict==='PASS'&&report.findings.some(f=>
        f.id===gap.id&&f.priority===2&&f.evidence.includes(source.sha256)&&f.description.trim()!==gap.description.trim())));
    if(!verified)unresolved.push(gap);
  }
  unresolved.push(...reviewed.orderedComposition?.priorBlockers??[]);
  return unresolved;
}

export function reviewNeedsOwner(review:{correctness:{initial:FormalReview;exchanged:FormalReview};
  minimality:{initial:FormalReview;exchanged:FormalReview};unresolvedFindings?:FormalFinding[]}){
  return [review.correctness,review.minimality].some(seat=>seat.initial.ownerQuestions.length||seat.exchanged.ownerQuestions.length)||
    !!review.unresolvedFindings?.some(f=>f.id.startsWith('owner:'));
}

const integrationPageInput=(request:ReviewRequest,page:unknown)=>canonical({
  material:{head:request.material.head},reviewedInputSha256:hash(canonical(request.material)),page,responseShape:formalReviewSchema,
  ...reviewPageProtocol(request.material.integration?.reviewPages,request.pageQueue)
});
type CheckoutSeat='correctness'|'minimality'|'author';
const nativeCheckout=(directory:string,seat:CheckoutSeat)=>join(directory,seat+'-checkout');
const reviewSystem=(request:ReviewRequest,seat:'correctness'|'minimality')=>
  formalSeatPrompt(request[seat].system,undefined,request.peer.tool==='agy');
const reviewWireInput=(request:ReviewRequest,seat:'correctness'|'minimality',input:string)=>
  request.nativeReview?nativeProjectInput(reviewSystem(request,seat),input):input;
const peerInputName=(turn:number)=>'review-input-'+turn+'.json';
type ResumeIssueReviewReason='declined_command'|'read_permission'|'peer_exchange'|'peer_unsent'|'peer_format'|'peer_interrupted'|'peer_interrupted_after_command'|'peer_exchange_interrupted'|'primary_interrupted';
const interruptedPeerInitial=(reason:ResumeIssueReviewReason)=>reason==='peer_interrupted'||reason==='peer_interrupted_after_command';
const primaryReviewContinuation=(input:string)=>canonical({...JSON.parse(input),
  continuation:'Continue the previous independent review of this exact material in the original session. The previous turn was interrupted without a final report. Preserve its work and report any remaining uncertainty.'});
function agyReviewWireInput(request:ReviewRequest,directory:string,turn:number,input:string,resumed?:ResumeIssueReviewReason){
  const data=JSON.parse(input);
  const continuation=resumed&&turn===1?(resumed==='declined_command'?
    'Continue the original independent review. The last turn ended without a report after a command permission was declined. Keep that decision in effect and do not retry the declined command. Read the supplied attachment directly in sections. No new file or scratch copy is needed. ':
    resumed==='read_permission'?
    'Continue the original independent review. The prior connection ended before it could answer the request to read the supplied attachment. No report or file read was recorded for that request. Use the current attachment and its native file-read approval. Keep the earlier declined command out of this review. ':
    resumed==='peer_exchange'?
    'Complete the original exchange. Your initial report has been retained. Read the other seat’s complete original report from the attachment and return your exchanged decision for the same requirements. ':
    resumed==='peer_exchange_interrupted'?
    'Finish the original exchange that ended before your complete response. Your initial report and the partial response were retained. Use the same reviewed material and the other seat’s complete original report to return the final exchanged decision. ':
    resumed==='peer_format'?
    'Your original completed report has been retained. Its response could not be parsed as JSON. Return the same judgment, findings and evidence in valid JSON for this exact review. Preserve any previous uncertainty. ':
    resumed==='peer_interrupted'?
    'Continue the original independent review. The prior prompt reached this session, but no final report was recorded and the last permission was unanswered. Keep prior tool and permission outcomes. Use the supplied original material and disclose remaining gaps. ':
    resumed==='peer_interrupted_after_command'?
    'Continue the original independent review. The last approved command completed, and the connection closed before a final report was recorded. Use the existing tool results and permission decisions in this session. Use the supplied original material and disclose remaining gaps. ':
    'Run your independent initial review. The earlier connection closed before your initial review was submitted. '):'';
  return canonical({
    expectedResponse:{instruction:'Return exactly one JSON object matching this schema. Put the complete report in its report field.',
      candidateH:request.material.head,reviewedInputSha256:data.reviewedInputSha256,schema:data.responseShape},
    rolePolicy:{source:'adopted_workflow',text:reviewSystem(request,'minimality')},
    taskAndEvidence:{instructions:continuation+
      'Use the originalInput file as the complete material for this turn. Read the applicable material and any prior report from the file. Use only the assigned checkout and the supplied material. Report any evidence you cannot verify as a coverage gap.',
      originalInput:{path:join(directory,peerInputName(turn)),sha256:hash(input),bytes:Buffer.byteLength(input)}},
    authorization:{source:request.material.issue.url,action:'Independent review of the adopted requirements and the exact assigned candidate'},
    workspace:nativeCheckout(resumed?dirname(dirname(directory)):dirname(directory),'minimality'),
    ...(request.nativeReview?.related?.length?{relatedCandidates:request.nativeReview.related.map(({H},index)=>({H,ref:relatedReviewRef(index)}))}:{})
  });
}
const relatedReviewRef=(index:number)=>'refs/tongxu/review-source-'+(index+1);
async function requireNativeReviewCheckout(directory:string,request:{material:ReviewMaterial;nativeReview?:NativeReview},seat:CheckoutSeat){
  const workspace=nativeCheckout(directory,seat);
  if(await gitReadOnly(workspace,['rev-parse','HEAD'])!==request.material.head||
     await gitReadOnly(workspace,['status','--porcelain','--untracked-files=all']))
    throw new Error('project_issue_review_native_checkout_changed');
  if(seat!=='author')for(const [index,{H}] of (request.nativeReview?.related??[]).entries()){
    if(await gitReadOnly(workspace,['rev-parse','--verify',relatedReviewRef(index)+'^{commit}'])!==H)
      throw new Error('project_issue_review_related_candidate_changed');
  }
  return workspace;
}
const read=async(directory:string,name:string)=>regular(join(directory,name),reviewFileBytes(name,16*1024*1024));
async function requireClosedNativeReview(directory:string,request:{material:ReviewMaterial;nativeReview?:NativeReview},seat:CheckoutSeat){
  const workspace=await requireNativeReviewCheckout(directory,request,seat);
  const process=JSON.parse((await read(join(directory,seat),'process.json')).toString());
  if(!reviewGroupEnded(process.pid))throw new Error('project_issue_review_native_process_unresolved');
  return workspace;
}

export async function recordedIssueReviewMaterial(directory:string){
  return (JSON.parse((await read(directory,'request.json')).toString()) as ReviewRequest).material;
}
const rows=(raw:Buffer)=>raw.toString().trim().split('\n').filter(Boolean).map(line=>JSON.parse(line));
const parse=(text:string,material:ReviewMaterial)=>validateFormalReview(JSON.parse(/^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/.exec(text)?.[1]??text),material.head,hash(canonical(material)));
export function hasIssueAcceptancePlan(body:string){
  let level=0;
  for(const line of body.replace(/<!--[\s\S]*?-->/g,'').split(/\r?\n/)){
    const heading=/^(#{1,6})[ \t]+(.+?)[ \t]*$/.exec(line);
    if(heading){
      const depth=heading[1]!.length;
      if(level&&depth<=level)level=0;
      if(!level&&/^用户视角验收计划(?:与关闭条件)?$/.test(heading[2]!))level=depth;
    }else if(level&&line.trim())return true;
  }
  return false;
}
type RevisionInput=RevisionFindings&{material:ReviewMaterial};
type IssueRevisionNative={objects:string;restriction?:'read-only'|'workspace-write'};

export function issueRevisionInput(material:ReviewMaterial,review:{
  correctness:{exchanged:FormalReview};minimality:{exchanged:FormalReview};unresolvedFindings?:FormalFinding[];
}):RevisionInput{
  return {material,correctness:review.correctness.exchanged,minimality:review.minimality.exchanged,
    ...(review.unresolvedFindings?{unresolvedFindings:review.unresolvedFindings}:{})};
}

export async function readProjectIssueRevision(directory:string,input:RevisionInput){
  if(!await exists(directory))return null;
  try{
    const request=JSON.parse((await read(directory,'request.json')).toString());
    const author=(await readCodingWorkflowRevision(input.material.workflowRevision)).prompt('issue_author');
    const {nativeReview,...original}=request;
    if(nativeReview&&(!exactKeys(nativeReview,['objects',...(nativeReview.restriction===undefined?[]:['restriction'])])||
       typeof nativeReview.objects!=='string'||!nativeReview.objects||
       nativeReview.restriction!==undefined&&!['read-only','workspace-write'].includes(nativeReview.restriction)))
      throw new Error('project_issue_revision_original_changed');
    const {unresolvedFindings,...previousInput}=input;
    const previousRework=!!unresolvedFindings&&[input.correctness,input.minimality].some(report=>report.verdict==='REWORK_REQUIRED');
    // Before the original findings were carried on rework, the author only
    // received the exchange. Verify that exact historical input when it exists.
    const fixedInput=canonical(original)===canonical({input,author})?input:
      previousRework&&!nativeReview&&canonical(original)===canonical({input:previousInput,author})?previousInput:null;
    if(!fixedInput)throw new Error('project_issue_revision_original_changed');
    const native=join(directory,'author');
    const wire=canonical(fixedInput),text=nativeReview?nativeProjectInput(author.system,wire):wire;
    const sent=rows(await read(native,'stdin.ndjson')),starts=sent.filter(m=>m.method==='thread/start'),turns=sent.filter(m=>m.method==='turn/start');
    const workspace=nativeReview?await requireClosedNativeReview(directory,input,'author'):null;
    const refused=!!nativeReview&&await exists(join(native,'native-cyber-refusal.json'));
    const capture=refused?{binding:JSON.parse((await read(native,'binding.json')).toString()),turns:[]}
      :await readRepairSession(native);
    const correctStart=workspace?starts[0]?.params.cwd===workspace&&starts[0]?.params.baseInstructions===undefined&&
      starts[0]?.params.sandbox===nativeReview.restriction&&
      capture.binding.workspace===workspace:starts[0]?.params.baseInstructions===author.system;
    if(capture.binding.run!==directory||capture.binding.role!=='reviewer'||capture.binding.inputManifestSha256!==hash(canonical(request))||
       canonical(capture.binding.candidate)!==canonical(subject(input.material))||capture.binding.turnIds.length!==1||
       starts.length!==1||!correctStart||turns.length!==1||
       canonical(turns[0].params.input)!==canonical([{type:'text',text}])||
       canonical(turns[0].params.outputSchema)!==canonical(projectIssueDraftSchema))
      throw new Error('project_issue_revision_original_changed');
    if(refused){
      const refusal=await readCodexCyberRefusal(native,{operation:directory,H:input.material.head,subscription:true});
      if(refusal.inputSha256!==hash(text))throw new Error('project_issue_revision_original_changed');
      return {state:'refused' as const,reason:refusal.reason,refusal:{...refusal,company:'OpenAI'}};
    }
    const result=JSON.parse(capture.turns[0]!.final!.text),body=result.report;
    if(result.candidateH!==input.material.head||typeof body!=='string'||Buffer.byteLength(body)>64000||
       !hasIssueAcceptancePlan(body)||hash(body)===input.material.issue.bodySha256)
      throw new Error('project_issue_revision_invalid');
    return {state:'ready' as const,body,bodySha256:hash(body),inputSha256:hash(text),authorSession:capture.binding.sessionId};
  }catch{return {state:'pending_or_unknown' as const};}
}

export async function runProjectIssueRevision(directory:string,input:RevisionInput,config:RepairConfig,
  verify:()=>Promise<void>,admit:()=>void,onSession:(session:BoundedCodexSession)=>void,nativeReview?:IssueRevisionNative,
  onNativeCommand?:(control:IssueReviewCommandControl)=>void){
  const author=(await readCodingWorkflowRevision(input.material.workflowRevision)).prompt('issue_author'),
    request={input,author,...(nativeReview?{nativeReview}:{})},candidate=subject(input.material);
  await verify();await privateDirectory(directory,true);await writeFixed(join(directory,'request.json'),canonical(request));
  if(nativeReview)await prepareNativeProjectCheckout(nativeCheckout(directory,'author'),nativeReview.objects,candidate.H);
  const workspace=nativeReview?await requireNativeReviewCheckout(directory,input,'author'):null;
  const session=await BoundedCodexSession.start({
    executable:config.codexExecutable,directory:join(directory,'author'),operation:directory,candidate,role:'reviewer',
    system:author.system,inputManifestSha256:hash(canonical(request)),scopeSource:config.scopeSource,
    arrangementSource:'Revise the Issue draft using both original exchanged reports and the exact source',
    disabledMcpServers:config.disabledMcpServers,allowedInstructionSources:config.allowedInstructionSources,
    timeoutMs:config.timeoutMs,executionKind:config.executionKind??'native_capture',beforeTurn:async()=>{
       await verify();if(workspace)await requireNativeReviewCheckout(directory,input,'author');
    },beforeSendSync:admit,
    ...(workspace?{nativeProject:{workspace,formalReview:true as const,checkRunning:admit,
       ...(onNativeCommand?{commandApproval:true as const}:{}),
       ...(nativeReview?.restriction?{restriction:nativeReview.restriction}:{})},
       dispatchGate:(effect)=>{admit();return effect();}}:{})
  });
  onSession(session);
  if(workspace)onNativeCommand?.({
    current:()=>{const command=session.currentCommandApproval();return command?{...command,provider:'Codex'}:null;},
    decide:async(sha256,decision)=>{
      await verify();await requireNativeReviewCheckout(directory,input,'author');admit();
      session.respondToCommandApproval(sha256,decision);
    }
  });
  try{await session.turn(canonical(input),candidate,projectIssueDraftSchema);}finally{await session.close();}
  if(workspace)await requireClosedNativeReview(directory,input,'author');
}
function requestedPaths(...reviews:Array<{coverageGaps:string[]}>){
  const paths=[...new Set(reviews.flatMap(review=>review.coverageGaps.filter(gap=>gap.startsWith('source:')).map(gap=>gap.slice(7))))].sort();
  if(paths.length>16||!paths.every(safeRelativePath))throw new Error('project_integration_review_source_request_invalid');
  return paths;
}
// Pages requested for navigation are already accounted for by the page
// reader. A source requested together with a substantive gap is evidence
// both reviewers need, even when only one of them read the original page.
async function exchangeMaterial(directory:string,request:ReviewRequest,history:ReviewHistory,persist:boolean){
  const paged=!!request.material.integration?.reviewPages;
  if(!request.integrationObjects||paged&&!request.exchangeHistory)return request.material;
  const reports=[...history.correctness,...history.minimality];
  const requests=paged?reports.filter(r=>r.coverageGaps.some(gap=>
    !isReviewPageRequest(gap.replace(/^withdraw:/,'')))).map(r=>({
      coverageGaps:r.coverageGaps.filter(gap=>/^source:[^:]+$/.test(gap))
    })):reports;
  return exchangeSources(directory,request,requestedPaths(...requests),persist);
}
async function exchangeSources(directory:string,request:ReviewRequest,paths:string[],persist:boolean){
  if(!request.integrationObjects||!paths.length)return request.material;
  const additionalSources=await Promise.all(paths.map(path=>readFormalSource(request.integrationObjects!,request.material.head,path)));
  const material={...request.material,additionalSources};
  if(Buffer.byteLength(canonical(material))>2*1024*1024)throw new Error('formal_complete_material_limit');
  const path=join(directory,'integration-sources.json'),expected=canonical(additionalSources);
  if(persist)await writeFixed(path,expected);
  else if((await regular(path,2*1024*1024)).toString()!==expected)throw new Error('project_integration_review_sources_changed');
  return material;
}

async function peerCapture(directory:string,request:ReviewRequest,minimumTurns=2,observeRefusal=false,allowEmpty=false,resume?:{peerSession:string;reason:ResumeIssueReviewReason},interrupted?:'initial'|'initial_timeout'|'exchange'){
  await checkCapture(directory);
  const boundaryPath=join(directory,'prompt-boundaries.ndjson');
  const [rawIn,rawOut,rawBoundaries,rawSession,rawExit]=await Promise.all([
    read(directory,'stdin.ndjson'),read(directory,'stdout.ndjson'),
    minimumTurns===0&&!await exists(boundaryPath)?Buffer.alloc(0):read(directory,'prompt-boundaries.ndjson'),
    read(directory,'session.json'),read(directory,'exit.json')
  ]);
  const resumeSession=resume?.peerSession;
  const sent=rows(rawIn),received=rows(rawOut),boundaries=rows(rawBoundaries),session=JSON.parse(rawSession.toString()),exit=JSON.parse(rawExit.toString());
  const {sessionId}=session,agy=request.peer.tool==='agy';
  let initialInterruption:ReturnType<typeof closedInterruptedPeer>;
  const launch=JSON.parse((await read(directory,'launch.json')).toString()),selection=JSON.parse((await read(directory,'selection.json')).toString());
  if(launch.command!==request.peer.executable||canonical(selection.requested)!==canonical({model:request.peer.model,effort:request.peer.effort}))
    throw new Error('project_issue_review_peer_binding_changed');
  if(request.nativeReview){
    const checkoutRoot=resumeSession===undefined?dirname(directory):dirname(dirname(directory));
    const workspace=await requireNativeReviewCheckout(checkoutRoot,request,'minimality');
    if(!reviewGroupEnded(JSON.parse((await read(directory,'process.json')).toString()).pid))
      throw new Error('project_issue_review_native_process_unresolved');
    const profile=JSON.parse((await read(directory,'profile.json')).toString());
    const native=JSON.parse((await read(directory,'native-project.json')).toString());
    const open=sent.filter(item=>item.method===(resumeSession===undefined?'session/new':'session/resume'));
    const matches=received.filter(item=>!item.method&&item.id===open[0]?.id);
    if(launch.cwd!==workspace||canonical(launch.args)!==canonical(['acp'])||
       open.length!==1||open[0].params?.cwd!==workspace||matches.length!==1||
       canonical(matches[0]?.result)!==canonical(JSON.parse(rawSession.toString()))||
       profile.tool!==request.peer.tool||profile.auth!=='subscription'||Object.keys(profile.files).length||
       native.workspace!==workspace||native.tool!==request.peer.tool||native.source!=='native_configuration'||
       native.accountRoute!==profile.auth||selection.modelSelectionAcknowledged!==true||
       selection.reportedModel!==null&&selection.reportedModel!==request.peer.model||
       request.peer.effort!==null&&selection.reportedEffort!==request.peer.effort)
      throw new Error('project_issue_review_peer_binding_changed');
    if(agy){
      const initialInterrupted=interrupted==='initial'||interrupted==='initial_timeout';
      if(initialInterrupted)initialInterruption=closedInterruptedPeer(sent,received,sessionId,interrupted==='initial_timeout');
      const identity=JSON.parse((await read(directory,'executable.json')).toString());
      const initialize=JSON.parse((await read(directory,'initialize.json')).toString());
      const initial=sent.filter(frame=>frame.method==='initialize'),replies=received.filter(frame=>!frame.method&&frame.id===initial[0]?.id);
      if(initial.length!==1||replies.length!==1||initialize.protocolVersion!==1||initialize.agentInfo?.name!=='Antigravity ACP Server'||
         canonical(open[0].params)!==canonical({cwd:workspace,mcpServers:[],...(resumeSession===undefined?{}:{sessionId:resumeSession})})||
         resumeSession!==undefined&&(sessionId!==resumeSession||!initialize.agentCapabilities?.sessionCapabilities?.resume||
           sent.some(frame=>frame.method==='session/new'))||
         canonical(initialize)!==canonical(replies[0].result)||!capturedExternalExecutable(identity.externalSelection,request.peer.executable)||
         canonical(launch.executableSelection)!==canonical(identity.externalSelection)||!personalAntigravityTier(session)||
         !(initialInterrupted?initialInterruption:
           interrupted==='exchange'?closedInterruptedExchange(sent,received,sessionId):agyClosedSession(sent,received,sessionId)))
        throw new Error('project_issue_review_peer_binding_changed');
      const selectorCount=request.peer.effort===null?1:2;
      if(sent.filter(frame=>['session/set_model','session/set_config_option','session/set_mode'].includes(frame.method)).length!==selectorCount)
        throw new Error('project_issue_review_peer_binding_changed');
      const promptStart=sent.findIndex(frame=>frame.method==='session/prompt');
      const beforeInput=promptStart===-1&&minimumTurns===0?sent.length-1:promptStart;
      for(const [option,value] of [['model',request.peer.model],['thought_level',request.peer.effort]] as const){
        if(value===null)continue;
        const id=acpOptions(session.configOptions,option)?.id;
        const requests=sent.filter(frame=>frame.method==='session/set_config_option'&&frame.params?.configId===id);
        const replies=received.filter(frame=>!frame.method&&frame.id===requests[0]?.id);
        const ack=received.indexOf(replies[0]);
        if(!id||requests.length!==1||requests[0].params.sessionId!==sessionId||requests[0].params.value!==value||
           !(ack<(boundaries[0]?.stdoutEvents??(minimumTurns===0?received.length-1:-1)))||
           sent.indexOf(requests[0])>=beforeInput||
           replies.length!==1||acpOptions(replies[0].result?.configOptions,option)?.currentValue!==value)
          throw new Error('project_issue_review_peer_binding_changed');
        for(const frame of received.slice(ack+1)){
          const update=frame.params?.update;
          if(update?.sessionUpdate!=='config_option_update')continue;
          const current=acpOptions(update.configOptions,option);
          if(current&&current.currentValue!==value)throw new Error('project_issue_review_peer_binding_changed');
        }
      }
      if(!initialInterrupted)verifyAgyPermissionReplies(sent,received,sessionId);
    }else if(request.executionKind==='native_capture'){
      const observed=JSON.parse((await read(directory,'profile-observed.json')).toString());
      if(observed.modelAlias!==request.peer.model||request.peer.effort!==null&&observed.thinkingEffort!==request.peer.effort)
        throw new Error('project_issue_review_peer_binding_changed');
    }
  }else if(request.executionKind==='native_capture'){
    const profile=JSON.parse((await read(directory,'profile.json')).toString());
    for(const [path,text] of Object.entries(extraProfileFiles('kimi',directory,request.minimality.system))){
      if((await read(directory,path)).toString()!==text||profile.files?.[path]!==hash(text))
        throw new Error('project_issue_review_peer_binding_changed');
    }
    await retainKimiDataConfig(directory,profile,{});
    const observed=JSON.parse((await read(directory,'profile-observed.json')).toString());
    if(observed.systemPromptSha256!==hash(request.minimality.system.trim())||observed.activeToolNames?.length!==0||
      observed.subagents?.length!==0||observed.agentsMdPaths?.length!==0||observed.modelAlias!==request.peer.model||
      request.peer.effort!==null&&observed.thinkingEffort!==request.peer.effort)throw new Error('project_issue_review_peer_binding_changed');
  }
  const prompts=sent.filter(item=>item.method==='session/prompt');
  const maxTurns=request.material.integration?.reviewPages?formalMaterialPageTurns+2:2;
  const ended=exit.code===0&&exit.signal===null||
    agy&&exit.code===null&&['SIGTERM','SIGKILL'].includes(exit.signal);
  if(typeof sessionId!=='string'||!sessionId||!ended||agy&&!Number.isFinite(Date.parse(exit.at))||
     prompts.length<minimumTurns||prompts.length>maxTurns||boundaries.length!==prompts.length)throw new Error('project_issue_review_peer_incomplete');
  checkAcpSessionEvents(received,sessionId,!!request.nativeReview,agy);
  let previous=-1;
  const turns=[];
  for(const [index,prompt] of prompts.entries()){
    const partialTurn=interrupted==='exchange'?index===1:!!interrupted;
    const matches=received.filter(item=>item.id===prompt.id&&!item.method),boundary=boundaries[index],end=partialTurn?received.length-1:received.indexOf(matches[0]);
    if(matches.length!==(partialTurn?0:1)||matches[0]?.error||prompt.params.sessionId!==sessionId||prompt.params.prompt?.length!==1||
      boundary.requestId!==prompt.id||boundary.requestSha256!==hash(JSON.stringify(prompt)+'\n')||
      !Number.isSafeInteger(boundary.stdoutBytes)||!Number.isSafeInteger(boundary.stdinBytes)||boundary.stdoutBytes<0||boundary.stdinBytes<0||
      hash(rawOut.subarray(0,boundary.stdoutBytes))!==boundary.stdoutSha256||hash(rawIn.subarray(0,boundary.stdinBytes))!==boundary.stdinSha256||
      rows(rawOut.subarray(0,boundary.stdoutBytes)).length!==boundary.stdoutEvents||
      rawIn.subarray(boundary.stdinBytes).toString().split('\n')[0]!==JSON.stringify(prompt)||
      boundary.stdoutEvents<=previous||boundary.stdoutEvents>end||
      received.slice(previous+1,boundary.stdoutEvents).some(item=>item.params?.update?.sessionUpdate==='agent_message_chunk'))throw new Error('project_issue_review_peer_boundary_changed');
    previous=end;
    const wireInput=prompt.params.prompt[0].text;
    let input=wireInput;
    if(request.agyLocalEvidence){
      const original=(await read(directory,peerInputName(index+1))).toString();
      if(input!==agyReviewWireInput(request,directory,index+1,original,resume?.reason))throw new Error('project_issue_review_peer_binding_changed');
      input=reviewWireInput(request,'minimality',original);
    }
    const events=received.slice(boundary.stdoutEvents,end+1);
    if(partialTurn){
      const partial=events.filter(row=>row.params?.update?.sessionUpdate==='agent_message_chunk')
        .map(row=>row.params.update.content?.text??'').join('');
      if(interrupted==='exchange'?!partial.trim():!!partial)throw new Error('project_issue_review_peer_boundary_changed');
      turns.push({input,final:'',interruptedWire:wireInput,partial});continue;
    }
    const result=matches[0].result;
    if(observeRefusal&&agy&&result?.stopReason==='refusal'){
      const message=readAgyRefusalText(events,sessionId,result,request.peer);
      turns.push({input,final:message,refusal:{message,requestId:prompt.id as number,inputSha256:hash(wireInput)}});
    }else turns.push({input,final:parseAcpPrompt(events,sessionId,result,request.peer,!!request.nativeReview,agy,allowEmpty)});
  }
  if(received.slice(previous+1).some(item=>item.params?.update?.sessionUpdate==='agent_message_chunk'))throw new Error('project_issue_review_peer_boundary_changed');
  return {sessionId,turns,company:independentPeerCompany(agy?'agy':'kimi'),initialInterruption};
}

function peerToolStatuses(events:any[]){
  return new Map<string,string>(events.filter(row=>['tool_call','tool_call_update'].includes(row.params?.update?.sessionUpdate))
    .map(row=>[row.params.update.toolCallId,row.params.update.status]));
}

function closedInterruptedPeer(sent:any[],received:any[],sessionId:string,rpcTimeout=false){
  const prompts=sent.filter(row=>row.method==='session/prompt');
  if(prompts.length!==1)return;
  const prompt=prompts[0],closeAt=sent.findIndex(row=>row.method==='session/close'),closes=sent.slice(closeAt);
  if(closeAt<=sent.indexOf(prompt)||closes.length>2||closes.some(row=>row.method!=='session/close'||
     !Number.isSafeInteger(row.id)||canonical(row.params)!==canonical({sessionId})))return;
  const replies=received.filter(row=>!row.method&&closes.some(close=>close.id===row.id));
  if(replies.length!==1||replies[0]!==received.at(-1)||
     canonical(replies[0])!==canonical({jsonrpc:'2.0',id:closes[0].id,result:{}})||
     received.some(row=>!row.method&&row.id===prompt.id))return;
  const lastOffer=received.findLast(row=>row.method==='session/request_permission');
  if(!lastOffer)return;
  const permissions=agyPermissionTranscript(sent,received,sessionId);
  const pending=permissions.unanswered[0];
  if(!rpcTimeout&&lastOffer===received.at(-2)&&permissions.unanswered.length===1&&pending?.id===lastOffer.id&&
     lastOffer.params?.toolCall?.status==='pending')return 'permission_unanswered' as const;
  const approved=permissions.answered.at(-1);
  if(permissions.unanswered.length||!approved||approved.request.id!==lastOffer.id||!approved.accepted)return;
  const updates=received.slice(received.indexOf(lastOffer)+1).filter(row=>row.method==='session/update');
  const terminal=updates.findLast(row=>row.params?.update?.toolCallId===approved.request.toolCallId);
  if(terminal?.params.sessionId!==sessionId||terminal.params.update.sessionUpdate!=='tool_call_update'||
     terminal.params.update.status!=='completed')return;
  // A timeout can arrive after further native reads. All observed tools
  // must be settled and then reconciled against the original session load.
  if(rpcTimeout?[...peerToolStatuses(received).values()].some(status=>!['completed','failed'].includes(status)):
     updates.some(row=>row.params?.update?.toolCallId&&row.params.update.toolCallId!==approved.request.toolCallId))return;
  return 'command_completed' as const;
}
function closedInterruptedExchange(sent:any[],received:any[],sessionId:string){
  const prompts=sent.filter(row=>row.method==='session/prompt');
  if(prompts.length!==2)return false;
  const closeAt=sent.findIndex(row=>row.method==='session/close'),closes=sent.slice(closeAt);
  if(closeAt<=sent.indexOf(prompts[1])||closes.length>2||closes.some(row=>row.method!=='session/close'||
     !Number.isSafeInteger(row.id)||canonical(row.params)!==canonical({sessionId})))return false;
  const acknowledgements=received.filter(row=>!row.method&&closes.some(close=>close.id===row.id));
  return acknowledgements.length===1&&acknowledgements[0]===received.at(-1)&&
    canonical(acknowledgements[0])===canonical({jsonrpc:'2.0',id:closes[0].id,result:{}})&&
    !received.some(row=>!row.method&&row.id===prompts[1].id)&&!agyPermissionTranscript(sent,received,sessionId).unanswered.length;
}

// Seal the existing reader's inputs, including absence of a capture failure.
// Read only named files. The Kimi workspace may link to a credential store.
function issueReviewOriginalFiles(directory:string,request:ReviewRequest,extra:string[]=[]):Array<[string,string|null]>{
  const common=['stdin.ndjson','stdout.ndjson','stderr.txt','exit.json','capture-status.json','capture-failure.json'];
  const names=['request.json',
    ...(request.material.orderedComposition?['integration-sources.json','review-controller.json','review-controller-ended.json',
      'correctness-launch-intent.json','minimality-launch-intent.json','correctness/launch.json','correctness/process.json','minimality/process.json']:[]),
    ...[...common,'completed.json','binding.json','reconciled-tools.json','expected-requests.json','inputs.json','native-tool-transports.json',
      ...(request.nativeReview?['native-project.json','launch.json','process.json','thread.json']:[])].map(name=>'correctness/'+name),
    ...[...common,'prompt-boundaries.ndjson','session.json','launch.json','selection.json',
      ...(request.agyLocalEvidence?Array.from({length:request.material.integration?.reviewPages?formalMaterialPageTurns+2:2},
        (_,index)=>peerInputName(index+1)):[]),
      ...(request.nativeReview?['native-project.json','profile.json','profile-observed.json','executable.json','process.json',
        ...(request.peer.tool==='agy'?['initialize.json']:[])]:
        request.executionKind==='native_capture'?['profile.json','profile-observed.json','kimi-home/config.toml',
          ...Object.keys(extraProfileFiles('kimi',join(directory,'minimality'),request.minimality.system))]:[])].map(name=>'minimality/'+name),...extra];
  return names.map(name=>{
    const path=join(directory,name);
    let stat;
    try{stat=lstatSync(path);}catch(error){
      if((error as NodeJS.ErrnoException).code==='ENOENT')return [name,null];
      throw error;
    }
    if(!stat.isFile()||stat.nlink!==1||stat.size>reviewFileBytes(path,16*1024*1024)||realpathSync(path)!==path)
      throw new Error('project_issue_review_approval_pending');
    const bytes=readFileSync(path);
    if(bytes.length!==stat.size)throw new Error('project_issue_review_approval_pending');
    return [name,hash(bytes)];
  });
}
const issueApprovalOriginals=(directory:string,request:ReviewRequest)=>hash(canonical(issueReviewOriginalFiles(directory,request)));

async function readReviewAttempt(directory:string,material:ReviewMaterial,bindApproval?:(approval:IssueReviewApproval)=>void,expectedKind?:ReviewRequest['executionKind'],includeReworkFindings=false,resume?:ReviewResume){
  if(!await exists(directory))return null;
  try{
    const requestBytes=await read(directory,'request.json'),request=JSON.parse(requestBytes.toString()) as ReviewRequest;
    if(!['fixture','native_capture'].includes(request.executionKind)||canonical(request.material)!==canonical(material)||
       !isProjectReviewPeer(request.peer)||request.peer.tool==='agy'&&!request.nativeReview)throw new Error('project_issue_review_binding_changed');
    if(resume&&(await read(directory,'previous.json')).toString()!==resumeLink(resume))throw new Error('project_issue_review_binding_changed');
    const approvalDigest=()=>resume?hash(canonical([resume.sha256,issueReviewOriginalFiles(directory,request,[
      'previous.json','correctness/implementation-resume.json'
    ])])):issueApprovalOriginals(directory,request);
    const approvalSha256=bindApproval&&(!expectedKind||expectedKind===request.executionKind)?approvalDigest():undefined;
    if(bindApproval&&!(await read(directory,'request.json')).equals(requestBytes))throw new Error('project_issue_review_binding_changed');
    const [gpt,kimi]=await Promise.all([readRepairSession(join(directory,'correctness')),
      peerCapture(join(directory,'minimality'),request,2,false,false,resume)]);
    const inputs=JSON.parse((await read(join(directory,'correctness'),'inputs.json')).toString());
    const wire=rows(await read(join(directory,'correctness'),'stdin.ndjson')),starts=wire.filter(m=>m.method===(resume?'thread/resume':'thread/start')),turns=wire.filter(m=>m.method==='turn/start');
    const pages=material.integration?.reviewPages,maxTurns=pages?formalMaterialPageTurns+2:2;
    const nativeWorkspace=request.nativeReview?await requireNativeReviewCheckout(resume?.root??directory,request,'correctness'):null;
    if(nativeWorkspace&&!reviewGroupEnded(JSON.parse((await read(join(directory,'correctness'),'process.json')).toString()).pid))
      throw new Error('project_issue_review_native_process_unresolved');
    const correctStart=nativeWorkspace?starts[0]?.params.cwd===nativeWorkspace&&starts[0]?.params.baseInstructions===undefined&&
      gpt.binding.workspace===nativeWorkspace:starts[0]?.params.baseInstructions===request.correctness.system;
    const resumesInitial=resume?.reason==='primary_interrupted',firstReportRetained=!!resume&&!resumesInitial;
    if(starts.length!==1||!correctStart||resume&&gpt.binding.sessionId!==resume.correctnessSession||
       (firstReportRetained?turns.length!==1:turns.length<2||turns.length>maxTurns)||
      turns.some((turn,index)=>canonical(turn.params.input)!==canonical([{type:'text',text:inputs[index]?.input}])||
        canonical(turn.params.outputSchema)!==canonical(formalReviewSchema)))throw new Error('project_issue_review_binding_changed');
    if(gpt.binding.run!==(resume?.root??directory)||gpt.binding.inputManifestSha256!==hash(canonical(request))||gpt.binding.role!=='reviewer'||gpt.binding.sourceKind!==request.executionKind||
      !!gpt.binding.formalMaterialPaging!==!!pages||canonical(gpt.binding.candidate)!==canonical(subject(material))||gpt.turns.length!==turns.length||inputs.length!==turns.length||
      inputs.some((input:any)=>canonical(input.schema)!==canonical(formalReviewSchema))||gpt.binding.sessionId===kimi.sessionId)throw new Error('project_issue_review_binding_changed');
    const initial=envelope(request,null);
    if(!firstReportRetained&&inputs[0].input!==reviewWireInput(request,'correctness',resumesInitial?primaryReviewContinuation(initial):initial)||
       kimi.turns[0]!.input!==reviewWireInput(request,'minimality',initial))
      throw new Error('project_issue_review_exchange_changed');
    const originalCorrectness=resume?.correctness??parse(gpt.turns[0]!.final!.text,material),originalMinimality=parse(kimi.turns[0]!.final,material);
    const correctnessReports=[originalCorrectness],minimalityReports=[originalMinimality];
    const history={correctness:correctnessReports,minimality:minimalityReports};
    const keep=(reports:FormalReview[],report:FormalReview)=>{reports.push(report);return report;};
    let a=firstReportRetained?0:1,b=1,legacyCoverageComplete=true;
    if(pages){
      if(!request.integrationObjects)throw new Error('project_integration_review_sources_changed');
      const version=request.pageQueue??1;
      const verifyLegacyCoverage=(complete:boolean)=>{legacyCoverageComplete&&=complete;};
      await continueReviewPages(request.integrationObjects,material.head,pages,originalCorrectness,async page=>{
        if(inputs[a]?.input!==reviewWireInput(request,'correctness',integrationPageInput(request,page)))throw new Error('project_integration_review_sources_changed');
        return keep(correctnessReports,parse(gpt.turns[a++]!.final!.text,material));
      },version,verifyLegacyCoverage);
      await continueReviewPages(request.integrationObjects,material.head,pages,originalMinimality,async page=>{
        if(kimi.turns[b]?.input!==reviewWireInput(request,'minimality',integrationPageInput(request,page)))throw new Error('project_integration_review_sources_changed');
        return keep(minimalityReports,parse(kimi.turns[b++]!.final,material));
      },version,verifyLegacyCoverage);
    }
    const reviewed=await exchangeMaterial(directory,request,history,false);
    if(a+1!==inputs.length||b+1!==kimi.turns.length||
      inputs[a].input!==reviewWireInput(request,'correctness',exchangeEnvelope(request,'correctness',history,reviewed))||
      kimi.turns[b]!.input!==reviewWireInput(request,'minimality',exchangeEnvelope(request,'minimality',history,reviewed)))
      throw new Error('project_issue_review_exchange_changed');
    const correctness=parse(gpt.turns[a]!.final!.text,reviewed),minimality=parse(kimi.turns[b]!.final,reviewed);
    const passed=correctness.verdict==='PASS'&&minimality.verdict==='PASS';
    const legacyPagedPass=passed&&!legacyCoverageComplete;
    const unresolvedFindings=unresolvedReviewFindings(request,history,reviewed,correctness,minimality);
    const approved=passed&&!legacyPagedPass&&!unresolvedFindings.length;
    if(bindApproval&&approvalSha256&&(approved||material.orderedComposition)&&!legacyPagedPass){
      const assertCurrent=()=>{
        try{resume?.assertCurrent();if(approvalDigest()===approvalSha256)return;}catch{/* Evidence is no longer readable. */}
        throw new Error('project_issue_review_approval_pending');
      };
      assertCurrent();
      bindApproval({sha256:approvalSha256,assertCurrent});
    }
    resume?.assertCurrent();
    return {state:'returned' as const,issueBodySha256:material.issue.bodySha256,workflowRevision:request.correctness.revision,
      approved,executionKind:request.executionKind,
      ...(unresolvedFindings.length&&(passed||includeReworkFindings||material.orderedComposition?.priorBlockers?.length)?{unresolvedFindings}:{}),
      ...(unresolvedFindings.length&&passed?{...(!material.integration?{recordedApproved:true as const}:{}),
        reason:'project_review_unresolved_original_findings' as const}:{}),
      ...(legacyPagedPass&&!unresolvedFindings.length?{recordedApproved:true as const,reason:'project_integration_review_legacy_paging_coverage_unverified' as const}:{}),
      correctness:{sessionId:gpt.binding.sessionId,initial:originalCorrectness,exchanged:correctness,
        ...(material.integration?{reports:[...correctnessReports,correctness]}:{})},
      minimality:{sessionId:kimi.sessionId,initial:originalMinimality,exchanged:minimality,
        ...(material.integration?{reports:[...minimalityReports,minimality]}:{}),
        ...(kimi.company==='Google'?{company:kimi.company,model:request.peer.model}:{})}};
  }catch{
    const pending=await pendingReviewDiagnostic(directory,material.issue.bodySha256);
    if(resume&&(pending.reason==='native_model_refused'||pending.reason==='native_model_cyber_policy_refused')){
      const refusal=await resumedReviewRefusal(directory,material,resume,pending.reason);
      if(refusal)return {state:'refused' as const,issueBodySha256:material.issue.bodySha256,reason:pending.reason,refusal};
    }
    return pending;
  }
}

async function pendingReviewDiagnostic(directory:string,issueBodySha256:string){
  let reason:string|undefined;
  try{
    const original=await read(directory,'request.json'),note=JSON.parse((await read(directory,'review-diagnostic.json')).toString());
    if(note?.requestSha256===hash(original)&&typeof note.reason==='string'&&/^[a-z0-9_:,-]{1,160}$/.test(note.reason)){
      reason=note.reason;
      if(reason==='executor_rpc_error'&&await originalReviewWriterConflict(directory))
        reason='project_issue_review_original_writer_active';
    }
  }catch{/* Earlier originals can lack a dispatch diagnostic. */}
  return {state:'pending_or_unknown' as const,issueBodySha256,...(reason?{reason}:{})};
}
async function originalReviewWriterConflict(directory:string){
  if(!await exists(join(directory,'previous.json'))||await exists(join(directory,'minimality')))return false;
  const primary=join(directory,'correctness');
  await checkCapture(primary);
  const sent=rows(await read(primary,'stdin.ndjson')),received=rows(await read(primary,'stdout.ndjson'));
  const resume=sent.at(-1),threadId=resume?.params?.threadId,terminal=received.at(-1);
  const process=JSON.parse((await read(primary,'process.json')).toString());
  const exit=JSON.parse((await read(primary,'exit.json')).toString());
  return resume?.method==='thread/resume'&&typeof threadId==='string'&&/^[0-9a-f-]{36}$/.test(threadId)&&
    sent.filter(row=>row.method==='thread/resume').length===1&&
    !sent.some(row=>row.method==='thread/start'||row.method?.startsWith('turn/'))&&
    !terminal?.method&&terminal?.id===resume.id&&terminal.error?.code===-32600&&
    terminal.error.message==='thread '+threadId+' already has an active writer'&&
    process.status==='spawn_attempted'&&reviewGroupEnded(process.pid)&&exit.code===0&&exit.signal===null;
}

async function endedInlineAgyReview(original:NonNullable<Awaited<ReturnType<typeof reviewAttempt>>>,request:ReviewRequest){
  if(request.peer.tool!=='agy'||!request.nativeReview||request.agyLocalEvidence||request.material.integration||request.material.orderedComposition)
    return null;
  try{
    const root=original.path,primary=join(root,'correctness'),peer=join(root,'minimality');
    const sealed=original.sealReturnedFiles(issueReviewOriginalFiles(root,request,[
      'review-controller.json','review-controller-ended.json','correctness-launch-intent.json','minimality-launch-intent.json'
    ]));
    original.assertReturnedEnded();
    const workspace=await requireClosedNativeReview(root,request,'correctness');
    const [first,second]=await Promise.all([readRepairSession(primary),peerCapture(peer,request,1)]);
    const subjectCandidate=subject(request.material),initial=envelope(request,null);
    const inputs=JSON.parse((await read(primary,'inputs.json')).toString());
    const peerTurn=second.turns[0],report=peerTurn?.final??'';
    const truncated=/<truncated [1-9][0-9,]* bytes>/i.test(report);
    if(first.binding.run!==root||first.binding.workspace!==workspace||first.binding.role!=='reviewer'||
       first.binding.sourceKind!==request.executionKind||first.binding.inputManifestSha256!==hash(original.request)||
       canonical(first.binding.candidate)!==canonical(subjectCandidate)||first.turns.length!==1||!first.turns[0]?.final||
       canonical(inputs)!==canonical([{input:reviewWireInput(request,'correctness',initial),subjectCandidate,schema:formalReviewSchema}])||
       second.turns.length!==1||!peerTurn||first.binding.sessionId===second.sessionId||
       peerTurn.input!==reviewWireInput(request,'minimality',initial)||Buffer.byteLength(peerTurn.input)<192*1024||!truncated)
      return null;
    parse(first.turns[0].final.text,request.material);
    // The original completion includes a report about missing input and no
    // usable review. Keep explicit refusals and ordinary malformed reports on
    // their existing paths.
    try{JSON.parse(/^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/.exec(report)?.[1]??report);return null;}
    catch(error){if(!(error instanceof SyntaxError))throw error;}
    sealed.assertCurrent();
    return {sha256:hash(canonical(sealed.files)),assertCurrent:sealed.assertCurrent};
  }catch{return null;}
}

function attachmentCorrection(directory:string){
  return join(directory,'attachment-correction');
}
function originalReviewResume(directory:string,reason:ResumeIssueReviewReason='declined_command'){
  return join(directory,reason==='declined_command'?'original-session-resume':
    reason==='read_permission'?'original-session-resume-read':
    reason==='primary_interrupted'?'original-session-primary-timeout':
    reason==='peer_interrupted_after_command'?'original-session-peer-interrupted-after-command':
    reason==='peer_interrupted'?'original-session-peer-interrupted':
    reason==='peer_exchange_interrupted'?'original-session-interrupted-exchange':
    reason==='peer_unsent'?'original-session-peer-initial':
    reason==='peer_format'?'original-session-peer-format':'original-session-peer-exchange');
}
async function endedDeclinedPeerReview(original:NonNullable<Awaited<ReturnType<typeof reviewAttempt>>>,request:ReviewRequest){
  if(request.peer.tool!=='agy'||!request.agyLocalEvidence||!request.nativeReview||request.material.integration||request.material.orderedComposition)
    return null;
  try{
    const root=original.path,primary=join(root,'correctness'),peer=join(root,'minimality');
    const sealed=original.sealReturnedFiles(issueReviewOriginalFiles(root,request,[
      'review-controller.json','review-controller-ended.json','correctness-launch-intent.json','minimality-launch-intent.json'
    ]));
    original.assertReturnedEnded();
    const workspace=await requireClosedNativeReview(root,request,'correctness');
    const [first,second]=await Promise.all([readRepairSession(primary),peerCapture(peer,request,1,false,true)]);
    const candidate=subject(request.material),initial=envelope(request,null);
    const inputs=JSON.parse((await read(primary,'inputs.json')).toString());
    if(first.binding.run!==root||first.binding.workspace!==workspace||first.binding.role!=='reviewer'||
       first.binding.sourceKind!==request.executionKind||first.binding.inputManifestSha256!==hash(original.request)||
       canonical(first.binding.candidate)!==canonical(candidate)||first.turns.length!==1||!first.turns[0]?.final||
       canonical(inputs)!==canonical([{input:reviewWireInput(request,'correctness',initial),subjectCandidate:candidate,schema:formalReviewSchema}])||
       second.turns.length!==1||second.turns[0]?.final!==''||first.binding.sessionId===second.sessionId||
       second.turns[0]?.input!==reviewWireInput(request,'minimality',initial))return null;
    const sent=rows(await read(peer,'stdin.ndjson')),received=rows(await read(peer,'stdout.ndjson'));
    const declined=received.some(frame=>{
      const permission=agyCommandPermission(frame,second.sessionId);
      return permission&&sent.some(reply=>!reply.method&&reply.id===permission.id&&reply.result?.outcome?.optionId===permission.deny);
    });
    const initialize=JSON.parse((await read(peer,'initialize.json')).toString());
    if(!declined||!initialize.agentCapabilities?.sessionCapabilities?.resume)return null;
    const correctness=parse(first.turns[0].final.text,request.material);
    sealed.assertCurrent();
    return {root,correctness,correctnessSession:first.binding.sessionId as string,peerSession:second.sessionId as string,reason:'declined_command' as ResumeIssueReviewReason,
      sha256:hash(canonical(sealed.files)),assertCurrent:sealed.assertCurrent};
  }catch{return null;}
}
type EndedDeclinedPeerReview=NonNullable<Awaited<ReturnType<typeof endedDeclinedPeerReview>>>&{
  retainedPrimary?:string;peerCaptureDirectory?:string;
};
type PrimaryReviewResume=Omit<EndedDeclinedPeerReview,'correctness'|'reason'>&{
  correctness?:undefined;reason:'primary_interrupted';interruption:InterruptedImplementationCapture;
};
type ReviewResume=EndedDeclinedPeerReview|PrimaryReviewResume;
const resumeLink=(resume:ReviewResume)=>canonical({originalCaptureSha256:resume.sha256,
  correctnessSession:resume.correctnessSession,peerSession:resume.peerSession});
async function endedInterruptedPrimary(original:NonNullable<Awaited<ReturnType<typeof reviewAttempt>>>,request:ReviewRequest){
  if(request.executionKind!=='native_capture'||request.peer.tool!=='agy'||!request.agyLocalEvidence||
     !request.nativeReview||request.material.integration||request.material.orderedComposition)return null;
  try{
    const root=original.path,primary=join(root,'correctness'),peer=join(root,'minimality');
    const sealed=original.sealReturnedFiles(issueReviewOriginalFiles(root,request,[
      'review-controller.json','review-controller-ended.json','review-diagnostic.json','correctness-launch-intent.json','minimality-launch-intent.json',
      'correctness/turn-1-intent.json','correctness/turn-1-final.json','correctness/native-boundary-failure.json'
    ]));
    original.assertReturnedEnded();
    await checkCapture(primary);
    const workspace=await requireClosedNativeReview(root,request,'correctness'),second=await peerCapture(peer,request,0);
    const candidate=subject(request.material),launch=JSON.parse((await read(primary,'launch.json')).toString()),
      binding=JSON.parse((await read(primary,'binding.json')).toString()),requestSha256=hash(original.request);
    const initial=reviewWireInput(request,'correctness',envelope(request,null));
    const inputs=JSON.parse((await read(primary,'inputs.json')).toString()),sent=rows(await read(primary,'stdin.ndjson'));
    const turns=sent.filter(frame=>frame.method==='turn/start');
    if(second.turns.length||binding.sessionId===second.sessionId||binding.run!==root||binding.workspace!==workspace||
       binding.role!=='reviewer'||binding.sourceKind!==request.executionKind||binding.nativeResumeReplyId!==undefined||
       binding.inputManifestSha256!==requestSha256||canonical(binding.candidate)!==canonical(candidate)||
       !Array.isArray(binding.turnIds)||binding.turnIds.length!==1||turns.length!==1||
       launch.cwd!==workspace||!capturedExternalExecutable(launch.executableSelection,launch.command)||
       await exists(join(primary,'turn-1-final.json'))||await exists(join(primary,'completed.json'))||
       (await read(root,'review-diagnostic.json')).toString()!==canonical({requestSha256,reason:'executor_wait_timeout'})||
       canonical(JSON.parse((await read(primary,'native-boundary-failure.json')).toString()))!==
         canonical({reason:'executor_wait_timeout',stage:'turn_rejected',turnIds:binding.turnIds})||
       canonical(inputs)!==canonical([{input:initial,subjectCandidate:candidate,schema:formalReviewSchema}])||
       canonical(turns[0]?.params?.input)!==canonical([{type:'text',text:initial}])||
       canonical(turns[0]?.params?.outputSchema)!==canonical(formalReviewSchema))return null;
    sealed.assertCurrent();
    return {root,primary,workspace,launch,binding,initialize:sent.find(frame=>frame.method==='initialize'),
      notification:sent.find(frame=>frame.method==='initialized'),peerSession:second.sessionId,sealed};
  }catch{return null;}
}
async function readInterruptedPrimary(original:NonNullable<Awaited<ReturnType<typeof endedInterruptedPrimary>>>,start?:{executable:string;admit:()=>void}):Promise<PrimaryReviewResume>{
  const {root,primary,workspace,launch,binding,initialize,notification,peerSession,sealed}=original;
  const history=join(root,'primary-timeout-readback');
  if(start&&!await exists(history)){
    if(launch.command!==start.executable||!initialize||canonical(notification)!==canonical({method:'initialized',params:{}}))
      throw new Error('project_issue_review_original_unknown');
    sealed.assertCurrent();start.admit();
    await privateDirectory(history,true);
    const rpc=new LiveProcess(history,launch.command,launch.args,workspace,process.env,undefined,launch.executableSelection);
    rpc.useFormalReviewOutput();
    try{
      await rpc.request('initialize',initialize.params,12000);
      rpc.send(notification);
      await rpc.request('thread/read',{threadId:binding.threadId,includeTurns:true},30000);
    }finally{await rpc.close();}
  }
  const originalFiles=['binding.json','launch.json','native-project.json','process.json','native-boundary-failure.json'];
  const historyFiles=['stdin.ndjson','stdout.ndjson','stderr.txt','capture-status.json','process.json','launch.json','exit.json'];
  const files=await Promise.all(([[primary,originalFiles],[history,historyFiles]] as const).flatMap(([directory,names])=>
    names.map(async name=>[join(directory,name),hash(await read(directory,name))] as const)));
  const interruption:InterruptedImplementationCapture={issueReview:true,directory:primary,history,files:Object.fromEntries(files)};
  await verifyInterruptedIssueReview(interruption);
  const assertCurrent=()=>{sealed.assertCurrent();assertReviewCaptureFiles(root,files.map(([name,digest])=>[name.slice(root.length+1),digest]));};
  assertCurrent();
  return {root,correctnessSession:binding.sessionId,peerSession,reason:'primary_interrupted',interruption,
    sha256:hash(canonical([sealed.files,files.map(([name,digest])=>[name.slice(root.length+1),digest])])),assertCurrent};
}
async function endedPeerInitial(original:NonNullable<Awaited<ReturnType<typeof reviewAttempt>>>,
    request:ReviewRequest,reason:'peer_unsent'|'peer_format'|'peer_interrupted',primaryResume?:PrimaryReviewResume,rpcTimeout=false){
  if(request.peer.tool!=='agy'||!request.agyLocalEvidence||!request.nativeReview||request.material.integration||request.material.orderedComposition)
    return null;
  try{
    const root=primaryResume?.root??original.path,primary=join(original.path,'correctness'),peer=join(original.path,'minimality');
    if(primaryResume&&(!original.request.equals(Buffer.from(canonical(request)))||
       (await read(original.path,'previous.json')).toString()!==resumeLink(primaryResume)||
       (await read(original.path,'review-diagnostic.json')).toString()!==
         canonical({requestSha256:hash(original.request),reason:'project_supplement_original_target_changed'})))return null;
    const unsent=reason==='peer_unsent',proof=unsent?original.proveFirstReturned():null;
    const extras=['review-diagnostic.json',...(unsent?[]:[
      'review-controller.json','review-controller-ended.json','correctness-launch-intent.json','minimality-launch-intent.json',
      'correctness/turn-1-intent.json','correctness/turn-1-final.json','correctness/native-boundary-failure.json'
    ])];
    const sealed=original.sealReturnedFiles(issueReviewOriginalFiles(original.path,request,extras));
    original.assertReturnedEnded(reason==='peer_interrupted');
    if(rpcTimeout&&((await read(root,'review-diagnostic.json')).toString()!==
       canonical({requestSha256:hash(original.request),reason:'executor_rpc_timeout'})||
       !(await read(root,'review-controller-ended.json')).equals(await read(root,'review-controller.json'))))return null;
    const workspace=await requireClosedNativeReview(root,request,'correctness');
    const expectedPeerTurns=unsent?0:1;
    const [first,second]=await Promise.all([readRepairSession(primary),
      peerCapture(peer,request,expectedPeerTurns,false,false,primaryResume,
        reason==='peer_interrupted'?(rpcTimeout?'initial_timeout':'initial'):undefined)]);
    const candidate=subject(request.material),initial=envelope(request,null),
      input=reviewWireInput(request,'correctness',primaryResume?primaryReviewContinuation(initial):initial);
    const inputs=JSON.parse((await read(primary,'inputs.json')).toString());
    const initialize=JSON.parse((await read(peer,'initialize.json')).toString());
    if(first.binding.run!==root||first.binding.workspace!==workspace||first.binding.role!=='reviewer'||
       first.binding.sourceKind!==request.executionKind||first.binding.inputManifestSha256!==hash(original.request)||
       canonical(first.binding.candidate)!==canonical(candidate)||first.turns.length!==1||!first.turns[0]?.final||
       canonical(inputs)!==canonical([{input,subjectCandidate:candidate,schema:formalReviewSchema}])||
       second.turns.length!==expectedPeerTurns||first.binding.sessionId===second.sessionId||
       !initialize.agentCapabilities?.sessionCapabilities?.resume)return null;
    if(reason==='peer_format'){
      const malformed=second.turns[0]!;
      if(malformed.input!==reviewWireInput(request,'minimality',initial))return null;
      try{parse(malformed.final,request.material);return null;}
      catch(error){if(!(error instanceof SyntaxError))throw error;}
    }
    const interruptedWire=second.turns[0]?.interruptedWire;
    if(reason==='peer_interrupted'&&(!interruptedWire||second.turns[0]?.input!==reviewWireInput(request,'minimality',initial)))return null;
    const correctness=parse(first.turns[0].final.text,request.material);
    const assertCurrent=()=>{primaryResume?.assertCurrent();proof?.assertCurrent();sealed.assertCurrent();};
    assertCurrent();
    const resumeReason=reason==='peer_interrupted'&&second.initialInterruption==='command_completed'?
      'peer_interrupted_after_command' as const:reason;
    return {root,correctness,correctnessSession:first.binding.sessionId,peerSession:second.sessionId,
      reason:resumeReason,sha256:hash(canonical(primaryResume?[primaryResume.sha256,sealed.files]:
        proof?[proof.files,sealed.files]:sealed.files)),assertCurrent,interruptedWire,
      ...(primaryResume?{retainedPrimary:primary,peerCaptureDirectory:peer}:{})};
  }catch{return null;}
}
async function endedMalformedPeerInitial(request:ReviewRequest,original:EndedDeclinedPeerReview,directory:string):Promise<EndedDeclinedPeerReview|null>{
  const peer=join(directory,'minimality'),primary=join(directory,'correctness');
  try{
    const bytes=await read(directory,'request.json');
    const controller=JSON.parse((await read(directory,'review-controller.json')).toString());
    if(original.reason!=='peer_unsent'||bytes.toString()!==canonical(request)||
       (await read(directory,'previous.json')).toString()!==resumeLink(original)||
       !Number.isSafeInteger(controller.pid)||canonical(controller)!==canonical({requestSha256:hash(bytes),pid:controller.pid})||
       (await read(directory,'review-controller-ended.json')).toString()!==canonical(controller))return null;
    const files=issueReviewOriginalFiles(directory,request,[
      'previous.json','review-controller.json','review-controller-ended.json','review-diagnostic.json',
      'correctness/implementation-resume.json','correctness-launch-intent.json','minimality-launch-intent.json'
    ]);
    await checkCapture(primary);
    const process=JSON.parse((await read(primary,'process.json')).toString()),exit=JSON.parse((await read(primary,'exit.json')).toString());
    const sent=rows(await read(primary,'stdin.ndjson')),preexisting=sent.find(row=>row.method==='thread/resume');
    const binding=JSON.parse((await read(join(original.root,'correctness'),'binding.json')).toString());
    const diagnostic=JSON.parse((await read(directory,'review-diagnostic.json')).toString());
    if(canonical(diagnostic)!==canonical({requestSha256:hash(bytes),reason:'project_issue_review_capture_unknown'})||
       process.status!=='spawn_attempted'||!reviewGroupEnded(process.pid)||exit.code!==0||exit.signal!==null||
       sent.some(row=>row.method==='turn/start'||row.method==='thread/start')||
       sent.filter(row=>row.method==='thread/resume').length!==1||preexisting?.params?.threadId!==binding.threadId||
       binding.sessionId!==original.correctnessSession)return null;
    const resumed=JSON.parse((await read(primary,'binding.json')).toString());
    if(!Number.isSafeInteger(resumed.nativeResumeReplyId)||resumed.sessionId!==original.correctnessSession||
       resumed.turnIds.length||resumed.inputManifestSha256!==hash(bytes))return null;
    await verifyCapturedImplementationResume(primary,resumed,sent,await read(primary,'stdout.ndjson'));
    const recovered=await peerCapture(peer,request,1,false,false,original);
    const first=recovered.turns[0];
    if(recovered.sessionId!==original.peerSession||recovered.turns.length!==1||
       first?.input!==reviewWireInput(request,'minimality',envelope(request,null))||!first.final.trim())return null;
    try{parse(first.final,request.material);return null;}
    catch(error){if(!(error instanceof SyntaxError))throw error;}
    const assertCurrent=()=>{original.assertCurrent();assertReviewCaptureFiles(directory,files);};
    assertCurrent();
    return {...original,reason:'peer_format',sha256:hash(canonical([original.sha256,files])),assertCurrent};
  }catch{return null;}
}

async function verifyInterruptedPeerReadback(request:ReviewRequest,
    original:NonNullable<Awaited<ReturnType<typeof endedPeerInitial>>>,start=false){
  const completedCommand=original.reason==='peer_interrupted_after_command';
  const directory=join(original.root,completedCommand?'original-session-peer-interrupted-after-command-readback':'original-session-peer-interrupted-readback');
  const peer=original.peerCaptureDirectory??join(original.root,'minimality'),workspace=await requireNativeReviewCheckout(original.root,request,'minimality');
  const [initialize,launch,raw]=await Promise.all([read(peer,'stdin.ndjson'),read(peer,'launch.json'),read(peer,'stdout.ndjson')]);
  const first=rows(initialize)[0],initial=JSON.parse(launch.toString());
  const captured=rows(raw);
  const offered=captured.findLast(row=>row.method==='session/request_permission');
  const permission=agyCommandPermission(offered,original.peerSession);
  if(!original.interruptedWire||!permission||initial.cwd!==workspace||initial.command!==request.peer.executable||
     !capturedExternalExecutable(initial.executableSelection,initial.command))
    throw new Error('project_issue_review_original_unknown');
  const params={sessionId:original.peerSession,cwd:workspace,mcpServers:[]};
  if(start&&!await exists(directory)){
    original.assertCurrent();
    await privateDirectory(directory,true);
    const rpc=new LiveProcess(directory,initial.command,initial.args,workspace,process.env,undefined,initial.executableSelection,'acp');
    rpc.useFormalReviewOutput();
    try{
      await rpc.request('initialize',first.params,12000);
      await rpc.request('session/load',params,30000);
      await rpc.request('session/close',{sessionId:original.peerSession},12000);
    }finally{await rpc.close();}
  }
  const names=['stdin.ndjson','stdout.ndjson','stderr.txt','launch.json','process.json','exit.json','capture-status.json'];
  const originals=await Promise.all(names.map(name=>read(directory,name)));
  await checkCapture(directory);
  const [sentRaw,replies,,boot,processMeta,exit]=originals;
  const started=JSON.parse(boot!.toString()),ended=JSON.parse(exit!.toString());
  const sent=rows(sentRaw!),received=rows(replies!),responses=received.filter(row=>!row.method);
  const updates=received.filter(row=>row.method==='session/update');
  const replayTools=updates.filter(row=>row.params.update.sessionUpdate==='tool_call').map(row=>row.params.update);
  const requestFrames=[['initialize',first.params],['session/load',params],['session/close',{sessionId:original.peerSession}]]
    .map(([method,params],index)=>({jsonrpc:'2.0',id:index+1,method,params}));
  const replayed=updates.filter(row=>row.params.update.sessionUpdate==='user_message_chunk')
    .map(row=>row.params.update.content?.text??'').join('');
  const knownTools=new Set(captured.filter(row=>row.params?.update?.sessionUpdate==='tool_call')
    .map(row=>row.params.update.toolCallId));
  const finalTools=peerToolStatuses(captured);
  const processEnded=ended.code===0&&ended.signal===null||ended.code===null&&['SIGTERM','SIGKILL'].includes(ended.signal);
  if(canonical(sent)!==canonical(requestFrames)||started.cwd!==workspace||started.command!==initial.command||
     canonical(started.args)!==canonical(initial.args)||canonical(started.executableSelection)!==canonical(initial.executableSelection)||
     !reviewGroupEnded(JSON.parse(processMeta!.toString()).pid)||!processEnded||
     received.length!==updates.length+responses.length||responses.length!==3||
     responses.some((row,index)=>row.id!==index+1||row.error)||responses[0].result?.agentInfo?.name!=='Antigravity ACP Server'||
     responses[1].result?.sessionId!==original.peerSession||canonical(responses[2].result)!=='{}'||
     updates.some(row=>Object.hasOwn(row,'id')||row.params.sessionId!==original.peerSession||
       row.params.update.sessionUpdate==='agent_message_chunk')||replayed!==original.interruptedWire||
     replayTools.some(tool=>!knownTools.has(tool.toolCallId)||!['completed','failed'].includes(tool.status))||
     completedCommand&&(finalTools.size!==knownTools.size||replayTools.length!==knownTools.size||new Set(replayTools.map(tool=>tool.toolCallId)).size!==knownTools.size||
       replayTools.some(tool=>finalTools.get(tool.toolCallId)!==tool.status))||
     !replayTools.some(tool=>tool.toolCallId===permission.toolCallId&&tool.status===(completedCommand?'completed':'failed')&&
       canonical(tool.rawInput)===canonical(offered.params.toolCall.rawInput)))
    throw new Error('project_issue_review_original_unknown');
  const files=names.map((name,index):[string,string]=>[name,hash(originals[index]!)]);
  const assertCurrent=()=>{original.assertCurrent();assertReviewCaptureFiles(directory,files);};
  assertCurrent();
  return {...original,sha256:hash(canonical([original.sha256,files])),assertCurrent};
}
async function endedUnsupportedReviewRead(request:ReviewRequest,original:EndedDeclinedPeerReview):Promise<EndedDeclinedPeerReview|null>{
  const directory=originalReviewResume(original.root),peer=join(directory,'minimality'),correctness=join(directory,'correctness');
  try{
    const rawRequest=await read(directory,'request.json'),fixed=canonical(request),reason='native_platform_input_or_approval_required';
    if(rawRequest.toString()!==fixed||(await read(directory,'previous.json')).toString()!==resumeLink(original))return null;
    const controller=JSON.parse((await read(directory,'review-controller.json')).toString());
    if(!Number.isSafeInteger(controller.pid)||canonical(controller)!==canonical({requestSha256:hash(rawRequest),pid:controller.pid})||
       (await read(directory,'review-controller-ended.json')).toString()!==canonical(controller))return null;
    const required=['previous.json','review-controller.json','review-controller-ended.json','review-diagnostic.json',
      'correctness-launch-intent.json','minimality-launch-intent.json','correctness/implementation-resume.json'];
    const files=issueReviewOriginalFiles(directory,request,required);
    await checkCapture(correctness);
    for(const seat of [peer,correctness]){
      const process=JSON.parse((await read(seat,'process.json')).toString()),exit=JSON.parse((await read(seat,'exit.json')).toString());
      if(process.status!=='spawn_attempted'||!reviewGroupEnded(process.pid)||exit.code!==0||exit.signal!==null)return null;
    }
    const primary=rows(await read(correctness,'stdin.ndjson'));
    if(primary.some(row=>row.method==='turn/start'||row.method==='thread/start')||primary.filter(row=>row.method==='thread/resume').length!==1)return null;
    const rawIn=await read(peer,'stdin.ndjson'),rawOut=await read(peer,'stdout.ndjson'),stderr=await read(peer,'stderr.txt');
    const status=JSON.parse((await read(peer,'capture-status.json')).toString()),failure=JSON.parse((await read(peer,'capture-failure.json')).toString());
    if(status.status!=='failed'||status.failure!==reason||canonical(failure)!==canonical({reason})||
       canonical(status.files)!==canonical({'stdin.ndjson':hash(rawIn),'stdout.ndjson':hash(rawOut),'stderr.txt':hash(stderr)}))return null;
    const sent=rows(rawIn),received=rows(rawOut),boundary=rows(await read(peer,'prompt-boundaries.ndjson'));
    const open=sent[1],prompt=sent.at(-1),marker=boundary[0],offer=received.at(-1),permission=agyCommandPermission(offer,original.peerSession);
    const workspace=nativeCheckout(original.root,'minimality'),attachment=join(peer,peerInputName(1));
    const input=await read(peer,peerInputName(1));
    if(input.toString()!==envelope(request,null)||sent[0]?.method!=='initialize'||open?.method!=='session/resume'||
       canonical(open.params)!==canonical({sessionId:original.peerSession,cwd:workspace,mcpServers:[]})||
       sent.slice(2,-1).some(row=>row.method!=='session/set_config_option')||sent.some(row=>!row.method)||
       prompt?.method!=='session/prompt'||canonical(prompt.params)!==canonical({sessionId:original.peerSession,
         prompt:[{type:'text',text:agyReviewWireInput(request,peer,1,input.toString(),'declined_command')} ]})||
       boundary.length!==1||marker.requestId!==prompt.id||marker.requestSha256!==hash(JSON.stringify(prompt)+'\n')||
       hash(rawOut.subarray(0,marker.stdoutBytes))!==marker.stdoutSha256||hash(rawIn.subarray(0,marker.stdinBytes))!==marker.stdinSha256||
       permission?.path!==attachment||received.slice(marker.stdoutEvents,-1).some(row=>row.id!==undefined&&!row.method||
         row.params?.update?.toolCallId&&row.params.update.toolCallId!==permission.toolCallId))return null;
    await requireNativeReviewCheckout(original.root,request,'minimality');
    await requireNativeReviewCheckout(original.root,request,'correctness');
    const assertCurrent=()=>{original.assertCurrent();assertReviewCaptureFiles(directory,files);};
    assertCurrent();
    return {...original,reason:'read_permission',sha256:hash(canonical([original.sha256,files])),assertCurrent};
  }catch{return null;}
}
async function endedInitialAndPrimaryExchange(request:ReviewRequest,resume:EndedDeclinedPeerReview){
  const directory=originalReviewResume(resume.root,resume.reason),correctness=join(directory,'correctness');
  try{
    if(resume.reason!=='read_permission'||(await read(directory,'previous.json')).toString()!==resumeLink(resume))return null;
    const files=issueReviewOriginalFiles(directory,request,[
      'previous.json','correctness/implementation-resume.json','correctness/native-boundary-failure.json',
      'review-controller.json','review-controller-ended.json','correctness-launch-intent.json','minimality-launch-intent.json'
    ]);
    const controller=JSON.parse((await read(directory,'review-controller.json')).toString());
    if(!Number.isSafeInteger(controller.pid)||canonical(controller)!==canonical({requestSha256:hash(canonical(request)),pid:controller.pid})||
       (await read(directory,'review-controller-ended.json')).toString()!==canonical(controller))return null;
    const [gpt,agy]=await Promise.all([readRepairSession(correctness,false,true),
      peerCapture(join(directory,'minimality'),request,1,false,false,resume)]);
    const material=request.material,candidate=subject(material),inputs=JSON.parse((await read(correctness,'inputs.json')).toString());
    const workspace=await requireNativeReviewCheckout(resume.root,request,'correctness');
    if(gpt.binding.run!==resume.root||gpt.binding.workspace!==workspace||gpt.binding.role!=='reviewer'||
       gpt.binding.sessionId!==resume.correctnessSession||gpt.binding.inputManifestSha256!==hash(canonical(request))||
       canonical(gpt.binding.candidate)!==canonical(candidate)||gpt.turns.length!==1||!gpt.turns[0]?.final||
       agy.sessionId!==resume.peerSession||agy.turns.length!==1||
       agy.turns[0]?.input!==reviewWireInput(request,'minimality',envelope(request,null)))return null;
    const peerInitial=parse(agy.turns[0].final,material);
    if(canonical(inputs)!==canonical([{input:reviewWireInput(request,'correctness',envelope(request,peerInitial)),
       subjectCandidate:candidate,schema:formalReviewSchema}]))return null;
    const primaryExchange=parse(gpt.turns[0].final.text,material);
    const assertCurrent=()=>{resume.assertCurrent();assertReviewCaptureFiles(directory,files);};
    assertCurrent();
    return {...resume,reason:'peer_exchange' as const,sha256:hash(canonical([resume.sha256,files])),assertCurrent,peerInitial,primaryExchange};
  }catch{return null;}
}
type PeerExchangeContinuation=EndedDeclinedPeerReview&{
  reason:'peer_exchange'|'peer_exchange_interrupted';peerInitial:FormalReview;primaryExchange:FormalReview
};
async function endedInterruptedExchange(original:NonNullable<Awaited<ReturnType<typeof reviewAttempt>>>,request:ReviewRequest,
    retained?:EndedDeclinedPeerReview){
  if(request.peer.tool!=='agy'||!request.agyLocalEvidence||!request.nativeReview||request.material.integration||request.material.orderedComposition)
    return null;
  try{
    const directory=original.path,root=retained?.root??directory,primary=join(directory,'correctness'),peer=join(directory,'minimality');
    if(retained&&(retained.reason!=='peer_unsent'||original.request.toString()!==canonical(request)||
       (await read(directory,'previous.json')).toString()!==resumeLink(retained)))return null;
    const sealed=original.sealReturnedFiles(issueReviewOriginalFiles(directory,request,[
      'review-controller.json','review-controller-ended.json','review-diagnostic.json','correctness-launch-intent.json','minimality-launch-intent.json',
      ...(retained?['previous.json','correctness/implementation-resume.json','correctness/native-boundary-failure.json']:[])
    ]));
    const controller=JSON.parse((await read(directory,'review-controller.json')).toString()),requestSha256=hash(original.request);
    const diagnostic=(await read(directory,'review-diagnostic.json')).toString();
    const rpcTimeout=diagnostic===canonical({requestSha256,reason:'executor_rpc_timeout'});
    if(!Number.isSafeInteger(controller.pid)||canonical(controller)!==canonical({requestSha256,pid:controller.pid})||
       (await read(directory,'review-controller-ended.json')).toString()!==canonical(controller)||
       !rpcTimeout&&(retained||diagnostic!==canonical({requestSha256,reason:'project_supplement_original_target_changed'})))return null;
    for(const seat of ['correctness','minimality'])
      if((await read(directory,seat+'-launch-intent.json')).toString()!==canonical({requestSha256,seat}))return null;
    if(retained)original.assertReturnedEnded(true);
    const workspace=await requireClosedNativeReview(root,request,'correctness');
    const [gpt,agy]=await Promise.all([readRepairSession(primary),peerCapture(peer,request,2,false,false,retained,'exchange')]);
    const material=request.material,candidate=subject(material),before=envelope(request,null);
    const inputs=JSON.parse((await read(primary,'inputs.json')).toString());
    if(gpt.binding.run!==root||gpt.binding.workspace!==workspace||gpt.binding.role!=='reviewer'||
       gpt.binding.inputManifestSha256!==requestSha256||gpt.binding.sessionId===agy.sessionId||
       gpt.binding.sourceKind!==request.executionKind||retained&&gpt.binding.sessionId!==retained.correctnessSession||
       canonical(gpt.binding.candidate)!==canonical(candidate)||gpt.turns.length!==(retained?1:2)||!gpt.turns.every(turn=>turn.final)||
       agy.turns.length!==2||!agy.turns[1]?.interruptedWire||
       agy.turns[0]?.input!==reviewWireInput(request,'minimality',before))return null;
    const correctness=retained?.correctness??parse(gpt.turns[0]!.final!.text,material);
    const primaryExchange=parse(gpt.turns.at(-1)!.final!.text,material);
    const peerInitial=parse(agy.turns[0].final,material);
    if(agy.turns[1].input!==reviewWireInput(request,'minimality',envelope(request,correctness))||
       canonical(inputs)!==canonical([...(retained?[]:[before]),envelope(request,peerInitial)].map(input=>({
         input:reviewWireInput(request,'correctness',input),subjectCandidate:candidate,schema:formalReviewSchema}))))return null;
    const assertCurrent=()=>{retained?.assertCurrent();sealed.assertCurrent();};
    assertCurrent();
    return {root,correctness,correctnessSession:gpt.binding.sessionId,peerSession:agy.sessionId,
      reason:'peer_exchange_interrupted' as const,sha256:hash(canonical(retained?[retained.sha256,sealed.files]:sealed.files)),assertCurrent,
      peerCaptureDirectory:retained?peer:undefined,rpcTimeout,
      peerInitial,primaryExchange,initialText:agy.turns[0].final,partialText:agy.turns[1].partial!};
  }catch{return null;}
}
async function verifyInterruptedExchangeReadback(request:ReviewRequest,
    original:NonNullable<Awaited<ReturnType<typeof endedInterruptedExchange>>>,start=false):Promise<PeerExchangeContinuation>{
  const directory=join(original.root,'original-session-interrupted-exchange-readback');
  const peer=original.peerCaptureDirectory??join(original.root,'minimality'),workspace=await requireNativeReviewCheckout(original.root,request,'minimality');
  const originalRequests=rows(await read(peer,'stdin.ndjson'));
  const prompts=originalRequests.filter(row=>row.method==='session/prompt').map(row=>row.params.prompt[0].text);
  const launch=JSON.parse((await read(peer,'launch.json')).toString());
  const sessionId=original.peerSession;
  const methods=[['initialize',originalRequests[0].params],['session/load',{sessionId,cwd:workspace,mcpServers:[]}],
    ['session/close',{sessionId}]] as const;
  if(launch.cwd!==workspace||launch.command!==request.peer.executable||canonical(launch.args)!=='["acp"]'||
     !capturedExternalExecutable(launch.executableSelection,launch.command))throw new Error('project_issue_review_original_unknown');
  if(start&&!await exists(directory)){
    original.assertCurrent();
    await privateDirectory(directory,true);
    const rpc=new LiveProcess(directory,launch.command,launch.args,workspace,process.env,undefined,launch.executableSelection,'acp');
    rpc.useFormalReviewOutput();
    try{for(const [method,params] of methods)await rpc.request(method,params,30000);}
    finally{await rpc.close();}
  }
  await checkCapture(directory);
  const names=['stdin.ndjson','stdout.ndjson','stderr.txt','launch.json','process.json','exit.json','capture-status.json'];
  const raws=await Promise.all(names.map(name=>read(directory,name))),[sentRaw,receivedRaw,,boot,processMeta,exit]=raws;
  const sent=rows(sentRaw!),received=rows(receivedRaw!),started=JSON.parse(boot!.toString()),ended=JSON.parse(exit!.toString());
  const replies=received.filter(row=>!row.method),updates=received.filter(row=>row.method==='session/update');
  if(canonical(sent)!==canonical(methods.map(([method,params],index)=>({jsonrpc:'2.0',id:index+1,method,params})))||
     started.cwd!==workspace||started.command!==launch.command||canonical(started.executableSelection)!==canonical(launch.executableSelection)||
     canonical(started.args)!==canonical(launch.args)||!reviewGroupEnded(JSON.parse(processMeta!.toString()).pid)||
     !(ended.code===0&&ended.signal===null||ended.code===null&&['SIGTERM','SIGKILL'].includes(ended.signal))||
     received.length!==updates.length+replies.length||replies.length!==3||replies.some((row,index)=>row.id!==index+1||row.error)||
     replies[0].result?.agentInfo?.name!=='Antigravity ACP Server'||!replies[0].result?.agentCapabilities?.loadSession||
     replies[1].result?.sessionId!==sessionId||canonical(replies[2].result)!=='{}')throw new Error('project_issue_review_original_unknown');
  const turns:Array<{user:string;answer:string}>=[];
  for(const row of updates){
    if(Object.hasOwn(row,'id')||row.params?.sessionId!==sessionId)throw new Error('project_issue_review_original_unknown');
    const update=row.params.update,current=turns.at(-1);
    if(update.sessionUpdate==='user_message_chunk'){
      if(current&&!current.answer)current.user+=update.content?.text??'';
      else turns.push({user:update.content?.text??'',answer:''});
    }
    if(update.sessionUpdate==='agent_message_chunk'&&current)current.answer+=update.content?.text??'';
  }
  if(canonical(turns)!==canonical([
    {user:prompts[0],answer:original.initialText},{user:prompts[1],answer:original.partialText}
  ]))throw new Error('project_issue_review_original_unknown');
  if(original.rpcTimeout){
    const sentTools=peerToolStatuses(rows(await read(peer,'stdout.ndjson')));
    const loadedTools=peerToolStatuses(updates);
    if(loadedTools.size!==sentTools.size||[...sentTools].some(([id,status])=>
      !['completed','failed'].includes(status)||loadedTools.get(id)!==status))
      throw new Error('project_issue_review_original_unknown');
  }
  const files=names.map((name,index):[string,string]=>[name,hash(raws[index]!)]);
  const assertCurrent=()=>{original.assertCurrent();assertReviewCaptureFiles(directory,files);};
  assertCurrent();
  return {...original,sha256:hash(canonical([original.sha256,files])),assertCurrent};
}
async function proveUnsentPeerReattachment(directory:string,request:ReviewRequest,resume:EndedDeclinedPeerReview,
    attempt:NonNullable<Awaited<ReturnType<typeof reviewAttempt>>>){
  const primary=join(directory,'correctness'),peer=join(directory,'minimality');
  const files=issueReviewOriginalFiles(directory,request,[
    'previous.json','review-controller.json','review-controller-ended.json','review-diagnostic.json',
    'correctness-launch-intent.json','minimality-launch-intent.json','correctness/implementation-resume.json',
    'correctness/native-boundary-failure.json','correctness/turn-1-intent.json','correctness/turn-1-final.json'
  ]);
  attempt.assertReturnedEnded();
  const [observedPrimary,observedPeer]=await Promise.all([
    checkCapture(primary).then(async()=>{
      const sent=rows(await read(primary,'stdin.ndjson')),received=rows(await read(primary,'stdout.ndjson'));
      const start=sent.filter(row=>row.method==='thread/resume');
      const reply=received.filter(row=>!row.method&&row.id===start[0]?.id);
      const binding=JSON.parse((await read(primary,'binding.json')).toString());
      const original=JSON.parse((await read(join(resume.root,'correctness'),'binding.json')).toString());
      const workspace=await requireNativeReviewCheckout(resume.root,request,'correctness');
      const allowed=['initialize','initialized','account/read','config/read','account/rateLimits/read','model/list','thread/read','thread/resume'];
      return start.length===1&&reply.length===1&&!reply[0].error&&sent.every(row=>allowed.includes(row.method))&&
        !received.some(row=>/^(?:turn|item)\//.test(row.method??'')||row.method&&Object.hasOwn(row,'id'))&&
        canonical(start[0].params)===canonical({threadId:original.threadId,cwd:workspace,excludeTurns:true})&&
        reply[0].result?.thread?.id===original.threadId&&reply[0].result?.thread?.sessionId===resume.correctnessSession&&
        binding.threadId===original.threadId&&binding.sessionId===resume.correctnessSession&&binding.workspace===workspace&&
        binding.run===resume.root&&binding.inputManifestSha256===hash(attempt.request)&&binding.role==='reviewer'&&
        canonical(binding.candidate)===canonical(subject(request.material))&&canonical(binding.turnIds)==='[]'&&
        files.every(([name,digest])=>digest===null||!['correctness/inputs.json','correctness/completed.json',
          'correctness/turn-1-intent.json','correctness/turn-1-final.json','correctness/native-boundary-failure.json'].includes(name));
    }),
    peerCapture(peer,request,0,false,false,resume).then(async result=>{
      const sent=rows(await read(peer,'stdin.ndjson')),received=rows(await read(peer,'stdout.ndjson'));
      const allowed=['initialize','session/resume','session/set_config_option','session/close'];
      return !result.turns.length&&result.sessionId===resume.peerSession&&sent.every(row=>allowed.includes(row.method))&&
        !received.some(row=>row.method&&Object.hasOwn(row,'id')||
          ['user_message_chunk','agent_message_chunk','agent_thought_chunk','tool_call','tool_call_update'].includes(row.params?.update?.sessionUpdate));
    })
  ]);
  if(!observedPrimary||!observedPeer)throw new Error('project_issue_review_original_unknown');
  const assertCurrent=()=>{attempt.assertReturnedEnded();assertReviewCaptureFiles(directory,files);};
  assertCurrent();
  return {sha256:hash(canonical(files)),assertCurrent};
}
async function proveUnsentReviewerPreflight(directory:string,request:ReviewRequest,resume:EndedDeclinedPeerReview,
    attempt:NonNullable<Awaited<ReturnType<typeof reviewAttempt>>>,writerConflict:boolean){
  const files=issueReviewOriginalFiles(directory,request,[
    'previous.json','review-controller.json','review-controller-ended.json','review-diagnostic.json','correctness-launch-intent.json','minimality-launch-intent.json'
  ]);
  const controller=JSON.parse((await read(directory,'review-controller.json')).toString()),requestSha256=hash(attempt.request);
  const binding=JSON.parse((await read(join(resume.root,'correctness'),'binding.json')).toString());
  const workspace=await requireNativeReviewCheckout(resume.root,request,'correctness');
  const primary=join(directory,'correctness'),sent=rows(await read(primary,'stdin.ndjson'));
  const allowed=['initialize','initialized','account/read','config/read','account/rateLimits/read','model/list','thread/read','thread/resume'];
  const last=sent.at(-1);
  if(!Number.isSafeInteger(controller.pid)||controller.pid<2||canonical(controller)!==canonical({requestSha256,pid:controller.pid})||
     (await read(directory,'review-controller-ended.json')).toString()!==canonical(controller)||
     (await read(directory,'correctness-launch-intent.json')).toString()!==canonical({requestSha256,seat:'correctness'})||
     await exists(join(directory,'minimality-launch-intent.json'))||await exists(join(directory,'minimality'))||
     binding.sessionId!==resume.correctnessSession||!sent.every(row=>allowed.includes(row.method)))
    throw new Error('project_issue_review_original_unknown');
  if(writerConflict){
    if(!await originalReviewWriterConflict(directory)||
       canonical(last?.params)!==canonical({threadId:binding.threadId,cwd:workspace,excludeTurns:true}))
      throw new Error('project_issue_review_original_unknown');
  }else{
    await checkCapture(primary);
    const replies=rows(await read(primary,'stdout.ndjson')),terminal=replies.at(-1);
    const process=JSON.parse((await read(primary,'process.json')).toString()),exit=JSON.parse((await read(primary,'exit.json')).toString());
    const launch=JSON.parse((await read(primary,'launch.json')).toString());
    if(last?.method!=='account/rateLimits/read'||canonical(last.params)!=='{}'||sent.some(row=>row.method==='thread/resume')||
       terminal?.method||terminal?.id!==last.id||terminal.error?.code!==-32603||
       terminal.error?.message!=='failed to fetch codex rate limits: error sending request for url (https://chatgpt.com/backend-api/wham/usage)'||
       process.status!=='spawn_attempted'||!reviewGroupEnded(process.pid)||exit.code!==0||exit.signal!==null||launch.cwd!==workspace)
      throw new Error('project_issue_review_original_unknown');
  }
  const assertCurrent=()=>{attempt.assertHistory();assertReviewCaptureFiles(directory,files);};
  assertCurrent();
  return {sha256:hash(canonical(files)),assertCurrent};
}
async function linkedReviewResumeAttempt<T extends EndedDeclinedPeerReview>(original:T,request:ReviewRequest){
  const base=originalReviewResume(original.root,original.reason);
  let resume=original,preflightRechecked=false;
  for(let number=1;;number++){
    const directory=number===1?base:base+'-retry-'+number;
    if(!await exists(directory))return {directory,resume,recorded:false,preflightRechecked};
    try{
      const attempt=await reviewAttempt(directory);
      const originals=issueReviewOriginalFiles(directory,request,['previous.json','review-diagnostic.json']);
      const ended=JSON.parse((await read(directory,'review-diagnostic.json')).toString());
      const initial=interruptedPeerInitial(original.reason);
      const preflightFailed=(initial||original.reason==='peer_unsent')&&!preflightRechecked&&ended.reason==='executor_rpc_error';
      if(!attempt||attempt.path!==directory||attempt.request.toString()!==canonical(request)||
         (await read(directory,'previous.json')).toString()!==resumeLink(resume)||
         canonical(ended)!==canonical({requestSha256:hash(attempt.request),reason:preflightFailed?'executor_rpc_error':'github_connection_unavailable'}))
        return {directory,resume,recorded:true,preflightRechecked};
      const proof=preflightFailed?await proveUnsentReviewerPreflight(directory,request,resume,attempt,initial):
        initial?await proveUnsentPeerReattachment(directory,request,resume,attempt):
        attempt.proveUnstarted();
      const previous=resume;
      const assertCurrent=()=>{previous.assertCurrent();proof.assertCurrent();assertReviewCaptureFiles(directory,originals);};
      assertCurrent();
      resume={...previous,sha256:hash(canonical([previous.sha256,proof.sha256,originals])),assertCurrent};
      if(preflightFailed)preflightRechecked=true;
    }catch{return {directory,resume,recorded:true,preflightRechecked};}
  }
}
async function readContinuedPeerExchange(directory:string,request:ReviewRequest,resume:PeerExchangeContinuation,
  bindApproval?: (approval:IssueReviewApproval)=>void,includeReworkFindings=false){
  const original=await read(directory,'request.json'),controller=JSON.parse((await read(directory,'review-controller.json')).toString());
  if(original.toString()!==canonical(request)||(await read(directory,'previous.json')).toString()!==resumeLink(resume)||
     !Number.isSafeInteger(controller.pid)||canonical(controller)!==canonical({requestSha256:hash(original),pid:controller.pid})||
     (await read(directory,'review-controller-ended.json')).toString()!==canonical(controller))
    throw new Error('project_issue_review_binding_changed');
  const files=issueReviewOriginalFiles(directory,request,['previous.json','review-controller.json','review-controller-ended.json','minimality-launch-intent.json']);
  const peer=await peerCapture(join(directory,'minimality'),request,1,true,false,resume);
  const material=request.material;
  if(peer.sessionId!==resume.peerSession||peer.turns.length!==1||
     peer.turns[0]?.input!==reviewWireInput(request,'minimality',envelope(request,resume.correctness)))
    throw new Error('project_issue_review_exchange_changed');
  const assertCurrent=()=>{resume.assertCurrent();assertReviewCaptureFiles(directory,files);};
  assertCurrent();
  const refusal=peer.turns[0].refusal;
  if(refusal)return {state:'refused' as const,issueBodySha256:material.issue.bodySha256,reason:'native_model_refused' as const,
    refusal:{company:'Google' as const,model:request.peer.model,message:refusal.message,inputSha256:refusal.inputSha256}};
  const second=parse(peer.turns[0].final,material),first=resume.primaryExchange;
  const unresolvedFindings=unresolvedReviewFindings(request,
    {correctness:[resume.correctness],minimality:[resume.peerInitial]},material,first,second);
  const passed=first.verdict==='PASS'&&second.verdict==='PASS',approved=passed&&!unresolvedFindings.length;
  if(approved)bindApproval?.({sha256:hash(canonical([resume.sha256,files])),assertCurrent});
  return {state:'returned' as const,issueBodySha256:material.issue.bodySha256,workflowRevision:request.correctness.revision,
    approved,executionKind:request.executionKind,
    ...(unresolvedFindings.length&&(passed||includeReworkFindings||material.orderedComposition?.priorBlockers?.length)?{unresolvedFindings}:{}),
    ...(unresolvedFindings.length&&passed?{recordedApproved:true as const,reason:'project_review_unresolved_original_findings' as const}:{}),
    correctness:{sessionId:resume.correctnessSession,initial:resume.correctness,exchanged:first},
    minimality:{sessionId:resume.peerSession,initial:resume.peerInitial,exchanged:second,company:'Google' as const,model:request.peer.model}};
}
async function readInterruptedExchangeContinuation(request:ReviewRequest,
  original:NonNullable<Awaited<ReturnType<typeof endedInterruptedExchange>>>,bindApproval?: (approval:IssueReviewApproval)=>void,
  includeReworkFindings=false){
  const issueBodySha256=request.material.issue.bodySha256;
  const ready={state:'ready_to_retry' as const,issueBodySha256,reason:'project_issue_review_interrupted_exchange_readback_available'};
  if(!await exists(originalReviewResume(original.root,original.reason)))return ready;
  const resumed=await verifyInterruptedExchangeReadback(request,original);
  const attempt=await linkedReviewResumeAttempt(resumed,request);
  if(!attempt.recorded)return ready;
  return readContinuedPeerExchange(attempt.directory,request,attempt.resume,bindApproval,includeReworkFindings)
    .catch(()=>pendingReviewDiagnostic(attempt.directory,issueBodySha256));
}
function isAttachmentCorrection(request:ReviewRequest,corrected:ReviewRequest){
  const {nativeReview,...fixed}=corrected;
  const {nativeReview:original,...previous}=request;
  return nativeReview?.objects===original?.objects&&canonical(fixed)===canonical({...previous,agyLocalEvidence:true});
}

type ProjectIssueReviewRead=(Extract<Awaited<ReturnType<typeof readReviewAttempt>>,{state:'returned'}>&{originalInputTruncation?:true})|
  Exclude<Awaited<ReturnType<typeof readReviewAttempt>>,{state:'returned'}>|
  {state:'ready_to_retry';issueBodySha256:string;reason?:string}|
  {state:'refused';issueBodySha256:string;reason:'native_model_refused'|'native_model_cyber_policy_refused';
    refusal:{company:'Google'|'OpenAI';model:string;message:string;inputSha256:string}};
// The first review may have ended before its peer received anything.
// A refusal on a later connection belongs to that exact linked attempt.
async function resumedReviewRefusal(directory:string,material:ReviewMaterial,resume:ReviewResume,reason:string){
  try{
    const attempt=await reviewAttempt(directory);
    if(!attempt||attempt.path!==directory||!attempt.request.equals(await read(resume.root,'request.json'))||
       (await read(directory,'previous.json')).toString()!==resumeLink(resume))return null;
    const request=JSON.parse(attempt.request.toString()) as ReviewRequest;
    if(!request.nativeReview||!request.agyLocalEvidence||request.peer.tool!=='agy'||material.integration||
       canonical(request.material)!==canonical(material))return null;
    attempt.assertReturnedEnded();
    const files=issueReviewOriginalFiles(directory,request,['previous.json','review-diagnostic.json',
      'correctness/implementation-resume.json','correctness/native-cyber-refusal.json','correctness/native-boundary-failure.json']);
    const primary=join(directory,'correctness'),wire=rows(await read(primary,'stdin.ndjson'));
    const binding=JSON.parse((await read(primary,'binding.json')).toString());
    if(!Number.isSafeInteger(binding.nativeResumeReplyId)||binding.role!=='reviewer'||binding.run!==resume.root||
       binding.sessionId!==resume.correctnessSession||binding.inputManifestSha256!==hash(attempt.request)||
       binding.sourceKind!==request.executionKind||canonical(binding.candidate)!==canonical(subject(material))||
       binding.workspace!==await requireNativeReviewCheckout(resume.root,request,'correctness'))return null;
    await checkCapture(primary);
    await verifyCapturedImplementationResume(primary,binding,wire,await read(primary,'stdout.ndjson'));
    const codex=reason==='native_model_cyber_policy_refused';
    const peer=await peerCapture(join(directory,'minimality'),request,codex?0:1,true,false,resume);
    const initial=envelope(request,null),primaryInputs=wire.filter(m=>m.method==='turn/start');
    const first=peer.turns[0],last=peer.turns.at(-1);
    if(peer.sessionId!==resume.peerSession||first&&first.input!==reviewWireInput(request,'minimality',initial))return null;
    const expected:string[]=[];
    if(resume.reason==='primary_interrupted')expected.push(primaryReviewContinuation(initial));
    if(codex&&first||!codex&&peer.turns.length===2){
      if(!first||first.refusal)return null;
      expected.push(envelope(request,parse(first.final,material)));
    }
    if(primaryInputs.length!==expected.length||primaryInputs.some((m,i)=>m.params.threadId!==binding.threadId||
       canonical(m.params.input)!==canonical([{type:'text',text:reviewWireInput(request,'correctness',expected[i]!)}])||
       canonical(m.params.outputSchema)!==canonical(formalReviewSchema)))return null;
    const finish=()=>{
      attempt.assertReturnedEnded();resume.assertCurrent();assertReviewCaptureFiles(directory,files);
    };
    if(codex){
      if(peer.turns.length>1||!expected.length)return null;
      const {refusal}=await refusedPrimary(primary,request,resume.root);
      finish();
      return {company:'OpenAI' as const,model:refusal.model,message:refusal.message,inputSha256:refusal.inputSha256};
    }
    if(!last?.refusal||peer.turns.filter(t=>t.refusal).length!==1||!expected.length&&binding.turnIds.length)return null;
    const completed=expected.length?await readRepairSession(primary):null;
    if(peer.turns.length===2){
      const original=resume.correctness??parse(completed!.turns[0]!.final!.text,material);
      if(last.input!==reviewWireInput(request,'minimality',envelope(request,original)))return null;
    }
    finish();
    return {company:'Google' as const,model:request.peer.model,message:last.refusal.message,inputSha256:last.refusal.inputSha256};
  }catch{return null;}
}
async function readIssueReviewRefusal(original:NonNullable<Awaited<ReturnType<typeof reviewAttempt>>>,request:ReviewRequest,reason:string){
  try{
    original.assertReturnedEnded();
    if(reason==='native_model_cyber_policy_refused'){
      const refusal=await readCodexCyberRefusal(join(original.path,'correctness'),{
        operation:original.path,H:request.material.head,subscription:true});
      return {company:'OpenAI' as const,model:refusal.model,message:refusal.message,inputSha256:refusal.inputSha256};
    }
    if(request.peer.tool!=='agy')return null;
    const peer=await peerCapture(join(original.path,'minimality'),request,1,true),refusal=peer.turns.at(-1)?.refusal;
    if(!refusal||peer.turns.filter(turn=>turn.refusal).length!==1)return null;
    return {company:'Google' as const,model:request.peer.model,message:refusal.message,inputSha256:refusal.inputSha256};
  }catch{return null;}
}
// This entry cannot bind an approval. A nonterminal result must go through
// the normal live checks before the caller may offer any recovery action.
export async function readRecordedRequirementReview(directory:string,material:ReviewMaterial,includeReworkFindings=false){
  const read=()=>readProjectIssueReview(directory,material,undefined,undefined,includeReworkFindings);
  const result=await readReviewHistory(read);
  return result?.state==='returned'?result:read();
}

export async function readProjectIssueReview(directory:string,material:ReviewMaterial,bindApproval?:(approval:IssueReviewApproval)=>void,expectedKind?:ReviewRequest['executionKind'],includeReworkFindings=false):Promise<ProjectIssueReviewRead>{
  try{
    const original=await reviewAttempt(directory);
    if(!original)return null;
    const result=await readReviewAttempt(original.path,material,bindApproval?approval=>{
      const assertCurrent=()=>{original.assertHistory();approval.assertCurrent();};
      assertCurrent();bindApproval({...approval,assertCurrent});
    }:undefined,expectedKind,includeReworkFindings);
    if(result?.state!=='pending_or_unknown')return result;
    const request=JSON.parse(original.request.toString()) as ReviewRequest;
    if(canonical(request.material)!==canonical(material)||!isProjectReviewPeer(request.peer)||
       !['fixture','native_capture'].includes(request.executionKind)||expectedKind&&request.executionKind!==expectedKind)return result;
    if(result.reason==='executor_wait_timeout'){
      const primary=await endedInterruptedPrimary(original,request);
      if(primary){
        const ready={...result,state:'ready_to_retry' as const,reason:'project_issue_review_primary_timeout_readback_available'};
        if(!await exists(join(primary.root,'primary-timeout-readback')))return ready;
        const resume=await readInterruptedPrimary(primary),directory=originalReviewResume(resume.root,resume.reason);
        if(!await exists(directory))return ready;
        const resumed=await readReviewAttempt(directory,material,bindApproval,expectedKind,includeReworkFindings,resume);
        const next=resumed?.reason==='project_supplement_original_target_changed'?await reviewAttempt(directory):null;
        const preflight=next&&await endedPeerInitial(next,request,'peer_interrupted',resume);
        if(preflight){
          const ready={state:'ready_to_retry' as const,issueBodySha256:material.issue.bodySha256,
            reason:'project_issue_review_peer_interrupted_readback_available'};
          if(!await exists(originalReviewResume(preflight.root,preflight.reason)))return ready;
          const originalPeer=await verifyInterruptedPeerReadback(request,preflight);
          const attempt=await linkedReviewResumeAttempt(originalPeer,request);
          if(!attempt.recorded)return ready;
          return await readReviewAttempt(attempt.directory,material,bindApproval,expectedKind,includeReworkFindings,attempt.resume)??resumed;
        }
        return resumed??result;
      }
    }
    if(result.reason==='native_model_refused'||result.reason==='native_model_cyber_policy_refused'){
      const refusal=await readIssueReviewRefusal(original,request,result.reason);
      if(refusal)return {state:'refused',issueBodySha256:material.issue.bodySha256,reason:result.reason,refusal};
      return result;
    }
    if(result.reason==='github_connection_unavailable'){
      const resume=await endedPeerInitial(original,request,'peer_unsent');
      if(resume){
        const attempt=await linkedReviewResumeAttempt(resume,request);
        if(!attempt.recorded)return {...result,state:'ready_to_retry',reason:attempt.preflightRechecked?
          'project_issue_review_rate_limit_read_retry_available':'project_issue_review_peer_initial_unsent'};
        const first=await readReviewAttempt(attempt.directory,material,bindApproval,expectedKind,includeReworkFindings,attempt.resume);
        if(first?.state==='pending_or_unknown'){
          if(first.reason==='executor_rpc_timeout'){
            const interrupted=await reviewAttempt(attempt.directory);
            const exchange=interrupted&&await endedInterruptedExchange(interrupted,request,attempt.resume);
            if(exchange)return await readInterruptedExchangeContinuation(request,exchange,bindApproval,includeReworkFindings);
          }
          const format=await endedMalformedPeerInitial(request,attempt.resume,attempt.directory);
          if(format){
            const corrected=originalReviewResume(format.root,format.reason);
            if(!await exists(corrected))return {...result,state:'ready_to_retry',reason:'project_issue_review_peer_format_recovery_available'};
            return await readReviewAttempt(corrected,material,bindApproval,expectedKind,includeReworkFindings,format)??first;
          }
        }
        return first??result;
      }
    }
    if(result.reason==='project_issue_review_capture_unknown'){
      const resume=await endedPeerInitial(original,request,'peer_format');
      if(resume){
        const directory=originalReviewResume(resume.root,resume.reason);
        if(!await exists(directory))return {...result,state:'ready_to_retry',reason:'project_issue_review_peer_format_recovery_available'};
        return await readReviewAttempt(directory,material,bindApproval,expectedKind,includeReworkFindings,resume)??result;
      }
    }
    if(result.reason==='project_supplement_original_target_changed'||result.reason==='executor_rpc_timeout'){
      const originalPeer=await endedPeerInitial(original,request,'peer_interrupted',undefined,result.reason==='executor_rpc_timeout');
      if(originalPeer){
        const directory=originalReviewResume(originalPeer.root,originalPeer.reason);
        if(!await exists(directory))return {...result,state:'ready_to_retry',reason:'project_issue_review_peer_interrupted_readback_available'};
        const resume=await verifyInterruptedPeerReadback(request,originalPeer);
        const attempt=await linkedReviewResumeAttempt(resume,request);
        if(!attempt.recorded)return {...result,state:'ready_to_retry',reason:attempt.preflightRechecked?
          'project_issue_review_original_writer_recheck_available':'project_issue_review_peer_interrupted_readback_available'};
        return await readReviewAttempt(attempt.directory,material,bindApproval,expectedKind,includeReworkFindings,attempt.resume)??result;
      }
      const originalExchange=await endedInterruptedExchange(original,request);
      if(originalExchange)return await readInterruptedExchangeContinuation(request,originalExchange,bindApproval,includeReworkFindings);
    }
    if(result.reason==='external_cli_final_missing'){
      const resume=await endedDeclinedPeerReview(original,request);
      if(resume){
        const directory=originalReviewResume(resume.root);
        if(!await exists(directory))return {...result,state:'ready_to_retry',reason:'project_issue_review_original_resume_available'};
        const resumed=await readReviewAttempt(directory,material,bindApproval,expectedKind,includeReworkFindings,resume);
        if(resumed?.state==='pending_or_unknown'&&resumed.reason==='native_platform_input_or_approval_required'){
          const readResume=await endedUnsupportedReviewRead(request,resume);
          if(readResume){
            const readDirectory=originalReviewResume(resume.root,readResume.reason);
            if(!await exists(readDirectory))return {...result,state:'ready_to_retry',reason:'project_issue_review_read_resume_available'};
            const next=await readReviewAttempt(readDirectory,material,bindApproval,expectedKind,includeReworkFindings,readResume);
            if(next?.state==='pending_or_unknown'&&next.reason==='invalid_result_binding'){
              const exchange=await endedInitialAndPrimaryExchange(request,readResume);
              if(exchange){
                const attempt=await linkedReviewResumeAttempt(exchange,request);
                if(!attempt.recorded)return {...result,state:'ready_to_retry',reason:'project_issue_review_peer_exchange_available'};
                return await readContinuedPeerExchange(attempt.directory,request,attempt.resume,bindApproval,includeReworkFindings)
                  .catch(()=>pendingReviewDiagnostic(attempt.directory,material.issue.bodySha256));
              }
            }
            return next??resumed;
          }
        }
        return resumed??result;
      }
    }
    try{original.proveUnstarted();return {...result,state:'ready_to_retry' as const};}
    catch{/* A submitted turn needs separate proof of the known failure. */}
    const failed=await endedInlineAgyReview(original,request);
    if(!failed)return result;
    const corrected=attachmentCorrection(directory),link=canonical({originalCaptureSha256:failed.sha256});
    const pending={...result,state:'ready_to_retry' as const,reason:'project_issue_review_attachment_required'};
    if(!await exists(corrected))return pending;
    if((await read(corrected,'previous.json')).toString()!==link)return result;
    if(!await exists(join(corrected,'request.json')))return pending;
    const correctedRequest=JSON.parse((await read(corrected,'request.json')).toString());
    if(!isAttachmentCorrection(request,correctedRequest))return result;
    const checked=await readProjectIssueReview(corrected,material,bindApproval?approval=>{
      const assertCurrent=()=>{failed.assertCurrent();approval.assertCurrent();};
      assertCurrent();
      bindApproval({sha256:hash(canonical([failed.sha256,approval.sha256])),assertCurrent});
    }:undefined,expectedKind,includeReworkFindings);
    failed.assertCurrent();
    return checked?.state==='returned'?{...checked,originalInputTruncation:true}:checked??result;
  }catch{return {state:'pending_or_unknown' as const,issueBodySha256:material.issue.bodySha256};}
}

/** Recover the first read-only finding for a stopped composition. This
 * intentionally cannot certify an exchange or accept the composition. */
export async function readFirstCompositionReviewTurn(directory:string,expected:Pick<ReviewRequest,'material'|'peer'|'executionKind'|'integrationObjects'>,
  workflowRevision:string,workflowPackageSha256:string){
  const original=await reviewAttempt(directory);
  if(!original||!expected.material.orderedComposition)throw new Error('formal_composition_review_originals_unavailable');
  const request=JSON.parse(original.request.toString()) as ReviewRequest;
  const {material,peer,executionKind,integrationObjects}=request;
  if(canonical({material,peer,executionKind,integrationObjects})!==canonical(expected)||
     [request.correctness,request.minimality].some(part=>part.revision!==workflowRevision||part.packageSha256!==workflowPackageSha256))
    throw new Error('formal_composition_review_original_changed');
  const capture=original.proveFirstReturned(),native=join(original.path,'correctness'),candidate=subject(material);
  const saved=await readRepairSession(native),binding=saved.binding,first=saved.turns[0];
  const sent=rows(await read(native,'stdin.ndjson')),starts=sent.filter(m=>m.method==='thread/start'),turns=sent.filter(m=>m.method==='turn/start');
  const workspace=request.nativeReview?await requireClosedNativeReview(original.path,request,'correctness'):join(native,'workspace');
  const input=reviewWireInput(request,'correctness',envelope(request,null)),report=first?.final&&parse(first.final.text,material);
  if(binding.run!==original.path||binding.workspace!==workspace||binding.role!=='reviewer'||
     binding.inputManifestSha256!==hash(canonical(request))||binding.sourceKind!==executionKind||
     !binding.sessionId||canonical(binding.candidate)!==canonical(candidate)||
     !!binding.formalMaterialPaging!==!!material.integration?.reviewPages||
     starts.length!==1||starts[0].params.cwd!==workspace||
     starts[0].params.baseInstructions!==(request.nativeReview?undefined:request.correctness.system)||turns.length!==1||
     turns[0].params.threadId!==binding.threadId||canonical(turns[0].params.input)!==canonical([{type:'text',text:input}])||
     canonical(turns[0].params.outputSchema)!==canonical(formalReviewSchema)||
     canonical(JSON.parse((await read(native,'inputs.json')).toString()))!==canonical([{input,subjectCandidate:candidate,schema:formalReviewSchema}])||
     !closedReviewCommands(binding,sent,rows(await read(native,'stdout.ndjson')),JSON.parse((await read(native,'reconciled-tools.json')).toString()))||
     saved.turns.length!==1||!first?.final||!report||
     canonical(JSON.parse((await read(native,'turn-1-final.json')).toString()))!==
       canonical({turnId:first.id,subjectCandidate:candidate,final:first.final,report:JSON.parse(first.final.text)}))
    throw new Error('formal_composition_review_original_changed');
  capture.assertCurrent();
  return {files:capture.files,assertCurrent:capture.assertCurrent,materialSha256:hash(canonical(material)),
    review:{company:'OpenAI' as const,sessionId:binding.sessionId,report,reportSha256:hash(canonical(report))}};
}

type ReviewTurn=NonNullable<CompositionReviewPartial['turns']>[number];
class ReviewPrefixEnd extends Error {
  constructor(readonly seat:ReviewTurn['seat'],readonly input:string){super('composition_review_prefix_end');}
}
class UnjudgedCompositionTurn extends Error {
  constructor(readonly unjudged:NonNullable<CompositionReviewPartial['unjudged']>){super(unjudged.reason);}
}

// A failed final turn has no completed.json. Verify the recorded refusal,
// all earlier turns and all commands, including commands with no approval RPC.
async function refusedPrimary(directory:string,request:ReviewRequest,operation:string){
  const changed=()=>new Error('formal_composition_review_original_changed');
  const json=async(name:string)=>JSON.parse((await read(directory,name)).toString());
  const binding=await json('binding.json'),pairs=await json('reconciled-tools.json');
  const refusal=await readCodexCyberRefusal(directory,{operation,H:request.material.head});
  const raw=await read(directory,'stdout.ndjson'),wire=rows(await read(directory,'stdin.ndjson')),received=rows(raw);
  const parsed=parseCodexResult(raw,binding,pairs),last=parsed.turns.at(-1);
  if(parsed.status!=='failed'||parsed.waiting.length||!last||last.terminal!=='failed'||last.id!==refusal.turnId||
     last.final||parsed.turns.slice(0,-1).some(t=>t.terminal!=='completed'||!t.final)||
     canonical(wire)!==canonical(await json('expected-requests.json'))||
     canonical(await json('native-boundary-failure.json'))!==canonical({reason:refusal.reason,stage:'turn_rejected',turnIds:binding.turnIds})||
     await exists(join(directory,'completed.json'))||!closedReviewCommands(binding,wire,received,pairs))throw changed();
  for(const method of ['account/read','config/read']){
    const calls=wire.filter(m=>m.method===method);
    if(!calls.length||calls.some(call=>{
      const result=received.filter(m=>!m.method&&m.id===call.id);
      if(result.length!==1||result[0].error)return true;
      return method==='account/read'?result[0].result?.account?.type!=='chatgpt':
        !codexSubscriptionProvider(result[0].result?.config,refusal.provider);
    }))throw changed();
  }
  const terminal=commandTerminals(binding,wire,received),commands=new Map<string,string>();
  for(const {method,params:p} of received){
    if(p?.item?.type!=='commandExecution'||!['item/started','item/completed'].includes(method))continue;
    const {id}=p.item;
    if(!id||p.threadId!==binding.threadId||!binding.turnIds.includes(p.turnId))throw changed();
    if(method==='item/started'){
      if(commands.has(id))throw changed();
      commands.set(id,p.turnId);
    }else{
      if(commands.get(id)!==p.turnId||!terminal(p.item,p.turnId))throw changed();
      commands.delete(id);
    }
  }
  if(commands.size)throw changed();
  return {refusal,parsed};
}

/** Replay the original schedule through the first absent input. Every wire
 * input before it must have a matching final in the same ended session. */
export async function readStoppedCompositionReview(directory:string,expected:Pick<ReviewRequest,'material'|'peer'|'executionKind'|'integrationObjects'>,
  workflowRevision:string,workflowPackageSha256:string){
  const original=await reviewAttempt(directory),changed=()=>new Error('formal_composition_review_original_changed');
  if(!original||!expected.material.orderedComposition)throw changed();
  const request=JSON.parse(original.request.toString()) as ReviewRequest;
  const {material,peer,executionKind,integrationObjects}=request,pages=material.integration?.reviewPages;
  if(canonical({material,peer,executionKind,integrationObjects})!==canonical(expected)||
     [request.correctness,request.minimality].some(part=>part.revision!==workflowRevision||part.packageSha256!==workflowPackageSha256))throw changed();
  original.assertReturnedEnded();
  const root=original.path,native=join(root,'correctness'),candidate=subject(material),limit=pages?formalMaterialPageTurns+2:2;
  const denied=await exists(join(native,'native-cyber-refusal.json'));
  const extra=[...(denied?['correctness/native-cyber-refusal.json','correctness/thread.json','review-diagnostic.json']:[]),
    'correctness/native-boundary-failure.json','correctness/native-waiting.json','correctness/native-interrupted.json',...Array.from({length:limit},(_,i)=>i+1).flatMap(i=>
    ['intent','final','terminal'].map(part=>`correctness/turn-${i}-${part}.json`))];
  const sealed=original.sealReturnedFiles(issueReviewOriginalFiles(root,request,extra));
  if(sealed.files.some(([path,digest])=>digest!==null&&/\/correctness\/(native-waiting|native-interrupted|native-tool-transports|turn-\d+-terminal)\.json$/.test('/'+path)))throw changed();
  const agy=peer.tool==='agy';
  const rejected=denied?await refusedPrimary(native,request,root):null;
  const [gpt,kimi]=await Promise.all([rejected?.parsed??readRepairSession(native,true),
    peerCapture(join(root,'minimality'),request,denied?0:1,agy,agy)]);
  const {binding}=gpt,inputList=JSON.parse((await read(native,'inputs.json')).toString());
  const wire=rows(await read(native,'stdin.ndjson')),received=rows(await read(native,'stdout.ndjson'));
  const starts=wire.filter(m=>m.method==='thread/start'),sent=wire.filter(m=>m.method==='turn/start');
  const allowed=new Set(['initialize','initialized','account/read','config/read','account/rateLimits/read','model/list','thread/start','turn/start']);
  const workspace=request.nativeReview?await requireClosedNativeReview(root,request,'correctness'):join(native,'workspace');
  if(wire.some(m=>m.method?!allowed.has(m.method):!request.nativeReview)||starts.length!==1||starts[0].params.cwd!==workspace||
     starts[0].params.baseInstructions!==(request.nativeReview?undefined:request.correctness.system)||
     binding.run!==root||binding.workspace!==workspace||binding.role!=='reviewer'||binding.sourceKind!==executionKind||
     binding.inputManifestSha256!==hash(canonical(request))||!binding.sessionId||binding.sessionId===kimi.sessionId||
     !!binding.formalMaterialPaging!==!!pages||canonical(binding.candidate)!==canonical(candidate)||
     !closedReviewCommands(binding,wire,received,JSON.parse((await read(native,'reconciled-tools.json')).toString()))||
     !sent.length||sent.length>limit||sent.length!==gpt.turns.length||sent.length!==binding.turnIds.length||
     !Array.isArray(inputList)||inputList.length<sent.length||inputList.length>sent.length+1||
     binding.promptSha256!==hash(JSON.stringify({system:reviewSystem(request,'correctness'),inputs:inputList})))throw changed();
  for(const [index,turn] of sent.entries()){
    const entry=inputList[index],result=gpt.turns[index]!,replies=received.filter(m=>m.id===turn.id&&!m.method);
    const refused=rejected?.refusal.turnId===result.id;
    if((refused?await exists(join(native,`turn-${index+1}-final.json`)):!result.final)||replies.length!==1||replies[0].error||replies[0].result?.turn?.id!==result.id||result.id!==binding.turnIds[index]||
       turn.params.threadId!==binding.threadId||canonical(turn.params.input)!==canonical([{type:'text',text:entry.input}])||
       canonical(turn.params.outputSchema)!==canonical(formalReviewSchema)||
       canonical(entry)!==canonical({input:entry.input,subjectCandidate:candidate,schema:formalReviewSchema})||
       canonical(JSON.parse((await read(native,`turn-${index+1}-intent.json`)).toString()))!==
         canonical({subjectCandidate:candidate,inputSha256:hash(entry.input),status:'send_registered'})||
       !refused&&canonical(JSON.parse((await read(native,`turn-${index+1}-final.json`)).toString()))!==
         canonical({turnId:result.id,subjectCandidate:candidate,final:result.final,report:JSON.parse(result.final!.text)}))throw changed();
  }
  const turns:ReviewTurn[]=[],count={correctness:0,impact:0};
  const next=(seat:ReviewTurn['seat'],phase:ReviewTurn['phase'],input:string,reviewed=material)=>{
    const index=count[seat],correctness=seat==='correctness',actual=correctness?sent[index]:kimi.turns[index];
    const expected=reviewWireInput(request,correctness?'correctness':'minimality',input);
    if(!actual)throw new ReviewPrefixEnd(seat,expected);
    if((correctness?inputList[index].input:kimi.turns[index]!.input)!==expected)throw changed();
    if(correctness&&rejected&&gpt.turns[index]!.id===rejected.refusal.turnId){
      const {message,inputSha256}=rejected.refusal;
      if(inputSha256!==hash(expected)||!message.trim())throw changed();
      count.correctness++;
      throw new UnjudgedCompositionTurn({seat,reason:'native_model_cyber_policy_refused',
        sessionId:binding.sessionId,inputSha256,rawSha256:hash(message),refusal:message});
    }
    const text=correctness?gpt.turns[index]!.final!.text:kimi.turns[index]!.final;
    const refusal=correctness?null:kimi.turns[index]!.refusal;
    let report:FormalReview;
    try{
      if(refusal)throw new SyntaxError();
      report=parse(text,reviewed);
    }catch(error){
      if(correctness||!agy)throw error;
      count.impact++;
      const reason=refusal?'native_model_refused':text.trim()?'formal_agy_response_format_invalid':'formal_agy_response_missing';
      throw new UnjudgedCompositionTurn({seat:'impact',reason,sessionId:kimi.sessionId,inputSha256:refusal?.inputSha256??hash(expected),
        rawSha256:hash(text),...(refusal?{refusal:refusal.message}:{})});
    }
    turns.push({seat,phase,materialSha256:hash(canonical(reviewed)),review:{company:correctness?'OpenAI':kimi.company,
      sessionId:correctness?binding.sessionId:kimi.sessionId,report,reportSha256:hash(canonical(report))}});
    count[seat]++;
    return report;
  };
  let unjudged:CompositionReviewPartial['unjudged'];
  try{
    const initial=envelope(request,null);
    const history:ReviewHistory={correctness:[],minimality:[]};
    const retain=(seat:keyof ReviewHistory,report:FormalReview)=>{history[seat].push(report);return report;};
    let a=retain('correctness',next('correctness','initial',initial)),b=retain('minimality',next('impact','initial',initial));
    if(pages){
      if(!integrationObjects)throw changed();
      const version=request.pageQueue??1;
      a=await continueReviewPages(integrationObjects,material.head,pages,a,async page=>retain('correctness',next('correctness','page',integrationPageInput(request,page))),version);
      b=await continueReviewPages(integrationObjects,material.head,pages,b,async page=>retain('minimality',next('impact','page',integrationPageInput(request,page))),version);
    }
    // With no recorded exchange input, optional source material need only be
    // checked if the host already prepared that next input.
    if(!pages&&count.correctness===sent.length&&inputList.length===sent.length)
      throw new ReviewPrefixEnd('correctness','');
    const reviewed=await exchangeMaterial(root,request,history,false);
    next('correctness','exchange',exchangeEnvelope(request,'correctness',history,reviewed),reviewed);
    next('impact','exchange',exchangeEnvelope(request,'minimality',history,reviewed),reviewed);
    throw changed(); // The full exchange belongs to the complete reader.
  }catch(error){
    if(!(error instanceof ReviewPrefixEnd)&&!(error instanceof UnjudgedCompositionTurn)||
       count.correctness!==sent.length||count.impact!==kimi.turns.length)throw error;
    if(error instanceof UnjudgedCompositionTurn)unjudged=error.unjudged;
    const prepared=inputList[sent.length],nextFile=`turn-${sent.length+1}-intent.json`;
    if(prepared&&(!(error instanceof ReviewPrefixEnd)||error.seat!=='correctness'||
       canonical(prepared)!==canonical({input:error.input,subjectCandidate:candidate,schema:formalReviewSchema})||
       canonical(JSON.parse((await read(native,nextFile)).toString()))!==
         canonical({subjectCandidate:candidate,inputSha256:hash(error.input),status:'send_registered'})))throw changed();
    for(let index=sent.length+1;index<=limit;index++){
      const suffix=`/correctness/turn-${index}-`;
      if(sealed.files.some(([path,digest])=>digest!==null&&('/'+path).includes(suffix)&&
         !(prepared&&index===sent.length+1&&path.endsWith('-intent.json'))))throw changed();
    }
  }
  const assertCurrent=()=>{original.assertReturnedEnded();sealed.assertCurrent();};
  assertCurrent();
  if(denied&&unjudged?.seat!=='correctness')throw changed();
  return {...sealed,assertCurrent,materialSha256:hash(canonical(material)),...(turns.length?{review:turns[0]!.review}:{}),
    turns,...(unjudged?{unjudged}:{})};
}

export async function readCombinationReview(parent:string,material:ReviewMaterial,running:(directory:string)=>boolean){
  const originalDirectory=join(parent,'dual-review');
  const readReview=(directory:string)=>running(directory)
    ?{state:'running' as const,H:material.head}:readProjectIssueReview(directory,material);
  const original=await readReview(originalDirectory);
  if(original?.state!=='returned'||!original.recordedApproved||original.reason!=='project_integration_review_legacy_paging_coverage_unverified'||original.unresolvedFindings?.length)
    return {directory:originalDirectory,review:original,canStartFresh:false};
  const directory=join(parent,'dual-review-fresh');
  const fresh=await readReview(directory);
  return {directory,review:fresh?{...fresh,historical:original}:original,canStartFresh:!fresh};
}

type ReviewDispatchGate=<T>(seat:'correctness'|'impact',effect:()=>T)=>T;
export type IssueReviewCommandControl={
  current:()=>ReturnType<ExtraCliSession['currentCommandApproval']>|(NonNullable<ReturnType<BoundedCodexSession['currentCommandApproval']>>&{provider:'Codex'});
  decide:(sha256:string,decision:AgyPermissionDecision)=>Promise<void>;
};
type ReviewExecutor=RepairConfig&{verifySubscription?:NonNullable<import('./repair-native.js').NativeOptions['nativeProject']>['verifySubscription']};
export async function runProjectIssueReview(directory:string,material:ReviewMaterial,peer:ReviewPeer,config:ReviewExecutor,verify:()=>Promise<void>,admit:()=>void,onSession:(session:BoundedCodexSession)=>void,onPeer:(stop:()=>Promise<void>)=>void,integrationObjects?:string,dispatch?:ReviewDispatchGate,nativeReview?:NativeReview,
  onNativeCommand?:(control:IssueReviewCommandControl)=>void):Promise<void>{
  if(!isProjectReviewPeer(peer)||peer.tool==='agy'&&!nativeReview)throw new Error('project_issue_review_second_company_required');
  const source=await readCodingWorkflowRevision(material.workflowRevision),correctness=source.prompt(material.integration?'pr_review_correctness':'issue_review_completion'),
    minimality=source.prompt(material.integration?'pr_review_impact':'issue_review_minimality');
  const proposed:ReviewRequest={material,correctness,minimality,peer,executionKind:config.executionKind??'native_capture',verdictProtocol:1,
    ...(material.integration?.reviewPages?{pageQueue:currentReviewPageQueue}:{}),
    ...(integrationObjects?{integrationObjects}:{})};
  return withProjectReviewLock(directory,async()=>{
    await verify();
    const original=await reviewAttempt(directory);
    const previous=original?JSON.parse(original.request.toString()) as ReviewRequest:undefined;
    const captured=previous?previous.nativeReview:nativeReview;
    if(captured&&nativeReview&&(captured.objects!==nativeReview.objects||
       captured.related&&canonical(captured.related)!==canonical(nativeReview.related)))throw new Error('project_issue_review_binding_changed');
    const request={...proposed,...(captured?{nativeReview:captured}:{}),
      ...((previous?previous.exchangeHistory:material.integration)?{exchangeHistory:1 as const}:{}),
      ...((previous?previous.agyLocalEvidence:peer.tool==='agy')?{agyLocalEvidence:true as const}:{})};
    const continueInterruptedExchange=async(exchange:NonNullable<Awaited<ReturnType<typeof endedInterruptedExchange>>>)=>{
      await verify();admit();
      const resumed=await verifyInterruptedExchangeReadback(request,exchange,true);
      const attempt=await linkedReviewResumeAttempt(resumed,request);
      if(attempt.recorded){
        if((await readContinuedPeerExchange(attempt.directory,request,attempt.resume)).state==='returned')return;
        throw new Error('project_issue_review_original_unknown');
      }
      await privateDirectory(attempt.directory,true);
      await writeFixed(join(attempt.directory,'previous.json'),resumeLink(attempt.resume));
      await writeFixed(join(attempt.directory,'request.json'),canonical(request));
      await runContinuedPeerExchange(attempt.directory,request,attempt.resume,config,verify,admit,onPeer,dispatch,onNativeCommand);
    };
    if(original){
      if(!original.request.equals(Buffer.from(canonical(request))))throw new Error('project_issue_review_binding_changed');
      const prior=await readReviewAttempt(original.path,material);
      if(prior?.state==='returned')return;
      if(prior?.reason==='executor_wait_timeout'){
        const primary=await endedInterruptedPrimary(original,request);
        if(primary){
          await verify();admit();
          const resume=await readInterruptedPrimary(primary,{executable:config.codexExecutable,admit});
          const directory=originalReviewResume(resume.root,resume.reason);
          if(await exists(directory)){
            const resumed=await readReviewAttempt(directory,material,undefined,undefined,false,resume);
            if(resumed?.state==='returned')return;
            const next=resumed?.reason==='project_supplement_original_target_changed'?await reviewAttempt(directory):null;
            const preflight=next&&await endedPeerInitial(next,request,'peer_interrupted',resume);
            if(preflight){
              const checked=await verifyInterruptedPeerReadback(request,preflight,true),attempt=await linkedReviewResumeAttempt(checked,request);
              if(!attempt.recorded){
                await verify();admit();
                await privateDirectory(attempt.directory,true);
                await writeFixed(join(attempt.directory,'previous.json'),resumeLink(attempt.resume));
                await writeFixed(join(attempt.directory,'request.json'),canonical(request));
                return runReviewAttempt(attempt.directory,request,config,verify,admit,onSession,onPeer,dispatch,onNativeCommand,attempt.resume);
              }
            }
            throw new Error('project_issue_review_original_unknown');
          }
          await privateDirectory(directory,true);
          await writeFixed(join(directory,'previous.json'),resumeLink(resume));
          await writeFixed(join(directory,'request.json'),canonical(request));
          return runReviewAttempt(directory,request,config,verify,admit,onSession,onPeer,dispatch,onNativeCommand,resume);
        }
      }
      const initialFailure=prior?.reason==='github_connection_unavailable'?'peer_unsent':
        prior?.reason==='project_issue_review_capture_unknown'?'peer_format':
        prior?.reason==='project_supplement_original_target_changed'||prior?.reason==='executor_rpc_timeout'?'peer_interrupted':null;
      if(initialFailure){
        const originalPeer=await endedPeerInitial(original,request,initialFailure,undefined,prior?.reason==='executor_rpc_timeout');
        if(originalPeer){
          let resume:EndedDeclinedPeerReview=originalPeer;
          if(initialFailure==='peer_interrupted'){
            await verify();admit();
            resume=await verifyInterruptedPeerReadback(request,originalPeer,true);
          }
          const interrupted=interruptedPeerInitial(resume.reason)||resume.reason==='peer_unsent'?
            await linkedReviewResumeAttempt(resume,request):undefined;
          if(interrupted)resume=interrupted.resume;
          let directory=interrupted?.directory??originalReviewResume(resume.root,resume.reason);
          if(await exists(directory)){
            const observed=await readReviewAttempt(directory,material,undefined,undefined,false,resume);
            if(observed?.state==='returned')return;
            if(resume.reason==='peer_unsent'&&observed?.reason==='executor_rpc_timeout'){
              const interrupted=await reviewAttempt(directory);
              const exchange=interrupted&&await endedInterruptedExchange(interrupted,request,resume);
              if(exchange)return continueInterruptedExchange(exchange);
            }
            const format=resume.reason==='peer_unsent'?await endedMalformedPeerInitial(request,resume,directory):null;
            if(!format)throw new Error('project_issue_review_original_unknown');
            resume=format;directory=originalReviewResume(resume.root,resume.reason);
            if(await exists(directory)){
              if((await readReviewAttempt(directory,material,undefined,undefined,false,resume))?.state==='returned')return;
              throw new Error('project_issue_review_original_unknown');
            }
          }
          await privateDirectory(directory,true);
          await writeFixed(join(directory,'previous.json'),resumeLink(resume));
          await writeFixed(join(directory,'request.json'),canonical(request));
          return runReviewAttempt(directory,request,config,verify,admit,onSession,onPeer,dispatch,onNativeCommand,resume);
        }
        if(initialFailure==='peer_interrupted'){
          const exchange=await endedInterruptedExchange(original,request);
          if(exchange)return continueInterruptedExchange(exchange);
        }
      }
      if(prior?.reason==='external_cli_final_missing'){
        let resume=await endedDeclinedPeerReview(original,request);
        if(resume){
          let directory=originalReviewResume(resume.root);
          if(await exists(directory)){
            const resumed=await readReviewAttempt(directory,material,undefined,undefined,false,resume);
            if(resumed?.state==='returned')return;
            const readResume=resumed?.reason==='native_platform_input_or_approval_required'?await endedUnsupportedReviewRead(request,resume):null;
            if(!readResume)throw new Error('project_issue_review_original_unknown');
            resume=readResume;
            directory=originalReviewResume(resume.root,resume.reason);
          }
          if(await exists(directory)){
            const partial=await readReviewAttempt(directory,material,undefined,undefined,false,resume);
            if(partial?.state==='returned')return;
            if(partial?.reason==='invalid_result_binding'){
              const exchange=await endedInitialAndPrimaryExchange(request,resume);
              if(exchange){
                const attempt=await linkedReviewResumeAttempt(exchange,request);
                if(attempt.recorded){
                  const continued=await readContinuedPeerExchange(attempt.directory,request,attempt.resume);
                  if(continued.state==='refused')throw new Error('project_issue_review_original_unknown');
                  return;
                }
                await privateDirectory(attempt.directory,true);
                await writeFixed(join(attempt.directory,'previous.json'),resumeLink(attempt.resume));
                await writeFixed(join(attempt.directory,'request.json'),canonical(request));
                return runContinuedPeerExchange(attempt.directory,request,attempt.resume,config,verify,admit,onPeer,dispatch,onNativeCommand);
              }
            }
            throw new Error('project_issue_review_original_unknown');
          }
          await privateDirectory(directory,true);
          await writeFixed(join(directory,'previous.json'),resumeLink(resume));
          await writeFixed(join(directory,'request.json'),canonical(request));
          return runReviewAttempt(directory,request,config,verify,admit,onSession,onPeer,dispatch,onNativeCommand,resume);
        }
      }
      const failed=await endedInlineAgyReview(original,request);
      if(failed){
        const corrected=attachmentCorrection(directory),replacement={...request,nativeReview:nativeReview??request.nativeReview,agyLocalEvidence:true as const};
        await privateDirectory(corrected,!await exists(corrected));
        await writeFixed(join(corrected,'previous.json'),canonical({originalCaptureSha256:failed.sha256}));
        if(await exists(join(corrected,'request.json'))){
          if(!(await read(corrected,'request.json')).equals(Buffer.from(canonical(replacement))))throw new Error('project_issue_review_binding_changed');
          return runProjectIssueReview(corrected,material,peer,config,async()=>{failed.assertCurrent();await verify();},
            admit,onSession,onPeer,integrationObjects,dispatch,replacement.nativeReview,onNativeCommand);
        }
        await writeFixed(join(corrected,'request.json'),canonical(replacement));
        return runReviewAttempt(corrected,replacement,config,async()=>{failed.assertCurrent();await verify();},admit,onSession,onPeer,dispatch,onNativeCommand);
      }
    }
    const attempt=original?await original.next():directory;
    if(!original)await privateDirectory(attempt,true);
    await writeFixed(join(attempt,'request.json'),canonical(request));
    await runReviewAttempt(attempt,request,config,verify,admit,onSession,onPeer,dispatch,onNativeCommand);
  });
}

async function runContinuedPeerExchange(directory:string,request:ReviewRequest,resume:PeerExchangeContinuation,config:RepairConfig,
  verify:()=>Promise<void>,admit:()=>void,onPeer:(stop:()=>Promise<void>)=>void,dispatch?:ReviewDispatchGate,
  onNativeCommand?:(control:IssueReviewCommandControl)=>void){
  const controller=registerReviewController(directory,hash(canonical(request))),workspace=nativeCheckout(resume.root,'minimality');
  const current=async()=>{resume.assertCurrent();await verify();await requireNativeReviewCheckout(resume.root,request,'minimality');};
  let peer:ExtraCliSession|undefined;
  try{
    await current();
    const capture=join(directory,'minimality');
    peer=await ExtraCliSession.open('agy',request.peer.executable,capture,reviewSystem(request,'minimality'),
      request.executionKind==='fixture',false,()=>{admit();controller.launch('minimality');},workspace,!!onNativeCommand,resume.peerSession);
    peer.rpc.useFormalReviewOutput();
    const opened=peer;
    onPeer(()=>opened.close());
    await opened.select({model:request.peer.model,effort:request.peer.effort});
    onNativeCommand?.({current:()=>opened.currentCommandApproval(),decide:async(sha256,decision)=>{
      await current();admit();opened.respondToAgyCommand(sha256,decision);
    }});
    const input=envelope(request,resume.correctness);
    await writeFixed(join(capture,peerInputName(1)),input);
    const reply=await opened.prompt(agyReviewWireInput(request,capture,1,input,resume.reason),config.timeoutMs,admit,current,
      dispatch?effect=>dispatch('impact',effect):undefined,admit);
    parse(reply.final,request.material);
  }catch(error){
    const reason=error instanceof Error&&/^[a-z0-9_:,-]{1,160}$/.test(error.message)?error.message:'project_issue_review_capture_unknown';
    await writeFixed(join(directory,'review-diagnostic.json'),canonical({requestSha256:hash(canonical(request)),reason}));
    throw error;
  }finally{
    await peer?.close();
    controller.close();
  }
  await readContinuedPeerExchange(directory,request,resume);
}

async function runReviewAttempt(directory:string,request:ReviewRequest,config:ReviewExecutor,verify:()=>Promise<void>,admit:()=>void,
  onSession:(session:BoundedCodexSession)=>void,onPeer:(stop:()=>Promise<void>)=>void,dispatch?:ReviewDispatchGate,
  onNativeCommand?:(control:IssueReviewCommandControl)=>void,resume?:ReviewResume){
  const {material,peer,integrationObjects}=request,candidate=subject(material);
  const wait=material.integration?formalReviewWait(config):{timeoutMs:config.timeoutMs,reviewIdleTimeoutMs:undefined};
  if(material.orderedComposition&&request.executionKind==='native_capture'&&(!request.nativeReview||!config.verifySubscription))
    throw new Error('formal_billing_boundary_unavailable');
  if(!isProjectReviewPeer(peer))throw new Error('project_issue_review_second_company_required');
  const controller=registerReviewController(directory,hash(canonical(request)));
  const beforeLaunch=(seat:'correctness'|'minimality')=>()=>{admit();controller.launch(seat);};
  const send=dispatch?<T>(effect:()=>T)=>dispatch('correctness',effect):undefined;
  const sendPeer=dispatch?<T>(effect:()=>T)=>dispatch('impact',effect):undefined;
  let gpt:BoundedCodexSession|undefined,kimi:ExtraCliSession|undefined;
  try{
    if(request.nativeReview&&!resume)for(const seat of ['correctness','minimality'] as const){
      admit();
      const workspace=nativeCheckout(directory,seat);
      const objects=request.nativeReview.objects;
      const fullLocalHistory=request.nativeReview.reachableHistory===true&&
        await gitReadOnly(objects,['rev-parse','--is-shallow-repository'])==='false';
      await prepareNativeProjectCheckout(workspace,objects,candidate.H,fullLocalHistory?candidate.H:undefined);
      for(const [index,{objects,H}] of (request.nativeReview.related??[]).entries()){
        if(!/^[0-9a-f]{40}$/.test(H)||await gitReadOnly(objects,['rev-parse','--verify',H+'^{commit}'])!==H)
          throw new Error('project_issue_review_related_candidate_changed');
        admit();
        await git(workspace,['fetch','--quiet','--depth=1','--no-tags','--',objects,H+':'+relatedReviewRef(index)]);
      }
    }
    const checkoutRoot=resume?.root??directory;
    const correctWorkspace=request.nativeReview?await requireNativeReviewCheckout(checkoutRoot,request,'correctness'):undefined;
    const peerWorkspace=request.nativeReview?await requireNativeReviewCheckout(checkoutRoot,request,'minimality'):undefined;
    const beforeTurn=async(seat:'correctness'|'minimality')=>{
      resume?.assertCurrent();
      await verify();
      if(request.nativeReview)await requireNativeReviewCheckout(checkoutRoot,request,seat);
    };
    gpt=await BoundedCodexSession.start({
      executable:config.codexExecutable,directory:join(directory,'correctness'),operation:checkoutRoot,candidate,role:'reviewer',
      system:reviewSystem(request,'correctness'),inputManifestSha256:hash(canonical(request)),scopeSource:config.scopeSource,
      arrangementSource:material.integration?'Read-only dual review of the local tested combination':
        'Read-only formal review of the exact published Issue and its acceptance plan',
      disabledMcpServers:config.disabledMcpServers,allowedInstructionSources:config.allowedInstructionSources,
      ...wait,executionKind:request.executionKind,beforeTurn:()=>beforeTurn('correctness'),beforeSendSync:admit,
      beforeNativeLaunch:beforeLaunch('correctness'),
      ...(correctWorkspace?{nativeProject:{workspace:correctWorkspace,formalReview:true as const,checkRunning:admit,
        ...(material.orderedComposition?{verifySubscription:config.verifySubscription}:{}),
        ...(onNativeCommand?{commandApproval:true as const}:{}),
        ...(resume&&'interruption' in resume?{resumeInterruptedFrom:resume.interruption}:
          resume?{resumeCompletedFrom:resume.retainedPrimary??join(resume.root,'correctness')}:{})},
        dispatchGate:send??((effect)=>{admit();return effect();})}:send?{dispatchGate:send}:{}),
      ...(material.integration?.reviewPages?{formalMaterialPaging:true as const}:{})
    });
    onSession(gpt);
    kimi=await ExtraCliSession.open(peer.tool,peer.executable,join(directory,'minimality'),reviewSystem(request,'minimality'),
      request.executionKind==='fixture',false,beforeLaunch('minimality'),peerWorkspace,!!onNativeCommand,resume?.peerSession);
    kimi.rpc.useFormalReviewOutput();
    const openedPeer=kimi;onPeer(()=>openedPeer.close());
    await kimi.select({model:peer.model,effort:peer.effort});
    const primary=gpt;
    if(correctWorkspace||peer.tool==='agy')onNativeCommand?.({
      current:()=>{
        const pending=primary.currentCommandApproval();
        if(pending)return {...pending,provider:'Codex' as const};
        return peer.tool==='agy'?openedPeer.currentCommandApproval():null;
      },
      decide:async(sha256,decision)=>{
        const correct=primary.currentCommandApproval();
        if((correct??openedPeer.currentCommandApproval())?.sha256!==sha256)
          throw new Error('native_command_approval_changed');
        await beforeTurn(correct?'correctness':'minimality');
        admit();
        if(correct)primary.respondToCommandApproval(sha256,decision);
        else openedPeer.respondToAgyCommand(sha256,decision);
      }
    });
    const check=(result:unknown)=>validateFormalReview(result,material.head,hash(canonical(material)));
    let peerTurn=0;
    const promptPeer=async(input:string)=>{
      let wire=reviewWireInput(request,'minimality',input);
      if(request.agyLocalEvidence){
        const peerDirectory=join(directory,'minimality'),turn=++peerTurn,path=join(peerDirectory,peerInputName(turn));
        admit();
        await writeFixed(path,input);
        wire=agyReviewWireInput(request,peerDirectory,turn,input,resume?.reason);
      }
      return openedPeer.prompt(wire,wait.timeoutMs,admit,()=>beforeTurn('minimality'),sendPeer,peerWorkspace?admit:undefined,wait.reviewIdleTimeoutMs);
    };
    const initial=envelope(request,null);
    let a=resume?.correctness??check(await gpt.turn(resume?.reason==='primary_interrupted'?primaryReviewContinuation(initial):initial,candidate,formalReviewSchema));
    let b=parse((await promptPeer(initial)).final,material);
    const history={correctness:[a],minimality:[b]};
    const pages=material.integration?.reviewPages;
    if(pages){
      if(!integrationObjects)throw new Error('project_integration_review_sources_changed');
      const correctness=gpt;
      a=await continueReviewPages(integrationObjects,material.head,pages,a,async page=>{
        const report=check(await correctness.turn(integrationPageInput(request,page),candidate,formalReviewSchema));
        history.correctness.push(report);return report;
      });
      b=await continueReviewPages(integrationObjects,material.head,pages,b,async page=>{
        const report=parse((await promptPeer(integrationPageInput(request,page))).final,material);
        history.minimality.push(report);return report;
      });
    }
    const reviewed=await exchangeMaterial(directory,request,history,true);
    validateFormalReview(await gpt.turn(exchangeEnvelope(request,'correctness',history,reviewed),candidate,formalReviewSchema),reviewed.head,hash(canonical(reviewed)));
    parse((await promptPeer(exchangeEnvelope(request,'minimality',history,reviewed))).final,reviewed);
  }catch(error){
    const reason=error instanceof Error&&/^[a-z0-9_:,-]{1,160}$/.test(error.message)?error.message:'project_issue_review_capture_unknown';
    await writeFixed(join(directory,'review-diagnostic.json'),canonical({requestSha256:hash(canonical(request)),reason}));
    throw error;
  }finally{
    const ended=await Promise.allSettled([gpt?.close(),kimi?.close()]);
    if(ended.every(result=>result.status==='fulfilled'))controller.close();
  }
  const result=await readReviewAttempt(directory,material,undefined,undefined,false,resume);
  if(result?.state!=='returned')throw new Error('project_issue_review_capture_unknown');
}
