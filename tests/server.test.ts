/// <reference types="vite/client" />
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as f from './helpers';

/** The real API routes on a temporary data directory. */
vi.mock('next/server', async (original) => ({ ...(await original<object>()), connection: async () => {}, after: () => {} }));

const PASSWORD = 'haslo-testowe-1';
const GPS_TOKEN = 'token-gps-do-testow-123456';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'transflow-'));
vi.stubEnv('DATA_DIR', dir);
vi.stubEnv('APP_PASSWORD', PASSWORD);
vi.stubEnv('SESSION_SECRET', 's'.repeat(40));
vi.stubEnv('SEED_DEMO', 'false');
vi.stubEnv('TRUST_PROXY', 'true');
vi.stubEnv('GPS_TOKEN', GPS_TOKEN);
afterAll(async () => {
  (await import('@/lib/server/db')).closeDatabase(); // Windows cannot remove an open file
  fs.rmSync(dir, { recursive: true, force: true });
});

type Fn = (req: NextRequest) => Promise<Response>;
const routes = import.meta.glob<Record<string, Fn>>('../src/app/api/**/route.server.ts');
const api = (name: string) => routes[`../src/app/api/${name}/route.server.ts`]();

let ip = 0;
const freshIp = () => `10.0.0.${++ip}`;
function request(url: string, { method = 'GET', body, cookie = '', headers = {} }: { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string> } = {}) {
  return new NextRequest(`http://localhost${url}`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { cookie, ...headers } });
}
const send = async (name: string, method: string, body?: unknown, cookie = '', query = '') => (await api(name))[method](request(`/api/${name}${query}`, { method, body, cookie }));
const login = async (body: object, from = freshIp()) => (await api('auth/login')).POST(request('/api/auth/login', { method: 'POST', body, headers: { 'x-forwarded-for': from } }));
const cookieOf = (res: Response) => res.headers.get('set-cookie')?.split(';')[0] ?? '';

/** Independent RFC 6238 implementation, so the app isn't checked against itself. */
function totp(secret: string, offset = 0) {
  const bits = [...secret].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeUInt32BE(Math.floor(Date.now() / 30_000) + offset, 4);
  const h = createHmac('sha1', key).update(counter).digest();
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1e6).padStart(6, '0');
}

let admin = '';
beforeAll(async () => void (admin = cookieOf(await login({ login: 'admin', password: PASSWORD }))));

describe('login', () => {
  it('needs the right password and sets an HttpOnly cookie', async () => {
    expect((await login({ login: 'admin', password: 'zle' })).status).toBe(401);
    expect((await login({ login: 'nieznany', password: PASSWORD })).status).toBe(401);
    const ok = await login({ login: 'admin', password: PASSWORD });
    expect(ok.status).toBe(200);
    expect(ok.headers.get('set-cookie')).toMatch(/HttpOnly/i);
  });
  it('rejects missing and forged sessions', async () => {
    expect((await send('data', 'GET')).status).toBe(401);
    expect((await send('data', 'GET', undefined, `${admin}x`)).status).toBe(401);
    expect((await send('data', 'GET', undefined, 'tl_session=admin.0.9999999999.podpis')).status).toBe(401);
    expect((await send('data', 'GET', undefined, admin)).status).toBe(200);
  });
  it('locks after 10 failures and correct logins do not reset the counter', async () => {
    const from = freshIp();
    for (let i = 0; i < 9; i++) await login({ login: 'admin', password: 'zle' }, from);
    expect((await login({ login: 'admin', password: PASSWORD }, from)).status).toBe(200);
    expect((await login({ login: 'admin', password: 'zle' }, from)).status).toBe(401);
    expect((await login({ login: 'admin', password: PASSWORD }, from)).status).toBe(429);
  });
});

describe('accounts', () => {
  const user = { login: 'ewa', name: 'Ewa', role: 'dispatcher', password: 'haslo-ewy-12345' };

  it('creates accounts, limits roles and revokes sessions', async () => {
    const created = await (await send('users', 'POST', user, admin)).json();
    expect(created.passwordHash).toBeUndefined();
    const ewa = cookieOf(await login({ login: 'ewa', password: user.password }));
    expect((await send('data', 'GET', undefined, ewa)).status).toBe(200);
    expect((await send('users', 'POST', { ...user, login: 'inna' }, ewa)).status).toBe(403);
    expect((await send('backup', 'GET', undefined, ewa)).status).toBe(403);

    const changed = await send('account', 'POST', { action: 'password', current: user.password, password: 'nowe-haslo-123' }, ewa);
    expect(changed.status).toBe(200);
    expect((await send('data', 'GET', undefined, ewa)).status).toBe(401); // old session
    const current = cookieOf(changed);
    expect((await send('data', 'GET', undefined, current)).status).toBe(200);
    await send('users', 'PUT', { ...user, password: '', id: created.id, active: false }, admin);
    expect((await send('data', 'GET', undefined, current)).status).toBe(401);
  });

  it('two-step login: enabling, wrong and reused codes', async () => {
    const jan = { login: 'jan', name: 'Jan', role: 'owner', password: 'haslo-jana-12345' };
    await send('users', 'POST', jan, admin);
    const session = cookieOf(await login(jan));
    const { secret } = await (await send('account', 'POST', { action: 'totp-setup' }, session)).json();
    expect((await send('account', 'POST', { action: 'totp-enable', current: jan.password, secret, code: totp(secret) }, session)).status).toBe(200);

    const step1 = await login(jan);
    expect(await step1.json()).toEqual({ twoFactor: true });
    expect(cookieOf(step1)).toBe('');
    expect((await login({ ...jan, code: totp(secret) })).status).toBe(401); // already used to enable
    const next = totp(secret, 1);
    expect((await login({ ...jan, code: next })).status).toBe(200);
    expect((await login({ ...jan, code: next })).status).toBe(401);
  });
});

