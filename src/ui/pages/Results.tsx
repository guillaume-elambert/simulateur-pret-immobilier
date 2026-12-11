import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SimulationInput } from '../../domain/simulation';
import { computeSimulation } from '../../engine/compute';
import { adapter } from '../store';
import { href } from '../router';
import { formatEuros } from '../money';
import { useCommunes } from '../../geo/snapshot';
import { zoneLabel } from '../CommunePicker';
import { hcsfLimits } from '../../rules/hcsf';
import { BarChart } from '../charts/BarChart';
import { StackedBars } from '../charts/StackedBars';

export function Results({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const [data, setData] = useState<SimulationInput | null | undefined>(undefined);
  const { data: communes } = useCommunes();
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

  // Reference date = today at each opening (ADR-016); everything below is recomputed, never stored.
  const iso = new Date().toISOString().slice(0, 10);
  const today = new Intl.DateTimeFormat(i18n.language).format(new Date());
  const commune = data.communeInsee ? communes?.index.byCode.get(data.communeInsee) : undefined;
  const c = computeSimulation(data, iso, { zone: commune?.zone ?? null });
  const eur = (v: number) => formatEuros(v, i18n.language);
  const tbc = <span className="badge amber">{t('tbc')}</span>;
  const pct = (v: number | null) =>
    v === null ? tbc : `${new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(v)} %`;
  // Numbers in rule explanations are formatted for the active language (comma in French, spaces for thousands).
  const nf = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 });
  const localized = (params?: Record<string, string | number>) =>
    Object.fromEntries(
      Object.entries(params ?? {}).map(([k, v]) => [k, typeof v === 'number' ? nf.format(v) : v]),
    );
  const last = c.rows[c.rows.length - 1];
  // Monthly burden the bank would accept at the HCSF debt-ratio limit (same basis as the debt ratio column).
  const limits = hcsfLimits(iso, data.acquisition !== 'existing');
  const income = data.netMonthlyIncomeCents ?? 0;
  const limitCents =
    limits && income > 0
      ? Math.round((income * limits.maxDebtRatioPercent) / 100) - (data.existingMonthlyDebtCents ?? 0)
      : 0;
  const monthlyLimit =
    limitCents > 0
      ? { value: limitCents, label: t('chart.limit', { limit: limits!.maxDebtRatioPercent }) }
      : null;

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
        <div className="card">
          <h3>{t('results.project')}</h3>
          <p className="big num">{eur(c.plan.projectCost)}</p>
          {!c.projectCostComplete && (
            <p className="muted">
              {tbc} {t('results.projectPartial')}
            </p>
          )}
        </div>
        <div className="card">
          <h3>{t('results.financing')}</h3>
          <p className="big num">{eur(c.plan.financingNeed)}</p>
          <p className="muted">
            {t('results.remainingToFinance')} : {eur(c.plan.remainingToFinance)}
            {c.plan.surplus > 0 && ` · ${t('results.surplus')} : ${eur(c.plan.surplus)}`}
          </p>
          {c.uncoveredNeed > 0 && (
            <p>
              <span className="badge amber">{t('results.uncovered', { amount: eur(c.uncoveredNeed) })}</span>
            </p>
          )}
          {c.postWorksMonthly > 0 && (
            <p className="muted">{t('results.worksLoanMonthly', { amount: eur(c.postWorksMonthly) })}</p>
          )}
          {c.cashAdvance > 0 && (
            <p className="muted">{t('results.cashAdvance', { amount: eur(c.cashAdvance) })}</p>
          )}
        </div>
        <div className="card">
          <h3>{t('results.credit')}</h3>
          {last ? <p className="big num">{eur(last.creditCost)}</p> : <p className="big">{tbc}</p>}
          <p className="muted">{t('results.method')}</p>
          <p className="muted">{t('results.creditIncludes')}</p>
        </div>
      </div>

      {c.fees && (
        <>
          <h3>{t(c.fees.partial ? 'results.feesTitleNew' : 'results.feesTitle')}</h3>
          <dl className="kv card">
            <dt>{t('results.emoluments')}</dt>
            <dd className="num">{c.fees.partial ? tbc : eur(c.fees.emolumentsHt)}</dd>
            <dt>{t('results.vat')}</dt>
            <dd className="num">{c.fees.partial ? tbc : eur(c.fees.vat)}</dd>
            <dt>{t('results.csi')}</dt>
            <dd className="num">{eur(c.fees.csi)}</dd>
            <dt>{t('results.dmto')}</dt>
            <dd className="num">{eur(c.fees.dmto)}</dd>
            <dt>{t('results.formalities')}</dt>
            <dd className="num">{c.fees.partial ? tbc : eur(c.fees.formalities)}</dd>
            <dt>
              <strong>{t('results.total')}</strong>
            </dt>
            <dd className="num">
              <strong>{eur(c.fees.total)}</strong>
            </dd>
          </dl>
          {c.fees.warnings.map((w) => (
            <p key={w} className="banner">
              {w.startsWith('special_regime')
                ? t('results.warnSpecial')
                : w === 'emoluments_not_modelled'
                  ? t('results.warnEmoluments')
                  : w === 'csi_base_unsettled'
                    ? t('results.warnCsi')
                    : t('results.warnFlat')}
            </p>
          ))}
          {c.fees.confidence !== 'official' && (
            <p>
              <span className="badge amber">{c.fees.confidence}</span>
            </p>
          )}
          <p className="muted">
            {t('results.sourcesFees')} :{' '}
            {c.fees.sources.map((x, i) => (
              <span key={x.url}>
                {i > 0 && ' · '}
                <a href={x.url} rel="noreferrer" target="_blank">
                  {x.title.slice(0, 60)}
                </a>
              </span>
            ))}
          </p>
        </>
      )}

      <h3>{t('results.recap')}</h3>
      <dl className="kv card">
        <dt>{t('editor.s2')}</dt>
        <dd>{commune ? `${commune.name} (${commune.postalCodes[0]})` : (data.communeInsee ?? '—')}</dd>
        <dt>{t('editor.zoneOfficial')}</dt>
        <dd>{commune?.zone ? zoneLabel(commune.zone) : tbc}</dd>
        {data.zoneOverride && (
          <>
            <dt>{t('editor.zoneManual')}</dt>
            <dd>
              {zoneLabel(data.zoneOverride)}
              {commune?.zone && commune.zone !== data.zoneOverride && (
                <>
                  {' '}
                  <span className="badge amber">≠ {zoneLabel(commune.zone)}</span>
                </>
              )}
            </dd>
          </>
        )}
        <dt>{t('editor.price')}</dt>
        <dd className="num">{eur(data.priceCents)}</dd>
        <dt>{t('editor.works')}</dt>
        <dd className="num">{eur(data.worksCents)}</dd>
        <dt>{t('editor.contribution')}</dt>
        <dd className="num">{eur(data.contributionCents)}</dd>
      </dl>

      <h3>{t('results.finCosts')}</h3>
      <table className="card">
        <tbody>
          <tr>
            <td>{t('results.finGuarantee')}</td>
            <td>
              {c.financingCosts.guarantee.manual ? (
                t('results.finGuaranteeManual')
              ) : c.financingCosts.guarantee.kind === null ? (
                <span className="badge amber">{t('results.finGuaranteeUnset')}</span>
              ) : c.financingCosts.guarantee.ratePercent === null ? (
                <span className="badge amber">{t('results.finGuaranteeTbc')}</span>
              ) : c.financingCosts.guarantee.kind === 'none' ? (
                t('editor.guarantee.none')
              ) : (
                <>
                  {t('results.finGuaranteeEstimate', {
                    kind: t(`editor.guarantee.${c.financingCosts.guarantee.kind}`),
                    rate: nf.format(c.financingCosts.guarantee.ratePercent),
                    base: eur(c.financingCosts.guarantee.base),
                  })}{' '}
                  <span className="badge amber">{c.financingCosts.guarantee.confidence}</span>
                </>
              )}
            </td>
            <td className="num">{eur(c.financingCosts.guarantee.amount)}</td>
          </tr>
          <tr>
            <td>{t('results.finApplication')}</td>
            <td />
            <td className="num">{eur(c.financingCosts.application)}</td>
          </tr>
          <tr>
            <td>{t('results.finBroker')}</td>
            <td />
            <td className="num">{eur(c.financingCosts.broker)}</td>
          </tr>
          <tr>
            <td>
              <strong>{t('results.finTotal')}</strong>
            </td>
            <td />
            <td className="num">
              <strong>{eur(c.financingCosts.total)}</strong>
            </td>
          </tr>
        </tbody>
      </table>
      <p className="muted">{t('results.finNote')}</p>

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
          {c.aids.map((a) => (
            <tr key={a.id}>
              <td>
                <strong>{t(`aid.name.${a.id}`)}</strong>
                {data.selectedAids?.includes(a.id) && a.eligible === true && (
                  <span className="badge sage">{t('results.inPlan')}</span>
                )}
                <details>
                  <summary>{t('results.why')}</summary>
                  <ul>
                    {a.reasons.map((r, i) => (
                      <li key={`r${i}`}>{t(`aid.${r.code}`, localized(r.params))}</li>
                    ))}
                    {a.steps.map((s, i) => (
                      <li key={`s${i}`} className="muted">
                        {t(`aid.${s.code}`, localized(s.params))}
                      </li>
                    ))}
                  </ul>
                  <p className="muted">
                    {t('results.sourcesFees')} ({a.confidence}) :{' '}
                    {a.sources.map((x, i) => (
                      <span key={x.url}>
                        {i > 0 && ' · '}
                        <a href={x.url} rel="noreferrer" target="_blank">
                          {x.title.slice(0, 50)}
                        </a>
                      </span>
                    ))}
                  </p>
                </details>
              </td>
              <td>
                {a.id.startsWith('maprimerenov') ? `✓ ${t('results.grant')}` : `↻ ${t('results.loan')}`}
              </td>
              <td className="num">{a.amount === null ? tbc : eur(a.amount)}</td>
              <td>
                {a.eligible === true && <span className="badge sage">{t('results.eligible')}</span>}
                {a.eligible === false && <span className="badge">{t('results.notEligible')}</span>}
                {a.eligible === null && <span className="badge amber">{t('results.tbcStatus')}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">{t('results.sources')}</p>

      <h3>{t('results.comparison')}</h3>
      {c.rows.length === 0 ? (
        <p className="muted">{t('results.noLoanRows')}</p>
      ) : (
        <table className="card">
          <thead>
            <tr>
              <th>{t('results.duration')}</th>
              <th>{t('results.monthly')}</th>
              <th>{t('results.withIns')}</th>
              <th>{t('results.interestCol')}</th>
              <th>{t('results.insuranceCol')}</th>
              <th>{t('results.taeg')}</th>
              <th>{t('results.debt')}</th>
            </tr>
          </thead>
          <tbody>
            {c.rows.map((r) => (
              <tr key={r.years}>
                <td>{r.years}</td>
                <td className="num">{eur(r.monthlyWithoutInsurance)}</td>
                <td className="num">
                  {eur(r.peakMonthlyWithInsurance)}
                  {r.peakMonthlyWithInsurance !== r.monthlyWithInsurance && (
                    <div className="muted">
                      {t('results.duringDeferral', { amount: eur(r.monthlyWithInsurance) })}
                    </div>
                  )}
                  {r.postWorksMonthly > 0 && (
                    <div className="muted">
                      {t('results.afterWorks', { amount: eur(r.postWorksMonthly) })}
                    </div>
                  )}
                </td>
                <td className="num">{eur(r.totalInterest)}</td>
                <td className="num">{eur(r.totalInsurance)}</td>
                <td className="num">{pct(r.taegPercent)}</td>
                <td>
                  {r.debtRatioPercent === null ? tbc : pct(r.debtRatioPercent)}
                  {r.alerts.map((a) => (
                    <span key={a.code} className="badge amber">
                      {a.code === 'debt_ratio'
                        ? t('results.alertDebt', { limit: a.limit })
                        : t('results.alertYears', { limit: a.limit })}
                    </span>
                  ))}
                  {r.remainingIncome !== null && (
                    <div className="muted">
                      {t('results.remainingIncome')} {eur(r.remainingIncome)}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="muted">{t('results.taegNote')}</p>

      <h3>{t('results.chart')}</h3>
      <div className="charts-grid">
        <div className="card">
          <h4>{t('chart.planTitle')}</h4>
          <StackedBars
            title={t('chart.planTitle')}
            format={eur}
            rows={[
              {
                label: t('chart.uses'),
                segments: [
                  {
                    tone: 0,
                    label: t('chart.price'),
                    value: c.plan.projectCost - (c.fees?.total ?? 0) - data.worksCents,
                  },
                  { tone: 3, label: t('chart.works'), value: data.worksCents },
                  { tone: 4, label: t('chart.fees'), value: c.fees?.total ?? 0 },
                  { tone: 2, label: t('chart.finCosts'), value: c.financingCosts.total },
                ],
              },
              {
                label: t('chart.resources'),
                segments: [
                  { tone: 1, label: t('chart.contribution'), value: data.contributionCents },
                  {
                    tone: 4,
                    label: t('chart.fixed'),
                    value: Math.max(
                      0,
                      c.plan.financingNeed +
                        c.plan.surplus -
                        c.plan.remainingToFinance -
                        data.contributionCents,
                    ),
                  },
                  { tone: 2, label: t('chart.remaining'), value: c.plan.remainingToFinance },
                ],
              },
            ]}
          />
        </div>
        {c.rows.length > 0 && (
          <div className="card">
            <h4>{t('chart.monthlyTitle')}</h4>
            <BarChart
              title={t('chart.monthlyTitle')}
              format={eur}
              bars={c.rows.map((r) => ({
                label: t('chart.years', { n: r.years }),
                value: r.peakMonthlyWithInsurance + r.postWorksMonthly,
              }))}
              reference={monthlyLimit}
            />
          </div>
        )}
        {c.rows.length > 0 && (
          <div className="card">
            <h4>{t('chart.costTitle')}</h4>
            <BarChart
              title={t('chart.costTitle')}
              format={eur}
              bars={c.rows.map((r) => ({ label: t('chart.years', { n: r.years }), value: r.creditCost }))}
            />
          </div>
        )}
      </div>
    </section>
  );
}
