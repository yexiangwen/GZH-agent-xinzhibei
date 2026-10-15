import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { readOnlineImage,isPublicAddress,validateOnlineUrl,safeOnlineRequest } from '../server/onlineImageFetch.mjs';
const candidate={imageUrl:'https://upload.wikimedia.org/wikipedia/commons/a/ab/Moon.png'};
test('rejects private/reserved DNS targets and every URL outside exact HTTPS source hosts',()=>{
 for(const ip of ['127.0.0.1','10.1.1.1','192.168.0.1','169.254.1.1','100.64.0.1','::1','::ffff:127.0.0.1','fc00::1','fe80::1','2001:db8::1','2002:7f00:1::'])assert.equal(isPublicAddress(ip),false,ip);
 assert.equal(isPublicAddress('8.8.8.8'),true);assert.equal(isPublicAddress('2606:4700:4700::1111'),true);
 for(const url of ['http://upload.wikimedia.org/a.jpg','https://upload.wikimedia.org.evil.test/a.jpg','https://user:secret@upload.wikimedia.org/a.jpg','https://upload.wikimedia.org:444/a.jpg','file:///etc/passwd'])assert.throws(()=>validateOnlineUrl(url,'image'));
});
test('decodes bounded static images, flattens transparency and fingerprints stored bytes',async()=>{
 const buffer=await sharp({create:{width:32,height:24,channels:4,background:{r:0,g:0,b:0,alpha:0}}}).png().toBuffer();
 const result=await readOnlineImage(candidate,{transport:async()=>({buffer,headers:{'content-type':'image/png'}})});
 const {data}=await sharp(result.buffer).raw().toBuffer({resolveWithObject:true});
 assert.ok(data[0]>245);assert.equal(result.mime,'image/jpeg');assert.ok(result.contentHash);assert.ok(result.visualFingerprint);
});
test('rejects oversize, fake MIME, HTML, GIF and cancelled downloads',async()=>{
 for(const [buffer,mime] of [[Buffer.alloc(8*1024*1024+1),'image/jpeg'],[Buffer.from('<html>bad</html>'),'image/png'],[Buffer.from('GIF89a'),'image/gif'],[Buffer.from('<svg/>'),'image/svg+xml']])await assert.rejects(()=>readOnlineImage(candidate,{transport:async()=>({buffer,headers:{'content-type':mime}})}));
 await assert.rejects(()=>readOnlineImage(candidate,{signal:AbortSignal.abort(),transport:async()=>{throw new Error('must not run');}}));
});
test('rejects private DNS before opening a connection, even when the public hostname is allowlisted',async()=>{
 let connected=false;
 await assert.rejects(()=>safeOnlineRequest(candidate.imageUrl,{kind:'image',signal:AbortSignal.timeout(100),lookupImpl:async()=>[{address:'127.0.0.1',family:4}],requestImpl:()=>{connected=true;throw new Error('must not connect');}}),/网络地址/);
 assert.equal(connected,false);
});
