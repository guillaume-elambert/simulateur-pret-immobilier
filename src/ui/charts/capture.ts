import { composeChartSvg, type LegendItem } from '../../exports/chartImage';

/**
 * Turns the chart on screen into a picture. The chart is styled by the app's stylesheet and theme variables, which a
 * standalone file cannot see, so every drawn element gets its *computed* presentation properties written inline, in
 * the theme in use at that moment (what you see is what you export). Interactive parts (hover areas, focus) are
 * dropped. Browser only; the layout of the picture itself is the pure `composeChartSvg`.
 */
const PROPS = [
  'fill',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-dasharray',
  'stroke-linejoin',
  'stroke-linecap',
  'opacity',
  'font-family',
  'font-size',
  'font-weight',
  'text-anchor',
  'paint-order',
] as const;
const COLOR_PROPS = new Set(['fill', 'stroke']);
const SVG_NS = 'http://www.w3.org/2000/svg';

const pixel = document.createElement('canvas');
pixel.width = pixel.height = 1;
const ctx = pixel.getContext('2d', { willReadFrequently: true });
const colorCache = new Map<string, string>();

/** Any CSS colour (rgb, hex, `color(srgb …)` from `color-mix`, …) as plain `#rrggbb` or `rgba(…)`. */
export function resolveColor(css: string): string {
  const key = css.trim();
  if (!key || key === 'none' || key === 'transparent') return key || 'none';
  const hit = colorCache.get(key);
  if (hit) return hit;
  let out = key;
  if (ctx) {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = '#000';
    ctx.fillStyle = key;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data as unknown as number[];
    out =
      a === 255
        ? `#${[r, g, b].map((v) => v!.toString(16).padStart(2, '0')).join('')}`
        : `rgba(${r}, ${g}, ${b}, ${Math.round((a! / 255) * 100) / 100})`;
  }
  colorCache.set(key, out);
  return out;
}

/** Writes the computed presentation of `live` onto its clone `copy`. */
function freeze(live: Element, copy: Element) {
  const cs = getComputedStyle(live);
  const style = PROPS.map((p) => {
    const v = cs.getPropertyValue(p);
    return v ? `${p}:${COLOR_PROPS.has(p) ? resolveColor(v) : v}` : '';
  })
    .filter(Boolean)
    .join(';');
  for (const a of [...copy.attributes]) copy.removeAttribute(a.name);
  copy.setAttribute('style', style);
  // Geometry attributes were removed above with everything else: put them back from the live element.
  for (const a of [...live.attributes]) {
    if (!['class', 'style', 'tabindex', 'aria-label', 'role', 'stroke', 'stroke-width'].includes(a.name)) {
      copy.setAttribute(a.name, a.value);
    }
  }
}

export interface CapturedChart {
  svg: string;
  width: number;
  height: number;
}

/** The picture of the chart held by `figure` (its `<svg>` and its legends), with title and footer. */
export function captureChart(figure: HTMLElement, title: string, footer: string): CapturedChart | null {
  const live = figure.querySelector<SVGSVGElement>('svg.chart');
  if (!live) return null;
  const copy = live.cloneNode(true) as SVGSVGElement;
  copy.querySelectorAll('.chart-hit').forEach((n) => n.remove());
  // Elements removed from the clone must be removed from the walk too: pair by position in the cleaned clone.
  const liveKept = [...live.querySelectorAll('*')].filter((n) => !n.classList.contains('chart-hit'));
  const copyAll = [...copy.querySelectorAll('*')];
  liveKept.forEach((n, i) => copyAll[i] && freeze(n, copyAll[i]!));

  const box = live.viewBox.baseVal;
  const serializer = new XMLSerializer();
  const markup = [...copy.childNodes]
    .map((n) => serializer.serializeToString(n).replace(` xmlns="${SVG_NS}"`, ''))
    .join('');

  const legends = [...figure.querySelectorAll('ul.legend')].map((ul): LegendItem[] =>
    [...ul.querySelectorAll('li')].map((li) => {
      const sw = li.querySelector('.swatch');
      const s = sw ? getComputedStyle(sw) : null;
      return {
        label: (li.textContent ?? '').replace(/\s+/g, ' ').trim(),
        color: resolveColor(
          s?.backgroundColor && s.backgroundColor !== 'rgba(0, 0, 0, 0)'
            ? s.backgroundColor
            : getComputedStyle(document.documentElement).getPropertyValue('--muted') || '#888',
        ),
        hatched: !!s && s.backgroundImage !== 'none',
      };
    }),
  );

  const root = getComputedStyle(document.documentElement);
  const theme = {
    background: resolveColor(root.getPropertyValue('--surface') || '#fff'),
    foreground: resolveColor(root.getPropertyValue('--fg') || '#000'),
    muted: resolveColor(root.getPropertyValue('--muted') || '#777'),
    fontFamily: getComputedStyle(document.body).fontFamily,
  };
  const text = document.createElement('canvas').getContext('2d')!;
  const measure = (s: string, px: number, bold = false) => {
    text.font = `${bold ? '700 ' : ''}${px}px ${theme.fontFamily}`;
    return text.measureText(s).width;
  };
  return composeChartSvg({
    title,
    chart: { markup, width: box.width, height: box.height },
    legends,
    footer,
    theme,
    measure,
  });
}

/** Rasterises the SVG picture at `pixelRatio` times its size. */
export async function svgToPng(c: CapturedChart, pixelRatio = 2): Promise<Blob> {
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(c.svg)}`;
  const img = new Image();
  img.decoding = 'async';
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('svg_not_rendered'));
    img.src = url;
  });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(c.width * pixelRatio);
  canvas.height = Math.round(c.height * pixelRatio);
  const g = canvas.getContext('2d')!;
  g.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('png_failed'))), 'image/png'),
  );
}
