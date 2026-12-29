import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { DatabaseData } from '@/types/fleet';
import { STORED_NAME, filesOf, type Ext, type WithFiles } from '../core/files';
import { DATA_DIR, getDatabase } from './db';

export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

const recentUploads = new Map<string, { userId: string; expiresAt: number }>();

/** Remember who uploaded a file so its preview works before the parent record is saved. */
export function rememberUpload(name: string, userId: string) {
  const now = Date.now();
  if (recentUploads.size > 2000) for (const [k, v] of recentUploads) if (v.expiresAt < now) recentUploads.delete(k);
  recentUploads.set(name, { userId, expiresAt: now + 24 * 60 * 60 * 1000 });
}

export function isRecentUploadBy(name: string, userId: string): boolean {
  const entry = recentUploads.get(name);
  if (!entry) return false;
  if (entry.expiresAt < Date.now()) {
    recentUploads.delete(name);
    return false;
  }
  return entry.userId === userId;
}

export async function storeFile(buf: Buffer, ext: Ext): Promise<string> {
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  const name = `${randomUUID()}.${ext}`;
  await fs.writeFile(path.join(UPLOAD_DIR, name), buf, { flag: 'wx', mode: 0o600 });
  return name;
}

export async function readStoredFile(name: string): Promise<Buffer | null> {
  if (!STORED_NAME.test(name)) return null;
  try {
    return await fs.readFile(path.join(UPLOAD_DIR, name));
  } catch {
    return null;
  }
}

export async function deleteStoredFiles(names: (string | undefined)[]) {
  await Promise.all(
    names.filter((n): n is string => !!n && STORED_NAME.test(n)).map((n) => fs.unlink(path.join(UPLOAD_DIR, n)).catch(() => {})),
  );
}

/** Drops references to files this server doesn't have (backups contain records, not the files themselves). */
export async function keepExistingFiles(db: DatabaseData): Promise<DatabaseData> {
  const stored = new Set(await fs.readdir(UPLOAD_DIR).catch(() => [] as string[]));
  for (const e of [db.vehicles, db.trailers, db.drivers, db.orders, db.issues].flat() as WithFiles[]) {
    if (e.photo && !stored.has(e.photo)) e.photo = undefined;
    if (e.documents) e.documents = e.documents.filter((d) => stored.has(d.file));
  }
  return db;
}

let lastSweep = 0;

/**
 * Deletes uploads not referenced anywhere and older than 24h (e.g. form cancelled after upload).
 * Runs at most once per hour.
 */
export async function sweepOrphans() {
  if (Date.now() - lastSweep < 60 * 60 * 1000) return;
  lastSweep = Date.now();
  try {
    const db = await getDatabase();
    const used = new Set([db.vehicles, db.trailers, db.drivers, db.orders, db.issues].flat().flatMap((e) => filesOf(e as WithFiles)));
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    for (const name of await fs.readdir(UPLOAD_DIR)) {
      if (!STORED_NAME.test(name) || used.has(name)) continue;
      const { mtimeMs } = await fs.stat(path.join(UPLOAD_DIR, name));
      if (mtimeMs < cutoff) await fs.unlink(path.join(UPLOAD_DIR, name)).catch(() => {});
    }
  } catch (err) {
    console.error('[files] sweep failed', err);
  }
}
