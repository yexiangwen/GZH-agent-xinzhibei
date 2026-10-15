import { SignIn,Ticket } from '@phosphor-icons/react';

export function CreationAccess({user,onLogin,onInvite}){
 const signedIn=Boolean(user&&user.email!=='demo@local.invalid');
 return <section className="creation-access-bar" aria-label="登录与邀请码">
  <div className="creation-access-copy"><strong>开始你的创作</strong><span>{signedIn?user.email:'登录保存文章，用邀请码加入团队素材库'}</span></div>
  <div className="creation-access-actions">
   <button type="button" className="creation-login-button" onClick={onLogin}><SignIn size={21} weight="bold"/>{signedIn?'已登录 / 切换':'登录'}</button>
   <button type="button" className="creation-invite-button" onClick={onInvite}><Ticket size={21} weight="duotone"/>邀请码</button>
  </div>
 </section>;
}
