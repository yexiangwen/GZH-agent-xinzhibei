import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createStore } from '../server/store.mjs';
import { createApp } from '../server/app.mjs';
import { sampleArticle } from '../server/sample.mjs';

test('real library membership shares different accounts historical and future draft APIs',async()=>{
 const store=createStore(':memory:');
 for(const name of ['alice','bob','eve']){
  store.db.prepare('INSERT INTO users VALUES(?,?)').run(`${name}@example.com`,`${name}-private`);
  store.db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(createHmac('sha256','test').update(name).digest('hex'),`${name}@example.com`,`${name}-private`,Date.now()+60000);
 }
 const app=createApp({mode:'demo',secret:'test',origin:'http://localhost:4173'},store);
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const request=(name,url,method='GET',body)=>fetch(`http://127.0.0.1:${server.address().port}/api${url}`,{method,headers:{cookie:`studio_session=${name}`,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
 try{
  let response=await request('alice','/material-libraries','POST',{name:'同一家公司'});assert.equal(response.status,201);
  const created=await response.json(),library=created.activeId;assert.ok(library,JSON.stringify(created));
  response=await request('alice',`/material-libraries/${library}/invites`,'POST');assert.equal(response.status,201);
  const invite=await response.json();assert.ok(invite.code,JSON.stringify(invite));
  response=await request('bob','/material-libraries/join','POST',{code:invite.code});assert.equal(response.status,200);
  response=await request('bob',`/material-libraries/${library}/activate`,'POST');assert.equal(response.status,200);
  const a=(await(await request('alice','/bootstrap')).json()).user,b=(await(await request('bob','/bootstrap')).json()).user;
  assert.notEqual(a.workspace,b.workspace);assert.equal(a.materialWorkspace,b.materialWorkspace);
  // Seed a real pre-fix row under Alice's account. Reading must not migrate it.
  const historical={...sampleArticle,id:'historical',status:'local',materialWorkspace:library,createdAt:'2026-10-01T00:00:00.000Z'};
  store.put('draft','historical','alice-private',historical);
  assert.ok((await(await request('bob','/drafts')).json()).some(d=>d.id==='historical'),'coworker must see historical draft');
  assert.deepEqual(await(await request('eve','/drafts')).json(),[]);
  assert.equal(store.get('draft','historical','alice-private').createdAt,historical.createdAt);
  const content={title:'同事共同校对',digest:historical.digest,sections:historical.sections,revision:historical.createdAt};
  response=await request('bob','/drafts/historical','PATCH',content);assert.equal(response.status,200,await response.clone().text());
  assert.equal((await(await request('alice','/drafts')).json())[0].title,content.title);
  assert.equal((await request('alice','/drafts/historical','PATCH',content)).status,409);
  assert.equal((await request('bob','/drafts/historical/export')).status,200);
  assert.equal((await request('eve','/drafts/historical/export')).status,404);
  response=await request('bob','/drafts/sample','POST');assert.equal(response.status,201);const newer=await response.json();
  assert.ok((await(await request('alice','/drafts')).json()).some(d=>d.id===newer.id));
  store.put('draft','synced','alice-private',{...historical,id:'synced',status:'synced',mediaId:'wechat-original'});
  assert.ok((await(await request('bob','/drafts')).json()).some(d=>d.id==='synced'&&d.mediaId==='wechat-original'));
  response=await request('bob','/drafts/synced','PATCH',content);assert.equal(response.status,201);const copy=await response.json();assert.notEqual(copy.id,'synced');
  assert.equal(store.get('draft','synced','alice-private').mediaId,'wechat-original');
  assert.equal((await request('eve','/drafts/historical','DELETE')).status,404);
  assert.equal((await request('bob','/drafts/historical','DELETE')).status,200);
  assert.ok(!(await(await request('alice','/drafts')).json()).some(d=>d.id==='historical'));
  response=await request('bob','/material-libraries','POST',{name:'另一家公司'});assert.equal(response.status,201);
  assert.ok(!(await(await request('bob','/drafts')).json()).some(d=>d.id===newer.id));
  assert.equal((await request('bob',`/drafts/${newer.id}`,'DELETE')).status,409);
 }finally{await new Promise(r=>server.close(r));store.close();}
});
