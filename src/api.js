export async function api(url,options={}){
 const response=await fetch('/api'+url,{...options,headers:options.body instanceof FormData?options.headers:{'Content-Type':'application/json',...options.headers},body:options.body&&!(options.body instanceof FormData)?JSON.stringify(options.body):options.body});
 if(response.status===401&&response.headers.get('WWW-Authenticate')?.startsWith('Basic')){
  const error=new Error('请先输入共享网站的访问账号和密码。');error.code='cloud_auth_required';throw error;
 }
 let data;try{data=await response.json();}catch{throw new Error('服务暂不可用，请稍后重试。');}
 if(!response.ok)throw new Error(data.error||'操作未完成，请重试。');return data;
}
export const fileSize=n=>n>=1024*1024?`${(n/1024/1024).toFixed(1)} MB`:`${Math.max(1,Math.round(n/1024))} KB`;
export const dateTime=value=>value?new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value)):'尚未采集';
