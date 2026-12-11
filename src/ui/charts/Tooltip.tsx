import { useCallback, useRef, useState, type MouseEvent, type ReactNode } from 'react';

export interface TipContent {
  title: string;
  lines: string[];
  /** One row per part of a stacked column: swatch, label, amount. */
  items?: { label: string; value: string; tone: number }[];
  /** Colour slot of the hovered part, shown as a swatch. */
  tone?: number;
}

/**
 * Hover (and keyboard focus) details for the parts of an SVG chart. The tooltip is a plain element placed over the
 * figure; the same information is always available in the legend, the table or the chart's text alternative, so it is a
 * convenience, never the only way to read a value.
 */
export function useChartTip() {
  const ref = useRef<HTMLElement>(null);
  const [tip, setTip] = useState<{ x: number; y: number; content: TipContent } | null>(null);
  const show = useCallback((e: MouseEvent | { clientX: number; clientY: number }, content: TipContent) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    setTip({ x: e.clientX - box.left, y: e.clientY - box.top, content });
  }, []);
  const hide = useCallback(() => setTip(null), []);
  const node: ReactNode = tip && (
    <div
      className="chart-tip"
      role="tooltip"
      // Flip to the left of the pointer in the right half so the box never leaves the figure.
      style={{
        left: tip.x,
        top: tip.y,
        transform: `translate(${tip.x > (ref.current?.clientWidth ?? 0) / 2 ? 'calc(-100% - 12px)' : '12px'}, -50%)`,
      }}
    >
      <strong>
        {tip.content.tone !== undefined && (
          <span className={`swatch seg-${tip.content.tone % 5}`} aria-hidden="true" />
        )}{' '}
        {tip.content.title}
      </strong>
      {tip.content.items?.map((it) => (
        <span key={it.label} className="chart-tip-row">
          <span className={`swatch seg-${it.tone % 5}`} aria-hidden="true" />
          <span>{it.label}</span>
          <strong className="num">{it.value}</strong>
        </span>
      ))}
      {tip.content.lines.map((l) => (
        <span key={l}>{l}</span>
      ))}
    </div>
  );
  return { ref, show, hide, node };
}
