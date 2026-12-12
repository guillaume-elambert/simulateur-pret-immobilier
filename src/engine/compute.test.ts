import { describe, expect, it } from 'vitest';
import type { SimulationInput } from '../domain/simulation';
import { alerts, cents, debtRatioPercent } from './index';
import { amortize } from './amortization';
import { computeSimulation, DEFAULT_TOLERANCE_PERCENT, variantOf } from './compute';
import { compareRows } from './ratios';

const sim = (over: Partial<SimulationInput> = {}): SimulationInput => ({
  id: '11111111-1111-4111-8111-111111111111',
  name: 't',
  usage: 'primary',
  communeInsee: '33063',
  propertyType: 'apartment',
  acquisition: 'existing',
  priceCents: 25_000_000,
  worksCents: 0,
  contributionCents: 3_000_000,
  loans: [
    {
      id: '22222222-2222-4222-8222-222222222222',
      kind: 'bank',
      amountMode: 'remaining',
      years: 20,
      annualRatePercent: 3.5,
      insuranceRatePercent: 0.3,
    },
  ],
  comparedYears: [15, 20],
  ...over,
});

describe('computeSimulation', () => {
  it('chains fees, plan and amortization with the three amounts separate', () => {
    const c = computeSimulation(sim(), '2026-12-11');
    expect(c.fees?.total).toBe(2_033_995);
    expect(c.plan.projectCost).toBe(25_000_000 + 2_033_995);
    expect(c.plan.remainingToFinance).toBe(27_033_995 - 3_000_000);
    expect(c.rows.map((r) => r.years)).toEqual([15, 20]);
    expect(c.rows[1]!.monthlyWithInsurance).toBeGreaterThan(c.rows[1]!.monthlyWithoutInsurance);
    expect(c.rows[0]!.monthlyWithInsurance).toBeGreaterThan(c.rows[1]!.monthlyWithInsurance);
  });
  it('reports incomplete project cost instead of inventing fees', () => {
    const c = computeSimulation(sim({ acquisition: 'build' }), '2026-12-11');
    expect(c.fees).toBeNull();
    expect(c.projectCostComplete).toBe(false);
  });
  it('is not stale: a different rules date changes the result without any stored value (ADR-016)', () => {
    expect(computeSimulation(sim(), '2027-01-02').fees).toBeNull();
  });
  it('new build: partial fees (duties + CSI only) and incomplete project cost', () => {
    const c = computeSimulation(sim({ acquisition: 'new', communeInsee: undefined }), '2026-12-11');
    expect(c.fees?.partial).toBe(true);
    expect(c.projectCostComplete).toBe(false);
    expect(c.plan.projectCost).toBe(25_000_000 + c.fees!.total);
  });
  it('is deterministic', () =>
    expect(computeSimulation(sim(), '2026-12-11')).toEqual(computeSimulation(sim(), '2026-12-11')));
});

// Reference values: Python `decimal` (half-up, per instalment). Plan: 250 000 € Gironde, fees 20 339,95 €, contribution 30 000 €.
describe('computeSimulation — several loans', () => {
  const bank = {
    id: '22222222-2222-4222-8222-222222222222',
    kind: 'bank',
    amountMode: 'remaining',
    years: 20,
    annualRatePercent: 3.5,
    insuranceRatePercent: 0.3,
  } as const;
  const ptz = {
    id: '33333333-3333-4333-8333-333333333333',
    kind: 'ptz',
    amountMode: 'fixed',
    amountCents: 4_000_000,
    years: 25,
    annualRatePercent: 0,
  } as const;

  it('deducts a fixed loan from the amount to borrow and adds both instalments', () => {
    const c = computeSimulation(sim({ loans: [bank, ptz], comparedYears: [20] }), '2026-12-11');
    expect(c.plan.remainingToFinance).toBe(27_033_995 - 3_000_000 - 4_000_000); // 20 033 995
    const r = c.rows[0]!;
    expect(r.years).toBe(20);
    expect(r.monthlyWithoutInsurance).toBe(116_189 + 13_333);
    expect(r.monthlyWithInsurance).toBe(116_189 + 5_008 + 13_333);
    expect(r.totalInterest).toBe(7_851_393); // the 0 % loan adds none
    expect(r.creditCost).toBe(r.totalInterest + r.totalInsurance);
  });
  it('only the compared duration applies to the remaining-amount loan, fixed loans keep their own term', () => {
    const rows = computeSimulation(sim({ loans: [bank, ptz], comparedYears: [15, 25] }), '2026-12-11').rows;
    expect(rows.map((r) => r.years)).toEqual([15, 25]);
    expect(rows[0]!.monthlyWithoutInsurance).toBeGreaterThan(rows[1]!.monthlyWithoutInsurance);
  });
  it('several "remaining" loans share the amount: it is never borrowed twice (equal split without a target)', () => {
    const second = { ...bank, id: '44444444-4444-4444-8444-444444444444', years: 10 };
    const two = computeSimulation(sim({ loans: [bank, second], comparedYears: [20] }), '2026-12-11');
    const r = two.rows[0]!;
    expect(two.rows).toHaveLength(1); // each loan keeps its own duration: no comparison across durations
    expect(r.loans.map((l) => l.principal)).toEqual([12_016_998, 12_016_997]);
    expect(r.loans.reduce((acc, l) => acc + l.principal, 0)).toBe(two.plan.remainingToFinance);
    expect(two.warnings).toContain('split_equal');
  });
  it('fixed loans larger than the need produce a surplus and no loan on the rest', () => {
    const big = { ...ptz, amountCents: 30_000_000 };
    const c = computeSimulation(sim({ loans: [bank, big], comparedYears: [20] }), '2026-12-11');
    expect(c.plan.remainingToFinance).toBe(0);
    expect(c.plan.surplus).toBe(30_000_000 + 3_000_000 - 27_033_995);
    expect(c.rows[0]!.monthlyWithoutInsurance).toBe(100_000); // only the 25-year 0 % loan: 300 000 € / 300
  });
  it('fixed loans only: one row at the longest loan term, no comparison across durations', () => {
    const c = computeSimulation(
      sim({ loans: [ptz], contributionCents: 23_033_995, comparedYears: [10, 20] }),
      '2026-12-11',
    );
    expect(c.rows).toHaveLength(1);
    expect(c.rows[0]!.years).toBe(25);
    expect(c.rows[0]!.monthlyWithoutInsurance).toBe(13_333);
  });
  it('no loan at all: no rows', () =>
    expect(computeSimulation(sim({ loans: [] }), '2026-12-11').rows).toEqual([]));
});

describe('debt ratio end to end', () => {
  it('uses the monthly payment including insurance and existing debt', () => {
    const bank = {
      id: '22222222-2222-4222-8222-222222222222',
      kind: 'bank',
      amountMode: 'remaining',
      years: 20,
      annualRatePercent: 3.5,
      insuranceRatePercent: 0.3,
    } as const;
    const ptz = {
      id: '33333333-3333-4333-8333-333333333333',
      kind: 'ptz',
      amountMode: 'fixed',
      amountCents: 4_000_000,
      years: 25,
      annualRatePercent: 0,
    } as const;
    const row = computeSimulation(sim({ loans: [bank, ptz], comparedYears: [20] }), '2026-12-11').rows[0]!;
    expect(row.monthlyWithInsurance).toBe(134_530);
    const ratio = debtRatioPercent({
      newMonthlyPayments: row.monthlyWithInsurance,
      existingMonthlyDebt: cents(10_000),
      netMonthlyIncome: cents(500_000),
    });
    expect(ratio).toBe(28.91);
    expect(alerts(ratio, 20, { maxDebtRatioPercent: 35, maxYears: 25 })).toEqual([]);
    const low = debtRatioPercent({
      newMonthlyPayments: row.monthlyWithInsurance,
      existingMonthlyDebt: cents(10_000),
      netMonthlyIncome: cents(380_000),
    });
    expect(low).toBe(38.03);
    expect(alerts(low, 20, { maxDebtRatioPercent: 35, maxYears: 25 })).toEqual([
      { code: 'debt_ratio', value: 38.03, limit: 35 },
    ]);
  });
});

describe('household ratios inside computeSimulation', () => {
  const loan = {
    id: '22222222-2222-4222-8222-222222222222',
    kind: 'bank',
    amountMode: 'remaining',
    years: 20,
    annualRatePercent: 3.5,
    insuranceRatePercent: 0.3,
  } as const;
  it('stays null without income (no invented ratio)', () => {
    const r = computeSimulation(sim({ loans: [loan], comparedYears: [20] }), '2026-12-11').rows[0]!;
    expect(r.debtRatioPercent).toBeNull();
    expect(r.remainingIncome).toBeNull();
  });
  it('computes ratio, remaining income and the HCSF alerts from the rules data', () => {
    const r = computeSimulation(
      sim({
        loans: [loan],
        comparedYears: [20, 27],
        netMonthlyIncomeCents: 380_000,
        existingMonthlyDebtCents: 10_000,
        otherMonthlyChargesCents: 50_000,
      }),
      '2026-12-11',
    ).rows;
    const m = r[0]!.monthlyWithInsurance;
    expect(r[0]!.debtRatioPercent).toBe(Math.round(((m + 10_000) * 10_000) / 380_000) / 100);
    expect(r[0]!.remainingIncome).toBe(380_000 - m - 10_000 - 50_000);
    expect(r[0]!.alerts.map((a) => a.code)).toContain('debt_ratio');
    expect(r[1]!.alerts.map((a) => a.code)).toContain('duration'); // 27 years > 25 (existing dwelling)
  });
  it('allows 27 years for a new build (deferred occupancy), still alerts above', () => {
    const r = computeSimulation(
      sim({
        acquisition: 'new',
        loans: [{ ...loan, years: 20 }],
        comparedYears: [26, 28],
        netMonthlyIncomeCents: 5_000_000,
      }),
      '2026-12-11',
    ).rows;
    expect(r[0]!.alerts).toEqual([]);
    expect(r[1]!.alerts.map((a) => a.code)).toEqual(['duration']);
  });
  it('uses the first-time-buyer input for duties', () => {
    const a = computeSimulation(sim({ firstTimeBuyer: true }), '2026-12-11').fees!.dmto;
    const b = computeSimulation(sim({ firstTimeBuyer: false }), '2026-12-11').fees!.dmto;
    expect(a).toBeLessThan(b);
  });
});

