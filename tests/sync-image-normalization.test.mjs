import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../server/store.mjs';
import { syncDraft } from '../server/wechat.mjs';

test('image normalization receives the same draft snapshot after the sync lock is acquired',async()=>{
 const store=createStore(':memory:');
 const draft={id:'draft',title:'当前版本',digest:'摘要',coverAssetId:'a',sections:[{heading:'',text:'当前正文',imageId:null}],missingFacts:[],sources:['a'],status:'local',demo:false};
 store.put('draft','draft','workspace',draft);
 try{
  const result=await syncDraft(store,'workspace','draft',async(onSend,lockedDraft)=>{
   assert.equal(store.get('draft','draft','workspace').status,'syncing');
   assert.equal(lockedDraft?.title,'当前版本');
   await assert.rejects(syncDraft(store,'workspace','draft',async()=>{throw new Error('must not publish');}));
   await Promise.resolve();onSend();return 'wechat-media';
  });
  assert.equal(result.title,'当前版本');assert.equal(result.status,'synced');
 }finally{store.close();}
});
