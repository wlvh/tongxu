import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, mkdir, symlink, lstat, readdir, rm, rename, realpath } from 'node:fs/promises';
import { tmpdir, hostname } from 'node:os';
import { join, dirname } from 'node:path';
import { Snapshot, hash } from '../../src/snapshot.js';
import { collect } from '../../src/collector.js';
import { renderSummary } from '../../src/handoff.js';
import { loadBundle } from '../../src/verification.js';
import type { GitReader, Manifest, Response, Transport } from '../../src/contract.js';

const H = 'a'.repeat(40), B = 'b'.repeat(40), M = 'c'.repeat(40);
const repository = 'example/project';
const roots: string[] = [];
after(async () => { for (const root of roots) await rm(root, { recursive: true, force: true }); });
const reply = (data: unknown, status = 200, headers = {}): Response => ({ body: JSON.stringify(data), status, headers, provenance: 'fixture' });
const comments = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1, body: `comment ${i + 1}`, user: { login: 'same-account' }, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }));
class Fixture implements Transport {
  rows = comments(101);
  calls: string[] = [];
  pr = { id: 12, number: 12, head: { sha: H }, base: { sha: B, ref: 'integration/parent', repo: { full_name: repository } }, body: 'delegated summary is not human approval', updated_at: '2026-01-01T00:00:00Z', comments: 101, review_comments: 1, commits: 1, changed_files: 1 };
  override?: (endpoint: string, fixture: Fixture) => Response | undefined;
  async get(endpoint: string): Promise<Response> {
    this.calls.push(endpoint);
    const overridden = this.override?.(endpoint, this);
    if (overridden) return overridden;
    const page = Number(new URL(`https://api.github.com/${endpoint}`).searchParams.get('page') ?? '1');
    if (endpoint.endsWith('/pulls/12')) return reply(this.pr);
    if (endpoint.includes('/git/ref/heads/')) return reply({ ref: 'refs/heads/' + this.pr.base.ref, object: { type: 'commit', sha: this.pr.base.sha } });
    if (endpoint.includes('/issues/12/comments')) return reply(this.rows.slice((page - 1) * 100, page * 100));
    if (endpoint.includes('/pulls/12/comments')) return reply([{ id: 80, body: 'finding after CI green', in_reply_to_id: 79 }]);
    if (endpoint.includes('/reviews')) return reply([{ id: 9, body: 'review', user: { login: 'same-account' } }]);
    if (endpoint.includes('/commits')) return reply([{ sha: H, commit: { message: 'change' } }]);
    if (endpoint.includes('/files')) return reply([{ filename: 'README.txt', status: 'modified' }]);
    if (endpoint.endsWith('/issues/3')) return reply({ id: 3, number: 3, body: 'source', comments: 0, updated_at: '2026-01-01T00:00:00Z' });
    if (endpoint.includes('/issues/3/comments')) return reply([]);
    throw new Error('unexpected_endpoint');
  }
}
const git: GitReader = async () => ({ mergeBase: M, files: ['README.txt'], commits: [H], patch: Buffer.from('fixed patch') });
async function setup(t: test.TestContext, notes: any[] = [], issues: number[] = []) {
  const root = await mkdtemp(join(await realpath(tmpdir()), 'tongxu-test-'));
  roots.push(root);
  const s = await Snapshot.create(join(root, 'out'), repository, 12, issues, notes);
  t.after(() => s.close());
  return s;
}

test('full requested collection keeps real target, inline replies, source hashes and private artifacts', async t => {
  const s = await setup(t, [], [3]);
  const f = new Fixture();
  assert.equal(await collect(s, f, git), 0);
  const r = s.manifest.rounds[0]!;
  assert.equal(s.manifest.candidate?.targetRef, 'integration/parent');
  assert.equal(r.coverage.pr_comments?.records, 101);
  assert.equal(r.coverage.pr_comments?.pages, 2);
  assert.equal(r.coverage.issue_3_comments?.state, 'complete');
  assert.equal(r.sources.find(x => x.id === 'review-comment:80')?.replyTo, 79);
  assert.equal(r.sources.find(x => x.id === 'pr:12')?.bodyHash, hash(f.pr.body));
  assert.equal((await lstat(s.directory)).mode & 0o077, 0);
  for (const a of s.manifest.artifacts) assert.equal((await lstat(join(s.directory, a.path))).mode & 0o077, 0);
  assert.match(await readFile(join(s.directory, 'handoff.md'), 'utf8'), /never a human identity/);
});

