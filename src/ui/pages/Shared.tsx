import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { decodeShare } from '../../exports/share';
import { useCommunes } from '../../geo/snapshot';
import { useSummaries } from '../engineClient';
import { formatEuros } from '../money';
import { headlineRow } from '../summary';
import { href } from '../router';
import { importSimulations } from '../store';
import { Badge, BadgeGroup, Button, Card, Loading, Notice, PageHeader, Stat } from '../kit';

/**
 * A simulation opened from a share link. Nothing is written until the user adds it: the figures shown are computed
 * now from the inputs in the link (ADR-016), exactly as for a saved simulation.
 */
export function Shared({ payload }: { payload: string }) {
  const { t, i18n } = useTranslation();
  const decoded = useMemo(() => decodeShare(payload), [payload]);
  const sim = decoded.ok ? decoded.simulations[0] : undefined;
  const { data: communes } = useCommunes();
  const [c] = useSummaries([sim], communes?.index);
  const [busy, setBusy] = useState(false);
  const eur = (v: number) => formatEuros(v, i18n.language);
  const row = c ? headlineRow(c.rows) : undefined;
  const add = async () => {
    if (!sim) return;
    setBusy(true);
    const plan = await importSimulations([sim], t('home.copy'));
    const added = plan.create[0];
    // Same content already saved: open that simulation instead of adding a second one.
    location.hash = added ? href.editor(added.id) : href.editor(sim.id);
  };

  return (
    <section>
      <PageHeader
        breadcrumb={[{ label: t('nav.home'), href: href.home() }, { label: t('shared.title') }]}
        title={sim ? sim.name : t('shared.title')}
        subtitle={t('shared.subtitle')}
        actions={
          sim && (
            <Button variant="primary" icon="plus" disabled={busy} onClick={() => void add()}>
              {t('shared.add')}
            </Button>
          )
        }
      />
      {!decoded.ok && <Notice tone="warn">{t(`shared.error.${decoded.error}`)}</Notice>}
      {decoded.ok && !sim && (
        <Notice tone="warn">
          {t('shared.invalid', {
            details: decoded.issues.map((i) => i.paths.join(', ') || '?').join('; '),
          })}
        </Notice>
      )}
      {sim && (
        <>
          <Notice>{t('shared.notSaved')}</Notice>
          <Card>
            <BadgeGroup>
              <Badge>{t(`usage.${sim.usage}`)}</Badge>
              <Badge>{t(`propertyType.${sim.propertyType}`)}</Badge>
              <Badge>{t(`acquisition.${sim.acquisition}`)}</Badge>
            </BadgeGroup>
            <Loading active={!c}>
              <div className="sim-metrics">
                <Stat label={t('home.projectCost')} value={c ? eur(c.plan.projectCost) : '0 000 €'} />
                <Stat label={t('home.borrowed')} value={c ? eur(c.plan.remainingToFinance) : '0 000 €'} />
                <Stat
                  label={t('home.monthly')}
                  value={row ? eur(row.peakMonthlyWithInsurance) : c ? '—' : '0 000 €'}
                  sub={!c ? '0000' : row ? t('home.overYears', { n: row.years }) : t('home.noLoan')}
                />
              </div>
            </Loading>
          </Card>
        </>
      )}
    </section>
  );
}