describe('PTZ in the financing plan', () => {
  const bank = {
    id: '22222222-2222-4222-8222-222222222222',
    kind: 'bank',
    amountMode: 'remaining',
    years: 20,
    annualRatePercent: 3.5,
    insuranceRatePercent: 0,
  } as const;
  const ptzSim = (over: Partial<SimulationInput> = {}) =>
    sim({
      acquisition: 'new',
      communeInsee: undefined,
      loans: [bank],
      comparedYears: [20],
      occupants: 2,
      referenceIncomeCents: 4_000_000,
      firstTimeBuyer: true,
      ...over,
    });

  it('evaluates the PTZ with the zone from the reference data, a manual override taking precedence', () => {
    const a = computeSimulation(ptzSim(), '2026-12-11', { zone: 'B1' }).aids[0]!;
    expect(a.eligible).toBe(true);
    expect(a.amount).toBe(8_100_000); // 40 % of the 202 500 € B1 ceiling (see ptz.test.ts)
    expect(computeSimulation(ptzSim(), '2026-12-11', { zone: 'C' }).aids[0]!.amount).not.toBe(8_100_000);
    expect(
      computeSimulation(ptzSim({ zoneOverride: 'B1' }), '2026-12-11', { zone: 'C' }).aids[0]!.amount,
    ).toBe(8_100_000);
    expect(computeSimulation(ptzSim(), '2026-12-11').aids[0]!.eligible).toBeNull(); // no zone: undecidable
  });
  it('is only added to the plan when the user selected it', () => {
    const off = computeSimulation(ptzSim({ selectedAids: [] }), '2026-12-11', { zone: 'B1' });
    const on = computeSimulation(ptzSim({ selectedAids: ['ptz'] }), '2026-12-11', { zone: 'B1' });
    expect(on.plan.remainingToFinance).toBe(off.plan.remainingToFinance - 8_100_000);
  });
  it('the PTZ repayment period is cut to the longest other loan (tranche 3: 2 + 13 years, bank loan of 10 years)', () => {
    const short = ptzSim({
      selectedAids: ['ptz'],
      loans: [{ ...bank, years: 10 }],
      comparedYears: [10],
    });
    const c = computeSimulation(short, '2026-12-11', { zone: 'B1' });
    const ptzPart = c.rows[0]!.loans.find((l) => l.kind === 'ptz')!;
    expect(ptzPart.years).toBe(12); // 2 years of deferral + 10 years of repayment instead of 13
    expect(ptzPart.monthly).toBe(67_500); // 81 000 € / 120 months (Python Decimal reference)
    expect(c.warnings).toContain('ptz_shortened');
    // with a 20-year bank loan nothing is cut
    const long = computeSimulation(ptzSim({ selectedAids: ['ptz'] }), '2026-12-11', { zone: 'B1' });
    expect(long.rows[0]!.loans.find((l) => l.kind === 'ptz')!.years).toBe(15);
    expect(long.warnings).not.toContain('ptz_shortened');
  });
  it('a deferred PTZ does not weigh on month 1 but on the peak payment', () => {
    const on = computeSimulation(ptzSim({ selectedAids: ['ptz'] }), '2026-12-11', { zone: 'B1' }).rows[0]!;
    const off = computeSimulation(
      ptzSim({ selectedAids: ['ptz'], netMonthlyIncomeCents: 500_000 }),
      '2026-12-11',
      { zone: 'B1' },
    ).rows[0]!;
    // 81 000 € at 0 % over 13 repayment years (156 months) = 519,23 €
    expect(on.peakMonthlyWithInsurance - on.monthlyWithInsurance).toBe(51_923);
    expect(off.debtRatioPercent).toBe(Math.round((on.peakMonthlyWithInsurance * 10_000) / 500_000) / 100); // ratio uses the peak
    expect(on.totalInterest).toBeGreaterThan(0); // from the bank loan only: the PTZ adds none
  });
});

describe('Action Logement in the financing plan', () => {
  const bank = {
    id: '22222222-2222-4222-8222-222222222222',
    kind: 'bank',
    amountMode: 'remaining',
    years: 20,
    annualRatePercent: 3.5,
    insuranceRatePercent: 0,
  } as const;
  const alSim = (over: Partial<SimulationInput> = {}) =>
    sim({
      acquisition: 'new',
      communeInsee: undefined,
      loans: [bank],
      comparedYears: [20],
      occupants: 2,
      referenceIncomeCents: 4_000_000,
      firstTimeBuyer: true,
      noPropertyLast10Years: true,
      privateEmployer10Plus: true,
      ...over,
    });

  it('presumes the Action Logement loan deferrable: it takes the deferral of the loans starting before the move-in, and says so', () => {
    const none = computeSimulation(alSim({ selectedAids: ['al_pret_accession'] }), '2026-12-11', {
      zone: 'B1',
    });
    expect(none.rows[0]!.deferralWindow).toBeNull();
    const withDeferral = computeSimulation(
      alSim({
        selectedAids: ['al_pret_accession'],
        bankDeferral: { delayMonths: 12, kind: 'partial', months: 12 },
      }),
      '2026-12-11',
      { zone: 'B1' },
    ).rows[0]!;
    expect(withDeferral.deferralWindow!.assumedDeferralAids).toEqual(['aid:al_pret_accession']);
    // Partial deferral: the Action Logement loan pays interest only (1 % on 30 000 € = 25 €) during the first year.
    const alLoan = withDeferral.loans.find((l) => l.id === 'aid:al_pret_accession')!;
    expect(alLoan.principal).toBe(3_000_000);
    expect(withDeferral.timeline[0]![withDeferral.loans.indexOf(alLoan)]).toBe(2_500);
  });
  it('fine tuning per item: an item setting beats the project deferral, "none" forbids it, kinds can be mixed', () => {
    const bankId = bank.id;
    const run = (bankDeferral: NonNullable<SimulationInput['bankDeferral']>) =>
      computeSimulation(alSim({ selectedAids: ['al_pret_accession'], bankDeferral }), '2026-12-11', {
        zone: 'B1',
      }).rows[0]!;
    const byId = (r: ReturnType<typeof run>, id: string) => r.loans.find((l) => l.id === id)!;
    // Project deferral: partial 12 months on the bank loan and on the Action Logement loan.
    const project = run({ delayMonths: 12, kind: 'partial', months: 12 });
    expect(byId(project, bankId).deferral).toEqual({ kind: 'partial', months: 12, source: 'project' });
    expect(project.deferralWindow!.kind).toBe('partial');
    // "none" on the bank loan: only the Action Logement loan stays deferred.
    const noBank = run({
      delayMonths: 12,
      kind: 'partial',
      months: 12,
      items: { [bankId]: { kind: 'none' } },
    });
    expect(byId(noBank, bankId).deferral).toBeNull();
    expect(byId(noBank, 'aid:al_pret_accession').deferral?.source).toBe('project');
    // Per-item kinds and lengths: bank total over 6 months, Action Logement partial over 12 months -> mixed.
    const mixed = run({
      delayMonths: 12,
      items: {
        [bankId]: { kind: 'total', months: 6 },
        'aid:al_pret_accession': { kind: 'partial', months: 12 },
      },
    });
    expect(byId(mixed, bankId).deferral).toEqual({ kind: 'total', months: 6, source: 'item' });
    expect(byId(mixed, 'aid:al_pret_accession').deferral).toEqual({
      kind: 'partial',
      months: 12,
      source: 'item',
    });
    expect(mixed.deferralWindow!.kind).toBe('mixed');
    expect(mixed.deferralWindow!.deferralMonths).toBe(12);
    // No setting at all: nothing is deferred.
    expect(run({ delayMonths: 12 }).loans.every((l) => l.deferral === null)).toBe(true);
  });
  it('a deferral switched off (enabled: false) keeps its values but has no effect', () => {
    const run = (bankDeferral: NonNullable<SimulationInput['bankDeferral']>) =>
      computeSimulation(alSim({ selectedAids: ['al_pret_accession'], bankDeferral }), '2026-12-11', {
        zone: 'B1',
      }).rows[0]!;
    const settings = { delayMonths: 12, kind: 'partial', months: 12, currentChargesCents: 60_000 } as const;
    expect(run(settings).deferralWindow).not.toBeNull();
    const off = run({ ...settings, enabled: false });
    expect(off.deferralWindow).toBeNull();
    expect(off.loans.every((l) => l.deferral === null)).toBe(true);
    // Same result as having no deferral setting at all.
    const none = computeSimulation(alSim({ selectedAids: ['al_pret_accession'] }), '2026-12-11', {
      zone: 'B1',
    });
    expect(off.peakMonthlyWithInsurance).toBe(none.rows[0]!.peakMonthlyWithInsurance);
  });
  it('evaluates and, when chosen, adds a 30 000 € loan at 1 % over 25 years', () => {
    const off = computeSimulation(alSim({ selectedAids: [] }), '2026-12-11', { zone: 'B1' });
    const on = computeSimulation(alSim({ selectedAids: ['al_pret_accession'] }), '2026-12-11', {
      zone: 'B1',
    });
    expect(off.aids.find((a) => a.id === 'al_pret_accession')!.amount).toBe(3_000_000);
    expect(on.plan.remainingToFinance).toBe(off.plan.remainingToFinance - 3_000_000);
    // bank loan on the smaller remaining amount (3,5 % / 20 years) + Action Logement 30 000 € at 1 % / 25 years = 113,06 €
    const bankOn = amortize({
      principal: on.plan.remainingToFinance,
      months: 240,
      annualRatePercent: 3.5,
    }).monthlyPayment;
    expect(on.rows[0]!.monthlyWithoutInsurance).toBe(bankOn + 11_306);
  });
  it('applies min(30 000 €, 40 % of the project cost, cost - other support) with the chosen PTZ as other support', () => {
    const small = alSim({ priceCents: 6_000_000, contributionCents: 0 });
    const without = computeSimulation({ ...small, selectedAids: ['al_pret_accession'] }, '2026-12-11', {
      zone: 'B1',
    });
    const withPtz = computeSimulation(
      { ...small, selectedAids: ['ptz', 'al_pret_accession'] },
      '2026-12-11',
      { zone: 'B1' },
    );
    const cost = without.plan.projectCost;
    const alOf = (c: typeof without) => c.aids.find((a) => a.id === 'al_pret_accession')!.amount!;
    expect(alOf(without)).toBe(Math.min(3_000_000, Math.round(cost * 0.4)));
    const ptz = withPtz.aids.find((a) => a.id === 'ptz')!.amount!;
    expect(alOf(withPtz)).toBe(Math.max(0, Math.min(3_000_000, Math.round(cost * 0.4), cost - ptz)));
    expect(alOf(withPtz)).toBeLessThanOrEqual(alOf(without));
  });
});

