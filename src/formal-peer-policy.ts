export const sameCompanyCodex='same_company_codex';
export type FormalPeerMode=typeof sameCompanyCodex;
export type FormalPeerSystems={correctness:string;peer:string};
export const formalPeerLabel='临时应急 · 同公司不同提示';
export const independentPeerCompany=(tool:'kimi'|'agy')=>tool==='agy'?'Google' as const:'Moonshot' as const;

export function formalSeatPrompt(system:string,mode?:FormalPeerMode,google=false){
  if(google)return 'APPROVED PROVIDER FOR THIS ROUND: The first reviewer uses OpenAI. The independent second reviewer uses a Google Gemini model through Antigravity CLI (agy). Any reference below to Moonshot or Kimi as the second provider applies to the prior configuration. Keep the independent reviews, original conversations, and cross-company evidence requirements.\n\n'+system;
  if(!mode)return system;
  return 'CONTROLLING MODE FOR THIS ROUND: Temporary contingency · same company, distinct prompts (临时应急 · 同公司不同提示). Both seats in this round are OpenAI. Any instructions below referring to two different companies, a Moonshot seat, or cross-company publication eligibility are superseded for this round alone. Preserve each seat’s independent work, role, evidence, and original session. Identify conclusions as same-company contingency evidence.\n\n'+system;
}
