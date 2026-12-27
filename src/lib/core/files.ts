import type { Attachment } from '@/types/fleet';

export const MAX_FILE_BYTES = 10 * 1024 * 1024;

/** Stored names are always <uuid>.<ext>: nothing user-controlled ever reaches a file path. */
export const STORED_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$/;

const startsWith = (b: Uint8Array, bytes: number[], at = 0) => bytes.every((x, i) => b[at + i] === x);

const TYPES = {
  jpg: { mime: 'image/jpeg', test: (b: Uint8Array) => startsWith(b, [0xff, 0xd8, 0xff]) },
  png: { mime: 'image/png', test: (b: Uint8Array) => startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  webp: { mime: 'image/webp', test: (b: Uint8Array) => startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8) },
  pdf: { mime: 'application/pdf', test: (b: Uint8Array) => startsWith(b, [0x25, 0x50, 0x44, 0x46, 0x2d]) },
} as const;

export type Ext = keyof typeof TYPES;

/** Detects the real type from file content (magic bytes), ignoring the client-sent MIME type. */
export function detectType(buf: Uint8Array): { ext: Ext; mime: string } | null {
  for (const [ext, t] of Object.entries(TYPES) as [Ext, (typeof TYPES)[Ext]][]) {
    if (t.test(buf)) return { ext, mime: t.mime };
  }
  return null;
}

export const mimeOf = (file: string) => TYPES[file.split('.').pop() as Ext]?.mime ?? 'application/octet-stream';

/** Attachment record for an uploaded file, with a cleaned-up display name. */
export const attachmentFor = (file: string, original: string, size: number): Attachment => ({
  id: crypto.randomUUID(),
  name: original.replace(/[^\p{L}\p{N} ._()-]/gu, '_').slice(0, 120) || file.slice(-8),
  file,
  mime: mimeOf(file),
  size,
  uploadedAt: new Date().toISOString(),
});

export type WithFiles = { photo?: string; documents?: Attachment[] };

export const filesOf = (e: WithFiles | undefined) => (e ? [e.photo, ...(e.documents ?? []).map((d) => d.file)] : []);

/**
 * Files referenced before but not after an update, so safe to delete.
 * A field missing from the update means "unchanged" (it is merged from prev).
 */
export function removedFiles(prev: WithFiles | undefined, update: WithFiles) {
  const keep = new Set(filesOf({ photo: update.photo ?? prev?.photo, documents: update.documents ?? prev?.documents }));
  return filesOf(prev).filter((f) => f && !keep.has(f));
}
