import {withLibraryOwnerWechat} from './libraryOwnerWechat.mjs';
import { createLibraryDraftStore } from './libraryDrafts.mjs';
import {createGenerationJobs} from './generation-jobs.mjs';
import {mountGenerationRoutes} from './generation-routes.mjs';
import {articleProgress} from '../shared/article-progress.mjs';
import { createWechatConnections } from './wechat-connections.mjs';
import { mountWechatConnectionRoutes,wechatRequestUser } from './wechat-connection-routes.mjs';
import { createTemplates } from './templates.mjs';
import { mountTemplateRoutes } from './template-routes.mjs';
import { createWechatSettings } from './wechat-settings.mjs';
import express from 'express';
import multer from 'multer';
import { createMailSettings } from './mail-settings.mjs';
import { createReminders } from './reminders.mjs';
import { randomUUID,createHash } from 'node:crypto';
import path from 'node:path';
import { AppError,inspectArticle,renderArticle,escapeHtml,parseArticle } from './domain.mjs';
import { createAuth } from './auth.mjs';
import { createMaterialLibraries } from './materialLibraries.mjs';
import { ingestMaterial,describeImage } from './materials.mjs';
import { createMaterialClassificationQueue,waitingClassification } from './materialClassificationQueue.mjs';
import { topicFromRelativePath,applyFolderTopic } from './folderTopics.mjs';
import { createLocalMaterialStorage } from './materialStorage.mjs';
import { createSqliteMaterialRepository } from './materialRepository.mjs';
import { modelReady,visionReady,generateArticle } from './providers.mjs';
import { createWechat,syncDraft } from './wechat.mjs';
import { createInspiration,seasonAt } from './inspiration.mjs';
import { sampleArticle,sampleMaterials,demoArticle } from './sample.mjs';
import { createModelSettings } from './model-settings.mjs';
import { mountModelSettingsRoutes } from './model-settings-routes.mjs';
import { recommendStoredImages,enrichStoredImages } from './imageRecommendations.mjs';
import { reviewArticleImages } from './articleVision.mjs';
import { placeArticleImages } from './articleImageLayout.mjs';
import { smartSearchMaterials } from './materialSearch.mjs';
import { imageQuantity } from '../src/imageSelection.js';
import { mountArticleImageReplacement } from './articleImageReplacement.mjs';
import { mountArticleOnlineImageRoutes,createLibraryLock } from './articleOnlineImageRoutes.mjs';
import { attachArticleBrandLogo,isArticleBrandLogoAsset } from './articleBrandLogo.mjs';

const normalizeTopicPath=value=>Array.isArray(value)
  ? value.filter(x=>typeof x==='string').map(x=>x.normalize('NFC').trim().slice(0,80)).filter(Boolean).slice(0,4)
  : [];
