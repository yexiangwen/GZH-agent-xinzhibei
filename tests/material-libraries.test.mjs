import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../server/store.mjs';
import { createMaterialLibraries } from '../server/materialLibraries.mjs';
import { createApp } from '../server/app.mjs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

test('invites share one library without moving personal libraries', () => {
  const store = createStore(':memory:');
  const libraries = createMaterialLibraries(store);
  const alice = { email: 'alice@example.com', workspace: 'alice-personal' };
  const bob = { email: 'bob@example.com', workspace: 'bob-personal' };
  const charlie = { email: 'charlie@example.com', workspace: 'charlie-personal' };
  const created = libraries.create(alice, '青志协');
  assert.equal(libraries.active(bob), bob.workspace);
  const invite = libraries.invite(alice, created.activeId);
  assert.equal(libraries.join(bob, invite.code).activeId, created.activeId);
  assert.throws(() => libraries.join(charlie, invite.code));
  assert.equal(libraries.choose(bob, bob.workspace).activeId, bob.workspace);
  assert.throws(() => libraries.choose(charlie, created.activeId));
  assert.deepEqual(new Set(libraries.list(bob).libraries.map(item => item.id)), new Set([bob.workspace, created.activeId]));
  store.close();
});

test('invited email can access shared documents but not personal materials', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'library-api-'));
  const store = createStore(':memory:');
  const codes = new Map();
  const mail = { read: () => ({ configured: true }), send: async (email, code) => codes.set(email, code), sendMessage: async () => {} };
  const app = createApp({ mode: 'live', secret: 'x'.repeat(40), origin: 'http://127.0.0.1', uploadDir: directory, mail }, store);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = (route, cookie, method = 'GET', body) => fetch(base + route, { method, headers: { ...(cookie ? { cookie } : {}), ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: body instanceof FormData ? body : JSON.stringify(body) } : {}) });
  const login = async email => {
    assert.equal((await call('/auth/code', null, 'POST', { email })).status, 200);
    const response = await call('/auth/verify', null, 'POST', { email, code: codes.get(email) });
    assert.equal(response.status, 200);
    return { cookie: response.headers.get('set-cookie').split(';')[0], user: await response.json() };
  };
  try {
    const alice = await login('alice@example.com'), bob = await login('bob@example.com');
    const shared = await (await call('/material-libraries', alice.cookie, 'POST', { name: '青志协' })).json();
    const upload = async (cookie, name) => {
      const form = new FormData();
      form.append('file', new Blob(['活动资料'], { type: 'text/plain' }), name);
      const response = await call('/materials', cookie, 'POST', form);
      assert.equal(response.status, 201);
      return response.json();
    };
    const material = await upload(alice.cookie, 'shared.txt');
    assert.deepEqual(await (await call('/materials', bob.cookie)).json(), []);
    const invite = await (await call(`/material-libraries/${shared.activeId}/invites`, alice.cookie, 'POST')).json();
    assert.equal((await call('/material-libraries/join', bob.cookie, 'POST', { code: invite.code })).status, 200);
    assert((await (await call('/materials', bob.cookie)).json()).some(item => item.id === material.id));
    assert.equal((await call(`/materials/${material.id}/file`, bob.cookie)).status, 200);
    assert.equal((await call(`/material-libraries/${bob.user.workspace}/activate`, bob.cookie, 'POST')).status, 200);
    assert.deepEqual(await (await call('/materials', bob.cookie)).json(), []);
    assert.equal((await call(`/materials/${material.id}/file`, bob.cookie)).status, 404);
  } finally {
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(directory, { recursive: true, force: true });
  }
});