describe('Action Logement — edge cases', () => {
  const bank = {
    id: '22222222-2222-4222-8222-222222222222',
    kind: 'bank',
    amountMode: 'remaining',
    years: 20,
    annualRatePercent: 3.5,
    insuranceRatePercent: 0,
  } as const;
  const alBase = (over: Partial<SimulationInput> = {}) =>
    sim({
      acquisition: 'new',
      communeInsee: undefined,
      loans: [bank],
      comparedYears: [20],
      occupants: 2,
      referenceIncomeCents: 4_000_000,
      firstTimeBuyer: true,
      noPropertyLast10Years: true,
      privateEmployer10Plus: true,
      selectedAids: ['al_pret_accession'],
      ...over,
    });
  const alOf = (c: ReturnType<typeof computeSimulation>) => c.aids.find((a) => a.id === 'al_pret_accession')!;

  it('eligible with nothing to finance: amount 0, explained, and not added to the plan', () => {
    const other = {
      id: '55555555-5555-4555-8555-555555555555',
      kind: 'other',
      amountMode: 'fixed',
      amountCents: 7_000_000,
      years: 10,
      annualRatePercent: 0,
    } as const;
    const c = computeSimulation(alBase({ priceCents: 6_000_000, loans: [bank, other] }), '2026-12-11', {
      zone: 'B1',
    });
    expect(alOf(c).eligible).toBe(true);
    expect(alOf(c).amount).toBe(0);
    expect(alOf(c).reasons.map((r) => r.code)).toContain('al.nothing_to_finance');
    expect(c.plan.remainingToFinance).toBe(0);
  });
  it('a hand-entered Action Logement loan is not counted twice and not "other support"', () => {
    const manual = {
      id: '66666666-6666-4666-8666-666666666666',
      kind: 'action_logement',
      amountMode: 'fixed',
      amountCents: 2_000_000,
      years: 25,
      annualRatePercent: 1,
    } as const;
    const without = computeSimulation(alBase(), '2026-12-11', { zone: 'B1' });
    const withManual = computeSimulation(alBase({ loans: [bank, manual] }), '2026-12-11', { zone: 'B1' });
    expect(alOf(withManual).amount).toBe(alOf(without).amount); // manual loan is not "other support"
    expect(alOf(withManual).reasons.map((r) => r.code)).toContain('al.manual_loan_present');
    // only the manual 20 000 € reduces the amount to borrow: the computed 30 000 € is not added on top
    expect(withManual.plan.remainingToFinance).toBe(
      computeSimulation(alBase({ selectedAids: [] }), '2026-12-11', { zone: 'B1' }).plan.remainingToFinance -
        2_000_000,
    );
  });
});

describe('eco-PTZ in the plan and its effect on the PTZ cost', () => {
  const bank = {
    id: '22222222-2222-4222-8222-222222222222',
    kind: 'bank',
    amountMode: 'remaining',
    years: 20,
    annualRatePercent: 3.5,
    insuranceRatePercent: 0,
  } as const;
  const ecoSim = (over: Partial<SimulationInput> = {}) =>
    sim({
      acquisition: 'existing',
      communeInsee: undefined,
      priceCents: 15_000_000,
      worksCents: 5_000_000,
      contributionCents: 0,
      loans: [bank],
      comparedYears: [20],
      occupants: 3,
      referenceIncomeCents: 3_000_000,
      firstTimeBuyer: true,
      dpeAfterWorks: 'D',
      dwellingOver2Years: true,
      rgeContractors: true,
      ecoWorksCategory: 'two',
      ecoWorksCents: 2_000_000,
      ...over,
    });
  const get = (c: ReturnType<typeof computeSimulation>, id: string) => c.aids.find((a) => a.id === id)!;

  it('evaluates the eco-PTZ without any household data and adds it as a 0 % loan over 15 years when chosen', () => {
    const off = computeSimulation(ecoSim({ selectedAids: [] }), '2026-12-11', { zone: 'C' });
    const on = computeSimulation(ecoSim({ selectedAids: ['eco_ptz'] }), '2026-12-11', { zone: 'C' });
    expect(get(off, 'eco_ptz').amount).toBe(2_000_000);
    expect(on.plan.remainingToFinance).toBe(off.plan.remainingToFinance - 2_000_000);
    const bankOn = amortize({
      principal: on.plan.remainingToFinance,
      months: 240,
      annualRatePercent: 3.5,
    }).monthlyPayment;
    expect(on.rows[0]!.monthlyWithoutInsurance).toBe(bankOn + Math.round(2_000_000 / 180)); // 0 % over 180 months = 111,11 €
  });
  it('excludes the works financed by the eco-PTZ from the PTZ cost (works share 25 % -> 16,7 %)', () => {
    const noEco = computeSimulation(ecoSim({ selectedAids: ['ptz'] }), '2026-12-11', { zone: 'C' });
    const withEco = computeSimulation(ecoSim({ selectedAids: ['ptz', 'eco_ptz'] }), '2026-12-11', {
      zone: 'C',
    });
    expect(get(noEco, 'ptz').eligible).toBe(true); // 50 000 / 200 000 = 25 %
    expect(get(withEco, 'ptz').eligible).toBe(false); // 30 000 / 180 000 = 16,7 % < 25 %
    expect(get(withEco, 'ptz').reasons.map((r) => r.code)).toContain('ptz.works_share');
  });
  it('does not touch the PTZ cost when the eco-PTZ is merely evaluated, not chosen', () => {
    expect(
      get(computeSimulation(ecoSim({ selectedAids: ['ptz'] }), '2026-12-11', { zone: 'C' }), 'ptz').eligible,
    ).toBe(true);
  });
});

describe("MaPrimeRénov' in the plan and eco-PTZ cap", () => {
  const bank = {
    id: '22222222-2222-4222-8222-222222222222',
    kind: 'bank',
    amountMode: 'remaining',
    years: 20,
    annualRatePercent: 3.5,
    insuranceRatePercent: 0,
  } as const;
  const mprSim = (over: Partial<SimulationInput> = {}) =>
    sim({
      acquisition: 'existing',
      propertyType: 'apartment',
      communeInsee: '33063',
      priceCents: 15_000_000,
      worksCents: 5_000_000,
      contributionCents: 0,
      loans: [bank],
      comparedYears: [20],
      occupants: 1,
      referenceIncomeN1Cents: 1_736_300,
      dwellingOver15Years: true,
      dpeBeforeWorks: 'F',
      dpeAfterWorks: 'D',
      insulationPosts: 2,
      rgeContractors: true,
      mprWorksHtCents: 4_000_000,
      ...over,
    });
  const mprOf = (c: ReturnType<typeof computeSimulation>) =>
    c.aids.find((a) => a.id === 'maprimerenov_ampleur')!;

  it('computes the grant (blue, 40 000 € HT capped at 30 000 € x 80 % = 24 000 €) without touching the loan', () => {
    const off = computeSimulation(mprSim({ selectedAids: [] }), '2026-12-11', { zone: 'B1' });
    const on = computeSimulation(mprSim({ selectedAids: ['maprimerenov_ampleur'] }), '2026-12-11', {
      zone: 'B1',
    });
    expect(mprOf(off).amount).toBe(2_400_000);
    expect(off.cashAdvance).toBe(0);
    expect(on.cashAdvance).toBe(2_400_000); // paid after works: cash to advance
    expect(on.plan.remainingToFinance).toBe(off.plan.remainingToFinance); // never deducted from the loan
    expect(on.rows[0]!.monthlyWithoutInsurance).toBe(off.rows[0]!.monthlyWithoutInsurance);
  });
  it('adds nothing to the cash advance when the grant is not eligible or only evaluated', () => {
    expect(
      computeSimulation(
        mprSim({ selectedAids: ['maprimerenov_ampleur'], rgeContractors: false }),
        '2026-12-11',
        { zone: 'B1' },
      ).cashAdvance,
    ).toBe(0);
    expect(
      computeSimulation(
        mprSim({ selectedAids: ['maprimerenov_ampleur'], referenceIncomeN1Cents: undefined }),
        '2026-12-11',
        { zone: 'B1' },
      ).cashAdvance,
    ).toBe(0);
  });
  it('caps the eco-PTZ at the works of the project (25 000 € entered, 10 000 € of works -> 10 000 €)', () => {
    const c = computeSimulation(
      sim({
        acquisition: 'existing',
        communeInsee: undefined,
        worksCents: 1_000_000,
        loans: [bank],
        comparedYears: [20],
        dwellingOver2Years: true,
        rgeContractors: true,
        ecoWorksCategory: 'two',
        ecoWorksCents: 2_500_000,
        selectedAids: ['eco_ptz'],
      }),
      '2026-12-11',
      {},
    );
    expect(c.aids.find((a) => a.id === 'eco_ptz')!.amount).toBe(1_000_000);
  });
});

