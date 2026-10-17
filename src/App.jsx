import { useState,useEffect,useCallback,useRef } from 'react';
import { Leaf,FileText,Folder,Files,CalendarBlank,GearSix,CaretDown,WechatLogo,X,CheckCircle,WarningCircle,List } from '@phosphor-icons/react';
import { api } from './api.js';
import { getMaterialDirectoryStatus,getMaterialDirectorySummary,getRegisteredDirectoryName,localLibrarySupported,registerMaterialDirectory,requestMaterialDirectoryPermission,saveMaterialDirectorySummary,scanMaterialDirectory } from './localMaterialLibrary.js';
import { Composer } from './components/Composer.jsx';
import { CreationAccess } from './components/CreationAccess.jsx';
import { ArticleEditor } from './components/ArticleEditor.jsx';
import { ArticleImagePicker } from './components/ArticleImagePicker.jsx';
import { ArticlePreview } from './components/ArticlePreview.jsx';
import { MaterialLibrary } from './components/MaterialLibrary.jsx';
import { DraftHistory } from './components/DraftHistory.jsx';
import { Inspiration } from './components/Inspiration.jsx';
import { Settings,LoginModal } from './components/Settings.jsx';
import { MaterialLibraries } from './components/MaterialLibraries.jsx';
import { Modal,IconButton,Busy } from './components/Shared.jsx';

