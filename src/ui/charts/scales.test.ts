import { describe, expect, it } from 'vitest';
import { niceCeil, scale, stack, ticks } from './scales';

describe('chart scales', () => {
  it('niceCeil rounds up to 1, 2, 2.5, 5 or 10 times a power of ten', () => {
    expect([0, -3, NaN].map(niceCeil)).toEqual([1, 1, 1]);
    expect(niceCeil(1)).toBe(1);
    expect(niceCeil(1.1)).toBe(2);
    expect(niceCeil(2.3)).toBe(2.5);
    expect(niceCeil(4.9)).toBe(5);
    expect(niceCeil(5.1)).toBe(10);
    expect(niceCeil(1234)).toBe(2000);
    expect(niceCeil(23_000_000)).toBe(25_000_000);
    expect(niceCeil(250_000)).toBe(250_000);
  });
  it('ticks use a round step for every niceCeil result', () => {
    expect(ticks(100)).toEqual([0, 20, 40, 60, 80, 100]);
    expect(ticks(2000)).toEqual([0, 500, 1000, 1500, 2000]);
    expect(ticks(2500)).toEqual([0, 500, 1000, 1500, 2000, 2500]);
    expect(ticks(5000)).toEqual([0, 1000, 2000, 3000, 4000, 5000]);
    expect(ticks(10)).toEqual([0, 2, 4, 6, 8, 10]);
    expect(ticks(250000)).toEqual([0, 50000, 100000, 150000, 200000, 250000]);
  });
  it('scale maps, clamps and never returns NaN', () => {
    expect(scale(50, 100, 200)).toBe(100);
    expect(scale(500, 100, 200)).toBe(200);
    expect(scale(-5, 100, 200)).toBe(0);
    expect(scale(5, 0, 200)).toBe(0);
  });
  it('stack lays segments end to end and drops empty ones, keeping the original index', () => {
    const s = stack([30, 0, 20, -5, 50], 100, 400);
    expect(s).toEqual([
      { x: 0, width: 120, index: 0 },
      { x: 120, width: 80, index: 2 },
      { x: 200, width: 200, index: 4 },
    ]);
  });
});
