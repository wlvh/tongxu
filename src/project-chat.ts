import type {FormalProjectWork,FormalRepairInboxItem} from './formal-repair-inbox.js';
import {DatabaseSync} from 'node:sqlite';
import {lstatSync,realpathSync,renameSync} from 'node:fs';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {canonical} from './comparison.js';
import {hash,privateDirectory} from './snapshot.js';
import {regular,exists} from './repair-workspace.js';
import {save} from './live-process.js';
import {BoundedCodexSession,readRepairSession,projectSecretarySchema,isSecretaryOutputSchema} from './repair-native.js';
import {assembleRolePrompt} from './role-prompts.js';
import {chatId,legacySupplementMemberId,validateProjectChatConfig,projectChatInstructionsFor,projectChatToolsFor,projectChatToolLimit,projectWorkTarget,type ProjectWorkTarget,type ProjectWorkOrigin,type ProjectChatConfig} from './project-chat-contract.js';
import {exactKeys,isAuthorityDigest} from './authority-contract.js';
import type {GitHubProjects} from './github-projects.js';
import type {Candidate} from './live-codex.js';
import {currentAIChoice,currentAIPreferences,withAIPreferences,type AIPreferenceSnapshot,type AIRuntimeChoice} from './ai-settings.js';
import {modelChoice,checkCodexSelected,capturedCodexModels,codexTurnChoice} from './ai-execution.js';

export type ProjectChatScope=ReturnType<GitHubProjects['selection']>;
type Row=Record<string,any>;
type Reader=(scope:ProjectChatScope,tool:string,args:Row)=>Promise<unknown>;
const now=()=>new Date().toISOString();
const reason=(e:unknown)=>e instanceof Error&&/^[a-z0-9_:,-]+$/.test(e.message)?e.message:'project_chat_execution_incomplete';
const alive=(pid:number)=>{try{process.kill(pid,0);return true;}catch(e:any){return e.code!=='ESRCH';}};
const activePhase=(phase:string)=>['registered','running','unknown'].includes(phase);
export type SupplementTarget={source:string;requestId:string;task:string;operation:string};
export type SupplementGroup={id:string;anchor:string|null;text:string;members:Array<{id:string;target:SupplementTarget}>};
export type RepairInboxItem={requestId:string;originalRequestId:string;text:string;receivedAt:string};
export type PublishedRepairStep={
  operation:string;round:number;previousH:string;H:string;publicationSha256:string;fixSha256:string;
};
export type PublishedRepairPredecessor={
  previousH:string;workspace:string;reviewOperation:string;reviewMaterialSha256:string;requirementsSha256:string;
  publicationSha256:string;fixSha256:string;testPlans:Array<{path:string;sha256:string}>;protectedPaths:string[];image:string;
  contract:string;revisions:Array<{requirement:string;acceptance:string[];shared?:{receiptId:string;sha256:string;requirement:string}}>;ancestors?:PublishedRepairStep[];
  ordinaryReplacements?:import('./project-work-contract.js').ValidationReplacement[];
};
export type EndedRepairSupplement={operation:string;round:number;H:string;sessionId:string;report:Row;adoptedRequirementSha256?:string;published?:PublishedRepairPredecessor};
export function repairPredecessorMatches(repair:EndedRepairSupplement,H:unknown){
  const {published}=repair;
  return (published?.previousH??repair.H)===H||published?.ancestors?.some(step=>step.previousH===H)===true;
}
export type SupplementTargets={supplementTargets:Array<SupplementTarget&{title:string}>;
  supplementTargetProblems?:Array<{source:string;title:string;reason:string}>};
type SupplementMemberBinding={id:string;compiled:string|null;repairInboxes:Array<{operation:string;round:number}>};
type ContinuedSupplementMember={member:string;target:SupplementTarget;proofSha256:string;check:()=>void};
type SupplementCoordination={anchor:string|null;continuedFrom?:string;continuedBy?:string;proofSha256?:string};
export type SupplementConsumer={targets(scope:ProjectChatScope):Promise<SupplementTargets>;
  registered(scope:ProjectChatScope,target:SupplementTarget):Promise<boolean>;
  read(scope:ProjectChatScope,target:SupplementTarget,compiled:string|null,text:string,receivedId?:string):Promise<Row>;work(scope:ProjectChatScope,target:SupplementTarget,id:string,text:string,beforeRegistration:()=>void,endedRepair?:EndedRepairSupplement,prepareOnly?:boolean,explicit?:boolean):Promise<string|import('./issue-implementation-controls.js').SupplementRenewal>;review?(scope:ProjectChatScope,target:SupplementTarget,id:string,text:string,stillCurrent:()=>void,revise?:string):Promise<Row>;cancel(scope:ProjectChatScope,target:SupplementTarget,id:string,text:string):Promise<void>;
  group?:{
    state(scope:ProjectChatScope,group:SupplementGroup,results:Row[]):Promise<Row>;
    continuedMembers?(scope:ProjectChatScope,group:SupplementGroup):Promise<ContinuedSupplementMember[]>;
    review(scope:ProjectChatScope,group:SupplementGroup,anchor:SupplementGroup['members'][number],claim:()=>SupplementGroup,check:()=>void,
      readBindings:()=>SupplementMemberBinding[],revise?:string):Promise<Row>;
    verify(scope:ProjectChatScope,group:SupplementGroup,results:Row[],check:()=>void,reprepare?:string):Promise<Row>;
  };
};
const supplementTarget=(value:unknown):value is SupplementTarget=>exactKeys(value,['source','requestId','task','operation'])&&
  Object.values(value as SupplementTarget).every(v=>typeof v==='string'&&v.length>0&&v.length<=128&&!v.includes('\0'));
export type ProjectWorkLink={requestId:string;linked:boolean};
export type ProjectWorkRequest={origin:ProjectWorkOrigin;original:ProjectWorkLink|null};
export type ProjectWorkConsumer={options(scope:ProjectChatScope):Promise<Array<ProjectWorkTarget&{title:string}>>;coordinate(scope:ProjectChatScope,target:ProjectWorkTarget,request:ProjectWorkRequest,checkpoint:(link?:ProjectWorkLink)=>void):Promise<ProjectWorkLink>;read(scope:ProjectChatScope,target:ProjectWorkTarget,request:ProjectWorkRequest):Promise<Row|null>;cancel(scope:ProjectChatScope,target:ProjectWorkTarget,request:ProjectWorkRequest):Promise<Row>;stop(scope:ProjectChatScope,target:ProjectWorkTarget,request:ProjectWorkRequest):Promise<Row>};
type Active={promise:Promise<void>;session?:BoundedCodexSession;closePromise?:Promise<void>;stop:boolean;timedOut?:boolean};
type ProjectChatIdentity={account:{id:number};repository:{id:number;nodeId:string}};

function savedSupplementGroup(db:DatabaseSync,scope:ProjectChatIdentity,id:string,member=false){
  const row=(member?db.prepare('SELECT g.* FROM task_supplement_members m JOIN task_supplement_groups g ON g.id=m.group_id WHERE m.member=?')
    :db.prepare('SELECT * FROM task_supplement_groups WHERE id=?')).get(id) as Row|undefined;
  if(!row?.coordination)return null;
  if(!db.prepare('SELECT 1 FROM conversations WHERE id=? AND account=? AND repository=? AND node_id=?')
    .get(row.conversation,scope.account.id,scope.repository.id,scope.repository.nodeId))throw new Error('project_chat_outside_project');
  const coordination=JSON.parse(row.coordination) as SupplementCoordination,{anchor,continuedFrom,continuedBy,proofSha256}=coordination;
  const receipts=db.prepare(`SELECT s.id,s.target,s.compiled,s.cancelled FROM task_supplement_members m
    JOIN task_supplements s ON s.id=m.member WHERE m.group_id=? AND s.conversation=? ORDER BY s.rowid`).all(row.id,row.conversation) as Row[];
  const members=receipts.map(item=>({id:item.id as string,target:JSON.parse(item.target) as SupplementTarget}));
  if(row.coordination!==canonical({anchor,...(continuedFrom?{continuedFrom,proofSha256}:{}),...(continuedBy?{continuedBy}:{})})||
     continuedFrom&&(!chatId(continuedFrom)||continuedFrom===row.id||!isAuthorityDigest(proofSha256))||
     continuedBy&&(!chatId(continuedBy)||continuedBy===row.id)||anchor!==null&&!members.some(item=>item.id===anchor)||
     members.length<2||canonical(members.map(item=>canonical(item.target)).sort())!==row.targets)
    throw new Error('project_shared_supplement_binding_changed');
  return {group:{id:row.id,anchor,text:row.text,members} as SupplementGroup,receipts,coordination};
}

/** One durable conversation history. Existing task queues and native capture
 * contracts remain authoritative; opening or replaying a chat never sends. */
