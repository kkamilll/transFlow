import { beforeEach, describe, expect, it } from 'vitest';
import { parseBackup } from '@/lib/core/backup';
import { nextNumber } from '@/lib/core/handlers';
import { demoData } from '@/lib/demo-data';
import { currentDelay } from '@/lib/order-stops';
import * as f from './helpers';

let t: ReturnType<typeof f.setup>;
beforeEach(() => void (t = f.setup()));
const status = (code: number) => expect.objectContaining({ status: code });

describe('numbering', () => {
  it('continues within a month and restarts in the next one', () => {
    const used = ['FV/2026/05/001', 'FV/2026/05/009', 'FV/2026/04/050'];
    expect(nextNumber('FV', '2026-05-20', used)).toBe('FV/2026/05/010');
    expect(nextNumber('FV', '2026-06-01', used)).toBe('FV/2026/06/001');
  });
});

describe('fleet', () => {
  it('rejects a duplicate registration regardless of spaces and case', async () => {
    await t.call('vehicles', 'POST', f.vehicle);
    await expect(t.call('vehicles', 'POST', { ...f.vehicle, registration: 'wi1000a' })).rejects.toEqual(status(409));
  });
  it('keeps one vehicle per driver and trailer', async () => {
    const d = await t.call('drivers', 'POST', f.driver);
    const tr = await t.call('trailers', 'POST', f.trailer);
    const links = { assignedDriverId: d.id, assignedTrailerId: tr.id };
    await t.call('vehicles', 'POST', { ...f.vehicle, ...links });
    const second = await t.call('vehicles', 'POST', { ...f.vehicle, registration: 'WI 1001A', ...links });
    expect(t.state.db.vehicles[0]).toMatchObject({ assignedDriverId: '', assignedTrailerId: '' });
    expect(t.state.db.trailers[0]).toMatchObject({ status: 'attached', currentVehicleId: second.id });
    await t.call('vehicles', 'DELETE', second.id);
    expect(t.state.db.trailers[0]).toMatchObject({ status: 'available', currentVehicleId: '' });
    expect(t.state.db.drivers[0].assignedVehicleId).toBe('');
  });
  it('refuses to overwrite newer data and leaves files alone', async () => {
    const v = await t.call('vehicles', 'POST', { ...f.vehicle, documents: [f.doc(1)] });
    await expect(t.call('vehicles', 'PUT', { ...v, documents: [], updatedAt: '2020-01-01T00:00:00Z' })).rejects.toEqual(status(409));
    expect(t.state.deleted).toEqual([]);
    await t.call('vehicles', 'PUT', { ...v, documents: [] });
    expect(t.state.deleted).toEqual([f.doc(1).file]);
  });
  it('renews a policy and books an insurance cost without VAT', async () => {
    const v = await t.call('vehicles', 'POST', f.vehicle);
    await t.call('renew', 'POST', { targetType: 'vehicle', targetId: v.id, deadlineType: 'oc', newExpiryDate: '2031-01-01', cost: 1000, insurer: 'PZU' });
    expect(t.state.db.vehicles[0]).toMatchObject({ ocExpiry: '2031-01-01', ocInsurer: 'PZU', ocCost: 1000 });
    expect(t.state.db.services[0]).toMatchObject({ costNetto: 1000, costBrutto: 1000 });
  });
  it('raises mileage from a cost entry but never lowers it', async () => {
    const v = await t.call('vehicles', 'POST', f.vehicle);
    const cost = { vehicleId: v.id, date: '2026-05-01', category: 'fuel', amount: 100, liters: 20 };
    await t.call('costs', 'POST', { ...cost, mileage: 120_000 });
    await t.call('costs', 'POST', { ...cost, mileage: 90_000 });
    expect(t.state.db.vehicles[0].mileage).toBe(120_000);
  });
  it('edits a cost: cleared fields disappear, stale edits are refused, a deleted vehicle is no obstacle', async () => {
    const v = await t.call('vehicles', 'POST', f.vehicle);
    const c = await t.call('costs', 'POST', { vehicleId: v.id, date: '2026-05-01', category: 'fuel', amount: 100, liters: 20, description: 'Orlen' });
    await t.call('vehicles', 'DELETE', v.id);
    await t.call('costs', 'PUT', { id: c.id, vehicleId: v.id, date: '2026-05-02', category: 'toll', amount: 80, liters: 20 });
    expect(t.state.db.costs).toHaveLength(1);
    expect(t.state.db.costs[0]).toMatchObject({ id: c.id, amount: 80, category: 'toll', createdAt: c.createdAt });
    expect(t.state.db.costs[0].liters).toBeUndefined();
    expect(t.state.db.costs[0].description).toBeUndefined();
    await expect(t.call('costs', 'PUT', { ...c, updatedAt: '2020-01-01T00:00:00Z' })).rejects.toEqual(status(409));
    await expect(t.call('costs', 'PUT', { ...c, vehicleId: 'inny', updatedAt: undefined })).rejects.toEqual(status(400));
    await expect(t.call('costs', 'PUT', { ...c, id: 'brak' })).rejects.toEqual(status(404));
  });
  it('edits a service entry and keeps insurance free of VAT', async () => {
    const v = await t.call('vehicles', 'POST', f.vehicle);
    await t.call('renew', 'POST', { targetType: 'vehicle', targetId: v.id, deadlineType: 'oc', newExpiryDate: '2031-01-01', cost: 1000 });
    const repair = await t.call('services', 'POST', { targetType: 'vehicle', targetId: v.id, date: '2026-05-01', serviceType: 'repair', description: 'Hamulce', costNetto: 100 });
    await t.call('services', 'PUT', { ...repair, costNetto: 200 });
    await t.call('services', 'PUT', { ...t.state.db.services[1], costNetto: 1200 });
    expect(t.state.db.services.map((x) => [x.costNetto, x.costBrutto])).toEqual([[200, 246], [1200, 1200]]);
  });
});

