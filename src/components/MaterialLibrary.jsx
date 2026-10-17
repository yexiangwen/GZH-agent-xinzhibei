import { useEffect,useMemo,useRef,useState } from 'react';
import { MagnifyingGlass,UploadSimple,Plus,Check,Trash,Books,CalendarBlank,Tag,ArrowClockwise,Funnel,Image as ImageIcon,FileText,TextAa,CaretRight } from '@phosphor-icons/react';
import { Modal,IconButton,Busy,AssetIcon } from './Shared.jsx';
import { api,fileSize } from '../api.js';
import { collectDirectoryMaterials } from '../localMaterialLibrary.js';
import { searchMaterials } from '../materialSearch.js';
import { materialCollections,groupMaterialCollections } from '../materialCollections.js';
import { ImageBrandFields } from './ImageBrandFields.jsx';

const imageTabs=[['all','全部素材'],['image','图片'],['document','文档'],['terminology','品牌术语']];
const pathKey=path=>JSON.stringify(Array.isArray(path)?path:[]);
const timelineDate=asset=>asset.capturedAt||'';
const timelineYear=asset=>timelineDate(asset).slice(0,4);
const displayDate=value=>value?new Date(`${value}T00:00:00+08:00`).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}):'';
const uploadDate=value=>value?new Date(value).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}):'';
const dateSourceLabel={exif:'图片属性',filename:'文件名',manual:'手动补充'};

