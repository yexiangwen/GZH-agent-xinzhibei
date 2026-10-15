import { useRef } from 'react';
import { User,Robot,Paperclip,Image as ImageIcon,ArrowUp,Plus,X,WarningCircle,ArrowRight,Check,CheckCircle,Leaf } from '@phosphor-icons/react';
import { IconButton,AssetIcon,Busy } from './Shared.jsx';
import { fileSize } from '../api.js';

export function Composer({article,materials,selected,prompt,setPrompt,onSend,onUpload,onPick,onRemove,busy,services,useTrends,setUseTrends,useOnlineImages,setUseOnlineImages,onRisks,recommendations=[],recommendationPrompt='',recommendationScope='any',recommendationTopicPath=[]}){
 const input=useRef(null),assets=materials.filter(x=>selected.includes(x.id));
 const isSample=article?.status==='sample';
 const pendingReview=article?.risks?.filter(r=>['missing-fact','review-note'].includes(r.code)).length||0;
 const cited=materials.filter(x=>article?.sources?.includes(x.id));
 return <section className="composer-pane" aria-label="对话创作">
  <div className="conversation-scroll">
   <div className="composer-intro"><h1>把想法，写成一篇好文章</h1><p>告诉我你的产品、活动或想法，结合你的素材，<br className="intro-break"/>将内容整理成完整的公众号图文。</p></div>
   {article&&<>
   <div className="message user-message"><div className="avatar user-avatar"><User size={24} weight="fill"/></div><div className="message-content"><div className="user-bubble">{article.prompt}</div>
   <div className="attachments">{assets.slice(0,3).map(a=><div className="attachment" key={a.id}><AssetIcon asset={a}/><div><strong>{a.name}</strong><span>{fileSize(a.size)}{a.sample?' · 示例':''}</span></div><IconButton label={`移除 ${a.name}`} onClick={()=>onRemove(a.id)}><X size={15}/></IconButton></div>)}{assets.length>3&&<small>另有 {assets.length-3} 份素材</small>}</div></div></div>
   <div className="message assistant-message"><div className="avatar assistant-avatar"><Robot size={25}/></div><div className="message-content"><h3>{isSample?'已整理产品信息与配图，正文已生成。':article.demo?'演示文章已生成，并保存在本地。':'文章已生成，已为你保存本地草稿。'}</h3><p>{isSample?'我会根据你提供的产品资料，结合素材库里的图片，整理标题、摘要、正文和封面，并检查关键事实与宣传表述。当前展示的是示例预览，尚未连接公众号。你可以在右侧预览，也可以继续告诉我需要调整的内容。':article.demo?'本次使用固定模板体验流程。连接生成模型后，将根据你的要求与所选素材撰写文章。':article.matchedTopicPath?.length?`已从「${article.matchedTopicPath.join(' / ')}」专题选用素材。请核对右侧配图与活动事实，再决定是否存入公众号草稿箱。`:'你可以查看右侧预览，检查素材引用与宣传表述，也可以继续对话调整内容。'}</p>
   <div className="source-heading">参考资料 <button className="text-button" onClick={onPick}>选择素材 <Plus size={13}/></button></div>
   <div className="source-grid">{cited.slice(0,2).map(a=><button className="source-item" onClick={onPick} key={a.id}><AssetIcon asset={a}/><span>{a.name}<small>{a.sample?'示例素材':a.kind==='image'?'文章配图':'已引用资料'}</small></span></button>)}</div>
   {cited.length===0&&<button className="add-source" onClick={onPick}><Plus size={17}/>从素材库选择资料</button>}
   </div></div>
   <button className={`risk-summary ${article.risks?.some(r=>r.level==='high')?'high':''}`} onClick={onRisks}><WarningCircle size={24} weight="fill"/><span><strong>{pendingReview?`待审核：${pendingReview} 项信息需核对`:article.risks?.length?`风险检查：${isSample?'宣传依据待核对':`${article.risks.length} 项需要关注`}`:'内容检查：请核实事实与宣传依据'}</strong><small>{pendingReview?'核查事项单独保留，不会写入发布正文。点击查看并结合上传资料核实。':isSample?'实际产品描述需与官方资料逐一核对，确保表述准确。':'检查提供修改参考，最终内容仍需结合实际情况核实。'}</small></span><ArrowRight size={16}/></button>
   </>}
   {!article&&<div className="welcome-start"><Leaf size={36} weight="duotone"/><h2>每一篇好内容，<br/>都从一个想法开始。</h2><p>上传素材，描述你想表达的内容。</p><button className="secondary" onClick={onPick}><Plus size={17}/>选择创作素材</button></div>}
  </div>
  <div className="composer-footer"><form className="composer-input" onSubmit={e=>{e.preventDefault();onSend();}}>
   <label className="online-images-toggle"><input type="checkbox" checked={!!useOnlineImages} onChange={e=>setUseOnlineImages(e.target.checked)} disabled={busy}/><span>联网补图<small>仅补充节日等视觉元素，事实来自你的资料</small></span></label>
   <textarea aria-label="创作需求" value={prompt} onChange={e=>setPrompt(e.target.value)} placeholder={article?'继续描述你想调整的内容…':'例如：根据产品说明，写一篇自然、有温度的新品介绍…'} maxLength={6000} disabled={busy} onKeyDown={e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();onSend();}}}/>
   {recommendationPrompt&&recommendationPrompt===prompt.trim()&&<div className="asset-recommendations"><div className="asset-recommendations-heading"><div><strong><ImageIcon size={17}/>AI 配图建议</strong><span>{recommendationTopicPath.join(' / ')} · {recommendationScope==='history'?'较早时间':recommendationScope==='latest'?'最新时间':'相关素材'}</span></div><button type="button" className="text-button" onClick={onPick}>调整素材 <Plus size={13}/></button></div>{recommendations.length?<div className="asset-recommendation-list">{recommendations.map(asset=><div className={`asset-recommendation ${selected.includes(asset.id)?'selected':''}`} key={asset.id}><img src={asset.url} alt=""/><div><strong>{asset.name}</strong><small>{[asset.classification?.topicPath?.join(' / '),asset.capturedAt&&`图片时间 ${asset.capturedAt}`,asset.classification?.eventDate&&`活动 ${asset.classification.eventDate}`].filter(Boolean).join(' · ')}</small></div><button type="button" aria-label={`${selected.includes(asset.id)?'移除':'添加'}推荐素材 ${asset.name}`} onClick={()=>onRemove(asset.id)}>{selected.includes(asset.id)?<Check size={17}/>:<Plus size={17}/>}</button></div>)}</div>:<p className="asset-recommendation-empty">没有找到符合此专题和时间范围的已归档图片。可调整专题、年份，或手动选择素材。</p>}</div>}
   <div className="composer-actions"><div><IconButton label="上传图片" onClick={()=>{input.current.accept='.jpg,.jpeg,.png,.webp';input.current.click();}} disabled={busy}><ImageIcon size={22}/></IconButton><IconButton label="上传素材" onClick={()=>{input.current.accept='.jpg,.jpeg,.png,.webp,.txt,.md,.pdf,.docx';input.current.click();}} disabled={busy}><Paperclip size={23}/></IconButton><button className={`trend-pill ${useTrends?'selected':''}`} type="button" onClick={()=>setUseTrends(!useTrends)} title="加入节日和节气表达灵感，不联网补充产品或活动事实"><Leaf size={14}/>{useTrends?'结合节气灵感':'节气灵感'}</button></div><button className="send-button" aria-label="生成文章并匹配专题素材" title="生成文章并匹配专题素材" disabled={busy||!prompt.trim()} type="submit">{busy?<Busy text=""/>:<ArrowUp size={24}/>}</button></div>
   <input className="visually-hidden" type="file" ref={input} onChange={e=>{if(e.target.files[0])onUpload(e.target.files[0]);e.target.value='';}}/>
   {busy&&<div className="generation-state" role="status"><Busy text={useOnlineImages?'正在整理资料、生成文章并匹配正文配图…':'正在整理素材与生成文章，请稍候…'}/></div>}
  </form></div>
 </section>;
}
