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

test('email codes expire at exactly one minute and a new request can be verified',async()=>{
  const store=createStore(':memory:');let now=1000;const delivered=[];
  const auth=createAuth(store,{secret:'test',mode:'live'},async(email,code)=>{delivered.push(code);},()=>now);
  try{
    const response=await auth.send('minute@example.com','ip');
    assert.equal(response.expiresIn,60);
    assert.match(response.message,/1 分钟/);
    now+=59999;
    await assert.rejects(()=>auth.send('minute@example.com','ip'),/60 秒/);
    now++;
    assert.throws(()=>auth.verify('minute@example.com',delivered[0]),/过期/);
    await auth.send('minute@example.com','ip');
    const newSession=auth.verify('minute@example.com',delivered[1]);
    assert.equal(auth.resolve(newSession.token).email,'minute@example.com');
  }finally{store.close();}
});

test('a correct email code can still be verified just before the one-minute deadline',async()=>{
  const store=createStore(':memory:');let now=1000,delivered;
  const auth=createAuth(store,{secret:'test',mode:'live'},async(email,code)=>{delivered=code;},()=>now);
  try{
    await auth.send('boundary@example.com','ip');now+=59999;
    const session=auth.verify('boundary@example.com',delivered);
    assert.equal(auth.resolve(session.token).email,'boundary@example.com');
  }finally{store.close();}
});

test('one-minute expiration also limits codes saved by the earlier ten-minute version',async()=>{
  const store=createStore(':memory:');let now=1000,delivered;
  const auth=createAuth(store,{secret:'test',mode:'live'},async(email,code)=>{delivered=code;},()=>now);
  try{
    await auth.send('legacy@example.com','ip');
    store.db.prepare('UPDATE otp SET expires=? WHERE email=?').run(now+600000,'legacy@example.com');
    now+=60000;
    assert.throws(()=>auth.verify('legacy@example.com',delivered),/过期/);
  }finally{store.close();}
});

test('slow email delivery does not start a second lifetime after the response',async()=>{
  const store=createStore(':memory:');let now=1000;
  const auth=createAuth(store,{secret:'test',mode:'live'},async()=>{now+=15000;},()=>now);
  try{
    const response=await auth.send('slow@example.com','ip');
    assert.equal(response.expiresIn,45);
    assert.equal(response.retryAfter,45);
  }finally{store.close();}
});
