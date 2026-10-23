import { AppError, inspectArticle, renderArticle } from './domain.mjs';
const locks=new Set();
export async function syncDraft(store,workspace,id,publish){
 const accountDraftStore=store;store=store.forDraftSync?.(id,workspace)||store;
  const key=workspace+id, draft=store.get('draft',id,workspace);
  if(!draft)throw new AppError('草稿不存在。',404);
  if(draft.status==='synced')return draft;
  if(draft.status==='uncertain')throw new AppError('上次请求结果不确定，请先到微信草稿箱核实，避免重复创建。',409);
  if(locks.has(key)||draft.status==='syncing')throw new AppError('此草稿正在同步，请稍候。',409);
  if(draft.demo)throw new AppError('示例文章不能同步到公众号，请先使用真实模型生成文章。',422);
  const risks=inspectArticle(draft);
  if(!draft.coverAssetId)throw new AppError('请为文章选择一张封面图片后再同步。',422);
  let sent=false,saved;locks.add(key);
  store.put('draft',id,workspace,{...draft,status:'syncing',risks});
  try{
    const mediaId=await publish(()=>{store.assertMaySend?.();sent=true;},draft);
    if(!mediaId)throw new Error('missing media id');
    saved=store.put('draft',id,workspace,{...draft,status:'synced',mediaId,risks,syncedAt:new Date().toISOString(),syncError:null});
  }catch(error){
    const status=sent&&!error.definitive?'uncertain':'failed';
    const message=status==='uncertain'?'微信请求结果待核实，请到公众号草稿箱检查。':(error instanceof AppError?error.message:'同步失败，文章已保留，可重试。');
    store.put('draft',id,workspace,{...draft,status,syncError:message,risks});
    throw new AppError(message,502);
  }finally{locks.delete(key);}
 if(store.mayReturn&&!store.mayReturn())throw new AppError('同步结果已记录，请返回原素材库查看。',403);return saved;
}
export function createWechat(config,store,materialStore={get:(id,workspace)=>store.get('material',id,workspace)}){
  const tokens=new Map();
  const settings=(user,draft)=>config.connectionFor?config.connectionFor(user,draft):config.wechatSettings?.resolve(user)||(!config.wechatSettings&&user?.email===config.wechatOwner?config:null);
  const ready=(user,draft)=>{try{const row=settings(user,draft);return config.mode==='live'&&Boolean(row?.wechatAppId&&row?.wechatSecret);}catch{return false;}};
  const request=async(endpoint,options={})=>{
    const response=await fetch(`https://api.weixin.qq.com/cgi-bin/${endpoint}`,{...options,redirect:'error',signal:AbortSignal.timeout(30000)});
    if(!response.ok)throw new AppError('微信接口暂不可用。',502);
    const data=await response.json();
    if(data.errcode){const err=new AppError(`微信拒绝请求（${data.errcode}），请检查接口权限、IP 白名单或素材格式。`,502);err.definitive=true;throw err;}
    return data;
  };
  const access=async(user,row)=>{
    row ||= settings(user);if(!row?.wechatSecret)throw new AppError('请先保存公众号配置。',422);
    const owner=row.credentialWorkspace||user.workspace;const cacheKey=owner+':'+row.wechatAppId+':'+(row.revision||'environment');const cached=tokens.get(owner);
    if(cached?.key===cacheKey&&Date.now()<cached.expires)return cached.token;
    const data=await request('stable_token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({grant_type:'client_credential',appid:row.wechatAppId,secret:row.wechatSecret,force_refresh:false})});
    if(!data.access_token)throw new AppError('微信未返回访问令牌。',502);
    tokens.set(owner,{key:cacheKey,token:data.access_token,expires:Date.now()+Math.max(60,(data.expires_in||7200)-300)*1000});return data.access_token;
  };
  return {
    ready,
    async test(user,draft,validate=()=>{}){validate();const connection=settings(user,draft),token=await access(user,connection);const data=await request(`draft/count?access_token=${encodeURIComponent(token)}`);validate();if(!Number.isFinite(data.total_count))throw new AppError('微信未返回有效草稿权限检查结果，请稍后重试。',502);},
    async publish(user,draft,onSend,validate=()=>{}){
      validate();
      if(!ready(user,draft))throw new AppError('当前工作空间尚未连接公众号。请在设置中填写接入信息并登录。',503,'not_configured');
      const connection=settings(user,draft);const accessToken=await access(user,connection);
      const validateConnection=()=>{validate();const current=settings(user,draft);if(!current||current.revision!==connection.revision||current.wechatAppId!==connection.wechatAppId||current.wechatSecret!==connection.wechatSecret||current.connectionId!==connection.connectionId)throw new AppError('公众号配置已更新，请确认接入账号后重试。',409);};
      const upload=async(id,cover)=>{
        validateConnection();
        const asset=await materialStore.get(id,draft.materialWorkspace||user.workspace);
        if(!asset||asset.kind!=='image')throw new AppError('文章图片已不存在，请重新选择素材。',422);
        validateConnection();
        const bytes=await config.storage.read(asset.filename);
        const form=new FormData();form.append('media',new Blob([bytes],{type:'image/jpeg'}),'image.jpg');
        const endpoint=cover?'material/add_material':'media/uploadimg';
        validateConnection();
        return request(`${endpoint}?access_token=${encodeURIComponent(accessToken)}${cover?'&type=image':''}`,{method:'POST',body:form});
      };
      const cover=await upload(draft.coverAssetId,true);
      if(!cover.media_id)throw new AppError('封面上传失败。',502);
      const urls={};
      for(const id of new Set([draft.coverAssetId,...draft.sections.map(s=>s.imageId),draft.brandLogo?.assetId].filter(Boolean))){const image=await upload(id,false);if(!image.url)throw new AppError('正文图片上传失败。',502);urls[id]=image.url;}
      const content=renderArticle(draft,urls);
      if(content.length>=20000)throw new AppError('文章超出微信正文长度限制，请缩短内容。',422);
      validateConnection();
      onSend();
      const result=await request(`draft/add?access_token=${encodeURIComponent(accessToken)}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({articles:[{title:draft.title,author:connection.wechatAuthor||'',digest:draft.digest,content,thumb_media_id:cover.media_id,need_open_comment:0,only_fans_can_comment:0}]})});
      return result.media_id;
    },
  };
}