test('second-page failure then deletion/edit restarts mutable pages, keeps old evidence and reuses fixed Git', async t => {
  const s = await setup(t);
  const f = new Fixture();
  f.override = ep => { if (ep.includes('/issues/12/comments') && ep.endsWith('page=2')) throw new Error('network_failure'); return undefined; };
  let gitCalls = 0;
  const reader: GitReader = async (...args) => { gitCalls++; return git(...args); };
  assert.equal(await collect(s, f, reader), 2);
  assert.equal(s.manifest.rounds[0]!.coverage.pr_comments?.nextPage, 2);
  const old = s.manifest.artifacts.map(a => ({ ...a }));
  await s.close();
  const resumed = await Snapshot.resume(s.directory);
  t.after(() => resumed.close());
  f.override = undefined;
  f.rows.shift(); f.rows[0]!.body = 'edited while interrupted'; f.pr.comments = 100;
  const start = f.calls.length;
  assert.equal(await collect(resumed, f, reader), 0);
  const r = resumed.manifest.rounds.at(-1)!;
  assert.ok(f.calls.slice(start).some(p => p.endsWith('/issues/12/comments?per_page=100&page=1')));
  assert.equal(r.coverage.pr_comments?.records, 100);
  assert.equal(r.sources.find(x => x.id === 'issue-comment:2')?.body, 'edited while interrupted');
  assert.equal(resumed.manifest.rounds[0]!.sources.find(x => x.id === 'issue-comment:2')?.body, 'comment 2');
  assert.equal(gitCalls, 1);
  for (const a of old) assert.equal(hash(await readFile(join(s.directory, a.path))), a.sha256);
});

for (const field of ['head', 'base', 'target'] as const) test(`${field} changes never attach old patch to a new candidate`, async t => {
  const s = await setup(t); const f = new Fixture(); let reads = 0;
  f.override = ep => {
    if (ep.endsWith('/pulls/12') && ++reads === 2) {
      if (field === 'head') f.pr.head.sha = 'd'.repeat(40);
      if (field === 'base') f.pr.base.sha = 'd'.repeat(40);
      if (field === 'target') f.pr.base.ref = 'main';
    }
    return undefined;
  };
  assert.equal(await collect(s, f, git), 2);
  assert.equal(s.manifest.candidate?.H, H); assert.equal(s.manifest.candidate?.B, B);
  assert.equal(s.manifest.rounds[0]!.current, false);
  await s.close(); const resumed = await Snapshot.resume(s.directory); t.after(() => resumed.close());
  f.override = undefined; const before = f.calls.length;
  assert.equal(await collect(resumed, f, git), 2);
  assert.equal(f.calls.length - before, 2);
  assert.ok(resumed.manifest.rounds.at(-1)!.gaps.includes('candidate_changed_create_new_output'));
});

