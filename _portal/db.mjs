import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import { isAbsolute } from 'node:path';

export const token = () => randomBytes(32).toString('base64url');
export const digest = value => createHash('sha256').update(value).digest('hex');

export function openDb(file) {
  if (!file || !isAbsolute(file)) throw Error('GEOBUSINESS_DB deve indicare un percorso assoluto su un volume persistente.');
  process.umask(0o077);
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=5000;
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS organizations(
      id TEXT PRIMARY KEY, name TEXT NOT NULL, valid_until TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS members(
      id TEXT PRIMARY KEY, org TEXT NOT NULL REFERENCES organizations(id),
      label TEXT NOT NULL, key_hash TEXT UNIQUE NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions(
      hash TEXT PRIMARY KEY, member TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
      expires INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
    CREATE TABLE IF NOT EXISTS studies(
      org TEXT NOT NULL REFERENCES organizations(id), id TEXT NOT NULL,
      revision INTEGER NOT NULL, updated TEXT NOT NULL, data TEXT NOT NULL,
      PRIMARY KEY(org,id)
    );
  `);
  return db;
}
