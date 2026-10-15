import { AppError } from './domain.mjs';
import { testModelConnection } from './providers.mjs';

export function mountModelSettingsRoutes(app,settings,auth){
 const testing=new Set();
 app.get('/api/model-settings',(req,res)=>res.json(settings.read(req.user.workspace)));
 app.post('/api/model-settings/server/test',async(req,res)=>{
  const workspace=req.user.workspace,snapshot=settings.serverConfig();
  if(testing.has(workspace))throw new AppError('当前有模型正在检查，请稍候。',409);
  auth.limit(`model-test:${workspace}`,10,600000);testing.add(workspace);
  try{
   let result;
   try{await testModelConnection(snapshot);result={ok:true,message:snapshot.visionModel?'文章和图片模型均已通过实际请求检查。':'文章模型通过实际请求检查；尚未配置图片模型。',at:new Date().toISOString()};}
   catch(error){result={ok:false,message:error instanceof AppError?error.message:'模型服务检查暂未完成，请稍后重试。',at:new Date().toISOString()};}
   res.json(result);
  }finally{testing.delete(workspace);}
 });
 app.put('/api/model-settings/providers/:provider',(req,res)=>res.json(settings.save(req.user.workspace,req.params.provider,req.body)));
 app.delete('/api/model-settings/providers/:provider/key',(req,res)=>res.json(settings.clearKey(req.user.workspace,req.params.provider,req.body.revision)));
 app.put('/api/model-settings/active',(req,res)=>res.json(settings.activate(req.user.workspace,req.body.provider,req.body.revision)));
 app.post('/api/model-settings/providers/:provider/test',async(req,res)=>{
  const workspace=req.user.workspace,provider=req.params.provider,revision=req.body.revision;
  if(testing.has(workspace))throw new AppError('当前有模型正在测试连接，请稍候。',409);
  const snapshot=settings.providerConfig(workspace,provider,revision);
  auth.limit(`model-test:${workspace}`,10,600000);testing.add(workspace);
  try{
   let result;
   try{await testModelConnection(snapshot);result={ok:true,message:snapshot.visionModel?'文章模型和图片模型均已返回有效文字。':'文章模型已返回有效文字；尚未配置图片模型。',at:new Date().toISOString()};}
   catch(e){result={ok:false,message:e instanceof AppError?e.message:'连接测试未完成，请检查配置后重试。',at:new Date().toISOString()};}
   res.json(settings.recordTest(workspace,provider,revision,result));
  }finally{testing.delete(workspace);}
 });
}
