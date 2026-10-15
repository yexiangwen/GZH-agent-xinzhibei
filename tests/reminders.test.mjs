import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../server/store.mjs';
import { upcomingEvents } from '../server/reminderCalendar.mjs';
import { createReminders } from '../server/reminders.mjs';

const now=()=>new Date('2026-09-24T02:00:00.000Z');
const setup=(overrides={})=>{
 const store=createStore(':memory:');
 store.db.prepare('INSERT INTO users(email,workspace) VALUES (?, ?)').run('owner@example.com','workspace-a');
 store.db.prepare('INSERT INTO users(email,workspace) VALUES (?, ?)').run('other@example.com','workspace-b');
 const sent=[],generated=[];
 const mail={read:()=>({configured:true}),sendMessage:async message=>{sent.push(message);}};
 const generate=async reminder=>{generated.push(reminder);return {draftId:'draft-1',synced:false,note:'草稿已保存，等待人工检查。'};};
 const reminders=createReminders({store,mail,origin:'https://example.com',clock:now,generate,...overrides});
 return {store,sent,generated,reminders,close:()=>store.close()};
};

test('festival and solar-term events have China-calendar dates and fixed identities',()=>{
 const events=upcomingEvents(now(),14);
 assert.ok(events.some(e=>e.id==='mid-autumn+national-day'&&e.date==='2026-09-25'&&e.category==='festival'&&e.angle.includes('中秋节')&&e.angle.includes('国庆节')));
 assert.ok(events.some(e=>e.category==='solarTerm'&&e.name==='寒露'));
 assert.equal(new Set(events.map(e=>`${e.id}:${e.date}`)).size,events.length);
});

test('reminders require opt-in and repeated ticks send only one email per event and workspace',async()=>{
 const f=setup();try{
  await f.reminders.tick();assert.equal(f.sent.length,0);
  f.reminders.saveSettings('workspace-a',{enabled:true,categories:['festival']});
  await f.reminders.tick();await f.reminders.tick();
  assert.equal(f.sent.length,1);assert(f.sent.every(item=>item.to==='owner@example.com'));
  assert(f.sent.some(item=>/国庆节/.test(item.text)));
  assert.equal(f.reminders.list('workspace-b').length,0);
  assert.equal(f.reminders.list('workspace-a')[0].status,'sent');
 }finally{f.close();}
});

test('viewing an email decision does nothing; a confirmed one-time approval creates one draft',async()=>{
 const f=setup();try{
  f.reminders.saveSettings('workspace-a',{enabled:true,categories:['festival']});await f.reminders.tick();
  const token=decodeURIComponent(f.sent.find(item=>/国庆节/.test(item.text)).text.match(/token=([^&\s]+)/)[1]);
  assert.equal(f.reminders.lookup(token).status,'sent');
  assert.equal(f.generated.length,0);
  const approved=f.reminders.respond(token,'approve');assert.equal(approved.status,'queued');
  assert.throws(()=>f.reminders.respond(token,'approve'),/处理|使用/);
  await f.reminders.runPending();await f.reminders.runPending();
  assert.equal(f.generated.length,1);
  assert.equal(f.reminders.list('workspace-a').find(item=>item.eventId==='mid-autumn+national-day').draftId,'draft-1');
  assert.equal(f.sent.length,2);
 }finally{f.close();}
});

test('skip does not call the model and expired decisions are rejected',async()=>{
 let current=now();const f=setup({clock:()=>current});try{
  f.reminders.saveSettings('workspace-a',{enabled:true,categories:['festival']});await f.reminders.tick();
  const token=decodeURIComponent(f.sent.find(item=>/国庆节/.test(item.text)).text.match(/token=([^&\s]+)/)[1]);
  f.reminders.respond(token,'skip');await f.reminders.runPending();
  assert.equal(f.generated.length,0);assert.equal(f.reminders.list('workspace-a').find(item=>item.eventId==='mid-autumn+national-day').status,'skipped');
 }finally{f.close();}
 current=now();const g=setup({clock:()=>current});try{
  g.reminders.saveSettings('workspace-a',{enabled:true,categories:['festival']});await g.reminders.tick();
  const token=decodeURIComponent(g.sent.find(item=>/国庆节/.test(item.text)).text.match(/token=([^&\s]+)/)[1]);
  current=new Date('2026-10-02T00:00:00.000Z');
  assert.throws(()=>g.reminders.respond(token,'approve'),/过期/);
 }finally{g.close();}
});

test('a restarted worker resumes an approved draft task once',async()=>{
 const f=setup();try{
  f.reminders.saveSettings('workspace-a',{enabled:true,categories:['festival']});await f.reminders.tick();
  const token=decodeURIComponent(f.sent.find(item=>/国庆节/.test(item.text)).text.match(/token=([^&\s]+)/)[1]);
  f.reminders.respond(token,'approve');
  const again=createReminders({store:f.store,mail:{read:()=>({configured:true}),sendMessage:async message=>f.sent.push(message)},origin:'https://example.com',clock:now,generate:async r=>{f.generated.push(r);return {draftId:'draft-1',synced:false}}});
  await again.resume();
  assert.equal(f.generated.length,1);
  assert.equal(again.list('workspace-a').find(item=>item.eventId==='mid-autumn+national-day').status,'completed');
 }finally{f.close();}
});

test('only the owning workspace can retry a failed draft with the same draft identity',async()=>{
 let fail=true;
 const f=setup({generate:async reminder=>{if(fail)throw new Error('model unavailable');return {draftId:reminder.draftId,synced:false};}});
 try{
  f.reminders.saveSettings('workspace-a',{enabled:true,categories:['festival']});await f.reminders.tick();
  const token=decodeURIComponent(f.sent.find(item=>/国庆节/.test(item.text)).text.match(/token=([^&\s]+)/)[1]);
  const queued=f.reminders.respond(token,'approve');await f.reminders.runPending();
  assert.equal(f.reminders.list('workspace-a').find(item=>item.id===queued.id).status,'failed');
  assert.throws(()=>f.reminders.retry('workspace-b',queued.id),/不存在/);
  fail=false;f.reminders.retry('workspace-a',queued.id);await f.reminders.runPending();
  assert.equal(f.reminders.list('workspace-a').find(item=>item.id===queued.id).draftId,queued.draftId);
  assert.equal(f.reminders.list('workspace-a').find(item=>item.id===queued.id).status,'completed');
 }finally{f.close();}
});