test('stale PR base metadata does not replace the directly observed target or fixed Git input', async t => {
  const s = await setup(t), f = new Fixture(), current = 'd'.repeat(40); let fixed: any;
  f.override = ep => ep.includes('/git/ref/heads/') ? reply({ ref: 'refs/heads/integration/parent', object: { type: 'commit', sha: current } }) : undefined;
  assert.equal(await collect(s, f, async (c, cache) => { fixed = { ...c }; return git(c, cache); }), 0);
  assert.equal(fixed.B, current); assert.equal(s.manifest.candidate!.B, current); assert.equal(s.manifest.rounds[0]!.targetObservation!.reportedBase, B); assert.equal(s.manifest.rounds[0]!.targetObservation!.final!.sha, current);
  assert.equal(s.manifest.candidate!.observedAt, s.manifest.rounds[0]!.targetObservation!.final!.observedAt); assert.equal(s.manifest.rounds[0]!.current, true);
  assert.match(renderSummary(s.manifest), /pr_reported_base_differs_from_observed_target_ref/);
});
test('target moves while PR metadata stays unchanged: original base and bytes remain historical, resume requires a new output', async t => {
  const s = await setup(t), f = new Fixture(); let refs = 0;
  f.override = ep => ep.includes('/git/ref/heads/') ? reply({ ref: 'refs/heads/integration/parent', object: { type: 'commit', sha: ++refs === 1 ? B : 'd'.repeat(40) } }) : undefined;
  assert.equal(await collect(s, f, git), 2); assert.equal(s.manifest.candidate!.B, B); assert.equal(s.manifest.rounds[0]!.current, false);
  const originals = s.manifest.artifacts.map(a => ({ ...a })); await s.close(); const resumed = await Snapshot.resume(s.directory); t.after(() => resumed.close());
  assert.equal(await collect(resumed, f, git), 2); assert.equal(resumed.manifest.candidate!.B, B); assert.ok(resumed.manifest.rounds.at(-1)!.gaps.includes('candidate_changed_create_new_output'));
  for (const a of originals) assert.equal(hash(await readFile(join(s.directory, a.path))), a.sha256);
});
for (const mode of ['404','403','wrong-ref','wrong-type','array','final-unavailable']) test(`unusable target observation (${mode}) never falls back to PR metadata`,async t => {
  const s=await setup(t),f=new Fixture(); let refs=0,gitCalls=0;
  f.override=ep=>{if(!ep.includes('/git/ref/heads/'))return; refs++;if(mode==='final-unavailable'&&refs===1)return reply({ref:'refs/heads/integration/parent',object:{type:'commit',sha:B}});if(['404','403','final-unavailable'].includes(mode))return reply({},mode==='403'?403:404);if(mode==='array')return reply([]);return reply({ref:mode==='wrong-ref'?'refs/heads/main':'refs/heads/integration/parent',object:{type:mode==='wrong-type'?'tag':'commit',sha:B}});};
  assert.equal(await collect(s,f,async(...args)=>{gitCalls++;return git(...args);}),2);assert.equal(s.manifest.rounds[0]!.current,false);assert.equal(gitCalls,mode==='final-unavailable'?1:0);assert.ok(s.manifest.rounds[0]!.gaps.includes(mode==='final-unavailable'?'target_ref_verify_incomplete':'target_ref_incomplete'));
});

for (const status of [403, 404, 429, 503]) test(`HTTP ${status} is a saved gap, not an empty complete collection`, async t => {
  const s = await setup(t); const f = new Fixture(); let tries = 0;
  f.override = ep => ep.includes('/reviews?') ? (tries++, reply({ message: 'unavailable' }, status, { 'retry-after': '0' })) : undefined;
  assert.equal(await collect(s, f, git), 2);
  assert.equal(s.manifest.rounds[0]!.coverage.reviews?.state, 'unavailable');
  assert.equal(tries, [429, 503].includes(status) ? 3 : 1);
  assert.ok(s.manifest.artifacts.some(a => a.status === status));
});

test('long Retry-After leaves a recovery point without repeated calls', async t => {
  const s = await setup(t); const f = new Fixture();
  f.override = ep => ep.includes('/reviews?') ? reply({}, 429, { 'retry-after': '3600' }) : undefined;
  assert.equal(await collect(s, f, git), 2);
  assert.equal(f.calls.filter(p => p.includes('/reviews?')).length, 1);
});

for (const [label, linkId, result] of [['matching', 71, 0], ['different', 72, 2]] as const) test(`numeric repository pagination with a ${label} ID`, async t => {
  const snapshot = await setup(t), fixture = new Fixture();
  fixture.override = endpoint => {
    if (endpoint.endsWith('/pulls/12')) return reply({ ...fixture.pr, base: { ...fixture.pr.base, repo: { full_name: repository, id: 71 } } });
    if (endpoint.endsWith('/issues/12/comments?per_page=100&page=1')) return reply(fixture.rows.slice(0, 100), 200, {
      link: `<https://api.github.com/repositories/${linkId}/issues/12/comments?per_page=100&page=2>; rel="next"`
    });
  };
  assert.equal(await collect(snapshot, fixture, git), result);
  const coverage = snapshot.manifest.rounds[0]!.coverage.pr_comments!;
  assert.deepEqual(coverage.errors, result === 0 ? [] : ['invalid_next_page_link']);
  assert.equal(coverage.records, result === 0 ? 101 : 100);
  assert.ok(fixture.calls.every(endpoint => endpoint.startsWith('repos/example/project/')));
});

