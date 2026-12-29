import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {QueueStore} from './queue-store.js';
import {canonical} from './comparison.js';
import {hash} from './snapshot.js';
import {regular} from './repair-workspace.js';
import {exactKeys,isAuthorityDigest,scopeBodyHash,type ActionRequest} from './authority-contract.js';
import {messageId,messagePath} from './message-contract.js';
import {freezeReceiverWorkflow,parseReceiverPlan,runReception,reconcileReception,receiverRefusal,type ReceiverPlan} from './receiver.js';
import {checkFormalReception} from './formal-delivery.js';
import {assertFormalDeliveryFile} from './formal-delivery-context.js';
import {compositionReviewProposalPrefix,controlCompositionReview,stopOriginalCompositionReview,validateCompositionReviewProfile,type CompositionReviewAction,type CompositionReviewProfile} from './composition-review-controls.js';
import {sourceTick} from './event-tick.js';
import {readOwnerSource,type OwnerObservation} from './authority-source.js';
import {prepareResourceRequest} from './resource-claims.js';
import {resourceRequestHash,type ResourceRequest} from './resource-contract.js';
import type {IssueReviewCommandControl} from './project-issue-review.js';
import {captureRoleAI,currentAIPreferences,withAIPreferences,type AIPreferenceSnapshot} from './ai-settings.js';
import type {FormalReviewControls,FormalWorkbenchProject} from './formal-review-controls.js';
type Row=Record<string,any>;
type Source={id:string;store:string;item:string};
type ReceiverSettings={template:{path:string;sha256:string};authorization:string;budgets:Array<{ledgerId:string;resourceRef:string;unit:string;quantity:number}>};
type Entry={id:string;source:string;compositionReview?:CompositionReviewProfile}&Partial<ReceiverSettings>;
type SelectedEntry={entry:Entry;source:Source;receiver?:{settings:ReceiverSettings;plan?:ReceiverPlan}};
type FormalControls=Pick<FormalReviewControls,'hasConfiguredDualReview'|'deliveryWorkCheckpoint'>;
async function receiverTemplate(ref:ReceiverSettings['template'],source:Source){
  const bytes=await regular(ref.path);
  if(hash(bytes)!==ref.sha256)throw new Error('reception_control_template_binding_invalid');
  const plan=parseReceiverPlan(bytes);
  if(plan.store!==source.store||plan.item!==source.item||plan.governance)throw new Error('reception_control_template_binding_invalid');
  return plan;
}

/** The source checker still never dispatches a model. This one explicit
 * registered action prepares an exact current packet for the existing governed
 * receiver and reads the same operation; it is not a background scheduler. */
