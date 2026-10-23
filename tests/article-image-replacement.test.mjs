import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.mjs';
import { createStore } from '../server/store.mjs';
import sharp from 'sharp';

async function fixture(){
 const store=createStore(':memory:');
 let beforeList=()=>{},assetLibrary='demo-workspace';
 const codes=new Map(),mail={read:()=>({configured:true}),send:async(email,code)=>codes.set(email,code),sendMessage:async()=>{}};
 const assets=[
  ['cover','abc'],['body','def'],['next','ghi'],['duplicate','def'],['wrong-year','jkl'],['unknown-time','mno'],['unrelated','pqr']
 ].map(([id,contentHash])=>({id,contentHash,filename:id+'.jpg',kind:'image',name:id+'.jpg',capturedAt:id==='wrong-year'?'2024-12-05':id==='unknown-time'?null:'2025-12-05',createdAt:'2025-12-05',classification:{topicPath:[id==='unrelated'?'产品':'志愿者日'],tags:[id==='next'?'合影':'服务']}}));
 assets.push({id:'document',kind:'document',name:'方案.md',text:'真实资料'});
 const materialStore={list:async library=>{await beforeList();return library===assetLibrary?structuredClone(assets):[];},get:async(id,library)=>library===assetLibrary?structuredClone(assets.find(a=>a.id===id)):null};
 const bytes=await sharp({create:{width:8,height:8,channels:3,background:'#69854f'}}).jpeg().toBuffer();
 // Fixture fingerprints distinguish solid test files; duplicate detection is
 // exercised separately by contentHash and the real-image test below.
 assets.filter(a=>a.kind==='image').forEach(a=>a.visualFingerprint={sha256:a.contentHash,contrast:0});
 let beforeRead=()=>bytes;
 const app=createApp({mode:'demo',secret:'test',origin:'http://localhost:4173',storage:{read:async key=>beforeRead(key)},materialStore,mail},store);
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const url=`http://127.0.0.1:${server.address().port}`;
 const cookie=(await fetch(url+'/api/auth/demo',{method:'POST'})).headers.get('set-cookie').split(';')[0];
 const original={id:'draft',title:'志愿者日记录',digest:'真实活动摘要',prompt:'2025年志愿者日活动，800字',coverAssetId:'cover',sections:[{heading:'现场服务',text:'已核实的服务记录。',imageId:'body'},{heading:'结束',text:'原文不变。',imageId:null}],sources:['cover','body','document'],sourceSnapshots:[{id:'document',text:'真实资料'}],missingFacts:['地点待核实'],createdAt:'2026-10-10T00:00:00.000Z',status:'local',materialWorkspace:'demo-workspace',imageSelection:{placedCount:2,targetCount:6}};
 store.put('draft','draft','demo-workspace',original);
 const request=(route,body)=>fetch(url+route,{method:body?'PATCH':'GET',headers:{cookie,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 const replace=(changes={})=>request('/api/drafts/draft/image',{slot:'cover',assetId:'next',revision:original.createdAt,...changes});
 return {store,assets,original,url,cookie,request,replace,codes,setLibrary:id=>assetLibrary=id,beforeList:fn=>beforeList=fn,beforeRead:fn=>beforeRead=fn,close:async()=>{await new Promise(r=>server.close(r));store.close();}};
}

test('replacement saves only the chosen slot, retains facts and persists in draft history',async()=>{
 const f=await fixture();try{
  const response=await f.replace();assert.equal(response.status,200,await response.clone().text());const saved=await response.json();
  assert.equal(saved.coverAssetId,'next');assert.deepEqual(saved.sections,f.original.sections);assert.equal(saved.title,f.original.title);assert.equal(saved.digest,f.original.digest);assert.deepEqual(saved.missingFacts,f.original.missingFacts);
  assert.ok(saved.sources.includes('document'));assert.ok(saved.sources.includes('next'));assert.ok(saved.sourceSnapshots.some(s=>s.id==='next'));assert.equal(saved.imageSelection.placedCount,2);assert.equal(saved.imageReview.status,'manual');
  assert.ok(saved.updatedAt>f.original.createdAt);assert.deepEqual(f.store.get('draft','draft','demo-workspace'),saved);
  assert.equal((await f.replace()).status,409);
  const body=await f.replace({slot:'section',sectionIndex:1,assetId:'cover',revision:saved.updatedAt});assert.equal(body.status,200);const changed=await body.json();assert.equal(changed.sections[1].imageId,'cover');assert.equal(changed.coverAssetId,'next');assert.equal(changed.sections[1].text,f.original.sections[1].text);
 }finally{await f.close();}
});

const replacementLogos=()=>[
 {id:'uploaded-logo',name:'Apple Logo.jpg'},
 {id:'managed-logo',name:'brand-image.jpg',provenance:{usageRole:'brand-logo'}},
].map(asset=>({...asset,kind:'image',filename:asset.id+'.jpg',contentHash:asset.id,capturedAt:'2025-12-05',classification:{status:'confirmed',topicPath:['志愿者日'],tags:[]},visualFingerprint:{sha256:asset.id,contrast:0}}));

test('replacement candidates exclude uploaded and app-managed logos even in the same topic and image date',async()=>{
 const f=await fixture();try{
  f.assets.push(...replacementLogos());
  const response=await f.request('/api/drafts/draft/image-candidates?slot=cover');assert.equal(response.status,200);
  const candidates=(await response.json()).assets;
  assert.ok(candidates.some(asset=>asset.id==='next'));
  assert.ok(!candidates.some(asset=>['uploaded-logo','managed-logo'].includes(asset.id)));
 }finally{await f.close();}
});

for(const slot of [{slot:'cover'},{slot:'section',sectionIndex:0}])test(`saving a ${slot.slot} replacement rejects logo assets from the same topic and leaves the draft intact`,async()=>{
 const f=await fixture();try{
  f.assets.push(...replacementLogos());
  for(const assetId of ['uploaded-logo','managed-logo']){
   const response=await f.replace({...slot,assetId});
   assert.equal(response.status,422,assetId);
   assert.deepEqual(f.store.get('draft','draft','demo-workspace'),f.original);
  }
 }finally{await f.close();}
});

test('candidate search and save preserve topic and capture-time boundaries and reject reused pictures',async()=>{
 const f=await fixture();try{
  const response=await f.request('/api/drafts/draft/image-candidates?slot=cover');assert.equal(response.status,200);const result=await response.json();
  assert.deepEqual(new Set(result.assets.map(a=>a.id)),new Set(['cover','body','next','duplicate']));assert.equal(result.assets.find(a=>a.id==='cover').replacementReason,'当前配图');assert.match(result.assets.find(a=>a.id==='duplicate').replacementReason,/相似|重复/);
  const search=await (await f.request('/api/drafts/draft/image-candidates?slot=cover&q=合照')).json();assert.deepEqual(search.assets.map(a=>a.id),['next']);
  for(const assetId of ['body','duplicate','wrong-year','unknown-time','unrelated','document','private'])assert.equal((await f.replace({assetId})).status,422,assetId);
  for(const changes of [{slot:'invalid'},{slot:'section',sectionIndex:-1},{slot:'section',sectionIndex:'0'},{slot:'section',sectionIndex:8}])assert.equal((await f.replace(changes)).status,422);
  assert.equal((await f.request('/api/drafts/draft/image-candidates?slot=section&sectionIndex=bad')).status,422);
  assert.equal((await fetch(f.url+'/api/drafts/draft/image-candidates?slot=cover')).status,401);
  f.store.put('draft','private','foreign',{...f.original,materialWorkspace:'foreign'});assert.equal((await f.request('/api/drafts/private/image',{slot:'cover',assetId:'next',revision:f.original.createdAt})).status,404);
  f.store.put('draft','draft','demo-workspace',{...f.original,materialWorkspace:'foreign'});assert.equal((await f.replace()).status,404);
 }finally{await f.close();}
});

test('synced replacements clone locally and pending sync states cannot be edited',async()=>{
 const f=await fixture();try{
  const synced={...f.original,status:'synced',mediaId:'wechat-record',syncedAt:'2026-10-10'};f.store.put('draft','draft','demo-workspace',synced);
  const response=await f.replace();assert.equal(response.status,201);const copy=await response.json();assert.notEqual(copy.id,'draft');assert.equal(copy.parentId,'draft');assert.equal(copy.status,'local');assert.equal(copy.mediaId,undefined);assert.deepEqual(f.store.get('draft','draft','demo-workspace'),synced);
  for(const status of ['syncing','uncertain']){f.store.put('draft','draft','demo-workspace',{...synced,status});assert.equal((await f.replace()).status,409);}
 }finally{await f.close();}
});

test('replacement rechecks revision and sync state after asynchronous material reads',async()=>{
 const f=await fixture();try{
  let changed;
  f.beforeList(()=>{changed={...f.original,title:'同时保存的新标题',updatedAt:'2026-10-10T00:00:01.000Z'};f.store.put('draft','draft','demo-workspace',changed);});
  assert.equal((await f.replace()).status,409);assert.deepEqual(f.store.get('draft','draft','demo-workspace'),changed);
  f.store.put('draft','draft','demo-workspace',f.original);
  f.beforeList(()=>f.store.put('draft','draft','demo-workspace',{...f.original,status:'syncing'}));assert.equal((await f.replace()).status,409);assert.equal(f.store.get('draft','draft','demo-workspace').status,'syncing');
 }finally{await f.close();}
});

test('visually similar files with different IDs and hashes are rejected without reclassification',async()=>{
 const f=await fixture();try{
  const pixels=Buffer.alloc(120*80*3);for(let y=0;y<80;y++)for(let x=0;x<120;x++)for(let c=0;c<3;c++)pixels[(y*120+x)*3+c]=Math.round(120+65*Math.sin(x/13)+45*Math.cos(y/16));
  const original=await sharp(pixels,{raw:{width:120,height:80,channels:3}}).jpeg().toBuffer(),variant=await sharp(original).resize(100,70).jpeg({quality:75}).toBuffer();
  for(const id of ['body','next'])delete f.assets.find(a=>a.id===id).visualFingerprint;
  const unchanged=structuredClone(f.assets);
  f.beforeRead(key=>key==='next.jpg'?variant:original);
  assert.equal((await f.replace()).status,422);assert.deepEqual(f.assets,unchanged);assert.deepEqual(f.store.get('draft','draft','demo-workspace'),f.original);
 }finally{await f.close();}
});

test('missing selected files and materials changed during I/O cannot overwrite a draft',async()=>{
 const f=await fixture();try{
  f.beforeRead(()=>{throw Error('gone');});assert.equal((await f.replace()).status,422);
  f.beforeRead(()=>{f.assets.find(a=>a.id==='next').capturedAt='2024-12-05';return Buffer.from('fixture');});assert.equal((await f.replace()).status,409);
  assert.deepEqual(f.store.get('draft','draft','demo-workspace'),f.original);
 }finally{await f.close();}
});

test('relative years refer to draft creation year rather than the date a saved draft is reopened',async()=>{
 const f=await fixture();try{
  f.store.put('draft','draft','demo-workspace',{...f.original,prompt:'去年志愿者日记录',createdAt:'2025-10-10T00:00:00.000Z'});
  const result=await (await f.request('/api/drafts/draft/image-candidates?slot=cover')).json();assert.deepEqual(result.assets.map(a=>a.id),['wrong-year']);
 }finally{await f.close();}
});

test('shared-library replacements follow draft provenance and recheck membership after I/O',async()=>{
 const f=await fixture();try{
  const email='editor@example.com';
  const post=(route,body,cookie)=>fetch(f.url+route,{method:'POST',headers:{'Content-Type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(body)});
  assert.equal((await post('/api/auth/code',{email})).status,200);
  const login=await post('/api/auth/verify',{email,code:f.codes.get(email)}),cookie=login.headers.get('set-cookie').split(';')[0],user=await login.json();
  const shared=await (await post('/api/material-libraries',{name:'共享志愿者库'},cookie)).json();f.setLibrary(shared.activeId);
  const draft={...f.original,id:'shared-draft',materialWorkspace:shared.activeId};f.store.put('draft',draft.id,user.workspace,draft);
  const replace=()=>fetch(f.url+`/api/drafts/${draft.id}/image`,{method:'PATCH',headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify({slot:'cover',assetId:'next',revision:draft.createdAt})});
  assert.equal((await post(`/api/material-libraries/${user.workspace}/activate`,{},cookie)).status,200);assert.equal((await replace()).status,409);
  assert.equal((await post(`/api/material-libraries/${shared.activeId}/activate`,{},cookie)).status,200);
  f.beforeList(()=>f.store.db.prepare('DELETE FROM material_library_members WHERE library_id=? AND email=?').run(shared.activeId,email));
  assert.equal((await replace()).status,404);assert.deepEqual(f.store.get('draft',draft.id,user.workspace),draft);
 }finally{await f.close();}
});

test('synced replacement copies retain the original relative-time anchor on later replacements',async()=>{
 const f=await fixture();try{
  const original={...f.original,status:'synced',createdAt:'2025-10-10T00:00:00.000Z',prompt:'去年志愿者日记录'};
  f.store.put('draft','draft','demo-workspace',original);
  const response=await f.replace({assetId:'wrong-year',revision:original.createdAt});assert.equal(response.status,201);const copy=await response.json();
  const result=await (await f.request(`/api/drafts/${copy.id}/image-candidates?slot=cover`)).json();assert.deepEqual(result.assets.map(a=>a.id),['wrong-year']);
 }finally{await f.close();}
});

test('an already referenced replacement retains its original evidence snapshot',async()=>{
 const f=await fixture();try{
  const evidence={id:'next',name:'原参考图',description:'生成时核实的说明',visibleEvidence:{summary:'可见合影场景',relevance:'match'},text:'原资料'};
  f.store.put('draft','draft','demo-workspace',{...f.original,sources:[...f.original.sources,'next'],sourceSnapshots:[...f.original.sourceSnapshots,evidence]});
  const response=await f.replace();assert.equal(response.status,200);const saved=await response.json();assert.deepEqual(saved.sourceSnapshots.find(a=>a.id==='next'),evidence);
 }finally{await f.close();}
});

test('a missing original image can be replaced while existing fact references are retained',async()=>{
 const f=await fixture();try{
  f.assets.splice(f.assets.findIndex(a=>a.id==='cover'),1);
  f.store.put('draft','draft','demo-workspace',{...f.original,matchedTopicPath:['志愿者日']});
  const response=await f.replace();assert.equal(response.status,200);const saved=await response.json();assert.equal(saved.coverAssetId,'next');assert.ok(saved.sources.includes('cover'));assert.deepEqual(saved.sections,f.original.sections);
 }finally{await f.close();}
});
