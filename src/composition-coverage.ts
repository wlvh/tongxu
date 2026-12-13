import {canonical,samples,type Sample} from './comparison.js';
import {dockerEvidenceMatches} from './docker-sandbox.js';
import {hash} from './snapshot.js';
import {parsePlan,type verify} from './verification.js';

type Report=Awaited<ReturnType<typeof verify>>['report'];
type Observation={tool:string;samples:Sample[]};
export type CompositionObservations={verificationSha256:string;planSha256:string;scopeBodySha256:string;environmentSha256:string;
  registeredCases:Array<{tool:string;argv:string[];expectedSampleIds:string[]}>;
  stages:Array<{head:string;tree:string;observations:Observation[]}>};

/** Recheck the original run under either supported W2 executor. Older plans
 * without declared samples can still establish a matching execution. */
export function compositionVerification(report:Report,blob:(sha:string)=>Buffer){
  if(report.plan.sha256!==report.planHash||report.status!=='complete'||!report.executionComplete||
     report.observedSampleFailures!==0||report.gaps.length)return;
  const plan=parsePlan(JSON.parse(blob(report.planHash).toString())),config=plan.executor;
  if(plan.schemaVersion!==report.schemaVersion||
     !['node','platform','architecture','host_git',...(config?[]:['bwrap'])].every(key=>{
       const version=report.toolVersions?.[key];return typeof version==='string'&&version.trim();
     }))return;
  const registeredCases=plan.tools.flatMap(({id,argv,expectedSampleIds})=>expectedSampleIds?[{tool:id,argv,expectedSampleIds}]:[]);
  if(report.comparisonComplete!==(registeredCases.length?true:null))return;
  const stages:CompositionObservations['stages']=[];
  let environmentSha256:string|undefined;
  for(const stage of report.stages){
    if(!stage.head||!stage.tree||stage.status!=='complete'||stage.gaps.length||stage.tools.length!==plan.tools.length)return;
    const observations:Observation[]=[],environment=[];
    for(const [i,definition] of plan.tools.entries()){
      const tool=stage.tools[i]!;
      if(tool.id!==definition.id||canonical(tool.argv)!==canonical(definition.argv)||tool.status!=='completed'||tool.exitCode!==0||
         !tool.inputUnchanged||!tool.dependenciesUnchanged||tool.dependencyHash!==report.dependencyHash||tool.gaps.length)return;
      if(config){
        if(!tool.sandbox)return;
        const capture=blob(tool.sandbox.sha256);
        if(!dockerEvidenceMatches(capture,config,{run:report.id,stage:stage.index,tool:tool.id,head:stage.head,tree:stage.tree,planHash:report.planHash},tool,definition.timeoutMs))return;
        const execution=JSON.parse(capture.toString()),connection=execution.connection;
        if(!connection.engineId||!connection.serverVersion)return;
        environment.push({tool:tool.id,image:execution.before.Image,engine:connection.engineId,version:connection.serverVersion,
          client:connection.clientSha256,user:[connection.uid,connection.gid],environment:connection.imageEnv});
      }else if(tool.sandbox)return;
      if(definition.expectedSampleIds){
        if(!tool.result)return;
        const observed=samples(JSON.parse(blob(tool.result.sha256).toString()),definition.expectedSampleIds,true);
        if(!observed.complete||observed.samples.some(sample=>sample.status!=='ok')||canonical(observed)!==canonical(tool.sampleSet))return;
        const byId=new Map(observed.samples.map(sample=>[sample.id,sample]));
        observations.push({tool:tool.id,samples:definition.expectedSampleIds.map(id=>byId.get(id)!)});
      }
    }
    const digest=hash(canonical({environment,dependencies:report.dependencyHash,versions:report.toolVersions}));
    if(environmentSha256!==undefined&&environmentSha256!==digest)return;
    environmentSha256=digest;
    stages.push({head:stage.head,tree:stage.tree,observations});
  }
  if(!environmentSha256)return;
  return {plan,environmentSha256,registeredCases,stages};
}

/** This scoped proof is also part of the member's frozen review material for
 * compositions whose prefix trees do not match. Keep its original shape. */
export function compositionObservations(report:Report,verificationSha256:string,registeredPlanSha256:string,scopeBodySha256:string,blob:(sha:string)=>Buffer):CompositionObservations|undefined{
  if(report.schemaVersion!==2||report.planHash!==registeredPlanSha256)return;
  const verification=compositionVerification(report,blob);
  if(!verification||verification.plan.compositionCoverage?.scopeBodySha256!==scopeBodySha256)return;
  const {environmentSha256,registeredCases,stages}=verification;
  return {verificationSha256,planSha256:registeredPlanSha256,scopeBodySha256,environmentSha256,registeredCases,stages};
}

type Verification=NonNullable<ReturnType<typeof compositionVerification>>;
export function matchesReviewedPrefix(group:Verification,member:Verification,index:number){
  const [base,reviewed]=member.stages,prefix=group.stages[index+1];
  return member.stages.length===2&&base&&reviewed&&prefix&&
    canonical(base)===canonical(group.stages[0])&&reviewed.tree===prefix.tree&&
    canonical(reviewed.observations)===canonical(prefix.observations)&&
    member.plan.schemaVersion===group.plan.schemaVersion&&canonical(member.plan.tools)===canonical(group.plan.tools)&&
    member.environmentSha256===group.environmentSha256;
}

export type CompositionCoverageReference={verificationSha256:string;planSha256:string;scopeBodySha256:string;environmentSha256:string;
  memberVerificationSha256:string[];prefixObservationsSha256:string[]};

/** A case may have an approved change from one member. A new value seen only
 * in a prefix, or competing changes to the same case, requires group review. */
export function reviewedCompositionCoverage(group:CompositionObservations,members:CompositionObservations[]):CompositionCoverageReference|undefined{
  if(group.stages.length!==members.length+1||members.some(member=>member.stages.length!==2||member.planSha256!==group.planSha256||
    member.scopeBodySha256!==group.scopeBodySha256||member.environmentSha256!==group.environmentSha256))return;
  const baseline=group.stages[0]!,rows=(stage:typeof baseline)=>stage.observations.flatMap(observation=>observation.samples);
  const approved=rows(baseline).map(canonical),original=[...approved],changed=new Set<number>();
  for(const [index,member] of members.entries()){
    const before=member.stages[0]!;
    if(before.head!==baseline.head||before.tree!==baseline.tree||canonical(before.observations)!==canonical(baseline.observations))return;
    const after=rows(member.stages[1]!).map(canonical);
    if(after.length!==original.length)return;
    for(const [i,value] of after.entries())if(value!==original[i]){
      if(changed.has(i))return;
      changed.add(i);approved[i]=value;
    }
    if(canonical(rows(group.stages[index+1]!).map(canonical))!==canonical(approved))return;
  }
  return {verificationSha256:group.verificationSha256,planSha256:group.planSha256,scopeBodySha256:group.scopeBodySha256,
    environmentSha256:group.environmentSha256,memberVerificationSha256:members.map(member=>member.verificationSha256),
    prefixObservationsSha256:group.stages.map(stage=>hash(canonical(stage.observations)))};
}
