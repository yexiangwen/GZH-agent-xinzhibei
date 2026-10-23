import { AppError } from './domain.mjs';

export function wechatRequestUser(req,libraries){
 if(req.query.workspaceId&&req.query.workspaceId!==req.user.workspace)throw new AppError('登录账号已变化，请重新登录或刷新页面。',409);
 const user=req.query.libraryId?{...req.user,materialWorkspace:String(req.query.libraryId)}:req.user;
 if(req.query.libraryId&&!(user.email==='demo@local.invalid'&&user.materialWorkspace===user.workspace)&&!libraries.member(user.email,user.materialWorkspace))throw new AppError('你已无法访问此素材库。',403);
 return user;
}

export function mountWechatConnectionRoutes(app,{connections,store,auth,wechat,libraries}){
 const testing=new Set();
 const context=req=>wechatRequestUser(req,libraries);
 const ownDraft=req=>{if(!store.ownsDraft(req.query.draftId||req.params.id,req.user.workspace))throw new AppError('草稿不存在。',404);const d=store.get('draft',req.query.draftId||req.params.id,req.user.workspace);if(!d)throw new AppError('草稿不存在。',404);return d;};
 app.get('/api/wechat-connection',(req,res)=>{
  const user=context(req);
  if(req.query.draftId){const draft=ownDraft(req);return res.json(connections.read(user,connections.targetForDraft(user,draft)));}
  res.json(connections.read(user));
 });
 app.put('/api/material-libraries/:id/wechat-grant',(req,res)=>{const user=context(req);auth.limit(`wechat-share:${user.workspace}`,10,600000);res.json(connections.share(user,req.params.id,req.body));});
 app.delete('/api/material-libraries/:id/wechat-grant',(req,res)=>{const user=context(req);auth.limit(`wechat-share:${user.workspace}`,10,600000);res.json(connections.revoke(user,req.params.id,req.body.revision));});
 app.post('/api/wechat-connection/test',async(req,res)=>{
  const user=context(req),target=connections.current(user);
  if(!target)throw new AppError('尚未连接公众号。',422);
  const connection=connections.resolve(user,target),id=connections.key(target);
  if(req.body.connectionId!==id)throw new AppError('公众号目标已变化，请刷新后测试。',409);
  const testKey=`${connection.credentialWorkspace}:${connection.wechatAppId}`;
  if(testing.has(testKey))throw new AppError('此公众号正在检查，请稍候。',409);
  auth.limit(`wechat-probe-user:${user.workspace}`,5,600000);auth.limit(`wechat-probe-connection:${testKey}`,5,600000);testing.add(testKey);
  const validate=()=>{const account=auth.resolve(req.token);if(!account||account.workspace!==user.workspace)throw new AppError('请重新登录。',401);connections.resolve(account,target);};
  try{let result;try{await wechat.test(user,{wechatTarget:target},validate);result={ok:true,message:'已连接微信，草稿接口权限检查通过。',at:new Date().toISOString()};}catch(e){result={ok:false,message:e instanceof AppError?e.message:'连接未完成，请稍后重试。',at:new Date().toISOString()};}validate();res.json(connections.recordTest(user,target,connection.revision,result));}finally{testing.delete(testKey);}
 });
 app.put('/api/drafts/:id/wechat-target',(req,res)=>{
  const user=context(req);
  const d=ownDraft(req);
  if(['synced','syncing','uncertain'].includes(d.status))throw new AppError('这篇草稿当前不能更改公众号目标。',409);
  if(req.body.revision!==(d.updatedAt||d.createdAt))throw new AppError('文章已变化，请重新打开最新草稿。',409);
  const library=d.materialWorkspace||req.user.workspace;
  if(library!==req.user.workspace&&!libraries.member(req.user.email,library))throw new AppError('你已无法访问原素材库。',403);
  const target=connections.current(user);
  if(!target)throw new AppError('请先连接或授权当前公众号。',422);
  if(connections.key(target)!==req.body.connectionId)throw new AppError('公众号目标已变化，请刷新后重新确认。',409);
  const updatedAt=new Date(Math.max(Date.now(),Date.parse(d.updatedAt||d.createdAt)+1)).toISOString();
  res.json(store.put('draft',d.id,req.user.workspace,{...d,wechatTarget:target,updatedAt}));
 });
}
