export function SharedWechatNotice({target}){
 if(!target)return null;
 return <div className="account-settings" role="status" data-shared-wechat="library-owner-20261022"><div>
  <h3>素材库共用公众号：{target.configured?target.accountName:'等待创建者连接'}</h3>
  <p>当前素材库：{target.libraryName} · 创建者：{target.ownerEmail}</p>
  <p>{target.shared?'你已加入此素材库，存稿使用创建者绑定的公众号，无需另填 AppID 或 AppSecret。绑定由创建者管理。':'你是素材库创建者。加入此库的成员会共用你绑定的公众号，无需重复配置。'}</p>
  <small>存稿前请核对文章的公众号目标；历史文章保留原目标，可在文章中确认切换。</small>
 </div></div>;
}
