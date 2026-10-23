import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLayout,renderLayoutBody } from '../shared/article-layout.mjs';
import { validateArticleUrl,isPublicAddress,extractEvidence,fetchArticle } from '../server/template-source.mjs';
test('layout limits reject executable styles and render content as text',()=>{
 assert.throws(()=>normalizeLayout({textColor:'red; background:url(https://evil.test)'}));
 assert.throws(()=>normalizeLayout({bodyFontSize:1000}));
 const article={digest:'摘要',sections:[{heading:'<script>x</script>',text:'<img onerror=x>',imageId:'a'}],templateSnapshot:{imagePosition:'before',textColor:'#123456'}};
 const html=renderLayoutBody(article,{a:'https://example.com/a.png'});
 assert.ok(html.includes('&lt;script&gt;'));assert.ok(!html.includes('<script>'));assert.ok(html.indexOf('<img')<html.indexOf('&lt;img'));assert.match(html,/#123456/);
});
test('source URL and address validation only permit public WeChat articles',()=>{
 assert.equal(validateArticleUrl('https://mp.weixin.qq.com/s/example').hostname,'mp.weixin.qq.com');
 for(const url of ['http://mp.weixin.qq.com/s/a','https://evil.test/s/a','https://mp.weixin.qq.com@127.0.0.1/s/a','https://mp.weixin.qq.com/','https://mp.weixin.qq.com:444/s/a'])assert.throws(()=>validateArticleUrl(url));
 for(const ip of ['127.0.0.1','10.1.2.3','169.254.169.254','::1','::ffff:127.0.0.1','fc00::1'])assert.equal(isPublicAddress(ip),false);
 assert.equal(isPublicAddress('8.8.8.8'),true);
});
test('HTML extraction uses article evidence and strips scripts, events and remote resources',()=>{
 const result=extractEvidence('<html><head><title>测试</title></head><body><nav>导航</nav><div id="js_content"><h2 style="color:#336699" onclick="bad()">标题</h2><p>这是一段用于提取文章格式的正文，必须有足够内容避免空页面。</p><script>stealSecret()</script><img src="https://tracker.test/x"/></div></body></html>');
 assert.equal(result.title,'测试');assert.match(JSON.stringify(result),/#336699/);assert.doesNotMatch(JSON.stringify(result),/stealSecret|tracker.test|onclick|导航/);
 assert.throws(()=>extractEvidence('<html><body>请完成验证</body></html>'));
});
test('source fetch rejects DNS resolving to private networks before requesting',async()=>{
 await assert.rejects(fetchArticle('https://mp.weixin.qq.com/s/a',{lookup:async()=>[{address:'127.0.0.1',family:4}]}),/公网/);
});

test('shared layout supports local sample images without accepting protocol-relative URLs',()=>{
 const article={coverAssetId:'a',sections:[],templateSnapshot:{}};
 assert.match(renderLayoutBody(article,{a:'/assets/autumn-cup.png'}),/autumn-cup.png/);
 assert.throws(()=>renderLayoutBody(article,{a:'//evil.test/picture'}));
});
test('redirects to non-WeChat or private domains are rejected without a second request',async()=>{
 let calls=0;
 await assert.rejects(fetchArticle('https://mp.weixin.qq.com/s/a',{lookup:async()=>[{address:'8.8.8.8',family:4}],request:async()=>{calls++;return {redirect:'https://127.0.0.1/s/a'};}}),/HTTPS/);
 assert.equal(calls,1);
});
