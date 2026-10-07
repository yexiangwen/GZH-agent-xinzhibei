import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createStore } from '../server/store.mjs';
import { createApp } from '../server/app.mjs';

test('email accounts keep separate material libraries across upload, list, file, edit, delete and login', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'material-accounts-'));
  const store = createStore(':memory:');
  const codes = new Map();
  const mail = {
    read: () => ({ configured: true }),
    send: async (email, code) => codes.set(email, code),
    sendMessage: async () => {},
  };
  const app = createApp({ mode: 'live', secret: 'x'.repeat(40), origin: 'http://127.0.0.1', uploadDir: directory, mail }, store);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const json = (body, cookie) => ({ method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
  const login = async email => {
    assert.equal((await fetch(`${base}/api/auth/code`, json({ email }))).status, 200);
    const response = await fetch(`${base}/api/auth/verify`, json({ email, code: codes.get(email) }));
    assert.equal(response.status, 200);
    return { cookie: response.headers.get('set-cookie').split(';')[0], user: await response.json() };
  };
  try {
    const alice = await login('alice@example.com');
    const bob = await login('bob@example.com');
    assert.notEqual(alice.user.workspace, bob.user.workspace);
    const form = new FormData();
    form.append('file', new Blob(['活动名称：体育节'], { type: 'text/plain' }), 'sports.txt');
    const uploaded = await fetch(`${base}/api/materials`, { method: 'POST', headers: { cookie: alice.cookie }, body: form });
    assert.equal(uploaded.status, 201);
    const material = await uploaded.json();
    const aliceList = await (await fetch(`${base}/api/materials`, { headers: { cookie: alice.cookie } })).json();
    const bobList = await (await fetch(`${base}/api/materials`, { headers: { cookie: bob.cookie } })).json();
    assert(aliceList.some(item => item.id === material.id));
    assert(!bobList.some(item => item.id === material.id));
    for (const [method, body] of [['GET', undefined], ['PATCH', { description: 'changed' }], ['DELETE', undefined]]) {
      const response = await fetch(`${base}/api/materials/${material.id}${method === 'GET' ? '/file' : ''}`, {
        method, headers: { cookie: bob.cookie, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      assert.equal(response.status, 404, `${method} must not access another account's material`);
    }
    const aliceAgain = await login('alice@example.com');
    assert.equal(aliceAgain.user.workspace, alice.user.workspace);
    const listAgain = await (await fetch(`${base}/api/materials`, { headers: { cookie: aliceAgain.cookie } })).json();
    assert(listAgain.some(item => item.id === material.id));
  } finally {
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(directory, { recursive: true, force: true });
  }
});
