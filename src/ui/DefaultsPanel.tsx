import { useTranslation } from 'react-i18next';
import { DEFAULT_KEYS, SharedDefaultsSchema, type SharedDefaults } from '../domain/defaults';
import { Button, Icon, MoneyField, ToggleGroup } from './kit';
import { FinancingCostFields, HouseholdFields, LoansFields, PelFields, TargetMonthlyFields } from './fields';
import { useDefaults } from './store';

const YEARS = [10, 15, 20, 25, 30];

/**
 * Common values on the home page (ADR-018): household, financing costs, PEL, negotiated loans and the desired
 * monthly payment. A new simulation starts from them; the editor can realign a simulation on them at any time.
 */
export function DefaultsPanel() {
  const { t } = useTranslation();
  const { defaults, save } = useDefaults();
  if (defaults === undefined) return null;
  const set = (patch: Partial<SharedDefaults>) => {
    const merged = { ...defaults, ...patch } as Record<string, unknown>;
    for (const k of Object.keys(merged)) if (merged[k] === undefined) delete merged[k];
    const parsed = SharedDefaultsSchema.safeParse(merged);
    if (parsed.success) save(parsed.data);
  };
  const filled = DEFAULT_KEYS.filter((k) => defaults[k] !== undefined).length;
  const years = defaults.comparedYears ?? YEARS;
  return (
    <details className="card defaults-panel">
      <summary>
        <span className="row">
          <Icon name="coins" />
          <strong>{t('defaults.title')}</strong>
        </span>
        <span className="muted stat-sub">
          {filled > 0 ? t('defaults.filled', { count: filled }) : t('defaults.empty')}
        </span>
      </summary>
      <div className="defaults-body">
        <p className="field-hint">{t('defaults.intro')}</p>
        <h3 className="sub-title">{t('editor.s3')}</h3>
        <div className="form-grid">
          <HouseholdFields value={defaults} onChange={set} />
        </div>
        <h3 className="sub-title">{t('editor.s4')}</h3>
        <div className="form-grid">
          <MoneyField
            label={t('editor.contribution')}
            cents={defaults.contributionCents ?? 0}
            onChange={(v) => set({ contributionCents: v || undefined })}
          />
          <ToggleGroup
            multiple
            label={t('editor.years')}
            value={years.map(String)}
            options={YEARS.map((y) => ({ value: String(y), label: t('chart.years', { n: y }) }))}
            onChange={(v) =>
              set({ comparedYears: v.length ? v.map(Number).sort((a, b) => a - b) : undefined })
            }
          />
        </div>
        <h3 className="sub-title">{t('editor.loans')}</h3>
        <p className="field-hint">{t('defaults.loansHint')}</p>
        <div className="form-grid">
          <LoansFields
            loans={defaults.loans ?? []}
            onChange={(loans) => set({ loans: loans.length ? loans : undefined })}
          />
        </div>
        <h3 className="sub-title">{t('editor.targetTitle')}</h3>
        <div className="form-grid">
          <TargetMonthlyFields value={defaults} onChange={(targetMonthly) => set({ targetMonthly })} />
        </div>
        <h3 className="sub-title">{t('editor.finCostsTitle')}</h3>
        <div className="form-grid">
          <FinancingCostFields value={defaults} onChange={set} />
        </div>
        <h3 className="sub-title">{t('editor.pelTitle')}</h3>
        <div className="form-grid">
          <PelFields value={defaults} onChange={set} />
        </div>
        <p>
          <Button variant="ghost" icon="trash" disabled={filled === 0} onClick={() => save({})}>
            {t('defaults.clear')}
          </Button>
        </p>
      </div>
    </details>
  );
}
