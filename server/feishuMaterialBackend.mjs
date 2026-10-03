const API = 'https://open.feishu.cn/open-apis';

function textCell(value) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(part => part?.text || '').join('');
  return '';
}

export function createFeishuMaterialBackend(config) {
  const required = ['appId', 'appSecret', 'appToken', 'tableId'];
  const missing = required.filter(key => !config[key]);
  if (missing.length) throw new Error(`飞书素材库缺少配置：${missing.join(', ')}`);
  const field = {
    id: config.idField || 'Asset ID',
    metadata: config.metadataField || 'Metadata',
    attachment: config.attachmentField || 'File',
  };
  const sharedWorkspace = config.sharedWorkspace || 'shared-materials';
  let token = '', expiresAt = 0;
  let cachedRecords = null, cachedAt = 0;

  async function accessToken() {
    if (token && Date.now() < expiresAt) return token;
    const response = await fetch(`${API}/auth/v3/tenant_access_token/internal`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ app_id: config.appId, app_secret: config.appSecret }),
      signal: AbortSignal.timeout(15000),
    });
    const body = await response.json();
    if (!response.ok || body.code !== 0 || !body.tenant_access_token) throw new Error(`飞书登录失败：${body.msg || response.status}`);
    token = body.tenant_access_token;
    expiresAt = Date.now() + Math.max(60, (body.expire || 7200) - 300) * 1000;
    return token;
  }

  async function request(method, path, body, binary = false) {
    const response = await fetch(`${API}${path}`, {
      method,
      headers: { Authorization: `Bearer ${await accessToken()}`, ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) },
      body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
    if (binary) {
      if (!response.ok) throw new Error(`飞书文件读取失败：HTTP ${response.status}`);
      return Buffer.from(await response.arrayBuffer());
    }
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.code !== 0) throw new Error(`飞书接口失败：${result.msg || `HTTP ${response.status}`} (${result.code ?? response.status})`);
    return result.data || {};
  }

  const recordsPath = `/bitable/v1/apps/${encodeURIComponent(config.appToken)}/tables/${encodeURIComponent(config.tableId)}/records`;
  async function allRecords(force = false) {
    if (!force && cachedRecords && Date.now() - cachedAt < 30000) return cachedRecords;
    const rows = [];
    let pageToken = '';
    do {
      const query = new URLSearchParams({ page_size: '100' });
      if (pageToken) query.set('page_token', pageToken);
      const data = await request('GET', `${recordsPath}?${query}`);
      rows.push(...(data.items || []));
      pageToken = data.has_more ? data.page_token : '';
      if (data.has_more && !pageToken) throw new Error('飞书记录分页失败：缺少下一页标识。');
    } while (pageToken);
    cachedRecords = rows;
    cachedAt = Date.now();
    return rows;
  }
  const recordAsset = record => {
    try {
      const asset = JSON.parse(textCell(record.fields?.[field.metadata]));
      return asset?.id === textCell(record.fields?.[field.id]) ? asset : null;
    } catch { return null; }
  };
  const scoped = (_workspace) => sharedWorkspace;
  async function findRecord(id, workspace) {
    return (await allRecords()).find(row => {
      const asset = recordAsset(row);
      return asset?.id === id && asset.workspaceId === scoped(workspace);
    });
  }
  const storage = {
    async initialize() { await accessToken(); },
    async save(key, bytes) {
      if (!/^[-a-z0-9_.]+$/i.test(key)) throw new Error('Invalid material storage key');
      if (bytes.length > 20 * 1024 * 1024) throw new Error('飞书附件单次上传不能超过 20 MB。');
      const form = new FormData();
      form.set('file_name', key);
      form.set('parent_type', 'bitable_file');
      form.set('parent_node', config.appToken);
      form.set('size', String(bytes.length));
      form.set('file', new Blob([bytes]), key);
      const data = await request('POST', '/drive/v1/medias/upload_all', form);
      if (!data.file_token) throw new Error('飞书上传未返回文件标识。');
      return `feishu:${data.file_token}`;
    },
    async read(key) {
      if (!/^feishu:[A-Za-z0-9_-]+$/.test(key)) throw new Error('Invalid Feishu material key');
      return request('GET', `/drive/v1/medias/${encodeURIComponent(key.slice(7))}/download`, undefined, true);
    },
    // Feishu manages attachment lifetime through the Bitable record; there is no standalone media-delete API here.
    async remove() {},
    forWorkspace() { return storage; },
  };
  const repository = {
    async initialize() { await accessToken(); },
    async get(id, workspace) { return recordAsset(await findRecord(id, workspace) || {}); },
    async list(workspace) {
      return (await allRecords(true)).map(recordAsset).filter(asset => asset?.workspaceId === scoped(workspace));
    },
    async put(id, workspace, data) {
      const asset = { ...data, id, workspaceId: scoped(workspace) };
      const fileToken = /^feishu:[A-Za-z0-9_-]+$/.test(asset.filename || '') ? asset.filename.slice(7) : null;
      if (!fileToken) throw new Error('飞书素材缺少有效附件。');
      const fields = { [field.id]: id, [field.metadata]: JSON.stringify(asset), [field.attachment]: [{ file_token: fileToken }] };
      const existing = await findRecord(id, workspace);
      if (existing) await request('PUT', `${recordsPath}/${encodeURIComponent(existing.record_id)}`, { fields });
      else await request('POST', recordsPath, { fields });
      cachedRecords = null;
      return asset;
    },
    async remove(id, workspace) {
      const existing = await findRecord(id, workspace);
      if (!existing) return false;
      await request('DELETE', `${recordsPath}/${encodeURIComponent(existing.record_id)}`);
      cachedRecords = null;
      return true;
    },
    async close() {},
  };
  return { storage, repository };
}
