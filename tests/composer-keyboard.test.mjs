import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';

const source=await readFile(new URL('../src/components/Composer.jsx',import.meta.url),'utf8');
const {code}=await transformWithEsbuild(source,'Composer.jsx',{loader:'jsx',format:'cjs',jsxFactory:'React.createElement',jsxFragment:'React.Fragment'});
const module={exports:{}};
new Function('require','module','exports','React',code)(id=>id==='react'?{...React,useRef:()=>({current:null}),useEffect:()=>{}}:new Proxy({},{get:()=>()=>null}),module,module.exports,React);
function setup(overrides={}){
 let sent=0;
 const tree=module.exports.Composer({article:null,materials:[],selected:[],prompt:'写一篇产品介绍',busy:false,services:{},onSend:()=>sent++,...overrides});
 const find=(node,type)=>!node||typeof node!=='object'?null:Array.isArray(node)?node.map(n=>find(n,type)).find(Boolean):node.type===type?node:find(node.props?.children,type);
 const form=find(tree,'form'),input=find(tree,'textarea');
 const press=(changes={})=>{let prevented=false;input.props.onKeyDown({key:'Enter',shiftKey:false,repeat:false,nativeEvent:{isComposing:false},currentTarget:{form:{requestSubmit:()=>form.props.onSubmit({preventDefault(){}})}},preventDefault(){prevented=true;},...changes});return prevented;};
 return {input,form,press,sent:()=>sent};
}
test('Enter sends once through the form while Shift+Enter preserves a newline',()=>{
 const s=setup();assert.equal(s.press(),true);assert.equal(s.sent(),1);
 assert.equal(s.press({shiftKey:true}),false);assert.equal(s.sent(),1);
 assert.equal(s.press({repeat:true}),true);assert.equal(s.sent(),1);
});
test('IME confirmation never sends while composing, including the legacy 229 signal',()=>{
 const s=setup();assert.equal(s.press({nativeEvent:{isComposing:true}}),false);
 assert.equal(s.press({isComposing:true}),false);assert.equal(s.press({keyCode:229}),false);
 assert.equal(s.sent(),0);
});
test('empty or busy composer cannot submit by Enter or form submission',()=>{
 for(const props of [{prompt:'  \n '},{busy:true}]){const s=setup(props);s.press();s.form.props.onSubmit({preventDefault(){}});assert.equal(s.sent(),0);}
});
test('both new and follow-up prompts explain the keyboard shortcuts before typing',()=>{
 for(const article of [null,{status:'local',sections:[],sources:[]}]){const s=setup({article});assert.match(s.input.props.placeholder,/Enter 发送，Shift \+ Enter 换行/);}
});
