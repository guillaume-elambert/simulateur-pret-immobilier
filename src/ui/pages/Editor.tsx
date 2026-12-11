import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { financingHints } from '../../rules/financingCosts';
import { SimulationInputSchema, type SimulationInput } from '../../domain/simulation';
import { useCommunes } from '../../geo/snapshot';
import { adapter } from '../store';
import { href } from '../router';
import { CommunePicker } from '../CommunePicker';
import { formatEuros } from '../money';
import { computeFor, headlineRow, resourcesTotal } from '../summary';
import { Warnings } from '../Warnings';
import {
  Badge,
  Button,
  Card,
  Icon,
  KeyValueTable,
  MoneyField,
  NumberField,
  Section,
  SelectField,
  TextField,
  ToggleGroup,
  TriState,
} from '../kit';

const YEARS = [10, 15, 20, 25, 30];
const ZONES = ['A_bis', 'A', 'B1', 'B2', 'C'] as const;
const DPE = ['A', 'B', 'C', 'D', 'E', 'F', 'G'] as const;
type Status = 'saved' | 'saving' | 'conflict';
type Loan = SimulationInput['loans'][number];

export function Editor({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const { data: communes } = useCommunes();
  const [data, setData] = useState<SimulationInput | null | undefined>(undefined);
  const [status, setStatus] = useState<Status>('saved');
  const rev = useRef(0);
  const timer = useRef<number>(0);

  useEffect(() => {
    void adapter.get(id).then((s) => {
      rev.current = s?.rev ?? 0;
      setData(s && !s.deletedAt ? s.data : null);
    });
  }, [id]);

  const update = (patch: Partial<SimulationInput>) => {
    setData((d) => {
      if (!d) return d;
      const next = { ...d, ...patch };
      setStatus('saving');
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        const parsed = SimulationInputSchema.safeParse(next);
        if (!parsed.success) {
          setStatus('saved');
          return;
        }
        void adapter.putIfRev(id, rev.current, parsed.data, new Date().toISOString()).then((r) => {
          if (r.ok) {
            rev.current = r.rev;
            setStatus('saved');
          } else setStatus('conflict');
        });
      }, 400);
      return next;
    });
  };

  // Steps: only the first one is open on arrival. A step opens the next one once its key fields are filled,
  // and Tab out of its last control moves on to the first field of the next step, open or not.
  const [open, setOpen] = useState([true, false, false, false, false]);
  const [focusStep, setFocusStep] = useState<number | null>(null);
  const done = data
    ? [
        data.priceCents > 0,
        !!data.communeInsee,
        !!data.netMonthlyIncomeCents && !!data.occupants && !!data.referenceIncomeCents,
        data.loans.length > 0 && data.guaranteeKind !== undefined,
      ]
    : [];
  const prevDone = useRef<boolean[] | null>(null);
  useEffect(() => {
    if (!data) return;
    const before = prevDone.current;
    prevDone.current = done;
    if (!before) return; // the state found on arrival opens nothing
    const next = done.findIndex((d, i) => d && !before[i]);
    if (next >= 0) setOpen((o) => o.map((v, i) => v || i === next + 1));
  }, [done.join(',')]);
  useEffect(() => {
    if (focusStep === null) return;
    document
      .querySelector<HTMLElement>(
        `[data-section="${focusStep + 1}"] .section-body :is(input:not([type=hidden]), select, textarea, button)`,
      )
      ?.focus();
    setFocusStep(null);
  }, [focusStep]);
  const step = (n: number) => ({
    number: n,
    open: open[n - 1] ?? false,
    onOpenChange: (v: boolean) =>
      setOpen((o) => (o[n - 1] === v ? o : o.map((x, i) => (i === n - 1 ? v : x)))),
    onTabOut:
      n < 5
        ? () => {
            setOpen((o) => o.map((x, i) => x || i === n));
            setFocusStep(n);
          }
        : undefined,
  });

  if (data === undefined) return <p className="muted">{t('home.loading')}</p>;
  if (data === null)
    return (
      <p>
        {t('editor.notFound')} <a href={href.home()}>{t('editor.back')}</a>
      </p>
    );

  const eur = (v: number) => formatEuros(v, i18n.language);
  const years = data.comparedYears ?? YEARS;
  const inseeOk = !data.communeInsee || /^[0-9][0-9AB][0-9]{3}$/.test(data.communeInsee);
  const patchLoan = (i: number, patch: Partial<Loan>) =>
    update({ loans: data.loans.map((l, k) => (k === i ? { ...l, ...patch } : l)) });
  const hints = financingHints(new Date().toISOString().slice(0, 10));
  const unknownOpt = { value: '', label: t('editor.unknown') };
  // Live summary: everything is recomputed from the inputs with today's date (ADR-016).
  const c = computeFor(data, communes?.index);
  const row = headlineRow(c.rows);
  const today = new Intl.DateTimeFormat(i18n.language).format(new Date());

  return (
    <div className="two-col">
      <div className="stack">
        <div className="title-row">
          <Button variant="ghost" icon="chevronLeft" href={href.home()} aria-label={t('editor.back')} />
          <input
            className="title-input"
            aria-label={t('editor.name')}
            value={data.name}
            onChange={(e) => update({ name: e.target.value || data.name })}
          />
          <span className="pill-status" role="status">
            {status === 'saving' ? (
              t('editor.saving')
            ) : status === 'saved' ? (
              <>
                <Icon name="check" size={14} />
                {t('editor.saved')}
              </>
            ) : (
              ''
            )}
          </span>
        </div>
        {status === 'conflict' && (
          <div className="notice warn" role="alert">
            <Icon name="alert" />
            <div>
              {t('editor.conflict')} <Button onClick={() => location.reload()}>{t('editor.reload')}</Button>
            </div>
          </div>
        )}

        <Section {...step(1)} title={t('editor.s1')}>
          <SelectField
            label={t('editor.usage')}
            value={data.usage}
            options={(['primary', 'secondary', 'rental'] as const).map((v) => ({
              value: v,
              label: t(`usage.${v}`),
            }))}
            onChange={(v) => update({ usage: v as SimulationInput['usage'] })}
          />
          <ToggleGroup
            label={t('editor.propertyType')}
            value={data.propertyType}
            options={(['apartment', 'house'] as const).map((v) => ({
              value: v,
              label: t(`propertyType.${v}`),
            }))}
            onChange={(v) => update({ propertyType: v as SimulationInput['propertyType'] })}
          />
          <ToggleGroup
            label={t('editor.acquisition')}
            value={data.acquisition}
            options={(['existing', 'new', 'build'] as const).map((v) => ({
              value: v,
              label: t(`acquisition.${v}`),
            }))}
            onChange={(v) => update({ acquisition: v as SimulationInput['acquisition'] })}
          />
          <MoneyField
            label={t('editor.price')}
            cents={data.priceCents}
            onChange={(v) => update({ priceCents: v })}
          />
          <MoneyField
            label={t('editor.works')}
            cents={data.worksCents}
            onChange={(v) => update({ worksCents: v })}
          />
          {data.acquisition === 'existing' && (
            <>
              <SelectField
                label={t('editor.dpeBefore')}
                value={data.dpeBeforeWorks ?? ''}
                options={[unknownOpt, ...DPE.map((d) => ({ value: d, label: d }))]}
                onChange={(v) =>
                  update({ dpeBeforeWorks: (v || undefined) as SimulationInput['dpeBeforeWorks'] })
                }
              />
              <SelectField
                label={t('editor.dpeAfterWorks')}
                value={data.dpeAfterWorks ?? ''}
                options={[unknownOpt, ...DPE.map((d) => ({ value: d, label: d }))]}
                onChange={(v) =>
                  update({ dpeAfterWorks: (v || undefined) as SimulationInput['dpeAfterWorks'] })
                }
              />
            </>
          )}
          <TextField
            multiline
            label={t('editor.notes')}
            value={data.notes ?? ''}
            onChange={(v) => update({ notes: v })}
          />
        </Section>

        <Section {...step(2)} title={t('editor.s2')}>
          <div className="field wide">
            <CommunePicker code={data.communeInsee} onChange={(v) => update({ communeInsee: v })} />
          </div>
          <TextField
            label={t('editor.insee')}
            value={data.communeInsee ?? ''}
            maxLength={5}
            error={inseeOk ? undefined : t('editor.inseeInvalid')}
            hint={t('editor.inseeHelp')}
            onChange={(v) => update({ communeInsee: v.toUpperCase() || undefined })}
          />
          <SelectField
            label={t('editor.zoneOverride')}
            value={data.zoneOverride ?? ''}
            options={[
              { value: '', label: t('editor.zoneNone') },
              ...ZONES.map((z) => ({ value: z, label: z.replace('_', ' ') })),
            ]}
            onChange={(v) => update({ zoneOverride: (v || undefined) as SimulationInput['zoneOverride'] })}
          />
        </Section>

        <Section {...step(3)} title={t('editor.s3')}>
          <MoneyField
            label={t('editor.netIncome')}
            cents={data.netMonthlyIncomeCents ?? 0}
            onChange={(v) => update({ netMonthlyIncomeCents: v || undefined })}
          />
          <MoneyField
            label={t('editor.existingDebt')}
            cents={data.existingMonthlyDebtCents ?? 0}
            onChange={(v) => update({ existingMonthlyDebtCents: v || undefined })}
          />
          <MoneyField
            label={t('editor.otherCharges')}
            cents={data.otherMonthlyChargesCents ?? 0}
            onChange={(v) => update({ otherMonthlyChargesCents: v || undefined })}
          />
          <NumberField
            label={t('editor.occupants')}
            value={data.occupants}
            min={1}
            max={12}
            onChange={(v) => update({ occupants: v })}
          />
          <MoneyField
            label={t('editor.rfr')}
            cents={data.referenceIncomeCents ?? 0}
            onChange={(v) => update({ referenceIncomeCents: v || undefined })}
          />
          <MoneyField
            label={t('editor.mprIncome')}
            cents={data.referenceIncomeN1Cents ?? 0}
            onChange={(v) => update({ referenceIncomeN1Cents: v || undefined })}
          />
          <TriState
            label={t('editor.firstTimeBuyer')}
            value={data.firstTimeBuyer}
            onChange={(v) => update({ firstTimeBuyer: v })}
          />
          <TriState
            label={t('editor.noProperty10')}
            value={data.noPropertyLast10Years}
            onChange={(v) => update({ noPropertyLast10Years: v })}
          />
          <TriState
            label={t('editor.employer10')}
            value={data.privateEmployer10Plus}
            onChange={(v) => update({ privateEmployer10Plus: v })}
          />
          <p className="field-hint wide">{t('editor.householdSoon')}</p>
        </Section>

        <Section {...step(4)} title={t('editor.s4')}>
          <MoneyField
            label={t('editor.contribution')}
            cents={data.contributionCents}
            onChange={(v) => update({ contributionCents: v })}
          />
          <ToggleGroup
            multiple
            label={t('editor.years')}
            value={years.map(String)}
            options={YEARS.map((y) => ({ value: String(y), label: t('chart.years', { n: y }) }))}
            onChange={(v) => update({ comparedYears: v.map(Number).sort((a, b) => a - b) })}
          />
          <h3 className="sub-title">{t('editor.loans')}</h3>
          {data.loans.map((l, i) => (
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
                  onChange={(v) => patchLoan(i, { kind: v as Loan['kind'] })}
                />
                <ToggleGroup
                  label={t('editor.amountMode')}
                  value={l.amountMode}
                  options={[
                    { value: 'remaining', label: t('editor.remaining') },
                    { value: 'fixed', label: t('editor.fixed') },
                  ]}
                  onChange={(v) => patchLoan(i, { amountMode: v as Loan['amountMode'] })}
                />
                {l.amountMode === 'fixed' && (
                  <MoneyField
                    label={t('editor.amount')}
                    cents={l.amountCents ?? 0}
                    onChange={(v) => patchLoan(i, { amountCents: v })}
                  />
                )}
                <NumberField
                  label={t('editor.loanYears')}
                  value={l.years}
                  min={1}
                  max={40}
                  suffix={t('editor.yearsUnit')}
                  onChange={(v) => patchLoan(i, { years: v ?? 1 })}
                />
                <NumberField
                  label={t('editor.rate')}
                  value={l.annualRatePercent}
                  min={0}
                  step={0.01}
                  suffix="%"
                  onChange={(v) => patchLoan(i, { annualRatePercent: v ?? 0 })}
                />
                <NumberField
                  label={t('editor.insurance')}
                  value={l.insuranceRatePercent ?? 0}
                  min={0}
                  step={0.01}
                  suffix="%"
                  onChange={(v) => patchLoan(i, { insuranceRatePercent: v ?? 0 })}
                />
              </div>
              <p>
                <Button
                  variant="ghost"
                  icon="trash"
                  onClick={() => update({ loans: data.loans.filter((_, k) => k !== i) })}
                >
                  {t('editor.removeLoan')}
                </Button>
              </p>
            </Card>
          ))}
          <div className="wide">
            <Button
              icon="plus"
              onClick={() =>
                update({
                  loans: [
                    ...data.loans,
                    {
                      id: crypto.randomUUID(),
                      kind: 'bank',
                      amountMode: 'remaining',
                      years: 20,
                      annualRatePercent: 0,
                      insuranceRatePercent: 0,
                    },
                  ],
                })
              }
            >
              {t('editor.addLoan')}
            </Button>
          </div>
          <h3 className="sub-title">{t('editor.finCostsTitle')}</h3>
          <SelectField
            label={t('editor.guaranteeKind')}
            value={data.guaranteeKind ?? ''}
            options={[
              unknownOpt,
              ...(['none', 'caution', 'ppd', 'hypotheque'] as const).map((k) => ({
                value: k,
                label: t(`editor.guarantee.${k}`),
              })),
            ]}
            onChange={(v) => update({ guaranteeKind: (v || undefined) as SimulationInput['guaranteeKind'] })}
          />
          <MoneyField
            label={t('editor.guaranteeOverride')}
            cents={data.guaranteeOverrideCents ?? 0}
            onChange={(v) => update({ guaranteeOverrideCents: v || undefined })}
          />
          <MoneyField
            label={t('editor.applicationFee')}
            cents={data.applicationFeeCents ?? 0}
            onChange={(v) => update({ applicationFeeCents: v || undefined })}
          />
          <MoneyField
            label={t('editor.brokerFee')}
            cents={data.brokerFeeCents ?? 0}
            onChange={(v) => update({ brokerFeeCents: v || undefined })}
          />
          {hints && (
            <p className="field-hint wide">
              {t('editor.finCostsHints', {
                app: eur(hints.applicationFeeAverageCents),
                basis: eur(hints.applicationFeeAverageBasisCents),
                min: eur(hints.brokerFlatMinCents),
                max: eur(hints.brokerFlatMaxCents),
                confidence: hints.confidence,
              })}
            </p>
          )}
        </Section>

        <Section {...step(5)} title={t('editor.s5')}>
          <p className="field-hint wide">{t('editor.aidsIntro')}</p>
          {data.usage !== 'primary' ? (
            <p className="field-hint wide">{t('editor.aidsPrimaryOnly')}</p>
          ) : (
            <>
              <h3 className="sub-title">{t('editor.pelTitle')}</h3>
              <TextField
                type="date"
                label={t('editor.pelOpenedOn')}
                value={data.pelOpenedOn ?? ''}
                onChange={(v) => update({ pelOpenedOn: v || undefined })}
              />
              <MoneyField
                label={t('editor.pelRights')}
                cents={data.pelRightsCents ?? 0}
                onChange={(v) => update({ pelRightsCents: v || undefined })}
              />
              <NumberField
                label={t('editor.pelYears')}
                value={data.pelYears}
                min={2}
                max={15}
                suffix={t('editor.yearsUnit')}
                onChange={(v) => update({ pelYears: v })}
              />
              <TriState
                label={t('editor.pelTerm')}
                value={data.pelPlanTermReached}
                onChange={(v) => update({ pelPlanTermReached: v })}
              />
              {data.worksCents > 0 && (
                <>
                  <h3 className="sub-title">{t('editor.alwTitle')}</h3>
                  <TriState
                    label={t('editor.alwEligible')}
                    value={data.alWorksEligible}
                    onChange={(v) => update({ alWorksEligible: v })}
                  />
                  <NumberField
                    label={t('editor.alwYears')}
                    value={data.alWorksYears}
                    min={1}
                    max={10}
                    suffix={t('editor.yearsUnit')}
                    onChange={(v) => update({ alWorksYears: v })}
                  />
                  <h3 className="sub-title">{t('editor.ecoTitle')}</h3>
                  <SelectField
                    label={t('editor.ecoCategory')}
                    value={data.ecoWorksCategory ?? ''}
                    options={[
                      unknownOpt,
                      ...(['windows', 'single', 'two', 'three_plus', 'global', 'anc'] as const).map((k) => ({
                        value: k,
                        label: t(`editor.ecoCat.${k}`),
                      })),
                    ]}
                    onChange={(v) =>
                      update({ ecoWorksCategory: (v || undefined) as SimulationInput['ecoWorksCategory'] })
                    }
                  />
                  <MoneyField
                    label={t('editor.ecoWorks')}
                    cents={data.ecoWorksCents ?? 0}
                    onChange={(v) => update({ ecoWorksCents: v || undefined })}
                  />
                  <TriState
                    label={t('editor.over2Years')}
                    value={data.dwellingOver2Years}
                    onChange={(v) => update({ dwellingOver2Years: v })}
                  />
                  <TriState
                    label={t('editor.rge')}
                    value={data.rgeContractors}
                    onChange={(v) => update({ rgeContractors: v })}
                  />
                  {data.ecoWorksCategory === 'global' && (
                    <TriState
                      label={t('editor.ecoGlobal')}
                      value={data.ecoGlobalConditionsMet}
                      onChange={(v) => update({ ecoGlobalConditionsMet: v })}
                    />
                  )}
                  <h3 className="sub-title">{t('editor.mprTitle')}</h3>
                  <MoneyField
                    label={t('editor.mprWorks')}
                    cents={data.mprWorksHtCents ?? 0}
                    onChange={(v) => update({ mprWorksHtCents: v || undefined })}
                  />
                  <SelectField
                    label={t('editor.insulationPosts')}
                    value={data.insulationPosts === undefined ? '' : String(data.insulationPosts)}
                    options={[
                      unknownOpt,
                      ...[0, 1, 2, 3, 4].map((k) => ({ value: String(k), label: String(k) })),
                    ]}
                    onChange={(v) => update({ insulationPosts: v === '' ? undefined : Number(v) })}
                  />
                  <TriState
                    label={t('editor.over15Years')}
                    value={data.dwellingOver15Years}
                    onChange={(v) => update({ dwellingOver15Years: v })}
                  />
                  {data.propertyType === 'house' && (
                    <TriState
                      label={t('editor.fossil')}
                      value={data.fossilHeatingAfterWorks}
                      onChange={(v) => update({ fossilHeatingAfterWorks: v })}
                    />
                  )}
                </>
              )}
            </>
          )}
        </Section>
      </div>

      <aside className="sticky stack" aria-label={t('editor.recap')}>
        <Card className="summary">
          <p className="kicker">{t('editor.recap')}</p>
          <KeyValueTable
            rows={[
              {
                label: t('editor.projectCost'),
                value: (
                  <>
                    {eur(c.plan.projectCost)}
                    {!c.projectCostComplete && (
                      <>
                        {' '}
                        <Badge tone="amber">{t('editor.partial')}</Badge>
                      </>
                    )}
                  </>
                ),
              },
              ...(c.financingCosts.total > 0
                ? [{ label: t('editor.finCostsTitle'), value: `+ ${eur(c.financingCosts.total)}` }]
                : []),
              { label: t('editor.aidsAndSupport'), value: `− ${eur(resourcesTotal(c))}` },
            ]}
          />
          <div className="row between">
            <span className="kicker">{t('editor.toFinance')}</span>
            <strong className="big num">{eur(c.plan.remainingToFinance)}</strong>
          </div>
          <div className="summary-month">
            {row ? (
              <>
                <p className="kicker">{t('editor.monthlyEstimate', { n: row.years })}</p>
                <p>
                  <strong className="big num">{eur(row.peakMonthlyWithInsurance)}</strong>{' '}
                  <span className="muted">{t('editor.perMonth')}</span>
                </p>
                <p className="field-hint">{t('editor.insuranceIncluded')}</p>
              </>
            ) : (
              <p className="field-hint">{t('editor.noLoanYet')}</p>
            )}
          </div>
          {c.uncoveredNeed > 0 && (
            <p>
              <Badge tone="amber" icon="alert">
                {t('results.uncovered', { amount: eur(c.uncoveredNeed) })}
              </Badge>
            </p>
          )}
          <Warnings codes={c.warnings} />
          <Button variant="primary" block href={href.results(id)}>
            {t('editor.fullAnalysis')}
          </Button>
          <p className="field-hint">{t('calc', { date: today })}</p>
        </Card>
        <Card subtle>
          <p className="row">
            <Icon name="shield" /> <span className="field-hint">{t('editor.privacy')}</span>
          </p>
        </Card>
      </aside>
    </div>
  );
}
