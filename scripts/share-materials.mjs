import 'dotenv/config';
import { spawn } from 'node:child_process';
import { randomBytes,timingSafeEqual } from 'node:crypto';
import { existsSync,mkdirSync,writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import { createStore } from '../server/store.mjs';
import { ingestMaterial } from '../server/materials.mjs';
import { createLocalMaterialStorage } from '../server/materialStorage.mjs';
import { createSqliteMaterialRepository } from '../server/materialRepository.mjs';
import { createFeishuMaterialBackend } from '../server/feishuMaterialBackend.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const dataDir=path.join(root,'.data');
const shareDir=path.join(dataDir,'share');
const tunnelProgram=path.join(root,'.tools',process.platform==='win32'?'cloudflared.exe':'cloudflared');
const port=Number(process.env.MATERIAL_SHARE_PORT||4180);
const token=randomBytes(32).toString('hex');
const workspace='demo-workspace';
const allowedExtensions=new Set(['.jpg','.jpeg','.png','.webp']);
let uploaded=0;
let sharedPageUrl='';

if(!existsSync(tunnelProgram))throw new Error(`缺少临时连接程序：${tunnelProgram}`);
if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('MATERIAL_SHARE_PORT 必须是可用端口。');
mkdirSync(shareDir,{recursive:true});
const store=createStore(path.join(dataDir,'studio.sqlite'));
const feishu=process.env.MATERIAL_BACKEND==='feishu'?createFeishuMaterialBackend({appId:process.env.FEISHU_APP_ID,appSecret:process.env.FEISHU_APP_SECRET,appToken:process.env.FEISHU_APP_TOKEN,tableId:process.env.FEISHU_TABLE_ID,sharedWorkspace:process.env.FEISHU_SHARED_WORKSPACE,idField:process.env.FEISHU_ID_FIELD,metadataField:process.env.FEISHU_METADATA_FIELD,attachmentField:process.env.FEISHU_ATTACHMENT_FIELD}):null;
const storage=feishu?.storage||createLocalMaterialStorage(path.join(dataDir,'uploads'));
const materialStore=feishu?.repository||createSqliteMaterialRepository(store);
await storage.initialize();
await materialStore.initialize?.();

const escapeHtml=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const desktopLauncher=url=>{
  if(!/^https:\/\/[a-z0-9-]+\.trycloudflare\.com\/[a-f0-9]{64}$/.test(url))throw new Error('共享链接无效。');
  return `@echo off\r\nsetlocal\r\nset "PAGE=${url}"\r\nset "EDGE=%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe"\r\nif not exist "%EDGE%" set "EDGE=%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe"\r\nif not exist "%EDGE%" (\r\n  echo 没有找到 Microsoft Edge，请联系分享者。\r\n  pause\r\n  exit /b 1\r\n)\r\nstart "" "%EDGE%" --user-data-dir="%TEMP%\\xinzhibei-materials-direct" --no-proxy-server --new-window "%PAGE%"\r\n`;
};
const materialCards=async()=>(await materialStore.list(workspace)).map(asset=>{
  const topic=Array.isArray(asset.classification?.topicPath)?asset.classification.topicPath.join(' / '):'';
  const date=asset.capturedAt?`图片时间 ${asset.capturedAt}`:'图片时间待补充';
  const visual=asset.kind==='image'?`<img src="/image/${token}/${encodeURIComponent(asset.id)}" alt="${escapeHtml(asset.name)}" loading="lazy">`:'<div class="document">文档素材</div>';
  const details=asset.kind==='image'?`${escapeHtml(topic||'专题待确认')} · ${escapeHtml(date)}`:escapeHtml((asset.description||asset.text||'资料').slice(0,100));
  return `<article class="item" data-search="${escapeHtml([asset.name,topic,date,asset.description].filter(Boolean).join(' ').toLowerCase())}">${visual}<div class="item-body"><strong>${escapeHtml(asset.name)}</strong><small>${details}</small></div></article>`;
}).join('');
const galleryPage=async(notice='')=>`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>新致杯 · 共享素材库</title>
<style>*{box-sizing:border-box}body{margin:0;background:#f6f8f3;color:#253d2c;font:16px system-ui,sans-serif}main{width:min(1100px,100% - 32px);margin:32px auto 64px}.eyebrow{color:#6c8b73;font-size:12px;letter-spacing:.15em;font-weight:700}h1{margin:10px 0;font-size:clamp(24px,4vw,34px)}p{line-height:1.6;color:#637369}.panel{padding:24px;border:1px solid #d6e2d3;border-radius:18px;background:white}.notice{padding:12px;border-radius:10px;background:#edf6eb;color:#27583b}input[type=file],input[type=search]{display:block;width:100%;padding:13px;border:1px solid #cbd9cb;border-radius:10px;background:#fff;font:inherit}input[type=file]{border-style:dashed}button{margin-top:14px;padding:12px 20px;border:0;border-radius:10px;background:#397954;color:white;font:inherit;font-weight:700}.gallery{display:grid;grid-template-columns:repeat(auto-fill,minmax(205px,1fr));gap:16px;margin-top:20px}.item{overflow:hidden;border:1px solid #d9e4d8;border-radius:14px;background:white}.item img,.document{display:block;width:100%;height:170px;object-fit:cover;background:#e9efe7}.document{display:grid;place-items:center;color:#65836d}.item-body{padding:12px}.item strong{display:block;overflow-wrap:anywhere;font-size:14px}.item small{display:block;margin-top:7px;color:#708072;line-height:1.5}small{color:#7c8c80}</style>
<style>.notice{font-weight:600}.notice.error,.upload-status.error{background:#fff2e9;color:#9c4f25}.upload-status{margin:12px 0 0;padding:10px 12px;border-radius:10px;background:#edf6eb;color:#27583b;font-size:14px}.upload-status:empty{display:none}button:disabled{opacity:.75;cursor:wait}.upload-spinner{display:inline-block;width:17px;height:17px;margin-right:6px;vertical-align:-3px;border:2px solid #ffffff88;border-top-color:#fff;border-radius:50%;animation:upload-spin .8s linear infinite}@keyframes upload-spin{to{transform:rotate(360deg)}}</style>
<main><span class="eyebrow">YOUR MATERIALS</span><h1>共享素材库</h1><p>这里展示当前已收录的素材。你上传的图片会加入同一素材库，邀请人也能在电脑端看到。</p><section class="panel">${notice?`<p class="notice ${notice.startsWith('上传成功')?'success':'error'}" role="status">${escapeHtml(notice)}</p>`:''}<form id="upload-form" method="post" action="/upload/${token}" enctype="multipart/form-data"><label for="photo"><strong>上传图片</strong></label><input id="photo" type="file" name="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" required><button id="upload-submit" type="submit">加入共享素材库</button></form><p id="upload-status" class="upload-status" role="status" aria-live="polite"></p><small>支持 JPG、PNG、WebP，单张不超过 20 MB。本次测试最多接收 10 张。</small><p><a href="/desktop/${token}" download="打开共享素材库-电脑直连.cmd">电脑上传卡住？下载 Windows 直连入口</a>。它会在独立的 Edge 窗口打开素材库，不修改系统代理设置。</p></section><h2>全部素材</h2><input id="search" type="search" placeholder="按名称、专题或图片时间查找" aria-label="搜索共享素材"><div class="gallery">${await materialCards()||'<p>还没有上传的素材。</p>'}</div></main>
<script>
document.querySelector('#search').addEventListener('input',e=>{const q=e.target.value.trim().toLowerCase();document.querySelectorAll('.item').forEach(item=>item.hidden=!item.dataset.search.includes(q));});
const form=document.querySelector('#upload-form'),photo=document.querySelector('#photo'),button=document.querySelector('#upload-submit'),status=document.querySelector('#upload-status');
form.addEventListener('submit',async event=>{
  if(!window.fetch||!window.FormData)return;
  event.preventDefault();
  const file=photo.files[0];if(!file)return;
  if(file.size>20*1024*1024){status.className='upload-status error';status.textContent='图片不能超过 20 MB，请选择较小的图片。';return;}
  button.disabled=true;button.innerHTML='<span class="upload-spinner" aria-hidden="true"></span>正在上传…';
  status.className='upload-status';status.textContent='正在上传 '+file.name+'，请勿关闭页面…';
  try{
    const response=await fetch(form.action,{method:'POST',body:new FormData(form),headers:{Accept:'application/json'}});
    const data=response.headers.get('content-type')?.includes('application/json')?await response.json():null;
    if(!response.ok||!data?.ok)throw new Error(data?.error||'连接中断或上传未完成（HTTP '+response.status+'）。请刷新素材列表确认后再重试。');
    status.textContent='上传成功，图片已加入共享素材库。';
    window.location.assign('/${token}?uploaded=1');
  }catch(error){
    status.className='upload-status error';
    status.textContent=error instanceof TypeError?'连接中断，上传结果暂不确定。请先刷新素材列表确认；电脑仍无法上传时，使用上方的 Windows 直连入口。':error.message||'上传失败，请重试。';
    button.disabled=false;button.textContent='加入共享素材库';
  }
});
</script></html>`;
const sameToken=value=>{
  if(typeof value!=='string')return false;
  const a=Buffer.from(value),b=Buffer.from(token);
  return a.length===b.length&&timingSafeEqual(a,b);
};

const app=express();app.disable('x-powered-by');
app.use((_req,res,next)=>{res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});next();});
app.use((req,res,next)=>{
  if(!req.path.startsWith('/upload/'))return next();
  const requestId=randomBytes(4).toString('hex');
  const started=Date.now();
  console.log(`共享上传 ${requestId}：请求到达，Content-Length ${req.headers['content-length']||'未知'}`);
  req.once('aborted',()=>console.warn(`共享上传 ${requestId}：客户端中断，${Date.now()-started} ms`));
  res.once('finish',()=>console.log(`共享上传 ${requestId}：响应 ${res.statusCode}，${Date.now()-started} ms`));
  next();
});
app.get('/:token',async(req,res)=>sameToken(req.params.token)?res.type('html').send(await galleryPage(req.query.uploaded?'上传成功，图片已加入共享素材库。':'')):res.sendStatus(404));
app.get('/desktop/:token',(req,res)=>{
  if(!sameToken(req.params.token)||!sharedPageUrl)return res.sendStatus(404);
  res.set('Content-Disposition','attachment; filename="materials-direct.cmd"');
  res.type('application/octet-stream').send(desktopLauncher(sharedPageUrl));
});
app.get('/image/:token/:id',async(req,res)=>{
  if(!sameToken(req.params.token))return res.sendStatus(404);
  const asset=await materialStore.get(req.params.id,workspace);
  if(asset?.kind!=='image')return res.sendStatus(404);
  try{res.type('image/jpeg').send(await storage.read(asset.filename));}catch{res.sendStatus(404);}
});
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:20*1024*1024,files:1,fields:0},fileFilter:(_req,file,done)=>{
  if(!allowedExtensions.has(path.extname(file.originalname).toLowerCase()))return done(new Error('只接受 JPG、PNG 或 WebP 图片。'));
  done(null,true);
}});
const wantsJson=req=>req.accepts(['json','html'])==='json';
const uploadFailure=async(req,res,status,message)=>wantsJson(req)
  ?res.status(status).json({ok:false,error:message})
  :res.status(status).type('html').send(await galleryPage(message));
