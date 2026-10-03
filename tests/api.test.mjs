import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { createStore } from '../server/store.mjs';
import { createApp } from '../server/app.mjs';

async function fixture(mode='demo',origin='http://localhost:4173'){
 const dir=await mkdtemp(path.join(tmpdir(),'studio-test-'));const store=createStore(':memory:');
 const app=createApp({mode,secret:'test',uploadDir:dir,origin},store);
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 return {store,url:`http://127.0.0.1:${server.address().port}`,close:async()=>{await new Promise(r=>server.close(r));store.close();await rm(dir,{recursive:true,force:true});}};
}
test('live mode protects private APIs and disables demo entry',async()=>{
 const f=await fixture('live');try{
 assert.equal((await fetch(f.url+'/api/materials')).status,401);
 assert.equal((await fetch(f.url+'/api/auth/demo',{method:'POST'})).status,404);
 assert.equal((await fetch(f.url+'/api/auth/code',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'a@example.com'})})).status,503);
 }finally{await f.close();}
});
test('demo can persist uploaded material, generate local draft, and never claims WeChat success',async()=>{
 const f=await fixture();try{
 const login=await fetch(f.url+'/api/auth/demo',{method:'POST'}),cookie=login.headers.get('set-cookie').split(';')[0];
 const form=new FormData();form.append('file',new Blob(['名称：秋日分享会\n地点：城市书店\n时间：2026年9月20日'],{type:'text/plain'}),'event.txt');
 const upload=await fetch(f.url+'/api/materials',{method:'POST',headers:{cookie},body:form});assert.equal(upload.status,201);
 const asset=await upload.json();
 const gen=await fetch(f.url+'/api/generate',{method:'POST',headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify({prompt:'写一篇活动预告',assetIds:[asset.id],demo:true})});
 assert.equal(gen.status,201);const draft=await gen.json();assert.equal(draft.status,'local');assert.equal(draft.demo,true);
 assert.equal((await fetch(f.url+`/api/drafts/${draft.id}/sync`,{method:'POST',headers:{cookie}})).status,503);
 const list=await fetch(f.url+'/api/drafts',{headers:{cookie}});assert.equal((await list.json()).length,1);
 const privateFile=await fetch(f.url+`/api/materials/${asset.id}/file`);assert.equal(privateFile.status,401);
 }finally{await f.close();}
});
test('unsafe origin is refused before a local demo session is issued',async()=>{
 const f=await fixture();try{assert.equal((await fetch(f.url+'/api/auth/demo',{method:'POST',headers:{Origin:'https://evil.example'}})).status,403);}finally{await f.close();}
});
test('Tencent HTTPS origin accepts its own host and issues a secure session cookie',async()=>{
 const origin='https://gzh.101-33-35-233.sslip.io';
 const f=await fixture('demo',origin);try{
  const response=await fetch(f.url+'/api/auth/demo',{method:'POST',headers:{Host:'gzh.101-33-35-233.sslip.io',Origin:origin}});
  assert.equal(response.status,200);
  assert.match(response.headers.get('set-cookie'),/\bSecure\b/);
 }finally{await f.close();}
});
test('separate demo sessions can upload, list, and download the same image',async()=>{
 const f=await fixture();try{
  const first=await fetch(f.url+'/api/auth/demo',{method:'POST'});
  const second=await fetch(f.url+'/api/auth/demo',{method:'POST'});
  const firstCookie=first.headers.get('set-cookie').split(';')[0];
  const secondCookie=second.headers.get('set-cookie').split(';')[0];
  const image=await sharp({create:{width:4,height:4,channels:3,background:'#88aa66'}}).png().toBuffer();
  const form=new FormData();form.append('file',new Blob([image],{type:'image/png'}),'2026-10-03-cup.png');
  const upload=await fetch(f.url+'/api/materials',{method:'POST',headers:{cookie:firstCookie},body:form});
  const uploadText=await upload.text();
  assert.equal(upload.status,201,uploadText);
  const asset=JSON.parse(uploadText);
  const list=await fetch(f.url+'/api/materials',{headers:{cookie:secondCookie}});
  assert.equal(list.status,200);
  assert.ok((await list.json()).some(item=>item.id===asset.id));
  const downloaded=await fetch(f.url+`/api/materials/${asset.id}/file`,{headers:{cookie:secondCookie}});
  assert.equal(downloaded.status,200);
  assert.equal(downloaded.headers.get('content-type'),'image/jpeg');
  const metadata=await sharp(Buffer.from(await downloaded.arrayBuffer())).metadata();
  assert.equal(metadata.width,4);
  assert.equal(metadata.height,4);
 }finally{await f.close();}
});
