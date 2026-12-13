import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Notice, Switch } from '../../kit';

/** Last step of every engine: the database answers, choose whether to bring the local simulations, then switch. */
export function ReadyStep({
  copyLocal,
  onCopyLocal,
  busy,
  onUse,
  onCancel,
  children,
}: {
  copyLocal: boolean;
  onCopyLocal: (v: boolean) => void;
  busy: boolean;
  onUse: () => void;
  onCancel: () => void;
  /** What is specific to the engine (the access key to keep, a warning…). */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="stack">
      <Notice>{t('storage.ready')}</Notice>
      {children}
      <Switch
        label={t('storage.copyLocal')}
        help={t('storage.copyLocalHelp')}
        checked={copyLocal}
        onChange={onCopyLocal}
      />
      <div className="row wrap">
        <Button variant="primary" disabled={busy} onClick={onUse}>
          {t('storage.use')}
        </Button>
        <Button onClick={onCancel}>{t('storage.cancel')}</Button>
      </div>
    </div>
  );
}
