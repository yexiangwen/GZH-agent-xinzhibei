import { useEffect,useRef,useState } from 'react';
import { api } from '../api.js';
import { Busy } from './Shared.jsx';

export function safeImageSource(value){try{const url=new URL(value);return url.protocol==='https:'&&url.hostname==='commons.wikimedia.org'&&!url.username&&!url.password&&!url.port?url.href:undefined;}catch{return undefined;}}
export function OnlineArticleImages({article,slot,onSave,onClose,onBusyChange}){
 const [query,setQuery]=useState(/中秋/.test(article.prompt||'')?'中秋':''),[assets,setAssets]=useState([]),[chosen,setChosen]=useState(null),[loading,setLoading]=useState(false),[saving,setSaving]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const request=useRef(null),sequence=useRef(0),mounted=useRef(true),saveLock=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;sequence.current++;request.current?.abort();};},[]);
 useEffect(()=>{onBusyChange?.(saving);return()=>onBusyChange?.(false);},[saving,onBusyChange]);
 function changeQuery(value){request.current?.abort();sequence.current++;setQuery(value);setAssets([]);setChosen(null);setError('');setMessage('');setLoading(false);}
 async function search(event){
  event.preventDefault();if(!query.trim()||saveLock.current)return;
  request.current?.abort();const controller=new AbortController();request.current=controller;const ticket=++sequence.current;
  setLoading(true);setAssets([]);setChosen(null);setError('');setMessage('');
  try{const result=await api(`/drafts/${article.id}/online-images/search`,{method:'POST',signal:controller.signal,body:{...slot,q:query,revision:article.updatedAt||article.createdAt}});if(!mounted.current||ticket!==sequence.current)return;setAssets(result.assets);setMessage(result.message);}
  catch(e){if(mounted.current&&ticket===sequence.current&&!controller.signal.aborted)setError(e.message);}
  finally{if(mounted.current&&ticket===sequence.current)setLoading(false);}
 }
 async function confirm(){
  if(!chosen||loading||saveLock.current)return;saveLock.current=true;setSaving(true);setError('');
  try{await onSave({candidateToken:chosen.token});if(mounted.current)onClose();}
  catch(e){if(mounted.current)setError(e.message);}
  finally{saveLock.current=false;if(mounted.current)setSaving(false);}
 }
 return <div className="online-image-picker">
  <p className="helper">只用于视觉点缀，不用于补充产品参数或活动事实。来源：Wikimedia Commons，当前支持可核验的 CC0／公共领域静态图片。</p>
  <form className="online-image-search" onSubmit={search}><input aria-label="联网配图关键词" placeholder="例如：中秋、月亮、月饼、桂花、笑脸" value={query} onChange={e=>changeQuery(e.target.value)} maxLength={100} disabled={saving}/><button className="secondary" disabled={!query.trim()||loading||saving}>{loading?'搜索中…':'搜索图片'}</button></form>
  {error&&<p className="notice error" role="alert">{error}</p>}
  {message&&<p className="helper" role="status">{message}</p>}
  <div className="image-picker-results" aria-busy={loading}>
   {loading?<p role="status"><Busy text="正在搜索并读取来源图片…"/></p>:<div className="image-picker-grid">{assets.map(asset=><div className={`image-picker-card online-image-card ${chosen?.token===asset.token?'selected':''}`} key={asset.token}>
    <button type="button" className="online-image-choice" onClick={()=>setChosen(asset)} disabled={saving} aria-pressed={chosen?.token===asset.token} aria-label={`选择示意图：${asset.name}`}><img src={asset.url} alt={asset.description||asset.name}/><strong>{asset.name}</strong></button>
    <div className="online-image-credit"><span>示意图 · {asset.licenseId}</span>{safeImageSource(asset.sourcePageUrl)&&<a href={safeImageSource(asset.sourcePageUrl)} target="_blank" rel="noopener noreferrer">查看来源</a>}</div>
   </div>)}</div>}
  </div>
  {chosen&&<p className="helper">已选：{chosen.name}。请确认画面能自然承接本段文字；保存只改这一处配图。</p>}
  <div className="modal-footer image-picker-footer"><button className="secondary" disabled={saving} onClick={onClose}>取消</button><button className="primary" disabled={!chosen||loading||saving} onClick={confirm}>{saving?<Busy text="保存中…"/>:'确认使用'}</button></div>
 </div>;
}
