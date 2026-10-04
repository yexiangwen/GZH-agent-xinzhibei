import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { modelText,modelChat,testModelConnection } from '../server/providers.mjs';

async function mock(handler){const server=http.createServer(async(req,res)=>{let raw='';for await(const chunk of req)raw+=chunk;handler(req,res,raw?JSON.parse(raw):{});});await new Promise(r=>server.listen(0,'127.0.0.1',r));return {url:`http://127.0.0.1:${server.address().port}/v1`,close:()=>new Promise(r=>{server.close(r);server.closeAllConnections();})};}
const cfg=(url,provider='openai')=>({provider,aiBase:url,aiKey:'never-disclose-this',aiModel:'test-model'});

test('chat compatible providers use correct paths, headers and JSON output',async()=>{
 for(const provider of ['openai','deepseek','glm']){
 const f=await mock((req,res,body)=>{assert.equal(req.url,'/v1/chat/completions');assert.equal(req.headers.authorization,'Bearer never-disclose-this');assert.equal(body.model,'test-model');assert.deepEqual(body.response_format,{type:'json_object'});res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:{content:'```json\n{"title":"好文章"}\n```'}}]}));});
 try{assert.deepEqual(await modelChat(cfg(f.url,provider),[{role:'user',content:'JSON'}]),{title:'好文章'});}finally{await f.close();}
 }
});

test('Anthropic converts system, image content and returns JSON from text blocks',async()=>{
 const f=await mock((req,res,body)=>{assert.equal(req.url,'/v1/messages');assert.equal(req.headers['x-api-key'],'never-disclose-this');assert.equal(req.headers['anthropic-version'],'2023-06-01');assert.equal(req.headers.authorization,undefined);assert.equal(body.system,'system JSON');assert.equal(body.response_format,undefined);assert.equal(body.messages[0].content[1].type,'image');assert.deepEqual(body.messages[0].content[1].source,{type:'base64',media_type:'image/jpeg',data:'YWJj'});res.end(JSON.stringify({content:[{type:'thinking',thinking:'ignored'},{type:'text',text:'{"description":"杯子"}'}]}));});
 try{assert.deepEqual(await modelChat(cfg(f.url,'anthropic'),[{role:'system',content:'system JSON'},{role:'user',content:[{type:'text',text:'识别'},{type:'image_url',image_url:{url:'data:image/jpeg;base64,YWJj'}}]}]),{description:'杯子'});}finally{await f.close();}
});

test('connection probe is small, plain text, and does not send business context',async()=>{
 const f=await mock((req,res,body)=>{assert.equal(body.response_format,undefined);assert.equal(body.max_completion_tokens,32);assert.equal(body.messages.length,1);assert.equal(body.messages[0].content,'Reply with OK.');res.end(JSON.stringify({choices:[{message:{content:'OK'}}]}));});
 try{await testModelConnection(cfg(f.url));}finally{await f.close();}
});

test('connection probe also sends an image when a vision model is configured',async()=>{
 const calls=[];
 const f=await mock((req,res,body)=>{calls.push(body);res.end(JSON.stringify({choices:[{message:{content:'OK'}}]}));});
 try{
  await testModelConnection({...cfg(f.url,'deepseek'),visionModel:'deepseek-v4.1-flash'});
  assert.equal(calls.length,2);
  assert.equal(calls[1].model,'deepseek-v4.1-flash');
  assert.equal(calls[1].messages[0].content[1].type,'image_url');
  assert.match(calls[1].messages[0].content[1].image_url.url,/^data:image\/jpeg;base64,/);
 }finally{await f.close();}
});

test('vision probe reports model access errors even when the text model works',async()=>{
 let calls=0;
 const f=await mock((req,res)=>{calls++;if(calls===2){res.statusCode=400;res.end('service ID does not exist');}else res.end(JSON.stringify({choices:[{message:{content:'OK'}}]}));});
 try{await assert.rejects(()=>testModelConnection({...cfg(f.url,'deepseek'),visionModel:'deepseek-v4.1-flash'}),/图片模型|400/);}finally{await f.close();}
});

test('bad responses and errors are sanitized and redirects never forward credentials',async()=>{
 for(const item of [{status:401,body:'never-disclose-this'},{status:429,body:'secret'},{status:200,body:'<html>key never-disclose-this</html>'},{status:200,body:'{"error":"never-disclose-this"}'},{status:200,body:'{"choices":[{"message":{"content":""}}]}'},{status:200,body:'{"choices":[{"message":{"content":"not JSON"}}]}'}]){
 const f=await mock((req,res)=>{res.statusCode=item.status;res.end(item.body);});try{await assert.rejects(()=>modelChat(cfg(f.url),[{role:'user',content:'JSON'}]),e=>e.status===502&&!e.message.includes('never-disclose-this'));}finally{await f.close();}
 }
 let forwarded=false;const destination=await mock((req,res)=>{forwarded=true;res.end('{}');});const redirect=await mock((req,res)=>{res.statusCode=302;res.setHeader('Location',destination.url);res.end();});
 try{await assert.rejects(()=>modelText(cfg(redirect.url),[{role:'user',content:'hello'}]),/重定向/);assert.equal(forwarded,false);}finally{await redirect.close();await destination.close();}
});

test('timeout fails without retrying or returning key content',async()=>{
 let calls=0;const f=await mock(()=>{calls++;});try{await assert.rejects(()=>modelText(cfg(f.url),[{role:'user',content:'hello'}],{timeoutMs:20}),/超时|不可达/);assert.equal(calls,1);}finally{await f.close();}
});

test('Anthropic rejects malformed text blocks instead of passing connection probes',async()=>{
 for(const text of [{error:'invalid'},42,null]){
 const f=await mock((req,res)=>res.end(JSON.stringify({content:[{type:'text',text}]})));
 try{await assert.rejects(()=>testModelConnection(cfg(f.url,'anthropic')),e=>e.status===502);}finally{await f.close();}
 }
});
