import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { renderArticle } from '../server/domain.mjs';
import { createStore } from '../server/store.mjs';
import { createSqliteMaterialRepository } from '../server/materialRepository.mjs';
import { createLocalMaterialStorage } from '../server/materialStorage.mjs';
import { recommendArticleImages } from '../src/articleMaterials.js';
import { recommendStoredImages } from '../server/imageRecommendations.mjs';
import { createWechat } from '../server/wechat.mjs';

const draft=()=>({title:'产品介绍',digest:'用户提供的产品资料',coverAssetId:'product',sections:[{heading:'产品',text:'保持这段原始正文。',imageId:null}],sources:['product'],missingFacts:['型号待确认']});
const product=(name='Apple iPhone 产品正面.jpg')=>({id:'product',kind:'image',name,filename:'product.jpg',mime:'image/jpeg',classification:{status:'confirmed',topicPath:['产品']}});
async function fixtures(fn){
 const directory=await mkdtemp(path.join(tmpdir(),'article-brand-logo-'));
 const store=createStore(':memory:'),materialStore=createSqliteMaterialRepository(store),storage=createLocalMaterialStorage(directory);
 try{await storage.initialize();await storage.save('product.jpg',await sharp({create:{width:100,height:100,channels:3,background:'white'}}).jpeg().toBuffer());await fn({store,materialStore,storage});}
 finally{store.close();await rm(directory,{recursive:true,force:true});}
}
async function attach(options){
 const helper=await import('../server/articleBrandLogo.mjs').catch(()=>({}));
 assert.equal(typeof helper.attachArticleBrandLogo,'function','new drafts need the scoped brand-logo attachment helper');
 return helper.attachArticleBrandLogo(options);
}

test('HTML displays the product brand separately without replacing cover or changing article text',()=>{
 const article={...draft(),brandLogo:{assetId:'logo',brandId:'apple',brandName:'Apple',sourceKind:'builtin-official'}};
 const html=renderArticle(article,{product:'https://example.com/product.jpg',logo:'https://example.com/logo.jpg'});
 assert.match(html,/产品品牌/);
 assert.match(html,/alt="Apple Logo"/);
 assert.match(html,/max-width:120px/);
 assert.equal((html.match(/https:\/\/example.com\/logo.jpg/g)||[]).length,1);
 assert.match(html,/保持这段原始正文。/);
 assert.match(html,/product.jpg/);
});


test('brand names in prompt alone, fruit names, uncertain AI topics and conflicting selected brands do not attach logos',async()=>fixtures(async({materialStore,storage})=>{
 const cases=[
  {assets:[product('年会现场.jpg')],prompt:'添加苹果华为三星Logo'},
  {assets:[product('苹果水果.jpg')],prompt:'苹果促销'},
  {assets:[{...product('IMG_001.jpg'),classification:{status:'pending',topicPath:['华为']}}],prompt:'介绍华为'},
  {assets:[product('Apple iPhone.jpg'),{...product('华为 Mate 产品.jpg'),id:'second'}],prompt:'手机介绍'},
 ];
 for(const item of cases){const output=await attach({draft:draft(),...item,materialWorkspace:'library',materialStore,storage});assert.equal(output.brandLogo,undefined,JSON.stringify(item));}
}));


test('explicit uploaded logo in the same library is preferred over a builtin and never reads another library',async()=>fixtures(async({materialStore,storage})=>{
 const logo={...product('Apple Logo.jpg'),id:'uploaded-logo',filename:'uploaded-logo.jpg'};
 await storage.save(logo.filename,await storage.read('product.jpg'));await materialStore.put(logo.id,'library',logo);
 await materialStore.put('foreign-logo','other-library',{...logo,id:'foreign-logo'});
 const output=await attach({draft:draft(),assets:[product()],prompt:'介绍手机',materialWorkspace:'library',materialStore,storage});
 assert.equal(output.brandLogo.assetId,'uploaded-logo');assert.equal(output.brandLogo.sourceKind,'uploaded');
 assert.equal((await materialStore.list('library')).length,1);
}));

test('ordinary filename separators and Chinese Apple logo names keep uploaded logos discoverable',async()=>fixtures(async({materialStore,storage})=>{
 const logo={...product('苹果_Logo.jpg'),id:'apple-logo',filename:'apple-logo.jpg'};
 await storage.save(logo.filename,await storage.read('product.jpg'));await materialStore.put(logo.id,'library',logo);
 const output=await attach({draft:draft(),assets:[product('苹果手机_产品正面.jpg')],prompt:'介绍手机',materialWorkspace:'library',materialStore,storage});
 assert.equal(output.brandLogo?.assetId,'apple-logo');
 assert.equal(output.brandLogo.sourceKind,'uploaded');
}));


