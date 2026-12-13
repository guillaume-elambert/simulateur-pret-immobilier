import { xml } from './xml';

/**
 * A chart as a standalone picture (SVG, then PNG): title, the chart itself, its legend written out in the picture, and
 * a footer with the calculation date and the disclaimer, so that an exported image is as traceable as the other
 * exports (ADR-005). Pure: the caller supplies the chart's markup (styles already inlined) and a text measurer.
 */
export interface LegendItem {
  label: string;
  /** Resolved colour (no CSS variable): the picture cannot see the app's stylesheet. */
  color: string;
  /** Drawn with diagonal hatching (charges paid next to the loans), as in the app. */
  hatched?: boolean;
}

export interface ChartImageInput {
  title: string;
  /** Inner markup of the chart's `<svg>`, in a `width` x `height` coordinate space. */
  chart: { markup: string; width: number; height: number };
  /** One group per chart row; groups are separated by a little space. */
  legends: LegendItem[][];
  /** One line of text under the picture. */
  footer: string;
  /** Resolved colours and font of the theme in use at export time. */
  theme: { background: string; foreground: string; muted: string; fontFamily: string };
  /** Width in pixels of `text` at `px` pixels (bold when `bold`). */
  measure: (text: string, px: number, bold?: boolean) => number;
}

const PAD = 20;
const MIN_CHART_WIDTH = 560;
const TITLE_PX = 16;
const LEGEND_PX = 12;
const FOOTER_PX = 10;
const SWATCH = 12;
const LINE = 1.35;

/** Greedy line breaking at spaces (a word wider than the line stays whole: it is only a title or a caption). */
export function wrapLines(text: string, maxWidth: number, width: (s: string) => number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && width(next) > maxWidth) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

export function composeChartSvg(input: ChartImageInput): { svg: string; width: number; height: number } {
  const { title, chart, legends, footer, theme, measure } = input;
  const scale = Math.max(1, MIN_CHART_WIDTH / chart.width);
  const chartW = chart.width * scale;
  const chartH = chart.height * scale;
  const width = Math.round(chartW + 2 * PAD);
  const inner = width - 2 * PAD;

  const out: string[] = [];
  let y = PAD;

  const titleLines = wrapLines(title, inner, (s) => measure(s, TITLE_PX, true));
  for (const l of titleLines) {
    out.push(
      `<text x="${PAD}" y="${r(y + TITLE_PX)}" font-size="${TITLE_PX}" font-weight="700" fill="${xml(theme.foreground)}">${xml(l)}</text>`,
    );
    y += TITLE_PX * LINE;
  }
  y += 10;

  out.push(`<g transform="translate(${PAD} ${r(y)}) scale(${r(scale)})">${chart.markup}</g>`);
  y += chartH + 12;

  let usesHatch = false;
  legends.forEach((group, gi) => {
    if (gi > 0) y += 6;
    let x = PAD;
    const rowH = LEGEND_PX * LINE + 4;
    for (const item of group) {
      const w = SWATCH + 6 + measure(item.label, LEGEND_PX);
      if (x > PAD && x + w > PAD + inner) {
        x = PAD;
        y += rowH;
      }
      if (item.hatched) usesHatch = true;
      out.push(
        `<rect x="${r(x)}" y="${r(y + 1)}" width="${SWATCH}" height="${SWATCH}" rx="3" fill="${xml(item.color)}"${item.hatched ? ' fill-opacity="0.3"' : ''}/>`,
      );
      if (item.hatched) {
        out.push(
          `<rect x="${r(x)}" y="${r(y + 1)}" width="${SWATCH}" height="${SWATCH}" rx="3" fill="url(#hatch)"/>`,
        );
      }
      out.push(
        `<text x="${r(x + SWATCH + 6)}" y="${r(y + LEGEND_PX)}" font-size="${LEGEND_PX}" fill="${xml(theme.foreground)}">${xml(item.label)}</text>`,
      );
      x += w + 18;
    }
    y += rowH;
  });
  if (legends.length) y += 6;

  y += 4;
  out.push(
    `<line x1="${PAD}" x2="${width - PAD}" y1="${r(y)}" y2="${r(y)}" stroke="${xml(theme.muted)}" stroke-opacity="0.4"/>`,
  );
  y += 8;
  for (const l of wrapLines(footer, inner, (s) => measure(s, FOOTER_PX))) {
    out.push(
      `<text x="${PAD}" y="${r(y + FOOTER_PX)}" font-size="${FOOTER_PX}" fill="${xml(theme.muted)}">${xml(l)}</text>`,
    );
    y += FOOTER_PX * LINE;
  }
  y += PAD;
  const height = Math.round(y);

  const defs = usesHatch
    ? `<defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="${xml(theme.muted)}" stroke-width="3"/></pattern></defs>`
    : '';
  const svg =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${xml(title)}" font-family="${xml(theme.fontFamily)}">` +
    `<title>${xml(title)}</title>${defs}<rect width="${width}" height="${height}" fill="${xml(theme.background)}"/>${out.join('')}</svg>\n`;
  return { svg, width, height };
}

const r = (n: number) => Math.round(n * 100) / 100;
