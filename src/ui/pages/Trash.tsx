import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { StoredSimulation } from '../../domain/simulation';
import { adapter } from '../store';

export function Trash() {
  const { t, i18n } = useTranslation();
  const [items, setItems] = useState<StoredSimulation[] | null>(null);
  const reload = useCallback(() => void adapter.listDeleted().then(setItems), []);
  useEffect(reload, [reload]);
  const restore = async (s: StoredSimulation) => {
    await adapter.restore(s.id, s.rev, new Date().toISOString());
    reload();
  };
  return (
    <section>
      <h2>{t('trash.title')}</h2>
      {items === null && <p className="muted">{t('home.loading')}</p>}
      {items?.length === 0 && <p className="muted">{t('trash.empty')}</p>}
      <ul className="grid">
        {items?.map((s) => (
          <li key={s.id} className="card">
            <h3>{s.data.name}</h3>
            <p className="muted">
              {t('trash.deletedOn', {
                date: s.deletedAt ? new Intl.DateTimeFormat(i18n.language).format(new Date(s.deletedAt)) : '',
              })}
            </p>
            <button className="btn" onClick={() => void restore(s)}>
              {t('trash.restore')}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