describe('logout', () => {
  it('ends the session on the server, but only this one', async () => {
    const first = cookieOf(await login({ login: 'admin', password: PASSWORD }));
    const second = cookieOf(await login({ login: 'admin', password: PASSWORD }));
    expect(first).not.toBe(second);
    await send('auth/logout', 'POST', {}, first);
    expect((await send('data', 'GET', undefined, first)).status).toBe(401); // e.g. a copied cookie
    expect((await send('data', 'GET', undefined, second)).status).toBe(200);
    expect((await send('auth/logout', 'POST', {}, 'tl_session=podrobiona')).status).toBe(200);
  });
});

describe('exported backup', () => {
  it('contains company data, but no accounts, password hashes or 2FA secrets', async () => {
    const { getDatabase, mutate } = await import('@/lib/server/db');
    await mutate((db) => void (db.meta.adminTotp = { secret: 'A'.repeat(32), lastStep: 1 }));
    const text = await (await send('backup', 'GET', undefined, admin)).text();
    await mutate((db) => void (db.meta.adminTotp = undefined));
    expect((await getDatabase()).users.length).toBeGreaterThan(0);
    expect(text).not.toMatch(/passwordHash|totpSecret|adminTotp|scrypt/);
    expect((await send('backup', 'POST', JSON.parse(text), admin)).status).toBe(200); // still importable
  });
});

describe('request limits', () => {
  it('refuses invalid and oversized bodies', async () => {
    const { POST } = await api('vehicles');
    const raw = (body: string) => POST(new NextRequest('http://localhost/api/vehicles', { method: 'POST', body, headers: { cookie: admin } }));
    expect((await raw('{')).status).toBe(400);
    expect((await raw(JSON.stringify({ notes: 'x'.repeat(70_000) }))).status).toBe(413);
  });
  it('blocks requests from other sites', async () => {
    const { proxy } = await import('../src/proxy.server');
    const post = (origin?: string) => proxy(request('/api/vehicles', { method: 'POST', body: {}, cookie: admin, headers: { host: 'localhost', ...(origin && { origin }) } })).status;
    expect(post('http://localhost')).toBe(200);
    expect(post('https://zla-strona.example')).toBe(403);
    expect(post('null')).toBe(403);
    expect(post()).toBe(403);
    expect(proxy(request('/')).headers.get('location')).toBe('http://localhost/login');
  });
});

describe('files', () => {
  const upload = async (bytes: Uint8Array<ArrayBuffer>, name: string, cookie = admin) => {
    const form = new FormData();
    form.append('file', new File([bytes], name));
    const encoded = new Response(form);
    const body = await encoded.arrayBuffer();
    return (await api('files')).POST(new NextRequest('http://localhost/api/files', {
      method: 'POST', body, headers: { cookie, 'content-type': encoded.headers.get('content-type')!, 'content-length': String(body.byteLength) },
    }));
  };
  const get = async (name: string, cookie: string) => {
    const { GET } = (await routes['../src/app/api/files/[name]/route.server.ts']()) as unknown as { GET: (r: NextRequest, c: { params: Promise<{ name: string }> }) => Promise<Response> };
    return GET(request(`/api/files/${name}`, { cookie }), { params: Promise.resolve({ name }) });
  };

  it('checks content, not the extension, and who may read it', async () => {
    expect((await upload(new TextEncoder().encode('<script>alert(1)</script>'), 'foto.jpg')).status).toBe(415);
    const res = await upload(new TextEncoder().encode('%PDF-1.7 test'), 'umowa.pdf');
    expect(res.status).toBe(200);
    const { file } = await res.json();
    const read = await get(file, admin);
    expect(read.headers.get('content-disposition')).toContain('attachment');
    expect((await get('..%2Ftransflow_db.json', admin)).status).toBe(404);

    const d = await (await send('drivers', 'POST', f.driver, admin)).json();
    await send('users', 'POST', { login: 'kierowca', name: 'Jan', role: 'driver', driverId: d.id, password: 'haslo-kierowcy-1' }, admin);
    const driver = cookieOf(await login({ login: 'kierowca', password: 'haslo-kierowcy-1' }));
    expect((await get(file, driver)).status).toBe(404);
    expect((await send('vehicles', 'POST', f.vehicle, driver)).status).toBe(403);
  });
});

