'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { ClientData, Invoice, InvoiceParty } from '@/types/fleet';
import { lineTotals, vatLabel, vatSummary } from '@/lib/invoice-math';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/dates';
import { PrintButton } from './PrintButton';

function Party({ title, p }: { title: string; p: InvoiceParty }) {
  return (
    <div>
      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500">{title}</div>
      <div className="font-semibold">{p.name}</div>
      {p.address && <div>{p.address}</div>}
      {p.country && <div>{p.country}</div>}
      {p.nip && <div>NIP: {p.nip}</div>}
    </div>
  );
}

const money = (n: number) => n.toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' });

/** Printable invoice (browser "Save as PDF"), opened as /invoice?id=… The API sends invoices to the owner only. */
export default function InvoicePage() {
  const [state, setState] = useState<{ inv?: Invoice; place?: string; error?: string }>({});

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('id');
    api<ClientData>('/api/data').then(
      (data) => {
        const inv = data.invoices.find((i) => i.id === id);
        if (inv) document.title = `Faktura ${inv.number}`; // suggested PDF file name
        setState(inv ? { inv, place: data.settings.company.invoicePlace } : { error: 'Nie znaleziono faktury.' });
      },
      (e: Error) => setState({ error: e.message }),
    );
  }, []);

  const { inv, place, error } = state;
  if (!inv) {
    return <main className="flex min-h-dvh items-center justify-center text-slate-600">{error ?? <Loader2 className="h-6 w-6 animate-spin" aria-label="Wczytywanie" />}</main>;
  }

  return (
    <div className="min-h-dvh bg-gray-100 py-8 text-black print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] justify-end gap-2 px-4 print:hidden">
        <PrintButton />
      </div>
      <article className="mx-auto max-w-[210mm] overflow-x-auto bg-white p-5 text-[13px] sm:p-10 leading-5 shadow print:p-0 print:shadow-none">
        <header className="flex items-start justify-between gap-6 border-b border-gray-300 pb-5">
          <div>
            <div className="text-2xl font-bold">Faktura VAT</div>
            <div className="mt-1 text-base tabular-nums">{inv.number}</div>
          </div>
          <dl className="grid grid-cols-[auto_auto] gap-x-4 text-right">
            {place && <><dt className="text-gray-500">Miejsce wystawienia</dt><dd>{place}</dd></>}
            <dt className="text-gray-500">Data wystawienia</dt><dd>{formatDate(inv.issueDate)}</dd>
            <dt className="text-gray-500">Data sprzedaży</dt><dd>{formatDate(inv.saleDate)}</dd>
          </dl>
        </header>

        <section className="grid grid-cols-2 gap-8 py-6">
          <Party title="Sprzedawca" p={inv.seller} />
          <Party title="Nabywca" p={inv.buyer} />
        </section>

        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-y border-gray-300 bg-gray-50 text-[11px] uppercase tracking-wide text-gray-600">
              <th className="px-2 py-2 font-semibold">Lp.</th>
              <th className="px-2 py-2 font-semibold">Nazwa</th>
              <th className="px-2 py-2 text-right font-semibold">Ilość</th>
              <th className="px-2 py-2 font-semibold">J.m.</th>
              <th className="px-2 py-2 text-right font-semibold">Cena netto</th>
              <th className="px-2 py-2 text-right font-semibold">VAT</th>
              <th className="px-2 py-2 text-right font-semibold">Wartość netto</th>
              <th className="px-2 py-2 text-right font-semibold">Wartość brutto</th>
            </tr>
          </thead>
          <tbody>
            {inv.items.map((it, i) => {
              const t = lineTotals(it);
              return (
                <tr key={i} className="border-b border-gray-200 align-top">
                  <td className="px-2 py-2">{i + 1}</td>
                  <td className="px-2 py-2">{it.description}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{it.quantity.toLocaleString('pl-PL')}</td>
                  <td className="px-2 py-2">{it.unit}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{money(it.netPrice)}</td>
                  <td className="px-2 py-2 text-right">{vatLabel(it.vatRate)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{money(t.net)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{money(t.gross)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="mt-6 flex justify-end">
          <table className="text-right">
            <thead>
              <tr className="text-[11px] uppercase tracking-wide text-gray-500">
                <th className="px-3 py-1 font-semibold">Stawka</th>
                <th className="px-3 py-1 font-semibold">Netto</th>
                <th className="px-3 py-1 font-semibold">VAT</th>
                <th className="px-3 py-1 font-semibold">Brutto</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {vatSummary(inv.items).map(({ rate, ...t }) => (
                <tr key={rate}>
                  <td className="px-3 py-0.5">{vatLabel(rate)}</td>
                  <td className="px-3 py-0.5">{money(t.totalNet)}</td>
                  <td className="px-3 py-0.5">{money(t.totalVat)}</td>
                  <td className="px-3 py-0.5">{money(t.totalGross)}</td>
                </tr>
              ))}
              <tr className="border-t border-gray-300 font-semibold">
                <td className="px-3 py-1">Razem</td>
                <td className="px-3 py-1">{money(inv.totalNet)}</td>
                <td className="px-3 py-1">{money(inv.totalVat)}</td>
                <td className="px-3 py-1">{money(inv.totalGross)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <section className="mt-6 rounded border border-gray-300 p-4">
          <div className="text-base">
            Do zapłaty: <b className="tabular-nums">{money(inv.paidAt ? 0 : inv.totalGross)} {inv.currency}</b>
            {inv.paidAt && <span className="ml-2 text-gray-600">(zapłacono {formatDate(inv.paidAt)})</span>}
          </div>
          <div className="mt-1 text-gray-700">
            Termin płatności: {formatDate(inv.dueDate)} · przelew
            {inv.seller.bankAccount && <> na rachunek <span className="whitespace-nowrap tabular-nums">{inv.seller.bankAccount}</span></>}
          </div>
          {inv.items.some((i) => i.vatRate < 0) && <div className="mt-1 text-gray-700">Odwrotne obciążenie.</div>}
          {inv.notes && <div className="mt-2 whitespace-pre-line text-gray-700">{inv.notes}</div>}
        </section>

        <footer className="mt-16 grid grid-cols-2 gap-16 text-center text-[11px] text-gray-500">
          <div className="border-t border-gray-400 pt-1">Osoba upoważniona do odbioru</div>
          <div className="border-t border-gray-400 pt-1">Osoba upoważniona do wystawienia</div>
        </footer>
      </article>
    </div>
  );
}
