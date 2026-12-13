import type { TFunction } from 'i18next';
import type { Engine } from '../storage/connection';

/** The sentence for a connection or preparation problem of `engine`, with the technical detail when there is one. */
export function problemText(t: TFunction, engine: Engine, code: string, detail?: string): string {
  const own = engine === 'pocketbase' ? '' : t(`storage.${engine}Problem.${code}`, { defaultValue: '' });
  const text = own || t(`storage.problem.${code}`, { defaultValue: t('storage.problem.failed') });
  return `${text}${detail ? ` (${detail})` : ''}`;
}
