/** Lower case without Polish diacritics, so "lodz" finds "Łódź". */
export const fold = (s: string) => s.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** True when every word of the query appears somewhere in the fields. */
export function matches(query: string, ...fields: (string | undefined | null)[]) {
  const text = fold(fields.filter(Boolean).join(' '));
  return fold(query).split(/\s+/).every((word) => text.includes(word));
}

/** Polish plural: plural(5, 'faktura', 'faktury', 'faktur') → "5 faktur". */
export function plural(n: number, one: string, few: string, many: string) {
  const d = n % 10;
  const h = n % 100;
  return `${n} ${n === 1 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many}`;
}

export function daysLabel(days: number): string {
  if (days >= 9999) return '-';
  if (days < 0) return `${plural(-days, 'dzień', 'dni', 'dni')} po terminie`;
  if (days === 0) return 'dziś';
  if (days === 1) return 'jutro';
  return `za ${days} dni`;
}
