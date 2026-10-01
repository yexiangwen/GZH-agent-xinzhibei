import { useEffect,useRef,useState } from 'react';
import { MagnifyingGlass,UploadSimple,Plus,Check,Trash,Books,CalendarBlank,Tag,ArrowClockwise } from '@phosphor-icons/react';
import { Modal,IconButton,Busy,AssetIcon } from './Shared.jsx';
import { api,fileSize } from '../api.js';

const imageTabs=[['all','全部素材'],['image','图片'],['document','文档'],['terminology','品牌术语']];
const pathKey=path=>JSON.stringify(Array.isArray(path)?path:[]);
const timelineDate=asset=>asset.capturedAt||asset.classification?.eventDate||'';
const timelineYear=asset=>timelineDate(asset).slice(0,4);
const displayDate=value=>value?new Date(`${value}T00:00:00+08:00`).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}):'';
const uploadDate=value=>value?new Date(value).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}):'';
const statusLabel={pending:'待识别',suggested:'AI 建议', 'needs-review':'待确认',failed:'识别失败',confirmed:'已确认'};
const dateSourceLabel={exif:'图片属性',filename:'文件名',manual:'手动补充'};

export function MaterialLibrary({materials,selected,onSelect,onUpload,onRefresh,notify,services,picker=false,onDone}){
 const [search,setSearch]=useState(''),[filter,setFilter]=useState('all'),[timeFilter,setTimeFilter]=useState('all'),[topicFilter,setTopicFilter]=useState([]),[edit,setEdit]=useState(null),[saving,setSaving]=useState(false),[uploading,setUploading]=useState(false),[topics,setTopics]=useState([]);
 const input=useRef(null);
 async function loadTopics(){try{const result=await api('/material-topics');setTopics(result.topics||[]);}catch(error){notify(error.message,'error');}}
 useEffect(()=>{loadTopics();},[]);
 const getTopic=path=>topics.find(topic=>pathKey(topic.topicPath)===pathKey(path));
 const matchesTopic=asset=>!topicFilter.length||topicFilter.every((part,index)=>asset.classification?.topicPath?.[index]===part);
 const topicPaths=[...new Map(topics.map(topic=>[pathKey(topic.topicPath),topic.topicPath])).values()];
 const visibleTopics=topicPaths.filter(path=>!search||path.some(part=>part.toLowerCase().includes(search.toLowerCase()))||path.join(' ').toLowerCase().includes(search.toLowerCase()));
 const visible=materials.filter(asset=>{
  const classification=asset.classification||{},year=timelineYear(asset);
  const searchable=[asset.name,asset.description,asset.text,(classification.topicPath||[]).join(' '),(classification.tags||[]).join(' '),classification.eventName,classification.editionLabel].filter(Boolean).join(' ').toLowerCase();
  if(filter!=='all'&&asset.kind!==filter)return false;
  if(!searchable.includes(search.toLowerCase())||!matchesTopic(asset))return false;
  if(timeFilter==='review')return asset.kind==='image'&&(classification.status==='pending'||classification.status==='failed'||classification.status==='needs-review'||!classification.topicPath?.length||!year);
  if(timeFilter!=='all'&&year!==timeFilter)return false;
  return true;
 });
 async function save(){
  setSaving(true);
  try{
   const payload={description:edit.description,text:edit.text,kind:edit.kind};
   if(edit.kind==='image')payload.classification=edit.classification;
   if(edit.kind==='image'){payload.capturedAt=edit.capturedAt||null;payload.capturedAtSource=edit.capturedAt?edit.capturedAtSource||'manual':null;}
   await api(`/materials/${edit.id}`,{method:'PATCH',body:payload});
   await onRefresh();await loadTopics();setEdit(null);notify('素材分类与说明已保存。');
  }catch(error){notify(error.message,'error');}finally{setSaving(false);}
 }
 async function classify(asset){
  setSaving(true);
  try{const updated=await api(`/materials/${asset.id}/classify`,{method:'POST'});setEdit(current=>current?.id===asset.id?{...current,...updated}:current);await onRefresh();await loadTopics();notify(updated.classification?.status==='suggested'?'AI 已完成素材分类，请核对后使用。':'图片已保存，分类信息仍待确认。');}
  catch(error){notify(error.message,'error');}finally{setSaving(false);}
 }
 async function remove(asset){if(!window.confirm(`删除「${asset.name}」？原文件将从本地素材库删除。`))return;try{await api(`/materials/${asset.id}`,{method:'DELETE'});await onRefresh();await loadTopics();notify('素材已删除。');}catch(error){notify(error.message,'error');}}
 async function upload(file){setUploading(true);try{await onUpload(file);await loadTopics();}finally{setUploading(false);}}
 const selectedTopic=getTopic(topicFilter);
 const timelineYears=[...new Set(selectedTopic?.years||topics.flatMap(topic=>topic.years||[]))].sort((a,b)=>b.localeCompare(a));
 const setClassification=(key,value)=>setEdit(current=>({...current,classification:{...(current.classification||{}),[key]:value}}));
 return <div className={picker?'library picker':'page library'}>
  {!picker&&<div className="page-title"><div><span className="eyebrow">YOUR MATERIALS</span><h1>让每一份素材，都成为创作的底气。</h1><p>活动、产品或日常物件图片都可自动识别专题，并按图片时间归档，写作时随时调用。</p></div><button className="primary" disabled={uploading} onClick={()=>input.current.click()}>{uploading?<Busy/>:<><UploadSimple size={19}/>上传素材</>}</button></div>}
  <div className="library-toolbar"><div className="tabs">{imageTabs.map(([key,label])=><button className={filter===key?'active':''} onClick={()=>{setFilter(key);if(key==='document'||key==='terminology')setTimeFilter('all');}} key={key}>{label}</button>)}</div><label className="search"><MagnifyingGlass size={19}/><input aria-label="搜索素材" placeholder="搜索专题、年份或素材内容" value={search} onChange={event=>setSearch(event.target.value)}/></label></div>
  <div className="library-filter-panel">
   <div className="library-filter-line"><span><Tag size={15}/>专题</span><button className={!topicFilter.length?'active':''} onClick={()=>setTopicFilter([])}>全部专题</button>{visibleTopics.map(path=><button className={pathKey(topicFilter)===pathKey(path)?'active':''} key={pathKey(path)} onClick={()=>setTopicFilter(path)}>{path.join(' / ')}</button>)}</div>
   {filter!=='document'&&filter!=='terminology'&&<div className="library-filter-line"><span><CalendarBlank size={15}/>图片时间</span><button className={timeFilter==='all'?'active':''} onClick={()=>setTimeFilter('all')}>全部时间</button>{timelineYears.map(year=><button className={timeFilter===year?'active':''} key={year} onClick={()=>setTimeFilter(year)}>{year}</button>)}<button className={timeFilter==='review'?'active':''} onClick={()=>setTimeFilter('review')}>待补时间</button></div>}
  </div>
  <div className="material-grid">{visible.map(asset=>{
   const classification=asset.classification||{},topicPath=classification.topicPath||[],date=timelineDate(asset),timeSource=asset.capturedAtSource?dateSourceLabel[asset.capturedAtSource]:classification.eventDate&&!asset.capturedAt?'图片文字':'';
   return <div className={`material-card ${selected.includes(asset.id)?'selected':''}`} key={asset.id}>
    <button className="material-visual" aria-label={`选择 ${asset.name}`} onClick={()=>onSelect(asset.id)}>{asset.kind==='image'?<img src={asset.url} alt={asset.name}/>:<div className="document-preview"><AssetIcon asset={asset}/><p>{(asset.description||asset.text||'暂无文字说明').slice(0,90)}</p></div>}<span className="selection-indicator">{selected.includes(asset.id)?<Check size={15} weight="bold"/>:<Plus size={15}/>}</span></button>
    <div className="material-meta"><strong>{asset.name}</strong><small>{asset.sample?'示例素材':fileSize(asset.size)} · {asset.kind==='image'?'图片':asset.kind==='terminology'?'术语':'文档'}</small>
     {asset.kind==='image'&&<div className="material-classification"><span className={`classification-badge ${classification.status||'pending'}`}>{statusLabel[classification.status]||'待分类'}</span>{topicPath.length>0&&<span className="topic-label">{topicPath.join(' / ')}</span>}{classification.eventName&&<span>{classification.eventName}</span>}
      <div className="material-dates">{date&&<span>图片时间 {displayDate(date)}{timeSource?` · ${timeSource}`:''}</span>}{classification.eventDate&&asset.capturedAt&&classification.eventDate!==asset.capturedAt&&<span>活动 {displayDate(classification.eventDate)}</span>}{asset.createdAt&&<span>上传 {uploadDate(asset.createdAt)}</span>}</div>
     </div>}
     <div><button className="text-button" onClick={()=>setEdit({...asset,classification:{...(asset.classification||{}),topicPath:asset.classification?.topicPath||[],tags:asset.classification?.tags||[]}})}>{asset.kind==='image'&&!topicPath.length?'整理素材信息':'查看与编辑'}</button>{asset.kind==='image'&&classification.status!=='confirmed'&&<button className="text-button classify-again" disabled={!services.vision||saving} onClick={()=>classify(asset)}><ArrowClockwise size={13}/>{classification.status==='failed'?'重试识别':classification.status==='pending'?'AI 分类':'重新识别'}</button>}{!asset.sample&&<IconButton label={`删除 ${asset.name}`} onClick={()=>remove(asset)}><Trash size={17}/></IconButton>}</div>
    </div>
   </div>;
  })}
   {!visible.length&&<div className="empty-state"><Books size={42} weight="duotone"/><h2>{search||timeFilter!=='all'||topicFilter.length?'没有找到匹配素材':'这里还没有素材'}</h2><p>{materials.length===0?'上传图片后，AI 会识别专题；系统会优先读取图片属性中的拍摄时间，其次识别文件名日期。':timeFilter==='review'?'这些图片还没有识别到专题或时间，可在素材编辑中补充。':search||timeFilter!=='all'?'换个专题或时间条件试试。':'先上传一份产品资料、活动大纲或图片。'}</p></div>}
  </div>
  <div className="upload-strip"><UploadSimple size={22}/><div><strong>素材会留在当前工作空间</strong><p>时间优先取图片 EXIF 拍摄日期，其次识别文件名中的日期；活动时间可以单独补充。图片、TXT、MD、PDF、DOCX · 单个文件不超过 20 MB</p></div><button className="secondary" disabled={uploading} onClick={()=>input.current.click()}>选择文件</button></div>
  <input type="file" ref={input} className="visually-hidden" accept=".jpg,.jpeg,.png,.webp,.txt,.md,.pdf,.docx" onChange={event=>{if(event.target.files[0])upload(event.target.files[0]);event.target.value='';}}/>
  {picker&&<div className="modal-footer"><span>已选 {selected.length} 份素材</span><button className="primary" onClick={onDone}>用于本篇创作</button></div>}
  {edit&&<Modal title={edit.sample?'示例素材':'素材内容与说明'} onClose={()=>setEdit(null)} wide><div className="asset-editor"><h3>{edit.name}</h3>{edit.kind==='image'&&<img className="asset-editor-image" src={edit.url} alt={edit.name}/>}<label>素材简介<textarea rows={4} value={edit.description||''} readOnly={edit.sample} onChange={event=>setEdit({...edit,description:event.target.value})} placeholder="补充图片内容或活动信息；请勿填写猜测的数据。"/></label>{edit.kind==='image'&&<>
   <label>专题路径<input value={(edit.classification?.topicPath||[]).join(' / ')} readOnly={edit.sample} onChange={event=>setClassification('topicPath',event.target.value.split('/').map(part=>part.trim()).filter(Boolean))} placeholder="例如：上海大学 / 体育节"/></label>
   <label>辅助标签<input value={(edit.classification?.tags||[]).join('、')} readOnly={edit.sample} onChange={event=>setClassification('tags',event.target.value.split(/[、,，]/).map(tag=>tag.trim()).filter(Boolean))} placeholder="例如：操场、开幕式、合影"/></label>
   <label>活动名称<input value={edit.classification?.eventName||''} readOnly={edit.sample} onChange={event=>setClassification('eventName',event.target.value)} placeholder="例如：春季校园体育节"/></label>
   <label>活动日期<input type="date" value={edit.classification?.eventDate||''} readOnly={edit.sample} onChange={event=>setClassification('eventDate',event.target.value||null)}/></label>
   <label>图片时间<input type="date" value={edit.capturedAt||''} readOnly={edit.sample} onChange={event=>setEdit({...edit,capturedAt:event.target.value||null,capturedAtSource:event.target.value?'manual':null})}/><small>优先来自图片属性或文件名；修改后会标记为手动补充。</small></label>
   {classificationStatusMessage(edit.classification)&&<p className="helper">{classificationStatusMessage(edit.classification)}</p>}
   </>}{edit.kind!=='image'&&<><label>用途<select value={edit.kind} disabled={edit.sample} onChange={event=>setEdit({...edit,kind:event.target.value})}><option value="document">产品 / 活动资料</option><option value="terminology">品牌术语</option></select></label><label>提取的正文<textarea rows={10} value={edit.text||''} readOnly={edit.sample} onChange={event=>setEdit({...edit,text:event.target.value})}/></label></>}<p className="helper">图片时间用于素材归档；图片时间、活动日期和上传日期分别记录，没有可靠日期时可以留空。</p>{!edit.sample&&<div className="modal-footer">{edit.kind==='image'&&<button className="secondary" disabled={saving||!services.vision} onClick={()=>classify(edit)}><ArrowClockwise size={16}/>{services.vision?'重新运行 AI 分类':'视觉模型未连接'}</button>}<button className="primary" disabled={saving} onClick={save}>{saving?<Busy/>:'保存素材信息'}</button></div>}</div></Modal>}
 </div>;
}

function classificationStatusMessage(classification={}){
 if(classification.status==='pending')return 'AI 分类待处理。连接视觉模型后可以重新识别，也可以先手动填写专题。';
 if(classification.status==='failed')return classification.reviewReason||'AI 分类失败，可重试或手动填写专题。';
 if(classification.status==='needs-review')return classification.reviewReason||'部分分类信息需要核对。';
 if(classification.status==='suggested')return `AI 分类建议置信度 ${Math.round((classification.confidence||0)*100)}%，请核对后保存。`;
 return classification.reviewReason||'';
}
