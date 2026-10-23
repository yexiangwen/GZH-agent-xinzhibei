import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import http from 'node:http';
import { createHmac } from 'node:crypto';
import { createStore } from '../server/store.mjs';
import { createApp } from '../server/app.mjs';

async function fixture(options={}){
 const store=createStore(':memory:'),files=new Map();
 const image=await sharp({create:{width:60,height:50,channels:3,background:'#ba8'}}).jpeg().toBuffer();
 const page={pageid:42,title:'File:Moon.jpg',imageinfo:[{url:'https://upload.wikimedia.org/wikipedia/commons/a/ab/Moon.jpg',descriptionurl:'https://commons.wikimedia.org/wiki/File:Moon.jpg',mime:'image/jpeg',width:600,height:500,extmetadata:{LicenseShortName:{value:'CC0'},LicenseUrl:{value:'https://creativecommons.org/publicdomain/zero/1.0/'},Copyrighted:{value:'False'},ImageDescription:{value:'Full moon'}}}]};
 let networkCalls=0;
 const app=createApp({mode:'demo',secret:'test-only',origin:'http://127.0.0.1',...options.model,storage:{save:async(k,b)=>{files.set(k,b);return k;},read:async k=>{if(!files.has(k))throw new Error('missing');return files.get(k);},remove:async k=>files.delete(k)},onlineImageTransport:async url=>{networkCalls++;await options.beforeRequest?.(url);return new URL(url).hostname==='commons.wikimedia.org'?{buffer:Buffer.from(JSON.stringify({query:{pages:[page]}}))}:{buffer:image,headers:{'content-type':'image/jpeg'}};}},store);
 const classificationJobs=[];app.locals.classifier.enqueue=(workspace,id)=>classificationJobs.push({workspace,id});
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const base=`http://127.0.0.1:${server.address().port}`,login=await fetch(base+'/api/auth/demo',{method:'POST'}),cookie=login.headers.get('set-cookie').split(';')[0];
 const draft={id:'d',prompt:'产品加入中秋元素',title:'产品和团圆',digest:'来自产品资料',sections:[{heading:'赏月',text:'中秋赏月，与家人团圆。',imageId:null}],coverAssetId:null,sources:[],missingFacts:[],reviewNotes:['原有审核项'],createdAt:'2026-10-15T00:00:00Z',materialWorkspace:'demo-workspace',status:'local'};
 store.put('draft','d','demo-workspace',draft);
 return {store,files,draft,base,classificationJobs,calls:()=>networkCalls,request:(path,method='GET',body)=>fetch(base+path,{method,headers:{cookie,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),close:async()=>{await new Promise(r=>{server.close(r);server.closeAllConnections();});store.close();}};
}
test('network candidates remain transient; only explicit choice imports and changes one image slot',async()=>{
 const f=await fixture();try{
  const response=await f.request('/api/drafts/d/online-images/search','POST',{slot:'section',sectionIndex:0,q:'中秋月亮',revision:f.draft.createdAt});assert.equal(response.status,200);
  const result=await response.json();assert.equal(result.assets.length,1);assert.equal(f.store.list('material','demo-workspace').length,0);
  assert.equal((await f.request(result.assets[0].url)).status,200);
  const bad=await f.request('/api/drafts/d/online-images/apply','POST',{candidateToken:result.assets[0].token,revision:'stale',slot:'section',sectionIndex:0});assert.equal(bad.status,409);
  const applied=await f.request('/api/drafts/d/online-images/apply','POST',{candidateToken:result.assets[0].token,revision:f.draft.createdAt,slot:'section',sectionIndex:0});assert.equal(applied.status,200);
  const saved=await applied.json();assert.equal(saved.sections[0].text,f.draft.sections[0].text);assert.deepEqual(saved.reviewNotes,f.draft.reviewNotes);assert.ok(saved.sections[0].imageId);
  const material=f.store.list('material','demo-workspace')[0];assert.equal(material.provenance.usageRole,'illustration');assert.equal(material.capturedAt,null);assert.equal(f.files.size,1);
  const again=await f.request('/api/drafts/d/online-images/apply','POST',{candidateToken:result.assets[0].token,revision:saved.updatedAt,slot:'section',sectionIndex:0});assert.equal(again.status,409);assert.equal(f.store.list('material','demo-workspace').length,1);
 }finally{await f.close();}
});

test('async stale draft or expired authentication cannot leave an imported image behind',async()=>{
 for(const logout of [false,true]){
  let f;
  f=await fixture({beforeRequest:async url=>{if(new URL(url).searchParams.has('pageids')){if(logout)f.store.db.prepare('DELETE FROM sessions').run();else f.store.put('draft','d','demo-workspace',{...f.draft,title:'已修改',updatedAt:'later'});}}});
  try{
   const result=await (await f.request('/api/drafts/d/online-images/search','POST',{slot:'section',sectionIndex:0,q:'中秋',revision:f.draft.createdAt})).json();
   const applied=await f.request('/api/drafts/d/online-images/apply','POST',{candidateToken:result.assets[0].token,revision:f.draft.createdAt,slot:'section',sectionIndex:0});
   assert.equal(applied.status,logout?401:409);assert.equal(f.files.size,0);assert.equal(f.store.list('material','demo-workspace').length,0);
  }finally{await f.close();}
 }
});

test('automatic matching appends only a naturally related illustration and never auto-syncs',async()=>{
 let modelCalls=0;
 const model=http.createServer(async(req,res)=>{let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw);modelCalls++;
  const result=body.model==='vision'?{placements:[{sectionIndex:1,candidateId:'42',relation:'direct',visibleSummary:'中秋夜空中的圆月',reason:'圆月画面直接承接本段的赏月与团圆场景'}]}:{title:'产品与团圆',digest:'五种配色',coverAssetId:null,sections:[{heading:'产品',text:'产品提供五种配色。',imageId:null},{heading:'中秋',text:'中秋赏月，与家人团圆。',imageId:null}],sources:['record'],missingFacts:[],visualNeeds:[{sectionIndex:1,theme:'mid-autumn'}]};
  res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(result)}}]}));
 });
 await new Promise(r=>model.listen(0,'127.0.0.1',r));
 const f=await fixture({model:{aiKey:'fake',aiBase:`http://127.0.0.1:${model.address().port}/v1`,aiModel:'writing',visionModel:'vision'}});
 try{
  f.store.put('material','record','demo-workspace',{id:'record',kind:'document',name:'产品说明.md',text:'产品提供五种配色。'});
  const response=await f.request('/api/generate','POST',{prompt:'按上传产品资料写介绍，加入中秋元素图片',assetIds:['record'],useOnlineImages:true,autoSync:true});
  assert.equal(response.status,201);const draft=await response.json();
  assert.equal(draft.status,'local');assert.equal(draft.sections[0].text,'产品提供五种配色。');assert.equal(draft.sections[0].imageId,null);assert.ok(draft.sections[1].imageId,JSON.stringify(draft.onlineImageReview));
  assert.equal(draft.onlineImageReview.placedCount,1);assert.equal(f.store.list('material','demo-workspace').filter(a=>a.kind==='image').length,1);assert.ok(modelCalls>=2);assert.equal(f.classificationJobs.length,1);
 }finally{await f.close();await new Promise(r=>{model.close(r);model.closeAllConnections();});}
});
test('no query on typing or unsupported/private query, and revision/status are checked before network',async()=>{
 const f=await fixture();try{
  for(const q of ['订单编号123456789','A19内部研发参数']){const response=await f.request('/api/drafts/d/online-images/search','POST',{slot:'section',sectionIndex:0,q,revision:f.draft.createdAt});assert.equal(response.status,422);}
  assert.equal(f.calls(),0);
  f.store.put('draft','d','demo-workspace',{...f.draft,status:'syncing'});
  const response=await f.request('/api/drafts/d/online-images/search','POST',{slot:'section',sectionIndex:0,q:'月亮',revision:f.draft.createdAt});assert.equal(response.status,409);assert.equal(f.calls(),0);
 }finally{await f.close();}
});
test('concurrent confirmation of a synced article creates only one local copy',async()=>{
 const f=await fixture();try{
  f.store.put('draft','d','demo-workspace',{...f.draft,status:'synced',mediaId:'original-wechat-id'});
  const result=await (await f.request('/api/drafts/d/online-images/search','POST',{slot:'section',sectionIndex:0,q:'中秋',revision:f.draft.createdAt})).json();
  const body={candidateToken:result.assets[0].token,revision:f.draft.createdAt,slot:'section',sectionIndex:0};
  const results=await Promise.all([f.request('/api/drafts/d/online-images/apply','POST',body),f.request('/api/drafts/d/online-images/apply','POST',body)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);assert.equal(f.store.list('draft','demo-workspace').length,2);
  assert.equal(f.store.get('draft','d','demo-workspace').mediaId,'original-wechat-id');assert.equal(f.files.size,1);
 }finally{await f.close();}
});
test('source download outages are reported as unavailable instead of an empty matching result',async()=>{
 const f=await fixture({beforeRequest:async url=>{if(new URL(url).hostname==='upload.wikimedia.org')throw new Error('simulated download timeout');}});
 try{const result=await f.request('/api/drafts/d/online-images/search','POST',{slot:'section',sectionIndex:0,q:'中秋',revision:f.draft.createdAt});assert.equal(result.status,502);assert.match((await result.json()).error,/下载|连接/);assert.equal(f.files.size,0);}finally{await f.close();}
});
test('simultaneous imports from two drafts reuse one source at the material capacity boundary',async()=>{
 const f=await fixture();try{
  for(let i=0;i<199;i++)f.store.put('material',`doc-${i}`,'demo-workspace',{id:`doc-${i}`,kind:'document',size:1});
  f.store.put('draft','d2','demo-workspace',{...f.draft,id:'d2'});
  const tokens=[];
  for(const id of ['d','d2'])tokens.push((await (await f.request(`/api/drafts/${id}/online-images/search`,'POST',{slot:'section',sectionIndex:0,q:'中秋',revision:f.draft.createdAt})).json()).assets[0].token);
  const results=await Promise.all(['d','d2'].map((id,i)=>f.request(`/api/drafts/${id}/online-images/apply`,'POST',{slot:'section',sectionIndex:0,revision:f.draft.createdAt,candidateToken:tokens[i]})));
  assert.deepEqual(results.map(r=>r.status),[200,200]);assert.equal(f.store.list('material','demo-workspace').length,200);assert.equal(f.files.size,1);
 }finally{await f.close();}
});
test('candidate previews and imports are bound to the requesting account',async()=>{
 const f=await fixture();try{
  const result=await (await f.request('/api/drafts/d/online-images/search','POST',{slot:'section',sectionIndex:0,q:'中秋',revision:f.draft.createdAt})).json();
  const token='isolated-other-account';
  f.store.db.prepare('INSERT INTO users(email,workspace) VALUES(?,?)').run('other@example.test','other-workspace');
  f.store.db.prepare('INSERT INTO sessions(hash,email,workspace,expires) VALUES(?,?,?,?)').run(createHmac('sha256','test-only').update(token).digest('hex'),'other@example.test','other-workspace',Date.now()+60000);
  const headers={cookie:`studio_session=${token}`,'Content-Type':'application/json'};
  assert.equal((await fetch(f.base+result.assets[0].url,{headers})).status,409);
  const applied=await fetch(f.base+'/api/drafts/d/online-images/apply',{method:'POST',headers,body:JSON.stringify({candidateToken:result.assets[0].token,slot:'section',sectionIndex:0,revision:f.draft.createdAt})});
  assert.equal(applied.status,409);assert.equal(f.files.size,0);assert.equal(f.store.list('material','other-workspace').length,0);
 }finally{await f.close();}
});
test('rolling back an import preserves a shared image already referenced by another draft',async()=>{
 let f,changed=false;const repository={get:async(id,w)=>{const a=f.store.get('material',id,w);if(a?.provenance&&!changed){changed=true;f.store.put('draft','other',w,{...f.draft,id:'other',sources:[id],sections:[{...f.draft.sections[0],imageId:id}]});f.store.put('draft','d',w,{...f.draft,updatedAt:'changed'});}return a;},list:async w=>f.store.list('material',w),put:async(id,w,a)=>f.store.put('material',id,w,a),remove:async(id,w)=>f.store.remove('material',id,w)};
 f=await fixture({model:{materialStore:repository}});try{const found=await(await f.request('/api/drafts/d/online-images/search','POST',{slot:'section',sectionIndex:0,q:'中秋',revision:f.draft.createdAt})).json();const r=await f.request('/api/drafts/d/online-images/apply','POST',{candidateToken:found.assets[0].token,revision:f.draft.createdAt,slot:'section',sectionIndex:0});assert.equal(r.status,409);const other=f.store.get('draft','other','demo-workspace');assert.ok(f.store.get('material',other.sources[0],'demo-workspace'),'referenced shared import must survive rollback');assert.equal(f.files.size,1);}finally{await f.close();}
});
