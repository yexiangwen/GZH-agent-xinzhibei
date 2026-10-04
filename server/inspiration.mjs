import { createHash } from 'node:crypto';
import lunar from 'lunar-javascript';
import { AppError } from './domain.mjs';
export function seasonAt(date=new Date()) {
  const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(date);
  const v=Object.fromEntries(parts.map(p=>[p.type,p.value]));
  const solar=lunar.Solar.fromYmdHms(+v.year,+v.month,+v.day,+v.hour,+v.minute,+v.second),l=solar.getLunar();
  const prev=l.getPrevJieQi(),next=l.getNextJieQi();
  return {date:`${v.year}-${v.month}-${v.day}`,timezone:'Asia/Shanghai',lunar:`${l.getMonthInChinese()}月${l.getDayInChinese()}`,current:{name:prev.getName(),date:prev.getSolar().toYmdHms()},next:{name:next.getName(),date:next.getSolar().toYmdHms()},festivals:[...solar.getFestivals(),...l.getFestivals()]};
}
export function createInspiration(config,store,request=fetch,resolveKey=()=>config.tavilyKey) {
  let pending=null;
  const read=()=>store.get('cache','trends','system')||{items:[],fetchedAt:null,error:null};
  const refresh=async(force=false)=>{
    if(!config.tavilyKey)throw new AppError('尚未接入联网搜索。节气可直接使用；热梗需配置 TAVILY_API_KEY。',503,'not_configured');
    const current=read();
    if(current.fetchedAt&&Date.now()-Date.parse(current.fetchedAt)<(force?60000:1800000))return current;
    if(pending)return pending;
    pending=(async()=>{
      try{
        const response=await request('https://api.tavily.com/search',{method:'POST',headers:{Authorization:`Bearer ${config.tavilyKey}`,'Content-Type':'application/json'},body:JSON.stringify({query:`${seasonAt().date} 最近中文网络热梗 流行语 起源 含义 品牌内容`,time_range:'week',topic:'general',max_results:8,search_depth:'basic',include_answer:false}),signal:AbortSignal.timeout(20000)});
        if(!response.ok)throw new Error('search failed');
        const data=await response.json();
        const items=(data.results||[]).filter(r=>/^https?:\/\//.test(r.url||'')).map(r=>({title:r.title,url:r.url,summary:(r.content||'').slice(0,500),publishedAt:r.published_date||null}));
        return store.put('cache','trends','system',{items,fetchedAt:new Date().toISOString(),error:null});
      }catch{const old=read();store.put('cache','trends','system',{...old,error:'搜索暂不可用，已有内容可能过期。'});throw new AppError('热点刷新失败，请稍后重试。',502);}
      finally{pending=null;}
    })();return pending;
  };
  const searches=new Map();
  const search=async(prompt,workspace,{force=false}={})=>{
    const apiKey=resolveKey(workspace);if(!apiKey)throw new AppError('请在设置中配置 Tavily 搜索密钥后，再开启实时热梗。',503,'search_not_configured');
    const topic=String(prompt||'').trim().slice(0,500);
    const id=`search:${workspace}:${createHash('sha256').update(topic+apiKey).digest('hex')}`;
    const cached=store.get('search-cache',id,workspace);
    if(!force&&cached?.fetchedAt&&Date.now()-Date.parse(cached.fetchedAt)<600000)return cached;
    if(searches.has(id))return searches.get(id);
    const task=(async()=>{
      try{
        const response=await request('https://api.tavily.com/search',{method:'POST',redirect:'error',headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json'},body:JSON.stringify({query:`${seasonAt().date} 最近中文网络热梗 流行语 起源 含义 与以下写作主题相关：${topic}`,time_range:'week',topic:'general',max_results:6,search_depth:'basic',include_answer:false}),signal:AbortSignal.timeout(20000)});
        if(!response.ok)throw new Error();const data=await response.json();if(!Array.isArray(data.results))throw new Error();
        const urls=new Set();const items=data.results.filter(r=>{try{const u=new URL(r.url);if(!['https:','http:'].includes(u.protocol)||u.username||u.password||urls.has(u.href))return false;urls.add(u.href);return true;}catch{return false;}}).slice(0,6).map(r=>({title:String(r.title||'').slice(0,200),url:r.url,summary:String(r.content||'').slice(0,800),publishedAt:r.published_date||null}));
        for(const row of store.list('search-cache',workspace))if(Date.now()-Date.parse(row.fetchedAt)>86400000)store.remove('search-cache',row.id,workspace);
        return store.put('search-cache',id,workspace,{items,fetchedAt:new Date().toISOString(),topic,error:null});
      }catch{throw new AppError('实时热梗搜索失败，请检查搜索密钥、额度或稍后重试；也可关闭开关继续写作。',502,'search_failed');}
    })();searches.set(id,task);try{return await task;}finally{searches.delete(id);}
  };
  const refreshFor=async workspace=>{const result=await search('近期中文网络热梗与流行语',workspace,{force:true});return store.put('cache',`trends:${workspace}`,workspace,result);};
  return {read,refresh,search,refreshFor,status(workspace){const data=workspace?(store.get('cache',`trends:${workspace}`,workspace)||{items:[],fetchedAt:null,error:null}):read();return {...data,configured:Boolean(workspace?resolveKey(workspace):config.tavilyKey),stale:!data.fetchedAt||Date.now()-Date.parse(data.fetchedAt)>1800000};}};
}
