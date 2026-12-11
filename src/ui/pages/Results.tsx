import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SimulationInput } from '../../domain/simulation';
import { adapter } from '../store';
import { href } from '../router';
import { formatEuros } from '../money';

const AIDS = ['PTZ', 'Action Logement', 'Éco-PTZ', "MaPrimeRénov'"] as const;
const AID_KIND: Record<(typeof AIDS)[number], 'loan' | 'grant'> = {
  PTZ: 'loan',
  'Action Logement': 'loan',
  'Éco-PTZ': 'loan',
  "MaPrimeRénov'": 'grant',
};

export function Results({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const [data, setData] = useState<SimulationInput | null | undefined>(undefined);
  useEffect(() => {
    void adapter.get(id).then((s) => setData(s && !s.deletedAt ? s.data : null));
  }, [id]);
  if (data === undefined) return <p className="muted">{t('home.loading')}</p>;
  if (data === null)
    return (
      <p>
        {t('editor.notFound')} <a href={href.home()}>{t('editor.back')}</a>
      </p>
    );
  const today = new Intl.DateTimeFormat(i18n.language).format(new Date());
  const tbc = <span className="badge amber">{t('tbc')}</span>;
  const years = data.comparedYears ?? [10, 15, 20, 25, 30];

  return (
    <section>
      <div className="row between">
        <a href={href.editor(id)}>← {t('editor.back')}</a>
        <span className="muted">{t('calc', { date: today })}</span>
      </div>
      <h2>
        {data.name} · {t('results.title')}
      </h2>
      <div className="grid three">
        {(['project', 'financing', 'credit'] as const).map((k) => (
          <div key={k} className="card">
            <h3>{t(`results.${k}`)}</h3>
            <p className="big">{tbc}</p>
            <p className="muted">{t('engineSoon')}</p>
          </div>
        ))}
      </div>

      <h3>{t('results.recap')}</h3>
      <dl className="kv card">
        <dt>{t('editor.price')}</dt>
        <dd className="num">{formatEuros(data.priceCents, i18n.language)}</dd>
        <dt>{t('editor.works')}</dt>
        <dd className="num">{formatEuros(data.worksCents, i18n.language)}</dd>
        <dt>{t('editor.contribution')}</dt>
        <dd className="num">{formatEuros(data.contributionCents, i18n.language)}</dd>
      </dl>

      <h3>{t('results.aids')}</h3>
      <table className="card">
        <thead>
          <tr>
            <th>{t('results.aidName')}</th>
            <th>{t('results.aidKind')}</th>
            <th>{t('results.aidAmount')}</th>
            <th>{t('results.aidStatus')}</th>
          </tr>
        </thead>
        <tbody>
          {AIDS.map((a) => (
            <tr key={a}>
              <td>{a}</td>
              <td>{AID_KIND[a] === 'loan' ? `↻ ${t('results.loan')}` : `✓ ${t('results.grant')}`}</td>
              <td>{tbc}</td>
              <td>
                <span className="badge amber">{t('results.tbcStatus')}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">{t('results.sources')}</p>

      <h3>{t('results.comparison')}</h3>
      <table className="card">
        <thead>
          <tr>
            <th>{t('results.duration')}</th>
            <th>{t('results.monthly')}</th>
            <th>{t('results.interest')}</th>
            <th>{t('results.taeg')}</th>
            <th>{t('results.debt')}</th>
          </tr>
        </thead>
        <tbody>
          {years.map((y) => (
            <tr key={y}>
              <td>{y}</td>
              <td>{tbc}</td>
              <td>{tbc}</td>
              <td>{tbc}</td>
              <td>{tbc}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>{t('results.chart')}</h3>
      <div className="card">
        <p className="muted">{t('results.chartSoon')}</p>
      </div>
    </section>
  );
}
