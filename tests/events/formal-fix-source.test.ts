import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readdir,readFile,writeFile } from 'node:fs/promises';
import { sourceFixture } from './source-fixture.js';
import { hash } from '../../src/snapshot.js';
import { QueueStore } from '../../src/queue-store.js';
import { sourceTick } from '../../src/event-tick.js';
import { readEventSource,requireEventSource } from '../../src/event-source.js';
import { PublicationHttp } from '../../src/publication-http.js';

import { sourceCheckDelay } from '../../src/formal-review-controls.js';

test('a repair checks when due even when the previous observation took most of the interval',()=>{
  const start=Date.parse('2026-12-25T17:58:25.365Z'),due=new Date(start+60000).toISOString();
  const completed=Date.parse('2026-12-25T17:58:35.339Z');
  assert.equal(sourceCheckDelay(30000,due,completed),30000);
  const afterTimer=completed+30000;
  assert.equal(sourceCheckDelay(30000,due,afterTimer),20026);
  assert.ok(afterTimer+20026+66270<completed+120000);
  assert.equal(sourceCheckDelay(30000,due,start+65000),1);
  assert.equal(sourceCheckDelay(30000,null,start),30000);
});

const activeFix=()=>({until:Date.now()+60000,running:()=>true});

test('fix polls overlap five sources, preserve page order and keep both PR/ref reads outside the overlap',async t=>{
  const f=await sourceFixture(t),request=PublicationHttp.prototype.request;
  const rows=Array.from({length:101},(_,i)=>({id:i+1,user:{id:17},body:'body '+i}));
  await f.change({comments:rows,reviews:rows});
  const active=new Set<string>(),edges:string[]=[],finished:string[]=[];
  let finishStatuses!:()=>void;
  const statuses=new Promise<void>(resolve=>{finishStatuses=resolve;});
  let peak=0,parallel=false;
  t.mock.method(PublicationHttp.prototype,'request',async function(this:PublicationHttp,...args:Parameters<typeof request>){
    const [method,path]=args;
    assert.equal(method,'GET');
    if(!path.includes('?')){
      assert.equal(active.size,0);
      edges.push(path);
      return request.apply(this,args);
    }
    assert.equal(edges.length,2);
    const source=path.split('?')[0]!;
    assert.ok(!active.has(source));
    active.add(source);peak=Math.max(peak,active.size);
    try{
      if(parallel&&path.includes('/issues/')&&path.endsWith('page=1')){
        await Promise.resolve();assert.equal(active.size,5);
        await statuses; // finish the last source before the first
      }
      return await request.apply(this,args);
    }finally{
      active.delete(source);finished.push(path);
      if(parallel&&path.includes('/statuses?'))finishStatuses();
    }
  });
  const ordinary=await readEventSource(f.profile,1,join(f.root,'ordinary'));
  assert.equal(ordinary.result.complete,true);assert.equal(peak,1);
  const bracket=edges.splice(0);finished.length=0;peak=0;parallel=true;
  const poll=await readEventSource(f.profile,1,join(f.root,'repair'),[],activeFix());
  requireEventSource(poll,f.profile,1);
  assert.deepEqual(poll.result,ordinary.result);
  assert.equal(peak,5);assert.equal(active.size,0);
  assert.deepEqual(edges,bracket);
  assert.deepEqual(poll.records.map(r=>r.kind),['pr','target','comments','comments','inline','reviews','reviews','checks','statuses','pr','target']);
  assert.deepEqual(poll.records.map(({directory,...r})=>r),ordinary.records.map(({directory,...r})=>r));
  assert.ok(finished.findIndex(p=>p.includes('/statuses?'))<finished.findIndex(p=>p.includes('/issues/')));
  for(const r of poll.records){
    const response=JSON.parse(await readFile(join(r.directory,'response.json'),'utf8'));
    assert.equal(response.bodySha256,hash(r.body));
  }
});

test('failed fix source waits for the other captures and cannot conceal a malformed page',async t=>{
  const f=await sourceFixture(t),request=PublicationHttp.prototype.request;
  await f.change({mode:'bad-pagination'});
  let finishReview!:()=>void;
  const failed=new Promise<void>(resolve=>{finishReview=resolve;});
  let drained=false;
  t.mock.method(PublicationHttp.prototype,'request',async function(this:PublicationHttp,...args:Parameters<typeof request>){
    if(args[1].includes('/statuses?')){
      await failed;
      const reply=await request.apply(this,args);
      await f.change({B:'c'.repeat(40)});
      drained=true;
      return reply;
    }
    try{return await request.apply(this,args);}
    finally{if(args[1].includes('/reviews?'))finishReview();}
  });
  const poll=await readEventSource(f.profile,1,join(f.root,'invalid'),[],activeFix());
  assert.ok(drained);
  assert.equal(poll.transportGap,'source_pagination_header_invalid');
  assert.equal(poll.result.complete,false);
  assert.ok(poll.result.gaps.includes('reviews_coverage_incomplete'));
  assert.ok(poll.result.gaps.includes('direct_target_changed_or_unknown'));
  assert.deepEqual(poll.records.slice(-2).map(r=>r.kind),['pr','target']);
  assert.ok(poll.records.some(r=>r.kind==='statuses'));
  requireEventSource(poll,f.profile,1);
});

