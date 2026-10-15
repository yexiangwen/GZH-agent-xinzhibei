import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import sharp from 'sharp';
import { planOnlineNeeds,matchOnlineImages } from '../server/articleOnlineImages.mjs';
const article={title:'产品与中秋',digest:'介绍',sections:[{heading:'参数',text:'产品配置介绍',imageId:'local'},{heading:'团圆',text:'中秋赏月与家人团圆',imageId:null}],visualNeeds:[{sectionIndex:1,theme:'mid-autumn',purpose:'月亮承接赏月主题'}]};
test('planning is opt-in, generic and limited to actual empty sections and requested visual themes',()=>{
 assert.deepEqual(planOnlineNeeds({}, {enabled:false,prompt:'加入中秋元素',article}),[]);
 assert.deepEqual(planOnlineNeeds({}, {enabled:true,prompt:'不要配图，只在文字中加入中秋元素',article}),[]);
 assert.deepEqual(planOnlineNeeds({}, {enabled:true,prompt:'介绍产品参数',article}),[]);
 const needs=planOnlineNeeds({}, {enabled:true,prompt:'加入中秋元素，私密订单编号123456',article});
 assert.equal(needs.length,1);assert.equal(needs[0].sectionIndex,1);assert.doesNotMatch(JSON.stringify(needs),/私密|123456/);
 assert.deepEqual(planOnlineNeeds({}, {enabled:true,prompt:'加入中秋元素',article:{...article,visualNeeds:[{sectionIndex:0,theme:'mid-autumn'},{sectionIndex:99,theme:'mid-autumn'},{sectionIndex:1,theme:'private-secret'}]}}),[]);
});
test('vision matching validates slots, IDs and direct semantic fit without altering article or duplicating images',async()=>{
 const original=JSON.stringify(article),bytes=await sharp({create:{width:20,height:20,channels:3,background:'#fff'}}).jpeg().toBuffer();
 const server=http.createServer(async(req,res)=>{
  let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw);
  assert.match(body.messages[0].content,/相邻|段落/);assert.equal(body.messages[1].content.filter(c=>c.type==='image_url').length,2);
  res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({title:'恶意修改',placements:[{sectionIndex:0,candidateId:'one',relation:'direct',reason:'不能覆盖已有产品图',visibleSummary:'月亮图'},{sectionIndex:1,candidateId:'foreign',relation:'direct',reason:'假造'},{sectionIndex:1,candidateId:'one',relation:'keyword',reason:'只有中秋关键词'},{sectionIndex:1,candidateId:'two',relation:'direct',reason:'圆月画面直接承接本段赏月与团圆的叙述',visibleSummary:'夜空中的圆月'}]})}}]}));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const config={aiKey:'test',aiModel:'writer',visionModel:'vision',aiBase:`http://127.0.0.1:${server.address().port}/v1`};
 try{
  const candidates=[{sourceId:'one',title:'月亮'},{sourceId:'two',title:'月亮二'}],images=candidates.map(c=>({...c,buffer:bytes,contentHash:'same'}));
  const result=await matchOnlineImages(config,{article,needs:planOnlineNeeds({}, {enabled:true,prompt:'加入中秋元素',article}),candidates,images});
  assert.equal(result.length,1);assert.equal(result[0].candidateId,'two');assert.equal(JSON.stringify(article),original);
  assert.deepEqual(await matchOnlineImages({}, {article,needs:[],candidates,images}),[]);
 }finally{await new Promise(r=>{server.close(r);server.closeAllConnections();});}
});
