import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHmac } from 'node:crypto';
import { createStore } from '../server/store.mjs';
import { createApp } from '../server/app.mjs';
const html='<html><title>排版案例</title><article><h2 style="color:#336699">小标题</h2><p style="line-height:2">这是一段用于验证从 HTML 提取模板的示例正文，不应该成为实际创作事实。</p></article></html>';
test('template API confirms, persists, renames, isolates, applies and retains snapshots after deletion',async()=>{
 const mock=http.createServer(async(req,res)=>{for await(const c of req){}res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({name:'蓝色排版',notes:['蓝色标题'],rules:{accentColor:'#336699',imagePosition:'before'}})}}]}));});await new Promise(r=>mock.listen(0,'127.0.0.1',r));
 const store=createStore(':memory:'),app=createApp({mode:'demo',secret:'test',origin:'http://localhost:4173',aiKey:'test-placeholder',aiBase:`http://127.0.0.1:${mock.address().port}/v1`,aiModel:'fixture'},store),server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const url=`http://127.0.0.1:${server.address().port}`;
 const login=await fetch(url+'/api/auth/demo',{method:'POST'}),cookie=login.headers.get('set-cookie').split(';')[0];
 store.db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(createHmac('sha256','test').update('other').digest('hex'),'other@example.com','other',Date.now()+60000);
 const req=async(route,method='GET',body,session=cookie)=>{const r=await fetch(url+'/api'+route,{method,headers:{...(body instanceof FormData?{}:{'Content-Type':'application/json'}),...(session?{cookie:session}:{})},body:body instanceof FormData?body:body?JSON.stringify(body):undefined});return {status:r.status,data:(r.headers.get('content-type')||'').includes('application/json')?await r.json():await r.text()};};
 try{
 assert.equal((await req('/templates','GET',null,'')).status,401);
 assert.equal((await req('/templates','POST',{rules:{}},'')).status,401);
 const form=new FormData();form.append('file',new Blob([html],{type:'text/html'}),'sample.html');
 const analysis=await req('/templates/analyze','POST',form);assert.equal(analysis.status,200,JSON.stringify(analysis.data));
 assert.equal((await req('/templates')).data.length,0);
 assert.equal((await req('/templates','POST',{analysisId:analysis.data.analysisId,name:'偷取'},'studio_session=other')).status,404);
 let row=(await req('/templates','POST',{analysisId:analysis.data.analysisId,name:'自己的模板',rules:{textColor:'evil'}})).data;
 assert.equal(row.rules.accentColor,'#336699');assert.notEqual(row.rules.textColor,'evil');
 const draft=await req('/generate','POST',{prompt:'介绍一场活动',assetIds:['sample-image'],demo:true,templateId:row.id});assert.equal(draft.status,201);
 assert.equal(draft.data.templateSnapshot.accentColor,'#336699');
 const renamed=await req('/templates/'+row.id,'PATCH',{name:'改名模板',updatedAt:row.updatedAt});assert.equal(renamed.status,200);
 assert.equal((await req('/templates/'+row.id,'PATCH',{name:'过期改名',updatedAt:row.updatedAt})).status,409);
 assert.equal((await req('/templates/'+row.id,'DELETE',null,'studio_session=other')).status,404);
 assert.equal((await req('/templates/'+row.id,'DELETE')).status,200);
 assert.equal((await req('/templates')).data.length,0);
 const exported=await req(`/drafts/${draft.data.id}/export`);assert.equal(exported.status,200);assert.match(exported.data,/#336699/);assert.equal(exported.data.split(draft.data.digest).length-1,1,'export includes exactly one styled digest');
 const inherited=await req('/generate','POST',{prompt:'继续修改',previousId:draft.data.id,demo:true});assert.equal(inherited.data.templateSnapshot.accentColor,'#336699');
 const reset=await req('/generate','POST',{prompt:'默认排版',previousId:draft.data.id,demo:true,templateId:null});assert.equal(reset.data.templateSnapshot,undefined);
 assert.equal((await req('/generate','POST',{prompt:'失效模板',demo:true,templateId:row.id})).status,404);
 }finally{await new Promise(r=>server.close(r));await new Promise(r=>mock.close(r));store.close();}
});
