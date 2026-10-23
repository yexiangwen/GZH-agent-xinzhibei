import { createCipheriv,createDecipheriv,hkdfSync,randomBytes,randomUUID } from 'node:crypto';
import { AppError } from './domain.mjs';

export const providerDefaults={
 gemini:'https://generativelanguage.googleapis.com/v1beta/openai',
 anthropic:'https://api.anthropic.com/v1',openai:'https://api.openai.com/v1',
 deepseek:'https://api.deepseek.com/v1',glm:'https://open.bigmodel.cn/api/paas/v4',
};
function providerName(provider){if(!Object.hasOwn(providerDefaults,provider))throw new AppError('请选择有效的模型供应商。',422);return provider;}
function field(value,label,max,required=false){if(typeof value!=='string'||value.length>max||(required&&!value.trim()))throw new AppError(`${label}填写不完整或超出长度限制。`,422);return value.trim();}
export function normalizeModelBase(value){
 const raw=field(value,'API 地址',2048,true);let url;
 try{url=new URL(raw);}catch{throw new AppError('请输入有效的 API 根地址。',422);}
 if((url.protocol!=='https:'&&!(url.protocol==='http:'&&['localhost','127.0.0.1'].includes(url.hostname)))||url.username||url.password||url.search||url.hash||raw.includes('?')||raw.includes('#'))throw new AppError('API 地址需使用 HTTPS（本机代理可使用 HTTP），且不能包含账号、查询参数或片段。',422);
 return url.href.replace(/\/+$/,'');
}

