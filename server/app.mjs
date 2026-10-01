import express from 'express';
import multer from 'multer';
import nodemailer from 'nodemailer';
import { randomUUID } from 'node:crypto';
import { readFile,unlink } from 'node:fs/promises';
import path from 'node:path';
import { AppError,inspectArticle,renderArticle,escapeHtml } from './domain.mjs';
import { createAuth } from './auth.mjs';
import { ingestMaterial,describeImage,classifyImage } from './materials.mjs';
import { modelReady,generateArticle } from './providers.mjs';
import { createWechat,syncDraft } from './wechat.mjs';
import { createInspiration,seasonAt } from './inspiration.mjs';
import { sampleArticle,sampleMaterials,demoArticle } from './sample.mjs';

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
const imageTimelineDate=asset=>asset.capturedAt||imageClassification(asset).eventDate||null;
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
 const cookieName='studio_session',secure=config.origin?.startsWith('https:');
 const mail=config.smtpHost?nodemailer.createTransport({host:config.smtpHost,port:config.smtpPort||587,secure:config.smtpPort===465,auth:config.smtpUser?{user:config.smtpUser,pass:config.smtpPass}:undefined,connectionTimeout:15000,socketTimeout:20000}):null;
 const auth=createAuth(store,config,mail?async(email,code)=>mail.sendMail({from:config.smtpFrom,to:email,subject:'内容工作台 · 登录验证码',text:`你的登录验证码是 ${code}，10 分钟内有效。如非本人操作，请忽略此邮件。`}):null);
 const wechat=createWechat(config,store),inspiration=createInspiration(config,store),generating=new Set();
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
 const status=user=>({mode:config.mode,ai:modelReady(config),vision:Boolean(config.visionModel&&modelReady(config)),email:Boolean(mail),wechat:wechat.ready(user),search:Boolean(config.tavilyKey),accountName:config.wechatName||'品牌公众号',model:config.aiModel||null});
 app.get('/api/bootstrap',(req,res)=>res.json({user:req.user,services:status(req.user),sampleArticle,sampleMaterials,season:seasonAt()}));
 app.post('/api/auth/demo',(req,res)=>{auth.limit(`demo:${req.ip}`,30,600000);const s=auth.demo();setSession(res,s);res.json({email:s.email,workspace:s.workspace});});
 app.post('/api/auth/code',async(req,res)=>{res.json(await auth.send(req.body.email,req.ip));});
 app.post('/api/auth/verify',(req,res)=>{auth.limit(`verify-ip:${req.ip}`,60,600000);const s=auth.verify(req.body.email,req.body.code);setSession(res,s);res.json({email:s.email,workspace:s.workspace});});
 app.post('/api/auth/logout',(req,res)=>{auth.logout(req.token);res.clearCookie(cookieName,{httpOnly:true,sameSite:'strict',secure,path:'/'});res.json({ok:true});});
 app.use('/api',(req,res,next)=>{if(!req.user)return res.status(401).json({error:'请先登录。'});next();});
 app.get('/api/services',(req,res)=>res.json(status(req.user)));
 app.get('/api/materials',(req,res)=>res.json(store.list('material',req.user.workspace).map(x=>({...x,url:x.kind==='image'?`/api/materials/${x.id}/file`:undefined}))));
 app.get('/api/material-topics',(req,res)=>{
  const workspace=req.user.workspace,groups=new Map();
  for(const asset of store.list('material',workspace).filter(a=>a.kind==='image')){
    const topicPath=normalizeTopicPath(imageClassification(asset).topicPath);if(!topicPath.length)continue;
    const key=topicKey(topicPath);let group=groups.get(key);
    if(!group){group={topicPath,years:new Set(),latestDate:null};groups.set(key,group);}
    const date=imageTimelineDate(asset),year=imageTimelineYear(asset);if(year)group.years.add(year);
    if(date&&(!group.latestDate||date>group.latestDate))group.latestDate=date;
  }
  res.json({topics:[...groups.values()].map(g=>({...g,years:[...g.years].sort((a,b)=>b.localeCompare(a))})).sort((a,b)=>a.topicPath.join('/').localeCompare(b.topicPath.join('/'),'zh-CN'))});
 });
 const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:20*1024*1024,files:1,fields:2}});
 app.post('/api/materials',upload.single('file'),async(req,res)=>{
  if(!req.file)throw new AppError('请选择素材文件。');
  auth.limit(`upload:${req.user.workspace}`,60,3600000);
  const current=store.list('material',req.user.workspace);
  if(current.length>=200||current.reduce((sum,x)=>sum+x.size,0)>500*1024*1024)throw new AppError('当前工作空间素材容量已满，请删除不再使用的素材。',413);
  const decoded=Buffer.from(req.file.originalname,'latin1').toString('utf8');if(!decoded.includes('\uFFFD'))req.file.originalname=decoded;
  const asset=await ingestMaterial(req.file,config.uploadDir,String(req.body.description||''));
  if(asset.kind==='image'){
    try{asset.classification=await classifyImage(config,asset,config.uploadDir);if(asset.classification.summary){asset.description=asset.classification.summary;asset.status='ready';}}
    catch{asset.classification={status:'failed',summary:'',topicPath:[],tags:[],eventName:'',editionLabel:'',eventDate:null,confidence:null,reviewReason:'AI 分类暂未完成，可稍后重试或手动补充。'};}
  }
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
  res.json(store.put('material',a.id,req.user.workspace,{...a,description,text,kind,capturedAt,capturedAtSource,classification,status:(description.trim()||text.trim())?'ready':'needs-description'}));
 });
 app.post('/api/materials/:id/classify',async(req,res)=>{
  const a=store.get('material',req.params.id,req.user.workspace);if(!a||a.kind!=='image')throw new AppError('图片素材不存在。',404);
  auth.limit(`classify:${req.user.workspace}`,20,3600000);
  try{
    const classification=await classifyImage(config,a,config.uploadDir);
    res.json(store.put('material',a.id,req.user.workspace,{...a,classification,description:classification.summary||a.description,status:classification.summary?'ready':a.status}));
  }catch{
    const classification={...(a.classification||{}),status:'failed',reviewReason:'AI 分类暂未完成，可稍后重试或手动补充。'};
    res.json(store.put('material',a.id,req.user.workspace,{...a,classification}));
  }
 });
 app.post('/api/materials/:id/describe',async(req,res)=>{
  const a=store.get('material',req.params.id,req.user.workspace);if(!a||a.kind!=='image')throw new AppError('图片不存在。',404);
  auth.limit(`vision:${req.user.workspace}`,20,3600000);
  const description=await describeImage(config,a,config.uploadDir);res.json(store.put('material',a.id,req.user.workspace,{...a,description,status:'ready'}));
 });
 app.delete('/api/materials/:id',async(req,res)=>{
  if(generating.has(req.user.workspace))throw new AppError('文章生成中，请完成后再删除素材。',409);
  const a=store.get('material',req.params.id,req.user.workspace);if(!a)throw new AppError('素材不存在。',404);
  const referenced=store.list('draft',req.user.workspace).some(d=>[d.coverAssetId,...d.sources,...d.sections.map(s=>s.imageId)].includes(a.id));
  if(referenced)throw new AppError('素材正在被草稿引用，请先删除相关草稿。',409);
  store.remove('material',a.id,req.user.workspace);await unlink(path.join(config.uploadDir,a.filename)).catch(()=>{});res.json({ok:true});
 });
 app.post('/api/materials/recommend',(req,res)=>{
  const workspace=req.user.workspace,prompt=String(req.body.prompt||'').trim().slice(0,6000);
  if(!prompt)throw new AppError('请先描述文章专题，再搜索配图。');
  auth.limit(`recommend:${workspace}`,60,3600000);
  const images=store.list('material',workspace).filter(a=>a.kind==='image'),topicPath=recommendationTopic(prompt,images);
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
 app.get('/api/drafts',(req,res)=>res.json(store.list('draft',req.user.workspace)));
 app.post('/api/drafts/sample',(req,res)=>{
  if(config.mode!=='demo')throw new AppError('示例模式未开放。',404);
  const id=randomUUID(),draft={...sampleArticle,id,status:'local',createdAt:new Date().toISOString()};store.put('draft',id,req.user.workspace,draft);res.status(201).json(draft);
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
    const generated=demo?demoArticle(prompt,assets,previous):await generateArticle(config,{prompt,assets,previous,season:seasonAt(),trends:req.body.useTrends&&!trends.stale?trends.items:[]});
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
