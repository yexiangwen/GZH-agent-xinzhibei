export function createConversationGeneration({transport,onChange=()=>{},onComplete=async d=>d,id=()=>crypto.randomUUID()}){
 let context=null,version=0,messages=[],queue=[],active=null,urgent=null,paused=false,lastDraft=null,notice='',disposed=false;
 const pendingStops=new Map();
 const snapshot=()=>({messages:messages.map(m=>({...m})),queue:queue.map(m=>m.id),active:active?{id:active.turn.id,phase:active.turn.phase,status:active.turn.status}:null,paused,notice});
 const emit=()=>{if(!disposed)onChange(snapshot());};
 function cancel(job){
  if(!job||job.stopRequested||job.turn.status==='completed')return;job.stopRequested=true;job.turn.status='cancelling';emit();
  if(!job.sent)return;
  job.controller.abort();
  const waiting=Promise.resolve().then(()=>transport.cancel(job.turn.id,job.context)).catch(()=>{if(job.version===version){notice='停止请求尚未确认，请刷新草稿记录核对结果。';emit();}return {status:'cancelled',error:'停止结果尚未确认，请刷新草稿记录核对结果。'};});job.cancelResult=waiting;
  pendingStops.set(job.context.workspace,waiting);waiting.finally(()=>{if(pendingStops.get(job.context.workspace)===waiting)pendingStops.delete(job.context.workspace);});
 }
 async function pump(){
  if(disposed||active||!context)return;
  const turn=urgent||(!paused?queue.shift():null);if(!turn)return;if(urgent===turn)urgent=null;
  const job={turn,context:{...context},version,controller:new AbortController()};active=job;turn.status='running';turn.phase='preparing';emit();
  const current=()=>!disposed&&job.version===version&&active===job;
  try{
   await pendingStops.get(job.context.workspace);if(!current())return;if(job.stopRequested){turn.status='cancelled';turn.error='已停止生成。';return;}
   const base=lastDraft||turn.config.previous||null,refs=base?.materialWorkspace===job.context.materialWorkspace?[...(base.sources||[]),base.coverAssetId,...(base.sections||[]).map(s=>s.imageId),base.brandLogo?.assetId].filter(Boolean):[];
   const {previous,...options}=turn.config;
   const body={...options,prompt:base?turn.requestPrompt:turn.fallbackPrompt,previousId:base?.id||options.previousId||null,assetIds:[...new Set([...(options.assetIds||[]),...refs,...(!base?turn.fallbackAssetIds:[])])].slice(0,20),autoSync:false};
   job.sent=true;
   let result;try{result=await transport.run(turn.id,body,job.context,state=>{if(!current())return;turn.phase=state.phase||turn.phase;if(state.preview)turn.preview=state.preview;if(turn.status!=='cancelling'&&state.status==='running')turn.status='running';emit();},job.controller.signal);}catch(error){if(!job.stopRequested)throw error;result=await job.cancelResult||{status:'cancelled'};}
   if(!current())return;
   if(result.status==='completed'&&result.draft){
    turn.draftId=result.draft.id;turn.status='completed';turn.phase='completed';turn.preview={title:result.draft.title,digest:result.draft.digest,sections:result.draft.sections};lastDraft=result.draft;
    const meta={context:job.context,config:turn.config,get maySync(){return current()&&!turn.continuous&&!queue.length&&!urgent&&!paused&&!job.stopRequested;},setPhase:phase=>{if(current()){turn.phase=phase;emit();}},isCurrent:current};
    const final=await onComplete(result.draft,meta);if(!current())return;if(final)lastDraft=final;turn.phase='completed';
   }else{turn.status=result.status==='cancelled'?'cancelled':'failed';turn.error=result.error||'';paused=true;}
  }catch(error){if(!current())return;turn.status='failed';turn.error=error.message||'生成未完成，请重试。';paused=true;}
  finally{if(current()){active=null;emit();void pump();}}
 }
 return {
  snapshot,
  reset(next,draft=null){disposed=false;const old=active;version++;context=next?{...next}:null;messages=[];queue=[];urgent=null;active=null;paused=false;notice='';lastDraft=draft;cancel(old);old?.controller.abort();emit();},
  send(value,config={},mode='queue'){
   const prompt=String(value||'').trim();if(!context||!prompt)return {accepted:false,error:'请先登录并填写创作需求。'};
   const update=mode==='update'&&Boolean(active||urgent),prior=urgent||active?.turn;
   const requestPrompt=update?`${prior.requestPrompt}\n\n补充要求与新方向：\n${prompt}`:prompt;
   if(requestPrompt.length>6000)return {accepted:false,error:'合并后的需求超过6000字，请精简后再发送。'};
   if(!update&&active&&queue.length>=5)return {accepted:false,error:'最多排队5条补充要求，请等待或撤销部分队列。'};
   const preceding=update?prior:queue.at(-1)||prior,fallbackPrompt=preceding?`${preceding.fallbackPrompt||preceding.requestPrompt}\n\n补充要求：\n${prompt}`:requestPrompt;
   if(fallbackPrompt.length>6000&&!lastDraft)return {accepted:false,error:'累计需求超过6000字，请精简后再发送。'};
   const turn={id:id(),prompt,requestPrompt,fallbackPrompt,fallbackAssetIds:[...new Set([...(preceding?.fallbackAssetIds||[]),...(preceding?.config.assetIds||[]),...(config.assetIds||[])])],config:{...config,assetIds:[...(config.assetIds||[])]},status:'queued',phase:'queued',preview:null,continuous:Boolean(active||queue.length||paused)};
   messages.push(turn);notice='';
   if(active){active.turn.continuous=true;if(update){if(urgent)urgent.status='cancelled';urgent=turn;paused=true;cancel(active);}else queue.push(turn);}
   else{urgent=turn;}
   emit();void pump();return {accepted:true,id:turn.id,continuous:turn.continuous};
  },
  stop(){paused=true;if(urgent){urgent.status='cancelled';urgent=null;}cancel(active);emit();},
  resume(){paused=false;notice='';emit();void pump();},
  removeQueued(id){const item=queue.find(m=>m.id===id);if(item){item.status='cancelled';queue=queue.filter(m=>m!==item);emit();}},
  dispose(){disposed=true;const old=active;version++;active=null;cancel(old);old?.controller.abort();},
 };
}
