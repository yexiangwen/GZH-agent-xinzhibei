import { createCipheriv,createDecipheriv,createHash,randomBytes } from 'node:crypto';
import { AppError } from './domain.mjs';
export function createSearchSettings(store,config){
 const key=createHash('sha256').update(config.secret+'search-settings-v1').digest();
 const load=workspace=>store.get('search-settings',workspace,workspace);
 const resolve=workspace=>{
  const row=load(workspace);if(!row)return config.tavilyKey||'';if(!row.key)return '';
  const cipher=createDecipheriv('aes-256-gcm',key,Buffer.from(row.key.iv,'hex'));cipher.setAAD(Buffer.from(workspace));cipher.setAuthTag(Buffer.from(row.key.tag,'hex'));
  return Buffer.concat([cipher.update(Buffer.from(row.key.data,'hex')),cipher.final()]).toString('utf8');
 };
 const read=workspace=>({configured:Boolean(resolve(workspace)),tested:Boolean(load(workspace)?.tested),source:load(workspace)?'saved':'environment'});
 return {read,resolve,
  save(workspace,input){
   const value=String(input.apiKey||'').trim();if(value.length>4096||/[\r\n]/.test(value))throw new AppError('搜索密钥格式无效。',422);
   const row=load(workspace);if(!value&&!resolve(workspace))throw new AppError('请填写 Tavily 搜索 API Key。',422);
   let encrypted=row?.key;
   if(value){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from(workspace));encrypted={iv:iv.toString('hex'),data:Buffer.concat([cipher.update(value,'utf8'),cipher.final()]).toString('hex'),tag:cipher.getAuthTag().toString('hex')};}
   if(!value&&!row)return read(workspace);
   store.put('search-settings',workspace,workspace,{key:encrypted,tested:value?false:Boolean(row?.tested)});return read(workspace);
  },
  clear(workspace){store.put('search-settings',workspace,workspace,{key:null,tested:false});return read(workspace);},
  verified(workspace,expected){if(resolve(workspace)!==expected)return;const row=load(workspace);if(row)store.put('search-settings',workspace,workspace,{...row,tested:true});}
 };
}
