import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readdir,readFile } from 'node:fs/promises';
import { sourceFixture } from './source-fixture.js';
import { readEventSource,requireEventSource } from '../../src/event-source.js';
import { hash } from '../../src/snapshot.js';
import { PublicationHttp } from '../../src/publication-http.js';

test('actual readonly child captures complete fixed PR/direct refs; timestamp noise and repeats keep semantic identity',async t=>{
  const f=await sourceFixture(t),a=await readEventSource(f.profile,1,join(f.root,'first'));assert.equal(a.result.complete,true,JSON.stringify(a.result.gaps));assert.equal(a.result.candidate?.B,'b'.repeat(40));assert.equal(a.result.prReportedBase,'0'.repeat(40));requireEventSource(a,f.profile,1);
  await f.change({updatedAt:'2026-10-20T00:30:00Z'});const b=await readEventSource(f.profile,1,join(f.root,'timestamp-only'));assert.equal(a.result.semanticSha256,b.result.semanticSha256);assert.equal(b.result.modelTasksStarted,0);assert.ok((await f.get()).requests.every((r:any)=>r.method==='GET'&&!r.env.some((n:string)=>n==='ANTHROPIC_API_KEY'||n==='OPENAI_API_KEY'||n==='SSH_AUTH_SOCK')));
  assert.throws(()=>requireEventSource(JSON.parse(JSON.stringify(a)),f.profile,1),/actual_event_source/);
});
test('new exact head/target or material changes become distinct, while a known verified machine publication does not create a loop',async t=>{
  const f=await sourceFixture(t),a=await readEventSource(f.profile,1,join(f.root,'base'));
  const comment={id:1,user:{id:22},body:'fixed original machine publication',updated_at:'2026-10-20T00:00:00Z'};await f.change({comments:[comment]});
  const own=await readEventSource(f.profile,1,join(f.root,'own-record'),[{id:1,bodySha256:hash(comment.body)}]);assert.equal(own.result.semanticSha256,a.result.semanticSha256);
  await f.change({comments:[{...comment,body:'new evidence which must be assessed'}]});const changed=await readEventSource(f.profile,1,join(f.root,'new-material'),[{id:1,bodySha256:hash(comment.body)}]);assert.notEqual(changed.result.semanticSha256,a.result.semanticSha256);assert.equal(changed.result.complete,true);
  await f.change({H:'c'.repeat(40),B:'d'.repeat(40),target:'other'});const next=await readEventSource(f.profile,1,join(f.root,'new-candidate'));assert.equal(next.result.candidate?.H,'c'.repeat(40));assert.equal(next.result.candidate?.B,'d'.repeat(40));assert.equal(next.result.candidate?.targetRef,'other');
});
test('forbidden, malformed pagination and a moving candidate stay explicit incomplete observations',async t=>{
  const f=await sourceFixture(t);let n=0;
  for(const mode of ['forbidden-comments','bad-pagination','move-during-read']){await f.change({mode,prReads:0});const r=await readEventSource(f.profile,1,join(f.root,'gap-'+(++n)));assert.equal(r.result.complete,false);assert.ok(r.result.gaps.length);assert.equal(r.result.modelTasksStarted,0);}
  const http=new PublicationHttp(f.root,f.profile.ghExecutable,f.profile.ghSha256,f.profile.repository,1,'a'.repeat(40),'main',true);await assert.rejects(http.request('POST','repos/fixture/events/issues/1/comments',{body:'forbidden'}),/readonly_source_mutation_denied/);
});
test('all pages are read once and stored bytes are retained separately from the compact semantic facts',async t=>{
  const f=await sourceFixture(t),comments=Array.from({length:105},(_,i)=>({id:i+1,user:{id:11},body:'source '+i}));await f.change({comments});const r=await readEventSource(f.profile,1,join(f.root,'pages'));assert.equal(r.result.complete,true,JSON.stringify(r.result.gaps));assert.equal(r.records.filter(r=>r.kind==='comments').length,2);assert.equal(r.result.semantic.comments.length,105);
  r.records.find(r=>r.kind==='comments')!.body[0]=0;assert.throws(()=>requireEventSource(r,f.profile,1),/event_source_original_changed/);
});


test('a successful-looking HTTP body from a failed actual source process remains incomplete',async t=>{
 const f=await sourceFixture(t);await f.change({exitCode:3});const observation=await readEventSource(f.profile,1,join(f.root,'failed-process'));assert.equal(observation.result.complete,false);assert.equal(observation.transportGap,'event_source_process_failed');assert.equal(observation.records.length,1);assert.equal(observation.records[0]!.status,200);assert.match(observation.records[0]!.body.toString(),/head/);assert.equal(observation.result.modelTasksStarted,0);
});

