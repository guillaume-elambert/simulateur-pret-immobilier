import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SimulationInput } from '../../domain/simulation';
import { computeSimulation } from '../../engine/compute';
import { alMaxYears } from '../../rules/actionLogement';
import { pelYearsRange } from '../../rules/pel';
import { AutoYears } from '../fields';
import { adapter } from '../store';
import { href } from '../router';
import { formatEuros } from '../money';
import { useCommunes } from '../../geo/snapshot';
import { zoneLabel } from '../CommunePicker';
import { hcsfLimits } from '../../rules/hcsf';
import { BarChart } from '../charts/BarChart';
import { StackedBars } from '../charts/StackedBars';
import { TimelineChart } from '../charts/TimelineChart';
import { Warnings } from '../Warnings';
import {
  Badge,
  Button,
  Switch,
  Card,
  Icon,
  KeyValueTable,
  Notice,
  PageHeader,
  Stat,
  ToggleGroup,
} from '../kit';

export function Results({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const [data, setData] = useState<SimulationInput | null | undefined>(undefined);
  const { data: communes } = useCommunes();
  const rev = useRef(0);
  const [shownYears, setShownYears] = useState<number | null>(null);
  useEffect(() => {
    void adapter.get(id).then((s) => {
      rev.current = s?.rev ?? 0;
      setData(s && !s.deletedAt ? s.data : null);
    });
  }, [id]);
  // Aids are picked automatically (selectedAids undefined); an explicit list is the user's override, saved as an input.
  const [compareSmooth, setCompareSmooth] = useState(false);
  const save = (patch: Partial<SimulationInput>) => {
    if (!data) return;
    const updated = { ...data, ...patch };
    setData(updated);
    void adapter.putIfRev(id, rev.current, updated, new Date().toISOString()).then((r) => {
      if (r.ok) rev.current = r.rev;
    });
  };
  const saveAids = (next: string[] | undefined) => save({ selectedAids: next });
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
  // The same simulation with the smoothing flipped: lets the user switch it here and compare both plans.
  const smoothOn = data.smoothDeferral === true;
  const smoothable = c.smoothable;
  const alt =
    smoothable && compareSmooth
      ? computeSimulation({ ...data, smoothDeferral: !smoothOn }, iso, { zone: commune?.zone ?? null })
      : c;
  const withSmooth = smoothOn ? c : alt;
  const withoutSmooth = smoothOn ? alt : c;
  const eur = (v: number) => formatEuros(v, i18n.language);
  const tbc = <Badge tone="amber">{t('tbc')}</Badge>;
  const pct = (v: number | null) =>
    v === null ? tbc : `${new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(v)} %`;
  // Numbers in rule explanations are formatted for the active language (comma in French, spaces for thousands).
  const nf = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 });
  const nf2 = new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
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

  // No compared term fits under the payment limit: say it loudly. The plan still finances 100 % of the need.
  const closest = c.rows.length > 0 ? c.rows.reduce((a, b) => (b.shortfall < a.shortfall ? b : a)) : null;
  const fullFinancingGap =
    closest && closest.shortfall > 0 && c.paymentLimit ? { row: closest, limit: c.paymentLimit } : null;
  const g = c.financingCosts.guarantee;
  const optimal = c.rows.find((r) => r.alerts.length === 0) ?? null;
  const kind = (id: string) => (id.startsWith('maprimerenov') ? t('results.grant') : t('results.loan'));
  // Loan breakdown: the compared duration the user picked, else the best one, else the middle one.
  const shown =
    c.rows.find((r) => r.years === shownYears) ?? optimal ?? c.rows[Math.floor((c.rows.length - 1) / 2)];
  const loanDetails = (l: { principal: number; monthly: number; years: number }) => {
    const total = shown?.loans.reduce((a, x) => a + x.principal, 0) ?? 0;
    return [
      `${t('results.shareCol')} : ${pct(total > 0 ? (l.principal / total) * 100 : 0)}`,
      `${t('results.monthlyCol')} : ${eur(l.monthly)}`,
      `${t('results.endsCol')} : ${t('chart.years', { n: l.years })}`,
    ];
  };
  // Names the loan as entered (kind, rate, term typed) so two loans with the same rate cannot be confused.
  const loanLabelBase = (l: { id: string; kind: string; ratePercent: number }) => {
    const typed = data.loans.find((x) => x.id === l.id)?.years;
    return `${t(`loanKind.${l.kind}`)} · ${nf.format(l.ratePercent)} %${
      typed !== undefined ? ` · ${t('chart.years', { n: typed })}` : ''
    }`;
  };
  // The loan whose term the compared duration replaces says so, with the term the user typed.
  const loanLabel = (l: { id?: string; kind: string; ratePercent: number; years: number }) => {
    const typed = data.loans.find((x) => x.id === l.id && x.id === c.comparedLoanId)?.years;
    return `${t(`loanKind.${l.kind}`)} · ${nf.format(l.ratePercent)} % · ${t('chart.years', { n: l.years })}${
      typed !== undefined && typed !== l.years ? ` (${t('results.comparedTag', { n: typed })})` : ''
    }`;
  };

  return (
    <section>
      <PageHeader
        breadcrumb={[{ label: t('nav.home'), href: href.home() }, { label: data.name }]}
        title={t('results.heading')}
        subtitle={t('calc', { date: today })}
        actions={
          <>
            <Button icon="print" onClick={() => window.print()}>
              {t('results.print')}
            </Button>
            <Button variant="primary" icon="edit" href={href.editor(id)}>
              {t('results.edit')}
            </Button>
          </>
        }
      />

      <div className="grid kpis">
        <Card>
          <Stat
            label={t('results.project')}
            value={eur(c.plan.projectCost)}
            sub={
              c.projectCostComplete ? (
                t('results.projectSub')
              ) : (
                <>
                  {tbc} {t('results.projectPartial')}
                </>
              )
            }
          />
        </Card>
        <Card>
          <Stat
            accent
            label={t('results.financing')}
            value={eur(c.plan.financingNeed)}
            sub={
              <>
                {t('chart.contribution')} : {eur(c.plan.contribution)} · {t('results.resources')} :{' '}
                {eur(c.plan.fixedResources)} · {t('results.remainingToFinance')} :{' '}
                {eur(c.plan.remainingToFinance)}
                {c.plan.surplus > 0 && ` · ${t('results.surplus')} : ${eur(c.plan.surplus)}`}
              </>
            }
          />
          {c.uncoveredNeed > 0 && (
            <p>
              <Badge tone="amber" icon="alert">
                {t('results.uncovered', { amount: eur(c.uncoveredNeed) })}
              </Badge>
            </p>
          )}
          {c.postWorksMonthly > 0 && (
            <p className="stat-sub">{t('results.worksLoanMonthly', { amount: eur(c.postWorksMonthly) })}</p>
          )}
          {c.cashAdvance > 0 && (
            <p className="stat-sub">{t('results.cashAdvance', { amount: eur(c.cashAdvance) })}</p>
          )}
        </Card>
        <Card>
          <Stat
            label={t('results.credit')}
            value={last ? eur(last.creditCost) : tbc}
            sub={last ? t('results.creditSub', { n: last.years }) : t('results.noLoanRows')}
          />
          <p className="stat-sub">{t('results.creditIncludes')}</p>
        </Card>
      </div>

      {fullFinancingGap && (
        <Notice tone="warn">
          <strong>{t('results.noFullFinancingTitle')}</strong>{' '}
          {t(
            fullFinancingGap.limit.kind === 'target'
              ? 'results.noFullFinancingTarget'
              : 'results.noFullFinancingMax',
            {
              limit: eur(fullFinancingGap.limit.cents),
              years: fullFinancingGap.row.years,
              amount: eur(fullFinancingGap.row.shortfall),
            },
          )}
        </Notice>
      )}
      <Warnings codes={c.warnings} />

      {c.fees && (
        <>
          <h2>{t(c.fees.partial ? 'results.feesTitleNew' : 'results.feesTitle')}</h2>
          <Card flush>
            <KeyValueTable
              rows={[
                { label: t('results.emoluments'), value: c.fees.partial ? tbc : eur(c.fees.emolumentsHt) },
                { label: t('results.vat'), value: c.fees.partial ? tbc : eur(c.fees.vat) },
                { label: t('results.csi'), value: eur(c.fees.csi) },
                { label: t('results.dmto'), value: eur(c.fees.dmto) },
                { label: t('results.formalities'), value: c.fees.partial ? tbc : eur(c.fees.formalities) },
                { label: t('results.total'), value: eur(c.fees.total), strong: true },
              ]}
            />
          </Card>
          {c.fees.warnings.map((w) => (
            <Notice key={w} tone="warn">
              {w.startsWith('special_regime')
                ? t('results.warnSpecial')
                : w === 'emoluments_not_modelled'
                  ? t('results.warnEmoluments')
                  : w === 'csi_base_unsettled'
                    ? t('results.warnCsi')
                    : t('results.warnFlat')}
            </Notice>
          ))}
          <p className="muted stat-sub">
            {c.fees.confidence !== 'official' && <Badge tone="amber">{c.fees.confidence}</Badge>}{' '}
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

      <h2>{t('results.finCosts')}</h2>
      <Card flush>
        <KeyValueTable
          rows={[
            {
              label: t('results.finGuarantee'),
              detail: g.manual ? (
                t('results.finGuaranteeManual')
              ) : g.kind === null ? (
                <Badge tone="amber">{t('results.finGuaranteeUnset')}</Badge>
              ) : g.ratePercent === null ? (
                <Badge tone="amber">{t('results.finGuaranteeTbc')}</Badge>
              ) : g.kind === 'none' ? (
                t('editor.guarantee.none')
              ) : (
                <>
                  {t('results.finGuaranteeEstimate', {
                    kind: t(`editor.guarantee.${g.kind}`),
                    rate: nf.format(g.ratePercent),
                    base: eur(g.base),
                  })}{' '}
                  <Badge tone="amber">{g.confidence}</Badge>
                </>
              ),
              value: eur(g.amount),
            },
            { label: t('results.finApplication'), value: eur(c.financingCosts.application) },
            { label: t('results.finBroker'), value: eur(c.financingCosts.broker) },
            { label: t('results.finTotal'), value: eur(c.financingCosts.total), strong: true },
          ]}
        />
      </Card>
      <p className="muted stat-sub">{t('results.finNote')}</p>

      <h2>{t('results.aids')}</h2>
      <Card flush className="table-scroll">
        <table className="table aid-table">
          <thead>
            <tr>
              <th>{t('results.aidName')}</th>
              <th>{t('results.aidStatus')}</th>
              <th className="num">{t('results.aidAmount')}</th>
            </tr>
          </thead>
          {c.aids.map((a) => (
            <tbody key={a.id}>
              <tr>
                <td>
                  <strong>{t(`aid.name.${a.id}`)}</strong>
                  <div className="muted stat-sub">{kind(a.id)}</div>
                  {a.id === 'al_pret_accession' && a.eligible === true && (
                    <>
                      <AutoYears
                        label={t('editor.alYears')}
                        auto={data.alYearsAuto}
                        years={data.alYears}
                        min={1}
                        max={alMaxYears(iso) ?? 25}
                        placeholder={String(alMaxYears(iso) ?? 25)}
                        onChange={(v) => save({ alYearsAuto: v.auto, alYears: v.years })}
                      />
                      {c.alAuto && (
                        <div className="muted stat-sub">
                          {t('results.pelAutoNote', { years: t('chart.years', { n: c.alAuto.years }) })}
                        </div>
                      )}
                    </>
                  )}
                  {a.id === 'pel_loan' && a.eligible === true && (
                    <>
                      <AutoYears
                        label={t('editor.pelYears')}
                        auto={data.pelYearsAuto}
                        years={data.pelYears}
                        min={pelYearsRange(iso)?.min ?? 2}
                        max={pelYearsRange(iso)?.max ?? 15}
                        onChange={(v) => save({ pelYearsAuto: v.auto, pelYears: v.years })}
                      />
                      {c.pelAuto && (
                        <div className="muted stat-sub">
                          {t('results.pelAutoNote', { years: t('chart.years', { n: c.pelAuto.years }) })}
                        </div>
                      )}
                    </>
                  )}
                  {a.eligible === true && (
                    <Switch
                      label={t('results.inPlan')}
                      checked={data.selectedAids === undefined || data.selectedAids.includes(a.id)}
                      onChange={(on) => {
                        const current =
                          data.selectedAids ?? c.aids.filter((x) => x.eligible === true).map((x) => x.id);
                        saveAids(on ? [...new Set([...current, a.id])] : current.filter((x) => x !== a.id));
                      }}
                    />
                  )}
                </td>
                <td>
                  {a.eligible === true && (
                    <Badge tone="sage" icon="check">
                      {t('results.eligible')}
                    </Badge>
                  )}
                  {a.eligible === false && <Badge>{t('results.notEligible')}</Badge>}
                  {a.eligible === null && (
                    <Badge tone="amber" icon="alert">
                      {t('results.tbcStatus')}
                    </Badge>
                  )}
                </td>
                <td className="num">{a.amount === null ? tbc : eur(a.amount)}</td>
              </tr>
              <tr>
                <td colSpan={3} className="explain-cell">
                  <details>
                    <summary>{t('results.why')}</summary>
                    <ul className="explain">
                      {a.reasons.map((r, i) => (
                        <li key={`r${i}`}>{t(`aid.${r.code}`, localized(r.params))}</li>
                      ))}
                      {a.steps.map((s, i) => (
                        <li key={`s${i}`} className="muted">
                          {t(`aid.${s.code}`, localized(s.params))}
                        </li>
                      ))}
                      <li className="muted stat-sub">
                        {t('results.sourcesFees')} ({a.confidence}) :{' '}
                        {a.sources.map((x, i) => (
                          <span key={x.url}>
                            {i > 0 && ' · '}
                            <a href={x.url} rel="noreferrer" target="_blank">
                              {x.title.slice(0, 50)}
                            </a>
                          </span>
                        ))}
                      </li>
                    </ul>
                  </details>
                </td>
              </tr>
            </tbody>
          ))}
        </table>
      </Card>
      <p className="muted stat-sub">
        {data.selectedAids === undefined ? t('results.aidsAuto') : t('results.aidsManual')}{' '}
        {data.selectedAids !== undefined && (
          <Button variant="ghost" onClick={() => saveAids(undefined)}>
            {t('results.aidsReset')}
          </Button>
        )}
      </p>
      <p className="muted stat-sub">{t('results.sources')}</p>

      <h2>{t('results.comparison')}</h2>
      {c.rows.length === 0 ? (
        <p className="muted">{t('results.noLoanRows')}</p>
      ) : (
        <Card flush className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>{t('results.duration')}</th>
                <th className="num">{t('results.monthly')}</th>
                <th className="num">{t('results.withIns')}</th>
                <th className="num">{t('results.interestCol')}</th>
                <th className="num">{t('results.insuranceCol')}</th>
                <th className="num">{t('results.taeg')}</th>
                <th>{t('results.debt')}</th>
              </tr>
            </thead>
            <tbody>
              {c.rows.map((r) => (
                <tr key={r.years} className={optimal === r ? 'highlight' : undefined}>
                  <td>
                    <strong>{t('chart.years', { n: r.years })}</strong>
                    {optimal === r && (
                      <>
                        {' '}
                        <Badge tone="sage">{t('results.optimal')}</Badge>
                      </>
                    )}
                  </td>
                  <td className="num">{eur(r.monthlyWithoutInsurance)}</td>
                  <td className="num">
                    {eur(r.peakMonthlyWithInsurance)}
                    {r.peakMonthlyWithInsurance !== r.monthlyWithInsurance && (
                      <div className="muted stat-sub">
                        {t('results.duringDeferral', { amount: eur(r.monthlyWithInsurance) })}
                      </div>
                    )}
                    {r.postWorksMonthly > 0 && (
                      <div className="muted stat-sub">
                        {t('results.afterWorks', { amount: eur(r.postWorksMonthly) })}
                      </div>
                    )}
                  </td>
                  <td className="num">{eur(r.totalInterest)}</td>
                  <td className="num">{eur(r.totalInsurance)}</td>
                  <td className="num">{pct(r.taegPercent)}</td>
                  <td>
                    {pct(r.debtRatioPercent)}
                    {r.alerts.map((a) => (
                      <div key={a.code}>
                        <Badge tone="amber" icon="alert">
                          {a.code === 'debt_ratio'
                            ? t('results.alertDebt', { limit: a.limit })
                            : a.code === 'usury'
                              ? t('results.alertUsury', {
                                  rate: nf2.format(a.value),
                                  limit: nf2.format(a.limit),
                                })
                              : t('results.alertYears', { limit: a.limit })}
                        </Badge>
                      </div>
                    ))}
                    {r.shortfall > 0 && (
                      <div>
                        <Badge tone="amber" icon="alert">
                          {t('results.rowShortfall', {
                            amount: eur(r.shortfall),
                            limit: eur(c.paymentLimit?.cents ?? 0),
                          })}
                        </Badge>
                      </div>
                    )}
                    {r.remainingIncome !== null && (
                      <div className="muted stat-sub">
                        {t('results.remainingIncome')} {eur(r.remainingIncome)}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <p className="muted stat-sub">{t('results.taegNote')}</p>
      <p className="muted stat-sub">{t('results.usuryNote')}</p>

      {smoothable && (
        <Card>
          <h3>{t('results.smoothTitle')}</h3>
          <Switch
            label={t('editor.smoothDeferral')}
            checked={smoothOn}
            onChange={(on) => save({ smoothDeferral: on })}
          />
          <Switch label={t('results.smoothCompare')} checked={compareSmooth} onChange={setCompareSmooth} />
          {c.smoothing && (
            <p className="muted stat-sub">
              {t('results.smoothNote', {
                months: c.smoothing.months,
                amount: eur(c.paymentLimit?.cents ?? 0),
              })}
            </p>
          )}
          {!c.smoothing && <p className="muted stat-sub">{t('editor.smoothDeferralHint')}</p>}
        </Card>
      )}

      {shown && shown.loans.length > 0 && (
        <div className="results-loans">
          <h2>{t('results.loansTitle')}</h2>
          {c.rows.length > 1 && (
            <ToggleGroup
              label={t('results.loansDuration')}
              value={String(shown.years)}
              options={c.rows.map((r) => ({
                value: String(r.years),
                label: t('chart.years', { n: r.years }),
              }))}
              onChange={(v) => setShownYears(Number(v))}
            />
          )}
          {c.rows.length > 1 &&
            (() => {
              const l = shown.loans.find((x) => x.id === c.comparedLoanId);
              // Nothing is substituted when the shown duration is the one typed for that loan.
              const typed = data.loans.find((x) => x.id === c.comparedLoanId)?.years;
              return l && typed !== undefined && typed !== l.years ? (
                <p className="muted stat-sub">{t('results.comparedLoanNote', { loan: loanLabelBase(l) })}</p>
              ) : null;
            })()}
          <div className="results-loans-body">
            <Card flush className="table-scroll">
              <table className="table loans-table">
                <thead>
                  <tr>
                    <th>{t('results.loanCol')}</th>
                    <th className="num">{t('results.principalCol')}</th>
                    <th className="num">{t('results.shareCol')}</th>
                    <th className="num">{t('results.monthlyCol')}</th>
                    <th className="num">{t('results.endsCol')}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.loans.map((l, i) => (
                    <tr key={l.id}>
                      <td>
                        <span className={`swatch seg-${i % 5}`} aria-hidden="true" /> {loanLabel(l)}
                      </td>
                      <td className="num">{eur(l.principal)}</td>
                      <td className="num">
                        {pct((l.principal / shown.loans.reduce((a, x) => a + x.principal, 0)) * 100)}
                      </td>
                      <td className="num">{eur(l.monthly)}</td>
                      <td className="num">{t('chart.years', { n: l.years })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
            <Card>
              <h3>{t('chart.splitTitle')}</h3>
              <StackedBars
                title={t('chart.splitTitle')}
                format={eur}
                rows={[
                  {
                    label: t('chart.borrowed'),
                    segments: shown.loans.map((l, i) => ({
                      tone: i,
                      label: loanLabel(l),
                      value: l.principal,
                      details: loanDetails(l),
                    })),
                  },
                ]}
              />
            </Card>
          </div>
          <Card>
            <h3>{t('chart.timelineTitle')}</h3>
            <p className="muted stat-sub">{t('chart.timelineNote')}</p>
            <TimelineChart
              title={t('chart.timelineTitle')}
              format={eur}
              yearLabel={(n) => (n === 0 ? t('chart.yearAxis') : t('chart.yearN', { n }))}
              series={shown.loans.map((l, i) => ({
                tone: i,
                label: loanLabel(l),
                details: loanDetails(l),
              }))}
              totalLabel={t('chart.tipTotal')}
              values={shown.timeline}
              reference={monthlyLimit}
            />
          </Card>
          {smoothable &&
            compareSmooth &&
            (() => {
              const pick = (x: typeof c) => x.rows.find((r) => r.years === shown.years) ?? x.rows[0];
              const off = pick(withoutSmooth);
              const on = pick(withSmooth);
              if (!off || !on) return null;
              const total = (r: typeof off) =>
                Math.max(...r.timeline.map((y) => y.reduce((a, b) => a + Math.max(0, b), 0)), 0);
              const scaleMax = Math.max(total(off), total(on));
              const variants = [
                { key: 'without', row: off, title: t('results.smoothWithout') },
                { key: 'with', row: on, title: t('results.smoothWith') },
              ];
              const delta = (a: number, b: number) => {
                const d = b - a;
                return d === 0 ? '=' : `${d > 0 ? '+' : '−'}${eur(Math.abs(d))}`;
              };
              return (
                <>
                  <h3>{t('results.smoothCompareTitle', { years: t('chart.years', { n: shown.years }) })}</h3>
                  <div className="results-loans-body">
                    {variants.map((v) => (
                      <Card key={v.key}>
                        <h3>{v.title}</h3>
                        <TimelineChart
                          title={v.title}
                          format={eur}
                          yearLabel={(n) => (n === 0 ? t('chart.yearAxis') : t('chart.yearN', { n }))}
                          series={v.row.loans.map((l, i) => ({
                            tone: i,
                            label: loanLabel(l),
                            details: loanDetails(l),
                          }))}
                          totalLabel={t('chart.tipTotal')}
                          values={v.row.timeline}
                          reference={monthlyLimit}
                          scaleMax={scaleMax}
                        />
                      </Card>
                    ))}
                  </div>
                  <Card flush className="table-scroll">
                    <table className="table">
                      <thead>
                        <tr>
                          <th />
                          <th className="num">{t('results.smoothWithout')}</th>
                          <th className="num">{t('results.smoothWith')}</th>
                          <th className="num">{t('results.smoothDelta')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[
                          ['results.smoothPeak', off.peakMonthlyWithInsurance, on.peakMonthlyWithInsurance],
                          ['results.smoothInterest', off.totalInterest, on.totalInterest],
                          ['results.smoothCost', off.creditCost, on.creditCost],
                          ['results.smoothShortfall', off.shortfall, on.shortfall],
                        ].map(([k, a, b]) => (
                          <tr key={k as string}>
                            <td>{t(k as string)}</td>
                            <td className="num">{eur(a as number)}</td>
                            <td className="num">{eur(b as number)}</td>
                            <td className="num">{delta(a as number, b as number)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </Card>
                </>
              );
            })()}
        </div>
      )}

      <h2>
        <Icon name="chart" /> {t('results.chart')}
      </h2>
      <div className="grid cards">
        <Card>
          <h3>{t('chart.planTitle')}</h3>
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
                    value:
                      c.plan.projectCost - (c.fees?.total ?? 0) - data.worksCents - c.financingCosts.total,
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
                    value: c.plan.fixedResources,
                  },
                  { tone: 2, label: t('chart.remaining'), value: c.plan.remainingToFinance },
                ],
              },
            ]}
          />
        </Card>
        {c.rows.length > 0 && (
          <Card>
            <h3>{t('chart.monthlyTitle')}</h3>
            <BarChart
              title={t('chart.monthlyTitle')}
              format={eur}
              bars={c.rows.map((r) => ({
                label: t('chart.years', { n: r.years }),
                value: r.peakMonthlyWithInsurance + r.postWorksMonthly,
              }))}
              reference={monthlyLimit}
            />
          </Card>
        )}
        {c.rows.length > 0 && (
          <Card>
            <h3>{t('chart.costTitle')}</h3>
            <BarChart
              title={t('chart.costTitle')}
              format={eur}
              bars={c.rows.map((r) => ({ label: t('chart.years', { n: r.years }), value: r.creditCost }))}
            />
          </Card>
        )}
      </div>

      <h2>{t('results.recap')}</h2>
      <Card flush>
        <KeyValueTable
          rows={[
            {
              label: t('editor.s2'),
              value: commune ? `${commune.name} (${commune.postalCodes[0]})` : (data.communeInsee ?? '—'),
            },
            { label: t('editor.zoneOfficial'), value: commune?.zone ? zoneLabel(commune.zone) : tbc },
            ...(data.zoneOverride
              ? [
                  {
                    label: t('editor.zoneManual'),
                    value: (
                      <>
                        {zoneLabel(data.zoneOverride)}{' '}
                        {commune?.zone && commune.zone !== data.zoneOverride && (
                          <Badge tone="amber">≠ {zoneLabel(commune.zone)}</Badge>
                        )}
                      </>
                    ),
                  },
                ]
              : []),
            { label: t('editor.price'), value: eur(data.priceCents) },
            { label: t('editor.works'), value: eur(data.worksCents) },
            { label: t('editor.contribution'), value: eur(data.contributionCents) },
          ]}
        />
      </Card>
    </section>
  );
}
