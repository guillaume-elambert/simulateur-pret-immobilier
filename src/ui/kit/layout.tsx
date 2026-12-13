import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(' ');

/** The only surface: a white rounded card. `flush` removes the padding (tables), `subtle` tints it (nested). */
export function Card({
  as: Tag = 'div',
  flush,
  subtle,
  title,
  note,
  className,
  children,
  ...rest
}: {
  as?: 'div' | 'section' | 'li' | 'aside' | 'figure';
  flush?: boolean;
  subtle?: boolean;
  /** Heading (h3) of the card, and an optional explanatory note under it. */
  title?: ReactNode;
  note?: ReactNode;
  className?: string;
  children: ReactNode;
  'aria-label'?: string;
}) {
  return (
    <Tag className={cx('card', flush && 'flush', subtle && 'subtle', className)} {...rest}>
      {title && <h3>{title}</h3>}
      {note && <p className="note">{note}</p>}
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
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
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
        {subtitle && <p className="note">{subtitle}</p>}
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

const FOCUSABLE = 'input:not([type=hidden]), select, textarea, button, [tabindex]:not([tabindex="-1"])';

/** Numbered, collapsible step of the editor. Controlled, so the page can open the next step when this one is done.
 *  Tab on the last control hands over to `onTabOut` (the page opens the next step and focuses its first field). */
export function Section({
  number,
  title,
  open,
  onOpenChange,
  onTabOut,
  children,
}: {
  number: number;
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onTabOut?: () => void;
  children: ReactNode;
}) {
  return (
    <details
      className="card section"
      data-section={number}
      open={open}
      onToggle={(e) => onOpenChange(e.currentTarget.open)}
    >
      <summary>
        <span className="section-num">{number}</span>
        <span className="section-title">{title}</span>
        <Icon name="chevronDown" />
      </summary>
      <div
        className="section-body"
        onKeyDown={(e) => {
          if (e.key !== 'Tab' || e.shiftKey || !onTabOut) return;
          const items = [...e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
            (el) => !(el as HTMLInputElement).disabled && el.offsetParent !== null,
          );
          if (items.length > 0 && items[items.length - 1] === e.target) {
            e.preventDefault();
            onTabOut();
          }
        }}
      >
        {children}
      </div>
    </details>
  );
}

/** A titled card that folds away: for the detail a page keeps one click away. `summary` is the one-line gist shown when it is closed. */
export function Disclosure({
  id,
  title,
  summary,
  defaultOpen,
  children,
}: {
  id?: string;
  title: ReactNode;
  summary?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  return (
    <details id={id} className="card disclosure" open={defaultOpen}>
      <summary>
        <span className="disclosure-head">
          <span className="disclosure-title">{title}</span>
          {summary && <span className="note">{summary}</span>}
        </span>
        <Icon name="chevronDown" />
      </summary>
      <div className="disclosure-body">{children}</div>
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
export function Menu({
  label,
  items,
  icon = 'more',
  text,
}: {
  label: string;
  items: { label: string; onClick: () => void }[];
  /** Trigger: an icon (default: the three dots), with an optional visible text next to it. */
  icon?: IconName;
  text?: string;
}) {
  return (
    <details className={cx('menu', text !== undefined && 'labelled')}>
      <summary aria-label={label}>
        <Icon name={icon} />
        {text}
      </summary>
      <div className="menu-list">
        {items.map((it) => (
          <button
            key={it.label}
            type="button"
            onClick={(e) => {
              e.currentTarget.closest('details')?.removeAttribute('open');
              it.onClick();
            }}
          >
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

/** A data table in its card: scrolls horizontally on small screens. `className` styles the table itself. */
export function DataTable({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <Card flush className="table-scroll">
      <table className={cx('table', className)}>{children}</table>
    </Card>
  );
}

/** Vertical rhythm: children separated by the standard gap. */
export function Stack({ gap, children }: { gap?: 'tight'; children: ReactNode }) {
  return <div className={cx('stack', gap === 'tight' && 'tight')}>{children}</div>;
}

/** A key/value table in its own card (fees, financing costs, recap). */
export function KeyValueCard({ rows }: { rows: Row[] }) {
  return (
    <Card flush>
      <KeyValueTable rows={rows} />
    </Card>
  );
}

/** Title of a block of a page (h2), the same everywhere. */
export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2>{children}</h2>;
}

/** Nothing to show yet: a title, a sentence and the next action. */
export function EmptyState({
  title,
  text,
  action,
}: {
  title?: ReactNode;
  text: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Card className="empty">
      {title && <h2>{title}</h2>}
      <p className="note">{text}</p>
      {action && <div className="empty-action">{action}</div>}
    </Card>
  );
}

/**
 * Skeleton loading: while `active`, the text of everything inside is replaced by shimmering blocks and charts fade
 * out, so the page keeps its layout while the figures it shows are being recomputed. Adds no box of its own.
 */
export function Loading({
  active,
  placeholder,
  children,
}: {
  active: boolean;
  /** The content is dummy text standing in for figures that do not exist yet: hidden from assistive technology. */
  placeholder?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cx('loading-scope', active && 'skeleton-on')}
      aria-busy={active || undefined}
      aria-hidden={placeholder || undefined}
    >
      {children}
    </div>
  );
}

/** Badges laid out with the shared gap; a long badge takes a line of its own instead of overflowing. */
export function BadgeGroup({ children }: { children: ReactNode }) {
  return <div className="badge-group">{children}</div>;
}
