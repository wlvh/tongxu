// An audit keeps one logical session per seat. A transport may be reopened
// after a verified interruption. Never select a directory by scanning for
// the most recent files: they may describe an unconfirmed dispatch.
type Stage={stage:{key:string;role:string};returned?:{proof:Record<string,any>}|null};
export function reviewSegment(record:Stage,round:readonly Stage[]):number{
  const proof=record.returned?.proof;
  if(!proof?.originals?.['source-continuation.json'])return 0;
  if(proof.captureSegment!==undefined){
    if(!Number.isSafeInteger(proof.captureSegment)||proof.captureSegment<1||proof.captureSegment>round.length+1)
      throw new Error('formal_resume_original_changed');
    return proof.captureSegment;
  }
  // Legacy receipts name the event that reopened the transport.
  const primary=record.stage.role!=='verifier_impact';
  if(proof.originals['exchange-continuation.json'])return primary?3:2;
  return primary&&round.some(r=>/\/correctness-material-/.test(r.stage.key)&&r.returned?.proof.followupSha256)?2:1;
}
export function reviewSegmentPath(initial:string,segment:number){
  return initial+'-continued'.repeat(segment);
}

// The first part has the historic name. A follow-up resumes only the
// interrupted part, after the previous part or the peer's entire round.
export function factStage(key:string){
  const m=/^round-[1-9]\d*\/fact-([0-3])(?:-part-([2-4]))?$/.exec(key);
  return m?{round:Number(m[1]),part:Number(m[2]??1)}:null;
}
