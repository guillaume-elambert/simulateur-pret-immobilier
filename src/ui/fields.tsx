import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { financingHints } from '../rules/financingCosts';
import { hcsfLimits } from '../rules/hcsf';
import { averageRate, defaultInsuranceRate } from '../rules/loanDefaults';
import { resolveTarget } from '../engine/target';
import { DEFAULT_TOLERANCE_PERCENT, MAX_TOLERANCE_PERCENT } from '../engine/compute';
import type { SharedDefaults } from '../domain/defaults';
import {
  customYearOf,
  DEFAULT_COMPARED_YEARS,
  DEFAULT_CUSTOM_YEAR,
  MAX_YEAR,
  PRESET_YEARS,
  withCustomYear,
  type SimulationInput,
} from '../domain/simulation';
import { formatEuros } from './money';
import {
  AutoToggle,
  Button,
  Card,
  MoneyField,
  NumberField,
  SelectField,
  TextField,
  ToggleGroup,
  TriState,
  Hint,
  RangeField,
  Switch,
  CustomYearInput,
} from './kit';
import { alMaxYears } from '../rules/actionLogement';
import { pelYearsRange } from '../rules/pel';

/**
 * Field groups shared by the editor (one simulation) and the home page (common values): both edit the same
 * inputs, so they render the same controls from a partial set of values.
 */
type Values = Partial<Omit<SimulationInput, 'loans'>> & { loans?: SimulationInput['loans'] };
export interface FieldsProps<V extends Values = Values> {
  value: V;
  onChange: (patch: Partial<V>) => void;
}
type Loan = SimulationInput['loans'][number];
const todayIso = () => new Date().toISOString().slice(0, 10);

export function HouseholdFields({ value, onChange }: FieldsProps) {
  const { t } = useTranslation();
  return (
    <>
      <MoneyField
        label={t('editor.netIncome')}
        cents={value.netMonthlyIncomeCents ?? 0}
        onChange={(v) => onChange({ netMonthlyIncomeCents: v || undefined })}
      />
      <MoneyField
        label={t('editor.existingDebt')}
        cents={value.existingMonthlyDebtCents ?? 0}
        onChange={(v) => onChange({ existingMonthlyDebtCents: v || undefined })}
      />
      <MoneyField
        label={t('editor.otherCharges')}
        cents={value.otherMonthlyChargesCents ?? 0}
        onChange={(v) => onChange({ otherMonthlyChargesCents: v || undefined })}
      />
      <NumberField
        label={t('editor.occupants')}
        value={value.occupants}
        min={1}
        max={12}
        onChange={(v) => onChange({ occupants: v })}
      />
      <MoneyField
        label={t('editor.rfr')}
        cents={value.referenceIncomeCents ?? 0}
        onChange={(v) => onChange({ referenceIncomeCents: v || undefined })}
      />
      <MoneyField
        label={t('editor.mprIncome')}
        cents={value.referenceIncomeN1Cents ?? 0}
        onChange={(v) => onChange({ referenceIncomeN1Cents: v || undefined })}
      />
      <TriState
        label={t('editor.firstTimeBuyer')}
        value={value.firstTimeBuyer}
        onChange={(v) => onChange({ firstTimeBuyer: v })}
      />
      <TriState
        label={t('editor.noProperty10')}
        value={value.noPropertyLast10Years}
        onChange={(v) => onChange({ noPropertyLast10Years: v })}
      />
      <TriState
        label={t('editor.employer10')}
        value={value.privateEmployer10Plus}
        onChange={(v) => onChange({ privateEmployer10Plus: v })}
      />
    </>
  );
}

/** A duration the simulator can pick by itself ("Auto") or the user types ("No" turns the pill into the input). */
export function AutoYears({
  label,
  hint,
  auto,
  years,
  min,
  max,
  placeholder,
  onChange,
}: {
  label: string;
  hint?: string;
  auto: boolean | undefined;
  years: number | undefined;
  min: number;
  max: number;
  placeholder?: string;
  onChange: (v: { auto: boolean; years: number | undefined }) => void;
}) {
  const { t } = useTranslation();
  return (
    <AutoToggle
      label={label}
      hint={hint}
      auto={auto === true}
      onChange={(a) => onChange({ auto: a, years: a ? years : (years ?? max) })}
    >
      <input
        type="number"
        inputMode="numeric"
        aria-label={label}
        min={min}
        max={max}
        value={years ?? ''}
        placeholder={placeholder}
        onChange={(e) =>
          onChange({
            auto: false,
            years: e.target.value === '' ? undefined : Math.min(max, Math.max(min, Number(e.target.value))),
          })
        }
      />
      <span className="input-suffix-inline">{t('editor.yearsUnit')}</span>
    </AutoToggle>
  );
}

