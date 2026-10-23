import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../server/store.mjs';
import { createWechatSettings } from '../server/wechat-settings.mjs';
const config={secret:'test-encryption-secret',mode:'live',wechatAppId:'wxenvironment',wechatSecret:'env-secret',wechatOwner:'owner@example.com'};
const user={workspace:'a',email:'owner@example.com'};
const input={appId:'wx1234567890abcdef',appSecret:'private-wechat-secret',name:'我的公众号',author:'编辑'};
test('WeChat credentials are encrypted, workspace isolated, retained and revision protected',()=>{
 const store=createStore(':memory:');try{
 const s=createWechatSettings(store,config);
 assert.equal(s.resolve({...user,workspace:'b',email:'other@example.com'}),null);
 const state=s.save(user,{...input,revision:s.read(user).revision});
 assert.equal(state.configured,true);assert.equal(state.test,null);
 assert.ok(!JSON.stringify(state).includes(input.appSecret));
 assert.ok(!store.db.prepare("SELECT data FROM records WHERE kind='wechat-settings'").get().data.includes(input.appSecret));
 assert.equal(s.resolve(user).wechatSecret,input.appSecret);
 assert.equal(s.read({workspace:'b',email:'other@example.com'}).configured,false);
 assert.throws(()=>s.save(user,{...input,revision:'stale'}),e=>e.status===409);
 const updated=s.save(user,{...input,appSecret:'',revision:state.revision});
 assert.equal(createWechatSettings(store,config).resolve(user).wechatSecret,input.appSecret);
 assert.throws(()=>s.save(user,{...input,appId:'wxabcdefg',appSecret:'',revision:updated.revision}),e=>e.status===422);
 assert.throws(()=>s.recordTest(user,state.revision,{ok:true}),e=>e.status===409);
 }finally{store.close();}
});
test('WeChat changes reset connection verification and secrets cannot be copied to another workspace',()=>{
 const store=createStore(':memory:');try{
 const s=createWechatSettings(store,config);let state=s.save(user,{...input,revision:s.read(user).revision});
 state=s.recordTest(user,state.revision,{ok:true});assert.equal(state.test.ok,true);
 state=s.save(user,{...input,appSecret:'replacement-secret',revision:state.revision});assert.equal(state.test,null);
 const row=store.get('wechat-settings','wechat-settings:a','a');store.put('wechat-settings','wechat-settings:b','b',row);
 assert.throws(()=>s.resolve({workspace:'b',email:'b@example.com'}),/重新填写/);
 }finally{store.close();}
});

test('testing an environment-backed account preserves encrypted credentials',()=>{
 const store=createStore(':memory:');try{const s=createWechatSettings(store,{...config,wechatName:'已有公众号',wechatAuthor:'原作者'});const before=s.read(user);const after=s.recordTest(user,before.revision,{ok:true});assert.equal(after.configured,true);assert.equal(after.appId,config.wechatAppId);assert.equal(after.name,'已有公众号');assert.equal(after.author,'原作者');assert.equal(s.resolve(user).wechatSecret,config.wechatSecret);assert.ok(!JSON.stringify(after).includes(config.wechatSecret));assert.ok(!JSON.stringify(store.get('wechat-settings','wechat-settings:a','a')).includes(config.wechatSecret));}finally{store.close();}
});
