'use client';

import { useState } from 'react';
import { Container, Plus, Truck } from 'lucide-react';
import type { Trailer, Vehicle } from '@/types/fleet';
import { matches } from '@/lib/text';
import type { ViewProps } from '../types';
import { lookup, trailerStatus, trailerType, vehicleStatus, vehicleType } from '@/lib/labels';
import { Badge, Button, DataTable, EmptyState, PageHeader, Plate, RowActions, SearchInput, Segmented, Toolbar, type Column } from '../ui';
import { Expiry } from '../Expiry';
import { Photo } from '../Attachments';

type Mode = 'vehicles' | 'trailers';

export function FleetView({ data, open, remove }: ViewProps) {
  const [mode, setMode] = useState<Mode>('vehicles');
  const [q, setQ] = useState('');
  const { vehicles, trailers, drivers } = data;

  const vehicleColumns: Column<Vehicle>[] = [
    {
      header: 'Pojazd',
      sort: (v) => v.registration,
      cell: (v) => (
        <div className="flex items-center gap-3">
          <Photo file={v.photo} className="h-10 w-14 shrink-0 rounded-md" />
          <div className="min-w-0">
          <Plate>{v.registration}</Plate>
          <div className="mt-1 truncate text-xs text-slate-500">{v.brand} {v.model}{v.type !== 'tractor' && ` · ${vehicleType[v.type] ?? v.type}`}</div>
          </div>
        </div>
      ),
    },
    { header: 'Status', cell: (v) => <Badge tone={lookup(vehicleStatus, v.status).tone}>{lookup(vehicleStatus, v.status).label}</Badge> },
    {
      header: 'Kierowca',
      cell: (v) => {
        const d = drivers.find((x) => x.id === v.assignedDriverId);
        const t = trailers.find((x) => x.id === v.assignedTrailerId);
        return (
          <div className="leading-tight">
            {d ? <div className="text-slate-700">{d.firstName} {d.lastName}</div> : <div className="text-slate-400">—</div>}
            {t && <div className="text-xs text-slate-500">naczepa {t.registration}</div>}
          </div>
        );
      },
    },
    { header: 'Przebieg', sort: (v) => v.mileage, hideOnMobile: true, className: 'hidden text-right xl:table-cell', cell: (v) => <span className="tabular-nums text-slate-700">{(v.mileage ?? 0).toLocaleString('pl-PL')} km</span> },
    { header: 'Przegląd', sort: (v) => v.inspectionExpiry || '9999', cell: (v) => <Expiry date={v.inspectionExpiry} /> },
    { header: 'OC', sort: (v) => v.ocExpiry || '9999', cell: (v) => <Expiry date={v.ocExpiry} /> },
  ];

  const trailerColumns: Column<Trailer>[] = [
    {
      header: 'Naczepa',
      sort: (t) => t.registration,
      cell: (t) => (
        <div className="flex items-center gap-3">
          <Photo file={t.photo} className="h-10 w-14 shrink-0 rounded-md" />
          <div className="min-w-0">
          <Plate>{t.registration}</Plate>
          <div className="mt-1 truncate text-xs text-slate-500">{t.brand} · {(trailerType[t.type] ?? t.type)}</div>
          </div>
        </div>
      ),
    },
    { header: 'Status', cell: (t) => <Badge tone={lookup(trailerStatus, t.status).tone}>{lookup(trailerStatus, t.status).label}</Badge> },
    {
      header: 'Ciągnik',
      cell: (t) => {
        const v = vehicles.find((x) => x.assignedTrailerId === t.id);
        return <Plate>{v?.registration}</Plate>;
      },
    },
    { header: 'Rok', sort: (t) => t.year, hideOnMobile: true, cell: (t) => <span className="text-slate-700">{t.year}</span> },
    { header: 'Przegląd', sort: (t) => t.inspectionExpiry || '9999', cell: (t) => <Expiry date={t.inspectionExpiry} /> },
    { header: 'OC', sort: (t) => t.ocExpiry || '9999', cell: (t) => <Expiry date={t.ocExpiry} /> },
  ];

  const filteredVehicles = vehicles.filter((v) => matches(q, v.registration, v.brand, v.model, v.vin));
  const filteredTrailers = trailers.filter((t) => matches(q, t.registration, t.brand, t.vin));

  return (
    <div className="animate-in">
      <PageHeader
        title="Flota"
        subtitle="Pojazdy i naczepy z najważniejszymi terminami"
        action={
          <Button icon={Plus} onClick={() => open({ kind: mode === 'vehicles' ? 'vehicle' : 'trailer' })}>
            {mode === 'vehicles' ? 'Dodaj pojazd' : 'Dodaj naczepę'}
          </Button>
        }
      />

      <Toolbar>
        <Segmented<Mode>
          value={mode}
          onChange={setMode}
          options={[
            { value: 'vehicles', label: 'Pojazdy', count: vehicles.length },
            { value: 'trailers', label: 'Naczepy', count: trailers.length },
          ]}
        />
        <div className="sm:ml-auto sm:w-72">
          <SearchInput value={q} onChange={setQ} placeholder="Szukaj po rejestracji, marce…" />
        </div>
      </Toolbar>

      {mode === 'vehicles' ? (
        <DataTable
          rows={filteredVehicles}
          columns={vehicleColumns}
          onRowClick={(v) => open({ kind: 'vehicleDetail', item: v })}
          actions={(v) => <RowActions onEdit={() => open({ kind: 'vehicle', item: v })} onDelete={() => remove('vehicles', v.id, `pojazd ${v.registration}`)} />}
          empty={<EmptyState icon={Truck} text={q ? 'Brak wyników wyszukiwania.' : 'Nie dodano jeszcze pojazdów.'} />}
        />
      ) : (
        <DataTable
          rows={filteredTrailers}
          columns={trailerColumns}
          onRowClick={(t) => open({ kind: 'trailer', item: t })}
          actions={(t) => <RowActions onEdit={() => open({ kind: 'trailer', item: t })} onDelete={() => remove('trailers', t.id, `naczepę ${t.registration}`)} />}
          empty={<EmptyState icon={Container} text={q ? 'Brak wyników wyszukiwania.' : 'Nie dodano jeszcze naczep.'} />}
        />
      )}
    </div>
  );
}
