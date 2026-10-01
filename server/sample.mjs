export const sampleArticle={
 title:'把秋天，装进日常的一杯温暖',digest:'当微凉的风吹来，生活也可以多一点点温柔。',
 coverAssetId:'sample-image',sources:['sample-description','sample-image'],missingFacts:[],demo:true,status:'sample',
 sections:[{heading:'',text:'秋天，总有一些特别的时刻。清晨的第一缕阳光，午后透过窗棂的斑驳光影，或是忙碌一天后回到家的片刻宁静。一杯温热的饮品，让日常变得柔软。',imageId:null},
 {heading:'从一杯热饮开始',text:'把喜欢的杯子放在手边，给自己留一点慢下来的时间。米白色的陶瓷杯，与木质桌面和秋日阳光自然相伴。\n无论是独处时的放松，还是与朋友的闲谈时刻，都可以从一杯热饮开始。',imageId:null},
 {heading:'',text:'这个秋天，不妨放慢脚步，感受生活中那些细小的美好。',imageId:null}],
 risks:[{level:'medium',code:'sample',text:'宣传依据待核对',message:'当前为示例文章。实际产品描述需要与所选资料核对。',location:'示例预览'}],
 prompt:'根据产品资料，写一篇秋季新品推文，语气自然，使用素材库里的图片。',
};
export const sampleMaterials=[{id:'sample-description',name:'产品说明.pdf',kind:'document',size:2516582,text:'示例素材：米白色陶瓷杯。实际创作请上传真实产品资料。',description:'用于展示界面，不是真实产品资料。',sample:true,status:'ready'}, {id:'sample-image',name:'产品图片 · 示例',kind:'image',size:1048576,description:'窗边的米白陶瓷杯与秋日阳光。',sample:true,status:'ready',url:'/assets/autumn-cup.png'}];

export function demoArticle(prompt,assets,previous){
 const image=assets.find(x=>x.kind==='image');
 return {...sampleArticle,id:undefined,title:previous?previous.title:(/活动/.test(prompt)?'把相聚，写进这个秋天':'让好物，走进日常'),coverAssetId:image?.id||null,
 digest:'本篇为流程演示，使用固定模板与素材摘录；连接模型后可按需求创作。',
 sections:[{heading:'本次创作需求',text:prompt,imageId:null},
 {heading:'从你的素材出发',text:assets.filter(x=>x.kind!=='image').map(x=>(x.description||x.text||'').slice(0,500)).join('\n')||'添加产品资料或活动大纲，让文章拥有更具体的信息。',imageId:null},
 {heading:'给生活留一点温度',text:'记录值得分享的细节，把想法整理成文字。\n这是一篇演示文章，用于体验素材选择、预览与草稿保存。',imageId:null}],sources:assets.map(x=>x.id),missingFacts:[],status:'local',demo:true,prompt};
}
