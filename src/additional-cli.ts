import {implementationFileBytes} from './implementation-capture.js';
import {reviewProgress} from './formal-review-wait.js';
/** Native ACP sessions for assigned project checkouts and compatibility
 * profiles for previously registered material-only sessions. */
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,writeFile,mkdir,access,readdir,lstat,realpath,symlink,unlink} from 'node:fs/promises';
import {readFileSync,readdirSync,existsSync,realpathSync} from 'node:fs';
import {join,dirname,isAbsolute} from 'node:path';
import {homedir} from 'node:os';
import {parse as parseToml,stringify as stringifyToml} from 'smol-toml';
import {parse as parseJavaScript} from 'acorn';
import {LiveProcess,newStage,save,checkCapture} from './live-process.js';
import {selectExternalExecutable,assertExternalExecutable,capturedExternalExecutable} from './external-executable.js';
import {regular} from './repair-workspace.js';
import {hash} from './snapshot.js';
import {canonical} from './comparison.js';
import {agyCommandPermission,agyPermissionTranscript,agyPermissionEnded,type AgyPermissionDecision} from './agy-permissions.js';
import type {AdditionalProgram} from './ai-programs.js';
import type {AIModel,AIModelChoice,AIProvider} from './ai-catalog.js';

const exec=promisify(execFile);
const word=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<512&&!/[\x00-\x20]/.test(v)&&!v.startsWith('-');
const present=async(p:string)=>access(p).then(()=>true,()=>false);
export function readConfigJson(b:Buffer):any{
  const text=new TextDecoder('utf8',{fatal:true}).decode(b),ast=parseJavaScript('('+text+'\n)',{ecmaVersion:'latest'}) as any;
  const value=(n:any):any=>{if(n?.type==='Literal'&&!n.regex&&n.bigint===undefined)return n.value;if(n?.type==='UnaryExpression'&&n.operator==='-'&&n.argument?.type==='Literal'&&typeof n.argument.value==='number')return -n.argument.value;if(n?.type==='ArrayExpression')return n.elements.map(value);if(n?.type==='ObjectExpression'){const out:Record<string,any>={};for(const p of n.properties){if(p.type!=='Property'||p.kind!=='init'||p.method||p.computed||p.shorthand||p.key.type!=='Literal'||typeof p.key.value!=='string'||['__proto__','constructor','prototype'].includes(p.key.value)||Object.hasOwn(out,p.key.value))throw Error('external_cli_configuration_invalid');out[p.key.value]=value(p.value);}return out;}throw Error('external_cli_configuration_invalid');};
  if(ast.body.length!==1||ast.body[0].type!=='ExpressionStatement')throw Error('external_cli_configuration_invalid');return value(ast.body[0].expression);
}
const read=async(p:string)=>{const b=await readFile(p);if(b.length>1024*1024)throw Error('external_cli_configuration_limit');return b;};
const geminiRoute=['GEMINI_API_KEY','GOOGLE_API_KEY','GOOGLE_APPLICATION_CREDENTIALS','GOOGLE_CLOUD_PROJECT',
  'GOOGLE_CLOUD_LOCATION','GOOGLE_GENAI_USE_VERTEXAI','GOOGLE_GEMINI_BASE_URL'];
const kimiRoute=['KIMI_MODEL_NAME','KIMI_CODE_BASE_URL','KIMI_CODE_OAUTH_HOST','KIMI_OAUTH_HOST','KIMI_CODE_CUSTOM_HEADERS'];
const sharedRoutes=['OPENAI_API_KEY','CODEX_API_KEY','ANTHROPIC_API_KEY','ANTHROPIC_AUTH_TOKEN','OPENCODE_API_KEY',...geminiRoute,...kimiRoute];
const nativeRoute:Record<AdditionalProgram,string[]>={
  agy:[...geminiRoute,'CLOUDSDK_CORE_PROJECT','GOOGLE_CLOUD_PROJECT_ID','GEMINI_AUTH_TOKEN'],
  gemini:geminiRoute,kimi:kimiRoute,opencode:[]
};
export function hasAdditionalRouteOverride(tool:AdditionalProgram,native:boolean,environment:NodeJS.ProcessEnv=process.env){
  return (native?nativeRoute[tool]:sharedRoutes).some(key=>Boolean(environment[key]));
}
export const googleAntigravityModel=(id:unknown):id is string=>typeof id==='string'&&/^gemini-[0-9]+(?:\.[0-9]+)?-[a-z0-9-]+$/.test(id);
export const personalAntigravityTier=(session:any)=>{
  const id=session?._meta?.antigravity?.tier?.id;
  return typeof id==='string'&&/^g1-(?:pro|ultra)(?:-[a-z0-9]+)*-tier$/.test(id)?id:null;
};
function agyConfiguration(workspace:string){
  const base=join(homedir(),'.gemini'),settings=[join(base,'antigravity-cli','settings.json'),join(workspace,'.gemini','settings.json')];
  if(hasAdditionalRouteOverride('agy',true))throw Error('agy_billing_route_unverified');
  const observed=settings.map(path=>{
    if(!existsSync(path))return null;
    const bytes=readFileSync(path);
    if(bytes.length>1024*1024)throw Error('external_cli_configuration_limit');
    const parsed=readConfigJson(bytes);
    if(parsed?.useG1Credits!==undefined&&parsed.useG1Credits!==false||parsed?.gcp!=null||
       parsed?.security?.auth?.selectedType!==undefined&&parsed.security.auth.selectedType!=='oauth-personal')
       throw Error('agy_billing_route_unverified');
    return hash(bytes);
  });
  return hash(canonical(observed));
}
export type ExtraProfile={tool:AdditionalProgram;args:string[];env:Record<string,string>;files:Record<string,string>;configurationSha256:string;auth:'subscription'|'existing_account';allowedModelPrefixes:string[]};
const kimiData='kimi-home',kimiDataConfig=kimiData+'/config.toml';
const kimiModelFields=['provider','model','max_context_size','capabilities','display_name','support_efforts','default_effort'];

