export function ImageBrandFields({branding={},onChange,readOnly=false}) {
 const role=['logo','product','other'].includes(branding.role)?branding.role:'other';
 function update(key,value) {
  if(readOnly)return;
  onChange({role,name:branding.name||'',aliases:branding.aliases||[],[key]:value,confidence:null,source:'manual'});
 }
 return <>
  <label>图片用途<select aria-label="图片用途" value={role} disabled={readOnly} onChange={event=>update('role',event.target.value)}><option value="other">普通图片</option><option value="product">产品图片</option><option value="logo">品牌 Logo</option></select><small>独立的标志图稿选「品牌 Logo」；带有小标记的产品照片选「产品图片」。</small></label>
  <label>品牌名称<input aria-label="品牌名称" value={branding.name||''} maxLength={80} readOnly={readOnly} onChange={event=>update('name',event.target.value)} placeholder="填写图片中可确认的品牌名称"/></label>
  <label>品牌别名（选填）<input aria-label="品牌别名" value={(branding.aliases||[]).join('、')} readOnly={readOnly} onChange={event=>update('aliases',event.target.value.split(/[、,，;；]/).map(name=>name.trim()).slice(0,8))} placeholder="中文名、英文名或常用简称，以逗号分隔"/><small>上传 Logo 并确认品牌后，创作对应产品文章时可自动使用；品牌名称不确定时请留空。</small></label>
 </>;
}
