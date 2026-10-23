import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { AppError } from './domain.mjs';

export function createMaterialLibraries(store, clock = Date.now) {
  const db = store.db;
  db.exec(`CREATE TABLE IF NOT EXISTS material_libraries (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, owner_email TEXT NOT NULL, created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS material_library_members (
    library_id TEXT NOT NULL, email TEXT NOT NULL, role TEXT NOT NULL, joined_at INTEGER NOT NULL,
    PRIMARY KEY (library_id, email)
  );
  CREATE TABLE IF NOT EXISTS material_library_invites (
    code_hash TEXT PRIMARY KEY, library_id TEXT NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS material_library_selection (
    email TEXT PRIMARY KEY, library_id TEXT NOT NULL
  );`);
  const ensurePersonal = user => {
    if (!user || user.email === 'demo@local.invalid') return;
    const name = `${user.email.split('@')[0]}的素材库`;
    db.prepare('INSERT OR IGNORE INTO material_libraries VALUES(?,?,?,?)').run(user.workspace, name, user.email, clock());
    db.prepare('INSERT OR IGNORE INTO material_library_members VALUES(?,?,?,?)').run(user.workspace, user.email, 'owner', clock());
  };
  for (const user of db.prepare('SELECT email,workspace FROM users').all()) ensurePersonal(user);
  const member = (email, id) => db.prepare('SELECT role FROM material_library_members WHERE email=? AND library_id=?').get(email, id);
  const active = user => {
    if (user.email === 'demo@local.invalid') return user.workspace;
    ensurePersonal(user);
    const selected = db.prepare('SELECT library_id FROM material_library_selection WHERE email=?').get(user.email)?.library_id;
    return selected && member(user.email, selected) ? selected : user.workspace;
  };
  const list = user => {
    if (user.email === 'demo@local.invalid') return { activeId: user.workspace, libraries: [{ id: user.workspace, name: '共享演示空间', role: 'owner' }] };
    ensurePersonal(user);
    const libraries = db.prepare(`SELECT l.id,l.name,m.role FROM material_libraries l
      JOIN material_library_members m ON m.library_id=l.id WHERE m.email=? ORDER BY l.created_at,l.id`).all(user.email);
    return { activeId: active(user), libraries };
  };
  const requireAccount = user => { if (user.email === 'demo@local.invalid') throw new AppError('请先使用邮箱登录。', 403); };
  const choose = (user, id) => {
    requireAccount(user);
    if (!member(user.email, id)) throw new AppError('你尚未加入这个素材库。', 403);
    db.prepare('INSERT INTO material_library_selection VALUES(?,?) ON CONFLICT(email) DO UPDATE SET library_id=excluded.library_id').run(user.email, id);
    return list(user);
  };
  return {
    active, list, member: (email, id) => Boolean(member(email, id)),
    isOwner: (email, id) => member(email, id)?.role === 'owner',
    ownerWorkspace(id) { const email = db.prepare('SELECT owner_email FROM material_libraries WHERE id=?').get(id)?.owner_email; return email ? db.prepare('SELECT workspace FROM users WHERE email=?').get(email)?.workspace || id : id; },
    create(user, input) {
      requireAccount(user);
      const name = String(input || '').trim().slice(0, 60);
      if (!name) throw new AppError('请填写素材库名称。');
      const id = randomUUID(), now = clock();
      db.prepare('INSERT INTO material_libraries VALUES(?,?,?,?)').run(id, name, user.email, now);
      db.prepare('INSERT INTO material_library_members VALUES(?,?,?,?)').run(id, user.email, 'owner', now);
      return choose(user, id);
    },
    choose,
    invite(user, id) {
      requireAccount(user);
      if (member(user.email, id)?.role !== 'owner') throw new AppError('只有素材库创建者能生成邀请码。', 403);
      const code = randomBytes(12).toString('base64url');
      const codeHash = createHash('sha256').update(code).digest('hex');
      const expiresAt = clock() + 24 * 60 * 60 * 1000;
      db.prepare('INSERT INTO material_library_invites VALUES(?,?,?,NULL)').run(codeHash, id, expiresAt);
      return { code, expiresAt: new Date(expiresAt).toISOString() };
    },
    join(user, input) {
      requireAccount(user);
      const code = String(input || '').trim();
      if (!/^[A-Za-z0-9_-]{16}$/.test(code)) throw new AppError('邀请码无效或已过期。', 400);
      const hash = createHash('sha256').update(code).digest('hex');
      const now = clock();
      const result = db.prepare('UPDATE material_library_invites SET used_at=? WHERE code_hash=? AND used_at IS NULL AND expires_at>?').run(now, hash, now);
      if (!result.changes) throw new AppError('邀请码无效或已使用。', 400);
      const id = db.prepare('SELECT library_id FROM material_library_invites WHERE code_hash=?').get(hash).library_id;
      db.prepare('INSERT OR IGNORE INTO material_library_members VALUES(?,?,?,?)').run(id, user.email, 'member', now);
      return choose(user, id);
    },
  };
}
