import 'dotenv/config';
import { existsSync,mkdirSync,readFileSync,writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from './store.mjs';
import { createApp } from './app.mjs';
import { createAliyunMaterialStorage,createLocalMaterialStorage } from './materialStorage.mjs';
import { createPostgresMaterialRepository,createSqliteMaterialRepository } from './materialRepository.mjs';
import { createFeishuMaterialBackend } from './feishuMaterialBackend.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),dataDir=path.join(root,'.data'),uploadDir=path.join(dataDir,'uploads');
mkdirSync(dataDir,{recursive:true});
const materialBackend=process.env.MATERIAL_BACKEND||'sqlite';
if(!['sqlite','aliyun','feishu'].includes(materialBackend))throw new Error('MATERIAL_BACKEND must be sqlite, aliyun or feishu');
const feishu=materialBackend==='feishu'?createFeishuMaterialBackend({appId:process.env.FEISHU_APP_ID,appSecret:process.env.FEISHU_APP_SECRET,appToken:process.env.FEISHU_APP_TOKEN,tableId:process.env.FEISHU_TABLE_ID,sharedWorkspace:process.env.FEISHU_SHARED_WORKSPACE,idField:process.env.FEISHU_ID_FIELD,metadataField:process.env.FEISHU_METADATA_FIELD,attachmentField:process.env.FEISHU_ATTACHMENT_FIELD}):null;
const storage=materialBackend==='aliyun'?createAliyunMaterialStorage({region:process.env.ALIYUN_OSS_REGION,bucket:process.env.ALIYUN_OSS_BUCKET,accessKeyId:process.env.ALIYUN_OSS_ACCESS_KEY_ID,accessKeySecret:process.env.ALIYUN_OSS_ACCESS_KEY_SECRET,endpoint:process.env.ALIYUN_OSS_ENDPOINT}):feishu?.storage||createLocalMaterialStorage(uploadDir);
await storage.initialize();
const mode=process.env.APP_MODE||'demo',origin=process.env.APP_ORIGIN||'http://127.0.0.1:4173';
if(!['demo','live'].includes(mode))throw new Error('APP_MODE must be demo or live');
if(materialBackend==='aliyun'&&mode!=='live')throw new Error('阿里云素材库必须在 APP_MODE=live 的真实登录模式下运行。');
if(mode==='live'&&(!process.env.SESSION_SECRET||process.env.SESSION_SECRET.length<32))throw new Error('Live mode needs SESSION_SECRET with at least 32 characters');
const secretFile=path.join(dataDir,'session-secret');if(!existsSync(secretFile))writeFileSync(secretFile,randomBytes(32).toString('hex'));
const config={mode,origin,trustProxy:process.env.TRUST_PROXY==='loopback',uploadDir,storage,clientDir:path.join(root,'dist/client'),secret:process.env.SESSION_SECRET||readFileSync(secretFile,'utf8'),
 aiKey:process.env.AI_API_KEY,aiBase:process.env.AI_BASE_URL,aiModel:process.env.AI_MODEL,visionModel:process.env.AI_VISION_MODEL,
 smtpHost:process.env.SMTP_HOST,smtpPort:Number(process.env.SMTP_PORT||587),smtpUser:process.env.SMTP_USER,smtpPass:process.env.SMTP_PASS,smtpFrom:process.env.SMTP_FROM,
 wechatAppId:process.env.WECHAT_APP_ID,wechatSecret:process.env.WECHAT_APP_SECRET,wechatOwner:process.env.WECHAT_OWNER_EMAIL?.trim().toLowerCase(),wechatName:process.env.WECHAT_ACCOUNT_NAME,wechatAuthor:process.env.WECHAT_AUTHOR,tavilyKey:process.env.TAVILY_API_KEY};
const store=createStore(path.join(dataDir,'studio.sqlite'));
const materialStore=materialBackend==='aliyun'
 ? createPostgresMaterialRepository(process.env.MATERIAL_DATABASE_URL,{ssl:process.env.MATERIAL_DATABASE_SSL==='true'})
 : feishu?.repository||createSqliteMaterialRepository(store);
await materialStore.initialize?.();
// A server restart during an external write loses the receipt; preserve uncertainty.
for(const row of store.db.prepare("SELECT id,workspace,data FROM records WHERE kind='draft'").all()){
 const d=JSON.parse(row.data);if(d.status==='syncing')store.put('draft',row.id,row.workspace,{...d,status:'uncertain',syncError:'上次同步被中断，请到微信草稿箱核实。'});
}
config.storage=storage;config.materialStore=materialStore;config.materialBackend=materialBackend;
const app=createApp(config,store),port=Number(process.env.API_PORT||4174),host=process.env.API_HOST||'127.0.0.1';
const server=app.listen(port,host,()=>console.log(`Content Studio API listening on http://${host}:${port} (${mode})`));
app.locals.classifier.resume();
const refresh=()=>{if(config.tavilyKey)app.locals.inspiration.refresh().catch(()=>{});};refresh();const timer=setInterval(refresh,30*60*1000);timer.unref();
const shutdown=()=>{clearInterval(timer);server.close(async()=>{await materialStore.close?.();store.close();process.exit(0);});};process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