describe('orders', () => {
  const withOrder = async (status = 'in_transit') => {
    const v = await t.call('vehicles', 'POST', f.vehicle);
    const d = await t.call('drivers', 'POST', f.driver);
    const o = await t.call('orders', 'POST', { ...f.order, status, assignedVehicleId: v.id, assignedDriverId: d.id });
    return { v, d, o };
  };
  it('puts the vehicle on the road and frees it after delivery', async () => {
    const { o } = await withOrder();
    expect(t.state.db.vehicles[0].status).toBe('in_transit');
    await t.call('orders/progress', 'POST', { id: o.id, status: 'delivered' });
    expect(t.state.db.vehicles[0].status).toBe('available');
  });
  it('blocks deleting a vehicle or driver on the road, releases planned orders', async () => {
    const { v, d, o } = await withOrder();
    await expect(t.call('vehicles', 'DELETE', v.id)).rejects.toEqual(status(409));
    await expect(t.call('drivers', 'DELETE', d.id)).rejects.toEqual(status(409));
    await t.call('orders', 'PUT', { ...o, status: 'assigned' });
    await t.call('vehicles', 'DELETE', v.id);
    expect(t.state.db.orders[0].assignedVehicleId).toBe('');
  });
  it('keeps a CMR added while the office had the order open', async () => {
    const { o } = await withOrder();
    await new Promise((r) => setTimeout(r, 5)); // a later timestamp
    await t.call('orders/progress', 'POST', { id: o.id, addDocuments: [f.doc(2)] });
    await expect(t.call('orders', 'PUT', { ...o, notes: 'x' })).rejects.toEqual(status(409));
    expect(t.state.db.orders[0].documents).toHaveLength(1);
    expect(t.state.deleted).toEqual([]);
  });
  it('validates dates and references', async () => {
    await expect(t.call('orders', 'POST', { ...f.order, unloadingDate: '2026-05-01' })).rejects.toEqual(status(400));
    await expect(t.call('orders', 'POST', { ...f.order, assignedVehicleId: 'brak' })).rejects.toEqual(status(400));
  });
});

describe('invoices', () => {
  it('needs company data, settles the order and can be undone', async () => {
    const o = await t.call('orders', 'POST', { ...f.order, status: 'delivered' });
    const input = { ...f.invoice, orderId: o.id };
    await expect(t.call('invoices', 'POST', input)).rejects.toEqual(status(400));
    await t.call('settings', 'PUT', { company: f.company, reminderEmails: [] });
    const inv = await t.call('invoices', 'POST', input);
    expect(inv).toMatchObject({ number: 'FV/2026/05/001', totalGross: 6150 });
    expect(t.state.db.orders[0].status).toBe('settled');
    await expect(t.call('invoices', 'POST', input)).rejects.toEqual(status(409));
    await expect(t.call('orders', 'DELETE', o.id)).rejects.toEqual(status(409));
    await t.call('invoices', 'PUT', { id: inv.id, paidAt: '2026-05-20' });
    await expect(t.call('invoices', 'DELETE', inv.id)).rejects.toEqual(status(409));
    await t.call('invoices', 'PUT', { id: inv.id, paidAt: '' });
    await t.call('invoices', 'DELETE', inv.id);
    expect(t.state.db.orders[0].status).toBe('delivered');
  });
});