for (const failure of ['overlap', 'count', 'next-host', 'json', 'cap']) test(`${failure} pagination evidence cannot claim complete`, async t => {
  const s = await setup(t); const f = new Fixture();
  if (failure === 'count') f.pr.comments = 102;
  f.override = ep => {
    if (failure === 'overlap' && ep.includes('/issues/12/comments') && ep.endsWith('page=2')) return reply([f.rows[0]]);
    if (failure === 'next-host' && ep.includes('/issues/12/comments')) return reply(f.rows.slice(0, 100), 200, { link: '<https://evil.example/steal>; rel="next"' });
    if (failure === 'json' && ep.includes('/reviews?')) return { ...reply([]), body: 'broken JSON' };
    if (failure === 'cap' && ep.includes('/commits?')) {
      f.pr.commits = 250;
      const page = Number(new URL(`https://x/${ep}`).searchParams.get('page'));
      return reply(Array.from({ length: page === 3 ? 50 : 100 }, (_, i) => ({ sha: ((page - 1) * 100 + i + 1).toString(16).padStart(40, '0') })));
    }
    return undefined;
  };
  assert.equal(await collect(s, f, git), 2);
  assert.ok(s.manifest.rounds[0]!.gaps.length);
  assert.ok(f.calls.every(p => p.startsWith('repos/example/project/')));
});

function cappedPull(total = 253, relay = false) {
  const fixture = new Fixture(), base = relay ? 'd'.repeat(40) : B;
  const commits = Array.from({ length: total }, (_, i) => ({
    sha: i + 1 === total ? H : (i + 1).toString(16).padStart(40, '0'), commit: { message: `change ${i + 1}` }
  }));
  // The PR view can keep a different subset and ordering of the same commits.
  const pull = commits.slice(-250).reverse(), comparison = `repos/${repository}/compare/${base}...${H}`;
  const lastPage = Math.ceil(total / 100), mergeBase = relay ? M : B;
  const link = (endpoint: string, page: number, relation: string) => `<https://api.github.com/${endpoint}?per_page=100&page=${page}>; rel="${relation}"`;
  const pageBody = (page: number) => ({ url: `https://api.github.com/${comparison}`, base_commit: { sha: base }, merge_base_commit: { sha: mergeBase },
    status: relay ? 'diverged' : 'ahead', ahead_by: total, behind_by: relay ? 1 : 0, total_commits: total,
    commits: commits.slice((page - 1) * 100, page * 100) });
  fixture.pr.commits = total;
  fixture.override = endpoint => {
    const requested = new URL(`https://api.github.com/${endpoint}`), page = Number(requested.searchParams.get('page'));
    if (endpoint.endsWith('/pulls/12')) return reply({ ...fixture.pr, base: { ...fixture.pr.base, repo: { full_name: repository, id: 71 } } });
    if (endpoint.includes('/git/ref/heads/')) return reply({ ref: 'refs/heads/' + fixture.pr.base.ref, object: { type: 'commit', sha: base } });
    if (endpoint.includes('/pulls/12/commits?')) return reply(pull.slice((page - 1) * 100, page * 100));
    if (requested.pathname === `/${comparison}`) {
      if (relay) return { ...reply(pageBody(page)), provenance: 'connector-json-no-http-headers' };
      const numeric = `repositories/71/compare/${base}...${H}`;
      const links = page < lastPage ? { link: [link(numeric, page + 1, 'next'), link(numeric, lastPage, 'last')].join(', ') }
        : { link: link(numeric, lastPage - 1, 'prev') };
      return reply(pageBody(page), 200, links);
    }
    return undefined;
  };
  const reader: GitReader = async candidate => {
    assert.equal(candidate.H, H); assert.equal(candidate.B, base);
    return { mergeBase, files: ['README.txt'], commits: commits.map(c => c.sha).reverse(), patch: Buffer.from('fixed patch') };
  };
  return { fixture, comparison, reader, commits, pageBody, base };
}

