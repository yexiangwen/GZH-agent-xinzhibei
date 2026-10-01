import { writeFile,mkdir } from 'node:fs/promises';
import path from 'node:path';
export async function connect(){
 const tabs=await (await fetch('http://127.0.0.1:9229/json')).json();
 const target=tabs.find(x=>x.type==='page'&&x.url.startsWith('http://127.0.0.1:4173'))||tabs.find(x=>x.type==='page'&&x.url==='about:blank');if(!target)throw new Error('No isolated app browser page');
 const socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
 let id=0;const pending=new Map(),events=[];
 socket.onmessage=e=>{const data=JSON.parse(e.data);if(data.id){const p=pending.get(data.id);if(p){pending.delete(data.id);data.error?p.reject(new Error(JSON.stringify(data.error))):p.resolve(data.result);}}else events.push(data);};
 const send=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});socket.send(JSON.stringify({id:n,method,params}));});
 const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});if(r.exceptionDetails)throw new Error(JSON.stringify(r.exceptionDetails));return r.result?.value;};
 const until=async(expression,timeout=20000)=>{const start=Date.now();while(Date.now()-start<timeout){if(await evaluate(expression))return;await new Promise(r=>setTimeout(r,150));}throw new Error('Timed out: '+expression);};
 const screenshot=async filename=>{await mkdir(path.dirname(filename),{recursive:true});const r=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(filename,Buffer.from(r.data,'base64'));};
 await send('Page.enable');await send('Runtime.enable');await send('Log.enable');
 return {send,evaluate,until,screenshot,events,close:()=>socket.close()};
}
