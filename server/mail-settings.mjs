import { lookup } from 'node:dns/promises';
import nodemailer from 'nodemailer';
import { createCipheriv,createDecipheriv,createHash,randomBytes } from 'node:crypto';
import { AppError } from './domain.mjs';

export function createMailSettings(store,config,transport=nodemailer.createTransport,resolveHost=lookup){
 const key=createHash('sha256').update(config.secret+'smtp-settings-v1').digest();
 const load=()=>store.get('mail-settings','smtp','server');
 const encrypt=value=>{const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return {iv:iv.toString('hex'),data:Buffer.concat([c.update(value,'utf8'),c.final()]).toString('hex'),tag:c.getAuthTag().toString('hex')};};
 const decrypt=value=>{if(!value)return '';const c=createDecipheriv('aes-256-gcm',key,Buffer.from(value.iv,'hex'));c.setAuthTag(Buffer.from(value.tag,'hex'));return Buffer.concat([c.update(Buffer.from(value.data,'hex')),c.final()]).toString('utf8');};
 const resolve=()=>{const s=load();return s?{...s,password:decrypt(s.password)}:{host:config.smtpHost||'',port:config.smtpPort||587,user:config.smtpUser||'',password:config.smtpPass||'',from:config.smtpFrom||''};};
 const read=()=>{const s=resolve();return {host:s.host,port:s.port,user:s.user,from:s.from,passwordConfigured:Boolean(s.password),configured:Boolean(s.host&&s.from),tested:Boolean(s.tested),source:load()?'saved':'environment'};};
 const client=async()=>{const s=resolve();if(!s.host||!s.from)throw new AppError('邮件服务尚未配置，请先保存 SMTP 设置。',503);const resolved=await resolveHost(s.host);return {s,mail:transport({host:resolved.address,tls:{servername:s.host},port:s.port,secure:s.port===465,requireTLS:s.port!==465,auth:s.user?{user:s.user,pass:s.password}:undefined,connectionTimeout:15000,greetingTimeout:15000,socketTimeout:20000})};};
 return {read,
  save(input){const old=load(),host=String(input.host||'').trim(),user=String(input.user||'').trim(),from=String(input.from||'').trim(),port=Number(input.port),password=String(input.password||'');
   if(!/^[a-zA-Z0-9.-]+$/.test(host)||host.length>253)throw new AppError('请输入 SMTP 服务器域名。',422);
   if(!Number.isInteger(port)||port<1||port>65535)throw new AppError('请输入有效端口。',422);
   if(!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(from))throw new AppError('请输入有效的发件邮箱。',422);
   if(user.length>254||password.length>4096||/[\r\n]/.test(user+password))throw new AppError('邮箱账号或授权码格式无效。',422);
   const retained=old?.password|| (config.smtpPass?encrypt(config.smtpPass):null);
   if(user&&!password&&!retained)throw new AppError('请填写邮箱授权码或 SMTP 密码。',422);
   store.put('mail-settings','smtp','server',{host,port,user,from,password:password?encrypt(password):retained,tested:false});return read();
  },
  async test(){const {mail}=await client();try{await mail.verify();}catch{throw new AppError('SMTP 连接失败，请检查服务器、端口、账号及授权码。',502);}finally{mail.close?.();}const s=load();if(s)store.put('mail-settings','smtp','server',{...s,tested:true});return read();},
  async send(email,code){const {s,mail}=await client();try{await mail.sendMail({from:s.from,to:email,subject:'内容工作台 · 登录验证码',text:`你的登录验证码是 ${code}，1 分钟内有效。如未及时收到或验证码已过期，请返回登录页面重新发送；重新发送后，请使用最新一封邮件中的验证码。如非本人操作，请忽略此邮件。`});}finally{mail.close?.();}},
  async sendMessage({to,subject,text,html}){const {s,mail}=await client();try{await mail.sendMail({from:s.from,to,subject,text,html});}finally{mail.close?.();}}
 };
}