export function MaterialLibrary({materials,selected,onSelect,onRefresh,notify,services,picker=false,onDone,onSettings,localLibrary,onRegisterLocalDirectory,onReauthorizeLocalDirectory,onSyncLocalMaterials}){
 const [search,setSearch]=useState(''),[filter,setFilter]=useState('all'),[timeFilter,setTimeFilter]=useState('all'),[exactDate,setExactDate]=useState(''),[reviewFilter,setReviewFilter]=useState('all'),[topicFilter,setTopicFilter]=useState([]),[edit,setEdit]=useState(null),[saving,setSaving]=useState(false),[uploadProgress,setUploadProgress]=useState(null),[folderScanning,setFolderScanning]=useState(false),[topics,setTopics]=useState([]),[filtersOpen,setFiltersOpen]=useState(false),[batchMode,setBatchMode]=useState(false),[batchSelected,setBatchSelected]=useState([]),[bulkDeleting,setBulkDeleting]=useState(false);
 const input=useRef(null),photoInput=useRef(null),folderInput=useRef(null);
 const [smartResult,setSmartResult]=useState(null),[searchBusy,setSearchBusy]=useState(false),[searchError,setSearchError]=useState('');
 const searchVersion=useRef(0);
 useEffect(()=>()=>{searchVersion.current++;},[]);
 const materialRevision=useMemo(()=>JSON.stringify(materials.map(a=>[a.id,a.kind,a.name,a.capturedAt,a.classification,a.description,a.text])),[materials]);
 useEffect(()=>{searchVersion.current++;setSmartResult(null);setSearchBusy(false);setSearchError('');setBatchSelected([]);},[materialRevision]);
 function changeSearch(value){searchVersion.current++;setSearch(value);setSmartResult(null);setSearchBusy(false);setSearchError('');setBatchSelected([]);}
 async function smartSearch(){
  if(!search.trim()||searchBusy)return;
  const version=++searchVersion.current;setSearchBusy(true);setSearchError('');setBatchSelected([]);
  try{const result=await api('/materials/search',{method:'POST',body:{query:search.trim()}});if(version===searchVersion.current)setSmartResult({query:search,ids:result.assets.map(a=>a.id),queries:result.queries,limited:result.limited});}
  catch(error){if(version===searchVersion.current){setSmartResult(null);setSearchError(`${error.message} 当前显示模糊搜索结果。`);}}
  finally{if(version===searchVersion.current)setSearchBusy(false);}
 }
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
 const localResults=useMemo(()=>searchMaterials(search,materials),[search,materials]);
 const searchResults=smartResult?.query===search?smartResult.ids.map(id=>materials.find(a=>a.id===id)).filter(Boolean):localResults;
 const matchedPaths=new Set(searchResults.map(a=>pathKey(a.classification?.topicPath||[])));
 const visibleTopics=topicPaths.filter(path=>!search||matchedPaths.has(pathKey(path))||searchMaterials(search,[{classification:{topicPath:path}}]).length>0);
 const visible=searchResults.filter(asset=>{
  const classification=asset.classification||{},year=timelineYear(asset);
  if(filter!=='all'&&asset.kind!==filter)return false;
  if(!matchesTopic(asset))return false;
  if(asset.sample&&(timeFilter==='missing-time'||reviewFilter==='topic'))return false;
  if(exactDate&&(asset.kind!=='image'||timelineDate(asset)!==exactDate))return false;
  if(timeFilter==='missing-time'&&(asset.kind!=='image'||year))return false;
  if(timeFilter!=='all'&&timeFilter!=='missing-time'&&year!==timeFilter)return false;
  if(reviewFilter==='topic'&&(asset.kind!=='image'||classification.status==='confirmed'&&classification.topicPath?.length))return false;
  return true;
 });
 const batchable=visible.filter(asset=>!asset.sample);
 const collections=picker?[{kind:'picker',assets:visible}]:groupMaterialCollections(visible);
 function openCollection(kind){setFilter(kind);if(kind==='document'||kind==='terminology'){setTimeFilter('all');setExactDate('');setReviewFilter('all');}}
 function returnToFolders(){openCollection('all');changeSearch('');setTopicFilter([]);setTimeFilter('all');setExactDate('');setReviewFilter('all');leaveBatchMode();}
 const activeFilterCount=[topicFilter.length>0,timeFilter!=='all',Boolean(exactDate),reviewFilter!=='all'].filter(Boolean).length;
 const rootView=!picker&&filter==='all'&&!search.trim()&&!activeFilterCount&&!batchMode;
 useEffect(()=>{setBatchSelected([]);},[search,filter,timeFilter,exactDate,reviewFilter,pathKey(topicFilter),smartResult]);
 function toggleBatch(id){setBatchSelected(ids=>ids.includes(id)?ids.filter(item=>item!==id):[...ids,id]);}
 function leaveBatchMode(){setBatchMode(false);setBatchSelected([]);}
 async function deleteSelected(){
  const ids=batchSelected.filter(id=>batchable.some(asset=>asset.id===id));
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
   if(edit.kind==='image')payload.classification={...edit.classification,topicPath:(edit.topicDraft||'').split('/').map(part=>part.trim()).filter(Boolean)};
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
 async function remove(asset){if(!window.confirm(`删除「${asset.name}」？原文件将从本地素材库删除。`))return;try{await api(`/materials/${asset.id}`,{method:'DELETE'});await onRefresh();await loadTopics();setEdit(null);notify('素材已删除。');}catch(error){notify(error.message,'error');}}
 function openEdit(asset){setEdit({...asset,topicDraft:(asset.classification?.topicPath||[]).join(' / '),classification:{...(asset.classification||{}),topicPath:asset.classification?.topicPath||[],tags:asset.classification?.tags||[]}});}
 async function pickFolder(){
  if(typeof window.showDirectoryPicker!=='function'){folderInput.current?.click();return;}
  try{
   const directory=await window.showDirectoryPicker({id:'studio-one-time-folder-upload',mode:'read'});
   setFolderScanning(true);
   const {files,skipped}=await collectDirectoryMaterials(directory);
   setFolderScanning(false);
   await uploadFiles(files,{folder:true,skippedCount:skipped});
  }catch(error){if(error?.name!=='AbortError')notify(`读取文件夹失败：${error.message||'请重新选择文件夹。'}`,'error');}
  finally{setFolderScanning(false);}
 }
 async function uploadFiles(fileList,{folder=false,skippedCount=0}={}){
  const selectedFiles=Array.from(fileList||[]).map(item=>item?.file&&item?.relativePath?item:{file:item,relativePath:item?.webkitRelativePath||''});
  if(!selectedFiles.length){if(folder)notify('这个文件夹没有支持的图片或文档，请选择含 JPG、PNG、WebP、PDF、DOCX、TXT 或 MD 文件的文件夹。','error');return;}
  if(folder&&selectedFiles.some(item=>!item.relativePath)){notify('当前浏览器没有提供文件夹路径，请改用批量选择文件。','error');return;}
  const files=folder?selectedFiles.filter(item=>/\.(jpe?g|png|webp|txt|md|pdf|docx)$/i.test(item.file.name)):selectedFiles;
  const skipped=skippedCount+selectedFiles.length-files.length;
  if(!files.length){notify('这个文件夹没有支持的图片或文档，请选择含 JPG、PNG、WebP、PDF、DOCX、TXT 或 MD 文件的文件夹。','error');return;}
  const uploaded=[],failed=[];setUploadProgress({done:0,total:files.length});
  try{
   for(const [index,{file,relativePath}] of files.entries()){
    try{const form=new FormData();form.append('file',file);if(folder)form.append('relativePath',relativePath);uploaded.push(await api('/materials',{method:'POST',body:form}));}
    catch(error){failed.push({name:file.name,message:error.message});}
    setUploadProgress({done:index+1,total:files.length});
   }
   if(uploaded.length){await onRefresh();await loadTopics();if(picker)uploaded.forEach(asset=>onSelect(asset.id));}
   if(failed.length)notify(`已上传 ${uploaded.length} 份，${failed.length} 份失败（${failed[0].name}：${failed[0].message}）。${skipped?`已跳过 ${skipped} 份不支持的文件。`:''}请先刷新素材列表确认，再重试失败文件。`,'error');
   else notify(`已上传 ${uploaded.length} 份素材${skipped?`，跳过 ${skipped} 份不支持的文件`:''}。${folder?'文件夹名已作为专题；':''}${services.vision?'图片会在后台由 AI 核对并补充内容。':'可在图片详情中手动核对专题。'}`);
  }catch(error){notify(`上传后刷新失败：${error.message}。请先刷新素材列表确认，再重试。`,'error');}
  finally{setUploadProgress(null);}
 }
 const uploading=uploadProgress!==null||folderScanning;
 const uploadActivity=folderScanning?'正在读取文件夹':uploadProgress?`上传中 ${uploadProgress.done}/${uploadProgress.total}`:'';
 const localPreview=['localhost','127.0.0.1'].includes(window.location.hostname);
 const sharedBackend=localPreview&&!['localhost','127.0.0.1'].includes(new URL(__MATERIAL_API_TARGET__).hostname);
 const selectedTopic=getTopic(topicFilter);
 const timelineYears=[...new Set(selectedTopic?.years||topics.flatMap(topic=>topic.years||[]))].sort((a,b)=>b.localeCompare(a));
 const setClassification=(key,value)=>setEdit(current=>({...current,classification:{...(current.classification||{}),[key]:value}}));
 return <div className={picker?'library picker':'page library'}>
  {!picker&&<div className="page-title"><div><span className="eyebrow">YOUR MATERIALS</span><h1>我的素材</h1><p>图片、文档，各归其位。打开文件夹，找到创作需要的素材。</p><small className="folder-picker-help">上传文件夹时，选择并确认整个文件夹即可，无需逐张点照片。</small></div><div className="material-upload-actions"><button type="button" className="primary folder-upload-button" disabled={uploading} onClick={pickFolder}><UploadSimple size={19}/>选择整个文件夹</button><button type="button" className="secondary" disabled={uploading} onClick={()=>input.current?.click()}>{uploading?<Busy text={uploadActivity}/>:<><UploadSimple size={19}/>选择单张或多张文件</>}</button><button type="button" className="secondary mobile-photo-upload" disabled={uploading} onClick={()=>photoInput.current?.click()}>{uploading?uploadActivity:'从相册批量上传'}</button></div></div>}
  {!picker&&localPreview&&<div className="library-connection-notice" role="status"><strong>{sharedBackend?'本机页面已连接云端素材库':'当前是独立的本机素材库'}</strong><span>{sharedBackend?'这个页面的上传、图片和 AI 分类都由腾讯云同一台服务器处理；手机端也能看到这里的新素材。':'本机模式的数据不会自动同步到腾讯云；请用默认启动方式连接共享后端。'}</span></div>}
  {!picker&&!services.vision&&<div className="library-connection-notice warning" role="status"><strong>当前服务未接通图片识别</strong><span>{services.modelError||'上传仍会保存图片，但不会生成专题。API Key 只保存在实际运行的服务端，不会随 GitHub 代码同步。'}</span>{onSettings&&<button type="button" className="text-button" onClick={onSettings}>检查模型设置</button>}</div>}
  {uploading&&<div className="library-upload-progress" role="status" aria-live="polite"><strong>{folderScanning?'正在读取文件夹中的素材':`正在上传 ${uploadProgress.done} / ${uploadProgress.total} 份素材`}</strong><span>请保持页面打开，完成后会显示上传结果。</span><progress aria-label="素材上传进度" max={uploadProgress?.total||1} value={folderScanning?undefined:uploadProgress.done}/></div>}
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
  <div className="material-command-bar">
   <div className="library-toolbar">{picker?<div className="tabs">{imageTabs.map(([key,label])=><button className={filter===key?'active':''} onClick={()=>openCollection(key)} key={key}>{label}</button>)}</div>:<div className="material-breadcrumb"><button type="button" className={filter==='all'?'current':''} onClick={returnToFolders}>全部素材</button>{filter!=='all'&&<><CaretRight size={14}/><span>{materialCollections.find(collection=>collection.kind===filter)?.label}</span></>}</div>}<div className="material-search-controls"><label className="search"><MagnifyingGlass size={19}/><input aria-label="搜索素材" placeholder="专题、标签、说明，如：志愿者 合影" value={search} onChange={event=>changeSearch(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();smartSearch();}}}/></label><button type="button" className="secondary ai-search-button" disabled={!search.trim()||searchBusy} onClick={smartSearch}>{searchBusy?<Busy text="搜索中…"/>:'AI 搜索'}</button></div></div>
   <div className="material-command-actions"><button type="button" className={`material-filter-trigger ${filtersOpen?'active':''}`} aria-expanded={filtersOpen} onClick={()=>setFiltersOpen(open=>!open)}><Funnel size={16}/>筛选条件{activeFilterCount>0&&<b>{activeFilterCount}</b>}</button>{!picker&&!batchMode&&<button className="secondary material-batch-trigger" onClick={()=>setBatchMode(true)}>批量管理</button>}</div>
  </div>
  <div className="material-search-status" role="status" aria-live="polite">{searchError|| (searchBusy?'AI 正在理解关键词与画面描述…':smartResult?.query===search?`AI 搜索 · ${visible.length} 份结果${smartResult.queries.length?` · 关键词：${smartResult.queries.join(' / ')}`:''}${smartResult.limited?' · 已显示部分结果，请补充关键词缩小范围':''}`:search?`模糊搜索 · ${visible.length} 份结果，按相关度排序`:'支持专题、简称、近似词、标签和文档内容；点击 AI 搜索可描述你想找的画面。')}{smartResult&&<button type="button" className="text-button" onClick={()=>{setSmartResult(null);setBatchSelected([]);}}>返回模糊搜索</button>}</div>
  {rootView&&<nav className="material-folders" aria-label="素材分类文件夹">{materialCollections.map(collection=><button type="button" className={`material-folder ${collection.kind}`} key={collection.kind} onClick={()=>openCollection(collection.kind)} aria-label={`打开${collection.label}文件夹`}><CollectionIcon kind={collection.kind}/><span className="material-folder-copy"><strong>{collection.label}</strong><small>{materials.filter(asset=>asset.kind===collection.kind).length} 个项目</small></span></button>)}</nav>}
  {(filtersOpen||picker)&&<div className="library-filter-panel">
   <div className="library-filter-line"><span><Tag size={15}/>专题</span><button className={!topicFilter.length?'active':''} onClick={()=>setTopicFilter([])}>全部专题</button>{visibleTopics.map(path=><button className={pathKey(topicFilter)===pathKey(path)?'active':''} key={pathKey(path)} onClick={()=>setTopicFilter(path)}>{path.join(' / ')}</button>)}</div>
   {filter!=='document'&&filter!=='terminology'&&<><div className="library-filter-line"><span><CalendarBlank size={15}/>图片时间</span><button className={timeFilter==='all'&&!exactDate?'active':''} onClick={()=>{setTimeFilter('all');setExactDate('');}}>全部时间</button>{timelineYears.map(year=><button className={timeFilter===year?'active':''} key={year} onClick={()=>{setTimeFilter(year);setExactDate('');}}>{year}</button>)}<button className={timeFilter==='missing-time'?'active':''} onClick={()=>{setTimeFilter('missing-time');setExactDate('');}}>缺少图片时间</button></div><div className="library-filter-line"><label className="material-date-search"><span><CalendarBlank size={15}/>指定日期</span><input type="date" aria-label="按图片时间查找日期" value={exactDate} onChange={event=>{setExactDate(event.target.value);setTimeFilter('all');}}/></label>{exactDate&&<button onClick={()=>setExactDate('')}>清除日期</button>}</div><div className="library-filter-line"><span><Check size={15}/>整理状态</span><button className={reviewFilter==='all'?'active':''} onClick={()=>setReviewFilter('all')}>全部</button><button className={reviewFilter==='topic'?'active':''} onClick={()=>setReviewFilter('topic')}>待确认专题</button></div></>}
  </div>}
  {!picker&&batchMode&&<div className="library-batch-bar is-active" aria-live="polite"><strong>批量管理 · 已选 {batchSelected.length} 份</strong><span>只会操作当前筛选结果中的非示例素材</span><button className="secondary" disabled={!batchable.length||bulkDeleting} onClick={()=>setBatchSelected(ids=>[...new Set([...ids,...batchable.map(asset=>asset.id)])])}>选中当前结果（{batchable.length}）</button><button className="secondary" disabled={!batchSelected.length||bulkDeleting} onClick={()=>setBatchSelected([])}>清空选择</button><button className="secondary" disabled={bulkDeleting} onClick={leaveBatchMode}>完成</button><button className="batch-delete" disabled={!batchSelected.length||bulkDeleting} onClick={deleteSelected}>{bulkDeleting?<Busy text="正在删除…"/>:`删除已选（${batchSelected.length}）`}</button></div>}
  <div className="material-collections">{(rootView?[]:collections).map(collection=><section className={`material-collection ${collection.kind}`} key={collection.kind} aria-label={picker?'可选素材':`${collection.label}素材`}>
   {!picker&&<header className="material-collection-heading"><div>{collection.kind==='image'?<ImageIcon size={19}/>:collection.kind==='terminology'?<TextAa size={19}/>:<FileText size={19}/>}<h2>{collection.label}</h2><span>{collection.assets.length} {collection.unit}</span></div><small>{search?'按搜索相关度排序':collection.description}</small></header>}
   <div className="material-grid">{collection.assets.map(asset=>{
   const classification=asset.classification||{},topicPath=classification.topicPath||[];
   const isSelected=batchMode?batchSelected.includes(asset.id):selected.includes(asset.id);
   return <div className={`material-card ${asset.kind!=='image'&&!picker?'material-file-card':''} ${isSelected?'selected':''}`} key={asset.id}>
    <button className="material-visual" aria-label={batchMode?`批量选择 ${asset.name}`:picker?`选择 ${asset.name}`:asset.kind==='image'?`查看图片详情：${topicPath.join(' / ')||'待命名专题'}`:`查看文档详情：${asset.name}`} aria-pressed={batchMode||picker?isSelected:undefined} disabled={batchMode&&asset.sample||bulkDeleting} onClick={()=>batchMode?toggleBatch(asset.id):picker?onSelect(asset.id):openEdit(asset)}>{asset.kind==='image'?<img src={asset.url} alt="" loading="lazy" decoding="async"/>:picker?<div className="document-preview"><AssetIcon asset={asset}/><p>{(asset.description||asset.text||'暂无文字说明').slice(0,90)}</p></div>:<div className="material-file-icon"><AssetIcon asset={asset} size={76}/><span>{asset.kind==='terminology'?'术语':asset.name.split('.').pop()?.toUpperCase().slice(0,6)||'FILE'}</span></div>}{(picker||batchMode)&&<span className="selection-indicator">{isSelected?<Check size={15} weight="bold"/>:<Plus size={15}/>}</span>}</button>
    {asset.kind==='image'?<div className="material-topic-only"><span>{topicPath.join(' / ')||'待命名专题'}</span></div>:<div className="material-meta"><strong>{asset.name}</strong>{topicPath.length>0&&<small>专题：{topicPath.join(' / ')}</small>}<small>{asset.sample?'示例素材':fileSize(asset.size)} · {asset.kind==='terminology'?'术语':'文档'}</small><div><button className="text-button" onClick={()=>openEdit(asset)}>查看与编辑</button>{!batchMode&&!asset.sample&&<IconButton label={`删除 ${asset.name}`} onClick={()=>remove(asset)}><Trash size={17}/></IconButton>}</div></div>}
   </div>;
  })}</div></section>)}
   {!visible.length&&!rootView&&<div className="empty-state"><Books size={42} weight="duotone"/><h2>{search||timeFilter!=='all'||exactDate||reviewFilter!=='all'||topicFilter.length?'没有找到匹配素材':'这里还没有素材'}</h2><p>{materials.length===0?'上传图片后，系统会优先读取图片属性中的拍摄时间，其次识别文件名日期；专题可在素材编辑中补充。':exactDate?'这一天没有找到图片，可更换日期或清除筛选。':timeFilter==='missing-time'?'这些图片没有可靠的拍摄日期，可在素材编辑中手动补充。':reviewFilter==='topic'?'当前结果中没有待确认的专题。':search||timeFilter!=='all'?'换个专题或时间条件试试。':'先上传一份产品资料、活动大纲或图片。'}</p></div>}
  </div>
  <div className="upload-strip"><UploadSimple size={22}/><div><strong>素材会留在当前工作空间</strong><p>选择整个文件夹后，图片和 PDF、DOCX、TXT、MD 文档会一起上传，按文件夹名归入专题；AI 仍会逐张核对图片。图片时间优先取 EXIF，其次取文件名日期；单个文件不超过 20 MB。</p></div><button type="button" className="primary folder-upload-button" disabled={uploading} onClick={pickFolder}>选择整个文件夹</button><button type="button" className="secondary" disabled={uploading} onClick={()=>input.current?.click()}>{uploading?uploadActivity:'选择单张或多张文件'}</button></div>
  <input type="file" ref={input} className="visually-hidden" multiple accept=".jpg,.jpeg,.png,.webp,.txt,.md,.pdf,.docx" onChange={event=>{uploadFiles(event.target.files);event.target.value='';}}/>
  <input type="file" ref={photoInput} className="visually-hidden" multiple accept="image/jpeg,image/png,image/webp" onChange={event=>{uploadFiles(event.target.files);event.target.value='';}}/>
  <input type="file" ref={folderInput} className="visually-hidden" multiple webkitdirectory="" aria-label="选择素材文件夹" onChange={event=>{uploadFiles(event.target.files,{folder:true});event.target.value='';}}/>
  {picker&&<div className="modal-footer"><span>已选 {selected.length} 份素材</span><button className="primary" disabled={uploading} onClick={onDone}>用于本篇创作</button></div>}
  {edit&&<Modal title={edit.kind==='image'?'图片详情':'素材内容与说明'} onClose={()=>setEdit(null)} wide><div className="asset-editor"><h3>{edit.kind==='image'?(edit.topicDraft||'待命名专题'):edit.name}</h3>{edit.kind==='image'&&<><img className="asset-editor-image" src={edit.url} alt={edit.name}/><div className="asset-detail-dates"><span>图片时间：{edit.capturedAt?`${displayDate(edit.capturedAt)} · ${dateSourceLabel[edit.capturedAtSource]||'来源待确认'}`:'暂无可靠图片时间'}</span><span>活动日期：{edit.classification?.eventDate?displayDate(edit.classification.eventDate):'未填写'}</span><span>上传日期：{edit.createdAt?uploadDate(edit.createdAt):'未知'}</span></div><p className="asset-detail-name">原文件：{edit.name}</p></>}<label>素材简介<textarea rows={4} value={edit.description||''} readOnly={edit.sample} onChange={event=>setEdit({...edit,description:event.target.value})} placeholder="补充图片内容或活动信息；请勿填写猜测的数据。"/></label>{edit.kind==='image'&&<>
   <label>专题名称（可自行命名或修改）<input value={edit.topicDraft||''} readOnly={edit.sample} onChange={event=>setEdit(current=>({...current,topicDraft:event.target.value}))} placeholder="例如：上海大学 / 体育节"/><small>可直接输入一个专题；用 / 分隔多级专题。保存后会以你的命名为准。</small></label>
   {!!edit.classification?.folderTopicPath?.length&&<p className="helper">文件夹专题：{edit.classification.folderTopicPath.join(' / ')}{edit.classification?.aiTopicPath?.length?` · AI 建议：${edit.classification.aiTopicPath.join(' / ')}`:''}</p>}
   <label>辅助标签<input value={(edit.classification?.tags||[]).join('、')} readOnly={edit.sample} onChange={event=>setClassification('tags',event.target.value.split(/[、,，]/).map(tag=>tag.trim()).filter(Boolean))} placeholder="例如：操场、开幕式、合影"/></label>
   <ImageBrandFields branding={edit.classification?.branding} readOnly={edit.sample} onChange={value=>setClassification('branding',value)}/>
   <label>活动名称<input value={edit.classification?.eventName||''} readOnly={edit.sample} onChange={event=>setClassification('eventName',event.target.value)} placeholder="例如：春季校园体育节"/></label>
   <label>活动日期<input type="date" value={edit.classification?.eventDate||''} readOnly={edit.sample} onChange={event=>setClassification('eventDate',event.target.value||null)}/></label>
   <label>图片时间<input type="date" value={edit.capturedAt||''} readOnly={edit.sample} onChange={event=>setEdit({...edit,capturedAt:event.target.value||null,capturedAtSource:event.target.value?'manual':null})}/><small>优先来自图片属性或文件名；修改后会标记为手动补充。</small></label>
   {classificationStatusMessage(edit.classification,services.vision)&&<p className="helper">{classificationStatusMessage(edit.classification,services.vision)}</p>}
   </>}{edit.kind!=='image'&&<><label>用途<select value={edit.kind} disabled={edit.sample} onChange={event=>setEdit({...edit,kind:event.target.value})}><option value="document">产品 / 活动资料</option><option value="terminology">品牌术语</option></select></label><label>提取的正文<textarea rows={10} value={edit.text||''} readOnly={edit.sample} onChange={event=>setEdit({...edit,text:event.target.value})}/></label></>}<p className="helper">图片时间用于素材归档；图片时间、活动日期和上传日期分别记录，没有可靠日期时可以留空。</p>{!edit.sample&&<div className="modal-footer">{edit.kind==='image'&&<button className="secondary asset-detail-delete" disabled={saving} onClick={()=>remove(edit)}><Trash size={16}/>删除图片</button>}{edit.kind==='image'&&services.vision&&<button className="secondary" disabled={saving||['queued','processing'].includes(edit.classification?.status)} onClick={()=>classify(edit)}><ArrowClockwise size={16}/>{edit.classification?.status==='failed'?'重试识别':'重新运行 AI 分类'}</button>}<button className="primary" disabled={saving} onClick={save}>{saving?<Busy/>:'保存素材信息'}</button></div>}</div></Modal>}
 </div>;
}

function CollectionIcon({kind}){
 const Icon=kind==='image'?ImageIcon:kind==='terminology'?TextAa:FileText;
 return <span className="material-folder-icon" aria-hidden="true"><img className="folder-silhouette" src="/assets/material-folder.png" alt=""/><Icon className="folder-emblem" size={34} weight="duotone"/></span>;
}

function classificationStatusMessage(classification={},visionReady=false){
 if(classification.status==='pending')return visionReady?'AI 分类待处理，可重新识别或手动填写专题。':'专题尚未确认，可手动填写专题路径后保存。';
 if(['queued','processing'].includes(classification.status))return classification.folderTopicPath?.length?'已按文件夹名填写专题，AI 正在后台核对；可稍后刷新。':'图片已保存，AI 分类正在后台处理；可稍后刷新，或先手动填写。';
 if(classification.status==='failed')return classification.reviewReason||'AI 分类失败，可重试或手动填写专题。';
 if(classification.status==='needs-review')return classification.reviewReason||'部分分类信息需要核对。';
 if(classification.status==='suggested')return classification.folderTopicPath?.length?classification.reviewReason:`AI 分类建议置信度 ${Math.round((classification.confidence||0)*100)}%，请核对后保存。`;
 return classification.reviewReason||'';
}
