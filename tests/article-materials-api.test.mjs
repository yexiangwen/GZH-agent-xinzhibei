import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createStore } from '../server/store.mjs';
import { createApp } from '../server/app.mjs';

test('browser auto-selected images remain in the saved article even when the model omits image IDs',async()=>{
 const model=http.createServer(async(req,res)=>{
  for await(const chunk of req){};
  res.setHeader('Content-Type','application/json');
  res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({title:'年会回顾',digest:'年会活动记录',coverAssetId:null,sections:[{heading:'活动',text:'年会照片记录了这次相聚。布置场地留下记录。开场环节有照片。现场互动有照片。细节展示有照片。合影留下记录。',imageId:null}],sources:[],missingFacts:['活动时间待确认']})}}]}));
 });
 await new Promise(resolve=>model.listen(0,'127.0.0.1',resolve));
 const dir=await mkdtemp(path.join(tmpdir(),'article-images-')),store=createStore(':memory:');
 const app=createApp({mode:'demo',secret:'test',origin:'http://127.0.0.1',uploadDir:dir,aiKey:'test-key',aiBase:`http://127.0.0.1:${model.address().port}/v1`,aiModel:'test-model'},store);
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 const base=`http://127.0.0.1:${server.address().port}`;
 try{
  const session=await fetch(base+'/api/auth/demo',{method:'POST'}),cookie=session.headers.get('set-cookie').split(';')[0];
  store.put('material','meeting','demo-workspace',{id:'meeting',kind:'image',name:'年会.jpg',description:'年会合影',classification:{topicPath:['公司','年会']}});
  const response=await fetch(base+'/api/generate',{method:'POST',headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify({prompt:'生成年会回顾',assetIds:['meeting'],autoSelectImages:true})});
  assert.equal(response.status,201);
  const draft=await response.json();
  assert.equal(draft.coverAssetId,'meeting');
  assert.ok(draft.sources.includes('meeting'));
  assert.equal(store.get('draft',draft.id,'demo-workspace').coverAssetId,'meeting');
  store.put('material','volunteer','demo-workspace',{id:'volunteer',kind:'image',name:'志愿者.jpg',description:'志愿者活动照片',classification:{topicPath:['十二五国际志愿者日']}});
  const automatic=await fetch(base+'/api/generate',{method:'POST',headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify({prompt:'生成一篇125国际志愿者活动的文章800字，图片数量自己把控',assetIds:[]})});
  assert.equal(automatic.status,201);
  const autoDraft=await automatic.json();
  assert.equal(autoDraft.coverAssetId,'volunteer');
  assert.deepEqual(autoDraft.matchedTopicPath,['十二五国际志愿者日']);
  assert.ok(autoDraft.sources.includes('volunteer'));
  assert.ok(!autoDraft.sources.includes('meeting'));
  assert.equal(store.get('draft',autoDraft.id,'demo-workspace').coverAssetId,'volunteer');
  for(let i=0;i<8;i++)store.put('material',`process-${i}`,'demo-workspace',{id:`process-${i}`,kind:'image',name:`图${i}.jpg`,description:`不同环节照片${i}`,classification:{topicPath:['流程活动']}});
  const longer=await fetch(base+'/api/generate',{method:'POST',headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify({prompt:'流程活动800字，配六张图',assetIds:[],autoSync:true})});
  assert.equal(longer.status,201);const six=await longer.json();
  assert.equal(new Set([six.coverAssetId,...six.sections.map(s=>s.imageId)].filter(Boolean)).size,6);
  assert.equal(six.imageSelection.placedCount,6);
  assert.equal(six.imageSelection.targetCount,6);
  assert.equal(six.status,'local');
 }finally{
  await new Promise(resolve=>server.close(resolve));
  await new Promise(resolve=>model.close(resolve));
  store.close();await rm(dir,{recursive:true,force:true});
 }
});
