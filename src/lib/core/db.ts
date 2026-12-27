import type { DatabaseData, Settings } from '@/types/fleet';

export const defaultSettings = (): Settings => ({
  company: { name: '', nip: '', address: '', bankAccount: '', email: '', phone: '', invoicePlace: '' },
  reminderEmails: [],
});

export const emptyDb = (): DatabaseData => ({
  vehicles: [], trailers: [], drivers: [], services: [], orders: [],
  clients: [], costs: [], invoices: [], issues: [], users: [],
  settings: defaultSettings(),
  meta: {},
});

/** Older data files lack newer collections: fill them in. */
export function normalize(parsed: Partial<DatabaseData>): DatabaseData {
  const base = emptyDb();
  const settings = parsed.settings ?? base.settings;
  return {
    ...base,
    ...parsed,
    settings: { ...base.settings, ...settings, company: { ...base.settings.company, ...settings.company } },
    meta: parsed.meta ?? {},
  };
}

export const newId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;
export const nowIso = () => new Date().toISOString();
