import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { fingerprintImage,recommendStoredImages } from '../server/imageRecommendations.mjs';
import { placeArticleImages } from '../server/articleImageLayout.mjs';
import { articleImagePlacements } from '../src/imageSelection.js';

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
test('a short article is not split just to accommodate the suggested image count',()=>{
 const text='准备工作完成。开幕正式开始。现场分享精彩。互动气氛热烈。展示活动细节。大家留下合影。';
 const draft={coverAssetId:null,sections:[{heading:'活动记录',text,imageId:null}],sources:[]};
 const assets=Array.from({length:6},(_,i)=>({id:`p${i}`,kind:'image'}));
 placeArticleImages(draft,assets);
 const used=[draft.coverAssetId,...draft.sections.map(s=>s.imageId)].filter(Boolean);
 assert.ok(used.length<=1);
 assert.equal(draft.sections.length,1);
 assert.equal(draft.sections.map(s=>s.text).join(''),text);
});

test('layout removes identical files with different IDs and repeated model image references',()=>{
 const assets=[{id:'cover',kind:'image',description:'活动合影'}, {id:'a',kind:'image',contentHash:'same',description:'开幕致辞'}, {id:'b',kind:'image',contentHash:'same',description:'主持人发言'}];
 const draft={coverAssetId:'cover',sections:[{heading:'开场',text:'开幕致辞。',imageId:'a'},{heading:'发言',text:'主持人发言。',imageId:'b'},{heading:'回顾',text:'回顾开场。',imageId:'a'}],sources:['a','b']};
 placeArticleImages(draft,assets);
 assert.deepEqual(draft.sections.map(s=>s.imageId),['a',null,null]);
});

test('a requested image ceiling also applies to model placements from manual material choices',()=>{
 const images=['a','b','c'].map(id=>({id,kind:'image',description:`不同图片${id}`}));
 const draft={coverAssetId:'a',sections:[{heading:'一',text:'正文',imageId:'b'},{heading:'二',text:'正文',imageId:'c'}],sources:['a','b','c']};
 placeArticleImages(draft,images,{maxCount:2});
 assert.deepEqual(draft.sections.map(s=>s.imageId),['b',null]);
 placeArticleImages(draft,images,{maxCount:0});
 assert.equal(draft.coverAssetId,null);assert.deepEqual(draft.sections.map(s=>s.imageId),[null,null]);
 assert.deepEqual(draft.sources,['a','b','c']);
});

test('a vision duplicate chain cannot reintroduce a copy when an intermediate image is skipped',()=>{
 const images=[{id:'a',kind:'image'},{id:'b',kind:'image',articleVision:{duplicateOf:'a'}},{id:'c',kind:'image',articleVision:{duplicateOf:'b'}}];
 const draft={coverAssetId:'a',sections:[{text:'正文',imageId:'b'},{text:'正文',imageId:'c'}],sources:[]};
 placeArticleImages(draft,images,{fillMissing:false});
 assert.deepEqual(draft.sections.map(s=>s.imageId),[null,null]);
});

test('fallback does not attach unrelated pictures merely because a slot exists',()=>{
 const draft={coverAssetId:null,sections:[{heading:'现场服务',text:'志愿者开展急救培训。',imageId:null}],sources:[]};
 placeArticleImages(draft,[{id:'cup',kind:'image',description:'保温杯产品特写'}]);
 assert.equal(draft.coverAssetId,null);
 assert.equal(draft.sections[0].imageId,null);
});

test('preview hides repeated IDs and duplicate stored photos in legacy drafts',()=>{
 const article={coverAssetId:'cover',sections:[{imageId:'a'},{imageId:'a'},{imageId:'b'},{imageId:'cover-copy'}]};
 const materials=[{id:'cover',contentHash:'cover-hash'},{id:'cover-copy',contentHash:'cover-hash'},{id:'a',url:'/same-photo'},{id:'b',url:'/same-photo'}];
 assert.deepEqual(articleImagePlacements(article,materials),{coverAssetId:'cover',sectionImageIds:['a',null,null,null]});
});

test('byte-identical low contrast images are deduplicated without confusing different colours',async()=>{
 const white=await sharp({create:{width:64,height:64,channels:3,background:'#fff'}}).png().toBuffer();
 const red=await sharp({create:{width:64,height:64,channels:3,background:'#f00'}}).png().toBuffer();
 const photos=['a','b','c'].map(id=>({id,kind:'image',filename:id+'.png',description:id,classification:{topicPath:['年会']}}));
 const result=await recommendStoredImages('年会800字',photos,{read:async filename=>filename==='c.png'?red:white});
 assert.deepEqual(result.assets.map(a=>a.id),['a','c']);
});
test('recommendations continue beyond the initial duplicate pool to find distinct later pictures',async()=>{
 const bytes=await sharp({create:{width:120,height:80,channels:3,background:'#485'}}).composite([{input:Buffer.from('<svg width="120" height="80"><rect width="50" height="80" fill="white"/></svg>')}]).jpeg().toBuffer();
 const asset=(id,extra={})=>({id,kind:'image',filename:'shared.jpg',description:`不同文字${id}`,classification:{topicPath:['年会']},...extra});
 const photos=Array.from({length:160},(_,i)=>asset(`old-${i}`));
 for(const [i,hex] of ['ffff0000ffff0000','0000ffff0000ffff','f0f0f0f0f0f0f0f0','0f0f0f0f0f0f0f0f','ff00ff00ff00ff00','00ff00ff00ff00ff'].entries())photos.push(asset(`later-${i}`,{filename:`later-${i}.jpg`,visualFingerprint:{dhash:hex,ahash:hex,contrast:40}}));
 const result=await recommendStoredImages('年会800字',photos,{read:async()=>bytes});
 assert.equal(result.assets.length,6);
 assert.ok(result.assets.filter(a=>a.id.startsWith('later')).length>=5);
});
test('fallback places scene images beside corresponding text rather than only selection order',()=>{
 const draft={coverAssetId:'cover',sections:[{heading:'互动',text:'大家开始互动游戏。',imageId:null},{heading:'开场',text:'主持人开幕致辞。',imageId:null}],sources:[]};
 placeArticleImages(draft,[{id:'cover',description:'准备布置'},{id:'opening',description:'开幕致辞'},{id:'game',description:'互动游戏'}]);
 assert.equal(draft.sections[0].imageId,'game');
 assert.equal(draft.sections[1].imageId,'opening');
});
