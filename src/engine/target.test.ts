import { describe, expect, it } from 'vitest';
import { resolveTarget } from './target';

describe('resolveTarget', () => {
  it('reads a ratio as the total debt ratio: 30 % of 5 000 € with 200 € of debt leaves 1 300 €', () => {
    const r = resolveTarget({ kind: 'ratio', percent: 30 }, 500_000, 20_000, 35);
    expect(r.cents).toBe(130_000);
    expect(r.equivalentRatioPercent).toBeCloseTo(30, 10);
    expect(r.capped).toBe(false);
  });
  it('shows the ratio matching an amount: 1 600 € on 5 000 € with 200 € of debt = 36 %... capped at 35 %', () => {
    const r = resolveTarget({ kind: 'euros', cents: 160_000 }, 500_000, 20_000, 35);
    expect(r.capCents).toBe(155_000);
    expect(r.cents).toBe(155_000);
    expect(r.capped).toBe(true);
    expect(r.equivalentRatioPercent).toBeCloseTo(35, 10);
  });
  it('never exceeds the maximum ratio, for either kind of target', () => {
    expect(resolveTarget({ kind: 'ratio', percent: 50 }, 400_000, 0, 35).cents).toBe(140_000);
    expect(resolveTarget({ kind: 'euros', cents: 999_999 }, 400_000, 0, 35).cents).toBe(140_000);
  });
  it('cannot convert a ratio without income, and has no cap', () => {
    const r = resolveTarget({ kind: 'ratio', percent: 30 }, 0, 0, 35);
    expect(r.cents).toBeNull();
    expect(r.capCents).toBeNull();
    const e = resolveTarget({ kind: 'euros', cents: 100_000 }, 0, 0, 35);
    expect(e.cents).toBe(100_000);
    expect(e.equivalentRatioPercent).toBeNull();
  });
  it('ignores a missing target and a target already eaten by existing debt', () => {
    expect(resolveTarget(undefined, 500_000, 0, 35).cents).toBeNull();
    expect(resolveTarget({ kind: 'ratio', percent: 10 }, 500_000, 60_000, 35).cents).toBeNull();
  });
});
