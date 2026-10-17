const names={scheduled:'待发送',sending:'发送中',sent:'已发送',cancelled:'已取消','delivery-uncertain':'投递待核实'};
export function CustomReminderForm({value,topics=[],schedules=[],disabled=false,emailConfigured=true,busy='',onChange,onSchedule,onTest,onCancel}){
 return <div className="custom-reminder-panel">
  <div><h3>自定义专题提醒</h3><p className="helper">自己选择专题和发送时间。收到邮件后点“接受”，再由 AI 生成待审核草稿。</p></div>
  <form onSubmit={onSchedule}><fieldset disabled={disabled}>
   <label className="reminder-topic-label">提醒专题<input aria-label="提醒专题" list="reminder-topic-suggestions" value={value.topic} required maxLength={80} placeholder="选择素材库专题，或输入自己的主题" onChange={e=>onChange('topic',e.target.value)}/></label>
   <datalist id="reminder-topic-suggestions">{topics.map(topic=><option key={topic} value={topic}/>)}</datalist>
   <div className="reminder-date-fields"><label>提醒日期<input type="date" aria-label="提醒日期" value={value.date} required onChange={e=>onChange('date',e.target.value)}/></label><label>提醒时间 · 北京时间<input type="time" aria-label="提醒时间" value={value.time} required onChange={e=>onChange('time',e.target.value)}/></label></div>
   <div className="model-buttons"><button type="submit" className="primary">{busy==='schedule'?'正在保存…':'保存定时提醒'}</button><button type="button" className="secondary" disabled={!emailConfigured} onClick={onTest}>{busy==='date-test'?'正在发送…':'立即发测试提醒'}</button></div>
   <p className="helper">定时提醒按北京时间发送；立即测试会现在发邮件，所填日期和专题用于测试场景。两者都只发给自己的登录邮箱。</p>
  </fieldset></form>
  {!!schedules.length&&<div className="reminder-list"><h3>已安排的提醒</h3><ul>{schedules.slice(0,10).map(item=><li key={item.id}><span><strong>{item.topic}</strong> · {item.sendAt.slice(0,16).replace('T',' ')} · {names[item.status]||item.status}</span>{item.status==='scheduled'&&<button type="button" className="text-button" disabled={disabled} onClick={()=>onCancel(item.id)}>取消此提醒</button>}{item.error&&<small>{item.error}</small>}</li>)}</ul></div>}
 </div>;
}
