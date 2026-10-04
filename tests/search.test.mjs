import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../server/store.mjs';
import * as settings from '../server/search-settings.mjs';
import { createInspiration } from '../server/inspiration.mjs';
import { createApp } from '../server/app.mjs';
import { createHmac } from 'node:crypto';
test('search keys are encrypted, workspace isolated and blank saves retain them',()=>{
 assert.equal(typeof settings.createSearchSettings,'function');
 const store=createStore(':memory:');try{
 const service=settings.createSearchSettings(store,{secret:'test'});
 service.save('one',{apiKey:'private-search-key'});
 assert.equal(service.resolve('one'),'private-search-key');assert.equal(service.read('two').configured,false);
 assert.ok(!JSON.stringify(service.read('one')).includes('private-search-key'));
 assert.ok(!store.db.prepare('SELECT data FROM records').get().data.includes('private-search-key'));
 service.save('one',{apiKey:''});assert.equal(service.resolve('one'),'private-search-key');
 service.clear('one');assert.equal(service.read('one').configured,false);
 }finally{store.close();}
});
test('topic search uses recent window, sends only writing topic, isolates caches and rejects unsafe sources',async()=>{
 const store=createStore(':memory:');let calls=0;
 const service=createInspiration({tavilyKey:'test'},store,async(url,options)=>{
 calls++;const body=JSON.parse(options.body);assert.match(body.query,/咖啡/);assert.equal(body.time_range,'week');
 return {ok:true,json:async()=>({results:[{title:'新梗',url:'https://example.com/a',content:'含义与来源'},{title:'坏链接',url:'javascript:alert(1)'}]})};
 });
 try{
 assert.equal(typeof service.search,'function');
 const result=await service.search('咖啡推广','one');assert.equal(result.items.length,1);assert.ok(result.fetchedAt);
 await service.search('咖啡推广','one');assert.equal(calls,1);
 await service.search('咖啡推广','two');assert.equal(calls,2);
 }finally{store.close();}
});
test('search failures cannot masquerade as fresh internet material',async()=>{
 const store=createStore(':memory:');try{
 const service=createInspiration({tavilyKey:'test'},store,async()=>{throw new Error('private-key');});
 assert.equal(typeof service.search,'function');
 await assert.rejects(()=>service.search('写爽文','one'),e=>!e.message.includes('private-key')&&/搜索/.test(e.message));
 }finally{store.close();}
});
test('calendar refresh remains available after reopening and is workspace isolated',async()=>{
 const store=createStore(':memory:');try{
 const service=createInspiration({tavilyKey:'test'},store,async()=>({ok:true,json:async()=>({results:[{title:'近期话题',url:'https://example.com/recent',content:'出处'}]})}));
 assert.equal(typeof service.refreshFor,'function');
 const result=await service.refreshFor('one');assert.equal(service.status('one').fetchedAt,result.fetchedAt);
 assert.equal(service.status('one').items[0].title,'近期话题');assert.equal(service.status('two').items.length,0);
 }finally{store.close();}
});
test('search API requires login, isolates saved settings and blocks enabled search without a key',async()=>{
 const store=createStore(':memory:'),app=createApp({mode:'demo',secret:'test',origin:'http://localhost:4173',aiKey:'model-key',aiBase:'http://127.0.0.1:1',aiModel:'test'},store),server=app.listen(0,'127.0.0.1');
 await new Promise(r=>server.once('listening',r));const url=`http://127.0.0.1:${server.address().port}`;
 try{
 assert.equal((await fetch(url+'/api/search-settings')).status,401);
 const login=await fetch(url+'/api/auth/demo',{method:'POST'}),cookie=login.headers.get('set-cookie').split(';')[0];
 const call=(route,method='GET',body,session=cookie)=>fetch(url+'/api'+route,{method,headers:{cookie:session,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
 const missing=await call('/generate','POST',{prompt:'写爽文',useMemes:true});assert.equal(missing.status,503);assert.equal((await missing.json()).code,'search_not_configured');
 const saved=await call('/search-settings','PUT',{apiKey:'private-key'});assert.equal(saved.status,200);assert.deepEqual((await saved.json()).configured,true);
 const body=await (await call('/search-settings')).text();assert.ok(!body.includes('private-key'));
 store.db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(createHmac('sha256','test').update('other-search-token').digest('hex'),'other@example.com','other-search-workspace',Date.now()+60000);
 assert.equal((await (await call('/search-settings','GET',null,'studio_session=other-search-token')).json()).configured,false);
 assert.equal((await (await call('/search-settings','DELETE')).json()).configured,false);
 }finally{await new Promise(r=>server.close(r));store.close();}
});
