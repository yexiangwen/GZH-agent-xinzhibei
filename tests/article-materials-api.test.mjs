import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp,rm,writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createStore } from '../server/store.mjs';
import { createApp } from '../server/app.mjs';

test('browser auto-selected images remain in the saved article even when the model omits image IDs',async()=>{
 const model=http.createServer(async(req,res)=>{
  let raw='';for await(const chunk of req)raw+=chunk;
  const context=JSON.parse(JSON.parse(raw).messages[1].content);
  const manual=context.prompt.includes('手动');
  const title=context.prompt.includes('志愿者')?'国际志愿者日':context.prompt.includes('流程活动')?'流程活动':'年会回顾';
  res.setHeader('Content-Type','application/json');
  res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({title,digest:'活动素材记录',coverAssetId:null,sections:manual?[{heading:'开场',text:'开幕致辞。',imageId:'manual-a'},{heading:'发言',text:'主持人发言。',imageId:'manual-b'},{heading:'回顾',text:'回顾开场。',imageId:'manual-a'}]:[{heading:'活动',text:'年会照片记录了这次相聚。布置场地留下记录。开场环节有照片。现场互动有照片。细节展示有照片。合影留下记录。',imageId:null}],sources:[],missingFacts:['活动时间待确认']})}}]}));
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
  assert.equal(six.sections.length,1);
  assert.equal(six.imageSelection.placedCount,1);
  assert.equal(six.imageSelection.targetCount,6);
  assert.equal(six.status,'local');
  store.put('material','manual-a','demo-workspace',{id:'manual-a',kind:'image',contentHash:'same-photo',description:'开幕致辞'});
  store.put('material','manual-b','demo-workspace',{id:'manual-b',kind:'image',contentHash:'same-photo',description:'主持人发言'});
  const manualResponse=await fetch(base+'/api/generate',{method:'POST',headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify({prompt:'手动选图撰写文章',assetIds:['manual-a','manual-b']})});
  assert.equal(manualResponse.status,201);const manualDraft=await manualResponse.json();
  assert.deepEqual(manualDraft.sections.map(s=>s.imageId),['manual-a',null,null]);
  assert.equal(manualDraft.sourceSnapshots.length,2);
  const bytes=await sharp({create:{width:40,height:40,channels:3,background:'#fff'}}).png().toBuffer();
  for(const id of ['old-a','old-b']){
   await writeFile(path.join(dir,id+'.png'),bytes);
   store.put('material',id,'demo-workspace',{id,kind:'image',filename:id+'.png',name:id+'.png'});
  }
  store.put('draft','old-draft','demo-workspace',{id:'old-draft',title:'旧草稿',digest:'已有正文',status:'local',coverAssetId:null,sections:[{text:'正文一',imageId:'old-a'},{text:'正文二',imageId:'old-b'}],sources:[]});
  const exported=await fetch(base+'/api/drafts/old-draft/export',{headers:{cookie}});
  assert.equal(exported.status,200);assert.equal(((await exported.text()).match(/<img /g)||[]).length,1);
 }finally{
  await new Promise(resolve=>server.close(resolve));
  await new Promise(resolve=>model.close(resolve));
  store.close();await rm(dir,{recursive:true,force:true});
 }
});
