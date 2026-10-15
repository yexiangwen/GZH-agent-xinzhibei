import { createHmac, randomInt, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { AppError } from './domain.mjs';
const codeLifetime=60_000;
export function createAuth(store,config,sendMail=null,clock=Date.now) {
  const db=store.db;
  const hash=v=>createHmac('sha256',config.secret).update(v).digest('hex');
  const normalize=email=>{
    const value=String(email||'').trim().toLowerCase();
    if(value.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(value))throw new AppError('请输入有效邮箱地址。');
    return value;
  };
  const limit=(key,max,window)=>{
    const now=clock();db.prepare('DELETE FROM limits WHERE expires<?').run(now);
    const row=db.prepare('SELECT * FROM limits WHERE key=?').get(key);
    if(row&&row.count>=max)throw new AppError('请求过于频繁，请稍后再试。',429);
    db.prepare('INSERT INTO limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1').run(key,now+window);
  };
  const session=(email,workspace)=>{
    const token=randomBytes(32).toString('hex'),expires=clock()+7*86400000;
    db.prepare('DELETE FROM sessions WHERE expires<?').run(clock());
    db.prepare('INSERT INTO sessions(hash,email,workspace,expires) VALUES(?,?,?,?)').run(hash(token),email,workspace,expires);
    return {token,email,workspace,expires};
  };
  return {
    limit,
    async send(input,ip){
      const email=normalize(input);
      if(!sendMail)throw new AppError('邮件服务尚未配置，请在服务端配置 SMTP。',503,'not_configured');
      limit(`send-ip:${ip}`,10,3600000);limit(`send-email:${email}`,6,3600000);
      const old=db.prepare('SELECT * FROM otp WHERE email=?').get(email);
      if(old&&clock()-old.sent<60000)throw new AppError('请等待 60 秒后再获取验证码。',429);
      const code=String(randomInt(100000,1000000));
      const sent=clock(),expires=sent+codeLifetime;
      db.prepare('INSERT OR REPLACE INTO otp VALUES(?,?,?,?,?)').run(email,hash(email+code),expires,0,sent);
      try{await sendMail(email,code);}catch{db.prepare('DELETE FROM otp WHERE email=? AND hash=?').run(email,hash(email+code));throw new AppError('验证码发送失败，请检查邮件服务后重试。',502);}
      const remaining=Math.max(0,Math.ceil((expires-clock())/1000));
      return {message:'验证码已发送，1 分钟内有效。',retryAfter:remaining,expiresIn:remaining};
    },
    verify(input,code){
      const email=normalize(input);limit(`verify:${email}`,30,600000);
      const row=db.prepare('SELECT * FROM otp WHERE email=?').get(email);
      if(!row||Math.min(row.expires,row.sent+codeLifetime)<=clock()||row.attempts>=5)throw new AppError('验证码无效或已过期，请重新获取。',401);
      db.prepare('UPDATE otp SET attempts=attempts+1 WHERE email=?').run(email);
      if(!timingSafeEqual(Buffer.from(row.hash),Buffer.from(hash(email+String(code)))))throw new AppError('验证码不正确。',401);
      db.prepare('DELETE FROM otp WHERE email=?').run(email);
      let user=db.prepare('SELECT * FROM users WHERE email=?').get(email);
      if(!user){user={email,workspace:randomUUID()};db.prepare('INSERT INTO users(email,workspace) VALUES(?,?)').run(email,user.workspace);}
      return session(email,user.workspace);
    },
    demo(){if(config.mode!=='demo')throw new AppError('演示入口未开放。',404);return session('demo@local.invalid','demo-workspace');},
    resolve(token){if(!token)return null;const row=db.prepare('SELECT * FROM sessions WHERE hash=? AND expires>?').get(hash(token),clock());return row?{email:row.email,workspace:row.workspace}:null;},
    logout(token){if(token)db.prepare('DELETE FROM sessions WHERE hash=?').run(hash(token));},
  };
}
