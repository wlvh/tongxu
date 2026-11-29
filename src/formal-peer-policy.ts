export const sameCompanyCodex='same_company_codex';
export type FormalPeerMode=typeof sameCompanyCodex;
export type FormalPeerSystems={correctness:string;peer:string};
export const formalPeerLabel='临时应急 · 同公司不同提示';

export function formalSeatPrompt(system:string,mode?:FormalPeerMode){
  if(!mode)return system;
  return 'CONTROLLING MODE FOR THIS ROUND: Temporary contingency · same company, distinct prompts (临时应急 · 同公司不同提示). Both seats in this round are OpenAI. Any instructions below referring to two different companies, a Moonshot seat, or cross-company publication eligibility are superseded for this round alone. Preserve each seat’s independent work, role, evidence, and original session. Identify conclusions as same-company contingency evidence.\n\n'+system;
}
