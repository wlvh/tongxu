import { fileURLToPath } from 'node:url';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { exactKeys } from './authority-contract.js';
import { canonical } from './comparison.js';
import { hash } from './snapshot.js';

const repository = 'wlvh/coding-workflow';
export const firstCodingWorkflowRevision = '11cf57b34698e6f7b38ee73468e84103cde8f963';
const revision=firstCodingWorkflowRevision;
const packageSha256 = '61c96895fd565eab71c2e302144ad69f8fcb19d2713f15bc7055e13a464465ad';
const indexPath = 'zh/prompts/coding_workflow.json';
const entrypoint = 'zh/docs/development_workflow/README.md';
const adoption = 'zh/docs/development_workflow/version_adoption.md';
const promptReadme = 'zh/prompts/README.md';
const executionContract = 'coding-loop-v2';
const uses = [
  'issue_author', 'issue_review_completion', 'issue_review_minimality', 'engineering_owner',
  'pr_review_correctness', 'pr_review_impact', 'finding_verification_fact',
  'finding_verification_impact', 'integration_acceptance', 'delivery_explanation',
] as const;
export type CodingWorkflowUse = typeof uses[number];
const includedPackages = fileURLToPath(new URL('../../workflow-candidates', import.meta.url));
const includedSource = join(includedPackages,revision);

function parseIndex(text: string) {
  let index;
  try {
    index = JSON.parse(text);
  } catch {
    throw new Error('coding_workflow_index_invalid');
  }
  if (!exactKeys(index, ['schemaVersion', 'workflowId', 'workflowVersion', 'executionContract', 'language', 'entrypoint', 'roles']) ||
      index.schemaVersion !== 1 || index.workflowId !== 'coding-loop' || index.workflowVersion !== 2 ||
      index.executionContract !== executionContract || index.language !== 'zh' || index.entrypoint !== entrypoint) {
    throw new Error('coding_workflow_index_unsupported');
  }
  if (!exactKeys(index.roles, [...uses])) throw new Error('coding_workflow_uses_mismatch');
  const roles = new Map<CodingWorkflowUse, string[]>();
  for (const use of uses) {
    const role = index.roles[use];
    if (!exactKeys(role, ['promptPaths']) || !Array.isArray(role.promptPaths) || !role.promptPaths.length || role.promptPaths.length > 8) {
      throw new Error('coding_workflow_use_invalid');
    }
    const paths: unknown[] = role.promptPaths;
    if (new Set(paths).size !== paths.length || !paths.every((p): p is string => typeof p === 'string' && /^zh\/prompts\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.md$/.test(p))) {
      throw new Error('coding_workflow_source_path_invalid');
    }
    roles.set(use, paths);
  }
  return roles;
}

function sourceBytes(path:string){
  const file=lstatSync(path);
  if(!file.isFile()||file.nlink!==1||file.size>128*1024||realpathSync(path)!==path)throw new Error('coding_workflow_source_unavailable');
  const raw=readFileSync(path);
  if(raw.length!==file.size)throw new Error('coding_workflow_source_unavailable');
  return raw;
}
function readSource(root: string, path: string) {
  let raw:Buffer;
  try{raw=sourceBytes(join(root,path));}catch{throw new Error('coding_workflow_source_unavailable');}
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(raw);
  } catch {
    throw new Error('coding_workflow_source_invalid');
  }
  if (!text.trim() || text.includes('\0')) throw new Error('coding_workflow_source_invalid');
  return { path, sha256: hash(raw), bytes: raw.length, text };
}

/** The packaged source can be inspected without declaring that the runtime supports its controls. */
export async function readCodingWorkflowSource(root = includedSource) {
  return readPackage(root,revision,packageSha256);
}

/** Future releases are registered in the installed, reviewed source package. */
function installedPackage(selected:string,root= includedPackages){
  if(!/^[a-f0-9]{40}$/.test(selected))throw new Error('coding_workflow_request_invalid');
  let digest=packageSha256;
  if(selected!==revision){
    let registered;
    try{registered=JSON.parse(sourceBytes(join(root,'releases.json')).toString());}
    catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')throw new Error('coding_workflow_candidate_package_unavailable');throw error;}
    if(!registered||typeof registered!=='object'||Array.isArray(registered)||
       Object.entries(registered).some(([sha,digest])=>!/^[a-f0-9]{40}$/.test(sha)||typeof digest!=='string'||!/^[a-f0-9]{64}$/.test(digest)))
      throw new Error('coding_workflow_release_registry_invalid');
    digest=registered[selected];
    if(!digest)throw new Error('coding_workflow_candidate_package_unavailable');
  }
  return readPackage(join(root,selected),selected,digest);
}
export async function readCodingWorkflowRevision(selected=revision,root=includedPackages){
  return installedPackage(selected,root);
}
function readPackage(root:string,revision:string,packageSha256:string){
  const index = readSource(root, indexPath);
  const roles = parseIndex(index.text);
  const paths = [...new Set([entrypoint, adoption, promptReadme, ...Array.from(roles.values()).flat()])];
  const files = new Map(paths.map(path => readSource(root, path)).map(source => [source.path, source]));
  files.set(indexPath, index);
  const ordered = [...files.keys()].sort().map(path => files.get(path)!);
  if (hash(canonical(ordered.map(({path, sha256}) => [path, sha256]))) !== packageSha256) {
    throw new Error('coding_workflow_source_digest_mismatch');
  }
  const identity = { repository, revision, workflowId: 'coding-loop', workflowVersion: 2, executionContract, packageSha256 } as const;
  const reference = ({path, sha256, bytes}: typeof index) => ({path, sha256, bytes});
  return {
    identity,
    entrypoint,
    entrypointSource: files.get(entrypoint)!,
    adoption,
    sources: ordered.map(reference),
    manifest: [...roles].map(([use, promptPaths]) => ({ use, promptPaths: [...promptPaths] })),
    source(path: string) {
      const file = files.get(path);
      return file && { ...file };
    },
    prompt(use: string) {
      const promptPaths = roles.get(use as CodingWorkflowUse);
      if (!promptPaths) throw new Error('coding_workflow_use_invalid');
      const parts = promptPaths.map(path => ({ ...files.get(path)! }));
      const system = parts.map(part => part.text).join('\n\n');
      return { ...identity, use, parts, system, sha256: hash(system) };
    },
  };
}

