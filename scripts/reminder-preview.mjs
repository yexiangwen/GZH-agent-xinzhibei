// Local-only reminder walkthrough. Mail and article generation are simulated;
// the production server continues to use its configured SMTP and model.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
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
app.get('/__preview/mailbox', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  const messages = mailbox.map(item => `<article><h2>${escapeHtml(item.subject)}</h2><small>收件人：${escapeHtml(item.to)}</small><pre>${escapeHtml(item.text).replace(/https?:\/\/[^\s]+/g, value => `<a href="${value}">${value}</a>`)}</pre></article>`).join('');
  res.type('html').send(`<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><meta http-equiv="refresh" content="5"><meta name="viewport" content="width=device-width,initial-scale=1"><title>本机模拟邮箱</title><style>body{font-family:system-ui,sans-serif;max-width:850px;margin:30px auto;padding:16px;color:#263b2c}article{border:1px solid #dbe5d9;border-radius:10px;padding:18px;margin:16px 0}pre{white-space:pre-wrap;word-break:break-all;line-height:1.7}a{color:#376747}</style><h1>本机模拟邮箱</h1><p>这里仅用于测试流程，没有向真实邮箱发送邮件。页面每 5 秒刷新。</p>${messages || '<p>尚无邮件。先在工作台用任意测试邮箱获取验证码。</p>'}</html>`);
});
const server = app.listen(4187, '127.0.0.1', () => console.log('Reminder preview API: http://127.0.0.1:4187/__preview/mailbox'));
const timer = setInterval(() => app.locals.reminders.resume().catch(error => console.error(error.message)), 60 * 60 * 1000);
timer.unref();
const close = () => { clearInterval(timer); server.close(() => { store.close(); rmSync(dataDir, { recursive: true, force: true }); process.exit(0); }); };
process.on('SIGINT', close); process.on('SIGTERM', close);