export function PelFields({
  value,
  onChange,
  withAuto,
}: FieldsProps & {
  /** Offer "Auto" for the duration (simulation editor only, not the shared defaults). */
  withAuto?: boolean;
}) {
  const { t } = useTranslation();
  const range = pelYearsRange(todayIso()) ?? { min: 2, max: 15 };
  return (
    <>
      <TextField
        type="date"
        label={t('editor.pelOpenedOn')}
        value={value.pelOpenedOn ?? ''}
        onChange={(v) => onChange({ pelOpenedOn: v || undefined })}
      />
      <MoneyField
        label={t('editor.pelRights')}
        cents={value.pelRightsCents ?? 0}
        onChange={(v) => onChange({ pelRightsCents: v || undefined })}
      />
      {withAuto ? (
        <AutoYears
          label={t('editor.pelYears')}
          hint={t('editor.pelYearsAutoHint')}
          auto={value.pelYearsAuto}
          years={value.pelYears}
          min={range.min}
          max={range.max}
          onChange={(v) => onChange({ pelYearsAuto: v.auto, pelYears: v.years })}
        />
      ) : (
        <NumberField
          label={t('editor.pelYears')}
          value={value.pelYears}
          min={range.min}
          max={range.max}
          suffix={t('editor.yearsUnit')}
          onChange={(v) => onChange({ pelYears: v })}
        />
      )}
      <TriState
        label={t('editor.pelTerm')}
        value={value.pelPlanTermReached}
        onChange={(v) => onChange({ pelPlanTermReached: v })}
      />
    </>
  );
}

/** Guarantee, application fee and brokerage. */
export function FinancingCostFields({ value, onChange }: FieldsProps) {
  const { t, i18n } = useTranslation();
  const hints = financingHints(todayIso());
  const eur = (v: number) => formatEuros(v, i18n.language);
  return (
    <>
      <SelectField
        label={t('editor.guaranteeKind')}
        value={value.guaranteeKind ?? ''}
        options={[
          { value: '', label: t('editor.unknown') },
          ...(['none', 'caution', 'ppd', 'hypotheque'] as const).map((k) => ({
            value: k,
            label: t(`editor.guarantee.${k}`),
          })),
        ]}
        onChange={(v) => onChange({ guaranteeKind: (v || undefined) as SimulationInput['guaranteeKind'] })}
      />
      <MoneyField
        label={t('editor.applicationFee')}
        cents={value.applicationFeeCents ?? 0}
        onChange={(v) => onChange({ applicationFeeCents: v || undefined })}
      />
      <MoneyField
        label={t('editor.brokerFee')}
        cents={value.brokerFeeCents ?? 0}
        onChange={(v) => onChange({ brokerFeeCents: v || undefined })}
      />
      {hints && (
        <Hint wide>
          {t('editor.finCostsHints', {
            app: eur(hints.applicationFeeAverageCents),
            basis: eur(hints.applicationFeeAverageBasisCents),
            min: eur(hints.brokerFlatMinCents),
            max: eur(hints.brokerFlatMaxCents),
            confidence: hints.confidence,
          })}
        </Hint>
      )}
    </>
  );
}

