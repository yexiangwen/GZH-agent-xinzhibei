import express from 'express';
import multer from 'multer';
import { createMailSettings } from './mail-settings.mjs';
import { randomUUID } from 'node:crypto';
import { readFile,unlink } from 'node:fs/promises';
import path from 'node:path';
import { AppError,inspectArticle,renderArticle,escapeHtml,parseArticle } from './domain.mjs';
import { createAuth } from './auth.mjs';
import { ingestMaterial,describeImage } from './materials.mjs';
import { modelReady,generateArticle } from './providers.mjs';
import { createWechat,syncDraft } from './wechat.mjs';
import { createInspiration,seasonAt } from './inspiration.mjs';
import { sampleArticle,sampleMaterials,demoArticle } from './sample.mjs';
import { createModelSettings } from './model-settings.mjs';
import { mountModelSettingsRoutes } from './model-settings-routes.mjs';

export function createApp(config,store){
 const app=express();app.disable('x-powered-by');
 if(config.trustProxy)app.set('trust proxy','loopback');
 const cookieName='studio_session',secure=config.origin?.startsWith('https:');
 const mail=createMailSettings(store,config);
 const auth=createAuth(store,config,(email,code)=>mail.send(email,code));
 const wechat=createWechat(config,store),inspiration=createInspiration(config,store),generating=new Set(),modelSettings=createModelSettings(store,config);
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
  return {mode:config.mode,ai:modelReady(model),vision:Boolean(model.visionModel&&modelReady(model)),provider:model.provider||null,modelError,email:mail.read().configured,wechat:wechat.ready(user),search:Boolean(config.tavilyKey),accountName:config.wechatName||'品牌公众号',model:model.aiModel||null};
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
 app.get('/api/services',(req,res)=>res.json(status(req.user)));
 app.get('/api/materials',(req,res)=>res.json(store.list('material',req.user.workspace).map(x=>({...x,url:x.kind==='image'?`/api/materials/${x.id}/file`:undefined}))));
 const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:20*1024*1024,files:1,fields:2}});
 app.post('/api/materials',upload.single('file'),async(req,res)=>{
  if(!req.file)throw new AppError('请选择素材文件。');
  auth.limit(`upload:${req.user.workspace}`,60,3600000);
  const current=store.list('material',req.user.workspace);
  if(current.length>=200||current.reduce((sum,x)=>sum+x.size,0)>500*1024*1024)throw new AppError('当前工作空间素材容量已满，请删除不再使用的素材。',413);
  const decoded=Buffer.from(req.file.originalname,'latin1').toString('utf8');if(!decoded.includes('\uFFFD'))req.file.originalname=decoded;
  const asset=await ingestMaterial(req.file,config.uploadDir,String(req.body.description||''));
  store.put('material',asset.id,req.user.workspace,asset);res.status(201).json({...asset,url:asset.kind==='image'?`/api/materials/${asset.id}/file`:undefined});
 });
 app.get('/api/materials/:id/file',async(req,res)=>{
  const a=store.get('material',req.params.id,req.user.workspace);if(!a)throw new AppError('素材不存在。',404);
  res.type(a.mime);res.set('Content-Disposition',`${a.kind==='image'?'inline':'attachment'}; filename*=UTF-8''${encodeURIComponent(a.name)}`);
  res.sendFile(path.resolve(config.uploadDir,a.filename));
 });
 app.patch('/api/materials/:id',(req,res)=>{
  const a=store.get('material',req.params.id,req.user.workspace);if(!a)throw new AppError('素材不存在。',404);
  const description=String(req.body.description??a.description).slice(0,12000),text=String(req.body.text??a.text).slice(0,120000);
  const kind=a.kind==='image'?'image':(['document','terminology'].includes(req.body.kind)?req.body.kind:a.kind);
  res.json(store.put('material',a.id,req.user.workspace,{...a,description,text,kind,status:(description.trim()||text.trim())?'ready':'needs-description'}));
 });
 app.post('/api/materials/:id/describe',async(req,res)=>{
  const a=store.get('material',req.params.id,req.user.workspace);if(!a||a.kind!=='image')throw new AppError('图片不存在。',404);
  auth.limit(`vision:${req.user.workspace}`,20,3600000);
  const snapshot=modelSettings.resolve(req.user.workspace);
  const description=await describeImage(snapshot,a,config.uploadDir);res.json(store.put('material',a.id,req.user.workspace,{...a,description,status:'ready'}));
 });
 app.delete('/api/materials/:id',async(req,res)=>{
  if(generating.has(req.user.workspace))throw new AppError('文章生成中，请完成后再删除素材。',409);
  const a=store.get('material',req.params.id,req.user.workspace);if(!a)throw new AppError('素材不存在。',404);
  const referenced=store.list('draft',req.user.workspace).some(d=>[d.coverAssetId,...d.sources,...d.sections.map(s=>s.imageId)].includes(a.id));
  if(referenced)throw new AppError('素材正在被草稿引用，请先删除相关草稿。',409);
  store.remove('material',a.id,req.user.workspace);await unlink(path.join(config.uploadDir,a.filename)).catch(()=>{});res.json({ok:true});
 });
 app.get('/api/drafts',(req,res)=>res.json(store.list('draft',req.user.workspace)));
 app.post('/api/drafts/sample',(req,res)=>{
  if(config.mode!=='demo')throw new AppError('示例模式未开放。',404);
  const id=randomUUID(),draft={...sampleArticle,id,status:'local',createdAt:new Date().toISOString()};store.put('draft',id,req.user.workspace,draft);res.status(201).json(draft);
 });
 app.patch('/api/drafts/:id',(req,res)=>{
  const workspace=req.user.workspace,d=store.get('draft',req.params.id,workspace);
  if(!d)throw new AppError('草稿不存在。',404);
  if(['syncing','uncertain'].includes(d.status))throw new AppError('请先核实微信同步结果，再编辑这篇文章。',409);
  if(req.body.revision!==(d.updatedAt||d.createdAt))throw new AppError('文章已发生变化，请重新打开最新草稿后编辑。',409);
  if(!Array.isArray(req.body.sections)||req.body.sections.length!==d.sections.length)throw new AppError('请保留原文章的章节结构。',422);
  const candidate={...d,title:req.body.title,digest:req.body.digest,sections:req.body.sections.map((s,i)=>({heading:s?.heading,text:s?.text,imageId:d.sections[i].imageId}))};
  const assets=[...store.list('material',workspace),...(config.mode==='demo'&&d.demo?sampleMaterials:[])];
  const content=parseArticle(candidate,assets);
  const copy=d.status==='synced',id=copy?randomUUID():d.id;
  const updatedAt=new Date(Math.max(Date.now(),Date.parse(d.updatedAt||d.createdAt)+1)).toISOString();
  const {mediaId,syncedAt,syncError,...metadata}=d;
  const saved=store.put('draft',id,workspace,{...metadata,...content,id,status:'local',updatedAt,risks:inspectArticle(content),...(copy?{parentId:d.id,createdAt:updatedAt}:{})});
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
  for(const id of new Set([d.coverAssetId,...d.sections.map(s=>s.imageId)].filter(Boolean))){
    const a=store.get('material',id,req.user.workspace);if(a?.kind==='image'){urls[id]=`https://local-export.invalid/${id}`;embeds[urls[id]]=`data:image/jpeg;base64,${(await readFile(path.join(config.uploadDir,a.filename))).toString('base64')}`;}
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
  const assets=ids.map(id=>store.get('material',id,workspace)||(demo?sampleMaterials.find(x=>x.id===id):null));
  if(assets.some(a=>!a))throw new AppError('部分素材不存在或无权使用，请重新选择。',404);
  const previous=req.body.previousId?store.get('draft',req.body.previousId,workspace):null;
  if(req.body.previousId&&!previous)throw new AppError('原文章不存在。',404);
  auth.limit(`generate:${workspace}`,30,3600000);generating.add(workspace);
  try{
    const trends=inspiration.status();
    const generated=demo?demoArticle(prompt,assets,previous):await generateArticle(snapshot,{prompt,assets,previous,season:seasonAt(),trends:req.body.useTrends&&!trends.stale?trends.items:[]});
    const id=randomUUID();let draft=store.put('draft',id,workspace,{...generated,id,prompt,demo,status:'local',risks:inspectArticle(generated),sourceSnapshots:assets.map(a=>({id:a.id,name:a.name,text:a.text?.slice(0,12000)||'',description:a.description||''})),createdAt:new Date().toISOString(),parentId:previous?.id||null});
    if(req.body.autoSync&&!demo){try{draft=await sync(req.user,id);}catch(error){draft={...store.get('draft',id,workspace),syncError:error.message};store.put('draft',id,workspace,draft);}}
    res.status(201).json(draft);
  }finally{generating.delete(workspace);}
 });
 app.get('/api/inspiration',(req,res)=>res.json({season:seasonAt(),trends:inspiration.status()}));
 app.post('/api/inspiration/refresh',async(req,res)=>{auth.limit(`search:${req.user.workspace}`,10,3600000);await inspiration.refresh(true);res.json({season:seasonAt(),trends:inspiration.status()});});
 app.use('/api',(req,res)=>res.status(404).json({error:'接口不存在。'}));
 if(config.clientDir){app.use(express.static(config.clientDir));app.get('/{*path}',(req,res)=>res.sendFile(path.join(config.clientDir,'index.html')));}
 app.use((err,req,res,next)=>{
  if(res.headersSent)return next(err);
  const status=err instanceof AppError?err.status:err.code==='LIMIT_FILE_SIZE'?413:err.type==='entity.too.large'?413:500;
  res.status(status).json({error:err instanceof AppError?err.message:err.code==='LIMIT_FILE_SIZE'?'文件不能超过 20 MB。':'操作未完成，请重试或检查服务配置。',code:err.code||'server_error'});
 });
 return app;
}