async function isolateKimiData(home:string,directory:string,config:Record<string,any>,models:string[]){
  const credentials=join(home,'credentials'),st=await lstat(credentials);
  if(!st.isDirectory()||await realpath(credentials)!==credentials||st.uid!==process.getuid?.()||(st.mode&0o077))
    throw Error('kimi_managed_credentials_storage_unverified');
  if(!models.length||models.length>128||models.some(id=>!word(id)||['__proto__','prototype','constructor'].includes(id)))
    throw Error('ai_subscription_not_confirmed');
  const selected=models.includes(config.default_model)?config.default_model:models[0],provider=config.providers['managed:kimi-code'];
  const retained=Object.fromEntries(models.map(id=>{
    const model=config.models[id];
    if(!word(model.model))throw Error('external_cli_configuration_invalid');
    const defaults=Object.fromEntries(kimiModelFields.flatMap(key=>{
      const value=model[key];
      if(typeof value==='string'||Number.isSafeInteger(value)||Array.isArray(value)&&value.every(s=>typeof s==='string'))
        return [[key,value]];
      return [];
    }));
    return [id,defaults];
  }));
  const generated=stringifyToml({default_model:selected,providers:{'managed:kimi-code':{type:'kimi',
    base_url:provider.base_url,oauth:{storage:'file',key:'oauth/kimi-code'}}},models:retained});
  const isolated=join(directory,kimiData);
  await mkdir(isolated,{mode:0o700});
  await symlink(credentials,join(isolated,'credentials'),'dir');
  return generated;
}

export async function retainKimiDataConfig(directory:string,profile:ExtraProfile,originals:Record<string,Buffer>){
  if(!profile.env?.KIMI_CODE_HOME)return;
  const source=await read(join(directory,kimiDataConfig));
  if(profile.tool!=='kimi'||profile.env.KIMI_CODE_HOME!==join(directory,kimiData)||
     profile.configurationSha256!==hash(source)||profile.files[kimiDataConfig]!==profile.configurationSha256)
    throw Error('external_cli_configuration_changed');
  originals[kimiDataConfig]=source;
}
export const extraProfileArgs=(tool:AdditionalProgram,directory:string)=>tool==='gemini'?['--acp','--admin-policy',join(directory,'deny-tools.toml'),'--extensions']:tool==='opencode'?['--pure','acp']:['acp'];
export const nativeInitializeParams=()=>({protocolVersion:1,clientInfo:{name:'tongxu-native',version:'0.1.0'},clientCapabilities:{}});
export const extraInitializeParams=()=>({protocolVersion:1,clientInfo:{name:'tongxu-readonly',version:'0.1.0'},clientCapabilities:{fs:{readTextFile:true,writeTextFile:true},terminal:true}});
export function extraProfileFiles(tool:AdditionalProgram,directory:string,system:string):Record<string,string>{
  if(tool==='agy')throw Error('agy_native_project_required');
  if(tool==='kimi')return {'workspace/.kimi-code/agents/agent.md':'---\nname: agent\noverride: true\ndescription: Tongxu supplied-material reader\ntools: []\nsubagents: []\n---\n'+system+'\n'};
  if(tool==='gemini')return {'system.md':system,'deny-tools.toml':'[[rule]]\ntoolName = "*"\ndecision = "deny"\npriority = 999\n','gemini-system.json':JSON.stringify({security:{auth:{selectedType:'oauth-personal'}},admin:{mcp:{enabled:false},extensions:{enabled:false},skills:{enabled:false}},hooksConfig:{enabled:false},skills:{enabled:false},tools:{core:[],discoveryCommand:'',callCommand:''},context:{fileName:'TONGXU_NO_IMPORTED_CONTEXT.md'},telemetry:{enabled:false},general:{enableAutoUpdate:false},policyPaths:[join(directory,'deny-tools.toml')]})};
  return {'opencode.json':JSON.stringify({$schema:'https://opencode.ai/config.json',plugin:[],mcp:{},instructions:[],permission:{'*':'deny'},default_agent:'tongxu',agent:{tongxu:{description:'Tongxu supplied-material reader',mode:'primary',prompt:system,tools:{'*':false},permission:{'*':'deny'}}}})};
}


/** Only non-secret metadata is returned or recorded. Authentication stays in
 * the existing CLI's own store; a hash records the observed configuration. */
