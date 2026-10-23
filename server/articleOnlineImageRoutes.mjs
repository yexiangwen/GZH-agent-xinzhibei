import { randomBytes } from 'node:crypto';
import { AppError,inspectArticle } from './domain.mjs';
import { editableImageDraft,slotOf,saveDraftImage } from './articleImageReplacement.mjs';
import { searchOnlineImages,readCommonsCandidate } from './onlineImageSources.mjs';
import { readOnlineImage } from './onlineImageFetch.mjs';
import { planOnlineNeeds,matchOnlineImages } from './articleOnlineImages.mjs';
import { visionReady } from './providers.mjs';
import { ingestMaterial } from './materials.mjs';
import { waitingClassification } from './materialClassificationQueue.mjs';
import { applyFolderTopic } from './folderTopics.mjs';
import { enrichStoredImages } from './imageRecommendations.mjs';
import { similarImages,imageQuantity } from '../src/imageSelection.js';

export function createLibraryLock(){
 const tails=new Map();
 return async(key,fn)=>{const previous=tails.get(key)||Promise.resolve();let release;const next=new Promise(r=>release=r);tails.set(key,next);await previous;try{return await fn();}finally{release();if(tails.get(key)===next)tails.delete(key);}};
}
const revision=d=>d.updatedAt||d.createdAt;
const imageIds=d=>[d.coverAssetId,...d.sections.map(s=>s.imageId)].filter(Boolean);
function requestSignal(res,parent){const controller=new AbortController();const close=()=>{if(!res.writableEnded)controller.abort();};res.once('close',close);if(res.destroyed)controller.abort();return {signal:AbortSignal.any([controller.signal,AbortSignal.timeout(65000),...(parent?[parent]:[])]),done:()=>res.off('close',close)};}
function genericQueries(q){
 if(/中秋|月亮|月饼|玉兔|赏月/u.test(q))return ['full moon','mooncake'];
 if(/桂花/u.test(q))return ['osmanthus flowers'];
 if(/春节|新春|灯笼|元宵|花灯/u.test(q))return ['Chinese lantern','Chinese new year illustration'];
 if(/端午|粽子/u.test(q))return ['zongzi','dragon boat festival'];
 if(/圣诞/u.test(q))return ['Christmas illustration'];
 if(/表情|笑脸|开心|庆祝|趣味/u.test(q))return ['smiley illustration','confetti illustration'];
 throw new AppError('目前支持中秋、月亮、月饼、桂花、灯笼、端午、圣诞和笑脸等通用视觉元素，请换个关键词。',422);
}

