import { cents, D, toCents, type Cents } from '../engine/cents';
import notary from './data/notary_emoluments_sale.json';
import dmto from './data/dmto_ancien.json';
import tpf from './data/tpf_neuf_vefa.json';
import { getRuleVersion, RuleFileSchema, type RuleFile } from './schema';

const NOTARY: RuleFile = RuleFileSchema.parse(notary);
const DMTO: RuleFile = RuleFileSchema.parse(dmto);
const TPF: RuleFile = RuleFileSchema.parse(tpf);

interface Band {
  upToCents: number | null;
  ratePercent: string;
}

/** Département code from an INSEE commune code (2A/2B, 97x use 3 characters). */
export function departmentOf(insee: string): string {
  return insee.startsWith('97') ? insee.slice(0, 3) : insee.slice(0, 2);
}

export interface FeesInput {
  priceCents: Cents;
  insee: string;
  firstTimeBuyer: boolean;
  /** ISO reference date (parameter, never `Date.now()` here). */
  date: string;
}
export interface FeesResult {
  emolumentsHt: Cents;
  vat: Cents;
  csi: Cents;
  dmto: Cents;
  /** Simulator flat rate (formalities + disbursements): secondary, not regulatory. */
  formalities: Cents;
  total: Cents;
  /** True when some components are not modelled (new build: notary emoluments): the total is then a lower bound. */
  partial: boolean;
  confidence: 'official' | 'secondary' | 'unverified';
  warnings: string[];
  sources: { title: string; url: string }[];
}

/** Acquisition costs for an existing dwelling. Returns null when a rule is not in force on `date` ("à confirmer"). */
export function existingDwellingFees(i: FeesInput): FeesResult | null {
  const n = getRuleVersion(NOTARY, i.date);
  const d = getRuleVersion(DMTO, i.date);
  if (!n || !d) return null;
  const np = n.parameters as {
    bands: Band[];
    vatPercent: string;
    csiPercent: string;
    csiMinCents: number;
    formalitiesCents: number;
  };
  const dp = d.parameters as {
    defaultDepartmentRatePercent: string;
    departmentRatesPercent: Record<string, string>;
    firstTimeBuyerCapPercent: string;
    communalRatePercent: string;
    assessmentFeePercentOfDepartmental: string;
    specialRegimeDepartments: string[];
  };

  // Notary emoluments: progressive bands on the price, rounded once to the cent.
  let ht = new D(0);
  let lower = 0;
  for (const b of np.bands) {
    const upper = b.upToCents ?? Infinity;
    if (i.priceCents > lower)
      ht = ht.plus(new D(Math.min(i.priceCents, upper) - lower).mul(b.ratePercent).div(100));
    lower = upper;
  }
  const emolumentsHt = toCents(ht);
  const vat = toCents(new D(emolumentsHt).mul(np.vatPercent).div(100));
  const csi = cents(Math.max(np.csiMinCents, toCents(new D(i.priceCents).mul(np.csiPercent).div(100))));

  // Transfer duties: departmental rate (+ assessment fee on it) + communal rate.
  const dep = departmentOf(i.insee);
  let dept = new D(dp.departmentRatesPercent[dep] ?? dp.defaultDepartmentRatePercent);
  if (i.firstTimeBuyer && dept.gt(dp.firstTimeBuyerCapPercent)) dept = new D(dp.firstTimeBuyerCapPercent);
  const global = dept
    .mul(new D(1).plus(new D(dp.assessmentFeePercentOfDepartmental).div(100)))
    .plus(dp.communalRatePercent);
  const dmtoAmount = toCents(new D(i.priceCents).mul(global).div(100));

  const formalities = cents(np.formalitiesCents);
  const warnings: string[] = [];
  if (dp.specialRegimeDepartments.includes(dep)) warnings.push(`special_regime:${dep}`);
  warnings.push('formalities_flat_rate');
  return {
    emolumentsHt,
    vat,
    csi,
    dmto: dmtoAmount,
    formalities,
    partial: false,
    total: cents(emolumentsHt + vat + csi + dmtoAmount + formalities),
    confidence: dp.specialRegimeDepartments.includes(dep)
      ? 'unverified'
      : n.confidence === 'official' && d.confidence === 'official'
        ? 'official'
        : 'secondary',
    warnings,
    sources: [...n.sources, ...d.sources].map(({ title, url }) => ({ title, url })),
  };
}

export interface NewDwellingFeesInput {
  priceCents: Cents;
  date: string;
}

/**
 * Acquisition costs for a new dwelling / VEFA (price entered VAT included). PARTIAL: only the reduced land registration
 * tax and the CSI are modelled; emoluments and flat formalities are not (rule not read at the source).
 */
export function newDwellingFees(i: NewDwellingFeesInput): FeesResult | null {
  const v = getRuleVersion(TPF, i.date);
  if (!v) return null;
  const p = v.parameters as {
    tpfPercent: string;
    vatPercent: string;
    csiPercent: string;
    csiMinCents: number;
  };
  const priceHt = new D(i.priceCents).div(new D(1).plus(new D(p.vatPercent).div(100)));
  const duties = toCents(priceHt.mul(p.tpfPercent).div(100));
  const csi = cents(Math.max(p.csiMinCents, toCents(new D(i.priceCents).mul(p.csiPercent).div(100))));
  return {
    emolumentsHt: cents(0),
    vat: cents(0),
    csi,
    dmto: duties,
    formalities: cents(0),
    total: cents(duties + csi),
    partial: true,
    confidence: 'unverified',
    warnings: ['emoluments_not_modelled', 'csi_base_unsettled'],
    sources: v.sources.map(({ title, url }) => ({ title, url })),
  };
}
