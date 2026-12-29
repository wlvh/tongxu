// A host-owned reporter observes the runner's events. Repository stdout is
// not used to decide whether a test ran or passed.
function nodeSuite(legacy:boolean){
const reporter=`import {relative} from 'node:path';
export default async function* (events) {
  let complete = false, passed = 0;
  for await (const {type, data} of events) {
    if (type === 'test:summary' && !data.file) complete = data.success === true;
    if (type !== 'test:pass' && type !== 'test:fail') continue;
    const file = data.file ? relative(process.cwd(), data.file) : null;
    const testCase = data.details?.type === 'test' && file && !file.startsWith('../') &&
      ${legacy?'data.name !== file && data.name !== data.file':"(data.entryFile || data.line > 1 || data.column > 1 || (data.name !== file && data.name !== data.file))"} && !data.skip && !data.todo;
    if (testCase && type === 'test:pass') passed++;
    if (testCase || type === 'test:fail')
      yield JSON.stringify({event: type, file, name: String(data.name).slice(0, 256)}) + '\\n';
  }
  yield JSON.stringify({complete, passed}) + '\\n';
  if (!complete || passed === 0) process.exitCode = 1;
}`;

const args=['--test','--test-isolation=process','--test-concurrency=1','--test-reporter=data:text/javascript;base64,'+Buffer.from(reporter).toString('base64')];
const script=`import {spawnSync} from 'node:child_process';
const result = spawnSync(process.execPath, ${JSON.stringify(args)}, {stdio: ['ignore', 'inherit', 'inherit']});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;`;

// The environment probe runs with no project mounts and checks an actual
// isolated Node test. It neither discovers nor executes repository code.
const smokeSource="import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('tongxu node suite probe', () => assert.equal(1, 1));\n";
const probe=`const dir = fs.mkdtempSync('/tmp/tongxu-node-suite-');
fs.writeFileSync(dir + '/probe.test.mjs', ${JSON.stringify(smokeSource)});
const suite = cp.spawnSync(process.execPath, ${JSON.stringify(args)}, {...options, cwd: dir});
const nodeTest = !suite.error && suite.status === 0 && suite.stdout.includes('tongxu node suite probe');`;

return {script,probe};
}
// The reporter is embedded in both frozen byte strings. Keep the exact
// original for old preparations and their Docker observations.
export const legacyNodeSuite=nodeSuite(true);
export const {script:projectNodeTestScript,probe:projectNodeTestCapabilityProbe}=nodeSuite(false);