describe('GPS', () => {
  it('needs a token and ignores older readings', async () => {
    await send('vehicles', 'POST', f.vehicle, admin);
    const gps = async (point: object, token = GPS_TOKEN) =>
      (await api('gps')).POST(request('/api/gps', { method: 'POST', body: { registration: 'wi1000a', lat: 52, lng: 21, ...point }, headers: { authorization: `Bearer ${token}` } }));
    expect((await gps({}, 'zly')).status).toBe(401);
    expect(await (await gps({ at: '2026-01-02T10:00:00Z' })).json()).toEqual({ updated: 1, unknown: [] });
    expect((await (await gps({ at: '2026-01-01T10:00:00Z' })).json()).updated).toBe(0);
    expect((await (await gps({ registration: 'XX' })).json()).unknown).toEqual(['XX']);
    // a tracker's clock may be slightly fast; a date far ahead would block all later readings
    const ahead = (ms: number) => new Date(Date.now() + ms).toISOString();
    expect((await (await gps({ at: ahead(3_600_000) })).json()).updated).toBe(0);
    expect((await (await gps({ at: ahead(20_000) })).json()).updated).toBe(1);
  });
});

describe('database file', () => {
  beforeEach(async () => {
    (await import('@/lib/server/db')).closeDatabase();
    vi.resetModules();
  });
  afterEach(() => {
    vi.stubEnv('DATA_DIR', dir);
    vi.resetModules();
  });
  it('takes over the file saved under the previous app name', async () => {
    const other = fs.mkdtempSync(path.join(os.tmpdir(), 'transflow-old-'));
    fs.writeFileSync(path.join(other, 'translogix_db.json'), JSON.stringify({ vehicles: [{ id: 'stary' }] }));
    vi.stubEnv('DATA_DIR', other);
    const { getDatabase, closeDatabase } = await import('@/lib/server/db');
    expect((await getDatabase()).vehicles.map((v) => v.id)).toEqual(['stary']);
    expect(fs.readdirSync(other).sort()).toEqual(['transflow.db', 'translogix_db.json.imported']);
    closeDatabase();
    expect((await getDatabase()).vehicles.map((v) => v.id)).toEqual(['stary']); // still there after a restart
    closeDatabase();
    fs.rmSync(other, { recursive: true, force: true });
  });
  it('leaves an unreadable old file untouched instead of starting empty', async () => {
    const other = fs.mkdtempSync(path.join(os.tmpdir(), 'transflow-bad-'));
    fs.writeFileSync(path.join(other, 'transflow_db.json'), '{"vehicles": [');
    vi.stubEnv('DATA_DIR', other);
    const { getDatabase } = await import('@/lib/server/db');
    await expect(getDatabase()).rejects.toThrow();
    await expect(getDatabase()).rejects.toThrow();
    expect(fs.readFileSync(path.join(other, 'transflow_db.json'), 'utf-8')).toBe('{"vehicles": [');
    fs.rmSync(other, { recursive: true, force: true });
  });
  it('keeps order, removes deleted records and rolls back a failed change', async () => {
    const other = fs.mkdtempSync(path.join(os.tmpdir(), 'transflow-sql-'));
    vi.stubEnv('DATA_DIR', other);
    const { getDatabase, mutate, closeDatabase } = await import('@/lib/server/db');
    const issue = (id: string) => ({ id, vehicleId: 'v', reportedBy: '', description: '', status: 'open' as const, createdAt: '' });
    const ids = async () => (await getDatabase()).issues.map((i) => i.id);
    await mutate((db) => void db.issues.push(issue('b'), issue('c'), issue('d')));
    await mutate((db) => void db.issues.unshift(issue('a')));
    await mutate((db) => void (db.issues = db.issues.filter((i) => i.id !== 'c')));
    closeDatabase();
    expect(await ids()).toEqual(['a', 'b', 'd']);
    await expect(mutate((db) => {
      db.issues = [];
      throw new Error('stop');
    })).rejects.toThrow('stop');
    expect(await ids()).toEqual(['a', 'b', 'd']);
    closeDatabase();
    fs.rmSync(other, { recursive: true, force: true });
  });
});

describe('import of a backup', () => {
  it('replaces company data, keeps accounts and saves the previous state', async () => {
    const { demoData } = await import('@/lib/demo-data');
    const res = await send('backup', 'POST', { ...demoData(), users: [{ id: 'x', login: 'intruz' }] }, admin);
    expect(res.status).toBe(200);
    const db = await (await import('@/lib/server/db')).getDatabase();
    expect(db.vehicles).toHaveLength(demoData().vehicles.length);
    expect(db.users.map((u) => u.login)).toEqual(expect.arrayContaining(['ewa', 'jan']));
    expect(JSON.stringify(db.users)).not.toContain('intruz');
    expect(fs.readdirSync(path.join(dir, 'backups')).length).toBeGreaterThan(0);
  });
});
