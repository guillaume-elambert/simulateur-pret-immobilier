import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { financingHints } from '../../rules/financingCosts';
import { SimulationInputSchema, type SimulationInput } from '../../domain/simulation';
import { adapter } from '../store';
import { href } from '../router';
import { CommunePicker } from '../CommunePicker';
import { centsToEurosText, eurosToCents, formatEuros } from '../money';

const YEARS = [10, 15, 20, 25, 30];
const ZONES = ['A_bis', 'A', 'B1', 'B2', 'C'] as const;
type Status = 'saved' | 'saving' | 'conflict';

function Euro({ label, cents, onChange }: { label: string; cents: number; onChange: (c: number) => void }) {
  const [text, setText] = useState(centsToEurosText(cents));
  return (
    <label className="field">
      <span>{label}</span>
      <input
        inputMode="decimal"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          onChange(eurosToCents(e.target.value));
        }}
      />
    </label>
  );
}

function Tri({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean | undefined;
  onChange: (v: boolean | undefined) => void;
}) {
  const { t } = useTranslation();
  return (
    <label className="field">
      <span>{label}</span>
      <select
        value={value === undefined ? '' : value ? 'yes' : 'no'}
        onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value === 'yes')}
      >
        <option value="">{t('editor.unknown')}</option>
        <option value="yes">{t('editor.yes')}</option>
        <option value="no">{t('editor.no')}</option>
      </select>
    </label>
  );
}

function AidToggle({
  id,
  label,
  help,
  selected,
  onChange,
}: {
  id: string;
  label: string;
  help: string;
  selected: string[] | undefined;
  onChange: (next: string[]) => void;
}) {
  const on = selected?.includes(id) ?? false;
  return (
    <>
      <label className="chip-toggle">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) =>
            onChange(e.target.checked ? [...(selected ?? []), id] : (selected ?? []).filter((x) => x !== id))
          }
        />
        {label}
      </label>
      <p className="muted">{help}</p>
    </>
  );
}

