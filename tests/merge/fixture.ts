import type test from 'node:test';
import { join,basename } from 'node:path';
import { writeFileSync } from 'node:fs';
import {cp,mkdir,rm,writeFile} from 'node:fs/promises';
import { setup } from '../w3/receiver-fixture.js';
import { runReception } from '../../src/receiver.js';
import { fixture as ledgerFixture } from '../resources/provider-fixture.js';
import { publisherFixture,type FixtureMerge } from './provider-fixture.js';
import type {QueueStore} from '../../src/queue-store.js';
import { hash } from '../../src/snapshot.js';
import { ownerDecisionText,scopeBodyHash,actionHash,type AuthorityProfile,type ActionRequest } from '../../src/authority-contract.js';
import { fixtureOwnerObservation } from '../../src/authority-source.js';
import { readOwnerSource } from '../../src/authority-source.js';
import { randomUUID } from 'node:crypto';
import { resourceRequestHash,type ResourceRequest } from '../../src/resource-contract.js';
import type { ManagedMergeBinding } from '../../src/merge-contract.js';
import { prepareManagedMerge } from '../../src/managed-merge.js';
import type { MergeProfile } from '../../src/merge-provider.js';

const bytes=(x:unknown)=>Buffer.from(JSON.stringify(x));let commentId=7200000000;
type MergeFixtureOptions={emptyBudget?:boolean;configurePublisher?:boolean;prepareMerge?:boolean};
export async function ready(t:test.TestContext,mode='normal',credentialKind?:MergeProfile['credentialKind'],sharedAccount=false,options:MergeFixtureOptions={}){
  const evidence=process.env.TONGXU_MERGE_TEST_EVIDENCE;
  const f=await setup(t,'complete',1,!evidence);
  let prepared:Awaited<ReturnType<typeof readyFromReception>>|undefined;
  if(evidence)t.after(async()=>{
    await mkdir(evidence,{recursive:true,mode:0o700});
    const destination=join(evidence,basename(f.root));
    await cp(f.root,destination,{recursive:true});
    if(prepared){
      await cp(prepared.publisher.root,join(destination,'publisher-originals'),{recursive:true});
      await writeFile(join(destination,'provider-observations.json'),JSON.stringify({requests:prepared.publisher.requests,publication:prepared.publisher.state(),resources:prepared.ledger.state()},null,2));
    }
    await rm(f.root,{recursive:true,force:true});
  });
  const received=await runReception(f.path);
  prepared=await readyFromReception(t,f,received,mode,undefined,credentialKind,sharedAccount,options);
  return prepared;
}
export async function readyFromReception(t:test.TestContext,f:Awaited<ReturnType<typeof setup>>,received:any,mode='normal',actualFixtureMerge?:FixtureMerge,credentialKind?:MergeProfile['credentialKind'],sharedAccount=false,options:MergeFixtureOptions={}){
  const operation=received.operation;
  f.q.enableSupplements();f.q.reviewRecords().enable();f.q.enableCompositions();f.q.enableReceiverCorrections();
  const sources:Record<string,any>={},sourcePath=join(f.root,'owner-provider-data.json'),exe=join(f.root,'owner-provider.mjs');
  const issue={number:7,body:'Exercise explicit fixture managed merge on the actual tree.',html_url:'https://github.com/fixture/reception/issues/7'};
  const code=`#!${process.execPath}\nimport fs from 'node:fs';const args=process.argv.slice(2),data=JSON.parse(fs.readFileSync(${JSON.stringify(sourcePath)},'utf8'));if(args.includes('graphql')){const node=args.find(x=>x.startsWith('id=')).slice(3);console.log(JSON.stringify(Object.values(data).find(x=>x.comment.node_id===node).graph));}else if(args.at(-1)==='repos/fixture/reception/issues/7')process.stdout.write('HTTP/2 200 Fixture\\r\\ncontent-type: application/json\\r\\n\\r\\n'+JSON.stringify(${JSON.stringify(issue)}));else console.log(JSON.stringify(data[args.at(-1).split('/').at(-1)].comment));`;
  writeFileSync(exe,code,{mode:0o700});
  const profile:AuthorityProfile={schemaVersion:1,kind:'tongxu-owner-source-profile',repository:'fixture/reception',issue:7,ownerId:11,executorId:sharedAccount?11:22,ghExecutable:exe,ghSha256:hash(code),executionKind:'fixture',maxObservationAgeMs:300000,maxGrantDurationMs:86400000,...(sharedAccount?{sharedAccountApproval:{decisionReference:{kind:'recorded_user_decision' as const,sha256:'a'.repeat(64)}}}:{})};
  const a=f.q.authority();a.configure(bytes(profile));
  function publishOwner(sha:string){const id=++commentId,body=ownerDecisionText(sha),at=new Date().toISOString(),url=`https://github.com/fixture/reception/issues/7#issuecomment-${id}`,nodeId='IC_fixture_'+id;
    const comment={id,node_id:nodeId,user:{id:11,type:'User'},body,created_at:at,updated_at:at,issue_url:'https://api.github.com/repos/fixture/reception/issues/7',html_url:url};
    const graph={data:{viewer:{databaseId:profile.executorId},node:{__typename:'IssueComment',id:nodeId,fullDatabaseId:String(id),author:{__typename:'User',databaseId:11},editor:null,lastEditedAt:null,body,createdAt:at,updatedAt:at,url,issue:{number:7,repository:{nameWithOwner:'fixture/reception'}}}}};
    sources[id]={graph,comment};writeFileSync(sourcePath,bytes(sources));return {url,observation:fixtureOwnerObservation(profile,sha,id,bytes(graph),bytes(comment),at)};
  }
  function adopt(p:any,authority=a){
    const {proposalSha256:sha}=authority.prepare('merge-proposal-'+randomUUID(),bytes(p)),{observation}=publishOwner(sha);
    authority.apply(sha,observation);return {sha,observation};
  }
  const ledger=await ledgerFixture(t),r=f.q.receiverState(operation),e=f.q.receiverEvidence(operation),body={goals:['Exercise explicit fixture managed merge'],nonGoals:['No real GitHub update'],preserve:[],acceptance:['Exact original request and actual tree'],constraints:['No personal credential fallback']};
  if(!options.emptyBudget)f.q.resources().configure(bytes(ledger.profile));
  const scope=adopt({kind:'adopt_scope',scopeId:e.context.scope.id,scopeVersion:e.context.scope.version,body,previousAdoption:null});
  const c=e.manifest.candidate,action:ActionRequest={schemaVersion:1,scopeId:e.context.scope.id,scopeVersion:e.context.scope.version,scopeBodySha256:scopeBodyHash(body),repository:c.repository,target:c.targetRef,action:'merge',item:f.item,candidate:{H:c.H,B:c.B,subjectSha256:null},paths:[],resourceRefs:options.emptyBudget?[]:['existing-fixture-slot']};
  const confirmation=adopt({kind:'confirm_action',adoption:scope.sha,performerRole:'background',request:action,expiresAt:new Date(Date.now()+3600000).toISOString()}),observations=[scope.observation,confirmation.observation],intent='fixture-managed-merge';a.reserveAction(intent,action,'background',confirmation.sha,observations);
  const request:ResourceRequest={schemaVersion:1,ledgerId:ledger.profile.ledgerId,repository:c.repository,operation,authorityIntent:intent,resourceRef:'existing-fixture-slot',unit:'fixture-task',quantity:1,role:'background',actionSha256:actionHash(action)};
  const binding:ManagedMergeBinding={schemaVersion:1,operation,item:f.item,packet:r.result.packet,repository:c.repository,repositoryId:99,pr:c.pr,H:c.H,B:c.B,targetRef:c.targetRef,T:r.result.tree,receptionOperation:operation,judgmentId:r.receiver.judgmentId,receptionBindingHash:r.receiver.bindingHash,authorityIntent:intent,resourceRequests:options.emptyBudget?[]:[resourceRequestHash(request)],scope:{id:action.scopeId,version:action.scopeVersion,bodySha256:action.scopeBodySha256},arrangement:{id:e.context.arrangement.id,version:e.context.arrangement.version},subjectSha256:null,integrationReference:r.receiver.integrationSha256??null,method:'merge'};
  const publisher=await publisherFixture(t,binding,mode,actualFixtureMerge,credentialKind,sharedAccount?11:33,sharedAccount?11:44);
  if(sharedAccount)publisher.profile.sharedAccountPublisher={decisionReference:{kind:'recorded_user_decision',sha256:'b'.repeat(64)}};
  if(options.configurePublisher!==false)f.q.merges().configure(bytes(publisher.profile));
  const plan=bytes({binding,resources:options.emptyBudget?[]:[request]});if(options.prepareMerge!==false)await prepareManagedMerge(f.store,plan);
  const fresh=async()=>{const values=[];for(const ref of a.sourceRequests(confirmation.sha))values.push(await readOwnerSource(profile,ref.proposalSha256,ref.commentId,join(f.root,'fresh-owner-'+randomUUID())));return values;};
  const adoptScopeFor=(queue:QueueStore)=>{
    const authority=queue.authority();authority.configure(bytes(profile));
    return adopt({kind:'adopt_scope',scopeId:e.context.scope.id,scopeVersion:e.context.scope.version,body,previousAdoption:null},authority);
  };
  return {...f,receiverPlan:f.plan,operation,binding,request,action,publisher,ledger,a,scope,confirmation,adopt,adoptScopeFor,publishOwner,issue,observations,sourcePath,plan,fresh};
}

/** Explicit API/credential-class fixtures; not real deployment identity proof. */
export function rulesetOnly(f:Awaited<ReturnType<typeof ready>>){
  const {publisher:p,binding:b}=f,root='/repos/'+b.repository;
  const protection=`${root}/branches/${encodeURIComponent(b.targetRef)}/protection`,administration=`${root}/actions/permissions`,rules=`${root}/rules/branches/${encodeURIComponent(b.targetRef)}?per_page=100&page=1`;
  p.setReply(protection,{message:'Branch not protected'},404);
  p.setReply(administration,{enabled:false});
  p.setReply(rules,[{type:'pull_request',ruleset_id:7,parameters:{required_approving_review_count:0,require_extra_approval_for_unattributed_changes:true}},{type:'deletion',ruleset_id:7},{type:'non_fast_forward',ruleset_id:7}]);
  return {protection,administration,rules};
}