export async function prepareExtraProfile(tool:AdditionalProgram,directory:string,system:string,fixture=false,nativeWorkspace?:string):Promise<ExtraProfile>{
  const cwd=nativeWorkspace??join(directory,'workspace');
  if(nativeWorkspace){
    if(!isAbsolute(cwd)||await realpath(cwd)!==cwd||!await present(join(cwd,'.git')))
      throw Error('external_cli_project_workspace_changed');
  }else{
    await mkdir(cwd,{recursive:true,mode:0o700});
    await mkdir(join(cwd,'.git'),{recursive:true});
  }
  if(!fixture&&tool!=='agy'&&hasAdditionalRouteOverride(tool,!!nativeWorkspace))throw Error('api_billing_override_present');
  const files=nativeWorkspace?{}:extraProfileFiles(tool,directory,system),env:Record<string,string>={};let configurationSha256=hash('explicit-fixture'),auth:ExtraProfile['auth']='subscription',allowedModelPrefixes:string[]=[];
  if(tool==='kimi'){
    if(!fixture){
      const home=process.env.KIMI_CODE_HOME||join(homedir(),'.kimi-code');if(!isAbsolute(home))throw Error('external_cli_configuration_invalid');const raw=await read(join(home,'config.toml')),config=parseToml(raw.toString()) as any;
      const provider=config.providers?.['managed:kimi-code'];
      if(!provider||provider.type!=='kimi'||provider.api_key||provider.api_key_env||provider.env||provider.custom_headers||provider.oauth?.storage!=='file'||provider.oauth?.key!=='oauth/kimi-code'||!['https://api.kimi.com/coding/v1','https://api.kimi.ai/coding/v1'].includes(String(provider.base_url).replace(/\/$/,'')))throw Error('ai_subscription_not_confirmed');
      allowedModelPrefixes=Object.entries(config.models??{}).filter(([,m]:any)=>m.provider==='managed:kimi-code').map(([id])=>id);
      configurationSha256=hash(raw);
      const custom=!nativeWorkspace&&((await Promise.all(['mcp.json','hooks.json','plugins','AGENTS.md'].map(path=>present(join(home,path))))).some(Boolean)||
        config.hooks?.length||config.plugins||config.extra_agent_dirs?.length);
      if(custom){
        const isolated=await isolateKimiData(home,directory,config,allowedModelPrefixes);
        env.KIMI_CODE_HOME=join(directory,kimiData);
        files[kimiDataConfig]=isolated;
        configurationSha256=hash(isolated);
      }
    }
    if(!nativeWorkspace)Object.assign(env,{KIMI_CODE_NO_AUTO_UPDATE:'1',KIMI_DISABLE_TELEMETRY:'1',KIMI_DISABLE_CRON:'1',KIMI_CODE_BACKGROUND_KEEP_ALIVE_ON_EXIT:'0',KIMI_CODE_BACKGROUND_PRINT_BACKGROUND_MODE:'exit'});
  }else if(tool==='agy'){
    if(!nativeWorkspace)throw Error('agy_native_project_required');
    if(!fixture)configurationSha256=agyConfiguration(nativeWorkspace);
  }else if(tool==='gemini'){
    auth='existing_account';
    if(!fixture){const raw=await read(join(homedir(),'.gemini/settings.json'));const config=readConfigJson(raw);if(config.security?.auth?.selectedType!=='oauth-personal'||!await present(join(homedir(),'.gemini/oauth_creds.json')))throw Error('ai_subscription_not_confirmed');configurationSha256=hash(raw);}
    if(!nativeWorkspace)Object.assign(env,{GEMINI_CLI_SYSTEM_SETTINGS_PATH:join(directory,'gemini-system.json'),GEMINI_SYSTEM_MD:join(directory,'system.md'),GEMINI_TELEMETRY_ENABLED:'false'});
  }else{
    // OpenCode's provider bindings vary; only pre-existing OAuth connections
    // may be used. Auth inspection below never prints or copies credentials.
    if(nativeWorkspace)auth='existing_account';
    if(!nativeWorkspace)Object.assign(env,{OPENCODE_CONFIG_CONTENT:files['opencode.json']!,OPENCODE_PURE:'1',OPENCODE_DISABLE_PROJECT_CONFIG:'1',OPENCODE_DISABLE_DEFAULT_PLUGINS:'1',OPENCODE_DISABLE_EXTERNAL_SKILLS:'1',OPENCODE_DISABLE_CLAUDE_CODE:'1',OPENCODE_DISABLE_AUTOUPDATE:'1',OPENCODE_DISABLE_LSP_DOWNLOAD:'1',OPENCODE_DISABLE_AUTOCOMPACT:'1'});
  }
  for(const [path,text]of Object.entries(files)){await mkdir(dirname(join(directory,path)),{recursive:true,mode:0o700});await import('node:fs/promises').then(fs=>fs.writeFile(join(directory,path),text,{flag:'wx',mode:0o600}));}
  const args=nativeWorkspace?(tool==='gemini'?['--acp']:['acp']):extraProfileArgs(tool,directory);
  return {tool,args,env,files:Object.fromEntries(Object.entries(files).map(([p,s])=>[p,hash(s)])),configurationSha256,auth,allowedModelPrefixes};
}
export function acpOptions(options:any[],category:string){const value=options?.find(o=>o.category===category);if(!value||value.type!=='select'||!word(value.id)||!word(value.currentValue))return null;const flatten=(rows:any[]):any[]=>rows.flatMap(o=>Array.isArray(o.options)?flatten(o.options):[o]);const entries=flatten(value.options??[]);if(entries.length>512||entries.some(o=>!word(o.value)||typeof o.name!=='string')||new Set(entries.map(o=>o.value)).size!==entries.length)throw Error('acp_configuration_invalid');return {...value,options:entries};}
export function acpModels(response:any):AIModel[]{
  const o=acpOptions(response.configOptions,'model');const rows=o?o.options.map((x:any)=>({id:x.value,name:x.name})):response.models?.availableModels?.map((x:any)=>({id:x.modelId,name:x.name}));
  if(!Array.isArray(rows)||!rows.length||rows.length>128||rows.some(x=>!word(x.id)||typeof x.name!=='string')||new Set(rows.map(x=>x.id)).size!==rows.length)throw Error('acp_model_catalog_unavailable');
  return rows.map(x=>({id:x.id,resolvedId:null,name:x.name,description:'Program-reported ACP model',efforts:[],defaultEffort:null,isDefault:x.id===(o?.currentValue??response.models.currentModelId)}));
}
export class ExtraCliSession{
  rpc!:LiveProcess;identity:any;profile!:ExtraProfile;session:any;initial:any;options:any[]=[];catalog:AIModel[]=[];readonly submitted:Array<{requestId:number;input:string;model:string;effort:string|null;final:string}>=[];
  private constructor(readonly tool:AdditionalProgram,readonly executable:string,readonly directory:string,readonly fixture:boolean,readonly nativeWorkspace?:string){}
  private choice:AIModelChoice|undefined;
  private nativeDefault:AIModelChoice|undefined;
  private legacySelectedModel:string|null=null;
  private configurationEventIndex=-1;
  private system='';
  private agyPermissions=new Map<string,NonNullable<ReturnType<typeof agyCommandPermission>>&{offeredAt:number}>();
  private agyPermissionIds=new Set<string>();
  private agyPromptActive=false;
  private implementationWorkspace?:string;
  private promptEvents(events:any[]){
    return !this.implementationWorkspace?events:events.filter(event=>
      event.method!=='session/request_permission'||!this.agyPermissionIds.has(JSON.stringify(event.id)));
  }
  private closing:Promise<void>|undefined;
  private removeEndedAgyPermissions(){
    if(!this.agyPermissions.size)return;
    for(const [key,request] of this.agyPermissions){
      const terminal=this.implementationWorkspace&&this.rpc.events.some((frame,i)=>i>request.offeredAt&&
        frame.method==='session/update'&&frame.params?.sessionId===this.session.sessionId&&
        frame.params.update?.toolCallId===request.toolCallId&&frame.params.update.sessionUpdate==='tool_call_update'&&
        ['completed','failed','cancelled'].includes(frame.params.update.status));
      if(terminal||agyPermissionEnded(this.rpc.events,this.session.sessionId,request,request.offeredAt))this.agyPermissions.delete(key);
    }
    if(!this.agyPermissions.size)this.rpc.resumeAcpPromptTimeout();
  }
  currentCommandApproval(){
    this.removeEndedAgyPermissions();
    const pending=this.agyPermissions.values().next().value;
    if(!pending||!this.agyPromptActive||this.rpc.exit||this.rpc.failure||!this.nativeWorkspace)return null;
    return {sha256:pending.sha256,command:pending.command,cwd:this.nativeWorkspace,allowOnce:true};
  }
  respondToAgyCommand(sha256:string,decision:AgyPermissionDecision){
    const current=this.currentCommandApproval(),pending=this.agyPermissions.get(sha256);
    if(!current||!pending||current.sha256!==sha256||!['accept','decline'].includes(decision)||
       current.cwd!==realpathSync(current.cwd))throw Error('native_command_approval_changed');
    this.verifyProfileSync();
    this.assertCanForward();
    const optionId=decision==='accept'?pending.allow:pending.deny;
    this.agyPermissions.delete(sha256);
    this.rpc.send({id:pending.id,result:{outcome:{outcome:'selected',optionId}}});
    if(!this.agyPermissions.size)this.rpc.resumeAcpPromptTimeout();
  }

