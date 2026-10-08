import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createStore } from '../server/store.mjs';
import { createApp } from '../server/app.mjs';

test('AI search expands queries within the active library, respects dates, and never mutates records',async()=>{
 const model=http.createServer(async(req,res)=>{for await(const chunk of req){};res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({queries:['青年志愿者协会 合影']})}}]}));});
 await new Promise(resolve=>model.listen(0,'127.0.0.1',resolve));
 const dir=await mkdtemp(path.join(tmpdir(),'material-search-')),store=createStore(':memory:');
 const server=createApp({mode:'demo',secret:'test',origin:'http://127.0.0.1',uploadDir:dir,aiKey:'test',aiModel:'mock',aiBase:`http://127.0.0.1:${model.address().port}/v1`},store).listen(0,'127.0.0.1');
 await new Promise(resolve=>server.once('listening',resolve));const base=`http://127.0.0.1:${server.address().port}`;
 try{
  const login=await fetch(base+'/api/auth/demo',{method:'POST'}),cookie=login.headers.get('set-cookie').split(';')[0];
  const asset={id:'mine',kind:'image',capturedAt:'2025-12-05',classification:{topicPath:['国际志愿者日'],summary:'青年志愿者协会合影'}};
  store.put('material','mine','demo-workspace',asset);store.put('material','private','other-workspace',{...asset,id:'private'});
  store.put('material','recent','demo-workspace',{...asset,id:'recent',capturedAt:'2026-12-05'});
  const response=await fetch(base+'/api/materials/search',{method:'POST',headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify({query:'2025年青志协活动中大家站在一起的照片'})});
  assert.equal(response.status,200);const result=await response.json();
  assert.deepEqual(result.assets.map(a=>a.id),['mine']);
  assert.deepEqual(store.get('material','mine','demo-workspace'),asset);
  assert.equal((await fetch(base+'/api/materials/search',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:'合影'})})).status,401);
 }finally{await new Promise(resolve=>server.close(resolve));await new Promise(resolve=>model.close(resolve));store.close();await rm(dir,{recursive:true,force:true});}
});
