import { mkdir, writeFile, chmod, readdir, realpath, lstat, readFile, unlink, rmdir } from 'node:fs/promises';
import { join, resolve,dirname } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { hash, privateDirectory } from './snapshot.js';
import { save } from './live-process.js';
import { git, gitReadOnly, checkRepairIndex, projectFilePath, mutateGit, regular, exists, tree, treeHash, localCandidate, processState, projectTestNamespace, projectFileMovesVersion, projectWorkspaceFileLimit, type Grant, type Tree } from './repair-workspace.js';
import { projectPlanBatches, fingerprint } from './verification.js';
import { validateDependencies, dependencyDigest } from './sandbox.js';
import { DockerRuntime, failedDockerObservation, reconcileDocker,type DockerStartGate } from './docker-sandbox.js';
import { samples, canonical } from './comparison.js';
import type { Candidate } from './live-codex.js';
import type { RepairConfig, RepairPlan } from './repair.js';

const digest = /^[a-f0-9]{64}$/, commit = /^[a-f0-9]{40}$/;
const relative = (p: unknown): p is string => typeof p === 'string' && p.length <= 512 && /^[A-Za-z0-9_.\/-]+$/.test(p) && p.split('/').every(x => x && x !== '.' && x !== '..' && !['.git', 'node_modules'].includes(x));
const paths = (p: unknown, max: number, project=false): p is string[] => Array.isArray(p) && p.length > 0 && p.length <= max && p.every(project?projectFilePath:relative) && new Set(p).size === p.length;
export type ProjectContract = {
  sourceCandidate: Candidate; materialPaths: string[]; protectedPaths: string[]; contract: string;
  testPlan: string; testPlanSha256: string; dependencyHash: string | null; generatedDirectories: string[];
  expectedImage?:string;
  priorReview?: { operation: string; packet: number; judgmentId: string; bindingHash: string; inputSha256: string; report: string; findings: unknown[]; context: unknown;integrationMember?:unknown;continuation?:unknown };
  queueOperation?: { store: string; operation: string;sourceReviewOperation?:string;memberReturnSha256?:string };
  materialView?: 'selected_files';
  projectFiles?:true;
  nativeWorkingTree?:true;
};
export type ProjectRequest = {
  schemaVersion: 1; kind: 'tongxu-project-repair-request'; executionRoot: string; objects: string; candidate: Candidate;
  allowedPaths: string[]; materialPaths: string[]; protectedPaths: string[]; contract: string;
  testPlan: string; testPlanSha256: string; findings: Array<{ id: string; description: string }>;
  authorization: { source: string; allowRepair: boolean; allowReconcileEnded: boolean; maxRepairRounds: number };
  demonstrationFixture: boolean; generatedDirectories: string[]; dependencyHash?: string | null;
  expectedImage?:string;
  priorReview?: ProjectContract['priorReview'];
  queueOperation?: ProjectContract['queueOperation'];
  materialView?: 'selected_files';
  projectFiles?:true;
  formalProjectFileTools?:typeof projectFileMovesVersion;
  nativeWorkingTree?:true;
};
export function validProjectOutputDirectories(value:unknown):value is string[] {
  return Array.isArray(value) && value.length <= 16 && value.every(relative) && new Set(value).size === value.length &&
    !value.some(x => value.some(y => y !== x && x.startsWith(y + '/')));
}
export function validateProjectContract(p: ProjectContract, grant: Grant) {
  if (p.nativeWorkingTree !== undefined && (p.nativeWorkingTree !== true || p.materialView)) throw new Error('invalid_native_project_working_tree');
  if(p.expectedImage!==undefined&&(typeof p.expectedImage!=='string'||!/^sha256:[a-f0-9]{64}$/.test(p.expectedImage)))throw new Error('invalid_project_test_image');
  if(p.materialView!==undefined&&p.materialView!=='selected_files')throw new Error('invalid_project_material_view');
  const c = p?.sourceCandidate;
  if (!c || !/^[\w.-]+\/[\w.-]+$/.test(c.repository) || !commit.test(c.H) || !commit.test(c.B) || typeof c.target !== 'string' || !c.target || /[\x00-\x20]/.test(c.target) || !(c.kind === 'local-git' ? c.repository.startsWith('local/') && c.pr === null : (c.kind == null || c.kind === 'github-pr') && Number.isSafeInteger(c.pr) && c.pr! > 0)) throw new Error('invalid_project_source_candidate');
  if(p.projectFiles!==undefined&&(p.projectFiles!==true||p.materialView||p.priorReview||p.queueOperation||
    !grant.projectFiles||!Array.isArray(grant.allowedPaths)||grant.allowedPaths.length||canonical(grant.projectFiles.protectedPaths)!==canonical(p.protectedPaths)))throw new Error('invalid_project_file_scope');
  if(!p.projectFiles&&grant.projectFiles)throw new Error('invalid_project_file_scope');
  const validProtection=Array.isArray(p.protectedPaths)&&(p.protectedPaths.length===0||paths(p.protectedPaths,128,p.projectFiles));
  if (!paths(p.materialPaths, 64,p.projectFiles) || !validProtection || (!p.projectFiles&&!paths(grant.allowedPaths, 32)) || grant.profile !== 'project-v1' || JSON.stringify(grant.materialPaths) !== JSON.stringify(p.materialPaths) || grant.allowedPaths.some(x => !p.materialPaths.includes(x) || p.protectedPaths.includes(x)) || typeof p.contract !== 'string' || !p.contract.trim() || p.contract.length > 16000 || !digest.test(p.testPlanSha256) || p.dependencyHash !== null && !digest.test(p.dependencyHash)) throw new Error('invalid_project_repair_scope');
  if (!validProjectOutputDirectories(p.generatedDirectories)) throw new Error('invalid_project_output_directories');
  if (p.priorReview && (!digest.test(p.priorReview.bindingHash) || !digest.test(p.priorReview.inputSha256) || typeof p.priorReview.report !== 'string' || Buffer.byteLength(JSON.stringify(p.priorReview)) > 192 * 1024)) throw new Error('invalid_project_prior_review');
  if (p.queueOperation && (resolve(p.queueOperation.store) !== p.queueOperation.store || (p.queueOperation.sourceReviewOperation??p.queueOperation.operation) !== p.priorReview?.operation || (p.queueOperation.sourceReviewOperation!==undefined||p.queueOperation.memberReturnSha256!==undefined||p.priorReview?.integrationMember!==undefined)&&(!/^[a-f0-9-]{36}$/.test(p.queueOperation.sourceReviewOperation??'')||!digest.test(p.queueOperation.memberReturnSha256??'')||!p.priorReview?.integrationMember))) throw new Error('invalid_project_queue_binding');
}
/** Keep the complete commit/index while exposing only the fixed material.
 * Non-cone anchored patterns avoid implicitly exposing unrelated root files. */