test('parallel fix reads keep missing pages, candidate changes and the shared body limit blocking',async t=>{
  const f=await sourceFixture(t),request=PublicationHttp.prototype.request;
  const rows=Array.from({length:101},(_,i)=>({id:i+1,user:{id:17},body:'body '+i}));
  await f.change({comments:rows,mode:'move-during-read'});
  let oversized=false;
  t.mock.method(PublicationHttp.prototype,'request',async function(this:PublicationHttp,...args:Parameters<typeof request>){
    const reply=await request.apply(this,args);
    if(oversized&&args[1].includes('?'))return {...reply,body:Buffer.concat([reply.body,Buffer.alloc(4*1024*1024,32)])};
    if(args[1].includes('/issues/'))return {...reply,headers:{}};
    return reply;
  });
  const changed=await readEventSource(f.profile,1,join(f.root,'missing'),[],activeFix());
  assert.equal(changed.result.complete,false);
  assert.ok(changed.result.gaps.includes('pr_changed_during_read'));
  assert.ok(changed.result.gaps.includes('comments_coverage_incomplete'));
  await f.change({comments:[],mode:'normal'});
  oversized=true;
  const limited=await readEventSource(f.profile,1,join(f.root,'limit'),[],activeFix());
  assert.equal(limited.transportGap,'event_source_aggregate_limit');
  assert.equal(limited.result.complete,false);
  assert.ok(limited.records.reduce((n,r)=>n+r.body.length,0)<=16*1024*1024);
  requireEventSource(limited,f.profile,1);
});

for(const changed of [false,true])test('active formal fix periodic poll retains two empty opening GETs then sees '+(changed?'a changed head':'the same candidate'),async t=>{
  const f=await sourceFixture(t),store=join(f.root,'queue'),q=await QueueStore.create(store,f.profile.repository);
  t.after(()=>q.close());
  q.events().configure(Buffer.from(JSON.stringify(f.profile)));
  const previous=(await sourceTick(store)).state.subjects[0]!;
  assert.equal(previous.complete,true);
  await f.change({mode:'missing-response',prReads:0});
  const request=PublicationHttp.prototype.request;
  let calls=0;
  t.mock.method(PublicationHttp.prototype,'request',async function(this:PublicationHttp,...args:Parameters<typeof request>){
    if(++calls===3){
      const pending=q.events().source(1);
      assert.equal(pending.complete,true);
      assert.equal(pending.validUntilAt,previous.validUntilAt);
      assert.equal(pending.projectionSha256,previous.projectionSha256);
      await f.change({mode:'normal',H:changed?'c'.repeat(40):previous.candidate.H});
    }
    return request.apply(this,args);
  });
  const tick=await sourceTick(store,false,{items:['formal-fixture'],prs:[1],formalFixRunning:()=>true});
  assert.equal(tick.checked.length,1);
  const source=tick.state.subjects[0]!;
  assert.equal(source.complete,true);
  assert.equal(source.sequence,previous.sequence+1);
  assert.equal(source.originals.length,9);
  assert.equal(source.candidate.H,changed?'c'.repeat(40):previous.candidate.H);
  assert.deepEqual(source.changes,changed?['candidate_changed']:[]);
  const poll=join(source.originals[0].directory,'..');
  const messages=await Promise.all((await readdir(poll)).map(path=>readFile(join(poll,path,'stderr.txt'),'utf8')));
  assert.deepEqual(messages.filter(Boolean),Array(2).fill('Explicit fixture transport EOF'));
  assert.equal(tick.modelTasksStarted,0);
  assert.equal(tick.mergeRequestsSent,0);
});

test('a formal fix cannot start another opening GET after expiry or stop, or extend retries to another endpoint',async t=>{
  const f=await sourceFixture(t);
  await f.change({mode:'missing-response'});
  const expired=await readEventSource(f.profile,1,join(f.root,'expiry'),[],{until:Date.now()+500,running:()=>true});
  assert.equal(expired.result.complete,false);
  assert.equal((await f.get()).prReads,1);
  let active=true;
  const stopped=await readEventSource(f.profile,1,join(f.root,'stop'),[],{until:Date.now()+60000,running:()=>{
    const running=active;active=false;return running;
  }});
  assert.equal(stopped.result.complete,false);
  assert.equal((await f.get()).prReads,2);
  await f.change({mode:'statuses-eof-twice'});
  const later=await readEventSource(f.profile,1,join(f.root,'later'),[],{until:Date.now()+60000,running:()=>true});
  assert.equal(later.result.complete,false);
  assert.equal((await f.get()).statusReads,2);
  assert.ok(later.records.length>0);
});

test('a partial opening response during a formal fix is not a transport outage',async t=>{
  const f=await sourceFixture(t),directory=join(f.root,'partial');
  const source=`#!${process.execPath}\nprocess.stdout.write('HTTP/2 403 Forbidden\\r\\n');process.exitCode=1;`;
  await writeFile(f.profile.ghExecutable,source);
  f.profile.ghSha256=hash(source);
  const result=await readEventSource(f.profile,1,directory,[],{until:Date.now()+60000,running:()=>true});
  assert.equal(result.result.complete,false);
  assert.equal(result.transportGap,'publication_http_response_unknown');
  const captures=await readdir(directory);
  assert.equal(captures.length,1);
  assert.match(await readFile(join(directory,captures[0]!,'stdout.http'),'utf8'),/403 Forbidden/);
});