  static async open(tool:AdditionalProgram,executable:string,directory:string,system:string,fixture=false,prepared=false,beforeNativeLaunch?:()=>void,nativeWorkspace?:string,commandApproval:boolean|'implementation'=false,resumeSession?:string){
    if(resumeSession!==undefined&&(tool!=='agy'||!nativeWorkspace||!word(resumeSession)))throw Error('external_cli_resume_binding_changed');
    if(!prepared)await newStage(directory);const self=new ExtraCliSession(tool,executable,directory,fixture,nativeWorkspace);
    const cwd=nativeWorkspace??join(directory,'workspace');
    if(nativeWorkspace&&tool!=='agy'&&commandApproval==='implementation')self.implementationWorkspace=nativeWorkspace;
    try{
      self.system=system;self.profile=await prepareExtraProfile(tool,directory,system,fixture,nativeWorkspace);save(join(directory,'profile.json'),self.profile);
      const selected=selectExternalExecutable(executable),version=await exec(selected.realpath,['--version'],{timeout:10000,maxBuffer:16384,cwd,env:{...process.env,...self.profile.env}}),help=await exec(selected.realpath,tool==='agy'?['acp','--help']:['--help'],{timeout:10000,maxBuffer:65536,cwd,env:{...process.env,...self.profile.env}});
      const helpText=tool==='agy'?help.stdout+help.stderr:help.stdout;
      if(!version.stdout.trim()||tool==='kimi'&&!fixture&&!/^\s+provider\s+/m.test(help.stdout)||!/acp/i.test(helpText)||!nativeWorkspace&&(tool==='gemini'&&!help.stdout.includes('--admin-policy')||tool==='opencode'&&!help.stdout.includes('--pure')))throw Error('external_cli_acp_capability_missing');
      self.identity={path:executable,realpath:selected.realpath,sha256:selected.sha256,version:version.stdout.trim(),selection:'configured-current-v1',externalSelection:selected,capabilities:{kind:nativeWorkspace?'acp-native-project-v1':'acp-readonly-v1',source:fixture?'explicit_fixture':'actual_cli_help',helpSha256:hash(helpText)}};save(join(directory,'executable.json'),self.identity);
      if(tool==='opencode'&&!fixture){
        self.profile.allowedModelPrefixes=await self.openCodeOAuthProviders();
        if(!self.profile.allowedModelPrefixes.length)throw Error('opencode_billing_route_unknown');save(join(directory,'profile.json'),self.profile);
      }
      assertExternalExecutable(selected);
      beforeNativeLaunch?.();
      self.rpc=new LiveProcess(directory,executable,self.profile.args,cwd,{...process.env,...self.profile.env},undefined,selected,'acp',
        undefined,undefined,nativeWorkspace?'native-project':undefined,(self.implementationWorkspace||tool==='agy'&&nativeWorkspace&&commandApproval===true)?frame=>{
          const request=agyCommandPermission(frame,self.session?.sessionId,self.implementationWorkspace);
          if(!request||!self.agyPromptActive)return false;
          const id=JSON.stringify(request.id);
          if(self.agyPermissionIds.has(id))return false;
          self.agyPermissionIds.add(id);
          self.agyPermissions.set(request.sha256,{...request,offeredAt:self.rpc.events.length-1});
          self.rpc.pauseAcpPromptTimeout();
          return true;
        }:undefined);
      self.initial=await self.rpc.request('initialize',nativeWorkspace&&tool!=='agy'?nativeInitializeParams():extraInitializeParams());
      if(self.initial?.protocolVersion!==1||typeof self.initial.agentInfo?.name!=='string'||
         tool==='agy'&&self.initial.agentInfo.name!=='Antigravity ACP Server')throw Error('external_cli_acp_capability_missing');
      save(join(directory,'initialize.json'),self.initial);
      if(resumeSession!==undefined&&!self.initial.agentCapabilities?.sessionCapabilities?.resume)
        throw Error('external_cli_resume_unavailable');
      self.session=resumeSession===undefined?await self.rpc.request('session/new',{cwd,mcpServers:[]}):
        await self.rpc.request('session/resume',{sessionId:resumeSession,cwd,mcpServers:[]});
      if(resumeSession!==undefined&&self.session?.sessionId!==resumeSession)throw Error('external_cli_resume_binding_changed');
      if(!word(self.session?.sessionId))throw Error('acp_session_identity_missing');self.options=self.session.configOptions??[];save(join(directory,'session.json'),self.session);self.catalog=acpModels(self.session);
      if(tool==='agy'){
        if(!personalAntigravityTier(self.session))throw Error('agy_billing_route_unverified');
        self.catalog=self.catalog.filter(model=>googleAntigravityModel(model.id));
      }else if(!fixture)self.catalog=self.catalog.filter(m=>tool==='gemini'||(tool==='kimi'?self.profile.allowedModelPrefixes.includes(m.id):self.profile.allowedModelPrefixes.some(p=>m.id.startsWith(p))));
      if(!self.catalog.length)throw Error('ai_subscription_not_confirmed');
      await self.verifyProfile(true);
      if(nativeWorkspace){
        const model=acpOptions(self.options,'model')?.currentValue??self.session.models?.currentModelId;
        if(tool!=='agy'&&!self.catalog.some(value=>value.id===model))throw Error('external_cli_native_billing_route_unknown');
        if(self.catalog.some(value=>value.id===model)){
          self.nativeDefault={model,effort:null};
          self.legacySelectedModel=model;
        }
        save(join(directory,'native-project.json'),{workspace:cwd,tool,model,accountRoute:self.profile.auth,source:'native_configuration'});
      }
      if(tool==='opencode'&&!nativeWorkspace){
        const modes=self.session.modes?.availableModes??[];if(!modes.some((m:any)=>m.id==='tongxu'))throw Error('external_cli_readonly_profile_missing');await self.rpc.request('session/set_mode',{sessionId:self.session.sessionId,modeId:'tongxu'});
      }
      return self;
    }catch(e){const authRequired=self.rpc?.events.some(m=>m.error?.code===-32000);await self.close();if(authRequired)throw Error('ai_subscription_not_confirmed');throw e;}
  }
  async select(choice:AIModelChoice){
    if(!this.catalog.some(m=>m.id===choice.model))throw Error('ai_model_no_longer_available');
    const option=acpOptions(this.options,'model');const result=await this.rpc.request(option?'session/set_config_option':'session/set_model',option?{sessionId:this.session.sessionId,configId:option.id,value:choice.model}:{sessionId:this.session.sessionId,modelId:choice.model});
    if(option){this.options=result.configOptions??[];if(acpOptions(this.options,'model')?.currentValue!==choice.model)throw Error('ai_selected_model_not_applied');}
    this.configurationEventIndex=this.rpc.events.findIndex(m=>!m.method&&m.result===result);
    this.legacySelectedModel=option?null:choice.model;
    if(choice.effort!==null){const effort=acpOptions(this.options,'thought_level');if(!effort?.options.some((e:any)=>e.value===choice.effort))throw Error('ai_effort_not_supported');const changed=await this.rpc.request('session/set_config_option',{sessionId:this.session.sessionId,configId:effort.id,value:choice.effort});this.options=changed.configOptions??[];this.configurationEventIndex=this.rpc.events.findIndex(m=>!m.method&&m.result===changed);if(acpOptions(this.options,'thought_level')?.currentValue!==choice.effort)throw Error('ai_selected_model_not_applied');}
    this.checkChoice(choice);
    save(join(this.directory,'selection.json'),{requested:choice,reportedModel:acpOptions(this.options,'model')?.currentValue??null,reportedEffort:acpOptions(this.options,'thought_level')?.currentValue??null,modelSelectionAcknowledged:true});
    this.choice=structuredClone(choice);
  }
  async models(){
    const rows:AIModel[]=[];for(const model of this.catalog){await this.select({model:model.id,effort:null});const effort=acpOptions(this.options,'thought_level');rows.push({...model,efforts:effort?.options.map((e:any)=>e.value)??[],defaultEffort:effort?.currentValue??null});}return rows;
  }
  private async openCodeOAuthProviders(){
    const executable=this.identity.externalSelection;
    assertExternalExecutable(executable);
    const cwd=this.nativeWorkspace??join(this.directory,'workspace');
    const result=await exec(executable.realpath,[...(this.nativeWorkspace?[]:['--pure']),'auth','list','--format','json'],{
      timeout:20000,maxBuffer:256*1024,cwd,env:{...process.env,...this.profile.env}
    });
    const rows=JSON.parse(result.stdout);
    if(!Array.isArray(rows)||rows.some(row=>!word(row?.id)||!Array.isArray(row.connections))||
       new Set(rows.map(row=>row.id)).size!==rows.length)throw Error('opencode_billing_route_unknown');
    return rows.filter(row=>row.connections.length&&row.connections.every((connection:any)=>
      connection?.type==='credential'&&connection.method==='oauth'&&!connection.status)).map(row=>row.id+'/') as string[];
  }
  private checkChoice(choice:AIModelChoice){
    let options=this.options;
    for(const event of this.rpc.events.slice(this.configurationEventIndex+1))if(event.method==='session/update'&&event.params?.update?.sessionUpdate==='config_option_update')options=event.params.update.configOptions;
    if((acpOptions(options,'model')?.currentValue??this.legacySelectedModel)!==choice.model||choice.effort!==null&&acpOptions(options,'thought_level')?.currentValue!==choice.effort)throw Error('ai_selected_model_not_applied');
  }
  assertCanForward(){
    if(this.rpc.failure)throw Error(this.rpc.failure);
    checkAcpSessionEvents(this.promptEvents(this.rpc.events),this.session.sessionId,!!this.nativeWorkspace,this.tool==='agy');
    const choice=this.choice??this.nativeDefault;
    if(choice)this.checkChoice(choice);
  }
  async prompt(input:string,timeoutMs:number,beforeSendSync?:(growth:Record<string,number>)=>void,beforeDispatch?:()=>Promise<void>,dispatchGate?:<T>(effect:()=>T)=>T,checkRunning?:()=>void,reviewIdleTimeoutMs?:number){
    for(const [p,sha]of Object.entries(this.profile.files))if(hash(await read(join(this.directory,p)))!==sha)throw Error('external_cli_profile_changed');
    await this.verifyProfile();await beforeDispatch?.();
    if(this.tool==='opencode'&&this.nativeWorkspace&&!this.fixture){
      const model=(this.choice??this.nativeDefault)?.model;
      const providers=await this.openCodeOAuthProviders();
      if(!model||!providers.some(prefix=>model.startsWith(prefix)))throw Error('opencode_billing_route_changed');
    }
    // The host refresh can yield. Recheck the actual local profile and session
    // synchronously before the original dispatch registration and input write.
    for(const [p,sha]of Object.entries(this.profile.files)){const b=readFileSync(join(this.directory,p));if(b.length>1024*1024||hash(b)!==sha)throw Error('external_cli_profile_changed');}
    this.verifyProfileSync();this.assertCanForward();if(this.rpc.exit)throw Error('executor_closed_before_input');const index=this.rpc.events.length;
    if(this.tool==='agy'&&!this.choice)throw Error('agy_google_model_choice_required');
    const send=(gate?:<T>(effect:()=>T)=>T)=>this.rpc.request('session/prompt',{sessionId:this.session.sessionId,prompt:[{type:'text',text:input}]},timeoutMs,growth=>{this.assertCanForward();if(this.rpc.exit)throw Error('executor_closed_before_input');beforeSendSync?.(growth);},gate);
    let result;
    this.agyPromptActive=this.tool==='agy'||!!this.implementationWorkspace;
    try{
      if(checkRunning||reviewIdleTimeoutMs){
        const checkProgress=reviewIdleTimeoutMs?reviewProgress(this.rpc.events,{sessionId:this.session.sessionId},reviewIdleTimeoutMs):undefined;
        let timer:NodeJS.Timeout|undefined,started=false;
        const stopped=new Promise<never>((_resolve,reject)=>{timer=setInterval(()=>{
          if(!started)return;
          try{this.removeEndedAgyPermissions();checkRunning?.();checkProgress?.(this.agyPermissions.size>0);}catch(error){reject(error);}
        },250);});
        const gate=<T>(effect:()=>T)=>{const start=()=>{const value=effect();started=true;return value;};return dispatchGate?dispatchGate(start):start();};
        try{result=await Promise.race([stopped,send(gate)]);}finally{clearInterval(timer);}
      }else result=await send(dispatchGate);
    }finally{this.agyPromptActive=false;}
    this.removeEndedAgyPermissions();
    if(this.agyPermissions.size)throw Error('agy_native_permission_binding_changed');
    this.assertCanForward();
    const terminal=this.rpc.events.findIndex((m,i)=>i>=index&&!m.method&&m.result===result);
    const requestId=this.rpc.events[terminal]?.id;
    if(!Number.isInteger(requestId))throw Error('external_cli_response_ambiguous');
    if(this.nativeWorkspace&&this.tool==='kimi'&&!this.fixture){
      const observed=JSON.parse((await regular(join(this.directory,'profile-observed.json'))).toString());
      const raw=await regular(observed.source,16*1024*1024),failure=kimiOriginalProviderFailure(raw,input);
      if(failure){
        await writeFile(join(this.directory,'provider-wire-'+requestId+'.ndjson'),raw,{flag:'wx',mode:0o600});
        save(join(this.directory,'provider-failure-'+requestId+'.json'),{
          ...failure,sessionId:this.session.sessionId,requestId,inputSha256:hash(input),wireSha256:hash(raw),inputSubmitted:true,automaticResend:false
        });
        throw Error(failure.reason);
      }
    }
    const final=parseAcpPrompt(this.promptEvents(this.rpc.events.slice(index,terminal+1)),this.session.sessionId,result,this.choice??this.nativeDefault,!!this.nativeWorkspace,this.tool==='agy');
    await this.verifyProfile();this.assertCanForward();
    return {final,requestId};
  }
  private async verifyProfile(bootstrap=false){
    const deadline=Date.now()+2000;
    while(!this.verifyProfileSync(bootstrap)){
      if(Date.now()>=deadline)throw Error('external_cli_readonly_profile_missing');
      await new Promise(resolve=>setTimeout(resolve,50));
    }
  }
  /** Only an absent bootstrap record may wait. Wrong or multiple profiles,
   * configuration changes and any tool/agent admission still fail immediately. */
  private verifyProfileSync(allowPending=false){
    if(this.tool==='agy'&&!this.fixture&&agyConfiguration(this.nativeWorkspace!)!==this.profile.configurationSha256)
      throw Error('external_cli_configuration_changed');
    if(this.fixture||this.tool!=='kimi')return true;
    const home=this.profile.env.KIMI_CODE_HOME||process.env.KIMI_CODE_HOME||join(homedir(),'.kimi-code');
    const configuration=readFileSync(join(home,'config.toml'));if(configuration.length>1024*1024)throw Error('external_cli_configuration_limit');
    if(hash(configuration)!==this.profile.configurationSha256)throw Error('external_cli_configuration_changed');
    const id=this.session.sessionId;if(!/^session_[a-zA-Z0-9-]+$/.test(id))throw Error('external_cli_readonly_profile_missing');
    const paths:string[]=[];if(existsSync(join(home,'sessions')))for(const entry of readdirSync(join(home,'sessions'),{withFileTypes:true})){if(entry.isDirectory()){const p=join(home,'sessions',entry.name,id,'agents/main/wire.jsonl');if(existsSync(p))paths.push(p);}}
    if(!paths.length&&allowPending)return false;
    if(paths.length!==1)throw Error('external_cli_readonly_profile_missing');const raw=readFileSync(paths[0]!);if(raw.length>16*1024*1024)throw Error('external_cli_profile_limit');
    const rows=raw.toString().split('\n').filter(Boolean).map(line=>JSON.parse(line)),profiles=rows.filter(r=>r.type==='profile.bind'),profile=profiles.at(-1);
    if(!profile&&allowPending)return false;
    if(!profile||!this.nativeWorkspace&&profiles.some(p=>p.agentId!=='main'||p.systemPrompt?.trim()!==this.system.trim()||
       !Array.isArray(p.activeToolNames)||p.activeToolNames.length||!Array.isArray(p.subagents)||p.subagents.length||
       !Array.isArray(p.agentsMdPaths)||p.agentsMdPaths.length))throw Error('external_cli_readonly_profile_missing');
    if(this.nativeWorkspace&&(profile.agentId!=='main'||typeof profile.systemPrompt!=='string'||
      !Array.isArray(profile.activeToolNames)||!Array.isArray(profile.agentsMdPaths)||
      !this.catalog.some(model=>model.id===profile.modelAlias)))throw Error('external_cli_native_profile_missing');
    save(join(this.directory,'profile-observed.json'),{source:paths[0],profileName:profile.profileName,systemPromptSha256:hash(profile.systemPrompt.trim()),activeToolNames:profile.activeToolNames,subagents:profile.subagents,agentsMdPaths:profile.agentsMdPaths,modelAlias:profile.modelAlias,thinkingEffort:profile.thinkingEffort});
    if(this.choice&&(profile.modelAlias!==this.choice.model||this.choice.effort!==null&&profile.thinkingEffort!==this.choice.effort))throw Error('ai_selected_model_not_applied');
    return true;
  }
  close(){return this.closing??=this.closeOnce();}
  private async closeOnce(){
    if(this.rpc){
      try{if(this.session?.sessionId&&this.initial?.agentCapabilities?.sessionCapabilities?.close)await this.rpc.request('session/close',{sessionId:this.session.sessionId},3000);}catch{}
      await this.rpc.close();
    }
    if(this.profile?.env.KIMI_CODE_HOME===join(this.directory,kimiData))
      try{await unlink(join(this.directory,kimiData,'credentials'));}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
  }
}
export function kimiOriginalProviderFailure(raw:Buffer,input:string){
  const events=raw.toString().split('\n').filter(Boolean).map(line=>JSON.parse(line));
  const starts=events.filter(row=>row.type==='turn.prompt'&&row.agentId==='main'&&
    row.origin?.kind==='user'&&canonical(row.input)===canonical([{type:'text',text:input}]));
  const start=starts[0];
  if(starts.length!==1||typeof start.promptId!=='string'||!Number.isSafeInteger(start.turnId))return null;
  const ended=events.filter(row=>row.type==='turn.ended'&&row.agentId==='main'&&row.turnId===start.turnId);
  const completions=events.filter(row=>row.type==='prompt.completed'&&row.agentId==='main'&&row.promptId===start.promptId);
  if(ended.length!==1||completions.length!==1||ended[0].reason!=='failed'||completions[0].reason!=='failed'||
     ended[0].time<start.time||completions[0].time<ended[0].time||
     ended[0].error?.code!=='provider.api_error'||typeof ended[0].error.message!=='string')return null;
  const error=ended[0].error;
  const reason=error.name==='APIProviderQuotaExhaustedError'&&error.details?.statusCode===429&&error.retryable===false
    ?'native_provider_subscription_quota_exhausted':'native_provider_failed';
  return {reason,turnId:start.turnId,promptId:start.promptId,original:ended[0],promptCompletion:completions[0]};
}
/** Session-wide safety/state events are checked independently from per-input
 * text windows. Moving a text boundary must never hide a tool or foreign run. */
