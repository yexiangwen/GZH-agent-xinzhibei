import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';

test('custom reminder form lets users choose their own topic, date and time with distinct scheduling and immediate test actions',async()=>{
 let source='';try{source=await readFile(new URL('../src/components/CustomReminderForm.jsx',import.meta.url),'utf8');}catch{}
 assert.ok(source,'The custom date/topic form must exist');
 const {code}=await transformWithEsbuild(source,'CustomReminderForm.jsx',{loader:'jsx',format:'cjs',jsxFactory:'React.createElement'}),module={exports:{}};
 new Function('require','module','exports','React',code)(()=>React,module,module.exports,React);
 const html=renderToStaticMarkup(React.createElement(module.exports.CustomReminderForm,{value:{topic:'中秋新品',date:'2026-10-16',time:'09:00'},topics:['中秋新品','年会'],schedules:[{id:'one',topic:'年会',sendAt:'2026-10-17T09:00:00+08:00',status:'scheduled'}],disabled:false,onChange:()=>{},onSchedule:()=>{},onTest:()=>{},onCancel:()=>{}}));
 assert.match(html,/aria-label="提醒专题"/);assert.match(html,/aria-label="提醒日期"/);assert.match(html,/aria-label="提醒时间"/);assert.match(html,/value="中秋新品"/);assert.match(html,/type="date"/);assert.match(html,/type="time"/);
 assert.match(html,/保存定时提醒/);assert.match(html,/立即发测试提醒/);assert.match(html,/北京时间/);assert.match(html,/取消此提醒/);assert.match(html,/年会/);
});
