import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { adapter, createSimulation, duplicateSimulation, useSimulations } from '../store';
import { href } from '../router';
import { formatEuros } from '../money';
import { useCommunes } from '../../geo/snapshot';
import { zoneLabel } from '../CommunePicker';
import { headlineRow } from '../summary';
import { useSummaries } from '../engineClient';
import {
  Badge,
  BadgeGroup,
  Button,
  Card,
  EmptyState,
  Icon,
  Loading,
  Menu,
  Note,
  PageHeader,
  Stat,
  toneOf,
} from '../kit';
import { DefaultsPanel } from '../DefaultsPanel';
import type { StoredSimulation } from '../../domain/simulation';
import type { Index } from '../../geo/search';
import type { TFunction } from 'i18next';
import type { SimulationInput } from '../../domain/simulation';

export function Home() {
  const { t, i18n } = useTranslation();
  const { items, reload } = useSimulations();
  const { data: communes } = useCommunes();
  const [selected, setSelected] = useState<string[]>([]);
  const toggle = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const create = async () => {
    location.hash = href.editor(await createSimulation(t('home.defaultName')));
  };
  const trash = async (s: StoredSimulation) => {
    await adapter.softDelete(s.id, s.rev, new Date().toISOString());
    reload();
  };
  const rename = async (s: StoredSimulation) => {
    const name = window.prompt(t('home.renamePrompt'), s.data.name)?.trim();
    if (name) {
      await adapter.putIfRev(s.id, s.rev, { ...s.data, name }, new Date().toISOString());
      reload();
    }
  };
  const duplicate = async (s: StoredSimulation) => {
    await duplicateSimulation(s, t('home.copy'));
    reload();
  };
  const summaries = useSummaries(items?.map((s) => s.data) ?? [], communes?.index);
  const eur = (v: number) => formatEuros(v, i18n.language);
  const today = new Intl.DateTimeFormat(i18n.language).format(new Date());

  return (
    <section>
      <PageHeader
        title={t('home.title')}
        subtitle={t('home.subtitle')}
        actions={
          <>
            <Button
              icon="chart"
              disabled={selected.length < 2}
              onClick={() => (location.hash = href.compare(selected))}
            >
              {t('home.compare')}
            </Button>
            <Button variant="primary" icon="plus" onClick={() => void create()}>
              {t('home.new')}
            </Button>
          </>
        }
      />
      <DefaultsPanel />
      {items === null && <Note>{t('home.loading')}</Note>}
      {items?.length === 0 && (
        <EmptyState
          title={t('home.emptyTitle')}
          text={t('home.emptyText')}
          action={
            <Button variant="primary" icon="plus" onClick={() => void create()}>
              {t('home.start')}
            </Button>
          }
        />
      )}
      <ul className="grid cards">
        {items?.map((s, i) => {
          const c = summaries[i];
          const row = c ? headlineRow(c.rows) : undefined;
          return (
            <Card as="li" key={s.id} className="sim-card">
              <div className="row between">
                <div className="row">
                  <input
                    type="checkbox"
                    checked={selected.includes(s.id)}
                    onChange={() => toggle(s.id)}
                    aria-label={t('home.select')}
                  />
                  <span className={`dot seg-${toneOf(s.id)}`} aria-hidden="true" />
                  <h3>
                    <a href={href.editor(s.id)}>{s.data.name}</a>
                  </h3>
                </div>
                <Menu
                  label={t('home.menu')}
                  items={[
                    { label: t('home.duplicate'), onClick: () => void duplicate(s) },
                    { label: t('home.rename'), onClick: () => void rename(s) },
                    { label: t('home.trash'), onClick: () => void trash(s) },
                  ]}
                />
              </div>
              <BadgeGroup>{tags(s.data, communes?.index, t)}</BadgeGroup>
              <Loading active={!c}>
                <div className="sim-metrics">
                  <Stat
                    compact
                    label={t('home.projectCost')}
                    value={c ? eur(c.plan.projectCost) : '0 000 €'}
                  />
                  <Stat
                    compact
                    label={t('home.borrowed')}
                    value={c ? eur(c.plan.remainingToFinance) : '0 000 €'}
                  />
                  <Stat
                    compact
                    label={t('home.monthly')}
                    value={row ? eur(row.peakMonthlyWithInsurance) : c ? '—' : '0 000 €'}
                    sub={!c ? '0000' : row ? t('home.overYears', { n: row.years }) : t('home.noLoan')}
                  />
                </div>
              </Loading>
              <div className="row between">
                <Note as="span">{t('home.computedOn', { date: today })}</Note>
                <a href={href.results(s.id)}>
                  {t('results.title')} <Icon name="chevronRight" size={14} />
                </a>
              </div>
            </Card>
          );
        })}
      </ul>
    </section>
  );
}

/** Commune, usage and zone tags. The zone is recomputed at every render; a manual override is shown as such. */
function tags(sim: SimulationInput, index: Index | undefined, t: TFunction) {
  const c = sim.communeInsee ? index?.byCode.get(sim.communeInsee) : undefined;
  const zone = sim.zoneOverride ? (
    <Badge tone="sage">
      {t('editor.zone')} {zoneLabel(sim.zoneOverride)} · {t('editor.zoneManual')}
    </Badge>
  ) : c?.zone ? (
    <Badge tone="sage">
      {t('editor.zone')} {zoneLabel(c.zone)}
    </Badge>
  ) : (
    <Badge tone="amber" icon="alert">
      {t('home.zoneTbc')}
    </Badge>
  );
  return (
    <>
      <Badge icon="pin">
        {c?.name ?? (sim.communeInsee ? `INSEE ${sim.communeInsee}` : t('home.noCommune'))}
      </Badge>
      <Badge>{t(`usage.${sim.usage}`)}</Badge>
      {zone}
    </>
  );
}