app.post('/upload/:token',(req,res,next)=>sameToken(req.params.token)?next():res.sendStatus(404),upload.single('file'),async(req,res)=>{
  if(!req.file)return uploadFailure(req,res,400,'请选择图片后再上传。');
  if(uploaded>=10)return uploadFailure(req,res,429,'本次测试已收到 10 张图片，请联系邀请人。');
  try{
    const assets=await materialStore.list(workspace);
    const total=assets.reduce((size,asset)=>size+asset.size,0);
    if(assets.length>=200||total+req.file.size>500*1024*1024)throw new Error('素材库容量已满。');
    const asset=await ingestMaterial(req.file,storage);
    try{await materialStore.put(asset.id,workspace,asset);}catch(error){await storage.remove(asset.filename).catch(()=>{});throw error;}
    uploaded++;
    if(wantsJson(req))return res.json({ok:true});
    res.redirect(303,`/${token}?uploaded=1`);
  }catch(error){return uploadFailure(req,res,400,error.message||'上传失败，请重试。');}
});
app.use((error,req,res,_next)=>{
  const message=error instanceof multer.MulterError&&error.code==='LIMIT_FILE_SIZE'?'图片不能超过 20 MB。':error.message||'素材库暂时不可用，请稍后重试。';
  uploadFailure(req,res,400,message).catch(()=>res.status(500).end());
});
app.use((_req,res)=>res.sendStatus(404));

