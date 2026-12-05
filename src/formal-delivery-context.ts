import {lstatSync,readFileSync,realpathSync} from 'node:fs';
import {hash} from './snapshot.js';

export type FixedDeliveryFile={path:string;sha256:string};
export type FormalPRIdentity={repository:string;pr:number};
export type FormalPRCoordinates=FormalPRIdentity&{H:string;B:string;target:string};
export const sameFormalPR=(a:FormalPRIdentity,b:FormalPRIdentity)=>a.repository.toLowerCase()===b.repository.toLowerCase()&&a.pr===b.pr;
export type FormalDeliverySource=FormalPRIdentity&{entry:string;id:string;store:string;item:string;required:boolean};
export type FormalDeliveryContext={
  plan:FixedDeliveryFile;
  catalog:FixedDeliveryFile;
  projectWork?:FixedDeliveryFile;
  implementation?:FixedDeliveryFile;
  sources:FormalDeliverySource[];
  unresolved:boolean;
};
export function assertFormalDeliveryFile(ref:FixedDeliveryFile){
  try{
    const stat=lstatSync(ref.path);
    if(stat.isFile()&&stat.nlink===1&&stat.size<=1024*1024&&realpathSync(ref.path)===ref.path){
      const bytes=readFileSync(ref.path);
      if(bytes.length===stat.size&&hash(bytes)===ref.sha256)return bytes;
    }
  }catch{/* Missing and changed originals both require a fresh trusted configuration. */}
  throw new Error('formal_delivery_configuration_changed');
}
