import { z } from 'zod';
const color=z.string().regex(/^#[0-9a-fA-F]{6}$/);
export const layoutSchema=z.object({
 version:z.literal(1).default(1),bodyFontSize:z.number().min(12).max(22).default(16),lineHeight:z.number().min(1.2).max(2.8).default(1.9),
 textColor:color.default('#303632'),accentColor:color.default('#376747'),paragraphGap:z.number().min(0).max(40).default(18),padding:z.number().min(0).max(32).default(12),
 textAlign:z.enum(['left','justify','center']).default('left'),indent:z.boolean().default(false),
 headingFontSize:z.number().min(16).max(32).default(20),headingWeight:z.enum(['normal','bold']).default('bold'),headingAlign:z.enum(['left','center']).default('left'),headingDecoration:z.enum(['none','left-border','underline','color-block']).default('left-border'),headingGap:z.number().min(12).max(60).default(28),divider:z.boolean().default(false),
 imageRadius:z.number().min(0).max(24).default(4),imageGap:z.number().min(0).max(40).default(18),imagePosition:z.enum(['before','after']).default('after'),
 digestFontSize:z.number().min(12).max(20).default(15),digestColor:color.default('#7b857b'),digestGap:z.number().min(8).max(40).default(24),
}).strict();
export const normalizeLayout=input=>layoutSchema.parse(input||{});
const escape=(value='')=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function layoutStyles(input){
 const s=normalizeLayout(input);
 return {body:`font-size:${s.bodyFontSize}px;line-height:${s.lineHeight};color:${s.textColor};padding:8px ${s.padding}px;text-align:${s.textAlign};overflow-wrap:anywhere;`,
 heading:`font-size:${s.headingFontSize}px;font-weight:${s.headingWeight};color:${s.accentColor};text-align:${s.headingAlign};margin:${s.headingGap}px 0 16px;line-height:1.5;${s.headingDecoration==='left-border'?`border-left:4px solid ${s.accentColor};padding-left:12px;`:s.headingDecoration==='underline'?`border-bottom:2px solid ${s.accentColor};padding-bottom:8px;`:s.headingDecoration==='color-block'?`background-color:${s.accentColor};color:#ffffff;padding:10px 14px;`:''}`,
 paragraph:`margin:0 0 ${s.paragraphGap}px;text-indent:${s.indent?'2em':'0'};`,image:`max-width:100%;height:auto;display:block;border-radius:${s.imageRadius}px;margin:${s.imageGap}px auto;`,digest:`font-size:${s.digestFontSize}px;color:${s.digestColor};margin:0 0 ${s.digestGap}px;`,divider:`border:0;border-top:1px solid ${s.accentColor};margin:${s.headingGap}px 0;`};
}
export function renderLayoutBody(article,imageUrls={},options={}){
 const rule=normalizeLayout(article.templateSnapshot),style=layoutStyles(rule);
 const usedUrls=new Set();
 const safeUrl=raw=>{const local=typeof raw==='string'&&(/^\/api\/materials\/[a-zA-Z0-9-]+\/file$/.test(raw)||/^\/api\/drafts\/[a-zA-Z0-9-]+\/brand-logo$/.test(raw)||/^\/assets\/[a-zA-Z0-9_-]+\.(?:png|jpg|jpeg|webp)$/.test(raw));if(!local&&!['http:','https:'].includes(new URL(raw).protocol))throw new Error('无效图片地址');return local?raw:new URL(raw).href;};
 const image=id=>{
  if(!id)return '';
  if(options.placeholderImages)return `<div style="height:130px;background:#edf1ed;color:#7b857b;display:flex;align-items:center;justify-content:center;border-radius:${rule.imageRadius}px;margin:${rule.imageGap}px 0;">图片位置</div>`;
  const value=imageUrls[id];if(!value)return '';const raw=safeUrl(value);if(usedUrls.has(raw))return '';usedUrls.add(raw);
  return `<img src="${escape(raw)}" style="${style.image}" alt="文章配图" />`;
 };
 const logo=article.brandLogo,logoUrl=logo?.assetId&&imageUrls[logo.assetId];
 const brand=logoUrl?`<section style="margin:20px 0;padding:12px 0;border-top:1px solid #e5e9e6;"><p style="font-size:12px;color:#6b756e;margin:0 0 10px;">产品品牌 · ${escape(logo.brandName)}</p><img src="${escape(safeUrl(logoUrl))}" style="max-width:120px;max-height:50px;object-fit:contain;display:block;" alt="${escape(logo.brandName)} Logo" /></section>`:'';
 return `<section style="${style.body}">${image(article.coverAssetId)}${article.digest?`<p style="${style.digest}">${escape(article.digest)}</p>`:''}${article.sections.map((section,index)=>{
  const img=section.imageId!==article.coverAssetId?image(section.imageId):'';
  const text=section.text.split(/\n+/).filter(Boolean).map(p=>`<p style="${style.paragraph}">${escape(p)}</p>`).join('');
  return `${index&&rule.divider?`<hr style="${style.divider}"/>`:''}${section.heading?`<h2 style="${style.heading}">${escape(section.heading)}</h2>`:''}${rule.imagePosition==='before'?img:''}${text}${rule.imagePosition==='after'?img:''}`;
 }).join('')}${brand}</section>`;
}
