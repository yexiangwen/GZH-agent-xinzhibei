import {createHash} from 'node:crypto';
import {AppError} from './domain.mjs';
const terminal=status=>['completed','cancelled','failed'].includes(status);
export function createGenerationJobs({locks,lookupCompleted=()=>null,clock=Date.now}){
 const rows=new Map(),key=(u,id)=>`${u.workspace}:${id}`,sessionKey=token=>createHash('sha256').update(token||'').digest('hex');
 const snapshot=job=>({id:job.id,workspaceId:job.user.workspace,libraryId:job.user.materialWorkspace,status:job.committed?'completed':job.status,phase:job.phase,preview:job.partial,error:job.error||null,...(job.committed?{draft:job.committed}:{})});
 function find(user,id){const row=rows.get(key(user,id));if(row)return row;const saved=lookupCompleted(user,id);if(saved)return {id,user,status:'completed',phase:'completed',committed:saved.draft||saved,fingerprint:saved.fingerprint};throw new AppError('生成任务不存在，请刷新草稿记录核对结果。',404);}
 return {
  start(user,id,{run,validate=()=>{},fingerprint='',token=''}){
   if(!/^[a-f0-9-]{36}$/i.test(id))throw new AppError('无效生成请求。',422);
   let prior;try{prior=find(user,id);}catch(e){if(e.status!==404)throw e;}
   if(prior){if(prior.fingerprint!==fingerprint)throw new AppError('生成请求ID已被使用，请勿更换内容后重用。',409);return prior;}
   validate();if(locks.has(user.workspace))throw new AppError('上一个生成任务尚未结束，请稍候。',409);
   for(const [k,j] of rows)if(terminal(j.status)&&clock()-j.updated>600000)rows.delete(k);
   const retired=[...rows.entries()].filter(([,j])=>terminal(j.status));for(const [k] of retired.slice(0,Math.max(0,retired.length-200)))rows.delete(k);
   const controller=new AbortController(),listeners=new Set();let lastPreview=0;
   const job={id,user:{...user},fingerprint,session:sessionKey(token),status:'running',phase:'preparing',partial:null,updated:clock(),signal:controller.signal,
    abort(reason){if(!job.committed&&!terminal(job.status)){job.status='cancelling';controller.abort(reason);emit();}},
    check(){controller.signal.throwIfAborted();try{validate();}catch(e){controller.abort(e);throw e;}},
    stage(phase){job.check();job.phase=phase;emit();},
    preview(value){job.check();job.partial=value;if(clock()-lastPreview>=75){lastPreview=clock();emit();}},
    commit(draft){job.check();job.committed=draft;},
    snapshot(){return snapshot(job);},subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);},
   };
   function emit(){job.updated=clock();for(const listener of listeners)listener(snapshot(job));}
   locks.add(user.workspace);rows.set(key(user,id),job);
   job.finished=(async()=>{try{const draft=await run(job);if(!job.committed)job.commit(draft);else if(draft)job.committed=draft;job.status='completed';job.phase='completed';}catch(e){job.status=job.signal.aborted?'cancelled':'failed';job.failureStatus=e.status||502;job.error=e instanceof AppError?e.message:job.signal.aborted?'已停止生成。':'生成未完成，请重试。';}finally{locks.delete(user.workspace);emit();listeners.clear();}return snapshot(job);})();
   return job;
  },
  get(user,id){return snapshot(find(user,id));},
  stop(user,id){const job=find(user,id);job.abort?.();return snapshot(job);},
  stopSession(token){const session=sessionKey(token);for(const job of rows.values())if(job.session===session)job.abort();},
 };
}
