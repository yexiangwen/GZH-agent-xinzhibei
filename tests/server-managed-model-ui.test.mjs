import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';

async function component(){
 const {code}=await transformWithEsbuild(await readFile(new URL('../src/components/ModelSettings.jsx',import.meta.url),'utf8'),'ModelSettings.jsx',{loader:'jsx',format:'cjs',jsxFactory:'React.createElement',jsxFragment:'React.Fragment'});
 const module={exports:{}};
 new Function('require','module','exports','React',code)(id=>id==='react'?React:id==='../api.js'?{api:()=>{throw new Error('No API calls during status render');},dateTime:value=>value}:id==='./Shared.jsx'?{Busy:({text})=>React.createElement('span',null,text)}:new Proxy({},{get:()=>()=>null}),module,module.exports,React);
 assert.equal(typeof module.exports.ServerModelStatus,'function');return module.exports.ServerModelStatus;
}

test('server model status shows inherited models without key forms or claiming a successful connection',async()=>{
 const Component=await component();const html=renderToStaticMarkup(React.createElement(Component,{data:{activeProvider:'deepseek',environmentConfigured:true,environmentVisionConfigured:true,environmentModel:'server-writer',environmentVisionModel:'server-vision'}}));
 assert.match(html,/服务器统一提供/);assert.match(html,/server-writer/);assert.match(html,/server-vision/);assert.match(html,/检查文章和图片服务/);assert.match(html,/不需要重新连接/);
 assert.doesNotMatch(html,/<input|<select|保存配置|设为当前使用|连接测试通过/);
});

test('missing server configuration and failed checks direct users to maintenance without showing a credential entry',async()=>{
 const Component=await component();const html=renderToStaticMarkup(React.createElement(Component,{data:{environmentConfigured:false,environmentVisionConfigured:false},result:{ok:false,message:'模型服务暂不可用',at:'test'}}));
 assert.match(html,/联系维护者/);assert.match(html,/模型服务暂不可用/);assert.doesNotMatch(html,/<input|<select|填写.*Key/);
});
