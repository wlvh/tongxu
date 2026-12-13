import assert from 'node:assert/strict';
import type {TestContext} from 'node:test';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {scopeBodyHash,type ActionRequest} from '../../src/authority-contract.js';
import {canonical} from '../../src/comparison.js';
import {hash} from '../../src/snapshot.js';
import {resourceRequestHash,type ResourceRequest} from '../../src/resource-contract.js';
import {receiverMain} from '../../src/receiver-cli.js';
import {mergeMain} from '../../src/merge-cli.js';
import type {ManagedMergeBinding} from '../../src/merge-contract.js';
import type {formalFixture} from '../w5/formal-round-fixture.js';
import type {fixture as ledgerFixture} from '../resources/provider-fixture.js';
import {publisherFixture} from './provider-fixture.js';

type Fixture=Pick<Awaited<ReturnType<typeof formalFixture>>,'root'|'store'|'q'|'item'|'owner'>;

export async function reserve(f:Fixture,kind:'receive'|'merge',item:string,scope=f.owner.scope,resourceRefs:string[]=[],record=true){
  const {candidate,context,packet,subjectSha256}=f.q.formalReviews().currentSource(item);
  const proposal=f.owner.a.inspectRecordedDecision(scope.sha).proposal;
  assert.equal(proposal.kind,'adopt_scope');
  const action:ActionRequest={
    schemaVersion:1,scopeId:context.scope.id,scopeVersion:context.scope.version,
    scopeBodySha256:scopeBodyHash(proposal.body),repository:candidate.repository,target:candidate.targetRef,
    action:kind,item,candidate:{H:candidate.H,B:candidate.B,subjectSha256},paths:[],resourceRefs
  };
  const role=kind==='receive'?'receiver':'background',intent='delivery-'+kind+'-'+item.slice(0,16)+'-'+packet;
  const grant=await f.owner.adopt({kind:'confirm_action',adoption:scope.sha,performerRole:role,request:action,
    expiresAt:new Date(Date.now()+3600000).toISOString()});
  if(record)f.owner.a.reserveAction(intent,action,role,grant.sha,[scope.observation,grant.observation]);
  return {intent,action,authorization:grant.sha};
}

export async function receive(f:Fixture,item=f.item,scope=f.owner.scope){
  const path=join(f.root,'plan.json'),plan=JSON.parse(await readFile(path,'utf8'));
  const {intent}=await reserve(f,'receive',item,scope);
  const selected=join(f.root,'receiver-'+item+'.json');
  await writeFile(selected,canonical({...plan,item,governance:{authorityIntent:intent,resourceRequests:[]}}));
  return {run:()=>receiverMain(['run','--plan',selected]),count:async()=>(await readFile(join(f.root,'trace.txt'),'utf8')).split('\n').filter(Boolean).length};
}

export async function merge(t:TestContext,f:Fixture,operation:string,ledger?:Awaited<ReturnType<typeof ledgerFixture>>,createMerge?:(binding:ManagedMergeBinding)=>Promise<string|{commit:string;base:string;tree:string}>,repositoryId=99){
  const resource=ledger?.profile.resources[0],item=f.item;
  const {intent,action}=await reserve(f,'merge',item,f.owner.scope,resource?[resource.ref]:[]);
  const read=f.q.receiverState(operation),e=f.q.receiverEvidence(operation),c=e.manifest.candidate;
  const resources:ResourceRequest[]=ledger&&resource?[{schemaVersion:1,ledgerId:ledger.profile.ledgerId,repository:c.repository,
    operation,authorityIntent:intent,resourceRef:resource.ref,unit:resource.unit,quantity:1,role:'background',actionSha256:hash(canonical(action))}]:[];
  assert.equal(read.receiver.judgment.verdict,'ACCEPT_WITHIN_SCOPE');
  const binding:ManagedMergeBinding={schemaVersion:1,operation,item,packet:read.result.packet,
    repository:c.repository,repositoryId,pr:c.pr,H:c.H,B:c.B,targetRef:c.targetRef,T:read.result.tree,
    receptionOperation:operation,judgmentId:read.receiver.judgmentId,receptionBindingHash:read.receiver.bindingHash,
    authorityIntent:intent,resourceRequests:resources.map(resourceRequestHash),scope:{id:action.scopeId,version:action.scopeVersion,bodySha256:action.scopeBodySha256},
    arrangement:{id:e.context.arrangement.id,version:e.context.arrangement.version},subjectSha256:null,
    integrationReference:read.receiver.integrationSha256??null,method:'merge'};
  const publisher=await publisherFixture(t,binding,'normal',createMerge&&(()=>createMerge(binding))),path=join(f.root,'merge-reception.json');
  f.q.merges().configure(Buffer.from(canonical(publisher.profile)));
  await writeFile(path,canonical({binding,resources}));
  return {publisher,binding,prepare:()=>mergeMain(['prepare','--store',f.store,'--plan',path]),
    run:()=>mergeMain(['run','--store',f.store,'--operation',operation])};
}
