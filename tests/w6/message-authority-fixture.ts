import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { hash } from '../../src/snapshot.js';
import { ownerDecisionText,scopeBodyHash,type AuthorityProfile,type ActionRequest,type ScopeBody } from '../../src/authority-contract.js';
import { fixtureOwnerObservation,readOwnerSource } from '../../src/authority-source.js';
import { messagePlanId } from '../../src/message-contract.js';
import type { messageFixture } from './message-fixture.js';
const bytes=(x:unknown)=>Buffer.from(JSON.stringify(x));
export async function messageAuthority(f:Awaited<ReturnType<typeof messageFixture>>,nativeQueue=false,sharedAccount=false,
  body:ScopeBody={goals:['Fixture addressed readonly discussion'],nonGoals:['No production approval'],preserve:['original messages'],acceptance:['Exact delivery and source receipts'],constraints:['No write or merge']},maxObservationAgeMs=300000){
  const item=f.q.status().items.find((i:any)=>i.id===f.item),repository=item.candidate.repository;
  f.q.enableSupplements();f.q.reviewRecords().enable();f.q.enableCompositions();f.q.enableReceiverCorrections();const records:Record<string,any>={},sourcePath=join(f.root,'message-owner-originals.json'),exe=join(f.root,'message-owner-fixture.mjs');
  const code=`#!${process.execPath}\nimport fs from'node:fs';const args=process.argv.slice(2),r=JSON.parse(fs.readFileSync(${JSON.stringify(sourcePath)},'utf8'));if(r.transport==='tls'){console.error('Get "https://api.github.com/'+args.at(-1)+'": net/http: TLS handshake timeout');process.exit(1);}if(args.includes('graphql')){const id=args.find(v=>v.startsWith('id=')).slice(3);console.log(JSON.stringify(Object.values(r).find(x=>x.comment.node_id===id).graph));}else console.log(JSON.stringify(r[args.at(-1).split('/').at(-1)].comment));`;
  await writeFile(exe,code,{mode:0o700});const profile:AuthorityProfile={schemaVersion:1,kind:'tongxu-owner-source-profile',repository,issue:8,ownerId:101,executorId:sharedAccount?101:202,...(sharedAccount?{sharedAccountApproval:{decisionReference:{kind:'recorded_user_decision' as const,sha256:'d'.repeat(64)}}}:{}),ghExecutable:exe,ghSha256:hash(code),executionKind:nativeQueue?'github':'fixture',maxObservationAgeMs,maxGrantDurationMs:86400000},a=f.q.authority();a.configure(bytes(profile));let index=7200000000;
  async function publish(sha:string){const id=++index,text=ownerDecisionText(sha),at=new Date().toISOString(),node='IC_message_'+id,url=`https://github.com/${repository}/issues/8#issuecomment-${id}`;
    const comment={id,node_id:node,body:text,user:{id:101,type:'User'},created_at:at,updated_at:at,issue_url:`https://api.github.com/repos/${repository}/issues/8`,html_url:url},graph={data:{viewer:{databaseId:profile.executorId},node:{__typename:'IssueComment',id:node,fullDatabaseId:String(id),author:{__typename:'User',databaseId:101},editor:null,lastEditedAt:null,body:text,createdAt:at,updatedAt:at,url,issue:{number:8,repository:{nameWithOwner:repository}}}}};
    records[id]={comment,graph};await writeFile(sourcePath,bytes(records));return {id,url,at,comment,graph};
  }
  async function adopt(value:any){const p=a.prepare('message-proposal-'+(index+1),bytes(value)),sha=p.proposalSha256;
    const {id,at,comment,graph}=await publish(sha);
    const observation=nativeQueue?await readOwnerSource(profile,sha,id,join(f.root,'explicit-local-owner-source-'+id)):fixtureOwnerObservation(profile,sha,id,bytes(graph),bytes(comment),at),dependencies=value.kind==='delivery_outcome'?a.sourceRequests(value.adoption).map(ref=>{const r=records[ref.commentId];return fixtureOwnerObservation(profile,ref.proposalSha256,ref.commentId,bytes(r.graph),bytes(r.comment),new Date().toISOString());}):[];a.apply(sha,observation,dependencies);return {sha,observation,id};
  }
  const scope=await adopt({kind:'adopt_scope',scopeId:item.context.scope.id,scopeVersion:item.context.scope.version,body,previousAdoption:null});
  f.plan.authorityIntent='bounded-messages';await f.write();const request:ActionRequest={schemaVersion:1,scopeId:item.context.scope.id,scopeVersion:item.context.scope.version,scopeBodySha256:scopeBodyHash(body),repository,target:item.candidate.targetRef,action:'coordinate',item:f.item,candidate:{H:item.candidate.H,B:item.candidate.B,subjectSha256:null},paths:[],resourceRefs:(f.plan.resourceBudget??[]).map(r=>r.resourceRef),payloadSha256:messagePlanId(f.plan)};
  const confirmed=await adopt({kind:'confirm_action',adoption:scope.sha,performerRole:'coordinator',request,expiresAt:new Date(Date.now()+3600000).toISOString()});a.reserveAction(f.plan.authorityIntent,request,'coordinator',confirmed.sha,[scope.observation,confirmed.observation]);return {a,scope,confirmed,request,adopt,publish,sourcePath,records};
}
