import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import { emptyCoverage, now, shaPattern, validBranchRef } from './contract.js';
import type { Candidate, GitReader, Response, Round, Source, Transport } from './contract.js';
import { Snapshot, hash } from './snapshot.js';
import { readGit } from './git.js';
import { renderHandoff, renderSummary } from './handoff.js';

type RecordValue = Record<string, any>;
const pageSize = 100;
const pullCommitCap = 250;
class Gap extends Error {}
const errorCode = (e: unknown) => e instanceof Error && /^[a-z0-9_]+$/.test(e.message) ? e.message : 'request_or_local_operation_failed';
function object(value: unknown): RecordValue {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Gap('invalid_response_object');
  return value;
}
function candidate(value: RecordValue, repository: string, pr: number): Candidate {
  if (value.number !== pr || value.base?.repo?.full_name?.toLowerCase() !== repository.toLowerCase() || !shaPattern.test(value.head?.sha) || !shaPattern.test(value.base?.sha) || !validBranchRef(value.base?.ref)) throw new Gap('invalid_candidate_metadata');
  return { repository, pr, H: value.head.sha, B: value.base.sha, targetRef: value.base.ref, mergeBase: null, observedAt: now() };
}
function same(a: Candidate, b: Candidate): boolean { return a.H === b.H && a.B === b.B && a.targetRef === b.targetRef; }
function recordId(item: RecordValue, kind: string): string {
  const id = kind === 'files' ? item.filename : kind === 'commits' ? item.sha : item.id;
  if (!(typeof id === 'string' && id.length > 0) && !(typeof id === 'number' && Number.isSafeInteger(id))) throw new Gap('missing_stable_id');
  if (kind === 'commits' && !shaPattern.test(String(id))) throw new Gap('invalid_commit_sha');
  return String(id);
}
function source(item: RecordValue, id: string, artifact: string): Source {
  const body = typeof item.body === 'string' ? item.body : typeof item.commit?.message === 'string' ? item.commit.message : '';
  return { id, body, bodyHash: hash(body), url: typeof item.html_url === 'string' ? item.html_url : null, account: typeof item.user?.login === 'string' ? item.user.login : null, createdAt: typeof item.created_at === 'string' ? item.created_at : null, updatedAt: typeof item.updated_at === 'string' ? item.updated_at : null, replyTo: item.in_reply_to_id ?? null, artifact };
}
function count(value: unknown): number | undefined { return Number.isSafeInteger(value) && Number(value) >= 0 ? Number(value) : undefined; }

function fixedCommitComparison(candidate: Candidate, total: number) {
  const { repository, B, H, mergeBase } = candidate;
  const endpoint = `repos/${repository}/compare/${B}...${H}`;
  const url = `https://api.github.com/${endpoint}`.toLowerCase();
  const ahead = mergeBase === B;
  let behind: number | undefined;
  return { endpoint, total, readPage(value: unknown) {
    const data = object(value), pageBehind = count(data.behind_by);
    if (typeof data.url !== 'string' || data.url.toLowerCase() !== url || data.base_commit?.sha !== B ||
        data.merge_base_commit?.sha !== mergeBase || data.total_commits !== total || data.ahead_by !== total ||
        data.status !== (ahead ? 'ahead' : 'diverged') || pageBehind === undefined || (pageBehind === 0) !== ahead ||
        (behind !== undefined && behind !== pageBehind)) throw new Gap('compare_commit_metadata_mismatch');
    behind = pageBehind;
    return data.commits;
  } };
}

type ListOptions = { expected?: number; platformCap?: number; comparison?: ReturnType<typeof fixedCommitComparison> };

