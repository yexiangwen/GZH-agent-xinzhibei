import { spawn } from 'node:child_process';
const api=spawn(process.execPath,['server/index.mjs'],{stdio:'inherit',windowsHide:true});
const web=spawn(process.execPath,['node_modules/vite/bin/vite.js'],{stdio:'inherit',windowsHide:true});
let closing=false;
function stop(){if(closing)return;closing=true;api.kill();web.kill();}
api.on('exit',()=>{if(!closing)stop();});web.on('exit',()=>{if(!closing)stop();});
process.on('SIGINT',stop);process.on('SIGTERM',stop);
