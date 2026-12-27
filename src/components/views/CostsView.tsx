'use client';

import { useMemo, useState } from 'react';
import { Download, Fuel, Plus } from 'lucide-react';
import type { CostCategory, CostRecord } from '@/types/fleet';
import type { ViewProps } from '../types';
import { downloadCsv } from '@/lib/csv';
import { formatDate, today } from '@/lib/dates';
import { matches } from '@/lib/text';
import { formatCurrency, fuelConsumption } from '@/lib/finance';
import { costCategory } from '@/lib/labels';
import { Badge, Button, Card, CardHeader, DataTable, EmptyState, PageHeader, Plate, RowActions, SearchInput, Segmented, Stats, Toolbar, type Column } from '../ui';

type Filter = CostCategory | 'all';

export function CostsView({ data, open, remove }: ViewProps) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const { costs, vehicles, orders, drivers } = data;
  const enteredBy = (c: CostRecord) => { const d = drivers.find((x) => x.id === c.driverId); return d && `wpisał(a) ${d.firstName} ${d.lastName}`; };
  const reg = (id: string) => vehicles.find((v) => v.id === id)?.registration ?? '—';
  const month = today().slice(0, 7);
  const thisMonth = costs.filter((c) => c.date.startsWith(month));
  const sum = (list: CostRecord[]) => list.reduce((s, c) => s + c.amount, 0);

  const consumption = useMemo(
    () =>
      vehicles
        .map((v) => ({ v, l100: fuelConsumption(costs, v.id) }))
        .filter((x) => x.l100 !== null)
        .sort((a, b) => b.l100! - a.l100!),
    [vehicles, costs],
  );

  const rows = costs
    .filter((c) => filter === 'all' || c.category === filter)
    .filter((c) => matches(q, reg(c.vehicleId), c.description))
    .sort((a, b) => b.date.localeCompare(a.date));

  const columns: Column<CostRecord>[] = [
    {
      header: 'Koszt',
      cell: (c) => (
        <div className="min-w-0">
          <div className="text-sm font-medium text-slate-900">
            {costCategory[c.category] ?? c.category} · {reg(c.vehicleId)}
          </div>
          <div className="truncate text-xs text-slate-500">
            {[c.description, c.orderId && orders.find((o) => o.id === c.orderId)?.orderNumber, enteredBy(c)].filter(Boolean).join(' · ') || '—'}
          </div>
        </div>
      ),
    },
    { header: 'Data', sort: (c) => c.date, cell: (c) => <span className="tabular-nums text-slate-700">{formatDate(c.date)}</span> },
    { header: 'Litry', cell: (c) => (c.liters ? <span className="tabular-nums">{c.liters.toLocaleString('pl-PL')} l</span> : <span className="text-slate-400">—</span>), hideOnMobile: true },
    { header: 'Licznik', cell: (c) => (c.mileage ? <span className="tabular-nums">{c.mileage.toLocaleString('pl-PL')} km</span> : <span className="text-slate-400">—</span>), hideOnMobile: true },
    { header: 'Netto', sort: (c) => c.amount, className: 'text-right', cell: (c) => <span className="font-semibold tabular-nums text-slate-900">{formatCurrency(c.amount)}</span> },
  ];

  return (
    <div className="animate-in">
      <PageHeader
        title="Koszty"
        subtitle="Paliwo, opłaty drogowe i inne wydatki floty"
        action={
          <div className="flex gap-2">
            <Button
              variant="secondary"
              icon={Download}
              onClick={() =>
                downloadCsv(`koszty_${today()}.csv`, rows, [
                  ['Data', (c) => c.date],
                  ['Pojazd', (c) => reg(c.vehicleId)],
                  ['Rodzaj', (c) => costCategory[c.category]],
                  ['Opis', (c) => c.description],
                  ['Netto', (c) => c.amount],
                  ['Litry', (c) => c.liters],
                  ['Licznik', (c) => c.mileage],
                  ['Zlecenie', (c) => orders.find((o) => o.id === c.orderId)?.orderNumber],
                ])
              }
            >
              CSV
            </Button>
            <Button icon={Plus} onClick={() => open({ kind: 'cost' })}>Dodaj koszt</Button>
          </div>
        }
      />

      <Stats
        items={[
          { label: 'Paliwo w tym miesiącu', value: formatCurrency(sum(thisMonth.filter((c) => c.category === 'fuel'))) },
          { label: 'Opłaty drogowe', value: formatCurrency(sum(thisMonth.filter((c) => c.category === 'toll'))) },
          { label: 'Inne', value: formatCurrency(sum(thisMonth.filter((c) => c.category === 'other'))) },
          { label: 'Razem', value: formatCurrency(sum(thisMonth)) },
        ]}
      />

      <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
        <div className="min-w-0 lg:col-span-2">
          <Toolbar>
            <Segmented
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: 'Wszystkie', count: costs.length },
                { value: 'fuel', label: 'Paliwo', count: costs.filter((c) => c.category === 'fuel').length },
                { value: 'toll', label: 'Opłaty', count: costs.filter((c) => c.category === 'toll').length },
                { value: 'other', label: 'Inne', count: costs.filter((c) => c.category === 'other').length },
              ]}
            />
            <SearchInput value={q} onChange={setQ} placeholder="Szukaj: rejestracja, opis…" />
          </Toolbar>
          <DataTable
            rows={rows}
            columns={columns}
            onRowClick={(c) => open({ kind: 'cost', item: c })}
            actions={(c) => <RowActions onEdit={() => open({ kind: 'cost', item: c })} onDelete={() => remove('costs', c.id, 'ten koszt')} />}
            empty={<EmptyState icon={Fuel} text={q ? 'Brak wyników wyszukiwania.' : 'Brak kosztów. Wpisuj tankowania ze stanem licznika, a spalanie policzy się samo.'} />}
          />
        </div>

        <Card>
          <CardHeader title="Średnie spalanie" />
          {consumption.length === 0 ? (
            <p className="px-5 py-6 text-sm text-slate-500">Potrzebne są min. 2 tankowania ze stanem licznika dla pojazdu.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {consumption.map(({ v, l100 }) => (
                <li key={v.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <Plate>{v.registration}</Plate>
                    <div className="mt-1 truncate text-xs text-slate-500">{v.brand} {v.model}</div>
                  </div>
                  <Badge tone={v.averageFuelConsumption && l100! > v.averageFuelConsumption * 1.1 ? 'red' : 'gray'}>
                    {l100!.toLocaleString('pl-PL', { maximumFractionDigits: 1 })} l/100 km
                  </Badge>
                </li>
              ))}
            </ul>
          )}
          <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-400">Na czerwono: ponad 10% powyżej normy z karty pojazdu.</p>
        </Card>
      </div>
    </div>
  );
}
