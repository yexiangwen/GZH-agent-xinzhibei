import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';
import { articleImagePlacements } from '../src/imageSelection.js';
import { useWechatConnection } from '../src/useWechatConnection.js';

async function component(){
 const file='ArticlePreview.jsx',source=await readFile(new URL('../src/components/'+file,import.meta.url),'utf8');
 const {code}=await transformWithEsbuild(source,file,{loader:'jsx',format:'cjs',jsxFactory:'React.createElement',jsxFragment:'React.Fragment'});
 const module={exports:{}};
 new Function('require','module','exports','React',code)(id=>id==='react'?React:id==='../useWechatConnection.js'?{useWechatConnection}:id==='../imageSelection.js'?{articleImagePlacements}:id==='./OnlineArticleImages.jsx'?{safeImageSource:()=>null}:id.endsWith('.css')?{}:new Proxy({},{get:()=>()=>null}),module,module.exports,React);
 return module.exports.ArticlePreview;
}
test('article preview shows a labelled product brand independently of prose and image placements',async()=>{
 const Preview=await component(),article={title:'产品介绍',digest:'摘要',coverAssetId:'product',sections:[{heading:'产品',text:'正文保持原样',imageId:null}],brandLogo:{assetId:'logo',brandId:'apple',brandName:'Apple'},brandLogoReview:{status:'review',message:'请核对产品品牌。'}};
 const html=renderToStaticMarkup(React.createElement(Preview,{article,materials:[{id:'product',url:'/api/materials/product/file'}],services:{},reader:true}));
 assert.match(html,/产品品牌/);assert.match(html,/alt="Apple Logo"/);
 assert.match(html,/src="\/api\/materials\/logo\/file"/);
 assert.match(html,/正文保持原样/);assert.match(html,/article-brand-logo/);
});

test('saved draft logo preview uses the draft-scoped permission checked file endpoint',async()=>{
 const Preview=await component(),article={id:'saved-draft',title:'产品介绍',digest:'摘要',coverAssetId:null,sections:[{heading:'',text:'正文',imageId:null}],brandLogo:{assetId:'logo',brandName:'Apple'}};
 const html=renderToStaticMarkup(React.createElement(Preview,{article,materials:[],services:{},reader:true}));
 assert.match(html,/src="\/api\/drafts\/saved-draft\/brand-logo"/);
 assert.doesNotMatch(html,/\/api\/materials\/logo\/file/);
});
