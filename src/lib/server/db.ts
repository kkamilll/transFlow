import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { DatabaseData, User } from '@/types/fleet';
import { emptyDb, normalize } from '../core/db';
import { demoData } from '../demo-data';

export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data'));
const DB_FILE = path.join(DATA_DIR, 'transflow.db');
/** JSON files used by earlier versions, imported on first start. */
const JSON_FILES = ['transflow_db.json', 'translogix_db.json'].map((f) => path.join(DATA_DIR, f));

/** Demo data only when explicitly requested (always on in development). */
const shouldSeed = () => process.env.SEED_DEMO === 'true' || (process.env.NODE_ENV !== 'production' && process.env.SEED_DEMO !== 'false');

/**
 * Every record is one row holding its JSON, validated by the schemas in core/. The business rules
 * work on the whole DatabaseData object, so the same code also runs in the browser-only build.
 * `position` counts from the end of the list: new entries go to the front, and this way the
 * existing rows keep their numbers.
 */
const TABLES = `
  CREATE TABLE IF NOT EXISTS records (
    collection TEXT NOT NULL,
    id TEXT NOT NULL,
    position INTEGER NOT NULL,
    data TEXT NOT NULL,
    PRIMARY KEY (collection, id)
  ) STRICT, WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS singletons (name TEXT PRIMARY KEY, data TEXT NOT NULL) STRICT;
  CREATE TABLE IF NOT EXISTS revoked_sessions (sid TEXT PRIMARY KEY, expires INTEGER NOT NULL) STRICT;
`;

type Collection = { [K in keyof DatabaseData]: DatabaseData[K] extends { id: string }[] ? K : never }[keyof DatabaseData];
const COLLECTIONS: Collection[] = ['vehicles', 'trailers', 'drivers', 'services', 'orders', 'clients', 'costs', 'invoices', 'issues', 'users'];
const SINGLETONS = ['settings', 'meta'] as const;

interface Row { collection: string; id: string; position: number; data: string }
/** What is stored now, to write only the differences. */
interface Stored { records: Map<string, Row>; singletons: Map<string, string> }
const keyOf = (collection: string, id: string) => `${collection}/${id}`;

let connection: DatabaseSync | null = null;

function connect(): DatabaseSync {
  if (connection) return connection;
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  fs.closeSync(fs.openSync(DB_FILE, 'a', 0o600)); // password hashes inside: readable by this user only
  const sql = new DatabaseSync(DB_FILE);
  try {
    sql.exec('PRAGMA busy_timeout = 5000');
    let imported: string | undefined;
    transaction(sql, () => {
      sql.exec(TABLES);
      if (sql.prepare('SELECT 1 FROM singletons LIMIT 1').get()) return; // already initialised
      imported = JSON_FILES.find((f) => fs.existsSync(f));
      // an unreadable file throws here: nothing is saved and the file stays as it was
      const initial = imported ? normalize(JSON.parse(fs.readFileSync(imported, 'utf-8'))) : shouldSeed() ? normalize(demoData()) : emptyDb();
      write(sql, initial, { records: new Map(), singletons: new Map() });
    });
    if (imported) fs.renameSync(imported, `${imported}.imported`);
  } catch (err) {
    sql.close();
    throw err;
  }
  return (connection = sql);
}

/** Closes the file, e.g. before its directory is removed in tests. */
export function closeDatabase() {
  connection?.close();
  connection = null;
}

function transaction<T>(sql: DatabaseSync, fn: () => T): T {
  sql.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    sql.exec('COMMIT');
    return result;
  } catch (err) {
    sql.exec('ROLLBACK');
    throw err;
  }
}

function read(sql: DatabaseSync): { db: DatabaseData; stored: Stored } {
  const stored: Stored = { records: new Map(), singletons: new Map() };
  const parsed: Record<string, unknown> = {};
  for (const c of COLLECTIONS) parsed[c] = [];
  for (const row of sql.prepare('SELECT collection, id, position, data FROM records ORDER BY position DESC').all() as unknown as Row[]) {
    stored.records.set(keyOf(row.collection, row.id), row);
    (parsed[row.collection] as unknown[] | undefined)?.push(JSON.parse(row.data));
  }
  for (const row of sql.prepare('SELECT name, data FROM singletons').all() as { name: string; data: string }[]) {
    stored.singletons.set(row.name, row.data);
    parsed[row.name] = JSON.parse(row.data);
  }
  return { db: normalize(parsed as Partial<DatabaseData>), stored };
}

function write(sql: DatabaseSync, db: DatabaseData, stored: Stored) {
  const save = sql.prepare('INSERT INTO records (collection, id, position, data) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET position = excluded.position, data = excluded.data');
  const remove = sql.prepare('DELETE FROM records WHERE collection = ? AND id = ?');
  const saveSingleton = sql.prepare('INSERT INTO singletons (name, data) VALUES (?, ?) ON CONFLICT DO UPDATE SET data = excluded.data');

  const seen = new Set<string>();
  for (const collection of COLLECTIONS) {
    const list: { id: string }[] = db[collection];
    list.forEach((record, i) => {
      const key = keyOf(collection, record.id);
      if (seen.has(key)) throw new Error(`Duplicate id: ${key}`); // would silently lose a record
      seen.add(key);
      const position = list.length - i;
      const data = JSON.stringify(record);
      const old = stored.records.get(key);
      if (old?.data !== data || old.position !== position) save.run(collection, record.id, position, data);
    });
  }
  for (const [key, row] of stored.records) if (!seen.has(key)) remove.run(row.collection, row.id);
  for (const name of SINGLETONS) {
    const data = JSON.stringify(db[name]);
    if (stored.singletons.get(name) !== data) saveSingleton.run(name, data);
  }
}

export const getDatabase = async (): Promise<DatabaseData> => read(connect()).db;

/** One account, without reading the whole database: needed on every request. */
export function getUser(id: string): User | undefined {
  const row = connect().prepare("SELECT data FROM records WHERE collection = 'users' AND id = ?").get(id) as { data: string } | undefined;
  return row && (JSON.parse(row.data) as User);
}

/** Logged-out sessions are remembered until they would have expired anyway. */
export function revokeSession(sid: string, expires: number) {
  const sql = connect();
  sql.prepare('DELETE FROM revoked_sessions WHERE expires < ?').run(Math.floor(Date.now() / 1000));
  sql.prepare('INSERT OR IGNORE INTO revoked_sessions (sid, expires) VALUES (?, ?)').run(sid, expires);
}

export const isSessionRevoked = (sid: string) => !!connect().prepare('SELECT 1 FROM revoked_sessions WHERE sid = ?').get(sid);

/** Read-modify-write in one transaction; nothing is saved when `fn` throws. Its result is passed through. */
export async function mutate<T>(fn: (db: DatabaseData) => T): Promise<T> {
  const sql = connect();
  return transaction(sql, () => {
    const { db, stored } = read(sql);
    const result = fn(db);
    write(sql, db, stored);
    return result;
  });
}
