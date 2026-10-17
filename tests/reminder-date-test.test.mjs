import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../server/store.mjs';
import { createReminders } from '../server/reminders.mjs';

function fixture(){
 const store=createStore(':memory:'),sent=[],generated=[];let current=new Date('2026-10-15T12:00:00Z');
 store.db.prepare('INSERT INTO users VALUES(?,?)').run('owner@example.com','a');
 const reminders=createReminders({store,mail:{read:()=>({configured:true}),sendMessage:async m=>sent.push(m)},origin:'https://example.com',clock:()=>current,generate:async row=>{generated.push(row);return {draftId:row.draftId,status:'local'};}});
 return {store,sent,generated,reminders,setTime:value=>{current=new Date(value);}};
}

test('weekend reminders are due once on Friday at 09:00 China time, with no early send',async()=>{
 const f=fixture();try{
  f.reminders.saveSettings('a',{enabled:true,categories:['weekend'],leadDays:1,sendTime:'09:00'});
  f.setTime('2026-10-16T00:59:00Z');await f.reminders.tick();assert.equal(f.sent.length,0);
  f.setTime('2026-10-16T01:00:00Z');await f.reminders.tick();await f.reminders.tick();assert.equal(f.sent.length,1);assert.match(f.sent[0].subject,/周末/);
  f.setTime('2026-10-17T01:00:00Z');await f.reminders.tick();assert.equal(f.sent.length,1);
 }finally{f.store.close();}
});

test('a simulated date sends only an explicitly chosen test event to its owner and does not consume the real schedule',async()=>{
 const f=fixture();try{
  f.reminders.saveSettings('a',{enabled:false,categories:['weekend'],leadDays:1,sendTime:'09:00'});
  const before=f.reminders.settings('a');
  const early=f.reminders.previewTest('a',{date:'2026-10-16',time:'08:59'});assert.equal(early.events.some(e=>e.due),false);
  const preview=f.reminders.previewTest('a',{date:'2026-10-16',time:'09:00'}),event=preview.events.find(e=>e.due);assert.equal(event.date,'2026-10-17');
  const result=await f.reminders.sendTest({email:'owner@example.com',workspace:'a'},{date:'2026-10-16',time:'09:00',eventId:event.id,eventDate:event.date});
  assert.equal(result.item.isTest,true);assert.equal(f.sent.length,1);assert.equal(f.sent[0].to,'owner@example.com');assert.match(f.sent[0].subject,/测试/);assert.match(f.sent[0].text,/2026-10-16/);assert.deepEqual(f.reminders.settings('a'),before);assert.equal(f.generated.length,0);
  const token=f.sent[0].text.match(/token=([^&\s]+)/)[1];assert.equal(f.reminders.lookup(token).expired,false);f.reminders.respond(token,'approve');assert.throws(()=>f.reminders.respond(token,'approve'),e=>e.status===409);await f.reminders.runPending();assert.equal(f.generated.length,1);assert.equal(f.generated[0].test.simulatedAt,'2026-10-16T09:00:00+08:00');
  f.reminders.saveSettings('a',{...before,enabled:true});f.setTime('2026-10-16T01:00:00Z');await f.reminders.tick();assert.equal(f.sent.filter(m=>!/测试/.test(m.subject)).length,1);
 }finally{f.store.close();}
});

test('date validation, due checks and account ownership cannot be bypassed in a test request',async()=>{
 const f=fixture();try{
  f.reminders.saveSettings('a',{enabled:false,categories:['festival','weekend']});
  for(const input of [{date:'2026-02-30',time:'09:00'},{date:'2026-10-16',time:'25:00'},{date:'bad',time:'09:00'}])assert.throws(()=>f.reminders.previewTest('a',input),e=>e.status===422);
  await assert.rejects(()=>f.reminders.sendTest({email:'other@example.com',workspace:'a'},{date:'2026-10-16',time:'09:00',eventId:'weekend',eventDate:'2026-10-17'}),e=>e.status===403);
  await assert.rejects(()=>f.reminders.sendTest({email:'owner@example.com',workspace:'a'},{date:'2026-10-16',time:'08:59',eventId:'weekend',eventDate:'2026-10-17'}),e=>e.status===422);
  assert.equal(f.sent.length,0);
 }finally{f.store.close();}
});

