import type { TFunction } from 'i18next';
import type { Computation, DurationRow } from '../../engine/compute';
import type { Alert } from '../../engine/ratios';
import { cell, type Cell, type Report } from '../../exports/report';

export interface ReportArgs {
  t: TFunction;
  language: string;
  name: string;
  /** "Computed on {date} · scales at {date}". */
  subtitle: string;
  c: Computation;
  rows: readonly DurationRow[];
  /** Translated name of each alert (same wording as the table). */
  alertText: (a: Alert) => string;
  /** Translated list of the loan aids of a row. */
  aidsLine: (ids: string[]) => string;
}

/** Everything the CSV / Markdown exports say, from what the results page shows (nothing is recomputed here). */
export function buildReport(a: ReportArgs): Report {
  const { t, c } = a;
  const eurFmt = new Intl.NumberFormat(a.language, {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  });
  const pctFmt = new Intl.NumberFormat(a.language, { maximumFractionDigits: 2 });
  const money = (v: number): Cell => cell(eurFmt.format(v / 100), v / 100, 'money');
  const percent = (v: number | null): Cell =>
    v === null ? cell(t('tbc'), null) : cell(`${pctFmt.format(v)} %`, v, 'percent');

  const project: Cell[][] = [
    [cell(t('results.project')), money(c.plan.projectCost)],
    [cell(t('home.contribution')), money(c.plan.contribution)],
    [cell(t('results.financing')), money(c.plan.financingNeed)],
    [cell(t('results.remainingToFinance')), money(c.plan.remainingToFinance)],
  ];
  if (c.plan.surplus > 0) project.push([cell(t('results.surplus')), money(c.plan.surplus)]);

  const durations = a.rows.map((r): Cell[] => [
    cell(t('chart.years', { n: r.years }), r.years, 'number'),
    cell(a.aidsLine(r.aids)),
    money(r.monthlyWithoutInsurance),
    money(r.peakMonthlyWithInsurance + r.postWorksMonthly),
    money(r.totalInterest),
    money(r.totalInsurance),
    money(r.creditCost),
    percent(r.taegPercent),
    percent(r.debtRatioPercent),
    r.remainingIncome === null ? cell(t('tbc'), null) : money(r.remainingIncome),
    cell(r.alerts.map(a.alertText).join(' ; ')),
  ]);

  const aids = c.aids.map((x): Cell[] => [
    cell(t(`aid.name.${x.id}`)),
    cell(x.id.startsWith('maprimerenov') ? t('results.grant') : t('results.loan')),
    cell(
      x.eligible === true
        ? t('results.eligible')
        : x.eligible === false
          ? t('results.notEligible')
          : t('results.tbcStatus'),
    ),
    x.amount === null ? cell(t('tbc'), null) : money(x.amount),
    cell(t(`report.confidence.${x.confidence}`)),
    cell(x.sources.map((s) => `${s.title} (${s.url})`).join(' ; ')),
  ]);

  return {
    title: t('report.title', { name: a.name }),
    subtitle: a.subtitle,
    disclaimer: t('disclaimer'),
    sections: [
      { title: t('report.projectTitle'), headers: [t('report.item'), t('results.aidAmount')], rows: project },
      {
        title: t('results.comparison'),
        headers: [
          t('results.duration'),
          t('report.aidsKept'),
          t('results.monthly'),
          t('results.withIns'),
          t('results.interestCol'),
          t('results.insuranceCol'),
          t('results.credit'),
          t('results.taeg'),
          t('results.debt'),
          t('report.remainingIncome'),
          t('report.alerts'),
        ],
        rows: durations,
        note: t('report.durationsNote'),
      },
      {
        title: t('results.aids'),
        headers: [
          t('results.aidName'),
          t('results.aidKind'),
          t('results.aidStatus'),
          t('results.aidAmount'),
          t('report.confidenceCol'),
          t('results.sourcesFees'),
        ],
        rows: aids,
      },
    ],
  };
}
