import { emptyDb } from '@/lib/core/db';
import { execute, handlers, type Ctx, type Method, type ResourceName } from '@/lib/core/handlers';
import { visibleData } from '@/lib/core/visible';
import type { DatabaseData, Role } from '@/types/fleet';

export const vehicle = { registration: 'WI 1000A', brand: 'DAF', year: 2020, type: 'tractor', mileage: 100_000, status: 'available', inspectionExpiry: '2030-01-01', ocExpiry: '2030-01-01' };
export const driver = { firstName: 'Jan', lastName: 'Testowy', phone: '+48 600 000 000', medicalCheckupExpiry: '', psychologicalCheckupExpiry: '', driverCardExpiry: '', code95Expiry: '', status: 'active' };
export const trailer = { registration: 'WI 2000P', brand: 'Krone', type: 'mega', year: 2021, status: 'available', inspectionExpiry: '', ocExpiry: '' };
export const order = { clientName: 'Klient Sp. z o.o.', loadingPlace: 'Warszawa', loadingDate: '2026-05-04', unloadingPlace: 'Berlin, DE', unloadingDate: '2026-05-06', rate: 5000, currency: 'PLN', status: 'draft' };
export const company = { name: 'Firma', nip: '1234567890', address: 'ul. Testowa 1', bankAccount: '11 2222', email: '', phone: '', invoicePlace: 'Warszawa' };
export const invoice = {
  buyer: { name: 'Klient Sp. z o.o.' }, issueDate: '2026-05-10', saleDate: '2026-05-06', dueDate: '2026-06-09', currency: 'PLN',
  items: [{ description: 'Transport', quantity: 1, netPrice: 5000, vatRate: 23 }],
};
export const doc = (n: number) => ({
  id: `doc${n}`, name: 'cmr.pdf', file: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}.pdf`, mime: 'application/pdf', size: 10, uploadedAt: '2026-05-06T10:00:00Z',
});

/** In-memory database with the real handlers on top. */
export function setup() {
  const state = { db: emptyDb() as DatabaseData, deleted: [] as string[], role: 'owner' as Role, driverId: undefined as string | undefined };
  const user = () => ({ id: 'u1', name: 'Test', role: state.role, driverId: state.driverId });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const call = async (name: ResourceName, method: Method, input?: unknown): Promise<any> => {
    const ctx: Ctx = {
      user: user(),
      read: async () => state.db,
      mutate: async (fn) => {
        const copy = structuredClone(state.db);
        const result = fn(copy);
        state.db = copy; // only reached when fn didn't throw
        return structuredClone(result);
      },
      deleteFiles: async (names) => void state.deleted.push(...names.filter((n): n is string => !!n)),
      resolveGeo: async () => ({ loadingCoords: null, unloadingCoords: null, route: null }),
      clientData: async () => visibleData(state.db, user(), { features: { email: false, gps: false, backup: false }, twoFactor: false }),
    };
    const isId = typeof input === 'string';
    return execute(handlers[name][method]!, ctx, { body: isId ? undefined : input, id: isId ? input : null });
  };
  return { state, call };
}
