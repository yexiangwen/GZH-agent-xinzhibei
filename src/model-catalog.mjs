// Presets checked against provider documentation on 2026-10-01.
// https://platform.claude.com/docs/en/models/overview
// https://developers.openai.com/api/docs/models/gpt-5.4
// https://api-docs.deepseek.com/quick_start/pricing-details-cny/
// https://docs.bigmodel.cn/cn/guide/models/text/glm-4
// https://docs.z.ai/guides/llm/glm-5
// https://docs.z.ai/guides/vlm/glm-4.6v
// https://cloud.tencent.com/document/product/1823/130051
// Gemini presets checked 2026-10-19: https://ai.google.dev/gemini-api/docs/models
const catalogs={
 gemini:[['gemini-3.8-flash','Gemini 3.8 Flash',true],['gemini-3.5-flash-lite','Gemini 3.5 Flash-Lite',true],['gemini-3.1-pro-preview','Gemini 3.1 Pro（预览版）',true]],
 anthropic:[
  ['claude-sonnet-5-5','Claude Sonnet 5.5',true],
  ['claude-opus-5-5','Claude Opus 5.5',true],
  ['claude-fable-5-1','Claude Fable 5.1',true],
  ['claude-haiku-4-5-20251001','Claude Haiku 4.5',true],
 ],
 openai:[['gpt-5.4','GPT-5.4',true],['gpt-5.4-mini','GPT-5.4 Mini',true],['gpt-5.4-nano','GPT-5.4 Nano',true]],
 deepseek:[
  ['deepseek-v4-pro','DeepSeek V4 Pro',false],
  ['deepseek-v4.1-flash','DeepSeek V4.1 Flash（腾讯云 TokenHub）',true],
  ['deepseek/deepseek-flash','DeepSeek V4.1 Flash（腾讯云原厂服务）',true],
  ['deepseek-flash','DeepSeek V4.1 Flash',true],
  ['deepseek-v4-flash','DeepSeek V4 Flash',false],
 ],
 glm:[['glm-5','GLM-5',false],['glm-4-plus','GLM-4 Plus',false],['glm-4.6v','GLM-4.6V',true]],
};

export function modelOptions(provider,kind='text',savedId=''){
 const options=(catalogs[provider]||[]).filter(row=>kind!=='vision'||row[2]).map(([id,label])=>({id,label}));
 if(kind==='vision')options.unshift({id:'',label:'不使用（手动补充图片说明）'});
 if(savedId&&!options.some(row=>row.id===savedId))options.push({id:savedId,label:`已保存型号 · ${savedId}`});
 return options;
}
