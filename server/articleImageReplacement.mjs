import { randomUUID } from 'node:crypto';
import { AppError,inspectArticle } from './domain.mjs';
import { articleImageCandidates,filterArticleImageTime } from '../src/articleMaterials.js';
import { searchMaterials } from '../src/materialSearch.js';
import { similarImages } from '../src/imageSelection.js';
import { enrichStoredImages } from './imageRecommendations.mjs';
import { sampleMaterials } from './sample.mjs';
import { isArticleBrandLogoAsset } from '../src/brandLogo.js';

const revision=d=>d.updatedAt||d.createdAt;
const pathOf=a=>a?.classification?.topicPath||[];
const idsOf=d=>[d.coverAssetId,...d.sections.map(s=>s.imageId)].filter(Boolean);
export function slotOf(input,d,{query=false}={}){
 if(input.slot==='cover')return {slot:'cover'};
 const value=query&&/^\d+$/.test(input.sectionIndex||'')?Number(input.sectionIndex):input.sectionIndex;
 if(input.slot==='section'&&Number.isInteger(value)&&value>=0&&value<d.sections.length)return {slot:'section',sectionIndex:value};
 throw new AppError('请选择有效的封面或正文配图位置。',422);
}
const currentId=(d,slot)=>slot.slot==='cover'?d.coverAssetId:d.sections[slot.sectionIndex].imageId;
const otherIds=(d,slot)=>[...(slot.slot==='cover'?[]:[d.coverAssetId]),...d.sections.filter((_,i)=>slot.slot!=='section'||i!==slot.sectionIndex).map(s=>s.imageId)].filter(Boolean);
export function editableImageDraft(req,{store,libraries},expected){
 const d=store.get('draft',req.params.id,req.user.workspace);
 if(!d)throw new AppError('草稿不存在。',404);
 if(['syncing','uncertain'].includes(d.status))throw new AppError('请先核实微信同步结果，再更换配图。',409);
 if(expected!==undefined&&revision(d)!==expected)throw new AppError('文章已发生变化，请重新打开最新草稿后换图。',409);
 const library=d.materialWorkspace||req.user.workspace;
 if(!libraries.member(req.user.email,library)&&library!==req.user.workspace)throw new AppError('你已无法访问这篇草稿使用的素材库。',403);
 if(libraries.active(req.user)!==library)throw new AppError('素材库已切换，请从草稿记录重新打开这篇文章后换图。',409);
 return {d,library};
}
export function saveDraftImage(store,workspace,d,slot,chosen){
 const sources=[...new Set([...(d.sources||[]),chosen.id])];
 if(sources.length>30)throw new AppError('这篇文章保留的参考素材已达上限，请新建草稿后选择图片。',422);
 const candidate={...d,sources,coverAssetId:slot.slot==='cover'?chosen.id:d.coverAssetId,sections:d.sections.map((s,i)=>slot.slot==='section'&&i===slot.sectionIndex?{...s,imageId:chosen.id}:s)};
 const copy=d.status==='synced',id=copy?randomUUID():d.id;
 const updatedAt=new Date(Math.max(Date.now(),Date.parse(revision(d))+1)).toISOString();
 const {mediaId,syncedAt,syncError,...metadata}=candidate;
 const snapshots=[...(d.sourceSnapshots||[])];
 if(!snapshots.some(a=>a.id===chosen.id))snapshots.push({id:chosen.id,name:chosen.name,text:'',description:chosen.description||'',...(chosen.provenance?{provenance:chosen.provenance}:{})});
 return store.put('draft',id,workspace,{...metadata,id,status:'local',updatedAt,imageTimeAnchor:d.imageTimeAnchor||d.createdAt,risks:inspectArticle(candidate),sourceSnapshots:snapshots,imageReview:{...d.imageReview,status:'manual'},...(d.imageSelection?{imageSelection:{...d.imageSelection,placedCount:new Set(idsOf(candidate)).size}}:{}),...(copy?{parentId:d.id,createdAt:updatedAt}:{})});
}
function scopeOf(d,slot,assets){
 const current=assets.find(a=>a.id===currentId(d,slot));
 const draftYear=Number(String(d.imageTimeAnchor||d.createdAt||'').slice(0,4))||undefined;
 const topicPath=pathOf(current).length?pathOf(current):d.matchedTopicPath?.length?d.matchedTopicPath:articleImageCandidates(d.prompt,assets,draftYear).topicPath||[];
 const images=assets.filter(a=>a.kind==='image'&&!isArticleBrandLogoAsset(a)&&topicPath.every((part,i)=>pathOf(a)[i]===part));
 const {candidates,scope}=filterArticleImageTime(d.prompt,images,draftYear);
 // Without a requested date, prefer the current image's capture period.
 candidates.sort((a,b)=>Number(b.capturedAt===current?.capturedAt)-Number(a.capturedAt===current?.capturedAt)||(b.capturedAt||'').localeCompare(a.capturedAt||''));
 return {candidates,scope,topicPath};
}
function reasonFor(asset,d,slot,assets){
 if(asset.id===currentId(d,slot))return '当前配图';
 const others=otherIds(d,slot).map(id=>assets.find(a=>a.id===id)||{id});
 if(others.some(other=>similarImages(asset,other)))return '与文章已有配图重复或相似';
 return null;
}

