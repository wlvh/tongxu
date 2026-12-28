import {randomUUID} from 'node:crypto';
import {dirname,join,basename} from 'node:path';
import {canonical} from './comparison.js';
import {hash,privateDirectory} from './snapshot.js';
import {regular} from './repair-workspace.js';
import {codexSubscriptionProvider} from './live-codex.js';
import {captureWorkBilling,assertWorkCurrent,sealWorkCurrent} from './project-work-current.js';
import type {FormalFrozenRequest} from './formal-review-host.js';

type Row=Record<string,any>;
type Scope=Pick<FormalFrozenRequest,'candidate'|'authorization'|'config'|'configRef'|'directory'|'workSha256'|'aiSelections'>;
type CompositionScope=Pick<Scope,'config'|'configRef'|'directory'|'workSha256'>&{
 candidate:{H:string;B:string;subjectSha256:string};authorization:{receive:string};
};
const day=86400000;

// Only failures in a metadata-only inspection carry this marker. A timeout
// in an actual model turn must never be mistaken for an unsent inspection.
export class SubscriptionInspectionError extends Error {
  constructor(cause:unknown){
    const reason=cause instanceof Error?cause.message:'';
    super(['formal_subscription_original_unverified','formal_subscription_route_changed','formal_subscription_no_credit_limit',
      'formal_existing_credit_scope_changed','formal_existing_credit_status_unknown',
      'formal_original_executor_config_changed','formal_billing_boundary_unavailable','ordinary_usage_unavailable'].includes(reason)
      ?reason:['project_work_billing_route_changed','project_work_billing_route_unverified','api_billing_override_present'].includes(reason)
      ?'formal_subscription_route_changed':'formal_subscription_inspection_unavailable',{cause});
  }
}
const invalid=():never=>{throw Error('formal_subscription_original_unverified');};
const key=(s:unknown)=>typeof s==='string'&&s.trim()&&s.length<=4096?s:invalid();
const frames=(bytes:Buffer)=>bytes.toString().trim().split('\n').map(line=>JSON.parse(line) as Row);

// The login, billed workspace, plan and actual endpoints are one identity.
// Do not put account names, addresses, balances or credentials in the UI.
function route(account:Row,config:Row,usage:Row){
 const provider=config?.model_provider;
 if(account?.account?.type!=='chatgpt'||!codexSubscriptionProvider(config,provider))
   throw Error('formal_subscription_route_changed');
 return hash(canonical({user:key(account.userId),workspace:key(usage?.accountId),plan:key(account.account.planType),
   provider,base:config.model_providers?.[provider]?.base_url??null,api:config.openai_base_url??null,
   auth:config.chatgpt_base_url??null}));
}

// Only a separately recorded owner decision can permit use of existing
// credits. It is not evidence of an enforced spending cap.
export type ExistingCreditDecision={
  checkedAt:string;ownerDecisionSha256:string;autoReload:false;otherAutomaticPurchases:false;
  acceptsUncappedExistingUsage:true;until:'first-tested-fix';
};
export type ExistingCreditApproval=ExistingCreditDecision&{
  operation:string;round:number;workSha256:string;route:string;basis:string;
};
function creditBasis(operation:string,round:number,scope:Scope,route:string){
 const {candidate,authorization,workSha256,configRef,config}=scope;
 return {operation,round,workSha256,route,basis:hash(canonical({operation,round,workSha256,route,candidate,
   authorization,configSha256:configRef.sha256,original:config.billing.evidenceSha256}))};
}
export function checkExistingCreditApproval(value:ExistingCreditApproval,operation:string,round:number,scope:Scope,route:string){
 const {checkedAt,ownerDecisionSha256}=value;
 if(typeof checkedAt!=='string'||!Number.isFinite(Date.parse(checkedAt))||Date.parse(checkedAt)>Date.now()||
    !Number.isSafeInteger(round)||round<1||![route,ownerDecisionSha256].every(v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v))||
    canonical(value)!==canonical({...creditBasis(operation,round,scope,route),checkedAt,ownerDecisionSha256,
      autoReload:false,otherAutomaticPurchases:false,acceptsUncappedExistingUsage:true,until:'first-tested-fix'}))
   throw Error('formal_existing_credit_scope_changed');
}
export async function prepareExistingCreditApproval(operation:string,round:number,scope:Scope,decision:ExistingCreditDecision){
 await checkOriginalBilling(scope);
 const b=scope.config.billing,prior=await observation(b.evidence,b.evidenceSha256);
 if(prior.account.account.planType!=='pro')throw Error('formal_subscription_route_changed');
 const approval={...creditBasis(operation,round,scope,prior.route),...decision};
 checkExistingCreditApproval(approval,operation,round,scope,prior.route);
 return approval;
}