for (const [total, relay] of [[250, false], [253, false], [300, true]] as const) test(`a capped PR completes with ${total} exact Git and Compare commits${relay ? ' without Link headers' : ''}`, async t => {
  const s = await setup(t), { fixture, reader, comparison, commits, base } = cappedPull(total, relay);
  assert.equal(await collect(s, fixture, reader), 0);
  const r = s.manifest.rounds[0]!;
  assert.deepEqual(r.gaps, []); assert.equal(r.current, true);
  assert.equal(s.manifest.candidate?.B, base);
  assert.deepEqual(r.coverage.commits?.ids, commits.map(c => c.sha));
  assert.equal(r.coverage.commits?.state, 'complete'); assert.equal(r.coverage.commits?.termination, 'comparison_total');
  assert.deepEqual(r.coverage.pull_commits?.errors, [total === 250 ? 'platform_cap_reached' : 'count_mismatch']);
  assert.equal(r.coverage.pull_commits?.records, 250);
  const commitSources = r.sources.filter(x => x.id.startsWith('commits:'));
  assert.equal(new Set(commitSources.map(x => x.id)).size, total);
  assert.equal(commitSources.length, total);
  const pages = s.manifest.artifacts.filter(a => a.kind === 'compare_commits');
  assert.deepEqual(pages.map(a => a.endpoint), [1, 2, 3].map(page => `${comparison}?per_page=100&page=${page}`));
  assert.equal(s.manifest.artifacts.filter(a => a.kind === 'commits').length, 3);
  for (const a of pages) assert.equal(hash(await readFile(join(s.directory, a.path))), a.sha256);
  await s.close();
  assert.deepEqual((await loadBundle(s.directory)).sourceGaps, []);
});

for (const [problem, reason] of [
  ['short-page', 'compare_commit_page_count_mismatch'], ['different-commit', 'git_api_commits_differ'],
  ['wrong-base', 'compare_commit_metadata_mismatch'], ['wrong-merge-base', 'compare_commit_metadata_mismatch'],
  ['different-total', 'compare_commit_metadata_mismatch'], ['duplicate', 'pagination_overlap'],
  ['wrong-link', 'invalid_next_page_link'], ['next-after-end', 'compare_commit_pagination_mismatch']
] as const) test(`capped PR retains a gap for ${problem} comparison evidence`, async t => {
  const s = await setup(t), { fixture, reader, comparison, pageBody } = cappedPull();
  const original = fixture.override!;
  fixture.override = (endpoint, f) => {
    if (!endpoint.startsWith(comparison) || !endpoint.endsWith('page=3')) return original(endpoint, f);
    const data = pageBody(3);
    if (problem === 'short-page') data.commits.shift();
    if (problem === 'different-commit') data.commits[0] = { ...data.commits[0]!, sha: 'e'.repeat(40) };
    if (problem === 'wrong-base') data.base_commit.sha = 'e'.repeat(40);
    if (problem === 'wrong-merge-base') data.merge_base_commit.sha = 'e'.repeat(40);
    if (problem === 'different-total') data.total_commits--;
    if (problem === 'duplicate') data.commits[0] = pageBody(1).commits[0]!;
    if (problem === 'wrong-link') return reply(data, 200, { link: `<https://api.github.com/repositories/72/compare/${B}...${H}?per_page=100&page=2>; rel="prev"` });
    if (problem === 'next-after-end') return reply(data, 200, { link: `<https://api.github.com/${comparison}?per_page=100&page=4>; rel="next"` });
    return reply(data);
  };
  assert.equal(await collect(s, fixture, reader), 2);
  const r = s.manifest.rounds[0]!;
  assert.ok(r.gaps.includes('commits_incomplete'));
  assert.equal(r.coverage.commits?.state, 'partial');
  assert.equal(r.coverage.commits?.records, 250);
  if (problem === 'different-commit') {
    assert.ok(r.gaps.includes(reason)); assert.equal(s.manifest.gitComplete, false);
  } else assert.deepEqual(r.coverage.compare_commits?.errors, [reason]);
});

