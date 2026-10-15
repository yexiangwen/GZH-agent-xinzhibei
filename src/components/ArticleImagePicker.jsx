import { useEffect,useRef,useState } from 'react';
import { CheckCircle,MagnifyingGlass } from '@phosphor-icons/react';
import { api } from '../api.js';
import { Modal,Busy } from './Shared.jsx';
import { OnlineArticleImages } from './OnlineArticleImages.jsx';

export function ArticleImagePicker({article,slot,onSave,onClose}){
 const [query,setQuery]=useState(''),[result,setResult]=useState(null),[chosen,setChosen]=useState(null),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const sequence=useRef(0),mounted=useRef(true);
 const [mode,setMode]=useState('library');
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;sequence.current++;};},[]);
 const params=new URLSearchParams({slot:slot.slot,...(slot.slot==='section'?{sectionIndex:slot.sectionIndex}:{}),q:query});
 async function load(offset=0){
  const ticket=++sequence.current;setLoading(true);setError('');
  try{
   const data=await api(`/drafts/${article.id}/image-candidates?${params}&offset=${offset}`);
   if(!mounted.current||ticket!==sequence.current)return;
   if(data.revision!==(article.updatedAt||article.createdAt))throw new Error('文章已发生变化，请关闭面板并重新打开最新草稿。');
   setResult(previous=>offset?{...data,assets:[...previous.assets,...data.assets]}:data);
  }catch(e){if(mounted.current&&ticket===sequence.current)setError(e.message);}
  finally{if(mounted.current&&ticket===sequence.current)setLoading(false);}
 }
 useEffect(()=>{setResult(null);setChosen(null);setError('');setLoading(mode==='library');sequence.current++;if(mode!=='library')return;const timer=setTimeout(()=>load(),250);return()=>{clearTimeout(timer);sequence.current++;};},[query,retry,mode]);
 async function submit(){
  if(!chosen||saving||loading)return;
  setSaving(true);setError('');
  try{await onSave(chosen.id);if(mounted.current)onClose();}
  catch(e){if(mounted.current)setError(e.message);}
  finally{if(mounted.current)setSaving(false);}
 }
 const title=slot.slot==='cover'?'更换封面图片':`更换第 ${slot.sectionIndex+1} 节配图`;
 return <Modal title={title} wide onClose={()=>{if(!saving)onClose();}}>
  <div className="online-image-tabs" role="group" aria-label="配图来源"><button className={mode==='library'?'selected':''} onClick={()=>setMode('library')} disabled={saving}>素材库</button><button className={mode==='online'?'selected':''} onClick={()=>setMode('online')} disabled={saving}>联网配图</button></div>
  {mode==='online'?<OnlineArticleImages article={article} slot={slot} onSave={onSave} onClose={onClose} onBusyChange={setSaving}/>:<div className="image-picker">
   <p className="helper">只替换这一处配图，正文保持原样。请核对图片与这一段的内容是否相符。</p>
   {article.status==='synced'&&<p className="notice">更换后另存为本地草稿，微信中的原草稿保留。</p>}
   <label className="image-picker-search"><MagnifyingGlass size={20}/><input aria-label="搜索替换图片" placeholder="搜索专题、标签或画面描述" value={query} onChange={e=>setQuery(e.target.value)} disabled={saving}/></label>
   {result&&<p className="helper">{result.topicPath.length?`专题：${result.topicPath.join(' / ')}`:'草稿素材库'} · {({date:'文章指定图片日期',year:'文章指定图片年份',latest:'最近一届图片',history:'往期图片',any:'全部图片时间'})[result.scope]} · 共 {result.total} 张</p>}
   {error&&<div className="notice error" role="alert">{error}<button className="text-button" disabled={saving} onClick={()=>{setResult(null);setChosen(null);setRetry(x=>x+1);}}>重新加载</button></div>}
   <div className="image-picker-results" aria-busy={loading}>
    {result?.assets.length>0?<div className="image-picker-grid">{result.assets.map(asset=><button type="button" key={asset.id} className={`image-picker-card ${chosen?.id===asset.id?'selected':''}`} disabled={saving||loading||!!asset.replacementReason} aria-pressed={chosen?.id===asset.id} aria-label={`${asset.classification?.topicPath?.join(' / ')||'未确认专题'}，${asset.name}${asset.replacementReason?'，'+asset.replacementReason:''}`} title={asset.replacementReason||asset.description||asset.classification?.summary||asset.name} onClick={()=>setChosen(asset)}>
     <img src={asset.url} alt={asset.description||asset.classification?.summary||asset.name} loading="lazy"/>
     <strong>{asset.classification?.topicPath?.at(-1)||'未确认专题'}</strong>
     {chosen?.id===asset.id&&<CheckCircle className="image-picker-check" size={24} weight="fill"/>}
     {asset.replacementReason&&<span className="image-picker-reason">{asset.replacementReason}</span>}
    </button>)}</div>:!loading&&!error&&<p className="image-picker-empty">没有可选图片，可换个搜索词或补充该专题的素材。</p>}
    {loading&&<p className="image-picker-loading" role="status"><Busy text="正在读取配图并检查重复…"/></p>}
    {result?.nextOffset!==null&&result?.nextOffset!==undefined&&<button className="secondary" disabled={saving||loading} onClick={()=>load(result.nextOffset)}>加载更多图片</button>}
   </div>
   {chosen&&<p className="helper">已选：{chosen.name}{chosen.capturedAt?` · 图片时间 ${chosen.capturedAt}`:' · 图片时间未确认'}</p>}
   <div className="modal-footer image-picker-footer"><button className="secondary" onClick={onClose} disabled={saving}>取消</button><button className="primary" onClick={submit} disabled={!chosen||saving||loading||!!error}>{saving?<Busy text="正在保存…"/>:'确认换图'}</button></div>
  </div>}
 </Modal>;
}
