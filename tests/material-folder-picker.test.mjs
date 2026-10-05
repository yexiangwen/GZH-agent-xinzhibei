import test from 'node:test';
import assert from 'node:assert/strict';
import * as localLibrary from '../src/localMaterialLibrary.js';

function directory(name, children) {
 return {
  kind:'directory',
  name,
  async *entries() { for(const child of children)yield [child.name,child]; },
 };
}

function file(name) {
 return {kind:'file',name,async getFile(){return {name,size:12};}};
}

test('one-time folder picker collects nested images and documents with their folder names',async()=>{
 assert.equal(typeof localLibrary.collectDirectoryMaterials,'function');
 const root=directory('青志协',[directory('体育节',[file('a.jpg'),file('说明.pdf'),file('活动.docx'),file('笔记.txt'),file('介绍.md'),file('旧表.xls')]),file('封面.PNG')]);
 const result=await localLibrary.collectDirectoryMaterials(root);
 assert.deepEqual(result.files.map(item=>item.relativePath),['青志协/体育节/a.jpg','青志协/体育节/说明.pdf','青志协/体育节/活动.docx','青志协/体育节/笔记.txt','青志协/体育节/介绍.md','青志协/封面.PNG']);
 assert.equal(result.skipped,1);
});
