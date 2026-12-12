import { niceCeil, scale, ticks } from './scales';
import { useChartTip } from './Tooltip';

export interface Bar {
  label: string;
  value: number;
  /** Extra lines shown in the hover tooltip, under the formatted value. */
  lines?: string[];
}
export interface Reference {
  value: number;
  label: string;
}

const W = 420;
const H = 240;
const M = { top: 24, right: 12, bottom: 36, left: 76 };
/** The hover box reaches just under the year label (drawn 16 below the axis), not down to the edge of the chart. */
const LABEL_ZONE = 24;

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
  const tip = useChartTip();
  const top = niceCeil(Math.max(...bars.map((b) => b.value), reference?.value ?? 0));
  const pw = W - M.left - M.right;
  const ph = H - M.top - M.bottom;
  const slot = bars.length ? pw / bars.length : pw;
  const bw = Math.min(54, slot * 0.62);
  const y = (v: number) => M.top + ph - scale(v, top, ph);
  const content = (b: Bar) => ({ title: b.label, lines: [format(b.value), ...(b.lines ?? [])] });
  const summary = bars.map((b) => `${b.label} : ${format(b.value)}`).join(' ; ');
  return (
    <figure className="chart-figure" ref={tip.ref}>
      <svg
        className="chart"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${title}. ${summary}${reference ? `. ${reference.label} : ${format(reference.value)}` : ''}`}
      >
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
              <rect
                className="chart-hit hoverable"
                x={M.left + slot * i}
                y={M.top}
                width={slot}
                height={ph + LABEL_ZONE}
                fill="transparent"
                tabIndex={0}
                aria-label={`${b.label} : ${format(b.value)}`}
                onMouseMove={(e) => tip.show(e, content(b))}
                onMouseLeave={tip.hide}
                onFocus={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  tip.show({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 3 }, content(b));
                }}
                onBlur={tip.hide}
              />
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
      {tip.node}
    </figure>
  );
}
