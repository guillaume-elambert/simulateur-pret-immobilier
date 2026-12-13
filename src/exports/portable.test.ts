import { describe, expect, it } from 'vitest';
import { buildExport, cloneWithNewIds, parseImport, planImport, serializeExport } from './portable';
import type { SimulationInput } from '../domain/simulation';

const A = '11111111-1111-4111-8111-111111111111';
const L = '22222222-2222-4222-8222-222222222222';
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;

const sim = (over: Partial<SimulationInput> = {}): SimulationInput => ({
  id: A,
  name: 'Appartement',
  usage: 'primary',
  communeInsee: '73065',
  propertyType: 'apartment',
  acquisition: 'existing',
  priceCents: 20_000_000,
  worksCents: 0,
  contributionCents: 2_000_000,
  loans: [{ id: L, kind: 'bank', amountMode: 'remaining', years: 20, annualRatePercent: 3.5 }],
  bankDeferral: { items: { [L]: { kind: 'partial', months: 6 }, 'aid:ptz': { kind: 'none' } } },
  ...over,
});

describe('JSON export / import', () => {
  it('round-trips the inputs unchanged', () => {
    const text = serializeExport(buildExport([sim()], '2026-12-13T10:00:00Z'));
    const r = parseImport(text);
    expect(r).toEqual({ ok: true, simulations: [sim()], issues: [] });
  });

  it('refuses derived fields on export', () => {
    const bad = { ...sim(), monthlyPayment: 1 } as unknown as SimulationInput;
    expect(() => buildExport([bad], 'x')).toThrow();
  });

  it('ignores derived top-level fields on import', () => {
    const file = {
      ...buildExport([sim()], 'x'),
      simulations: [{ ...sim(), zone: 'A', amount: 5, eligible: true }],
    };
    const r = parseImport(JSON.stringify(file));
    expect(r).toEqual({ ok: true, simulations: [sim()], issues: [] });
  });

  it('reports invalid simulations by position and field, without their values', () => {
    const file = { ...buildExport([sim()], 'x'), simulations: [sim(), { ...sim(), priceCents: -5 }, 7] };
    const r = parseImport(JSON.stringify(file));
    expect(r.ok && r.simulations).toHaveLength(1);
    expect(r.ok && r.issues).toEqual([
      { index: 1, name: 'Appartement', reason: 'invalid', paths: ['priceCents'] },
      { index: 2, reason: 'not_an_object', paths: [] },
    ]);
  });

  it('rejects other files, bad JSON and files from a newer version', () => {
    expect(parseImport('{nope')).toEqual({ ok: false, error: 'invalid_json' });
    expect(parseImport('[]')).toEqual({ ok: false, error: 'not_an_export' });
    expect(parseImport('{"format":"other","simulations":[]}')).toEqual({ ok: false, error: 'not_an_export' });
    const future = { ...buildExport([], 'x'), dataVersion: 99 };
    expect(parseImport(JSON.stringify(future))).toEqual({ ok: false, error: 'too_recent' });
  });

  it('never writes anything that looks like a secret or a result', () => {
    const text = serializeExport(buildExport([sim()], 'x'));
    for (const key of ['password', 'token', 'apiKey', 'secret', 'admin', 'monthlyPayment', 'zone"', 'taeg']) {
      expect(text.toLowerCase()).not.toContain(key.toLowerCase());
    }
  });
});

describe('planImport', () => {
  const none = new Map<string, SimulationInput>();

  it('creates new ids as they are', () => {
    expect(planImport([sim()], none, uuid, '(copie)')).toEqual({ create: [sim()], skipped: 0, copies: 0 });
  });

  it('skips a simulation already present with the same content, whatever the key order', () => {
    const reordered = Object.fromEntries(Object.entries(sim()).reverse()) as SimulationInput;
    const plan = planImport([reordered], new Map([[A, sim()]]), uuid, '(copie)');
    expect(plan).toEqual({ create: [], skipped: 1, copies: 0 });
  });

  it('imports a copy under new ids when the id exists with other content', () => {
    const plan = planImport([sim({ priceCents: 1 })], new Map([[A, sim()]]), uuid, '(copie)');
    expect(plan.copies).toBe(1);
    const copy = plan.create[0]!;
    expect(copy.id).not.toBe(A);
    expect(copy.name).toBe('Appartement (copie)');
    expect(copy.loans[0]!.id).not.toBe(L);
    expect(Object.keys(copy.bankDeferral!.items!).sort()).toEqual(['aid:ptz', copy.loans[0]!.id].sort());
  });

  it('treats an id repeated in the file like an id already stored', () => {
    const plan = planImport([sim(), sim(), sim({ priceCents: 2 })], none, uuid, '(copie)');
    expect(plan).toMatchObject({ skipped: 1, copies: 1 });
    expect(plan.create).toHaveLength(2);
  });
});

describe('cloneWithNewIds', () => {
  it('keeps the per-loan deferral attached to the loan', () => {
    const c = cloneWithNewIds(sim(), uuid, 'x');
    expect(c.bankDeferral!.items![c.loans[0]!.id]).toEqual({ kind: 'partial', months: 6 });
  });
});
