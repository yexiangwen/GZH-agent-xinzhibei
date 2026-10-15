import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Modal } from './Shared.jsx';

export function MaterialLibraries({ onClose, onChanged, notify, focusInvite=false }) {
  const [data, setData] = useState(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [invite, setInvite] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/material-libraries').then(setData).catch(error => notify(error.message, 'error')); }, []);
  async function perform(operation, switchLibrary = false) {
    setBusy(true);
    try {
      const result = await operation();
      setData(result);
      if (switchLibrary) { onClose(); await onChanged(); }
    } catch (error) { notify(error.message, 'error'); }
    finally { setBusy(false); }
  }
  const joinForm=<form className="library-form" onSubmit={event => { event.preventDefault(); perform(() => api('/material-libraries/join', { method: 'POST', body: { code } }), true); }}><label>加入素材库<input value={code} onChange={event => setCode(event.target.value.trim())} placeholder="输入邀请码" required /></label><button className="secondary" disabled={busy}>加入并切换</button></form>;
  return <Modal title={focusInvite?'邀请码与素材库':'素材库管理'} onClose={onClose}>
    <p className="helper">邀请码可以让其他邮箱加入同一个素材库，共享图片和文档。草稿与节日提醒仍归各自邮箱。</p>
    {focusInvite&&joinForm}
    {data?.libraries.map(library => <div className="library-row" key={library.id}>
      <div><strong>{library.name}</strong><small>{library.role === 'owner' ? '我创建的' : '已加入'}{data.activeId === library.id ? ' · 当前使用' : ''}</small></div>
      <div className="library-row-actions">
        {data.activeId !== library.id && <button className="secondary" disabled={busy} onClick={() => perform(() => api(`/material-libraries/${library.id}/activate`, { method: 'POST' }), true)}>切换</button>}
        {library.role === 'owner' && <button className="secondary" disabled={busy} onClick={async () => { try { setBusy(true); setInvite({ ...await api(`/material-libraries/${library.id}/invites`, { method: 'POST' }), name: library.name }); } catch (error) { notify(error.message, 'error'); } finally { setBusy(false); } }}>生成邀请码</button>}
      </div>
    </div>)}
    {invite && <div className="library-invite" role="status"><strong>{invite.name}的邀请码</strong><code>{invite.code}</code><p>24 小时内可使用一次。请私下发给要加入的人。</p><button className="secondary" onClick={() => navigator.clipboard?.writeText(invite.code).then(() => notify('邀请码已复制。')).catch(() => notify('复制失败，请手动复制。', 'error'))}>复制邀请码</button></div>}
    {!focusInvite&&joinForm}
    <form className="library-form" onSubmit={event => { event.preventDefault(); perform(() => api('/material-libraries', { method: 'POST', body: { name } }), true); }}><label>新建素材库<input value={name} onChange={event => setName(event.target.value)} maxLength={60} placeholder="例如：青志协素材库" required /></label><button className="secondary" disabled={busy}>创建并切换</button></form>
  </Modal>;
}
