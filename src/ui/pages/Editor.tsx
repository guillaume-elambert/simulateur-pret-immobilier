import { useEffect, useRef, useState, useDeferredValue } from 'react';
import { useTranslation } from 'react-i18next';
import { SimulationInputSchema, type SimulationInput } from '../../domain/simulation';
import { useCommunes } from '../../geo/snapshot';
import { adapter } from '../store';
import { href } from '../router';
import { CommunePicker } from '../CommunePicker';
import { formatEuros } from '../money';
import { headlineRow, resourcesTotal } from '../summary';
import { useSummaries } from '../engineClient';
import type { Computation } from '../../engine/compute';
import { Warnings } from '../Warnings';
import {
  AlYearsField,
  FinancingCostFields,
  HouseholdFields,
  LoansFields,
  PelFields,
  TargetMonthlyFields,
  ToleranceField,
  BankDeferralFields,
} from '../fields';
import { applyDefaults, matchesDefaults } from '../../domain/defaults';
import type { StoredDefaults } from '../../domain/defaults';
import {
  Badge,
  Button,
  Card,
  Icon,
  KeyValueTable,
  Loading,
  MoneyField,
  Notice,
  NumberField,
  Section,
  SelectField,
  Stat,
  TextField,
  ToggleGroup,
  TriState,
  AutoToggle,
  Hint,
  SubTitle,
  Note,
} from '../kit';

const YEARS = [10, 15, 20, 25, 30];
const ZONES = ['A_bis', 'A', 'B1', 'B2', 'C'] as const;
const DPE = ['A', 'B', 'C', 'D', 'E', 'F', 'G'] as const;
type Status = 'saved' | 'saving' | 'conflict';

