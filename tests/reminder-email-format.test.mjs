import test from 'node:test';
import assert from 'node:assert/strict';
import { renderReminderEmail } from '../server/reminderEmail.mjs';

test('reminder mail has safe buttons and text links', () => {
  const result = renderReminderEmail({ name: '中秋节 × 国庆节', date: '2026-09-25', angle: '<测试>' }, 'https://example.com/approve?a=1&b=2', 'https://example.com/skip');
  assert.match(result.html, /生成待审核草稿/);
  assert.match(result.html, /忽略本次，无需操作/);
  assert.doesNotMatch(result.html, /href=.*skip/);
  assert.match(result.html, /&lt;测试&gt;/);
  assert.match(result.html, /a=1&amp;b=2/);
  assert.match(result.text, /https:\/\/example.com\/approve\?a=1&b=2/);
  assert.doesNotMatch(result.html, /<测试>/);
});
