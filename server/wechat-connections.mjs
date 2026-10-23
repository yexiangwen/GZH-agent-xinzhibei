import { randomUUID,createHash } from 'node:crypto';
import { AppError } from './domain.mjs';

export function createWechatConnections(store,libraries,personal){
 const grantId=id=>`wechat-library:${id}`;
 const grant=id=>store.get('wechat-library-grant',grantId(id),id);
 const libraryFor=user=>user.materialWorkspace||libraries.active(user);
 const member=(user,id)=>{if(user.email==='demo@local.invalid'&&id===user.workspace)return;if(!libraries.member(user.email,id))throw new AppError('你已无法访问此素材库。',403);};
 const owner=(user,id)=>{member(user,id);if(!libraries.isOwner(user.email,id))throw new AppError('只有素材库创建者能管理团队公众号。',403);};
 const ready=row=>Boolean(row?.wechatAppId&&row?.wechatSecret);
 const personalTarget=user=>{try{const row=personal.resolve(user);return ready(row)?{scope:'personal',appId:row.wechatAppId,name:row.wechatName||'品牌公众号'}:null;}catch{return null;}};
 const key=target=>target?createHash('sha256').update(JSON.stringify([target.scope,target.libraryId,target.grantId,target.appId])).digest('hex'):'none';
 function resolve(user,target){
  if(!user)throw new AppError('请先登录。',401);
  if(!target)return null;
  if(target.scope==='personal'){
   const row=personal.resolve(user);
   if(!ready(row)||row.wechatAppId!==target.appId)throw new AppError('个人公众号已变化，请重新确认文章目标。',409);
   return {...row,credentialWorkspace:user.workspace,connectionId:key(target)};
  }
  if(target.scope!=='library')throw new AppError('无效公众号目标。',409);
  member(user,target.libraryId);
  const shared=grant(target.libraryId);
  if(!shared?.enabled||shared.grantId!==target.grantId||shared.appId!==target.appId||!libraries.isOwner(shared.ownerEmail,target.libraryId))throw new AppError('团队公众号授权已变化，请重新确认文章目标。',409);
  const row=personal.resolve({workspace:shared.ownerWorkspace,email:shared.ownerEmail});
  if(!ready(row)||row.wechatAppId!==shared.appId)throw new AppError('团队公众号配置已变化，请联系素材库创建者。',409);
  return {...row,credentialWorkspace:shared.ownerWorkspace,connectionId:key(target)};
 }
 function current(user){
  const id=libraryFor(user);member(user,id);const shared=grant(id);
  if(shared?.enabled){const target={scope:'library',libraryId:id,grantId:shared.grantId,appId:shared.appId,name:shared.name};try{resolve(user,target);return target;}catch{return null;}}
  return personalTarget(user);
 }
 function read(user,target){
  const id=target?.scope==='library'?target.libraryId:libraryFor(user);member(user,id);
  const shared=grant(id),lib=libraries.list(user).libraries.find(l=>l.id===id),canManage=libraries.isOwner(user.email,id);
  let selected=target===undefined?current(user):target,row=null,error=null;
  try{row=resolve(user,selected);}catch(e){error=e.message;}
  if(!selected&&target===undefined)error=shared?.enabled?'团队公众号配置暂不可用，请联系创建者检查。':personal.read(user).error;
  const state={workspaceId:user.workspace,contextLibraryId:libraryFor(user),configured:ready(row),scope:selected?.scope||null,name:row?.wechatName||selected?.name||'',connectionId:key(selected),libraryId:id,libraryName:lib?.name||'素材库',canManage,grantRevision:shared?.revision||'none',shared:Boolean(shared?.enabled),error,test:null};
  if(selected?.scope==='library'&&row&&shared?.test&&shared.test.configRevision===row.revision)state.test=shared.test.result;
  if(selected?.scope==='personal')state.test=personal.read(user).test;
  if(canManage){state.personalRevision=personal.read(user).revision;state.personalConfigured=Boolean(personalTarget(user));}
  return state;
 }
 const checkRevision=(id,revision)=>{const row=grant(id);if((row?.revision||'none')!==revision)throw new AppError('共享配置已变化，请刷新后重试。',409);return row;};
 const put=(id,row)=>store.put('wechat-library-grant',grantId(id),id,{...row,revision:randomUUID(),updatedAt:new Date().toISOString()});
 return {current,resolve,read,key,
  personalTarget,
  targetForDraft(user,draft){return Object.hasOwn(draft,'wechatTarget')?draft.wechatTarget:personalTarget(user);},
  share(user,id,input){owner(user,id);checkRevision(id,input.revision);if(personal.read(user).revision!==input.personalRevision)throw new AppError('个人接入配置已变化，请刷新后授权。',409);const row=personal.resolve(user);if(!ready(row))throw new AppError('请先保存自己的公众号接入配置。',422);put(id,{libraryId:id,grantId:randomUUID(),ownerWorkspace:user.workspace,ownerEmail:user.email,appId:row.wechatAppId,name:row.wechatName||'品牌公众号',enabled:true,grantedAt:new Date().toISOString(),test:null});return read({...user,materialWorkspace:id});},
  revoke(user,id,revision){owner(user,id);const row=checkRevision(id,revision);if(row)put(id,{...row,enabled:false,test:null});return read({...user,materialWorkspace:id});},
  savePersonal(user,input){
   store.db.exec('BEGIN IMMEDIATE');
   try{const before=personal.read(user).appId,result=personal.save(user,input);
    if(before!==result.appId){for(const r of store.db.prepare("SELECT data,workspace FROM records WHERE kind='wechat-library-grant'").all()){const g=JSON.parse(r.data);if(g.ownerWorkspace===user.workspace&&g.enabled)put(r.workspace,{...g,enabled:false,test:null});}}
    store.db.exec('COMMIT');return result;
   }catch(e){store.db.exec('ROLLBACK');throw e;}
  },
  recordTest(user,target,configRevision,result){const row=resolve(user,target);if(row.revision!==configRevision)throw new AppError('公众号配置已更新，请重新测试。',409);if(target.scope==='library'){const g=grant(target.libraryId);store.put('wechat-library-grant',grantId(target.libraryId),target.libraryId,{...g,test:{configRevision,result}});}else personal.recordTest(user,configRevision,result);return read(user,target);}
 };
}
