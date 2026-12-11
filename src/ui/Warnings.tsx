import { useTranslation } from 'react-i18next';
import type { Computation } from '../engine/compute';
import { Notice } from './kit';

/** Loan set-up notices from the engine, shown on the editor summary and on the results page. */
export function Warnings({ codes }: { codes: Computation['warnings'] }) {
  const { t } = useTranslation();
  return (
    <>
      {codes.map((c) => (
        <Notice key={c} tone="warn">
          {t(`warning.${c}`)}
        </Notice>
      ))}
    </>
  );
}
