import { normalizeSearch } from './materialSearch.js';
function chineseNumber(value){
 if(/^\d+$/.test(value))return Number(value);
 const digits='零一二三四五六七八九';
 if(value==='两')return 2;
 if(value.includes('十')){const [a,b]=value.split('十');return (a?digits.indexOf(a):1)*10+(b?digits.indexOf(b):0);}
 return digits.indexOf(value);
}
export function imageQuantity(prompt){
 const request=String(prompt||'').normalize('NFKC');
 if(/(?:不要|不用|无需)(?:使用|添加|插入)?(?:图片|配图)|纯文字|无图/.test(request))return {count:0,explicit:true};
 const match=request.match(/(?:配图|图片|照片|配|插入|放|选|用|需要|要)\s*(?:数量\s*[为是:：]?\s*)?([\d零一二两三四五六七八九十]+)\s*张(?:图|图片|照片)?|([\d零一二两三四五六七八九十]+)\s*张(?:图片|照片|配图|图)/);
 if(match)return {count:Math.max(0,Math.min(16,chineseNumber(match[1]||match[2]))),explicit:true};
 const length=Number(request.match(/(\d{2,5})\s*(?:字|words)/i)?.[1]||0);
 return {count:length?Math.max(3,Math.min(16,Math.ceil(length/200)+2)):6,explicit:false};
}
const stages=[[/准备|布置|签到|报到|筹备/,0],[/开幕|开场|致辞|启动/,1],[/现场|服务|比赛|演出|分享|讲解|体验|操作/,2],[/互动|游戏|交流|讨论|协作/,3],[/细节|特写|产品|礼品|展品/,4],[/合影|合照|颁奖|成果|闭幕|收尾/,5]];
export function imageStage(asset){
 const c=asset.classification||{},text=[asset.description,c.summary,...(c.tags||[]),...(c.topicPath||[]).slice(1)].join(' ');
 if(/合影|合照|闭幕|收尾/.test(text))return 5;
 return stages.find(([pattern])=>pattern.test(text))?.[1]??2;
}
const signature=asset=>normalizeSearch([asset.description,asset.classification?.summary,...(asset.classification?.tags||[])].filter(Boolean).join(' '));
export function articleImagePlacements(article,materials=[]){
 const byId=new Map(materials.map(a=>[a.id,a])),used=[];
 const unique=id=>{
  if(!id)return null;
  const asset=byId.get(id)||{id};
  if(used.some(other=>similarImages(asset,other)))return null;
  used.push(asset);return id;
 };
 return {coverAssetId:unique(article?.coverAssetId),sectionImageIds:(article?.sections||[]).map(s=>unique(s.imageId))};
}
function distance(a,b){if(!/^[0-9a-f]{16}$/i.test(a||'')||!/^[0-9a-f]{16}$/i.test(b||''))return 64;let n=BigInt(`0x${a}`)^BigInt(`0x${b}`),d=0;while(n){d++;n&=n-1n;}return d;}
export function similarImages(a,b){
 if(a.id===b.id||a.contentHash&&a.contentHash===b.contentHash)return true;
 if(a.filename&&a.filename===b.filename||a.url&&a.url===b.url)return true;
 if(a.articleVision?.duplicateOf===b.id||b.articleVision?.duplicateOf===a.id)return true;
 const x=a.visualFingerprint,y=b.visualFingerprint;
 if(x?.sha256&&x.sha256===y?.sha256)return true;
 if(x&&y&&x.contrast>8&&y.contrast>8&&distance(x.dhash,y.dhash)<=5&&distance(x.ahash,y.ahash)<=6)return true;
 const sa=signature(a),sb=signature(b);
 return !x&&!y&&sa.length>=8&&sa===sb;
}
export function selectDiverseImages(ranked,count,{history=false}={}){
 const selected=[],remaining=[...ranked],stageCounts=new Map(),periodCounts=new Map();
 while(selected.length<count&&remaining.length){
  let best=-1,bestScore=-Infinity;
  remaining.forEach((asset,index)=>{
   if(selected.some(other=>similarImages(asset,other)))return;
   const stage=imageStage(asset),period=JSON.stringify(asset.classification?.topicPath)+asset.capturedAt?.slice(0,4);
   const score=-(stageCounts.get(stage)||0)*8-(history?(periodCounts.get(period)||0)*10:0)-index/Math.max(1,ranked.length);
   if(score>bestScore){bestScore=score;best=index;}
  });
  if(best<0)break;
  const asset=remaining.splice(best,1)[0],stage=imageStage(asset),period=JSON.stringify(asset.classification?.topicPath)+asset.capturedAt?.slice(0,4);
  selected.push(asset);stageCounts.set(stage,(stageCounts.get(stage)||0)+1);periodCounts.set(period,(periodCounts.get(period)||0)+1);
 }
 return selected.sort((a,b)=>imageStage(a)-imageStage(b));
}
