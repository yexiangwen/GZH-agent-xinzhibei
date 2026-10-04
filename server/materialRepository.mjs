import { Pool } from 'pg';

export function createSqliteMaterialRepository(store) {
  return {
    async get(id, workspace) { return store.get('material', id, workspace); },
    async list(workspace) { return store.list('material', workspace); },
    async put(id, workspace, data) { return store.put('material', id, workspace, data); },
    async remove(id, workspace) { return store.remove('material', id, workspace); },
    async close() {},
  };
}

export function createPostgresMaterialRepository(connectionString, options = {}) {
  if (!connectionString) throw new Error('MATERIAL_BACKEND=aliyun requires MATERIAL_DATABASE_URL');
  const pool = new Pool({ connectionString, ssl: options.ssl ? { rejectUnauthorized: true } : undefined, max: 5, connectionTimeoutMillis: 10000 });
  return {
    async initialize() {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS studio_materials (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL,
          data JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS studio_materials_workspace_updated
          ON studio_materials (workspace_id, updated_at DESC);
      `);
    },
    async get(id, workspace) {
      const { rows } = await pool.query('SELECT data FROM studio_materials WHERE id = $1 AND workspace_id = $2', [id, workspace]);
      return rows[0]?.data || null;
    },
    async list(workspace) {
      const { rows } = await pool.query('SELECT data FROM studio_materials WHERE workspace_id = $1 ORDER BY updated_at DESC', [workspace]);
      return rows.map(row => row.data);
    },
    async put(id, workspace, data) {
      const { rows } = await pool.query(`
        INSERT INTO studio_materials (id, workspace_id, data, updated_at)
        VALUES ($1, $2, $3::jsonb, NOW())
        ON CONFLICT (id) DO UPDATE
          SET data = EXCLUDED.data, updated_at = NOW()
          WHERE studio_materials.workspace_id = EXCLUDED.workspace_id
        RETURNING data
      `, [id, workspace, JSON.stringify({ ...data, id })]);
      if (!rows[0]) throw new Error('Workspace mismatch');
      return rows[0].data;
    },
    async remove(id, workspace) {
      const { rowCount } = await pool.query('DELETE FROM studio_materials WHERE id = $1 AND workspace_id = $2', [id, workspace]);
      return rowCount > 0;
    },
    async close() { await pool.end(); },
  };
}
