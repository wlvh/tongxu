import {randomBytes} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {canonical} from './comparison.js';
import type {ProjectChatScope} from './project-chat.js';
const exec=promisify(execFile);
type WorkPayload={apiFee?:import('./project-work-store.js').ApiFeePreview;apiConfirmed?:true;version:number;proposalSha256:string;currentCheckSha256?:string;projectDevelopment?:true;nativeExecution?:import('./ai-settings.js').ProjectExecutionPreference;purpose?:'validation'|'issue-revision';issueBodySha256?:string};
type Confirmation={apiConfirmed?:true;scope:ProjectChatScope;work:string;preview:unknown;expiresAt:number;decision:null|'processing'|'approved'|'declined'|'unresolved'}&
  ({payload:WorkPayload;perform?:undefined}|{payload:{purpose:'formal-decision'|'supplement-renewal';proposalSha256:string};perform:()=>Promise<unknown>});
/** Read access can request a local prompt, never receive its approval secret.
 * The short-lived, single-use capability goes only to the host's browser. */
export class ProjectWorkOwner{
  private pending=new Map<string,Confirmation>();
  constructor(private host:()=>string,private open:(url:string)=>Promise<void>=async url=>{const binary=process.platform==='darwin'?'/usr/bin/open':process.platform==='linux'?'/usr/bin/xdg-open':null;if(!binary)throw new Error('project_work_local_owner_window_unavailable');await exec(binary,[url],{timeout:10000,maxBuffer:16384});}){}
  request(scope:ProjectChatScope,work:string,payload:WorkPayload,preview:unknown){
    return this.openRequest(scope,work,preview,{payload});
  }
  requestFormalDecision(scope:ProjectChatScope,source:string,proposalSha256:string,preview:unknown,perform:()=>Promise<unknown>){
    return this.openRequest(scope,source,preview,{payload:{purpose:'formal-decision',proposalSha256},perform});
  }
  requestSupplementRenewal(scope:ProjectChatScope,group:string,bindingSha256:string,preview:unknown,perform:()=>Promise<unknown>){
    return this.openRequest(scope,group,preview,{payload:{purpose:'supplement-renewal',proposalSha256:bindingSha256},perform});
  }
  private async openRequest(scope:ProjectChatScope,work:string,preview:unknown,binding:Pick<Extract<Confirmation,{perform:()=>Promise<unknown>}>, 'payload'|'perform'>|{payload:WorkPayload;perform?:undefined}){
    for(const [token,value] of this.pending)if(value.expiresAt<Date.now())this.pending.delete(token);
    let token=[...this.pending].find(([,v])=>v.decision===null&&v.work===work&&v.scope.account.id===scope.account.id&&v.scope.repository.id===scope.repository.id&&v.scope.repository.nodeId===scope.repository.nodeId&&canonical(v.payload)===canonical(binding.payload)&&(binding.payload.purpose==='supplement-renewal'||canonical(v.preview)===canonical(preview)))?.[0];
    if(!token){if(this.pending.size>=128)throw new Error('project_work_owner_windows_pending');token=randomBytes(32).toString('hex');this.pending.set(token,{...binding,scope:structuredClone(scope),work,preview:structuredClone(preview),expiresAt:Date.now()+10*60000,decision:null});}
    // Never return/log this URL to the read-only browser or model context.
    try{await this.open('http://'+this.host()+'/owner-confirmation#'+token);}catch{throw new Error('project_work_local_owner_window_unavailable');}
    return {id:work,waitingForOwner:true,ownerWindowOpened:true,expiresAt:new Date(this.pending.get(token)!.expiresAt).toISOString()};
  }
  private record(token:string){const value=/^[a-f0-9]{64}$/.test(token)?this.pending.get(token):undefined;if(!value||value.expiresAt<Date.now())throw new Error('project_work_owner_confirmation_expired');return value;}
  view(token:string){const v=this.record(token);return {work:v.work,preview:v.preview,...(v.apiConfirmed?{apiConfirmed:true}:{}),expiresAt:new Date(v.expiresAt).toISOString(),used:v.decision!==null,decision:v.decision};}
  pendingFor(scope:ProjectChatScope){return [...this.pending.values()].filter(v=>(v.decision===null||v.decision==='processing')&&v.expiresAt>=Date.now()&&v.scope.account.id===scope.account.id&&v.scope.repository.id===scope.repository.id&&v.scope.repository.nodeId===scope.repository.nodeId).map(v=>v.work);}
  async approve(token:string,perform:(scope:ProjectChatScope,id:string,payload:WorkPayload)=>Promise<unknown>,confirmApi=false){
    const v=this.record(token);
    if(v.decision==='approved')return {accepted:true,duplicate:true};
    if(v.decision==='processing'||v.decision==='unresolved')return {accepted:false,state:v.decision,duplicate:true};
    if(v.decision==='declined')throw new Error('project_work_owner_confirmation_declined');
    const fee=v.perform?undefined:v.payload.apiFee;
    if(confirmApi){
      if(!fee?.needsConfirmation||v.apiConfirmed)throw new Error('project_work_api_confirmation_changed');
      v.apiConfirmed=true;
      // An API fee decision by itself cannot grant implementation authority.
      if(!fee.developmentSha256)return {accepted:false,apiConfirmed:true};
    }
    if(fee?.needsConfirmation&&!v.apiConfirmed)throw new Error('project_work_api_confirmation_required');
    v.decision='processing';
    try{
      const result=await (v.perform?v.perform():perform(v.scope,v.work,v.apiConfirmed?{...v.payload,apiConfirmed:true}:v.payload));
      v.decision='approved';
      return {accepted:true,result};
    }catch(error){v.decision='unresolved';throw error;}
  }
  decline(token:string){
    const v=this.record(token);
    if(v.decision==='approved')return {declined:false,alreadyApproved:true};
    if(v.decision==='processing'||v.decision==='unresolved')return {declined:false,state:v.decision};
    const duplicate=v.decision==='declined';v.decision='declined';return {declined:true,duplicate,implementationStarted:false};
  }
  close(){this.pending.clear();}
}

export const workOwnerPage=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>同序 · 本人确认</title><link rel="stylesheet" href="/app.css"><script src="/project-owner.js" defer></script><main class="owner-confirmation panel"><h1>本人确认这项工作</h1><p>这个窗口由本机同序打开。普通工作台查看链接只能请求确认，不能取得本窗口的批准能力。</p><div id="preview">正在核对准确工作…</div><p id="scope-description" class="small">确认后，程序会以已登记 GitHub 账号代发本次准确范围与实施／测试批准，并读回核验。不会因此授权合并、部署、额外计费或重置；模型不能操作本窗口。</p><button id="approve" disabled>确认这份范围并开始</button><button id="decline" class="outline" disabled>暂不批准</button><p id="status" role="status"></p></main></html>`;