export function checkAcpSessionEvents(events:any[],sessionId:string,nativeProject=false,agy=false){
  for(const event of events){if(!event.method||agy&&agyCommandPermission(event,sessionId))continue;if(event.method!=='session/update')throw Error('external_cli_unexpected_event');if(event.params?.sessionId!==sessionId)throw Error('external_cli_wrong_session');if(!nativeProject&&['tool_call','tool_call_update','plan'].includes(event.params?.update?.sessionUpdate))throw Error('external_cli_tool_boundary_failed');}
}
export function parseAcpPrompt(events:any[],sessionId:string,result:any,choice?:AIModelChoice,nativeProject=false,agy=false,allowEmpty=false){
  if(nativeProject&&result?.stopReason==='refusal')throw Error('native_model_refused');
  if(result?.stopReason!=='end_turn')throw Error('external_cli_incomplete_result');
  return acpPromptText(events,sessionId,choice,nativeProject,agy,allowEmpty);
}
export function readAgyRefusalText(events:any[],sessionId:string,result:any,choice:AIModelChoice){
  if(result?.stopReason!=='refusal')throw Error('external_cli_incomplete_result');
  return acpPromptText(events,sessionId,choice,true,true,true);
}
function acpPromptText(events:any[],sessionId:string,choice:AIModelChoice|undefined,nativeProject:boolean,agy:boolean,allowEmpty:boolean){
  let text='';
  checkAcpSessionEvents(events,sessionId,nativeProject,agy);
  for(const event of events){if(!event.method)continue;const u=event.params?.update;if(u?.sessionUpdate==='config_option_update'&&choice){const model=acpOptions(u.configOptions,'model'),effort=acpOptions(u.configOptions,'thought_level');if(model&&model.currentValue!==choice.model||effort&&choice.effort!==null&&effort.currentValue!==choice.effort)throw Error('ai_selected_model_not_applied');}if(u?.sessionUpdate==='agent_message_chunk'){if(u.content?.type!=='text'||typeof u.content.text!=='string')throw Error('external_cli_nontext_result');text+=u.content.text;}}
  if(!allowEmpty&&!text.trim()||Buffer.byteLength(text)>1024*1024)throw Error('external_cli_final_missing');return text;
}
export async function readNativeAcpTurn(directory:string,workspace:string,tool:AdditionalProgram,executable:string,choice:AIModelChoice,
    outcome:'reply'|'refusal'='reply'){
  await checkCapture(directory);
  const names=['stdin.ndjson','stdout.ndjson','launch.json','executable.json','profile.json','process.json','exit.json',
    'session.json','selection.json','prompt-boundaries.ndjson'];
  const read=(path:string)=>regular(join(directory,path),implementationFileBytes(path,16*1024*1024));
  const originals=Object.fromEntries(await Promise.all(names.map(async name=>[name,await read(name)] as const)));
  if(tool==='kimi'&&JSON.parse(originals['executable.json']!.toString()).capabilities?.source!=='explicit_fixture')
    originals['profile-observed.json']=await read('profile-observed.json');
  return verifyNativeAcpTurn(name=>originals[name]!,workspace,tool,executable,choice,outcome);
}

