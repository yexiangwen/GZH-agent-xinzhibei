import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { AppError } from './domain.mjs';
import { chinaDate, upcomingEvents } from './reminderCalendar.mjs';
import { renderReminderEmail } from './reminderEmail.mjs';
import { normalizeReminderSettings,reminderTestMoment,scheduledReminderEvents } from './reminderSchedule.mjs';

const hash = token => createHash('sha256').update(String(token)).digest('hex');
const customTopic=value=>{if(typeof value!=='string'||!value.trim()||value.trim().length>80||/[\r\n]/.test(value))throw new AppError('请填写 1 至 80 字的专题名称。',422);return value.trim();};
const publicRow = row => row && ({ id: row.id, eventId: row.eventId, eventDate: row.eventDate, eventName: row.eventName, category: row.category, angle: row.angle, status: row.status, draftId: row.draftId, result: row.result ? JSON.parse(row.result) : null, error: row.error, updatedAt: row.updatedAt,isTest:row.eventId.startsWith('test:') });

export function createReminders({ store, mail, origin, generate, clock = () => new Date() }) {
  const db = store.db, active = new Set(),sendingCustom=new Set();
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
  const settings = workspace => normalizeReminderSettings(store.get('reminder-settings', workspace, workspace)||{});
  const saveSettings = (workspace, input) => {
    return store.put('reminder-settings', workspace, workspace, normalizeReminderSettings(input));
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
    if (!['sent','delivery-uncertain'].includes(row.status)) throw new AppError('这个提醒已经处理或链接已使用。', 409);
    const next = choice === 'approve' ? 'queued' : 'skipped';
    const draftId = choice === 'approve' ? randomUUID() : null;
    const claim=db.prepare("UPDATE reminders SET status=?,draftId=?,error=NULL,updatedAt=? WHERE id=? AND status IN ('sent','delivery-uncertain')").run(next, draftId, now().toISOString(), row.id);
    if(!claim.changes)throw new AppError('这个提醒已经处理或链接已使用。',409);
    if(row.eventId.startsWith('custom:')){
      const customId=row.eventId.slice('custom:'.length),custom=store.get('custom-reminder',customId,row.workspace);
      if(custom)store.put('custom-reminder',customId,row.workspace,{...custom,status:'sent',error:null});
    }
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
    await runCustom(workspaceOnly);
    for (const user of db.prepare('SELECT email,workspace FROM users').all()) {
      if (workspaceOnly && user.workspace !== workspaceOnly) continue;
      if (user.email === 'demo@local.invalid') continue;
      const preference = settings(user.workspace);
      if (!preference.enabled) continue;
      for (const event of scheduledReminderEvents(now(),preference).filter(item=>item.due)) {
        const id = `${user.workspace}:${event.id}:${event.date}`;
        if (read(id)) continue;
        // A combined festival email replaces its individual follow-up reminders.
        if (event.category === 'festival' && !event.id.includes('+')) {
          const recent = db.prepare("SELECT eventId FROM reminders WHERE workspace=? AND eventDate>=? AND eventId NOT LIKE 'test:%'").all(user.workspace, chinaDate(new Date(now().getTime() - 7 * 86400000)));
          if (recent.some(item => item.eventId.split('+').includes(event.id))) continue;
        }
        const token = randomBytes(32).toString('base64url');
        const expires = Date.parse(`${event.date}T23:59:59+08:00`);
        const claim=db.prepare('INSERT OR IGNORE INTO reminders (id,workspace,recipient,eventId,eventDate,eventName,category,angle,status,tokenHash,tokenExpires,updatedAt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
          .run(id, user.workspace, user.email, event.id, event.date, event.name, event.category, event.angle, 'sending', hash(token), expires, now().toISOString());
        if(!claim.changes)continue;
        const approve = `${origin}/reminders/decision?token=${encodeURIComponent(token)}&action=approve`;
        try {
          await mail.sendMessage({ to: user.email, subject: `内容工作台 · ${event.name}选题提醒`, ...renderReminderEmail(event, approve) });
          update(id, { status: 'sent' });
        } catch (error) {
          update(id, { status: 'delivery-uncertain', error: '邮件发送结果未确认，请在邮箱核实，系统不会自动重发。' });
        }
      }
    }
  };
  const previewTest=(workspace,input)=>{
    const moment=reminderTestMoment(input),topic=input?.topic===undefined||input.topic===''?null:customTopic(input.topic);
    const events=topic?[{id:'custom-topic',name:topic,date:moment.date,category:'custom',angle:`围绕专题「${topic}」准备内容，只使用用户上传资料中的事实。`,sendAt:moment.simulatedAt,due:true}]:scheduledReminderEvents(moment.now,settings(workspace));
    return {simulatedAt:moment.simulatedAt,date:moment.date,time:moment.time,timeZone:'Asia/Shanghai',events};
  };
  const sendTest=async(user,input)=>{
    const owner=db.prepare('SELECT email FROM users WHERE workspace=?').get(user.workspace);
    if(!owner||owner.email!==user.email||user.email==='demo@local.invalid')throw new AppError('请用自己的已验证邮箱测试提醒。',403);
    if(!mail.read().configured)throw new AppError('邮件服务暂不可用，请联系维护者。',503);
    const preview=previewTest(user.workspace,input),event=preview.events.find(e=>e.id===input.eventId&&e.date===input.eventDate&&e.due);
    if(!event)throw new AppError('所选事件在模拟时间尚未到提醒时间，或不属于当前提醒类别，请重新预览。',422);
    const testId=randomUUID(),eventId=`test:${testId}:${event.id}`,id=`${user.workspace}:${eventId}:${event.date}`,token=randomBytes(32).toString('base64url');
    const test={simulatedAt:preview.simulatedAt,eventId:event.id,eventDate:event.date};
    store.put('reminder-test',id,user.workspace,test);
    if(event.category==='custom')store.put('reminder-context',id,user.workspace,{topic:event.name,materialWorkspace:user.materialWorkspace||user.workspace,isCustom:true});
    db.prepare('INSERT INTO reminders (id,workspace,recipient,eventId,eventDate,eventName,category,angle,status,tokenHash,tokenExpires,updatedAt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(id,user.workspace,user.email,eventId,event.date,event.name,event.category,event.angle,'sending',hash(token),now().getTime()+48*3600000,now().toISOString());
    const approve=`${origin}/reminders/decision?token=${encodeURIComponent(token)}&action=approve`;
    try{await mail.sendMessage({to:user.email,subject:`【测试】内容工作台 · ${event.name}选题提醒`,...renderReminderEmail({...event,test},approve)});update(id,{status:'sent'});}
    catch{update(id,{status:'delivery-uncertain',error:'测试邮件投递结果未确认，请核实收件箱后再测试，避免重复发送。'});}
    return {item:publicRow(read(id)),recipient:user.email,simulatedAt:preview.simulatedAt};
  };
  const customList=workspace=>store.list('custom-reminder',workspace).sort((a,b)=>Number(b.status==='scheduled')-Number(a.status==='scheduled')||a.sendAt.localeCompare(b.sendAt)).slice(0,30);
  const scheduleCustom=(user,input)=>{
    const owner=db.prepare('SELECT email FROM users WHERE workspace=?').get(user.workspace);
    if(!owner||owner.email!==user.email||user.email==='demo@local.invalid')throw new AppError('请用自己的已验证邮箱设置提醒。',403);
    const topic=customTopic(input?.topic),moment=reminderTestMoment(input);
    if(moment.now.getTime()<=now().getTime())throw new AppError('请选择未来的提醒日期和时间。',422);
    if(store.list('custom-reminder',user.workspace).filter(r=>r.status==='scheduled').length>=20)throw new AppError('最多保留 20 个待发送专题提醒，请先取消不用的安排。',422);
    const id=randomUUID();return store.put('custom-reminder',id,user.workspace,{topic,sendAt:moment.simulatedAt,date:moment.date,time:moment.time,status:'scheduled',materialWorkspace:user.materialWorkspace||user.workspace,createdAt:now().toISOString()});
  };
  const cancelCustom=(workspace,id)=>{
    const item=store.get('custom-reminder',id,workspace);if(!item)throw new AppError('提醒不存在。',404);
    if(item.status!=='scheduled')throw new AppError('此提醒已经开始发送，不能取消。',409);
    return store.put('custom-reminder',id,workspace,{...item,status:'cancelled'});
  };
  const runCustom=async workspaceOnly=>{
    for(const record of db.prepare("SELECT id,workspace FROM records WHERE kind='custom-reminder'").all()){
      if(workspaceOnly&&record.workspace!==workspaceOnly)continue;
      const item=store.get('custom-reminder',record.id,record.workspace);
      const reminderId=`${record.workspace}:custom:${item.id}`;
      if(item.status==='sending'){
        const row=read(reminderId);
        if(row&&row.status!=='sending')store.put('custom-reminder',item.id,record.workspace,{...item,status:row.status==='delivery-uncertain'?'delivery-uncertain':'sent',...(row.error?{error:row.error}:{})});
        else if(!sendingCustom.has(item.id)&&now().getTime()-Date.parse(item.sendingAt||item.createdAt)>120000){
          const error='发送过程曾被中断，请先核实收件箱，系统不会自动重复发送。';
          store.put('custom-reminder',item.id,record.workspace,{...item,status:'delivery-uncertain',error});
          if(row)update(reminderId,{status:'delivery-uncertain',error});
        }
        continue;
      }
      if(item.status!=='scheduled'||Date.parse(item.sendAt)>now().getTime())continue;
      const owner=db.prepare('SELECT email FROM users WHERE workspace=?').get(record.workspace);if(!owner||owner.email==='demo@local.invalid')continue;
      const id=`${record.workspace}:custom:${item.id}`,eventId=`custom:${item.id}`,token=randomBytes(32).toString('base64url');
      if(read(id))continue;
      const event={id:eventId,name:item.topic,date:item.date,sendAt:item.sendAt,category:'custom',angle:`围绕专题「${item.topic}」准备内容。提醒日期只是发送安排，不是活动发生日期；事实以用户上传资料为准。`};
      store.put('custom-reminder',item.id,record.workspace,{...item,status:'sending',sendingAt:now().toISOString()});
      store.put('reminder-context',id,record.workspace,{topic:item.topic,materialWorkspace:item.materialWorkspace,isCustom:true});
      db.prepare('INSERT INTO reminders (id,workspace,recipient,eventId,eventDate,eventName,category,angle,status,tokenHash,tokenExpires,updatedAt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(id,record.workspace,owner.email,eventId,event.date,event.name,event.category,event.angle,'sending',hash(token),now().getTime()+48*3600000,now().toISOString());
      const approve=`${origin}/reminders/decision?token=${encodeURIComponent(token)}&action=approve`;
      sendingCustom.add(item.id);
      try{await mail.sendMessage({to:owner.email,subject:`内容工作台 · ${item.topic}专题提醒`,...renderReminderEmail(event,approve)});update(id,{status:'sent'});store.put('custom-reminder',item.id,record.workspace,{...item,status:'sent'});}
      catch{const error='邮件投递结果未确认，请检查收件箱，系统不会自动重复发送。';update(id,{status:'delivery-uncertain',error});store.put('custom-reminder',item.id,record.workspace,{...item,status:'delivery-uncertain',error});}
      finally{sendingCustom.delete(item.id);}
    }
  };
  const runPending = async () => {
    for (const row of db.prepare("SELECT * FROM reminders WHERE status IN ('queued','generating') ORDER BY eventDate,id").all()) {
      if (active.has(row.id)) continue;
      active.add(row.id);
      try {
        update(row.id, { status: 'generating', error: null });
        const result = await generate({...read(row.id),test:store.get('reminder-test',row.id,row.workspace)||null,context:store.get('reminder-context',row.id,row.workspace)||null});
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
          await mail.sendMessage({ to: done.recipient, subject: `${done.eventId.startsWith('test:')?'【测试】':''}内容工作台 · ${done.eventName}草稿${done.status === 'completed' ? '已生成' : '生成失败'}`, text: done.status === 'completed' ? `草稿已保存，请检查内容后再决定是否发布：${link}\n${JSON.parse(done.result || '{}').note || ''}` : `本次草稿未生成：${done.error}\n请到内容工作台检查素材和模型配置。` });
        } catch { /* Keep the draft status; do not repeat an uncertain email delivery. */ }
      }
    }
  };
  return { settings, saveSettings, list, lookup, respond, retry, tick, runPending,previewTest,sendTest,customList,scheduleCustom,cancelCustom,upcoming:workspace=>scheduledReminderEvents(now(),settings(workspace)), resume: async () => { await tick(); await runPending(); } };
}
