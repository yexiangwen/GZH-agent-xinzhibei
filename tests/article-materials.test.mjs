import test from 'node:test';
import assert from 'node:assert/strict';
import { recommendArticleImages } from '../src/articleMaterials.js';

const photo=(id,topicPath,capturedAt=null,extra={})=>({id,kind:'image',capturedAt,classification:{topicPath,tags:[]},...extra});

test('an annual meeting recap finds the nested topic without excluding this year',()=>{
 const result=recommendArticleImages('生成年会的一篇活动回顾',[photo('meeting',['公司','年会'],'2026-09-20'),photo('sports',['体育节'],'2026-09-20')]);
 assert.deepEqual(result.assets.map(a=>a.id),['meeting']);
 assert.deepEqual(result.topicPath,['公司','年会']);
});
test('an explicitly named child topic takes priority over its longer parent name',()=>{
 const result=recommendArticleImages('生成公司活动年会回顾',[photo('meeting',['公司活动','年会']),photo('sports',['公司活动','体育节'])]);
 assert.deepEqual(result.topicPath,['公司活动','年会']);
 assert.deepEqual(result.assets.map(a=>a.id),['meeting']);
});
test('an explicitly named parent disambiguates identical child topic names',()=>{
 const result=recommendArticleImages('北京年会回顾',[photo('shanghai',['上海','年会']),photo('beijing',['北京','年会'])]);
 assert.deepEqual(result.topicPath,['北京','年会']);
 assert.deepEqual(result.assets.map(a=>a.id),['beijing']);
});
test('an explicit year filters by image time rather than upload time',()=>{
 const result=recommendArticleImages('写一篇2025年年会文章',[photo('old',['年会'],'2025-12-20',{createdAt:'2026-10-08'}),photo('new',['年会'],'2026-09-20')]);
 assert.deepEqual(result.assets.map(a=>a.id),['old']);
});
test('an exact date excludes other dates and images with unknown capture time',()=>{
 const result=recommendArticleImages('2026年9月20日年会',[photo('right',['年会'],'2026-09-20'),photo('other',['年会'],'2026-09-21'),photo('unknown',['年会'],null,{createdAt:'2026-09-20'})]);
 assert.deepEqual(result.assets.map(a=>a.id),['right']);
});
test('last year means the previous calendar year even if it is the latest archived year',()=>{
 const result=recommendArticleImages('去年年会回顾',[photo('previous',['年会'],'2025-12-20'),photo('older',['年会'],'2024-12-20')],2026);
 assert.deepEqual(result.assets.map(a=>a.id),['previous']);
});
test('current manual topics take priority over old AI suggestions',()=>{
 const result=recommendArticleImages('年会',[photo('corrected',['体育节'],null,{classification:{topicPath:['体育节'],aiTopicPath:['年会'],topicSource:'manual'}})]);
 assert.deepEqual(result.assets,[]);
});
test('a text-only request does not select photos',()=>{
 assert.deepEqual(recommendArticleImages('年会，纯文字不要配图',[photo('meeting',['年会'])]).assets,[]);
});

test('volunteer event matches date shorthand and Chinese folder spelling',()=>{
 const materials=[photo('volunteer',['十二五国际志愿者日']),photo('meeting',['年会'])];
 for(const prompt of ['生成一篇125国际志愿者活动的文章800字，图片数量自己把控','12·5国际志愿者日活动回顾','１２５国际志愿者活动','12月5日国际志愿者日活动回顾','写一篇国际志愿者日的文章']){
  const result=recommendArticleImages(prompt,materials);
  assert.deepEqual(result.assets.map(a=>a.id),['volunteer'],prompt);
  assert.deepEqual(result.topicPath,['十二五国际志愿者日']);
 }
});

test('partial event names do not match unrelated topics or generic activity words',()=>{
 const materials=[photo('volunteer',['十二五国际志愿者日']),photo('campus',['校园活动']),photo('product',['保温杯经典款'])];
 for(const prompt of ['志愿者培训活动','写一篇活动文章','保温杯运动款推广'])assert.deepEqual(recommendArticleImages(prompt,materials).assets,[],prompt);
});
