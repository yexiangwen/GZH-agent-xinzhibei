import multer from 'multer';
import { AppError } from './domain.mjs';
export function mountTemplateRoutes(app,templates,auth){
 const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:20*1024*1024,files:1,fields:1}}),running=new Set();
 app.get('/api/templates',(req,res)=>res.json(templates.list(req.user.workspace)));
 app.post('/api/templates/analyze',upload.single('file'),async(req,res)=>{
  if(req.file&&!/\.html?$/i.test(req.file.originalname)&&req.file.size>5*1024*1024)throw new AppError('截图不能超过 5 MB。',413);
  const workspace=req.user.workspace;if(running.has(workspace))throw new AppError('正在提取一份模板，请稍候。',409);
  if(req.file&&req.body.url)throw new AppError('请选择链接或文件中的一种来源。',422);
  auth.limit(`template-analyze:${workspace}`,10,3600000);running.add(workspace);
  try{res.json(await templates.analyze(workspace,{url:req.body.url,file:req.file}));}finally{running.delete(workspace);}
 });
 app.post('/api/templates',(req,res)=>res.status(201).json(templates.save(req.user.workspace,req.body)));
 app.patch('/api/templates/:id',(req,res)=>res.json(templates.rename(req.user.workspace,req.params.id,req.body)));
 app.delete('/api/templates/:id',(req,res)=>{templates.remove(req.user.workspace,req.params.id);res.json({ok:true});});
}
