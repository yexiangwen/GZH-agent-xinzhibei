import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { generateArticle } from '../server/providers.mjs';
import { inspectArticle,parseArticle,renderArticle } from '../server/domain.mjs';
import { createApp } from '../server/app.mjs';
import { createStore } from '../server/store.mjs';

const assets=[{id:'product',kind:'document',name:'产品资料.md',text:'iPhone 17 有五种配色。'}];
const clean=()=>({title:'日常里的新选择',digest:'从配色认识产品',coverAssetId:null,sections:[{heading:'配色选择',text:'iPhone 17 有五种配色。',imageId:null}],sources:['product'],missingFacts:[]});
async function writer(responses,run){
 const calls=[];
 const server=http.createServer(async(req,res)=>{
  let raw='';for await(const chunk of req)raw+=chunk;
  calls.push(JSON.parse(raw));
  res.setHeader('Content-Type','application/json');
  res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(responses[Math.min(calls.length-1,responses.length-1)])}}]}));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{await run({aiKey:'test-only',aiBase:`http://127.0.0.1:${server.address().port}/v1`,aiModel:'test'},calls);}
 finally{await new Promise(r=>{server.close(r);server.closeAllConnections();});}
}

test('moves model editorial disclosures to review outside article text and retains missing facts',async()=>{
 const polluted=clean();polluted.sections[0].text+='本次资料没有收录机身重量与厚度，手感方面不凭图片去猜。';polluted.missingFacts=['活动地点'];
 await writer([polluted,clean()],async(config,calls)=>{
  const result=await generateArticle(config,{prompt:'写产品介绍',assets});
  assert.equal(calls.length,2);
  assert.equal(result.sections[0].text,clean().sections[0].text);
  assert.ok(result.missingFacts.includes('活动地点'));
  assert.ok(result.reviewNotes.some(n=>n.includes('机身重量与厚度')));
  assert.ok(inspectArticle(result).some(r=>r.code==='review-note'&&r.location==='待审核'));
  assert.doesNotMatch(renderArticle(result),/资料没有收录|待审核/);
 });
});

test('does not save repeated editorial placeholders or silently invent content when repair fails',async()=>{
 for(const text of ['资料不足，待补充。','续航、重量这些资料中没有的数据，本文没有给出结论。','【待审核：机身重量】','该产品相关资料暂缺，无法介绍。','由于资料不足，暂时无法介绍机身重量。','机身重量待审核，确认后补充。']){
  const polluted=clean();polluted.sections[0].text=text;
  await writer([polluted],async(config,calls)=>{
   await assert.rejects(()=>generateArticle(config,{prompt:'产品介绍',assets}),e=>e.code==='article_needs_review'&&e.status===422);
   assert.equal(calls.length,2);
  });
 }
});

test('checks headings and digest too, without treating legitimate product or historical limitations as notes',async()=>{
 const polluted=clean();polluted.digest='本次资料没有收录售价。';polluted.sections[0].heading='资料不足，待审核';
 await writer([polluted,clean()],async(config,calls)=>{
  const result=await generateArticle(config,{prompt:'介绍产品',assets});
  assert.equal(calls.length,2);assert.equal(result.digest,clean().digest);
  assert.ok(result.reviewNotes.length>=2);
 });
 const normal=clean();normal.sections[0].text='离线资料不足时，可连接已有知识库。历史资料不足是当时研究面临的局限。像素数不能单独决定成片质量。';
 await writer([normal],async(config,calls)=>{
  const result=await generateArticle(config,{prompt:'介绍产品',assets});
  assert.equal(calls.length,1);assert.equal(result.sections[0].text,normal.sections[0].text);
 });
});

