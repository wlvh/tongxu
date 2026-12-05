import type test from 'node:test';
import fs from 'node:fs';
import { mkdtemp,realpath,writeFile,readFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hash } from '../../src/snapshot.js';
import type { EventProfile } from '../../src/event-contract.js';

function withSourceState<T>(file:string,update:(state:any)=>T):T{
  const lock=file+'.lock',until=Date.now()+1000;
  for(;;){
    try{fs.mkdirSync(lock,{mode:0o700});break;}
    catch(error){
      if((error as NodeJS.ErrnoException).code!=='EEXIST'||Date.now()>=until)throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,5);
    }
  }
  try{
    const state=JSON.parse(fs.readFileSync(file,'utf8'));
    const value=update(state),temporary=file+'.'+process.pid+'.tmp';
    fs.writeFileSync(temporary,JSON.stringify(state),{mode:0o600});
    fs.renameSync(temporary,file);
    return value;
  }finally{fs.rmdirSync(lock);}
}

export async function sourceFixture(t:test.TestContext,repository='fixture/events',keepOriginalsOnFailure=false,pr=1,repositoryId=12){
  const root=await mkdtemp(join(await realpath(tmpdir()),'tongxu-event-source-fixture-'));
  t.after(async()=>{
    if(!keepOriginalsOnFailure||('passed' in t&&t.passed===true))await rm(root,{recursive:true,force:true});
    else t.diagnostic('Source fixture originals: '+root);
  });
  const statePath=join(root,'source.json'),exe=join(root,'gh-source.mjs');
  const state={H:'a'.repeat(40),B:'b'.repeat(40),target:'main',body:null,updatedAt:'2026-10-20T00:00:00Z',comments:[],inline:[],reviews:[],checks:[],statuses:[],mode:'normal',prReads:0,requests:[]};await writeFile(statePath,JSON.stringify(state),{mode:0o600});
  const source=`#!${process.execPath}\nimport fs from 'node:fs';
const hold=${JSON.stringify(statePath+'.hold-pull')};
if(process.argv.at(-1)===${JSON.stringify('repos/'+repository+'/pulls/'+pr)}&&fs.existsSync(hold)){
 fs.writeFileSync(hold+'.waiting','reading PR');
 const deadline=Date.now()+15000;
 while(fs.existsSync(hold)&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,25));
}
const withSourceState=${withSourceState.toString()};withSourceState(${JSON.stringify(statePath)},s=>{
const args=process.argv.slice(2),path=args.at(-1),method=args[args.indexOf('--method')+1];s.requests.push({path,method,env:Object.keys(process.env)});const prefix=${JSON.stringify('repos/'+repository)},pr=${JSON.stringify(pr)},repoId=${JSON.stringify(repositoryId)};let status=200,value,link='';
if(method==='POST'&&path==='graphql'){
const {query,variables:v}=JSON.parse(fs.readFileSync(0,'utf8'));
if(!query.startsWith('query TongxuCandidateStart(')||v.owner+'/'+v.name!==prefix.slice(6)||v.pr!==pr||!v.target.startsWith('refs/heads/'))throw new Error('fixture unknown read query');
const page=nodes=>({nodes,totalCount:nodes.length,pageInfo:{hasNextPage:false,hasPreviousPage:false}});
const actor=r=>({databaseId:r.id,body:r.body,author:{databaseId:r.user?.id}});
const issue=s.related?.[prefix+'/issues/'+v.issue];
const threads=s.inline.map(r=>({id:'thread-'+r.id,comments:page([{...actor(r),path:r.path,line:r.line??null,outdated:r.line==null,commit:{oid:r.commit_id}}])}));
const graphRepository={databaseId:repoId,nameWithOwner:s.reportedRepo??prefix.slice(6),target:v.target==='refs/heads/'+s.target?{name:s.target,prefix:'refs/heads/',target:{oid:s.B}}:null,
issue:issue?{databaseId:issue.id,number:issue.number,body:issue.body,url:issue.html_url}:null,pull:{databaseId:100+pr,number:pr,body:s.body??'',state:(s.prState??'open').toUpperCase(),isDraft:false,headRefOid:s.H,baseRefOid:s.B,baseRefName:s.target,baseRepository:{databaseId:repoId},
comments:page(s.comments.map(actor)),reviews:page(s.reviews.map(r=>({...actor(r),state:r.state,commit:{oid:r.commit_id}}))),reviewThreads:page(threads)}};
if(s.mode==='forbidden-comments'){value={errors:[{message:'fixture denied'}],data:{repository:graphRepository}};}
else if(s.mode==='bad-pagination'){graphRepository.pull.reviews.pageInfo.hasNextPage=true;value={data:{repository:graphRepository}};}
else if(s.mode==='missing-thread-count'){delete graphRepository.pull.reviewThreads.totalCount;value={data:{repository:graphRepository}};}
else value={data:{repository:graphRepository}};
}
else if(method!=='GET')throw new Error('fixture mutation forbidden');
else if(path===prefix)value={id:repoId,full_name:s.reportedRepo??${JSON.stringify(repository)}};
else if(path===prefix+'/pulls/'+pr){s.prReads++;if(s.mode==='missing-response'||s.mode==='opening-eof'&&s.prReads===1){process.stderr.write('Explicit fixture transport EOF');process.exitCode=1;return;}value={id:100+pr,number:pr,body:s.body,state:s.prState??'open',...(s.mergeCommit?{merged:true,merge_commit_sha:s.mergeCommit}:{}),draft:false,comments:s.comments.length,review_comments:s.inline.length,updated_at:s.updatedAt,html_url:'https://github.com/'+prefix.slice(6)+'/pull/'+pr,head:{sha:s.H,ref:'fixture-pr-'+pr,repo:{id:repoId,full_name:prefix.slice(6)}},base:{sha:'0'.repeat(40),ref:s.target,repo:{id:repoId,full_name:s.reportedRepo??${JSON.stringify(repository)}}}};if(s.mode==='move-during-read'&&s.prReads%2===1)s.H='c'.repeat(40);}
else if(s.related&&s.related[path])value=s.related[path];
else if(path===prefix+'/git/ref/heads/'+encodeURIComponent(s.target)){
 s.targetReads=(s.targetReads??0)+1;
 if(s.mode==='separate-eofs'&&s.targetReads===2){process.stderr.write('Explicit fixture closing target EOF');process.exitCode=1;return;}
 value={ref:'refs/heads/'+s.target,object:{type:'commit',sha:s.B}};
}
else {
 const url=new URL('https://api.github.com/'+path),page=Number(url.searchParams.get('page')),kind=path.includes('/check-runs?')?'checks':path.includes('/statuses?')?'statuses':path.includes('/reviews?')?'reviews':path.includes('/pulls/'+pr+'/comments?')?'inline':path.includes('/issues/'+pr+'/comments?')?'comments':null;
 if(kind==='statuses'&&['statuses-eof','statuses-eof-twice','statuses-eof-moving-head'].includes(s.mode)){
  s.statusReads=(s.statusReads??0)+1;
  if(s.statusReads===1||s.mode==='statuses-eof-twice'){
   if(s.mode==='statuses-eof-moving-head')s.H='c'.repeat(40);
   process.stderr.write('Explicit fixture statuses EOF');process.exitCode=1;return;
  }
 }
 if(kind==='reviews'&&s.mode==='separate-eofs'){
  s.reviewReads=(s.reviewReads??0)+1;
  if(s.reviewReads===1){process.stderr.write('Explicit fixture reviews EOF');process.exitCode=1;return;}
 }
 if(!kind){status=404;value={message:'fixture endpoint unavailable'};}else{const rows=s[kind],selected=rows.slice((page-1)*100,page*100);value=kind==='checks'?{total_count:rows.length,check_runs:selected}:selected;if(rows.length>page*100){url.searchParams.set('page',String(page+1));link='<'+url.href+'>; rel="next"';}if(s.mode==='forbidden-comments'&&kind==='comments'){status=403;value={message:'explicit fixture denied'};}if(s.mode==='bad-pagination'&&kind==='reviews')link='unparseable header';}
}
process.stdout.write('HTTP/2 '+status+' Fixture\\r\\ncontent-type: application/json\\r\\n'+(link?'link: '+link+'\\r\\n':'')+'\\r\\n'+JSON.stringify(value));process.exitCode=s.exitCode??(status>=400?1:0);
});`;
  await writeFile(exe,source,{mode:0o700});
  const profile:EventProfile={schemaVersion:1,kind:'tongxu-bounded-event-source',repository,repositoryId,ghExecutable:exe,ghSha256:hash(source),executionKind:'fixture',prs:[pr],pollIntervalMs:10,maxSubjectsPerTick:1};
  const get=async()=>JSON.parse((await readFile(statePath)).toString());
  const update=(edit:(state:any)=>void)=>withSourceState(statePath,edit);
  const change=async(value:Record<string,unknown>)=>{update(state=>{Object.assign(state,value);});};
  return {root,profile,get,change,statePath,update};
}