test('past-date test links expire against real time and a test festival cannot suppress the real combined event',async()=>{
 const f=fixture();try{
  f.reminders.saveSettings('a',{enabled:true,categories:['festival'],leadDays:1,sendTime:'09:00'});
  const preview=f.reminders.previewTest('a',{date:'2026-09-24',time:'09:00'}),event=preview.events.find(e=>e.due);assert.equal(event.id,'mid-autumn+national-day');
  await f.reminders.sendTest({email:'owner@example.com',workspace:'a'},{date:'2026-09-24',time:'09:00',eventId:event.id,eventDate:event.date});
  const token=f.sent[0].text.match(/token=([^&\s]+)/)[1];assert.equal(f.reminders.lookup(token).expired,false);
  f.setTime('2026-10-18T12:00:01Z');assert.throws(()=>f.reminders.respond(token,'approve'),e=>e.status===410);
  f.setTime('2026-09-24T01:00:00Z');await f.reminders.tick();assert.equal(f.sent.length,2);assert.ok(f.reminders.list('a').some(r=>!r.isTest&&r.eventId==='mid-autumn+national-day'));
 }finally{f.store.close();}
});

test('a user-defined topic and reminder date persist, send once when due and can be cancelled only by their owner',async()=>{
 const f=fixture();try{
  const owner={email:'owner@example.com',workspace:'a',materialWorkspace:'library-a'};
  const item=f.reminders.scheduleCustom(owner,{topic:'秋日新品推广',date:'2026-10-16',time:'09:00'});
  assert.equal(item.topic,'秋日新品推广');assert.equal(item.sendAt,'2026-10-16T09:00:00+08:00');assert.equal(item.materialWorkspace,'library-a');assert.equal(f.reminders.customList('b').length,0);
  assert.throws(()=>f.reminders.cancelCustom('b',item.id),e=>e.status===404);
  await f.reminders.tick();assert.equal(f.sent.length,0);f.setTime('2026-10-16T01:00:00Z');await f.reminders.tick();await f.reminders.tick();assert.equal(f.sent.length,1);assert.match(f.sent[0].subject,/秋日新品推广/);
  assert.equal(f.reminders.customList('a')[0].status,'sent');
  const token=f.sent[0].text.match(/token=([^&\s]+)/)[1];f.reminders.respond(token,'approve');await f.reminders.runPending();assert.equal(f.generated[0].context.topic,'秋日新品推广');assert.equal(f.generated[0].context.materialWorkspace,'library-a');
  const next=f.reminders.scheduleCustom(owner,{topic:'第二次新品推广',date:'2026-10-17',time:'10:00'});f.reminders.cancelCustom('a',next.id);f.setTime('2026-10-17T02:00:00Z');await f.reminders.tick();assert.equal(f.sent.filter(m=>/第二次新品推广/.test(m.subject)).length,0);
  assert.throws(()=>f.reminders.scheduleCustom(owner,{topic:'',date:'2026-10-18',time:'09:00'}),e=>e.status===422);
  assert.throws(()=>f.reminders.scheduleCustom(owner,{topic:'过期安排',date:'2026-10-16',time:'09:00'}),e=>e.status===422);
 }finally{f.store.close();}
});

test('date testing accepts a custom topic even if no festival is due and keeps topic out of factual activity dates',async()=>{
 const f=fixture();try{
  const input={date:'2026-10-15',time:'10:30',topic:'新品上市计划'};
  const preview=f.reminders.previewTest('a',input);assert.equal(preview.events[0].name,'新品上市计划');assert.equal(preview.events[0].due,true);
  const sent=await f.reminders.sendTest({email:'owner@example.com',workspace:'a',materialWorkspace:'library-a'},{...input,eventId:preview.events[0].id,eventDate:preview.events[0].date});assert.equal(sent.item.isTest,true);
  const token=f.sent[0].text.match(/token=([^&\s]+)/)[1];f.reminders.respond(token,'approve');await f.reminders.runPending();assert.equal(f.generated[0].context.topic,'新品上市计划');assert.equal(f.generated[0].context.materialWorkspace,'library-a');
 }finally{f.store.close();}
});

