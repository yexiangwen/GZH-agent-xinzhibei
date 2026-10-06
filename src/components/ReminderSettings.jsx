import { useEffect, useState } from 'react';
import { api } from '../api.js';

const statusNames = { sent: '已发送', queued: '等待生成', generating: '生成中', completed: '草稿已生成', failed: '生成失败', skipped: '已跳过', 'delivery-uncertain': '邮件结果待核实', sending: '发送中' };

export function ReminderSettings({ user }) {
  const [data, setData] = useState(null), [busy, setBusy] = useState(''), [message, setMessage] = useState('');
  useEffect(() => { api('/reminders/settings').then(setData).catch(error => setMessage(error.message)); }, [user?.workspace]);
  const settings = data?.settings || { enabled: false, categories: ['festival'] };
  const realAccount = Boolean(user && user.email !== 'demo@local.invalid');
  async function save(next) {
    setBusy('save'); setMessage('');
    try { setData(await api('/reminders/settings', { method: 'PUT', body: next })); setMessage('提醒设置已保存。'); }
    catch (error) { setMessage(error.message); }
    finally { setBusy(''); }
  }
  async function check() {
    setBusy('check'); setMessage('');
    try { const result = await api('/reminders/check', { method: 'POST' }); setData(result); setMessage(result.previewDate ? '已检查近期节日；提醒只会进入本机模拟收件箱，不会发送到真实邮箱。' : '已检查近期节日；符合条件的提醒会发到你的登录邮箱。'); }
    catch (error) { setMessage(error.message); }
    finally { setBusy(''); }
  }
  async function sendTestEmail() {
    setBusy('test-email'); setMessage('');
    try { const result = await api('/reminders/test-email', { method: 'POST' }); setMessage(`邮件服务已接受发往 ${result.recipient} 的测试邮件；请检查收件箱和垃圾箱。`); }
    catch (error) { setMessage(error.message); }
    finally { setBusy(''); }
  }
  async function retry(id) {
    setBusy(id); setMessage('');
    try { setData(await api(`/reminders/${encodeURIComponent(id)}/retry`, { method: 'POST' })); setMessage('已重新排队生成草稿。'); }
    catch (error) { setMessage(error.message); }
    finally { setBusy(''); }
  }
  function category(name) { const categories = settings.categories.includes(name) ? settings.categories.filter(item => item !== name) : [...settings.categories, name]; save({ ...settings, categories }); }
  return <section className="model-settings reminder-settings">
    <h2>节日选题提醒</h2>
    {data?.previewDate && <p className="notice" role="status">这是本机模拟预览，日期设为 {data.previewDate}。不会向真实邮箱发送邮件。<a href="http://127.0.0.1:4187/__preview/mailbox" target="_blank" rel="noreferrer">打开模拟收件箱</a></p>}
    <p className="helper">相近节日会合成一个选题，例如“中秋节 × 国庆节”。{data?.previewDate ? '提醒写入模拟收件箱；' : '提前约 7 天发到登录邮箱；'}节气可选。同意后生成待审核草稿。</p>
    {!realAccount && <p className="helper">请先用真实邮箱登录，才能收到提醒。</p>}
    <label className="reminder-option"><input type="checkbox" checked={settings.enabled} disabled={!realAccount || !data?.emailConfigured || Boolean(busy)} onChange={event => save({ ...settings, enabled: event.target.checked })}/> 开启邮件提醒</label>
    <div className="reminder-categories"><label><input type="checkbox" checked={settings.categories.includes('festival')} disabled={!realAccount || Boolean(busy)} onChange={() => category('festival')}/> 节日</label><label><input type="checkbox" checked={settings.categories.includes('solarTerm')} disabled={!realAccount || Boolean(busy)} onChange={() => category('solarTerm')}/> 节气</label></div>
    {!data?.emailConfigured && <p className="helper">当前服务器的邮件服务尚未配置，提醒暂不可发送。</p>}
    <button className="secondary" type="button" disabled={!realAccount || !settings.enabled || !data?.emailConfigured || Boolean(busy)} onClick={check}>{busy === 'check' ? '正在检查…' : '立即检查近期提醒'}</button>
    {!data?.previewDate && <button className="secondary" type="button" disabled={!realAccount || !data?.emailConfigured || Boolean(busy)} onClick={sendTestEmail}>{busy === 'test-email' ? '正在发送…' : '发送测试邮件到我的邮箱'}</button>}
    {message && <p className="helper" role="status">{message}</p>}
    {!!data?.upcoming?.length && <div className="reminder-list"><h3>近期日期</h3><ul>{data.upcoming.slice(0, 8).map(event => <li key={`${event.id}:${event.date}`}>{event.date} · {event.name}</li>)}</ul></div>}
    {!!data?.history?.length && <div className="reminder-list"><h3>提醒记录</h3><ul>{data.history.slice(0, 8).map(item => <li key={item.id}>{item.eventDate} · {item.eventName} · {data.previewDate && item.status === 'sent' ? '已写入模拟收件箱' : statusNames[item.status] || item.status}{item.error ? `（${item.error}）` : ''}{item.status === 'failed' && <button className="text-button" type="button" disabled={Boolean(busy)} onClick={() => retry(item.id)}>重试生成</button>}</li>)}</ul></div>}
  </section>;
}
