import { z } from 'zod';
import type { DatabaseData } from '@/types/fleet';
import { emptyDb, normalize } from './db';
import { fail } from './errors';
import { backupSchema, firstIssue } from './schemas';

/**
 * Validates an exported backup and returns clean data. Accounts and internal state (`users`, `meta`)
 * are never imported: a crafted file must not be able to add an account or switch off 2FA.
 */
export function parseBackup(json: unknown): DatabaseData {
  if (!json || typeof json !== 'object' || !Array.isArray((json as DatabaseData).vehicles)) fail(400, 'To nie jest kopia danych TransLogix');
  const parsed = backupSchema.safeParse(json);
  if (!parsed.success) fail(400, `Nieprawidłowa kopia (${z.core.toDotPath(parsed.error.issues[0].path)}): ${firstIssue(parsed.error)}`);
  return normalize({ ...emptyDb(), ...(parsed.data as Partial<DatabaseData>) });
}
