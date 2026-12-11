import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { adapter, createSimulation, duplicateSimulation, useSimulations } from '../store';
import { href } from '../router';
import { formatEuros } from '../money';
import { useCommunes } from '../../geo/snapshot';
import { zoneLabel } from '../CommunePicker';
import type { StoredSimulation } from '../../domain/simulation';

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

  return (
    <section>
      <div className="row between">
        <h2>{t('home.title')}</h2>
        <div className="row">
          <button
            className="btn"
            disabled={selected.length < 2}
            onClick={() => (location.hash = href.compare(selected))}
          >
            {t('home.compare')}
          </button>
          <button className="btn primary" onClick={() => void create()}>
            {t('home.new')}
          </button>
        </div>
      </div>
      {items === null && <p className="muted">{t('home.loading')}</p>}
      {items?.length === 0 && (
        <div className="card empty">
          <h3>{t('home.emptyTitle')}</h3>
          <p className="muted">{t('home.emptyText')}</p>
          <button className="btn primary" onClick={() => void create()}>
            {t('home.start')}
          </button>
        </div>
      )}
      <ul className="grid">
        {items?.map((s) => (
          <li key={s.id} className="card sim">
            <div className="row between">
              <label className="row">
                <input
                  type="checkbox"
                  checked={selected.includes(s.id)}
                  onChange={() => toggle(s.id)}
                  aria-label={t('home.select')}
                />
              </label>
              <details className="menu">
                <summary aria-label={t('home.menu')}>⋯</summary>
                <div className="menu-list">
                  <button onClick={() => void duplicate(s)}>{t('home.duplicate')}</button>
                  <button onClick={() => void rename(s)}>{t('home.rename')}</button>
                  <button onClick={() => void trash(s)}>{t('home.trash')}</button>
                </div>
              </details>
            </div>
            <h3>
              <a href={href.editor(s.id)}>{s.data.name}</a>
            </h3>
            <p className="muted">
              {s.data.communeInsee
                ? (communes?.index.byCode.get(s.data.communeInsee)?.name ??
                  `${t('home.commune')} ${s.data.communeInsee}`)
                : t('home.noCommune')}
            </p>
            <div className="row wrap">
              <span className="badge">{t(`usage.${s.data.usage}`)}</span>
              {zoneBadge(s.data, communes?.index, t)}
            </div>
            <dl className="kv">
              <dt>{t('home.price')}</dt>
              <dd className="num">{formatEuros(s.data.priceCents, i18n.language)}</dd>
              <dt>{t('home.works')}</dt>
              <dd className="num">{formatEuros(s.data.worksCents, i18n.language)}</dd>
              <dt>{t('home.contribution')}</dt>
              <dd className="num">{formatEuros(s.data.contributionCents, i18n.language)}</dd>
            </dl>
            <a className="btn" href={href.results(s.id)}>
              {t('results.title')}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

import type { Index } from '../../geo/search';
import type { TFunction } from 'i18next';
import type { SimulationInput } from '../../domain/simulation';

/** Zone is recomputed at every render from the snapshot; a manual override is shown as such, never merged silently. */
function zoneBadge(sim: SimulationInput, index: Index | undefined, t: TFunction) {
  if (sim.zoneOverride)
    return (
      <span className="badge sage">
        {t('editor.zone')} {zoneLabel(sim.zoneOverride)} · {t('editor.zoneManual')}
      </span>
    );
  const c = sim.communeInsee ? index?.byCode.get(sim.communeInsee) : undefined;
  return c?.zone ? (
    <span className="badge sage">
      {t('editor.zone')} {zoneLabel(c.zone)}
    </span>
  ) : (
    <span className="badge amber">{t('tbc')}</span>
  );
}
