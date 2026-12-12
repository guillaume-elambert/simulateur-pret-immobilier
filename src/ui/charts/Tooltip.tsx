import { useCallback, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export interface TipContent {
  title: string;
  lines: string[];
  /** One row per part of a stacked column: swatch, label, amount. */
  items?: { label: string; value: string; tone: number; className?: string }[];
  /** Colour slot of the hovered part, shown as a swatch. */
  tone?: number;
}

const GAP = 14;
const EDGE = 8;

/**
 * Hover (and keyboard focus) details for the parts of every chart: the single tooltip component of the app.
 * It is drawn in a portal with fixed coordinates, so it can go beyond the chart (and its card) and is never squeezed:
 * its width only depends on its content, capped by the width of the chart. It sits to the right of the pointer, or to
 * the left when there is no room, and is kept inside the window. The same information is always available in the
 * legend, the table or the chart's text alternative, so it is a convenience, never the only way to read a value.
 */
export function useChartTip() {
  const ref = useRef<HTMLElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ x: number; y: number; maxWidth: number; content: TipContent } | null>(
    null,
  );
  // Inside a modal window (full screen) the tooltip must live in that window: the top layer hides the rest of the page.
  const [host, setHost] = useState<HTMLElement>(document.body);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const show = useCallback((e: MouseEvent | { clientX: number; clientY: number }, content: TipContent) => {
    const width = ref.current?.getBoundingClientRect().width ?? 320;
    setHost(ref.current?.closest<HTMLElement>('dialog') ?? document.body);
    setTip({ x: e.clientX, y: e.clientY, maxWidth: Math.min(width, 384), content });
  }, []);
  const hide = useCallback(() => {
    setTip(null);
    setPos(null);
  }, []);
  useLayoutEffect(() => {
    const el = box.current;
    if (!tip || !el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let left = tip.x + GAP;
    if (left + w > window.innerWidth - EDGE) left = tip.x - GAP - w;
    left = Math.max(EDGE, left);
    const top = Math.min(Math.max(EDGE, tip.y - h / 2), Math.max(EDGE, window.innerHeight - h - EDGE));
    setPos({ left, top });
  }, [tip]);
  const node: ReactNode =
    tip &&
    createPortal(
      <div
        ref={box}
        className="chart-tip"
        role="tooltip"
        style={{
          maxWidth: tip.maxWidth,
          transform: `translate(${pos?.left ?? 0}px, ${pos?.top ?? 0}px)`,
          visibility: pos ? 'visible' : 'hidden',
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
            <span className={`swatch ${it.className ?? `seg-${it.tone % 5}`}`} aria-hidden="true" />
            <span>{it.label}</span>
            <strong className="num">{it.value}</strong>
          </span>
        ))}
        {tip.content.lines.map((l) => (
          <span key={l}>{l}</span>
        ))}
      </div>,
      host,
    );
  return { ref, show, hide, node };
}