describe('permissions', () => {
  it('keeps invoices and settings for the owner, office work away from drivers', async () => {
    t.state.role = 'dispatcher';
    await expect(t.call('invoices', 'POST', f.invoice)).rejects.toEqual(status(403));
    await expect(t.call('settings', 'PUT', { company: f.company, reminderEmails: [] })).rejects.toEqual(status(403));
    t.state.role = 'driver';
    await expect(t.call('vehicles', 'POST', f.vehicle)).rejects.toEqual(status(403));
    await expect(t.call('orders', 'DELETE', 'x')).rejects.toEqual(status(403));
  });
  it('limits a driver to own orders and vehicles', async () => {
    const mine = await t.call('vehicles', 'POST', f.vehicle);
    const other = await t.call('vehicles', 'POST', { ...f.vehicle, registration: 'WI 1001A' });
    const d = await t.call('drivers', 'POST', f.driver);
    const o1 = await t.call('orders', 'POST', { ...f.order, status: 'assigned', assignedDriverId: d.id, assignedVehicleId: mine.id });
    const o2 = await t.call('orders', 'POST', { ...f.order, status: 'assigned' });
    Object.assign(t.state, { role: 'driver', driverId: d.id });
    await expect(t.call('orders/progress', 'POST', { id: o2.id, status: 'in_transit' })).rejects.toEqual(status(404));
    await expect(t.call('orders/progress', 'POST', { id: o1.id, status: 'delivered' })).rejects.toEqual(status(409));
    expect((await t.call('orders/progress', 'POST', { id: o1.id, status: 'in_transit' })).rate).toBe(0);
    await expect(t.call('issues', 'POST', { vehicleId: other.id, description: 'x' })).rejects.toEqual(status(403));
    await t.call('issues', 'POST', { vehicleId: mine.id, description: 'x' });

    const seen = await t.call('data', 'GET');
    expect(seen.orders.map((o: { id: string; rate: number }) => [o.id, o.rate])).toEqual([[o1.id, 0]]);
    expect(seen.vehicles.map((v: { id: string }) => v.id)).toEqual([mine.id]);
  });
  it('lets a driver report steps, delays and own fuel, nothing more', async () => {
    const mine = await t.call('vehicles', 'POST', f.vehicle);
    const other = await t.call('vehicles', 'POST', { ...f.vehicle, registration: 'WI 1001A' });
    const d = await t.call('drivers', 'POST', f.driver);
    const o = await t.call('orders', 'POST', { ...f.order, status: 'assigned', assignedDriverId: d.id, assignedVehicleId: mine.id, loadingAddress: 'ul. Główna 50, 61-005' });
    const foreign = await t.call('orders', 'POST', { ...f.order, assignedVehicleId: mine.id });
    Object.assign(t.state, { role: 'driver', driverId: d.id });
    const report = (input: object) => t.call('orders/progress', 'POST', { id: o.id, ...input });
    await expect(report({ event: 'arrived_unloading' })).rejects.toEqual(status(409));
    await expect(report({ event: 'delay' })).rejects.toEqual(status(400));
    await report({ event: 'arrived_loading' });
    await report({ status: 'in_transit' });
    await report({ event: 'delay', note: 'Korek' });
    expect(currentDelay(t.state.db.orders.find((x) => x.id === o.id)!)?.note).toBe('Korek');
    await report({ status: 'delivered' });
    await expect(report({ event: 'delay', note: 'Za późno' })).rejects.toEqual(status(409));

    const fuel = { vehicleId: mine.id, date: '2026-05-05', category: 'fuel', amount: 900, liters: 200 };
    await t.call('costs', 'POST', { ...fuel, orderId: o.id });
    await expect(t.call('costs', 'POST', { ...fuel, vehicleId: other.id })).rejects.toEqual(status(403));
    await expect(t.call('costs', 'POST', { ...fuel, orderId: foreign.id })).rejects.toEqual(status(403));
    await expect(t.call('costs', 'DELETE', t.state.db.costs[0].id)).rejects.toEqual(status(403));

    // own entries can be seen and corrected, other people's cannot
    t.state.role = 'owner';
    const office = await t.call('costs', 'POST', { ...fuel, amount: 5 });
    t.state.role = 'driver';
    const [own, ...rest] = (await t.call('data', 'GET')).costs;
    expect(rest).toEqual([]);
    await t.call('costs', 'PUT', { ...own, amount: 950 });
    expect(t.state.db.costs.find((c) => c.id === own.id)).toMatchObject({ amount: 950, driverId: d.id });
    await expect(t.call('costs', 'PUT', { ...own, vehicleId: other.id, updatedAt: undefined })).rejects.toEqual(status(403));
    await expect(t.call('costs', 'PUT', { ...office, amount: 1 })).rejects.toEqual(status(404));

    // saving in the office keeps the reported steps
    t.state.role = 'owner';
    const { events, ...form } = t.state.db.orders.find((x) => x.id === o.id)!;
    await t.call('orders', 'PUT', { ...form, status: 'settled' });
    expect(t.state.db.orders.find((x) => x.id === o.id)!.events).toEqual(events);
    // the office may change a driver's entry without taking it over; a settled order closes it for the driver
    const entry = { ...t.state.db.costs.find((c) => c.id === own.id)!, updatedAt: undefined };
    await t.call('costs', 'PUT', { ...entry, amount: 960 });
    expect(t.state.db.costs.find((c) => c.id === own.id)).toMatchObject({ amount: 960, driverId: d.id });
    t.state.role = 'driver';
    await expect(t.call('costs', 'PUT', { ...entry, amount: 1 })).rejects.toEqual(status(409));
    await expect(t.call('costs', 'PUT', { ...entry, orderId: undefined })).rejects.toEqual(status(409));
    expect(events!.map((e) => e.type)).toEqual(['arrived_loading', 'departed', 'delay', 'delivered']);
  });
  it('hides money, bank details and accounts from the right roles', async () => {
    await t.call('settings', 'PUT', { company: f.company, reminderEmails: ['a@example.com'] });
    await t.call('invoices', 'POST', f.invoice);
    t.state.db.users.push({ id: 'u2', login: 'ewa', name: 'Ewa', role: 'dispatcher', active: true, passwordHash: 'TAJNE', totpSecret: 'TAJNE', tokenVersion: 1, createdAt: '' });
    const owner = await t.call('data', 'GET');
    expect(owner.users).toHaveLength(1);
    expect(JSON.stringify(owner)).not.toContain('TAJNE');
    t.state.role = 'dispatcher';
    const seen = await t.call('data', 'GET');
    expect(seen).toMatchObject({ invoices: [], users: [], settings: { reminderEmails: [], company: { bankAccount: '' } } });
  });
});

