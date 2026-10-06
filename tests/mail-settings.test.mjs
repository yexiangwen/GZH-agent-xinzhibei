import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../server/store.mjs';
import { createMailSettings } from '../server/mail-settings.mjs';

test('SMTP credentials are encrypted, retained on blank edit and applied immediately',async()=>{
 const store=createStore(':memory:');let options,delivery;
 const mail=createMailSettings(store,{secret:'test'},o=>{options=o;return {verify:async()=>true,sendMail:async m=>{delivery=m;}};},async()=>({address:'192.0.2.1'}));
 assert.equal(mail.read().configured,false);
 mail.save({host:'smtp.example.com',port:465,user:'sender@example.com',password:'private-secret',from:'sender@example.com'});
 assert.equal(mail.read().configured,true);
 assert.equal(JSON.stringify(store.list('mail-settings','server')).includes('private-secret'),false);
 assert.equal(JSON.stringify(mail.read()).includes('private-secret'),false);
 await mail.test();assert.equal(mail.read().tested,true);assert.equal(options.host,'192.0.2.1');assert.equal(options.tls.servername,'smtp.example.com');
 await mail.send('reader@example.com','123456');assert.equal(delivery.to,'reader@example.com');assert.equal(options.secure,true);
 await mail.sendMessage({to:'reader@example.com',subject:'节日提醒',text:'请核对草稿。'});assert.equal(delivery.subject,'节日提醒');assert.equal(delivery.text,'请核对草稿。');
 mail.save({...mail.read(),password:''});await mail.send('reader@example.com','234567');assert.equal(options.auth.pass,'private-secret');assert.equal(mail.read().tested,false);
 assert.throws(()=>mail.save({...mail.read(),port:0}),/端口/);
 store.close();
});
