const pad = (n: number) => String(n).padStart(2, '0');

/** YYYY-MM-DD in local time (toISOString would shift the day around midnight). */
export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => isoDate(new Date());

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Calendar day as a local Date (new Date('2026-01-01') would be midnight UTC). */
function parse(value: string): Date {
  const m = DAY.exec(value);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(value);
}
const valid = (d: Date) => !Number.isNaN(d.getTime());

export function addDays(iso: string, days: number) {
  const d = parse(iso);
  if (!valid(d)) return iso;
  d.setDate(d.getDate() + days);
  return isoDate(d);
}

/** Same day n years later; 29 February becomes 28 February. */
export function addYears(iso: string, years: number) {
  const d = parse(iso);
  if (!valid(d)) return iso;
  const month = d.getMonth();
  d.setFullYear(d.getFullYear() + years);
  if (d.getMonth() !== month) d.setDate(0);
  return isoDate(d);
}

export const inYear = () => addYears(today(), 1);

/** Whole calendar days from today; 9999 when there is no date. Counted in UTC, so clock changes don't matter. */
export function daysUntil(date?: string): number {
  const d = date ? parse(date) : null;
  if (!d || !valid(d)) return 9999;
  const now = new Date();
  return Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000);
}

export function formatDate(value?: string): string {
  const d = value ? parse(value) : null;
  return d && valid(d) ? `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}` : '-';
}

/** Day and time of an event, e.g. "27.12, 14:05". */
export const formatDateTime = (iso: string) => new Date(iso).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
