import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { createStore } from '../server/store.mjs';
import { createApp } from '../server/app.mjs';
import { topicFromRelativePath } from '../server/folderTopics.mjs';

async function fixture(reply) {
 const model=http.createServer(async(req,res)=>{
  for await(const chunk of req)void chunk;
  await reply(req,res);
 });
 await new Promise(resolve=>model.listen(0,'127.0.0.1',resolve));
 const dir=await mkdtemp(path.join(tmpdir(),'studio-folder-'));
 const store=createStore(':memory:');
 const app=createApp({mode:'demo',secret:'test',origin:'http://localhost:4173',uploadDir:dir,materialBackend:'sqlite',aiBase:`http://127.0.0.1:${model.address().port}/v1`,aiKey:'mock-key',visionModel:'deepseek-v4.1-flash'},store);
 const server=app.listen(0,'127.0.0.1');
 await new Promise(resolve=>server.once('listening',resolve));
 const base=`http://127.0.0.1:${server.address().port}`;
 const login=await fetch(`${base}/api/auth/demo`,{method:'POST'});
 const cookie=login.headers.get('set-cookie').split(';')[0];
 const workspace=(await (await fetch(`${base}/api/bootstrap`,{headers:{cookie}})).json()).user.workspace;
 return {base,cookie,workspace,close:async()=>{
  await new Promise(resolve=>server.close(resolve));
  await new Promise(resolve=>model.close(resolve));
  store.close();
  await rm(dir,{recursive:true,force:true});
 }};
}

function answer(res,topicPath) {
 res.setHeader('Content-Type','application/json');
 res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({summary:'图片内容',topicPath,tags:['活动'],eventName:'',eventDate:null,confidence:0.9,reviewReason:''})}}]}));
}

async function image(color='#88aa66') {
 return sharp({create:{width:24,height:24,channels:3,background:color}}).jpeg().toBuffer();
}

async function upload(f,bytes,relativePath,sourceKey=null,expectedStatus=201) {
 const form=new FormData();
 form.append('file',new Blob([bytes],{type:'image/jpeg'}),'photo.jpg');
 if(sourceKey){form.append('sourceKey',sourceKey);form.append('workspaceId',f.workspace);}
 form.append('relativePath',relativePath);
 const route=sourceKey?'/api/materials/local-sync':'/api/materials';
 const response=await fetch(f.base+route,{method:'POST',headers:{cookie:f.cookie},body:form});
 assert.equal(response.status,expectedStatus,await response.clone().text());
 const result=await response.json();
 return sourceKey?result.asset:result;
}

async function findAsset(f,id,predicate) {
 for(let attempt=0;attempt<120;attempt++){
  const assets=await (await fetch(`${f.base}/api/materials`,{headers:{cookie:f.cookie}})).json();
  const asset=assets.find(item=>item.id===id);
  if(predicate(asset))return asset;
  await new Promise(resolve=>setTimeout(resolve,20));
 }
 assert.fail('classification did not reach the expected state');
}

async function saveTopic(f,id,topicPath) {
 const response=await fetch(`${f.base}/api/materials/${id}`,{method:'PATCH',headers:{cookie:f.cookie,'Content-Type':'application/json'},body:JSON.stringify({classification:{topicPath}})});
 assert.equal(response.status,200,await response.clone().text());
 return response.json();
}

test('folder names provide the initial topic while AI still runs and a disagreement stays visible',async()=>{
 let calls=0;
 const f=await fixture(async(req,res)=>{calls++;answer(res,['志愿服务']);});
 try{
  const asset=await upload(f,await image(),'照片/体育节/photo.jpg');
  assert.deepEqual(asset.classification.topicPath,['体育节']);
  assert.equal(asset.classification.status,'queued');
  const result=await findAsset(f,asset.id,item=>item?.classification?.status==='needs-review');
  assert.deepEqual(result.classification.topicPath,['体育节']);
  assert.deepEqual(result.classification.aiTopicPath,['志愿服务']);
  assert.equal(calls,1);
 }finally{await f.close();}
});

