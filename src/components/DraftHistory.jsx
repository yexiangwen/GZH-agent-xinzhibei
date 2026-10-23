import { useState } from 'react';
import { ArrowUpRight,FileText,Trash,MagnifyingGlass } from '@phosphor-icons/react';
import { IconButton } from './Shared.jsx';
import { dateTime } from '../api.js';
const labels={sample:'示例',local:'工作区草稿',synced:'已同步微信',failed:'同步失败',syncing:'正在同步',uncertain:'结果待核实'};
export function DraftHistory({drafts,onOpen,onDelete,onNew}){
 const [query,setQuery]=useState('');const rows=drafts.filter(d=>(d.title+d.prompt).includes(query));
 return <div className="page"><div className="page-title"><div><span className="eyebrow">YOUR STORIES</span><h1>写下的每一个想法，都在这里。</h1><p>重新打开、继续改写，或查看公众号草稿同步状态。</p></div><button className="primary" onClick={onNew}>新建文章</button></div><div className="history-toolbar"><span>{drafts.length} 篇文章</span><label className="search"><MagnifyingGlass size={19}/><input aria-label="搜索草稿" placeholder="搜索标题或创作需求" value={query} onChange={e=>setQuery(e.target.value)}/></label></div>
 <div className="draft-list">{rows.map(d=><div className="draft-row" key={d.id}><div className="draft-icon"><FileText size={25}/></div><button className="draft-title" onClick={()=>onOpen(d)}><h3>{d.title}</h3><p>{d.digest}</p><small>{dateTime(d.createdAt)}{d.demo?' · 演示文章':''}</small>{d.syncError&&<small className="inline-error">{d.syncError}</small>}</button><span className={`badge ${d.status==='synced'?'green':d.status==='failed'||d.status==='uncertain'?'amber':''}`}>{labels[d.status]||d.status}</span><IconButton label={`打开 ${d.title}`} onClick={()=>onOpen(d)}><ArrowUpRight size={21}/></IconButton><IconButton label={`删除草稿 ${d.title}`} onClick={()=>onDelete(d)} disabled={['syncing','uncertain'].includes(d.status)}><Trash size={19}/></IconButton></div>)}</div>{!rows.length&&<div className="empty-state"><FileText size={44} weight="duotone"/><h2>{query?'没有找到这篇文章':'你的第一篇文章，值得期待。'}</h2><p>完成创作后，文章会保存在这里。</p><button className="secondary" onClick={onNew}>开始创作</button></div>}</div>;
}
