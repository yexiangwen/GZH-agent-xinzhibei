import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createStore } from '../server/store.mjs';
import { createModelSettings } from '../server/model-settings.mjs';

const config={secret:'server-test-secret',aiKey:'environment-secret',aiBase:'https://env.example/v1',aiModel:'env-model'};
const input={baseUrl:'https://api.example/v1/',model:'writing-model',visionModel:'',apiKey:'test-private-key'};

test('settings isolate workspaces, encrypt keys, persist, and never expose credentials',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'model-settings-')),file=path.join(dir,'db.sqlite');let store=createStore(file);
 try{
 let settings=createModelSettings(store,config);const initial=settings.read('a');assert.equal(initial.source,'environment');assert.ok(!JSON.stringify(initial).includes(config.aiKey));
 let saved=settings.save('a','openai',{...input,revision:initial.revision});assert.equal(saved.providers.openai.keyConfigured,true);assert.equal(saved.providers.openai.baseUrl,'https://api.example/v1');assert.ok(!JSON.stringify(saved).includes(input.apiKey));
 assert.equal(settings.read('b').source,'environment');assert.ok(!store.db.prepare('SELECT data FROM records').get().data.includes(input.apiKey));
 saved=settings.activate('a','openai',saved.revision);assert.equal(settings.resolve('a').aiKey,input.apiKey);
 store.close();store=createStore(file);settings=createModelSettings(store,config);assert.equal(settings.resolve('a').aiKey,input.apiKey);
 const changed=createModelSettings(store,{...config,secret:'different-secret'});assert.equal(changed.read('a').providers.openai.keyConfigured,false);assert.match(changed.read('a').providers.openai.keyError,/重新填写/);assert.throws(()=>changed.resolve('a'),/重新填写/);
 }finally{store.close();await rm(dir,{recursive:true,force:true});}
});

test('blank keys retain, clear disables without environment fallback, revisions protect changes',()=>{
 const store=createStore(':memory:');try{
 const s=createModelSettings(store,config);let state=s.save('a','deepseek',{...input,revision:s.read('a').revision});
 assert.throws(()=>s.save('a','deepseek',{...input,revision:'stale'}),e=>e.status===409);
 state=s.activate('a','deepseek',state.revision);state=s.save('a','deepseek',{...input,apiKey:'',model:'new-model',revision:state.revision});assert.equal(s.resolve('a').aiKey,input.apiKey);
 state=s.recordTest('a','deepseek',state.revision,{ok:true,message:'通过',at:new Date().toISOString()});assert.equal(state.providers.deepseek.test.ok,true);
 const old=state.revision;state=s.save('a','deepseek',{...input,apiKey:'',revision:state.revision});assert.equal(state.providers.deepseek.test,null);
 assert.throws(()=>s.recordTest('a','deepseek',old,{ok:true}),e=>e.status===409);
 state=s.clearKey('a','deepseek',state.revision);assert.equal(state.activeProvider,null);assert.equal(s.resolve('a').aiKey,undefined);assert.throws(()=>s.activate('a','deepseek',state.revision),e=>e.status===422);
 }finally{store.close();}
});

test('settings validate providers, lengths and URL destinations',()=>{
 const store=createStore(':memory:');try{const s=createModelSettings(store,config),revision=s.read('a').revision;
 for(const baseUrl of ['http://remote.example/v1','https://user:pass@example.com/v1','https://example.com?key=x','https://example.com/#x','not-a-url'])assert.throws(()=>s.save('a','openai',{...input,baseUrl,revision}),e=>e.status===422);
 assert.throws(()=>s.save('a','unknown',{...input,revision}),e=>e.status===422);
 assert.throws(()=>s.save('a','openai',{...input,model:'',revision}),e=>e.status===422);
 assert.throws(()=>s.save('a','openai',{...input,apiKey:'x'.repeat(4097),revision}),e=>e.status===422);
 assert.equal(s.save('a','openai',{...input,baseUrl:'http://127.0.0.1:9999/v1',revision}).providers.openai.keyConfigured,true);
 }finally{store.close();}
});