const normalizeDate=value=>{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
  const [year,month,day]=value.split('-').map(Number),date=new Date(Date.UTC(year,month-1,day));
  return date.getUTCFullYear()===year&&date.getUTCMonth()+1===month&&date.getUTCDate()===day?value:null;
};
const topicKey=topicPath=>JSON.stringify(normalizeTopicPath(topicPath));
const manualBranding=input=>{
 if(!input||typeof input!=='object'||Array.isArray(input)||!['logo','product','other'].includes(input.role))throw new AppError('请选择有效的图片用途。',422);
 const name=typeof input.name==='string'?input.name.normalize('NFKC').trim():'';
 if(name.length>80||/[\u0000-\u001f\u007f]/.test(name)||input.role==='logo'&&!name)throw new AppError('品牌 Logo 需要填写 1 至 80 字的品牌名称。',422);
 const aliases=input.aliases===undefined?[]:input.aliases;
 if(!Array.isArray(aliases)||aliases.length>8||aliases.some(a=>typeof a!=='string'||a.trim().length>80||/[\u0000-\u001f\u007f]/.test(a)))throw new AppError('品牌别名最多填写 8 个，每个不超过 80 字。',422);
 return {role:input.role,name:input.role==='other'?'':name,aliases:input.role==='other'?[]:[...new Set(aliases.map(a=>a.normalize('NFKC').trim()).filter(Boolean))],confidence:1,source:'manual'};
};
const imageClassification=asset=>asset.classification||{};
const imageTimelineDate=asset=>asset.capturedAt||null;
const imageTimelineYear=asset=>imageTimelineDate(asset)?.slice(0,4)||'';
const topicContains=(asset,topicPath)=>{
  const path=normalizeTopicPath(imageClassification(asset).topicPath);
  return topicPath.every((part,index)=>path[index]===part);
};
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
 const fingerprintCache=new Map();
 const withMaterialLock=createLibraryLock();
 const materialStore=config.materialStore||createSqliteMaterialRepository(store);
 const modelSettings=createModelSettings(store,config);
 const libraries=createMaterialLibraries(store);
 store=createLibraryDraftStore(store,libraries);
 const materialModel=libraryId=>modelSettings.resolve(libraries.ownerWorkspace(libraryId));
 const visionAvailable=libraryId=>{try{return visionReady(materialModel(libraryId));}catch{return false;}};
 const classifier=createMaterialClassificationQueue(config,materialStore,storage,store,materialModel);
 const templates=createTemplates({store,modelFor:workspace=>modelSettings.resolve(workspace)});
 app.locals.classifier=classifier;
 const cookieName='studio_session',secure=config.origin?.startsWith('https:');
 const mail=config.mail||createMailSettings(store,config);
 const auth=createAuth(store,config,(email,code)=>mail.send(email,code));
 const wechatSettings=createWechatSettings(store,config);
 const connections=withLibraryOwnerWechat(createWechatConnections(store,libraries,wechatSettings),{store,libraries,personal:wechatSettings});
 const connectionFor=(user,draft)=>connections.resolve(user,draft===undefined?connections.current(user):connections.targetForDraft(user,draft));
 const wechat=createWechat({...config,storage,wechatSettings,connectionFor},store,materialStore),inspiration=createInspiration(config,store),generating=new Set();
 const generationJobs=createGenerationJobs({locks:generating,lookupCompleted:(user,id)=>{const draft=store.list('draft',user.workspace).find(d=>d.generationId===id);return draft?{draft,fingerprint:draft.generationFingerprint}:null;}});
 app.locals.generationJobs=generationJobs;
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
 app.use(express.urlencoded({extended:false,limit:'8kb'}));
 app.use('/api',(req,res,next)=>{
  const token=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1);
  req.token=token;req.user=auth.resolve(token);
  if(req.user)req.user.materialWorkspace=libraries.active(req.user);
  next();
 });
 const setSession=(res,s)=>res.cookie(cookieName,s.token,{httpOnly:true,sameSite:'strict',secure,maxAge:7*86400000,path:'/'});
 const status=user=>{
  const wechatTarget=user?connections.read(user):null;
  let model={},modelError=null;if(user){try{model=modelSettings.resolve(user.workspace);}catch(e){modelError=e.message;}}
  return {mode:config.mode,origin:config.origin,ai:modelReady(model),vision:user?visionAvailable(user.materialWorkspace):false,provider:model.provider||null,modelError,email:mail.read().configured,wechat:wechat.ready(user),search:Boolean(config.tavilyKey),accountName:(user?connections.read(user).name:'')||'品牌公众号',wechatScope:user?connections.read(user).scope:null,wechatConnectionId:user?connections.read(user).connectionId:null,wechatTarget:wechatTarget?{...wechatTarget,shared:!wechatTarget.canManage,accountName:wechatTarget.name}:null,model:model.aiModel||null};
 };
 app.get('/api/bootstrap',(req,res)=>res.json({user:req.user,libraries:req.user?libraries.list(req.user):null,services:status(req.user),sampleArticle,sampleMaterials,season:seasonAt()}));
 app.post('/api/auth/demo',(req,res)=>{auth.limit(`demo:${req.ip}`,30,600000);const s=auth.demo();setSession(res,s);res.json({email:s.email,workspace:s.workspace});});
 app.post('/api/auth/code',async(req,res)=>{if(!mail.read().configured)throw new AppError('邮件服务尚未配置，请先配置 SMTP。',503);res.json(await auth.send(req.body.email,req.ip));});
 app.post('/api/auth/verify',(req,res)=>{auth.limit(`verify-ip:${req.ip}`,60,600000);const s=auth.verify(req.body.email,req.body.code);generationJobs.stopSession(req.token);auth.logout(req.token);setSession(res,s);res.json({email:s.email,workspace:s.workspace});});
 app.post('/api/auth/logout',(req,res)=>{generationJobs.stopSession(req.token);auth.logout(req.token);res.clearCookie(cookieName,{httpOnly:true,sameSite:'strict',secure,path:'/'});res.json({ok:true});});
 const localAdmin=(req,res,next)=>{if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)||!['127.0.0.1','localhost'].includes(req.hostname)||req.headers.forwarded||req.headers['x-forwarded-for'])return res.status(403).json({error:'邮件服务只能在服务器本机配置。'});next();};
 app.get('/api/mail-settings',localAdmin,(req,res)=>res.json(mail.read()));
 app.put('/api/mail-settings',localAdmin,(req,res)=>{auth.limit(`mail-save:${req.ip}`,30,600000);res.json(mail.save(req.body));});
 app.post('/api/mail-settings/test',localAdmin,async(req,res)=>{auth.limit(`mail-test:${req.ip}`,5,600000);res.json(await mail.test());});
 app.use('/api',(req,res,next)=>{if(!req.user)return res.status(401).json({error:'请先登录。'});next();});
 app.get('/api/material-libraries',(req,res)=>res.json(libraries.list(req.user)));
 app.post('/api/material-libraries',(req,res)=>res.status(201).json(libraries.create(req.user,req.body.name)));
 app.post('/api/material-libraries/join',(req,res)=>{auth.limit(`library-join:${req.user.email}`,10,3600000);res.json(libraries.join(req.user,req.body.code));});
 app.post('/api/material-libraries/:id/activate',(req,res)=>res.json(libraries.choose(req.user,req.params.id)));
 app.post('/api/material-libraries/:id/invites',(req,res)=>{auth.limit(`library-invite:${req.user.email}`,20,3600000);res.status(201).json(libraries.invite(req.user,req.params.id));});
 mountModelSettingsRoutes(app,modelSettings,auth);
 mountTemplateRoutes(app,templates,auth);
 app.get('/api/wechat-settings',(req,res)=>res.json(wechatSettings.read(req.user)));
 app.put('/api/wechat-settings',(req,res)=>{auth.limit(`wechat-save:${req.user.workspace}`,30,600000);res.json(connections.savePersonal(req.user,req.body));});
 const wechatTesting=new Set();
 app.post('/api/wechat-settings/test',async(req,res)=>{
  const user=req.user,revision=req.body.revision;
  if(wechatSettings.read(user).revision!==revision)throw new AppError('公众号配置已更新，请刷新后重试。',409);
  if(wechatTesting.has(user.workspace))throw new AppError('正在测试公众号连接，请稍候。',409);
  if(!wechatSettings.read(user).configured)throw new AppError('请先保存公众号配置。',422);
  auth.limit(`wechat-test:${user.workspace}`,5,600000);wechatTesting.add(user.workspace);
  try{let result;try{await wechat.test(user,{wechatTarget:connections.personalTarget(user)});result={ok:true,message:'已连接微信，草稿接口权限检查通过。',at:new Date().toISOString()};}catch(e){result={ok:false,message:e instanceof AppError?e.message:'连接未完成，请检查网络后重试。',at:new Date().toISOString()};}res.json(wechatSettings.recordTest(user,revision,result));}finally{wechatTesting.delete(user.workspace);}
 });
 mountWechatConnectionRoutes(app,{connections,store,auth,wechat,libraries});
 app.get('/api/services',(req,res)=>{const user=wechatRequestUser(req,libraries);res.json({...status(user),workspaceId:user.workspace,libraryId:user.materialWorkspace,contextLibraryId:user.materialWorkspace});});
 app.get('/api/materials',async(req,res)=>res.json((await materialStore.list(req.user.materialWorkspace)).map(x=>({...x,url:x.kind==='image'?`/api/materials/${x.id}/file`:undefined}))));
 app.get('/api/material-topics',async(req,res)=>{
  const workspace=req.user.materialWorkspace,groups=new Map();
  for(const asset of (await materialStore.list(workspace)).filter(a=>a.kind==='image'||a.kind==='document')){
    const topicPath=normalizeTopicPath(imageClassification(asset).topicPath);if(!topicPath.length)continue;
    const key=topicKey(topicPath);let group=groups.get(key);
    if(!group){group={topicPath,years:new Set(),latestDate:null};groups.set(key,group);}
    const date=imageTimelineDate(asset),year=imageTimelineYear(asset);if(year)group.years.add(year);
    if(date&&(!group.latestDate||date>group.latestDate))group.latestDate=date;
  }
  res.json({topics:[...groups.values()].map(g=>({...g,years:[...g.years].sort((a,b)=>b.localeCompare(a))})).sort((a,b)=>a.topicPath.join('/').localeCompare(b.topicPath.join('/'),'zh-CN'))});
 });
 const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:20*1024*1024,files:1,fields:3}});
 const materialsFor=workspace=>materialStore.list(workspace);
 const isReferenced=(asset,libraryId)=>store.db.prepare("SELECT workspace,data FROM records WHERE kind='draft'").all().some(row=>{
  const d=JSON.parse(row.data);
  return (d.materialWorkspace||row.workspace)===libraryId&&[d.coverAssetId,d.brandLogo?.assetId,...(d.sources||[]),...(d.sections||[]).map(s=>s.imageId)].includes(asset.id);
 });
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
  const folderTopic=topicFromRelativePath(req.body.relativePath,req.file.originalname);
  const materialStorage=storage.forWorkspace?.(req.user.materialWorkspace)||storage;
  const asset=await ingestMaterial(req.file,materialStorage,String(req.body.description||''));
  if(sourceKey)asset.sourceKey=sourceKey;
  if(asset.kind==='image'){
   asset.classification=applyFolderTopic(waitingClassification(visionAvailable(req.user.materialWorkspace)),folderTopic);
  }else if(asset.kind==='document'&&folderTopic.length){
   asset.classification={status:'confirmed',topicPath:folderTopic,folderTopicPath:folderTopic,topicSource:'folder',tags:[],reviewReason:'已按文件夹名整理文档专题。'};
  }
  return asset;
 };
 const persistMaterial=async(asset,workspace)=>{
  try{return await materialStore.put(asset.id,workspace,asset);}
  catch(error){await storage.remove(asset.filename).catch(()=>{});throw error;}
 };
 const publicAsset=asset=>({...asset,url:asset.kind==='image'?`/api/materials/${asset.id}/file`:undefined});
 app.post('/api/materials',upload.single('file'),async(req,res)=>{
  if(!req.file)throw new AppError('请选择素材文件。');
  auth.limit(`upload:${req.user.materialWorkspace}`,220,3600000);
  return withMaterialLock(req.user.materialWorkspace,async()=>{
  assertCapacity(await materialsFor(req.user.materialWorkspace),req.file.size);
  const asset=await processUploadedMaterial(req);
  await persistMaterial(asset,req.user.materialWorkspace);
  res.status(201).json(publicAsset(asset));
  classifier.enqueue(req.user.materialWorkspace,asset.id);
  });
 });
 app.post('/api/materials/local-sync',upload.single('file'),async(req,res)=>{
  if(!req.file)throw new AppError('请选择本地图片。');
  if(String(req.body.workspaceId||'')!==req.user.materialWorkspace)throw new AppError('工作空间已切换，请重新扫描本地素材库。',409,'workspace_changed');
  const sourceKey=String(req.body.sourceKey||'');
  if(!/^[a-f0-9]{64}$/.test(sourceKey))throw new AppError('本地图片来源标识无效。',400);
  const ext=path.extname(req.file.originalname).toLowerCase();
  if(!['.jpg','.jpeg','.png','.webp'].includes(ext))throw new AppError('本地素材库只收录 JPG、PNG 和 WebP 图片。',415);
  auth.limit(`local-sync:${req.user.materialWorkspace}`,220,3600000);
  return withMaterialLock(req.user.materialWorkspace,async()=>{
  const workspace=req.user.materialWorkspace,current=await materialsFor(workspace),existing=current.find(asset=>asset.sourceKey===sourceKey);
  const contentHash=createHash('sha256').update(req.file.buffer).digest('hex');
  if(existing?.contentHash===contentHash)return res.json({status:'unchanged',asset:publicAsset(existing)});
  const duplicate=current.find(asset=>asset.contentHash===contentHash);
  if(duplicate)return res.json({status:'unchanged',asset:publicAsset(duplicate)});
  const referenced=existing?isReferenced(existing,workspace):false;
  assertCapacity(current,req.file.size,existing&&!referenced?existing.id:null);
  const asset=await processUploadedMaterial(req,sourceKey);
  if(existing?.classification?.branding?.source==='manual')asset.classification={...asset.classification,branding:existing.classification.branding};
  let resultStatus='created';
  if(existing&&!referenced){
    const oldFilename=existing.filename;
    if(existing.classification?.topicSource==='manual')asset.classification={
     ...asset.classification,
     topicPath:normalizeTopicPath(existing.classification.topicPath),
     topicSource:'manual',
     reviewReason:'保留之前手动修改的专题；AI 正在核对更新后的图片。',
    };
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
 });
 app.get('/api/materials/:id/file',async(req,res)=>{
  const a=await materialStore.get(req.params.id,req.user.materialWorkspace);if(!a)throw new AppError('素材不存在。',404);
  res.type(a.mime);res.set('Content-Disposition',`${a.kind==='image'?'inline':'attachment'}; filename*=UTF-8''${encodeURIComponent(a.name)}`);
  res.send(await storage.read(a.filename));
 });
 app.patch('/api/materials/:id',async(req,res)=>{
  const a=await materialStore.get(req.params.id,req.user.materialWorkspace);if(!a)throw new AppError('素材不存在。',404);
  const description=String(req.body.description??a.description).slice(0,12000),text=String(req.body.text??a.text).slice(0,120000);
  const kind=a.kind==='image'?'image':(['document','terminology'].includes(req.body.kind)?req.body.kind:a.kind);
  let capturedAt=a.capturedAt||null,capturedAtSource=a.capturedAtSource||null,classification=a.classification||{status:'pending',topicPath:[],tags:[]};
  if(req.body.capturedAt!==undefined){capturedAt=normalizeDate(req.body.capturedAt);capturedAtSource=capturedAt?(req.body.capturedAtSource==='exif'||req.body.capturedAtSource==='filename'?req.body.capturedAtSource:'manual'):null;}
  if(req.body.classification&&typeof req.body.classification==='object'){
    const patch=req.body.classification;
    const nextTopicPath=normalizeTopicPath(patch.topicPath??classification.topicPath);
    const topicChanged=JSON.stringify(nextTopicPath)!==JSON.stringify(normalizeTopicPath(classification.topicPath));
    const aiRunning=['queued','processing'].includes(classification.status);
    classification={
      ...classification,
      summary:String(patch.summary??classification.summary??'').slice(0,1200),
      topicPath:nextTopicPath,
      tags:Array.isArray(patch.tags)?[...new Set(patch.tags.filter(x=>typeof x==='string').map(x=>x.trim().slice(0,48)).filter(Boolean))].slice(0,16):classification.tags||[],
      eventName:String(patch.eventName??classification.eventName??'').slice(0,120),
      editionLabel:String(patch.editionLabel??classification.editionLabel??'').trim().slice(0,80),
      eventDate:patch.eventDate===undefined?(classification.eventDate||null):normalizeDate(patch.eventDate),
      ...(patch.branding===undefined?{}:{branding:manualBranding(patch.branding)}),
      status:aiRunning?classification.status:'confirmed',
      confidence:aiRunning?classification.confidence:1,
      topicSource:topicChanged||!aiRunning&&nextTopicPath.length?'manual':classification.topicSource||null,
      reviewReason:aiRunning?'已保存修改，AI 仍在后台核对图片。':'已由用户确认。',
    };
  }
  res.json(await materialStore.put(a.id,req.user.materialWorkspace,{...a,description,text,kind,capturedAt,capturedAtSource,classification,status:(description.trim()||text.trim())?'ready':'needs-description'}));
 });
 app.post('/api/materials/:id/classify',async(req,res)=>{
  const a=await materialStore.get(req.params.id,req.user.materialWorkspace);if(!a||a.kind!=='image')throw new AppError('图片素材不存在。',404);
  if(!visionAvailable(req.user.materialWorkspace))throw new AppError('尚未配置视觉模型。',503);
  if(['queued','processing'].includes(a.classification?.status))return res.json(publicAsset(a));
  auth.limit(`classify:${req.user.materialWorkspace}`,20,3600000);
  const selectedTopic=['folder','manual'].includes(a.classification?.topicSource)?a.classification.topicPath||[]:[];
  const updated=await materialStore.put(a.id,req.user.materialWorkspace,{...a,classification:{...waitingClassification(true),topicPath:selectedTopic,folderTopicPath:a.classification?.folderTopicPath||[],topicSource:a.classification?.topicSource||null,...(a.classification?.branding?.source==='manual'?{branding:a.classification.branding}:{})}});
  res.json(publicAsset(updated));
  classifier.enqueue(req.user.materialWorkspace,a.id);
 });
 app.post('/api/materials/:id/describe',async(req,res)=>{
  const a=await materialStore.get(req.params.id,req.user.materialWorkspace);if(!a||a.kind!=='image')throw new AppError('图片不存在。',404);
  auth.limit(`vision:${req.user.materialWorkspace}`,20,3600000);
  const snapshot=materialModel(req.user.materialWorkspace);
  const description=await describeImage(snapshot,a,storage);res.json(await materialStore.put(a.id,req.user.materialWorkspace,{...a,description,status:'ready'}));
 });
 app.delete('/api/materials/:id',async(req,res)=>{
  if(generating.has(req.user.workspace))throw new AppError('文章生成中，请完成后再删除素材。',409);
  const a=await materialStore.get(req.params.id,req.user.materialWorkspace);if(!a)throw new AppError('素材不存在。',404);
  const referenced=isReferenced(a,req.user.materialWorkspace);
  if(referenced)throw new AppError('素材正在被草稿引用，请先删除相关草稿。',409);
  await materialStore.remove(a.id,req.user.materialWorkspace);await storage.remove(a.filename).catch(()=>{});res.json({ok:true});
 });
 app.post('/api/materials/recommend',async(req,res)=>{
  const workspace=req.user.materialWorkspace,prompt=String(req.body.prompt||'').trim().slice(0,6000);
  if(!prompt)throw new AppError('请先描述文章专题，再搜索配图。');
  auth.limit(`recommend:${workspace}`,60,3600000);
  const {assets,scope,topicPath,targetCount}=await recommendStoredImages(prompt,await materialStore.list(workspace),storage,fingerprintCache);
  res.json({assets:assets.map(publicAsset),scope,topicPath,targetCount});
 });
 app.post('/api/materials/search',async(req,res)=>{
  const query=String(req.body.query||'').trim();
  if(!query||query.length>500)throw new AppError('请输入 1–500 字的搜索描述。');
  auth.limit(`material-search:${req.user.workspace}`,30,3600000);
  const model=modelSettings.resolve(req.user.workspace);
  if(!modelReady(model))throw new AppError('AI 搜索需要已连接的写作模型；现在可以直接使用模糊搜索。',503);
  const result=await smartSearchMaterials(model,query,await materialStore.list(req.user.materialWorkspace));
  res.json({...result,assets:result.assets.map(publicAsset)});
 });
 app.get('/api/drafts',(req,res)=>res.json(store.list('draft',req.user.workspace)));
 mountArticleImageReplacement(app,{store,materialStore,storage,libraries,config,cache:fingerprintCache,publicAsset});
 const onlineImages=mountArticleOnlineImageRoutes(app,{store,materialStore,storage,libraries,auth,config,cache:fingerprintCache,publicAsset,classifier,visionAvailable,assertCapacity,withMaterialLock});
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
  const assetLibrary=d.materialWorkspace||workspace;
  if(!libraries.member(req.user.email,assetLibrary)&&assetLibrary!==workspace)throw new AppError('你已无法访问这篇草稿使用的素材库。',403);
  const assets=[...(await materialStore.list(assetLibrary)),...(config.mode==='demo'&&d.demo?sampleMaterials:[])];
  const content=parseArticle(candidate,assets);
  const copy=d.status==='synced',id=copy?randomUUID():d.id;
  const updatedAt=new Date(Math.max(Date.now(),Date.parse(d.updatedAt||d.createdAt)+1)).toISOString();
  const {mediaId,syncedAt,syncError,...metadata}=d;
  const latestSharedDraft=store.get('draft',d.id,workspace);if(!latestSharedDraft)throw new AppError('草稿不存在。',404);if((latestSharedDraft.updatedAt||latestSharedDraft.createdAt)!==(d.updatedAt||d.createdAt)||latestSharedDraft.status!==d.status)throw new AppError('文章已发生变化，请重新打开最新草稿后编辑。',409);
  const saved=store.put('draft',id,workspace,{...metadata,...content,id,status:'local',updatedAt,risks:inspectArticle(content),...(copy?{parentId:d.id,createdAt:updatedAt}:{})});
  res.status(copy?201:200).json(saved);
 });
 app.delete('/api/drafts/:id',(req,res)=>{
  const d=store.get('draft',req.params.id,req.user.workspace);if(!d)throw new AppError('草稿不存在。',404);
  if(['syncing','uncertain'].includes(d.status))throw new AppError('同步中的草稿或结果待核实的草稿暂不能删除。',409);
  store.remove('draft',d.id,req.user.workspace);res.json({ok:true,message:'本地记录已删除；微信草稿不受影响。'});
 });
 app.get('/api/drafts/:id/export',async(req,res)=>{
 const mayExport=store.captureDraftAccess?.(req.params.id,req.user.workspace);
  const d=store.get('draft',req.params.id,req.user.workspace);if(!d)throw new AppError('草稿不存在。',404);
  const urls={},embeds={},exportImages=[],buffers=new Map();
  for(const id of new Set([d.coverAssetId,...d.sections.map(s=>s.imageId),d.brandLogo?.assetId].filter(Boolean))){
    const assetLibrary=d.materialWorkspace||req.user.workspace;
    if(!libraries.member(req.user.email,assetLibrary)&&assetLibrary!==req.user.workspace)throw new AppError('你已无法访问这篇草稿使用的素材库。',403);
    const a=await materialStore.get(id,assetLibrary);if(a?.kind==='image'){const bytes=await storage.read(a.filename);buffers.set(a.filename,bytes);exportImages.push(a);urls[id]=`https://local-export.invalid/${id}`;embeds[urls[id]]=`data:image/jpeg;base64,${bytes.toString('base64')}`;}
  }
  const exportDraft={...d,sections:d.sections.map(s=>({...s}))};
  placeArticleImages(exportDraft,await enrichStoredImages(exportImages,{read:async filename=>buffers.get(filename)},fingerprintCache),{fillMissing:false});
  if(mayExport?!mayExport():!store.get('draft',d.id,req.user.workspace))throw new AppError('素材库权限已变化，请重新打开草稿。',403);
  let html=renderArticle(exportDraft,urls);for(const [url,data]of Object.entries(embeds))html=html.replaceAll(url,data);
  res.type('html');res.set('Content-Disposition',`attachment; filename*=UTF-8''${encodeURIComponent(d.title)}.html`);
  res.send(`<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(d.title)}</title><body style="max-width:720px;margin:40px auto;padding:16px;font-family:sans-serif"><h1>${escapeHtml(d.title)}</h1>${d.templateSnapshot?'':`<p>${escapeHtml(d.digest)}</p>`}${d.demo?'<p>流程演示文章，请勿直接用作真实宣传内容。</p>':''}${html}</body></html>`);
 });
 app.get('/api/drafts/:id/brand-logo',async(req,res)=>{
  const resolve=()=>{
   const account=auth.resolve(req.token);if(!account||account.workspace!==req.user.workspace)throw new AppError('请重新登录后查看。',401);
   const draft=store.get('draft',req.params.id,account.workspace);if(!draft?.brandLogo?.assetId)throw new AppError('品牌标识不存在。',404);
   const library=draft.materialWorkspace||account.workspace;
   if(library!==account.workspace&&!libraries.member(account.email,library))throw new AppError('你已无法访问这篇草稿使用的素材库。',403);
   return {draft,library};
  };
  const context=resolve(),asset=await materialStore.get(context.draft.brandLogo.assetId,context.library);
  if(asset?.kind!=='image')throw new AppError('品牌标识素材不存在。',404);
  const bytes=await storage.read(asset.filename),latest=resolve();
  if(latest.draft.brandLogo.assetId!==asset.id||latest.library!==context.library)throw new AppError('品牌标识已变化，请刷新。',409);
  res.type(asset.mime||'image/jpeg').send(bytes);
 });
 const sync=async(user,id,token)=>{
 if(!store.ownsDraft(id,user.workspace))throw new AppError('草稿不存在。',404);
  const selectedDraft=store.get('draft',id,user.workspace);
  if(!selectedDraft)throw new AppError('草稿不存在。',404);
  const target=connections.targetForDraft(user,selectedDraft),connection=target?connections.resolve(user,target):null;
  if(!wechat.ready(user,selectedDraft))throw new AppError('当前工作空间尚未连接公众号，请在设置中查看接入要求。',503,'not_configured');
  const draft=store.get('draft',id,user.workspace);
  if(draft&&!libraries.member(user.email,draft.materialWorkspace||user.workspace)&&draft.materialWorkspace!==user.workspace)throw new AppError('你已无法访问这篇草稿使用的素材库。',403);
  const validate=()=>{const account=auth.resolve(token);if(!account||account.workspace!==user.workspace)throw new AppError('请重新登录后同步。',401);if((selectedDraft.materialWorkspace||user.workspace)!==user.workspace&&!libraries.member(account.email,selectedDraft.materialWorkspace))throw new AppError('你已无法访问原素材库。',403);const current=connections.resolve(account,target);if(!current||current.revision!==connection.revision||current.wechatSecret!==connection.wechatSecret)throw new AppError('公众号配置已更新，请重新确认后同步。',409);};
  return syncDraft(store,user.workspace,id,async(onSend,lockedDraft)=>{
   validate();
   const cleanDraft={...lockedDraft,sections:lockedDraft.sections.map(s=>({...s}))};
   const imageIds=[...new Set([lockedDraft.coverAssetId,...lockedDraft.sections.map(s=>s.imageId)].filter(Boolean))];
   const images=await Promise.all(imageIds.map(imageId=>materialStore.get(imageId,lockedDraft.materialWorkspace||user.workspace)));
   if(images.some(a=>!a||a.kind!=='image'))throw new AppError('文章图片已不存在，请重新选择素材。',422);
   placeArticleImages(cleanDraft,await enrichStoredImages(images,storage,fingerprintCache),{fillMissing:false});
   validate();
   return wechat.publish(user,cleanDraft,onSend,validate);
  });
 };
 const draftFromReminder=async reminder=>{
  const {workspace,eventName,eventDate,angle,draftId}=reminder;
  const existing=store.get('draft',draftId,workspace);
  if(existing)return {draftId,status:existing.status,note:'草稿已保存，请打开草稿记录核对。'};
  if(generating.has(workspace))throw new AppError('当前工作空间正在生成另一篇文章，请稍后重试。',409);
  generating.add(workspace);
  try{
  const snapshot=modelSettings.resolve(workspace);
  if(!modelReady(snapshot))throw new AppError(snapshot.managed?'服务器文章模型暂不可用，请联系维护者。':'文章生成模型尚未配置，请先在工作空间设置中连接模型。',503);
  const custom=reminder.context?.isCustom;
  const prompt=custom?`请围绕专题「${reminder.context.topic}」准备一篇公众号草稿。提醒时间仅为发送安排，不证明活动在该日期发生。建议方向：${angle}。事实仅以所选用户上传资料为依据，缺失的必要信息放入 missingFacts，不得编造产品参数或活动安排。`:`请为 ${eventDate} 的${eventName}准备一篇公众号草稿。建议方向：${angle}。只使用所选素材里明确记载的活动事实；若缺少时间、地点、人物或成果，请在 missingFacts 列出，不要编造已经发生的活动。请使用适合发布前审核的语气。`;
  const owner=store.db.prepare('SELECT email,workspace FROM users WHERE workspace=?').get(workspace);
  const materialWorkspace=reminder.context?.materialWorkspace||(owner?libraries.active(owner):workspace);
  const requireReminderLibrary=()=>{if(materialWorkspace!==workspace&&(!owner||!libraries.member(owner.email,materialWorkspace)))throw new AppError('已无法访问提醒所选的素材库，请重新设置提醒。',403);};
  requireReminderLibrary();
  const reminderUser=owner?{...owner,materialWorkspace}:null,reminderWechatTarget=reminderUser?connections.current(reminderUser):null;
  const all=await materialStore.list(materialWorkspace);
  const eventNames=custom?[reminder.context.topic]:eventName.split(' × ');
  const relevant=all.filter(asset=>{
   if(asset.kind==='image'&&asset.classification?.status!=='confirmed')return false;
   if(asset.kind==='document'&&asset.status!=='ready')return false;
   const words=[asset.name,asset.description,asset.text,...(asset.classification?.topicPath||[])].filter(Boolean).join(' ');
   return eventNames.some(name=>words.includes(name)||name.includes('节')&&words.includes(name.replace('节',''))||custom&&(normalizeTopicPath(imageClassification(asset).topicPath).some(part=>name===part)||normalizeTopicPath(imageClassification(asset).topicPath).join(' / ')===name));
  }).sort((a,b)=>recommendationScore(b,prompt,[])-recommendationScore(a,prompt,[])).slice(0,20);
  const hasFacts=relevant.some(asset=>asset.kind==='document'&&asset.text?.trim());
   const brandingAssets=relevant.slice();
   const imageReview=await reviewArticleImages(snapshot,{prompt,assets:await enrichStoredImages(relevant.filter(a=>!isArticleBrandLogoAsset(a)),storage,fingerprintCache),storage});
   const generated=await (config.articleGenerator||generateArticle)(snapshot,{prompt,assets:imageReview.assets,previous:null,season:seasonAt(),trends:[]});
   placeArticleImages(generated,imageReview.assets.filter(a=>a.kind==='image'),{fillMissing:false,maxCount:imageQuantity(prompt).count});
   const missingFacts=[...(generated.missingFacts||[])];
   if(!hasFacts)missingFacts.push(`缺少已核实的${eventName}活动资料，请补充真实时间、地点和内容。`);
   const article=await withMaterialLock(materialWorkspace,()=>attachArticleBrandLogo({draft:{...generated,missingFacts:[...new Set(missingFacts)].slice(0,30),imageReview:{status:imageReview.status,reviewedCount:imageReview.reviewedCount}},assets:brandingAssets,prompt,materialWorkspace,materialStore,storage,model:snapshot}));
   requireReminderLibrary();
   if(reminderUser&&connections.key(connections.current(reminderUser))!==connections.key(reminderWechatTarget))throw new AppError('公众号目标已变化，请重新生成提醒草稿。',409);
   store.put('draft',draftId,workspace,{...article,wechatTarget:reminderWechatTarget,id:draftId,prompt,demo:false,status:'local',materialWorkspace,risks:inspectArticle(article),sourceSnapshots:relevant.filter(a=>!isArticleBrandLogoAsset(a)).map(a=>({id:a.id,name:a.name,text:a.text?.slice(0,12000)||'',description:a.description||''})),...(reminder.test?{reminderTest:reminder.test}:{}),createdAt:new Date().toISOString(),parentId:null});
   return {draftId,status:'local',note:'草稿已保存在工作空间，请核对事实和图片后再决定是否同步公众号。'};
  }finally{generating.delete(workspace);}
 };
 const reminders=createReminders({store,mail,origin:config.origin,clock:config.reminderClock,generate:draftFromReminder});
 app.locals.reminders=reminders;
 app.post('/api/drafts/:id/sync',async(req,res)=>res.json(await sync(req.user,req.params.id,req.token)));
 const generateRequest=async(req,res,task)=>{
  task.check();
  const {workspace,materialWorkspace}=req.user,prompt=String(req.body.prompt||'').trim(),demo=req.body.demo===true;
  const snapshot=demo?null:modelSettings.resolve(workspace);
  const wechatTarget=connections.current(req.user);
  const guard=()=>{task.check();const current=auth.resolve(req.token);if(!current||current.workspace!==workspace)throw new AppError('登录已变化，生成已停止。',401);if(libraries.active(current)!==materialWorkspace||materialWorkspace!==workspace&&!libraries.member(current.email,materialWorkspace))throw new AppError('素材库已变化，生成已停止。',409);if(connections.key(connections.current({...current,materialWorkspace}))!==connections.key(wechatTarget))throw new AppError('公众号目标已变化，请重新确认。',409);};
  const cleanups=[],finalizers=[];let committed=false;
  task.stage('materials');
  if(!prompt||prompt.length>6000)throw new AppError('请填写 1–6000 字的创作需求。');
  if(demo&&config.mode!=='demo')throw new AppError('正式模式不支持演示生成。',403);
  auth.limit(`generate:${workspace}`,30,3600000);
  const ids=Array.isArray(req.body.assetIds)?[...new Set(req.body.assetIds)]:[];
  if(ids.length>20)throw new AppError('每篇文章最多选择 20 份素材。');
  const assets=await Promise.all(ids.map(async id=>await materialStore.get(id,materialWorkspace)||(demo?sampleMaterials.find(x=>x.id===id):null)));
  guard();
  if(assets.some(a=>!a))throw new AppError('部分素材不存在或无权使用，请重新选择。',404);
  const automaticIds=new Set(Array.isArray(req.body.automaticImageIds)?req.body.automaticImageIds.filter(id=>assets.some(a=>a.id===id&&a.kind==='image')):[]);
  const manualImages=assets.filter(a=>a.kind==='image'&&!automaticIds.has(a.id)&&!isArticleBrandLogoAsset(a));
  let matchedTopicPath=null,imageSelection=null;
  if(!demo&&!manualImages.length){
   const all=await materialStore.list(materialWorkspace);guard();
   const match=await recommendStoredImages(prompt,all,storage,fingerprintCache);guard();
   matchedTopicPath=match.topicPath;
   for(let i=assets.length-1;i>=0;i--)if(automaticIds.has(assets[i].id))assets.splice(i,1);
   assets.push(...match.assets.filter(a=>!assets.some(existing=>existing.id===a.id)).slice(0,Math.max(0,20-assets.length)));
   imageSelection={targetCount:match.targetCount,selectedCount:assets.filter(a=>a.kind==='image').length,scope:match.scope};
   if(match.topicPath){
    const documents=all.filter(a=>a.kind==='document'&&a.status==='ready'&&topicContains(a,match.topicPath)&&!ids.includes(a.id));
    assets.push(...documents.slice(0,Math.max(0,Math.min(4,20-assets.length))));
   }
  }
  // Legacy clients identify all selected photos as automatic using the flag.
  // Keep their selections intact and retain the review-before-sync behavior.
  if(!demo&&req.body.autoSelectImages===true&&manualImages.length){
   const legacyMatch=await recommendStoredImages(prompt,assets,storage,fingerprintCache);guard();
   matchedTopicPath=legacyMatch.topicPath;
  }
  const previous=req.body.previousId?store.get('draft',req.body.previousId,workspace):null;
  if(req.body.previousId&&!previous)throw new AppError('原文章不存在。',404);
  const template=templates.selection(workspace,req.body.templateId,previous);
  guard();
  try{
    const brandingAssets=assets.slice();
    for(let i=assets.length-1;i>=0;i--)if(isArticleBrandLogoAsset(assets[i]))assets.splice(i,1);
    let imageReview={status:'metadata',reviewedCount:0};
    if(!demo){
     task.stage('images');guard();
     const enriched=await enrichStoredImages(assets,storage,fingerprintCache);
     guard();imageReview=await reviewArticleImages(snapshot,{prompt,assets:enriched,storage,signal:task.signal});guard();
     assets.splice(0,assets.length,...imageReview.assets);
    }
    guard();task.stage('writing');
    let generated=demo?demoArticle(prompt,assets,previous):await generateArticle(snapshot,{prompt,assets,previous,season:req.body.useTrends?seasonAt():null,useOnlineImages:req.body.useOnlineImages===true,signal:task.signal,onText:text=>{guard();task.preview(articleProgress(text));},onStage:stage=>task.stage(stage)});
    guard();task.stage('layout');
    const matchedImages=matchedTopicPath?assets.filter(a=>a.kind==='image'&&topicContains(a,matchedTopicPath)):[];
    placeArticleImages(generated,assets.filter(a=>a.kind==='image'),{fillMissing:matchedImages.length>0,maxCount:imageQuantity(prompt).count});
    if(imageSelection)imageSelection.placedCount=new Set([generated.coverAssetId,...generated.sections.map(s=>s.imageId)].filter(Boolean)).size;
    if(!demo)generated=await withMaterialLock(materialWorkspace,()=>attachArticleBrandLogo({draft:generated,assets:brandingAssets,prompt,materialWorkspace,materialStore,storage,model:snapshot,signal:task.signal}));
    guard();
    const currentAccount=auth.resolve(req.token);
    if(!currentAccount||currentAccount.workspace!==workspace)throw new AppError('登录已变化，请重新登录后生成。',401);
    if(materialWorkspace!==workspace&&!libraries.member(currentAccount.email,materialWorkspace))throw new AppError('已无法访问本篇使用的素材库，请重新选择。',403);
    if(libraries.active(currentAccount)!==materialWorkspace||connections.key(connections.current({...currentAccount,materialWorkspace}))!==connections.key(wechatTarget))throw new AppError('素材库或公众号目标已变化，请重新确认后生成。',409);
    const id=randomUUID();let draft={...generated,...template,id,prompt,demo,wechatTarget,status:'local',materialWorkspace,matchedTopicPath,imageSelection,imageReview:{status:imageReview.status,reviewedCount:imageReview.reviewedCount},risks:inspectArticle(generated),sourceSnapshots:assets.map(a=>({id:a.id,name:a.name,text:a.text?.slice(0,12000)||'',description:a.description||'',visibleEvidence:a.articleVision||null})),createdAt:new Date().toISOString(),parentId:previous?.id||null,generationId:task.id,generationFingerprint:task.fingerprint};
    if(!demo){task.stage('online-images');draft=await onlineImages.supplement(req,res,draft,snapshot,assets,req.body.useOnlineImages===true,{signal:task.signal,validate:guard,transient:true,registerCleanup:fn=>cleanups.push(fn),registerCommit:fn=>finalizers.push(fn)});}
    guard();task.stage('saving');draft=store.put('draft',id,workspace,draft);task.commit(draft);committed=true;for(const finalize of finalizers)finalize();
    if(req.body.autoSync&&!demo&&!matchedImages.length&&!req.body.useOnlineImages){try{draft=await sync(req.user,id,req.token);}catch(error){draft={...store.get('draft',id,workspace),syncError:error.message};store.put('draft',id,workspace,draft);}}
    return draft;
  }finally{if(!committed)for(const cleanup of cleanups.reverse())await cleanup();}
 };
 mountGenerationRoutes(app,{jobs:generationJobs,run:generateRequest,auth,libraries});
 app.post('/api/generate',async(req,res)=>{
  const job=generationJobs.start(req.user,randomUUID(),{token:req.token,validate:()=>{if(!auth.resolve(req.token))throw new AppError('请重新登录。',401);},run:task=>generateRequest(req,res,task)});
  const close=()=>job.abort();res.on('close',close);
  try{const state=await job.finished;if(state.status!=='completed')throw new AppError(state.error,job.failureStatus||502);res.status(201).json(state.draft);}finally{res.off('close',close);}
 });
 app.get('/api/inspiration',(req,res)=>res.json({season:seasonAt(),trends:inspiration.status()}));
 app.post('/api/inspiration/refresh',async(req,res)=>{auth.limit(`search:${req.user.workspace}`,10,3600000);await inspiration.refresh(true);res.json({season:seasonAt(),trends:inspiration.status()});});
 const reminderView=user=>({settings:reminders.settings(user.workspace),upcoming:reminders.upcoming(user.workspace),custom:reminders.customList(user.workspace),history:reminders.list(user.workspace),emailConfigured:mail.read().configured,previewDate:config.reminderPreviewDate||null,...(config.reminderPreviewDate?{previewMailboxUrl:config.reminderPreviewMailboxUrl||'http://127.0.0.1:4187/__preview/mailbox'}:{})});
 app.get('/api/reminders/settings',(req,res)=>res.json(reminderView(req.user)));
 app.put('/api/reminders/settings',(req,res)=>{if(req.user.email==='demo@local.invalid')throw new AppError('请先用邮箱登录后再开启提醒。',403);reminders.saveSettings(req.user.workspace,req.body);res.json(reminderView(req.user));});
 app.post('/api/reminders/check',async(req,res)=>{auth.limit(`reminder-check:${req.user.workspace}`,5,3600000);await reminders.tick(req.user.workspace);res.json(reminderView(req.user));});
 app.post('/api/reminders/test-email',async(req,res)=>{
  if(req.user.email==='demo@local.invalid')throw new AppError('请先用邮箱登录后再测试邮件。',403);
  auth.limit(`reminder-test-email:${req.user.workspace}`,3,3600000);
  await mail.sendMessage({to:req.user.email,subject:'内容工作台 · 节日提醒邮件测试',text:'这是一封节日选题提醒的真实投递测试邮件。收到它，说明当前服务器可以向你的登录邮箱发信。正式节日提醒会附带确认生成草稿或跳过的链接。'});
  res.json({accepted:true,recipient:req.user.email});
 });
 app.post('/api/reminders/custom',(req,res)=>{auth.limit(`reminder-custom:${req.user.workspace}`,10,3600000);reminders.scheduleCustom(req.user,req.body);res.status(201).json(reminderView(req.user));});
 app.delete('/api/reminders/custom/:id',(req,res)=>{reminders.cancelCustom(req.user.workspace,req.params.id);res.json(reminderView(req.user));});
 app.post('/api/reminders/test-preview',(req,res)=>{if(req.user.email==='demo@local.invalid')throw new AppError('请先用邮箱登录后测试提醒。',403);auth.limit(`reminder-preview:${req.user.workspace}`,30,600000);res.json(reminders.previewTest(req.user.workspace,req.body));});
 app.post('/api/reminders/test-send',async(req,res)=>{auth.limit(`reminder-test-email:${req.user.workspace}`,3,3600000);res.json(await reminders.sendTest(req.user,req.body));});
 app.post('/api/reminders/:id/retry',(req,res)=>{auth.limit(`reminder-retry:${req.user.workspace}`,10,3600000);reminders.retry(req.user.workspace,req.params.id);res.json(reminderView(req.user));setImmediate(()=>reminders.runPending().catch(()=>{}));});
 app.use('/api',(req,res)=>res.status(404).json({error:'接口不存在。'}));
 const decisionPage=(heading,body,form='')=>`<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(heading)} · 内容工作台</title><style>body{font-family:system-ui,sans-serif;background:#f4f7f2;color:#25362c;margin:0;padding:24px}.card{max-width:560px;margin:10vh auto;background:white;padding:32px;border-radius:18px;box-shadow:0 12px 40px #19392514}h1{font-size:26px}p{line-height:1.8}button{background:#38694b;color:white;border:0;border-radius:9px;padding:12px 24px;font-size:16px;cursor:pointer}a{color:#38694b}</style><div class="card"><h1>${escapeHtml(heading)}</h1><p>${escapeHtml(body)}</p>${form}<p><a href="/">打开内容工作台</a></p></div></html>`;
 const decisionHeaders=res=>res.set({'Cache-Control':'no-store','Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'"});
 app.get('/reminders/decision',(req,res)=>{
  decisionHeaders(res);
  try{
   const item=reminders.lookup(req.query.token),choice=req.query.action==='skip'?'skip':'approve';
   const heading=`${item.isTest?'【测试】':''}${item.eventName} · ${choice==='approve'?'生成草稿':'跳过提醒'}`;
   if(item.expired)return res.status(410).type('html').send(decisionPage(heading,'链接已过期，不会执行任何操作。'));
   if(!['sent','delivery-uncertain'].includes(item.status))return res.type('html').send(decisionPage(heading,'这个提醒已经处理，无需重复操作。'));
   const form=`<form method="post" action="/reminders/decision"><input type="hidden" name="token" value="${escapeHtml(req.query.token)}"><input type="hidden" name="action" value="${choice}"><button type="submit">${choice==='approve'?'确认生成草稿':'确认跳过'}</button></form>`;
   res.type('html').send(decisionPage(heading,`日期：${item.eventDate}。建议方向：${item.angle}。点击确认后才会记录选择；生成的文章会留在工作空间供审核。`,form));
  }catch(error){res.status(error.status||404).type('html').send(decisionPage('提醒链接无效',error.message||'请重新打开邮件中的链接。'));}
 });
 app.post('/reminders/decision',(req,res)=>{
  decisionHeaders(res);
  if(req.headers.origin&&req.headers.origin!==config.origin)return res.status(403).type('html').send(decisionPage('操作未完成','请从提醒邮件重新打开页面后确认。'));
  try{
   const choice=String(req.body.action||''),item=reminders.respond(req.body.token,choice);
   res.type('html').send(decisionPage(choice==='approve'?'已同意生成草稿':'已跳过本次提醒',choice==='approve'?`${item.eventName}草稿正在后台生成。完成后会发邮件通知，你也可以到草稿记录查看。`:'这次不会生成草稿。'));
   if(choice==='approve')setImmediate(()=>reminders.runPending().catch(()=>{}));
  }catch(error){res.status(error.status||400).type('html').send(decisionPage('操作未完成',error.message||'请稍后重试。'));}
 });
 if(config.clientDir){app.use(express.static(config.clientDir));app.get('/{*path}',(req,res)=>res.sendFile(path.join(config.clientDir,'index.html')));}
 app.use((err,req,res,next)=>{
  if(res.headersSent)return next(err);
  const status=err instanceof AppError?err.status:err.code==='LIMIT_FILE_SIZE'?413:err.type==='entity.too.large'?413:500;
  res.status(status).json({error:err instanceof AppError?err.message:err.code==='LIMIT_FILE_SIZE'?'文件不能超过 20 MB。':'操作未完成，请重试或检查服务配置。',code:err.code||'server_error'});
 });
 return app;
}
