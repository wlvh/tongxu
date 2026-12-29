import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {reviewOutputAccounting} from '../../src/formal-fix-closure.js';
import {hash} from '../../src/snapshot.js';

test('only a byte-exact prior review prefix counts separately from the current client and tests',()=>{
  const root='/review',initial=join(root,'round-1-correctness-initial');
  const wire=Buffer.from('sealed\n'),suffix=Buffer.from('more\n');
  const make=(segment:number)=>({
    stage:{role:'reviewer',key:'round-1/correctness-'+(segment?'exchange':'initial'),directory:initial},
    returned:{proof:{captureSegment:segment,originals:{
      ...(segment?{'source-continuation.json':{}}:{}),'stdout.ndjson':{bytes:wire.length,sha256:hash(wire)}}}}
  });
  const state=[make(0),make(1)] as unknown as Parameters<typeof reviewOutputAccounting>[0];
  const first=join(initial,'stdout.ndjson'),last=join(initial+'-continued','stdout.ndjson');
  const tally=reviewOutputAccounting(state,root,1,true);
  const value=tally(first,Buffer.concat([wire,suffix]));
  assert.equal(value.retained,wire.length);
  assert.equal(value.current,suffix.length);
  assert.equal(tally(last,wire).current,suffix.length+wire.length);
  assert.equal(tally(join(root,'tests/stdout.ndjson'),wire).current,suffix.length+2*wire.length);
  assert.throws(()=>reviewOutputAccounting(state,root,1,true)(first,Buffer.from('edited\n')));
  assert.throws(()=>reviewOutputAccounting(state,root,1,true)(first,wire.subarray(1)));
  assert.equal(reviewOutputAccounting(state,root,1,false)(first,wire).retained,0);
  const capped=reviewOutputAccounting([],root,1,true),chunk=Buffer.alloc(1024*1024);
  for(let i=0;i<Math.floor(value.limit/chunk.length);i++)capped(String(i),chunk);
  capped('remaining',Buffer.alloc(value.limit%chunk.length));
  assert.throws(()=>capped('one more',Buffer.from('!')));
});
