import {AsyncLocalStorage} from 'node:async_hooks';
import {ownedProcessGroupEnded} from './repair-workspace.js';

// Only the reader of an already recorded requirement can enter this scope.
// Its nested reads follow the archived attempts and resume links. They must
// still verify the exits, captures and exchanges. Never use the result to
// admit a retry, a new approval, a handoff or a launch.
const replay=new AsyncLocalStorage<true>();
export function readReviewHistory<T>(read:()=>Promise<T>){return replay.run(true,read);}
export function readingReviewHistory(){return replay.getStore()===true;}
export function reviewGroupEnded(pid:unknown){
  return readingReviewHistory()?Number.isSafeInteger(pid)&&Number(pid)>=2:ownedProcessGroupEnded(pid);
}
