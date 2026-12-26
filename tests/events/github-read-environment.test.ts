import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFile,writeFile} from 'node:fs/promises';
import {sourceFixture} from './source-fixture.js';
import {readEventSource,requireEventSource} from '../../src/event-source.js';
import {readFormalIssue} from '../../src/formal-candidate.js';
import {PublicationHttp} from '../../src/publication-http.js';

const route={HTTPS_PROXY:'http://proxy.invalid:8100',https_proxy:'http://backup.invalid:8101',
  NO_PROXY:'localhost,example.invalid',no_proxy:'127.0.0.1'};
const login={GH_TOKEN:'fixture-token',GITHUB_TOKEN:'fixture-fallback'};
const excluded={OPENAI_API_KEY:'fixture-key',SSH_AUTH_SOCK:'fixture-socket',NODE_EXTRA_CA_CERTS_DISABLED:'unused',
  ALL_PROXY:'http://other.invalid',HTTP_PROXY:'http://plain.invalid',GH_DEBUG:'api',GH_FORCE_TTY:'1'};
test('fixed GitHub reads keep only the existing HTTPS route and login, with fresh candidate and issue checks',async t=>{
  const f=await sourceFixture(t),trace=join(f.root,'env.ndjson');
  const original=process.env;
  process.env={...original,HOME:f.root,GH_CONFIG_DIR:f.root,GH_HOST:'wrong.invalid',...login,...route,...excluded};
  t.after(()=>{process.env=original;});
  // The only executable is a local protocol fixture. Simulate an upgrade to
  // check both the capability probes and the actual GitHub read environment.
  const code=await readFile(f.profile.ghExecutable,'utf8');
  const marker="import fs from 'node:fs';";
  assert.ok(code.includes(marker));
  await writeFile(f.profile.ghExecutable,code.replace(marker,marker+`
const a=process.argv.slice(2),probe=a.includes('--version')||a.includes('--help');
const env=Object.fromEntries(${JSON.stringify([...Object.keys(route),...Object.keys(login),...Object.keys(excluded)])}.map(k=>[k,process.env[k]]));
fs.appendFileSync(${JSON.stringify(trace)},JSON.stringify({probe,env,host:process.env.GH_HOST})+'\\n');
if(probe){
  console.log(a.includes('--version')?'gh version 99.0.0':'--hostname --method --include --input --header --raw-field');
  process.exit(0);
}
`));
  const profile={...f.profile,executionKind:'github' as const,pollIntervalMs:60_000};
  const issue={id:2,number:2,body:'original',html_url:'https://github.com/fixture/events/issues/2'};
  await f.change({related:{'repos/fixture/events/issues/2':issue}});
  const observation=await readEventSource(profile,1,join(f.root,'fixed'));
  requireEventSource(observation,profile,1);
  assert.equal(observation.result.complete,true);
  const candidate={repository:profile.repository,pr:1,H:'a'.repeat(40),B:'b'.repeat(40),target:'main'};
  assert.equal((await readFormalIssue(profile,candidate,2,join(f.root,'issue'))).body,issue.body);
  await f.change({mode:'move-during-read',prReads:0});
  assert.equal((await readEventSource(profile,1,join(f.root,'changed'))).result.complete,false);
  const rows=(await readFile(trace,'utf8')).trim().split('\n').map(s=>JSON.parse(s));
  assert.ok(rows.some(row=>row.probe));
  assert.ok(rows.filter(row=>!row.probe).length>=19);
  for(const row of rows){
    assert.equal(row.host,'github.com');
    assert.deepEqual(row.env,row.probe?{}:{...route,...login});
  }
  for(const r of observation.records){
    const request=await readFile(join(r.directory,'request.json'),'utf8');
    assert.doesNotMatch(request,/proxy\.invalid|fixture-token/);
  }
  const isolated=new PublicationHttp(f.root,profile.ghExecutable,profile.ghSha256,profile.repository,1,candidate.H,'main',true,false);
  await isolated.request('GET','repos/fixture/events/pulls/1');
  await assert.rejects(isolated.request('POST','repos/fixture/events/issues/1/comments'),/readonly_source_mutation_denied/);
  const last=(await readFile(trace,'utf8')).trim().split('\n').map(s=>JSON.parse(s)).slice(rows.length);
  assert.deepEqual(last.map(row=>row.probe),[true,true,false]);
  for(const row of last)assert.deepEqual(row.env,{});
});
