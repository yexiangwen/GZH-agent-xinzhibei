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
test('another workspace and high-risk draft cannot be published',async()=>{
 const s=createStore(':memory:');seed(s);
 await assert.rejects(()=>syncDraft(s,'other','d',async()=>''));
 const d=s.get('draft','d','w');d.sections[0].text='全网第一';s.put('draft','d','w',d);
 await assert.rejects(()=>syncDraft(s,'w','d',async()=>''),/风险/);s.close();
});
