import { describe, expect, it } from 'vitest';
import { changedPaths, flatten, merge3, settle, unflatten } from './merge';

const base = {
  name: 'Base',
  priceCents: 100,
  loans: [{ id: 'a', years: 20 }],
  bankDeferral: { enabled: true, items: { l1: { kind: 'none' }, l2: { kind: 'partial', months: 6 } } },
};
const edit = (over: Record<string, unknown>) => ({ ...base, ...over });

describe('flatten / unflatten', () => {
  it('round-trips nested objects, arrays and empty objects', () => {
    const v = { a: 1, b: { c: [1, 2], d: {} }, e: { f: { g: 'x' } } };
    expect(unflatten(flatten(v))).toEqual(v);
    expect([...flatten(v).keys()].sort()).toEqual(['a', 'b.c', 'b.d', 'e.f.g']);
  });
});

describe('merge3', () => {
  it('keeps both sides when they touched different fields', () => {
    const m = merge3(base, edit({ name: 'Mine' }), edit({ priceCents: 200 }));
    expect(m.conflicts).toEqual([]);
    expect(m.merged).toEqual(edit({ name: 'Mine', priceCents: 200 }));
    expect(m.fromTheirs).toEqual(['priceCents']);
  });

  it('merges inside nested objects, key by key', () => {
    const mine = edit({
      bankDeferral: {
        ...base.bankDeferral,
        items: { ...base.bankDeferral.items, l1: { kind: 'total', months: 3 } },
      },
    });
    const theirs = edit({
      bankDeferral: {
        ...base.bankDeferral,
        items: { ...base.bankDeferral.items, l2: { kind: 'partial', months: 9 } },
      },
    });
    const m = merge3(base, mine, theirs);
    expect(m.conflicts).toEqual([]);
    expect(m.merged.bankDeferral.items).toEqual({
      l1: { kind: 'total', months: 3 },
      l2: { kind: 'partial', months: 9 },
    });
  });

  it('takes a change both sides made identically, without a conflict', () => {
    const m = merge3(base, edit({ priceCents: 300 }), edit({ priceCents: 300 }));
    expect(m.conflicts).toEqual([]);
    expect(m.merged.priceCents).toBe(300);
  });

  it('reports a field both sides changed differently, and proposes theirs until settled', () => {
    const m = merge3(base, edit({ priceCents: 200, name: 'Mine' }), edit({ priceCents: 300 }));
    expect(m.conflicts).toEqual([{ path: 'priceCents', base: 100, mine: 200, theirs: 300 }]);
    expect(m.merged).toEqual(edit({ priceCents: 300, name: 'Mine' }));
    expect(settle(m, { priceCents: 'mine' })).toEqual(edit({ priceCents: 200, name: 'Mine' }));
    expect(settle(m, { priceCents: 'theirs' })).toEqual(edit({ priceCents: 300, name: 'Mine' }));
    expect(settle(m, {})).toEqual(edit({ priceCents: 300, name: 'Mine' }));
  });

  it('handles removed optional fields: removal by one side wins over no change by the other', () => {
    const withNotes: Record<string, unknown> = { ...base, notes: 'x' };
    const removed = merge3(withNotes, base as Record<string, unknown>, { ...withNotes, name: 'T' });
    expect(removed.merged).toEqual({ ...base, name: 'T' });
    expect('notes' in removed.merged).toBe(false);
    const removedVsEdited = merge3(withNotes, base as Record<string, unknown>, { ...withNotes, notes: 'y' });
    expect(removedVsEdited.conflicts).toEqual([{ path: 'notes', base: 'x', mine: undefined, theirs: 'y' }]);
  });

  it('treats an array as one value: both edited differently is a conflict', () => {
    const m = merge3(
      base,
      edit({ loans: [{ id: 'a', years: 25 }] }),
      edit({ loans: [{ id: 'a', years: 15 }] }),
    );
    expect(m.conflicts.map((c) => c.path)).toEqual(['loans']);
  });

  it('is the identity when nobody changed anything, and takes theirs when only they did', () => {
    expect(merge3(base, base, base)).toEqual({ merged: base, conflicts: [], fromTheirs: [] });
    const theirs = edit({ priceCents: 5, name: 'T' });
    expect(merge3(base, base, theirs)).toEqual({
      merged: theirs,
      conflicts: [],
      fromTheirs: ['name', 'priceCents'],
    });
  });

  it('lists the changed paths between two versions', () => {
    expect(changedPaths(base, edit({ name: 'x', priceCents: 1 }))).toEqual(['name', 'priceCents']);
    expect(changedPaths(base, base)).toEqual([]);
  });
});
