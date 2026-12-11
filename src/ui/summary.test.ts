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
});
