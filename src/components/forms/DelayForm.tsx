'use client';

import type { TransportOrder } from '@/types/fleet';
import type { FormProps } from '../types';
import { api } from '@/lib/api';
import { Field, FormError, FormSection, Modal, Textarea } from '../ui';
import { FormFooter } from './FormFooter';
import { useForm } from './useForm';

/** Driver's message to the office about a delay on an order. */
export function DelayForm({ order, onClose, onSaved }: FormProps & { order: TransportOrder }) {
  const { values, set, submit, error, saving } = useForm({ note: '' });
  const onSubmit = submit(
    async (v) => {
      await api('/api/orders/progress', 'POST', { id: order.id, event: 'delay', note: v.note.trim() });
      onSaved();
    },
    (v) => {
      if (!v.note.trim()) return 'Napisz, co się stało i o ile się spóźnisz.';
    },
  );

  return (
    <Modal title={`Opóźnienie ${order.orderNumber}`} onClose={onClose} footer={<FormFooter formId="delay-form" saving={saving} onClose={onClose} label="Wyślij do biura" />}>
      <form id="delay-form" onSubmit={onSubmit}>
        <FormError message={error} />
        <FormSection>
          <Field label="Co się stało? *" className="sm:col-span-2">
            <Textarea rows={3} maxLength={300} value={values.note} onChange={set('note')} placeholder="Np. korek na A2, będę około 2 godziny później" />
          </Field>
        </FormSection>
      </form>
    </Modal>
  );
}