describe('Action Logement works loan in the plan', () => {
  const bank = {
    id: '22222222-2222-4222-8222-222222222222',
    kind: 'bank',
    amountMode: 'remaining',
    years: 20,
    annualRatePercent: 3.5,
    insuranceRatePercent: 0,
  } as const;
  const wSim = (over: Partial<SimulationInput> = {}) =>
    sim({
      acquisition: 'existing',
      communeInsee: undefined,
      worksCents: 1_500_000,
      loans: [bank],
      comparedYears: [20],
      privateEmployer10Plus: true,
      alWorksEligible: true,
      ...over,
    });
  const get = (c: ReturnType<typeof computeSimulation>) => c.aids.find((a) => a.id === 'al_pret_travaux')!;

  it('evaluates 10 000 € for 15 000 € of works and counts it as cash to advance only when chosen, without touching the loan', () => {
    const off = computeSimulation(wSim({ selectedAids: [] }), '2026-12-11', {});
    const on = computeSimulation(wSim({ selectedAids: ['al_pret_travaux'] }), '2026-12-11', {});
    expect(get(off).amount).toBe(1_000_000);
    expect(off.cashAdvance).toBe(0);
    expect(on.cashAdvance).toBe(1_000_000);
    expect(on.plan.remainingToFinance).toBe(off.plan.remainingToFinance);
  });
  it('stays undecided when the employer or the works kind is unknown', () => {
    expect(
      get(computeSimulation(wSim({ privateEmployer10Plus: undefined }), '2026-12-11', {})).eligible,
    ).toBeNull();
    expect(
      get(computeSimulation(wSim({ alWorksEligible: undefined }), '2026-12-11', {})).eligible,
    ).toBeNull();
  });
});

describe('after-works amounts: caps and burden', () => {
  const bank = {
    id: '22222222-2222-4222-8222-222222222222',
    kind: 'bank',
    amountMode: 'remaining',
    years: 20,
    annualRatePercent: 3.5,
    insuranceRatePercent: 0,
  } as const;
  const base = (over: Partial<SimulationInput> = {}) =>
    sim({
      acquisition: 'existing',
      propertyType: 'apartment',
      communeInsee: '33063',
      priceCents: 15_000_000,
      worksCents: 4_000_000,
      contributionCents: 0,
      loans: [bank],
      comparedYears: [20],
      occupants: 1,
      referenceIncomeN1Cents: 1_736_300,
      dwellingOver15Years: true,
      dpeBeforeWorks: 'F',
      dpeAfterWorks: 'D',
      insulationPosts: 2,
      rgeContractors: true,
      mprWorksHtCents: 4_000_000,
      privateEmployer10Plus: true,
      alWorksEligible: true,
      netMonthlyIncomeCents: 600_000,
      ...over,
    });
  const aid = (c: ReturnType<typeof computeSimulation>, id: string) => c.aids.find((a) => a.id === id)!;

  it('caps the grant works at the project works (60 000 € entered, 40 000 € of works)', () => {
    const c = computeSimulation(base({ mprWorksHtCents: 6_000_000 }), '2026-12-11', { zone: 'B1' });
    expect(aid(c, 'maprimerenov_ampleur').amount).toBe(2_400_000); // 30 000 € ceiling x 80 %
    const small = computeSimulation(
      base({ worksCents: 2_000_000, mprWorksHtCents: 6_000_000 }),
      '2026-12-11',
      { zone: 'B1' },
    );
    expect(aid(small, 'maprimerenov_ampleur').amount).toBe(1_600_000); // 20 000 € x 80 %
  });
  it('never advances more than the works of the project (grant 24 000 € + loan 10 000 € for 20 000 € of works)', () => {
    const c = computeSimulation(
      base({ worksCents: 2_000_000, selectedAids: ['maprimerenov_ampleur', 'al_pret_travaux'] }),
      '2026-12-11',
      { zone: 'B1' },
    );
    expect(c.cashAdvance).toBe(2_000_000);
  });
  it('counts the works loan instalment in the debt ratio only when it is chosen, without changing the plan', () => {
    const off = computeSimulation(base({ selectedAids: [] }), '2026-12-11', { zone: 'B1' });
    const on = computeSimulation(base({ selectedAids: ['al_pret_travaux'] }), '2026-12-11', { zone: 'B1' });
    expect(on.rows[0]!.postWorksMonthly).toBe(8_979); // 10 000 € at 1,5 % over 120 months
    expect(off.rows[0]!.postWorksMonthly).toBe(0);
    expect(on.plan.remainingToFinance).toBe(off.plan.remainingToFinance);
    expect(on.rows[0]!.creditCost).toBe(off.rows[0]!.creditCost);
    // exact delta = 89,79 / 6 000 = 1,4965 points; each ratio is rounded to the basis point, so allow +/- 0,01
    const delta = on.rows[0]!.debtRatioPercent! - off.rows[0]!.debtRatioPercent!;
    expect(delta).toBeGreaterThan(1.48);
    expect(delta).toBeLessThan(1.52);
  });
});

describe('PEL loan in the plan', () => {
  const bank = {
    id: '22222222-2222-4222-8222-222222222222',
    kind: 'bank',
    amountMode: 'remaining',
    years: 20,
    annualRatePercent: 3.5,
    insuranceRatePercent: 0,
  } as const;
  const pelSim = (over: Partial<SimulationInput> = {}) =>
    sim({
      communeInsee: undefined,
      loans: [bank],
      comparedYears: [20],
      pelOpenedOn: '2026-03-01',
      pelRightsCents: 200_000,
      pelYears: 15,
      pelPlanTermReached: true,
      ...over,
    });
  const get = (c: ReturnType<typeof computeSimulation>) => c.aids.find((a) => a.id === 'pel_loan')!;

  it('evaluates 19 198,71 € (rights 2 000 €, 3,20 %, 15 years) and adds it as a 3,20 % loan when chosen', () => {
    const off = computeSimulation(pelSim({ selectedAids: [] }), '2026-12-11', {});
    const on = computeSimulation(pelSim({ selectedAids: ['pel_loan'] }), '2026-12-11', {});
    expect(get(off).amount).toBe(1_919_871);
    expect(on.plan.remainingToFinance).toBe(off.plan.remainingToFinance - 1_919_871);
    const bankOn = amortize({
      principal: on.plan.remainingToFinance,
      months: 240,
      annualRatePercent: 3.5,
    }).monthlyPayment;
    expect(on.rows[0]!.monthlyWithoutInsurance).toBe(bankOn + 13_444); // 134,44 € over 180 months
  });
  it('is picked automatically when the selection is left undefined, and an explicit list overrides it', () => {
    const auto = computeSimulation(pelSim(), '2026-12-11', {});
    const on = computeSimulation(pelSim({ selectedAids: ['pel_loan'] }), '2026-12-11', {});
    const off = computeSimulation(pelSim({ selectedAids: [] }), '2026-12-11', {});
    expect(auto.plan.remainingToFinance).toBe(on.plan.remainingToFinance);
    expect(auto.plan.remainingToFinance).toBe(off.plan.remainingToFinance - 1_919_871);
  });
  it('is not added when only evaluated, nor when the plan has not reached its term', () => {
    expect(
      computeSimulation(pelSim({ pelPlanTermReached: false, selectedAids: ['pel_loan'] }), '2026-12-11', {})
        .plan.remainingToFinance,
    ).toBe(computeSimulation(pelSim({ selectedAids: [] }), '2026-12-11', {}).plan.remainingToFinance);
  });
});

describe('works loan instalment without a bank loan', () => {
  it('is exposed at the top level even when no row exists (no loan to compare)', () => {
    const c = computeSimulation(
      sim({
        acquisition: 'existing',
        communeInsee: undefined,
        worksCents: 1_500_000,
        loans: [],
        privateEmployer10Plus: true,
        alWorksEligible: true,
        selectedAids: ['al_pret_travaux'],
      }),
      '2026-12-11',
      {},
    );
    expect(c.rows).toHaveLength(0);
    expect(c.postWorksMonthly).toBe(8_979);
    const off = computeSimulation(
      sim({ acquisition: 'existing', communeInsee: undefined, worksCents: 1_500_000, loans: [] }),
      '2026-12-11',
      {},
    );
    expect(off.postWorksMonthly).toBe(0);
  });
});

describe('financing costs in the plan', () => {
  const bank = {
    id: '22222222-2222-4222-8222-222222222222',
    kind: 'bank',
    amountMode: 'remaining',
    years: 20,
    annualRatePercent: 3.5,
    insuranceRatePercent: 0,
  } as const;
  const fSim = (over: Partial<SimulationInput> = {}) =>
    sim({
      communeInsee: undefined,
      acquisition: 'existing',
      priceCents: 25_000_000,
      worksCents: 0,
      contributionCents: 3_000_000,
      loans: [bank],
      comparedYears: [20],
      ...over,
    });
  const run = (o: Partial<SimulationInput> = {}) => computeSimulation(fSim(o), '2026-12-11', {});

  it('without any cost entered: no financing costs and the plan is unchanged', () => {
    const c = run();
    expect(c.financingCosts.total).toBe(0);
    expect(c.plan.projectCost).toBe(25_000_000);
    expect(c.plan.financingNeed).toBe(22_000_000); // project cost - 30 000 € contribution
    expect(c.plan.remainingToFinance).toBe(22_000_000);
  });
  it('caution 0,6 % solves the fixed point: g = 0,6 % x (220 000 + g) = 1 327,97 € (hand check in Python Decimal)', () => {
    const c = run({ guaranteeKind: 'caution' });
    expect(c.financingCosts.guarantee.amount).toBe(132_797);
    expect(c.financingCosts.guarantee.base).toBe(22_132_797);
    expect(c.plan.financingNeed).toBe(22_132_797);
    expect(c.plan.remainingToFinance).toBe(22_132_797);
    expect(c.plan.projectCost).toBe(25_132_797); // every fixed fee, guarantee included, is part of the project cost
    expect(c.financingCosts.guarantee.confidence).toBe('secondary');
    // consistency: guarantee = 0,6 % of the capital it is computed on
    expect(
      Math.abs(c.financingCosts.guarantee.amount - c.financingCosts.guarantee.base * 0.006),
    ).toBeLessThanOrEqual(1);
  });
  it('with application (1 500 €) and brokerage (2 000 €): the guarantee rises to 1 349,09 € (fixed point 134 909 cents)', () => {
    const c = run({ guaranteeKind: 'caution', applicationFeeCents: 150_000, brokerFeeCents: 200_000 });
    expect(c.financingCosts.guarantee.amount).toBe(134_909);
    expect(c.financingCosts.total).toBe(134_909 + 150_000 + 200_000);
    expect(c.plan.remainingToFinance).toBe(22_484_909);
  });
  it('a manual guarantee amount replaces the estimate and is not multiplied by the capital', () => {
    const c = run({ guaranteeKind: 'hypotheque', guaranteeOverrideCents: 250_000 });
    expect(c.financingCosts.guarantee.amount).toBe(250_000);
    expect(c.financingCosts.guarantee.manual).toBe(true);
    expect(c.plan.remainingToFinance).toBe(22_250_000);
  });
  it('the guarantee is computed on bank loans only (a PTZ-kind fixed loan is not guaranteed)', () => {
    const ptz = {
      id: '33333333-3333-4333-8333-333333333333',
      kind: 'ptz',
      amountMode: 'fixed',
      amountCents: 5_000_000,
      years: 20,
      annualRatePercent: 0,
    } as const;
    const c = run({ guaranteeKind: 'ppd', loans: [bank, ptz] });
    expect(c.financingCosts.guarantee.base).toBe(c.plan.remainingToFinance); // 0,5 % x bank capital only
  });
  it('"à confirmer" before the rule date: rate null, nothing invented', () => {
    const c = computeSimulation(fSim({ guaranteeKind: 'caution' }), '2026-12-10', {});
    expect(c.financingCosts.guarantee.ratePercent).toBeNull();
    expect(c.financingCosts.guarantee.amount).toBe(0);
  });
  it('TAEG includes the guarantee and the application fee but not the brokerage (Python Decimal: 3,5567 % -> 3,7058 %)', () => {
    const without = run({ guaranteeKind: 'none' }).rows[0]!.taegPercent!;
    const withFees = run({ guaranteeKind: 'caution', applicationFeeCents: 150_000, brokerFeeCents: 200_000 })
      .rows[0]!.taegPercent!;
    expect(without).toBeCloseTo(3.5567, 3);
    expect(withFees).toBeCloseTo(3.7058, 3);
    const brokerOnly = run({ brokerFeeCents: 200_000 }).rows[0]!.taegPercent!;
    expect(brokerOnly).toBeCloseTo(without, 2); // brokerage alone barely moves it (only through the larger loan)
  });
});

