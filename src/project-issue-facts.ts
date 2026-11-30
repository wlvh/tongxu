import {hash} from './snapshot.js';
import {canonical} from './comparison.js';
import type {ProjectIssue,ProjectWorkDraft} from './project-work-store.js';

export type IssueExecutionFact={requestId:string;date:string;testedCommit:string;tree:string;testPlanSha256:string;
  resultSha256:string;requirementsSha256:string;image:string;passed:boolean};
export type IssueFactRevision={beforeSha256:string;bodySha256:string;recordedAt:string;appendix:string;fact:IssueExecutionFact};
type IssueIdentity=Pick<ProjectIssue,'number'|'url'|'body'>&Partial<Pick<ProjectIssue,'title'|'githubIssue'>>;
type WorkIssue=Pick<ProjectWorkDraft,'issue'|'issueFacts'>;

export function issueFactAppendix(fact:IssueExecutionFact){
  return '\n\n## 工程事实记录\n'+[
    `- 日期 ${fact.date}`,
    `- 事实 登记验证${fact.passed?'通过':'失败'}，受测提交 ${fact.testedCommit}，受测树 ${fact.tree}，环境 ${fact.image}。`,
    `- 依据 原执行 ${fact.requestId}，生效判据 ${fact.requirementsSha256}，登记测试 ${fact.testPlanSha256}，原结果 ${fact.resultSha256}。`,
    '- 对已有结果的影响 本条记录验证观察。沿用原目标、范围、验收条款和登记测试。',
  ].join('\n');
}

/** The unchanged prefix is the reviewed requirement. The appendices are
 * records of observed executions and cannot supply replacement criteria. */
export function currentWorkIssue(work:WorkIssue){
  const {issue}=work,revisions=work.issueFacts??[];
  let {body,bodySha256}=issue;
  if(revisions.length&&hash(body)!==bodySha256)throw new Error('project_issue_facts_original_changed');
  for(const revision of revisions){
    if(revision.beforeSha256!==bodySha256||revision.appendix!==issueFactAppendix(revision.fact))
      throw new Error('project_issue_facts_original_changed');
    body+=revision.appendix;
    bodySha256=hash(body);
    if(bodySha256!==revision.bodySha256)throw new Error('project_issue_facts_original_changed');
  }
  return {...issue,body,bodySha256};
}

/** Only use overlapping, byte-for-byte compatible chains from the same
 * project. A linked work still has to pass its own approval and authority checks. */
export function withSharedIssueFacts<T extends WorkIssue>(work:T,projectWorks:readonly ProjectWorkDraft[]):T{
  const {issue}=work;
  if(!issue.githubIssue)return work;
  let revisions=work.issueFacts??[];
  for(const draft of projectWorks)for(const version of [draft,...draft.prior??[]]){
    const basis=version.issue,chain=version.issueFacts;
    if(!chain?.length||!basis||basis.number!==issue.number||basis.url!==issue.url||basis.title!==issue.title||
       basis.githubIssue?.id!==issue.githubIssue.id||basis.bodySha256!==issue.bodySha256)continue;
    const common=Math.min(revisions.length,chain.length);
    if(canonical(revisions.slice(0,common))!==canonical(chain.slice(0,common)))
      throw new Error('project_issue_facts_original_changed');
    if(chain.length>revisions.length)revisions=chain;
  }
  if(!revisions.length)return work;
  const shared={...work,issueFacts:revisions};
  currentWorkIssue(shared);
  return shared;
}

export function matchesWorkIssue(work:WorkIssue,observed:IssueIdentity){
  const issue=currentWorkIssue(work);
  return observed.number===issue.number&&observed.url===issue.url&&hash(observed.body)===issue.bodySha256&&
    (!work.issueFacts?.length||(!observed.title||observed.title===issue.title)&&
      (!observed.githubIssue||observed.githubIssue.id===issue.githubIssue?.id));
}

export function workIssueFactView(work:WorkIssue){
  if(!work.issueFacts?.length)return undefined;
  const observed=currentWorkIssue(work);
  return {issue:observed.number,url:observed.url,reviewedBodySha256:work.issue.bodySha256,
    observedBodySha256:observed.bodySha256,revisions:work.issueFacts};
}
export type WorkIssueFactView=NonNullable<ReturnType<typeof workIssueFactView>>;
