import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  customYearOf,
  DEFAULT_COMPARED_YEARS,
  DEFAULT_CUSTOM_YEAR,
  MAX_YEAR,
  PRESET_YEARS,
  withCustomYear,
  type SimulationInput,
} from '../../domain/simulation';
import { variantOf, type Computation, type Option } from '../../engine/compute';
import { compareRows, debtRatioPercent, type Alert } from '../../engine/ratios';
import { cents } from '../../engine/cents';
import { alMaxYears } from '../../rules/actionLogement';
import { pelYearsRange } from '../../rules/pel';
import { AutoYears } from '../fields';
import { DecisionsCard } from '../results/DecisionsCard';
import { DeferralsCard } from '../results/DeferralsCard';
import { ResultsNav } from '../results/ResultsNav';
import { buildDecisions } from '../results/decisions';
import { SECTION_IDS } from '../results/scroll';
import { useSession } from '../useSession';
import { SessionNotices } from '../SessionNotices';
import { toCsv, toMarkdown, reportFileName } from '../../exports/report';
import { dayStamp, downloadBytes, downloadText } from '../files';
import { buildReport } from '../results/report';
import { LazyShareDialog } from '../ShareDialog.lazy';
import { autoInput } from '../summary';
import { EDIT_SETTLE_MS, useComputation } from '../engineClient';
import { href } from '../router';
import { formatEuros } from '../money';
import { useCommunes } from '../../geo/snapshot';
import { zoneLabel } from '../CommunePicker';
import { hcsfLimits } from '../../rules/hcsf';
import { BarChart } from '../charts/BarChart';
import { StackedBars } from '../charts/StackedBars';
import { TimelineChart } from '../charts/TimelineChart';
import { ChartCard, ChartScope } from '../charts/ChartCard';
import { Warnings } from '../Warnings';
import {
  Badge,
  BadgeGroup,
  Button,
  Card,
  Disclosure,
  Dialog,
  KeyValueTable,
  SubTitle,
  SectionTitle,
  Notice,
  PageHeader,
  Stat,
  Loading,
  Menu,
  YearPills,
  OptionCards,
  DataTable,
  Note,
} from '../kit';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const altKey = (a: Option) =>
  JSON.stringify([a.loanIds, a.aids, a.sim.pelYears ?? null, a.sim.alYears ?? null, a.row.creditCost]);