async function selectMaterialView(workspace:string,p:ProjectContract,mutate:(args:string[])=>Promise<string>){
  if(!p.materialView)return;
  const selected=[...new Set([...p.materialPaths,...p.protectedPaths])].sort();
  if(selected.some(path=>!relative(path)))throw new Error('invalid_project_material_view');
  await mutate(['config','core.sparseCheckout','true']);
  await mutate(['config','core.sparseCheckoutCone','false']);
  await mutate(['config','index.sparse','false']);
  await mkdir(join(workspace,'.git','info'),{recursive:true,mode:0o700});
  await writeFile(join(workspace,'.git','info','sparse-checkout'),selected.map(path=>'/'+path).join('\n')+'\n',{flag:'wx',mode:0o600});
}
export async function projectTestPlan(p: Pick<ProjectContract,'testPlan'|'testPlanSha256'> & Partial<Pick<ProjectContract,'generatedDirectories'|'dependencyHash'>>) {
  const bytes = await regular(p.testPlan);
  if (hash(bytes) !== p.testPlanSha256) throw new Error('project_test_plan_changed');
  const batches=projectPlanBatches(JSON.parse(bytes.toString()));
  const plan={...batches[0]!,tools:batches.flatMap(batch=>batch.tools)};
  if (plan.schemaVersion !== 2 || !plan.executor) throw new Error('project_test_requires_registered_docker');
  const writes=plan.tools.map(tool=>tool.writableOutputs??[]);
  if(writes.some(paths=>!validProjectOutputDirectories(paths)))throw new Error('unregistered_project_output_write');
  const generatedDirectories=p.generatedDirectories??[...new Set(writes.flat())];
  if(!validProjectOutputDirectories(generatedDirectories)||writes.some(paths=>paths.some(path=>!generatedDirectories.includes(path))))
    throw new Error('unregistered_project_output_write');
  if (writes.at(-1)?.length) throw new Error('project_verifier_requires_frozen_inputs');
  const dependencies = await validateDependencies(plan.dependencyDirectory);
  const dependencyHash=await dependencyDigest(dependencies);
  if (p.dependencyHash!==undefined&&dependencyHash!==p.dependencyHash)throw new Error('project_dependencies_changed');
  return { plan, batches, bytes, dependencies, dependencyHash, generatedDirectories };
}
// A separate Docker output mount would hide these candidate files, even
// when the Git tree and both host-side copies agree.
export function checkProjectOutputs(files:Tree,outputs:readonly string[]){
  if(Object.keys(files).some(path=>outputs.some(dir=>path===dir||path.startsWith(dir+'/')||dir.startsWith(path+'/'))))
    throw new Error('project_output_overlaps_source');
}
export function projectMaterial(source: Tree, p: ProjectContract): Tree {
  const selected: Tree = Object.create(null);
  for (const path of p.materialPaths) { if (!source[path]) throw new Error('project_material_missing'); selected[path] = source[path]!; }
  if (Buffer.byteLength(JSON.stringify(selected)) > 768 * 1024) throw new Error('project_model_material_limit');
  return selected;
}
async function generatedEvidence(mounts: Array<{ path: string; source: string }>) {
  const files: Array<{ path: string; sha256: string; bytes: number }> = []; let total = 0, valid = true;
  const walk = async (source: string, prefix: string) => {
    for (const name of (await readdir(source)).sort()) {
      const path = join(source, name), logical = prefix + '/' + name, stat = await lstat(path);
      if (stat.isSymbolicLink() || ['node_modules', '.git'].includes(name)) { valid = false; continue; }
      if (stat.isDirectory()) await walk(path, logical);
      else if (!stat.isFile() || stat.nlink !== 1 || files.length >= 20000 || (total += stat.size) > 64 * 1024 * 1024) throw new Error('project_generated_artifact_limit');
      else files.push({ path: logical, sha256: hash(await readFile(path)), bytes: stat.size });
    }
  };
  for (const m of mounts) await walk(m.source, m.path);
  return { valid, files, sha256: hash(JSON.stringify(files)) };
}
/** Arbitrary test stdout and sample prose can contain unselected source bytes.
 * Preserve them privately, but expose only controller-derived facts to models. */
export function projectModelTestResult(result: any) {
  return {
    kind: result.kind, passed: result.passed, executionHealthy: result.executionHealthy,
    candidateTreeSha256: result.candidateTreeSha256, H: result.H, T: result.T,
    ...(result.sourceInput ? { sourceInput: result.sourceInput } : {}),
    testPlanSha256: result.testPlanSha256, businessCorrectness: result.businessCorrectness,
    tools: result.tools.map((t: any) => ({ id: t.id, status: t.status, successfulExit: t.exitCode === 0,
      inputUnchanged: t.inputUnchanged, dependenciesUnchanged: t.dependenciesUnchanged,
      stdoutSha256: t.stdoutSha256, stderrSha256: t.stderrSha256, dockerRecordSha256: t.dockerRecordSha256,
      ...(t.sampleSet ? { coverage: { complete: t.sampleSet.complete, samples: t.registeredSampleIds.map((id: string) => ({ id, status: t.sampleSet.samples.find((s: any) => s.id === id)?.status ?? 'missing' })) } } : {}) })),
    originalLogs: 'retained_in_private_test_evidence_not_model_input'
  };
}
/** Bind fresh controller test results to a committed candidate by actual Git
 * tree and source bytes. This proves file-tree equivalence, not that two
 * different commit IDs have identical metadata-sensitive behavior. */
