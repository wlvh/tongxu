import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFile,lstat,mkdir,mkdtemp,readFile,realpath,rm,writeFile,chmod} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import test from 'node:test';
import {DockerRuntime} from '../../src/docker-sandbox.js';
import {testProject} from '../../src/project-repair.js';
import {git,safeEnv,tree,treeHash} from '../../src/repair-workspace.js';
import {hash} from '../../src/snapshot.js';

test('the full Tongxu source is retained in its project workspace and Git test export',async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'tongxu-self-host-')));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const checkout=await realpath(process.cwd()),workspace=join(root,'workspace');
  const paths=execFileSync('/usr/bin/git',['-C',checkout,'ls-files','--cached','--others','--exclude-standard','-z'],{env:safeEnv,encoding:'utf8'}).split('\0').filter(Boolean);
  assert.ok(paths.includes('tests/project-repair/integration.test.ts'));
  const originals=new Map<string,{bytes:Buffer;executable:number}>();
  for(const path of paths){
    const source=join(checkout,path),target=join(workspace,path),mode=(await lstat(source)).mode;
    originals.set(path,{bytes:await readFile(source),executable:mode&0o111});
    await mkdir(dirname(target),{recursive:true});await copyFile(source,target);await chmod(target,mode&0o777);
  }
  const snapshot=await tree(workspace,true);
  assert.deepEqual(Object.keys(snapshot).sort(),[...originals.keys()].sort());
  for(const [path,original] of originals){
    assert.equal(snapshot[path]?.bytes,original.bytes.length,path);
    assert.equal(snapshot[path]?.sha256,hash(original.bytes),path);
    assert.equal(snapshot[path]?.executable,original.executable,path);
  }

  // Create a fixture-only Git HEAD. The real project export runs up to the
  // first Docker call, where the test stops before any daemon interaction.
  await git(workspace,['init','--template=']);await git(workspace,['add','--all']);
  const indexTree=await git(workspace,['write-tree']);
  const H=await git(workspace,['-c','user.name=Fixture','-c','user.email=fixture@local','-c','commit.gpgSign=false','commit-tree',indexTree,'-m','Self-host source fixture']);
  await git(workspace,['update-ref','HEAD',H]);
  const plan=JSON.stringify({schemaVersion:2,executor:{kind:'docker',client:process.execPath,endpoint:'unix:///unused.sock',image:'tongxu-fixture:current',node:'/usr/bin/node'},
    tools:[{id:'fixture',argv:['/usr/bin/node','--version'],timeoutMs:1000}]});
  const testPlan=join(root,'plan.json');await writeFile(testPlan,plan);
  const run=join(root,'export'),beforeDocker=new Error('fixture reached the Docker boundary');
  const runtime=t.mock.method(DockerRuntime,'prepare',async()=>{throw beforeDocker;});
  await assert.rejects(testProject(workspace,run,{sourceCandidate:{kind:'local-git',repository:'fixture/tongxu',pr:null,H,B:H,target:'main'},
    contract:'Exact full source export',materialPaths:[],protectedPaths:[],testPlan,testPlanSha256:hash(plan),dependencyHash:null,generatedDirectories:[],projectFiles:true}),error=>error===beforeDocker);
  assert.equal(runtime.mock.callCount(),1);
  const exported=join(run,'candidate-checkout');
  const input=JSON.parse(await readFile(join(run,'input.json'),'utf8'));
  assert.equal(input.T,indexTree);
  assert.equal(input.candidateTreeSha256,treeHash(snapshot));
  for(const [path,original] of originals){
    const target=join(exported,path);
    assert.deepEqual(await readFile(target),original.bytes,path);
    assert.equal((await lstat(target)).mode&0o111,original.executable,path);
  }
});
