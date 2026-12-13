import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { LocalAdapter } from './local';
import { defineSessionScenarios } from './session.contract';

// Each "device" is its own adapter object on the same IndexedDB: the same store, as two tabs would see it.
const name = `session-${Date.now()}`;
defineSessionScenarios('local', async () => new LocalAdapter(name));

describe('local change feed (other tabs)', () => {
  it('reports a write made through another adapter object, with its revision', async () => {
    const writer = new LocalAdapter(`feed-${Date.now()}`);
    const listener = new LocalAdapter(
      (writer as unknown as { channelName: string }).channelName.slice('sp-changes:'.length),
    );
    const seen: unknown[] = [];
    const stop = listener.subscribe((e) => seen.push(e));
    const id = crypto.randomUUID();
    await writer.putIfRev(
      id,
      0,
      {
        id,
        name: 'x',
        usage: 'primary',
        propertyType: 'house',
        acquisition: 'existing',
        priceCents: 1,
        worksCents: 0,
        contributionCents: 0,
        loans: [],
      },
      'x',
    );
    await new Promise((r) => setTimeout(r, 50));
    stop();
    expect(seen).toEqual([{ id, rev: 1 }]);
  });
});
