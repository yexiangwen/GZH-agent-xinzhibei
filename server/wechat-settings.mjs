import { createCipheriv,createDecipheriv,hkdfSync,randomBytes,randomUUID } from 'node:crypto';
import { AppError } from './domain.mjs';
export function createWechatSettings(store,config){
 const key=Buffer.from(hkdfSync('sha256',Buffer.from(config.secret),Buffer.from('studio-wechat-settings'),Buffer.from('secret-v1'),32));
 const load=user=>store.get('wechat-settings',`wechat-settings:${user.workspace}`,user.workspace);
 const initial=()=>({revision:'environment',appId:'',name:'',author:'',key:null,test:null});
 const encrypt=(secret,workspace)=>{const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);c.setAAD(Buffer.from(workspace));return {iv:iv.toString('base64'),data:Buffer.concat([c.update(secret,'utf8'),c.final()]).toString('base64'),tag:c.getAuthTag().toString('base64')};};
 const decrypt=(secret,workspace)=>{if(!secret)return '';try{const c=createDecipheriv('aes-256-gcm',key,Buffer.from(secret.iv,'base64'));c.setAAD(Buffer.from(workspace));c.setAuthTag(Buffer.from(secret.tag,'base64'));return Buffer.concat([c.update(Buffer.from(secret.data,'base64')),c.final()]).toString('utf8');}catch{throw new AppError('公众号密钥无法读取，请重新填写 AppSecret。',422);}};
 const resolve=user=>{if(!user)return null;const row=load(user);if(row)return {revision:row.revision,wechatAppId:row.appId,wechatSecret:decrypt(row.key,user.workspace),wechatName:row.name,wechatAuthor:row.author};if(user.email===config.wechatOwner&&config.wechatAppId&&config.wechatSecret)return {revision:'environment',wechatAppId:config.wechatAppId,wechatSecret:config.wechatSecret,wechatName:config.wechatName||'',wechatAuthor:config.wechatAuthor||''};return null;};
 const read=user=>{const row=load(user)||initial();let resolved=null,error=null;try{resolved=resolve(user);}catch(e){error=e.message;}return {revision:row.revision,appId:resolved?.wechatAppId||row.appId,name:resolved?.wechatName||row.name,author:resolved?.wechatAuthor||row.author,configured:Boolean(resolved?.wechatAppId&&resolved?.wechatSecret),secretConfigured:Boolean(resolved?.wechatSecret),test:row.test,error};};
 const edit=(user,revision)=>{const row=load(user)||initial();if(row.revision!==revision)throw new AppError('公众号配置已更新，请刷新后重试。',409);return row;};
 const write=(user,row)=>{store.put('wechat-settings',`wechat-settings:${user.workspace}`,user.workspace,{...row,revision:randomUUID()});return read(user);};
 const field=(value,label,max)=>{if(typeof value!=='string'||value.length>max||/[\r\n\x00]/.test(value))throw new AppError(`${label}格式无效。`,422);return value.trim();};
 return {read,resolve,
 save(user,input){const old=edit(user,input.revision),appId=field(input.appId,'AppID',100),secret=field(input.appSecret??'','AppSecret',512),name=field(input.name??'','公众号名称',100),author=field(input.author??'','作者',50);
 if(!/^wx[a-zA-Z0-9]{6,98}$/.test(appId))throw new AppError('请填写以 wx 开头的有效 AppID。',422);
 if(!secret&&appId!==(resolve(user)?.wechatAppId||''))throw new AppError('新增或更换 AppID 时，请同时填写 AppSecret。',422);
 const existing=secret||resolve(user)?.wechatSecret;if(!existing)throw new AppError('请填写 AppSecret。',422);
 return write(user,{appId,name,author,key:encrypt(existing,user.workspace),test:null});},
 recordTest(user,revision,result){let row=edit(user,revision);if(!load(user)){const effective=resolve(user);if(effective)row={...row,appId:effective.wechatAppId,name:effective.wechatName,author:effective.wechatAuthor,key:encrypt(effective.wechatSecret,user.workspace)};}return write(user,{...row,test:result});}
 };
}