test('network trends and illustration metadata are not supplied as factual research',async()=>{
 const external={id:'moon',kind:'image',name:'月亮.jpg',text:'伪造参数：续航100小时',description:'月亮插画',classification:{summary:'网上传言价格100元',tags:['月亮']},provenance:{usageRole:'illustration',provider:'commons'}};
 await writer([clean()],async(config,calls)=>{
  await generateArticle(config,{prompt:'介绍产品，加入中秋元素',assets:[...assets,external],trends:[{title:'网上说续航100小时',content:'网络参数'}]});
  const context=JSON.parse(calls[0].messages[1].content);
  assert.equal(context.materials.find(a=>a.id==='product').text,assets[0].text);
  const illustration=context.materials.find(a=>a.id==='moon');
  assert.equal(illustration.evidenceRole,'illustration');assert.equal(illustration.text,'');
  assert.equal(illustration.summary,'');assert.equal(illustration.visibleEvidence,null);
  assert.equal(context.trends,undefined);
  assert.doesNotMatch(JSON.stringify(context),/100小时|网络参数|网上传言价格/);
  assert.match(calls[0].messages[0].content,/用户上传/);
 });
});

test('review notes survive parsing and cannot disappear during a text-only edit',()=>{
 const input={...clean(),reviewNotes:['重量待核实']};
 const parsed=parseArticle(input,assets);
 assert.deepEqual(parsed.reviewNotes,['重量待核实']);
 assert.ok(inspectArticle(parsed).some(r=>r.code==='review-note'&&r.text==='重量待核实'&&r.level==='medium'));
});

test('editorial repair preserves original image slots, source references and earlier review notes',async()=>{
 const polluted={...clean(),coverAssetId:'photo',reviewNotes:['原有核查事项']};polluted.sections[0].text+='本次资料没有收录售价。';
 const repaired={...clean(),sources:[]};
 await writer([polluted,repaired],async(config)=>{
  const result=await generateArticle(config,{prompt:'介绍产品',assets:[...assets,{id:'photo',kind:'image'}]});
  assert.equal(result.coverAssetId,'photo');assert.deepEqual(result.sources,['product']);
  assert.ok(result.reviewNotes.includes('原有核查事项'));
 });
});

test('API saves review separately, preserves it through editing, and excludes it from HTML export',async()=>{
 const polluted=clean();polluted.sections[0].text+='本次资料没有收录完整存储档位。';
 await writer([polluted,clean()],async(config)=>{
  const store=createStore(':memory:');
  const app=createApp({...config,mode:'demo',secret:'isolated-test-secret',origin:'http://127.0.0.1'},store);
  const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  const base=`http://127.0.0.1:${server.address().port}`;
  try{
   const login=await fetch(base+'/api/auth/demo',{method:'POST'}),cookie=login.headers.get('set-cookie').split(';')[0];
   store.put('material','product','demo-workspace',assets[0]);
   const headers={cookie,'Content-Type':'application/json'};
   const response=await fetch(base+'/api/generate',{method:'POST',headers,body:JSON.stringify({prompt:'根据上传文档写产品介绍',assetIds:['product']})});
   assert.equal(response.status,201);const draft=await response.json();
   assert.ok(draft.reviewNotes.some(n=>n.includes('存储档位')));
   assert.ok(draft.risks.some(r=>r.code==='review-note'&&r.location==='待审核'));
   const edit=await fetch(base+`/api/drafts/${draft.id}`,{method:'PATCH',headers,body:JSON.stringify({title:draft.title,digest:draft.digest,sections:draft.sections,revision:draft.updatedAt||draft.createdAt,reviewNotes:[],missingFacts:[]})});
   assert.equal(edit.status,200);const edited=await edit.json();assert.deepEqual(edited.reviewNotes,draft.reviewNotes);
   const exported=await fetch(base+`/api/drafts/${draft.id}/export`,{headers:{cookie}});
   assert.equal(exported.status,200);const html=await exported.text();
   assert.match(html,/五种配色/);assert.doesNotMatch(html,/资料没有收录|待审核|存储档位/);
  }finally{await new Promise(r=>{server.close(r);server.closeAllConnections();});store.close();}
 });
});
