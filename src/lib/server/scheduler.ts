import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR, DB_FILE, getDatabase, mutate } from './db';
import { mailEnabled } from './mailer';
import { today as todayIso } from '../dates';
import { sendDigest } from './reminders';

const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const BACKUP_FILE = /^(?:transflow|translogix)_\d{4}-\d{2}-\d{2}\.json$/;
const keep = () => Math.max(1, Number(process.env.BACKUP_KEEP) || 14);

/** Copy of the database file. Daily copies are rotated (BACKUP_KEEP); labelled ones stay until deleted by hand. */
export async function backupNow(label?: string) {
  await getDatabase(); // waits for pending writes, creates the file if missing
  await fs.mkdir(BACKUP_DIR, { recursive: true });
  const name = label ? `transflow_${label}_${Date.now()}.json` : `transflow_${todayIso()}.json`;
  await fs.copyFile(DB_FILE, path.join(BACKUP_DIR, name));
  const old = (await fs.readdir(BACKUP_DIR)).filter((f) => BACKUP_FILE.test(f)).sort((a, b) => b.slice(-15).localeCompare(a.slice(-15))).slice(keep());
  await Promise.all(old.map((f) => fs.unlink(path.join(BACKUP_DIR, f)).catch(() => {})));
  return name;
}

async function tick() {
  const today = todayIso();
  const db = await getDatabase();

  if (process.env.BACKUP !== 'off' && db.meta.lastBackup !== today) {
    try {
      await backupNow();
      await mutate((d) => void (d.meta.lastBackup = today));
    } catch (err) {
      console.error('[backup] failed', err);
    }
  }

  // reminders once a day, from 7:00 local time
  if (mailEnabled() && new Date().getHours() >= 7 && db.meta.lastReminder !== today) {
    try {
      await sendDigest(db);
      await mutate((d) => void (d.meta.lastReminder = today));
    } catch (err) {
      console.error('[reminders] failed', err); // retried on the next tick
    }
  }
}

let started = false;

export function startScheduler() {
  if (started) return;
  started = true;
  setTimeout(() => void tick(), 15_000); // shortly after start-up
  setInterval(() => void tick(), 30 * 60 * 1000).unref();
}
