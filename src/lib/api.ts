import type { Attachment } from '@/types/fleet';
import { LOCAL_MODE } from './runtime';

export type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

const local = () => import('./local/backend');

async function parse<T>(res: Response): Promise<T> {
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'Nie udało się zapisać zmian');
  return json as T;
}

/**
 * JSON request to the API (or to the in-browser backend). Throws a readable error and
 * sends the user to /login when the session expired.
 */
export async function api<T = unknown>(path: string, method: Method = 'GET', body?: unknown): Promise<T> {
  if (LOCAL_MODE) return (await local()).localRequest(path, method, body) as Promise<T>;
  const res = await fetch(path, {
    method,
    cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && !path.startsWith('/api/auth/')) {
    // full reload on purpose: clears client state after the session expired
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = '/login';
  }
  return parse<T>(res);
}

export async function uploadBlob(blob: Blob, name: string): Promise<Attachment> {
  if (LOCAL_MODE) return (await local()).storeUpload(blob, name);
  const body = new FormData();
  body.append('file', blob, name);
  return parse<Attachment>(await fetch('/api/files', { method: 'POST', body }));
}

/** Address of a stored file: an API route, or a blob URL for files kept in the browser. */
export async function resolveFileUrl(file: string): Promise<string> {
  return LOCAL_MODE ? (await local()).fileUrl(file) : `/api/files/${encodeURIComponent(file)}`;
}

export async function downloadBackup() {
  const a = document.createElement('a');
  a.download = '';
  if (LOCAL_MODE) {
    const { blob, name } = await (await local()).exportBackup();
    a.href = URL.createObjectURL(blob);
    a.download = name;
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  } else {
    a.href = '/api/backup';
  }
  a.click();
}

export async function restoreBackup(file: File) {
  let json: unknown;
  try {
    json = JSON.parse(await file.text());
  } catch {
    throw new Error('Ten plik nie jest kopią danych (oczekiwano pliku JSON)');
  }
  await api('/api/backup', 'POST', json);
}
