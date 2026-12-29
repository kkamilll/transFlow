'use client';

import { useRef, useState } from 'react';
import { AlertTriangle, Camera, CheckCircle2, Clock, Fuel, Loader2, LogOut, MapPin, UserCog, Moon, Navigation, Package, Pencil, Phone, Play, Sun, Truck } from 'lucide-react';
import type { ClientData, TransportOrder } from '@/types/fleet';
import type { ModalState } from '../types';
import { api } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/dates';
import { hasEvent, loadingStop, navigationUrl, phoneUrl, unloadingStop, type Stop } from '@/lib/order-stops';
import { extractAllDeadlines } from '@/lib/deadlines';
import { formatDuration, formatMoney, isCostClosed } from '@/lib/finance';
import { costCategory, deadlineStatus, lookup, orderEvent, orderStatus } from '@/lib/labels';
import { daysLabel } from '@/lib/text';
import { LOCAL_MODE } from '@/lib/runtime';
import { toggleTheme, useIsDark } from '@/lib/theme';
import { Documents, uploadFile } from '../Attachments';
import { toast } from '../Toaster';
import { Badge, Button, Card, CardHeader, EmptyState, Plate, cn } from '../ui';

const city = (p: string) => p.split(',')[0];
const actionLink = 'inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50';

/** Where to go: address, opening hours, navigation and a phone call. `current` is the driver's next stop. */
function StopBlock({ title, stop, date, current }: { title: string; stop: Stop; date: string; current: boolean }) {
  return (
    <section aria-label={title} className={cn('px-4 py-3 text-sm', current && 'bg-brand-50')}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
        <span className="tabular-nums text-slate-600">{formatDate(date)}{stop.time && `, ${stop.time}`}</span>
      </div>
      {stop.company && <p className="mt-1 font-medium text-slate-900">{stop.company}</p>}
      <p className="text-slate-800">{[stop.address, stop.place].filter(Boolean).join(', ')}</p>
      <div className="mt-2 flex gap-2">
        <a href={navigationUrl(stop)} target="_blank" rel="noopener noreferrer" className={cn(actionLink, 'flex-1 bg-surface')}>
          <Navigation className="h-4 w-4" /> Nawiguj
        </a>
        {stop.phone && (
          <a href={phoneUrl(stop.phone)} className={cn(actionLink, 'flex-1 bg-surface')}>
            <Phone className="h-4 w-4" /> Zadzwoń
          </a>
        )}
      </div>
    </section>
  );
}

