const target = Date.parse('2026-10-07T23:00:00+08:00');
const deadline = target + 30 * 60 * 1000;

export async function sendBathReminder({ store, mail, to, origin = '', now = new Date() }) {
  const address = String(to || '').trim().toLowerCase();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(address)) throw new Error('请提供有效的收件邮箱。');
  const time = new Date(now).getTime();
  if (time < target) return { sent: false, reason: 'not-yet' };
  if (time > deadline) return { sent: false, reason: 'expired' };
  const id = `bath-test-20261007-2300:${address}`;
  const record = { status: 'sending', to: address, scheduledAt: '2026-10-07T23:00:00+08:00' };
  const claimed = store.db.prepare('INSERT OR IGNORE INTO records(kind,id,workspace,data,updated) VALUES (?,?,?,?,?)')
    .run('one-off-mail', id, 'server', JSON.stringify(record), Date.now());
  if (!claimed.changes) return { sent: false, reason: 'already-attempted' };
  try {
    const safeOrigin = /^https:\/\/[^\s"<>]+$/i.test(origin) ? origin.replace(/\/$/, '') : '';
    const href = safeOrigin.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    await mail.sendMessage({ to: address, subject: '今晚 23:00 · 记得去洗澡',
      text: `现在是今晚 23:00，记得去洗澡。\n\n这是一封一次性的定时邮件测试。${safeOrigin ? `\n打开工作台：${safeOrigin}` : ''}`,
      html: `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><body style="margin:0;padding:28px;background:#f5f7f3;font-family:Arial,'Microsoft YaHei',sans-serif;color:#284432"><div style="max-width:520px;margin:auto;padding:28px;background:#fff;border:1px solid #e2e9df;border-radius:14px"><p style="color:#63876b;font-size:13px">内容工作台 · 定时邮件测试</p><h1 style="font-size:24px">今晚 23:00，记得去洗澡 🛁</h1><p style="line-height:1.8">这是一封一次性测试邮件。收到它，说明服务器可以按设定时间向真实邮箱发信。</p>${safeOrigin ? `<a href="${href}" style="display:inline-block;margin-top:12px;padding:12px 20px;background:#356b48;color:#fff;text-decoration:none;border-radius:8px">打开内容工作台</a>` : ''}</div></body></html>` });
    store.put('one-off-mail', id, 'server', { ...record, status: 'sent' });
    return { sent: true };
  } catch (error) {
    store.put('one-off-mail', id, 'server', { ...record, status: 'delivery-uncertain' });
    throw error;
  }
}
