'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, X, Search, Pencil, Trash2 } from 'lucide-react';

export function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(' ');
}

/* ---------- Button ---------- */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

const buttonStyles: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-white hover:bg-primary-hover shadow-sm',
  secondary: 'bg-surface text-slate-700 border border-slate-200 hover:bg-slate-50',
  ghost: 'text-slate-500 hover:text-slate-900 hover:bg-slate-100',
  danger: 'text-slate-400 hover:text-rose-600 hover:bg-rose-50',
};

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  icon?: React.ElementType;
  size?: 'sm' | 'md' | 'icon';
}

export function Button({ variant = 'primary', icon: Icon, size = 'md', className, children, ...props }: ButtonProps) {
  return (
    <button
      {...props}
      className={cn(
        'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-colors disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
        size === 'md' && 'h-10 px-4 text-sm',
        size === 'sm' && 'h-8 px-3 text-xs',
        size === 'icon' && 'h-8 w-8',
        buttonStyles[variant],
        className,
      )}
    >
      {Icon && <Icon className="h-4 w-4 shrink-0" />}
      {children}
    </button>
  );
}

/* ---------- Badge ---------- */

export type Tone = 'green' | 'blue' | 'amber' | 'red' | 'gray';

const toneStyles: Record<Tone, string> = {
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15',
  blue: 'bg-sky-50 text-sky-700 ring-sky-600/15',
  amber: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  red: 'bg-rose-50 text-rose-700 ring-rose-600/15',
  gray: 'bg-slate-100 text-slate-600 ring-slate-500/10',
};

export function Badge({ tone = 'gray', children }: { tone?: Tone; children: React.ReactNode }) {
  return (
    <span className={cn('inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset', toneStyles[tone])}>
      {children}
    </span>
  );
}

/** Vehicle registration drawn as a number plate. */
export function Plate({ children, large }: { children?: string; large?: boolean }) {
  if (!children) return <span className="text-slate-400">-</span>;
  return <span className={cn('plate', large && 'plate-lg')}><span>{children}</span></span>;
}

/* ---------- Layout ---------- */

export function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn('rounded-xl border border-slate-200 bg-surface shadow-xs', className)}>{children}</div>;
}

