import type { DatabaseSync } from 'node:sqlite';
import { hash } from './snapshot.js';
import { eventKey,parseEventProfile } from './event-contract.js';
import { eventMaterialHash,materialProjection } from './event-source.js';
import {canonical} from './comparison.js';
import type { Candidate } from './contract.js';

type Row=Record<string,any>;
export const eventStateKey=(repository:string,pr:number)=>'event-source:'+eventKey(repository,pr);
const legacyMembersSql=`SELECT CASE WHEN json_type(p.summary,'$.composition')='object' THEN json_extract(member.value,'$.candidate') ELSE i.candidate END AS candidate FROM items i JOIN packets p ON p.id=NEW.packet JOIN json_each(CASE WHEN json_type(p.summary,'$.composition')='object' THEN json_extract(p.summary,'$.composition.subject.members') ELSE '[{}]' END) member WHERE i.id=NEW.item`;
const membersSql=legacyMembersSql.replace('END AS candidate FROM','END AS candidate,i.latest_source_observation AS latest_source_observation FROM')+` AND NOT EXISTS(SELECT 1 FROM json_each(json_extract(p.summary,'$.composition.subject.members')) newer WHERE newer.key>member.key AND json_extract(newer.value,'$.candidate.pr')=json_extract(member.value,'$.candidate.pr'))`;
const legacyFreshnessSql=`julianday(json_extract(m.value,'$.lastGoodAt'))<julianday(json_extract(c.candidate,'$.observedAt'))`;
const freshnessSql=`COALESCE(julianday(json_extract(m.value,'$.lastGoodAt')),0)<max(COALESCE(julianday(json_extract(c.candidate,'$.observedAt')),0),COALESCE(julianday(c.latest_source_observation),0))`;
const monitoredSql=`EXISTS(SELECT 1 FROM (${membersSql}) c JOIN meta m ON m.key='event-source:'||lower(json_extract(c.candidate,'$.repository'))||'#'||json_extract(c.candidate,'$.pr'))`;
const ordinaryInvalidSql=`EXISTS(SELECT 1 FROM (${membersSql}) c JOIN meta m ON m.key='event-source:'||lower(json_extract(c.candidate,'$.repository'))||'#'||json_extract(c.candidate,'$.pr') WHERE json_extract(m.value,'$.complete') IS NOT 1 OR json_extract(m.value,'$.candidate.H') IS NOT json_extract(c.candidate,'$.H') OR json_extract(m.value,'$.candidate.B') IS NOT json_extract(c.candidate,'$.B') OR json_extract(m.value,'$.candidate.targetRef') IS NOT json_extract(c.candidate,'$.targetRef') OR json_extract(m.value,'$.candidate.state') IS NOT 'open' OR COALESCE(julianday(json_extract(m.value,'$.validUntilAt')),0)<julianday('now') OR ${freshnessSql} OR json_extract(m.value,'$.bindings."'||NEW.item||'"') IS NOT NEW.packet)`;
// A closed PR's target tip is no longer the first parent of the tested
// merge. Match the verified receipt instead of rebinding it as an open PR.
const actualSql=`EXISTS(SELECT 1 FROM packets WHERE id=NEW.packet AND item=NEW.item AND json_type(summary,'$.actualMerge')='object')`;
const actualInvalidSql=`EXISTS(SELECT 1 FROM (${membersSql}) c JOIN meta m ON m.key='event-source:'||lower(json_extract(c.candidate,'$.repository'))||'#'||json_extract(c.candidate,'$.pr')
  JOIN packets p ON p.id=NEW.packet LEFT JOIN blobs b ON b.hash=json_extract(p.summary,'$.actualMerge.referenceSha256')
  LEFT JOIN blobs source ON source.hash=json_extract(m.value,'$.projectionSha256')
  WHERE json_extract(m.value,'$.complete') IS NOT 1 OR COALESCE(julianday(json_extract(m.value,'$.validUntilAt')),0)<julianday('now')
    OR ${freshnessSql} OR COALESCE(NOT (json_extract(m.value,'$.candidate.state')='closed'
    AND json_extract(m.value,'$.candidate.repositoryId')=json_extract(CAST(b.bytes AS TEXT),'$.binding.repositoryId')
    AND json_extract(m.value,'$.candidate.pr')=json_extract(CAST(b.bytes AS TEXT),'$.binding.pr')
    AND lower(json_extract(c.candidate,'$.repository'))=lower(json_extract(CAST(b.bytes AS TEXT),'$.binding.repository'))
    AND json_extract(m.value,'$.candidate.H')=json_extract(c.candidate,'$.H')
    AND json_extract(CAST(b.bytes AS TEXT),'$.actual.actualHead')=json_extract(c.candidate,'$.H')
    AND json_extract(CAST(b.bytes AS TEXT),'$.actual.actualBase')=json_extract(c.candidate,'$.B')
    AND json_extract(m.value,'$.candidate.targetRef')=json_extract(c.candidate,'$.targetRef')
    AND json_extract(CAST(b.bytes AS TEXT),'$.actual.target')=json_extract(c.candidate,'$.targetRef')
    AND (SELECT COUNT(*) FROM json_each(CAST(source.bytes AS TEXT),'$.records') r
      JOIN blobs pr ON pr.hash=json_extract(r.value,'$.sha256')
      WHERE json_extract(r.value,'$.kind')='pr' AND json_extract(r.value,'$.status')=200
        AND json_extract(CAST(pr.bytes AS TEXT),'$.number')=json_extract(CAST(b.bytes AS TEXT),'$.binding.pr')
        AND json_extract(CAST(pr.bytes AS TEXT),'$.base.repo.id')=json_extract(CAST(b.bytes AS TEXT),'$.binding.repositoryId')
        AND lower(json_extract(CAST(pr.bytes AS TEXT),'$.base.repo.full_name'))=lower(json_extract(c.candidate,'$.repository'))
        AND json_extract(CAST(pr.bytes AS TEXT),'$.head.sha')=json_extract(c.candidate,'$.H')
        AND json_extract(CAST(pr.bytes AS TEXT),'$.base.ref')=json_extract(c.candidate,'$.targetRef')
        AND json_extract(CAST(pr.bytes AS TEXT),'$.state')='closed' AND json_extract(CAST(pr.bytes AS TEXT),'$.merged')=1
        AND json_extract(CAST(pr.bytes AS TEXT),'$.merge_commit_sha')=json_extract(CAST(b.bytes AS TEXT),'$.actual.mergeCommit'))=2),1))`;
