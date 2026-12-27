import type { ClientData, DatabaseData, PublicUser, Session, TransportOrder, User } from '@/types/fleet';

export const publicUser = (u: User): PublicUser => ({
  id: u.id, login: u.login, name: u.name, role: u.role, driverId: u.driverId, active: u.active, createdAt: u.createdAt, twoFactor: !!u.totpSecret,
});

/** An order as its driver sees it: no rate and no client record. */
export const orderForDriver = (o: TransportOrder): TransportOrder => ({ ...o, rate: 0, clientId: undefined });

/**
 * The slice of the database a user may see. Never contains password hashes or 2FA secrets.
 * - owner: everything
 * - dispatcher: operations, without invoices, accounts, bank details and reminder addresses
 * - driver: own orders (without rates), own vehicles, own reports and costs they entered
 */
export function visibleData(db: DatabaseData, user: Session, extra: { features: ClientData['features']; twoFactor: boolean }): ClientData {
  const me = { ...user, twoFactor: extra.twoFactor };
  const { users, meta, ...rest } = db;
  const { features } = extra;

  if (user.role === 'owner') {
    return { ...rest, users: users.map(publicUser), me, features: { ...features, lastBackup: meta.lastBackup, lastReminder: meta.lastReminder } };
  }
  const settings = { company: { ...db.settings.company, bankAccount: '' }, reminderEmails: [] };
  if (user.role === 'dispatcher') return { ...rest, settings, invoices: [], users: [], me, features };

  const orders = db.orders.filter((o) => user.driverId && o.assignedDriverId === user.driverId).map(orderForDriver);
  const vehicleIds = new Set([
    ...orders.map((o) => o.assignedVehicleId),
    ...db.vehicles.filter((v) => user.driverId && v.assignedDriverId === user.driverId).map((v) => v.id),
  ]);
  const vehicles = db.vehicles
    .filter((v) => vehicleIds.has(v.id))
    .map((v) => ({ ...v, ocCost: 0, acCost: undefined, documents: [], notes: undefined }));
  const trailerIds = new Set(vehicles.map((v) => v.assignedTrailerId));

  return {
    vehicles,
    trailers: db.trailers.filter((t) => trailerIds.has(t.id)).map((t) => ({ ...t, ocCost: 0, documents: [], notes: undefined })),
    drivers: db.drivers.filter((d) => d.id === user.driverId).map((d) => ({ ...d, notes: undefined })), // office notes stay in the office
    orders,
    services: [], clients: [], invoices: [], users: [],
    costs: db.costs.filter((c) => user.driverId && c.driverId === user.driverId),
    issues: db.issues.filter((i) => user.driverId && i.driverId === user.driverId),
    settings,
    me,
    features: { email: false, gps: false, backup: false },
  };
}
