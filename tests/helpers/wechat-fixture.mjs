import {createHmac,randomUUID} from 'node:crypto';import sharp from 'sharp';
import {createStore} from '../../server/store.mjs';import {createApp} from '../../server/app.mjs';
export async function wechatFixture(t,options={}){
 const store=createStore(':memory:'),secret='test'.repeat(12),bytes=await sharp({create:{width:32,height:32,channels:3,background:'#abc'}}).jpeg().toBuffer();
 for(const name of ['a','b','c']){store.db.prepare('INSERT INTO users VALUES(?,?)').run(`${name}@example.com`,name);store.db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(createHmac('sha256',secret).update(name).digest('hex'),`${name}@example.com`,name,Date.now()+3600000);}
 const app=createApp({mode:'live',secret,origin:'http://127.0.0.1',...options,storage:{read:async()=>{await options.onRead?.();return bytes;}}},store),server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(async()=>{await new Promise(r=>server.close(r));store.close();});
 const base=`http://127.0.0.1:${server.address().port}/api`,fetchReal=globalThis.fetch;
 const call=async(who,path,method='GET',body)=>{const r=await fetchReal(base+path,{method,headers:{...(who?{cookie:`studio_session=${who}`} :{}),'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()};};
 const library=(await call('a','/material-libraries','POST',{name:'团队'})).data.activeId;
 const invite=(await call('a',`/material-libraries/${library}/invites`,'POST')).data.code;await call('b','/material-libraries/join','POST',{code:invite});
 const save=async(appId='wx12345678')=>call('a','/wechat-settings','PUT',{revision:(await call('a','/wechat-settings')).data.revision,appId,appSecret:'secret-A',name:'团队公众号',author:'作者A'});await save();
 const share=async()=>{const s=(await call('a','/wechat-connection')).data;return call('a',`/material-libraries/${library}/wechat-grant`,'PUT',{revision:s.grantRevision,personalRevision:s.personalRevision});};
 const draft=(who='b',target)=>{const id=randomUUID();store.put('material','cover',library,{id:'cover',kind:'image',filename:'cover.jpg',name:'图片'});const d={id,title:'资料整理',digest:'阅读资料',sections:[{heading:'介绍',text:'请阅读已有资料。',imageId:null}],coverAssetId:'cover',sources:['cover'],missingFacts:[],status:'local',materialWorkspace:library,createdAt:new Date().toISOString(),...(target===undefined?{}:{wechatTarget:target})};store.put('draft',id,who,d);return d;};
 const sharedTarget=()=>{const g=store.get('wechat-library-grant',`wechat-library:${library}`,library);return {scope:'library',libraryId:library,grantId:g.grantId,appId:g.appId,name:g.name};};
 const mockWechat=onCover=>{const calls=[];globalThis.fetch=async(url,options)=>{if(!String(url).startsWith('https://api.weixin.qq.com/'))return fetchReal(url,options);calls.push({url:String(url),body:typeof options?.body==='string'?JSON.parse(options.body):null});if(String(url).includes('stable_token'))return Response.json({access_token:'token-A',expires_in:7200});if(String(url).includes('draft/count'))return Response.json({total_count:0});if(String(url).includes('add_material')){await onCover?.();return Response.json({media_id:'cover-media'});}if(String(url).includes('uploadimg'))return Response.json({url:'https://example.test/image.jpg'});return Response.json({media_id:'saved-draft'});};t.after(()=>{globalThis.fetch=fetchReal;});return calls;};
 return {store,call,library,save,share,draft,sharedTarget,mockWechat};
}