describe('credit cost and uncovered need', () => {
  const bank = {
    id: '22222222-2222-4222-8222-222222222222',
    kind: 'bank',
    amountMode: 'remaining',
    years: 20,
    annualRatePercent: 3.5,
    insuranceRatePercent: 0,
  } as const;
  const base = (over: Partial<SimulationInput> = {}) =>
    sim({
      communeInsee: undefined,
      acquisition: 'existing',
      priceCents: 25_000_000,
      worksCents: 0,
      contributionCents: 3_000_000,
      loans: [bank],
      comparedYears: [20],
      ...over,
    });

  it('credit cost = interest + insurance + guarantee + application fee; brokerage stays apart (SPEC 5.1)', () => {
    const c = computeSimulation(
      base({ guaranteeKind: 'caution', applicationFeeCents: 150_000, brokerFeeCents: 200_000 }),
      '2026-12-11',
      {},
    );
    const r = c.rows[0]!;
    expect(c.financingCosts.guarantee.amount).toBe(134_909);
    expect(r.creditCost).toBe(r.totalInterest + r.totalInsurance + 134_909 + 150_000);
    const none = computeSimulation(base(), '2026-12-11', {}).rows[0]!;
    expect(none.creditCost).toBe(none.totalInterest + none.totalInsurance);
  });
  it('flags a remaining need that no "remaining" loan covers (manual guarantee with only a fixed loan)', () => {
    const fixed = {
      id: '33333333-3333-4333-8333-333333333333',
      kind: 'ptz',
      amountMode: 'fixed',
      amountCents: 5_000_000,
      years: 20,
      annualRatePercent: 0,
    } as const;
    const c = computeSimulation(base({ loans: [fixed], guaranteeOverrideCents: 250_000 }), '2026-12-11', {});
    expect(c.plan.remainingToFinance).toBe(17_250_000);
    expect(c.uncoveredNeed).toBe(17_250_000);
    expect(computeSimulation(base(), '2026-12-11', {}).uncoveredNeed).toBe(0);
  });
  it('warns about a guarantee charged on a surplus', () => {
    const loan = (id: string, over: object) =>
      ({
        id,
        kind: 'bank',
        amountMode: 'remaining',
        years: 20,
        annualRatePercent: 3,
        ...over,
      }) as const;
    const oversized = computeSimulation(
      base({
        guaranteeKind: 'caution',
        loans: [
          loan('66666666-6666-4666-8666-666666666666', { amountMode: 'fixed', amountCents: 90_000_000 }),
        ],
      }),
      '2026-12-11',
      {},
    );
    expect(oversized.plan.surplus).toBeGreaterThan(0);
    expect(oversized.warnings).toContain('guarantee_on_surplus');
    expect(computeSimulation(base(), '2026-12-11', {}).warnings).toEqual([]);
  });
  it('raises a usury alert on the bank loan rate, brokerage included, only inside an encoded quarter', () => {
    const bank = (rate: number) => [
      {
        id: '77777777-7777-4777-8777-777777777777',
        kind: 'bank' as const,
        amountMode: 'remaining' as const,
        years: 20,
        annualRatePercent: rate,
      },
    ];
    const usury = (over: Partial<SimulationInput>, date = '2026-12-11') =>
      computeSimulation(sim({ comparedYears: [20], ...over }), date).rows[0]!;
    // Reference values recomputed independently (Python Decimal): principal 240 339,95 €, 240 months, no insurance.
    const calm = usury({ loans: bank(5.2) });
    expect(calm.usuryRatePercent!).toBeCloseTo(5.3257, 3);
    expect(calm.alerts.some((a) => a.code === 'usury')).toBe(false);
    // Brokerage of 3 000 € is financed (principal 243 339,95 €) and counts as a cost: 5.4829 %, above 5.40 %.
    const withBroker = usury({ loans: bank(5.2), brokerFeeCents: 300_000 });
    expect(withBroker.usuryRatePercent!).toBeCloseTo(5.4829, 3);
    expect(withBroker.alerts).toContainEqual({
      code: 'usury',
      value: withBroker.usuryRatePercent,
      limit: 5.4,
    });
    expect(withBroker.taegPercent).toBe(calm.taegPercent); // the displayed APR still excludes brokerage
    const high = usury({ loans: bank(5.4) });
    expect(high.usuryRatePercent!).toBeCloseTo(5.5357, 3);
    expect(high.alerts).toContainEqual({ code: 'usury', value: high.usuryRatePercent, limit: 5.4 });
    // Quarter not encoded: no alert and no limit invented.
    expect(usury({ loans: bank(7) }, '2027-01-15').alerts.some((a) => a.code === 'usury')).toBe(false);
    // No bank loan (state-aided only): nothing to compare.
    expect(
      usury({
        loans: [{ ...bank(0)[0]!, kind: 'ptz' as const, annualRatePercent: 9 }],
      }).usuryRatePercent,
    ).toBeNull();
  });
  it('hides the estimated rate when a manual guarantee amount is given', () => {
    const c = computeSimulation(
      base({ guaranteeKind: 'caution', guaranteeOverrideCents: 250_000 }),
      '2026-12-11',
      {},
    );
    expect(c.financingCosts.guarantee.ratePercent).toBeNull();
    expect(c.financingCosts.guarantee.manual).toBe(true);
  });
});

