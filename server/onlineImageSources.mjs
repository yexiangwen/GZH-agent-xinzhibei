import { AppError } from './domain.mjs';
import { safeOnlineRequest,validateOnlineUrl } from './onlineImageFetch.mjs';
const plain=value=>String(value||'').replace(/<[^>]*>/g,' ').replace(/&(?:nbsp|amp|quot|lt|gt);/g,' ').replace(/\s+/g,' ').trim().slice(0,500);
function normalize(page){
 const info=page.imageinfo?.[0],m=info?.extmetadata||{};if(!info)return null;
 const license=plain(m.LicenseShortName?.value).toLowerCase(),licenseUrl=plain(m.LicenseUrl?.value);
 const cc0=['cc0','cc0 1.0'].includes(license)&&/^https?:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/?$/.test(licenseUrl);
 const pd=['public domain','public domain mark'].includes(license)&&/^https?:\/\/creativecommons\.org\/publicdomain\/mark\/1\.0\/?$/.test(licenseUrl);
 if(!(cc0||pd)||plain(m.Copyrighted?.value).toLowerCase()!=='false'||plain(m.Restrictions?.value)||plain(m.Permission?.value)||!['image/jpeg','image/png','image/webp'].includes(info.mime))return null;
 const attribution=plain(m.AttributionRequired?.value).toLowerCase(),canonicalLicense=plain(m.License?.value).toLowerCase(),terms=plain(m.UsageTerms?.value).toLowerCase();
 if(attribution&&!['false','0','no'].includes(attribution))return null;
 if(canonicalLicense&&!(cc0?['cc0','cc-zero','cc0-1.0']:['pd','public-domain','public domain']).includes(canonicalLicense))return null;
 if(terms&&!(cc0?['cc0','cc0 1.0','creative commons cc0 1.0 universal public domain dedication','creative commons zero, public domain dedication','public domain']:['public domain','public domain mark']).includes(terms))return null;
 try{validateOnlineUrl(info.url,'image');const source=new URL(info.descriptionurl);if(source.protocol!=='https:'||source.hostname!=='commons.wikimedia.org'||source.username||source.password||source.port||!source.pathname.startsWith('/wiki/File:'))return null;}catch{return null;}
 if(!Number.isSafeInteger(page.pageid)||page.pageid<1)return null;
 return {id:`commons:${page.pageid}`,sourceId:String(page.pageid),title:plain(page.title).replace(/^File:/,''),sourcePageUrl:info.descriptionurl,imageUrl:info.url,creator:plain(m.Artist?.value),licenseId:cc0?'CC0-1.0':'public-domain',licenseUrl,description:plain(m.ImageDescription?.value),width:info.width,height:info.height,mime:info.mime};
}
async function query(params,{signal,transport=safeOnlineRequest}={}){
 signal?.throwIfAborted();
 const url=new URL('https://commons.wikimedia.org/w/api.php');url.search=new URLSearchParams({action:'query',format:'json',formatversion:'2',prop:'imageinfo',iiprop:'url|mime|size|extmetadata',...params});
 const response=await transport(url.href,{signal,maxBytes:1024*1024,kind:'api'});
 if(response.buffer.length>1024*1024)throw new AppError('图片来源响应过大。',502);
 let data;try{data=JSON.parse(response.buffer.toString());}catch{throw new AppError('图片来源未返回有效结果。',502);}
 if(data.error)throw new AppError('图片来源查询暂不可用。',502);
 return Object.values(data.query?.pages||{}).map(normalize).filter(Boolean);
}
export async function searchOnlineImages({queries,signal,transport}={}){
 const results=[];
 for(const q of [...new Set(queries.filter(q=>typeof q==='string'&&q.trim()).map(q=>q.trim().slice(0,100)))].slice(0,2)){
  const timeout=AbortSignal.timeout(8000),scope=signal?AbortSignal.any([signal,timeout]):timeout;
  results.push(...await query({generator:'search',gsrsearch:q,gsrnamespace:'6',gsrlimit:'6'},{signal:scope,transport}));
 }
 return [...new Map(results.map(c=>[c.sourceId,c])).values()].slice(0,6);
}
export async function readCommonsCandidate(id,options={}){
 if(!/^[1-9]\d{0,12}$/.test(String(id)))throw new AppError('图片来源标识无效。',422);
 const candidate=(await query({pageids:String(id)},options)).find(c=>c.sourceId===String(id));
 if(!candidate)throw new AppError('图片来源或授权信息已不可用。',422);
 return candidate;
}
