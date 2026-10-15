import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';
async function component(file){const {code}=await transformWithEsbuild(await readFile(new URL('../src/components/'+file,import.meta.url),'utf8'),file,{loader:'jsx',format:'cjs',jsxFactory:'React.createElement',jsxFragment:'React.Fragment'});const module={exports:{}};new Function('require','module','exports','React',code)(id=>id==='react'?React:id==='../api.js'?{api:()=>{throw new Error('network must not run during render');}}:id==='./Shared.jsx'?{Busy:()=>null}:new Proxy({},{get:()=>()=>null}),module,module.exports,React);return module.exports;}
test('network picker renders an explicit search action, source scope and confirm action without requesting on render',async()=>{
 const {OnlineArticleImages}=await component('OnlineArticleImages.jsx');
 const html=renderToStaticMarkup(React.createElement(OnlineArticleImages,{article:{id:'d',prompt:'加入中秋元素',createdAt:'now'},slot:{slot:'section',sectionIndex:0},onSave:()=>{},onClose:()=>{}}));
 assert.match(html,/搜索图片/);assert.match(html,/来源/);assert.match(html,/只用于视觉点缀/);assert.match(html,/确认使用/);
});