test('unready, online illustration, ambiguous multi-brand and fruit documents cannot supply a brand',async()=>fixtures(async({materialStore,storage})=>{
 const document={id:'info',kind:'document',name:'info.md',status:'ready',text:'iPhone17 产品介绍。'};
 for(const asset of [{...document,status:'needs-description'},{...document,provenance:{usageRole:'illustration'}},{...document,text:'iPhone17、华为和三星产品对比。'},{...document,text:'苹果水果与果园介绍。'}]){
  const output=await attach({draft:draft(),assets:[asset],prompt:'iPhone17 产品介绍',materialWorkspace:'library',materialStore,storage});
  assert.equal(output.brandLogo,undefined,JSON.stringify(asset));
 }
}));

test('star-rated hotels, Sanxingdui and company events are not evidence of a product brand',async()=>fixtures(async({materialStore,storage})=>{
 const cases=[
  {...product('三星级酒店年会.jpg'),classification:{status:'confirmed',topicPath:['年会']}},
  {...product('三星堆参观.jpg'),classification:{status:'confirmed',topicPath:['参观']}},
  product('三星堆文化产品.jpg'),
  {...product('三星酒店年会.jpg'),classification:{status:'confirmed',topicPath:['年会']}},
  {...product('华为年会.jpg'),classification:{status:'confirmed',topicPath:['年会']}},
  {...product('Apple 公司活动.jpg'),classification:{status:'confirmed',topicPath:['公司活动']}},
  {id:'record',kind:'document',name:'info.md',status:'ready',text:'公司年会在三星级酒店举行。'},
  {id:'record',kind:'document',name:'info.md',status:'ready',text:'年会在三星级酒店举行，现场展示了手机产品。'},
 ];
 for(const asset of cases){
  const output=await attach({draft:draft(),assets:[asset],prompt:'按照已上传资料写活动回顾',materialWorkspace:'library',materialStore,storage});
  assert.equal(output.brandLogo,undefined,asset.name);
 }
 assert.equal((await materialStore.list('library')).length,0);
}));



test('ordinary photo recommendations exclude system and explicitly named uploaded logos',async()=>{
 const photos=[{...product('iPhone 正面.jpg'),classification:{status:'confirmed',topicPath:['产品']}},{...product('Apple Logo.jpg'),id:'uploaded-logo',filename:'uploaded-logo.jpg',classification:{status:'confirmed',topicPath:['产品']}},{...product('brand.jpg'),id:'builtin-logo',filename:'builtin-logo.jpg',provenance:{usageRole:'brand-logo'},classification:{status:'confirmed',topicPath:['产品']}}];
 assert.deepEqual(recommendArticleImages('产品介绍',photos).assets.map(asset=>asset.id),['product']);
 const bytes=await sharp({create:{width:60,height:60,channels:3,background:'red'}}).jpeg().toBuffer();
 assert.deepEqual((await recommendStoredImages('产品介绍',photos,{read:async()=>bytes})).assets.map(asset=>asset.id),['product']);
});

test('WeChat uploads the separate logo from the draft library and includes it in final HTML',async()=>{
 const originalFetch=globalThis.fetch,reads=[],uploads=[];let content;
 globalThis.fetch=async(url,options={})=>{
  const endpoint=new URL(url).pathname;
  if(endpoint.endsWith('/stable_token'))return Response.json({access_token:'test-token'});
  if(endpoint.endsWith('/add_material'))return Response.json({media_id:'cover-media'});
  if(endpoint.endsWith('/uploadimg')){uploads.push(options.body);return Response.json({url:`https://mmbiz.qpic.cn/${uploads.length}.jpg`});}
  if(endpoint.endsWith('/draft/add')){content=JSON.parse(options.body).articles[0].content;return Response.json({media_id:'draft-media'});}
  throw new Error('Unexpected remote endpoint');
 };
 try{
  const wechat=createWechat({mode:'live',wechatAppId:'test',wechatSecret:'test',wechatOwner:'owner@example.test',storage:{read:async filename=>Buffer.from(filename)}},{},{get:async(id,workspace)=>{reads.push([id,workspace]);return {id,kind:'image',filename:`${id}.jpg`};}});
  const result=await wechat.publish({email:'owner@example.test',workspace:'account'},{...draft(),materialWorkspace:'shared-library',brandLogo:{assetId:'logo',brandName:'Apple',sourcePageUrl:'https://untrusted.example/no-download'}},()=>{});
  assert.equal(result,'draft-media');assert.equal(uploads.length,2);
  assert.deepEqual(reads,[['product','shared-library'],['product','shared-library'],['logo','shared-library']]);
  assert.match(content,/产品品牌/);assert.match(content,/https:\/\/mmbiz.qpic.cn\/2.jpg/);
 }finally{globalThis.fetch=originalFetch;}
});
