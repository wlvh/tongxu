import {canonical} from './comparison.js';
import {hash} from './snapshot.js';
import {assembleRolePrompt,upstreamRevision,type PromptRole} from './role-prompts.js';
import {workPreparationInstructions} from './project-work-contract.js';
import type {CodingWorkflowUse,readCodingWorkflowRevision} from './coding-workflow-source.js';

type WorkflowPackage=Awaited<ReturnType<typeof readCodingWorkflowRevision>>;
type Source={path:string;sha256:string;text:string};
type Assembly={parts:string[];sha256:string};
const legacyRoles:Partial<Record<CodingWorkflowUse,PromptRole>>={
  engineering_owner:'implementer',pr_review_correctness:'reviewer',finding_verification_fact:'verifier_fact',
  finding_verification_impact:'verifier_impact',integration_acceptance:'receiver'
};
const roleImpact:Record<CodingWorkflowUse,{controls:string;scenarios:string[]}> = {
  issue_author:{controls:'工作详情的 Issue 草案与验收计划',scenarios:['S1']},
  issue_review_completion:{controls:'需求与补充审查的完成性席',scenarios:['S1','S2']},
  issue_review_minimality:{controls:'需求与补充审查的最小性席',scenarios:['S1','S2']},
  engineering_owner:{controls:'工作准备、受控文件读写和登记测试',scenarios:['S1','S2','S3','S4']},
  pr_review_correctness:{controls:'正式 PR 与组合审核的正确性席',scenarios:['S1','S4','S5']},
  pr_review_impact:{controls:'正式 PR 与组合审核的影响席',scenarios:['S1','S4','S5']},
  finding_verification_fact:{controls:'正式审核中的事实核实和同会话修复',scenarios:['S3','S4']},
  finding_verification_impact:{controls:'正式审核中的影响核实',scenarios:['S3','S4']},
  integration_acceptance:{controls:'独立技术接收与组合验证依据',scenarios:['S4','S5']},
  delivery_explanation:{controls:'工作详情上的成果解读',scenarios:['S1','S5']}
};

async function legacySource(){
  const files=new Map<string,Source>(),roles=new Map<CodingWorkflowUse,Assembly>();
  for(const [use,role] of Object.entries(legacyRoles) as [CodingWorkflowUse,PromptRole][]){
    const prompt=await assembleRolePrompt(role);
    for(const part of prompt.parts){
      const path=part.kind==='upstream'?part.source.slice(part.source.indexOf(':',part.source.indexOf('@'))+1):part.source;
      files.set(path,{path,sha256:part.sha256,text:part.text});
    }
    roles.set(use,{parts:prompt.parts.map(part=>part.source),sha256:prompt.sha256});
  }
  const path='tongxu:src/project-work-contract.ts#workPreparationInstructions';
  files.set(path,{path,sha256:hash(workPreparationInstructions),text:workPreparationInstructions});
  return {revision:upstreamRevision,packageSha256:null,executionContract:null,
    preparation:{path,sha256:files.get(path)!.sha256},files,roles};
}

function packagedSource(pkg:WorkflowPackage){
  const roles=new Map(pkg.manifest.map(({use,promptPaths})=>[use,{parts:promptPaths,sha256:pkg.prompt(use).sha256}]));
  const files=new Map(pkg.sources.map(({path})=>[path,pkg.source(path)!]));
  const {revision,packageSha256,executionContract}=pkg.identity;
  return {revision,packageSha256,executionContract,files,roles};
}

function difference(before='',after=''){
  const left=before.match(/[^\n]*\n|[^\n]+$/g)??[],right=after.match(/[^\n]*\n|[^\n]+$/g)??[];
  let first=0,last=0;
  while(first<left.length&&first<right.length&&left[first]===right[first])first++;
  while(last<left.length-first&&last<right.length-first&&left.at(-1-last)===right.at(-1-last))last++;
  return {fromLine:first+1,before:left.slice(first,left.length-last).join(''),after:right.slice(first,right.length-last).join('')};
}

/** Compare verified source bytes. A source index declares a contract and
 * prompt order; it cannot prove the effects of prose on the installed host. */
export async function compareCodingWorkflow(current:WorkflowPackage|null,next:WorkflowPackage){
  const {files:before,roles:oldRoles,...active}=current?packagedSource(current):await legacySource();
  const {files:after,roles:newRoles,...candidate}=packagedSource(next);
  const paths=[...new Set([...before.keys(),...after.keys()])].sort();
  const changes=paths.flatMap(path=>{
    const old=before.get(path),fresh=after.get(path);
    if(old?.sha256===fresh?.sha256)return [];
    const kind=path.endsWith('/coding_workflow.json')?'role_index':
      path.startsWith('zh/docs/')||path.endsWith('/README.md')?'documentation':
      path.startsWith('tongxu:src/')?'host_preparation':'prompt';
    return [{path,kind,beforeSha256:old?.sha256??null,afterSha256:fresh?.sha256??null,...difference(old?.text,fresh?.text)}];
  });
  const roles=[...newRoles].flatMap(([use,to])=>{
    const from=oldRoles.get(use);
    return canonical(from)===canonical(to)?[]:[{use,before:from??null,after:to,...roleImpact[use]}];
  });
  const contract=active.executionContract===candidate.executionContract?'same_declared_contract':'changed_contract';
  return {status:'compared' as const,active,candidate,changes,roles,contract};
}
