import {readSse} from '../shared/sse.mjs';
import {api} from './api.js';
import {wechatContextQuery} from './wechatConnectionState.js';
const terminal=row=>['completed','failed','cancelled'].includes(row?.status);
const path=(id,ctx)=>`/generations/${encodeURIComponent(id)}${wechatContextQuery(ctx)}`;
const matches=(row,id,ctx)=>row?.id===id&&row.workspaceId===ctx.workspace&&row.libraryId===(ctx.materialWorkspace||ctx.workspace);
export function createGenerationTransport(){
 return {
  async run(id,body,ctx,onState,signal){
   let last;
   try{
    const response=await fetch(`/api/generations/${encodeURIComponent(id)}/events${wechatContextQuery(ctx)}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
    if(!response.ok){let row;try{row=await response.json();}catch{}const error=new Error(row?.error||'生成服务暂不可用，请稍后重试。');error.rejected=true;if(response.status===401&&response.headers.get('WWW-Authenticate')?.startsWith('Basic'))error.code='cloud_auth_required';throw error;}
    for await(const event of readSse(response.body,{signal})){
     const row=JSON.parse(event.data);if(!matches(row,id,ctx))throw new Error('生成任务的账号或素材库已变化。');last=row;onState(row);
    }
    signal?.throwIfAborted();if(terminal(last))return last;
   }catch(error){signal?.throwIfAborted();if(error.rejected)throw error;if(last&&terminal(last))return last;const known=await api(path(id,ctx)).catch(()=>null);if(matches(known,id,ctx)&&terminal(known))return known;throw new Error(`${error.message} 请先刷新草稿记录核对结果，再决定是否重试。`);}
   const known=await api(path(id,ctx)).catch(()=>null);if(matches(known,id,ctx)&&terminal(known))return known;
   throw new Error('生成连接中断，结果尚未确认。请先刷新草稿记录，避免重复生成。');
  },
  async cancel(id,ctx){let state=await api(path(id,ctx),{method:'DELETE'});for(let i=0;!terminal(state)&&i<30;i++){await new Promise(r=>setTimeout(r,300));state=await api(path(id,ctx));}if(!terminal(state))throw new Error('停止尚未完成。');return state;},
 };
}
