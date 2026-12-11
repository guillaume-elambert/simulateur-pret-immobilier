import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(' ');

/** The only surface: a white rounded card. `flush` removes the padding (tables), `subtle` tints it (nested). */
export function Card({
  as: Tag = 'div',
  flush,
  subtle,
  className,
  children,
  ...rest
}: {
  as?: 'div' | 'section' | 'li' | 'aside' | 'figure';
  flush?: boolean;
  subtle?: boolean;
  className?: string;
  children: ReactNode;
  'aria-label'?: string;
}) {
  return (
    <Tag className={cx('card', flush && 'flush', subtle && 'subtle', className)} {...rest}>
      {children}
    </Tag>
  );
}

export function Badge({
  tone = 'neutral',
  icon,
  children,
}: {
  tone?: 'neutral' | 'sage' | 'amber' | 'red';
  icon?: IconName;
  children: ReactNode;
}) {
  return (
    <span className={cx('badge', tone)}>
      {icon && <Icon name={icon} size={12} />}
      {children}
    </span>
  );
}

type ButtonProps = {
  variant?: 'primary' | 'secondary' | 'ghost';
  icon?: IconName;
  href?: string;
  block?: boolean;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'>;

/** One button for actions and links (renders an anchor when `href` is given). */
export function Button({
  variant = 'secondary',
  icon,
  href,
  block,
  className,
  children,
  ...rest
}: ButtonProps) {
  const cls = cx('btn', variant, block && 'block', className);
  const inner = (
    <>
      {icon && <Icon name={icon} />}
      {children}
    </>
  );
  return href ? (
    <a className={cls} href={href} aria-label={rest['aria-label']}>
      {inner}
    </a>
  ) : (
    <button type="button" className={cls} {...rest}>
      {inner}
    </button>
  );
}

export function PageHeader({
  breadcrumb,
  title,
  subtitle,
  actions,
}: {
  breadcrumb?: { label: string; href?: string }[];
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div>
        {breadcrumb && (
          <nav className="breadcrumb" aria-label="Breadcrumb">
            {breadcrumb.map((b, i) => (
              <span key={b.label}>
                {i > 0 && <span aria-hidden="true"> › </span>}
                {b.href ? <a href={b.href}>{b.label}</a> : <span aria-current="page">{b.label}</span>}
              </span>
            ))}
          </nav>
        )}
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {actions && <div className="row wrap">{actions}</div>}
    </header>
  );
}

/** A labelled figure: results KPIs, home card metrics and the editor summary all use it. */
export function Stat({
  label,
  value,
  sub,
  accent,
  compact,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  accent?: boolean;
  compact?: boolean;
}) {
  return (
    <div className={cx('stat', accent && 'accent', compact && 'compact')}>
      <span className="kicker">{label}</span>
      <strong className="stat-value num">{value}</strong>
      {sub && <span className="stat-sub">{sub}</span>}
    </div>
  );
}

/** Collapsible block. With `number` it is a numbered step of the editor; without, a plain panel (aids). */
export function Section({
  number,
  title,
  badge,
  defaultOpen,
  children,
}: {
  number?: number;
  title: string;
  badge?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  return (
    <details className={cx('card', 'section', number === undefined && 'plain')} open={defaultOpen}>
      <summary>
        {number !== undefined && <span className="section-num">{number}</span>}
        <span className="section-title">{title}</span>
        {badge}
        <Icon name="chevronDown" />
      </summary>
      <div className="section-body">{children}</div>
    </details>
  );
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn'; children: ReactNode }) {
  return (
    <div className={cx('notice', tone)} role={tone === 'warn' ? 'alert' : 'note'}>
      <Icon name={tone === 'warn' ? 'alert' : 'info'} />
      <div>{children}</div>
    </div>
  );
}

export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="stepper" aria-label="Progress">
      {steps.map((s, i) => (
        <li
          key={s}
          aria-current={i + 1 === current ? 'step' : undefined}
          className={i + 1 <= current ? 'done' : ''}
        >
          <span className="step-dot">{i + 1}</span>
          <span className="kicker">{s}</span>
        </li>
      ))}
    </ol>
  );
}

export interface Row {
  label: ReactNode;
  detail?: ReactNode;
  value: ReactNode;
  strong?: boolean;
}

/** Label / detail / amount rows: acquisition fees, financing costs and the editor summary all use it. */
export function KeyValueTable({ rows }: { rows: Row[] }) {
  const withDetail = rows.some((r) => r.detail);
  return (
    <table className="table kv-table">
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className={r.strong ? 'strong' : undefined}>
            <th scope="row">{r.label}</th>
            {withDetail && <td className="muted">{r.detail}</td>}
            <td className="num">{r.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Kebab menu (native details: keyboard and screen reader friendly without extra state). */
export function Menu({ label, items }: { label: string; items: { label: string; onClick: () => void }[] }) {
  return (
    <details className="menu">
      <summary aria-label={label}>
        <Icon name="more" />
      </summary>
      <div className="menu-list">
        {items.map((it) => (
          <button key={it.label} type="button" onClick={it.onClick}>
            {it.label}
          </button>
        ))}
      </div>
    </details>
  );
}

/** Deterministic colour slot (0..4) for a simulation, from its id: same dot on the home card and elsewhere. */
export function toneOf(id: string): number {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 5;
}
