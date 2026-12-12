import { useTranslation } from 'react-i18next';
import { activeBankDeferral, type SimulationInput } from '../../domain/simulation';
import type { Computation, DurationRow } from '../../engine/compute';
import { BankDeferralFields, ToleranceField } from '../fields';
import {
  Badge,
  BadgeGroup,
  Card,
  KeyValueTable,
  NumberField,
  Note,
  Notice,
  Switch,
  ToggleGroup,
} from '../kit';

type Mode = 'auto' | 'none' | 'partial' | 'total';
type Item = {
  id: string;
  name: string;
  /** Months of a deferral the rules impose (PTZ): not adjustable. */
  fixedMonths: number | null;
  presumed: boolean;
};

const MAX_MONTHS = 36;

/**
 * Every financing item that can be deferred, in one place (ADR-030): the aids (PTZ: set by the rules; Action Logement:
 * presumed) and the typed bank loans, each with its own setting, what the plan on screen uses, then the window before
 * the move-in and the smoothing. Changing a setting saves the simulation, which recomputes the plan.
 */
export function DeferralsCard({
  sim,
  save,
  c,
  shown,
  eur,
  pct2,
  loanName,
  smoothable,
}: {
  sim: SimulationInput;
  save: (patch: Partial<SimulationInput>) => void;
  c: Computation;
  shown: DurationRow;
  eur: (cents: number) => string;
  pct2: (v: number) => string;
  loanName: (l: SimulationInput['loans'][number]) => string;
  smoothable: boolean;
}) {
  const { t } = useTranslation();
  // `stored` keeps the values of a feature switched off; `bd` is what is in force.
  const stored = sim.bankDeferral;
  const bd = activeBankDeferral(sim);
  const items: Item[] = [
    ...c.aids
      .filter((a) => a.eligible === true && a.loan && (a.loan.deferralYears > 0 || a.loan.optionalDeferral))
      .map((a) => ({
        id: `aid:${a.id}`,
        name: t(`aid.name.${a.id}`),
        fixedMonths: a.loan!.deferralYears > 0 ? a.loan!.deferralYears * 12 : null,
        presumed: a.loan!.optionalDeferral === true,
      })),
    ...sim.loans
      .filter((l) => l.kind === 'bank')
      .map((l) => ({ id: l.id, name: loanName(l), fixedMonths: null, presumed: false })),
  ];
  const length = (m: number) =>
    m >= 24 && m % 12 === 0 ? t('chart.years', { n: m / 12 }) : `${m} ${t('editor.months')}`;
  const kindText = (k: 'partial' | 'total') =>
    t(k === 'partial' ? 'editor.deferralPartial' : 'editor.deferralTotal');
  const modeOf = (id: string): Mode => bd?.items?.[id]?.kind ?? 'auto';
  const defaultMonths = bd?.months ?? bd?.delayMonths ?? 12;

  // One item changes: the window before the move-in is created when the first deferral is set.
  const setItem = (id: string, mode: Mode, months?: number) => {
    const items = { ...(bd?.items ?? {}) };
    if (mode === 'auto') delete items[id];
    else if (mode === 'none') items[id] = { kind: 'none' };
    else
      items[id] = {
        kind: mode,
        months: Math.min(MAX_MONTHS, Math.max(1, months ?? items[id]?.months ?? defaultMonths)),
      };
    const needsWindow = mode === 'partial' || mode === 'total';
    if (!stored && !needsWindow) return;
    // Setting a deferral on an item switches the feature back on.
    const { enabled: _off, ...kept } = stored ?? { delayMonths: items[id]?.months ?? defaultMonths };
    void _off;
    const base = needsWindow || stored?.enabled !== false ? kept : { ...kept, enabled: false as const };
    const next = { ...base, ...(Object.keys(items).length > 0 ? { items } : {}) };
    if (Object.keys(items).length === 0) delete next.items;
    save({ bankDeferral: next });
  };

  const planText = (item: Item) => {
    const l = shown.loans.find((x) => x.id === item.id);
    if (!l) return t('deferrals.notInPlan');
    if (!l.deferral) return t('deferrals.inPlan', { text: t('deferrals.planNone') });
    const how =
      l.deferral.source === 'rules'
        ? t('deferrals.byRules')
        : l.deferral.source === 'item'
          ? t('deferrals.bySetting')
          : l.deferral.source === 'loan'
            ? t('deferrals.byLoan')
            : bd?.kind === undefined
              ? t('deferrals.byAuto')
              : t('deferrals.byProject');
    return t('deferrals.inPlan', {
      text: `${kindText(l.deferral.kind)} · ${length(l.deferral.months)} (${how})`,
    });
  };

  const w = shown.deferralWindow;
  const deferredInPlan = shown.loans.some((l) => l.deferral !== null);
  return (
    <Card title={t('deferrals.title')} note={t('deferrals.note')}>
      {items.length === 0 ? (
        <Note>{t('deferrals.empty')}</Note>
      ) : (
        <ul className="deferral-list">
          {items.map((item) => {
            const mode = modeOf(item.id);
            const months = bd?.items?.[item.id]?.months ?? defaultMonths;
            return (
              <li key={item.id} className="deferral-row">
                <div className="deferral-name">
                  <strong>{item.name}</strong>
                  <BadgeGroup>
                    {item.fixedMonths !== null && <Badge tone="sage">{t('deferrals.rulesBadge')}</Badge>}
                    {item.presumed && (
                      <Badge tone="amber" icon="alert">
                        {t('deferrals.presumedBadge')}
                      </Badge>
                    )}
                  </BadgeGroup>
                </div>
                {item.fixedMonths === null ? (
                  <div className="deferral-control">
                    <ToggleGroup
                      label={t('deferrals.setting', { name: item.name })}
                      value={mode}
                      options={[
                        { value: 'auto', label: t('deferrals.auto') },
                        { value: 'none', label: t('deferrals.none') },
                        { value: 'partial', label: t('editor.deferralPartial') },
                        { value: 'total', label: t('editor.deferralTotal') },
                      ]}
                      onChange={(m) => setItem(item.id, m as Mode)}
                    />
                    {(mode === 'partial' || mode === 'total') && (
                      <NumberField
                        label={t('deferrals.months', { name: item.name })}
                        value={months}
                        min={1}
                        max={MAX_MONTHS}
                        step={1}
                        suffix={t('editor.months')}
                        onChange={(v) => v !== undefined && setItem(item.id, mode, Math.round(v))}
                      />
                    )}
                  </div>
                ) : (
                  <Note>{t('deferrals.fixed', { length: length(item.fixedMonths) })}</Note>
                )}
                <Note as="p">{planText(item)}</Note>
              </li>
            );
          })}
        </ul>
      )}
      {item_presumed(items) && <Notice tone="warn">{t('results.deferralAidAssumed')}</Notice>}

      <h4 className="deferral-sub">{t('deferrals.windowTitle')}</h4>
      <div className="form-grid">
        <BankDeferralFields value={stored} onChange={(v) => save({ bankDeferral: v })} />
      </div>
      {w && (
        <KeyValueTable
          rows={[
            { label: t('results.deferralLength'), value: `${w.months} ${t('editor.months')}` },
            { label: t('results.deferralPayments'), value: eur(w.monthly) },
            { label: t('results.deferralCharges'), value: eur(w.charges) },
            ...(w.ratioPercent === null
              ? []
              : [{ label: t('results.deferralRatio'), value: `${pct2(w.ratioPercent)} %` }]),
            ...(w.injected > 0 ? [{ label: t('results.deferralInjected'), value: eur(w.injected) }] : []),
          ]}
        />
      )}

      {(smoothable || deferredInPlan) && (
        <>
          <h4 className="deferral-sub">{t('deferrals.smoothTitle')}</h4>
          {smoothable && (
            <>
              <Switch
                label={t('editor.smoothDeferral')}
                checked={sim.smoothDeferral === true}
                onChange={(on) => save({ smoothDeferral: on })}
              />
              {c.smoothing ? (
                <Note>
                  {t('results.smoothNote', {
                    months: c.smoothing.months,
                    amount: eur(c.paymentLimit?.cents ?? 0),
                  })}
                </Note>
              ) : (
                <Note>{t('editor.smoothDeferralHint')}</Note>
              )}
            </>
          )}
          <ToleranceField value={sim.tolerancePercent} onChange={(v) => save({ tolerancePercent: v })} />
        </>
      )}
      <Note>{t('results.deferralNote')}</Note>
    </Card>
  );
}

const item_presumed = (items: Item[]) => items.some((i) => i.presumed);
