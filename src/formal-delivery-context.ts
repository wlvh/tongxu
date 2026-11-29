import {lstatSync,readFileSync,realpathSync} from 'node:fs';
import {hash} from './snapshot.js';

export type FixedDeliveryFile={path:string;sha256:string};
export type FormalDeliverySource={entry:string;id:string;store:string;item:string;repository:string;pr:number;required:boolean};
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
    if(stat.isFile()&&stat.nlink===1&&stat.size<=1024*1024&&realpathSync(ref.path)===ref.path&&hash(readFileSync(ref.path))===ref.sha256)return;
  }catch{/* Missing and changed originals both require a fresh trusted configuration. */}
  throw new Error('formal_delivery_configuration_changed');
}
