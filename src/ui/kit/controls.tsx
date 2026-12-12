import { useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { centsToEurosText, eurosToCents } from '../money';

/** Shared label + control + hint/error shell. `group` renders a div (for several buttons) instead of a label. */
export function Field({
  label,
  hint,
  error,
  group,
  wide,
  children,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  group?: boolean;
  wide?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const body = (
    <>
      <span className="field-label" id={`${id}-l`}>
        {label}
      </span>
      <span className="field-body">
        {children}
        {hint && <span className="field-hint">{hint}</span>}
        {error && (
          <span className="field-error" role="alert">
            {error}
          </span>
        )}
      </span>
    </>
  );
  const cls = `field${wide ? ' wide' : ''}`;
  return group ? (
    <div className={cls} role="group" aria-labelledby={`${id}-l`}>
      {body}
    </div>
  ) : (
    <label className={cls}>{body}</label>
  );
}

export function TextField({
  label,
  value,
  onChange,
  type = 'text',
  multiline,
  hint,
  error,
  wide,
  ...rest
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: 'text' | 'date';
  multiline?: boolean;
  hint?: ReactNode;
  error?: string;
  wide?: boolean;
  maxLength?: number;
  placeholder?: string;
}) {
  return (
    <Field label={label} hint={hint} error={error} wide={wide || multiline}>
      {multiline ? (
        <textarea value={value} onChange={(e) => onChange(e.target.value)} {...rest} />
      ) : (
        <input
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={!!error}
          {...rest}
        />
      )}
    </Field>
  );
}

export function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step,
  suffix,
  hint,
  disabled,
  placeholder,
}: {
  label: string;
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  disabled?: boolean;
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  hint?: ReactNode;
}) {
  return (
    <Field label={label} hint={hint}>
      <span className="input-wrap">
        <input
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step={step}
          value={value ?? ''}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => {
            if (e.target.value === '') return onChange(undefined);
            let v = Number(e.target.value);
            if (min !== undefined) v = Math.max(min, v);
            if (max !== undefined) v = Math.min(max, v);
            onChange(v);
          }}
        />
        {suffix && <span className="input-suffix">{suffix}</span>}
      </span>
    </Field>
  );
}

/** Euros typed by the user, reported as integer cents. */
export function MoneyField({
  label,
  cents,
  onChange,
  hint,
}: {
  label: string;
  cents: number;
  onChange: (c: number) => void;
  hint?: ReactNode;
}) {
  const [text, setText] = useState(centsToEurosText(cents));
  return (
    <Field label={label} hint={hint}>
      <span className="input-wrap">
        <input
          inputMode="decimal"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            onChange(eurosToCents(e.target.value));
          }}
        />
        <span className="input-suffix">€</span>
      </span>
    </Field>
  );
}

export interface Option {
  value: string;
  label: string;
}