const invalidSql=`(CASE WHEN ${actualSql} THEN ${actualInvalidSql} ELSE ${ordinaryInvalidSql} END)`;
export const eventGuards=[
  {name:'event_new_operation_guard',sql:`CREATE TRIGGER event_new_operation_guard BEFORE INSERT ON operations WHEN NEW.status='running' AND ${invalidSql} BEGIN SELECT RAISE(ABORT,'current_event_source_and_material_required'); END`},
  {name:'event_new_stage_guard',sql:`CREATE TRIGGER event_new_stage_guard BEFORE UPDATE ON operations WHEN ((NEW.status IN ('receiving','repairing','merging') AND OLD.status!=NEW.status) OR NEW.status='receiving' AND json_extract(NEW.result,'$.receiver.phase')='dispatch_registered' AND json_extract(OLD.result,'$.receiver.phase') IS NOT 'dispatch_registered' OR NEW.status='merging' AND json_array_length(json_extract(NEW.result,'$.merge.attempts'))>COALESCE(json_array_length(json_extract(OLD.result,'$.merge.attempts')),0)) AND ${invalidSql} BEGIN SELECT RAISE(ABORT,'current_event_source_and_material_required'); END`},
  {name:'event_receiver_input_guard',sql:`CREATE TRIGGER event_receiver_input_guard BEFORE UPDATE ON operations WHEN NEW.status='receiving' AND ${monitoredSql} AND json_extract(NEW.result,'$.receiver.eventSourcePacket') IS NOT NEW.packet BEGIN SELECT RAISE(ABORT,'receiver_event_source_binding_required'); END`},
  {name:'event_material_lineage_guard',sql:`CREATE TRIGGER event_material_lineage_guard BEFORE INSERT ON packets WHEN json_type(NEW.summary,'$.eventSources') IS NOT 'array' AND EXISTS(SELECT 1 FROM items JOIN packets ON packets.id=items.current_packet WHERE items.id=NEW.item AND json_type(packets.summary,'$.eventSources')='array') BEGIN SELECT RAISE(ABORT,'event_material_lineage_required'); END`},
];
export const previousEventGuards=eventGuards.map(g=>({...g,sql:g.sql.replace(invalidSql,ordinaryInvalidSql)}));
export const legacyEventGuards=previousEventGuards.map(g=>({...g,sql:g.sql.replaceAll(membersSql,legacyMembersSql).replaceAll(freshnessSql,legacyFreshnessSql)}));
export function eventGuardsPresent(db:DatabaseSync,guards=eventGuards){return guards.every(g=>(db.prepare('SELECT sql FROM sqlite_schema WHERE name=?').get(g.name) as Row)?.sql===g.sql);}
export function upgradeActualMergeEventGuards(db:DatabaseSync){
  if(!eventGuardsPresent(db,previousEventGuards))return false;
  for(const guard of eventGuards){
    if(previousEventGuards.find(old=>old.name===guard.name)?.sql===guard.sql)continue;
    db.exec(`DROP TRIGGER ${guard.name};`+guard.sql);
  }
  return true;
}
export function effectiveEventCandidate(c:Candidate,watermark:string|null):Candidate{return {...c,observedAt:watermark&&(!c.observedAt||watermark>c.observedAt)?watermark:c.observedAt};}
function bytes(db:DatabaseSync,sha:string){const row=db.prepare('SELECT bytes FROM blobs WHERE hash=?').get(sha) as Row,b=row&&Buffer.from(row.bytes);if(!b||hash(b)!==sha)throw new Error('event_original_missing_or_changed');return b;}
export function currentEventSource(db:DatabaseSync,c:Pick<Candidate,'repository'|'pr'|'H'|'B'|'targetRef'>&Partial<Pick<Candidate,'observedAt'>>,item?:string,packet?:number):Row{
  const profileRef=(db.prepare("SELECT value FROM meta WHERE key='bounded_event_source_profile'").get() as Row)?.value;
  try{
    let p=profileRef?parseEventProfile(bytes(db,profileRef)):null;if(!p||p.repository.toLowerCase()!==c.repository.toLowerCase()||!p.prs.includes(c.pr)){
      const collected=db.prepare('SELECT value FROM meta WHERE key=?').get('bounded_collected_source_profile:'+eventKey(c.repository,c.pr)) as Row|undefined;if(!collected)return {registered:false,current:true,materialBound:true};p=parseEventProfile(bytes(db,collected.value));if(p.repository.toLowerCase()!==c.repository.toLowerCase()||!p.prs.includes(c.pr))throw new Error('collected_source_profile_changed');
    }
    const selected=item&&packet?db.prepare("SELECT json_extract(summary,'$.actualMerge.referenceSha256') AS reference FROM packets WHERE id=? AND item=? AND json_type(summary,'$.actualMerge')='object'").get(packet,item) as Row|undefined:undefined;
    if(!eventGuardsPresent(db)&&(!eventGuardsPresent(db,previousEventGuards)||selected))throw new Error('event_storage_guards_missing');
    const row=db.prepare('SELECT value FROM meta WHERE key=?').get(eventStateKey(c.repository,c.pr)) as Row,s=row&&JSON.parse(row.value);if(!s)throw new Error('event_subject_state_missing');
    const index=s.projectionSha256?JSON.parse(bytes(db,s.projectionSha256).toString()):null;
    if(index)for(const r of index.records)if(bytes(db,r.sha256).length!==r.bytes)throw new Error('event_capture_length_changed');
    const observed=s.candidate;
    let matches=observed?.state==='open'&&observed.B===c.B, bound=item&&packet&&s.bindings?.[item]===packet;
    if(selected){
      const receipt=JSON.parse(bytes(db,selected.reference).toString()),{binding,actual}=receipt;
      const pulls=(index?.records??[]).filter((record:Row)=>record.kind==='pr');
      matches=receipt.kind==='tongxu-actual-merge-validation'&&binding.repository.toLowerCase()===c.repository.toLowerCase()&&
        binding.repositoryId===p.repositoryId&&binding.pr===c.pr&&actual.actualBase===c.B&&actual.actualHead===c.H&&actual.target===c.targetRef&&
        observed?.state==='closed'&&observed.repositoryId===binding.repositoryId&&observed.pr===binding.pr&&
        pulls.length===2&&pulls.every((record:Row)=>{
          const pr=JSON.parse(bytes(db,record.sha256).toString());
          return record.status===200&&pr.number===binding.pr&&pr.base?.repo?.id===binding.repositoryId&&
            pr.base.repo.full_name?.toLowerCase()===c.repository.toLowerCase()&&pr.head?.sha===c.H&&pr.base.ref===c.targetRef&&
            pr.state==='closed'&&pr.merged===true&&pr.merge_commit_sha===actual.mergeCommit;
        });
      bound=true;
    }
    const same=index?.result.complete===true&&index.profileSha256===hash(canonical(p))&&
      canonical(index.result.candidate)===canonical(observed)&&matches&&observed.H===c.H&&observed.targetRef===c.targetRef&&
      (!c.observedAt||Date.parse(index.observedAt)>=Date.parse(c.observedAt));
    const current=s.complete===true&&same&&Date.parse(s.validUntilAt)>=Date.now();
    // Only the already bound, unchanged candidate can wait for a fresh
    // observation. A partial response that shows target movement also fences it.
    let observationPending=false;
    if(!current&&bound&&!selected&&s.lastGoodProjectionSha256&&Number.isFinite(Date.parse(s.validUntilAt))){
      const previous=JSON.parse(bytes(db,s.lastGoodProjectionSha256).toString()),last=previous.result.candidate;
      const priorMatches=previous.profileSha256===hash(canonical(p))&&previous.result.complete&&last?.state==='open'&&
        last.H===c.H&&last.B===c.B&&last.targetRef===c.targetRef&&
        (!c.observedAt||Date.parse(previous.observedAt)>=Date.parse(c.observedAt));
      const partial=s.complete===false&&index?.result.complete===false&&index.profileSha256===previous.profileSha256&&
        index.records.every((entry:Row)=>{
          if(!['pr','target'].includes(entry.kind))return true;
          if(entry.status!==200)return entry.status>=500;
          const value=JSON.parse(bytes(db,entry.sha256).toString());
          return entry.kind==='pr'?value.state==='open'&&value.head?.sha===c.H&&value.base?.ref===c.targetRef&&
            value.number===c.pr&&value.base?.repo?.id===p.repositoryId:value.object?.sha===c.B;
        });
      observationPending=!!priorMatches&&(same&&s.projectionSha256===s.lastGoodProjectionSha256||partial);
    }
    return {registered:true,current:Boolean(current),materialBound:Boolean(current&&bound),...(observationPending?{observationPending:true}:{}),state:s,index,profile:p,reason:!s.complete?'source_unavailable_or_not_observed':!current?'source_candidate_changed_or_expired':item&&packet&&!bound?'new_source_material_requires_binding':null};
  }catch(e){return {registered:true,current:false,materialBound:false,reason:e instanceof Error?e.message:'event_source_unknown'};}
}
/** Derive the comparison baseline from intact original W1 responses, never
 * from a human-readable summary or a caller's "already reviewed" boolean. */
