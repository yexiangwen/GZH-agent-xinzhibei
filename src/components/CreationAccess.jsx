import { SignIn,Ticket,WechatLogo } from '@phosphor-icons/react';
export function CreationAccess({user,onLogin,onInvite,services={},onWechat}){
 const signedIn=Boolean(user&&user.email!=='demo@local.invalid');
 return <section className="home-connections" aria-label="账号与公众号接入">
  <div className="home-connection"><div><strong>邮箱登录</strong><p>{signedIn?user.email:'登录保存文章，用邀请码加入团队素材库'}</p></div><div className="creation-access-actions"><button type="button" className="creation-login-button" onClick={onLogin}><SignIn size={21} weight="bold"/>{signedIn?'已登录 / 切换':'登录'}</button><button type="button" className="creation-invite-button" onClick={onInvite}><Ticket size={21} weight="duotone"/>邀请码</button></div></div>
  <div className="home-connection"><div><strong>公众号接入</strong><p>{services.wechat?`${services.accountName} · ${services.wechatScope==='library'?'团队共用':'个人接入'}`:'连接公众号，将文章保存到草稿箱'}</p></div><button className="secondary" onClick={onWechat}><WechatLogo size={20}/>{services.wechat?'管理接入':'接入公众号'}</button></div>
 </section>;
}
