import type { z } from 'zod';
import type { ClientData, CostRecord, DatabaseData, Driver, Invoice, Issue, OrderEvent, Role, ServiceRecord, Session, Trailer, TransportOrder, Vehicle } from '@/types/fleet';
import { today } from '../dates';
import { isCostClosed } from '../finance';
import { deadlineFields, deadlineTitle } from '../deadlines';
import { invoiceTotals, round2 } from '../invoice-math';
import { fold } from '../text';
import { newId, nowIso } from './db';
import { fail } from './errors';
import { filesOf, removedFiles } from './files';
import type { Geo } from './order-geo';
import * as s from './schemas';
import { orderForDriver } from './visible';

/**
 * Business rules behind the API, independent of where they run. The server (src/lib/server/http.ts)
 * and the browser-only build (src/lib/local/backend.ts) supply their own storage through Ctx.
 */
export interface Ctx {
  user: Session;
  read(): Promise<DatabaseData>;
  /** Read-modify-write under a lock; nothing is saved when the callback throws. */
  mutate<T>(fn: (db: DatabaseData) => T): Promise<T>;
  deleteFiles(names: (string | undefined)[]): Promise<void>;
  resolveGeo(places: { loadingPlace: string; unloadingPlace: string }, existing?: TransportOrder): Promise<Geo>;
  clientData(): Promise<ClientData>;
}

export type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

export interface Handler {
  roles: readonly Role[];
  schema?: z.ZodType;
  /** `input` is the validated body, or the record id for DELETE. */
  run(ctx: Ctx, input: never): Promise<unknown>;
}

const OWNER = ['owner'] as const;
const STAFF = ['owner', 'dispatcher'] as const;
const EVERYONE = ['owner', 'dispatcher', 'driver'] as const;

const withBody = <S extends z.ZodType>(roles: readonly Role[], schema: S, run: (ctx: Ctx, input: z.infer<S>) => Promise<unknown>): Handler => ({ roles, schema, run });
const byId = (roles: readonly Role[], run: (ctx: Ctx, id: string) => Promise<unknown>): Handler => ({ roles, run });

/* ---- helpers ---- */

const stamps = () => ({ createdAt: nowIso(), updatedAt: nowIso() });

/** Rejects a save based on data that someone else has changed since the form was opened. */
function assertFresh(current: { updatedAt: string }, input: { updatedAt?: string }) {
  if (input.updatedAt && input.updatedAt !== current.updatedAt) fail(409, 'Ktoś zmienił ten wpis w międzyczasie. Otwórz go ponownie i wprowadź zmiany jeszcze raz.');
}

/** Vehicle status follows its orders: on the road while an order is in transit. */
function syncVehicleStatus(db: DatabaseData, vehicleIds: (string | undefined)[]) {
  for (const id of new Set(vehicleIds)) {
    const v = db.vehicles.find((x) => x.id === id);
    if (!v || v.status === 'maintenance' || v.status === 'out_of_service') continue;
    const status = db.orders.some((o) => o.assignedVehicleId === id && o.status === 'in_transit') ? 'in_transit' : 'available';
    if (v.status !== status) Object.assign(v, { status, updatedAt: nowIso() });
  }
}

/** Keeps driver and trailer assignments consistent: one vehicle per driver and per trailer. `saved` wins conflicts. */
function syncAssignments(db: DatabaseData, saved?: Vehicle) {
  if (saved) {
    if (!db.drivers.some((d) => d.id === saved.assignedDriverId)) saved.assignedDriverId = '';
    if (saved.type === 'van' || !db.trailers.some((t) => t.id === saved.assignedTrailerId)) saved.assignedTrailerId = '';
    for (const other of db.vehicles) {
      if (other.id === saved.id) continue;
      if (saved.assignedDriverId && other.assignedDriverId === saved.assignedDriverId) other.assignedDriverId = '';
      if (saved.assignedTrailerId && other.assignedTrailerId === saved.assignedTrailerId) other.assignedTrailerId = '';
    }
  }
  for (const t of db.trailers) {
    const owner = db.vehicles.find((x) => x.assignedTrailerId === t.id);
    t.currentVehicleId = owner?.id ?? '';
    if (owner && t.status === 'available') t.status = 'attached';
    if (!owner && t.status === 'attached') t.status = 'available';
  }
  for (const d of db.drivers) d.assignedVehicleId = db.vehicles.find((x) => x.assignedDriverId === d.id)?.id ?? '';
}

