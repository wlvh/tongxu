import type test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { hash } from '../../src/snapshot.js';
import { prepareRepairFixture, type RepairConfig } from '../../src/repair.js';

export function revokeInOtherProcess(operation: string) {
  const cli = fileURLToPath(new URL('../../src/repair-cli.js', import.meta.url));
  const reply = execFileSync(process.execPath, [cli, 'revoke', '--output', operation,
    '--source', 'fixture: separate process revoked before input'], {encoding:'utf8',timeout:10000});
  assert.deepEqual(JSON.parse(reply), {status:'revoked'});
}

export async function fixture(t: test.TestContext, mode = '', cleanup = true, timeoutMs = 3000) {
  const root = await mkdtemp(join(await realpath(tmpdir()), 'tongxu-controlled-fixture-')); if (cleanup) t.after(() => rm(root, { recursive: true, force: true }));
  const trace = join(root, 'trace.ndjson'); await writeFile(trace, '');
  const code = `#!${process.execPath}
import fs from 'node:fs';import readline from 'node:readline';
const mode=${JSON.stringify(mode.startsWith('project-') ? mode.slice(8) : mode)},trace=${JSON.stringify(trace)},claude=process.argv[1].includes('claude');
const log=x=>fs.appendFileSync(trace,JSON.stringify(x)+'\\n');const emit=x=>process.stdout.write(JSON.stringify(x)+'\\n');
log({kind:'process',claude,args:process.argv.slice(2)});
if(process.argv.includes('--version')){console.log(claude?'2.1.233 (Claude Code)':'codex-cli 0.163.0-alpha.10.2');process.exit(0)}
if(claude&&process.argv.includes('auth')){emit({loggedIn:true,authMethod:'claude.ai',apiProvider:'firstParty',subscriptionType:'max'});process.exit(0)}
if(claude){let input='';process.stdin.on('data',b=>input+=b);process.stdin.on('end',()=>{log({kind:'model-input',role:'impact'});emit({type:'system',subtype:'init',session_id:'fixture-impact-'+process.pid,claude_code_version:'2.1.233',model:'fixture',permissionMode:'dontAsk',apiKeySource:'none',tools:[],mcp_servers:[]});emit({type:'assistant',session_id:'fixture-impact-'+process.pid,parent_tool_use_id:null,message:{content:[{type:'text',text:'Fixture impact analysis'}]}});emit({type:'result',session_id:'fixture-impact-'+process.pid,subtype:'success',is_error:false,terminal_reason:'completed',stop_reason:'end_turn',result:'Synthetic impact verification: bounded clamp correction is supported. This is fixture evidence only.',usage:{},total_cost_usd:0});});}
else{let thread,turn=0,context,current,stage,readHash,repairing=false;const rl=readline.createInterface({input:process.stdin});
const finish=(report)=>{const item={id:current+'-final',type:'agentMessage',phase:'final_answer',text:JSON.stringify(report)};emit({method:'item/completed',params:{threadId:thread.id,turnId:current,completedAtMs:100,item}});emit({method:'turn/completed',params:{threadId:thread.id,turn:{id:current,status:'completed',rootTurnId:current,items:[item],itemsView:'full',error:null}}});};
const tool=(name,args)=>{stage=name;log({kind:'tool-request',name});emit({id:'tool-'+current+'-'+name,method:'item/tool/call',params:{threadId:thread.id,turnId:current,callId:'call-'+process.pid+'-'+turn+'-'+name,tool:name,namespace:null,arguments:args}})};
rl.on('line',line=>{const m=JSON.parse(line);
if(!m.method&&typeof m.id==='string'&&m.id.startsWith('tool-')){if(m.error)return;const v=JSON.parse(m.result.contentItems[0].text);if(stage==='tongxu_read_file'){readHash=v.sha256;if(!repairing){tool('tongxu_run_tests',{});return;}tool('tongxu_replace_file',{path:mode==='outside'?'README.md':'clamp.mjs',expectedSha256:readHash,text:'// repaired by synthetic agent fixture\\nexport function clamp(value,low,high){return Math.min(high,Math.max(low,value));}\\n'});}else if(stage==='tongxu_replace_file'){if(mode.startsWith('interrupt')&&!fs.existsSync(trace+'.interrupted')){fs.writeFileSync(trace+'.interrupted','yes');process.exit(7)}else tool('tongxu_run_tests',{});}else finish({candidateH:context.candidate.H,decision:repairing?'repaired':mode==='refuted'?'refuted':'confirmed',report:'Synthetic agent used registered tools in the allowed phase.'});return;}
if(!('id'in m))return;let result={};
if(m.method==='model/list')result={data:[{model:'fixture-astra',supportedReasoningEfforts:[{reasoningEffort:'max'}]}],nextCursor:null};
if(m.method==='account/read')result={account:{type:'chatgpt'}};
if(m.method==='account/rateLimits/read')result={ordinaryUsageAllowed:true};
if(m.method==='config/read')result={config:{mcp_servers:{},web_search:'disabled',model_provider:'openai',service_tier:'default',features:Object.fromEntries(process.argv.filter(x=>x.startsWith('features.')).map(x=>[x.slice(9).split('=')[0],x.split('=')[1]==='true']))}};
if(m.method==='thread/start'){const id='fixture-thread-'+process.pid;thread={id,sessionId:id,cwd:m.params.cwd,source:'appServer',cliVersion:'0.163.0-alpha.10.2',parentThreadId:null,forkedFromId:null};emit({id:m.id,result:{thread,model:m.params.model??'fixture',reasoningEffort:m.params.config?.model_reasoning_effort??'high',cwd:thread.cwd,modelProvider:'openai',approvalPolicy:'never',sandbox:{type:'readOnly',networkAccess:false},instructionSources:[]}});emit({method:'thread/started',params:{thread}});return;}
if(m.method==='turn/start'){current='fixture-turn-'+(++turn);const text=m.params.input[0].text;repairing=text.startsWith('The host has now explicitly');context=JSON.parse(text.slice(text.lastIndexOf('\\n')+1));log({kind:'model-input',role:m.params.outputSchema.properties.verdict?'review':'fact',turn});emit({id:m.id,result:{turn:{id:current}}});emit({method:'turn/started',params:{threadId:thread.id,turn:{id:current,status:'inProgress',items:[],rootTurnId:current}}});if(mode==='host-unavailable'&&turn===1){emit({method:'warning',params:{threadId:thread.id,message:'Code Mode is unavailable because code-mode host is disabled.'}});return;}if(m.params.outputSchema.properties.verdict){if((mode==='review-interrupt'||mode==='interrupt-twice')&&!fs.existsSync(trace+'.review-interrupted')){fs.writeFileSync(trace+'.review-interrupted','yes');process.exit(9)}if(mode==='empty-review'){finish({candidateH:context.candidate.H,verdict:'REWORK_REQUIRED',report:'Synthetic incomplete report; no owner choice.',findings:[]});}else if(mode==='interrupt-rework'&&!fs.existsSync(trace+'.rework')){fs.writeFileSync(trace+'.rework','yes');finish({candidateH:context.candidate.H,verdict:'REWORK_REQUIRED',report:'Synthetic valid rework control message, not a real product defect.',findings:[{id:'fixture-followup',priority:1,description:'Explicit fixture event exercising ordinary rework continuation.'}]});}else finish({candidateH:context.candidate.H,verdict:'PASS',report:'Independent synthetic review of current candidate.',findings:[]});}else if(repairing||turn===1)tool('tongxu_read_file',{path:'clamp.mjs'});else finish({candidateH:context.candidate.H,decision:mode==='refuted-after-impact'?'refuted':'confirmed',report:mode==='refuted-after-impact'?'Synthetic synthesis refutes the fixture finding after reading impact.':'Synthetic fact verification confirms the fixture contract failure.'});return;}
emit({id:m.id,result});});}
`;
  const codex = join(root, 'codex-fixture.mjs'), claude = join(root, 'claude-fixture.mjs'); let actualCode = mode.startsWith('project') ? code.replaceAll("'clamp.mjs'", "'src/normalize.mjs'").replace("export function clamp(value,low,high){return Math.min(high,Math.max(low,value));}", "export function normalizeLabel(value){return value.trim() || \"Untitled\";}") : code; if(mode==='project-rounds')actualCode=actualCode.replace("text:'// repaired by synthetic agent fixture\\n","text:'// repaired '+context.candidate.H+'\\n"); await writeFile(codex, actualCode, { mode: 0o700 }); await writeFile(claude, actualCode, { mode: 0o700 });
  const prompt = join(root, 'role.txt'), billing = join(root, 'billing.txt'); await writeFile(prompt, 'Explicit synthetic role test.'); await writeFile(billing, 'Synthetic subscription evidence; no vendor or model is invoked.');
  const config: RepairConfig = { codexExecutable: codex, claudeExecutable: claude, nodeExecutable: process.execPath, disabledMcpServers: [], allowedInstructionSources: [], prompts: { fact: prompt, impact: prompt, reviewer: prompt }, billing: { mode: 'existing_subscription_only', evidence: billing, evidenceSha256: hash(await readFile(billing)), observedAt: new Date().toISOString(), usageCreditsEnabled: false }, scopeSource: 'fixture:explicit-controlled-repair-authorization', timeoutMs, executionKind: 'fixture' };
  const configPath = join(root, 'config.json'); await writeFile(configPath, JSON.stringify(config));
  const prepared = await prepareRepairFixture(configPath, join(root, 'managed'));
  const plan = JSON.parse(await readFile(prepared.plan, 'utf8'));
  return { root, trace, config, configPath, ...prepared, workspace: plan.workspace, grantPath: plan.grant };
}