export function LoansFields({
  loans,
  onChange,
}: {
  loans: SimulationInput['loans'];
  onChange: (loans: SimulationInput['loans']) => void;
}) {
  const { t, i18n } = useTranslation();
  const nfRate = new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const patch = (i: number, p: Partial<Loan>) =>
    onChange(loans.map((l, k) => (k === i ? { ...l, ...p } : l)));
  const remaining = loans.filter((l) => l.amountMode === 'remaining').length;
  const sizedLoans = loans.filter((l) => l.amountMode !== 'fixed').length;
  const shareTotal = loans.reduce((a, l) => (l.amountMode === 'share' ? a + (l.sharePercent ?? 0) : a), 0);
  return (
    <>
      {loans.map((l, i) => {
        const suggestedRate = averageRate(l.years, todayIso()).value;
        const suggestedInsurance = defaultInsuranceRate(todayIso()).value;
        return (
          <Card key={l.id} subtle className="wide-card">
            <div className="form-grid">
              <SelectField
                label={t('editor.loanKind')}
                value={l.kind}
                options={(['bank', 'ptz', 'action_logement', 'eco_ptz', 'pel', 'other'] as const).map(
                  (k) => ({
                    value: k,
                    label: t(`loanKind.${k}`),
                  }),
                )}
                onChange={(v) => patch(i, { kind: v as Loan['kind'] })}
              />
              <ToggleGroup
                label={t('editor.amountMode')}
                value={l.amountMode}
                options={[
                  { value: 'remaining', label: t('editor.remaining') },
                  { value: 'share', label: t('editor.share') },
                  { value: 'fixed', label: t('editor.fixed') },
                ]}
                onChange={(v) => {
                  const mode = v as Loan['amountMode'];
                  // A new share starts at what the other shares leave.
                  const others = loans.reduce(
                    (a, x, k) => (k !== i && x.amountMode === 'share' ? a + (x.sharePercent ?? 0) : a),
                    0,
                  );
                  patch(i, {
                    amountMode: mode,
                    ...(mode === 'share' && l.sharePercent === undefined
                      ? { sharePercent: Math.max(0, 100 - others) }
                      : {}),
                  });
                }}
              />
              {l.amountMode === 'share' && (
                <NumberField
                  label={t('editor.sharePercent')}
                  value={l.sharePercent}
                  min={0}
                  max={100}
                  step={1}
                  suffix="%"
                  onChange={(v) => patch(i, { sharePercent: v ?? 0 })}
                />
              )}
              {l.amountMode === 'fixed' && (
                <MoneyField
                  label={t('editor.amount')}
                  cents={l.amountCents ?? 0}
                  onChange={(v) => patch(i, { amountCents: v })}
                />
              )}
              <NumberField
                label={t('editor.loanYears')}
                value={l.years}
                min={1}
                max={40}
                suffix={t('editor.yearsUnit')}
                onChange={(v) => {
                  const years = v ?? 1;
                  // A rate still equal to the average suggested for the old term follows the new term.
                  const before = averageRate(l.years, todayIso()).value;
                  const after = averageRate(years, todayIso()).value;
                  patch(i, {
                    years,
                    ...(before !== null && after !== null && l.annualRatePercent === before
                      ? { annualRatePercent: after }
                      : {}),
                  });
                }}
              />
              <NumberField
                label={t('editor.rate')}
                value={l.annualRatePercent}
                min={0}
                step={0.01}
                suffix="%"
                hint={
                  suggestedRate !== null && l.annualRatePercent === suggestedRate
                    ? t('editor.rateHint', { rate: nfRate.format(suggestedRate) })
                    : undefined
                }
                onChange={(v) => patch(i, { annualRatePercent: v ?? 0 })}
              />
              <NumberField
                label={t('editor.insurance')}
                value={l.insuranceRatePercent ?? 0}
                min={0}
                step={0.01}
                suffix="%"
                hint={
                  suggestedInsurance !== null && (l.insuranceRatePercent ?? 0) === suggestedInsurance
                    ? t('editor.insuranceHint')
                    : undefined
                }
                onChange={(v) => patch(i, { insuranceRatePercent: v ?? 0 })}
              />
            </div>
            <p>
              <Button variant="ghost" icon="trash" onClick={() => onChange(loans.filter((_, k) => k !== i))}>
                {t('editor.removeLoan')}
              </Button>
            </p>
          </Card>
        );
      })}
      {remaining >= 2 && <Hint wide>{t('editor.splitHint')}</Hint>}
      {sizedLoans >= 2 && <Hint wide>{t('editor.comparedHint')}</Hint>}
      {shareTotal > 0 && (
        <Hint wide>
          {t('editor.shareTotal', { total: shareTotal })}
          {shareTotal > 100 ? ` ${t('editor.shareOver')}` : ''}
        </Hint>
      )}
      <div className="wide">
        <Button
          icon="plus"
          onClick={() =>
            onChange([
              ...loans,
              {
                id: crypto.randomUUID(),
                kind: 'bank',
                amountMode: 'remaining',
                years: 20,
                annualRatePercent: averageRate(20, todayIso()).value ?? 0,
                insuranceRatePercent: defaultInsuranceRate(todayIso()).value ?? 0,
              },
            ])
          }
        >
          {t('editor.addLoan')}
        </Button>
      </div>
    </>
  );
}

/**
 * Desired monthly payment: a debt ratio or an amount, with the other measure shown as an indication.
 * The value can never exceed the maximum debt ratio (read from the HCSF rule data).
 */
