import test from 'node:test';
import assert from 'node:assert/strict';
import { searchMaterials } from '../src/materialSearch.js';

const materials=[
 {id:'volunteer',kind:'image',name:'IMG.jpg',capturedAt:'2025-12-05',classification:{topicPath:['国际志愿者日'],tags:['合影'],summary:'青年志愿者协会开展公益服务'}},
 {id:'cup',kind:'image',classification:{topicPath:['产品','保温杯'],tags:['特写']},description:'杯盖细节'},
 {id:'doc',kind:'document',name:'活动方案.docx',text:'志愿服务现场签到安排'},
 {id:'other',kind:'image',createdAt:'2025-12-05',classification:{topicPath:['年会']}},
];
test('fuzzy search finds aliases, descriptions, tags, documents and short misspellings',()=>{
 for(const query of ['志原者','青志协','公益 合影'])assert.ok(searchMaterials(query,materials).some(x=>x.id==='volunteer'),query);
 assert.equal(searchMaterials('水杯 特写',materials)[0].id,'cup');
 assert.equal(searchMaterials('杯盖',materials)[0].id,'cup');
 assert.equal(searchMaterials('杯',materials)[0].id,'cup');
 assert.equal(searchMaterials('志愿者合影',materials)[0].id,'volunteer');
 assert.equal(searchMaterials('签到',materials)[0].id,'doc');
 assert.deepEqual(searchMaterials('不存在的内容',materials),[]);
});
test('search dates use image time exclusively and preserve all-token intent',()=>{
 assert.deepEqual(searchMaterials('2025年 志愿者',materials).map(x=>x.id),['volunteer']);
 assert.deepEqual(searchMaterials('2025-12-05',materials).map(x=>x.id),['volunteer']);
 assert.deepEqual(searchMaterials('志愿者 特写',materials),[]);
 assert.deepEqual(searchMaterials('',materials),materials);
});

test('event date shorthand finds Chinese topic names without fuzzy matching unrelated filename years',()=>{
 const photos=[{id:'event',kind:'image',classification:{topicPath:['十二五国际志愿者日']}},{id:'year-file',kind:'image',name:'IMG_20251201.jpg',classification:{topicPath:['年会']}},{id:'training',kind:'image',classification:{topicPath:['志愿者培训']}}];
 for(const query of ['125','１２５','12.5','12·5','12月5日','十二月五日','十二五','125志愿者','12.5 志愿者'])assert.deepEqual(searchMaterials(query,photos).map(a=>a.id),['event'],query);
 assert.deepEqual(searchMaterials('2025-12-05',photos),[],'event topic dates are not verified image time');
});
