import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {readCompositionMembers} from './composition-review.js';
import type {QueueStore} from './queue-store.js';
import {compositionSourceStores} from './composition-review-contract.js';

type Basis=NonNullable<ReturnType<QueueStore['formalIntegrationBasis']>>;

export async function readFormalIntegrationReview(directory:string,basis:Basis,checks?:Array<()=>void>){
  const members=await readCompositionMembers(join(directory,'formal-integration-members-'+randomUUID()),basis.evidence.composition,basis.sources,checks);
  return {sha256:basis.sha256,...basis.evidence,members};
}

export function formalIntegrationStores(basis:Basis,origin?:string){
  return [...new Set([...compositionSourceStores(basis.sources),...(origin?[origin]:[])])].sort();
}
