import test from 'node:test';
import assert from 'node:assert/strict';
import { parseArticle, inspectArticle, renderArticle } from '../server/domain.mjs';
import { createStore } from '../server/store.mjs';

const article = () => ({title:'秋日新品',digest:'日常好物',coverAssetId:'a',sections:[{heading:'产品介绍',text:'米白色陶瓷杯',imageId:'a'}],missingFacts:[],sources:['a']});
test('renders untrusted article text as text, with approved image URLs only', () => {
  const input=article(); input.sections[0].text='<script>alert(1)</script>';
  const html=renderArticle(input, {a:'https://mmbiz.qpic.cn/a.jpg'});
  assert.ok(!html.includes('<script>')); assert.ok(html.includes('&lt;script&gt;'));
  assert.throws(()=>renderArticle(input,{a:'javascript:alert(1)'}));
});
test('rejects model references outside the supplied material library', () => {
  const input=article(); input.sections[0].imageId='other-workspace';
  assert.throws(()=>parseArticle(input,[{id:'a',kind:'image'}]));
});

test('export displays a body image once even in old drafts with repeated IDs or URLs',()=>{
 const input=article();input.coverAssetId=null;
 input.sections=[{heading:'一',text:'正文',imageId:'a'},{heading:'二',text:'正文',imageId:'a'},{heading:'三',text:'正文',imageId:'b'}];
 const html=renderArticle(input,{a:'https://example.com/same.jpg',b:'https://example.com/same.jpg'});
 assert.equal((html.match(/<img /g)||[]).length,1);
});
test('empty or whitespace-only model article is rejected instead of saved as complete', () => {
  const input=article(); input.sections[0].text='   ';
  assert.throws(()=>parseArticle(input,[{id:'a',kind:'image'}]));
  input.sections[0].text='正文'; input.digest='   ';
  assert.throws(()=>parseArticle(input,[{id:'a',kind:'image'}]));
});
test('keeps unresolved facts and detects high-risk promotional claims', () => {
  const input=article(); input.sections[0].text='全网第一，100%治愈。'; input.missingFacts=['活动地点'];
  const report=inspectArticle(input);
  assert.ok(report.some(x=>x.level==='high'));
  assert.ok(report.some(x=>x.code==='missing-fact'&&x.text==='活动地点'));
});
test('SQLite materials and drafts cannot cross workspace boundaries', () => {
  const store=createStore(':memory:');
  store.put('material','a','owner-a',{name:'private'});
  assert.equal(store.get('material','a','owner-b'),null);
  assert.equal(store.list('material','owner-b').length,0);
  assert.equal(store.remove('material','a','owner-b'),false);
  assert.equal(store.get('material','a','owner-a').name,'private');
  store.close();
});
