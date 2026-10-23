import { createPortal } from 'react-dom';
import { useState,useRef,useEffect,useLayoutEffect,useMemo } from 'react';
import { useWechatConnection } from '../useWechatConnection.js';
import { wechatContextQuery,matchesWechatContext } from '../wechatConnectionState.js';
import { api } from '../api.js';
import { Modal } from './Shared.jsx';
import { renderLayoutBody } from '../../shared/article-layout.mjs';
import { DownloadSimple,FloppyDisk,ArrowsOutSimple,ArrowSquareOut,PencilSimple,ArrowsClockwise } from '@phosphor-icons/react';
import { IconButton,Toggle,Busy } from './Shared.jsx';
import { articleImagePlacements } from '../imageSelection.js';
import { safeImageSource } from './OnlineArticleImages.jsx';
import './article-brand-logo.css';
function InlineText({value,onChange,label,maxLength,disabled,placeholder}){
 const field=useRef(null);
 useLayoutEffect(()=>{const node=field.current;const resize=()=>{node.style.height='0px';node.style.height=node.scrollHeight+'px';};resize();const observer=new ResizeObserver(resize);observer.observe(node);return()=>observer.disconnect();},[value]);
 return <textarea ref={field} className="article-inline-text" aria-label={label} value={value} onChange={e=>onChange(e.target.value)} maxLength={maxLength} readOnly={disabled} placeholder={placeholder} rows={1}/>;
}
function TemplateBody({article,layoutArticle,urls,disabled,onChange}){
 const host=useRef(null),[slots,setSlots]=useState([]);
 const signature=JSON.stringify([layoutArticle.templateSnapshot,layoutArticle.coverAssetId,layoutArticle.sections.map(s=>s.imageId),layoutArticle.brandLogo,urls]);
 const html=useMemo(()=>{
  const marked={...layoutArticle,digest:'GZHINLINEEDITDIGEST',sections:layoutArticle.sections.map((s,i)=>({...s,heading:`GZHINLINEEDITHEADING${i}END`,text:`GZHINLINEEDITBODY${i}END`}))};
  return renderLayoutBody(marked,urls).replace(/GZHINLINEEDIT(DIGEST|HEADING(\d+)END|BODY(\d+)END)/g,(_,key,h,b)=>`<span data-inline-slot="${key==='DIGEST'?'digest':h!==undefined?'heading:'+h:'text:'+b}"></span>`);
 },[signature]);
 useLayoutEffect(()=>{setSlots(Array.from(host.current.querySelectorAll('[data-inline-slot]')));},[html]);
 const markup=useMemo(()=><div ref={host} className="learned-article-body" dangerouslySetInnerHTML={{__html:html}}/>,[html]);
 return <>{markup}{slots.map(node=>{
  const [key,index]=node.dataset.inlineSlot.split(':'),i=Number(index),section=index!==undefined;
  return createPortal(<InlineText value={section?article.sections[i][key]:article.digest} label={section?`第 ${i+1} 节${key==='heading'?'标题':'正文'}`:'文章摘要'} maxLength={key==='digest'?120:key==='heading'?80:6000} disabled={disabled} onChange={value=>onChange(section?{...article,sections:article.sections.map((s,n)=>n===i?{...s,[key]:value}:s)}:{...article,digest:value})}/>,node,node.dataset.inlineSlot);
 })}</>;
}
export function ArticlePreview({user,onBound,article,hasEdits=false,canEdit=false,onChange,materials,autoSync,setAutoSync,services,onGenerate,onSave,onExport,onSettings,onSync,onEdit,onReplaceImage,busy,reader=false,onReader}){
 const {data:targetInfo,error:targetError}=useWechatConnection(user,article?.id,article?.updatedAt||'');
 const [binding,setBinding]=useState(null),[targetBusy,setTargetBusy]=useState(false),[bindError,setBindError]=useState('');
 const targetContext=useRef('');targetContext.current=`${user?.workspace}:${article?.id}:${article?.updatedAt||article?.createdAt}`;
 useEffect(()=>{setBinding(null);setBindError('');setTargetBusy(false);},[user?.workspace,article?.id,article?.updatedAt]);
 async function prepareTarget(){const started=targetContext.current;setTargetBusy(true);setBindError('');try{const current=await api('/wechat-connection'+wechatContextQuery(user));if(targetContext.current===started&&matchesWechatContext(current,user))setBinding(current);}catch(e){if(targetContext.current===started)setBindError(e.message);}finally{if(targetContext.current===started)setTargetBusy(false);}}
 async function bindTarget(){const started=targetContext.current;setTargetBusy(true);setBindError('');try{const saved=await api(`/drafts/${article.id}/wechat-target${wechatContextQuery(user)}`,{method:'PUT',body:{revision:article.updatedAt||article.createdAt,connectionId:binding.connectionId}});if(targetContext.current===started){setBinding(null);setTargetBusy(false);onBound?.(saved);}}catch(e){if(targetContext.current===started)setBindError(e.message);}finally{if(targetContext.current===started)setTargetBusy(false);}}
 const destination=article?.id?(targetInfo?.configured?targetInfo.name:targetInfo?.error||targetError||(!targetInfo?'正在读取稿件目标':'此稿尚未连接公众号')):(services.wechat?services.accountName:'公众号尚未连接');
 const canPersist=Boolean(article&&(article.id||services.mode==='demo'));
 const disabled=busy||targetBusy||!canEdit||!canPersist||!onChange||['syncing','uncertain'].includes(article?.status);
 const field=(key,label,maxLength)=><InlineText value={article[key]} label={label} maxLength={maxLength} disabled={disabled} onChange={value=>onChange({...article,[key]:value})}/>;
 const sectionField=(section,index,key,label,maxLength,placeholder)=><InlineText value={section[key]} label={label} maxLength={maxLength} disabled={disabled} placeholder={placeholder} onChange={value=>onChange({...article,sections:article.sections.map((s,i)=>i===index?{...s,[key]:value}:s)})}/>;
 const image=id=>materials.find(a=>a.id===id)?.url;
 const source=id=>{const p=materials.find(a=>a.id===id)?.provenance;return p?.usageRole==='illustration'?<p className="article-image-credit">示意配图 · {p.licenseId}{safeImageSource(p.sourcePageUrl)&&<> · <a href={safeImageSource(p.sourcePageUrl)} target="_blank" rel="noopener noreferrer">查看来源</a></>}</p>:null;};
 const placements=articleImagePlacements(article,materials);
 const replaceButton=slot=>!reader&&onReplaceImage&&<button className="article-replace-image" aria-label={slot.slot==='cover'?'更换封面图片':`更换第 ${slot.sectionIndex+1} 节配图`} onClick={()=>onReplaceImage(slot)} disabled={busy||['syncing','uncertain'].includes(article.status)}><ArrowsClockwise size={16}/>更换图片</button>;
 return <section className={`preview-pane ${reader?'reader-mode':''}`} aria-label="图文预览"><header className="preview-header"><h2>图文预览</h2><div className="preview-tools"><span className={`badge ${hasEdits?'amber':article?.status==='synced'?'green':''}`}>{hasEdits?'修改未保存':article?.status==='synced'?'已同步微信':article?.demo?'示例预览':article?'本地草稿':'等待创作'}</span><IconButton label="编辑文章" onClick={onEdit} disabled={!article||disabled}><PencilSimple size={18}/></IconButton><IconButton label="保存本地草稿" onClick={onSave} disabled={!canPersist||busy||targetBusy}><FloppyDisk size={18}/></IconButton><IconButton label="导出 HTML" onClick={onExport} disabled={!canPersist||busy||targetBusy}><DownloadSimple size={18}/></IconButton><IconButton label={reader?'退出阅读模式':'阅读模式'} onClick={onReader}><ArrowsOutSimple size={18}/></IconButton></div></header>
 {article&&<div className="preview-edit-hint" role="status">{!canPersist?'示例文章仅供预览，生成文章后可直接修改。':disabled?'当前文章暂不可编辑。':hasEdits?(article.status==='synced'?'修改后将另存本地草稿，微信原草稿保留。':'修改未保存；存入公众号时会先保存修改。'):'点击标题、摘要或正文即可直接修改。'}{hasEdits&&<button className="text-button" onClick={onSave} disabled={busy}>保存修改</button>}</div>}
 {article?.imageSelection&&<p className="preview-image-plan">自动配图 · {article.imageSelection.placedCount?`已排入 ${article.imageSelection.placedCount} 张，请核对图片与正文`:'暂无适合正文的配图，可补充素材后重新生成'} · 按内容选图，不凑张数{['unavailable','partial'].includes(article.imageReview?.status)?'；部分图片未完成视觉核对，请重点检查':''}。</p>}
 {article?.onlineImageReview&&<p className="preview-image-plan" role="status">联网配图 · {article.onlineImageReview.message}</p>}
 {article?.reminderTest&&<p className="preview-image-plan" role="status">测试草稿 · 模拟时间 {article.reminderTest.simulatedAt?.replace('T',' ').replace('+08:00','')}（北京时间），请核对资料后再决定是否使用。</p>}
 {article?.brandLogoReview&&<p className="preview-image-plan" role="status">品牌标识 · {article.brandLogoReview.message}</p>}
 <div className="preview-scroll">{article?.templateSnapshot?<article className="article-paper"><h1 className="learned-article-title">{field('title','文章标题',64)}</h1><TemplateBody article={article} layoutArticle={{...article,coverAssetId:placements.coverAssetId,sections:article.sections.map((s,i)=>({...s,imageId:placements.sectionImageIds[i]}))}} urls={Object.fromEntries([...materials.filter(a=>a.url).map(a=>[a.id,a.url]),...(article.brandLogo?.assetId?[[article.brandLogo.assetId,article.id?`/api/drafts/${encodeURIComponent(article.id)}/brand-logo`:`/api/materials/${encodeURIComponent(article.brandLogo.assetId)}/file`]]:[])])} disabled={disabled} onChange={onChange}/>{!reader&&<div className="template-image-actions">{replaceButton({slot:'cover'})}{article.sections.map((s,i)=><span key={i}>{replaceButton({slot:'section',sectionIndex:i})}{source(placements.sectionImageIds[i])}</span>)}</div>}</article>:article?<article className="article-paper">
  {placements.coverAssetId?<div className="article-image-slot article-cover-slot">{image(placements.coverAssetId)?<img className="article-cover" src={image(placements.coverAssetId)} alt="文章封面配图"/>:<p className="article-image-missing">原封面图片已不可用，请更换图片。</p>}{source(placements.coverAssetId)}{replaceButton({slot:'cover'})}</div>:!reader&&onReplaceImage&&<div className="article-empty-image-slot">{replaceButton({slot:'cover'})}<span>可从素材库或联网配图中选择封面</span></div>}
  <div className="article-content"><h1>{field('title','文章标题',64)}</h1><div className="article-digest">{field('digest','文章摘要',120)}</div>
  {article.sections.map((s,i)=><section className="article-section" key={i}><h2 className={!s.heading?'empty-heading':''}>{sectionField(s,i,'heading',`第 ${i+1} 节标题`,80,'添加章节标题（可选）')}</h2><div className="article-body-text">{sectionField(s,i,'text',`第 ${i+1} 节正文`,6000)}</div>{placements.sectionImageIds[i]?<div className="article-image-slot">{image(placements.sectionImageIds[i])?<img src={image(placements.sectionImageIds[i])} alt={materials.find(a=>a.id===placements.sectionImageIds[i])?.name||'正文配图'}/>:<p className="article-image-missing">原正文图片已不可用，请更换图片。</p>}{source(placements.sectionImageIds[i])}{replaceButton({slot:'section',sectionIndex:i})}</div>:!reader&&onReplaceImage&&<div className="article-empty-image-slot">{replaceButton({slot:'section',sectionIndex:i})}<span>按需补充本段配图</span></div>}</section>)}
  {article.status==='sample'&&<blockquote>好喝的东西，总能让平凡的日子变得值得期待。<br/>把秋天，装进这一杯温暖里。</blockquote>}
  {article.brandLogo?.assetId&&<section className="article-brand-logo" aria-label="产品品牌"><p>产品品牌 · {article.brandLogo.brandName}</p><img src={article.id?`/api/drafts/${encodeURIComponent(article.id)}/brand-logo`:`/api/materials/${encodeURIComponent(article.brandLogo.assetId)}/file`} alt={`${article.brandLogo.brandName} Logo`}/></section>}
  </div></article>:<div className="preview-empty"><span className="eyebrow">YOUR NEXT STORY</span><h2>你的下一篇好文章，<br/>会在这里呈现。</h2><p>从左侧开始创作，实时查看成品图文。</p></div>}</div>
 <footer className="preview-footer"><div className="destination"><strong>保存至：{destination}</strong><button className="text-button muted" onClick={onSettings}>{services.wechat?'可直接存入微信草稿箱，风险检查仅作提醒':'配置公众号后，可将成品存入草稿箱'} <ArrowSquareOut size={13}/></button>{article?.id&&!['synced','syncing','uncertain'].includes(article.status)&&services.wechat&&targetInfo?.connectionId!==services.wechatConnectionId&&<button className="text-button" disabled={busy||targetBusy||hasEdits} onClick={prepareTarget}>改用当前公众号</button>}{bindError&&<span className="inline-error">{bindError}</span>}{article?.syncError&&<span className="inline-error">{article.syncError}</span>}</div><div className="publish-actions"><Toggle label="自动存草稿" checked={autoSync} onChange={setAutoSync}/>{article?.id&&!article.demo?<button className="primary" onClick={onSync} disabled={busy||targetBusy||Boolean(user&&!targetInfo?.configured)||['uncertain','syncing'].includes(article.status)||(article.status==='synced'&&!hasEdits)}>{busy?<Busy/>:article.status==='synced'&&!hasEdits?'已存入草稿箱':article.status==='uncertain'?'同步结果待核实':'存入公众号草稿箱'}</button>:<button className="primary" onClick={onGenerate} disabled={busy}>{busy?<Busy/>:services.ai?(autoSync?'生成并存入草稿箱':'生成文章'):'体验生成文章'}</button>}</div></footer>
 {binding&&<Modal title="确认文章公众号目标" onClose={()=>{if(!targetBusy)setBinding(null);}}><p>将这篇本地文章改为保存至「{binding.name||'未连接'}」？此操作只设置目标，不会立即写入微信。</p><div className="model-buttons"><button className="secondary" disabled={targetBusy} onClick={()=>setBinding(null)}>取消</button><button className="primary" disabled={targetBusy||!binding.configured} onClick={bindTarget}>{targetBusy?'处理中…':'确认修改目标'}</button></div></Modal>}
 </section>;
}
