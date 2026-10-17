import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createHmac} from 'node:crypto';
import sharp from 'sharp';
import {createStore} from '../server/store.mjs';
import {createApp} from '../server/app.mjs';

test('users can confirm arbitrary uploaded logos and generate, preview and export them without builtin files',async()=>{
 const store=createStore(':memory:'),files=new Map(),secret='uploaded-logo-api-only';
 store.db.prepare('INSERT INTO users VALUES(?,?)').run('owner@example.test','account');store.db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(createHmac('sha256',secret).update('token').digest('hex'),'owner@example.test','account',Date.now()+3600000);
 const upstream=http.createServer(async(req,res)=>{for await(const _ of req){}res.setHeader('content-type','application/json');res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({title:'星河科技 X1',digest:'按上传资料介绍产品。',coverAssetId:'photo',sections:[{heading:'产品',text:'星河科技的 X1 产品。',imageId:null}],sources:['doc','photo'],missingFacts:[]})}}]}));});await new Promise(r=>upstream.listen(0,'127.0.0.1',r));
 const app=createApp({mode:'live',secret,origin:'http://127.0.0.1',aiKey:'fake',aiBase:`http://127.0.0.1:${upstream.address().port}/v1`,aiModel:'writer',visionModel:'vision',storage:{save:async(k,b)=>{files.set(k,b);return k;},read:async k=>files.get(k),remove:async k=>files.delete(k)}},store);
 app.locals.classifier.enqueue=()=>{};
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base=`http://127.0.0.1:${server.address().port}`;
 const request=(url,method='GET',body)=>fetch(base+'/api'+url,{method,headers:{'content-type':'application/json',cookie:'studio_session=token'},body:body?JSON.stringify(body):undefined});
 try{
  const library=(await(await request('/bootstrap')).json()).user.materialWorkspace;
  files.set('logo.jpg',await sharp({create:{width:80,height:80,channels:3,background:'green'}}).jpeg().toBuffer());files.set('photo.jpg',await sharp({create:{width:80,height:80,channels:3,background:'red'}}).jpeg().toBuffer());
  store.put('material','logo',library,{id:'logo',kind:'image',name:'IMG_001.png',filename:'logo.jpg',mime:'image/jpeg',description:'上传的品牌标识',classification:{status:'pending'}});
  store.put('material','photo',library,{id:'photo',kind:'image',name:'X1 产品图.jpg',filename:'photo.jpg',mime:'image/jpeg',classification:{status:'confirmed',topicPath:['星河科技']}});
  store.put('material','doc',library,{id:'doc',kind:'document',name:'说明.md',status:'ready',text:'品牌：星河科技。产品：X1。'});
  const branding={role:'logo',name:'星河科技',aliases:['Xinghe'],confidence:0.1,source:'ai'};
  const response=await request('/materials/logo','PATCH',{classification:{branding}});assert.equal(response.status,200);const mark=await response.json();assert.deepEqual(mark.classification.branding,{role:'logo',name:'星河科技',aliases:['Xinghe'],confidence:1,source:'manual'});
  for(const invalid of [{role:'unknown',name:'X'},{role:'logo',name:''},{role:'logo',name:'x'.repeat(81)},{role:'logo',name:'X',aliases:[{}]}])assert.equal((await request('/materials/logo','PATCH',{classification:{branding:invalid}})).status,422);
  const queued=await request('/materials/logo/classify','POST');assert.equal(queued.status,200);assert.equal((await queued.json()).classification.branding.source,'manual');
  const generated=await request('/generate','POST',{prompt:'按上传资料介绍星河科技 X1',assetIds:['doc','photo'],autoSync:false,useOnlineImages:false});assert.equal(generated.status,201);const draft=await generated.json();
  assert.equal(draft.brandLogo?.assetId,'logo');assert.equal(draft.brandLogo.brandName,'星河科技');assert.equal(draft.brandLogo.sourceKind,'uploaded');assert.equal(draft.coverAssetId,'photo');assert.deepEqual(draft.sources,['doc','photo']);assert.equal(draft.sourceSnapshots.some(a=>a.id==='logo'),false);assert.equal(store.list('material',library).length,3);
  assert.equal((await request(`/drafts/${draft.id}/brand-logo`)).status,200);assert.match(await(await request(`/drafts/${draft.id}/export`)).text(),/星河科技 Logo/);
 }finally{await new Promise(r=>server.close(r));await new Promise(r=>upstream.close(r));store.close();}
});
