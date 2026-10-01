import lunar from 'lunar-javascript';
import { AppError } from './domain.mjs';
export function seasonAt(date=new Date()) {
  const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(date);
  const v=Object.fromEntries(parts.map(p=>[p.type,p.value]));
  const solar=lunar.Solar.fromYmdHms(+v.year,+v.month,+v.day,+v.hour,+v.minute,+v.second),l=solar.getLunar();
  const prev=l.getPrevJieQi(),next=l.getNextJieQi();
  return {date:`${v.year}-${v.month}-${v.day}`,timezone:'Asia/Shanghai',lunar:`${l.getMonthInChinese()}月${l.getDayInChinese()}`,current:{name:prev.getName(),date:prev.getSolar().toYmdHms()},next:{name:next.getName(),date:next.getSolar().toYmdHms()},festivals:[...solar.getFestivals(),...l.getFestivals()]};
}
export function createInspiration(config,store) {
  let pending=null;
  const read=()=>store.get('cache','trends','system')||{items:[],fetchedAt:null,error:null};
  const refresh=async(force=false)=>{
    if(!config.tavilyKey)throw new AppError('尚未接入联网搜索。节气可直接使用；热梗需配置 TAVILY_API_KEY。',503,'not_configured');
    const current=read();
    if(current.fetchedAt&&Date.now()-Date.parse(current.fetchedAt)<(force?60000:1800000))return current;
    if(pending)return pending;
    pending=(async()=>{
      try{
        const response=await fetch('https://api.tavily.com/search',{method:'POST',headers:{Authorization:`Bearer ${config.tavilyKey}`,'Content-Type':'application/json'},body:JSON.stringify({query:`${seasonAt().date} 最近中文网络热梗 流行语 起源 含义 品牌内容`,time_range:'week',topic:'general',max_results:8,search_depth:'basic',include_answer:false}),signal:AbortSignal.timeout(20000)});
        if(!response.ok)throw new Error('search failed');
        const data=await response.json();
        const items=(data.results||[]).filter(r=>/^https?:\/\//.test(r.url||'')).map(r=>({title:r.title,url:r.url,summary:(r.content||'').slice(0,500),publishedAt:r.published_date||null}));
        return store.put('cache','trends','system',{items,fetchedAt:new Date().toISOString(),error:null});
      }catch{const old=read();store.put('cache','trends','system',{...old,error:'搜索暂不可用，已有内容可能过期。'});throw new AppError('热点刷新失败，请稍后重试。',502);}
      finally{pending=null;}
    })();return pending;
  };
  return {read,refresh,status(){const data=read();return {...data,configured:Boolean(config.tavilyKey),stale:!data.fetchedAt||Date.now()-Date.parse(data.fetchedAt)>1800000};}};
}
