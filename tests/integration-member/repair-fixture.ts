import type test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {candidateFixture,raw} from '../integration/fixture.js';
import {fixture as modelFixture} from '../w5/repair-fixture.js';
import {nativePlan,nativeClaudeFixture} from '../w3/receiver-native-fixture.js';
import {nativeReceptionFixture} from '../w7/native-reception-fixture.js';
import {registeredNativeReceiver} from '../../src/receiver-native.js';
import {runReception} from '../../src/receiver.js';
import {verify} from '../../src/verification.js';
import {readPacket} from '../../src/queue-evidence.js';
import {hash} from '../../src/snapshot.js';
import {canonical} from '../../src/comparison.js';
import {memberSourceFixture} from '../integration/conditional-member-source-fixture.js';
import {readEventSource} from '../../src/event-source.js';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';

export const fixedLabel="export function normalizeLabel(value){return value.trim()||'Untitled';}\n",brokenLabel="export function normalizeLabel(value){return value.trim();}\n";
export async function memberInputFixture(t:test.TestContext,modelMode='project',labelDefect=true,monitored=false,native=false){
  let originalSource:Awaited<ReturnType<typeof memberSourceFixture>>|undefined,observeOriginalSource:(()=>Promise<void>)|undefined,seededMember:any;

  const f=await candidateFixture(t,{seed:async objects=>{await mkdir(join(objects,'src'));await mkdir(join(objects,'test'));await writeFile(join(objects,'src/normalize.mjs'),fixedLabel);await writeFile(join(objects,'src/index.mjs'),"export {normalizeLabel} from './normalize.mjs';\n");await writeFile(join(objects,'README.md'),'Explicit isolated member repair fixture: trim labels, empty becomes Untitled.\n');await writeFile(join(objects,'test/normalize.test.mjs'),"import assert from 'node:assert/strict';import {normalizeLabel} from '../src/index.mjs';assert.equal(normalizeLabel('  '),'Untitled');assert.equal(normalizeLabel(' X '),'X');\n");},changeA:async objects=>{if(labelDefect)await writeFile(join(objects,'src/normalize.mjs'),brokenLabel);}},monitored?async base=>{
   originalSource=await memberSourceFixture(base.root,base.A,base.B,base.objects);const profile={schemaVersion:1 as const,kind:'tongxu-bounded-event-source' as const,repository:'fixture/reception',repositoryId:1,ghExecutable:originalSource.executable,ghSha256:originalSource.sha256,executionKind:'fixture' as const,prs:[10],pollIntervalMs:60000,maxSubjectsPerTick:1};base.q.events().configure(raw(profile));observeOriginalSource=async()=>{const path=join(base.store,'source-poll-10-'+randomUUID()),poll=base.q.events().beginPoll(10,path,true);assert.equal(poll.started,true);const observed=await readEventSource(profile,10,path,poll.knownPublished);assert.equal(observed.result.complete,true,JSON.stringify(observed.result.gaps));base.q.events().observe(10,poll.sequence,observed);};
   const verification=join(base.root,'member-a-own-verification');await verify({snapshots:[base.snapshots[0]!],objects:base.objects,plan:join(base.root,'units-test.json'),output:verification});seededMember=base.q.import(await readPacket(base.snapshots[0]!,verification,join(base.root,'integration-context.json')));await observeOriginalSource();base.q.events().reconcilePackets([seededMember.item,base.imported.item]);const next=base.q.begin(base.imported.item,'monitored-original-integration');assert.ok(next.operation);base.q.evaluate(next.operation);base.operation=next.operation;base.request.operation=next.operation;await writeFile(base.path,raw(base.request));
  }:undefined),model=await modelFixture(t,modelMode,true,60000),link=f.q.attachIntegrationCandidate(raw(f.link));
  const plan={...f.receiverPlan,sourcePaths:['scale.json','consumer.json','src/normalize.mjs','test/normalize.test.mjs']};
  const receiverPlan=native?await nativePlan({...plan,objects:join(f.candidateVerification,'objects')}):plan;
  const exe=plan.claudeExecutable;
  if(native){
    await nativeReceptionFixture(exe,f.trace,{mode:'return'});
    await nativeClaudeFixture(receiverPlan);
    await writeFile(exe,(await readFile(exe,'utf8')).replace('findings:[]', "findings:[{priority:1,description:'Explicit fixture: empty normalized labels require Untitled fallback.'}]"));
  }else await writeFile(exe,(await readFile(exe,'utf8')).replace('mode="complete"','mode="return"'));
  await writeFile(f.receiverPath,raw(receiverPlan));const parent=await runReception(f.receiverPath);assert.equal(parent.receiver.judgment.verdict,'RETURN_FOR_WORK');
  const memberVerification=join(f.root,'member-a-own-verification');if(!monitored)await verify({snapshots:[f.snapshots[0]!],objects:f.objects,plan:join(f.root,'units-test.json'),output:memberVerification});const packet=await readPacket(f.snapshots[0]!,memberVerification,join(f.root,'integration-context.json')),member=monitored?(()=>{const db=new DatabaseSync(join(f.store,'queue.sqlite'),{readOnly:true});try{const row=db.prepare('SELECT items.id AS item,packets.id AS packet,packets.fingerprint FROM items JOIN packets ON packets.id=items.current_packet WHERE items.id=?').get(seededMember.item) as any;return row;}finally{db.close();}})():f.q.import(packet);assert.deepEqual(packet.summary.gaps,['sample_failure_or_incomplete_comparison']);
  const original=f.q.receiverState(parent.operation),receipt=native?
    registeredNativeReceiver(original.receiver,sha=>f.q['blob'](sha))!:
    JSON.parse(await readFile(join(original.receiver.directory,'claude/completed.json'),'utf8')),association={schemaVersion:1,kind:'tongxu-integration-member-return',id:'repair-selected-label-member',integration:f.request.id,reception:{operation:parent.operation,packet:original.result.packet,bindingHash:original.receiver.bindingHash,judgmentId:original.receiver.judgmentId,inputSha256:original.receiver.inputSha256,finalSha256:hash(receipt.finalText)},member:{index:0,H:f.A,B:f.B,manifestSha256:f.packet.summary.composition!.subject.members[0]!.manifestHash,item:member.item,packet:member.packet,fingerprint:monitored?member.fingerprint:packet.fingerprint},scopeSha256:hash(canonical(f.context.scope)),arrangementSha256:hash(canonical(f.context.arrangement)),findingIndexes:[0],source:'explicit isolated defect introduced only in member A; parent return is data, separate member repair authorization required'};
  const docker=JSON.parse(await readFile(process.env.TONGXU_TEST_DOCKER_CONFIG!,'utf8')),testPlan=join(f.root,'member-repair-tests.json');await writeFile(testPlan,raw({schemaVersion:2,executor:docker,tools:[{id:'existing-label-tests',argv:[docker.node,'test/normalize.test.mjs'],timeoutMs:10000}]}));
  const request={schemaVersion:1,kind:'tongxu-project-repair-request',executionRoot:join(f.root,'managed-member'),objects:f.objects,candidate:{kind:'github-pr',repository:'fixture/reception',pr:10,H:f.A,B:f.B,target:'fixture'},allowedPaths:['src/normalize.mjs'],materialPaths:['src/normalize.mjs','src/index.mjs','test/normalize.test.mjs','README.md'],protectedPaths:['test/normalize.test.mjs'],contract:'Trim labels; empty becomes Untitled, preserve nonempty values and exports. This selected member intentionally does not stand alone under the units contract: preserve its scale value, then require recomposition with the other fixed member and independent validation.',testPlan,testPlanSha256:hash(await readFile(testPlan)),findings:[],authorization:{source:'User-authorized bounded isolated fixture repair only; managed member workspace, no author workspace or remote writes',allowRepair:true,allowReconcileEnded:true,maxRepairRounds:3},demonstrationFixture:true,generatedDirectories:[]},requestPath=join(f.root,'member-project-request.json');await writeFile(requestPath,raw(request));
  const selectionPath=join(f.root,'member-return-request.json');await writeFile(selectionPath,raw(association));
  const prepareRepair=async()=>{const recorded=f.q.integrationMemberReturns().record(raw(association)),memberReturn={id:recorded.id,requestSha256:recorded.requestSha256,sourceSha256:recorded.sourceSha256},begun=f.q.begin(member.item,'explicit-member-repair-source');if(begun.status==='running')f.q.evaluate(begun.operation);
  const p={schemaVersion:1,kind:'tongxu-queue-repair',store:f.store,operation:begun.operation,packet:member.packet,judgmentId:original.receiver.judgmentId,bindingHash:original.receiver.bindingHash,context:f.context,request:requestPath,requestSha256:hash(await readFile(requestPath)),config:model.configPath,configSha256:hash(await readFile(model.configPath)),memberReturn},planPath=join(f.root,'member-repair-plan.json');await writeFile(planPath,raw(p));
  return {...f,model,link,parent,original,association,member,memberReturn,memberOperation:begun.operation,request,requestPath,p,planPath,receiverPlan};};
  return {...f,model,link,parent,original,association,member,selectionPath,request,requestPath,receiverPlan,prepareRepair,originalSource,observeOriginalSource};
}
export async function memberRepairFixture(t:test.TestContext,modelMode='project'){return (await memberInputFixture(t,modelMode)).prepareRepair();}
