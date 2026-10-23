export function startWechatRefresh({load,update,error=()=>{},visible=()=>document.visibilityState==='visible',onFocus=fn=>{window.addEventListener('focus',fn);document.addEventListener('visibilitychange',fn);return()=>{window.removeEventListener('focus',fn);document.removeEventListener('visibilitychange',fn);};},every=fn=>{const id=setInterval(fn,30000);return()=>clearInterval(id);}}){
 let alive=true,sequence=0;
 const refresh=()=>{if(!alive||!visible())return;const version=++sequence;Promise.resolve().then(load).then(data=>{if(alive&&version===sequence)update(data);},e=>{if(alive&&version===sequence)error(e);});};
 const off=onFocus(refresh),cancel=every(refresh);refresh();
 return()=>{alive=false;sequence++;off();cancel();};
}
export const wechatContextQuery=user=>`?workspaceId=${encodeURIComponent(user.workspace)}&libraryId=${encodeURIComponent(user.materialWorkspace||user.workspace)}`;
export const matchesWechatContext=(row,user)=>row?.workspaceId===user.workspace&&row?.contextLibraryId===(user.materialWorkspace||user.workspace);