export async function collect(snapshot: Snapshot, transport: Transport, gitReader: GitReader = readGit): Promise<number> {
  const m = snapshot.manifest;
  const round: Round = { number: m.rounds.length + 1, startedAt: now(), coverage: {}, sources: [], notes: [], gaps: [], limitations: ['observations_are_not_an_atomic_github_snapshot'], current: false };
  m.rounds.push(round);
  const prefix = `repos/${m.repository}`;
  const gap = (code: string) => { if (!round.gaps.includes(code)) round.gaps.push(code); };
  const coverage = (key: string) => round.coverage[key] ??= emptyCoverage();
  const finish = async () => {
    round.notes = m.context.map(note => ({ ...note, binding: round.sources.some(s => s.id === note.sourceId && s.bodyHash === note.sourceBodyHash) ? 'verified' : round.sources.some(s => s.id === note.sourceId) ? 'stale' : 'unverified' }));
    for (const note of round.notes) if (note.binding !== 'verified') gap(`context_${note.binding}`);
    round.finishedAt = now();
    await snapshot.save();
    await snapshot.atomic('handoff.md', renderHandoff(m));
    await snapshot.atomic('summary.md', renderSummary(m));
    return round.gaps.length === 0 && round.current ? 0 : 2;
  };
  const request = async (endpoint: string, key: string, page?: number): Promise<{ data: unknown; path: string; response: Response }> => {
    for (let attempt = 0; attempt <= 2; attempt++) {
      const response = await transport.get(endpoint);
      const artifact = await snapshot.artifact(response.body, { kind: key, round: round.number, retrievedAt: now(), endpoint, page, provenance: response.provenance, headers: response.headers, status: response.status });
      if (response.provenance === 'connector-json-no-http-headers' && !round.limitations.includes('connector_json_is_not_http_wire_bytes_headers_unavailable')) round.limitations.push('connector_json_is_not_http_wire_bytes_headers_unavailable');
      await snapshot.save();
      if (response.status >= 200 && response.status < 300) {
        try { return { data: JSON.parse(response.body), path: artifact.path, response }; } catch { throw new Gap('invalid_json_response'); }
      }
      const retry = [429, 502, 503, 504].includes(response.status) || (response.status === 403 && response.headers['x-ratelimit-remaining'] === '0');
      const rawWait = response.headers['retry-after'];
      const seconds = rawWait === undefined ? 0.1 : /^\d+$/.test(rawWait) ? Number(rawWait) : Math.max(0, (Date.parse(rawWait) - Date.now()) / 1000);
      // A long rate wait is a recovery point, not a loop or a new identity.
      if (!retry || attempt === 2 || !Number.isFinite(seconds) || seconds > 2) throw new Gap(`http_${response.status}`);
      await delay(seconds * 1000);
    }
    throw new Gap('retry_exhausted');
  };
  const single = async (endpoint: string, key: string, sourceId?: string): Promise<RecordValue | null> => {
    const c = coverage(key);
    try {
      const result = await request(endpoint, key);
      const data = object(result.data);
      if (!Number.isSafeInteger(data.id) || data.number !== Number(endpoint.split('/').at(-1)) || typeof data.updated_at !== 'string' || !('body' in data)) throw new Gap('incomplete_object_metadata');
      if (sourceId) round.sources.push(source(data, sourceId, result.path));
      Object.assign(c, { state: 'complete', pages: 1, records: 1, ids: [String(data.id)], nextPage: null, termination: 'single_object' });
      return data;
    } catch (e) { c.errors.push(errorCode(e)); c.termination = 'failed'; gap(`${key}_incomplete`); return null; }
    finally { await snapshot.save(); }
  };
  const checkPageLink = (href: string, endpoint: string, page: number) => {
    const url = new URL(href);
    const numericPath = repositoryId === undefined ? null : `/repositories/${repositoryId}${endpoint.slice(prefix.length)}`;
    if (url.origin !== 'https://api.github.com' || url.username || url.password || url.hash ||
        (url.pathname !== `/${endpoint}` && url.pathname !== numericPath) || url.searchParams.size !== 2 ||
        url.searchParams.get('per_page') !== String(pageSize) || url.searchParams.get('page') !== String(page)) throw new Gap('invalid_next_page_link');
  };
  const list = async (endpoint: string, key: string, kind: string, { expected, platformCap, comparison }: ListOptions = {}) => {
    const c = coverage(key);
    const items = new Map<string, { item: RecordValue; digest: string; artifact: string }>();
    let fullPrecedingPages = true, endedAtCap = false;
    try {
      for (let page = 1; page <= 100; page++) {
        c.nextPage = page;
        const result = await request(`${endpoint}?per_page=${pageSize}&page=${page}`, key, page);
        const records = comparison ? comparison.readPage(result.data) : result.data;
        if (!Array.isArray(records) || records.length > pageSize) throw new Gap('invalid_list_response');
        if (comparison && records.length !== Math.min(pageSize, comparison.total - (page - 1) * pageSize))
          throw new Gap('compare_commit_page_count_mismatch');
        for (const value of records) {
          const item = object(value);
          const id = recordId(item, kind);
          const digest = hash(JSON.stringify(item));
          const previous = items.get(id);
          // Even identical overlap may hide a shifted page. Do not silently deduplicate into complete.
          if (previous) throw new Gap(previous.digest === digest ? 'pagination_overlap' : 'record_changed_during_collection');
          items.set(id, { item, digest, artifact: result.path });
          if (!comparison) round.sources.push(source(item, `${kind}:${id}`, result.path));
        }
        c.pages++; c.records = items.size; c.ids = [...items.keys()]; c.state = 'partial';
        const link = result.response.headers.link;
        let next = link && /<([^>]+)>;\s*rel="next"/.exec(link)?.[1];
        if (comparison && link !== undefined) {
          const pages: Record<string, number> = { first: 1, prev: page - 1, next: page + 1, last: Math.ceil(comparison.total / pageSize) };
          const relations = new Set<string>();
          for (const part of link.split(',')) {
            const match = /^\s*<([^>]+)>\s*;\s*rel="(first|prev|next|last)"\s*$/.exec(part);
            if (!match || relations.has(match[2]!) || pages[match[2]!]! < 1) throw new Gap('invalid_next_page_link');
            checkPageLink(match[1]!, endpoint, pages[match[2]!]!);
            relations.add(match[2]!);
            if (match[2] === 'next') next = match[1];
          }
          if (Boolean(next) !== (items.size < comparison.total)) throw new Gap('compare_commit_pagination_mismatch');
        } else if (next) {
          checkPageLink(next, endpoint, page + 1);
        }
        // Relay supplies no headers. A comparison instead binds the exact
        // total and each page length to the fixed Git range.
        const ended = comparison ? items.size === comparison.total : !next && records.length < pageSize;
        if (ended) {
          endedAtCap = fullPrecedingPages && items.size === platformCap;
          if (expected !== undefined && expected !== items.size) throw new Gap('count_mismatch');
          if (platformCap !== undefined && items.size >= platformCap) throw new Gap('platform_cap_reached');
          Object.assign(c, { state: 'complete', nextPage: null, termination: comparison ? 'comparison_total' : records.length === 0 ? 'empty_page' : 'short_page' });
          break;
        }
        if (platformCap !== undefined && items.size >= platformCap) throw new Gap('platform_cap_reached');
        fullPrecedingPages &&= records.length === pageSize;
        c.nextPage = page + 1;
        await snapshot.save();
        if (page === 100) throw new Gap('page_limit_reached');
      }
    } catch (e) { c.state = c.pages > 0 ? 'partial' : 'unavailable'; c.errors.push(errorCode(e)); c.termination = 'failed'; gap(`${key}_incomplete`); }
    await snapshot.save();
    return { items, endedAtCap };
  };

  const target = async (ref: string, key: string) => {
    const c = coverage(key);
    try {
      const result = await request(`${prefix}/git/ref/heads/${encodeURIComponent(ref)}`, key), data = object(result.data);
      if (data.ref !== `refs/heads/${ref}` || data.object?.type !== 'commit' || !shaPattern.test(data.object?.sha)) throw new Gap('invalid_target_ref_object');
      Object.assign(c, { state: 'complete', pages: 1, records: 1, ids: [data.ref], nextPage: null, termination: 'exact_target_ref' });
      return { sha: data.object.sha as string, artifact: result.path, observedAt: now() };
    } catch (e) { c.errors.push(errorCode(e)); c.termination = 'failed'; gap(`${key}_incomplete`); return null; }
    finally { await snapshot.save(); }
  };

  await snapshot.save();
  const pr = await single(`${prefix}/pulls/${m.pr}`, 'pr', `pr:${m.pr}`);
  if (!pr) return finish();
  let observed: Candidate;
  try { observed = candidate(pr, m.repository, m.pr); }
  catch (e) { gap(errorCode(e)); return finish(); }
  const repositoryId = Number.isSafeInteger(pr.base.repo.id) && pr.base.repo.id > 0 ? pr.base.repo.id : undefined;
  round.targetObservation = { ref: observed.targetRef, reportedBase: observed.B };
  const initialTarget = await target(observed.targetRef, 'target_ref');
  if (!initialTarget) return finish();
  round.targetObservation.initial = initialTarget;
  observed = { ...observed, B: initialTarget.sha, observedAt: initialTarget.observedAt };
  if (pr.base.sha !== observed.B) round.limitations.push('pr_reported_base_differs_from_observed_target_ref');
  if (m.candidate && !same(m.candidate, observed)) { gap('candidate_changed_create_new_output'); return finish(); }
  m.candidate ??= observed;
  await snapshot.save();
  const mandatoryCounts = ['comments', 'review_comments', 'commits', 'changed_files'];
  for (const key of mandatoryCounts) if (count(pr[key]) === undefined) gap(`pr_${key}_count_missing`);
  await list(`${prefix}/issues/${m.pr}/comments`, 'pr_comments', 'issue-comment', { expected: count(pr.comments) });
  await list(`${prefix}/pulls/${m.pr}/reviews`, 'reviews', 'review');
  await list(`${prefix}/pulls/${m.pr}/comments`, 'review_comments', 'review-comment', { expected: count(pr.review_comments) });
  const expectedCommits = count(pr.commits);
  const pullCommits = await list(`${prefix}/pulls/${m.pr}/commits`, 'commits', 'commits', { expected: expectedCommits, platformCap: pullCommitCap });
  const atCommitCap = pullCommits.endedAtCap && expectedCommits !== undefined && expectedCommits >= pullCommitCap;
  const files = await list(`${prefix}/pulls/${m.pr}/files`, 'files', 'files', { expected: count(pr.changed_files), platformCap: 3000 });
  if (!m.issues.length) round.coverage.linked_issues = { ...emptyCoverage(), state: 'not_requested', nextPage: null, termination: 'explicit_issues_only' };
  for (const issue of m.issues) {
    const key = `issue_${issue}`;
    const before = await single(`${prefix}/issues/${issue}`, key, `issue:${issue}`);
    if (before && count(before.comments) === undefined) gap(`${key}_comment_count_missing`);
    await list(`${prefix}/issues/${issue}/comments`, `${key}_comments`, 'issue-comment', { expected: before ? count(before.comments) : undefined });
    const after = await single(`${prefix}/issues/${issue}`, `${key}_verify`);
    if (before && after && (before.updated_at !== after.updated_at || before.body !== after.body || before.comments !== after.comments)) gap(`${key}_changed_during_collection`);
  }
  const gitCoverage = coverage('git');
  const gitDisagreements = () => [
    ...(coverage('files').state === 'complete' && JSON.stringify([...files.items.values()].map(({ item }) => item.filename).sort()) !== JSON.stringify([...m.gitFiles].sort()) ? ['git_api_files_differ'] : []),
    ...(coverage('commits').state === 'complete' && JSON.stringify([...coverage('commits').ids].sort()) !== JSON.stringify([...m.gitCommits].sort()) ? ['git_api_commits_differ'] : [])
  ];
  try {
    // Old rounds may have saved a shallow inventory as complete despite a mismatch.
    if (atCommitCap || !m.gitComplete || gitDisagreements().length) {
      m.gitComplete = false;
      const result = await gitReader(m.candidate, join(snapshot.directory, `git-cache-${randomUUID()}`));
      m.candidate.mergeBase = result.mergeBase;
      m.gitFiles = result.files;
      m.gitCommits = result.commits;
      await snapshot.artifact(result.patch, { kind: 'git_patch', round: round.number, retrievedAt: now(), provenance: 'fixed_git_objects' }, 'patch');
      await snapshot.artifact(JSON.stringify({ H: m.candidate.H, B: m.candidate.B, mergeBase: result.mergeBase, files: result.files, commits: result.commits }), { kind: 'git_inventory', round: round.number, retrievedAt: now(), provenance: 'fixed_git_objects' }, 'git-json');
    }
    const disagreements = gitDisagreements();
    if (atCommitCap) {
      const gitIds = new Set(m.gitCommits);
      if (gitIds.size !== expectedCommits || m.gitCommits.length !== expectedCommits || !gitIds.has(m.candidate.H) ||
          [...pullCommits.items.keys()].some(sha => !gitIds.has(sha))) disagreements.push('git_api_commits_differ');
      else {
        const comparison = fixedCommitComparison(m.candidate, expectedCommits);
        const compared = await list(comparison.endpoint, 'compare_commits', 'commits', { comparison });
        const comparedCoverage = coverage('compare_commits');
        if (comparedCoverage.state === 'complete') {
          if ([...compared.items.keys()].some(sha => !gitIds.has(sha))) disagreements.push('git_api_commits_differ');
          else {
            round.coverage.pull_commits = coverage('commits');
            round.coverage.commits = comparedCoverage;
            delete round.coverage.compare_commits;
            round.gaps = round.gaps.filter(code => code !== 'commits_incomplete');
            for (const [sha, { item, artifact }] of compared.items)
              if (!pullCommits.items.has(sha)) round.sources.push(source(item, `commits:${sha}`, artifact));
          }
        }
      }
    }
    m.gitComplete = !disagreements.length;
    Object.assign(gitCoverage, { state: m.gitComplete ? 'complete' : 'partial', pages: 1, records: m.gitFiles.length, ids: m.gitFiles, nextPage: null, termination: m.gitComplete ? 'fixed_objects' : 'fixed_objects_api_differ' });
    disagreements.forEach(gap);
  } catch { gitCoverage.errors.push('fixed_git_objects_unavailable'); gitCoverage.termination = 'failed'; gap('git_incomplete'); }
  await snapshot.save();
  const end = await single(`${prefix}/pulls/${m.pr}`, 'pr_verify');
  const finalTarget = await target(observed.targetRef, 'target_ref_verify');
  if (finalTarget) round.targetObservation.final = finalTarget;
  if (end) {
    try {
      const last = candidate(end, m.repository, m.pr); round.targetObservation.reportedBaseAtEnd = last.B;
      round.current = Boolean(finalTarget && same(m.candidate, { ...last, B: finalTarget.sha }));
      if (round.current) m.candidate.observedAt = finalTarget!.observedAt;
      if (finalTarget && last.B !== finalTarget.sha && !round.limitations.includes('pr_reported_base_differs_from_observed_target_ref')) round.limitations.push('pr_reported_base_differs_from_observed_target_ref');
    }
    catch { gap('invalid_final_candidate'); }
    if (!round.current) gap('candidate_changed_create_new_output');
    if (end.updated_at !== pr.updated_at || end.body !== pr.body || mandatoryCounts.some(k => pr[k] !== end[k])) gap('pr_changed_during_collection');
  }
  return finish();
}
