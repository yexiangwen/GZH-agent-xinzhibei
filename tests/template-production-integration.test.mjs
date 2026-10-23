import test from 'node:test';
import assert from 'node:assert/strict';
import {renderArticle} from '../server/domain.mjs';
import {renderLayoutBody} from '../shared/article-layout.mjs';
test('learned layouts preserve uploaded brand logo and deduplicate article pictures',()=>{
 const article={title:'新品',digest:'摘要',templateSnapshot:{},coverAssetId:'cover',sections:[{text:'正文',imageId:'duplicate'},{text:'下一段',imageId:'body'}],brandLogo:{assetId:'logo',brandName:'品牌 <A>'}};
 const urls={cover:'https://example.test/cover.jpg',duplicate:'https://example.test/cover.jpg',body:'https://example.test/body.jpg',logo:'https://example.test/logo.jpg'};
 const html=renderArticle(article,urls); assert.match(html,/产品品牌/);assert.match(html,/品牌 &lt;A&gt;/);assert.equal((html.match(/cover.jpg/g)||[]).length,1);assert.equal((html.match(/logo.jpg/g)||[]).length,1);
 assert.match(renderLayoutBody(article,{...urls,logo:'/api/drafts/draft-id/brand-logo'}),/\/api\/drafts\/draft-id\/brand-logo/);
});
