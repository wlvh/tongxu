import fsSync from 'node:fs';
import {LiveProcess} from '../../src/live-process.js';
import {readEndedReadonlyImplementationFailure} from '../../src/implementation-readonly-failure.js';
import {ProjectWork} from '../../src/project-work.js';
import {IssueImplementations} from '../../src/issue-implementation-store.js';
import {assertWorkCurrent,captureWorkBilling,sealWorkCurrent} from '../../src/project-work-current.js';
import {retainedProjectAdditions} from '../../src/implementation-edits.js';
import {readFailedValidationTests,readLatestProjectToolValidation} from '../../src/implementation-validation.js';
import {fixtureOwnerObservation} from '../../src/authority-source.js';
import {randomUUID} from 'node:crypto';
import {messageFixture} from '../w6/message-fixture.js';
import {messageAuthority} from '../w6/message-authority-fixture.js';
import {fixture as ledgerFixture} from '../resources/provider-fixture.js';
import {ResourceRecords} from '../../src/resource-store.js';
import {startWorkbench} from '../../src/workbench.js';
import {type ProjectChatScope,type SupplementTarget} from '../../src/project-chat.js';
import type {GitHubReaderFactory} from '../../src/github-projects.js';
import {canonical} from '../../src/comparison.js';
import {projectSecretarySchema,BoundedCodexSession} from '../../src/repair-native.js';
import {readCodingWorkflowSource} from '../../src/coding-workflow-source.js';
import {prepareWorkProposal} from '../../src/project-work-preparation.js';
import {projectValidationConstraint} from '../../src/work-validation-definition.js';
import type {IssueReviewApproval} from '../../src/project-issue-review.js';
import {ProjectWorkStore} from '../../src/project-work-store.js';
import {DatabaseSync,backup} from 'node:sqlite';
import { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile, readFile, chmod, readdir, rm, cp, symlink, rename } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, basename, dirname } from 'node:path';
import { fixture, revokeInOtherProcess } from '../w5/repair-fixture.js';
import {prepareProjectRepair, testProject, checkPreparedProjectTest, projectModelTestResult, reconcileProjectTests, bindProjectTestToCandidate, needsProjectReviewBindingSupplement } from '../../src/project-repair.js';
import { runRepair } from '../../src/repair.js';
import {prepareIssueImplementation,runIssueImplementation,type ImplementationRequest} from '../../src/issue-implementation.js';
import {prepareTaskOwner} from '../../src/tasks.js';
import {runMessages} from '../../src/messages.js';
import {TaskControls} from '../../src/task-controls.js';
import {IssueImplementationControls} from '../../src/issue-implementation-controls.js';
import {QueueStore} from '../../src/queue-store.js';
import {TaskRecords} from '../../src/task-store.js';
import { git, tree, treeHash, orderedProjectTree, exists, acquireWorkspace, releaseWorkspace, RepairTools, commitScopedCandidate, projectFileMovesVersion, type Grant } from '../../src/repair-workspace.js';
import { hash } from '../../src/snapshot.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec = promisify(execFile);
import {prepareWorkEnvironment,readWorkEnvironment,assertWorkEnvironmentEnded} from '../../src/project-work-environment.js';
import { dependencyDigest } from '../../src/sandbox.js';
import {parseDevelopmentTask} from '../../src/task-contract.js';
import {observeTaskWorkspace} from '../../src/task-source.js';
import {runTaskContactChoice,observeTaskContactChoice,cancelTaskChoiceOwnerContact,type TaskContactChoice} from '../../src/task-contact-choice.js';
import {docker, fixtureRoots, test, project, implementationProject, readonlyImplementationFixture, waitForTestThenTimeout, implementationClaim, endedTimeoutTest, stopImplementationInOtherProcess} from './fixture.js';
import {firstUseProjectWork} from './first-use-fixture.js';

test('project fixture cleanup keeps the original root until all teardown callbacks finish', async t => {
  const root = await mkdtemp(join(tmpdir(), 'tongxu-cleanup-order-'));
  fixtureRoots.get(t)!.push(root);
  const marker = join(root, 'state');
  await writeFile(marker, 'running');
  t.after(async () => {
    assert.equal(await readFile(marker, 'utf8'), 'running');
    await writeFile(marker, 'closed');
  });
  t.after(async () => {
    assert.equal(await readFile(marker, 'utf8'), 'closed');
  });
});

test('fixed project input is repaired and tested in isolated copies, then independently reviewed, with no author changes or duplicate dispatch', async t => {
  const f = await project(t), result = await runRepair(f.plan, f.operation);
  assert.equal(result.status, 'completed'); assert.equal(result.actualRepairPerformed, true); assert.equal(result.projectRepair, true); assert.equal(result.after.repository, 'local/project-repair');
  assert.deepEqual(result.sourceCandidate, f.request.candidate); assert.notEqual(result.after.H, f.request.candidate.H); assert.equal((result.data as any).tests.passed, true);
  assert.deepEqual(await tree(f.objects, true), f.originalTree); assert.equal(await git(f.objects, ['rev-parse', 'HEAD']), f.request.candidate.H);
  const trace = await readFile(f.trace), again = await prepareProjectRepair(f.configPath, f.requestPath, join(f.root, 'managed-project'));
  assert.equal(again.plan, f.plan); assert.equal(again.operation, f.operation);
  assert.deepEqual(await runRepair(again.plan, again.operation), result); assert.deepEqual(await readFile(f.trace), trace);
  const binding = (result.data as any).testCandidateBinding, tests = (result.data as any).tests;
  assert.equal(binding.candidate.H, result.after.H); assert.equal(binding.candidateTree, await git(f.workspace, ['rev-parse', result.after.H + '^{tree}']));
  assert.equal(binding.testedTree, binding.candidateTree); assert.notEqual(binding.testedCommit, result.after.H); assert.equal(binding.commitMetadataEquivalent, false);
  const reviewInput = JSON.parse(await readFile(join(f.operation, 'attempt-1/review-1/inputs.json'), 'utf8'))[0].input;
  assert.deepEqual(JSON.parse(reviewInput.slice(reviewInput.lastIndexOf('\n') + 1)).testCandidateBinding, binding);
  const oldPacket = 'Explicit legacy test packet\n' + JSON.stringify({ candidate: result.after, tests });
  assert.equal(needsProjectReviewBindingSupplement(oldPacket, result.after), true);
  assert.equal(needsProjectReviewBindingSupplement(reviewInput, result.after), false);
  assert.throws(() => needsProjectReviewBindingSupplement(oldPacket, result.before), /previous_review_candidate_mismatch/);
  assert.throws(() => needsProjectReviewBindingSupplement(JSON.stringify({ candidate: result.after, testCandidateBinding: true }), result.after), /previous_review_test_binding_invalid/);
  await assert.rejects(bindProjectTestToCandidate(f.workspace, result.after, { ...tests, T: '0'.repeat(40) }), /project_candidate_test_tree_mismatch/);
  await assert.rejects(bindProjectTestToCandidate(f.workspace, result.before, tests), /project_candidate_test_tree_mismatch/);
  await writeFile(join(f.workspace, 'src/normalize.mjs'), 'changed after completed tests');
  await assert.rejects(bindProjectTestToCandidate(f.workspace, result.after, tests), /project_candidate_test_tree_mismatch/);
});
test('registered validation tests a new nested executable source through an existing caller and binds the candidate tree', async t => {
  const f=await project(t);
  const added='src/fallbacks/default-label.mjs';
  const addedPath=join(f.workspace,added);
  await mkdir(dirname(addedPath));
  await writeFile(addedPath,"export const defaultLabel = 'Untitled';\n");
  await chmod(addedPath,0o755);
  await writeFile(join(f.workspace,'src/index.mjs'),"import {defaultLabel} from './fallbacks/default-label.mjs';\nexport function normalizeLabel(value){return value.trim() || defaultLabel;}\n");
  const tests=await testProject(f.workspace,join(f.root,'test-nested-addition'),f.projectPlan.project);
  assert.equal(tests.executionHealthy,true);
  assert.equal(tests.passed,true);
  const work=join(f.root,'test-nested-addition','work');
  assert.match(await git(work,['ls-tree',tests.H,'--',added]),/^100755 blob [0-9a-f]+\t/);
  await git(f.workspace,['add','--',added,'src/index.mjs']);
  await git(f.workspace,['-c','user.name=fixture','-c','user.email=fixture@localhost','-c','commit.gpgSign=false','commit','-m','include new candidate source']);
  const H=await git(f.workspace,['rev-parse','HEAD']);
  assert.equal((await bindProjectTestToCandidate(f.workspace,{...f.request.candidate,H},tests)).candidateTree,tests.T);
  assert.deepEqual(await tree(f.objects,true),f.originalTree);
});
test('retained native files enter a separate owned checkout and the handoff binds that exact tree',async t=>{
  const f=await project(t);
  await mkdir(f.operation,{mode:0o700});
  const initial=await tree(f.workspace,true,true);
  const registered=JSON.parse(await readFile(f.projectPlan.grant,'utf8')) as Grant;
  const grant:Grant={...registered,allowedPaths:[],projectFiles:{protectedPaths:['test/normalize.test.mjs']}};
  const lease=await acquireWorkspace(f.workspace,f.operation,false,grant);
  const gate=new RepairTools(f.workspace,f.operation,grant,lease,docker.node,initial,f.projectPlan.candidate.H,
    undefined,undefined,undefined,undefined,undefined,initial,true);
  const file='src/resumed/implementation.mjs',work=Object.assign(Object.create(null),initial),text='export const retained = true;\n';
  delete work['README.md'];
  work[file]={sha256:hash(text),bytes:Buffer.byteLength(text),text,executable:0o111};
  const retained=orderedProjectTree(work);
  await assert.rejects(gate.seedRetainedNativeChanges({...retained,'test/normalize.test.mjs':work[file]}),/out_of_scope_workspace_change/);
  assert.deepEqual(await tree(f.workspace,true,true),initial);
  await gate.seedRetainedNativeChanges(retained);
  const current=await tree(f.workspace,true,true);
  assert.deepEqual(current,retained);
  await gate.handoff('original-session','resumed_implementer_session');
  gate.assertInitialImplementationHandoff('original-session',treeHash(current));
  assert.throws(()=>gate.assertInitialImplementationHandoff('another-session',treeHash(current)),/implementation_write_handoff_changed/);
  assert.throws(()=>gate.assertInitialImplementationHandoff('original-session'),/implementation_write_handoff_changed/);
  assert.deepEqual(await tree(f.objects,true),f.originalTree);
  await releaseWorkspace(f.workspace,lease,'fixture_retained_native_complete');
});
test('retained ignored Git rename and 65 staged additions survive an interrupted test preparation',async t=>{
  const f=await project(t);
  await mkdir(f.operation,{mode:0o700});
  const initial=await tree(f.workspace,true,true),source=f.objects;
  const registered=JSON.parse(await readFile(f.projectPlan.grant,'utf8')) as Grant;
  const grant:Grant={...registered,allowedPaths:[],projectFiles:{protectedPaths:['test/normalize.test.mjs']}};
  const lease=await acquireWorkspace(f.workspace,f.operation,false,grant);
  const gate=new RepairTools(f.workspace,f.operation,grant,lease,docker.node,initial,f.projectPlan.candidate.H,
    undefined,undefined,undefined,undefined,undefined,initial,true);
  await writeFile(join(source,'.gitignore'),'*.txt\n');
  await git(source,['mv','README.md','README.txt']);
  await writeFile(join(source,'unowned.txt'),'ignored');
  const names=Array.from({length:64},(_,i)=>'new-'+i+'.mjs');
  for(const name of names)await writeFile(join(source,name),'export default 1;');
  await git(source,['add','--',...names]);
  const retained=await tree(source,true,true),index=await readFile(join(source,'.git/index'));
  await gate.seedRetainedNativeChanges(retained,source);
  assert.deepEqual(await tree(f.workspace,true,true),retained);
  assert.equal(await exists(join(f.workspace,'unowned.txt')),false);
  assert.deepEqual(await readFile(join(source,'.git/index')),index);
  assert.equal(await git(f.workspace,['ls-files','--','README.txt']),'README.txt');
  const directory=join(f.root,'prepared'),contract={...f.projectPlan.project,projectFiles:true,nativeWorkingTree:true};
  // End the fixture controller at the last synchronous boundary before Docker.
  const child=[
    "import fs from 'node:fs';import {syncBuiltinESMExports} from 'node:module';",
    "const write=fs.writeFileSync;fs.writeFileSync=(path,data,...rest)=>{",
    "if(path.includes('test-progress.json.')&&JSON.parse(data).phase==='runtime_requested')process.exit(0);",
    "return write(path,data,...rest);};syncBuiltinESMExports();",
    "const {testProject}=await import("+JSON.stringify(new URL('../../src/project-repair.js',import.meta.url).href)+");",
    "await testProject(..."+JSON.stringify([f.workspace,directory,contract])+");process.exit(1);"
  ].join('\n');
  await exec(process.execPath,['--input-type=module','-e',child]);
  const pid=JSON.parse(await readFile(join(directory,'test-intent.json'),'utf8')).controllerPid;
  const check=()=>checkPreparedProjectTest(f.workspace,directory,contract,pid);
  await check();
  const launch=join(directory,'git-setup-5','launch.json'),original=await readFile(launch),last=JSON.parse(original.toString());
  assert.equal(last.args.at(-2),'--');
  last.args[last.args.length-1]='unowned.txt';await writeFile(launch,JSON.stringify(last));
  await assert.rejects(check,/project_test_preparation_not_verified/);
  await writeFile(launch,original);
  await writeFile(join(f.workspace,names[0]!),'mismatch');
  await assert.rejects(check,/repair_preserved_index_requires_explicit_reconciliation/);
  await releaseWorkspace(f.workspace,lease,'fixture_retained_native_complete');
});
test('a new correction context may answer only for the retained tree it actually received',async t=>{
  const f=await project(t);
  await mkdir(f.operation,{mode:0o700});
  const initial=await tree(f.workspace,true,true);
  const registered=JSON.parse(await readFile(f.projectPlan.grant,'utf8')) as Grant;
  const grant:Grant={...registered,allowedPaths:[],projectFiles:{protectedPaths:['test/normalize.test.mjs']}};
  const lease=await acquireWorkspace(f.workspace,f.operation,false,grant);
  await writeFile(join(f.workspace,'src/retained.mjs'),'export const previous=true;');
  const current=await tree(f.workspace,true,true);
  const gate=new RepairTools(f.workspace,f.operation,grant,lease,docker.node,current,f.projectPlan.candidate.H,
    undefined,undefined,undefined,undefined,undefined,initial,true);
  gate.handoffVerifiedNativeCorrection('current','new_implementer_context');
  gate.assertInitialImplementationHandoff('current',treeHash(current),'new_implementer_context');
  for(const probe of [
    ()=>gate.assertInitialImplementationHandoff('older',treeHash(current),'new_implementer_context'),
    ()=>gate.assertInitialImplementationHandoff('current',treeHash(initial),'new_implementer_context'),
    ()=>gate.assertInitialImplementationHandoff('current',treeHash(current),'resumed_implementer_session')
  ])assert.throws(probe,/implementation_write_handoff_changed/);
  await releaseWorkspace(f.workspace,lease,'fixture_external_native_complete');
  assert.throws(()=>gate.assertInitialImplementationHandoff('current',treeHash(current),'new_implementer_context'));
});
test('registered validation refuses a source file missing from the actual candidate Git tree', async t => {
  const f=await project(t,true);
  await writeFile(join(f.workspace,'.gitignore'),'local-only.mjs\n');
  await writeFile(join(f.workspace,'local-only.mjs'),'export const localOnly = true;\n');
  const directory=join(f.root,'test-untracked-input');
  await assert.rejects(testProject(f.workspace,directory,f.projectPlan.project),/project_test_worktree_file_missing_from_candidate/);
  assert.equal(await exists(join(directory,'runtime')),false);
});
test('registered validation rejects Git newline transformations before Docker', async t => {
  const f=await project(t,true);
  const added='src/nested/line.mjs';
  await mkdir(join(f.workspace,'src/nested'));
  for(const [eol,ending,error] of [
    ['lf','\r\n','project_test_candidate_blob_or_mode_mismatch'],
    ['crlf','\n','project_test_candidate_checkout_mismatch'],
  ]){
    await writeFile(join(f.workspace,'.gitattributes'),added+' text eol='+eol+'\n');
    await writeFile(join(f.workspace,added),'export const value = 1;'+ending);
    const directory=join(f.root,'test-newline-'+eol);
    await assert.rejects(testProject(f.workspace,directory,f.projectPlan.project),{message:error+':'+added});
    assert.equal(await exists(join(directory,'runtime')),false);
  }
});
test('registered sparse validation preserves BOM bytes through Docker and candidate binding', async t => {
  const path='src/normalize.mjs';
  const f=await project(t,true,[docker.node,'-e',
    "const fs=require('node:fs'),assert=require('node:assert/strict');assert.equal(fs.readFileSync('src/normalize.mjs').subarray(0,3).toString('hex'),'efbbbf');assert.equal(fs.existsSync('.git'),false)"]);
  const file=join(f.workspace,path);
  const bytes=Buffer.concat([Buffer.from('efbbbf','hex'),await readFile(file)]);
  await writeFile(file,bytes);
  await git(f.workspace,['add','--',path]);
  await git(f.workspace,['-c','user.name=fixture','-c','user.email=fixture@localhost','-c','commit.gpgSign=false','commit','-m','include BOM']);
  const H=await git(f.workspace,['rev-parse','HEAD']);
  const directory=join(f.root,'test-sparse-bom');
  const tests=await testProject(f.workspace,directory,{...f.projectPlan.project,materialView:'selected_files'});
  assert.equal(tests.passed,true);
  assert.deepEqual(await readFile(join(directory,'work',path)),bytes);
  assert.deepEqual(await readFile(join(directory,'material-work',path)),bytes);
  assert.equal((await bindProjectTestToCandidate(f.workspace,{...f.request.candidate,H},tests)).candidateTree,tests.T);
});
test('the project file gate reads another caller, creates one new file and commits the exact tested project tree', async t => {
  const f=await project(t);
  await mkdir(f.operation,{mode:0o700});
  await mkdir(join(f.operation,'attempt-1'),{mode:0o700});
  const existing=JSON.parse(await readFile(f.projectPlan.grant,'utf8')) as Grant;
  const grant:Grant={...existing,allowedPaths:[],materialPaths:['src/normalize.mjs'],projectFiles:{protectedPaths:['test/normalize.test.mjs']}};
  const lease=await acquireWorkspace(f.workspace,f.operation,false,grant);
  let stopped=false;
  const candidate=f.projectPlan.candidate;
  const gate=new RepairTools(f.workspace,f.operation,grant,lease,docker.node,await tree(f.workspace,true),candidate.H,
    directory=>testProject(f.workspace,directory,f.projectPlan.project),effect=>{if(stopped)throw new Error('fixture_stopped');effect?.();});
  await gate.handoff('fixture-engineer','new_implementer_context');
  gate.assertInitialImplementationHandoff('fixture-engineer');
  assert.throws(()=>gate.assertInitialImplementationHandoff('other-session'),/implementation_write_handoff_changed/);
  const handoffFile=join(f.operation,'handoff-'+lease.generation+'-1.json'),handoffBytes=await readFile(handoffFile);
  await writeFile(handoffFile,'{}');
  assert.throws(()=>gate.assertInitialImplementationHandoff('fixture-engineer'),/implementation_write_handoff_changed/);
  await writeFile(handoffFile,handoffBytes);
  const invoke=(tool:string,args:object,callId:string)=>gate.call({tool,arguments:args,callId});
  const missingPath='src/fallbacks/default-label.mjs';
  const missing=await invoke('tongxu_read_file',{path:missingPath},'missing-source');
  assert.equal(missing.success,false);
  assert.deepEqual(JSON.parse(missing.contentItems[0]!.text),{path:missingPath,unavailable:'not_regular_project_file'});
  assert.deepEqual(await invoke('tongxu_read_file',{path:missingPath},'missing-source'),missing);
  await assert.rejects(invoke('tongxu_read_file',{path:'../outside.mjs'},'invalid-read'),/read_path_outside_material/);
  const caller=JSON.parse((await invoke('tongxu_read_file',{path:'src/index.mjs'},'caller')).contentItems[0]!.text);
  const incomplete={path:'src/index.mjs',text:'this replacement must not be applied'};
  const refused=await invoke('tongxu_replace_file',incomplete,'missing-digest');
  assert.equal(refused.success,false);
  assert.equal(JSON.parse(refused.contentItems[0]!.text).problem,'expected_sha256_required');
  assert.deepEqual(await invoke('tongxu_replace_file',incomplete,'missing-digest'),refused);
  assert.equal(hash(await readFile(join(f.workspace,'src/index.mjs'))),caller.sha256);
  const added={path:'src/fallbacks/default-label.mjs',text:"export const label='Untitled';\n",mode:'100755'};
  await assert.rejects(invoke('tongxu_create_file',{...added,path:'../escape.mjs'},'escape'),/create_denied/);
  await assert.rejects(invoke('tongxu_create_file',{...added,path:'test/normalize.test.mjs'},'protected'),/create_denied/);
  await invoke('tongxu_create_file',added,'new-source');
  await assert.rejects(invoke('tongxu_create_file',added,'existing'),/create_denied/);
  await invoke('tongxu_replace_file',{path:'src/index.mjs',expectedSha256:caller.sha256,text:"import {label} from './fallbacks/default-label.mjs';\nexport function normalizeLabel(value){return value.trim() || label;}\n"},'replace-caller');
  const tests=JSON.parse((await invoke('tongxu_run_tests',{},'test-candidate')).contentItems[0]!.text);
  assert.equal(tests.passed,true);
  const result=await commitScopedCandidate(f.workspace,f.operation,'attempt-1',1,candidate,await gate.check(),grant,gate,'include project addition');
  assert.match(result.diff,/new file mode 100755/);assert.match(result.diff,/src\/fallbacks\/default-label.mjs/);
  assert.equal((await bindProjectTestToCandidate(f.workspace,result.candidate,tests)).candidateTree,tests.T);
  stopped=true;
  await assert.rejects(invoke('tongxu_create_file',{...added,path:'never-created.mjs'},'stopped'),/fixture_stopped/);
  assert.equal(await exists(join(f.workspace,'never-created.mjs')),false);
  await releaseWorkspace(f.workspace,lease,'completed');
  assert.deepEqual(await tree(f.objects,true),f.originalTree);
});
test('project-scoped delete and rename preserve the validated Git candidate and reject stale or protected paths',async t=>{
  const f=await project(t,false,[docker.node,'--input-type=module','--eval',"import fs from 'node:fs'; import assert from 'node:assert/strict'; import {normalizeLabel} from './src/index.mjs'; assert.equal(fs.existsSync('obsolete'),false); assert.equal(fs.existsSync('.git'),false); assert.equal(normalizeLabel(' '),'Untitled');"],undefined,'project',{obsoleteDirectory:true});
  await mkdir(f.operation,{mode:0o700});
  await mkdir(join(f.operation,'attempt-1'),{mode:0o700});
  const registered=JSON.parse(await readFile(f.projectPlan.grant,'utf8')) as Grant;
  const grant:Grant={...registered,allowedPaths:[],projectFiles:{protectedPaths:['test/normalize.test.mjs']}};
  const lease=await acquireWorkspace(f.workspace,f.operation,false,grant);
  const initial=await tree(f.workspace,true),candidate=f.projectPlan.candidate;
  await writeFile(join(f.operation,'initial-tree.json'),JSON.stringify(initial));
  const gate=new RepairTools(f.workspace,f.operation,grant,lease,docker.node,initial,candidate.H,
    directory=>testProject(f.workspace,directory,{...f.projectPlan.project,projectFiles:true}));
  await gate.handoff('fixture-engineer','new_implementer_context');
  const invoke=(tool:string,args:object,callId:string)=>gate.call({tool,arguments:args,callId});
  const source='src/normalize.mjs',destination='src/shared/normalize.mjs',expectedSha256=initial[source]!.sha256;
  await assert.rejects(invoke('tongxu_rename_file',{path:source,destination:'src/index.mjs',expectedSha256},'collision'),/change_denied/);
  await assert.rejects(invoke('tongxu_rename_file',{path:source,destination,expectedSha256:'f'.repeat(64)},'stale'),/change_denied/);
  await assert.rejects(invoke('tongxu_delete_file',{path:'test/normalize.test.mjs',expectedSha256:initial['test/normalize.test.mjs']!.sha256},'protected'),/change_denied/);
  await invoke('tongxu_rename_file',{path:source,destination,expectedSha256},'rename');
  await invoke('tongxu_delete_file',{path:'README.md',expectedSha256:initial['README.md']!.sha256},'delete');
  const intermediate='src/shared/intermediate.mjs',helper='src/shared/helper.mjs';
  await invoke('tongxu_rename_file',{path:'obsolete/helper.mjs',destination:intermediate,expectedSha256:initial['obsolete/helper.mjs']!.sha256},'rename-helper');
  const helperContent='export const label = 2;\n';
  await invoke('tongxu_replace_file',{path:intermediate,expectedSha256:initial['obsolete/helper.mjs']!.sha256,text:helperContent},'edit-helper');
  await invoke('tongxu_rename_file',{path:intermediate,destination:helper,expectedSha256:hash(helperContent)},'rename-helper-again');
  const scope=grant.projectFiles!;
  assert.deepEqual((await retainedProjectAdditions(f.workspace,f.operation,candidate.H,scope)).additions,[helper,destination]);
  const checkpoint=join(f.operation,'calls','edit-helper.json'),receipt=await readFile(checkpoint);
  try{
    await writeFile(checkpoint,JSON.stringify({...JSON.parse(receipt.toString()),afterTreeSha256:'0'.repeat(64)}));
    await assert.rejects(retainedProjectAdditions(f.workspace,f.operation,candidate.H,scope),/implementation_edit_receipt_changed/);
  }finally{await writeFile(checkpoint,receipt);}

  await invoke('tongxu_replace_file',{path:'src/index.mjs',expectedSha256:initial['src/index.mjs']!.sha256,text:"import {normalizeLabel as trim} from './shared/normalize.mjs';\nexport function normalizeLabel(value){return trim(value) || 'Untitled';}\n"},'caller');
  const tests=JSON.parse((await invoke('tongxu_run_tests',{},'test-candidate')).contentItems[0]!.text);
  assert.equal(tests.passed,true);
  const result=await commitScopedCandidate(f.workspace,f.operation,'attempt-1',1,candidate,await gate.check(),grant,gate,'apply project file changes');
  assert.match(result.diff,/rename from src\/normalize\.mjs/);assert.match(result.diff,/deleted file mode 100644/);
  assert.match(await git(f.workspace,['diff','--name-status',candidate.H,result.candidate.H]),/R100\s+src\/normalize\.mjs\s+src\/shared\/normalize\.mjs/);
  assert.deepEqual(await readFile(join(f.workspace,destination)),await readFile(join(f.objects,source)));
  assert.equal((await bindProjectTestToCandidate(f.workspace,result.candidate,tests)).candidateTree,tests.T);
  const tested=join(f.operation,'tests','tool-test-candidate'),mounted=join(tested,'candidate-checkout');
  assert.equal(await exists(join(tested,'work','obsolete')),true);
  assert.equal(await exists(join(mounted,'obsolete')),false);
  assert.equal(JSON.parse(await readFile(join(tested,'tool-0','execution.json'),'utf8')).paths.work,mounted);
  assert.equal(await exists(join(mounted,source)),false);
  assert.equal(await exists(join(mounted,'README.md')),false);
  await releaseWorkspace(f.workspace,lease,'completed');
  assert.deepEqual(await tree(f.objects,true),f.originalTree);
});
test('two real validations of the same project tree keep the later failure when the old success is replayed',async t=>{
  const f=await project(t);
  const original=JSON.parse(await readFile(f.projectPlan.grant,'utf8')) as Grant;
  const grant={...original,allowedPaths:[],projectFiles:{protectedPaths:f.projectPlan.project.protectedPaths}};
  const {candidate}=f.projectPlan,initial=await tree(f.workspace,true);
  await mkdir(f.operation,{mode:0o700});
  const lease=await acquireWorkspace(f.workspace,f.operation,false,grant);
  const deadline=Date.now()+15000;
  const testPlan=join(f.root,'same-tree-clock-test.json');
  const bytes=canonical({schemaVersion:2,executor:docker,tools:[{
    id:'retention-clock',argv:[docker.node,'--input-type=module','--eval','if (Date.now() >= '+deadline+') process.exitCode=1;'],timeoutMs:10000
  }]});
  await writeFile(testPlan,bytes);
  const p={...f.projectPlan.project,projectFiles:true as const,testPlan,testPlanSha256:hash(bytes)};
  const plan={...f.projectPlan,project:p};
  let realRuns=0;
  const gate=new RepairTools(f.workspace,f.operation,grant,lease,docker.node,initial,candidate.H,
    async directory=>{realRuns++;return projectModelTestResult(await testProject(f.workspace,directory,p));});
  try{
    await gate.handoff('fixture-same-tree-clock','new_implementer_context');
    const a={tool:'tongxu_run_tests',callId:'clock-pass',arguments:{}},b={...a,callId:'clock-fail'};
    const passed=await gate.call(a);
    assert.equal(JSON.parse(passed.contentItems[0]!.text).passed,true);
    await new Promise(resolve=>setTimeout(resolve,Math.max(0,deadline-Date.now()+25)));
    const failed=await gate.call(b);
    assert.equal(JSON.parse(failed.contentItems[0]!.text).passed,false);
    assert.deepEqual(await gate.call(a),passed);
    assert.equal(realRuns,2);
    const originals=await readdir(join(f.operation,'tests'));
    assert.deepEqual(originals.sort(),['tool-clock-fail','tool-clock-pass']);
    const pass=JSON.parse((await readFile(join(f.operation,'tests/tool-clock-pass/result.json'))).toString());
    const fail=JSON.parse((await readFile(join(f.operation,'tests/tool-clock-fail/result.json'))).toString());
    assert.equal(pass.T,fail.T);
    assert.equal(pass.candidateTreeSha256,fail.candidateTreeSha256);
    const capture=join(f.operation,'test-transport-replay');
    await mkdir(capture);
    const frame=(id:string,params:object,result:object)=>({request:{id,params},response:{result}});
    await writeFile(join(capture,'reconciled-tools.json'),canonical([frame('first',a,passed),frame('second',b,failed),frame('replayed',a,passed)]));
    const latest=await readLatestProjectToolValidation(f.operation,capture,plan);
    assert.equal(latest.callId,'clock-fail');
    assert.equal(latest.result.passed,false);
    t.diagnostic(JSON.stringify({tree:pass.T,actualDockerExecutions:realRuns,replayCall:a.callId,selectedCall:latest.callId,passed:latest.result.passed}));
  }finally{await releaseWorkspace(f.workspace,lease,'completed');}
});
test('green existing tests cannot automatically refute a finding outside their coverage', async t => {
  const f = await project(t, true), result = await runRepair(f.plan, f.operation);
  assert.equal(result.status, 'completed'); assert.equal(result.actualRepairPerformed, true);
  assert.match(await readFile(join(f.workspace, 'src/normalize.mjs'), 'utf8'), /Untitled/);
});
test('a candidate-controlled test cannot change the trusted input and pretend exit zero is a pass', async t => {
  const f = await project(t, false, [docker.node, '-e', "require('node:fs').writeFileSync('test/normalize.test.mjs','forged');"]);
  const result = await testProject(f.workspace, join(f.root, 'tamper-check'), f.projectPlan.project);
  assert.equal(result.passed, false); assert.equal(result.executionHealthy, true); assert.equal(result.tools[0]!.inputUnchanged, true); assert.match(result.tools[0]!.stderr, /EROFS|EACCES/);
  assert.deepEqual(await tree(f.objects, true), f.originalTree); assert.equal(treeHash(await tree(f.workspace, true)), treeHash(f.originalTree));
});
test('declared structured coverage is never accepted from an empty successful command', async t => {
  const f = await project(t, false, [docker.node, '-e', 'process.exit(0)'], ['required-case']);
  const result = await testProject(f.workspace, join(f.root, 'missing-coverage'), f.projectPlan.project);
  assert.equal(result.passed, false); assert.equal(result.tools[0]!.exitCode, 0); assert.equal(result.tools[0]!.sampleSet!.complete, false);
});
test('changed test plans and overlapping protected paths are rejected before native dispatch', async t => {
  const f = await project(t), trace = await readFile(f.trace);
  await writeFile(f.projectPlan.project.testPlan, '{}'); await assert.rejects(runRepair(f.plan, f.operation), /project_test_plan_changed/); assert.deepEqual(await readFile(f.trace), trace);
  await writeFile(f.requestPath, JSON.stringify({ ...f.request, executionRoot: join(f.root, 'rejected'), allowedPaths: ['test/normalize.test.mjs'] }));
  await assert.rejects(prepareProjectRepair(f.configPath, f.requestPath, join(f.root, 'rejected')), /invalid_project_repair_scope/); assert.deepEqual(await readFile(f.trace), trace);
});

test('an ended interrupted project writer recovers the exact modification after checking original Docker operations', async t => {
  const f = await project(t, false, undefined, undefined, 'project-interrupt');
  const code = `import {runRepair} from ${JSON.stringify(new URL('../../src/repair.js', import.meta.url).href)};try{await runRepair(${JSON.stringify(f.plan)},${JSON.stringify(f.operation)})}catch(e){console.error(e.message);process.exitCode=1}`;
  await assert.rejects(exec(process.execPath, ['--input-type=module', '-e', code]), /executor_closed_before_result/);
  const before = await readFile(f.trace, 'utf8'), beforeWrites = before.split('"name":"tongxu_replace_file"').length - 1;
  await chmod(join(f.workspace, 'src/index.mjs'), 0o755);
  await assert.rejects(runRepair(f.plan, f.operation, true), /out_of_scope_workspace_change/);
  await chmod(join(f.workspace, 'src/index.mjs'), 0o644);
  const result = await runRepair(f.plan, f.operation, true);
  assert.equal(result.status, 'completed_recovered_candidate'); assert.equal((result.data as any).writerTerminal, 'unknown_or_interrupted');
  assert.equal((await readFile(f.trace, 'utf8')).split('"name":"tongxu_replace_file"').length - 1, beforeWrites);
  assert.deepEqual(await tree(f.objects, true), f.originalTree);
});

test('a missing registered Docker capture keeps recovery unknown instead of assuming the old test ended', async t => {
  const f = await project(t), dir = join(f.root, 'lost-test-record'); await mkdir(dir, { mode: 0o700 });
  await writeFile(join(dir, 'test-intent.json'), JSON.stringify({kind:'registered-project-tests-v1',directory:dir,generatedDirectories:[],controllerPid:0,testPlanSha256:f.projectPlan.project.testPlanSha256}));
  await writeFile(join(dir, 'test-progress.json'), JSON.stringify({phase:'tool_requested',toolIndex:0}));
  await assert.rejects(reconcileProjectTests(dir, f.projectPlan.project), /project_test_capture_missing/);
});
test('unavailable submodule material is rejected before any native task, without modifying the source checkout', async t => {
  const f = await project(t), trace = await readFile(f.trace);
  await git(f.objects, ['update-index', '--add', '--cacheinfo', '160000,' + f.request.candidate.H + ',vendor']);
  await git(f.objects, ['-c', 'user.name=fixture', '-c', 'user.email=fixture@localhost', '-c', 'commit.gpgSign=false', 'commit', '-m', 'explicit missing submodule fixture']);
  const H = await git(f.objects, ['rev-parse', 'HEAD']);
  await writeFile(f.requestPath, JSON.stringify({ ...f.request, executionRoot: join(f.root, 'submodule-rejected'), candidate: { ...f.request.candidate, H } }));
  await assert.rejects(prepareProjectRepair(f.configPath, f.requestPath, join(f.root, 'submodule-rejected')), /project_submodule_material_unavailable/);
  assert.equal(await git(f.objects, ['rev-parse', 'HEAD']), H); assert.deepEqual(await readFile(f.trace), trace);
});
test('a fixed request cannot be moved to a new root to start another native task', async t => {
  const f = await project(t), before = await readFile(f.trace);
  await assert.rejects(prepareProjectRepair(f.configPath, f.requestPath, join(f.root, 'replacement-root')), /project_execution_root_changed/);
  await assert.rejects(runRepair(f.plan, join(f.root, 'replacement-operation')), /project_operation_changed/);
  assert.deepEqual(await readFile(f.trace), before);
});
test('a refuted project finding cannot be redispatched by changing the operation directory', async t => {
  const f = await project(t, true,undefined,undefined,'project-refuted');
  const result = await runRepair(f.plan, f.operation); assert.equal(result.status, 'skipped_refuted');
  const trace = await readFile(f.trace);
  await assert.rejects(runRepair(f.plan, join(f.root, 'replacement-operation')), /project_operation_changed/);
  assert.deepEqual(await runRepair(f.plan, f.operation), result); assert.deepEqual(await readFile(f.trace), trace);
});
test('unselected source printed by tests remains private and never enters fact or impact model inputs', async t => {
  const secret = 'EXPLICIT_FAKE_UNSELECTED_SOURCE_SENTINEL', f = await project(t, false, undefined, undefined, 'project', { secret });
  const result = await runRepair(f.plan, f.operation); assert.equal(result.status, 'completed');
  assert.match(await readFile(join(f.operation, 'attempt-1/baseline/tool-0/stdout'), 'utf8'), new RegExp(secret));
  for (const stage of [...result.codexStages, ...result.claudeStages]) assert.ok(!(await readFile(join(f.operation, stage, 'stdin.ndjson'), 'utf8')).includes(secret), stage);
});
test('large project snapshots and ordinary editor launch files survive committed-review interruption', async t => {
  const f = await project(t, false, undefined, undefined, 'project-review-interrupt', { large: true, editor: true });
  const code = `import {runRepair} from ${JSON.stringify(new URL('../../src/repair.js', import.meta.url).href)};try{await runRepair(${JSON.stringify(f.plan)},${JSON.stringify(f.operation)})}catch(e){console.error(e.message);process.exitCode=1}`;
  await assert.rejects(exec(process.execPath, ['--input-type=module', '-e', code]), /executor_closed_before_result/);
  const candidate = await readFile(join(f.operation, 'attempt-1/candidate-1.json')); assert.ok(candidate.length > 2 * 1024 * 1024);
  const H = await git(f.workspace, ['rev-parse', 'HEAD']), trace = await readFile(f.trace, 'utf8');
  const result = await runRepair(f.plan, f.operation, true); assert.equal(result.status, 'completed_recovered_candidate'); assert.equal(result.after.H, H);
  assert.equal((await readFile(f.trace, 'utf8')).split('"name":"tongxu_replace_file"').length, trace.split('"name":"tongxu_replace_file"').length);
  await runRepair(f.plan, f.operation); // large originals remain re-readable after sealing
});
test('new dependency shadows and transient protected-file edits are refused by runtime readonly mounts', async t => {
  for (const attack of ["const fs=require('node:fs');fs.mkdirSync('test/node_modules/checker',{recursive:true});fs.writeFileSync('test/node_modules/checker/index.js','module.exports=()=>true')", "const fs=require('node:fs'),p='test/normalize.test.mjs',b=fs.readFileSync(p);fs.writeFileSync(p,'');fs.writeFileSync(p,b)"]) {
    const f = await project(t, false, [docker.node, '-e', attack]), result = await testProject(f.workspace, join(f.root, 'runtime-readonly'), f.projectPlan.project);
    assert.equal(result.passed, false); assert.equal(result.tools[0]!.inputUnchanged, true);
    // Docker Desktop's recursive mkdir can report ENOENT for a nested readonly
    // destination; the original parent and the inspected readonly mount exist.
    assert.ok((await readFile(join(f.root, 'runtime-readonly/work/test/normalize.test.mjs'))).length > 0);
    assert.match(result.tools[0]!.stderr, /EROFS|EACCES|ENOENT/);
    const record = JSON.parse(await readFile(join(f.root, 'runtime-readonly/tool-0/execution.json'), 'utf8'));
    assert.equal(record.after.Mounts.find((m: any) => m.Destination === '/work').RW, false);
  }
});
test('registered build outputs are writable only during their producer and frozen for the final verification', async t => {
  const f = await project(t, false, undefined, undefined, 'project', { generated: ['dist'] });
  const plan = JSON.parse(await readFile(f.projectPlan.project.testPlan, 'utf8'));
  plan.tools = [
    { id: 'fixed-build', argv: [docker.node, '-e', "require('node:fs').writeFileSync('dist/output.txt','compiled')"], timeoutMs: 10000, writableOutputs: ['dist'] },
    { id: 'fixed-verify', argv: [docker.node, '-e', "const fs=require('node:fs'),assert=require('node:assert/strict');assert.equal(fs.readFileSync('dist/output.txt','utf8'),'compiled');assert.throws(()=>fs.writeFileSync('dist/output.txt','forged'),/EROFS|EACCES/);"], timeoutMs: 10000 }
  ];
  await writeFile(f.projectPlan.project.testPlan, JSON.stringify(plan)); f.projectPlan.project.testPlanSha256 = hash(await readFile(f.projectPlan.project.testPlan));
  const result = await testProject(f.workspace, join(f.root, 'registered-output'), f.projectPlan.project);
  assert.equal(result.passed, true); assert.equal(result.tools.length, 2);
  for (const [index, writable] of [true, false].entries()) {
    const record = JSON.parse(await readFile(join(f.root, 'registered-output/tool-' + index + '/execution.json'), 'utf8'));
    assert.equal(record.after.Mounts.find((m: any) => m.Destination === '/work/dist').RW, writable);
  }
  plan.tools[0].argv = [docker.node, '-e', "const fs=require('node:fs');fs.mkdirSync('dist/node_modules/checker',{recursive:true});fs.writeFileSync('dist/node_modules/checker/index.js','fake')"];
  await writeFile(f.projectPlan.project.testPlan, JSON.stringify(plan)); f.projectPlan.project.testPlanSha256 = hash(await readFile(f.projectPlan.project.testPlan));
  const attack = await testProject(f.workspace, join(f.root, 'forbidden-generated-dependency'), f.projectPlan.project);
  assert.equal(attack.passed, false); assert.equal(attack.tools.length, 1); assert.equal(attack.tools[0]!.generatedArtifacts.valid, false);
});
test('readonly project inputs have a prepared readonly dependency mount without shadowing tracked source', async t => {
  const f = await project(t), dependencies = join(f.root, 'node_modules');
  await mkdir(dependencies); await writeFile(join(dependencies, 'sentinel.json'), '{"fixed":true}');
  const plan = JSON.parse(await readFile(f.projectPlan.project.testPlan, 'utf8'));
  plan.dependencyDirectory = dependencies;
  plan.tools[0].argv = [docker.node, '-e', "const fs=require('node:fs'),assert=require('node:assert/strict');assert.equal(require('/work/node_modules/sentinel.json').fixed,true);assert.throws(()=>fs.writeFileSync('/work/node_modules/sentinel.json','forged'),/EROFS|EACCES/)"];
  await writeFile(f.projectPlan.project.testPlan, JSON.stringify(plan)); f.projectPlan.project.testPlanSha256 = hash(await readFile(f.projectPlan.project.testPlan)); f.projectPlan.project.dependencyHash = await dependencyDigest(dependencies);
  const result = await testProject(f.workspace, join(f.root, 'readonly-dependency'), f.projectPlan.project);
  assert.equal(result.passed, true); assert.equal(result.tools[0]!.dependenciesUnchanged, true);
  const registered=join(f.root,'native-dependency');
  const native={...f.projectPlan.project,projectFiles:true,nativeWorkingTree:true};
  const original=await testProject(f.workspace,registered,native);
  assert.ok(original.passed);
  const read=()=>readFailedValidationTests(registered,{...f.projectPlan,project:native},false);
  assert.equal((await read()).result.T,original.T);
  const mount=join(registered,'candidate-checkout','node_modules');
  await writeFile(join(mount,'unexpected.txt'),'cannot be hidden');
  await assert.rejects(read,/project_dependency_mount_changed/);
  await rm(mount,{recursive:true});
  await symlink(dependencies,mount);
  await assert.rejects(read,/project_dependency_mount_changed/);
  await mkdir(join(f.workspace, 'node_modules')); await writeFile(join(f.workspace, 'node_modules/tracked.json'), '{}');
  await assert.rejects(testProject(f.workspace, join(f.root, 'dependency-overlap'), f.projectPlan.project), /project_dependency_overlaps_source/);
});


test('selected material implementation preserves full Git history and unselected large/binary blobs in real Docker test binding',async t=>{
 const f=await implementationProject(t);await writeFile(join(f.objects,'unselected-large.txt'),'UNSELECTED-LARGE-SENTINEL'.repeat(20000));await writeFile(join(f.objects,'unselected.bin'),Buffer.from([255,0,254]));await writeFile(join(f.root,'outside-fixture-data'),'UNSELECTED_LINK_TARGET_SENTINEL');await symlink(join(f.root,'outside-fixture-data'),join(f.objects,'omitted-link'));await git(f.objects,['add','.']);await git(f.objects,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','unselected full repository']);
 const H=await git(f.objects,['rev-parse','HEAD']),body='Preserve trim and Untitled, support the explicit optional fallback.',scope={goals:[body],nonGoals:[],preserve:[],acceptance:['actual tests'],constraints:['selected existing files']},request:ImplementationRequest={schemaVersion:1,kind:'tongxu-issue-implementation',id:'selected-work',task:'a'.repeat(64),adoptedScope:{adoption:'b'.repeat(64),body:scope,bodySha256:hash(canonical(scope)),source:'fixture'},issue:{number:201,body,bodySha256:hash(body),adjudication:'explicit protocol fixture'},workspaceRequest:{...f.request,executionRoot:join(f.root,'selected-execution'),candidate:{...f.request.candidate,H,B:H},materialView:'selected_files'}};
 const prepared=await prepareIssueImplementation(f.configPath,request,request.workspaceRequest.executionRoot),plan=JSON.parse(await readFile(prepared.plan,'utf8'));
 assert.equal(await exists(join(plan.workspace,'unselected-large.txt')),false);assert.equal(await exists(join(plan.workspace,'unselected.bin')),false);assert.equal((await git(plan.workspace,['ls-files'])).split('\n').length,(await git(f.objects,['ls-files'])).split('\n').length);
 const result=await runIssueImplementation(prepared.plan,hash(await readFile(prepared.plan)),request,prepared.operation,{refresh:async()=>{},unsent:()=>{},check:effect=>effect?.(),dispatch:()=>{}});assert.equal(result.status,'completed');if(result.status!=='completed')return;
 assert.equal(result.testCandidateBinding.candidateTree,await git(plan.workspace,['rev-parse',result.H1+'^{tree}']));assert.equal(result.tests.T,result.testCandidateBinding.candidateTree);
 for(const path of ['unselected-large.txt','unselected.bin','omitted-link'])assert.equal(await git(plan.workspace,['rev-parse',H+':'+path]),await git(plan.workspace,['rev-parse',result.H1+':'+path]));
 assert.deepEqual((await git(plan.workspace,['diff','--name-only',H,result.H1])).split('\n'),['src/normalize.mjs']);assert.equal(await git(f.objects,['rev-parse','HEAD']),H);
 assert.equal((await readFile(join(prepared.operation,'implementer','stdin.ndjson'),'utf8')).includes('UNSELECTED-LARGE-SENTINEL'),false);assert.equal((await readFile(join(prepared.operation,'implementer','stdin.ndjson'),'utf8')).includes('UNSELECTED_LINK_TARGET_SENTINEL'),false);
});

test('ordinary project implementation reads and preserves an unrelated large executable in the Docker-tested candidate',async t=>{
 const f=await implementationProject(t),path='unrelated-large.txt',bytes=Buffer.from('界 fixed project data\n'.repeat(14000)),sha256=hash(bytes);
 assert.ok(bytes.length>256*1024);
 await writeFile(join(f.objects,path),bytes);await chmod(join(f.objects,path),0o755);
 const testPath=join(f.objects,'test/normalize.test.mjs');
 await writeFile(testPath,(await readFile(testPath,'utf8'))+
   '\nimport {readFileSync,statSync} from "node:fs";import {createHash} from "node:crypto";\n'+
   'test("preserve unrelated project file",()=>{const p='+JSON.stringify(path)+';assert.equal(createHash("sha256").update(readFileSync(p)).digest("hex"),'+JSON.stringify(sha256)+');assert.equal(statSync(p).mode&0o100,0o100);});\n');
 await git(f.objects,['add','--',path,'test/normalize.test.mjs']);
 await git(f.objects,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','large unrelated project file']);
 const script=await readFile(f.config.codexExecutable,'utf8'),read="tool('tongxu_read_file',{path:'src/normalize.mjs'});";
 assert.ok(script.includes(read));
 await writeFile(f.config.codexExecutable,script.replace(read,"tool('tongxu_read_file',{path:"+JSON.stringify(path)+"});")
   .replace("if(stage==='tongxu_read_file'){","if(stage==='tongxu_read_file'&&!globalThis.largeChecked){"+
     "if(v.bytes!=="+bytes.length+"||v.sha256!=="+JSON.stringify(sha256)+"||Buffer.byteLength(v.text)!==v.bytes)throw Error('large_file_read_changed');"+
     "globalThis.largeChecked=true;"+read+"return;}if(stage==='tongxu_read_file'){"));
 const H=await git(f.objects,['rev-parse','HEAD']),body='Support the optional label fallback.',scope={goals:[body],nonGoals:[],preserve:[],acceptance:['actual tests'],constraints:[]};
 const request:ImplementationRequest={schemaVersion:1,kind:'tongxu-issue-implementation',id:'large-unrelated',task:'a'.repeat(64),
   adoptedScope:{adoption:'b'.repeat(64),body:scope,bodySha256:hash(canonical(scope)),source:'fixture'},
   issue:{number:201,body,bodySha256:hash(body),adjudication:'explicit protocol fixture'},
   workflowPrompt:(await readCodingWorkflowSource()).prompt('engineering_owner'),
   workspaceRequest:{...f.request,executionRoot:join(f.root,'large-execution'),candidate:{...f.request.candidate,H,B:H},allowedPaths:[],materialPaths:['README.md'],projectFiles:true}};
 const prepared=await prepareIssueImplementation(f.configPath,request,request.workspaceRequest.executionRoot);
 const plan=JSON.parse(await readFile(prepared.plan,'utf8'));
 const result=await runIssueImplementation(prepared.plan,hash(await readFile(prepared.plan)),request,prepared.operation,
   {refresh:async()=>{},unsent:()=>{},check:effect=>effect?.(),dispatch:()=>{}});
 assert.equal(result.status,'completed');if(result.status!=='completed')return;
 assert.deepEqual(result.changed,['src/normalize.mjs']);assert.equal(result.tests.passed,true);
 const original=await git(f.objects,['ls-tree',H,'--',path]);
 assert.match(original,/^100755 blob /);
 assert.equal(await git(plan.workspace,['ls-tree',result.H1,'--',path]),original);
 assert.deepEqual(await readFile(join(plan.workspace,path)),bytes);
 assert.equal(result.testCandidateBinding.candidate.H,result.H1);
 assert.equal(result.tests.T,await git(plan.workspace,['rev-parse',result.H1+'^{tree}']));
 assert.equal(result.testCandidateBinding.candidateTree,result.tests.T);
});

test('first use literal edits preserve large UTF8 source through H1, cold read and supplement',t=>firstUseProjectWork(t,'literal-large'));
test('first use literal edits preserve the frozen profile across validation correction',t=>firstUseProjectWork(t,'validation-literal'));
test('first use explicit implementer settings freeze new plans while owner and later settings cannot rebind them',t=>firstUseProjectWork(t,'implementation-ai'));
for(const mode of ['readonly-restart','readonly-index','readonly-flags','readonly-wire','readonly-nonread','readonly-terminal','readonly-release','readonly-check','readonly-zero-failed','readonly-project-restart'])test('first use ended readonly timeout strict host evidence '+mode,t=>firstUseProjectWork(t,mode));
test('ordinary project restarts after an ended timeout with a healthy failed registered test',t=>firstUseProjectWork(t,'readonly-project-test'));
test('first reviewed test runs without preparation input and restarts from the same H0 under its original Owner grant',t=>firstUseProjectWork(t,'readonly-first-registered-test'));
for(const mode of ['valid','expired','replaced'])test('later work closes its original reused project grant when '+mode,t=>firstUseProjectWork(t,'readonly-reused-grant-'+mode));
test('first reviewed test cannot start its prepared successor after the original Owner grant is revoked',t=>firstUseProjectWork(t,'readonly-first-registered-revoked'));
test('stopped ordinary project cold-closes the original ended readonly timeout',t=>firstUseProjectWork(t,'readonly-project-stop'));
test('ordinary project closes an ended tested timeout after grant expiry and requires fresh preparation and Owner approval',t=>firstUseProjectWork(t,'readonly-project-expired-grant'));
test('ordinary project can prepare again when the grant expires after timeout closure before successor registration',t=>firstUseProjectWork(t,'readonly-project-grant-expires-after-close'));
for(const mode of ['validation-restart','validation-restart-failed','validation-restart-current','validation-restart-intent','validation-restart-terminal','validation-restart-release','validation-restart-version','validation-restart-check'])test('first use expired failure same-work zero-round restart '+mode,t=>firstUseProjectWork(t,mode));
test('first use expired complete preparation host recheck without model',t=>firstUseProjectWork(t,'expiry-a'));
test('ordinary preparation, recheck and implementation keep the tested image when its Docker tag moves',t=>firstUseProjectWork(t,'preparation-image-retag'));

for(const mode of ['validation-legacy','validation-future','validation-failed','validation-interrupt','validation-stopped','validation-cross-process-stop','validation-authority','validation-large'])test('first use bounded known validation correction '+mode,t=>firstUseProjectWork(t,mode));

test('first use normal HTTP rejected preparation questions cold read and explicit same-work next version',t=>firstUseProjectWork(t,'preparation-questions'));
test('ordinary preparation reads a large tracked file in exact UTF-8 slices and recovers a missing lookup',t=>firstUseProjectWork(t,'preparation-large-file'));
test('V5 project controller starts with required large tracked material and tests the same blob',t=>firstUseProjectWork(t,'preparation-large-file',true));
test('first use normal HTTP explicit V4 preparation reuses only the immediately previous complete unaccepted report without implementation',t=>firstUseProjectWork(t,'preparation-typed-retry'));

test('first use normal HTTP receives the pending original result before its completed supplement',t=>firstUseProjectWork(t,'receipt-pending'));

test('first use normal HTTP prepares two unconfigured works, preserves a missing-location draft, returns real branches and cold reads without duplicate inputs',t=>firstUseProjectWork(t));
test('ordinary project work cold-corrects an actual failure in the same checkout without discarding its edits',t=>firstUseProjectWork(t,'project-development-failure'));
test('an Issue fact about an observed failure resumes the same implementation after reopening',t=>firstUseProjectWork(t,'project-development-failure',false,'issue-facts'));
test('two original works on the same reviewed Issue share accepted facts and resume the exact request',t=>firstUseProjectWork(t,'project-development-failure',false,'shared-issue-facts'));
for(const status of ['pass','fail'] as const)test('stopped ordinary project cold-records the original released correction '+status,
 t=>firstUseProjectWork(t,'project-development-failure',false,`cold-stopped-${status}`));
test('validation correction refuses a late Issue edit and continues the original request after restoration',t=>firstUseProjectWork(t,'project-development-failure',true));
test('validation correction rechecks the old refusal after send registration',t=>firstUseProjectWork(t,'project-development-failure',true,'after-registration'));
test('validation correction rechecks the original failure after send registration',t=>firstUseProjectWork(t,'project-development-failure',true,'failure-after-registration'));
test('validation correction rechecks the workspace after send registration',t=>firstUseProjectWork(t,'project-development-failure',true,'workspace-after-registration'));
test('local revocation after validation correction registration prevents transport',t=>firstUseProjectWork(t,'project-development-failure',true,'revoke-after-registration'));
test('validation correction resumes after a pre-launch billing read failure',t=>firstUseProjectWork(t,'project-development-failure',true,'billing-read'));
test('ordinary project work reuses one Owner grant across independent A and B, stops only A, and implements a reviewed supplement after reopening',t=>firstUseProjectWork(t,'project-development'));
test('ordinary project chat saves exact A and B receipts while the unselected C source is unavailable',t=>firstUseProjectWork(t,'project-development-receipt'));
test('ordinary legacy receipt continues its exact operation after the old message controller releases',t=>firstUseProjectWork(t,'project-development-legacy-resume'));
for(const recovery of ['authority','receipt-pass','receipt-fail'] as const)
 test('ordinary combination verification cold recovery '+recovery,t=>firstUseProjectWork(t,'project-development',false,undefined,undefined,recovery));
for(const boundary of ['stop-before-start','revoke-before-start','stop-at-start','revoke-at-start'] as const)
 test('ordinary combination verification Docker startup '+boundary,t=>firstUseProjectWork(t,'project-development',false,undefined,undefined,boundary));
for(const scenario of ['correction','first-input','revoked'] as const)
 test('published formal repair ordinary HTTP recovery '+scenario,t=>firstUseProjectWork(t,'project-development',false,undefined,scenario));
test('fresh adopted unassociated Issue requires review before ordinary HTTP implementation',t=>firstUseProjectWork(t,'project-new-file-unreviewed'));
test('ordinary Issue double review resumes a proven zero-input attempt after cold opening',t=>firstUseProjectWork(t,'review-recovery-issue'));
test('ordinary Issue double review reads a sent first seat without sending either seat again',t=>firstUseProjectWork(t,'review-recovery-sent'));
test('ordinary supplement double review retries zero inputs then revises the same receipt from both original reports',t=>firstUseProjectWork(t,'supplement-review-revision'));
test('ordinary supplement planning and cold recovery use the original registered Docker image despite an unusable default',t=>firstUseProjectWork(t,'supplement-work-environment'));
test('ordinary project chat can re-review the same completed legacy receipt in the originally registered work environment',t=>firstUseProjectWork(t,'supplement-legacy-environment'));
test('ordinary shared supplement renews two expired receipts through one owner window',t=>firstUseProjectWork(t,'shared-expired-grant'));
test('ordinary shared verification uses the reviewed image after an isolated Docker tag moves',t=>firstUseProjectWork(t,'shared-interface-retag'));
test('ordinary shared supplement does not send when both members have passed in incompatible registered Docker images',t=>firstUseProjectWork(t,'shared-work-environment-mismatch'));
for(const format of ['shared-legacy-no-config','shared-legacy-old-envelope','shared-legacy-bound-member','shared-legacy-retry-review'])
 test('ordinary shared receipt retains original group and member reviews before explicit environment recheck '+format,t=>firstUseProjectWork(t,format));
test('ordinary local combination review retries only the proven unsent attempt',t=>firstUseProjectWork(t,'project-development',false,undefined,undefined,'local-review'));
test('ordinary formal review requires the actual integration tree and refuses a changed receipt at transport',t=>firstUseProjectWork(t,'project-development',false,undefined,undefined,'formal-currentness'));
for(const fault of ['shared-interface-fail','shared-interface-pass'])
 test('ordinary shared report interface uses one decision and executes the exact joint candidate '+fault,t=>firstUseProjectWork(t,fault));
test('normal adoption uses the released shared acceptance of two original Issues',t=>firstUseProjectWork(t,'shared-installation'));
test('normal shared verification resumes after a proven preview init refusal',t=>firstUseProjectWork(t,'shared-verification-recover-init'));
test('normal sourced project preparation implements and tests a new-file-only proposal',t=>firstUseProjectWork(t,'project-new-file'));
test('normal preparation freezes a switched workflow for new work and retains previously prepared inputs',t=>firstUseProjectWork(t,'workflow-default'));
test('normal linked work keeps its adopted workflow through draft history and a legacy formal directory',t=>firstUseProjectWork(t,'workflow-adoption-binding'));
test('both ordinary review pages bind the same work and gate reception and merge in a legacy formal directory',t=>firstUseProjectWork(t,'ordinary-delivery-binding'));
test('both formal review pages and an independent receiver use the accepted factual Issue version',t=>firstUseProjectWork(t,'ordinary-factual-revision'));
test('both formal review entries and reception follow the exact linked work past unrelated history',t=>firstUseProjectWork(t,'ordinary-historical-directory'));
test('both formal review pages and delivery track an updated material packet on the same candidate',t=>firstUseProjectWork(t,'ordinary-formal-material-change'));
test('normal project work reuses reviewed validation and starts after a separate preparation interruption',t=>firstUseProjectWork(t,'project-new-file-registered-validation'));
test('first reviewed Issues run linked or project validation with one engineering owner each',t=>firstUseProjectWork(t,'project-new-file-first-validation'));
test('ordinary delivered work explains the complete large tested Git diff through HTTP',t=>firstUseProjectWork(t,'project-large-delivery-explanation'));
test('the normal registered preparation resumes a closed partial preparation at its reviewed H0 after a fast-forward',t=>firstUseProjectWork(t,'project-reviewed-partial-preparation'));
test('the workbench separately confirms API fees, reuses the same scope and blocks changed accounts',t=>firstUseProjectWork(t,'project-api-confirm'));
test('the first reviewed Issue fixes its registered test before the first Owner approval and sends one engineering input',t=>firstUseProjectWork(t,'project-new-file-first-without-delegation'));
test('first reviewed TypeScript work waits for its registered environment and builds the actual tested candidate',async t=>{
 if(!process.env.TONGXU_TEST_REGISTERED_NODE_MODULES)return t.skip('Requires registered Node dependencies for the configured Docker platform');
 return firstUseProjectWork(t,'project-new-file-registered-build');
});
test('frozen V4 work starts while newer V5 approval on the same Issue is unreadable',t=>firstUseProjectWork(t,'workflow-same-issue'));
test('ordinary V5 catalog creation refuses approval lost during Owner authorization',t=>firstUseProjectWork(t,'project-new-file-approval-catalog'));
test('both HTTP start routes refuse unreadable V5 approval before first native input',t=>firstUseProjectWork(t,'project-new-file-approval-first-send'));
test('ordinary Issue revision preserves review obligation, reads back I1 and requires both reviewers before implementation',t=>firstUseProjectWork(t,'issue-revision'));
test('ordinary Issue revision recovers a lost write receipt with both initial blockers and sends them to both I1 reviewers',t=>firstUseProjectWork(t,'issue-revision-hidden-blockers'));
test('ordinary Issue rework retains initial blockers and a linked work reads back PATCH after a local goal change',t=>firstUseProjectWork(t,'issue-revision-linked-work'));
test('ordinary Issue linked work recovers the exact frozen PATCH separately from blocker collection',t=>firstUseProjectWork(t,'issue-revision-linked-original-recovery'));
test('ordinary Issue revision stopped before PATCH closes out after cold reopen and sends once from a new work',t=>firstUseProjectWork(t,'issue-revision-stop'));
test('ordinary stopped unsent Issue revision closes after a third body and opens new work without PATCH',t=>firstUseProjectWork(t,'issue-revision-stop-third-body'));
test('ordinary older marked Issue work reopens and sends the saved original goal to both reviewers and revision author',t=>firstUseProjectWork(t,'issue-revision-legacy'));
for(const fault of ['stop-adopt-comments','stop-adopt-user','stop-delegate-comments','drain','lost-adopt','lost-delegate','unknown-adopt'])test('first use normal HTTP original authorization fault: '+fault,t=>firstUseProjectWork(t,fault));

for(const secret of [undefined,'EXPLICIT_IMPLEMENTATION_UNSELECTED_SOURCE_SENTINEL'])test(`new implementation consumer uses no finding, writes twice, tests the actual tree and commits H1 without touching its fixed source${secret?' and keeps unselected test output private':''}`,async t=>{
 const f=await implementationProject(t,secret),sourceBefore=await tree(f.objects,true),body='Preserve trim and Untitled; add an optional fallback name, so blank with Draft returns Draft.';
 const implementationRoot=join(f.root,'implementation');
 const request:ImplementationRequest={schemaVersion:1,kind:'tongxu-issue-implementation',id:'new-request',task:'a'.repeat(64),adoptedScope:{adoption:'b'.repeat(64),body:{goals:[body],nonGoals:[],preserve:[],acceptance:['Registered tests'],constraints:['Only allowed files']},bodySha256:hash(canonical({goals:[body],nonGoals:[],preserve:[],acceptance:['Registered tests'],constraints:['Only allowed files']})),source:'explicit fixture scope'},issue:{number:74,body,bodySha256:hash(body),adjudication:'explicit fixture adopted requirement; no real user acceptance'},workspaceRequest:{...f.request,executionRoot:implementationRoot}};
 const prepared=await prepareIssueImplementation(f.configPath,request,implementationRoot),workspace=JSON.parse(await readFile(prepared.plan,'utf8')).workspace,planSha256=hash(await readFile(prepared.plan));let dispatches=0,checks=0;
 const result=await runIssueImplementation(prepared.plan,planSha256,request,prepared.operation,{refresh:async()=>{},unsent:()=>{},check:effect=>{checks++;effect?.();},dispatch:()=>{dispatches++;}});
 if(result.status!=='completed')assert.fail(JSON.stringify(result));assert.equal(dispatches,1);assert.ok(checks>2);assert.notEqual(result.H1,result.H0);assert.equal(result.tests.passed,true);assert.equal(result.testCandidateBinding.testedTree,await git(workspace,['rev-parse',result.H1+'^{tree}']));
 assert.equal((await readdir(join(prepared.operation,'calls'))).filter(x=>x.endsWith('.json')).length,4);
 const capture=JSON.parse(await readFile(join(prepared.operation,'implementer','binding.json'),'utf8'));assert.equal(capture.role,'implementer');assert.equal(capture.turnIds.length,1);
 const sent=(await readFile(join(prepared.operation,'implementer','stdin.ndjson'),'utf8')).trim().split('\n').map(s=>JSON.parse(s)),turn=sent.find(m=>m.method==='turn/start');assert.deepEqual(turn.params.outputSchema.properties.candidateH.enum,[result.H0]);assert.equal(result.report.candidateH,result.H0);assert.notEqual(result.report.candidateH,result.H1);
 assert.deepEqual(await tree(f.objects,true),sourceBefore);assert.equal(await git(f.objects,['rev-parse','HEAD']),f.request.candidate.H);assert.equal(result.formalReview,false);assert.equal(result.published,false);
 if(secret){
  const directories=await readdir(join(prepared.operation,'tests')),testDirectory=directories.find(name=>name.startsWith('tool-'))!;
  assert.match(await readFile(join(prepared.operation,'tests',testDirectory,'tool-0','stdout'),'utf8'),new RegExp(secret));
  for(const path of request.workspaceRequest.materialPaths)assert.equal((await readFile(join(f.objects,path),'utf8')).includes(secret),false);
  assert.equal((await readFile(join(prepared.operation,'implementer','stdin.ndjson'),'utf8')).includes(secret),false);
  assert.equal((await readFile(join(prepared.operation,'implementer','reconciled-tools.json'),'utf8')).includes(secret),false);
  assert.equal(JSON.stringify(result.modelTests).includes(secret),false);assert.equal(JSON.stringify(result.tests).includes(secret),true);
 }
 const trace=await readFile(f.trace);await assert.rejects(runIssueImplementation(prepared.plan,planSha256,request,prepared.operation,{refresh:async()=>{},unsent:()=>{throw Error('implementation_sent_or_unknown_never_resend');},check:()=>{},dispatch:()=>{throw Error('must not dispatch');}}),/sent_or_unknown_never_resend/);assert.deepEqual(await readFile(f.trace),trace);
});


async function implementationEntry(t:TestContext,resources:boolean,resourceMode:string,selectedLink:boolean,projectFiles:boolean,moveTarget?:string,projectFailure=false,largeRetainedMove=false){
 const project=await implementationProject(t);
 if(largeRetainedMove){
   await writeFile(join(project.objects,'large-retained.mjs'),'// '+'x'.repeat(300000)+'\n',{mode:0o700});
   await git(project.objects,['add','large-retained.mjs']);
   await git(project.objects,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','large retained rename input']);
   const H=await git(project.objects,['rev-parse','HEAD']);
   project.request.candidate.H=H;project.request.candidate.B=H;
 }
 if(projectFailure){
   const plan=JSON.parse(await readFile(project.request.testPlan,'utf8'));
   plan.tools.push({...plan.tools[0],id:'after-failure'});
   plan.tools[0].argv=[docker.node,'--input-type=module','-e',String.raw`import {spawnSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
writeFileSync(1,'project test progress '.repeat(900)+'\n');
writeFileSync(2,'project test diagnostics '.repeat(900)+'\n'+'stderr original tail\n');
const child=spawnSync(process.execPath,['--test','test/normalize.test.mjs'],{stdio:'inherit'});
if(child.error)throw child.error;
process.exitCode=child.status??2;`];
   const bytes=JSON.stringify(plan);await writeFile(project.request.testPlan,bytes);project.request.testPlanSha256=hash(bytes);
 }
 if(projectFiles){
   const script=await readFile(project.config.codexExecutable,'utf8');
   const needle="const v=JSON.parse(m.result.contentItems[0].text);if(stage==='tongxu_read_file'){";
   assert.ok(script.includes(needle));
   const fixture="const v=JSON.parse(m.result.contentItems[0].text);if(context.request?.workspaceRequest?.projectFiles){if(stage==='tongxu_read_file'){globalThis.callerDigest=v.sha256;tool('tongxu_create_file',{path:'src/fallbacks/default-label.mjs',mode:'100755',text:"+JSON.stringify("export const defaultLabel='Untitled';\n")+"});}else if(stage==='tongxu_create_file'){tool('tongxu_replace_file',{path:'src/index.mjs',expectedSha256:globalThis.callerDigest,text:"+JSON.stringify("import {defaultLabel} from './fallbacks/default-label.mjs';\nexport function normalizeLabel(value,fallback=defaultLabel){return value.trim() || fallback;}\n")+"});}else if(stage==='tongxu_replace_file'){tool('tongxu_run_tests',{});}else finish({candidateH:context.candidate.H,decision:'implemented',report:'Applied project-wide tools in the original bounded implementation context.'});return;}if(stage==='tongxu_read_file'){";
   const importPath=moveTarget==='__proto__'?'../__proto__':'./shared/normalize.mjs';
   const fallback=projectFailure?'Wrong':'Untitled';
   const movedCaller=`import {normalizeLabel as trimWithDefault} from '${importPath}';\nexport function normalizeLabel(value,fallback='${fallback}'){return value.trim()?trimWithDefault(value):fallback;}\n`;
   const moves="const v=JSON.parse(m.result.contentItems[0].text);if(context.request?.workspaceRequest?.projectFiles){if(stage==='tongxu_read_file'&&!globalThis.callerDigest){globalThis.callerDigest=v.sha256;tool('tongxu_read_file',{path:'src/normalize.mjs'});}else if(stage==='tongxu_read_file'&&!globalThis.movedSource){globalThis.movedSource=true;tool('tongxu_rename_file',{path:'src/normalize.mjs',destination:"+JSON.stringify(moveTarget)+",expectedSha256:v.sha256});}else if(stage==='tongxu_rename_file'){tool('tongxu_read_file',{path:'README.md'});}else if(stage==='tongxu_read_file'){tool('tongxu_delete_file',{path:'README.md',expectedSha256:v.sha256});}else if(stage==='tongxu_delete_file'){tool('tongxu_replace_file',{path:'src/index.mjs',expectedSha256:globalThis.callerDigest,text:"+JSON.stringify(movedCaller)+"});}else if(stage==='tongxu_replace_file'){tool('tongxu_run_tests',{});}else finish({candidateH:context.candidate.H,decision:'implemented',report:'Applied project-scoped move and delete; original pending work preserved.'});return;}if(stage==='tongxu_read_file'){";
   const replayFailedValidation=projectFailure?fixture.replace("if(stage==='tongxu_read_file'){",[
     "if(stage==='tongxu_run_tests'&&!globalThis.checkedBaseline){",
     "if(!v.passed)throw Error('fixture_first_validation_must_pass');",
     "globalThis.checkedBaseline=true;tool('tongxu_read_file',{path:'src/fallbacks/default-label.mjs'});return;}",
     "if(stage==='tongxu_read_file'&&globalThis.checkedBaseline){",
     "tool('tongxu_replace_file',{path:'src/fallbacks/default-label.mjs',expectedSha256:v.sha256,text:",
     JSON.stringify("export const defaultLabel='Wrong';\n"),"});return;}if(stage==='tongxu_read_file'){"
   ].join('')):fixture;
   await writeFile(project.config.codexExecutable,script.replace("tool('tongxu_read_file',{path:'src/normalize.mjs'})","tool('tongxu_read_file',{path:'src/index.mjs'})").replace(needle,moveTarget?moves:replayFailedValidation));
 }
 if(selectedLink){await symlink('unselected-synthetic-target',join(project.objects,'omitted-link'));await git(project.objects,['add','omitted-link']);await git(project.objects,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','synthetic unselected link']);const H=await git(project.objects,['rev-parse','HEAD']);project.request.candidate.H=H;project.request.candidate.B=H;}const messages=await messageFixture(t),owner=await messageAuthority(messages);messages.q.enableTasks();
 const context=messages.q.status().items.find((item:any)=>item.id===messages.item).context;
 const scope=await owner.adopt({kind:'adopt_scope',scopeId:context.scope.id,scopeVersion:'implementation-scope',body:{goals:['Implement optional label fallback'],nonGoals:['No publication or merge'],preserve:['Untitled and all original evidence'],acceptance:['Registered tests and committed exact tree'],constraints:[projectFiles?'Protected verification sources; one private project checkout':'Only explicit existing source file']},previousAdoption:owner.scope.sha});
 const ledger=resources?await ledgerFixture(t,resourceMode):null;if(ledger)messages.q.resources().configure(Buffer.from(canonical(ledger.profile)));
 const grant=await owner.adopt({kind:'delegate',adoption:scope.sha,roles:['implementer'],targets:projectFiles?[]:['main'],actions:['implement','test'],paths:projectFiles?[]:project.request.materialPaths,...(projectFiles?{projectFiles:true as const}:{}),resourceRefs:ledger?[ledger.profile.resources[0]!.ref]:[],expiresAt:new Date(Date.now()+3600000).toISOString()});
 const body='Trim labels and keep Untitled by default. An explicit optional fallback Draft must be returned for a blank label.',issue={id:174,number:74,title:'Optional label fallback',body,state:'OPEN',updated_at:new Date().toISOString(),author:{login:'fixture'},labels:{nodes:[]},comments:{totalCount:0}},repository={id:1,nodeId:'R_1',full_name:'fixture/reception',description:'Explicit implementation fixture',private:true,archived:false,defaultBranchRef:{name:'main',target:{oid:project.request.candidate.H}},updated_at:new Date().toISOString()},account={id:7,login:'fixture'};
 let sourceBody=body;
 const github:GitHubReaderFactory=async()=>({query:async op=>({status:200,headers:{},provenance:'gh-http-body',body:JSON.stringify({data:op==='projects'?{account:{...account,projects:{nodes:[repository],pageInfo:{hasNextPage:false,endCursor:null}}}}:{account,repository:{...repository,...(op==='issue'?{item:{...issue,body:sourceBody}}:op==='issues'||op==='pulls'?{items:{nodes:op==='issues'?[{...issue,body:sourceBody}]:[],pageInfo:{hasNextPage:false,endCursor:null}}}:{})}}})})});
 const resource=ledger?.profile.resources[0],entry={...(selectedLink?{materialView:'selected_files' as const}:{}),id:'implementation',repository:'fixture/reception',store:messages.store,root:join(project.root,'normal-entry'),objects:project.objects,H0:project.request.candidate.H,base:project.request.candidate.B,target:'main',context:{...context,scope:{...context.scope,version:'implementation-scope',source:'explicit fixture adoption'}},config:{path:project.configPath,sha256:hash(await readFile(project.configPath))},allowedPaths:projectFiles?[]:project.request.allowedPaths,materialPaths:projectFiles?['README.md']:project.request.materialPaths,...(projectFiles?{projectFiles:true as const}:{}),protectedPaths:project.request.protectedPaths,testPlan:project.request.testPlan,testPlanSha256:project.request.testPlanSha256,approvedIssues:[{number:74,bodySha256:hash(body),adjudication:'Explicit fixture pre-coding adoption, no real user acceptance',goal:body,acceptance:['Preserve defaults','Support optional fallback']}],authorization:{implement:grant.sha,test:grant.sha},budgets:ledger?[{action:'implement',ledgerId:ledger.profile.ledgerId,resourceRef:resource!.ref,unit:resource!.unit,quantity:1}]:[],executionKind:'fixture',demonstrationFixture:true};
 const catalogPath=join(project.root,'implementation-catalog.json');await writeFile(catalogPath,JSON.stringify({schemaVersion:1,kind:'tongxu-issue-implementation-catalog',entries:[entry]}));
 return {project,messages,owner,scope,grant,body,ledger,entry,catalogPath,github,readIssue:async()=>({...issue,body:sourceBody,url:'https://github.com/fixture/reception/issues/74'}),changeIssue:(value:string)=>{sourceBody=value;}};
}
const multiAgentDeprecation='`[features].multi_agent` is deprecated. It still controls the V1 fallback. `[agents].enabled = false` disables subagent tools even when the model selects a subagent version, unless `[features].multi_agent_v2` is enabled.';

for(const effect of ['read','write','test','multi-generation-test'] as const)test(effect==='multi-generation-test'?'project-scoped ended timeout reconciles a failed registered test after multiple unsent generations':effect==='test'?'project-scoped ended timeout reconciles a healthy failed registered test through SQLite closure':'project-scoped ended timeout checks real tool originals and SQLite closure; writes='+(effect==='write'),async t=>{
 const writes=effect==='write',multiple=effect==='multi-generation-test',tests=effect==='test'||multiple;
 const f=await implementationEntry(t,false,'normal',false,true),id=f.entry.id,requestId='project-readonly-timeout';
 const fixtureCapacity=new DatabaseSync(join(f.entry.store,'queue.sqlite'));
 try{fixtureCapacity.prepare("UPDATE meta SET value='2' WHERE key='seats'").run();}finally{fixtureCapacity.close();}
 const script=await readFile(f.project.config.codexExecutable,'utf8');
 const account="if(m.method==='account/read')result={account:{type:'chatgpt'}};",earlyAccountFailure=join(f.project.root,'early-account-failure');
 if(multiple)assert.ok(script.includes(account));
 let program=script;
 if(multiple){
   const threadStarted="emit({method:'thread/started',params:{thread}});";
   assert.ok(script.includes(threadStarted));
   const finalReplacement="process.cwd().endsWith('/first-input/native/workspace')&&!fs.existsSync("+JSON.stringify(earlyAccountFailure)+')';
   const message=JSON.stringify(multiAgentDeprecation);
   program=script.replace(account,`if(m.method==='account/read'&&fs.existsSync(${JSON.stringify(earlyAccountFailure)})){emit({id:m.id,error:{code:-32603,message:'fixture account read failed'}});return;}
if(m.method==='initialize'&&${finalReplacement})emit({method:'configWarning',params:{summary:${message},details:null},emittedAtMs:Date.now()});\n`+account)
     .replace(threadStarted,threadStarted+`if(${finalReplacement})emit({method:'warning',params:{threadId:thread.id,message:${message}},emittedAtMs:Date.now()});`);
 }
 await writeFile(f.project.config.codexExecutable,readonlyImplementationFixture(program,tests?'readonly-project-test':writes?'readonly-project-write':'readonly-project-restart',multiple));
 const wait=LiveProcess.prototype.waitFor;
 t.mock.method(LiveProcess.prototype,'waitFor',function(this:LiveProcess,predicate:(value:any)=>boolean,ms:number){
   return this.directory.startsWith(f.entry.root+'/')&&tests?waitForTestThenTimeout(this,wait,predicate):wait.call(this,predicate,this.directory.startsWith(f.entry.root+'/')?1200:ms);
 });
 const catalog=join(f.project.root,'empty-generated-catalog.json'),raw=canonical({schemaVersion:1,kind:'tongxu-issue-implementation-catalog',entries:[]});
 await writeFile(catalog,raw);
 const controls=await IssueImplementationControls.load(catalog,hash(raw),f.entry.repository,f.readIssue,async()=>{});
 t.after(()=>controls.drain());
 await controls.includeGenerated([{path:f.catalogPath,sha256:hash(await readFile(f.catalogPath))}]);
 await controls.prepare(id,{requestId,issueNumber:74});
 const other=join(f.project.root,'sibling-generated-catalog.json'),otherEntry={...f.entry,id:'sibling-implementation',root:join(f.project.root,'sibling-execution')};
 const otherRaw=canonical({schemaVersion:1,kind:'tongxu-issue-implementation-catalog',entries:[otherEntry]});
 await writeFile(other,otherRaw);
 await controls.includeGenerated([{path:other,sha256:hash(otherRaw)}]);
 await controls.prepare(otherEntry.id,{requestId:'other-project-work',issueNumber:74});
 await controls.stop(otherEntry.id,'other-project-work');
 const rows=f.messages.q.issueImplementations();
 const settle=async()=>{
   for(let i=0;i<(tests?6500:300);i++){
     const running=(await controls.state())[0]!.requests.find(r=>r.id===requestId);
     if(!running?.controllerActive)return;
     await new Promise(resolve=>setTimeout(resolve,20));
   }
   assert.fail('implementation fixture did not settle');
 };
 if(multiple){
   const generated={path:f.catalogPath,sha256:hash(await readFile(f.catalogPath))},issue=await f.readIssue();
   // The first Owner refusal ends in a separate controller, after an actual handoff and before any input.
   await exec(process.execPath,['--input-type=module','--eval',`
import {readFile,writeFile} from 'node:fs/promises';
import {IssueImplementationControls} from ${JSON.stringify(new URL('../../src/issue-implementation-controls.js',import.meta.url).href)};
import {RepairTools} from ${JSON.stringify(new URL('../../src/repair-workspace.js',import.meta.url).href)};
const source=${JSON.stringify(f.owner.sourcePath)},bytes=await readFile(source),handoff=RepairTools.prototype.handoff;
RepairTools.prototype.handoff=async function(...args){await handoff.apply(this,args);await writeFile(source,'');};
const controls=await IssueImplementationControls.load(${JSON.stringify(catalog)},${JSON.stringify(hash(raw))},${JSON.stringify(f.entry.repository)},async()=>(${JSON.stringify(issue)}),async()=>{});
try{
 await controls.includeGenerated([${JSON.stringify(generated)}]);
 await controls.begin(${JSON.stringify(id)},${JSON.stringify(requestId)});
 for(let i=0;i<1000;i++){
   if(!(await controls.state())[0]?.requests.find(r=>r.id===${JSON.stringify(requestId)})?.controllerActive)break;
   await new Promise(resolve=>setTimeout(resolve,20));
 }
}finally{await controls.drain();await writeFile(source,bytes);}
`],{timeout:30000});
   assert.equal(rows.state(id,requestId).reason,'owner_original_source_unavailable');
   await writeFile(earlyAccountFailure,'refuse account/read before the replacement creates a thread');
   try{await controls.begin(id,requestId);await settle();}
   finally{await rm(earlyAccountFailure);}
   assert.equal(rows.state(id,requestId).reason,'executor_rpc_error');
   assert.doesNotMatch(await readFile(f.project.trace,'utf8'),/"kind":"model-input"/);
   await controls.begin(id,requestId);
 }else await controls.begin(id,requestId);
 await settle();
 const original=rows.state(id,requestId);
 assert.equal(original.phase,'active_or_unknown',original.reason??undefined);
 assert.equal(original.reason,'executor_wait_timeout');
 const op=original.plan!.operationRoot,workspace=original.plan!.workspace,lease=join(workspace,'.git/tongxu-writer.json');
 const native=original.firstInputContinuation?.nativeDirectory??join(op,'implementer'),stdout=join(native,'stdout.ndjson'),wire=await readFile(stdout),leaseBytes=await readFile(lease);
 const prove=()=>readEndedReadonlyImplementationFailure(original,{checkId:randomUUID(),generation:1,controllerReturned:true});
 const successorCheck=async(info:any)=>{
   const metadataDirectory=join(f.project.root,'restart-billing');
   const billing=await captureWorkBilling(f.project.config,metadataDirectory,()=>{});
   const files=await controls.failureRestartFiles(id,requestId,info);
   return sealWorkCurrent(join(f.project.root,'restart-check.json'),{
     H:original.H0,metadataDirectory,queueDirectory:f.entry.store,
     predecessor:{...info,store:f.entry.store,source:id,requestId}
   },billing.observedAt,60000,[metadataDirectory],files);
 };
 if(writes){
   const added=join(workspace,'src/readonly-counterexample.mjs');
   assert.equal(await readFile(added,'utf8'),'export const retained=true;');
   await assert.rejects(prove(),/implementation_readonly_forbidden_effect/);
   // Even after external restoration, the applied create receipt prohibits closure.
   await rm(added);
   await assert.rejects(controls.failureRestartInfo(id,requestId),/implementation_readonly_forbidden_effect/);
   await assert.rejects(controls.failureRestartInfo(id,requestId),/prior_substantive_rejection/);
   assert.equal(rows.state(id,requestId).result,null);
   assert.deepEqual(await readFile(lease),leaseBytes);
 }else if(tests){
   const testRun=await endedTimeoutTest(original,t);
   const inputs=async()=>(await readFile(f.project.trace,'utf8')).trim().split('\n').map(line=>JSON.parse(line)).filter(row=>row.kind==='model-input');
   const originalInputs=await inputs(),claim=implementationClaim(f.entry.store,original.operation);
   const assertHeld=async()=>{
     assert.deepEqual(implementationClaim(f.entry.store,original.operation),claim);
     assert.deepEqual(await readFile(lease),leaseBytes);
     assert.equal(rows.state(id,requestId).result,null);
     assert.deepEqual(await inputs(),originalInputs);
   };
   let historical:{path:string;unregistered:string;bytes:Buffer}|undefined;
   if(multiple){
     const checkpoint=original.firstInputContinuation.proof,earlier=checkpoint.lease.generation;
     const [retired]=await readdir(join(op,'first-input-history'));
     assert.ok(retired);assert.notEqual(retired,earlier);assert.notEqual(retired,JSON.parse(leaseBytes.toString()).generation);
     assert.deepEqual(await readdir(join(op,'first-input-history',retired)),['failure.json','native']);
     const name='handoff-'+earlier+'-1.json',path=join(op,name),bytes=await readFile(path),unregistered=join(op,'handoff-'+retired+'-1.json');
     assert.equal(checkpoint.files['operation/'+name],hash(bytes));assert.equal(await exists(unregistered),false);
     for(const [generation,outcome] of [[earlier,'verified_unstarted_metadata'],[retired,'verified_unstarted_replacement']]){
       const release=JSON.parse(await readFile(join(op,'ownership-history',generation+'-released.json'),'utf8'));
       assert.equal(release.outcome,outcome);
     }
     assert.equal(originalInputs.length,1);
     historical={path,unregistered,bytes};
     t.diagnostic('Original handoff is proof-bound; the archived unsent replacement has no handoff');
     const events=wire.toString().trimEnd().split('\n').map(line=>JSON.parse(line));
     const configIndex=events.findIndex(row=>row.method==='configWarning'),warningIndex=events.findIndex(row=>row.method==='warning');
     const binding=JSON.parse(await readFile(join(native,'binding.json'),'utf8'));
     assert.deepEqual(events[configIndex]?.params,{summary:multiAgentDeprecation,details:null});
     assert.deepEqual(events[warningIndex]?.params,{threadId:binding.threadId,message:multiAgentDeprecation});
     t.diagnostic('Final timeout capture contains the known config and thread deprecation notifications');
     const partialIndex=events.findIndex(row=>row.method==='item/started'&&row.params?.item?.phase==='final_answer');
     assert.ok(partialIndex>=0);assert.equal(partialIndex,events.length-2);
     const partialStart=events[partialIndex],delta=events[partialIndex+1],partialId=partialStart.params.item.id;
     assert.equal(delta.method,'item/agentMessage/delta');assert.equal(delta.params.itemId,partialId);
     t.diagnostic('Final timeout capture ends with one bound final_answer start and its text delta');
     const partialProof=await prove();
     assert.deepEqual(partialProof.record.partialFinalAnswer,{itemId:partialId,deltaCount:1});
     const statusPath=join(native,'capture-status.json'),statusBytes=await readFile(statusPath),status=JSON.parse(statusBytes.toString());
     const configWarning=events[configIndex],threadWarning=events[warningIndex];
     const rejected=[
       [configIndex,{...configWarning,method:'fixture/unknown'}],
       [configIndex,{...configWarning,params:{...configWarning.params,summary:'Unrecognized configuration warning'}}],
       [configIndex,{...configWarning,params:{...configWarning.params,details:'Unexpected effects'}}],
       [configIndex,{...configWarning,emittedAtMs:-1}],
       [warningIndex,{...threadWarning,params:{...threadWarning.params,message:'Unrecognized thread warning'}}],
       [warningIndex,{...threadWarning,params:{...threadWarning.params,threadId:'foreign-thread'}}],
       [warningIndex,{...threadWarning,params:{...threadWarning.params,turnId:binding.turnIds[0]}}],
       [warningIndex,{...threadWarning,result:{success:true}}],
     ] as const;
     const rejectWire=async(alteredEvents:any[],reason:RegExp)=>{
       const altered=alteredEvents.map(event=>JSON.stringify(event)).join('\n')+'\n';
       await writeFile(stdout,altered);
       // Only reseal the closed fixture so the reader must reject the semantics after verifying the checksum.
       await writeFile(statusPath,canonical({...status,files:{...status.files,'stdout.ndjson':hash(altered)}}));
       await assert.rejects(prove(),reason);
       await assertHeld();
     };
     const completed={method:'item/completed',params:{threadId:binding.threadId,turnId:binding.turnIds[0],
       completedAtMs:partialStart.params.startedAtMs,item:{...partialStart.params.item,text:'{"decision":"implemented"}',completedAtMs:partialStart.params.startedAtMs}}};
     const previousPending={...partialStart,params:{...partialStart.params,item:{...partialStart.params.item,id:'another-pending-item',phase:'commentary'}}};
     try{
       for(const [index,row] of rejected){
         await rejectWire(events.map((event,i)=>i===index?row:event),/implementation_readonly_unknown_event/);
       }
       await rejectWire([...events,completed],/implementation_readonly_pending_event/);
       await rejectWire([...events,completed,{...completed,params:{...completed.params,item:{...completed.params.item,text:'Contradictory completion'}}}],/implementation_readonly_pending_event/);
       await rejectWire([...events.slice(0,partialIndex),completed],/implementation_readonly_unknown_event/);
       await rejectWire([...events,{method:'turn/completed',params:{threadId:binding.threadId,turn:{id:binding.turnIds[0],status:'completed',items:[completed.params.item]}}}],/implementation_readonly_pending_event/);
       await rejectWire([...events,{method:'item/tool/call',id:'late-tool',params:{threadId:binding.threadId,turnId:binding.turnIds[0],callId:'late',tool:'tongxu_run_tests',arguments:{}}}],/implementation_readonly_pending_event/);
       await rejectWire([...events.slice(0,partialIndex),previousPending,...events.slice(partialIndex)],/implementation_readonly_pending_event/);
       await rejectWire([...events,previousPending,{...completed,params:{...completed.params,item:{...completed.params.item,id:'another-pending-item',phase:'commentary'}}}],/implementation_readonly_pending_event/);
       for(const field of ['threadId','turnId','itemId'])
         await rejectWire([...events.slice(0,-1),{...delta,params:{...delta.params,[field]:'misbound'}}],/implementation_readonly_pending_event/);
       for(const field of ['threadId','turnId'])
         await rejectWire(events.map((event,i)=>i===partialIndex?{...partialStart,params:{...partialStart.params,[field]:'misbound'}}:event),/implementation_readonly_unknown_event/);
     }finally{await writeFile(stdout,wire);await writeFile(statusPath,statusBytes);}
     const receipt=join(native,'completed.json');
     await writeFile(receipt,'{}',{flag:'wx'});
     try{await assert.rejects(prove(),/implementation_readonly_capture_mismatch/);await assertHeld();}
     finally{await rm(receipt);}
     const held=join(f.project.root,'held-historical-handoff');
     await rename(path,held);
     try{await assert.rejects(prove(),/ENOENT/);await assertHeld();}
     finally{await rename(held,path);}
     try{await writeFile(path,Buffer.concat([bytes,Buffer.from(' ')]));await assert.rejects(prove(),/implementation_first_send_original_changed/);await assertHeld();}
     finally{await writeFile(path,bytes);}
     const archiveLease=JSON.parse(await readFile(join(op,'ownership-history',retired+'-lock.json'),'utf8'));
     try{await writeFile(unregistered,canonical({...JSON.parse(bytes.toString()),lease:archiveLease}));await assert.rejects(prove(),/implementation_readonly_forbidden_effect/);await assertHeld();}
     finally{await rm(unregistered);}
     const released=join(op,'ownership-history',retired+'-released.json'),releaseBytes=await readFile(released);
     try{
       await writeFile(released,canonical({...JSON.parse(releaseBytes.toString()),outcome:'verified_unstarted_metadata'}));
       await assert.rejects(prove(),/implementation_readonly_handoff_changed/);await assertHeld();
     }finally{await writeFile(released,releaseBytes);}
   }
   await rename(testRun.path,testRun.path+'.missing');
   try{await assert.rejects(prove(),/implementation_readonly_test_original_unverified/);await assertHeld();}
   finally{await rename(testRun.path+'.missing',testRun.path);}
   const exportRecord=join(testRun.directory,'git-setup-5'),heldExport=join(f.project.root,'held-test-export');
   await rename(exportRecord,heldExport);
   try{await assert.rejects(prove(),/implementation_readonly_test_original_unverified/);await assertHeld();}
   finally{await rename(heldExport,exportRecord);}
   for(const [path,change] of [
     [join(testRun.directory,'test-progress.json'),(x:any)=>({...x,phase:'tool_requested'})],
     [testRun.path,(x:any)=>({...x,testPlanSha256:'a'.repeat(64)})],
     [testRun.execution,(x:any)=>({...x,capture:{...x.capture,complete:false}})],
     [join(testRun.directory,'git-setup-0','process.json'),(x:any)=>({...x,pid:process.pid})],
     [join(testRun.directory,'git-setup-0','process.json'),(x:any)=>({...x,pid:null})],
   ] as const){
     const bytes=await readFile(path);
     try{await writeFile(path,canonical(change(JSON.parse(bytes.toString()))));await assert.rejects(prove(),/test_original_unverified|child_active_or_unknown/);await assertHeld();}
     finally{await writeFile(path,bytes);}
   }
   const proof=await prove();
   assert.equal(proof.record.testToolCalls,1);assert.equal(proof.record.readToolCalls,1);
   const oldCheck=rows.hostFailureCheck(id,requestId);
   rows.hostFailureCheckRejected(id,requestId,oldCheck.checkId,'implementation_readonly_project_test_effect_unreconciled',null);
   assert.equal(rows.state(id,requestId).readonlyFailureBlocked,null);
   const info=await controls.failureRestartInfo(id,requestId);
   f.changeIssue(f.body+' The source changed.');
   try{await assert.rejects(controls.closeKnownFailure(id,requestId,info,()=>{}),/implementation_issue_source_changed/);await assertHeld();}
   finally{f.changeIssue(f.body);}
   try{
     await assert.rejects(controls.closeKnownFailure(id,requestId,info,()=>fsSync.appendFileSync(testRun.path,' ')),/implementation_readonly_original_changed/);
     await assertHeld();
   }finally{await writeFile(testRun.path,testRun.bytes);}
   if(historical){
     const {path,unregistered,bytes}=historical;
     try{
       await assert.rejects(controls.closeKnownFailure(id,requestId,info,()=>fsSync.appendFileSync(path,' ')),/implementation_readonly_original_changed/);
       await assertHeld();
     }finally{await writeFile(path,bytes);}
     try{
       await assert.rejects(controls.closeKnownFailure(id,requestId,info,()=>fsSync.writeFileSync(unregistered,bytes)),/implementation_readonly_original_changed/);
       await assertHeld();
     }finally{await rm(unregistered);}
   }
   await controls.closeKnownFailure(id,requestId,info,()=>{});
   const state=rows.state(id,requestId),report=await controls.report(id,requestId);
   assert.equal(state.result.H1,null);assert.equal(state.result.report,null);assert.equal(state.validationFailure,null);
   assert.equal(report.testToolCalls,1);assert.equal(report.testToolResults[0].passed,false);
   assert.equal(report.reason,'executor_wait_timeout');assert.match(report.hostReport,/登记测试 1 次，其中 1 次未通过/);
   if(multiple){
     assert.deepEqual(report.partialFinalAnswer,proof.record.partialFinalAnswer);
     assert.match(report.hostReport,/不完整的模型输出/);
     assert.doesNotMatch(JSON.stringify(report),/Fixture partial answer/);
   }
   assert.equal(await exists(lease),false);
   await controls.closeKnownFailure(id,requestId,info,()=>assert.fail('already closed'));
   await controls.drain();
   const cold=await IssueImplementationControls.load(catalog,hash(raw),f.entry.repository,f.readIssue,async()=>{});
   t.after(()=>cold.drain());
   await cold.includeGenerated([{path:f.catalogPath,sha256:hash(await readFile(f.catalogPath))}]);
   assert.deepEqual(await cold.report(id,requestId),report);
   await cold.closeKnownFailure(id,requestId,info,()=>assert.fail('already closed'));
   const ref=await successorCheck(info);
   assert.equal(assertWorkCurrent(ref).binding.predecessor.project.delegation,f.grant.sha);
   await mkdir(join(dirname(testRun.directory),'tool-unpaired'));
   try{assert.throws(()=>assertWorkCurrent(ref),/test_original_unverified/);}
   finally{await rm(join(dirname(testRun.directory),'tool-unpaired'),{recursive:true});}
   assert.deepEqual(await inputs(),originalInputs);
   await testRun.assertOriginal();
   if(historical){assert.deepEqual(await readFile(historical.path),historical.bytes);assert.equal(await exists(historical.unregistered),false);}
 }else{
   const processPath=join(native,'process.json'),processBytes=await readFile(processPath);
   for(const pid of [process.pid,null]){
     await writeFile(processPath,canonical({...JSON.parse(processBytes.toString()),pid}));
     await assert.rejects(prove(),/implementation_readonly_child_active_or_unknown/);
   }
   await writeFile(processPath,processBytes);
   await writeFile(stdout,Buffer.concat([wire,Buffer.from('{partial')]));
   await assert.rejects(prove(),/stage_capture_integrity_failed|implementation_readonly_partial_capture/);
   await writeFile(stdout,wire);
   const pending=join(op,'calls','partial-write.pending');
   await writeFile(pending,'fixture incomplete write');
   await assert.rejects(prove(),/implementation_readonly_reply_unknown/);
   await rm(pending);
   const changed=join(workspace,'src/normalize.mjs'),bytes=await readFile(changed);
   await writeFile(changed,Buffer.concat([bytes,Buffer.from('\n// unexpected change')]));
   await assert.rejects(prove(),/implementation_readonly_workspace_changed/);
   await writeFile(changed,bytes);
   await mkdir(join(op,'tests'));
   await assert.rejects(prove(),/implementation_readonly_test_original_unverified/);
   await rm(join(op,'tests'),{recursive:true});
   const info=await controls.failureRestartInfo(id,requestId);
   assert.deepEqual(info.project,{store:f.entry.store,adoption:f.scope.sha,delegation:f.grant.sha});
   await controls.closeKnownFailure(id,requestId,info,()=>{});
   const ended=rows.state(id,requestId);
   assert.equal(ended.result.failureKind,'ended_readonly_timeout');
   assert.equal(ended.result.H1,null);
   assert.equal(ended.result.completeCapture,false);
   assert.equal(ended.readonlyFailure.record.projectFiles,true);
   assert.equal(ended.readonlyFailure.record.baselineDirectory,null);
   assert.equal(await exists(lease),false);
   // Exercise the shared-queue predecessor consumer independently of the
   // HTTP and Docker checks that the ordinary successor preparation also runs.
   const ref=await successorCheck(info);
   assert.equal(assertWorkCurrent(ref).binding.predecessor.project.delegation,f.grant.sha);
   await writeFile(join(workspace,'foreign-new-file.txt'),'unexpected predecessor change');
   assert.throws(()=>assertWorkCurrent(ref),/implementation_validation_tree_changed/);
   assert.equal(rows.state(id,requestId).result.failureKind,'ended_readonly_timeout');
 }
 assert.deepEqual(await readFile(stdout),wire);
 assert.equal(rows.state(otherEntry.id,'other-project-work').stopped,true);
});

test('generated V5 implementation preserves an unsent request when approval disappears at dispatch',async t=>{
 const f=await implementationEntry(t,false,'normal',false,true,undefined,false,true),id=randomUUID(),work=randomUUID(),source='work-'+work+'-v1';
 const {dockerProtocolFixture}=await import('../w2/docker-protocol-fixture.js'),protocol=await dockerProtocolFixture(t,docker.endpoint);
 const workflowPrompt=(await readCodingWorkflowSource()).prompt('engineering_owner');
 const root=join(f.project.root,'works',work,'version-1'),testPlan=join(root,'tests.json'),directory=join(root,'preparation');
 const validation={description:'Check the optional fallback and the large tracked input',script:"import assert from 'node:assert/strict';import {statSync} from 'node:fs';import {normalizeLabel} from './src/index.mjs';assert.equal(normalizeLabel(' '),'Untitled');assert.equal(normalizeLabel(' ','Draft'),'Draft');assert.equal(statSync('large-retained.mjs').size,300004);"};
 const proposal={goal:f.entry.approvedIssues[0]!.goal,acceptance:f.entry.approvedIssues[0]!.acceptance,
   allowedPaths:f.entry.allowedPaths,materialPaths:[...new Set([...f.entry.materialPaths,...f.entry.protectedPaths,'large-retained.mjs'])],protectedPaths:f.entry.protectedPaths,
   validation,questions:[],report:'Explicit preparation protocol fixture.'};
 f.changeIssue(f.body+'\n\n## 用户视角验收计划\n- Check the optional fallback.');
 const issue=await f.readIssue(),bodySha256=hash(issue.body);
 const prepExecutable=join(f.project.root,'preparation-codex-fixture.mjs');
 const implementer=await readFile(f.project.config.codexExecutable,'utf8'),marker="if(mode==='host-unavailable'&&turn===1)";
 assert.ok(implementer.includes(marker));
 await writeFile(prepExecutable,implementer.replace(marker,
   `if(context.kind==='project_work_engineering_preparation'){finish({candidateH:context.source.H,decision:'confirmed',proposal:${JSON.stringify(proposal)}});return;}`+marker),{mode:0o700});
 await mkdir(root,{recursive:true,mode:0o700});
 const prepared=await prepareWorkProposal({source:{path:f.entry.objects,H:f.entry.H0,repository:f.entry.repository},
   issue:{...issue,bodySha256},goal:proposal.goal,directory,config:{...f.project.config,codexExecutable:prepExecutable},
   verification:protocol.config,workflowPrompt,check:async()=>{},stopped:()=>false,onSession:()=>{}});
 assert.equal(prepared.ready,true);
 assert.equal(prepared.preparationVersion,5);
 assert.equal(prepared.fileScopedProblem,'project_work_file_not_readable');
 const tests=canonical({schemaVersion:2,executor:protocol.config,
   tools:[{id:'work-acceptance',argv:[protocol.config.node,'--input-type=module','--eval',validation.script],timeoutMs:30000}]});
 await writeFile(testPlan,tests);
 const previous=f.messages.q.authority().inspectRecordedDecision(f.scope.sha).proposal;
 assert.equal(previous.kind,'adopt_scope');
 const scopeVersion='implementation-scope-with-validation';
 const adoption=await f.owner.adopt({kind:'adopt_scope',scopeId:previous.scopeId,scopeVersion,
   previousAdoption:f.scope.sha,body:{...previous.body,constraints:[...previous.body.constraints,projectValidationConstraint]}});
 const delegation=await f.owner.adopt({kind:'delegate',adoption:adoption.sha,roles:['implementer'],targets:[],
   actions:['implement','test'],paths:[],projectFiles:true,resourceRefs:[],expiresAt:new Date(Date.now()+3600000).toISOString()});
 const path=join(f.project.root,'approval-original'),hidden=path+'.missing',bytes='Explicit approval original fixture';
 await writeFile(path,bytes);
 const entry={...f.entry,id:source,root:join(root,'executions'),target:'tongxu/work-'+work+'-v1',testPlan,testPlanSha256:hash(tests),workRequestId:id,
   context:{...f.entry.context,scope:{...f.entry.context.scope,version:scopeVersion}},
   materialPaths:proposal.materialPaths,
   approvedIssues:[{...f.entry.approvedIssues[0]!,bodySha256}],authorization:{implement:delegation.sha,test:delegation.sha},
   workflowPrompt,issueReviewSha256:hash(bytes)};
 const raw=canonical({schemaVersion:1,kind:'tongxu-issue-implementation-catalog',entries:[entry]});
 await writeFile(f.catalogPath,raw);
 const empty=join(f.project.root,'empty-implementation-catalog.json'),emptyBytes=canonical({schemaVersion:1,kind:'tongxu-issue-implementation-catalog',entries:[]});
 await writeFile(empty,emptyBytes);
 let withdrawDuringRefresh=false,withdrawAfterApproval=false,holdRefresh:Promise<void>|undefined;
 const controls=await IssueImplementationControls.load(empty,hash(emptyBytes),entry.repository,f.readIssue,async()=>{
   if(holdRefresh)await holdRefresh;
   if(withdrawDuringRefresh){
     withdrawDuringRefresh=false;
     await rename(path,hidden);
   }
 });
 await controls.includeGenerated([{path:f.catalogPath,sha256:hash(raw)}]);
 controls.markGeneratedCurrent(new Set([source]));
 const {schemaVersion,kind,repository,issue:ownerIssue,...owner}=f.messages.q.authority().configuration().profile;
 const projectScope={account:{id:owner.ownerId,login:'fixture'},repository:{id:1,nodeId:'R_FIRST',fullName:entry.repository},generation:1} as ProjectChatScope;
 const productConfig=canonical({root:f.project.root,executor:entry.config,verification:protocol.config,owner});
 const productConfigPath=join(f.project.root,'project-work-config.json');
 await writeFile(productConfigPath,productConfig);
 const product=await ProjectWork.open({path:productConfigPath,sha256:hash(productConfig)},f.readIssue,async()=>{},async()=>controls);
 t.after(async()=>{await controls.drain();await product.drain();});
 const store=await ProjectWorkStore.open(f.project.root),at=new Date().toISOString();
 try{
   store.create(projectScope,{id:work,conversationId:randomUUID(),issue:{...issue,bodySha256,defaultHead:entry.H0},
     goal:proposal.goal,createdAt:at,updatedAt:at,revision:0,version:1,requestId:id,stage:'execution',problem:null,source,
     catalog:{path:f.catalogPath,sha256:hash(raw)},preparation:{...prepared,directory,H:entry.H0,repositoryPath:entry.objects},events:[]});
 }finally{store.close();}
 const assertApprovalOriginal=()=>{
   if(!fsSync.existsSync(path)||hash(fsSync.readFileSync(path))!==entry.issueReviewSha256)
     throw new Error('project_issue_review_approval_pending');
 };
 // Only the exchange reader is a fixture. Both routes use ProjectWork's approval and the original queue/controller.
 const readReview=async (_scope:ProjectChatScope,_draft:unknown,bind?:(approval:IssueReviewApproval)=>void)=>{
   assertApprovalOriginal();
   bind?.({sha256:entry.issueReviewSha256,assertCurrent:assertApprovalOriginal});
   return {state:'returned',approved:true,executionKind:'fixture',issueBodySha256:bodySha256};
 };
 t.mock.method(product as unknown as {issueReviewState:typeof readReview},'issueReviewState',readReview);
 controls.onFinished(target=>product.onFinished(projectScope,target));
 controls.setIssueApproval(async (actual,request,kind)=>{
   assert.equal(request.issueReviewSha256,entry.issueReviewSha256);
   const check=await product.implementationIssueApproval(projectScope,actual,request,kind);
   if(withdrawAfterApproval)withdrawDuringRefresh=true;
   return check;
 });
 const settled=async()=>{
   for(let i=0;i<1000;i++){
     const item=(await controls.state())[0]!.requests[0];
     if(item&&!item.controllerActive&&(item.reason||item.status))return item;
     await new Promise(r=>setTimeout(r,20));
   }
   assert.fail('fixture_first_send_readback_timeout');
 };
 await controls.prepare(source,{requestId:id,issueNumber:74});
 const original=f.messages.q.issueImplementations().state(source,id),native=join(original.plan.operationRoot,'implementer','stdin.ndjson');
 const countInputs=async()=>(await readFile(f.project.trace,'utf8')).split('model-input').length-1;
 const before=await countInputs();
 await rename(path,hidden);
 await assert.rejects(product.confirmation(projectScope,work,{version:1,proposalSha256:hash(canonical(prepared.proposal))}),
   /project_issue_review_approval_pending/);
 // The Start HTTP handler retains the refused action on the work.
 product.recordActionProblem(projectScope,work,1,'project_issue_review_approval_pending');
 await assert.rejects(product.continueFirstInput(projectScope,work,id),/project_issue_review_approval_pending/);
 await controls.begin(source,id);
 assert.equal((await settled()).reason,'project_issue_review_approval_pending');
 assert.equal(await exists(native),false);
 await rename(hidden,path);

 withdrawAfterApproval=true;
 await controls.begin(source,id);
 assert.equal((await settled()).reason,'project_issue_review_approval_pending');
 assert.equal(await exists(native),false);
 assert.equal(await countInputs(),before);
 withdrawAfterApproval=false;
 await rename(hidden,path);

 const turn=BoundedCodexSession.prototype.turn;
 const late=t.mock.method(BoundedCodexSession.prototype,'turn',async function(this:BoundedCodexSession,...args:Parameters<typeof turn>){
   await rename(path,hidden);
   return turn.apply(this,args);
 });
 try{
   await controls.begin(source,id);
   const blocked=await settled();
   assert.equal(blocked.reason,'project_issue_review_approval_pending');
   assert.equal(blocked.phase,'active_or_unknown');
   assert.equal(blocked.controllerActive,false);
   assert.equal(blocked.H1,null);
   const exit=JSON.parse(await readFile(join(dirname(native),'exit.json'),'utf8'));
   assert.equal(exit.code,0);
   assert.equal(exit.signal,null);
   assert.equal(JSON.parse(await readFile(join(dirname(native),'capture-status.json'),'utf8')).status,'complete');
   assert.doesNotMatch(await readFile(native,'utf8'),/turn\/start/);
   assert.equal((await controls.firstInputContinuation(source,id)).eligible,true);
 }finally{late.mock.restore();if(await exists(hidden))await rename(hidden,path);}
 const stale=(await product.state(projectScope)).works[0]!;
 assert.equal(stale.problem,'project_issue_review_approval_pending');
 assert.equal(stale.execution?.controllerActive,false);
 let releaseRefresh!:()=>void;
 holdRefresh=new Promise<void>(resolve=>{releaseRefresh=resolve;});
 try{
   assert.equal((await product.continueFirstInput(projectScope,work,id)).controllerActive,true);
   const continuing=(await product.state(projectScope)).works[0]!;
   assert.equal(continuing.execution?.controllerActive,true);
   assert.equal(continuing.problem,null);
   assert.equal(await countInputs(),before);
 }finally{holdRefresh=undefined;releaseRefresh();}
 const finished=await settled();
 assert.equal(finished.status,'completed',JSON.stringify(finished));
 assert.ok(finished.H1);
 const delivered=(await product.state(projectScope)).works[0]!;
 assert.equal(delivered.stage,'delivered',JSON.stringify(delivered));
 assert.equal(delivered.delivery?.H,finished.H1);
 assert.equal(delivered.execution?.controllerActive,false);
 const history=await ProjectWorkStore.open(f.project.root);
 try{
   const events=history.get(projectScope,work).events;
   assert.ok(events.some(e=>e.kind==='action_failed'&&e.detail==='project_issue_review_approval_pending'));
   assert.equal(events.filter(e=>e.kind==='first_input_continuation_requested').length,1);
 }finally{history.close();}
 assert.equal(await countInputs(),before+1);
 assert.doesNotMatch(await readFile(native,'utf8'),/turn\/start/);
 const resumed=f.messages.q.issueImplementations().state(source,id);
 assert.equal(resumed.operation,original.operation);
 assert.equal(await git(resumed.plan.workspace,['rev-parse',resumed.result.H1+':large-retained.mjs']),
   await git(f.entry.objects,['rev-parse',f.entry.H0+':large-retained.mjs']));
 const recoveredWire=(await readFile(join(resumed.result.firstInputContinuation.nativeDirectory,'stdin.ndjson'),'utf8')).trim().split('\n')
   .map(line=>JSON.parse(line)).filter(frame=>frame.method==='turn/start');
 assert.equal(recoveredWire.length,1);
 const definition=JSON.parse(recoveredWire[0].params.input[0].text).validationDefinition;
 assert.equal(definition.script,validation.script);
 assert.equal(definition.readOnly,true);
});

test('only the original native timeout survives a preflight error, and only a transient history check can repeat',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
   db.exec('CREATE TABLE events(id INTEGER PRIMARY KEY,kind TEXT,object TEXT,data TEXT,observed_at TEXT);CREATE TABLE blobs(hash TEXT PRIMARY KEY,bytes BLOB);CREATE TABLE meta(key TEXT);CREATE TABLE operations(id TEXT,status TEXT,generation INTEGER);CREATE TABLE claims(operation TEXT,generation INTEGER);');
   const open=()=>new IssueImplementations(db,action=>action(),{} as never,{} as never,()=>assert.fail(),()=>assert.fail());
   const records=open(),source='fixture';
   for(const id of ['supplement','initial']){
     const request={id,task:id,issue:{number:1},nativeExecution:'inherit',workspaceRequest:{candidate:{H:'a'.repeat(40)},authorization:{maxRepairRounds:1}},
       ...(id==='supplement'?{continuation:{amendment:{}}}:{})};
     const key=records['key'](source,id);
     records['event']('registered',key,{source,id,task:id,requestSha256:records['blob'](request)});
     records['event']('prepared',key,{operation:id,plan:{request,resourceRequests:[]}});
     records['event']('dispatched',key,{});
     records.problem(source,id,'executor_wait_timeout');
     if(id==='supplement'){
       const canResume=()=>IssueImplementationControls.prototype['canRecoverSupplement'](open().state(source,id));
       for(const reason of ['queue_repair_controller_active','github_connection_unavailable']){
         records.problem(source,id,reason);
         assert.equal(open().state(source,id).reason,reason);
         assert.equal(canResume(),true);
       }
       records['event']('supplement_recovery_prepared',key,{ref:{}});assert.equal(canResume(),false);
       records['event']('supplement_recovery_dispatched',key,{});assert.equal(canResume(),false);
     }else{
       db.prepare("INSERT INTO operations VALUES(?,'running',1)").run(id);
       db.prepare("INSERT INTO claims VALUES(?,1)").run(id);
       const check=()=>open().hostFailureCheck(source,id,'native_timeout');
       const first=check();
       records.hostFailureCheckRejected(source,id,first.checkId,'executor_rpc_timeout',null,'native_timeout');
       assert.equal(open().state(source,id).readonlyFailureBlocked,null);
       const retry=check();assert.notEqual(retry.checkId,first.checkId);
       records.hostFailureCheckRejected(source,id,retry.checkId,'executor_closed',null,'native_timeout');
       assert.throws(check,/implementation_readonly_prior_substantive_rejection/);
     }
   }
 }finally{db.close();}
});

async function implementationPage(t:TestContext,resources=true,resourceMode='normal',withSecretary=false,decorateGitHub?:(original:GitHubReaderFactory)=>GitHubReaderFactory,selectedLink=false,projectFiles=false,moveTarget?:string,projectFailure=false,largeRetainedMove=false,nativeCatalog=false){
 const input=await implementationEntry(t,resources,resourceMode,selectedLink,projectFiles,moveTarget,projectFailure,largeRetainedMove);
 const {project,catalogPath,github}=input;
 if(nativeCatalog){
   const config=JSON.parse(await readFile(project.configPath,'utf8'));
   const bytes=canonical({...config,executionKind:'native_capture'});
   await writeFile(project.configPath,bytes);
   const entry={...input.entry,config:{path:project.configPath,sha256:hash(bytes)},executionKind:'native_capture'};
   await writeFile(catalogPath,canonical({schemaVersion:1,kind:'tongxu-issue-implementation-catalog',entries:[entry]}));
 }
 const planPath=join(project.root,'implementation-workbench.json');await writeFile(planPath,JSON.stringify({schemaVersion:1,kind:'tongxu-controlled-workbench',title:'Implementation fixture',goal:'Run one adopted Issue through normal entry',sources:[],githubProjects:true,issueImplementation:{path:catalogPath,sha256:hash(await readFile(catalogPath))},...(withSecretary?{projectSecretary:{root:join(project.root,'project-chats'),codexExecutable:project.config.codexExecutable,disabledMcpServers:[],allowedInstructionSources:[],timeoutMs:120000,billing:'existing_subscription_only',executionKind:'fixture'}}:{})}));
 const app=await startWorkbench(planPath,undefined,{githubReader:decorateGitHub?decorateGitHub(github):github});const originalClose=app.close;let closed=false;app.close=async()=>{if(!closed){closed=true;await originalClose();}};t.after(()=>app.close());const url=new URL(app.url),headers={Authorization:'Bearer '+url.hash.slice(1),'X-Tongxu-Account':'7','X-Tongxu-Project':'1'},get=async(path='/api/implementation')=>{const result=await fetch(url.origin+path,{headers});return {status:result.status,value:await result.json() as any};},post=async(action:string,data:unknown,extra:Record<string,string>={})=>{const result=await fetch(url.origin+'/api/implementation/implementation/'+action,{method:'POST',headers:{...headers,Origin:url.origin,'Content-Type':'application/json',...extra},body:JSON.stringify(data)});return {status:result.status,value:await result.json() as any};};
 await fetch(url.origin+'/api/github/projects',{headers});
 const settled=async(id:string)=>{for(let i=0;i<1000;i++){const state=(await get()).value.entries[0].requests.find((r:any)=>r.id===id);if(state&&!state.controllerActive&&(state.status||state.reason||state.stopped||state.phase==='active_or_unknown'))return state;await new Promise(r=>setTimeout(r,20));}throw new Error('implementation_fixture_timeout');};
 return {...input,planPath,app,url,headers,get,post,settled};
}

test('standalone command HTTP binds the active request and rejects stale or repeated permission',async t=>{
 const f=await implementationPage(t,false,'normal',false,undefined,false,true,undefined,false,false,true);
 const requestId='command-fixture',sha256=hash('pending command'),decisions:string[]=[];
 // Only the pending native session is simulated. Exercise the catalog,
 // workbench routes, queue state and request selection on a real GET/POST.
 const stub=t.mock.method(IssueImplementationControls.prototype,'begin',async function(this:IssueImplementationControls,id:string,request:string){
   const key=id+':'+request;
   const offer={command:'git status --short',cwd:join(f.entry.root,request,'workspace'),sha256,allowOnce:true,reason:null};
   this['active'].set(key,Promise.resolve());
   this['nativeCommandSessions'].set(key,{session:{sessionId:'fixture',currentCommandApproval:()=>offer,
     respondToCommandApproval:()=>assert.fail()},respond:async(_,answer)=>{
       decisions.push(answer);this['nativeCommandSessions'].delete(key);this['active'].delete(key);
     }});
   return {id:request,controllerActive:true,registrationIsNotExecution:true};
 });
 try{
   const prepared=await f.post('prepare',{requestId,issueNumber:74});
   assert.equal(prepared.status,200,JSON.stringify(prepared.value));
   assert.equal((await f.post('start',{requestId})).status,202);
   const command=(await f.get()).value.entries[0].requests[0].nativeCommand;
   assert.equal(command.sha256,sha256);assert.equal(command.cwd,join(f.entry.root,requestId,'workspace'));
   const body={requestId,sha256,decision:'decline'};
   for(const other of [{requestId:'different'},{sha256:'0'.repeat(64)},{decision:'allow_always'},{unexpected:true}])
     assert.equal((await f.post('native-command',{...body,...other})).status,503);
   assert.deepEqual(decisions,[]);assert.equal((await f.post('native-command',body)).status,200);
   assert.equal((await f.post('native-command',body)).status,503);
   assert.deepEqual(decisions,['decline']);assert.equal((await f.get()).value.entries[0].requests[0].nativeCommand,undefined);
 }finally{stub.mock.restore();}
});
for(const legacy of [false,true])test('normal registered workbench starts one project-scoped Issue and returns the tested new-file candidate'+(legacy?' (legacy protocol and cold readback)':''),async t=>{
 const f=await implementationPage(t,false,'normal',false,undefined,false,true),id='project-files-original';
 const prepared=await f.post('prepare',{requestId:id,issueNumber:74});
 assert.equal(prepared.status,200,JSON.stringify(prepared.value));
 const fixed=f.messages.q.issueImplementations().state('implementation',id).plan;
 const manifestPath=join(fixed.operationRoot,'input-manifest.json');
 let legacyManifest:string|undefined;
 if(legacy){
   // The exact unversioned preparation format written by 3614c373. Freeze it
   // before sending so the original capture also uses its four-tool protocol.
   const request=fixed.request,original={request,planSha256:fixed.sha256,prompt:request.workflowPrompt,...(request.implementationAI?{implementationAI:request.implementationAI}:{}),...(request.editProfile?{editProfile:request.editProfile}:{})};
   legacyManifest=JSON.stringify({...original,inputManifestSha256:hash(canonical(original))});
   await mkdir(fixed.operationRoot,{mode:0o700});
   await mkdir(join(fixed.operationRoot,'attempt-1'),{mode:0o700});
   await writeFile(manifestPath,legacyManifest,{mode:0o600});
   await writeFile(join(fixed.operationRoot,'initial-tree.json'),JSON.stringify(await tree(fixed.workspace,true)),{mode:0o600});
 }
 assert.equal((await f.post('start',{requestId:id})).status,202);
 const done=await f.settled(id);
 assert.equal(done.status,'completed',JSON.stringify(done));
 const report=await f.get('/api/implementation-report/implementation/'+id);
 assert.equal(report.status,200,JSON.stringify(report.value));
 assert.equal(report.value.tests.passed,true);
 assert.deepEqual(report.value.changed,['src/fallbacks/default-label.mjs','src/index.mjs']);
 assert.match(report.value.diff,/new file mode 100755/);
 const state=f.messages.q.issueImplementations().state('implementation',id);
 assert.deepEqual(await readdir(join(state.plan.operationRoot,'tests')),['tool-'+report.value.projectValidationCallId]);
 assert.equal(await exists(join(state.plan.operationRoot,'attempt-1/post-repair-1')),false);
 const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
 assert.equal(manifest.projectFileToolsVersion,legacy?undefined:projectFileMovesVersion);
 const inputs=JSON.parse(await readFile(join(state.plan.operationRoot,'implementer/inputs.json'),'utf8'));
 const notice=JSON.parse(inputs[0].input).protocol.writeHandoff;
 assert.equal(manifest.writeHandoffVersion,legacy?undefined:1);
 if(legacy)assert.equal(notice,undefined);
 else{
   assert.equal(notice.state,'completed');assert.equal(notice.recipient,'this_implementer_session');assert.equal(notice.requestId,id);
   const receiptName=(await readdir(state.plan.operationRoot)).find(name=>name.startsWith('handoff-'))!;
   const receipt=JSON.parse(await readFile(join(state.plan.operationRoot,receiptName),'utf8'));
   assert.equal(receipt.to,state.result.sessionId);assert.equal(receipt.grant.allowRepair,true);
 }
 assert.equal(manifest.request.workflowPrompt.use,'engineering_owner');
 assert.equal(manifest.request.workflowPrompt.revision,'11cf57b34698e6f7b38ee73468e84103cde8f963');
 assert.deepEqual(prepared.value.workflow,{revision:manifest.request.workflowPrompt.revision,executionContract:manifest.request.workflowPrompt.executionContract,promptSha256:manifest.request.workflowPrompt.sha256});
 assert.deepEqual(done.workflow,prepared.value.workflow);
 assert.ok(Date.parse(prepared.value.lastRecordedAt)<=Date.parse(done.lastRecordedAt));
 assert.deepEqual(manifest.request.workspaceRequest.allowedPaths,[]);
 assert.deepEqual(manifest.request.workspaceRequest.materialPaths,['README.md']);
 assert.equal(await git(f.project.objects,['rev-parse','HEAD']),state.H0);
 const oldGrant=await f.owner.adopt({kind:'delegate',adoption:f.scope.sha,roles:['implementer'],targets:['main'],actions:['implement','test'],paths:['README.md'],resourceRefs:[],expiresAt:new Date(Date.now()+3600000).toISOString()});
 const source=f.owner.records[f.scope.id],profile=f.owner.a.configuration().profile;
 const freshScope=fixtureOwnerObservation(profile,f.scope.sha,f.scope.id,Buffer.from(JSON.stringify(source.graph)),Buffer.from(JSON.stringify(source.comment)),new Date().toISOString());
 assert.throws(()=>f.owner.a.checkAction(state.plan.actions.implement,'implementer',oldGrant.sha,[freshScope,oldGrant.observation]),/owner_delegation_boundary_mismatch/);
 assert.equal((await f.post('start',{requestId:id})).status,202);
 assert.equal((await f.get('/api/implementation-report/implementation/'+id)).value.H1,report.value.H1);
 if(!legacy){
   const testDirectory=join(state.plan.operationRoot,'tests','tool-'+report.value.projectValidationCallId);
   for(const file of ['execution.json','stdout','stderr']){
     const path=join(testDirectory,'tool-0',file),original=await readFile(path);
     await rm(path);
     try{
       const incomplete=await f.get('/api/implementation-report/implementation/'+id);
       assert.equal(incomplete.status,503);
       assert.equal(incomplete.value.error,'implementation_validation_capture_changed');
       assert.equal(incomplete.value.tests,undefined);
     }finally{await writeFile(path,original,{mode:0o600});}
   }
   assert.deepEqual(await f.get('/api/implementation-report/implementation/'+id),report);
 }
 if(legacy){
   const wirePath=join(fixed.operationRoot,'implementer/stdin.ndjson'),wire=await readFile(wirePath);
   const start=wire.toString().trim().split('\n').map(line=>JSON.parse(line)).find(frame=>frame.method==='thread/start');
   assert.equal(hash(canonical(start.params.dynamicTools)),'30d2e7a5e87a305d3ba3d464d97b193af6ae093e2db70b0c004f370146f85e3f');
   await f.app.close();
   const reopened=await startWorkbench(f.planPath,undefined,{githubReader:f.github});
   t.after(()=>reopened.close());
   const url=new URL(reopened.url),headers={...f.headers,Authorization:'Bearer '+url.hash.slice(1)};
   await fetch(url.origin+'/api/github/projects',{headers});
   const response=await fetch(url.origin+'/api/implementation-report/implementation/'+id,{headers});
   assert.equal(response.status,200);assert.deepEqual(await response.json(),report.value);
   const catalog=join(f.project.root,'implementation-catalog.json');
   const controls=await IssueImplementationControls.load(catalog,hash(await readFile(catalog)),f.entry.repository,async number=>({number,title:'Original Issue',body:f.body,url:'https://github.com/fixture/reception/issues/'+number}),async()=>{});
   t.after(()=>controls.drain());
   const proof=await controls.ownerFeedbackProof(f.messages.store,{source:'implementation',requestId:id,task:state.task,operation:state.operation,requestSha256:state.requestSha256});
   assert.equal(proof.H,report.value.H1);
   assert.equal(await readFile(manifestPath,'utf8'),legacyManifest);
   assert.deepEqual(await readFile(wirePath),wire);
 }
});

for(const destination of ['src/shared/normalize.mjs','__proto__'])test('normal project file implementation reports the exact deletion and rename on original result readback'+(destination==='__proto__'?' (__proto__)':''),async t=>{
 const f=await implementationPage(t,false,'normal',false,undefined,false,true,destination),id='project-file-moves';
 const prepared=await f.post('prepare',{requestId:id,issueNumber:74});assert.equal(prepared.status,200,JSON.stringify(prepared.value));
 assert.equal((await f.post('start',{requestId:id})).status,202);
 const done=await f.settled(id);assert.equal(done.status,'completed',JSON.stringify(done));
 const reportPath='/api/implementation-report/implementation/'+id,result=await f.get(reportPath);
 assert.equal(result.status,200,JSON.stringify(result.value));
 assert.equal(result.value.tests.passed,true);
 assert.match(result.value.diff,/rename from src\/normalize\.mjs/);
 assert.match(result.value.diff,/deleted file mode 100644/);
 assert.ok(result.value.diff.includes('rename to '+destination));
 assert.deepEqual(result.value.changed,['README.md','src/index.mjs','src/normalize.mjs',destination].sort());
 const state=f.messages.q.issueImplementations().state('implementation',id),{workspace,operationRoot}=state.plan;
 const before=await git(workspace,['ls-tree',state.H0,'src/normalize.mjs']);
 assert.equal(await git(workspace,['ls-tree',result.value.H1,destination]),before.replace(/\tsrc\/normalize\.mjs$/,'\t'+destination));
 assert.equal(await git(workspace,['rev-parse',result.value.H1+'^{tree}']),result.value.testCandidateBinding.candidateTree);
 const wirePath=join(operationRoot,'implementer/stdin.ndjson'),wire=await readFile(wirePath),index=await readFile(join(workspace,'.git/index'));
 await f.app.close();
 const reopened=await startWorkbench(f.planPath,undefined,{githubReader:f.github});
 t.after(()=>reopened.close());
 const url=new URL(reopened.url),headers={...f.headers,Authorization:'Bearer '+url.hash.slice(1)};
 await fetch(url.origin+'/api/github/projects',{headers});
 const get=()=>fetch(url.origin+reportPath,{headers});
 const cold=await get();assert.equal(cold.status,200);assert.deepEqual(await cold.json(),result.value);
 if(destination==='__proto__'){
   const calls=join(operationRoot,'calls'),names=await readdir(calls);
   for(const tool of ['tongxu_delete_file','tongxu_rename_file']){
     const name=names.find(name=>name.includes('-'+tool+'-'));assert.ok(name);
     const path=join(calls,name),original=await readFile(path),receipt=JSON.parse(original.toString());
     for(const damage of [{beforeFile:{...receipt.beforeFile,sha256:'a'.repeat(64)}},{afterTreeSha256:'a'.repeat(64)}]){
       await writeFile(path,JSON.stringify({...receipt,...damage}));
       const rejected=await get();assert.equal(rejected.status,503);assert.equal((await rejected.json() as any).error,'implementation_edit_receipt_changed');
       await writeFile(path,original);
     }
   }
   assert.deepEqual(await (await get()).json(),result.value);
   assert.deepEqual(await readdir(calls),names);
 }
 assert.deepEqual(await readFile(wirePath),wire);
 assert.deepEqual(await readFile(join(workspace,'.git/index')),index);
 assert.equal(await git(workspace,['rev-parse','HEAD']),result.value.H1);
 assert.equal(treeHash(await tree(workspace,true)),result.value.treeSha256);
});

for(const outcome of ['stop','failed','stop-after-move','failed-after-move'] as const)test('project file workbench reads back '+outcome+' without another execution',async t=>{
 const moved=outcome.endsWith('-after-move'),failed=outcome.startsWith('failed'),path=moved?'__proto__':'src/fallbacks/default-label.mjs';
 const largeDestination='moved-large.mjs';
 const f=await implementationPage(t,false,'normal',false,undefined,false,true,moved?path:undefined,failed,outcome==='stop-after-move');
 const id='project-files-'+outcome;
 let resume=()=>{};
 if(!failed){
   const original=RepairTools.prototype.call,paused=new Promise<void>(resolve=>{resume=resolve;});
   t.mock.method(RepairTools.prototype,'call',async function(this:RepairTools,...args:Parameters<RepairTools['call']>){
     const response=await original.apply(this,args);
     if(moved&&args[0].tool==='tongxu_delete_file'){
       const mid='src/intermediate/normalize.mjs',originalBytes=await readFile(join(this.workspace,path));
       const edited=originalBytes.toString()+'\n// retained after successive moves\n';
       await original.call(this,{tool:'tongxu_rename_file',callId:'retained-first-move',arguments:{path,destination:mid,expectedSha256:hash(originalBytes)}});
       await original.call(this,{tool:'tongxu_replace_file',callId:'retained-edit',arguments:{path:mid,text:edited,expectedSha256:hash(originalBytes)}});
       await original.call(this,{tool:'tongxu_rename_file',callId:'retained-final-move',arguments:{path:mid,destination:path,expectedSha256:hash(edited)}});
       const largeBytes=await readFile(join(this.workspace,'large-retained.mjs'));
       await original.call(this,{tool:'tongxu_rename_file',callId:'retained-large-move',
         arguments:{path:'large-retained.mjs',destination:largeDestination,expectedSha256:hash(largeBytes)}});
       await paused;
     }else if(!moved&&args[0].tool==='tongxu_create_file')await paused;
     return response;
   });
 }
 assert.equal((await f.post('prepare',{requestId:id,issueNumber:74})).status,200);
 const state=f.messages.q.issueImplementations().state('implementation',id),workspace=state.plan.workspace,operation=state.plan.operationRoot;
 try{
   assert.equal((await f.post('start',{requestId:id})).status,202);
   if(!failed){
     for(let i=0;i<500&&!await exists(join(workspace,path));i++)await new Promise(r=>setTimeout(r,10));
     assert.equal(await exists(join(workspace,path)),true);
     if(moved){
       for(let i=0;i<500&&await exists(join(workspace,'README.md'));i++)await new Promise(r=>setTimeout(r,10));
       assert.equal(await exists(join(workspace,'README.md')),false);
       const receipt=join(operation,'calls','retained-large-move.json');
       for(let i=0;i<500&&!await exists(receipt);i++)await new Promise(r=>setTimeout(r,10));
       assert.equal(JSON.parse(await readFile(receipt,'utf8')).status,'applied');
     }
     assert.equal((await f.post('stop',{requestId:id})).value.stopped,true);
   }
 }finally{resume();}
 await f.settled(id);
 assert.equal(await git(workspace,['diff','--cached','--name-only']),'');
 const index=await readFile(join(workspace,'.git/index'));
 const reportPath='/api/implementation-report/implementation/'+id;
 const result=await f.get(reportPath);
 assert.equal(result.status,200,JSON.stringify(result.value));
 assert.equal(result.value.H1,null);
 assert.match(result.value.diff,moved?/new file mode 100644/:/new file mode 100755/);
 assert.ok(result.value.diff.includes(path));
 if(moved){
   assert.match(result.value.diff,/deleted file mode 100644/);
   assert.match(result.value.diff,/--- a\/README\.md/);
   assert.match(result.value.diff,/--- a\/src\/normalize\.mjs/);
   assert.match(result.value.diff,/\+\+\+ b\/__proto__/);
 }
 assert.equal(await git(workspace,['rev-parse','HEAD']),state.H0);
 assert.deepEqual(await readFile(join(workspace,'.git/index')),index);
 if(!failed){
   assert.equal(result.value.status,'partial_or_unknown');
   assert.equal(result.value.completeCapture,false);
   if(moved){
     assert.deepEqual(result.value.retainedAdditions,[path,largeDestination]);
     assert.equal(result.value.evidenceGap,undefined);
     assert.match(result.value.diff,/\+\+\+ b\/moved-large\.mjs\n/);
     assert.match(result.value.diff,/^\+\/\/ x{300000}$/m);
     assert.match(result.value.diff,/\+\/\/ retained after successive moves/);
   }
   else assert.match(result.value.diff,/\+export const defaultLabel='Untitled';/);
 }else{
   assert.equal(result.value.status,'validation_failed',JSON.stringify(result.value));
   assert.equal(result.value.report.decision,'implemented');
   assert.equal(result.value.tests.executionHealthy,true);
   assert.equal(result.value.tests.passed,false);
   assert.deepEqual(result.value.changed,(moved?[path,'README.md','src/index.mjs','src/normalize.mjs']:[path,'src/index.mjs']).sort());
   const tool=result.value.tests.tools[0];
   assert.equal(tool.exitCode,1);
   assert.match(tool.stdout,/project test progress/);
   assert.doesNotMatch(tool.stdout,/empty labels need the fixed fallback/);
   assert.doesNotMatch(tool.stderr,/stderr original tail/);
   assert.equal(tool.stdoutOriginal.previewTruncated,true);
   assert.equal(tool.stderrOriginal.previewTruncated,true);
   assert.deepEqual(result.value.tests.unexecutedTools,['after-failure']);
   assert.equal(await exists(join(operation,'attempt-1/post-repair-1')),false);
   const pairs=JSON.parse(await readFile(join(operation,'implementer/reconciled-tools.json'),'utf8'));
   const toolReply=pairs.findLast((pair:any)=>pair.request.params.tool==='tongxu_run_tests').response.result;
   const modelTool=JSON.parse(toolReply.contentItems[0].text).tools[0];
   for(const field of ['stdout','stderr','stdoutOriginal','stderrOriginal'])assert.equal(modelTool[field],undefined);
 }
 const sent=join(operation,'implementer/stdin.ndjson'),before=await readFile(sent);
 assert.deepEqual(await f.get(reportPath),result);
 await f.app.close();
 const reopened=await startWorkbench(f.planPath,undefined,{githubReader:f.github});
 try{
   const url=new URL(reopened.url),headers={...f.headers,Authorization:'Bearer '+url.hash.slice(1)};
   await fetch(url.origin+'/api/github/projects',{headers});
   const response=await fetch(url.origin+reportPath,{headers});
   assert.equal(response.status,200);assert.deepEqual(await response.json(),result.value);
   if(outcome==='stop-after-move'){
     const original=await readFile(join(workspace,largeDestination));
     try{
       await writeFile(join(workspace,largeDestination),'unverified outside edit');
       const changed=await fetch(url.origin+reportPath,{headers}).then(r=>r.json()) as any;
       assert.equal(changed.status,'partial_or_unknown');
       assert.equal(changed.evidenceGap,'retained_additions_unverified');
       assert.deepEqual(changed.retainedAdditions,[path]);
       assert.doesNotMatch(changed.diff,/\+\+\+ b\/moved-large\.mjs/);
     }finally{await writeFile(join(workspace,largeDestination),original);}
   }
   if(failed){
     const actualTests=await readdir(join(operation,'tests'));
     assert.equal(actualTests.length, moved ? 1 : 2);
     const failure=JSON.parse(await readFile(join(operation,'failure.json'),'utf8'));
     const selected='tool-'+failure.projectValidationCallId;
     const earlier=actualTests.find(entry=>entry!==selected);
     assert.ok(actualTests.includes(selected));
     if(!moved){
       assert.ok(earlier);
       assert.equal(JSON.parse(await readFile(join(operation,'tests',earlier,'result.json'),'utf8')).passed,true);
       const wire=JSON.parse(await readFile(join(operation,'implementer/reconciled-tools.json'),'utf8'));
       const old=wire.find((p:any)=>'tool-'+p.request.params.callId===earlier);
       assert.ok(old);
       const replayDirectory=join(f.project.root,'duplicate-transport-receipt');
       await mkdir(replayDirectory);
       // Isolate selection from transport's capture-integrity check. The two
       // actual test originals still come from the normal HTTP execution.
       await writeFile(join(replayDirectory,'reconciled-tools.json'),JSON.stringify([...wire,{...old,request:{...old.request,id:'retried-old-pass'}}]));
       const plan=JSON.parse(await readFile(state.plan.path,'utf8'));
       const last=await readLatestProjectToolValidation(operation,replayDirectory,plan);
       assert.equal('tool-'+last.callId,selected);
       assert.equal(last.result.passed,false);
     }
     assert.equal(JSON.parse(await readFile(join(operation,'tests',selected,'result.json'),'utf8')).passed,false);
     assert.equal(await exists(join(operation,'tests',selected,'tool-1')),false);
     const tool=result.value.tests.tools[0],toolPath=url.origin+reportPath+'/logs/'+tool.id;
     const logs=join(operation,'tests',selected,'tool-0');
     for(const stream of ['stdout','stderr'] as const){
       const original=await readFile(join(logs,stream));
       const download=await fetch(toolPath+'/'+stream,{headers});
       assert.equal(download.status,200);assert.equal(download.headers.get('content-type'),'application/octet-stream');
       const bytes=Buffer.from(await download.arrayBuffer());
       assert.deepEqual(bytes,original);
       assert.equal(bytes.length,tool[stream+'Original'].bytes);assert.equal(hash(bytes),tool[stream+'Original'].sha256);
       if(stream==='stdout'){assert.match(bytes.toString(),/empty labels need the fixed fallback/);assert.match(bytes.toString(),/'Wrong'/);}
       else assert.match(bytes.toString(),/stderr original tail/);
     }
     assert.equal((await fetch(toolPath+'/stdout')).status,401);
     assert.equal((await fetch(url.origin+reportPath+'/logs/after-failure/stdout',{headers})).status,404);
     const stdoutPath=join(logs,'stdout'),stdout=await readFile(stdoutPath);
     await writeFile(stdoutPath,'incomplete original');
     const fallback=await fetch(url.origin+reportPath,{headers});
     assert.equal(fallback.status,200);
     const unknown=await fallback.json() as any;
     assert.equal(unknown.status,'partial_or_unknown');
     assert.equal(unknown.tests,undefined);
     assert.equal(unknown.H1,null);
     assert.ok(unknown.diff.includes(path));
     assert.equal((await fetch(toolPath+'/stdout',{headers})).status,503);
     await writeFile(stdoutPath,stdout);
     const initialPath=join(operation,'initial-tree.json'),initial=await readFile(initialPath);
     try{
       await rm(initialPath);
       for(const damaged of [null,'{','{}']){
         if(damaged!==null)await writeFile(initialPath,damaged);
         const observed=await fetch(url.origin+reportPath,{headers});
         assert.equal(observed.status,200);
         const retained=await observed.json() as any;
         assert.equal(retained.status,'partial_or_unknown');assert.equal(retained.H1,null);
         assert.equal(retained.evidenceGap,'retained_additions_unverified');assert.equal(retained.retainedAdditions,undefined);
         assert.equal(retained.tests,undefined);
         assert.match(retained.diff,/^diff --git a\/src\/index\.mjs b\/src\/index\.mjs/m);
         assert.equal(retained.diff.split('\n').some((line:string)=>line.startsWith('diff --git ')&&line.endsWith(' b/'+path)),false);
       }
     }finally{await writeFile(initialPath,initial);}
   }
 }finally{await reopened.close();}
 assert.deepEqual(await readFile(sent),before);
 assert.deepEqual(await readFile(join(workspace,'.git/index')),index);
});

async function supplementPost(f:Awaited<ReturnType<typeof implementationPage>>,action:string,body:unknown){
 const r=await fetch(f.url.origin+'/api/project-secretary/'+action,{method:'POST',headers:{...f.headers,Origin:f.url.origin,'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,value:await r.json() as any};
}

async function ownerContactPlan(f:Awaited<ReturnType<typeof implementationEntry>>,target:{source:string;requestId:string;task:string;operation:string;requestSha256:string},holdQuestion=false){
 const workspace=join(f.project.root,'feedback-b-source');await cp(f.project.objects,workspace,{recursive:true});
 const questionHeld=join(f.project.root,'feedback-question-held'),questionRelease=join(f.project.root,'feedback-question-release');
 const definition=parseDevelopmentTask(Buffer.from(canonical({schemaVersion:1,kind:'tongxu-development-task',id:'independent-feedback-b',repository:f.entry.repository,title:'Independent B asks exact A',goal:'Investigate independently and obtain current original-owner feedback before dependent work',acceptance:['Full actual reply and current contract; no writing permission'],source:'Explicit F11 bounded fixture',issue:null,context:f.entry.context,workspace,base:f.entry.base,target:'main',paths:['src/normalize.mjs']}))),b=f.messages.q.tasks().observe(definition,await observeTaskWorkspace(definition));
 const model=await readFile(f.messages.codex,'utf8'),old="'明确标记的进程夹具；核对了固定 sample.js 与前序报告，未调用真实模型。回复 '+x.messageId",replacement=`(()=>{const c=JSON.parse(x.material.find(m=>m.name==='task-owner-context.json').text);if(x.messageId==='feedback-ask'){${holdQuestion?`fs.writeFileSync(${JSON.stringify(questionHeld)},'actual B input held');while(!fs.existsSync(${JSON.stringify(questionRelease)})){Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,20);}`:''}const p=x.body.match(/"planSha256":"([a-f0-9]{64})"/);return JSON.stringify({kind:'tongxu-task-contact-request',planSha256:p[1],contactId:'original-a',report:'B needs the exact current normalize contract from original A.'});}const sender=c.sender&&c.historyProjection.materials[c.sender.reply.historyRef].value.report;if(x.messageId==='feedback-answer')return 'Actual readonly A received '+JSON.parse(sender).report+' Current head '+c.ownerFeedback.effectiveHead+'; original task '+c.ownerFeedback.logicalOwner;return 'B consumed actual A reply: '+sender+'; current head '+c.ownerFeedback.effectiveHead;})()`;assert.ok(model.includes(old));const changed=model.replace(old,replacement);await writeFile(f.messages.codex,changed);
 const adoption=f.messages.q.authority().forScope(f.entry.context.scope.id,{item:b.item,target:'main'}).currentAdoption,authorization=await f.owner.adopt({kind:'delegate',adoption,roles:['coordinator'],targets:['main'],actions:['coordinate'],paths:[],resourceRefs:f.ledger?[f.ledger.profile.resources[0]!.ref]:[],expiresAt:new Date(Date.now()+3600000).toISOString()});
 const participant=(task:string,actor:string)=>({id:actor,item:task,tool:'codex' as const,role:'issue_owner' as const,parent:null,executable:f.messages.codex,executableSha256:hash(changed),disabledMcpServers:[],allowedInstructionSources:[]}),request=(task:string,name:string,actor:string,question:string)=>({schemaVersion:1 as const,kind:'tongxu-task-owner-request' as const,id:name,task,source:'Explicit F11 current owner contact',question,from:null,participant:participant(task,actor),executionKind:'fixture' as const,authorityIntent:'intent-'+name,...(f.ledger?{resourceBudget:[{ledgerId:f.ledger.profile.ledgerId,resourceRef:f.ledger.profile.resources[0]!.ref,unit:f.ledger.profile.resources[0]!.unit,quantity:1}]}:{}),billing:f.messages.plan.billing,timeoutMs:holdQuestion?60000:10000});
 const plan:TaskContactChoice={schemaVersion:2,kind:'tongxu-task-owner-choice',authorization:{coordinate:authorization.sha},initial:request(b.item,'feedback-ask','B','Investigate your fixed independent source and ask original A if current shared behavior is unknown.'),contacts:[{id:'original-a',title:'Original writing responsibility A',originalImplementation:target,request:request(target.task,'feedback-answer','A','Answer the exact B question using the original implementation and current committed source.'),followup:request(b.item,'feedback-continue','B','Consume the actual current A response and continue with exact evidence; no writing permission.')} ]};
 return {plan,b,definition,questionHeld,questionRelease};
}

async function originalOwnerContact(t:TestContext,resources=true,outcome='implemented',holdQuestion=false){
 const f=await implementationPage(t,resources),id='original-feedback-writer';
 // Explicit fixture capacities, configured before any original request/claim.
 for(const [path,sql] of [[join(f.messages.store,'queue.sqlite'),"UPDATE meta SET value='2' WHERE key='seats'"],...(f.ledger?[[join(f.ledger.root,'original-fixture.sqlite'),'UPDATE capacity SET n=4']]:[])]){const d=new DatabaseSync(path!);d.exec(sql!);d.close();}
 const held=join(f.project.root,'feedback-held'),release=join(f.project.root,'feedback-release'),writer=await readFile(f.project.config.codexExecutable,'utf8'),needle="else if(stage==='tongxu_replace_file'){";
 assert.ok(writer.includes(needle));await writeFile(f.project.config.codexExecutable,outcome==='no_change'?writer.replace("if(stage==='tongxu_read_file'){","if(stage==='tongxu_read_file'){"+`fs.writeFileSync(${JSON.stringify(held)},JSON.stringify({pid:process.pid,noChange:true}));const timer=setInterval(()=>{if(fs.existsSync(${JSON.stringify(release)})){clearInterval(timer);finish({candidateH:context.candidate.H,decision:'no_change',report:'Actual no-change protocol fixture, no tool write or new commit.'});}},20);return;`):writer.replace(needle,needle+`if(!fs.existsSync(${JSON.stringify(release)})){fs.writeFileSync(${JSON.stringify(held)},JSON.stringify({pid:process.pid,write:v}));const timer=setInterval(()=>{if(fs.existsSync(${JSON.stringify(release)})){clearInterval(timer);tool('tongxu_run_tests',{});}},20);return;}`));
 const prepared=await f.post('prepare',{requestId:id,issueNumber:74});assert.equal(prepared.status,200,JSON.stringify(prepared));const a=f.messages.q.issueImplementations().state('implementation',id);
 const target={source:'implementation',requestId:id,task:a.task,operation:a.operation,requestSha256:a.requestSha256},
   {plan,b,definition,questionHeld,questionRelease}=await ownerContactPlan(f,target,holdQuestion);
 let feedbackBody=f.body;
 const path=join(f.project.root,'implementation-catalog.json'),controls=await IssueImplementationControls.load(path,hash(await readFile(path)),f.entry.repository,async number=>({number,title:'Original adopted issue',body:feedbackBody,url:'https://github.com/fixture/reception/issues/'+number}),async()=>{});t.after(()=>controls.drain());
 const host={target:(store:string,target:typeof plan.contacts[number]['originalImplementation'])=>controls.ownerFeedbackTarget(store,target!),proof:(store:string,target:typeof plan.contacts[number]['originalImplementation'])=>controls.ownerFeedbackProof(store,target!)};
 const start=async()=>{await f.post('start',{requestId:id});for(let n=0;n<3000;n++){try{const v=JSON.parse(await readFile(held,'utf8'));process.kill(v.pid,0);return v;}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}await new Promise(r=>setTimeout(r,20));}throw new Error('original_feedback_fixture_not_held');};
 t.after(async()=>{try{if(holdQuestion)await writeFile(questionRelease,'release B on cleanup');await writeFile(release,'release original fixture on cleanup');}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}});return {...f,writerId:id,target,plan,b,definition,controls,host,start,held,questionHeld,changeContactIssue:(body:string)=>{feedbackBody=body;},releaseQuestion:()=>writeFile(questionRelease,'release actual B question'),release:()=>writeFile(release,'release original fixture'),raw:()=>Buffer.from(canonical(plan))};
}

test('original owner contact waits for actual writer H1, uses distinct governed readonly messages and returns current feedback to B',async t=>{
 const f=await originalOwnerContact(t),q=f.messages.q;await f.start();try{const before=q.tasks().current(f.b.item);
 const waiting=await runTaskContactChoice(f.messages.store,f.raw(),undefined,{originalImplementation:f.host});assert.equal(waiting.completed,false);assert.equal(waiting.newModelRequests,1);assert.match(waiting.waiting!,/owner_feedback_original_pending_or_unknown/);
 assert.equal(q.taskInbox().status(f.target.task).length,0);assert.equal(f.ledger!.state().claims.length,2);const view=await observeTaskContactChoice(f.messages.store,f.raw());assert.equal(view.complete,false);assert.equal(view.steps.at(-1).deliveryRegistered,false);
 await f.release();const implementation=await f.settled(f.writerId);assert.equal(implementation.status,'completed');const done=await runTaskContactChoice(f.messages.store,f.raw(),undefined,{originalImplementation:f.host});assert.equal(done.completed,true,done.waiting??'');assert.equal(done.newModelRequests,2);assert.equal(q.tasks().current(f.b.item).fingerprint,before.fingerprint);
 const full=await observeTaskContactChoice(f.messages.store,f.raw(),true);assert.equal(full.complete,true,full.waiting??'');assert.ok('ownerFeedback' in full&&full.ownerFeedback);assert.equal(full.ownerFeedback.current,true);assert.equal(full.ownerFeedback.source.effectiveHead,implementation.H1);assert.ok(full.steps.at(-1).report.reportText.includes(implementation.H1));
 const original=q.issueImplementations().state('implementation',f.writerId);assert.equal(original.result.H1,implementation.H1);assert.equal(f.ledger!.state().claims.length,4);assert.equal(f.ledger!.state().settlements.length,4);const trace=await readFile(f.messages.trace);
 const replay=await runTaskContactChoice(f.messages.store,f.raw(),undefined,{originalImplementation:f.host});assert.equal(replay.newModelRequests,0);assert.equal(replay.completed,true);assert.deepEqual(await readFile(f.messages.trace),trace);
 const later={...f.plan.initial,id:'feedback-later',authorityIntent:'intent-feedback-later'};q.taskInbox().enqueue(Buffer.from(canonical(later)));const prepared=await prepareTaskOwner(f.messages.store,f.b.item,later.id),context=JSON.parse(await readFile(join(dirname(prepared.plan),'context.json'),'utf8')),reports=Object.values(context.historyProjection.materials).filter((m:any)=>m.source.name==='original-implementation-report') as any[];assert.equal(context.previousExecutions.length,2);assert.equal(reports.length,1);assert.equal(reports[0].source.task,f.target.task);assert.equal(reports[0].source.operation,f.target.operation);assert.deepEqual(reports[0].value,original.result.report);assert.deepEqual(await readFile(f.messages.trace),trace);
 }finally{await f.release();}
});

async function originalOwnerPage(t:TestContext,outcome='implemented',holdQuestion=false){
 const f=await originalOwnerContact(t,true,outcome,holdQuestion);await f.app.close();
 const request=join(f.project.root,'feedback-choice.json');await writeFile(request,f.raw());
 const catalogPath=join(f.project.root,'feedback-controls.json'),current=f.messages.q.tasks().current(f.b.item),catalog={schemaVersion:1,kind:'tongxu-task-controls',contacts:[{id:'owner-feedback',title:'Ask current original owner',source:'independent-b',packet:current.packet,sourceSha256:current.fingerprint,request:{path:request,sha256:hash(await readFile(request))}}]};await writeFile(catalogPath,canonical(catalog));
 const plan=JSON.parse(await readFile(f.planPath,'utf8'));plan.sources=[{id:'independent-b',title:'Independent B',store:f.messages.store,item:f.b.item}];plan.controls={path:catalogPath,sha256:hash(await readFile(catalogPath))};assert.equal(plan.projectSecretary,undefined);await writeFile(f.planPath,canonical(plan));
 const open=async()=>{const app=await startWorkbench(f.planPath,undefined,{githubReader:f.github}),close=app.close;let closed=false;app.close=async()=>{if(!closed){closed=true;await close();}};t.after(()=>app.close());const url=new URL(app.url),headers={Authorization:'Bearer '+url.hash.slice(1),'X-Tongxu-Account':'7','X-Tongxu-Project':'1'},get=async(path='/api/state')=>{const r=await fetch(url.origin+path,{headers});return {status:r.status,value:await r.json() as any};},post=async(path:string,body:unknown={})=>{const r=await fetch(url.origin+path,{method:'POST',headers:{...headers,Origin:url.origin,'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,value:await r.json() as any};};await get('/api/github/projects');return {app,url,get,post};};
 const app=await open(),wait=async(predicate:(v:any)=>boolean,read=app.get)=>{const until=Date.now()+50000;while(Date.now()<until){const v=await read();assert.equal(v.status,200,JSON.stringify(v));if(predicate(v.value))return v.value;await new Promise(r=>setTimeout(r,20));}throw new Error('original_feedback_page_timeout');};
 const start=async()=>{assert.equal((await app.post('/api/implementation/implementation/start',{requestId:f.writerId})).status,202);for(let n=0;n<1500;n++){try{return JSON.parse(await readFile(f.held,'utf8'));}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}await new Promise(r=>setTimeout(r,20));}throw new Error('original_feedback_writer_timeout');};
 const startExternal=async()=>{await f.controls.begin('implementation',f.writerId);for(let n=0;n<1500;n++){try{return JSON.parse(await readFile(f.held,'utf8'));}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}await new Promise(r=>setTimeout(r,20));}throw new Error('original_feedback_writer_timeout');};
 return {...f,page:app,open,wait,start,startExternal};
}

test('normal owner feedback page automatically returns actual H1 answer to B without secretary or extra dispatch',async t=>{
 const f=await originalOwnerPage(t);await f.start();try{
 const before=await f.page.get();assert.equal(before.status,200,JSON.stringify(before));assert.equal(before.value.taskControls.length,1);assert.equal(before.value.tasks.length,2);assert.equal(before.value.secretaries,undefined);
 assert.equal((await f.page.post('/api/task-control/owner-feedback/start')).status,202);
 const waiting=await f.wait(v=>v.taskControls[0].contactChoice?.ownerFeedback&&!v.taskControls[0].controllerActive);assert.equal(waiting.taskControls[0].phase,'waiting');assert.equal(waiting.taskControls[0].currentMaterial,true);assert.equal(f.messages.q.taskInbox().status(f.target.task).length,0);assert.equal(f.ledger!.state().claims.length,2);
 await f.release();const done=await f.wait(v=>v.taskControls[0].contactChoice?.complete&&!v.taskControls[0].controllerActive);assert.equal(done.taskControls[0].phase,'returned');const h1=done.issueImplementations[0].requests[0].H1;assert.ok(h1);const report=await f.page.get('/api/task-control-report/owner-feedback');assert.equal(report.status,200,JSON.stringify(report));assert.equal(report.value.complete,true);assert.match(report.value.steps.at(-1).report.reportText,/B consumed actual A reply/);assert.ok(report.value.steps.at(-1).report.reportText.includes(h1));assert.equal(report.value.ownerFeedback.source.newReadonlyContext,true);assert.equal(report.value.ownerFeedback.source.nativeSessionResumed,false);assert.equal(f.ledger!.state().claims.length,4);assert.equal(f.ledger!.state().settlements.length,4);
 const trace=await readFile(f.messages.trace);assert.equal((await f.page.post('/api/task-control/owner-feedback/start')).status,202);await f.wait(v=>!v.taskControls[0].controllerActive);assert.deepEqual(await readFile(f.messages.trace),trace);
 }finally{await f.release();}
});

test('original owner feedback waiting cancellation is durable and never dispatches A after writer success or cold replay',async t=>{
 const f=await originalOwnerPage(t);await f.start();try{
 assert.equal((await f.page.post('/api/task-control/owner-feedback/start')).status,202);await f.wait(v=>v.taskControls[0].contactChoice?.ownerFeedback&&!v.taskControls[0].controllerActive);
 const cancelled=await f.page.post('/api/task-control/owner-feedback/cancel');assert.equal(cancelled.status,200,JSON.stringify(cancelled));assert.equal(cancelled.value.result.cancelled,true);assert.equal(f.messages.q.taskInbox().status(f.target.task).length,0);
 await f.release();await f.wait(v=>v.issueImplementations[0].requests[0].phase==='returned'&&!v.issueImplementations[0].requests[0].controllerActive);assert.equal(f.ledger!.state().claims.length,2);const trace=await readFile(f.messages.trace);await f.page.app.close();const cold=await f.open();const view=await cold.get();assert.equal(view.status,200);assert.equal(view.value.taskControls[0].phase,'cancelled');assert.equal((await cold.post('/api/task-control/owner-feedback/start')).status,202);await f.wait(v=>!v.taskControls[0].controllerActive,cold.get);assert.deepEqual(await readFile(f.messages.trace),trace);assert.equal(f.ledger!.state().claims.length,2);
 }finally{await f.release();}
});

test('original owner feedback cold read starts no input and explicit continue returns the same captured B question',async t=>{
 const f=await originalOwnerPage(t);await f.startExternal();try{
 await f.page.post('/api/task-control/owner-feedback/start');await f.wait(v=>v.taskControls[0].contactChoice?.ownerFeedback&&!v.taskControls[0].controllerActive);
 await f.page.app.close();await f.release();for(let n=0;n<1000;n++){if(f.messages.q.issueImplementations().state('implementation',f.writerId).result)break;await new Promise(r=>setTimeout(r,20));}assert.equal(f.messages.q.issueImplementations().state('implementation',f.writerId).result.status,'completed');const trace=await readFile(f.messages.trace),cold=await f.open();for(let n=0;n<2;n++){const view=await cold.get();assert.equal(view.status,200);assert.equal(view.value.taskControls[0].phase,'waiting');assert.equal(view.value.taskControls[0].currentMaterial,true);}assert.deepEqual(await readFile(f.messages.trace),trace);assert.equal(f.ledger!.state().claims.length,2);
 const begun=await cold.post('/api/task-control/owner-feedback/start');assert.equal(begun.status,202,JSON.stringify(begun));const done=await f.wait(v=>v.taskControls[0].phase==='returned'&&!v.taskControls[0].controllerActive,cold.get);assert.equal(done.taskControls[0].contactChoice.steps.length,3);assert.equal(f.ledger!.state().claims.length,4);assert.equal(f.ledger!.state().settlements.length,4);
 }finally{await f.release();}
});

// Wait on the actual original implementation/ledger, including when the page
// fixture has already closed its first HTTP server.
async function finishOriginalOwner(f:Awaited<ReturnType<typeof originalOwnerContact>>){
 const waiting=await runTaskContactChoice(f.messages.store,f.raw(),undefined,{originalImplementation:f.host});assert.equal(waiting.newModelRequests,1,JSON.stringify(waiting));assert.equal(waiting.waiting,'owner_feedback_original_pending_or_unknown');await f.release();
 for(let n=0;n<1500;n++){const s=f.messages.q.issueImplementations().state('implementation',f.writerId);if(s.result&&(s.plan.resourceRequests??[]).every((id:string)=>f.messages.q.resources().settledOutcome(id)))break;await new Promise(r=>setTimeout(r,20));}
 const s=f.messages.q.issueImplementations().state('implementation',f.writerId);assert.equal(s.result.status,'completed');assert.notEqual(s.result.H1,s.result.H0);assert.equal(s.result.completeCapture,true);return s;
}
for(const changed of [false,true])test(`original owner feedback bound billing wait cold HTTP ${changed?'rejects changed Issue':'retains unchanged source'}`,async t=>{
 const f=await originalOwnerPage(t);await f.startExternal();try{
 await finishOriginalOwner(f);const stale={...f.messages.plan.billing,observedAt:new Date(Date.now()-3600000).toISOString()},paused=await runTaskContactChoice(f.messages.store,f.raw(),stale,{originalImplementation:f.host});assert.equal(paused.newModelRequests,0);assert.equal(paused.completed,false);
 const before=await observeTaskContactChoice(f.messages.store,f.raw(),true);assert.ok('ownerFeedback' in before&&before.ownerFeedback&&before.ownerFeedback.bound);assert.equal(before.steps[1].complete,false);const binding=f.messages.q.taskInbox().ownerContact(f.b.item,before.ownerFeedback.key),calls=await readFile(f.messages.trace),claims=f.ledger!.state().claims.length;
 await f.page.app.close();if(changed)f.changeIssue(f.body+' changed after original owner binding');const cold=await f.open();await cold.get();assert.deepEqual(await readFile(f.messages.trace),calls);assert.equal((await cold.post('/api/task-control/owner-feedback/start')).status,202);
 const done=await f.wait(v=>!v.taskControls[0].controllerActive&&v.taskControls[0].lastControllerReturn?.stage==='execution',cold.get),c=done.taskControls[0];assert.equal(c.lastControllerReturn.newModelRequests,changed?0:2);assert.equal(c.lastControllerReturn.reason,changed?'owner_feedback_adopted_requirement_changed':null);assert.equal(f.ledger!.state().claims.length,claims+(changed?0:2));assert.equal(f.ledger!.state().settlements.length,claims+(changed?0:2));assert.deepEqual(f.messages.q.taskInbox().ownerContact(f.b.item,before.ownerFeedback.key),binding);
 if(changed){assert.deepEqual(await readFile(f.messages.trace),calls);assert.notEqual(c.contactChoice.steps.at(-1).phase,'returned');assert.equal((await cold.post('/api/task-control/owner-feedback/start')).status,202);await f.wait(v=>!v.taskControls[0].controllerActive&&v.taskControls[0].lastControllerReturn?.newModelRequests===0,cold.get);assert.deepEqual(await readFile(f.messages.trace),calls);assert.equal(f.ledger!.state().claims.length,claims);}else{assert.equal(c.contactChoice.complete,true);assert.match((await cold.get('/api/task-control-report/owner-feedback')).value.steps.at(-1).report.reportText,/B consumed actual A reply/);}
 }finally{await f.release();}
});
for(const segment of ['A','B'])for(const changed of [false,true])test(`original owner feedback shared consumers require current proof for queued ${segment} with ${changed?'changed':'unchanged'} Issue`,async t=>{
 const f=await originalOwnerPage(t);await f.startExternal();try{
 await finishOriginalOwner(f);const currentBilling={...f.messages.plan.billing};let steps=0;
 // Let billing genuinely expire before this segment, after the preceding
 // segment has completed. No message/inbox/claim is rewritten to pause it.
 if(segment==='A')currentBilling.observedAt=new Date(Date.now()-3600000).toISOString();
 const paused=await runTaskContactChoice(f.messages.store,f.raw(),currentBilling,{originalImplementation:f.host,beforeStep:()=>{if(segment==='B'&&++steps===7)currentBilling.observedAt=new Date(Date.now()-3600000).toISOString();}});
 assert.equal(paused.completed,false);assert.equal(paused.newModelRequests,segment==='A'?0:1);
 const before=await observeTaskContactChoice(f.messages.store,f.raw(),true),index=segment==='A'?1:2,selected=before.steps[index].run,task=segment==='A'?f.target.task:f.b.item,id=segment==='A'?'feedback-answer':'feedback-continue';
 assert.ok(selected);assert.ok('ownerFeedback' in before&&before.ownerFeedback);const binding=f.messages.q.taskInbox().ownerContact(f.b.item,before.ownerFeedback.key),trace=await readFile(f.messages.trace),ledger=f.ledger!.state(),proof=await f.host.proof(f.messages.store,f.target);
 if(changed){const body=f.body+' changed after '+segment+' was enqueued';f.changeIssue(body);f.changeContactIssue(body);await assert.rejects(f.host.proof(f.messages.store,f.target),/owner_feedback_adopted_requirement_changed/);}
 const p=await prepareTaskOwner(f.messages.store,task,id);assert.equal(p.run,selected);
 const taskArgs=[resolve('dist/src/task-cli.js'),'work','--store',f.messages.store,'--task',task,'--limit','1'];
 for(let repeat=0;repeat<2;repeat++){
  const worker=JSON.parse((await exec(process.execPath,taskArgs)).stdout);assert.equal(worker.newModelRequests,0);assert.equal(worker.runs[0].run,selected);assert.equal(worker.runs[0].dispatchBlockedReason,'owner_contact_current_source_checker_required');
  const message=JSON.parse((await exec(process.execPath,[resolve('dist/src/message-cli.js'),'run','--store',f.messages.store,'--plan',p.plan])).stdout);assert.equal(message.newModelRequests,0);assert.equal(message.dispatchBlockedReason,'owner_contact_current_source_checker_required');
 }
 const noOp=await runMessages(f.messages.store,p.plan,false,p.run,undefined,undefined,async()=>{});assert.equal(noOp.newModelRequests,0);assert.ok('dispatchBlockedReason' in noOp);assert.equal(noOp.dispatchBlockedReason,'owner_contact_current_source_checker_required');
 const forged=await runMessages(f.messages.store,p.plan,false,p.run,undefined,undefined,async()=>({...proof,target:{...proof.target,requestId:'unrelated-original'}}));assert.equal(forged.newModelRequests,0);assert.ok('dispatchBlockedReason' in forged);assert.equal(forged.dispatchBlockedReason,'owner_feedback_actual_source_proof_required');
 assert.deepEqual(await readFile(f.messages.trace),trace);assert.deepEqual(f.ledger!.state().claims,ledger.claims);assert.deepEqual(f.ledger!.state().settlements,ledger.settlements);assert.deepEqual(f.messages.q.taskInbox().ownerContact(f.b.item,before.ownerFeedback.key),binding);
 const cold=await f.open();await cold.get();assert.deepEqual(await readFile(f.messages.trace),trace);
 if(changed){const blocked=await runTaskContactChoice(f.messages.store,f.raw(),undefined,{originalImplementation:f.host});assert.equal(blocked.newModelRequests,0);assert.equal(blocked.waiting,'owner_feedback_adopted_requirement_changed');}
 else{
  // The generic worker can contend for this same run, but has no source
  // capability. It cannot acquire resources/input even if it wins the lock.
  const racing=await Promise.all([runTaskContactChoice(f.messages.store,f.raw(),undefined,{originalImplementation:f.host}),exec(process.execPath,taskArgs).catch(e=>{assert.match(e.stderr,/message_controller_active/);return null;})]);
  const done=await runTaskContactChoice(f.messages.store,f.raw(),undefined,{originalImplementation:f.host});assert.equal(done.completed,true,done.waiting??'');assert.equal(racing[0].newModelRequests+done.newModelRequests,segment==='A'?2:1);
  assert.equal(f.ledger!.state().claims.length-ledger.claims.length,segment==='A'?2:1);assert.equal(f.ledger!.state().settlements.length-ledger.settlements.length,segment==='A'?2:1);
  const view=await observeTaskContactChoice(f.messages.store,f.raw(),true);assert.equal(view.complete,true);assert.match(view.steps[2].report.reportText,/B consumed actual A reply/);
  const completedTrace=await readFile(f.messages.trace),replay=JSON.parse((await exec(process.execPath,taskArgs)).stdout);assert.equal(replay.newModelRequests,0);assert.deepEqual(await readFile(f.messages.trace),completedTrace);
 }
 if(segment==='B'){
  const answer=await prepareTaskOwner(f.messages.store,f.target.task,'feedback-answer'),replay=await runMessages(f.messages.store,answer.plan,false,answer.run);assert.equal(replay.completed,true);assert.equal(replay.resourcesSettled,true);assert.equal(replay.newModelRequests,0);
 }
 }finally{await f.release();}
});
for(const boundary of ['before-claim','before-send'])test('original owner feedback rechecks Issue '+boundary+' without losing existing claims',async t=>{
 const f=await originalOwnerPage(t);await f.startExternal();try{
 await finishOriginalOwner(f);let proofs=0;const host={...f.host,proof:async(store:string,target:typeof f.target)=>{if(++proofs===(boundary==='before-claim'?3:4))f.changeContactIssue(f.body+' changed at '+boundary);return f.host.proof(store,target);}};
 const blocked=await runTaskContactChoice(f.messages.store,f.raw(),undefined,{originalImplementation:host});assert.equal(proofs,boundary==='before-claim'?3:4);assert.equal(blocked.waiting,'owner_feedback_adopted_requirement_changed');assert.equal(blocked.newModelRequests,0);assert.equal((await f.messages.calls()).filter(x=>x.kind==='input').length,1);assert.equal(f.ledger!.state().claims.length,boundary==='before-claim'?2:3);assert.equal(f.ledger!.state().settlements.length,2);
 if(boundary==='before-send'){const view=await observeTaskContactChoice(f.messages.store,f.raw(),true),run=view.steps[1].run!,state=f.messages.q.messages().status(run);assert.equal(state.messages[0]!.sent,null);assert.equal(state.runtimes[0]!.ended.proof.knownUnstarted,true);assert.equal((await cancelTaskChoiceOwnerContact(f.messages.store,f.raw(),'cancel exact proven unstarted owner input after source changed'))!.cancelled,true);assert.equal(f.ledger!.state().claims.length,3);assert.equal(f.ledger!.state().settlements.length,3);}
 if(boundary==='before-claim'){
  const q=f.messages.q,view=await observeTaskContactChoice(f.messages.store,f.raw(),true);assert.ok('ownerFeedback' in view&&view.ownerFeedback);
  const run=view.steps[1].run!,binding=q.messageResources().state(run),id=binding.resourceRequests[0],original=q.resources().status(id),trace=await readFile(f.messages.trace),ledger=f.ledger!.state(),implementation=q.issueImplementations().state('implementation',f.writerId).result;
  assert.equal(original.state,'prepared_not_sent');assert.equal(original.claimAttempts,0);assert.equal(original.claim,null);assert.equal(original.outcome,null);
  for(let n=0;n<2;n++){const cancelled=await f.page.post('/api/task-control/owner-feedback/cancel');assert.equal(cancelled.status,200,JSON.stringify(cancelled));assert.equal(cancelled.value.result.cancelled,true);}
  await f.page.app.close();const cold=await f.open();assert.equal((await cold.post('/api/task-control/owner-feedback/cancel')).value.result.cancelled,true);
  assert.equal(q.taskInbox().ownerContact(f.b.item,view.ownerFeedback.key)!.cancelled,true);assert.equal(q.taskInbox().status(f.target.task).find(x=>x.id==='feedback-answer')!.phase,'cancelled');assert.equal(q.taskInbox().messageClosedUnstarted(run),true);
  assert.equal(q.messageResources().state(run).phase,'cancelled_unstarted');assert.equal(q.messageResources().state(run).operationStatus,'complete');assert.equal(q.messageResources().settled(run),true);assert.deepEqual(q.resources().status(id),original);assert.equal(q.resources().settledOutcome(id),false);
  assert.equal((await cold.post('/api/task-control/owner-feedback/start')).status,202);await f.wait(v=>!v.taskControls[0].controllerActive,cold.get);
  assert.deepEqual(await readFile(f.messages.trace),trace);assert.deepEqual(f.ledger!.state(),ledger);assert.deepEqual(q.issueImplementations().state('implementation',f.writerId).result,implementation);
  const next={...f.plan.contacts[0]!.request,id:'after-cancelled-feedback',authorityIntent:'intent-after-cancelled-feedback'};q.taskInbox().enqueue(Buffer.from(canonical(next)));const prepared=await prepareTaskOwner(f.messages.store,f.target.task,next.id);assert.ok(prepared.run);assert.notEqual(prepared.run,run);assert.deepEqual(await readFile(f.messages.trace),trace);
 }
 }finally{await f.release();}
});
test('original owner feedback replays sent A after Issue change and never repeats its input',async t=>{
 const f=await originalOwnerContact(t);await f.start();try{
 await finishOriginalOwner(f);let calls=0;const paused=await runTaskContactChoice(f.messages.store,f.raw(),undefined,{originalImplementation:f.host,beforeStep:()=>{if(++calls===7)throw Error('fixture_pause_before_b_return');}});assert.equal(paused.newModelRequests,1);const before=await observeTaskContactChoice(f.messages.store,f.raw(),true),trace=await readFile(f.messages.trace),run=before.steps[1].run;assert.equal(before.steps[1].report.completeCapture,true);assert.equal(f.ledger!.state().claims.length,3);
 f.changeContactIssue(f.body+' changed after actual A send');for(let n=0;n<2;n++){const replay=await runTaskContactChoice(f.messages.store,f.raw(),undefined,{originalImplementation:f.host});assert.equal(replay.waiting,'owner_feedback_adopted_requirement_changed');assert.equal(replay.newModelRequests,0);assert.equal(replay.steps[1]!.completed,true);assert.equal(replay.steps[1]!.resourcesSettled,true);assert.equal(replay.steps[1]!.run,run);}
 const after=await observeTaskContactChoice(f.messages.store,f.raw(),true);assert.deepEqual(after.steps[1].report,before.steps[1].report);assert.equal(after.steps[2].phase,'not_registered');assert.deepEqual(await readFile(f.messages.trace),trace);assert.equal(f.ledger!.state().claims.length,3);assert.equal(f.ledger!.state().settlements.length,3);
 }finally{await f.release();}
});

test('original owner feedback rejects changed raw tree, cached index, writer lease and native capture without additional input',async t=>{
 const f=await originalOwnerContact(t);await f.start();try{
 await runTaskContactChoice(f.messages.store,f.raw(),undefined,{originalImplementation:f.host});await f.release();await f.settled(f.writerId);const s=f.messages.q.issueImplementations().state('implementation',f.writerId),workspace=s.plan.workspace,path=join(workspace,'src/normalize.mjs'),bytes=await readFile(path),trace=await readFile(f.messages.trace);await f.host.proof(f.messages.store,f.target);
 const blocked=async()=>{const result=await runTaskContactChoice(f.messages.store,f.raw(),undefined,{originalImplementation:f.host});assert.equal(result.completed,false);assert.equal(result.newModelRequests,0);assert.deepEqual(await readFile(f.messages.trace),trace);assert.equal(f.messages.q.taskInbox().status(f.target.task).length,0);};
 await writeFile(path,Buffer.concat([bytes,Buffer.from('// changed outside original result\n')]));await blocked();await git(workspace,['add','src/normalize.mjs']);await writeFile(path,bytes);await blocked();await git(workspace,['reset','--','src/normalize.mjs']);
 const lease=join(workspace,'.git','tongxu-writer.json');await writeFile(lease,'{"fixture":"unknown writer"}');await blocked();await rm(lease);
 const capture=join(s.plan.operationRoot,'implementer','stderr.txt'),old=await readFile(capture);await writeFile(capture,Buffer.concat([old,Buffer.from('changed original capture')]));await blocked();await writeFile(capture,old);
 const proof=await f.host.proof(f.messages.store,f.target);assert.equal(proof.H,s.result.H1);const done=await runTaskContactChoice(f.messages.store,f.raw(),undefined,{originalImplementation:f.host});assert.equal(done.completed,true,done.waiting??'');assert.equal(done.newModelRequests,2);
 }finally{await f.release();}
});

test('normal original owner feedback accepts proven no-change H0 without inventing a commit',async t=>{
 const f=await originalOwnerPage(t,'no_change');await f.start();try{
 await f.page.post('/api/task-control/owner-feedback/start');await f.wait(v=>v.taskControls[0].contactChoice?.ownerFeedback&&!v.taskControls[0].controllerActive);await f.release();const done=await f.wait(v=>v.taskControls[0].phase==='returned'&&!v.taskControls[0].controllerActive),original=done.issueImplementations[0].requests[0];assert.equal(original.status,'no_change');assert.equal(original.H1,null);const report=(await f.page.get('/api/task-control-report/owner-feedback')).value;assert.equal(report.ownerFeedback.source.effectiveHead,original.H0);assert.equal(report.ownerFeedback.source.H1,null);assert.ok(report.steps.at(-1).report.reportText.includes(original.H0));const database=new DatabaseSync(join(f.messages.store,'queue.sqlite'));try{const before=database.prepare('SELECT result FROM operations WHERE id=?').get(f.target.operation) as any;assert.equal(JSON.parse(before.result).implementation.resultSha256,hash(canonical(f.messages.q.issueImplementations().state('implementation',f.writerId).result)));assert.throws(()=>database.prepare("UPDATE operations SET result='{}',status='complete' WHERE id=?").run(f.target.operation),/original_issue_implementation_consumer_required/);assert.equal((database.prepare('SELECT result FROM operations WHERE id=?').get(f.target.operation) as any).result,before.result);}finally{database.close();}assert.equal(f.ledger!.state().claims.length,4);assert.equal(f.ledger!.state().settlements.length,4);
 }finally{await f.release();}
});

for(const state of ['stopped','issue-changed'])test('original owner feedback '+state+' after H1 cannot submit a readonly owner answer',async t=>{
 const f=await originalOwnerContact(t);await f.start();try{
 await runTaskContactChoice(f.messages.store,f.raw(),undefined,{originalImplementation:f.host});await f.release();await f.settled(f.writerId);const trace=await readFile(f.messages.trace);
 let host=f.host;if(state==='stopped')f.messages.q.control(f.entry.context.scope.id,'investment','stopped','explicit fixture stop before owner answer');else{const path=join(f.project.root,'implementation-catalog.json'),controls=await IssueImplementationControls.load(path,hash(await readFile(path)),f.entry.repository,async number=>({number,title:'Changed Issue',body:f.body+' changed original requirement',url:'https://github.com/fixture/reception/issues/'+number}),async()=>{});t.after(()=>controls.drain());host={target:(store,target)=>controls.ownerFeedbackTarget(store,target!),proof:(store,target)=>controls.ownerFeedbackProof(store,target!)};}
 const blocked=await runTaskContactChoice(f.messages.store,f.raw(),undefined,{originalImplementation:host});assert.equal(blocked.completed,false);assert.equal(blocked.newModelRequests,0);assert.match(blocked.waiting!,state==='stopped'?/stopped/:/requirement_changed/);assert.deepEqual(await readFile(f.messages.trace),trace);assert.equal(f.ledger!.state().claims.length,2);assert.equal(f.ledger!.state().settlements.length,2);
 }finally{await f.release();}
});

test('original owner completion while B is still answering waits once and cannot lose or duplicate the original contact',async t=>{
 const f=await originalOwnerPage(t,'implemented',true);await f.start();try{
 await f.page.post('/api/task-control/owner-feedback/start');for(let n=0;n<500;n++){if(await exists(f.questionHeld))break;await new Promise(r=>setTimeout(r,20));}assert.equal(await exists(f.questionHeld),true);await f.release();const during=await f.wait(v=>v.issueImplementations[0].requests[0].phase==='returned');assert.equal(during.taskControls[0].controllerActive,true);assert.equal(f.messages.q.taskInbox().status(f.target.task).length,0);await f.releaseQuestion();const done=await f.wait(v=>v.taskControls[0].phase==='returned'&&!v.taskControls[0].controllerActive&&!v.issueImplementations[0].requests[0].controllerActive);assert.equal(done.taskControls[0].contactChoice.steps.length,3);assert.equal(f.ledger!.state().claims.length,4);assert.equal(f.ledger!.state().settlements.length,4);assert.equal(f.messages.q.taskInbox().status(f.target.task).length,1);
 }finally{await f.releaseQuestion();await f.release();}
});

for(const cut of ['before-a','before-b-return'])test('original owner feedback cancellation '+cut+' retains earlier captures and cancels only the next unsent segment',async t=>{
 const f=await originalOwnerContact(t);await f.start();try{
 await runTaskContactChoice(f.messages.store,f.raw(),undefined,{originalImplementation:f.host});await f.release();await f.settled(f.writerId);let count=0;const stopped=await runTaskContactChoice(f.messages.store,f.raw(),undefined,{originalImplementation:f.host,beforeStep:()=>{if(++count===(cut==='before-a'?4:7))throw new Error('explicit_fixture_pause_before_next_input');}});assert.equal(stopped.completed,false);assert.equal(stopped.waiting,'explicit_fixture_pause_before_next_input');assert.equal(stopped.newModelRequests,cut==='before-a'?0:1);const claims=f.ledger!.state().claims.length,trace=await readFile(f.messages.trace);
 const cancellation=await cancelTaskChoiceOwnerContact(f.messages.store,f.raw(),'explicit fixture cancel original next unsent');assert.ok(cancellation);assert.equal(cancellation.cancelled,true);const replay=await runTaskContactChoice(f.messages.store,f.raw(),undefined,{originalImplementation:f.host});assert.equal(replay.completed,false);assert.equal(replay.waiting,'owner_contact_cancelled');assert.equal(replay.newModelRequests,0);assert.deepEqual(await readFile(f.messages.trace),trace);assert.equal(f.ledger!.state().claims.length,claims);assert.equal(f.ledger!.state().settlements.length,claims);const view=await observeTaskContactChoice(f.messages.store,f.raw(),true);assert.equal(view.steps[0].report.completeCapture,true);assert.ok('ownerFeedback' in view&&view.ownerFeedback?.cancelled);
 }finally{await f.release();}
});

test('dynamic original implementation recipients require the exact owner mode before any model dispatch',async t=>{
 const f=await originalOwnerContact(t),raw=f.raw(),current=f.messages.q.tasks().current(f.b.item),path=join(f.project.root,'recipient-mode-request.json'),catalogPath=join(f.project.root,'recipient-mode-catalog.json'),sources=[{id:'independent-b',store:f.messages.store,item:f.b.item}],recipientSources=[...sources,{id:'managed-a',store:f.messages.store,item:f.target.task}];
 const check=async(plan:TaskContactChoice)=>{await writeFile(path,canonical(plan));await writeFile(catalogPath,canonical({schemaVersion:1,kind:'tongxu-task-controls',contacts:[{id:'bounded-contact',title:'Exact dynamic target',source:sources[0]!.id,packet:current.packet,sourceSha256:current.fingerprint,request:{path,sha256:hash(await readFile(path))}}]}));return TaskControls.load(catalogPath,hash(await readFile(catalogPath)),sources,new Set(recipientSources.map(s=>s.id)),{recipientSources,originalImplementation:f.host});};
 const legacy=JSON.parse(raw.toString());legacy.schemaVersion=1;delete legacy.authorization;delete legacy.contacts[0].originalImplementation;await assert.rejects(check(legacy),/task_choice_recipient_not_selected/);assert.equal((await f.messages.calls()).filter((x:any)=>x.kind==='input').length,0);const exact=await check(f.plan);t.after(()=>exact.drain());assert.equal(exact.manifest().contacts.length,1);assert.equal((await f.messages.calls()).filter((x:any)=>x.kind==='input').length,0);
});

async function secretaryWorkPage(t:TestContext,mode='coordinate',beforeIssue?:()=>Promise<void>,outcome?:'no_change'|'needs_owner'|'incomplete'){
 const decorate:((original:GitHubReaderFactory)=>GitHubReaderFactory)|undefined=beforeIssue?original=>async signal=>{const reader=await original(signal);return {query:async(op,variables,querySignal)=>{if(op==='issue')await beforeIssue();return reader.query(op,variables,querySignal);}};}:undefined;
 const f=await implementationPage(t,true,'normal',true,decorate),path=f.project.config.codexExecutable;let script=await readFile(path,'utf8');
 const reply="const v=JSON.parse(m.result.contentItems[0].text);if(stage==='tongxu_read_file'){",replacement="const v=JSON.parse(m.result.contentItems[0].text);if(stage==='tongxu_coordinate_selected_work'||stage==='tongxu_project_info'){finish({candidateH:context.candidate.H,report:'Explicit secretary fixture read the actual coordination observation, not an implementation completion claim.',observationIds:[v.observationId]});return;}if(stage==='tongxu_read_file'){";assert.ok(script.includes(reply));script=script.replace(reply,replacement);
 const turn="if(m.method==='turn/start'){",special=`if(m.method==='turn/start'&&m.params.outputSchema.properties.observationIds){current='secretary-turn-'+(++turn);context=JSON.parse(m.params.input[0].text);log({kind:'model-input',role:'secretary',schema:m.params.outputSchema,context});emit({id:m.id,result:{turn:{id:current}}});emit({method:'turn/started',params:{threadId:thread.id,turn:{id:current,status:'inProgress',items:[],rootTurnId:current}}});if(${JSON.stringify(mode)}==='no-coordinate'){finish({candidateH:context.candidate.H,report:'Explicit fixture saved work intent; coordinator not called yet.',observationIds:[context.initialObservation.observationId]});return;}tool(context.workTarget||${JSON.stringify(mode)}==='malicious-query'?'tongxu_coordinate_selected_work':'tongxu_project_info',${JSON.stringify(mode)}==='extra-arguments'?{source:'not-selected'}:{});return;}`;assert.ok(script.includes(turn));script=script.replace(turn,special+turn);
 script=script.replace("if(m.method==='thread/start'){", "if(m.method==='thread/start'){log({kind:'registered-project-tools',tools:m.params.dynamicTools.map(t=>t.name),instructions:m.params.developerInstructions});");
 if(outcome){script=script.replace("if(stage==='tongxu_read_file'){", "if(stage==='tongxu_read_file'){finish({candidateH:context.candidate.H,decision:"+JSON.stringify(outcome==='needs_owner'?'needs_owner':'no_change')+",report:'Explicit implementation outcome fixture; complete origin received, no new write.'});return;");if(outcome==='incomplete')script=script.replace("phase:'final_answer'", "phase:context?.kind==='project_secretary_question'?'final_answer':'commentary'");}await writeFile(path,script);
 const wait=async(conversation:string,predicate:(v:any)=>boolean)=>{const deadline=Date.now()+45000;while(Date.now()<deadline){const state=await f.get('/api/project-secretary/conversations/'+conversation);assert.equal(state.status,200,JSON.stringify(state));if(predicate(state.value))return state.value;await new Promise(r=>setTimeout(r,25));}throw new Error('secretary_work_fixture_timeout');};
 const workBody=(text='Implement exactly the selected approved Issue and preserve this entire original message: 完整原话。')=>({conversationId:randomUUID(),requestId:randomUUID(),parent:null,question:text,workTarget:{source:'implementation',issueNumber:74}}),trace=async()=>((await readFile(f.project.trace,'utf8')).trim().split('\n').filter(Boolean).map(s=>JSON.parse(s)));
 return {...f,wait,workBody,trace};
}

test('busy secretary saves a selected approved work and cold continuation consumes it once',async t=>{
 const f=await secretaryWorkPage(t),first=f.workBody('Original secretary round'),second={...f.workBody('Persist the selected work intact while busy'),
   conversationId:first.conversationId,parent:first.requestId},withdraw={...f.workBody('Withdraw this queued approved work before sending'),
   conversationId:first.conversationId,parent:second.requestId};
 const turn=BoundedCodexSession.prototype.turn;
 let atTurn!:()=>void,release!:()=>void;
 const entered=new Promise<void>(resolve=>atTurn=resolve),hold=new Promise<void>(resolve=>release=resolve);
 const pause=t.mock.method(BoundedCodexSession.prototype,'turn',async function(this:BoundedCodexSession,...args:Parameters<typeof turn>){
   if(JSON.parse(args[0]).question===first.question){atTurn();await hold;throw new Error('fixture_original_secretary_interrupted');}
   return turn.apply(this,args);
 });
 try{
   assert.equal((await supplementPost(f,'ask',first)).status,202);
   let timeout:ReturnType<typeof setTimeout>|undefined;
   try{await Promise.race([entered,new Promise((_,reject)=>timeout=setTimeout(()=>reject(new Error('fixture_secretary_not_busy')),8000))]);}
   finally{clearTimeout(timeout);}
   const saved=await supplementPost(f,'ask',second);
   assert.equal(saved.status,202,JSON.stringify(saved.value));assert.equal(saved.value.status,'queued');
   assert.equal((await supplementPost(f,'ask',second)).value.duplicate,true);
   assert.equal((await supplementPost(f,'continue-work',{requestId:second.requestId})).value.error,'project_work_secretary_input_pending');
   assert.equal((await supplementPost(f,'ask',withdraw)).value.status,'queued');
   assert.equal((await supplementPost(f,'cancel-work',{requestId:withdraw.requestId})).status,200);
   const db=new DatabaseSync(join(f.project.root,'project-chats','conversations.sqlite'),{readOnly:true});
   try{assert.deepEqual({...db.prepare('SELECT m.phase, w.target FROM messages m JOIN task_work_requests w ON m.id=w.id WHERE m.id=?').get(second.requestId)},
     {phase:'queued',target:canonical(second.workTarget)});}
   finally{db.close();}
   const close=f.app.close();release();await close;
 }finally{release();pause.mock.restore();}
 const app=await startWorkbench(f.planPath,undefined,{githubReader:f.github});t.after(()=>app.close());
 const url=new URL(app.url),headers={...f.headers,Authorization:'Bearer '+url.hash.slice(1)};
 const get=async(path:string)=>{const r=await fetch(url.origin+path,{headers});return await r.json() as any;};
 const post=async(name:string,body:unknown)=>{
   const r=await fetch(url.origin+'/api/project-secretary/'+name,{method:'POST',headers:{...headers,Origin:url.origin,'Content-Type':'application/json'},body:canonical(body)});
   return {status:r.status,value:await r.json() as any};
 };
 const path='/api/project-secretary/conversations/'+second.conversationId;
 await get('/api/github/projects');const before=await get(path);
 assert.equal(before.messages[1].status,'queued');assert.equal(before.workRequests[1].id,second.requestId);
 assert.equal(before.messages[2].problem,'project_chat_queued_cancelled');
 assert.deepEqual(before.workRequests[1].target,second.workTarget);
 assert.equal((await f.trace()).filter(row=>row.role==='secretary'&&row.context.question===second.question).length,0);
 await Promise.all([post('continue-question',{requestId:second.requestId}),post('continue-question',{requestId:second.requestId})]);
 let finished:any;
 for(let i=0;i<300;i++){
   finished=await get(path);
   if(finished.messages[1]?.status==='completed'&&finished.workRequests[1]?.original?.status==='completed')break;
   await new Promise(resolve=>setTimeout(resolve,35));
 }
 assert.equal(finished.workRequests[1].originalRequestId,second.requestId);
 assert.equal(finished.workRequests[1].original.status,'completed');
 const started=(await f.trace()).filter(row=>row.kind==='model-input');
 assert.equal(started.filter(row=>row.role==='secretary'&&row.context.question===second.question).length,1);
 assert.equal(started.filter(row=>row.role==='secretary'&&row.context.question===withdraw.question).length,0);
 assert.equal(f.messages.q.issueImplementations().requests('implementation').length,1);
});

test('project secretary actually coordinates selected approved work, passes full origin to original implementer and reads the same H1/report without duplicates',async t=>{
 const f=await secretaryWorkPage(t),body=f.workBody();const options=await f.get('/api/project-secretary');assert.equal(options.status,200);assert.equal(options.value.work.options.length,1);assert.equal((await supplementPost(f,'ask',body)).status,202);
 const done=await f.wait(body.conversationId,v=>v.messages[0]?.status==='completed'&&v.workRequests[0]?.original?.status==='completed'&&v.workRequests[0].original.resourcesSettled&&!v.workRequests[0].original.controllerActive),work=done.workRequests[0];assert.equal(work.originalRequestId,body.requestId);assert.equal(work.linkedExisting,false);assert.equal(work.original.originIncludedInCompleteCapture,true);assert.equal(work.original.report.completeCapture,true);const original=f.messages.q.issueImplementations().original('implementation',body.requestId);assert.deepEqual(original.origin,{kind:'project_secretary_work_request',conversationId:body.conversationId,requestId:body.requestId,text:body.question});assert.equal(original.workspaceRequest.contract,f.entry.approvedIssues[0]!.goal);assert.equal(original.issue.bodySha256,hash(f.body));
 const manifest=JSON.parse(await readFile(join(f.messages.q.issueImplementations().state('implementation',body.requestId).plan.operationRoot,'input-manifest.json'),'utf8'));assert.deepEqual(manifest.request.origin,original.origin);const direct=await f.get('/api/implementation-report/implementation/'+body.requestId);assert.equal(direct.value.H1,work.original.H1);assert.deepEqual(direct.value.report,work.original.report.report);assert.equal((await f.get('/api/state')).value.tasks.length,1);
 const before=await f.trace();
 assert.deepEqual(before.find((x:any)=>x.kind==='model-input'&&x.role==='secretary').schema,projectSecretarySchema);
 assert.deepEqual(before.find((x:any)=>x.kind==='model-input'&&x.role==='secretary').context.initialObservation.timeBudget,{limitMs:120000,elapsedMs:null,remainingMs:null});
 const secretaryObservations=JSON.parse(await readFile(join(f.project.root,'project-chats',body.requestId,'observations.json'),'utf8')),budget=secretaryObservations.at(-1).observation.timeBudget;
 assert.equal(budget.limitMs,120000);assert.ok(Number.isSafeInteger(budget.elapsedMs)&&budget.elapsedMs>=0);assert.equal(budget.remainingMs,Math.max(0,120000-budget.elapsedMs));
 assert.match(before.find((x:any)=>x.kind==='registered-project-tools'&&x.tools.includes('tongxu_coordinate_selected_work')).instructions,/Select 1 to 8/);
 assert.equal(before.filter((x:any)=>x.kind==='model-input').length,2);assert.equal(before.filter((x:any)=>x.kind==='registered-project-tools'&&x.tools.includes('tongxu_coordinate_selected_work')).length,1);assert.equal(f.ledger!.state().claims.length,1);assert.equal(f.ledger!.state().settlements.length,1);assert.equal((await supplementPost(f,'ask',body)).value.duplicate,true);await f.get('/api/project-secretary/conversations/'+body.conversationId);assert.deepEqual(await f.trace(),before);
 const second={...f.workBody('Please execute this same approved Issue; do not create a competing task.')};assert.equal((await supplementPost(f,'ask',second)).status,202);const linked=await f.wait(second.conversationId,v=>v.messages[0]?.status==='completed'&&v.workRequests[0]?.original?.status==='completed');assert.equal(linked.workRequests[0].linkedExisting,true);assert.equal(linked.workRequests[0].originalRequestId,body.requestId);assert.equal(linked.workRequests[0].newTextDeliveredToExisting,false);assert.equal(f.messages.q.issueImplementations().requests('implementation').length,1);assert.equal((await f.trace()).filter((x:any)=>x.kind==='model-input').length,3);assert.equal(f.ledger!.state().claims.length,1);
});

for(const mode of ['query','malicious-query','extra-arguments'])test('secretary selected work keeps '+mode+' outside implementation authority',async t=>{
 const f=await secretaryWorkPage(t,mode),body:any=f.workBody();if(mode!=='extra-arguments')delete body.workTarget;assert.equal((await supplementPost(f,'ask',body)).status,202);const done=await f.wait(body.conversationId,v=>v.messages[0]&&!['registered','running','unknown'].includes(v.messages[0].status));assert.equal(done.messages[0].status==='completed',mode==='query');assert.equal(f.messages.q.issueImplementations().requests('implementation').length,0);assert.equal(f.ledger!.state().claims.length,0);const calls=await f.trace(),tools=calls.find((x:any)=>x.kind==='registered-project-tools').tools;assert.equal(tools.includes('tongxu_coordinate_selected_work'),mode==='extra-arguments');assert.equal(calls.filter((x:any)=>x.kind==='model-input').length,1);
});

test('secretary work rejects unsupported target and same-ID mode or target replacement before implementation',async t=>{
 const f=await secretaryWorkPage(t,'no-coordinate'),body=f.workBody();for(const target of [{source:'wrong',issueNumber:74},{source:'implementation',issueNumber:75},{source:'implementation',issueNumber:74,permissions:'implement'}]){const denied=await supplementPost(f,'ask',{...body,workTarget:target});assert.equal(denied.status,503);assert.equal((await f.trace()).filter((x:any)=>x.kind==='model-input').length,0);}assert.equal((await supplementPost(f,'ask',body)).status,202);await f.wait(body.conversationId,v=>v.messages[0]?.status==='completed');const ordinary:any={...body};delete ordinary.workTarget;assert.equal((await supplementPost(f,'ask',ordinary)).status,503);assert.equal((await supplementPost(f,'ask',{...body,question:'replace fixed original'})).status,503);assert.equal(f.messages.q.issueImplementations().requests('implementation').length,0);
});

test('secretary work cancellation before coordination persists without creating an orphan after explicit continue',async t=>{
 const f=await secretaryWorkPage(t,'no-coordinate'),body=f.workBody();await supplementPost(f,'ask',body);await f.wait(body.conversationId,v=>v.messages[0]?.status==='completed');const before=await f.trace(),cancel=await supplementPost(f,'cancel-work',{requestId:body.requestId});assert.equal(cancel.status,200,JSON.stringify(cancel));assert.equal(cancel.value.cancelled,true);assert.equal((await supplementPost(f,'continue-work',{requestId:body.requestId})).status,503);assert.equal((await supplementPost(f,'cancel-work',{requestId:body.requestId})).status,200);const view=(await f.get('/api/project-secretary/conversations/'+body.conversationId)).value;assert.equal(view.workRequests[0].cancelRequested,true);assert.equal(view.workRequests[0].original,null);assert.equal(f.messages.q.issueImplementations().requests('implementation').length,0);assert.deepEqual(await f.trace(),before);assert.equal(f.ledger!.state().claims.length,0);
});

test('secretary work keeps a busy-seat original registration and cancellation prevents later task-page dispatch',async t=>{
 const f=await secretaryWorkPage(t,'no-coordinate'),body=f.workBody();await supplementPost(f,'ask',body);await f.wait(body.conversationId,v=>v.messages[0]?.status==='completed');const held=f.messages.q.begin(f.messages.item,'explicit seat holder before secretary work');assert.ok(held.operation);try{const pending=await supplementPost(f,'continue-work',{requestId:body.requestId});assert.equal(pending.status,503,JSON.stringify(pending));const state=f.messages.q.issueImplementations().state('implementation',body.requestId);assert.equal(state.phase,'registered');assert.equal(f.ledger!.state().claims.length,0);const cancelled=await supplementPost(f,'cancel-work',{requestId:body.requestId});assert.equal(cancelled.status,200,JSON.stringify(cancelled));assert.equal(cancelled.value.original.status,'cancelled_unstarted');}finally{f.messages.q.evaluate(held.operation);}const before=await f.trace();assert.equal((await f.post('start',{requestId:body.requestId})).status,202);await f.settled(body.requestId);assert.deepEqual(await f.trace(),before);assert.equal(f.ledger!.state().claims.length,0);
});

test('two saved secretary work requests concurrently continuing resolve one exact original implementation',async t=>{
 const f=await secretaryWorkPage(t,'no-coordinate'),a=f.workBody('First exact user request'),b=f.workBody('Second request for the same approved Issue');for(const body of [a,b]){assert.equal((await supplementPost(f,'ask',body)).status,202);await f.wait(body.conversationId,v=>v.messages[0]?.status==='completed');}const calls=await Promise.all([supplementPost(f,'continue-work',{requestId:a.requestId}),supplementPost(f,'continue-work',{requestId:b.requestId})]);assert.ok(calls.every(v=>v.status===200),JSON.stringify(calls));const done=await f.wait(a.conversationId,v=>v.workRequests[0]?.original?.status==='completed'&&v.workRequests[0].original.resourcesSettled&&!v.workRequests[0].original.controllerActive),other=(await f.get('/api/project-secretary/conversations/'+b.conversationId)).value;assert.equal(done.workRequests[0].originalRequestId,other.workRequests[0].originalRequestId);assert.equal(f.messages.q.issueImplementations().requests('implementation').length,1);assert.equal((await f.trace()).filter((x:any)=>x.kind==='model-input').length,3);assert.equal(f.ledger!.state().claims.length,1);assert.equal(f.ledger!.state().settlements.length,1);
});

test('secretary work refuses changed approved Issue before original implementation registration',async t=>{
 const f=await secretaryWorkPage(t),body=f.workBody();f.changeIssue(f.body+' changed source before coordination');assert.equal((await supplementPost(f,'ask',body)).status,202);const done=await f.wait(body.conversationId,v=>v.messages[0]&&!['registered','running','unknown'].includes(v.messages[0].status));assert.equal(f.messages.q.issueImplementations().requests('implementation').length,0);assert.equal(f.ledger!.state().claims.length,0);assert.equal(done.workRequests[0].problem,'implementation_issue_source_changed');assert.equal(done.workRequests[0].original,null);assert.equal((await f.trace()).filter((x:any)=>x.kind==='model-input').length,1);
});

test('secretary work cold read preserves exact original reports and explicit repeat starts no implementation or secretary model',async t=>{
 const f=await secretaryWorkPage(t),body=f.workBody();await supplementPost(f,'ask',body);const done=await f.wait(body.conversationId,v=>v.messages[0]?.status==='completed'&&v.workRequests[0]?.original?.status==='completed'&&v.workRequests[0].original.resourcesSettled&&!v.workRequests[0].original.controllerActive),before=await f.trace();await f.app.close();const cold=await startWorkbench(f.planPath,undefined,{githubReader:f.github});t.after(()=>cold.close());const u=new URL(cold.url),headers={Authorization:'Bearer '+u.hash.slice(1),'X-Tongxu-Account':'7','X-Tongxu-Project':'1'};await fetch(u.origin+'/api/github/projects',{headers});for(let n=0;n<2;n++){const r=await fetch(u.origin+'/api/project-secretary/conversations/'+body.conversationId,{headers});assert.equal(r.status,200);const v=await r.json() as any;assert.deepEqual(v.workRequests[0].original.report,done.workRequests[0].original.report);}assert.deepEqual(await f.trace(),before);const repeated=await fetch(u.origin+'/api/project-secretary/continue-work',{method:'POST',headers:{...headers,Origin:u.origin,'Content-Type':'application/json'},body:JSON.stringify({requestId:body.requestId})});assert.equal(repeated.status,200,await repeated.clone().text());assert.deepEqual(await f.trace(),before);assert.equal(f.ledger!.state().claims.length,1);
});

test('secretary work cancellation during real asynchronous Issue read fences the final registration and leaves no orphan task',async t=>{
 let signal!:()=>void,release!:()=>void;const reached=new Promise<void>(resolve=>signal=resolve),blocked=new Promise<void>(resolve=>release=resolve),f=await secretaryWorkPage(t,'coordinate',async()=>{signal();await blocked;}),body=f.workBody();try{assert.equal((await supplementPost(f,'ask',body)).status,202);let timeout:ReturnType<typeof setTimeout>|undefined;try{await Promise.race([reached,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(new Error('fixture_issue_read_not_reached')),10000);})]);}finally{if(timeout)clearTimeout(timeout);}const cancel=await supplementPost(f,'cancel-work',{requestId:body.requestId});assert.equal(cancel.status,200,JSON.stringify(cancel));assert.equal(cancel.value.cancelled,true);release();await f.wait(body.conversationId,v=>v.messages[0]&&!['registered','running','unknown'].includes(v.messages[0].status));assert.equal(f.messages.q.issueImplementations().requests('implementation').length,0);assert.equal((await f.get('/api/state')).value.tasks.length,0);assert.equal(f.ledger!.state().claims.length,0);assert.equal((await supplementPost(f,'continue-work',{requestId:body.requestId})).status,503);assert.equal((await f.trace()).filter((x:any)=>x.kind==='model-input').length,1);}finally{release();}
});

for(const outcome of ['no_change','needs_owner','incomplete'] as const)test('secretary work reports original '+outcome+' without replacing it with secretary completion',async t=>{
 const f=await secretaryWorkPage(t,'coordinate',undefined,outcome),body=f.workBody();assert.equal((await supplementPost(f,'ask',body)).status,202);const done=await f.wait(body.conversationId,v=>v.messages[0]?.status==='completed'&&v.workRequests[0]?.original&&!v.workRequests[0].original.controllerActive),original=done.workRequests[0].original;assert.equal(original.H1,null);if(outcome==='incomplete'){assert.equal(original.phase,'active_or_unknown');assert.equal(original.status,null);assert.equal(original.report,null);assert.equal(original.completeCapture,false);assert.equal(original.resourcesSettled,false);}else{assert.equal(original.status,outcome==='needs_owner'?'owner_decision_required':'no_change');assert.equal(original.report.completeCapture,true);assert.equal(original.resourcesSettled,true);assert.equal(original.originIncludedInCompleteCapture,true);}const trace=await f.trace();assert.equal(trace.filter((x:any)=>x.kind==='model-input').length,2);assert.equal((await supplementPost(f,'continue-work',{requestId:body.requestId})).status,200);assert.deepEqual(await f.trace(),trace);assert.equal(f.messages.q.issueImplementations().requests('implementation').length,1);
});

test('secretary-created work remains the original responsibility for an existing supplement and returns its full new result',async t=>{
 const f=await secretaryWorkPage(t),body=f.workBody(),db=new DatabaseSync(join(f.ledger!.root,'original-fixture.sqlite'));db.exec('UPDATE capacity SET n=2');db.close();const binary=f.project.config.codexExecutable,script=await readFile(binary,'utf8');await writeFile(binary,script.replaceAll("text:'export function normalizeLabel(value,fallback=", "text:(context.request?.continuation?'// explicit supplemental change\\n':'')+'export function normalizeLabel(value,fallback="));await supplementPost(f,'ask',body);const done=await f.wait(body.conversationId,v=>v.messages[0]?.status==='completed'&&v.workRequests[0]?.original?.status==='completed'&&v.workRequests[0].original.resourcesSettled&&!v.workRequests[0].original.controllerActive),root=done.workRequests[0].original,options=(await f.get('/api/project-secretary')).value,target=options.supplementTargets.find((t:any)=>t.requestId===body.requestId),{title,...identity}=target,supplement={conversationId:body.conversationId,requestId:randomUUID(),target:identity,text:'Preserve the current contract and add one explicit source comment after checking the original result.'};assert.equal((await supplementPost(f,'supplement',supplement)).status,202);const next='supplement-'+supplement.requestId,result=await f.settled(next);assert.equal(result.status,'completed',JSON.stringify(result));assert.equal(result.H0,root.H1);assert.notEqual(result.H1,root.H1);const request=f.messages.q.issueImplementations().original('implementation',next);assert.equal(request.continuation!.logicalOwner,root.task);assert.equal(request.continuation!.originalTarget.requestId,body.requestId);const returned=(await f.get('/api/project-secretary/conversations/'+body.conversationId)).value;assert.equal(returned.supplements[0].original.completeCapture,true);assert.equal(returned.supplements[0].original.report.report,(await f.get('/api/implementation-report/implementation/'+next)).value.report.report);assert.equal(returned.workRequests[0].originalRequestId,body.requestId);assert.equal(f.ledger!.state().claims.length,2);assert.equal(f.ledger!.state().settlements.length,2);
});

test('normal project entry creates an adopted Issue task, checks original authority/resources and reads H1/full result without a second dispatch',async t=>{
 const f=await implementationPage(t),before=await tree(f.project.objects,true),body={requestId:'normal-first',issueNumber:74};
 assert.equal((await f.get('/api/state')).value.tasks.length,0);const options=await f.get();assert.equal(options.status,200);assert.equal(options.value.options[0].issues[0].number,74);
 const prepared=await f.post('prepare',body);assert.equal(prepared.status,200,JSON.stringify(prepared));assert.equal(prepared.value.phase,'prepared');assert.equal(JSON.stringify(prepared.value).includes(f.project.root),false);
 const duplicate=await f.post('prepare',body);assert.equal(duplicate.value.task,prepared.value.task);
 assert.equal((await f.post('prepare',{...body,issueNumber:75})).status,503);
 const db=new DatabaseSync(join(f.messages.store,'queue.sqlite'));try{const op=f.messages.q.issueImplementations().state('implementation',body.requestId).operation;assert.throws(()=>db.prepare("UPDATE operations SET status='complete' WHERE id=?").run(op),/original_issue_implementation_consumer_required/);assert.throws(()=>f.messages.q.evaluate(op),/original_issue_implementation_consumer_required/);}finally{db.close();}
 assert.equal((await f.post('start',{requestId:body.requestId})).status,202);
 const done=await f.settled(body.requestId);assert.equal(done.status,'completed',JSON.stringify(done));assert.notEqual(done.H1,done.H0);assert.equal(done.completeCapture,true);const taskState=await f.get('/api/state');assert.equal(taskState.status,200,JSON.stringify(taskState));assert.equal(taskState.value.tasks.length,1);assert.equal(taskState.value.tasks[0].candidate.H,done.H1);assert.equal(taskState.value.issueImplementations[0].requests[0].task,done.task);
 const report=await f.get('/api/implementation-report/implementation/'+body.requestId);assert.equal(report.status,200);assert.equal(report.value.tests.passed,true);assert.equal(report.value.report.decision,'implemented');assert.equal(report.value.H1,done.H1);
 assert.deepEqual(await tree(f.project.objects,true),before);assert.equal(f.ledger!.state().claims.length,1);assert.equal(f.ledger!.state().settlements.length,1);
 const trace=await readFile(f.project.trace);await f.post('start',{requestId:body.requestId});await f.settled(body.requestId);assert.deepEqual(await readFile(f.project.trace),trace);
 const reopened=await startWorkbench(f.planPath,undefined,{githubReader:f.github});t.after(()=>reopened.close());const other=new URL(reopened.url),headers={...f.headers,Authorization:'Bearer '+other.hash.slice(1)};await fetch(other.origin+'/api/github/projects',{headers});
 const saved=await(await fetch(other.origin+'/api/implementation-report/implementation/'+body.requestId,{headers})).json() as any;assert.equal(saved.H1,done.H1);assert.deepEqual(await readFile(f.project.trace),trace);
});


test('normal implementation rejects changed requests, source and authority; cancellation and stop do not send',async t=>{
 const f=await implementationPage(t,false),calls=()=>readFile(f.project.trace),before=await calls();
 assert.equal((await f.post('prepare',{requestId:'forbidden',issueNumber:74,allowedPaths:['README.md']})).status,503);
 assert.equal((await f.post('prepare',{requestId:'origin',issueNumber:74},{Origin:'https://outside.example'})).status,403);
 assert.equal((await f.post('prepare',{requestId:'project',issueNumber:74},{'X-Tongxu-Project':'99'})).status,503);
 const first={requestId:'not-sent',issueNumber:74};assert.equal((await f.post('prepare',first)).status,200);
 assert.equal((await f.post('prepare',{requestId:'competing',issueNumber:74})).status,503);assert.deepEqual(await calls(),before);
 assert.equal((await f.post('cancel',{requestId:first.requestId})).status,200);await f.post('start',{requestId:first.requestId});assert.equal((await f.settled(first.requestId)).status,'cancelled_unstarted');assert.deepEqual(await calls(),before);
 const changed={requestId:'changed',issueNumber:74};await f.post('prepare',changed);f.changeIssue(f.body+' Changed after adoption.');await f.post('start',{requestId:changed.requestId});const stale=await f.settled(changed.requestId);assert.equal(stale.reason,'implementation_issue_source_changed');assert.equal(stale.phase,'prepared');assert.deepEqual(await calls(),before);
 await f.post('cancel',{requestId:changed.requestId});f.changeIssue(f.body);
 const stopped={requestId:'stopped',issueNumber:74};await f.post('prepare',stopped);await f.post('stop',{requestId:stopped.requestId});await f.post('start',{requestId:stopped.requestId});assert.equal((await f.settled(stopped.requestId)).stopped,true);assert.deepEqual(await calls(),before);await f.post('cancel',{requestId:stopped.requestId});
 const revoked={requestId:'revoked',issueNumber:74};await f.post('prepare',revoked);await f.owner.adopt({kind:'revoke',decision:f.grant.sha});await f.post('start',{requestId:revoked.requestId});assert.equal((await f.settled(revoked.requestId)).reason,'owner_decision_revoked');assert.deepEqual(await calls(),before);
});

test('an implementation interrupted after its first registered write retains the diff and original unknown, without a second model request',async t=>{
 const f=await implementationPage(t,false),exe=f.project.config.codexExecutable,script=await readFile(exe,'utf8');
 await writeFile(exe,script.replace("if(++implementationWrites===1){tool", "if(++implementationWrites===1){process.exit(7);tool"));
 await f.post('prepare',{requestId:'unknown',issueNumber:74});await f.post('start',{requestId:'unknown'});const unknown=await f.settled('unknown');assert.equal(unknown.phase,'active_or_unknown');assert.ok(unknown.reason);assert.equal(unknown.completeCapture,false);
 const partial=await f.get('/api/implementation-report/implementation/unknown');assert.equal(partial.status,200);assert.equal(partial.value.observationOnly,true);assert.match(partial.value.diff,/fallback/);assert.equal(partial.value.H1,null);
 const trace=await readFile(f.project.trace);await f.post('start',{requestId:'unknown'});await f.settled('unknown');assert.deepEqual(await readFile(f.project.trace),trace);assert.equal((await f.post('cancel',{requestId:'unknown'})).status,503);assert.equal((await f.post('prepare',{requestId:'replacement',issueNumber:74})).status,503);assert.deepEqual(await readFile(f.project.trace),trace);
});

// Reuse the normal entry, original queue/authority/provider and real Docker
// fixtures for the two never-dispatched waiting boundaries.
for(const supplement of [false,true])for(const cold of [false,true])test(`registered ${supplement?'supplement':'implementation'} completes the same preparation after a busy seat clears (${cold?'cold':'warm'})`,async t=>{
 const f=await implementationPage(t,true,'normal',supplement);let body={requestId:'busy-original',issueNumber:74},parent:any,target:SupplementTarget|undefined;
 const conversationId='88888888-8888-4888-8888-888888888888',requestId='77777777-7777-4777-8777-777777777777',text='Verify the committed fallback and add the bounded supplemental source comment.';
 if(supplement){
  const db=new DatabaseSync(join(f.ledger!.root,'original-fixture.sqlite'));try{db.exec('UPDATE capacity SET n=2');}finally{db.close();}
  const binary=f.project.config.codexExecutable,script=await readFile(binary,'utf8');await writeFile(binary,script.replace("text:'export function normalizeLabel(value,fallback=", "text:(context.request?.continuation?'// confirmed supplemental edit\\n':'')+'export function normalizeLabel(value,fallback="));
  assert.equal((await f.post('prepare',body)).status,200);await f.post('start',{requestId:body.requestId});parent=await f.settled(body.requestId);assert.equal(parent.status,'completed');
  const {title,...identity}=(await f.get('/api/project-secretary')).value.supplementTargets[0];target=identity;
 }
 const blocker=f.messages.q.begin(f.messages.item,'ordinary-seat');assert.equal(blocker.status,'running');
 if(supplement){
  body={requestId:'supplement-'+requestId,issueNumber:74};assert.equal((await supplementPost(f,'supplement',{requestId,conversationId,target,text})).status,202);
  for(let n=0;n<1000;n++){if(f.messages.q.issueImplementations().requests('implementation').some(r=>r.id===body.requestId))break;await new Promise(r=>setTimeout(r,20));}
 }else assert.equal((await f.post('prepare',body)).value.error,'reception_seats_full');
 const original=f.messages.q.issueImplementations().state('implementation',body.requestId),root=join(f.entry.root,body.requestId),paths=['request.json','plan.json','grant.json','test-plan.json'],bytes=await Promise.all(paths.map(p=>readFile(join(root,p))));
 assert.equal(original.phase,'registered');assert.equal(original.operation,null);assert.equal(original.supplement,supplement);const request=f.messages.q.issueImplementations().original('implementation',body.requestId);
 if(supplement){assert.equal(original.H0,parent.H1);assert.equal(original.logicalOwner,parent.task);assert.equal(request.continuation!.supplement.text,text);}else assert.equal(original.reason,'reception_seats_full');
 f.messages.q.evaluate(blocker.operation);
 let post=f.post,settled=f.settled,get=f.get;
 if(cold){
  await f.app.close();const app=await startWorkbench(f.planPath,undefined,{githubReader:f.github}),close=app.close;let closed=false;app.close=async()=>{if(!closed){closed=true;await close();}};t.after(()=>app.close());const url=new URL(app.url),headers={...f.headers,Authorization:'Bearer '+url.hash.slice(1)};
  await fetch(url.origin+'/api/github/projects',{headers});
  post=async(action,data,extra={})=>{const r=await fetch(url.origin+'/api/implementation/implementation/'+action,{method:'POST',headers:{...headers,Origin:url.origin,'Content-Type':'application/json',...extra},body:JSON.stringify(data)});return {status:r.status,value:await r.json() as any};};
  get=async(path='/api/implementation')=>{const r=await fetch(url.origin+path,{headers});return {status:r.status,value:await r.json() as any};};
  settled=async id=>{for(let n=0;n<1000;n++){const s=(await get()).value.entries[0].requests.find((r:any)=>r.id===id);if(!s.controllerActive)return s;await new Promise(r=>setTimeout(r,20));}throw Error('fixture_timeout');};
 }
 const prepared=await post('prepare',body);assert.equal(prepared.value.phase,'prepared',JSON.stringify(prepared));await post('start',{requestId:body.requestId});
 const done=await settled(body.requestId),fixed=f.messages.q.issueImplementations().state('implementation',body.requestId);
 assert.equal(done.status,'completed',JSON.stringify(done));assert.equal(done.task,original.task);assert.equal(fixed.requestSha256,original.requestSha256);assert.deepEqual(f.messages.q.issueImplementations().original('implementation',body.requestId),request);
 for(let i=0;i<paths.length;i++)assert.deepEqual(await readFile(join(root,paths[i]!)),bytes[i]);
 assert.equal(f.ledger!.state().claims.length,supplement?2:1);assert.equal(f.ledger!.state().settlements.length,supplement?2:1);
 const report=await get('/api/implementation-report/implementation/'+body.requestId);assert.equal(report.value.H1,done.H1);assert.equal(report.value.completeCapture,true);
 if(supplement){
  assert.equal(done.H0,parent.H1);assert.notEqual(done.H1,parent.H1);assert.equal(done.logicalOwner,parent.task);
  const input=await readFile(join(fixed.plan.operationRoot,'implementer','inputs.json'),'utf8');assert.ok(input.includes(text));assert.ok(input.includes(parent.H1));
  const view=(await get('/api/project-secretary/conversations/'+conversationId)).value;assert.equal(view.supplements[0].original.report.report,fixed.result.report.report);
  const catalog=join(f.project.root,'implementation-catalog.json'),controls=await IssueImplementationControls.load(catalog,hash(await readFile(catalog)),f.entry.repository,async number=>({number,title:'Original issue',body:f.body,url:'https://github.com/fixture/reception/issues/'+number}),async()=>{});t.after(()=>controls.drain());
  for(const changed of [{...target!,task:'f'.repeat(64)},{...target!,operation:'different-operation'}]){
   await assert.rejects(controls.workSupplement(changed,body.requestId,text,()=>{}),/compiled_target_changed/);await assert.rejects(controls.cancelSupplement(changed,body.requestId,text),/compiled_target_changed/);await assert.rejects(controls.readSupplement(changed,body.requestId,text),/compiled_target_changed/);
  }
  await assert.rejects(controls.workSupplement(target!,body.requestId,text+' changed',()=>{}),/compiled_target_changed/);await assert.rejects(controls.cancelSupplement(target!,body.requestId,text+' changed'),/compiled_target_changed/);await assert.rejects(controls.readSupplement(target!,body.requestId,text+' changed'),/compiled_target_changed/);
  assert.equal((await controls.readSupplement(target!,body.requestId,text)).completeCapture,true);await controls.workSupplement(target!,body.requestId,text,()=>{});await controls.drain();
 }
 const trace=await readFile(f.project.trace,'utf8');assert.equal((trace.match(/"kind":"model-input"/g)??[]).length,supplement?2:1);
 await post('start',{requestId:body.requestId});await settled(body.requestId);assert.equal(await readFile(f.project.trace,'utf8'),trace);
});


for(const cold of [false,true])test(`cancelled implementation before resource registration permits the next work through H1 (${cold?'cold':'warm'})`,async t=>{
 const f=await implementationPage(t),id='cancel-before-start',body={requestId:'after-cancel',issueNumber:74};
 assert.equal((await f.post('prepare',{requestId:id,issueNumber:74})).value.phase,'prepared');
 const original=f.messages.q.issueImplementations().state('implementation',id);assert.equal(original.plan.resourceRequests.length,1);
 const countResources=()=>{const db=new DatabaseSync(join(f.messages.store,'queue.sqlite'));try{return db.prepare("SELECT COUNT(*) AS n FROM events WHERE kind='resource_request_prepared'").get()!.n;}finally{db.close();}};
 assert.equal(countResources(),0);assert.equal((await f.post('cancel',{requestId:id})).status,200);
 const cancelled=f.messages.q.issueImplementations().state('implementation',id);assert.equal(cancelled.result.status,'cancelled_unstarted');assert.equal(cancelled.reason,null);assert.equal(countResources(),0);
 assert.equal(await readFile(f.project.trace,'utf8'),'');assert.equal(f.ledger!.state().claims.length,0);assert.equal(f.ledger!.state().settlements.length,0);
 let post=f.post,settled=f.settled;
 if(cold){
  const app=await startWorkbench(f.planPath,undefined,{githubReader:f.github}),close=app.close;let closed=false;app.close=async()=>{if(!closed){closed=true;await close();}};t.after(()=>app.close());const url=new URL(app.url),headers={...f.headers,Authorization:'Bearer '+url.hash.slice(1)};
  await fetch(url.origin+'/api/github/projects',{headers});
  post=async(action,data,extra={})=>{const r=await fetch(url.origin+'/api/implementation/implementation/'+action,{method:'POST',headers:{...headers,Origin:url.origin,'Content-Type':'application/json',...extra},body:JSON.stringify(data)});return {status:r.status,value:await r.json() as any};};
  settled=async request=>{for(let n=0;n<1000;n++){const state=(await(await fetch(url.origin+'/api/implementation',{headers})).json() as any).entries[0].requests.find((r:any)=>r.id===request);if(!state.controllerActive)return state;await new Promise(r=>setTimeout(r,20));}throw Error('fixture_timeout');};
 }
 const next=await post('prepare',body);assert.equal(next.status,200,JSON.stringify(next));assert.notEqual(next.value.task,original.task);await post('start',{requestId:body.requestId});
 const done=await settled(body.requestId);assert.equal(done.status,'completed',JSON.stringify(done));assert.notEqual(done.H1,done.H0);assert.equal(done.completeCapture,true);
 const after=f.messages.q.issueImplementations().state('implementation',id);assert.deepEqual(after.result,cancelled.result);assert.equal(after.operation,original.operation);assert.equal(after.requestSha256,original.requestSha256);
 assert.equal(f.ledger!.state().claims.length,1);assert.equal(f.ledger!.state().settlements.length,1);
 const trace=await readFile(f.project.trace,'utf8');assert.equal((trace.match(/"kind":"model-input"/g)??[]).length,1);
 await post('start',{requestId:body.requestId});await settled(body.requestId);assert.equal(await readFile(f.project.trace,'utf8'),trace);
});

test('cancelled implementation with an unknown original resource still blocks new work',async t=>{
 const f=await implementationPage(t,true,'lost-after-claim'),id='unknown-resource';
 await f.post('prepare',{requestId:id,issueNumber:74});await f.post('start',{requestId:id});await f.settled(id);
 const original=f.messages.q.issueImplementations().state('implementation',id),resource=original.plan.resourceRequests[0];
 assert.equal(f.messages.q.resources().status(resource).state,'claim_unknown');assert.equal(f.ledger!.state().claims.length,1);assert.equal(await readFile(f.project.trace,'utf8'),'');
 const cancelled=await f.post('cancel',{requestId:id});assert.equal(cancelled.value.status,'cancelled_unstarted');
 const next=await f.post('prepare',{requestId:'after-unknown-resource',issueNumber:74});assert.equal(next.status,503);assert.equal(next.value.error,'implementation_original_resources_unresolved');
 assert.equal(f.messages.q.resources().status(resource).state,'claim_unknown');assert.equal(f.ledger!.state().claims.length,1);assert.equal(f.ledger!.state().settlements.length,0);assert.equal(await readFile(f.project.trace,'utf8'),'');
 // Missing preparation amid retained resource originals is corruption, not a
 // future request that was never registered. Inject only in this private fixture.
 const db=new DatabaseSync(join(f.messages.store,'queue.sqlite'));try{db.prepare("DELETE FROM events WHERE object=? AND kind='resource_request_prepared'").run('resource:'+resource);}finally{db.close();}
 assert.throws(()=>f.messages.q.resources().status(resource),/resource_original_missing_or_changed/);
 const damaged=await f.post('prepare',{requestId:'after-damaged-resource',issueNumber:74});assert.equal(damaged.status,503);assert.equal(damaged.value.error,'resource_original_missing_or_changed');
 assert.equal(f.ledger!.state().claims.length,1);assert.equal(f.ledger!.state().settlements.length,0);assert.equal(await readFile(f.project.trace,'utf8'),'');
});

async function unsentImplementation(t:TestContext,selectedLink=false){
 const f=await implementationPage(t,true,'normal',false,undefined,selectedLink),id='presend-original',catalog=join(f.project.root,'implementation-catalog.json'),operation=join(f.entry.root,id,'operation');let failed=false;
 if(selectedLink){const executable=f.project.config.codexExecutable,code=await readFile(executable,'utf8');await writeFile(executable,code.replace("if(m.method==='account/read')result={account:{type:'chatgpt'}};","if(m.method==='account/read'){emit({method:'remoteControl/status/changed',params:{status:'disabled',serverName:'synthetic-host',installationId:'synthetic-installation',environmentId:null}});emit({method:'account/updated',params:{authMode:'chatgpt',planType:'synthetic-plan'}});result={account:{type:'chatgpt',planType:'synthetic-plan'}};}"));}
 const load=(verify=async()=>{if(!failed&&await exists(join(operation,'input-manifest.json'))){failed=true;throw Error('fixture_source_temporarily_unavailable');}})=>IssueImplementationControls.load(catalog,hashBytes,f.entry.repository,async number=>({number,title:'Optional label fallback',body:f.body,url:'https://github.com/fixture/reception/issues/'+number}),verify);
 const hashBytes=hash(await readFile(catalog));let controls=await load();t.after(()=>controls.drain());
 const settled=async()=>{for(let n=0;n<1000;n++){const s=(await controls.state())[0]!.requests.find(r=>r.id===id);if(s&&!s.controllerActive)return s;await new Promise(r=>setTimeout(r,20));}throw Error('fixture_timeout');};
 await controls.prepare('implementation',{requestId:id,issueNumber:74});await controls.begin('implementation',id);
 try{
   assert.equal((await settled()).reason,'fixture_source_temporarily_unavailable');
 }catch(error){
   // The receiver fixture removes its own queue after this test. Copy the
   // synthetic subprocess originals before teardown can erase the failure.
   try{
     const evidence=join(f.project.root,'first-input-setup-evidence');
     await mkdir(evidence,{mode:0o700});
     const authority=join(f.messages.store,'implementation-authority');
     if(await exists(authority))await cp(authority,join(evidence,'owner-reads'),{
       recursive:true,filter:path=>fsSync.statSync(path).isDirectory()||/^comment(?:-editor)?-(?:request\.json|exit\.json|stderr\.txt)$/.test(basename(path))
     });
     const db=new DatabaseSync(join(f.messages.store,'queue.sqlite'),{readOnly:true});
     try{
       const events=db.prepare(`SELECT kind,object,data,observed_at FROM events
         WHERE kind LIKE 'issue_implementation_%' OR kind LIKE 'authority_%' OR kind LIKE 'resource_%' ORDER BY id`).all();
       await writeFile(join(evidence,'queue-events.json'),JSON.stringify(events,null,2),{mode:0o600});
     }finally{db.close();}
   }catch(retention){t.diagnostic('First-input setup evidence retention failed: '+String(retention));}
   throw error;
 }
 const original=f.messages.q.issueImplementations().state('implementation',id);assert.equal(original.phase,'prepared');assert.equal(await readFile(f.project.trace,'utf8'),'');
 assert.equal(await exists(join(original.plan.workspace,'.git','tongxu-writer.json')),false);
 return {...f,id,operation,original,load,settled,control:()=>controls,reopen:async(verify?:()=>Promise<void>)=>{await controls.drain();controls=await load(verify);return controls;}};
}
for(const cold of [false,true])test(`unsent implementation consumes its original prepared input after final source recovery (${cold?'cold':'warm'})`,async t=>{
 const f=await unsentImplementation(t),manifest=await readFile(join(f.operation,'input-manifest.json')),initial=await readFile(join(f.operation,'initial-tree.json')),claim=f.ledger!.state().claims[0] as any;
 assert.deepEqual((await readdir(f.operation)).sort(),['attempt-1','initial-tree.json','input-manifest.json']);assert.equal(JSON.parse(claim.result).claim.state,'held');
 if(cold)await f.reopen();await f.control().begin('implementation',f.id);await f.control().begin('implementation',f.id);
 const done=await f.settled(),state=f.messages.q.issueImplementations().state('implementation',f.id);assert.equal(done.status,'completed');assert.equal(done.task,f.original.task);assert.equal(state.operation,f.original.operation);assert.equal(state.requestSha256,f.original.requestSha256);
 assert.deepEqual(await readFile(join(f.operation,'input-manifest.json')),manifest);assert.deepEqual(await readFile(join(f.operation,'initial-tree.json')),initial);
 const ledger=f.ledger!.state();assert.equal(ledger.claims.length,1);assert.equal(ledger.claims[0]!.id,claim.id);assert.equal(ledger.settlements.length,1);assert.equal(JSON.parse((ledger.claims[0] as any).result).claim.state,'consumed');
 const report=await f.control().report('implementation',f.id),capture=JSON.parse(await readFile(join(f.operation,'implementer','binding.json'),'utf8'));assert.equal(report.H1,done.H1);assert.equal(report.completeCapture,true);assert.equal(capture.role,'implementer');assert.equal(capture.turnIds.length,1);
 const trace=await readFile(f.project.trace,'utf8');assert.equal((trace.match(/"kind":"model-input"/g)??[]).length,1);await f.control().begin('implementation',f.id);await f.settled();assert.equal(await readFile(f.project.trace,'utf8'),trace);
});

test('registered implementation retains fixed plans and rechecks cancellation or stop before bind',async t=>{
 for(const action of ['cancel','stop','changed-plan'] as const){
  const f=await implementationPage(t,false),id='registered-'+action,blocker=f.messages.q.begin(f.messages.item,'busy');await f.post('prepare',{requestId:id,issueNumber:74});f.messages.q.evaluate(blocker.operation);
  const original=f.messages.q.issueImplementations().state('implementation',id),catalog=join(f.project.root,'implementation-catalog.json');
  if(action==='changed-plan'){const path=join(f.entry.root,id,'plan.json'),p=JSON.parse(await readFile(path,'utf8'));p.timeoutMs++;await writeFile(path,JSON.stringify(p));}
  const controls=await IssueImplementationControls.load(catalog,hash(await readFile(catalog)),f.entry.repository,async number=>{
   if(action==='cancel')await controls.cancel('implementation',id);
   if(action==='stop')await controls.stop('implementation',id);
   return {number,title:'Updated title must not replace the original task',body:f.body,url:'https://github.com/fixture/reception/issues/'+number};
  },async()=>{});t.after(()=>controls.drain());
  await assert.rejects(controls.prepare('implementation',{requestId:id,issueNumber:74}),action==='cancel'?/request_ended/:action==='stop'?/implementation_stopped/:/original_plan_changed/);
  const after=f.messages.q.issueImplementations().state('implementation',id);assert.equal(after.task,original.task);assert.equal(after.requestSha256,original.requestSha256);assert.equal(after.operation,null);assert.equal(await readFile(f.project.trace,'utf8'),'');
  if(action==='cancel')assert.equal(after.result.status,'cancelled_unstarted');if(action==='stop')assert.equal(after.stopped,true);
 }
});

test('input-only implementation refuses changed material, native evidence, competing writers and cancelled or stopped requests',async t=>{
 for(const problem of ['manifest','workspace','during-refresh','index','native','lease','cancel','stop'] as const){
  const f=await unsentImplementation(t),workspace=f.original.plan.workspace,manifestPath=join(f.operation,'input-manifest.json'),originalManifest=await readFile(manifestPath),sourcePath=join(workspace,'src/normalize.mjs'),source=await readFile(sourcePath);
  if(problem==='manifest'){const value=JSON.parse(originalManifest.toString());value.prompt.system+=' changed';await writeFile(manifestPath,JSON.stringify(value));}
  if(problem==='workspace'||problem==='index'){await writeFile(sourcePath,'export const unrelated = 1;\n');if(problem==='index'){await git(workspace,['add','src/normalize.mjs']);await writeFile(sourcePath,source);}}
  if(problem==='native')await writeFile(join(f.operation,'launch.json'),JSON.stringify({status:'launch_registered',pid:null}));
  if(problem==='lease')await writeFile(join(workspace,'.git','tongxu-writer.json'),JSON.stringify({operation:'another-original',controllerPid:process.pid,generation:'retained',status:'held'}));
  // Inject after execute has selected the old prepared record: the consumer
  // must consult the transaction's current terminal/stop fact, not that copy.
  let verifications=0;
  await f.reopen(async()=>{if(problem==='cancel')await f.control().cancel('implementation',f.id);if(problem==='stop')await f.control().stop('implementation',f.id);if(problem==='during-refresh'&&++verifications===3)await writeFile(sourcePath,'export const unrelated = 1;\n');});
  await f.control().begin('implementation',f.id);const state=await f.settled();assert.equal(await readFile(f.project.trace,'utf8'),'');assert.equal(state.completeCapture,false);
  if(problem==='cancel')assert.equal(state.status,'cancelled_unstarted');else{assert.equal(state.phase,'prepared');assert.ok(state.reason);}
  const current=f.messages.q.issueImplementations().state('implementation',f.id);assert.equal(current.operation,f.original.operation);assert.equal(current.requestSha256,f.original.requestSha256);
  const db=new DatabaseSync(join(f.messages.store,'queue.sqlite'));try{assert.equal(db.prepare("SELECT COUNT(*) AS n FROM events WHERE kind='issue_implementation_dispatched'").get()!.n,0);}finally{db.close();}
  if(problem!=='manifest')assert.deepEqual(await readFile(manifestPath),originalManifest);
  if(problem==='native')assert.equal(await exists(join(f.operation,'launch.json')),true);if(problem==='lease')assert.equal(JSON.parse(await readFile(join(workspace,'.git','tongxu-writer.json'),'utf8')).operation,'another-original');
  const ledger=f.ledger!.state();assert.equal(ledger.claims.length,1);assert.equal(ledger.settlements.length,problem==='cancel'?1:0);
  if(problem==='cancel')assert.equal(JSON.parse((ledger.settlements[0] as any).body).state,'cancelled');
  if(problem==='cancel'){const next=await f.control().prepare('implementation',{requestId:'after-held-cancel',issueNumber:74});assert.equal(next.phase,'prepared');assert.equal(f.ledger!.state().claims.length,1);assert.equal(f.ledger!.state().settlements.length,1);assert.equal(await readFile(f.project.trace,'utf8'),'');}
 }
});


for(const resources of [false,true])test('project secretary saves a busy writer supplement and only after real H1 returns the same responsibility full report in a new context: '+resources,async t=>{
 const f=await implementationPage(t,resources,'normal',true),first='original-implementation';
 if(f.ledger){const db=new DatabaseSync(join(f.ledger.root,'original-fixture.sqlite'));try{db.exec('UPDATE capacity SET n=2');}finally{db.close();}}
 const binary=f.project.config.codexExecutable,script=await readFile(binary,'utf8');
 // Preserve the existing first implementation, then make a distinct, harmless
 // registered source edit when this fixture receives a continuation request.
 await writeFile(binary,script.replace("text:'export function normalizeLabel(value,fallback=", "text:(context.request?.continuation?'// confirmed supplemental edit\\n':'')+'export function normalizeLabel(value,fallback=").replace("tool('tongxu_read_file',{path:'src/normalize.mjs'});","setTimeout(()=>tool('tongxu_read_file',{path:'src/normalize.mjs'}),700);"));
 assert.equal((await f.post('prepare',{requestId:first,issueNumber:74})).status,200);
 const targets=await f.get('/api/project-secretary'),target=targets.value.supplementTargets[0];assert.ok(target);const {title,...identity}=target;
 const conversationId='11111111-1111-4111-8111-111111111111',requestId='22222222-2222-4222-8222-222222222222',body={conversationId,requestId,target:identity,text:'请核对刚完成的可选fallback，并保留默认Untitled；补充一条受控源码说明。'};
 const chatPost=async(action:string,value:unknown)=>{const response=await fetch(f.url.origin+'/api/project-secretary/'+action,{method:'POST',headers:{...f.headers,Origin:f.url.origin,'Content-Type':'application/json'},body:JSON.stringify(value)});return {status:response.status,value:await response.json() as any};};
 await f.post('start',{requestId:first});for(let n=0;n<100;n++){if((await readFile(f.project.trace,'utf8')).includes('model-input'))break;await new Promise(r=>setTimeout(r,20));}
 assert.equal((await f.get()).value.entries[0].requests.find((r:any)=>r.id===first).controllerActive,true);
 // A is in its real bounded native fixture turn; receiving does not compete.
 assert.equal((await chatPost('supplement',body)).status,202);assert.equal((await chatPost('supplement',body)).value.duplicate,true);const saved=await f.get('/api/project-secretary/conversations/'+conversationId);assert.equal(saved.value.supplements.length,1);assert.equal(saved.value.supplements[0].compiledRequest,null);
 const changed=await chatPost('supplement',{...body,text:'cannot replace original'});assert.equal(changed.status,503);
 const original=await f.settled(first);assert.equal(original.status,'completed',JSON.stringify(original));assert.ok(original.H1);
 const next='supplement-'+requestId;const result=await f.settled(next);assert.equal(result.status,'completed',JSON.stringify(result));assert.notEqual(result.H1,original.H1);assert.equal(result.H0,original.H1);
 const rows=f.messages.q.issueImplementations().requests('implementation'),old=rows.find(r=>r.id===first)!,child=rows.find(r=>r.id===next)!,request=f.messages.q.issueImplementations().original('implementation',next);assert.equal(request.continuation!.logicalOwner,old.task);assert.equal(request.continuation!.originalTarget.operation,old.operation);assert.equal(request.continuation!.predecessor.H1,original.H1);assert.equal(request.continuation!.history[0]!.report.report,(await f.get('/api/implementation-report/implementation/'+first)).value.report.report);
 const input=await readFile(join(child.plan.operationRoot,'implementer','inputs.json'),'utf8');assert.ok(input.includes(body.text));assert.ok(input.includes(original.H1));assert.notEqual(child.result.sessionId,old.result.sessionId);
 const returned=await f.get('/api/project-secretary/conversations/'+conversationId);assert.equal(returned.value.supplements[0].original.report.report,child.result.report.report);assert.equal(returned.value.supplements[0].original.completeCapture,true);if(f.ledger){assert.equal(f.ledger.state().claims.length,2);assert.equal(f.ledger.state().settlements.length,2);assert.notDeepEqual(old.plan.resourceRequests,child.plan.resourceRequests);}
 const traceBefore=await readFile(f.project.trace);
 await writeFile(join(child.plan.workspace,'src/normalize.mjs'),(await readFile(join(child.plan.workspace,'src/normalize.mjs'),'utf8'))+'// later external change; never a new adopted output\n');
 const stale=await f.get('/api/project-secretary/conversations/'+conversationId);assert.equal(stale.value.supplements[0].original.report.report,child.result.report.report);assert.equal(stale.value.supplements[0].original.reason,'project_supplement_committed_result_changed');
 await f.app.close();const reopened=await startWorkbench(f.planPath,undefined,{githubReader:f.github});t.after(()=>reopened.close());const u=new URL(reopened.url),headers={...f.headers,Authorization:'Bearer '+u.hash.slice(1)};await fetch(u.origin+'/api/github/projects',{headers});const recovered=await(await fetch(u.origin+'/api/project-secretary/conversations/'+conversationId,{headers})).json() as any;assert.equal(recovered.supplements[0].original.report.report,child.result.report.report);assert.equal(recovered.supplements[0].original.operation,child.operation);assert.deepEqual(await readFile(f.project.trace),traceBefore);
});

for(const action of ['stop','cancel'])test('saved supplement cannot continue an original '+action+' and unsent cancellation preserves the received original',async t=>{
 const f=await implementationPage(t,false,'normal',true),id='original-before-'+action;await f.post('prepare',{requestId:id,issueNumber:74});
 const target=(await f.get('/api/project-secretary')).value.supplementTargets[0],{title,...identity}=target,conversationId='33333333-3333-4333-8333-333333333333',requestId='44444444-4444-4444-8444-444444444444',body={conversationId,requestId,target:identity,text:'保留并等待准确原任务。'};
 const send=async(name:string,value:unknown,project='1')=>{const r=await fetch(f.url.origin+'/api/project-secretary/'+name,{method:'POST',headers:{...f.headers,'X-Tongxu-Project':project,Origin:f.url.origin,'Content-Type':'application/json'},body:JSON.stringify(value)});return {status:r.status,value:await r.json() as any};};
 assert.equal((await send('supplement',body,'2')).status,503);assert.equal((await send('supplement',body)).status,202);await f.post(action,{requestId:id});
 assert.equal((await send('continue-supplements',{target:identity})).status,202);let view=(await f.get('/api/project-secretary/conversations/'+conversationId)).value;assert.equal(view.supplements[0].compiledRequest,null);assert.equal(view.supplements[0].original.ready,false);assert.equal(f.messages.q.issueImplementations().requests('implementation').length,1);
 assert.equal((await send('cancel-supplement',{requestId})).status,200);assert.equal((await send('cancel-supplement',{requestId})).value.duplicate,true);view=(await f.get('/api/project-secretary/conversations/'+conversationId)).value;assert.equal(view.supplements[0].text,body.text);assert.equal(view.supplements[0].cancelled,true);assert.equal((await readFile(f.project.trace,'utf8')).includes('model-input'),false);
});

test('cancelled received intent cannot race its compilation into a new dispatch',async t=>{
 const f=await implementationPage(t,false,'normal',true),id='prior-success';await f.post('prepare',{requestId:id,issueNumber:74});await f.post('start',{requestId:id});assert.equal((await f.settled(id)).status,'completed');
 const target=(await f.get('/api/project-secretary')).value.supplementTargets[0],{title,...identity}=target,requestId='55555555-5555-4555-8555-555555555555',conversationId='66666666-6666-4666-8666-666666666666';
 let entered!:()=>void,release!:()=>void,work!:ReturnType<IssueImplementationControls['workSupplement']>;const entering=new Promise<void>(r=>entered=r),gate=new Promise<void>(r=>release=r),original=IssueImplementationControls.prototype.workSupplement;
 IssueImplementationControls.prototype.workSupplement=function(...args){work=(async()=>{entered();await gate;return original.apply(this,args);})();return work;};t.after(()=>{release();IssueImplementationControls.prototype.workSupplement=original;});
 const send=async(name:string,body:unknown)=>{const r=await fetch(f.url.origin+'/api/project-secretary/'+name,{method:'POST',headers:{...f.headers,Origin:f.url.origin,'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,value:await r.json() as any};};
 const before=await readFile(f.project.trace);assert.equal((await send('supplement',{requestId,conversationId,target:identity,text:'该收件在编译前撤回。'})).status,202);await entering;
 assert.equal((await send('cancel-supplement',{requestId})).status,200);release();await assert.rejects(work,/project_supplement_cancelled_or_changed/);assert.deepEqual(await readFile(f.project.trace),before);assert.equal(f.messages.q.issueImplementations().requests('implementation').length,1);assert.equal((await f.get('/api/project-secretary/conversations/'+conversationId)).value.supplements[0].cancelled,true);
});


test('a supplement ID collision cannot start or cancel an unrelated ordinary preparation',async t=>{
 const f=await implementationPage(t,false,'normal',true),id='collision-original';await f.post('prepare',{requestId:id,issueNumber:74});await f.post('start',{requestId:id});assert.equal((await f.settled(id)).status,'completed');
 const {title,...target}=(await f.get('/api/project-secretary')).value.supplementTargets[0],requestId='99999999-9999-4999-8999-999999999999',conversationId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',child='supplement-'+requestId;
 assert.equal((await f.post('prepare',{requestId:child,issueNumber:74})).status,200);const records=f.messages.q.issueImplementations(),before=records.state('implementation',child),request=records.original('implementation',child),trace=await readFile(f.project.trace);assert.equal(request.continuation,undefined);
 let entered!:()=>void,release!:()=>void,work!:ReturnType<IssueImplementationControls['workSupplement']>;const entering=new Promise<void>(r=>entered=r),gate=new Promise<void>(r=>release=r),original=IssueImplementationControls.prototype.workSupplement;
 IssueImplementationControls.prototype.workSupplement=function(...args){work=(async()=>{entered();await gate;return original.apply(this,args);})();return work;};t.after(()=>{release();IssueImplementationControls.prototype.workSupplement=original;});
 const body={requestId,conversationId,target,text:'This supplement belongs to A, never to the unrelated same-ID request.'};assert.equal((await supplementPost(f,'supplement',body)).status,202);await entering;
 const cancel=await supplementPost(f,'cancel-supplement',{requestId});assert.equal(cancel.status,503);assert.equal(cancel.value.error,'project_supplement_compiled_target_changed');
 release();await assert.rejects(work,/project_supplement_compiled_target_changed/);const view=(await f.get('/api/project-secretary/conversations/'+conversationId)).value;
 assert.equal(view.supplements[0].cancelled,false);assert.equal(view.supplements[0].original.reason,'project_supplement_compiled_target_changed');assert.equal((await supplementPost(f,'supplement',body)).value.duplicate,true);assert.equal((await supplementPost(f,'continue-supplements',{target})).status,503);
 assert.deepEqual(records.state('implementation',child),before);assert.deepEqual(records.original('implementation',child),request);assert.deepEqual(await readFile(f.project.trace),trace);
});

test('an accurately bound registered supplement can be cancelled after the predecessor workspace changes',async t=>{
 const f=await implementationPage(t,false,'normal',true),id='cancel-stale-predecessor';await f.post('prepare',{requestId:id,issueNumber:74});await f.post('start',{requestId:id});assert.equal((await f.settled(id)).status,'completed');
 const {title,...target}=(await f.get('/api/project-secretary')).value.supplementTargets[0],requestId='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',conversationId='cccccccc-cccc-4ccc-8ccc-cccccccccccc',child='supplement-'+requestId,records=f.messages.q.issueImplementations(),blocker=f.messages.q.begin(f.messages.item,'cancel-seat');assert.equal(blocker.status,'running');
 await supplementPost(f,'supplement',{requestId,conversationId,target,text:'Cancel this accurate unsent supplement without changing the original.'});
 for(let n=0;n<1000;n++){if(records.requests('implementation').some(r=>r.id===child))break;await new Promise(r=>setTimeout(r,20));}
 const original=records.state('implementation',child),trace=await readFile(f.project.trace);assert.equal(original.phase,'registered');
 const path=join(records.state('implementation',id).plan.workspace,'src/normalize.mjs');await writeFile(path,(await readFile(path,'utf8'))+'// external later edit retained\n');
 assert.equal((await f.post('prepare',{requestId:child,issueNumber:74})).value.error,'project_supplement_committed_result_changed');
 assert.equal((await supplementPost(f,'cancel-supplement',{requestId})).status,200);assert.equal(records.state('implementation',child).result.status,'cancelled_unstarted');assert.equal(records.state('implementation',child).requestSha256,original.requestSha256);assert.deepEqual(await readFile(f.project.trace),trace);assert.match(await readFile(path,'utf8'),/external later edit retained/);
 f.messages.q.evaluate(blocker.operation);
});


test('secretary work keeps its cancelled original after a replacement finishes, including cold repeat',async t=>{
 const f=await secretaryWorkPage(t,'no-coordinate'),a=f.workBody('First exact saved work'),b=f.workBody('New work after the cancelled first request');
 await supplementPost(f,'ask',a);await f.wait(a.conversationId,v=>v.messages[0]?.status==='completed');
 const held=f.messages.q.begin(f.messages.item,'hold first registration');assert.ok(held.operation);
 try{assert.equal((await supplementPost(f,'continue-work',{requestId:a.requestId})).status,503);assert.equal(f.messages.q.issueImplementations().state('implementation',a.requestId).phase,'registered');assert.equal((await f.post('cancel',{requestId:a.requestId})).status,200);}finally{f.messages.q.evaluate(held.operation);}
 await supplementPost(f,'ask',b);await f.wait(b.conversationId,v=>v.messages[0]?.status==='completed');assert.equal((await supplementPost(f,'continue-work',{requestId:b.requestId})).status,200);
 const done=await f.wait(b.conversationId,v=>v.workRequests[0]?.original?.status==='completed'&&v.workRequests[0].original.resourcesSettled&&!v.workRequests[0].original.controllerActive),records=f.messages.q.issueImplementations(),originals=[records.original('implementation',a.requestId),records.original('implementation',b.requestId)],trace=await f.trace();
 assert.equal((await supplementPost(f,'continue-work',{requestId:a.requestId})).status,200);
 await f.app.close();const cold=await startWorkbench(f.planPath,undefined,{githubReader:f.github});t.after(()=>cold.close());const url=new URL(cold.url),headers={...f.headers,Authorization:'Bearer '+url.hash.slice(1)};await fetch(url.origin+'/api/github/projects',{headers});
 const repeated=await fetch(url.origin+'/api/project-secretary/continue-work',{method:'POST',headers:{...headers,Origin:url.origin,'Content-Type':'application/json'},body:JSON.stringify({requestId:a.requestId})});assert.equal(repeated.status,200);
 const old=await(await fetch(url.origin+'/api/project-secretary/conversations/'+a.conversationId,{headers})).json() as any;assert.equal(old.workRequests[0].originalRequestId,a.requestId);assert.equal(old.workRequests[0].original.status,'cancelled_unstarted');assert.equal(old.workRequests[0].original.H1,null);assert.equal(old.workRequests[0].original.report,null);
 const other=await(await fetch(url.origin+'/api/project-secretary/conversations/'+b.conversationId,{headers})).json() as any;assert.deepEqual(other.workRequests[0].original.report,done.workRequests[0].original.report);assert.deepEqual([records.original('implementation',a.requestId),records.original('implementation',b.requestId)],originals);assert.deepEqual(await f.trace(),trace);assert.equal(records.requests('implementation').length,2);assert.equal(f.ledger!.state().claims.length,1);assert.equal(f.ledger!.state().settlements.length,1);
});

for(const sameIssue of [false,true])test('secretary work refuses unrelated same-ID read, continue, stop and cancel: same Issue '+sameIssue,async t=>{
 const f=await secretaryWorkPage(t,'no-coordinate');await f.app.close();const plan=JSON.parse(await readFile(f.planPath,'utf8')),catalog=JSON.parse(await readFile(plan.issueImplementation.path,'utf8'));catalog.entries[0].approvedIssues.push({...catalog.entries[0].approvedIssues[0],number:75});await writeFile(plan.issueImplementation.path,JSON.stringify(catalog));plan.issueImplementation.sha256=hash(await readFile(plan.issueImplementation.path));await writeFile(f.planPath,JSON.stringify(plan));
 const app=await startWorkbench(f.planPath,undefined,{githubReader:f.github});t.after(()=>app.close());const url=new URL(app.url),headers={...f.headers,Authorization:'Bearer '+url.hash.slice(1)},get=async(path:string)=>{const r=await fetch(url.origin+path,{headers});return await r.json() as any;},post=async(path:string,body:unknown)=>{const r=await fetch(url.origin+path,{method:'POST',headers:{...headers,Origin:url.origin,'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,value:await r.json() as any};};await get('/api/github/projects');
 const held=f.messages.q.begin(f.messages.item,'hold unrelated direct registration');assert.ok(held.operation);const body={...f.workBody('Only the selected saved work; never control an unrelated same-ID original.'),workTarget:{source:'implementation',issueNumber:sameIssue?74:75}},records=f.messages.q.issueImplementations();
 try{
  assert.equal((await post('/api/implementation/implementation/prepare',{requestId:body.requestId,issueNumber:74})).status,503);const before=records.state('implementation',body.requestId),original=records.original('implementation',body.requestId);assert.equal(original.origin,undefined);
  assert.equal((await post('/api/project-secretary/ask',body)).status,202);for(let n=0;n<400;n++){if((await get('/api/project-secretary/conversations/'+body.conversationId)).messages[0]?.status==='completed')break;await new Promise(r=>setTimeout(r,25));}
  const trace=await f.trace();assert.equal((await post('/api/project-secretary/continue-work',{requestId:body.requestId})).value.error,'project_work_original_mismatch');
  let view=await get('/api/project-secretary/conversations/'+body.conversationId);assert.equal(view.workRequests[0].original,null);assert.equal(view.workRequests[0].coordinated,false);assert.equal(view.workRequests[0].originalRequestId,null);
  // Recreate the saved provisional checkpoint produced by the previous version.
  const db=new DatabaseSync(join(f.project.root,'project-chats','conversations.sqlite'));try{db.prepare('UPDATE task_work_requests SET original_request=?,linked=0,coordinated=1 WHERE id=?').run(body.requestId,body.requestId);}finally{db.close();}
  assert.equal((await post('/api/project-secretary/stop-work',{requestId:body.requestId})).value.error,'project_work_original_mismatch');assert.equal((await post('/api/project-secretary/cancel-work',{requestId:body.requestId})).value.error,'project_work_original_mismatch');
  view=await get('/api/project-secretary/conversations/'+body.conversationId);assert.equal(view.workRequests[0].original,null);assert.equal(view.workRequests[0].originalRequestId,null);assert.equal(view.workRequests[0].cancelRequested,true);assert.deepEqual(records.state('implementation',body.requestId),before);assert.deepEqual(records.original('implementation',body.requestId),original);assert.deepEqual(await f.trace(),trace);assert.equal(f.ledger!.state().claims.length,0);
 }finally{f.messages.q.evaluate(held.operation);}
 assert.equal((await post('/api/implementation/implementation/prepare',{requestId:body.requestId,issueNumber:74})).status,200);assert.equal((await post('/api/implementation/implementation/start',{requestId:body.requestId})).status,202);let finished:any;for(let n=0;n<1000;n++){finished=(await get('/api/implementation')).entries[0].requests.find((r:any)=>r.id===body.requestId);if(!finished.controllerActive)break;await new Promise(r=>setTimeout(r,20));}assert.equal(finished.status,'completed',JSON.stringify(finished));
 if(sameIssue){const linked=f.workBody('Link the exact existing ordinary responsibility without changing its origin');assert.equal((await post('/api/project-secretary/ask',linked)).status,202);for(let n=0;n<400;n++){if((await get('/api/project-secretary/conversations/'+linked.conversationId)).messages[0]?.status==='completed')break;await new Promise(r=>setTimeout(r,25));}const before=await f.trace();assert.equal((await post('/api/project-secretary/continue-work',{requestId:linked.requestId})).status,200);const view=await get('/api/project-secretary/conversations/'+linked.conversationId);assert.equal(view.workRequests[0].originalRequestId,body.requestId);assert.equal(view.workRequests[0].linkedExisting,true);assert.equal(view.workRequests[0].original.status,'completed');assert.equal(records.original('implementation',body.requestId).origin,undefined);assert.deepEqual(await f.trace(),before);assert.equal(records.requests('implementation').length,1);}
});

test('secretary work cancel checks its original queue after registration commits before a chat link can be saved',async t=>{
 const f=await secretaryWorkPage(t,'no-coordinate'),body=f.workBody();await supplementPost(f,'ask',body);await f.wait(body.conversationId,v=>v.messages[0]?.status==='completed');
 const register=QueueStore.prototype.registerIssueImplementation;QueueStore.prototype.registerIssueImplementation=function(...args){const result=register.apply(this,args);throw new Error('fixture_after_registration_commit');};
 try{const continued=await supplementPost(f,'continue-work',{requestId:body.requestId});assert.equal(continued.value.error,'fixture_after_registration_commit');}finally{QueueStore.prototype.registerIssueImplementation=register;}
 const db=new DatabaseSync(join(f.project.root,'project-chats','conversations.sqlite'));try{assert.equal(db.prepare('SELECT original_request FROM task_work_requests WHERE id=?').get(body.requestId)!.original_request,null);}finally{db.close();}
 const records=f.messages.q.issueImplementations(),original=records.original('implementation',body.requestId),trace=await f.trace();assert.equal(original.origin!.text,body.question);assert.equal(records.state('implementation',body.requestId).phase,'registered');
 const stopped=await supplementPost(f,'stop-work',{requestId:body.requestId});assert.equal(stopped.status,200);assert.equal(stopped.value.stopped,true);
 const cancelled=await supplementPost(f,'cancel-work',{requestId:body.requestId});assert.equal(cancelled.status,200);assert.equal(cancelled.value.originalRegistered,true);assert.equal(cancelled.value.original.status,'cancelled_unstarted');const view=(await f.get('/api/project-secretary/conversations/'+body.conversationId)).value;assert.equal(view.workRequests[0].originalRequestId,body.requestId);assert.equal(view.workRequests[0].original.status,'cancelled_unstarted');assert.equal((await supplementPost(f,'continue-work',{requestId:body.requestId})).status,503);assert.deepEqual(records.original('implementation',body.requestId),original);assert.deepEqual(await f.trace(),trace);assert.equal(f.ledger!.state().claims.length,0);
});

test('secretary work rejected late cancel preserves observation until the same original complete result returns',async t=>{
 let f:Awaited<ReturnType<typeof secretaryWorkPage>>|undefined,release!:()=>void,signal!:()=>void;const reached=new Promise<void>(r=>signal=r),blocked=new Promise<void>(r=>release=r);f=await secretaryWorkPage(t,'coordinate',async()=>{if(f?.messages.q.issueImplementations().requests('implementation').some(s=>s.phase==='active_or_unknown')){signal();await blocked;}},'no_change');
 try{const body=f.workBody();await supplementPost(f,'ask',body);let timeout:ReturnType<typeof setTimeout>|undefined;try{await Promise.race([reached,new Promise((_,reject)=>timeout=setTimeout(()=>reject(new Error('fixture_dispatch_not_reached')),10000))]);}finally{clearTimeout(timeout);}await f.wait(body.conversationId,v=>v.messages[0]?.status==='completed');const cancelled=await supplementPost(f,'cancel-work',{requestId:body.requestId}),during=(await f.get('/api/project-secretary/conversations/'+body.conversationId)).value;assert.equal(cancelled.status,503);assert.equal(cancelled.value.error,'implementation_sent_or_unknown_cannot_cancel');assert.equal(during.workRequests[0].cancelRequested,true);assert.equal(during.workRequests[0].original.controllerActive,true);assert.equal(during.workRequests[0].originalRequestId,body.requestId);release();const done=await f.wait(body.conversationId,v=>v.workRequests[0]?.original?.status==='no_change'&&v.workRequests[0].original.resourcesSettled&&!v.workRequests[0].original.controllerActive);assert.equal(done.workRequests[0].cancelRequested,true);assert.equal(done.workRequests[0].original.report.completeCapture,true);assert.equal(done.workRequests[0].original.H1,null);assert.equal((await f.trace()).filter((r:any)=>r.kind==='model-input').length,2);
 }finally{release();}
});


test('completed secretary work and supplement remain readable after their execution source is removed', async t => {
  const f = await secretaryWorkPage(t);
  const capacity = new DatabaseSync(join(f.ledger!.root, 'original-fixture.sqlite'));
  capacity.exec('UPDATE capacity SET n=2');
  capacity.close();
  const binary = f.project.config.codexExecutable;
  const script = await readFile(binary, 'utf8');
  const readStage = "if(stage==='tongxu_read_file'){";
  assert.ok(script.includes(readStage));
  await writeFile(binary, script.replace(readStage,
    "if(stage==='tongxu_read_file'&&context.request?.continuation){finish({candidateH:context.candidate.H,decision:'no_change',report:'The historical supplement checked the original committed result.'});return;}" + readStage));
  const body = f.workBody();
  assert.equal((await supplementPost(f, 'ask', body)).status, 202);
  await f.wait(body.conversationId, value => value.workRequests[0]?.original?.status === 'completed'
    && value.workRequests[0].original.resourcesSettled && !value.workRequests[0].original.controllerActive);
  const {title, ...target} = (await f.get('/api/project-secretary')).value.supplementTargets[0];
  const supplement = {conversationId: body.conversationId, requestId: randomUUID(), target,
    text: 'Read the completed original result and preserve the full reply in this conversation.'};
  assert.equal((await supplementPost(f, 'supplement', supplement)).status, 202);
  const compiled = 'supplement-' + supplement.requestId;
  assert.equal((await f.settled(compiled)).status, 'no_change');
  const before = (await f.get('/api/project-secretary/conversations/' + body.conversationId)).value;
  const trace = await f.trace();
  const eventCount = () => {
    const db = new DatabaseSync(join(f.messages.store, 'queue.sqlite'), {readOnly: true});
    try { return db.prepare('SELECT COUNT(*) AS n FROM events').get()!.n; }
    finally { db.close(); }
  };
  const events = eventCount();
  await f.app.close();
  const catalogPath = join(f.project.root, 'implementation-catalog.json');
  const currentEntry = {...f.entry, id: 'current-source'};
  await writeFile(catalogPath, JSON.stringify({schemaVersion: 1, kind: 'tongxu-issue-implementation-catalog', entries: [currentEntry]}));
  const plan = JSON.parse(await readFile(f.planPath, 'utf8'));
  plan.issueImplementation.sha256 = hash(await readFile(catalogPath));
  await writeFile(f.planPath, JSON.stringify(plan));
  const app = await startWorkbench(f.planPath, undefined, {githubReader: f.github});
  let appOpen = true;
  t.after(async () => { if (appOpen) await app.close(); });
  const url = new URL(app.url);
  const headers = {...f.headers, Authorization: 'Bearer ' + url.hash.slice(1)};
  await fetch(url.origin + '/api/github/projects', {headers});
  const get = async (path: string) => (await fetch(url.origin + path, {headers})).json() as Promise<any>;
  for (let n = 0; n < 2; n++) {
    const recovered = await get('/api/project-secretary/conversations/' + body.conversationId);
    assert.equal(recovered.workRequests[0].original?.historical, true, JSON.stringify(recovered.workRequests[0]));
    assert.deepEqual(recovered.workRequests[0].original.report, before.workRequests[0].original.report);
    assert.equal(recovered.workRequests[0].original.permissionsGranted, false);
    assert.equal(recovered.supplements[0].original.historical, true);
    assert.equal(recovered.supplements[0].original.ready, false);
    assert.equal(recovered.supplements[0].original.successful, false);
    assert.deepEqual(recovered.supplements[0].original.report, before.supplements[0].original.report);
    assert.equal(recovered.supplements[0].original.operation, before.supplements[0].original.operation);
  }
  assert.deepEqual((await get('/api/project-secretary')).supplementTargets, []);
  assert.deepEqual((await get('/api/state')).tasks, []);
  const post = async (action: string, value: unknown) => fetch(url.origin + '/api/project-secretary/' + action,
    {method: 'POST', headers: {...headers, Origin: url.origin, 'Content-Type': 'application/json'}, body: JSON.stringify(value)});
  for (const action of ['continue-work', 'stop-work', 'cancel-work']) {
    assert.equal((await post(action, {requestId: body.requestId})).status, 503);
  }
  assert.equal((await post('supplement', {...supplement, requestId: randomUUID()})).status, 503);
  await post('continue-supplements', {target});
  assert.deepEqual(await f.trace(), trace);
  assert.equal(eventCount(), events);

  const resourceClaimsBeforeHistory = f.ledger!.state().claims;
  const resourceSettlementsBeforeHistory = f.ledger!.state().settlements;
  appOpen = false;
  await app.close();
  await writeFile(catalogPath, JSON.stringify({schemaVersion: 1, kind: 'tongxu-issue-implementation-catalog', entries: []}));
  plan.issueImplementation.sha256 = hash(await readFile(catalogPath));
  const retainedSource = {id: 'retained-history', title: 'Original completed task', store: f.messages.store, item: target.task};
  plan.sources = [retainedSource];
  await writeFile(f.planPath, JSON.stringify(plan));
  for (let cold = 0; cold < 2; cold++) {
    const historyApp = await startWorkbench(f.planPath, undefined, {githubReader: f.github});
    try {
      const historyUrl = new URL(historyApp.url), historyHeaders = {...f.headers, Authorization: 'Bearer ' + historyUrl.hash.slice(1)};
      const read = async (path: string) => (await fetch(historyUrl.origin + path, {headers: historyHeaders})).json() as Promise<any>;
      const action = async (path: string, value: unknown) => fetch(historyUrl.origin + '/api/project-secretary/' + path,
        {method: 'POST', headers: {...historyHeaders, Origin: historyUrl.origin, 'Content-Type': 'application/json'}, body: JSON.stringify(value)});
      await read('/api/github/projects');
      const state = await read('/api/state');
      assert.equal(state.tasks.length, 1);assert.equal(state.tasks[0].available, true);assert.equal(state.project.unresolvedSourceCount, 0);
      for (let repeat = 0; repeat < 2; repeat++) {
        const recovered = await read('/api/project-secretary/conversations/' + body.conversationId);
        assert.equal(recovered.workRequests[0].original?.historical, true);
        assert.deepEqual(recovered.workRequests[0].original.report, before.workRequests[0].original.report);
        assert.equal(recovered.workRequests[0].original.permissionsGranted, false);
        assert.equal(recovered.supplements[0].original.historical, true);
        assert.equal(recovered.supplements[0].original.ready, false);assert.equal(recovered.supplements[0].original.successful, false);
        assert.deepEqual(recovered.supplements[0].original.report, before.supplements[0].original.report);
      }
      const choices = await read('/api/project-secretary');
      assert.deepEqual(choices.supplementTargets, []);assert.deepEqual(choices.work.options, []);
      const wrongAccount = await fetch(historyUrl.origin + '/api/project-secretary/conversations/' + body.conversationId,
        {headers: {...historyHeaders, 'X-Tongxu-Account': '8'}});
      assert.notEqual(wrongAccount.status, 200);
      for (const name of ['continue-work', 'stop-work', 'cancel-work']) assert.equal((await action(name, {requestId: body.requestId})).status, 503);
      assert.equal((await action('supplement', {...supplement, requestId: randomUUID()})).status, 503);
      await action('continue-supplements', {target});
      assert.deepEqual(await f.trace(), trace);assert.equal(eventCount(), events);assert.deepEqual(f.ledger!.state().claims, resourceClaimsBeforeHistory);assert.deepEqual(f.ledger!.state().settlements, resourceSettlementsBeforeHistory);
    } finally { await historyApp.close(); }
  }

  const historicalControls = async (entries: typeof currentEntry[], sources: Array<{store:string;item:string}> = [], repository = entries[0]?.repository ?? f.entry.repository) => {
    const path = join(f.project.root, 'history-catalog-' + randomUUID() + '.json');
    await writeFile(path, JSON.stringify({schemaVersion: 1, kind: 'tongxu-issue-implementation-catalog', entries}));
    return IssueImplementationControls.load(path, hash(await readFile(path)), repository,
      async () => { throw new Error('history_must_not_refresh_the_adopted_issue'); }, async () => {}, async () => sources);
  };
  const controls = await historicalControls([currentEntry]);
  const origin = f.messages.q.issueImplementations().original('implementation', body.requestId).origin!;
  const work = {origin, original: {requestId: body.requestId, linked: false}};
  const readOnlyControls = await historicalControls([], [retainedSource]);
  assert.deepEqual((await readOnlyControls.readProjectWork('implementation', 74, work))!.report, before.workRequests[0].original.report);
  assert.deepEqual((await readOnlyControls.readSupplement(target, compiled, supplement.text)).report, before.supplements[0].original.report);
  await assert.rejects(readOnlyControls.readProjectWork('implementation', 74, {...work, origin: {...origin, text: origin.text + ' replaced'}}), /project_work_original_mismatch/);
  await assert.rejects(readOnlyControls.readProjectWork('implementation', 74, {...work, original: {...work.original, requestId: compiled}}), /implementation_history_not_configured/);
  await assert.rejects(readOnlyControls.readProjectWork('implementation', 75, work), /project_work_original_mismatch/);
  await assert.rejects(readOnlyControls.readSupplement(target, compiled, supplement.text + ' changed'), /compiled_target_changed/);
  for (const changed of [
    {...work, origin: {...origin, text: origin.text + ' replaced'}},
    {...work, original: {...work.original, linked: true}},
    {...work, original: {...work.original, requestId: compiled}},
  ]) await assert.rejects(controls.readProjectWork('implementation', 74, changed), /project_work_original_mismatch/);
  await assert.rejects(controls.readProjectWork('implementation', 75, work), /project_work_original_mismatch/);
  for (const changed of [{...target, task: 'f'.repeat(64)}, {...target, operation: 'wrong-operation'}]) {
    await assert.rejects(controls.readSupplement(changed, compiled, supplement.text), /compiled_target_changed/);
  }
  await assert.rejects(controls.readSupplement(target, compiled, supplement.text + ' changed'), /compiled_target_changed/);
  await assert.rejects(controls.readSupplement(target, body.requestId, supplement.text), /compiled_target_changed/);
  const definition=TaskRecords.prototype.definition;
  const childTask=f.messages.q.issueImplementations().state('implementation',compiled).task;
  for(const changed of [{repository:'fixture/other'},{target:'other-target'}]){
    TaskRecords.prototype.definition=function(this:TaskRecords,id:string){
      const original=definition.call(this,id);
      return id===childTask?{...original,...changed}:original;
    };
    try{await assert.rejects(controls.readSupplement(target,compiled,supplement.text),/implementation_history_project_mismatch/);}
    finally{TaskRecords.prototype.definition=definition;}
  }
  const unavailable = await historicalControls([]);
  await assert.rejects(unavailable.readProjectWork('implementation', 74, work), /implementation_history_not_configured/);
  await assert.rejects(unavailable.readSupplement(target, compiled, supplement.text), /implementation_history_not_configured/);
  const wrongTask = await historicalControls([], [{store: f.messages.store, item: f.messages.item}]);
  await assert.rejects(wrongTask.readProjectWork('implementation', 74, work), /implementation_history_not_configured/);
  await assert.rejects(wrongTask.readSupplement(target, compiled, supplement.text), /implementation_history_not_configured/);
  const wrongProject = await historicalControls([], [retainedSource], 'fixture/other');
  await assert.rejects(wrongProject.readProjectWork('implementation', 74, work), /implementation_history_project_mismatch/);
  await assert.rejects(wrongProject.readSupplement(target, compiled, supplement.text), /implementation_history_project_mismatch/);
  const otherProject = await historicalControls([{...currentEntry, repository: 'fixture/other'}]);
  await assert.rejects(otherProject.readProjectWork('implementation', 74, work), /implementation_history_project_mismatch/);
  await assert.rejects(otherProject.readSupplement(target, compiled, supplement.text), /implementation_history_project_mismatch/);
  for (const id of [body.requestId, compiled]) {
    const state = f.messages.q.issueImplementations().state('implementation', id);
    const path = join(state.plan.operationRoot, 'implementer', 'completed.json');
    const original = await readFile(path);
    try {
      await writeFile(path, '{}');
      if (id === body.requestId) await assert.rejects(controls.readProjectWork('implementation', 74, work));
      await assert.rejects(controls.readSupplement(target, compiled, supplement.text));
    } finally { await writeFile(path, original); }
  }
  const copiedStore = join(f.project.root, 'copied-queue');
  await cp(f.messages.store, copiedStore, {recursive: true});
  for (const name of ['queue.sqlite', 'queue.sqlite-wal', 'queue.sqlite-shm']) await rm(join(copiedStore, name), {force: true});
  const db = new DatabaseSync(join(f.messages.store, 'queue.sqlite'), {readOnly: true});
  try { await backup(db, join(copiedStore, 'queue.sqlite')); }
  finally { db.close(); }
  await chmod(join(copiedStore, 'queue.sqlite'), 0o600);
  const ambiguous = await historicalControls([], [retainedSource, {...retainedSource, store: copiedStore}]);
  await assert.rejects(ambiguous.readProjectWork('implementation', 74, work), /implementation_history_ambiguous/);
  await assert.rejects(ambiguous.readSupplement(target, compiled, supplement.text), /implementation_history_ambiguous/);
  const broken = new DatabaseSync(join(copiedStore, 'queue.sqlite'));
  try { broken.prepare("DELETE FROM events WHERE kind='issue_implementation_registered' AND json_extract(data,'$.value.id')=?").run(body.requestId); }
  finally { broken.close(); }
  const damaged = await historicalControls([{...currentEntry, id: 'broken-source', store: copiedStore}, currentEntry]);
  await assert.rejects(damaged.readProjectWork('implementation', 74, work), /implementation_request_not_registered/);
  await assert.rejects(damaged.readSupplement(target, compiled, supplement.text), /implementation_request_not_registered/);
  assert.equal((await controls.readProjectWork('implementation', 74, work))!.historical, true);
  assert.equal((await controls.readSupplement(target, compiled, supplement.text)).historical, true);
  await assert.rejects(controls.begin('implementation', body.requestId), /implementation_project_not_selected/);
  await assert.rejects(controls.stop('implementation', body.requestId), /implementation_project_not_selected/);
  await assert.rejects(controls.cancelSupplement(target, compiled, supplement.text), /implementation_project_not_selected/);
  assert.deepEqual(await f.trace(), trace);
  assert.equal(eventCount(), events);
});


for (const outcome of ['no_change', 'incomplete'] as const) test('historical secretary work preserves ' + outcome + ' without enabling execution', async t => {
  const f = await secretaryWorkPage(t, 'coordinate', undefined, outcome);
  const body = f.workBody();
  assert.equal((await supplementPost(f, 'ask', body)).status, 202);
  const before = await f.wait(body.conversationId, value => value.workRequests[0]?.original
    && !value.workRequests[0].original.controllerActive && value.messages[0]?.status === 'completed');
  const trace = await f.trace();
  await f.app.close();
  const path = join(f.project.root, 'implementation-catalog.json');
  await writeFile(path, JSON.stringify({schemaVersion: 1, kind: 'tongxu-issue-implementation-catalog', entries: [{...f.entry, id: 'current-source'}]}));
  const plan = JSON.parse(await readFile(f.planPath, 'utf8'));
  plan.issueImplementation.sha256 = hash(await readFile(path));
  await writeFile(f.planPath, JSON.stringify(plan));
  const app = await startWorkbench(f.planPath, undefined, {githubReader: f.github});
  t.after(() => app.close());
  const url = new URL(app.url), headers = {...f.headers, Authorization: 'Bearer ' + url.hash.slice(1)};
  await fetch(url.origin + '/api/github/projects', {headers});
  const recovered = await (await fetch(url.origin + '/api/project-secretary/conversations/' + body.conversationId, {headers})).json() as any;
  if (outcome === 'no_change') {
    assert.equal(recovered.workRequests[0].original.historical, true);
    assert.equal(recovered.workRequests[0].original.H1, null);
    assert.deepEqual(recovered.workRequests[0].original.report, before.workRequests[0].original.report);
  } else {
    assert.equal(recovered.workRequests[0].original, null);
    assert.equal(recovered.workRequests[0].problem, 'implementation_history_incomplete');
  }
  assert.deepEqual(await f.trace(), trace);
});


test('fixed preparation environment uses no source mounts, binds original evidence and preserves stop/unknown',async t=>{
 const f=await fixture(t,'',false);fixtureRoots.get(t)!.push(f.root);const H='a'.repeat(40),T='b'.repeat(40),directory=join(f.root,'work-environment');
 const observed=await prepareWorkEnvironment(docker,directory,H,T,{refresh:async()=>{},start:effect=>effect()});assert.equal(observed.sourceMounted,false);assert.equal(observed.networkAccess,false);assert.equal(observed.observed.workPresent,false);assert.equal(typeof observed.observed.childProcess,'boolean');assert.deepEqual(await readWorkEnvironment(directory,H,T),observed);
 const recordPath=join(directory,'capability/execution.json'),bytes=await readFile(recordPath),record=JSON.parse(bytes.toString());assert.deepEqual(record.paths,{});assert.ok(record.createArgs.includes('--network=none'));assert.equal(record.createArgs.includes('--mount'),false);assert.equal(record.binding.head,H);assert.equal(record.binding.tree,T);
 const proofPath=join(directory,'observation.json'),proofBytes=await readFile(proofPath),proof=JSON.parse(proofBytes.toString());
 for(const change of [{imageId:'sha256:'+'c'.repeat(64)},{configuration:{...proof.configuration,image:'sha256:'+'d'.repeat(64)}}]){await writeFile(proofPath,canonical({...proof,...change}));await assert.rejects(readWorkEnvironment(directory,H,T),/binding_changed/);}await writeFile(proofPath,proofBytes);
 await assert.rejects(readWorkEnvironment(directory,'c'.repeat(40),T),/binding_changed/);
 const out=join(directory,'capability/stdout'),original=await readFile(out);await writeFile(out,'{}');await assert.rejects(readWorkEnvironment(directory,H,T),/evidence_changed/);await writeFile(out,original);
 await writeFile(recordPath,canonical({...record,phase:'unknown'}));await assert.rejects(assertWorkEnvironmentEnded(directory,docker),/original_unknown/);await writeFile(recordPath,bytes);await assertWorkEnvironmentEnded(directory,docker);
 const stopped=join(f.root,'stopped-work-environment');await assert.rejects(prepareWorkEnvironment(docker,stopped,H,T,{start:()=>{throw Error('synthetic_stopped_before_probe');}}));assert.equal(await exists(join(stopped,'capability')),false);await assertWorkEnvironmentEnded(stopped,docker);
});


// Reproduce the historic early registration and pre-handoff rejection only in
// a public synthetic fixture. The child controller genuinely exits; no PID or
// source proof is fabricated, and no real model is invoked.
async function metadataFirstInputFixture(t:TestContext,legacyProfile=true){
 const register=IssueImplementations.prototype.register,bind=IssueImplementations.prototype.bind;let f:Awaited<ReturnType<typeof unsentImplementation>>;
 // Explicit historic fixture before registration, never mutate accepted bytes.
 if(legacyProfile){IssueImplementations.prototype.register=function(source,request,...args){
   // Construct the old tuple before this request or plan is accepted. No model
   // input or queue plan binding has been persisted at this boundary.
   delete request.editProfile;const root=request.workspaceRequest.executionRoot;
   for(const path of [join(root,'plan.json'),join(root,'config.json'),root+'-implementation-config.json']){const value=JSON.parse(fsSync.readFileSync(path,'utf8'));delete value.editProfile;fsSync.writeFileSync(path,canonical(value));}
   const path=join(root,'preparation-intent.json'),intent=JSON.parse(fsSync.readFileSync(path,'utf8'));intent.configSha256=hash(fsSync.readFileSync(join(root,'config.json')));fsSync.writeFileSync(path,canonical(intent));return register.call(this,source,request,...args);
  };IssueImplementations.prototype.bind=function(source,id,value){return bind.call(this,source,id,{...value,sha256:hash(fsSync.readFileSync(value.path))});};}
 try{f=await unsentImplementation(t,true);}finally{IssueImplementations.prototype.register=register;IssueImplementations.prototype.bind=bind;}
 const fixed=f.original.plan,{readOwnerSource}=await import('../../src/authority-source.js'),profile=f.messages.q.authority().configuration().profile,refs=new Map<string,any>();
 for(const authorization of Object.values(fixed.authorization) as string[])for(const r of f.messages.q.authority().sourceRequests(authorization))refs.set(r.proposalSha256,r);
 const observations=[];for(const ref of refs.values())observations.push(await readOwnerSource(profile,ref.proposalSha256,ref.commentId,join(f.project.root,'legacy-observation-'+ref.proposalSha256)));
 f.messages.q.issueImplementations().dispatch('implementation',f.id,observations);
 const script=`import{readFile}from'node:fs/promises';import{runIssueImplementation}from ${JSON.stringify(new URL('../../src/issue-implementation.js',import.meta.url).href)};import{RepairTools,checkRepairIndex,tree}from ${JSON.stringify(new URL('../../src/repair-workspace.js',import.meta.url).href)};RepairTools.prototype.check=async function(){const current=await tree(this.workspace,true);await checkRepairIndex(this.workspace,this.operation,this.grant.allowedPaths,current);return current;};try{await runIssueImplementation(${JSON.stringify(fixed.path)},${JSON.stringify(fixed.sha256)},${JSON.stringify(fixed.request)},${JSON.stringify(fixed.operationRoot)},{refresh:async()=>{},unsent:()=>{},check:effect=>effect?.(),dispatch:()=>{throw Error('fixture_unexpected_task_input')}});}catch(e){if(e.message!=='repair_index_file_type_unsupported')throw e;console.log(e.message);}`;
 const child=await exec(process.execPath,['--input-type=module','--eval',script],{timeout:60000,maxBuffer:1024*1024});assert.match(child.stdout,/repair_index_file_type_unsupported/);
 const native=join(f.operation,'implementer'),stdin=await readFile(join(native,'stdin.ndjson'));assert.equal(stdin.toString().includes('turn/start'),false);assert.equal((await readFile(f.project.trace,'utf8')).includes('model-input'),false);
 const pageSettled=async()=>{for(let i=0;i<1000;i++){const s=(await f.get()).value.entries[0].requests.find((x:any)=>x.id===f.id);if(!s.controllerActive&&(s.status||s.reason))return s;await new Promise(r=>setTimeout(r,20));}throw Error('first_input_fixture_timeout');};return {...f,fixed,native,pageSettled};
}
for(const legacyProfile of [true,false])test('first input explicit continuation preserves '+(legacyProfile?'legacy':'literal-edits-v1')+' metadata, baseline, claim and complete capture association',async t=>{
 const f=await metadataFirstInputFixture(t,legacyProfile),{readFirstSendProof}=await import('../../src/implementation-first-send.js'),candidate=f.messages.q.issueImplementations().firstSendCandidate('implementation',f.id),proof=await readFirstSendProof(candidate.plan,candidate.origin),claims=f.ledger!.state().claims.length;
 const oldFiles=proof.record.files;assert.equal((await f.control().firstInputContinuation('implementation',f.id)).eligible,true);await f.control().begin('implementation',f.id);await f.control().drain();assert.equal((await readFile(f.project.trace,'utf8')).includes('model-input'),false);
 // The normal HTTP action is explicit; a repeated click shares the active run.
 assert.equal((await f.post('continue-first-input',{requestId:f.id})).status,202);await f.post('continue-first-input',{requestId:f.id});const done=await f.pageSettled();assert.equal(done.status,'completed',JSON.stringify(done));
 const state=f.messages.q.issueImplementations().state('implementation',f.id);assert.equal(state.operation,f.original.operation);assert.equal(state.requestSha256,f.original.requestSha256);assert.equal(f.ledger!.state().claims.length,claims);assert.equal(f.ledger!.state().settlements.length,1);
 const report=await f.control().report('implementation',f.id);assert.equal(report.completeCapture,true);assert.equal(report.firstInputContinuation.firstInputSha256,proof.record.firstInputSha256);assert.equal(report.H1,done.H1);const ownerProof=await f.control().ownerFeedbackProof(f.messages.store,{source:'implementation',requestId:f.id,task:state.task,operation:state.operation,requestSha256:state.requestSha256});assert.ok(ownerProof.files.some(x=>x.path.startsWith(report.firstInputContinuation.nativeDirectory)));
 for(const [name,sha] of Object.entries(oldFiles))assert.equal(hash(await readFile(join(f.fixed.request.workspaceRequest.executionRoot,name))),sha);
 assert.equal(await git(f.fixed.workspace,['rev-parse',done.H0+':omitted-link']),await git(f.fixed.workspace,['rev-parse',done.H1+':omitted-link']));
 const inputs=JSON.parse(await readFile(join(report.firstInputContinuation.nativeDirectory,'inputs.json'),'utf8'));assert.equal(hash(inputs[0].input),proof.record.firstInputSha256);const trace=await readFile(f.project.trace);assert.equal(trace.toString().split('model-input').length-1,1);
 await f.post('start',{requestId:f.id});await f.post('continue-first-input',{requestId:f.id});await f.pageSettled();assert.deepEqual(await readFile(f.project.trace),trace);
 const {assertImplementationOwnerSourceSync,readImplementationResult}=await import('../../src/implementation-owner-feedback.js'),inputPath=join(report.firstInputContinuation.nativeDirectory,'inputs.json'),originalInput=await readFile(inputPath);await writeFile(inputPath,'[]');assert.throws(()=>assertImplementationOwnerSourceSync(ownerProof),/original_capture_changed/);await assert.rejects(f.control().report('implementation',f.id));await writeFile(inputPath,originalInput);
 const oldStderr=join(f.native,'stderr.txt'),oldBytes=await readFile(oldStderr);await writeFile(oldStderr,'changed old metadata');await assert.rejects(f.control().report('implementation',f.id),/original_changed/);await writeFile(oldStderr,oldBytes);
 const foreign=structuredClone(state);foreign.result.firstInputContinuation.nativeDirectory=f.native;await assert.rejects(readImplementationResult(foreign),/capture_changed/);await f.reopen();assert.equal((await f.control().report('implementation',f.id)).H1,done.H1);assert.deepEqual(await readFile(f.project.trace),trace);
 const db=new DatabaseSync(join(f.messages.store,'queue.sqlite'));try{assert.equal((db.prepare("SELECT count(*) n FROM events WHERE kind='issue_implementation_dispatched'").get() as any).n,1);}finally{db.close();}
});
test('first input metadata proof rejects live controllers, intents, damaged or ambiguous baseline before a new capture',async t=>{
 const f=await metadataFirstInputFixture(t),{readFirstSendProof}=await import('../../src/implementation-first-send.js'),candidate=f.messages.q.issueImplementations().firstSendCandidate('implementation',f.id),leasePath=join(f.fixed.workspace,'.git/tongxu-writer.json'),lease=await readFile(leasePath),native=f.native,trace=await readFile(f.project.trace);
 for(const change of ['controller','native','intent','inputs','tool','partial','capture','remote','account','unknown-notification','source','baseline','ambiguous','handoff','index'] as const){
  const restores:Array<()=>Promise<any>>=[];
  if(change==='controller'){await writeFile(leasePath,canonical({...JSON.parse(lease.toString()),controllerPid:process.pid}));restores.push(()=>writeFile(leasePath,lease));}
  if(change==='native'){const p=join(native,'process.json'),b=await readFile(p);await writeFile(p,canonical({pid:process.pid}));restores.push(()=>writeFile(p,b));}
  if(change==='intent'){const p=join(native,'turn-1-intent.json');await writeFile(p,'{}');restores.push(()=>rm(p));}
  if(change==='inputs'||change==='tool'){const p=join(native,change==='inputs'?'inputs.json':'native-tool-transports.json');await writeFile(p,'[]');restores.push(()=>rm(p));}
  if(change==='partial'||change==='capture'){const p=join(native,change==='partial'?'stdin.ndjson':'stdout.ndjson'),b=await readFile(p);await writeFile(p,change==='partial'?b.subarray(0,b.length-1):Buffer.concat([b,Buffer.from('{}\n')]));restores.push(()=>writeFile(p,b));}
  if(change==='remote'||change==='account'||change==='unknown-notification'){const p=join(native,'stdout.ndjson'),b=await readFile(p),statusPath=join(native,'capture-status.json'),status=await readFile(statusPath),rows=b.toString().trim().split('\n').map(x=>JSON.parse(x));if(change==='unknown-notification')rows.push({method:'unrecognized/notification',params:{}});else if(change==='remote')rows.find(x=>x.method==='remoteControl/status/changed').params.status='enabled';else rows.find(x=>x.method==='account/updated').params.planType='foreign-plan';const changed=Buffer.from(rows.map(x=>JSON.stringify(x)).join('\n')+'\n'),record=JSON.parse(status.toString());record.files['stdout.ndjson']=hash(changed);await writeFile(p,changed);await writeFile(statusPath,JSON.stringify(record));restores.push(()=>writeFile(p,b),()=>writeFile(statusPath,status));}
  if(change==='source'){const p=join(f.fixed.workspace,f.fixed.request.workspaceRequest.allowedPaths[0]),b=await readFile(p);await writeFile(p,Buffer.concat([b,Buffer.from('// external change\n')]));restores.push(()=>writeFile(p,b));}
  if(change==='baseline'){const dirs=(await readdir(f.fixed.request.workspaceRequest.executionRoot)).filter(n=>n.startsWith('preflight-tests-')),p=join(f.fixed.request.workspaceRequest.executionRoot,dirs[0]!,'result.json'),b=await readFile(p);await writeFile(p,canonical({...JSON.parse(b.toString()),passed:true}));restores.push(()=>writeFile(p,b));}
  if(change==='ambiguous'){const p=join(f.fixed.request.workspaceRequest.executionRoot,'preflight-tests-ambiguous');await mkdir(p);restores.push(()=>rm(p,{recursive:true}));}
  if(change==='handoff'){const p=join(f.operation,'handoff-unknown.json');await writeFile(p,'{}');restores.push(()=>rm(p));}
  if(change==='index'){const p=join(f.fixed.workspace,'.git/index'),b=await readFile(p);await git(f.fixed.workspace,['update-index','--force-remove','omitted-link']);restores.push(()=>writeFile(p,b));}
  try{await assert.rejects(readFirstSendProof(candidate.plan,candidate.origin));assert.equal(await exists(join(f.operation,'first-input')),false);assert.deepEqual(await readFile(f.project.trace),trace);}finally{for(const restore of restores)await restore();}
 }
 await f.control().stop('implementation',f.id);assert.equal((await f.control().firstInputContinuation('implementation',f.id)).eligible,false);await f.post('continue-first-input',{requestId:f.id});await f.pageSettled();assert.equal(await exists(join(f.operation,'first-input')),false);assert.deepEqual(await readFile(f.project.trace),trace);
});

for(const projectFiles of [true,false])test('first dispatch intent with zero wire input recovers the same '+(projectFiles?'projectFiles':'selected_files')+' request',async t=>{
 const f=await implementationEntry(t,false,'normal',!projectFiles,projectFiles);
 const open=async()=>IssueImplementationControls.load(f.catalogPath,hash(await readFile(f.catalogPath)),f.entry.repository,f.readIssue,async()=>{});
 let controls=await open();t.after(()=>controls.drain());
 const id='registered-intent-without-wire',operation=join(f.entry.root,id,'operation'),native=join(operation,'implementer');
 const settled=async()=>{
  const until=Date.now()+60000;
  let latest;
  while(Date.now()<until){
   const row=(await controls.state())[0]!.requests.find(r=>r.id===id);
   if(row&&!row.controllerActive&&(row.reason||row.status||row.phase==='active_or_unknown'))return row;
   latest=row;
   await new Promise(resolve=>setTimeout(resolve,40));
  }
  assert.fail('first_dispatch_fixture_timeout '+JSON.stringify(latest));
 };
 const originalRequest=LiveProcess.prototype.request;
 let reads=0;
 function closeAfterUsage(this:LiveProcess,...args:Parameters<LiveProcess['request']>){
  const reply=originalRequest.apply(this,args);
  if(this.directory!==native||args[0]!=='account/rateLimits/read'||++reads!==2)return reply;
  // Drain this actual fixture subprocess after the last rate-limit reply.
  // The real runner persists the intent and dispatch, then rejects before sending.
  return reply.then(async value=>{await this.close();return value;});
 }
 const script=await readFile(f.project.config.codexExecutable,'utf8'),needle="const v=JSON.parse(m.result.contentItems[0].text);";
 assert.ok(script.includes(needle));
 await writeFile(f.project.config.codexExecutable,script.replace(needle,needle+
   "if(stage==='tongxu_read_file'){finish({candidateH:context.candidate.H,decision:'no_change',report:'Explicit fixture only reads after first-input recovery.'});return;}"));
 await controls.prepare('implementation',{requestId:id,issueNumber:74});
 if(projectFiles){
  // Use a separate original controller so recovery also sees an ended lease PID.
  const childScript=`
import {LiveProcess} from ${JSON.stringify(new URL('../../src/live-process.js',import.meta.url).href)};
import {IssueImplementationControls} from ${JSON.stringify(new URL('../../src/issue-implementation-controls.js',import.meta.url).href)};
const native=${JSON.stringify(native)},originalRequest=LiveProcess.prototype.request;
let reads=0;
LiveProcess.prototype.request=${closeAfterUsage.toString()};
const controls=await IssueImplementationControls.load(${JSON.stringify(f.catalogPath)},${JSON.stringify(hash(await readFile(f.catalogPath)))},
 ${JSON.stringify(f.entry.repository)},async()=>(${JSON.stringify(await f.readIssue())}),async()=>{});
await controls.begin('implementation',${JSON.stringify(id)});
for(let attempt=0;attempt<500;attempt++){
 const row=(await controls.state())[0].requests[0];
 if(!row.controllerActive&&row.reason)break;
 await new Promise(r=>setTimeout(r,20));
}
await controls.drain();
`;
  await exec(process.execPath,['--input-type=module','--eval',childScript],{timeout:90000});
 }else{
  t.mock.method(LiveProcess.prototype,'request',closeAfterUsage);
  await controls.begin('implementation',id);
 }
 const waiting=await settled();assert.equal(waiting.phase,'active_or_unknown',JSON.stringify(waiting));
 assert.equal(waiting.reason,'executor_closed');
 const records=f.messages.q.issueImplementations(),before=records.state('implementation',id),candidate=records.firstSendCandidate('implementation',id);
 const {readFirstSendProof}=await import('../../src/implementation-first-send.js');
 const wirePath=join(native,'stdin.ndjson'),wire=await readFile(wirePath),originalIntent=await readFile(join(native,'turn-1-intent.json'));
 const capturePath=join(native,'capture-status.json'),capture=await readFile(capturePath);
 assert.ok(!wire.toString().includes('turn/start'));assert.ok(!(await readFile(f.project.trace,'utf8')).includes('model-input'));
 if(!projectFiles)await assert.rejects(readFirstSendProof(candidate.plan,candidate.origin),/controller_active_or_unknown/);
 const proof=await readFirstSendProof(candidate.plan,candidate.origin,!projectFiles);
 assert.equal(proof.record.dispatchIntentSha256,hash(originalIntent));
 assert.equal(proof.baseline===null,projectFiles);
 const attempted=JSON.parse(await readFile(join(native,'expected-requests.json'),'utf8')).at(-1);
 assert.equal(attempted.method,'turn/start');
 const withTurn=Buffer.concat([wire,Buffer.from(JSON.stringify(attempted)+'\n')]);
 await writeFile(wirePath,withTurn);
 const status=JSON.parse(capture.toString());status.files['stdin.ndjson']=hash(withTurn);await writeFile(capturePath,canonical(status));
 await assert.rejects(readFirstSendProof(candidate.plan,candidate.origin,true),/metadata_unknown/);
 await writeFile(wirePath,wire);await writeFile(capturePath,capture);
 await rm(capturePath);
 await assert.rejects(readFirstSendProof(candidate.plan,candidate.origin,true),/capture_incomplete/);
 await writeFile(capturePath,capture);
 await mkdir(join(operation,'calls'));
 await assert.rejects(readFirstSendProof(candidate.plan,candidate.origin,true),/not_metadata/);
 await rm(join(operation,'calls'),{recursive:true});
 const source=join(before.plan.workspace,'src/normalize.mjs'),sourceBytes=await readFile(source);
 await writeFile(source,'changed after the ended original');
 await assert.rejects(readFirstSendProof(candidate.plan,candidate.origin,true),/source_changed/);
 await writeFile(source,sourceBytes);
 await controls.drain();controls=await open();
 assert.deepEqual(await controls.firstInputContinuation('implementation',id),{eligible:true});
 f.changeIssue('Changed Issue during recovery');
 await controls.continueFirstInput('implementation',id);
 assert.equal((await settled()).reason,'implementation_issue_source_changed');
 assert.equal(records.state('implementation',id).firstInputContinuation,null);
 assert.ok(!(await readFile(f.project.trace,'utf8')).includes('model-input'));
 f.changeIssue(f.body);
 const prototype=Object.getPrototypeOf(records) as typeof records,firstInput=prototype.firstInput;
 let interruptCheckpoint=true;
 t.mock.method(prototype,'firstInput',function(this:typeof records,...args:Parameters<typeof firstInput>){
   const saved=firstInput.apply(this,args);
   if(interruptCheckpoint){interruptCheckpoint=false;throw new Error('fixture_after_first_input_checkpoint');}
   return saved;
 });
 await controls.continueFirstInput('implementation',id);
 assert.equal((await settled()).reason,'fixture_after_first_input_checkpoint');
 assert.ok(records.state('implementation',id).firstInputContinuation);
 assert.ok(!(await readFile(f.project.trace,'utf8')).includes('model-input'));
 if(!projectFiles){
   const {releaseWorkspace}=await import('../../src/repair-workspace.js');
   await releaseWorkspace(before.plan.workspace,proof.lease,'verified_unstarted_dispatch',true);
   await mkdir(join(operation,'first-input'),{mode:0o700});
   const lock=join(operation,'ownership-history',proof.lease.generation+'-lock.json'),owned=await readFile(lock);
   await writeFile(lock,canonical({...proof.lease,controllerPid:1}));
   assert.equal((await controls.firstInputContinuation('implementation',id)).eligible,false);
   await writeFile(lock,owned);
   const program=`
import {readFile} from 'node:fs/promises';
import {acquireWorkspace} from ${JSON.stringify(new URL('../../src/repair-workspace.js',import.meta.url).href)};
const plan=JSON.parse(await readFile(${JSON.stringify(before.plan.path)},'utf8'));
await acquireWorkspace(plan.workspace,${JSON.stringify(operation)},false,JSON.parse(await readFile(plan.grant,'utf8')));
`;
   await exec(process.execPath,['--input-type=module','--eval',program],{timeout:30000});
   assert.equal(await exists(join(operation,'first-input','native')),false);
 }
 await controls.drain();controls=await open();
 assert.deepEqual(await controls.firstInputContinuation('implementation',id),{eligible:true});
 await controls.continueFirstInput('implementation',id);
 const done=await settled();assert.equal(done.status,'no_change',JSON.stringify(done));
 const result=records.state('implementation',id);
 assert.equal(result.operation,before.operation);assert.equal(result.requestSha256,before.requestSha256);
 assert.equal(result.firstInputContinuation.proof.dispatchEvent,'dispatchEvent' in candidate.origin?candidate.origin.dispatchEvent:null);
 assert.equal(result.firstInputContinuation.replacementDispatchGuard,'v1');
 assert.deepEqual(await readFile(wirePath),wire);
 assert.deepEqual(await readFile(join(native,'turn-1-intent.json')),originalIntent);
 const trace=await readFile(f.project.trace,'utf8');assert.equal(trace.split('model-input').length-1,1);
 await controls.continueFirstInput('implementation',id);await settled();
 assert.equal(await readFile(f.project.trace,'utf8'),trace);
});

test('ordinary first input continues a positively ended Owner GET failure before dispatch',async t=>{
 const f=await implementationPage(t,false,'normal',false,undefined,false,true),id='owner-read-failed-before-dispatch';
 const executable=f.project.config.codexExecutable,program=await readFile(executable,'utf8'),started="emit({method:'thread/started',params:{thread}});";
 assert.ok(program.includes(started));
 await writeFile(executable,program.replace(started,started+
   "emit({method:'configWarning',params:{summary:'Fixture ignored a setting',details:null},emittedAtMs:100});"+
   "emit({method:'warning',params:{threadId:thread.id,message:'Fixture legacy setting warning'},emittedAtMs:101});"));
 assert.equal((await f.post('prepare',{requestId:id,issueNumber:74})).status,200);
 const records=f.messages.q.issueImplementations(),before=records.state('implementation',id),op=before.plan.operationRoot,native=join(op,'implementer');
 const ownerBytes=await readFile(f.owner.sourcePath);
 // Exit the first controller after a real failed source read. The immutable
 // fixture executable exits nonzero on the empty source, as an EOF read does.
 const child=`
import {writeFile,readFile} from 'node:fs/promises';
import {IssueImplementationControls} from ${JSON.stringify(new URL('../../src/issue-implementation-controls.js',import.meta.url).href)};
import {RepairTools} from ${JSON.stringify(new URL('../../src/repair-workspace.js',import.meta.url).href)};
const source=${JSON.stringify(f.owner.sourcePath)},original=await readFile(source),handoff=RepairTools.prototype.handoff;
RepairTools.prototype.handoff=async function(...args){await handoff.apply(this,args);await writeFile(source,'');};
const controls=await IssueImplementationControls.load(${JSON.stringify(f.catalogPath)},${JSON.stringify(hash(await readFile(f.catalogPath)))},
 ${JSON.stringify(f.entry.repository)},async()=>(${JSON.stringify(await f.readIssue())}),async()=>{});
try{
 await controls.begin('implementation',${JSON.stringify(id)});
 for(let attempt=0;attempt<500;attempt++){
  const s=(await controls.state())[0].requests[0];
  if(!s.controllerActive&&s.reason){if(s.reason!=='owner_original_source_unavailable')throw Error(s.reason);break;}
  if(attempt===499)throw Error('fixture_owner_failure_timeout');
  await new Promise(r=>setTimeout(r,20));
 }
}finally{await controls.drain();await writeFile(source,original);}
`;
 await exec(process.execPath,['--input-type=module','--eval',child],{timeout:30000});
 const failed=records.state('implementation',id);assert.equal(failed.phase,'prepared');
 assert.equal(failed.reason,'owner_original_source_unavailable');assert.equal(failed.stopped,false);assert.equal(failed.result,null);
 assert.throws(()=>records.firstSendCandidate('implementation',id),/implementation_first_send_not_available/);
 const original=records.firstSendCandidate('implementation',id,true);assert.ok('ownerSourceFailureEvent' in original.origin);
 const eventCount=(kind:string)=>{
   const db=new DatabaseSync(join(f.messages.store,'queue.sqlite'),{readOnly:true});
   try{return (db.prepare('SELECT count(*) n FROM events WHERE kind=?').get(kind) as {n:number}).n;}
   finally{db.close();}
 };
 const dispatchCount=()=>eventCount('issue_implementation_dispatched');
 const ownerDecisions=eventCount('authority_decision_applied');
 assert.equal(dispatchCount(),0);
 const wire=await readFile(join(native,'stdin.ndjson'),'utf8');assert.ok(wire.includes('thread/start'));assert.ok(!wire.includes('turn/start'));
 const trace=await readFile(f.project.trace,'utf8');assert.ok(!trace.includes('model-input'));
 const retry=async()=>{
   assert.equal((await f.post('start',{requestId:id})).status,202);
   return f.settled(id);
 };
 const lock=join(before.plan.workspace,'.git/tongxu-writer.json'),lease=await readFile(lock);
 try{
   await writeFile(lock,canonical({...JSON.parse(lease.toString()),controllerPid:process.pid}));
   assert.match((await retry()).reason,/controller_active_or_unknown/);
 }finally{await writeFile(lock,lease);}
 const path=join(before.plan.workspace,'src/index.mjs'),bytes=await readFile(path);
 try{
   await writeFile(path,'external source change');
   assert.match((await retry()).reason,/source_changed/);
 }finally{await writeFile(path,bytes);}
 const stdout=join(native,'stdout.ndjson'),raw=await readFile(stdout);
 try{
   await writeFile(stdout,'changed original capture');
   assert.match((await retry()).reason,/capture_integrity_failed/);
 }finally{await writeFile(stdout,raw);}
 const stdin=join(native,'stdin.ndjson'),statusPath=join(native,'capture-status.json'),status=await readFile(statusPath);
 try{
   const possibleInput=wire+canonical({id:6,method:'turn/start',params:{}})+'\n',capture=JSON.parse(status.toString());
   capture.files['stdin.ndjson']=hash(possibleInput);await writeFile(stdin,possibleInput);await writeFile(statusPath,canonical(capture));
   assert.match((await retry()).reason,/metadata_unknown/);
 }finally{await writeFile(stdin,wire);await writeFile(statusPath,status);}
 assert.equal(dispatchCount(),0);assert.equal(await exists(join(op,'first-input')),false);
 assert.equal(await readFile(f.project.trace,'utf8'),trace);
 const {readFirstSendProof}=await import('../../src/implementation-first-send.js');
 const proof=await readFirstSendProof(original.plan,original.origin);
 const done=await retry();assert.equal(done.status,'completed',JSON.stringify(done));assert.equal(done.stopped,false);
 const final=records.state('implementation',id);
 assert.equal(final.operation,before.operation);assert.equal(final.requestSha256,before.requestSha256);
 assert.equal(final.result.tests.passed,true);assert.notEqual(final.result.H1,final.H0);assert.ok(final.result.H1);
 assert.equal(final.result.firstInputContinuation.proof.ownerSourceFailureEvent,original.origin.ownerSourceFailureEvent);
 assert.equal(final.result.firstInputContinuation.proof.dispatchEvent,undefined);assert.equal(dispatchCount(),1);
 for(const [name,sha] of Object.entries(proof.record.files))
   assert.equal(hash(await readFile(join(before.plan.request.workspaceRequest.executionRoot,name))),sha,name);
 assert.deepEqual(await readFile(f.owner.sourcePath),ownerBytes);
 assert.equal(eventCount('authority_decision_applied'),ownerDecisions);
 const authorityDirectory=join(f.messages.store,'implementation-authority');
 for(const name of await readdir(authorityDirectory,{recursive:true})){
   if(name.endsWith('/comment-request.json')){
     const {args}=JSON.parse(await readFile(join(authorityDirectory,name),'utf8'));
     assert.equal(args[args.indexOf('--method')+1],'GET');
   }
 }
 const finishedTrace=await readFile(f.project.trace,'utf8');assert.equal(finishedTrace.split('model-input').length-1,1);
 const report=await f.get('/api/implementation-report/implementation/'+id);assert.equal(report.status,200);assert.equal(report.value.H1,final.result.H1);
 await retry();assert.equal(await readFile(f.project.trace,'utf8'),finishedTrace);assert.equal(dispatchCount(),1);
});

test('first input explicit continuation fresh checks original Issue, authority and held resource without a new stage or claim',async t=>{
 for(const fault of ['issue','authority','resource'] as const){
  const f=await metadataFirstInputFixture(t),before=await readFile(f.project.trace),claims=f.ledger!.state().claims.length;
  if(fault==='issue')f.changeIssue(f.body+' changed after the original metadata ended.');
  if(fault==='authority')await f.owner.adopt({kind:'revoke',decision:f.grant.sha});
  if(fault==='resource'){const db=new DatabaseSync(join(f.ledger!.root,'original-fixture.sqlite'));try{const row=db.prepare('SELECT id,result FROM requests').get() as any,result=JSON.parse(row.result);result.claim.state='consumed';result.claim.outcomeSha256='a'.repeat(64);db.prepare('UPDATE requests SET result=? WHERE id=?').run(JSON.stringify(result),row.id);}finally{db.close();}}
  await f.post('continue-first-input',{requestId:f.id});const ended=await f.pageSettled();assert.ok(ended.reason);assert.equal(ended.completeCapture,false);assert.equal(await exists(join(f.operation,'first-input')),false);assert.deepEqual(await readFile(f.project.trace),before);assert.equal(f.ledger!.state().claims.length,claims);assert.equal(f.ledger!.state().settlements.length,0);assert.equal(f.messages.q.issueImplementations().state('implementation',f.id).firstInputContinuation,null);
 }
});

for(const scenario of ['late-issue','before-handoff','connection-error','service-error','rate-limit','project-rate-limit','unclassified-error',
                       'issue-definition','issue-owner','issue-executor','dispatch-owner','dispatch-executor','issue-owner-stopped',
                       'issue-owner-warm','issue-executor-warm','dispatch-owner-warm','dispatch-executor-warm'] as const)
test(scenario==='late-issue'?'final pre-turn Issue edit during resource lookup refuses input and recovers the original request':
  'first-input source recovery '+scenario,async t=>{
 const f=await implementationEntry(t,true,'normal',false,true),id='late-issue-first-input';
 const executable=f.project.config.codexExecutable,program=await readFile(executable,'utf8');
 const read="tool('tongxu_read_file',{path:'src/index.mjs'});";
 const account="if(m.method==='account/read')result={account:{type:'chatgpt'}};",early=join(f.project.root,'early-account-failure');
 assert.ok(program.includes(read)&&program.includes(account));
 await writeFile(executable,program.replace(read,"finish({candidateH:context.candidate.H,decision:'no_change',report:'Observed original Issue.'});")
   .replace(account,`if(m.method==='account/read'&&fs.existsSync(${JSON.stringify(early)})){emit({id:m.id,error:{code:-32603,message:'fixture account read failed'}});return;}\n`+account));
 const catalogSha256=hash(await readFile(f.catalogPath));
 const issue=await f.readIssue(),issueBody=join(f.project.root,'current-issue-body');
 await writeFile(issueBody,issue.body);
 const sourceErrors:Record<string,string>={'connection-error':'github_connection_unavailable','service-error':'github_service_unavailable',
   'rate-limit':'github_rate_limited','project-rate-limit':'github_rate_limited','unclassified-error':'fixture_unrelated_read_error'};
 const controls=await IssueImplementationControls.load(f.catalogPath,catalogSha256,f.entry.repository,
   async()=>({...issue,body:await readFile(issueBody,'utf8')}),async()=>{});
 t.after(()=>controls.drain());
 if(scenario==='issue-definition')
   t.mock.method(controls as unknown as {readableDefinition:()=>Promise<unknown>},'readableDefinition',async()=>({description:'Frozen fixture validation',readOnly:true}));
 await controls.prepare('implementation',{requestId:id,issueNumber:74});
 const records=f.messages.q.issueImplementations(),original=records.state('implementation',id);
 const continueAndWait=async()=>{
   await controls.continueFirstInput('implementation',id);
   for(let attempt=0;attempt<1000;attempt++){
     if(!(await controls.state())[0]!.requests[0]!.controllerActive)return;
     await new Promise(resolve=>setTimeout(resolve,20));
   }
   assert.fail('first_input_continuation_did_not_end');
 };
 const native=join(original.plan.operationRoot,'implementer');
 const resource=original.plan.resourceRequests[0]!;
 const replacement=join(original.plan.operationRoot,'first-input','native');
 const run=async(fault:string,directory:string,replace=false)=>{
 const child=`
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {readFile,writeFile} from 'node:fs/promises';
import {IssueImplementationControls} from ${JSON.stringify(new URL('../../src/issue-implementation-controls.js',import.meta.url).href)};
import {ResourceRecords} from ${JSON.stringify(new URL('../../src/resource-store.js',import.meta.url).href)};
import {LiveProcess} from ${JSON.stringify(new URL('../../src/live-process.js',import.meta.url).href)};
import {RepairTools} from ${JSON.stringify(new URL('../../src/repair-workspace.js',import.meta.url).href)};
const issue=${JSON.stringify(issue)},issueBody=${JSON.stringify(issueBody)};let armed=false,changed=false,reads=0;
const fault=${JSON.stringify(fault)},sourceError=${JSON.stringify(sourceErrors[fault]??null)},directory=${JSON.stringify(directory)},owner=${JSON.stringify(f.owner.sourcePath)};
const ownerBytes=await readFile(owner),handoff=RepairTools.prototype.handoff;
if(fault==='owner')RepairTools.prototype.handoff=async function(...args){await handoff.apply(this,args);await writeFile(owner,'');changed=true;};
const request=LiveProcess.prototype.request,status=ResourceRecords.prototype.status;
LiveProcess.prototype.request=async function(method,...args){
 const result=await request.call(this,method,...args);
 if(this.directory===directory){
  if(fault==='before-handoff'&&method==='thread/start'){await writeFile(issueBody,issue.body+' Edited before handoff.');changed=true;}
  if(method==='account/rateLimits/read'&&++reads===2){
   if(fault==='dispatch'){await this.close();changed=true;}
   if(fault==='project-rate-limit'){await writeFile(issueBody,'fixture unavailable project selection');changed=true;}
   else if(fault==='late-issue'||sourceError)armed=true;
  }
 }
 return result;
};
ResourceRecords.prototype.status=function(id){
 const state=status.call(this,id);
 if(armed&&!changed&&id===${JSON.stringify(resource)})queueMicrotask(()=>{
  writeFileSync(issueBody,issue.body+'\\nEdited only the Issue during the final resource lookup.');changed=true;
 });
 return state;
};
const controls=await IssueImplementationControls.load(${JSON.stringify(f.catalogPath)},${JSON.stringify(catalogSha256)},
 ${JSON.stringify(f.entry.repository)},async()=>{
  const body=await readFile(issueBody,'utf8');
  if(sourceError&&body!==issue.body)throw new Error(sourceError);
  return {...issue,body};
 },async()=>{
  if(fault==='project-rate-limit'&&changed)throw new Error(sourceError);
 });
try{
 await controls[${JSON.stringify(replace?'continueFirstInput':'begin')}]('implementation',${JSON.stringify(id)});
 for(let attempt=0;attempt<1000;attempt++){
   if(!(await controls.state())[0].requests[0].controllerActive)break;
   await new Promise(resolve=>setTimeout(resolve,20));
 }
 if(fault!=='executor')assert.equal(changed,true);
}finally{await controls.drain();if(fault==='owner')await writeFile(owner,ownerBytes);}
`;
 await exec(process.execPath,['--input-type=module','--eval',child],{timeout:30000});
 };
 const dispatch=scenario.startsWith('dispatch-');
 const origin=dispatch?'dispatch':scenario==='before-handoff'||sourceErrors[scenario]?scenario:'late-issue';
 await run(origin,native);
 const wire=async(directory:string)=>(await readFile(join(directory,'stdin.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line));
 const before=await wire(native);
 assert.equal(before.filter(frame=>frame.method==='turn/start').length,0);
 assert.equal(before.filter(frame=>frame.method==='account/rateLimits/read').length,origin==='before-handoff'?1:2);
 const refused=records.state('implementation',id);
 assert.equal(refused.reason,dispatch?'executor_closed':sourceErrors[origin]??'implementation_issue_source_changed');
 assert.equal(refused.phase,dispatch?'active_or_unknown':'prepared');
 assert.equal(refused.result,null);
 assert.equal(await exists(join(native,'turn-1-intent.json')),dispatch);
 assert.equal(f.ledger!.state().claims.length,1);
 assert.equal(f.ledger!.state().settlements.length,0);
 assert.equal(f.messages.q.resources().status(resource).claimAttempts,1);
 if(!dispatch)assert.notEqual(await readFile(issueBody,'utf8'),issue.body);
 if(scenario==='unclassified-error'){
   await writeFile(issueBody,issue.body);
   assert.equal((await controls.firstInputContinuation('implementation',id)).eligible,false);
   await continueAndWait();
   assert.equal(records.state('implementation',id).reason,'implementation_first_send_not_available');
   assert.deepEqual(await wire(native),before);
   return;
 }
 if(sourceErrors[scenario]){
   const bound=records.firstSendCandidate('implementation',id).origin;
   // This retry fails before making a new native attempt. Its new diagnostic
   // must not replace the captured Issue-read failure that fixed the origin.
   await continueAndWait();
   assert.equal(records.state('implementation',id).reason,'implementation_issue_source_changed');
   assert.deepEqual(records.firstSendCandidate('implementation',id).origin,bound);
   assert.equal(await exists(replacement),false);
   const originalFailure=JSON.parse(await readFile(join(original.plan.operationRoot,'failure.json'),'utf8'));
   if(scenario==='connection-error')assert.equal(originalFailure.issueReadUnavailable,true);
   else assert.deepEqual(originalFailure.sourceRefusal,{reason:sourceErrors[scenario],read:scenario==='project-rate-limit'?'project':'issue'});
 }
 await writeFile(issueBody,issue.body);
 if(!dispatch){
   const failure=join(original.plan.operationRoot,'failure.json'),bytes=await readFile(failure);
   await writeFile(failure,Buffer.concat([bytes,Buffer.from('\n')]));
   try{assert.equal((await controls.firstInputContinuation('implementation',id)).eligible,false);}
   finally{await writeFile(failure,bytes);}
 }
 assert.deepEqual(await controls.firstInputContinuation('implementation',id),{eligible:true});
 const second=scenario.includes('owner')?'owner':scenario.includes('executor')?'executor':scenario==='issue-definition'?'late-issue':null;
 let replacementWire:unknown;
 if(second){
   if(second==='executor')await writeFile(early,'return the fixture RPC failure');
   if(scenario==='issue-definition'){
     // Keep the definition supplied by the original controller when creating the checkpoint.
     const request=LiveProcess.prototype.request;
     let reads=0,armed=false;
     const watch=t.mock.method(LiveProcess.prototype,'request',async function(this:LiveProcess,...args:Parameters<typeof request>){
       const reply=await request.apply(this,args);
       if(this.directory===replacement&&args[0]==='account/rateLimits/read'&&++reads===2)armed=true;
       return reply;
     });
     const status=ResourceRecords.prototype.status;
     const edit=t.mock.method(ResourceRecords.prototype,'status',function(this:ResourceRecords,id:string){
       const result=status.call(this,id);
       if(armed&&id===resource){armed=false;fsSync.writeFileSync(issueBody,issue.body+' Edited during replacement.');}
       return result;
     });
     await continueAndWait();
     watch.mock.restore();edit.mock.restore();
   }else if(scenario.endsWith('-warm')){
     const ownerBytes=await readFile(f.owner.sourcePath),handoff=RepairTools.prototype.handoff;
     const fail=second==='owner'?t.mock.method(RepairTools.prototype,'handoff',async function(this:RepairTools,...args:Parameters<typeof handoff>){
       await handoff.apply(this,args);
       await writeFile(f.owner.sourcePath,'');
     }):null;
     try{await continueAndWait();}
     finally{fail?.mock.restore();await writeFile(f.owner.sourcePath,ownerBytes);}
   }else await run(second,replacement,true);
   if(second==='executor')await rm(early);
   const retry=records.state('implementation',id);
   assert.equal(retry.reason,second==='owner'?'owner_original_source_unavailable':second==='executor'?'executor_rpc_error':'implementation_issue_source_changed');
   assert.equal(retry.operation,original.operation);
   assert.equal(retry.requestSha256,original.requestSha256);
   assert.ok(retry.firstInputContinuation);
   assert.equal(retry.result,null);
   const attempted=await wire(replacement);
   replacementWire=attempted;
   assert.equal(attempted.filter(frame=>frame.method==='turn/start').length,0);
   assert.equal(f.ledger!.state().claims.length,1);
   assert.equal(f.ledger!.state().settlements.length,0);
   await writeFile(issueBody,issue.body);
   assert.deepEqual(await controls.firstInputContinuation('implementation',id),{eligible:true});
   const possible=join(replacement,'turn-1-intent.json');
   await writeFile(possible,'possible input');
   assert.equal((await controls.firstInputContinuation('implementation',id)).eligible,false);
   await continueAndWait();
   assert.equal(records.state('implementation',id).result,null);
   assert.deepEqual(await wire(replacement),attempted);
   assert.equal(f.ledger!.state().claims.length,1);
   assert.equal(f.ledger!.state().settlements.length,0);
   await rm(possible);
   if(scenario==='issue-owner-stopped'){
     await controls.stop('implementation',id);
     assert.equal((await controls.firstInputContinuation('implementation',id)).eligible,false);
     await continueAndWait();
     assert.equal(records.state('implementation',id).result,null);
     assert.deepEqual(await wire(replacement),attempted);
     return;
   }
 }
 await continueAndWait();
 const completed=records.state('implementation',id);
 assert.equal(completed.result?.status,'no_change',completed.reason);
 assert.equal(completed.operation,original.operation);
 assert.equal(completed.requestSha256,original.requestSha256);
 assert.equal((await wire(completed.firstInputContinuation.nativeDirectory)).filter(frame=>frame.method==='turn/start').length,1);
 assert.deepEqual(await wire(native),before);
 if(second){
   const history=join(original.plan.operationRoot,'first-input-history'),[retired]=await readdir(history);
   assert.ok(retired);
   assert.deepEqual(await wire(join(history,retired,'native')),replacementWire);
 }
 assert.equal(f.ledger!.state().claims.length,1);
 assert.equal(f.ledger!.state().settlements.length,1);
 assert.equal(f.messages.q.resources().status(resource).claimAttempts,1);
 assert.equal(f.messages.q.resources().status(resource).resultAttempts,1);
});

for(const boundary of ['stop','PR material rebind'] as const)for(const shared of [true,false])test('published H2 ordinary '+(boundary==='stop'?'second-process stop':boundary)+' before native send '+(shared?'shared queue':'separate queues'),async t=>{
 const f=await implementationEntry(t,false,'normal',false,true),source='implementation',id='h2-stopped-implementation';
 if(boundary==='PR material rebind'){
   const {dockerProtocolFixture}=await import('../w2/docker-protocol-fixture.js');
   const protocol=await dockerProtocolFixture(t,docker.endpoint);
   const plan=JSON.parse(await readFile(f.entry.testPlan,'utf8'));
   const bytes=canonical({...plan,executor:protocol.config});
   await writeFile(f.entry.testPlan,bytes);
   f.entry.testPlanSha256=hash(bytes);
   await writeFile(f.catalogPath,canonical({schemaVersion:1,kind:'tongxu-issue-implementation-catalog',entries:[f.entry]}));
 }
 const {FormalReviews}=await import('../../src/formal-review-store.js');
 const formal=shared?f.messages:await (await import('../w5/formal-round-fixture.js')).formalFixture(t);
 const initialSource=formal.q.formalReviews().currentSource(formal.item);
 let bindEditedMaterial:(()=>Promise<void>)|undefined;
 if(boundary==='PR material rebind'){
   const {sourceFixture}=await import('../events/source-fixture.js'),{readEventSource}=await import('../../src/event-source.js');
   const remote=await sourceFixture(t,initialSource.candidate.repository),events=formal.q.events();
   events.configure(Buffer.from(canonical(remote.profile)));
   await remote.change({H:initialSource.candidate.H,B:initialSource.candidate.B,target:initialSource.candidate.targetRef,body:'Original reviewed PR.'});
   const bind=async()=>{
     const directory=join(formal.store,'source-poll-1-'+randomUUID()),poll=events.beginPoll(1,directory,true);
     assert.ok(poll.started);
     events.observe(1,poll.sequence,await readEventSource(remote.profile,1,directory,poll.knownPublished));
     assert.equal(events.reconcilePackets([formal.item]).items[0]!.changed,true);
   };
   await bind();
   bindEditedMaterial=async()=>{await remote.change({body:'Edited PR with unchanged commit and target.'});await bind();};
 }
 const current=formal.q.formalReviews().currentSource(formal.item);
 assert.equal(current.current,true);
 const adoption=formal.q.authority().forScope(current.context.scope.id,{item:formal.item,target:current.candidate.targetRef}).currentAdoption;
 assert.ok(adoption);
 const controls=await IssueImplementationControls.load(f.catalogPath,hash(await readFile(f.catalogPath)),f.entry.repository,f.readIssue,async()=>{});
 t.after(()=>controls.drain());
 await controls.prepare(source,{requestId:id,issueNumber:74});
 const records=f.messages.q.issueImplementations(),initial=records.state(source,id),native=join(initial.plan.operationRoot,'implementer');
 const target={source,requestId:id,task:initial.task,operation:initial.operation};
 const work={target},requirementsSha256=hash('fixture H2 requirements'),fixSha256=hash('fixture published repair');
 const reviewMaterialSha256=hash('fixture H2 review'),publicationSha256=hash('fixture read-back publication'),previousH=hash('fixture predecessor').slice(0,40);
 const {repository,pr,H,B,targetRef}=current.candidate,candidate={repository,pr,H,B,target:targetRef,requirementsSha256};
 const repair={operation:'original-formal-repair',executionRound:1,stopped:false,stages:[],
   request:{candidate:{...candidate,H:previousH},projectWork:work},
   terminal:{result:{status:'awaiting_publication',fix:{H1:H,recordSha256:fixSha256}}}};
 const reviewed={operation:'reviewed-h2',item:formal.item,packet:current.packet,stopped:false,resourcesSettled:true,stages:[],
   request:{candidate,previousOperation:repair.operation,projectWork:work,material:{sha256:reviewMaterialSha256,adoptedScope:{adoption}}},
   terminal:{result:{status:'pass'}}};
 const endedRepair={operation:repair.operation,round:1,H,published:{
   previousH,reviewOperation:reviewed.operation,requirementsSha256,reviewMaterialSha256,fixSha256,publicationSha256
 }};
 // Supply the fixed H2 publication records. The final formal source/authority
 // check, ordinary registration, second-process stop, and native transport are real.
 t.mock.method(FormalReviews.prototype,'forWorkTarget',(entry:string,originalTarget:typeof target)=>{
   assert.equal(entry,'formal-fixture');
   assert.deepEqual(originalTarget,target);
   return [repair,reviewed];
 });
 t.mock.method(FormalReviews.prototype,'sourceForReviewRecords',()=>({published:{captureSha256:publicationSha256}}));
 t.mock.method(controls as any,'checkEndedRepair',async(_target:unknown,_id:string,_text:string,_H:string,_ended:unknown,
   onPublished:(location:{entry:string;store:string})=>void)=>onPublished({entry:'formal-fixture',store:formal.store}));
 const published=(controls as any).openPublishedHandoff.bind(controls);
 const continuation={originalTarget:target,supplement:{id:'fixture-published-supplement',text:'Explicit previously reviewed change'},endedRepair};
 const originalSupplement=canonical(continuation);
 t.mock.method(controls as any,'openPublishedHandoff',async(ordinary:QueueStore)=>{
   const fence=await published(ordinary,{continuation});
   if(!bindEditedMaterial)return fence;
   const refresh=controls['read'];
   t.mock.method(controls as any,'read',async (...args:unknown[])=>{
     const issue=await (refresh as (...args:unknown[])=>ReturnType<typeof refresh>).apply(controls,args);
     if(await exists(join(native,'stdin.ndjson'))&&bindEditedMaterial){
       await bindEditedMaterial();bindEditedMaterial=undefined;
       const changed=formal.q.formalReviews().currentSource(formal.item);
       assert.equal(changed.current,true);assert.notEqual(changed.packet,current.packet);
     }
     return issue;
   });
   return fence;
 });
 const dispatch=IssueImplementations.prototype.dispatch;
 let registrations=0;
 t.mock.method(IssueImplementations.prototype,'dispatch',function(this:IssueImplementations,...args:Parameters<IssueImplementations['dispatch']>){
   dispatch.apply(this,args);registrations++;
   assert.doesNotMatch(fsSync.readFileSync(join(native,'stdin.ndjson'),'utf8'),/"method":"turn\/start"/);
   if(boundary==='stop')stopImplementationInOtherProcess(f.messages.store,source,id);
 });
 const retry=async()=>{
   await controls.begin(source,id);
   for(let i=0;i<500;i++){
     if(!(await controls.state())[0]!.requests.find(request=>request.id===id)?.controllerActive)return records.state(source,id);
     await new Promise(r=>setTimeout(r,20));
   }
   assert.fail('fixture_h2_implementation_controller_active');
 };
 const stopped=await retry();
 if(boundary==='PR material rebind'){
   assert.equal(bindEditedMaterial,undefined,'fixture must move the formal packet during the final refresh');
   const wire=await readFile(join(native,'stdin.ndjson'),'utf8');
   assert.equal(wire.trim().split('\n').filter(frame=>JSON.parse(frame).method==='turn/start').length,0);
   assert.equal(stopped.reason,'formal_repair_supplement_current_base_required');
   assert.equal(registrations,0);
   assert.deepEqual(records.original(source,id),initial.plan.request);
   assert.equal(canonical(continuation),originalSupplement);
   return;
 }
 assert.equal(stopped.stopped,true,JSON.stringify(stopped.reason));assert.equal(stopped.reason,'implementation_stopped');
 assert.equal(stopped.phase,'active_or_unknown');assert.equal(registrations,1);
 const wire=await readFile(join(native,'stdin.ndjson'),'utf8');
 assert.doesNotMatch(wire,/"method":"turn\/start"/);
 const repeated=await retry();
 assert.equal(repeated.operation,stopped.operation);assert.equal(repeated.phase,'active_or_unknown');assert.equal(registrations,1);
 assert.equal(await readFile(join(native,'stdin.ndjson'),'utf8'),wire);
});

for(const scenario of ['before-handoff','after-usage','replacement','owner-contact-readback','late-evidence','cross-process-stop','cross-process-stop-original','local-revoke-continuation','local-revoke-original'] as const)
test('ordinary Owner first input recovery '+scenario,async t=>{
 const f=await implementationEntry(t,false,'normal',false,true),id='owner-first-input-'+scenario;
 const executable=f.project.config.codexExecutable,early=join(f.project.root,'early-account-failure');
 let program=await readFile(executable,'utf8');
 const account="if(m.method==='account/read')result={account:{type:'chatgpt'}};";
 assert.ok(program.includes(account));
 program=program.replace(account,`if(m.method==='account/read'&&fs.existsSync(${JSON.stringify(early)})){emit({method:'configWarning',params:{summary:'Fixture warning',details:null}});emit({id:m.id,error:{code:-32603,message:'workspace routing discovery timed out'}});return;}\n`+account);
 const originalSend=scenario==='cross-process-stop-original'||scenario==='local-revoke-original';
 const localRevoke=scenario==='local-revoke-original'||scenario==='local-revoke-continuation';
 if(originalSend||['before-handoff','after-usage','owner-contact-readback'].includes(scenario)){
   const read="tool('tongxu_read_file',{path:'src/index.mjs'});";
   assert.ok(program.includes(read));
   program=program.replace(read,"finish({candidateH:context.candidate.H,decision:'no_change',report:'Observed the first recovered input.'});");
 }
 await writeFile(executable,program);
 const open=()=>IssueImplementationControls.load(f.catalogPath,hash(fsSync.readFileSync(f.catalogPath)),f.entry.repository,f.readIssue,async()=>{});
 const controls=await open();t.after(()=>controls.drain());
 await controls.prepare('implementation',{requestId:id,issueNumber:74});
 const records=f.messages.q.issueImplementations(),initial=records.state('implementation',id),op=initial.plan.operationRoot;
 const state=()=>records.state('implementation',id);
 const target={source:'implementation',requestId:id,task:initial.task,operation:initial.operation,requestSha256:initial.requestSha256};
 const contact=scenario==='owner-contact-readback'?await ownerContactPlan(f,target):null;
 const native=join(op,'implementer'),replacement=join(op,'first-input','native'),originalSource=await readFile(f.owner.sourcePath);
 const count=(kind:string)=>{
   const db=new DatabaseSync(join(f.messages.store,'queue.sqlite'),{readOnly:true});
   try{return (db.prepare('SELECT count(*) n FROM events WHERE kind=?').get(kind) as {n:number}).n;}
   finally{db.close();}
 };
 const turnCount=async(path:string)=>(await readFile(join(path,'stdin.ndjson'),'utf8')).trim().split('\n').filter(line=>JSON.parse(line).method==='turn/start').length;
 const child=async(fault:string,expected:string)=>{
   const program=`
import {writeFile,readFile} from 'node:fs/promises';
import {IssueImplementationControls} from ${JSON.stringify(new URL('../../src/issue-implementation-controls.js',import.meta.url).href)};
import {RepairTools} from ${JSON.stringify(new URL('../../src/repair-workspace.js',import.meta.url).href)};
import {LiveProcess} from ${JSON.stringify(new URL('../../src/live-process.js',import.meta.url).href)};
const fault=${JSON.stringify(fault)},source=${JSON.stringify(f.owner.sourcePath)},before=await readFile(source);
if(fault==='after-usage'){
 const request=LiveProcess.prototype.request;let reads=0;
 LiveProcess.prototype.request=async function(method,...args){
   const reply=await request.call(this,method,...args);
   if(method==='account/rateLimits/read'&&++reads===2)await writeFile(source,'');
   return reply;
 };
}else if(fault!=='early'){
 const handoff=RepairTools.prototype.handoff;
 RepairTools.prototype.handoff=async function(...args){
   if(fault==='before-handoff')await writeFile(source,'');
   await handoff.apply(this,args);
   if(fault==='after-handoff')await writeFile(source,'');
 };
}
const controls=await IssueImplementationControls.load(${JSON.stringify(f.catalogPath)},
 ${JSON.stringify(hash(await readFile(f.catalogPath)))},${JSON.stringify(f.entry.repository)},async()=>(${JSON.stringify(await f.readIssue())}),async()=>{});
try{
 await controls.begin('implementation',${JSON.stringify(id)});
 for(let attempt=0;attempt<500;attempt++){
   const request=(await controls.state())[0].requests[0];
   if(!request.controllerActive&&request.reason){
     if(request.reason!==${JSON.stringify(expected)})throw Error(request.reason);
     break;
   }
   if(attempt===499)throw Error('fixture_controller_did_not_end');
   await new Promise(r=>setTimeout(r,20));
 }
}finally{await controls.drain();await writeFile(source,before);}
`;
   await exec(process.execPath,['--input-type=module','--eval',program],{timeout:30000});
 };
 if(!originalSend){
   await child(scenario==='before-handoff'||scenario==='after-usage'?scenario:'after-handoff','owner_original_source_unavailable');
   assert.equal(await turnCount(native),0);
   assert.equal(count('issue_implementation_dispatched'),0);
 }
 const ownerDecisions=count('authority_decision_applied');
 const retry=async()=>{
   await controls.begin('implementation',id);
   for(let attempt=0;attempt<1500;attempt++){
     const current=(await controls.state())[0]!.requests[0];
     if(current&&!current.controllerActive)return current;
     await new Promise(r=>setTimeout(r,20));
   }
   throw Error('fixture_controller_did_not_end');
 };
 if(scenario==='replacement'||scenario==='owner-contact-readback'){
   await writeFile(early,'try early metadata error');
   await child('early','executor_rpc_error');
   const wire=await readFile(join(replacement,'stdin.ndjson'),'utf8');
   assert.deepEqual(wire.trim().split('\n').map(line=>JSON.parse(line).method),['initialize','initialized','account/read']);
   const checkpoint=state().firstInputContinuation;
   assert.ok(checkpoint);
   await rm(early);
   await child('after-handoff','owner_original_source_unavailable');
   assert.deepEqual(state().firstInputContinuation,checkpoint);
   assert.equal(count('issue_implementation_dispatched'),0);
   const history=join(op,'first-input-history'),archives=await readdir(history);
   assert.equal(archives.length,1);
   assert.equal(await readFile(join(history,archives[0]!,'native/stdin.ndjson'),'utf8'),wire);
   const archivedNative=join(history,archives[0]!,'native'),archivedOutput=join(archivedNative,'stdout.ndjson'),archivedCapture=join(archivedNative,'capture-status.json');
   const originalOutput=await readFile(archivedOutput,'utf8'),originalCapture=await readFile(archivedCapture,'utf8');
   const changedOutput=originalOutput.replace('workspace routing discovery timed out','changed after archival');
   const capture=JSON.parse(originalCapture);capture.files['stdout.ndjson']=hash(changedOutput);
   await writeFile(archivedOutput,changedOutput);await writeFile(archivedCapture,canonical(capture));
   try{
     assert.equal((await retry()).reason,'implementation_first_send_original_changed');
     assert.equal(count('issue_implementation_dispatched'),0);
   }finally{await writeFile(archivedOutput,originalOutput);await writeFile(archivedCapture,originalCapture);}
   const secondWire=await readFile(join(replacement,'stdin.ndjson'),'utf8');
   const lock=join(initial.plan.workspace,'.git/tongxu-writer.json'),lease=await readFile(lock);
   try{
     await writeFile(lock,canonical({...JSON.parse(lease.toString()),controllerPid:process.pid}));
     assert.match((await retry()).reason,/checkpoint_changed/);
   }finally{await writeFile(lock,lease);}
   const intent=join(replacement,'turn-1-intent.json');
   await writeFile(intent,'possible input');
   try{
     assert.match((await retry()).reason,/input_possible/);
     assert.equal(count('issue_implementation_dispatched'),0);
   }finally{await rm(intent);}
   const result=await retry();
   assert.equal(result.status,scenario==='replacement'?'completed':'no_change',JSON.stringify(result));
   const archiveWires=await Promise.all((await readdir(history)).map(name=>readFile(join(history,name,'native/stdin.ndjson'),'utf8')));
   assert.deepEqual(archiveWires.sort(),[wire,secondWire].sort());
   assert.deepEqual(state().firstInputContinuation,checkpoint);
   const report=await controls.report('implementation',id);
   assert.equal(report.H1,state().result.H1);
   if(scenario==='replacement')assert.equal(report.tests.passed,true);
   else{
     assert.ok(contact);
     const {plan,b}=contact;
     const raw=Buffer.from(canonical(plan)),store=f.messages.store;
     const host={target:()=>controls.ownerFeedbackTarget(store,target),proof:()=>controls.ownerFeedbackProof(store,target)};
     let steps=0;
     const paused=await runTaskContactChoice(store,raw,undefined,{originalImplementation:host,beforeStep:()=>{
       if(++steps===4)throw new Error('fixture_pause_after_owner_binding');
     }});
     assert.equal(paused.waiting,'fixture_pause_after_owner_binding',JSON.stringify(paused));
     assert.equal(paused.newModelRequests,1);
     const readContact=()=>observeTaskContactChoice(store,raw,true);
     const before=await readContact();
     assert.ok('ownerFeedback' in before&&before.ownerFeedback?.bound);
     assert.equal(before.ownerFeedback.current,true);
     const key=before.ownerFeedback.key,trace=await readFile(f.messages.trace);
     const binding=(await QueueStore.observeOwnerContact(store,b.item,key)).record;
     for(const [path,add] of [[join(native,'turn-1-intent.json'),true],[archivedOutput,false]] as const){
       const bytes=add?null:await readFile(path);
       await writeFile(path,'possible extra input or damaged capture');
       try{
         await assert.rejects(controls.report('implementation',id),/implementation_first_send_original_changed/);
         const cold=await QueueStore.observeOwnerContact(store,b.item,key);
         assert.equal(cold.applicability.current,false);
         assert.equal(cold.applicability.reason,'implementation_first_send_original_changed');
         assert.deepEqual(cold.record,binding);
         const view=await readContact();
         assert.ok('ownerFeedback' in view&&view.ownerFeedback);
         assert.equal(view.ownerFeedback.current,false);
         await assert.rejects(prepareTaskOwner(store,target.task,'feedback-answer'),/implementation_first_send_original_changed/);
         await assert.rejects(host.proof(),/implementation_first_send_original_changed/);
         assert.deepEqual(await readFile(f.messages.trace),trace);
       }finally{
         if(bytes===null)await rm(path);else await writeFile(path,bytes);
       }
     }
     assert.equal((await QueueStore.observeOwnerContact(store,b.item,key)).applicability.current,true);
     assert.ok((await prepareTaskOwner(store,target.task,'feedback-answer')).run);
   }
   assert.equal(count('issue_implementation_first_input'),1);
 }else if(scenario==='late-evidence'){
   const request=LiveProcess.prototype.request,intent=join(native,'turn-1-intent.json');
   let usageReads=0;
   t.mock.method(LiveProcess.prototype,'request',function(this:LiveProcess,...args:Parameters<LiveProcess['request']>){
     const result=request.apply(this,args);
     if(this.directory===replacement&&args[0]==='account/rateLimits/read'&&++usageReads===2)
       return result.then(async reply=>{await writeFile(intent,'late possible original input');return reply;});
     return result;
   });
   assert.equal((await retry()).reason,'implementation_first_send_original_changed');
   assert.equal(await turnCount(replacement),0);
   assert.equal(count('issue_implementation_dispatched'),0);
   return;
 }else if(scenario==='cross-process-stop'||originalSend||localRevoke){
   const directory=originalSend?native:replacement;
   const claim=implementationClaim(f.messages.store,initial.operation);
   const trace=await readFile(f.project.trace);
   const leasePath=join(initial.plan.workspace,'.git/tongxu-writer.json');
   let lease:Buffer|undefined,intent:Buffer|undefined;
   const stopBeforeTransport=()=>{
     assert.ok(!fsSync.readFileSync(join(directory,'stdin.ndjson'),'utf8').includes('turn/start'));
     if(localRevoke){
       lease=fsSync.readFileSync(leasePath);
       intent=fsSync.readFileSync(join(directory,'turn-1-intent.json'));
       revokeInOtherProcess(op);
     }else stopImplementationInOtherProcess(f.messages.store,'implementation',id);
   };
   if(originalSend){
     const dispatch=IssueImplementations.prototype.dispatch;
     t.mock.method(IssueImplementations.prototype,'dispatch',function(this:IssueImplementations,...args:Parameters<IssueImplementations['dispatch']>){
       dispatch.apply(this,args);
       stopBeforeTransport();
     });
   }else{
     const dispatch=IssueImplementations.prototype.firstInputDispatch;
     t.mock.method(IssueImplementations.prototype,'firstInputDispatch',function(this:IssueImplementations,...args:Parameters<IssueImplementations['firstInputDispatch']>){
       dispatch.apply(this,args);
       stopBeforeTransport();
     });
   }
   const stopped=await retry();
   if(localRevoke){
     const delta=(await readFile(f.project.trace)).subarray(trace.length).toString();
     const inputs=delta.split('\n').filter(line=>line&&JSON.parse(line).kind==='model-input').length;
     t.diagnostic(`After ${scenario} registration: ${await turnCount(directory)} turn/start, ${inputs} fixture inputs`);
     assert.equal(inputs,0);
     assert.equal(stopped.reason,'repair_revoked');
     assert.ok(lease&&intent);
     const checkpoint=state().firstInputContinuation;
     if(!originalSend){
       assert.ok(checkpoint);
       for(const [path,sha] of Object.entries(checkpoint.proof.files))
         assert.equal(hash(await readFile(join(initial.plan.request.workspaceRequest.executionRoot,path))),sha,path);
       assert.equal(count('issue_implementation_first_input_dispatch'),1);
     }
     assert.deepEqual(await readFile(leasePath),lease);
     assert.deepEqual(await readFile(join(directory,'turn-1-intent.json')),intent);
     assert.equal(state().result,null);
   }else{
     assert.equal(stopped.stopped,true);
     assert.equal(stopped.reason,'implementation_stopped');
   }
   assert.equal(count('issue_implementation_dispatched'),1,'durable intent is retained');
   assert.deepEqual(implementationClaim(f.messages.store,initial.operation),claim);
   assert.equal(await turnCount(directory),0);
   assert.equal(await turnCount(native),0);
   await retry();
   if(localRevoke){
     assert.deepEqual(await readFile(leasePath),lease);
     assert.deepEqual(await readFile(join(directory,'turn-1-intent.json')),intent);
     assert.equal(state().result,null);
     const delta=(await readFile(f.project.trace)).subarray(trace.length).toString();
     assert.ok(delta.split('\n').filter(Boolean).every(line=>JSON.parse(line).kind!=='model-input'));
   }
   assert.deepEqual(implementationClaim(f.messages.store,initial.operation),claim);
   assert.equal(await turnCount(directory),0);
   assert.equal(count('issue_implementation_dispatched'),1);
   return;
 }else{
   const result=await retry();
   assert.equal(result.status,'no_change',JSON.stringify(result));
   const intent=join(native,'turn-1-intent.json');
   await writeFile(intent,'late possible original input');
   try{await assert.rejects(controls.report('implementation',id),/implementation_first_send_original_changed/);}
   finally{await rm(intent);}
   assert.equal((await controls.report('implementation',id)).status,'no_change');
 }
 assert.equal(state().operation,initial.operation);
 assert.equal(state().requestSha256,initial.requestSha256);
 assert.deepEqual(await readFile(f.owner.sourcePath),originalSource);
 assert.equal(count('authority_decision_applied'),ownerDecisions);
 assert.equal(count('issue_implementation_dispatched'),1);
 assert.equal(await turnCount(replacement),1);
 await retry();
 assert.equal(await turnCount(replacement),1);
});

test('first send verifies the same baseline bytes on both sides of one MiB',async t=>{
 const f=await metadataFirstInputFixture(t,false);
 const {readFirstSendProof,checkFirstSendFiles}=await import('../../src/implementation-first-send.js');
 const candidate=f.messages.q.issueImplementations().firstSendCandidate('implementation',f.id);
 const root=f.fixed.request.workspaceRequest.executionRoot;
 const dir=(await readdir(root)).find(name=>name.startsWith('preflight-tests-'))!;
 const file=join(root,dir,'result.json'),raw=await readFile(file);
 for(const length of [1048576,1048577]){
   const bytes=Buffer.concat([raw,Buffer.alloc(length-raw.length,32)]);
   await writeFile(file,bytes);
   const proof=await readFirstSendProof(candidate.plan,candidate.origin);
   assert.equal(proof.record.baselineResultSha256,hash(bytes));
   await writeFile(file,Buffer.concat([bytes,Buffer.from(' ')]));
   await assert.rejects(checkFirstSendFiles(proof,root),/first_send_original_changed/);
 }
});
