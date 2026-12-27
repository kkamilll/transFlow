import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClientData } from '@/types/fleet';
import { exportBackup, getRole, localRequest, resetData, setRole } from '@/lib/local/backend';
import * as f from './helpers';

/** Browser-only version: data in localStorage. */
const store = new Map<string, string>();
let full = false;
beforeEach(() => {
  store.clear();
  full = false;
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (full) throw new DOMException('quota', 'QuotaExceededError');
      store.set(k, v);
    },
  });
});
const data = () => localRequest('/api/data', 'GET') as Promise<ClientData>;

describe('browser storage', () => {
  it('starts with demo data and keeps changes', async () => {
    const before = await data();
    expect(before.vehicles.length).toBeGreaterThan(0);
    await localRequest('/api/vehicles', 'POST', f.vehicle);
    expect((await data()).vehicles).toHaveLength(before.vehicles.length + 1);
    const v = (await data()).vehicles.at(-1)!;
    await localRequest(`/api/vehicles?id=${v.id}`, 'DELETE');
    expect((await data()).vehicles).toHaveLength(before.vehicles.length);
  });
  it('moves data between browsers through an exported file', async () => {
    await resetData('empty');
    await localRequest('/api/clients', 'POST', { name: 'Przeniesiony' });
    const file = await (await exportBackup()).blob.text();
    await resetData('demo');
    await localRequest('/api/backup', 'POST', JSON.parse(file));
    expect((await data()).clients.map((c) => c.name)).toEqual(['Przeniesiony']);
  });
  it('previews other roles', async () => {
    expect(getRole()).toBe('owner');
    setRole('driver');
    const seen = await data();
    expect(seen.me.role).toBe('driver');
    expect(seen.invoices).toEqual([]);
    await expect(localRequest('/api/backup', 'POST', {})).rejects.toMatchObject({ status: 403 });
  });
  it('keeps unreadable data for recovery', async () => {
    store.set('translogix:data', '{zepsute');
    await data();
    expect(store.get('translogix:data:uszkodzone')).toBe('{zepsute');
  });
  it('reports full storage and unknown functions', async () => {
    await data();
    full = true;
    await expect(localRequest('/api/vehicles', 'POST', f.vehicle)).rejects.toMatchObject({ status: 507 });
    await expect(localRequest('/api/users', 'POST', {})).rejects.toMatchObject({ status: 404 });
  });
});
