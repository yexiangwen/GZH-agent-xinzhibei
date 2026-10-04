import { useEffect,useRef,useState } from 'react';
import { MagnifyingGlass,UploadSimple,Plus,Check,Trash,Books,CalendarBlank,Tag,ArrowClockwise } from '@phosphor-icons/react';
import { Modal,IconButton,Busy,AssetIcon } from './Shared.jsx';
import { api,fileSize } from '../api.js';

const imageTabs=[['all','全部素材'],['image','图片'],['document','文档'],['terminology','品牌术语']];
const pathKey=path=>JSON.stringify(Array.isArray(path)?path:[]);
const timelineDate=asset=>asset.capturedAt||'';
const timelineYear=asset=>timelineDate(asset).slice(0,4);
const displayDate=value=>value?new Date(`${value}T00:00:00+08:00`).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}):'';
const uploadDate=value=>value?new Date(value).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}):'';
const statusLabel={pending:'待识别',queued:'排队识别',processing:'正在识别',suggested:'AI 建议', 'needs-review':'待确认',failed:'识别失败',confirmed:'已确认'};
const dateSourceLabel={exif:'图片属性',filename:'文件名',manual:'手动补充'};

export function MaterialLibrary({materials,selected,onSelect,onUpload,onRefresh,notify,services,picker=false,onDone,localLibrary,onRegisterLocalDirectory,onReauthorizeLocalDirectory,onSyncLocalMaterials}){
 const [search,setSearch]=useState(''),[filter,setFilter]=useState('all'),[timeFilter,setTimeFilter]=useState('all'),[exactDate,setExactDate]=useState(''),[reviewFilter,setReviewFilter]=useState('all'),[topicFilter,setTopicFilter]=useState([]),[edit,setEdit]=useState(null),[saving,setSaving]=useState(false),[uploading,setUploading]=useState(false),[topics,setTopics]=useState([]),[batchMode,setBatchMode]=useState(false),[batchSelected,setBatchSelected]=useState([]),[bulkDeleting,setBulkDeleting]=useState(false);
 const input=useRef(null),photoInput=useRef(null);
 async function loadTopics(){try{const result=await api('/material-topics');setTopics(result.topics||[]);}catch(error){notify(error.message,'error');}}
 useEffect(()=>{loadTopics();},[]);
 useEffect(()=>{
  if(!materials.some(asset=>['queued','processing'].includes(asset.classification?.status)))return;
  const timer=setInterval(()=>{onRefresh().then(loadTopics).catch(()=>{});},4000);
  return ()=>clearInterval(timer);
 },[materials,onRefresh]);
 useEffect(()=>{setBatchSelected(ids=>ids.filter(id=>materials.some(asset=>asset.id===id&&!asset.sample)));},[materials]);
 const getTopic=path=>topics.find(topic=>pathKey(topic.topicPath)===pathKey(path));
 const matchesTopic=asset=>!topicFilter.length||topicFilter.every((part,index)=>asset.classification?.topicPath?.[index]===part);
 const topicPaths=[...new Map(topics.map(topic=>[pathKey(topic.topicPath),topic.topicPath])).values()];
 const visibleTopics=topicPaths.filter(path=>!search||path.some(part=>part.toLowerCase().includes(search.toLowerCase()))||path.join(' ').toLowerCase().includes(search.toLowerCase()));
 const visible=materials.filter(asset=>{
  const classification=asset.classification||{},year=timelineYear(asset);
  const searchable=[asset.name,asset.description,asset.text,(classification.topicPath||[]).join(' '),(classification.tags||[]).join(' '),classification.eventName,classification.editionLabel,year].filter(Boolean).join(' ').toLowerCase();
  if(filter!=='all'&&asset.kind!==filter)return false;
  if(!searchable.includes(search.toLowerCase())||!matchesTopic(asset))return false;
  if(asset.sample&&(timeFilter==='missing-time'||reviewFilter==='topic'))return false;
  if(exactDate&&(asset.kind!=='image'||timelineDate(asset)!==exactDate))return false;
  if(timeFilter==='missing-time'&&(asset.kind!=='image'||year))return false;
  if(timeFilter!=='all'&&timeFilter!=='missing-time'&&year!==timeFilter)return false;
  if(reviewFilter==='topic'&&(asset.kind!=='image'||classification.status==='confirmed'&&classification.topicPath?.length))return false;
  return true;
 });
 const batchable=visible.filter(asset=>!asset.sample);
 function toggleBatch(id){setBatchSelected(ids=>ids.includes(id)?ids.filter(item=>item!==id):[...ids,id]);}
 function leaveBatchMode(){setBatchMode(false);setBatchSelected([]);}
 async function deleteSelected(){
  const ids=batchSelected.filter(id=>materials.some(asset=>asset.id===id&&!asset.sample));
  if(!ids.length||!window.confirm(`确定删除选中的 ${ids.length} 份素材吗？删除后无法从素材库恢复；正在被草稿引用的素材会保留。`))return;
  setBulkDeleting(true);
  const failures=[];
  try{
   for(const id of ids){try{await api(`/materials/${id}`,{method:'DELETE'});}catch(error){failures.push({id,message:error.message});}}
   await onRefresh();await loadTopics();
   setBatchSelected(failures.map(item=>item.id));
   if(!failures.length){notify(`已删除 ${ids.length} 份素材。`);leaveBatchMode();}
   else notify(`已删除 ${ids.length-failures.length} 份，${failures.length} 份未删除：${failures[0].message}`,'error');
  }catch(error){notify(`删除后刷新失败：${error.message}`,'error');}
  finally{setBulkDeleting(false);}
 }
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
  try{const updated=await api(`/materials/${asset.id}/classify`,{method:'POST'});setEdit(current=>current?.id===asset.id?{...current,...updated}:current);await onRefresh();notify(['queued','processing'].includes(updated.classification?.status)?'图片已进入识别队列，稍后会显示分类建议。':'图片已保存，分类信息仍待确认。');}
  catch(error){notify(error.message,'error');}finally{setSaving(false);}
 }
 async function remove(asset){if(!window.confirm(`删除「${asset.name}」？原文件将从本地素材库删除。`))return;try{await api(`/materials/${asset.id}`,{method:'DELETE'});await onRefresh();await loadTopics();notify('素材已删除。');}catch(error){notify(error.message,'error');}}
 async function upload(file){setUploading(true);try{await onUpload(file);await loadTopics();}finally{setUploading(false);}}
 const selectedTopic=getTopic(topicFilter);
 const timelineYears=[...new Set(selectedTopic?.years||topics.flatMap(topic=>topic.years||[]))].sort((a,b)=>b.localeCompare(a));
 const setClassification=(key,value)=>setEdit(current=>({...current,classification:{...(current.classification||{}),[key]:value}}));
 return <div className={picker?'library picker':'page library'}>
  {!picker&&<div className="page-title"><div><span className="eyebrow">YOUR MATERIALS</span><h1>让每一份素材，都成为创作的底气。</h1><p>按专题和图片时间整理活动、产品或日常物件图片，写作时随时调用。</p></div><button className="primary" disabled={uploading} onClick={()=>input.current.click()}>{uploading?<Busy text="正在上传…"/>:<><UploadSimple size={19}/>上传素材</>}</button><button className="secondary mobile-photo-upload" disabled={uploading} onClick={()=>photoInput.current.click()}>{uploading?'正在上传…':'从相册上传图片'}</button></div>}
  {!picker&&localLibrary&&<section className={`local-library-card ${localLibrary.status==='scanning'?'is-scanning':''}`} aria-live="polite">
   <div className="local-library-copy"><strong>本地素材库{localLibrary.directoryName?` · ${localLibrary.directoryName}`:''}</strong>
    <p>{!localLibrary.supported?'当前浏览器不支持记住文件夹；你仍可使用下方手动上传。':localLibrary.directoryStatus==='loading'?'正在读取本地素材库设置…':localLibrary.directoryStatus==='unregistered'?'首次选择一个文件夹后，之后打开 agent 会自动扫描新图片。':localLibrary.directoryStatus==='needs-permission'?'文件夹授权需要恢复；已收录的素材仍可继续使用。':localLibrary.status==='scanning'?`正在扫描并整理图片${localLibrary.processed?` · 已处理 ${localLibrary.processed} 张`:''}…`:localLibrary.status==='complete'?'文件夹已连接，最近一次扫描已完成。':localLibrary.status==='partial'?'扫描已结束，部分文件需要处理。':localLibrary.status==='failed'?'扫描暂未完成，可稍后重试。':'文件夹已连接；打开 agent 时会自动扫描新增图片。'}</p>
    {localLibrary.lastScan&&<small>最近扫描 {new Date(localLibrary.lastScan).toLocaleString('zh-CN',{hour12:false})} · 新增 {localLibrary.created} · 更新 {localLibrary.updated} · 未变化 {localLibrary.unchanged} · 跳过 {localLibrary.skipped} · 失败 {localLibrary.failed}</small>}
    {!!localLibrary.errors?.length&&<small className="local-library-error">{localLibrary.errors.slice(0,3).map(error=>`${error.name}：${error.message}`).join('；')}</small>}
   </div>
   <div className="local-library-actions">
    {localLibrary.supported&&<button className="secondary" disabled={localLibrary.status==='scanning'||localLibrary.directoryStatus==='loading'} onClick={onRegisterLocalDirectory}>{localLibrary.directoryName?'更换文件夹':'设为本地素材库'}</button>}
    {localLibrary.directoryStatus==='needs-permission'&&<button className="primary" disabled={localLibrary.status==='scanning'} onClick={onReauthorizeLocalDirectory}>重新授权</button>}
    {localLibrary.directoryStatus==='granted'&&<button className="secondary" disabled={localLibrary.status==='scanning'} onClick={onSyncLocalMaterials}>{localLibrary.status==='scanning'?<Busy/>:<><ArrowClockwise size={15}/>立即同步</>}</button>}
   </div>
  </section>}
  <div className="library-toolbar"><div className="tabs">{imageTabs.map(([key,label])=><button className={filter===key?'active':''} onClick={()=>{setFilter(key);if(key==='document'||key==='terminology'){setTimeFilter('all');setExactDate('');setReviewFilter('all');}}} key={key}>{label}</button>)}</div><label className="search"><MagnifyingGlass size={19}/><input aria-label="搜索素材" placeholder="搜索专题、年份或素材内容" value={search} onChange={event=>setSearch(event.target.value)}/></label></div>
  <div className="library-filter-panel">
   <div className="library-filter-line"><span><Tag size={15}/>专题</span><button className={!topicFilter.length?'active':''} onClick={()=>setTopicFilter([])}>全部专题</button>{visibleTopics.map(path=><button className={pathKey(topicFilter)===pathKey(path)?'active':''} key={pathKey(path)} onClick={()=>setTopicFilter(path)}>{path.join(' / ')}</button>)}</div>
   {filter!=='document'&&filter!=='terminology'&&<><div className="library-filter-line"><span><CalendarBlank size={15}/>图片时间</span><button className={timeFilter==='all'&&!exactDate?'active':''} onClick={()=>{setTimeFilter('all');setExactDate('');}}>全部时间</button>{timelineYears.map(year=><button className={timeFilter===year?'active':''} key={year} onClick={()=>{setTimeFilter(year);setExactDate('');}}>{year}</button>)}<button className={timeFilter==='missing-time'?'active':''} onClick={()=>{setTimeFilter('missing-time');setExactDate('');}}>缺少图片时间</button></div><div className="library-filter-line"><label className="material-date-search"><span><CalendarBlank size={15}/>指定日期</span><input type="date" aria-label="按图片时间查找日期" value={exactDate} onChange={event=>{setExactDate(event.target.value);setTimeFilter('all');}}/></label>{exactDate&&<button onClick={()=>setExactDate('')}>清除日期</button>}</div><div className="library-filter-line"><span><Check size={15}/>整理状态</span><button className={reviewFilter==='all'?'active':''} onClick={()=>setReviewFilter('all')}>全部</button><button className={reviewFilter==='topic'?'active':''} onClick={()=>setReviewFilter('topic')}>待确认专题</button></div></>}
  </div>
  {!picker&&<div className="library-batch-bar">{batchMode?<><strong>批量管理 · 已选 {batchSelected.length} 份</strong><button className="secondary" disabled={!batchable.length||bulkDeleting} onClick={()=>setBatchSelected(ids=>[...new Set([...ids,...batchable.map(asset=>asset.id)])])}>选中当前结果（{batchable.length}）</button><button className="secondary" disabled={!batchSelected.length||bulkDeleting} onClick={()=>setBatchSelected([])}>清空选择</button><button className="secondary" disabled={bulkDeleting} onClick={leaveBatchMode}>完成</button><button className="batch-delete" disabled={!batchSelected.length||bulkDeleting} onClick={deleteSelected}>{bulkDeleting?<Busy text="正在删除…"/>:`删除已选（${batchSelected.length}）`}</button></>:<button className="secondary" onClick={()=>setBatchMode(true)}>批量管理</button>}</div>}
  <div className="material-grid">{visible.map(asset=>{
   const classification=asset.classification||{},topicPath=classification.topicPath||[],date=timelineDate(asset),timeSource=asset.capturedAtSource?dateSourceLabel[asset.capturedAtSource]:'';
   const isSelected=batchMode?batchSelected.includes(asset.id):selected.includes(asset.id);
   return <div className={`material-card ${isSelected?'selected':''}`} key={asset.id}>
    <button className="material-visual" aria-label={`${batchMode?'批量选择':'选择'} ${asset.name}`} aria-pressed={isSelected} disabled={batchMode&&asset.sample||bulkDeleting} onClick={()=>batchMode?toggleBatch(asset.id):onSelect(asset.id)}>{asset.kind==='image'?<img src={asset.url} alt={asset.name} loading="lazy" decoding="async"/>:<div className="document-preview"><AssetIcon asset={asset}/><p>{(asset.description||asset.text||'暂无文字说明').slice(0,90)}</p></div>}<span className="selection-indicator">{isSelected?<Check size={15} weight="bold"/>:<Plus size={15}/>}</span></button>
    <div className="material-meta"><strong>{asset.name}</strong><small>{asset.sample?'示例素材':fileSize(asset.size)} · {asset.kind==='image'?'图片':asset.kind==='terminology'?'术语':'文档'}</small>
     {asset.kind==='image'&&<div className="material-classification"><span className={`classification-badge ${classification.status||'pending'}`}>{statusLabel[classification.status]||'待分类'}</span>{topicPath.length>0&&<span className="topic-label">{topicPath.join(' / ')}</span>}{classification.eventName&&<span>{classification.eventName}</span>}
      <div className="material-dates">{date&&<span>图片时间 {displayDate(date)}{timeSource?` · ${timeSource}`:''}</span>}{classification.eventDate&&<span>活动 {displayDate(classification.eventDate)}</span>}{asset.createdAt&&<span>上传 {uploadDate(asset.createdAt)}</span>}</div>
     </div>}
     <div><button className="text-button" onClick={()=>setEdit({...asset,classification:{...(asset.classification||{}),topicPath:asset.classification?.topicPath||[],tags:asset.classification?.tags||[]}})}>{asset.kind==='image'&&!topicPath.length?'整理素材信息':'查看与编辑'}</button>{asset.kind==='image'&&services.vision&&classification.status!=='confirmed'&&<button className="text-button classify-again" disabled={saving||['queued','processing'].includes(classification.status)} onClick={()=>classify(asset)}><ArrowClockwise size={13}/>{classification.status==='failed'?'重试识别':classification.status==='pending'?'AI 分类':['queued','processing'].includes(classification.status)?'识别中':'重新识别'}</button>}{!batchMode&&!asset.sample&&<IconButton label={`删除 ${asset.name}`} onClick={()=>remove(asset)}><Trash size={17}/></IconButton>}</div>
    </div>
   </div>;
  })}
   {!visible.length&&<div className="empty-state"><Books size={42} weight="duotone"/><h2>{search||timeFilter!=='all'||exactDate||reviewFilter!=='all'||topicFilter.length?'没有找到匹配素材':'这里还没有素材'}</h2><p>{materials.length===0?'上传图片后，系统会优先读取图片属性中的拍摄时间，其次识别文件名日期；专题可在素材编辑中补充。':exactDate?'这一天没有找到图片，可更换日期或清除筛选。':timeFilter==='missing-time'?'这些图片没有可靠的拍摄日期，可在素材编辑中手动补充。':reviewFilter==='topic'?'当前结果中没有待确认的专题。':search||timeFilter!=='all'?'换个专题或时间条件试试。':'先上传一份产品资料、活动大纲或图片。'}</p></div>}
  </div>
  <div className="upload-strip"><UploadSimple size={22}/><div><strong>素材会留在当前工作空间</strong><p>时间优先取图片 EXIF 拍摄日期，其次识别文件名中的日期；活动时间可以单独补充。图片、TXT、MD、PDF、DOCX · 单个文件不超过 20 MB</p></div><button className="secondary" disabled={uploading} onClick={()=>input.current.click()}>{uploading?'正在上传…':'选择文件'}</button></div>
  <input type="file" ref={input} className="visually-hidden" accept=".jpg,.jpeg,.png,.webp,.txt,.md,.pdf,.docx" onChange={event=>{if(event.target.files[0])upload(event.target.files[0]);event.target.value='';}}/>
  <input type="file" ref={photoInput} className="visually-hidden" accept="image/jpeg,image/png,image/webp" onChange={event=>{if(event.target.files[0])upload(event.target.files[0]);event.target.value='';}}/>
  {picker&&<div className="modal-footer"><span>已选 {selected.length} 份素材</span><button className="primary" onClick={onDone}>用于本篇创作</button></div>}
  {edit&&<Modal title={edit.sample?'示例素材':'素材内容与说明'} onClose={()=>setEdit(null)} wide><div className="asset-editor"><h3>{edit.name}</h3>{edit.kind==='image'&&<img className="asset-editor-image" src={edit.url} alt={edit.name}/>}<label>素材简介<textarea rows={4} value={edit.description||''} readOnly={edit.sample} onChange={event=>setEdit({...edit,description:event.target.value})} placeholder="补充图片内容或活动信息；请勿填写猜测的数据。"/></label>{edit.kind==='image'&&<>
   <label>专题路径<input value={(edit.classification?.topicPath||[]).join(' / ')} readOnly={edit.sample} onChange={event=>setClassification('topicPath',event.target.value.split('/').map(part=>part.trim()).filter(Boolean))} placeholder="例如：上海大学 / 体育节"/></label>
   <label>辅助标签<input value={(edit.classification?.tags||[]).join('、')} readOnly={edit.sample} onChange={event=>setClassification('tags',event.target.value.split(/[、,，]/).map(tag=>tag.trim()).filter(Boolean))} placeholder="例如：操场、开幕式、合影"/></label>
   <label>活动名称<input value={edit.classification?.eventName||''} readOnly={edit.sample} onChange={event=>setClassification('eventName',event.target.value)} placeholder="例如：春季校园体育节"/></label>
   <label>活动日期<input type="date" value={edit.classification?.eventDate||''} readOnly={edit.sample} onChange={event=>setClassification('eventDate',event.target.value||null)}/></label>
   <label>图片时间<input type="date" value={edit.capturedAt||''} readOnly={edit.sample} onChange={event=>setEdit({...edit,capturedAt:event.target.value||null,capturedAtSource:event.target.value?'manual':null})}/><small>优先来自图片属性或文件名；修改后会标记为手动补充。</small></label>
   {classificationStatusMessage(edit.classification,services.vision)&&<p className="helper">{classificationStatusMessage(edit.classification,services.vision)}</p>}
   </>}{edit.kind!=='image'&&<><label>用途<select value={edit.kind} disabled={edit.sample} onChange={event=>setEdit({...edit,kind:event.target.value})}><option value="document">产品 / 活动资料</option><option value="terminology">品牌术语</option></select></label><label>提取的正文<textarea rows={10} value={edit.text||''} readOnly={edit.sample} onChange={event=>setEdit({...edit,text:event.target.value})}/></label></>}<p className="helper">图片时间用于素材归档；图片时间、活动日期和上传日期分别记录，没有可靠日期时可以留空。</p>{!edit.sample&&<div className="modal-footer">{edit.kind==='image'&&services.vision&&<button className="secondary" disabled={saving} onClick={()=>classify(edit)}><ArrowClockwise size={16}/>重新运行 AI 分类</button>}<button className="primary" disabled={saving} onClick={save}>{saving?<Busy/>:'保存素材信息'}</button></div>}</div></Modal>}
 </div>;
}

function classificationStatusMessage(classification={},visionReady=false){
 if(classification.status==='pending')return visionReady?'AI 分类待处理，可重新识别或手动填写专题。':'专题尚未确认，可手动填写专题路径后保存。';
 if(['queued','processing'].includes(classification.status))return '图片已保存，AI 分类正在后台处理；可稍后刷新，或先手动填写。';
 if(classification.status==='failed')return classification.reviewReason||'AI 分类失败，可重试或手动填写专题。';
 if(classification.status==='needs-review')return classification.reviewReason||'部分分类信息需要核对。';
 if(classification.status==='suggested')return `AI 分类建议置信度 ${Math.round((classification.confidence||0)*100)}%，请核对后保存。`;
 return classification.reviewReason||'';
}
