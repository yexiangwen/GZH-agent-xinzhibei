import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { AppError } from './domain.mjs';
import { chinaDate, upcomingEvents } from './reminderCalendar.mjs';

const allowedCategories = new Set(['festival', 'solarTerm']);
const hash = token => createHash('sha256').update(String(token)).digest('hex');
const publicRow = row => row && ({ id: row.id, eventId: row.eventId, eventDate: row.eventDate, eventName: row.eventName, category: row.category, angle: row.angle, status: row.status, draftId: row.draftId, result: row.result ? JSON.parse(row.result) : null, error: row.error, updatedAt: row.updatedAt });

export function createReminders({ store, mail, origin, generate, clock = () => new Date() }) {
  const db = store.db, active = new Set();
  db.exec(`CREATE TABLE IF NOT EXISTS reminders (
    id TEXT PRIMARY KEY, workspace TEXT NOT NULL, recipient TEXT NOT NULL,
    eventId TEXT NOT NULL, eventDate TEXT NOT NULL, eventName TEXT NOT NULL,
    category TEXT NOT NULL, angle TEXT NOT NULL, status TEXT NOT NULL,
    tokenHash TEXT NOT NULL UNIQUE, tokenExpires INTEGER NOT NULL,
    draftId TEXT, result TEXT, error TEXT, completionSent INTEGER NOT NULL DEFAULT 0,
    updatedAt TEXT NOT NULL,
    UNIQUE(workspace,eventId,eventDate)
  ); CREATE INDEX IF NOT EXISTS reminder_workspace ON reminders(workspace,eventDate);`);
  const now = () => new Date(clock());
  const read = id => db.prepare('SELECT * FROM reminders WHERE id=?').get(id);
  const update = (id, fields) => {
    const pairs = Object.keys(fields).map(key => `${key}=?`).join(',');
    db.prepare(`UPDATE reminders SET ${pairs},updatedAt=? WHERE id=?`).run(...Object.values(fields), now().toISOString(), id);
    return read(id);
  };
  const byToken = token => db.prepare('SELECT * FROM reminders WHERE tokenHash=?').get(hash(token));
  const settings = workspace => store.get('reminder-settings', workspace, workspace) || { enabled: false, categories: ['festival'] };
  const saveSettings = (workspace, input) => {
    const categories = [...new Set(Array.isArray(input?.categories) ? input.categories : [])];
    if (categories.some(category => !allowedCategories.has(category))) throw new AppError('提醒类别无效。', 422);
    return store.put('reminder-settings', workspace, workspace, { enabled: input?.enabled === true, categories });
  };
  const list = workspace => db.prepare('SELECT * FROM reminders WHERE workspace=? ORDER BY eventDate DESC LIMIT 30').all(workspace).map(publicRow);
  const lookup = token => {
    if (!token || typeof token !== 'string' || token.length > 128) throw new AppError('提醒链接无效。', 404);
    const row = byToken(token);
    if (!row) throw new AppError('提醒链接无效。', 404);
    return { ...publicRow(row), expired: now().getTime() > row.tokenExpires };
  };
  const respond = (token, choice) => {
    if (!['approve', 'skip'].includes(choice)) throw new AppError('请选择生成或跳过。', 422);
    const row = byToken(token);
    if (!row) throw new AppError('提醒链接无效。', 404);
    if (now().getTime() > row.tokenExpires) throw new AppError('提醒链接已过期。', 410);
    if (row.status !== 'sent') throw new AppError('这个提醒已经处理或链接已使用。', 409);
    const next = choice === 'approve' ? 'queued' : 'skipped';
    const draftId = choice === 'approve' ? randomUUID() : null;
    db.prepare('UPDATE reminders SET status=?,draftId=?,updatedAt=? WHERE id=? AND status=?').run(next, draftId, now().toISOString(), row.id, 'sent');
    return publicRow(read(row.id));
  };
  const retry = (workspace, id) => {
    const row = read(id);
    if (!row || row.workspace !== workspace) throw new AppError('提醒不存在。', 404);
    if (row.status !== 'failed') throw new AppError('当前提醒不能重试。', 409);
    return publicRow(update(id, { status: 'queued', error: null, completionSent: 0 }));
  };
  const tick = async (workspaceOnly = null) => {
    if (!mail.read().configured) return;
    const events = upcomingEvents(now(), 7);
    for (const user of db.prepare('SELECT email,workspace FROM users').all()) {
      if (workspaceOnly && user.workspace !== workspaceOnly) continue;
      if (user.email === 'demo@local.invalid') continue;
      const preference = settings(user.workspace);
      if (!preference.enabled) continue;
      for (const event of events.filter(item => preference.categories.includes(item.category))) {
        const id = `${user.workspace}:${event.id}:${event.date}`;
        if (read(id)) continue;
        // A combined festival email replaces its individual follow-up reminders.
        if (event.category === 'festival' && !event.id.includes('+')) {
          const recent = db.prepare('SELECT eventId FROM reminders WHERE workspace=? AND eventDate>=?').all(user.workspace, chinaDate(new Date(now().getTime() - 7 * 86400000)));
          if (recent.some(item => item.eventId.split('+').includes(event.id))) continue;
        }
        const token = randomBytes(32).toString('base64url');
        const expires = Date.parse(`${event.date}T23:59:59+08:00`);
        const claim=db.prepare('INSERT OR IGNORE INTO reminders (id,workspace,recipient,eventId,eventDate,eventName,category,angle,status,tokenHash,tokenExpires,updatedAt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
          .run(id, user.workspace, user.email, event.id, event.date, event.name, event.category, event.angle, 'sending', hash(token), expires, now().toISOString());
        if(!claim.changes)continue;
        const approve = `${origin}/reminders/decision?token=${encodeURIComponent(token)}&action=approve`;
        const skip = `${origin}/reminders/decision?token=${encodeURIComponent(token)}&action=skip`;
        try {
          await mail.sendMessage({ to: user.email, subject: `内容工作台 · ${event.name}选题提醒`, text: `${event.name}将在 ${event.date} 到来。\n建议方向：${event.angle}\n\n生成一篇待审核草稿：${approve}\n本次跳过：${skip}\n\n打开链接后仍需点击确认，不会自动发布公众号。` });
          update(id, { status: 'sent' });
        } catch (error) {
          update(id, { status: 'delivery-uncertain', error: '邮件发送结果未确认，请在邮箱核实，系统不会自动重发。' });
        }
      }
    }
  };
  const runPending = async () => {
    for (const row of db.prepare("SELECT * FROM reminders WHERE status IN ('queued','generating') ORDER BY eventDate,id").all()) {
      if (active.has(row.id)) continue;
      active.add(row.id);
      try {
        update(row.id, { status: 'generating', error: null });
        const result = await generate(read(row.id));
        update(row.id, { status: 'completed', draftId: result?.draftId || row.draftId, result: JSON.stringify(result || {}) });
      } catch (error) {
        update(row.id, { status: 'failed', error: error?.message || '生成草稿失败。' });
      } finally {
        active.delete(row.id);
      }
      const done = read(row.id);
      if (!done.completionSent) {
        update(row.id, { completionSent: 1 });
        const link = done.draftId ? `${origin}/drafts/${encodeURIComponent(done.draftId)}` : `${origin}/`;
        try {
          await mail.sendMessage({ to: done.recipient, subject: `内容工作台 · ${done.eventName}草稿${done.status === 'completed' ? '已生成' : '生成失败'}`, text: done.status === 'completed' ? `草稿已保存，请检查内容后再决定是否发布：${link}\n${JSON.parse(done.result || '{}').note || ''}` : `本次草稿未生成：${done.error}\n请到内容工作台检查素材和模型配置。` });
        } catch { /* Keep the draft status; do not repeat an uncertain email delivery. */ }
      }
    }
  };
  return { settings, saveSettings, list, lookup, respond, retry, tick, runPending, resume: async () => { await tick(); await runPending(); } };
}
