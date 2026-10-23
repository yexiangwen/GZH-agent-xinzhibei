import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../server/store.mjs';
import { createTemplates } from '../server/templates.mjs';
import sharp from 'sharp';
const html='<article><h2 style="color:#336699">参考标题</h2><p>这里是示例正文，用于测试真实 HTML 样式解析及后续的模板保存流程。</p></article>';
const response=JSON.stringify({name:'蓝色简约',notes:['蓝色章节标题'],rules:{accentColor:'#336699'}});
test('analysis requires a model, saves only confirmed rules and isolates workspaces',async()=>{
 const store=createStore(':memory:');try{
 const service=createTemplates({store,modelFor:()=>({aiKey:'test',aiBase:'https://example.com',aiModel:'test'}),modelCall:async()=>response});
 const candidate=await service.analyze('a',{file:{originalname:'example.html',buffer:Buffer.from(html)}});
 assert.equal(service.list('a').length,0);assert.equal(store.list('template','a').length,0);
 assert.throws(()=>service.save('b',{analysisId:candidate.analysisId,name:'蓝色'}),/过期|不存在/);
 const saved=service.save('a',{analysisId:candidate.analysisId,name:'我的模板'});
 assert.equal(service.list('a').length,1);assert.equal(service.list('b').length,0);assert.equal(saved.rules.accentColor,'#336699');
 assert.doesNotMatch(JSON.stringify(saved),/示例正文/);
 const snapshot=service.selection('a',saved.id);service.remove('a',saved.id);assert.equal(snapshot.templateSnapshot.accentColor,'#336699');
 assert.throws(()=>service.selection('b',saved.id),/不存在/);
 const unavailable=createTemplates({store,modelFor:()=>({})});await assert.rejects(unavailable.analyze('a',{file:{originalname:'a.html',buffer:Buffer.from(html)}}),/模型/);
 }finally{store.close();}
});
test('analysis rejects unsafe model rules and missing vision',async()=>{
 const store=createStore(':memory:');try{
 const service=createTemplates({store,modelFor:()=>({aiKey:'test',aiBase:'https://example.com',aiModel:'test'}),modelCall:async()=>JSON.stringify({name:'x',rules:{textColor:'url(evil)'}})});
 await assert.rejects(service.analyze('a',{file:{originalname:'example.html',buffer:Buffer.from(html)}}),/排版/);
 await assert.rejects(service.analyze('a',{file:{originalname:'example.png',buffer:Buffer.from('fake')}}),/图片模型/);
 }finally{store.close();}
});
test('screenshots use the vision model, normalize images and retain only layout rules',async()=>{
 const store=createStore(':memory:');try{
 let request;
 const service=createTemplates({store,modelFor:()=>({aiKey:'test',aiBase:'https://example.com',aiModel:'writing',visionModel:'vision'}),modelCall:async(config,messages,options)=>{request={messages,options};return response;}});
 const buffer=await sharp({create:{width:20,height:30,channels:3,background:'#ffffff'}}).png().toBuffer();
 const result=await service.analyze('a',{file:{originalname:'article.png',buffer}});
 assert.equal(request.options.model,'vision');
 assert.match(request.messages[1].content[1].image_url.url,/^data:image\/jpeg;base64,/);
 assert.equal(result.sourceType,'screenshot');assert.match(result.notes.at(-1),/近似/);
 const saved=service.save('a',{analysisId:result.analysisId,name:'截图模板'});
 assert.doesNotMatch(JSON.stringify(saved),/base64|image_url/);
 await assert.rejects(service.analyze('a',{file:{originalname:'broken.png',buffer:Buffer.from('not an image')}}),/截图无法读取/);
 }finally{store.close();}
});
