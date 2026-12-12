import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import test from 'node:test';
import {parseDockerConfig} from '../../src/docker-sandbox.js';
import type {ProjectChatScope} from '../../src/project-chat.js';
import {prepareProjectRepair} from '../../src/project-repair.js';
import {firstCodingWorkflowRevision} from '../../src/coding-workflow-source.js';
import {ProjectWork} from '../../src/project-work.js';
import {readWorkProposal} from '../../src/project-work-preparation.js';
import {ProjectWorkStore} from '../../src/project-work-store.js';
import {exists,git} from '../../src/repair-workspace.js';
import {hash} from '../../src/snapshot.js';
import {planAndReviewSupplement} from '../../src/project-supplement-planning.js';
import {withQueueRepairLock} from '../../src/queue-repair.js';
import {dockerProtocolFixture} from '../w2/docker-protocol-fixture.js';
import {fixture} from '../w5/repair-fixture.js';

test('an older shared supplement member acquires its planning lock without changing its receipt ID',async t=>{
  const native=await fixture(t),directory=join(native.root,'supplement-planning');
  await mkdir(directory);
  const operation=randomUUID(),receipt=operation.replaceAll('-',''),requestId='supplement-'+receipt;
  const H='a'.repeat(40),repository='fixture/reception',body='Original Issue body';
  const input={repository,requestId,H1:H,text:'Original supplement',target:{source:'work-exact',requestId:randomUUID(),task:'b'.repeat(64),operation:randomUUID()}};
  const source={input,source:{repository,H,path:native.root},issue:{
    number:1,body,bodySha256:hash(body),url:'https://github.com/fixture/reception/issues/1'
  }};
  const peer={tool:'kimi' as const,executable:native.config.codexExecutable,model:'fixture',effort:null,resolvedModel:null,
    settingsRevision:0,role:'verifier_impact' as const,project:{account:1,repository:1,nodeId:'fixture'},catalogObservedAt:new Date().toISOString()};
  const configPath=process.env.TONGXU_TEST_DOCKER_CONFIG;
  assert.ok(configPath,'TONGXU_TEST_DOCKER_CONFIG is required for the project test suite');
  const verification=parseDockerConfig(JSON.parse(await readFile(configPath,'utf8')));
  const checked=new Error('checked original receipt before preparation');
  const unexpected=()=>assert.fail('Review must remain unsent');
  await assert.rejects(planAndReviewSupplement(native.root,source,peer,native.config,verification,async()=>{
    assert.equal(source.input.requestId,requestId);
    await assert.rejects(withQueueRepairLock(directory,operation,async()=>unexpected()),/queue_repair_controller_active/);
    throw checked;
  },unexpected,()=>false,unexpected,unexpected),error=>error===checked);
  assert.equal(await exists(join(directory,requestId)),false);
  await withQueueRepairLock(directory,operation,async()=>{});
});

