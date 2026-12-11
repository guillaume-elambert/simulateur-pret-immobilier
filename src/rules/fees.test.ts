import { describe, expect, it } from 'vitest';
import { cents } from '../engine/cents';
import { departmentOf, existingDwellingFees, newDwellingFees } from './fees';

const base = { firstTimeBuyer: false, date: '2026-12-11' };
const fees = (price: number, insee: string, extra = {}) =>
  existingDwellingFees({ ...base, priceCents: cents(price), insee, ...extra })!;

// Origin of the expected values: hand calculation from the published scale/rates (2026-12-11), cross-checked with
// the totals of docs/rules-inventory.md §6 (which include a 1 420 € simulator flat rate for formalities).
describe('existing dwelling fees — golden cases', () => {
  it('200 000 €: emoluments 1 995,25 € HT (notaires.fr example)', () => {
    expect(fees(20_000_000, '06088').emolumentsHt).toBe(199_525);
  });
  it('Gironde 250 000 € at 5 %: DMTO 6,3185 % = 15 796,25 €, total 20 339,95 €', () => {
    const f = fees(25_000_000, '33063');
    expect(f.dmto).toBe(1_579_625);
    expect(f.total).toBe(2_033_995);
  });
  it('Alpes-Maritimes (06) 200 000 € at 4,50 %: total 15 627,60 €', () =>
    expect(fees(20_000_000, '06088').total).toBe(1_562_760));
  it('Indre (36) 150 000 € at 3,80 %: total 11 119,99 €', () =>
    expect(fees(15_000_000, '36044').total).toBe(1_111_999));
  it('first-time buyer is capped at 4,50 % in a 5 % département', () => {
    expect(fees(25_000_000, '33063', { firstTimeBuyer: true }).dmto).toBe(1_451_663); // 5,80665 % of 250 000 €
  });
  it('csi has a minimum', () => expect(fees(5_000_000, '33063').csi).toBe(5_000));
});

describe('validity and special regimes', () => {
  it('returns null (à confirmer) after the DMTO table expires', () => {
    expect(
      existingDwellingFees({ ...base, date: '2027-01-02', priceCents: cents(20_000_000), insee: '33063' }),
    ).toBeNull();
  });
  it('flags special-regime départements as unverified', () => {
    const f = fees(20_000_000, '73065');
    expect(f.confidence).toBe('unverified');
    expect(f.warnings).toContain('special_regime:73');
  });
  it('extracts the département from INSEE codes', () => {
    expect(departmentOf('73065')).toBe('73');
    expect(departmentOf('97105')).toBe('971');
    expect(departmentOf('2A004')).toBe('2A');
  });
});

describe('new dwelling fees (partial)', () => {
  const nf = (price: number, date = '2026-12-11') => newDwellingFees({ priceCents: cents(price), date })!;
  it('200 000 € incl. VAT: land registration tax 0,715 % x 166 666,67 € = 1 191,67 € (notaires.fr simulator, confirmed)', () => {
    expect(nf(20_000_000).dmto).toBe(119_167);
    expect(nf(20_000_000).csi).toBe(20_000);
  });
  it('100 000 € excl. VAT (120 000 € incl.): 715 € of duties, matching the 700 + 15 official example', () => {
    expect(nf(12_000_000).dmto).toBe(71_500);
  });
  it('is flagged partial and unverified: emoluments are never invented', () => {
    const f = nf(20_000_000);
    expect(f.partial).toBe(true);
    expect(f.confidence).toBe('unverified');
    expect(f.emolumentsHt).toBe(0);
    expect(f.warnings).toContain('emoluments_not_modelled');
    expect(f.total).toBe(119_167 + 20_000);
  });
  it('returns null (à confirmer) before the rule was first verified', () =>
    expect(nf(20_000_000, '2026-01-01')).toBeNull());
});