export function CardHeader({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
      <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
      {action}
    </div>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

/** Row of summary figures above a list. */
export function Stats({ items }: { items: { label: string; value: React.ReactNode; alert?: boolean }[] }) {
  return (
    <dl className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 shadow-xs lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none">
      {items.map((s, i) => (
        <div key={s.label} className={cn('bg-surface p-4 sm:px-5', items.length % 2 === 1 && i === 0 && 'col-span-2 lg:col-span-1')}>
          <dt className="text-xs text-slate-500 sm:text-sm">{s.label}</dt>
          <dd className={cn('mt-1 text-lg font-semibold tracking-tight tabular-nums sm:text-2xl', s.alert ? 'text-rose-600' : 'text-slate-900')}>{s.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Toolbar({ children }: { children: React.ReactNode }) {
  return <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">{children}</div>;
}

export function SearchInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative w-full sm:max-w-xs">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className={cn(inputClass, 'pl-9')}
      />
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; count?: number }[];
}) {
  return (
    <div className="flex w-full overflow-x-auto rounded-lg bg-slate-200/60 p-1 sm:w-auto">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors sm:flex-none',
            value === o.value ? 'bg-surface text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800',
          )}
        >
          {o.label}
          {o.count !== undefined && <span className="text-xs text-slate-400">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function EmptyState({ icon: Icon, text, action }: { icon: React.ElementType; text: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <span className="mb-1 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400"><Icon className="h-6 w-6" /></span>
      <p className="max-w-sm text-sm text-slate-500">{text}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/* ---------- Data table: table on desktop, stacked cards on mobile ---------- */

export interface Column<T> {
  header: string;
  cell: (row: T) => React.ReactNode;
  className?: string;
  /** hide on mobile card */
  hideOnMobile?: boolean;
  /** makes the column sortable */
  sort?: (row: T) => string | number | undefined;
}

const PAGE = 50;

export function DataTable<T extends { id: string }>({
  rows: allRows,
  columns,
  actions,
  onRowClick,
  empty,
}: {
  rows: T[];
  columns: Column<T>[];
  actions?: (row: T) => React.ReactNode;
  onRowClick?: (row: T) => void;
  empty: React.ReactNode;
}) {
  const [order, setOrder] = useState<{ header: string; desc: boolean } | null>(null);
  const [limit, setLimit] = useState(PAGE);
  if (allRows.length === 0) return <Card>{empty}</Card>;

  const by = order && columns.find((c) => c.header === order.header)?.sort;
  const sorted = by
    ? [...allRows].sort((a, b) => {
        const [x, y] = [by(a) ?? '', by(b) ?? ''];
        const d = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'pl', { numeric: true });
        return order.desc ? -d : d;
      })
    : allRows;
  const rows = sorted.slice(0, limit);
  const toggle = (header: string) => setOrder((o) => (o?.header !== header ? { header, desc: false } : o.desc ? null : { header, desc: true }));
  /** Rows open on Enter too, not only on click. */
  const rowProps = (row: T) =>
    onRowClick && {
      onClick: () => onRowClick(row),
      tabIndex: 0,
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' && e.target === e.currentTarget) onRowClick(row);
      },
    };

  return (
    <Card className="overflow-hidden">
      {/* desktop */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
              {columns.map((c) => (
                <th
                  key={c.header}
                  className={cn('whitespace-nowrap px-4 py-3 font-medium', c.className)}
                  aria-sort={order?.header === c.header ? (order.desc ? 'descending' : 'ascending') : undefined}
                >
                  {c.sort ? (
                    <button type="button" onClick={() => toggle(c.header)} className="inline-flex items-center gap-1 hover:text-slate-900">
                      {c.header}
                      {order?.header === c.header && (order.desc ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}
                    </button>
                  ) : c.header}
                </th>
              ))}
              {actions && <th className="w-24 px-4 py-3"><span className="sr-only">Akcje</span></th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row) => (
              <tr
                key={row.id}
                {...rowProps(row)}
                className={cn('align-middle transition-colors', onRowClick && 'cursor-pointer hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500')}
              >
                {columns.map((c, i) => (
                  <td key={c.header} className={cn('px-4 py-3', i > 0 && 'whitespace-nowrap', c.className)}>
                    {c.cell(row)}
                  </td>
                ))}
                {actions && (
                  <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                    <div className="flex justify-end gap-1">{actions(row)}</div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* mobile */}
      <ul className="divide-y divide-slate-100 md:hidden">
        {rows.map((row) => (
          <li
            key={row.id}
            {...rowProps(row)}
            className={cn('p-4', onRowClick && 'active:bg-slate-50')}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">{columns[0].cell(row)}</div>
              {actions && (
                <div className="flex shrink-0 gap-1" onClick={(e) => e.stopPropagation()}>
                  {actions(row)}
                </div>
              )}
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
              {columns.slice(1).filter((c) => !c.hideOnMobile).map((c) => (
                <div key={c.header} className="min-w-0">
                  <dt className="text-[11px] uppercase tracking-wide text-slate-400">{c.header}</dt>
                  <dd className="mt-0.5 text-sm">{c.cell(row)}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>

      {sorted.length > limit && (
        <div className="border-t border-slate-100 p-3 text-center">
          <Button variant="ghost" size="sm" onClick={() => setLimit(limit + PAGE)}>Pokaż więcej (jeszcze {sorted.length - limit})</Button>
        </div>
      )}
    </Card>
  );
}

/* ---------- Modal ---------- */

export function Modal({
  title,
  onClose,
  children,
  footer,
  size = 'md',
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'md' | 'lg' | 'xl';
}) {
  const panel = useRef<HTMLDivElement>(null);
  const dirty = useRef(false);

  /** Closing by accident (Escape, click outside, X) must not throw away typed data. */
  const tryClose = useCallback(() => {
    if (!dirty.current || confirm('Zamknąć bez zapisywania zmian?')) onClose();
  }, [onClose]);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    if (!panel.current?.contains(opener)) panel.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
      opener?.focus?.();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') tryClose();
      if (e.key !== 'Tab' || !panel.current) return;
      // keep keyboard focus inside the dialog
      const items = [...panel.current.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),input:not([hidden]):not(:disabled),select:not(:disabled),textarea')].filter((x) => x.offsetParent);
      const edge = e.shiftKey ? items[0] : items.at(-1);
      if (!items.length || document.activeElement === edge || !panel.current.contains(document.activeElement)) {
        e.preventDefault();
        (e.shiftKey ? items.at(-1) : items[0])?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [tryClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink-950/50 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={tryClose}>
      <div
        ref={panel}
        tabIndex={-1}
        onInput={() => (dirty.current = true)}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
        className={cn(
          'animate-in flex max-h-[92dvh] w-full flex-col outline-none rounded-t-2xl bg-surface shadow-2xl sm:rounded-2xl',
          size === 'md' ? 'sm:max-w-lg' : size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-4xl',
        )}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          <Button variant="ghost" size="icon" onClick={tryClose} aria-label="Zamknij">
            <X className="h-4 w-4" />
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 px-5 py-3.5">{footer}</div>}
      </div>
    </div>
  );
}

/* ---------- Form fields ---------- */

export const inputClass =
  'h-10 w-full rounded-lg border border-slate-200 bg-surface px-3 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20';

export function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn('block', className)}>
      <span className="mb-1.5 block text-xs font-medium text-slate-600">{label}</span>
      {children}
    </label>
  );
}

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(inputClass, props.className)} />;
}

export function Select({ options, ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & { options: { value: string; label: string }[] }) {
  return (
    <select {...props} className={cn(inputClass, 'pr-8', props.className)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={3} {...props} className={cn(inputClass, 'h-auto py-2', props.className)} />;
}

export function FormSection({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-4 [&+&]:mt-6 [&+&]:border-t [&+&]:border-slate-100 [&+&]:pt-6">
      {title && <legend className="float-left mb-4 w-full text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</legend>}
      <div className="clear-both grid grid-cols-1 gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

export function FormError({ message }: { message: string }) {
  if (!message) return null;
  return <p role="alert" className="mb-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{message}</p>;
}

/* ---------- Row actions ---------- */

export function RowActions({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => void }) {
  return (
    <>
      <Button variant="ghost" size="icon" onClick={onEdit} aria-label="Edytuj" title="Edytuj">
        <Pencil className="h-4 w-4" />
      </Button>
      <Button variant="danger" size="icon" onClick={onDelete} aria-label="Usuń" title="Usuń">
        <Trash2 className="h-4 w-4" />
      </Button>
    </>
  );
}
