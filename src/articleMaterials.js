const topic=asset=>Array.isArray(asset.classification?.topicPath)?asset.classification.topicPath.filter(x=>typeof x==='string').map(x=>x.normalize('NFC').trim()).filter(Boolean):[];
const hasTopic=(asset,path)=>path.every((part,index)=>topic(asset)[index]===part);
const matchText=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu,'');
function topicMatch(part,request){
 const full=matchText(part);
 if(full.length>=2&&request.includes(full))return {exact:true,length:full.length};
 // Folder dates often use shorthand: 十二五 / 125 / 12·5. Keep the
 // distinctive event name, rather than loosely matching generic words.
 const event=full.replace(/^(?:[\d一二三四五六七八九十零〇两]+(?:年|月|日)?)+/u,'').replace(/(?:活动|照片|专题|回顾|素材)+$/u,'');
 if(event.length>=3&&request.includes(event))return {exact:false,length:event.length};
 const name=event.endsWith('日')?event.slice(0,-1):event;
 if(name.length>=4&&request.includes(name))return {exact:false,length:name.length};
 return null;
}

// This same selector runs in the browser preview and in the deployed API.
// Only capture time is used for date filtering; upload time is never a substitute.
export function recommendArticleImages(prompt,materials,currentYear=Number(new Intl.DateTimeFormat('en',{timeZone:'Asia/Shanghai',year:'numeric'}).format(new Date()))){
 const request=String(prompt||'').normalize('NFKC').toLowerCase();
 const matchingRequest=matchText(request);
 if(/(?:不要|不用|无需)(?:使用|添加|插入)?(?:图片|配图)|纯文字|无图/.test(request))return {assets:[],scope:'any',topicPath:null};
 const images=materials.filter(a=>a.kind==='image');
 const paths=[...new Map(images.map(topic).filter(p=>p.length).map(p=>[JSON.stringify(p),p])).values()];
 const matches=paths.flatMap(path=>path.map((part,index)=>({path:path.slice(0,index+1),part,index,match:topicMatch(part,matchingRequest)})))
  .filter(({match})=>match);
 const parentScore=path=>path.slice(0,-1).reduce((score,part)=>score+(topicMatch(part,matchingRequest)?.length||0),0);
 const specific=matches.filter(candidate=>!matches.some(other=>other.path.length>candidate.path.length&&candidate.path.every((part,index)=>other.path[index]===part)))
  .sort((a,b)=>parentScore(b.path)-parentScore(a.path)||Number(b.match.exact)-Number(a.match.exact)||b.match.length-a.match.length||b.index-a.index);
 const topicPath=specific[0]?.path||null;
 if(!topicPath)return {assets:[],scope:'any',topicPath:null};
 let candidates=images.filter(a=>hasTopic(a,topicPath));
 const dateMatch=request.match(/((?:19|20)\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})(?:日)?/);
 const date=dateMatch?`${dateMatch[1]}-${dateMatch[2].padStart(2,'0')}-${dateMatch[3].padStart(2,'0')}`:null;
 const namedYear=request.match(/(?:^|[^\d])((?:19|20)\d{2})(?!\d)/)?.[1];
 const year=namedYear||(/去年/.test(request)?String(currentYear-1):/今年/.test(request)?String(currentYear):null);
 const scope=date?'date':year?'year':/本届|本次|当前|最近|最新/.test(request)?'latest':/往期|往届|上届|上一届|历届|以前|旧照/.test(request)?'history':'any';
 const latestYear=candidates.reduce((latest,a)=>a.capturedAt?.slice(0,4)>latest?a.capturedAt.slice(0,4):latest,'');
 if(date)candidates=candidates.filter(a=>a.capturedAt===date);
 else if(year)candidates=candidates.filter(a=>a.capturedAt?.slice(0,4)===year);
 else if(scope==='latest'&&latestYear)candidates=candidates.filter(a=>a.capturedAt?.slice(0,4)===latestYear);
 else if(scope==='history')candidates=candidates.filter(a=>a.capturedAt&&a.capturedAt.slice(0,4)<latestYear);
 const score=asset=>topic(asset).reduce((sum,part)=>sum+(request.includes(part.toLowerCase())?4:0),0)+(asset.classification?.tags||[]).filter(tag=>typeof tag==='string'&&tag&&request.includes(tag.toLowerCase())).length*3;
 const ranked=candidates.sort((a,b)=>score(b)-score(a)||(b.capturedAt||'').localeCompare(a.capturedAt||''));
 let assets=ranked.slice(0,4);
 if(scope==='history'){
  const groups=new Map();
  for(const asset of ranked){const key=JSON.stringify(topic(asset))+asset.capturedAt.slice(0,4);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(asset);}
  assets=[];
  while(assets.length<4&&[...groups.values()].some(group=>group.length))for(const group of groups.values())if(group.length&&assets.length<4)assets.push(group.shift());
 }
 return {assets,scope,topicPath};
}