for (const failure of ['PR page error', 'missing objects', 'PR commit outside Git'] as const) test(`capped PR cannot recover from ${failure}`, async t => {
  const s = await setup(t), { fixture, reader } = cappedPull();
  const original = fixture.override!;
  fixture.override = (endpoint, f) => {
    if (failure !== 'missing objects' && endpoint.includes('/pulls/12/commits?') && endpoint.endsWith('page=2')) {
      if (failure === 'PR page error') return reply({}, 403);
      const rows = JSON.parse(original(endpoint, f)!.body);
      rows[0].sha = 'f'.repeat(40);
      return reply(rows);
    }
    return original(endpoint, f);
  };
  assert.equal(await collect(s, fixture, failure === 'missing objects' ? async () => { throw new Error('missing objects'); } : reader), 2);
  const r = s.manifest.rounds[0]!;
  assert.ok(r.gaps.includes('commits_incomplete'));
  assert.ok(!fixture.calls.some(endpoint => endpoint.includes('/compare/')));
  if (failure === 'PR page error') assert.deepEqual(r.coverage.commits?.errors, ['http_403']);
  else assert.ok(r.gaps.includes(failure === 'missing objects' ? 'git_incomplete' : 'git_api_commits_differ'));
});

test('finishing the capped commit comparison still requires current target and PR', async t => {
  const s = await setup(t), { fixture, reader } = cappedPull();
  const original = fixture.override!; let reads = 0;
  fixture.override = (endpoint, f) => {
    if (endpoint.includes('/git/ref/heads/') && ++reads === 2)
      return reply({ ref: 'refs/heads/' + f.pr.base.ref, object: { type: 'commit', sha: 'd'.repeat(40) } });
    return original(endpoint, f);
  };
  assert.equal(await collect(s, fixture, reader), 2);
  const r = s.manifest.rounds[0]!;
  assert.equal(r.coverage.commits?.state, 'complete'); assert.equal(r.current, false);
  assert.deepEqual(r.gaps, ['candidate_changed_create_new_output']);
});

test('resuming an incomplete Compare starts fresh on the same fixed candidate and retains the failed round', async t => {
  const s = await setup(t), { fixture, reader, comparison } = cappedPull();
  const original = fixture.override!;
  fixture.override = (endpoint, f) => endpoint.startsWith(comparison) && endpoint.endsWith('page=2') ? reply({}, 403) : original(endpoint, f);
  assert.equal(await collect(s, fixture, reader), 2);
  const saved = JSON.parse(await readFile(join(s.directory, 'manifest.json'), 'utf8')) as Manifest;
  const prior = saved.rounds[0]!;
  assert.deepEqual(prior.coverage.compare_commits?.errors, ['http_403']);
  const artifacts = saved.artifacts;
  await s.close();
  const resumed = await Snapshot.resume(s.directory); t.after(() => resumed.close());
  fixture.override = original;
  assert.equal(await collect(resumed, fixture, reader), 0);
  assert.deepEqual(resumed.manifest.rounds[0], prior);
  assert.equal(resumed.manifest.rounds[1]?.coverage.commits?.records, 253);
  assert.deepEqual(resumed.manifest.artifacts.slice(0, artifacts.length), artifacts);
  for (const a of artifacts) assert.equal(hash(await readFile(join(s.directory, a.path))), a.sha256);
});

