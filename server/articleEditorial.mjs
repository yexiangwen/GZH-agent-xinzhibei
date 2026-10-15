// Recognize editor-to-author disclosures, rather than every occurrence of
// “不足” (which may be a real product limitation or part of a quotation).
const editorialPatterns=[
 /(?:本次|本篇|本文|当前|现有|提供的|所提供的|上传的|已有|这份)(?:[^。！？\n]{0,24})(?:资料|素材)(?:[^。！？\n]{0,16})(?:没有|未收录|未提供|不足|缺少|缺失|暂缺|不完整)/u,
 /(?:资料|素材)(?:中|里|内)(?:没有|未收录|未提供|未包含|缺少)/u,
 /^(?:需要说明的是[，,:：]?|提示[：:]?)?(?:资料|素材)(?:不足|不够|有限|暂缺|缺失)/u,
 /(?:资料|素材)(?:暂缺|尚缺|尚未提供|未提供|未收录)/u,
 /(?:资料|素材)(?:不足|不全|缺少)[^。！？\n]{0,20}(?:本文|暂时无法|无法介绍|不做推测|不能介绍|待补充|暂不介绍)/u,
 /(?:机身|重量|厚度|售价|价格|续航|参数|活动|时间|地点|资料|数据)[^。！？\n]{0,16}(?:待审核|待核实|待确认)[，,][^。！？\n]{0,16}(?:补充|确认|核实|填写|提供|更新|审核)/u,
 /(?:待补充|待填写|待审核|待核实|待确认|待完善)(?:[：:）)\]】]|[。！？，,\s]*$)/u,
 /[【\[(（]\s*(?:待补充|待填写|待审核|待核实|待确认)/u,
];

export function articleEditorialNotes(article){
 const fields=[['标题',article.title],['摘要',article.digest],...article.sections.flatMap((s,i)=>[[`第${i+1}节标题`,s.heading],[`第${i+1}节正文`,s.text]])];
 return fields.flatMap(([location,value])=>String(value||'').split(/(?<=[。！？])|\n+/u).map(s=>s.trim()).filter(Boolean).filter(text=>editorialPatterns.some(pattern=>pattern.test(text))).map(text=>({location,text})));
}

export function writingMaterial(asset){
 const illustration=asset.provenance?.usageRole==='illustration';
 const c=illustration?{}:asset.classification||{};
 return {
  id:asset.id,name:asset.name,kind:asset.kind,evidenceRole:illustration?'illustration':'user-upload',
  text:illustration?'':asset.text?.slice(0,12000),description:asset.description||'',
  topicPath:c.topicPath||[],topicStatus:c.status||null,summary:c.summary||'',
  visibleEvidence:illustration?null:asset.articleVision||null,tags:c.tags||[],
  eventName:c.eventName||'',editionLabel:c.editionLabel||'',
  imageTime:illustration?null:asset.capturedAt||null,imageTimeSource:illustration?null:asset.capturedAtSource||null,eventDate:c.eventDate||null,
 };
}