function OrderCard({ order, data, open, onChanged }: { order: TransportOrder; data: ClientData; open: (m: ModalState) => void; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const vehicle = data.vehicles.find((v) => v.id === order.assignedVehicleId);
  const status = lookup(orderStatus, order.status);

  const progress = async (payload: object, ok: string) => {
    setBusy(true);
    try {
      await api('/api/orders/progress', 'POST', { id: order.id, ...payload });
      toast(ok);
      onChanged();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const addCmr = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const docs = [];
      for (const f of Array.from(files)) docs.push(await uploadFile(f));
      await api('/api/orders/progress', 'POST', { id: order.id, addDocuments: docs });
      toast('Dodano dokument');
      onChanged();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const loaded = order.status === 'in_transit';
  const arrival = loaded ? ('arrived_unloading' as const) : ('arrived_loading' as const);
  const arrived = hasEvent(order, arrival);
  const last = order.events?.at(-1);

  return (
    <Card className="overflow-hidden">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div className="min-w-0">
          <div className="text-base font-semibold text-slate-900">
            {city(order.loadingPlace)} → {city(order.unloadingPlace)}
          </div>
          <div className="text-xs text-slate-500">
            {order.orderNumber}
            {order.route && ` · ${Math.round(order.route.distanceKm)} km · ${formatDuration(order.route.durationH)}`}
          </div>
        </div>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      <div className="divide-y divide-slate-100 border-b border-slate-100">
        <StopBlock title="Załadunek" stop={loadingStop(order)} date={order.loadingDate} current={!loaded} />
        <StopBlock title="Rozładunek" stop={unloadingStop(order)} date={order.unloadingDate} current={loaded} />
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-4 py-3 text-sm">
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-slate-400">Ładunek</dt>
          <dd className="text-slate-800">{order.cargoDescription || '-'}{order.cargoWeightKg ? ` · ${order.cargoWeightKg.toLocaleString('pl-PL')} kg` : ''}</dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-slate-400">Pojazd</dt>
          <dd><Plate>{vehicle?.registration}</Plate></dd>
        </div>
        {order.notes && (
          <div className="col-span-2 rounded-lg bg-amber-50 px-3 py-2 text-amber-900">{order.notes}</div>
        )}
        {last && (
          <div className="col-span-2 text-slate-600">
            Ostatnio: {orderEvent[last.type]}{last.note && `: ${last.note}`} <span className="tabular-nums text-slate-500">({formatDateTime(last.at)})</span>
          </div>
        )}
      </dl>
      {(order.documents?.length ?? 0) > 0 && (
        <div className="px-4 pb-3"><Documents value={order.documents} /></div>
      )}
      <div className="grid grid-cols-2 gap-2 border-t border-slate-100 p-3">
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple hidden onChange={(e) => addCmr(e.target.files)} />
        <Button variant="secondary" className="h-11" icon={busy ? Loader2 : Camera} disabled={busy} onClick={() => input.current?.click()}>
          Zdjęcie CMR
        </Button>
        <Button variant="secondary" className="h-11" icon={Fuel} disabled={!vehicle} onClick={() => open({ kind: 'cost', vehicleId: vehicle?.id, orderId: order.id })}>
          Paliwo, opłaty
        </Button>
        <Button variant="secondary" className={cn('h-11', arrived && 'col-span-2')} icon={Clock} onClick={() => open({ kind: 'delay', order })}>
          Opóźnienie
        </Button>
        {!arrived && (
          <Button variant="secondary" className="h-11" icon={MapPin} disabled={busy} onClick={() => progress({ event: arrival }, 'Zapisano przyjazd')}>
            Jestem na miejscu
          </Button>
        )}
        {order.status === 'assigned' && (
          <Button className="col-span-2 h-12" icon={Play} disabled={busy} onClick={() => progress({ status: 'in_transit' }, 'Trasa rozpoczęta')}>
            Załadowano, ruszam
          </Button>
        )}
        {order.status === 'in_transit' && (
          <Button
            className="col-span-2 h-12"
            icon={CheckCircle2}
            disabled={busy}
            onClick={() => confirm('Potwierdzasz dostarczenie ładunku?') && progress({ status: 'delivered' }, 'Dostarczono, dziękujemy!')}
          >
            Dostarczono
          </Button>
        )}
      </div>
    </Card>
  );
}

export function DriverPanel({ data, open, onChanged, onLogout }: { data: ClientData; open: (m: ModalState) => void; onChanged: () => void; onLogout: () => void }) {
  const active = data.orders.filter((o) => o.status === 'assigned' || o.status === 'in_transit').sort((a, b) => a.loadingDate.localeCompare(b.loadingDate));
  const done = data.orders.filter((o) => o.status === 'delivered' || o.status === 'settled').sort((a, b) => b.unloadingDate.localeCompare(a.unloadingDate)).slice(0, 5);
  const deadlines = extractAllDeadlines([], [], data.drivers).filter((d) => d.daysRemaining <= 60);
  const costs = [...data.costs].sort((a, b) => b.date.localeCompare(a.date));
  const [allCosts, setAllCosts] = useState(false);
  const dark = useIsDark();
  const office = data.settings.company.phone;

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between bg-ink-900 px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-500 text-white"><Truck className="h-5 w-5" /></div>
          <div className="leading-tight">
            <div className="font-semibold text-white">{data.me.name}</div>
            <div className="text-[11px] text-side-400">Panel kierowcy</div>
          </div>
        </div>
        <div className="flex gap-1">
          <button onClick={toggleTheme} aria-label="Zmień motyw" className="flex h-10 w-10 items-center justify-center rounded-lg text-side-300 hover:bg-white/10">{dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}</button>
          {!LOCAL_MODE && <button onClick={() => open({ kind: 'account' })} aria-label="Moje konto" className="flex h-10 w-10 items-center justify-center rounded-lg text-side-300 hover:bg-white/10"><UserCog className="h-5 w-5" /></button>}
          {!LOCAL_MODE && <button onClick={onLogout} aria-label="Wyloguj" className="flex h-10 w-10 items-center justify-center rounded-lg text-side-300 hover:bg-white/10"><LogOut className="h-5 w-5" /></button>}
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-6 px-4 py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-semibold text-slate-900">Moje zlecenia</h1>
          <div className="flex gap-2">
          {office && <a href={phoneUrl(office)} className={cn(actionLink, '!h-10')}><Phone className="h-4 w-4" /> Biuro</a>}
          <Button variant="secondary" icon={AlertTriangle} disabled={!data.vehicles.length} onClick={() => open({ kind: 'issue' })}>Zgłoś usterkę</Button>
          </div>
        </div>

        {active.length === 0 ? (
          <Card><EmptyState icon={Package} text="Nie masz aktywnych zleceń." /></Card>
        ) : (
          active.map((o) => <OrderCard key={o.id} order={o} data={data} open={open} onChanged={onChanged} />)
        )}

        {deadlines.length > 0 && (
          <Card>
            <CardHeader title="Moje terminy" />
            <ul className="divide-y divide-slate-100">
              {deadlines.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                  <span className="text-slate-800">{d.title}</span>
                  <Badge tone={lookup(deadlineStatus, d.status).tone}>{daysLabel(d.daysRemaining)}</Badge>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {costs.length > 0 && (
          <Card>
            <CardHeader title="Moje koszty" />
            <ul className="divide-y divide-slate-100">
              {costs.slice(0, allCosts ? undefined : 5).map((c) => {
                const closed = isCostClosed(c.orderId, data.orders);
                const orderNumber = data.orders.find((o) => o.id === c.orderId)?.orderNumber;
                return (
                  <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                    <div className="min-w-0">
                      <p className="text-slate-800">{costCategory[c.category]}{c.liters ? ` · ${c.liters.toLocaleString('pl-PL')} l` : ''} · <span className="font-medium tabular-nums">{formatMoney(c.amount)}</span></p>
                      <p className="truncate text-xs text-slate-500">{[formatDate(c.date), c.description, orderNumber].filter(Boolean).join(' · ')}</p>
                    </div>
                    {closed ? (
                      <Badge>Rozliczone</Badge>
                    ) : (
                      <Button variant="secondary" size="icon" className="h-11 w-11 shrink-0" aria-label={`Popraw koszt z ${formatDate(c.date)}`} title="Popraw" onClick={() => open({ kind: 'cost', item: c })}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
            {costs.length > 5 && !allCosts && (
              <button onClick={() => setAllCosts(true)} className="h-11 w-full border-t border-slate-100 text-sm font-medium text-slate-600 hover:bg-slate-50">Pokaż wszystkie ({costs.length})</button>
            )}
          </Card>
        )}

        {data.issues.length > 0 && (
          <Card>
            <CardHeader title="Moje zgłoszenia" />
            <ul className="divide-y divide-slate-100">
              {data.issues.slice(0, 5).map((i) => (
                <li key={i.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
                  <span className="min-w-0 text-slate-800">{i.description}</span>
                  <Badge tone={i.status === 'open' ? 'amber' : 'green'}>{i.status === 'open' ? 'Otwarte' : 'Naprawione'}</Badge>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {done.length > 0 && (
          <Card>
            <CardHeader title="Ostatnio dostarczone" />
            <ul className="divide-y divide-slate-100">
              {done.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                  <span className="flex min-w-0 items-center gap-2 text-slate-800"><MapPin className="h-4 w-4 shrink-0 text-slate-400" />{city(o.loadingPlace)} → {city(o.unloadingPlace)}</span>
                  <span className="shrink-0 tabular-nums text-slate-500">{formatDate(o.unloadingDate)}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </main>
    </div>
  );
}
