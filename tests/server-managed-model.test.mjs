import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import http from 'node:http';
import { createStore } from '../server/store.mjs';
import { createModelSettings } from '../server/model-settings.mjs';
import { createApp } from '../server/app.mjs';

const config={mode:'live',secret:'managed-test-secret',aiProvider:'deepseek',aiKey:'server-private-key',aiBase:'https://models.example/v1',aiModel:'server-writer',visionModel:'server-vision'};

test('live accounts use the server model despite stale disabled workspace settings without modifying them',()=>{
 const store=createStore(':memory:');try{
  const old={activeProvider:null,revision:'old',providers:{openai:{model:'old-model',key:{data:'old-encrypted-key'}}}};
  store.put('model-settings','model-settings:a','a',old);
  const before=store.get('model-settings','model-settings:a','a'),settings=createModelSettings(store,config);
  for(const workspace of ['a','new-account']){
   const state=settings.read(workspace);assert.equal(state.serverManaged,true);assert.equal(state.environmentConfigured,true);assert.equal(state.environmentVisionConfigured,true);
   assert.equal(settings.resolve(workspace).aiKey,'server-private-key');assert.equal(settings.resolve(workspace).provider,'deepseek');assert.equal(settings.resolve(workspace).visionModel,'server-vision');
   assert.ok(!JSON.stringify(state).includes('server-private-key'));assert.ok(!JSON.stringify(state).includes('old-encrypted-key'));
  }
  assert.deepEqual(store.get('model-settings','model-settings:a','a'),before);
  for(const action of [()=>settings.save('a','openai',{}),()=>settings.clearKey('a','openai','old'),()=>settings.activate('a',null,'old'),()=>settings.providerConfig('a','openai','old')])assert.throws(action,e=>e.status===403);
 }finally{store.close();}
});

test('a live server without model credentials reports unavailable and does not fall back to private account keys',()=>{
 const store=createStore(':memory:');try{
  const local=createModelSettings(store,{secret:config.secret});let state=local.save('a','openai',{baseUrl:'https://account.example/v1',model:'private-model',apiKey:'private-account-key',revision:'environment'});local.activate('a','openai',state.revision);
  const managed=createModelSettings(store,{mode:'live',secret:config.secret});assert.equal(managed.read('a').serverManaged,true);assert.equal(managed.read('a').environmentConfigured,false);assert.equal(managed.resolve('a').aiKey,undefined);
 }finally{store.close();}
});

test('live model API is read-only and its explicit connection check exercises server text and image models',async()=>{
 const calls=[];const upstream=http.createServer(async(req,res)=>{let text='';for await(const chunk of req)text+=chunk;const body=JSON.parse(text);calls.push({path:req.url,body,authorization:req.headers.authorization});res.setHeader('content-type','application/json');const content=body.messages.some(m=>m.role==='system')?JSON.stringify({title:'模型恢复验证',digest:'按照提供的资料整理内容。',coverAssetId:null,sections:[{heading:'内容介绍',text:'文章使用当前资料整理。',imageId:null}],sources:[],missingFacts:[]}):'OK';res.end(JSON.stringify({choices:[{message:{content}}]}));});
 await new Promise(r=>upstream.listen(0,'127.0.0.1',r));
 const store=createStore(':memory:'),app=createApp({...config,origin:'http://127.0.0.1',aiBase:`http://127.0.0.1:${upstream.address().port}/v1`},store),server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 store.db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(createHmac('sha256',config.secret).update('test-token').digest('hex'),'a@example.com','a',Date.now()+60000);
 const request=async(path,method='GET',body,authorized=true)=>{const response=await fetch(`http://127.0.0.1:${server.address().port}/api${path}`,{method,headers:{'content-type':'application/json',...(authorized?{cookie:'studio_session=test-token'}:{})},body:body?JSON.stringify(body):undefined});return {status:response.status,data:await response.json()};};
 try{
  assert.equal((await request('/model-settings')).data.serverManaged,true);assert.equal((await request('/bootstrap')).data.services.ai,true);
  for(const [route,method,body] of [['/model-settings/providers/openai','PUT',{}],['/model-settings/active','PUT',{provider:null}],['/model-settings/providers/openai/key','DELETE',{}],['/model-settings/providers/openai/test','POST',{}]])assert.equal((await request(route,method,body)).status,403);
  assert.equal((await request('/model-settings/server/test','POST',{},false)).status,401);
  const result=await request('/model-settings/server/test','POST',{});assert.equal(result.status,200);assert.equal(result.data.ok,true);assert.ok(!JSON.stringify(result).includes(config.aiKey));
  assert.equal(calls.length,2);assert.deepEqual(calls.map(c=>c.body.model),['server-writer','server-vision']);assert.ok(calls.every(c=>c.authorization==='Bearer server-private-key'&&c.path==='/v1/chat/completions'));
  assert.ok(calls[1].body.messages[0].content.some(c=>c.type==='image_url'&&c.image_url.url.startsWith('data:image/jpeg;base64,')));
  const draft=await request('/generate','POST',{prompt:'写一篇简短介绍',assetIds:[],demo:false,autoSync:false,useOnlineImages:false});assert.equal(draft.status,201);assert.equal(draft.data.title,'模型恢复验证');assert.equal(draft.data.demo,false);assert.equal(calls[2].body.model,'server-writer');assert.equal(calls[2].authorization,'Bearer server-private-key');assert.equal(calls[2].body.max_tokens,5000);assert.equal(calls[2].body.max_completion_tokens,undefined);
 }finally{await new Promise(r=>server.close(r));store.close();await new Promise(r=>upstream.close(r));}
});
