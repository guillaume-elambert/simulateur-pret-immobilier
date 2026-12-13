import type { TFunction } from 'i18next';
import { formatEuros } from './money';

/** The screen name of a field path (`bankDeferral.items.x.months` is shown as its top-level field). */
export const fieldLabel = (t: TFunction, path: string): string =>
  t(`sync.field.${path.split('.')[0]}`, { defaultValue: path.split('.')[0] });

/** A stored value in words, for the conflict dialog. Never a raw object dump of a whole simulation. */
export function formatValue(t: TFunction, language: string, path: string, v: unknown): string {
  const top = path.split('.')[0] ?? '';
  if (v === undefined || v === null) return t('sync.unset');
  if (typeof v === 'boolean') return t(v ? 'sync.yes' : 'sync.no');
  if (typeof v === 'number') return top.endsWith('Cents') ? formatEuros(v, language) : String(v);
  if (typeof v === 'string') {
    if (top === 'usage' || top === 'propertyType' || top === 'acquisition')
      return t(`${top}.${v}`, { defaultValue: v });
    return v === '' ? t('sync.empty') : v;
  }
  if (Array.isArray(v)) return top === 'loans' ? t('sync.loans', { count: v.length }) : v.join(', ');
  const json = JSON.stringify(v);
  return json.length > 80 ? `${json.slice(0, 77)}…` : json;
}
