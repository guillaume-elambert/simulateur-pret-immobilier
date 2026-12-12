import { useEffect, useRef, useState } from 'react';
import { stack } from './scales';
import { useChartTip } from './Tooltip';

export interface Segment {
  label: string;
  value: number;
  /** Colour slot 0..4 (defaults to the segment position). */
  tone?: number;
  /** Extra lines shown in the hover tooltip, under the label and the amount. */
  details?: string[];
}
export interface StackRow {
  label: string;
  segments: Segment[];
}

const MIN_W = 280;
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
  const tip = useChartTip();
  // The bars use the whole width of their container: the drawing is measured, never scaled.
  const svgRef = useRef<SVGSVGElement>(null);
  const [W, setW] = useState(420);
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const measure = () => setW(Math.max(MIN_W, Math.round(el.getBoundingClientRect().width)));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const max = Math.max(...rows.map((r) => r.segments.reduce((s, x) => s + Math.max(0, x.value), 0)), 1);
  const content = (s: Segment, i: number) => ({
    title: s.label,
    lines: [format(s.value), ...(s.details ?? [])],
    tone: s.tone ?? i,
  });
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
    <figure className="chart-figure" ref={tip.ref}>
      <svg
        ref={svgRef}
        className="chart fluid"
        viewBox={`0 0 ${W} ${rows.length * (BAR_H + 22)}`}
        role="img"
        aria-label={`${title}. ${summary}`}
      >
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
                  x={s.x}
                  y={y + 18}
                  width={s.width}
                  height={BAR_H - 6}
                  stroke="var(--surface)"
                  strokeWidth={1.5}
                  className={`seg-${(r.segments[s.index]?.tone ?? s.index) % 5} hoverable`}
                  tabIndex={0}
                  onMouseMove={(e) => tip.show(e, content(r.segments[s.index]!, s.index))}
                  onMouseLeave={tip.hide}
                  onFocus={(e) => {
                    const b = e.currentTarget.getBoundingClientRect();
                    tip.show(
                      { clientX: b.left + b.width / 2, clientY: b.top },
                      content(r.segments[s.index]!, s.index),
                    );
                  }}
                  onBlur={tip.hide}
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
      {tip.node}
    </figure>
  );
}
