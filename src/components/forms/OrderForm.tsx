'use client';

import type { ClientData, TransportOrder } from '@/types/fleet';
import type { FormProps, ModalState } from '../types';
import { api } from '@/lib/api';
import { formatDate, today } from '@/lib/dates';
import { conflictingOrders, formatDuration, formatCurrency, orderMargin, ratePerKm } from '@/lib/finance';
import { orderStatus, toOptions } from '@/lib/labels';
import { Button, Field, FormError, FormSection, Input, Modal, Select, Textarea } from '../ui';
import { Copy, Fuel, Receipt } from 'lucide-react';
import { FormFooter } from './FormFooter';
import { useForm } from './useForm';
import { Documents } from '../Attachments';

export function OrderForm({ order, copyOf, data, open, onClose, onSaved }: FormProps & { order?: TransportOrder; copyOf?: TransportOrder; data: ClientData; open?: (m: ModalState) => void }) {
  const margin = order ? orderMargin(order, data.costs) : { cost: 0, margin: 0 };
  const invoice = order && data.invoices.find((i) => i.orderId === order.id);
  const canInvoice = !!order && data.me.role === 'owner' && !invoice && (order.status === 'delivered' || order.status === 'settled');
  const { values: o, set, setValues, submit, error, saving } = useForm<Partial<TransportOrder>>(
    order
      ? { ...order }
      : {
          clientName: copyOf?.clientName ?? '',
          loadingPlace: copyOf?.loadingPlace ?? '',
          loadingDate: today(),
          unloadingPlace: copyOf?.unloadingPlace ?? '',
          unloadingDate: today(),
          cargoDescription: copyOf?.cargoDescription ?? '',
          cargoWeightKg: copyOf?.cargoWeightKg ?? 0,
          rate: copyOf?.rate ?? 0,
          currency: copyOf?.currency ?? 'PLN',
          assignedVehicleId: '',
          assignedDriverId: '',
          status: 'draft',
          notes: copyOf?.notes ?? '',
        },
  );

  const conflicts = conflictingOrders({ ...o, id: order?.id }, data.orders);

  const vehicleOptions = [
    { value: '', label: '— nieprzydzielone —' },
    ...data.vehicles.filter((v) => v.status !== 'out_of_service' || v.id === o.assignedVehicleId).map((v) => ({ value: v.id, label: `${v.registration} · ${v.brand} ${v.model}` })),
  ];
  const driverOptions = [
    { value: '', label: '— nieprzydzielony —' },
    ...data.drivers.filter((d) => d.status === 'active' || d.id === o.assignedDriverId).map((d) => ({ value: d.id, label: `${d.firstName} ${d.lastName}` })),
  ];

  // Picking a vehicle pre-fills its usual driver.
  const onVehicle = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const id = e.target.value;
    const v = data.vehicles.find((x) => x.id === id);
    setValues((prev) => ({
      ...prev,
      assignedVehicleId: id,
      assignedDriverId: prev.assignedDriverId || v?.assignedDriverId || '',
    }));
  };

  const onSubmit = submit(
    async (values) => {
      await api('/api/orders', order ? 'PUT' : 'POST', {
        ...values,
        rate: Number(values.rate) || 0,
        cargoWeightKg: Number(values.cargoWeightKg) || 0,
      });
      onSaved();
    },
    (v) => {
      if (!v.clientName?.trim()) return 'Podaj nazwę klienta.';
      if (!v.loadingPlace?.trim() || !v.unloadingPlace?.trim()) return 'Podaj miejsce załadunku i rozładunku.';
      if (v.loadingDate && v.unloadingDate && v.unloadingDate < v.loadingDate) return 'Rozładunek nie może być przed załadunkiem.';
    },
  );

  return (
    <Modal
      title={order ? `Zlecenie ${order.orderNumber}` : 'Nowe zlecenie'}
      onClose={onClose}
      size="lg"
      footer={
        <>
          {order && open && (
            <div className="mr-auto flex flex-wrap gap-1">
              <Button type="button" variant="ghost" icon={Fuel} onClick={() => open({ kind: 'cost', orderId: order.id })}>Koszt</Button>
              <Button type="button" variant="ghost" icon={Copy} title="Nowe zlecenie z tymi samymi danymi" onClick={() => open({ kind: 'order', copyOf: order })}>Powiel</Button>
              {canInvoice && (
                <Button type="button" variant="ghost" icon={Receipt} onClick={() => open({ kind: 'invoice', order })}>Faktura</Button>
              )}
            </div>
          )}
          <FormFooter formId="order-form" saving={saving} onClose={onClose} />
        </>
      }
    >
      <form id="order-form" onSubmit={onSubmit}>
        <FormError message={error} />
        {order && margin.cost > 0 && (
          <p className="mb-4 rounded-lg bg-slate-50 px-4 py-2.5 text-sm text-slate-700">
            Koszty przypisane do zlecenia: <b className="tabular-nums">{formatCurrency(margin.cost)}</b> · marża:{' '}
            <b className={margin.margin < 0 ? 'tabular-nums text-rose-600' : 'tabular-nums text-emerald-700'}>{formatCurrency(margin.margin)}</b>
          </p>
        )}
        {invoice && <p className="mb-4 text-sm text-slate-500">Faktura: {invoice.number}{invoice.paidAt ? ' · opłacona' : ''}</p>}
        {order?.route && (
          <div className="mb-5 grid grid-cols-3 gap-3 rounded-lg bg-slate-50 px-4 py-3 text-sm">
            <div><div className="text-xs text-slate-500">Dystans</div><div className="font-semibold tabular-nums text-slate-900">{order.route.distanceKm.toLocaleString('pl-PL')} km</div></div>
            <div><div className="text-xs text-slate-500">Czas jazdy</div><div className="font-semibold tabular-nums text-slate-900">{formatDuration(order.route.durationH)}</div></div>
            <div><div className="text-xs text-slate-500">Stawka / km</div><div className="font-semibold tabular-nums text-slate-900">{ratePerKm(order) ?? '—'}</div></div>
          </div>
        )}
        <FormSection title="Trasa">
          <Field label="Klient *" className="sm:col-span-2">
            <Input value={o.clientName} onChange={set('clientName')} list="client-names" autoComplete="off" />
            <datalist id="client-names">
              {data.clients.map((c) => <option key={c.id} value={c.name} />)}
            </datalist>
          </Field>
          <Field label="Załadunek *"><Input value={o.loadingPlace} onChange={set('loadingPlace')} placeholder="Poznań, PL" /></Field>
          <Field label="Data załadunku"><Input type="date" value={o.loadingDate} onChange={set('loadingDate')} /></Field>
          <Field label="Rozładunek *"><Input value={o.unloadingPlace} onChange={set('unloadingPlace')} placeholder="Berlin, DE" /></Field>
          <Field label="Data rozładunku"><Input type="date" value={o.unloadingDate} onChange={set('unloadingDate')} /></Field>
        </FormSection>

        <FormSection title="Ładunek i stawka">
          <Field label="Opis ładunku"><Input value={o.cargoDescription} onChange={set('cargoDescription')} placeholder="33 palety EUR" /></Field>
          <Field label="Waga (kg)"><Input type="number" min={0} value={o.cargoWeightKg} onChange={set('cargoWeightKg')} /></Field>
          <Field label="Stawka"><Input type="number" min={0} step="0.01" value={o.rate} onChange={set('rate')} /></Field>
          <Field label="Waluta"><Select value={o.currency} onChange={set('currency')} options={[{ value: 'PLN', label: 'PLN' }, { value: 'EUR', label: 'EUR' }]} /></Field>
        </FormSection>

        <FormSection title="Realizacja">
          <Field label="Pojazd"><Select value={o.assignedVehicleId ?? ''} onChange={onVehicle} options={vehicleOptions} /></Field>
          <Field label="Kierowca"><Select value={o.assignedDriverId ?? ''} onChange={set('assignedDriverId')} options={driverOptions} /></Field>
          <Field label="Status"><Select value={o.status} onChange={set('status')} options={toOptions(orderStatus)} /></Field>
          {conflicts.length > 0 && (
            <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 sm:col-span-2">
              Pojazd lub kierowca jest w tym czasie zajęty: {conflicts.map((c) => `${c.orderNumber} (${formatDate(c.loadingDate)}–${formatDate(c.unloadingDate)})`).join(', ')}
            </p>
          )}
          <Field label="Notatki" className="sm:col-span-2"><Textarea value={o.notes ?? ''} onChange={set('notes')} /></Field>
        </FormSection>
        <FormSection title="Dokumenty">
          <Documents value={o.documents} onChange={(documents) => setValues((x) => ({ ...x, documents }))} />
        </FormSection>

      </form>
    </Modal>
  );
}
