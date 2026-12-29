import type {CodingWorkflowPrompt} from './coding-workflow-source.js';
import type {CodexApiAccount} from './live-codex.js';
import type {CurrentCheckRef} from './project-work-current.js';
import {DatabaseSync} from 'node:sqlite';
import {writeFile} from 'node:fs/promises';
import {lstatSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {hash,privateDirectory} from './snapshot.js';
import {regular,exists} from './repair-workspace.js';
import {canonical} from './comparison.js';
import type {ProjectChatScope} from './project-chat.js';
import type {DockerConfig} from './docker-sandbox.js';
import type {WorkProposal} from './project-work-contract.js';
import type {RegisteredWorkValidation} from './project-work-preparation.js';
import type {IssueRevisionContext} from './project-issue-review.js';
import {currentWorkIssue,withSharedIssueFacts,type IssueFactRevision} from './project-issue-facts.js';
import type {FormalCombinationBinding} from './project-work.js';
import {assertFormalDeliveryFile,type FixedDeliveryFile} from './formal-delivery-context.js';
type Row=Record<string,any>;
export type IssueProposalAssociation={proposalId:string;issueId:number;number:number;url:string;authorId:number;createdAt:string;observedBodySha256:string;
  proposalHead:string;proposalBodySha256:string;originalGoalSha256:string;workflowRevision:string;authorSession:string;plannerSession:string};
export type PendingIssueRevision={directory:string;previousBodySha256:string;proposalSha256:string;inputSha256?:string};
export type ProjectIssue={number:number;title:string;body:string;url:string;defaultHead?:string|null;defaultBranch?:string|null;githubIssue?:{id:number;createdAt:string;authorId:number|null}};
type WorkPreparation={verification?:DockerConfig;preparationVersion?:number;nativeProjectScope?:true;issueReviewRequired?:boolean;workflowPrompt?:CodingWorkflowPrompt;
  workflowActive?:true;workflowProblem?:string;directory:string;H:string;repositoryPath:string;inputSha256:string;proposal?:WorkProposal;
  captureSha256?:string;pid?:number;observedAt?:string;registeredDevelopment?:ProjectDevelopment;registeredValidation?:RegisteredWorkValidation};
export type ProjectWorkDraft={id:string;issue:ProjectIssue&{bodySha256:string};conversationId:string;goal:string;workflowRevision?:string;draftGoal?:string;issueReviewRequired?:true;issueReviewGoal?:string;issueReviewSourceWork?:string;issueRevisions?:IssueRevisionContext[];issueFacts?:IssueFactRevision[];createdAt:string;updatedAt:string;revision:number;version:number;requestId:string;stage:string;problem:string|null;stopRequested?:boolean;projectDevelopment?:true;currentCheck?:CurrentCheckRef;checking?:{directory:string;implementationAI?:import('./implementation-ai.js').ImplementationAI};restart?:{predecessor:{version:number;source:string;requestId:string;operation:string;requestSha256:string;planSha256:string;failureSha256:string;resumeNative?:true;failureKind?:'ended_readonly_timeout'|typeof import('./implementation-rejected-edit.js').rejectedEditKind|typeof import('./implementation-readonly-failure.js').endedNativeTimeout;project?:{store:string;adoption:string;delegation:string}};successor:{version:number;requestId:string}};preparation?:WorkPreparation;catalog?:{path:string;sha256:string};source?:string;sourceStore?:string;delivery?:{H:string;requestId?:string;previous:string|null;branch:string;workspace:string;status:'pending'|'received';problem:string|null};prior?:Array<Pick<ProjectWorkDraft,'version'|'requestId'|'source'|'sourceStore'|'catalog'|'preparation'|'delivery'|'issueFacts'>&{issue?:ProjectWorkDraft['issue']}>;events:Array<{at:string;kind:string;detail:string}>};
export const workProjectKey=(scope:ProjectChatScope)=>canonical([scope.account.id,scope.repository.id,scope.repository.nodeId,scope.repository.fullName.toLowerCase()]);
export type ProjectDevelopment={work:string;version:number;issue:number;expiresAt:string;approval?:{adoption:string;delegation:string}};
export type ApiFeePreview={
  account:CodexApiAccount;developmentSha256:string|null;previous:number;
  needsConfirmation:boolean;expiresAt:string;
};
export type ApiFeeReceipt={
  routeSha256:string;adoption:string;delegation:string;expiresAt:string;approvedAt:string;checkSha256:string;
};
/** Only preparation/settings and references live here. Execution, authority,
 * resource and report facts continue to belong to their existing queue. */
export class ProjectWorkStore{
  private constructor(private db:DatabaseSync,private path:string){}
  static async open(root:string,readOnly=false){
    if(readOnly){
      const path=join(root,'preparations.sqlite');
      await regular(path,64*1024*1024);
      return new ProjectWorkStore(new DatabaseSync(path,{readOnly:true}),path);
    }
    await privateDirectory(root,!await exists(root));const path=join(root,'preparations.sqlite');
    try{await writeFile(path,'',{flag:'wx',mode:0o600});}catch(e:any){if(e.code!=='EEXIST')throw e;}
    await regular(path,64*1024*1024);const db=new DatabaseSync(path);
    db.exec(`PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS settings(project TEXT PRIMARY KEY,body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS api_approvals(
        id INTEGER PRIMARY KEY,project TEXT NOT NULL,development TEXT NOT NULL,receipt TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS project_api_approval ON api_approvals(project,development,id);
      CREATE TABLE IF NOT EXISTS development(project TEXT PRIMARY KEY,body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS issue_proposals(project TEXT NOT NULL,id TEXT NOT NULL,goal TEXT NOT NULL,head TEXT NOT NULL,body_sha256 TEXT,PRIMARY KEY(project,id));
      CREATE TABLE IF NOT EXISTS issue_proposal_publications(project TEXT NOT NULL,proposal TEXT NOT NULL,started_at TEXT NOT NULL,issue INTEGER,source TEXT,PRIMARY KEY(project,proposal),UNIQUE(project,issue));
      CREATE TABLE IF NOT EXISTS issue_revision_pending(project TEXT NOT NULL,issue INTEGER NOT NULL,work TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(project,issue));
      CREATE TABLE IF NOT EXISTS drafts(id TEXT PRIMARY KEY,project TEXT NOT NULL,issue INTEGER NOT NULL,revision INTEGER NOT NULL,body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS integration_refs(sha256 TEXT PRIMARY KEY,work TEXT NOT NULL REFERENCES drafts(id),head TEXT NOT NULL,body TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS integration_ref_head ON integration_refs(head,work);
      CREATE INDEX IF NOT EXISTS project_work_drafts ON drafts(project,issue);`);
    const issueColumns=db.prepare('PRAGMA table_info(issue_proposals)').all();
    if(!issueColumns.some(column=>column.name==='head'))db.exec('ALTER TABLE issue_proposals ADD COLUMN head TEXT');
    if(!issueColumns.some(column=>column.name==='body_sha256'))db.exec('ALTER TABLE issue_proposals ADD COLUMN body_sha256 TEXT');
    db.exec('BEGIN IMMEDIATE');
    try{
      const draftColumns=db.prepare('PRAGMA table_info(issue_proposals)').all();
      if(!draftColumns.some(column=>column.name==='workflow_revision'))db.exec('ALTER TABLE issue_proposals ADD COLUMN workflow_revision TEXT');
      if(!draftColumns.some(column=>column.name==='stopped'))db.exec('ALTER TABLE issue_proposals ADD COLUMN stopped INTEGER NOT NULL DEFAULT 0');
      const publications=db.prepare('PRAGMA table_info(issue_proposal_publications)').all();
      if(!publications.some(column=>column.name==='abandoned_at'))db.exec('ALTER TABLE issue_proposal_publications ADD COLUMN abandoned_at TEXT');
      db.exec('CREATE UNIQUE INDEX IF NOT EXISTS project_open_issue_publication ON issue_proposal_publications(project) WHERE issue IS NULL AND abandoned_at IS NULL; DROP INDEX IF EXISTS project_pending_issue_publication; COMMIT');
    }catch(error){db.exec('ROLLBACK');db.close();throw error;}
    db.exec('CREATE INDEX IF NOT EXISTS issue_proposals_body ON issue_proposals(project,body_sha256)');
    return new ProjectWorkStore(db,path);
  }
  static formalDrafts(ref:FixedDeliveryFile,repository:string,issue:number,head:string){
    const {root}=JSON.parse(assertFormalDeliveryFile(ref).toString());
    if(typeof root!=='string'||resolve(root)!==root)throw new Error('formal_delivery_current_work_source_required');
    const path=join(root,'preparations.sqlite'),stat=lstatSync(path);
    if(!stat.isFile()||stat.nlink!==1||stat.size>64*1024*1024||realpathSync(path)!==path)
      throw new Error('formal_delivery_current_work_source_required');
    const db=new DatabaseSync(path,{readOnly:true});
    try{
      db.exec('BEGIN');
      const canReadRefs=!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='integration_refs'").get();
      const development=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='development'").get()
        ?db.prepare('SELECT body FROM development WHERE project=?'):undefined;
      const rows=db.prepare(`SELECT id,project,body FROM drafts WHERE json_extract(project,'$[3]')=?
        AND (issue=? OR json_extract(body,'$.delivery.H')=? OR EXISTS
          (SELECT 1 FROM json_each(json_extract(body,'$.prior')) w WHERE json_extract(w.value,'$.delivery.H')=?)
          ${canReadRefs?'OR id IN (SELECT work FROM integration_refs WHERE head=?)':''})`)
        .all(repository.toLowerCase(),issue,head,head,...(canReadRefs?[head]:[]));
      return rows.map(({id,project,body})=>{
        const [account,repositoryId,nodeId]=JSON.parse(project as string);
        const combinations=canReadRefs?db.prepare('SELECT body,sha256 FROM integration_refs WHERE work=? AND head=?').all(id as string,head)
          .map(row=>{
            if(hash(row.body as string)!==row.sha256)throw new Error('formal_original_project_work_changed');
            return JSON.parse(row.body as string) as FormalCombinationBinding;
          }):[];
        const grant=development?.get(project as string);
        return {root,account,repositoryId,nodeId,draft:JSON.parse(body as string) as ProjectWorkDraft,combinations,
          development:grant?JSON.parse(grant.body as string) as ProjectDevelopment:undefined};
      });
    }finally{db.close();}
  }
  get databasePath(){return this.path;}
  static withReleaseSnapshot<T>(path:string|undefined,effect:(assertFile:()=>void)=>T):T{
    if(!path)return effect(()=>{});
    const identity=()=>{
      const s=lstatSync(path,{bigint:true});
      if(!s.isFile()||s.nlink!==1n||realpathSync(path)!==path)throw new Error('formal_original_project_work_changed');
      return `${s.dev}:${s.ino}`;
    };
    const original=identity(),db=new DatabaseSync(path);
    try{
      db.exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE');
      return effect(()=>{if(identity()!==original)throw new Error('formal_original_project_work_changed');});
    }finally{if(db.isTransaction)db.exec('ROLLBACK');db.close();}
  }
  registerIntegration(scope:ProjectChatScope,binding:FormalCombinationBinding){
    const d=this.get(scope,binding.workId),body=canonical(binding);
    if(!binding.integration||d.version!==binding.version||d.stopRequested||d.delivery?.status!=='received'||
       d.delivery.H!==binding.source.H||d.issue.bodySha256!==binding.issueBodySha256)
      throw new Error('formal_original_project_work_changed');
    // These references locate the original receipts. They do not constitute a validation result.
    this.db.prepare('INSERT OR IGNORE INTO integration_refs VALUES (?,?,?,?)').run(hash(body),d.id,binding.H,body);
  }
  sharedIntegrations(scope:ProjectChatScope,receipt:string,head?:string){
    const rows=this.db.prepare(`SELECT r.body,r.sha256 FROM integration_refs r JOIN drafts d ON d.id=r.work
      WHERE d.project=? AND json_extract(r.body,'$.shared.group.id')=? AND (? IS NULL OR r.head=?) LIMIT 33`)
      .all(workProjectKey(scope),receipt,head??null,head??null);
    if(rows.length>32)throw new Error('project_shared_supplement_history_limit');
    return rows.map(row=>{
      if(hash(row.body as string)!==row.sha256)throw new Error('project_shared_supplement_binding_changed');
      return JSON.parse(row.body as string) as FormalCombinationBinding;
    });
  }
  deliveryCheckpoint(scope:ProjectChatScope,id:string,original?:ProjectWorkDraft){
    const project=workProjectKey(scope),read=(db:DatabaseSync)=>{
      const row=db.prepare('SELECT revision,body FROM drafts WHERE id=? AND project=?').get(id,project);
      if(!row)return undefined;
      const work=JSON.parse(row.body as string) as ProjectWorkDraft;
      return {row,observedIssue:currentWorkIssue(this.withIssueFacts(scope,work,db)).bodySha256};
    };
    const expected=read(this.db);
    if(!expected||original&&canonical(JSON.parse(expected.row.body as string))!==canonical(original))
      throw new Error('formal_original_project_work_changed');
    return ()=>{
      const db=new DatabaseSync(this.path,{readOnly:true});
      try{if(canonical(read(db))!==canonical(expected))throw new Error('formal_original_project_work_changed');}
      finally{db.close();}
    };
  }
  issueProposal(scope:ProjectChatScope,id?:string){
    const project=workProjectKey(scope);
    const row=id?this.db.prepare('SELECT * FROM issue_proposals WHERE project=? AND id=?').get(project,id)
      :this.db.prepare('SELECT * FROM issue_proposals WHERE project=? ORDER BY rowid DESC LIMIT 1').get(project);
    return row as {id:string;goal:string;head:string|null;body_sha256:string|null;workflow_revision:string|null;stopped:number}|undefined;
  }
  stopIssueProposal(scope:ProjectChatScope,id:string){
    const result=this.db.prepare('UPDATE issue_proposals SET stopped=1 WHERE project=? AND id=? AND body_sha256 IS NULL')
      .run(workProjectKey(scope),id);
    if(result.changes!==1)throw new Error('project_issue_draft_original_changed');
  }
  registerIssueProposal(scope:ProjectChatScope,id:string,goal:string,head:string,revision:string|null=null){
    this.db.prepare('INSERT OR IGNORE INTO issue_proposals (project,id,goal,head,workflow_revision) VALUES (?,?,?,?,?)')
      .run(workProjectKey(scope),id,goal,head,revision);
    const stored=this.issueProposal(scope,id);
    if(stored?.goal!==goal)throw new Error('project_issue_draft_request_is_fixed');
    if(stored.stopped||stored.workflow_revision!==revision||!stored.head)throw new Error('project_issue_draft_original_changed');
    return stored.head;
  }
  sealIssueProposal(scope:ProjectChatScope,id:string,bodySha256:string){
    const result=this.db.prepare('UPDATE issue_proposals SET body_sha256=? WHERE project=? AND id=? AND stopped=0 AND (body_sha256 IS NULL OR body_sha256=?)')
      .run(bodySha256,workProjectKey(scope),id,bodySha256);
    if(result.changes!==1)throw new Error('project_issue_draft_original_changed');
  }
  matchingIssueProposals(scope:ProjectChatScope,bodySha256:string){
    return this.db.prepare(`SELECT id FROM issue_proposals d WHERE project=? AND body_sha256=? AND NOT EXISTS
      (SELECT 1 FROM issue_proposal_publications p WHERE p.project=d.project AND p.proposal=d.id AND p.abandoned_at IS NOT NULL) LIMIT 2`)
      .all(workProjectKey(scope),bodySha256).map(row=>row.id as string);
  }
  pendingIssuePublication(scope:ProjectChatScope){
    return this.db.prepare('SELECT proposal,started_at AS startedAt FROM issue_proposal_publications WHERE project=? AND issue IS NULL AND abandoned_at IS NULL')
      .get(workProjectKey(scope)) as {proposal:string;startedAt:string}|undefined;
  }
  beginIssuePublication(scope:ProjectChatScope,proposal:string){
    const project=workProjectKey(scope);
    this.db.prepare('INSERT OR IGNORE INTO issue_proposal_publications (project,proposal,started_at) VALUES (?,?,?)').run(project,proposal,new Date().toISOString());
    if(this.pendingIssuePublication(scope)?.proposal!==proposal)throw new Error('project_issue_publication_already_registered');
  }
  abandonIssuePublication(scope:ProjectChatScope,proposal:string){
    const project=workProjectKey(scope);
    const updated=this.db.prepare('UPDATE issue_proposal_publications SET abandoned_at=? WHERE project=? AND proposal=? AND issue IS NULL AND abandoned_at IS NULL')
      .run(new Date().toISOString(),project,proposal);
    if(updated.changes!==1&&!this.db.prepare('SELECT 1 FROM issue_proposal_publications WHERE project=? AND proposal=? AND issue IS NULL AND abandoned_at IS NOT NULL').get(project,proposal))
      throw new Error('project_issue_proposal_association_changed');
  }
  issuePublicationAbandoned(scope:ProjectChatScope,proposal:string){
    return !!this.db.prepare('SELECT 1 FROM issue_proposal_publications WHERE project=? AND proposal=? AND abandoned_at IS NOT NULL')
      .get(workProjectKey(scope),proposal);
  }
  issueProposalAssociation(scope:ProjectChatScope,issue:number){
    const row=this.db.prepare('SELECT source FROM issue_proposal_publications WHERE project=? AND issue=?').get(workProjectKey(scope),issue);
    return row?JSON.parse(row.source as string) as IssueProposalAssociation:undefined;
  }
  publishedIssueForProposal(scope:ProjectChatScope,proposal:string){
    return this.db.prepare('SELECT issue FROM issue_proposal_publications WHERE project=? AND proposal=?')
      .get(workProjectKey(scope),proposal)?.issue as number|null|undefined;
  }
  associateIssueProposal(scope:ProjectChatScope,source:IssueProposalAssociation,pending:boolean){
    const project=workProjectKey(scope),fields=[canonical(source),source.number,project,source.proposalId] as const;
    this.db.exec('BEGIN IMMEDIATE');
    try{
      const old=this.issueProposalAssociation(scope,source.number);
      if(old&&(old.proposalId!==source.proposalId||old.issueId!==source.issueId||old.url!==source.url))
        throw new Error('project_issue_proposal_association_changed');
      if(!old){
        if(!pending)this.db.prepare('INSERT OR IGNORE INTO issue_proposal_publications (project,proposal,started_at,issue,source) VALUES (?,?,?,?,?)')
          .run(project,source.proposalId,source.createdAt,source.number,canonical(source));
        if(pending)this.db.prepare('UPDATE issue_proposal_publications SET source=?,issue=? WHERE project=? AND proposal=? AND issue IS NULL AND abandoned_at IS NULL').run(...fields);
        else this.db.prepare('UPDATE issue_proposal_publications SET source=?,issue=? WHERE project=? AND proposal=? AND issue IS NULL AND abandoned_at IS NOT NULL').run(...fields);
        if(this.issueProposalAssociation(scope,source.number)?.proposalId!==source.proposalId)
          throw new Error('project_issue_proposal_association_changed');
      }
      this.db.exec('COMMIT');
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  pendingIssueRevision(scope:ProjectChatScope,issue:number){
    const row=this.db.prepare('SELECT work,body FROM issue_revision_pending WHERE project=? AND issue=?').get(workProjectKey(scope),issue);
    return row?{work:row.work as string,value:JSON.parse(row.body as string) as PendingIssueRevision}:undefined;
  }
  reserveIssueRevision(scope:ProjectChatScope,draft:ProjectWorkDraft,value:PendingIssueRevision){
    this.db.prepare('INSERT OR IGNORE INTO issue_revision_pending VALUES (?,?,?,?)').run(workProjectKey(scope),draft.issue.number,draft.id,canonical(value));
    const pending=this.pendingIssueRevision(scope,draft.issue.number);
    if(pending?.work!==draft.id)throw new Error('project_issue_revision_publication_pending');
    if(canonical(pending.value)!==canonical(value)){
      const {inputSha256,...earlier}=value;
      if(!inputSha256||pending.value.inputSha256!==undefined||canonical(pending.value)!==canonical(earlier))
        throw new Error('project_issue_revision_publication_pending');
    }
    return pending.value;
  }
  private withIssueRevision<T>(scope:ProjectChatScope,draft:ProjectWorkDraft,value:PendingIssueRevision,
    effect:(current:ProjectWorkDraft)=>T){
    this.db.exec('BEGIN IMMEDIATE');
    try{
      const pending=this.pendingIssueRevision(scope,draft.issue.number);
      const current=this.get(scope,draft.id);
      if(canonical(pending)!==canonical({work:draft.id,value}))
        throw new Error('project_issue_revision_original_changed');
      const result=effect(current);
      this.db.exec('COMMIT');
      return result;
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  // The effect starts PATCH synchronously after marking possible dispatch.
  // The provider response is awaited outside this transaction.
  dispatchIssueRevision(scope:ProjectChatScope,draft:ProjectWorkDraft,value:PendingIssueRevision,effect:()=>void){
    return this.withIssueRevision(scope,draft,value,current=>{
      if(current.stopRequested||current.version!==draft.version||current.issue.bodySha256!==value.previousBodySha256)
        throw new Error('project_issue_review_binding_changed');
      return effect();
    });
  }
  finishIssueRevision(scope:ProjectChatScope,draft:ProjectWorkDraft,value:PendingIssueRevision){
    return this.withIssueRevision(scope,draft,value,()=>{
      const saved=this.save(scope,draft,draft.revision);
      this.db.prepare('DELETE FROM issue_revision_pending WHERE project=? AND issue=?').run(workProjectKey(scope),draft.issue.number);
      return saved;
    });
  }
  closeUnsentIssueRevision(scope:ProjectChatScope,draft:ProjectWorkDraft,value:PendingIssueRevision,proof:()=>unknown){
    return this.withIssueRevision(scope,draft,value,current=>{
      if(!current.stopRequested||current.version!==draft.version||current.issue.bodySha256!==value.previousBodySha256)
        throw new Error('project_issue_review_binding_changed');
      const now=new Date().toISOString(),evidence=proof();
      const saved=this.save(scope,{...current,problem:'project_work_stopped',events:[...current.events,{
        at:now,kind:'issue_revision_closed_unsent',detail:canonical({reservation:value,evidence})
      }]},current.revision);
      this.db.prepare('DELETE FROM issue_revision_pending WHERE project=? AND issue=?').run(workProjectKey(scope),draft.issue.number);
      return saved;
    });
  }
  issueReviewOwner(scope:ProjectChatScope,issue:number){
    const row=this.db.prepare(`SELECT id FROM drafts WHERE project=? AND issue=? AND
      json_extract(body,'$.issueReviewSourceWork') IS NULL AND
      (json_extract(body,'$.issueReviewRequired')=1 OR EXISTS
        (SELECT 1 FROM issue_proposal_publications p WHERE p.project=drafts.project AND p.issue=drafts.issue))
      ORDER BY rowid LIMIT 1`)
      .get(workProjectKey(scope),issue);
    return row?.id as string|undefined;
  }
  issueRevision(scope:ProjectChatScope,issue:number,bodySha256:string){
    const row=this.db.prepare("SELECT revision.value AS revision FROM drafts, json_each(drafts.body,'$.issueRevisions') revision WHERE project=? AND issue=? AND json_extract(revision.value,'$.proposalSha256')=? LIMIT 1")
      .get(workProjectKey(scope),issue,bodySha256);
    return row?JSON.parse(row.revision as string) as IssueRevisionContext:undefined;
  }
  withIssueFacts<T extends Pick<ProjectWorkDraft,'issue'|'issueFacts'>>(scope:ProjectChatScope,work:T,db=this.db):T{
    if(!work.issue.githubIssue)return work;
    const rows=db.prepare('SELECT body FROM drafts WHERE project=? AND issue=?').all(workProjectKey(scope),work.issue.number);
    return withSharedIssueFacts(work,rows.map(row=>JSON.parse(row.body as string) as ProjectWorkDraft));
  }
  acceptIssueFact(scope:ProjectChatScope,work:ProjectWorkDraft,revision:IssueFactRevision){
    this.db.exec('BEGIN IMMEDIATE');
    try{
      const current=this.get(scope,work.id);
      if(current.stopRequested)throw new Error('project_work_stopped');
      if(current.revision!==work.revision||this.pendingIssueRevision(scope,work.issue.number))
        throw new Error('project_issue_facts_source_changed');
      const shared=this.withIssueFacts(scope,current);
      if(currentWorkIssue(shared).bodySha256!==revision.beforeSha256)
        throw new Error('project_issue_facts_source_changed');
      const saved={...current,issueFacts:[...shared.issueFacts??[],revision],events:[...current.events,
        {at:revision.recordedAt,kind:'issue_facts_observed',detail:revision.bodySha256}]};
      if(saved.events.length>256)throw new Error('project_work_history_limit');
      currentWorkIssue(saved);
      const result=this.save(scope,saved,current.revision);
      this.db.exec('COMMIT');
      return result;
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  settings(scope:ProjectChatScope):{repositoryPath:string;verified?:boolean;problem?:string|null}|null{const r=this.db.prepare('SELECT body FROM settings WHERE project=?').get(workProjectKey(scope)) as Row|undefined;return r?JSON.parse(r.body):null;}
  setSettings(scope:ProjectChatScope,value:{repositoryPath:string;verified?:boolean;problem?:string|null}){this.db.prepare('INSERT INTO settings VALUES(?,?) ON CONFLICT(project) DO UPDATE SET body=excluded.body').run(workProjectKey(scope),canonical(value));}
  development(scope:ProjectChatScope):ProjectDevelopment|null{
    const row=this.db.prepare('SELECT body FROM development WHERE project=?').get(workProjectKey(scope)) as Row|undefined;
    return row?JSON.parse(row.body):null;
  }
  // Keep fee decisions out of the original development grant. Existing
  // adoption, delegation and test records must remain byte-for-byte intact.
  private latestApiApproval(scope:ProjectChatScope,development:string){
    const row=this.db.prepare('SELECT id,receipt FROM api_approvals WHERE project=? AND development=? ORDER BY id DESC LIMIT 1')
      .get(workProjectKey(scope),development);
    return row?{id:Number(row.id),receipt:JSON.parse(String(row.receipt)) as ApiFeeReceipt}:null;
  }
  apiFeePreview(scope:ProjectChatScope,grant:ProjectDevelopment|null,account:CodexApiAccount,expiresAt:string):ApiFeePreview{
    if(!account.accountSha256)throw new Error('project_work_billing_route_unverified');
    const developmentSha256=grant?.approval?hash(canonical(grant)):null;
    const previous=developmentSha256?this.latestApiApproval(scope,developmentSha256):null;
    return {account,developmentSha256,previous:previous?.id??0,expiresAt:grant?.expiresAt??expiresAt,
      needsConfirmation:!previous||previous.receipt.routeSha256!==hash(canonical(account))};
  }
  authorizeApi(scope:ProjectChatScope,grant:ProjectDevelopment,preview:ApiFeePreview,checkSha256:string,confirmed:boolean):ApiFeeReceipt{
    this.db.exec('BEGIN IMMEDIATE');
    try{
      const development=hash(canonical(grant));
      if(!grant.approval||canonical(this.development(scope))!==canonical(grant)||Date.parse(grant.expiresAt)<=Date.now()||
         grant.expiresAt!==preview.expiresAt||preview.developmentSha256!==null&&development!==preview.developmentSha256)
        throw new Error('project_development_approval_changed');
      const last=this.latestApiApproval(scope,development),routeSha256=hash(canonical(preview.account));
      if((last?.id??0)!==preview.previous)throw new Error('project_work_api_confirmation_changed');
      if(last?.receipt.routeSha256===routeSha256){
        this.db.exec('COMMIT');return last.receipt;
      }
      if(!confirmed||!preview.needsConfirmation)throw new Error('project_work_api_confirmation_required');
      const receipt={routeSha256,adoption:grant.approval.adoption,delegation:grant.approval.delegation,
        expiresAt:grant.expiresAt,approvedAt:new Date().toISOString(),checkSha256};
      this.db.prepare('INSERT INTO api_approvals(project,development,receipt) VALUES(?,?,?)')
        .run(workProjectKey(scope),development,canonical(receipt));
      this.db.exec('COMMIT');return receipt;
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  reserveDevelopment(scope:ProjectChatScope,value:ProjectDevelopment){
    this.db.exec('BEGIN IMMEDIATE');
    try{
      const old=this.development(scope);
      if(old&&!old.approval&&Date.parse(old.expiresAt)>Date.now()){
        if(old.work!==value.work||old.version!==value.version)throw new Error('project_development_owner_pending');
        this.db.exec('COMMIT');return old;
      }
      if(old?.approval&&Date.parse(old.expiresAt)>Date.now()){this.db.exec('COMMIT');return old;}
      this.db.prepare('INSERT INTO development VALUES(?,?) ON CONFLICT(project) DO UPDATE SET body=excluded.body').run(workProjectKey(scope),canonical(value));
      this.db.exec('COMMIT');return value;
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  confirmDevelopment(scope:ProjectChatScope,original:ProjectDevelopment,approval:NonNullable<ProjectDevelopment['approval']>){
    const next={...original,approval};
    const changed=this.db.prepare('UPDATE development SET body=? WHERE project=? AND body=?').run(canonical(next),workProjectKey(scope),canonical(original));
    if(changed.changes!==1&&canonical(this.development(scope))!==canonical(next))throw new Error('project_development_approval_changed');
    return next;
  }
  list(scope:ProjectChatScope){return (this.db.prepare('SELECT body FROM drafts WHERE project=? ORDER BY rowid DESC LIMIT 128').all(workProjectKey(scope)) as Row[]).map(r=>JSON.parse(r.body) as ProjectWorkDraft);}
  get(scope:ProjectChatScope,id:string){const r=this.db.prepare('SELECT project,body FROM drafts WHERE id=?').get(id) as Row|undefined;if(!r||r.project!==workProjectKey(scope))throw new Error('project_work_outside_project');return JSON.parse(r.body) as ProjectWorkDraft;}
  withIntegrationStart(effect:()=>void){
    this.db.exec('BEGIN IMMEDIATE');
    try{effect();this.db.exec('COMMIT');}
    catch(error){if(this.db.isTransaction)this.db.exec('ROLLBACK');throw error;}
  }
  cleanupScope(account:number,repository:number,id:string):ProjectChatScope{
    const r=this.db.prepare('SELECT project FROM drafts WHERE id=?').get(id) as Row|undefined;
    const identity=r?JSON.parse(r.project):null;if(!identity||identity[0]!==account||identity[1]!==repository)throw new Error('project_work_outside_project');
    return {account:{id:account,login:''},repository:{id:repository,nodeId:identity[2],fullName:identity[3]}} as ProjectChatScope;
  }
  create(scope:ProjectChatScope,draft:ProjectWorkDraft,reuseCurrent=false){
    this.db.exec('BEGIN IMMEDIATE');try{
      const old=this.db.prepare('SELECT project,body FROM drafts WHERE id=?').get(draft.id) as Row|undefined;
      if(old){const value=this.get(scope,draft.id);if(value.issue.number!==draft.issue.number||value.conversationId!==draft.conversationId)throw new Error('project_work_id_is_fixed');this.db.exec('COMMIT');return value;}
      if(reuseCurrent){const previous=this.list(scope).find(d=>d.issue.number===draft.issue.number);if(previous){this.db.exec('COMMIT');return previous;}}
      if(this.list(scope).length>=128)throw new Error('project_work_history_limit');
      this.db.prepare('INSERT INTO drafts VALUES(?,?,?,?,?)').run(draft.id,workProjectKey(scope),draft.issue.number,draft.revision,canonical(draft));this.db.exec('COMMIT');return draft;
    }catch(e){this.db.exec('ROLLBACK');throw e;}
  }
  save(scope:ProjectChatScope,draft:ProjectWorkDraft,expectedRevision:number){
    const next={...draft,revision:expectedRevision+1,updatedAt:new Date().toISOString()};
    const changed=this.db.prepare('UPDATE drafts SET revision=?,body=? WHERE id=? AND project=? AND revision=?').run(next.revision,canonical(next),draft.id,workProjectKey(scope),expectedRevision);
    if(changed.changes!==1)throw new Error('project_work_revision_changed');return next;
  }
  close(){this.db.close();}
}
