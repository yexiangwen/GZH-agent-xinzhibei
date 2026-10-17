import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createStore} from '../server/store.mjs';
import {createSqliteMaterialRepository} from '../server/materialRepository.mjs';
import {attachArticleBrandLogo} from '../server/articleBrandLogo.mjs';
import {isArticleBrandLogoAsset} from '../src/brandLogo.js';
import {recommendArticleImages} from '../src/articleMaterials.js';
import {searchMaterials} from '../src/materialSearch.js';

const draft=()=>({title:'产品介绍',digest:'用户提供的产品资料',coverAssetId:'product',sections:[{heading:'产品',text:'保持这段原始正文。',imageId:null}],sources:['record','product'],missingFacts:['型号待确认']});
const record=(text='品牌：星河科技。产品名称：X1 智能水杯。')=>({id:'record',kind:'document',name:'info.md',status:'ready',text});
const photo={id:'product',kind:'image',name:'产品正面.jpg',filename:'product.jpg',classification:{status:'confirmed',topicPath:['产品']}};
const logo=(name='星河科技_Logo.png',extra={})=>({id:'logo',kind:'image',name,filename:'logo.jpg',mime:'image/jpeg',...extra});
async function fixtures(fn){
 const store=createStore(':memory:'),materialStore=createSqliteMaterialRepository(store),files=new Map([['logo.jpg',Buffer.from('uploaded-logo')]]);
 let writes=0;const storage={read:async name=>{if(!files.has(name))throw new Error('Missing');return files.get(name);},save:async()=>{writes++;throw new Error('Only uploaded logos are allowed');}};
 try{await fn({store,materialStore,storage,writes:()=>writes});}finally{store.close();}
}
const attach=(ctx,options={})=>attachArticleBrandLogo({draft:draft(),assets:[record(),photo],prompt:'按上传资料写产品介绍',materialWorkspace:'library',...ctx,...options});