describe('several loans on "remaining to finance" and a desired monthly payment', () => {
  const L = (id: string, years: number, rate: number) =>
    ({
      id,
      kind: 'bank',
      amountMode: 'remaining',
      years,
      annualRatePercent: rate,
      insuranceRatePercent: 0.3,
    }) as const;
  const two = [
    L('22222222-2222-4222-8222-222222222222', 10, 3),
    L('33333333-3333-4333-8333-333333333333', 25, 4),
  ];
  const run = (over: Partial<SimulationInput>) =>
    computeSimulation(sim({ loans: two, selectedAids: [], comparedYears: [25], ...over }), '2026-12-11');
  // Reference: Python Decimal, half-up per instalment, insurance 0,3 % of the initial capital.
  it('splits the amount so the monthly payment hits an amount target (1 600 €: 613,92 + 986,07)', () => {
    const c = run({ targetMonthly: { kind: 'euros', cents: 160_000 } });
    const r = c.rows[0]!;
    expect(r.loans.map((l) => [l.principal, l.years, l.monthly])).toEqual([
      [6_197_424, 10, 61_392],
      [17_836_571, 25, 98_607],
    ]);
    expect(r.peakMonthlyWithInsurance).toBe(159_999);
    expect(r.monthlyWithInsurance).toBe(159_999);
    expect(c.warnings).toEqual([]);
  });
  it('reads a ratio target against the net income (30 % of 5 000 € = 1 500 €)', () => {
    const r = run({ netMonthlyIncomeCents: 500_000, targetMonthly: { kind: 'ratio', percent: 30 } }).rows[0]!;
    expect(r.loans.map((l) => l.principal)).toEqual([3_913_348, 20_120_647]);
    expect(r.peakMonthlyWithInsurance).toBe(150_000);
    expect(r.debtRatioPercent).toBe(30);
  });
  it('subtracts the existing debt from a ratio target', () => {
    const r = run({
      netMonthlyIncomeCents: 500_000,
      existingMonthlyDebtCents: 10_000,
      targetMonthly: { kind: 'ratio', percent: 30 },
    }).rows[0]!;
    expect(r.peakMonthlyWithInsurance).toBeGreaterThan(139_900);
    expect(r.peakMonthlyWithInsurance).toBeLessThanOrEqual(140_000);
    expect(r.debtRatioPercent).toBe(30);
  });
  it('never exceeds the maximum debt ratio: a 40 % target is capped at 35 % (1 750 €)', () => {
    const c = run({ netMonthlyIncomeCents: 500_000, targetMonthly: { kind: 'ratio', percent: 40 } });
    const r = c.rows[0]!;
    expect(r.loans.map((l) => l.principal)).toEqual([9_623_881, 14_410_114]);
    expect(r.peakMonthlyWithInsurance).toBe(175_000);
    expect(r.debtRatioPercent).toBe(35);
    expect(r.alerts.some((a) => a.code === 'debt_ratio')).toBe(false);
    expect(c.warnings).toContain('target_capped');
    // An amount target is capped the same way.
    const euros = run({ netMonthlyIncomeCents: 500_000, targetMonthly: { kind: 'euros', cents: 300_000 } });
    expect(euros.rows[0]!.peakMonthlyWithInsurance).toBe(175_000);
    expect(euros.warnings).toContain('target_capped');
  });
  it('takes the closest split when the target is out of reach, and says so', () => {
    const low = run({ targetMonthly: { kind: 'euros', cents: 10_000 } });
    expect(low.rows[0]!.loans.map((l) => [l.years, l.principal])).toEqual([[25, 24_033_995]]);
    expect(low.warnings).toContain('target_unreachable');
    const high = run({ targetMonthly: { kind: 'euros', cents: 900_000 } });
    expect(high.rows[0]!.loans.map((l) => [l.years, l.principal])).toEqual([[10, 24_033_995]]);
    expect(high.warnings).toContain('target_above_need');
  });
  it('accounts for the guarantee, which grows the amount to share (caution 0,6 % + 2 000 € of brokerage)', () => {
    const c = run({
      guaranteeKind: 'caution',
      brokerFeeCents: 200_000,
      targetMonthly: { kind: 'euros', cents: 160_000 },
    });
    expect(c.plan.remainingToFinance).toBe(24_380_277);
    expect(c.financingCosts.guarantee.amount).toBe(146_282);
    expect(c.rows[0]!.loans.map((l) => l.principal)).toEqual([5_760_120, 18_620_157]);
    expect(c.rows[0]!.peakMonthlyWithInsurance).toBe(159_999);
  });
  it('never goes above a reachable target: the peak is at most one cent under it (swept over many targets)', () => {
    for (let t = 140_000; t <= 175_000; t += 3_911) {
      const c = run({ targetMonthly: { kind: 'euros', cents: t } });
      const peak = c.rows[0]!.peakMonthlyWithInsurance;
      if (c.warnings.includes('target_unreachable')) continue;
      expect(peak).toBeLessThanOrEqual(t);
      expect(t - peak).toBeLessThanOrEqual(1);
    }
  }, 20_000);
  it('shows the payments dropping when the short loan ends (timeline by year)', () => {
    const r = run({ targetMonthly: { kind: 'euros', cents: 160_000 } }).rows[0]!;
    expect(r.timeline).toHaveLength(25);
    expect(r.timeline[0]!.reduce((a, b) => a + b, 0)).toBe(159_999);
    expect(r.timeline[9]!.reduce((a, b) => a + b, 0)).toBe(159_999); // year 10: both still running
    expect(r.timeline[10]).toEqual([0, 98_607]); // year 11: only the 25-year loan is left
    expect(r.timeline[24]).toEqual([0, 98_607]);
  });
  it('keeps the exact monthly payment when fixed loans and a PEL come on top (1 707,00 € with insurance)', () => {
    const pelSim = {
      pelOpenedOn: '2026-03-01',
      pelRightsCents: 200_000,
      pelYears: 15,
      pelPlanTermReached: true,
      comparedYears: [20],
      selectedAids: ['pel_loan'],
      priceCents: 30_000_000,
      communeInsee: undefined,
      loans: [
        { ...L('55555555-5555-4555-8555-555555555555', 15, 3), amountMode: 'fixed', amountCents: 5_000_000 },
        L('66666666-6666-4666-8666-666666666666', 20, 3.5),
      ],
    } as Partial<SimulationInput>;
    const r = run(pelSim).rows[0]!;
    expect(r.loans.map((l) => l.principal)).toEqual([5_000_000, 20_080_129, 1_919_871]); // aid loans come after the typed ones
    expect(r.monthlyWithInsurance).toBe(170_700); // 345,29 + 12,50 ; 134,44 ; 1 164,57 + 50,20
    expect(r.monthlyWithoutInsurance).toBe(164_430);
    expect(r.timeline[15]!.reduce((a, b) => a + b, 0)).toBe(121_477); // after 15 years only the 20-year loan: 1 164,57 + 50,20
  });
  it('does not add the PTZ or the PEL twice when the same kind of loan is typed by hand', () => {
    const base = {
      priceCents: 30_000_000,
      communeInsee: undefined,
      pelOpenedOn: '2026-03-01',
      pelRightsCents: 200_000,
      pelYears: 15,
      pelPlanTermReached: true,
    } as Partial<SimulationInput>;
    const auto = run({ ...base, selectedAids: undefined, loans: [two[0]!] });
    const manual = run({
      ...base,
      selectedAids: undefined,
      loans: [
        two[0]!,
        {
          id: '77777777-7777-4777-8777-777777777777',
          kind: 'pel',
          amountMode: 'fixed',
          amountCents: 1_500_000,
          years: 15,
          annualRatePercent: 3.2,
        },
      ],
    });
    expect(auto.rows[0]!.loans.filter((l) => l.kind === 'pel')).toHaveLength(1);
    expect(manual.rows[0]!.loans.filter((l) => l.kind === 'pel').map((l) => l.principal)).toEqual([
      1_500_000,
    ]);
  });
});

describe('financing the whole need: what does not fit under the payment limit', () => {
  const single = {
    id: '0b62d64d-4170-4f63-9de0-3a352e12a9ac',
    name: 'x',
    usage: 'primary',
    propertyType: 'apartment',
    acquisition: 'existing',
    priceCents: 30_000_000,
    worksCents: 0,
    contributionCents: 10_000_000,
    netMonthlyIncomeCents: 400_000,
    selectedAids: [],
    comparedYears: [10, 20, 27],
    loans: [
      {
        id: '791a6dcf-6dae-4128-8606-9b8f6cc39189',
        kind: 'bank',
        amountMode: 'remaining',
        years: 20,
        annualRatePercent: 4,
        insuranceRatePercent: 0.3,
      },
    ],
  } as unknown as SimulationInput;
  it('always finances 100 % of the need, and reports what a term cannot carry under 35 %', () => {
    const c = computeSimulation(single, '2026-12-11', {});
    expect(c.plan.remainingToFinance).toBe(20_000_000); // never reduced to respect a limit
    expect(c.paymentLimit).toEqual({ cents: 140_000, kind: 'max_ratio' });
    const [r10, r20, r27] = c.rows;
    // 200 000 € at 4 % + 0,3 % insurance: 10 y = 2 074,90 /m, 20 y = 1 261,96, 27 y = 1 060,42 (Python Decimal): only the 10-year term is over 1 400 €.
    expect(r10!.peakMonthlyWithInsurance).toBeGreaterThan(140_000);
    expect(r10!.shortfall).toBeGreaterThan(0);
    expect(r20!.shortfall).toBe(0);
    expect(r27!.shortfall).toBe(0);
    // the part that fits really fits: shortfall = amount x (1 - limit / peak)
    const fits = 20_000_000 - r10!.shortfall;
    expect(Math.abs(fits - (20_000_000 * 140_000) / r10!.peakMonthlyWithInsurance)).toBeLessThan(100);
  });
  it('uses the desired payment as the limit when there is one, and nothing without income or target', () => {
    const t = computeSimulation(
      { ...single, targetMonthly: { kind: 'euros', cents: 100_000 } },
      '2026-12-11',
      {},
    );
    expect(t.paymentLimit).toEqual({ cents: 100_000, kind: 'target' });
    expect(t.rows.find((r) => r.years === 27)!.shortfall).toBeGreaterThan(0); // 27 y costs more than 1 000 €
    const none = computeSimulation({ ...single, netMonthlyIncomeCents: undefined }, '2026-12-11', {});
    expect(none.paymentLimit).toBeNull();
    expect(none.rows.every((r) => r.shortfall === 0)).toBe(true);
  });
});

describe('loans sized as a share of the amount to borrow, and compared durations', () => {
  const S = (id: string, years: number, rate: number, pct: number) =>
    ({
      id,
      kind: 'bank',
      amountMode: 'share',
      sharePercent: pct,
      years,
      annualRatePercent: rate,
      insuranceRatePercent: 0.3,
    }) as const;
  const loans = [
    S('22222222-2222-4222-8222-222222222222', 10, 3, 5),
    S('33333333-3333-4333-8333-333333333333', 20, 3.5, 5),
    S('44444444-4444-4444-8444-444444444444', 25, 4, 90),
  ];
  const run = (over: Partial<SimulationInput> = {}) =>
    computeSimulation(
      sim({ loans: [...loans], selectedAids: [], comparedYears: [20, 25], ...over }),
      '2026-12-11',
    );
  // Python Decimal, half-up per instalment, insurance 0,3 % on the initial capital, 240 339,95 € to borrow.
  it('5 % over 10 years, 5 % over 20 years and 90 % over 25 years (13 875,50 € a month at the longest term)', () => {
    const c = run();
    const r25 = c.rows.find((r) => r.years === 25)!;
    expect(r25.loans.map((l) => [l.principal, l.years, l.monthly])).toEqual([
      [1_201_700, 10, 11_904],
      [1_201_700, 20, 7_269],
      [21_630_595, 25, 119_582],
    ]);
    expect(r25.peakMonthlyWithInsurance).toBe(138_755);
    expect(c.uncoveredNeed).toBe(0);
  });
  it('compares durations on the longest loan: 20 years instead of 25 for the 90 % part', () => {
    const c = run();
    expect(c.comparedLoanId).toBe('44444444-4444-4444-8444-444444444444');
    expect(c.rows.map((r) => r.years)).toEqual([20, 25]);
    const r20 = c.rows.find((r) => r.years === 20)!;
    expect(r20.peakMonthlyWithInsurance).toBe(155_658); // 119,04 + 72,69 + 1 364,85
    expect(r20.loans.map((l) => l.years)).toEqual([10, 20, 20]);
  });
  it('keeps the plan as entered as a row even when it is not a compared duration', () => {
    const c = run({ comparedYears: [10, 15] });
    expect(c.rows.map((r) => r.years)).toEqual([10, 15, 25]);
  });
  it('shares that do not add up to 100 % leave the rest uncovered, and more than 100 % is flagged and cut', () => {
    const less = run({ loans: [loans[0]!, loans[1]!] });
    expect(less.uncoveredNeed).toBe(24_033_995 - 2 * 1_201_700);
    const over = run({ loans: [loans[0]!, { ...loans[2]!, sharePercent: 100 }] });
    expect(over.warnings).toContain('shares_over_100');
    expect(over.rows[0]!.loans.reduce((a, l) => a + l.principal, 0)).toBe(24_033_995);
  });
  it('a "remaining" loan takes what the shares leave, and the target still splits several of them', () => {
    const rest = { ...S('55555555-5555-4555-8555-555555555555', 15, 3, 0), amountMode: 'remaining' } as const;
    const rest2 = {
      ...S('66666666-6666-4666-8666-666666666666', 25, 4, 0),
      amountMode: 'remaining',
    } as const;
    const c = run({
      loans: [loans[0]!, rest, rest2],
      comparedYears: [25],
      targetMonthly: { kind: 'euros', cents: 160_000 },
    });
    const r = c.rows.find((x) => x.years === 25)!;
    expect(r.loans.reduce((a, l) => a + l.principal, 0)).toBe(24_033_995);
    expect(r.peakMonthlyWithInsurance).toBeLessThanOrEqual(160_000);
    expect(160_000 - r.peakMonthlyWithInsurance).toBeLessThanOrEqual(1);
  });
});

