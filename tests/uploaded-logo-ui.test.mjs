import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';

async function component() {
 let source;
 try {source=await readFile(new URL('../src/components/ImageBrandFields.jsx',import.meta.url),'utf8');}
 catch(error) {if(error.code==='ENOENT')assert.fail('image details need editable uploaded-brand fields');throw error;}
 const {code}=await transformWithEsbuild(source,'ImageBrandFields.jsx',{loader:'jsx',format:'cjs',jsxFactory:'React.createElement',jsxFragment:'React.Fragment'});
 const module={exports:{}};
 new Function('require','module','exports','React',code)(()=>assert.fail('the image brand fields must not require external services'),module,module.exports,React);
 return module.exports.ImageBrandFields;
}

function fields(element) {
 if(!React.isValidElement(element))return [];
 return [element,...React.Children.toArray(element.props.children).flatMap(fields)];
}

test('image details render all image roles and arbitrary Chinese or English brand names',async()=>{
 const Fields=await component();
 const html=renderToStaticMarkup(React.createElement(Fields,{branding:{role:'logo',name:'星野 HOSHINO',aliases:['星野','HOSHINO'],source:'manual'}}));
 assert.match(html,/普通图片/);
 assert.match(html,/产品图片/);
 assert.match(html,/<option value="logo" selected="">品牌 Logo<\/option>/);
 assert.match(html,/value="星野 HOSHINO"/);
 assert.match(html,/value="星野、HOSHINO"/);
 assert.match(html,/品牌名称/);
 assert.match(html,/别名/);
 assert.match(html,/自动使用/);
});

test('editing a role or brand name marks it manual without losing other brand information',async()=>{
 const Fields=await component(),changes=[];
 const branding={role:'product',name:'星野',aliases:['HOSHINO'],confidence:0.91,source:'ai'};
 const controls=fields(Fields({branding,onChange:value=>changes.push(value)}));
 controls.find(node=>node.type==='select').props.onChange({target:{value:'logo'}});
 assert.deepEqual(changes[0],{role:'logo',name:'星野',aliases:['HOSHINO'],confidence:null,source:'manual'});
 controls.find(node=>node.props['aria-label']==='品牌名称').props.onChange({target:{value:' 新品牌 New Brand '}});
 assert.deepEqual(changes[1],{role:'product',name:' 新品牌 New Brand ',aliases:['HOSHINO'],confidence:null,source:'manual'});
 assert.equal(branding.source,'ai','editing must not mutate the original asset');
});

test('aliases accept common Chinese or English separators and retain a trailing separator while typing',async()=>{
 const Fields=await component(),changes=[];
 const controls=fields(Fields({branding:{role:'logo',name:'北辰'},onChange:value=>changes.push(value)}));
 const aliases=controls.find(node=>node.props['aria-label']==='品牌别名');
 aliases.props.onChange({target:{value:'北辰, Beichen，北辰家居、'}});
 assert.deepEqual(changes[0],{role:'logo',name:'北辰',aliases:['北辰','Beichen','北辰家居',''],confidence:null,source:'manual'});
});

test('sample image branding remains read-only and cannot dispatch edits',async()=>{
 const Fields=await component(),changes=[];
 const tree=Fields({branding:{role:'other'},readOnly:true,onChange:value=>changes.push(value)});
 const html=renderToStaticMarkup(tree),controls=fields(tree);
 assert.match(html,/<select[^>]*disabled=""/);
 assert.equal(controls.filter(node=>node.type==='input'&&node.props.readOnly).length,2);
 controls.find(node=>node.type==='select').props.onChange({target:{value:'logo'}});
 assert.deepEqual(changes,[]);
});
