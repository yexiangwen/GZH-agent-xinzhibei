import {SharedWechatNotice} from './SharedWechatNotice.jsx';
import { WechatSettings } from './WechatSettings.jsx';
import { useState,useEffect } from 'react';
import { WechatLogo,Globe,ArrowClockwise,SignOut } from '@phosphor-icons/react';
import { api } from '../api.js';
import { ModelSettings } from './ModelSettings.jsx';
import { ReminderSettings } from './ReminderSettings.jsx';

import { Modal } from './Shared.jsx';
import { LoginPanel } from './LoginPanel.jsx';
export function Settings({services,user,onRefresh,onLogin,onLogout}){
 const rows=[{icon:Globe,title:'实时话题搜索',ready:services.search,desc:'每 30 分钟采集一次近期话题，保留出处与采集时间。',fields:'TAVILY_API_KEY'}];
 return <div className="page settings-page"><SharedWechatNotice target={services.wechatTarget}/><div className="page-title"><div><span className="eyebrow">WORKSPACE SETTINGS</span><h1>{services.mode==='live'?'工作空间与服务状态':'连接服务，开始自己的创作。'}</h1><p>{services.mode==='live'?'模型由服务器统一提供，登录后即可使用。':'模型密钥在服务端加密保存，页面仅显示配置状态。'}</p></div><button className="secondary" onClick={onRefresh}><ArrowClockwise size={17}/>刷新状态</button></div><div className="account-settings"><div><h3>{user?.email==='demo@local.invalid'?'本地体验工作空间':user?.email||'尚未登录'}</h3><p>{services.mode==='demo'?'当前为演示模式 · 示例内容与真实账号数据相互隔离':'正式模式 · 素材可通过邀请码共享，草稿与提醒归个人邮箱'}</p></div><button className="secondary" onClick={onLogin}>登录 / 切换账号</button>{user&&<button className="text-button" onClick={onLogout}><SignOut size={17}/>退出</button>}</div>{!services.wechatTarget?.shared&&<WechatSettings user={user} onLogin={onLogin} onChanged={onRefresh}/>}{user?<><ModelSettings onChanged={onRefresh} serverManaged={services.mode==='live'}/><ReminderSettings user={user}/></>:<section className="model-settings"><h2>模型服务</h2><p className="helper">{services.mode==='live'?'登录后即可使用服务器提供的模型服务。':'登录工作空间后，可配置文章和图片模型。'}</p><button className="secondary" onClick={onLogin}>登录工作空间</button></section>}<div className="service-list">{rows.map(({icon:Icon,...row})=><section className="service-row" key={row.title}><Icon size={29}/><div><div className="service-title"><h2>{row.title}</h2><span className={`badge ${row.ready?'green':''}`}>{row.ready?'已配置':'待连接'}</span></div><p>{row.desc}</p><details><summary>查看接入配置</summary><p>在项目的 <code>.env</code> 文件填写以下配置后，重启本地服务：</p><code className="env-fields">{row.fields}</code>{row.extra&&<p>{row.extra}</p>}{row.title==='公众号草稿箱'&&<p>还需在微信后台核实草稿接口权限和服务器 IP 白名单。当前只保存草稿，不自动群发。</p>}</details></div></section>)}</div><p className="helper">“已配置”表示配置存在，真实服务可用性以实际请求结果为准。演示模式不会向微信写入。</p></div>;
}
const resendDeadlines=new Map();
const codeDeadlines=new Map();
export function LoginModal({services,onClose,onLoggedIn,notify}){
 const [email,setEmail]=useState(''),[code,setCode]=useState(''),[busy,setBusy]=useState(''),[now,setNow]=useState(Date.now()),[error,setError]=useState(''),[message,setMessage]=useState('');
 const address=email.trim().toLowerCase(),valid=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address),seconds=Math.max(0,Math.ceil(((resendDeadlines.get(address)||0)-now)/1000));
 const codeRequested=codeDeadlines.has(address),expiresSeconds=Math.max(0,Math.ceil(((codeDeadlines.get(address)||0)-now)/1000));
 useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(id);},[]);
 async function send(){if(busy||seconds)return;if(!valid){setError('请输入有效邮箱地址。');return;}setBusy('send');setError('');setMessage('');try{const data=await api('/auth/code',{method:'POST',body:{email:address}});const sentAt=Date.now();resendDeadlines.set(address,sentAt+data.retryAfter*1000);codeDeadlines.set(address,sentAt+(data.expiresIn??60)*1000);setCode('');setNow(sentAt);setMessage(`验证码已发送至 ${address}，1 分钟内有效。`);}catch(e){setError(e.message);}finally{setBusy('');}}
 async function login(e){e.preventDefault();if(busy)return;setBusy('verify');setError('');try{await api('/auth/verify',{method:'POST',body:{email:address,code}});await onLoggedIn();notify('登录成功，已进入你的工作空间。');onClose();}catch(e){setError(e.message);}finally{setBusy('');}}
 return <Modal title="邮箱验证码登录" onClose={()=>{if(!busy)onClose();}} className="auth-modal"><LoginPanel email={email} emailValid={valid} code={code} emailAvailable={services.email} busy={busy} seconds={seconds} codeRequested={codeRequested} expiresSeconds={expiresSeconds} message={message} error={error} onEmailChange={value=>{setEmail(value);setCode('');setError('');setMessage('');setNow(Date.now());}} onCodeChange={value=>{setCode(value.replace(/\D/g,''));setError('');}} onSendCode={send} onSubmit={login}/></Modal>;
}