test('source-bound roles and actions remain reports; private text never enters summary', async t => {
  const secret = 'PRIVATE_SESSION_/home/person/token';
  const notes = [{ sourceId: 'pr:12', sourceBodyHash: hash('delegated summary is not human approval'), locator: 'body', kind: 'delegated_action', scope: 'S', note: secret, role: { account: 'same-account', claimedRole: 'owner', taskOwner: 'issue47', executor: 'issue28' }, relation: { type: 'development', object: 'B1', version: H, blocks: 'implementation', canContinue: 'independent inspection' }, action: { step: 'check two config bindings', exitCondition: 'receiver rechecks' } }, { sourceId: 'pr:12', sourceBodyHash: '0'.repeat(64), locator: 'body', kind: 'owner_adoption_report', scope: 'r', note: 'old version' }];
  const s = await setup(t, notes); const f = new Fixture();
  assert.equal(await collect(s, f, git), 2);
  assert.equal(s.manifest.rounds[0]!.notes[0]?.binding, 'verified');
  assert.equal(s.manifest.rounds[0]!.notes[1]?.binding, 'stale');
  assert.equal(s.manifest.rounds[0]!.notes[0]?.version, undefined);
  assert.ok(!renderSummary(s.manifest).includes(secret));
  assert.match(await readFile(join(s.directory, 'handoff.md'), 'utf8'), /issue47/);
});

test('missing fixed objects and Git/API differences are separate gaps', async t => {
  const s = await setup(t); const f = new Fixture();
  assert.equal(await collect(s, f, async () => { throw new Error('missing objects'); }), 2);
  assert.ok(s.manifest.rounds[0]!.gaps.includes('git_incomplete'));
  assert.equal(await collect(s, f, async () => ({ mergeBase: M, patch: Buffer.from('x'), files: ['different'], commits: [H] })), 2);
  assert.ok(s.manifest.rounds[1]!.gaps.includes('git_api_files_differ'));
  const previous = s.manifest.artifacts.find(a => a.kind === 'git_inventory')!;
  const original = await readFile(join(s.directory, previous.path));
  assert.equal(await collect(s, f, git), 0);
  assert.deepEqual(await readFile(join(s.directory, previous.path)), original);
  assert.equal(s.manifest.rounds[1]!.coverage.git!.state, 'partial');
  assert.equal(s.manifest.rounds[2]!.coverage.git!.state, 'complete');
});

test('new outputs refuse overwrite, repository paths and symlink parents', async t => {
  const s = await setup(t);
  await assert.rejects(() => Snapshot.create(s.directory, repository, 12, [], []));
  const repo = join(s.directory, 'repo'); await mkdir(repo); await mkdir(join(repo, '.git'));
  await assert.rejects(() => Snapshot.create(join(repo, 'evidence'), repository, 12, [], []), /inside_git/);
  const link = join(s.directory, 'link'); await symlink(tmpdir(), link);
  await assert.rejects(() => Snapshot.create(join(link, 'evidence'), repository, 12, [], []), /symlink/);
});

test('resume verifies hashes before any requests and refuses a live writer', async t => {
  const s = await setup(t);
  await assert.rejects(() => Snapshot.resume(s.directory), /writer_active_or_unknown/);
  assert.equal(await collect(s, new Fixture(), git), 0);
  await s.close();
  await writeFile(join(s.directory, s.manifest.artifacts[0]!.path), 'tampered');
  await assert.rejects(() => Snapshot.resume(s.directory), /integrity/);
});

test('resume recovers only a demonstrably absent local writer and preserves its lock', async t => {
  const s = await setup(t); await s.close();
  await writeFile(join(s.directory, 'lock.json'), JSON.stringify({ host: hostname(), pid: 2147483647, id: 'dead' }), { mode: 0o600 });
  const resumed = await Snapshot.resume(s.directory); t.after(() => resumed.close());
  assert.ok((await readdir(s.directory)).some(p => p.startsWith('abandoned-lock-')));
});

for (const material of ['raw', 'git'] as const) test(`resume and artifact publication reject replaced empty ${material} directory`, async t => {
  const s = await setup(t);
  const target = join(dirname(s.directory), 'target-checkout'); await mkdir(target); await mkdir(join(target, '.git'));
  await rename(join(s.directory, material), join(s.directory, `${material}-original`));
  await symlink(target, join(s.directory, material));
  await assert.rejects(() => s.artifact('{}', { kind: 'probe', round: 0, retrievedAt: 'fixture', provenance: 'fixture' }, material === 'raw' ? 'raw' : 'git-json'), /symlink/);
  await s.close();
  await assert.rejects(() => Snapshot.resume(s.directory), /symlink/);
  assert.deepEqual(await readdir(target), ['.git']);
});