describe('backup', () => {
  it('accepts the demo data without losing records', () => {
    const demo = JSON.parse(JSON.stringify(demoData()));
    const db = parseBackup(demo);
    for (const key of ['vehicles', 'trailers', 'drivers', 'orders', 'clients', 'costs', 'services', 'invoices', 'issues'] as const) {
      expect(db[key], key).toHaveLength(demo[key].length);
    }
    expect(parseBackup(JSON.parse(JSON.stringify(db)))).toEqual(db);
  });
  it('never imports accounts or internal state', () => {
    const db = parseBackup({ ...demoData(), users: [{ id: 'x', login: 'intruz', role: 'owner' }], meta: { adminTotp: { secret: 'x' } } });
    expect(db).toMatchObject({ users: [], meta: {} });
  });
  it('rejects a repeated id', () => {
    const data = demoData();
    expect(() => parseBackup({ ...data, clients: [data.clients[0], data.clients[0]] })).toThrow('powtórzony');
  });
  it('rejects foreign and broken files', () => {
    for (const bad of [null, [], {}, { vehicles: [{ id: 'x' }] }]) expect(() => parseBackup(bad)).toThrow();
    const demo = demoData();
    demo.vehicles[0].photo = '../../etc/passwd';
    expect(() => parseBackup(demo)).toThrow();
  });
});
