import { AppError } from './domain.mjs';
import { chinaDate,upcomingEvents } from './reminderCalendar.mjs';

const categories=new Set(['festival','solarTerm','weekend']);
export function normalizeReminderSettings(input={}){
 const selected=input.categories===undefined?['festival','weekend']:[...new Set(Array.isArray(input.categories)?input.categories:[])];
 if(selected.some(value=>!categories.has(value)))throw new AppError('提醒类别无效。',422);
 const leadDays=input.leadDays===undefined?1:input.leadDays,sendTime=input.sendTime===undefined?'09:00':input.sendTime;
 if(!Number.isInteger(leadDays)||leadDays<0||leadDays>7)throw new AppError('提前天数应为 0 至 7 天。',422);
 if(typeof sendTime!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(sendTime))throw new AppError('请选择有效的提醒时间。',422);
 return {enabled:input.enabled===true,categories:selected,leadDays,sendTime,timeZone:'Asia/Shanghai'};
}
export function reminderTestMoment(input){
 const date=input?.date,time=input?.time;
 if(typeof date!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(date)||typeof time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw new AppError('请选择有效的测试日期和时间（北京时间）。',422);
 const parsed=new Date(`${date}T${time}:00+08:00`);
 if(!Number.isFinite(parsed.getTime())||chinaDate(parsed)!==date)throw new AppError('测试日期无效。',422);
 return {date,time,simulatedAt:`${date}T${time}:00+08:00`,now:parsed};
}
export function scheduledReminderEvents(reference,preference,days=14){
 const settings=normalizeReminderSettings(preference),today=chinaDate(reference),events=upcomingEvents(reference,days);
 if(settings.categories.includes('weekend')){
  const base=new Date(`${today}T00:00:00Z`);
  for(let i=0;i<=days;i++){
   const date=new Date(base.getTime()+i*86400000);
   if(date.getUTCDay()===6)events.push({id:'weekend',name:'周末',date:date.toISOString().slice(0,10),category:'weekend',angle:'围绕周末休闲、陪伴或生活方式，结合用户真实上传资料准备内容；不要虚构活动或营业安排。'});
  }
 }
 return events.filter(event=>settings.categories.includes(event.category)).map(event=>{
  const sendDate=new Date(Date.parse(`${event.date}T00:00:00Z`)-settings.leadDays*86400000).toISOString().slice(0,10),sendAt=`${sendDate}T${settings.sendTime}:00+08:00`;
  return {...event,sendAt,due:reference.getTime()>=Date.parse(sendAt)};
 }).sort((a,b)=>a.date.localeCompare(b.date));
}
