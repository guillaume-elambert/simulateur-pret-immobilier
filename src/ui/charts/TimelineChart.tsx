import { niceCeil, scale, ticks } from './scales';
import { useChartTip } from './Tooltip';

export interface TimelineSeries {
  label: string;
  /** Extra lines for the hover tooltip. */
  details?: string[];
  /** Colour slot 0..4. */
  tone: number;
  /** Own style instead of a colour slot (the current charges paid next to the loans during a deferral). */
  className?: string;
}

const W = 560;
const H = 260;
const M = { top: 24, right: 12, bottom: 38, left: 76 };

/**
 * Monthly payment year after year, stacked by loan: the columns drop when a loan is repaid.
 * `values[year][loan]` is the monthly payment of that loan at the start of the year.
 */
export function TimelineChart({
  title,
  series,
  values,
  format,
  yearLabel,
  totalLabel,
  ratioLine,
  reference,
  scaleMax,
}: {
  title: string;
  series: TimelineSeries[];
  values: number[][];
  format: (v: number) => string;
  yearLabel: (n: number) => string;
  /** Label of the sum of all loans in the tooltip. */
  totalLabel: string;
  /** Tooltip line for the debt ratio a monthly total represents (null when it cannot be computed). */
  ratioLine?: (monthly: number) => string | null;
  reference?: { value: number; label: string } | null;
  /** Forces a common vertical scale when two charts are compared. */
  scaleMax?: number;
}) {
  const tip = useChartTip();
  const totals = values.map((r) => r.reduce((a, b) => a + Math.max(0, b), 0));
  const top = niceCeil(Math.max(...totals, reference?.value ?? 0, scaleMax ?? 0));
  const pw = W - M.left - M.right;
  const ph = H - M.top - M.bottom;
  const slot = values.length ? pw / values.length : pw;
  const bw = Math.max(2, slot * 0.78);
  const y = (v: number) => M.top + ph - scale(v, top, ph);
  const content = (yr: number) => ({
    title: yearLabel(yr + 1),
    // Every loan that is still being repaid this year, then the sum.
    items: series
      .map((sr, i) => ({
        label: sr.label,
        value: format(values[yr]![i] ?? 0),
        tone: sr.tone,
        className: sr.className,
        raw: values[yr]![i] ?? 0,
      }))
      .filter((it) => it.raw > 0),
    lines: [
      `${totalLabel} : ${format(totals[yr]!)}`,
      ...((ratioLine?.(totals[yr]!) ?? null) === null ? [] : [ratioLine!(totals[yr]!)!]),
    ],
  });
  // One label every few years so the axis stays readable at 30 columns.
  const every = values.length > 20 ? 5 : values.length > 10 ? 2 : 1;
  // The text alternative lists the years where the payment changes.
  const changes = values
    .map((_, yr) => yr)
    .filter((yr) => yr === 0 || Math.round(totals[yr]!) !== Math.round(totals[yr - 1]!))
    .map((yr) => `${yearLabel(yr + 1)} : ${format(totals[yr]!)}`)
    .join(' ; ');
  return (
    <figure className="chart-figure" ref={tip.ref}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}. ${changes}`}>
        {ticks(top).map((v) => (
          <g key={v}>
            <line className="chart-grid" x1={M.left} x2={W - M.right} y1={y(v)} y2={y(v)} />
            <text className="chart-axis" x={M.left - 6} y={y(v) + 4} textAnchor="end">
              {format(v)}
            </text>
          </g>
        ))}
        {values.map((row, yr) => {
          const x = M.left + slot * yr + (slot - bw) / 2;
          let acc = 0;
          return (
            <g key={yr}>
              {row.map((v, i) => {
                const h = scale(v, top, ph);
                const yTop = y(acc + v);
                acc += Math.max(0, v);
                return h > 0 ? (
                  <rect
                    key={i}
                    className={series[i]?.className ?? `seg-${(series[i]?.tone ?? i) % 5}`}
                    x={x}
                    y={yTop}
                    width={bw}
                    height={h}
                  />
                ) : null;
              })}
              {/* One hit area per column: hovering any part shows every loan of that year in one tooltip. */}
              <rect
                className="chart-hit"
                x={M.left + slot * yr}
                y={M.top}
                width={slot}
                height={ph}
                tabIndex={0}
                onMouseMove={(e) => tip.show(e, content(yr))}
                onMouseLeave={tip.hide}
                onFocus={(e) => {
                  const b = e.currentTarget.getBoundingClientRect();
                  tip.show({ clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 }, content(yr));
                }}
                onBlur={tip.hide}
              />
              {yr % every === 0 && (
                <text className="chart-axis" x={x + bw / 2} y={H - M.bottom + 16} textAnchor="middle">
                  {yr + 1}
                </text>
              )}
            </g>
          );
        })}
        <text className="chart-axis" x={M.left + pw / 2} y={H - 6} textAnchor="middle">
          {yearLabel(0)}
        </text>
        {reference && reference.value > 0 && (
          <g>
            <line
              className="chart-ref"
              x1={M.left}
              x2={W - M.right}
              y1={y(reference.value)}
              y2={y(reference.value)}
            />
            <text className="chart-ref-label" x={W - M.right} y={y(reference.value) - 5} textAnchor="end">
              {reference.label}
            </text>
          </g>
        )}
      </svg>
      <ul className="legend">
        {series.map((s, i) => (
          <li key={i}>
            <span className={`swatch ${s.className ?? `seg-${s.tone % 5}`}`} aria-hidden="true" /> {s.label}
          </li>
        ))}
      </ul>
      {tip.node}
    </figure>
  );
}