test('a restarted scheduler sends a saved custom reminder once and reconciles a delivery interrupted after SMTP accepted it',async()=>{
 const f=fixture();try{
  const item=f.reminders.scheduleCustom({email:'owner@example.com',workspace:'a'},{topic:'重启后的提醒',date:'2026-10-16',time:'09:00'});
  const clock=()=>new Date('2026-10-16T01:00:00Z'),mail={read:()=>({configured:true}),sendMessage:async message=>f.sent.push(message)};
  const restarted=createReminders({store:f.store,mail,origin:'https://example.com',clock,generate:async()=>({})});
  await restarted.tick();await restarted.tick();assert.equal(f.sent.length,1);
  f.store.put('custom-reminder',item.id,'a',{...restarted.customList('a')[0],status:'sending'});
  const again=createReminders({store:f.store,mail,origin:'https://example.com',clock,generate:async()=>({})});
  await again.tick();assert.equal(again.customList('a')[0].status,'sent');assert.equal(f.sent.length,1);
 }finally{f.store.close();}
});

test('abandoned custom email delivery becomes uncertain without automatically sending a duplicate',async()=>{
 const f=fixture();try{
  const item=f.reminders.scheduleCustom({email:'owner@example.com',workspace:'a'},{topic:'中断投递',date:'2026-10-16',time:'09:00'});
  f.store.put('custom-reminder',item.id,'a',{...item,status:'sending',sendingAt:'2026-10-16T01:00:00Z'});
  f.setTime('2026-10-16T01:10:00Z');await f.reminders.tick();
  assert.equal(f.reminders.customList('a')[0].status,'delivery-uncertain');assert.equal(f.sent.length,0);
 }finally{f.store.close();}
});

test('automatic reminders catch up after a missed send day while the event is still current',async()=>{
 const f=fixture();try{
  f.reminders.saveSettings('a',{enabled:true,categories:['weekend'],leadDays:1,sendTime:'09:00'});
  f.setTime('2026-10-16T00:59:00Z');await f.reminders.tick();assert.equal(f.sent.length,0);
  f.setTime('2026-10-17T00:00:00Z');await f.reminders.tick();await f.reminders.tick();assert.equal(f.sent.length,1);assert.match(f.sent[0].subject,/周末/);
 }finally{f.store.close();}
});

test('a received test email with a missing SMTP receipt can still be confirmed exactly once',async()=>{
 const store=createStore(':memory:'),sent=[],generated=[];
 store.db.prepare('INSERT INTO users VALUES(?,?)').run('owner@example.com','a');
 const reminders=createReminders({store,origin:'https://example.com',clock:()=>new Date('2026-10-17T00:00:00Z'),mail:{read:()=>({configured:true}),sendMessage:async message=>{sent.push(message);if(message.subject.includes('选题提醒'))throw new Error('SMTP receipt lost after delivery');}},generate:async row=>{generated.push(row);return {draftId:row.draftId};}});
 try{
  const result=await reminders.sendTest({email:'owner@example.com',workspace:'a'},{topic:'中秋新品推广',date:'2026-09-24',time:'09:00',eventId:'custom-topic',eventDate:'2026-09-24'});
  assert.equal(result.item.status,'delivery-uncertain');const token=sent[0].text.match(/token=([^&\s]+)/)[1];
  assert.equal(reminders.respond(token,'approve').status,'queued');assert.throws(()=>reminders.respond(token,'approve'),e=>e.status===409);
  await reminders.runPending();assert.equal(generated.length,1);
 }finally{store.close();}
});