export async function bindProjectTestToCandidate(workspace: string, candidate: Candidate, tests: any) {
  if (!commit.test(candidate.H) || tests.kind !== 'registered-project-tests-v1' || tests.executionHealthy !== true || !commit.test(tests.H) || !commit.test(tests.T)) throw new Error('project_candidate_test_binding_unavailable');
  const head = await git(workspace, ['rev-parse', 'HEAD']), candidateTree = await git(workspace, ['rev-parse', candidate.H + '^{tree}']);
  const workingTreeSha256 = treeHash(await tree(workspace, true, tests.sourceInput?.nativeWorkingTree === true));
  if (head !== candidate.H || candidateTree !== tests.T || workingTreeSha256 !== tests.candidateTreeSha256 || !tests.tools.every((t: any) => t.inputUnchanged === true && t.dependenciesUnchanged === true)) throw new Error('project_candidate_test_tree_mismatch');
  return { kind: 'host-observed-candidate-test-binding', schemaVersion: 1, candidate, candidateTree,
    testedCommit: tests.H, testedTree: tests.T, workingTreeSha256, testPlanSha256: tests.testPlanSha256,
    testResultCanonicalSha256: hash(canonical(tests)), equivalence: 'tracked_file_bytes_and_executable_modes',
    commitMetadataEquivalent: tests.H === candidate.H, metadataSensitiveBehavior: 'not_inferred_from_tree_equivalence' };
}
export function needsProjectReviewBindingSupplement(previousInput: string, candidate: Candidate) {
  const data = JSON.parse(previousInput.slice(previousInput.lastIndexOf('\n') + 1));
  if (!isDeepStrictEqual(data.candidate, candidate)) throw new Error('previous_review_candidate_mismatch');
  if (data.testCandidateBinding === undefined) return true;
  const b = data.testCandidateBinding;
  if (!b || b.kind !== 'host-observed-candidate-test-binding' || b.schemaVersion !== 1 || !isDeepStrictEqual(b.candidate, candidate) || !commit.test(b.candidateTree) || b.candidateTree !== b.testedTree) throw new Error('previous_review_test_binding_invalid');
  return false;
}
export async function prepareProjectRepair(configPath: string, requestPath: string, root: string, purpose:boolean|'formal-project-fix' = false) {
  const configBytes = await regular(configPath), config = JSON.parse(configBytes.toString()) as RepairConfig;
  const requestBytes = await regular(requestPath), r = JSON.parse(requestBytes.toString()) as ProjectRequest;
  if (r.executionRoot !== root || resolve(root) !== root) throw new Error('project_execution_root_changed');
  const formalProject=purpose==='formal-project-fix'&&r.formalProjectFileTools===projectFileMovesVersion&&r.candidate?.kind==='github-pr'&&r.authorization?.maxRepairRounds===1;
  if(r.formalProjectFileTools!==undefined&&(!formalProject||r.projectFiles!==true))throw new Error('invalid_formal_project_file_scope');
  if(r.projectFiles!==undefined&&(r.projectFiles!==true||purpose!==true&&!formalProject||r.findings?.length!==0))throw new Error('project_file_scope_requires_issue_implementation');
  if(purpose===false&&r.protectedPaths?.length===0)throw new Error('invalid_project_repair_scope');
  if (await exists(root)) {
    await privateDirectory(root, false);
    if (hash(await regular(join(root, 'config.json'))) !== hash(configBytes) || hash(await regular(join(root, 'request.json'))) !== hash(requestBytes)) throw new Error('project_preparation_input_changed');
    const plan = JSON.parse((await regular(join(root, 'plan.json'))).toString()) as RepairPlan;
    if (plan.test !== 'registered-project-tests-v1' || plan.workspace !== join(root, 'workspace') || plan.grant !== join(root, 'grant.json')) throw new Error('project_preparation_incomplete');
    return { plan: join(root, 'plan.json'), operation: join(root, 'operation'), candidate: plan.candidate, sourceCandidate: plan.project!.sourceCandidate };
  }
  if (r.schemaVersion !== 1 || r.kind !== 'tongxu-project-repair-request' || !r.candidate || typeof r.objects !== 'string' || resolve(r.objects) !== r.objects || await realpath(r.objects) !== r.objects || typeof r.demonstrationFixture !== 'boolean' || !Array.isArray(r.findings) || r.findings.length > 10 || r.findings.some(x => typeof x.id !== 'string' || !x.id || typeof x.description !== 'string' || !x.description.trim())) throw new Error('invalid_project_repair_request');
  const a = r.authorization;
  if (!a || typeof a.source !== 'string' || !a.source.trim() || typeof a.allowRepair !== 'boolean' || typeof a.allowReconcileEnded !== 'boolean' || !Number.isInteger(a.maxRepairRounds) || a.maxRepairRounds < (purpose===true&&r.findings.length===0?0:1) || a.maxRepairRounds > 3) throw new Error('project_authorization_required');
  const testBytes = await regular(r.testPlan); if (hash(testBytes) !== r.testPlanSha256) throw new Error('project_test_plan_changed');
  const test = projectPlanBatches(JSON.parse(testBytes.toString()))[0]!;
  if (test.schemaVersion !== 2 || !test.executor) throw new Error('project_test_requires_registered_docker');
  const dependencyHash = await dependencyDigest(await validateDependencies(test.dependencyDirectory));
  if(r.dependencyHash!==undefined&&r.dependencyHash!==dependencyHash)throw new Error('project_dependencies_changed');
  const workspace = join(root, 'workspace');
  const grant: Grant = { id: randomUUID(), source: a.source, workspace, H: r.candidate.H, treeSha256: '', allowedPaths: r.allowedPaths, allowRepair: a.allowRepair, allowReconcileEnded: a.allowReconcileEnded, maxRepairRounds: a.maxRepairRounds, profile: 'project-v1', materialPaths: r.materialPaths, ...(r.projectFiles?{projectFiles:{protectedPaths:r.protectedPaths}}:{}) };
  const project: ProjectContract = { sourceCandidate: r.candidate, materialPaths: r.materialPaths, protectedPaths: r.protectedPaths, contract: r.contract, testPlan: join(root, 'test-plan.json'), testPlanSha256: hash(testBytes), dependencyHash, generatedDirectories: r.generatedDirectories, ...(r.expectedImage!==undefined?{expectedImage:r.expectedImage}:{}),...(r.priorReview ? { priorReview: r.priorReview } : {}), ...(r.queueOperation ? { queueOperation: r.queueOperation } : {}),...(r.materialView?{materialView:r.materialView}:{}),...(r.projectFiles?{projectFiles:true as const}:{}),...(r.nativeWorkingTree?{nativeWorkingTree:true as const}:{}) };
  validateProjectContract(project, grant);
  for (const h of [r.candidate.H, r.candidate.B]) if (await git(r.objects, ['rev-parse', h + '^{commit}']) !== h) throw new Error('project_source_object_changed');
  const sourceMergeBase = await git(r.objects, ['merge-base', r.candidate.B, r.candidate.H]);
  await privateDirectory(root, true); await mkdir(workspace, { mode: 0o700 });
  await writeFile(join(root, 'config.json'), configBytes, { flag: 'wx', mode: 0o600 }); await writeFile(join(root, 'request.json'), requestBytes, { flag: 'wx', mode: 0o600 }); await writeFile(project.testPlan, testBytes, { flag: 'wx', mode: 0o600 });
  save(join(root, 'preparation-intent.json'), { controllerPid: process.pid, requestSha256: hash(requestBytes), configSha256: hash(configBytes), workspace, phase: 'preparing_no_model_dispatch' });
  let preparationStep = 0;
  const prepareGit = (args: string[]) => mutateGit(workspace, args, join(root, 'preparation-git-' + (++preparationStep)));
  try {
  // Keep both fixed histories: a later full PR review needs B even when it is
  // not an ancestor of H. Private refs retain them without changing checkout.
  // No credential, hook, config, uncommitted file or publishing setup is copied.
  await prepareGit(['init', '--template=', '--initial-branch=project-base']);
  await selectMaterialView(workspace,project,prepareGit);
  await prepareGit(['fetch', '--no-tags', '--no-recurse-submodules', r.objects, r.candidate.H + ':refs/tongxu/source-head', r.candidate.B + ':refs/tongxu/source-base']);
  for (const [ref, h] of [['source-head', r.candidate.H], ['source-base', r.candidate.B]]) if (await git(workspace, ['rev-parse', 'refs/tongxu/' + ref + '^{commit}']) !== h) throw new Error('project_fixed_history_changed');
  if (await git(workspace, ['merge-base', r.candidate.B, r.candidate.H]) !== sourceMergeBase) throw new Error('project_fixed_history_changed');
  await prepareGit(['checkout', '-B', 'project-base', r.candidate.H]); await prepareGit(['switch', '-c', 'repair-project']);
  if ((await git(workspace, ['ls-files', '--stage'])).split('\n').some(line => line.startsWith('160000 '))) throw new Error('project_submodule_material_unavailable');
  const initial = await tree(workspace, true); projectMaterial(initial, project);
  checkProjectOutputs(initial,project.generatedDirectories);
  await projectTestPlan(project);
  for (const path of [...r.allowedPaths, ...r.protectedPaths]) if (!initial[path]) throw new Error('project_scope_path_missing');
  grant.treeSha256 = treeHash(initial); save(join(root, 'grant.json'), grant);
  save(join(workspace, '.git', 'tongxu-managed.json'), { kind: 'owned-project-workspace', executionRoot: root, initialH: grant.H, initialTreeSha256: grant.treeSha256, sourceCandidate: r.candidate, requestSha256: hash(requestBytes), preparer: 'tongxu-fixed-project-preparer', preparerSourceWritesFinished: true });
  const candidate = await localCandidate(workspace, grant.H, true);
  const plan: RepairPlan = { ...config, schemaVersion: 1, kind: 'tongxu-controlled-repair', workspace, candidate, grant: join(root, 'grant.json'), findings: r.findings, test: 'registered-project-tests-v1', demonstrationFixture: r.demonstrationFixture, project };
  save(join(root, 'plan.json'), plan); save(join(root, 'preparation-exit.json'), { status: 'prepared', controllerPid: process.pid, modelDispatched: false });
  return { plan: join(root, 'plan.json'), operation: join(root, 'operation'), candidate, sourceCandidate: r.candidate };
  } catch (error) {
    save(join(root, 'preparation-exit.json'), { status: 'failed', controllerPid: process.pid, modelDispatched: false, reason: error instanceof Error ? error.message : 'preparation_failed' }); throw error;
  }
}