export function mountArticleImageReplacement(app,{store,materialStore,storage,libraries,config,cache,publicAsset}){
 const draftFor=(req,expected)=>editableImageDraft(req,{store,libraries},expected);
 const assetsFor=async(d,library)=>[...await materialStore.list(library),...(config.mode==='demo'&&d.demo?sampleMaterials:[])];
 function recheck(req,d){
  const latest=draftFor(req,revision(d)).d;
  if(JSON.stringify(latest)!==JSON.stringify(d))throw new AppError('文章已发生变化，请重新打开最新草稿后换图。',409);
 }
 app.get('/api/drafts/:id/image-candidates',async(req,res)=>{
  const {d,library}=draftFor(req),slot=slotOf(req.query,d,{query:true}),assets=await assetsFor(d,library);
  const {candidates,scope,topicPath}=scopeOf(d,slot,assets);
  const query=typeof req.query.q==='string'?req.query.q.trim().slice(0,120):'';
  const ranked=searchMaterials(query,candidates),offset=/^\d+$/.test(req.query.offset||'')?Number(req.query.offset):0;
  const page=ranked.slice(offset,offset+48);
  const enriched=await enrichStoredImages([...new Map([...page,...assets.filter(a=>idsOf(d).includes(a.id))].map(a=>[a.id,a])).values()],storage,cache);
  recheck(req,d);
  res.json({assets:page.map(a=>{const image=enriched.find(e=>e.id===a.id);return {...publicAsset(image),replacementReason:reasonFor(image,d,slot,enriched)};}),topicPath,scope,revision:revision(d),total:ranked.length,nextOffset:offset+48<ranked.length?offset+48:null});
 });
 app.patch('/api/drafts/:id/image',async(req,res)=>{
  if(typeof req.body.revision!=='string')throw new AppError('缺少草稿版本，请重新打开文章后换图。',409);
  const {d,library}=draftFor(req,req.body.revision),slot=slotOf(req.body,d);
  if(typeof req.body.assetId!=='string'||!req.body.assetId)throw new AppError('请选择图片。',422);
  const assets=await assetsFor(d,library),{candidates}=scopeOf(d,slot,assets),chosen=candidates.find(a=>a.id===req.body.assetId);
  if(!chosen)throw new AppError('图片不在这篇文章的素材专题或图片时间范围内，请重新选择。',422);
  const used=assets.filter(a=>idsOf(d).includes(a.id));
  const enriched=await enrichStoredImages([...new Map([chosen,...used].map(a=>[a.id,a])).values()],storage,cache);
  const reason=reasonFor(enriched.find(a=>a.id===chosen.id),d,slot,enriched);
  if(reason)throw new AppError(reason+'，请选择其他图片。',422);
  if(chosen.filename){try{await storage.read(chosen.filename);}catch{throw new AppError('图片文件暂不可用，请刷新素材库后重新选择。',422);}}
  else if(!(config.mode==='demo'&&d.demo&&sampleMaterials.some(a=>a.id===chosen.id)))throw new AppError('图片文件暂不可用，请重新选择。',422);
  // Storage/remote repositories can yield while text edits, sync or material
  // deletion occur. The final checks and SQLite draft write contain no await.
  const latestAssets=await assetsFor(d,library);
  const checked=[...new Map([chosen,...used].map(a=>[a.id,a])).values()];
  if(checked.some(a=>JSON.stringify(latestAssets.find(x=>x.id===a.id))!==JSON.stringify(a)))throw new AppError('图片素材已发生变化，请重新打开换图面板。',409);
  recheck(req,d);
  const saved=saveDraftImage(store,req.user.workspace,d,slot,chosen);
  res.status(d.status==='synced'?201:200).json(saved);
 });
}
