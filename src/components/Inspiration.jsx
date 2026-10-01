import { useEffect,useState } from 'react';
import { Leaf,ArrowUpRight,ArrowClockwise,Globe } from '@phosphor-icons/react';
import { Busy } from './Shared.jsx';
import { api,dateTime } from '../api.js';
export function Inspiration({onUse,notify}){
 const [data,setData]=useState(null),[busy,setBusy]=useState(false);
 useEffect(()=>{api('/inspiration').then(setData).catch(e=>notify(e.message,'error'));},[]);
 async function refresh(){setBusy(true);try{setData(await api('/inspiration/refresh',{method:'POST'}));notify('热点来源已更新。');}catch(e){notify(e.message,'error');}finally{setBusy(false);}}
 if(!data)return <div className="page"><Busy text="正在读取灵感日历…"/></div>;
 return <div className="page inspiration-page"><div className="page-title"><div><span className="eyebrow">A LITTLE INSPIRATION</span><h1>让内容，和当下自然相遇。</h1><p>跟随时节，发现值得分享的话题。</p></div><span className="today">{data.season.date} · 北京时间</span></div>
  <div className="season-feature"><div className="season-art"><img src="/assets/autumn-cup.png" alt="窗边热饮与秋日阳光"/><span>SEASONAL NOTES</span></div><div className="season-copy"><span className="eyebrow"><Leaf size={15}/>当前节气</span><h2>{data.season.current.name}</h2><p>下一个节气是 {data.season.next.name}，交节于<br/>{data.season.next.date}（北京时间）。</p><small>农历 {data.season.lunar}{data.season.festivals.length?` · ${data.season.festivals.join('、')}`:''}</small><button className="secondary" onClick={()=>onUse(`结合${data.season.current.name}节气，根据所选素材写一篇自然、有温度的公众号文章。不要强行关联产品功效。`)}>以此为灵感创作 <ArrowUpRight size={17}/></button></div></div>
  <div className="section-heading"><div><h2>最近的网络灵感</h2><p>{data.trends.configured?`采集于 ${dateTime(data.trends.fetchedAt)}${data.trends.stale?' · 缓存可能过期':''}`:'连接搜索服务后，自动采集近期流行话题与出处。'}</p></div><button className="secondary" onClick={refresh} disabled={busy}>{busy?<Busy/>:<><ArrowClockwise size={17}/>刷新来源</>}</button></div>
  {data.trends.error&&<p className="notice">{data.trends.error}</p>}
  <div className="trend-list">{data.trends.items.map((item,i)=><div className="trend-row" key={item.url}><span className="trend-index">{String(i+1).padStart(2,'0')}</span><div><a href={item.url} target="_blank" rel="noreferrer"><h3>{item.title}<ArrowUpRight size={16}/></h3></a><p>{item.summary}</p><small>{new URL(item.url).hostname}{item.publishedAt?` · 来源日期 ${item.publishedAt}`:' · 来源未提供发布日期'}</small></div><button className="text-button" onClick={()=>onUse(`参考此话题创作，但先判断与产品是否相关：${item.title}\n来源：${item.url}\n内容摘要：${item.summary}`)}>用于创作</button></div>)}</div>
  {!data.trends.items.length&&<div className="empty-state compact"><Globe size={33}/><h3>{data.trends.configured?'还没有采集到可用话题':'热梗搜索尚未连接'}</h3><p>不会用过时示例冒充实时热点。节气灵感已可使用。</p></div>}
 </div>;
}