export type CodingWorkflowPrompt=ReturnType<Awaited<ReturnType<typeof readCodingWorkflowSource>>['prompt']>;
type CodingWorkflowPackage=Awaited<ReturnType<typeof readCodingWorkflowSource>>;

export function issueAcceptancePlanPrompt(source:CodingWorkflowPackage){
  const {entrypointSource:readme}=source;
  const matches=[...readme.text.matchAll(/\*\*另一个 LLM 对话制定用户视角验收计划[^\n]*\n\n *```text\n([\s\S]*?)\n *```/g)];
  const plan=matches.length===1?matches[0]![1]!.split('\n').map(line=>line.trim()).join('\n'):'';
  if(!plan.trim())throw new Error('coding_workflow_acceptance_plan_prompt_missing');
  return {plan,readmeSha256:readme.sha256};
}

/** Validate the entrances this host actually assembles before offering adoption. */
export function assertCodingWorkflowControls(source:CodingWorkflowPackage){
  issueAcceptancePlanPrompt(source);
  for(const use of uses){
    const role=source.manifest.find(role=>role.use===use),prompt=source.prompt(use);
    if(prompt.use!==use||prompt.revision!==source.identity.revision||prompt.executionContract!==executionContract||
       prompt.packageSha256!==source.identity.packageSha256||!prompt.system.trim()||hash(prompt.system)!==prompt.sha256||
       canonical(role?.promptPaths)!==canonical(prompt.parts.map(part=>part.path))||prompt.parts.some(part=>
          source.source(part.path)?.sha256!==part.sha256||hash(part.text)!==part.sha256))
      throw new Error('coding_workflow_control_source_invalid');
  }
}

// This role is also checked synchronously inside the queue transaction.
export function inspectIntegrationAcceptance(value:CodingWorkflowPrompt){
  if(value?.revision!==revision){
    if(canonical(value)!==canonical(installedPackage(value?.revision).prompt('integration_acceptance')))throw new Error('receiver_workflow_prompt_changed');
    return;
  }
  const path='zh/prompts/integration_acceptance.md',sha256='210ec5957b5e198567e2fe8477e53c01b4e0b4d3e135c4f921ebb9750e2243b1';
  const system=value?.system;
  if(typeof system!=='string'||hash(system)!==sha256||canonical(value)!==canonical({
    repository,revision,workflowId:'coding-loop',workflowVersion:2,executionContract,packageSha256,
    use:'integration_acceptance',parts:[{path,sha256,bytes:Buffer.byteLength(system),text:system}],system,sha256
  }))throw new Error('receiver_workflow_prompt_changed');
}

export async function readCodingWorkflowUpstream():Promise<{main:string;firstMerged:boolean}>{
  const root='https://api.github.com/repos/'+repository;
  const read=async(path:string)=>{
    const response=await fetch(root+path,{redirect:'error',signal:AbortSignal.timeout(15000),headers:{Accept:'application/vnd.github+json'}});
    if(!response.ok)throw new Error('coding_workflow_upstream_unavailable');
    return response.json();
  };
  let main:string;
  try{
    const branch=await read('/branches/main');
    main=branch.commit?.sha;
    if(branch.name!=='main'||!/^[a-f0-9]{40}$/.test(main))throw new Error('coding_workflow_upstream_invalid');
    if(main===revision)return {main,firstMerged:true};
    const comparison=await read('/compare/'+revision+'...'+main);
    return {main,firstMerged:comparison.status==='ahead'&&comparison.base_commit?.sha===revision&&comparison.merge_base_commit?.sha===revision};
  }catch(error){
    if(error instanceof Error&&error.message.startsWith('coding_workflow_'))throw error;
    throw new Error('coding_workflow_upstream_unavailable');
  }
}
