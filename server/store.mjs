import { DatabaseSync } from 'node:sqlite';
export function createStore(path) {
  const db=new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS records(kind TEXT NOT NULL,id TEXT NOT NULL,workspace TEXT NOT NULL,data TEXT NOT NULL,updated INTEGER NOT NULL,PRIMARY KEY(kind,id));
    CREATE INDEX IF NOT EXISTS record_workspace ON records(kind,workspace,updated);
    CREATE TABLE IF NOT EXISTS otp(email TEXT PRIMARY KEY,hash TEXT NOT NULL,expires INTEGER NOT NULL,attempts INTEGER NOT NULL,sent INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,email TEXT NOT NULL,workspace TEXT NOT NULL,expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS users(email TEXT PRIMARY KEY,workspace TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS limits(key TEXT PRIMARY KEY,count INTEGER NOT NULL,expires INTEGER NOT NULL);`);
  const get=db.prepare('SELECT data FROM records WHERE kind=? AND id=? AND workspace=?');
  return {
    db,
    get(kind,id,workspace){const row=get.get(kind,id,workspace);return row?JSON.parse(row.data):null;},
    list(kind,workspace){return db.prepare('SELECT data FROM records WHERE kind=? AND workspace=? ORDER BY updated DESC').all(kind,workspace).map(r=>JSON.parse(r.data));},
    put(kind,id,workspace,data){
      const existing=db.prepare('SELECT workspace FROM records WHERE kind=? AND id=?').get(kind,id);
      if(existing&&existing.workspace!==workspace)throw new Error('Workspace mismatch');
      db.prepare('INSERT INTO records VALUES(?,?,?,?,?) ON CONFLICT(kind,id) DO UPDATE SET data=excluded.data,updated=excluded.updated').run(kind,id,workspace,JSON.stringify({...data,id}),Date.now());
      return {...data,id};
    },
    remove(kind,id,workspace){return db.prepare('DELETE FROM records WHERE kind=? AND id=? AND workspace=?').run(kind,id,workspace).changes>0;},
    close(){db.close();},
  };
}
