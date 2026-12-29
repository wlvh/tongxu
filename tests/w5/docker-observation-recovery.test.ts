import {test,type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,realpath,writeFile,readFile,mkdir,readdir,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {selectExternalExecutable} from '../../src/external-executable.js';
import {DockerRuntime,failedDockerObservation} from '../../src/docker-sandbox.js';

async function fixture(t:TestContext){
  const root=await mkdtemp(join(await realpath(tmpdir()),'observation-'));
  const directory=join(root,'runtime'),client=join(root,'docker'),socket=join(root,'socket');
  t.after(()=>rm(root,{recursive:true,force:true}));
  const image='sha256:'+'a'.repeat(64);
  const config={kind:'docker',client,endpoint:'unix://'+socket,image,node:'/usr/bin/node'};
  await writeFile(client,`#!/bin/sh
case "$5" in
  info) echo '{"OSType":"linux","ID":"test","ServerVersion":"1"}' ;;
  image) echo '[{"Id":"${image}","Os":"linux","Config":{}}]' ;;
  *) exit 2 ;;
esac
`,{mode:0o700});
  const settings=join(directory,'client-config');
  await mkdir(settings,{recursive:true,mode:0o700});
  const record=(args:string[],exit:number)=>({
    argv:['--host',config.endpoint,'--config',settings,...args],executableSelection:selectExternalExecutable(client),
    startedAt:'2026-01-01T00:00:00.000Z',finishedAt:'2026-01-01T00:00:00.000Z',exit,stdout:'',stderr:'connection unavailable'
  });
  const info=record(['info','--format','{{json .}}'],0),inspect=record(['image','inspect',image],1);
  const infoPath=join(directory,'call-'+randomUUID()+'.json'),inspectPath=join(directory,'call-'+randomUUID()+'.json');
  const put=(file:string,value:unknown)=>writeFile(file,JSON.stringify(value,null,2)+'\n',{mode:0o600});
  await put(infoPath,info);await put(inspectPath,inspect);
  return {directory,settings,socket,config,infoPath,inspectPath,info,inspect,put};
}

test('recovery requires the original read-only requests and a definite failed observation',async t=>{
  const {directory,config,inspectPath,info,inspect,put}=await fixture(t);
  const read=()=>failedDockerObservation(config,directory);
  assert.match(await read(),/^[0-9a-f]{64}$/);
  for(const other of [
    {...config,image:'sha256:'+'b'.repeat(64)}, {...config,endpoint:'unix:///different'}, {...config,image:'unbound:tag'}
  ])await assert.rejects(failedDockerObservation(other,directory));
  for(const invalid of [
    info,{...inspect,exit:0},{...inspect,exit:-1},{...inspect,exit:null},
    {...inspect,argv:[...inspect.argv.slice(0,4),'create',config.image]},
    {...inspect,executableSelection:{...inspect.executableSelection,sha256:'b'.repeat(64)}},
    {...inspect,startedAt:'2025-12-31T00:00:00.000Z'}, {...inspect,finishedAt:null},
    {...inspect,stderr:undefined},{...inspect,containerId:'unknown'}
  ]){
    await put(inspectPath,invalid);
    await assert.rejects(read());
  }
  await rm(inspectPath);
  await assert.rejects(read());
});

test('an extra call, any probe or connection evidence, and a nonempty config each block another attempt',async t=>{
  const {directory,settings,config,info,put}=await fixture(t);
  for(const path of ['probe','connection.json','call-'+randomUUID()+'.json','client-config/config.json','observation-continuation.json']){
    const file=join(directory,path);
    if(path==='probe')await mkdir(file);else await put(file,info);
    await assert.rejects(failedDockerObservation(config,directory));
    await rm(file,{recursive:true});
  }
  assert.deepEqual(await readdir(settings),[]);
});

test('only one controller can enter the probe after the original failed observation',
 {skip:!process.getuid?.()||!process.getgid?.()},async t=>{
  const {directory,socket,config,infoPath,inspectPath,inspect,put}=await fixture(t);
  const server=createServer();
  server.listen(socket);await once(server,'listening');
  t.after(()=>{server.close();});
  const digest=await failedDockerObservation(config,directory);
  const original=await Promise.all([infoPath,inspectPath].map(path=>readFile(path)));
  const probe=t.mock.method(DockerRuntime.prototype,'run',async()=>({
    status:'completed',exitCode:0,stdout:Buffer.from(JSON.stringify({node:process.version,uid:process.getuid!(),
      sqliteTransactions:true,seccomp:true,noNewPrivileges:true,capabilitiesEmpty:true}))
  }));
  const start=()=>DockerRuntime.prepare(config,directory,undefined,digest);
  await assert.rejects(DockerRuntime.prepare(config,directory));
  await assert.rejects(DockerRuntime.prepare({...config,node:'/other'},directory,undefined,digest));
  await put(inspectPath,{...inspect,stderr:'changed'});
  await assert.rejects(start(),/docker_failed_observation_changed/);
  await put(inspectPath,inspect);
  assert.equal(probe.mock.callCount(),0);
  const results=await Promise.allSettled([start(),start()]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  await assert.rejects(start());
  assert.equal(probe.mock.callCount(),1);
  assert.deepEqual(await Promise.all([infoPath,inspectPath].map(path=>readFile(path))),original);
});
