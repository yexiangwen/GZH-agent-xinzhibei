import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { fingerprintImage,recommendStoredImages } from '../server/imageRecommendations.mjs';
import { placeArticleImages } from '../server/articleImageLayout.mjs';

test('old stored images receive transient visual fingerprints without metadata writes',async()=>{
 const pixels=Buffer.alloc(120*80*3);for(let y=0;y<80;y++)for(let x=0;x<120;x++)for(let c=0;c<3;c++)pixels[(y*120+x)*3+c]=Math.round(120+65*Math.sin(x/13)+45*Math.cos(y/16));
 const original=await sharp(pixels,{raw:{width:120,height:80,channels:3}}).jpeg().toBuffer();
 const variant=await sharp(original).resize(100,70).jpeg({quality:75}).toBuffer();
 const hash=await fingerprintImage(original);assert.equal(hash.dhash.length,16);
 const assets=[{id:'a',kind:'image',filename:'a.jpg',classification:{topicPath:['年会']},description:'互动'}, {id:'b',kind:'image',filename:'b.jpg',classification:{topicPath:['年会']},description:'现场'}];
 const result=await recommendStoredImages('年会800字',assets,{read:async key=>key==='a.jpg'?original:variant});
 assert.equal(result.assets.length,1);
 assert.equal(assets[0].visualFingerprint,undefined);
});
test('all six selected photos can appear in a short section layout without inventing text',()=>{
 const text='准备工作完成。开幕正式开始。现场分享精彩。互动气氛热烈。展示活动细节。大家留下合影。';
 const draft={coverAssetId:null,sections:[{heading:'活动记录',text,imageId:null}],sources:[]};
 const assets=Array.from({length:6},(_,i)=>({id:`p${i}`,kind:'image'}));
 placeArticleImages(draft,assets);
 const used=[draft.coverAssetId,...draft.sections.map(s=>s.imageId)].filter(Boolean);
 assert.deepEqual(new Set(used),new Set(assets.map(a=>a.id)));
 assert.equal(used.length,6);
 assert.equal(draft.sections.map(s=>s.text).join(''),text);
});
test('recommendations continue beyond the initial duplicate pool to find distinct later pictures',async()=>{
 const bytes=await sharp({create:{width:120,height:80,channels:3,background:'#485'}}).composite([{input:Buffer.from('<svg width="120" height="80"><rect width="50" height="80" fill="white"/></svg>')}]).jpeg().toBuffer();
 const asset=(id,extra={})=>({id,kind:'image',filename:'shared.jpg',description:`不同文字${id}`,classification:{topicPath:['年会']},...extra});
 const photos=Array.from({length:160},(_,i)=>asset(`old-${i}`));
 for(const [i,hex] of ['ffff0000ffff0000','0000ffff0000ffff','f0f0f0f0f0f0f0f0','0f0f0f0f0f0f0f0f','ff00ff00ff00ff00','00ff00ff00ff00ff'].entries())photos.push(asset(`later-${i}`,{visualFingerprint:{dhash:hex,ahash:hex,contrast:40}}));
 const result=await recommendStoredImages('年会800字',photos,{read:async()=>bytes});
 assert.equal(result.assets.length,6);
 assert.ok(result.assets.filter(a=>a.id.startsWith('later')).length>=5);
});
test('fallback places scene images beside corresponding text rather than only selection order',()=>{
 const draft={coverAssetId:null,sections:[{heading:'互动',text:'大家开始互动游戏。',imageId:null},{heading:'开场',text:'主持人开幕致辞。',imageId:null}],sources:[]};
 placeArticleImages(draft,[{id:'cover',description:'准备布置'},{id:'opening',description:'开幕致辞'},{id:'game',description:'互动游戏'}]);
 assert.equal(draft.sections[0].imageId,'game');
 assert.equal(draft.sections[1].imageId,'opening');
});
