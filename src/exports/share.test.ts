import { deflateSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { decodeShare, encodeShare, MAX_JSON_BYTES, shareUrl, SHARE_PREFIX } from './share';
import { qrMatrix, qrPath } from './qr';
import type { SimulationInput } from '../domain/simulation';

const A = '11111111-1111-4111-8111-111111111111';
const L = '22222222-2222-4222-8222-222222222222';
const sim: SimulationInput = {
  id: A,
  name: 'Appartement à Chambéry',
  notes: 'Visite samedi — étage 3',
  usage: 'primary',
  communeInsee: '73065',
  propertyType: 'apartment',
  acquisition: 'existing',
  priceCents: 25_000_000,
  worksCents: 0,
  contributionCents: 3_000_000,
  netMonthlyIncomeCents: 500_000,
  loans: [{ id: L, kind: 'bank', amountMode: 'remaining', years: 20, annualRatePercent: 3.4 }],
};
const payloadOf = (s: SimulationInput) => {
  const e = encodeShare(s);
  if (!e.ok) throw new Error('too long');
  return e.payload;
};

describe('share link', () => {
  it('round-trips a simulation, accents included', () => {
    const r = decodeShare(payloadOf(sim));
    expect(r).toEqual({ ok: true, simulations: [sim], issues: [] });
  });

  it('is short enough for a QR code, and URL-safe', () => {
    const p = payloadOf(sim);
    expect(p.length).toBeLessThan(500);
    expect(p).toMatch(/^1\.[A-Za-z0-9_-]+$/);
  });

  it('lives in the fragment and drops what was in the page address', () => {
    const url = shareUrl('1.abc', 'https://example.org/app/?x=1#/sim/9/results');
    expect(url).toBe('https://example.org/app/#/shared/1.abc');
  });

  it('refuses a link whose payload has no version prefix or is not base64url', () => {
    expect(decodeShare('abc')).toEqual({ ok: false, error: 'bad_link' });
    expect(decodeShare(`${SHARE_PREFIX}a b`)).toEqual({ ok: false, error: 'bad_link' });
    expect(decodeShare(`${SHARE_PREFIX}!!!`)).toEqual({ ok: false, error: 'bad_link' });
  });

  it('refuses data that is not deflate data', () => {
    expect(decodeShare(`${SHARE_PREFIX}AAAAAAAA`).ok).toBe(false);
  });

  it('refuses a payload that expands past the limit (decompression bomb)', () => {
    const bomb = deflateSync(strToU8('0'.repeat(MAX_JSON_BYTES * 4)), { level: 9 });
    const p =
      SHARE_PREFIX +
      btoa(String.fromCharCode(...bomb))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
    expect(p.length).toBeLessThan(12_000);
    expect(decodeShare(p)).toEqual({ ok: false, error: 'bad_link' });
  });

  it('applies the import rules: derived fields ignored, invalid content reported', () => {
    const forged = (json: unknown) => {
      const bytes = deflateSync(strToU8(JSON.stringify(json)));
      return (
        SHARE_PREFIX +
        btoa(String.fromCharCode(...bytes))
          .replace(/\+/g, '-')
          .replace(/\//g, '_')
          .replace(/=+$/, '')
      );
    };
    const env = (s: unknown) => ({
      format: 'simulateur-pret-immobilier',
      dataVersion: 1,
      exportedAt: '',
      simulations: [s],
    });
    expect(decodeShare(forged(env({ ...sim, zone: 'A', monthlyPayment: 1 })))).toEqual({
      ok: true,
      simulations: [sim],
      issues: [],
    });
    const bad = decodeShare(forged(env({ ...sim, priceCents: -1 })));
    expect(bad.ok && bad.simulations).toEqual([]);
    expect(bad.ok && bad.issues[0]?.paths).toEqual(['priceCents']);
    expect(decodeShare(forged({ hello: 1 }))).toEqual({ ok: false, error: 'not_an_export' });
  });

  it('carries no credential or result', () => {
    const p = payloadOf(sim);
    expect(decodeShare(p).ok).toBe(true);
    const json = JSON.stringify(decodeShare(p)).toLowerCase();
    for (const k of ['password', 'token', 'secret', 'apikey', 'monthlypayment'])
      expect(json).not.toContain(k);
  });
});

describe('QR', () => {
  it('builds a square matrix with the three finder patterns, and a path for it', async () => {
    const m = await qrMatrix('https://example.org/#/shared/1.abc');
    expect(m.length).toBeGreaterThanOrEqual(21);
    expect(m.every((row) => row.length === m.length)).toBe(true);
    // Top-left finder pattern: 7x7 dark border.
    expect(m[0]!.slice(0, 7).every(Boolean)).toBe(true);
    expect(m[0]![m.length - 1]).toBe(true);
    expect(m[m.length - 1]![0]).toBe(true);
    expect(qrPath(m)).toMatch(/^M\d+ \d+h\d+v1h-\d+z/);
  });
});
