import type {
  CostCategory,
  DeadlineStatus,
  Role,
  DriverStatus,
  FuelType,
  OrderEventType, OrderStatus,
  ServiceType,
  TrailerStatus,
  TrailerType,
  VehicleStatus,
  VehicleType,
} from '@/types/fleet';
import type { Tone } from '@/components/ui';

type LabelMap<K extends string> = Record<K, { label: string; tone: Tone }>;

export const vehicleStatus: LabelMap<VehicleStatus> = {
  available: { label: 'Dostępny', tone: 'green' },
  in_transit: { label: 'W trasie', tone: 'blue' },
  maintenance: { label: 'Serwis', tone: 'amber' },
  out_of_service: { label: 'Wycofany', tone: 'gray' },
};

export const trailerStatus: LabelMap<TrailerStatus> = {
  available: { label: 'Na placu', tone: 'green' },
  attached: { label: 'Podpięta', tone: 'blue' },
  maintenance: { label: 'Serwis', tone: 'amber' },
  out_of_service: { label: 'Wycofana', tone: 'gray' },
};

export const driverStatus: LabelMap<DriverStatus> = {
  active: { label: 'Aktywny', tone: 'green' },
  on_leave: { label: 'Urlop', tone: 'amber' },
  sick_leave: { label: 'L4', tone: 'red' },
  inactive: { label: 'Nieaktywny', tone: 'gray' },
};

export const orderStatus: LabelMap<OrderStatus> = {
  draft: { label: 'Nowe', tone: 'gray' },
  assigned: { label: 'Przydzielone', tone: 'amber' },
  in_transit: { label: 'W trasie', tone: 'blue' },
  delivered: { label: 'Dostarczone', tone: 'green' },
  settled: { label: 'Rozliczone', tone: 'gray' },
};

export const orderEvent: Record<OrderEventType, string> = {
  arrived_loading: 'Na miejscu załadunku',
  departed: 'Załadowano, wyjazd',
  arrived_unloading: 'Na miejscu rozładunku',
  delivered: 'Dostarczono',
  delay: 'Opóźnienie',
};

export const deadlineStatus: LabelMap<DeadlineStatus> = {
  expired: { label: 'Po terminie', tone: 'red' },
  critical: { label: 'Do 14 dni', tone: 'red' },
  warning: { label: 'Do 30 dni', tone: 'amber' },
  valid: { label: 'Ważne', tone: 'green' },
};

export const vehicleType: Record<VehicleType, string> = {
  tractor: 'Ciągnik siodłowy',
  solo: 'Solówka',
  van: 'Bus',
};

export const trailerType: Record<TrailerType, string> = {
  curtainsider: 'Firanka',
  mega: 'Mega',
  reefer: 'Chłodnia',
  tipper: 'Wywrotka',
  flatbed: 'Platforma',
  tanker: 'Cysterna',
  container: 'Podkontenerowa',
};

export const fuelType: Record<FuelType, string> = { diesel: 'Olej napędowy', lng: 'LNG', electric: 'Elektryczny' };

export const serviceType: Record<ServiceType, string> = {
  inspection: 'Przegląd',
  oil_filters: 'Olej i filtry',
  tires: 'Opony',
  brakes: 'Hamulce',
  repair: 'Naprawa',
  bodywork: 'Blacharka',
  other: 'Inne',
};

export const costCategory: Record<CostCategory, string> = {
  fuel: 'Paliwo',
  toll: 'Opłaty drogowe',
  other: 'Inne',
};

export const roleLabel: Record<Role, string> = {
  owner: 'Właściciel',
  dispatcher: 'Dyspozytor',
  driver: 'Kierowca',
};

/** Safe lookup - unknown values (e.g. from old data) render as a neutral badge instead of crashing. */
export function lookup(map: Record<string, { label: string; tone: Tone }>, key: string | undefined) {
  return map[key ?? ''] ?? { label: key || '-', tone: 'gray' as Tone };
}

export function toOptions<K extends string>(map: Record<K, string | { label: string }>) {
  return (Object.keys(map) as K[]).map((value) => {
    const v = map[value];
    return { value, label: typeof v === 'string' ? v : v.label };
  });
}
