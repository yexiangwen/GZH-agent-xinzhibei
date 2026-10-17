import { readFile } from 'node:fs/promises';
import { randomUUID, createHash } from 'node:crypto';
import sharp from 'sharp';
import { isArticleBrandLogoAsset } from '../src/brandLogo.js';
export { isArticleBrandLogoAsset } from '../src/brandLogo.js';

const catalog=[
 {id:'apple',name:'Apple',file:'apple.png',sourcePageUrl:'https://www.apple.com/',match:/\bapple\b|\b(?:iphone|ipad|macbook|imac|airpods)(?![a-z])|苹果(?:公司|手机|电脑|耳机|手表|产品|品牌)|苹果(?=\s*(?:logo|标志|标识|商标))/i},
 {id:'huawei',name:'华为',file:'huawei.png',sourcePageUrl:'https://www.huawei.com/en/',match:/\bhuawei\b|华为/i},
 {id:'samsung',name:'三星',file:'samsung.png',sourcePageUrl:'https://www.samsung.com/us/about-us/brand-identity/logo/',match:/\bsamsung\b|三星(?!堆|级)/i},
];
const logoWords=/logo|标志|标识|商标/i;
const knownBrands=text=>catalog.filter(brand=>brand.match.test(String(text||'').normalize('NFKC').replace(/[_-]/g,' ')));
const productContext=/产品|商品|手机|平板|电脑|耳机|手表|电视|笔记本|家电|数码|\b(?:iphone|ipad|macbook|imac|airpods|galaxy)(?![a-z])|\b(?:products?|phones?|smartphones?|tablets?|computers?|laptops?|headphones?|earbuds?|watch(?:es)?)\b/i;

// Uploaded logo filenames are explicit user metadata. Unconfirmed AI guesses are
// never used to determine a product brand or to identify an uploaded logo.
function productBrands(asset){
 if(!asset||!['image','document'].includes(asset.kind)||isArticleBrandLogoAsset(asset)||asset.provenance?.usageRole==='illustration')return [];
 const confirmed=asset.classification?.status==='confirmed'?asset.classification.topicPath||[]:[];
 const text=[asset.name,...confirmed,...(asset.kind==='document'&&asset.status==='ready'?[String(asset.text||'').slice(0,120000)]:[])].filter(Boolean).join(' ');
 if(/水果|果园|果汁|果酱|fruit|orchard/i.test(text)||!productContext.test(text.normalize('NFKC').replace(/[_-]/g,' ')))return [];
 return knownBrands(text);
}
function metadata(asset,brand,sourceKind){
 return {assetId:asset.id,brandId:brand.id,brandName:brand.name,sourceKind,...(sourceKind==='builtin-official'?{sourcePageUrl:brand.sourcePageUrl}:{})};
}

// Call only for a newly generated draft. The caller has already authorized this
// material library; this helper never searches another library or fetches a URL.
export async function attachArticleBrandLogo({draft,assets=[],prompt='',materialWorkspace,materialStore,storage}){
 if(!draft||draft.brandLogo||draft.demo||!materialWorkspace)return draft;
 const brands=new Map(assets.flatMap(productBrands).map(brand=>[brand.id,brand]));
 if(brands.size!==1)return draft;
 const brand=[...brands.values()][0],requested=knownBrands(prompt);
 if(requested.some(candidate=>candidate.id!==brand.id))return draft;
 let savedFilename=null;
 try{
  const all=await materialStore.list(materialWorkspace);
  const uploaded=all.filter(asset=>asset.kind==='image'&&asset.provenance?.usageRole!=='brand-logo'&&logoWords.test(String(asset.name||''))&&knownBrands(asset.name).length===1&&knownBrands(asset.name)[0].id===brand.id);
  for(const candidate of uploaded){
   // Refresh through the scoped repository before following an existing file.
   const asset=await materialStore.get(candidate.id,materialWorkspace);
   if(!asset||asset.kind!=='image'||!asset.filename)continue;
   try{await storage.read(asset.filename);}catch{continue;}
   return {...draft,brandLogo:metadata(asset,brand,'uploaded'),brandLogoReview:{status:'review',message:`已添加素材库中的${brand.name} Logo，请核对产品品牌。`}};
  }
  for(const candidate of all.filter(asset=>asset.provenance?.usageRole==='brand-logo'&&asset.provenance?.brandId===brand.id&&asset.provenance?.catalogVersion===1)){
   const asset=await materialStore.get(candidate.id,materialWorkspace);
   if(!asset?.filename)continue;
   try{await storage.read(asset.filename);}catch{continue;}
   return {...draft,brandLogo:metadata(asset,brand,'builtin-official'),brandLogoReview:{status:'review',message:`已添加${brand.name}产品品牌标识，请核对后再同步公众号。`}};
  }
  const source=await readFile(new URL(`../public/assets/brand-logos/${brand.file}`,import.meta.url));
  const bytes=await sharp(source).flatten({background:'#ffffff'}).jpeg({quality:92}).toBuffer();
  if(all.length>=200||all.reduce((sum,asset)=>sum+(Number(asset.size)||0),0)+bytes.length>500*1024*1024){
   return {...draft,brandLogoReview:{status:'unavailable',message:'素材库容量已满，未能添加产品品牌 Logo。文章已保留，请清理不再使用的素材后再生成。'}};
  }
  const id=randomUUID(),key=`${id}.jpg`,writer=storage.forWorkspace?.(materialWorkspace)||storage;
  savedFilename=await writer.save(key,bytes)||key;
  const asset={id,name:`${brand.name} Logo`,kind:'image',mime:'image/jpeg',filename:savedFilename,size:bytes.length,contentHash:createHash('sha256').update(bytes).digest('hex'),text:'',description:'产品品牌标识，不作为产品或活动事实。',status:'ready',capturedAt:null,capturedAtSource:null,createdAt:new Date().toISOString(),classification:{status:'system',topicPath:[],tags:[]},provenance:{usageRole:'brand-logo',brandId:brand.id,catalogVersion:1,sourceKind:'builtin-official',sourcePageUrl:brand.sourcePageUrl}};
  await materialStore.put(id,materialWorkspace,asset);
  savedFilename=null;
  return {...draft,brandLogo:metadata(asset,brand,'builtin-official'),brandLogoReview:{status:'review',message:`已添加${brand.name}产品品牌标识，请核对后再同步公众号。`}};
 }catch{
  if(savedFilename)await storage.remove(savedFilename).catch(()=>{});
  return {...draft,brandLogoReview:{status:'unavailable',message:'未能添加产品品牌 Logo，文章已保留，可继续审核和编辑。'}};
 }
}
