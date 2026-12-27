import { fail } from '@/lib/core/errors';
import { attachmentFor, detectType, MAX_FILE_BYTES } from '@/lib/core/files';
import { rememberUpload, storeFile, sweepOrphans } from '@/lib/server/files';
import { route } from '@/lib/server/http';

/** Per-user upload cap — one account (e.g. a lost driver phone) can't fill the disk. */
const UPLOADS_PER_HOUR = 100;
const uploads = new Map<string, { count: number; resetAt: number }>();

function uploadAllowed(userId: string) {
  const now = Date.now();
  const entry = uploads.get(userId);
  if (!entry || entry.resetAt < now) {
    if (uploads.size > 1000) for (const [k, v] of uploads) if (v.resetAt < now) uploads.delete(k);
    uploads.set(userId, { count: 1, resetAt: now + 60 * 60 * 1000 });
    return true;
  }
  return ++entry.count <= UPLOADS_PER_HOUR;
}

/** Upload a photo (JPG/PNG/WebP) or document (PDF). Type is verified from file content. */
export const POST = route(async (req, user) => {
  if (!uploadAllowed(user.id)) fail(429, 'Zbyt wiele plików w krótkim czasie. Spróbuj za godzinę.');
  const header = req.headers.get('content-length');
  if (!header) fail(411, 'Brak nagłówka Content-Length');
  if (Number(header) > MAX_FILE_BYTES + 64 * 1024) fail(413, 'Plik jest za duży (max 10 MB)');

  const form = await req.formData().catch(() => fail(400, 'Nieprawidłowe dane formularza'));
  const file = form.get('file');
  if (!(file instanceof File)) fail(400, 'Brak pliku');
  if (file.size === 0) fail(400, 'Plik jest pusty');
  if (file.size > MAX_FILE_BYTES) fail(413, 'Plik jest za duży (max 10 MB)');

  const buf = Buffer.from(await file.arrayBuffer());
  const type = detectType(buf);
  if (!type) fail(415, 'Dozwolone formaty: JPG, PNG, WebP, PDF');

  const stored = await storeFile(buf, type.ext);
  rememberUpload(stored, user.id);
  void sweepOrphans(); // occasional cleanup of abandoned uploads
  return attachmentFor(stored, file.name, buf.length);
}, { roles: ['owner', 'dispatcher', 'driver'] });
