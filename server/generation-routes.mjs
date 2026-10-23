import {createHash} from 'node:crypto';
import {wechatRequestUser} from './wechat-connection-routes.mjs';
import {AppError} from './domain.mjs';

export function mountGenerationRoutes(app,{jobs,run,auth,libraries}){
 const context=req=>{const user=wechatRequestUser(req,libraries);if(user.materialWorkspace!==libraries.active(user))throw new AppError('素材库已切换，请刷新页面后重新生成。',409);return user;};
 const owner=req=>{if(req.query.workspaceId&&req.query.workspaceId!==req.user.workspace)throw new AppError('登录账号已变化。',409);return req.user;};
 app.get('/api/generations/:id',(req,res)=>res.json(jobs.get(owner(req),req.params.id)));
 app.delete('/api/generations/:id',(req,res)=>{const result=jobs.stop(owner(req),req.params.id);res.status(result.status==='cancelling'?202:200).json(result);});
 app.post('/api/generations/:id/events',async(req,res)=>{
  const user=context(req),fingerprint=createHash('sha256').update(JSON.stringify(req.body,Object.keys(req.body).sort())).digest('hex');
  const validate=()=>{const current=auth.resolve(req.token);if(!current||current.workspace!==user.workspace)throw new AppError('登录已变化，生成已停止。',401);if(libraries.active(current)!==user.materialWorkspace||user.materialWorkspace!==user.workspace&&!libraries.member(current.email,user.materialWorkspace))throw new AppError('素材库或访问权限已变化，生成已停止。',409);};
  const job=jobs.start(user,req.params.id,{token:req.token,fingerprint,validate,run:task=>run({...req,user,body:{...req.body,autoSync:false}},res,task)});
  res.status(200).set({'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'});res.flushHeaders();
  const write=state=>{if(!res.destroyed&&!res.writableEnded&&(res.writableLength<262144||['completed','failed','cancelled'].includes(state.status)))res.write(`event: state\ndata: ${JSON.stringify(state)}\n\n`);};
  const close=()=>job.abort?.();res.on('close',close);write(job.snapshot?.()||jobs.get(user,req.params.id));
  const off=job.subscribe?.(write),timer=setInterval(()=>{try{job.check?.();if(!res.destroyed)res.write(': keepalive\n\n');}catch{job.abort?.();}},5000);timer.unref();
  try{await job.finished;}finally{clearInterval(timer);off?.();res.off('close',close);if(!res.destroyed)res.end();}
 });
}
