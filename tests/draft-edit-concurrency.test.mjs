import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../server/store.mjs';
import { createApp } from '../server/app.mjs';

async function fixture(){
 const store=createStore(':memory:'),waiting=[];let expected=1,arrived;
 const materialStore={list:()=>new Promise(resolve=>{waiting.push(resolve);if(waiting.length===expected)arrived?.();}),get:async()=>null};
 const app=createApp({mode:'demo',secret:'test',origin:'http://localhost:4173',materialStore},store);
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const base=`http://127.0.0.1:${server.address().port}`;
 const login=await fetch(base+'/api/auth/demo',{method:'POST'}),cookie=login.headers.get('set-cookie').split(';')[0];
 const draft=await(await fetch(base+'/api/drafts/sample',{method:'POST',headers:{cookie}})).json();
 const edit=title=>fetch(base+`/api/drafts/${draft.id}`,{method:'PATCH',headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify({title,digest:draft.digest,sections:draft.sections,revision:draft.updatedAt||draft.createdAt})});
 return {store,draft,edit,waiting,wait:count=>{expected=count;return new Promise(resolve=>arrived=resolve);},close:async()=>{waiting.forEach(resolve=>resolve([]));await new Promise(r=>server.close(r));store.close();}};
}
test('two simultaneous edits from one revision cannot overwrite each other',async()=>{
 const f=await fixture();try{
  const arrived=f.wait(2),first=f.edit('先保存的修改'),second=f.edit('后保存的修改');await arrived;
  f.waiting[0]([]);assert.equal((await first).status,200);
  f.waiting[1]([]);assert.equal((await second).status,409);
  assert.equal(f.store.get('draft',f.draft.id,'demo-workspace').title,'先保存的修改');
 }finally{await f.close();}
});
test('an edit waiting for materials cannot recreate a deleted draft or overwrite WeChat status',async()=>{
 for(const status of ['deleted','syncing','synced','uncertain']){
  const f=await fixture();try{
   const arrived=f.wait(1),pending=f.edit('过期修改');await arrived;
   if(status==='deleted')f.store.remove('draft',f.draft.id,'demo-workspace');
   else f.store.put('draft',f.draft.id,'demo-workspace',{...f.draft,status,mediaId:'wechat-receipt'});
   f.waiting[0]([]);assert.equal((await pending).status,status==='deleted'?404:409);
   const saved=f.store.get('draft',f.draft.id,'demo-workspace');
   if(status==='deleted')assert.equal(saved,null);else {assert.equal(saved.status,status);assert.equal(saved.mediaId,'wechat-receipt');}
  }finally{await f.close();}
 }
});