export class ProjectChat{
  private active=new Map<string,Active>();private accepting=true;private owner=randomUUID();
  private supplementAdmissions=new Map<string,Promise<{newModelInputs:null|0;originalRequestsRetained:boolean;renewal?:import('./issue-implementation-controls.js').SupplementRenewal}>>();
  // Only admissions made in this process can start automatically. The row,
  // not this map, is authoritative for whether anything has been sent.
  private waiting=new Map<string,{scope:ProjectChatScope;preferences:AIPreferenceSnapshot|null;checking?:boolean}>();
  private constructor(private config:ProjectChatConfig,private db:DatabaseSync,private read:Reader,private verify:(scope:ProjectChatScope)=>Promise<void>,private supplements?:SupplementConsumer,private work?:ProjectWorkConsumer){}
  static async open(config:ProjectChatConfig,read:Reader,verify:(scope:ProjectChatScope)=>Promise<void>,supplements?:SupplementConsumer,work?:ProjectWorkConsumer){
    validateProjectChatConfig(config);if(!await exists(config.root))await privateDirectory(config.root,true);else await privateDirectory(config.root,false);
    const path=join(config.root,'conversations.sqlite');try{await writeFile(path,'',{flag:'wx',mode:0o600});}catch(e:any){if(e.code!=='EEXIST')throw e;}
    const st=lstatSync(path);
    if(!st.isFile()||st.nlink!==1||realpathSync(path)!==path)throw new Error('invalid_repair_file');
    const db=new DatabaseSync(path);db.exec(`PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS conversations(id TEXT PRIMARY KEY,account INTEGER NOT NULL,repository INTEGER NOT NULL,node_id TEXT NOT NULL,name TEXT NOT NULL,title TEXT NOT NULL,created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY,conversation TEXT NOT NULL REFERENCES conversations(id),parent TEXT,question TEXT NOT NULL,phase TEXT NOT NULL,created_at TEXT NOT NULL,finished_at TEXT,pid INTEGER,owner TEXT,problem TEXT,report TEXT,receipt TEXT);
      CREATE TABLE IF NOT EXISTS unstarted_attempt_moves(id TEXT PRIMARY KEY REFERENCES messages(id),body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS task_supplements(id TEXT PRIMARY KEY,conversation TEXT NOT NULL REFERENCES conversations(id),target TEXT NOT NULL,text TEXT NOT NULL,created_at TEXT NOT NULL,cancelled INTEGER NOT NULL DEFAULT 0,compiled TEXT);
      CREATE TABLE IF NOT EXISTS task_supplement_groups(id TEXT PRIMARY KEY,conversation TEXT NOT NULL REFERENCES conversations(id),text TEXT NOT NULL,created_at TEXT NOT NULL,targets TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS task_supplement_members(member TEXT PRIMARY KEY REFERENCES task_supplements(id),group_id TEXT NOT NULL REFERENCES task_supplement_groups(id));
      CREATE TABLE IF NOT EXISTS task_supplement_repair_inboxes(operation TEXT NOT NULL,round INTEGER NOT NULL,target TEXT NOT NULL,requests TEXT NOT NULL,PRIMARY KEY(operation,round));
      CREATE TABLE IF NOT EXISTS task_work_requests(id TEXT PRIMARY KEY REFERENCES messages(id),target TEXT NOT NULL,original_request TEXT,linked INTEGER NOT NULL DEFAULT 0,coordinated INTEGER NOT NULL DEFAULT 0,cancel_requested INTEGER NOT NULL DEFAULT 0,problem TEXT);
      CREATE INDEX IF NOT EXISTS messages_conversation ON messages(conversation,created_at,id);`);
    db.exec('BEGIN IMMEDIATE');
    try{
      if(!(db.prepare('PRAGMA table_info(task_supplement_groups)').all() as Row[]).some(column=>column.name==='coordination'))
        db.exec('ALTER TABLE task_supplement_groups ADD COLUMN coordination TEXT');
      if(!(db.prepare('PRAGMA table_info(task_supplement_repair_inboxes)').all() as Row[]).some(column=>column.name==='selection'))
        db.exec('ALTER TABLE task_supplement_repair_inboxes ADD COLUMN selection TEXT');
      db.exec('COMMIT');
    }catch(error){db.exec('ROLLBACK');db.close();throw error;}
    return new ProjectChat(structuredClone(config),db,read,verify,supplements,work);
  }
  private transaction<T>(fn:()=>T){this.db.exec('BEGIN IMMEDIATE');try{const value=fn();this.db.exec('COMMIT');return value;}catch(e){this.db.exec('ROLLBACK');throw e;}}
  private conversationRow(scope:ProjectChatScope,id:string){
    if(!chatId(id))throw new Error('project_chat_id_invalid');const c=this.db.prepare('SELECT * FROM conversations WHERE id=?').get(id) as Row|undefined;
    if(!c||c.account!==scope.account.id||c.repository!==scope.repository.id||c.node_id!==scope.repository.nodeId)throw new Error('project_chat_outside_project');return c;
  }
  private rows(id:string){return this.db.prepare('SELECT * FROM messages WHERE conversation=? ORDER BY rowid').all(id) as Row[];}
  private preceding(conversation:string,id:string){
    return this.db.prepare('SELECT * FROM messages WHERE conversation=? AND rowid < (SELECT rowid FROM messages WHERE id=?) ORDER BY rowid').all(conversation,id) as Row[];
  }
  private projectMessages(scope:ProjectChatIdentity,phase:'active'|'queued'){
    const phases=phase==='active'?"('registered','running','unknown')":"('queued')";
    return this.db.prepare(`SELECT messages.* FROM messages JOIN conversations ON conversations.id=messages.conversation
      WHERE conversations.account=? AND conversations.repository=? AND conversations.node_id=?
      AND messages.phase IN ${phases} ORDER BY messages.rowid`).all(scope.account.id,scope.repository.id,scope.repository.nodeId) as Row[];
  }
  private modelHistory(rows:Row[]){
    const history=rows.filter(r=>r.problem!=='project_chat_queued_cancelled')
      .map(r=>({requestId:r.id,question:r.question,status:r.phase,answer:r.report}));
    if(history.length>=64||Buffer.byteLength(canonical(history))>192*1024)throw new Error('project_chat_context_limit');
    return history;
  }
  private async verifyHistory(history:Row[]){
    for(const row of history)if(row.phase==='completed'){
      const original=await this.verified(row.id);
      if(original.report!==row.report)throw new Error('project_chat_saved_answer_changed');
    }
  }
  /** A preparation page may create the same conversation without inventing
   * a secretary question, answer or model execution. */
  ensureWorkConversation(scope:ProjectChatScope,id:string,title:string){
    if(!chatId(id))throw new Error('project_chat_id_invalid');
    return this.transaction(()=>this.ensureConversation(scope,id,title));
  }
  private ensureConversation(scope:ProjectChatScope,id:string,title:string){
    if(this.db.prepare('SELECT id FROM conversations WHERE id=?').get(id)){
      this.conversationRow(scope,id);return {id,duplicate:true};
    }
    const count=this.db.prepare('SELECT COUNT(*) n FROM conversations WHERE account=? AND repository=?').get(scope.account.id,scope.repository.id) as Row;
    if(count.n>=128)throw new Error('project_chat_history_limit');
    this.db.prepare('INSERT INTO conversations VALUES(?,?,?,?,?,?,?)').run(id,scope.account.id,scope.repository.id,scope.repository.nodeId,scope.repository.fullName,title.slice(0,80),now());
    return {id,newModelInputs:0};
  }
  private directory(id:string){if(!chatId(id))throw new Error('project_chat_id_invalid');return join(this.config.root,id);}
  private requeue(id:string,owner:string,problem:string){
    return this.transaction(()=>{
      const value=this.db.prepare("UPDATE messages SET phase='queued',pid=NULL,owner=NULL,problem=? WHERE id=? AND owner=? AND phase IN ('registered','running','unknown')").run(problem,id,owner);
      if(value.changes===1)this.db.prepare('DELETE FROM unstarted_attempt_moves WHERE id=?').run(id);
      return value.changes===1;
    });
  }
  private async unstartedAttempt(directory:string,ended:boolean){
    const files=['request.json','outcome.json'];
    if(ended)files.push('native/process.json','native/exit.json','native/stdin.ndjson');
    const originals=Object.fromEntries(await Promise.all(files.map(async name=>[name,await regular(join(directory,name),16*1024*1024)] as const)));
    if(await exists(join(directory,'native','turn-1-intent.json'))||!ended&&await exists(join(directory,'native')))throw new Error('project_chat_original_process_unknown');
    if(ended){
      const wire=originals['native/stdin.ndjson']!.toString();
      if(!wire.endsWith('\n')||wire.trim().split('\n').some(line=>JSON.parse(line).method==='turn/start'))throw new Error('project_chat_original_process_unknown');
    }
    return Object.fromEntries(Object.entries(originals).map(([name,bytes])=>[name,hash(bytes)]));
  }
  private async resumeUnstartedMove(row:Row,raw:string){
    const intent=JSON.parse(raw),{archive,owner,problem,ended,files}=intent;
    if(!exactKeys(intent,['archive','owner','problem','ended','files'])||!chatId(archive)||owner!==row.owner||typeof ended!=='boolean'||
       !['github_connection_unavailable','github_service_unavailable'].includes(problem))throw new Error('project_chat_original_process_unknown');
    const original=this.directory(row.id),destination=original+'.unstarted-'+archive,source=await exists(original),moved=await exists(destination);
    if(source===moved||canonical(await this.unstartedAttempt(source?original:destination,ended))!==canonical(files))throw new Error('project_chat_original_process_unknown');
    if(source)renameSync(original,destination);
    this.requeue(row.id,owner,problem);
  }
  private async recover(row:Row){
    if(!activePhase(row.phase)||this.active.has(row.id)||row.owner!==this.owner&&row.pid&&alive(row.pid))return;
    const transfer=this.db.prepare('SELECT body FROM unstarted_attempt_moves WHERE id=?').get(row.id) as {body:string}|undefined;
    if(transfer){
      try{await this.resumeUnstartedMove(row,transfer.body);}
      catch{this.db.prepare("UPDATE messages SET phase='unknown',problem='project_chat_process_unknown' WHERE id=? AND owner=? AND phase IN ('registered','running','unknown')").run(row.id,row.owner);}
      return;
    }
    try{await this.complete(row.id);return;}catch{}
    const native=join(this.directory(row.id),'native');let ended=false,unstarted=false;
    try{
      // The durable running transition precedes every native launch. Only a
      // still-registered row with no native stage proves launch never began.
      if(row.phase==='registered'&&!await exists(native)){ended=true;unstarted=true;}
      else{const process=JSON.parse((await regular(join(native,'process.json'),4096)).toString());
        if(!exactKeys(process,['pid','status'])||!Number.isSafeInteger(process.pid)||process.pid<=0||process.status!=='spawn_attempted')throw new Error('project_chat_process_unknown');
        ended=!alive(process.pid);
      }
    }catch{} // Missing, malformed or inaccessible identity remains unknown.
    if(!ended){this.db.prepare("UPDATE messages SET phase='unknown',problem='project_chat_process_unknown' WHERE id=? AND phase IN ('registered','running','unknown')").run(row.id);return;}
    this.db.prepare("UPDATE messages SET phase='interrupted',finished_at=?,problem=? WHERE id=? AND phase IN ('registered','running','unknown')").run(now(),unstarted?'project_chat_controller_ended_before_launch':'project_chat_original_incomplete',row.id);
  }
  async list(scope:ProjectChatScope){
    const conversations=this.db.prepare('SELECT * FROM conversations WHERE account=? AND repository=? AND node_id=? ORDER BY created_at DESC,id DESC LIMIT 128').all(scope.account.id,scope.repository.id,scope.repository.nodeId) as Row[];
    for(const c of conversations)for(const row of this.rows(c.id))await this.recover(row);
    const busy=conversations.flatMap(c=>this.rows(c.id).filter(r=>activePhase(r.phase)).map(r=>({conversationId:c.id,requestId:r.id,status:r.phase})));
    const oldest=this.projectMessages(scope,'queued')[0];
    const nextQuestion=oldest?{conversationId:oldest.conversation,requestId:oldest.id,checking:this.waiting.get(oldest.id)?.checking===true}:null;
    const targets=this.supplements?await this.supplements.targets(scope):{supplementTargets:[]};
    return {available:true,executionKind:this.config.executionKind,project:scope.repository,...targets,work:await this.workOptions(scope),busy,nextQuestion,conversations:conversations.map(c=>({id:c.id,title:c.title,createdAt:c.created_at})),newModelInputs:0};
  }
  async conversation(scope:ProjectChatScope,id:string){
    const c=this.conversationRow(scope,id);for(const row of this.rows(id))await this.recover(row);
    const messages=[];for(const r of this.rows(id)){let answer=r.report,receipt=r.receipt?JSON.parse(r.receipt):null,status=r.phase,problem=r.problem;if(status==='completed')try{const checked=await this.verified(r.id);if(checked.report!==answer||canonical(checked.receipt)!==canonical(receipt))throw new Error('project_chat_saved_answer_changed');}catch(e){answer=null;receipt=null;status='unavailable';problem=reason(e);}messages.push({id:r.id,parent:r.parent,question:r.question,status,createdAt:r.created_at,finishedAt:r.finished_at,problem,answer,receipt,active:activePhase(r.phase)&&!!(this.active.has(r.id)||r.phase!=='unknown'&&r.pid&&alive(r.pid)),owned:this.active.has(r.id),canAssociateSupplement:!!this.supplements&&!this.workRow(r.id)&&!this.supplementUsesId(r.id)});}
    const supplements=await this.supplementState(scope,id);
    const sharedSupplements:Row[]=this.supplements?.group?await Promise.all((this.db.prepare('SELECT id FROM task_supplement_groups WHERE conversation=? AND coordination IS NOT NULL').all(id) as Row[])
      .map(async row=>{
        let identity:Row={id:row.id};
        try{
          const saved=savedSupplementGroup(this.db,scope,row.id)!,{group,coordination}=saved;
          // A failed status lookup does not invalidate the saved receipt.
          identity={id:group.id,anchor:group.anchor,members:group.members,
            ...(coordination.continuedFrom?{continuedFrom:coordination.continuedFrom}:{})};
          const members=supplements.filter(receipt=>receipt.originalRequestId===group.id);
          return {...identity,
            ...(coordination.continuedBy?{state:'continued',continuedBy:coordination.continuedBy}:
              members.some(receipt=>receipt.cancelled)?{state:'cancelled'}:await this.supplements!.group!.state(scope,group,members))};
        }catch(error){return {...identity,state:'pending_or_unknown',reason:reason(error)};}
      })):[];
    const groups=new Map(sharedSupplements.map(group=>[group.id,group]));
    for(const receipt of supplements){
      const group=groups.get(receipt.originalRequestId),planning=receipt.original.planning;
      if(!group||!planning?.approved||!planning.memberDecisionSha256||group.decision?.sha256===planning.memberDecisionSha256)continue;
      const canRevise=!!group.decision&&group.historicalDecision?.sha256===planning.memberDecisionSha256&&
        !receipt.compiledRequest&&!receipt.cancelled&&!this.inRepairInbox(receipt.id);
      receipt.original={...receipt.original,canRequestReview:canRevise,planning:{...planning,approved:false,recordedApproved:true,canRevise,
        ...(canRevise?{environmentRecheck:true}:{})}};
    }
    return {id:c.id,title:c.title,project:scope.repository,messages,supplements,...(sharedSupplements.length?{sharedSupplements}:{}),workRequests:await this.workState(scope,id),newModelInputs:0,continuation:'saved_history_in_new_native_context'};
  }
  async begin(scope:ProjectChatScope,body:unknown){
    if(!this.accepting)throw new Error('project_chat_closing');const b=structuredClone(body) as Row;
    if(!exactKeys(b,['conversationId','requestId','parent','question',...(b&&Object.hasOwn(b,'workTarget')?['workTarget']:[])])||!chatId(b.conversationId)||!chatId(b.requestId)||!(b.parent===null||chatId(b.parent))||typeof b.question!=='string'||!b.question.trim()||b.question.length>8192||b.question.includes('\0')||Object.hasOwn(b,'workTarget')&&!projectWorkTarget(b.workTarget))throw new Error('project_chat_question_invalid');
    const duplicate=()=>{
      const old=this.db.prepare('SELECT * FROM messages WHERE id=?').get(b.requestId) as Row|undefined;
      if(!old){if(this.supplementUsesId(b.requestId))throw new Error('project_chat_request_changed');return null;}
      this.conversationRow(scope,old.conversation);
      if(old.conversation!==b.conversationId||old.question!==b.question||old.parent!==b.parent||(this.workRow(b.requestId)?.target??null)!==(b.workTarget?canonical(b.workTarget):null))throw new Error('project_chat_request_changed');
      return {conversationId:b.conversationId,requestId:b.requestId,duplicate:true,status:old.phase as string,newModelInputs:0};
    };
    const previous=duplicate();if(previous)return previous;
    if(b.workTarget){await this.verify(scope);const options=await this.workOptions(scope);if(!options.options.some(t=>t.source===b.workTarget.source&&t.issueNumber===b.workTarget.issueNumber))throw new Error('project_work_target_not_supported');}
    const result=this.transaction(()=>{
      if(!this.accepting)throw new Error('project_chat_closing');
      const same=duplicate();if(same)return same;
      const queued=!!(this.projectMessages(scope,'active').length||this.projectMessages(scope,'queued').length);
      this.ensureConversation(scope,b.conversationId,b.question);
      const history=this.rows(b.conversationId);
      if((history.at(-1)?.id??null)!==b.parent)throw new Error('project_chat_parent_changed');
      const status=queued?'queued':'registered';
      this.db.prepare('INSERT INTO messages(id,conversation,parent,question,phase,created_at,pid,owner) VALUES (?,?,?,?,?,?,?,?)').run(b.requestId,b.conversationId,b.parent,b.question,status,now(),queued?null:process.pid,queued?null:this.owner);
      if(b.workTarget)this.db.prepare('INSERT INTO task_work_requests(id,target) VALUES(?,?)').run(b.requestId,canonical(b.workTarget));
      return {conversationId:b.conversationId,requestId:b.requestId,duplicate:false,status,registered:!queued,newModelInputs:queued?0:null};
    });
    if(!result.duplicate){
      if(result.status==='queued'){
        this.waiting.set(b.requestId,{scope,preferences:currentAIPreferences(['secretary'])});
        this.processWaiting(scope);
      }
      else this.start(scope,b.requestId);
    }
    return result;
  }
  private start(scope:ProjectChatScope,id:string,fromQueue=false){
    const active:Active={promise:Promise.resolve(),stop:false};this.active.set(id,active);
    active.promise=this.execute(scope,id,active,fromQueue).catch(()=>{/* The durable registration stays unresolved if recording the failure also fails. */}).finally(()=>{
      if(this.active.get(id)===active)this.active.delete(id);
      this.processWaiting(scope);
    });
  }
  private processWaiting(project:ProjectChatIdentity){
    if(!this.accepting||this.projectMessages(project,'active').length)return;
    const next=this.projectMessages(project,'queued')[0];if(!next)return;
    const waiting=this.waiting.get(next.id);if(!waiting||waiting.checking)return;
    const {scope,preferences}=waiting;
    waiting.checking=true;
    // Automatic continuation bypasses the HTTP project check. Verify before
    // claiming the row so a failed check leaves the original question queued.
    void this.verify(scope).then(()=>{
      const resume=()=>this.continueQuestion(scope,next.id);
      return preferences?withAIPreferences(preferences,resume):resume();
    }).catch(()=>{/* The saved question remains available for explicit continuation. */}).finally(()=>this.waiting.delete(next.id));
  }
  async continueQuestion(scope:ProjectChatScope,id:string){
    if(!this.accepting||!chatId(id))throw new Error('project_chat_id_invalid');
    const original=this.db.prepare('SELECT * FROM messages WHERE id=?').get(id) as Row|undefined;
    if(!original)throw new Error('project_chat_outside_project');
    this.conversationRow(scope,original.conversation);
    for(const row of this.projectMessages(scope,'active'))await this.recover(row);
    const result=this.transaction(()=>{
      if(!this.accepting)throw new Error('project_chat_closing');
      const current=this.db.prepare('SELECT phase FROM messages WHERE id=?').get(id) as Row;
      if(current.phase!=='queued')return {requestId:id,status:current.phase as string,newModelInputs:0,duplicate:true};
      if(this.active.has(id)||this.projectMessages(scope,'active').length||this.projectMessages(scope,'queued')[0]?.id!==id)return {requestId:id,status:'queued',newModelInputs:0,duplicate:false};
      this.db.prepare("UPDATE messages SET phase='registered',pid=?,owner=?,problem=NULL WHERE id=? AND phase='queued'").run(process.pid,this.owner,id);
      return {requestId:id,status:'registered',newModelInputs:null,duplicate:false};
    });
    if(result.status==='registered'&&!result.duplicate){this.waiting.delete(id);this.start(scope,id,true);}
    return result;
  }
  private workRow(id:string){return this.db.prepare('SELECT * FROM task_work_requests WHERE id=?').get(id) as Row|undefined;}
  private workRequest(row:Row,intent:Row):ProjectWorkRequest{return {origin:{kind:'project_secretary_work_request',conversationId:row.conversation,requestId:row.id,text:row.question},original:intent.original_request?{requestId:intent.original_request,linked:!!intent.linked}:null};}
  private async workOptions(scope:ProjectChatScope){try{return {available:!!this.work,options:this.work?await this.work.options(scope):[],reason:this.work?null:'project_work_not_configured'};}catch(e){return {available:false,options:[],reason:reason(e)};}}
  private async workState(scope:ProjectChatScope,conversation:string){
    const rows=this.db.prepare('SELECT w.*,m.question,m.conversation,m.phase,m.problem AS secretary_problem FROM task_work_requests w JOIN messages m ON m.id=w.id WHERE m.conversation=? ORDER BY m.rowid').all(conversation) as Row[];
    return Promise.all(rows.map(async r=>{let original:Row|null=null,problem=r.problem;try{if(this.work)original=await this.work.read(scope,JSON.parse(r.target),this.workRequest(r,r));}catch(e){problem=problem??reason(e);}return {id:r.id,text:r.question,target:JSON.parse(r.target),originalRequestId:original?.id??null,linkedExisting:!!original&&!!r.linked,newTextDeliveredToExisting:false,coordinated:!!original,cancelRequested:!!r.cancel_requested,problem,original,
      ...(this.workWaiting(r.phase,r.secretary_problem)?{secretaryStatus:r.phase}:{}),receivedIsNotDelivered:true};}));
  }
  private workWaiting(phase:string,problem:string|null){return phase==='queued'||phase==='unknown'||problem==='project_chat_queued_cancelled';}
  async coordinateWork(scope:ProjectChatScope,id:string,checkActive:()=>void=()=>{}){
    if(!chatId(id)||!this.work||!this.accepting)throw new Error('project_work_not_configured');const row=this.db.prepare('SELECT * FROM messages WHERE id=?').get(id) as Row|undefined,intent=this.workRow(id);
    if(!row||!intent)throw new Error('project_work_request_required');this.conversationRow(scope,row.conversation);const target=JSON.parse(intent.target) as ProjectWorkTarget;
    // An explicit continuation can consult an existing link. It cannot
    // bypass a queued secretary input or replace one whose outcome is unknown.
    const check=()=>{
      checkActive();
      const current=this.workRow(id),message=this.db.prepare('SELECT phase,problem FROM messages WHERE id=?').get(id) as Row;
      if(!this.accepting||!current||current.target!==intent.target||current.cancel_requested)throw new Error('project_work_cancelled_or_changed');
      if(this.workWaiting(message.phase,message.problem))throw new Error('project_work_secretary_input_pending');
    };
    check();await this.verify(scope);check();if(!(await this.work.options(scope)).some(t=>canonical({source:t.source,issueNumber:t.issueNumber})===canonical(target)))throw new Error('project_work_target_not_supported');
    // A fence-only checkpoint precedes registration. Persist a link only once
    // the original queue has registered and verified that exact relationship.
    const checkpoint=(link?:ProjectWorkLink)=>{check();if(!link)return;this.transaction(()=>{check();const current=this.workRow(id)!;if(current.original_request&&(current.original_request!==link.requestId||!!current.linked!==link.linked))throw new Error('project_work_original_is_fixed');this.db.prepare('UPDATE task_work_requests SET original_request=?,linked=?,coordinated=1,problem=NULL WHERE id=?').run(link.requestId,link.linked?1:0,id);});};
    try{const link=await this.work.coordinate(scope,target,this.workRequest(row,intent),checkpoint);return {requestId:id,originalRequestId:link.requestId,linkedExisting:link.linked,newTextDeliveredToExisting:false,original:await this.work.read(scope,target,{origin:this.workRequest(row,intent).origin,original:link}),registrationIsNotImplementation:true};}
    catch(e){this.db.prepare('UPDATE task_work_requests SET problem=? WHERE id=?').run(reason(e),id);throw e;}
  }
  async stopWork(scope:ProjectChatScope,id:string){
    if(!chatId(id)||!this.work)throw new Error('project_work_request_required');const row=this.db.prepare('SELECT * FROM messages WHERE id=?').get(id) as Row|undefined,intent=this.workRow(id);if(!row||!intent)throw new Error('project_work_original_not_registered');this.conversationRow(scope,row.conversation);
    return this.work.stop(scope,JSON.parse(intent.target),this.workRequest(row,intent));
  }
  async cancelWork(scope:ProjectChatScope,id:string){
    if(!chatId(id)||!this.work)throw new Error('project_work_request_required');const row=this.db.prepare('SELECT * FROM messages WHERE id=?').get(id) as Row|undefined,intent=this.workRow(id);if(!row||!intent)throw new Error('project_work_request_required');this.conversationRow(scope,row.conversation);
    // Persist the cancellation fence first. Queue registration checks it while
    // holding its own transaction; cancellation then serializes in that queue.
    const withdrawn=this.transaction(()=>{
      this.db.prepare('UPDATE task_work_requests SET cancel_requested=1 WHERE id=?').run(id);
      return this.db.prepare("UPDATE messages SET phase='interrupted',finished_at=?,problem='project_chat_queued_cancelled' WHERE id=? AND phase='queued'")
        .run(now(),id).changes===1;
    });
    if(withdrawn){this.waiting.delete(id);this.processWaiting(scope);}
    try{const current=this.workRow(id)!,result=await this.work.cancel(scope,JSON.parse(current.target),this.workRequest(row,current));this.db.prepare('UPDATE task_work_requests SET problem=NULL WHERE id=?').run(id);return {requestId:id,...result};}catch(e){this.db.prepare('UPDATE task_work_requests SET problem=? WHERE id=?').run(reason(e),id);throw e;}
  }
  private supplementRows(conversation:string){
    return this.db.prepare(`SELECT s.*,g.id AS original_id,g.text AS original_text FROM task_supplements s
      LEFT JOIN task_supplement_members m ON m.member=s.id LEFT JOIN task_supplement_groups g ON g.id=m.group_id
      WHERE s.conversation=? ORDER BY s.rowid`).all(conversation) as Row[];
  }
  private supplementText(row:Row){return (row.original_text??row.text) as string;}
  supplementGroup(scope:ProjectChatScope,id:string,member=false):SupplementGroup|null{
    return savedSupplementGroup(this.db,scope,id,member)?.group??null;
  }
  private static readSharedSupplement<T>(root:string,read:(db:DatabaseSync)=>T){
    const path=join(root,'conversations.sqlite'),st=lstatSync(path);
    if(!st.isFile()||st.nlink!==1||realpathSync(path)!==path)
      throw new Error('project_shared_supplement_binding_changed');
    const db=new DatabaseSync(path,{readOnly:true});
    try{db.exec('BEGIN');return read(db);}finally{db.close();}
  }
  static observeSharedSupplementMember(root:string,scope:ProjectChatScope,id:string){
    return this.readSharedSupplement(root,db=>{
      const original=savedSupplementGroup(db,scope,id,true);
      if(original?.coordination.continuedBy||original?.receipts.some(row=>row.cancelled))
        throw new Error('project_shared_supplement_binding_changed');
      return original?.group??null;
    });
  }
  static sharedCombinationCheckpoint(root:string,scope:ProjectChatScope,group:SupplementGroup){
    const read=()=>this.readSharedSupplement(root,db=>{
      const original=savedSupplementGroup(db,scope,group.id);
      if(!original||original.coordination.continuedBy||canonical(original.group)!==canonical(group)||original.receipts.some(row=>row.cancelled))
        throw new Error('project_shared_supplement_binding_changed');
      return canonical(original.receipts);
    });
    const expected=read();
    return ()=>{if(read()!==expected)throw new Error('project_shared_supplement_binding_changed');};
  }
  sharedWorkReceipts(scope:ProjectChatScope,source:string,requestId:string){
    const rows=this.db.prepare(`SELECT g.id,g.conversation,s.id AS member,s.cancelled FROM task_supplements s
      JOIN task_supplement_members m ON m.member=s.id JOIN task_supplement_groups g ON g.id=m.group_id
      JOIN conversations c ON c.id=g.conversation WHERE c.account=? AND c.repository=? AND c.node_id=?
      AND json_extract(s.target,'$.source')=? AND json_extract(s.target,'$.requestId')=? AND g.coordination IS NOT NULL
      AND json_extract(g.coordination,'$.continuedBy') IS NULL
      ORDER BY s.rowid DESC LIMIT 32`).all(scope.account.id,scope.repository.id,scope.repository.nodeId,source,requestId) as Row[];
    return rows.filter(row=>this.supplementGroup(scope,row.id)?.members.some(member=>member.id===row.member))
      .map(row=>({requestId:row.id,conversationId:row.conversation,memberId:row.member,cancelled:!!row.cancelled}));
  }
  private checkGroup(scope:ProjectChatScope,group:SupplementGroup){
    const saved=savedSupplementGroup(this.db,scope,group.id);
    if(!this.accepting||!saved||saved.coordination.continuedBy||canonical(saved.group)!==canonical(group)||saved.receipts.some(row=>row.cancelled))
      throw new Error('project_shared_supplement_binding_changed');
  }
  async reviewSupplementGroup(scope:ProjectChatScope,id:string,member:string,revise?:string){
    const original=chatId(id)?savedSupplementGroup(this.db,scope,id):null;
    const saved=original?.group,anchor=saved?.members.find(item=>item.id===member);
    if(!saved||!anchor||saved.anchor&&saved.anchor!==anchor.id||!this.supplements?.group)
      throw new Error('project_shared_supplement_binding_changed');
    if(original.coordination.continuedBy)
      return {state:'continued',continuedBy:original.coordination.continuedBy,originalRequestId:id,newModelInputs:0};
    if(saved.anchor&&!revise&&!original.coordination.continuedFrom&&this.supplements.group.continuedMembers){
      const replacements=await this.supplements.group.continuedMembers(scope,saved);
      if(replacements.length)return this.continueSupplementGroup(scope,saved,replacements);
    }
    let group=saved;
    const claim=()=>this.transaction(()=>{
      this.checkGroup(scope,group);
      if(!group.anchor){
        const {changes}=this.db.prepare('UPDATE task_supplement_groups SET coordination=? WHERE id=? AND coordination=?')
          .run(canonical({...original.coordination,anchor:anchor.id}),id,canonical(original.coordination));
        if(changes!==1)throw new Error('project_shared_supplement_binding_changed');
        group={...group,anchor:anchor.id};
      }
      return group;
    });
    const check=()=>this.checkGroup(scope,group);
    const readBindings=()=>{
      check();
      const receipts=savedSupplementGroup(this.db,scope,group.id)!.receipts;
      return receipts.map(({id,compiled})=>({id,compiled,repairInboxes:this.db.prepare(`SELECT operation,round
        FROM task_supplement_repair_inboxes,json_each(requests) WHERE json_each.value=? ORDER BY operation,round`).all(id) as SupplementMemberBinding['repairInboxes']}));
    };
    return this.supplements.group.review(scope,group,anchor,claim,check,readBindings,revise);
  }
  private async continueSupplementGroup(scope:ProjectChatScope,group:SupplementGroup,replacements:ContinuedSupplementMember[]){
    const mapping=new Map(replacements.map(row=>[row.member,row]));
    if(mapping.size!==replacements.length||replacements.some(row=>!isAuthorityDigest(row.proofSha256)||!supplementTarget(row.target)||
      !group.members.some(member=>member.id===row.member)))
      throw new Error('project_shared_supplement_binding_changed');
    const targets=group.members.map(member=>canonical(mapping.get(member.id)?.target??member.target)).sort();
    if(new Set(targets).size!==targets.length)throw new Error('project_shared_supplement_binding_changed');
    const proofSha256=hash(canonical(group.members.map(member=>{
      const successor=mapping.get(member.id);
      return {original:member.target,...(successor?{successor:successor.target,proofSha256:successor.proofSha256}:{})};
    })));
    const continuedBy=hash(canonical([group.id,proofSha256])).slice(0,32).replace(/^(........)(....)(....)(....)(............)$/,'$1-$2-$3-$4-$5');
    await this.verify(scope);
    for(const target of targets)if(!await this.supplements!.registered(scope,JSON.parse(target)))throw new Error('project_supplement_target_not_registered');
    await this.verify(scope);
    return this.transaction(()=>{
      const original=savedSupplementGroup(this.db,scope,group.id);
      if(original?.coordination.continuedBy===continuedBy)
        return {state:'continued',originalRequestId:group.id,continuedBy,newModelInputs:0};
      this.checkGroup(scope,group);
      if(!original)throw new Error('project_shared_supplement_binding_changed');
      if(original.receipts.some(row=>row.compiled||this.inRepairInbox(row.id))||original.coordination.continuedFrom||
         this.supplementUsesId(continuedBy)||this.db.prepare('SELECT id FROM messages WHERE id=?').get(continuedBy))
        throw new Error('project_shared_supplement_binding_changed');
      for(const replacement of replacements)replacement.check();
      const saved=this.db.prepare('SELECT conversation FROM task_supplement_groups WHERE id=?').get(group.id) as Row;
      this.insertSharedSupplementGroup(scope,saved.conversation,continuedBy,group.text,targets,{anchor:null,continuedFrom:group.id,proofSha256});
      const changed=this.db.prepare('UPDATE task_supplement_groups SET coordination=? WHERE id=? AND coordination=?')
        .run(canonical({...original.coordination,continuedBy}),group.id,canonical(original.coordination));
      if(changed.changes!==1)throw new Error('project_shared_supplement_binding_changed');
      return {state:'continued',originalRequestId:group.id,continuedBy,newModelInputs:0};
    });
  }
  async verifySupplementGroup(scope:ProjectChatScope,id:string,reprepare?:string){
    const group=chatId(id)?this.supplementGroup(scope,id):null;
    if(!group?.anchor||!this.supplements?.group)throw new Error('project_shared_supplement_review_required');
    const check=()=>this.checkGroup(scope,group);
    check();
    const results=await Promise.all(group.members.map(member=>this.supplements!.read(scope,member.target,
      (this.db.prepare('SELECT compiled FROM task_supplements WHERE id=?').get(member.id) as Row).compiled,group.text,member.id)));
    check();
    return this.supplements.group.verify(scope,group,results,check,reprepare);
  }
  compiledRepairSupplements(scope:ProjectChatScope,target:SupplementTarget){
    return this.targetSupplements(scope,target).filter(row=>!row.cancelled&&row.compiled&&this.inRepairInbox(row.id))
      .map(row=>({id:row.id,compiled:row.compiled as string,text:this.supplementText(row)}));
  }
  private repairCandidates(scope:ProjectChatScope,target:SupplementTarget,operation:string,round:number,recheck:string[],settled:string[]){
    if(this.compiledRepairSupplements(scope,target).some(row=>!settled.includes(row.compiled)))
      throw new Error('formal_repair_supplement_ordinary_active_or_unknown');
    const binding=canonical({account:scope.account.id,repository:scope.repository.id,nodeId:scope.repository.nodeId,target});
    const previous=this.db.prepare('SELECT * FROM task_supplement_repair_inboxes WHERE operation=? AND round=?').get(operation,round) as Row|undefined;
    if(previous&&previous.target!==binding)throw new Error('formal_repair_inbox_binding_changed');
    const rows=this.targetSupplements(scope,target);
    const selected=previous?(JSON.parse(previous.requests) as string[]).map(id=>{
      const row=rows.find(r=>r.id===id);
      if(!row||row.cancelled)throw new Error('formal_repair_inbox_binding_changed');
      return row;
    }):rows.filter(row=>!row.cancelled&&!row.compiled&&(recheck.includes(row.id)||!this.inRepairInbox(row.id)));
    const items:RepairInboxItem[]=selected.map(row=>({requestId:row.id,originalRequestId:row.original_id??row.id,
      text:this.supplementText(row),receivedAt:row.created_at}));
    return {binding,previous,items};
  }
  // Resolve approval outside SQLite. Reserve only what can actually be
  // dispatched, and only if the same ordered originals are still available.
  async reviewedRepairInbox(scope:ProjectChatScope,work:FormalProjectWork,operation:string,round:number,recheck:string[],settled:string[],
    approved:(item:RepairInboxItem)=>Promise<FormalRepairInboxItem['revision']>,fits?:(items:FormalRepairInboxItem[])=>boolean,prior:FormalRepairInboxItem[]=[]){
    const {items,previous}=this.repairCandidates(scope,work.target,operation,round,recheck,settled);
    const reviewed:FormalRepairInboxItem[]=[];
    if(previous?.selection){
      // If the queue was closed between reserving and sealing, the saved
      // revision must still have its original approval. A later approval of
      // an unrevised item belongs to the next checkpoint.
      for(const item of JSON.parse(previous.selection).items as FormalRepairInboxItem[]){
        if(item.revision&&canonical(await approved(item))!==canonical(item.revision))
          throw Error('formal_repair_inbox_binding_changed');
      }
    }else{
      for(const item of items){
        if(reviewed.length===32)break;
        const revision=await approved(item);
        const old=prior.find(p=>p.requestId===item.requestId);
        if(old&&(item.originalRequestId!==old.originalRequestId||item.text!==old.text||item.receivedAt!==old.receivedAt))
          throw Error('formal_repair_inbox_binding_changed');
        if(recheck.includes(item.requestId)&&(!revision||old?.revision?.inputSha256===revision.inputSha256))continue;
        const next=revision?{...item,revision}:item;
        const batch=[...reviewed,next];
        if(!this.fitsInbox(work,round,batch)||fits&&!fits(batch)){
          if(!reviewed.length)throw Error('project_supplement_context_limit');
          break;
        }
        reviewed.push(next);
      }
    }
    return this.transaction(()=>{
      const live=this.repairCandidates(scope,work.target,operation,round,recheck,settled);
      if(live.previous?.selection){
        const saved=JSON.parse(live.previous.selection);
        if(previous?.selection&&previous.selection!==live.previous.selection||
           canonical(saved.work)!==canonical(work)||canonical(saved.items.map(({revision,...item}:FormalRepairInboxItem)=>item))!==canonical(live.items)||
           !this.fitsInbox(work,round,saved.items))throw Error('formal_repair_inbox_binding_changed');
        return saved.items as FormalRepairInboxItem[];
      }
      if(canonical(live.items.slice(0,items.length))!==canonical(items))throw Error('formal_repair_inbox_binding_changed');
      if(live.previous){
        // An old id-only reservation may include unchanged rechecks. It
        // cannot be truncated or made to cover a different set of originals.
        if(items.some(item=>!recheck.includes(item.requestId)&&!reviewed.some(r=>r.requestId===item.requestId)))
          throw Error('formal_repair_inbox_binding_changed');
        return reviewed;
      }
      this.reserveInbox(operation,round,live.binding,reviewed,canonical({work,items:reviewed}));
      return reviewed;
    });
  }
  private fitsInbox(work:FormalProjectWork|undefined,round:number,items:FormalRepairInboxItem[]){
    const receipts=items.map(({revision,...item})=>item);
    return items.length<=32&&Buffer.byteLength(canonical(receipts))<=192*1024&&
      (!work||Buffer.byteLength(canonical({work,round,items}))<=512*1024);
  }
  private reserveInbox(operation:string,round:number,binding:string,items:RepairInboxItem[],selection:string|null){
    this.db.prepare('INSERT INTO task_supplement_repair_inboxes (operation,round,target,requests,selection) VALUES (?,?,?,?,?)')
      .run(operation,round,binding,canonical(items.map(item=>item.requestId)),selection);
  }
  repairInbox(scope:ProjectChatScope,target:SupplementTarget,operation:string,round:number,recheck:string[]=[],settled:string[]=[]):RepairInboxItem[]{
    return this.transaction(()=>{
      const {previous,binding,items}=this.repairCandidates(scope,target,operation,round,recheck,settled);
      if(previous)return items;
      const selected:RepairInboxItem[]=[];
      for(const item of items){
        if(!this.fitsInbox(undefined,round,[...selected,item]))break;
        selected.push(item);
      }
      this.reserveInbox(operation,round,binding,selected,null);
      return selected;
    });
  }
  private inRepairInbox(id:string){
    return !!this.db.prepare('SELECT 1 FROM task_supplement_repair_inboxes, json_each(requests) WHERE json_each.value=? LIMIT 1').get(id);
  }
  private async supplementState(scope:ProjectChatScope,conversation:string,includePlanningReports=true){
    return Promise.all(this.supplementRows(conversation).map(async r=>{
      const target=JSON.parse(r.target),text=this.supplementText(r);let original;
      const continuedBy=r.original_id?savedSupplementGroup(this.db,scope,r.original_id)?.coordination.continuedBy:undefined;
      if(continuedBy)return {id:r.id,originalRequestId:r.original_id,text,target,createdAt:r.created_at,cancelled:false,
        compiledRequest:null,original:{ready:false,resumable:false,successful:false} as Row,received:true,receivedIsNotDelivered:true,continuedBy};
      try{original=this.supplements?await this.supplements.read(scope,target,r.compiled,text,r.id):{reason:'project_supplement_consumer_unavailable'};}
      catch(e){original={reason:reason(e)};}
      if(r.compiled&&!original.endedRepair&&this.inRepairInbox(r.id))
        original={...original,resumable:false,reason:original.reason??'formal_repair_supplement_writer_unresolved'};
      if(!includePlanningReports&&original.planning){
        const {state,approved,executionKind}=original.planning;
        original={...original,planning:{state,approved,executionKind}};
      }
      return {id:r.id,...(r.original_id?{originalRequestId:r.original_id}:{}),text,target,createdAt:r.created_at,cancelled:!!r.cancelled,compiledRequest:r.compiled,original,received:true,receivedIsNotDelivered:true};
    }));
  }
  async receiveSupplement(scope:ProjectChatScope,body:unknown){
    if(!this.accepting||!this.supplements)throw new Error('project_supplement_consumer_unavailable');const b=body as Row;
    if(b&&Object.hasOwn(b,'targets'))return this.receiveSharedSupplement(scope,b);
    return this.receiveSingleSupplement(scope,b);
  }
  private supplementUsesId(id:string){
    return this.db.prepare('SELECT id FROM task_supplements WHERE id=? UNION SELECT id FROM task_supplement_groups WHERE id=?').get(id,id);
  }
  async associateSupplement(scope:ProjectChatScope,body:unknown){
    if(!this.accepting||!this.supplements)throw new Error('project_supplement_consumer_unavailable');
    const b=body as Row;
    if(!exactKeys(b,['requestId','targets'])||!chatId(b.requestId)||!Array.isArray(b.targets)||!b.targets.length||
      b.targets.length>8||!b.targets.every(supplementTarget))throw new Error('project_supplement_invalid');
    const readQuestion=()=>{
      const message=this.db.prepare('SELECT conversation,question FROM messages WHERE id=?').get(b.requestId) as Row|undefined;
      if(!message||this.workRow(b.requestId))throw new Error('project_supplement_question_not_registered');
      this.conversationRow(scope,message.conversation);
      return message;
    };
    const question=readQuestion(),input={requestId:b.requestId,conversationId:question.conversation,text:question.question};
    const checkQuestion=()=>{if(canonical(readQuestion())!==canonical(question))throw new Error('project_chat_request_changed');};
    return b.targets.length===1?this.receiveSingleSupplement(scope,{...input,target:b.targets[0]},checkQuestion):
      this.receiveSharedSupplement(scope,{...input,targets:b.targets},checkQuestion);
  }
  private async receiveSingleSupplement(scope:ProjectChatScope,b:Row,checkQuestion?:()=>void){
    if(!exactKeys(b,['conversationId','requestId','target','text'])||!chatId(b.conversationId)||!chatId(b.requestId)||!supplementTarget(b.target)||typeof b.text!=='string'||!b.text.trim()||b.text.length>8192||b.text.includes('\0'))throw new Error('project_supplement_invalid');
    const target=canonical(b.target),old=this.db.prepare('SELECT * FROM task_supplements WHERE id=?').get(b.requestId) as Row|undefined;
    if(old){this.conversationRow(scope,old.conversation);if(old.conversation!==b.conversationId||old.target!==target||old.text!==b.text)throw new Error('project_supplement_id_is_fixed');return {requestId:b.requestId,received:true,duplicate:true,newModelInputs:0};}
    await this.verify(scope);
    if(!await this.supplements!.registered(scope,b.target))throw new Error('project_supplement_target_not_registered');
    await this.verify(scope);
    this.transaction(()=>{
      const repeated=this.db.prepare('SELECT * FROM task_supplements WHERE id=?').get(b.requestId) as Row|undefined;if(repeated){this.conversationRow(scope,repeated.conversation);if(repeated.conversation!==b.conversationId||repeated.target!==target||repeated.text!==b.text)throw new Error('project_supplement_id_is_fixed');return;}
      checkQuestion?.();
      if(this.supplementUsesId(b.requestId)||!checkQuestion&&this.db.prepare('SELECT id FROM messages WHERE id=?').get(b.requestId))throw new Error('project_chat_request_changed');
      const c=this.db.prepare('SELECT id FROM conversations WHERE id=?').get(b.conversationId);if(c)this.conversationRow(scope,b.conversationId);else{const count=this.db.prepare('SELECT COUNT(*) n FROM conversations WHERE account=? AND repository=?').get(scope.account.id,scope.repository.id) as Row;if(count.n>=128)throw new Error('project_chat_history_limit');this.db.prepare('INSERT INTO conversations VALUES (?,?,?,?,?,?,?)').run(b.conversationId,scope.account.id,scope.repository.id,scope.repository.nodeId,scope.repository.fullName,b.text.slice(0,80),now());}
      const rows=this.supplementRows(b.conversationId);if(rows.length>=32||Buffer.byteLength(canonical([...new Map(rows.map(row=>[row.original_id??row.id,this.supplementText(row)])).values()]))+Buffer.byteLength(b.text)>192*1024)throw new Error('project_supplement_history_limit');
      this.db.prepare('INSERT INTO task_supplements(id,conversation,target,text,created_at) VALUES(?,?,?,?,?)').run(b.requestId,b.conversationId,target,b.text,now());
    });
    return {requestId:b.requestId,received:true,duplicate:false,newModelInputs:0,meaning:'saved_intent_not_native_delivery'};
  }
  private async receiveSharedSupplement(scope:ProjectChatScope,b:Row,checkQuestion?:()=>void){
    if(!exactKeys(b,['conversationId','requestId','targets','text'])||!chatId(b.conversationId)||!chatId(b.requestId)||
      !Array.isArray(b.targets)||b.targets.length<2||b.targets.length>8||
      !b.targets.every(supplementTarget)||
      typeof b.text!=='string'||!b.text.trim()||b.text.length>8192||b.text.includes('\0'))throw new Error('project_supplement_invalid');
    const targets=[...new Set<string>(b.targets.map(canonical))].sort(),binding=canonical(targets);
    if(targets.length!==b.targets.length)throw new Error('project_supplement_invalid');
    const receipt=(duplicate:boolean)=>({requestId:b.requestId,received:true,duplicate,newModelInputs:0,targets:targets.map(target=>JSON.parse(target)),meaning:'saved_intent_not_native_delivery'});
    const duplicate=()=>{
      const old=this.db.prepare('SELECT * FROM task_supplement_groups WHERE id=?').get(b.requestId) as Row|undefined;
      if(!old)return false;
      this.conversationRow(scope,old.conversation);
      if(old.conversation!==b.conversationId||old.targets!==binding||old.text!==b.text)throw new Error('project_supplement_id_is_fixed');
      return true;
    };
    if(duplicate())return receipt(true);
    await this.verify(scope);
    for(const target of b.targets)if(!await this.supplements!.registered(scope,target))throw new Error('project_supplement_target_not_registered');
    await this.verify(scope);
    return this.transaction(()=>{
      if(duplicate())return receipt(true);
      const occupied=(id:string)=>this.supplementUsesId(id)||this.db.prepare('SELECT id FROM messages WHERE id=?').get(id);
      checkQuestion?.();
      if(this.supplementUsesId(b.requestId)||!checkQuestion&&occupied(b.requestId))throw new Error('project_chat_request_changed');
      this.insertSharedSupplementGroup(scope,b.conversationId,b.requestId,b.text,targets,this.supplements?.group?{anchor:null}:null);
      return receipt(false);
    });
  }
  private insertSharedSupplementGroup(scope:ProjectChatScope,conversation:string,requestId:string,text:string,targets:string[],coordination:SupplementCoordination|null){
    this.ensureConversation(scope,conversation,text.slice(0,80));
    const rows=this.supplementRows(conversation),texts=[...new Map(rows.map(row=>[row.original_id??row.id,this.supplementText(row)])).values()];
    // A checked continuation can only replace the original group once.
    // It repeats its text and member count, so it has bounded space of its own.
    if(!coordination?.continuedFrom&&(rows.length+targets.length>32||Buffer.byteLength(canonical(texts))+Buffer.byteLength(text)>192*1024))throw new Error('project_supplement_history_limit');
    const at=now();
    this.db.prepare('INSERT INTO task_supplement_groups (id,conversation,text,created_at,targets,coordination) VALUES (?,?,?,?,?,?)')
      .run(requestId,conversation,text,at,canonical(targets),coordination?canonical(coordination):null);
    for(const target of targets){
      const digest=hash(canonical([requestId,target])).slice(0,32);
      const id=digest.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');
      if(this.supplementUsesId(id)||this.db.prepare('SELECT id FROM messages WHERE id=?').get(id))throw new Error('project_chat_request_changed');
      this.db.prepare('INSERT INTO task_supplements(id,conversation,target,text,created_at) VALUES (?,?,?,?,?)').run(id,conversation,target,'',at);
      this.db.prepare('INSERT INTO task_supplement_members(member,group_id) VALUES (?,?)').run(id,requestId);
    }
  }
  private knownSupplementId(id:unknown):id is string{
    return chatId(id)||legacySupplementMemberId(id)&&!!this.db.prepare('SELECT member FROM task_supplement_members WHERE member=?').get(id);
  }
  async reviewSupplement(scope:ProjectChatScope,id:string,revise?:string){
    if(!this.knownSupplementId(id)||!this.supplements?.review)throw new Error('project_supplement_consumer_unavailable');
    const r=this.db.prepare('SELECT conversation FROM task_supplements WHERE id=?').get(id) as Row|undefined;
    if(!r)throw new Error('project_supplement_not_found');
    const row=this.supplementRows(r.conversation).find(item=>item.id===id)!;
    this.conversationRow(scope,row.conversation);
    const target=JSON.parse(row.target) as SupplementTarget;
    const check=()=>{
      const current=this.db.prepare('SELECT cancelled, compiled FROM task_supplements WHERE id=?').get(id) as Row;
      if(!this.accepting||current.cancelled||current.compiled||savedSupplementGroup(this.db,scope,id,true)?.coordination.continuedBy)
        throw new Error('project_supplement_cancelled_or_changed');
    };
    check();
    for(const earlier of this.targetSupplements(scope,target)){
      if(earlier.id===id)break;
      if(earlier.cancelled)continue;
      if(!(await this.supplements.read(scope,target,earlier.compiled,this.supplementText(earlier),earlier.id)).successful)
        throw new Error('project_supplement_earlier_request_pending');
    }
    check();
    return this.supplements.review(scope,target,id,this.supplementText(row),check,revise);
  }
  async cancelSupplement(scope:ProjectChatScope,id:string){
    if(!this.knownSupplementId(id)||!this.supplements)throw new Error('project_supplement_invalid');const r=this.db.prepare(`SELECT s.*,g.text AS original_text FROM task_supplements s LEFT JOIN task_supplement_members m ON m.member=s.id
      LEFT JOIN task_supplement_groups g ON g.id=m.group_id WHERE s.id=?`).get(id) as Row|undefined;if(!r)throw new Error('project_supplement_not_found');this.conversationRow(scope,r.conversation);
    if(r.cancelled)return {requestId:id,cancelled:true,duplicate:true,newModelInputs:0};
    if(savedSupplementGroup(this.db,scope,id,true)?.coordination.continuedBy)throw new Error('project_supplement_cancelled_or_changed');
    if(this.inRepairInbox(id))throw new Error('formal_repair_supplement_already_reserved');
    if(r.compiled)await this.supplements.cancel(scope,JSON.parse(r.target),r.compiled,this.supplementText(r));
    this.transaction(()=>{const current=this.db.prepare('SELECT * FROM task_supplements WHERE id=?').get(id) as Row;if(current.compiled!==r.compiled)throw new Error('project_supplement_compilation_started');if(this.inRepairInbox(id))throw new Error('formal_repair_supplement_already_reserved');this.db.prepare('UPDATE task_supplements SET cancelled=1 WHERE id=?').run(id);});return {requestId:id,cancelled:true,newModelInputs:0};
  }
  private targetSupplements(scope:ProjectChatScope,target:SupplementTarget){
    return this.db.prepare(`SELECT s.*,g.id AS original_id,g.text AS original_text FROM task_supplements s JOIN conversations c ON c.id=s.conversation
      LEFT JOIN task_supplement_members m ON m.member=s.id LEFT JOIN task_supplement_groups g ON g.id=m.group_id
      WHERE c.account=? AND c.repository=? AND c.node_id=? AND s.target=? AND json_extract(g.coordination,'$.continuedBy') IS NULL ORDER BY s.rowid`).all(scope.account.id,scope.repository.id,scope.repository.nodeId,canonical(target)) as Row[];
  }
  supplementConfirmationCheck(scope:ProjectChatScope,target:SupplementTarget,receipt:string){
    return ()=>{
      if(!this.accepting||!this.targetSupplements(scope,target).some(row=>
        row.id===receipt&&!row.cancelled&&row.compiled==='supplement-'+receipt))
        throw new Error('project_supplement_cancelled_or_changed');
    };
  }
  async processSupplements(scope:ProjectChatScope,target:SupplementTarget,explicit=false,receipt?:string,prepareOnly=false){
    if(!this.accepting||!this.supplements)throw new Error('project_supplement_consumer_unavailable');
    const key=canonical([scope.account.id,scope.repository.id,scope.repository.nodeId,target]);
    // A completion callback and a user's Continue can both wake the same target.
    // Read after the previous admission so a saved receipt is never prepared twice.
    const previous=this.supplementAdmissions.get(key);
    const admission=(async()=>{
      await previous?.catch(()=>{});
      return this.admitNextSupplement(scope,target,explicit,receipt,prepareOnly);
    })();
    this.supplementAdmissions.set(key,admission);
    try{return await admission;}
    finally{if(this.supplementAdmissions.get(key)===admission)this.supplementAdmissions.delete(key);}
  }
  private async admitNextSupplement(scope:ProjectChatScope,target:SupplementTarget,explicit:boolean,receipt?:string,prepareOnly=false){
    if(!this.accepting||!this.supplements)throw new Error('project_supplement_consumer_unavailable');
    for(const row of this.targetSupplements(scope,target)){
      if(row.cancelled)continue;
      const state=await this.supplements.read(scope,target,row.compiled,this.supplementText(row),row.id);
      if(state.successful)continue;
      if(receipt&&row.id!==receipt)break;
      if(row.compiled?!state.resumable:!state.ready)break;
      const endedRepair=state.endedRepair as EndedRepairSupplement|undefined;
      if((endedRepair||row.compiled&&this.inRepairInbox(row.id))&&(!endedRepair||!explicit))break;
      const compiled=row.compiled??'supplement-'+row.id;
      if(!row.compiled&&!this.transaction(()=>{
        const current=this.db.prepare('SELECT * FROM task_supplements WHERE id=?').get(row.id) as Row;
        if(savedSupplementGroup(this.db,scope,row.id,true)?.coordination.continuedBy)throw new Error('project_supplement_original_changed');
        // A second controller may have claimed this exact persisted receipt.
        if(!current.cancelled&&current.compiled===compiled)return false;
        if(current.cancelled||current.compiled)throw new Error('project_supplement_original_changed');
        if(this.inRepairInbox(row.id)){
          const binding=canonical({account:scope.account.id,repository:scope.repository.id,nodeId:scope.repository.nodeId,target});
          const latestForTarget=this.db.prepare('SELECT operation,round,selection IS NOT NULL AS fixed FROM task_supplement_repair_inboxes WHERE target=? ORDER BY rowid DESC LIMIT 1').get(binding);
          const afterSameRepair=endedRepair&&latestForTarget?.fixed&&latestForTarget.operation===endedRepair.operation+'/after-repair'&&latestForTarget.round===endedRepair.round;
          const latest=endedRepair?.published||afterSameRepair
            ?this.db.prepare(`SELECT operation,round FROM task_supplement_repair_inboxes,json_each(requests)
              WHERE target=? AND json_each.value=? ORDER BY task_supplement_repair_inboxes.rowid DESC LIMIT 1`).get(binding,row.id)
            :latestForTarget;
          const proof=endedRepair?[endedRepair,...(endedRepair.published?.ancestors??[])]:[];
          if(typeof latest?.round!=='number'||typeof latest.operation!=='string'||
             !proof.some(step=>step.round===latest.round&&(latest.operation===step.operation||latest.operation===step.operation+'/after-repair')))
            throw new Error('formal_repair_supplement_already_reserved');
          const reserved=this.db.prepare(`SELECT 1 FROM task_supplement_repair_inboxes,json_each(requests)
            WHERE target=? AND round=? AND operation=? AND json_each.value=?`).get(binding,latest.round,latest.operation,row.id);
          if(!reserved)throw new Error('formal_repair_inbox_binding_changed');
        }else if(endedRepair&&!endedRepair.published)throw new Error('formal_repair_inbox_binding_changed');
        this.db.prepare('UPDATE task_supplements SET compiled=? WHERE id=?').run(compiled,row.id);
        return true;
      }))break;
      const beforeRegistration=()=>{const current=this.db.prepare('SELECT * FROM task_supplements WHERE id=?').get(row.id) as Row;if(!this.accepting||current.cancelled||current.compiled!==compiled)throw new Error('project_supplement_cancelled_or_changed');};
      const prepared=await this.supplements.work(scope,target,compiled,this.supplementText(row),beforeRegistration,endedRepair,prepareOnly,explicit);
      if(typeof prepared!=='string')return {newModelInputs:0 as const,originalRequestsRetained:true,renewal:prepared};
      break;
    }
    return {newModelInputs:null,originalRequestsRetained:true};
  }
  private async execute(scope:ProjectChatScope,id:string,active:Active,fromQueue:boolean){
    const row=this.db.prepare('SELECT * FROM messages WHERE id=?').get(id) as Row,directory=this.directory(id),native=join(directory,'native');
    const waitLimitMs=this.config.timeoutMs;let turnStartedAt:number|null=null;
    const timeBudget=()=>{const elapsedMs=turnStartedAt===null?null:Math.max(0,Math.floor(performance.now()-turnStartedAt));return {limitMs:waitLimitMs,elapsedMs,remainingMs:elapsedMs===null?null:Math.max(0,waitLimitMs-elapsedMs)};};
    let firstInputPreparing=false,preInputOutage:Error|undefined;
    try{
      const initial={kind:'project_context',observedAt:now(),data:{account:scope.account,repository:scope.repository},toolBudget:{limit:projectChatToolLimit,used:0,remaining:projectChatToolLimit},timeBudget:timeBudget()},initialId=hash(canonical(initial));
      const observations:Array<{id:string;tool:string;observation:unknown}>=[{id:initialId,tool:'initial_project_context',observation:initial}];
      const preceding=this.preceding(row.conversation,id);
      const history=this.modelHistory(preceding);
      await this.verifyHistory(preceding);
      const taskSupplements=await this.supplementState(scope,row.conversation,false),taskWork=await this.workState(scope,row.conversation),work=this.workRow(id);
      const candidate:Candidate={kind:'project-conversation',repository:scope.repository.fullName,pr:null,projectId:scope.repository.id,accountId:scope.account.id,conversationId:row.conversation,H:scope.repository.defaultHead??'',B:scope.repository.defaultHead??'',target:scope.repository.defaultHead?scope.repository.defaultBranch??'':'',sourceSha256:initialId};
      const prompt=await assembleRolePrompt('secretary',projectChatInstructionsFor(!!work)),input={kind:'project_secretary_question',candidate,initialObservation:{observationId:initialId,...initial},conversation:history,taskSupplements,taskWork,...(work?{workTarget:JSON.parse(work.target)}:{}),question:row.question};
      if(Buffer.byteLength(canonical(input))>512*1024)throw new Error('project_chat_context_limit');
      const aiSelection=currentAIChoice('secretary');if(aiSelection&&(aiSelection.tool!=='codex'||aiSelection.project.account!==scope.account.id||aiSelection.project.repository!==scope.repository.id||aiSelection.project.nodeId!==scope.repository.nodeId))throw new Error('ai_role_tools_not_supported');
      const runtimeConfig=aiSelection?{...this.config,codexExecutable:aiSelection.executable}:this.config;
      const checkStopped=()=>{if(active.stop||active.timedOut||!this.accepting)throw new Error('project_chat_stopped');};
      const check=async()=>{
        checkStopped();
        try{await this.verify(scope);}catch(e){
          if(!firstInputPreparing&&e instanceof Error&&['github_connection_unavailable','github_service_unavailable'].includes(e.message))preInputOutage=e;
          throw e;
        }
        checkStopped();
      };
      let bytes=0,calls=0;
      const gate={check,call:async(p:{tool:string;arguments:Row;callId:string},before?:()=>void)=>{
        await check();before?.();if(++calls>projectChatToolLimit||!projectChatToolsFor(!!work).some(t=>t.name===p.tool))throw new Error('project_chat_tool_limit');
        const data=p.tool==='tongxu_coordinate_selected_work'?(exactKeys(p.arguments,[])?await this.coordinateWork(scope,id,()=>{before?.();if(active.stop||active.timedOut||!this.accepting)throw new Error('project_chat_stopped');}):(()=>{throw new Error('project_work_empty_arguments_required');})()):await this.read(scope,p.tool,p.arguments),observation={tool:p.tool,arguments:p.arguments,observedAt:now(),data,toolBudget:{limit:projectChatToolLimit,used:calls,remaining:projectChatToolLimit-calls},timeBudget:timeBudget()},raw=canonical(observation);bytes+=Buffer.byteLength(raw);
        if(Buffer.byteLength(raw)>128*1024||bytes>512*1024)throw new Error('project_chat_material_limit');await check();before?.();const observationId=hash(raw);observations.push({id:observationId,tool:p.tool,observation});save(join(directory,'observations.json'),observations);
        return {success:true,contentItems:[{type:'inputText',text:JSON.stringify({observationId,...observation})}]};
      }};
      await privateDirectory(directory,true);
      save(join(directory,'observations.json'),observations);
      save(join(directory,'request.json'),{requestId:id,conversationId:row.conversation,candidate,input,system:prompt.system,config:runtimeConfig,...(aiSelection?{aiSelection}:{}),historyTransfer:'complete_saved_history_new_native_context'});
      await check();
      // Account/read and ordinary rate-limit observations are captured by the
      // native executor immediately before input. No stale evidence is dated anew.
      const allowedStop=(request:{action:string;id:string})=>request.action==='interrupt'&&(active.stop&&request.id==='stop-'+id||active.timedOut&&request.id==='timeout-'+id);
      active.session=await BoundedCodexSession.start({executable:runtimeConfig.codexExecutable,...(aiSelection?{aiModel:modelChoice(aiSelection)}:{}),directory:native,operation:directory,candidate,role:'secretary',projectSecretary:true,...(work?{projectSecretaryWork:true as const}:{}),system:prompt.system,inputManifestSha256:hash(canonical(input)),scopeSource:'User-selected GitHub repository '+scope.repository.id,arrangementSource:work?'Project work secretary; coordinate only this saved user-selected approved work; new native context':'Project work secretary; read only; saved history passed into a new native context',disabledMcpServers:this.config.disabledMcpServers,allowedInstructionSources:this.config.allowedInstructionSources,timeoutMs:waitLimitMs,executionKind:this.config.executionKind,beforeTurn:check,beforeSendSync:()=>{checkStopped();firstInputPreparing=true;},afterTurnStarted:()=>{turnStartedAt=performance.now();},gate,control:{beforeControl:async request=>{if(!allowedStop(request))throw new Error('project_chat_control_not_allowed');},beforeControlSendSync:(request,send)=>{if(!allowedStop(request))throw new Error('project_chat_control_not_allowed');send();}}});
      await check();this.db.prepare("UPDATE messages SET phase='running' WHERE id=?").run(id);await active.session.turn(canonical(input),candidate,projectSecretarySchema);await this.closeNative(active);await this.complete(id);
    }catch(e){
      let cleanupRecordProblem:string|null=null;
      if(reason(e)==='executor_wait_timeout'&&active.session){
        active.timedOut=true;
        try{save(join(directory,'timeout-stop-request.json'),{at:now(),requestId:id,source:'configured_wait_limit',timeoutMs:this.config.timeoutMs,automaticResend:false});}
        catch{cleanupRecordProblem='timeout_record_unavailable';}
        finally{await this.stopNative(id,active,'timeout').catch(()=>{});}
      }
      const closed=await this.closeNative(active).then(()=>true,()=>false);try{await this.complete(id);return;}catch{}
      const current=this.db.prepare('SELECT phase,owner FROM messages WHERE id=?').get(id) as Row;
      const unstarted=current.phase==='registered'&&!await exists(native);let ended=unstarted;
      if(!ended)try{const original=JSON.parse((await regular(join(native,'process.json'),4096)).toString());ended=exactKeys(original,['pid','status'])&&Number.isSafeInteger(original.pid)&&original.pid>0&&original.status==='spawn_attempted'&&!alive(original.pid);}catch{ended=false;}
      const hasDirectory=await exists(directory);
      const outcome=(status:string)=>({status,nativeProcessState:unstarted?'not_started':ended?'ended':'unknown',invocationOutcome:active.stop?'stop_requested':active.timedOut?'timeout':'error',reason:reason(e),...(cleanupRecordProblem?{cleanupRecordProblem}:{}),automaticResend:false});
      if(fromQueue&&preInputOutage&&e===preInputOutage&&closed&&ended&&
        current.owner===this.owner&&['registered','running'].includes(current.phase)&&
        !await exists(join(native,'turn-1-intent.json'))&&!active.stop&&this.accepting){
        let preserved=!hasDirectory,moveRegistered=false;
        if(hasDirectory)try{
          // Preserve the unsent attempt before making the same request eligible again.
          save(join(directory,'outcome.json'),outcome('queued'));
          const archive=randomUUID(),files=await this.unstartedAttempt(directory,!unstarted);
          const move={archive,owner:this.owner,problem:reason(e),ended:!unstarted,files};
          this.db.prepare('INSERT INTO unstarted_attempt_moves VALUES(?,?)').run(id,canonical(move));
          moveRegistered=true;
          renameSync(directory,directory+'.unstarted-'+archive);
          preserved=true;
        }catch{/* Keep the original capture and settle as a failure if it cannot be preserved. */}
        if(preserved){
          this.requeue(id,this.owner,reason(e));
          return;
        }
        if(moveRegistered)return;
      }
      const phase=!ended?'unknown':active.stop?'interrupted':'failed';
      this.db.prepare('UPDATE messages SET phase=?,problem=?,finished_at=? WHERE id=?').run(phase,reason(e),now(),id);
      if(hasDirectory)save(join(directory,'outcome.json'),outcome(phase));
    }
  }
  private async verified(id:string){
    const directory=this.directory(id),request=JSON.parse((await regular(join(directory,'request.json'),1024*1024)).toString()),parsed=await readRepairSession(join(directory,'native'));
    if(parsed.binding.run!==directory||parsed.binding.role!=='secretary'||canonical(parsed.binding.candidate)!==canonical(request.candidate)||parsed.binding.inputManifestSha256!==hash(canonical(request.input))||parsed.turns.length!==1||!parsed.turns[0]?.final)throw new Error('project_chat_original_mismatch');
    const sent=(await regular(join(directory,'native','stdin.ndjson'),16*1024*1024)).toString().trim().split('\n').map(l=>JSON.parse(l)),turns=sent.filter(m=>m.method==='turn/start');
    if(turns.length!==1||!isSecretaryOutputSchema(turns[0]?.params?.outputSchema))throw new Error('project_chat_original_mismatch');
    const row=this.db.prepare('SELECT * FROM messages WHERE id=?').get(id) as Row;if(!row||request.requestId!==id||request.conversationId!==row.conversation||request.input.question!==row.question||request.candidate.conversationId!==row.conversation)throw new Error('project_chat_request_changed');
    const c=this.db.prepare('SELECT * FROM conversations WHERE id=?').get(row.conversation) as Row;if(request.candidate.projectId!==c.repository||request.candidate.accountId!==c.account)throw new Error('project_chat_original_mismatch');
    const answer=JSON.parse(parsed.turns[0].final.text),observations=JSON.parse((await regular(join(directory,'observations.json'),1024*1024)).toString()) as Row[];
    if(!exactKeys(answer,['candidateH','report','observationIds'])||answer.candidateH!==request.candidate.H||typeof answer.report!=='string'||!answer.report.trim()||Buffer.byteLength(answer.report)>256*1024||!Array.isArray(answer.observationIds)||!answer.observationIds.length||answer.observationIds.some((id:unknown)=>!observations.some(o=>o.id===id)))throw new Error('project_chat_answer_unverified');
    const pairs=JSON.parse((await regular(join(directory,'native','reconciled-tools.json'),2*1024*1024)).toString()) as Row[];
    for(const o of observations){if(hash(canonical(o.observation))!==o.id)throw new Error('project_chat_observation_changed');if(o.tool==='initial_project_context'){const {observationId,...initial}=request.input.initialObservation;if(o.id!==observationId||canonical(o.observation)!==canonical(initial))throw new Error('project_chat_observation_changed');}else if(!pairs.some(p=>p.response?.result?.contentItems?.[0]?.text===JSON.stringify({observationId:o.id,...o.observation})))throw new Error('project_chat_observation_changed');}
    let aiExecution:any;
    if(request.aiSelection){const choice=modelChoice(request.aiSelection),received=(await regular(join(directory,'native','stdout.ndjson'),16*1024*1024)).toString().trim().split('\n').map(l=>JSON.parse(l));capturedCodexModels(sent,received,choice);const start=sent.find(m=>m.method==='thread/start'),thread=received.find(m=>m.id===start?.id&&!m.method)?.result;checkCodexSelected(thread,choice);const turn=turns[0];for(const [k,v] of Object.entries(codexTurnChoice(choice)))if(turn?.params[k]!==v)throw new Error('ai_selected_model_not_applied');aiExecution={selection:request.aiSelection,actualModel:thread.model,actualEffort:thread.reasoningEffort};}
    const receipt={sessionId:parsed.binding.sessionId,turnId:parsed.binding.turnIds[0],executionKind:parsed.binding.sourceKind,reportSha256:hash(answer.report),observationIds:answer.observationIds,observations:observations.filter(o=>answer.observationIds.includes(o.id)),continuation:'saved_history_in_new_native_context',modelExplanationIsNotApproval:true,...(aiExecution?{aiExecution}:{})};
    return {report:answer.report,receipt};
  }
  private async complete(id:string){const result=await this.verified(id);save(join(this.directory(id),'answer.json'),result);this.db.prepare("UPDATE messages SET phase='completed',finished_at=COALESCE(finished_at,?),problem=NULL,report=?,receipt=? WHERE id=?").run(now(),result.report,canonical(result.receipt),id);}

