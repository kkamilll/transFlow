'use client';

import type { DeadlineItem } from '@/types/fleet';
import type { FormProps } from '../types';
import { api } from '@/lib/api';
import { addYears, formatDate, today } from '@/lib/dates';
import { validityYears } from '@/lib/deadlines';
import { daysLabel } from '@/lib/text';
import { Field, FormError, FormSection, Input, Modal } from '../ui';
import { FormFooter } from './FormFooter';
import { useForm } from './useForm';

/** Suggested expiry: the usual validity counted from the later of today and the current expiry. */
function nextExpiry(item: DeadlineItem) {
  const from = item.expiryDate > today() ? item.expiryDate : today();
  return addYears(from, validityYears[item.deadlineType] ?? 1);
}

export function RenewForm({ item, onClose, onSaved }: FormProps & { item: DeadlineItem }) {
  const isPolicy = ['oc', 'ac'].includes(item.deadlineType);
  const { values, set, submit, error, saving } = useForm({
    newExpiryDate: nextExpiry(item),
    policyNumber: '',
    insurer: '',
    cost: '' as number | '',
  });

  const onSubmit = submit(
    async (v) => {
      await api('/api/renew', 'POST', {
        targetType: item.targetType,
        targetId: item.targetId,
        deadlineType: item.deadlineType,
        newExpiryDate: v.newExpiryDate,
        policyNumber: v.policyNumber.trim() || undefined,
        insurer: v.insurer.trim() || undefined,
        cost: v.cost === '' ? undefined : Number(v.cost),
      });
      onSaved();
    },
    (v) => {
      if (!v.newExpiryDate) return 'Podaj nową datę ważności.';
    },
  );

  return (
    <Modal title={`Odnów: ${item.title}`} onClose={onClose} footer={<FormFooter formId="renew-form" saving={saving} onClose={onClose} label="Odnów" />}>
      <div className="mb-5 rounded-lg bg-slate-50 px-4 py-3 text-sm">
        <div className="font-medium text-slate-900">{item.targetName}</div>
        <div className="text-slate-500">
          Obecnie ważne do {formatDate(item.expiryDate)} ({daysLabel(item.daysRemaining)})
        </div>
      </div>
      <form id="renew-form" onSubmit={onSubmit}>
        <FormError message={error} />
        <FormSection>
          <Field label="Nowa data ważności *"><Input type="date" value={values.newExpiryDate} onChange={set('newExpiryDate')} /></Field>
          {item.targetType !== 'driver' && (
            <Field label="Koszt netto (opcjonalnie)"><Input type="number" min={0} step="0.01" value={values.cost} onChange={set('cost')} /></Field>
          )}
          {isPolicy && (
            <>
              <Field label="Nr polisy"><Input value={values.policyNumber} onChange={set('policyNumber')} /></Field>
              <Field label="Ubezpieczyciel"><Input value={values.insurer} onChange={set('insurer')} /></Field>
            </>
          )}
        </FormSection>
      </form>
    </Modal>
  );
}