describe('smoothing of deferred loans', () => {
  const bank = {
    id: '22222222-2222-4222-8222-222222222222',
    kind: 'bank',
    amountMode: 'remaining',
    years: 20,
    annualRatePercent: 3.5,
    insuranceRatePercent: 0.3,
  } as const;
  const ptz = {
    id: '33333333-3333-4333-8333-333333333333',
    kind: 'ptz',
    amountMode: 'fixed',
    amountCents: 4_000_000,
    years: 25,
    annualRatePercent: 0,
    deferral: { kind: 'total', months: 24 },
  } as const;
  const run = (smoothDeferral: boolean) =>
    computeSimulation(
      sim({
        loans: [bank, ptz],
        comparedYears: [20],
        netMonthlyIncomeCents: 500_000,
        targetMonthly: { kind: 'euros', cents: 140_000 },
        smoothDeferral,
        tolerancePercent: 0, // golden values below are for the exact limit
      }),
      '2026-12-11',
    );

  it('with the default tolerance the smoothed window sits at the tolerated payment', () => {
    const row = computeSimulation(
      sim({
        loans: [bank, ptz],
        comparedYears: [20],
        netMonthlyIncomeCents: 500_000,
        targetMonthly: { kind: 'euros', cents: 140_000 },
        smoothDeferral: true,
      }),
      '2026-12-11',
    ).rows[0]!;
    expect(row.monthlyWithInsurance).toBe(Math.floor(140_000 * (1 + DEFAULT_TOLERANCE_PERCENT / 100)));
  });
  it('keeps the whole payment at the desired amount during the deferral, then lowers the bank instalment', () => {
    const off = run(false).rows[0]!;
    const on = run(true);
    const row = on.rows[0]!;
    expect(on.smoothing).toEqual({ months: 24 });
    expect(run(false).smoothing).toBeNull();
    // Python Decimal reference: 200 339,95 € at 3,5 %, insurance 50,08 €/month; 1 349,92 € paid for 24 months, then
    // the annuity of the remaining balance over 216 months (1 132,74 + 50,08 = 1 182,82 €).
    expect(row.monthlyWithInsurance).toBe(140_000);
    expect(row.timeline[2]![0]).toBe(118_282); // third year, start: the PTZ is now repaid next to the bank loan
    expect(row.totalInterest).toBe(7_672_878);
    // Without smoothing: more interest, and a higher payment once the PTZ is repaid
    expect(off.totalInterest).toBe(7_851_393);
    expect(off.peakMonthlyWithInsurance).toBe(135_690);
    expect(row.peakMonthlyWithInsurance).toBe(140_000);
    expect(row.timeline[2]![0]! + row.timeline[2]![1]!).toBeLessThan(off.peakMonthlyWithInsurance);
  });
  it('does nothing without a deferred loan or without the option', () => {
    const noDeferral = computeSimulation(
      sim({
        loans: [bank, { ...ptz, deferral: undefined }],
        comparedYears: [20],
        targetMonthly: { kind: 'euros', cents: 140_000 },
        smoothDeferral: true,
      }),
      '2026-12-11',
    );
    expect(noDeferral.smoothing).toBeNull();
  });
});

describe('automatic PEL duration', () => {
  const bank = {
    id: '22222222-2222-4222-8222-222222222222',
    kind: 'bank',
    amountMode: 'remaining',
    years: 25,
    annualRatePercent: 4,
    insuranceRatePercent: 0.3,
  } as const;
  const base = () =>
    sim({
      acquisition: 'new',
      loans: [bank],
      comparedYears: [25],
      netMonthlyIncomeCents: 600_000,
      targetMonthly: { kind: 'ratio', percent: 35 },
      pelOpenedOn: '2012-02-16',
      pelRightsCents: 602_100,
      pelYears: 15,
      pelPlanTermReached: true,
      selectedAids: ['pel_loan'],
    });
  const score = (c: ReturnType<typeof computeSimulation>) =>
    c.rows.reduce<[number, number]>(
      (b, r) =>
        r.shortfall < b[0] || (r.shortfall === b[0] && r.creditCost < b[1]) ? [r.shortfall, r.creditCost] : b,
      [Infinity, Infinity],
    );
  it('picks the allowed duration with the best plan, never worse than any fixed duration', () => {
    const auto = computeSimulation({ ...base(), pelYearsAuto: true }, '2026-12-11');
    expect(auto.pelAuto).not.toBeNull();
    const chosen = auto.pelAuto!.years;
    expect(chosen).toBeGreaterThanOrEqual(2);
    expect(chosen).toBeLessThanOrEqual(15);
    const [s0, c0] = score(auto);
    for (let y = 2; y <= 15; y++) {
      const [s, c] = score(computeSimulation({ ...base(), pelYears: y }, '2026-12-11'));
      expect(s0 < s || (s0 === s && c0 <= c)).toBe(true);
    }
  });
  it('needs no typed duration when the automatic duration is on', () => {
    const noYears = { ...base(), pelYears: undefined };
    const off = computeSimulation(noYears, '2026-12-11');
    expect(off.aids.find((a) => a.id === 'pel_loan')!.eligible).toBeNull(); // duration missing: undecidable
    const auto = computeSimulation({ ...noYears, pelYearsAuto: true }, '2026-12-11');
    expect(auto.aids.find((a) => a.id === 'pel_loan')!.eligible).toBe(true);
    expect(auto.pelAuto).not.toBeNull();
  });
  it('does nothing when the PEL is not in the plan or the option is off', () => {
    expect(
      computeSimulation({ ...base(), pelYearsAuto: true, selectedAids: [] }, '2026-12-11').pelAuto,
    ).toBeNull();
    expect(computeSimulation(base(), '2026-12-11').pelAuto).toBeNull();
  });
});

describe('automatic Action Logement duration', () => {
  const bank = {
    id: '22222222-2222-4222-8222-222222222222',
    kind: 'bank',
    amountMode: 'remaining',
    years: 25,
    annualRatePercent: 4,
    insuranceRatePercent: 0.3,
  } as const;
  const base = () =>
    sim({
      acquisition: 'new',
      communeInsee: undefined,
      loans: [bank],
      comparedYears: [25],
      netMonthlyIncomeCents: 350_000,
      targetMonthly: { kind: 'ratio', percent: 35 },
      occupants: 2,
      referenceIncomeCents: 3_000_000,
      firstTimeBuyer: true,
      noPropertyLast10Years: true,
      privateEmployer10Plus: true,
      selectedAids: ['al_pret_accession'],
    });
  const run = (o: object) => computeSimulation({ ...base(), ...o }, '2026-12-11', { zone: 'B1' });
  const score = (c: ReturnType<typeof computeSimulation>) =>
    c.rows.reduce<[number, number]>(
      (b, r) =>
        r.shortfall < b[0] || (r.shortfall === b[0] && r.creditCost < b[1]) ? [r.shortfall, r.creditCost] : b,
      [Infinity, Infinity],
    );
  it('the typed duration is used (up to 25 years) and the amount does not change with it', () => {
    const long = run({});
    const short = run({ alYears: 10 });
    expect(long.aids.find((a) => a.id === 'al_pret_accession')!.eligible).toBe(true);
    expect(short.rows[0]!.loans.find((l) => l.kind === 'action_logement')!.years).toBe(10);
    expect(long.rows[0]!.loans.find((l) => l.kind === 'action_logement')!.years).toBe(25);
    expect(short.aids.find((a) => a.id === 'al_pret_accession')!.amount).toBe(
      long.aids.find((a) => a.id === 'al_pret_accession')!.amount,
    );
  });
  it('the automatic duration is never worse than any fixed duration', () => {
    const auto = run({ alYearsAuto: true });
    expect(auto.alAuto).not.toBeNull();
    const [s0, c0] = score(auto);
    for (let y = 1; y <= 25; y++) {
      const [s, c] = score(run({ alYears: y }));
      expect(s0 < s || (s0 === s && c0 <= c)).toBe(true);
    }
  });
});

