import { addYears, today } from './dates';
import type { CostRecord, DatabaseData, ServiceRecord, TransportOrder } from '@/types/fleet';

type FinanceData = Pick<DatabaseData, 'orders' | 'services' | 'costs' | 'vehicles'>;

/** Fixed EUR→PLN rate for summaries (shown as a caveat on charts). */
export const EUR_RATE = 4.3;

export const isDone = (o: TransportOrder) => o.status === 'delivered' || o.status === 'settled';
export const toPln = (o: TransportOrder) => (o.currency === 'EUR' ? o.rate * EUR_RATE : o.rate);

export interface MonthPoint {
  key: string; // YYYY-MM
  label: string;
  revenue: number;
  cost: number;
}

const serviceCost = (list: ServiceRecord[]) => list.reduce((s, x) => s + (x.costNetto || 0), 0);
const runningCost = (list: CostRecord[]) => list.reduce((s, x) => s + (x.amount || 0), 0);

/** Revenue (completed orders, by unloading date) and costs (service + fuel/tolls/other) for the last N months. */
export function monthlyFinance(data: FinanceData, months = 6): MonthPoint[] {
  const now = new Date();
  return Array.from({ length: months }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (months - 1 - i), 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    return {
      key,
      label: d.toLocaleDateString('pl-PL', { month: 'short' }).replace('.', ''),
      revenue: data.orders.filter((o) => isDone(o) && o.unloadingDate.startsWith(key)).reduce((s, o) => s + toPln(o), 0),
      cost: serviceCost(data.services.filter((s) => s.date.startsWith(key))) + runningCost(data.costs.filter((c) => c.date.startsWith(key))),
    };
  });
}

export const usesEur = (data: Pick<DatabaseData, 'orders'>) => data.orders.some((o) => o.currency === 'EUR' && isDone(o));

export interface VehicleResult {
  id: string;
  registration: string;
  revenue: number;
  cost: number;
}

/** Per-vehicle revenue and costs over the last 12 months. */
export function vehicleResults(data: FinanceData): VehicleResult[] {
  const from = addYears(today(), -1);
  return data.vehicles
    .map((v) => ({
      id: v.id,
      registration: v.registration,
      revenue: data.orders.filter((o) => o.assignedVehicleId === v.id && isDone(o) && o.unloadingDate >= from).reduce((s, o) => s + toPln(o), 0),
      cost:
        serviceCost(data.services.filter((s) => s.targetType === 'vehicle' && s.targetId === v.id && s.date >= from)) +
        runningCost(data.costs.filter((c) => c.vehicleId === v.id && c.date >= from)),
    }))
    .sort((a, b) => b.revenue - b.cost - (a.revenue - a.cost));
}

export const compactPln = (n: number) =>
  Math.abs(n) >= 1000 ? `${(n / 1000).toLocaleString('pl-PL', { maximumFractionDigits: 1 })} tys.` : `${Math.round(n)}`;

/** Rate per kilometre, e.g. "4,12 zł/km" — null without a road distance. */
export function ratePerKm(o: TransportOrder): string | null {
  if (!o.route?.distanceKm) return null;
  const v = o.rate / o.route.distanceKm;
  return `${v.toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${o.currency === 'EUR' ? '€' : 'zł'}/km`;
}

export const formatDuration = (h: number) => {
  const total = Math.round(h * 60);
  const hours = Math.floor(total / 60);
  const min = total % 60;
  return min ? `${hours} h ${min} min` : `${hours} h`;
};

/**
 * Average fuel consumption (l/100 km), measured between the first and the last full tank with
 * an odometer reading. Fuel from the first one was burned before the measured distance; partial
 * refuelling in between is included in the total.
 */
export function fuelConsumption(costs: CostRecord[], vehicleId: string): number | null {
  const fills = costs
    .filter((c) => c.vehicleId === vehicleId && c.category === 'fuel' && c.liters)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.mileage ?? 0) - (b.mileage ?? 0));
  const isFull = (c: CostRecord) => !!c.mileage && c.fullTank !== false;
  const first = fills.findIndex(isFull);
  const last = fills.findLastIndex(isFull);
  if (first === -1 || last <= first) return null;
  const km = fills[last].mileage! - fills[first].mileage!;
  const liters = fills.slice(first + 1, last + 1).reduce((s, c) => s + c.liters!, 0);
  return km > 0 ? (liters / km) * 100 : null;
}

/** Costs of a settled order are closed for the driver; the office can still change them. */
export const isCostClosed = (orderId: string | undefined, orders: TransportOrder[]) => !!orderId && orders.some((o) => o.id === orderId && o.status === 'settled');

/** Order margin: rate (PLN) minus costs booked to the order. */
export function orderMargin(order: TransportOrder, costs: CostRecord[]) {
  const cost = runningCost(costs.filter((c) => c.orderId === order.id));
  return { cost, margin: toPln(order) - cost };
}

/** Whole amounts for summaries: "12 400 zł". */
export function formatCurrency(amount = 0, currency = 'PLN'): string {
  return new Intl.NumberFormat('pl-PL', { style: 'currency', currency, maximumFractionDigits: 0, useGrouping: 'always' }).format(amount);
}

/** Exact amounts for invoices: "12 400,00 zł". */
export const formatMoney = (amount: number, currency = 'PLN') =>
  new Intl.NumberFormat('pl-PL', { style: 'currency', currency, minimumFractionDigits: 2, useGrouping: 'always' }).format(amount);

/** Estimated progress (0..1) between loading at 8:00 and unloading at 16:00, from dates only. */
export function orderProgress(o: TransportOrder): number | null {
  if (o.status !== 'in_transit') return null;
  const start = new Date(`${o.loadingDate}T08:00`).getTime();
  const end = new Date(`${o.unloadingDate}T16:00`).getTime();
  const t = end > start ? (Date.now() - start) / (end - start) : 0.5;
  return Math.min(0.95, Math.max(0.05, t));
}

/** Other open orders that use the same vehicle or driver on overlapping days. */
export function conflictingOrders(
  o: { id?: string; assignedVehicleId?: string; assignedDriverId?: string; loadingDate?: string; unloadingDate?: string },
  orders: TransportOrder[],
) {
  const { loadingDate: from, unloadingDate: to } = o;
  if (!from || !to) return [];
  return orders.filter(
    (x) =>
      x.id !== o.id &&
      !isDone(x) &&
      ((!!o.assignedVehicleId && x.assignedVehicleId === o.assignedVehicleId) || (!!o.assignedDriverId && x.assignedDriverId === o.assignedDriverId)) &&
      // a new loading on the day of the previous unloading is normal
      x.loadingDate < to && from < x.unloadingDate,
  );
}
