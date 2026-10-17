// Index current topics only: superseded AI labels must not undo manual edits.
export const normalizeSearch=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu,'');
const aliases=[['青志协','青年志愿者协会','志愿者','志愿服务'],['红会','红十字会'],['水杯','保温杯','杯子'],['合照','合影'],['公益','志愿服务','志愿者'],['开幕','开场'],['签到','报到'],['125','十二五','12月5日','十二月五日']];
const segmenter=new Intl.Segmenter('zh',{granularity:'word'});
const stop=new Set(['的','了','和','与','及','在','我','想','找','查找','搜索','一下','有关','相关','图片','照片','素材','文档','一张','一些']);
export function searchIntent(query){
 const value=String(query||'').normalize('NFKC').toLowerCase().slice(0,500);
 const match=value.match(/((?:19|20)\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})(?:日)?/);
 const date=match?`${match[1]}-${match[2].padStart(2,'0')}-${match[3].padStart(2,'0')}`:null;
 const year=date?null:value.match(/(?:^|[^\d])((?:19|20)\d{2})(?!\d)/)?.[1]||null;
 const words=value.replace(match?.[0]||/(?:19|20)\d{2}年?/g,' ')
  .replace(/(?<!\d)(?:12[·./-]0?5|12月0?5日|十二月五日|十二五|125)(?!\d)/g,' 125 ');
 const terms=[...new Set(words.split(/[\s\p{P}\p{S}]+/u).flatMap(part=>part.length<=8?[part]:[...segmenter.segment(part)].filter(x=>x.isWordLike).map(x=>x.segment)).filter(x=>!stop.has(x)).map(normalizeSearch).filter(Boolean))];
 return {date,year,terms,empty:!value.trim()};
}
export function matchesSearchTime(asset,intent){return intent.date?asset.kind==='image'&&asset.capturedAt===intent.date:intent.year?asset.kind==='image'&&asset.capturedAt?.slice(0,4)===intent.year:true;}
function editDistanceOne(a,b){
 if(Math.abs(a.length-b.length)>1)return false;
 let i=0,j=0,errors=0;
 while(i<a.length&&j<b.length){if(a[i]===b[j]){i++;j++;continue;}if(++errors>1)return false;if(a.length>=b.length)i++;if(b.length>=a.length)j++;}
 return errors+(a.length-i)+(b.length-j)<=1;
}
function matchStrength(term,text){
 if(text.includes(term))return 1;
 if(aliases.some(group=>group.includes(term)&&group.some(other=>text.includes(other))))return 0.8;
 // Numeric identifiers and date shorthand must not get typo expansion:
 // otherwise "125" can accidentally match a "2025" filename.
 if(term.length<3||term.length>18||/^\d+$/.test(term))return 0;
 text=text.slice(0,6000);
 for(let size=term.length-1;size<=term.length+1;size++)for(let i=0;i+size<=text.length;i++)if(editDistanceOne(term,text.slice(i,i+size)))return 0.45;
 return 0;
}
export function materialSearchScore(query,asset){
 const intent=typeof query==='string'?searchIntent(query):query;
 if(!matchesSearchTime(asset,intent))return 0;
 if(!intent.terms.length)return intent.empty||intent.date||intent.year?1:0;
 const c=asset.classification||{};
 const fields=[[(c.topicPath||[]).join(' '),8],[[c.branding?.name,...(c.branding?.aliases||[])].filter(Boolean).join(' '),6],[(c.tags||[]).join(' '),5],[asset.description,4],[c.summary,4],[c.eventName,3],[asset.name,2],[asset.text?.slice(0,120000),1]].map(([value,weight])=>[normalizeSearch(value),weight]);
 let score=0;
 const strength=term=>Math.max(...fields.map(([text,weight])=>matchStrength(term,text)*weight));
 for(const term of intent.terms){
  let best=strength(term);
  if(!best){
   const parts=[...segmenter.segment(term)].filter(x=>x.isWordLike&&!stop.has(x.segment)).map(x=>x.segment);
   if(parts.length>1){const scores=parts.map(strength);if(scores.every(x=>x>0))best=scores.reduce((sum,x)=>sum+x,0)/scores.length;}
  }
  if(!best)return 0;score+=best;
 }
 return score;
}
export function searchMaterials(query,materials){
 const intent=searchIntent(query);
 if(intent.empty)return [...materials];
 return materials.map((asset,index)=>({asset,index,score:materialSearchScore(intent,asset)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.index-b.index).map(x=>x.asset);
}
