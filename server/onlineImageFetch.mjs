import https from 'node:https';
import { lookup } from 'node:dns/promises';
import { BlockList,isIP } from 'node:net';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { AppError } from './domain.mjs';
import { fingerprintImage } from './imageRecommendations.mjs';

const reserved=new BlockList();
for(const [ip,prefix] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',4],['240.0.0.0',4]])reserved.addSubnet(ip,prefix,'ipv4');
for(const [ip,prefix] of [['2001::',23],['2001:db8::',32],['2002::',16]])reserved.addSubnet(ip,prefix,'ipv6');
const globalV6=new BlockList();globalV6.addSubnet('2000::',3,'ipv6');
export function isPublicAddress(ip){const family=isIP(ip);return family===4?!reserved.check(ip,'ipv4'):family===6&&globalV6.check(ip,'ipv6')&&!reserved.check(ip,'ipv6');}
export function validateOnlineUrl(value,kind='image'){
 let url;try{url=new URL(value);}catch{throw new AppError('图片来源地址无效。',422);}
 const host=kind==='api'?'commons.wikimedia.org':'upload.wikimedia.org';
 if(url.protocol!=='https:'||url.hostname!==host||url.username||url.password||url.port||url.hash)throw new AppError('图片来源地址不在支持范围内。',422);
 if(kind==='api'&&url.pathname!=='/w/api.php')throw new AppError('来源接口地址无效。',422);
 return url;
}

// Resolve once, validate all answers, and pin the TLS connection to one answer.
// Redirects are never followed, and no application credentials enter this path.
export async function safeOnlineRequest(value,{signal,maxBytes=1024*1024,kind='api',lookupImpl=lookup,requestImpl=https.get}={}){
 signal?.throwIfAborted();const url=validateOnlineUrl(value,kind);
 const addresses=await new Promise((resolve,reject)=>{
  const aborted=()=>reject(signal.reason);signal?.addEventListener('abort',aborted,{once:true});
  Promise.resolve().then(()=>lookupImpl(url.hostname,{all:true})).then(resolve,reject).finally(()=>signal?.removeEventListener('abort',aborted));
 });signal?.throwIfAborted();
 if(!addresses.length||addresses.some(a=>!isPublicAddress(a.address)))throw new AppError('来源网络地址不可用。',502);
 const address=addresses[0];
 return new Promise((resolve,reject)=>{
  const request=requestImpl(url,{signal,agent:false,lookup:(_host,opts,cb)=>opts.all?cb(null,[address]):cb(null,address.address,address.family),headers:{'User-Agent':'ContentStudio/1.0 (article illustration lookup)','Accept':kind==='api'?'application/json':'image/jpeg,image/png,image/webp'}},response=>{
   if(response.statusCode!==200){response.resume();request.destroy();reject(new AppError('图片来源暂不可用，请稍后重试。',502));return;}
   const chunks=[];let bytes=0;
   response.on('data',chunk=>{bytes+=chunk.length;if(bytes>maxBytes){request.destroy(new AppError('来源文件超出大小限制。',413));return;}chunks.push(chunk);});
   response.on('error',reject);response.on('end',()=>resolve({buffer:Buffer.concat(chunks),headers:response.headers}));
  });
  request.setTimeout(8000,()=>request.destroy(new AppError('图片来源连接超时。',504)));
  request.on('error',reject);
 });
}

export async function readOnlineImage(candidate,{signal,transport=safeOnlineRequest}={}){
 signal?.throwIfAborted();validateOnlineUrl(candidate.imageUrl,'image');
 const {buffer,headers}=await transport(candidate.imageUrl,{signal,maxBytes:8*1024*1024,kind:'image'});
 signal?.throwIfAborted();
 if(!Buffer.isBuffer(buffer)||buffer.length>8*1024*1024)throw new AppError('来源图片超出大小限制。',413);
 if(!/^image\/(jpeg|png|webp)(?:;|$)/i.test(headers?.['content-type']||''))throw new AppError('仅支持静态 JPG、PNG 和 WebP 配图。',422);
 try{
  const input=sharp(buffer,{limitInputPixels:40000000});const metadata=await input.metadata();
  if(!['jpeg','png','webp'].includes(metadata.format)||(metadata.pages||1)>1)throw new Error('not static');
  const bytes=await input.rotate().resize({width:1800,height:1800,fit:'inside',withoutEnlargement:true}).flatten({background:'#ffffff'}).jpeg({quality:86}).toBuffer();
  signal?.throwIfAborted();
  return {buffer:bytes,mime:'image/jpeg',contentHash:createHash('sha256').update(bytes).digest('hex'),visualFingerprint:await fingerprintImage(bytes)};
 }catch(error){if(signal?.aborted)throw error;throw new AppError('来源图片无法安全读取。',422);}
}
