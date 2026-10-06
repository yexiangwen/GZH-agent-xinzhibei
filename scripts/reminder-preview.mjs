// Local-only reminder walkthrough. Mail and article generation are simulated;
// the production server continues to use its configured SMTP and model.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createStore } from '../server/store.mjs';
import { createApp } from '../server/app.mjs';
import { escapeHtml } from '../server/domain.mjs';

const dataDir = mkdtempSync(path.join(tmpdir(), 'studio-reminder-preview-'));
const store = createStore(path.join(dataDir, 'preview.sqlite'));
const mailbox = [];
const mail = {
  read: () => ({ configured: true }),
  send: async (to, code) => { mailbox.unshift({ to, subject: '登录验证码（本机模拟）', text: `验证码：${code}` }); },
  sendMessage: async message => { mailbox.unshift(message); },
};
const app = createApp({
  mode: 'live', secret: 'local-reminder-preview-secret-2026-10', origin: 'http://127.0.0.1:4186',
  uploadDir: path.join(dataDir, 'uploads'), mail, aiKey: 'preview-only', aiBase: 'https://example.invalid/v1', aiModel: 'preview-only',
  reminderClock: () => new Date('2026-09-24T04:00:00Z'),
  reminderPreviewDate: '2026-09-24',
  articleGenerator: async (_model, { assets, prompt }) => ({
    title: '中秋与国庆的内容草稿', digest: '本机预览生成的示例草稿，请人工核对。',
    coverAssetId: null, sections: [{ heading: '内容方向', text: `请结合实际活动资料完善本篇文章。\n${prompt.slice(0, 150)}`, imageId: null }],
    sources: assets.map(asset => asset.id), missingFacts: ['本机预览使用模拟模型，活动事实与图片需人工核对。'],
  }),
}, store);
app.post('/__preview/start', async (_req, res, next) => {
  try {
    const email = `preview-${randomUUID()}@example.test`;
    const endpoint = 'http://127.0.0.1:4187/api/auth/';
    const headers = { 'Content-Type': 'application/json' };
    const requested = await fetch(`${endpoint}code`, { method: 'POST', headers, body: JSON.stringify({ email }) });
    if (!requested.ok) throw new Error('无法准备预览账号。');
    const code = mailbox.find(item => item.to === email)?.text.match(/\d{6}/)?.[0];
    if (!code) throw new Error('未找到预览验证码。');
    const verified = await fetch(`${endpoint}verify`, { method: 'POST', headers, body: JSON.stringify({ email, code }) });
    if (!verified.ok) throw new Error('预览登录失败。');
    res.setHeader('Set-Cookie', verified.headers.get('set-cookie'));
    res.redirect(303, 'http://127.0.0.1:4186/');
  } catch (error) { next(error); }
});
app.get('/__preview/mailbox', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  const messages = mailbox.map(item => `<article><h2>${escapeHtml(item.subject)}</h2><small>收件人：${escapeHtml(item.to)}</small><pre>${escapeHtml(item.text).replace(/https?:\/\/[^\s]+/g, value => `<a href="${value}">${value}</a>`)}</pre></article>`).join('');
  res.type('html').send(`<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><meta http-equiv="refresh" content="5"><meta name="viewport" content="width=device-width,initial-scale=1"><title>本机模拟邮箱</title><style>body{font-family:system-ui,sans-serif;max-width:850px;margin:30px auto;padding:16px;color:#263b2c}article{border:1px solid #dbe5d9;border-radius:10px;padding:18px;margin:16px 0}pre{white-space:pre-wrap;word-break:break-all;line-height:1.7}a{color:#376747}button{background:#38694b;color:white;border:0;border-radius:8px;padding:12px 18px;cursor:pointer}</style><h1>本机模拟邮箱</h1><p>这里仅用于测试流程，没有向真实邮箱发送邮件。页面每 5 秒刷新。</p><form method="post" action="/__preview/start"><button type="submit">一键进入节日提醒预览</button></form>${messages || '<p>尚无提醒邮件。进入工作台后，在设置里开启节日提醒并点“立即检查”。</p>'}</html>`);
});
const server = app.listen(4187, '127.0.0.1', () => console.log('Reminder preview API: http://127.0.0.1:4187/__preview/mailbox'));
const timer = setInterval(() => app.locals.reminders.resume().catch(error => console.error(error.message)), 60 * 60 * 1000);
timer.unref();
const close = () => { clearInterval(timer); server.close(() => { store.close(); rmSync(dataDir, { recursive: true, force: true }); process.exit(0); }); };
process.on('SIGINT', close); process.on('SIGTERM', close);
