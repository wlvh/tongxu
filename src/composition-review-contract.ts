import {resolve} from 'node:path';
import {exactKeys,isAuthorityDigest} from './authority-contract.js';
import type {AIRuntimeChoice} from './ai-settings.js';
import {canonical,type SampleSet} from './comparison.js';
import type {Composition} from './composition.js';
import type {CompositionGitOriginal} from './composition-git.js';
import {shaPattern} from './contract.js';
import type {EventProfile} from './event-contract.js';
import type {FixedDeliveryFile} from './formal-delivery-context.js';
import type {FormalFinding,FormalReview} from './formal-review-contract.js';
import type {ReviewMaterial} from './project-issue-review.js';
import type {QueueContext} from './queue-evidence.js';
import type {ResourceRequest} from './resource-contract.js';
import {hash} from './snapshot.js';
import type {OrdinaryCompositionWork} from './formal-delivery-work.js';
import type {ReviewCaptureFiles} from './project-review-recovery.js';
import type {ActualMergeReviewBasis} from './actual-merge-evidence.js';
import {googleAntigravityModel} from './additional-cli.js';

type Peer=Pick<AIRuntimeChoice,'executable'|'model'|'effort'>&{tool:'kimi'|'agy'};
type Budget=Pick<ResourceRequest,'ledgerId'|'resourceRef'|'unit'|'quantity'>;
export type CompositionReviewPlan={schemaVersion:1;kind:'tongxu-ordered-composition-review';store:string;item:string;
  packet:number;subjectSha256:string;config:FixedDeliveryFile;issue:{number:number;bodySha256:string};workflowRevision:string;
  peer:Peer;budgets:Budget[];authorization?:string};
export type CompositionReviewSource={index:number;store:string;item:string;packet:number;materialSha256:string;profile:EventProfile;
  issue:{number:number;bodySha256:string}|null;knownPublished:Array<{id:number;bodySha256:string}>;work?:OrdinaryCompositionWork};
export type CompositionReviewBasis={item:string;packet:number;fingerprint:string;composition:Composition;git:CompositionGitOriginal;
  context:QueueContext;scope:string;verification:{planSha256:string;dependencySha256:string|null;runtime:Record<string,string>;
    registeredTools:Array<{id:string;argv:string[];timeoutMs:number;expectedSampleIds?:string[]}>;
    stages:Array<{index:number;tools:Array<{id:string;exitCode:number;stdoutSha256:string;stderrSha256:string;sandboxSha256:string;
      structured?:{sha256:string;observations:SampleSet}}>}>};
  sources:CompositionReviewSource[];actualMerge?:ActualMergeReviewBasis;actualMergeRepositoryId?:number};
export type CompositionReviewRecord={plan:CompositionReviewPlan;workSha256:string;sourceSha256:string;material:ReviewMaterial;
  operation:string;intent:string;directory:string;executionKind:'fixture'|'native_capture';workflowPackageSha256:string;resources:ResourceRequest[];
  captureStartRequired?:true;memberWorkSha256?:string;workbenchProject?:{account:number;repository:number;fullName:string}};
export type CompositionReviewResult={materialSha256:string;originalsSha256:string;approved:boolean;unresolvedFindings?:FormalFinding[];
  reviews:Array<{company:'OpenAI'|'Moonshot'|'Google';sessionId:string;report:FormalReview;reportSha256:string}>};
export type CompositionReviewPartial={materialSha256:string;files:ReviewCaptureFiles;review?:CompositionReviewResult['reviews'][number];
  unjudged?:{seat:'correctness'|'impact';reason:'native_model_cyber_policy_refused'|'native_model_refused'|'formal_agy_response_format_invalid'|'formal_agy_response_missing';
    sessionId:string;inputSha256:string;rawSha256:string;refusal?:string};
  turns?:Array<{seat:'correctness'|'impact';phase:'initial'|'page'|'exchange';materialSha256:string;review:CompositionReviewResult['reviews'][number]}>};
export type CompositionReviewState={record:CompositionReviewRecord;result:CompositionReviewResult|null;stopped:boolean;holdsTarget:boolean;
  unstarted?:{at:string;originalsSha256:string|null};partial?:CompositionReviewPartial};

const absolute=(path:unknown):path is string=>typeof path==='string'&&resolve(path)===path&&!path.includes('\0');
const text=(value:unknown):value is string=>typeof value==='string'&&value.trim().length>0&&value.length<=256&&!value.includes('\0');
export function parseCompositionReviewPlan(raw:Buffer):CompositionReviewPlan{
  const p=JSON.parse(raw.toString()) as CompositionReviewPlan;
  if(!exactKeys(p,['schemaVersion','kind','store','item','packet','subjectSha256','config','issue','workflowRevision','peer','budgets',
    ...(p?.authorization!==undefined?['authorization']:[])])||p.schemaVersion!==1||p.kind!=='tongxu-ordered-composition-review'||
    !absolute(p.store)||!isAuthorityDigest(p.item)||!Number.isSafeInteger(p.packet)||p.packet<1||!isAuthorityDigest(p.subjectSha256)||
    !exactKeys(p.config,['path','sha256'])||!absolute(p.config.path)||!isAuthorityDigest(p.config.sha256)||
    !exactKeys(p.issue,['number','bodySha256'])||!Number.isSafeInteger(p.issue.number)||p.issue.number<1||!isAuthorityDigest(p.issue.bodySha256)||
    typeof p.workflowRevision!=='string'||!shaPattern.test(p.workflowRevision)||
    !exactKeys(p.peer,['tool','executable','model','effort'])||!(p.peer.tool==='kimi'||p.peer.tool==='agy'&&googleAntigravityModel(p.peer.model))||!absolute(p.peer.executable)||
    !text(p.peer.model)||p.peer.effort!==null&&!text(p.peer.effort)||
    !Array.isArray(p.budgets)||p.budgets.length>16||p.budgets.some(b=>!exactKeys(b,['ledgerId','resourceRef','unit','quantity'])||
      ![b.ledgerId,b.resourceRef,b.unit].every(text)||!Number.isSafeInteger(b.quantity)||b.quantity<1)||
    new Set(p.budgets.map(b=>b.resourceRef)).size!==p.budgets.length||
    p.authorization!==undefined&&!isAuthorityDigest(p.authorization))throw new Error('formal_composition_review_plan_invalid');
  return p;
}

export function compositionReviewSourcesSha(basis:CompositionReviewBasis){
  return hash(canonical({subject:basis.composition.sha256,scope:basis.scope,sources:compositionSourceBindings(basis.sources)}));
}
export function compositionSourceBindings(sources:CompositionReviewSource[]){
  return sources.map(({knownPublished:_publications,work,...source})=>{
    if(!work)return source;
    const {context,...binding}=work;
    return {...source,work:{...binding,projectWork:context.projectWork,implementation:context.implementation}};
  });
}
export function compositionSourceStores(sources:CompositionReviewSource[]){
  return [...new Set(sources.flatMap(source=>source.work?[source.store,source.work.store]:[source.store]))].sort();
}
export function compositionMemberWorkSha256(sources:CompositionReviewSource[]){
  const work=sources.flatMap(source=>source.work?[{index:source.index,work:source.work.work,binding:source.work.binding,
    workflowRevision:source.work.workflowRevision}]:[]);
  return work.length?hash(canonical(work)):undefined;
}
