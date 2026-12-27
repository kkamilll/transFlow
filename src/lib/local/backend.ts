import type { DatabaseData, Role, Session } from '@/types/fleet';
import type { Method } from '../api';
import { parseBackup } from '../core/backup';
import { emptyDb, normalize } from '../core/db';
import { HttpError, fail } from '../core/errors';
import { MAX_FILE_BYTES, STORED_NAME, attachmentFor, detectType, mimeOf } from '../core/files';
import { execute, handlers, type Ctx, type ResourceName } from '../core/handlers';
import { resolveGeo } from '../core/order-geo';
import { visibleData } from '../core/visible';
import { today } from '../dates';
import { demoData } from '../demo-data';
import { clearFiles, getFile, putFile, removeFile } from './files';

/**
 * In-browser replacement for the API, used by the static build. Same rules (core/handlers.ts),
 * data in localStorage, files in IndexedDB. There are no accounts: the role switch only previews
 * what each role would see and is not a security boundary.
 */
const DATA_KEY = 'translogix:data';
const ROLE_KEY = 'translogix:role';

function save(db: DatabaseData) {
  try {
    localStorage.setItem(DATA_KEY, JSON.stringify(db));
  } catch {
    fail(507, 'Brak miejsca w pamięci przeglądarki. Pobierz kopię danych i usuń stare wpisy.');
  }
}

function load(): DatabaseData {
  const raw = localStorage.getItem(DATA_KEY);
  if (raw) {
    try {
      return normalize(JSON.parse(raw));
    } catch {
      localStorage.setItem(`${DATA_KEY}:uszkodzone`, raw); // keep it for recovery instead of overwriting
    }
  }
  const db = normalize(demoData());
  save(db);
  return db;
}

export const getRole = (): Role => {
  const role = localStorage.getItem(ROLE_KEY);
  return role === 'dispatcher' || role === 'driver' ? role : 'owner';
};
export const setRole = (role: Role) => localStorage.setItem(ROLE_KEY, role);

function session(db: DatabaseData): Session {
  const role = getRole();
  if (role !== 'driver') return { id: 'local', name: role === 'owner' ? 'Właściciel' : 'Dyspozytor', role };
  const d = db.drivers.find((x) => x.status === 'active');
  return { id: 'local', name: d ? `${d.firstName} ${d.lastName}` : 'Kierowca', role, driverId: d?.id };
}

// localStorage calls are synchronous, so load → change → save cannot be interleaved with another request
const mutate: Ctx['mutate'] = async (fn) => {
  const db = load();
  const result = fn(db);
  save(db);
  return structuredClone(result);
};

const deleteFiles: Ctx['deleteFiles'] = async (names) => {
  for (const n of names) if (n) await removeFile(n).catch(() => {});
};

export async function localRequest(path: string, method: Method, body?: unknown): Promise<unknown> {
  const url = new URL(path, 'http://local');
  const name = url.pathname.replace(/^\/api\//, '');
  const user = session(load());

  if (name === 'backup' && method === 'POST') {
    if (user.role !== 'owner') fail(403, 'Brak uprawnień');
    const imported = parseBackup(body);
    save({ ...imported, users: [], meta: {} });
    return { ok: true };
  }
  const handler = handlers[name as ResourceName]?.[method];
  if (!handler) throw new HttpError(404, 'Ta funkcja działa tylko w wersji serwerowej');
  const ctx: Ctx = {
    user,
    read: async () => load(),
    mutate,
    deleteFiles,
    resolveGeo,
    clientData: async () => visibleData(load(), user, { features: { email: false, gps: false, backup: false }, twoFactor: false }),
  };
  // the same JSON round trip as over HTTP: drops undefined fields and shared references
  return (await execute(handler, ctx, { body: body === undefined ? undefined : JSON.parse(JSON.stringify(body)), id: url.searchParams.get('id') })) ?? { ok: true };
}

/* ---- data management ---- */

export async function exportBackup() {
  return { blob: new Blob([JSON.stringify(load(), null, 2)], { type: 'application/json' }), name: `translogix_${today()}.json` };
}

export async function resetData(kind: 'demo' | 'empty') {
  save(kind === 'demo' ? normalize(demoData()) : emptyDb());
  await clearFiles().catch(() => {});
  urls.clear();
}

/** Calls back when another tab changes the data. */
export function onExternalChange(fn: () => void) {
  const listener = (e: StorageEvent) => (e.key === DATA_KEY || e.key === ROLE_KEY) && fn();
  window.addEventListener('storage', listener);
  return () => window.removeEventListener('storage', listener);
}

/* ---- files ---- */

const urls = new Map<string, Promise<string>>();

export async function storeUpload(blob: Blob, name: string) {
  if (blob.size === 0) fail(400, 'Plik jest pusty');
  if (blob.size > MAX_FILE_BYTES) fail(413, 'Plik jest za duży (max 10 MB)');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const type = detectType(bytes) ?? fail(415, 'Dozwolone formaty: JPG, PNG, WebP, PDF');
  const stored = `${crypto.randomUUID()}.${type.ext}`;
  await putFile(stored, new Blob([bytes], { type: type.mime })).catch(() => fail(507, 'Przeglądarka nie pozwoliła zapisać pliku'));
  return attachmentFor(stored, name, blob.size);
}

export function fileUrl(name: string): Promise<string> {
  let url = urls.get(name);
  if (!url) {
    url = (async () => {
      const blob = STORED_NAME.test(name) ? await getFile(name) : undefined;
      if (!blob) throw new Error('Plik nie istnieje');
      return URL.createObjectURL(blob.type === mimeOf(name) ? blob : new Blob([blob], { type: mimeOf(name) }));
    })();
    url.catch(() => urls.delete(name));
    urls.set(name, url);
  }
  return url;
}
