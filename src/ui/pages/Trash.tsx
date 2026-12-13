import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { StoredSimulation } from '../../domain/simulation';
import { href } from '../router';
import { adapter, useOffline, useStoreChanges } from '../store';
import { Button, Card, Dialog, EmptyState, Note, Notice, PageHeader } from '../kit';

type Confirm = { kind: 'one'; sim: StoredSimulation } | { kind: 'all' };

export function Trash() {
  const { t, i18n } = useTranslation();
  const offline = useOffline();
  const [items, setItems] = useState<StoredSimulation[] | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState(false);
  /** What the last deletion could not do: `moved` simulations changed meanwhile, or the database failed. */
  const [outcome, setOutcome] = useState<{ moved: number; failed: boolean } | null>(null);
  const reload = useCallback(() => void adapter.listDeleted().then(setItems), []);
  useEffect(reload, [reload]);
  useStoreChanges((e) => {
    if (e.id !== 'defaults') reload();
  });
  const restore = async (s: StoredSimulation) => {
    await adapter.restore(s.id, s.rev, new Date().toISOString());
    reload();
  };

  /** Deletes for good, one by one: each only if it is still the trashed version that was on screen. */
  const purge = async (list: StoredSimulation[]) => {
    setBusy(true);
    setOutcome(null);
    let moved = 0;
    let failed = false;
    for (const s of list) {
      try {
        const r = await adapter.purge(s.id, s.rev);
        if (!r.ok) moved += 1;
      } catch {
        failed = true;
        break;
      }
    }
    setConfirm(null);
    setBusy(false);
    setOutcome(moved > 0 || failed ? { moved, failed } : null);
    reload();
  };

  const date = (iso: string | null) =>
    iso ? new Intl.DateTimeFormat(i18n.language).format(new Date(iso)) : '';
  const toDelete = confirm?.kind === 'one' ? [confirm.sim] : (items ?? []);

  return (
    <section>
      <PageHeader
        breadcrumb={[{ label: t('nav.home'), href: href.home() }, { label: t('trash.title') }]}
        title={t('trash.title')}
        subtitle={t('trash.keepNote')}
        actions={
          items && items.length > 0 ? (
            <Button
              variant="danger"
              icon="trash"
              disabled={offline || busy}
              onClick={() => setConfirm({ kind: 'all' })}
            >
              {t('trash.emptyAction')}
            </Button>
          ) : undefined
        }
      />
      {outcome?.failed && <Notice tone="warn">{t('trash.purgeFailed')}</Notice>}
      {outcome && outcome.moved > 0 && (
        <Notice tone="warn">{t('trash.purgeMoved', { count: outcome.moved })}</Notice>
      )}
      {items === null && <Note>{t('home.loading')}</Note>}
      {items?.length === 0 && <EmptyState text={t('trash.empty')} />}
      <ul className="grid cards">
        {items?.map((s) => (
          <Card as="li" key={s.id} className="sim-card">
            <h3>{s.data.name}</h3>
            <Note>{t('trash.deletedOn', { date: date(s.deletedAt) })}</Note>
            <div className="row wrap">
              <Button disabled={offline || busy} onClick={() => void restore(s)}>
                {t('trash.restore')}
              </Button>
              <Button
                variant="danger"
                icon="trash"
                disabled={offline || busy}
                onClick={() => setConfirm({ kind: 'one', sim: s })}
              >
                {t('trash.deleteForever')}
              </Button>
            </div>
          </Card>
        ))}
      </ul>
      {confirm && (
        <Dialog title={t('trash.confirmTitle')} onClose={() => !busy && setConfirm(null)}>
          <div className="stack">
            <p>
              {confirm.kind === 'one'
                ? t('trash.confirmOne', { name: confirm.sim.data.name })
                : t('trash.confirmAll', { count: toDelete.length })}
            </p>
            <Notice tone="warn">{t('trash.confirmWarning')}</Notice>
            <div className="row wrap">
              <Button variant="danger" icon="trash" disabled={busy} onClick={() => void purge(toDelete)}>
                {busy ? t('storage.working') : t('trash.deleteForever')}
              </Button>
              <Button disabled={busy} onClick={() => setConfirm(null)}>
                {t('storage.cancel')}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </section>
  );
}
