import { useEffect,useState,useRef } from 'react';
import { api } from './api.js';
import { startWechatRefresh,wechatContextQuery,matchesWechatContext } from './wechatConnectionState.js';

export function useWechatConnection(user,draftId=null,refreshKey=''){
 const context=`${user?.workspace||''}:${user?.materialWorkspace||''}:${draftId||''}:${refreshKey}`;
 const [result,setResult]=useState({context,data:null,error:''});
 const current=useRef(context);current.current=context;
 useEffect(()=>{setResult({context,data:null,error:''});if(!user)return;return startWechatRefresh({load:()=>api(`/wechat-connection${wechatContextQuery(user)}${draftId?`&draftId=${encodeURIComponent(draftId)}`:''}`),update:data=>{if(current.current===context&&matchesWechatContext(data,user))setResult({context,data,error:''});},error:e=>{if(current.current===context)setResult({context,data:null,error:e.message});}});},[context]);
 return result.context===context?result:{data:null,error:''};
}