for(const mode of ['current','selection-at-last-tool','issue-before-input','head-at-final','stop-at-final'] as const){
  test('preparation current reads and exact capture: '+mode,async t=>{
    const configPath=process.env.TONGXU_TEST_DOCKER_CONFIG;
    if(!configPath)throw new Error('TONGXU_TEST_DOCKER_CONFIG is required for the project test suite');
    const {endpoint}=parseDockerConfig(JSON.parse(await readFile(configPath,'utf8')));
    const docker=await dockerProtocolFixture(t,endpoint);
    const native=await fixture(t),repositoryPath=join(native.root,'repository'),root=join(native.root,'works');
    await mkdir(repositoryPath);
    await git(repositoryPath,['init','--initial-branch=main']);
    await writeFile(join(repositoryPath,'code.mjs'),'export const value=1;\n');
    await git(repositoryPath,['add','--all']);
    await git(repositoryPath,['-c','user.name=Fixture','-c','user.email=fixture@local','commit','-m','Preparation fixture']);
    await git(repositoryPath,['remote','add','origin','https://github.com/fixture/current.git']);
    const H=await git(repositoryPath,['rev-parse','HEAD']);
    const scope={account:{id:1,login:'fixture'},repository:{id:2,nodeId:'R_FIXTURE',fullName:'fixture/current',defaultHead:H},generation:1} as ProjectChatScope;
    const id=randomUUID(),directory=join(root,'works',id,'version-1','preparation');
    const body='Original fixed Issue body',issue={number:1,title:'Fixed Issue',body,url:'https://github.com/fixture/current/issues/1',defaultHead:H,defaultBranch:'main'};
    const proposal={goal:'Keep the value visible',acceptance:['The value is visible'],allowedPaths:['code.mjs'],materialPaths:['code.mjs'],protectedPaths:[],
      validation:{description:'Check fixed value',script:"import assert from 'node:assert/strict';import {value} from './code.mjs';assert.equal(value,1);"},questions:[],report:'Explicit preparation fixture'};
    const script=await readFile(native.config.codexExecutable,'utf8');
    await writeFile(native.config.codexExecutable,script
      .replace("if(mode==='host-unavailable'&&turn===1)","if(context.kind==='project_work_engineering_preparation'){tool('tongxu_repository_files',{});return;}if(mode==='host-unavailable'&&turn===1)")
      .replace("if(m.error)return;const v=",`if(context.kind==='project_work_engineering_preparation'){
        if(!m.error&&stage==='tongxu_repository_files'){tool('tongxu_repository_file',{path:'code.mjs'});return;}
        finish({candidateH:context.source.H,decision:'confirmed',proposal:${JSON.stringify(proposal)}});return;
      }if(m.error)return;const v=`));
    const config={root,executor:{path:native.configPath,sha256:hash(await readFile(native.configPath))},verification:docker.config,
      owner:{ownerId:1,executorId:1,ghExecutable:native.config.codexExecutable,ghSha256:hash(await readFile(native.config.codexExecutable)),executionKind:'fixture',maxObservationAgeMs:300000,maxGrantDurationMs:60000}};
    const path=join(native.root,'work.json'),configBytes=JSON.stringify(config);await writeFile(path,configBytes);
    const frames=async(name:string)=>{
      const path=join(directory,'native',name);
      return await exists(path)?(await readFile(path,'utf8')).trim().split('\n').filter(Boolean).map(line=>JSON.parse(line)):[];
    };
    const checks:string[]=[],checkedObservations:number[]=[];
    const phase=async()=>{
      const received=await frames('stdout.ndjson');
      if(received.some(row=>row.method==='turn/completed'))return 'final';
      const tools=received.filter(row=>row.method==='item/tool/call');
      if(tools.length)return tools.at(-1).params.tool as string;
      return (await frames('stdin.ndjson')).some(row=>row.method==='account/rateLimits/read')?'before-input':'setup';
    };
    let issueReads=0,stopping:ReturnType<ProjectWork['stop']>|undefined;
    const work=await ProjectWork.open({path,sha256:hash(configBytes)},async()=>{
      issueReads++;
      if(mode==='issue-before-input'&&issueReads>1)return {...issue,body:'Different current Issue body'};
      if(mode==='head-at-final'&&await phase()==='final')return {...issue,defaultHead:'a'.repeat(40)};
      return issue;
    },async()=>{
      const at=await phase();checks.push(at);
      if(at.startsWith('tongxu_')){
        const path=join(directory,'observations.json');
        checkedObservations.push(await exists(path)?JSON.parse(await readFile(path,'utf8')).length:0);
      }
      if(mode==='selection-at-last-tool'&&at==='tongxu_repository_file')throw new Error('github_project_selection_changed');
      if(mode==='stop-at-final'&&at==='final')stopping=work.stop(scope,id);
    },async()=>assert.fail('implementation controls must not be opened during preparation'),mode==='current'?()=>firstCodingWorkflowRevision:undefined);
    t.after(()=>work.drain());
    const store=await ProjectWorkStore.open(root);t.after(()=>store.close());
    store.create(scope,{id,conversationId:randomUUID(),goal:proposal.goal,issue:{...issue,bodySha256:hash(body)},
      ...(mode==='current'?{workflowRevision:firstCodingWorkflowRevision}:{}),
      createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),revision:0,version:0,requestId:randomUUID(),stage:'draft',problem:null,events:[]});
    store.setSettings(scope,{repositoryPath,verified:true});
    await work.prepare(scope,id,{goal:proposal.goal});
    const deadline=Date.now()+15000;
    while(store.get(scope,id).stage==='preparing'||store.get(scope,id).version===0){
      assert.ok(Date.now()<deadline,JSON.stringify(store.get(scope,id)));
      await new Promise(resolve=>setTimeout(resolve,20));
    }
    const saved=store.get(scope,id),wire=await frames('stdin.ndjson');
    const actualTools=(await frames('stdout.ndjson')).filter(row=>row.method==='item/tool/call');
    const successful=actualTools.filter(row=>wire.some(reply=>reply.id===row.id&&reply.result));
    if(mode==='current'){
      assert.equal(saved.stage,'prepared',String(saved.problem));
      assert.equal(saved.preparation?.workflowPrompt?.revision,firstCodingWorkflowRevision);
      assert.equal(saved.preparation?.H,H);
      assert.equal(successful.length,2);
      assert.deepEqual(checks.filter(at=>at.startsWith('tongxu_')||at==='final'),['tongxu_repository_files','tongxu_repository_file','final']);
      assert.deepEqual(checkedObservations,[1,2]);
      assert.ok(checks.includes('before-input'));assert.equal(issueReads,3);
      const counts=[checks.length,issueReads],names=['input.json','observations.json','native/stdin.ndjson','native/stdout.ndjson','native/completed.json'];
      const captures=await Promise.all(names.map(name=>readFile(join(directory,name))));
      const source={path:repositoryPath,H,repository:scope.repository.fullName};
      assert.equal((await readWorkProposal(directory,source)).ready,true);
      assert.equal((await work.detail(scope,id)).draft.stage,'prepared');
      assert.deepEqual([checks.length,issueReads],counts);
      assert.deepEqual(await Promise.all(names.map(name=>readFile(join(directory,name)))),captures);
      // Main moved forward; the old objects and the untouched Issue still admit this preparation.
      const commit=(args:string[])=>git(repositoryPath,['-c','user.name=Fixture','-c','user.email=f@local',...args]);
      await commit(['commit','--allow-empty','-m','new main']);
      issue.defaultHead=await git(repositoryPath,['rev-parse','HEAD']);
      await work['unchanged'](scope,saved);
      await assert.rejects(work['checkIntegrationSource'](scope,saved,{target:'main',B:H}),/integration_preview_changed/);
      await work['checkIntegrationSource'](scope,saved,{target:'main',B:issue.defaultHead});
      const other=await commit(['commit-tree',H+'^{tree}','-m','unrelated root with the same tree']);
      await assert.rejects(work['checkPreparedSource'](scope,saved,issue,other),/source_changed_prepare_again/);
      await assert.rejects(work['checkPreparedSource'](scope,saved,{...issue,body:'Changed'},issue.defaultHead),/source_changed_prepare_again/);
      // Both ordinary scopes have zero additional protected files. Build each real Git workspace.
      const testPlan=join(root,'checked-tests.json'),testBytes=JSON.stringify({schemaVersion:2,executor:docker.config,
        tools:[{id:'work-acceptance',argv:[docker.config.node,'--input-type=module','--eval',proposal.validation.script],timeoutMs:30000}]});
      await writeFile(testPlan,testBytes);
      for(const projectFiles of [false,true]){
        const target=join(root,projectFiles?'project-workspace':'files-workspace'),path=target+'.json';
        const request={schemaVersion:1,kind:'tongxu-project-repair-request',executionRoot:target,objects:repositoryPath,
          candidate:{kind:'local-git',repository:'local/issue-implementation-source',pr:null,H,B:H,target:'main'},
          allowedPaths:projectFiles?[]:proposal.allowedPaths,materialPaths:proposal.materialPaths,protectedPaths:proposal.protectedPaths,
          ...(projectFiles?{projectFiles:true}:{materialView:'selected_files'}),contract:proposal.goal,testPlan,testPlanSha256:hash(testBytes),
          findings:[],generatedDirectories:[],demonstrationFixture:true,authorization:{allowRepair:true,allowReconcileEnded:false,maxRepairRounds:1,source:'Fixture Owner scope'}};
        await writeFile(path,JSON.stringify(request));
        const fixed=await prepareProjectRepair(native.configPath,path,target,true),workspace=JSON.parse(await readFile(fixed.plan,'utf8')).workspace;
        assert.equal(await git(workspace,['rev-parse','HEAD']),H);
        assert.equal(await readFile(join(workspace,'code.mjs'),'utf8'),'export const value=1;\n');
      }
      assert.deepEqual(await Promise.all(names.map(name=>readFile(join(directory,name)))),captures);
      return;
    }
    assert.equal(saved.stage,'needs_input');
    const problem={
      'selection-at-last-tool':'github_project_selection_changed',
      'issue-before-input':'project_work_source_changed_prepare_again',
      'head-at-final':'project_work_source_changed_prepare_again',
      'stop-at-final':'project_work_preparation_stopped'
    }[mode];
    assert.equal(saved.problem,problem);
    assert.equal(await exists(join(directory,'native','completed.json')),false);
    assert.equal(wire.filter(row=>row.method==='turn/start').length,mode==='issue-before-input'?0:1);
    assert.equal(successful.length,mode==='issue-before-input'?0:mode==='selection-at-last-tool'?1:2);
    if(mode==='head-at-final'||mode==='stop-at-final')assert.ok((await frames('stdout.ndjson')).some(row=>row.method==='turn/completed'));
    if(mode==='stop-at-final')assert.equal((await stopping)?.stopRequested,true);
    await assert.rejects(readWorkProposal(directory,{path:repositoryPath,H,repository:scope.repository.fullName}));
    assert.equal((await work.detail(scope,id)).draft.preparation?.proposal,undefined);
  });
}
