import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import http from 'node:http';
import { createStore } from '../server/store.mjs';
import { createApp } from '../server/app.mjs';

async function fixture(extra={}){
 const store=createStore(':memory:'),app=createApp({mode:'demo',secret:'test',origin:'http://localhost:4173',...extra},store),server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const url=`http://127.0.0.1:${server.address().port}`;
 const login=await fetch(url+'/api/auth/demo',{method:'POST'}),cookie=login.headers.get('set-cookie').split(';')[0];
 const request=async(route,method='GET',body,session=cookie)=>{const response=await fetch(url+'/api'+route,{method,headers:{'Content-Type':'application/json',...(session?{cookie:session}:{})},body:body?JSON.stringify(body):undefined});return {status:response.status,data:await response.json()};};
 return {store,app,request,close:async()=>{await new Promise(r=>server.close(r));store.close();}};
}
const input={baseUrl:'https://example.com/v1',model:'test-model',apiKey:'api-private-key',visionModel:''};

test('model settings require authentication, isolate workspaces and update service status immediately',async()=>{
 const f=await fixture();try{
 assert.equal((await f.request('/model-settings','GET',null,'')).status,401);
 const initial=(await f.request('/model-settings')).data;
 let result=await f.request('/model-settings/providers/glm','PUT',{...input,revision:initial.revision});assert.equal(result.status,200);assert.ok(!JSON.stringify(result.data).includes(input.apiKey));
 assert.equal((await f.request('/model-settings/providers/glm','PUT',{...input,revision:initial.revision})).status,409);
 assert.equal((await f.request('/model-settings/providers/nope','PUT',{...input,revision:result.data.revision})).status,422);
 result=await f.request('/model-settings/active','PUT',{provider:'glm',revision:result.data.revision});assert.equal(result.status,200);
 const services=(await f.request('/bootstrap')).data.services;assert.equal(services.ai,true);assert.equal(services.provider,'glm');assert.equal(services.model,'test-model');
 f.store.db.prepare('INSERT INTO sessions(hash,email,workspace,expires) VALUES(?,?,?,?)').run(createHmac('sha256','test').update('other-token').digest('hex'),'other@example.com','other-workspace',Date.now()+60000);
 assert.equal((await f.request('/model-settings','GET',null,'studio_session=other-token')).data.providers.glm.keyConfigured,false);
 result=await f.request('/model-settings/providers/glm/key','DELETE',{revision:result.data.revision});assert.equal(result.status,200);assert.equal((await f.request('/bootstrap')).data.services.ai,false);
 }finally{await f.close();}
});

test('connection test runs a real request, blocks parallel tests and rejects stale results',async()=>{
 let release,arrived;const seen=new Promise(r=>arrived=r);let calls=0;
 const mock=http.createServer(async(req,res)=>{for await(const chunk of req){}calls++;release=()=>res.end(JSON.stringify({choices:[{message:{content:'OK'}}]}));arrived();if(calls>1)release();});await new Promise(r=>mock.listen(0,'127.0.0.1',r));
 const f=await fixture();try{
 let state=(await f.request('/model-settings')).data;const saved=await f.request('/model-settings/providers/deepseek','PUT',{...input,baseUrl:`http://127.0.0.1:${mock.address().port}/v1`,revision:state.revision});assert.equal(saved.status,200);state=saved.data;
 const pending=f.request('/model-settings/providers/deepseek/test','POST',{revision:state.revision});await seen;
 assert.equal((await f.request('/model-settings/providers/deepseek/test','POST',{revision:state.revision})).status,409);
 state=(await f.request('/model-settings/providers/deepseek','PUT',{...input,baseUrl:state.providers.deepseek.baseUrl,model:'new-model',apiKey:'',revision:state.revision})).data;release();assert.equal((await pending).status,409);assert.equal((await f.request('/model-settings')).data.providers.deepseek.test,null);assert.equal(calls,1);
 const success=await f.request('/model-settings/providers/deepseek/test','POST',{revision:state.revision});assert.equal(success.status,200);assert.equal(success.data.providers.deepseek.test.ok,true);
 // Release is synchronous for subsequent probes.
 }finally{await f.close();await new Promise(r=>mock.close(r));}
});

