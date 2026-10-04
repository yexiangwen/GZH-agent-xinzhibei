CREATE TABLE IF NOT EXISTS studio_materials (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS studio_materials_workspace_updated
  ON studio_materials (workspace_id, updated_at DESC);