/** Verify one captured turn without consulting the current installation. */
export function verifyNativeAcpTurn(read:(name:string)=>Buffer,workspace:string,tool:AdditionalProgram,executable:string,choice:AIModelChoice,
    outcome:'reply'|'refusal'='reply'){
  const json=(path:string)=>JSON.parse(read(path).toString());
  const frames=(bytes:Buffer)=>{
    const text=new TextDecoder('utf8',{fatal:true}).decode(bytes);
    if(!text.endsWith('\n'))throw Error('external_cli_incomplete_frame');
    return text.trim().split('\n').map(line=>JSON.parse(line));
  };
  const wire=read('stdin.ndjson'),raw=read('stdout.ndjson'),launch=json('launch.json'),identity=json('executable.json'),
    profile=json('profile.json'),process=json('process.json'),exit=json('exit.json'),session=json('session.json'),selection=json('selection.json');
  const args=tool==='gemini'?['--acp']:['acp'];
  if(launch.command!==executable||launch.cwd!==workspace||canonical(launch.args)!==canonical(args)||
    !capturedExternalExecutable(identity.externalSelection,executable)||canonical(identity.externalSelection)!==canonical(launch.executableSelection)||
    identity.capabilities?.kind!=='acp-native-project-v1'||profile.tool!==tool||canonical(profile.files)!=='{}'||
    canonical(profile.args)!==canonical(args)||!['subscription','existing_account'].includes(profile.auth)||
    canonical(selection.requested)!==canonical(choice)||process.status!=='spawn_attempted'||!Number.isSafeInteger(process.pid)||process.pid<2||
    exit.code!==0||exit.signal!==null||!Number.isFinite(Date.parse(exit.at))||Date.parse(exit.at)<Date.parse(launch.startedAt))
    throw Error('external_cli_native_capture_changed');
  if(tool==='kimi'&&(identity.capabilities.source!=='explicit_fixture'&&!profile.allowedModelPrefixes.includes(choice.model)||profile.auth!=='subscription')||
     tool==='opencode'&&identity.capabilities.source!=='explicit_fixture'&&!profile.allowedModelPrefixes.some((prefix:string)=>choice.model.startsWith(prefix)))
    throw Error('external_cli_native_billing_route_unknown');
  const allSent=frames(wire),sent=allSent.filter(r=>r.method),received=frames(raw),boundaries=frames(read('prompt-boundaries.ndjson'));
  const approvals=agyPermissionTranscript(allSent,received,session.sessionId,workspace);
  if(approvals.unanswered.length||allSent.some((r,i)=>!r.method&&
     (i<allSent.findIndex(m=>m.method==='session/prompt')||allSent.slice(0,i).some(m=>m.method==='session/close'))))
    throw Error('external_cli_unregistered_request');
  const allowed=['initialize','session/new','session/set_config_option','session/set_model','session/prompt','session/close'];
  if(sent.some((r,i)=>r.jsonrpc!=='2.0'||r.id!==i+1||!allowed.includes(r.method))||
     sent[0]?.method!=='initialize'||sent[1]?.method!=='session/new'||
     sent.slice(2).some(r=>r.params?.sessionId!==session.sessionId)||
     received.some(r=>r.jsonrpc!=='2.0'||r.method==='session/request_permission'&&!Object.hasOwn(r,'id')||!r.method&&!sent.some(s=>s.id===r.id)))
    throw Error('external_cli_unregistered_request');
  const response=(request:any)=>{
    const matches=received.filter(r=>!r.method&&r.id===request.id);
    if(matches.length!==1||matches[0].error||!Object.hasOwn(matches[0],'result'))
      throw Error('external_cli_response_missing');
    return matches[0];
  };
  for(const request of sent)response(request);
  checkAcpSessionEvents(received.filter(r=>r.method!=='session/request_permission'),session.sessionId,true);
  if(!word(session.sessionId)||![nativeInitializeParams(),extraInitializeParams()].some(p=>canonical(sent[0].params)===canonical(p))||
     canonical(sent[1].params)!==canonical({cwd:workspace,mcpServers:[]})||
     canonical(response(sent[1]).result)!==canonical(session))
    throw Error('external_cli_initialize_changed');
  const prompts=sent.filter(r=>r.method==='session/prompt'),boundary=boundaries[0],prompt=prompts[0];
  if(prompts.length!==1||boundaries.length!==1||prompt.params.prompt?.length!==1||prompt.params.prompt[0].type!=='text'||
     sent.slice(sent.indexOf(prompt)+1).some(r=>r.method!=='session/close')||
     !Number.isSafeInteger(boundary.stdoutBytes)||!Number.isSafeInteger(boundary.stdinBytes)||
     boundary.stdoutBytes<=0||boundary.stdoutBytes>raw.length||boundary.stdinBytes<=0||boundary.stdinBytes>wire.length||
     boundary.requestId!==prompt.id||boundary.requestSha256!==hash(JSON.stringify(prompt)+'\n'))
    throw Error('external_cli_input_boundary_changed');
  const input=prompt.params.prompt[0].text,outputPrefix=raw.subarray(0,boundary.stdoutBytes),inputPrefix=wire.subarray(0,boundary.stdinBytes);
  const start=frames(outputPrefix).length,end=received.indexOf(response(prompt));
  if(typeof input!=='string'||hash(outputPrefix)!==boundary.stdoutSha256||hash(inputPrefix)!==boundary.stdinSha256||
     start!==boundary.stdoutEvents||start<=received.indexOf(response(sent[1]))||start>end||
     wire.subarray(boundary.stdinBytes).toString().split('\n')[0]!==JSON.stringify(prompt)||
     [...received.slice(0,start),...received.slice(end+1)].some(r=>r.params?.update?.sessionUpdate==='agent_message_chunk'||r.method==='session/request_permission'))
    throw Error('external_cli_input_boundary_changed');
  const setup=sent.slice(2,sent.indexOf(prompt));
  const modelSet=setup.some(r=>r.method==='session/set_model'&&r.params.modelId===choice.model||
    r.method==='session/set_config_option'&&r.params.value===choice.model&&acpOptions(response(r).result.configOptions,'model')?.currentValue===choice.model);
  const effortSet=choice.effort===null||setup.some(r=>r.method==='session/set_config_option'&&r.params.value===choice.effort&&
    acpOptions(response(r).result.configOptions,'thought_level')?.currentValue===choice.effort);
  if(!modelSet||!effortSet)throw Error('ai_selected_model_not_applied');
  if(tool==='kimi'&&identity.capabilities.source!=='explicit_fixture'){
    const observed=json('profile-observed.json');
    if(observed.modelAlias!==choice.model||choice.effort!==null&&observed.thinkingEffort!==choice.effort)
      throw Error('ai_selected_model_not_applied');
  }
  const events=received.slice(start,end+1).filter(r=>r.method!=='session/request_permission'),terminal=response(prompt).result;
  if(outcome==='refusal'&&terminal?.stopReason!=='refusal')throw Error('external_cli_refusal_not_recorded');
  const final=outcome==='refusal'?acpPromptText(events,session.sessionId,choice,true,false,true):
    parseAcpPrompt(events,session.sessionId,terminal,choice,true);
  return {input,final,sessionId:session.sessionId,turnId:String(prompt.id),observedAt:exit.at as string,
    provider:tool==='kimi'?'Moonshot':tool==='gemini'||tool==='agy'?'Google':choice.model.split('/')[0]!,
    billingRoute:profile.auth,model:choice.model,effort:choice.effort};
}
export async function probeAdditionalProgram(tool:AdditionalProgram,path:string,directory:string):Promise<AIProvider>{
  const result:AIProvider={id:hash(JSON.stringify([tool,path])).slice(0,24),tool,path,version:null,available:false,reason:null,authentication:'unknown',models:[],observedAt:new Date().toISOString(),capabilities:{readonlyMessages:false,scopedTools:false,ownedControl:false,controlledReports:false,impactReports:false},evidence:directory};let session:ExtraCliSession|undefined;
  try{if(tool!=='agy'){session=await ExtraCliSession.open(tool,path,directory,'Metadata inspection only. No model input is authorized.');result.version=session.identity.version;result.defaults={model:acpOptions(session.session.configOptions,'model')?.currentValue??session.session.models?.currentModelId??null,effort:acpOptions(session.session.configOptions,'thought_level')?.currentValue??null,source:'acp_session'};result.models=await session.models();result.authentication=session.profile.auth;result.available=true;result.capabilities.readonlyMessages=true;result.capabilities.impactReports=tool==='kimi';result.capabilities.receptionReports=tool==='kimi';}}
  catch(e){result.reason=e instanceof Error&&/^[a-z0-9_]+$/.test(e.message)?e.message:'external_cli_probe_unavailable';}
  finally{await session?.close();}
  session=undefined;
  try{
    const workspace=join(directory,'native-probe-worktree');
    if(tool==='agy')await newStage(directory);
    await mkdir(workspace,{mode:0o700});
    await exec('/usr/bin/git',['init','--quiet',workspace],{timeout:5000,maxBuffer:65536});
    session=await ExtraCliSession.open(tool,path,join(directory,'native-probe'),'',false,false,undefined,workspace);
    result.version=session.identity.version;
    const model=acpOptions(session.session.configOptions,'model')?.currentValue??session.session.models?.currentModelId??null;
    const effort=acpOptions(session.session.configOptions,'thought_level')?.currentValue??null;
    result.models=await session.models();
    result.defaults={model,effort,source:'acp_session'};
    result.authentication=session.profile.auth;
    result.capabilities.nativeProject=true;
    if(tool==='kimi')result.capabilities.receptionReports=true;
    result.available=true;result.reason=null;
  }catch(e){
    const reason=e instanceof Error?e.message:'external_cli_probe_unavailable';
    if(tool==='agy')result.reason=reason;
    save(join(directory,'native-probe-problem.json'),{reason,modelInputs:0});
  }finally{await session?.close();}
  save(join(directory,'catalog.json'),result);return result;
}