describe('exploration of the sub-simulations of each compared duration (ADR-025)', () => {
  const L = (id: string, years: number, rate: number) => ({
    id,
    kind: 'bank' as const,
    amountMode: 'remaining' as const,
    years,
    annualRatePercent: rate,
    insuranceRatePercent: 0.3,
  });
  const build = () =>
    sim({
      id: '44444444-4444-4444-8444-444444444444',
      communeInsee: '78464',
      acquisition: 'build',
      propertyType: 'apartment',
      priceCents: 35_000_000,
      worksCents: 0,
      contributionCents: 10_000_000,
      netMonthlyIncomeCents: 400_000,
      firstTimeBuyer: true,
      privateEmployer10Plus: true,
      noPropertyLast10Years: true,
      occupants: 2,
      referenceIncomeCents: 3_109_600,
      applicationFeeCents: 200_000,
      brokerFeeCents: 300_000,
      pelOpenedOn: '2012-02-16',
      pelRightsCents: 602_100,
      pelYears: 15,
      pelPlanTermReached: true,
      targetMonthly: { kind: 'ratio', percent: 35 },
      comparedYears: [15, 20, 25],
      loans: [
        L('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 20, 4.05),
        L('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 25, 4.05),
      ],
    });
  const ctx = { zone: 'B2' as const };
  const date = '2026-12-12';
  const score = (r: { shortfall: number; creditCost: number }) => [r.shortfall, r.creditCost];
  it('every duration is at least as good as with all the aids, or with none of them', () => {
    const auto = computeSimulation(build(), date, ctx);
    const all = computeSimulation(
      { ...build(), selectedAids: ['ptz', 'al_pret_accession', 'pel_loan'] },
      date,
      ctx,
    );
    const none = computeSimulation({ ...build(), selectedAids: [] }, date, ctx);
    for (const r of auto.rows) {
      for (const other of [all, none]) {
        const o = other.rows.find((x) => x.years === r.years);
        if (!o) continue;
        const [a, b] = [score(r), score(o)];
        expect(a[0]! < b[0]! || (a[0] === b[0] && a[1]! <= b[1]!)).toBe(true);
      }
    }
  });
  it('keeps at most three distinct options per duration, best first, and the table row is the best one', () => {
    const c = computeSimulation(build(), date, ctx);
    for (const r of c.rows) {
      const opts = c.options[r.years]!;
      expect(opts.length).toBeGreaterThanOrEqual(1);
      expect(opts.length).toBeLessThanOrEqual(3);
      expect(opts[0]!.row).toBe(r);
      expect(r.aids).toEqual(opts[0]!.aids);
      for (let i = 1; i < opts.length; i++) {
        const [a, b] = [opts[i - 1]!.row, opts[i]!.row];
        expect(a.shortfall === 0 && a.alerts.length === 0 ? 0 : 1).toBeLessThanOrEqual(
          b.shortfall === 0 && b.alerts.length === 0 ? 0 : 1,
        );
      }
      expect(
        new Set(opts.map((o) => JSON.stringify([o.row.loans.map((l) => [l.id, l.principal]), o.aids]))).size,
      ).toBe(opts.length);
    }
  });
  it('an option can be recomputed as it is: same row', () => {
    const c = computeSimulation(build(), date, ctx);
    const y = c.rows[c.rows.length - 1]!.years;
    for (const o of c.options[y]!) {
      const v = variantOf(o, y);
      const d = computeSimulation(o.sim, date, v ? { ...ctx, variant: v } : ctx);
      const row = d.rows.find((r) => r.years === y)!;
      expect(row.creditCost).toBe(o.row.creditCost);
      expect(row.peakMonthlyWithInsurance).toBe(o.row.peakMonthlyWithInsurance);
      expect(row.aids).toEqual(o.aids);
    }
  });
  it('an explicit list of aids is computed as it is', () => {
    const manual = computeSimulation({ ...build(), selectedAids: ['ptz'] }, date, ctx);
    expect(manual.rows.every((r) => r.aids.length === 1 && r.aids[0] === 'ptz')).toBe(true);
  });
  it('without smoothing a deferred loan stays an option within a 1.5 % tolerance; with smoothing there is none', () => {
    const withPtz = { ...build(), selectedAids: ['ptz'] };
    const plain = computeSimulation({ ...withPtz, smoothDeferral: false }, date, ctx);
    const limit = plain.paymentLimit!.cents;
    for (const r of plain.rows)
      if (r.shortfall === 0)
        expect(r.peakMonthlyWithInsurance + r.postWorksMonthly).toBeLessThanOrEqual(
          Math.floor(limit * (1 + DEFAULT_TOLERANCE_PERCENT / 100)),
        );
    // The tolerance is real: some plan sits above the limit itself yet is not flagged.
    const smooth = computeSimulation({ ...withPtz, smoothDeferral: true }, date, ctx);
    for (const r of smooth.rows)
      if (r.shortfall === 0)
        expect(r.peakMonthlyWithInsurance + r.postWorksMonthly).toBeLessThanOrEqual(limit);
  });
  it('the tolerance is a setting: more tolerance never makes a duration worse, and is capped at 3 %', () => {
    const base = { ...build(), selectedAids: ['ptz'], smoothDeferral: false };
    const at = (p: number) => computeSimulation({ ...base, tolerancePercent: p }, date, ctx);
    const [strict, loose, over] = [at(0), at(3), at(10)];
    for (const r of loose.rows) {
      const s0 = strict.rows.find((x) => x.years === r.years)!;
      expect(r.shortfall).toBeLessThanOrEqual(s0.shortfall);
    }
    expect(JSON.stringify(over.rows)).toBe(JSON.stringify(loose.rows));
  });
});

describe('deferral of the standard loans (ADR-027)', () => {
  const base = (over: Partial<SimulationInput> = {}) =>
    sim({
      comparedYears: [20],
      netMonthlyIncomeCents: 400_000,
      targetMonthly: { kind: 'euros', cents: 140_000 },
      tolerancePercent: 0,
      ...over,
    });
  const run = (over: Partial<SimulationInput> = {}) => computeSimulation(base(over), '2026-12-11').rows[0]!;

  it('pays interest and insurance during a partial deferral, then a higher annuity over the remaining months', () => {
    const plain = run();
    const r = run({ bankDeferral: { kind: 'partial', months: 12 } });
    const loan = r.loans[0]!;
    const a = amortize({
      principal: loan.principal,
      months: 240,
      annualRatePercent: 3.5,
      insuranceRatePercent: 0.3,
      deferral: { kind: 'partial', months: 12 },
    });
    expect(r.deferralWindow!.monthly).toBe(a.schedule[0]!.payment + a.schedule[0]!.insurance);
    expect(r.deferralWindow!.monthly).toBeLessThan(r.peakMonthlyWithInsurance);
    expect(r.totalInterest).toBeGreaterThan(plain.totalInterest);
    expect(plain.deferralWindow).toBeNull();
  });

  it('a total deferral pays the insurance only and capitalises the interest', () => {
    const r = run({ bankDeferral: { kind: 'total', months: 12 } });
    const loan = r.loans[0]!;
    const a = amortize({
      principal: loan.principal,
      months: 240,
      annualRatePercent: 3.5,
      insuranceRatePercent: 0.3,
      deferral: { kind: 'total', months: 12 },
    });
    expect(r.deferralWindow!.monthly).toBe(a.schedule[0]!.insurance);
    expect(a.schedule[12]!.balance).toBeLessThan(a.schedule[11]!.balance);
  });

  it('counts the current charges next to the deferred payments, or leaves them out on request', () => {
    const d = { kind: 'partial', months: 12, currentChargesCents: 100_000 } as const;
    const counted = run({ bankDeferral: d });
    const w = counted.deferralWindow!;
    expect(w.charges).toBe(100_000);
    expect(w.ratioPercent).toBe(
      debtRatioPercent({
        newMonthlyPayments: cents(w.monthly + 100_000),
        existingMonthlyDebt: cents(0),
        netMonthlyIncome: cents(400_000),
      }),
    );
    const left = run({ bankDeferral: { ...d, countCharges: false } });
    expect(left.deferralWindow!.charges).toBe(0);
    expect(left.deferralWindow!.ratioPercent!).toBeLessThan(w.ratioPercent!);
  });

  it('flags a window above the maximum debt ratio, and keeps the plan out of the viable ones', () => {
    const r = run({ bankDeferral: { kind: 'partial', months: 12, currentChargesCents: 900_000 } });
    expect(r.alerts.some((a) => a.code === 'deferral_ratio')).toBe(true);
    expect(r.shortfall).toBeGreaterThan(0);
  });

  it('with smoothing, what the window leaves under the limit repays the deferred loans early', () => {
    const d = { kind: 'partial', months: 12, currentChargesCents: 50_000 } as const;
    const off = run({ bankDeferral: d, smoothDeferral: false });
    const on = run({ bankDeferral: d, smoothDeferral: true });
    expect(off.deferralWindow!.injected).toBe(0);
    expect(on.deferralWindow!.injected).toBeGreaterThan(0);
    expect(on.deferralWindow!.monthly + 50_000).toBeLessThanOrEqual(140_000);
    expect(on.totalInterest).toBeLessThan(off.totalInterest);
  });
});

describe('automatic deferral of the standard loans (ADR-028)', () => {
  const input = (bd: SimulationInput['bankDeferral']): SimulationInput =>
    sim({
      comparedYears: [20, 25],
      netMonthlyIncomeCents: 400_000,
      targetMonthly: { kind: 'euros', cents: 140_000 },
      tolerancePercent: 0,
      bankDeferral: bd,
    });
  const charges = { delayMonths: 12, currentChargesCents: 60_000 };

  it('chooses the deferral itself: never worse than a partial or a total one imposed', () => {
    const auto = computeSimulation(input(charges), '2026-12-11');
    for (const kind of ['partial', 'total'] as const) {
      const fixed = computeSimulation(input({ ...charges, kind, months: 12 }), '2026-12-11');
      for (const r of auto.rows) {
        const f = fixed.rows.find((x) => x.years === r.years)!;
        expect(compareRows(r, f)).toBeLessThanOrEqual(0);
      }
    }
  });

  it('every option carries the deferral it was computed with, so the page can recompute it', () => {
    const auto = computeSimulation(input(charges), '2026-12-11');
    for (const opts of Object.values(auto.options))
      for (const o of opts) {
        const again = computeSimulation(
          o.sim,
          '2026-12-11',
          variantOf(o, o.row.years) ? { variant: variantOf(o, o.row.years)! } : {},
        );
        const row = again.rows.find((x) => x.years === o.row.years)!;
        expect(row.creditCost).toBe(o.row.creditCost);
        expect(row.deferralWindow?.months).toBe(12);
      }
  });

  it('charges are paid during the months before the move-in even when no deferral is wanted', () => {
    const c = computeSimulation(input({ delayMonths: 6, currentChargesCents: 80_000 }), '2026-12-11');
    for (const r of c.rows) expect(r.deferralWindow?.charges).toBe(80_000);
  });
});
