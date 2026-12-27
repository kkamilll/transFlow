import type { OrderEvent, OrderEventType, TransportOrder } from '@/types/fleet';

export interface Stop {
  place: string;
  company?: string;
  address?: string;
  time?: string;
  phone?: string;
}

export const loadingStop = (o: TransportOrder): Stop => ({ place: o.loadingPlace, company: o.loadingCompany, address: o.loadingAddress, time: o.loadingTime, phone: o.loadingPhone });
export const unloadingStop = (o: TransportOrder): Stop => ({ place: o.unloadingPlace, company: o.unloadingCompany, address: o.unloadingAddress, time: o.unloadingTime, phone: o.unloadingPhone });

/** Street address when known, otherwise just the town. */
export const navigationUrl = ({ address, place }: Stop) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent([address, place].filter(Boolean).join(', '))}`;

export const phoneUrl = (phone: string) => `tel:${phone.replace(/[^+\d]/g, '')}`;

/** Details of a company used in an earlier order, newest first, so they need not be typed again. */
export function knownStop(orders: TransportOrder[], company: string): Stop | undefined {
  const name = company.trim().toLowerCase();
  if (!name) return undefined;
  return orders.flatMap((o) => [loadingStop(o), unloadingStop(o)]).find((s) => s.address && s.company?.trim().toLowerCase() === name);
}

export const hasEvent = (o: TransportOrder, type: OrderEventType) => !!o.events?.some((e) => e.type === type);

/** A delay counts until the driver reports the next step or the order is delivered. */
export function currentDelay(o: TransportOrder): OrderEvent | undefined {
  const last = o.events?.at(-1);
  return last?.type === 'delay' && (o.status === 'assigned' || o.status === 'in_transit') ? last : undefined;
}
