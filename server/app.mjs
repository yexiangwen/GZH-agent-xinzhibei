import { createSearchSettings } from './search-settings.mjs';
import { retrieveArticleMaterials,validateCompanyProfile,articleImageIds } from './article-workflow.mjs';
import express from 'express';
import multer from 'multer';
import { createMailSettings } from './mail-settings.mjs';
import { randomUUID,createHash } from 'node:crypto';
import path from 'node:path';
import { AppError,inspectArticle,renderArticle,escapeHtml,parseArticle } from './domain.mjs';
import { createAuth } from './auth.mjs';
import { ingestMaterial,describeImage } from './materials.mjs';
import { createMaterialClassificationQueue,waitingClassification } from './materialClassificationQueue.mjs';
import { createLocalMaterialStorage } from './materialStorage.mjs';
import { createSqliteMaterialRepository } from './materialRepository.mjs';
import { modelReady,visionReady,generateArticle } from './providers.mjs';
import { createWechat,syncDraft } from './wechat.mjs';
import { createInspiration,seasonAt } from './inspiration.mjs';
import { sampleArticle,sampleMaterials,demoArticle } from './sample.mjs';
import { createModelSettings } from './model-settings.mjs';
import { mountModelSettingsRoutes } from './model-settings-routes.mjs';

const normalizeTopicPath=value=>Array.isArray(value)
  ? value.filter(x=>typeof x==='string').map(x=>x.normalize('NFC').trim().slice(0,80)).filter(Boolean).slice(0,4)
  : [];
const normalizeDate=value=>{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
  const [year,month,day]=value.split('-').map(Number),date=new Date(Date.UTC(year,month-1,day));
  return date.getUTCFullYear()===year&&date.getUTCMonth()+1===month&&date.getUTCDate()===day?value:null;
};
const topicKey=topicPath=>JSON.stringify(normalizeTopicPath(topicPath));
const imageClassification=asset=>asset.classification||{};
const imageTimelineDate=asset=>asset.capturedAt||null;
const imageTimelineYear=asset=>imageTimelineDate(asset)?.slice(0,4)||'';
const topicContains=(asset,topicPath)=>{
  const path=normalizeTopicPath(imageClassification(asset).topicPath);
  return topicPath.every((part,index)=>path[index]===part);
};
function recommendationTopic(prompt,assets){
  const paths=[...new Map(assets.map(a=>normalizeTopicPath(imageClassification(a).topicPath)).filter(p=>p.length).map(p=>[topicKey(p),p])).values()];
  const fullMatches=paths.filter(p=>p.every(part=>prompt.includes(part))).sort((a,b)=>b.length-a.length);
  if(fullMatches.length)return fullMatches[0];
  const rootMatches=paths.filter(p=>prompt.includes(p[0])).sort((a,b)=>a.length-b.length);
  return rootMatches.length?[rootMatches[0][0]]:null;
}
function recommendationScore(asset,prompt,topicPath){
  const c=imageClassification(asset);
  const path=normalizeTopicPath(c.topicPath);
  let score=path.reduce((sum,part)=>sum+(prompt.includes(part)?4:0),0);
  score+=(c.tags||[]).reduce((sum,tag)=>sum+(prompt.includes(tag)?3:0),0);
  if(c.eventName&&prompt.includes(c.eventName))score+=3;
  if(c.editionLabel&&prompt.includes(c.editionLabel))score+=3;
  if(c.summary&&prompt.includes(c.summary))score+=1;
  score+=topicPath.length===path.length?2:0;
  return score;
}

