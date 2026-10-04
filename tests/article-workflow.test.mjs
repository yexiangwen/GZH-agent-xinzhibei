import test from 'node:test';
import assert from 'node:assert/strict';
import * as workflow from '../server/article-workflow.mjs';
import { renderArticle,inspectArticle } from '../server/domain.mjs';
import http from 'node:http';
import { createHmac } from 'node:crypto';
import { createApp } from '../server/app.mjs';
import { createStore } from '../server/store.mjs';

const materials=[{id:'facts',kind:'document',name:'Wencup 产品说明',text:'Wencup 保温杯，容量 500mL'},{id:'cup',kind:'image',name:'杯子',classification:{topicPath:['产品','Wencup'],status:'confirmed'}},{id:'other',kind:'document',name:'其他产品',text:'其他杯子'}];
test('free fiction writing does not retrieve or transmit workspace materials',async()=>{
 const result=await workflow.retrieveArticleMaterials({},'写一篇爽文，100字',materials,async()=>{throw new Error('must not transmit library');});
 assert.deepEqual(result.assets,[]);assert.equal(result.product,'');
});
test('retrieval sends library facts to the configured model and returns only selected records',async()=>{
 assert.equal(typeof workflow.retrieveArticleMaterials,'function');
 const result=await workflow.retrieveArticleMaterials({},'推广 Wencup',materials,async(config,messages)=>{
  assert.match(messages[1].content,/500mL/);
  return {product:'Wencup',assetIds:['facts','cup'],clarification:''};
 });
 assert.deepEqual(result.assets.map(a=>a.id),['facts','cup']);
});
test('ambiguous product asks for clarification before generation',async()=>{
 assert.equal(typeof workflow.retrieveArticleMaterials,'function');
 await assert.rejects(()=>workflow.retrieveArticleMaterials({},'推广杯子',materials,async()=>({product:'',assetIds:[],clarification:'请选择 Wencup 或其他杯子'})),/请选择 Wencup/);
});
test('retrieval rejects fabricated material references',async()=>{
 assert.equal(typeof workflow.retrieveArticleMaterials,'function');
 await assert.rejects(()=>workflow.retrieveArticleMaterials({},'推广',materials,async()=>({product:'杯子',assetIds:['foreign'],clarification:''})),/素材/);
});
test('company settings reject unsafe shop URLs and non-image branding assets',()=>{
 assert.equal(typeof workflow.validateCompanyProfile,'function');
 assert.throws(()=>workflow.validateCompanyProfile({shopUrl:'javascript:alert(1)'},materials),/链接/);
 assert.throws(()=>workflow.validateCompanyProfile({logoAssetId:'facts'},materials),/图片/);
});
test('article rendering includes snapshotted company logo, QR and escaped sales details',()=>{
 const html=renderArticle({title:'杯子',sections:[{heading:'产品',text:'500mL'}],company:{name:'Wencup',logoAssetId:'logo',qrAssetId:'qr',shopUrl:'https://example.com/shop',salesContact:'张先生 <script>'}},{logo:'https://example.com/logo.jpg',qr:'https://example.com/qr.jpg'});
 assert.match(html,/logo.jpg/);assert.match(html,/qr.jpg/);assert.match(html,/href="https:\/\/example.com\/shop"/);assert.match(html,/张先生 &lt;script&gt;/);
 assert.match(html,/max-width:160px/);assert.match(html,/max-width:180px/);
});
test('company sales claims are checked along with the article before sync',()=>{
 const risks=inspectArticle({title:'产品',digest:'说明',sections:[{heading:'',text:'普通正文'}],company:{name:'公司',salesContact:'全网第一，永久有效'}});
 assert.ok(risks.some(r=>r.code==='absolute'&&r.location==='销售联系方式'));
 assert.ok(risks.some(r=>r.code==='medical'));
});

test('Wencup planning and generation use supplied facts, reviewed images and a stable company snapshot',async()=>{
 const requests=[];
 const model=http.createServer(async(req,res)=>{
  let raw='';for await(const c of req)raw+=c;
  const body=JSON.parse(raw);requests.push(body);
  const planning=body.messages[0].content.includes('资料检索');
  const result=planning?{product:'Wencup 500mL 保温杯',assetIds:['facts','cup'],clarification:''}:{title:'Wencup，把温暖带在身边',digest:'来自产品说明的 500mL 保温杯介绍。',coverAssetId:'cup',sections:[{heading:'日常随行',text:'Wencup 保温杯，容量 500mL。',imageId:null}],sources:['facts','cup'],missingFacts:[]};
  res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(result)}}]}));
 });
 await new Promise(r=>model.listen(0,'127.0.0.1',r));
 const store=createStore(':memory:'),app=createApp({mode:'demo',secret:'test',origin:'http://localhost:4173',aiKey:'test',aiBase:`http://127.0.0.1:${model.address().port}`,aiModel:'configured-model'},store),server=app.listen(0,'127.0.0.1');
 await new Promise(r=>server.once('listening',r));const url=`http://127.0.0.1:${server.address().port}`;
 const login=await fetch(url+'/api/auth/demo',{method:'POST'}),cookie=login.headers.get('set-cookie').split(';')[0];
 const user=(await (await fetch(url+'/api/bootstrap',{headers:{cookie}})).json()).user;
 const call=async(route,body,method='POST',session=cookie)=>{const r=await fetch(url+'/api'+route,{method,headers:{cookie:session,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json()};};
 try{
  for(const a of materials)store.put('material',a.id,user.workspace,a);
  const profile={name:'Wencup',logoAssetId:'cup',qrAssetId:'cup',shopUrl:'https://example.com/wencup',salesContact:'已确认销售联系人'};
  assert.equal((await call('/company-profile',profile,'PUT')).status,200);
  store.db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(createHmac('sha256','test').update('other-token').digest('hex'),'other@example.com','other-workspace',Date.now()+60000);
  assert.deepEqual((await call('/company-profile',null,'GET','studio_session=other-token')).data,{});
  assert.equal((await call('/company-profile',{logoAssetId:'cup'},'PUT','studio_session=other-token')).status,422);
  const plan=await call('/article-plan',{prompt:'推广 Wencup 保温杯'});assert.equal(plan.status,200);
  assert.deepEqual(plan.data.assets.map(a=>a.id),['facts','cup']);
  assert.equal((await call('/generate',{prompt:'不同产品',planId:plan.data.planId,assetIds:['facts','cup']})).status,409);
  const generated=await call('/generate',{prompt:'推广 Wencup 保温杯',planId:plan.data.planId,assetIds:['facts','cup'],autoSync:false});
  assert.equal(generated.status,201);assert.equal(generated.data.product,'Wencup 500mL 保温杯');assert.match(generated.data.sections[0].text,/500mL/);
  assert.equal(requests.length,2);assert.equal(requests[1].model,'configured-model');assert.match(requests[1].messages[1].content,/500mL/);
  await call('/company-profile',{...profile,salesContact:'修改后的联系人'},'PUT');
  assert.equal(store.get('draft',generated.data.id,user.workspace).company.salesContact,'已确认销售联系人');
  const edited=await call('/drafts/'+generated.data.id,{revision:generated.data.createdAt,title:'新标题',digest:generated.data.digest,sections:generated.data.sections},'PATCH');
  assert.equal(edited.status,200);assert.equal(edited.data.company.salesContact,'已确认销售联系人');
 }finally{await new Promise(r=>server.close(r));await new Promise(r=>model.close(r));store.close();}
});