export function Editor({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const { data: communes } = useCommunes();
  const [data, setData] = useState<SimulationInput | null | undefined>(undefined);
  const [status, setStatus] = useState<Status>('saved');
  const [shared, setShared] = useState<StoredDefaults | null>(null);
  const [alignKey, setAlignKey] = useState(0);
  const rev = useRef(0);
  const timer = useRef<number>(0);

  useEffect(() => {
    void adapter.get(id).then((s) => {
      rev.current = s?.rev ?? 0;
      setData(s && !s.deletedAt ? s.data : null);
    });
  }, [id]);
  useEffect(() => {
    void adapter.getDefaults().then(setShared);
  }, []);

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

  // Automatic durations run dozens of plans: the summary follows the typing without blocking it.
  const deferred = useDeferredValue(data);
  const [summaryNow] = useSummaries([deferred ?? data], communes?.index);
  // The previous summary stays (as a skeleton) while the figures of the edited values are computed.
  const lastSummary = useRef<Computation | undefined>(undefined);
  if (summaryNow) lastSummary.current = summaryNow;
  const summary = summaryNow ?? lastSummary.current;
  const summaryBusy = summaryNow === undefined || deferred !== data;
  if (data === undefined) return <Note>{t('home.loading')}</Note>;
  if (data === null)
    return (
      <p>
        {t('editor.notFound')} <a href={href.home()}>{t('editor.back')}</a>
      </p>
    );

  const eur = (v: number) => formatEuros(v, i18n.language);
  const unknownOpt = { value: '', label: t('editor.unknown') };
  const years = data.comparedYears ?? YEARS;
  const inseeOk = !data.communeInsee || /^[0-9][0-9AB][0-9]{3}$/.test(data.communeInsee);
  // Live summary: everything is recomputed from the inputs with today's date (ADR-016).
  const c = summary;
  const row = c ? headlineRow(c.rows) : undefined;
  const aligned = !!shared && matchesDefaults(data, shared.data);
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

        {shared && Object.keys(shared.data).length > 0 && (
          <Notice>
            <div className="realign">
              <span>{aligned ? t('editor.aligned') : t('editor.notAligned')}</span>
              <Button
                disabled={aligned}
                onClick={() => {
                  update(applyDefaults(data, shared.data, () => crypto.randomUUID()));
                  setAlignKey((k) => k + 1);
                }}
              >
                {t('editor.realign')}
              </Button>
            </div>
          </Notice>
        )}
        <div className="stack" key={alignKey}>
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
            <div className="wide">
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
            <AutoToggle
              label={t('editor.zoneOverride')}
              hint={t('editor.zoneHint')}
              auto={data.zoneOverride === undefined}
              onChange={(auto) =>
                update({
                  zoneOverride: auto
                    ? undefined
                    : ((data.communeInsee
                        ? communes?.index.byCode.get(data.communeInsee)?.zone
                        : undefined) ?? ZONES[0]),
                })
              }
            >
              <select
                aria-label={t('editor.zoneOverride')}
                value={data.zoneOverride ?? ''}
                onChange={(e) => update({ zoneOverride: e.target.value as SimulationInput['zoneOverride'] })}
              >
                {ZONES.map((z) => (
                  <option key={z} value={z}>
                    {z.replace('_', ' ')}
                  </option>
                ))}
              </select>
            </AutoToggle>
          </Section>

          <Section {...step(3)} title={t('editor.s3')}>
            <HouseholdFields value={data} onChange={update} />
            <Hint wide>{t('editor.householdSoon')}</Hint>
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
            <SubTitle>{t('editor.loans')}</SubTitle>
            <LoansFields loans={data.loans} onChange={(loans) => update({ loans })} />
            <SubTitle>{t('editor.bankDeferralTitle')}</SubTitle>
            <BankDeferralFields
              value={data.bankDeferral}
              onChange={(bankDeferral) => update({ bankDeferral })}
            />
            <SubTitle>{t('editor.targetTitle')}</SubTitle>
            <TargetMonthlyFields value={data} onChange={(targetMonthly) => update({ targetMonthly })} />
            <TriState
              label={t('editor.smoothDeferral')}
              value={data.smoothDeferral}
              onChange={(v) => update({ smoothDeferral: v })}
            />
            <Hint wide>{t('editor.smoothDeferralHint')}</Hint>
            <ToleranceField value={data.tolerancePercent} onChange={(v) => update({ tolerancePercent: v })} />
            <SubTitle>{t('editor.finCostsTitle')}</SubTitle>
            <FinancingCostFields value={data} onChange={update} />
            <MoneyField
              label={t('editor.guaranteeOverride')}
              cents={data.guaranteeOverrideCents ?? 0}
              onChange={(v) => update({ guaranteeOverrideCents: v || undefined })}
            />
          </Section>

          <Section {...step(5)} title={t('editor.s5')}>
            <Hint wide>{t('editor.aidsIntro')}</Hint>
            {data.usage !== 'primary' ? (
              <Hint wide>{t('editor.aidsPrimaryOnly')}</Hint>
            ) : (
              <>
                <SubTitle>{t('editor.pelTitle')}</SubTitle>
                <PelFields value={data} onChange={update} withAuto />
                <SubTitle>{t('editor.alTitle')}</SubTitle>
                <AlYearsField value={data} onChange={update} />
                {data.worksCents > 0 && (
                  <>
                    <SubTitle>{t('editor.alwTitle')}</SubTitle>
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
                    <SubTitle>{t('editor.ecoTitle')}</SubTitle>
                    <SelectField
                      label={t('editor.ecoCategory')}
                      value={data.ecoWorksCategory ?? ''}
                      options={[
                        unknownOpt,
                        ...(['windows', 'single', 'two', 'three_plus', 'global', 'anc'] as const).map(
                          (k) => ({
                            value: k,
                            label: t(`editor.ecoCat.${k}`),
                          }),
                        ),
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
                    <SubTitle>{t('editor.mprTitle')}</SubTitle>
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
      </div>

      <aside className="sticky stack" aria-label={t('editor.recap')}>
        <Card className="summary">
          <p className="kicker">{t('editor.recap')}</p>
          {c ? (
            <Loading active={summaryBusy}>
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
                  { label: t('chart.contribution'), value: `− ${eur(c.plan.contribution)}` },
                  { label: t('editor.aidsAndSupport'), value: `− ${eur(resourcesTotal(c))}` },
                ]}
              />
              {c.financingCosts.total > 0 && (
                <Hint>{t('editor.includesFinCosts', { amount: eur(c.financingCosts.total) })}</Hint>
              )}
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
                      <Note as="span">{t('editor.perMonth')}</Note>
                    </p>
                    <Hint>{t('editor.insuranceIncluded')}</Hint>
                  </>
                ) : (
                  <Hint>{t('editor.noLoanYet')}</Hint>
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
            </Loading>
          ) : (
            <Loading active placeholder>
              <KeyValueTable rows={[0, 1, 2, 3].map(() => ({ label: 'Lorem ipsum', value: '0 000 €' }))} />
              <Stat compact label="Lorem ipsum" value="0 000 €" sub="Lorem ipsum" />
            </Loading>
          )}
          <Button variant="primary" block href={href.results(id)}>
            {t('editor.fullAnalysis')}
          </Button>
          <Hint>{t('calc', { date: today })}</Hint>
        </Card>
        <Card subtle>
          <p className="row">
            <Icon name="shield" /> <Hint as="span">{t('editor.privacy')}</Hint>
          </p>
        </Card>
      </aside>
    </div>
  );
}
