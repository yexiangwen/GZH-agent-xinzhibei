import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../server/store.mjs';
import { createLibraryDraftStore } from '../server/libraryDrafts.mjs';
import { syncDraft } from '../server/wechat.mjs';

function fixture(){
 const raw=createStore(':memory:'),active=new Map([['alice','company'],['bob','company'],['eve','other']]);
 const members=new Set(['alice:company','bob:company','eve:other']);
 for(const name of active.keys())raw.db.prepare('INSERT INTO users VALUES(?,?)').run(name,`${name}-private`);
 const libraries={active:user=>active.get(user.email)||user.workspace,member:(email,id)=>members.has(`${email}:${id}`)};
 const store=createLibraryDraftStore(raw,libraries);
 const seed=(id,workspace='alice-private',materialWorkspace='company')=>raw.put('draft',id,workspace,{title:id,digest:'摘要',status:'local',materialWorkspace,createdAt:'2026-10-01',sections:[{heading:'',text:'正文',imageId:null}],coverAssetId:'cover',sources:[],missingFacts:[],demo:false});
 return {raw,store,active,members,seed};
}
test('different account workspaces share historical drafts belonging to their material library',()=>{
 const f=fixture();try{
 f.seed('old');f.seed('private','alice-private','alice-private');f.seed('other','eve-private','other');
 assert.deepEqual(f.store.list('draft','bob-private').map(d=>d.id),['old']);
 assert.equal(f.store.get('draft','old','bob-private').id,'old');
 assert.equal(f.store.get('draft','old','eve-private'),null);
 assert.equal(f.store.get('draft','private','bob-private'),null);
 assert.equal(f.raw.get('draft','old','alice-private').id,'old');
 }finally{f.raw.close();}
});
test('coworkers can create, update and delete shared drafts without changing original ownership',()=>{
 const f=fixture();try{
 f.seed('old');const old=f.store.get('draft','old','bob-private');
 f.store.put('draft','old','bob-private',{...old,title:'共同修改'});
 assert.equal(f.store.get('draft','old','alice-private').title,'共同修改');
 assert.equal(f.raw.get('draft','old','alice-private').title,'共同修改');
 f.store.put('draft','new','bob-private',{id:'new',title:'新草稿'});
 assert.equal(f.store.get('draft','new','alice-private').materialWorkspace,'company');
 assert.throws(()=>f.store.put('draft','old','eve-private',{...old,title:'越权'}));
 assert.throws(()=>f.store.put('draft','old','bob-private',{...old,materialWorkspace:'other'}));
 assert.equal(f.store.remove('draft','old','eve-private'),false);
 assert.equal(f.store.remove('draft','old','bob-private'),true);
 assert.equal(f.store.get('draft','old','alice-private'),null);
 }finally{f.raw.close();}
});
test('library switches restrict writes while revoked memberships immediately restrict every access',()=>{
 const f=fixture();try{
 f.seed('old');f.members.delete('bob:company');
 assert.deepEqual(f.store.list('draft','bob-private'),[]);
 assert.equal(f.store.get('draft','old','bob-private'),null);
 assert.throws(()=>f.store.put('draft','new','bob-private',{materialWorkspace:'company'}));
 f.members.add('bob:company');f.active.set('bob','bob-private');
 assert.equal(f.store.get('draft','old','bob-private').id,'old');
 assert.throws(()=>f.store.put('draft','old','bob-private',{title:'wrong library'}),error=>error.status===409);
 assert.throws(()=>f.store.remove('draft','old','bob-private'),error=>error.status===409);
 assert.throws(()=>f.store.put('draft','new','bob-private',{materialWorkspace:'company'}));
 }finally{f.raw.close();}
});
test('legacy personal drafts and non-draft account settings remain isolated',()=>{
 const f=fixture();try{
 f.raw.put('draft','legacy','alice-private',{title:'旧个人草稿'});
 f.store.put('model-settings','settings','alice-private',{secret:'private'});
 assert.equal(f.store.get('model-settings','settings','bob-private'),null);
 assert.equal(f.store.get('draft','legacy','bob-private'),null);
 assert.equal(f.store.get('draft','legacy','alice-private').title,'旧个人草稿');
 f.store.put('draft','legacy','alice-private',{title:'保留个人归属'});
 assert.equal(f.raw.get('draft','legacy','alice-private').materialWorkspace,'alice-private');
 f.seed('revoked-owner');f.members.delete('alice:company');
 assert.equal(f.store.get('draft','revoked-owner','alice-private'),null);
 f.active.set('alice','alice-private');
 assert.equal(f.store.get('draft','legacy','alice-private').title,'保留个人归属');
 }finally{f.raw.close();}
});
test('shared WeChat status and sync locks are visible to coworkers',async()=>{
 const f=fixture();try{
 f.seed('publish');let release,arrived;
 const sent=new Promise(resolve=>arrived=resolve);
 const first=syncDraft(f.store,'alice-private','publish',async onSend=>{onSend();arrived();return new Promise(resolve=>release=resolve);});
 await sent;
 assert.equal(f.store.get('draft','publish','bob-private').status,'syncing');
 await assert.rejects(syncDraft(f.store,'bob-private','publish',()=>assert.fail('duplicate publication')),/正在同步/);
 release('wx-original');await first;
 assert.equal(f.store.get('draft','publish','bob-private').mediaId,'wx-original');
 }finally{f.raw.close();}
});

test('WeChat receipts persist to the original draft after a library switch or membership revocation',async()=>{
 for(const revoke of [false,true]){
  const f=fixture();try{
   f.seed('receipt');let release,arrived;
   const sent=new Promise(resolve=>arrived=resolve);
   const pending=syncDraft(f.store,'alice-private','receipt',async onSend=>{onSend();arrived();return new Promise(resolve=>release=resolve);});
   await sent;
   if(revoke)f.members.delete('alice:company');else f.active.set('alice','alice-private');
   release('wx-receipt');await assert.rejects(pending,/同步结果已记录/);
   assert.equal(f.raw.get('draft','receipt','alice-private').status,'synced');
   assert.equal(f.store.get('draft','receipt','bob-private').mediaId,'wx-receipt');
   assert.equal(Boolean(f.store.get('draft','receipt','alice-private')),!revoke);
  }finally{f.raw.close();}
 }
});

test('switching libraries or revoking membership before onSend prevents publication',async()=>{
 for(const revoke of [false,true]){
  const f=fixture();try{
   f.seed('stopped');let release,arrived,published=false;
   const preparing=new Promise(resolve=>arrived=resolve);
   const pending=syncDraft(f.store,'alice-private','stopped',async onSend=>{arrived();await new Promise(resolve=>release=resolve);onSend();published=true;return 'must-not-be-published';});
   await preparing;
   if(revoke)f.members.delete('alice:company');else f.active.set('alice','alice-private');
   release();await assert.rejects(pending,/权限已变化/);
   assert.equal(published,false);
   assert.equal(f.raw.get('draft','stopped','alice-private').status,'failed');
  }finally{f.raw.close();}
 }
});
