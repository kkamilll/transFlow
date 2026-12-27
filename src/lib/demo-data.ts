import type { Client, CostRecord, DatabaseData, Driver, Invoice, RouteInfo, ServiceRecord, Trailer, TransportOrder, Vehicle } from '@/types/fleet';
import { addDays, today } from './dates';
import { round2 } from './invoice-math';
import routes from './demo-routes.json';

/** Fictional sample company. All dates are relative to today, so the demo always looks current. */
export function demoData(): Omit<DatabaseData, 'users' | 'meta'> {
  const now = today();
  const day = (offset: number) => addDays(now, offset);
  const stamps = { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  const createdAt = stamps.createdAt;

  const vehicle = (v: Partial<Vehicle> & Pick<Vehicle, 'id' | 'registration' | 'brand' | 'model' | 'year' | 'mileage'>): Vehicle => ({
    type: 'tractor', fuelType: 'diesel', status: 'available', vin: '', inspectionDate: '', inspectionExpiry: '', ocNumber: '', ocInsurer: '', ocExpiry: '', ocCost: 0, ...stamps, ...v,
  });
  const vehicles: Vehicle[] = [
    vehicle({
      id: 'veh-1', registration: 'WI 4892A', brand: 'Scania', model: '500S', year: 2022, vin: 'YS2R4X20002891402', mileage: 268400, averageFuelConsumption: 27.4,
      status: 'in_transit', assignedDriverId: 'drv-1', assignedTrailerId: 'trl-1', inspectionExpiry: day(45),
      ocNumber: 'OC/2026/8912', ocInsurer: 'PZU', ocExpiry: day(12), ocCost: 5400, acNumber: 'AC/2026/1123', acInsurer: 'PZU', acExpiry: day(12), acCost: 11800,
      ocpdExpiry: day(190), tachographCalibrationExpiry: day(80), notes: 'Trasy międzynarodowe PL–DE–NL.',
    }),
    vehicle({
      id: 'veh-2', registration: 'DW 301PL', brand: 'Volvo', model: 'FH 500', year: 2023, vin: 'YV2RT40A5NA829141', mileage: 174200, averageFuelConsumption: 25.8,
      status: 'in_transit', assignedDriverId: 'drv-2', assignedTrailerId: 'trl-2', inspectionExpiry: day(10),
      ocNumber: 'OC/2026/9812', ocInsurer: 'Warta', ocExpiry: day(160), ocCost: 5100, acInsurer: 'Warta', acExpiry: day(160), acCost: 12400,
      ocpdExpiry: day(190), tachographCalibrationExpiry: day(-3), notes: 'Kontrakt serwisowy do 2028 roku.',
    }),
    vehicle({
      id: 'veh-3', registration: 'PO 772CX', brand: 'DAF', model: 'XG+ 480', year: 2023, vin: 'XLRTE48MS0G389104', mileage: 139500, averageFuelConsumption: 26.2,
      assignedDriverId: 'drv-3', assignedTrailerId: 'trl-3', inspectionExpiry: day(185), ocNumber: 'OC/2026/4412', ocInsurer: 'Ergo Hestia', ocExpiry: day(110), ocCost: 4950,
      ocpdExpiry: day(190), tachographCalibrationExpiry: day(240),
    }),
    vehicle({
      id: 'veh-4', registration: 'KR 510MN', brand: 'MAN', model: 'TGX 18.510', year: 2021, vin: 'WMA06XZZ8LP190284', mileage: 382000, averageFuelConsumption: 28.1,
      status: 'maintenance', inspectionExpiry: day(165), ocNumber: 'OC/2026/1092', ocInsurer: 'Allianz', ocExpiry: day(25), ocCost: 5200, tachographCalibrationExpiry: day(140),
      notes: 'W warsztacie: wymiana tarcz i klocków hamulcowych.',
    }),
    vehicle({
      id: 'veh-5', registration: 'GD 812EE', brand: 'Mercedes-Benz', model: 'Actros 1845', year: 2020, vin: 'WDB9634031L890123', mileage: 440200, averageFuelConsumption: 27.9,
      assignedDriverId: 'drv-4', assignedTrailerId: 'trl-4', inspectionExpiry: day(95), ocNumber: 'OC/2026/7731', ocInsurer: 'Generali', ocExpiry: day(95), ocCost: 5600, ocpdExpiry: day(190), tachographCalibrationExpiry: day(115),
    }),
    vehicle({
      id: 'veh-6', registration: 'WA 9033K', brand: 'Iveco', model: 'Daily 35S18', year: 2022, type: 'van', vin: 'ZCFC735A705410982', mileage: 96300, averageFuelConsumption: 11.5,
      inspectionExpiry: day(245), ocNumber: 'OC/2026/2204', ocInsurer: 'Link4', ocExpiry: day(180), ocCost: 2900,
    }),
  ];

  const trailer = (t: Partial<Trailer> & Pick<Trailer, 'id' | 'registration' | 'brand' | 'type' | 'year'>): Trailer => ({
    vin: '', status: 'attached', inspectionExpiry: '', ocNumber: '', ocInsurer: '', ocExpiry: '', ocCost: 0, ...stamps, ...t,
  });
  const trailers: Trailer[] = [
    trailer({ id: 'trl-1', registration: 'WI 7721P', brand: 'Schmitz Cargobull', type: 'curtainsider', year: 2021, currentVehicleId: 'veh-1', inspectionExpiry: day(65), ocInsurer: 'PZU', ocExpiry: day(20), ocCost: 850 }),
    trailer({ id: 'trl-2', registration: 'DW 8831T', brand: 'Schmitz Cargobull', type: 'reefer', year: 2022, currentVehicleId: 'veh-2', inspectionExpiry: day(140), ocInsurer: 'Warta', ocExpiry: day(160), ocCost: 1100, atpExpiry: day(18) }),
    trailer({ id: 'trl-3', registration: 'PO 1109M', brand: 'Krone', type: 'mega', year: 2020, currentVehicleId: 'veh-3', inspectionExpiry: day(120), ocInsurer: 'Ergo Hestia', ocExpiry: day(110), ocCost: 900 }),
    trailer({ id: 'trl-4', registration: 'GD 4492X', brand: 'Wielton', type: 'curtainsider', year: 2021, currentVehicleId: 'veh-5', inspectionExpiry: day(210), ocInsurer: 'Generali', ocExpiry: day(75), ocCost: 980 }),
  ];

  const driver = (d: Partial<Driver> & Pick<Driver, 'id' | 'firstName' | 'lastName' | 'phone'>): Driver => ({
    email: '', drivingLicenseNumber: '', drivingLicenseCategories: ['B', 'C', 'C+E'], licenseExpiry: day(700), medicalCheckupExpiry: day(380), psychologicalCheckupExpiry: day(380),
    driverCardExpiry: day(420), code95Expiry: day(400), status: 'active', ...stamps, ...d,
  });
  const drivers: Driver[] = [
    driver({ id: 'drv-1', firstName: 'Jan', lastName: 'Kowalski', phone: '+48 600 000 001', email: 'jan@example.com', medicalCheckupExpiry: day(14), assignedVehicleId: 'veh-1' }),
    driver({ id: 'drv-2', firstName: 'Tomasz', lastName: 'Nowak', phone: '+48 600 000 002', email: 'tomasz@example.com', drivingLicenseCategories: ['B', 'C', 'C+E', 'ADR'], driverCardExpiry: day(28), assignedVehicleId: 'veh-2', notes: 'Uprawnienia ADR.' }),
    driver({ id: 'drv-3', firstName: 'Piotr', lastName: 'Wiśniewski', phone: '+48 600 000 003', email: 'piotr@example.com', code95Expiry: day(8), assignedVehicleId: 'veh-3', notes: 'Zapisany na szkolenie okresowe.' }),
    driver({ id: 'drv-4', firstName: 'Marcin', lastName: 'Kamiński', phone: '+48 600 000 004', email: 'marcin@example.com', assignedVehicleId: 'veh-5' }),
  ];

  const client = (id: string, name: string, address: string, paymentDays: number, country = 'Polska', nip = '0000000000'): Client => ({ id, name, address, paymentDays, country, nip, email: `${id}@example.com`, phone: '', ...stamps });
  const clients: Client[] = [
    client('cli-1', 'Elmont Podzespoły Sp. z o.o.', 'ul. Przykładowa 5, 02-231 Warszawa', 30),
    client('cli-2', 'Noord Fresh B.V.', 'Voorbeeldstraat 12, 3089 Rotterdam', 45, 'Holandia', 'NL000000000B00'),
    client('cli-3', 'Wagotech S.A.', 'ul. Fabryczna 46, 61-001 Poznań', 21),
    client('cli-4', 'Baltmebel Sp. z o.o.', 'ul. Stolarska 8, 80-001 Gdańsk', 14),
  ];

  /* ---- current orders ---- */
  const route = (r: { distanceKm: number; durationH: number; geometry: number[][] }) => r as RouteInfo;
  const order = (o: Omit<TransportOrder, 'orderNumber' | 'clientName' | 'currency' | 'createdAt' | 'updatedAt'>): TransportOrder => ({
    orderNumber: '', currency: 'PLN', clientName: clients.find((c) => c.id === o.clientId)!.name, ...stamps, ...o,
  });
  const current: TransportOrder[] = [
    order({ id: 'ord-1', clientId: 'cli-1', loadingPlace: 'Warszawa, Polska', loadingCompany: 'Elmont, magazyn wysyłek', loadingAddress: 'ul. Jutrzenki 100, 02-230', loadingTime: '7:00–10:00', loadingPhone: '+48 600 000 011', loadingDate: day(-1), unloadingPlace: 'Stuttgart, Niemcy', unloadingCompany: 'Elektro Montage GmbH (demo)', unloadingAddress: 'Ulmer Straße 200, 70188', unloadingTime: '8:00', unloadingPhone: '+49 000 000 001', unloadingDate: day(2), cargoDescription: 'Komponenty elektroniczne, 22 palety', cargoWeightKg: 14500, rate: 6900, assignedVehicleId: 'veh-1', assignedDriverId: 'drv-1', status: 'in_transit', route: route(routes.stuttgart), notes: 'Dostawa na godz. 8:00.' }),
    order({ id: 'ord-2', clientId: 'cli-2', loadingPlace: 'Wrocław, Polska', loadingCompany: 'Chłodnia Zachód (demo)', loadingAddress: 'ul. Fabryczna 10, 53-609', loadingTime: '6:00–9:00', loadingPhone: '+48 600 000 012', loadingDate: day(-1), unloadingPlace: 'Rotterdam, Holandia', unloadingCompany: 'Noord Fresh, dok 4', unloadingAddress: 'Waalhaven Zuidzijde 10, 3089 JH', unloadingTime: '6:00–14:00', unloadingPhone: '+31 000 000 002', unloadingDate: day(1), cargoDescription: 'Produkty chłodzone, +4 °C', cargoWeightKg: 19800, rate: 7400, assignedVehicleId: 'veh-2', assignedDriverId: 'drv-2', status: 'in_transit', route: route(routes.rotterdam), notes: 'Wymagany wydruk z termografu.' }),
    order({ id: 'ord-3', clientId: 'cli-3', loadingPlace: 'Poznań, Polska', loadingCompany: 'Wagotech, hala B', loadingAddress: 'ul. Główna 50, 61-005', loadingTime: '9:00–13:00', loadingPhone: '+48 600 000 013', loadingDate: day(2), unloadingPlace: 'Bratysława, Słowacja', unloadingCompany: 'Auto Diely (demo)', unloadingAddress: 'Stará Vajnorská 10, 831 04', unloadingTime: '7:00–15:00', unloadingPhone: '+421 000 000 003', unloadingDate: day(4), cargoDescription: 'Części blacharskie i wiązki kablowe', cargoWeightKg: 11200, rate: 4300, assignedVehicleId: 'veh-3', assignedDriverId: 'drv-3', status: 'assigned', route: route(routes.bratyslawa), notes: 'Załadunek bokiem.' }),
    order({ id: 'ord-4', clientId: 'cli-4', loadingPlace: 'Gdańsk, Polska', loadingCompany: 'Baltmebel, magazyn', loadingAddress: 'ul. Kontenerowa 5, 80-601', loadingTime: '8:00–14:00', loadingPhone: '+48 600 000 014', loadingDate: day(5), unloadingPlace: 'Wilno, Litwa', unloadingCompany: 'Baldų Centras (demo)', unloadingAddress: 'Savanorių pr. 100, 03150', unloadingTime: '9:00–16:00', unloadingPhone: '+370 000 000 04', unloadingDate: day(6), cargoDescription: 'Meble w paczkach', cargoWeightKg: 9000, rate: 4100, status: 'draft', route: route(routes.wilno) }),
  ];

  /* ---- half a year of history ---- */
  const lanes = [
    { client: 0, from: 'Warszawa, Polska', to: 'Berlin, Niemcy', km: 575, h: 6, cargo: 'Podzespoły, 18 palet' },
    { client: 1, from: 'Wrocław, Polska', to: 'Amsterdam, Holandia', km: 1010, h: 10.5, cargo: 'Produkty chłodzone' },
    { client: 2, from: 'Poznań, Polska', to: 'Praga, Czechy', km: 390, h: 5.1, cargo: 'Części blacharskie' },
    { client: 3, from: 'Gdańsk, Polska', to: 'Kowno, Litwa', km: 480, h: 7, cargo: 'Meble w paczkach' },
    { client: 0, from: 'Katowice, Polska', to: 'Norymberga, Niemcy', km: 720, h: 7.4, cargo: 'Silniki elektryczne' },
  ];
  const crew = [['veh-1', 'drv-1'], ['veh-2', 'drv-2'], ['veh-3', 'drv-3'], ['veh-5', 'drv-4']];
  const history = Array.from({ length: 48 }, (_, i): TransportOrder => {
    const lane = lanes[(i * 3 + Math.floor(i / 5)) % lanes.length];
    const [assignedVehicleId, assignedDriverId] = crew[i % crew.length];
    const unloading = day(-184 + Math.round(i * 3.8));
    return order({
      id: `ord-h${i + 1}`, clientId: clients[lane.client].id, loadingPlace: lane.from, unloadingPlace: lane.to, loadingDate: addDays(unloading, -2), unloadingDate: unloading,
      cargoDescription: lane.cargo, cargoWeightKg: 9000 + ((i * 1700) % 13000), rate: Math.round((lane.km * (5.6 + (i % 4) * 0.3) + 900) / 50) * 50,
      assignedVehicleId, assignedDriverId, status: i >= 46 ? 'delivered' : 'settled', route: { distanceKm: lane.km, durationH: lane.h, geometry: [] },
    });
  });
  const numbered = (prefix: string, dates: string[]) => {
    const used = new Map<string, number>();
    return dates.map((date) => {
      const month = date.slice(0, 7);
      used.set(month, (used.get(month) ?? 0) + 1);
      return `${prefix}/${month.replace('-', '/')}/${String(used.get(month)).padStart(3, '0')}`;
    });
  };
  const chronological = [...history, ...current];
  numbered('ZL', chronological.map((o) => (o.loadingDate < now ? o.loadingDate : now))).forEach((n, i) => (chronological[i].orderNumber = n));

  /* ---- invoices for settled orders ---- */
  const company = { name: 'transFlow Demo Sp. z o.o.', nip: '0000000000', address: 'ul. Transportowa 1, 00-001 Warszawa', bankAccount: 'PL00 0000 0000 0000 0000 0000 0000', email: 'biuro@example.com', phone: '+48 600 000 000', invoicePlace: 'Warszawa' };
  const settled = history.filter((o) => o.status === 'settled').slice(-24);
  const numbers = numbered('FV', settled.map((o) => addDays(o.unloadingDate, 1)));
  const invoices = settled.map((o, i): Invoice => {
    const c = clients.find((x) => x.id === o.clientId)!;
    const issueDate = addDays(o.unloadingDate, 1);
    const dueDate = addDays(issueDate, c.paymentDays);
    const vatRate = c.country === 'Polska' ? 23 : -1;
    const totalVat = vatRate > 0 ? round2(o.rate * 0.23) : 0;
    const late = i === settled.length - 6; // one client is late with a payment
    const settledOn = addDays(dueDate, -2);
    return {
      id: `inv-${i + 1}`, number: numbers[i], orderId: o.id, clientId: c.id,
      seller: { name: company.name, nip: company.nip, address: company.address, bankAccount: company.bankAccount },
      buyer: { name: c.name, nip: c.nip, address: c.address, country: c.country },
      issueDate, saleDate: o.unloadingDate, dueDate: late ? day(-4) : dueDate, currency: 'PLN',
      items: [{ description: `Usługa transportowa: ${o.loadingPlace} → ${o.unloadingPlace}`, quantity: 1, unit: 'usł.', netPrice: o.rate, vatRate }],
      totalNet: o.rate, totalVat, totalGross: round2(o.rate + totalVat),
      paidAt: !late && settledOn <= now ? settledOn : undefined, notes: `Zlecenie ${o.orderNumber}`, createdAt,
    };
  }).reverse();

  /* ---- costs: refuelling with odometer readings, tolls per order ---- */
  const stations = ['Konin', 'Berlin', 'Legnica', 'Września', 'Świecko'];
  const burn: Record<string, number> = { 'veh-1': 27.9, 'veh-2': 26.1, 'veh-3': 26.4, 'veh-5': 31.6 };
  const costs: CostRecord[] = [
    ...Object.entries(burn).flatMap(([vehicleId, l100], v) =>
      Array.from({ length: 15 }, (_, i): CostRecord => {
        const km = 1650;
        const liters = Math.round((km * l100) / 100 + ((i * 13) % 30) - 15);
        return { id: `cost-f${v}-${i}`, vehicleId, date: day(-2 - v - i * 12), category: 'fuel', liters, amount: round2(liters * 5.05), mileage: vehicles.find((x) => x.id === vehicleId)!.mileage - i * km, fullTank: true, driverId: i < 3 ? crew.find(([veh]) => veh === vehicleId)?.[1] : undefined, description: `Stacja paliw, ${stations[(i + v) % stations.length]}`, createdAt };
      })),
    ...chronological.filter((o) => o.assignedVehicleId && o.loadingDate <= now).map((o, i): CostRecord => ({
      id: `cost-t${i}`, vehicleId: o.assignedVehicleId!, orderId: o.id, date: o.loadingDate, category: 'toll', amount: Math.round((o.route?.distanceKm ?? 500) * 0.62), description: 'e-TOLL i autostrady', createdAt,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  const service = (id: string, targetId: string, offset: number, serviceType: ServiceRecord['serviceType'], description: string, workshopName: string, costNetto: number, mileageAtService?: number): ServiceRecord => {
    const isVehicle = targetId.startsWith('veh');
    return { id, targetType: isVehicle ? 'vehicle' : 'trailer', targetId, targetRegistration: (isVehicle ? vehicles : trailers).find((x) => x.id === targetId)!.registration, date: day(offset), serviceType, description, workshopName, costNetto, costBrutto: round2(costNetto * 1.23), mileageAtService, createdAt };
  };
  const services: ServiceRecord[] = [
    service('srv-1', 'veh-4', -2, 'brakes', 'Wymiana tarcz i klocków na obu osiach', 'Truck Serwis Kraków', 6400, 382000),
    service('srv-2', 'veh-1', -28, 'oil_filters', 'Duży przegląd okresowy: olej i komplet filtrów', 'Truck Serwis Nadarzyn', 3850, 264500),
    service('srv-3', 'trl-2', -45, 'inspection', 'Serwis agregatu chłodniczego, próba szczelności', 'Chłodnictwo Poznań', 2100),
    service('srv-4', 'veh-2', -80, 'tires', 'Wymiana 4 opon napędowych 315/70 R22.5', 'Opony TIR Wrocław', 9600, 163200),
    service('srv-5', 'veh-5', -118, 'repair', 'Naprawa układu AdBlue', 'Truck Serwis Gdańsk', 4300, 424000),
  ];

  return {
    vehicles, trailers, drivers, clients, services, costs, invoices,
    orders: chronological.reverse(),
    issues: [{ id: 'iss-1', vehicleId: 'veh-1', driverId: 'drv-1', reportedBy: 'Jan Kowalski', description: 'Zapala się kontrolka ciśnienia w lewej tylnej oponie', status: 'open', createdAt }],
    settings: { company, reminderEmails: [] },
  };
}
