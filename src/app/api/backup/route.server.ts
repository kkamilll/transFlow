import { parseBackup } from '@/lib/core/backup';
import { getDatabase, mutate } from '@/lib/server/db';
import { keepExistingFiles } from '@/lib/server/files';
import { readJson, route } from '@/lib/server/http';
import { backupNow } from '@/lib/server/scheduler';
import { today } from '@/lib/dates';

const OWNER = { roles: ['owner' as const] };
const MAX_IMPORT = 20 * 1024 * 1024;

/**
 * Company data for download. Accounts and 2FA secrets stay on the server (import ignores them anyway);
 * complete copies are in data/backups.
 */
export const GET = route(async () =>
  new Response(JSON.stringify({ ...(await getDatabase()), users: [], meta: {} }, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="transflow_${today()}.json"`,
      'Cache-Control': 'no-store',
    },
  }), OWNER);

/** Replaces company data with an exported file. Accounts stay; the previous state is copied to data/backups first. */
export const POST = route(async (req) => {
  const imported = await keepExistingFiles(parseBackup(await readJson(req, MAX_IMPORT)));
  const copy = await backupNow('przed-importem');
  await mutate((db) => {
    Object.assign(db, { ...imported, users: db.users, meta: db.meta });
  });
  return { ok: true, copy };
}, OWNER);