  private async closeNative(active:Active){
    // Stop and execute must wait for the same process and capture cleanup.
    if(active.session)await (active.closePromise??=active.session.close());
  }
  private async stopNative(id:string,active:Active,cause:'user'|'timeout'='user'){
    const state=active.session?.controlState();if(state?.currentTurnActive)await active.session!.control({id:(cause==='timeout'?'timeout-':'stop-')+id,action:'interrupt',threadId:state.threadId!,sessionId:state.sessionId!,turnId:state.turnId!,input:null}).catch(()=>{});
    await this.closeNative(active);
  }
  async stopSelected(accountId:number,repositoryId:number,id:string,withdrawQueued=false){
    if(!chatId(id)||!Number.isSafeInteger(accountId)||!Number.isSafeInteger(repositoryId))throw new Error('project_chat_id_invalid');
    const row=this.db.prepare('SELECT messages.*,conversations.account,conversations.repository,conversations.node_id FROM messages JOIN conversations ON conversations.id=messages.conversation WHERE messages.id=?').get(id) as Row|undefined;
    if(!row||row.account!==accountId||row.repository!==repositoryId)throw new Error('project_chat_outside_project');
    if(withdrawQueued||row.phase==='queued'){
      const cancelled=this.db.prepare("UPDATE messages SET phase='interrupted',finished_at=?,problem='project_chat_queued_cancelled' WHERE id=? AND phase='queued'").run(now(),id).changes===1;
      if(!cancelled&&withdrawQueued){
        const current=this.db.prepare('SELECT phase,problem FROM messages WHERE id=?').get(id) as Row;
        if(current.phase==='interrupted'&&current.problem==='project_chat_queued_cancelled')return {requestId:id,stopRequested:true,stopRecordSaved:true,newModelInputs:0};
        throw new Error('project_chat_withdrawal_state_changed');
      }
      if(cancelled){
        this.waiting.delete(id);
        this.processWaiting({account:{id:accountId},repository:{id:repositoryId,nodeId:row.node_id}});
      }
      return {requestId:id,stopRequested:cancelled,stopRecordSaved:cancelled,newModelInputs:0};
    }
    const active=this.active.get(id);if(!active){await this.recover(row);return {requestId:id,stopRequested:false,newModelInputs:0};}
    active.stop=true;let stopRecordSaved=false;
    try{this.db.prepare("UPDATE messages SET problem='project_chat_user_stop_requested' WHERE id=?").run(id);if(await exists(this.directory(id))){save(join(this.directory(id),'stop-request.json'),{at:now(),requestId:id,source:'explicit_user_stop'});stopRecordSaved=true;}}
    catch{/* Explanatory record failure must never bypass owned cleanup. */}
    finally{await this.stopNative(id,active).catch(()=>{});}
    return {requestId:id,stopRequested:true,stopRecordSaved,newModelInputs:0};
  }
  async drain(){this.accepting=false;for(const a of this.active.values())a.stop=true;await Promise.allSettled([...this.active].map(([id,a])=>this.stopNative(id,a)));await Promise.allSettled([...this.active.values()].map(a=>a.promise));await Promise.allSettled(this.supplementAdmissions.values());this.db.close();}

}
