import { describe, expect, it } from 'vitest';
import { toneOf } from './layout';

describe('toneOf', () => {
  it('is deterministic and stays in 0..4', () => {
    const id = '69834ec3-dffa-4bd8-8020-19ed562029a6';
    expect(toneOf(id)).toBe(toneOf(id));
    for (const x of ['a', 'b', id, crypto.randomUUID(), '']) {
      const t = toneOf(x);
      expect(Number.isInteger(t) && t >= 0 && t <= 4).toBe(true);
    }
  });
  it('spreads different ids over several colours', () => {
    const tones = new Set(Array.from({ length: 40 }, (_, i) => toneOf(`sim-${i}`)));
    expect(tones.size).toBeGreaterThanOrEqual(3);
  });
});
