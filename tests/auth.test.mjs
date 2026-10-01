import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../server/store.mjs';
import { createAuth } from '../server/auth.mjs';

test('email codes are one-use, expire, and never appear in request response',async()=>{
  const store=createStore(':memory:');let now=1000, delivered;
  const auth=createAuth(store,{secret:'test-secret',mode:'live'},async(email,code)=>{delivered=code;},()=>now);
  const response=await auth.send('Test@example.com','ip');
  assert.equal(JSON.stringify(response).includes(delivered),false);
  const session=auth.verify('test@example.com',delivered);
  assert.equal(auth.resolve(session.token).email,'test@example.com');
  assert.throws(()=>auth.verify('test@example.com',delivered));
  now+=61000;await auth.send('test@example.com','ip');now+=601000;
  assert.throws(()=>auth.verify('test@example.com',delivered));
  store.close();
});
test('five bad attempts invalidate a valid code and cooldown limits send',async()=>{
  const store=createStore(':memory:');let delivered;
  const auth=createAuth(store,{secret:'test-secret',mode:'live'},async(e,c)=>{delivered=c;});
  await auth.send('a@example.com','ip');
  await assert.rejects(()=>auth.send('a@example.com','ip'));
  for(let i=0;i<5;i++)assert.throws(()=>auth.verify('a@example.com','wrong'));
  assert.throws(()=>auth.verify('a@example.com',delivered));store.close();
});
test('unconfigured mail service does not claim a code was sent',async()=>{
  const store=createStore(':memory:');const auth=createAuth(store,{secret:'test',mode:'demo'});
  await assert.rejects(()=>auth.send('a@example.com','ip'),/邮件服务/);store.close();
});
