import { mkdir,readFile,unlink,writeFile } from 'node:fs/promises';
import path from 'node:path';
import OSS from 'ali-oss';

export function createLocalMaterialStorage(directory) {
  const resolveKey=key=>{
    if(typeof key!=='string'||!key||key==='.'||key==='..'||path.basename(key)!==key||!/^[-a-z0-9_.]+$/i.test(key))throw new Error('Invalid material storage key');
    return path.join(directory,key);
  };
  return {
    async initialize(){await mkdir(directory,{recursive:true});},
    async save(key,bytes){await mkdir(directory,{recursive:true});await writeFile(resolveKey(key),bytes);return key;},
    async read(key){return readFile(resolveKey(key));},
    async remove(key){await unlink(resolveKey(key));},
  };
}

export function createAliyunMaterialStorage(config) {
  const required = ['region', 'bucket', 'accessKeyId', 'accessKeySecret'];
  const missing = required.filter(key => !config[key]);
  if (missing.length) throw new Error(`阿里云 OSS 缺少配置：${missing.join(', ')}`);
  const client = new OSS({
    region: config.region,
    bucket: config.bucket,
    accessKeyId: config.accessKeyId,
    accessKeySecret: config.accessKeySecret,
    endpoint: config.endpoint || undefined,
    secure: true,
    authorizationV4: true,
  });
  const validateKey = key => {
    if (typeof key !== 'string' || !key || key.startsWith('/') || key.split('/').some(part => !part || part === '.' || part === '..' || !/^[-a-z0-9_.]+$/i.test(part))) {
      throw new Error('Invalid material storage key');
    }
    return key;
  };
  const storage = {
    async initialize() {},
    async save(key, bytes) {
      const safeKey = validateKey(key);
      await client.put(safeKey, bytes, { headers: { 'Content-Type': mimeForKey(safeKey) } });
      return safeKey;
    },
    async read(key) {
      const result = await client.get(validateKey(key));
      return result.content;
    },
    async remove(key) { await client.delete(validateKey(key)); },
    forWorkspace(workspace) {
      const namespace = Buffer.from(String(workspace)).toString('hex');
      return {
        save(key, bytes) { return storage.save(`workspaces/${namespace}/${key}`, bytes); },
        read(key) { return storage.read(key); },
        remove(key) { return storage.remove(key); },
      };
    },
  };
  return storage;
}

function mimeForKey(key) {
  const ext = path.extname(key).toLowerCase();
  return ({ '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })[ext] || 'application/octet-stream';
}