export function mountArticleOnlineImageRoutes(app,{store,materialStore,storage,libraries,auth,config,cache: fingerprintCache,publicAsset,classifier,visionAvailable,assertCapacity,withMaterialLock=createLibraryLock()}){
 const cache=new Map();const transport=config.onlineImageTransport;
 function prune(){let bytes=0;for(const [token,row] of cache){if(row.expires<Date.now())cache.delete(token);else bytes+=row.image.buffer.length;}while(cache.size>24||bytes>32*1024*1024){const [token,row]=cache.entries().next().value;bytes-=row.image.buffer.length;cache.delete(token);}}
 const timer=setInterval(prune,60000);timer.unref();
 function check(req,d){
  const session=auth.resolve(req.token);if(!session||session.email!==req.user.email)throw new AppError('登录状态已变化，请重新打开草稿。',401);
  const current=editableImageDraft(req,{store,libraries},revision(d));
  if(JSON.stringify(current.d)!==JSON.stringify(d))throw new AppError('草稿已发生变化，请重新搜索配图。',409);
  return current;
 }
 async function prepare(queries,signal){
  const candidates=await searchOnlineImages({queries,signal,transport}),images=[];
  const downloadSignal=AbortSignal.any([signal,AbortSignal.timeout(15000)]);
  let unavailable=false;
  for(const c of candidates){try{images.push({...c,...await readOnlineImage(c,{signal:downloadSignal,transport})});}catch(error){if(!(error instanceof AppError)||error.status>=500)unavailable=true;if(downloadSignal.aborted){unavailable=true;break;}}}
  if(candidates.length&&!images.length&&unavailable)throw new AppError('来源图片下载连接失败或超时，请稍后重试；原文章保持不变。',502);
  signal.throwIfAborted();return {candidates,images};
 }
 function cacheImages(req,d,slot,images){
  prune();return images.map(image=>{const token=randomBytes(24).toString('base64url');cache.set(token,{email:req.user.email,workspace:req.user.workspace,library:d.materialWorkspace||req.user.workspace,draftId:d.id,revision:revision(d),slot,expires:Date.now()+5*60000,image});return {id:token,token,name:image.title,url:`/api/drafts/${d.id}/online-images/${token}/thumbnail`,description:image.description,sourcePageUrl:image.sourcePageUrl,licenseId:image.licenseId,creator:image.creator};});
 }
 function rowFor(req,token){prune();const row=cache.get(token);if(!row||row.email!==req.user.email||row.workspace!==req.user.workspace||row.draftId!==req.params.id)throw new AppError('候选已过期或不属于当前草稿，请重新搜索。',409);const {d,library}=editableImageDraft(req,{store,libraries},row.revision);if(row.library!==library)throw new AppError('素材库已变化，请重新搜索。',409);return {row,d,library};}
 async function importImage(image,library,signal){
  signal.throwIfAborted();const canonical=await readCommonsCandidate(image.sourceId,{signal,transport});
  if(canonical.imageUrl!==image.imageUrl||canonical.licenseId!==image.licenseId)throw new AppError('来源文件或授权已变化，请重新搜索。',409);
  const all=await materialStore.list(library),existing=all.find(a=>a.kind==='image'&&a.contentHash===image.contentHash);
  if(existing){await storage.read(existing.filename);return {asset:existing,created:false};}
  assertCapacity(all,image.buffer.length);
  const materialStorage=storage.forWorkspace?.(library)||storage;
  const asset=await ingestMaterial({originalname:`联网配图-${image.sourceId}.jpg`,buffer:image.buffer},materialStorage,image.description);
  asset.provenance={provider:'commons',canonicalSourceId:image.sourceId,sourcePageUrl:canonical.sourcePageUrl,sourceImageUrl:canonical.imageUrl,creator:canonical.creator,licenseId:canonical.licenseId,licenseUrl:canonical.licenseUrl,retrievedAt:new Date().toISOString(),usageRole:'illustration'};
  asset.capturedAt=null;asset.capturedAtSource=null;
  asset.classification=applyFolderTopic(waitingClassification(visionAvailable(library)),['联网配图']);
  try{signal.throwIfAborted();await materialStore.put(asset.id,library,asset);return {asset,created:true};}
  catch(error){await materialStorage.remove(asset.filename).catch(()=>{});throw error;}
 }
 async function rollback(imports,library){for(const item of imports.filter(i=>i.created)){
  const referenced=store.db.prepare("SELECT data FROM records WHERE kind='draft'").all().some(row=>{const d=JSON.parse(row.data);return [d.coverAssetId,d.brandLogo?.assetId,...(d.sources||[]),...(d.sections||[]).map(s=>s.imageId)].includes(item.asset.id);});
  if(referenced)continue;
  await materialStore.remove(item.asset.id,library).catch(()=>{});await (storage.forWorkspace?.(library)||storage).remove(item.asset.filename).catch(()=>{});
 }}
 async function othersFor(d,library,slot){const ids=[...(slot?.slot==='cover'?[]:[d.coverAssetId]),...d.sections.filter((_,i)=>slot?.slot!=='section'||i!==slot.sectionIndex).map(s=>s.imageId)].filter(Boolean);return enrichStoredImages((await materialStore.list(library)).filter(a=>ids.includes(a.id)),storage,fingerprintCache);}

 app.post('/api/drafts/:id/online-images/search',async(req,res)=>{
  auth.limit(`online-images:${req.user.workspace}`,10,3600000);
  if(typeof req.body.revision!=='string')throw new AppError('缺少草稿版本，请重新打开文章。',409);
  const {d}=editableImageDraft(req,{store,libraries},req.body.revision),slot=slotOf(req.body,d),queries=genericQueries(String(req.body.q||'').slice(0,100));
  const operation=requestSignal(res);
  try{const {images}=await prepare(queries,operation.signal);check(req,d);const assets=cacheImages(req,d,slot,images);prune();res.json({assets:assets.filter(a=>cache.has(a.token)),revision:revision(d),total:assets.length,message:images.length?'联网图片仅作示意，请核对与该段文字的关系。':'没有找到来源、授权和格式均符合要求的图片。'});}finally{operation.done();}
 });
 app.get('/api/drafts/:id/online-images/:token/thumbnail',(req,res)=>{const {row}=rowFor(req,req.params.token);res.type('image/jpeg').send(row.image.buffer);});
 app.post('/api/drafts/:id/online-images/apply',async(req,res)=>{
  const {row,d,library}=rowFor(req,String(req.body.candidateToken||'')),slot=slotOf(req.body,d);
  if(req.body.revision!==row.revision||JSON.stringify(slot)!==JSON.stringify(row.slot))throw new AppError('图位或草稿版本已变化，请重新搜索。',409);
  const operation=requestSignal(res);
  try{await withMaterialLock(library,async()=>{
   rowFor(req,String(req.body.candidateToken||''));check(req,d);let imported;
   try{
    const others=await othersFor(d,library,slot);if(others.some(a=>similarImages(row.image,a)))throw new AppError('与文章已有配图重复或相似，请换一张。',422);
    imported=await importImage(row.image,library,operation.signal);
    const latest=await materialStore.get(imported.asset.id,library),finalOthers=await othersFor(d,library,slot);
    if(!latest||JSON.stringify(latest)!==JSON.stringify(imported.asset)||JSON.stringify(finalOthers)!==JSON.stringify(others))throw new AppError('图片已发生变化，请重新搜索。',409);
    operation.signal.throwIfAborted();check(req,d);
    const saved=saveDraftImage(store,req.user.workspace,d,slot,latest);cache.delete(req.body.candidateToken);classifier.enqueue(library,latest.id);
    res.status(d.status==='synced'?201:200).json(saved);
   }catch(error){if(imported)await rollback([imported],library);throw error;}
  });}finally{operation.done();}
 });

 return {async supplement(req,res,d,model,usedImages,enabled,options={}){
  const request={...req,params:{...req.params,id:d.id}},needs=planOnlineNeeds(model,{prompt:d.prompt,article:d,enabled});
  if(!needs.length)return d;
  const remaining=Math.max(0,Math.min(2,16-imageIds(d).length,imageQuantity(d.prompt).count-imageIds(d).length,20-usedImages.length));
  if(!remaining)return d;
  let current=d;
  const verify=()=>{options.signal?.throwIfAborted();options.validate?.();return options.transient?{d:current,library:d.materialWorkspace||req.user.workspace}:check(request,d);};
  const save=row=>{verify();current=row;return options.transient?row:store.put('draft',d.id,req.user.workspace,row);};
  const recover=()=>options.transient?current:store.get('draft',d.id,req.user.workspace)||d;
  const operation=requestSignal(res,options.signal);let review={status:'empty',placedCount:0,message:'没有合适的网络配图，原文保持不变。'};
  try{
   auth.limit(`online-auto:${req.user.workspace}`,10,3600000);
   const {candidates,images}=await prepare([...new Set(needs.flatMap(n=>n.queries))].slice(0,2),operation.signal);verify();
   if(!visionReady(model)){review={status:'manual',placedCount:0,message:'未连接视觉模型，未自动插入网络图；可在联网配图中手动检查选择。'};}
   else{
    const matches=(await matchOnlineImages(model,{article:d,needs,candidates,images,usedImages,signal:AbortSignal.any([operation.signal,AbortSignal.timeout(30000)])})).slice(0,remaining);
    if(matches.length)return await withMaterialLock(d.materialWorkspace||req.user.workspace,async()=>{
     const {library}=verify(),imports=[];
     try{
      const latestUsed=await othersFor(d,library);const sections=d.sections.map(s=>({...s}));
      for(const match of matches){const image=images.find(i=>i.sourceId===match.candidateId);if([...latestUsed,...imports.map(i=>i.asset)].some(a=>similarImages(image,a)))continue;const imported=await importImage(image,library,operation.signal);imports.push(imported);sections[match.sectionIndex].imageId=imported.asset.id;}
      const finalUsed=await othersFor(d,library),stored=await Promise.all(imports.map(i=>materialStore.get(i.asset.id,library)));
      if(JSON.stringify(finalUsed)!==JSON.stringify(latestUsed)||stored.some((a,i)=>JSON.stringify(a)!==JSON.stringify(imports[i].asset)))throw new AppError('图片已发生变化，本次未补图。',409);
      operation.signal.throwIfAborted();verify();
      const saved=save({...d,sections,sources:[...new Set([...d.sources,...imports.map(i=>i.asset.id)])],...(d.imageSelection?{imageSelection:{...d.imageSelection,placedCount:new Set(imageIds({...d,sections})).size}}:{}),sourceSnapshots:[...(d.sourceSnapshots||[]),...imports.map(i=>({id:i.asset.id,name:i.asset.name,text:'',description:i.asset.description,provenance:i.asset.provenance}))],onlineImageReview:{status:imports.length?'matched':'empty',placedCount:imports.length,message:imports.length?'已按相邻正文补充示意图，请检查后再同步。':'候选与已有图片相似，未补充。',placements:matches.map(m=>({sectionIndex:m.sectionIndex,reason:m.reason}))},risks:inspectArticle(d)});
      const classify=()=>{for(const item of imports)classifier.enqueue(library,item.asset.id);};
      if(options.transient){options.registerCleanup?.(()=>withMaterialLock(library,()=>rollback(imports,library)));options.registerCommit?.(classify);}else classify();return saved;
     }catch(error){await rollback(imports,library);throw error;}
    });
   }
  }catch(error){options.signal?.throwIfAborted();review={status:'unavailable',placedCount:0,message:error instanceof AppError?error.message:'联网配图暂不可用，已保留原文章，可稍后手动补图。'};}
  finally{operation.done();}
  // A stale/cancelled request must never overwrite newer text or account state.
  try{operation.signal.throwIfAborted();verify();}catch{options.signal?.throwIfAborted();return recover();}
  return save({...d,onlineImageReview:review});
 }};
}