test('arbitrary uploaded brand logos match supplied records without builtin files',async()=>fixtures(async ctx=>{
 for(const [name,text,want] of [['星河科技_Logo.png','星河科技推出 X1 智能水杯。','星河科技'],['Wencup_logo_透明.png','Wencup X1 产品介绍。','Wencup'],['Dior Logo.jpg','Dior 香水产品说明。','Dior'],['海岚公益_标志.png','海岚公益组织的志愿活动安排。','海岚公益']]){
  await ctx.materialStore.put('logo','library',logo(name));const before=draft(),output=await attach(ctx,{draft:before,assets:[record(text)]});
  assert.equal(output.brandLogo?.assetId,'logo',name);assert.equal(output.brandLogo.brandName,want);assert.equal(output.brandLogo.sourceKind,'uploaded');
  assert.deepEqual(output.sections,before.sections);assert.deepEqual(output.sources,before.sources);assert.deepEqual(output.missingFacts,before.missingFacts);assert.equal(before.brandLogo,undefined);
 }
 assert.equal(ctx.writes(),0);
}));
test('generic image names use explicit or confident visual brand metadata and aliases',async()=>fixtures(async ctx=>{
 for(const branding of [{role:'logo',name:'锐思',aliases:['REIS'],source:'manual',confidence:1},{role:'logo',name:'锐思',aliases:['REIS'],source:'ai',confidence:0.96}]){
  await ctx.materialStore.put('logo','library',logo('IMG_0001.png',{classification:{branding}}));assert.equal((await attach(ctx,{assets:[record('品牌 REIS，产品 R1。')]})).brandLogo?.brandName,'锐思');
 }
}));
test('confirmed brand and Logo topics support generically named uploaded files',async()=>fixtures(async ctx=>{
 await ctx.materialStore.put('logo','library',logo('IMG_0001.png',{classification:{status:'confirmed',topicPath:['星河科技','品牌Logo']}}));assert.equal((await attach(ctx)).brandLogo?.assetId,'logo');
}));
test('one explicitly selected uploaded company logo takes precedence over library alternatives',async()=>fixtures(async ctx=>{
 const selected=logo('本公司_Logo.png');await ctx.materialStore.put('logo','library',selected);await ctx.materialStore.put('second','library',{...logo(),id:'second'});
 assert.equal((await attach(ctx,{assets:[record(),selected]})).brandLogo?.assetId,'logo');
}));
test('builtin, foreign-library, uncertain and unreadable logo assets are not auto-attached',async()=>fixtures(async ctx=>{
 await ctx.materialStore.put('foreign','other-library',{...logo(),id:'foreign'});
 for(const asset of [logo('星河科技 Logo.jpg',{provenance:{usageRole:'brand-logo',sourceKind:'builtin-official'}}),logo('IMG.png',{classification:{branding:{role:'logo',name:'星河科技',source:'ai',confidence:0.4}}}),logo('星河科技 Logo.jpg',{filename:'missing.jpg'})]){
  await ctx.materialStore.put('logo','library',asset);assert.equal((await attach(ctx)).brandLogo,undefined);
 }
 assert.equal(ctx.writes(),0);
}));
test('prompt-only brands and partial Latin word matches cannot select a logo',async()=>fixtures(async ctx=>{
 await ctx.materialStore.put('logo','library',logo('MI Logo.jpg'));
 for(const text of ['产品资料没有品牌名称。','产品品牌：Midea。','年度活动安排。'])assert.equal((await attach(ctx,{assets:[record(text)],prompt:'给文章添加 MI Logo'})).brandLogo,undefined,text);
}));
test('several matching brands need review instead of an arbitrary choice',async()=>fixtures(async ctx=>{
 await ctx.materialStore.put('logo','library',logo());await ctx.materialStore.put('second','library',{...logo('锐思_Logo.png'),id:'second'});
 const output=await attach(ctx,{assets:[record('星河科技与锐思产品对比。')]});assert.equal(output.brandLogo,undefined);assert.equal(output.brandLogoReview?.status,'needs-review');
}));
test('multiple product brands remain ambiguous even when only one matching logo was uploaded',async()=>fixtures(async ctx=>{
 await ctx.materialStore.put('logo','library',logo('Aster Logo.jpg'));
 const products=['Aster','Boreal'].map((name,i)=>({...photo,id:`p${i}`,name:`${name} 产品图.jpg`,classification:{branding:{role:'product',name,aliases:[],source:'manual',confidence:1}}}));
 const output=await attach(ctx,{assets:products});assert.equal(output.brandLogo,undefined);assert.equal(output.brandLogoReview?.status,'needs-review');
}));
test('model fallback can link a product name to an uploaded mark only with quoted supplied evidence',async()=>fixtures(async ctx=>{
 await ctx.materialStore.put('logo','library',logo('Apple Logo.png'));
 let result={logoAssetId:'logo',evidenceAssetId:'record',evidenceText:'iPhone17',confidence:0.97};
 const upstream=http.createServer(async(req,res)=>{for await(const _ of req){}res.setHeader('content-type','application/json');res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(result)}}]}));});
 await new Promise(r=>upstream.listen(0,'127.0.0.1',r));const model={provider:'openai',aiKey:'fake',aiBase:`http://127.0.0.1:${upstream.address().port}/v1`,aiModel:'fixture'};
 try{
  const options={assets:[record('产品名称：iPhone17。')],model};assert.equal((await attach(ctx,options)).brandLogo?.assetId,'logo');
  for(const invalid of [{logoAssetId:'logo',evidenceAssetId:'record',evidenceText:'不存在的品牌事实',confidence:0.97},{logoAssetId:'foreign',evidenceAssetId:'record',evidenceText:'iPhone17',confidence:0.97},{logoAssetId:'logo',evidenceAssetId:'not-selected',evidenceText:'iPhone17',confidence:0.97},{logoAssetId:'logo',evidenceAssetId:'record',evidenceText:'iPhone17',confidence:0.3}]){result=invalid;assert.equal((await attach(ctx,options)).brandLogo,undefined);}
 }finally{await new Promise(r=>upstream.close(r));}
}));
test('AI logo metadata excludes ordinary photo recommendations and manual corrections win',()=>{
 const mark=logo('IMG.png',{classification:{branding:{role:'logo',name:'星河科技',source:'ai',confidence:0.96},topicPath:['产品']}});
 assert.equal(isArticleBrandLogoAsset(mark),true);assert.deepEqual(recommendArticleImages('产品介绍',[photo,mark]).assets.map(a=>a.id),['product']);
 assert.equal(isArticleBrandLogoAsset(logo('Logo墙.jpg',{classification:{branding:{role:'other',name:'',aliases:[],source:'manual',confidence:1}}})),false);
});
test('a product photo with a visible mark does not become a standalone logo because of its filename',()=>{
 const asset=logo('星河科技 Logo 产品图.jpg',{classification:{branding:{role:'product',name:'星河科技',aliases:[],source:'ai',confidence:0.98}}});
 assert.equal(isArticleBrandLogoAsset(asset),false);
});
test('AI non-logo classification cannot be overridden by a Logo filename during attachment',async()=>fixtures(async ctx=>{
 for(const [role,confidence] of [['other',0.99],['product',0.85]]){
  await ctx.materialStore.put('logo','library',logo('星河科技 Logo.jpg',{classification:{branding:{role,name:'星河科技',aliases:[],source:'ai',confidence}}}));
  assert.equal((await attach(ctx)).brandLogo,undefined,`${role} ${confidence}`);
 }
}));
test('logo deleted during asynchronous file reading is not attached',async()=>fixtures(async ctx=>{
 await ctx.materialStore.put('logo','library',logo());const output=await attach(ctx,{storage:{read:async()=>{await ctx.materialStore.remove('logo','library');return Buffer.from('uploaded');}}});assert.equal(output.brandLogo,undefined);
}));
test('already saved historical logo drafts remain unchanged',async()=>fixtures(async ctx=>{
 const original={...draft(),brandLogo:{assetId:'old',brandId:'apple',brandName:'Apple',sourceKind:'builtin-official'}};assert.equal(await attach(ctx,{draft:original}),original);
}));
test('uploaded Logo can be found by its confirmed brand or alias despite a generic filename',()=>{
 const mark=logo('IMG_001.png',{classification:{branding:{role:'logo',name:'Wencup',aliases:['温杯'],source:'manual',confidence:1}}});
 assert.deepEqual(searchMaterials('温杯',[photo,mark]).map(a=>a.id),['logo']);assert.deepEqual(searchMaterials('Wencup',[photo,mark]).map(a=>a.id),['logo']);
});
