import {AsyncLocalStorage} from 'node:async_hooks';
import fsSync from 'node:fs';
import fsPromises from 'node:fs/promises';
import {LiveProcess} from '../../src/live-process.js';
import {projectSupplementReviewMessages} from '../../src/project-supplement-review.js';
import {ProjectWork} from '../../src/project-work.js';
import {IssueImplementations} from '../../src/issue-implementation-store.js';
import {assertWorkCurrent} from '../../src/project-work-current.js';
import {runValidationCorrection} from '../../src/issue-implementation.js';
import {observeValidationFailure,checkValidationWorkspace,readFailedValidationTests} from '../../src/implementation-validation.js';
import {AuthorityRecords} from '../../src/authority-store.js';
import {DockerRuntime,parseDockerConfig} from '../../src/docker-sandbox.js';
import {ExtraCliSession} from '../../src/additional-cli.js';
import childProcess from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';
import {randomUUID} from 'node:crypto';
import {additionalFixture} from '../w7/additional-cli-fixture.js';
import {startWorkbench} from '../../src/workbench.js';
import {FormalReviewControls} from '../../src/formal-review-controls.js';
import {ProjectChat,type ProjectChatScope} from '../../src/project-chat.js';
import type {GitHubReaderFactory} from '../../src/github-projects.js';
import {canonical} from '../../src/comparison.js';
import {BoundedCodexSession,findingSchema,projectSecretarySchema} from '../../src/repair-native.js';
import {firstCodingWorkflowRevision,readCodingWorkflowRevision,readCodingWorkflowSource} from '../../src/coding-workflow-source.js';
import {AISettings,currentAIChoice} from '../../src/ai-settings.js';
import {prepareWorkProposal} from '../../src/project-work-preparation.js';
import {runProjectIssueReview} from '../../src/project-issue-review.js';
import type {SupplementVerification} from '../../src/project-supplement-planning.js';
import {readProjectIssueDraft,runProjectIssueDraft} from '../../src/project-issue-draft.js';
import {formalFixture} from '../w5/formal-round-fixture.js';
import {merge,receive} from '../merge/formal-delivery-fixture.js';
import {sourceFixture} from '../events/source-fixture.js';
import {sourceTick} from '../../src/event-tick.js';
import {readEventSource} from '../../src/event-source.js';
import {page as workbenchPage} from '../w7/github-projects-ui-fixture.js';
import {workPreparationInstructionsV3} from '../../src/project-work-contract.js';
import {workValidationInvocation,workPreparationBudgets} from '../../src/work-validation-invocation.js';
import {ProjectWorkStore,workProjectKey} from '../../src/project-work-store.js';
import {DatabaseSync} from 'node:sqlite';
import { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdir, writeFile, readFile, readdir, rm, rename } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { revokeInOtherProcess } from '../w5/repair-fixture.js';
import {prepareProjectRepair,projectModelTestResult} from '../../src/project-repair.js';
import {runMessages} from '../../src/messages.js';
import {IssueImplementationControls} from '../../src/issue-implementation-controls.js';
import {QueueStore} from '../../src/queue-store.js';
import {linkTaskCandidate} from '../../src/tasks.js';
import { git, tree, exists, RepairTools} from '../../src/repair-workspace.js';
import { hash } from '../../src/snapshot.js';
import {prepareWorkEnvironment} from '../../src/project-work-environment.js';
import {docker, implementationProject, readonlyImplementationFixture, waitForTestThenTimeout, implementationClaim, endedTimeoutTest, stopImplementationInOtherProcess} from './fixture.js';

type CorrectionBoundary='billing-read'|'after-registration'|'failure-after-registration'|'workspace-after-registration'|'revoke-after-registration'|
  'cold-stopped-pass'|'cold-stopped-fail'|'issue-facts'|'shared-issue-facts';
type PublishedRecovery='correction'|'first-input'|'revoked';
type CombinationRecovery='authority'|'receipt-pass'|'receipt-fail'|'local-review'|'formal-currentness'|
  'stop-before-start'|'revoke-before-start'|'stop-at-start'|'revoke-at-start';
function changeCombinationAuthority(change:{workRoot:string;store:string;id:string;account:unknown;repository:unknown;
    kind:'stop'|'revoke';authorization:string}){
  const workModule=new URL('../../src/project-work-store.js',import.meta.url).href;
  const queueModule=new URL('../../src/queue-store.js',import.meta.url).href;
  const ownerModule=new URL('../../src/authority-source.js',import.meta.url).href;
  const script=`
    import {DatabaseSync} from 'node:sqlite';
    import {ProjectWorkStore} from ${JSON.stringify(workModule)};
    import {QueueStore} from ${JSON.stringify(queueModule)};
    import {fixtureOwnerObservation} from ${JSON.stringify(ownerModule)};
    const x=JSON.parse(process.argv[1]),scope={account:x.account,repository:x.repository};
    const db=new DatabaseSync(x.kind==='stop'?x.workRoot+'/preparations.sqlite':x.store+'/queue.sqlite');
    try{db.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE; ROLLBACK');}
    catch(error){if(error.errcode!==5)throw error;console.log('busy');process.exit(0);}
    finally{db.close();}
    if(x.kind==='stop'){
      const store=await ProjectWorkStore.open(x.workRoot);
      try{const draft=store.get(scope,x.id);store.save(scope,{...draft,stopRequested:true,problem:'project_work_stopped'},draft.revision);}
      finally{store.close();}
    }else{
      const queue=await QueueStore.open(x.store),authority=queue.authority();
      try{
        const {profile}=authority.configuration();
        const p=authority.prepare('combination-fixture-revoke',Buffer.from(JSON.stringify({kind:'revoke',decision:x.authorization})));
        const id=7100000011,at=new Date().toISOString(),node='IC_combination_revoke';
        const issue='https://api.github.com/repos/'+profile.repository+'/issues/'+profile.issue;
        const url='https://github.com/'+profile.repository+'/issues/'+profile.issue+'#issuecomment-'+id;
        const body=p.ownerComment;
        const comment={id,node_id:node,body,user:{id:profile.ownerId,type:'User'},created_at:at,updated_at:at,issue_url:issue,html_url:url};
        const graph={data:{viewer:{databaseId:profile.executorId},node:{__typename:'IssueComment',id:node,fullDatabaseId:String(id),
          body,author:{__typename:'User',databaseId:profile.ownerId},editor:null,lastEditedAt:null,createdAt:at,updatedAt:at,url,
          issue:{number:profile.issue,repository:{nameWithOwner:profile.repository}}}}};
        authority.apply(p.proposalSha256,fixtureOwnerObservation(profile,p.proposalSha256,id,
          Buffer.from(JSON.stringify(graph)),Buffer.from(JSON.stringify(comment)),at));
      }finally{queue.close();}
    }
    console.log('committed');
  `;
  return childProcess.execFileSync(process.execPath,['--input-type=module','-e',script,JSON.stringify(change)],{encoding:'utf8',timeout:8000}).trim();
}
export type CompositionMemberProbe=(member:{
  workspace:string;H:string;B:string;target:string;store:string;task:string;projectWork:{path:string;sha256:string};
  issue:import('../../src/project-work-store.js').ProjectWorkDraft['issue'];
  scope:import('../../src/queue-evidence.js').QueueContext['scope'];
})=>Promise<{pending:()=>Promise<void>;settled:(criterion:import('../../src/project-work-integration-preview.js').WorkIntegrationCriteria)=>Promise<void>}>;

export async function firstUseProjectWork(t:TestContext,fault?:string,direct=false,correctionBoundary?:CorrectionBoundary,publishedRecovery?:PublishedRecovery,combinationRecovery?:CombinationRecovery,compositionProbe?:CompositionMemberProbe){
 const receiptOnly=fault==='project-development-receipt';
 const legacyResume=fault==='project-development-legacy-resume';
 if(receiptOnly||legacyResume)fault='project-development';
 const factualDelivery=fault==='ordinary-factual-revision',historicalDirectory=fault==='ordinary-historical-directory';
 const materialChange=fault==='ordinary-formal-material-change';
 const deliveryBinding=fault==='ordinary-delivery-binding'||factualDelivery||historicalDirectory||materialChange;
 const adoptionBinding=fault==='workflow-adoption-binding'||deliveryBinding,registeredStart=fault==='project-new-file-registered-validation';
 const resumedPreparation=fault==='project-reviewed-partial-preparation';
 const largeDeliveryExplanation=fault==='project-large-delivery-explanation';
 const reusedGrantRestart=fault?.startsWith('readonly-reused-grant-')===true;
 let reusedWorkId:string|undefined;
 const apiApproval=fault==='project-api-confirm';
 const registeredNoDelegation=apiApproval||fault==='project-new-file-first-without-delegation'||resumedPreparation||reusedGrantRestart||largeDeliveryExplanation;
 const registeredFirst=fault==='project-new-file-first-validation'||registeredNoDelegation,registeredBuild=fault==='project-new-file-registered-build';
 const registeredCase=registeredStart||registeredFirst||registeredBuild;
 const sharedExpired=fault==='shared-expired-grant';
 const sharedPreviewRecovery=fault==='shared-verification-recover-init';
 const sharedInstallation=fault==='shared-installation';
 const sharedRetag=fault==='shared-interface-retag';
 const preparationRetag=fault==='preparation-image-retag';
 const sharedEnvironmentMismatch=fault==='shared-work-environment-mismatch';
 const sharedLegacy=fault?.startsWith('shared-legacy-');
 const legacyBound=fault==='shared-legacy-bound-member',legacyRetry=fault==='shared-legacy-retry-review';
 const sharedCase=sharedExpired||fault==='shared-interface-pass'||fault==='shared-interface-fail'||sharedInstallation||sharedPreviewRecovery||sharedEnvironmentMismatch||sharedRetag||sharedLegacy;
 const projectRepository=sharedInstallation?'wlvh/tongxu':'fixture/reception';
 const supplementEnvironment=fault==='supplement-work-environment';
 const legacySupplementEnvironment=fault==='supplement-legacy-environment';
 const supplementRevision=fault==='supplement-review-revision'||supplementEnvironment||legacySupplementEnvironment;
 const issueRecovery=fault==='review-recovery-issue'||fault==='review-recovery-sent';
 const expiresAfterClose=fault==='readonly-project-grant-expires-after-close';
 const expiredRestart=fault==='readonly-project-expired-grant'||expiresAfterClose;
 const stoppedReadonly=fault==='readonly-project-stop';
 const readonlyRegisteredRevoked=fault==='readonly-first-registered-revoked';
 const readonlyFirstRegistered=fault==='readonly-first-registered-test'||readonlyRegisteredRevoked;
 const readonlyTests=fault==='readonly-project-test'||readonlyFirstRegistered||stoppedReadonly||expiredRestart,projectReadonly=fault==='readonly-project-restart'||readonlyTests;
 const thirdBodyAfterStop=fault==='issue-revision-stop-third-body';
 const stopBeforePatch=fault==='issue-revision-stop'||thirdBodyAfterStop;
 const hiddenIssueBlockers=fault==='issue-revision-hidden-blockers';
 const linkedRevisionRecovery=fault==='issue-revision-linked-work'||fault==='issue-revision-linked-original-recovery';
 const bothIssueRework=fault==='issue-revision-linked-work';
 const carryIssueBlockers=hiddenIssueBlockers||bothIssueRework;
 const retainedIssueFindings=bothIssueRework?3:2;
 const issueRevisionCase=fault==='issue-revision'||linkedRevisionRecovery||carryIssueBlockers||fault==='issue-revision-legacy'||stopBeforePatch;
 const adoptedReview=adoptionBinding||registeredCase||projectReadonly||sharedCase||supplementRevision||issueRecovery||['workflow-default','workflow-same-issue','project-new-file','project-new-file-approval-first-send','project-new-file-approval-catalog','project-development','project-development-failure','preparation-large-file'].includes(fault!);
 let existingPlan=adoptedReview?'\n\n## 用户视角验收计划与关闭条件\n- Run the registered tool and verify the ordinary result.':'';
 const f=await implementationProject(t);if(fault==='literal-large'){const path=join(f.objects,'src/normalize.mjs'),text=await readFile(path,'utf8');await writeFile(path,text+'\n// padding\n// '+'合成UTF8不可变原文'.repeat(8500));await git(f.objects,['add','.']);await git(f.objects,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','synthetic large UTF8 source']);}if(fault==='validation-large'){for(const [path,bytes] of [['src/normalize.mjs',190000],['src/index.mjs',195000]] as Array<[string,number]>){const text=await readFile(join(f.objects,path),'utf8');await writeFile(join(f.objects,path),text+'\n// '+ 'x'.repeat(bytes-Buffer.byteLength(text)-4));}await git(f.objects,['add','.']);await git(f.objects,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','large editable fixture']);}await git(f.objects,['remote','add','origin','https://github.com/'+projectRepository+'.git']);await writeFile(join(f.objects,'unselected-large.txt'),'private unused text '.repeat(fault?.startsWith('project-development')?5:20000));await git(f.objects,['add','.']);await git(f.objects,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','real repository shape']);for(const name of ['policy-a.md','policy-b.md','policy-c.md'])await writeFile(join(f.objects,name),'Supporting fixed policy. '.repeat(fault==='validation-large'?1500:6000));await git(f.objects,['add','.']);await git(f.objects,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','bounded read-only policy materials']);
 const proposal={goal:'Preserve trim/default and implement the optional fallback',acceptance:['Blank with Draft returns Draft','Default remains Untitled'],allowedPaths:['validation-large','literal-large'].includes(fault!)?['src/normalize.mjs','src/index.mjs','README.md']:['src/normalize.mjs'],materialPaths:['src/normalize.mjs','src/index.mjs','test/normalize.test.mjs','README.md','policy-a.md','policy-b.md','policy-c.md'],protectedPaths:['test/normalize.test.mjs','policy-a.md','policy-b.md','policy-c.md'],validation:{description:'Actual normalized optional fallback',script:"import assert from 'node:assert/strict';import fs from 'node:fs';import{normalizeLabel}from './src/index.mjs';assert.equal(fs.existsSync('.git'),false);assert.equal(normalizeLabel('  Alpha  '),'Alpha');assert.equal(normalizeLabel(' '),'Untitled');assert.equal(normalizeLabel(' ','Draft'),'Draft');"},questions:[],report:'Protocol preparation read actual source; this is not real model acceptance.'};
 if(combinationRecovery==='receipt-fail')proposal.validation.script+="\nassert.equal(fs.existsSync('upstream.md'),false);";
 if(fault==='preparation-large-file'){
   await writeFile(join(f.objects,'large-validation.mjs'),'//'+ 'a'.repeat(65533)+'界read'+ 'z'.repeat(200000));
   await git(f.objects,['add','--','large-validation.mjs']);
   await git(f.objects,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','large tracked UTF-8 test material']);
   proposal.materialPaths.push('large-validation.mjs');
   proposal.validation.script+="\nconst large=fs.readFileSync('./large-validation.mjs','utf8');assert.equal(Buffer.byteLength(large),265542);assert.ok(large.includes('界read'));";
   const {AISettings}=await import('../../src/ai-settings.js');
   const {firstCodingWorkflowRevision}=await import('../../src/coding-workflow-source.js');
   t.mock.method(AISettings.prototype,'workflowRevision',()=>firstCodingWorkflowRevision);
 }
 if(fault==='validation-legacy'){
  const editorPath='.vscode/launch.json';
  await mkdir(join(f.objects,'.vscode'));
  await writeFile(join(f.objects,editorPath),'{"configurations":[]}');
  await git(f.objects,['add','--',editorPath]);
  await git(f.objects,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','ordinary editor configuration']);
  proposal.materialPaths.push(editorPath);
  proposal.protectedPaths.push(editorPath);
 }
 if(fault==='project-development'||adoptionBinding||sharedCase){
  await writeFile(join(f.objects,'src/AGENTS.md'),'Preserve the exact download boundary. This rule applies to this folder.\n');
  await writeFile(join(f.objects,'AGENTS.md'),'Explicit project fixture. Keep original reports and registered tests.\n');
  await writeFile(join(f.objects,'SOP.md'),'Verify behavior through the actual source.\n');
  await writeFile(join(f.objects,'sample.js'),'export const value=1;\n');
  await writeFile(join(f.objects,'test.mjs'),"import test from 'node:test';import assert from 'node:assert/strict';import {value} from './sample.js';test('formal repair contract',()=>assert.equal(value,4));\n");
  await writeFile(join(f.objects,'src/caller.mjs'),"import {normalizeLabel} from './normalize.mjs';\nexport const caller = label => normalizeLabel(label);\n");
  await git(f.objects,['add','--','src/AGENTS.md','AGENTS.md','SOP.md','sample.js','test.mjs','src/caller.mjs']);
  await git(f.objects,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','add scoped original rules']);
  proposal.materialPaths.push('AGENTS.md','src/AGENTS.md');
  proposal.protectedPaths.push('AGENTS.md','src/AGENTS.md');
 }
 if(fault?.startsWith('project-new-file')||resumedPreparation||reusedGrantRestart||largeDeliveryExplanation){
   proposal.allowedPaths=[];
   proposal.materialPaths=['README.md'];
   proposal.protectedPaths=['README.md'];
   proposal.goal='Add a standalone module';
   proposal.acceptance=['The new module exports value 1'];
   const entrypoint=registeredCase?'index':'standalone';
   proposal.validation={description:'Validate the actual new module',script:"import assert from 'node:assert/strict';import {value} from './src/"+entrypoint+".mjs';assert.equal(value,1);"};
 }
 const registeredPath='verification/first-work.mjs',registeredScript=readonlyFirstRegistered?
   "import assert from 'node:assert/strict';\nimport {normalizeLabel} from '../src/index.mjs';\nassert.equal(normalizeLabel(' ', 'Draft'), 'Draft');\n":
   "import assert from 'node:assert/strict';\nimport {value} from '../src/index.mjs';\nassert.equal(value, 1);\n";
 const ordinaryTest='test/draft-label.test.mjs',ordinaryCase='the public draft label preserves text and supplies Draft for blanks';
 const ordinaryBody='Expose the draft label through the public project entry point.'+
   '\n\n## 用户视角验收计划与关闭条件\n- Invoke the public draft label with whitespace and expect Draft.\n- Invoke it with padded text and expect the trimmed value.\n- Existing normalization continues to supply Untitled without an explicit fallback.';
 const typedCaller='src/api.ts',typedTest='test/draft-label.test.ts',typedModule='src/draft-label.ts';
 if(registeredBuild){
   await writeFile(join(f.objects,'package.json'),canonical({type:'module',scripts:{build:'tsc',test:'node --test dist/test/*.test.js'}}));
   await writeFile(join(f.objects,'tsconfig.json'),canonical({compilerOptions:{rootDir:'.',outDir:'dist',target:'ES2023',module:'NodeNext',strict:true,skipLibCheck:true,types:['node']},
     include:['src/**/*.ts','test/**/*.ts']}));
   await writeFile(join(f.objects,typedCaller),"export const draftLabel = (s: string) => s.trim() || 'Untitled';\n");
   await git(f.objects,['add','--','package.json','tsconfig.json',typedCaller]);
   await git(f.objects,['-c','user.name=fixture','-c','user.email=fixture@localhost','commit','-m','add a source-only TypeScript service']);
 }
 if(registeredFirst||registeredBuild||readonlyFirstRegistered){
   await mkdir(join(f.objects,'verification'));
   await writeFile(join(f.objects,registeredPath),registeredScript);
   await git(f.objects,['add','--',registeredPath]);
   await git(f.objects,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','register existing project verification for a new Issue']);
 }
 const H=await git(f.objects,['rev-parse','HEAD']);
 const readonlyFault=fault?.startsWith('readonly-')===true,validationFault=fault?.startsWith('validation-')===true,
   futureValidation=fault==='validation-future'||fault==='validation-large'||fault==='validation-cross-process-stop';
 const prepareOwner=AuthorityRecords.prototype.prepare;
 if(validationFault&&!futureValidation){
  // Model an authentic old product scope before it was prepared/applied; do
  // not edit an accepted proposal, event, capture or frozen plan.
  AuthorityRecords.prototype.prepare=function(id,raw){const p=JSON.parse(raw.toString());if(p.kind==='adopt_scope')p.body.constraints=p.body.constraints.filter((x:string)=>!x.startsWith('Implementer may read this frozen validation definition;'));return prepareOwner.call(this,id,Buffer.from(canonical(p)));};t.after(()=>{AuthorityRecords.prototype.prepare=prepareOwner;});
 }
 let code=await readFile(f.config.codexExecutable,'utf8');if(fault==='implementation-ai')code=code.replace("{model:'fixture-astra',supportedReasoningEfforts:[{reasoningEffort:'max'}]}","{model:'fixture-astra',supportedReasoningEfforts:[{reasoningEffort:'max'}]},{model:'fixture-second',supportedReasoningEfforts:[{reasoningEffort:'max'}]},{model:'fixture-owner',supportedReasoningEfforts:[{reasoningEffort:'max'}]}");
 const rejectedLegacyReport=String.raw`{"validation":{"script":"const re=/\d/;"}}`;
 if(fault==='preparation-typed-retry')code=code.replace("if(stage==='tongxu_read_file'){",`if(stage==='tongxu_repository_file'&&context.preparationVersion===3){finish({candidateH:context.source.H,decision:'confirmed',report:${JSON.stringify(rejectedLegacyReport)}});return;}if(stage==='tongxu_read_file'){`);
 code=code.replace("if(stage==='tongxu_read_file'){",`if(stage==='tongxu_repository_file'){const rejected=${fault==='preparation-questions'}&&!fs.existsSync(trace+'.preparation-question'),needsOwner=${fault==='preparation-typed-retry'}&&context.previousPreparation?.omitted==='project_work_previous_already_prepared';if(rejected){fs.writeFileSync(trace+'.preparation-question','1');emit({method:'item/completed',params:{threadId:thread.id,turnId:current,completedAtMs:99,item:{id:current+'-question',type:'agentMessage',phase:'final_answer',delivery:'async',questions:[{title:'Synthetic project test premise changed; propose a bounded adjustment.',options:null}],text:'Synthetic unaccepted question.'}}});}finish({candidateH:context.source.H,decision:rejected||needsOwner?'needs_owner':'confirmed',...(context.preparationVersion>=4?{proposal:{...${JSON.stringify(proposal)},questions:rejected||needsOwner?['Synthetic project test premise changed; propose a bounded adjustment.']:[]}}:{report:JSON.stringify({...${JSON.stringify(proposal)},questions:rejected||needsOwner?['Synthetic project test premise changed; propose a bounded adjustment.']:[]})})});return;}if(stage==='tongxu_read_file'){`);
 code=code.replace("if(mode==='host-unavailable'&&turn===1)","if(context.kind==='project_work_engineering_preparation'){if(![2,3,4,5].includes(context.preparationVersion)||context.validationEnvironment?.sourceMounted!==false||context.validationEnvironment?.networkAccess!==false)throw Error('fixture_environment_facts_required');tool('tongxu_repository_file',{path:'src/normalize.mjs'});return;}if(mode==='host-unavailable'&&turn===1)");
 if(fault==='preparation-large-file'){
   code=code.replace("tool('tongxu_repository_file',{path:'src/normalize.mjs'});return;}", "tool('tongxu_repository_file',{path:'large-validation.mjs'});return;}");
   code=code.replace("if(stage==='tongxu_repository_file'){const rejected=", `if(stage==='tongxu_repository_file'){
     const {data:d}=v, path='large-validation.mjs', phase=globalThis.readPhase??0;
     globalThis.readPhase=phase+1;
     globalThis.readBytes=(globalThis.readBytes??0)+Buffer.byteLength(m.result.contentItems[0].text);
     const {limitBytes,usedDataBytes,remainingDataBytes}=v.materialBudget;
     if(usedDataBytes!==globalThis.readBytes||usedDataBytes+remainingDataBytes!==limitBytes||limitBytes!==786432||remainingDataBytes<0)
       throw Error('preparation_response_budget_mismatch');
     if(d.unavailable==='preparation_material_budget_remaining'&&d.remainingDataBytes!==remainingDataBytes)
       throw Error('preparation_fallback_budget_mismatch');
     if(phase===0){if(d.unavailable!=='range_required'||d.H!==context.source.H)throw Error('expected_range_hint');tool('tongxu_repository_file',{path,startByte:0,byteCount:65536});return;}
     if(phase===1){if(d.nextByte!==65535||d.bytes!==65535)throw Error('split_utf8_character');tool('tongxu_repository_file',{path,contains:'界read'});return;}
     if(phase===2){if(d.matches.length!==1||d.matches[0].startByte!==65535||d.matches[0].byteCount!==7)throw Error('expected_exact_search');tool('tongxu_repository_file',{path,...d.matches[0]});return;}
     if(phase===3){if(d.text!=='界read'||d.nextByte!==65542)throw Error('unexpected_slice');tool('tongxu_repository_file',{path:'missing-selected-test.mjs'});return;}
     if(phase===4){
       if(d.unavailable!=='not_regular_tracked_file')throw Error('missing_lookup_should_return');
       tool('tongxu_repository_file',{path,contains:'x'.repeat(800000)});return;
     }
     if(phase===5&&(m.result.success!==true||d.unavailable!=='invalid_text_search'||
         Object.keys(v.arguments).length||Buffer.byteLength(m.result.contentItems[0].text)>1024))
       throw Error('oversized_search_should_return_bounded_observation');
     if(phase>=5&&!globalThis.budgetSeen){
       if(d.unavailable==='preparation_material_budget_remaining'){globalThis.budgetSeen=phase;tool('tongxu_repository_file',{path:'src/normalize.mjs'});return;}
       if(phase>18)throw Error('expected_budget_observation');
       tool('tongxu_repository_file',{path,startByte:65542,byteCount:65536});return;
     }
     if(phase===globalThis.budgetSeen+1){
       if(d.path!=='src/normalize.mjs'||!d.text)throw Error('small_read_should_fit_after_fallback');
       tool('tongxu_repository_file',{path,startByte:131078,byteCount:remainingDataBytes-970});return;
     }
     if(phase===globalThis.budgetSeen+2){
       if(!d.text||remainingDataBytes<365||remainingDataBytes>=410)throw Error('expected_near_boundary');
       tool('tongxu_repository_file',{path,contains:'x'.repeat(800000)});return;
     }
     if(d.unavailable!=='preparation_material_budget_remaining'||Object.keys(v.arguments).length)throw Error('expected_bounded_near_limit_fallback');
   }if(stage==='tongxu_repository_file'){const rejected=`);
 }
 if(fault==='project-development'){
   const nativeSuppl={...proposal,goal:'Retain downloads for strictly less than 24 hours',acceptance:['No download at the exact boundary'],validation:{description:'Retention boundary',replaces:[],script:"import assert from 'node:assert/strict';import {downloadAvailableAt} from './src/normalize.mjs';assert.equal(downloadAvailableAt(0,86399999),true);assert.equal(downloadAvailableAt(0,86400000),false);"}};
   const reportQueue={...proposal,goal:'Expose whether a report was queued before download',acceptance:['The report queue marker is true'],validation:{
     description:'Queued report marker',replaces:[],script:"import assert from 'node:assert/strict';import{reportQueued}from'./src/normalize.mjs';assert.equal(reportQueued,true);"}};
   const stage="if(stage==='tongxu_repository_file'&&context.issue.number===203&&context.userGoal==='Also add a retention deadline for the download.')";
   const shared="if(stage==='tongxu_repository_file'&&[202,203].includes(context.issue.number)&&context.userGoal==='Expose whether the report was queued before download.')";
   code=code.replace("if(stage==='tongxu_repository_file'){const rejected=",stage+'{finish({candidateH:context.source.H,decision:"confirmed",proposal:'+JSON.stringify(nativeSuppl)+'});return;}'+
     shared+'{const proposal='+JSON.stringify(reportQueue)+';if(context.issue.body.includes(\'"kind":"shared"\'))delete proposal.validation.replaces;finish({candidateH:context.source.H,decision:"confirmed",proposal});return;}'+"if(stage==='tongxu_repository_file'){const rejected=");
 }
 if(issueRevisionCase){
   const stage="if(mode==='host-unavailable'&&turn===1)";
   assert.ok(code.includes(stage));
   code=code.replace(stage,`if(context.material?.issue&&context.reviewedInputSha256){
     const revision=context.material.revision;
     const hidden=${JSON.stringify(hiddenIssueBlockers)},carry=${carryIssueBlockers},prior=hidden?'PASS':'REWORK_REQUIRED';
     if(revision&&(!revision.previousBody.includes('The original requirement')||revision.correctness.verdict!==prior||!revision.minimality.report||
       carry&&revision.unresolvedFindings?.length!==${retainedIssueFindings}))
       throw Error('fixture_missing_original_issue_review');
     const blocked=!revision&&(!hidden||context.peer===null);
     finish({candidateH:context.material.head,reviewedInputSha256:context.reviewedInputSha256,
       verdict:blocked?'REWORK_REQUIRED':'PASS',report:revision?'Exact I1 verified by OpenAI':'I0 lacks the blank-label fallback assertion',
       findings:blocked?[{id:'missing-fallback',priority:1,description:'Add the fallback to the acceptance plan',evidence:['I0 acceptance plan']},
         ...(carry&&context.peer===null?[{id:'saved-link',priority:1,description:'Verify the saved download link',evidence:['I0 acceptance plan']}]:[])]:[],
       coverageGaps:[],ownerQuestions:[]});return;
   }
   const draft=context.taskAndEvidence??context;
   if(m.params.outputSchema.properties.title){
     const input=context.material,hidden=${JSON.stringify(hiddenIssueBlockers)},revision=input&&context.correctness?.verdict===(hidden?'PASS':'REWORK_REQUIRED')&&context.minimality?.report&&
       (!${carryIssueBlockers}||context.unresolvedFindings?.length===${retainedIssueFindings});
     if(input&&!revision)throw Error('fixture_missing_two_original_reports');
     const report=revision?input.issue.body+'\\n\\nI1: assert that a blank explicit fallback returns Draft.':'The original requirement is optional fallback.';
     finish({candidateH:input?.head??draft.head,title:'Optional fallback',report});return;
   }
   if(draft.draft&&draft.issue){finish({candidateH:draft.draft.head,report:'Open a blank label and check the default.'});return;}
   `+stage);
 }
 if(fault==='validation-failed')code=code.replace("decision:repairing?'implemented':","decision:context.originalReport?'no_change':repairing?'implemented':");
 if(fault==='validation-interrupt')code=code.replace("if(stage==='tongxu_replace_file'){","if(stage==='tongxu_replace_file'){if(context.originalReport)process.exit(7);");
 if(fault==='validation-large')code=code.replace('stage=name;const serial=',"if(name==='tongxu_replace_file')args.text+='\\n// '+ 'g'.repeat(202000);stage=name;const serial=");
 if(validationFault)code=code.replace('stage=name;const serial=',`if(context.originalReport&&!context.validationDefinition?.readOnly)throw Error('fixture_readable_definition_required');if(name==='tongxu_replace_file'&&!context.request?.continuation&&((!context.originalReport&&context.request?.workspaceRequest?.authorization?.maxRepairRounds!==0)||${JSON.stringify(fault==='validation-failed'||fault==='validation-restart-failed')}))args.text=${JSON.stringify("export function normalizeLabel(value){return value.trim() || 'Untitled';}\n// retained failed registered edit\n")};stage=name;const serial=`);
 if(fault==='validation-large')code=code.replace('stage=name;const serial=',"if(name==='tongxu_replace_file'&&args.text.length<200000)args.text+='\\n// '+ 'g'.repeat(202000);stage=name;const serial=");
 code=code.replace('stage=name;const serial=',"if(name==='tongxu_replace_file'&&context.request?.continuation)args.text+='\\n// clarification from original supplement\\n';stage=name;const serial=");
 if(fault==='project-development-failure'){
   code=code.replace("if(stage==='tongxu_read_file'){readHash",`if(stage==='tongxu_create_file'&&globalThis.keepSource){tool('tongxu_replace_file',{path:'src/normalize.mjs',expectedSha256:globalThis.keepSource,text:'initial registered write'});return;}if(stage==='tongxu_read_file'&&!context.originalReport){globalThis.keepSource=v.sha256;tool('tongxu_create_file',{path:'src/retained-marker.mjs',text:'export const retained = true;\\n',mode:'100644'});return;}if(stage==='tongxu_read_file'){if(context.kind!=='project_implementation_correction'||!context.validationDefinition?.readOnly||!context.retainedChanges.paths.includes('src/retained-marker.mjs'))throw Error('fixture_correction_input_required');readHash`);
   code=code.replace('stage=name;const serial=',"if(name==='tongxu_replace_file'&&!context.originalReport)args.text='export function normalizeLabel(value){return value.trim() || \"Wrong\";}\\n';stage=name;const serial=");
   if(correctionBoundary==='cold-stopped-fail')code=code.replace('stage=name;const serial=',
     "if(name==='tongxu_replace_file'&&context.originalReport)args.text='export function normalizeLabel(value){return value.trim() || \"Still wrong\";}\\n';stage=name;const serial=");
 }
 if(fault==='project-development'||sharedCase)code=code.replace("if(mode==='host-unavailable'&&turn===1)","if(context.technicalEvidence&&context.work){finish({candidateH:context.candidate.H,report:'Explicit fixture Tech Lead explanation: tested download retention, with review and publication still unobserved.'});return;}if(mode==='host-unavailable'&&turn===1)");
 if(fault==='project-development'||adoptionBinding)code=code.replace("if(mode==='host-unavailable'&&turn===1)","if(context.material?.issue&&context.reviewedInputSha256){const lookup=context.material.integration&&context.peer===null;finish({candidateH:context.material.head,reviewedInputSha256:context.reviewedInputSha256,verdict:lookup?'REWORK_REQUIRED':'PASS',report:'Explicit fixture review of the exact acceptance material.',findings:[],coverageGaps:lookup?['source:src/caller.mjs']:[],ownerQuestions:[]});return;}const issueDraft=context.taskAndEvidence??context;if(m.params.outputSchema.properties.title){finish({candidateH:issueDraft.head,title:'Add download expiry',report:'Track the specified availability deadline for completed downloads.'});return;}if(issueDraft.draft&&issueDraft.issue){finish({candidateH:issueDraft.draft.head,report:'From Downloads, open a result before the deadline, at the deadline and afterward. Check that expired results are refused.'});return;}if(mode==='host-unavailable'&&turn===1)");
 if(fault==='project-development')code=code.replace('stage=name;const serial=',"if(name==='tongxu_replace_file'&&context.request?.continuation?.amendment){if(!context.validationDefinition?.supplement)throw Error('fixture_original_supplement_required');const amend=context.request.continuation.supplement.text,repaired=amend==='Also mark corrected downloads.',shared=amend==='Expose whether the report was queued before download.';if(!repaired&&!shared&&amend!=='Also add a retention deadline for the download.')throw Error('fixture_original_supplement_required');args.text+='\\nexport function downloadAvailableAt(createdAt,now){return now>=createdAt && now-createdAt'+(repaired||shared||context.request.issue.number!==202||context.originalReport?'<':'<=')+'86400000;}\\n';if(repaired||shared)args.text+='export const correctedDownload=true;\\n';if(shared)args.text+='export const reportQueued=true;\\n';}stage=name;const serial=");
 if(fault==='project-development')code=code.replace("if(stage==='tongxu_read_file'){", "const initialB=context.request?.issue?.number===202&&context.request.continuation?.supplement.text==='Also add a retention deadline for the download.'&&!context.originalReport;if(initialB&&stage==='tongxu_read_file'){tool('tongxu_run_tests',{});return;}if(initialB&&stage==='tongxu_run_tests'){finish({candidateH:context.candidate.H,decision:'no_change',report:'The unchanged candidate failed the new download requirement.'});return;}if(stage==='tongxu_read_file'){");
 if(fault==='project-development')code=code.replace("if(stage==='tongxu_read_file'){readHash","if(context.request?.continuation?.supplement.text.startsWith('Confirm the existing marker')&&stage==='tongxu_read_file'){tool('tongxu_run_tests',{});return;}if(context.request?.continuation?.supplement.text.startsWith('Confirm the existing marker')&&stage==='tongxu_run_tests'){finish({candidateH:context.candidate.H,decision:'no_change',report:'The existing export passed the new registered check.'});return;}if(stage==='tongxu_read_file'){readHash");
 if(publishedRecovery==='correction'){
   const before="if(stage==='tongxu_read_file'){readHash";
   assert.ok(code.includes(before));
   code=code.replace(before,`if(context.request?.continuation?.endedRepair?.published&&!context.originalReport){
     if(stage==='tongxu_read_file'){tool('tongxu_run_tests',{});return;}
     if(stage==='tongxu_run_tests'){finish({candidateH:context.candidate.H,decision:'no_change',report:'The new acceptance fails on the original released tree.'});return;}
   }`+before);
 }
 if(fault==='literal-large'||fault==='validation-literal'){code=code.replace("if(stage==='tongxu_read_file'){","if(stage==='tongxu_read_file'){globalThis.literalBefore=v.text;");code=code.replace('stage=name;const serial=',"if(name==='tongxu_replace_file'){args.edits=[{oldText:globalThis.literalBefore.split('\\n// padding\\n')[0],newText:args.text.trimEnd()}];globalThis.literalBefore=args.text.trimEnd()+globalThis.literalBefore.slice(args.edits[0].oldText.length);delete args.text;}stage=name;const serial=");}
 if(readonlyFault){
  code=readonlyImplementationFixture(code,expiredRestart||stoppedReadonly||readonlyFirstRegistered||reusedGrantRestart?'readonly-project-test':fault!,false,expiredRestart||reusedGrantRestart);
  if(reusedGrantRestart)code=code.replace("if(process.cwd().includes('/version-1/')&&!context.request?.continuation&&",
    "if(context.request?.issue?.number===202&&process.cwd().includes('/version-1/')&&!context.request?.continuation&&");
  if(expiredRestart){
    const account="if(m.method==='account/read')";assert.ok(code.includes(account));
    code=code.replace(account,`if(m.method==='account/read'&&fs.existsSync(${JSON.stringify(join(f.root,'refuse-account-read'))})){emit({id:m.id,error:{code:-32603,message:'fixture account read failed'}});return;}\n`+account);
  }
  const wait=LiveProcess.prototype.waitFor;t.mock.method(LiveProcess.prototype,'waitFor',function(this:LiveProcess,predicate:any,budget:number){
   if(reusedGrantRestart)return reusedWorkId&&this.directory.startsWith(join(config.root,'works',reusedWorkId,'version-1')+'/')&&this.directory.endsWith('/implementer')?
     waitForTestThenTimeout(this,wait,predicate):wait.call(this,predicate,budget);
   if(this.directory.startsWith(f.root+'/project-work/')&&(this.directory.includes('/version-1/')||fault==='readonly-zero-failed')&&(this.directory.endsWith('/implementer')||expiredRestart&&this.directory.endsWith('/first-input/native')))return readonlyTests?waitForTestThenTimeout(this,wait,predicate):wait.call(this,predicate,1200);return wait.call(this,predicate,budget);});
 }
 if(adoptedReview&&fault!=='project-development')code=code.replace("if(mode==='host-unavailable'&&turn===1)",
   "if(context.material?.issue&&context.reviewedInputSha256){finish({candidateH:context.material.head,reviewedInputSha256:context.reviewedInputSha256,verdict:'PASS',report:'Explicit fixture review of the exact Issue and plan.',findings:[],coverageGaps:[],ownerQuestions:[]});return;}if(mode==='host-unavailable'&&turn===1)");
 const sharedText='Create a report task, inspect its status, then download the finished report.';
 if(sharedCase){
   const key=fault==='shared-interface-fail'?'token':'id';
   const provider="import fs from 'node:fs';export const create=()=>({id:'R-1'});export const status=(id,ready)=>{if(id!=='R-1')throw Error('unknown report');return ready?'ready':'queued';};export const download=id=>{if(id!=='R-1')throw Error('unknown report');return fs.existsSync('report-format.txt')?fs.readFileSync('report-format.txt','utf8'):'report bytes';};";
   const page="export function fromDownloads(api,ready){const job=api.create(),id=job."+key+";if(api.status(id,ready)!=='ready')throw Error('report pending');return api.download(id);}";
   const scripts={
     shared:"import assert from 'node:assert/strict';import * as api from './src/report-service.mjs';import {fromDownloads} from './src/download-page.mjs';assert.equal(fromDownloads(api,true),'report bytes');assert.throws(()=>fromDownloads(api,false),/report pending/);",
     service:"import assert from 'node:assert/strict';import * as api from './src/report-service.mjs';const {id}=api.create();assert.equal(api.status(id,false),'queued');assert.equal(api.download(id),'report bytes');",
     page:"import assert from 'node:assert/strict';import {fromDownloads} from './src/download-page.mjs';const api={create:()=>({"+key+":'R-1'}),status:(id,ready)=>{assert.equal(id,'R-1');return ready?'ready':'queued';},download:id=>{assert.equal(id,'R-1');return 'report bytes';}};assert.equal(fromDownloads(api,true),'report bytes');assert.throws(()=>fromDownloads(api,false),/report pending/);"
   };
   const preparation="if(stage==='tongxu_repository_file'){const rejected=";
   code=code.replace(preparation,`if(stage==='tongxu_repository_file'&&context.userGoal===${JSON.stringify(sharedText)}){
     const shared=context.issue.body.includes('"kind":"shared"'),number=context.issue.number;
     if(!shared&&(!context.issue.body.includes('"kind":"member"')||!context.issue.body.includes('report task ID')))throw Error('missing fixed shared adoption input');
     const proposal=${JSON.stringify(proposal)},scripts=${JSON.stringify(scripts)};
     finish({candidateH:context.source.H,decision:'confirmed',proposal:{...proposal,
       goal:shared?'Use the report task ID from creation through status and download.':number===201?'Provide the report task ID contract.':'Consume the report task ID contract.',
       acceptance:['Completed reports download through the original task ID.','Queued reports refuse downloads.'],
       validation:{description:'Exercise the report task',script:shared?scripts.shared:number===201?scripts.service:scripts.page,...(shared?{}:{replaces:[]})}}});
     return;
   }`+preparation);
   const implement="if(stage==='tongxu_read_file'){readHash";
   code=code.replace(implement,`if(context.request?.continuation?.amendment?.shared){
     const adopted=context.request.continuation.amendment.shared;
     if(!adopted.requirement.includes('report task ID')||!adopted.group.members.some(x=>x.target.source===context.request.continuation.originalTarget.source))throw Error('missing shared requirement at implementation');
     if(stage==='tongxu_read_file'){
       const service=context.request.issue.number===201;
       tool('tongxu_create_file',{mode:'100644',path:service?'src/report-service.mjs':'src/download-page.mjs',text:service?${JSON.stringify(provider)}:${JSON.stringify(page)}});
       return;
     }
     if(stage==='tongxu_create_file'){if(!m.result.success)throw Error('shared file did not write');tool('tongxu_run_tests',{});return;}
     if(stage==='tongxu_run_tests'){finish({candidateH:context.candidate.H,decision:'implemented',report:'Used the shared report task requirement.'});return;}
   }`+implement);
 }
 const revisionText='Keep the fallback exact and state the revised acceptance.';
 if(supplementRevision){
   const prepared="if(stage==='tongxu_repository_file'){const rejected=";
   code=code.replace(prepared,`if(stage==='tongxu_repository_file'&&context.userGoal===${JSON.stringify(revisionText)}){
     const revised=context.issue.body.includes('Amend this supplement using both complete exchanged reviews');
     const proposal=${JSON.stringify(proposal)};
     finish({candidateH:context.source.H,decision:'confirmed',proposal:{...proposal,
       goal:revised?'Check the explicit fallback on blank and nonblank input.':'Check an explicit fallback.',
       acceptance:[revised?'Both blank and nonblank explicit fallback behavior are checked.':'Only blank input is checked.'],
       validation:{...proposal.validation,replaces:[]}}});return;
   }`+prepared);
   const review="if(context.material?.issue&&context.reviewedInputSha256){";
   if(!legacySupplementEnvironment)code=code.replace(review,`if(context.material?.issue.body.includes(${JSON.stringify(revisionText)})&&
     !context.material.issue.body.includes('Amend this supplement using both complete exchanged reviews')){
     finish({candidateH:context.material.head,reviewedInputSha256:context.reviewedInputSha256,verdict:'REWORK_REQUIRED',
       report:'Cover nonblank input as well.',findings:[{id:'nonblank',priority:1,description:'Keep the nonblank behavior.',evidence:['Acceptance review']}],coverageGaps:[],ownerQuestions:[]});return;
   }`+review);
 }
 if(fault?.startsWith('project-new-file')||resumedPreparation||reusedGrantRestart||largeDeliveryExplanation){
   const lookup=fault==='project-new-file'?`
     if(context.protocol?.writeHandoff?.state!=='completed'||context.protocol.writeHandoff.requestId!==context.request.id){
       finish({candidateH:context.candidate.H,decision:'needs_owner',report:'No host write handoff in this input.'});return;
     }
     if(!globalThis.checkedNewFile){globalThis.checkedNewFile=true;tool('tongxu_read_file',{path:'src/standalone.mjs'});return;}
     if(m.result.success!==false||v.path!=='src/standalone.mjs'||v.unavailable!=='not_regular_project_file')throw Error('expected missing project file');
     tool('tongxu_replace_file',{path:'src/normalize.mjs',text:'unapplied replacement without digest'});return;
   `:'';
   const recover=fault==='project-new-file'?`if(stage==='tongxu_replace_file'&&globalThis.checkedNewFile){
     if(m.result.success!==false||v.problem!=='expected_sha256_required')throw Error('expected rejected edit');
     tool('tongxu_create_file',{path:'src/standalone.mjs',mode:'100644',text:'export const value=1;'});return;
   }`:'';
   code=code.replace("if(stage==='tongxu_read_file'){readHash", `${recover}if(stage==='tongxu_read_file'&&context.request?.workspaceRequest?.projectFiles){${lookup}tool('tongxu_create_file',{path:'src/standalone.mjs',mode:'100644',text:'export const value=1;'});return;}if(stage==='tongxu_create_file'){tool('tongxu_run_tests',{});return;}if(stage==='tongxu_read_file'){readHash`);
 }
 if(registeredCase){
   code=code.replace("if(context.kind==='project_work_engineering_preparation'){",
     "if(context.kind==='project_work_engineering_preparation'){if(fs.existsSync(trace+'.interrupt-preparation'))process.exit(47);");
   const beforeCreate="if(stage==='tongxu_read_file'&&context.request?.workspaceRequest?.projectFiles){";
   code=code.replace(beforeCreate,`if(stage==='tongxu_create_file'&&globalThis.caller){
     if(!m.result.success)throw Error('new module was not created');
     tool('tongxu_replace_file',{path:'src/index.mjs',expectedSha256:globalThis.caller.sha256,
       text:globalThis.caller.text+"export {value} from './standalone.mjs';\\n"});return;
   }`+beforeCreate+`if(!globalThis.checkedCaller){
     globalThis.checkedCaller=true;tool('tongxu_read_file',{path:'src/index.mjs'});return;
   }
   if(!m.result.success||!v.text.includes("from './normalize.mjs'"))throw Error('expected the unselected caller');
   globalThis.caller=v;`);
 }
 if(largeDeliveryExplanation){
   const gate="if(stage==='tongxu_create_file'&&globalThis.caller){",marker="if(mode==='host-unavailable'&&turn===1)";
   assert.ok(code.includes(gate));
   code=code.replace(gate,`if(context.request?.issue?.number===201&&(stage==='tongxu_replace_file'||stage==='tongxu_create_file'&&globalThis.largeEvidenceCount)){
     if(!m.result.success)throw Error('large evidence fixture write failed');
     const index=globalThis.largeEvidenceCount=(globalThis.largeEvidenceCount??0)+1;
     if(index<=4)tool('tongxu_create_file',{path:'src/evidence-'+index+'.txt',mode:'100644',text:'Exact changed bytes '+index+'\\n'+String(index).repeat(180000)+'\\n'});
     else tool('tongxu_run_tests',{});
     return;
   }`+gate).replace(marker,`if(context.technicalEvidence){
     if(!context.technicalEvidence.tested?.passed||context.technicalEvidence.diff.length<700000||
        ![1,2,3,4].every(i=>context.technicalEvidence.diff.includes('Exact changed bytes '+i)))throw Error('complete tested Git diff required');
     finish({candidateH:context.candidate.H,report:'Explained the complete real ordinary Git diff in the local protocol fixture.'});return;
   }`+marker);
 }
 if(registeredFirst){
   const receiveReply="const v=JSON.parse(m.result.contentItems[0].text);";
   const testText="import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport {draftLabel} from '../src/index.mjs';\n"+
     `test(${JSON.stringify(ordinaryCase)},()=>{assert.equal(draftLabel(' '),'Draft');assert.equal(draftLabel(' a '),'a');});\n`;
   assert.ok(code.includes(receiveReply));
   code=code.replace(receiveReply,receiveReply+`if(context.request?.issue.number===203){
     const steps=globalThis.ordinaryStep=(globalThis.ordinaryStep??0)+1;
     if(!m.result.success)throw Error('ordinary fixture rejected '+stage);
     if(steps===1){globalThis.normalize=v;tool('tongxu_read_file',{path:'src/index.mjs'});return;}
     if(steps===2){globalThis.index=v;tool('tongxu_create_file',{path:${JSON.stringify(ordinaryTest)},mode:'100644',text:${JSON.stringify(testText)}});return;}
     if(steps===3){tool('tongxu_run_tests',{});return;}
     if(steps===4){
       if(v.executionHealthy!==true||v.passed!==false)throw Error('new behavioral assertion must fail before implementation');
       tool('tongxu_create_file',{path:'src/draft-label.mjs',mode:'100644',text:"import {normalizeLabel} from './normalize.mjs';\\nexport const draftLabel = value => normalizeLabel(value, 'Draft');\\n"});return;
     }
     if(steps===5){tool('tongxu_replace_file',{path:'src/normalize.mjs',expectedSha256:globalThis.normalize.sha256,text:"export function normalizeLabel(value,fallback='Untitled'){return value.trim() || fallback;}\\n"});return;}
     if(steps===6){tool('tongxu_replace_file',{path:'src/index.mjs',expectedSha256:globalThis.index.sha256,text:globalThis.index.text+"export {draftLabel} from './draft-label.mjs';\\n"});return;}
     if(steps===7){tool('tongxu_run_tests',{});return;}
     if(steps!==8||v.executionHealthy!==true||v.passed!==true)throw Error('ordinary registered suite must pass on implemented tree');
     finish({candidateH:context.candidate.H,decision:'implemented',report:'Fixture engineering owner read the caller, wrote a failing behavior test and validated the new implementation.'});return;
   }`);
 }
 if(registeredBuild){
   const receiveReply="const v=JSON.parse(m.result.contentItems[0].text);";
   assert.ok(code.includes(receiveReply));
   const assertion="import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport {draftLabel} from '../src/api.js';\n"+
     "test('compiled public draft label',()=>{assert.equal(draftLabel(' '),'Draft');assert.equal(draftLabel(' a '),'a');});\n";
   const module="export const formatDraft = (value: string) => value.trim() || 'Draft';\n";
   code=code.replace(receiveReply,receiveReply+`if(context.request?.issue.number===203){
     const step=globalThis.typedStep=(globalThis.typedStep??0)+1;
     if(!m.result.success)throw Error('typed fixture rejected '+stage);
     if(step===1){tool('tongxu_read_file',{path:${JSON.stringify(typedCaller)}});return;}
     if(step===2){globalThis.typedCaller=v;tool('tongxu_create_file',{path:${JSON.stringify(typedTest)},mode:'100644',text:${JSON.stringify(assertion)}});return;}
     if(step===3){tool('tongxu_run_tests',{});return;}
     if(step===4){
       if(!v.executionHealthy||v.passed||v.tools.length!==2||!v.tools[0].successfulExit||v.tools[1].successfulExit)
         throw Error('behavior must fail only after the actual compilation');
       tool('tongxu_create_file',{path:${JSON.stringify(typedModule)},mode:'100644',text:${JSON.stringify(module)}});return;
     }
     if(step===5){tool('tongxu_read_file',{path:${JSON.stringify(typedModule)}});return;}
     if(step===6){
       if(v.text!==${JSON.stringify(module)})throw Error('new tracked module was not read');
       tool('tongxu_replace_file',{path:${JSON.stringify(typedCaller)},expectedSha256:globalThis.typedCaller.sha256,
         text:"export {formatDraft as draftLabel} from './draft-label.js';\\n"});return;
     }
     if(step===7){tool('tongxu_run_tests',{});return;}
     if(step!==8||!v.executionHealthy||!v.passed||v.tools.length!==2)throw Error('compiled behavior did not pass');
     finish({candidateH:context.candidate.H,decision:'implemented',report:'Read the actual caller and new module, built the candidate and ran the registered behavioral assertion.'});return;
   }`);
 }
 if(apiApproval){
   const old=process.env.CODEX_HOME;
   process.env.CODEX_HOME=f.root;
   t.after(()=>{if(old===undefined)delete process.env.CODEX_HOME;else process.env.CODEX_HOME=old;});
   await writeFile(join(f.root,'auth.json'),'synthetic billing identity A');
   code=code.replace("account:{type:'chatgpt'}","account:{type:process.cwd().endsWith('/billing/workspace')?'apiKey':'chatgpt'}")
    .replace("model_provider:'openai'", "model_provider:'openai',openai_base_url:process.cwd().endsWith('/billing/workspace')?'https://api.example.test/secret/path':null");
 }
 await writeFile(f.config.codexExecutable,code);
 const originals=join(f.root,'work-owner-comments.json'),gh=join(f.root,'work-owner.mjs');await writeFile(originals,'[]');
 const ghCode=`#!${process.execPath}\nimport fs from 'node:fs';const a=process.argv.slice(2),file=${JSON.stringify(originals)},rows=JSON.parse(fs.readFileSync(file,'utf8')),out=x=>console.log(JSON.stringify(x));const fault=fs.existsSync(file+'.fault')?JSON.parse(fs.readFileSync(file+'.fault','utf8')):null,p=a.find(x=>x.startsWith('repos/')),point=a.at(-1)==='user'?'adopt-user':p?.includes('/comments?')?(rows.length?'delegate-comments':'adopt-comments'):null;if(fault?.hold===point&&fs.existsSync(file+'.hold')){fs.writeFileSync(file+'.waiting','1');while(fs.existsSync(file+'.hold'))Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,10);}if(a.includes('graphql')){const id=a.find(x=>x.startsWith('id=')).slice(3);out(rows.find(x=>x.comment.node_id===id).graph);}else if(a.at(-1)==='user')out({id:101});else{const p=a.find(x=>x.startsWith('repos/'));if(p.includes('/issues/comments/'))out(rows.find(x=>String(x.comment.id)===p.split('/').at(-1)).comment);else if(a.includes('POST')){const n=Number(p.split('/')[4]),id=7000000001+rows.length,node='IC_'+id,time=new Date().toISOString(),body=JSON.parse(fs.readFileSync(a[a.indexOf('--input')+1],'utf8')).body,url='https://github.com/fixture/reception/issues/'+n+'#issuecomment-'+id,comment={id,node_id:node,body,user:{id:101,type:'User'},created_at:time,updated_at:time,issue_url:'https://api.github.com/repos/fixture/reception/issues/'+n,html_url:url},graph={data:{viewer:{databaseId:101},node:{__typename:'IssueComment',id:node,fullDatabaseId:String(id),author:{__typename:'User',databaseId:101},editor:null,lastEditedAt:null,body,createdAt:time,updatedAt:time,url,issue:{number:n,repository:{nameWithOwner:'fixture/reception'}}}}};if(fault?.unknown){process.exit(17);}rows.push({comment,graph});fs.writeFileSync(file,JSON.stringify(rows));if(rows.length===fault?.lose){fs.unlinkSync(file+'.fault');process.exit(17);}out(comment);}else out(rows.filter(x=>x.comment.issue_url.endsWith('/'+Number(p.split('/')[4]))).map(x=>x.comment));}`;
 const publisher=expiredRestart||reusedGrantRestart||sharedExpired?ghCode.replace('time=new Date().toISOString()',"time=new Date(Date.now()+Number(fs.existsSync(file+'.clock')?fs.readFileSync(file+'.clock','utf8'):0)).toISOString()"):issueRevisionCase?ghCode.replace("if(a.includes('graphql'))",`if(a.includes('PATCH')){
   if(p!=='repos/fixture/reception/issues/204')throw Error('fixture_wrong_issue');
   const body=JSON.parse(fs.readFileSync(a[a.indexOf('--input')+1],'utf8')).body;
   fs.appendFileSync(file+'.patches','1\\n');fs.writeFileSync(file+'.issue204',body);process.exit(17);
 }if(a.includes('graphql'))`):ghCode;
 const ownerProgram=sharedInstallation?publisher.replaceAll('fixture/reception',projectRepository):publisher;
 await writeFile(gh,ownerProgram,{mode:0o700});
 // This scenario deliberately keeps B's native turn open while A handles the
 // shared supplement. Its four registered commands and that wait share one budget.
 if(fault==='project-development'){
   const executor=JSON.parse(await readFile(f.configPath,'utf8'));
   await writeFile(f.configPath,JSON.stringify({...executor,timeoutMs:600000}));
 }
 const registeredImage=process.env.TONGXU_TEST_COMPOSITION_ALTERNATE_IMAGE??'tongxu-linux-validation:20261019';
 const dockerSettings=join(f.root,'test-image-config');
 const dockerCommand=(...args:string[])=>childProcess.execFileSync(docker.client,['--host',docker.endpoint,'--config',dockerSettings,...args],{encoding:'utf8'}).trim();
 const imageId=(image:string)=>dockerCommand('image','inspect','--format','{{.Id}}',image);
 let tag:string|undefined;
 if(supplementEnvironment||sharedRetag||preparationRetag){
   await mkdir(dockerSettings,{mode:0o700});
   tag='tongxu-correctness-fixture:'+randomUUID();
   dockerCommand('image','tag',supplementEnvironment?registeredImage:docker.image,tag);
   t.after(()=>{dockerCommand('image','rm',tag!);});
 }
 const verification=direct?(await (await import('../w2/docker-protocol-fixture.js')).dockerProtocolFixture(t,docker.endpoint)).config:
   tag||sharedEnvironmentMismatch||legacySupplementEnvironment?{...docker,image:tag??registeredImage}:docker;
 const config={...(fault==='validation-future'?{preparationTimeoutMs:900000}:{}),root:join(f.root,'project-work'),executor:{path:f.configPath,sha256:hash(await readFile(f.configPath))},verification,owner:{ownerId:101,executorId:101,ghExecutable:gh,ghSha256:hash(ownerProgram),executionKind:'fixture',maxObservationAgeMs:300000,maxGrantDurationMs:expiredRestart||reusedGrantRestart?120000:86400000,sharedAccountApproval:{decisionReference:{kind:'recorded_user_decision',sha256:'d'.repeat(64)}}}},configPath=join(f.root,'project-work-config.json');await writeFile(configPath,canonical(config));
 const issuePeer=adoptedReview||issueRevisionCase?await additionalFixture(t,'kimi'):null;
 if(issuePeer){
   const source=await readFile(issuePeer.binary,'utf8');
   const modified=source.replace("if(responseKind==='message')output={messageId:envelope.messageId,consumed:envelope.replyReferences,report:'Explicit '+tool+' fixture complete material report '+turn};","if(responseKind==='message')output={candidateH:envelope.material.head??envelope.material.candidate.H,reviewedInputSha256:envelope.reviewedInputSha256??envelope.material.sha256,verdict:'PASS',report:'Explicit fixture independent review.',findings:[],coverageGaps:[],ownerQuestions:[]};");
   assert.notEqual(source,modified);
   const review=issueRevisionCase?modified.replace("verdict:'PASS',report:'Explicit fixture independent review.'",
     `verdict:envelope.material.revision&&(!envelope.material.revision.previousBody.includes('The original requirement')||
       envelope.material.revision.correctness.verdict!==${JSON.stringify(hiddenIssueBlockers?'PASS':'REWORK_REQUIRED')}||
       (${carryIssueBlockers}&&envelope.material.revision.unresolvedFindings?.length!==${retainedIssueFindings}))||${bothIssueRework}&&!envelope.material.revision?'REWORK_REQUIRED':'PASS',
       report:envelope.material.revision?'Exact I1 verified by Moonshot':'I0 scope reviewed by Moonshot'`):modified;
   const continued=bothIssueRework?review.replace("findings:[],coverageGaps:[],ownerQuestions:[]",
     "findings:envelope.material.revision?[]:[{id:'independent-review',priority:1,description:'Keep explicit download-link verification',evidence:['I0 independent review']}],coverageGaps:[],ownerQuestions:[]"):review;
   await writeFile(issuePeer.binary,continued);
 }
 let publishedIssueBody:string|undefined,publishedIssueTitle:string|undefined;
 let publishedIssueCreatedAt=new Date().toISOString(),unrelatedIssueCreatedAt='2020-01-01T00:00:00Z';
 let failFinalRevisionRead:string|undefined;
 let holdFinalRevisionRead:{directory:string;entered:()=>void;release:Promise<void>}|undefined;
 let beforeCombinationIssueRead:(()=>Promise<void>)|undefined;
 let correctionIssueEdit='',sharedMemberIssueEdit='';
 const repository={id:1,nodeId:'R_FIRST',full_name:projectRepository,description:'explicit first-use protocol fixture',private:false,archived:false,defaultBranchRef:{name:'main',target:{oid:H}},updated_at:new Date().toISOString()},account={id:101,login:'fixture'};
 const github:GitHubReaderFactory=async()=>({query:async(op,args)=>{
   if(op==='issue'&&args.number===202)await beforeCombinationIssueRead?.();
   const held=holdFinalRevisionRead;
   if(op==='issue'&&args.number===204&&held&&await exists(join(held.directory,'publish-intent.json'))){
     holdFinalRevisionRead=undefined;held.entered();await held.release;
   }
   if(op==='issue'&&args.number===204&&failFinalRevisionRead&&await exists(join(failFinalRevisionRead,'publish-intent.json'))&&!await exists(join(failFinalRevisionRead,'publish-dispatch.json'))){
     failFinalRevisionRead=undefined;return {status:503,headers:{},body:'{}',provenance:'gh-http-body'};
   }
   const validTest=args.number===202||(registeredNoDelegation||readonlyFirstRegistered)&&args.number===201;
   const testRef=(registeredFirst||registeredBuild||readonlyFirstRegistered)&&(validTest||args.number===204)?'\n- [登记验证](https://github.com/fixture/reception/blob/'+(validTest?H:'1'.repeat(40))+'/'+registeredPath+')':'';
   const issue={id:1000+(args.number??201),number:args.number??201,title:args.number===204&&publishedIssueTitle?publishedIssueTitle:'Real task shape '+(args.number??201),createdAt:args.number===204?publishedIssueCreatedAt:args.number===205?unrelatedIssueCreatedAt:'2020-01-01T00:00:00Z',body:(registeredFirst||registeredBuild)&&args.number===203?ordinaryBody:args.number===204&&publishedIssueBody?(await exists(originals+'.issue204')?await readFile(originals+'.issue204','utf8'):publishedIssueBody):'Preserve trim/default; add optional fallback.'+existingPlan+testRef+(args.number===201?correctionIssueEdit:args.number===202?(sharedInstallation?'\nThe second work has its own Issue.':'')+sharedMemberIssueEdit:''),state:'OPEN',updated_at:new Date().toISOString(),author:{login:'fixture',databaseId:101},labels:{nodes:[]},comments:{totalCount:0}};return {status:200,headers:{},provenance:'gh-http-body',body:JSON.stringify({data:op==='projects'?{account:{...account,projects:{nodes:[repository],pageInfo:{hasNextPage:false,endCursor:null}}}}:{account,repository:{...repository,...(op==='issue'?{item:issue}:op==='issues'||op==='pulls'?{items:{nodes:op==='issues'?[issue]:[],pageInfo:{hasNextPage:false,endCursor:null}}}:{})}}})};}});
 const planPath=join(f.root,'first-use-plan.json');await writeFile(planPath,canonical({schemaVersion:1,kind:'tongxu-controlled-workbench',title:'First use',goal:'Protocol end to end, not real user acceptance',sources:[],githubProjects:true,...(fault==='implementation-ai'||['workflow-default','project-new-file','project-new-file-unreviewed','project-development','project-development-failure'].includes(fault!)||projectReadonly||issuePeer?{aiSettings:{root:join(f.root,'ai-settings'),configured:issuePeer?[{tool:'kimi',path:issuePeer.binary}]:[{tool:'codex',path:f.config.codexExecutable}],disabledMcpServers:[]}}:{}),projectWork:{path:configPath,sha256:hash(await readFile(configPath))},projectSecretary:{root:join(f.root,'conversations'),codexExecutable:f.config.codexExecutable,disabledMcpServers:[],allowedInstructionSources:[],timeoutMs:120000,billing:'existing_subscription_only',executionKind:'fixture'}}));
 const ownerURLs:string[]=[];const dependencies={githubReader:github,...(fault==='implementation-ai'?{aiProbe:async(tool:any,path:string,directory:string)=>({id:path===f.config.codexExecutable?'fixture-program':hash(path).slice(0,20),tool,path,version:'Explicit fixture',available:path===f.config.codexExecutable,reason:null,authentication:'subscription' as const,models:['fixture-astra','fixture-second','fixture-owner'].map(id=>({id,resolvedId:null,name:id,description:'Explicit model fixture',efforts:['max'],defaultEffort:'max',isDefault:id==='fixture-astra'})),observedAt:new Date().toISOString(),capabilities:{readonlyMessages:true,scopedTools:tool==='codex',ownedControl:true},evidence:directory})}:{}),...(issuePeer?{aiProbe:async(tool:any,path:string,directory:string)=>({
   id:hash(path),tool,path,version:'Explicit fixture',available:path===issuePeer.binary,reason:null,authentication:'subscription' as const,
   models:[{id:'fixture/model-next',resolvedId:null,name:'Kimi fixture',description:'Explicit protocol sample',efforts:['future-depth'],defaultEffort:'future-depth',isDefault:true}],
   observedAt:new Date().toISOString(),capabilities:{readonlyMessages:true,scopedTools:false,ownedControl:false,impactReports:tool==='kimi'},evidence:directory
 })}:{}),ownerWindowOpen:async(value:string)=>{ownerURLs.push(value);}};
 const refuseLateCorrection=async(prior:{plan:any;operation:string;source:string;id:string},
   correct:()=>Promise<unknown>,state:()=>Promise<{controllerActive:boolean;reason:string}>)=>{
   const context=new AsyncLocalStorage<string>(),start=BoundedCodexSession.start,sourceRequests=AuthorityRecords.prototype.sourceRequests;
   let refusedNative='';
   const trackTurn=t.mock.method(BoundedCodexSession,'start',async(options:Parameters<typeof start>[0])=>{
     if(!options.directory.startsWith(join(prior.plan.operationRoot,'validation-correction/native')))
       return start.call(BoundedCodexSession,options);
     const beforeTurn=options.beforeTurn!;
     return start.call(BoundedCodexSession,{...options,beforeTurn:()=>context.run(options.directory,beforeTurn)});
   });
   const editDuringOwner=t.mock.method(AuthorityRecords.prototype,'sourceRequests',function(this:AuthorityRecords,...args:Parameters<typeof sourceRequests>){
     const refs=sourceRequests.apply(this,args),directory=context.getStore();
     if(directory&&refs.length&&!refusedNative){
       refusedNative=directory;
       queueMicrotask(()=>{correctionIssueEdit='\nIssue edited during final Owner observation.';});
     }
     return refs;
   });
   const workspace=prior.plan.workspace,leasePath=join(workspace,'.git/tongxu-writer.json');
   const oldLease=await readFile(leasePath),oldTrace=await readFile(f.trace);
   try{
     await correct();
     let current=await state();
     for(let i=0;i<1000&&current.controllerActive;i++){
       await new Promise(resolve=>setTimeout(resolve,20));
       current=await state();
     }
     assert.equal(current.controllerActive,false);
     assert.equal(current.reason,'implementation_issue_source_changed');
     assert.ok(refusedNative&&correctionIssueEdit);
     const refusedWire=await readFile(join(refusedNative,'stdin.ndjson'));
     const methods=refusedWire.toString().trim().split('\n').map(line=>JSON.parse(line).method);
     assert.equal(methods.filter(method=>method==='account/rateLimits/read').length,2);
     assert.equal(methods.includes('turn/start'),false);
     assert.equal(await exists(join(refusedNative,'turn-1-intent.json')),false);
     assert.deepEqual(await readFile(leasePath),oldLease);
     const trace=await readFile(f.trace);
     assert.deepEqual(trace.subarray(0,oldTrace.length),oldTrace);
     assert.ok(trace.subarray(oldTrace.length).toString().trim().split('\n').filter(Boolean)
       .every(line=>JSON.parse(line).kind!=='model-input'));
     return {refusedNative,refusedWire};
   }finally{trackTurn.mock.restore();editDuringOwner.mock.restore();correctionIssueEdit='';}
 };
 if(direct){
   assert.ok(fault==='preparation-large-file'||fault==='project-development-failure');
   const {withAIPreferences}=await import('../../src/ai-settings.js');
   const workflow=await readCodingWorkflowSource(),id=randomUUID(),repo={id:1,nodeId:'R_FIRST',fullName:'fixture/reception',defaultHead:H,defaultBranch:'main'};
   const scope={account,repository:repo,generation:1} as ProjectChatScope;
   const readIssue=async(number:number)=>({number,title:'Original project work',body:'Preserve trim/default; add optional fallback.'+existingPlan+correctionIssueEdit,
     url:`https://github.com/${repo.fullName}/issues/${number}`,defaultHead:H});
   let controls:IssueImplementationControls|undefined;
   const work:ProjectWork=await ProjectWork.open({path:configPath,sha256:hash(canonical(config))},(_scope,number)=>readIssue(number),async()=>{},async()=>{
     if(!controls){
       const empty=await work.emptyCatalog();
       controls=await IssueImplementationControls.load(empty.path,empty.sha256,repo.fullName,readIssue,async()=>{});
       controls.setIssueApproval((source,request,kind)=>work.implementationIssueApproval(scope,source,request,kind));
       controls.onFinished(target=>work.onFinished(scope,target));
     }
     await controls.includeGenerated(work.catalogs(scope));
     controls.markGeneratedCurrent(work.currentSources(scope));
     return controls;
   },()=>workflow.identity.revision);
   t.after(async()=>{await controls?.drain();await work.drain();});
   const until=async(predicate:(view:Awaited<ReturnType<ProjectWork['detail']>>)=>unknown)=>{
     for(let i=0;i<1000;i++){
       const view=await work.detail(scope,id);
       if(predicate(view))return view;
       assert.equal(view.draft.problem,null);
       await new Promise(resolve=>setTimeout(resolve,25));
     }
     assert.fail('large_project_material_fixture_timeout');
   };
   const goal='Please implement the original Issue';
   await work.settings(scope,{repositoryPath:f.objects});
   await work.create(scope,{requestId:id,conversationId:randomUUID(),issueNumber:201,goal,newWork:false});
   await work.prepare(scope,id,{goal});
   const {draft}=await until(v=>v.draft.stage==='prepared');
   assert.equal(draft.preparation?.preparationVersion,5);
   if(fault==='preparation-large-file')assert.ok(draft.preparation?.proposal?.materialPaths.includes('large-validation.mjs'));
   await withAIPreferences({revision:0,scope,roles:{verifier_impact:{tool:'kimi',executable:issuePeer!.binary,
     model:'fixture/model-next',effort:'future-depth',resolvedModel:null,settingsRevision:0,role:'verifier_impact',
     project:{account:account.id,repository:repo.id,nodeId:repo.nodeId},catalogObservedAt:new Date().toISOString()}}},
     ()=>work.reviewIssue(scope,id,{issueBodySha256:draft.issue.bodySha256}));
   await until(v=>v.issueReview?.state==='returned'&&v.issueReview.approved);
   const request={version:draft.version,proposalSha256:hash(canonical(draft.preparation!.proposal))};
   if(fault==='preparation-large-file')await assert.rejects(work.confirmation(scope,id,request),/project_work_file_not_readable/);
   const project={...request,projectDevelopment:true};
   const confirmation=await work.confirmation(scope,id,project);
   assert.ok('projectDevelopment' in confirmation&&confirmation.projectDevelopment);
   assert.equal(confirmation.nativeExecution,'inherit');
   if(fault==='preparation-large-file'){
     const trace=await readFile(f.trace);
     const restricted=await withAIPreferences({revision:1,scope,roles:{},nativeExecution:'read-only'},
       ()=>work.confirmation(scope,id,project));
     assert.ok('nativeExecution' in restricted&&restricted.nativeExecution==='read-only');
     await assert.rejects(work.start(scope,id,{...project,nativeExecution:restricted.nativeExecution},true),
       /project_work_execution_preference_changed/);
     await assert.rejects(withAIPreferences({revision:2,scope,roles:{},nativeExecution:'workspace-write'},
       ()=>work.start(scope,id,{...project,nativeExecution:confirmation.nativeExecution},true)),
       /project_work_execution_preference_changed/);
     assert.equal((await work.detail(scope,id)).draft.catalog,null);
     assert.deepEqual(await readFile(f.trace),trace);
   }
   await work.start(scope,id,{...project,nativeExecution:confirmation.nativeExecution},true);
   if(fault==='project-development-failure'){
     const failed=await until(v=>v.validationFailure?.eligible===true),catalog=JSON.parse(await readFile(failed.draft.catalog!.path,'utf8'));
     const entry=catalog.entries[0],id=failed.draft.requestId,readState=async()=>{
       const q=await QueueStore.open(entry.store);
       try{return q.issueImplementations().state(entry.id,id);}finally{q.close();}
     };
     const prior=await readState();
     const correct=()=>work.correctValidation(scope,failed.draft.id,id);
     const start=BoundedCodexSession.start,initialNative=join(prior.plan.operationRoot,'validation-correction/native');
     if(correctionBoundary==='billing-read'){
       const {billing}=JSON.parse(await readFile(prior.plan.path,'utf8'));
       const original=await readFile(billing.evidence),trace=await readFile(f.trace);
       const leasePath=join(prior.plan.workspace,'.git/tongxu-writer.json'),lease=await readFile(leasePath);
       const held=join(f.root,'held-correction-billing'),register=IssueImplementations.prototype.startCorrectionBootstrap;
       const attempts=async()=>{
         const q=await QueueStore.open(entry.store);
         try{return q.issueImplementations().correctionBootstraps(entry.id,id);}finally{q.close();}
       };
       const unavailable=t.mock.method(IssueImplementations.prototype,'startCorrectionBootstrap',
         function(this:IssueImplementations,...args:Parameters<typeof register>){
           register.apply(this,args);
           fsSync.renameSync(billing.evidence,held);
         });
       try{
         await correct();
         await until(v=>v.execution?.requests[0]?.controllerActive===false&&v.execution.requests[0]?.reason?.includes('ENOENT'));
         assert.equal(await exists(initialNative),false);
         assert.deepEqual(await readFile(f.trace),trace);
         assert.equal((await readState()).validationCorrection,null);
       }finally{
         unavailable.mock.restore();
         if(await exists(held))await rename(held,billing.evidence);
       }
       assert.deepEqual(await readFile(billing.evidence),original);
       assert.equal((await controls!.validationState(entry.id,id))?.eligible,true,'exact billing restoration must allow continuation');
       const [ended]=await attempts();
       assert.equal(ended!.binding.nativeDirectory,initialNative);
       assert.equal(ended!.binding.requestSha256,prior.requestSha256);
       assert.equal(ended!.evidence?.phase,'before_launch');
       assert.equal(ended!.evidence?.files,null);
       assert.equal(ended!.evidence?.pid,null);
       assert.deepEqual(await readFile(leasePath),lease);
       const changed=Buffer.concat([original,Buffer.from(' ')]);
       let changedAfterRegistration=false;
       const corrupt=t.mock.method(IssueImplementations.prototype,'startCorrectionBootstrap',
         function(this:IssueImplementations,...args:Parameters<typeof register>){
           register.apply(this,args);
           fsSync.writeFileSync(billing.evidence,changed);
           changedAfterRegistration=true;
         });
       try{
         await correct();
         await until(v=>changedAfterRegistration&&v.execution?.requests[0]?.controllerActive===false);
         assert.equal((await readState()).reason,'implementation_billing_unavailable');
         assert.deepEqual(await readFile(f.trace),trace);
         assert.equal((await readState()).validationCorrection,null);
       }finally{
         corrupt.mock.restore();
         await writeFile(billing.evidence,original);
       }
       await correct();
       await until(v=>v.draft.stage==='delivered');
       const result=await readState();
       assert.equal(result.operation,prior.operation);
       assert.equal(result.requestSha256,prior.requestSha256);
       assert.deepEqual(result.plan.resourceRequests,prior.plan.resourceRequests);
       assert.equal(result.result.status,'completed');
       const wire=(await readFile(join(result.validationCorrection.nativeDirectory,'stdin.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line));
       assert.equal(wire.filter(frame=>frame.method==='turn/start').length,1);
       const newInputs=(await readFile(f.trace)).subarray(trace.length).toString().trim().split('\n').filter(Boolean)
         .filter(line=>JSON.parse(line).kind==='model-input');
       assert.equal(newInputs.length,1);
       return;
     }
     const failBeforeLaunch=t.mock.method(BoundedCodexSession,'start',async(options:Parameters<typeof start>[0])=>{
       if(options.directory===initialNative)throw new Error('version_failed');
       return start.call(BoundedCodexSession,options);
     });
     try{
       await correct();
       await until(v=>v.execution?.requests[0]?.controllerActive===false&&v.execution.requests[0]?.reason==='version_failed');
       assert.equal(await exists(initialNative),false);
       assert.equal((await controls!.validationState(entry.id,id))?.eligible,true);
     }finally{failBeforeLaunch.mock.restore();}
     const {refusedNative,refusedWire}=await refuseLateCorrection(prior,correct,async()=>(await controls!.state())[0]!.requests[0]!);
     const after=await readState();
     assert.equal(after.validationCorrection,null);
     assert.equal(after.operation,prior.operation);
     assert.deepEqual(after.plan.resourceRequests,[]);
     const boundary=join(refusedNative,'native-boundary-failure.json'),bootstrap=refusedNative+'-bootstrap-failure.json';
     const correctionRoot=dirname(refusedNative),leasePath=join(prior.plan.workspace,'.git/tongxu-writer.json');
     const lease=await readFile(leasePath),originalAttempts=(await readdir(correctionRoot)).sort();
     if(correctionBoundary==='after-registration'||correctionBoundary==='failure-after-registration'||
        correctionBoundary==='workspace-after-registration'||correctionBoundary==='revoke-after-registration'){
       const reserve=IssueImplementations.prototype.reserveValidationCorrection,held=join(f.root,'held-after-registration');
       const failurePath=join(prior.plan.operationRoot,'failure.json');
       const refusal=await readFile(boundary),failure=await readFile(failurePath),bootstrapBytes=await readFile(bootstrap);
       assert.equal(hash(failure),prior.validationFailure.files[failurePath]);
       const workspaceChanged=correctionBoundary==='workspace-after-registration';
       const revoked=correctionBoundary==='revoke-after-registration';
       const target=workspaceChanged?join(prior.plan.workspace,'src/normalize.mjs'):
         correctionBoundary==='failure-after-registration'?failurePath:boundary;
       const original=await readFile(target);
       const changed=Buffer.concat([original,Buffer.from('\n// workspace changed after registration\n')]);
       const expectedReason=revoked?/^repair_revoked$/:workspaceChanged?/^implementation_validation_tree_changed$/:
         correctionBoundary==='failure-after-registration'?/ENOENT.*failure\.json/:/^implementation_validation_bootstrap_unknown$/;
       const trace=await readFile(f.trace);
       const claim=implementationClaim(entry.store,prior.operation);
       let reserved:ReturnType<typeof reserve>|undefined;
       const invalidate=t.mock.method(IssueImplementations.prototype,'reserveValidationCorrection',
         function(this:IssueImplementations,...args:Parameters<typeof reserve>){
           reserved=reserve.apply(this,args);
           if(revoked)revokeInOtherProcess(prior.plan.operationRoot);
           else if(workspaceChanged)fsSync.writeFileSync(target,changed);
           else fsSync.renameSync(target,held);
           return reserved;
         });
       let refused,wire:string,intent:Buffer;
       try{
         await correct();
         await until(v=>reserved&&v.execution?.requests[0]?.controllerActive===false);
         assert.ok(reserved);
         if(revoked){
           assert.ok(await exists(join(prior.plan.operationRoot,'revoked.json')));
           for(const [path,sha] of Object.entries(prior.validationFailure.files))
             assert.equal(hash(await readFile(path)),sha,path);
           assert.deepEqual(await readFile(boundary),refusal);
           assert.deepEqual(await readFile(bootstrap),bootstrapBytes);
         }else if(workspaceChanged)assert.deepEqual(await readFile(target),changed);
         else assert.equal(await exists(target),false);
         if(target!==boundary)assert.deepEqual(await readFile(boundary),refusal);
         if(target!==failurePath)assert.deepEqual(await readFile(failurePath),failure);
         wire=await readFile(join(reserved.nativeDirectory,'stdin.ndjson'),'utf8');
         const turns=wire.trim().split('\n').map(line=>JSON.parse(line)).filter(frame=>frame.method==='turn/start').length;
         const delta=(await readFile(f.trace)).subarray(trace.length).toString().trim().split('\n').filter(Boolean);
         const inputs=delta.filter(line=>JSON.parse(line).kind==='model-input').length;
         t.diagnostic(`After send registration (${correctionBoundary}): ${turns} turn/start, ${inputs} fixture inputs`);
         assert.equal(turns,0);
         assert.equal(inputs,0);
         intent=await readFile(join(reserved.nativeDirectory,'turn-1-intent.json'));
         assert.equal(JSON.parse(intent.toString()).status,'send_registered');
         refused=await readState();
         assert.match(refused.reason,expectedReason);
         assert.deepEqual(refused.validationCorrection,reserved);
         assert.deepEqual(refused.validationFailure,prior.validationFailure);
         assert.equal(refused.result,null);
         assert.deepEqual(implementationClaim(entry.store,prior.operation),claim);
         assert.equal(refused.operation,prior.operation);
         assert.equal(refused.requestSha256,prior.requestSha256);
         assert.deepEqual(refused.plan.resourceRequests,prior.plan.resourceRequests);
         assert.deepEqual(await readFile(leasePath),lease);
       }finally{
         invalidate.mock.restore();
         if(reserved&&workspaceChanged)await writeFile(target,original);
         if(await exists(held))await rename(held,target);
       }
       assert.deepEqual(await readFile(target),original);
       // Exact restoration cannot reopen a committed send intent.
       const retained=(await readdir(correctionRoot)).sort();
       await correct();
       await until(v=>v.execution?.requests[0]?.controllerActive===false&&v.execution.requests[0]?.reason==='implementation_validation_correction_consumed');
       const retried=await readState();
       assert.deepEqual(retried.validationCorrection,refused.validationCorrection);
       assert.deepEqual(retried.validationFailure,prior.validationFailure);
       assert.equal(retried.result,null);
       assert.deepEqual(implementationClaim(entry.store,prior.operation),claim);
       assert.deepEqual((await readdir(correctionRoot)).sort(),retained);
       assert.deepEqual(await readFile(join(reserved.nativeDirectory,'turn-1-intent.json')),intent);
       assert.equal(await readFile(join(reserved.nativeDirectory,'stdin.ndjson'),'utf8'),wire);
       assert.deepEqual(await readFile(join(refusedNative,'stdin.ndjson')),refusedWire);
       assert.deepEqual(await readFile(leasePath),lease);
       const delta=(await readFile(f.trace)).subarray(trace.length).toString().trim().split('\n').filter(Boolean);
       assert.ok(delta.every(line=>JSON.parse(line).kind!=='model-input'));
       return;
     }
     const refuseDamaged=async(paths:string[],possibleSend=false)=>{
       const moved=paths.map((path,i)=>[path,join(f.root,'held-correction-original-'+i)] as const);
       for(const [path,retained] of moved)await rename(path,retained);
       const intent=join(refusedNative,'turn-1-intent.json'),inputs=join(refusedNative,'inputs.json');
       try{
         if(possibleSend){
           await writeFile(intent,canonical({status:'send_registered',inputSha256:'0'.repeat(64)}));
           await writeFile(inputs,canonical([{input:'Possible prior input'}]));
         }
         const evidence=await controls!.validationState(entry.id,id);
         assert.equal(evidence?.eligible,false);
         assert.equal(evidence?.reason,'implementation_validation_bootstrap_unknown');
         await correct();
         for(let n=0;n<500;n++){
           const view=(await controls!.state())[0]!.requests[0]!;
           if(!view.controllerActive){assert.equal(view.reason,'implementation_validation_bootstrap_unknown');break;}
           if(n===499)assert.fail('damaged correction did not settle');
           await new Promise(resolve=>setTimeout(resolve,20));
         }
         const refused=await readState();
         assert.equal(refused.validationCorrection,null);
         assert.equal(refused.operation,prior.operation);
         assert.equal(refused.requestSha256,prior.requestSha256);
         assert.deepEqual(await readFile(leasePath),lease);
       }finally{
         if(possibleSend){await rm(intent);await rm(inputs);}
         for(const [path,retained] of moved)await rename(retained,path);
       }
       assert.deepEqual((await readdir(correctionRoot)).sort(),originalAttempts,'no new attempt or input directory');
       assert.deepEqual(await readFile(join(refusedNative,'stdin.ndjson')),refusedWire);
     };
     await refuseDamaged([boundary]);
     await refuseDamaged([boundary,bootstrap]);
     await refuseDamaged(['launch.json','process.json','stdin.ndjson','stdout.ndjson','exit.json'].map(name=>join(refusedNative,name)),true);
     await refuseDamaged([refusedNative,bootstrap]);
     const boundaryBytes=await readFile(boundary);
     await writeFile(boundary,canonical({reason:'executor_closed',stage:'turn_rejected',turnIds:[]}));
     try{
       await correct();
       await until(v=>v.execution?.requests[0]?.controllerActive===false&&v.execution.requests[0]?.reason==='implementation_validation_bootstrap_unknown');
       assert.equal((await readState()).validationCorrection,null);
       assert.deepEqual((await readdir(correctionRoot)).sort(),originalAttempts);
     }finally{await writeFile(boundary,boundaryBytes);}
     const reserve=IssueImplementations.prototype.reserveValidationCorrection,held=join(f.root,'held-at-dispatch');
     let checkedAtDispatch=false;
     const invalidateAtDispatch=t.mock.method(IssueImplementations.prototype,'reserveValidationCorrection',
       function(this:IssueImplementations,...args:Parameters<typeof reserve>){
         checkedAtDispatch=true;
         fsSync.renameSync(boundary,held);
         try{return reserve.apply(this,args);}
         finally{fsSync.renameSync(held,boundary);}
       });
     try{
       const trace=await readFile(f.trace);
       await correct();
       await until(v=>v.execution?.requests[0]?.controllerActive===false&&v.execution.requests[0]?.reason==='implementation_validation_bootstrap_unknown');
       assert.equal(checkedAtDispatch,true);
       assert.equal((await readState()).validationCorrection,null);
       assert.ok((await readFile(f.trace)).subarray(trace.length).toString().trim().split('\n').filter(Boolean)
         .every(line=>JSON.parse(line).kind!=='model-input'));
       assert.deepEqual(await readFile(leasePath),lease);
       assert.equal((await controls!.validationState(entry.id,id))?.eligible,true);
     }finally{invalidateAtDispatch.mock.restore();}
     await correct();
     const done=await until(v=>v.draft.stage==='delivered'),result=await readState();
     assert.equal(result.operation,prior.operation);
     assert.equal(result.requestSha256,prior.requestSha256);
     assert.deepEqual(result.plan.resourceRequests,[]);
     assert.equal(result.result.status,'completed');
     assert.equal(done.execution!.reports[0]!.tests.passed,true);
     assert.deepEqual(await readFile(join(refusedNative,'stdin.ndjson')),refusedWire);
     const wire=(await readFile(join(result.validationCorrection.nativeDirectory,'stdin.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line));
     assert.equal(wire.filter(frame=>frame.method==='turn/start').length,1);
     return;
   }
   const done=await until(v=>v.draft.stage==='delivered'),report=done.execution!.reports[0]!;
   assert.equal(report.tests.passed,true);
   assert.equal(await git(f.objects,['rev-parse',report.H1+':large-validation.mjs']),await git(f.objects,['rev-parse',H+':large-validation.mjs']));
   return;
 }
 let app=await startWorkbench(planPath,undefined,dependencies);t.after(()=>app.close());let url=new URL(app.url),headers={Authorization:'Bearer '+url.hash.slice(1),'x-tongxu-account':'101','x-tongxu-project':'1'};
 const get=async(path:string)=>{const r=await fetch(url.origin+path,{headers});return {status:r.status,value:await r.json() as any};},post=async(path:string,body:unknown)=>{const r=await fetch(url.origin+path,{method:'POST',headers:{...headers,Origin:url.origin,'Content-Type':'application/json'},body:canonical(body)});return {status:r.status,value:await r.json() as any};};await get('/api/github/projects');
 const chooseImplementer=async(model:string)=>{const settings=(await get('/api/ai-settings')).value;const changed=await post('/api/ai-settings/role',{revision:settings.revision,role:'implementer',choice:{providerId:'fixture-program',model,effort:'max'}});assert.equal(changed.status,200,JSON.stringify(changed.value));};if(fault==='implementation-ai'){assert.equal((await post('/api/ai-settings/scan',{})).status,200);const state=(await get('/api/ai-settings')).value;assert.equal((await post('/api/ai-settings/role',{revision:state.revision,role:'issue_owner',choice:{providerId:'fixture-program',model:'fixture-owner',effort:'max'}})).status,200);}
 const wait=async(id:string,stage:string)=>{const deadline=Date.now()+120000;for(let i=0;i<5000&&Date.now()<deadline;i++){const all=await get('/api/project-work'),work=all.value.works.find((w:any)=>w.id===id);if(work?.stage===stage&&!work.active)return work;if(work?.problem&&work.stage!=='preparing'&&!work.active&&stage!=='needs_input'&&stage!=='authorizing')throw new Error(JSON.stringify(work));await new Promise(r=>setTimeout(r,25));}throw new Error('first_use_fixture_timeout');};
 let reopenedWorkflowRevision:string|undefined;
 if(projectReadonly||sharedCase||supplementRevision||fault==='project-development'||fault==='project-development-failure'||
    fault?.startsWith('project-new-file')&&!registeredCase){
   const workflow=await readCodingWorkflowSource();
   const active=AISettings.prototype.workflowRevision;
   t.mock.method(AISettings.prototype,'workflowRevision',function(this:AISettings,scope:Parameters<typeof active>[0]){
     if(reopenedWorkflowRevision&&scope.repository.id===repository.id)return reopenedWorkflowRevision;
     return sharedInstallation&&scope.repository.id!==repository.id?active.call(this,scope):workflow.identity.revision;
   });
 }
 const scopedProject:ProjectChatScope={account,generation:0,repository:{id:repository.id,nodeId:repository.nodeId,fullName:repository.full_name,
   description:repository.description,private:false,archived:false,defaultBranch:'main',defaultHead:H,
   updatedAt:repository.updated_at,url:'https://github.com/'+repository.full_name}};
 const adoptWorkflow=async()=>{
   const settings=await AISettings.open(JSON.parse(await readFile(planPath,'utf8')).aiSettings);
   try{
     const requestId=randomUUID(),revision=firstCodingWorkflowRevision;
     await settings.checkWorkflow(scopedProject,{requestId,mode:'first-adoption'},async()=>{},async()=>({main:'e'.repeat(40),firstMerged:true}));
     await settings.activateWorkflow(scopedProject,{checkRequestId:requestId,revision},async()=>{},async()=>({
       runtimeHead:H,runtimeFilesSha256:hash('fixture runtime'),operation:randomUUID(),materialSha256:hash('fixture material'),
       testReport:'Controlled adoption evidence for the workbench fixture',withCurrent:<T>(commit:()=>T)=>commit()
     }));
   }finally{await settings.close();}
 };
 if(issueRevisionCase||registeredCase)await adoptWorkflow();
 const first={requestId:randomUUID(),conversationId:randomUUID(),issueNumber:201,goal:'Please implement the original Issue',newWork:false};const empty={...first,goal:''};let created=await post('/api/project-work/create',empty);assert.equal(created.status,200);assert.equal((await post('/api/project-work/create',empty)).value.id,first.requestId);
 const cross=await post('/api/project-work/create',{...first,requestId:randomUUID(),conversationId:randomUUID()});assert.equal(cross.value.id,first.requestId);
 await post('/api/project-work/'+first.requestId+'/prepare',{goal:first.goal});await wait(first.requestId,'needs_input');assert.equal((await get('/api/project-work/'+first.requestId)).value.draft.problem,'project_work_repository_location_required');assert.equal((await get('/api/project-work/'+first.requestId)).value.draft.goal,first.goal);assert.equal((await readFile(f.trace,'utf8')).includes('model-input'),false);
 await app.close();app=await startWorkbench(planPath,undefined,dependencies);url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};await get('/api/github/projects');assert.equal((await get('/api/project-work/'+first.requestId)).value.draft.goal,first.goal);
 assert.equal((await post('/api/project-work/settings',{repositoryPath:f.objects})).status,200);
 const changeReviewPeer=async(use:boolean)=>{
   if(use)assert.equal((await post('/api/ai-settings/scan',{})).status,200);
   const revision=(await get('/api/ai-settings')).value.revision;
   assert.equal((await post('/api/ai-settings/role',{revision,role:'verifier_impact',
     choice:use?{providerId:hash(issuePeer!.binary),model:'fixture/model-next',effort:'future-depth'}:null})).status,200);
 };
 if(adoptedReview)await changeReviewPeer(true);
 const approveIssue=async(id:string)=>{
   const route='/api/project-work/'+id,draft=(await get(route)).value.draft;
   assert.equal(draft.issueReviewRequired,true);
   const response=await post(route+'/review-issue',{issueBodySha256:draft.issue.bodySha256});
   assert.equal(response.status,202,JSON.stringify(response.value));
   for(let i=0;i<1000;i++){
     const review=(await get(route)).value.issueReview;
     if(review?.state==='returned'){
       assert.equal(review.approved,true);
       assert.equal(review.issueBodySha256,draft.issue.bodySha256);
       assert.notEqual(review.correctness.sessionId,review.minimality.sessionId);
       return review;
     }
     if(review?.state==='pending_or_unknown')assert.fail(JSON.stringify(review));
     await new Promise(r=>setTimeout(r,25));
   }
   assert.fail('fixture_issue_review_timeout');
 };
 if(adoptionBinding||registeredCase){
   const route=(id:string)=>'/api/project-work/'+id;
   const detail=async(id:string)=>(await get(route(id))).value;
   const reopen=async(overrides:NonNullable<Parameters<typeof startWorkbench>[2]>={})=>{
     await app.close();app=await startWorkbench(planPath,undefined,{...dependencies,...overrides});
     url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};
     assert.equal((await get('/api/github/projects')).status,200);
   };
   const create=async(issueNumber:number,extras:Record<string,unknown>={})=>{
     const request={...first,requestId:randomUUID(),conversationId:randomUUID(),issueNumber,newWork:true,...extras};
     const result=await post('/api/project-work/create',request);assert.equal(result.status,200,JSON.stringify(result.value));return result.value.id as string;
   };
   const prepare=async(id:string,projectDevelopment=false,state='prepared')=>{
     assert.equal((await post(route(id)+'/prepare',{goal:first.goal,...(projectDevelopment?{projectDevelopment:true}:{})})).status,202);
     await wait(id,state);return (await detail(id)).draft;
   };
   const start=async(id:string,projectDevelopment:boolean)=>{
     const {draft}=await detail(id);
     return post(route(id)+'/start',{version:draft.version,proposalSha256:draft.preparation.proposalDigest,...(projectDevelopment?{projectDevelopment:true}:{})});
   };
   const approveOwner=async()=>{
     const owner=new URL(ownerURLs.at(-1)!);
     const response=await fetch(url.origin+'/api/project-owner/approve',{method:'POST',
       headers:{Authorization:'Owner '+owner.hash.slice(1),Origin:url.origin,'Content-Type':'application/json'},body:'{}'});
     assert.equal(response.status,202,await response.text());
   };
   const implementation=async(id:string)=>{
     await wait(id,'delivered');
     const {draft,execution}=await detail(id),entry=JSON.parse(await readFile(draft.catalog.path,'utf8')).entries[0];
     const q=await QueueStore.open(entry.store);
     try{
       const state=q.issueImplementations().state(entry.id,draft.requestId);
       const input=await wire(join(state.plan.operationRoot,'implementer'));
       assert.equal(input.filter((frame:any)=>frame.method==='turn/start').length,1);
       assert.equal(execution.reports[0].tests.passed,true);
       return {draft,entry,state,input};
     }finally{q.close();}
   };
   const wire=async(directory:string)=> (await readFile(join(directory,'stdin.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line));
   const modelInputs=async()=> (await readFile(f.trace,'utf8')).trim().split('\n').filter(Boolean).map(line=>JSON.parse(line)).filter(frame=>frame.kind==='model-input');
   if(adoptionBinding){
     const original=await modelInputs(),active=(await get('/api/ai-settings/workflow')).value.activeRevision;
     const refused=await post('/api/project-work/draft-issue',{requestId:randomUUID(),goal:first.goal});
     assert.deepEqual([refused.status,refused.value.error],[503,'project_issue_draft_workflow_not_adopted']);
     assert.deepEqual(await modelInputs(),original);
     assert.equal((await get('/api/project-work')).value.issueDraftAvailable,false);
     assert.equal((await get('/api/project-work')).value.issueProposal,null);

     // Build the actual historical author/planner capture as an explicit
     // candidate exercise. The normal project default remains unchanged.
     const proposalId=randomUUID(),draftRoot=join(config.root,'issue-drafts',hash(workProjectKey(scopedProject))),directory=join(draftRoot,proposalId);
     await mkdir(draftRoot,{recursive:true,mode:0o700});
     const store=await ProjectWorkStore.open(config.root);
     let history;
     try{
       store.registerIssueProposal(scopedProject,proposalId,first.goal,H);
       await runProjectIssueDraft(directory,{requestId:proposalId,repository:repository.full_name,head:H,goal:first.goal},
         {...f.config,timeoutMs:30000},async()=>{},()=>{},()=>{},firstCodingWorkflowRevision);
       history=await readProjectIssueDraft(directory,proposalId,repository.full_name);
       assert.equal(history?.state,'ready');
       if(history?.state!=='ready')throw Error('original draft unavailable');
       store.sealIssueProposal(scopedProject,proposalId,history.bodySha256);
     }finally{store.close();}
     assert.equal((await post('/api/project-work/draft-issue',{requestId:proposalId,goal:first.goal})).value.bodySha256,history.bodySha256);
     assert.equal((await post('/api/project-work/issue-publication',{requestId:proposalId})).status,200);
     publishedIssueBody=history.body;publishedIssueTitle=history.title;publishedIssueCreatedAt=new Date().toISOString();
     const legacy=await create(204,{newWork:false,issueProposalId:proposalId}),prepared=await prepare(legacy);
     assert.equal(prepared.workflowRevision,active);
     assert.equal(prepared.preparation.preparationVersion,4);
     assert.equal(prepared.preparation.workflowPrompt,undefined);
     assert.equal((await approveIssue(legacy)).workflowRevision,firstCodingWorkflowRevision);
     const legacyInputs=await readFile(join(prepared.preparation.directory,'input.json'));
     assert.equal((await get('/api/ai-settings/workflow')).value.adopted,undefined);

     await adoptWorkflow();await reopen();
     assert.equal((await get('/api/ai-settings/workflow')).value.activeRevision,firstCodingWorkflowRevision);
     assert.equal((await get('/api/project-work')).value.issueDraftAvailable,true);
     assert.equal((await start(legacy,false)).value.waitingForOwner,true);
     await approveOwner();
     const old=await implementation(legacy);
     assert.deepEqual(await readFile(join(old.draft.preparation.directory,'input.json')),legacyInputs);
     assert.equal(old.state.plan.request.workflowPrompt,undefined);
     assert.equal(old.input.find(frame=>frame.method==='thread/start').params.dynamicTools.some((tool:any)=>tool.name==='tongxu_create_file'),false);

     const modern=await create(204),newDraft=await prepare(modern);
     assert.equal(newDraft.preparation.workflowPrompt.revision,firstCodingWorkflowRevision);
     await approveIssue(modern);
     assert.equal((await start(modern,true)).value.waitingForOwner,true);
     await approveOwner();
     const current=await implementation(modern);
     assert.equal(current.state.plan.request.workflowPrompt.revision,firstCodingWorkflowRevision);
     const subject={workspace:current.state.plan.workspace,H:current.draft.delivery.H,B:H,issue:current.draft.issue};
     const linkedCandidate=async(work:typeof current,pr:number,create:(queue:QueueStore)=>Promise<{candidateItem:string}>)=>{
       const queue=await QueueStore.open(work.entry.store);
       try{
         queue.enableTaskLinks();
         const {candidateItem}=await create(queue),task=work.state.task;
         const requestPath=join(f.root,'link-'+pr+'.json');
         await writeFile(requestPath,canonical({schemaVersion:1,kind:'tongxu-task-candidate-link',task,candidateItem,source:'Exact fixture task/PR association'}));
         const linked=await linkTaskCandidate(work.entry.store,requestPath);
         assert.deepEqual([linked.current,linked.pr,linked.H,linked.B,linked.target],[true,pr,work.draft.delivery.H,H,work.entry.target]);
         return linked;
       }finally{queue.close();}
     };
     const formalFor=async(work:typeof current,pr:number)=>{
       const basis={workspace:work.state.plan.workspace,H:work.draft.delivery.H,B:H,issue:work.draft.issue};
       if(!historicalDirectory)return formalFixture(t,deliveryBinding?'pass':'owner',false,false,basis);
       let result!:Awaited<ReturnType<typeof formalFixture>>;
       await linkedCandidate(work,pr,async queue=>{
         result=await formalFixture(t,'pass',false,false,{...basis,pr,target:work.entry.target,
           mirror:queue,scope:work.entry.context.scope});
         return {candidateItem:result.item};
       });
       return result;
     };
     const formal=await formalFor(current,1);
     assert.equal(formal.entry.workflowContract,undefined);
     const plan=JSON.parse(await readFile(planPath,'utf8'));
     plan.sources=formal.sources.map(source=>({...source,title:'Exact ordinary work in legacy formal directory'}));
     let updateFormalIssue:((body:string)=>Promise<void>)|undefined,factualVersion:any;
     const remote=factualDelivery||materialChange?await sourceFixture(t,formal.live.candidate.repository,true):null;
     if(remote){
       const issue=formal.live.issue,issuePath='repos/'+formal.live.candidate.repository+'/issues/'+issue.number;
       if(factualDelivery)updateFormalIssue=async body=>{
         publishedIssueBody=body;
         await remote.change({related:{[issuePath]:{number:issue.number,body,html_url:issue.url}}});
       };
       await remote.change({H:subject.H,B:subject.B,target:formal.live.candidate.target,body:'Original reviewed PR discussion',
         related:{[issuePath]:{number:issue.number,body:issue.body,html_url:issue.url}}});
       formal.q.events().configure(Buffer.from(canonical(remote.profile)));
       await sourceTick(formal.store);
     }
     let deliveryChecks:{before:()=>Promise<void>;after:()=>Promise<void>}|undefined;
     let changedMaterial:{applicable:()=>string|undefined;receiveOperations:()=>string[];waiting:()=>Promise<void>}|undefined;
     if(deliveryBinding){
       const scoped=historicalDirectory?{...subject,target:current.entry.target,scope:current.entry.context.scope}:subject;
       const existing=await formalFixture(t,'pass',false,false,scoped),fresh=await formalFixture(t,'pass',false,false,scoped);
       const before=await receive(existing),saved=await before.run(),oldMerge=await merge(t,existing,saved.operation);
       const next=await receive(fresh);
       const legacy=await formalFor(old,92);
       const legacyItem=historicalDirectory?legacy.item:(await legacy.packet({pr:92,H:old.draft.delivery.H,B:H})).item;
       const legacySource={id:'legacy-work-pr',store:legacy.store,item:legacyItem,title:'Old ordinary workflow'};
       const catalog=JSON.parse(await readFile(formal.catalog,'utf8'));
       catalog.entries.push({...legacy.entry,id:'legacy-work-formal',source:legacySource.id});
       await writeFile(formal.catalog,canonical(catalog));
       plan.sources.push({...existing.sources[0]!,id:'previous-reception',title:'Original permitted reception'},
         {...fresh.sources[0]!,id:'new-reception',title:'New independent reception'},legacySource);
       if(materialChange)changedMaterial={applicable:()=>{
         const source=fresh.q.formalReviews().currentSource(fresh.item);
         return fresh.q.formalDeliveryReview(fresh.item,source.packet,'fixture')?.reference.operation;
       },receiveOperations:()=>fresh.q.status().operations.filter((operation:any)=>operation.result?.receiver).map((operation:any)=>operation.id),waiting:async()=>{
         await assert.rejects(next.run(),/formal_delivery_review_required/);
         await assert.rejects(oldMerge.prepare(),/formal_delivery_review_required/);
         assert.equal(await next.count(),0);
         assert.equal(oldMerge.publisher.requests.length,0);
       }};
       deliveryChecks={before:async()=>{
         await assert.rejects(oldMerge.prepare(),/formal_delivery_review_required/);
         await assert.rejects(next.run(),/formal_delivery_review_required/);
         assert.equal(await next.count(),0);
         assert.equal(oldMerge.publisher.requests.length,0);
         assert.equal((await before.run()).receiver.bindingHash,saved.receiver.bindingHash);
         const oldPacket=legacy.q.formalReviews().currentSource(legacyItem).packet;
         assert.equal(legacy.q.formalDeliveryReview(legacyItem,oldPacket,'fixture'),null);
         const oldReceiver=await receive(legacy,legacyItem),received=await oldReceiver.run();
         assert.equal(received.receiver.judgment.verdict,'ACCEPT_WITHIN_SCOPE');
         assert.equal(received.receiver.formalReview,undefined);
         assert.equal(await oldReceiver.count(),1);
       },after:async()=>{
           if(historicalDirectory){
             const catalog=current.draft.catalog.path;
             await rename(catalog,catalog+'.fixture-unavailable');
             try{
               await assert.rejects(next.run(),/formal_delivery_configuration_changed/);
               assert.equal(await next.count(),0);
             }finally{await rename(catalog+'.fixture-unavailable',catalog);}
           }
           if(updateFormalIssue){
             const accepted=publishedIssueBody!;
             await updateFormalIssue(accepted.replace('fallback','replacement')+'\nThe acceptance now requires an empty label.');
             await assert.rejects(next.run(),/formal_delivery_requirements_changed/);
             assert.equal(await next.count(),0);
             await updateFormalIssue(accepted);
           }
           const received=await next.run();
           assert.equal(received.receiver.judgment.verdict,'ACCEPT_WITHIN_SCOPE');
           assert.equal(await next.count(),1);
           if(factualVersion){
             const savedInput=JSON.parse(await readFile(join(received.receiver.directory,'binding-input.json'),'utf8'));
             assert.deepEqual(savedInput.data.projectIssueVersion,factualVersion);
           }
           await assert.rejects(oldMerge.prepare(),/formal_delivery_reception_scope_changed/);
           const publisher=await merge(t,fresh,received.operation);
           assert.equal((await publisher.prepare()).merge.phase,'resources_pending');
           assert.equal((await publisher.run()).merge.phase,'exact_merge_result_verified');
           assert.equal(publisher.publisher.requests.filter(row=>row.method==='PUT').length,1);
       }};
     }
     plan.formalReview={path:formal.catalog,sha256:hash(await readFile(formal.catalog))};
     await writeFile(planPath,canonical(plan));
     await reopen(remote?{}:{formalSourceReader:async()=>formal.live});
     const formalRoute='/api/formal-review/'+formal.entry.id;
     if(updateFormalIssue){
       const routeId=route(modern),body=subject.issue.body;
       const preview=await post(routeId+'/check-issue-facts',{});
       assert.equal(preview.status,200,JSON.stringify(preview.value));
       const edited=body+preview.value.appendix;
       await updateFormalIssue(edited);
       const before=await post(formalRoute+'/prepare',{requestId:randomUUID()});
       assert.equal(before.value.error,'formal_adopted_issue_changed');
       assert.deepEqual(await formal.calls(),[]);
       const checked=await post(routeId+'/check-issue-facts',{});
       assert.equal(checked.value.state,'ready');
       const accepted=await post(routeId+'/accept-issue-facts',{bodySha256:hash(edited)});
       assert.equal(accepted.status,200,JSON.stringify(accepted.value));
       factualVersion=accepted.value.issueVersion;
       await reopen();assert.deepEqual((await detail(modern)).issueVersion,factualVersion);
       assert.equal((await detail(modern)).draft.delivery.H,subject.H);
     }
     const deliveryView=await detail(modern),candidate=deliveryView.formalWork?.candidate;
     assert.deepEqual(candidate,formal.live.candidate);
     await deliveryChecks?.before();
     const reviewId=randomUUID();
     let reviewPageBeforePrepare:any;
     if(historicalDirectory){
       assert.equal(old.draft.issue.number,subject.issue.number);
       assert.notEqual(old.draft.delivery.H,subject.H);
       assert.equal((await post(route(old.draft.id)+'/stop',{})).value.stopRequested,true);
       const unrelatedCatalog=old.draft.catalog.path,relatedCatalog=current.draft.catalog.path;
       const hide=async(file:string)=>{
         const saved=file+'.fixture-unavailable';await rename(file,saved);
         return ()=>rename(saved,file);
       };
       const restoreRelated=await hide(relatedCatalog);
       try{
         for(const body of [{requestId:reviewId},{requestId:reviewId,projectWorkId:modern,expectedCandidate:candidate}]){
           const refused=await post(formalRoute+'/prepare',body);
           assert.deepEqual([refused.status,refused.value.error],[503,'formal_delivery_configuration_changed']);
         }
         assert.deepEqual(await formal.calls(),[]);
       }finally{await restoreRelated();}
       const restoreUnrelated=await hide(unrelatedCatalog);t.after(restoreUnrelated);
       const restoreQueue=await hide(old.entry.store);
       try{
         const unknown=await post(formalRoute+'/prepare',{requestId:reviewId});
         assert.deepEqual([unknown.status,unknown.value.error],[503,'formal_delivery_configuration_changed']);
         assert.deepEqual(await formal.calls(),[]);
       }finally{await restoreQueue();}
       await reopen({formalSourceReader:async()=>formal.live});
       reviewPageBeforePrepare=(await get('/api/formal-review')).value;
       const resolved=await post(formalRoute+'/prepare',{requestId:reviewId});
       assert.equal(resolved.status,200,'A is linked to this PR and B to another: '+JSON.stringify(resolved.value));
       assert.equal(formal.q.formalReviews().state(resolved.value.operation).request.projectWork?.id,modern);
       // A persisted work from before the locator field was added can still
       // use its original per-work queue's retained link and catalog digest.
       const history=await ProjectWorkStore.open(config.root);
       try{
         const archived=history.get(scopedProject,old.draft.id);
         const {sourceStore:originalStore,...legacy}=archived;
         assert.equal(originalStore,old.entry.store);
         history.save(scopedProject,legacy,archived.revision);
       }finally{history.close();}
       await reopen({formalSourceReader:async()=>formal.live});
       const legacyRead=await post(formalRoute+'/prepare',{requestId:reviewId});
       assert.equal(legacyRead.status,200,JSON.stringify(legacyRead.value));
       assert.equal(legacyRead.value.operation,resolved.value.operation);
       assert.equal((await get('/api/project-work')).status,200);
       assert.deepEqual((await detail(modern)).formalWork,deliveryView.formalWork);
     }
     let registered;
     if(deliveryBinding){
       const prepares:any[]=[],starts:any[]=[],id=reviewId;
       const page=await workbenchPage({hash:url.hash,fetch:async(path,options)=>{
         const result=await fetch(url.origin+path,{...options,headers:{...options.headers,...(options.method==='POST'?{Origin:url.origin}:{})}});
         if(path===formalRoute+'/prepare')prepares.push({body:JSON.parse(options.body),value:await result.clone().json(),status:result.status});
         if(path===formalRoute+'/start')starts.push(JSON.parse(options.body));
         return result;
       }});
       page.run(await readFile(new URL('../../../web/workbench/formal-review.js',import.meta.url),'utf8'));
       page.run(`gh.account=${JSON.stringify(account)};gh.selected={id:${repository.id}};render=()=>{};crypto.randomUUID=()=>${JSON.stringify(id)}`);
       const state=reviewPageBeforePrepare??(await get('/api/formal-review')).value;
       const choose=async(work?:unknown)=>{
         page.run(`Object.assign(formalData(),${JSON.stringify({...state,loaded:true})})`);
         const panel=page.run(`formalReviewPanel(${JSON.stringify(formal.entry.source)}${work?','+JSON.stringify(work):''})`);
         const button=panel.children.find((node:{textContent:string})=>node.textContent==='启动正式审核');
         assert.ok(button&&!button.disabled);
         await button.onclick();
       };
       await choose();assert.equal(prepares[0]?.status,200,JSON.stringify(prepares));
       const firstRequest=formal.q.formalReviews().state(prepares[0]!.value.operation).request;
       await choose(deliveryView.formalWork);
       assert.equal(prepares[1]?.status,200,JSON.stringify(prepares));
       assert.deepEqual(prepares.map(({body})=>Object.keys(body).sort()),[['requestId'],['expectedCandidate','projectWorkId','requestId']]);
       assert.equal(prepares[0]!.value.operation,prepares[1]!.value.operation);
       assert.deepEqual(starts,[{operation:prepares[0]!.value.operation},{operation:prepares[0]!.value.operation}]);
       assert.deepEqual(formal.q.formalReviews().state(prepares[1]!.value.operation).request,firstRequest);
       assert.deepEqual(firstRequest.projectCombination.criteria,deliveryView.formalCriteria);
       assert.deepEqual(firstRequest.material.sourceEvidence.projectWorkCriteria,deliveryView.formalCriteria);
       if(factualVersion){
         assert.deepEqual(firstRequest.material.sourceEvidence.projectIssueVersion,factualVersion);
         assert.equal(firstRequest.material.issue.body,subject.issue.body);
         assert.equal(firstRequest.projectCombination.issueBodySha256,factualVersion.reviewedBodySha256);
       }
       registered=prepares[0]!;
     }else registered=await post(formalRoute+'/prepare',{requestId:randomUUID(),projectWorkId:modern,expectedCandidate:candidate});
     assert.equal(registered.status,200,JSON.stringify(registered.value));
     const operation=registered.value.operation,request=formal.q.formalReviews().state(operation).request;
     assert.equal(request.workflowReview?.correctness.revision,firstCodingWorkflowRevision);
     assert.equal(request.projectWork?.id,modern);
     assert.equal(request.projectWorkTest?.testPlanSha256,current.entry.testPlanSha256);
     if(!deliveryBinding)assert.equal((await post(formalRoute+'/start',{operation})).status,202);
     // Each exchange rechecks the original Issue and PR through subprocesses.
     // Use the same observation window as the ordinary work fixture above.
     const until=Date.now()+120000;
     let result;
     do{
       if(Date.now()>=until)assert.fail('fixture bound formal review did not end');
       result=(await get('/api/formal-review-report/'+formal.entry.id+'/'+operation)).value;
       if(result.controllerActive)await new Promise(resolve=>setTimeout(resolve,40));
     }while(result.controllerActive);
     assert.equal(result.phase,deliveryBinding?'pass':'owner_decision',JSON.stringify(result.detail));
     const initial=formal.q.formalReviews().state(operation).stages.filter((stage:any)=>stage.stage.key.endsWith('-initial'));
     assert.deepEqual(initial.map((stage:any)=>stage.stage.key),['round-1/correctness-initial','round-1/impact-initial']);
     assert.equal((await wire(initial[0]!.stage.directory)).filter(frame=>frame.method==='turn/start').length,2);
     assert.equal((await wire(initial[1]!.stage.directory)).filter(frame=>frame.method==='session/prompt').length,2);
     assert.ok(initial.every((stage:any)=>stage.dispatched&&stage.returned));
     assert.equal(formal.q.formalReviews().state(operation).stages.filter((stage:any)=>stage.stage.key.endsWith('-exchange')).length,2);
     if(materialChange&&remote&&changedMaterial){
       const records=formal.q.formalReviews(),original=records.state(operation),originalResult=result.result,originalCalls=await formal.calls();
       const peerCalls=await issuePeer!.calls(),originalReceptions=changedMaterial.receiveOperations();
       const read=async(id=operation)=>(await get('/api/formal-review-report/'+formal.entry.id+'/'+id)).value;
       const state=async()=>(await get('/api/formal-review')).value;
       const row=(s:any,id=operation)=>s.entries.find((entry:any)=>entry.id===formal.entry.id).requests.find((r:any)=>r.operation===id);
       const before=row(await state());
       assert.equal(changedMaterial.applicable(),operation);
       const poll=async()=>{
         const pr=candidate.pr,directory=join(formal.store,'source-poll-'+pr+'-'+randomUUID()),events=formal.q.events();
         const poll=events.beginPoll(pr,directory,true);
         if(!poll.started)throw Error('fixture_pr_poll_not_started');
         return events.observe(pr,poll.sequence,await readEventSource(remote.profile,pr,directory,poll.knownPublished));
       };
       await remote.change({mode:'forbidden-comments'});
       assert.equal((await poll()).complete,false);
       const unavailableView=await state(),unavailable=row(unavailableView);
       assert.equal(records.currentSource(original.item).packet,original.packet);
       await remote.change({mode:'normal',body:'Updated PR explanation with the same source and target Git commits.'});
       assert.equal((await poll()).complete,true);
       const unreconciled=row(await state());
       assert.equal(records.currentSource(original.item).packet,original.packet);
       formal.q.events().reconcilePackets([original.item]);
       const latest=records.currentSource(original.item);
       assert.notEqual(latest.packet,original.packet);
       assert.equal(latest.current,true);
       assert.equal(latest.candidate.H,candidate.H);
       assert.equal(latest.candidate.B,candidate.B);
       assert.equal(latest.candidate.targetRef,candidate.target);
       await changedMaterial.waiting();
       await reopen();
       const changes=await state(),prior=row(changes);
       assert.equal(prior.phase,'pass');
       assert.equal(prior.criteriaSha256,before.criteriaSha256);
       assert.deepEqual(prior.candidate,before.candidate);
       assert.equal(prior.materialStatus,'historical','an exact commit and criteria cannot keep PASS current after its material packet changes');
       assert.deepEqual([before.materialStatus,unavailable.materialStatus,unreconciled.materialStatus],['current','unknown','unknown']);
       const page=await workbenchPage({hash:url.hash,fetch:(path,options)=>fetch(url.origin+path,options)});
       page.run(await readFile(new URL('../../../web/workbench/formal-review.js',import.meta.url),'utf8'));
       page.run(`gh.account=${JSON.stringify(account)};gh.selected={id:${repository.id}};render=()=>{}`);
       const surfaces=(data:any)=>{
         page.run(`Object.assign(formalData(),${JSON.stringify({...data,loaded:true})})`);
         type Element={textContent:string;children:Element[]};
         const labels=(node:Element):string[]=>[node.textContent,...node.children.flatMap(labels)];
         return [undefined,deliveryView.formalWork].map(work=>labels(page.run(`formalReviewPanel(${JSON.stringify(formal.entry.source)}${work?','+JSON.stringify(work):''})`)));
       };
       for(const texts of surfaces(changes)){
         assert.ok(texts.includes('历史材料 · 第 1 轮 · 原结论 PASS'));
         assert.ok(texts.includes('当前材料待适用的正式审核。'));
         assert.ok(!texts.includes('第 1 轮 · 正式 PASS'));
       }
       for(const texts of surfaces(unavailableView)){
         assert.ok(texts.includes('材料待核 · 第 1 轮 · 原结论 PASS'));
         assert.ok(!texts.includes('第 1 轮 · 正式 PASS'));
       }
       const originalReport=await read();
       assert.equal(originalReport.materialStatus,'historical');
       assert.deepEqual(originalReport.result,originalResult);
       assert.deepEqual(originalReport.fullStages,result.fullStages);
       await page.run(`formalReport(${JSON.stringify(formal.entry.id)},${JSON.stringify(operation)})`);
       assert.match(page.nodes.get('report-meta')!.textContent,/历史材料 · 原结论 pass/);
       assert.match(page.nodes.get('report-body')!.textContent,/review/i);
       assert.deepEqual(await formal.calls(),originalCalls);
       assert.deepEqual(await issuePeer!.calls(),peerCalls);
       assert.deepEqual(changedMaterial.receiveOperations(),originalReceptions);
       assert.deepEqual(records.forEntry(formal.entry.id).map(item=>item.operation),[operation]);
       await changedMaterial.waiting();
       const next=await post(formalRoute+'/prepare',{requestId:randomUUID(),projectWorkId:modern,expectedCandidate:candidate});
       assert.equal(next.status,200,JSON.stringify(next.value));
       assert.notEqual(next.value.operation,operation);
       assert.equal(records.state(next.value.operation).packet,latest.packet);
       await changedMaterial.waiting();
       assert.equal((await post(formalRoute+'/start',{operation:next.value.operation})).status,202);
       let fresh;
       const deadline=Date.now()+120000;
       do{
         if(Date.now()>=deadline)assert.fail('same-candidate materials did not complete review');
         fresh=await read(next.value.operation);
         if(fresh.controllerActive)await new Promise(resolve=>setTimeout(resolve,40));
       }while(fresh.controllerActive);
       assert.equal(fresh.phase,'pass',JSON.stringify(fresh.detail));
       assert.equal(fresh.materialStatus,'current');
       assert.equal(changedMaterial.applicable(),next.value.operation);
       assert.equal(fresh.criteriaSha256,before.criteriaSha256);
       assert.deepEqual(fresh.candidate,before.candidate);
       assert.notEqual(fresh.material.sha256,result.material.sha256);
       assert.deepEqual((await read()).result,originalResult);
       assert.deepEqual(records.state(operation).request,original.request);
       for(const texts of surfaces(await state())){
         assert.ok(texts.includes('历史材料 · 第 1 轮 · 原结论 PASS'));
         assert.ok(texts.includes('第 1 轮 · 正式 PASS'));
         assert.ok(!texts.includes('当前材料待适用的正式审核。'));
       }
       t.diagnostic(JSON.stringify({sameCandidate:candidate,criteria:before.criteriaSha256,oldPacket:original.packet,newPacket:latest.packet,
         oldReview:operation,newReview:next.value.operation,receptionDuringChanges:0}));
     }
     await deliveryChecks?.after();
     if(historicalDirectory){
       const before=await formal.calls(),scope=current.entry.context.scope;
       const ambiguous=await linkedCandidate(current,93,async queue=>({candidateItem:(await formal.packet({pr:93,H:subject.H,B:H,
         target:current.entry.target,scopeId:scope.id,scopeVersion:scope.version,scopeSource:scope.source,mirror:queue})).item}));
       const refused=await post(formalRoute+'/prepare',{requestId:randomUUID(),projectWorkId:modern,expectedCandidate:candidate});
       assert.deepEqual([refused.status,refused.value.error],[503,'project_work_multiple_current_prs']);
       assert.deepEqual(await formal.calls(),before);
       t.diagnostic(JSON.stringify({reviewOperation:operation,work:modern,originalTask:current.state.task,pr:candidate.pr,
         settledOtherWork:old.draft.id,otherPr:92,ambiguousPr:ambiguous.pr,formalInputs:before.length}));
     }
     if(factualVersion){
       const revised=subject.issue.body.replace('fallback','changed fallback')+'\n\nThe acceptance requires an empty default now.';
       await updateFormalIssue!(revised);
       const next=await create(subject.issue.number),newWork=await detail(next);
       assert.equal(newWork.draft.issue.bodySha256,hash(revised));
       assert.equal(newWork.draft.issueReviewRequired,true);
       assert.ok(newWork.issueReview?.approved!==true);
       assert.deepEqual((await detail(modern)).issueVersion,factualVersion);
       t.diagnostic(JSON.stringify({recordedFacts:factualVersion.observedBodySha256,reviewedIssue:factualVersion.reviewedBodySha256,
         substantiveIssue:hash(revised),newReviewPending:true}));
     }
     t.diagnostic(JSON.stringify({workflow:firstCodingWorkflowRevision,legacyHead:old.draft.delivery.H,H:current.draft.delivery.H,B:H,
       testPlanSha256:current.entry.testPlanSha256,formalOperation:operation,formalPhase:result.phase,formalInputs:[2,2]}));
     return;
   }

   const review=async(id:string)=>{
     const {draft}=await detail(id);
     assert.equal((await post(route(id)+'/review-issue',{issueBodySha256:draft.issue.bodySha256})).status,202);
     for(let n=0;n<500;n++){
       const value=(await detail(id)).issueReview;
       if(value?.state==='returned'){assert.equal(value.approved,true);return value;}
       await new Promise(resolve=>setTimeout(resolve,25));
     }
     return assert.fail('registered work Issue review did not return');
   };
   if(apiApproval){
     // Stop after durable work authorization, before an implementation model.
     t.mock.method(IssueImplementationControls.prototype,'prepare',async()=>{throw new Error('fixture_stop_before_implementation');});
     const owner=async(action='')=>{
       const token=new URL(ownerURLs.at(-1)!).hash.slice(1);
       const response=await fetch(url.origin+'/api/project-owner'+action,{method:action?'POST':'GET',
         headers:{Authorization:'Owner '+token,Origin:url.origin,'Content-Type':'application/json'},...(action?{body:'{}'}:{})});
       return {status:response.status,value:await response.json() as any};
     };
     const readApproval=async(id:string)=>{
       for(let i=0;i<500;i++){
         const d=(await detail(id)).draft;
         if(d.catalog){
           const entry=JSON.parse(await readFile(d.catalog.path,'utf8')).entries[0];
           const {billing}=JSON.parse(await readFile(entry.config.path,'utf8'));
           assert.equal(billing.mode,'selected_native_account');
           assert.equal(billing.apiApproval.delegation,entry.authorization.implement);
           return billing.apiApproval;
         }
         if(d.problem)assert.fail(d.problem);
         await new Promise(resolve=>setTimeout(resolve,25));
       }
       assert.fail('API evidence timeout');
     };
     const id=first.requestId;await review(id);
     const before=await modelInputs();
     await prepare(id,true);
     assert.deepEqual((await detail(id)).billing,{route:'api',serviceOrigin:'https://api.example.test',needsConfirmation:true});
     assert.equal((await start(id,true)).value.waitingForOwner,true);
     const view=(await owner()).value.preview;
     assert.equal(view.nativeExecution,'inherit');
     assert.equal(view.apiFee.needsConfirmation,true);
     assert.equal(view.apiFee.developmentSha256,null);
     assert.equal(view.apiFee.account.serviceOrigin,'https://api.example.test');
     assert.doesNotMatch(JSON.stringify(view),/secret\/path|synthetic billing identity/);
     assert.equal((await owner('/approve')).value.error,'project_work_api_confirmation_required');
     assert.deepEqual((await owner('/approve-api')).value,{accepted:false,apiConfirmed:true});
     assert.equal((await detail(id)).draft.catalog,null);
     assert.equal((await owner('/approve')).status,202);
     const receipt=await readApproval(id);
     assert.deepEqual(await modelInputs(),before);
     await reopen();
     const second=await create(202);await review(second);await prepare(second,true);
     assert.deepEqual((await detail(second)).billing,{route:'api',serviceOrigin:'https://api.example.test',needsConfirmation:false});
     const secondStart=await start(second,true);
     assert.equal(secondStart.status,202,JSON.stringify(secondStart.value));
     assert.ok(!secondStart.value.waitingForOwner);
     assert.deepEqual(await readApproval(second),receipt);
     assert.equal(ownerURLs.length,1);
     await writeFile(join(f.root,'auth.json'),'synthetic billing identity B');
     const third=await create(202);await review(third);await prepare(third,true);
     assert.equal((await start(third,true)).value.waitingForOwner,true);
     assert.ok((await owner()).value.preview.apiFee.developmentSha256);
     assert.equal((await owner('/approve')).value.error,'project_work_api_confirmation_required');
     await writeFile(join(f.root,'auth.json'),'synthetic billing identity C');
     assert.equal((await owner('/approve-api')).value.error,'project_work_billing_route_changed');
     assert.equal((await detail(third)).draft.catalog,null);
     return;
   }
   if(registeredNoDelegation){
     const id=first.requestId,approval=await review(id);
     const empty=await create(203),inexact=await create(204);
     await review(empty);await review(inexact);
     const before=await modelInputs();
     assert.equal((await prepare(empty,true,'needs_input')).problem,'project_work_registered_validation_project_required');
     assert.equal((await prepare(inexact,true,'needs_input')).problem,'project_work_reviewed_test_source_changed');
     const initial=(await detail(id)).draft;
     if(resumedPreparation){
       const workStore=await ProjectWorkStore.open(config.root),routeScope={account,repository:scopedProject.repository,generation:1} as ProjectChatScope;
       const child=childProcess.spawn(process.execPath,['-e',''],{stdio:'ignore'}),endedPid=child.pid;
       await new Promise<void>((done,reject)=>{child.once('error',reject);child.once('close',()=>done());});
       assert.ok(endedPid);
       const directory=join(config.root,'works',id,'version-1','preparation');
       await mkdir(directory,{recursive:true,mode:0o700});
       try{
         const saved=workStore.save(routeScope,{...initial,goal:first.goal,version:1,stage:'preparing',problem:null,
           preparation:{directory,H,repositoryPath:f.objects,inputSha256:'',pid:process.pid,verification},
           events:[...initial.events,{at:new Date().toISOString(),kind:'preparation_started',detail:'Fixture stopped after the original preparation reservation'}]},initial.revision);
         await reopen();
         const active=await post(route(id)+'/prepare',{goal:first.goal,projectDevelopment:true});
         assert.equal(active.value.originalRetained,true);
         assert.equal((await detail(id)).draft.problem,'project_work_preparation_active_or_unknown');
         workStore.save(routeScope,{...saved,preparation:{...saved.preparation!,pid:endedPid}},saved.revision);
       }finally{workStore.close();}
       await reopen();
       assert.equal((await detail(id)).draft.problem,'project_work_preparation_interrupted');
     }
     let nextHead=H;
     if(!reusedGrantRestart){
       await git(f.objects,['-c','user.name=Fixture','-c','user.email=f@local','commit','--allow-empty','-m','Advance default after the first Issue was reviewed']);
       nextHead=await git(f.objects,['rev-parse','HEAD']);
       assert.notEqual(nextHead,H);
       assert.equal(await git(f.objects,['rev-parse',nextHead+'^']),H);
       repository.defaultBranchRef.target.oid=nextHead;
     }
     correctionIssueEdit='\n- Acceptance now requires a different output.';
     const bodyProblem=(await prepare(id,true,'needs_input')).problem;
     assert.ok(resumedPreparation?['project_work_source_changed_prepare_again','project_issue_review_approval_pending'].includes(bodyProblem):
       bodyProblem==='project_issue_review_approval_pending',bodyProblem);
     assert.equal((await detail(id)).draft.version,resumedPreparation?1:0);
     assert.deepEqual(await modelInputs(),before);
     correctionIssueEdit='';
     if(resumedPreparation){
       repository.defaultBranchRef.name='other-branch';
       assert.match((await prepare(id,true,'needs_input')).problem,/project_work_source_changed_prepare_again|project_issue_review_approval_pending/);
       repository.defaultBranchRef.name='main';
       repository.defaultBranchRef.target.oid=await git(f.objects,['rev-parse',H+'^']);
       assert.match((await prepare(id,true,'needs_input')).problem,/project_work_source_changed_prepare_again|project_issue_review_approval_pending/);
       repository.defaultBranchRef.target.oid=nextHead;
     }
     const prepared=await prepare(id,true),registered=prepared.preparation.registeredValidation;
     assert.equal(prepared.preparation.registeredDevelopment,undefined);
     assert.equal(registered.kind,'reviewed_issue_test');
     assert.equal(registered.path,registeredPath);
     assert.equal(registered.scriptSha256,hash(registeredScript));
     assert.equal(prepared.preparation.H,H);
     assert.equal(prepared.issue.bodySha256,approval.issueBodySha256);
     assert.equal(await exists(join(prepared.preparation.directory,'native')),false);
     assert.equal(await exists(join(config.root,'works',id,'version-'+prepared.version,'development','queue')),false);
     assert.deepEqual(await modelInputs(),before);
     assert.equal(ownerURLs.length,0);
     await reopen();
     assert.deepEqual((await detail(id)).draft.preparation.registeredValidation,registered);
     const files=await start(id,false);
     assert.deepEqual([files.status,files.value.error],[503,'project_work_registered_validation_project_required']);
     const waiting=await start(id,true);
     assert.equal(waiting.status,202,JSON.stringify(waiting.value));
     assert.equal(waiting.value.waitingForOwner,true);
     assert.equal(ownerURLs.length,1);
     assert.deepEqual(await modelInputs(),before);
     await approveOwner();
     const done=await implementation(id);
     assert.equal(done.entry.testPlanSha256,registered.testPlanSha256);
     assert.equal(done.state.plan.request.issueReviewSha256,registered.issueReviewSha256);
     const testedTree=await git(f.objects,['rev-parse',done.draft.delivery.H+'^{tree}']);
     assert.equal(done.state.result.testCandidateBinding.testedTree,testedTree);
     assert.equal((await modelInputs()).length,before.length+1);
     assert.equal(ownerURLs.length,1);
     if(largeDeliveryExplanation){
       const actual=done.draft.delivery.H,result=done.state.result,routePath=route(id),before=await modelInputs();
       const diff=await git(f.objects,['diff','--binary',H,actual,'--',...result.changed]);
       assert.equal(diff,result.diff);
       assert.ok(Buffer.byteLength(diff)>700000);
       const began=await post(routePath+'/explain',{H:actual});
       assert.equal(began.status,202,JSON.stringify(began.value));
       assert.equal(began.value.state,'registered');
       let explanation;
       for(let i=0;i<250;i++){
         explanation=(await detail(id)).explanation;
         if(explanation?.state!=='running')break;
         await new Promise(resolve=>setTimeout(resolve,25));
       }
       assert.equal(explanation?.state,'returned',JSON.stringify(explanation));
       const version=join(config.root,'works',id,'version-'+done.draft.version);
       const capture=(await readdir(version)).filter(name=>name.startsWith('explanation-'+actual));
       assert.equal(capture.length,1);
       const root=join(version,capture[0]!);
       const request=JSON.parse(await readFile(join(root,'request.json'),'utf8')),stdin=await wire(join(root,'native'));
       const input=JSON.parse(stdin.find(frame=>frame.method==='turn/start')!.params.input[0].text);
       assert.equal(request.material.technicalEvidence.diff,diff);
       assert.equal(input.technicalEvidence.diff,diff);
       assert.equal(input.candidate.H,actual);
       assert.equal(input.technicalEvidence.tested.passed,true);
       const after=await modelInputs();assert.equal(after.length,before.length+1);
       await reopen();
       assert.deepEqual((await detail(id)).explanation,explanation);
       assert.deepEqual((await post(routePath+'/explain',{H:actual})).value,explanation);
       assert.deepEqual(await modelInputs(),after);
       t.diagnostic(JSON.stringify({H0:H,actual,tree:testedTree,gitDiffBytes:Buffer.byteLength(diff),diffSha256:hash(diff),explanationInputs:1,coldInputs:0}));
       return;
     }
     if(reusedGrantRestart){
       const b=reusedWorkId=await create(202),bRoute=route(b),grantScope={account,repository:scopedProject.repository,generation:1} as ProjectChatScope;
       await review(b);
       const fixed=await prepare(b,true);
       const originalGrant=fixed.preparation.registeredDevelopment;
       assert.equal(originalGrant.work,id);
       assert.equal(originalGrant.approval.delegation,done.entry.authorization.implement);
       assert.equal((await start(b,true)).status,202);
       const until=async(check:()=>Promise<any>,accept:(value:any)=>boolean)=>{
         for(let i=0;i<1500;i++){const v=await check();if(accept(v))return v;await new Promise(resolve=>setTimeout(resolve,20));}
         return assert.fail(JSON.stringify(await check()));
       };
       const failed=await until(()=>detail(b),v=>v.execution?.requests[0]?.reason==='executor_wait_timeout'&&!v.execution.requests[0].controllerActive);
       const source=failed.draft.source,request=failed.draft.requestId,store=failed.draft.sourceStore;
       assert.equal(store,done.entry.store);
       const q=await QueueStore.open(store),workStore=await ProjectWorkStore.open(config.root);
       try{
         const old=q.issueImplementations().state(source,request),wirePath=join(old.plan.operationRoot,'implementer','stdin.ndjson');
         const original=await readFile(wirePath),lease=join(old.plan.workspace,'.git/tongxu-writer.json');
         assert.ok(implementationClaim(store,old.operation));assert.equal(await exists(lease),true);
         await endedTimeoutTest(old,t);
         const expired=fault!=='readonly-reused-grant-valid';
         if(expired){
           const Clock=Date,offset=Date.parse(originalGrant.expiresAt)-Clock.now()+1;
           assert.ok(offset>0);
           await writeFile(originals+'.clock',String(offset));
           globalThis.Date=new Proxy(Clock,{
             get(target,key,receiver){return key==='now'?()=>Clock.now()+offset:Reflect.get(target,key,receiver);},
             construct(target,args){return Reflect.construct(target,args.length?args:[Clock.now()+offset]);}
           });
           t.after(()=>{globalThis.Date=Clock;});
         }
         if(fault==='readonly-reused-grant-replaced'){
           const c=await create(201);await review(c);await prepare(c,true);
           assert.equal((await start(c,true)).value.waitingForOwner,true);
           await approveOwner();await implementation(c);
           assert.equal(workStore.development(grantScope)?.work,c);
           assert.notEqual(workStore.development(grantScope)?.approval?.delegation,originalGrant.approval.delegation);
         }
         await reopen();
         const noModel=await modelInputs(),settle=async()=>{
           await until(()=>get('/api/project-work'),v=>!v.value.works.find((row:any)=>row.id===b).active);
           return detail(b);
         };
         if(fault==='readonly-reused-grant-expired'){
           const sourceBytes=await readFile(originals);
           await writeFile(originals,'[]');
           try{
             assert.equal((await post(bRoute+'/restart-failure',{})).status,202);
             const refused=await settle();
             assert.match(refused.draft.problem,/owner_original_source_unavailable|project_work_registered_validation_project_required/);
             assert.equal(q.issueImplementations().state(source,request).result,null);
             assert.ok(implementationClaim(store,old.operation));
             assert.deepEqual(await modelInputs(),noModel);
           }finally{await writeFile(originals,sourceBytes);}
         }
         assert.equal((await post(bRoute+'/restart-failure',{})).status,202);
         const recovered=await settle(),terminal=q.issueImplementations().state(source,request);
         assert.equal(terminal.result?.failureKind,'ended_readonly_timeout',recovered.draft.problem);
         assert.equal(terminal.result.H1,null);
         assert.equal(await exists(lease),false);
         assert.equal(recovered.draft.version,expired?fixed.version:fixed.version+1);
         if(expired)assert.equal(recovered.draft.restart,null);
         else assert.ok(recovered.draft.currentCheck);
         assert.deepEqual(await readFile(wirePath),original);
         assert.deepEqual(await modelInputs(),noModel);
         t.diagnostic(JSON.stringify({work:b,source,request,operation:old.operation,originalGrant:originalGrant.work,expired,
           currentGrant:workStore.development(grantScope)?.work,close:terminal.result.failureKind,successorStarted:false}));
       }finally{q.close();workStore.close();}
       return;
     }
     t.diagnostic(JSON.stringify({issue:prepared.issue.number,H0:H,observedDefault:nextHead,H1:done.draft.delivery.H,testedTree,
       testPlanSha256:registered.testPlanSha256,ownerApprovals:ownerURLs.length,separatePreparationInputs:0,implementationInputs:1}));
     return;
   }
   const previous=first.requestId;
   await prepare(previous);await approveIssue(previous);
   assert.equal((await start(previous,true)).value.waitingForOwner,true);await approveOwner();
   const original=await implementation(previous),originalPlan=await readFile(original.entry.testPlan);
   if(registeredBuild){
     assert.deepEqual((await get('/api/project-work')).value.works.map((row:any)=>row.issue.number),[201]);
     const legacy=await create(202);
     await review(legacy);
     const oldPrepared=await prepare(legacy,true);
     const oldCurrent=await readFile(oldPrepared.currentCheck.path);
     assert.equal(oldPrepared.preparation.registeredValidation.kind,'reviewed_issue_test');
     assert.deepEqual(oldPrepared.preparation.verification,verification);
     const id=await create(203),approval=await review(id),before=await modelInputs();
     assert.equal((await prepare(id,true,'needs_input')).problem,'project_work_registered_test_plan_required');
     assert.deepEqual(await modelInputs(),before);

     const executorPath=process.env.TONGXU_TEST_REGISTERED_DOCKER_CONFIG;
     const projectVerification=executorPath?parseDockerConfig(JSON.parse(await readFile(executorPath,'utf8'))):verification;
     const deps=join(f.root,'registered-dependencies','node_modules'),path=join(f.root,'registered-project-tests.json');
     const testPlan=canonical({schemaVersion:2,executor:projectVerification,dependencyDirectory:deps,tools:[
       {id:'build',argv:[projectVerification.node,'/work/node_modules/typescript/bin/tsc','-p','tsconfig.json'],timeoutMs:30000,writableOutputs:['dist']},
       {id:'compiled-behavior',argv:[projectVerification.node,'--test','dist/test/draft-label.test.js'],timeoutMs:30000}
     ]});
     await writeFile(path,testPlan);
     await writeFile(configPath,canonical({...config,projectTests:[{repository:repository.full_name,path,sha256:hash(testPlan)}]}));
     const plan=JSON.parse(await readFile(planPath,'utf8'));
     plan.projectWork.sha256=hash(await readFile(configPath));await writeFile(planPath,canonical(plan));
     await reopen();
     assert.equal((await prepare(id,true,'needs_input')).problem,'project_work_registered_test_dependencies_unavailable');
     assert.deepEqual(await modelInputs(),before);
     assert.equal(await exists(join(f.objects,'dist')),false);

     // The compiler is executed by Docker. A host installation's native
     // TypeScript package may target a different OS or architecture.
     const configuredDependencies=process.env.TONGXU_TEST_REGISTERED_NODE_MODULES;
     assert.ok(configuredDependencies);
     await mkdir(dirname(deps),{recursive:true});
     await cp(configuredDependencies,deps,{recursive:true,verbatimSymlinks:true});
     const prepared=await prepare(id,true),registered=prepared.preparation.registeredValidation;
     const current=JSON.parse(await readFile(prepared.currentCheck.path,'utf8'));
     const environment=JSON.parse(await readFile(join(prepared.checking.directory,'environment','observation.json'),'utf8'));
     assert.equal(prepared.version,1);
     assert.equal(prepared.preparation.H,H);
     assert.deepEqual(prepared.preparation.verification,projectVerification);
     assert.deepEqual(environment.configuration,projectVerification);
     assert.equal(current.binding.configurationSha256,hash(canonical(projectVerification)));
     assert.equal(current.binding.configurationSha256,environment.binding.planHash);
     assert.equal(registered.kind,'project_registered_tests');
     assert.deepEqual(registered.generatedDirectories,['dist']);
     assert.match(registered.dependencyHash,/^[a-f0-9]{64}$/);
     assert.equal(registered.testPlanSha256,hash(testPlan));
     assert.equal(await exists(join(prepared.preparation.directory,'native')),false);
     assert.ok(!prepared.preparation.proposal.materialPaths.includes(typedCaller));
     assert.deepEqual(await modelInputs(),before);
     let done:Awaited<ReturnType<typeof implementation>>;
     await rename(path,path+'.unavailable');
     try{
       await reopen();
       assert.deepEqual((await detail(id)).draft.preparation.registeredValidation,registered);
       assert.deepEqual((await detail(id)).draft.currentCheck,prepared.currentCheck);
       assert.equal((await start(id,true)).status,202);
       done=await implementation(id);
     }finally{await rename(path+'.unavailable',path);}
     const request=done.state.plan.request,finalH=done.draft.delivery.H;
     assert.equal(request.issue.body,ordinaryBody);
     assert.equal(request.issue.bodySha256,approval.issueBodySha256);
     assert.equal(request.issueReviewSha256,registered.issueReviewSha256);
     assert.deepEqual(request.workflowPrompt,(await readCodingWorkflowRevision(firstCodingWorkflowRevision)).prompt('engineering_owner'));
     assert.deepEqual(done.entry.authorization,original.entry.authorization);
     assert.equal(ownerURLs.length,1);
     assert.equal((await modelInputs()).length,before.length+1);
     assert.equal(await readFile(done.entry.testPlan,'utf8'),testPlan);
     assert.equal(await exists(join(f.objects,'dist')),false);
     const root=done.state.plan.operationRoot,pairs=JSON.parse(await readFile(join(root,'implementer','reconciled-tools.json'),'utf8'));
     const calls=pairs.map((row:any)=>row.request.params);
     const reads=calls.filter((call:any)=>call.tool==='tongxu_read_file').map((call:any)=>call.arguments.path);
     assert.ok(reads.includes(typedCaller)&&reads.includes(typedModule));
     const tests=calls.filter((call:any)=>call.tool==='tongxu_run_tests');
     assert.equal(tests.length,2);
     const runs=await Promise.all(tests.map(async(call:any)=>{
       const directory=join(root,'tests','tool-'+call.callId);
       const result=JSON.parse(await readFile(join(directory,'result.json'),'utf8'));
       for(const [index,tool] of result.tools.entries()){
         const bytes=await readFile(join(directory,'tool-'+index,'execution.json'));
         assert.equal(hash(bytes),tool.dockerRecordSha256);
         assert.equal(JSON.parse(bytes.toString()).connection.imageId,environment.imageId);
       }
       return result;
     }));
     assert.deepEqual(runs.map(result=>result.tools.map((tool:any)=>[tool.id,tool.exitCode])),[
       [['build',0],['compiled-behavior',1]],[['build',0],['compiled-behavior',0]]
     ]);
     assert.ok(runs.every(result=>result.executionHealthy&&result.testPlanSha256===registered.testPlanSha256));
     assert.match(runs[0].tools[1].stdout,/Untitled/);
     assert.match(runs[1].tools[1].stdout,/compiled public draft label/);
     assert.equal(done.state.result.testCandidateBinding.testedTree,runs[1].T);
     assert.equal(await git(f.objects,['rev-parse',finalH+'^{tree}']),runs[1].T);
     assert.deepEqual(await readFile(oldPrepared.currentCheck.path),oldCurrent);
     assert.equal((await start(legacy,true)).status,202);
     const old=await implementation(legacy);
     assert.deepEqual(JSON.parse(await readFile(old.entry.testPlan,'utf8')).executor,verification);
     assert.deepEqual(old.entry.authorization,done.entry.authorization);
     assert.equal(ownerURLs.length,1);
     assert.equal((await modelInputs()).length,before.length+2);
     t.diagnostic(JSON.stringify({newIssue:203,H0:H,H1:finalH,tree:runs[1].T,issue:approval.issueBodySha256,review:registered.issueReviewSha256,
       testPlanSha256:registered.testPlanSha256,dependencyHash:registered.dependencyHash,testedTrees:runs.map(result=>result.T),
       registeredImage:environment.imageId,defaultImage:verification.image,legacyIssue:202,legacyPlan:old.entry.testPlanSha256,
       checks:runs.map(result=>result.tools.map((tool:any)=>({id:tool.id,exit:tool.exitCode,original:tool.dockerRecordSha256}))),
       reads,separatePreparationInputs:0,implementationInputs:1,ownerApprovals:ownerURLs.length}));
     return;
   }
   if(registeredFirst){
     assert.deepEqual((await get('/api/project-work')).value.works.map((work:any)=>work.issue.number),[201]);
     const id=await create(202),approval=await review(id),before=await modelInputs();
     const prepared=await prepare(id,true);
     const binding=prepared.preparation.registeredValidation;
     assert.equal(binding.kind,'reviewed_issue_test');
     assert.equal(binding.path,registeredPath);assert.equal(binding.scriptSha256,hash(registeredScript));
     assert.equal(prepared.version,1);assert.equal(prepared.preparation.H,H);
     assert.equal(prepared.preparation.workflowPrompt.revision,firstCodingWorkflowRevision);
     assert.equal(prepared.issue.bodySha256,approval.issueBodySha256);
     assert.equal(await exists(join(prepared.preparation.directory,'native')),false);
     assert.deepEqual(await modelInputs(),before);
     await reopen();
     assert.deepEqual((await detail(id)).draft.preparation.registeredValidation,binding);
     assert.equal((await start(id,true)).status,202);
     const done=await implementation(id),prompt=(await readCodingWorkflowRevision(firstCodingWorkflowRevision)).prompt('engineering_owner');
     assert.equal(done.state.plan.request.issue.bodySha256,approval.issueBodySha256);
     assert.equal(done.state.plan.request.issueReviewSha256,binding.issueReviewSha256);
     assert.equal(done.entry.testPlanSha256,binding.testPlanSha256);
     assert.equal(done.state.result.testCandidateBinding.testedTree,await git(done.state.plan.workspace,['rev-parse',done.draft.delivery.H+'^{tree}']));
     assert.deepEqual(done.state.plan.request.workflowPrompt,prompt);
     assert.equal(done.input.find((frame:any)=>frame.method==='thread/start').params.baseInstructions,prompt.system);
     assert.match(await git(f.objects,['show',done.draft.delivery.H+':src/index.mjs']),/export \{value\} from '\.\/standalone\.mjs'/);
     assert.ok(done.entry.protectedPaths.includes(registeredPath));
     assert.equal((await modelInputs()).length,before.length+1);
     assert.equal(ownerURLs.length,1);
     const wrong=await create(204);await review(wrong);
     const observed=await modelInputs();
     assert.equal((await prepare(wrong,true,'needs_input')).problem,'project_work_reviewed_test_source_changed');
     assert.deepEqual(await modelInputs(),observed);
     t.diagnostic(JSON.stringify({newIssue:202,H0:H,H1:done.draft.delivery.H,tree:done.state.result.testCandidateBinding.testedTree,
       issue:approval.issueBodySha256,review:binding.issueReviewSha256,test:binding.testPlanSha256,workflow:firstCodingWorkflowRevision,
       separatePreparationInputs:0,implementationInputs:1,ownerApprovals:ownerURLs.length}));
     assert.ok((await get('/api/project-work')).value.works.every((work:any)=>work.issue.number!==203));
     const plain=await create(203),plainApproval=await review(plain),beforePlain=await modelInputs();
     assert.equal((await detail(plain)).draft.issue.body,ordinaryBody);
     const plainPrepared=await prepare(plain,true),registered=plainPrepared.preparation.registeredValidation;
     assert.equal(registered.kind,'project_node_tests');
     assert.equal(plainPrepared.preparation.H,H);
     assert.ok(plainPrepared.preparation.proposal.acceptance.join('\n').includes('expect Draft'));
     assert.deepEqual(await modelInputs(),beforePlain);
     assert.equal(await exists(join(plainPrepared.preparation.directory,'native')),false);
     await reopen();
     assert.deepEqual((await detail(plain)).draft.preparation.registeredValidation,registered);
     assert.equal((await start(plain,true)).status,202);
     const implemented=await implementation(plain),request=implemented.state.plan.request;
     assert.equal(request.issue.body,ordinaryBody);
     assert.equal(request.issue.bodySha256,plainApproval.issueBodySha256);
     assert.equal(request.issueReviewSha256,registered.issueReviewSha256);
     assert.deepEqual(request.workflowPrompt,prompt);
     assert.equal(implemented.entry.testPlanSha256,registered.testPlanSha256);
     assert.deepEqual(implemented.entry.authorization,original.entry.authorization);
     assert.notEqual(implemented.state.plan.workspace,done.state.plan.workspace);
     assert.equal((await modelInputs()).length,beforePlain.length+1);
     assert.equal(ownerURLs.length,1);
     const finalH=implemented.draft.delivery.H,root=implemented.state.plan.operationRoot;
     assert.match(await git(f.objects,['show',finalH+':src/index.mjs']),/export \{draftLabel\} from '\.\/draft-label\.mjs'/);
     assert.match(await git(f.objects,['show',finalH+':'+ordinaryTest]),/assert\.equal\(draftLabel/);
     const pair=JSON.parse(await readFile(join(root,'implementer','reconciled-tools.json'),'utf8'));
     const calls=pair.filter((row:any)=>row.request.params.tool==='tongxu_run_tests').map((row:any)=>row.request.params.callId);
     assert.equal(calls.length,2);
     const results=await Promise.all(calls.map(async(call:string)=>JSON.parse(await readFile(join(root,'tests','tool-'+call,'result.json'),'utf8'))));
     assert.deepEqual(results.map(result=>result.passed),[false,true]);
     assert.ok(results.every(result=>result.executionHealthy&&result.testPlanSha256===registered.testPlanSha256));
     assert.match(results[1].tools[0].stdout,/the public draft label preserves text and supplies Draft for blanks/);
     assert.equal(implemented.state.result.testCandidateBinding.testedTree,results[1].T);
     assert.equal(await git(f.objects,['rev-parse',finalH+'^{tree}']),results[1].T);
     t.diagnostic(JSON.stringify({newIssue:203,H0:H,H1:finalH,tree:results[1].T,issue:plainApproval.issueBodySha256,review:registered.issueReviewSha256,
       test:registered.testPlanSha256,checks:[{tree:results[0].T,exit:results[0].tools[0].exitCode},{tree:results[1].T,exit:results[1].tools[0].exitCode}],
       separatePreparationInputs:0,implementationInputs:1,ownerApprovals:ownerURLs.length}));
     return;
   }
   const next=await create(first.issueNumber);await review(next);
   await writeFile(f.trace+'.interrupt-preparation','1');
   const interrupted=await prepare(next,false,'needs_input'),native=join(interrupted.preparation.directory,'native');
   assert.equal(interrupted.problem,'executor_closed_before_result');
   const failure=await wire(native);
   assert.equal(failure.filter(frame=>frame.method==='turn/start').length,1);
   assert.equal(JSON.parse(await readFile(join(native,'exit.json'),'utf8')).code,47);
   assert.equal(await exists(join(native,'completed.json')),false);
   await reopen();
   assert.equal((await detail(next)).canPrepareRegisteredValidation,true);
   const before=await modelInputs(),prepared=await prepare(next,true);
   assert.deepEqual(await modelInputs(),before);
   assert.equal(prepared.version,interrupted.version+1);
   assert.equal(prepared.preparation.H,H);
   assert.equal(prepared.preparation.registeredValidation.testPlanSha256,original.entry.testPlanSha256);
   assert.equal(await exists(join(prepared.preparation.directory,'native')),false);
   await reopen();
   assert.equal((await detail(next)).draft.currentCheck.sha256,prepared.currentCheck.sha256);
   const accepted=await start(next,true);
   assert.equal(accepted.status,202,JSON.stringify(accepted.value));assert.equal(accepted.value.waitingForOwner,undefined);
   const direct=await implementation(next);
   assert.equal(ownerURLs.length,1);
   assert.equal((await modelInputs()).length,before.length+1);
   assert.deepEqual(await wire(native),failure);
   assert.deepEqual(await readFile(original.entry.testPlan),originalPlan);
   assert.deepEqual(await readFile(direct.entry.testPlan),originalPlan);
   assert.deepEqual(direct.entry.authorization,original.entry.authorization);
   assert.notEqual(direct.state.plan.workspace,original.state.plan.workspace);
   assert.equal(direct.state.result.testCandidateBinding.testedTree,await git(direct.state.plan.workspace,['rev-parse',direct.draft.delivery.H+'^{tree}']));
   assert.match(await git(f.objects,['ls-tree',direct.draft.delivery.H,'src/standalone.mjs']),/^100644 blob/);
   assert.deepEqual(direct.entry.materialPaths,['README.md']);
   assert.match(await git(f.objects,['show',direct.draft.delivery.H+':src/index.mjs']),/export \{value\} from '\.\/standalone\.mjs'/);

   const unreviewed=await create(203),missingBaseline=await modelInputs();
   const refused=await prepare(unreviewed,true,'needs_input');
   assert.equal(refused.problem,'project_issue_review_approval_pending');
   assert.equal(refused.version,0);
   assert.deepEqual(await modelInputs(),missingBaseline);
   const stopped=await create(first.issueNumber);await review(stopped);await prepare(stopped,true);
   assert.equal((await post(route(stopped)+'/stop',{})).value.stopRequested,true);
   assert.equal((await start(stopped,true)).value.error,'project_work_stopped');
   assert.equal((await post(route(stopped)+'/prepare',{goal:first.goal,projectDevelopment:true})).value.error,'project_work_stopped');
   const revoked=await create(first.issueNumber);await review(revoked);await prepare(revoked,true);
   const beforeRevoke=await modelInputs();
   assert.equal(changeCombinationAuthority({workRoot:config.root,store:original.entry.store,id:revoked,...scopedProject,
     kind:'revoke',authorization:original.entry.authorization.implement}),'committed');
   assert.equal((await start(revoked,true)).value.error,'owner_decision_revoked');
   assert.equal((await detail(revoked)).draft.catalog,null);
   assert.deepEqual(await modelInputs(),beforeRevoke);
   assert.equal(ownerURLs.length,1);
   t.diagnostic(JSON.stringify({H0:H,H1:direct.draft.delivery.H,tree:direct.state.result.testCandidateBinding.testedTree,
     testPlanSha256:direct.entry.testPlanSha256,preparationExit:47,newPreparationInputs:0,implementationInputs:1,
     distinctWorkspaces:true,ownerApprovals:ownerURLs.length,negative:['missing_issue_review','stop','revocation']}));
   return;
 }
 if(issueRecovery){
   const id=first.requestId,route='/api/project-work/'+id;
   assert.equal((await post(route+'/prepare',{goal:first.goal})).status,202);
   await wait(id,'prepared');
   const draft=(await get(route)).value.draft,payload={issueBodySha256:draft.issue.bodySha256};
   const untilReview=async(wanted?:string)=>{
     for(let i=0;i<350;i++){
       const state=(await get(route)).value.issueReview;
       if(state&&(wanted?state.state===wanted:state.state!=='running'))return state;
       await new Promise(resolve=>setTimeout(resolve,25));
     }
     assert.fail('fixture_issue_review_timeout');
   };
   const firstPaths:string[]=[];
   const inject=async function(this:ExtraCliSession){
     firstPaths.push(this.directory);throw new Error('fixture_peer_failed_before_first_input');
   };
   const pause=fault==='review-recovery-sent'?t.mock.method(ExtraCliSession.prototype,'prompt',inject):t.mock.method(ExtraCliSession.prototype,'select',inject);
   try{assert.equal((await post(route+'/review-issue',payload)).status,202);await untilReview();}
   finally{pause.mock.restore();}
   assert.equal(firstPaths.length,1);
   const original=dirname(firstPaths[0]!),wires=async(dir:string)=>readFile(join(original,dir,'stdin.ndjson'),'utf8');
   const originals=await Promise.all(['correctness','minimality'].map(wires));
   assert.doesNotMatch(originals[1]!,/"method":"session\/prompt"/);
   assert.equal(originals[0]!.includes('"method":"turn/start"'),fault==='review-recovery-sent');
   await app.close();app=await startWorkbench(planPath,undefined,dependencies);url=new URL(app.url);
   headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};await get('/api/github/projects');
   if(fault==='review-recovery-sent'){
     assert.equal((await get(route)).value.issueReview.state,'pending_or_unknown');
     assert.equal((await post(route+'/review-issue',payload)).value.state,'pending_or_unknown');
     assert.deepEqual(await Promise.all(['correctness','minimality'].map(wires)),originals);
     assert.equal(await exists(join(original,'attempts')),false);
     return;
   }
   assert.equal((await get(route)).value.issueReview.state,'ready_to_retry');
   const peerLog=join(original,'minimality','stdout.ndjson'),undamaged=await readFile(peerLog);
   await writeFile(peerLog,Buffer.concat([undamaged,Buffer.from('{"bad":"changed capture"}\n')]));
   try{
     assert.equal((await get(route)).value.issueReview.state,'pending_or_unknown');
     assert.equal((await post(route+'/review-issue',payload)).value.state,'pending_or_unknown');
     assert.equal(await exists(join(original,'attempts')),false);
   }finally{await writeFile(peerLog,undamaged);}
   const other=await startWorkbench(planPath,undefined,dependencies);
   try{
     const endpoint=new URL(other.url),credentials={...headers,Authorization:'Bearer '+endpoint.hash.slice(1)};
     await fetch(endpoint.origin+'/api/github/projects',{headers:credentials});
     const competing=await Promise.all([post(route+'/review-issue',payload),fetch(endpoint.origin+route+'/review-issue',{
       method:'POST',headers:{...credentials,Origin:endpoint.origin,'Content-Type':'application/json'},body:canonical(payload)
     })]);
     assert.ok(competing.every(response=>response.status===202));
     await untilReview('returned');
   }finally{await other.close();}
   const done=await untilReview();assert.equal(done.state,'returned');assert.equal(done.approved,true);
   assert.deepEqual(await Promise.all(['correctness','minimality'].map(wires)),originals);
   assert.deepEqual(await readdir(join(original,'attempts')),['attempt-2']);
   assert.equal((await post(route+'/review-issue',payload)).value.correctness.sessionId,done.correctness.sessionId);
   return;
 }
 if(sharedCase||supplementRevision){
   const reopen=async(override?:Parameters<typeof startWorkbench>[2])=>{
     await app.close();app=await startWorkbench(planPath,undefined,{...dependencies,...override});url=new URL(app.url);
     headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};await get('/api/github/projects');
   };
   const originalWork=async(issueNumber:number)=>{
     const work=issueNumber===201?first:{...first,issueNumber,requestId:randomUUID(),conversationId:randomUUID()};
     if(issueNumber!==201)assert.equal((await post('/api/project-work/create',work)).status,200);
     const route='/api/project-work/'+work.requestId;
     assert.equal((await post(route+'/prepare',{goal:work.goal})).status,202);await wait(work.requestId,'prepared');await approveIssue(work.requestId);
     if(sharedExpired&&issueNumber===202){
       assert.equal((await post(route+'/recheck',{})).status,202);
       await wait(work.requestId,'prepared');
       assert.ok((await get(route)).value.draft.currentCheck);
     }
     const draft=(await get(route)).value.draft;
     const started=await post(route+'/start',{version:draft.version,proposalSha256:draft.preparation.proposalDigest,projectDevelopment:true});
     assert.equal(started.status,202,JSON.stringify(started));
     if(started.value.waitingForOwner){
       const owner=new URL(ownerURLs.at(-1)!);
       assert.equal((await fetch(url.origin+'/api/project-owner/approve',{method:'POST',
         headers:{Authorization:'Owner '+owner.hash.slice(1),Origin:url.origin,'Content-Type':'application/json'},body:'{}'})).status,202);
     }
     await wait(work.requestId,'delivered');
     const done=(await get(route)).value;
     const {title:_,...target}=(await get('/api/project-secretary')).value.supplementTargets.find((item:any)=>item.source===done.draft.source);
     return {work,route,target,done};
   };
   const a=await originalWork(201),conversationId=a.work.conversationId,id=randomUUID(),conversation='/api/project-secretary/conversations/'+conversationId;
   let last:any;
   const until=async(test:(result:any)=>boolean)=>{
     // Installation reads both complete work histories and their Docker originals.
     // Poll at the page's rate so the test runner does not compete with finalization.
     const deadline=Date.now()+(sharedCase?180000:45000);
     while(Date.now()<deadline){
       const got=await get(conversation);assert.equal(got.status,200,JSON.stringify(got));
       last=got.value;if(test(last))return last;
       await new Promise(resolve=>setTimeout(resolve,sharedInstallation?1500:70));
     }
     assert.fail(JSON.stringify({message:'fixture_supplement_timeout',supplements:last?.supplements?.map((row:any)=>[row.id,row.original]),group:last?.sharedSupplements}));
   };
   const ask=(name:string,body:unknown)=>post('/api/project-secretary/'+name,body);
   const switchDefault=async(next:typeof docker)=>{
     await writeFile(configPath,canonical({...config,verification:next}));
     const plan=JSON.parse(await readFile(planPath,'utf8'));
     plan.projectWork.sha256=hash(await readFile(configPath));
     await writeFile(planPath,canonical(plan));
     await reopen();
   };
   const validationImage=async(work:typeof a,receipt:string)=>{
     const q=await QueueStore.open(JSON.parse(await readFile(work.done.draft.catalog.path,'utf8')).entries[0].store);
     try{
       const state=q.issueImplementations().state(work.target.source,'supplement-'+receipt);
       const directory=join(state.plan.operationRoot,'tests','tool-'+state.result.projectValidationCallId);
       const probe=JSON.parse(await readFile(join(directory,'runtime/probe/execution.json'),'utf8'));
       const test=JSON.parse(await readFile(join(directory,'tool-0/execution.json'),'utf8'));
       assert.equal(test.before.Image,probe.connection.imageId);
       assert.equal(probe.connection.config.image,verification.image);
       return probe.connection.imageId as string;
     }finally{q.close();}
   };
   if(sharedEnvironmentMismatch){assert.notEqual(verification.image,docker.image);await switchDefault(docker);}
   if(legacySupplementEnvironment){
     const originalPlanning=IssueImplementationControls.prototype.supplementPlanningInput;
     await switchDefault(docker);
     const oldPlanner=t.mock.method(IssueImplementationControls.prototype,'supplementPlanningInput',async function(this:IssueImplementationControls,...args:Parameters<typeof originalPlanning>){
       const {verification:_,...legacy}=await originalPlanning.apply(this,args);return legacy;
     });
     const path=join(config.root,'supplement-planning','supplement-'+id);
     try{
       assert.equal((await ask('supplement',{conversationId,requestId:id,target:a.target,text:revisionText})).status,202);
       assert.equal((await ask('review-supplement',{requestId:id})).status,202);
       await until(value=>value.supplements[0]?.original.planning?.environmentChanged);
     }finally{oldPlanner.mock.restore();}
     const original=await readFile(join(path,'request.json'));
     assert.equal(JSON.parse(original.toString()).verification,undefined);
     const oldReview=await readFile(join(path,'review','request.json'));
     await reopen();
     const old=(await get(conversation)).value.supplements[0];
     assert.deepEqual([old.id,old.compiledRequest,old.original.ready,old.original.planning.approved,old.original.canRequestReview],
       [id,null,false,false,true]);
     assert.equal(old.original.planning.openai.verdict,'PASS');
     assert.equal(old.original.planning.moonshot.verdict,'PASS');
     const revise=old.original.planning.reviewSha256;
     const before=await readFile(f.trace);
     assert.equal((await ask('review-supplement',{requestId:id})).value.state,'returned');
     assert.equal((await ask('review-supplement',{requestId:id,revise:'0'.repeat(64)})).value.state,'returned');
     assert.equal((await ask('continue-supplements',{target:a.target})).status,202);
     assert.equal(await exists(join(path,'requirement-2')),false);
     assert.deepEqual(await readFile(f.trace),before);
     assert.equal((await ask('review-supplement',{requestId:id,revise})).status,202);
     const ready=(await until(value=>value.supplements[0]?.original.ready&&value.supplements[0]?.original.planning?.version===2)).supplements[0];
     assert.deepEqual([ready.id,ready.original.planning.version,ready.original.planning.history[0].reviewSha256],[id,2,revise]);
     const newEnvironment=JSON.parse(await readFile(join(path,'requirement-2','preparation','environment','observation.json'),'utf8'));
     assert.equal(newEnvironment.configuration.image,verification.image);
     assert.deepEqual(await readFile(join(path,'request.json')),original);
     assert.deepEqual(await readFile(join(path,'review','request.json')),oldReview);
     await reopen();
     assert.equal((await ask('continue-supplements',{target:a.target})).status,202);
     assert.ok((await until(value=>value.supplements[0]?.original.successful)).supplements[0].original.coveringCandidate);
     assert.equal(await validationImage(a,id),newEnvironment.imageId);
     return;
   }
   if(supplementRevision){
     if(supplementEnvironment){
       assert.notEqual(verification.image,docker.image);
       assert.equal(a.done.execution.reports[0].tests.passed,true);
       await switchDefault({...docker,node:'/opt/missing-in-default-image/node'});
     }
     assert.equal((await ask('supplement',{conversationId,requestId:id,target:a.target,text:revisionText})).status,202);
     const originalPaths:string[]=[];
     let release!:()=>void;const waiting=new Promise<void>(resolve=>{release=resolve;});
     const select=t.mock.method(ExtraCliSession.prototype,'select',async function(this:ExtraCliSession){
       originalPaths.push(this.directory);await waiting;throw new Error('fixture_peer_failed_before_first_input');
     });
     const existingPlanner=IssueImplementationControls.prototype.supplementPlanningInput;
     const oldPlanner=!supplementEnvironment?t.mock.method(IssueImplementationControls.prototype,'supplementPlanningInput',
       async function(this:IssueImplementationControls,...args:Parameters<typeof existingPlanner>){
         const {registeredInitialHead:_,...original}=await existingPlanner.apply(this,args);
         return original;
       }):undefined;
     try{
       assert.equal((await ask('review-supplement',{requestId:id})).status,202);
       if(supplementEnvironment){
         const deadline=Date.now()+12000;
         while(!originalPaths.length&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,50));
         assert.ok(originalPaths.length,'the registered Docker environment must reach the review despite the unusable current default');
       }
       const planning=(await until(v=>v.supplements[0]?.original.planning?.state==='running')).supplements[0].original.planning;
       assert.equal(planning.workId,a.done.draft.id);
       assert.equal((await get('/api/project-work/'+planning.workId)).value.ownsIssueReview,true);
       release();
       await until(v=>v.supplements[0]?.original.planning?.state==='ready_to_retry');
     }finally{release();select.mock.restore();oldPlanner?.mock.restore();}
     await reopen();
     assert.equal((await ask('review-supplement',{requestId:id})).status,202);
     const rejected=(await until(v=>v.supplements[0]?.original.planning?.state==='returned')).supplements[0];
     assert.equal(rejected.id,id);assert.equal(rejected.original.planning.canRevise,true);
     const reviewRoot=dirname(originalPaths[0]!),original=await readFile(join(reviewRoot,'request.json')),
       revision=revisionText,revise=rejected.original.planning.reviewSha256;
     if(!supplementEnvironment)assert.doesNotMatch(JSON.parse(original.toString()).material.issue.body,/Registered starting commit for this work/);
     if(supplementEnvironment){
       const started=JSON.parse(await readFile(join(dirname(reviewRoot),'preparation','environment','observation.json'),'utf8'));
       assert.deepEqual(started.configuration,verification);
       assert.match(started.imageId,/^sha256:[a-f0-9]{64}$/);
       const reviewed=JSON.parse(JSON.parse(original.toString()).material.issue.body.trim().split('\n').at(-1)!);
       assert.equal(reviewed.validationEnvironment.imageId,started.imageId);
       assert.equal(reviewed.validationEnvironment.nodePath,verification.node);
       assert.equal(reviewed.validationEnvironment.configurationSha256,hash(canonical(verification)));
       assert.equal(rejected.original.planning.openai.reviewedInputSha256,rejected.original.planning.moonshot.reviewedInputSha256);
     }
     assert.equal((await ask('review-supplement',{requestId:id,revise:'0'.repeat(64)})).value.state,'returned');
     assert.equal((await ask('review-supplement',{requestId:id,revise})).status,202);
     const returned=(await until(v=>v.supplements[0]?.original.planning?.approved)).supplements[0];
     assert.deepEqual([returned.id,returned.text,returned.original.planning.version],[id,revision,2]);
     assert.equal(returned.original.planning.history[0].reviewSha256,revise);
     assert.notEqual(returned.original.planning.openai.reviewedInputSha256,rejected.original.planning.openai.reviewedInputSha256);
     assert.equal(returned.original.planning.openai.reviewedInputSha256,returned.original.planning.moonshot.reviewedInputSha256);
     assert.deepEqual(await readFile(join(reviewRoot,'request.json')),original);
     await reopen();
     assert.equal((await get(conversation)).value.supplements[0].original.planning.reviewSha256,returned.original.planning.reviewSha256);
     let originalImage:string|undefined;
     if(supplementEnvironment){
       originalImage=imageId(tag!);assert.notEqual(originalImage,imageId(docker.image));
       dockerCommand('image','tag',docker.image,tag!);
       assert.notEqual(imageId(tag!),originalImage);
     }
     assert.equal((await ask('continue-supplements',{target:a.target})).status,202);
     const implemented=(await until(v=>v.supplements[0]?.original.successful)).supplements[0].original;
     const revisedRequest=JSON.parse(await readFile(join(dirname(reviewRoot),'requirement-2','review','request.json'),'utf8'));
     const initialHead=a.done.execution.reports[0].H0;
     assert.match(initialHead,/^[a-f0-9]{40}$/);
     const baselineMarker='## Registered starting commit for this work\n\n';
     assert.ok(revisedRequest.material.issue.body.includes(baselineMarker));
     const recordedBaseline=JSON.parse(revisedRequest.material.issue.body.split(baselineMarker)[1].split('\n\n')[0]);
     assert.deepEqual(recordedBaseline,{work:a.target,initialHead,reviewedHead:a.done.draft.delivery.H});
     assert.equal(implemented.requirementSha256,revisedRequest.material.issue.bodySha256);
     if(originalImage){
       assert.equal(await validationImage(a,id),originalImage);
       t.diagnostic(JSON.stringify({originalImage,retargeted:imageId(tag!),requestId:id,validationImage:originalImage}));
     }
     return;
   }
   const b=await originalWork(202),text=sharedText;
   const body={conversationId,requestId:id,targets:[a.target,b.target],text};
   if(fault==='shared-interface-pass'){
     assert.equal((await ask('ask',{conversationId,requestId:id,parent:null,question:text})).status,202);
     await until(value=>value.messages[0]&&!['registered','running','queued'].includes(value.messages[0].status));
     await reopen();
     const saved=(await get(conversation)).value.messages[0];
     assert.deepEqual([saved.id,saved.question,saved.canAssociateSupplement],[id,text,true]);
     assert.equal((await ask('associate-supplement',{requestId:id,targets:body.targets})).status,202);
   }else assert.equal((await ask('supplement',body)).status,202);
   const beforeTrace=await readFile(f.trace);
   const group=async()=>(await get(conversation)).value.sharedSupplements?.[0];
   let receipt=await group();assert.equal(receipt?.state,'awaiting_shared_review');
   const anchor=receipt.members.find((member:any)=>member.target.source===a.target.source).id;
   assert.equal((await ask('review-supplement',{requestId:anchor})).value.error,'project_shared_supplement_review_required');
   assert.deepEqual(await readFile(f.trace),beforeTrace);
   assert.equal((await ask('verify-shared-supplement',{requestId:id})).status,503);
   if(sharedEnvironmentMismatch){
     assert.equal(a.done.execution.reports[0].tests.passed,true);
     assert.equal(b.done.execution.reports[0].tests.passed,true);
     assert.deepEqual(await ask('review-shared-supplement',{requestId:id,member:anchor}),
       {status:503,value:{error:'project_shared_supplement_test_environment_changed'}});
     assert.equal((await group()).state,'awaiting_shared_review');
     assert.deepEqual(await readFile(f.trace),beforeTrace);
     return;
   }
   let legacyOriginals:{files:Map<string,Buffer>;group:any;members:any[]}|undefined;
   if(sharedLegacy){
     const base=join(config.root,'supplement-planning');
     let historicalVerification:SupplementVerification|undefined;
     const historical=t.mock.method(ProjectWork.prototype,'reviewSupplement',async function(this:ProjectWork,...args:Parameters<ProjectWork['reviewSupplement']>){
       const [_scope,current,check,verify]=args,peer=currentAIChoice('verifier_impact');
       assert.ok(peer);assert.ok(current.verification?.imageId);
       const dir=join(base,current.input.requestId),shared=current.context?.kind==='shared';
       const {verification:registered,registeredInitialHead:_,...unbound}=current;
       if(shared)historicalVerification=registered;
       const source=shared&&fault==='shared-legacy-no-config'?unbound:{...unbound,verification:registered};
       await mkdir(dir,{recursive:true,mode:0o700});
       await writeFile(join(dir,'request.json'),canonical(source),{mode:0o600,flag:'wx'});
       const assertCurrent=async()=>{check();await verify?.();check();};
       const prepared=await prepareWorkProposal({source:source.source,issue:source.issue,goal:source.input.text,
         directory:join(dir,'preparation'),config:f.config,verification:registered.executor,expectedImage:registered.imageId,
         check:assertCurrent,stopped:()=>false,onSession:()=>{},workflowPrompt:source.workflowPrompt,previousValidations:source.previousValidations});
       assert.equal(prepared.ready,true);
       const {goal,acceptance,validation}=prepared.proposal;
       // This is the pre-image-binding input format. Execute both original
       // turns and their exchange on the protocol programs with these bytes.
       const body=source.issue.body+'\n\n## 追加要求和验收版本\n\n'+canonical({input:source.input,
         ...(source.previousValidations?{previousValidations:source.previousValidations}:{}),requirement:goal,acceptance,validation});
       await runProjectIssueReview(join(dir,'review'),{work:source.input.target.source,repository:source.input.repository,
         head:source.input.H1,goal:source.input.text,issue:{number:source.issue.number,url:source.issue.url,body,bodySha256:hash(body)}},
         peer,f.config,assertCurrent,check,()=>{},()=>{});
       return {state:'returned',requestId:source.input.requestId};
     });
     const actualRead=ProjectWork.prototype.sharedSupplementPlanning;
     try{
       assert.equal((await ask('review-shared-supplement',{requestId:id,member:anchor})).status,202);
       const projection=await group();
       assert.equal(projection.planning.environmentRecheck,true);
       assert.equal(projection.decision,undefined);
       const replacement=t.mock.method(ProjectWork.prototype,'sharedSupplementPlanning',async function(this:ProjectWork,...args:Parameters<typeof actualRead>){
         const saved=await actualRead.apply(this,args);
         if(!saved?.historicalDecision||!saved.source)return saved;
         // Seed member reviews using the original decision, before requiring
         // the newer common image binding in this fixture.
         return {...saved,decision:saved.historicalDecision,verification:historicalVerification};
       });
       try{
         for(const member of projection.members)assert.equal((await ask('review-supplement',{requestId:member.id})).status,202);
         if(legacyBound){
           const pending=projection.members.find((member:any)=>member.target.source===b.target.source),begin=IssueImplementationControls.prototype.begin;
           const defer=t.mock.method(IssueImplementationControls.prototype,'begin',function(this:IssueImplementationControls,...args:Parameters<typeof begin>){
             if(args[0]===pending.target.source&&args[1]==='supplement-'+pending.id)return Promise.resolve({id:args[1],controllerActive:false,registrationIsNotExecution:true});
             return begin.apply(this,args);
           });
           try{
             assert.equal((await ask('continue-supplements',{target:a.target})).status,202);
             assert.equal((await ask('continue-supplements',{target:b.target})).status,202);
             await until(v=>v.supplements.some((row:any)=>row.target.source===a.target.source&&row.original.successful)&&
               v.supplements.some((row:any)=>row.id===pending.id&&row.original.status==='prepared'));
           }finally{defer.mock.restore();}
         }
       }finally{replacement.mock.restore();}
     }finally{historical.mock.restore();}
     await reopen();
     const view=(await get(conversation)).value,original=view.sharedSupplements[0],members=view.supplements;
     assert.equal(original.planning.recordedApproved,true);
     assert.equal(original.planning.approved,false);
     assert.equal(original.planning.openai.verdict,'PASS');
     assert.equal(original.planning.moonshot.verdict,'PASS');
     assert.ok(original.historicalDecision);
     assert.deepEqual(members.map((row:any)=>[row.originalRequestId,row.compiledRequest,row.original.ready,row.original.planning.recordedApproved]),
       members.map((row:any)=>[id,legacyBound?'supplement-'+row.id:null,false,true]));
     assert.notEqual(members[0].original.planning.candidateH,members[1].original.planning.candidateH);
     const roots=[id,...members.map((row:any)=>row.id)].map(receipt=>join(base,'supplement-'+receipt));
     const path=roots[0]!,files=new Map<string,Buffer>();
     for(const root of roots)for(const name of ['request.json','review/request.json','review/correctness/stdin.ndjson','review/minimality/stdin.ndjson']){
       const file=join(root,name);files.set(file,await readFile(file));
     }
     const prior=JSON.parse(files.get(join(path,'request.json'))!.toString());
     assert.equal(!!prior.verification,fault!=='shared-legacy-no-config');
     const oldReview=JSON.parse(files.get(join(path,'review/request.json'))!.toString());
     const oldInput=JSON.parse(oldReview.material.issue.body.trim().split('\n').at(-1)!);
     assert.equal(oldInput.validationEnvironment,undefined);
     const before=await readFile(f.trace);
     const revise=original.planning.reviewSha256,review={requestId:id,member:anchor,revise};
     assert.equal((await ask('review-shared-supplement',{...review,revise:'0'.repeat(64)})).value.error,'project_shared_supplement_original_review_required');
     assert.equal((await ask('verify-shared-supplement',{requestId:id})).status,503);
     if(!legacyBound)for(const target of [a.target,b.target])assert.equal((await ask('continue-supplements',{target})).status,202);
     const unavailable=join(roots[2]!,'review','correctness','completed.json');
     if(!legacyBound){
       await rename(unavailable,unavailable+'.isolated');
       try{assert.equal((await ask('review-shared-supplement',review)).value.error,'project_shared_supplement_member_pending');}
       finally{await rename(unavailable+'.isolated',unavailable);}
     }
     const chats=new DatabaseSync(join(f.root,'conversations','conversations.sqlite'));
     try{if(!legacyBound){
       const originalMember=members[1].id;
       // Fixture-only fault at the receipt claim boundary, before any writer.
       chats.prepare('UPDATE task_supplements SET compiled=? WHERE id=?').run('supplement-'+originalMember,originalMember);
       try{assert.equal((await ask('review-shared-supplement',review)).value.error,'project_shared_supplement_member_already_bound');}
       finally{chats.prepare('UPDATE task_supplements SET compiled=NULL WHERE id=?').run(originalMember);}
     }}finally{chats.close();}
     assert.equal(await exists(join(path,'requirement-2')),false);
     assert.deepEqual(await readFile(f.trace),before);
     if(legacyRetry){
       const originalRun=DockerRuntime.prototype.run;
       const refuse=t.mock.method(DockerRuntime.prototype,'run',async function(this:DockerRuntime,...args:Parameters<typeof originalRun>){
         const [options]=args;
         if(options.directory===join(path,'requirement-2','environment','runtime','probe'))
           return originalRun.call(this,{...options,startGate:{...options.startGate,start:()=>{throw new Error('fixture_denied_environment_probe');}}});
         return originalRun.apply(this,args);
       });
       const retryPath=join(path,'requirement-2','environment','runtime','probe','execution.json');
       try{
         assert.equal((await ask('review-shared-supplement',review)).status,202);
         await until(v=>v.sharedSupplements[0].state==='ready_to_retry');
       }finally{refuse.mock.restore();}
       const refused=await readFile(retryPath);
       assert.equal(JSON.parse(refused.toString()).phase,'not_started');
       await reopen();
       const originalSelection=ExtraCliSession.prototype.select;
       const miss=t.mock.method(ExtraCliSession.prototype,'select',async function(this:ExtraCliSession,...args:Parameters<typeof originalSelection>){
         if(this.directory.includes('/requirement-2/review/'))throw new Error('fixture_peer_setup_before_first_input');
         return originalSelection.apply(this,args);
       });
       const noConfirmation={requestId:id,member:anchor};
       try{
         assert.equal((await ask('review-shared-supplement',noConfirmation)).status,202);
         await until(v=>v.sharedSupplements[0].state==='ready_to_retry');
       }finally{miss.mock.restore();}
       const initialWire=join(path,'requirement-2','review','correctness','stdin.ndjson'),unsent=await readFile(initialWire);
       assert.doesNotMatch(unsent.toString(),/"method":"turn\/start"/);
       await reopen();
       const binary=issuePeer!.binary,normal=await readFile(binary,'utf8');
       const rework=normal.replace("verdict:'PASS',report:'Explicit fixture independent review.',findings:[],coverageGaps:[]",
         "verdict:'REWORK_REQUIRED',report:'Require another review of the same retained environment.',findings:[],coverageGaps:['Check the exact environment again.']");
       assert.notEqual(rework,normal);await writeFile(binary,rework);
       try{
         assert.equal((await ask('review-shared-supplement',noConfirmation)).status,202);
         await until(v=>v.sharedSupplements[0].state==='returned'&&v.sharedSupplements[0].planning.canRevise);
       }finally{await writeFile(binary,normal);}
       await reopen();
       const failedRound=(await group()).planning;
       assert.equal(failedRound.version,2);
       assert.equal(failedRound.moonshot.verdict,'REWORK_REQUIRED');
       assert.equal(await exists(join(path,'requirement-3')),false);
       assert.equal((await ask('review-shared-supplement',{...noConfirmation,revise:failedRound.reviewSha256})).status,202);
       assert.deepEqual(await readFile(retryPath),refused);
       assert.deepEqual(await readFile(initialWire),unsent);
     }else assert.equal((await ask('review-shared-supplement',review)).status,202);
     const migrated=(await until(v=>v.sharedSupplements?.[0]?.state==='reviewed')).sharedSupplements[0];
     assert.equal(migrated.planning.history[0].reviewSha256,revise);
     assert.equal(migrated.historicalDecision.sha256,original.historicalDecision.sha256);
     assert.notEqual(migrated.decision.sha256,original.historicalDecision.sha256);
     assert.equal(migrated.decision.requirement,original.historicalDecision.requirement);
     assert.deepEqual(migrated.decision.acceptance,original.historicalDecision.acceptance);
     assert.equal(await exists(join(path,'requirement-2','preparation')),false);
     const newReview=JSON.parse(await readFile(join(path,legacyRetry?'requirement-3':'requirement-2','review','request.json'),'utf8'));
     const reviewed=JSON.parse(newReview.material.issue.body.trim().split('\n').at(-1)!);
     assert.deepEqual(reviewed.validation,oldInput.validation);
     assert.equal(reviewed.validationEnvironment.imageId,imageId(verification.image));
     assert.deepEqual(reviewed.sharedValidationMembers.map((row:any)=>[row.id,row.head,row.imageId]),
       members.map((row:any)=>[row.id,row.original.planning.candidateH,reviewed.validationEnvironment.imageId]));
     assert.ok(reviewed.sharedValidationMembers.every((row:any)=>row.configurationSha256===hash(canonical(verification))&&!row.executor));
     if(legacyBound)assert.deepEqual(reviewed.sharedValidationMembers.map((row:any)=>row.retained.state).sort(),['ended','registered']);
     await reopen();
     const memberViews=(await get(conversation)).value.supplements;
     for(const member of memberViews){
       if(legacyBound){assert.ok(member.original.successful||member.original.resumable);continue;}
       assert.equal(member.original.ready,false);
       assert.equal(member.original.planning.environmentRecheck,true);
       assert.equal(member.original.canRequestReview,true);
       const before=members.find((row:any)=>row.id===member.id).original.planning;
       assert.equal(member.original.planning.reviewSha256,before.reviewSha256);
       assert.equal((await ask('review-supplement',{requestId:member.id,revise:before.reviewSha256})).status,202);
       const current=(await until(v=>v.supplements.find((row:any)=>row.id===member.id)?.original.ready)).supplements.find((row:any)=>row.id===member.id);
       assert.deepEqual([current.original.planning.version,current.original.planning.history[0].reviewSha256,current.original.planning.candidateH],
         [2,before.reviewSha256,before.candidateH]);
       assert.notEqual(current.original.planning.reviewSha256,before.reviewSha256);
       assert.equal(await exists(join(base,'supplement-'+member.id,'requirement-2','preparation')),false);
     }
     legacyOriginals={files,group:original,members};
   }
   assert.equal((await ask('review-shared-supplement',{requestId:id,member:anchor})).status,202);
   const decided=await until(v=>v.sharedSupplements?.[0]?.state==='reviewed');
   const decision=decided.sharedSupplements[0].decision;
   assert.match(decision.requirement,/report task ID/);
   const unrelated=originalWork(203).then(work=>({work}),error=>({error}));
   for(const member of decided.supplements){
     if(legacyBound)continue;
     assert.equal((await ask('review-supplement',{requestId:member.id})).status,202);
     await until(v=>v.supplements.find((row:any)=>row.id===member.id)?.original.ready);
   }
   if(sharedExpired){
     await unrelated;
     const originalGrant=(await get('/api/project-work')).value.development;
     assert.ok(originalGrant?.expiresAt);
     const historicalCheck=JSON.parse(await readFile(b.done.draft.currentCheck.path,'utf8'));
     const Clock=Date,offset=Math.max(Date.parse(originalGrant.expiresAt),Date.parse(historicalCheck.expiresAt))-Clock.now()+1;
     assert.ok(offset>0);
     await writeFile(join(f.root,'work-owner-comments.json.clock'),String(offset));
     globalThis.Date=new Proxy(Clock,{
       get(target,key,receiver){return key==='now'?()=>Clock.now()+offset:Reflect.get(target,key,receiver);},
       construct(target,args){return Reflect.construct(target,args.length?args:[Clock.now()+offset]);}
     });
     t.after(()=>{globalThis.Date=Clock;});
     await reopen();
     const before=await readFile(f.trace);
     const open=async(target:typeof a.target)=>{
       const response=await ask('continue-supplements',{target});
       assert.equal(response.status,202,JSON.stringify(response));
       assert.equal(response.value.waitingForOwner,true);
       assert.equal(response.value.newModelInputs,0);
       return new URL(ownerURLs.at(-1)!);
     };
     const firstWindow=await open(a.target);
     const secondWindow=await open(b.target);
     assert.ok(firstWindow.href===secondWindow.href,'both receipts must open the same pending confirmation');
     const waiting=await until(v=>v.supplements.every((r:any)=>r.compiledRequest&&!r.original.dispatchRecorded));
     assert.deepEqual(waiting.supplements.map((r:any)=>r.originalRequestId),[id,id]);
     assert.deepEqual(await readFile(f.trace),before);
     const priorComments=JSON.parse(await readFile(join(f.root,'work-owner-comments.json'),'utf8')).length;
     await reopen();
     assert.deepEqual(await readFile(f.trace),before);
     const token=await open(a.target);
     const ownerHeaders={Authorization:'Owner '+token.hash.slice(1),Origin:url.origin,'Content-Type':'application/json'};
     const preview=await fetch(url.origin+'/api/project-owner',{headers:ownerHeaders}).then(res=>res.json()) as any;
     assert.ok(preview.preview.supplementRenewal);
     assert.deepEqual(preview.preview.works.map((w:any)=>w.issue).sort(),[201,202]);
     assert.deepEqual(preview.preview.works.map((w:any)=>w.actions),[['implement','test'],['implement','test']]);
     assert.deepEqual(preview.preview.works.map((w:any)=>w.receipt).sort(),waiting.supplements.map((r:any)=>r.id).sort());
     assert.ok(preview.preview.works.every((w:any)=>Date.parse(w.expiresAt)>Date.now()));
     const approve=async()=>fetch(url.origin+'/api/project-owner/approve',{method:'POST',headers:ownerHeaders,body:'{}'});
     const result=await approve();
     assert.equal(result.status,202,JSON.stringify(await result.clone().json()));
     assert.equal((await result.json() as any).accepted,true);
     assert.equal((await (await approve()).json() as any).duplicate,true);
     const done=await until(v=>v.supplements.every((r:any)=>r.original.successful&&r.original.adopted));
     const commits=done.supplements.map((r:any)=>r.original.coveringCandidate);
     assert.ok(commits.every(Boolean));
     for(const member of [a,b]){
       const receipt=done.supplements.find((r:any)=>r.target.source===member.target.source);
       const entry=JSON.parse(await readFile(member.done.draft.catalog.path,'utf8')).entries[0];
       const queue=await QueueStore.open(entry.store);
       try{
         const state=queue.issueImplementations().state(member.target.source,receipt.compiledRequest);
         assert.equal(state.plan.request.continuation.originalTarget.requestId,member.target.requestId);
         assert.equal(state.plan.currentCheck,undefined);
         if(member===b){
           const original=queue.issueImplementations().state(member.target.source,member.target.requestId);
           assert.ok(original.plan.currentCheck);
           assert.throws(()=>assertWorkCurrent(original.plan.currentCheck),/project_work_current_check_expired/);
         }
         for(const intent of [state.plan.implementIntent,state.plan.testIntent]){
           const reserved=queue.authority().reservedAction(intent);
           assert.notEqual(reserved.authorization,entry.authorization[reserved.request.action]);
           const proof=queue.authority().inspectRecordedDecision(reserved.authorization);
           assert.equal(proof.proposal.kind,'confirm_action');
           assert.deepEqual(proof.proposal.request,reserved.request);
         }
       }finally{queue.close();}
     }
     const after=await readFile(f.trace);
     await reopen();
     for(const target of [a.target,b.target])assert.equal((await ask('continue-supplements',{target})).status,202);
     assert.deepEqual(await readFile(f.trace),after);
     assert.equal(JSON.parse(await readFile(join(f.root,'work-owner-comments.json'),'utf8')).length,priorComments+4);
     t.diagnostic('two original receipts, four exact actions exercised, same work identities after cold reopen');
     repository.defaultBranchRef.name='fixture';
     await reopen();
     const planning=join(config.root,'supplement-planning','supplement-'+id);
     const sharedMembers=ProjectWork.prototype.sharedMembers;
     const interrupted=t.mock.method(ProjectWork.prototype,'sharedMembers',async function(this:ProjectWork,...args:Parameters<typeof sharedMembers>){
       const current=await sharedMembers.apply(this,args);
       const attempt=(await readdir(planning)).find(name=>name.startsWith('combination-'));
       if(args[1].group.id===id&&attempt&&await exists(join(planning,attempt,'member-1','init','launch.json')))
         throw new Error('project_shared_supplement_binding_changed');
       return current;
     });
     try{assert.equal((await ask('verify-shared-supplement',{requestId:id})).status,503);}
     finally{interrupted.mock.restore();}
     const first=(await readdir(planning)).find(name=>name.startsWith('combination-'))!;
     const init=join(planning,first,'member-1','init');
     // Simulate losing the controller before it could persist the refusal record.
     await fsPromises.unlink(join(init,'not-started.json'));
     const launch=await readFile(join(init,'launch.json'));
     await reopen();
     const interruptedState=await group();
     assert.equal(interruptedState.validation.state,'pending_or_unknown');
     assert.match(interruptedState.interruptedPreparation,/^[a-f0-9]{64}$/);
     assert.equal((await ask('verify-shared-supplement',{requestId:id,reprepare:'0'.repeat(64)})).status,503);
     assert.equal(await exists(join(planning,first+'-reprepared')),false);
     const joint=await ask('verify-shared-supplement',{requestId:id,reprepare:interruptedState.interruptedPreparation});
     assert.equal(joint.status,202,JSON.stringify(joint));
     assert.equal(joint.value.waitingForOwner,true);
     assert.deepEqual((await readdir(init)).sort(),['launch.json','stdin.bin']);
     assert.deepEqual(await readFile(join(init,'launch.json')),launch);
     assert.equal(await exists(join(planning,first+'-reprepared','member-2','validation','tests')),false);
     const pending=new URL(ownerURLs.at(-1)!);
     const groupOwnerHeaders={Authorization:'Owner '+pending.hash.slice(1),Origin:url.origin,'Content-Type':'application/json'};
     const groupPreview=await fetch(url.origin+'/api/project-owner',{headers:groupOwnerHeaders}).then(res=>res.json()) as any;
     assert.equal(groupPreview.preview.sharedTestApproval,true);
     assert.equal(groupPreview.preview.group,id);
     assert.match(groupPreview.preview.tree,/^[0-9a-f]{40}$/);
     assert.match(groupPreview.preview.validationSha256,/^[0-9a-f]{64}$/);
     const approved=await fetch(url.origin+'/api/project-owner/approve',{method:'POST',headers:groupOwnerHeaders,body:'{}'});
     assert.equal(approved.status,202,JSON.stringify(await approved.clone().json()));
     const groupResult=await approved.json() as any;
     assert.equal(groupResult.result.state,'tested',JSON.stringify(groupResult));
     assert.equal(groupResult.result.H,groupPreview.preview.candidate.H);
     assert.equal(groupResult.result.T,groupPreview.preview.tree);
     assert.deepEqual((await group()).members.map((member:any)=>member.H),commits);
     assert.equal((await group()).validation.H,groupResult.result.H);
     assert.deepEqual(await readFile(f.trace),after);
     assert.equal(JSON.parse(await readFile(join(f.root,'work-owner-comments.json'),'utf8')).length,priorComments+5);
     return;
   }
   for(const target of [a.target,b.target])assert.equal((await ask('continue-supplements',{target})).status,202);
   const covered=await until(v=>v.supplements.length===2&&v.supplements.every((row:any)=>row.original.successful&&row.original.coveringCandidate));
   assert.ok(covered.supplements.every((row:any)=>row.original.sharedDecisionSha256===(legacyBound?legacyOriginals!.group.historicalDecision.sha256:decision.sha256)));
   assert.deepEqual(covered.supplements.map((row:any)=>row.originalRequestId),[id,id]);
   const members=covered.supplements.map((row:any)=>row.original.coveringCandidate);
   assert.notEqual(members[0],members[1]);
   assert.equal(ownerURLs.length,1);
   const c=await unrelated;
   if('error' in c)throw c.error;
   assert.ok(c.work);assert.equal(c.work.done.execution.reports[0].tests.passed,true);
   assert.deepEqual((await get(b.route)).value.sharedRequests.map((row:any)=>[row.requestId,row.conversationId]),[[id,conversationId]]);
   for(const work of [a,b]){
     const want=covered.supplements.find((row:any)=>row.target.source===work.target.source).original.coveringCandidate;
     for(let i=0;i<100&&(await get(work.route)).value.draft.delivery?.H!==want;i++)await new Promise(resolve=>setTimeout(resolve,35));
     assert.equal((await get(work.route)).value.draft.delivery.H,want);
   }
   repository.defaultBranchRef.name='fixture';
   await reopen();
   assert.equal((await group()).canVerify,true);
   const originalModel=await readFile(f.trace);
   const originals=join(config.root,'supplement-planning','supplement-'+id);
   let originalImage:string|undefined;
   if(sharedRetag){
     originalImage=imageId(tag!);assert.notEqual(originalImage,imageId(registeredImage));
     dockerCommand('image','tag',registeredImage,tag!);
     assert.notEqual(imageId(tag!),originalImage);
   }
   let refusedInit:{directory:string;files:string[];bytes:Buffer[]}|undefined;
   if(sharedPreviewRecovery){
     const sharedMembers=ProjectWork.prototype.sharedMembers;
     const changed=t.mock.method(ProjectWork.prototype,'sharedMembers',async function(this:ProjectWork,...args:Parameters<typeof sharedMembers>){
       const current=await sharedMembers.apply(this,args);
       if(args[1].group.id!==id)return current;
       const candidate=(await readdir(originals)).find(name=>name.startsWith('combination-'));
       if(candidate&&await exists(join(originals,candidate,'member-1','init','launch.json')))
         throw new Error('project_shared_supplement_binding_changed');
       return current;
     });
     try{
       const denied=await ask('verify-shared-supplement',{requestId:id});
       assert.deepEqual(denied,{status:503,value:{error:'project_shared_supplement_binding_changed'}});
     }finally{changed.mock.restore();}
     const candidate=(await readdir(originals)).find(name=>name.startsWith('combination-'))!;
     const directory=join(originals,candidate,'member-1','init'),files=['launch.json','not-started.json','stdin.bin'];
     const bytes=await Promise.all(files.map(name=>readFile(join(directory,name))));
     assert.deepEqual((await readdir(directory)).sort(),files);
     assert.deepEqual(JSON.parse(bytes[1]!.toString()),{reason:'project_shared_supplement_binding_changed',spawnInvoked:false});
     refusedInit={directory,files,bytes};
     await reopen();
     const waiting=await group();
     assert.equal(waiting.validation.state,'not_started',JSON.stringify(waiting.validation));
     assert.equal(waiting.canVerify,true);
     assert.equal(await exists(directory+'-2'),false);
     assert.deepEqual(await readFile(f.trace),originalModel);
   }
   const result=await ask('verify-shared-supplement',{requestId:id});
   const expected=fault==='shared-interface-fail'?'failed':'tested';
   assert.equal(result.status,200,JSON.stringify(result));
   assert.equal(result.value.state,expected,JSON.stringify(result));
   assert.equal(result.value.tests.executionHealthy,true);
   assert.equal(result.value.tests.tools.length,1);
   assert.equal(result.value.tests.tools[0].id,'shared-acceptance');
   const candidate=(await readdir(originals)).find(name=>name.startsWith('combination-'));
   const checkout=join(originals,candidate!,'member-2','validation','worktree');
   assert.equal(await git(checkout,['rev-parse','HEAD^{tree}']),result.value.T);
   for(const ancestor of [H,...members])await git(checkout,['merge-base','--is-ancestor',ancestor,result.value.H]);
   const verified=await group();
   assert.equal(verified.validation.state,expected);
   assert.deepEqual(verified.members.map((row:any)=>row.H),members);
   if(sharedPreviewRecovery){
     const validation=dirname(checkout),tests=join(validation,'tests');
     const plan=JSON.parse(await readFile(join(validation,'plan.json'),'utf8'));
     const paths=['runtime/probe','tool-0'].map(name=>join(tests,name,'execution.json'));
     const originals=await Promise.all(paths.map(path=>readFile(path)));
     const pids=originals.map(bytes=>JSON.parse(bytes.toString()).clientPid);
     const calls:number[]=[];
     const kill=process.kill;
     const occupied=t.mock.method(process,'kill',(pid:number,signal?:number|string)=>{
       if(signal===0&&pids.includes(pid)){calls.push(pid);return true;}
       return kill(pid,signal as NodeJS.Signals);
     });
     const inspect=t.mock.method(ProjectWork.prototype,'sharedSupplementPlanning');
     // A failed attempt and a later success share this receipt. Supply the
     // earlier failure at the store boundary, retaining the actual success,
     // work trees, validation originals and both HTTP consumers.
     const references=ProjectWorkStore.prototype.sharedIntegrations;
     const history=t.mock.method(ProjectWorkStore.prototype,'sharedIntegrations',function(this:ProjectWorkStore,...args:Parameters<typeof references>){
       const rows=references.apply(this,args);
       if(args[1]!==id||args[2]!==undefined||!rows[0]?.shared?.validation.passed)return rows;
       const earlier=structuredClone(rows[0]);
       earlier.H='a'.repeat(40);
       earlier.shared!.validation.passed=false;
       return [earlier,...rows];
     });
     try{
       await reopen();
       const observed=await group();
       assert.equal(observed.validation.state,'tested');
       assert.equal(observed.delivery.H,result.value.H);
       assert.equal(inspect.mock.callCount(),1);
       const receipt=(await get(a.route)).value.sharedRequests.find((r:any)=>r.requestId===id);
       assert.equal(receipt.delivery.H,result.value.H);
       assert.equal(receipt.delivery.T,result.value.T);
       assert.deepEqual(calls,[]);
       await assert.rejects(readFailedValidationTests(tests,plan,false),/implementation_validation_test_unknown/);
       assert.deepEqual(calls,[pids[0]]);
       assert.ok(history.mock.callCount()>=2);
       for(const [reason,applicability] of [['github_connection_unavailable','unavailable'],
         ['project_work_integration_preview_changed','changed']] as const){
         const fault=t.mock.method(ProjectWork.prototype as any,'checkIntegrationSource',async()=>{throw Error(reason);});
         try{
           const old=await group(),detail=(await get(a.route)).value.sharedRequests.find((r:any)=>r.requestId===id);
           assert.equal(old.canVerify,false);
           assert.equal(old.validation.state,'tested');
           for(const delivery of [old.delivery,detail.delivery]){
             assert.equal(delivery.H,result.value.H);assert.equal(delivery.T,result.value.T);
             assert.equal(delivery.applicability,applicability);
             assert.equal(delivery.formalWork,null);
           }
           assert.deepEqual(await readFile(f.trace),originalModel);
         }finally{fault.mock.restore();}
       }
       assert.equal((await group()).delivery.applicability,'current');
     }finally{history.mock.restore();occupied.mock.restore();inspect.mock.restore();}
     // Every GET must inspect the sealed originals again. A damaged probe
     // or tool cannot inherit the successful view from the previous GET.
     for(const [index,path] of paths.entries()){
       const bytes=originals[index]!;
       const record=JSON.parse(bytes.toString());
       await writeFile(path,JSON.stringify({...record,clientExit:null}));
       try{
         const damaged=await group();
         assert.equal(damaged.validation.state,'pending_or_unknown');
         assert.ok(damaged.evidenceUnavailable&&!damaged.canVerify);
         assert.ok(!damaged.delivery);
       }finally{await writeFile(path,bytes);}
     }
     assert.equal((await group()).delivery.H,result.value.H);
     assert.deepEqual(await readFile(f.trace),originalModel);
   }
   assert.deepEqual((await ask('verify-shared-supplement',{requestId:id})).value,result.value);
   assert.deepEqual(await readFile(f.trace),originalModel);
   if(legacyOriginals){
     const before=await readFile(f.trace);
     assert.equal((await ask('review-shared-supplement',{requestId:id,member:anchor,revise:legacyOriginals.group.planning.reviewSha256})).value.state,'returned');
     for(const [path,bytes] of legacyOriginals.files)assert.deepEqual(await readFile(path),bytes,path);
     assert.deepEqual(await readFile(f.trace),before);
     assert.deepEqual(verified.members.map((row:any)=>row.H),members);
     assert.equal(verified.historicalDecision.sha256,legacyOriginals.group.historicalDecision.sha256);
     t.diagnostic(JSON.stringify({format:fault,receipt:id,oldDecision:verified.historicalDecision.sha256,decision:decision.sha256,
       originalMemberHeads:legacyOriginals.members.map(row=>row.original.planning.candidateH),members,
       testedHead:result.value.H,testedTree:result.value.T,validationImage:imageId(verification.image),realExternalEffects:0}));
     return;
   }
   if(originalImage){
     const proof=JSON.parse(await readFile(join(dirname(checkout),'tests','tool-0','execution.json'),'utf8'));
     assert.equal(proof.before.Image,originalImage);
     await reopen();
     assert.equal((await group()).validation.state,'tested');
     t.diagnostic(JSON.stringify({originalImage,retargeted:imageId(tag!),combination:result.value.H,validationImage:proof.before.Image}));
     return;
   }
   if(refusedInit){
     const {directory,files,bytes}=refusedInit;
     assert.deepEqual(await Promise.all(files.map(name=>readFile(join(directory,name)))),bytes);
     const retry=directory+'-2',process=JSON.parse(await readFile(join(retry,'process.json'),'utf8'));
     const exit=JSON.parse(await readFile(join(retry,'exit.json'),'utf8'));
     assert.ok(process.pid>0);assert.deepEqual([exit.code,exit.signal,exit.knownEnded],[0,null,true]);
     assert.equal(await exists(directory+'-3'),false);
     t.diagnostic(JSON.stringify({recoveredSharedReceipt:id,refusalSha256:hash(bytes[1]!),readOnlyState:'not_started',
       retry:'member-1/init-2',retryPid:process.pid,retryExit:exit.code,combinedH:result.value.H,tree:result.value.T,newModelInputs:0}));
     return;
   }
   const {receive,reserve}=await import('../merge/formal-delivery-fixture.js');
   const subject={workspace:checkout,H:result.value.H,B:H,issue:a.done.draft.issue,repository:projectRepository};
   const formal=await formalFixture(t,'pass',false,false,subject);
   const formalRoute='/api/formal-review/'+formal.entry.id;
   const candidates=formal.sources.map(source=>({...source,title:'Exact joint candidate review'}));
   const plan=JSON.parse(await readFile(planPath,'utf8'));
   plan.formalReview={path:formal.catalog,sha256:hash(await readFile(formal.catalog))};
   const {eventMaterialHash,materialProjection}=await import('../../src/event-source.js');
   if(sharedInstallation){
     const verified=formal.q.status().items.find((item:{id:string})=>item.id===formal.item)!;
     const {evidenceComplete,gaps,tree,reportId,limitations}=verified.summary;
     assert.equal(tree,result.value.T);assert.equal(evidenceComplete,true);assert.ok(reportId);
     formal.live.evidence={materialSha256:eventMaterialHash(materialProjection({body:null},[],[],[],[])),
       candidateMaterial:[{item:verified.id,packet:verified.currentPacket,summary:{evidenceComplete,gaps,tree,reportId,limitations}}]};
   }
   const formalReader={formalSourceReader:async()=>formal.live};
   const explain={H:subject.H,B:H,target:'fixture',sharedRequestId:id};
   if(expected==='failed'){
     plan.sources=candidates;
     await writeFile(planPath,canonical(plan));await reopen(formalReader);
     assert.equal((await group()).delivery,null);
     const blocked=await post(formalRoute+'/prepare',{requestId:randomUUID()});
     assert.equal(blocked.value.error,'project_shared_supplement_binding_changed');
     assert.equal((await post(b.route+'/explain',explain)).status,503);
     const unreviewed=await receive(formal);
     await assert.rejects(unreviewed.run,/formal_delivery_review_required/);
     assert.equal(await unreviewed.count(),0);
     t.diagnostic(JSON.stringify({group:id,decision:decision.sha256,combination:subject.H,failedJointTest:true,receiverInputs:0}));
     return;
   }

   const delivery=await formalFixture(t,'pass',false,false,subject);
   const {sourceFixture}=await import('../events/source-fixture.js'),{sourceTick}=await import('../../src/event-tick.js');
   const remote=await sourceFixture(t,repository.full_name,true);
   if(sharedInstallation)remote.profile.pollIntervalMs=10000;
   await remote.change({H:subject.H,B:H,target:'fixture'});
   delivery.q.events().configure(Buffer.from(canonical(remote.profile)));await sourceTick(delivery.store);
   const authorization=(await reserve(delivery,'receive',delivery.item,delivery.owner.scope,[],false)).authorization;
   const receiverSource='shared-reception',receiverEngagement='joint-receiver';
   let renewal:import('../../src/event-loop.js').SourceTickLoop|undefined;
   if(sharedInstallation){
     const {SourceTickLoop}=await import('../../src/event-loop.js');
     renewal=await SourceTickLoop.load([{source:receiverSource,profileSha256:hash(canonical(remote.profile)),maxTicks:120}],
       [{id:receiverSource,store:delivery.store,item:delivery.item}]);
     renewal.start();t.after(()=>renewal?.drain());
   }
   const template=join(delivery.root,'joint-receiver.json'),templateBytes=canonical({...JSON.parse(await readFile(join(delivery.root,'plan.json'),'utf8')),item:delivery.item});
   await writeFile(template,templateBytes);
   const receptions=join(delivery.root,'reception-controls.json'),receiverBytes=canonical({schemaVersion:1,kind:'tongxu-reception-controls',entries:[{
     id:receiverEngagement,source:receiverSource,template:{path:template,sha256:hash(templateBytes)},authorization,budgets:[]}]});
   await writeFile(receptions,receiverBytes);
   plan.sources=[...candidates,{...delivery.sources[0]!,id:receiverSource,title:'Exact joint candidate reception'}];
   plan.receptionControls={path:receptions,sha256:hash(receiverBytes)};
   await writeFile(planPath,canonical(plan));await reopen(formalReader);
   const receiveJoint=async()=>{
     const expectedPacket=delivery.q.formalReviews().currentSource(delivery.item).packet;
     const request=await post('/api/reception/'+receiverEngagement+'/start',{expectedPacket});
     assert.equal(request.status,202,JSON.stringify(request.value));
     const deadline=Date.now()+180000;
     for(let i=0;sharedInstallation?Date.now()<deadline:i<400;i++){
       const response=await get('/api/state'),status=response.value.receptions?.find((item:any)=>item.id===receiverEngagement);
       if(status&&!status.controllerActive)return status;
       await new Promise(resolve=>setTimeout(resolve,sharedInstallation?2000:50));
     }
     return assert.fail('joint reception did not finish');
   };
   const jointCount=async()=>(await readFile(join(delivery.root,'trace.txt'),'utf8')).trim().split('\n').filter(Boolean).length;
   const pending=await receiveJoint();
   assert.equal(pending.problem,'formal_delivery_review_required');assert.equal(await jointCount(),0);
   const comb=(await group()).delivery;
   assert.deepEqual([comb.workId,comb.H,comb.B,comb.target,comb.T],[a.work.requestId,subject.H,H,'fixture',result.value.T]);
   const pages=await Promise.all([a,b].map(async work=>(await get(work.route)).value.sharedRequests.find((row:any)=>row.requestId===id).delivery));
   assert.deepEqual(pages,[comb,comb]);
   const reviewKey=randomUUID(),prepared=await post(formalRoute+'/prepare',{requestId:reviewKey,projectWorkId:comb.workId,expectedCandidate:comb.formalWork.candidate});
   assert.equal(prepared.status,200,JSON.stringify(prepared.value));
   const ordinary=await post(formalRoute+'/prepare',{requestId:reviewKey});
   const operation=prepared.value.operation;
   assert.equal(ordinary.value.operation,operation);
   const request=formal.q.formalReviews().state(operation).request;
   const shared=request.material.sourceEvidence.projectSharedSupplement;
   assert.deepEqual([shared.receiptId,shared.decisionSha256,shared.members.map((row:any)=>row.H)],[id,decision.sha256,members]);
   assert.equal(request.projectWorkTest.testPlanSha256,result.value.tests.testPlanSha256);
   assert.deepEqual(shared.validation.tools,[{id:'shared-acceptance',status:'completed',successfulExit:true}]);
   assert.equal((await post(formalRoute+'/start',{operation})).status,202);
   const reportRoute=formalRoute.replace('/api/formal-review/','/api/formal-review-report/')+'/'+operation;
   // Wait on the original operation without repeatedly rechecking every
   // candidate file and both member captures through the report endpoint.
   const reviewDeadline=Date.now()+240000;
   while(Date.now()<reviewDeadline){
     const original=formal.q.formalReviews().state(operation);
     if(original.terminal&&!original.holdsTarget||original.phase==='waiting')break;
     await new Promise(resolve=>setTimeout(resolve,500));
   }
   const reviewed=(await get(reportRoute)).value;
   assert.equal(reviewed.controllerActive,false,'the original shared review is still active');
   assert.equal(reviewed?.phase,'pass',JSON.stringify(reviewed?.detail));
   const {checkFormalDelivery}=await import('../../src/formal-delivery.js');
   if(!renewal)await sourceTick(delivery.store);
   const deliveryPacket=delivery.q.formalReviews().currentSource(delivery.item).packet;
   const cold=await checkFormalDelivery(delivery.q,delivery.item,deliveryPacket,'fixture');
   assert.ok(cold);cold.assertCurrent();
   assert.deepEqual(cold.reference.sharedCombination?.adopted,shared);
   try{
     sharedMemberIssueEdit='\nChanged member requirements after the exact shared review.';
     const stale=await receiveJoint();
     assert.match(stale.problem,/implementation_issue_source_changed|project_shared_supplement_binding_changed/);
     assert.equal(await jointCount(),0);
   }finally{sharedMemberIssueEdit='';}
   const accepted=await receiveJoint();assert.equal(accepted.verdict,'ACCEPT_WITHIN_SCOPE',JSON.stringify(accepted));
   const native=delivery.q.receiverState(accepted.operation),wire=JSON.parse(native.input.toString());
   assert.equal(wire.data.formalReview.sharedCombination.H,subject.H);
   assert.equal(wire.data.formalReview.sharedCombination.tree,result.value.T);
   assert.deepEqual(wire.data.formalReview.sharedCombination.adopted,shared);
   assert.equal(await jointCount(),1);
   assert.equal((await post(b.route+'/explain',explain)).status,202);
   const explained=await until(v=>v.sharedSupplements?.[0]?.delivery?.explanation?.state==='returned');
   const output=explained.sharedSupplements[0].delivery.explanation;
   assert.equal(output.H,subject.H);
   const afterExplanation=await readFile(f.trace);
   await reopen(formalReader);
   assert.equal((await receiveJoint()).operation,accepted.operation);
   assert.equal((await post(a.route+'/explain',explain)).value.sessionId,output.sessionId);
   assert.equal(await jointCount(),1);assert.deepEqual(await readFile(f.trace),afterExplanation);
   assert.equal((await get(c.work.route)).value.sharedRequests,undefined);
   if(fault==='shared-interface-pass'){
     const advance=async(bytes:string)=>{
       await writeFile(join(f.objects,'report-format.txt'),bytes);
       await git(f.objects,['add','report-format.txt']);
       await git(f.objects,['-c','user.name=Fixture','-c','user.email=f@local','commit','-m','Update report format']);
       repository.defaultBranchRef.target.oid=await git(f.objects,['rev-parse','HEAD']);
       await reopen(formalReader);
       const live=await group();
       assert.equal(live.canVerify,true,JSON.stringify(live));assert.equal(live.validation,null);assert.equal(live.delivery,null);
       return live.historicalDeliveries;
     };
     assert.equal((await advance('changed'))[0].H,subject.H);
     const failed=(await ask('verify-shared-supplement',{requestId:id})).value;
     assert.equal(failed.state,'failed',JSON.stringify(failed));
     await reopen(formalReader);
     const blocked=await group();
     assert.equal(blocked.validation.H,failed.H);assert.equal(blocked.validation.state,'failed');
     assert.equal(blocked.canVerify,false);assert.equal(blocked.delivery,null);
     const historical=a.route+'/shared-history/'+id+'/'+subject.H;
     assert.equal((await get(historical)).value.explanation.sessionId,output.sessionId);
     assert.equal((await get(c.work.route+'/shared-history/'+id+'/'+subject.H)).status,503);
     await advance('report bytes');
     assert.equal((await group()).historicalFailures[0].H,failed.H);
     const failureView=await get(a.route+'/shared-history/'+id+'/'+failed.H);
     assert.equal(failureView.status,200);
     assert.equal(failureView.value.validation.passed,false);
     assert.equal(failureView.value.formalWork,null);
     assert.equal(failureView.value.applicability,'changed');
     const recovered=(await ask('verify-shared-supplement',{requestId:id})).value;
     assert.equal(recovered.state,'tested',JSON.stringify(recovered));
     assert.equal((await group()).delivery.H,recovered.H);
     assert.deepEqual((await advance('next')).map((ref:any)=>ref.H).sort(),[subject.H,recovered.H].sort());
     assert.deepEqual(await readFile(f.trace),afterExplanation);
   }
   if(sharedInstallation){
     const {FormalReviews}=await import('../../src/formal-review-store.js');
     const {MergeRecords}=await import('../../src/merge-store.js');
     const {mergePayload}=await import('../../src/merge-contract.js');
     const {interpretEventSource}=await import('../../src/event-source.js');
     const tree=result.value.T as string,originalReview=formal.q.formalReviews().state(operation);
     const {repository:repo,pr,target}=request.candidate;
     assert.deepEqual([a.done.draft.issue.number,b.done.draft.issue.number],[201,202]);
     assert.notEqual(hash(a.done.draft.issue.body),hash(b.done.draft.issue.body));
     assert.deepEqual(originalReview.request.candidate,request.candidate);
     const action=await merge(t,delivery,accepted.operation,undefined,binding=>git(formal.entry.objects,
       ['-c','user.name=fixture','-c','user.email=fixture@local','commit-tree',tree,'-p',binding.B,'-p',binding.H,'-m',mergePayload(binding).commit_message]),repository.id);
     await action.prepare();
     const released=await action.run(),M=released.merge.readback.result.mergeCommit;
     await renewal?.drain();
     assert.equal(released.merge.phase,'exact_merge_result_verified',JSON.stringify(released.merge));
     assert.equal(await git(formal.entry.objects,['rev-list','--parents','-n','1',M]),[M,H,subject.H].join(' '));
     assert.equal(await git(formal.entry.objects,['rev-parse',M+'^{tree}']),tree);
     const readRelease=QueueStore.observeManagedRelease.bind(QueueStore);
     const lookup={repository:repo,repositoryId:repository.id,pr,mergeCommit:M};
     const proof=await readRelease(delivery.store,lookup);
     assert.ok(proof);assert.equal(proof.executionKind,'fixture');
     assert.equal(proof.formal.operation,operation);assert.equal(proof.formal.requestSha256,hash(canonical(request)));
     assert.deepEqual(proof.formal.sharedCombination?.adopted,shared);
     assert.equal(proof.formal.terminalSha256,hash(canonical(originalReview.terminal.result)));
     const freshBytes=await readFile(planPath),runtime={sourceHead:M,nodeVersion:process.version,nodeExecutable:process.execPath,
       minimumNodeVersion:'24.0.0',buildNodeVersion:process.version,planSha256:hash(freshBytes),runtimeFilesSha256:hash('fixture installed modules'),
       buildProofKind:'tsc-complete-modules-v2' as const,emittedModulesSha256:hash('fixture emitted modules'),
       reproducedRuntimeFilesSha256:hash('fixture installed modules'),verifiedAt:new Date().toISOString()};
     const observedAt=new Date().toISOString();
     const read=(kind:string,value:unknown)=>({kind,endpoint:'',page:1,status:200,body:Buffer.from(JSON.stringify(value)),headers:{},directory:formal.root});
     const pull=read('pr',{number:pr,state:'closed',draft:false,merged:true,merge_commit_sha:M,body:null,comments:0,review_comments:0,
       head:{sha:subject.H,repo:{id:repository.id}},base:{ref:target,repo:{id:repository.id,full_name:repo}}});
     const ref=read('target',{ref:'refs/heads/'+target,object:{type:'commit',sha:M}});
     const records=[pull,ref,read('comments',[]),read('inline',[]),read('reviews',[]),read('checks',{total_count:0,check_runs:[]}),read('statuses',[]),ref,pull];
     const event=interpretEventSource({...remote.profile,repositoryId:repository.id},pr,records,null,[]);
     assert.equal(event.complete,true);
     const observation={profileSha256:hash('explicit fixture event profile'),pr,records,result:event,transportGap:null,knownPublished:[],observedAt};
     const closed={...formal.live,candidate:{...formal.live.candidate,B:M},evidence:{materialSha256:eventMaterialHash(event.semantic)},observation};
     assert.equal(closed.evidence.materialSha256,(formal.live.evidence as {materialSha256:string}).materialSha256);
     const business={...repository,id:941,nodeId:'R_BUSINESS_ONLY',full_name:'fixture/business-only'};
     const otherBusiness={...business,id:942,nodeId:'R_BUSINESS_SECOND',full_name:'fixture/business-second'};
     const issueReads:Array<{node:string;number:number}>=[];let missingB=false;
     const revision=request.workflowReview.correctness.revision,checkRequestId=randomUUID();
     await app.close();
     app=await startWorkbench(planPath,runtime,{...dependencies,formalSourceReader:async()=>closed,workflowUpstream:async()=>({main:revision,firstMerged:true}),
       githubReader:async signal=>{
         const reader=await github(signal);
         return {query:async(op,args,abort)=>{
           if(op==='issue')issueReads.push({node:args.id,number:args.number});
           if(args.id===repository.nodeId){
             if(op==='issue'&&args.number===202&&missingB)return {status:404,headers:{},body:'{}',provenance:'gh-http-body'};
             const reply=await reader.query(op,args,abort),data=JSON.parse(reply.body);
             data.data.repository.defaultBranchRef={name:target,target:{oid:M}};
             return {...reply,body:JSON.stringify(data)};
           }
           assert.ok(op==='projects'||op==='project'&&[business.nodeId,otherBusiness.nodeId].includes(args.id));
           return {status:200,headers:{},provenance:'gh-http-body',body:JSON.stringify({data:op==='projects'
             ?{account:{...account,projects:{nodes:[business,otherBusiness],pageInfo:{hasNextPage:false,endCursor:null}}}}:
              {account,repository:args.id===business.nodeId?business:otherBusiness}})};
         }};
       }});
     url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1),'x-tongxu-project':String(business.id)};
     const settings='/api/ai-settings/workflow';
     assert.equal((await get('/api/github/projects')).status,200);
     const checked=await post(settings+'/check',{requestId:checkRequestId,mode:'first-adoption'});
     assert.equal(checked.status,200,JSON.stringify(checked.value));
     assert.equal(checked.value.selectedRevision,revision);
     const preview=()=>get(settings+'/engineering_owner');
     const activate=()=>post(settings+'/activate',{checkRequestId,revision});
     const awaitingEvidence=async()=>{
       const pending=await preview();
       assert.equal(pending.status,200,JSON.stringify(pending.value));
       assert.equal(pending.value.installationEvidence,null,JSON.stringify({check:pending.value.check,activeRevision:pending.value.activeRevision}));
       const blocked=await activate();
       assert.equal(blocked.status,503,JSON.stringify(blocked.value));
       assert.equal(blocked.value.error,'coding_workflow_activation_evidence_required');
     };
     await awaitingEvidence();
     // Expose only the classified producer boundaries to the install caller.
     // Shared work, Git, retained validation, reception and merge remain real local originals.
     const byOperation=FormalReviews.prototype.state,readManaged=MergeRecords.prototype.releaseProof;
     const installRequest={...request,executionKind:'native_capture',project:{...request.project,demonstrationFixture:false}};
     const installSha=hash(canonical(installRequest));
     t.mock.method(FormalReviews.prototype,'state',function(this:InstanceType<typeof FormalReviews>,...args:Parameters<typeof byOperation>){
       const saved=byOperation.apply(this,args);
       return saved.operation===operation?{...saved,request:installRequest,requestSha256:installSha}:saved;
     });
     t.mock.method(MergeRecords.prototype,'releaseProof',function(this:InstanceType<typeof MergeRecords>,query:Parameters<typeof readManaged>[0]){
       const saved=readManaged.call(this,query);
       if(!saved||saved.operation!==accepted.operation)return saved;
       return {...saved,executionKind:'external',formal:{...saved.formal,requestSha256:installSha}};
     });
     const release={repository:repo,pr,H:subject.H,B:H,target,tree,merge:{operation:accepted.operation,commit:M,targetTip:M}};
     const installed=await preview();
     t.diagnostic(JSON.stringify({sharedInstallPreview:installed.status,installationEvidence:installed.value.installationEvidence,
       release,issues:issueReads,sharedReceipt:id,officialModels:0}));
     assert.equal(installed.status,200,JSON.stringify(installed.value));
     assert.deepEqual(installed.value.installationEvidence?.release,release);
     assert.ok(issueReads.length&&issueReads.every(({node,number})=>node===repository.nodeId&&number===202));
     try{
       missingB=true;await awaitingEvidence();missingB=false;
       sharedMemberIssueEdit='\nNew requirement at the member Issue.';await awaitingEvidence();
     }finally{missingB=false;sharedMemberIssueEdit='';}
     await writeFile(planPath,Buffer.concat([freshBytes,Buffer.from('\n')]));
     try{await awaitingEvidence();}finally{await writeFile(planPath,freshBytes);}
     const ordinaryStore=JSON.parse(await readFile(b.done.draft.catalog.path,'utf8')).entries[0].store as string;
     const databases=[join(config.root,'preparations.sqlite'),join(ordinaryStore,'queue.sqlite'),
       join(formal.store,'queue.sqlite'),join(delivery.store,'queue.sqlite')];
     const assertWriteLocks=()=>{
       const probe=`const {DatabaseSync}=require('node:sqlite');for(const path of process.argv.slice(1)){const db=new DatabaseSync(path);\n`+
         `try{db.exec('PRAGMA busy_timeout=0;BEGIN IMMEDIATE');throw Error('unlocked: '+path);}catch(e){if(e.errcode!==5)throw e;}finally{db.close();}}`;
       childProcess.execFileSync(process.execPath,['-e',probe,...databases],{timeout:10000});
     };
     const releaseProof=FormalReviewControls.prototype.workflowReleaseProof;
     const readLocks=t.mock.method(FormalReviewControls.prototype,'workflowReleaseProof',async function(this:FormalReviewControls,...args:Parameters<typeof releaseProof>){
       const evidence=await releaseProof.apply(this,args);
       return evidence?{...evidence,withCurrent:<T>(commit:()=>T)=>evidence.withCurrent(()=>{assertWriteLocks();return commit();})}:null;
     });
     const adoption=await activate();
     readLocks.mock.restore();
     assert.equal(adoption.status,200,JSON.stringify(adoption.value));
     assert.deepEqual(adoption.value.evidence.release,release);
     assert.equal(adoption.value.evidence.operation,operation);
     t.diagnostic(JSON.stringify({sharedInstallCommitted:adoption.value.evidence,heldDatabaseLocks:databases.length}));
     assert.deepEqual(await readFile(f.trace),afterExplanation);
     assert.equal(await jointCount(),1);
     assert.equal(action.publisher.requests.filter(row=>row.method==='PUT').length,1);
     const secondCheck=randomUUID();headers={...headers,'x-tongxu-project':String(otherBusiness.id)};
     assert.equal((await post(settings+'/check',{requestId:secondCheck,mode:'first-adoption'})).status,200);
     const stopBeforeWrite=t.mock.method(FormalReviewControls.prototype,'workflowReleaseProof',async function(this:FormalReviewControls,...args:Parameters<typeof releaseProof>){
       const evidence=await releaseProof.apply(this,args);assert.ok(evidence);
       const stopped=await fetch(url.origin+b.route+'/stop',{method:'POST',headers:{...headers,Origin:url.origin,
         'Content-Type':'application/json','x-tongxu-project':String(repository.id)},body:'{}'});
       assert.equal(stopped.status,200);
       return evidence;
     });
     try{assert.deepEqual(await post(settings+'/activate',{checkRequestId:secondCheck,revision}),
       {status:503,value:{error:'coding_workflow_activation_evidence_required'}});}
     finally{stopBeforeWrite.mock.restore();}
     assert.equal((await preview()).value.installationEvidence,null);
     headers={...headers,'x-tongxu-project':String(business.id)};
     assert.deepEqual((await activate()).value,adoption.value);
     t.diagnostic(JSON.stringify({sharedInstallation:adoption.value.evidence,issueReads,missingChangedAndUntrustedSettingsRefused:true,
       heldDatabaseLocks:databases.length,stopBeforeSecondWriteRefused:true,firstAdoptionRetained:true,receiverInputs:1,localMergeCalls:1}));
   }
   t.diagnostic(JSON.stringify({group:id,decision:decision.sha256,members,combination:result.value.H,tree:result.value.T,outcome:expected}));
   return;
 }
 if(combinationRecovery){
   const id=first.requestId,route='/api/project-work/'+id,testRoute=route+'/integration-verify';
   const detail=async()=>(await get(route)).value;
   const reopen=async()=>{
     await app.close();app=await startWorkbench(planPath,undefined,dependencies);url=new URL(app.url);
     headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};assert.equal((await get('/api/github/projects')).status,200);
   };
   assert.equal((await post(route+'/prepare',{goal:first.goal})).status,202);
   await wait(id,'prepared');await approveIssue(id);
   const ready=(await detail()).draft;
   const started=await post(route+'/start',{version:ready.version,proposalSha256:ready.preparation.proposalDigest,projectDevelopment:true});
   assert.equal(started.status,202,JSON.stringify(started));assert.equal(started.value.waitingForOwner,true);
   const owner=new URL(ownerURLs.at(-1)!);
   assert.equal((await fetch(url.origin+'/api/project-owner/approve',{method:'POST',
     headers:{Authorization:'Owner '+owner.hash.slice(1),Origin:url.origin,'Content-Type':'application/json'},body:'{}'})).status,202);
   await wait(id,'delivered');
   const delivered=await detail(),workHead=delivered.draft.delivery.H;
   assert.ok(workHead&&delivered.execution.reports[0].tests.passed);
   if(combinationRecovery==='formal-currentness'){
     const {FormalReviews}=await import('../../src/formal-review-store.js');
     const {receive}=await import('../merge/formal-delivery-fixture.js');
     const author=['-c','user.name=fixture','-c','user.email=fixture@local'];
     const refreshBase=async()=>{
       const B=await git(f.objects,['rev-parse','HEAD']);
       repository.defaultBranchRef={name:'fixture',target:{oid:B}};
       await get('/api/github/projects');return B;
     };
     const openFormal=async(candidateH:string,B:string,workspace:string)=>{
       const formal=await formalFixture(t,'pass',false,false,{workspace,H:candidateH,B,issue:delivered.draft.issue});
       const plan=JSON.parse(await readFile(planPath,'utf8'));
       plan.sources=formal.sources.map(source=>({...source,title:'Exact integration review fixture'}));
       plan.formalReview={path:formal.catalog,sha256:hash(await readFile(formal.catalog))};
       await writeFile(planPath,canonical(plan));await app.close();
       app=await startWorkbench(planPath,undefined,{...dependencies,formalSourceReader:async()=>formal.live});
       url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};
       await get('/api/github/projects');
       return {formal,route:'/api/formal-review/'+formal.entry.id,prepare:()=>post('/api/formal-review/'+formal.entry.id+'/prepare',{requestId:randomUUID()})};
     };
     const waitForFormal=async(path:string,operation:string)=>{
       const report=path.replace('/api/formal-review/','/api/formal-review-report/')+'/'+operation;
       for(let i=0;i<400;i++){
         const value=(await get(report)).value;
         if(!value.controllerActive)return value;
         await new Promise(resolve=>setTimeout(resolve,50));
       }
       return assert.fail('formal integration did not return');
     };
     await git(f.objects,[...author,'commit','--allow-empty','-m','Advance base without changing its tree']);
     const equivalent=await refreshBase(),direct=await openFormal(workHead,equivalent,f.objects);
     assert.equal((await direct.prepare()).value.error,'project_work_integration_review_evidence_required');
     const originalTrace=await readFile(f.trace);
     const previewRoute=route+'/integration-preview';
     const clean=await post(previewRoute,{H:workHead,B:equivalent,target:'fixture'});
     assert.equal(clean.value.state,'clean');
     assert.equal(clean.value.tree,await git(f.objects,['rev-parse',workHead+'^{tree}']));
     const accepted=await direct.prepare();assert.equal(accepted.status,200,JSON.stringify(accepted.value));
     const saved=direct.formal.q.formalReviews().state(accepted.value.operation).request;
     assert.equal(saved.projectCombination.kind,'direct');
     assert.equal(saved.projectWorkTest.testPlanSha256,delivered.formalCriteria.testPlanSha256);
     assert.equal(saved.projectCombination.integration.tree,clean.value.tree);
     assert.deepEqual(await readFile(f.trace),originalTrace);
     assert.equal((await post(direct.route+'/start',{operation:accepted.value.operation})).status,202);
     assert.equal((await waitForFormal(direct.route,accepted.value.operation)).phase,'pass');

     await writeFile(join(f.objects,'upstream.md'),'Actual independent base change with an impact on the delivery view.\n');
     await git(f.objects,['add','--','upstream.md']);await git(f.objects,[...author,'commit','-m','Advance fixture upstream']);
     const B=await refreshBase(),diverged=await openFormal(workHead,B,f.objects);
     const work={H:workHead,B,target:'fixture'};
     const preview=await post(previewRoute,work);assert.equal(preview.value.state,'clean');
     assert.notEqual(preview.value.tree,clean.value.tree);
     assert.equal((await diverged.prepare()).value.error,'project_work_integration_review_evidence_required');
     const unreviewed=await receive(diverged.formal);
     await assert.rejects(unreviewed.run,/formal_delivery_review_required/);assert.equal(await unreviewed.count(),0);
     const source=(await detail()).integrationSource;
     const validated=await post(testRoute,work);assert.equal(validated.value.state,'tested',JSON.stringify(validated.value));
     const combined=validated.value;
     const directory=join(config.root,'works',id,'version-1','integration-preview-'+hash(canonical(source)).slice(0,32),'validation');
     const integrated=await openFormal(combined.H,B,join(directory,'worktree'));
     const registered=await integrated.prepare();assert.equal(registered.status,200,JSON.stringify(registered.value));
     const operation=registered.value.operation,review=integrated.formal.q.formalReviews().state(operation).request;
     assert.equal(review.projectCombination.integration.tree,combined.T);
     assert.equal(review.projectWorkTest.testPlanSha256,combined.tests.testPlanSha256);
     assert.match(review.material.integrationBase.diff,/Actual independent base change/);
     assert.match(review.material.files.find((file:any)=>file.revision==='head'&&file.path==='upstream.md').text,/Actual independent base change/);
     const receipt=join(directory,'receipt.json'),bytes=await readFile(receipt);
     let attempted=false;
     const effect=FormalReviews.prototype.effect;
     const replaced=t.mock.method(FormalReviews.prototype,'effect',function(this:InstanceType<typeof FormalReviews>,...args:Parameters<typeof effect>){
       if(args[0]!==operation||args[4]!==true||attempted)return effect.apply(this,args);
       attempted=true;
       fsSync.writeFileSync(receipt,'{}');
       try{return effect.apply(this,args);}finally{fsSync.writeFileSync(receipt,bytes);}
     });
     try{
       assert.equal((await post(integrated.route+'/start',{operation})).status,202);
       const refused=await waitForFormal(integrated.route,operation);
       assert.equal(attempted,true);assert.notEqual(refused.phase,'pass');
       assert.equal((await integrated.formal.calls()).length,0);
     }finally{replaced.mock.restore();}
     const positive=await openFormal(combined.H,B,join(directory,'worktree'));
     const prepared=await positive.prepare();assert.equal(prepared.status,200,JSON.stringify(prepared.value));
     const positiveId=prepared.value.operation;
     assert.equal((await post(positive.route+'/start',{operation:positiveId})).status,202);
     const returned=await waitForFormal(positive.route,positiveId);
     assert.equal(returned.phase,'pass',JSON.stringify(returned.detail));
     assert.equal((await positive.formal.calls()).length,2);
     const observedIssue=correctionIssueEdit;
     correctionIssueEdit='\nNew requirements need the original work decision.';
     try{
       const stale=await get(positive.route.replace('/api/formal-review/','/api/formal-review-report/')+'/'+positiveId);
       assert.notEqual(stale.value.projectCriteriaStatus,'current');
       assert.notEqual((await positive.prepare()).status,200);
     }finally{correctionIssueEdit=observedIssue;}
     assert.equal(positive.formal.q.formalReviews().state(positiveId).terminal.result.status,'pass');
     assert.equal(direct.formal.q.formalReviews().state(accepted.value.operation).terminal.result.status,'pass');
     t.diagnostic(JSON.stringify({originalHead:workHead,equivalent,divergedBase:B,reviewedTree:combined.T,reviewedHead:combined.H,materialRefusalInputs:0}));
     return;
   }
   await writeFile(join(f.objects,'upstream.md'),'Independent upstream change.\n');
   await git(f.objects,['add','--','upstream.md']);await git(f.objects,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','Advance fixture upstream']);
   const B=await git(f.objects,['rev-parse','HEAD']);repository.defaultBranchRef.target.oid=B;
   await get('/api/github/projects');
   const binding={H:workHead,B,target:'main'},source=(await detail()).integrationSource;
   assert.deepEqual([source.H,source.B],[workHead,B]);
   const preview=await post(route+'/integration-preview',binding);assert.equal(preview.value.state,'clean',JSON.stringify(preview));
   if(combinationRecovery==='local-review'){
     const validated=await post(testRoute,binding),payload={...binding,H:validated.value.H},review=route+'/integration-review';
     assert.equal(validated.value.state,'tested',JSON.stringify(validated.value));
     const until=async(wanted:string)=>{
       for(let i=0;i<600;i++){
         const current=(await detail()).integrationReview;
         if(current?.state===wanted)return current;
         await new Promise(resolve=>setTimeout(resolve,50));
       }
       assert.fail(JSON.stringify((await detail()).integrationReview));
     };
     const mock=t.mock.method(ExtraCliSession.prototype,'select',async()=>{throw new Error('fixture_peer_before_input');});
     try{assert.equal((await post(review,payload)).status,202);await until('ready_to_retry');}finally{mock.mock.restore();}
     await reopen();assert.equal((await detail()).integrationReview.state,'ready_to_retry');
     assert.equal((await post(review,payload)).status,202);
     const done=await until('returned');assert.equal(done.approved,true);
     assert.equal((await post(review,payload)).value.correctness.sessionId,done.correctness.sessionId);
     return;
   }
   const validation=join(config.root,'works',id,'version-1','integration-preview-'+hash(canonical(source)).slice(0,32),'validation');
   const receipt=join(validation,'receipt.json'),frozenPlan=join(validation,'plan.json');
   const launches:string[]=[],writes:string[]=[];
   const spawn=childProcess.spawn;
   childProcess.spawn=((file:string,args:readonly string[],...options:any[])=>{
     if(args?.some(arg=>arg.startsWith(validation+'/'))){
       if(args.includes('start')&&args.includes('--attach'))launches.push(args.at(-1)!);
       if(file==='/usr/bin/git')writes.push(args.join(' '));
     }
     return (spawn as any)(file,args,...options);
   }) as typeof spawn;
   syncBuiltinESMExports();
   const model=await readFile(f.trace);
   try{
     if(combinationRecovery==='authority'){
       const unavailable=originals+'.briefly-unavailable';
       await rename(originals,unavailable);
       try{assert.equal((await post(testRoute,binding)).status,503);}
       finally{await rename(unavailable,originals);}
       assert.equal(launches.length,0);
       const raw=join(validation,'tests','runtime/probe/execution.json'),blocked=await readFile(raw);
       const dockerRecord=JSON.parse(blocked.toString());
       assert.equal(dockerRecord.phase,'not_started');assert.equal(dockerRecord.cleanup,'removed');
       const gitOriginal=await readFile(join(validation,'candidate','exit.json'));
       await reopen();
       assert.equal((await detail()).integrationValidation.state,'not_started');
       await rename(raw,raw+'.held');
       try{
         assert.equal((await detail()).integrationValidation.state,'pending_or_unknown');
         assert.equal((await post(testRoute,binding)).value.state,'pending_or_unknown');
         assert.equal(launches.length,0);
       }finally{await rename(raw+'.held',raw);}
       const originalPlan=await readFile(frozenPlan),plan=JSON.parse(originalPlan.toString());
       await writeFile(frozenPlan,canonical({...plan,project:{...plan.project,contract:'changed frozen definition'}}));
       try{
         assert.equal((await detail()).integrationValidation.state,'pending_or_unknown');
         await post(testRoute,binding);assert.equal(launches.length,0);
       }finally{await writeFile(frozenPlan,originalPlan);}
       const second=await startWorkbench(planPath,undefined,dependencies);
       try{
         const other=new URL(second.url),otherHeaders={...headers,Authorization:'Bearer '+other.hash.slice(1),Origin:other.origin,'Content-Type':'application/json'};
         await fetch(other.origin+'/api/github/projects',{headers:otherHeaders});
         const results=await Promise.all([post(testRoute,binding),fetch(other.origin+testRoute,{method:'POST',headers:otherHeaders,body:canonical(binding)})
           .then(async r=>({status:r.status,value:await r.json() as any}))]);
         assert.ok(results.some(r=>r.value.state==='tested'),JSON.stringify(results));
       }finally{await second.close();}
       const completed=(await detail()).integrationValidation;
       assert.equal(completed.state,'tested');assert.equal(completed.H,plan.candidate.H);assert.equal(completed.T,preview.value.tree);
       assert.equal(launches.length,2,'one environment probe and one registered command');
       assert.deepEqual(await readFile(raw),blocked);
       assert.deepEqual(await readFile(join(validation,'candidate','exit.json')),gitOriginal);
       assert.deepEqual((await readdir(validation)).filter(name=>/^candidate(?:-|$)/.test(name)),['candidate']);
       assert.equal((await post(testRoute,binding)).value.state,'tested');
       assert.equal(launches.length,2);
       t.diagnostic(JSON.stringify({recovery:combinationRecovery,H:completed.H,T:completed.T,originalProbeSha256:hash(blocked),
         candidateCaptureSha256:hash(gitOriginal),dockerStarts:launches.length,gitCandidateAttempts:1}));
     }else if(combinationRecovery==='receipt-pass'||combinationRecovery==='receipt-fail'){
       const write=fsPromises.writeFile;
       const crash=t.mock.method(fsPromises,'writeFile',async(path:Parameters<typeof write>[0],...args:any[])=>{
         if(path===receipt)throw new Error('fixture_after_test_before_combination_receipt');
         return (write as any)(path,...args);
       });
       syncBuiltinESMExports();
       try{
         const interrupted=await post(testRoute,binding);assert.equal(interrupted.status,503,JSON.stringify(interrupted));
         assert.equal(crash.mock.callCount()>0,true);
       }finally{crash.mock.restore();syncBuiltinESMExports();}
       const testPath=join(validation,'tests','result.json'),raw=await readFile(testPath),test=JSON.parse(raw.toString());
       const passed=combinationRecovery==='receipt-pass',state=passed?'tested':'failed';
       assert.equal(test.executionHealthy,true);assert.equal(test.passed,passed);assert.equal(test.tools[0].exitCode,passed?0:1);
       assert.equal(await exists(receipt),false);assert.equal(launches.length,2);
       if(!passed){
         // A complete pre-upgrade attempt has the original test documents
         // and Git captures, without the new admission and setup records.
         for(const name of ['setup.json','tests-admission.json'])if(await exists(join(validation,name)))await rm(join(validation,name));
       }
       const gitCount=writes.length;
       await reopen();
       const pending=(await detail()).integrationValidation;
       assert.equal(pending.state,'receipt_pending');assert.equal(pending.outcome,state);
       const toolOut=join(validation,'tests','tool-0','stdout'),output=await readFile(toolOut);
       await writeFile(toolOut,Buffer.concat([output,Buffer.from(' changed capture')]));
       try{
         assert.equal((await detail()).integrationValidation.state,'pending_or_unknown');
         await post(testRoute,binding);assert.equal(await exists(receipt),false);
       }finally{await writeFile(toolOut,output);}
       correctionIssueEdit=' The exact Issue requirements changed.';
       try{assert.equal((await post(testRoute,binding)).status,503);assert.equal(await exists(receipt),false);}
       finally{correctionIssueEdit='';}
       if(passed){
         await writeFile(join(f.objects,'newer-upstream.md'),'Another upstream change.\n');
         await git(f.objects,['add','--','newer-upstream.md']);
         await git(f.objects,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','Advance fixture upstream again']);
         repository.defaultBranchRef.target.oid=await git(f.objects,['rev-parse','HEAD']);
         try{
           await get('/api/github/projects');
           assert.equal((await detail()).integrationValidation,null);
           assert.equal((await post(testRoute,binding)).status,503);assert.equal(await exists(receipt),false);
         }finally{repository.defaultBranchRef.target.oid=B;await get('/api/github/projects');}
       }
       const completed=await post(testRoute,binding);
       assert.equal(completed.value.state,state,JSON.stringify(completed));
       assert.equal(completed.value.H,test.sourceInput.sourceHead);assert.equal(completed.value.T,preview.value.tree);
       assert.equal(launches.length,2);assert.equal(writes.length,gitCount);
       assert.deepEqual(await readFile(testPath),raw);
       assert.deepEqual((await detail()).integrationValidation,completed.value);
       t.diagnostic(JSON.stringify({recovery:combinationRecovery,H:completed.value.H,T:completed.value.T,state,
         originalResultSha256:hash(raw),receiptSha256:hash(await readFile(receipt)),newDockerStarts:launches.length-2,newGitWrites:writes.length-gitCount}));
     }else{
       const entry=JSON.parse(await readFile(delivered.draft.catalog.path,'utf8')).entries[0],q=await QueueStore.open(entry.store);
       const authorization=q.issueImplementations().state(entry.id,delivered.draft.requestId).plan.authorization.test;q.close();
       const kind=combinationRecovery.startsWith('stop')?'stop':'revoke';
       const before=combinationRecovery.endsWith('before-start'),calls:string[]=[];
       const apply=()=>calls.push(changeCombinationAuthority({workRoot:config.root,store:entry.store,id,account,
         repository:{...repository,fullName:repository.full_name},kind,authorization}));
       const path=join(validation,'tests',before?'runtime/probe':'tool-0');
       let inside=false;
       const checkAction=AuthorityRecords.prototype.checkAction,run=DockerRuntime.prototype.run;
       const interceptCheck=t.mock.method(AuthorityRecords.prototype,'checkAction',function(this:AuthorityRecords,...args:Parameters<typeof checkAction>){
         const result=checkAction.apply(this,args);
         if(inside&&!before)apply();
         return result;
       });
       const interceptRun=t.mock.method(DockerRuntime.prototype,'run',function(this:DockerRuntime,options:Parameters<typeof run>[0]){
         if(options.directory!==path)return run.call(this,options);
         const gate=options.startGate!;
         return run.call(this,{...options,startGate:{...gate,start(effect,intent){
           if(before)apply();
           inside=true;try{gate.start!(effect,intent);}finally{inside=false;}
         }},async onSpawn(pid){
           if(!before&&calls[0]==='busy')apply();
           await options.onSpawn?.(pid);
         }});
       });
       try{await post(testRoute,binding);}
       finally{interceptCheck.mock.restore();interceptRun.mock.restore();}
       const record=JSON.parse(await readFile(join(path,'execution.json'),'utf8'));
       t.diagnostic(JSON.stringify({boundary:combinationRecovery,otherProcess:calls,dockerStarts:launches.length,
         phase:record.phase,cleanup:record.cleanup,clientPid:record.clientPid??null}));
       assert.deepEqual(calls,before?['committed']:['busy','committed']);
       assert.equal(launches.length,before?0:2);
       assert.equal(record.phase,before?'not_started':'finished');assert.equal(record.cleanup,'removed');
       assert.equal(typeof record.clientPid,before?'undefined':'number');
       if(!before){
         const result=JSON.parse(await readFile(join(validation,'tests','result.json'),'utf8'));
         assert.equal(result.passed,true);
       }
       await reopen();
       if(!before&&kind==='stop'){
         const stopped=await detail();
         assert.equal(stopped.draft.stopRequested,true);assert.equal(stopped.integrationValidation.state,'receipt_pending');
         assert.equal(stopped.integrationValidation.outcome,'tested');
       }
       await post(testRoute,binding);
       assert.equal(launches.length,before?0:2);
     }
     assert.deepEqual(await readFile(f.trace),model);assert.equal(ownerURLs.length,1);
   }finally{childProcess.spawn=spawn;syncBuiltinESMExports();}
   return;
 }
 if(fault?.startsWith('project-new-file')){
   const id=first.requestId,route='/api/project-work/'+id;
   assert.equal((await post(route+'/prepare',{goal:first.goal})).status,202);
   await wait(id,'prepared');
   const {draft,fileScopedProblem}=(await get(route)).value;
   const input=JSON.parse(await readFile(join(draft.preparation.directory,'input.json'),'utf8'));
   assert.equal(input.preparationVersion,5);
   assert.deepEqual(draft.preparation.proposal.allowedPaths,[]);
   assert.equal(fileScopedProblem,'project_work_observation_material_limit');
   const request={version:draft.version,proposalSha256:draft.preparation.proposalDigest};
   if(fault==='project-new-file-unreviewed'){
     const trace=await readFile(f.trace);
     const denied=await post(route+'/start',{...request,projectDevelopment:true});
     assert.equal(denied.status,503,JSON.stringify(denied.value));
     assert.equal(denied.value.error,'project_issue_review_acceptance_plan_required');
     assert.equal(ownerURLs.length,0);
     assert.equal((await get(route)).value.draft.catalog,null);
     assert.deepEqual(await readFile(f.trace),trace);
     existingPlan='\n\n## 用户视角验收计划\n- Verify the new file.';
     assert.equal((await post(route+'/prepare',{goal:first.goal})).status,202);
     await wait(id,'prepared');
     const next=(await get(route)).value.draft,after=await readFile(f.trace);
     const unreviewed=await post(route+'/start',{version:next.version,proposalSha256:next.preparation.proposalDigest,projectDevelopment:true});
     assert.equal(unreviewed.status,503);
     assert.equal(unreviewed.value.error,'project_issue_review_approval_pending');
     assert.equal(ownerURLs.length,0);
     assert.deepEqual(await readFile(f.trace),after);
     return;
   }
   await approveIssue(id);
   if(fault==='project-new-file-approval-first-send'||fault==='project-new-file-approval-catalog'){
     const workRoot=join(config.root,'works',id),review=(await readdir(workRoot)).find(name=>name.startsWith('issue-review-'))!;
     const capture=join(workRoot,review,'minimality','stdout.ndjson'),hidden=capture+'.fixture-hidden';
     const read=async()=>(await get(route)).value.draft;
     const poll=async<T,>(observe:()=>Promise<T>,ready:(value:T)=>unknown)=>{
       for(let i=0;i<1000;i++){
         const value=await observe();
         if(ready(value))return value;
         await new Promise(r=>setTimeout(r,25));
       }
       throw new Error('fixture_first_send_readback_timeout');
     };
     const start=()=>post(route+'/start',{...request,projectDevelopment:true});
     const initialInputs=(await readFile(f.trace,'utf8')).split('model-input').length-1;
     const holdAtCatalog=fault.endsWith('-catalog');
     const confirm=ProjectWorkStore.prototype.confirmDevelopment;
     const confirmHook=holdAtCatalog?t.mock.method(ProjectWorkStore.prototype,'confirmDevelopment',function(this:ProjectWorkStore,...args:Parameters<typeof confirm>){
       const result=confirm.apply(this,args);
       fsSync.renameSync(capture,hidden);
       return result;
     }):undefined;
     const beginHook=holdAtCatalog?undefined:t.mock.method(IssueImplementationControls.prototype,'begin',async (_source:string,requestId:string)=>
       ({id:requestId,controllerActive:false,registrationIsNotExecution:true}));
     try{
       assert.equal((await start()).value.waitingForOwner,true);
       const token=new URL(ownerURLs.at(-1)!).hash.slice(1);
       const approved=await fetch(url.origin+'/api/project-owner/approve',{method:'POST',headers:{Authorization:'Owner '+token,Origin:url.origin,'Content-Type':'application/json'},body:'{}'});
       assert.equal(approved.status,202,await approved.text());
       const registered=await poll(read,item=>holdAtCatalog?item.problem||item.catalog:item.catalog);
       if(holdAtCatalog){
         assert.equal(registered.problem,'project_issue_review_approval_pending');
         assert.equal(registered.catalog,null);
         assert.equal(await exists(join(workRoot,'version-1','implementation.json')),false);
         assert.equal((await readFile(f.trace,'utf8')).split('model-input').length-1,initialInputs);
       }else{
         const status=async()=>((await get('/api/implementation')).value.entries.find((e:any)=>e.id===registered.source)?.requests??[]).find((r:any)=>r.id===registered.requestId);
         await poll(status,item=>item?.phase==='prepared'&&!item.controllerActive);
         beginHook!.mock.restore();
         await rename(capture,hidden);
         assert.equal((await start()).value.error,'project_issue_review_approval_pending');
         const direct=()=>post('/api/implementation/'+registered.source+'/start',{requestId:registered.requestId});
         assert.equal((await direct()).status,202);
         const blocked=await poll(status,item=>item&&!item.controllerActive&&(item.reason||item.status));
         assert.equal(blocked.reason,'project_issue_review_approval_pending');
         assert.equal((await readFile(f.trace,'utf8')).split('model-input').length-1,initialInputs);
         await rename(hidden,capture);
         const turn=BoundedCodexSession.prototype.turn;
         const late=t.mock.method(BoundedCodexSession.prototype,'turn',async function(this:BoundedCodexSession,...args:Parameters<typeof turn>){
           // The common controller has validated the exchange and the
           // implementer has finished its handshake. Withdraw the raw evidence
           // before the actual native request is written.
           if(JSON.parse(args[0]).request?.id===registered.requestId)await rename(capture,hidden);
           return turn.apply(this,args);
         });
         try{
           assert.equal((await direct()).status,202);
           const ended=await poll(status,item=>item?.phase==='active_or_unknown'&&!item.controllerActive);
           assert.equal(ended.reason,'project_issue_review_approval_pending');
           const catalog=JSON.parse(await readFile(registered.catalog.path,'utf8')).entries[0],queue=await QueueStore.open(catalog.store);
           try{
             const original=queue.issueImplementations().state(registered.source,registered.requestId);
             assert.equal(original.plan.request.issueReviewSha256,catalog.issueReviewSha256);
             const wire=await readFile(join(original.plan.operationRoot,'implementer/stdin.ndjson'),'utf8');
             assert.equal(wire.includes('turn/start'),false);
           }finally{queue.close();}
           assert.equal((await readFile(f.trace,'utf8')).split('model-input').length-1,initialInputs);
         }finally{late.mock.restore();}
         await rename(hidden,capture);
         assert.equal((await post(route+'/continue-first-input',{requestId:registered.requestId})).status,202);
         await wait(id,'delivered');
         assert.equal((await direct()).status,202);
       }
     }finally{
       confirmHook?.mock.restore();
       if(await exists(hidden))await rename(hidden,capture);
     }
     if(holdAtCatalog){
       assert.equal((await start()).status,202);
       await wait(id,'delivered');
     }
     assert.equal((await readFile(f.trace,'utf8')).split('model-input').length-1,initialInputs+1);
     assert.equal(ownerURLs.length,1);
     return;
   }
   assert.equal((await post(route+'/start',request)).value.error,'project_work_observation_material_limit');
   assert.equal(ownerURLs.length,0);
   assert.equal((await post(route+'/start',{...request,projectDevelopment:true})).value.waitingForOwner,true);
   const token=new URL(ownerURLs[0]!).hash.slice(1);
   assert.equal((await fetch(url.origin+'/api/project-owner/approve',{method:'POST',
     headers:{Authorization:'Owner '+token,Origin:url.origin,'Content-Type':'application/json'},body:'{}'})).status,202);
   await wait(id,'delivered');
   const done=(await get(route)).value,report=done.execution.reports[0];
   assert.deepEqual(report.changed,['src/standalone.mjs']);
   assert.equal(report.tests.passed,true);
   assert.notEqual(report.H1,H);
   assert.equal(await git(f.objects,['diff','--name-only',H,report.H1]),'src/standalone.mjs');
   return;
 }
 if(issueRevisionCase){
   const poll=async<T>(read:()=>Promise<T>,done:(value:T)=>boolean)=>{
     for(let i=0;i<1000;i++){const value=await read();if(done(value))return value;await new Promise(r=>setTimeout(r,25));}
     assert.fail('fixture_issue_revision_timeout');
   };
   const openIssue=(newWork:boolean,issueProposalId?:string,issueNumber=204)=>post('/api/project-work/create',{
     ...first,requestId:randomUUID(),conversationId:randomUUID(),issueNumber,newWork,...(issueProposalId?{issueProposalId}:{})});
   const turnInputs=async(directory:string,peer=false)=>{
     const frames=(await readFile(join(directory,'stdin.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line));
     return frames.filter(frame=>frame.method===(peer?'session/prompt':'turn/start'))
       .map(frame=>JSON.parse(peer?frame.params.prompt[0].text:frame.params.input[0].text));
   };
   const prepare=async(id:string)=>{assert.equal((await post('/api/project-work/'+id+'/prepare',{goal:first.goal})).status,202);await wait(id,'prepared');};
   const read=async(id:string)=>(await get('/api/project-work/'+id)).value;
   const start=async(id:string)=>{
     const {draft}=await read(id);return post('/api/project-work/'+id+'/start',{version:draft.version,proposalSha256:draft.preparation.proposalDigest});
   };
   const approve=async()=>{
     const token=new URL(ownerURLs.at(-1)!).hash.slice(1);
     const response=await fetch(url.origin+'/api/project-owner/approve',{method:'POST',
       headers:{Authorization:'Owner '+token,Origin:url.origin,'Content-Type':'application/json'},body:'{}'});
     assert.equal(response.status,202,await response.text());
   };
   if(fault==='issue-revision'){
     const abandonedId=randomUUID();
     assert.equal((await post('/api/project-work/draft-issue',{requestId:abandonedId,goal:'Abandoned draft remains available'})).status,202);
     await poll(async()=>(await get('/api/project-work')).value.issueProposal,value=>value?.requestId===abandonedId&&value.state==='ready');
     assert.equal((await post('/api/project-work/issue-publication',{requestId:abandonedId})).status,200);
     unrelatedIssueCreatedAt=new Date().toISOString();
     assert.equal((await openIssue(false,undefined,205)).value.error,'project_issue_proposal_association_required');
     assert.equal((await post('/api/project-work/abandon-issue-publication',{requestId:abandonedId})).status,200);
     const abandoned=(await get('/api/project-work')).value.issueProposal;
     assert.equal(abandoned.publicationAbandoned,true);assert.equal(abandoned.publicationPending,false);
     assert.equal(abandoned.goal,'Abandoned draft remains available');
     const unrelated=await openIssue(false,undefined,205);
     assert.equal(unrelated.status,200);assert.equal(unrelated.value.issueReviewRequired,undefined);
   }
   const proposalId=randomUUID(),originalGoal=linkedRevisionRecovery?first.goal:'Preserve an existing download link across a restart as well as the fallback.';
   let marked='',initial:string,proposed:any;
   if(linkedRevisionRecovery){
     initial='The original requirement is optional fallback.\n\n## 用户视角验收计划与关闭条件\n- Open a blank label.';
   }else{
     assert.equal((await post('/api/project-work/draft-issue',{requestId:proposalId,goal:originalGoal})).status,202);
     proposed=await poll(async()=>(await get('/api/project-work')).value.issueProposal,value=>value?.state==='ready');
     const draftDirectory=join(config.root,'issue-drafts',hash(workProjectKey(scopedProject)),proposalId);
     const worktrees=[];
     for(const stage of ['author','plan']){
       const native=join(draftDirectory,stage);
       const input=(await readFile(join(native,'stdin.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line));
       const start=input.find(frame=>frame.method==='thread/start')!;
       const [sent]=await turnInputs(native);
       assert.equal(start.params.baseInstructions,undefined);
       assert.equal(start.params.dynamicTools,undefined);
       assert.equal(start.params.sandbox,undefined);
       assert.equal(sent.rolePolicy.source,'adopted_workflow');
       assert.equal(await git(start.params.cwd,['rev-parse','HEAD']),proposed.head);
       assert.equal(start.params.cwd,join(draftDirectory,stage+'-worktree'));
       worktrees.push(start.params.cwd);
     }
     assert.equal(new Set(worktrees).size,2);
     assert.notEqual(proposed.authorSession,proposed.plannerSession);
     const marker='<!-- tongxu-issue-proposal:'+proposalId+' -->';
     marked=proposed.body+'\n\n'+marker;
     initial=fault==='issue-revision-legacy'?marked:marked.replace(marker,'Check the saved fallback when reopening.');
     if(fault==='issue-revision'||hiddenIssueBlockers||stopBeforePatch)assert.equal((await post('/api/project-work/issue-publication',{requestId:proposalId})).status,200);
   }
   publishedIssueCreatedAt=new Date().toISOString();
   publishedIssueBody=initial;
   let legacyId:string|undefined;
   if(fault==='issue-revision-legacy'){
     const legacy=await ProjectWorkStore.open(config.root);
     try{
       legacyId=randomUUID();
       const at=new Date().toISOString();
       legacy.create({account,repository:{id:1,nodeId:'R_FIRST',fullName:'fixture/reception'}} as any,{
         id:legacyId,conversationId:randomUUID(),issue:{number:204,title:'Older marked Issue',body:marked,bodySha256:hash(marked),
           url:'https://github.com/fixture/reception/issues/204',defaultHead:H},goal:'',issueReviewRequired:true,
         createdAt:at,updatedAt:at,revision:0,version:0,requestId:randomUUID(),stage:'draft',problem:null,events:[]
       });
     }finally{legacy.close();}
   }else if(!linkedRevisionRecovery){
     assert.equal((await openIssue(false)).value.error,'project_issue_proposal_association_required');
     assert.equal((await openIssue(false,proposalId,203)).value.error,'project_issue_proposal_association_changed');
     assert.equal((await openIssue(false,randomUUID())).value.error,'project_issue_proposal_association_changed');
   }
   const attached=await openIssue(false,legacyId||linkedRevisionRecovery?undefined:proposalId);
   if(legacyId)assert.equal(attached.value.id,legacyId);
   assert.equal(attached.status,200,JSON.stringify(attached.value));
   const original=attached.value,id=original.id,route='/api/project-work/'+id;
   assert.equal(original.issueReviewRequired,linkedRevisionRecovery?undefined:true);
   const shared=(await openIssue(true)).value;
   assert.notEqual(shared.id,id);
   if(!legacyId&&!stopBeforePatch&&!linkedRevisionRecovery)await prepare(id);
   const before=await read(id),i0={issueBodySha256:hash(initial)};
   assert.equal((await post('/api/ai-settings/scan',{})).status,200);
   assert.equal((await post('/api/ai-settings/role',{revision:0,role:'verifier_impact',
     choice:{providerId:hash(issuePeer!.binary),model:'fixture/model-next',effort:'future-depth'}})).status,200);

   let release!:()=>void,waiting=false;
   const hold=new Promise<void>(resolve=>{release=resolve;});
   const nativeTurn=BoundedCodexSession.prototype.turn;
   const gate=t.mock.method(BoundedCodexSession.prototype,'turn',async function(this:BoundedCodexSession,...args:Parameters<BoundedCodexSession['turn']>){
     const input=JSON.parse(args[0]);
     if(!waiting&&input.material?.issue.bodySha256===i0.issueBodySha256&&input.peer===null){waiting=true;await hold;}
     return nativeTurn.apply(this,args);
   });
   let reviewDirectory:string,originalRequest:Buffer;
   try{
     assert.equal((await post(route+'/review-issue',i0)).status,202);
     await poll(async()=>waiting,Boolean);
     const worksRoot=join(config.root,'works',id);
     reviewDirectory=join(worksRoot,(await readdir(worksRoot)).find(name=>name.startsWith('issue-review-'))!);
     originalRequest=await readFile(join(reviewDirectory,'request.json'));
     if(!linkedRevisionRecovery)assert.equal((await read(shared.id)).issueReview.state,'running');
     const stopBaseline=(await read(id)).draft.stopRequested;
     const stopped=await post('/api/project-work/'+shared.id+'/stop',{});
     assert.equal(stopped.value.stopRequested,true);
     assert.equal((await read(id)).draft.stopRequested,stopBaseline);
     assert.deepEqual(await readFile(join(reviewDirectory,'request.json')),originalRequest);
   }finally{release();gate.mock.restore();}
   const blocked=await poll(()=>read(id),value=>value.issueReview?.state==='returned');
   assert.equal(blocked.issueReview.approved,false);
   assert.equal(blocked.issueReview.correctness.exchanged.verdict,hiddenIssueBlockers?'PASS':'REWORK_REQUIRED');
   assert.equal(blocked.issueReview.minimality.exchanged.verdict,bothIssueRework?'REWORK_REQUIRED':'PASS');
   if(carryIssueBlockers)assert.deepEqual(blocked.issueReview.unresolvedFindings?.map((item:any)=>item.id),['correctness:missing-fallback','correctness:saved-link',...(bothIssueRework?['minimality:independent-review']:[])]);

   const reviewWire=await readFile(join(reviewDirectory,'correctness','stdin.ndjson'));
   for(const inputs of [await turnInputs(join(reviewDirectory,'correctness')),await turnInputs(join(reviewDirectory,'minimality'),true)]){
     assert.equal(inputs.length,2);
     for(const {material} of inputs){
       assert.equal(material.goal,originalGoal);
       if(linkedRevisionRecovery){assert.equal(material.association,undefined);continue;}
       assert.equal(material.association.proposalId,proposalId);
       assert.equal(material.association.issueId,1204);
       assert.equal(material.association.proposalBodySha256,proposed.bodySha256);
       assert.equal(material.association.observedBodySha256,hash(initial));
       assert.equal(material.association.originalGoalSha256,hash(originalGoal));
     }
   }
   publishedIssueTitle='A title correction does not change the fixed review input';
   const renamed=(await openIssue(true)).value;
   assert.equal(renamed.issue.title,publishedIssueTitle);
   if(!linkedRevisionRecovery)assert.equal((await read(renamed.id)).issueReview.state,'returned');
   assert.equal((await post('/api/project-work/'+renamed.id+'/review-issue',i0)).value.correctness.sessionId,blocked.issueReview.correctness.sessionId);
   assert.deepEqual(await readFile(join(reviewDirectory,'correctness','stdin.ndjson')),reviewWire);
   if(!stopBeforePatch&&!linkedRevisionRecovery){
     publishedIssueBody=initial+'\nA new acceptance condition entered on GitHub.';
     const edited=(await openIssue(true)).value;
     assert.notEqual(edited.id,id);assert.equal(edited.issueReviewRequired,true);
     await prepare(edited.id);
     assert.equal((await start(edited.id)).value.error,'project_issue_review_approval_pending');
     assert.equal(ownerURLs.length,0);

   }
   publishedIssueBody=initial;
   const writer=linkedRevisionRecovery?renamed.id:id,writeRoute='/api/project-work/'+writer;
   if(linkedRevisionRecovery)assert.equal((await read(writer)).draft.issueReviewSourceWork,id);
   assert.equal((await post(writeRoute+'/revise-issue',i0)).status,202);
   const author=await poll(()=>read(writer),value=>value.issueRevision?.state==='ready');
   assert.match(author.issueRevision.body,/I1: assert/);
   const [authorInput]=await turnInputs(join(reviewDirectory+'-revision','author'));
   assert.equal(authorInput.material.goal,originalGoal);
   if(linkedRevisionRecovery)assert.equal(authorInput.material.association,undefined);
   else assert.equal(authorInput.material.association.proposalId,proposalId);
   assert.deepEqual(authorInput.correctness,blocked.issueReview.correctness.exchanged);
   assert.deepEqual(authorInput.minimality,blocked.issueReview.minimality.exchanged);
   assert.deepEqual(authorInput.unresolvedFindings,blocked.issueReview.unresolvedFindings);
   if(legacyId)return;
   const publish={...i0,proposalSha256:author.issueRevision.bodySha256};
   assert.equal((await post(writeRoute+'/publish-issue-revision',{...publish,proposalSha256:'0'.repeat(64)})).status,503);
   assert.equal(await exists(originals+'.patches'),false);
   assert.equal((await post(writeRoute+'/publish-issue-revision',publish)).value.waitingForOwner,true);
   assert.equal(await exists(originals+'.patches'),false);
   const revisionDirectory=reviewDirectory+'-revision';
   if(stopBeforePatch){
     let reached=false,releaseRead!:()=>void;
     const release=new Promise<void>(resolve=>{releaseRead=resolve;});
     holdFinalRevisionRead={directory:revisionDirectory,entered:()=>{reached=true;},release};
     try{
       await approve();
       await poll(async()=>reached,Boolean);
       assert.equal((await post(route+'/stop',{})).value.stopRequested,true);
     }finally{releaseRead();}
     await poll(()=>read(id),value=>!!value.issueRevisionCloseout);
     const originalIntent=await readFile(join(revisionDirectory,'publish-intent.json'));
     assert.equal(await exists(join(revisionDirectory,'publish-dispatch.json')),false);
     assert.equal(await exists(originals+'.patches'),false);
     const thirdBody='A maintainer independently edited the same Issue.\n\n## 用户视角验收计划\n- Use the current body.';
     if(thirdBodyAfterStop){
       assert.notEqual(hash(thirdBody),publish.issueBodySha256);
       assert.notEqual(hash(thirdBody),publish.proposalSha256);
       await writeFile(originals+'.issue204',thirdBody);
     }
     await app.close();
     app=await startWorkbench(planPath,undefined,dependencies);url=new URL(app.url);
     headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};await get('/api/github/projects');
     assert.equal((await openIssue(true)).value.error,'project_issue_revision_publication_pending');
     assert.equal((await read(id)).draft.stopRequested,true);
     assert.deepEqual((await read(id)).issueRevisionCloseout,publish);
     const closed=await post(route+'/close-unsent-issue-revision',publish);
     assert.equal(closed.status,200,JSON.stringify(closed.value));
     assert.equal(closed.value.closedUnsent,true);
     const stopped=await read(id);
     assert.equal(stopped.draft.stopRequested,true);
     assert.equal(stopped.issueRevisionCloseout,null);
     assert.equal(stopped.draft.events.at(-1).kind,'issue_revision_closed_unsent');
     assert.equal(stopped.draft.issue.bodySha256,publish.issueBodySha256);
     assert.equal(JSON.parse(stopped.draft.events.at(-1).detail).evidence.issue.bodySha256,
       thirdBodyAfterStop?hash(thirdBody):publish.issueBodySha256);
     assert.deepEqual(await readFile(join(revisionDirectory,'publish-intent.json')),originalIntent);
     const successor=await openIssue(true);
     assert.equal(successor.status,200,JSON.stringify(successor.value));
     assert.notEqual(successor.value.id,id);
     const next='/api/project-work/'+successor.value.id;
     if(thirdBodyAfterStop){
       assert.equal(successor.value.issue.body,thirdBody);
       assert.equal(successor.value.issue.bodySha256,hash(thirdBody));
       assert.equal((await post(route+'/close-unsent-issue-revision',publish)).status,503);
       assert.equal((await post(next+'/publish-issue-revision',publish)).status,503);
       assert.equal(await exists(originals+'.patches'),false);
       assert.equal(await exists(join(revisionDirectory,'publish-dispatch.json')),false);
       return;
     }
     assert.equal((await post(next+'/publish-issue-revision',publish)).value.waitingForOwner,true);
     await approve();
     await poll(()=>read(successor.value.id),value=>value.draft.issue.bodySha256===publish.proposalSha256);
     assert.equal(await readFile(originals+'.patches','utf8'),'1\n');
     assert.equal((await post(next+'/publish-issue-revision',publish)).status,503);
     assert.equal(await readFile(originals+'.patches','utf8'),'1\n');
     assert.deepEqual(await readFile(join(revisionDirectory,'publish-intent.json')),originalIntent);
     return;
   }
   failFinalRevisionRead=revisionDirectory;
   await approve();
   await poll(()=>read(writer),value=>value.draft.problem==='github_service_unavailable');
   const originalIntent=await readFile(join(revisionDirectory,'publish-intent.json'));
   assert.equal(await exists(join(revisionDirectory,'publish-dispatch.json')),false);
   assert.equal(await exists(originals+'.patches'),false);
   const [failedAttempt]=(await readdir(revisionDirectory)).filter(name=>name.startsWith('publish-attempt-'));
   assert.ok(failedAttempt);
   assert.deepEqual(JSON.parse(await readFile(join(revisionDirectory,failedAttempt,'final-read.json'),'utf8')),
     {state:'read_failed',reason:'github_service_unavailable'});
   assert.equal((await post(writeRoute+'/publish-issue-revision',publish)).value.waitingForOwner,true);

   const finish=ProjectWorkStore.prototype.finishIssueRevision;
   const crash=t.mock.method(ProjectWorkStore.prototype,'finishIssueRevision',function(this:ProjectWorkStore,...args:Parameters<ProjectWorkStore['finishIssueRevision']>){
     assert.notEqual(finish,undefined);
     throw Error('fixture_exit_after_patch_before_link');
   });
   try{
     await approve();
     await poll(()=>read(writer),value=>value.draft.problem==='fixture_exit_after_patch_before_link');
     assert.equal((await read(writer)).draft.issue.bodySha256,i0.issueBodySha256);
     assert.equal(await readFile(originals+'.patches','utf8'),'1\n');
     assert.deepEqual(await readFile(join(revisionDirectory,'publish-intent.json')),originalIntent);
     assert.equal(JSON.parse(await readFile(join(revisionDirectory,'publish-dispatch.json'),'utf8')).state,'dispatch_possible');
   }finally{crash.mock.restore();}
   await app.close();
   app=await startWorkbench(planPath,undefined,dependencies);url=new URL(app.url);
   headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};await get('/api/github/projects');
   const savedI1=await readFile(originals+'.issue204');
   await writeFile(originals+'.issue204',initial+'\nAn unrelated edit.');
   try{assert.equal((await openIssue(true)).value.error,'project_issue_revision_publication_pending');}
   finally{await writeFile(originals+'.issue204',savedI1);}
   const reviewRequest=join(reviewDirectory,'request.json');
   await rename(reviewRequest,reviewRequest+'.fixture');
   try{assert.equal((await openIssue(true)).status,503);}
   finally{await rename(reviewRequest+'.fixture',reviewRequest);}
   if(linkedRevisionRecovery){
     const newGoal='Use a separate local goal for the next preparation.';
     const requested=await post(writeRoute+'/prepare',{goal:newGoal});
     assert.equal(requested.status,202,JSON.stringify(requested.value));
     const recovered=await poll(()=>read(writer),value=>!value.active&&
       (value.draft.issue.bodySha256===publish.proposalSha256||value.draft.problem==='project_issue_revision_original_changed'));
     assert.equal(recovered.draft.issue.bodySha256,publish.proposalSha256,JSON.stringify(recovered.draft.problem));
     assert.equal(recovered.draft.goal,newGoal);
     assert.equal(recovered.draft.issueReviewSourceWork,id);
     assert.deepEqual(recovered.draft.issueRevisions.at(-1).unresolvedFindings,authorInput.unresolvedFindings);
     assert.equal(await readFile(originals+'.patches','utf8'),'1\n');
     assert.deepEqual(await readFile(join(reviewDirectory,'request.json')),originalRequest);
     assert.deepEqual(await readFile(join(reviewDirectory,'correctness','stdin.ndjson')),reviewWire);
     assert.equal((await post(writeRoute+'/review-issue',{issueBodySha256:publish.proposalSha256})).status,202);
     const i1=await poll(()=>read(writer),value=>value.issueReview?.state==='returned');
     assert.equal(i1.issueReview.approved,true);
     assert.equal(i1.issueReview.issueBodySha256,publish.proposalSha256);
     const ownRoot=join(config.root,'works',writer);
     const nextReview=join(ownRoot,(await readdir(ownRoot)).find(name=>name.startsWith('issue-review-'))!);
     for(const [seat,peer] of [['correctness',false],['minimality',true]] as const){
       const [next]=await turnInputs(join(nextReview,seat),peer);
       assert.equal(next.material.goal,newGoal);
       assert.deepEqual(next.material.revision.unresolvedFindings,authorInput.unresolvedFindings);
     }
     return;
   }
   const recovered=await openIssue(true);
   assert.equal(recovered.status,200,JSON.stringify(recovered.value));
   assert.equal(recovered.value.issue.bodySha256,publish.proposalSha256);
   assert.equal((await read(recovered.value.id)).issueReview,null);
   const revised=await read(id);
   assert.deepEqual(revised.draft.issueRevisions.at(-1).unresolvedFindings,authorInput.unresolvedFindings);
   assert.equal(revised.draft.issue.body,await readFile(originals+'.issue204','utf8'));
   assert.equal(await readFile(originals+'.patches','utf8'),'1\n');
   assert.equal(revised.issueReview,null);
   assert.equal((await start(id)).value.error,'project_issue_review_approval_pending');
   assert.equal((await post(route+'/review-issue',i0)).status,503);
   assert.equal((await post('/api/project-work/'+recovered.value.id+'/review-issue',{issueBodySha256:publish.proposalSha256})).status,202);
   const approved=await poll(()=>read(id),value=>value.issueReview?.state==='returned');
   assert.equal(approved.issueReview.approved,true);
   assert.equal(approved.issueReview.issueBodySha256,publish.proposalSha256);
   for(const reviewer of ['correctness','minimality']){
     assert.equal(approved.issueReview[reviewer].exchanged.verdict,'PASS');
     assert.notEqual(approved.issueReview[reviewer].exchanged.reviewedInputSha256,blocked.issueReview[reviewer].exchanged.reviewedInputSha256);
   }
   assert.equal((await start(id)).value.error,'project_work_source_changed_prepare_again');
   assert.equal((await read(id)).draft.preparation.captureSha256,before.draft.preparation.captureSha256);
   await prepare(id);
   assert.equal((await start(id)).value.waitingForOwner,true);await approve();await wait(id,'delivered');
   const delivered=await read(id),entry=JSON.parse(await readFile(delivered.draft.catalog.path,'utf8')).entries[0];
   assert.equal(entry.approvedIssues[0].bodySha256,publish.proposalSha256);
   assert.equal(delivered.execution.reports[0].tests.passed,true);
   assert.deepEqual(await readFile(join(reviewDirectory,'correctness','stdin.ndjson')),reviewWire);
   assert.deepEqual(await readFile(join(reviewDirectory,'request.json')),originalRequest);
   assert.equal(await readFile(originals+'.patches','utf8'),'1\n');
   return;
 }
 if(fault==='workflow-default'||fault==='workflow-same-issue'){
   const sameIssue=fault==='workflow-same-issue';
   const {AISettings}=await import('../../src/ai-settings.js');
   const {firstCodingWorkflowRevision}=await import('../../src/coding-workflow-source.js');
   const {upstreamRevision}=await import('../../src/role-prompts.js');
   let active=false;
   t.mock.method(AISettings.prototype,'workflowRevision',()=>active?firstCodingWorkflowRevision:upstreamRevision);
   const old=first.requestId,detail=async(id:string)=>(await get('/api/project-work/'+id)).value.draft;
   assert.equal((await post('/api/project-work/'+old+'/prepare',{goal:first.goal})).status,202);
   await wait(old,'prepared');
   const before=await detail(old),oldBytes=await readFile(join(before.preparation.directory,'input.json'));
   assert.equal(JSON.parse(oldBytes.toString()).preparationVersion,4);
   assert.equal(before.preparation.workflowActive,undefined);
   active=true;
   const next={...first,requestId:randomUUID(),conversationId:randomUUID(),...(sameIssue?{newWork:true}:{issueNumber:202})};
   assert.equal((await post('/api/project-work/create',next)).status,200);
   assert.equal((await post('/api/project-work/'+next.requestId+'/prepare',{goal:next.goal})).status,202);
   await wait(next.requestId,'prepared');
   const fresh=await detail(next.requestId),payload=JSON.parse(await readFile(join(fresh.preparation.directory,'input.json'),'utf8'));
   assert.equal(payload.preparationVersion,5);
   assert.equal(fresh.preparation.workflowActive,true);
   assert.equal(fresh.preparation.workflowPrompt.revision,firstCodingWorkflowRevision);
   assert.deepEqual(await readFile(join((await detail(old)).preparation.directory,'input.json')),oldBytes);
   assert.deepEqual((await get('/api/project-work/'+old)).value.preparationModes,{files:true,project:false});
   assert.equal((await get('/api/project-work/'+next.requestId)).value.preparationModes.project,true);
   const start=async(id:string,projectDevelopment:boolean)=>{
     const draft=await detail(id),body={version:draft.version,proposalSha256:draft.preparation.proposalDigest};
     return post('/api/project-work/'+id+'/start',{...body,...(projectDevelopment?{projectDevelopment:true}:{})});
   };
   const approve=async()=>{
     const token=new URL(ownerURLs.at(-1)!).hash.slice(1);
     const response=await fetch(url.origin+'/api/project-owner/approve',{method:'POST',
       headers:{Authorization:'Owner '+token,Origin:url.origin,'Content-Type':'application/json'},body:'{}'});
     assert.equal(response.status,202,await response.text());
   };
   const readDispatch=async(id:string)=>{
     const d=await detail(id),entry=JSON.parse(await readFile(d.catalog.path,'utf8')).entries[0];
     const q=await QueueStore.open(entry.store);
     try{
       const state=q.issueImplementations().state(entry.id,d.requestId),root=state.plan.operationRoot;
       const wire=(await readFile(join(root,'implementer/stdin.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line));
       return {request:state.plan.request,manifest:JSON.parse(await readFile(join(root,'input-manifest.json'),'utf8')),
         starts:wire.filter(m=>m.method==='thread/start'),turns:wire.filter(m=>m.method==='turn/start')};
     }finally{q.close();}
   };
   const beforeRefusal=await readFile(f.trace);
   let hidden: {path:string;retained:string}|undefined;
   if(sameIssue){
     assert.equal((await start(next.requestId,true)).value.error,'project_issue_review_approval_pending');
     const originalReview=await approveIssue(next.requestId);
     active=false;
     for(const goal of [next.goal,'Show the full receipt identifier in the ordinary view']){
       const work={...next,requestId:randomUUID(),conversationId:randomUUID(),goal};
       assert.equal((await post('/api/project-work/create',work)).status,200);
       const route='/api/project-work/'+work.requestId,initial=(await get(route)).value;
       assert.equal(initial.draft.issueReviewRequired,undefined);
       const requested=await post(route+'/review-issue',{issueBodySha256:initial.draft.issue.bodySha256});
       assert.equal(requested.status,202);
       const reviewed=await approveIssue(work.requestId);
       const same=goal===next.goal;
       assert.equal(reviewed.correctness.initial.reviewedInputSha256===originalReview.correctness.initial.reviewedInputSha256,same);
       assert.equal((await get(route)).value.draft.issueReviewSourceWork,next.requestId);
       assert.equal((await post(route+'/prepare',{goal})).status,202);
       await wait(work.requestId,'prepared');
       const unadopted=(await get(route)).value.draft.preparation;
       assert.equal(unadopted.preparationVersion,4);
       assert.equal(unadopted.workflowPrompt,undefined);
     }
     active=true;
     const root=join(config.root,'works',next.requestId),review=(await readdir(root)).find(name=>name.startsWith('issue-review-'))!;
     const path=join(root,review,'minimality','stdout.ndjson');
     hidden={path,retained:path+'.fixture-hidden'};
     await rename(hidden.path,hidden.retained);
   }
   const beforeOldStart=sameIssue?await readFile(f.trace):beforeRefusal;
   try{
   assert.deepEqual((await start(old,true)).value,{error:'project_work_workflow_migration_required'});
   assert.equal(ownerURLs.length,0);
   assert.deepEqual(await readFile(f.trace),beforeOldStart);
   assert.equal((await start(old,false)).value.waitingForOwner,true);await approve();await wait(old,'delivered');
   }finally{if(hidden)await rename(hidden.retained,hidden.path);}
   const legacy=await readDispatch(old),{assembleRolePrompt}=await import('../../src/role-prompts.js');
   assert.equal(legacy.request.workflowPrompt,undefined);
   assert.deepEqual(legacy.manifest.prompt,await assembleRolePrompt('implementer'));
   assert.equal(legacy.starts.length,1);assert.equal(legacy.turns.length,1);
   assert.equal(legacy.starts[0].params.baseInstructions,legacy.manifest.prompt.system);
   assert.equal(legacy.starts[0].params.dynamicTools.some((tool:any)=>tool.name==='tongxu_create_file'),false);
   await approveIssue(next.requestId);
   assert.equal((await start(next.requestId,true)).value.waitingForOwner,true);await approve();await wait(next.requestId,'delivered');
   const modern=await readDispatch(next.requestId),source=await readCodingWorkflowSource(),used=source.prompt('engineering_owner');
   assert.deepEqual(modern.request.workflowPrompt,used);assert.deepEqual(modern.manifest.prompt,used);
   assert.equal(modern.starts.length,1);assert.equal(modern.turns.length,1);
   assert.equal(modern.starts[0].params.baseInstructions,used.system);
   for(const name of ['tongxu_create_file','tongxu_delete_file','tongxu_rename_file'])
     assert.equal(modern.starts[0].params.dynamicTools.some((tool:any)=>tool.name===name),true);

   return;
 }
 if(fault==='project-development-failure'){
   const id=first.requestId,detail=async()=>(await get('/api/project-work/'+id)).value;
   const until=async<T>(read:()=>Promise<T>,done:(value:T)=>boolean)=>{
     for(let i=0;i<1800;i++){const value=await read();if(done(value))return value;await new Promise(r=>setTimeout(r,20));}
     const {draft,execution}=await detail();assert.fail(JSON.stringify([draft.problem,execution?.requests]));
   };
   assert.equal((await post('/api/project-work/'+id+'/prepare',{goal:first.goal})).status,202);
   await wait(id,'prepared');
   await approveIssue(id);
   const prepared=(await detail()).draft;
   assert.equal((await post('/api/project-work/'+id+'/start',{version:prepared.version,proposalSha256:prepared.preparation.proposalDigest,projectDevelopment:true})).value.waitingForOwner,true);
   const ownerHeaders={Authorization:'Owner '+new URL(ownerURLs[0]!).hash.slice(1),Origin:url.origin,'Content-Type':'application/json'};
   assert.equal((await fetch(url.origin+'/api/project-owner/approve',{method:'POST',headers:ownerHeaders,body:'{}'})).status,202);
   const failed=await until(detail,d=>d.validationFailure?.eligible===true);
   assert.equal(failed.validationFailure.tests.passed,false);
   assert.equal(failed.draft.delivery,null);
   assert.ok(failed.validationFailure.changed.includes('src/retained-marker.mjs'));
   const entry=JSON.parse(await readFile(failed.draft.catalog.path,'utf8')).entries[0],q=await QueueStore.open(entry.store);
   const prior=q.issueImplementations().state(entry.id,failed.draft.requestId);q.close();
   const originalCapture=await readFile(join(prior.validationFailure.nativeDirectory,'stdin.ndjson'));
   assert.equal(await git(prior.plan.workspace,['rev-parse','HEAD']),H);
   assert.equal(await exists(join(prior.plan.workspace,'src/retained-marker.mjs')),true);

   if(correctionBoundary==='issue-facts'||correctionBoundary==='shared-issue-facts'){
     const route='/api/project-work/'+id,originalBody=failed.draft.issue.body,originalDigest=failed.draft.issue.bodySha256;
     const workPage=async(work:string)=>(await get('/api/project-work/'+work)).value;
     const openSameIssue=async()=>{
       const work=randomUUID(),page='/api/project-work/'+work;
       const opened=await post('/api/project-work/create',{...first,requestId:work,conversationId:randomUUID(),newWork:true});
       assert.equal(opened.status,200,JSON.stringify(opened.value));
       assert.equal((await post(page+'/prepare',{goal:first.goal})).status,202);
       await wait(work,'prepared');await approveIssue(work);
       return {work,page,prepared:(await workPage(work)).draft};
     };
     const startPrepared=({page,prepared}:Awaited<ReturnType<typeof openSameIssue>>)=>
       post(page+'/start',{version:prepared.version,proposalSha256:prepared.preparation.proposalDigest,projectDevelopment:true});
     let sibling:Awaited<ReturnType<typeof openSameIssue>>|undefined,otherVersion:typeof sibling;
     let siblingFailure:any,siblingOriginal:any,siblingWire:Buffer|undefined;
     if(correctionBoundary==='shared-issue-facts'){
       sibling=await openSameIssue();
       assert.equal(sibling.prepared.issue.bodySha256,originalDigest);
       assert.equal((await startPrepared(sibling)).status,202);
       siblingFailure=await until(()=>workPage(sibling!.work),d=>d.validationFailure?.eligible===true);
       const siblingEntry=JSON.parse(await readFile(siblingFailure.draft.catalog.path,'utf8')).entries[0],reader=await QueueStore.open(siblingEntry.store);
       try{siblingOriginal=reader.issueImplementations().state(siblingEntry.id,siblingFailure.draft.requestId);}
       finally{reader.close();}
       assert.notEqual(siblingOriginal.operation,prior.operation);
       assert.notEqual(siblingOriginal.task,prior.task);
       assert.notEqual(siblingOriginal.plan.workspace,prior.plan.workspace);
       assert.equal(siblingOriginal.plan.request.issueReviewSha256,prior.plan.request.issueReviewSha256);
       siblingWire=await readFile(join(siblingOriginal.validationFailure.nativeDirectory,'stdin.ndjson'));
       correctionIssueEdit='\n- A separately reviewed version changes the key fallback expectation.';
       otherVersion=await openSameIssue();
       assert.notEqual(otherVersion.prepared.issue.bodySha256,originalDigest);
       correctionIssueEdit='';
     }
     const revise=await post(route+'/revise-issue',{issueBodySha256:originalDigest});
     assert.equal(revise.value.error,'project_issue_revision_rework_required');
     const before=await readFile(f.trace);
     const preview=await post(route+'/check-issue-facts',{});
     t.diagnostic(JSON.stringify({oldRevision:revise.status,oldReason:revise.value.error,check:preview.status,checkReason:preview.value.error??null}));
     assert.equal(preview.status,200,JSON.stringify(preview.value));
     assert.equal(preview.value.state,'awaiting_issue_update');
     assert.equal(preview.value.revision.fact.passed,false);
     assert.equal(preview.value.revision.fact.resultSha256,hash(canonical(prior.validationFailure.tests)));
     assert.equal(preview.value.revision.fact.tree,prior.validationFailure.tests.T);
     const appendix=preview.value.appendix,confirmed={bodySha256:hash(originalBody+appendix)};
     correctionIssueEdit=appendix+'\n- The expected default is now an empty string.';
     assert.equal((await post(route+'/check-issue-facts',{})).value.error,'project_issue_substantive_change_requires_review');
     assert.equal((await post(route+'/accept-issue-facts',{bodySha256:hash(originalBody+correctionIssueEdit)})).value.error,'project_issue_substantive_change_requires_review');
     assert.deepEqual(await readFile(f.trace),before);
     correctionIssueEdit=appendix;
     const ready=await post(route+'/check-issue-facts',{});
     assert.equal(ready.value.state,'ready');assert.equal(ready.value.revision.bodySha256,confirmed.bodySha256);
     assert.equal((await post(route+'/accept-issue-facts',{bodySha256:originalDigest})).value.error,'project_issue_facts_source_changed');
     const other=await fetch(url.origin+route+'/accept-issue-facts',{method:'POST',headers:{...headers,
       'x-tongxu-account':'999',Origin:url.origin,'Content-Type':'application/json'},body:canonical(confirmed)});
     assert.equal(other.status,503);
     assert.equal((await other.json() as {error:string}).error,'github_project_not_selected');
     const accepted=await post(route+'/accept-issue-facts',confirmed);
     assert.equal(accepted.status,200,JSON.stringify(accepted.value));
     assert.deepEqual((await post(route+'/accept-issue-facts',confirmed)).value,accepted.value);
     await app.close();app=await startWorkbench(planPath,undefined,dependencies);
     url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};await get('/api/github/projects');
     const restored=await detail();assert.equal(restored.draft.issue.body,originalBody);
     assert.deepEqual(restored.issueVersion,accepted.value.issueVersion);
     assert.equal(restored.draft.requestId,failed.draft.requestId);
     assert.deepEqual(await readFile(f.trace),before);
     if(sibling&&otherVersion){
       const siblingRead=await workPage(sibling.work),differentRead=await workPage(otherVersion.work);
       assert.ok(!siblingRead.draft.issueFacts?.length);
       assert.equal(siblingRead.draft.issue.body,originalBody);
       assert.equal(differentRead.issueReview.approved,true);
       assert.equal(differentRead.issueVersion??null,null);
       const blockedVersion=await startPrepared(otherVersion);
       assert.deepEqual([blockedVersion.status,blockedVersion.value.error],[503,'project_work_source_changed_prepare_again']);
       const correct=()=>post(sibling!.page+'/correct-validation',{requestId:siblingFailure.draft.requestId});
       correctionIssueEdit=appendix+'\n- The expected default is now an empty string.';
       assert.equal((await correct()).status,202);
       await until(()=>workPage(sibling!.work),value=>value.execution?.requests.some((r:any)=>
         r.id===siblingFailure.draft.requestId&&r.reason==='implementation_issue_source_changed'&&!r.controllerActive));
       assert.deepEqual(await readFile(f.trace),before);
       correctionIssueEdit=appendix;
       assert.equal((await correct()).status,202);
       const resumed=await until(()=>workPage(sibling!.work),value=>value.execution?.requests.some((r:any)=>
         r.id===siblingFailure.draft.requestId&&!r.controllerActive&&(r.status==='completed'||r.reason==='implementation_issue_source_changed')));
       const request=resumed.execution.requests.find((r:any)=>r.id===siblingFailure.draft.requestId);
       assert.equal(request.status,'completed','B must continue after A accepted the original facts: '+request.reason);
       assert.deepEqual(siblingRead.issueVersion,accepted.value.issueVersion);
       await wait(sibling.work,'delivered');
       const siblingEntry=JSON.parse(await readFile(siblingFailure.draft.catalog.path,'utf8')).entries[0],reader=await QueueStore.open(siblingEntry.store);
       try{
         const done=reader.issueImplementations().state(siblingEntry.id,siblingFailure.draft.requestId);
         assert.equal(done.operation,siblingOriginal.operation);assert.equal(done.task,siblingOriginal.task);
         assert.equal(done.requestSha256,siblingOriginal.requestSha256);
         assert.deepEqual(done.plan.request,siblingOriginal.plan.request);
         assert.equal(done.result.tests.testPlanSha256,siblingOriginal.validationFailure.tests.testPlanSha256);
         assert.equal(done.result.tests.passed,true);
         const corrected=(await readFile(join(done.validationCorrection.nativeDirectory,'stdin.ndjson'),'utf8')).trim().split('\n')
           .map(line=>JSON.parse(line)).filter(frame=>frame.method==='turn/start');
         assert.equal(corrected.length,1);
         const payload=JSON.parse(corrected[0].params.input[0].text);
         assert.deepEqual(payload.request,siblingOriginal.plan.request);
         assert.deepEqual(payload.failedTests,siblingOriginal.validationFailure.tests);
         t.diagnostic(JSON.stringify({factFrom:prior.operation,continuedOperation:done.operation,continuedTask:done.task,issue:originalDigest,
           observedIssue:confirmed.bodySha256,refusedIssue:differentRead.draft.issue.bodySha256,originalInput:hash(siblingWire!)}));
       }finally{reader.close();}
       assert.deepEqual(await readFile(join(siblingOriginal.validationFailure.nativeDirectory,'stdin.ndjson')),siblingWire);
     }
     assert.equal((await post(route+'/correct-validation',{requestId:failed.draft.requestId})).status,202);
     await wait(id,'delivered');
     const done=await detail(),readQueue=await QueueStore.open(entry.store);
     try{
       const current=readQueue.issueImplementations().state(entry.id,failed.draft.requestId);
       assert.equal(current.operation,prior.operation);assert.equal(current.requestSha256,prior.requestSha256);
       assert.equal(current.plan.request.issue.body,originalBody);assert.equal(current.result.status,'completed');
       assert.equal(current.result.tests.testPlanSha256,prior.validationFailure.tests.testPlanSha256);
       assert.ok(current.validationCorrection);
     }finally{readQueue.close();}
     assert.equal(done.issueVersion.observedBodySha256,confirmed.bodySha256);
     assert.deepEqual(await readFile(join(prior.validationFailure.nativeDirectory,'stdin.ndjson')),originalCapture);
     assert.equal(ownerURLs.length,1);
     const second=await post(route+'/check-issue-facts',{});assert.equal(second.value.state,'awaiting_issue_update');
     const nextAppendix=second.value.appendix;correctionIssueEdit=appendix+nextAppendix;
     assert.equal((await post(route+'/stop',{})).value.stopRequested,true);
     assert.equal((await post(route+'/accept-issue-facts',{bodySha256:hash(originalBody+correctionIssueEdit)})).value.error,'project_work_stopped');
     assert.deepEqual((await detail()).issueVersion,accepted.value.issueVersion);
     if(sibling){
       correctionIssueEdit=appendix;
       const next=await post(sibling.page+'/check-issue-facts',{});
       assert.equal(next.value.state,'awaiting_issue_update',JSON.stringify(next.value));
       assert.equal(next.value.revision.beforeSha256,confirmed.bodySha256);
       assert.equal(next.value.revision.fact.requestId,siblingFailure.draft.requestId);
       correctionIssueEdit+=next.value.appendix;
       const continued=await post(sibling.page+'/accept-issue-facts',{bodySha256:next.value.revision.bodySha256});
       assert.equal(continued.status,200,JSON.stringify(continued.value));
       assert.equal(continued.value.issueVersion.revisions.length,2);
       assert.deepEqual(continued.value.issueVersion.revisions[0],accepted.value.issueVersion.revisions[0]);
       assert.deepEqual((await detail()).issueVersion,continued.value.issueVersion);
     }
     return;
   }

   await app.close();app=await startWorkbench(planPath,undefined,dependencies);
   url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};
   await get('/api/github/projects');
   assert.equal((await detail()).validationFailure.eligible,true);
   const startSession=BoundedCodexSession.start;
   let failBootstrap=true;
   t.mock.method(BoundedCodexSession,'start',async(o:Parameters<typeof startSession>[0])=>{
     if(failBootstrap&&o.directory===join(prior.plan.operationRoot,'validation-correction/native')){
       failBootstrap=false;throw new Error('version_failed');
     }
     return startSession.call(BoundedCodexSession,o);
   });
   const oldLease=await readFile(join(prior.plan.workspace,'.git/tongxu-writer.json')),oldTrace=await readFile(f.trace);
   const correct=()=>post('/api/project-work/'+id+'/correct-validation',{requestId:failed.draft.requestId});
   assert.equal((await correct()).status,202);
   await until(detail,d=>d.execution.requests[0].reason==='version_failed'&&!d.execution.requests[0].controllerActive);
   assert.deepEqual(await readFile(join(prior.plan.workspace,'.git/tongxu-writer.json')),oldLease);
   assert.deepEqual(await readFile(f.trace),oldTrace);
   const bootstrap=join(prior.plan.operationRoot,'validation-correction/native-bootstrap-failure.json'),failureBytes=await readFile(bootstrap);
   const {refusedNative,refusedWire}=await refuseLateCorrection(prior,async()=>{
     assert.equal((await correct()).status,202);
   },async()=>(await detail()).execution.requests[0]);
   const complete=IssueImplementations.prototype.complete;
   let loseReceipt=true;
   t.mock.method(IssueImplementations.prototype,'complete',function(this:IssueImplementations,...args:Parameters<IssueImplementations['complete']>){
     if(loseReceipt&&args[1]===failed.draft.requestId&&args[2].validationCorrection){loseReceipt=false;throw Error('fixture_controller_lost_after_writer_release');}
     return complete.apply(this,args);
   });
   const continueResponse=await correct();
   assert.equal(continueResponse.status,202,JSON.stringify(continueResponse));
   const pending=await until(detail,d=>!loseReceipt&&d.validationRecovery);
   assert.equal(pending.draft.delivery,null);
   assert.equal(pending.validationRecovery.requestId,failed.draft.requestId);
   const beforeReadback=await readFile(f.trace);
   if(correctionBoundary==='cold-stopped-pass'||correctionBoundary==='cold-stopped-fail'){
     const route='/api/project-work/'+id,reconcile=route+'/reconcile-validation',requestId=failed.draft.requestId;
     const pass=correctionBoundary==='cold-stopped-pass',status=pass?'completed':'failed';
     const root=prior.plan.operationRoot,correction=join(root,'validation-correction');
     const resultPath=join(correction,'result.json'),bytes=await readFile(resultPath),saved=JSON.parse(bytes.toString());
     assert.equal(saved.status,status);assert.equal(saved.completeCapture,true);
     assert.deepEqual(pending.validationRecovery,{requestId,H:saved.H1,status});
     assert.equal(saved.tests.executionHealthy,true);assert.equal(saved.tests.passed,pass);
     const head=saved.H1??H;
     assert.equal(await git(prior.plan.workspace,['rev-parse','HEAD']),head);
     if(pass)assert.equal(await git(prior.plan.workspace,['rev-parse','HEAD^']),H);
     else assert.equal(saved.H1,null);
     const handoffs=(await readdir(correction)).filter(name=>/^handoff-[0-9a-f-]{36}-1\.json$/.test(name));
     assert.equal(handoffs.length,1);
     const {lease}=JSON.parse(await readFile(join(correction,handoffs[0]!), 'utf8'));
     const archive=join(root,'ownership-history',lease.generation),release=await readFile(archive+'-released.json');
     assert.deepEqual(JSON.parse(await readFile(archive+'-lock.json','utf8')),lease);
     assert.equal(JSON.parse(release.toString()).outcome,status);
     assert.equal(await exists(join(prior.plan.workspace,'.git/tongxu-writer.json')),false);
     const testResult=join(saved.testsDirectory,'result.json'),testBytes=await readFile(testResult);
     const checkout=await tree(prior.plan.workspace,true),reopen=async()=>{
       await app.close();app=await startWorkbench(planPath,undefined,dependencies);
       url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};await get('/api/github/projects');
     };
     const noDocker=t.mock.method(DockerRuntime.prototype,'run',()=>assert.fail('stopped correction readback started Docker'));
     const noModel=t.mock.method(BoundedCodexSession,'start',()=>assert.fail('stopped correction readback started a model'));
     const stop=await post(route+'/stop',{});
     assert.equal(stop.status,200);assert.equal(stop.value.stopRequested,true);
     await reopen();
     const stopped=await detail();
     assert.equal(stopped.draft.stopRequested,true);
     assert.equal(stopped.execution.requests[0].stopped,true);
     assert.equal(stopped.execution.requests[0].validationCorrectionRegistered,true);
     assert.deepEqual(stopped.validationRecovery,pending.validationRecovery);
     const queue=await QueueStore.open(entry.store);
     try{
       const read=()=>queue.issueImplementations().state(entry.id,requestId);
       const claim=queue.status().claims.find((row:any)=>row.operation===prior.operation);
       assert.ok(claim);
       assert.equal(read().result,null);
       await rename(testResult,testResult+'.fixture-missing');
       try{
         assert.equal((await detail()).validationRecovery,null);
         assert.equal((await post(reconcile,{requestId})).status,503);
         assert.equal(read().result,null);
         assert.deepEqual(queue.status().claims.find((row:any)=>row.operation===prior.operation),claim);
       }finally{await rename(testResult+'.fixture-missing',testResult);}
       assert.equal((await post(reconcile,{requestId:randomUUID()})).status,503);
       assert.equal((await post(route+'/correct-validation',{requestId})).status,503);
       assert.equal((await post(route+'/continue-first-input',{requestId})).status,503);
       assert.equal((await post(route+'/start',{version:prepared.version,proposalSha256:prepared.preparation.proposalDigest,projectDevelopment:true})).status,503);
       const restart=await post(route+'/restart-failure',{});
       assert.equal(restart.status,202);assert.equal(restart.value.registrationIsNotExecution,true);
       const refused=await until(detail,d=>d.draft.events.at(-1)?.kind==='action_failed');
       assert.equal(refused.draft.problem,'project_work_stopped');
       assert.equal(refused.draft.version,prepared.version);
       assert.ok(!refused.draft.restart);
       assert.equal(queue.issueImplementations().requests(entry.id).length,1);
       for(let time=0;time<2;time++){
         const response=await post(reconcile,{requestId});
         assert.equal(response.status,200,JSON.stringify(response.value));
         assert.equal(response.value.newModelInputs,0);
         assert.equal(response.value.status,status);
         assert.equal(response.value.stopped,true);
         await reopen();
       }
       assert.deepEqual(read().result,saved);
       assert.equal(queue.status().claims.some((row:any)=>row.operation===prior.operation),false);
       const closed=await detail(),report=closed.execution.reports[0];
       assert.equal(closed.draft.stopRequested,true);assert.equal(closed.validationRecovery,null);
       assert.equal(closed.draft.delivery,null);
       assert.equal(report.status,status);assert.equal(report.H1,saved.H1);
       assert.deepEqual(report.report,saved.report);
       assert.deepEqual(report.originalValidationFailure.report,failed.validationFailure.report);
       assert.equal(report.originalValidationFailure.tests.passed,false);
     }finally{queue.close();noDocker.mock.restore();noModel.mock.restore();}
     assert.equal(noDocker.mock.callCount(),0);assert.equal(noModel.mock.callCount(),0);
     assert.deepEqual(await readFile(resultPath),bytes);assert.deepEqual(await readFile(testResult),testBytes);
     assert.deepEqual(await readFile(archive+'-released.json'),release);
     assert.deepEqual(await readFile(join(prior.validationFailure.nativeDirectory,'stdin.ndjson')),originalCapture);
     assert.deepEqual(await readFile(f.trace),beforeReadback);
     assert.deepEqual(await tree(prior.plan.workspace,true),checkout);
     assert.equal(await git(prior.plan.workspace,['rev-parse','HEAD']),head);
     t.diagnostic(JSON.stringify({operation:prior.operation,requestId,status,H0:H,H1:saved.H1,
       exits:saved.tests.tools.map((tool:any)=>tool.exitCode),stopped:true,newModelInputs:0,newDockerRuns:0}));
     return;
   }
   await app.close();app=await startWorkbench(planPath,undefined,dependencies);
   url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};await get('/api/github/projects');
   assert.deepEqual((await detail()).validationRecovery,pending.validationRecovery);
   const reconcile='/api/project-work/'+id+'/reconcile-validation';
   assert.equal((await post(reconcile,{requestId:randomUUID()})).status,503);
   assert.equal((await post(reconcile,{requestId:failed.draft.requestId})).value.newModelInputs,0);
   assert.equal((await post(reconcile,{requestId:failed.draft.requestId})).value.newModelInputs,0);
   assert.deepEqual(await readFile(f.trace),beforeReadback);
   const receipt=(await detail()).resultStatus.receipt;
   assert.equal(receipt.H,pending.validationRecovery.H);
   assert.equal((await post('/api/project-work/'+id+'/receive',receipt)).status,200);
   const completed=await until(detail,d=>d.draft.delivery?.status==='received');
   assert.deepEqual(await readFile(bootstrap),failureBytes);
   assert.equal(completed.draft.requestId,failed.draft.requestId);
   assert.equal(completed.draft.version,failed.draft.version);
   const result=completed.execution.reports[0];
   assert.equal(result.tests.passed,true);
   assert.equal(result.originalValidationFailure.tests.passed,false);
   assert.equal(result.H1,completed.draft.delivery.H);
   assert.equal(await git(prior.plan.workspace,['rev-parse','HEAD^']),H);
   assert.equal(await git(prior.plan.workspace,['show',result.H1+':src/retained-marker.mjs']),'export const retained = true;');
   assert.deepEqual(await readFile(join(prior.validationFailure.nativeDirectory,'stdin.ndjson')),originalCapture);
   assert.equal(ownerURLs.length,1);
   assert.equal(JSON.parse(await readFile(originals,'utf8')).length,2);
   const store=await QueueStore.open(entry.store);
   const current=store.issueImplementations().state(entry.id,failed.draft.requestId);store.close();
   assert.equal(current.plan.workspace,prior.plan.workspace);
   assert.equal(current.operation,prior.operation);
   assert.deepEqual(await readFile(join(refusedNative,'stdin.ndjson')),refusedWire);
   const correctionWire=(await readFile(join(current.validationCorrection.nativeDirectory,'stdin.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line));
   assert.equal(correctionWire.filter(frame=>frame.method==='turn/start').length,1);
   assert.notEqual(current.result.sessionId,prior.validationFailure.sessionId);
   const target={source:entry.id,requestId:current.id,task:current.task,operation:current.operation,requestSha256:current.requestSha256};
   const controls=await IssueImplementationControls.load(failed.draft.catalog.path,failed.draft.catalog.sha256,entry.repository,
     async number=>({number,title:failed.draft.issue.title,body:failed.draft.issue.body,url:failed.draft.issue.url}),async()=>{});
   const proof=JSON.parse(canonical(await controls.ownerFeedbackProof(entry.store,target)));
   const {checkImplementationOwnerSnapshot,assertImplementationOwnerSourceSync}=await import('../../src/implementation-owner-feedback.js');
   const readOwnerEvidence=async()=>{
     const reopened=await QueueStore.open(entry.store);
     try{checkImplementationOwnerSnapshot(reopened.implementationOwnerSnapshot(target),proof);assertImplementationOwnerSourceSync(proof);}
     finally{reopened.close();}
   };
   await readOwnerEvidence();
   const originalWire=join(prior.validationFailure.nativeDirectory,'stdin.ndjson');
   try{
     await writeFile(originalWire,Buffer.concat([originalCapture,Buffer.from('\n')]));
     await assert.rejects(readOwnerEvidence(),/owner_feedback_original_capture_changed/);
     await assert.rejects(controls.ownerFeedbackProof(entry.store,target),/implementation_validation_original_changed/);
   }finally{await writeFile(originalWire,originalCapture);}
   await readOwnerEvidence();
   t.diagnostic(JSON.stringify({work:id,request:failed.draft.requestId,operation:current.operation,H0:H,H1:result.H1,
     failedSession:prior.validationFailure.sessionId,correctionSession:current.result.sessionId,retainedPath:'src/retained-marker.mjs'}));
   return;
 }
 if(fault==='project-development'){
   const a=first.requestId,b=randomUUID(),c=randomUUID();
   assert.equal((await post('/api/project-work/create',{...first,requestId:b,issueNumber:202})).status,200);
   assert.equal((await post('/api/project-work/create',{...first,requestId:c,issueNumber:203})).status,200);
   for(const id of [a,b,c]){
     assert.equal((await post('/api/project-work/'+id+'/prepare',{goal:first.goal})).status,202);
     await wait(id,'prepared');
     await approveIssue(id);
   }
   const detail=async(id:string)=>(await get('/api/project-work/'+id)).value;
   const start=async(id:string)=>{const {draft}=await detail(id);return post('/api/project-work/'+id+'/start',{version:draft.version,proposalSha256:draft.preparation.proposalDigest,projectDevelopment:true});};
   const reached=new Map<string,string>();
   const release=new Map<string,()=>void>();
   const gates=new Map([a,b,c].map(id=>[id,new Promise<void>(resolve=>release.set(id,resolve))]));
   let releaseSupplement=()=>{},releaseSharedDownload=()=>{};
   const waitForSupplement=new Promise<void>(resolve=>{releaseSupplement=resolve;});
   const call=RepairTools.prototype.call;
   t.mock.method(RepairTools.prototype,'call',async function(this:RepairTools,...args:Parameters<RepairTools['call']>){
     const result=await call.apply(this,args);
     const id=[a,b,c].find(id=>this.workspace.includes('/works/'+id+'/'));
     if(id&&args[0].tool==='tongxu_run_tests'){
       if(this.workspace.includes('/executions/supplement-'))await waitForSupplement;
       else{reached.set(id,this.workspace);await gates.get(id);}
     }
     return result;
   });
   const until=async<T>(read:()=>Promise<T>,done:(value:T)=>boolean)=>{
     const deadline=Date.now()+240000;
     while(Date.now()<deadline){const value=await read();if(done(value))return value;await new Promise(r=>setTimeout(r,publishedRecovery?250:70));}
     const describe=async(id:string)=>{const {draft,execution}=await detail(id);return {stage:draft.stage,problem:draft.problem,requests:execution?.requests.map((r:any)=>({phase:r.phase,reason:r.reason}))};};
     assert.fail(JSON.stringify({a:await describe(a),b:await describe(b),c:await describe(c)}));
   };
   try{
     const approval=await start(a);assert.equal(approval.status,202);assert.equal(approval.value.waitingForOwner,true);
     const ownerHeaders={Authorization:'Owner '+new URL(ownerURLs[0]!).hash.slice(1),Origin:url.origin,'Content-Type':'application/json'};
     const preview=await fetch(url.origin+'/api/project-owner',{headers:ownerHeaders}).then(r=>r.json()) as any;
     assert.equal(preview.preview.projectDevelopment,true);
     assert.equal((await fetch(url.origin+'/api/project-owner/approve',{method:'POST',headers:ownerHeaders,body:'{}'})).status,202);
     await until(()=>get('/api/project-work'),r=>!!r.value.development);
     const next=await start(b);assert.equal(next.status,202,JSON.stringify(next.value));assert.equal(next.value.active,true);
     assert.equal((await start(c)).status,202);
     await until(async()=>reached.size,n=>n===3);
     assert.equal(ownerURLs.length,1);
     assert.equal(JSON.parse(await readFile(originals,'utf8')).length,2);
     assert.notEqual(reached.get(a),reached.get(b));
     for(const workspace of reached.values())assert.match(await git(workspace,['diff','HEAD','--','src/normalize.mjs']),/fallback/);
     const ca=JSON.parse(await readFile((await detail(a)).draft.catalog.path,'utf8')).entries[0];
     const cb=JSON.parse(await readFile((await detail(b)).draft.catalog.path,'utf8')).entries[0];
     assert.equal(ca.store,cb.store);
     assert.deepEqual(ca.workflowPrompt,(await detail(a)).draft.preparation.workflowPrompt);
     assert.deepEqual(cb.workflowPrompt,(await detail(b)).draft.preparation.workflowPrompt);
     assert.deepEqual(ca.authorization,cb.authorization);
     assert.notEqual(ca.target,cb.target);
     assert.deepEqual(ca.allowedPaths,[]);
     assert.equal(ca.projectFiles&&cb.projectFiles,true);
     const targets=(await get('/api/project-secretary')).value.supplementTargets as Array<Record<string,any>>;
     const {title,...target}=targets.find(t=>t.source===cb.id)!;
     const {title:titleA,...targetA}=targets.find(t=>t.source===ca.id)!;
     const shared={conversationId:randomUUID(),requestId:randomUUID(),targets:[targetA,target],text:'大报表改为后台生成后下载'};
     if(receiptOnly){
       const other=(await detail(c)).draft,originalLoad=IssueImplementationControls.load;
       const off=t.mock.method(IssueImplementationControls,'load',async function(...args:Parameters<typeof originalLoad>){
         if(args[0]===other.catalog.path)throw new Error('fixture_unrelated_work_catalog_unavailable');
         return originalLoad(...args);
       });
       let reachedSecretary!:()=>void,releaseSecretary!:()=>void;
       const busyReached=new Promise<void>(resolve=>{reachedSecretary=resolve;}),busyGate=new Promise<void>(resolve=>{releaseSecretary=resolve;});
       const secretaryTurn=BoundedCodexSession.prototype.turn,busyId=randomUUID(),busyText='请核对项目中的原工作。';
       const busy=t.mock.method(BoundedCodexSession.prototype,'turn',async function(this:BoundedCodexSession,...args:Parameters<typeof secretaryTurn>){
         if(args[2]===projectSecretarySchema&&JSON.parse(args[0]).question===busyText){reachedSecretary();await busyGate;}
         return secretaryTurn.apply(this,args);
       });
       try{
         const {title:_,...targetC}=targets.find(t=>t.source===other.source)!;
         const ask='/api/project-secretary/ask',associate='/api/project-secretary/associate-supplement';
         assert.equal((await post(ask,{conversationId:shared.conversationId,requestId:busyId,parent:null,question:busyText})).status,202);
         await busyReached;
         const freeText={conversationId:shared.conversationId,requestId:shared.requestId,parent:busyId,question:shared.text};
         const queued=await post(ask,freeText);assert.equal(queued.status,202);assert.equal(queued.value.status,'queued');
         const before=await readFile(f.trace);
         const receipt=await post(associate,{requestId:shared.requestId,targets:shared.targets});
         assert.equal(receipt.status,202,JSON.stringify(receipt.value));
         assert.equal(receipt.value.newModelInputs,0);
         assert.equal((await post(associate,{requestId:shared.requestId,targets:[target,targetA]})).value.duplicate,true);
         assert.equal((await post(associate,{requestId:shared.requestId,targets:[targetA]})).status,503);
         assert.equal((await post(ask,freeText)).value.duplicate,true);
         const single={conversationId:shared.conversationId,requestId:randomUUID(),target,text:'Keep this original single receipt.'};
         assert.equal((await post('/api/project-secretary/supplement',single)).status,202);
         const invalid={...shared,requestId:randomUUID(),targets:[targetA,{...target,operation:targetA.operation}]};
         assert.equal((await post('/api/project-secretary/supplement',invalid)).value.error,'project_supplement_target_not_registered');
         assert.equal((await post('/api/project-secretary/supplement',{...shared,requestId:randomUUID(),targets:[targetA,targetC]})).value.error,
           'fixture_unrelated_work_catalog_unavailable');
         const saved=(await get('/api/project-secretary/conversations/'+shared.conversationId)).value.supplements;
         assert.equal(saved.length,3);
         assert.deepEqual(saved.filter((row:any)=>row.originalRequestId===shared.requestId).map((row:any)=>row.text),[shared.text,shared.text]);
         assert.ok(saved.every((row:any)=>row.compiledRequest===null));
         const cold=await get('/api/project-secretary');
         assert.equal(cold.status,200,JSON.stringify(cold.value));
         assert.deepEqual(cold.value.supplementTargets.map((row:any)=>row.source).sort(),[ca.id,cb.id].sort());
         assert.ok(cold.value.conversations.some((row:any)=>row.id===shared.conversationId));
         assert.deepEqual(cold.value.supplementTargetProblems.map(({source,reason}:any)=>[source,reason]),
           [[targetC.source,'fixture_unrelated_work_catalog_unavailable']]);
         const coldApp=await startWorkbench(planPath,undefined,dependencies);
         try{
           const coldUrl=new URL(coldApp.url),coldHeaders={...headers,Authorization:'Bearer '+coldUrl.hash.slice(1),Origin:coldUrl.origin};
           assert.equal((await fetch(coldUrl.origin+'/api/github/projects',{headers:coldHeaders})).status,200);
           const response=await fetch(coldUrl.origin+'/api/project-secretary/conversations/'+shared.conversationId,{headers:coldHeaders});
           assert.equal(response.status,200);
           const reopened=await response.json() as any;
           assert.deepEqual(reopened.supplements.map((row:any)=>[row.id,row.originalRequestId,row.text]),saved.map((row:any)=>[row.id,row.originalRequestId,row.text]));
           assert.deepEqual(reopened.messages.map((row:any)=>[row.id,row.question,row.canAssociateSupplement]),
             [[busyId,busyText,true],[shared.requestId,shared.text,false]]);
         }finally{await coldApp.close();}
         assert.deepEqual(await readFile(f.trace),before);
         for(const row of saved)assert.equal((await post('/api/project-secretary/cancel-supplement',{requestId:row.id})).status,200);
         release.get(b)!();
         await until(()=>detail(b),row=>row.draft.delivery?.status==='received');
       }finally{releaseSecretary();busy.mock.restore();off.mock.restore();}
       for(const end of release.values())end();
       await until(async()=>Promise.all([a,b,c].map(detail)),rows=>rows.every(row=>row.draft.delivery?.status==='received'));
       return;
     }
     if(publishedRecovery==='correction'){
       for(const open of release.values())open();
       releaseSupplement();
       const [,ordinaryC]=await until(async()=>Promise.all([b,c].map(detail)),rows=>rows.every(row=>row.draft.delivery?.status==='received'));
       const {title:_,...third}=targets.find(item=>item.source===ordinaryC.draft.source)!;
       await publishedHandoff(ordinaryC,third as Parameters<typeof publishedHandoff>[1],target as Parameters<typeof publishedHandoff>[2]);
       return;
     }
     const sharedReceipt=await post('/api/project-secretary/supplement',shared);
     assert.equal(sharedReceipt.status,202,JSON.stringify(sharedReceipt.value));
     assert.equal(sharedReceipt.value.newModelInputs,0);
     const repost=await post('/api/project-secretary/supplement',{...shared,targets:[target,targetA]});
     assert.equal(repost.value.duplicate,true);
     assert.equal((await post('/api/project-secretary/supplement',{...shared,text:'同编号替换原话'})).status,503);
     const linked=(await get('/api/project-secretary/conversations/'+shared.conversationId)).value.supplements;
     assert.equal(linked.length,2);
     assert.deepEqual(new Set(linked.map((row:any)=>row.target.source)),new Set([ca.id,cb.id]));
     for(const row of linked)assert.deepEqual([row.originalRequestId,row.text,row.compiledRequest],[shared.requestId,shared.text,null]);
     assert.equal((await post('/api/project-work/'+a+'/stop',{})).value.stopRequested,true);
     release.get(a)!();release.get(c)!();
     const unrelated=await until(()=>detail(c),r=>r.draft.delivery?.status==='received');
     assert.equal(unrelated.execution.reports[0].tests.passed,true);
     assert.equal((await detail(b)).draft.stopRequested,false);
     for(const row of linked)assert.equal((await post('/api/project-secretary/cancel-supplement',{requestId:row.id})).status,200);
     const conversationId=(await detail(b)).draft.conversationId,requestId=randomUUID();
     const supplement=await post('/api/project-secretary/supplement',{conversationId,requestId,target,text:'Also add a retention deadline for the download.'});
     assert.equal(supplement.status,202,JSON.stringify(supplement.value));
     assert.equal(supplement.value.newModelInputs,0);
     const received=(await get('/api/project-secretary/conversations/'+conversationId)).value.supplements[0];
     assert.deepEqual([received.id,received.target.source,received.compiledRequest,received.receivedIsNotDelivered],[requestId,cb.id,null,true]);
     assert.match(title,/Issue #202/);
     assert.equal((await detail(b)).draft.stopRequested,false);
     const receive=ProjectWork.prototype.receive;
     let loseFirstReceipt=true;
     t.mock.method(ProjectWork.prototype,'receive',async function(this:ProjectWork,...args:Parameters<ProjectWork['receive']>){
       if(args[1]===b&&!args[2]&&loseFirstReceipt){loseFirstReceipt=false;throw Error('github_connection_unavailable');}
       return receive.apply(this,args);
     });
     release.get(b)!();
     const awaitingReceipt=await until(()=>detail(b),r=>!loseFirstReceipt&&r.resultStatus.receipt);
     assert.equal(awaitingReceipt.draft.stage,'execution');
     assert.equal(awaitingReceipt.draft.delivery,null);
     assert.equal((await post('/api/project-work/'+b+'/receive',{...awaitingReceipt.resultStatus.receipt,H:'0'.repeat(40)})).status,503);
     assert.equal((await post('/api/project-work/'+b+'/receive',awaitingReceipt.resultStatus.receipt)).status,200);
     const finished=await until(()=>detail(b),r=>r.draft.delivery?.status==='received');
     assert.equal(finished.execution.reports.at(-1).tests.passed,true);
     assert.equal(await git(f.objects,['rev-parse','HEAD']),H);
     assert.equal((await detail(a)).draft.stopRequested,true);
     const pending=(await get('/api/project-secretary/conversations/'+conversationId)).value.supplements[0];
     assert.equal(pending.receivedIsNotDelivered,true);
     assert.equal(pending.compiledRequest,null);
     assert.equal(pending.original.reason,'project_supplement_review_required');
     assert.equal(pending.original.H1,finished.draft.delivery.H);
     assert.deepEqual([pending.original.issue,pending.original.delivered,pending.original.adopted,pending.original.coveringCandidate],[202,false,false,null]);
     assert.equal((await post('/api/project-secretary/continue-supplements',{target})).status,202);
     assert.equal((await get('/api/project-secretary/conversations/'+conversationId)).value.supplements[0].compiledRequest,null);
     await app.close();app=await startWorkbench(planPath,undefined,dependencies);url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};
     await get('/api/github/projects');
     const cold=await get('/api/project-secretary/conversations/'+conversationId);
     assert.equal(cold.status,200);
     assert.deepEqual(cold.value.supplements[0],pending);
     const sharedCold=(await get('/api/project-secretary/conversations/'+shared.conversationId)).value.supplements;
     assert.deepEqual(sharedCold.map((row:any)=>[row.id,row.originalRequestId,row.cancelled]),linked.map((row:any)=>[row.id,shared.requestId,true]));
     const queue=await QueueStore.open(cb.store);
     const resultState=queue.issueImplementations().state(cb.id,finished.draft.requestId);queue.close();
     const tested=join(resultState.plan.operationRoot,'tests','tool-'+resultState.result.projectValidationCallId);
     for(const file of ['runtime/probe/execution.json','tool-0/execution.json','tool-0/stdout','tool-0/stderr']){
       const path=join(tested,file),original=await readFile(path);
       try{
         await rm(path);
         const uncertain=await detail(b);
         assert.equal(uncertain.draft.delivery.H,finished.draft.delivery.H,file);
         assert.equal(uncertain.execution.reports.length,0,file);
         assert.deepEqual(uncertain.execution.reportGaps,[{requestId:finished.draft.requestId,H1:finished.draft.delivery.H,reason:'implementation_validation_capture_changed'}],file);
       }finally{await writeFile(path,original);}
     }

     const originalWire=await readFile(join(resultState.plan.operationRoot,'implementer','stdin.ndjson'),'utf8');
     const reviews=await additionalFixture(t,'kimi');
     const compiled='supplement-'+requestId,material='project-supplement-requirement.json';
     const text='Also add a retention deadline for the download.';
     const validation={description:'Downloads expire at exactly 24 hours',script:"import assert from 'node:assert/strict';import {downloadAvailableAt} from './src/normalize.mjs';assert.equal(downloadAvailableAt(0,86399999),true);assert.equal(downloadAvailableAt(0,86400000),false);assert.equal(downloadAvailableAt(0,86400001),false);"};
     const amendment=canonical({kind:'tongxu-project-supplement-requirement-v1',input:{repository:'fixture/reception',target,H1:finished.draft.delivery.H,requestId:compiled,text},requirement:'Permit downloads for 24 hours from creation, with the deadline exclusive.',acceptance:['The file is available immediately before 24 hours and unavailable at and after the deadline.'],validation});
     const materialPath=join(f.root,material);
     await writeFile(materialPath,amendment);
     const verdict=canonical({candidateH:finished.draft.delivery.H,reviewedInputSha256:hash(amendment),verdict:'PASS',report:'Explicit protocol fixture reviewer; 24-hour boundary is fixed for this test.',findings:[],coverageGaps:[],ownerQuestions:[]});
     const codex=await readFile(reviews.codex,'utf8'),kimi=await readFile(reviews.binary,'utf8');
     const completionProgram=codex.replace(/report:'明确标记的进程夹具[^\n]+\+x.messageId/, 'report:'+JSON.stringify(verdict));
     const minimalityProgram=kimi.replace("report:'Explicit '+tool+' fixture complete material report '+turn",'report:'+JSON.stringify(verdict));
     assert.notEqual(codex,completionProgram);assert.notEqual(kimi,minimalityProgram);
     await writeFile(reviews.codex,completionProgram);
     await writeFile(reviews.binary,minimalityProgram);
     const [reviewer]=reviews.plan.participants;
     const {aiModel:_,...reviewerDefaults}=reviewer!;
     const completion={...reviewerDefaults,id:'review-completion',role:'reviewer' as const,tool:'codex' as const,executable:reviews.codex,executableSha256:hash(completionProgram)};
     const minimality={...reviewer!,id:'review-minimality',role:'verifier_impact' as const,executableSha256:hash(minimalityProgram)};
     const completedReview={...reviews.plan,participants:[completion,minimality],messages:await projectSupplementReviewMessages(completion.id,minimality.id),material:[{name:material,path:materialPath,sha256:hash(amendment)}],consumeMaterial:[material]};
     const reviewPath=join(f.root,'supplement-message-plan.json');
     await writeFile(reviewPath,canonical(completedReview));
     const reviewed=await runMessages(reviews.store,reviewPath);
     assert.equal(reviewed.completed,true,JSON.stringify(reviewed.problems));
     await mkdir(join(config.root,'supplement-reviews'),{mode:0o700});
     const reference={store:reviews.store,path:reviewPath,sha256:hash(await readFile(reviewPath))};
     const locator=join(config.root,'supplement-reviews',compiled+'.json');
     await writeFile(locator,canonical({...reference,sha256:'0'.repeat(64)}));
     const rejected=await get('/api/project-secretary/conversations/'+conversationId);
     assert.equal(rejected.value.supplements[0].original.reason,'project_supplement_review_binding_changed');
     assert.equal(rejected.value.supplements[0].compiledRequest,null);
     await writeFile(locator,canonical(reference));
     const approvedReceipt=(await get('/api/project-secretary/conversations/'+conversationId)).value.supplements[0];
     assert.equal(approvedReceipt.original.ready,true,JSON.stringify(approvedReceipt.original));
     const priorInputs=(await readFile(f.trace,'utf8')).split('model-input').length-1;
     let resumedOperation:string|undefined;
     if(legacyResume){
       const begin=IssueImplementationControls.prototype.begin;
       const controller=new DatabaseSync(join(reviews.store,'messages-'+reviewed.run,'controller.sqlite'));
       let locked=false;
       const hold=t.mock.method(IssueImplementationControls.prototype,'begin',async function(this:IssueImplementationControls,...args:Parameters<typeof begin>){
         if(args[1]===compiled&&!locked){controller.exec('BEGIN IMMEDIATE');locked=true;}
         return begin.apply(this,args);
       });
       const continuation=()=>post('/api/project-secretary/continue-supplements',{target});
       try{
         assert.equal((await continuation()).status,202);
         const waiting=await until(()=>detail(b),row=>row.execution?.requests.some((r:any)=>r.id===compiled&&r.reason==='message_controller_active'&&!r.controllerActive));
         const reserved=waiting.execution.requests.find((r:any)=>r.id===compiled);
         assert.equal(reserved.phase,'prepared');
         const queue=await QueueStore.open(cb.store);
         try{resumedOperation=queue.issueImplementations().state(cb.id,compiled).operation;}finally{queue.close();}
         assert.ok(resumedOperation);
         assert.equal((await readFile(f.trace,'utf8')).split('model-input').length-1,priorInputs);
       }finally{hold.mock.restore();if(controller.isTransaction)controller.exec('ROLLBACK');controller.close();}
       const originalWorkflow=resultState.plan.request.workflowPrompt.revision;
       const {upstreamRevision}=await import('../../src/role-prompts.js');
       assert.equal(originalWorkflow,firstCodingWorkflowRevision);
       assert.notEqual(originalWorkflow,upstreamRevision);
       reopenedWorkflowRevision=upstreamRevision;
       await app.close();app=await startWorkbench(planPath,undefined,dependencies);url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};
       await get('/api/github/projects');
       const reopened=(await get('/api/project-secretary/conversations/'+conversationId)).value.supplements[0];
       assert.equal(reopened.id,requestId);assert.equal(reopened.compiledRequest,compiled);assert.equal(reopened.original.resumable,true);
       assert.equal(reopened.original.operation,resumedOperation);
       assert.equal((await continuation()).status,202);
     }
     const processSupplements=ProjectChat.prototype.processSupplements;
     let failedKick=false;
     let retryError:unknown;
     t.mock.method(ProjectChat.prototype,'processSupplements',async function(this:ProjectChat,...args:Parameters<ProjectChat['processSupplements']>){
       if(args[1]?.source===target.source&&!failedKick){failedKick=true;throw new Error('fixture_supplement_temporarily_unavailable');}
       try{return await processSupplements.apply(this,args);}
       catch(error){if(args[1]?.source===target.source)retryError=error;throw error;}
     });
     const retry=()=>post('/api/project-secretary/supplement',{conversationId,requestId,target,text});
     if(!legacyResume){
       assert.equal((await retry()).value.duplicate,true);
       await until(async()=>failedKick,Boolean);
       assert.equal((await retry()).value.duplicate,true);
     }
     const activeSupplement=await until(
       async()=>{
         if(retryError)throw retryError;
         const receipt=(await get('/api/project-secretary/conversations/'+conversationId)).value.supplements[0];
         if(!receipt.compiledRequest&&receipt.original.reason)throw new Error(receipt.original.reason);
         return receipt;
       },
       row=>row.original.dispatchRecorded
     );
     assert.equal(activeSupplement.id,requestId);
     assert.equal(activeSupplement.original.adopted,false);
     assert.equal(activeSupplement.original.coveringCandidate,null);
     const underway=await detail(b);
     assert.equal(underway.draft.delivery.H,finished.draft.delivery.H);
     assert.equal(underway.resultStatus.current,false);
     assert.equal((await post('/api/project-work/'+b+'/explain',{H:finished.draft.delivery.H})).status,503);
     releaseSupplement();
     const failedSupplement=await until(()=>detail(b),r=>r.validationFailure?.eligible);
     assert.equal(failedSupplement.validationFailure.requestId,compiled);
     assert.equal(failedSupplement.validationFailure.tests.passed,false);
     assert.equal(failedSupplement.validationFailure.report.decision,'no_change');
     assert.equal(failedSupplement.resultStatus.current,false);
     assert.equal(failedSupplement.draft.delivery.H,finished.draft.delivery.H);
     const provedAdoption=(await get('/api/project-secretary/conversations/'+conversationId)).value.supplements[0].original;
     assert.deepEqual([provedAdoption.delivered,provedAdoption.adopted,provedAdoption.coveringCandidate],[true,true,null]);
     assert.equal(provedAdoption.requirementSha256,hash(amendment));
     assert.equal((await post('/api/project-work/'+b+'/correct-validation',{requestId:finished.draft.requestId})).status,503);
     assert.equal((await post('/api/project-work/'+b+'/correct-validation',{requestId:compiled})).status,202);
     const updated=await until(()=>detail(b),r=>r.draft.delivery?.status==='received'&&r.draft.delivery.H!==finished.draft.delivery.H);
     const delivered=(await get('/api/project-secretary/conversations/'+conversationId)).value.supplements[0];
     assert.equal(delivered.id,requestId);
     assert.equal(delivered.compiledRequest,compiled);
     assert.equal(delivered.original.delivered,true);
     assert.equal(delivered.original.adopted,true);
     assert.equal(delivered.original.recipient.work,cb.id);
     assert.equal(delivered.original.coveringCandidate,updated.draft.delivery.H);
     assert.equal(delivered.original.requirementSha256,hash(amendment));
     assert.equal(delivered.original.H0,finished.draft.delivery.H);
     const result=updated.execution.reports.find((report:any)=>report.id===compiled);
     assert.equal(result.tests.passed,true);
     assert.equal(result.originalValidationFailure.tests.passed,false);
     assert.deepEqual(result.tests.tools.map((tool:any)=>[tool.id,tool.exitCode]),[['work-acceptance',0],['supplement-'+hash(amendment).slice(0,20),0]]);
     const q=await QueueStore.open(cb.store);
     let successor;
     try{successor=q.issueImplementations().state(cb.id,compiled);}finally{q.close();}
     const successorWire=(await readFile(join(successor.plan.operationRoot,'implementer','stdin.ndjson'),'utf8')).trim().split('\n').map((line:string)=>JSON.parse(line));
     const input=JSON.parse(successorWire.find((message:any)=>message.method==='turn/start').params.input[0].text);
     assert.equal(input.request.continuation.supplement.text,text);
     assert.equal(input.request.continuation.logicalOwner,target.task);
     assert.deepEqual(successor.plan.authorization,resultState.plan.authorization);
     assert.equal(input.request.workflowPrompt,undefined);
     assert.equal(successor.plan.request.workflowPrompt.sha256,resultState.plan.request.workflowPrompt.sha256);
     assert.equal(delivered.original.recipient.sessionId,result.sessionId);
     assert.notEqual(result.sessionId,resultState.result.sessionId);
     assert.equal(await git(successor.plan.workspace,['rev-parse','HEAD^']),finished.draft.delivery.H);
     const before=await readFile(f.trace);
     assert.equal(before.toString().split('model-input').length-1,priorInputs+2);
     assert.equal((await post('/api/project-secretary/continue-supplements',{target})).status,202);
     assert.deepEqual(await readFile(f.trace),before);
     if(legacyResume){
       assert.equal(successor.operation,resumedOperation);
       assert.equal(successorWire.filter((line:any)=>line.method==='turn/start').length,1);
       t.diagnostic(JSON.stringify({requestId,operation:resumedOperation,first:'prepared/message_controller_active',
         legacyReview:reviewed.run,implementationInputs:1,correctionInputs:1,extraInputsOnRepeat:0}));
       return;
     }
     const laterId=randomUUID(),laterCompiled='supplement-'+laterId,laterText='Also mark corrected downloads.';
     const markerScript="import assert from 'node:assert/strict';import {correctedDownload} from './src/normalize.mjs';assert.equal(correctedDownload,true);";
     const supplementReview=ProjectWork.prototype.supplementReview,begin=IssueImplementationControls.prototype.begin;
     t.mock.method(ProjectWork.prototype,'supplementReview',async function(this:ProjectWork,...args:Parameters<ProjectWork['supplementReview']>){
       if(args[0].text.startsWith('Confirm the existing marker'))return {inputSha256:hash(args[0].text),reviewRun:reviewed.run,requirement:args[0].text,
         acceptance:['Existing corrected marker is true for clarification '+args[0].text.at(-1)],validation:{description:'Check the existing export',script:markerScript},replies:[]};
       if(args[0].requestId!==laterCompiled)return supplementReview.apply(this,args);
       assert.deepEqual([args[0].H1,args[0].text,args[0].target],[result.H1,laterText,target]);
       return {inputSha256:hash(laterText),reviewRun:reviewed.run,requirement:laterText,acceptance:['The marker is exported.'],
         validation:{description:'Check the marker',script:markerScript},replies:[]};
     });
     let pause=true,pausedCompositionNote:string|undefined;
     t.mock.method(IssueImplementationControls.prototype,'begin',async function(this:IssueImplementationControls,...args:Parameters<IssueImplementationControls['begin']>){
       if(args[1]===laterCompiled&&pause){pause=false;throw new Error('fixture_stopped_before_supplement_dispatch');}
       if(args[1]===pausedCompositionNote)throw new Error('fixture_stop_after_adoption_before_input');
       return begin.apply(this,args);
     });
     assert.equal((await post('/api/project-secretary/supplement',{conversationId,requestId:laterId,target,text:laterText})).status,202);
     await until(()=>detail(b),r=>!pause&&r.execution.requests.some((request:any)=>request.id===laterCompiled&&request.phase==='prepared'));
     assert.deepEqual(await readFile(f.trace),before);
     await app.close();app=await startWorkbench(planPath,undefined,dependencies);url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};
     await get('/api/github/projects');
     const saved=(await get('/api/project-secretary/conversations/'+conversationId)).value.supplements;
     assert.equal(saved.find((row:any)=>row.id===requestId).original.successful,true);
     assert.equal(saved.find((row:any)=>row.id===laterId).original.resumable,true);
     assert.equal((await post('/api/project-secretary/continue-supplements',{target})).status,202);
     const marked=await until(()=>detail(b),r=>r.resultStatus.current&&r.execution.reports.some((report:any)=>report.id===laterCompiled&&report.status==='completed'&&report.H1===r.draft.delivery?.H));
     const markerReport=marked.execution.reports.find((report:any)=>report.id===laterCompiled),workHead=markerReport.H1;
     assert.equal(markerReport.H0,result.H1);
     assert.equal((await readFile(f.trace,'utf8')).split('model-input').length-1,priorInputs+3);
     assert.equal(JSON.parse(await readFile(originals,'utf8')).length,2);
     assert.equal(await readFile(join(resultState.plan.operationRoot,'implementer','stdin.ndjson'),'utf8'),originalWire);
     assert.equal((await post('/api/project-work/'+b+'/explain',{H:finished.draft.delivery.H})).status,503);
     const notes=[0,1].map(index=>({id:randomUUID(),text:'Confirm the existing marker '+index}));
     const lastNoteId='supplement-'+notes[1]!.id;
     const beforeClarifications=(await readFile(f.trace,'utf8')).split('model-input').length-1;
     const submitNote=async (note:typeof notes[number])=>assert.equal((await post('/api/project-secretary/supplement',{conversationId,requestId:note.id,target,text:note.text})).status,202);
     const markerState=compositionProbe?await QueueStore.open(cb.store):null;
     let composition;
     if(markerState)try{
       const member=markerState.issueImplementations().state(cb.id,laterCompiled);
       composition=await compositionProbe!({workspace:member.plan.workspace,H:workHead,B:H,target:cb.target,store:cb.store,
         task:member.task,projectWork:{path:configPath,sha256:hash(await readFile(configPath))},issue:marked.draft.issue,scope:cb.context.scope});
       pausedCompositionNote='supplement-'+notes[0]!.id;
     }finally{markerState.close();}
     await submitNote(notes[0]!);
     const progress=async()=>(await get('/api/project-secretary/conversations/'+conversationId)).value.supplements;
     if(composition){
       const pending=await until(progress,rows=>{
         const original=rows.find((row:any)=>row.id===notes[0]!.id)?.original;
         return original?.status==='prepared'&&original.requirementSha256&&original.resumable;
       });
       const {original}=pending.find((row:any)=>row.id===notes[0]!.id);
       assert.equal(original.delivered,false);
       assert.equal(original.adopted,false);
       assert.equal(original.dispatchRecorded,false);
       assert.equal(original.coveringCandidate,null);
       assert.equal((await detail(b)).draft.delivery.H,workHead);
       await composition.pending();
       pausedCompositionNote=undefined;
       assert.equal((await post('/api/project-secretary/continue-supplements',{target})).status,202);
     }
     await until(progress,rows=>rows.find((row:any)=>row.id===notes[0]!.id)?.original.successful);
     if(composition){
       const requestId='supplement-'+notes[0]!.id,work=await detail(b);
       const report=work.execution.reports.find((row:any)=>row.id===requestId);
       assert.equal(report.coveringCandidate,workHead);
       assert.equal(work.draft.delivery.H,workHead);
       await composition.settled(report.formalCriteria);
       return;
     }
     const explanationRoute='/api/project-work/'+b+'/explain';
     const compareExplanation=async(n:number)=>{
       const id='supplement-'+notes[n]!.id,send=await post(explanationRoute,{H:workHead});
       assert.equal(send.status,202,JSON.stringify(send.value));
       const detailRead=await until(()=>detail(b),v=>v.explanation?.state==='returned');
       const result=detailRead.execution.reports.find((r:any)=>r.id===id);
       const path=join(config.root,'works',b,'version-1','explanation-'+workHead+'-criteria-'+hash(canonical(result.formalCriteria)));
       const stored=await readFile(join(path,'request.json'));
       const {material}=JSON.parse(stored.toString());
       const wire=(await readFile(join(path,'native','stdin.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line));
       const turns=wire.filter(m=>m.method==='turn/start');
       assert.equal(turns.length,1);
       assert.deepEqual(JSON.parse(turns[0].params.input[0].text),{...material,candidateH:workHead});
       assert.equal(material.goal,result.effectiveRequirements.goal);
       assert.notEqual(material.goal,detailRead.draft.goal);
       assert.deepEqual(material.criteria,{requestId:id,requirements:result.effectiveRequirements,testPlanSha256:result.tests.testPlanSha256});
       assert.equal(material.criteria.requirements.requirementSha256,hash(notes[n]!.text));
       assert.ok(material.criteria.requirements.acceptance.includes('Existing corrected marker is true for clarification '+n));
       assert.deepEqual(detailRead.explanation.criteria,material.criteria);
       assert.ok(material.technicalEvidence.originalValidationFailures.some((failure:any)=>failure.requestId===compiled&&failure.tests.passed===false));
       return {detailRead,path,stored,material,result};
     };
     const firstNoteExplanation=await compareExplanation(0);
     await submitNote(notes[1]!);
     const clicks=await Promise.all([0,1].map(()=>post('/api/project-secretary/continue-supplements',{target})));
     for(const click of clicks){assert.equal(click.status,202,JSON.stringify(click.value));assert.equal(click.value.originalRequestsRetained,true);}
     const settledNotes=await until(progress,rows=>rows.find((row:any)=>row.id===notes[1]!.id)?.original.successful);
     for(const note of notes){
       const row=settledNotes.find((row:any)=>row.id===note.id),outcome=row.original;
       assert.equal(row.compiledRequest,'supplement-'+note.id);
       assert.deepEqual([outcome.recipient.work,outcome.delivered,outcome.adopted,outcome.requirementSha256],[cb.id,true,true,hash(note.text)]);
       assert.deepEqual([outcome.report.decision,outcome.H0,outcome.H1,outcome.coveringCandidate],['no_change',workHead,null,workHead]);
     }
     const afterClarifications=await readFile(f.trace);
     assert.equal(afterClarifications.toString().split('model-input').length-1,beforeClarifications+3);
     assert.equal((await post('/api/project-secretary/continue-supplements',{target})).status,202);
     assert.deepEqual(await readFile(f.trace),afterClarifications);
     const latestExplanation=await compareExplanation(1),described=latestExplanation.detailRead;
     assert.match(described.explanation.report,/tested download retention/);
     assert.equal(described.explanation.H,workHead);
     assert.equal(described.explanation.workflowRevision,successor.plan.request.workflowPrompt.revision);
     const latestNoteReport=latestExplanation.result;
     const clarificationEvidence=latestExplanation.material.technicalEvidence;
     assert.deepEqual([clarificationEvidence.validationRequest,clarificationEvidence.H1,clarificationEvidence.coveringCandidate],[lastNoteId,null,workHead]);
     assert.deepEqual(clarificationEvidence.tested,projectModelTestResult(latestNoteReport.tests));
     assert.deepEqual(clarificationEvidence.testCandidateBinding,latestNoteReport.testCandidateBinding);
     assert.deepEqual(clarificationEvidence.codeChange,{H0:markerReport.H0,H1:workHead,requestId:laterCompiled});
     assert.equal(clarificationEvidence.diff,markerReport.diff);
     assert.notEqual(firstNoteExplanation.material.criteria.testPlanSha256,latestExplanation.material.criteria.testPlanSha256);
     assert.deepEqual(await readFile(join(firstNoteExplanation.path,'request.json')),firstNoteExplanation.stored);
     assert.ok(described.explanationHistory.some((old:any)=>old.requestId===firstNoteExplanation.result.id&&
       old.explanation.sessionId===firstNoteExplanation.detailRead.explanation.sessionId));
     const {storedDeliveryWork}=await import('../../src/formal-delivery-work.js');
     const {assertFormalTestPlan}=await import('../../src/formal-project-work-tests.js');
     const boundQueue=await QueueStore.open(cb.store);
     const ordinary=boundQueue.issueImplementations().state(cb.id,lastNoteId);
     const workPlan=JSON.parse(await readFile(ordinary.plan.path,'utf8')).project;
     boundQueue.close();
     assertFormalTestPlan(workPlan,'fixture_work_plan_changed');
     const deliveryCheckpoint=(criteria:any)=>storedDeliveryWork({projectWork:{path:configPath,sha256:hash(canonical(config))}},{
       projectWork:{id:b,account:account.id,repository:repository.id,nodeId:repository.nodeId,target},
       candidate:{repository:repository.full_name,H:workHead,B:H,target:'main'},
       project:workPlan,projectWorkTest:{testPlan:workPlan.testPlan,testPlanSha256:workPlan.testPlanSha256,dependencyHash:workPlan.dependencyHash}
     } as any,described.draft.issue).verify({workId:b,version:described.draft.version,issueBodySha256:described.draft.issue.bodySha256,H:workHead,kind:'direct',
       source:{repository:repository.full_name,H0:H,H:workHead,B:H,target:'main'},criteria});
     const currentWorkProof=await deliveryCheckpoint(latestExplanation.material.criteria);
     assert.equal(currentWorkProof.test?.testPlanSha256,latestExplanation.material.criteria.testPlanSha256);
     currentWorkProof();
     await assert.rejects(deliveryCheckpoint(firstNoteExplanation.material.criteria),/formal_project_work_criteria_changed/);
     await app.close();app=await startWorkbench(planPath,undefined,dependencies);url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};
     await get('/api/github/projects');
     const coldExplanation=await detail(b);
     assert.deepEqual(coldExplanation.explanation,described.explanation);
     assert.deepEqual(coldExplanation.explanationHistory,described.explanationHistory);
     const afterExplanation=await readFile(f.trace);
     assert.equal((await post('/api/project-work/'+b+'/explain',{H:workHead})).value.sessionId,described.explanation.sessionId);
     assert.deepEqual(await readFile(f.trace),afterExplanation);
     const proposalRequest={requestId:randomUUID(),goal:'Show users when retained downloads expire.'};
     assert.equal((await post('/api/project-work/draft-issue',proposalRequest)).status,202);
     const proposed=await until(async()=>(await get('/api/project-work')).value.issueProposal,v=>v?.state==='ready');
     assert.match(proposed.body,/用户视角验收计划/);
     assert.match(proposed.body,/at the deadline and afterward/);
     assert.notEqual(proposed.authorSession,proposed.plannerSession);
     const afterProposal=await readFile(f.trace);
     assert.equal((await post('/api/project-work/draft-issue',proposalRequest)).value.bodySha256,proposed.bodySha256);
     assert.equal((await post('/api/project-work/draft-issue',{...proposalRequest,goal:'A changed goal.'})).status,503);
     assert.deepEqual(await readFile(f.trace),afterProposal);
     publishedIssueBody=proposed.body;
     const authored=await post('/api/project-work/create',{...first,requestId:randomUUID(),conversationId:randomUUID(),issueNumber:204});
     const authoredWork=authored.value.id,reviewRoute='/api/project-work/'+authoredWork+'/review-issue';
     assert.equal(authored.value.issueReviewRequired,true);
     assert.equal((await post('/api/project-work/'+authoredWork+'/prepare',{goal:proposalRequest.goal})).status,202);
     await wait(authoredWork,'prepared');
     assert.equal((await start(authoredWork)).value.error,'project_issue_review_approval_pending');
     const published={issueBodySha256:proposed.bodySha256};
     await changeReviewPeer(false);
     assert.equal((await post(reviewRoute,published)).value.error,'project_issue_review_second_company_required');
     await changeReviewPeer(true);
     assert.equal((await post(reviewRoute,{issueBodySha256:'0'.repeat(64)})).status,503);
     assert.equal((await post(reviewRoute,published)).status,202);
     const accepted=await until(()=>detail(authoredWork),value=>value.issueReview?.state==='returned');
     assert.equal(accepted.issueReview.approved,true);
     assert.equal(accepted.issueReview.issueBodySha256,proposed.bodySha256);
     assert.notEqual(accepted.issueReview.correctness.sessionId,accepted.issueReview.minimality.sessionId);
     const afterIssueReview=await readFile(f.trace);
     assert.equal((await post(reviewRoute,published)).value.approved,true);
     assert.deepEqual(await readFile(f.trace),afterIssueReview);
     assert.equal((await start(authoredWork)).status,202);
     const firstDelivery=await until(()=>detail(authoredWork),value=>value.draft.delivery?.status==='received');
     assert.equal(firstDelivery.execution.reports[0].tests.passed,true);
     assert.equal(ownerURLs.length,1);
     const workC=(await detail(c)).draft;
     const {title:titleC,...targetC}=((await get('/api/project-secretary')).value.supplementTargets as Array<Record<string,any>>).find(item=>item.source===workC.source)!;
     assert.match(titleC,/Issue #203/);
     const nativeSupplement={requestId:randomUUID(),conversationId:workC.conversationId,target:targetC,text};
     assert.equal((await post('/api/project-secretary/supplement',nativeSupplement)).status,202);
     const laterSupplement={...nativeSupplement,requestId:randomUUID(),conversationId:randomUUID(),text:'A later change to the same task.'};
     assert.equal((await post('/api/project-secretary/supplement',laterSupplement)).status,202);
     const outOfOrder=await post('/api/project-secretary/review-supplement',{requestId:laterSupplement.requestId});
     assert.equal(outOfOrder.value.error,'project_supplement_earlier_request_pending');
     assert.equal((await post('/api/project-secretary/cancel-supplement',{requestId:laterSupplement.requestId})).status,200);
     const planning=join(config.root,'supplement-planning','supplement-'+nativeSupplement.requestId),startNative=BoundedCodexSession.start;
     let stopBeforePlanningInput=true;
     t.mock.method(BoundedCodexSession,'start',async(options:Parameters<typeof startNative>[0])=>{
       if(stopBeforePlanningInput&&options.directory===join(planning,'preparation','native')){stopBeforePlanningInput=false;throw Error('fixture_prepare_failed_before_model');}
       return startNative.call(BoundedCodexSession,options);
     });
     const reviewNative=()=>post('/api/project-secretary/review-supplement',{requestId:nativeSupplement.requestId});
     const beforePreparation=await readFile(f.trace);
     assert.equal((await reviewNative()).status,202);
     const readNativeSupplement=async()=>(await get('/api/project-secretary/conversations/'+nativeSupplement.conversationId)).value.supplements.find((receipt:any)=>receipt.id===nativeSupplement.requestId);
     const retryable=await until(readNativeSupplement,value=>value.original.planning?.state==='ready_to_retry');
     assert.equal(retryable.original.canRequestReview,true);
     assert.equal(await exists(join(planning,'preparation','native','stdin.ndjson')),false);
     assert.deepEqual(await readFile(f.trace),beforePreparation);
     const firstPreparation=await readFile(join(planning,'preparation','input.json'));
     await app.close();app=await startWorkbench(planPath,undefined,dependencies);url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};
     await get('/api/github/projects');
     assert.equal((await readNativeSupplement()).original.planning.state,'ready_to_retry');
     assert.equal((await reviewNative()).status,202);
     const reviewedInWorkbench=await until(readNativeSupplement,value=>value.original.ready===true);
     assert.equal(reviewedInWorkbench.id,nativeSupplement.requestId);
     assert.deepEqual([reviewedInWorkbench.original.planning.openai.verdict,reviewedInWorkbench.original.planning.moonshot.verdict],['PASS','PASS']);
     const preparation=join(planning,'preparation-2');
     assert.deepEqual(await readFile(join(planning,'preparation','input.json')),firstPreparation);
     const frozenPreparation=JSON.parse(await readFile(join(preparation,'input.json'),'utf8'));
     assert.equal(frozenPreparation.preparationVersion,5);
     assert.equal(frozenPreparation.workflowPrompt.revision,successor.plan.request.workflowPrompt.revision);
     const preparationWire=(await readFile(join(preparation,'native','stdin.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line));
     assert.ok(preparationWire.find(message=>message.method==='thread/start').params.baseInstructions.startsWith(frozenPreparation.workflowPrompt.system+'\n\n'));
     assert.equal((await post('/api/project-secretary/continue-supplements',{target:targetC})).status,202);
     const covered=await until(readNativeSupplement,value=>!!value.original.coveringCandidate);
     assert.equal(covered.original.delivered,true);
     assert.equal(covered.original.adopted,true);
     assert.equal(covered.original.recipient.work,workC.source);
     assert.deepEqual(covered.original.planning,reviewedInWorkbench.original.planning);
     assert.notEqual(covered.original.coveringCandidate,unrelated.draft.delivery.H);
     const receiptC=await until(()=>detail(c),value=>value.draft.delivery?.H===covered.original.coveringCandidate&&value.execution.requests.every((r:any)=>!r.controllerActive));
     assert.equal(receiptC.execution.reports.at(-1).tests.passed,true);
     assert.equal(ownerURLs.length,1);
     const beforePreview=await readFile(f.trace);
     const advanceBase=async(path:string,text:string)=>{
       await writeFile(join(f.objects,path),text);
       await git(f.objects,['add','--',path]);
       await git(f.objects,['-c','user.name=fixture','-c','user.email=fixture@local','commit','-m','Advance the default branch in the fixture']);
       const base=await git(f.objects,['rev-parse','HEAD']);repository.defaultBranchRef.target.oid=base;
       await get('/api/github/projects');return base;
     };
     const previewRoute='/api/project-work/'+b+'/integration-preview';
     const nextBase=await advanceBase('upstream.md','Unrelated upstream change.\n'),withNewBase=await detail(b);
     const workCandidate={H:workHead,B:nextBase,target:'main'};
     assert.deepEqual([withNewBase.integrationSource.H0,withNewBase.integrationSource.H,withNewBase.integrationSource.B],[H,workHead,nextBase]);
     // Each accepted input extends the frozen plan. The last two clarify the same commit.
     const steps=[
       {requestId:finished.draft.requestId,id:'work-acceptance',script:proposal.validation.script,head:finished.draft.delivery.H},
       {requestId:compiled,id:'supplement-'+hash(amendment).slice(0,20),script:validation.script,head:result.H1},
       {requestId:laterCompiled,id:'supplement-'+hash(laterText).slice(0,20),script:markerScript,head:workHead},
       ...notes.map(note=>({requestId:'supplement-'+note.id,id:'supplement-'+hash(note.text).slice(0,20),script:markerScript,head:workHead}))
     ];
     const baseBytes=await readFile(cb.testPlan);assert.equal(hash(baseBytes),cb.testPlanSha256);
     const basePlan=JSON.parse(baseBytes.toString()),expectedTools=steps.map(step=>({
       id:step.id,argv:[basePlan.executor.node,'--input-type=module','--eval',step.script],timeoutMs:30000
     }));
     for(const [index,step] of steps.entries()){
       const report=withNewBase.execution.reports.find((r:any)=>r.id===step.requestId);
       assert.ok(report,step.requestId);
       const tools=expectedTools.slice(0,index+1),frozen=await readFile(join(cb.root,step.requestId,'test-plan.json'));
       assert.deepEqual(JSON.parse(frozen.toString()),{...basePlan,tools},step.requestId);
       const planSha256=hash(frozen);
       assert.deepEqual([report.tests.testPlanSha256,report.testCandidateBinding.testPlanSha256,report.testCandidateBinding.candidate.H],
         [planSha256,planSha256,step.head],step.requestId);
       assert.equal(report.tests.T,report.testCandidateBinding.candidateTree,step.requestId);
       assert.deepEqual(report.tests.tools.map((tool:any)=>[tool.id,tool.argv,tool.exitCode]),tools.map(tool=>[tool.id,tool.argv,0]),step.requestId);
     }
     const latestValidation=withNewBase.resultStatus.latest;
     assert.deepEqual([latestValidation.requestId,latestValidation.status,latestValidation.H],[lastNoteId,'no_change',workHead]);
     const lastClarification=withNewBase.execution.reports.find((r:any)=>r.id===lastNoteId);
     assert.equal(lastClarification.H1,null);assert.equal(lastClarification.coveringCandidate,workHead);
     assert.equal(lastClarification.testCandidateBinding.candidateTree,markerReport.testCandidateBinding.candidateTree);
     assert.equal((await post(previewRoute,{...workCandidate,B:H})).status,503);
     const clean=await post(previewRoute,workCandidate);
     assert.equal(clean.value.state,'clean',JSON.stringify(clean.value));
     assert.match(clean.value.tree,/^[a-f0-9]{40}$/);
     assert.deepEqual((await detail(b)).integrationPreview,clean.value);
     const testRoute='/api/project-work/'+b+'/integration-verify';
     const combinationDirectory=join(config.root,'works',b,'version-1','integration-preview-'+hash(canonical(withNewBase.integrationSource)).slice(0,32));
     const originalAttempt=join(combinationDirectory,'validation','candidate');
     beforeCombinationIssueRead=async()=>{
       if(await exists(join(originalAttempt,'launch.json')))repository.defaultBranchRef.name='release';
     };
     try{
       const denied=await post(testRoute,workCandidate);
       assert.equal(denied.status,503,JSON.stringify(denied.value));
       assert.equal(denied.value.error,'project_work_integration_preview_changed');
     }finally{beforeCombinationIssueRead=undefined;repository.defaultBranchRef.name='main';}
     const refusal=await readFile(join(originalAttempt,'not-started.json'));
     assert.deepEqual(JSON.parse(refusal.toString()),{reason:'project_work_integration_preview_changed',spawnInvoked:false});
     assert.equal((await detail(b)).integrationValidation.state,'not_started');
     assert.equal(await exists(join(combinationDirectory,'validation','candidate-2')),false);
     const {page}=await import('../w7/github-projects-ui-fixture.js');
     const writes:Array<{path:string;body:unknown}>=[];
     let verificationResponse:Response|undefined;
     const ui=await page({hash:url.hash,fetch:async(path,options)=>{
       const response=await fetch(url.origin+path,{...options,headers:{...options.headers,Origin:url.origin}});
       if(options.method==='POST'){
         writes.push({path,body:JSON.parse(options.body)});
         verificationResponse=response.clone();
       }
       return response;
     }});
     for(const script of ['implementation','project-work'])
       ui.run(await readFile(new URL('../../../web/workbench/'+script+'.js',import.meta.url),'utf8'));
     ui.run('entryInfo={githubProjects:true,projectWork:true};gh.account='+JSON.stringify(account)+
       ';gh.selected='+JSON.stringify({id:repository.id,nodeId:repository.nodeId,fullName:repository.full_name})+
       ';state={tasks:[],project:{repository:gh.selected}};setTimeout=()=>0;view="project-work";projectWorkData().selected='+JSON.stringify(b));
     await ui.run('loadProjectWorks(true)');
     assert.equal(ui.run('Object.hasOwn(projectWorkData().works.find(w=>w.id===projectWorkData().selected),"projectDevelopment")'),false);
     assert.equal(ui.run('projectWorkData().detail.draft.projectDevelopment'),true);
     assert.deepEqual(writes,[]);
     const findVerify=(n:any):any=>n?.tag==='button'&&n.textContent==='继续验证同一组合'?n:n?.children.map(findVerify).find(Boolean);
     const verify=findVerify(ui.nodes.get('content'));assert.ok(verify);assert.equal(verify.disabled,false);
     await verify.onclick();
     assert.deepEqual(writes,[{path:testRoute,body:workCandidate}]);
     assert.ok(verificationResponse);
     const combined={status:verificationResponse.status,value:await verificationResponse.json()};
     assert.equal(combined.status,200,JSON.stringify(combined.value));
     assert.equal(combined.value.state,'tested',JSON.stringify(combined.value));
     assert.deepEqual(await readFile(join(originalAttempt,'not-started.json')),refusal);
     assert.equal(combined.value.target,'main');
     assert.notEqual(combined.value.H,workHead);
     assert.equal(combined.value.B,nextBase);
     assert.equal(combined.value.T,clean.value.tree);
     assert.notEqual(combined.value.T,lastClarification.testCandidateBinding.candidateTree);
     assert.notEqual(combined.value.tests.testPlanSha256,markerReport.tests.testPlanSha256);
     assert.equal(combined.value.tests.testPlanSha256,lastClarification.testCandidateBinding.testPlanSha256);
     assert.equal(combined.value.tests.sourceInput.sourceHead,combined.value.H);
     assert.equal(combined.value.tests.T,combined.value.T);
     assert.deepEqual(combined.value.tests.tools.map((tool:any)=>[tool.id,tool.status,tool.successfulExit]),
       expectedTools.map(tool=>[tool.id,'completed',true]));
     assert.equal(combined.value.formalReview,'not_run');
     let checkedFormalCriteria=false;
     const workDetail=ProjectWork.prototype.detail;
     const checkLegacy=t.mock.method(ProjectWork.prototype,'detail',async function(this:ProjectWork,...args:Parameters<ProjectWork['detail']>){
       const value=await workDetail.apply(this,args);
       if(args[1]===b){
         const {draft}=value;
         assert.ok(draft.catalog&&draft.source);
         const catalog=JSON.parse(await readFile(draft.catalog.path,'utf8'));
         const original=await QueueStore.open(catalog.entries[0].store);
         const root=(()=>{try{return original.issueImplementations().state(draft.source!,draft.requestId);}finally{original.close();}})();
         assert.ok(root.operation&&root.task);
         const work={id:b,account:account.id,repository:repository.id,nodeId:repository.nodeId,
           target:{source:draft.source,requestId:draft.requestId,task:root.task,operation:root.operation}};
         const candidate={repository:repository.full_name,pr:1,H:combined.value.H,B:nextBase,target:'main',requirementsSha256:hash(draft.issue.body)};
         // This legacy request has no evidence of the clarifications adopted after the original work.
         // It cannot inherit their tested combination. The explicit current request must still work.
         await assert.rejects(this.recoverFormalCombination(args[0],work,candidate,draft.issue),/formal_original_project_work_changed/);
         const source=withNewBase.integrationSource;
         assert.equal(source.criteria.requestId,lastClarification.id);
         assert.equal(source.criteria.testPlanSha256,lastClarification.testCandidateBinding.testPlanSha256);
         const check=await this.checkFormalCombination(args[0],{workId:b,version:draft.version,issueBodySha256:draft.issue.bodySha256,source,H:combined.value.H});
         check();
         checkedFormalCriteria=true;
       }
       return value;
     });
     try{
       const response=await get('/api/project-work/'+b);
       assert.equal(response.status,200,JSON.stringify(response.value));
       assert.deepEqual(response.value.integrationValidation,combined.value);
       assert.equal(response.value.explanationHead,combined.value.H);
       assert.equal(checkedFormalCriteria,true);
     }finally{checkLegacy.mock.restore();}
     const combinedCandidate={...workCandidate,H:combined.value.H},reviewCombination='/api/project-work/'+b+'/integration-review';
     const explainCombination='/api/project-work/'+b+'/explain';
     const legacyExplanation=join(config.root,'works',b,'version-1','explanation-'+combined.value.H);
     const {readCodingWorkflowSource}=await import('../../src/coding-workflow-source.js');
     const explanationPrompt=(await readCodingWorkflowSource()).prompt('delivery_explanation');
     assert.equal(withNewBase.integrationSource.repository,repository.full_name);
     assert.equal(markerReport.candidate.repository,'local/project-repair');
     const legacyRequest=canonical({material:{work:b,issue:withNewBase.draft.issue,goal:withNewBase.draft.goal,
       candidate:{...markerReport.candidate,H:combined.value.H,B:nextBase,target:'release'},
       workflowRevision:explanationPrompt.revision,technicalEvidence:{H1:combined.value.H,tested:combined.value.tests,
         combination:{implementation:workHead,base:nextBase,tree:combined.value.T}}},prompt:explanationPrompt,boundOutput:true});
     await mkdir(legacyExplanation,{mode:0o700});await writeFile(join(legacyExplanation,'request.json'),legacyRequest);
     assert.equal((await detail(b)).explanation,null);
     const renameDuringCheck=async(route:string,body:unknown,ready:()=>Promise<boolean>=async()=>true)=>{
       let entered!:()=>void,resume!:()=>void;
       const reading=new Promise<void>(resolve=>{entered=resolve;}),release=new Promise<void>(resolve=>{resume=resolve;});
       beforeCombinationIssueRead=async()=>{
         if(!await ready())return;
         beforeCombinationIssueRead=undefined;
         entered();await release;
       };
       const pending=post(route,body);
       try{
         await Promise.race([reading,pending.then(result=>assert.fail('Branch observation was not reached: '+JSON.stringify(result)))]);
         repository.defaultBranchRef.name='release';
         resume();
         return await pending;
       }finally{
         resume();beforeCombinationIssueRead=undefined;repository.defaultBranchRef.name='main';
       }
     };
     const beforeRename=await readFile(f.trace);
     for(const route of [explainCombination,reviewCombination]){
       const refused=await renameDuringCheck(route,combinedCandidate);
       assert.equal(refused.status,503,JSON.stringify(refused.value));
       assert.equal(refused.value.error,'project_work_integration_preview_changed');
     }
     assert.deepEqual(await readFile(f.trace),beforeRename);
     assert.equal((await post(explainCombination,combinedCandidate)).status,202);
     const combinedExplanation=await until(()=>detail(b),value=>value.explanation?.state==='returned');
     assert.equal(combinedExplanation.explanation.H,combined.value.H);
     assert.equal((await readFile(join(legacyExplanation,'request.json'))).toString(),legacyRequest);
     const combinedInput=JSON.parse(await readFile(join(combinationDirectory,'explanation-'+combined.value.H,'request.json'),'utf8')).material;
     assert.equal(combinedInput.candidate.repository,markerReport.candidate.repository);
     assert.equal(combinedInput.candidate.B,nextBase);
     assert.equal(combinedInput.candidate.target,'main');
     assert.equal(combinedInput.technicalEvidence.combination.implementation,workHead);
     assert.deepEqual(combinedInput.technicalEvidence.tested.tools,combined.value.tests.tools);
     assert.equal((await post(reviewCombination,workCandidate)).status,503);
     assert.equal((await post(reviewCombination,combinedCandidate)).status,202);
     const combinedReview=await until(()=>detail(b),value=>value.integrationReview?.state!=='running'&&!!value.integrationReview);
     assert.equal(combinedReview.integrationReview.state,'returned',JSON.stringify(combinedReview.integrationReview));
     assert.equal(combinedReview.integrationReview.approved,true);
     assert.equal(combinedReview.integrationReview.correctness.exchanged.candidateH,combined.value.H);
     assert.equal(combinedReview.integrationReview.minimality.exchanged.candidateH,combined.value.H);
     const reviewDirectory=join(combinationDirectory,'dual-review');
     const reviewInput=JSON.parse(await readFile(join(reviewDirectory,'request.json'),'utf8')).material;
     assert.match(reviewInput.integration.baseChanges,/Unrelated upstream change/);
     assert.equal(reviewInput.integration.originalBase,H);
     assert.equal(reviewInput.integration.base,nextBase);
     assert.match(reviewInput.integration.projectRules.find((rule:any)=>rule.path==='src/AGENTS.md').text,/Preserve the exact download boundary/);
     assert.ok(reviewInput.integration.affectedFiles.some((file:any)=>file.path==='src/normalize.mjs'));
     assert.equal(reviewInput.integration.affectedFiles.some((file:any)=>file.path==='src/caller.mjs'),false);
     assert.deepEqual(combinedReview.integrationReview.correctness.initial.coverageGaps,['source:src/caller.mjs']);
     const sourceRecord=join(reviewDirectory,'integration-sources.json'),readMore=JSON.parse(await readFile(sourceRecord,'utf8'));
     assert.deepEqual(readMore.map((file:any)=>[file.path,file.H]),[['src/caller.mjs',combined.value.H]]);
     await rename(sourceRecord,sourceRecord+'.missing');
     try{assert.equal((await detail(b)).integrationReview.state,'pending_or_unknown');}
     finally{await rename(sourceRecord+'.missing',sourceRecord);}
     const openInputs=await readFile(f.trace);
     assert.equal((await post(reviewCombination,combinedCandidate)).value.state,'returned');
     assert.deepEqual(await readFile(f.trace),openInputs);
     const renamedBase=await advanceBase('branch-note.md','Trigger a default branch rename during Docker admission.\n');
     await git(f.objects,['branch','release',renamedBase]);
     const renameCandidate={...workCandidate,B:renamedBase};
     assert.equal((await post(previewRoute,renameCandidate)).value.state,'clean');
     const renameSource=(await detail(b)).integrationSource;
     const validationDirectory=join(config.root,'works',b,'version-1','integration-preview-'+hash(canonical(renameSource)).slice(0,32),'validation');
     const probeRecord=join(validationDirectory,'tests','runtime','probe','execution.json');
     const refused=await renameDuringCheck(testRoute,renameCandidate,()=>exists(probeRecord));
     assert.equal(refused.status,503,JSON.stringify(refused.value));
     const probe=JSON.parse(await readFile(probeRecord,'utf8'));
     assert.equal(probe.startGateRejected,true);
     assert.equal(probe.phase,'not_started');
     assert.equal(probe.clientPid,undefined);
     assert.equal(await exists(join(validationDirectory,'receipt.json')),false);
     assert.equal(await exists(join(validationDirectory,'tests','tool-0')),false);
     const badBase=await advanceBase('src/index.mjs','export function normalizeLabel(){ return "changed by upstream"; }\n');
     assert.equal((await post(previewRoute,{...workCandidate,B:badBase})).value.state,'clean');
     const failedCombination=await post(testRoute,{...workCandidate,B:badBase});
     assert.equal(failedCombination.value.state,'failed',JSON.stringify(failedCombination.value));
     assert.equal(failedCombination.value.tests.executionHealthy,true);
     assert.notEqual(failedCombination.value.H,combined.value.H);
     assert.equal((await detail(b)).integrationValidation.state,'failed');
     const conflictingBase=await advanceBase('src/normalize.mjs','export function normalizeLabel(){return "upstream conflict";}\n');
     const conflict=await post(previewRoute,{...workCandidate,B:conflictingBase});
     assert.equal(conflict.value.state,'conflicts',JSON.stringify(conflict.value));
     assert.ok(conflict.value.paths.includes('src/normalize.mjs'));
     assert.deepEqual((await detail(b)).integrationPreview,conflict.value);
     assert.equal(await git(f.objects,['rev-parse','HEAD']),conflictingBase);
     assert.equal(await git(f.objects,['rev-parse',updated.draft.delivery.branch]),workHead);
     assert.equal((await readFile(f.trace,'utf8')).split('model-input').length,beforePreview.toString().split('model-input').length+3);
     t.diagnostic(JSON.stringify({integrationTested:combined.value.H,base:nextBase,tree:combined.value.T,validationRequest:lastNoteId,testPlanSha256:combined.value.tests.testPlanSha256,
       testTools:combined.value.tests.tools.map((tool:any)=>tool.id),integrationFailed:failedCombination.value.H,failedBase:badBase}));
     async function publishedHandoff(receiptC:Record<string,any>,targetC:Parameters<IssueImplementationControls['readSupplement']>[0],
       target:Parameters<IssueImplementationControls['readSupplement']>[0]){
     const cCatalog=receiptC.draft.catalog,entryC=JSON.parse(await readFile(cCatalog.path,'utf8')).entries[0],cQueue=await QueueStore.open(entryC.store);
     let currentC;
     try{currentC=cQueue.issueImplementations().requests(entryC.id).find(row=>row.result?.H1===receiptC.draft.delivery.H);}
     finally{cQueue.close();}
     assert.ok(currentC?.plan);
     const beforeC=receiptC.draft.delivery.H;
     const lateTarget={source:targetC.source,requestId:targetC.requestId,task:targetC.task,operation:targetC.operation};
     const lateText='Expose whether the report was queued before download.';
     const {formalFixture}=await import('../w5/formal-round-fixture.js');
     const {QueueFormalRoundHost}=await import('../../src/formal-review-host.js');
     const {sourceFixture}=await import('../events/source-fixture.js');
     const {readEventSource}=await import('../../src/event-source.js');
     const formal=await formalFixture(t,'confirmed',false,false,{workspace:currentC.plan.workspace,H:beforeC,B:H,issue:receiptC.draft.issue});
     // The formal fixture shares this test with several real Docker commands.
     // Keep the fixture's bounded turn open long enough for those commands.
     const formalExecutor=JSON.parse(await readFile(formal.entry.config.path,'utf8'));
     const executorBytes=canonical({...formalExecutor,timeoutMs:180000});
     await writeFile(formal.entry.config.path,executorBytes);
     const formalProgram=await readFile(formal.n.config.codexExecutable,'utf8');
     const twoRepairs=formalProgram.replace('context.candidate??=context.material.candidate;',
       "context.candidate??=context.material.candidate;repairing||=context.stage==='authorized-repair';")
       .replace("f.text.includes('value=4')","f.text.includes('reviewedTwice=true')")
       .replace("text:'// repaired by synthetic agent fixture\\nexport const value=4;\\n'",
         "text:v.text.includes('value=4')?v.text+'export const reviewedTwice=true;\\n':'export const value=4;\\n'");
     assert.ok(twoRepairs.includes("v.text.includes('value=4')"));
     await writeFile(formal.n.config.codexExecutable,twoRepairs);
     const oldPeer=await readFile(issuePeer!.binary,'utf8');
     const dualSubject="if(responseKind==='message')output={candidateH:envelope.material.head??envelope.material.candidate.H,reviewedInputSha256:envelope.reviewedInputSha256??envelope.material.sha256,verdict:'PASS',report:'Explicit fixture independent review.',findings:[],coverageGaps:[],ownerQuestions:[]};";
     const dualPeer="if(responseKind==='message')output=envelope.batch?{candidateH:envelope.material.candidate.H,batchSha256:envelope.batch.sha256,report:'Explicit independent impact evidence',assessments:envelope.batch.findings.map(f=>({id:f.id,decision:'confirmed',report:'Fixture retained the registered evidence',evidence:['test.mjs']}))}:{candidateH:envelope.material.head??envelope.material.candidate.H,reviewedInputSha256:envelope.reviewedInputSha256??envelope.material.sha256,verdict:'PASS',report:'Explicit independent review fixture',findings:[],coverageGaps:[],ownerQuestions:[]};";
     assert.ok(oldPeer.includes(dualSubject));
     await writeFile(issuePeer!.binary,oldPeer.replace(dualSubject,dualPeer));
     const formalConfig=JSON.parse(await readFile(formal.catalog,'utf8'));
     formalConfig.entries[0].workflowContract='coding-loop-v2';
     formalConfig.entries[0].config.sha256=hash(executorBytes);
     await writeFile(formal.catalog,canonical(formalConfig));
     const combinedPlan=JSON.parse(await readFile(planPath,'utf8'));
     combinedPlan.sources=formal.sources.map(source=>({...source,title:'Ordinary work at its actual PR candidate'}));
     combinedPlan.formalReview={path:formal.catalog,sha256:hash(await readFile(formal.catalog))};
     await app.close();
     await writeFile(planPath,canonical(combinedPlan));
     const formalDependencies={...dependencies,formalSourceReader:async()=>{
       // The production reader runs a source tick. Refresh the registered fake
       // remote too when a long host run crosses the observation lifetime.
       if(formal.live.observation&&Date.parse(formal.q.events().source(formal.live.candidate.pr).validUntilAt)<=Date.now()){
         await sourceTick(formal.store);
       }
       return formal.live;
     }};
     app=await startWorkbench(planPath,undefined,formalDependencies);
     url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};
     await get('/api/github/projects');
     const currentCWork=await detail(c);
     assert.equal(currentCWork.resultStatus.current,true);
     assert.equal(currentCWork.draft.delivery.H,beforeC);
     const registeredWork=currentC.plan.request.workspaceRequest;
     const currentWorkTools=currentC.result.tests.tools.map((tool:any)=>tool.id);
     assert.equal(currentWorkTools[0],'work-acceptance');
     if(publishedRecovery!=='correction')assert.ok(currentWorkTools.some((id:string)=>id.startsWith('supplement-')));
     assert.notEqual(registeredWork.testPlanSha256,formal.entry.repair.testPlanSha256);
     assert.equal(currentCWork.formalWork.candidate.H,beforeC);
     const formalRoute='/api/formal-review/'+formal.entry.id;
     const prepareJoined=()=>post(formalRoute+'/prepare',{requestId:'ordinary-project-joined-review',projectWorkId:c,expectedCandidate:formal.live.candidate});
     const registeredBytes=await readFile(registeredWork.testPlan);
     await writeFile(registeredWork.testPlan,Buffer.concat([registeredBytes,Buffer.from('\n')]));
     try{
       const denied=await prepareJoined();
       assert.equal(denied.status,503,JSON.stringify(denied.value));
       assert.equal(denied.value.error,'formal_project_work_test_plan_changed');
       assert.deepEqual(formal.q.formalReviews().forEntry(formal.entry.id),[]);
     }finally{await writeFile(registeredWork.testPlan,registeredBytes);}
     const started=await prepareJoined();
     assert.equal(started.status,200,JSON.stringify(started.value));
     const repairOperation=started.value.operation;
     const formalReport=(operation:string)=>get('/api/formal-review-report/'+formal.entry.id+'/'+operation);
     const reviewRecords=formal.q.formalReviews();
     const terminalReview=async(operation:string,phase:string)=>{
       await until(async()=>reviewRecords.state(operation),state=>!!state.terminal&&!state.holdsTarget||state.phase==='waiting');
       const report=await formalReport(operation);
       assert.equal(report.status,200,JSON.stringify(report.value));
       assert.equal(report.value.phase,phase,JSON.stringify(report.value.detail));
       assert.equal(report.value.controllerActive,false);
       return report.value;
     };
     const joined={conversationId:currentCWork.draft.conversationId,requestId:randomUUID(),targets:[lateTarget,target],text:lateText};
     let joinedMember='',downloadMember='',enteredDownload=()=>{},resumeDownload=()=>{};
     const downloadWriting=new Promise<void>(resolve=>{enteredDownload=resolve;});
     const holdDownload=new Promise<void>(resolve=>{resumeDownload=resolve;});
     releaseSharedDownload=resumeDownload;
     const originalTool=RepairTools.prototype.call;
     t.mock.method(RepairTools.prototype,'call',async function(this:RepairTools,...args:Parameters<RepairTools['call']>){
       const result=await originalTool.apply(this,args);
       if(downloadMember&&args[0].tool==='tongxu_run_tests'&&this.workspace.includes('/executions/supplement-'+downloadMember+'/')){
         enteredDownload();await holdDownload;
       }
       return result;
     });
     const joinedRows=async()=>{
       const conversation=(await get('/api/project-secretary/conversations/'+joined.conversationId)).value;
       return conversation.supplements;
     };
     const joinedRow=async(id=joinedMember)=>(await joinedRows()).find((row:any)=>row.id===id);
     let enterFix=()=>{},resumeFix=()=>{};
     const enteredFix=new Promise<void>(resolve=>{enterFix=resolve;});
     const holdFix=new Promise<void>(resolve=>{resumeFix=resolve;});
     const available=QueueFormalRoundHost.prototype.fixAvailable;
     const pauseFirstFix=t.mock.method(QueueFormalRoundHost.prototype,'fixAvailable',async function(this:InstanceType<typeof QueueFormalRoundHost>){
       const result=await available.call(this);
       if(result.available){enterFix();await holdFix;}
       return result;
     });
     assert.equal((await post(formalRoute+'/start',{operation:repairOperation})).status,202);
     try{
       await Promise.race([enteredFix,until(async()=>reviewRecords.state(repairOperation),state=>!!state.terminal||state.phase==='waiting')
         .then(()=>assert.fail('formal repair did not reach its original inbox'))]);
       assert.equal((await post('/api/project-secretary/supplement',joined)).status,202);
       const members=(await joinedRows()).filter((row:any)=>row.originalRequestId===joined.requestId);
       assert.equal(members.length,2);
       joinedMember=members.find((row:any)=>canonical(row.target)===canonical(lateTarget)).id;
       downloadMember=members.find((row:any)=>canonical(row.target)===canonical(target)).id;
       assert.equal((await joinedRow()).original.delivered,false);
       assert.equal((await post('/api/project-secretary/review-shared-supplement',{requestId:joined.requestId,member:downloadMember})).status,202);
       await until(async()=>((await get('/api/project-secretary/conversations/'+joined.conversationId)).value.sharedSupplements??[])[0],group=>group?.state==='reviewed');
       assert.equal((await post('/api/project-secretary/review-supplement',{requestId:downloadMember})).status,202);
       await until(()=>joinedRow(downloadMember),row=>row?.original?.ready===true);
       assert.equal((await post('/api/project-secretary/continue-supplements',{target})).status,202);
       await Promise.race([downloadWriting,until(()=>joinedRow(downloadMember),row=>row?.original?.successful===true).then(()=>assert.fail('download work completed before the formal repair checkpoint'))]);
     }finally{resumeFix();pauseFirstFix.mock.restore();}
     const firstRepair=(await terminalReview(repairOperation,'awaiting_publication')).result.fix;
     assert.equal(firstRepair.H0,beforeC);assert.notEqual(firstRepair.H1,beforeC);assert.equal(firstRepair.tested.passed,true);
     const assertRepairTests=(fix:any)=>{
       const work=fix.reviewFixRecord.projectWorkVerification;
       assert.equal(fix.tested.testPlanSha256,formal.entry.repair.testPlanSha256);
       assert.deepEqual(fix.tested.tools.map((tool:any)=>tool.id),['fixture-node-tests']);
       assert.equal(work.tests.passed,true);
       assert.equal(work.tests.testPlanSha256,registeredWork.testPlanSha256);
       assert.deepEqual(work.tests.tools.map((tool:any)=>tool.id),currentWorkTools);
       assert.equal(work.binding.candidate.H,fix.H1);
       assert.equal(work.binding.testedTree,fix.testCandidateBinding.testedTree);
     };
     assertRepairTests(firstRepair);
     const firstFormalDelivery=await joinedRow();
     assert.equal(firstFormalDelivery.original.recipient.sessionId,firstRepair.sessionId);
     assert.deepEqual([firstFormalDelivery.original.delivered,firstFormalDelivery.original.adopted,firstFormalDelivery.original.coveringCandidate],[true,false,null]);
     assert.deepEqual([(await joinedRow(downloadMember)).compiledRequest,(await joinedRow(downloadMember)).original.coveringCandidate],['supplement-'+downloadMember,null]);
     resumeDownload();
     const fixedDownload=await until(()=>joinedRow(downloadMember),row=>!!row?.original?.coveringCandidate);
     assert.equal(fixedDownload.originalRequestId,joined.requestId);
     assert.equal(fixedDownload.original.adopted,true);
     const remote=await sourceFixture(t,'fixture/reception',process.env.TONGXU_TEST_PRESERVE_ORIGINALS==='1');
     // Long real-Docker rounds use a fixture source interval comparable to an
     // installed source. Each simulated publication still polls its exact head.
     remote.profile.pollIntervalMs=180000;
     const events=formal.q.events();
     events.configure(Buffer.from(canonical(remote.profile)));
     const publishRepair=async(fix:any)=>{
       await remote.change({H:fix.H1,B:H,target:formal.live.candidate.target,body:fix.proposedPRBody});
       await git(formal.entry.objects,['fetch','--no-tags',fix.workspace,fix.H1]);
       await formal.packet({H:fix.H1,B:H,sourceAt:new Date().toISOString(),executionAt:new Date().toISOString()});
       const pr=formal.live.candidate.pr,directory=join(formal.store,'source-poll-'+pr+'-'+randomUUID());
       const poll=events.beginPoll(pr,directory,true);
       assert.equal(poll.started,true);
       if(!poll.started)throw new Error('fixture_pr_poll_not_started');
       const observation=await readEventSource(remote.profile,pr,directory,poll.knownPublished);
       assert.equal(events.observe(pr,poll.sequence,observation).complete,true);
       events.reconcilePackets();
       formal.live.candidate.H=fix.H1;
       formal.live.observation=observation;
       const advance=FormalReviewControls.prototype.advance;
       const overlap=publishedRecovery==='first-input'?t.mock.method(FormalReviewControls.prototype,'advance',function(this:FormalReviewControls,explicit=true,id?:string){
         if(!explicit||!id)return advance.call(this,explicit,id);
         return Promise.all([advance.call(this,false,id),advance.call(this,true,id)]).then(()=>{});
       }):undefined;
       try{
         const check=await post(formalRoute+'/check',{});
         assert.equal(check.status,200,JSON.stringify(check.value));
       }finally{overlap?.mock.restore();}
     };
     const formalSuccessor=async(operation:string,phase:string)=>{
       const successor=await until(async()=>reviewRecords.latestEntryOperation(formal.entry.id),id=>!!id&&id!==operation);
       assert.ok(successor);
       assert.equal(reviewRecords.state(successor).request.previousOperation,operation);
       return terminalReview(successor,phase);
     };
     await publishRepair(firstRepair);
     const intermediate=await formalSuccessor(repairOperation,'awaiting_publication');
     const repair=intermediate.result.fix;
     assert.equal(repair.H0,firstRepair.H1);assert.notEqual(repair.H1,firstRepair.H1);assert.equal(repair.tested.passed,true);
     assertRepairTests(repair);
     assert.notEqual(firstRepair.sessionId,repair.sessionId);
     await publishRepair(repair);
     const reviewedRepair=await formalSuccessor(intermediate.operation,'pass');
     const currentProof=reviewedRepair.material.sourceEvidence.projectWorkTests;
     assert.equal(currentProof.candidate,repair.H1);
     assert.equal(currentProof.binding.testPlanSha256,registeredWork.testPlanSha256);
     const fresh={conversationId:joined.conversationId,requestId:randomUUID(),target:lateTarget,text:'Fresh supplement after both repairs.'};
     assert.equal((await post('/api/project-secretary/supplement',fresh)).status,202);
     const freshState=await joinedRow(fresh.requestId);
     assert.equal(freshState.original.continuationBase,repair.H1);
     assert.equal(freshState.original.delivered,false);
     assert.equal((await post('/api/project-secretary/cancel-supplement',{requestId:fresh.requestId})).status,200);
     const needsReview=await joinedRow();
     assert.equal(needsReview.original.continuationBase,repair.H1);
     assert.equal(needsReview.original.recipient.sessionId,firstRepair.sessionId);
     const beforeEvidence=join(formal.q.formalReviews().state(repairOperation).request.directory,'round-1-correctness-initial','stdout.ndjson');
     const originalEvidence=await readFile(beforeEvidence);
     const reviewJoined=()=>post('/api/project-secretary/review-supplement',{requestId:joinedMember});
     await rename(beforeEvidence,beforeEvidence+'.missing');
     try{
       const blocked=await joinedRow();
       assert.equal(blocked.original.reason,'formal_repair_supplement_lineage_pending',JSON.stringify(blocked));
       assert.equal(blocked.original.ready,false);
       const withheld=await reviewJoined();
       assert.equal(withheld.status,503,JSON.stringify(withheld.value));
       assert.equal(withheld.value.error,'formal_repair_supplement_lineage_pending');
       assert.equal((await post('/api/project-secretary/continue-supplements',{target:lateTarget})).status,202);
       assert.equal((await joinedRow()).compiledRequest,null);
     }finally{await rename(beforeEvidence+'.missing',beforeEvidence);}
     assert.deepEqual(await readFile(beforeEvidence),originalEvidence);
     await app.close();
     app=await startWorkbench(planPath,undefined,formalDependencies);
     url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};
     await get('/api/github/projects');
     const coldFormal=await get('/api/formal-review');
     assert.equal(coldFormal.status,200,JSON.stringify(coldFormal.value));
     const admitted=await reviewJoined();
     assert.equal(admitted.status,202,JSON.stringify(admitted.value));
     const readyJoined=await until(()=>joinedRow(),row=>row?.original?.ready===true);
     assert.equal(readyJoined.compiledRequest,null);
     assert.equal(readyJoined.original.continuationBase,repair.H1);
     assert.equal(readyJoined.original.recipient.sessionId,firstRepair.sessionId);
     assert.equal(readyJoined.original.adopted,false);
     const compiledJoined='supplement-'+joinedMember;
     const beginJoined=IssueImplementationControls.prototype.begin;
     const leavePrepared=t.mock.method(IssueImplementationControls.prototype,'begin',async function(this:IssueImplementationControls,source:string,id:string){
       if(source===lateTarget.source&&id===compiledJoined)return {id,controllerActive:false,registrationIsNotExecution:true};
       return beginJoined.call(this,source,id);
     });
     const checkOrdinary=async()=>{
       const q=await QueueStore.open(entryC.store);
       try{return q.issueImplementations().state(lateTarget.source,compiledJoined);}finally{q.close();}
     };
     try{
       assert.equal((await post('/api/project-secretary/continue-supplements',{target:lateTarget})).status,202);
       const prepared=await until(()=>joinedRow(),row=>row?.compiledRequest===compiledJoined&&row.original?.status==='prepared');
       assert.deepEqual([prepared.original.delivered,prepared.original.adopted,prepared.original.coveringCandidate],[false,false,null]);
       assert.equal(await exists(join((await checkOrdinary()).plan.operationRoot,'implementer')),false);
       assert.equal((await detail(c)).resultStatus.current,false);
       assert.equal((await formalReport(reviewedRepair.operation)).value.projectCriteriaStatus,'unknown');
     }finally{leavePrepared.mock.restore();}
     const pendingRequest=await checkOrdinary();
     await app.close();
     app=await startWorkbench(planPath,undefined,formalDependencies);
     url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};
     await get('/api/github/projects');
     const resumed=await joinedRow();
     assert.equal(resumed.compiledRequest,compiledJoined);
     assert.equal(resumed.original.resumable,true,JSON.stringify(resumed.original));
     assert.equal(resumed.original.originalFormalDelivery.recipient.sessionId,firstRepair.sessionId);
     const continueJoined=()=>post('/api/project-secretary/continue-supplements',{target:lateTarget});
     const workRoute='/api/project-work/'+c,native=join(pendingRequest.plan.operationRoot,'implementer');
     const modelTurns=async(directory:string)=>(await readFile(join(directory,'stdin.ndjson'),'utf8')).trim().split('\n')
       .map(line=>JSON.parse(line)).filter(line=>line.method==='turn/start');
     if(publishedRecovery==='first-input'||publishedRecovery==='revoked'){
       const request=LiveProcess.prototype.request;
       let usageReads=0;
       const interrupt=t.mock.method(LiveProcess.prototype,'request',function(this:LiveProcess,...args:Parameters<typeof request>){
         const response=request.apply(this,args);
         return this.directory===native&&args[0]==='account/rateLimits/read'&&++usageReads===2?
           response.then(async value=>{await this.close();return value;}):response;
       });
       try{
         assert.equal((await continueJoined()).status,202);
         await until(()=>detail(c),view=>view.execution.requests.some((row:any)=>row.id===compiledJoined&&!row.controllerActive&&row.reason==='executor_closed'));
       }finally{interrupt.mock.restore();}
       assert.equal((await modelTurns(native)).length,0);
       assert.equal((await checkOrdinary()).phase,'active_or_unknown');
       await app.close();app=await startWorkbench(planPath,undefined,formalDependencies);
       url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};
       await get('/api/github/projects');
       const resume=()=>post(workRoute+'/continue-first-input',{requestId:compiledJoined});
       assert.equal((await detail(c)).firstInputContinuation.eligible,true);
       const wirePath=join(native,'stdin.ndjson'),hidden=wirePath+'.withheld',originalWire=await readFile(wirePath);
       await rename(wirePath,hidden);
       try{
         assert.equal((await detail(c)).firstInputContinuation.eligible,false);
         await resume();
         await until(()=>detail(c),view=>!view.execution.requests.find((row:any)=>row.id===compiledJoined)?.controllerActive);
         assert.equal(await exists(join(pendingRequest.plan.operationRoot,'first-input','native')),false);
       }finally{await rename(hidden,wirePath);}
       if(publishedRecovery==='revoked'){
         const dispatch=IssueImplementations.prototype.firstInputDispatch;
         const refusal=t.mock.method(IssueImplementations.prototype,'firstInputDispatch',function(this:IssueImplementations,...args:Parameters<typeof dispatch>){
           const result=dispatch.apply(this,args);
           if(args[1]===compiledJoined)revokeInOtherProcess(pendingRequest.plan.operationRoot);
           return result;
         });
         try{
           assert.equal((await resume()).status,202);
           await until(()=>detail(c),view=>view.execution.requests.some((row:any)=>row.id===compiledJoined&&!row.controllerActive&&row.reason==='repair_revoked'));
           const replacement=(await checkOrdinary()).firstInputContinuation.nativeDirectory;
           assert.equal((await modelTurns(replacement)).length,0);
           assert.deepEqual(await readFile(wirePath),originalWire);
           await resume();
           await until(()=>detail(c),view=>!view.execution.requests.find((row:any)=>row.id===compiledJoined)?.controllerActive);
           assert.equal((await modelTurns(replacement)).length,0);
         }finally{refusal.mock.restore();}
         return;
       }
       assert.equal((await resume()).status,202);
     }else{
       assert.equal((await continueJoined()).status,202);
     }
     if(publishedRecovery==='correction'){
       const failed=await until(()=>detail(c),view=>view.validationFailure?.requestId===compiledJoined&&view.validationFailure.eligible);
       assert.equal(failed.validationFailure.tests.executionHealthy,true);
       assert.equal(failed.validationFailure.tests.passed,false);
       const prior=await checkOrdinary(),failedResult=prior.validationFailure.testsDirectory+'/result.json';
       const originalFailure=await readFile(failedResult),originalWire=await readFile(join(native,'stdin.ndjson'));
       assert.equal((await modelTurns(native)).length,1);
       const failedMember=(await joinedRow()).original;
       assert.deepEqual([failedMember.delivered,failedMember.adopted,failedMember.coveringCandidate],[true,true,null]);
       assert.equal(failedMember.recipient.work,lateTarget.source);
       await app.close();app=await startWorkbench(planPath,undefined,formalDependencies);
       url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};
       await get('/api/github/projects');
       assert.equal((await post(workRoute+'/correct-validation',{requestId:compiledJoined})).status,202);
       await until(checkOrdinary,row=>!!row.result||!!row.reason);
       const corrected=await checkOrdinary();
       assert.equal(corrected.result?.status,'completed',JSON.stringify({phase:corrected.phase,reason:corrected.reason}));
       assert.equal((await modelTurns(corrected.validationCorrection.nativeDirectory)).length,1);
       assert.deepEqual(await readFile(failedResult),originalFailure);
       assert.deepEqual(await readFile(join(native,'stdin.ndjson')),originalWire);
       await post(workRoute+'/correct-validation',{requestId:compiledJoined});
       assert.equal((await modelTurns(corrected.validationCorrection.nativeDirectory)).length,1);
     }
     const finishedJoined=await until(()=>joinedRow(),row=>!!row?.original?.coveringCandidate);
     const cFinal=await until(()=>detail(c),value=>value.resultStatus.current&&value.draft.delivery.H===finishedJoined.original.coveringCandidate);
     const joinedReport=cFinal.execution.reports.find((row:any)=>row.H1===cFinal.draft.delivery.H);
     assert.equal(joinedReport.H0,repair.H1);
     const completed=await checkOrdinary();
     assert.equal(completed.operation,pendingRequest.operation);
     assert.equal(completed.requestSha256,pendingRequest.requestSha256);
     if(publishedRecovery==='first-input'){
       assert.equal((await modelTurns(native)).length,0);
       const replacement=completed.firstInputContinuation.nativeDirectory;
       assert.equal((await modelTurns(replacement)).length,1);
       await post(workRoute+'/continue-first-input',{requestId:compiledJoined});
       assert.equal((await modelTurns(replacement)).length,1);
     }else assert.equal((await modelTurns(native)).length,1);
     assert.equal(joinedReport.tests.tools.some((tool:any)=>tool.id==='fixture-node-tests'),true);
     for(const id of currentWorkTools)assert.equal(joinedReport.tests.tools.some((tool:any)=>tool.id===id),true);
     assert.equal(finishedJoined.original.originalFormalDelivery.recipient.sessionId,firstRepair.sessionId);
     assert.match(await git(repair.workspace,['show',repair.H1+':sample.js']),/reviewedTwice=true/);
     assert.equal(finishedJoined.original.sharedDecisionSha256,fixedDownload.original.sharedDecisionSha256);
     assert.match(finishedJoined.original.sharedDecisionSha256,/^[a-f0-9]{64}$/);
     assert.ok(cFinal.sharedRequests.some((receipt:any)=>receipt.requestId===joined.requestId));
     if(publishedRecovery==='correction'){
       repository.defaultBranchRef={name:'fixture',target:{oid:H}};
       const combined=await post('/api/project-secretary/verify-shared-supplement',{requestId:joined.requestId});
       assert.equal(combined.status,200,JSON.stringify(combined.value));
       assert.equal(combined.value.state,'tested',JSON.stringify(combined.value));
       const scope={...scopedProject,repository:{...scopedProject.repository,defaultBranch:'fixture',defaultHead:H}};
       const original=await ProjectWorkStore.open(config.root,true);
       const [binding]=original.sharedIntegrations(scope,joined.requestId,combined.value.H);original.close();
       assert.ok(binding?.shared);
       const anchor=binding.shared.members.find(member=>member.workId===binding.workId)!,
         target=binding.shared.group.members.find(member=>member.target.source===anchor.result.source)!.target;
       const configuration=formal.q.formalDeliveryContexts().find(context=>context.plan.path===planPath);
       assert.ok(configuration);
       const {storedDeliveryWork}=await import('../../src/formal-delivery-work.js');
       const candidate={repository:scope.repository.fullName,H:binding.H,B:binding.source.B,target:binding.source.target};
       const consumer=storedDeliveryWork(configuration,{candidate,previousOperation:null,executionKind:'fixture',projectCombination:binding,
         projectWork:{id:binding.workId,account:scope.account.id,repository:scope.repository.id,nodeId:scope.repository.nodeId,target}},
       binding.workId===c?cFinal.draft.issue:(await detail(b)).draft.issue,async()=>scope);
       const originalInputs=await readFile(f.trace),check=await consumer.verify(binding);
       check();assert.equal(check.test?.testPlanSha256,combined.value.tests.testPlanSha256);
       assert.deepEqual(await readFile(f.trace),originalInputs);
       t.diagnostic(JSON.stringify({receipt:joined.requestId,returnedRepair:repair.H1,independentHead:binding.H,
         independentTree:combined.value.T,originalFailureRetained:true,newIndependentInputs:0}));
     }
     t.diagnostic(JSON.stringify({sharedRequest:joined.requestId,formalHistory:[beforeC,firstRepair.H1,repair.H1],repairSessions:[firstRepair.sessionId,repair.sessionId],
       sharedDecisionSha256:finishedJoined.original.sharedDecisionSha256,formalMember:joinedMember,downloadMember,downloadRecipient:fixedDownload.original.recipient,downloadAdopted:fixedDownload.original.requirementSha256,
       downloadCovered:fixedDownload.original.coveringCandidate,recipient:finishedJoined.original.recipient,adopted:finishedJoined.original.requirementSha256,covered:cFinal.draft.delivery.H}));
     }
     await publishedHandoff(receiptC,targetC as Parameters<typeof publishedHandoff>[1],target as Parameters<typeof publishedHandoff>[2]);
     t.diagnostic(JSON.stringify({approvedOnce:ownerURLs.length,A:{work:a,issue:201,stopped:true},B:{work:b,issue:202,originalH1:finished.draft.delivery.H,revisedH1:result.H1,requestId,recipient:delivered.original.recipient,adoptedRequirement:hash(amendment),reviewRun:reviewed.run},C:{work:c,issue:203,H1:unrelated.draft.delivery.H},shared:{requestId:shared.requestId,savedTargets:linked.map((row:any)=>row.target.source)},bothRegisteredTests:result.tests.tools.map((tool:any)=>tool.id),integration:{original:H,candidate:workHead,cleanBase:nextBase,tree:clean.value.tree,conflictingBase,conflictPaths:conflict.value.paths}}));
   }finally{for(const open of release.values())open();releaseSupplement();releaseSharedDownload();}
   return;
 }
 if(fault==='preparation-typed-retry'){
   const scope={account,repository:{id:1,nodeId:'R_FIRST',fullName:'fixture/reception',defaultHead:H},generation:1} as any,store=await ProjectWorkStore.open(config.root),draft=store.get(scope,first.requestId),directory=join(config.root,'works',first.requestId,'version-1','preparation');await mkdir(directory,{recursive:true});
   const source={path:f.objects,H,repository:'fixture/reception'},T=await git(f.objects,['rev-parse',H+'^{tree}']),validationEnvironment=await prepareWorkEnvironment(docker,join(directory,'environment'),H,T,{start:effect=>effect()}),input={kind:'project_work_engineering_preparation',preparationVersion:3,source,issue:draft.issue,userGoal:first.goal,files:[],validationEnvironment,validationInvocation:workValidationInvocation(docker.node),materialBudgets:workPreparationBudgets},bytes=canonical(input);await writeFile(join(directory,'input.json'),bytes);
   const candidate={kind:'local-git' as const,repository:'local/project-work-preparation',pr:null,H,B:H,target:'preparation'},session=await BoundedCodexSession.start({executable:f.config.codexExecutable,directory:join(directory,'native'),operation:directory,candidate,role:'verifier_fact',projectPreparation:true,system:workPreparationInstructionsV3,inputManifestSha256:hash(bytes),scopeSource:'Synthetic old preparation',arrangementSource:'Read-only historical tuple fixture',disabledMcpServers:[],allowedInstructionSources:[],timeoutMs:10000,executionKind:'fixture',beforeTurn:async()=>{},gate:{check:async()=>{},call:async()=>({success:true,contentItems:[{type:'inputText',text:'{}'}]})}});try{await session.turn(bytes,candidate,findingSchema);}finally{await session.close();}
   store.save(scope,{...draft,version:1,stage:'needs_input',problem:'project_work_proposal_json_invalid',preparation:{directory,H,repositoryPath:f.objects,inputSha256:hash(bytes),verification:docker,pid:process.pid}},draft.revision);assert.throws(()=>store.get({...scope,account:{...account,id:999}},draft.id),/outside_project/);store.close();
   const before=await readFile(join(directory,'native/completed.json'));await get('/api/project-work/'+draft.id);assert.equal((await post('/api/project-work/'+draft.id+'/prepare',{goal:first.goal})).status,202);await wait(draft.id,'prepared');const next=(await get('/api/project-work/'+draft.id)).value,input2=JSON.parse(await readFile(join(next.draft.preparation.directory,'input.json'),'utf8'));
   assert.equal(next.draft.version,2);assert.equal(input2.preparationVersion,4);assert.equal(input2.previousPreparation.report,rejectedLegacyReport);assert.equal(input2.previousPreparation.reportSha256,hash(rejectedLegacyReport));assert.equal(input2.previousPreparation.captureSha256,hash(before));assert.equal(next.draft.catalog==null,true);assert.equal(ownerURLs.length,0);assert.equal(JSON.parse(await readFile(originals,'utf8')).length,0);assert.deepEqual(await readFile(join(directory,'native/completed.json')),before);
   const trace=await readFile(f.trace);await get('/api/project-work/'+draft.id);await get('/api/project-work/'+draft.id);assert.deepEqual(await readFile(f.trace),trace);
   // The immediately preceding ready V4 cannot be skipped to reuse old V3.
   assert.equal((await post('/api/project-work/'+draft.id+'/prepare',{goal:first.goal})).status,202);await wait(draft.id,'needs_input');const newest=(await get('/api/project-work/'+draft.id)).value,input3=JSON.parse(await readFile(join(newest.draft.preparation.directory,'input.json'),'utf8'));assert.equal(newest.draft.version,3);assert.equal(input3.previousPreparation.omitted,'project_work_previous_already_prepared');assert.equal(input3.previousPreparation.report,undefined);assert.equal(ownerURLs.length,0);assert.equal(newest.draft.catalog==null,true);assert.equal((await post('/api/project-work/'+draft.id+'/prepare',{goal:first.goal})).status,202);await wait(draft.id,'prepared');const final=(await get('/api/project-work/'+draft.id)).value,input4=JSON.parse(await readFile(join(final.draft.preparation.directory,'input.json'),'utf8'));assert.equal(final.draft.version,4);assert.equal(input4.previousPreparation.report,newest.draft.preparation.proposal.report);assert.equal(input4.previousPreparation.report.includes(newest.draft.preparation.proposal.validation.script),false);assert.notEqual(input4.previousPreparation.report,rejectedLegacyReport);assert.equal(ownerURLs.length,0);assert.equal(final.draft.catalog==null,true);return;
 }
 let secondWorkId='';
 for(const n of [201,202]){
   if(fault==='implementation-ai'&&n===202)await chooseImplementer('fixture-astra');
   let id=first.requestId;if(n===202){const second=await post('/api/project-work/create',{...first,requestId:randomUUID(),issueNumber:n});assert.equal(second.status,200);id=second.value.id;secondWorkId=id;}
   let preapprovedIssue:any;
   if(readonlyFirstRegistered){
     const route='/api/project-work/'+id,draft=(await get(route)).value.draft;
     assert.equal((await post(route+'/review-issue',{issueBodySha256:draft.issue.bodySha256})).status,202);
     preapprovedIssue=await approveIssue(id);
     assert.equal(ownerURLs.length,0);
     assert.equal((await post(route+'/prepare',{goal:first.goal,projectDevelopment:true})).status,202);
   }else assert.equal((await post('/api/project-work/'+id+'/prepare',{goal:first.goal})).status,202);
   if(fault==='preparation-questions'){
     await wait(id,'needs_input');const rejected=(await get('/api/project-work/'+id)).value,originalDirectory=rejected.draft.preparation.directory,original=await readFile(join(originalDirectory,'native/stdout.ndjson')),trace=await readFile(f.trace);
     assert.equal(rejected.draft.problem,'controlled_result_not_final:non_terminal_agent_message');assert.equal(rejected.draft.preparation.proposal==null,true);assert.equal(rejected.draft.catalog==null,true);assert.equal(await exists(join(originalDirectory,'native/completed.json')),false);assert.equal(rejected.preparationDiagnostic.accepted,false);assert.equal(rejected.preparationDiagnostic.questions.length,1);
     await app.close();app=await startWorkbench(planPath,undefined,dependencies);url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};await get('/api/github/projects');
     assert.deepEqual((await get('/api/project-work/'+id)).value.preparationDiagnostic,rejected.preparationDiagnostic);assert.deepEqual(await readFile(f.trace),trace);
     assert.equal((await post('/api/project-work/'+id+'/prepare',{goal:'Explicit answer for the same work next version.'})).status,202);await wait(id,'prepared');const next=(await get('/api/project-work/'+id)).value;assert.equal(next.draft.version,2);assert.equal(next.history[0].version,1);assert.deepEqual(next.history[0].preparationDiagnostic,rejected.preparationDiagnostic);assert.deepEqual(await readFile(join(originalDirectory,'native/stdout.ndjson')),original);assert.equal(JSON.parse(await readFile(originals,'utf8')).length,0);assert.equal((await readFile(f.trace,'utf8')).split('model-input').length-1,2);return;
   }
   await wait(id,'prepared');let detail=(await get('/api/project-work/'+id)).value;
   if(preparationRetag){
     const original=imageId(tag!),alternate=imageId(registeredImage),preparation=detail.draft.preparation.directory;
     assert.notEqual(original,alternate);
     assert.equal(JSON.parse(await readFile(join(preparation,'input.json'),'utf8')).validationEnvironment.imageId,original);
     dockerCommand('image','tag',registeredImage,tag!);
     assert.equal(imageId(tag!),alternate);
     assert.equal((await post('/api/project-work/'+id+'/recheck',{})).status,202);
     await wait(id,'prepared');detail=(await get('/api/project-work/'+id)).value;
     const receipt=detail.draft.currentCheck;
     assert.ok(receipt);
     assert.equal(JSON.parse(await readFile(join(dirname(receipt.path),'environment','observation.json'),'utf8')).imageId,original);
   }
   if(fault==='preparation-large-file'){
     const directory=detail.draft.preparation.directory,original=await readFile(join(directory,'native/completed.json'));
     const reads=JSON.parse(await readFile(join(directory,'observations.json'),'utf8')).map((entry:any)=>entry.data);
     assert.deepEqual(reads.slice(0,5).map((entry:any)=>entry.path),['large-validation.mjs','large-validation.mjs','large-validation.mjs','large-validation.mjs','missing-selected-test.mjs']);
     assert.deepEqual(reads[2].matches,[{startByte:65535,byteCount:7}]);
     assert.equal(reads[3].text,'界read');
     assert.equal(reads[3].object,await git(f.objects,['rev-parse',H+':large-validation.mjs']));
     assert.equal(reads[3].sha256,hash('界read'));
     assert.equal(reads[5].unavailable,'invalid_text_search');
     assert.equal(reads.at(-4).unavailable,'preparation_material_budget_remaining');
     assert.equal(reads.at(-3).path,'src/normalize.mjs');assert.equal(reads.at(-3).H,H);
     assert.ok(reads.at(-2).text);assert.equal(reads.at(-1).unavailable,'preparation_material_budget_remaining');
     const raw=(await readFile(join(directory,'native/stdout.ndjson'),'utf8')).trim().split('\n').map(l=>JSON.parse(l));
     const oversized=raw.filter(m=>m.method==='item/tool/call'&&Buffer.byteLength(m.params.arguments.contains??'')===800000);
     assert.equal(oversized.length,2);
     await app.close();app=await startWorkbench(planPath,undefined,dependencies);url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};
     await get('/api/github/projects');
     assert.equal((await get('/api/project-work/'+id)).value.draft.stage,'prepared');
     assert.deepEqual(await readFile(join(directory,'native/completed.json')),original);
     assert.equal(ownerURLs.length,0);
     const route='/api/project-work/'+id;
     const prepared=(await get(route)).value;
     assert.equal(prepared.draft.preparation.preparationVersion,5);
     const preparationInput=JSON.parse(await readFile(join(directory,'input.json'),'utf8'));
     assert.equal(preparationInput.validationInvocation.kind,'node-esm-eval-cwd-v2');
     assert.match(preparationInput.validationInvocation.sourceByScope.project,/Full candidate checkout/);
     assert.match(preparationInput.validationInvocation.sourceByScope.files,/Only selected material/);
     assert.deepEqual(preparationInput.materialBudgets.selectedFileBytes,{project:512*1024,files:256*1024});
     assert.ok(prepared.draft.preparation.proposal.materialPaths.includes('large-validation.mjs'));
     await approveIssue(id);
     const request={version:prepared.draft.version,proposalSha256:prepared.draft.preparation.proposalDigest};
     const fileScoped=await post(route+'/start',request);
     assert.equal(fileScoped.status,503);
     assert.equal(fileScoped.value.error,'project_work_file_not_readable');
     assert.equal(ownerURLs.length,0);
     assert.equal((await post(route+'/start',{...request,projectDevelopment:true})).value.waitingForOwner,true);
     const token=new URL(ownerURLs[0]!).hash.slice(1);
     assert.equal((await fetch(url.origin+'/api/project-owner/approve',{method:'POST',
       headers:{Authorization:'Owner '+token,Origin:url.origin,'Content-Type':'application/json'},body:'{}'})).status,202);
     await wait(id,'delivered');
     const done=(await get(route)).value,report=done.execution.reports[0];
     const catalog=JSON.parse(await readFile(done.draft.catalog.path,'utf8'));
     assert.equal(catalog.entries[0].projectFiles,true);
     assert.ok(catalog.entries[0].materialPaths.includes('large-validation.mjs'));
     assert.equal(report.tests.passed,true);
     assert.equal(await git(f.objects,['rev-parse',report.H1+':large-validation.mjs']),reads[3].object);
     return;
   }
   if(fault==='validation-restart-current'){await post('/api/project-work/'+id+'/recheck',{});await wait(id,'prepared');detail=(await get('/api/project-work/'+id)).value;assert.ok(detail.draft.currentCheck);}
   if(fault==='expiry-a'){
     const scoped={account,repository:{id:1,nodeId:'R_FIRST',fullName:'fixture/reception',defaultHead:H},generation:1} as any,store=await ProjectWorkStore.open(config.root),d=store.get(scoped,id),oldAt=new Date(Date.now()-2*86400000).toISOString();store.save(scoped,{...d,preparation:{...d.preparation!,observedAt:oldAt}},d.revision);store.close();
     const before=(await readFile(f.trace,'utf8')).split('model-input').length-1,original=await readFile(join(d.preparation!.directory,'native/completed.json'));
     assert.equal((await post('/api/project-work/'+id+'/start',{version:d.version,proposalSha256:detail.draft.preparation.proposalDigest})).value.error,'project_work_preparation_expired_recheck');
     await post('/api/project-work/'+id+'/recheck',{});await wait(id,'prepared');detail=(await get('/api/project-work/'+id)).value;assert.ok(detail.draft.currentCheck);assert.equal(detail.draft.preparation.observedAt,oldAt);assert.deepEqual(await readFile(join(d.preparation!.directory,'native/completed.json')),original);assert.equal((await readFile(f.trace,'utf8')).split('model-input').length-1,before);
     const check=JSON.parse(await readFile(detail.draft.currentCheck.path,'utf8')),methods=(await readFile(join(check.binding.metadataDirectory,'stdin.ndjson'),'utf8')).trim().split('\n').map(x=>JSON.parse(x).method);assert.deepEqual(methods,['initialize','initialized','account/read','config/read','account/rateLimits/read']);const savedNow=Date.now;try{Date.now=()=>Date.parse(check.expiresAt)+1;assert.throws(()=>assertWorkCurrent(detail.draft.currentCheck),/expired/);Date.now=()=>Date.parse(check.observedAt)-60001;assert.throws(()=>assertWorkCurrent(detail.draft.currentCheck),/expired/);}finally{Date.now=savedNow;}const sealed=await readFile(detail.draft.currentCheck.path);await writeFile(detail.draft.currentCheck.path,'{}');assert.equal((await post('/api/project-work/'+id+'/start',{version:detail.draft.version,proposalSha256:detail.draft.preparation.proposalDigest})).status,503);await writeFile(detail.draft.currentCheck.path,sealed);
   }
   assert.deepEqual(detail.draft.preparation.proposal.allowedPaths,readonlyFirstRegistered?[]:proposal.allowedPaths);const confirm={version:detail.draft.version,proposalSha256:detail.draft.preparation.proposalDigest};
   if(fault==='expiry-a'){
     const preview=ProjectWork.prototype.confirmation,start=ProjectWork.prototype.start;let starts=0;
     // An active snapshot may arrive after the observed job has finished.
     ProjectWork.prototype.confirmation=async()=>({active:true,alreadyAuthorized:undefined,currentCheckSha256:undefined});ProjectWork.prototype.start=async function(...args){starts++;return start.apply(this,args);};
     try{const active=await post('/api/project-work/'+id+'/start',confirm);assert.equal(active.status,202);assert.equal(active.value.active,true);assert.equal(starts,0);assert.equal(ownerURLs.length,0);assert.equal(JSON.parse(await readFile(originals,'utf8')).length,0);assert.equal((await readFile(f.trace,'utf8')).split('model-input').length-1,1);}finally{ProjectWork.prototype.confirmation=preview;ProjectWork.prototype.start=start;}
   }
   const traceModelInputs=(bytes:Buffer)=>bytes.toString().trim().split('\n').filter(Boolean)
     .map(line=>JSON.parse(line)).filter(frame=>frame.kind==='model-input');
   const modelInputs=async()=>traceModelInputs(await readFile(f.trace));
   const nativeInputs=(bytes:Buffer,method:'turn/start'|'session/prompt')=>bytes.toString().trim().split('\n').filter(Boolean)
     .map(line=>JSON.parse(line)).filter(frame=>frame.method===method).map(frame=>{
       const blocks=method==='turn/start'?frame.params.input:frame.params.prompt;
       assert.equal(blocks.length,1);
       return {session:frame.params.threadId??frame.params.sessionId,data:JSON.parse(blocks[0].text.trim().split('\n').at(-1)!)};
     });
   const projectApproval=projectReadonly?await (async()=>{
     const prepared=readonlyFirstRegistered?[]:await modelInputs();
     assert.equal(prepared.length,readonlyFirstRegistered?0:1);
     const preparationDirectory=join(detail.draft.preparation.directory,'native');
     const preparationPath=join(preparationDirectory,'stdin.ndjson');
     const evidence=new Map<string,Buffer>();
     const expectedIssue={number:detail.draft.issue.number,body:detail.draft.issue.body,
       bodySha256:detail.draft.issue.bodySha256,url:detail.draft.issue.url};
     assert.equal(hash(expectedIssue.body),expectedIssue.bodySha256);
     if(readonlyFirstRegistered){
       assert.equal(await exists(preparationDirectory),false);
       assert.equal(detail.draft.preparation.registeredValidation.kind,'reviewed_issue_test');
       assert.equal(detail.draft.preparation.registeredDevelopment,undefined);
     }else{
       const preparation=await readFile(preparationPath),preparationInputs=nativeInputs(preparation,'turn/start');
       assert.equal(preparationInputs.length,1);
       assert.equal(preparationInputs[0]!.data.preparationVersion,5);
       assert.deepEqual(preparationInputs[0]!.data.issue,detail.draft.issue);
       evidence.set(preparationPath,preparation);
       const preparationOutput=join(preparationDirectory,'stdout.ndjson');
       evidence.set(preparationOutput,await readFile(preparationOutput));
     }

     const review=preapprovedIssue??await approveIssue(id);
     const reviewed=await modelInputs();
     assert.deepEqual(reviewed.slice(0,prepared.length),prepared);
     assert.deepEqual(reviewed.slice(prepared.length).map(({role,turn})=>({role,turn})),
       [{role:'review',turn:1},{role:'review',turn:2}]);
     const work=join(config.root,'works',id);
     const paths=(await readdir(work,{withFileTypes:true})).filter(entry=>entry.isDirectory()&&entry.name.startsWith('issue-review-'));
     assert.equal(paths.length,1,'one review of the exact pre-implementation Issue');
     const reviewRoot=join(work,paths[0]!.name),requestPath=join(reviewRoot,'request.json'),requestBytes=await readFile(requestPath);
     const request=JSON.parse(requestBytes.toString());
     assert.deepEqual(request.material,{work:id,repository:repository.full_name,head:H,goal:first.goal,issue:expectedIssue});
     assert.equal(review.executionKind,'fixture');
     assert.equal(request.executionKind,review.executionKind);
     assert.equal(review.workflowRevision,detail.draft.preparation.workflowPrompt.revision);
     assert.equal(request.correctness.revision,review.workflowRevision);
     assert.equal(request.minimality.revision,review.workflowRevision);
     assert.equal(request.peer.tool,'kimi');
     assert.equal(request.peer.executable,issuePeer!.binary);
     evidence.set(requestPath,requestBytes);
     for(const [seat,use,command,method,other] of [
       ['correctness','issue_review_completion',f.config.codexExecutable,'turn/start','minimality'],
       ['minimality','issue_review_minimality',issuePeer!.binary,'session/prompt','correctness'],
     ] as const){
       const directory=join(reviewRoot,seat),wirePath=join(directory,'stdin.ndjson'),wire=await readFile(wirePath);
       evidence.set(wirePath,wire);
       const outputPath=join(directory,'stdout.ndjson');
       evidence.set(outputPath,await readFile(outputPath));
       assert.equal(JSON.parse(await readFile(join(directory,'launch.json'),'utf8')).command,command);
       assert.equal(request[seat].use,use);
       const input=nativeInputs(wire,method),materialSha=hash(canonical(request.material));
       assert.equal(input.length,2,'one initial review and one exchange on each original seat');
       assert.equal(review[seat].initial.verdict,'PASS');
       assert.equal(review[seat].exchanged.verdict,'PASS');
       assert.equal(review[seat].exchanged.reviewedInputSha256,materialSha);
       for(const turn of input){
         assert.equal(turn.session,review[seat].sessionId);
         assert.deepEqual(turn.data.material,request.material);
         assert.equal(turn.data.reviewedInputSha256,materialSha);
       }
       assert.equal(input[0]!.data.peer,null);
       assert.deepEqual(input[1]!.data.peer,review[other].initial);
     }
     return {review,reviewed,evidence,peerWire:join(reviewRoot,'minimality','stdin.ndjson'),expectedIssue};
   })():null;
   const assertReviewRetained=async(review:unknown)=>{
     assert.ok(projectApproval);
     assert.deepEqual(review,projectApproval.review);
     for(const [path,original] of projectApproval.evidence)assert.deepEqual(await readFile(path),original,path);
   };
   const assertImplementationInput=(wire:Buffer,state:any)=>{
     assert.ok(projectApproval);
     const input=nativeInputs(wire,'turn/start');
     assert.equal(input.length,1,'one native implementation send for the registered request');
     const sent=input[0]!;
     assert.equal(sent.data.request.id,state.id);
     assert.equal(sent.data.candidate.H,H);
     const {number,body,bodySha256}=projectApproval.expectedIssue;
     assert.deepEqual(sent.data.request.issue,{number,body,bodySha256,adjudication:state.plan.request.issue.adjudication});
     assert.equal(state.plan.request.workflowPrompt.revision,projectApproval.review.workflowRevision);
     return sent.session as string;
   };
   const start=await post('/api/project-work/'+id+'/start',projectReadonly?{...confirm,projectDevelopment:true}:confirm);assert.equal(start.status,202);assert.equal(start.value.waitingForOwner,true);const ownerURL=new URL(ownerURLs.at(-1)!),capability=ownerURL.hash.slice(1);assert.equal(JSON.stringify(start.value).includes(capability),false);
   assert.equal((await get('/api/project-owner')).status,401);const ownerHeaders={Authorization:'Owner '+capability,Origin:url.origin,'Content-Type':'application/json'};const rejected=await fetch(url.origin+'/api/project-owner/approve',{method:'POST',headers:{...ownerHeaders,Origin:'https://untrusted.invalid'},body:'{}'});assert.equal(rejected.status,403);
   if(fault&&fault!=='receipt-pending'&&!validationFault&&!readonlyFault&&!preparationRetag&&fault!=='implementation-ai'&&fault!=='literal-large'){const hold=fault.startsWith('stop-')?fault.slice(5):fault==='drain'?'adopt-comments':null;await writeFile(originals+'.fault',JSON.stringify(hold?{hold}:fault==='unknown-adopt'?{unknown:true}:{lose:fault==='lost-delegate'?2:1}));if(hold)await writeFile(originals+'.hold','1');}
   const spawn=childProcess.spawn;let receiptFailures=0;
   const resultDirectory=join(config.root,'works',id,'version-1'),resultWorkspace=join(resultDirectory,'result');
   if(fault==='receipt-pending'){
     childProcess.spawn=((command:any,args:any,options:any)=>{if(command==='/usr/bin/git'&&args.includes(resultWorkspace)&&args.includes('checkout')){receiptFailures++;throw Error('fixture_receipt_checkout_interruption');}return spawn(command,args,options);}) as typeof spawn;syncBuiltinESMExports();
     t.after(()=>{childProcess.spawn=spawn;syncBuiltinESMExports();});
   }
   const restartAndAssert=async(failed:any,old:any,q:QueueStore,store:string)=>{
       const originalGrant=await readFile(join(old.plan.request.workspaceRequest.executionRoot,'grant.json')),originalPlan=await readFile(old.plan.path),originalWip=await tree(old.plan.workspace,true),originalRequest=old.requestSha256;
       const originalNative=join(old.plan.operationRoot,'implementer');
       const originalWirePath=join(originalNative,'stdin.ndjson'),originalOutputPath=join(originalNative,'stdout.ndjson');
       const originalWire=projectApproval?await readFile(originalWirePath):null;
       const originalOutput=projectApproval?await readFile(originalOutputPath):null;
       const originalSession=originalWire?assertImplementationInput(originalWire,old):null;
       const beforeRestart=projectApproval?await modelInputs():null;
       const assertOriginalWireRetained=async()=>{
         assert.deepEqual(await readFile(originalWirePath),originalWire);
         assert.deepEqual(await readFile(originalOutputPath),originalOutput);
       };
       const assertUnsentRestart=async()=>{
         // A metadata check may log a process without sending a model turn.
         assert.deepEqual(await modelInputs(),beforeRestart,'recovery checks must not send preparation, review, or implementation');
         await assertOriginalWireRetained();
       };
       if(projectApproval&&beforeRestart){
         await assertReviewRetained(failed.issueReview);
         assert.deepEqual(beforeRestart.slice(0,projectApproval.reviewed.length),projectApproval.reviewed);
         assert.equal(beforeRestart.slice(projectApproval.reviewed.length).length,1,'one implementation after exchanged Issue approval');
       }
       if(fault==='validation-restart'){
         const beforeRefusal=await readFile(f.trace),idle=async()=>{for(let i=0;i<1000;i++){const w=(await get('/api/project-work')).value.works.find((w:any)=>w.id===id);if(!w.active&&w.problem)return;await new Promise(r=>setTimeout(r,10));}throw Error('restart_refusal_timeout');};
         const corrupt=[join(old.plan.workspace,'src/normalize.mjs'),join(old.plan.workspace,'test/normalize.test.mjs'),join(old.validationFailure.nativeDirectory,'completed.json'),join(old.plan.operationRoot,'attempt-1/post-repair-1/result.json'),old.plan.path];
         for(const path of corrupt){const bytes=await readFile(path);await writeFile(path,path.endsWith('.mjs')?Buffer.concat([bytes,Buffer.from('\n// foreign edit\n')]):Buffer.from('{}'));await post('/api/project-work/'+id+'/restart-failure',{});await idle();assert.equal((await get('/api/project-work/'+id)).value.draft.version,1);assert.equal(q.issueImplementations().state(old.source,old.id).result,null);assert.equal(await exists(join(old.plan.workspace,'.git/tongxu-writer.json')),true);assert.deepEqual(await readFile(f.trace),beforeRefusal);await writeFile(path,bytes);}
         const proof=await observeValidationFailure(q.issueImplementations().state(old.source,old.id));await checkValidationWorkspace(proof,true);const path=join(old.plan.workspace,'src/normalize.mjs'),bytes=await readFile(path);await writeFile(path,Buffer.concat([bytes,Buffer.from('\n// changed after asynchronous proof\n')]));assert.throws(()=>q.issueImplementations().closeValidationFailure(old.source,old.id,proof),/tree_changed/);await writeFile(path,bytes);assert.equal(q.issueImplementations().state(old.source,old.id).result,null);
         const indexPath=join(old.plan.workspace,'.git/index'),index=await readFile(indexPath);await git(old.plan.workspace,['update-index','--force-remove','README.md']);await post('/api/project-work/'+id+'/restart-failure',{});await idle();await writeFile(indexPath,index);
         const db=new DatabaseSync(join(store,'queue.sqlite'));try{db.prepare('INSERT INTO meta VALUES(?,?)').run('resource-ledger:restart-probe','{}');await post('/api/project-work/'+id+'/restart-failure',{});await idle();assert.equal(q.issueImplementations().state(old.source,old.id).result,null);db.prepare('DELETE FROM meta WHERE key=?').run('resource-ledger:restart-probe');}finally{db.close();}assert.deepEqual(await readFile(f.trace),beforeRefusal);
       }
       const saveDraft=ProjectWorkStore.prototype.save,closeFailure=IssueImplementations.prototype.closeValidationFailure,closeReadonly=IssueImplementations.prototype.closeEndedHostFailure,crashFault=fault?.replace(/^readonly-/, 'validation-restart-');let crash=false;
       if(fault==='readonly-terminal')IssueImplementations.prototype.closeEndedHostFailure=function(...args){const result=closeReadonly.apply(this,args);if(!crash){crash=true;throw Error('fixture_after_readonly_terminal');}return result;};
       if(fault==='validation-restart-terminal')IssueImplementations.prototype.closeValidationFailure=function(...args){const result=closeFailure.apply(this,args);if(!crash){crash=true;throw Error('fixture_after_terminal');}return result;};
       if(['validation-restart-intent','validation-restart-release','validation-restart-version','validation-restart-check'].includes(crashFault!))ProjectWorkStore.prototype.save=function(...args){const kind=args[1].events.at(-1)?.kind,hit=kind===({'validation-restart-intent':'failure_restart_requested','validation-restart-release':'failed_work_successor_prepared','validation-restart-version':'failed_work_successor_prepared','validation-restart-check':'current_check_completed'} as Record<string,string>)[crashFault!];if(hit&&!crash&&crashFault==='validation-restart-release'){crash=true;throw Error('fixture_before_successor');}const result=saveDraft.apply(this,args);if(hit&&!crash){crash=true;throw Error('fixture_after_saved_boundary');}return result;};
       t.after(()=>{ProjectWorkStore.prototype.save=saveDraft;IssueImplementations.prototype.closeValidationFailure=closeFailure;IssueImplementations.prototype.closeEndedHostFailure=closeReadonly;});
       const restart=await post('/api/project-work/'+id+'/restart-failure',{});assert.equal(restart.status,202,JSON.stringify(restart));
       if(['validation-restart-intent','validation-restart-terminal','validation-restart-release','validation-restart-version','validation-restart-check'].includes(crashFault!)){
         for(let i=0;i<1000;i++){const v=(await get('/api/project-work')).value.works.find((w:any)=>w.id===id);if(!v.active&&v.problem)break;await new Promise(r=>setTimeout(r,20));}assert.equal(crash,true);ProjectWorkStore.prototype.save=saveDraft;IssueImplementations.prototype.closeValidationFailure=closeFailure;IssueImplementations.prototype.closeEndedHostFailure=closeReadonly;
         const pending=(await get('/api/project-work/'+id)).value,identity=pending.draft.restart;assert.ok(identity);await app.close();app=await startWorkbench(planPath,undefined,dependencies);url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};await get('/api/github/projects');await post('/api/project-work/'+id+'/restart-failure',{});await wait(id,'prepared');assert.deepEqual((await get('/api/project-work/'+id)).value.draft.restart,identity);
       }
       await wait(id,'prepared');const next=(await get('/api/project-work/'+id)).value;
       assert.equal(next.draft.version,2);assert.ok(next.draft.currentCheck);assert.equal(next.history[0].execution.reports[0].status,'failed');assert.equal(next.history[0].execution.reports[0].H1,null);
       if(projectApproval){
         await assertUnsentRestart();
         assert.notEqual(next.draft.requestId,old.id);
         assert.deepEqual(next.draft.preparation.workflowPrompt,failed.draft.preparation.workflowPrompt);
         assert.equal(next.draft.preparation.directory,failed.draft.preparation.directory);
         assert.equal(next.draft.issue.bodySha256,projectApproval.expectedIssue.bodySha256);
         await assertReviewRetained(next.issueReview);
       }else assert.equal((await readFile(f.trace,'utf8')).split('model-input').length-1,2);
       const ended=q.issueImplementations().state(old.source,old.id);assert.equal(ended.result.status,'failed');assert.equal(ended.requestSha256,originalRequest);assert.deepEqual(await readFile(old.plan.path),originalPlan);assert.deepEqual(await readFile(join(old.plan.request.workspaceRequest.executionRoot,'grant.json')),originalGrant);assert.deepEqual(await tree(old.plan.workspace,true),originalWip);assert.equal(await exists(join(old.plan.workspace,'.git/tongxu-writer.json')),false);
       const beforeNext=projectApproval?null:await readFile(f.trace);
       await post('/api/project-work/'+id+'/restart-failure',{});
       await wait(id,'prepared');
       const repeated=(await get('/api/project-work/'+id)).value;
       assert.equal(repeated.draft.version,2);
       if(projectApproval){
         await assertUnsentRestart();
         await assertReviewRetained(repeated.issueReview);
       }else assert.deepEqual(await readFile(f.trace),beforeNext);
       const startInput={version:2,proposalSha256:next.draft.preparation.proposalDigest};
       if(projectReadonly){
         assert.equal(next.draft.id,id);assert.equal(next.draft.preparation.H,H);assert.equal(next.draft.projectDevelopment,true);
         assert.equal(next.draft.restart.predecessor.project.store,store);
         assert.ok(projectApproval);
         const successorRoot=join(config.root,'works',id,'version-2');
         const queueEffects=()=>{
           const db=new DatabaseSync(join(store,'queue.sqlite'),{readOnly:true});
           try{
             return {
               operations:db.prepare('SELECT * FROM operations ORDER BY id').all(),
               events:db.prepare("SELECT * FROM events WHERE (kind LIKE 'authority_%' AND kind <> 'authority_source_observed') OR kind LIKE 'issue_implementation_%' ORDER BY id").all(),
             };
           }finally{db.close();}
         };
         const originalEffects=queueEffects(),originalOwnerComments=await readFile(originals);
         assert.deepEqual(originalEffects.operations.map(operation=>operation.id),[old.operation]);
         assert.deepEqual(next.draft.prior.at(-1).catalog,failed.draft.catalog);
         const assertPreparedWithoutEffects=async (detail:typeof next)=>{
           assert.equal(detail.draft.version,2);
           assert.equal(detail.draft.stage,'prepared');
           assert.equal(detail.draft.requestId,next.draft.requestId);
           // The restart clears these references. Store serialization preserves their keys as null.
           assert.equal(detail.draft.catalog,null);
           assert.equal(detail.draft.source,null);
           assert.equal(detail.execution,null);
           assert.deepEqual(detail.draft.prior,next.draft.prior);
           for(const path of ['implementation.json','development','queue'])assert.equal(await exists(join(successorRoot,path)),false,path);
           assert.deepEqual(queueEffects(),originalEffects);
           assert.equal(ownerURLs.length,1);
           assert.deepEqual(await readFile(originals),originalOwnerComments);
           await assertUnsentRestart();
           assert.deepEqual(q.issueImplementations().state(old.source,old.id).result,ended.result);
         };
         await assertPreparedWithoutEffects(next);
         await assertPreparedWithoutEffects(repeated);
         const wrongScope=await post('/api/project-work/'+id+'/start',startInput);
         const wrongScopeError='project_development_restart_requires_original_scope';
         assert.equal(wrongScope.status,503);
         assert.equal(wrongScope.value.error,wrongScopeError);
         const wrongScopeReadback=(await get('/api/project-work/'+id)).value;
         assert.equal(wrongScopeReadback.draft.problem,wrongScopeError);
         await assertPreparedWithoutEffects(wrongScopeReadback);
         const {peerWire}=projectApproval;
         await rename(peerWire,peerWire+'.missing');
         try{
           assert.equal((await get('/api/project-work/'+id)).value.issueReview.state,'pending_or_unknown');
           const refused=await post('/api/project-work/'+id+'/start',{...startInput,projectDevelopment:true});
           const missingApprovalError='project_issue_review_approval_pending';
           assert.equal(refused.status,503);
           assert.equal(refused.value.error,missingApprovalError);
           const pending=(await get('/api/project-work/'+id)).value;
           assert.equal(pending.draft.problem,missingApprovalError);
           assert.deepEqual(pending.draft.events.slice(-2).map(({kind,detail}:{kind:string;detail:string})=>({kind,detail})),[
             {kind:'action_failed',detail:wrongScopeError},
             {kind:'action_failed',detail:missingApprovalError},
           ]);
           await assertPreparedWithoutEffects(pending);
         }finally{await rename(peerWire+'.missing',peerWire);}
         await assertReviewRetained((await get('/api/project-work/'+id)).value.issueReview);
         if(readonlyFirstRegistered){
           const start=()=>post('/api/project-work/'+id+'/start',{...startInput,projectDevelopment:true});
           const db=new DatabaseSync(join(config.root,'preparations.sqlite'));
           try{
             const row=db.prepare("SELECT project,body FROM development WHERE json_extract(body,'$.work')=?").get(id) as {project:string;body:string};
             const grant=JSON.parse(row.body),set=db.prepare('UPDATE development SET body=? WHERE project=?');
             assert.equal(grant.version,1);
             assert.equal(grant.approval.delegation,old.plan.authorization.implement);
             for(const changed of [{...grant,expiresAt:new Date(0).toISOString()},{...grant,work:randomUUID()}]){
               set.run(canonical(changed),row.project);
               try{
                 const refused=await start();
                 assert.deepEqual([refused.status,refused.value.error],[503,'project_work_restart_project_authorization_changed']);
                 await assertPreparedWithoutEffects((await get('/api/project-work/'+id)).value);
               }finally{set.run(row.body,row.project);}
             }
             if(readonlyRegisteredRevoked){
               assert.equal(changeCombinationAuthority({workRoot:config.root,store,id,account,repository:scopedProject.repository,
                 kind:'revoke',authorization:grant.approval.delegation}),'committed');
               const refused=await start();
               assert.deepEqual([refused.status,refused.value.error],[503,'owner_decision_revoked']);
               assert.deepEqual(queueEffects().operations,originalEffects.operations);
               assert.deepEqual(q.issueImplementations().state(old.source,old.id).result,ended.result);
               assert.equal(ownerURLs.length,1);
               await assertUnsentRestart();
               return;
             }
           }finally{db.close();}
         }
       }
       const nextStart=await post('/api/project-work/'+id+'/start',{...startInput,...(projectReadonly?{projectDevelopment:true}:{})});
       if(projectReadonly){assert.equal(nextStart.status,202);assert.equal(ownerURLs.length,1);assert.equal(nextStart.value.waitingForOwner,undefined);}
       else{assert.equal(nextStart.value.waitingForOwner,true);const token=new URL(ownerURLs.at(-1)!).hash.slice(1);assert.equal((await fetch(url.origin+'/api/project-owner/approve',{method:'POST',headers:{Authorization:'Owner '+token,Origin:url.origin,'Content-Type':'application/json'},body:'{}'})).status,202);}
       let done:any,zeroClosing=false;for(let i=0;i<3000;i++){const v=(await get('/api/project-work/'+id)).value;if(fault==='readonly-zero-failed'&&!zeroClosing&&v.execution?.requests[0]?.reason==='executor_wait_timeout'&&!v.execution.requests[0].controllerActive){zeroClosing=true;await post('/api/project-work/'+id+'/restart-failure',{});}if(v.execution?.requests[0]?.phase==='returned'&&!v.execution.requests[0].controllerActive&&(['validation-restart-failed','readonly-zero-failed'].includes(fault!)||v.draft.delivery?.status==='received')){done=v;break;}if(fault!=='readonly-zero-failed'&&v.execution?.requests[0]?.reason&&!v.execution.requests[0].controllerActive&&v.execution.requests[0].phase!=='returned')throw Error(v.execution.requests[0].reason);await new Promise(r=>setTimeout(r,25));}assert.ok(done,'new zero-round initial must settle');
       const catalog=JSON.parse(await readFile(done.draft.catalog.path,'utf8')),entry=catalog.entries[0],nextQueue=await QueueStore.open(entry.store);try{const state=nextQueue.issueImplementations().state(entry.id,done.draft.requestId),grant=JSON.parse(await readFile(join(state.plan.request.workspaceRequest.executionRoot,'grant.json'),'utf8'));assert.equal(state.plan.request.workspaceRequest.authorization.maxRepairRounds,0);assert.equal(grant.maxRepairRounds,0);if(projectReadonly){assert.equal(entry.store,store);assert.deepEqual(state.plan.authorization,old.plan.authorization);assert.equal(state.plan.request.workspaceRequest.projectFiles,true);assert.equal(state.result.H0,H);assert.equal(ownerURLs.length,1);assert.equal(JSON.parse(await readFile(originals,'utf8')).length,2);}const rejectedRoot=join(f.root,'general-zero'),rejectedRequest=join(f.root,'general-zero.json');await writeFile(rejectedRequest,canonical({...state.plan.request.workspaceRequest,executionRoot:rejectedRoot}));await assert.rejects(prepareProjectRepair(entry.config.path,rejectedRequest,rejectedRoot),projectReadonly?{message:'project_file_scope_requires_issue_implementation'}:/project_authorization_required/);assert.throws(()=>nextQueue.issueImplementations().requireValidationBudget(entry.id,state.id),/empty_budget/);assert.equal(state.result.status,['validation-restart-failed','readonly-zero-failed'].includes(fault!)?'failed':'completed');if(fault==='readonly-zero-failed'){assert.equal(state.result.H1,null);assert.equal(state.result.failureKind,'ended_readonly_timeout');assert.equal(state.result.hostEvidenceComplete,true);assert.equal(await exists(join(state.plan.workspace,'.git/tongxu-writer.json')),false);}if(fault==='validation-restart-failed'){assert.equal(state.result.H1,null);assert.equal(await exists(join(state.plan.workspace,'.git/tongxu-writer.json')),false);const p=await observeValidationFailure(state),input='no dispatch';await assert.rejects(runValidationCorrection(p,state.plan.request,{failureSha256:hash(canonical(p.record)),inputSha256:hash(input),nativeDirectory:join(state.plan.operationRoot,'validation-correction/native')},input,state.firstInputContinuation,{refresh:async()=>{},unsent:()=>{},check:()=>{},dispatch:()=>{throw Error('must_not_dispatch');},beforeFirstInput:()=>{},correctionBootstrapEnded:()=>{}}),/implementation_validation_binding_changed/);}}
       finally{nextQueue.close();}
       if(projectApproval){
         const successor=q.issueImplementations().state(entry.id,done.draft.requestId);
         assert.equal(done.draft.requestId,next.draft.requestId);
         assert.notEqual(successor.operation,old.operation);
         assert.notEqual(assertImplementationInput(await readFile(join(successor.plan.operationRoot,'implementer','stdin.ndjson')),successor),originalSession);
         await assertOriginalWireRetained();
         await assertReviewRetained(done.issueReview);
         const inputs=await modelInputs();
         assert.ok(beforeRestart);
         assert.deepEqual(inputs.slice(0,beforeRestart.length),beforeRestart);
         assert.equal(inputs.slice(beforeRestart.length).length,1,'only the explicitly started successor adds an implementation send');
       }
       if(fault==='validation-restart'){
         const target=(await get('/api/project-secretary')).value.supplementTargets.find((x:any)=>x.source===done.draft.source&&x.requestId===done.draft.requestId);assert.ok(target);const {title,...identity}=target;
         assert.equal((await post('/api/project-secretary/supplement',{conversationId:first.conversationId,requestId:randomUUID(),target:identity,text:'Explain the preserved fallback with one scoped comment after the zero-round initial.'})).status,202);
         let supplemented=false;for(let i=0;i<1000;i++){const v=(await get('/api/project-work/'+id)).value;if(v.execution.requests.length===2&&v.execution.requests.every((r:any)=>r.phase==='returned'&&!r.controllerActive)&&v.draft.delivery?.H===v.execution.reports[1]?.H1){supplemented=true;break;}if(v.execution.requests.at(-1)?.reason&&!v.execution.requests.at(-1)?.controllerActive)throw Error(v.execution.requests.at(-1).reason);await new Promise(r=>setTimeout(r,25));}assert.equal(supplemented,true);
         const q2=await QueueStore.open(entry.store);try{const extra=q2.issueImplementations().requests(entry.id).at(-1);assert.ok(extra);assert.equal(extra.plan.request.workspaceRequest.authorization.maxRepairRounds,1);}finally{q2.close();}
       }
       const inputs=await readFile(f.trace);
       await post('/api/project-work/'+id+'/prepare',{goal:first.goal});
       await post('/api/project-work/'+id+'/correct-validation',{});
       await get('/api/project-work/'+id);
       const retained=(await get('/api/project-work/'+id)).value;
       assert.equal(retained.draft.version,2);
       if(projectApproval){
         assert.deepEqual(await modelInputs(),traceModelInputs(inputs));
         await assertOriginalWireRetained();
         await assertReviewRetained(retained.issueReview);
       }else assert.deepEqual(await readFile(f.trace),inputs);
       const fresh=await post('/api/project-work/create',{...first,requestId:randomUUID(),conversationId:randomUUID(),newWork:true});
       assert.equal(fresh.status,200);assert.notEqual(fresh.value.id,id);return;
   };
   const handoff=RepairTools.prototype.handoff;
   const refuseInitialIssue=expiredRestart?t.mock.method(RepairTools.prototype,'handoff',async function(this:RepairTools,...args:Parameters<typeof handoff>){
     await handoff.apply(this,args);
     correctionIssueEdit='\nSynthetic Issue edit after the original handoff and before send.';
   }):null;
   let legacyHeld=false,releaseLegacy=()=>{};
   const legacyReturn=new Promise<void>(resolve=>{releaseLegacy=resolve;});
   const dockerRun=DockerRuntime.prototype.run;
   const legacyBarrier=fault==='validation-legacy'?t.mock.method(DockerRuntime.prototype,'run',
     async function(this:DockerRuntime,options:Parameters<typeof dockerRun>[0]){
       const result=await dockerRun.call(this,options);
       if(!legacyHeld&&options.directory.startsWith(resultDirectory+'/')&&options.directory.endsWith('/post-repair-1/tool-0')){
         legacyHeld=true;
         await legacyReturn;
       }
       return result;
     }):null;
   const approval=await fetch(url.origin+'/api/project-owner/approve',{method:'POST',headers:ownerHeaders,body:'{}'});assert.equal(approval.status,202);
   if(expiredRestart){
     const route='/api/project-work/'+id;
     const awaitRefusal=async(reason:string)=>{
       for(let i=0;i<1500;i++){
         const v=(await get(route)).value,r=v.execution?.requests[0];
         if(r&&!r.controllerActive&&r.reason){assert.equal(r.reason,reason);return v.draft.requestId;}
         await new Promise(resolve=>setTimeout(resolve,20));
       }
       return assert.fail('original first input did not settle: '+reason);
     };
     const requestId=await awaitRefusal('implementation_issue_source_changed');
     refuseInitialIssue!.mock.restore();correctionIssueEdit='';
     const beforeReplacement=await modelInputs(),marker=join(f.root,'refuse-account-read');
     const continueFirstInput=()=>post(route+'/continue-first-input',{requestId});
     await writeFile(marker,'refuse metadata read before replacement send');
     try{
       assert.equal((await continueFirstInput()).status,202);
       assert.equal(await awaitRefusal('executor_rpc_error'),requestId);
     }finally{await rm(marker);}
     assert.deepEqual(await modelInputs(),beforeReplacement);
     assert.equal((await continueFirstInput()).status,202);
   }
   if(readonlyFault){
     let ended:any;for(let i=0;i<(readonlyTests?6500:2000);i++){const v=(await get('/api/project-work/'+id)).value;if(v.execution?.requests[0]?.reason==='executor_wait_timeout'&&!v.execution.requests[0].controllerActive){ended=v;break;}await new Promise(r=>setTimeout(r,20));}assert.ok(ended);assert.equal(ended.execution.requests[0].completeCapture,false);assert.equal(ended.execution.requests[0].phase,'active_or_unknown');
     const versionRoot=join(config.root,'works',id,'version-1'),store=projectReadonly?JSON.parse(await readFile(ended.draft.catalog.path,'utf8')).entries[0].store:join(versionRoot,'queue'),q=await QueueStore.open(store);t.after(()=>q.close());const old=q.issueImplementations().state(ended.draft.source,ended.draft.requestId),audit=()=>{const db=new DatabaseSync(join(store,'queue.sqlite'),{readOnly:true});try{return (db.prepare("SELECT * FROM events WHERE kind LIKE 'issue_implementation_readonly_%' ORDER BY id").all() as any[]).map(e=>({...e,data:JSON.parse(e.data).value}));}finally{db.close();}};
     const idle=async()=>{for(let i=0;i<1000;i++){const w=(await get('/api/project-work')).value.works.find((w:any)=>w.id===id);if(!w.active&&w.problem)return;await new Promise(r=>setTimeout(r,10));}throw Error('readonly_refusal_timeout');};
     if(['readonly-flags','readonly-wire','readonly-nonread'].includes(fault!)){
       const trace=await readFile(f.trace),wire=join(old.plan.operationRoot,'implementer/stdout.ndjson'),original=await readFile(wire);
       if(fault==='readonly-flags')await git(old.plan.workspace,['update-index','--assume-unchanged','src/normalize.mjs']);if(fault==='readonly-wire')await writeFile(wire,Buffer.concat([original,Buffer.from('{"method":"unknown/notification","params":{}}\n')]));
       await post('/api/project-work/'+id+'/restart-failure',{});await idle();const refused=q.issueImplementations().state(old.source,old.id);assert.equal(refused.result,null);assert.equal((await get('/api/project-work/'+id)).value.draft.version,1);assert.equal(await exists(join(old.plan.workspace,'.git/tongxu-writer.json')),true);assert.equal(audit().filter((e:any)=>e.kind==='issue_implementation_readonly_check_rejected').at(-1).data.permanent,true);
       if(fault==='readonly-flags')await git(old.plan.workspace,['update-index','--no-assume-unchanged','src/normalize.mjs']);if(fault==='readonly-wire')await writeFile(wire,original);
       const checks=audit().filter((e:any)=>e.kind==='issue_implementation_readonly_check_started').length;await post('/api/project-work/'+id+'/restart-failure',{});await idle();assert.equal(audit().filter((e:any)=>e.kind==='issue_implementation_readonly_check_started').length,checks);assert.deepEqual(await readFile(f.trace),trace);return;
     }
     if(fault==='readonly-index'){
       const path=join(old.plan.workspace,'src/normalize.mjs'),st=await fsPromises.stat(path);await fsPromises.utimes(path,st.atime,new Date(st.mtimeMs-2000));const raw=fsPromises.readFile,index=join(old.plan.workspace,'.git/index');let changed=false;
       fsPromises.readFile=(async(...args:any[])=>{const bytes=await (raw as any)(...args);if(args[0]===index&&!changed){changed=true;await git(old.plan.workspace,['update-index','--refresh']);assert.notEqual(hash(bytes),hash(await raw(index)));}return bytes;}) as typeof raw;syncBuiltinESMExports();
       try{await post('/api/project-work/'+id+'/restart-failure',{});await idle();}finally{fsPromises.readFile=raw;syncBuiltinESMExports();}
       assert.equal(changed,true);const refused=q.issueImplementations().state(old.source,old.id),reject=audit().filter((e:any)=>e.kind==='issue_implementation_readonly_check_rejected').at(-1);assert.equal(reject.data.permanent,false);assert.equal(refused.readonlyFailure,null);const checks=audit().filter((e:any)=>e.kind==='issue_implementation_readonly_check_started').length;await get('/api/project-work/'+id);await get('/api/project-work/'+id);assert.equal(audit().filter((e:any)=>e.kind==='issue_implementation_readonly_check_started').length,checks);
     }
     const priorTest=readonlyTests?await endedTimeoutTest(old,t):null;
     if(stoppedReadonly){
       assert.ok(priorTest);
       const route='/api/project-work/'+id,inputs=await modelInputs(),ownerCount=ownerURLs.length;
       const lock=join(old.plan.workspace,'.git/tongxu-writer.json'),bytes=await readFile(lock),lease=JSON.parse(bytes.toString());
       assert.equal((await post(route+'/stop',{})).status,200);
       await app.close();app=await startWorkbench(planPath,undefined,dependencies);url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};await get('/api/github/projects');
       const reconcile=()=>post(route+'/reconcile-validation',{requestId:old.id});
       assert.equal((await get(route)).value.draft.stopRequested,true);
       const settled=await reconcile();assert.equal(settled.status,200,JSON.stringify(settled));
       assert.equal((await reconcile()).status,200);
       const state=q.issueImplementations().state(old.source,old.id),visible=(await get(route)).value;
       assert.equal(state.stopped,true);
       assert.equal(state.result.failureKind,'ended_readonly_timeout');
       assert.equal(state.result.H1,null);assert.equal(state.result.report,null);
       assert.equal(state.result.hostEvidenceComplete,true);
       assert.equal(visible.draft.version,1);assert.equal(visible.draft.stopRequested,true);assert.equal(visible.draft.requestId,old.id);
       assert.equal(visible.execution.reports[0].testToolResults[0].passed,false);
       assert.equal(q.status().claims.some((claim:any)=>claim.operation===old.operation),false);
       assert.equal(await exists(lock),false);
       assert.deepEqual(await readFile(join(lease.operation,'ownership-history',lease.generation+'-lock.json')),bytes);
       assert.equal(await git(old.plan.workspace,['rev-parse','HEAD']),old.H0);
       await priorTest.assertOriginal();
       assert.equal(ownerURLs.length,ownerCount);assert.deepEqual(await modelInputs(),inputs);
       return;
     }
     if(fault==='readonly-project-test'){
       await git(f.objects,['-c','user.name=Fixture','-c','user.email=f@local','commit','--allow-empty','-m','default advances while old failure is retained']);
       repository.defaultBranchRef.target.oid=await git(f.objects,['rev-parse','HEAD']);assert.notEqual(repository.defaultBranchRef.target.oid,H);
     }
     if(expiredRestart){
       const route='/api/project-work/'+id,request=old.firstInputContinuation,op=old.plan.operationRoot;
       assert.ok(request);
       const ledger=join(op,'ownership-history'),released=(await readdir(ledger)).filter(name=>name.endsWith('-released.json'));
       assert.equal(released.length,2);
       assert.equal((await readdir(join(op,'first-input-history'))).length,1);
       const leasePath=join(old.plan.workspace,'.git/tongxu-writer.json'),lease=JSON.parse(await readFile(leasePath,'utf8'));
       const handoffPaths=(await readdir(op)).filter(name=>name.startsWith('handoff-')).map(name=>join(op,name));
       assert.equal(handoffPaths.length,2);
       const captures=await Promise.all([...handoffPaths,...released.map(name=>join(ledger,name)),
         join(request.nativeDirectory,'stdin.ndjson'),join(request.nativeDirectory,'stdout.ndjson'),join(op,'first-input/failure.json')]
         .map(async path=>({path,bytes:await readFile(path)})));
       assert.equal(nativeInputs(captures.at(-3)!.bytes,'turn/start').length,1);
       assert.ok(projectApproval);
       const oldInputs=await modelInputs();assert.equal(oldInputs.length,projectApproval.reviewed.length+1);
       const qdb=new DatabaseSync(join(store,'queue.sqlite'),{readOnly:true});t.after(()=>qdb.close());
       const terminals=()=>qdb.prepare("SELECT id FROM events WHERE kind='issue_implementation_terminal' AND json_extract(data,'$.value.operation')=?").all(old.operation);
       const claim=()=>qdb.prepare('SELECT * FROM claims WHERE operation=?').get(old.operation);
       const oldClaim=claim();assert.ok(oldClaim);assert.deepEqual(terminals(),[]);
       const scoped={account,repository:{id:1,nodeId:'R_FIRST',fullName:'fixture/reception',defaultHead:H},generation:1} as ProjectChatScope;
       const workStore=await ProjectWorkStore.open(config.root);t.after(()=>workStore.close());
       const oldGrant=workStore.development(scoped);assert.ok(oldGrant?.approval);assert.ok(Date.parse(oldGrant.expiresAt)>Date.now());
       const expireOriginalGrant=async()=>{
         const Clock=Date,offset=Date.parse(oldGrant.expiresAt)-Clock.now()+1;
         assert.ok(offset>0);
         await writeFile(originals+'.clock',String(offset));
         globalThis.Date=new Proxy(Clock,{
           get(target,key,receiver){return key==='now'?()=>Clock.now()+offset:Reflect.get(target,key,receiver);},
           construct(target,args){return Reflect.construct(target,args.length?args:[Clock.now()+offset]);}
         });
         t.after(()=>{globalThis.Date=Clock;});
         assert.ok(Date.parse(oldGrant.expiresAt)<=Date.now());
       };
       const restart=()=>post(route+'/restart-failure',{});
       const settled=async()=>{
         for(let i=0;i<1500;i++){
           const summary=(await get('/api/project-work')).value.works.find((work:any)=>work.id===id);
           if(!summary.active)return (await get(route)).value;
           await new Promise(resolve=>setTimeout(resolve,20));
         }
         return assert.fail('old failure close did not settle');
       };
       if(!expiresAfterClose){
         await expireOriginalGrant();
         assert.equal((await post(route+'/prepare',{goal:first.goal})).status,202);
         assert.equal((await settled()).draft.problem,'project_work_original_active_or_unknown');
         const originalOwnerSource=await readFile(originals);
         await writeFile(originals,'[]');
         try{
           assert.equal((await restart()).status,202);
           const refused=await settled();
           assert.equal(refused.execution.requests[0].phase,'active_or_unknown');
           assert.equal(refused.draft.problem,'owner_original_source_unavailable');
           assert.deepEqual(claim(),oldClaim);
           assert.deepEqual(terminals(),[]);assert.equal(await exists(leasePath),true);
           assert.deepEqual(await modelInputs(),oldInputs);
         }finally{await writeFile(originals,originalOwnerSource);}
       }
       assert.equal((await restart()).status,202);
       const closed=await settled();
       const originalExecution=(page:any)=>expiresAfterClose?page.history[0]?.execution:page.execution;
       assert.equal(originalExecution(closed)?.requests[0].phase,'returned',closed.draft.problem);
       assert.equal(closed.resultStatus.current,false);
       if(expiresAfterClose){
         assert.equal(closed.draft.version,2);assert.ok(closed.draft.currentCheck);assert.equal(closed.draft.catalog,null);
         await expireOriginalGrant();
         const blocked=await post(route+'/start',{version:2,proposalSha256:closed.draft.preparation.proposalDigest,projectDevelopment:true});
         assert.equal(blocked.value.error,'project_work_restart_project_authorization_changed');
       }else{
         assert.equal(closed.resultStatus.latest.phase,'returned');
         assert.equal(closed.draft.version,1);assert.equal(closed.draft.requestId,old.id);assert.equal(closed.draft.restart,null);
       }
       const failedReports=originalExecution(closed).reports;
       assert.equal(failedReports[0].failureKind,'ended_readonly_timeout');
       assert.equal(failedReports[0].H1,null);assert.equal(failedReports[0].report,null);
       assert.equal(failedReports[0].testToolCalls,1);assert.equal(failedReports[0].testToolResults[0].passed,false);
       assert.equal(claim(),undefined);assert.equal(await exists(leasePath),false);assert.equal(terminals().length,1);
       const closeFiles=[join(op,'failure-close/result.json'),join(ledger,lease.generation+'-released.json')];
       const closeBytes=await Promise.all(closeFiles.map(path=>readFile(path)));
       await restart();await settled();
       await app.close();app=await startWorkbench(planPath,undefined,dependencies);url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};await get('/api/github/projects');
       assert.deepEqual(originalExecution((await get(route)).value).reports,failedReports);
       await restart();await settled();
       assert.equal(terminals().length,1);assert.equal(claim(),undefined);
       assert.deepEqual(await Promise.all(closeFiles.map(path=>readFile(path))),closeBytes);
       assert.deepEqual(await modelInputs(),oldInputs);
       assert.deepEqual(workStore.development(scoped),oldGrant);
       assert.equal(ownerURLs.length,1);assert.equal(JSON.parse(await readFile(originals,'utf8')).length,2);

       assert.equal((await post(route+'/prepare',{goal:first.goal})).status,202);
       await wait(id,'prepared');const prepared=(await get(route)).value;
       const nextVersion=expiresAfterClose?3:2;
       assert.equal(prepared.draft.id,id);assert.equal(prepared.draft.version,nextVersion);assert.notEqual(prepared.draft.requestId,old.id);
       assert.equal(prepared.draft.preparation.H,H);assert.deepEqual(prepared.history.find((v:any)=>v.version===1).execution.reports,failedReports);
       const preparedInputs=await modelInputs();assert.deepEqual(preparedInputs.slice(0,-1),oldInputs);
       const preparationWire=await readFile(join(prepared.draft.preparation.directory,'native','stdin.ndjson'));
       assert.equal(nativeInputs(preparationWire,'turn/start').length,1);
       assert.equal(ownerURLs.length,1);
       const next=await post(route+'/start',{version:nextVersion,proposalSha256:prepared.draft.preparation.proposalDigest,projectDevelopment:true});
       assert.equal(next.status,202,JSON.stringify(next));assert.equal(next.value.waitingForOwner,true);assert.equal(ownerURLs.length,2);
       assert.deepEqual(await modelInputs(),preparedInputs);
       const newOwner=new URL(ownerURLs[1]!).hash.slice(1);
       assert.notEqual(newOwner,capability);
       assert.equal((await fetch(url.origin+'/api/project-owner/approve',{method:'POST',headers:{...ownerHeaders,Origin:url.origin,Authorization:'Owner '+newOwner},body:'{}'})).status,202);
       await wait(id,'delivered');const done=(await get(route)).value,report=done.execution.reports[0];
       assert.equal(report.H0,H);assert.ok(report.H1);assert.equal(report.report.decision,'implemented');assert.equal(report.tests.passed,true);
       assert.notEqual(report.tests.candidateTreeSha256,priorTest!.result.candidateTreeSha256);
       const newGrant=workStore.development(scoped);assert.ok(newGrant?.approval);
       assert.equal(newGrant.version,nextVersion);assert.notEqual(newGrant.approval.delegation,oldGrant.approval.delegation);
       assert.equal(JSON.parse(await readFile(originals,'utf8')).length,4);
       assert.deepEqual(done.history.find((v:any)=>v.version===1).execution.reports,failedReports);
       for(const {path,bytes} of captures)assert.deepEqual(await readFile(path),bytes);
       await priorTest!.assertOriginal();
       return;
     }
     if(priorTest){
       await app.close();app=await startWorkbench(planPath,undefined,dependencies);url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};await get('/api/github/projects');
       const cold=(await get('/api/project-work/'+id)).value;
       assert.equal(cold.execution.requests[0].reason,'executor_wait_timeout');
       assert.deepEqual(cold.execution.reports,[]);
     }
     await restartAndAssert(ended,old,q,store);const result=q.issueImplementations().state(old.source,old.id);assert.equal(result.result.failureKind,'ended_readonly_timeout');assert.equal(result.result.hostEvidenceComplete,true);assert.equal(result.result.completeCapture,false);assert.equal(result.result.report,null);assert.equal(result.validationFailure,null);
     if(readonlyRegisteredRevoked){await priorTest!.assertOriginal();return;}
     if(priorTest){
       const delivered=(await get('/api/project-work/'+id)).value,history=delivered.history[0].execution.reports[0];
       assert.equal(history.testToolCalls,1);assert.equal(history.testToolResults[0].passed,false);
       assert.equal(history.report,null);assert.equal(history.H1,null);assert.match(history.hostReport,/未通过/);
       const successor=delivered.execution.reports[0];
       assert.equal(successor.report.decision,'implemented');assert.equal(successor.tests.passed,true);
       assert.notEqual(successor.tests.candidateTreeSha256,priorTest.result.candidateTreeSha256);
       await priorTest.assertOriginal();
     }
     return;
   }
   if(validationFault){
     let failed:any;
     if(legacyBarrier){
       const validationState=IssueImplementationControls.prototype.validationState;
       let crossed=false;
       const read=t.mock.method(IssueImplementationControls.prototype,'validationState',async function(this:IssueImplementationControls,source:string,requestId:string){
         const original=async()=>(await this.state()).find(entry=>entry.id===source)?.requests.find(row=>row.id===requestId);
         const waiting=await original();
         assert.equal(waiting?.phase,'active_or_unknown');
         assert.equal(waiting?.controllerActive,true);
         releaseLegacy();
         for(let i=0;i<500;i++){
           const ended=await original();
           if(ended?.phase==='validation_failed'&&!ended.controllerActive){crossed=true;return validationState.call(this,source,requestId);}
           await new Promise(r=>setTimeout(r,20));
         }
         return assert.fail('legacy failure was not registered between the two reads');
       });
       try{
         for(let i=0;i<1000&&!legacyHeld;i++)await new Promise(r=>setTimeout(r,20));
         assert.equal(legacyHeld,true,'the real registered test must reach its return boundary');
         const response=await get('/api/project-work/'+id);
         assert.equal(response.status,200,JSON.stringify(response.value));
         assert.equal(crossed,true);
         assert.equal(response.value.validationFailure?.eligible,true);
         failed=response.value;
       }finally{releaseLegacy();read.mock.restore();legacyBarrier.mock.restore();}
     }else{
       for(let i=0;i<1000;i++){
         const v=(await get('/api/project-work/'+id)).value;
         if(v.execution?.requests[0]?.reason&&!v.execution.requests[0].controllerActive&&!v.validationFailure)throw Error(v.execution.requests[0].reason);
         if(v.validationFailure?.eligible&&!v.execution.requests[0].controllerActive){failed=v;break;}
         await new Promise(r=>setTimeout(r,20));
       }
     }
     assert.ok(failed,'complete healthy failure must have a bounded continuation');AuthorityRecords.prototype.prepare=prepareOwner;
     if(fault==='validation-future'){const input=JSON.parse(await readFile(join(failed.draft.preparation.directory,'input.json'),'utf8'));assert.equal(input.preparationVersion,4);assert.equal(input.validationInvocation.cwd,'/work');assert.equal(input.validationInvocation.timeoutMs,30000);assert.deepEqual(input.validationInvocation.scriptArguments,[]);assert.equal(input.timeLimitMs,900000);assert.equal(JSON.parse(await readFile(f.configPath,'utf8')).timeoutMs,120000);}
     assert.equal(failed.execution.requests[0].phase,'validation_failed');assert.equal(failed.execution.reports[0].report.decision,'implemented');assert.equal(failed.validationFailure.tests.passed,false);const versionRoot=join(config.root,'works',id,'version-1'),store=join(versionRoot,'queue'),q=await QueueStore.open(store);t.after(()=>q.close());const old=q.issueImplementations().state(failed.draft.source,failed.draft.requestId),originalManifest=await readFile(join(old.plan.operationRoot,'input-manifest.json')),script=await readFile(join(versionRoot,'tests.json')),oldReport=failed.execution.reports[0].report;
     const before=await readFile(f.trace);await get('/api/project-work/'+id);await get('/api/project-work/'+id);assert.deepEqual(await readFile(f.trace),before);
     if(fault?.startsWith('validation-restart')){await restartAndAssert(failed,old,q,store);return;}
     if(fault==='validation-legacy'){
       for(const [relative,transform] of [['workspace/src/normalize.mjs',(b:Buffer)=>Buffer.concat([b,Buffer.from('// foreign edit\n')])],['workspace/test/normalize.test.mjs',(b:Buffer)=>Buffer.concat([b,Buffer.from('// foreign protected change\n')])],['operation/implementer/completed.json',()=>Buffer.from('{}')],['operation/attempt-1/post-repair-1/result.json',()=>Buffer.from('{}')],['plan.json',()=>Buffer.from('{}')]] as Array<[string,(b:Buffer)=>Buffer]>){const path=join(old.plan.request.workspaceRequest.executionRoot,relative),b=await readFile(path);await writeFile(path,transform(b));assert.equal((await post('/api/project-work/'+id+'/correct-validation',{})).status,503);assert.deepEqual(await readFile(f.trace),before);await writeFile(path,b);}
       const checkout=join(old.plan.operationRoot,'attempt-1','post-repair-1','candidate-checkout');
       assert.equal(await readFile(join(checkout,'.vscode','launch.json'),'utf8'),'{"configurations":[]}');
       const unbound=join(old.plan.operationRoot,'attempt-1','unregistered','candidate-checkout');
       await mkdir(unbound,{recursive:true});await writeFile(join(unbound,'launch.json'),'{}');
       const unknownChild=await post('/api/project-work/'+id+'/correct-validation',{});
       assert.equal(unknownChild.status,503);assert.match(unknownChild.value.error,/child_active_or_unknown/);
       await rm(dirname(unbound),{recursive:true});
       const child=join(old.plan.operationRoot,'implementer','tool-host-'+process.pid);await mkdir(child);await writeFile(join(child,'launch.json'),'{}');await writeFile(join(child,'process.json'),canonical({pid:process.pid}));const activeChild=await post('/api/project-work/'+id+'/correct-validation',{});assert.equal(activeChild.status,503);assert.match(activeChild.value.error,/child_active_or_unknown/);await rm(child,{recursive:true});
       const indexPath=join(old.plan.workspace,'.git/index'),index=await readFile(indexPath);await git(old.plan.workspace,['update-index','--force-remove','README.md']);assert.equal((await post('/api/project-work/'+id+'/correct-validation',{})).status,503);await writeFile(indexPath,index);
       const definitionBytes=await readFile(join(versionRoot,'tests.json'));await writeFile(join(versionRoot,'tests.json'),canonical({schemaVersion:2,executor:docker,tools:[]}));assert.equal((await post('/api/project-work/'+id+'/correct-validation',{})).status,503);await writeFile(join(versionRoot,'tests.json'),definitionBytes);
       const db=new DatabaseSync(join(store,'queue.sqlite'));try{db.prepare('INSERT INTO meta(key,value) VALUES(?,?)').run('resource-ledger:synthetic-not-covered','{}');assert.equal((await post('/api/project-work/'+id+'/correct-validation',{})).status,503);db.prepare('DELETE FROM meta WHERE key=?').run('resource-ledger:synthetic-not-covered');}finally{db.close();}assert.deepEqual(await readFile(f.trace),before);
     }
     if(fault==='validation-cross-process-stop'){
       const reserve=IssueImplementations.prototype.reserveValidationCorrection;
       let intercepted=0;
       t.mock.method(IssueImplementations.prototype,'reserveValidationCorrection',function(this:IssueImplementations,...args:Parameters<IssueImplementations['reserveValidationCorrection']>){
         const result=reserve.apply(this,args);intercepted++;
         assert.doesNotMatch(fsSync.readFileSync(join(result.nativeDirectory,'stdin.ndjson'),'utf8'),/"method":"turn\/start"/);
         stopImplementationInOtherProcess(store,failed.draft.source,failed.draft.requestId);
         return result;
       });
       const correct=()=>post('/api/project-work/'+id+'/correct-validation',{});
       assert.equal((await correct()).status,202);
       const failedId=failed.draft.requestId;
       for(let i=0;i<300;i++){
         const state=q.issueImplementations().state(failed.draft.source,failedId);
         if(state.reason==='implementation_stopped')break;
         await new Promise(r=>setTimeout(r,20));
       }
       const stopped=q.issueImplementations().state(failed.draft.source,failedId);
       assert.equal(stopped.reason,'implementation_stopped');assert.equal(stopped.stopped,true);
       assert.equal(intercepted,1);assert.ok(stopped.validationCorrection);
       const wire=join(stopped.validationCorrection.nativeDirectory,'stdin.ndjson');
       assert.doesNotMatch(await readFile(wire,'utf8'),/"method":"turn\/start"/);
       assert.equal((await correct()).status,503);
       assert.equal(intercepted,1);
       assert.deepEqual(q.issueImplementations().state(failed.draft.source,failedId).validationCorrection,stopped.validationCorrection);
       assert.doesNotMatch(await readFile(wire,'utf8'),/"method":"turn\/start"/);
       return;
     }
     if(fault==='validation-stopped'){
       const route='/api/project-work/'+id,original=q.issueImplementations().state(old.source,old.id);
       const leasePath=join(old.plan.workspace,'.git/tongxu-writer.json'),lease=JSON.parse(await readFile(leasePath,'utf8'));
       const resultPath=join(original.validationFailure.testsDirectory,'result.json'),testResult=await readFile(resultPath);
       const modified=join(old.plan.workspace,'src/normalize.mjs'),originalEdit=await readFile(modified);
       const db=new DatabaseSync(join(store,'queue.sqlite'),{readOnly:true});t.after(()=>db.close());
       const claim=()=>db.prepare('SELECT * FROM claims WHERE operation=?').get(old.operation);
       const originalClaim=claim();assert.ok(originalClaim);
       assert.equal((await post(route+'/stop',{})).status,200);
       assert.equal((await post(route+'/correct-validation',{})).status,503);
       const cold=async()=>{await app.close();app=await startWorkbench(planPath,undefined,dependencies);url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};await get('/api/github/projects');};
       await cold();
       const reconcile=(requestId=old.id)=>post(route+'/reconcile-validation',{requestId});
       assert.equal((await reconcile(randomUUID())).status,503);
       correctionIssueEdit=' The adopted Issue body now differs from the original.';
       try{
         assert.equal((await reconcile()).value.error,'implementation_issue_source_changed');
         assert.deepEqual(claim(),originalClaim);
       }finally{correctionIssueEdit='';}
       const authority=await readFile(originals),decisions=JSON.parse(authority.toString());
       decisions[1].comment.body=decisions[1].graph.data.node.body='Fixture no longer confirms the original decision';
       await writeFile(originals,JSON.stringify(decisions));
       try{
         assert.equal((await reconcile()).value.error,'owner_source_not_an_exact_decision');
         assert.deepEqual(claim(),originalClaim);
       }finally{await writeFile(originals,authority);}
       await rename(originals,originals+'.unavailable');
       try{
         assert.equal((await reconcile()).value.error,'owner_original_source_unavailable');
         assert.deepEqual(claim(),originalClaim);
       }finally{await rename(originals+'.unavailable',originals);}
       await rename(resultPath,resultPath+'.missing');
       try{assert.equal((await reconcile()).status,503);assert.deepEqual(claim(),originalClaim);assert.equal(await exists(leasePath),true);}
       finally{await rename(resultPath+'.missing',resultPath);}
       const close=IssueImplementations.prototype.closeValidationFailure;
       const crash=t.mock.method(IssueImplementations.prototype,'closeValidationFailure',function(this:IssueImplementations,...args:Parameters<typeof close>){
         const saved=close.apply(this,args);
         assert.equal(saved.result.status,'failed');
         throw new Error('fixture_after_stopped_validation_terminal');
       });
       try{
         const blocked=await reconcile();
         assert.equal(blocked.status,503,JSON.stringify(blocked));
         assert.equal(crash.mock.callCount(),1,JSON.stringify(blocked));
         assert.equal(await exists(leasePath),true);
       }finally{crash.mock.restore();}
       await cold();
       assert.equal((await reconcile()).status,200);
       assert.equal((await reconcile()).status,200);
       const state=q.issueImplementations().state(old.source,old.id);
       assert.equal(state.stopped,true);assert.equal(state.result.status,'failed');assert.equal(state.result.H1,null);
       assert.deepEqual(state.result.report,oldReport);
       assert.equal(state.validationCorrection,null);assert.equal(claim(),undefined);
       assert.equal(await exists(leasePath),false);
       const history=join(lease.operation,'ownership-history');
       assert.deepEqual(JSON.parse(await readFile(join(history,lease.generation+'-lock.json'),'utf8')),lease);
       assert.equal(JSON.parse(await readFile(join(history,lease.generation+'-released.json'),'utf8')).outcome,'known_validation_failure_closed');
       const visible=(await get(route)).value;
       assert.equal(visible.draft.version,1);assert.equal(visible.draft.stopRequested,true);assert.equal(visible.draft.requestId,old.id);
       assert.equal(visible.resultStatus.current,false);assert.equal((await post(route+'/correct-validation',{})).status,503);
       assert.deepEqual(await readFile(modified),originalEdit);assert.deepEqual(await readFile(resultPath),testResult);
       assert.equal(await git(old.plan.workspace,['rev-parse','HEAD']),old.H0);
       assert.deepEqual(await readFile(f.trace),before);
       return;
     }
     if(fault==='validation-authority'){const rows=JSON.parse(await readFile(originals,'utf8'));rows[1].comment.body='changed original authority';rows[1].graph.data.node.body=rows[1].comment.body;await writeFile(originals,JSON.stringify(rows));}
     const correction=await post('/api/project-work/'+id+'/correct-validation',{});assert.equal(correction.status,202,JSON.stringify(correction));
     if(!futureValidation){assert.equal(correction.value.waitingForOwner,true);const owner=new URL(ownerURLs.at(-1)!),token=owner.hash.slice(1),h={Authorization:'Owner '+token,Origin:url.origin,'Content-Type':'application/json'},preview=await(await fetch(url.origin+'/api/project-owner',{headers:h})).json() as any;assert.equal(preview.preview.materialOnly,true);assert.equal(preview.preview.readableDefinition.script,proposal.validation.script);assert.equal(JSON.parse(await readFile(originals,'utf8')).length,2);const approved=await fetch(url.origin+'/api/project-owner/approve',{method:'POST',headers:h,body:'{}'}),approvedBody=await approved.json();assert.equal(approved.status,202,JSON.stringify(approvedBody));}
     if(fault==='validation-legacy'){const repeated=await post('/api/project-work/'+id+'/correct-validation',{});assert.ok([202,503].includes(repeated.status));const other=await post('/api/project-work/create',{...first,requestId:randomUUID(),conversationId:randomUUID(),issueNumber:202,newWork:true});assert.equal(other.status,200);assert.equal((await post('/api/project-work/'+other.value.id+'/prepare',{goal:'Independent read-only preparation while the original correction is active.'})).status,202);await wait(other.value.id,'prepared');}
     if(fault==='validation-authority'){let refused=false;for(let i=0;i<200;i++){const v=(await get('/api/project-work/'+id)).value,r=v.execution.requests[0];if(!r.controllerActive&&r.reason){refused=true;break;}await new Promise(r=>setTimeout(r,20));}assert.equal(refused,true);const state=q.issueImplementations().state(failed.draft.source,failed.draft.requestId);assert.equal(state.validationCorrection,null);assert.equal(state.result,null);assert.deepEqual(await readFile(f.trace),before);assert.equal(await exists(join(state.plan.operationRoot,'validation-correction')),false);return;}
     if(fault==='validation-interrupt'){
       let interrupted:any;for(let i=0;i<1000;i++){const v=(await get('/api/project-work/'+id)).value,r=v.execution.requests[0];if(!r.controllerActive&&r.reason){interrupted=v;break;}await new Promise(r=>setTimeout(r,20));}assert.ok(interrupted);assert.equal(interrupted.execution.requests[0].phase,'active_or_unknown');assert.equal(interrupted.draft.delivery==null,true);const state=q.issueImplementations().state(failed.draft.source,failed.draft.requestId);assert.ok(state.validationCorrection);assert.equal(state.result,null);assert.equal(await exists(join(state.plan.workspace,'.git/tongxu-writer.json')),true);const trace=await readFile(f.trace);await post('/api/project-work/'+id+'/correct-validation',{});await get('/api/project-work/'+id);assert.deepEqual(await readFile(f.trace),trace);await app.close();app=await startWorkbench(planPath,undefined,dependencies);url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};await get('/api/github/projects');await get('/api/project-work/'+id);await post('/api/project-work/'+id+'/correct-validation',{});assert.deepEqual(await readFile(f.trace),trace);return;
     }
     let corrected:any;for(let i=0;i<1000;i++){const v=(await get('/api/project-work/'+id)).value;if(v.execution.requests[0].reason&&!v.execution.requests[0].controllerActive&&v.execution.requests[0].phase!=='returned')throw Error(v.execution.requests[0].reason);if(v.execution.requests[0].phase==='returned'&&!v.execution.requests[0].controllerActive){corrected=v;break;}await new Promise(r=>setTimeout(r,20));}assert.ok(corrected,'explicit correction must return a known outcome');const state=q.issueImplementations().state(failed.draft.source,failed.draft.requestId);assert.equal(state.operation,old.operation);if(fault==='validation-large'){const d=q.tasks().definition(state.task),current=await tree(state.plan.workspace,true);assert.equal(d.paths.length,1);assert.ok(d.paths.every(p=>state.plan.request.workspaceRequest.materialPaths.includes(p)));assert.equal(state.plan.request.workspaceRequest.allowedPaths.length,3);assert.ok(state.plan.request.workspaceRequest.allowedPaths.reduce((n:string|number,p:string)=>Number(n)+current[p]!.bytes,0)>384*1024);}assert.equal(state.requestSha256,old.requestSha256);assert.equal(state.validationCorrection.inputSha256,hash(JSON.parse(await readFile(join(state.validationCorrection.nativeDirectory,'inputs.json'),'utf8'))[0].input));assert.deepEqual(await readFile(join(state.plan.operationRoot,'input-manifest.json')),originalManifest);assert.deepEqual(await readFile(join(versionRoot,'tests.json')),script);assert.deepEqual(corrected.execution.reports[0].originalValidationFailure.report,oldReport);assert.equal(await exists(join(state.plan.workspace,'.git/tongxu-writer.json')),false);const checkDb=new DatabaseSync(join(store,'queue.sqlite'),{readOnly:true});try{assert.equal((checkDb.prepare('SELECT count(*) n FROM claims WHERE operation=?').get(old.operation) as any).n,0);}finally{checkDb.close();}
     if(fault==='validation-failed'){assert.equal(state.result.status,'failed');assert.equal(state.result.H1,null);assert.equal(corrected.draft.delivery==null,true);}else{assert.equal(state.result.status,'completed');assert.ok(state.result.H1);const controls=await IssueImplementationControls.load(failed.draft.catalog.path,failed.draft.catalog.sha256,'fixture/reception',async n=>({number:n,title:'Real task shape '+n,body:'Preserve trim/default; add optional fallback.',url:'https://github.com/fixture/reception/issues/'+n}),async()=>{});const proof=await controls.ownerFeedbackProof(store,{source:state.source,requestId:state.id,task:state.task,operation:state.operation,requestSha256:state.requestSha256});assert.ok(proof.files.some(x=>x.path.includes('validation-correction/native')));assert.ok(proof.files.some(x=>x.path.includes('/implementer/')));if(fault==='validation-large'){const d=q.tasks().definition(state.task),path=state.plan.request.workspaceRequest.allowedPaths.find((p:string)=>!d.paths.includes(p));assert.ok(path);const file=join(state.plan.workspace,path),bytes=await readFile(file);await writeFile(file,Buffer.concat([bytes,Buffer.from('\n// unobserved foreign edit\n')]));const {assertImplementationOwnerSourceSync}=await import('../../src/implementation-owner-feedback.js');assert.throws(()=>assertImplementationOwnerSourceSync(proof),/source_no_longer_current/);await assert.rejects(controls.readSupplement({source:state.source,requestId:state.id,task:state.task,operation:state.operation},null,'must not ignore an unobserved allowed path'));await writeFile(file,bytes);}assert.equal((await controls.readSupplement({source:state.source,requestId:state.id,task:state.task,operation:state.operation},null,'same-scope next result')).ready,true);await controls.drain();
       if(fault==='validation-legacy'){const target=(await get('/api/project-secretary')).value.supplementTargets.find((x:any)=>x.source===state.source&&x.requestId===state.id),{title,...identity}=target;assert.equal((await post('/api/project-secretary/supplement',{conversationId:first.conversationId,requestId:randomUUID(),target:identity,text:'Explain the preserved fallback with one original-scope comment.'})).status,202);let supplemented=false;for(let i=0;i<1000;i++){const v=(await get('/api/project-work/'+id)).value;if(v.execution.requests.length===2&&v.execution.requests.every((r:any)=>r.phase==='returned'&&!r.controllerActive)&&v.draft.delivery?.H===v.execution.reports[1]?.H1){supplemented=true;break;}await new Promise(r=>setTimeout(r,20));}assert.equal(supplemented,true);}
}
     const trace=await readFile(f.trace),comments=JSON.parse(await readFile(originals,'utf8')).length;assert.equal(comments,futureValidation?2:3);await post('/api/project-work/'+id+'/correct-validation',{});await new Promise(r=>setTimeout(r,50));assert.deepEqual(await readFile(f.trace),trace);assert.equal(trace.toString().split('model-input').length-1,fault==='validation-legacy'?5:3);
     await app.close();app=await startWorkbench(planPath,undefined,dependencies);url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};await get('/api/github/projects');assert.equal((await get('/api/project-work/'+id)).value.execution.reports[0].report.decision,fault==='validation-failed'?'no_change':'implemented');assert.deepEqual(await readFile(f.trace),trace);return;
   }
   if(fault&&fault!=='receipt-pending'&&!validationFault&&!readonlyFault&&!preparationRetag&&fault!=='implementation-ai'&&fault!=='literal-large'){
     if(fault.startsWith('stop-')||fault==='drain'){
       for(let i=0;i<500&&!await exists(originals+'.waiting');i++)await new Promise(r=>setTimeout(r,10));assert.equal(await exists(originals+'.waiting'),true);
       const expected=fault==='stop-delegate-comments'?1:0;assert.equal(JSON.parse(await readFile(originals,'utf8')).length,expected);
       if(fault==='drain'){const closing=app.close();await new Promise(r=>setTimeout(r,25));await rm(originals+'.hold');await closing;app=await startWorkbench(planPath,undefined,dependencies);url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};await get('/api/github/projects');}
       else{assert.equal((await post('/api/project-work/'+id+'/stop',{})).value.stopRequested,true);await rm(originals+'.hold');}
       await wait(id,'authorizing');assert.equal(JSON.parse(await readFile(originals,'utf8')).length,expected);assert.equal((await readFile(f.trace,'utf8')).split('model-input').length-1,1);return;
     }
     await wait(id,'authorizing');const failed=(await get('/api/project-work/'+id)).value,before=await readFile(f.trace),comments=JSON.parse(await readFile(originals,'utf8'));
     assert.equal(failed.draft.version,1);assert.equal(failed.draft.catalog==null,true);assert.equal(comments.length,fault==='unknown-adopt'?0:fault==='lost-delegate'?2:1);
     // Cold reopen must still offer the same authorizing version, without input.
     await app.close();app=await startWorkbench(planPath,undefined,dependencies);url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};await get('/api/github/projects');const cold=(await get('/api/project-work/'+id)).value;assert.equal(cold.draft.stage,'authorizing');assert.equal(cold.draft.version,1);assert.deepEqual(await readFile(f.trace),before);
     const {page}=await import('../w7/github-projects-ui-fixture.js');const ui=await page();ui.run(await readFile(new URL('../../../web/workbench/implementation.js',import.meta.url),'utf8'));ui.run(await readFile(new URL('../../../web/workbench/project-work.js',import.meta.url),'utf8'));
     ui.run("entryInfo={githubProjects:true,projectWork:true};gh.selected={id:1,nodeId:'R_FIRST',fullName:'fixture/reception'};state={tasks:[],project:{repository:gh.selected}};let d=projectWorkData();d.ready=true;d.selected="+JSON.stringify(id)+";d.detail="+JSON.stringify(cold)+";d.works=["+JSON.stringify((await get('/api/project-work')).value.works.find((x:any)=>x.id===id))+"];view='project-work';renderProjectWork();");
     const buttons:string[]=[];const visit=(n:any)=>{if(n.tag==='button')buttons.push(n.textContent);for(const c of n.children??[])visit(c);};visit(ui.nodes.get('content'));assert.ok(buttons.includes('核对原批准并继续原工作'));
     const retry=await post('/api/project-work/'+id+'/start',confirm);assert.equal(retry.value.waitingForOwner,true);const token=new URL(ownerURLs.at(-1)!).hash.slice(1);await fetch(url.origin+'/api/project-owner/approve',{method:'POST',headers:{Authorization:'Owner '+token,Origin:url.origin,'Content-Type':'application/json'},body:'{}'});
     if(fault==='unknown-adopt'){const waiting=await wait(id,'authorizing');assert.equal(waiting.problem,'project_work_owner_source_unknown');assert.equal(JSON.parse(await readFile(originals,'utf8')).length,0);assert.deepEqual(await readFile(f.trace),before);return;}
     await wait(id,'delivered');const recovered=(await get('/api/project-work/'+id)).value;assert.equal(recovered.draft.version,1);assert.equal(recovered.draft.requestId,detail.draft.requestId);assert.equal(recovered.execution.reports.length,1);assert.equal(JSON.parse(await readFile(originals,'utf8')).length,2);assert.equal((await readFile(f.trace,'utf8')).split('model-input').length-1,2);assert.equal(await git(f.objects,['rev-parse',recovered.draft.delivery.branch]),recovered.execution.reports[0].H1);return;
   }
   if(fault==='receipt-pending'){
     const pending=async()=>{for(let i=0;i<1000;i++){const v=(await get('/api/project-work/'+id)).value;if(v.draft.delivery?.problem==='fixture_receipt_checkout_interruption')return v;await new Promise(r=>setTimeout(r,25));}throw Error('pending_receipt_timeout');};
     const original=await pending(),h1=original.execution.reports[0].H1,receipt1=join(resultDirectory,'receipt-'+h1),intent1=join(receipt1,'receipt-'+h1+'.json'),intentBytes=await readFile(intent1),oldEvidence=await readdir(receipt1);
     const target=(await get('/api/project-secretary')).value.supplementTargets.find((x:any)=>x.source===original.draft.source&&x.requestId===original.draft.requestId);assert.ok(target);const {title,...identity}=target;
     assert.equal((await post('/api/project-secretary/supplement',{conversationId:first.conversationId,requestId:randomUUID(),target:identity,text:'Add the original-scope comment while the original receipt is interrupted.'})).status,202);
     let supplemented:any;for(let i=0;i<1000;i++){const v=(await get('/api/project-work/'+id)).value;if(v.execution.reports.length===2&&v.execution.requests.every((r:any)=>!r.controllerActive)&&receiptFailures>=2){supplemented=v;break;}await new Promise(r=>setTimeout(r,25));}assert.ok(supplemented,'normal supplement must finish and attempt its callback');
     // Keep the original fault through the automatic H2 callback, then let one
     // normal receive request recover H1 and advance H2 without another model.
     assert.equal((await post('/api/project-work/'+id+'/receive',{})).status,503);
     const blocked=(await get('/api/project-work/'+id)).value,h2=supplemented.execution.reports[1].H1;assert.notEqual(h2,h1);assert.equal(blocked.draft.delivery.H,h1);assert.equal(blocked.draft.delivery.status,'pending');assert.equal(await exists(join(resultDirectory,'receipt-'+h2)),false);
     const trace=await readFile(f.trace);childProcess.spawn=spawn;syncBuiltinESMExports();
     const received=await post('/api/project-work/'+id+'/receive',{});assert.equal(received.status,200,JSON.stringify(received));assert.equal(received.value.H,h2);
     const done=(await get('/api/project-work/'+id)).value;assert.equal(done.draft.stage,'delivered');assert.equal(done.draft.delivery.status,'received');assert.equal(done.draft.delivery.H,h2);assert.equal(done.draft.delivery.previous,h1);assert.equal(await git(f.objects,['rev-parse',done.draft.delivery.branch]),h2);assert.equal(await git(resultWorkspace,['rev-parse','HEAD']),h2);
     assert.deepEqual(done.execution.reports, supplemented.execution.reports);assert.deepEqual(await readFile(intent1),intentBytes);for(const name of oldEvidence)assert.ok((await readdir(receipt1)).includes(name));assert.deepEqual(done.draft.events.filter((e:any)=>e.kind==='result_received').map((e:any)=>e.detail.split(' ')[0]),[h1,h2]);
     const h2Intent=JSON.parse(await readFile(join(resultDirectory,'receipt-'+h2,'receipt-'+h2+'.json'),'utf8'));assert.equal(h2Intent.previous,h1);assert.equal((await post('/api/project-work/'+id+'/receive',{})).status,200);assert.deepEqual(await readFile(f.trace),trace);
     await app.close();app=await startWorkbench(planPath,undefined,dependencies);url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};await get('/api/github/projects');assert.equal((await post('/api/project-work/'+id+'/receive',{})).status,200);assert.equal((await get('/api/project-work/'+id)).value.draft.delivery.H,h2);assert.deepEqual(await readFile(f.trace),trace);assert.equal(trace.toString().split('model-input').length-1,3);return;
   }
   await wait(id,'delivered');const afterApproval=await readFile(f.trace);const duplicateApproval=await fetch(url.origin+'/api/project-owner/approve',{method:'POST',headers:ownerHeaders,body:'{}'});assert.equal((await duplicateApproval.json() as any).duplicate,true);assert.deepEqual(await readFile(f.trace),afterApproval);
   const done=(await get('/api/project-work/'+id)).value;
   if(fault==='literal-large'){const c=JSON.parse(await readFile(done.draft.catalog.path,'utf8')),q=await QueueStore.open(c.entries[0].store);try{const state=q.issueImplementations().state(done.draft.source,done.draft.requestId),p=JSON.parse(await readFile(state.plan.path,'utf8')),manifest=JSON.parse(await readFile(join(state.plan.operationRoot,'input-manifest.json'),'utf8')),source=await readFile(join(state.plan.workspace,'src/normalize.mjs'),'utf8'),before=await readFile(join(f.objects,'src/normalize.mjs'),'utf8');assert.equal(state.plan.request.editProfile,'literal-edits-v1');assert.equal(p.editProfile,'literal-edits-v1');assert.equal(manifest.editProfile,'literal-edits-v1');assert.ok(Buffer.byteLength(source)>180000);assert.equal(source.split('\n// padding\n')[1],before.split('\n// padding\n')[1]);const calls=await readdir(join(state.plan.operationRoot,'calls'));for(const name of calls){const call=JSON.parse(await readFile(join(state.plan.operationRoot,'calls',name),'utf8'));if(call.request.tool==='tongxu_replace_file'){assert.ok(call.request.arguments.edits);assert.equal(call.request.arguments.text,undefined);assert.ok(Buffer.byteLength(JSON.stringify(call.request))<1500);assert.equal(call.beforeExecutable,call.afterExecutable);}}}finally{q.close();}}
   if(fault==='implementation-ai'){const catalog=JSON.parse(await readFile(done.draft.catalog.path,'utf8')),queue=await QueueStore.open(catalog.entries[0].store);try{const state=queue.issueImplementations().state(done.draft.source,done.draft.requestId),plan=JSON.parse(await readFile(state.plan.path,'utf8')),manifest=JSON.parse(await readFile(join(state.plan.operationRoot,'input-manifest.json'),'utf8'));if(n===201){assert.equal(state.plan.request.implementationAI,undefined);assert.equal(plan.implementationAI,undefined);assert.equal(await exists(join(state.plan.operationRoot,'implementer/model-choice.json')),false);}else{assert.equal(state.plan.request.implementationAI.roles.implementer.model,'fixture-astra');assert.deepEqual(plan.implementationAI,state.plan.request.implementationAI);assert.deepEqual(manifest.implementationAI,state.plan.request.implementationAI);const actual=JSON.parse(await readFile(join(state.plan.operationRoot,'implementer/model-choice.json'),'utf8'));assert.equal(actual.actualModel,'fixture-astra');assert.equal(actual.actualEffort,'max');await chooseImplementer('fixture-second');}}finally{queue.close();}}
   assert.equal(done.execution.reports.length,1);assert.equal(done.execution.reports[0].tests.passed,true);assert.equal(await git(f.objects,['rev-parse',done.draft.delivery.branch]),done.execution.reports[0].H1);assert.equal(await git(f.objects,['rev-parse','HEAD']),H);
   if(preparationRetag){
     const entry=JSON.parse(await readFile(done.draft.catalog.path,'utf8')).entries[0],q=await QueueStore.open(entry.store);
     try{
       const state=q.issueImplementations().state(entry.id,done.draft.requestId),expected=imageId(docker.image);
       const execution=JSON.parse(await readFile(join(state.plan.operationRoot,'attempt-1','post-repair-1','tool-0','execution.json'),'utf8'));
       assert.equal(entry.expectedImage,expected);
       assert.equal(execution.before.Image,expected);
       assert.equal(execution.connection.config.image,tag);
       assert.notEqual(execution.before.Image,imageId(tag!));
       assert.equal(state.result.H1,done.draft.delivery.H);
       t.diagnostic(JSON.stringify({preparedImage:expected,retargetedImage:imageId(tag!),actualImage:execution.before.Image,H:state.result.H1}));
     }finally{q.close();}
     return;
   }
   const trace=await readFile(f.trace);await post('/api/project-work/'+id+'/start',confirm);for(let i=0;i<100&&((await get('/api/project-work')).value.works.find((w:any)=>w.id===id).active);i++)await new Promise(r=>setTimeout(r,20));assert.deepEqual(await readFile(f.trace),trace);
 }
 const original=(await get('/api/project-work/'+(fault==='implementation-ai'?secondWorkId:first.requestId))).value,secretary=(await get('/api/project-secretary')).value,target=secretary.supplementTargets.find((x:any)=>x.source===original.draft.source&&x.requestId===original.draft.requestId);assert.ok(target);const {title,...identity}=target,supplementId=randomUUID();
 const supplemented=await post('/api/project-secretary/supplement',{conversationId:first.conversationId,requestId:supplementId,target:identity,text:'Add a short source comment explaining the preserved fallback without changing the accepted behavior.'});assert.equal(supplemented.status,202);
 let supplementedResult:any;for(let i=0;i<1000;i++){const detail=(await get('/api/project-work/'+original.draft.id)).value;if(detail.execution.reports.length===2&&detail.draft.delivery?.status==='received'&&detail.draft.stage==='delivered'&&detail.draft.delivery?.H===detail.execution.reports[1].H1){supplementedResult=detail;break;}await new Promise(r=>setTimeout(r,25));}assert.ok(supplementedResult);assert.notEqual(supplementedResult.execution.reports[0].H1,supplementedResult.execution.reports[1].H1);assert.equal(await git(f.objects,['rev-parse',supplementedResult.draft.delivery.branch]),supplementedResult.execution.reports[1].H1);
 if(fault==='implementation-ai'){const c=JSON.parse(await readFile(original.draft.catalog.path,'utf8')),q=await QueueStore.open(c.entries[0].store);try{const last=q.issueImplementations().requests(original.draft.source).at(-1)!;assert.equal(last.plan.request.implementationAI.roles.implementer.model,'fixture-astra');assert.equal(JSON.parse(await readFile(join(last.plan.operationRoot,'implementer/model-choice.json'),'utf8')).actualModel,'fixture-astra');}finally{q.close();}}
 const supplementTrace=await readFile(f.trace);assert.equal((await post('/api/project-secretary/supplement',{conversationId:first.conversationId,requestId:supplementId,target:identity,text:'Add a short source comment explaining the preserved fallback without changing the accepted behavior.'})).status,202);await new Promise(r=>setTimeout(r,100));assert.deepEqual(await readFile(f.trace),supplementTrace);
 const before=await readFile(f.trace);await app.close();app=await startWorkbench(planPath,undefined,dependencies);url=new URL(app.url);headers={...headers,Authorization:'Bearer '+url.hash.slice(1)};await get('/api/github/projects');const final=await get('/api/project-work');assert.equal(final.value.works.length,2);assert.equal(final.value.settings.repositoryPath,f.objects);for(const w of final.value.works)assert.equal((await get('/api/project-work/'+w.id)).value.execution.reports.length,w.id===original.draft.id?2:1);assert.deepEqual(await readFile(f.trace),before);
 assert.equal(JSON.parse(await readFile(originals,'utf8')).length,4);assert.equal((await readFile(f.trace,'utf8')).trim().split('\n').map(s=>JSON.parse(s)).filter(x=>x.kind==='model-input').length,5);
}
