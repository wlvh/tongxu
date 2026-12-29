import {constants} from 'node:buffer';
import {getHeapStatistics} from 'node:v8';
import {basename} from 'node:path';

// Native implementation replays read bytes, decoded strings, parsed frames
// and canonical comparisons together. Reserve headroom for those copies and
// concurrent work, and never admit a wire larger than one JS string.
export const implementationOutputBytes=Math.min(constants.MAX_STRING_LENGTH,
  Math.floor(getHeapStatistics().heap_size_limit/16));

export function implementationFileBytes(path:string,ordinary:number){
  return ['stdout.ndjson','stderr.txt'].includes(basename(path))?implementationOutputBytes:ordinary;
}

// Two simultaneous review lanes and a closure check can hold several
// copies of the same transcript. Bound them by the host's replay capacity.
export const reviewOutputBytes=Math.max(16*1024*1024,Math.floor(implementationOutputBytes/4));
export function localReviewOutput(candidate:{kind?:string;repository:string}){
  return candidate.kind==='local-git'&&['local/project-issue-review','local/project-integration-review','local/ordered-composition-review'].includes(candidate.repository);
}
export const reviewExtraBytes=reviewOutputBytes-16*1024*1024;
export function reviewFileBytes(path:string,ordinary:number){
  return ['stdout.ndjson','stderr.txt'].includes(basename(path))?reviewOutputBytes:ordinary;
}