export function Results({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const { session, state, edit: save } = useSession(id);
  // undefined: loading, null: not found, else the simulation (edits of the controls below are saved like the editor's).
  const data: SimulationInput | null | undefined =
    state.status === 'loading' ? undefined : state.status === 'missing' ? null : state.data;
  const { data: communes } = useCommunes();
  const [shownYears, setShownYears] = useState<number | null>(null);
  // Alternative plan chosen for the shown duration (loan ids joined); null = the best one. A view choice, never saved.
  const [variantKey, setVariantKey] = useState<string | null>(null);
  const [compareSmooth, setCompareSmooth] = useState(false);
  const [copyMsg, setCopyMsg] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  // Reference date = today at each opening (ADR-016); everything below is recomputed, never stored.
  const iso = new Date().toISOString().slice(0, 10);
  const commune = data?.communeInsee ? communes?.index.byCode.get(data.communeInsee) : undefined;
  const zoneCtx = { zone: commune?.zone ?? null };
  // Everything is explored once, in the background: the best sub-simulation of each duration fills the comparison
  // table and the best three of the duration shown below are selectable (ADR-025). The aids are never chosen by the user.
  const r0Now = useComputation(
    data ? { sim: autoInput(data), date: iso, ctx: zoneCtx } : null,
    EDIT_SETTLE_MS,
  );
  // While a new computation runs (smoothing switched...), the previous result stays on screen instead of an empty page.
  const lastR0 = useRef<Computation | undefined>(undefined);
  if (r0Now) lastR0.current = r0Now;
  const r0 = r0Now ?? lastR0.current;
  const years0 = r0
    ? (r0.rows.find((r) => r.years === shownYears) ?? [...r0.rows].sort(compareRows)[0])?.years
    : undefined;
  const alts = r0 && years0 !== undefined ? (r0.options[years0] ?? []) : [];
  const altSel = alts.find((a) => altKey(a) === variantKey) ?? alts[0];
  const variant = altSel && years0 !== undefined ? variantOf(altSel, years0) : undefined;
  const variantCtx = variant ? { ...zoneCtx, variant } : zoneCtx;
  // The rest of the page describes the chosen sub-simulation, computed in full.
  const rDetail = useComputation(altSel ? { sim: altSel.sim, date: iso, ctx: variantCtx } : null);
  const lastDetail = useRef<Computation | undefined>(undefined);
  if (rDetail) lastDetail.current = rDetail;
  const cDetail = altSel ? (rDetail ?? lastDetail.current) : r0;
  // The same simulation with the smoothing flipped: lets the user switch it here and compare both plans.
  const rAlt = useComputation(
    compareSmooth && altSel && r0?.smoothable
      ? { sim: { ...altSel.sim, smoothDeferral: data?.smoothDeferral !== true }, date: iso, ctx: variantCtx }
      : null,
  );
  if (data === undefined) return <Note>{t('home.loading')}</Note>;
  if (data === null)
    return (
      <p>
        {t('editor.notFound')} <a href={href.home()}>{t('editor.back')}</a>
      </p>
    );

  if (!r0 || !cDetail) return <ResultsSkeleton title={t('results.heading')} />;
  // A new computation runs (a value was changed): the previous figures stay as a skeleton until it arrives.
  const busy =
    r0Now === undefined ||
    (altSel !== undefined && rDetail === undefined) ||
    (compareSmooth && !!r0.smoothable && rAlt === undefined);
  const today = new Intl.DateTimeFormat(i18n.language).format(new Date());
  const c0 = r0;
  const c = cDetail;
  const allRows = c0.rows;
  const smoothOn = data.smoothDeferral === true;
  const smoothable = c0.smoothable;
  const alt = smoothable && compareSmooth && rAlt ? rAlt : c;
  const withSmooth = smoothOn ? c : alt;
  const withoutSmooth = smoothOn ? alt : c;
  const eur = (v: number) => formatEuros(v, i18n.language);
  const pct2 = (v: number) =>
    new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
  const ratioLine = (monthly: number) => {
    const r = debtRatioPercent({
      newMonthlyPayments: cents(monthly),
      existingMonthlyDebt: cents(data.existingMonthlyDebtCents ?? 0),
      netMonthlyIncome: cents(data.netMonthlyIncomeCents ?? 0),
    });
    return r === null ? null : t('chart.tipDebt', { ratio: pct2(r) });
  };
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
  const closest = allRows.length > 0 ? allRows.reduce((a, b) => (b.shortfall < a.shortfall ? b : a)) : null;
  const fullFinancingGap =
    closest && closest.shortfall > 0 && c.paymentLimit ? { row: closest, limit: c.paymentLimit } : null;
  const g = c.financingCosts.guarantee;
  const optimal = allRows.find((r) => r.alerts.length === 0) ?? null;
  const ranked = [...allRows].sort(compareRows);
  const kind = (id: string) => (id.startsWith('maprimerenov') ? t('results.grant') : t('results.loan'));
  // Loan breakdown: the compared duration the user picked, else the best one, else the middle one.
  // The duration charts follow the selected sub-simulation (its aids, its loan split for the shown duration).
  const shown = altSel?.row ?? allRows.find((r) => r.years === years0) ?? ranked[0];
  const chartRows = c.rows.map((r) => (shown && r.years === shown.years ? shown : r));
  // Duration picked automatically for PEL / Action Logement, when that aid is part of the shown sub-simulation.
  const autoYearsOf = (
    id: string,
    flag: boolean | undefined,
    found: number | undefined,
    pinned: number | undefined,
  ) => (flag && (shown?.aids.includes(id) ?? false) ? (found ?? pinned ?? null) : null);
  const pelAutoYears = autoYearsOf(
    'pel_loan',
    data.pelYearsAuto,
    c.pelAuto?.years ?? c0.pelAuto?.years,
    altSel?.sim.pelYears,
  );
  const alAutoYears = autoYearsOf(
    'al_pret_accession',
    data.alYearsAuto,
    c.alAuto?.years ?? c0.alAuto?.years,
    altSel?.sim.alYears,
  );
  const aidsLine = (ids: string[], sim?: SimulationInput) =>
    ids.length === 0
      ? t('results.noLoanAids')
      : t('results.loanAids', {
          aids: ids
            .map((id) => {
              // The automatic PEL / Action Logement durations are part of what distinguishes two sub-simulations.
              const y = sim
                ? id === 'pel_loan'
                  ? sim.pelYears
                  : id === 'al_pret_accession'
                    ? sim.alYears
                    : undefined
                : undefined;
              return y === undefined
                ? t(`aid.name.${id}`)
                : `${t(`aid.name.${id}`)} (${t('chart.years', { n: y })})`;
            })
            .join(' + '),
        });
  const loanAid = (a: (typeof c.aids)[number]) => a.loan !== undefined || a.repaidAfterWorks !== undefined;
  const alertText = (a: Alert) =>
    a.code === 'debt_ratio'
      ? t('results.alertDebt', { limit: a.limit })
      : a.code === 'deferral_ratio'
        ? t('results.alertDeferral', { ratio: nf2.format(a.value), limit: a.limit })
        : a.code === 'usury'
          ? t('results.alertUsury', { rate: nf2.format(a.value), limit: nf2.format(a.limit) })
          : t('results.alertYears', { limit: a.limit });
  const alertBadge = (a: Alert) => (
    <Badge key={a.code} tone="amber" icon="alert">
      {alertText(a)}
    </Badge>
  );
  const loanDetails = (l: { principal: number; monthly: number; years: number }) => {
    const total = shown?.loans.reduce((a, x) => a + x.principal, 0) ?? 0;
    return [
      `${t('results.shareCol')} : ${pct(total > 0 ? (l.principal / total) * 100 : 0)}`,
      `${t('results.monthlyCol')} : ${eur(l.monthly)}`,
      `${t('results.endsCol')} : ${t('chart.years', { n: l.years })}`,
    ];
  };
  // The deferral of the standard loans a row was computed with, in words.
  const deferralText = (w: NonNullable<(typeof allRows)[number]['deferralWindow']>) =>
    w.kind === null
      ? t('results.deferralNone')
      : `${t(w.kind === 'partial' ? 'editor.deferralPartial' : w.kind === 'total' ? 'editor.deferralTotal' : 'deferrals.mixed')} · ${w.deferralMonths} ${t('editor.months')}`;
  // Chart data of a row: one column per loan, plus the current charges counted during the deferral window (they
  // are part of the monthly total, hence of the debt ratio shown in the tooltip).
  const timelineOf = (row: NonNullable<typeof shown>) => {
    const w = row.deferralWindow;
    const withCharges = w !== null && w.charges > 0;
    return {
      series: [
        ...row.loans.map((l, i) => ({ tone: i, label: loanLabel(l), details: loanDetails(l) })),
        ...(withCharges ? [{ tone: 0, label: t('chart.currentCharges'), className: 'seg-charges' }] : []),
      ],
      values: row.timeline.map((y, yr) => (withCharges ? [...y, yr * 12 < w.months ? w.charges : 0] : y)),
    };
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

  const loanName = (l: SimulationInput['loans'][number]) =>
    `${t(`loanKind.${l.kind}`)} · ${nf.format(l.annualRatePercent)} % · ${t('chart.years', { n: l.years })}`;
  const decisions = shown
    ? buildDecisions({
        t,
        eur,
        num: (v) => nf.format(v),
        sim: data,
        c,
        rows: allRows,
        shown,
        isBest: shownYears === null,
        alts,
        alertText,
        deferralText,
        pelAutoYears,
        alAutoYears,
      })
    : [];
  const report = () =>
    buildReport({
      t,
      language: i18n.language,
      name: data.name,
      subtitle: t('calc', { date: today }),
      c,
      rows: allRows,
      alertText,
      aidsLine: (ids) => aidsLine(ids),
    });
  const exportFile = (ext: 'csv' | 'md') => {
    const day = dayStamp(new Date().toISOString());
    const name = reportFileName(data.name, day, ext);
    if (ext === 'csv') {
      downloadText(
        name,
        toCsv(report(), { locale: i18n.language.startsWith('fr') ? 'fr' : 'en' }),
        'text/csv',
      );
    } else downloadText(name, toMarkdown(report()), 'text/markdown');
  };
  // Binary formats are built on demand: their writers are not part of the first load.
  const exportBinary = async (kind: 'xlsx' | 'pdf') => {
    try {
      const now = new Date().toISOString();
      const name = reportFileName(data.name, dayStamp(now), kind);
      if (kind === 'xlsx') {
        const { buildXlsx } = await import('../../exports/xlsx');
        downloadBytes(name, buildXlsx(report(), t('report.infoSheet')), XLSX_MIME);
      } else {
        const { buildPdf } = await import('../../exports/pdf');
        const lang = i18n.language.startsWith('fr') ? 'fr' : 'en';
        downloadBytes(name, buildPdf(report(), { lang, created: now }), 'application/pdf');
      }
    } catch {
      setCopyMsg(t('report.exportFailed'));
    }
  };
  const copyMarkdown = () =>
    navigator.clipboard.writeText(toMarkdown(report())).then(
      () => setCopyMsg(t('report.copied')),
      () => setCopyMsg(t('report.copyFailed')),
    );
  const fits = shown ? shown.alerts.length === 0 && shown.shortfall === 0 : false;

  return (
    <ChartScope name={data.name} caption={t('calc', { date: today })}>
      <PageHeader
        breadcrumb={[{ label: t('nav.home'), href: href.home() }, { label: data.name }]}
        title={t('results.heading')}
        subtitle={t('calc', { date: today })}
        actions={
          <>
            <Menu
              icon="download"
              text={t('results.export')}
              label={t('report.menu')}
              items={[
                { label: t('report.csv'), onClick: () => exportFile('csv') },
                { label: t('report.markdown'), onClick: () => exportFile('md') },
                { label: t('report.xlsx'), onClick: () => void exportBinary('xlsx') },
                { label: t('report.pdf'), onClick: () => void exportBinary('pdf') },
                { label: t('report.copyMarkdown'), onClick: () => void copyMarkdown() },
              ]}
            />
            <Button icon="share" onClick={() => setSharing(true)}>
              {t('share.menu')}
            </Button>
            <Button icon="print" onClick={() => window.print()}>
              {t('results.print')}
            </Button>
            <Button variant="primary" icon="edit" href={href.editor(id)}>
              {t('results.edit')}
            </Button>
          </>
        }
      />

      <SessionNotices session={session} state={state} />
      {sharing && <LazyShareDialog sim={data} onClose={() => setSharing(false)} />}
      {copyMsg && (
        <Notice>
          {copyMsg} <Button onClick={() => setCopyMsg(null)}>{t('home.importDismiss')}</Button>
        </Notice>
      )}
      <Loading active={busy}>
        <ResultsNav />
        <div className="results-flow">
          <div id={SECTION_IDS.plan}>
            <Card className={`verdict${fits ? '' : ' over'}`}>
              {shown ? (
                <>
                  <div className="verdict-head">
                    <h2 className="verdict-line">
                      {t('results.verdict.line', {
                        years: shown.years,
                        monthly: eur(shown.peakMonthlyWithInsurance + shown.postWorksMonthly),
                      })}
                    </h2>
                    <BadgeGroup>
                      <Badge tone={fits ? 'sage' : 'amber'} icon={fits ? 'check' : 'alert'}>
                        {t(fits ? 'results.verdict.within' : 'results.verdict.over')}
                      </Badge>
                      {shown.alerts.map(alertBadge)}
                      {shown.shortfall > 0 && (
                        <Badge tone="amber" icon="alert">
                          {t('results.rowShortfall', {
                            amount: eur(shown.shortfall),
                            limit: eur(c.paymentLimit?.cents ?? 0),
                          })}
                        </Badge>
                      )}
                    </BadgeGroup>
                  </div>
                  <Note>
                    {shown.loans
                      .map(
                        (l) =>
                          `${t(`loanKind.${l.kind}`)} · ${nf.format(l.ratePercent)} % · ${t('chart.years', { n: l.years })}`,
                      )
                      .join(' + ')}
                  </Note>
                  <Note>
                    {[
                      shown.debtRatioPercent === null
                        ? null
                        : t('results.verdict.ratio', { ratio: pct2(shown.debtRatioPercent) }),
                      shown.deferralWindow && shown.deferralWindow.kind
                        ? t('results.verdict.deferral', { text: deferralText(shown.deferralWindow) })
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Note>
                </>
              ) : (
                <Note>{t('results.noLoanRows')}</Note>
              )}
              <div className="verdict-stats">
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
                <Stat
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
                <Stat
                  label={t('results.credit')}
                  value={shown ? eur(shown.creditCost) : tbc}
                  sub={shown ? t('results.creditSub', { n: shown.years }) : t('results.noLoanRows')}
                />
              </div>
              {c.uncoveredNeed > 0 && (
                <p>
                  <Badge tone="amber" icon="alert">
                    {t('results.uncovered', { amount: eur(c.uncoveredNeed) })}
                  </Badge>
                </p>
              )}
              {c.postWorksMonthly > 0 && (
                <Note>{t('results.worksLoanMonthly', { amount: eur(c.postWorksMonthly) })}</Note>
              )}
              {c.cashAdvance > 0 && <Note>{t('results.cashAdvance', { amount: eur(c.cashAdvance) })}</Note>}
              <Note>{t('results.creditIncludes')}</Note>
            </Card>
          </div>

          <div className="notice-stack">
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
          </div>

          <div id={SECTION_IDS.decisions}>
            <DecisionsCard decisions={decisions} />
          </div>
          {shown && (
            <div id={SECTION_IDS.deferrals}>
              <DeferralsCard
                sim={data}
                save={save}
                c={c}
                shown={shown}
                eur={eur}
                pct2={pct2}
                loanName={loanName}
                smoothable={smoothable}
              />
            </div>
          )}
          <div id={SECTION_IDS.durations} className="results-durations">
            <SectionTitle>{t('results.durationsTitle')}</SectionTitle>
            {allRows.length === 0 ? (
              <Note>{t('results.noLoanRows')}</Note>
            ) : (
              <DataTable>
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
                  {allRows.map((r) => (
                    <tr key={r.years} className={shown === r ? 'highlight' : undefined}>
                      <td>
                        <strong>{t('chart.years', { n: r.years })}</strong>
                        <Note as="div">{aidsLine(r.aids)}</Note>
                        {optimal === r && (
                          <BadgeGroup>
                            <Badge tone="sage">{t('results.optimal')}</Badge>
                          </BadgeGroup>
                        )}
                      </td>
                      <td className="num">{eur(r.monthlyWithoutInsurance)}</td>
                      <td className="num">
                        {eur(r.peakMonthlyWithInsurance)}
                        {r.peakMonthlyWithInsurance !== r.monthlyWithInsurance && (
                          <Note as="div">
                            {t('results.duringDeferral', { amount: eur(r.monthlyWithInsurance) })}
                          </Note>
                        )}
                        {r.postWorksMonthly > 0 && (
                          <Note as="div">{t('results.afterWorks', { amount: eur(r.postWorksMonthly) })}</Note>
                        )}
                      </td>
                      <td className="num">{eur(r.totalInterest)}</td>
                      <td className="num">{eur(r.totalInsurance)}</td>
                      <td className="num">{pct(r.taegPercent)}</td>
                      <td>
                        {pct(r.debtRatioPercent)}
                        {r.alerts.length > 0 && <BadgeGroup>{r.alerts.map(alertBadge)}</BadgeGroup>}
                        {r.shortfall > 0 && (
                          <Note as="div">
                            {t('results.rowShortfall', {
                              amount: eur(r.shortfall),
                              limit: eur(c.paymentLimit?.cents ?? 0),
                            })}
                          </Note>
                        )}
                        {r.remainingIncome !== null && (
                          <Note as="div">
                            {t('results.remainingIncome')} {eur(r.remainingIncome)}
                          </Note>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            )}

            {shown && shown.loans.length > 0 && (
              <>
                {(() => {
                  // 10, 15, 20, 25 years and one custom term, saved with the simulation like in the editor.
                  const compared = data.comparedYears ?? DEFAULT_COMPARED_YEARS;
                  const custom = customYearOf(allRows.map((r) => r.years));
                  const choose = (y: number) => {
                    setShownYears(y);
                    setVariantKey(null);
                  };
                  return (
                    <YearPills
                      label={t('results.loansDuration')}
                      presets={PRESET_YEARS.filter((y) => allRows.some((r) => r.years === y))}
                      selected={PRESET_YEARS.includes(shown.years) ? [shown.years] : []}
                      custom={PRESET_YEARS.includes(shown.years) ? undefined : shown.years}
                      taken={PRESET_YEARS}
                      max={MAX_YEAR}
                      onToggle={choose}
                      onCustomActivate={() => {
                        if (custom !== undefined) return choose(custom);
                        save({ comparedYears: withCustomYear(compared, DEFAULT_CUSTOM_YEAR) });
                        choose(DEFAULT_CUSTOM_YEAR);
                      }}
                      onCustomChange={(y) => {
                        save({ comparedYears: withCustomYear(compared, y) });
                        choose(y);
                      }}
                    />
                  );
                })()}

                {alts.length > 1 && (
                  <OptionCards
                    label={t('results.altLabel', { n: shown.years })}
                    hint={t('results.altHint')}
                    value={altKey(altSel ?? alts[0]!)}
                    onChange={setVariantKey}
                    options={alts.map((a, i) => {
                      const principal = a.row.loans.reduce((acc, l) => acc + l.principal, 0);
                      const used = a.row.loans.filter((l) => a.loanIds.includes(l.id));
                      return {
                        value: altKey(a),
                        title: used.map((l) => loanLabel(l)).join(' + '),
                        lines: [
                          ...(used.length > 1
                            ? used.map(
                                (l) =>
                                  `${eur(l.principal)} (${pct(principal > 0 ? (l.principal / principal) * 100 : 0)}) · ${loanLabelBase(l)}`,
                              )
                            : []),
                          aidsLine(a.aids, a.sim),
                          t('results.bestMonthly', {
                            amount: eur(a.row.peakMonthlyWithInsurance + a.row.postWorksMonthly),
                          }),
                          t('results.bestRatio', {
                            ratio: a.row.debtRatioPercent === null ? '—' : nf2.format(a.row.debtRatioPercent),
                          }),
                          t('results.bestCost', { amount: eur(a.row.creditCost) }),
                          ...(a.row.deferralWindow
                            ? [t('results.altDeferral', { text: deferralText(a.row.deferralWindow) })]
                            : []),
                        ],
                        badges: (
                          <>
                            {i === 0 && <Badge tone="sage">{t('results.bestFirst')}</Badge>}
                            {a.viable && <Badge tone="sage">{t('results.bestFits')}</Badge>}
                            {a.row.alerts.map(alertBadge)}
                            {a.row.shortfall > 0 && (
                              <Badge tone="amber" icon="alert">
                                {t('results.rowShortfall', {
                                  amount: eur(a.row.shortfall),
                                  limit: eur(c.paymentLimit?.cents ?? 0),
                                })}
                              </Badge>
                            )}
                          </>
                        ),
                      };
                    })}
                  />
                )}

                {allRows.length > 1 &&
                  (() => {
                    const l = shown.loans.find((x) => x.id === c.comparedLoanId);
                    // Nothing is substituted when the shown duration is the one typed for that loan.
                    const typed = data.loans.find((x) => x.id === c.comparedLoanId)?.years;
                    return l && typed !== undefined && typed !== l.years ? (
                      <Note>{t('results.comparedLoanNote', { loan: loanLabelBase(l) })}</Note>
                    ) : null;
                  })()}
              </>
            )}
            <Note>{t('results.taegNote')}</Note>
            <Note>{t('results.usuryNote')}</Note>
          </div>
          {shown && shown.loans.length > 0 && (
            <div id={SECTION_IDS.detail} className="results-loans">
              <SectionTitle>
                {t('results.detailTitle', { years: t('chart.years', { n: shown.years }) })}
              </SectionTitle>
              <div className="results-loans-body">
                <DataTable className="loans-table">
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
                </DataTable>
                <ChartCard title={t('chart.splitTitle')}>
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
                </ChartCard>
              </div>
              <ChartCard
                title={t('chart.timelineTitle')}
                actions={
                  smoothable ? (
                    <button type="button" className="chart-link" onClick={() => setCompareSmooth(true)}>
                      {t('results.smoothCompareOpen')}
                    </button>
                  ) : undefined
                }
                note={`${t('chart.timelineNote')}${shown.deferralWindow && shown.deferralWindow.charges > 0 ? ` ${t('chart.timelineChargesNote')}` : ''}`}
              >
                <TimelineChart
                  title={t('chart.timelineTitle')}
                  format={eur}
                  yearLabel={(n) => (n === 0 ? t('chart.yearAxis') : t('chart.yearN', { n }))}
                  series={timelineOf(shown).series}
                  totalLabel={t('chart.tipTotal')}
                  ratioLine={ratioLine}
                  values={timelineOf(shown).values}
                  reference={monthlyLimit}
                />
              </ChartCard>

              {smoothable && compareSmooth && (
                <Dialog
                  title={t('results.smoothCompareTitle', { years: t('chart.years', { n: shown.years }) })}
                  onClose={() => setCompareSmooth(false)}
                >
                  {rAlt === undefined ? (
                    <Note>{t('home.loading')}</Note>
                  ) : (
                    (() => {
                      const pick = (x: typeof c) => x.rows.find((r) => r.years === shown.years) ?? x.rows[0];
                      const off = pick(withoutSmooth);
                      const on = pick(withSmooth);
                      if (!off || !on) return null;
                      const total = (r: typeof off) =>
                        Math.max(
                          ...timelineOf(r).values.map((y) => y.reduce((a, b) => a + Math.max(0, b), 0)),
                          0,
                        );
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
                          <div className="compare-grid">
                            {variants.map((v) => (
                              <Card key={v.key} title={v.title}>
                                <TimelineChart
                                  title={v.title}
                                  format={eur}
                                  yearLabel={(n) => (n === 0 ? t('chart.yearAxis') : t('chart.yearN', { n }))}
                                  series={timelineOf(v.row).series}
                                  totalLabel={t('chart.tipTotal')}
                                  ratioLine={ratioLine}
                                  values={timelineOf(v.row).values}
                                  reference={monthlyLimit}
                                  scaleMax={scaleMax}
                                />
                              </Card>
                            ))}
                          </div>
                          <DataTable>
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
                                [
                                  'results.smoothPeak',
                                  off.peakMonthlyWithInsurance,
                                  on.peakMonthlyWithInsurance,
                                ],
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
                          </DataTable>
                        </>
                      );
                    })()
                  )}
                </Dialog>
              )}
              <div className="grid cards">
                <ChartCard title={t('chart.planTitle')}>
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
                              c.plan.projectCost -
                              (c.fees?.total ?? 0) -
                              data.worksCents -
                              c.financingCosts.total,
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
                </ChartCard>
                {chartRows.length > 0 && (
                  <ChartCard title={t('chart.monthlyTitle')}>
                    <BarChart
                      title={t('chart.monthlyTitle')}
                      format={eur}
                      bars={chartRows.map((r) => ({
                        label: t('chart.years', { n: r.years }),
                        value: r.peakMonthlyWithInsurance + r.postWorksMonthly,
                        lines:
                          r.debtRatioPercent === null
                            ? []
                            : [t('chart.tipDebt', { ratio: pct2(r.debtRatioPercent) })],
                      }))}
                      reference={monthlyLimit}
                    />
                  </ChartCard>
                )}
                {chartRows.length > 0 && (
                  <ChartCard title={t('chart.costTitle')}>
                    <BarChart
                      title={t('chart.costTitle')}
                      format={eur}
                      bars={chartRows.map((r) => ({
                        label: t('chart.years', { n: r.years }),
                        value: r.creditCost,
                        lines: [
                          t('chart.tipMonthly', {
                            amount: eur(r.peakMonthlyWithInsurance + r.postWorksMonthly),
                          }),
                          ...(r.taegPercent === null
                            ? []
                            : [t('chart.tipTaeg', { rate: pct2(r.taegPercent) })]),
                        ],
                      }))}
                    />
                  </ChartCard>
                )}
              </div>
            </div>
          )}
          <Disclosure
            id={SECTION_IDS.aids}
            title={t('results.aids')}
            summary={t('results.aidsSummary', {
              kept: c.aids.filter((a) => a.eligible === true && (shown?.aids.includes(a.id) ?? false)).length,
              n: c.aids.length,
            })}
          >
            <DataTable className="aid-table">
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
                      <Note as="div">{kind(a.id)}</Note>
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
                          {alAutoYears !== null && (
                            <Note as="div">
                              {t('results.pelAutoNote', { years: t('chart.years', { n: alAutoYears }) })}
                            </Note>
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
                          {pelAutoYears !== null && (
                            <Note as="div">
                              {t('results.pelAutoNote', { years: t('chart.years', { n: pelAutoYears }) })}
                            </Note>
                          )}
                        </>
                      )}
                      {a.eligible === true && loanAid(a) && !(shown?.aids.includes(a.id) ?? false) && (
                        <Note as="div">{t('results.aidLeftOut')}</Note>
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
            </DataTable>
            <Note>{t('results.aidsAuto')}</Note>
            <Note>{t('results.sources')}</Note>

            <Note>{t('results.aidsAuto')}</Note>
            <Note>{t('results.sources')}</Note>
          </Disclosure>
          <Disclosure
            id={SECTION_IDS.costs}
            title={t('results.costsTitle')}
            summary={t('results.costsSummary', {
              project: eur(c.plan.projectCost),
              fin: eur(c.financingCosts.total),
            })}
          >
            {c.fees && (
              <>
                <SubTitle>{t(c.fees.partial ? 'results.feesTitleNew' : 'results.feesTitle')}</SubTitle>
                <KeyValueTable
                  rows={[
                    {
                      label: t('results.emoluments'),
                      value: c.fees.partial ? tbc : eur(c.fees.emolumentsHt),
                    },
                    { label: t('results.vat'), value: c.fees.partial ? tbc : eur(c.fees.vat) },
                    { label: t('results.csi'), value: eur(c.fees.csi) },
                    { label: t('results.dmto'), value: eur(c.fees.dmto) },
                    {
                      label: t('results.formalities'),
                      value: c.fees.partial ? tbc : eur(c.fees.formalities),
                    },
                    { label: t('results.total'), value: eur(c.fees.total), strong: true },
                  ]}
                />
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
                <Note>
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
                </Note>
              </>
            )}
            <SubTitle>{t('results.finCosts')}</SubTitle>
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

            <Note>{t('results.finNote')}</Note>
          </Disclosure>

          <Disclosure id={SECTION_IDS.inputs} title={t('results.recap')} summary={t('results.inputsSummary')}>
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
          </Disclosure>
        </div>
      </Loading>
    </ChartScope>
  );
}

/** First arrival on the page: the layout of the results with placeholder figures, until the first computation ends. */
function ResultsSkeleton({ title }: { title: string }) {
  const { t } = useTranslation();
  const dummy = '0 000 €';
  return (
    <section>
      <PageHeader title={title} />
      <Loading active placeholder>
        <div className="grid kpis">
          {['results.project', 'results.financing', 'results.credit'].map((k) => (
            <Card key={k}>
              <Stat label={t(k)} value={dummy} sub="Lorem ipsum dolor sit" />
            </Card>
          ))}
        </div>
        <SectionTitle>{t('results.comparison')}</SectionTitle>
        <Card flush>
          <DataTable>
            <thead>
              <tr>
                {['results.duration', 'results.monthly', 'results.taeg', 'results.debt'].map((k) => (
                  <th key={k}>{t(k)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[0, 1, 2, 3, 4].map((r) => (
                <tr key={r}>
                  <td>20 ans</td>
                  <td className="num">{dummy}</td>
                  <td className="num">{dummy}</td>
                  <td className="num">00,00 %</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </Card>
        <Card title="Lorem ipsum dolor">
          <Note>Lorem ipsum dolor sit amet, consectetur adipiscing elit sed do eiusmod tempor.</Note>
          <Note>Lorem ipsum dolor sit amet.</Note>
        </Card>
      </Loading>
    </section>
  );
}
