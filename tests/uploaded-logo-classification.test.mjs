import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import sharp from 'sharp';
import { classifyImage,ingestMaterial } from '../server/materials.mjs';
import { combineFolderAndAi } from '../server/folderTopics.mjs';

async function classify(reply) {
 const model=http.createServer(async(req,res)=>{
  for await(const chunk of req)void chunk;
  res.setHeader('Content-Type','application/json');
  res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({summary:'上传图片',topicPath:['品牌素材'],tags:[],confidence:0.9,...reply})}}]}));
 });
 await new Promise(resolve=>model.listen(0,'127.0.0.1',resolve));
 const bytes=await sharp({create:{width:24,height:24,channels:3,background:'#fff'}}).jpeg().toBuffer();
 try {
  return await classifyImage({aiBase:`http://127.0.0.1:${model.address().port}/v1`,aiKey:'test-key',visionModel:'test-vision'}, {filename:'logo.jpg'}, {read:async()=>bytes});
 } finally {await new Promise(resolve=>model.close(resolve));}
}

test('image classification returns an arbitrary uploaded logo brand with clean aliases and AI provenance',async()=>{
 const result=await classify({branding:{role:'logo',name:'  星野 Atelier  ',aliases:[' 星野 ','Atelier','星野',42,''],confidence:1.3,source:'manual'}});
 assert.deepEqual(result.branding,{role:'logo',name:'星野 Atelier',aliases:['星野','Atelier'],confidence:1,source:'ai'});
});

test('classification distinguishes a product image from logo artwork and does not invent an unclear name',async()=>{
 const product=await classify({branding:{role:'product',name:'北辰',aliases:['Beichen'],confidence:-0.2}});
 assert.deepEqual(product.branding,{role:'product',name:'北辰',aliases:['Beichen'],confidence:0,source:'ai'});
 const unclear=await classify({branding:{role:'logo',name:null,aliases:[],confidence:null}});
 assert.deepEqual(unclear.branding,{role:'logo',name:'',aliases:[],confidence:null,source:'ai'});
});

test('image classification bounds branding values and rejects invalid roles and confidence',async()=>{
 const result=await classify({branding:{role:'advertisement',name:'名'.repeat(100),aliases:Array.from({length:12},(_,i)=>`${i}${'字'.repeat(100)}`),confidence:'0.95'}});
 assert.ok(result.branding,'classification must expose sanitized branding');
 assert.equal(result.branding.role,'other');
 assert.equal(result.branding.name,'名'.repeat(80));
 assert.equal(result.branding.aliases.length,8);
 assert(result.branding.aliases.every(alias=>alias.length===80));
 assert.equal(result.branding.confidence,null);
 assert.equal(result.branding.source,'ai');
});

test('unavailable vision leaves branding unconfirmed without reading or classifying an image',async()=>{
 const result=await classifyImage({}, {filename:'old-logo.jpg'}, {read:async()=>assert.fail('vision unavailable must not read images')});
 assert.equal(result.status,'pending');
 assert.deepEqual(result.branding,{role:'other',name:'',aliases:[],confidence:null,source:'ai'});
});

for(const topicSource of [undefined,'folder','manual'])test(`manual branding survives AI topic merging with ${topicSource||'no'} topic source`,()=>{
 const branding={role:'logo',name:'手工品牌',aliases:['My Brand'],confidence:null,source:'manual'};
 const current={topicPath:['用户专题'],...(topicSource?{topicSource}:{}),...(topicSource==='folder'?{folderTopicPath:['用户专题']}:{}),branding};
 const result=combineFolderAndAi(current,{status:'suggested',topicPath:['AI 专题'],branding:{role:'product',name:'误识别',aliases:[],confidence:0.99,source:'ai'}});
 assert.deepEqual(result.branding,branding);
 assert.deepEqual(result.topicPath,topicSource?['用户专题']:['AI 专题']);
});

test('an AI branding suggestion replaces previous AI branding while retaining the folder topic',()=>{
 const result=combineFolderAndAi({folderTopicPath:['品牌'],branding:{role:'other',name:'',source:'ai'}},{topicPath:['Logo'],branding:{role:'logo',name:'新品牌',aliases:[],confidence:0.91,source:'ai'}});
 assert.equal(result.branding.name,'新品牌');
 assert.deepEqual(result.topicPath,['品牌']);
});

test('transparent black logo keeps a white JPEG background and visible mark without changing source bytes',async()=>{
 const width=48,height=48,rgba=Buffer.alloc(width*height*4);
 for(let y=16;y<32;y++)for(let x=16;x<32;x++)rgba[(y*width+x)*4+3]=255;
 const source=await sharp(rgba,{raw:{width,height,channels:4}}).png().toBuffer(),original=Buffer.from(source);
 let stored;
 const asset=await ingestMaterial({originalname:'星野-logo.png',buffer:source},{save:async(name,bytes)=>{stored=bytes;return name;}});
 assert.equal(asset.mime,'image/jpeg');
 const {data,info}=await sharp(stored).raw().toBuffer({resolveWithObject:true});
 const pixel=(x,y)=>[...data.subarray((y*info.width+x)*info.channels,(y*info.width+x)*info.channels+3)];
 assert(pixel(4,4).every(channel=>channel>=245),'transparent area must flatten to white, not black');
 assert(pixel(24,24).every(channel=>channel<=10),'black logo mark must remain visible');
 assert.deepEqual(source,original,'the caller-owned source buffer must stay unchanged');
});
