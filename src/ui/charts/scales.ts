/** Pure helpers for the SVG charts (no DOM): easy to test in Node. */

/** Smallest "nice" number (1, 2, 2.5, 5 x 10^k) that is >= `max`. Returns 1 for a non-positive input. */
export function niceCeil(max: number): number {
  if (!(max > 0)) return 1;
  const exp = Math.floor(Math.log10(max));
  const base = 10 ** exp;
  for (const m of [1, 2, 2.5, 5, 10]) {
    if (m * base >= max * (1 - 1e-12)) return m * base;
  }
  return 10 * base;
}

/**
 * Tick values from 0 to `top` (a niceCeil result) with a round step: 1 -> 0.2, 2 -> 0.5, 2.5 -> 0.5, 5 -> 1, 10 -> 2
 * (times the power of ten), so the labels read 0 / 500 / 1 000 / ... and never 625 or 1 875.
 */
export function ticks(top: number): number[] {
  const exp = Math.floor(Math.log10(top) + 1e-12);
  const mantissa = Math.round((top / 10 ** exp) * 10) / 10;
  const count = mantissa === 2 ? 4 : 5;
  return Array.from({ length: count + 1 }, (_, i) => (top * i) / count);
}

/** Linear map of `v` from [0, domainMax] to [0, size]; clamped, 0 when the domain is empty. */
export function scale(v: number, domainMax: number, size: number): number {
  if (!(domainMax > 0) || !(v > 0)) return 0;
  return Math.min(size, (v / domainMax) * size);
}

/** Segments of a stacked bar as `{x, width}` on a [0, size] axis; zero or negative values are dropped. */
export function stack(
  values: readonly number[],
  domainMax: number,
  size: number,
): { x: number; width: number; index: number }[] {
  const out: { x: number; width: number; index: number }[] = [];
  let x = 0;
  values.forEach((v, index) => {
    const width = scale(v, domainMax, size);
    if (width > 0) {
      out.push({ x, width, index });
      x += width;
    }
  });
  return out;
}