export function TargetMonthlyFields({
  value,
  onChange,
}: {
  value: Pick<SimulationInput, 'targetMonthly' | 'netMonthlyIncomeCents' | 'existingMonthlyDebtCents'>;
  onChange: (target: SimulationInput['targetMonthly']) => void;
}) {
  const { t, i18n } = useTranslation();
  const limits = hcsfLimits(todayIso(), false);
  const max = limits?.maxDebtRatioPercent ?? null;
  const income = value.netMonthlyIncomeCents ?? 0;
  const debt = value.existingMonthlyDebtCents ?? 0;
  const target = value.targetMonthly;
  const [typedOver, setTypedOver] = useState(false);
  const r = resolveTarget(target, income, debt, max);
  // Which unit is being typed: kept here too, because an empty field has no target to carry it.
  const [typing, setTyping] = useState<'ratio' | 'euros'>(target?.kind ?? 'ratio');
  const kind = target?.kind ?? typing;
  const eur = (v: number) => formatEuros(v, i18n.language);
  const nf = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 });
  // The indication (the other measure, and the cap note) lives in the hint of the value field, never as a grid
  // child of its own: a full-width paragraph appearing and disappearing would re-flow the columns of the grid.
  const indication =
    r.cents === null
      ? null
      : kind === 'ratio'
        ? t('editor.targetIndicEuros', { amount: eur(r.cents) })
        : r.equivalentRatioPercent !== null
          ? t('editor.targetIndicRatio', { ratio: nf.format(r.equivalentRatioPercent) })
          : null;
  const capNote = r.capped || typedOver ? t('editor.targetCapped') : null;
  const withIndication = (limit: string) => (
    <>
      {limit}
      {(indication || capNote) && (
        <>
          <br />
          <span role="status">{[indication, capNote].filter(Boolean).join(' ')}</span>
        </>
      )}
    </>
  );
  return (
    <>
      <ToggleGroup
        label={t('editor.targetKind')}
        value={kind}
        options={[
          { value: 'ratio', label: t('editor.targetRatio') },
          { value: 'euros', label: t('editor.targetEuros') },
        ]}
        onChange={(v) => {
          if (v === kind) return;
          setTyping(v as 'ratio' | 'euros');
          setTypedOver(false);
          // Switching kind keeps the same payment, expressed in the other unit when it can be.
          if (v === 'euros') onChange(r.cents ? { kind: 'euros', cents: r.cents } : undefined);
          else
            onChange(
              r.equivalentRatioPercent
                ? { kind: 'ratio', percent: Math.round(r.equivalentRatioPercent * 10) / 10 }
                : undefined,
            );
        }}
      />
      {kind === 'ratio' ? (
        <NumberField
          label={t('editor.targetRatioLabel')}
          value={target?.kind === 'ratio' ? target.percent : undefined}
          min={1}
          max={max ?? 100}
          step={0.5}
          suffix="%"
          hint={withIndication(
            max !== null ? t('editor.targetMax', { max: nf.format(max) }) : t('editor.targetMaxTbc'),
          )}
          onChange={(v) => onChange(v === undefined ? undefined : { kind: 'ratio', percent: v })}
        />
      ) : (
        <MoneyField
          label={t('editor.targetEurosLabel')}
          cents={target?.kind === 'euros' ? target.cents : 0}
          hint={withIndication(
            r.capCents !== null
              ? t('editor.targetMaxEuros', { max: eur(r.capCents), ratio: nf.format(max ?? 0) })
              : t('editor.targetNeedIncome'),
          )}
          onChange={(v) => {
            setTypedOver(r.capCents !== null && v > r.capCents);
            onChange(
              v > 0 ? { kind: 'euros', cents: r.capCents !== null ? Math.min(v, r.capCents) : v } : undefined,
            );
          }}
        />
      )}
    </>
  );
}

export type { SharedDefaults };

/** Duration of the Action Logement loan: automatic, or typed (the longest the rule allows when left empty). */
export function AlYearsField({ value, onChange }: FieldsProps) {
  const { t } = useTranslation();
  const max = alMaxYears(todayIso()) ?? 25;
  return (
    <AutoYears
      label={t('editor.alYears')}
      hint={t('editor.alYearsAutoHint')}
      auto={value.alYearsAuto}
      years={value.alYears}
      min={1}
      max={max}
      placeholder={String(max)}
      onChange={(v) => onChange({ alYearsAuto: v.auto, alYears: v.years })}
    />
  );
}

