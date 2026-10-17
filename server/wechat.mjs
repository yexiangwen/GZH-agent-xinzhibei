import { AppError, inspectArticle, renderArticle } from './domain.mjs';
const locks=new Set();
export async function syncDraft(store,workspace,id,publish){
  const key=workspace+id, draft=store.get('draft',id,workspace);
  if(!draft)throw new AppError('草稿不存在。',404);
  if(draft.status==='synced')return draft;
  if(draft.status==='uncertain')throw new AppError('上次请求结果不确定，请先到微信草稿箱核实，避免重复创建。',409);
  if(locks.has(key)||draft.status==='syncing')throw new AppError('此草稿正在同步，请稍候。',409);
  if(draft.demo)throw new AppError('示例文章不能同步到公众号，请先使用真实模型生成文章。',422);
  const risks=inspectArticle(draft);
  if(risks.some(r=>r.level==='high'))throw new AppError('存在待处理风险或缺失信息，请修改后重新生成。',422);
  if(!draft.coverAssetId)throw new AppError('请为文章选择一张封面图片后再同步。',422);
  let sent=false;locks.add(key);
  store.put('draft',id,workspace,{...draft,status:'syncing',risks});
  try{
    const mediaId=await publish(()=>{sent=true;},draft);
    if(!mediaId)throw new Error('missing media id');
    return store.put('draft',id,workspace,{...draft,status:'synced',mediaId,risks,syncedAt:new Date().toISOString(),syncError:null});
  }catch(error){
    const status=sent&&!error.definitive?'uncertain':'failed';
    const message=status==='uncertain'?'微信请求结果待核实，请到公众号草稿箱检查。':(error instanceof AppError?error.message:'同步失败，文章已保留，可重试。');
    store.put('draft',id,workspace,{...draft,status,syncError:message,risks});
    throw new AppError(message,502);
  }finally{locks.delete(key);}
}
export function createWechat(config,store,materialStore={get:(id,workspace)=>store.get('material',id,workspace)}){
  let token=null,expires=0;
  const ready=user=>config.mode==='live'&&Boolean(config.wechatAppId&&config.wechatSecret&&config.wechatOwner)&&user?.email===config.wechatOwner;
  const request=async(endpoint,options={})=>{
    const response=await fetch(`https://api.weixin.qq.com/cgi-bin/${endpoint}`,{...options,signal:AbortSignal.timeout(30000)});
    if(!response.ok)throw new AppError('微信接口暂不可用。',502);
    const data=await response.json();
    if(data.errcode){const err=new AppError(`微信拒绝请求（${data.errcode}），请检查接口权限、IP 白名单或素材格式。`,502);err.definitive=true;throw err;}
    return data;
  };
  const access=async()=>{
    if(token&&Date.now()<expires)return token;
    const data=await request('stable_token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({grant_type:'client_credential',appid:config.wechatAppId,secret:config.wechatSecret,force_refresh:false})});
    if(!data.access_token)throw new AppError('微信未返回访问令牌。',502);
    token=data.access_token;expires=Date.now()+Math.max(60,(data.expires_in||7200)-300)*1000;return token;
  };
  return {
    ready,
    async publish(user,draft,onSend){
      if(!ready(user))throw new AppError('当前工作空间尚未连接公众号。请完成服务端公众号配置和登录。',503,'not_configured');
      const accessToken=await access();
      const upload=async(id,cover)=>{
        const asset=await materialStore.get(id,draft.materialWorkspace||user.workspace);
        if(!asset||asset.kind!=='image')throw new AppError('文章图片已不存在，请重新选择素材。',422);
        const bytes=await config.storage.read(asset.filename);
        const form=new FormData();form.append('media',new Blob([bytes],{type:'image/jpeg'}),'image.jpg');
        const endpoint=cover?'material/add_material':'media/uploadimg';
        return request(`${endpoint}?access_token=${encodeURIComponent(accessToken)}${cover?'&type=image':''}`,{method:'POST',body:form});
      };
      const cover=await upload(draft.coverAssetId,true);
      if(!cover.media_id)throw new AppError('封面上传失败。',502);
      const urls={};
      for(const id of new Set([draft.coverAssetId,...draft.sections.map(s=>s.imageId),draft.brandLogo?.assetId].filter(Boolean))){const image=await upload(id,false);if(!image.url)throw new AppError('正文图片上传失败。',502);urls[id]=image.url;}
      const content=renderArticle(draft,urls);
      if(content.length>=20000)throw new AppError('文章超出微信正文长度限制，请缩短内容。',422);
      onSend();
      const result=await request(`draft/add?access_token=${encodeURIComponent(accessToken)}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({articles:[{title:draft.title,author:config.wechatAuthor||'',digest:draft.digest,content,thumb_media_id:cover.media_id,need_open_comment:0,only_fans_can_comment:0}]})});
      return result.media_id;
    },
  };
}
