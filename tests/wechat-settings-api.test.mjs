import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createStore } from '../server/store.mjs';
import { createApp } from '../server/app.mjs';
import { createWechat } from '../server/wechat.mjs';
import { createWechatSettings } from '../server/wechat-settings.mjs';
test('WeChat settings require login, isolate accounts and update status without restart',async()=>{
 const store=createStore(':memory:'),app=createApp({mode:'live',secret:'test',origin:'http://localhost:4173'},store),server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const url=`http://127.0.0.1:${server.address().port}`;
 for(const id of ['a','b'])store.db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(createHmac('sha256','test').update(id).digest('hex'),`${id}@example.com`,id,Date.now()+60000);
 const req=async(route,method='GET',body,session='a')=>{const r=await fetch(url+'/api'+route,{method,headers:{'Content-Type':'application/json',...(session?{cookie:`studio_session=${session}`}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json()};};
 try{
 assert.equal((await req('/wechat-settings','GET',null,'')).status,401);
 assert.equal((await req('/wechat-settings','PUT',{},'')).status,401);
 let state=(await req('/wechat-settings')).data;
 const input={appId:'wx1234567890abcdef',appSecret:'sensitive-test-secret',name:'测试公众号',author:'编辑',revision:state.revision};
 state=await req('/wechat-settings','PUT',input);assert.equal(state.status,200);assert.ok(!JSON.stringify(state.data).includes(input.appSecret));
 assert.equal((await req('/services')).data.wechat,true);assert.equal((await req('/services')).data.accountName,'测试公众号');
 assert.equal((await req('/wechat-settings','GET',null,'b')).data.configured,false);
 assert.equal((await req('/services','GET',null,'b')).data.wechat,false);
 assert.equal((await req('/wechat-settings','PUT',input)).status,409);
 assert.equal((await req('/wechat-settings/test','POST',{revision:'stale'})).status,409);
 }finally{await new Promise(r=>server.close(r));store.close();}
});
test('WeChat probe checks draft permission and token caches follow account and credential revisions',async()=>{
 const store=createStore(':memory:'),config={secret:'test',mode:'live'},settings=createWechatSettings(store,config),wechat=createWechat({...config,wechatSettings:settings},store);
 const userA={workspace:'a',email:'a@example.com'},userB={workspace:'b',email:'b@example.com'};
 const save=(user,secret)=>settings.save(user,{appId:'wx1234567890abcdef',appSecret:secret,name:'',author:'',revision:settings.read(user).revision});
 save(userA,'a-secret');save(userB,'b-secret');const original=globalThis.fetch,calls=[];
 globalThis.fetch=async(url,options)=>{calls.push({url,body:options.body});return new Response(JSON.stringify(url.includes('stable_token')?{access_token:'test-token',expires_in:7200}:{total_count:0}));};
 try{await wechat.test(userA);await wechat.test(userA);await wechat.test(userB);save(userA,'new-secret');await wechat.test(userA);
 const tokenRequests=calls.filter(c=>c.url.includes('stable_token'));assert.equal(tokenRequests.length,3);assert.equal(JSON.parse(tokenRequests[2].body).secret,'new-secret');
 assert.equal(calls.filter(c=>c.url.includes('draft/count')).length,4);assert.equal(calls.some(c=>c.url.includes('draft/add')),false);
 }finally{globalThis.fetch=original;store.close();}
});

test('changing the official account during image uploads aborts before sending a draft',async()=>{
 const store=createStore(':memory:'),config={secret:'test',mode:'live'},settings=createWechatSettings(store,config),user={workspace:'a',email:'a@example.com'};
 settings.save(user,{appId:'wx12345678',appSecret:'old-secret',author:'old',name:'old',revision:'environment'});
 const wechat=createWechat({...config,wechatSettings:settings,storage:{read:async()=>Buffer.from('image')}},store,{get:async()=>({kind:'image',filename:'image.jpg'})});
 const original=globalThis.fetch;let sent=false,adds=0;
 globalThis.fetch=async(url)=>{if(url.includes('stable_token'))return Response.json({access_token:'old-token'});if(url.includes('add_material')){settings.save(user,{appId:'wx87654321',appSecret:'new-secret',author:'new',name:'new',revision:settings.read(user).revision});return Response.json({media_id:'cover'});}if(url.includes('draft/add')){adds++;return Response.json({media_id:'draft'});}return Response.json({url:'https://example.test/image.jpg'});};
 try{await assert.rejects(wechat.publish(user,{coverAssetId:'cover',sections:[{text:'body'}]},()=>{sent=true;}),/配置已更新/);assert.equal(sent,false);assert.equal(adds,0);}finally{globalThis.fetch=original;store.close();}
});
