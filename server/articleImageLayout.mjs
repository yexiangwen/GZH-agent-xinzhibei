import { similarImages } from '../src/imageSelection.js';
import { normalizeSearch } from '../src/materialSearch.js';

const segmenter=new Intl.Segmenter('zh',{granularity:'word'});
const generic=new Set(['图片','照片','活动','现场','记录','素材','大家','一张','不同','环节','画面','人物']);
function affinity(asset,section,{includeTopic=false}={}){
 const c=asset.classification||{};
 const caption=[asset.articleVision?.summary,asset.description,c.summary,...(c.tags||[]),...(includeTopic?c.topicPath||[]:[])].filter(Boolean).join(' ');
 const text=normalizeSearch(`${section.heading||''} ${section.text||''}`);
 const words=[...new Set([...segmenter.segment(caption)].filter(x=>x.isWordLike&&x.segment.length>=2&&!generic.has(x.segment)).map(x=>normalizeSearch(x.segment)))];
 return words.filter(word=>text.includes(word)).length;
}

// The image count is a ceiling, never a requirement. Keep the writer's prose
// and natural sections intact; only fill an existing slot with actual overlap.
export function placeArticleImages(article,images,{fillMissing=true,maxCount=Infinity}={}){
 const byId=new Map(images.map(a=>[a.id,a])),used=[];
 const accept=id=>{
  const asset=byId.get(id);
  if(!asset||used.length>=maxCount||asset.articleVision?.duplicateOf||asset.articleVision?.relevance==='irrelevant'||used.some(other=>similarImages(asset,other)))return false;
  used.push(asset);return true;
 };
 if(article.coverAssetId&&!accept(article.coverAssetId))article.coverAssetId=null;
 for(const section of article.sections)if(section.imageId&&!accept(section.imageId))section.imageId=null;
 if(fillMissing){
  const pending=()=>images.filter(a=>!a.articleVision?.duplicateOf&&a.articleVision?.relevance!=='irrelevant'&&!used.some(other=>similarImages(a,other)));
  if(!article.coverAssetId){
   const whole={heading:article.title,text:[article.digest,...article.sections.map(s=>`${s.heading} ${s.text}`)].join(' ')};
   const cover=pending().map(asset=>({asset,score:affinity(asset,whole,{includeTopic:true})})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score)[0]?.asset;
   if(cover&&accept(cover.id))article.coverAssetId=cover.id;
  }
  const pairs=pending().flatMap(asset=>article.sections.filter(s=>!s.imageId).map(section=>({asset,section,score:affinity(asset,section)}))).filter(x=>x.score>0).sort((a,b)=>b.score-a.score);
  for(const {asset,section} of pairs)if(!section.imageId&&accept(asset.id))section.imageId=asset.id;
 }
 article.sources=[...new Set([...(article.sources||[]),...used.map(a=>a.id)])];
}