/** Tolerance on the payment limits for plans with a deferred loan, when the deferral is not smoothed (ADR-026). */
export function ToleranceField({
  value,
  onChange,
}: {
  value: number | undefined;
  onChange: (v: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const nf = new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return (
    <RangeField
      label={t('editor.tolerance')}
      hint={t('editor.toleranceHint')}
      value={value ?? DEFAULT_TOLERANCE_PERCENT}
      min={0}
      max={MAX_TOLERANCE_PERCENT}
      step={0.1}
      format={(v) => `${nf.format(v)} %`}
      onCommit={onChange}
    />
  );
}

/**
 * The loans start before the user lives in the new home (ADR-027/028), per project. The charges still paid while
 * waiting (rent...) are asked for here: the payments of that period have to fit next to them. The deferral of the
 * standard loans is automatic unless the user types one.
 */
export function BankDeferralFields({
  value,
  onChange,
}: {
  value: SimulationInput['bankDeferral'];
  onChange: (v: SimulationInput['bankDeferral']) => void;
}) {
  const { t } = useTranslation();
  const on = value !== undefined;
  const d = value ?? {};
  const delay = d.delayMonths ?? d.months ?? 12;
  const manual = d.kind !== undefined;
  const clamp = (v: number | undefined, fallback: number) =>
    Math.min(36, Math.max(1, Math.round(v ?? fallback)));
  return (
    <>
      <Switch
        label={t('editor.earlyStart')}
        checked={on}
        onChange={(v) => onChange(v ? { delayMonths: 12 } : undefined)}
      />
      <Hint wide>{t('editor.earlyStartHint')}</Hint>
      {on && (
        <>
          <NumberField
            label={t('editor.delayMonths')}
            value={delay}
            min={1}
            max={36}
            step={1}
            suffix={t('editor.months')}
            hint={t('editor.delayMonthsHint')}
            onChange={(v) => onChange({ ...d, delayMonths: clamp(v, delay) })}
          />
          <MoneyField
            label={t('editor.currentCharges')}
            cents={d.currentChargesCents ?? 0}
            hint={t('editor.currentChargesHint')}
            onChange={(c) => onChange({ ...d, currentChargesCents: c || undefined })}
          />
          <Switch
            label={t('editor.countCharges')}
            checked={d.countCharges !== false}
            onChange={(v) => onChange({ ...d, countCharges: v ? undefined : false })}
          />
          <Hint wide>{t('editor.countChargesHint')}</Hint>
          <AutoToggle
            label={t('editor.bankDeferralMonths')}
            hint={t('editor.bankDeferralAutoHint')}
            auto={!manual}
            onChange={(auto) => {
              const rest = { ...d };
              delete rest.kind;
              delete rest.months;
              onChange(auto ? rest : { ...rest, kind: 'partial', months: Math.min(36, delay) });
            }}
          >
            <input
              type="number"
              inputMode="numeric"
              aria-label={t('editor.bankDeferralMonths')}
              min={1}
              max={36}
              value={d.months ?? delay}
              onChange={(e) => onChange({ ...d, months: clamp(Number(e.target.value), delay) })}
            />
            <span className="input-suffix">{t('editor.months')}</span>
          </AutoToggle>
          {manual && (
            <ToggleGroup
              label={t('editor.bankDeferralKind')}
              hint={t('editor.bankDeferralKindHint')}
              value={d.kind!}
              options={[
                { value: 'partial', label: t('editor.deferralPartial') },
                { value: 'total', label: t('editor.deferralTotal') },
              ]}
              onChange={(v) => onChange({ ...d, kind: v as 'partial' | 'total' })}
            />
          )}
        </>
      )}
    </>
  );
}

/** Compared terms: 10, 15, 20, 25 years and one custom term (27 years, the HCSF maximum, when first switched on). */
export function ComparedYearsField({
  value,
  onChange,
}: {
  value: readonly number[] | undefined;
  onChange: (v: number[]) => void;
}) {
  const { t } = useTranslation();
  const years = value ?? DEFAULT_COMPARED_YEARS;
  const custom = customYearOf(years);
  return (
    <>
      <ToggleGroup
        multiple
        label={t('editor.years')}
        value={[
          ...years.filter((y) => PRESET_YEARS.includes(y)).map(String),
          ...(custom === undefined ? [] : ['custom']),
        ]}
        options={[
          ...PRESET_YEARS.map((y) => ({ value: String(y), label: t('chart.years', { n: y }) })),
          { value: 'custom', label: t('editor.customYears') },
        ]}
        onChange={(v) => {
          const presets = v.filter((x) => x !== 'custom').map(Number);
          onChange(withCustomYear(presets, v.includes('custom') ? (custom ?? DEFAULT_CUSTOM_YEAR) : null));
        }}
      />
      {custom !== undefined && (
        <CustomYearInput
          label={t('editor.customYear')}
          value={custom}
          taken={PRESET_YEARS}
          max={MAX_YEAR}
          onCommit={(y) => onChange(withCustomYear(years, y))}
        />
      )}
    </>
  );
}
