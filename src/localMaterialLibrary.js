const DB_NAME = 'studio-local-materials';
const DB_VERSION = 1;
const STORE_NAME = 'settings';
const HANDLE_KEY = 'directoryHandle';
const SUMMARY_KEY = 'scanSummary';
const supportedExtensions = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const folderUploadExtensions = new Set([...supportedExtensions, '.txt', '.md', '.pdf', '.docx']);
const maxFileSize = 20 * 1024 * 1024;
const registrationCache = new Map();

export const localLibrarySupported = () => Boolean(
  globalThis.isSecureContext &&
  globalThis.indexedDB &&
  typeof globalThis.showDirectoryPicker === 'function',
);

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(new Error('浏览器无法保存本地素材库设置。'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('无法读取本地素材库设置。'));
  });
}

async function withStore(mode, operation) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode);
    const request = operation(tx.objectStore(STORE_NAME));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('无法保存本地素材库设置。'));
    tx.oncomplete = () => db.close();
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('无法保存本地素材库设置。'));
    };
  });
}

const workspaceKey = (prefix, workspace) => {
  if (typeof workspace !== 'string' || !workspace.trim()) throw new Error('请先登录工作空间。');
  return `${prefix}:${workspace}`;
};
const readRegistration = workspace => withStore('readonly', store => store.get(workspaceKey(HANDLE_KEY, workspace)));
const saveRegistration = (workspace, registration) => withStore('readwrite', store => store.put(registration, workspaceKey(HANDLE_KEY, workspace)));

export async function getMaterialDirectorySummary(workspace) {
  return (await withStore('readonly', store => store.get(workspaceKey(SUMMARY_KEY, workspace)))) || null;
}

export function saveMaterialDirectorySummary(workspace, summary) {
  return withStore('readwrite', store => store.put(summary, workspaceKey(SUMMARY_KEY, workspace)));
}

export async function registerMaterialDirectory(workspace) {
  if (!localLibrarySupported()) throw new Error('当前浏览器不支持自动扫描文件夹，请改用手动上传。');
  const handle = await showDirectoryPicker({ id: 'studio-material-library', mode: 'read' });
  const registration = { handle, sourceId: crypto.randomUUID() };
  registrationCache.set(workspace, registration);
  await saveRegistration(workspace, registration);
  return { name: handle.name || '本地素材文件夹' };
}

export async function getMaterialDirectoryStatus(workspace) {
  if (!localLibrarySupported()) return 'unsupported';
  const registration = await readRegistration(workspace);
  if (!registration?.handle) return 'unregistered';
  registrationCache.set(workspace, registration);
  try {
    return await registration.handle.queryPermission({ mode: 'read' }) === 'granted' ? 'granted' : 'needs-permission';
  } catch {
    return 'needs-permission';
  }
}

export async function getRegisteredDirectoryName(workspace) {
  const registration = await readRegistration(workspace);
  if (registration) registrationCache.set(workspace, registration);
  return registration?.handle?.name || '';
}

export async function requestMaterialDirectoryPermission(workspace) {
  const registration = registrationCache.get(workspace) || await readRegistration(workspace);
  if (registration) registrationCache.set(workspace, registration);
  const { handle } = registration || {};
  if (!handle) return false;
  try {
    return await handle.requestPermission({ mode: 'read' }) === 'granted';
  } catch {
    return false;
  }
}

async function sha256(value) {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : await value.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function extensionOf(name) {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot).toLowerCase();
}

export async function collectDirectoryMaterials(handle) {
  const files = [];
  let skipped = 0;
  async function visit(directory, parents) {
    for await (const [name, entry] of directory.entries()) {
      const parts = [...parents, name];
      if (entry.kind === 'directory') {
        await visit(entry, parts);
      } else if (entry.kind === 'file' && folderUploadExtensions.has(extensionOf(name))) {
        files.push({ file: await entry.getFile(), relativePath: parts.join('/') });
      } else {
        skipped++;
      }
    }
  }
  await visit(handle, [handle.name]);
  return { files, skipped };
}

export async function scanMaterialDirectory(workspace, onFile, shouldCancel = () => false) {
  const registration = registrationCache.get(workspace) || await readRegistration(workspace);
  if (registration) registrationCache.set(workspace, registration);
  const handle = registration?.handle;
  if (!handle) throw new Error('请先设置本地素材库文件夹。');
  if (await handle.queryPermission({ mode: 'read' }) !== 'granted') {
    const error = new Error('本地素材库需要重新授权后才能扫描。');
    error.code = 'permission_required';
    throw error;
  }

  let total = 0;
  let skipped = 0;
  let cancelled = false;
  const errors = [];
  async function visit(directory, parents = []) {
    if (cancelled) return;
    let entries;
    try {
      entries = directory.entries();
    } catch (error) {
      errors.push({ name: parents.at(-1) || directory.name, message: error.message || '无法读取文件夹。' });
      return;
    }
    try {
      for await (const [name, entry] of entries) {
        if (shouldCancel()) {cancelled = true;return;}
        const parts = [...parents, name];
        if (entry.kind === 'directory') {
          await visit(entry, parts);
          continue;
        }
        if (entry.kind !== 'file' || !supportedExtensions.has(extensionOf(name))) {
          skipped++;
          continue;
        }
        total++;
        try {
          const file = await entry.getFile();
          if (file.size > maxFileSize) {
            errors.push({ name, message: '文件超过 20 MB，已跳过。' });
            continue;
          }
          const sourceKey = await sha256(`${registration.sourceId}/${parts.join('/')}`);
          const contentHash = await sha256(file);
          await onFile({ file, sourceKey, contentHash, relativePath: [handle.name, ...parts].join('/') });
        } catch (error) {
          errors.push({ name, message: error.message || '文件读取或同步失败。' });
        }
      }
    } catch (error) {
      errors.push({ name: parents.at(-1) || directory.name, message: error.message || '无法读取文件夹。' });
    }
  }
  await visit(handle);
  return { total, skipped, errors, cancelled };
}
