import test from 'node:test';
import assert from 'node:assert/strict';
import {writeFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {setup} from '../w3/receiver-fixture.js';
import {startWorkbench,parseWorkbenchPlan} from '../../src/workbench.js';
import {ownerDecisionText,type AuthorityProfile} from '../../src/authority-contract.js';
import {fixtureOwnerObservation} from '../../src/authority-source.js';
import {hash} from '../../src/snapshot.js';
import {page} from './github-projects-ui-fixture.js';

test('the selected project opens its exact prepared scope for local approval and records the original comment once',async t=>{
 const f=await setup(t),repository='fixture/reception',issue=7,owner=101;
 f.q.enableSupplements();f.q.reviewRecords().enable();f.q.enableCompositions();f.q.enableReceiverCorrections();
 const records=f.q.authority(),bin=join(f.root,'formal-owner-gh'),trace=join(f.root,'formal-owner-trace'),source=join(f.root,'formal-owner-source');
 await writeFile(trace,'');
 await writeFile(bin,`#!${process.execPath}
import fs from 'node:fs';
const args=process.argv.slice(2),source=${JSON.stringify(source)},id=6200000199,repo=${JSON.stringify(repository)},issue=${issue},owner=${owner};
const send=value=>process.stdout.write(JSON.stringify(value));
const url='https://github.com/'+repo+'/issues/'+issue+'#issuecomment-'+id;
fs.appendFileSync(${JSON.stringify(trace)},JSON.stringify(args)+'\\n');
if(args.includes('POST')){
 const body=JSON.parse(fs.readFileSync(args[args.indexOf('--input')+1],'utf8')).body,at=new Date().toISOString();
 const comment={id,body,node_id:'IC_scope',user:{id:owner,type:'User'},created_at:at,updated_at:at,issue_url:'https://api.github.com/repos/'+repo+'/issues/'+issue,html_url:url};
 fs.writeFileSync(source,JSON.stringify(comment),{flag:'wx'});send(comment);
}else if(args.at(-1)==='user')send({id:owner});
else if(args.at(-1).includes('?per_page='))send(fs.existsSync(source)?[JSON.parse(fs.readFileSync(source,'utf8'))]:[]);
else{
 const comment=JSON.parse(fs.readFileSync(source,'utf8'));
 if(args.includes('graphql'))send({data:{viewer:{databaseId:owner},node:{__typename:'IssueComment',id:comment.node_id,fullDatabaseId:String(id),body:comment.body,
  createdAt:comment.created_at,updatedAt:comment.updated_at,lastEditedAt:null,url,author:{__typename:'User',databaseId:owner},editor:null,issue:{number:issue,repository:{nameWithOwner:repo}}}}});
 else send(comment);
}
`,{mode:0o700});
 records.configure(Buffer.from(JSON.stringify({schemaVersion:1,kind:'tongxu-owner-source-profile',repository,issue,ownerId:owner,executorId:owner,
  sharedAccountApproval:{decisionReference:{kind:'recorded_user_decision',sha256:'a'.repeat(64)}},ghExecutable:bin,ghSha256:hash(await readFile(bin)),
  executionKind:'github',maxObservationAgeMs:300000,maxGrantDurationMs:86400000})));
 const item=f.q.status().items.find((item:{id:string})=>item.id===f.item)!,body={goals:['Keep the exact scope'],nonGoals:[],preserve:[],acceptance:['Read back the source'],constraints:[]};
 const {proposalSha256}=records.prepare('existing-formal-scope',Buffer.from(JSON.stringify({kind:'adopt_scope',scopeId:item.context.scope.id,scopeVersion:'next',previousAdoption:null,body})));
 const path=join(f.root,'formal-owner-plan.json');
 await writeFile(path,JSON.stringify({schemaVersion:1,kind:'tongxu-controlled-workbench',title:'Scope confirmation',goal:'Verify the exact original',
  sources:[{id:'formal',title:'Formal task',store:f.store,item:f.item}],ownerControls:['formal'],githubProjects:true}));
 const at=new Date().toISOString(),opens:string[]=[],account={id:owner,login:'fixture-owner'};
 let issueBody='Exact observed Issue body';
 const repo={id:1,nodeId:'R_FORMAL',full_name:repository,description:'Fixture',private:true,archived:false,defaultBranchRef:{name:'main',target:{oid:'a'.repeat(40)}},updated_at:at};
 const app=await startWorkbench(path,undefined,{ownerWindowOpen:async url=>{opens.push(url);},githubReader:async()=>({query:async op=>({
  status:200,headers:{},provenance:'gh-http-body',body:JSON.stringify({data:op==='projects'?{account:{...account,projects:{nodes:[repo],pageInfo:{hasNextPage:false,endCursor:null}}}}:
    {account,repository:{...repo,item:{id:issue+100,number:issue,title:'Exact Issue',state:'OPEN',body:issueBody,author:account,labels:{nodes:[]},updated_at:at,comments:{totalCount:0}}}}})
 })})});
 t.after(()=>app.close());
 const url=new URL(app.url),bearer='Bearer '+url.hash.slice(1);
 const request=async(path:string,authorization:string,body?:unknown)=>fetch(url.origin+path,{method:body?'POST':'GET',
  headers:{Authorization:authorization,'X-Tongxu-Account':String(owner),'X-Tongxu-Project':'1',...(body?{Origin:url.origin,'Content-Type':'application/json'}:{})},
  ...(body?{body:JSON.stringify(body)}:{})});
 assert.equal((await request('/api/github/projects',bearer)).status,200);
 const open=async()=>{const response=await request('/api/owner-control/formal/confirm-scope',bearer,{proposalSha256});
  const opened=await response.json();assert.equal(response.status,202,JSON.stringify(opened));assert.ok(!JSON.stringify(opened).includes(new URL(opens.at(-1)!).hash.slice(1)));
  return 'Owner '+new URL(opens.at(-1)!).hash.slice(1);};
 const first=await open();
 assert.equal(await readFile(trace,'utf8'),'');
 assert.equal((await request('/api/project-owner/approve',bearer,{})).status,401);
 const {preview}=await (await request('/api/project-owner',first)).json() as any;
 assert.deepEqual(preview.goals,body.goals);assert.equal(preview.proposalSha256,proposalSha256);
 issueBody='Changed while the confirmation was open';
 assert.equal((await request('/api/project-owner/approve',first,{})).status,503);
 assert.equal((await (await request('/api/project-owner',first)).json()).decision,'unresolved');
 assert.deepEqual(await (await request('/api/project-owner/approve',first,{})).json(),{accepted:false,state:'unresolved',duplicate:true});
 assert.equal(await readFile(trace,'utf8'),'');
 issueBody='Exact observed Issue body';
 const current=await open(),response=await request('/api/project-owner/approve',current,{}),result=await response.json() as any;
 assert.equal(response.status,202,JSON.stringify(result));assert.equal(result.result.adoption,proposalSha256);
 assert.equal((await (await request('/api/project-owner/approve',current,{})).json()).duplicate,true);
 assert.equal((await readFile(trace,'utf8')).split('\n').filter(line=>line.includes('"POST"')).length,1);
 assert.equal(records.forScope(item.context.scope.id,{item:f.item,target:item.candidate.targetRef}).currentAdoption,proposalSha256);
 assert.equal(records.status().intents.length,0);
 const grant={kind:'delegate',adoption:proposalSha256,roles:['receiver'],actions:['receive'],paths:[],resourceRefs:[],expiresAt:new Date(Date.now()+3600000).toISOString()};
 const preparedGrant=await request('/api/owner-control/formal/prepare',bearer,grant);
 assert.equal(preparedGrant.status,200);
 const {proposalSha256:grantSha}=await preparedGrant.json() as any;
 assert.equal((await request('/api/owner-control/formal/confirm-scope',bearer,{proposalSha256:grantSha})).status,503);
 assert.equal((await request('/api/owner-control/formal/confirm-receive',bearer,{proposalSha256:grantSha})).status,202);
 const grantToken='Owner '+new URL(opens.at(-1)!).hash.slice(1),{preview:grantPreview}=await (await request('/api/project-owner',grantToken)).json() as any;
 assert.equal(grantPreview.formalReception,true);
 assert.deepEqual(grantPreview.proposal,{...grant,targets:[item.candidate.targetRef]});
 assert.equal((await request('/api/project-owner/decline',grantToken,{})).status,200);
 const repair={...grant,roles:['implementer'],targets:[],actions:['implement','test'],projectFiles:true};
 const {proposalSha256:repairSha}=records.prepare('formal-project-repair',Buffer.from(JSON.stringify(repair)));
 assert.equal((await request('/api/owner-control/formal/confirm-receive',bearer,{proposalSha256:repairSha})).status,503);
 assert.equal((await request('/api/owner-control/formal/confirm-repair',bearer,{proposalSha256:repairSha})).status,202);
 const repairToken='Owner '+new URL(opens.at(-1)!).hash.slice(1),{preview:repairPreview}=await (await request('/api/project-owner',repairToken)).json() as any;
 assert.equal(repairPreview.formalRepair,true);assert.deepEqual(repairPreview.proposal,repair);
 assert.equal((await request('/api/project-owner/decline',repairToken,{})).status,200);
 assert.equal((await readFile(trace,'utf8')).split('\n').filter(line=>line.includes('"POST"')).length,1);
});

for(const shared of [false,true])test('workbench goal and delegation forms reuse exact Owner records; drafts, observed decisions and real permission stay distinct'+(shared?' with explicit shared account':''),async t=>{
 const f=await setup(t);f.q.enableSupplements();f.q.reviewRecords().enable();f.q.enableCompositions();f.q.enableReceiverCorrections();
 const gh=join(f.root,'fixture-gh.mjs'),trace=join(f.root,'owner-reads.txt'),comment=join(f.root,'owner-comment.json'),graph=join(f.root,'owner-graph.json');await writeFile(trace,'');
 await writeFile(gh,`#!${process.execPath}\nimport fs from 'node:fs';fs.appendFileSync(${JSON.stringify(trace)},JSON.stringify(process.argv.slice(2))+'\\n');process.stdout.write(fs.readFileSync(process.argv.includes('graphql')?${JSON.stringify(graph)}:${JSON.stringify(comment)}));\n`,{mode:0o700});
 const profile={schemaVersion:1,kind:'tongxu-owner-source-profile',repository:'fixture/reception',issue:7,ownerId:101,executorId:shared?101:202,...(shared?{sharedAccountApproval:{decisionReference:{kind:'recorded_user_decision',sha256:'d'.repeat(64)}}}:{}),ghExecutable:gh,ghSha256:hash(await readFile(gh)),executionKind:'fixture',maxObservationAgeMs:300000,maxGrantDurationMs:86400000};f.q.authority().configure(Buffer.from(JSON.stringify(profile)));
 const plan={schemaVersion:1,kind:'tongxu-controlled-workbench',title:'Explicit Owner form fixture',goal:'No real model, external Owner or adoption',sources:[{id:'selected',title:'Selected task',store:f.store,item:f.item}],ownerControls:['selected']},path=join(f.root,'owner-workbench.json');await writeFile(path,JSON.stringify(plan));
 const app=await startWorkbench(path);t.after(()=>app.close());const url=new URL(app.url),headers={Authorization:'Bearer '+url.hash.slice(1),'Content-Type':'application/json',Origin:url.origin};
 const state=async()=>await (await fetch(url.origin+'/api/state',{headers})).json() as any;
 const post=async(body:unknown,action='prepare',id='selected')=>{const r=await fetch(url.origin+'/api/owner-control/'+id+'/'+action,{method:'POST',headers,body:JSON.stringify(body)});return {status:r.status,value:await r.json() as any};};
 const before=f.q.status(),initial=await state();assert.equal(initial.mode,'bounded_owner_proposals');assert.equal(initial.ownerControls[0].currentAdoption,null);assert.deepEqual(f.q.status(),before);assert.equal(await readFile(trace,'utf8'),'');
 const body={goals:['A continues the bounded task'],nonGoals:['No production merge'],preserve:['Keep previous results'],acceptance:['Read the actual final'],constraints:['Subscription only']},request={kind:'goal',scopeVersion:'fixture-scope-next',body,previousAdoption:null,activeAdoption:null};
 const prepared=await post(request);assert.equal(prepared.status,200);const sha=prepared.value.proposalSha256;assert.equal(f.q.authority().status().scopes.length,0);assert.equal((await post(request)).value.duplicate,true);assert.equal(await readFile(trace,'utf8'),'');
 assert.equal((await post({...request,scopeId:'another'})).status,503);assert.equal((await post(request,'prepare','unselected')).status,503);
 assert.equal((await post({proposalSha256:sha,sourceUrl:'https://github.com/other/repo/issues/7#issuecomment-6200000001'},'apply')).status,503);assert.equal(await readFile(trace,'utf8'),'');
 const preparedState=await state(),ui=await page();ui.run('state='+JSON.stringify(preparedState));const view=ui.run("ownerView('goals')"),walk=(n:any):any[]=>[n,...(n.children||[]).flatMap(walk)],all=walk(view),sourceButton=all.find(n=>n.tag==='button'&&n.textContent==='核对原来源并记录');assert.ok(sourceButton);assert.equal(sourceButton.disabled,false);assert.equal(all.some(n=>String(n.textContent).includes('未证明实际操作人与执行者分离')),shared);
 if(shared){assert.equal(preparedState.ownerControls[0].ownerDistinctFromExecutor,false);assert.equal(preparedState.ownerControls[0].ownerApprovalMode,'shared_account');assert.equal(preparedState.ownerControls[0].sharedAccountDecisionReference.verification,'registered_not_rechecked');const blocked=structuredClone(preparedState);delete blocked.ownerControls[0].ownerSourceIdentityAllowed;ui.run('state='+JSON.stringify(blocked));assert.equal(walk(ui.run("ownerView('goals')")).find(n=>n.tag==='button'&&n.textContent==='核对原来源并记录').disabled,true);}
 const at=new Date().toISOString(),id=6200000001,node='IC_fixture_'+id,sourceUrl=`https://github.com/fixture/reception/issues/7#issuecomment-${id}`,text=ownerDecisionText(sha);
 const c={id,node_id:node,body:text,user:{id:101,type:'User'},created_at:at,updated_at:at,issue_url:'https://api.github.com/repos/fixture/reception/issues/7',html_url:sourceUrl},g={data:{viewer:{id:'U_fixture',databaseId:profile.executorId,login:'fixture-executor'},node:{__typename:'IssueComment',id:node,fullDatabaseId:String(id),body:text,createdAt:at,updatedAt:at,lastEditedAt:null,url:sourceUrl,author:{__typename:'User',databaseId:101},editor:null,issue:{number:7,repository:{nameWithOwner:'fixture/reception'}}}}};
 await writeFile(comment,JSON.stringify(c));await writeFile(graph,JSON.stringify(g));const applied=await post({proposalSha256:sha,sourceUrl},'apply');assert.equal(applied.status,200,JSON.stringify(applied));assert.equal(applied.value.executionKind,'fixture');const reads=await readFile(trace,'utf8');assert.equal(reads.trim().split('\n').length,2);
 assert.equal((await post({proposalSha256:sha,sourceUrl},'apply')).value.duplicate,true);assert.equal(await readFile(trace,'utf8'),reads);assert.deepEqual((await state()).ownerControls[0].currentScope.body,body);
 assert.equal((await post({...request,scopeVersion:'stale-draft'})).status,503);
 const delegate={kind:'delegate',adoption:sha,roles:['implementer'],actions:['test'],paths:['sample.js'],resourceRefs:[],expiresAt:new Date(Date.now()+3600000).toISOString()},d=await post(delegate);assert.equal(d.status,200,JSON.stringify(d));assert.equal(f.q.authority().status().intents.length,0);assert.equal((await state()).ownerControls[0].requests.length,2);
 assert.equal((await post({kind:'revoke',decision:d.value.proposalSha256})).status,503);assert.equal(await readFile(trace,'utf8'),reads);
 const sibling=f.q.authority().prepare('unselected-branch-grant',Buffer.from(JSON.stringify({...delegate,targets:['unselected-target'],paths:['sibling-secret-path'],resourceRefs:['sibling-resource']}))),otherSha=sibling.proposalSha256;
 assert.ok(!JSON.stringify(await state()).includes('sibling-secret-path'));assert.ok(!JSON.stringify(await state()).includes(otherSha));assert.equal((await post({proposalSha256:otherSha,sourceUrl},'apply')).status,503);assert.equal(await readFile(trace,'utf8'),reads);
 const otherText=ownerDecisionText(otherSha),otherComment={...c,id:id+1,node_id:node+'b',body:otherText,html_url:sourceUrl.replace(String(id),String(id+1))},otherGraph=structuredClone(g);Object.assign(otherGraph.data.node,{id:node+'b',fullDatabaseId:String(id+1),body:otherText,url:otherComment.html_url});
 f.q.authority().apply(otherSha,fixtureOwnerObservation(profile as AuthorityProfile,otherSha,id+1,Buffer.from(JSON.stringify(otherGraph)),Buffer.from(JSON.stringify(otherComment)),new Date().toISOString()));
 assert.equal((await post({kind:'revoke',decision:otherSha})).status,503);assert.ok(!JSON.stringify(await state()).includes(otherSha));
 const projectGrant={...delegate,actions:['implement','test'],projectFiles:true,targets:[],paths:[]};
 const projectSha=f.q.authority().prepare('project-files-grant',Buffer.from(JSON.stringify(projectGrant))).proposalSha256;
 const projectId=id+2,projectNode=node+'p',projectText=ownerDecisionText(projectSha),projectUrl=sourceUrl.replace(String(id),String(projectId));
 const projectComment={...c,id:projectId,node_id:projectNode,body:projectText,html_url:projectUrl},projectGraph=structuredClone(g);
 Object.assign(projectGraph.data.node,{id:projectNode,fullDatabaseId:String(projectId),body:projectText,url:projectUrl});
 f.q.authority().apply(projectSha,fixtureOwnerObservation(profile as AuthorityProfile,projectSha,projectId,Buffer.from(JSON.stringify(projectGraph)),Buffer.from(JSON.stringify(projectComment)),new Date().toISOString()));
 const authorityState=await state(),requests=authorityState.ownerControls[0].requests;
 const projectRequest=requests.find((r:any)=>r.proposalSha256===projectSha),fileRequest=requests.find((r:any)=>r.proposalSha256===d.value.proposalSha256);
 assert.equal(projectRequest.appliesTo,'project_files');assert.equal(projectRequest.applied,true);assert.deepEqual(projectRequest.proposal,projectGrant);
 assert.equal(fileRequest.appliesTo,'selected_target');assert.deepEqual(fileRequest.proposal.paths,['sample.js']);
 ui.run('state='+JSON.stringify(authorityState));
 const cards=walk(ui.run("ownerView('authority')")).filter(n=>n.tag==='details'&&n.children.some((child:any)=>child.tag==='details'));
 const projectCard=cards.find(card=>walk(card).some(n=>n.tag==='pre'&&n.textContent.includes('"projectFiles": true')));
 const fileCard=cards.find(card=>walk(card).some(n=>n.textContent==='允许路径：sample.js'));
 assert.ok(projectCard);assert.ok(fileCard);
 const projectLabels=walk(projectCard).map(n=>n.textContent);
 assert.ok(projectLabels.some(label=>label.includes('允许读写项目内普通文件')));
 assert.ok(projectLabels.includes('准备撤销此委托'));
 assert.ok(!projectLabels.some(label=>/所选目标分支|未授予文件修改|^目标分支：/.test(label)));
 assert.ok(walk(fileCard).some(n=>n.textContent==='目标分支：'+fileRequest.proposal.targets[0]));
 const sharedControl=f.q.authority().prepare('shared-stop-request',Buffer.from(JSON.stringify({kind:'control',adoption:sha,control:'investment',state:'open'})));const shown=(await state()).ownerControls[0].requests.find((r:any)=>r.proposalSha256===sharedControl.proposalSha256);assert.equal(shown.appliesTo,'whole_scope');assert.deepEqual(shown.proposal,{kind:'control',adoption:sha,control:'investment',state:'open'});
 const cross=await fetch(url.origin+'/api/owner-control/selected/prepare',{method:'POST',headers:{...headers,Origin:'https://other.example'},body:JSON.stringify(request)});assert.equal(cross.status,403);
 ui.run("ownerDrafts.delete('goals:selected')");const activeGoal=walk(ui.run("ownerView('goals')"));
 const edited=activeGoal.find(n=>n.tag==='textarea');edited.value='Draft edited under the active Owner decision';edited.oninput();
 assert.equal(ui.run("ownerDrafts.get('goals:selected').basedOn"),sha);
 assert.equal(activeGoal.find(n=>n.tag==='button'&&n.textContent==='保存目标请求').disabled,false);
 const revokeScope=f.q.authority().prepare('revoke-current-scope',Buffer.from(JSON.stringify({kind:'revoke',decision:sha}))).proposalSha256,revokeId=id+3,revokeNode=node+'r',revokeText=ownerDecisionText(revokeScope),revokeUrl=sourceUrl.replace(String(id),String(revokeId));
 const revokeComment={...c,id:revokeId,node_id:revokeNode,body:revokeText,html_url:revokeUrl},revokeGraph=structuredClone(g);Object.assign(revokeGraph.data.node,{id:revokeNode,fullDatabaseId:String(revokeId),body:revokeText,url:revokeUrl});
 f.q.authority().apply(revokeScope,fixtureOwnerObservation(profile as AuthorityProfile,revokeScope,revokeId,Buffer.from(JSON.stringify(revokeGraph)),Buffer.from(JSON.stringify(revokeComment)),new Date().toISOString()));
 const revoked=await state();assert.equal(revoked.ownerControls[0].currentAdoption,null);assert.equal(revoked.ownerControls[0].currentScope,null);assert.equal(revoked.ownerControls[0].latestAdoption,sha);
 ui.run("var staleSubmission;const sendOwnerAction=ownerAction;ownerAction=(_entry,_action,body)=>{staleSubmission=body;};");
 activeGoal.find(n=>n.tag==='form'&&n.attributes.get('aria-label')==='目标请求').onsubmit({preventDefault(){}});
 const stalePayload=JSON.parse(ui.run("JSON.stringify(staleSubmission);"));
 assert.equal(stalePayload.activeAdoption,sha);
 const stale=await post(stalePayload);
 assert.equal(stale.status,503);assert.equal(stale.value.error,'owner_scope_previous_version_changed');
 assert.deepEqual((await state()).ownerControls[0].requests,revoked.ownerControls[0].requests);
 ui.run("ownerAction=sendOwnerAction;");
 ui.run('state='+JSON.stringify(revoked));const revokedView=walk(ui.run("ownerView('goals')"));
 const save=(nodes:any[])=>nodes.find(n=>n.tag==='button'&&n.textContent==='保存目标请求');
 assert.equal(revokedView.find(n=>n.tag==='textarea').value,edited.value);assert.equal(save(revokedView).disabled,true);
 const beforeSubmit=ui.fetchCalls.length;
 revokedView.find(n=>n.tag==='form'&&n.attributes.get('aria-label')==='目标请求').onsubmit({preventDefault(){}});
 assert.equal(ui.fetchCalls.length,beforeSubmit);
 const reload=revokedView.find(n=>n.tag==='button'&&n.textContent==='载入当前目标后重新准备');assert.ok(reload);reload.onclick();
 const reloaded=walk(ui.run("ownerView('goals')"));assert.equal(save(reloaded).disabled,false);
 assert.equal(reloaded.find(n=>n.tag==='textarea').value,'');assert.equal(ui.run("ownerDrafts.get('goals:selected').basedOn"),sha);
 assert.equal((await post(delegate)).value.error,'current_adopted_scope_required');
 const next=await post({...request,scopeVersion:'fixture-after-revocation',previousAdoption:sha});assert.equal(next.status,200,JSON.stringify(next));const nextProposal=f.q.authority().proposal(next.value.proposalSha256).proposal;assert.ok(nextProposal.kind==='adopt_scope');assert.equal(nextProposal.previousAdoption,sha);assert.equal((await state()).ownerControls[0].currentAdoption,null);
 assert.throws(()=>parseWorkbenchPlan(Buffer.from(JSON.stringify({...plan,kind:'tongxu-local-workbench'}))),/invalid_workbench_controls/);
 assert.throws(()=>parseWorkbenchPlan(Buffer.from(JSON.stringify({...plan,ownerControls:['other']}))),/invalid_workbench_owner_controls/);
});
