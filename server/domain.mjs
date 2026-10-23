import { renderLayoutBody } from '../shared/article-layout.mjs';
import { z } from 'zod';

export class AppError extends Error {
  constructor(message, status=400, code='invalid_request') { super(message); this.status=status; this.code=code; }
}
const schema=z.object({
  title:z.string().trim().min(1).max(64), digest:z.string().trim().min(1).max(120),
  coverAssetId:z.string().nullable().default(null),
  sections:z.array(z.object({heading:z.string().max(80).default(''),text:z.string().trim().min(1).max(6000),imageId:z.string().nullable().default(null)})).min(1).max(20),
  missingFacts:z.array(z.string().max(200)).max(30).default([]), sources:z.array(z.string()).max(30).default([]),
  reviewNotes:z.array(z.string().trim().min(1).max(300)).max(30).default([]),
});
export function parseArticle(input,assets=[]) {
  const parsed=schema.safeParse(input);
  if(!parsed.success) throw new AppError('文章结构不完整，请重新生成。',422);
  const a=parsed.data, ids=new Set(assets.map(x=>x.id)), images=new Set(assets.filter(x=>x.kind==='image').map(x=>x.id));
  if(a.sources.some(id=>!ids.has(id)) || [a.coverAssetId,...a.sections.map(x=>x.imageId)].some(id=>id&&!images.has(id))) throw new AppError('文章引用了未选择的素材，请重新生成。',422);
  return a;
}
const rules=[
  {code:'absolute',level:'high',pattern:/国家级|最高级|最佳|全网第一|行业第一|全球第一|史上最|最值得入手/g,message:'绝对化或排名表述需要结合语境与适用规则复核。',suggestion:'改用具体、可验证的产品特点。'},
  {code:'medical',level:'high',pattern:/治愈|根治|药到病除|包治|永久有效|零副作用/g,message:'涉及疗效或保证性承诺，需核实产品类别与批准依据。',suggestion:'删除无依据功效承诺，并核对该行业广告要求。'},
  {code:'evidence',level:'medium',pattern:/\d+(?:\.\d+)?\s*%|销量|检测证明|专家推荐|专利/g,message:'数据、排名、检测或专利信息需要核对出处和适用范围。',suggestion:'补充真实来源、条件和有效期限。'},
];
export function inspectArticle(a) {
  const fields=[['标题',a.title],['摘要',a.digest],...a.sections.flatMap((s,i)=>[[`第 ${i+1} 节标题`,s.heading],[`第 ${i+1} 节`,s.text]])];
  const risks=[];
  for(const [location,text] of fields) for(const rule of rules) {
    const matches=[...new Set(text.match(rule.pattern)||[])];
    for(const match of matches) risks.push({code:rule.code,level:rule.level,text:match,location,message:rule.message,suggestion:rule.suggestion});
  }
  for(const fact of a.missingFacts||[]) risks.push({code:'missing-fact',level:'high',text:fact,location:'待审核',message:'此项必要信息尚未核实，可先存入草稿箱；发布前请补充可靠资料并核实。',suggestion:'补充资料后重新生成，核对正文与资料是否一致。'});
  for(const note of a.reviewNotes||[]) risks.push({code:'review-note',level:'medium',text:note,location:'待审核',message:'这是写作过程中的核查事项，不属于发布正文，也不代表已经审核通过。',suggestion:'确认是否需要补充资料；涉及未证实的结论时，请先删除或修正文稿。'});
  return risks;
}
export const escapeHtml=(s='')=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function renderArticle(a,imageUrls={}) {
  if(a.templateSnapshot)return renderLayoutBody(a,imageUrls);
  const usedUrls=new Set();
  const image=id=>{
    if(!id||!imageUrls[id])return '';
    const url=new URL(imageUrls[id]);
    if(!['https:','http:'].includes(url.protocol))throw new AppError('无效图片地址');
    if(usedUrls.has(url.href))return '';usedUrls.add(url.href);
    return `<p><img src="${escapeHtml(url.href)}" style="max-width:100%;display:block;border-radius:4px;" alt="文章配图" /></p>`;
  };
  const logo=a.brandLogo;
  let brand='';
  if(logo?.assetId&&imageUrls[logo.assetId]){
    const url=new URL(imageUrls[logo.assetId]);
    if(!['https:','http:'].includes(url.protocol))throw new AppError('无效图片地址');
    brand=`<section style="margin:20px 0;padding:12px 0;border-top:1px solid #e5e9e6;"><p style="font-size:12px;color:#6b756e;margin:0 0 10px;">产品品牌 · ${escapeHtml(logo.brandName)}</p><img src="${escapeHtml(url.href)}" style="max-width:120px;max-height:50px;object-fit:contain;display:block;" alt="${escapeHtml(logo.brandName)} Logo" /></section>`;
  }
  return `<section style="font-size:16px;line-height:1.9;color:#303632;padding:8px 12px;">${image(a.coverAssetId)}${a.sections.map(s=>`${s.heading?`<h2 style="font-size:20px;border-left:4px solid #376747;padding-left:12px;margin:28px 0 16px;">${escapeHtml(s.heading)}</h2>`:''}${s.text.split(/\n+/).filter(Boolean).map(p=>`<p style="margin:0 0 18px;">${escapeHtml(p)}</p>`).join('')}${s.imageId!==a.coverAssetId?image(s.imageId):''}`).join('')}${brand}</section>`;
}
