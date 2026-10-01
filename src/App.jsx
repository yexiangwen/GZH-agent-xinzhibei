import { useState,useEffect,useCallback,useRef } from 'react';
import { Leaf,FileText,Folder,Files,CalendarBlank,GearSix,CaretDown,WechatLogo,X,CheckCircle,WarningCircle,List } from '@phosphor-icons/react';
import { api } from './api.js';
import { Composer } from './components/Composer.jsx';
import { ArticleEditor } from './components/ArticleEditor.jsx';
import { ArticlePreview } from './components/ArticlePreview.jsx';
import { MaterialLibrary } from './components/MaterialLibrary.jsx';
import { DraftHistory } from './components/DraftHistory.jsx';
import { Inspiration } from './components/Inspiration.jsx';
import { Settings,LoginModal } from './components/Settings.jsx';
import { Modal,IconButton,Busy } from './components/Shared.jsx';

let startup;
async function bootstrap(autoDemo=false){let data=await api('/bootstrap');if(autoDemo&&!data.user&&data.services.mode==='demo'){await api('/auth/demo',{method:'POST'});data=await api('/bootstrap');}return data;}
export function App(){
 const [boot,setBoot]=useState(null),[view,setView]=useState('create'),[article,setArticle]=useState(null),[materials,setMaterials]=useState([]),[drafts,setDrafts]=useState([]),[selected,setSelected]=useState([]),[prompt,setPrompt]=useState(''),[autoSync,setAutoSync]=useState(true),[useTrends,setUseTrends]=useState(false),[busy,setBusy]=useState(false),[picker,setPicker]=useState(false),[risks,setRisks]=useState(false),[login,setLogin]=useState(false),[toast,setToast]=useState(null),[reader,setReader]=useState(false),[mobileTab,setMobileTab]=useState('create'),[menu,setMenu]=useState(false),[workspaceMenu,setWorkspaceMenu]=useState(false),[startError,setStartError]=useState('');
 const notify=useCallback((message,type='success')=>setToast({message,type,id:Date.now()}),[]);
 const [editing,setEditing]=useState(null);
 const epoch=useRef(0);
 const refreshData=useCallback(async()=>{const started=epoch.current;const [m,d]=await Promise.all([api('/materials'),api('/drafts')]);if(started!==epoch.current)return;setMaterials(m);setDrafts(d);setSelected(ids=>ids.filter(id=>id.startsWith('sample-')||m.some(a=>a.id===id)));},[]);
 useEffect(()=>{startup??=bootstrap(true);startup.then(data=>{setBoot(data);setArticle(data.sampleArticle);setSelected(data.sampleMaterials.map(x=>x.id));if(data.user)refreshData().catch(e=>notify(e.message,'error'));}).catch(e=>setStartError(e.message));},[]);
 useEffect(()=>{if(!toast)return;const id=setTimeout(()=>setToast(null),7000);return()=>clearTimeout(id);},[toast]);
 function clearAccount(){epoch.current++;setEditing(null);setArticle(null);setMaterials([]);setDrafts([]);setSelected([]);setPrompt('');setBusy(false);setPicker(false);setRisks(false);setBoot(previous=>previous?{...previous,user:null}:previous);}
 async function refreshAccount(){clearAccount();const started=epoch.current,data=await bootstrap();if(started!==epoch.current)return;setBoot(data);setArticle(data.sampleArticle);setSelected(data.services.mode==='demo'?data.sampleMaterials.map(x=>x.id):[]);if(data.user)await refreshData();}
 async function refreshServices(){const started=epoch.current;try{const data=await bootstrap();if(started!==epoch.current)return;setBoot(data);notify('服务配置状态已刷新。');}catch(e){if(started===epoch.current)notify(e.message,'error');}}
 const allMaterials=[...materials,...(boot?.services.mode==='demo'?boot.sampleMaterials:[])];
 function select(id){setSelected(ids=>ids.includes(id)?ids.filter(x=>x!==id):[...ids,id]);}
 function changeView(next){setView(next);setMenu(false);setReader(false);setWorkspaceMenu(false);}
 function newArticle(){setArticle(null);setPrompt('');setSelected([]);setMobileTab('create');changeView('create');}
 function requireUser(){if(boot?.user)return true;setLogin(true);return false;}
 async function upload(file){if(!requireUser())return;const started=epoch.current;setBusy(true);try{const form=new FormData();form.append('file',file);const asset=await api('/materials',{method:'POST',body:form});if(started!==epoch.current)return;await refreshData();if(started!==epoch.current)return;setSelected(ids=>[...ids.filter(x=>!x.startsWith('sample-')),asset.id]);notify(asset.status==='needs-description'?'上传成功，请在素材库补充图片或文档说明。':'上传成功，素材已加入本次创作。');}catch(e){if(started===epoch.current)notify(e.message,'error');}finally{if(started===epoch.current)setBusy(false);}}
 async function generate(){
  if(busy||!requireUser())return;
  const request=prompt.trim()||article?.prompt;if(!request){notify('先写下你想创作的内容。','error');document.querySelector('textarea[aria-label="创作需求"]')?.focus();return;}
  const started=epoch.current;setBusy(true);try{
   const demo=!boot.services.ai;
   if(demo&&boot.services.mode!=='demo')throw new Error('请先在设置中连接文章生成模型。');
   const ids=demo?selected:selected.filter(id=>!id.startsWith('sample-'));
   const draft=await api('/generate',{method:'POST',body:{prompt:request,assetIds:ids,previousId:article?.id||null,autoSync,useTrends,demo}});
   if(started!==epoch.current)return;setArticle(draft);setPrompt('');await refreshData();if(started!==epoch.current)return;setMobileTab('preview');
   notify(draft.syncError?`文章已保存在本地。${draft.syncError}`:draft.status==='synced'?'文章已成功存入公众号草稿箱。':draft.demo?'演示文章已保存本地，尚未同步微信。':'文章已保存本地草稿。',draft.syncError?'error':'success');
  }catch(e){if(started===epoch.current)notify(e.message,'error');}finally{if(started===epoch.current)setBusy(false);}
 }
 async function save(){if(!article||!requireUser())return null;if(article.id){notify('文章已保存在本地草稿记录中。');return article;}const started=epoch.current;setBusy(true);try{const d=await api('/drafts/sample',{method:'POST'});if(started!==epoch.current)return null;setArticle(d);await refreshData();if(started!==epoch.current)return null;notify('示例文章已保存本地。');return d;}catch(e){if(started===epoch.current)notify(e.message,'error');return null;}finally{if(started===epoch.current)setBusy(false);}}
 async function editArticle(){if(busy||!requireUser())return;const d=article?.id?article:await save();if(d)setEditing(d);}
 async function saveEdits(content){
  const started=epoch.current,d=await api('/drafts/'+editing.id,{method:'PATCH',body:content});
  if(started!==epoch.current)return;
  setArticle(d);await refreshData().catch(e=>{if(started===epoch.current)notify(`文章修改已保存，但草稿列表刷新失败：${e.message}`,'error');});if(started!==epoch.current)return;
  notify(d.id!==editing.id?'修改已另存本地草稿，微信原草稿保留。':'修改已保存，内容风险已重新检查。');
 }
 async function exportArticle(){const started=epoch.current;try{const d=article?.id?article:await save();if(!d||started!==epoch.current)return;const response=await fetch(`/api/drafts/${d.id}/export`);if(!response.ok){const err=await response.json();throw new Error(err.error);}const blob=await response.blob();if(started!==epoch.current)return;const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=d.title+'.html';a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);notify('HTML 文件已导出。');}catch(e){if(started===epoch.current)notify(e.message,'error');}}
 async function sync(){if(busy||!article?.id)return;const started=epoch.current;setBusy(true);try{const d=await api(`/drafts/${article.id}/sync`,{method:'POST'});if(started!==epoch.current)return;setArticle(d);await refreshData();if(started===epoch.current)notify('文章已成功存入公众号草稿箱。');}catch(e){if(started!==epoch.current)return;notify(e.message,'error');const list=await api('/drafts').catch(()=>[]);if(started!==epoch.current)return;setDrafts(list);const d=list.find(x=>x.id===article.id);if(d)setArticle(d);}finally{if(started===epoch.current)setBusy(false);}}
 async function deleteDraft(d){if(!window.confirm(`删除本地草稿「${d.title}」？微信中的草稿不会被删除。`))return;const started=epoch.current;try{await api(`/drafts/${d.id}`,{method:'DELETE'});if(started!==epoch.current)return;await refreshData();if(started!==epoch.current)return;if(article?.id===d.id)setArticle(null);notify('本地草稿记录已删除。');}catch(e){if(started===epoch.current)notify(e.message,'error');}}
 function openDraft(d){setArticle(d);setSelected([...new Set([...d.sources,d.coverAssetId,...d.sections.map(s=>s.imageId)].filter(Boolean))]);setPrompt('');setMobileTab('preview');changeView('create');}
 async function logout(){clearAccount();await api('/auth/logout',{method:'POST'});await refreshAccount();setWorkspaceMenu(false);notify('已退出登录。');}
 if(!boot)return <div className="app-loading"><Leaf size={36} weight="duotone"/><h1>内容工作台</h1>{startError?<><p>{startError}</p><button className="primary" onClick={()=>location.reload()}>重新连接</button></>:<Busy text="正在打开你的创作空间…"/>}</div>;
 const nav=[['create',FileText,'新建文章'],['materials',Folder,'素材库'],['drafts',Files,'草稿记录'],['inspiration',CalendarBlank,'灵感日历']];
 return <div className={`app-shell ${menu?'nav-open':''} ${reader?'reading':''}`}>
  <aside className="sidebar"><button className="brand" onClick={()=>changeView('create')}><Leaf size={34} weight="duotone"/><strong>内容工作台</strong></button><nav aria-label="主导航">{nav.map(([key,Icon,label])=><button className={view===key?'active':''} aria-current={view===key?'page':undefined} onClick={()=>{if(key==='create')newArticle();else if(requireUser())changeView(key);}} key={key}><Icon size={23}/><span>{label}</span>{key==='drafts'&&drafts.length>0&&<small>{drafts.length}</small>}</button>)}</nav><div className="sidebar-bottom"><span className="workspace-status"><i/>{boot.services.mode==='demo'?'本地体验空间':'创作工作空间'}</span><button className={view==='settings'?'active':''} onClick={()=>changeView('settings')}><GearSix size={24}/><span>设置</span></button></div></aside>
  <div className="main-shell"><header className="topbar"><div className="topbar-left"><IconButton label="切换导航" onClick={()=>setMenu(!menu)}><List size={24}/></IconButton><span>{view==='create'?'创作工作台':nav.find(x=>x[0]===view)?.[2]||'工作空间设置'}</span></div><div className="topbar-right"><div className="workspace-picker"><button className="workspace-button" onClick={()=>setWorkspaceMenu(!workspaceMenu)} aria-expanded={workspaceMenu}>{boot.user?.email==='demo@local.invalid'?'示例工作空间':'创作工作空间'}<CaretDown size={14}/></button>{workspaceMenu&&<div className="dropdown"><strong>{boot.user?.email==='demo@local.invalid'?'本地体验':boot.user?.email||'尚未登录'}</strong><p>每个账号拥有独立的素材与文章。</p><button onClick={()=>{setLogin(true);setWorkspaceMenu(false);}}>邮箱登录 / 切换账号</button><button onClick={()=>changeView('settings')}>工作空间设置</button></div>}</div><span className="topbar-divider"/><button className="account-button" aria-label="公众号连接设置" onClick={()=>changeView('settings')}><WechatLogo size={23} weight="duotone"/><span>{boot.services.wechat?boot.services.accountName:'品牌公众号'}</span><CaretDown size={14}/></button></div></header>
  {view==='create'&&<><div className="mobile-tabs"><button className={mobileTab==='create'?'active':''} onClick={()=>setMobileTab('create')}>对话创作</button><button className={mobileTab==='preview'?'active':''} onClick={()=>setMobileTab('preview')}>成品预览</button></div><main className={`creation-grid mobile-${mobileTab}`}><Composer article={article} materials={allMaterials} selected={selected} prompt={prompt} setPrompt={setPrompt} onSend={generate} onUpload={upload} onPick={()=>{if(requireUser())setPicker(true);}} onRemove={select} busy={busy} services={boot.services} useTrends={useTrends} setUseTrends={setUseTrends} onRisks={()=>setRisks(true)}/><ArticlePreview article={article} materials={allMaterials} autoSync={autoSync} setAutoSync={setAutoSync} services={boot.services} onGenerate={generate} onSave={save} onExport={exportArticle} onSettings={()=>changeView('settings')} onSync={sync} onEdit={editArticle} busy={busy} reader={reader} onReader={()=>setReader(!reader)}/></main></>}
  {view==='materials'&&<MaterialLibrary key={epoch.current} materials={allMaterials} selected={selected} onSelect={select} onUpload={upload} onRefresh={refreshData} notify={notify} services={boot.services}/>}
  {view==='drafts'&&<DraftHistory drafts={drafts} onOpen={openDraft} onDelete={deleteDraft} onNew={newArticle}/>}
  {view==='inspiration'&&<Inspiration notify={notify} onUse={text=>{setPrompt(text);changeView('create');setMobileTab('create');}}/>}
  {view==='settings'&&<Settings key={epoch.current} services={boot.services} user={boot.user} onRefresh={refreshServices} onLogin={()=>setLogin(true)} onLogout={()=>logout().catch(e=>notify(e.message,'error'))}/>}
  </div>
  {editing&&<ArticleEditor key={editing.id} article={editing} onClose={()=>setEditing(null)} onSave={saveEdits}/> }
  {picker&&<Modal title="为这篇文章选择素材" onClose={()=>setPicker(false)} wide><MaterialLibrary picker materials={allMaterials} selected={selected} onSelect={select} onUpload={upload} onRefresh={refreshData} notify={notify} services={boot.services} onDone={()=>setPicker(false)}/></Modal>}
  {risks&&<Modal title="内容与宣传风险检查" onClose={()=>setRisks(false)}><p className="helper">检查是辅助工具。请结合行业要求与真实资料，核实最终内容。</p><div className="risk-list">{article?.risks?.length?article.risks.map((r,i)=><div className="risk-item" key={i}><span className={`badge ${r.level==='high'?'amber':''}`}>{r.level==='high'?'优先处理':'需要核实'} · {r.location}</span><h3>{r.text}</h3><p>{r.message}</p>{r.suggestion&&<p className="suggestion">建议：{r.suggestion}</p>}</div>):<div className="empty-state compact"><CheckCircle size={38}/><h3>未发现规则命中的明显风险</h3><p>这不代表内容已获法律审核，仍需核对产品描述与数据依据。</p></div>}</div><button className="primary full-width" onClick={()=>{setRisks(false);setMobileTab('create');document.querySelector('textarea[aria-label="创作需求"]')?.focus();}}>返回调整文章</button></Modal>}
  {login&&<LoginModal services={boot.services} onClose={()=>setLogin(false)} onLoggedIn={refreshAccount} notify={notify}/>}
  {toast&&<div className={`toast ${toast.type}`} role={toast.type==='error'?'alert':'status'}>{toast.type==='error'?<WarningCircle size={23}/>:<CheckCircle size={23}/>}<span>{toast.message}</span><IconButton label="关闭提示" onClick={()=>setToast(null)}><X size={17}/></IconButton></div>}
 </div>;
}
