import { classifyImage } from './materials.mjs';
import { visionReady } from './providers.mjs';
import { combineFolderAndAi } from './folderTopics.mjs';

export const waitingClassification=(ready=false)=>({
  status:ready?'queued':'pending',summary:'',topicPath:[],tags:[],eventName:'',editionLabel:'',eventDate:null,confidence:null,
  reviewReason:ready?'图片已保存，正在等待 AI 分类。':'尚未连接视觉模型，可手动填写专题。',
});

export function createMaterialClassificationQueue(config,materialStore,storage,store,resolveModel=()=>config){
  const jobs=[],queued=new Set();
  let running=false;
  const key=(workspace,id)=>`${workspace}:${id}`;

  async function process(workspace,id){
    const asset=await materialStore.get(id,workspace);
    if(asset?.kind!=='image'||!['queued','processing'].includes(asset.classification?.status))return;
    const contentHash=asset.contentHash;
    await materialStore.put(id,workspace,{...asset,classification:{...asset.classification,status:'processing',reviewReason:'AI 正在识别图片。'}});
    let suggestion,errorMessage;
    try{suggestion=await classifyImage(resolveModel(workspace),asset,storage);}
    catch(error){
      console.error('Material classification failed:',error.message);
      errorMessage=error.message;
    }
    const current=await materialStore.get(id,workspace);
    if(!current||current.contentHash!==contentHash||current.classification?.status!=='processing')return;
    const classification=errorMessage
      ? {...current.classification,status:'failed',reviewReason:`AI 分类失败：${errorMessage} 可在图片详情中重试，或手动补充专题。`}
      : combineFolderAndAi(current.classification,suggestion);
    await materialStore.put(id,workspace,{
      ...current,classification,
      description:classification.summary||current.description,
      status:classification.summary?'ready':current.status,
    });
  }

  async function drain(){
    if(running)return;
    running=true;
    try{
      while(jobs.length){
        const [workspace,id]=jobs.shift();
        try{await process(workspace,id);}catch(error){console.error('Material classification queue failed:',error.message);}
        queued.delete(key(workspace,id));
        const latest=await materialStore.get(id,workspace).catch(()=>null);
        if(latest?.classification?.status==='queued')enqueue(workspace,id);
      }
    }finally{running=false;if(jobs.length)setImmediate(drain);}
  }

  function enqueue(workspace,id){
    let ready=false;
    try{ready=visionReady(resolveModel(workspace));}catch{return;}
    if(!ready||queued.has(key(workspace,id)))return;
    queued.add(key(workspace,id));jobs.push([workspace,id]);setImmediate(drain);
  }

  function resume(){
    if(config.materialBackend!=='sqlite')return;
    for(const row of store.db.prepare("SELECT id,workspace,data FROM records WHERE kind='material'").all()){
      const asset=JSON.parse(row.data);
      if(asset.kind!=='image')continue;
      if(asset.classification?.status==='queued')enqueue(row.workspace,row.id);
      if(asset.classification?.status==='processing')store.put('material',row.id,row.workspace,{
        ...asset,classification:{...asset.classification,status:'failed',reviewReason:'上次 AI 识别被中断；图片已保存，需要时可手动重试。'},
      });
    }
  }

  return {enqueue,resume};
}