let startup;
async function bootstrap(autoDemo=false){let data=await api('/bootstrap');if(autoDemo&&!data.user&&data.services.mode==='demo'){await api('/auth/demo',{method:'POST'});data=await api('/bootstrap');}return data;}
const isMaterialPath=()=>window.location.pathname.replace(/\/+$/,'')==='/materials';
const isLocalPreview=()=>['localhost','127.0.0.1'].includes(window.location.hostname);
export function App(){
 const [boot,setBoot]=useState(null),[view,setView]=useState(()=>isMaterialPath()?'materials':'create'),[article,setArticle]=useState(null),[materials,setMaterials]=useState([]),[drafts,setDrafts]=useState([]),[selected,setSelected]=useState([]),[prompt,setPrompt]=useState(''),[recommendations,setRecommendations]=useState([]),[recommendationPrompt,setRecommendationPrompt]=useState(''),[recommendationScope,setRecommendationScope]=useState('any'),[recommendationTopicPath,setRecommendationTopicPath]=useState([]),[automaticRecommendationIds,setAutomaticRecommendationIds]=useState([]),[autoSync,setAutoSync]=useState(true),[useTrends,setUseTrends]=useState(false),[busy,setBusy]=useState(false),[picker,setPicker]=useState(false),[risks,setRisks]=useState(false),[login,setLogin]=useState(false),[toast,setToast]=useState(null),[reader,setReader]=useState(false),[mobileTab,setMobileTab]=useState('create'),[menu,setMenu]=useState(false),[workspaceMenu,setWorkspaceMenu]=useState(false),[libraryDialog,setLibraryDialog]=useState(false),[startError,setStartError]=useState('');
 const [localLibrary,setLocalLibrary]=useState({supported:localLibrarySupported(),directoryStatus:'loading',directoryName:'',status:'idle',lastScan:null,total:0,processed:0,created:0,updated:0,unchanged:0,skipped:0,failed:0,errors:[]});
 const [cloudLogin,setCloudLogin]=useState(false),[siteUser,setSiteUser]=useState('studio'),[sitePassword,setSitePassword]=useState(''),[siteConnecting,setSiteConnecting]=useState(false);
 const notify=useCallback((message,type='success')=>setToast({message,type,id:Date.now()}),[]);
 const [editing,setEditing]=useState(null);
 const [replacingImage,setReplacingImage]=useState(null);
 const [useOnlineImages,setUseOnlineImages]=useState(true);
 const epoch=useRef(0);
 const inviteAfterLogin=useRef(false);
 const currentWorkspace=useRef(null);
 currentWorkspace.current=boot?.user?.materialWorkspace||null;
 const localSyncRunning=useRef(new Set());
 const localSyncPending=useRef(new Set());
 const refreshData=useCallback(async()=>{const started=epoch.current;const [m,d]=await Promise.all([api('/materials'),api('/drafts')]);if(started!==epoch.current)return;setMaterials(m);setDrafts(d);setSelected(ids=>ids.filter(id=>id.startsWith('sample-')||m.some(a=>a.id===id)));},[]);
 async function refreshLocalLibraryStatus(workspace=boot?.user?.materialWorkspace){
  if(!workspace)return;
  try{
   const [directoryStatus,directoryName,lastScan]=await Promise.all([getMaterialDirectoryStatus(workspace),getRegisteredDirectoryName(workspace),getMaterialDirectorySummary(workspace)]);
   if(currentWorkspace.current!==workspace)return;
   setLocalLibrary(current=>({...current,supported:localLibrarySupported(),directoryStatus,directoryName,...(current.status==='scanning'?{lastScan:lastScan?.lastScan||current.lastScan}:lastScan||{})}));
  }catch(error){if(currentWorkspace.current===workspace)setLocalLibrary(current=>({...current,status:'failed',errors:[{name:'本地素材库',message:error.message||'无法读取文件夹设置。'}]}));}
 }
 async function syncLocalMaterials({manual=false}={}){
  const workspace=boot?.user?.materialWorkspace;
  if(!workspace)return;
  if(localSyncRunning.current.has(workspace)){localSyncPending.current.add(workspace);return;}
  localSyncRunning.current.add(workspace);
  const started=epoch.current,counts={created:0,updated:0,unchanged:0,skipped:0,failed:0},errors=[];
  const isCurrent=()=>started===epoch.current&&currentWorkspace.current===workspace;
  try{
   const [directoryStatus,directoryName]=await Promise.all([getMaterialDirectoryStatus(workspace),getRegisteredDirectoryName(workspace)]);
   if(!isCurrent())return;
   setLocalLibrary(current=>({...current,supported:localLibrarySupported(),directoryStatus,directoryName}));
   if(directoryStatus!=='granted'){
    setLocalLibrary(current=>({...current,status:'idle',directoryStatus,directoryName}));
    return;
   }
   let known=await api('/materials');
   if(!isCurrent())return;
   let processed=0;
   setLocalLibrary(current=>({...current,status:'scanning',directoryStatus,directoryName,total:0,processed:0,created:0,updated:0,unchanged:0,skipped:0,failed:0,errors:[]}));
   const result=await scanMaterialDirectory(workspace,async({file,sourceKey,contentHash,relativePath})=>{
    if(!isCurrent())throw new Error('工作空间已切换，本轮扫描已停止。');
    processed++;
    const sourceAsset=known.find(asset=>asset.sourceKey===sourceKey);
    if(sourceAsset?.contentHash===contentHash||known.some(asset=>asset.contentHash===contentHash))counts.unchanged++;
    else{
     const form=new FormData();form.append('file',file,file.name);form.append('sourceKey',sourceKey);form.append('workspaceId',workspace);form.append('relativePath',relativePath);
     try{
      const result=await api('/materials/local-sync',{method:'POST',body:form});
      if(!isCurrent())return;
      counts[result.status]=(counts[result.status]||0)+1;
      const index=known.findIndex(asset=>asset.id===result.asset.id);
      if(index>=0)known[index]=result.asset;else known.push(result.asset);
     }catch(error){counts.failed++;errors.push({name:file.name,message:error.message||'图片同步失败。'});}
    }
    if(isCurrent())setLocalLibrary(current=>({...current,processed,created:counts.created,updated:counts.updated,unchanged:counts.unchanged,failed:counts.failed,errors:[...errors].slice(-8)}));
   },()=>!isCurrent());
   if(!isCurrent())return;
   await refreshData();
   if(!isCurrent()||result.cancelled)return;
   const allErrors=[...result.errors,...errors];
   const failed=allErrors.length;
   const scanTime=new Date().toISOString();
   setLocalLibrary(current=>({...current,status:failed?'partial':'complete',directoryStatus:'granted',directoryName,total:result.total,processed,created:counts.created,updated:counts.updated,unchanged:counts.unchanged,skipped:result.skipped,failed,errors:allErrors.slice(-8),lastScan:scanTime}));
   await saveMaterialDirectorySummary(workspace,{status:failed?'partial':'complete',total:result.total,processed,created:counts.created,updated:counts.updated,unchanged:counts.unchanged,skipped:result.skipped,failed,lastScan:scanTime}).catch(()=>{});
   if(manual)notify(failed?`同步完成：新增 ${counts.created} 张，更新 ${counts.updated} 张，${failed} 项需要处理。`:`同步完成：新增 ${counts.created} 张，更新 ${counts.updated} 张。`,failed?'error':'success');
  }catch(error){
   if(isCurrent()){
    const needsPermission=error.code==='permission_required';
    setLocalLibrary(current=>({...current,status:needsPermission?'idle':'failed',directoryStatus:needsPermission?'needs-permission':current.directoryStatus,failed:errors.length,errors:[...errors,{name:'本地素材库',message:error.message||'扫描失败。'}].slice(-8)}));
    if(manual)notify(error.message||'本地素材库同步失败。','error');
   }
  }finally{
   localSyncRunning.current.delete(workspace);
   const rerun=localSyncPending.current.delete(workspace);
   if(rerun&&currentWorkspace.current===workspace)queueMicrotask(()=>syncLocalMaterials({manual:false}));
  }
 }
 async function registerLocalLibrary(){
  const workspace=boot?.user?.materialWorkspace;if(!workspace)return;
  try{
   const registration=await registerMaterialDirectory(workspace);
   if(currentWorkspace.current!==workspace)return;
   setLocalLibrary(current=>({...current,directoryStatus:'granted',directoryName:registration.name,status:'idle',errors:[]}));
   await syncLocalMaterials({manual:true});
  }catch(error){if(error.name!=='AbortError')notify(error.message||'无法登记本地素材库。','error');}
 }
 async function reauthorizeLocalLibrary(){
  const workspace=boot?.user?.materialWorkspace;if(!workspace)return;
  const granted=await requestMaterialDirectoryPermission(workspace);
  if(currentWorkspace.current!==workspace)return;
  if(!granted){setLocalLibrary(current=>({...current,directoryStatus:'needs-permission',status:'idle'}));notify('尚未获得文件夹读取权限。','error');return;}
  await refreshLocalLibraryStatus(workspace);
  await syncLocalMaterials({manual:true});
 }
 async function syncLocalLibraryNow(){await syncLocalMaterials({manual:true});}
 function clearRecommendations(removeSelected=true){if(removeSelected&&automaticRecommendationIds.length)setSelected(ids=>ids.filter(id=>!automaticRecommendationIds.includes(id)));setAutomaticRecommendationIds([]);setRecommendations([]);setRecommendationPrompt('');setRecommendationScope('any');setRecommendationTopicPath([]);}
 function updatePrompt(value){if(recommendationPrompt&&value.trim()!==recommendationPrompt)clearRecommendations();setPrompt(value);}
 useEffect(()=>{startup??=bootstrap(true);startup.then(data=>{setBoot(data);setLogin(!data.user||data.user.email==='demo@local.invalid');setArticle(data.sampleArticle);setSelected(data.sampleMaterials.map(x=>x.id));if(data.user)refreshData().catch(e=>notify(e.message,'error'));}).catch(e=>{setStartError(e.message);setCloudLogin(e.code==='cloud_auth_required');});},[]);
 async function connectCloudSite(event){
  event.preventDefault();setSiteConnecting(true);setStartError('');
  try{
   const response=await fetch('/__cloud-login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:siteUser,password:sitePassword})});
   const result=await response.json();
   if(!response.ok)throw new Error(result.error||'无法连接共享素材库。');
   setSitePassword('');window.location.reload();
  }catch(error){setStartError(error.message);setSiteConnecting(false);}
 }
 useEffect(()=>{const onPopState=()=>{setView(isMaterialPath()?'materials':'create');setMenu(false);setReader(false);};window.addEventListener('popstate',onPopState);return()=>window.removeEventListener('popstate',onPopState);},[]);
 useEffect(()=>{if(view!=='drafts'||!boot?.user)return;const started=epoch.current;refreshData().catch(error=>{if(started===epoch.current)notify(error.message,'error');});},[view,boot?.user?.workspace,refreshData,notify]);
 useEffect(()=>{
  const match=window.location.pathname.match(/^\/drafts\/([0-9a-f-]{36})$/i);
  if(!match||!boot?.user)return;
  const draft=drafts.find(item=>item.id===match[1]);
  if(draft)openDraft(draft);
 },[boot?.user?.materialWorkspace,drafts]);
 useEffect(()=>{if(boot?.user)refreshLocalLibraryStatus(boot.user.materialWorkspace);},[boot?.user?.materialWorkspace]);
 useEffect(()=>{if(boot?.user)syncLocalMaterials();},[boot?.user?.materialWorkspace]);
 useEffect(()=>{
  if(!boot?.user||view!=='materials')return;
  const refresh=()=>{if(document.visibilityState==='visible')refreshData().catch(()=>{});};
  const timer=setInterval(refresh,8000);
  window.addEventListener('focus',refresh);
  return()=>{clearInterval(timer);window.removeEventListener('focus',refresh);};
 },[boot?.user?.materialWorkspace,view,refreshData]);
 useEffect(()=>{if(!toast)return;const id=setTimeout(()=>setToast(null),7000);return()=>clearTimeout(id);},[toast]);
  function clearAccount(){epoch.current++;setEditing(null);setReplacingImage(null);setArticle(null);setMaterials([]);setDrafts([]);setSelected([]);setPrompt('');clearRecommendations(false);setBusy(false);setPicker(false);setRisks(false);setBoot(previous=>previous?{...previous,user:null}:previous);}
 async function refreshAccount(){clearAccount();const started=epoch.current,data=await bootstrap();if(started!==epoch.current)return;setBoot(data);if(!data.user)setLogin(true);setArticle(data.sampleArticle);setSelected(data.services.mode==='demo'?data.sampleMaterials.map(x=>x.id):[]);if(data.user)await refreshData();}
 async function refreshServices(){const started=epoch.current;try{const data=await bootstrap();if(started!==epoch.current)return;setBoot(data);if(!data.user)setLogin(true);notify('服务配置状态已刷新。');}catch(e){if(started===epoch.current)notify(e.message,'error');}}
 const allMaterials=[...materials,...(boot?.services.mode==='demo'?boot.sampleMaterials:[])];
 function select(id){setSelected(ids=>ids.includes(id)?ids.filter(x=>x!==id):[...ids,id]);}
 function changeView(next){const pathname=next==='materials'?'/materials':'/';if(window.location.pathname!==pathname)window.history.pushState(null,'',pathname);setView(next);setMenu(false);setReader(false);setWorkspaceMenu(false);}
 function newArticle(){setReplacingImage(null);setArticle(null);setPrompt('');clearRecommendations();setSelected([]);setMobileTab('create');changeView('create');}
 function requireUser(){if(boot?.user)return true;setLogin(true);return false;}
 function openInvites(){if(!boot?.user||boot.user.email==='demo@local.invalid'){inviteAfterLogin.current=true;setLogin(true);return;}setLibraryDialog('invite');}
 async function finishLogin(){await refreshAccount();if(inviteAfterLogin.current){inviteAfterLogin.current=false;setLibraryDialog('invite');}}
 async function upload(file){if(!requireUser())return;const started=epoch.current;setBusy(true);try{const form=new FormData();form.append('file',file);const asset=await api('/materials',{method:'POST',body:form});if(started!==epoch.current)return;await refreshData();if(started!==epoch.current)return;setSelected(ids=>[...ids.filter(x=>!x.startsWith('sample-')),asset.id]);notify(asset.kind==='image'&&asset.classification?.status==='queued'?'上传成功，图片已保存，AI 将在后台给出分类建议。':asset.kind==='image'?'上传成功，图片已保存，分类信息可在素材库补充。':'上传成功，素材已加入本次创作。');}catch(e){if(started===epoch.current)notify(e.message,'error');}finally{if(started===epoch.current)setBusy(false);}}
 async function generate(){
  if(busy||!requireUser())return;
  const request=prompt.trim()||article?.prompt;if(!request){notify('先写下你想创作的内容。','error');document.querySelector('textarea[aria-label="创作需求"]')?.focus();return;}
  const started=epoch.current;setBusy(true);try{
   const demo=!boot.services.ai;
   if(demo&&boot.services.mode!=='demo')throw new Error('请先在设置中连接文章生成模型。');
   let ids=demo?selected:selected.filter(id=>!id.startsWith('sample-'));
   let matchedTopicPath=null,automaticImageIds=[];
   if(!demo){
    const available=await api('/materials');if(started!==epoch.current)return;
    setMaterials(available);
    if(!available.some(a=>ids.includes(a.id)&&a.kind==='image')){
     const match=await api('/materials/recommend',{method:'POST',body:{prompt:request}});if(started!==epoch.current)return;
     if(match.assets.length&&ids.length<20){
      matchedTopicPath=match.topicPath;
      automaticImageIds=match.assets.map(a=>a.id);
      const documents=available.filter(a=>a.kind==='document'&&a.status==='ready'&&match.topicPath.every((part,index)=>a.classification?.topicPath?.[index]===part)).slice(0,4);
      ids=[...new Set([...ids,...match.assets.map(a=>a.id),...documents.map(a=>a.id)])].slice(0,20);
      setSelected(ids);setAutoSync(false);setRecommendations(match.assets);setRecommendationPrompt(request);setRecommendationTopicPath(match.topicPath);setRecommendationScope(match.scope);setAutomaticRecommendationIds(match.assets.map(a=>a.id));
     }
    }
   }
   const draft=await api('/generate',{method:'POST',body:{prompt:request,assetIds:ids,automaticImageIds,previousId:article?.id||null,autoSync:matchedTopicPath||useOnlineImages?false:autoSync,autoSelectImages:Boolean(matchedTopicPath),useTrends,useOnlineImages,demo}});
   if(matchedTopicPath)draft.matchedTopicPath=matchedTopicPath;
   if(started!==epoch.current)return;setArticle(draft);setSelected([...new Set([...ids,...(draft.sources||[]),draft.coverAssetId,...draft.sections.map(s=>s.imageId)].filter(Boolean))]);if(draft.matchedTopicPath&&draft.coverAssetId||useOnlineImages)setAutoSync(false);setPrompt('');clearRecommendations(false);await refreshData();if(started!==epoch.current)return;setMobileTab('preview');
   const hasImages=draft.coverAssetId||draft.sections.some(s=>s.imageId);
   notify(draft.syncError?`文章已保存在本地。${draft.syncError}`:draft.matchedTopicPath&&hasImages?`已从「${draft.matchedTopicPath.join(' / ')}」专题自动配图并生成草稿，请检查图片与事实后再存入公众号。`:matchedTopicPath?'已找到专题图片，但本次模型没有把图片排入文章；素材选择已保留，请重新生成。':draft.status==='synced'?'文章已成功存入公众号草稿箱。':draft.demo?'演示文章已保存本地，尚未同步微信。':'文章已保存本地草稿；如有专题图片未匹配，请到素材库核对分类。',draft.syncError||matchedTopicPath&&!hasImages?'error':'success');
  }catch(e){if(started===epoch.current)notify(e.message,'error');}finally{if(started===epoch.current)setBusy(false);}
 }
 async function save(){if(!article||!requireUser())return null;if(article.id){notify('文章已保存在本地草稿记录中。');return article;}const started=epoch.current;setBusy(true);try{const d=await api('/drafts/sample',{method:'POST'});if(started!==epoch.current)return null;setArticle(d);await refreshData();if(started!==epoch.current)return null;notify('示例文章已保存本地。');return d;}catch(e){if(started===epoch.current)notify(e.message,'error');return null;}finally{if(started===epoch.current)setBusy(false);}}
 async function editArticle(){if(busy||!requireUser())return;const d=article?.id?article:await save();if(d)setEditing(d);}
 async function replaceImage(slot){
  if(busy||!requireUser())return;
  const started=epoch.current,d=article?.id?article:await save();
  if(d&&started===epoch.current)setReplacingImage({article:d,slot});
 }
 async function saveReplacement(selection){
  const started=epoch.current,target=replacingImage;
  const online=typeof selection==='object';
  const d=await api(`/drafts/${target.article.id}/${online?'online-images/apply':'image'}`,{method:online?'POST':'PATCH',body:{...target.slot,...(online?selection:{assetId:selection}),revision:target.article.updatedAt||target.article.createdAt}});
  if(started!==epoch.current)return;
  if(d.id!==target.article.id&&window.location.pathname===`/drafts/${target.article.id}`)window.history.replaceState(null,'',`/drafts/${d.id}`);
  const assetId=target.slot.slot==='cover'?d.coverAssetId:d.sections[target.slot.sectionIndex].imageId;
  setArticle(d);setSelected(ids=>[...new Set([...ids,assetId])]);
  await refreshData().catch(e=>{if(started===epoch.current)notify(`换图已保存，列表刷新失败：${e.message}`,'error');});
  if(started===epoch.current)notify(d.id!==target.article.id?'换图已另存本地草稿，微信原草稿保留。':'图片已更换并保存，正文保持原样。');
 }
 async function saveEdits(content){
  const started=epoch.current,d=await api('/drafts/'+editing.id,{method:'PATCH',body:content});
  if(started!==epoch.current)return;
  setArticle(d);await refreshData().catch(e=>{if(started===epoch.current)notify(`文章修改已保存，但草稿列表刷新失败：${e.message}`,'error');});if(started!==epoch.current)return;
  notify(d.id!==editing.id?'修改已另存本地草稿，微信原草稿保留。':'修改已保存，内容风险已重新检查。');
 }
 async function exportArticle(){const started=epoch.current;try{const d=article?.id?article:await save();if(!d||started!==epoch.current)return;const response=await fetch(`/api/drafts/${d.id}/export`);if(!response.ok){const err=await response.json();throw new Error(err.error);}const blob=await response.blob();if(started!==epoch.current)return;const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=d.title+'.html';a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);notify('HTML 文件已导出。');}catch(e){if(started===epoch.current)notify(e.message,'error');}}
 async function sync(){if(busy||!article?.id)return;const started=epoch.current;setBusy(true);try{const d=await api(`/drafts/${article.id}/sync`,{method:'POST'});if(started!==epoch.current)return;setArticle(d);await refreshData();if(started===epoch.current)notify('文章已成功存入公众号草稿箱。');}catch(e){if(started!==epoch.current)return;notify(e.message,'error');const list=await api('/drafts').catch(()=>[]);if(started!==epoch.current)return;setDrafts(list);const d=list.find(x=>x.id===article.id);if(d)setArticle(d);}finally{if(started===epoch.current)setBusy(false);}}
 async function deleteDraft(d){if(!window.confirm(`删除本地草稿「${d.title}」？微信中的草稿不会被删除。`))return;const started=epoch.current;try{await api(`/drafts/${d.id}`,{method:'DELETE'});if(started!==epoch.current)return;await refreshData();if(started!==epoch.current)return;if(article?.id===d.id)setArticle(null);notify('本地草稿记录已删除。');}catch(e){if(started===epoch.current)notify(e.message,'error');}}
 async function openDraft(d){
  setReplacingImage(null);
  if(d.materialWorkspace&&d.materialWorkspace!==boot?.user?.materialWorkspace){
   try{await api(`/material-libraries/${d.materialWorkspace}/activate`,{method:'POST'});await refreshAccount();}
   catch(error){notify(`无法打开草稿使用的素材库：${error.message}`,'error');return;}
  }
  setArticle(d);clearRecommendations();setSelected([...new Set([...(d.sources||[]),d.coverAssetId,...d.sections.map(s=>s.imageId)].filter(Boolean))]);setPrompt('');setMobileTab('preview');changeView('create');
 }
 async function logout(){clearAccount();await api('/auth/logout',{method:'POST'});await refreshAccount();setWorkspaceMenu(false);notify('已退出登录。');}
 if(!boot)return <div className="app-loading"><Leaf size={36} weight="duotone"/><h1>内容工作台</h1>{cloudLogin?<form className="cloud-site-login" onSubmit={connectCloudSite}><p>连接团队的云端素材库。这里填写的是共享网站的访问密码，不是模型 API Key。</p><label>网站账号<input value={siteUser} onChange={event=>setSiteUser(event.target.value)} autoComplete="username" required/></label><label>网站密码<input type="password" value={sitePassword} onChange={event=>setSitePassword(event.target.value)} autoComplete="current-password" required/></label>{startError&&<p role="alert">{startError}</p>}<button className="primary" disabled={siteConnecting}>{siteConnecting?'正在连接…':'连接共享素材库'}</button></form>:startError?<><p>{startError}</p><button className="primary" onClick={()=>location.reload()}>重新连接</button></>:<Busy text="正在打开你的创作空间…"/>}</div>;
 const nav=[['create',FileText,'新建文章'],['materials',Folder,'素材库'],['drafts',Files,'草稿记录'],['inspiration',CalendarBlank,'灵感日历']];
 return <div className={`app-shell ${menu?'nav-open':''} ${reader?'reading':''}`}>
  <aside className="sidebar"><button className="brand" onClick={()=>changeView('create')}><Leaf size={34} weight="duotone"/><strong>内容工作台</strong></button><nav aria-label="主导航">{nav.map(([key,Icon,label])=><button className={view===key?'active':''} aria-current={view===key?'page':undefined} onClick={()=>{if(key==='create')newArticle();else if(requireUser())changeView(key);}} key={key}><Icon size={23}/><span>{label}</span>{key==='drafts'&&drafts.length>0&&<small>{drafts.length}</small>}</button>)}</nav><div className="sidebar-bottom"><span className="workspace-status"><i/>{isLocalPreview()&&['localhost','127.0.0.1'].includes(new URL(__MATERIAL_API_TARGET__).hostname)?'本机素材空间':boot.services.mode==='demo'?'共享演示空间':'创作工作空间'}</span><button className={view==='settings'?'active':''} onClick={()=>changeView('settings')}><GearSix size={24}/><span>设置</span></button></div></aside>
  <div className="main-shell"><header className="topbar"><div className="topbar-left"><IconButton label="切换导航" onClick={()=>setMenu(!menu)}><List size={24}/></IconButton><span>{view==='create'?'创作工作台':nav.find(x=>x[0]===view)?.[2]||'工作空间设置'}</span></div><div className="topbar-right"><div className="workspace-picker"><button className="workspace-button" onClick={()=>setWorkspaceMenu(!workspaceMenu)} aria-expanded={workspaceMenu}>{boot.libraries?.libraries.find(item=>item.id===boot.libraries.activeId)?.name||'创作工作空间'}<CaretDown size={14}/></button>{workspaceMenu&&<div className="dropdown"><strong>{boot.user?.email==='demo@local.invalid'?'本地体验':boot.user?.email||'尚未登录'}</strong><p>图片与文档可通过邀请码共享；草稿和提醒归各自邮箱。</p>{boot.user?.email!=='demo@local.invalid'&&<button onClick={()=>{setLibraryDialog(true);setWorkspaceMenu(false);}}>管理素材库 / 邀请成员</button>}<button onClick={()=>{setLogin(true);setWorkspaceMenu(false);}}>登录 / 切换账号</button><button onClick={()=>changeView('settings')}>工作空间设置</button></div>}</div><span className="topbar-divider"/><button className="account-button" aria-label="公众号连接设置" onClick={()=>changeView('settings')}><WechatLogo size={23} weight="duotone"/><span>{boot.services.wechat?boot.services.accountName:'品牌公众号'}</span><CaretDown size={14}/></button></div></header>
  {view==='create'&&<CreationAccess user={boot.user} onLogin={()=>{inviteAfterLogin.current=false;setLogin(true);}} onInvite={openInvites}/>}
  {view==='create'&&<><div className="mobile-tabs"><button className={mobileTab==='create'?'active':''} onClick={()=>setMobileTab('create')}>对话创作</button><button className={mobileTab==='preview'?'active':''} onClick={()=>setMobileTab('preview')}>成品预览</button></div><main className={`creation-grid mobile-${mobileTab}`}><Composer article={article} materials={allMaterials} selected={selected} prompt={prompt} setPrompt={updatePrompt} onSend={generate} onUpload={upload} onPick={()=>{if(requireUser())setPicker(true);}} onRemove={select} busy={busy} services={boot.services} useTrends={useTrends} setUseTrends={setUseTrends} useOnlineImages={useOnlineImages} setUseOnlineImages={setUseOnlineImages} onRisks={()=>setRisks(true)} recommendations={recommendations} recommendationPrompt={recommendationPrompt} recommendationScope={recommendationScope} recommendationTopicPath={recommendationTopicPath}/><ArticlePreview article={article} materials={allMaterials} autoSync={autoSync&&!useOnlineImages} setAutoSync={value=>{if(value&&useOnlineImages){notify('联网配图需要先检查，请确认后手动存入公众号草稿箱。','error');return;}setAutoSync(value);}} services={boot.services} onGenerate={generate} onSave={save} onExport={exportArticle} onSettings={()=>changeView('settings')} onSync={sync} onEdit={editArticle} onReplaceImage={replaceImage} busy={busy} reader={reader} onReader={()=>setReader(!reader)}/></main></>}
  {view==='materials'&&<MaterialLibrary key={epoch.current} materials={allMaterials} selected={selected} onSelect={select} onRefresh={refreshData} notify={notify} services={boot.services} onSettings={()=>changeView('settings')} localLibrary={localLibrary} onRegisterLocalDirectory={registerLocalLibrary} onReauthorizeLocalDirectory={reauthorizeLocalLibrary} onSyncLocalMaterials={syncLocalLibraryNow}/>}
  {view==='drafts'&&<DraftHistory drafts={drafts} onOpen={openDraft} onDelete={deleteDraft} onNew={newArticle}/>}
  {view==='inspiration'&&<Inspiration notify={notify} onUse={text=>{setPrompt(text);changeView('create');setMobileTab('create');}}/>}
  {view==='settings'&&<Settings key={epoch.current} services={boot.services} user={boot.user} onRefresh={refreshServices} onLogin={()=>setLogin(true)} onLogout={()=>logout().catch(e=>notify(e.message,'error'))}/>}
  </div>
   {editing&&<ArticleEditor key={editing.id} article={editing} onClose={()=>setEditing(null)} onSave={saveEdits}/>}
   {replacingImage&&<ArticleImagePicker key={`${replacingImage.article.id}:${replacingImage.slot.slot}:${replacingImage.slot.sectionIndex??''}`} article={replacingImage.article} slot={replacingImage.slot} onClose={()=>setReplacingImage(null)} onSave={saveReplacement}/>}
   {picker&&<Modal title="为这篇文章选择素材" onClose={()=>setPicker(false)} wide><MaterialLibrary picker materials={allMaterials} selected={selected} onSelect={select} onRefresh={refreshData} notify={notify} services={boot.services} onDone={()=>setPicker(false)}/></Modal>}
  {risks&&<Modal title="内容与宣传风险检查" onClose={()=>setRisks(false)}><p className="helper">检查是辅助工具。请结合行业要求与真实资料，核实最终内容。</p><div className="risk-list">{article?.risks?.length?article.risks.map((r,i)=><div className="risk-item" key={i}><span className={`badge ${r.level==='high'?'amber':''}`}>{r.level==='high'?'优先处理':'需要核实'} · {r.location}</span><h3>{r.text}</h3><p>{r.message}</p>{r.suggestion&&<p className="suggestion">建议：{r.suggestion}</p>}</div>):<div className="empty-state compact"><CheckCircle size={38}/><h3>未发现规则命中的明显风险</h3><p>这不代表内容已获法律审核，仍需核对产品描述与数据依据。</p></div>}</div><button className="primary full-width" onClick={()=>{setRisks(false);setMobileTab('create');document.querySelector('textarea[aria-label="创作需求"]')?.focus();}}>返回调整文章</button></Modal>}
  {libraryDialog&&<MaterialLibraries focusInvite={libraryDialog==='invite'} onClose={()=>setLibraryDialog(false)} onChanged={refreshAccount} notify={notify}/>}
  {login&&<LoginModal services={boot.services} onClose={()=>{inviteAfterLogin.current=false;setLogin(false);}} onLoggedIn={finishLogin} notify={notify}/>}
  {toast&&<div className={`toast ${toast.type}`} role={toast.type==='error'?'alert':'status'}>{toast.type==='error'?<WarningCircle size={23}/>:<CheckCircle size={23}/>}<span>{toast.message}</span><IconButton label="关闭提示" onClick={()=>setToast(null)}><X size={17}/></IconButton></div>}
 </div>;
}
