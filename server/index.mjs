import 'dotenv/config';
import { mkdirSync,existsSync,readFileSync,writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from './store.mjs';
import { createApp } from './app.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),dataDir=path.join(root,'.data'),uploadDir=path.join(dataDir,'uploads');
mkdirSync(uploadDir,{recursive:true});
const mode=process.env.APP_MODE||'demo',origin=process.env.APP_ORIGIN||'http://127.0.0.1:4173';
if(!['demo','live'].includes(mode))throw new Error('APP_MODE must be demo or live');
if(mode==='live'&&(!process.env.SESSION_SECRET||process.env.SESSION_SECRET.length<32))throw new Error('Live mode needs SESSION_SECRET with at least 32 characters');
const secretFile=path.join(dataDir,'session-secret');if(!existsSync(secretFile))writeFileSync(secretFile,randomBytes(32).toString('hex'));
const config={mode,origin,trustProxy:process.env.TRUST_PROXY==='loopback',uploadDir,clientDir:path.join(root,'dist/client'),secret:process.env.SESSION_SECRET||readFileSync(secretFile,'utf8'),
 aiKey:process.env.AI_API_KEY,aiBase:process.env.AI_BASE_URL,aiModel:process.env.AI_MODEL,visionModel:process.env.AI_VISION_MODEL,
 smtpHost:process.env.SMTP_HOST,smtpPort:Number(process.env.SMTP_PORT||587),smtpUser:process.env.SMTP_USER,smtpPass:process.env.SMTP_PASS,smtpFrom:process.env.SMTP_FROM,
 wechatAppId:process.env.WECHAT_APP_ID,wechatSecret:process.env.WECHAT_APP_SECRET,wechatOwner:process.env.WECHAT_OWNER_EMAIL?.trim().toLowerCase(),wechatName:process.env.WECHAT_ACCOUNT_NAME,wechatAuthor:process.env.WECHAT_AUTHOR,tavilyKey:process.env.TAVILY_API_KEY};
const store=createStore(path.join(dataDir,'studio.sqlite'));
// A server restart during an external write loses the receipt; preserve uncertainty.
for(const row of store.db.prepare("SELECT id,workspace,data FROM records WHERE kind='draft'").all()){
 const d=JSON.parse(row.data);if(d.status==='syncing')store.put('draft',row.id,row.workspace,{...d,status:'uncertain',syncError:'上次同步被中断，请到微信草稿箱核实。'});
}
const app=createApp(config,store),port=Number(process.env.API_PORT||4174);
const server=app.listen(port,'127.0.0.1',()=>console.log(`Content Studio API listening on http://127.0.0.1:${port} (${mode})`));
const refresh=()=>{if(config.tavilyKey)app.locals.inspiration.refresh().catch(()=>{});};refresh();const timer=setInterval(refresh,30*60*1000);timer.unref();
const shutdown=()=>{clearInterval(timer);server.close(()=>{store.close();process.exit(0);});};process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
