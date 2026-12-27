'use client';

import type { ClientData, ServiceRecord, ServiceType } from '@/types/fleet';
import type { FormProps } from '../types';
import { api } from '@/lib/api';
import { today } from '@/lib/dates';
import { formatCurrency } from '@/lib/finance';
import { serviceType, toOptions } from '@/lib/labels';
import { Field, FormError, FormSection, Input, Modal, Select } from '../ui';
import { FormFooter } from './FormFooter';
import { useForm } from './useForm';

interface Values {
  target: string; // "vehicle:id" | "trailer:id"
  date: string;
  serviceType: ServiceType;
  description: string;
  workshopName: string;
  costNetto: number | '';
  mileageAtService: number | '';
  invoiceNumber: string;
}

export function ServiceForm({ record, data, vehicleId, onClose, onSaved }: FormProps & { record?: ServiceRecord; data: ClientData; vehicleId?: string }) {
  const firstVehicle = data.vehicles.find((v) => v.id === vehicleId) ?? data.vehicles[0];
  const { values: s, set, submit, error, saving } = useForm<Values>({
    target: record ? `${record.targetType}:${record.targetId}` : firstVehicle ? `vehicle:${firstVehicle.id}` : '',
    date: record?.date ?? today(),
    serviceType: record?.serviceType ?? 'repair',
    description: record?.description ?? '',
    workshopName: record?.workshopName ?? '',
    costNetto: record?.costNetto ?? '',
    mileageAtService: record ? (record.mileageAtService ?? '') : (firstVehicle?.mileage ?? ''),
    invoiceNumber: record?.invoiceNumber ?? '',
  });

  const targetOptions = [
    ...data.vehicles.map((v) => ({ value: `vehicle:${v.id}`, label: `${v.registration} · ${v.brand} ${v.model}` })),
    ...data.trailers.map((t) => ({ value: `trailer:${t.id}`, label: `${t.registration} · naczepa ${t.brand}` })),
  ];
  const recordTarget = record && `${record.targetType}:${record.targetId}`;
  if (recordTarget && !targetOptions.some((o) => o.value === recordTarget)) targetOptions.unshift({ value: recordTarget, label: `${record.targetRegistration} · usunięty` });
  const vatFree = !!record && record.costNetto > 0 && record.costBrutto === record.costNetto; // insurance
  const isVehicle = s.target.startsWith('vehicle:');

  const onSubmit = submit(
    async (values) => {
      const [targetType, targetId] = values.target.split(':') as ['vehicle' | 'trailer', string];
      await api('/api/services', record ? 'PUT' : 'POST', {
        id: record?.id,
        updatedAt: record && (record.updatedAt ?? record.createdAt),
        targetType,
        targetId,
        date: values.date,
        serviceType: values.serviceType,
        description: values.description.trim(),
        workshopName: values.workshopName.trim(),
        costNetto: Number(values.costNetto) || 0,
        mileageAtService: isVehicle && values.mileageAtService !== '' ? Number(values.mileageAtService) : undefined,
        invoiceNumber: values.invoiceNumber.trim() || undefined,
      });
      onSaved();
    },
    (v) => {
      if (!v.target) return 'Wybierz pojazd lub naczepę.';
      if (!v.description.trim()) return 'Opisz wykonane prace.';
    },
  );

  return (
    <Modal title={record ? 'Edycja wpisu serwisowego' : 'Nowy wpis serwisowy'} onClose={onClose} footer={<FormFooter formId="service-form" saving={saving} onClose={onClose} />}>
      <form id="service-form" onSubmit={onSubmit}>
        <FormError message={error} />
        <FormSection>
          <Field label="Pojazd / naczepa *" className="sm:col-span-2"><Select value={s.target} onChange={set('target')} options={targetOptions} /></Field>
          <Field label="Rodzaj"><Select value={s.serviceType} onChange={set('serviceType')} options={toOptions(serviceType)} /></Field>
          <Field label="Data"><Input type="date" value={s.date} onChange={set('date')} /></Field>
          <Field label="Opis prac *" className="sm:col-span-2"><Input value={s.description} onChange={set('description')} placeholder="Wymiana klocków hamulcowych" /></Field>
          <Field label="Warsztat"><Input value={s.workshopName} onChange={set('workshopName')} /></Field>
          <Field label="Nr faktury"><Input value={s.invoiceNumber} onChange={set('invoiceNumber')} /></Field>
          <Field label={`Koszt netto${s.costNetto ? ` · brutto ${formatCurrency(Number(s.costNetto) * (vatFree ? 1 : 1.23))}` : ''}`}>
            <Input type="number" min={0} step="0.01" value={s.costNetto} onChange={set('costNetto')} />
          </Field>
          {isVehicle && <Field label="Przebieg (km)"><Input type="number" min={0} value={s.mileageAtService} onChange={set('mileageAtService')} /></Field>}
        </FormSection>
      </form>
    </Modal>
  );
}
