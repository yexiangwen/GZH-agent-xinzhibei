import { useEffect,useState,useRef } from 'react';
import { api } from '../api.js';
import { Modal } from './Shared.jsx';
import { useWechatConnection } from '../useWechatConnection.js';
import { wechatContextQuery } from '../wechatConnectionState.js';
export function WechatConnectionPanel({state,busy=false,onShare,onRevoke,onTest}){
 return <div className="team-wechat"><h3>当前素材库公众号</h3><p className="helper">{state.libraryName}</p><p><strong>{state.configured?state.name:'尚未接入'}</strong> <span className="badge">{state.scope==='library'?'团队共用':state.configured?'个人接入':'未连接'}</span></p>
  {state.shared?<p className="helper">成员可以将各自的文章存入这个公众号草稿箱，个人草稿仍分别保存。</p>:<p className="helper">素材库共享不包含公众号。创建者主动授权后，成员才能共用公众号草稿箱。</p>}
  <div className="model-buttons">{state.canManage&&(state.shared?<button type="button" className="secondary" disabled={busy} onClick={onRevoke}>撤销共享授权</button>:<button type="button" className="secondary" disabled={busy||!state.personalConfigured} onClick={onShare}>授权当前素材库共用</button>)}{state.configured&&<button type="button" className="secondary" disabled={busy} onClick={onTest}>检查当前连接</button>}</div>
  {state.canManage&&!state.personalConfigured&&!state.shared&&<p className="helper">请先在下方保存自己的公众号接入配置。</p>}{!state.canManage&&<p className="helper">团队接入由素材库创建者管理；公众号密钥不会向成员显示。</p>}
  {state.test&&<p className={state.test.ok?'helper':'notice'} role="status">{state.test.result?.message||state.test.message}</p>}{state.error&&<p className="notice">{state.error}</p>}
 </div>;
}
export function WechatConnection({user,refreshKey,onChanged}){
 const [version,setVersion]=useState(0),[pending,setPending]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const {data,error}=useWechatConnection(user,null,`${refreshKey}:${version}`),context=useRef('');context.current=`${user?.workspace}:${user?.materialWorkspace}`;
 useEffect(()=>{setPending(null);setMessage('');setBusy(false);},[user?.workspace,user?.materialWorkspace]);
 async function action(kind){if(!data||busy)return;const start=context.current;setBusy(true);setMessage('');try{
  if(kind==='test')await api('/wechat-connection/test'+wechatContextQuery(user),{method:'POST',body:{connectionId:data.connectionId}});
  else await api(`/material-libraries/${data.libraryId}/wechat-grant${wechatContextQuery(user)}`,{method:kind==='share'?'PUT':'DELETE',body:{revision:data.grantRevision,personalRevision:data.personalRevision}});
  if(context.current!==start)return;setPending(null);setVersion(v=>v+1);setMessage(kind==='share'?'已授权当前素材库成员共用。':kind==='revoke'?'已撤销共享授权，个人接入仍保留。':'连接检查已完成。');await onChanged();
 }catch(e){if(context.current===start)setMessage(e.message);}finally{if(context.current===start)setBusy(false);}}
 return <>{data?<WechatConnectionPanel state={data} busy={busy} onShare={()=>setPending('share')} onRevoke={()=>setPending('revoke')} onTest={()=>action('test')}/>:<p className="helper">{error||'正在读取当前素材库公众号…'}</p>}{message&&<p className="helper" role="status">{message}</p>}
 {pending&&data&&<Modal title={pending==='share'?'授权团队共用公众号':'撤销共享授权'} onClose={()=>{if(!busy)setPending(null);}}><p>{pending==='share'?`将已保存的公众号「${data.name}」授权给「${data.libraryName}」？成员将能把各自文章存入同一微信草稿箱。`:`撤销「${data.libraryName}」的共享授权？成员将立即失去此公众号的使用权限，个人配置和已有微信草稿保留。`}</p><div className="model-buttons"><button className="secondary" disabled={busy} onClick={()=>setPending(null)}>取消</button><button className="primary" disabled={busy} onClick={()=>action(pending)}>{busy?'处理中…':'确认'}</button></div></Modal>}
 </>;
}
