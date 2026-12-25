import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readdir,readFile,writeFile } from 'node:fs/promises';
import { sourceFixture } from './source-fixture.js';
import { hash } from '../../src/snapshot.js';
import { QueueStore } from '../../src/queue-store.js';
import { sourceTick } from '../../src/event-tick.js';
import { readEventSource } from '../../src/event-source.js';
import { PublicationHttp } from '../../src/publication-http.js';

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
