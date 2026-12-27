import { NextResponse, connection, type NextRequest } from 'next/server';
import { unstable_rethrow } from 'next/navigation';
import type { z } from 'zod';
import type { Role, Session } from '@/types/fleet';
import { HttpError, fail } from '../core/errors';
import { execute, handlers, type Ctx, type Method, type ResourceName } from '../core/handlers';
import { resolveGeo } from '../core/order-geo';
import { firstIssue } from '../core/schemas';
import { getDatabase, mutate } from './db';
import { deleteStoredFiles } from './files';
import { getSession } from './session';
import { clientDataFor } from './visible';

type RouteFn = (req: NextRequest, user: Session) => Promise<unknown> | unknown;

const STAFF: Role[] = ['owner', 'dispatcher'];

/**
 * Wraps a route handler: requires a valid session with one of `roles` (default: owner + dispatcher;
 * drivers must be allowed explicitly), converts thrown HttpErrors to JSON and hides internal errors.
 */
export function route(handler: RouteFn, opts: { public?: boolean; roles?: readonly Role[] } = {}) {
  return async (req: NextRequest) => {
    try {
      await connection(); // API is always dynamic, never prerendered or cached
      let user: Session = { id: 'anonymous', name: '', role: 'driver' };
      if (!opts.public) {
        const session = await getSession(req);
        if (!session) fail(401, 'Sesja wygasła. Zaloguj się ponownie.');
        if (!(opts.roles ?? STAFF).includes(session.role)) fail(403, 'Brak uprawnień');
        user = session;
      }
      const result = await handler(req, user);
      return result instanceof Response ? result : NextResponse.json(result ?? { ok: true });
    } catch (err) {
      unstable_rethrow(err); // let Next.js internal control-flow errors through
      if (err instanceof HttpError) return NextResponse.json({ error: err.message }, { status: err.status });
      console.error('[api]', req.method, req.nextUrl.pathname, err);
      return NextResponse.json({ error: 'Błąd serwera' }, { status: 500 });
    }
  };
}

const MAX_BODY = 64 * 1024;

/** Reads a JSON body, giving up as soon as it exceeds the limit. */
export async function readJson(req: NextRequest, max = MAX_BODY): Promise<unknown> {
  const tooLarge = () => fail(413, 'Zbyt duże żądanie');
  if (Number(req.headers.get('content-length')) > max) tooLarge();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  for (let r = await reader?.read(); r && !r.done; r = await reader?.read()) {
    const chunk = r.value;
    size += chunk.byteLength;
    if (size > max) tooLarge();
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf-8'));
  } catch {
    return fail(400, 'Nieprawidłowy JSON');
  }
}

/** Parse and validate a JSON body. */
export async function body<S extends z.ZodType>(req: NextRequest, schema: S): Promise<z.infer<S>> {
  const parsed = schema.safeParse(await readJson(req));
  if (!parsed.success) fail(400, firstIssue(parsed.error));
  return parsed.data;
}

export function idParam(req: NextRequest): string {
  const id = req.nextUrl.searchParams.get('id');
  if (!id || id.length > 64) fail(400, 'Brak identyfikatora');
  return id;
}

/** Exposes one of the shared handlers (src/lib/core/handlers.ts) as a Next.js route. */
export function resource(name: ResourceName, method: Method) {
  const handler = handlers[name][method];
  if (!handler) throw new Error(`No handler for ${method} ${name}`);
  return route(async (req, user) => {
    const ctx: Ctx = {
      user,
      read: getDatabase,
      mutate,
      deleteFiles: deleteStoredFiles,
      resolveGeo,
      clientData: async () => clientDataFor(await getDatabase(), user),
    };
    return execute(handler, ctx, { body: handler.schema ? await readJson(req) : undefined, id: req.nextUrl.searchParams.get('id') });
  }, { roles: handler.roles });
}
