import { useId } from 'react';
import { niceCeil, scale, ticks } from './scales';

export interface Bar {
  label: string;
  value: number;
}
export interface Reference {
  value: number;
  label: string;
}

const W = 420;
const H = 240;
const M = { top: 24, right: 12, bottom: 36, left: 76 };

/** Vertical bar chart in plain SVG. Values are printed on the bars, so nothing relies on colour alone. */
export function BarChart({
  title,
  bars,
  format,
  reference,
}: {
  title: string;
  bars: Bar[];
  format: (v: number) => string;
  reference?: Reference | null;
}) {
  const id = useId();
  const top = niceCeil(Math.max(...bars.map((b) => b.value), reference?.value ?? 0));
  const pw = W - M.left - M.right;
  const ph = H - M.top - M.bottom;
  const slot = bars.length ? pw / bars.length : pw;
  const bw = Math.min(54, slot * 0.62);
  const y = (v: number) => M.top + ph - scale(v, top, ph);
  const summary = bars.map((b) => `${b.label} : ${format(b.value)}`).join(' ; ');
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={`${id}-t`}>
      <title
        id={`${id}-t`}
      >{`${title}. ${summary}${reference ? `. ${reference.label} : ${format(reference.value)}` : ''}`}</title>
      {ticks(top).map((v) => (
        <g key={v}>
          <line className="chart-grid" x1={M.left} x2={W - M.right} y1={y(v)} y2={y(v)} />
          <text className="chart-axis" x={M.left - 6} y={y(v) + 4} textAnchor="end">
            {format(v)}
          </text>
        </g>
      ))}
      {bars.map((b, i) => {
        const x = M.left + slot * i + (slot - bw) / 2;
        const h = scale(b.value, top, ph);
        return (
          <g key={b.label}>
            <rect className="seg-1" x={x} y={y(b.value)} width={bw} height={h} rx={3} />
            <text className="chart-value" x={x + bw / 2} y={y(b.value) - 5} textAnchor="middle">
              {format(b.value)}
            </text>
            <text className="chart-axis" x={x + bw / 2} y={H - M.bottom + 16} textAnchor="middle">
              {b.label}
            </text>
          </g>
        );
      })}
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
  );
}
