import { useId } from 'react';
import { stack } from './scales';

export interface Segment {
  label: string;
  value: number;
  /** Colour slot 0..4 (defaults to the segment position). */
  tone?: number;
}
export interface StackRow {
  label: string;
  segments: Segment[];
}

const W = 420;
const BAR_H = 26;

/** Horizontal stacked bars sharing one scale, each with a legend that spells out every amount. */
export function StackedBars({
  title,
  rows,
  format,
}: {
  title: string;
  rows: StackRow[];
  format: (v: number) => string;
}) {
  const id = useId();
  const max = Math.max(...rows.map((r) => r.segments.reduce((s, x) => s + Math.max(0, x.value), 0)), 1);
  const summary = rows
    .map(
      (r) =>
        `${r.label} : ${r.segments
          .filter((s) => s.value > 0)
          .map((s) => `${s.label} ${format(s.value)}`)
          .join(', ')}`,
    )
    .join(' ; ');
  return (
    <figure className="chart-figure">
      <svg
        className="chart"
        viewBox={`0 0 ${W} ${rows.length * (BAR_H + 22)}`}
        role="img"
        aria-labelledby={`${id}-t`}
      >
        <title id={`${id}-t`}>{`${title}. ${summary}`}</title>
        {rows.map((r, ri) => {
          const y = ri * (BAR_H + 22);
          const segs = stack(
            r.segments.map((s) => s.value),
            max,
            W,
          );
          return (
            <g key={r.label}>
              <text className="chart-axis" x={0} y={y + 12}>
                {r.label}
              </text>
              {segs.map((s) => (
                <rect
                  key={s.index}
                  className={`seg-${(r.segments[s.index]?.tone ?? s.index) % 5}`}
                  x={s.x}
                  y={y + 18}
                  width={s.width}
                  height={BAR_H - 6}
                  stroke="var(--surface)"
                  strokeWidth={1.5}
                />
              ))}
            </g>
          );
        })}
      </svg>
      <div className="chart-legends">
        {rows.map((r) => (
          <ul key={r.label} className="legend" aria-label={r.label}>
            {r.segments.map((s, i) =>
              s.value > 0 ? (
                <li key={s.label}>
                  <span className={`swatch seg-${(s.tone ?? i) % 5}`} aria-hidden="true" /> {s.label}{' '}
                  <strong className="num">{format(s.value)}</strong>
                </li>
              ) : null,
            )}
          </ul>
        ))}
      </div>
    </figure>
  );
}
