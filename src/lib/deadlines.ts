import type { DeadlineItem, DeadlineStatus, DeadlineType, Driver, Trailer, Vehicle } from '@/types/fleet';
import { daysUntil } from './dates';

export const deadlineTitle: Record<DeadlineType, string> = {
  inspection: 'Przegląd techniczny',
  oc: 'Polisa OC',
  ac: 'Polisa AC',
  ocpd: 'Polisa OCPD',
  tachograph: 'Legalizacja tachografu',
  atp: 'Certyfikat ATP',
  license: 'Prawo jazdy',
  medical: 'Badania lekarskie',
  psychological: 'Psychotesty',
  driver_card: 'Karta kierowcy',
  code95: 'Kod 95',
};

/** Where each deadline is stored. Used for listing and for renewing. */
export const deadlineFields = {
  vehicle: { inspection: 'inspectionExpiry', oc: 'ocExpiry', ac: 'acExpiry', ocpd: 'ocpdExpiry', tachograph: 'tachographCalibrationExpiry' },
  trailer: { inspection: 'inspectionExpiry', oc: 'ocExpiry', atp: 'atpExpiry' },
  driver: { license: 'licenseExpiry', medical: 'medicalCheckupExpiry', psychological: 'psychologicalCheckupExpiry', driver_card: 'driverCardExpiry', code95: 'code95Expiry' },
} as const;

/** Usual validity in years, used to suggest the next date. */
export const validityYears: Partial<Record<DeadlineType, number>> = { tachograph: 2, atp: 3, license: 5, medical: 5, psychological: 5, driver_card: 5, code95: 5 };

export function deadlineStatusFor(days: number): DeadlineStatus {
  if (days < 0) return 'expired';
  if (days <= 14) return 'critical';
  if (days <= 30) return 'warning';
  return 'valid';
}

type Target = DeadlineItem['targetType'];

function itemsFor(targetType: Target, e: Vehicle | Trailer | Driver, targetName: string, subTitle: string): DeadlineItem[] {
  return (Object.entries(deadlineFields[targetType]) as [DeadlineType, string][]).flatMap(([type, field]) => {
    const expiryDate = (e as unknown as Record<string, string | undefined>)[field];
    if (!expiryDate) return [];
    const daysRemaining = daysUntil(expiryDate);
    return [{ id: `${e.id}-${type}`, targetType, targetId: e.id, targetName, subTitle, deadlineType: type, title: deadlineTitle[type], expiryDate, daysRemaining, status: deadlineStatusFor(daysRemaining) }];
  });
}

/** All expiry dates, most urgent first. Retired vehicles and former drivers are skipped. */
export function extractAllDeadlines(vehicles: Vehicle[], trailers: Trailer[], drivers: Driver[]): DeadlineItem[] {
  return [
    ...vehicles.filter((v) => v.status !== 'out_of_service').flatMap((v) => itemsFor('vehicle', v, v.registration, `${v.brand} ${v.model}`)),
    ...trailers.filter((t) => t.status !== 'out_of_service').flatMap((t) => itemsFor('trailer', t, t.registration, `Naczepa ${t.brand}`)),
    ...drivers.filter((d) => d.status !== 'inactive').flatMap((d) => itemsFor('driver', d, `${d.firstName} ${d.lastName}`, `Kierowca, tel. ${d.phone}`)),
  ].sort((a, b) => a.daysRemaining - b.daysRemaining);
}