export function SelectField({
  label,
  value,
  options,
  onChange,
  hint,
}: {
  label: string;
  value: string;
  options: Option[];
  onChange: (v: string) => void;
  hint?: ReactNode;
}) {
  return (
    <Field label={label} hint={hint}>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

type ToggleGroupProps = {
  label: string;
  options: Option[];
  hint?: ReactNode;
} & (
  | { multiple: true; value: string[]; onChange: (v: string[]) => void }
  | { multiple?: false; value: string | undefined; onChange: (v: string) => void }
);

/** The only "pick among a few options" control: segmented buttons (one choice) or chips (several choices). */
export function ToggleGroup(props: ToggleGroupProps) {
  const isOn = (v: string) => (props.multiple ? props.value.includes(v) : props.value === v);
  const press = (v: string) => {
    if (props.multiple)
      props.onChange(props.value.includes(v) ? props.value.filter((x) => x !== v) : [...props.value, v]);
    else props.onChange(v);
  };
  return (
    <Field label={props.label} hint={props.hint} group>
      <div className={`toggle-group${props.multiple ? ' multi' : ''}`}>
        {props.options.map((o) => (
          <button
            key={o.value}
            type="button"
            className="pill"
            aria-pressed={isOn(o.value)}
            onClick={() => press(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </Field>
  );
}

/**
 * "Auto" or "No": a value the simulator can choose by itself. Picking "No" turns that pill into the input for the value
 * (children), so a value can never be hidden behind a disabled field.
 */
export function AutoToggle({
  label,
  hint,
  auto,
  onChange,
  children,
}: {
  label: string;
  hint?: ReactNode;
  auto: boolean;
  /** `true` = back to automatic; `false` = the user types the value (children). */
  onChange: (auto: boolean) => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <Field label={label} hint={hint} group>
      <div className="toggle-group auto-toggle">
        <button type="button" className="pill" aria-pressed={auto} onClick={() => onChange(true)}>
          {t('editor.auto')}
        </button>
        {auto ? (
          <button type="button" className="pill" aria-pressed={false} onClick={() => onChange(false)}>
            {t('editor.manual')}
          </button>
        ) : (
          <span className="pill pill-input" aria-pressed="true">
            {children}
          </span>
        )}
      </div>
    </Field>
  );
}

/** Yes / No / "I don't know" built on ToggleGroup (an unanswered question stays undefined, never false). */
export function TriState({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: boolean | undefined;
  onChange: (v: boolean | undefined) => void;
  hint?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <ToggleGroup
      label={label}
      hint={hint}
      value={value === undefined ? 'unknown' : value ? 'yes' : 'no'}
      options={[
        { value: 'unknown', label: t('editor.unknown') },
        { value: 'yes', label: t('editor.yes') },
        { value: 'no', label: t('editor.no') },
      ]}
      onChange={(v) => onChange(v === 'unknown' ? undefined : v === 'yes')}
    />
  );
}

export function Switch({
  label,
  help,
  checked,
  onChange,
}: {
  label: string;
  help?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="switch-row">
      <label className="switch">
        <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="switch-track" aria-hidden="true" />
        <span>{label}</span>
      </label>
      {help && <p className="field-hint">{help}</p>}
    </div>
  );
}

/** A few options shown as cards, one of which is chosen (radio group): each card has a title, detail lines and badges. */
export function OptionCards({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  label: string;
  hint?: ReactNode;
  value: string;
  options: { value: string; title: ReactNode; lines: ReactNode[]; badges?: ReactNode }[];
  onChange: (v: string) => void;
}) {
  return (
    <Field label={label} hint={hint} group>
      <div className="option-cards" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            className={`option-card pick${o.value === value ? ' selected' : ''}`}
            onClick={() => onChange(o.value)}
          >
            <strong>{o.title}</strong>
            {o.lines.map((l, i) => (
              <span key={i}>{l}</span>
            ))}
            {o.badges && <span className="option-badges">{o.badges}</span>}
          </button>
        ))}
      </div>
    </Field>
  );
}

/** A slider: the value follows the thumb, and is committed (saved, computed) when it is released. */
export function RangeField({
  label,
  hint,
  value,
  min,
  max,
  step,
  format,
  disabled,
  onCommit,
}: {
  label: string;
  hint?: ReactNode;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  disabled?: boolean;
  onCommit: (v: number) => void;
}) {
  const [local, setLocal] = useState(value);
  useEffect(() => setLocal(value), [value]);
  const commit = () => {
    if (local !== value) onCommit(local);
  };
  return (
    <Field label={`${label} : ${format(local)}`} hint={hint} group wide>
      <input
        className="range"
        style={{ '--p': (local - min) / (max - min) } as CSSProperties}
        type="range"
        min={min}
        max={max}
        step={step}
        value={local}
        disabled={disabled}
        aria-valuetext={format(local)}
        onChange={(e) => setLocal(Number(e.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
    </Field>
  );
}

/** The typed term of a "custom" pill: committed only when it is a valid term that has no button of its own. */
function YearInput({
  value,
  taken,
  max,
  label,
  onCommit,
}: {
  value: number;
  taken: readonly number[];
  max: number;
  label: string;
  onCommit: (v: number) => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const n = Number(text);
  const ok = text !== '' && Number.isInteger(n) && n >= 1 && n <= max && !taken.includes(n);
  return (
    <>
      <input
        type="number"
        inputMode="numeric"
        min={1}
        max={max}
        aria-label={label}
        aria-invalid={!ok}
        title={ok ? undefined : t('editor.customYearRange', { max })}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const v = Number(e.target.value);
          if (e.target.value !== '' && Number.isInteger(v) && v >= 1 && v <= max && !taken.includes(v))
            onCommit(v);
        }}
      />
      <span className="input-suffix-inline">{t('editor.yearsUnit')}</span>
    </>
  );
}

/**
 * Loan terms as pills: the presets, then a "Custom" pill that turns into the input for the term once chosen (like
 * the "Manual" pill of AutoToggle). With `onCustomRemove` the active custom pill also has a button to drop it.
 */
export function YearPills({
  label,
  hint,
  presets,
  selected,
  custom,
  taken,
  max,
  onToggle,
  onCustomActivate,
  onCustomChange,
  onCustomRemove,
}: {
  label: string;
  hint?: ReactNode;
  presets: readonly number[];
  selected: readonly number[];
  /** The custom term when that pill is on; undefined when it is off. */
  custom: number | undefined;
  taken: readonly number[];
  max: number;
  onToggle: (years: number) => void;
  onCustomActivate: () => void;
  onCustomChange: (years: number) => void;
  onCustomRemove?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Field label={label} hint={hint} group>
      <div className="toggle-group">
        {presets.map((y) => (
          <button
            key={y}
            type="button"
            className="pill"
            aria-pressed={selected.includes(y)}
            onClick={() => onToggle(y)}
          >
            {t('chart.years', { n: y })}
          </button>
        ))}
        {custom === undefined ? (
          <button type="button" className="pill" aria-pressed={false} onClick={onCustomActivate}>
            {t('editor.customYears')}
          </button>
        ) : (
          <span className="pill pill-input" aria-pressed="true">
            <YearInput
              value={custom}
              taken={taken}
              max={max}
              label={t('editor.customYear')}
              onCommit={onCustomChange}
            />
            {onCustomRemove && (
              <button
                type="button"
                className="pill-remove"
                aria-label={t('editor.removeCustomYear')}
                onClick={onCustomRemove}
              >
                ×
              </button>
            )}
          </span>
        )}
      </div>
    </Field>
  );
}