export class ReceptionControls{
  private active=new Map<string,Promise<unknown>>();private problems=new Map<string,string>();private accepting=true;
  private reviews=new Map<string,Promise<unknown>>();private reviewProblems=new Map<string,string>();
  private reviewCommands=new Map<string,{packet:number;operation:string;control:IssueReviewCommandControl}>();
  private constructor(private path:string,private sha256:string,private entries:SelectedEntry[],private verify:()=>Promise<void>,
    private assertSelection:()=>void,private project?:FormalWorkbenchProject,private readPreferences?:()=>AIPreferenceSnapshot,private formal?:FormalControls){ }
  private static async catalog(path:string,sha256:string){
    const raw=await regular(path,128*1024),p=JSON.parse(raw.toString());
    if(hash(raw)!==sha256||!exactKeys(p,['schemaVersion','kind','entries'])||p.schemaVersion!==1||p.kind!=='tongxu-reception-controls'||!Array.isArray(p.entries)||p.entries.length>32)throw new Error('reception_controls_invalid');
    return p.entries as Entry[];
  }
  static async load(path:string,sha256:string,sources:Source[],selected?:ReadonlySet<string>,readPreferences?:()=>AIPreferenceSnapshot,formal?:FormalControls,
    verify:()=>Promise<void>=async()=>{},assertSelection:()=>void=()=>{},project?:FormalWorkbenchProject,unavailable?:ReadonlySet<string>){
    const entries=[];
    for(const e of await this.catalog(path,sha256)){
      const receiverKeys=['template','authorization','budgets'],hasReceiver=e&&receiverKeys.some(k=>Object.hasOwn(e,k));
      if(!exactKeys(e,['id','source',...(hasReceiver?receiverKeys:[]),...(e?.compositionReview!==undefined?['compositionReview']:[])])||
         !messageId(e.id)||!sources.some(s=>s.id===e.source)||!hasReceiver&&!e.compositionReview)
        throw new Error('reception_control_entry_invalid');
      if(hasReceiver&&(!e.template||!exactKeys(e.template,['path','sha256'])||!messagePath(e.template.path)||!isAuthorityDigest(e.template.sha256)||
         !isAuthorityDigest(e.authorization)||!Array.isArray(e.budgets)||e.budgets.length>16||e.budgets.some(b=>!exactKeys(b,['ledgerId','resourceRef','unit','quantity'])||
         typeof b.ledgerId!=='string'||typeof b.resourceRef!=='string'||typeof b.unit!=='string'||!Number.isSafeInteger(b.quantity)||b.quantity<1)))
        throw new Error('reception_control_entry_invalid');
      if(selected&&!selected.has(e.source))continue;
      const source=sources.find(s=>s.id===e.source)!,control:SelectedEntry={entry:e,source};
      if(hasReceiver){
        const {template,authorization,budgets}=e as ReceiverSettings;
        const plan=unavailable?.has(source.id)?undefined:await receiverTemplate(template,source);
        control.receiver={settings:{template,authorization,budgets},plan};
      }
      if(e.compositionReview!==undefined)validateCompositionReviewProfile(source,e.compositionReview);
      entries.push(control);
    }
    if(new Set(entries.map(e=>e.entry.id)).size!==entries.length)throw new Error('reception_control_duplicate_id');
    return new ReceptionControls(path,sha256,entries,verify,assertSelection,project,readPreferences,formal);
  }
  static async namedSource<T extends Source>(path:string,sha256:string,sources:T[],id:string){
    const catalog=await this.catalog(path,sha256),entries=catalog.filter(e=>e?.id===id),entry=entries[0];
    const source=entry&&sources.find(s=>s.id===entry.source);
    if(entries.length!==1||!entry||!source)throw new Error('reception_source_not_selected');
    return {entry,source,receivers:new Set(catalog.filter(row=>row?.template).map(row=>row.source))};
  }
  static async stopOriginal(path:string,sha256:string,sources:Source[],id:string,body:Row,
    project?:Pick<FormalWorkbenchProject,'account'|'repository'>,legacyProject?:FormalWorkbenchProject){
    const {entry,source}=await this.namedSource(path,sha256,sources,id);
    if(!entry.compositionReview)throw new Error('reception_source_not_selected');
    const q=await QueueStore.open(source.store);
    try{return stopOriginalCompositionReview(q,source,body,project,legacyProject);}finally{q.close();}
  }
  private selected(id:string){const value=this.entries.find(e=>e.entry.id===id);if(!value)throw new Error('reception_source_not_selected');return value;}
  private async fixed(){if(hash(await regular(this.path,128*1024))!==this.sha256)throw new Error('reception_control_catalog_changed');}
  async state(){return Promise.all(this.entries.map(async f=>{
    try{const ids=[f.source.item],snapshot=await QueueStore.observe(f.source.store,ids,[],[],ids),item=snapshot.items[0];if(!item)throw new Error('reception_source_not_found');
      const operation=snapshot.operations.filter((o:Row)=>o.item===f.source.item&&o.packet===item.currentPacket).at(-1),receiver=operation?.result?.receiver;
      const refusal=(receiver?.phase==='dispatch_registered'||receiver?.phase==='closed_unresolved'&&!receiver.invalidResult)&&
        !this.active.has(f.entry.id)?
        await receiverRefusal(f.source.store,operation.id).catch(()=>null):null;
      const review=f.entry.compositionReview&&(item.summary.composition||item.summary.actualMerge)?await this.reviewState(f.source,f.entry.id,item.currentPacket):undefined;
      const template=f.receiver&&(f.receiver.plan??=await receiverTemplate(f.receiver.settings.template,f.source));
      return {id:f.entry.id,source:f.source.id,available:true,investmentStopped:snapshot.controls.some((c:Row)=>c.scope===item.context.scope.id&&c.kind==='investment'&&c.stopped),executionKind:template?.executionKind,packet:item.currentPacket,candidate:item.candidate,eventSource:item.eventSource,phase:receiver?.phase??'not_started',operation:operation?.id??null,currentMaterialMatches:receiver?.currentMaterialMatches??null,verdict:receiver?.judgment?.verdict??null,controllerActive:this.active.has(f.entry.id),problem:this.problems.get(f.entry.id)??null,...(f.receiver?{}:{receiverEnabled:false}),...(refusal?{refusal}:{}),...(review?{review}:{})};
    }catch(error){return {id:f.entry.id,source:f.source.id,available:false,problem:error instanceof Error?error.message:'reception_unavailable',controllerActive:this.active.has(f.entry.id),...(f.receiver?{}:{receiverEnabled:false})};}
  }));}
  private async reviewState(source:Source,id:string,packet:number){
    const {requests,adoption}=await QueueStore.observeCompositionReviewOwner(source.store,source.item,compositionReviewProposalPrefix(source,this.sha256,packet));
    const request=requests.findLast(r=>r.proposal.kind==='confirm_action'&&r.proposal.adoption===adoption&&!r.revoked&&Date.parse(r.proposal.expiresAt)>Date.now());
    const bound=this.reviewCommands.get(id),command=this.reviews.has(id)&&bound?.packet===packet?bound.control.current():null;
    return {active:this.reviews.has(id),problem:this.reviewProblems.get(id)??null,adopted:!!adoption,
      ...(command&&bound?{nativeCommand:{...command,operation:bound.operation}}:{}),
      proposal:request?{sha256:request.proposalSha256,comment:request.ownerComment,applied:request.applied}:null};
  }
  async answerReviewCommand(id:string,body:Row){
    const {expectedPacket,operation,sha256,decision}=body??{};
    if(!exactKeys(body,['expectedPacket','operation','sha256','decision'])||!Number.isSafeInteger(expectedPacket)||
       !messageId(operation)||!isAuthorityDigest(sha256)||!['accept','decline'].includes(decision))
      throw new Error('native_command_approval_changed');
    const {source}=this.selected(id);
    await this.verify();
    await this.fixed();
    this.assertSelection();
    const bound=this.reviewCommands.get(id);
    if(!this.accepting||!this.reviews.has(id)||!bound||bound.packet!==expectedPacket||bound.operation!==operation||
       bound.control.current()?.sha256!==sha256)throw new Error('native_command_approval_changed');
    const q=await QueueStore.open(source.store);
    try{
      const current=q.compositionReviewState(source.item,expectedPacket);
      if(current?.record.operation!==operation||current.stopped||current.result)
        throw new Error('native_command_approval_changed');
      await bound.control.decide(sha256,decision);
      return {operation,sha256,decision,newModelInputs:0};
    }finally{q.close();}
  }
  async review(id:string,action:CompositionReviewAction,body:Row){
    await this.fixed();
    const {source,entry:{compositionReview:profile}}=this.selected(id);
    if(!profile)throw new Error('formal_composition_review_not_configured');
    const restriction=(this.readPreferences?.()??currentAIPreferences())?.nativeExecution;
    const checkDispatch=()=>{
      if(restriction&&restriction!=='inherit')throw new Error('project_review_native_restriction_unsupported');
    };
    if(action==='start')checkDispatch();
    const admit=()=>{if(!this.accepting)throw new Error('reception_controls_closing');this.assertSelection();};
    const q=await QueueStore.open(source.store);let handedOff=false;
    try{
      return await controlCompositionReview(q,{source,profile,catalog:this.sha256,project:this.project,admit,fixed:async()=>{await this.verify();await this.fixed();},
        checkDispatch,
        onNativeCommand:(binding,control)=>{this.reviewCommands.set(id,{...binding,control});},
        refresh:(queue,packet)=>this.refreshSources(queue,source.item,packet).then(()=>{}),
        assertFixed:()=>{assertFormalDeliveryFile({path:this.path,sha256:this.sha256});}},action,body,run=>{
        admit();
        if(this.reviews.has(id))return {controllerActive:true,duplicate:true,registrationIsNotDispatch:true};
        handedOff=true;this.reviewProblems.delete(id);
        const work=run().catch(error=>{this.reviewProblems.set(id,error instanceof Error?error.message:'formal_composition_review_unknown');})
          .finally(()=>{q.close();this.reviews.delete(id);this.reviewCommands.delete(id);});
        this.reviews.set(id,work);
        return {controllerActive:true,registrationIsNotDispatch:true};
      });
    }finally{if(!handedOff)q.close();}
  }
  private async refreshSources(q:QueueStore,item:string,packet?:number){
    const stores=q.compositionReceptionSources(item,packet);
    if(!stores)return sourceTick(q.directory,false,{items:[item],prs:[q.formalDeliveryAnchor(item).pr]});
    let sourcesChecked=0;
    for(const {store,items,prs} of stores){
      const original=store===q.directory?q:await QueueStore.open(store);
      try{original.events().configuration();}
      catch(error){if((error as Error).message==='bounded_event_source_not_configured')continue;throw error;}
      finally{if(original!==q)original.close();}
      await sourceTick(store,false,{items,prs});
      sourcesChecked++;
    }
    return {sourcesChecked};
  }
  async check(id:string){
    if(!this.accepting)throw new Error('reception_controls_closing');
    await this.fixed();
    const f=this.selected(id),q=await QueueStore.open(f.source.store);
    try{
      const result=await this.refreshSources(q,f.source.item);
      return {...result,newModelInputs:0,meaning:'source_observation_not_reception'};
    }finally{q.close();}
  }
  async begin(id:string,body:Row){
    if(!this.accepting||!exactKeys(body,['expectedPacket'])||!Number.isSafeInteger(body.expectedPacket)||body.expectedPacket<1)throw new Error('reception_request_invalid');
    await this.fixed();if(!this.accepting)throw new Error('reception_controls_closing');
    if(!this.selected(id).receiver)throw new Error('reception_not_configured');
    if(this.active.has(id))return {id,controllerActive:true,duplicate:true};
    this.problems.delete(id);const work=this.execute(id,body.expectedPacket);this.active.set(id,work);work.catch(error=>this.problems.set(id,error instanceof Error?error.message:'reception_unknown')).finally(()=>this.active.delete(id));return {id,controllerActive:true,registrationIsNotDispatch:true};
  }
  private async execute(id:string,expectedPacket:number){
    const f=this.selected(id);await this.fixed();
    if(!f.receiver)throw new Error('reception_not_configured');
    const {authorization,budgets}=f.receiver.settings,template=f.receiver.plan??=await receiverTemplate(f.receiver.settings.template,f.source);
    const q=await QueueStore.open(f.source.store);try{
      const selected=[f.source.item],snapshot=()=>q.status([],[],[],selected);
      const before=snapshot(),original=before.operations.find((o:Row)=>o.packet===expectedPacket);
      let item=before.items[0];if(!item||item.currentPacket!==expectedPacket)throw new Error('reception_material_changed_refresh_required');
      if(item.summary.actualMerge&&this.project&&q.actualMergeReviewSubject(f.source.item,expectedPacket)?.repositoryId!==this.project.repository)
        throw new Error('formal_composition_review_repository_changed');
      if(original?.result?.receiver)return await reconcileReception(f.source.store,original.id);
      const prepared=before.operations.some((operation:Row)=>operation.packet===expectedPacket&&q.receiverPreparedPlan(operation.id));
      const preferences=prepared?undefined:this.readPreferences?.()??currentAIPreferences(['receiver']);
      if(preferences?.nativeExecution&&preferences.nativeExecution!=='inherit')
        throw new Error('receiver_native_restriction_unsupported');
      await this.refreshSources(q,f.source.item,expectedPacket);item=snapshot().items[0];if(!item||item.currentPacket!==expectedPacket)throw new Error('reception_material_changed_refresh_required');
      const composition=item.summary.composition;
      if(composition&&(template.schemaVersion!==2||!template.memberSources||template.memberSources.length!==composition.subject.members.length||
         template.memberSources.some((source,i)=>source.manifestHash!==composition.subject.members[i].manifestHash)))
        throw new Error('reception_control_template_binding_invalid');
      if(composition||item.summary.actualMerge){
        const current=await checkFormalReception(q,f.source.item,expectedPacket,template.executionKind,template.objects);
        current?.assertCurrent();
      }else if(!q.formalDeliveryReview(f.source.item,expectedPacket,template.executionKind)&&
        await this.formal?.hasConfiguredDualReview(f.source.store,f.source.item))
        throw new Error('formal_delivery_review_required');
      const a=q.authority(),profile=a.configuration().profile,observations:OwnerObservation[]=[],directory=join(f.source.store,'normal-reception-sources',randomUUID());await mkdir(directory,{recursive:true,mode:0o700});
      for(const ref of a.sourceRequests(authorization))observations.push(await readOwnerSource(profile,ref.proposalSha256,ref.commentId,join(directory,ref.proposalSha256)));
      const adoption=a.inspectRecordedDecision(authorization).proposal;if(!('adoption' in adoption))throw new Error('reception_exact_authorization_required');
      const scope=a.inspectRecordedDecision(adoption.adoption).proposal;if(scope.kind!=='adopt_scope')throw new Error('reception_scope_adoption_required');
      const intent='normal-reception-'+hash(canonical([this.sha256,f.source.item,expectedPacket])).slice(0,44),candidate=item.candidate;
      const action:ActionRequest={schemaVersion:1,scopeId:item.context.scope.id,scopeVersion:item.context.scope.version,scopeBodySha256:scopeBodyHash(scope.body),repository:candidate.repository,target:candidate.targetRef,action:'receive',item:f.source.item,candidate:{H:candidate.H,B:candidate.B,subjectSha256:composition?.sha256??null},paths:[],resourceRefs:budgets.map(b=>b.resourceRef)};
      if(snapshot().items[0]?.currentPacket!==expectedPacket)throw new Error('reception_material_changed_refresh_required');
      a.reserveAction(intent,action,'receiver',authorization,observations);
      const begun=q.begin(f.source.item,'normal-independent-reception');if(begun.blocked)throw new Error(begun.blocked.join(', '));
      const current=q.receiverState(begun.operation);if(current.currentPacket!==expectedPacket)throw new Error('reception_material_changed_refresh_required');if(current.receiver)return await reconcileReception(f.source.store,begun.operation);q.evaluate(begun.operation);
      const requests:ResourceRequest[]=budgets.map(b=>({schemaVersion:1,ledgerId:b.ledgerId,repository:candidate.repository,operation:begun.operation,authorityIntent:intent,resourceRef:b.resourceRef,unit:b.unit,quantity:b.quantity,role:'receiver',actionSha256:hash(canonical(action))}));
      const base:ReceiverPlan={...template,governance:{authorityIntent:intent,resourceRequests:requests.map(resourceRequestHash)}},planPath=join(f.source.store,'normal-reception-'+begun.operation+'.json');
      const validateFixed=(bytes:Buffer)=>{const saved=parseReceiverPlan(bytes),{ai:oldAI,workflowRevision:oldRevision,workflowPrompt:oldPrompt,nativeProject:oldNative,...oldBase}=saved,{ai:templateAI,workflowRevision:templateRevision,workflowPrompt:templatePrompt,nativeProject:templateNative,...expected}=base;if(canonical(oldBase)!==canonical(expected)||oldRevision&&!oldPrompt)throw new Error('reception_original_plan_changed');};
      let bytes=q.receiverPreparedPlan(begun.operation),file:Buffer|undefined;
      try{file=await regular(planPath);}catch(error:any){if(error.code!=='ENOENT')throw error;}
      if(bytes){validateFixed(bytes);if(file&&hash(file)!==hash(bytes))throw new Error('reception_original_plan_changed');}
      else{
        if(file)throw new Error('reception_original_plan_binding_missing');
        const capture=()=>{const selected=captureRoleAI(['receiver'],candidate.repository);if(!selected.receiver)return undefined;const snapshot=currentAIPreferences(['receiver'])!,scope=snapshot.scope;return {revision:snapshot.revision,scope:{account:{id:scope.account.id},repository:{id:scope.repository.id,nodeId:scope.repository.nodeId,fullName:scope.repository.fullName}},roles:{receiver:selected.receiver}};};
        const ai=preferences?withAIPreferences(preferences,capture):capture(),plan=await freezeReceiverWorkflow({...base,...(ai?{ai}:{})},q,expectedPacket);bytes=Buffer.from(canonical(plan));parseReceiverPlan(bytes);
      }
      a.enableGovernedReceiver();
      for(const request of requests)await prepareResourceRequest(f.source.store,Buffer.from(canonical(request)),'receiver');
      observations.length=0;const latest=join(directory,'current');await mkdir(latest,{mode:0o700});
      for(const ref of a.sourceRequests(authorization))observations.push(await readOwnerSource(profile,ref.proposalSha256,ref.commentId,join(latest,ref.proposalSha256)));
      q.receiverResourceAdmission(begun.operation,bytes,observations);
      // Bind the exact choice in the original queue before publishing its plan
      // file. A missing file can be restored only from that registered blob.
      if(!file)try{await writeFile(planPath,bytes,{flag:'wx',mode:0o600});}catch(error:any){if(error.code!=='EEXIST'||hash(await regular(planPath))!==hash(bytes))throw new Error('reception_original_plan_changed');}
      return await runReception(planPath,this.formal?.deliveryWorkCheckpoint.bind(this.formal));
    }finally{q.close();}
  }
  async drain(){this.accepting=false;await Promise.allSettled([...this.active.values(),...this.reviews.values()]);}
}
