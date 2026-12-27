import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadCsv } from '@/lib/csv';
import { addDays, addYears, daysUntil, formatDate, isoDate, today } from '@/lib/dates';
import { deadlineStatusFor, extractAllDeadlines } from '@/lib/deadlines';
import { conflictingOrders, formatDuration, fuelConsumption, monthlyFinance, orderMargin, orderProgress, ratePerKm } from '@/lib/finance';
import { invoiceTotals, isDomestic, isOverdue, vatLabel, vatSummary } from '@/lib/invoice-math';
import { daysLabel, matches, plural } from '@/lib/text';
import type { CostRecord, Driver, InvoiceItem, TransportOrder, Vehicle } from '@/types/fleet';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());
const at = (local: string) => vi.setSystemTime(new Date(local));

describe('dates', () => {
  it('uses the local day just after midnight', () => {
    at('2026-07-10T00:30:00');
    expect(today()).toBe('2026-07-10');
  });
  it('counts calendar days across clock changes', () => {
    at('2026-03-28T23:30:00'); // clocks go forward on 29 March 2026
    expect(daysUntil('2026-03-30')).toBe(2);
    at('2026-10-24T00:10:00'); // and back on 25 October
    expect(daysUntil('2026-10-26')).toBe(2);
    expect(daysUntil('2026-10-24')).toBe(0);
    expect(daysUntil('2026-10-23')).toBe(-1);
  });
  it('handles missing and invalid dates', () => {
    expect(daysUntil('')).toBe(9999);
    expect(daysUntil('bzdura')).toBe(9999);
    expect(formatDate()).toBe('-');
  });
  it('adds days and years', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addYears('2028-02-29', 1)).toBe('2029-02-28');
    expect(isoDate(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(formatDate('2026-01-05')).toBe('05.01.2026');
  });
});

describe('deadlines', () => {
  it('maps days to a status', () => {
    expect([-1, 0, 14, 15, 30, 31].map(deadlineStatusFor)).toEqual(['expired', 'critical', 'critical', 'warning', 'warning', 'valid']);
  });
  it('sorts by urgency and skips retired vehicles and former drivers', () => {
    at('2026-05-01T12:00:00');
    const v = { id: 'v1', registration: 'A', brand: 'B', model: 'C', status: 'available', inspectionExpiry: '2026-06-01', ocExpiry: '2026-05-03' } as Vehicle;
    const d = { id: 'd1', firstName: 'J', lastName: 'T', phone: '1', status: 'active', licenseExpiry: '2026-04-30' } as Driver;
    const list = extractAllDeadlines([v, { ...v, id: 'v2', status: 'out_of_service' }], [], [d, { ...d, id: 'd2', status: 'inactive' }]);
    expect(list.map((x) => x.id)).toEqual(['d1-license', 'v1-oc', 'v1-inspection']);
  });
});

describe('text', () => {
  it('searches without Polish letters, in any word order', () => {
    expect(matches('lodz zolty', 'Żółty', 'Łódź')).toBe(true);
    expect(matches('krakow', 'Łódź', undefined)).toBe(false);
  });
  it('uses Polish plural forms', () => {
    expect([1, 2, 5, 12, 22, 25].map((n) => plural(n, 'faktura', 'faktury', 'faktur'))).toEqual(['1 faktura', '2 faktury', '5 faktur', '12 faktur', '22 faktury', '25 faktur']);
    expect([-1, 0, 1, 5].map(daysLabel)).toEqual(['1 dzień po terminie', 'dziś', 'jutro', 'za 5 dni']);
  });
});

