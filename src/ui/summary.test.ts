import { describe, expect, it } from 'vitest';
import type { DurationRow } from '../engine/compute';
import { headlineRow } from './summary';

const row = (years: number) => ({ years }) as DurationRow;

describe('headlineRow', () => {
  it('picks the middle compared duration', () => {
    expect(headlineRow([10, 15, 20, 25, 30].map(row))?.years).toBe(20);
    expect(headlineRow([20, 25, 30].map(row))?.years).toBe(25);
    expect(headlineRow([15, 20].map(row))?.years).toBe(15);
    expect(headlineRow([25].map(row))?.years).toBe(25);
    expect(headlineRow([])).toBeUndefined();
  });
  it('falls back to the most advisable duration when the middle one breaks a limit', () => {
    const r = (years: number, ratio: number | null) =>
      ({
        years,
        creditCost: years,
        alerts: ratio === null ? [] : [{ code: 'debt_ratio', value: ratio, limit: 35 }],
      }) as unknown as DurationRow;
    expect(headlineRow([r(15, 39), r(20, 38.9), r(25, 36.5)])?.years).toBe(25);
    expect(headlineRow([r(15, 39), r(20, null), r(25, 36.5)])?.years).toBe(20);
  });
});
