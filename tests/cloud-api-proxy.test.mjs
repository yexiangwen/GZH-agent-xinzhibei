import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createServer } from 'vite';
import { createCloudApiProxy } from '../scripts/cloud-api-proxy.mjs';

test('local page can authenticate once and proxy API and image requests to the shared server', async () => {
 const credential = `Basic ${Buffer.from('studio:shared-password').toString('base64')}`;
 const upstream = http.createServer((req,res) => {
  if(req.headers.authorization !== credential){res.writeHead(401,{'WWW-Authenticate':'Basic realm="restricted"'});res.end('site password required');return;}
  if(req.url==='/api/bootstrap'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({services:{origin:'https://cloud.example'}}));return;}
  if(req.url==='/api/materials/example/file'){res.setHeader('Content-Type','image/jpeg');res.end(Buffer.from([0xff,0xd8,0xff,0xd9]));return;}
  res.writeHead(404);res.end();
 });
 await new Promise(resolve=>upstream.listen(0,'127.0.0.1',resolve));
 const target=`http://127.0.0.1:${upstream.address().port}`;
 const {plugin,proxy}=createCloudApiProxy(target);
 const vite=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{host:'127.0.0.1',port:0,strictPort:false,proxy:{'/api':proxy}},plugins:[plugin]});
 await vite.listen();
 const base=`http://127.0.0.1:${vite.httpServer.address().port}`;
 try{
  const before=await fetch(`${base}/api/bootstrap`);
  assert.equal(before.status,401);
  const bad=await fetch(`${base}/__cloud-login`,{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({username:'studio',password:'wrong'})});
  assert.equal(bad.status,401);
  const good=await fetch(`${base}/__cloud-login`,{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({username:'studio',password:'shared-password'})});
  assert.equal(good.status,200);
  const boot=await fetch(`${base}/api/bootstrap`);
  assert.equal(boot.status,200);
  assert.equal((await boot.json()).services.origin,'https://cloud.example');
  const image=await fetch(`${base}/api/materials/example/file`);
  assert.equal(image.status,200);
  assert.equal(image.headers.get('content-type'),'image/jpeg');
 }finally{await vite.close();await new Promise(resolve=>upstream.close(resolve));}
});
