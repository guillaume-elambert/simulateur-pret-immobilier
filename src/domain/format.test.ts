import { describe, expect, it } from 'vitest';
import { CURRENT_FORMAT, readDefaults, readSimulation, upcast, type DataFormat } from './format';
import type { SimulationInput } from './simulation';

const current: SimulationInput = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Appart',
  usage: 'primary',
  propertyType: 'apartment',
  acquisition: 'existing',
  priceCents: 20_000_000,
  worksCents: 0,
  contributionCents: 1_000_000,
  loans: [],
};

const without = (o: object, ...keys: string[]) =>
  Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

/** A pretend history: v1 stored `legacyPrice`, v2 renamed it `priceCents`, v3 renamed `title` to `name`. */
const history: DataFormat = {
  version: 3,
  upcasters: {
    1: ({ legacyPrice, ...rest }) => ({ ...rest, priceCents: legacyPrice }),
    2: ({ title, ...rest }) => ({ ...rest, name: title }),
  },
};
const rest = without(current, 'priceCents', 'name');
const v1 = { ...rest, title: 'Appart', legacyPrice: 20_000_000 };
const v2 = { ...rest, title: 'Appart', priceCents: 20_000_000 };

describe('readSimulation', () => {
  it('accepts a current document unchanged', () => {
    expect(readSimulation(current, 1)).toEqual({ ok: true, data: current });
  });

  it('runs every upcaster from the stored version up to the current one, in order', () => {
    expect(readSimulation(v1, 1, history)).toEqual({ ok: true, data: current });
    expect(readSimulation(v2, 2, history)).toEqual({ ok: true, data: current });
    expect(readSimulation(current, 3, history)).toEqual({ ok: true, data: current });
  });

  it('does not modify the stored document it was given', () => {
    const copy = structuredClone(v1);
    readSimulation(v1, 1, history);
    expect(v1).toEqual(copy);
  });

  it('refuses a document written by a newer version, without trying to read it', () => {
    expect(readSimulation(current, 4, history)).toEqual({ ok: false, reason: 'too_recent', paths: [] });
  });

  it('refuses what is not valid for the version it claims, naming the fields', () => {
    const r = readSimulation({ ...current, priceCents: -5, zone: 'A' }, 1);
    expect(r).toMatchObject({ ok: false, reason: 'invalid' });
    expect(r.ok ? [] : r.paths).toEqual(expect.arrayContaining(['priceCents']));
    // An old document read as if it were current is invalid, not silently "repaired".
    expect(readSimulation(v1, 3, history)).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('refuses a missing, zero, fractional or textual version and a non-object body', () => {
    for (const v of [undefined, null, 0, -1, 1.5, '1', NaN]) {
      expect(readSimulation(current, v)).toMatchObject({
        ok: false,
        reason: 'invalid',
        paths: ['dataVersion'],
      });
    }
    for (const body of [null, 'x', 3, [], undefined]) {
      expect(readSimulation(body, 1)).toMatchObject({ ok: false, reason: 'invalid', paths: ['(root)'] });
    }
  });

  it('reports an upcaster that throws as an invalid document instead of crashing', () => {
    const broken: DataFormat = {
      version: 2,
      upcasters: {
        1: () => {
          throw new Error('boom');
        },
      },
    };
    expect(readSimulation(current, 1, broken)).toMatchObject({
      ok: false,
      reason: 'invalid',
      paths: ['(upcast)'],
    });
  });

  it('treats a step without an upcaster as "nothing to change"', () => {
    expect(readSimulation(current, 1, { version: 4, upcasters: {} })).toEqual({ ok: true, data: current });
  });
});

describe('readDefaults', () => {
  it('reads common values and rejects project data', () => {
    expect(readDefaults({ brokerFeeCents: 200_000 }, 1)).toEqual({
      ok: true,
      data: { brokerFeeCents: 200_000 },
    });
    expect(readDefaults({ priceCents: 1 }, 1)).toMatchObject({ ok: false, reason: 'invalid' });
  });
  it('upgrades partial documents with the same upcasters', () => {
    const fmt: DataFormat = {
      version: 2,
      upcasters: { 1: (r) => ('oldFee' in r ? { brokerFeeCents: r.oldFee } : r) },
    };
    expect(readDefaults({ oldFee: 5 }, 1, fmt)).toEqual({ ok: true, data: { brokerFeeCents: 5 } });
    expect(readDefaults({}, 1, fmt)).toEqual({ ok: true, data: {} });
  });
});

describe('upcast', () => {
  it('is the identity at the current version and for the shipped format', () => {
    expect(upcast(current, CURRENT_FORMAT.version)).toBe(current);
    expect(CURRENT_FORMAT.version).toBeGreaterThanOrEqual(1);
  });
});
