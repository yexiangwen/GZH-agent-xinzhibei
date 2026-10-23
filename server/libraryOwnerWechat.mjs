import {AppError} from './domain.mjs';
import {randomUUID} from 'node:crypto';

// Extend the deployed connection manager, retaining its encrypted credentials,
// explicit grants, revocation, pinned draft targets and permission checks.
export function withLibraryOwnerWechat(base,{store,libraries,personal}){
 const automatic=target=>target?.scope==='library'&&target.grantId?.startsWith('owner-auto:');
 const grant=id=>store.get('wechat-library-grant',`wechat-library:${id}`,id);
 const ready=row=>Boolean(row?.wechatAppId&&row?.wechatSecret);
 function context(user,id){
  if(!user||user.email==='demo@local.invalid')throw new AppError('请先用邮箱登录。',401);
  id ||= user.materialWorkspace||libraries.active(user);
  if(!libraries.member(user.email,id))throw new AppError('你已无法访问此素材库。',403);
  const library=store.db.prepare('SELECT id,name,owner_email FROM material_libraries WHERE id=?').get(id);
  const owner=library&&store.db.prepare('SELECT email,workspace FROM users WHERE email=?').get(library.owner_email);
  if(!owner||!libraries.isOwner(owner.email,id))throw new AppError('素材库创建者账号暂不可用。',409);
  return {library,owner};
 }
 const shared=Object.create(base);
 shared.current=user=>{
  if(user?.email==='demo@local.invalid')return base.current(user);
  const {library,owner}=context(user),existing=grant(library.id);
  // A saved revocation must never be undone merely by reading the default.
  if(existing)return existing.enabled?base.current({...user,materialWorkspace:library.id}):null;
  const target=base.personalTarget(owner);
  return target?{...target,scope:'library',libraryId:library.id,grantId:'owner-auto:'+owner.workspace}:null;
 };
 shared.resolve=(user,target)=>{
  if(!automatic(target))return base.resolve(user,target);
  const {library,owner}=context(user,target.libraryId),existing=grant(library.id),row=personal.resolve(owner);
  if(existing||target.grantId!=='owner-auto:'+owner.workspace||!ready(row)||row.wechatAppId!==target.appId)throw new AppError('素材库公众号授权或绑定已变化，请刷新后重新确认文章目标。',409);
  return {...row,credentialWorkspace:owner.workspace,connectionId:base.key(target)};
 };
 shared.read=(user,target)=>{
  if(user?.email==='demo@local.invalid')return base.read(user,target);
  const selected=target===undefined?shared.current(user):target;
  const info=context(user,selected?.scope==='library'?selected.libraryId:undefined);
  const state=base.read(user,selected);
  if(automatic(selected)){
   let row=null,error=null;try{row=shared.resolve(user,selected);}catch(e){error=e.message;}
   const last=store.get('wechat-library-owner-test',`wechat-owner-test:${info.library.id}`,info.library.id);
   return {...state,configured:ready(row),name:row?.wechatName||selected.name||'创建者的公众号',shared:true,ownerEmail:info.owner.email,error,test:row&&last?.configRevision===row.revision&&last.appId===row.wechatAppId?last.result:null};
  }
  return {...state,ownerEmail:selected?.scope==='personal'?user.email:info.owner.email,...(!selected?{error:'素材库创建者尚未连接公众号，或已停用共享授权。'}:{})};
 };
 shared.targetForDraft=(user,draft)=>Object.hasOwn(draft,'wechatTarget')?base.targetForDraft(user,draft):shared.current({...user,materialWorkspace:draft.materialWorkspace||user.workspace});
 shared.recordTest=(user,target,revision,result)=>{
  if(!automatic(target))return base.recordTest(user,target,revision,result);
  const row=shared.resolve(user,target);
  if(row.revision!==revision)throw new AppError('公众号配置已更新，请重新测试。',409);
  store.put('wechat-library-owner-test',`wechat-owner-test:${target.libraryId}`,target.libraryId,{configRevision:revision,appId:row.wechatAppId,result});
  return shared.read(user,target);
 };
 shared.share=(user,id,input)=>{base.share(user,id,input);return shared.read({...user,materialWorkspace:id});};
 shared.revoke=(user,id,revision)=>{
  base.revoke(user,id,revision);
  if(!grant(id))store.put('wechat-library-grant',`wechat-library:${id}`,id,{libraryId:id,enabled:false,revision:randomUUID(),updatedAt:new Date().toISOString()});
  return shared.read({...user,materialWorkspace:id});
 };
 return shared;
}
