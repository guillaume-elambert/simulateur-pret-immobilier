import { describe, expect, it } from 'vitest';
import { composeChartSvg, wrapLines, type ChartImageInput } from './chartImage';
import { assertWellFormed } from './wellFormed.testutil';

/** 6 px per character, 7 when bold: a stand-in for the browser's text measurement. */
const measure = (s: string, _px: number, bold?: boolean) => s.length * (bold ? 7 : 6);

const input = (over: Partial<ChartImageInput> = {}): ChartImageInput => ({
  title: 'Mensualité <par durée> & coût',
  chart: { markup: '<rect x="0" y="0" width="10" height="10" style="fill:#c00"/>', width: 420, height: 240 },
  legends: [
    [
      { label: 'Prêt bancaire', color: '#a33' },
      { label: 'Charges courantes', color: '#888', hatched: true },
    ],
  ],
  footer: 'Calculé le 13/12/2026 · Simulation indicative, ni conseil financier ni offre de prêt.',
  theme: {
    background: '#ffffff',
    foreground: '#222222',
    muted: '#777777',
    fontFamily: 'Inter, "Helvetica Neue", sans-serif',
  },
  measure,
  ...over,
});

describe('composeChartSvg', () => {
  it('is a well-formed, self-contained SVG with the title, chart, legend and footer', () => {
    const { svg, width, height } = composeChartSvg(input());
    assertWellFormed(svg);
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain(`width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"`);
    expect(svg).toContain('Mensualité &lt;par durée&gt; &amp; coût');
    expect(svg).toContain('Prêt bancaire');
    expect(svg).toContain('Charges courantes');
    expect(svg).toContain('Calculé le 13/12/2026');
    expect(svg).toContain('fill="#ffffff"'); // opaque background: readable on any page, in any theme
    expect(svg).toContain('font-family="Inter, &quot;Helvetica Neue&quot;, sans-serif"');
  });

  it('refers to no stylesheet, no CSS variable and no external resource', () => {
    const { svg } = composeChartSvg(input());
    expect(svg).not.toMatch(/var\(--/);
    expect(svg).not.toMatch(/<style|class=|href=|<image|<script|<foreignObject/);
  });

  it('scales a small chart up to a readable size and keeps the aspect ratio', () => {
    const { svg, width } = composeChartSvg(input());
    expect(width).toBeGreaterThanOrEqual(560);
    expect(svg).toMatch(/<g transform="translate\(20 [\d.]+\) scale\(1\.33\)">/);
    const wide = composeChartSvg(input({ chart: { markup: '', width: 900, height: 100 } }));
    expect(wide.svg).toContain('scale(1)');
    expect(wide.width).toBe(940);
  });

  it('hatches only what is hatched, and defines the pattern only then', () => {
    expect(composeChartSvg(input()).svg).toContain('<pattern id="hatch"');
    const plain = composeChartSvg(input({ legends: [[{ label: 'A', color: '#111' }]] })).svg;
    expect(plain).not.toContain('hatch');
  });

  it('wraps a long legend on several lines inside the width, and a long footer too', () => {
    const items = Array.from({ length: 12 }, (_, i) => ({ label: `Poste numéro ${i + 1}`, color: '#123' }));
    const one = composeChartSvg(input({ legends: [items.slice(0, 2)] }));
    const many = composeChartSvg(input({ legends: [items], footer: 'mot '.repeat(80) }));
    expect(many.height).toBeGreaterThan(one.height);
    for (const m of many.svg.matchAll(/<text x="([\d.]+)"[^>]*>/g))
      expect(Number(m[1])).toBeLessThan(many.width);
  });

  it('separates the legends of several rows and tolerates having none', () => {
    const two = composeChartSvg(
      input({ legends: [[{ label: 'A', color: '#111' }], [{ label: 'B', color: '#222' }]] }),
    );
    const none = composeChartSvg(input({ legends: [] }));
    assertWellFormed(two.svg);
    assertWellFormed(none.svg);
    expect(none.height).toBeLessThan(two.height);
  });

  it('escapes colours and labels, and is deterministic', () => {
    const evil = input({ legends: [[{ label: '"><script>x</script>', color: 'red" onload="x' }]] });
    const { svg } = composeChartSvg(evil);
    assertWellFormed(svg);
    expect(svg).not.toContain('<script>');
    expect(svg).not.toContain('onload="x"');
    expect(composeChartSvg(input())).toEqual(composeChartSvg(input()));
  });
});

describe('wrapLines', () => {
  it('breaks between words only, never loses a word, never returns zero lines', () => {
    const w = (s: string) => s.length * 6;
    const lines = wrapLines('un deux trois quatre cinq six sept', 60, w);
    expect(lines.join(' ')).toBe('un deux trois quatre cinq six sept');
    expect(lines.every((l) => w(l) <= 60 || !l.includes(' '))).toBe(true);
    expect(wrapLines('', 60, w)).toEqual(['']);
    expect(wrapLines('antidisestablishmentarianism', 60, w)).toEqual(['antidisestablishmentarianism']);
  });
});
