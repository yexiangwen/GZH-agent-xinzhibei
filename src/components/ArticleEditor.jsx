import { useState } from 'react';
import { Modal,Busy } from './Shared.jsx';

export function ArticleEditor({article,onClose,onSave}){
 const [title,setTitle]=useState(article.title),[digest,setDigest]=useState(article.digest);
 const [sections,setSections]=useState(article.sections.map(s=>({heading:s.heading,text:s.text})));
 const [saving,setSaving]=useState(false),[error,setError]=useState(''),[confirmClose,setConfirmClose]=useState(false);
 const dirty=title!==article.title||digest!==article.digest||sections.some((s,i)=>s.heading!==article.sections[i].heading||s.text!==article.sections[i].text);
 function close(){if(saving)return;if(dirty)setConfirmClose(true);else onClose();}
 function update(index,key,value){setSections(items=>items.map((s,i)=>i===index?{...s,[key]:value}:s));}
 async function submit(event){event.preventDefault();if(saving)return;setSaving(true);setError('');try{await onSave({title,digest,sections,revision:article.updatedAt||article.createdAt});onClose();}catch(e){setError(e.message);}finally{setSaving(false);}}
 return <Modal title="编辑文章" onClose={close} wide><form className="article-editor" onSubmit={submit}>
  <p className="helper">修改文字后保存到本地，内容风险会重新检查。配图与素材引用保持原样。</p>
  {article.status==='synced'&&<p className="notice">这篇文章已同步微信。修改后将另存为本地草稿，微信中的原草稿保留。</p>}
  <fieldset disabled={saving}>
   <label>文章标题 <small>{title.length}/64</small><input aria-label="文章标题" value={title} onChange={e=>setTitle(e.target.value)} maxLength={64} required pattern=".*\S.*"/></label>
   <label>文章摘要 <small>{digest.length}/120</small><textarea aria-label="文章摘要" value={digest} onChange={e=>setDigest(e.target.value)} maxLength={120} required rows={3}/></label>
   {sections.map((s,i)=><section className="editor-section" key={i}><h3>第 {i+1} 节</h3><label>章节标题<input aria-label={`第 ${i+1} 节标题`} value={s.heading} onChange={e=>update(i,'heading',e.target.value)} maxLength={80}/></label><label>正文 <small>{s.text.length}/6000</small><textarea aria-label={`第 ${i+1} 节正文`} value={s.text} onChange={e=>update(i,'text',e.target.value)} maxLength={6000} required rows={7}/></label></section>)}
  </fieldset>
  {error&&<p className="inline-error" role="alert">{error}</p>}
  {confirmClose?<div className="notice" role="alert"><p>还有修改未保存，确定放弃吗？</p><div className="modal-footer"><button type="button" className="secondary" onClick={()=>setConfirmClose(false)}>继续编辑</button><button type="button" className="secondary" onClick={onClose}>放弃修改</button></div></div>:<div className="modal-footer"><button type="button" className="secondary" onClick={close} disabled={saving}>取消</button><button className="primary" disabled={saving||!dirty||!title.trim()||!digest.trim()||sections.some(s=>!s.text.trim())}>{saving?<Busy text="正在保存…"/>:article.status==='synced'?'另存本地草稿':'保存修改'}</button></div>}
 </form></Modal>;
}
