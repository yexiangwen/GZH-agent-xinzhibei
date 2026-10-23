import https from 'node:https';
import { lookup } from 'node:dns/promises';
import ipaddr from 'ipaddr.js';
import { parse } from 'parse5';
import { AppError } from './domain.mjs';
export function validateArticleUrl(raw){
 let url;try{url=new URL(raw);}catch{throw new AppError('请粘贴完整的公众号文章链接。',422);}
 if(url.protocol!=='https:'||url.hostname!=='mp.weixin.qq.com'||url.port||url.username||url.password||!/^\/s(?:\/[^/]+)?\/?$/.test(url.pathname))throw new AppError('请使用 mp.weixin.qq.com 的 HTTPS 文章链接。',422);
 if(url.pathname==='/s'&&!url.searchParams.has('__biz'))throw new AppError('请粘贴具体文章的分享链接。',422);
 url.hash='';return url;
}
export function isPublicAddress(address){try{return ipaddr.process(address).range()==='unicast';}catch{return false;}}
export async function fetchArticle(raw,deps={}){
 let url=validateArticleUrl(raw);const signal=AbortSignal.timeout(15000);
 for(let hop=0;hop<4;hop++){
  const addresses=await Promise.race([(deps.lookup||lookup)(url.hostname,{all:true}),new Promise((_,reject)=>{if(signal.aborted)reject(new AppError('文章读取超时。',502));else signal.addEventListener('abort',()=>reject(new AppError('文章读取超时。',502)),{once:true});})]);
  if(!addresses.length||addresses.some(a=>!isPublicAddress(a.address)))throw new AppError('文章地址未解析到允许的公网服务。',422);
  const result=await (deps.request||readPublicPage)(url,addresses[0],signal);
  if(result.redirect){url=validateArticleUrl(new URL(result.redirect,url).href);continue;}
  return {html:result.html,url:url.href};
 }
 throw new AppError('文章跳转过多，请使用微信中的原始文章链接。',422);
}
function readPublicPage(url,address,signal){return new Promise((resolve,reject)=>{
 const req=https.get(url,{signal,headers:{'User-Agent':'Mozilla/5.0 (compatible; ContentStudio/1.0)','Accept':'text/html','Accept-Encoding':'identity'},lookup:(_hostname,options,cb)=>options.all?cb(null,[address]):cb(null,address.address,address.family)},res=>{
  if([301,302,303,307,308].includes(res.statusCode)){res.resume();return resolve({redirect:res.headers.location||''});}
  if(res.statusCode!==200||!String(res.headers['content-type']||'').includes('text/html')){res.resume();return reject(new AppError('暂时无法读取这篇文章，可上传文章 HTML 或截图。',422));}
  let size=0;const chunks=[];res.on('data',chunk=>{size+=chunk.length;if(size>20*1024*1024){res.destroy();reject(new AppError('文章页面超过 20 MB，请上传精简后的 HTML 或截图。',413));}else chunks.push(chunk);});
  res.on('end',()=>resolve({html:Buffer.concat(chunks).toString('utf8')}));res.on('error',()=>reject(new AppError('文章读取中断，请重试或上传文件。',502)));
 });req.on('error',()=>reject(new AppError('文章读取失败或超时，可上传文章 HTML 或截图。',502)));
});}
const attr=(node,name)=>node.attrs?.find(a=>a.name===name)?.value||'';
const ignored=new Set(['script','style','noscript','iframe','nav','footer','form','button','input','svg']);
function text(node){const stack=[node];let result='',visited=0;while(stack.length&&visited++<10000&&result.length<20000){const current=stack.pop();if(ignored.has(current.tagName))continue;if(current.nodeName==='#text')result+=current.value;else for(let i=(current.childNodes?.length||0)-1;i>=0;i--)stack.push(current.childNodes[i]);}return result;}
function find(node,predicate){const stack=[node];let visited=0;while(stack.length&&visited++<10000){const current=stack.pop();if(predicate(current))return current;for(let i=(current.childNodes?.length||0)-1;i>=0;i--)stack.push(current.childNodes[i]);}return null;}
export function extractEvidence(html,{uploaded=false}={}){
 if(typeof html!=='string'||Buffer.byteLength(html)>20*1024*1024)throw new AppError('HTML 文件不能超过 20 MB。',413);
 const tree=parse(html),body=find(tree,n=>attr(n,'id')==='js_content')||find(tree,n=>n.tagName==='article')||(uploaded?find(tree,n=>n.tagName==='body'):null);
 if(!body||text(body).trim().length<20)throw new AppError('未读取到有效文章正文，可能需要微信验证。请上传保存的文章 HTML 或截图。',422);
 const title=text(find(tree,n=>attr(n,'id')==='activity-name')||find(tree,n=>n.tagName==='title')||{childNodes:[]}).trim().slice(0,160)||'参考文章';
 const nodes=[];let visited=0;
 function walk(node,depth=0){if(visited++>10000||depth>80||ignored.has(node.tagName)||nodes.length>=350)return;
  if(node.tagName){const style=attr(node,'style').split(';').map(x=>x.trim()).filter(x=>/^(font-size|font-weight|line-height|color|background-color|text-align|text-indent|margin(?:-[a-z]+)?|padding(?:-[a-z]+)?|border(?:-[a-z]+)?|letter-spacing)\s*:/i.test(x)&&!/[<>\\]|url\s*\(|expression|@/i.test(x)).join(';').slice(0,800);
   if(style||['h1','h2','h3','h4','p','img','hr','blockquote'].includes(node.tagName))nodes.push({tag:node.tagName,depth,style,text:node.tagName==='img'?'':text(node).trim().slice(0,90)});
  }for(const child of node.childNodes||[])walk(child,depth+1);
 }walk(body);
 if(nodes.length<2)throw new AppError('正文缺少可识别的排版信息，请补充文章截图。',422);
 return {title,nodes};
}
