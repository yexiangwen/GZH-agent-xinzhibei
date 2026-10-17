import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createStore } from '../server/store.mjs';
import { createApp } from '../server/app.mjs';

test('signed users schedule and test their own date and topic, then approve a local AI draft in the captured library',async()=>{
 const store=createStore(':memory:'),sent=[],calls=[],files=new Map();const secret='custom-reminder-test-secret';let now=new Date('2026-10-15T00:00:00Z');
 for(const [email,workspace,token] of [['owner@example.com','a','token-a'],['other@example.com','b','token-b']]){store.db.prepare('INSERT INTO users VALUES(?,?)').run(email,workspace);store.db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(createHmac('sha256',secret).update(token).digest('hex'),email,workspace,Date.now()+3600000);}
 store.put('material','own','a',{kind:'document',name:'秋日新品推广.md',status:'ready',text:'本次资料说明：有白色款。',classification:{topicPath:['秋日新品推广']}});
 store.put('material','other','b',{kind:'document',name:'秋日新品推广.md',status:'ready',text:'其他账号的私密文档。'});
 const app=createApp({mode:'live',secret,origin:'http://127.0.0.1',aiProvider:'deepseek',aiKey:'fake',aiBase:'https://models.example/v1',aiModel:'fake',reminderClock:()=>now,mail:{read:()=>({configured:true}),sendMessage:async m=>sent.push(m)},storage:{save:async(k,b)=>{files.set(k,b);return k;},read:async k=>files.get(k),remove:async k=>files.delete(k)},articleGenerator:async(_model,input)=>{calls.push(input);return {title:'秋日新品推广',digest:'介绍白色款。',coverAssetId:null,sections:[{heading:'产品介绍',text:'资料说明有白色款。',imageId:null}],sources:['own'],missingFacts:[]};}},store);
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base=`http://127.0.0.1:${server.address().port}`;
 const request=async(path,method='GET',body,token='token-a')=>{const response=await fetch(base+'/api'+path,{method,headers:{'content-type':'application/json',...(token?{cookie:'studio_session='+token}:{})},body:body?JSON.stringify(body):undefined});return {status:response.status,data:await response.json()};};
 try{
  const input={topic:'秋日新品推广',date:'2026-10-16',time:'09:00'};
  assert.equal((await request('/reminders/custom','POST',input,'')).status,401);
  const saved=await request('/reminders/custom','POST',input);assert.equal(saved.status,201);assert.equal(saved.data.custom[0].topic,'秋日新品推广');const id=saved.data.custom[0].id;
  assert.equal((await request('/reminders/settings','GET',null,'token-b')).data.custom.length,0);
  assert.equal((await request(`/reminders/custom/${id}`,'DELETE',null,'token-b')).status,404);
  const preview=await request('/reminders/test-preview','POST',input);assert.equal(preview.status,200);assert.equal(preview.data.events[0].name,input.topic);assert.equal(sent.length,0);
  const result=await request('/reminders/test-send','POST',{...input,eventId:preview.data.events[0].id,eventDate:preview.data.events[0].date,to:'other@example.com'});assert.equal(result.status,200);assert.equal(result.data.recipient,'owner@example.com');assert.match(sent[0].subject,/测试/);
  store.db.prepare("UPDATE reminders SET status='delivery-uncertain' WHERE id=?").run(result.data.item.id);
  const token=sent[0].text.match(/token=([^&\s]+)/)[1];const view=await fetch(base+`/reminders/decision?token=${token}&action=approve`);assert.equal(view.status,200);assert.match(await view.text(),/确认生成草稿/);assert.equal(calls.length,0);assert.equal(app.locals.reminders.lookup(token).isTest,true);
  const decision=await fetch(base+'/reminders/decision',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token,action:'approve'})});assert.equal(decision.status,200);await app.locals.reminders.runPending();
  for(let i=0;i<50&&app.locals.reminders.lookup(token).status==='generating';i++)await new Promise(r=>setImmediate(r));
  const row=app.locals.reminders.lookup(token);assert.equal(row.status,'completed');const draft=store.get('draft',row.draftId,'a');assert.equal(draft.status,'local');assert.ok(draft.reminderTest);assert.deepEqual(calls[0].assets.map(a=>a.id),['own']);assert.match(calls[0].prompt,/提醒.*不.*活动/);assert.equal(store.get('draft',row.draftId,'b'),null);
  assert.equal((await request(`/reminders/custom/${id}`,'DELETE')).status,200);now=new Date('2026-10-16T01:00:00Z');await app.locals.reminders.tick();assert.equal(sent.filter(m=>!/测试/.test(m.subject)).length,0);
 }finally{await new Promise(r=>server.close(r));store.close();}
});
