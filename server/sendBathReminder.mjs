import 'dotenv/config';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from './store.mjs';
import { createMailSettings } from './mail-settings.mjs';
import { sendBathReminder } from './bathReminder.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, '.data');
const secretFile = path.join(dataDir, 'session-secret');
const secret = process.env.SESSION_SECRET || (existsSync(secretFile) ? readFileSync(secretFile, 'utf8') : '');
if (!secret) throw new Error('找不到当前服务的 SESSION_SECRET。');
const store = createStore(path.join(dataDir, 'studio.sqlite'));
try {
  const mail = createMailSettings(store, {
    secret, smtpHost: process.env.SMTP_HOST, smtpPort: Number(process.env.SMTP_PORT || 587),
    smtpUser: process.env.SMTP_USER, smtpPass: process.env.SMTP_PASS, smtpFrom: process.env.SMTP_FROM,
  });
  if (!mail.read().configured) throw new Error('邮件服务未配置。');
  const result = await sendBathReminder({ store, mail, to: process.argv[2], origin: process.env.APP_ORIGIN || '' });
  console.log(result.sent ? '一次性提醒已交给邮件服务。' : `未发送：${result.reason}`);
  if (result.reason === 'not-yet' || result.reason === 'expired') process.exitCode = 1;
} finally {
  store.close();
}