describe('finance', () => {
  const o = { id: 'o1', status: 'in_transit', loadingDate: '2026-05-04', unloadingDate: '2026-05-06', rate: 1000, currency: 'EUR', assignedVehicleId: 'v1', route: { distanceKm: 500, durationH: 6, geometry: [] } } as unknown as TransportOrder;
  const fuel = (c: Partial<CostRecord>) => ({ vehicleId: 'v1', category: 'fuel', amount: 100, ...c }) as CostRecord;

  it('measures consumption between full tanks, including partial refuelling', () => {
    const costs = [
      fuel({ date: '2026-05-01', liters: 500, mileage: 1000 }),
      fuel({ date: '2026-05-02', liters: 100, mileage: 1500, fullTank: false }),
      fuel({ date: '2026-05-03', liters: 200, mileage: 2000 }),
      fuel({ date: '2026-05-04', liters: 50, mileage: 2100, fullTank: false }),
    ];
    expect(fuelConsumption(costs, 'v1')).toBeCloseTo(30);
    expect(fuelConsumption(costs.slice(0, 2), 'v1')).toBeNull();
  });
  it('converts EUR and subtracts booked costs', () => {
    expect(orderMargin(o, [fuel({ orderId: 'o1', amount: 300 }), fuel({ orderId: 'x' })])).toEqual({ cost: 300, margin: 4000 });
    expect(ratePerKm(o)).toBe('2,00 €/km');
  });
  it('rounds minutes up to a full hour', () => {
    expect(formatDuration(1.999)).toBe('2 h');
    expect(formatDuration(6.5)).toBe('6 h 30 min');
  });
  it('estimates progress only for orders on the road', () => {
    at('2026-05-05T12:00:00');
    expect(orderProgress(o)).toBeCloseTo(0.5);
    expect(orderProgress({ ...o, status: 'draft' })).toBeNull();
    at('2026-06-01T12:00:00');
    expect(orderProgress(o)).toBe(0.95);
  });
  it('finds overlapping orders, but allows reloading on the unloading day', () => {
    const plan = (loadingDate: string, unloadingDate: string) => conflictingOrders({ assignedVehicleId: 'v1', loadingDate, unloadingDate }, [o]).length;
    expect(plan('2026-05-05', '2026-05-07')).toBe(1);
    expect(plan('2026-05-06', '2026-05-08')).toBe(0);
    expect(conflictingOrders({ ...o }, [o])).toEqual([]);
  });
  it('puts revenue and costs in the right month', () => {
    at('2026-05-31T12:00:00');
    const m = monthlyFinance({ orders: [{ ...o, status: 'delivered' }], services: [], costs: [fuel({ date: '2026-04-30' })], vehicles: [] }, 3);
    expect(m.map((x) => [x.key, x.revenue, x.cost])).toEqual([['2026-03', 0, 0], ['2026-04', 0, 100], ['2026-05', 4300, 0]]);
  });
});

describe('invoices', () => {
  const item = (quantity: number, netPrice: number, vatRate: number): InvoiceItem => ({ description: 'x', unit: 'szt.', quantity, netPrice, vatRate }) as InvoiceItem;
  it('rounds every line to the grosz', () => {
    expect(invoiceTotals([item(3, 33.335, 23), item(1, 1.005, 23)])).toEqual({ totalNet: 101.02, totalVat: 23.23, totalGross: 124.25 });
  });
  it('charges no VAT outside its scope and groups by rate', () => {
    expect(vatSummary([item(1, 100, 23), item(1, 50, -1), item(1, 100, 23)])).toEqual([
      { rate: 23, totalNet: 200, totalVat: 46, totalGross: 246 },
      { rate: -1, totalNet: 50, totalVat: 0, totalGross: 50 },
    ]);
    expect(vatLabel(-1)).toBe('np.');
  });
  it('recognises domestic transport', () => {
    const d = (loadingPlace: string, unloadingPlace: string) => isDomestic({ loadingPlace, unloadingPlace });
    expect(d('Warszawa', 'Poznań, PL')).toBe(true);
    expect(d('Warszawa', 'Berlin, DE')).toBe(false);
  });
  it('is overdue the day after the due date', () => {
    expect(isOverdue({ dueDate: '2026-05-01' }, '2026-05-01')).toBe(false);
    expect(isOverdue({ dueDate: '2026-05-01' }, '2026-05-02')).toBe(true);
    expect(isOverdue({ dueDate: '2026-05-01', paidAt: '2026-05-09' }, '2026-05-10')).toBe(false);
  });
});

describe('CSV', () => {
  it('neutralises formulas and quotes cells', async () => {
    let blob: Blob | undefined;
    vi.stubGlobal('document', { createElement: () => ({ click() {} }) });
    vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => ((blob = b as Blob), 'blob:x'));
    downloadCsv('x.csv', [{ a: '=HYPERLINK("x")', b: 1.5 }], [['A', (r) => r.a], ['B', (r) => r.b]]);
    expect(await blob!.text()).toContain(`"A";"B"\r\n"'=HYPERLINK(""x"")";"1,5"`);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
});
