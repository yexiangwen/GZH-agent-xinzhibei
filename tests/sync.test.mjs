import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../server/store.mjs';
import { syncDraft } from '../server/wechat.mjs';
const seed=store=>store.put('draft','d','w',{title:'标题',digest:'摘要',sections:[{heading:'',text:'正文',imageId:null}],coverAssetId:'a',sources:['a'],missingFacts:[],status:'local',risks:[],demo:false});
test('a successful draft sync records media id and is idempotent',async()=>{
 const s=createStore(':memory:');seed(s);let calls=0;
 const publish=async()=>{calls++;return 'wechat-media';};
 await syncDraft(s,'w','d',publish);await syncDraft(s,'w','d',publish);
 assert.equal(calls,1);assert.equal(s.get('draft','d','w').status,'synced');assert.equal(s.get('draft','d','w').mediaId,'wechat-media');s.close();
});
test('timeout after send remains uncertain and cannot be blindly retried',async()=>{
 const s=createStore(':memory:');seed(s);
 await assert.rejects(()=>syncDraft(s,'w','d',async(onSend)=>{onSend();throw new Error('timeout');}));
 assert.equal(s.get('draft','d','w').status,'uncertain');
 await assert.rejects(()=>syncDraft(s,'w','d',async()=>{throw new Error('must not send');}),/核实/);s.close();
});
test('another workspace cannot sync a draft',async()=>{
 const s=createStore(':memory:');seed(s);
 await assert.rejects(()=>syncDraft(s,'other','d',async()=>''));
 s.close();
});

test('unreviewed risks and missing facts remain advisory when saving to WeChat drafts',async()=>{
 const s=createStore(':memory:');seed(s);
 try{
  const d=s.get('draft','d','w');d.sections[0].text='全网第一';d.missingFacts=['产品规格待核实'];s.put('draft','d','w',d);
  const saved=await syncDraft(s,'w','d',async()=> 'unreviewed-draft');
  assert.equal(saved.status,'synced');assert.equal(saved.mediaId,'unreviewed-draft');
  assert.ok(saved.risks.some(r=>r.level==='high'));assert.ok(saved.risks.some(r=>r.code==='missing-fact'));
  assert.deepEqual(saved.missingFacts,d.missingFacts);
 }finally{s.close();}
});

test('demo drafts and missing covers still cannot sync',async()=>{
 const s=createStore(':memory:');seed(s);
 try{
  const d=s.get('draft','d','w');s.put('draft','d','w',{...d,demo:true});
  await assert.rejects(()=>syncDraft(s,'w','d',async()=> 'unexpected'),/示例/);
  s.put('draft','d','w',{...d,coverAssetId:null});
  await assert.rejects(()=>syncDraft(s,'w','d',async()=> 'unexpected'),/封面/);
 }finally{s.close();}
});
