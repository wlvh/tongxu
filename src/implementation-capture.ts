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
