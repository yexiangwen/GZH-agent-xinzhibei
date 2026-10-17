import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../server/store.mjs';
import { createApp } from '../server/app.mjs';

test('email decision GET is read-only and POST records one choice for the signed-in owner', async () => {
  const store = createStore(':memory:'), sent = [];
  const mail = { read: () => ({ configured: true }), send: async (email, code) => sent.push({ to: email, code }), sendMessage: async message => sent.push(message) };
  const app = createApp({ mode: 'live', secret: 'x'.repeat(40), origin: 'http://127.0.0.1', mail, reminderClock: () => new Date('2026-09-24T02:00:00Z') }, store);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const codeResponse = await fetch(`${base}/api/auth/code`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'owner@example.com' }) });
    assert.equal(codeResponse.status, 200);
    const login = await fetch(`${base}/api/auth/verify`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'owner@example.com', code: sent[0].code }) });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    assert.equal((await fetch(`${base}/api/reminders/test-email`, { method: 'POST' })).status, 401);
    const testMail = await fetch(`${base}/api/reminders/test-email`, { method: 'POST', headers: { cookie } });
    assert.equal(testMail.status, 200);
    assert.equal((await testMail.json()).recipient, 'owner@example.com');
    assert(sent.some(message => message.to === 'owner@example.com' && /邮件测试/.test(message.subject)));
    const settings = await fetch(`${base}/api/reminders/settings`, { method: 'PUT', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: true, categories: ['festival'] }) });
    assert.equal(settings.status, 200);
    await app.locals.reminders.tick();
    const reminder = sent.find(message => /国庆节选题提醒/.test(message.subject));
    const token = reminder.text.match(/token=([^&\s]+)/)[1];
    const url = `${base}/reminders/decision?token=${token}&action=approve`;
    const view = await fetch(url);
    assert.equal(view.status, 200);
    assert.match(await view.text(), /确认生成草稿/);
    assert.equal(view.headers.get('cache-control'), 'no-store');
    // no-referrer makes browsers submit a navigation POST with Origin: null.
    // Keep same-origin form submissions valid without exposing tokens off-site.
    assert.equal(view.headers.get('referrer-policy'), 'same-origin');
    assert.equal(app.locals.reminders.lookup(token).status, 'sent');
    const foreignDecision = await fetch(`${base}/reminders/decision`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://unrelated.example' }, body: new URLSearchParams({ token, action: 'approve' }) });
    assert.equal(foreignDecision.status, 403);
    assert.equal(app.locals.reminders.lookup(token).status, 'sent');
    const decision = await fetch(`${base}/reminders/decision`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'http://127.0.0.1' }, body: new URLSearchParams({ token, action: 'approve' }) });
    assert.equal(decision.status, 200);
    assert(['queued', 'generating', 'failed'].includes(app.locals.reminders.lookup(token).status));
    assert.equal((await fetch(`${base}/reminders/decision`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token, action: 'approve' }) })).status, 409);
    const history = await (await fetch(`${base}/api/reminders/settings`, { headers: { cookie } })).json();
    assert(history.history.some(item => item.eventId === 'mid-autumn+national-day' && item.status !== 'sent'));
  } finally {
    await new Promise(resolve => server.close(resolve));
    store.close();
  }
});

test('approved reminder drafts from matching materials in its own workspace only', async () => {
  const store = createStore(':memory:'), sent = [], selected = [];
  store.db.prepare('INSERT INTO users(email,workspace) VALUES (?, ?)').run('owner@example.com', 'workspace-a');
  store.db.prepare('INSERT INTO users(email,workspace) VALUES (?, ?)').run('other@example.com', 'workspace-b');
  store.put('material', 'own-doc', 'workspace-a', { kind: 'document', name: '国庆活动安排', text: '活动时间：2026年10月1日；地点：校园。', status: 'ready' });
  store.put('material', 'other-doc', 'workspace-b', { kind: 'document', name: '国庆活动安排', text: '其他团队资料', status: 'ready' });
  const app = createApp({ mode: 'live', secret: 'x'.repeat(40), origin: 'https://example.com', aiKey: 'test', aiBase: 'https://example.com/v1', aiModel: 'mock', mail: { read: () => ({ configured: true }), sendMessage: async message => sent.push(message) }, reminderClock: () => new Date('2026-09-24T02:00:00Z'), articleGenerator: async (_model, input) => {
    selected.push(input.assets.map(asset => asset.id));
    return { title: '国庆活动预告', digest: '活动安排', coverAssetId: null, sections: [{ heading: '活动安排', text: '活动将于10月1日在校园举办。', imageId: null }], missingFacts: [], sources: input.assets.map(asset => asset.id) };
  } }, store);
  try {
    app.locals.reminders.saveSettings('workspace-a', { enabled: true, categories: ['festival'] });
    await app.locals.reminders.tick();
    const token = sent.find(item => /国庆节选题提醒/.test(item.subject)).text.match(/token=([^&\s]+)/)[1];
    app.locals.reminders.respond(token, 'approve');
    await app.locals.reminders.runPending();
    assert.deepEqual(selected, [['own-doc']]);
    const item = app.locals.reminders.list('workspace-a').find(row => row.eventId === 'mid-autumn+national-day');
    assert.equal(item.status, 'completed');
    const draft = store.get('draft', item.draftId, 'workspace-a');
    assert.equal(draft.status, 'local');
    assert.deepEqual(draft.sources, ['own-doc']);
    assert.equal(store.get('draft', item.draftId, 'workspace-b'), null);
  } finally { store.close(); }
});
