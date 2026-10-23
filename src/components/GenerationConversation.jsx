import {User,Robot,StopCircle,CheckCircle} from '@phosphor-icons/react';
import {Busy} from './Shared.jsx';
const phases={preparing:'正在准备创作',materials:'正在查找素材',images:'正在核对配图',writing:'正在撰写正文',repair:'正在整理文稿',layout:'正在整理排版', 'online-images':'正在检查补充配图',saving:'正在保存完整草稿',syncing:'正在存入微信'};
export function GenerationConversation({state,onStop,onResume,onRemove,onRetry}){
 return <div className="generation-conversation" aria-label="创作聊天记录">
  {state.messages.map(turn=>{const active=state.active?.id===turn.id,running=active&&turn.status!=='completed',syncing=active&&turn.phase==='syncing',queued=turn.status==='queued';
   const title=syncing?phases.syncing:turn.status==='cancelling'?'正在停止生成…':queued?'已排队 · 等待上一项完成':turn.status==='cancelled'?(turn.phase==='queued'?'已撤销排队':'已停止 · 未完成'):turn.status==='failed'?'生成未完成':turn.status==='completed'?'完整文章已保存到本地草稿':phases[turn.phase]||'正在生成';
   return <div className="generation-turn" key={turn.id}>
    <div className="message user-message"><div className="avatar user-avatar"><User size={24} weight="fill"/></div><div className="message-content"><div className="user-bubble">{turn.prompt}</div></div></div>
    <div className="message assistant-message"><div className="avatar assistant-avatar"><Robot size={25}/></div><div className="message-content generation-reply">
     <div className="generation-reply-heading"><h3 role="status">{running?<Busy text={title}/>:<><CheckCircle size={18}/>{title}</>}</h3>{running&&turn.status!=='cancelling'&&!syncing&&<button type="button" className="stop-generation" onClick={onStop}><StopCircle size={17}/>停止生成</button>}{queued&&<button type="button" className="text-button" onClick={()=>onRemove?.(turn.id)}>撤销排队</button>}</div>
     {(running||['failed','cancelled'].includes(turn.status)&&turn.preview)&&<p className="generation-incomplete">当前内容尚未完成，完整草稿以生成结束后的结果为准。</p>}
     {syncing&&<p className="helper">文章已生成，微信提交阶段无法撤回。你仍可继续输入补充要求。</p>}
     {turn.preview&&<div className="generation-text"><h4>{turn.preview.title}</h4>{turn.preview.digest&&<p className="generation-digest">{turn.preview.digest}</p>}{turn.preview.sections?.map((s,i)=><div key={i}>{s.heading&&<h5>{s.heading}</h5>}<p>{s.text}</p></div>)}</div>}
     {turn.error&&<p className="notice">{turn.error}</p>}{['failed','cancelled'].includes(turn.status)&&<button type="button" className="text-button" onClick={()=>onRetry?.(turn.requestPrompt||turn.prompt)}>重新填入这条需求</button>}
    </div></div>
   </div>;
  })}
  {state.queue.length>0&&<div className="generation-queue" role="status"><span>{state.paused?`队列已暂停 · ${state.queue.length} 条待处理`:`还有 ${state.queue.length} 条补充要求排队`}</span>{state.paused&&<button className="secondary" type="button" onClick={onResume}>继续队列</button>}</div>}
  {state.notice&&<p className="notice" role="status">{state.notice}</p>}
 </div>;
}