/** Next number in a series that restarts every month, e.g. FV/2026/12/001. */
export function nextNumber(kind: 'FV' | 'ZL', date: string, used: string[]) {
  const prefix = `${kind}/${date.slice(0, 4)}/${date.slice(5, 7)}/`;
  const max = used.filter((n) => n.startsWith(prefix)).reduce((m, n) => Math.max(m, parseInt(n.slice(prefix.length), 10) || 0), 0);
  return prefix + String(max + 1).padStart(3, '0');
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** Orders keep the typed client name and are linked to a client record when the name matches. */
const clientIdFor = (db: DatabaseData, name: string) => db.clients.find((c) => sameName(c.name, name))?.id;

function checkOrderRefs(db: DatabaseData, o: { assignedVehicleId?: string; assignedDriverId?: string }) {
  if (o.assignedVehicleId && !db.vehicles.some((v) => v.id === o.assignedVehicleId)) fail(400, 'Wybrany pojazd nie istnieje');
  if (o.assignedDriverId && !db.drivers.some((d) => d.id === o.assignedDriverId)) fail(400, 'Wybrany kierowca nie istnieje');
}

/** A vehicle or driver on the road cannot be deleted; planned orders just lose the assignment. */
function releaseOrders(db: DatabaseData, field: 'assignedVehicleId' | 'assignedDriverId', id: string) {
  const mine = db.orders.filter((o) => o[field] === id);
  const active = mine.find((o) => o.status === 'in_transit');
  if (active) fail(409, `Najpierw zakończ lub przepisz zlecenie ${active.orderNumber} (w trasie)`);
  for (const o of mine) if (o.status === 'draft' || o.status === 'assigned') Object.assign(o, { [field]: '', updatedAt: nowIso() });
}

function raiseMileage(v: Vehicle | undefined, mileage?: number) {
  if (v && mileage && mileage > v.mileage) Object.assign(v, { mileage, updatedAt: nowIso() });
}

/** Insurance is VAT-exempt; everything else is counted with 23%. */
const gross = (net: number, vatRate = 23) => round2(net * (1 + vatRate / 100));

/* ---- fleet ---- */

type VehicleInput = z.infer<typeof s.vehicleSchema>;

async function saveVehicle(ctx: Ctx, { id, ...input }: VehicleInput, create: boolean) {
  let removed: (string | undefined)[] = [];
  const result = await ctx.mutate((db) => {
    const same = (r: string) => fold(r).replace(/\s/g, '') === fold(input.registration).replace(/\s/g, '');
    if (db.vehicles.some((v) => (create || v.id !== id) && same(v.registration))) fail(409, `Pojazd ${input.registration} już istnieje`);
    let vehicle: Vehicle;
    if (create) {
      vehicle = { inspectionDate: '', ...input, id: newId('veh'), ...stamps() };
      db.vehicles.push(vehicle);
    } else {
      const i = db.vehicles.findIndex((v) => v.id === id);
      if (i === -1) fail(404, 'Pojazd nie istnieje');
      assertFresh(db.vehicles[i], input);
      removed = removedFiles(db.vehicles[i], input);
      vehicle = db.vehicles[i] = { ...db.vehicles[i], ...input, updatedAt: nowIso() };
    }
    syncAssignments(db, vehicle);
    // a manual "in transit" is allowed, but a vehicle with an active order can't be "available"
    if (vehicle.status === 'available') syncVehicleStatus(db, [vehicle.id]);
    return vehicle;
  });
  await ctx.deleteFiles(removed);
  return result;
}

const vehicles: Partial<Record<Method, Handler>> = {
  POST: withBody(STAFF, s.vehicleSchema, (ctx, input) => saveVehicle(ctx, input, true)),
  PUT: withBody(STAFF, s.vehicleSchema, (ctx, input) => saveVehicle(ctx, input, false)),
  DELETE: byId(STAFF, async (ctx, id) => {
    const files = await ctx.mutate((db) => {
      releaseOrders(db, 'assignedVehicleId', id);
      const issues = db.issues.filter((i) => i.vehicleId === id);
      const files = [...filesOf(db.vehicles.find((v) => v.id === id)), ...issues.map((i) => i.photo)];
      db.vehicles = db.vehicles.filter((v) => v.id !== id);
      db.issues = db.issues.filter((i) => i.vehicleId !== id);
      syncAssignments(db);
      return files;
    });
    await ctx.deleteFiles(files);
  }),
};

const trailers: Partial<Record<Method, Handler>> = {
  POST: withBody(STAFF, s.trailerSchema, (ctx, input) =>
    ctx.mutate((db) => {
      if (db.trailers.some((t) => t.registration === input.registration)) fail(409, `Naczepa ${input.registration} już istnieje`);
      const trailer: Trailer = { ...input, id: newId('trl'), ...stamps() };
      db.trailers.push(trailer);
      syncAssignments(db);
      return trailer;
    })),
  PUT: withBody(STAFF, s.trailerSchema, async (ctx, { id, ...input }) => {
    let removed: (string | undefined)[] = [];
    const result = await ctx.mutate((db) => {
      const i = db.trailers.findIndex((t) => t.id === id);
      if (i === -1) fail(404, 'Naczepa nie istnieje');
      assertFresh(db.trailers[i], input);
      if (db.trailers.some((t) => t.registration === input.registration && t.id !== id)) fail(409, `Naczepa ${input.registration} już istnieje`);
      removed = removedFiles(db.trailers[i], input);
      const trailer = (db.trailers[i] = { ...db.trailers[i], ...input, updatedAt: nowIso() });
      syncAssignments(db);
      return trailer;
    });
    await ctx.deleteFiles(removed);
    return result;
  }),
  DELETE: byId(STAFF, async (ctx, id) => {
    const files = await ctx.mutate((db) => {
      const files = filesOf(db.trailers.find((t) => t.id === id));
      db.trailers = db.trailers.filter((t) => t.id !== id);
      for (const v of db.vehicles) if (v.assignedTrailerId === id) v.assignedTrailerId = '';
      return files;
    });
    await ctx.deleteFiles(files);
  }),
};

const drivers: Partial<Record<Method, Handler>> = {
  POST: withBody(STAFF, s.driverSchema, (ctx, input) =>
    ctx.mutate((db) => {
      const driver: Driver = { ...input, id: newId('drv'), ...stamps() };
      db.drivers.push(driver);
      return driver;
    })),
  PUT: withBody(STAFF, s.driverSchema, async (ctx, { id, ...input }) => {
    let removed: (string | undefined)[] = [];
    const result = await ctx.mutate((db) => {
      const i = db.drivers.findIndex((d) => d.id === id);
      if (i === -1) fail(404, 'Kierowca nie istnieje');
      assertFresh(db.drivers[i], input);
      removed = removedFiles(db.drivers[i], input);
      return (db.drivers[i] = { ...db.drivers[i], ...input, updatedAt: nowIso() });
    });
    await ctx.deleteFiles(removed);
    return result;
  }),
  DELETE: byId(STAFF, async (ctx, id) => {
    const files = await ctx.mutate((db) => {
      releaseOrders(db, 'assignedDriverId', id);
      const files = filesOf(db.drivers.find((d) => d.id === id));
      db.drivers = db.drivers.filter((d) => d.id !== id);
      for (const v of db.vehicles) if (v.assignedDriverId === id) v.assignedDriverId = '';
      // a driver account without a driver makes no sense: switch it off and end its sessions
      for (const u of db.users) if (u.driverId === id) Object.assign(u, { active: false, tokenVersion: u.tokenVersion + 1 });
      return files;
    });
    await ctx.deleteFiles(files);
  }),
};

type ServiceInput = z.infer<typeof s.serviceSchema>;
type CostInput = z.infer<typeof s.costSchema>;

/** Entries saved before editing was possible have no `updatedAt`. */
const versionOf = (x: { createdAt: string; updatedAt?: string }) => ({ updatedAt: x.updatedAt ?? x.createdAt });

/** Fields that follow from the input. `prev` is the entry being edited; its vehicle may have been deleted since. */
function serviceRecord(db: DatabaseData, input: ServiceInput, prev?: ServiceRecord) {
  const list: { id: string; registration: string }[] = input.targetType === 'vehicle' ? db.vehicles : db.trailers;
  const sameTarget = prev?.targetType === input.targetType && prev.targetId === input.targetId;
  const registration = list.find((x) => x.id === input.targetId)?.registration ?? (sameTarget ? prev.targetRegistration : undefined);
  if (registration === undefined) fail(400, 'Wybrany pojazd lub naczepa nie istnieje');
  const exempt = !!prev && prev.costNetto > 0 && prev.costBrutto === prev.costNetto; // insurance
  return { ...input, targetRegistration: registration, costBrutto: gross(input.costNetto, exempt ? 0 : 23) };
}

const services: Partial<Record<Method, Handler>> = {
  POST: withBody(STAFF, s.serviceSchema, (ctx, input) =>
    ctx.mutate((db) => {
      const record: ServiceRecord = { ...serviceRecord(db, input), id: newId('srv'), ...stamps() };
      db.services.unshift(record);
      if (input.targetType === 'vehicle') raiseMileage(db.vehicles.find((v) => v.id === input.targetId), input.mileageAtService);
      return record;
    })),
  PUT: withBody(STAFF, s.serviceSchema, (ctx, input) =>
    ctx.mutate((db) => {
      const i = db.services.findIndex((x) => x.id === input.id);
      if (i === -1) fail(404, 'Wpis serwisowy nie istnieje');
      const prev = db.services[i];
      assertFresh(versionOf(prev), input);
      // built from the input, not merged: a field cleared in the form must disappear
      const record: ServiceRecord = { ...serviceRecord(db, input, prev), notes: input.notes ?? prev.notes, id: prev.id, createdAt: prev.createdAt, updatedAt: nowIso() };
      db.services[i] = record;
      if (input.targetType === 'vehicle') raiseMileage(db.vehicles.find((v) => v.id === input.targetId), input.mileageAtService);
      return record;
    })),
  DELETE: byId(STAFF, (ctx, id) => ctx.mutate((db) => void (db.services = db.services.filter((x) => x.id !== id)))),
};

function costRecord(db: DatabaseData, input: CostInput, prev?: CostRecord) {
  if (!db.vehicles.some((x) => x.id === input.vehicleId) && prev?.vehicleId !== input.vehicleId) fail(400, 'Wybrany pojazd nie istnieje');
  if (input.orderId && !db.orders.some((o) => o.id === input.orderId)) fail(400, 'Wybrane zlecenie nie istnieje');
  const fuel = input.category === 'fuel';
  return { ...input, liters: fuel ? input.liters : undefined, fullTank: fuel ? input.fullTank : undefined };
}

/** Drivers may report only for vehicles assigned to them, permanently or by an order. */
const isOwnVehicle = (db: DatabaseData, { driverId }: Session, vehicleId: string) =>
  !!driverId && (db.vehicles.some((v) => v.id === vehicleId && v.assignedDriverId === driverId) || db.orders.some((o) => o.assignedVehicleId === vehicleId && o.assignedDriverId === driverId));

/** A driver books costs to own vehicles and own open orders. What the edited entry already has may stay. */
function checkDriverCost(db: DatabaseData, user: Session, input: CostInput, prev?: CostRecord) {
  if (user.role !== 'driver') return;
  if (input.vehicleId !== prev?.vehicleId && !isOwnVehicle(db, user, input.vehicleId)) fail(403, 'To nie jest Twój pojazd');
  if (input.orderId && input.orderId !== prev?.orderId && !db.orders.some((o) => o.id === input.orderId && o.assignedDriverId === user.driverId)) fail(403, 'To nie jest Twoje zlecenie');
  if (isCostClosed(input.orderId, db.orders) || isCostClosed(prev?.orderId, db.orders)) fail(409, 'Zlecenie jest już rozliczone. Zmianę kosztu zgłoś w biurze.');
}

const costs: Partial<Record<Method, Handler>> = {
  POST: withBody(EVERYONE, s.costSchema, (ctx, input) =>
    ctx.mutate((db) => {
      checkDriverCost(db, ctx.user, input);
      const record: CostRecord = { ...costRecord(db, input), driverId: ctx.user.role === 'driver' ? ctx.user.driverId : undefined, id: newId('cost'), ...stamps() };
      db.costs.unshift(record);
      raiseMileage(db.vehicles.find((v) => v.id === input.vehicleId), input.mileage);
      return record;
    })),
  PUT: withBody(EVERYONE, s.costSchema, (ctx, input) =>
    ctx.mutate((db) => {
      const i = db.costs.findIndex((x) => x.id === input.id);
      const prev = db.costs[i];
      // someone else's entry looks the same to a driver as a missing one
      if (!prev || (ctx.user.role === 'driver' && (!ctx.user.driverId || prev.driverId !== ctx.user.driverId))) fail(404, 'Koszt nie istnieje');
      checkDriverCost(db, ctx.user, input, prev);
      assertFresh(versionOf(prev), input);
      const record: CostRecord = { ...costRecord(db, input, prev), driverId: prev.driverId, id: prev.id, createdAt: prev.createdAt, updatedAt: nowIso() };
      db.costs[i] = record;
      raiseMileage(db.vehicles.find((v) => v.id === input.vehicleId), input.mileage);
      return record;
    })),
  DELETE: byId(STAFF, (ctx, id) => ctx.mutate((db) => void (db.costs = db.costs.filter((x) => x.id !== id)))),
};

/** New expiry date for a document; a cost, if given, goes to the service history. */
const renew: Partial<Record<Method, Handler>> = {
  POST: withBody(STAFF, s.renewSchema, async (ctx, input) => {
    await ctx.mutate((db) => {
      const list: { id: string }[] = input.targetType === 'vehicle' ? db.vehicles : input.targetType === 'trailer' ? db.trailers : db.drivers;
      const target = list.find((x) => x.id === input.targetId);
      if (!target) fail(404, 'Nie znaleziono pojazdu, naczepy lub kierowcy');
      const field = (deadlineFields[input.targetType] as Record<string, string>)[input.deadlineType];
      Object.assign(target, { [field]: input.newExpiryDate, updatedAt: nowIso() });
      if (input.targetType === 'driver') return;

      if (input.targetType === 'vehicle' && input.deadlineType === 'inspection') Object.assign(target, { inspectionDate: today() });
      if (input.deadlineType === 'oc' || input.deadlineType === 'ac') {
        const p = input.deadlineType;
        if (input.policyNumber) Object.assign(target, { [`${p}Number`]: input.policyNumber });
        if (input.insurer) Object.assign(target, { [`${p}Insurer`]: input.insurer });
        if (input.cost) Object.assign(target, { [`${p}Cost`]: input.cost });
      }
      if (!input.cost) return;
      const insurance = ['oc', 'ac', 'ocpd'].includes(input.deadlineType);
      db.services.unshift({
        id: newId('srv'),
        targetType: input.targetType,
        targetId: target.id,
        targetRegistration: (target as Vehicle | Trailer).registration,
        date: today(),
        serviceType: input.deadlineType === 'inspection' ? 'inspection' : 'other',
        description: `Odnowienie: ${deadlineTitle[input.deadlineType]} (do ${input.newExpiryDate})`,
        workshopName: input.insurer ?? '',
        costNetto: input.cost,
        costBrutto: gross(input.cost, insurance ? 0 : 23),
        invoiceNumber: input.policyNumber,
        createdAt: nowIso(),
      });
    });
  }),
};

/* ---- orders ---- */

const orders: Partial<Record<Method, Handler>> = {
  POST: withBody(STAFF, s.orderSchema, async (ctx, input) => {
    const geo = await ctx.resolveGeo(input); // outside the lock: may call external services
    return ctx.mutate((db) => {
      checkOrderRefs(db, input);
      const order: TransportOrder = {
        ...input, ...geo, ...stamps(),
        id: newId('ord'),
        orderNumber: nextNumber('ZL', today(), db.orders.map((o) => o.orderNumber)),
        clientId: clientIdFor(db, input.clientName),
      };
      db.orders.unshift(order);
      syncVehicleStatus(db, [order.assignedVehicleId]);
      return order;
    });
  }),
  PUT: withBody(STAFF, s.orderSchema, async (ctx, { id, ...input }) => {
    const geo = await ctx.resolveGeo(input, (await ctx.read()).orders.find((o) => o.id === id));
    let removed: (string | undefined)[] = [];
    const result = await ctx.mutate((db) => {
      const i = db.orders.findIndex((o) => o.id === id);
      if (i === -1) fail(404, 'Zlecenie nie istnieje');
      const prev = db.orders[i];
      assertFresh(prev, input);
      checkOrderRefs(db, input);
      removed = removedFiles(prev, input);
      const order = (db.orders[i] = { ...prev, ...input, ...geo, orderNumber: prev.orderNumber, clientId: clientIdFor(db, input.clientName), updatedAt: nowIso() });
      syncVehicleStatus(db, [prev.assignedVehicleId, order.assignedVehicleId]);
      return order;
    });
    await ctx.deleteFiles(removed);
    return result;
  }),
  DELETE: byId(STAFF, async (ctx, id) => {
    const files = await ctx.mutate((db) => {
      const order = db.orders.find((o) => o.id === id);
      const invoice = db.invoices.find((i) => i.orderId === id);
      if (invoice) fail(409, `Do zlecenia wystawiono fakturę ${invoice.number}. Najpierw usuń fakturę.`);
      db.orders = db.orders.filter((o) => o.id !== id);
      for (const c of db.costs) if (c.orderId === id) c.orderId = undefined; // the money was still spent
      syncVehicleStatus(db, [order?.assignedVehicleId]);
      return filesOf(order);
    });
    await ctx.deleteFiles(files);
  }),
};

const NEXT_STEP: Record<string, string> = { assigned: 'in_transit', in_transit: 'delivered' };

/** Order status in which a step can be reported. */
const EVENT_STATUS: Record<string, string[]> = { arrived_loading: ['assigned'], arrived_unloading: ['in_transit'], delay: ['assigned', 'in_transit'] };

/** Driver panel: next status step, reported events and added documents (CMR). Drivers may only touch their own orders. */
const orderProgress: Partial<Record<Method, Handler>> = {
  POST: withBody(EVERYONE, s.orderProgressSchema, (ctx, input) =>
    ctx.mutate((db) => {
      const isDriver = ctx.user.role === 'driver';
      const order = db.orders.find((o) => o.id === input.id);
      if (!order || (isDriver && (!ctx.user.driverId || order.assignedDriverId !== ctx.user.driverId))) fail(404, 'Zlecenie nie istnieje');
      const log = (type: OrderEvent['type'], note?: string) => {
        order.events = [...(order.events ?? []), { type, at: nowIso(), note }].slice(-100);
      };
      if (input.event) {
        if (!EVENT_STATUS[input.event].includes(order.status)) fail(409, 'Nie można tego zgłosić na tym etapie zlecenia');
        log(input.event, input.event === 'delay' ? input.note : undefined);
      }
      if (input.status) {
        if (NEXT_STEP[order.status] !== input.status) fail(409, 'Nie można zmienić statusu tego zlecenia');
        order.status = input.status;
        log(input.status === 'in_transit' ? 'departed' : 'delivered');
      }
      if (input.addDocuments?.length) {
        const docs = [...(order.documents ?? []), ...input.addDocuments];
        if (docs.length > 30) fail(400, 'Za dużo dokumentów');
        order.documents = docs;
      }
      order.updatedAt = nowIso();
      syncVehicleStatus(db, [order.assignedVehicleId]);
      return isDriver ? orderForDriver(order) : order;
    })),
};

const issues: Partial<Record<Method, Handler>> = {
  POST: withBody(EVERYONE, s.issueSchema, (ctx, input) =>
    ctx.mutate((db) => {
      const { user } = ctx;
      const vehicle = db.vehicles.find((v) => v.id === input.vehicleId);
      if (!vehicle) fail(400, 'Wybrany pojazd nie istnieje');
      if (user.role === 'driver' && !isOwnVehicle(db, user, vehicle.id)) fail(403, 'To nie jest Twój pojazd');
      const issue: Issue = { id: newId('iss'), vehicleId: vehicle.id, driverId: user.driverId, reportedBy: user.name, description: input.description, photo: input.photo || undefined, status: 'open', createdAt: nowIso() };
      db.issues.unshift(issue);
      return issue;
    })),
  PUT: withBody(STAFF, s.issueResolveSchema, (ctx, { id, status }) =>
    ctx.mutate((db) => {
      const issue = db.issues.find((i) => i.id === id);
      if (!issue) fail(404, 'Zgłoszenie nie istnieje');
      return Object.assign(issue, { status, resolvedAt: status === 'resolved' ? nowIso() : undefined });
    })),
};

/* ---- clients, invoices, settings ---- */

const clients: Partial<Record<Method, Handler>> = {
  POST: withBody(STAFF, s.clientSchema, (ctx, input) =>
    ctx.mutate((db) => {
      if (clientIdFor(db, input.name)) fail(409, 'Klient o tej nazwie już istnieje');
      const client = { ...input, id: newId('cli'), ...stamps() };
      db.clients.push(client);
      for (const o of db.orders) if (!o.clientId && sameName(o.clientName, client.name)) o.clientId = client.id;
      return client;
    })),
  PUT: withBody(STAFF, s.clientSchema, (ctx, { id, ...input }) =>
    ctx.mutate((db) => {
      const i = db.clients.findIndex((c) => c.id === id);
      if (i === -1) fail(404, 'Klient nie istnieje');
      assertFresh(db.clients[i], input);
      if (db.clients.some((c) => c.id !== id && sameName(c.name, input.name))) fail(409, 'Klient o tej nazwie już istnieje');
      const client = (db.clients[i] = { ...db.clients[i], ...input, updatedAt: nowIso() });
      for (const o of db.orders) if (o.clientId === client.id) o.clientName = client.name;
      return client;
    })),
  DELETE: byId(STAFF, (ctx, id) =>
    ctx.mutate((db) => {
      db.clients = db.clients.filter((c) => c.id !== id);
      for (const o of db.orders) if (o.clientId === id) o.clientId = undefined; // the name stays on the order
    })),
};

const invoices: Partial<Record<Method, Handler>> = {
  POST: withBody(OWNER, s.invoiceSchema, (ctx, input) =>
    ctx.mutate((db) => {
      const c = db.settings.company;
      if (!c.name || !c.nip || !c.address) fail(400, 'Uzupełnij dane firmy (nazwa, NIP, adres) w Ustawieniach');
      const order = input.orderId ? db.orders.find((o) => o.id === input.orderId) : undefined;
      if (input.orderId && !order) fail(400, 'Zlecenie nie istnieje');
      if (order && db.invoices.some((i) => i.orderId === order.id)) fail(409, 'To zlecenie ma już fakturę');
      if (input.clientId && !db.clients.some((x) => x.id === input.clientId)) fail(400, 'Klient nie istnieje');
      const invoice: Invoice = {
        ...input,
        ...invoiceTotals(input.items),
        id: newId('inv'),
        number: nextNumber('FV', input.issueDate, db.invoices.map((i) => i.number)),
        seller: { name: c.name, nip: c.nip, address: c.address, bankAccount: c.bankAccount },
        createdAt: nowIso(),
      };
      db.invoices.unshift(invoice);
      if (order?.status === 'delivered') Object.assign(order, { status: 'settled', updatedAt: nowIso() });
      return invoice;
    })),
  /** Mark as paid or unpaid. */
  PUT: withBody(OWNER, s.invoicePaidSchema, (ctx, { id, paidAt }) =>
    ctx.mutate((db) => {
      const inv = db.invoices.find((i) => i.id === id);
      if (!inv) fail(404, 'Faktura nie istnieje');
      return Object.assign(inv, { paidAt: paidAt || undefined });
    })),
  DELETE: byId(OWNER, (ctx, id) =>
    ctx.mutate((db) => {
      const inv = db.invoices.find((i) => i.id === id);
      if (inv?.paidAt) fail(409, 'Opłaconej faktury nie można usunąć. Najpierw cofnij płatność.');
      db.invoices = db.invoices.filter((i) => i.id !== id);
      // the order goes back to "delivered" so it can be invoiced again
      const order = inv?.orderId ? db.orders.find((o) => o.id === inv.orderId) : undefined;
      if (order?.status === 'settled') Object.assign(order, { status: 'delivered', updatedAt: nowIso() });
    })),
};

const settings: Partial<Record<Method, Handler>> = {
  PUT: withBody(OWNER, s.settingsSchema, (ctx, input) => ctx.mutate((db) => (db.settings = { ...db.settings, ...input }))),
};

const data: Partial<Record<Method, Handler>> = { GET: { roles: EVERYONE, run: (ctx) => ctx.clientData() } };

/** Resource path (without /api/) → handlers. */
export const handlers = { data, vehicles, trailers, drivers, services, costs, renew, orders, 'orders/progress': orderProgress, issues, clients, invoices, settings };
export type ResourceName = keyof typeof handlers;

/** Role check, validation, then the handler itself. */
export async function execute(handler: Handler, ctx: Ctx, raw: { body?: unknown; id?: string | null }) {
  if (!handler.roles.includes(ctx.user.role)) fail(403, 'Brak uprawnień');
  if (handler.schema) {
    const parsed = handler.schema.safeParse(raw.body);
    if (!parsed.success) fail(400, s.firstIssue(parsed.error));
    return handler.run(ctx, parsed.data as never);
  }
  if (handler !== data.GET && (!raw.id || raw.id.length > 64)) fail(400, 'Brak identyfikatora');
  return handler.run(ctx, raw.id as never);
}