export function packetSourceMaterial(db:DatabaseSync,manifest:Row,knownPublished:Array<{id:number;bodySha256:string}>):string|null{
  try{
    const round=manifest.rounds.at(-1);if(!round?.current||round.gaps.length||['pr','pr_comments','review_comments','reviews'].some(k=>round.coverage[k]?.state!=='complete'))return null;
    const artifacts=manifest.artifacts.filter((r:Row)=>r.round===round.number&&r.status===200),values=(kind:string)=>{
      const refs=artifacts.filter((r:Row)=>r.kind===kind).sort((a:Row,b:Row)=>(a.page??0)-(b.page??0));
      if(!refs.length||refs.length!==round.coverage[kind].pages||kind!=='pr'&&refs.some((r:Row,i:number)=>r.page!==i+1))throw new Error('w1_source_pages_unknown');
      const result=refs.map((r:Row)=>JSON.parse(bytes(db,r.sha256).toString()));if((kind==='pr'?result.length:result.flat().length)!==round.coverage[kind].records)throw new Error('w1_source_count_unknown');return result;
    };
    const pr=values('pr');if(pr.length!==1)return null;
    return eventMaterialHash(materialProjection(pr[0],values('pr_comments').flat(),values('review_comments').flat(),values('reviews').flat(),knownPublished));
  }catch{return null;}
}
export function storedEventMaterial(db:DatabaseSync,reference:Row):Row{
  const index=JSON.parse(bytes(db,reference.projectionSha256).toString());
  if(!index.result.complete||eventMaterialHash(index.result.semantic)!==reference.materialSha256||index.result.candidate?.pr!==reference.pr)throw new Error('stored_event_material_binding_changed');
  return {pr:reference.pr,projectionSha256:reference.projectionSha256,materialSha256:reference.materialSha256,profileSha256:index.profileSha256,observedAt:index.observedAt,candidate:index.result.candidate,
    originals:index.records.filter((r:Row)=>['pr','comments','inline','reviews'].includes(r.kind)).map((r:Row)=>{const raw=bytes(db,r.sha256);if(raw.length!==r.bytes)throw new Error('event_capture_length_changed');return {kind:r.kind,endpoint:r.endpoint,status:r.status,sha256:r.sha256,text:new TextDecoder('utf8',{fatal:true}).decode(raw)};})};
}
