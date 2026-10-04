import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { createStore } from '../server/store.mjs';
import { createApp } from '../server/app.mjs';

test('new image is classified in the shared server and visible to another session',async()=>{
 const requests=[];
 const model=http.createServer(async(req,res)=>{
  let raw='';for await(const chunk of req)raw+=chunk;
  requests.push(JSON.parse(raw));
  res.setHeader('Content-Type','application/json');
  res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({summary:'一只杯子',topicPath:['产品','水杯'],tags:['杯子'],eventName:'',eventDate:null,confidence:0.95,reviewReason:''})}}]}));
 });
 await new Promise(resolve=>model.listen(0,'127.0.0.1',resolve));
 const dir=await mkdtemp(path.join(tmpdir(),'studio-classify-')),store=createStore(':memory:');
 const app=createApp({mode:'demo',secret:'test',origin:'http://localhost:4173',uploadDir:dir,materialBackend:'sqlite',aiBase:`http://127.0.0.1:${model.address().port}/v1`,aiKey:'mock-private-key',visionModel:'deepseek-v4.1-flash'},store);
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 const base=`http://127.0.0.1:${server.address().port}`;
 try{
  const first=await fetch(`${base}/api/auth/demo`,{method:'POST'}),second=await fetch(`${base}/api/auth/demo`,{method:'POST'});
  const firstCookie=first.headers.get('set-cookie').split(';')[0],secondCookie=second.headers.get('set-cookie').split(';')[0];
  const image=await sharp({create:{width:32,height:32,channels:3,background:'#cab49b'}}).jpeg().toBuffer();
  const form=new FormData();form.append('file',new Blob([image],{type:'image/jpeg'}),'cup.jpg');
  const upload=await fetch(`${base}/api/materials`,{method:'POST',headers:{cookie:firstCookie},body:form});
  assert.equal(upload.status,201);const asset=await upload.json();
  assert.equal(asset.classification.status,'queued');
  let classified;
  for(let i=0;i<100;i++){
   const response=await fetch(`${base}/api/materials`,{headers:{cookie:secondCookie}});
   assert.equal(response.status,200);
   classified=(await response.json()).find(item=>item.id===asset.id);
   if(classified?.classification?.status==='suggested')break;
   await new Promise(resolve=>setTimeout(resolve,20));
  }
  assert.equal(classified?.classification?.status,'suggested');
  assert.deepEqual(classified.classification.topicPath,['产品','水杯']);
  assert.equal(requests.length,1);
  assert.equal(requests[0].model,'deepseek-v4.1-flash');
  assert.equal(requests[0].messages[1].content[1].type,'image_url');
 }finally{
  await new Promise(resolve=>server.close(resolve));
  await new Promise(resolve=>model.close(resolve));
  store.close();await rm(dir,{recursive:true,force:true});
 }
});
