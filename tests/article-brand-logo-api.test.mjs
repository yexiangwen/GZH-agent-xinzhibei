import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import sharp from 'sharp';
import { createHmac } from 'node:crypto';
import { createStore } from '../server/store.mjs';
import { createApp } from '../server/app.mjs';

test('new articles persist a separate logo that exports, blocks deletion and uses the authorized draft library after switching',async()=>{
 const store=createStore(':memory:'),files=new Map(),secret='brand-logo-api-test';let revokeOnRead=false,sourceLibrary,logoFilename;
 for(const [email,workspace,token] of [['owner@example.com','a','token-a'],['other@example.com','b','token-b']]){
  store.db.prepare('INSERT INTO users VALUES(?,?)').run(email,workspace);store.db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(createHmac('sha256',secret).update(token).digest('hex'),email,workspace,Date.now()+3600000);
 }
 const upstream=http.createServer(async(req,res)=>{for await(const _ of req){}res.setHeader('content-type','application/json');res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({title:'iPhone17 产品介绍',digest:'按上传资料介绍产品。',coverAssetId:'photo',sources:['doc','photo'],missingFacts:[],sections:[{heading:'产品',text:'这份资料介绍 iPhone17。',imageId:null}]})}}]}));});
 await new Promise(r=>upstream.listen(0,'127.0.0.1',r));
 const storage={save:async(k,b)=>{files.set(k,b);return k;},read:async k=>{if(revokeOnRead&&k===logoFilename)store.db.prepare('DELETE FROM material_library_members WHERE email=? AND library_id=?').run('owner@example.com',sourceLibrary);if(!files.has(k))throw new Error('Missing file');return files.get(k);},remove:async k=>files.delete(k)};
 const app=createApp({mode:'live',secret,origin:'http://127.0.0.1',storage,aiProvider:'deepseek',aiKey:'fake',aiBase:`http://127.0.0.1:${upstream.address().port}/v1`,aiModel:'fake'},store),server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base=`http://127.0.0.1:${server.address().port}`;
 const request=(path,method='GET',body,token='token-a')=>fetch(base+'/api'+path,{method,headers:{'content-type':'application/json',cookie:'studio_session='+token},body:body?JSON.stringify(body):undefined});
 try{
  sourceLibrary=(await (await request('/material-libraries','POST',{name:'产品资料'})).json()).activeId;
  store.put('material','doc',sourceLibrary,{id:'doc',kind:'document',name:'info.md',status:'ready',text:'品牌 Apple，产品名称 iPhone17。',size:40});
  files.set('photo.jpg',await sharp({create:{width:80,height:80,channels:3,background:'red'}}).jpeg().toBuffer());
  store.put('material','photo',sourceLibrary,{id:'photo',kind:'image',name:'iPhone17 正面.jpg',filename:'photo.jpg',mime:'image/jpeg',size:files.get('photo.jpg').length,classification:{status:'confirmed',topicPath:['iPhone17']}});
  files.set('uploaded-logo.jpg',await sharp({create:{width:80,height:80,channels:3,background:'white'}}).jpeg().toBuffer());
  store.put('material','uploaded-logo',sourceLibrary,{id:'uploaded-logo',kind:'image',name:'Apple Logo.jpg',filename:'uploaded-logo.jpg',mime:'image/jpeg'});
  const response=await request('/generate','POST',{prompt:'按资料介绍iPhone17',assetIds:['doc','photo'],demo:false,autoSync:false,useOnlineImages:false});assert.equal(response.status,201);const draft=await response.json();
  assert.equal(draft.brandLogo.assetId,'uploaded-logo');assert.equal(draft.brandLogo.sourceKind,'uploaded');assert.equal(draft.coverAssetId,'photo');assert.deepEqual(draft.sources,['doc','photo']);assert.equal(draft.sourceSnapshots.some(s=>s.id===draft.brandLogo.assetId),false);
  logoFilename=store.get('material',draft.brandLogo.assetId,sourceLibrary).filename;
  const logo=await request(`/drafts/${draft.id}/brand-logo`);assert.equal(logo.status,200);assert.match(logo.headers.get('content-type'),/image\/jpeg/);
  const exported=await request(`/drafts/${draft.id}/export`);assert.equal(exported.status,200);const html=await exported.text();assert.match(html,/产品品牌/);assert.match(html,/Apple Logo/);assert.match(html,/data:image\/jpeg;base64,/);
  assert.equal((await request(`/materials/${draft.brandLogo.assetId}`,'DELETE')).status,409);
  await request('/material-libraries','POST',{name:'另一素材库'});
  assert.equal((await request(`/drafts/${draft.id}/brand-logo`)).status,200);
  assert.equal((await request(`/drafts/${draft.id}/brand-logo`,'GET',null,'token-b')).status,404);
  revokeOnRead=true;assert.equal((await request(`/drafts/${draft.id}/brand-logo`)).status,403);
 }finally{await new Promise(r=>server.close(r));await new Promise(r=>upstream.close(r));store.close();}
});
