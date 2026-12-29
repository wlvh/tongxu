import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,mkdir,rm,realpath,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {formalReviewMaterial,readFormalSource,formalCombinationEvidence,readFormalMaterialPage,continueReviewPages,type FormalMaterialRequest} from '../../src/formal-review-material.js';
import {canonical} from '../../src/comparison.js';
import {hash} from '../../src/snapshot.js';
import {validateFormalReview} from '../../src/formal-review-contract.js';

async function fixture(t:test.TestContext){
 const objects=await realpath(await mkdtemp(join(tmpdir(),'tongxu-formal-material-')));t.after(()=>rm(objects,{recursive:true,force:true}));
 const git=(args:string[])=>execFileSync('/usr/bin/git',['-c','core.hooksPath=/dev/null','-c','commit.gpgSign=false',...args],{cwd:objects,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 git(['init','--template=','--initial-branch=main']);await mkdir(join(objects,'src'));await mkdir(join(objects,'outside'));
 for(const [path,text] of [['AGENTS.md','Required project rules\n'],['SOP.md','Required workflow\n'],['src/allowed.mjs','export const value=1;\n'],['outside/caller.mjs','export const caller=1;\n'],['outside/AGENTS.md','Required nested caller rules\n']])await writeFile(join(objects,path!),text!);
 git(['add','.']);git(['-c','user.name=fixture','-c','user.email=fixture@localhost','commit','-m','formal base']);const B=git(['rev-parse','HEAD']);
 await writeFile(join(objects,'src/allowed.mjs'),'export const value=2;\n');await writeFile(join(objects,'outside/caller.mjs'),'export const caller=2; // review this despite a narrower repair grant\n');git(['add','.']);git(['-c','user.name=fixture','-c','user.email=fixture@localhost','commit','-m','formal candidate']);const H=git(['rev-parse','HEAD']);
 const issue={number:8,body:'Review the complete PR, including its real caller.',url:'https://github.com/fixture/review/issues/8'},adoptedScope={goals:['Complete review'],preserve:['Original results'],acceptance:['Read the caller']};
 const request:FormalMaterialRequest={objects,candidate:{repository:'fixture/review',pr:7,H,B,target:'main',requirementsSha256:hash(canonical({issue,adoptedScope}))},issue,adoptedScope,requiredPaths:[],contextPaths:[]};return {objects,git,request};
}
test('formal review material contains the full PR and nested rules beyond any eventual writable subset',async t=>{
 const f=await fixture(t),material=await formalReviewMaterial(f.request);assert.deepEqual(material.changedPaths,['outside/caller.mjs','src/allowed.mjs']);assert.match(material.diff,/narrower repair grant/);assert.ok(material.files.some(f=>f.path==='outside/AGENTS.md'&&f.text==='Required nested caller rules\n'));assert.ok(material.files.some(f=>f.path==='SOP.md'));assert.ok(material.files.some(f=>f.path==='outside/caller.mjs'&&f.revision==='base'&&f.text==='export const caller=1;\n'));
 await writeFile(join(f.objects,'outside/caller.mjs'),'uncommitted bytes cannot enter this original\n');const again=await formalReviewMaterial(f.request);assert.equal(again.sha256,material.sha256);assert.ok(!canonical(again).includes('uncommitted bytes'));assert.equal(f.git(['rev-parse','HEAD']),f.request.candidate.H);
});
test('formal material refuses changed adopted requirements or missing mandatory context before any model',async t=>{
 const f=await fixture(t);await assert.rejects(formalReviewMaterial({...f.request,issue:{...f.request.issue,body:'Changed after adoption'}}),/requirements_or_source_binding/);await assert.rejects(formalReviewMaterial({...f.request,contextPaths:['missing-caller.mjs']}),/required_context_missing/);await assert.rejects(formalReviewMaterial({...f.request,requiredPaths:['../outside-project']}),/context_paths_invalid/);
});

test('additional formal caller reads use immutable original objects and refuse paths outside the selected repository',async t=>{const f=await fixture(t),original=await readFormalSource(f.objects,f.request.candidate.H,'outside/caller.mjs');await writeFile(join(f.objects,'outside/caller.mjs'),'uncommitted replacement');assert.deepEqual(await readFormalSource(f.objects,f.request.candidate.H,'outside/caller.mjs'),original);assert.match(original.text,/narrower repair grant/);await assert.rejects(readFormalSource(f.objects,f.request.candidate.H,'../outside'),/source_read_invalid/);await assert.rejects(readFormalSource(f.objects,f.request.candidate.H,'.git/config'),/source_read_invalid/);await assert.rejects(readFormalSource(f.objects,f.request.candidate.H,'missing-caller'),/path_not_regular/);});


test('full PR 137 Git material and combination review expose every byte through verified pages',async t=>{
 const objects=await realpath(fileURLToPath(new URL('../../../',import.meta.url)));
 const H='d2cdf9114218309c9fc013ad211ce59fe17efa7a',B='255a0954fa266130b717a0c8474c6acf3589ea35';
 const run=(...args:string[])=>execFileSync('/usr/bin/git',['--no-replace-objects','-C',objects,...args],{maxBuffer:8*1024*1024,stdio:['ignore','pipe','pipe']});
 try{run('cat-file','-e',H+'^{commit}');run('cat-file','-e',B+'^{commit}');}catch{t.skip('full PR 137 Git objects are unavailable');return;}
 const issue={number:123,body:process.env.TONGXU_TEST_FORMAL_ISSUE_BODY?
   await readFile(process.env.TONGXU_TEST_FORMAL_ISSUE_BODY,'utf8'):'Preserve the complete requirements for this formal material regression.',
   url:'https://github.com/wlvh/tongxu/issues/123'};
 const adoptedScope={goal:'Review the full combined candidate'};
 const started=performance.now();
 const material=await formalReviewMaterial({objects,candidate:{repository:'wlvh/tongxu',pr:137,H,B,target:'main',
   requirementsSha256:hash(canonical({issue,adoptedScope}))},issue,adoptedScope,requiredPaths:[],contextPaths:[]});
 const combination=await formalCombinationEvidence(objects,B,B,H);
 const diff=run('diff','--no-ext-diff','--no-textconv','--no-renames','--full-index','--binary',B,H,'--');
 const path='tests/project-repair/integration.test.ts',file=run('show',H+':'+path);
 assert.equal(diff.length,4211898);
 assert.ok(file.length>256*1024);
 assert.equal(material.changedPaths.length,182);
 assert.deepEqual(material.issue,issue);
 const {sha256,...record}=material;
 assert.equal(hash(canonical(record)),sha256);
 for(const manifest of [material.reviewPages,combination.paged.reviewPages]){
   assert.ok(manifest);
   const at=manifest.sources.findIndex(source=>source.path===path&&source.H===H);
   assert.ok(at>=0);
   let requested='material:f'+at+':0';
   const pages:Record<string,Buffer[]>=Object.create(null);
   await continueReviewPages(objects,H,manifest,{coverageGaps:[requested]},async value=>{
     const page=value as Awaited<ReturnType<typeof readFormalMaterialPage>>;
     (pages[page.id]??=[]).push(Buffer.from(page.text));
     assert.ok(Buffer.byteLength(page.text)<=256*1024);
     if(page.id==='f'+at)requested=page.nextOffset===null?'':'material:f'+at+':'+page.nextOffset;
     return {coverageGaps:requested?[requested]:[]};
   });
   assert.deepEqual(Buffer.concat(pages.d0!),diff);
   assert.equal(pages.d0!.length,17);
   assert.deepEqual(Buffer.concat(pages['f'+at]!),file);
   assert.equal(manifest.sources[at]!.sha256,hash(file));
   await assert.rejects(readFormalMaterialPage(objects,{...manifest,diffs:[{...manifest.diffs[0]!,sha256:'0'.repeat(64)}]},'d0',0),/formal_material_page_changed/);
   await assert.rejects(readFormalMaterialPage(objects,manifest,'f'+at,file.length+1),/formal_material_page_invalid/);
 }
 assert.equal((await readFormalSource(objects,H,path)).text,file.toString());
 t.diagnostic(JSON.stringify({inlineRequestBytes:Buffer.byteLength(canonical(material)),diffBytes:diff.length,
   largeSourceBytes:file.length,elapsedMs:Math.round(performance.now()-started)}));
});

test('mandatory diff pages exceeding the wire budget block both preparations',async t=>{
 const f=await fixture(t);
 const {B}=f.request.candidate;
 // The raw diff fits, but JSON escaping these pages takes it over the wire limit.
 for(let i=0;i<12;i++)await writeFile(join(f.objects,'quoted-'+i+'.txt'),('"'.repeat(100)+'\n').repeat(3600));
 f.git(['add','.']);f.git(['-c','user.name=fixture','-c','user.email=fixture@localhost','commit','-m','over-budget formal pages']);
 const H=f.git(['rev-parse','HEAD']),candidate={...f.request.candidate,H};
 await assert.rejects(formalReviewMaterial({...f.request,candidate}),/formal_material_page_budget/);
 await assert.rejects(formalCombinationEvidence(f.objects,B,B,H),/formal_material_page_budget/);
});


test('review page queue retains simultaneous requests and next offsets through a valid early PASS',async t=>{
 const f=await fixture(t);
 const A='src/allowed.mjs',B='outside/caller.mjs';
 const large='// '+ 'α'.repeat(170000)+'\n',small='export const reader=true;\n';
 await writeFile(join(f.objects,A),large);await writeFile(join(f.objects,B),small);
 f.git(['add','.']);f.git(['-c','user.name=fixture','-c','user.email=fixture@localhost','commit','-m','large source']);
 const H=f.git(['rev-parse','HEAD']),base=f.request.candidate.B;
 const {paged:{reviewPages:pages}}=await formalCombinationEvidence(f.objects,base,base,H);
 const a='f'+pages.sources.findIndex(ref=>ref.path===A),b='f'+pages.sources.findIndex(ref=>ref.path===B);
 const reviewedInputSha256=hash(canonical(pages));
 const result=(coverageGaps:string[])=>validateFormalReview({candidateH:H,reviewedInputSha256,
   verdict:coverageGaps.length?'REWORK_REQUIRED':'PASS',report:'Protocol fixture',findings:[],coverageGaps,ownerQuestions:[]},H,reviewedInputSha256);
 const requests=result(['material:'+a+':0','source:'+B]);
 const received:Array<{id?:string;path?:string;offset:number;nextOffset:number|null;text:string}>=[];
 const final=await continueReviewPages(f.objects,H,pages,requests,async page=>{
   received.push(page as typeof received[number]);return result([]);
 });
 assert.equal(final.verdict,'PASS');
 const sent=received.filter(page=>page.id!=='d0');
 assert.deepEqual(sent.map(page=>page.id??page.path),[a,B,a]);
 assert.equal(sent[0]!.offset,0);
 assert.equal(sent[2]!.offset,sent[0]!.nextOffset);
 assert.equal(sent[2]!.nextOffset,null);
 assert.equal(sent[0]!.text+sent[2]!.text,large);
 assert.equal(sent[1]!.text,small);

 const afterWithdrawal:string[]=[];
 await continueReviewPages(f.objects,H,pages,result(['material:'+a+':0','material:'+b+':0']),async value=>{
   const page=value as {id:string;offset:number;nextOffset:number|null};
   afterWithdrawal.push(page.id);
   if(page.id===a&&page.offset===0){
     assert.ok(page.nextOffset);
     return result(['withdraw:material:'+a]);
   }
   return result([]);
 });
 assert.deepEqual(afterWithdrawal.filter(id=>id!=='d0'),[a,b]);
});

test('mandatory diff delivery satisfies requests before and after their page without charging twice',async t=>{
 const f=await fixture(t),B=f.request.candidate.H;
 // This diff fits once under the wire budget and exceeds it if replayed.
 await writeFile(join(f.objects,'large.txt'),('"'.repeat(8)+'x'.repeat(56)+'\n').repeat(60000));
 f.git(['add','large.txt']);
 f.git(['-c','user.name=fixture','-c','user.email=fixture@localhost','commit','-m','large diff']);
 const H=f.git(['rev-parse','HEAD']),{paged:{reviewPages:pages}}=await formalCombinationEvidence(f.objects,B,B,H);
 const received:Array<Awaited<ReturnType<typeof readFormalMaterialPage>>>=[];
 await continueReviewPages(f.objects,H,pages,{coverageGaps:['material:d0:0']},async value=>{
   const page=value as typeof received[number];
   assert.equal(page.id,'d0');
   assert.equal(page.offset,received.length?received.at(-1)!.nextOffset:0);
   received.push(page);
   return {coverageGaps:page.nextOffset===null?['material:d0:0','material:d0:'+page.offset]:
     ['material:d0:0','material:d0:'+page.offset,'material:d0:'+page.nextOffset]};
 });
 assert.ok(received.length>2);
 assert.equal(received.at(-1)!.nextOffset,null);
 assert.equal(hash(received.map(page=>page.text).join('')),pages.diffs[0]!.sha256);
 assert.ok(received.reduce((n,page)=>n+Buffer.byteLength(canonical(page)),0)>4*1024*1024);
});

test('head source aliases share verified ranges without changing prior deliveries or withdrawal scope',async t=>{
 const {objects,git}=await fixture(t),path='src/allowed.mjs',alias='src/twin.mjs';
 const text='/'+ 'λ'.repeat(155000);
 await Promise.all([path,alias].map(p=>writeFile(join(objects,p),text)));
 git(['add','.']);git(['-c','user.name=fixture','-c','user.email=f@local','commit','-m','identical blobs']);
 const B=git(['rev-parse','HEAD']);
 git(['-c','user.name=fixture','-c','user.email=f@local','commit','--allow-empty','-m','new head']);
 const H=git(['rev-parse','HEAD']);
 const ref=async(revision:string,path:string)=>{
   const {text,...source}=await readFormalSource(objects,revision,path);
   return source;
 };
 const head=await ref(H,path),base=await ref(B,path),twin=await ref(H,alias);
 assert.equal(head.object,base.object);assert.equal(head.object,twin.object);
 const pages={diffs:[],sources:[head,base,twin]};
 const direct='source:'+path,listed='material:f0:0';
 type Sent={id?:string;H:string;path:string;offset:number;text:string};
 const run=async(gaps:string[],version?:2|3,again:string[]=[])=>{
   const sent:Sent[]=[];
   await continueReviewPages(objects,H,pages,{coverageGaps:gaps},async(page,i)=>{
     assert.equal(i,sent.length+1);sent.push(page as Sent);
     return {coverageGaps:i===1?again:[]};
   },version);
   return sent;
 };
 for(const gaps of [[direct,listed],[listed,direct]]){
   const sent=await run(gaps);
   assert.deepEqual(sent.map(p=>p.offset),[0,262143]);
   assert.equal(sent.map(p=>p.text).join(''),text);
   assert.deepEqual(sent,await run([gaps[0]!],undefined,[gaps[1]!]));
   for(const version of [2,3] as const)
     assert.deepEqual((await run(gaps,version)).map(p=>p.offset),[0,0,262143,262143]);
 }
 const remaining=await run([direct,listed],undefined,['withdraw:'+direct]);
 assert.equal(remaining[1]!.id,'f0');
 assert.equal(remaining.map(p=>p.text).join(''),text);
 const distinct=await run([direct,'material:f1:0','material:f2:0','material:f0:262145']);
 assert.deepEqual(distinct.filter(p=>p.offset===0).map(p=>[p.H,p.path]),[[H,path],[B,path],[H,alias]]);
 assert.deepEqual(distinct.filter(p=>p.H===H&&p.path===path).map(p=>p.offset),[0,262145,262143]);
 await assert.rejects(run([direct,'material:f0:262144']),/formal_material_page_invalid/);
 pages.sources[0]={...head,sha256:'0'.repeat(64)};
 await assert.rejects(run([direct,listed]),/formal_material_page_changed/);
});

test('both review inputs bind a candidate-specific reference without inlining or trusting historical logs',async t=>{
 const {request}=await fixture(t),root=await realpath(await mkdtemp(join(tmpdir(),'review-evidence-')));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const {checkReviewEvidence}=await import('../../src/formal-review-material.js');
 const data='history only: private content',name='prior.txt',path=join(root,'index.json');
 await writeFile(join(root,name),data);
 const raw=canonical({...request.candidate,files:[{path:name,bytes:Buffer.byteLength(data),sha256:hash(data)}]});
 await writeFile(path,raw);
 const reviewEvidence={path,sha256:hash(raw)},m=await formalReviewMaterial({...request,reviewEvidence});
 assert.deepEqual(m.reviewEvidence,reviewEvidence);assert.ok(!canonical(m).includes(data));assert.ok(!('readingGuide' in m));
 const guided=async(file:string)=>{
   const bytes=canonical({...JSON.parse(raw),readingGuide:{changes:'checkpoint batch',unresolved:'live handoff',
     scope:'Only prior candidate',sources:[{file,purpose:'original signed results'}]}});
   await writeFile(path,bytes);
   return formalReviewMaterial({...request,reviewEvidence:{path,sha256:hash(bytes)}});
 };
 const first=await guided(name);
 assert.deepEqual(first.readingGuide?.index,first.reviewEvidence);
 assert.equal(first.readingGuide?.candidate,request.candidate.H);assert.equal(first.readingGuide?.base,request.candidate.B);
 assert.equal(canonical(first),canonical(await guided(name)));
 await assert.rejects(guided('../outside'),/review_evidence_changed/);
 await writeFile(path,raw);
 assert.equal((await formalReviewMaterial({...request,reviewEvidence})).sha256,m.sha256);
 await assert.rejects(checkReviewEvidence({...request.candidate,H:request.candidate.B},reviewEvidence),/review_evidence_changed/);
 await writeFile(join(root,name),'different');
 await assert.rejects(checkReviewEvidence(request.candidate,reviewEvidence),/review_evidence_changed/);
 await writeFile(path,raw+' ');
 await assert.rejects(formalReviewMaterial({...request,reviewEvidence}),/review_evidence_changed/);
});

test('mandatory diff attachments leave an independently bounded allowance for requested source ranges',async t=>{
 const {objects,git,request}=await fixture(t);
 const paths=Array.from({length:18},(_,i)=>'fixture-'+i+'.txt');
 const text=('x'.repeat(99)+'\n').repeat(4900);
 for(const name of paths)await writeFile(join(objects,name),text);
 git(['add','.']);git(['-c','user.name=test','-c','user.email=test@localhost','commit','-m','large sources']);
 const B=git(['rev-parse','HEAD']);
 // Seven large replacements, with eighteen readable files.
 for(const name of paths.slice(0,7))await writeFile(join(objects,name),text.replaceAll('x','y'));
 git(['add','.']);git(['-c','user.name=test','-c','user.email=test@localhost','commit','-m','change large sources']);
 const current=git(['rev-parse','HEAD']);
 const bytes=execFileSync('/usr/bin/git',['diff','--no-ext-diff','--no-textconv','--no-renames','--full-index','--binary',B,current,'--'],{cwd:objects,maxBuffer:18*1024*1024});
 const pages={diffs:[{from:B,to:current,bytes:bytes.length,sha256:hash(bytes)}],sources:[]};
 const run=(version:4|5,count:number)=>continueReviewPages(objects,current,pages,
   {coverageGaps:paths.slice(0,count).map(p=>'source:'+p)},async()=>({coverageGaps:[] as string[]}),version,undefined,true);
 await assert.rejects(run(4,5),/formal_material_page_budget/);
 await run(5,5);
 await assert.rejects(run(5,18),/formal_material_page_budget/);
});