function creditStatus(account:Row,usage:Row){
 if(usage?.ordinaryUsageAllowed!==true)return 'ordinary_usage_unavailable';
 const snapshot=usage.rateLimits,credits=snapshot?.credits,bucket=usage.rateLimitsByLimitId?.codex;
 if(account.account.planType!=='pro'||snapshot?.planType!=='pro'||snapshot.limitId!=='codex'||
    snapshot.spendControlReached!==false||typeof credits?.hasCredits!=='boolean'||credits.unlimited!==false||
    typeof credits.balance!=='string'||!/^\d+(?:\.\d+)?$/.test(credits.balance)||
    credits.hasCredits!==/[1-9]/.test(credits.balance)||bucket&&canonical(bucket)!==canonical(snapshot))
   return 'formal_existing_credit_status_unknown';
 return null;
}

// This is a member spending cap, not an account balance, a percentage, a
// purchase limit or a statement in the execution plan. Unsupported personal
// plans must stay pending even if included usage is currently available.
export function subscriptionLimit(account:Row,usage:Row){
 if(usage?.ordinaryUsageAllowed!==true)return 'ordinary_usage_unavailable';
 const snapshot=usage.rateLimits,cap=snapshot?.individualLimit;
 if(account?.account?.planType!=='business'||snapshot?.planType!=='business'||snapshot.limitId!=='codex'||
    snapshot.spendControlReached!==true||cap?.unit!=='credit'||cap.remainingPercent!==0||typeof cap.limit!=='string'||!/^0(?:\.0+)?$/.test(cap.limit)||
    typeof cap.used!=='string'||!/^0(?:\.0+)?$/.test(cap.used)||!Number.isSafeInteger(cap.resetsAt)||
    cap.resetsAt*1000<=Date.now())return 'formal_subscription_no_credit_limit';
 const bucket=usage.rateLimitsByLimitId?.codex;
 if(bucket&&canonical(bucket)!==canonical(snapshot))return 'formal_subscription_no_credit_limit';
 return null;
}

async function observation(evidence:string,digest:string){
 if(basename(evidence)!=='capture-status.json')return invalid();
 const path=dirname(evidence),raw=await regular(evidence);
 if(hash(raw)!==digest)return invalid();
 const status=JSON.parse(raw.toString());
 if(status.status!=='complete'||status.failure!==null)return invalid();
 const file=async(name:string)=>{
   const bytes=await regular(join(path,name),32*1024*1024);
   if(hash(bytes)!==status.files?.[name])return invalid();
   return bytes;
 };
 const sent=frames(await file('stdin.ndjson')),received=frames(await file('stdout.ndjson'));
 await file('stderr.txt');
 if(canonical(sent.map(f=>f.method))!==canonical(['initialize','initialized','account/read','config/read','account/rateLimits/read'])||
    sent[2]?.params?.refreshToken!==false||sent[3]?.params?.includeLayers!==false||
    new Set(sent.filter(x=>x.id!==undefined).map(x=>x.id)).size!==4)return invalid();
 const reply=(n:number)=>{
   const rows=received.filter(x=>!x.method&&x.id===sent[n]!.id);
   if(rows.length!==1||rows[0]!.error||!rows[0]!.result)return invalid();
   return rows[0]!.result;
 };
 const account=reply(2),config=reply(3).config,usage=reply(4);
 return {route:route(account,config,usage),account,usage};
}

