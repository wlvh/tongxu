#!/usr/bin/env node
import { readPacket } from './queue-evidence.js';
import { QueueStore } from './queue-store.js';
import { exists,regular } from './repair-workspace.js';
import { join,resolve } from 'node:path';
import {parseCompositionReviewPlan} from './composition-review-contract.js';
import {inspectCompositionReview,prepareCompositionReviewAction,runCompositionReview} from './composition-review.js';
import {exactKeys,isAuthorityDigest} from './authority-contract.js';
import {hash} from './snapshot.js';
try {
  const a=process.argv.slice(2);let result:unknown;
  if(a.length===3&&a[0]==='enable'&&a[1]==='--store'){const q=await QueueStore.open(a[2]!);try{result=q.enableCompositions();}finally{q.close();}}
  else if(a.length===3&&a[0]==='import'&&a[1]==='--plan'){
    const p=JSON.parse((await regular(a[2]!)).toString());
    const actual=p?.actualMerge;
    if(p.schemaVersion!==1||p.kind!=='tongxu-composition-import'||!Array.isArray(p.snapshots)||
       (actual?p.snapshots.length!==1:p.snapshots.length<2||p.snapshots.length>8)||
       !exactKeys(p,['context','kind','schemaVersion','snapshots','store','verification',...(actual?['actualMerge']:[])])||
       actual&&(!exactKeys(actual,['path','sha256','objects'])||!isAuthorityDigest(actual.sha256)))throw new Error('invalid_composition_import_plan');
    for(const path of [p.store,p.verification,p.context,...p.snapshots,...(actual?[actual.path,actual.objects]:[])])
      if(typeof path!=='string'||resolve(path)!==path)throw new Error('composition_path_not_canonical');
    const packet=await readPacket(p.snapshots.at(-1),p.verification,p.context,actual?[]:p.snapshots),q=await QueueStore.open(p.store);
    try{
      const objects=join(p.verification,'objects');
      if(actual){
        const reference=await regular(actual.path,4*1024*1024);
        if(hash(reference)!==actual.sha256)throw new Error('actual_merge_readback_changed');
        result={...q.importActualMerge(packet,objects,actual.objects,reference),store:p.store};
      }else{
        const imported=packet.summary.evidenceComplete&&await exists(objects)?q.importComposition(packet,objects):q.import(packet);
        result={...imported,store:p.store,subjectSha256:packet.summary.composition?.sha256,verificationSha256:packet.reportHash};
      }
    }finally{q.close();}
  }else if(a.length===3&&['review-prepare','review','review-status','review-stop'].includes(a[0]!)&&a[1]==='--plan'){
    const p=parseCompositionReviewPlan(await regular(a[2]!)),q=await QueueStore.open(p.store);
    try{
      if(a[0]==='review-prepare'){
        const prepared=await prepareCompositionReviewAction(q,p);
        result={action:prepared.action,plan:prepared.plan,workSha256:prepared.workSha256,subject:prepared.basis.composition.subject,newModelInputs:0};
      }else if(a[0]==='review')result=await runCompositionReview(q,p);
      else if(a[0]==='review-status')result=await inspectCompositionReview(q,p);
      else result=q.stopCompositionReview(p.item,p.packet);
    }finally{q.close();}
  }else throw new Error('usage: enable --store ABS | import --plan ABS | review-prepare|review|review-status|review-stop --plan ABS');
  process.stdout.write(JSON.stringify(result)+'\n');
}catch(e){process.stderr.write(JSON.stringify({error:e instanceof Error?e.message:'composition_error'})+'\n');process.exitCode=1;}
