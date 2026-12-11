/** Euros typed by the user <-> integer cents (no float arithmetic on stored values). */
export function eurosToCents(text: string): number {
  const clean = text.replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d{0,2})?$/.test(clean)) return 0;
  const [int = '0', dec = ''] = clean.split('.');
  return Number(int) * 100 + Number(dec.padEnd(2, '0'));
}
export function centsToEurosText(cents: number): string {
  if (!cents) return '';
  const int = Math.trunc(cents / 100);
  const dec = cents % 100;
  return dec ? `${int},${String(dec).padStart(2, '0')}` : String(int);
}
export function formatEuros(cents: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(cents / 100);
}