test('failed tests are sanitized, persisted and limited',async()=>{
 const mock=http.createServer((req,res)=>{res.statusCode=401;res.end('api-private-key');});await new Promise(r=>mock.listen(0,'127.0.0.1',r));const f=await fixture();
 try{let state=(await f.request('/model-settings')).data;state=(await f.request('/model-settings/providers/openai','PUT',{...input,baseUrl:`http://127.0.0.1:${mock.address().port}/v1`,revision:state.revision})).data;
 for(let i=0;i<10;i++){const result=await f.request('/model-settings/providers/openai/test','POST',{revision:state.revision});assert.equal(result.status,200);state=result.data;assert.equal(state.providers.openai.test.ok,false);assert.ok(!JSON.stringify(state).includes(input.apiKey));}
 assert.equal((await f.request('/model-settings/providers/openai/test','POST',{revision:state.revision})).status,429);
 }finally{await f.close();await new Promise(r=>mock.close(r));}
});

test('environment compatibility stays private and does not reactivate after explicit disable',async()=>{
 const f=await fixture({aiKey:'environment-private',aiBase:'https://env.example/v1',aiModel:'env-model'});try{
 const initial=(await f.request('/model-settings')).data;assert.equal(initial.environmentConfigured,true);assert.ok(!JSON.stringify(initial).includes('environment-private'));
 assert.equal((await f.request('/bootstrap','GET',null,'')).data.services.ai,false);
 assert.equal((await f.request('/bootstrap')).data.services.ai,true);
 assert.equal((await f.request('/model-settings/active','PUT',{provider:null,revision:initial.revision})).status,200);
 assert.equal((await f.request('/bootstrap')).data.services.ai,false);
 }finally{await f.close();}
});

test('generation uses the active workspace provider and keeps its request snapshot',async()=>{
 let arrived,release,requested;const seen=new Promise(r=>arrived=r);
 const mock=http.createServer(async(req,res)=>{let raw='';for await(const chunk of req)raw+=chunk;requested={path:req.url,body:JSON.parse(raw)};release=()=>res.end(JSON.stringify({content:[{type:'text',text:JSON.stringify({title:'已连接模型',digest:'来自测试服务',coverAssetId:null,sources:[],missingFacts:[],sections:[{heading:'内容',text:'服务端使用选中的配置生成文章。',imageId:null}]})}]}));arrived();});
 await new Promise(r=>mock.listen(0,'127.0.0.1',r));const f=await fixture();
 try{
 let state=(await f.request('/model-settings')).data;state=(await f.request('/model-settings/providers/anthropic','PUT',{...input,baseUrl:`http://127.0.0.1:${mock.address().port}/v1`,model:'old-model',revision:state.revision})).data;state=(await f.request('/model-settings/active','PUT',{provider:'anthropic',revision:state.revision})).data;
 const pending=f.request('/generate','POST',{prompt:'写文章',assetIds:[],demo:false,autoSync:false});await seen;
 state=(await f.request('/model-settings/providers/anthropic','PUT',{...input,baseUrl:state.providers.anthropic.baseUrl,apiKey:'',model:'new-model',revision:state.revision})).data;
 release();const generated=await pending;assert.equal(generated.status,201);assert.equal(generated.data.title,'已连接模型');assert.equal(generated.data.demo,false);assert.equal(requested.path,'/v1/messages');assert.equal(requested.body.model,'old-model');assert.equal((await f.request('/bootstrap')).data.services.model,'new-model');
 await f.request('/model-settings/active','PUT',{provider:null,revision:state.revision});assert.equal((await f.request('/generate','POST',{prompt:'继续写',demo:false})).status,503);
 }finally{await f.close();await new Promise(r=>mock.close(r));}
});