const server=app.listen(port,'127.0.0.1');
await new Promise((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
console.log(`共享素材库的本机入口已启动：http://127.0.0.1:${port}`);
const tunnel=spawn(tunnelProgram,['tunnel','--protocol','http2','--url',`http://127.0.0.1:${port}`],{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe']});
let finished=false;
const stop=()=>{if(finished)return;finished=true;tunnel.kill();server.close();materialStore.close?.();store.close();};
process.on('SIGINT',stop);process.on('SIGTERM',stop);
const publicUrl=await new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>reject(new Error('临时连接未能建立。')),45000);
  let resolved=false,output='';
  const onOutput=chunk=>{
    output+=String(chunk);if(output.length>10000)output=output.slice(-10000);
    const match=output.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
    if(match&&!resolved){resolved=true;clearTimeout(timeout);resolve(match[0]);}
  };
  tunnel.stdout.on('data',onOutput);tunnel.stderr.on('data',onOutput);
  tunnel.on('error',error=>{clearTimeout(timeout);reject(error);});
  tunnel.once('exit',code=>{if(!resolved){clearTimeout(timeout);reject(new Error(`临时连接已退出 (${code})。`));}});
}).catch(error=>{stop();throw error;});

const uploadUrl=`${publicUrl}/${token}`;
sharedPageUrl=uploadUrl;
writeFileSync(path.join(shareDir,'打开共享素材库.html'),`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="1;url=${escapeHtml(uploadUrl)}"><title>打开共享素材库</title><p>正在打开共享素材库。若没有跳转，请点击 <a href="${escapeHtml(uploadUrl)}">打开素材库</a>。</p></html>`,'utf8');
writeFileSync(path.join(shareDir,'README-给协作者.md'),`# 新致杯 · 公众号内容工作台（跨设备素材测试）

这是单独发给你的试用文件。完整项目在 GitHub 仓库 \`GZH-agent-xinzhibei\` 的 \`codex/feishu\` 分支。这次测试两台设备共享飞书素材库：你可以查看已有素材并上传一张图片，我这台电脑刷新后也能看到。你无需安装项目或取得飞书密钥。

请在手机或电脑浏览器中打开 [共享素材库](${uploadUrl})，Codex 浏览器也可以使用；或打开同目录的 \`打开共享素材库.html\`。先看看已有素材，然后选择一张 JPG、PNG、WebP 图片并提交；页面显示“上传成功”后告诉我，我会在电脑端素材库页面查看。

如果电脑浏览器上传时一直显示“正在上传”或“连接中断”，请下载 [Windows 电脑直连入口](${publicUrl}/desktop/${token}) 并打开。它只为素材库启动一个独立 Edge 窗口，绕过电脑代理，不更改系统设置；上传成功后即可关闭这个窗口。手机继续使用上面的普通链接。

这份文件提供素材查看与上传，不开放文章、草稿、设置和删除。无需克隆仓库，也无需连接同一个 Wi-Fi。请通过上面的网页上传；直接往飞书表格加图片不会自动补齐素材信息。我的电脑关闭共享后，链接会失效，但已上传的图片仍保存在飞书；请不要转发此文件。

## 当前项目功能

- 素材库可按专题、年份和指定图片日期查找，支持上传、编辑和批量删除。
- 图片时间优先取 EXIF，其次识别原文件名；上传时间单独记录。无法确定的日期需人工补充。
- 桌面浏览器可登记本地文件夹，打开页面时扫描新图片；手机可从相册上传。
- 项目默认使用 SQLite；这次共享试用已切换为飞书多维表格。阿里云适配器仍保留。
- 文章创作、预览和草稿功能在原项目中继续使用；本次跨设备入口只开放共享素材库。

当前 AI 自动分类暂未接入；已有素材可按专题和图片时间推荐给文章创作使用。以后接微信小程序或长期多人共用时，仍需部署持续在线的网站与账号权限。
`,'utf8');
console.log(`给朋友的交接文件：${path.join(shareDir,'README-给协作者.md')}`);
console.log(`给朋友的快捷页面：${path.join(shareDir,'打开共享素材库.html')}`);
console.log(`备用网页入口：${uploadUrl}`);
tunnel.once('exit',code=>{if(!finished){console.error(`临时连接已退出 (${code})。`);stop();process.exitCode=1;}});
