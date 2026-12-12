import { describe, expect, it } from 'vitest';
import { averageRate, defaultInsuranceRate } from './loanDefaults';

describe('average loan rate by term (Banque de France, 3e trimestre 2026)', () => {
  it('picks the usury category of the term: < 10, 10 to < 20, 20 and more', () => {
    expect(averageRate(9, '2026-12-12').value).toBe(3.07);
    expect(averageRate(10, '2026-12-12').value).toBe(3.51);
    expect(averageRate(19, '2026-12-12').value).toBe(3.51);
    expect(averageRate(20, '2026-12-12').value).toBe(4.05);
    expect(averageRate(25, '2026-12-12').value).toBe(4.05);
  });
  it('is secondary (effective rate, not nominal) and proposes nothing outside the encoded quarter', () => {
    expect(averageRate(20, '2026-12-12').confidence).toBe('secondary');
    expect(averageRate(20, '2027-01-02').value).toBeNull();
    expect(averageRate(20, '2026-09-30').value).toBeNull();
  });
});

describe('default borrower insurance rate', () => {
  it('is a secondary value (no official source), sourced from three non-official pages', () => {
    const d = defaultInsuranceRate('2026-12-12');
    expect(d.value).toBe(0.3);
    expect(d.confidence).toBe('secondary');
  });
});
