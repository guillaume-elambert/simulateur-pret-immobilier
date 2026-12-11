import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SimulationInput } from '../../domain/simulation';
import { computeSimulation } from '../../engine/compute';
import { useCommunes } from '../../geo/snapshot';
import { zoneLabel } from '../CommunePicker';
import { formatEuros } from '../money';
import { href } from '../router';
import { adapter } from '../store';
import { Badge, Card, PageHeader, SelectField } from '../kit';

/** Side-by-side comparison. Everything is recomputed from inputs with today's date (ADR-016). */
export function Compare({ ids }: { ids: string[] }) {
  const { t, i18n } = useTranslation();
  const { data: communes } = useCommunes();
  const [sims, setSims] = useState<(SimulationInput | null)[] | null>(null);
  const [years, setYears] = useState<number | null>(null);
  useEffect(() => {
    void Promise.all(ids.map((id) => adapter.get(id))).then((r) =>
      setSims(r.map((s) => (s && !s.deletedAt ? s.data : null))),
    );
  }, [ids.join(',')]);

  if (ids.length < 2)
    return (
      <p>
        {t('compare.needTwo')} <a href={href.home()}>{t('editor.back')}</a>
      </p>
    );
  if (!sims) return <p className="muted">{t('home.loading')}</p>;

  const iso = new Date().toISOString().slice(0, 10);
  const eur = (v: number) => formatEuros(v, i18n.language);
  const tbc = <Badge tone="amber">{t('tbc')}</Badge>;
  const results = sims.map((s) =>
    s
      ? computeSimulation(s, iso, {
          zone: s.communeInsee ? (communes?.index.byCode.get(s.communeInsee)?.zone ?? null) : null,
        })
      : null,
  );
  const options = [...new Set(sims.flatMap((s) => s?.comparedYears ?? [10, 15, 20, 25, 30]))].sort(
    (a, b) => a - b,
  );
  const y = years ?? options[Math.floor(options.length / 2)] ?? 20;
  const pct = (v: number | null | undefined) =>
    v == null ? tbc : `${new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(v)} %`;

  const cell = (fn: (s: SimulationInput, r: NonNullable<(typeof results)[number]>) => React.ReactNode) =>
    sims.map((s, i) => (
      <td key={ids[i]} className="num">
        {s && results[i] ? fn(s, results[i]!) : t('compare.missing')}
      </td>
    ));
  const rowAt = (r: NonNullable<(typeof results)[number]>) => r.rows.find((x) => x.years === y);

  return (
    <section>
      <PageHeader
        breadcrumb={[{ label: t('nav.home'), href: href.home() }, { label: t('compare.title') }]}
        title={t('compare.title')}
        actions={
          <SelectField
            label={t('compare.duration')}
            value={String(y)}
            options={options.map((o) => ({ value: String(o), label: t('chart.years', { n: o }) }))}
            onChange={(v) => setYears(Number(v))}
          />
        }
      />
      <Card flush className="table-scroll">
        <table className="table">
          <thead>
            <tr>
              <th />
              {sims.map((s, i) => (
                <th key={ids[i]}>{s ? <a href={href.editor(ids[i]!)}>{s.name}</a> : t('compare.missing')}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>{t('compare.row.commune')}</th>
              {cell((s) => {
                const c = s.communeInsee ? communes?.index.byCode.get(s.communeInsee) : undefined;
                return c ? `${c.name} · ${zoneLabel(s.zoneOverride ?? c.zone)}` : tbc;
              })}
            </tr>
            <tr>
              <th>{t('compare.row.acquisition')}</th>
              {cell((s) => t(`acquisition.${s.acquisition}`))}
            </tr>
            <tr>
              <th>{t('compare.row.project')}</th>
              {cell((_, r) => (
                <>
                  {eur(r.plan.projectCost)} {!r.projectCostComplete && tbc}
                </>
              ))}
            </tr>
            <tr>
              <th>{t('compare.row.financing')}</th>
              {cell((_, r) => eur(r.plan.financingNeed))}
            </tr>
            <tr>
              <th>{t('compare.row.remaining')}</th>
              {cell((_, r) => eur(r.plan.remainingToFinance))}
            </tr>
            <tr>
              <th>
                {t('compare.row.monthly')} ({y})
              </th>
              {cell((_, r) => {
                const x = rowAt(r);
                return x ? eur(x.peakMonthlyWithInsurance) : t('compare.noRow');
              })}
            </tr>
            <tr>
              <th>{t('compare.row.interest')}</th>
              {cell((_, r) => {
                const x = rowAt(r);
                return x ? eur(x.totalInterest) : '—';
              })}
            </tr>
            <tr>
              <th>{t('compare.row.creditCost')}</th>
              {cell((_, r) => {
                const x = rowAt(r);
                return x ? eur(x.creditCost) : '—';
              })}
            </tr>
            <tr>
              <th>{t('compare.row.taeg')}</th>
              {cell((_, r) => pct(rowAt(r)?.taegPercent))}
            </tr>
            <tr>
              <th>{t('compare.row.debt')}</th>
              {cell((_, r) => pct(rowAt(r)?.debtRatioPercent))}
            </tr>
          </tbody>
        </table>
      </Card>
    </section>
  );
}
