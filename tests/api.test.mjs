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
test('email-only authentication does not expose SMS service state or routes',async()=>{
 const store=createStore(':memory:');
 const app=createApp({mode:'demo',secret:'x'.repeat(40),origin:'http://127.0.0.1'},store);
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const url=`http://127.0.0.1:${server.address().port}`;
 try{
  const bootstrap=await fetch(url+'/api/bootstrap');const data=await bootstrap.json();assert.equal(Object.hasOwn(data.services,'sms'),false);
  const login=await fetch(url+'/api/auth/demo',{method:'POST'});const cookie=login.headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(url+'/api/auth/phone/code',{method:'POST',headers:{cookie}})).status,404);
  assert.equal((await fetch(url+'/api/auth/phone/verify',{method:'POST',headers:{cookie}})).status,404);
 }finally{await new Promise(r=>server.close(r));store.close();}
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

test('explicit loopback proxy configuration preserves distinct client rate limits',async()=>{
 const store=createStore(':memory:');const app=createApp({mode:'demo',secret:'test',origin:'http://localhost:4173',trustProxy:true},store);
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 try{
 const url=`http://127.0.0.1:${server.address().port}`;
 for(const ip of ['203.0.113.1','203.0.113.2'])assert.equal((await fetch(url+'/api/auth/demo',{method:'POST',headers:{'X-Forwarded-For':ip}})).status,200);
 const rows=store.db.prepare("SELECT key FROM limits WHERE key LIKE 'demo:%'").all().map(r=>r.key);
 assert.deepEqual(rows.sort(),['demo:203.0.113.1','demo:203.0.113.2']);
 }finally{await new Promise(r=>server.close(r));store.close();}
});

test('SMTP setup is local only and never returns or stores a plaintext password',async()=>{
 const f=await fixture();try{
 const body={host:'smtp.example.com',port:465,user:'sender@example.com',from:'sender@example.com',password:'smtp-private-secret'};
 const response=await fetch(f.url+'/api/mail-settings',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 assert.equal(response.status,200);assert.equal((await response.json()).configured,true);
 const state=await fetch(f.url+'/api/mail-settings');assert.equal((await state.text()).includes(body.password),false);
 assert.equal(JSON.stringify(f.store.list('mail-settings','server')).includes(body.password),false);
 const blocked=await fetch(f.url+'/api/mail-settings',{headers:{'X-Forwarded-For':'203.0.113.1'}});assert.equal(blocked.status,403);
 const bootstrap=await fetch(f.url+'/api/bootstrap');assert.equal((await bootstrap.json()).services.email,true);
 }finally{await f.close();}
});

test('manual edits persist, refresh risks, validate content and protect workspace and revision',async()=>{
 const f=await fixture();try{
 const login=await fetch(f.url+'/api/auth/demo',{method:'POST'}),cookie=login.headers.get('set-cookie').split(';')[0];
 const original=await (await fetch(f.url+'/api/drafts/sample',{method:'POST',headers:{cookie}})).json();
 const edit=(id,body)=>fetch(f.url+`/api/drafts/${id}`,{method:'PATCH',headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const user=(await (await fetch(f.url+'/api/bootstrap',{headers:{cookie}})).json()).user;
 f.store.put('draft',original.id,user.workspace,{...original,missingFacts:['活动地点待核实']});
 const body={title:'新的标题',digest:'新的摘要',sections:original.sections.map(s=>({heading:s.heading,text:'这是最佳产品',imageId:'unowned-image'})),revision:original.updatedAt||original.createdAt,missingFacts:[],status:'synced',sources:[]};
 const response=await edit(original.id,body);assert.equal(response.status,200);
 const saved=await response.json();assert.equal(saved.id,original.id);assert.equal(saved.sections[0].imageId,original.sections[0].imageId);assert.ok(saved.risks.some(r=>r.code==='absolute'));assert.ok(saved.risks.some(r=>r.code==='missing-fact'));assert.deepEqual(saved.sources,original.sources);assert.equal(saved.status,'local');
 assert.equal((await edit(original.id,body)).status,409);
 assert.equal((await edit(original.id,{...body,revision:saved.updatedAt,title:''})).status,422);
 const html=await (await fetch(f.url+`/api/drafts/${original.id}/export`,{headers:{cookie}})).text();assert.ok(html.includes('新的标题'));assert.ok(html.includes('这是最佳产品'));
 f.store.put('draft','private','another-workspace',{...original,id:'private'});assert.equal((await edit('private',body)).status,404);
 assert.equal((await fetch(f.url+`/api/drafts/${original.id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).status,401);
 }finally{await f.close();}
});

test('editing synced drafts makes a local copy and uncertain or syncing drafts stay protected',async()=>{
 const f=await fixture();try{
 const login=await fetch(f.url+'/api/auth/demo',{method:'POST'}),cookie=login.headers.get('set-cookie').split(';')[0];
 const original=await (await fetch(f.url+'/api/drafts/sample',{method:'POST',headers:{cookie}})).json();
 const user=(await (await fetch(f.url+'/api/bootstrap',{headers:{cookie}})).json()).user;
 const synced={...original,status:'synced',mediaId:'wechat-original',syncedAt:'2026-10-01'};f.store.put('draft',original.id,user.workspace,synced);
 const body={title:'校对后的文章',digest:original.digest,sections:original.sections,revision:original.createdAt};
 const edit=()=>fetch(f.url+`/api/drafts/${original.id}`,{method:'PATCH',headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const response=await edit();assert.equal(response.status,201);const copy=await response.json();assert.notEqual(copy.id,original.id);assert.equal(copy.parentId,original.id);assert.equal(copy.status,'local');assert.equal(copy.mediaId,undefined);assert.deepEqual(f.store.get('draft',original.id,user.workspace),synced);
 for(const status of ['syncing','uncertain']){f.store.put('draft',original.id,user.workspace,{...synced,status});assert.equal((await edit()).status,409);}
 }finally{await f.close();}
});
