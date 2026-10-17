const logoWords=/logo|标志|标识|商标/i;
const generic=/^(?:品牌|公司|企业|官方|logo|标志|标识|商标|图片|产品|素材|透明|白底|黑底|彩色|黑色|白色|高清|横版|竖版|logo图|brand|official|transparent|white|black|color|image|img|png|jpe?g|\d+)$/i;
export const brandKey=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu,'');
const clean=value=>typeof value==='string'?value.normalize('NFKC').trim().slice(0,80):'';

// Explicit manual corrections take precedence over filenames and AI suggestions.
export function isArticleBrandLogoAsset(asset){
 if(asset?.kind!=='image')return false;
 if(asset.provenance?.usageRole==='brand-logo')return true;
 const branding=asset.classification?.branding;
 if(branding?.source==='manual')return branding.role==='logo';
 if(['product','other'].includes(branding?.role)&&branding.source==='ai'&&typeof branding.confidence==='number'&&branding.confidence>=0.9)return false;
 if(branding?.role==='logo')return true;
 return logoWords.test(String(asset.name||''))||asset.classification?.status==='confirmed'&&(asset.classification.topicPath||[]).some(part=>logoWords.test(part));
}

// A generic metadata contract, with no brand catalog. Builtin marks from older
// releases remain usable by saved drafts but are never selected for new ones.
export function uploadedLogoBrand(asset){
 if(!isArticleBrandLogoAsset(asset)||asset.provenance?.usageRole==='illustration'||asset.provenance?.sourceKind==='builtin-official')return null;
 const branding=asset.classification?.branding;
 if(branding?.source==='ai'&&(branding.role==='product'||branding.role==='other'&&typeof branding.confidence==='number'))return null;
 if(branding?.role==='logo'){
  const name=clean(branding.name);
  if(!name||branding.source!=='manual'&&!(branding.source==='ai'&&typeof branding.confidence==='number'&&branding.confidence>=0.9))return null;
  return {name,aliases:[...new Set([name,...(Array.isArray(branding.aliases)?branding.aliases:[]).map(clean).filter(Boolean)])].slice(0,9),source:branding.source};
 }
 const filename=String(asset.name||'').replace(/\.[a-z0-9]+$/i,'');
 const tokens=logoWords.test(filename)?filename.replace(/logo|标志|标识|商标/gi,' ').split(/[\s_()（）\-·/]+/).map(clean).filter(word=>word&&!generic.test(word)):[];
 const topics=asset.classification?.status==='confirmed'?(asset.classification.topicPath||[]).map(part=>clean(part.replace(/logo|标志|标识|商标/gi,' '))).filter(part=>part&&!generic.test(part)):[];
 const name=clean(tokens.join(' ')||topics.at(-1));
 return name?{name,aliases:[name],source:'filename'}:null;
}