const testInputCommit=['-c','user.name=Tongxu fixed test input','-c','user.email=tests@localhost','-c','commit.gpgSign=false','commit','--allow-empty','-m','fixed project test input'];
function batches(paths:string[],size:number,prefix:string[]){
  return Array.from({length:Math.ceil(paths.length/size)},(_,i)=>[...prefix,...paths.slice(i*size,(i+1)*size)]);
}
const stageAdditions=(paths:string[])=>batches(paths,64,['--literal-pathspecs','add','--force','--']);
const checkoutFiles=(paths:string[],dir:string)=>batches(paths,32,['checkout-index','--force','--ignore-skip-worktree-bits','--prefix='+dir+'/', '--']);
type ProjectTestPreparation={startGit:(directory:string,effect:()=>void)=>void;requestRuntime:()=>void};

/** Run unchanged registered tools against a disposable exact Git input. The
 * writable repair workspace and all trusted controller records stay unmounted. */
export async function testProject(workspace: string, directory: string, p: ProjectContract,startGate?:DockerStartGate,preparation?:ProjectTestPreparation) {
  if(p.expectedImage!==undefined){
    if(startGate?.expectedImage!==undefined&&startGate.expectedImage!==p.expectedImage)throw new Error('project_work_environment_changed_prepare_again');
    startGate={...startGate,expectedImage:p.expectedImage};
  }
  const fixed = await projectTestPlan(p);
  if(fixed.dependencies&&!p.nativeWorkingTree&&await exists(join(workspace,'node_modules')))
    throw new Error('project_dependency_overlaps_source');
  const current = await tree(workspace, true, p.nativeWorkingTree), inputHash = treeHash(current);
  checkProjectOutputs(current,fixed.generatedDirectories);
  const sourceHead = await git(workspace, ['rev-parse', 'HEAD']), sourceHeadTree = await git(workspace, ['rev-parse', sourceHead + '^{tree}']);
  if (fixed.dependencies && Object.keys(current).some(path => path === 'node_modules' || path.startsWith('node_modules/'))) throw new Error('project_dependency_overlaps_source');
  await privateDirectory(directory, true); const work = join(directory, 'work'), output = join(directory, 'output');
  save(join(directory, 'test-intent.json'), { kind: 'registered-project-tests-v1', directory, workspace, generatedDirectories: p.generatedDirectories, controllerPid: process.pid, candidateTreeSha256: inputHash, testPlanSha256: p.testPlanSha256 });
  save(join(directory, 'test-progress.json'), { phase: 'preparing_input' });
  await mkdir(work, { mode: 0o700 }); await mkdir(output, { mode: 0o700 });
  let setupIndex = 0;
  const setupGit = (args: string[]) => {
    const capture=join(directory,'git-setup-'+setupIndex++);
    return mutateGit(work,args,capture,preparation?(effect=>preparation.startGit(capture,effect)):undefined);
  };
  await setupGit(['init', '--template=']);
  await selectMaterialView(work,p,setupGit);
  await setupGit(['fetch', '--no-tags', '--no-recurse-submodules', workspace, await git(workspace, ['rev-parse', 'HEAD'])]);
  await setupGit(['checkout', '--detach', 'FETCH_HEAD']);
  const indexedAdditions:string[]=[];
  if(p.projectFiles){
    const checkout=await tree(work,true);
    if(p.nativeWorkingTree){
      const indexed=new Set((await gitReadOnly(workspace,['ls-files','--cached','-z'])).split('\0'));
      for(const path of Object.keys(current)){
        if(!Object.hasOwn(checkout,path)&&indexed.has(path))indexedAdditions.push(path);
      }
    }
    for(const path of Object.keys(checkout)){
      if(Object.hasOwn(current,path))continue;
      const file=join(work,path);
      await unlink(file);
      for(let parent=dirname(file);parent!==work;parent=dirname(parent)){
        try{await rmdir(parent);}catch(error){
          if((error as NodeJS.ErrnoException).code!=='ENOTEMPTY')throw error;
          break;
        }
      }
    }
  }
  const directories=new Set([work]);
  for(const [path,entry] of Object.entries(current)){
    const components=path.split('/');
    const filename=components.pop()!;
    let parent=work;
    for(const component of components){
      parent=join(parent,component);
      if(directories.has(parent))continue;
      if(await exists(parent)){
        if(!(await lstat(parent)).isDirectory())throw new Error('project_test_candidate_path_conflict');
      }else await mkdir(parent,{mode:0o700});
      directories.add(parent);
    }
    const file=join(parent,filename);
    if(await exists(file))await regular(file,projectWorkspaceFileLimit);
    const bytes=await regular(join(workspace,path),projectWorkspaceFileLimit);
    if(hash(bytes)!==entry.sha256)throw new Error('project_test_source_changed:'+path);
    await writeFile(file,bytes,{mode:0o600});
    await chmod(file,0o600|(entry.executable??0));
  }
  await setupGit(['add', '--all']);
  // git mv may have registered a destination matching .gitignore. Preserve
  // only actual index members. The candidate blob/mode checks below still apply.
  for(const args of stageAdditions(indexedAdditions))await setupGit(args);
  await setupGit(testInputCommit);
  const H=await git(work,['rev-parse','HEAD']),T=await git(work,['rev-parse','HEAD^{tree}']);
  const tracked=new Map((await gitReadOnly(work,['ls-tree','-r','-z',H])).split('\0').filter(Boolean).map(row=>{
    const tab=row.indexOf('\t');
    return [row.slice(tab+1),row.slice(0,tab)];
  }));
  const sourcePaths=Object.keys(current);
  for(const [path,entry] of Object.entries(current)){
    const record=tracked.get(path);
    if(!record)throw new Error('project_test_worktree_file_missing_from_candidate:'+path);
    const bytes=await regular(join(work,path),projectWorkspaceFileLimit);
    const object=createHash('sha1').update(Buffer.from(`blob ${bytes.length}\0`)).update(bytes).digest('hex');
    const executable=Boolean((entry.executable??0)&0o100);
    const mode=executable?'100755':'100644';
    if(hash(bytes)!==entry.sha256 || Boolean((await lstat(join(work,path))).mode&0o100)!==executable || record!==`${mode} blob ${object}`)
      throw new Error('project_test_candidate_blob_or_mode_mismatch:'+path);
  }
  // A matching blob can still be transformed by Git on checkout.
  const checkout=join(directory,'candidate-checkout');
  if(sourcePaths.length||p.projectFiles){
    await mkdir(checkout,{mode:0o700});
    for(const args of checkoutFiles(sourcePaths,checkout))await setupGit(args);
    for(const path of sourcePaths){
      const file=join(checkout,path);
      if(hash(await regular(file,projectWorkspaceFileLimit))!==current[path]!.sha256 ||
        Boolean((await lstat(file)).mode&0o100)!==Boolean((current[path]!.executable??0)&0o100))
        throw new Error('project_test_candidate_checkout_mismatch:'+path);
      if(p.projectFiles)await chmod(file,0o600|(current[path]!.executable??0));
    }
  }
  const generated = [];
  for (const [index, path] of p.generatedDirectories.entries()) {
    const source = join(directory, 'generated-' + index); await mkdir(source, { mode: 0o700 }); await mkdir(join(work, path), { recursive: true, mode: 0o700 }); generated.push({ path, source });
  }
  if (fixed.dependencies) {
    // OCI cannot create a child mount point underneath an already readonly
    // parent bind. This empty directory is a mount target, never a dependency.
    await mkdir(join(work, 'node_modules'), { mode: 0o700 });
  }
  const pre = await fingerprint(work, Object.keys(current), entries => save(join(directory, 'input-state.json'), entries));
  save(join(directory, 'input.json'), { candidateTreeSha256: inputHash, H, T, sourceCandidate: p.sourceCandidate, preFingerprint: pre, testPlanSha256: p.testPlanSha256, dependencyHash: p.dependencyHash, protectedPaths: p.protectedPaths });
  // Keep Git metadata in the host fingerprint, outside the candidate mount.
  // Tests see byte-identical selected files and cannot recover omitted blobs.
  const executionWork=p.projectFiles?checkout:p.materialView?join(directory,'material-work'):work;
  const separateMount=executionWork!==work;
  if(p.materialView){
    await mkdir(executionWork,{mode:0o700});for(const [path,entry] of Object.entries(current)){const full=join(executionWork,path);await mkdir(dirname(full),{recursive:true,mode:0o700});await writeFile(full,await regular(join(work,path),projectWorkspaceFileLimit),{mode:0o600});await chmod(full,0o600|(entry.executable??0));}
  }
  if(separateMount){
    for(const path of p.generatedDirectories)await mkdir(join(executionWork,path),{recursive:true,mode:0o700});if(fixed.dependencies)await mkdir(join(executionWork,'node_modules'),{mode:0o700});
    if(treeHash(await tree(executionWork,true,false,!!fixed.dependencies))!==inputHash)throw new Error('project_test_material_copy_changed');
  }
  return runProjectTestInput(workspace,directory,p,{fixed,work,output,current,inputHash,pre,H,T,generated,
    sourceHead,sourceHeadTree,executionWork,separateMount},startGate,preparation);
}

