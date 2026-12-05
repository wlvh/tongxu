import {lstat,readdir,realpath,open,mkdtemp,rm,mkdir,symlink,writeFile} from 'node:fs/promises';
import {constants} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,isAbsolute,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {tmpdir} from 'node:os';
// The trusted launch bootstrap uses only Node built-ins. Importing application
// helpers here would execute their module bodies before checking their bytes.
const hash=(b:string|Buffer)=>createHash('sha256').update(b).digest('hex');
const exactKeys=(v:any,keys:string[])=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join()===keys.slice().sort().join();
const isAuthorityDigest=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const safeRelativePath=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<512&&!/[\\\x00-\x1f]/.test(v)&&v.split('/').every(x=>x&&x!=='.'&&x!=='..');
const canonical=(v:any):string=>JSON.stringify(v===null||typeof v!=='object'?v:Array.isArray(v)?v.map(x=>JSON.parse(canonical(x))):Object.fromEntries(Object.keys(v).sort().map(k=>[k,JSON.parse(canonical(v[k]))])));
async function regular(path:string,limit:number){
  if(await realpath(path)!==path)throw new Error('workbench_runtime_link_not_supported');const file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW);
  try{const before=await file.stat();if(!before.isFile()||before.nlink!==1||before.size>limit)throw new Error('workbench_runtime_file_invalid');const bytes=await file.readFile(),after=await file.stat();if(bytes.length!==before.size||after.size!==before.size||after.mtimeMs!==before.mtimeMs)throw new Error('workbench_runtime_file_changed_during_read');return bytes;}finally{await file.close();}
}
const exec=promisify(execFile);
type RuntimeFile={path:string;sha256:string};
const completeBuildProofKind='tsc-complete-modules-v2';
type RuntimeBuildBinding={sourceHead:string;runtimeFilesSha256:string;compilerSha256:string;tsconfigSha256:string};
type RuntimeBuildProof=RuntimeBuildBinding&({kind:'tsc-reproduction-v1'}|{kind:typeof completeBuildProofKind;emittedModulesSha256:string});
export type WorkbenchRuntime={schemaVersion:1;kind:'tongxu-current-workbench';sourceDirectory:string;sourceHead:string;nodeVersion:string;plan:{path:string;sha256:string};files:RuntimeFile[];buildProof?:RuntimeBuildProof};
export type WorkbenchRuntimeIdentity={sourceHead:string;nodeVersion:string;nodeExecutable:string;minimumNodeVersion:string;buildNodeVersion:string;planSha256:string;runtimeFilesSha256:string;buildProofKind?:RuntimeBuildProof['kind'];emittedModulesSha256?:string;reproducedRuntimeFilesSha256?:string;verifiedAt:string};
const runtimeFilesHash=(files:RuntimeFile[])=>hash(canonical(files.slice().sort((a,b)=>a.path.localeCompare(b.path))));
const runtimeModules=(files:RuntimeFile[])=>files.filter(file=>file.path.startsWith('dist/src/'));
async function listedFiles(root:string,relative:string,suffix:string):Promise<string[]>{
  const files:string[]=[];
  for(const entry of await readdir(join(root,relative),{withFileTypes:true})){
    const path=relative+'/'+entry.name;
    if(entry.isSymbolicLink())throw new Error('workbench_runtime_link_not_supported');
    if(entry.isDirectory())files.push(...await listedFiles(root,path,suffix));
    else if(entry.isFile()&&path.endsWith(suffix))files.push(path);
  }
  return files.sort();
}
async function runtimeFiles(root:string){
  const [modules,prompts]=await Promise.all([listedFiles(root,'dist/src','.js'),listedFiles(root,'prompts','.md')]);
  const workflowRegistry='workflow-candidates/releases.json';
  let workflowFiles:string[]=[];
  try{
    await lstat(join(root,workflowRegistry));
    workflowFiles=(await listedFiles(root,'workflow-candidates','')).sort();
  }catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
  return [...modules,...prompts,...workflowFiles,'package.json','web/workbench/index.html','web/workbench/app.js','web/workbench/project-chat.js','web/workbench/project-work.js','web/workbench/project-owner.js','web/workbench/ai-settings.js','web/workbench/implementation.js','web/workbench/reception.js','web/workbench/formal-review.js','web/workbench/app.css','web/workbench/favicon.svg'].sort();
}
/** One explicit local composition, not an updater or a parallel store. */
export async function inspectWorkbenchRuntime(raw:Buffer){
  const p=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(raw)) as WorkbenchRuntime;
  if(raw.length>256*1024||!exactKeys(p,['schemaVersion','kind','sourceDirectory','sourceHead','nodeVersion','plan','files',...(p?.buildProof?['buildProof']:[])])||p.schemaVersion!==1||p.kind!=='tongxu-current-workbench'||typeof p.sourceDirectory!=='string'||!isAbsolute(p.sourceDirectory)||resolve(p.sourceDirectory)!==p.sourceDirectory||!(/^[a-f0-9]{40}$/).test(p.sourceHead)||typeof p.nodeVersion!=='string'||!/^v\d+\.\d+\.\d+(?:[-+][A-Za-z0-9._-]+)?$/.test(p.nodeVersion)||!exactKeys(p.plan,['path','sha256'])||typeof p.plan.path!=='string'||!isAbsolute(p.plan.path)||resolve(p.plan.path)!==p.plan.path||!isAuthorityDigest(p.plan.sha256)||!Array.isArray(p.files)||p.files.length>1024||p.files.some(f=>!exactKeys(f,['path','sha256'])||!safeRelativePath(f.path)||!isAuthorityDigest(f.sha256)))throw new Error('workbench_runtime_manifest_invalid');
  if(await realpath(p.sourceDirectory)!==p.sourceDirectory)throw new Error('workbench_runtime_directory_changed');
  const files=await runtimeFiles(p.sourceDirectory);if(canonical(p.files.map(f=>f.path).sort())!==canonical(files))throw new Error('workbench_runtime_file_set_changed');
  for(const f of p.files)if(hash(await regular(join(p.sourceDirectory,f.path),4*1024*1024))!==f.sha256)throw new Error('workbench_runtime_build_changed');
  const runtimeFilesSha256=runtimeFilesHash(p.files),proof=p.buildProof;
  const complete=proof?.kind===completeBuildProofKind?proof:undefined;
  if(proof&&(!exactKeys(proof,['kind','sourceHead','runtimeFilesSha256','compilerSha256','tsconfigSha256',...(complete?['emittedModulesSha256']:[])])||
     (!complete&&proof.kind!=='tsc-reproduction-v1')||proof.sourceHead!==p.sourceHead||proof.runtimeFilesSha256!==runtimeFilesSha256||
     !isAuthorityDigest(proof.compilerSha256)||proof.tsconfigSha256!==hash(await regular(join(p.sourceDirectory,'tsconfig.json'),128*1024))||
     (complete&&complete.emittedModulesSha256!==runtimeFilesHash(runtimeModules(p.files)))))
    throw new Error('workbench_runtime_build_proof_changed');
  const plan=await regular(p.plan.path,256*1024);if(hash(plan)!==p.plan.sha256)throw new Error('workbench_runtime_plan_changed');
  const options={timeout:5000,maxBuffer:1024*1024,env:{...process.env,GIT_OPTIONAL_LOCKS:'0'}};
  const head=await exec('/usr/bin/git',['-C',p.sourceDirectory,'rev-parse','--verify','HEAD'],options),status=await exec('/usr/bin/git',['-C',p.sourceDirectory,'status','--porcelain','--untracked-files=normal','--','src','web','prompts','package.json','tsconfig.json'],options);
  if(head.stdout.trim()!==p.sourceHead||status.stdout.trim())throw new Error('workbench_runtime_source_changed');
  // Load only this bootstrap's own pure runtime helper after all selected
  // artifacts are verified. It must match the selected build's helper bytes.
  const helper=new URL('./node-runtime.js',import.meta.url),expected=p.files.find(f=>f.path==='dist/src/node-runtime.js');
  if(!expected||hash(await regular(fileURLToPath(helper),256*1024))!==expected.sha256)throw new Error('workbench_node_helper_changed');
  const node=await (await import(helper.href)).requireNodeRuntime();
  const identity:WorkbenchRuntimeIdentity={sourceHead:p.sourceHead,...node,buildNodeVersion:p.nodeVersion,planSha256:p.plan.sha256,runtimeFilesSha256,
    ...(proof?{buildProofKind:proof.kind}:{}),...(complete?{reproducedRuntimeFilesSha256:complete.runtimeFilesSha256,
      emittedModulesSha256:complete.emittedModulesSha256}:{}),verifiedAt:new Date().toISOString()};return {manifest:p,identity};
}
async function reproduceWorkbenchBuild(p:WorkbenchRuntime):Promise<RuntimeBuildProof|undefined>{
  const tsconfig=join(p.sourceDirectory,'tsconfig.json');
  let compiler:string,tsconfigSha256:string;
  try{
    compiler=await realpath(join(p.sourceDirectory,'node_modules','typescript','lib','tsc.js'));
    tsconfigSha256=hash(await regular(tsconfig,128*1024));
  }catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return undefined;throw error;}
  const compilerSha256=hash(await regular(compiler,24*1024*1024)),directory=await realpath(await mkdtemp(join(tmpdir(),'tongxu-build-check-')));
  try{
    const snapshot=join(directory,'source'),output=join(directory,'output'),archive=join(directory,'source.tar');
    await mkdir(snapshot,{mode:0o700});
    const packed=await exec('/usr/bin/git',['--no-replace-objects','-C',p.sourceDirectory,'archive',p.sourceHead,'src','tests','package.json','tsconfig.json'],
      {encoding:'buffer',timeout:120000,maxBuffer:32*1024*1024});
    await writeFile(archive,packed.stdout,{flag:'wx',mode:0o600});
    await exec('/usr/bin/tar',['-xf',archive,'-C',snapshot],{timeout:120000,maxBuffer:2*1024*1024});
    if(hash(await regular(join(snapshot,'tsconfig.json'),128*1024))!==tsconfigSha256)throw new Error('workbench_runtime_source_changed');
    await symlink(await realpath(join(p.sourceDirectory,'node_modules')),join(snapshot,'node_modules'),'dir');
    await exec(process.execPath,[compiler,'--project',join(snapshot,'tsconfig.json'),'--outDir',output],{cwd:snapshot,timeout:120000,maxBuffer:2*1024*1024});
    const modules=runtimeModules(p.files);
    if(canonical((await listedFiles(output,'src','.js')).map(path=>'dist/'+path))!==canonical(modules.map(file=>file.path).sort()))
      throw new Error('workbench_runtime_build_not_reproducible');
    for(const file of modules){
      const compiled=await regular(join(output,file.path.slice('dist/'.length)),4*1024*1024).catch(()=>null);
      if(!compiled||hash(compiled)!==file.sha256)
        throw new Error('workbench_runtime_build_not_reproducible');
    }
    return {kind:completeBuildProofKind,sourceHead:p.sourceHead,runtimeFilesSha256:runtimeFilesHash(p.files),
      emittedModulesSha256:runtimeFilesHash(modules),compilerSha256,tsconfigSha256};
  }finally{await rm(directory,{recursive:true,force:true});}
}
/** Freeze an existing build. The optional compiler check writes only to a
 * private temporary directory before comparing the supplied artifacts. */
