// Split only existing prose at a paragraph/sentence boundary. No new headings
// or facts are introduced just to make room for images.
export function placeArticleImages(article,images){
 if(!images.length)return;
 const allowed=new Set(images.map(a=>a.id)),used=new Set();
 if(!article.coverAssetId)article.coverAssetId=images[0].id;
 used.add(article.coverAssetId);
 for(const section of article.sections){if(section.imageId){if(used.has(section.imageId))section.imageId=null;else used.add(section.imageId);}}
 const slotsNeeded=images.filter(a=>!used.has(a.id)).length;
 while(article.sections.filter(s=>!s.imageId).length<slotsNeeded&&article.sections.length<20){
  let best=-1,boundary=0,longest=0;
  article.sections.forEach((section,index)=>{
   const boundaries=[...section.text.matchAll(/\n+|[。！？!?；;](?:[”’」』])?/g)].map(m=>m.index+m[0].length).filter(p=>p>3&&p<section.text.length-3&&section.text.slice(0,p).trim()&&section.text.slice(p).trim());
   if(boundaries.length&&section.text.length>longest){best=index;longest=section.text.length;boundary=boundaries.sort((a,b)=>Math.abs(a-section.text.length/2)-Math.abs(b-section.text.length/2))[0];}
  });
  if(best<0)break;
  const section=article.sections[best];
  article.sections.splice(best,1,{...section,text:section.text.slice(0,boundary),imageId:null},{...section,heading:'',text:section.text.slice(boundary),imageId:section.imageId});
 }
 const pending=images.filter(a=>!used.has(a.id)),slots=article.sections.filter(s=>!s.imageId);
 const pairs=pending.flatMap((asset,imageIndex)=>slots.map((section,slotIndex)=>({asset,section,score:affinity(asset,section),distance:Math.abs(slotIndex/Math.max(1,slots.length-1)-imageIndex/Math.max(1,pending.length-1))})));
 pairs.sort((a,b)=>b.score-a.score||a.distance-b.distance);
 for(const {asset,section} of pairs)if(!used.has(asset.id)&&!section.imageId){section.imageId=asset.id;used.add(asset.id);}
 article.sources=[...new Set([...article.sources,...[...used].filter(id=>allowed.has(id))])];
}
import { imageStage } from '../src/imageSelection.js';
import { normalizeSearch } from '../src/materialSearch.js';
const segmenter=new Intl.Segmenter('zh',{granularity:'word'});
function affinity(asset,section){
 const c=asset.classification||{},caption=[asset.description,c.summary,...(c.tags||[])].join(' '),text=normalizeSearch(`${section.heading} ${section.text}`);
 const words=[...new Set([...segmenter.segment(caption)].filter(x=>x.isWordLike&&x.segment.length>=2).map(x=>normalizeSearch(x.segment)))];
 const overlap=words.filter(word=>text.includes(word)).length;
 return overlap*4+(imageStage(asset)===imageStage({description:section.heading+' '+section.text})?2:0);
}