export function createModelSettings(store,config){
 const serverManaged=config.mode==='live';
 const serverProvider=Object.hasOwn(providerDefaults,config.aiProvider)?config.aiProvider:(/^gemini-/i.test(config.aiModel||'')?'gemini':/deepseek/i.test(config.aiModel||'')?'deepseek':'openai');
 // Gemini can use its official defaults; explicit proxy URLs and model IDs win.
 // Never reuse a saved DeepSeek key when switching the server provider.
 config={...config,aiBase:config.aiBase||(serverProvider==='gemini'?providerDefaults.gemini:undefined),aiModel:config.aiModel||(serverProvider==='gemini'?'gemini-3.8-flash':undefined)};
 const serverConfig=()=>({provider:serverProvider,managed:true,aiKey:config.aiKey,aiBase:config.aiBase,aiModel:config.aiModel,visionModel:config.visionModel});
 const requireWorkspaceSettings=()=>{if(serverManaged)throw new AppError('正式网站的模型由服务器统一提供，无需填写 API Key。',403);};
 const key=Buffer.from(hkdfSync('sha256',Buffer.from(config.secret),Buffer.from('studio-model-settings'),Buffer.from('api-key-encryption-v1'),32));
 const id=workspace=>`model-settings:${workspace}`;
 const load=workspace=>store.get('model-settings',id(workspace),workspace);
 const initial=()=>({revision:'environment',activeProvider:null,providers:{}});
 const encrypt=(value,workspace,provider)=>{const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from(`${workspace}:${provider}`));const data=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);return {iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:data.toString('base64')};};
 const decrypt=(value,workspace,provider)=>{
  if(!value)return '';
  try{const cipher=createDecipheriv('aes-256-gcm',key,Buffer.from(value.iv,'base64'));cipher.setAAD(Buffer.from(`${workspace}:${provider}`));cipher.setAuthTag(Buffer.from(value.tag,'base64'));return Buffer.concat([cipher.update(Buffer.from(value.data,'base64')),cipher.final()]).toString('utf8');}
  catch{throw new AppError('已保存的模型密钥无法解密，请重新填写 API Key。',422,'key_unreadable');}
 };
 const read=workspace=>{
  if(serverManaged)return {
   revision:'server-managed',source:'server',serverManaged:true,activeProvider:serverProvider,
   providers:Object.fromEntries(Object.entries(providerDefaults).map(([provider,baseUrl])=>[provider,{baseUrl,model:provider===serverProvider?config.aiModel||'':'',visionModel:provider===serverProvider?config.visionModel||'':'',keyConfigured:provider===serverProvider&&Boolean(config.aiKey),keyError:null,test:null}])),
   environmentConfigured:Boolean(config.aiKey&&config.aiBase&&config.aiModel),environmentVisionConfigured:Boolean(config.aiKey&&config.aiBase&&config.visionModel),environmentModel:config.aiModel||null,environmentVisionModel:config.visionModel||null,
  };
  const saved=load(workspace),state=saved||initial(),providers={};
  for(const [provider,baseUrl]of Object.entries(providerDefaults)){
   const row=state.providers[provider];let keyConfigured=false,keyError=null;
   try{keyConfigured=Boolean(decrypt(row?.key,workspace,provider));}catch(e){keyError=e.message;}
   providers[provider]={baseUrl:row?.baseUrl||baseUrl,model:row?.model||'',visionModel:row?.visionModel||'',keyConfigured,keyError,test:row?.test||null};
  }
  return {revision:state.revision,source:saved?'workspace':'environment',activeProvider:state.activeProvider,providers,environmentConfigured:!saved&&Boolean(config.aiKey&&config.aiBase&&config.aiModel),environmentModel:!saved?config.aiModel||null:null};
 };
 const edit=(workspace,revision)=>{const state=load(workspace)||initial();if(revision!==state.revision)throw new AppError('模型设置已发生变化，请刷新后重试。',409);return state;};
 const write=(workspace,state)=>{store.put('model-settings',id(workspace),workspace,{...state,revision:randomUUID()});return read(workspace);};
 return {
  read,
  save(workspace,provider,input){
   requireWorkspaceSettings();
   providerName(provider);const state=edit(workspace,input.revision),old=state.providers[provider]||{};
   const baseUrl=normalizeModelBase(input.baseUrl),model=field(input.model,'文章模型',200,true),visionModel=field(input.visionModel??'','图片理解模型',200);
   const apiKey=field(input.apiKey??'','API Key',4096);if(/[\r\n]/.test(apiKey))throw new AppError('API Key 不能包含换行。',422);
   const changed=baseUrl!==old.baseUrl||model!==old.model||visionModel!==old.visionModel||Boolean(apiKey);
   return write(workspace,{...state,providers:{...state.providers,[provider]:{baseUrl,model,visionModel,key:apiKey?encrypt(apiKey,workspace,provider):old.key,test:changed?null:old.test||null}}});
  },
  clearKey(workspace,provider,revision){requireWorkspaceSettings();providerName(provider);const state=edit(workspace,revision);return write(workspace,{...state,activeProvider:state.activeProvider===provider?null:state.activeProvider,providers:{...state.providers,[provider]:{...state.providers[provider],key:null,test:null}}});},
  activate(workspace,provider,revision){requireWorkspaceSettings();const state=edit(workspace,revision);if(provider!==null){providerName(provider);const row=state.providers[provider];if(!row?.baseUrl||!row.model||!decrypt(row.key,workspace,provider))throw new AppError('请先保存 API 地址、密钥和文章模型。',422);}return write(workspace,{...state,activeProvider:provider});},
  resolve(workspace){
   if(serverManaged)return serverConfig();
   const state=load(workspace);if(!state)return {provider:serverProvider,aiKey:config.aiKey,aiBase:config.aiBase,aiModel:config.aiModel,visionModel:config.visionModel};
   if(!state.activeProvider)return {};
   const provider=state.activeProvider,row=state.providers[provider];return {provider,aiKey:decrypt(row.key,workspace,provider),aiBase:row.baseUrl,aiModel:row.model,visionModel:row.visionModel};
  },
  serverConfig(){if(!serverManaged)throw new AppError('当前使用独立工作空间配置。',403);return serverConfig();},
  providerConfig(workspace,provider,revision){requireWorkspaceSettings();providerName(provider);const state=edit(workspace,revision),row=state.providers[provider];if(!row)throw new AppError('请先保存供应商配置。',422);const aiKey=decrypt(row.key,workspace,provider);if(!aiKey)throw new AppError('请先填写并保存 API Key。',422);return {provider,aiKey,aiBase:row.baseUrl,aiModel:row.model,visionModel:row.visionModel};},
  recordTest(workspace,provider,revision,result){requireWorkspaceSettings();providerName(provider);const state=edit(workspace,revision);return write(workspace,{...state,providers:{...state.providers,[provider]:{...state.providers[provider],test:result}}});},
 };
}
