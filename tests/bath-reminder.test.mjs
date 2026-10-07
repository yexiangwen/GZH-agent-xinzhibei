import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../server/store.mjs';
import { sendBathReminder } from '../server/bathReminder.mjs';

test('bath reminder sends once at 23:00 China time and stays off the page', async () => {
  const store = createStore(':memory:');
  const sent = [];
  const mail = { sendMessage: async message => sent.push(message) };
  try {
    const before = await sendBathReminder({ store, mail, to: 'reader@example.com', now: new Date('2026-10-07T22:59:00+08:00') });
    assert.equal(before.sent, false);
    const first = await sendBathReminder({ store, mail, to: 'reader@example.com', origin: 'https://example.com', now: new Date('2026-10-07T23:00:00+08:00') });
    const second = await sendBathReminder({ store, mail, to: 'reader@example.com', now: new Date('2026-10-07T23:01:00+08:00') });
    assert.equal(first.sent, true);
    assert.equal(second.sent, false);
    assert.equal(sent.length, 1);
    assert.match(sent[0].text, /洗澡/);
    assert.match(sent[0].html, /打开内容工作台/);
    assert.equal(sent[0].to, 'reader@example.com');
  } finally { store.close(); }
});
