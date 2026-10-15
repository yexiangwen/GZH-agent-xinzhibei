import { EnvelopeSimple, Leaf } from '@phosphor-icons/react';
import { Busy } from './Shared.jsx';

export function LoginPanel({ email, emailValid, code, emailAvailable, busy, seconds, codeRequested=false, expiresSeconds=0, message, error, onEmailChange, onCodeChange, onSendCode, onSubmit }) {
  return <form className="auth-login-form" onSubmit={onSubmit}>
    <div className="auth-brand" aria-label="内容工作台">
      <span className="auth-brand-mark"><Leaf size={18} weight="fill" /></span>
      <span>内容工作台</span>
    </div>
    <div className="auth-heading">
      <h1>欢迎回来</h1>
      <p>通过邮箱验证码安全进入你的创作空间</p>
    </div>
    <div className="auth-login-method"><EnvelopeSimple size={17} weight="fill" />邮箱验证码登录</div>
    <section aria-label="邮箱验证码登录">
      <label className="auth-field">邮箱地址
        <input type="email" autoComplete="email" placeholder="name@example.com" required disabled={Boolean(busy)} value={email} onChange={event => onEmailChange(event.target.value)} />
      </label>
      <label className="auth-field">验证码
        <span className="auth-code-field">
          <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="6 位验证码" required disabled={Boolean(busy) || !emailAvailable} value={code} onChange={event => onCodeChange(event.target.value)} />
          <button className="auth-secondary" type="button" disabled={Boolean(busy) || seconds > 0 || !emailValid || !emailAvailable} onClick={onSendCode}>{busy === 'send' ? '正在发送…' : seconds ? `${seconds}s 后重发` : codeRequested ? '重新发送' : '发送验证码'}</button>
        </span>
      </label>
      {message && <p className="auth-message" role="status">{message}</p>}
      {codeRequested && <p className={`auth-code-status ${expiresSeconds===0?'expired':''}`} aria-live="off">{expiresSeconds>0?`验证码剩余 ${expiresSeconds} 秒有效`:'验证码已过期，请重新发送。'}</p>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      {!emailAvailable && <p className="auth-error" role="alert">邮箱登录暂不可用，请稍后重试或联系管理员。</p>}
      <button className="auth-primary" disabled={Boolean(busy) || !emailAvailable || !emailValid || code.length !== 6 || codeRequested && expiresSeconds===0}>{busy === 'verify' ? <Busy text="正在验证…" /> : '验证并登录'}</button>
      <div className="auth-resend-help"><span>没收到验证码？检查垃圾邮件或</span><button type="button" disabled={Boolean(busy)||seconds>0||!emailValid||!emailAvailable} onClick={onSendCode}>重新发送</button></div>
      <p className="auth-footnote">首次登录会创建个人素材库；验证码 1 分钟内有效，且仅能使用一次。登录状态保留 7 天。</p>
    </section>
  </form>;
}
