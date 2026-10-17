import { useEffect, useRef,useState } from 'react';
import { api } from '../api.js';
import { CustomReminderForm } from './CustomReminderForm.jsx';

const statusNames = { sent: '已发送', queued: '等待生成', generating: '生成中', completed: '草稿已生成', failed: '生成失败', skipped: '已跳过', 'delivery-uncertain': '邮件结果待核实', sending: '发送中' };

export function ReminderSettings({ user }) {
  const [data, setData] = useState(null), [busy, setBusy] = useState(''), [message, setMessage] = useState('');
  const [topics,setTopics]=useState([]),[custom,setCustom]=useState({topic:'',date:new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date(Date.now()+86400000)),time:'09:00'});
  const context=useRef(0);
  useEffect(() => {const current=++context.current;setData(null);setTopics([]);setMessage('');setBusy('');setCustom(value=>({...value,topic:''}));Promise.all([api('/reminders/settings'),api('/material-topics').catch(()=>({topics:[]}))]).then(([state,options])=>{if(current!==context.current)return;setData(state);setTopics(options.topics.map(item=>item.topicPath.join(' / ')));}).catch(error=>{if(current===context.current)setMessage(error.message);});return()=>{context.current++;};}, [user?.workspace,user?.materialWorkspace]);
  const settings = data?.settings || { enabled: false, categories: ['festival','weekend'],leadDays:1,sendTime:'09:00' };
  const realAccount = Boolean(user && user.email !== 'demo@local.invalid');
  async function save(next) {
    if(busy)return;const current=context.current;
    setBusy('save'); setMessage('');
    try { const state=await api('/reminders/settings', { method: 'PUT', body: next });if(current===context.current){setData(state);setMessage('提醒设置已保存。');} }
    catch (error) { if(current===context.current)setMessage(error.message); }
    finally { if(current===context.current)setBusy(''); }
  }
  async function check() {
    if(busy)return;const current=context.current;
    setBusy('check'); setMessage('');
    try { const result = await api('/reminders/check', { method: 'POST' });if(current===context.current){setData(result);setMessage(result.previewDate ? '已检查近期节日；提醒只会进入本机模拟收件箱，不会发送到真实邮箱。' : '已检查已到发送时间的提醒；符合条件的邮件会发到你的登录邮箱。');} }
    catch (error) { if(current===context.current)setMessage(error.message); }
    finally { if(current===context.current)setBusy(''); }
  }
  async function sendTestEmail() {
    if(busy)return;const current=context.current;
    setBusy('test-email'); setMessage('');
    try { const result = await api('/reminders/test-email', { method: 'POST' });if(current===context.current)setMessage(`邮件服务已接受发往 ${result.recipient} 的测试邮件；请检查收件箱和垃圾箱。`); }
    catch (error) { if(current===context.current)setMessage(error.message); }
    finally { if(current===context.current)setBusy(''); }
  }
  async function retry(id) {
    if(busy)return;const current=context.current;
    setBusy(id); setMessage('');
    try { const state=await api(`/reminders/${encodeURIComponent(id)}/retry`, { method: 'POST' });if(current===context.current){setData(state);setMessage('已重新排队生成草稿。');} }
    catch (error) { if(current===context.current)setMessage(error.message); }
    finally { if(current===context.current)setBusy(''); }
  }
  function category(name) { const categories = settings.categories.includes(name) ? settings.categories.filter(item => item !== name) : [...settings.categories, name]; save({ ...settings, categories }); }
  async function customAction(kind,id){
    if(busy)return;const current=context.current,input={...custom};setBusy(kind);setMessage('');
    try{
     if(kind==='date-test'){
      if(!input.topic.trim()||!input.date||!input.time)throw new Error('请先填写专题、日期和时间。');
      const preview=await api('/reminders/test-preview',{method:'POST',body:input});if(current!==context.current)return;
      const event=preview.events.find(item=>item.due);if(!event)throw new Error('这个模拟时间没有可发送的提醒。');
      const result=await api('/reminders/test-send',{method:'POST',body:{...input,eventId:event.id,eventDate:event.date}});if(current!==context.current)return;
      setMessage(result.item.status==='sent'?(data?.previewDate?'测试提醒已写入本机模拟收件箱，未发送真实邮件。':`测试提醒已交给邮件服务，收件人 ${result.recipient}。请检查邮箱并点“接受”，验证 AI 草稿生成。`):result.item.error||'投递结果待核实，请先检查收件箱。');
      const state=await api('/reminders/settings');if(current===context.current)setData(state);
     }else{
      const state=await api(kind==='schedule'?'/reminders/custom':`/reminders/custom/${encodeURIComponent(id)}`,{method:kind==='schedule'?'POST':'DELETE',...(kind==='schedule'?{body:input}:{})});
      if(current===context.current){setData(state);setMessage(kind==='schedule'?`已安排「${input.topic}」于 ${input.date} ${input.time}（北京时间）提醒。`:'已取消这次定时提醒。');}
     }
    }catch(error){if(current===context.current)setMessage(error.message);}finally{if(current===context.current)setBusy('');}
  }
  return <section className="model-settings reminder-settings">
    <h2>专题与节日提醒</h2>
    {data?.previewDate && <p className="notice" role="status">这是本机模拟预览，日期设为 {data.previewDate}。不会向真实邮箱发送邮件。<a href={data.previewMailboxUrl} target="_blank" rel="noreferrer">打开模拟收件箱</a></p>}
    <CustomReminderForm value={custom} topics={topics} schedules={data?.custom||[]} disabled={!realAccount||!data||Boolean(busy)} emailConfigured={data?.emailConfigured} busy={busy} onChange={(key,value)=>{setCustom(old=>({...old,[key]:value}));setMessage('');}} onSchedule={event=>{event.preventDefault();customAction('schedule');}} onTest={()=>customAction('date-test')} onCancel={id=>customAction('cancel',id)}/>
    {message && <p className="reminder-feedback" role="status">{message}</p>}
    <h3 className="reminder-auto-title">自动节日与周末提醒</h3>
    <p className="helper">默认提前 {settings.leadDays??1} 天的 {settings.sendTime||'09:00'}（北京时间）发到登录邮箱；周六、周日合为一次周末提醒，默认周五 09:00 发送。相近节日可合成一个选题，节气可选。</p>
    {!realAccount && <p className="helper">请先用真实邮箱登录，才能收到提醒。</p>}
    <label className="reminder-option"><input type="checkbox" checked={settings.enabled} disabled={!realAccount || !data?.emailConfigured || Boolean(busy)} onChange={event => save({ ...settings, enabled: event.target.checked })}/> 开启邮件提醒</label>
    <div className="reminder-categories"><label><input type="checkbox" checked={settings.categories.includes('festival')} disabled={!realAccount || !data || Boolean(busy)} onChange={() => category('festival')}/> 节日</label><label><input type="checkbox" checked={settings.categories.includes('weekend')} disabled={!realAccount || !data || Boolean(busy)} onChange={() => category('weekend')}/> 周末</label><label><input type="checkbox" checked={settings.categories.includes('solarTerm')} disabled={!realAccount || !data || Boolean(busy)} onChange={() => category('solarTerm')}/> 节气</label></div>
    {!data?.emailConfigured && <p className="helper">当前服务器的邮件服务尚未配置，提醒暂不可发送。</p>}
    <button className="secondary" type="button" disabled={!realAccount || !settings.enabled || !data?.emailConfigured || Boolean(busy)} onClick={check}>{busy === 'check' ? '正在检查…' : '立即检查近期提醒'}</button>
    {!data?.previewDate && <button className="secondary" type="button" disabled={!realAccount || !data?.emailConfigured || Boolean(busy)} onClick={sendTestEmail}>{busy === 'test-email' ? '正在发送…' : '发送测试邮件到我的邮箱'}</button>}
    {!!data?.upcoming?.length && <div className="reminder-list"><h3>近期日期</h3><ul>{data.upcoming.slice(0, 8).map(event => <li key={`${event.id}:${event.date}`}>{event.date} · {event.name} · 提醒 {event.sendAt?.slice(0,16).replace('T',' ')}</li>)}</ul></div>}
    {!!data?.history?.length && <div className="reminder-list"><h3>提醒记录</h3><ul>{data.history.slice(0, 8).map(item => <li key={item.id}>{item.isTest?'【测试】':''}{item.eventDate} · {item.eventName} · {data.previewDate && item.status === 'sent' ? '已写入模拟收件箱' : statusNames[item.status] || item.status}{item.error ? `（${item.error}）` : ''}{item.status === 'failed' && <button className="text-button" type="button" disabled={Boolean(busy)} onClick={() => retry(item.id)}>重试生成</button>}</li>)}</ul></div>}
  </section>;
}