test('one absent opening GET is retried with both originals retained, while a second failure blocks',async t=>{
 const f=await sourceFixture(t);
 await f.change({mode:'opening-eof'});
 const recovered=join(f.root,'opening-eof'),first=await readEventSource(f.profile,1,recovered);
 assert.equal(first.result.complete,true,JSON.stringify(first.result.gaps));
 assert.equal((await f.get()).prReads,3);
 const originals=await Promise.all((await readdir(recovered)).map(path=>readFile(join(recovered,path,'stderr.txt'),'utf8')));
 assert.deepEqual(originals.filter(Boolean),['Explicit fixture transport EOF']);
 const openingAttempts=(await Promise.all((await readdir(recovered)).map(async path=>{
   const dir=join(recovered,path),request=JSON.parse(await readFile(join(dir,'request.json'),'utf8'));
   const exit=JSON.parse(await readFile(join(dir,'exit.json'),'utf8'));
   return {endpoint:request.endpoint,startedAt:Date.parse(request.preparedAt),finishedAt:Date.parse(exit.finishedAt)};
 }))).filter(request=>request.endpoint==='repos/fixture/events/pulls/1').sort((a,b)=>a.startedAt-b.startedAt);
 assert.equal(openingAttempts.length,3);
 assert.ok(openingAttempts[1]!.startedAt-openingAttempts[0]!.finishedAt>=950);
 await f.change({mode:'missing-response',prReads:0});
 const failed=await readEventSource(f.profile,1,join(f.root,'repeated-eof'));
 assert.equal(failed.result.complete,false);
 assert.equal(failed.transportGap,'publication_http_response_unknown');
 assert.equal((await f.get()).prReads,2);
 assert.equal(failed.records.length,0);
});

test('an empty statuses response gets one retained retry and still requires the closing candidate',async t=>{
 const f=await sourceFixture(t);
 for(const mode of ['statuses-eof','statuses-eof-twice','statuses-eof-moving-head']){
  await f.change({mode,statusReads:0});
  const directory=join(f.root,mode),observation=await readEventSource(f.profile,1,directory);
  assert.equal((await f.get()).statusReads,2);
  const originals=await Promise.all((await readdir(directory)).map(path=>readFile(join(directory,path,'stderr.txt'),'utf8')));
  assert.deepEqual(originals.filter(Boolean),Array(mode==='statuses-eof-twice'?2:1).fill('Explicit fixture statuses EOF'));
  assert.equal(observation.result.complete,mode==='statuses-eof');
  if(mode==='statuses-eof-twice')assert.equal(observation.transportGap,'publication_http_response_unknown');
  else assert.equal(observation.records.filter(record=>record.kind==='statuses').length,1);
  if(mode==='statuses-eof-moving-head')assert.ok(observation.result.gaps.includes('pr_changed_during_read'));
 }
});

test('independent missing responses can each recover without dropping the closing target',async t=>{
 const f=await sourceFixture(t);
 await f.change({mode:'separate-eofs'});
 const directory=join(f.root,'separate-eofs');
 const observation=await readEventSource(f.profile,1,directory);
 assert.equal(observation.result.complete,true,JSON.stringify(observation.result.gaps));
 assert.equal(observation.records.filter(record=>record.kind==='target').length,2);
 assert.equal(observation.records.filter(record=>record.kind==='reviews').length,1);
 const {reviewReads,targetReads}=await f.get();
 assert.equal(reviewReads,2);
 assert.equal(targetReads,3);
 const originals=await Promise.all((await readdir(directory)).map(path=>readFile(join(directory,path,'stderr.txt'),'utf8')));
 assert.deepEqual(originals.filter(Boolean).sort(),['Explicit fixture closing target EOF','Explicit fixture reviews EOF']);
});

test('a timed out read retries only its original endpoint once',async t=>{
 const f=await sourceFixture(t),request=PublicationHttp.prototype.request;
 const timeouts:string[]=[];
 t.mock.method(PublicationHttp.prototype,'request',async function(this:PublicationHttp,...args:Parameters<typeof request>){
  if(args[0]==='GET'&&args[1].includes('/comments?')&&!timeouts.length){
   timeouts.push(args[1]);
   throw Error('publication_http_timeout');
  }
  return request.apply(this,args);
 });
 const outcome=await readEventSource(f.profile,1,join(f.root,'timeout-retry'));
 assert.equal(outcome.result.complete,true,JSON.stringify(outcome.result.gaps));
 assert.equal(timeouts.length,1);
 assert.equal(outcome.records.filter(r=>r.endpoint===timeouts[0]).length,1);
});
