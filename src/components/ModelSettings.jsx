import { useEffect,useRef,useState } from 'react';
import { Robot,CheckCircle,WarningCircle,ArrowClockwise } from '@phosphor-icons/react';
import { api,dateTime } from '../api.js';
import { Busy } from './Shared.jsx';
import { modelOptions } from '../model-catalog.mjs';

const names={gemini:'Google Gemini',anthropic:'Anthropic',openai:'OpenAI',deepseek:'DeepSeek',glm:'GLM（智谱）'};
export function ServerModelStatus({data,busy=false,error='',result,onRefresh,onTest}){
 return <section className="model-settings" aria-labelledby="model-settings-title">
  <div className="model-settings-heading"><Robot size={29}/><div><h2 id="model-settings-title">模型服务</h2><p>文章生成和图片识别由服务器统一提供，不需要重新连接。</p></div></div>
  <div className="model-current"><span>当前使用：<strong>{data.environmentModel?`${names[data.activeProvider]||'服务器模型'} · ${data.environmentModel}`:'服务暂不可用'}</strong></span><button type="button" className="text-button" disabled={busy} onClick={onRefresh}><ArrowClockwise size={15}/>刷新状态</button></div>
  <div className="model-connection-state"><span className={`badge ${data.environmentConfigured?'green':''}`}>文章模型：{data.environmentConfigured?'已配置':'暂不可用'}</span><span className={`badge ${data.environmentVisionConfigured?'green':''}`}>图片识别：{data.environmentVisionConfigured?'已配置':'暂不可用'}</span></div>
  {data.environmentVisionModel&&<p className="helper">图片模型：{data.environmentVisionModel}</p>}
  <p className="helper">{data.environmentConfigured?'已沿用服务器配置，可以直接创作。配置状态不代表实际连接检查结果。':'服务器模型配置暂不可用，请联系维护者检查；你无需重新配置。'}</p>
  <div className="model-buttons"><button type="button" className="secondary" disabled={busy||!data.environmentConfigured} onClick={onTest}>{busy?<Busy text="正在检查…"/>:'检查文章和图片服务'}</button></div>
  <p className="helper">点击检查会发起少量模型请求；检查图片服务时使用系统测试图，不发送你的素材。</p>
  {result&&<div className={`model-test-result ${result.ok?'success':'failure'}`} role="status">{result.ok?<CheckCircle size={21}/>:<WarningCircle size={21}/>}<div><strong>{result.message}</strong><small>检查于 {dateTime(result.at)} · 北京时间</small></div></div>}
  {error&&<p className="inline-error" role="alert">{error}</p>}
 </section>;
}
export function ModelSettings({onChanged,serverManaged=false}){
 const [data,setData]=useState(null),[provider,setProvider]=useState('gemini'),[fields,setFields]=useState(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[pending,setPending]=useState(null);
 const [serverTest,setServerTest]=useState(null);
 const alive=useRef(false);
 function display(state,next=provider){setData(state);setProvider(next);const row=state.providers[next];setFields({baseUrl:row.baseUrl,model:row.model,visionModel:row.visionModel,apiKey:''});setPending(null);}
 async function load(){setBusy(true);setError('');setServerTest(null);try{const state=await api('/model-settings');if(alive.current)display(state,state.activeProvider||'gemini');}catch(e){if(alive.current)setError(e.message);}finally{if(alive.current)setBusy(false);}}
 useEffect(()=>{alive.current=true;load();return()=>{alive.current=false;};},[]);
 const saved=data?.providers[provider];
 const dirty=fields&&saved&&(fields.baseUrl!==saved.baseUrl||fields.model!==saved.model||fields.visionModel!==saved.visionModel||Boolean(fields.apiKey));
 const ready=saved?.keyConfigured&&saved.model&&saved.baseUrl;
 function update(key,value){setFields(old=>({...old,[key]:value}));setMessage('');setPending(null);}
 function switchProvider(next){if(next===provider)return;if(dirty){setPending({kind:'switch',provider:next});return;}display(data,next);setError('');setMessage('');}
 async function action(path,method,body,success){
  if(busy)return;setBusy(true);setError('');setMessage('');
  try{const state=await api(path,{method,body});if(!alive.current)return;display(state);setMessage(success);await onChanged();}
  catch(e){if(alive.current)setError(e.message);}
  finally{if(alive.current)setBusy(false);}
 }
 function save(event){event.preventDefault();action(`/model-settings/providers/${provider}`,'PUT',{...fields,revision:data.revision},'配置已保存；真实可用性请通过测试连接确认。');}
 const test=saved?.test;
 async function testServer(){if(busy)return;setBusy(true);setError('');setServerTest(null);try{const result=await api('/model-settings/server/test',{method:'POST',body:{}});if(alive.current)setServerTest(result);}catch(e){if(alive.current)setError(e.message);}finally{if(alive.current)setBusy(false);}}
 if(data?.serverManaged)return <ServerModelStatus data={data} busy={busy} error={error} result={serverTest} onRefresh={load} onTest={testServer}/>;
 if(serverManaged&&!data)return <section className="model-settings"><div className="model-settings-heading"><Robot size={29}/><div><h2>模型服务</h2><p>文章生成和图片识别由服务器统一提供。</p></div></div><p>{busy?<Busy text="正在读取服务状态…"/>:error}</p>{!busy&&<button className="secondary" onClick={load}>重新读取状态</button>}</section>;
 return <section className="model-settings" aria-labelledby="model-settings-title">
  <div className="model-settings-heading"><Robot size={29}/><div><h2 id="model-settings-title">模型 API</h2><p>分别配置供应商，选择一家用于文章生成与改写。</p></div></div>
  {!data?<><p>{busy?<Busy text="正在读取配置…"/>:error}</p>{!busy&&<button className="secondary" onClick={load}>重新读取</button>}</>:<>
   <div className="model-current"><span>当前使用：<strong>{data.activeProvider?`${names[data.activeProvider]} · ${data.providers[data.activeProvider].model}`:data.environmentConfigured?`环境配置 · ${data.environmentModel}`:'未启用真实模型'}</strong></span><button type="button" className="text-button" disabled={busy||dirty} onClick={load}><ArrowClockwise size={15}/>刷新配置</button></div>
   {data.environmentConfigured&&<p className="helper">当前沿用 .env 配置。首次保存网页配置后，请选择并启用一家供应商。</p>}
   <div className="provider-tabs" role="tablist" aria-label="模型供应商">{Object.entries(names).map(([key,name])=><button key={key} id={`provider-${key}`} role="tab" aria-selected={provider===key} aria-controls="provider-panel" tabIndex={provider===key?0:-1} className={provider===key?'active':''} disabled={busy} onClick={()=>switchProvider(key)} onKeyDown={event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const keys=Object.keys(names),index=keys.indexOf(provider);const next=event.key==='Home'?keys[0]:event.key==='End'?keys.at(-1):keys[(index+(event.key==='ArrowRight'?1:keys.length-1))%keys.length];switchProvider(next);document.getElementById(`provider-${next}`)?.focus();}}>{name}{data.activeProvider===key&&<span className="provider-active-dot" aria-label="当前使用"/>}</button>)}</div>
   {pending&&<div className="notice" role="alert"><p>{pending.kind==='switch'?'还有未保存的配置。是否放弃并切换供应商？':'清除后需重新填写密钥。正在使用的供应商将同时停用。'}</p><div className="model-buttons"><button className="secondary" type="button" onClick={()=>setPending(null)}>继续编辑</button><button className="secondary" type="button" disabled={busy} onClick={()=>{if(pending.kind==='switch'){display(data,pending.provider);setError('');setMessage('');}else action(`/model-settings/providers/${provider}/key`,'DELETE',{revision:data.revision},'密钥已清除。');}}>{pending.kind==='switch'?'放弃并切换':'确认清除密钥'}</button></div></div>}
   <div id="provider-panel" role="tabpanel" aria-labelledby={`provider-${provider}`}>
    <div className="model-connection-state"><span className={`badge ${test?.ok&&ready?'green':''}`}>{saved.keyError?'密钥需重新填写':!ready?'未配置完整':test?test.ok?'连接测试通过':'测试失败':'已配置，未验证'}</span>{data.activeProvider===provider&&<span className="badge green">当前使用</span>}{dirty&&<small>有未保存修改</small>}</div>
    {saved.keyError&&<p className="inline-error" role="alert">{saved.keyError}</p>}
    <form className="model-settings-form" onSubmit={save} autoComplete="off"><fieldset disabled={busy}>
     <label>API 地址<input type="url" aria-label="API 地址" value={fields.baseUrl} maxLength={2048} required onChange={e=>update('baseUrl',e.target.value)}/><small>填写接口根地址，不包含 /{provider==='anthropic'?'messages':'chat/completions'}。代理需兼容 {provider==='anthropic'?'Anthropic Messages':'Chat Completions'} 协议。</small></label>
     <label>API Key<input type="password" aria-label="API Key" autoComplete="new-password" value={fields.apiKey} maxLength={4096} placeholder={saved.keyConfigured?'已配置，留空保留原密钥':'输入此供应商的 API Key'} onChange={e=>update('apiKey',e.target.value)}/><small>{saved.keyConfigured?'密钥已加密保存，页面不回显。填写新值可替换。':'密钥只提交到本地服务端，加密保存。'}</small></label>
     <div className="model-field-grid"><label>文章模型<select aria-label="文章模型" value={fields.model} required onChange={e=>update('model',e.target.value)}><option value="" disabled>请选择文章模型</option>{modelOptions(provider,'text',saved.model).map(row=><option key={row.id} value={row.id}>{row.label}</option>)}</select><small>模型 ID：{fields.model||'尚未选择'}</small></label><label>图片理解模型（可选）<select aria-label="图片理解模型" value={fields.visionModel} onChange={e=>update('visionModel',e.target.value)}>{modelOptions(provider,'vision',saved.visionModel).map(row=><option key={row.id} value={row.id}>{row.label}</option>)}</select><small>{fields.visionModel?`模型 ID：${fields.visionModel}`:'不调用图片模型，手动补充图片说明。'}</small></label></div>
     <p className="helper">预设型号按供应商分别列出，实际可用性以账号权限和测试连接为准。之前保存的其他型号会保留在选项中。</p>
     <div className="model-buttons"><button type="submit" className="primary" disabled={!dirty}>{busy?<Busy text="处理中…"/>:'保存配置'}</button><button type="button" className="secondary" disabled={!ready||dirty} onClick={()=>action(`/model-settings/providers/${provider}/test`,'POST',{revision:data.revision},'连接测试已完成，请查看结果。')}>测试连接</button><button type="button" className="secondary" disabled={!ready||dirty||data.activeProvider===provider} onClick={()=>action('/model-settings/active','PUT',{provider,revision:data.revision},`已启用 ${names[provider]}。`)}>设为当前使用</button>{saved.keyConfigured&&<button type="button" className="text-button" disabled={dirty} onClick={()=>setPending({kind:'clear'})}>清除密钥</button>}</div>
    </fieldset></form>
    <p className="helper">测试连接会向上方地址发送一次少量请求，可能产生 API 用量，不发送文章或素材。图片模型需另行具备图片理解能力。</p>
    {test&&<div className={`model-test-result ${test.ok?'success':'failure'}`} role="status">{test.ok?<CheckCircle size={21}/>:<WarningCircle size={21}/>}<div><strong>{test.message}</strong><small>测试于 {dateTime(test.at)} · 北京时间</small></div></div>}
    {(data.activeProvider||data.environmentConfigured)&&<button type="button" className="text-button" disabled={busy||dirty} onClick={()=>action('/model-settings/active','PUT',{provider:null,revision:data.revision},'真实模型已停用，配置保留。')}>停用真实模型，保留配置</button>}
   </div>
   {message&&<p className="model-feedback" role="status">{message}</p>}{error&&<p className="inline-error" role="alert">{error}</p>}
  </>}
 </section>;
}
