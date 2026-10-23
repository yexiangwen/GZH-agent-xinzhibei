// Shared by the provider adapter and browser client. Each yielded event is
// complete; UTF-8 decoding and network packet boundaries are independent.
export async function* readSse(body,{signal,maxEventBytes=262144}={}){
 if(!body)throw new Error('Missing response stream');
 const reader=body.getReader(),decoder=new TextDecoder();let buffer='',data=[],event='',size=0;
 const abort=()=>{reader.cancel().catch(()=>{});};signal?.addEventListener('abort',abort,{once:true});
 try{
  signal?.throwIfAborted();
  while(true){
   const chunk=await reader.read();signal?.throwIfAborted();
   buffer+=decoder.decode(chunk.value,{stream:!chunk.done});
   if(buffer.length+size>maxEventBytes)throw new Error('Streaming event too large');
   let newline;
   while((newline=buffer.indexOf('\n'))>=0){
    const line=buffer.slice(0,newline).replace(/\r$/,'');buffer=buffer.slice(newline+1);
    if(line===''){if(data.length)yield {event:event||'message',data:data.join('\n')};data=[];event='';size=0;continue;}
    if(line.startsWith(':'))continue;
    const colon=line.indexOf(':'),field=colon<0?line:line.slice(0,colon),value=colon<0?'':line.slice(colon+1).replace(/^ /,'');
    if(field==='data'){data.push(value);size+=value.length;}else if(field==='event')event=value;
   }
   if(chunk.done)break;
  }
 }finally{signal?.removeEventListener('abort',abort);await reader.cancel().catch(()=>{});reader.releaseLock();}
}