type PreparedProjectTest={fixed:Awaited<ReturnType<typeof projectTestPlan>>;work:string;output:string;current:Tree;
  inputHash:string;pre:string;H:string;T:string;generated:{source:string;path:string}[];
  sourceHead:string;sourceHeadTree:string;executionWork:string;separateMount:boolean;priorObservation?:string};

// Reuse the exact prepared tree only before any probe, container or test.
// An observation failure must prove both read-only calls and nothing else.
export async function checkPreparedProjectTest(workspace:string,directory:string,p:ProjectContract,priorController:number){
  const fail=():never=>{throw new Error('project_test_preparation_not_verified');};
  const read=async(name:string)=>JSON.parse((await regular(join(directory,name),16*1024*1024)).toString());
  const work=join(directory,'work'),output=join(directory,'output'),executionWork=join(directory,'candidate-checkout');
  const progress=await read('test-progress.json'),intent=await read('test-intent.json'),input=await read('input.json');
  const observed=canonical(progress)===canonical({phase:'runtime_requested'});
  if(!p.nativeWorkingTree||!p.projectFiles||p.materialView||
     processState(priorController)!=='ended'||!observed&&canonical(progress)!==canonical({phase:'preparing_input'})||
     await realpath(directory)!==directory||await realpath(work)!==work||await realpath(executionWork)!==executionWork||
     await realpath(output)!==output||(await readdir(output)).length||await exists(join(executionWork,'.git')))fail();
  const fixed=await projectTestPlan(p),current=await tree(workspace,true,true),inputHash=treeHash(current);
  checkProjectOutputs(current,fixed.generatedDirectories);
  const priorObservation=observed?await failedDockerObservation(fixed.plan.executor,join(directory,'runtime'),p.expectedImage):undefined;
  const generated=fixed.generatedDirectories.map((path,i)=>({path,source:join(directory,'generated-'+i)}));
  const empty=async(path:string)=>{
    if(await realpath(path)!==path||!(await lstat(path)).isDirectory()||(await readdir(path)).length)fail();
  };
  for(const {source,path} of generated){
    await empty(source);
    await empty(join(work,path));
    await empty(join(executionWork,path));
  }
  const mountNames=generated.map((_,i)=>'generated-'+i);
  const entries=await readdir(directory,{withFileTypes:true});
  const gitDirs=entries.filter(x=>/^git-setup-\d+$/.test(x.name)&&x.isDirectory());
  const paths=Object.keys(current);
  const headFiles=(await gitReadOnly(workspace,['ls-tree','-r','--name-only','-z',p.sourceCandidate.H])).split('\0');
  const writable=[...headFiles,...paths].filter(path=>!p.protectedPaths.includes(path));
  const indexed=new Set(await checkRepairIndex(workspace,directory,writable,current,undefined,'verify-matching',true));
  const additions=paths.filter(path=>indexed.has(path));
  const steps=[['init','--template='],['fetch','--no-tags','--no-recurse-submodules',workspace,p.sourceCandidate.H],
    ['checkout','--detach','FETCH_HEAD'],['add','--all'],...stageAdditions(additions),testInputCommit,...checkoutFiles(paths,executionWork)];
  if(gitDirs.length!==steps.length||entries.some(e=>e.isSymbolicLink()||
      !gitDirs.includes(e)&&!['test-intent.json','test-progress.json','input-state.json','input.json','work','output','candidate-checkout',...mountNames,
        ...(observed?['runtime']:[])].includes(e.name)))fail();
  for(let i=0;i<gitDirs.length;i++){
    const sub='git-setup-'+i+'/';
    const launch=await read(sub+'launch.json'),exit=await read(sub+'exit.json'),proc=await read(sub+'process.json');
    const argv=['-c','core.hooksPath=/dev/null','-c','core.fsmonitor=false','-C',work,...steps[i]!];
    if(canonical(launch.args)!==canonical(argv)||launch.cwd!==work||launch.command!=='/usr/bin/git'||launch.status!=='launch_registered'||
       processState(proc.pid)!=='ended'||exit.code!==0||exit.signal!==null)fail();
  }
  const H=await gitReadOnly(work,['rev-parse','HEAD']),T=await gitReadOnly(work,['rev-parse','HEAD^{tree}']);
  const sourceHead=await gitReadOnly(workspace,['rev-parse','HEAD']),sourceHeadTree=await gitReadOnly(workspace,['rev-parse','HEAD^{tree}']);
  const pre=await fingerprint(work,Object.keys(current));
  if(canonical(intent)!==canonical({kind:'registered-project-tests-v1',directory,workspace,generatedDirectories:fixed.generatedDirectories,
       controllerPid:priorController,candidateTreeSha256:inputHash,testPlanSha256:p.testPlanSha256})||
     sourceHead!==p.sourceCandidate.H||await gitReadOnly(work,['rev-parse','HEAD^'])!==sourceHead||
     canonical(input)!==canonical({candidateTreeSha256:inputHash,H,T,sourceCandidate:p.sourceCandidate,
       preFingerprint:pre,testPlanSha256:p.testPlanSha256,dependencyHash:p.dependencyHash,protectedPaths:p.protectedPaths})||
     hash(canonical(await read('input-state.json')))!==pre||
     treeHash(await tree(work,true,false,!!fixed.dependencies))!==inputHash||
     treeHash(await tree(executionWork,true,false,!!fixed.dependencies))!==inputHash)fail();
  return {fixed,work,output,current,inputHash,pre,H,T,generated,sourceHead,sourceHeadTree,executionWork,separateMount:true,priorObservation};
}
export async function continueProjectTest(workspace:string,directory:string,p:ProjectContract,priorController:number,startGate:DockerStartGate){
  if(p.expectedImage!==undefined){
    if(startGate.expectedImage!==undefined&&startGate.expectedImage!==p.expectedImage)throw new Error('project_work_environment_changed_prepare_again');
    startGate={...startGate,expectedImage:p.expectedImage};
  }
  const prepared=await checkPreparedProjectTest(workspace,directory,p,priorController);
  // This exclusive receipt prevents two controllers from starting the same
  // prepared checkout. The original intent and process history stay intact.
  await writeFile(join(directory,'test-continuation.json'),canonical({priorController,controllerPid:process.pid,
    priorProgress:{phase:prepared.priorObservation?'runtime_requested':'preparing_input'},
    ...(prepared.priorObservation?{priorObservation:prepared.priorObservation}:{}),inputHash:prepared.inputHash,pre:prepared.pre,testPlanSha256:p.testPlanSha256}),
    {mode:0o600,flag:'wx'});
  return runProjectTestInput(workspace,directory,p,prepared,startGate);
}
async function runProjectTestInput(workspace:string,directory:string,p:ProjectContract,prepared:PreparedProjectTest,
    startGate?:DockerStartGate,preparation?:ProjectTestPreparation){
  const {fixed,work,output,current,inputHash,pre,H,T,generated,sourceHead,sourceHeadTree,executionWork,separateMount}=prepared;
  save(join(directory, 'test-progress.json'), { phase: 'runtime_requested' });
  preparation?.requestRuntime();
  const runtime = await DockerRuntime.prepare(fixed.plan.executor, join(directory, 'runtime'),startGate,prepared.priorObservation), tools = [];
  let executionHealthy = true;
  // All batches share the registered environment and the ordered test
  // receipts. Never start a later batch if an earlier tool failed.
  registered: for (const batch of fixed.batches) for (const tool of batch.tools) {
    const index=tools.length;
    let observed: unknown[] = [];
    const currentInput = await fingerprint(work, Object.keys(current), entries => { observed = entries; }), currentDependencies = await dependencyDigest(fixed.dependencies);
    if (currentInput !== pre || currentDependencies !== p.dependencyHash || separateMount&&treeHash(await tree(executionWork,true,false,!!fixed.dependencies))!==inputHash) {
      const expected = new Map<string, unknown>(JSON.parse((await regular(join(directory, 'input-state.json'), 16 * 1024 * 1024)).toString()));
      const actual = new Map<string, unknown>(observed as Array<[string, unknown]>);
      const changed = [...new Set([...expected.keys(), ...actual.keys()])].filter(path => JSON.stringify(expected.get(path)) !== JSON.stringify(actual.get(path)));
      save(join(directory, 'input-change-' + index + '.json'), { expectedInput: pre, currentInput, expectedDependencies: p.dependencyHash, currentDependencies, changed, observed });
      throw new Error('project_test_input_changed:' + JSON.stringify({ paths: changed.slice(0, 10), count: changed.length, dependencies: currentDependencies !== p.dependencyHash }));
    }
    const resultDirectory = join(output, String(index)); await mkdir(resultDirectory, { mode: 0o700 });
    save(join(directory, 'test-progress.json'), { phase: 'tool_requested', toolIndex: index });
    const writable=tool.writableOutputs??[];
    const r = await runtime.run({ directory: join(directory, 'tool-' + index), work:executionWork, readOnlyWork: true, outputMounts: generated.map(m => ({ ...m, writable: writable.includes(m.path) })), resultDirectory, dependencies: fixed.dependencies, argv: tool.argv, timeoutMs: tool.timeoutMs, maxBytes: 4 * 1024 * 1024, binding: { run: inputHash, stage: index, tool: tool.id, head: H, tree: T, planHash: p.testPlanSha256 },startGate });
    // Never invoke Git in a checkout after candidate-controlled commands.
    const artifacts = await generatedEvidence(generated);
    save(join(directory, 'generated-state-' + index + '.json'), artifacts);
    const generatedArtifacts = { valid: artifacts.valid, count: artifacts.files.length, sha256: artifacts.sha256 };
    const inputUnchanged = await fingerprint(work, Object.keys(current)) === pre && generatedArtifacts.valid&&(!separateMount||treeHash(await tree(executionWork,true,false,!!fixed.dependencies))===inputHash), dependenciesUnchanged = await dependencyDigest(fixed.dependencies) === p.dependencyHash;
    executionHealthy &&= inputUnchanged && dependenciesUnchanged && ['completed', 'failed'].includes(r.status);
    const resultFiles = await readdir(resultDirectory);
    if (resultFiles.some(name => name !== 'result.json')) executionHealthy = false;
    if (resultFiles.includes('result.json')) try { await regular(join(resultDirectory, 'result.json'), 4 * 1024 * 1024); } catch { executionHealthy = false; }
    let sampleSet;
    if (tool.expectedSampleIds) {
      let value: unknown;
      try { value = JSON.parse((await regular(join(resultDirectory, 'result.json'), 4 * 1024 * 1024)).toString()); } catch { /* missing original coverage stays incomplete */ }
      sampleSet = samples(value, tool.expectedSampleIds, executionHealthy && r.exitCode === 0);
    }
    tools.push({ id: tool.id, argv: tool.argv, status: r.status, exitCode: r.exitCode, inputUnchanged, dependenciesUnchanged, generatedArtifacts, registeredSampleIds: tool.expectedSampleIds ?? [], ...(sampleSet ? { sampleSet } : {}), stdout: r.stdout.toString().slice(0, 16000), stderr: r.stderr.toString().slice(0, 16000), stdoutSha256: hash(r.stdout), stderrSha256: hash(r.stderr), dockerRecordSha256: hash(r.record) });
    if (!executionHealthy || r.exitCode !== 0) break registered;
  }
  if (treeHash(await tree(workspace, true, p.nativeWorkingTree)) !== inputHash) throw new Error('repair_workspace_changed_during_tests');
  const passed = executionHealthy && tools.length === fixed.plan.tools.length && tools.every(t => t.status === 'completed' && t.exitCode === 0 && (!t.sampleSet || t.sampleSet.complete && t.sampleSet.samples.every(s => s.status === 'ok')));
  const result = { kind: 'registered-project-tests-v1', passed, executionHealthy, candidateTreeSha256: inputHash, H, T,
    sourceInput: { sourceHead, sourceHeadTree, frozenWorkingTreeSha256: inputHash, testedCommit: H, testedTree: T, matchesSourceHeadTree: sourceHeadTree === T, scope: 'frozen_working_files; uncommitted changes need a later committed-candidate binding',...(p.projectFiles?{executionView:'project_candidate_checkout',gitMetadataMounted:false,...(p.nativeWorkingTree?{nativeWorkingTree:true as const}:{})}:p.materialView?{executionView:'selected_material_files',gitMetadataMounted:false,unselectedRuntimeBehavior:'not_executed'}:{}) },
    tools, failure: executionHealthy ? null : 'test_execution_or_input_unverified', exit: { code: passed ? 0 : 1, signal: null }, businessCorrectness: 'requires_independent_review', testPlanSha256: p.testPlanSha256 };
  save(join(directory, 'result.json'), result); save(join(directory, 'test-progress.json'), { phase: 'completed', toolsRequested: tools.length }); return result;
}
export async function reconcileProjectTests(operation: string, p: ProjectContract) {
  const { plan } = await projectTestPlan(p);
  const walk = async (directory: string) => {
    const testDataDirectories = new Set<string>();
    if (projectTestNamespace(operation, directory) || directory === operation && await exists(join(directory, 'test-intent.json'))) {
      const intent = JSON.parse((await regular(join(directory, 'test-intent.json'))).toString());
      const progress = JSON.parse((await regular(join(directory, 'test-progress.json'))).toString());
      if (intent.directory !== directory || intent.testPlanSha256 !== p.testPlanSha256 || JSON.stringify(intent.generatedDirectories) !== JSON.stringify(p.generatedDirectories) || !['preparing_input', 'runtime_requested', 'tool_requested', 'completed'].includes(progress.phase)) throw new Error('project_test_intent_unverified');
      testDataDirectories.add('work'); testDataDirectories.add('output');testDataDirectories.add('material-work');testDataDirectories.add('candidate-checkout');
      p.generatedDirectories.forEach((_, i) => testDataDirectories.add('generated-' + i));
      if (progress.phase !== 'preparing_input' && !await exists(join(directory, 'runtime/probe/execution.json'))) throw new Error('project_test_capture_missing');
      const requested = progress.phase === 'completed' ? progress.toolsRequested : progress.phase === 'tool_requested' ? progress.toolIndex + 1 : 0;
      if (!Number.isSafeInteger(requested) || requested < 0 || requested > plan.tools.length) throw new Error('project_test_intent_unverified');
      for (let i = 0; i < requested; i++) if (!await exists(join(directory, 'tool-' + i, 'execution.json'))) throw new Error('project_test_capture_missing');
    }
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) throw new Error('unsafe_operation_entry');
      if (entry.isDirectory() && !testDataDirectories.has(entry.name) && entry.name !== 'client-config' && !entry.name.startsWith('recovery-')) await walk(join(directory, entry.name));
      else if (entry.name === 'execution.json' && entry.isFile()) {
        const bytes = await regular(join(directory, entry.name)), record = JSON.parse(bytes.toString());
        if (record.kind !== 'tongxu-docker-execution') continue;
        if (record.clientPid && processState(record.clientPid) !== 'ended') throw new Error('project_test_client_active_or_unknown');
        const state = await reconcileDocker(directory, 'inspect', plan.executor!);
        if (!['ended', 'original_completed_record', 'ended_from_original_recovery', 'not_started'].includes(state.outcome)) throw new Error('project_test_container_active_or_unknown');
        if (state.outcome === 'not_started'&&state.cleanup!=='removed') await reconcileDocker(directory, 'stop', plan.executor!);
      }
    }
  };
  await walk(operation);
}