test('a manual topic saved during AI processing is retained after AI finishes',async()=>{
 let started,release;
 const requested=new Promise(resolve=>{started=resolve;});
 const paused=new Promise(resolve=>{release=resolve;});
 const f=await fixture(async(req,res)=>{started();await paused;answer(res,['志愿服务']);});
 try{
  const asset=await upload(f,await image(),'体育节/photo.jpg');
  await requested;
  const saved=await saveTopic(f,asset.id,['年会']);
  assert.deepEqual(saved.classification.topicPath,['年会']);
  assert.equal(saved.classification.status,'processing');
  release();
  const result=await findAsset(f,asset.id,item=>item?.classification?.status==='confirmed');
  assert.deepEqual(result.classification.topicPath,['年会']);
  assert.deepEqual(result.classification.aiTopicPath,['志愿服务']);
 }finally{release?.();await f.close();}
});

test('registered folder update preserves a previously corrected topic',async()=>{
 const f=await fixture(async(req,res)=>answer(res,['志愿服务']));
 try{
  const sourceKey='a'.repeat(64);
  const first=await upload(f,await image(),'体育节/photo.jpg',sourceKey);
  await findAsset(f,first.id,item=>item?.classification?.status==='needs-review');
  await saveTopic(f,first.id,['青志协','体育节']);
  const updated=await upload(f,await image('#334455'),'体育节/photo.jpg',sourceKey,200);
  assert.equal(updated.id,first.id);
  assert.equal(updated.classification.status,'queued');
  assert.deepEqual(updated.classification.topicPath,['青志协','体育节']);
  const result=await findAsset(f,first.id,item=>item?.classification?.status==='confirmed');
  assert.deepEqual(result.classification.topicPath,['青志协','体育节']);
 }finally{await f.close();}
});

test('folder path ignores generic folders and rejects paths that do not match the image',()=>{
 assert.deepEqual(topicFromRelativePath('照片/2026年/年会/photo.jpg','photo.jpg'),['年会']);
 assert.throws(()=>topicFromRelativePath('../年会/photo.jpg','photo.jpg'),/文件夹路径无效/);
 assert.throws(()=>topicFromRelativePath('体育节/other.jpg','photo.jpg'),/不匹配/);
});

test('registered folder updates preserve confirmed logo branding through fresh classification',async()=>{
 const f=await fixture(async(req,res)=>answer(res,['品牌标识']));
 try{
  const sourceKey='b'.repeat(64),first=await upload(f,await image(),'品牌素材/photo.jpg',sourceKey);
  await findAsset(f,first.id,item=>item?.classification?.status==='needs-review');
  const branding={role:'logo',name:'星河科技',aliases:['Xinghe'],source:'manual',confidence:1};
  const patch=await fetch(`${f.base}/api/materials/${first.id}`,{method:'PATCH',headers:{cookie:f.cookie,'Content-Type':'application/json'},body:JSON.stringify({classification:{branding}})});assert.equal(patch.status,200);
  const updated=await upload(f,await image('#112233'),'品牌素材/photo.jpg',sourceKey,200);
  assert.deepEqual(updated.classification.branding,branding);
  const complete=await findAsset(f,first.id,item=>!['queued','processing'].includes(item?.classification?.status));assert.deepEqual(complete.classification.branding,branding);
 }finally{await f.close();}
});

test('a document from a selected folder keeps its folder topic and appears in document topics',async()=>{
 const f=await fixture(async(req,res)=>answer(res,['志愿服务']));
 try{
  const form=new FormData();
  form.append('file',new Blob(['体育节活动说明'],{type:'text/plain'}),'活动说明.txt');
  form.append('relativePath','青志协/体育节/活动说明.txt');
  const response=await fetch(`${f.base}/api/materials`,{method:'POST',headers:{cookie:f.cookie},body:form});
  assert.equal(response.status,201,await response.clone().text());
  const asset=await response.json();
  assert.equal(asset.kind,'document');
  assert.deepEqual(asset.classification?.topicPath,['青志协','体育节']);
  const topics=await (await fetch(`${f.base}/api/material-topics`,{headers:{cookie:f.cookie}})).json();
  assert(topics.topics.some(topic=>JSON.stringify(topic.topicPath)===JSON.stringify(['青志协','体育节'])));
 }finally{await f.close();}
});
