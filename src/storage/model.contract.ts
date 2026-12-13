import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { SimulationInput } from '../domain/simulation';
import type { StorageAdapter } from './adapter';

/**
 * Model-based test, identical for every engine: random sequences of operations are applied to the adapter and to a plain
 * in-memory model, and after EVERY step what the adapter answers must be what the model says. It finds the cases nobody
 * thought to write down (delete a deleted document, restore a live one, stale write after a restore, …).
 *
 * `fresh` gives an adapter on a store with no common values yet (the defaults are one row per store).
 */
type Op =
  | { op: 'put'; slot: number; stale: 'none' | 'ahead' | 'behind'; name: string; price: number }
  | { op: 'delete'; slot: number; stale: 'none' | 'ahead' | 'behind' }
  | { op: 'restore'; slot: number; stale: 'none' | 'ahead' | 'behind' }
  | { op: 'defaults'; stale: 'none' | 'ahead' | 'behind'; fee: number };

const SLOTS = 3;
const stale = fc.constantFrom('none', 'none', 'none', 'ahead', 'behind');
const opArb: fc.Arbitrary<Op> = fc.oneof(
  {
    weight: 5,
    arbitrary: fc.record({
      op: fc.constant('put' as const),
      slot: fc.nat(SLOTS - 1),
      stale,
      name: fc.string({ minLength: 1, maxLength: 12 }),
      price: fc.nat(500_000_00),
    }),
  },
  { weight: 2, arbitrary: fc.record({ op: fc.constant('delete' as const), slot: fc.nat(SLOTS - 1), stale }) },
  {
    weight: 2,
    arbitrary: fc.record({ op: fc.constant('restore' as const), slot: fc.nat(SLOTS - 1), stale }),
  },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('defaults' as const), stale, fee: fc.nat(500_000) }) },
);

interface ModelDoc {
  rev: number;
  name: string;
  price: number;
  deleted: boolean;
}

/** The revision to send: the right one, or one that is wrong in the given direction (never negative). */
const baseOf = (rev: number, s: 'none' | 'ahead' | 'behind') => {
  if (s === 'none') return rev;
  if (s === 'ahead') return rev + 1;
  return rev > 0 ? rev - 1 : rev + 2;
};

export function defineModelTest(label: string, fresh: () => Promise<StorageAdapter>, runs = 40) {
  describe(`model-based test (${label})`, () => {
    it('behaves like the model after every operation, for any sequence', async () => {
      await fc.assert(
        fc.asyncProperty(fc.array(opArb, { minLength: 1, maxLength: 25 }), async (ops) => {
          const a = await fresh();
          const ids: string[] = Array.from({ length: SLOTS }, () => crypto.randomUUID());
          const docs = new Map<string, ModelDoc>();
          let defaults: { rev: number; fee: number } | null = null;
          const sim = (id: string, d: Pick<ModelDoc, 'name' | 'price'>): SimulationInput => ({
            id,
            name: d.name,
            usage: 'primary',
            propertyType: 'apartment',
            acquisition: 'existing',
            priceCents: d.price,
            worksCents: 0,
            contributionCents: 0,
            loans: [],
          });
          const stamp = () => new Date().toISOString();

          for (const o of ops) {
            if (o.op === 'defaults') {
              const rev: number = defaults?.rev ?? 0;
              const base = baseOf(rev, o.stale);
              const r = await a.putDefaultsIfRev(base, { brokerFeeCents: o.fee }, stamp());
              expect(r.ok, `defaults base ${base} on rev ${rev}`).toBe(base === rev);
              if (r.ok) {
                expect(r.rev).toBe(rev + 1);
                defaults = { rev: rev + 1, fee: o.fee };
              } else {
                expect(r.current?.rev ?? 0).toBe(rev);
              }
              continue;
            }
            const id = ids[o.slot]!;
            const cur = docs.get(id);
            const rev = cur?.rev ?? 0;
            const base = baseOf(rev, o.stale);
            if (o.op === 'put') {
              const r = await a.putIfRev(id, base, sim(id, o), stamp());
              expect(r.ok, `put base ${base} on rev ${rev}`).toBe(base === rev);
              if (r.ok) {
                expect(r.rev).toBe(rev + 1);
                docs.set(id, { rev: rev + 1, name: o.name, price: o.price, deleted: false });
              } else {
                expect(r.current?.rev ?? 0).toBe(rev);
              }
            } else {
              const r = await (o.op === 'delete' ? a.softDelete : a.restore).call(a, id, base, stamp());
              const expected = cur !== undefined && base === rev;
              expect(r.ok, `${o.op} base ${base} on ${cur ? `rev ${rev}` : 'nothing'}`).toBe(expected);
              if (r.ok && cur) {
                expect(r.rev).toBe(rev + 1);
                docs.set(id, { ...cur, rev: rev + 1, deleted: o.op === 'delete' });
              }
            }
            // After every step, the document is what the model says.
            const got = await a.get(id);
            const m = docs.get(id);
            if (!m) expect(got).toBeNull();
            else {
              expect(got?.rev).toBe(m.rev);
              expect(got?.data.name).toBe(m.name);
              expect(got?.data.priceCents).toBe(m.price);
              expect(got?.deletedAt !== null).toBe(m.deleted);
            }
          }

          const live = (await a.list()).filter((s) => ids.includes(s.id));
          const trashed = (await a.listDeleted()).filter((s) => ids.includes(s.id));
          const want = (deleted: boolean) =>
            [...docs]
              .filter(([, d]) => d.deleted === deleted)
              .map(([id]) => id)
              .sort();
          expect(live.map((s) => s.id).sort()).toEqual(want(false));
          expect(trashed.map((s) => s.id).sort()).toEqual(want(true));
          const d = await a.getDefaults();
          if (!defaults) expect(d).toBeNull();
          else expect(d).toMatchObject({ rev: defaults.rev, data: { brokerFeeCents: defaults.fee } });
        }),
        { numRuns: runs },
      );
    }, 120_000);
  });
}