export async function checkOriginalBilling(request:Pick<Scope,'config'|'configRef'>){
 const {config,configRef}=request,b=config.billing;
 const bytes=await regular(configRef.path);
 if(hash(bytes)!==configRef.sha256||canonical(JSON.parse(bytes.toString()))!==canonical(config))
   throw Error('formal_original_executor_config_changed');
 const age=Date.now()-Date.parse(b?.observedAt);
 if(b?.mode!=='existing_subscription_only'||b.usageCreditsEnabled!==false||!Number.isFinite(age)||age< -60000||
     hash(await regular(b.evidence))!==b.evidenceSha256)throw Error('formal_billing_boundary_unavailable');
 return age;
}

// A new observation never changes the age, hash, or contents of the first
// proof. It has no authority outside the original operation and delegation.
export async function observeFormalSubscription(operation:string,request:Scope|CompositionScope,check:()=>void,permission?:{round:number;approval:ExistingCreditApproval}){
 check();
 const originalAge=await checkOriginalBilling(request);
 const {billing}=request.config;
 const previous=await observation(billing.evidence,billing.evidenceSha256);
 const approved=permission&&structuredClone(permission.approval);
 if(approved){
   if(!('aiSelections' in request))throw Error('formal_existing_credit_scope_changed');
   checkExistingCreditApproval(approved,operation,permission!.round,request,previous.route);
 }
 const limit=approved?creditStatus:subscriptionLimit;
 const selected='aiSelections' in request?request.aiSelections?.reviewer:undefined;
 if(selected&&(selected.tool!=='codex'||selected.executable!==request.config.codexExecutable))
   throw Error('formal_subscription_route_changed');
 if(['OPENAI_API_KEY','CODEX_API_KEY','OPENAI_BASE_URL'].some(name=>process.env[name]))
   throw Error('formal_subscription_route_changed');
 const directory=join(request.directory,'subscription-'+randomUUID());
 await privateDirectory(directory,true);
 const metadataDirectory=join(directory,'metadata');
 const current=await captureWorkBilling(request.config,metadataDirectory,check);
 check();
 if(current.accountRoute!=='subscription')throw Error('formal_subscription_route_changed');
 const evidence=join(metadataDirectory,'capture-status.json');
 const now=await observation(evidence,hash(await regular(evidence)));
 const problem=previous.route!==now.route?'formal_subscription_route_changed':limit(now.account,now.usage);
 const fee=approved?{existingCreditsApprovalSha256:hash(canonical(approved))}:{};
 const binding={operation,metadataDirectory,workSha256:request.workSha256,candidate:structuredClone(request.candidate),
   authorization:structuredClone(request.authorization),configSha256:request.configRef.sha256,original:billing.evidenceSha256,
   originalObservedAt:billing.observedAt,route:now.route,problem,...fee};
 const ref=await sealWorkCurrent(join(directory,'check.json'),binding,current.observedAt,day,[metadataDirectory],
   [request.configRef.path,billing.evidence,...['stdin.ndjson','stdout.ndjson','stderr.txt'].map(n=>join(dirname(billing.evidence),n))]);
 await checkOriginalBilling(request);check();
 const receipt={operation,ref,workSha256:binding.workSha256,observedAt:current.observedAt,originalExpired:originalAge>day,
   sameRoute:previous.route===now.route,ordinaryUsageAllowed:now.usage.ordinaryUsageAllowed===true,
   creditLimitVerified:!approved&&problem===null,...fee,problem,modelInputs:0};
 const assertCurrent=()=>{
   if(problem)throw Error(problem);
   if(request.workSha256!==binding.workSha256||request.configRef.sha256!==binding.configSha256||
      canonical(request.candidate)!==canonical(binding.candidate)||canonical(request.authorization)!==canonical(binding.authorization))
     throw Error('formal_subscription_route_changed');
   assertWorkCurrent(ref,binding);
   const limitProblem=limit(now.account,now.usage);if(limitProblem)throw Error(limitProblem);
 };
 const verifyLive=(account:Row,config:Row,usage:Row)=>{
   if(route(account,config,usage)!==previous.route)throw Error('formal_subscription_route_changed');
   const changed=limit(account,usage);if(changed)throw Error(changed);
 };
 const renewAt=problem||approved?Date.parse(current.observedAt)+day:
   Math.min(Date.parse(current.observedAt)+day,now.usage.rateLimits.individualLimit.resetsAt*1000);
 return {receipt,assertCurrent,verifyLive,renewAt};
}
