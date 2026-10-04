import { spawn } from 'node:child_process';
const local=process.argv.includes('--local');
const api=local?spawn(process.execPath,['server/index.mjs'],{stdio:'inherit',windowsHide:true}):null;
const web=spawn(process.execPath,['node_modules/vite/bin/vite.js'],{stdio:'inherit',windowsHide:true,env:{...process.env,...(local?{MATERIAL_API_TARGET:'http://127.0.0.1:4174'}:{})}});
let closing=false;
function stop(){if(closing)return;closing=true;api?.kill();web.kill();}
api?.on('exit',()=>{if(!closing)stop();});web.on('exit',()=>{if(!closing)stop();});
process.on('SIGINT',stop);process.on('SIGTERM',stop);
