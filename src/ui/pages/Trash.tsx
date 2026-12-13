import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { StoredSimulation } from '../../domain/simulation';
import { href } from '../router';
import { adapter, useOffline, useStoreChanges } from '../store';
import { Button, Card, EmptyState, Note, PageHeader } from '../kit';

export function Trash() {
  const { t, i18n } = useTranslation();
  const offline = useOffline();
  const [items, setItems] = useState<StoredSimulation[] | null>(null);
  const reload = useCallback(() => void adapter.listDeleted().then(setItems), []);
  useEffect(reload, [reload]);
  useStoreChanges((e) => {
    if (e.id !== 'defaults') reload();
  });
  const restore = async (s: StoredSimulation) => {
    await adapter.restore(s.id, s.rev, new Date().toISOString());
    reload();
  };
  return (
    <section>
      <PageHeader
        breadcrumb={[{ label: t('nav.home'), href: href.home() }, { label: t('trash.title') }]}
        title={t('trash.title')}
      />
      {items === null && <Note>{t('home.loading')}</Note>}
      {items?.length === 0 && <EmptyState text={t('trash.empty')} />}
      <ul className="grid cards">
        {items?.map((s) => (
          <Card as="li" key={s.id} className="sim-card">
            <h3>{s.data.name}</h3>
            <Note>
              {t('trash.deletedOn', {
                date: s.deletedAt ? new Intl.DateTimeFormat(i18n.language).format(new Date(s.deletedAt)) : '',
              })}
            </Note>
            <div>
              <Button disabled={offline} onClick={() => void restore(s)}>
                {t('trash.restore')}
              </Button>
            </div>
          </Card>
        ))}
      </ul>
    </section>
  );
}
