import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import sharp from 'sharp';
import { reviewArticleImages } from '../server/articleVision.mjs';
import { generateArticle } from '../server/providers.mjs';

test('article vision reads only distinct shortlisted images and passes visible evidence to the writer',async()=>{
 const bytes=await sharp({create:{width:1200,height:800,channels:3,background:'#4a7'}}).jpeg().toBuffer();
 let visionBody,writingBody;
 const model=http.createServer(async(req,res)=>{
  let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw);
  let result;
  if(body.model==='vision'){
   visionBody=body;
   result={images:[{id:'first',summary:'两人在模型上练习胸外按压。',relevance:'match',duplicateOf:null},{id:'near',summary:'同一组人在同一模型上练习。',relevance:'match',duplicateOf:'first'},{id:'wrong',summary:'桌上的保温杯。',relevance:'irrelevant'},{id:'foreign-library',summary:'伪造',relevance:'match'}]};
  }else{
   writingBody=body;
   result={title:'急救培训',digest:'现场练习记录',coverAssetId:'first',sections:[{heading:'练习',text:'照片呈现胸外按压练习。',imageId:null}],missingFacts:[],sources:['first']};
  }
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(result)}}]}));
 });
 await new Promise(resolve=>model.listen(0,'127.0.0.1',resolve));
 const config={aiKey:'fake',aiBase:`http://127.0.0.1:${model.address().port}/v1`,aiModel:'writing',visionModel:'vision'};
 const assets=[{id:'first',kind:'image',filename:'first.jpg',contentHash:'a',classification:{topicPath:['急救培训'],summary:'旧简介'}},{id:'copy',kind:'image',filename:'copy.jpg',contentHash:'a'},{id:'near',kind:'image',filename:'near.jpg'},{id:'wrong',kind:'image',filename:'wrong.jpg'},{id:'doc',kind:'document',text:'已核实的活动资料'}];
 const reads=[];
 try{
  const reviewed=await reviewArticleImages(config,{prompt:'急救培训',assets,storage:{read:async filename=>{reads.push(filename);return bytes;}}});
  assert.deepEqual(reads,['first.jpg','near.jpg','wrong.jpg']);
  assert.equal(visionBody.messages[1].content.filter(x=>x.type==='image_url').length,3);
  assert.equal(reviewed.assets.find(a=>a.id==='first').articleVision.summary,'两人在模型上练习胸外按压。');
  assert.equal(reviewed.assets.find(a=>a.id==='near').articleVision.duplicateOf,'first');
  assert.equal(reviewed.assets.find(a=>a.id==='wrong').articleVision.relevance,'irrelevant');
  assert.ok(!reviewed.assets.some(a=>a.id==='foreign-library'));
  assert.equal(assets[0].classification.summary,'旧简介');assert.equal(assets[0].articleVision,undefined);
  await generateArticle(config,{prompt:'急救培训800字',assets:reviewed.assets,previous:null});
  const context=JSON.parse(writingBody.messages[1].content);
  assert.equal(context.materials.find(a=>a.id==='first').visibleEvidence.summary,'两人在模型上练习胸外按压。');
  assert.equal(context.imagePlan.countIsRequired,false);
 }finally{await new Promise(resolve=>model.close(resolve));}
});

test('unavailable vision falls back to existing metadata without failing article creation',async()=>{
 const assets=[{id:'a',kind:'image',filename:'missing.jpg',description:'开幕致辞'}];
 const result=await reviewArticleImages({aiKey:'test',aiBase:'http://127.0.0.1',visionModel:'vision'},{prompt:'年会',assets,storage:{read:async()=>{throw new Error('missing');}}});
 assert.deepEqual(result.assets,assets);assert.equal(result.status,'unavailable');
 const skipped=await reviewArticleImages({},{prompt:'年会',assets,storage:{read:async()=>{throw new Error('must not read');}}});
 assert.equal(skipped.status,'metadata');
});