export function Editor({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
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

  if (data === undefined) return <p className="muted">{t('home.loading')}</p>;
  if (data === null)
    return (
      <p>
        {t('editor.notFound')} <a href={href.home()}>{t('editor.back')}</a>
      </p>
    );

  const years = data.comparedYears ?? YEARS;
  const inseeOk = !data.communeInsee || /^[0-9][0-9AB][0-9]{3}$/.test(data.communeInsee);
  const patchLoan = (i: number, patch: Partial<SimulationInput['loans'][number]>) =>
    update({ loans: data.loans.map((l, k) => (k === i ? { ...l, ...patch } : l)) });
  // Market orders of magnitude for the fee fields (rules data, dated; never applied automatically).
  const hints = financingHints(new Date().toISOString().slice(0, 10));
  const priceWorks = data.priceCents + data.worksCents;

  return (
    <div className="two-col">
      <div>
        <div className="row between">
          <a href={href.home()}>← {t('editor.back')}</a>
          <span className="muted" role="status">
            {status === 'saving' ? t('editor.saving') : status === 'saved' ? t('editor.saved') : ''}
          </span>
        </div>
        {status === 'conflict' && (
          <div className="banner" role="alert">
            {t('editor.conflict')}{' '}
            <button className="btn" onClick={() => location.reload()}>
              {t('editor.reload')}
            </button>
          </div>
        )}

        <details open className="card section">
          <summary>1 · {t('editor.s1')}</summary>
          <label className="field">
            <span>{t('editor.name')}</span>
            <input value={data.name} onChange={(e) => update({ name: e.target.value || data.name })} />
          </label>
          <label className="field">
            <span>{t('editor.notes')}</span>
            <textarea value={data.notes ?? ''} onChange={(e) => update({ notes: e.target.value })} />
          </label>
          <label className="field">
            <span>{t('editor.usage')}</span>
            <select
              value={data.usage}
              onChange={(e) => update({ usage: e.target.value as SimulationInput['usage'] })}
            >
              {(['primary', 'secondary', 'rental'] as const).map((v) => (
                <option key={v} value={v}>
                  {t(`usage.${v}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{t('editor.propertyType')}</span>
            <select
              value={data.propertyType}
              onChange={(e) => update({ propertyType: e.target.value as SimulationInput['propertyType'] })}
            >
              {(['house', 'apartment'] as const).map((v) => (
                <option key={v} value={v}>
                  {t(`propertyType.${v}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{t('editor.acquisition')}</span>
            <select
              value={data.acquisition}
              onChange={(e) => update({ acquisition: e.target.value as SimulationInput['acquisition'] })}
            >
              {(['existing', 'new', 'build'] as const).map((v) => (
                <option key={v} value={v}>
                  {t(`acquisition.${v}`)}
                </option>
              ))}
            </select>
          </label>
          <Euro
            label={t('editor.price')}
            cents={data.priceCents}
            onChange={(c) => update({ priceCents: c })}
          />
          <Euro
            label={t('editor.works')}
            cents={data.worksCents}
            onChange={(c) => update({ worksCents: c })}
          />
          <Euro
            label={t('editor.contribution')}
            cents={data.contributionCents}
            onChange={(c) => update({ contributionCents: c })}
          />
        </details>

        <details open className="card section">
          <summary>2 · {t('editor.s2')}</summary>
          <CommunePicker code={data.communeInsee} onChange={(c) => update({ communeInsee: c })} />
          <label className="field">
            <span>{t('editor.insee')}</span>
            <input
              value={data.communeInsee ?? ''}
              maxLength={5}
              aria-invalid={!inseeOk}
              onChange={(e) => update({ communeInsee: e.target.value.toUpperCase() || undefined })}
            />
          </label>
          {!inseeOk && <p className="error">{t('editor.inseeInvalid')}</p>}
          <p className="muted">{t('editor.inseeHelp')}</p>
          <label className="field">
            <span>{t('editor.zoneOverride')}</span>
            <select
              value={data.zoneOverride ?? ''}
              onChange={(e) =>
                update({ zoneOverride: (e.target.value || undefined) as SimulationInput['zoneOverride'] })
              }
            >
              <option value="">{t('editor.zoneNone')}</option>
              {ZONES.map((z) => (
                <option key={z} value={z}>
                  {z.replace('_', ' ')}
                </option>
              ))}
            </select>
          </label>
        </details>

        <details className="card section">
          <summary>3 · {t('editor.s3')}</summary>
          <Euro
            label={t('editor.netIncome')}
            cents={data.netMonthlyIncomeCents ?? 0}
            onChange={(c) => update({ netMonthlyIncomeCents: c || undefined })}
          />
          <Euro
            label={t('editor.existingDebt')}
            cents={data.existingMonthlyDebtCents ?? 0}
            onChange={(c) => update({ existingMonthlyDebtCents: c || undefined })}
          />
          <Euro
            label={t('editor.otherCharges')}
            cents={data.otherMonthlyChargesCents ?? 0}
            onChange={(c) => update({ otherMonthlyChargesCents: c || undefined })}
          />
          <label className="field">
            <span>{t('editor.firstTimeBuyer')}</span>
            <select
              value={data.firstTimeBuyer === undefined ? '' : data.firstTimeBuyer ? 'yes' : 'no'}
              onChange={(e) =>
                update({ firstTimeBuyer: e.target.value === '' ? undefined : e.target.value === 'yes' })
              }
            >
              <option value="">{t('editor.unknown')}</option>
              <option value="yes">{t('editor.yes')}</option>
              <option value="no">{t('editor.no')}</option>
            </select>
          </label>
          <label className="field">
            <span>{t('editor.occupants')}</span>
            <input
              type="number"
              min={1}
              max={12}
              value={data.occupants ?? ''}
              onChange={(e) =>
                update({
                  occupants: e.target.value ? Math.min(12, Math.max(1, Number(e.target.value))) : undefined,
                })
              }
            />
          </label>
          <Euro
            label={t('editor.rfr')}
            cents={data.referenceIncomeCents ?? 0}
            onChange={(c) => update({ referenceIncomeCents: c || undefined })}
          />
          <Tri
            label={t('editor.noProperty10')}
            value={data.noPropertyLast10Years}
            onChange={(v) => update({ noPropertyLast10Years: v })}
          />
          <Tri
            label={t('editor.employer10')}
            value={data.privateEmployer10Plus}
            onChange={(v) => update({ privateEmployer10Plus: v })}
          />
          {data.acquisition === 'existing' && (
            <label className="field">
              <span>{t('editor.dpeAfterWorks')}</span>
              <select
                value={data.dpeAfterWorks ?? ''}
                onChange={(e) =>
                  update({ dpeAfterWorks: (e.target.value || undefined) as SimulationInput['dpeAfterWorks'] })
                }
              >
                <option value="">{t('editor.unknown')}</option>
                {(['A', 'B', 'C', 'D', 'E', 'F', 'G'] as const).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="muted">{t('editor.householdSoon')}</p>
        </details>

        <details open className="card section">
          <summary>4 · {t('editor.s4')}</summary>
          <fieldset className="field">
            <legend>{t('editor.years')}</legend>
            <div className="row wrap">
              {YEARS.map((y) => (
                <label key={y} className="chip-toggle">
                  <input
                    type="checkbox"
                    checked={years.includes(y)}
                    onChange={() =>
                      update({
                        comparedYears: years.includes(y)
                          ? years.filter((x) => x !== y)
                          : [...years, y].sort((a, b) => a - b),
                      })
                    }
                  />
                  {y}
                </label>
              ))}
            </div>
          </fieldset>
          <AidToggle
            id="ptz"
            label={t('editor.includePtz')}
            help={t('editor.includePtzHelp')}
            selected={data.selectedAids}
            onChange={(next) => update({ selectedAids: next })}
          />
          <AidToggle
            id="al_pret_accession"
            label={t('editor.includeAl')}
            help={t('editor.includeAlHelp')}
            selected={data.selectedAids}
            onChange={(next) => update({ selectedAids: next })}
          />
          <h4>{t('editor.pelTitle')}</h4>
          <label className="field">
            <span>{t('editor.pelOpenedOn')}</span>
            <input
              type="date"
              value={data.pelOpenedOn ?? ''}
              onChange={(e) => update({ pelOpenedOn: e.target.value || undefined })}
            />
          </label>
          <Euro
            label={t('editor.pelRights')}
            cents={data.pelRightsCents ?? 0}
            onChange={(c) => update({ pelRightsCents: c || undefined })}
          />
          <label className="field">
            <span>{t('editor.pelYears')}</span>
            <input
              type="number"
              min={2}
              max={15}
              value={data.pelYears ?? ''}
              onChange={(e) => update({ pelYears: e.target.value ? Number(e.target.value) : undefined })}
            />
          </label>
          <Tri
            label={t('editor.pelTerm')}
            value={data.pelPlanTermReached}
            onChange={(v) => update({ pelPlanTermReached: v })}
          />
          <AidToggle
            id="pel_loan"
            label={t('editor.includePel')}
            help={t('editor.includePelHelp')}
            selected={data.selectedAids}
            onChange={(next) => update({ selectedAids: next })}
          />
          <h4>{t('editor.alwTitle')}</h4>
          <Tri
            label={t('editor.alwEligible')}
            value={data.alWorksEligible}
            onChange={(v) => update({ alWorksEligible: v })}
          />
          <label className="field">
            <span>{t('editor.alwYears')}</span>
            <input
              type="number"
              min={1}
              max={10}
              value={data.alWorksYears ?? ''}
              onChange={(e) =>
                update({
                  alWorksYears: e.target.value
                    ? Math.min(10, Math.max(1, Number(e.target.value)))
                    : undefined,
                })
              }
            />
          </label>
          <AidToggle
            id="al_pret_travaux"
            label={t('editor.includeAlw')}
            help={t('editor.includeAlwHelp')}
            selected={data.selectedAids}
            onChange={(next) => update({ selectedAids: next })}
          />
          <h4>{t('editor.ecoTitle')}</h4>
          <label className="field">
            <span>{t('editor.ecoCategory')}</span>
            <select
              value={data.ecoWorksCategory ?? ''}
              onChange={(e) =>
                update({
                  ecoWorksCategory: (e.target.value || undefined) as SimulationInput['ecoWorksCategory'],
                })
              }
            >
              <option value="">{t('editor.unknown')}</option>
              {(['windows', 'single', 'two', 'three_plus', 'global', 'anc'] as const).map((k) => (
                <option key={k} value={k}>
                  {t(`editor.ecoCat.${k}`)}
                </option>
              ))}
            </select>
          </label>
          <Euro
            label={t('editor.ecoWorks')}
            cents={data.ecoWorksCents ?? 0}
            onChange={(c) => update({ ecoWorksCents: c || undefined })}
          />
          <Tri
            label={t('editor.over2Years')}
            value={data.dwellingOver2Years}
            onChange={(v) => update({ dwellingOver2Years: v })}
          />
          <Tri
            label={t('editor.rge')}
            value={data.rgeContractors}
            onChange={(v) => update({ rgeContractors: v })}
          />
          {data.ecoWorksCategory === 'global' && (
            <Tri
              label={t('editor.ecoGlobal')}
              value={data.ecoGlobalConditionsMet}
              onChange={(v) => update({ ecoGlobalConditionsMet: v })}
            />
          )}
          <AidToggle
            id="eco_ptz"
            label={t('editor.includeEco')}
            help={t('editor.includeEcoHelp')}
            selected={data.selectedAids}
            onChange={(next) => update({ selectedAids: next })}
          />
          <h4>{t('editor.mprTitle')}</h4>
          <Euro
            label={t('editor.mprIncome')}
            cents={data.referenceIncomeN1Cents ?? 0}
            onChange={(c) => update({ referenceIncomeN1Cents: c || undefined })}
          />
          <Euro
            label={t('editor.mprWorks')}
            cents={data.mprWorksHtCents ?? 0}
            onChange={(c) => update({ mprWorksHtCents: c || undefined })}
          />
          <label className="field">
            <span>{t('editor.dpeBefore')}</span>
            <select
              value={data.dpeBeforeWorks ?? ''}
              onChange={(e) =>
                update({ dpeBeforeWorks: (e.target.value || undefined) as SimulationInput['dpeBeforeWorks'] })
              }
            >
              <option value="">{t('editor.unknown')}</option>
              {['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{t('editor.insulationPosts')}</span>
            <select
              value={data.insulationPosts ?? ''}
              onChange={(e) =>
                update({ insulationPosts: e.target.value === '' ? undefined : Number(e.target.value) })
              }
            >
              <option value="">{t('editor.unknown')}</option>
              {[0, 1, 2, 3, 4].map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>
          <Tri
            label={t('editor.over15Years')}
            value={data.dwellingOver15Years}
            onChange={(v) => update({ dwellingOver15Years: v })}
          />
          {data.propertyType === 'house' && (
            <Tri
              label={t('editor.fossil')}
              value={data.fossilHeatingAfterWorks}
              onChange={(v) => update({ fossilHeatingAfterWorks: v })}
            />
          )}
          <AidToggle
            id="maprimerenov_ampleur"
            label={t('editor.includeMpr')}
            help={t('editor.includeMprHelp')}
            selected={data.selectedAids}
            onChange={(next) => update({ selectedAids: next })}
          />
          <h4>{t('editor.finCostsTitle')}</h4>
          <label className="field">
            <span>{t('editor.guaranteeKind')}</span>
            <select
              value={data.guaranteeKind ?? ''}
              onChange={(e) =>
                update({ guaranteeKind: (e.target.value || undefined) as SimulationInput['guaranteeKind'] })
              }
            >
              <option value="">{t('editor.unknown')}</option>
              {(['none', 'caution', 'ppd', 'hypotheque'] as const).map((k) => (
                <option key={k} value={k}>
                  {t(`editor.guarantee.${k}`)}
                </option>
              ))}
            </select>
          </label>
          <Euro
            label={t('editor.guaranteeOverride')}
            cents={data.guaranteeOverrideCents ?? 0}
            onChange={(c) => update({ guaranteeOverrideCents: c || undefined })}
          />
          <Euro
            label={t('editor.applicationFee')}
            cents={data.applicationFeeCents ?? 0}
            onChange={(c) => update({ applicationFeeCents: c || undefined })}
          />
          <Euro
            label={t('editor.brokerFee')}
            cents={data.brokerFeeCents ?? 0}
            onChange={(c) => update({ brokerFeeCents: c || undefined })}
          />
          {hints && (
            <p className="muted">
              {t('editor.finCostsHints', {
                app: formatEuros(hints.applicationFeeAverageCents, i18n.language),
                basis: formatEuros(hints.applicationFeeAverageBasisCents, i18n.language),
                min: formatEuros(hints.brokerFlatMinCents, i18n.language),
                max: formatEuros(hints.brokerFlatMaxCents, i18n.language),
                confidence: hints.confidence,
              })}
            </p>
          )}
          <h4>{t('editor.loans')}</h4>
          {data.loans.map((l, i) => (
            <div key={l.id} className="card inner">
              <label className="field">
                <span>{t('editor.loanKind')}</span>
                <select
                  value={l.kind}
                  onChange={(e) => patchLoan(i, { kind: e.target.value as typeof l.kind })}
                >
                  {(['bank', 'ptz', 'action_logement', 'eco_ptz', 'pel', 'other'] as const).map((k) => (
                    <option key={k} value={k}>
                      {t(`loanKind.${k}`)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>{t('editor.amountMode')}</span>
                <select
                  value={l.amountMode}
                  onChange={(e) => patchLoan(i, { amountMode: e.target.value as typeof l.amountMode })}
                >
                  <option value="fixed">{t('editor.fixed')}</option>
                  <option value="remaining">{t('editor.remaining')}</option>
                </select>
              </label>
              {l.amountMode === 'fixed' && (
                <Euro
                  label={t('editor.amount')}
                  cents={l.amountCents ?? 0}
                  onChange={(c) => patchLoan(i, { amountCents: c })}
                />
              )}
              <label className="field">
                <span>{t('editor.loanYears')}</span>
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={l.years}
                  onChange={(e) =>
                    patchLoan(i, { years: Math.min(40, Math.max(1, Number(e.target.value) || 1)) })
                  }
                />
              </label>
              <label className="field">
                <span>{t('editor.rate')}</span>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={l.annualRatePercent}
                  onChange={(e) =>
                    patchLoan(i, { annualRatePercent: Math.max(0, Number(e.target.value) || 0) })
                  }
                />
              </label>
              <label className="field">
                <span>{t('editor.insurance')}</span>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={l.insuranceRatePercent ?? 0}
                  onChange={(e) =>
                    patchLoan(i, { insuranceRatePercent: Math.max(0, Number(e.target.value) || 0) })
                  }
                />
              </label>
              <button className="btn" onClick={() => update({ loans: data.loans.filter((_, k) => k !== i) })}>
                {t('editor.removeLoan')}
              </button>
            </div>
          ))}
          <button
            className="btn"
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
          </button>
        </details>
      </div>

      <aside className="card sticky" aria-label={t('editor.summary')}>
        <h3>{t('editor.summary')}</h3>
        <dl className="kv">
          <dt>{t('editor.priceWorks')}</dt>
          <dd className="num">{formatEuros(priceWorks, i18n.language)}</dd>
          <dt>{t('home.contribution')}</dt>
          <dd className="num">{formatEuros(data.contributionCents, i18n.language)}</dd>
          <dt>{t('editor.toFinance')}</dt>
          <dd>
            <span className="badge amber">{t('tbc')}</span>
          </dd>
        </dl>
        <p className="muted">{t('engineSoon')}</p>
        <a className="btn primary" href={href.results(id)}>
          {t('editor.results')}
        </a>
      </aside>
    </div>
  );
}
