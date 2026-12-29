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

// Use a closed scope segment with a sealed writer refusal before it and a
// returned fix after it. No account, model, or writable replay copy is needed.
const archivedScope=process.env.TONGXU_TEST_SEALED_SCOPE;
if(archivedScope)test('sealed refusal and recovered scope survive PID reuse without transferring a live writer',async t=>{
  const {readReviewHistory}=await import('../../src/review-process-history.js');
  const {verifiedWriterChecks}=await import('../../src/formal-review-writer.js');
  const {closedFormalReviewThread,readRepairSession,readRecoveredScope}=await import('../../src/repair-native.js');
  const {syncBuiltinESMExports}=await import('node:module');
  const fs=(await import('node:fs/promises')).default;
  const {dirname}=await import('node:path');
  const json=async(dir:string,file:string)=>JSON.parse(await fs.readFile(join(dir,file),'utf8'));
  const scope=archivedScope,fix=scope+'-continued',root=dirname(scope);
  const link=await json(scope,'implementation-resume.json'),exe=(await json(scope,'launch.json')).command;
  const finalLink=await json(fix,'implementation-resume.json');
  assert.equal(finalLink.source,scope);
  assert.ok(link.writerRefusal.length);
  const refused=link.source+'-continued';
  const active=new Set<number>();
  for(const dir of [refused,scope,fix])active.add((await json(dir,'process.json')).pid);
  const kill=process.kill;
  t.mock.method(process,'kill',(pid:number,signal?:number|string)=>{
    if(signal===0&&active.has(Math.abs(pid)))return true;
    return kill(pid,signal as NodeJS.Signals);
  });
  const checks=(expected?:string[])=>verifiedWriterChecks(link.source,root,exe,expected);
  const retained=await readReviewHistory(()=>checks(link.writerRefusal));
  retained.assertCurrent();
  await assert.rejects(checks(link.writerRefusal),/formal_resume_original_changed/);
  await assert.rejects(checks(),/formal_resume_original_changed/);
  await assert.rejects(readReviewHistory(()=>checks(['0'.repeat(64)])),/formal_resume_original_changed/);
  const recovered=await readReviewHistory(()=>readRecoveredScope(scope,'history'));
  assert.equal(recovered.report.candidateH,recovered.binding.candidate.H);
  await assert.rejects(readRecoveredScope(scope,'resume'));
  const read=()=>readReviewHistory(()=>readRepairSession(fix));
  assert.equal((await read()).turns.at(-1)?.terminal,'completed');
  await assert.rejects(closedFormalReviewThread(fix,'resume'),/formal_resume_original_changed/);
  // Change only the bytes observed by this test process. The source remains read-only.
  const original=fs.readFile;
  const replace=t.mock.method(fs,'readFile',async (file:Parameters<typeof original>[0],...args:any[])=>{
    const bytes=await Reflect.apply(original,fs,[file,...args]);
    if(file!==join(scope,'exit.json'))return bytes;
    return Buffer.from(bytes.toString().replace(/T(\d\d):/,(_m:string,h:string)=>h==='10'?'T11:':'T10:'));
  });
  syncBuiltinESMExports();
  try{await assert.rejects(read());}
  finally{replace.mock.restore();syncBuiltinESMExports();}
  retained.assertCurrent();
});