export async function prepareWorkbenchRuntime(sourceDirectory:string,planPath:string):Promise<WorkbenchRuntime>{
  const head=await exec('/usr/bin/git',['-C',sourceDirectory,'rev-parse','--verify','HEAD'],{timeout:5000});
  const files=await Promise.all((await runtimeFiles(sourceDirectory)).map(async path=>({path,sha256:hash(await regular(join(sourceDirectory,path),4*1024*1024))})));
  const p:WorkbenchRuntime={schemaVersion:1,kind:'tongxu-current-workbench',sourceDirectory,sourceHead:head.stdout.trim(),nodeVersion:process.version,plan:{path:planPath,sha256:hash(await regular(planPath,256*1024))},files};
  await inspectWorkbenchRuntime(Buffer.from(canonical(p)));
  const buildProof=await reproduceWorkbenchBuild(p);
  if(buildProof)p.buildProof=buildProof;
  await inspectWorkbenchRuntime(Buffer.from(canonical(p)));return p;
}
/** Install a normal Mac entry without freezing a dependency executable. The
 * source bootstrap and manifest remain fixed application artifacts. */
export async function renderWorkbenchLauncher(runtimePath:string){
  const raw=await regular(runtimePath,256*1024),{manifest,identity}=await inspectWorkbenchRuntime(raw);
  const entry=join(manifest.sourceDirectory,'dist/src/workbench-launch.js'),entryHash=hash(await regular(entry,4*1024*1024));
  const quote=(value:string)=>"'"+value.replaceAll("'","'\\''")+"'";
  // Check and load the application in ONE Node process. No second exec of a
  // possibly retargeted entry is needed and no Node fingerprint is pinned.
  // Keep the outer syntax readable by older Node so it can reject with 78.
  const bootstrap=`var major=parseInt(process.versions.node,10);if(!(major>=24))process.exit(78);try{var Sqlite=require('node:sqlite').DatabaseSync;var db=new Sqlite(':memory:');db.exec('CREATE TABLE probe(value INTEGER) STRICT; BEGIN IMMEDIATE; INSERT INTO probe VALUES (1)');if(db.isTransaction!==true||db.prepare('SELECT value FROM probe').get().value!==1)throw Error('sqlite');db.exec('ROLLBACK');if(db.isTransaction!==false)throw Error('sqlite');db.close();}catch(error){process.exit(78);}require('node:fs').writeFileSync(process.env.TONGXU_LAUNCH_MARKER,'application_may_load',{flag:'wx',mode:384});delete process.env.TONGXU_LAUNCH_MARKER;var entry=process.argv[1];if(require('node:crypto').createHash('sha256').update(require('node:fs').readFileSync(entry)).digest('hex')!==${JSON.stringify(entryHash)}){console.error('workbench_bootstrap_changed');process.exit(1);}Function('url','return import(url)')(require('node:url').pathToFileURL(entry).href).catch(function(error){console.error(error.message);process.exitCode=1;});`;
  return `#!/bin/zsh
set -eu
if (( $# > 1 )) || { (( $# == 1 )) && [[ "$1" != "--no-open" ]]; }; then
  print -u2 -- "用法：双击打开同序；--no-open 仅用于本机诊断。"
  exit 2
fi
tx_check_file() {
  local tx_actual
  tx_actual="$(/usr/bin/shasum -a 256 -- "$1")"
  if [[ "\${tx_actual%% *}" != "$2" ]]; then
    print -u2 -- "同序未启动：应用文件或配置已改变。原队列保留，请核对当前运行记录。"
    return 1
  fi
}
tx_entry=${quote(entry)}
tx_runtime=${quote(runtimePath)}
tx_check_file "$tx_entry" ${quote(entryHash)}
tx_check_file "$tx_runtime" ${quote(hash(raw))}
typeset -aU tx_candidates
tx_candidates=()
if [[ -n "\${TONGXU_NODE:-}" ]]; then
  tx_candidates=("$TONGXU_NODE")
else
  for tx_directory in "\${path[@]}"; do
    tx_candidates+=("\${tx_directory:-.}/node")
  done
  tx_candidates+=(/opt/homebrew/bin/node /usr/local/bin/node "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node")
fi
tx_args=(--runtime "$tx_runtime")
if (( $# == 0 )); then tx_args+=(--open); fi
tx_launch_state="$(/usr/bin/mktemp -d "\${TMPDIR:-/tmp}/tongxu-launch.XXXXXXXX")"
trap '/bin/rm -f -- "$tx_launch_state/entered"; /bin/rmdir -- "$tx_launch_state" 2>/dev/null || true' EXIT
for tx_candidate in "\${tx_candidates[@]}"; do
  if [[ -n "$tx_candidate" && -x "$tx_candidate" ]]; then
    if TONGXU_LAUNCH_MARKER="$tx_launch_state/entered" "$tx_candidate" -e ${quote(bootstrap)} "$tx_entry" "\${tx_args[@]}"; then
      tx_status=0
    else
      tx_status=$?
    fi
    # A broken shim can exit without running our bootstrap. Once the bootstrap
    # may load application code, any outcome stops; it cannot try another Node.
    if [[ -e "$tx_launch_state/entered" ]]; then exit "$tx_status"; fi
  fi
done
print -u2 -- "同序需要 Node.js ${identity.minimumNodeVersion} 或更新版本，并具备 node:sqlite 事务能力。请安装到 PATH，或用 TONGXU_NODE 指定现有程序。"
exit 1
`;
}
export async function launchWorkbench(runtimePath:string,openBrowser=false){
  const {manifest,identity}=await inspectWorkbenchRuntime(await regular(runtimePath,256*1024));
  if(manifest.sourceDirectory!==fileURLToPath(new URL('../../',import.meta.url)).replace(/\/$/,''))throw new Error('workbench_runtime_wrong_launcher');
  // Each cold launch imports this exact composition. The plan is checked again
  // against the frozen digest before any task controls are loaded.
  const {startWorkbench}=await import(pathToFileURL(join(manifest.sourceDirectory,'dist/src/workbench.js')).href),
    app=await startWorkbench(manifest.plan.path,identity,{runtimeObjects:manifest.sourceDirectory});
  try{if(openBrowser){if(process.platform!=='darwin')throw new Error('workbench_browser_open_platform_not_supported');await exec('/usr/bin/open',[app.url],{timeout:5000});}return {...app,identity};}catch(e){await app.close();throw e;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{const args=process.argv.slice(2);if(args[0]!=='--runtime'||!args[1]||args.length!==2&&!(args.length===3&&args[2]==='--open'))throw new Error('workbench_launch_command_invalid');
    const app=await launchWorkbench(args[1],args[2]==='--open');process.stdout.write(JSON.stringify({status:'listening',mode:app.mode,url:app.url,pid:process.pid,runtime:app.identity,modelCallsAtStart:0})+'\n');
    let stopping=false;const stop=()=>{if(stopping)return;stopping=true;void app.close().then(()=>process.exit(0));};process.once('SIGINT',stop);process.once('SIGTERM',stop);
  }catch(e){process.stderr.write(JSON.stringify({error:e instanceof Error?e.message:'workbench_launch_failed',modelStartedByLaunch:false})+'\n');process.exitCode=1;}
}
