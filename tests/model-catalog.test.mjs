import test from 'node:test';
import assert from 'node:assert/strict';
import { modelOptions } from '../src/model-catalog.mjs';

test('DeepSeek selections submit actual model IDs rather than family names',()=>{
 const ids=modelOptions('deepseek','text').map(row=>row.id);
 assert.ok(ids.includes('deepseek-v4-pro'));
 assert.ok(ids.includes('deepseek-v4-flash'));
 assert.ok(!ids.includes('deepseek-v4'));
 assert.ok(!ids.includes('gpt-5.4'));
});
test('saved proxy models survive selection and are not duplicated',()=>{
 assert.deepEqual(modelOptions('openai','text','proxy-model').at(-1),{id:'proxy-model',label:'已保存型号 · proxy-model'});
 assert.equal(modelOptions('openai','text','gpt-5.4').filter(row=>row.id==='gpt-5.4').length,1);
 assert.equal(modelOptions('deepseek','vision','proxy-vision').at(-1).id,'proxy-vision');
});
test('vision selections exclude text-only presets and allow no vision model',()=>{
 assert.equal(modelOptions('glm','vision')[0].id,'');
 assert.ok(!modelOptions('glm','vision').some(row=>row.id==='glm-5'));
 assert.ok(modelOptions('anthropic','vision').some(row=>row.id==='claude-sonnet-5-5'));
});

test('Tencent TokenHub DeepSeek V4.1 Flash uses the API ID granted to its key',()=>{
 assert.ok(modelOptions('deepseek','vision').some(row=>row.id==='deepseek-v4.1-flash'));
});