export function createApp(config,store){
 const app=express();app.disable('x-powered-by');
 if(config.trustProxy)app.set('trust proxy','loopback');
 const storage=config.storage||createLocalMaterialStorage(config.uploadDir);
 const materialStore=config.materialStore||createSqliteMaterialRepository(store);
 const modelSettings=createModelSettings(store,config);
 const visionAvailable=workspace=>{try{return visionReady(modelSettings.resolve(workspace));}catch{return false;}};
 const classifier=createMaterialClassificationQueue(config,materialStore,storage,store,workspace=>modelSettings.resolve(workspace));
 app.locals.classifier=classifier;
 const cookieName='studio_session',secure=config.origin?.startsWith('https:');
 const mail=createMailSettings(store,config);
 const auth=createAuth(store,config,(email,code)=>mail.send(email,code));
 const searchSettings=createSearchSettings(store,config);
 const wechat=createWechat({...config,storage},store,materialStore),inspiration=createInspiration(config,store,fetch,workspace=>searchSettings.resolve(workspace)),generating=new Set();
 app.locals.inspiration=inspiration;
 app.use((req,res,next)=>{res.set({'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'});next();});
 app.use('/api',(req,res,next)=>{
  res.set('Cache-Control','no-store');
  const allowed=[config.origin,'http://localhost:4173','http://127.0.0.1:4173'].filter(Boolean);
  if(req.headers.origin&&!allowed.includes(req.headers.origin))return res.status(403).json({error:'不允许的请求来源。'});
  const hostname=req.hostname;
  if(!['127.0.0.1','localhost',new URL(config.origin||'http://localhost').hostname].includes(hostname))return res.status(403).json({error:'不允许的访问主机。'});
  next();
 });
 app.use(express.json({limit:'1mb'}));
 app.use('/api',(req,res,next)=>{
  const token=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1);
  req.token=token;req.user=auth.resolve(token);next();
 });
 const setSession=(res,s)=>res.cookie(cookieName,s.token,{httpOnly:true,sameSite:'strict',secure,maxAge:7*86400000,path:'/'});
 const status=user=>{
  let model={},modelError=null;if(user){try{model=modelSettings.resolve(user.workspace);}catch(e){modelError=e.message;}}
  return {mode:config.mode,ai:modelReady(model),vision:visionReady(model),provider:model.provider||null,modelError,email:mail.read().configured,wechat:wechat.ready(user),search:user?searchSettings.read(user.workspace).configured:false,accountName:config.wechatName||'品牌公众号',model:model.aiModel||null};
 };
 app.get('/api/bootstrap',(req,res)=>res.json({user:req.user,services:status(req.user),sampleArticle,sampleMaterials,season:seasonAt()}));
 app.post('/api/auth/demo',(req,res)=>{auth.limit(`demo:${req.ip}`,30,600000);const s=auth.demo();setSession(res,s);res.json({email:s.email,workspace:s.workspace});});
 app.post('/api/auth/code',async(req,res)=>{if(!mail.read().configured)throw new AppError('邮件服务尚未配置，请先配置 SMTP。',503);res.json(await auth.send(req.body.email,req.ip));});
 app.post('/api/auth/verify',(req,res)=>{auth.limit(`verify-ip:${req.ip}`,60,600000);const s=auth.verify(req.body.email,req.body.code);setSession(res,s);res.json({email:s.email,workspace:s.workspace});});
 app.post('/api/auth/logout',(req,res)=>{auth.logout(req.token);res.clearCookie(cookieName,{httpOnly:true,sameSite:'strict',secure,path:'/'});res.json({ok:true});});
 const localAdmin=(req,res,next)=>{if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)||!['127.0.0.1','localhost'].includes(req.hostname)||req.headers.forwarded||req.headers['x-forwarded-for'])return res.status(403).json({error:'邮件服务只能在服务器本机配置。'});next();};
 app.get('/api/mail-settings',localAdmin,(req,res)=>res.json(mail.read()));
 app.put('/api/mail-settings',localAdmin,(req,res)=>{auth.limit(`mail-save:${req.ip}`,30,600000);res.json(mail.save(req.body));});
 app.post('/api/mail-settings/test',localAdmin,async(req,res)=>{auth.limit(`mail-test:${req.ip}`,5,600000);res.json(await mail.test());});
 app.use('/api',(req,res,next)=>{if(!req.user)return res.status(401).json({error:'请先登录。'});next();});
 mountModelSettingsRoutes(app,modelSettings,auth);
 app.get('/api/search-settings',(req,res)=>res.json(searchSettings.read(req.user.workspace)));
 app.put('/api/search-settings',(req,res)=>{auth.limit(`search-save:${req.user.workspace}`,30,600000);res.json(searchSettings.save(req.user.workspace,req.body));});
 app.delete('/api/search-settings',(req,res)=>res.json(searchSettings.clear(req.user.workspace)));
 app.post('/api/search-settings/test',async(req,res)=>{
  const workspace=req.user.workspace;auth.limit(`search-test:${workspace}`,5,600000);
  const key=searchSettings.resolve(workspace);await inspiration.search('中文网络热梗含义与出处',workspace,{force:true});
  searchSettings.verified(workspace,key);res.json(searchSettings.read(workspace));
 });
 app.get('/api/company-profile',(req,res)=>res.json(store.get('company','profile',req.user.workspace)||{}));
 app.put('/api/company-profile',async(req,res)=>{
  const profile=validateCompanyProfile(req.body,await materialStore.list(req.user.workspace));
  res.json(store.put('company','profile',req.user.workspace,profile));
 });
 app.get('/api/services',(req,res)=>res.json(status(req.user)));
 app.get('/api/materials',async(req,res)=>res.json((await materialStore.list(req.user.workspace)).map(x=>({...x,url:x.kind==='image'?`/api/materials/${x.id}/file`:undefined}))));
 app.get('/api/material-topics',async(req,res)=>{
  const workspace=req.user.workspace,groups=new Map();
  for(const asset of (await materialStore.list(workspace)).filter(a=>a.kind==='image')){
    const topicPath=normalizeTopicPath(imageClassification(asset).topicPath);if(!topicPath.length)continue;
    const key=topicKey(topicPath);let group=groups.get(key);
    if(!group){group={topicPath,years:new Set(),latestDate:null};groups.set(key,group);}
    const date=imageTimelineDate(asset),year=imageTimelineYear(asset);if(year)group.years.add(year);
    if(date&&(!group.latestDate||date>group.latestDate))group.latestDate=date;
  }
  res.json({topics:[...groups.values()].map(g=>({...g,years:[...g.years].sort((a,b)=>b.localeCompare(a))})).sort((a,b)=>a.topicPath.join('/').localeCompare(b.topicPath.join('/'),'zh-CN'))});
 });
 const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:20*1024*1024,files:1,fields:2}});
 const materialsFor=workspace=>materialStore.list(workspace);
 const isReferenced=(asset,workspace)=>store.list('draft',workspace).some(d=>[...articleImageIds(d),...(d.sources||[])].includes(asset.id))||[store.get('company','profile',workspace)?.logoAssetId,store.get('company','profile',workspace)?.qrAssetId].includes(asset.id);
 const assertCapacity=(assets,incomingSize,excludeId=null)=>{
  const remaining=assets.filter(asset=>asset.id!==excludeId);
  if(remaining.length>=200||remaining.reduce((sum,asset)=>sum+asset.size,0)+incomingSize>500*1024*1024)throw new AppError('当前工作空间素材容量已满，请删除不再使用的素材。',413);
 };
 const normalizeUploadedFile=file=>{
  const decoded=Buffer.from(file.originalname,'latin1').toString('utf8');if(!decoded.includes('\uFFFD'))file.originalname=decoded;
  file.originalname=file.originalname.replaceAll('\\','/').split('/').at(-1).replace(/[\u0000-\u001f\u007f]/g,'').slice(0,180)||'本地图片';
 };
 const processUploadedMaterial=async(req,sourceKey=null)=>{
  normalizeUploadedFile(req.file);
  const materialStorage=storage.forWorkspace?.(req.user.workspace)||storage;
  const asset=await ingestMaterial(req.file,materialStorage,String(req.body.description||''));
  if(sourceKey)asset.sourceKey=sourceKey;
  if(asset.kind==='image')asset.classification=waitingClassification(visionAvailable(req.user.workspace));
  return asset;
 };
 const persistMaterial=async(asset,workspace)=>{
  try{return await materialStore.put(asset.id,workspace,asset);}
  catch(error){await storage.remove(asset.filename).catch(()=>{});throw error;}
 };
 const publicAsset=asset=>({...asset,url:asset.kind==='image'?`/api/materials/${asset.id}/file`:undefined});
 app.post('/api/materials',upload.single('file'),async(req,res)=>{
  if(!req.file)throw new AppError('请选择素材文件。');
  auth.limit(`upload:${req.user.workspace}`,60,3600000);
  assertCapacity(await materialsFor(req.user.workspace),req.file.size);
  const asset=await processUploadedMaterial(req);
  await persistMaterial(asset,req.user.workspace);
  res.status(201).json(publicAsset(asset));
  classifier.enqueue(req.user.workspace,asset.id);
 });
 app.post('/api/materials/local-sync',upload.single('file'),async(req,res)=>{
  if(!req.file)throw new AppError('请选择本地图片。');
  if(String(req.body.workspaceId||'')!==req.user.workspace)throw new AppError('工作空间已切换，请重新扫描本地素材库。',409,'workspace_changed');
  const sourceKey=String(req.body.sourceKey||'');
  if(!/^[a-f0-9]{64}$/.test(sourceKey))throw new AppError('本地图片来源标识无效。',400);
  const ext=path.extname(req.file.originalname).toLowerCase();
  if(!['.jpg','.jpeg','.png','.webp'].includes(ext))throw new AppError('本地素材库只收录 JPG、PNG 和 WebP 图片。',415);
  auth.limit(`local-sync:${req.user.workspace}`,200,3600000);
  const workspace=req.user.workspace,current=await materialsFor(workspace),existing=current.find(asset=>asset.sourceKey===sourceKey);
  const contentHash=createHash('sha256').update(req.file.buffer).digest('hex');
  if(existing?.contentHash===contentHash)return res.json({status:'unchanged',asset:publicAsset(existing)});
  const duplicate=current.find(asset=>asset.contentHash===contentHash);
  if(duplicate)return res.json({status:'unchanged',asset:publicAsset(duplicate)});
  const referenced=existing?isReferenced(existing,workspace):false;
  assertCapacity(current,req.file.size,existing&&!referenced?existing.id:null);
  const asset=await processUploadedMaterial(req,sourceKey);
  let resultStatus='created';
  if(existing&&!referenced){
    const oldFilename=existing.filename;
    asset.id=existing.id;asset.createdAt=existing.createdAt;asset.updatedAt=new Date().toISOString();
    await persistMaterial(asset,workspace);
    if(oldFilename!==asset.filename)await storage.remove(oldFilename).catch(()=>{});
    resultStatus='updated';
  }else{
    if(existing){const {sourceKey:discarded,...historical}=existing;await materialStore.put(existing.id,workspace,historical);resultStatus='updated';}
    await persistMaterial(asset,workspace);
  }
  res.status(resultStatus==='created'?201:200).json({status:resultStatus,asset:publicAsset(asset)});
  classifier.enqueue(workspace,asset.id);
 });
 app.get('/api/materials/:id/file',async(req,res)=>{
  const a=await materialStore.get(req.params.id,req.user.workspace);if(!a)throw new AppError('素材不存在。',404);
  res.type(a.mime);res.set('Content-Disposition',`${a.kind==='image'?'inline':'attachment'}; filename*=UTF-8''${encodeURIComponent(a.name)}`);
  res.send(await storage.read(a.filename));
 });
 app.patch('/api/materials/:id',async(req,res)=>{
  const a=await materialStore.get(req.params.id,req.user.workspace);if(!a)throw new AppError('素材不存在。',404);
  const description=String(req.body.description??a.description).slice(0,12000),text=String(req.body.text??a.text).slice(0,120000);
  const kind=a.kind==='image'?'image':(['document','terminology'].includes(req.body.kind)?req.body.kind:a.kind);
  let capturedAt=a.capturedAt||null,capturedAtSource=a.capturedAtSource||null,classification=a.classification||{status:'pending',topicPath:[],tags:[]};
  if(req.body.capturedAt!==undefined){capturedAt=normalizeDate(req.body.capturedAt);capturedAtSource=capturedAt?(req.body.capturedAtSource==='exif'||req.body.capturedAtSource==='filename'?req.body.capturedAtSource:'manual'):null;}
  if(req.body.classification&&typeof req.body.classification==='object'){
    const patch=req.body.classification;
    classification={
      ...classification,
      summary:String(patch.summary??classification.summary??'').slice(0,1200),
      topicPath:normalizeTopicPath(patch.topicPath??classification.topicPath),
      tags:Array.isArray(patch.tags)?[...new Set(patch.tags.filter(x=>typeof x==='string').map(x=>x.trim().slice(0,48)).filter(Boolean))].slice(0,16):classification.tags||[],
      eventName:String(patch.eventName??classification.eventName??'').slice(0,120),
      editionLabel:String(patch.editionLabel??classification.editionLabel??'').trim().slice(0,80),
      eventDate:patch.eventDate===undefined?(classification.eventDate||null):normalizeDate(patch.eventDate),
      status:'confirmed',confidence:1,reviewReason:'已由用户确认。',
    };
  }
  res.json(await materialStore.put(a.id,req.user.workspace,{...a,description,text,kind,capturedAt,capturedAtSource,classification,status:(description.trim()||text.trim())?'ready':'needs-description'}));
 });
 app.post('/api/materials/:id/classify',async(req,res)=>{
  const a=await materialStore.get(req.params.id,req.user.workspace);if(!a||a.kind!=='image')throw new AppError('图片素材不存在。',404);
  if(!visionAvailable(req.user.workspace))throw new AppError('尚未配置视觉模型。',503);
  if(['queued','processing'].includes(a.classification?.status))return res.json(publicAsset(a));
  auth.limit(`classify:${req.user.workspace}`,20,3600000);
  const updated=await materialStore.put(a.id,req.user.workspace,{...a,classification:waitingClassification(true)});
  res.json(publicAsset(updated));
  classifier.enqueue(req.user.workspace,a.id);
 });
 app.post('/api/materials/:id/describe',async(req,res)=>{
  const a=await materialStore.get(req.params.id,req.user.workspace);if(!a||a.kind!=='image')throw new AppError('图片不存在。',404);
  auth.limit(`vision:${req.user.workspace}`,20,3600000);
  const snapshot=modelSettings.resolve(req.user.workspace);
  const description=await describeImage(snapshot,a,storage);res.json(await materialStore.put(a.id,req.user.workspace,{...a,description,status:'ready'}));
 });
 app.delete('/api/materials/:id',async(req,res)=>{
  if(generating.has(req.user.workspace))throw new AppError('文章生成中，请完成后再删除素材。',409);
  const a=await materialStore.get(req.params.id,req.user.workspace);if(!a)throw new AppError('素材不存在。',404);
  const referenced=isReferenced(a,req.user.workspace);
  if(referenced)throw new AppError('素材正在被草稿引用，请先删除相关草稿。',409);
  await materialStore.remove(a.id,req.user.workspace);await storage.remove(a.filename).catch(()=>{});res.json({ok:true});
 });
 app.post('/api/materials/recommend',async(req,res)=>{
  const workspace=req.user.workspace,prompt=String(req.body.prompt||'').trim().slice(0,6000);
  if(!prompt)throw new AppError('请先描述文章专题，再搜索配图。');
  auth.limit(`recommend:${workspace}`,60,3600000);
  const images=(await materialStore.list(workspace)).filter(a=>a.kind==='image'),topicPath=recommendationTopic(prompt,images);
  const wantsLatest=/本届|本次|今年|当前|最近|最新/.test(prompt),wantsPast=/往期|往届|上届|上一届|历届|以前|去年|回顾|旧照/.test(prompt);
  const scope=wantsLatest?'latest':wantsPast?'history':'any';
  if(!topicPath)return res.json({assets:[],scope,topicPath:null});
  let candidates=images.filter(a=>topicContains(a,topicPath));
  const dated=candidates.map(asset=>({asset,date:imageTimelineDate(asset),year:imageTimelineYear(asset)}));
  const latestYear=dated.reduce((latest,item)=>item.year&&item.year>latest?item.year:latest,'');
  if(scope!=='any')candidates=dated.filter(item=>item.year&&(scope==='latest'?item.year===latestYear:item.year<latestYear)).map(item=>item.asset);
  const ranked=candidates.map(asset=>({asset,score:recommendationScore(asset,prompt,topicPath)})).sort((a,b)=>b.score-a.score);
  let selected=[];
  if(scope==='history'){
    const groups=new Map();
    for(const item of ranked){const key=`${topicKey(imageClassification(item.asset).topicPath)}:${imageTimelineYear(item.asset)}`;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(item);}
    while(selected.length<4&&[...groups.values()].some(group=>group.length))for(const group of groups.values())if(group.length&&selected.length<4)selected.push(group.shift());
  }else selected=ranked.slice(0,4);
  res.json({assets:selected.map(({asset})=>({...asset,url:`/api/materials/${asset.id}/file`})),scope,topicPath});
 });
 app.post('/api/article-plan',async(req,res)=>{
  const workspace=req.user.workspace,prompt=String(req.body.prompt||'').trim();
  if(!prompt||prompt.length>6000)throw new AppError('请填写创作需求。',422);
  auth.limit(`article-plan:${workspace}`,30,3600000);
  const result=await retrieveArticleMaterials(modelSettings.resolve(workspace),prompt,await materialStore.list(workspace));
  const planId=randomUUID();
  store.put('article-plan',workspace,workspace,{planId,prompt,product:result.product,assetIds:result.assets.map(a=>a.id),createdAt:Date.now()});
  res.json({planId,product:result.product||'创作资料',assets:result.assets.map(publicAsset)});
 });
 app.get('/api/drafts',(req,res)=>res.json(store.list('draft',req.user.workspace)));
 app.post('/api/drafts/sample',(req,res)=>{
  if(config.mode!=='demo')throw new AppError('示例模式未开放。',404);
  const id=randomUUID(),draft={...sampleArticle,id,status:'local',createdAt:new Date().toISOString()};store.put('draft',id,req.user.workspace,draft);res.status(201).json(draft);
 });
 app.patch('/api/drafts/:id',async(req,res)=>{
  const workspace=req.user.workspace,d=store.get('draft',req.params.id,workspace);
  if(!d)throw new AppError('草稿不存在。',404);
  if(['syncing','uncertain'].includes(d.status))throw new AppError('请先核实微信同步结果，再编辑这篇文章。',409);
  if(req.body.revision!==(d.updatedAt||d.createdAt))throw new AppError('文章已发生变化，请重新打开最新草稿后编辑。',409);
  if(!Array.isArray(req.body.sections)||req.body.sections.length!==d.sections.length)throw new AppError('请保留原文章的章节结构。',422);
  const candidate={...d,title:req.body.title,digest:req.body.digest,sections:req.body.sections.map((s,i)=>({heading:s?.heading,text:s?.text,imageId:d.sections[i].imageId}))};
  const assets=[...(await materialStore.list(workspace)),...(config.mode==='demo'&&d.demo?sampleMaterials:[])];
  const content=parseArticle(candidate,assets);
  const copy=d.status==='synced',id=copy?randomUUID():d.id;
  const updatedAt=new Date(Math.max(Date.now(),Date.parse(d.updatedAt||d.createdAt)+1)).toISOString();
  const {mediaId,syncedAt,syncError,...metadata}=d;
  const saved=store.put('draft',id,workspace,{...metadata,...content,id,status:'local',updatedAt,risks:inspectArticle({...content,company:d.company}),...(copy?{parentId:d.id,createdAt:updatedAt}:{})});
  res.status(copy?201:200).json(saved);
 });
 app.delete('/api/drafts/:id',(req,res)=>{
  const d=store.get('draft',req.params.id,req.user.workspace);if(!d)throw new AppError('草稿不存在。',404);
  if(['syncing','uncertain'].includes(d.status))throw new AppError('同步中的草稿或结果待核实的草稿暂不能删除。',409);
  store.remove('draft',d.id,req.user.workspace);res.json({ok:true,message:'本地记录已删除；微信草稿不受影响。'});
 });
 app.get('/api/drafts/:id/export',async(req,res)=>{
  const d=store.get('draft',req.params.id,req.user.workspace);if(!d)throw new AppError('草稿不存在。',404);
  const urls={},embeds={};
  for(const id of articleImageIds(d)){
    const a=await materialStore.get(id,req.user.workspace);if(a?.kind==='image'){urls[id]=`https://local-export.invalid/${id}`;embeds[urls[id]]=`data:image/jpeg;base64,${(await storage.read(a.filename)).toString('base64')}`;}
  }
  let html=renderArticle(d,urls);for(const [url,data]of Object.entries(embeds))html=html.replaceAll(url,data);
  res.type('html');res.set('Content-Disposition',`attachment; filename*=UTF-8''${encodeURIComponent(d.title)}.html`);
  res.send(`<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(d.title)}</title><body style="max-width:720px;margin:40px auto;padding:16px;font-family:sans-serif"><h1>${escapeHtml(d.title)}</h1><p>${escapeHtml(d.digest)}</p>${d.demo?'<p>流程演示文章，请勿直接用作真实宣传内容。</p>':''}${html}</body></html>`);
 });
 const sync=async(user,id)=>{
  if(!wechat.ready(user))throw new AppError('当前工作空间尚未连接公众号，请在设置中查看接入要求。',503,'not_configured');
  const draft=store.get('draft',id,user.workspace);return syncDraft(store,user.workspace,id,onSend=>wechat.publish(user,draft,onSend));
 };
 app.post('/api/drafts/:id/sync',async(req,res)=>res.json(await sync(req.user,req.params.id)));
 app.post('/api/generate',async(req,res)=>{
  const {workspace}=req.user,prompt=String(req.body.prompt||'').trim(),demo=req.body.demo===true;
  const snapshot=demo?null:modelSettings.resolve(workspace);
  if(!prompt||prompt.length>6000)throw new AppError('请填写 1–6000 字的创作需求。');
  if(demo&&config.mode!=='demo')throw new AppError('正式模式不支持演示生成。',403);
  if(generating.has(workspace))throw new AppError('当前有文章正在生成，请稍候。',409);
  const ids=Array.isArray(req.body.assetIds)?[...new Set(req.body.assetIds)]:[];
  if(ids.length>20)throw new AppError('每篇文章最多选择 20 份素材。');
  let assets=await Promise.all(ids.map(async id=>await materialStore.get(id,workspace)||(demo?sampleMaterials.find(x=>x.id===id):null)));
  if(assets.some(a=>!a))throw new AppError('部分素材不存在或无权使用，请重新选择。',404);
  const previous=req.body.previousId?store.get('draft',req.body.previousId,workspace):null;
  if(req.body.previousId&&!previous)throw new AppError('原文章不存在。',404);
  auth.limit(`generate:${workspace}`,30,3600000);generating.add(workspace);
  try{
    let product='';
    const reviewed=req.body.planId?store.get('article-plan',workspace,workspace):null;
    if(req.body.planId&&(!reviewed||reviewed.planId!==req.body.planId||reviewed.prompt!==prompt||Date.now()-reviewed.createdAt>30*60*1000))throw new AppError('资料建议已过期或需求已变化，请重新发送检索。',409,'plan_expired');
    if(reviewed)product=reviewed.product;
    if(!demo&&!reviewed){
     const retrieval=await retrieveArticleMaterials(snapshot,prompt,await materialStore.list(workspace));
     product=retrieval.product;
     assets=[...new Map([...retrieval.assets,...assets].map(a=>[a.id,a])).values()];
    }
    const company=store.get('company','profile',workspace)||{};
    for(const assetId of [company.logoAssetId,company.qrAssetId].filter(Boolean)){
     const asset=await materialStore.get(assetId,workspace);
     if(!asset||asset.kind!=='image')throw new AppError('公司 Logo 或二维码已不存在，请在设置中重新选择。',422);
     if(!assets.some(a=>a.id===assetId))assets.push(asset);
    }
    const trends=req.body.useMemes&&!demo?await inspiration.search(prompt,workspace):{items:[],fetchedAt:null};
    const generated=demo?demoArticle(prompt,assets,previous):await generateArticle(snapshot,{prompt,assets,previous,company,season:req.body.useTrends?seasonAt():null,trends:trends.items});
    if(!demo&&!assets.some(a=>a.kind==='document'||a.kind==='terminology')&&/推广|产品|保温杯|新品|规格/.test(prompt))generated.missingFacts=[...new Set([...generated.missingFacts,'缺少已核实的产品说明，请补充产品规格及宣传依据。'])];
    const id=randomUUID();let draft=store.put('draft',id,workspace,{...generated,company,product,webResearch:req.body.useMemes?{items:trends.items,fetchedAt:trends.fetchedAt,status:demo?'demo':trends.items.length?'searched':'empty'}:null,id,prompt,demo,status:'local',risks:inspectArticle({...generated,company}),sourceSnapshots:assets.map(a=>({id:a.id,name:a.name,text:a.text?.slice(0,12000)||'',description:a.description||'',classification:a.classification,capturedAt:a.capturedAt})),createdAt:new Date().toISOString(),parentId:previous?.id||null});
    if(req.body.autoSync&&!demo){try{draft=await sync(req.user,id);}catch(error){draft={...store.get('draft',id,workspace),syncError:error.message};store.put('draft',id,workspace,draft);}}
    res.status(201).json(draft);
  }finally{generating.delete(workspace);}
 });
 app.get('/api/inspiration',(req,res)=>res.json({season:seasonAt(),trends:inspiration.status(req.user.workspace)}));
 app.post('/api/inspiration/refresh',async(req,res)=>{auth.limit(`search:${req.user.workspace}`,10,3600000);const result=await inspiration.refreshFor(req.user.workspace);res.json({season:seasonAt(),trends:{...result,configured:true,stale:false}});});
 app.use('/api',(req,res)=>res.status(404).json({error:'接口不存在。'}));
 if(config.clientDir){app.use(express.static(config.clientDir));app.get('/{*path}',(req,res)=>res.sendFile(path.join(config.clientDir,'index.html')));}
 app.use((err,req,res,next)=>{
  if(res.headersSent)return next(err);
  const status=err instanceof AppError?err.status:err.code==='LIMIT_FILE_SIZE'?413:err.type==='entity.too.large'?413:500;
  res.status(status).json({error:err instanceof AppError?err.message:err.code==='LIMIT_FILE_SIZE'?'文件不能超过 20 MB。':'操作未完成，请重试或检查服务配置。',code:err.code||'server_error'});
 });
 return app;
}
