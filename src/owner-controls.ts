import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {QueueStore} from './queue-store.js';
import {canonical} from './comparison.js';
import {hash} from './snapshot.js';
import {exactKeys,isAuthorityDigest,isFormalDelegation,ownerGrantInTime,type OwnerProposal} from './authority-contract.js';
import {readOwnerSource,type OwnerObservation} from './authority-source.js';
import {applyWorkOwnerProposal} from './project-work-runtime.js';
import type {ProjectChatScope} from './project-chat.js';

type Source={id:string;store:string;item:string};
const reason=(e:unknown)=>e instanceof Error&&/^[a-z0-9_]+$/.test(e.message)?e.message:'owner_control_source_unavailable';
const controlRequestId=(item:string,proposal:OwnerProposal,revision:number)=>'workbench-control-'+hash(canonical([item,proposal,revision]));
/** Forms assemble the existing proposal records. A local viewer key can
 * prepare a request, but cannot replace its independent Owner source. */
export class OwnerControls{
  constructor(private selected:string[],private sources:Source[]){}
  private source(id:string){const s=this.sources.find(x=>x.id===id);if(!s||!this.selected.includes(id))throw new Error('owner_control_task_not_selected');return s;}
  async state(){return Promise.all(this.selected.map(async id=>{const source=this.source(id),recordSourceId=hash(canonical(['owner-record-source',source.store]));try{return {source:id,recordSourceId,available:true,...await QueueStore.observeOwnerTask(source.store,source.item)};}catch(e){return {source:id,recordSourceId,available:false,reason:reason(e),permissionsGranted:false};}}));}
  async baseline(id:string,sha:string){const s=this.source(id);if(!isAuthorityDigest(sha))throw new Error('baseline_not_selected');return QueueStore.observeOwnerBaseline(s.store,s.item,sha);}
  async localDecision(id:string,sha:string,kind:'scope'|'receive'|'implement-test',scope:ProjectChatScope,readIssue:(issue:number)=>Promise<string>,assertSelection:()=>void){
    const s=this.source(id),state=await QueueStore.observeOwnerTask(s.store,s.item);
    const request=state.requests.find(r=>r.proposalSha256===sha),proposal=request?.proposal;
    const applies=(state:{latestAdoption:string|null;currentAdoption:string|null})=>{
      if(kind==='scope')return proposal?.kind==='adopt_scope'&&proposal.previousAdoption===state.latestAdoption;
      if(!proposal||!(proposal.kind==='delegate'||proposal.kind==='confirm_action')||proposal.adoption!==state.currentAdoption||
         !ownerGrantInTime(proposal))return false;
      if(kind==='implement-test')return proposal.kind==='delegate'&&proposal.projectFiles===true&&
        proposal.roles.length===1&&proposal.roles[0]==='implementer'&&proposal.actions.length===2&&
        proposal.actions.includes('implement')&&proposal.actions.includes('test');
      const receptionRole=(role:string)=>role==='receiver'||role==='background';
      return proposal.kind==='delegate'?proposal.roles.every(receptionRole)&&proposal.actions.length===1&&proposal.actions[0]==='receive':
        receptionRole(proposal.performerRole)&&proposal.request.action==='receive';
    };
    if(!request||!proposal||request.applied||state.repository!==scope.repository.fullName||!applies(state))
      throw new Error('owner_control_proposal_outside_task');
    const issueBodySha256=hash(await readIssue(state.issue));
    const q=await QueueStore.open(s.store);
    let requestId:string,profile;
    try{
      ({profile}=q.authority().configuration());
      if(profile.executionKind!=='github'||!profile.sharedAccountApproval||profile.ownerId!==scope.account.id||
         profile.executorId!==scope.account.id||profile.repository!==state.repository||profile.issue!==state.issue)
        throw new Error('project_work_owner_identity_not_configured');
      ({requestId}=q.authority().proposal(sha));
    }finally{q.close();}
    return {
      preview:{project:state.repository,issue:state.issue,target:state.target,scopeId:state.scopeId,proposalSha256:sha,issueBodySha256,
        ...(proposal.kind==='adopt_scope'?{formalScope:true,scopeVersion:proposal.scopeVersion,...proposal.body}:
          {formalReception:kind==='receive',formalRepair:kind==='implement-test',proposal})},
      perform:async()=>{
        if(hash(await readIssue(state.issue))!==issueBodySha256)throw new Error('owner_scope_issue_body_changed');
        const current=await QueueStore.open(s.store);
        try{
          const check=()=>{
            assertSelection();
            current.withOwnerTask(s.item,state.scopeId,state.target,records=>{
              const latest=records.forScope(state.scopeId,{item:s.item,target:state.target});
              if(canonical(records.configuration().profile)!==canonical(profile)||!applies(latest)||
                 !latest.requests.some(row=>row.proposalSha256===sha&&!row.applied))
                throw new Error('owner_scope_previous_version_changed');
            });
          };
          check();
          const decision=await applyWorkOwnerProposal(s.store,profile,proposal,requestId,join(s.store,'workbench-owner-decisions'),check);
          return {decision,...(proposal.kind==='adopt_scope'?{adoption:decision}:{}),sourceUrl:current.authority().inspectRecordedDecision(decision).source.sourceUrl};
        }finally{current.close();}
      }
    };
  }
  async prepare(id:string,body:any){
    const s=this.source(id),current=await QueueStore.observeOwnerTask(s.store,s.item);let proposal:OwnerProposal;
    if(body?.kind==='baseline'&&exactKeys(body,['kind','adoption','contents'])){
      if(!current.currentAdoption||body.adoption!==current.currentAdoption)throw new Error('current_adopted_scope_required');const q=await QueueStore.open(s.store);try{return q.withOwnerTask(s.item,current.scopeId,current.target,a=>{const latest=a.forScope(current.scopeId,{item:s.item,target:current.target});if(latest.currentAdoption!==body.adoption)throw new Error('current_adopted_scope_required');const p=a.baselineProposal(body.adoption,body.contents);return {...a.prepare('workbench-baseline-'+hash(canonical([s.item,p])).slice(0,48),Buffer.from(canonical(p))),baselineAccepted:false,modelStarted:false};});}finally{q.close();}
    }
    if(body?.kind==='goal'&&exactKeys(body,['kind','scopeVersion','body','previousAdoption','activeAdoption'])){
      if(body.activeAdoption!==current.currentAdoption||body.previousAdoption!==current.latestAdoption)throw new Error('owner_scope_previous_version_changed');
      proposal={kind:'adopt_scope',scopeId:current.scopeId,scopeVersion:body.scopeVersion,body:body.body,previousAdoption:current.latestAdoption};
    }else if(body?.kind==='extend-formal-delegation'&&exactKeys(body,['kind','decision','expiresAt'])){
      const original=current.requests.find(row=>row.proposalSha256===body.decision&&row.applied&&!row.revoked)?.proposal;
      if(original?.kind!=='delegate'||original.adoption!==current.currentAdoption||!isFormalDelegation(original))
        throw new Error('owner_control_decision_outside_task');
      proposal={...original,expiresAt:body.expiresAt};
    }else if(body?.kind==='delegate'&&exactKeys(body,['kind','adoption','roles','actions','paths','resourceRefs','expiresAt'])){
      if(body.adoption!==current.currentAdoption)throw new Error('current_adopted_scope_required');
      proposal={kind:'delegate',adoption:body.adoption,roles:body.roles,targets:[current.target],actions:body.actions,paths:body.paths,resourceRefs:body.resourceRefs,expiresAt:body.expiresAt};
    }else if(body?.kind==='control'&&exactKeys(body,['kind','adoption','control','state','expectedRevision'])){
      if(!current.currentAdoption||body.adoption!==current.currentAdoption)throw new Error('current_adopted_scope_required');
      if(!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0)throw new Error('owner_control_revision_changed');
      proposal={kind:'control',adoption:body.adoption,control:body.control,state:body.state};
    }else if(body?.kind==='revoke'&&exactKeys(body,['kind','decision'])){
      if(!current.requests.some(r=>r.proposalSha256===body.decision&&r.applied&&['delegate','confirm_action'].includes(r.proposal.kind)))throw new Error('owner_control_decision_outside_task');
      proposal={kind:'revoke',decision:body.decision};
    }else throw new Error('owner_control_form_invalid');
    const q=await QueueStore.open(s.store);try{
      return q.withOwnerTask(s.item,current.scopeId,current.target,a=>{
        if(proposal.kind==='adopt_scope'){
          const latest=a.forScope(current.scopeId,{item:s.item,target:current.target});
          if(latest.currentAdoption!==body.activeAdoption||latest.latestAdoption!==proposal.previousAdoption)
            throw new Error('owner_scope_previous_version_changed');
        }
        if(proposal.kind==='control'){
          const latest=a.forScope(current.scopeId,{item:s.item,target:current.target});
          if(latest.currentAdoption!==proposal.adoption)throw new Error('current_adopted_scope_required');
          if(latest.controls.find(c=>c.control===proposal.control)?.revision!==body.expectedRevision)throw new Error('owner_control_revision_changed');
          return a.prepare(controlRequestId(s.item,proposal,body.expectedRevision),Buffer.from(canonical(proposal)));
        }
        return a.prepare('workbench-'+hash(canonical([s.item,proposal])).slice(0,48),Buffer.from(canonical(proposal)));
      });
    }finally{q.close();}
  }
  async apply(id:string,body:any,assertCurrent?:(queue:QueueStore)=>void){
    if(!exactKeys(body,['proposalSha256','sourceUrl'])||!isAuthorityDigest(body.proposalSha256)||typeof body.sourceUrl!=='string')throw new Error('owner_control_source_invalid');
    const s=this.source(id),state=await QueueStore.observeOwnerTask(s.store,s.item),request=state.requests.find(r=>r.proposalSha256===body.proposalSha256);if(!request)throw new Error('owner_control_proposal_outside_task');
    const prefix=`https://github.com/${state.repository}/issues/${state.issue}#issuecomment-`;if(!body.sourceUrl.startsWith(prefix)||!/^[1-9]\d*$/.test(body.sourceUrl.slice(prefix.length)))throw new Error('owner_control_exact_source_url_required');const commentId=Number(body.sourceUrl.slice(prefix.length));if(!Number.isSafeInteger(commentId))throw new Error('owner_control_source_invalid');
    const q=await QueueStore.open(s.store);try{const a=q.authority(),{profile}=a.configuration();
      if(request.applied){assertCurrent?.(q);const original=a.inspectRecordedDecision(body.proposalSha256);if(original.source.commentId!==commentId)throw new Error('owner_decision_source_is_fixed');return {duplicate:true,originalDecisionRecorded:true,externalStateRechecked:false};}
      const root=join(s.store,'workbench-owner-sources');await mkdir(root,{recursive:true,mode:0o700});const observation=await readOwnerSource(profile,body.proposalSha256,commentId,join(root,randomUUID())),dependencies:OwnerObservation[]=[];
      if(request.proposal.kind==='accept_baseline')for(const ref of a.sourceRequests(request.proposal.adoption))dependencies.push(await readOwnerSource(profile,ref.proposalSha256,ref.commentId,join(root,randomUUID())));
      return q.withOwnerTask(s.item,state.scopeId,state.target,records=>{
        assertCurrent?.(q);
        const latest=records.forScope(state.scopeId,{item:s.item,target:state.target});
        if(!latest.requests.some(r=>r.proposalSha256===body.proposalSha256))throw new Error('owner_control_proposal_outside_task');
        const prepared=records.proposal(body.proposalSha256),p=prepared.proposal;
        if(p.kind==='control'&&prepared.requestId.startsWith('workbench-control-')&&!latest.requests.find(r=>r.proposalSha256===body.proposalSha256)!.applied){
          const revision=latest.controls.find(c=>c.control===p.control)!.revision;
          if(prepared.requestId!==controlRequestId(s.item,p,revision))throw new Error('owner_control_revision_changed');
        }
        const applied=records.apply(body.proposalSha256,observation);if(p.kind==='accept_baseline'){records.baselineContents(body.proposalSha256);records.acceptedBaseline(body.proposalSha256,Object.values(p.material),[observation,...dependencies]);}return applied;
      });
    }finally{q.close();}
  }
}
