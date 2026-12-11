import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { adapter, createSimulation, duplicateSimulation, useSimulations } from '../store';
import { href } from '../router';
import { formatEuros } from '../money';
import { useCommunes } from '../../geo/snapshot';
import { zoneLabel } from '../CommunePicker';
import { computeFor, headlineRow } from '../summary';
import { Badge, Button, Card, Icon, Menu, PageHeader, Stat, toneOf } from '../kit';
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
      {items === null && <p className="muted">{t('home.loading')}</p>}
      {items?.length === 0 && (
        <Card className="empty">
          <h2>{t('home.emptyTitle')}</h2>
          <p className="muted">{t('home.emptyText')}</p>
          <p>
            <Button variant="primary" icon="plus" onClick={() => void create()}>
              {t('home.start')}
            </Button>
          </p>
        </Card>
      )}
      <ul className="grid cards">
        {items?.map((s) => {
          const c = computeFor(s.data, communes?.index);
          const row = headlineRow(c.rows);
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
              <div className="row wrap">{tags(s.data, communes?.index, t)}</div>
              <div className="sim-metrics">
                <Stat compact label={t('home.projectCost')} value={eur(c.plan.projectCost)} />
                <Stat compact label={t('home.borrowed')} value={eur(c.plan.remainingToFinance)} />
                <Stat
                  compact
                  label={t('home.monthly')}
                  value={row ? eur(row.peakMonthlyWithInsurance) : '—'}
                  sub={row ? t('home.overYears', { n: row.years }) : t('home.noLoan')}
                />
              </div>
              <div className="row between">
                <span className="muted stat-sub">{t('home.computedOn', { date: today })}</span>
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
