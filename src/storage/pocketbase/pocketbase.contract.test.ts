import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';
import { defineContract } from '../contract';
import { defineSessionScenarios } from '../session.contract';
import { defineOfflineScenarios } from '../offline.contract';
import { PocketBaseAdapter } from './adapter';
import { SimulationSession } from '../session';
import { call, normalizeUrl } from './client';
import { diagnose } from './diagnose';
import { provision } from './provision';
import { DOCS, MIGRATION_LIST, REVISIONS } from './schema';
import { definePocketBaseMigrationTests } from './pocketbase.migration.contract';
import { defineModelTest } from '../model.contract';

/**
 * Runs against a REAL PocketBase (ADR-013): set PB_URL, PB_ADMIN_EMAIL and PB_ADMIN_PASSWORD (a throw-away instance:
 * the data of the app's collections is wiped). Skipped without them, so `pnpm test` stays self-contained.
 */
const URL_ = process.env.PB_URL;
const EMAIL = process.env.PB_ADMIN_EMAIL ?? '';
const PASSWORD = process.env.PB_ADMIN_PASSWORD ?? '';

describe.skipIf(!URL_)('PocketBase (real instance)', () => {
  let key = '';
  const url = URL_ ?? '';

  /** Empties the app's collections but the witness row (superuser, test instance only). */
  async function wipe() {
    const auth = await call<{ token: string }>(
      url,
      'POST',
      '/api/collections/_superusers/auth-with-password',
      {
        body: { identity: EMAIL, password: PASSWORD },
      },
    );
    const headers = { authorization: auth.body.token };
    for (const [name, filter] of [
      [DOCS, 'kind != "probe"'],
      [REVISIONS, ''],
    ] as const) {
      for (;;) {
        const q = `perPage=200&skipTotal=1${filter ? `&filter=${encodeURIComponent(filter)}` : ''}`;
        const r = await call<{ items: { id: string }[] }>(
          url,
          'GET',
          `/api/collections/${name}/records?${q}`,
          { headers },
        );
        if (r.body.items.length === 0) break;
        await Promise.all(
          r.body.items.map((i) =>
            call(url, 'DELETE', `/api/collections/${name}/records/${i.id}`, { headers }),
          ),
        );
      }
    }
  }

  beforeAll(async () => {
    const p = await provision(url, EMAIL, PASSWORD, '2026-12-13T10:00:00Z');
    if (!p.ok) throw new Error(`provision failed: ${p.problem} ${p.detail ?? ''}`);
    key = p.key;
    await wipe();
  }, 60_000);

  defineContract(
    'pocketbase',
    async () => new PocketBaseAdapter(url, key),
    async () => {
      await wipe(); // the common values are one row per store
      return new PocketBaseAdapter(url, key);
    },
  );

  defineSessionScenarios('pocketbase', async () => new PocketBaseAdapter(url, key));
  defineOfflineScenarios('pocketbase', async () => new PocketBaseAdapter(url, key));

  defineModelTest(
    'pocketbase',
    async () => {
      await wipe();
      return new PocketBaseAdapter(url, key);
    },
    15,
  );

  describe('realtime', () => {
    const sim = (id: string) => ({
      id,
      name: 'Live',
      usage: 'primary' as const,
      propertyType: 'house' as const,
      acquisition: 'existing' as const,
      priceCents: 1,
      worksCents: 0,
      contributionCents: 0,
      loans: [],
    });
    const until = async (ok: () => boolean, ms = 5000) => {
      const end = Date.now() + ms;
      while (!ok() && Date.now() < end) await new Promise((r) => setTimeout(r, 50));
    };

    it('tells a subscriber about the writes of another device, with their revision', async () => {
      const writer = new PocketBaseAdapter(url, key);
      const seen: { id: string; rev: number }[] = [];
      const stop = new PocketBaseAdapter(url, key).subscribe((e) => seen.push(e));
      await new Promise((r) => setTimeout(r, 600)); // the subscription is made once the stream is open
      const id = crypto.randomUUID();
      await writer.putIfRev(id, 0, sim(id), 'x');
      await writer.putIfRev(id, 1, { ...sim(id), name: 'Live 2' }, 'x');
      await until(() => seen.filter((e) => e.id === id).length >= 2);
      stop();
      expect(seen.filter((e) => e.id === id)).toEqual([
        { id, rev: 1 },
        { id, rev: 2 },
      ]);
      expect(seen.some((e) => e.id === '__probe__')).toBe(false);
    });

    it('hears nothing with a wrong key', async () => {
      const seen: unknown[] = [];
      const stop = new PocketBaseAdapter(url, 'wrong-key-wrong-key').subscribe((e) => seen.push(e));
      await new Promise((r) => setTimeout(r, 600));
      const id = crypto.randomUUID();
      await new PocketBaseAdapter(url, key).putIfRev(id, 0, sim(id), 'x');
      await new Promise((r) => setTimeout(r, 800));
      stop();
      expect(seen).toEqual([]);
    });

    it('moves a simulation to another device live, end to end', async () => {
      const id = crypto.randomUUID();
      await new PocketBaseAdapter(url, key).putIfRev(id, 0, sim(id), 'x');
      const a = new SimulationSession(new PocketBaseAdapter(url, key), id);
      const bAdapter = new PocketBaseAdapter(url, key);
      const b = new SimulationSession(bAdapter, id);
      await Promise.all([a.load(), b.load()]);
      const stop = bAdapter.subscribe((e) => void b.onChange(e));
      await new Promise((r) => setTimeout(r, 600));
      a.edit({ name: 'Vu en direct' });
      await a.flush();
      await until(() => b.getState().data?.name === 'Vu en direct');
      stop();
      expect(b.getState().data?.name).toBe('Vu en direct');
      expect(b.getState().remote).toEqual(['name']);
    });
  });

  describe('provisioning and diagnosis', () => {
    it('reports a good connection', async () => {
      expect(await diagnose(url, key)).toEqual({
        ok: true,
        url: normalizeUrl(url, 'http:').ok ? url : '',
        schemaVersion: MIGRATION_LIST.length,
      });
    });

    it('tells a wrong key from an empty base', async () => {
      expect(await diagnose(url, 'not-the-key')).toEqual({ ok: false, problem: 'bad_key' });
    });

    it('reports an unreachable address and an address that is not PocketBase', async () => {
      expect(await diagnose('http://127.0.0.1:9', key)).toMatchObject({ ok: false, problem: 'unreachable' });
      expect(await diagnose('not a url', key)).toEqual({ ok: false, problem: 'invalid_url' });
    });

    it('refuses wrong superuser credentials without writing anything', async () => {
      const r = await provision(url, EMAIL, 'wrong-password', 'x');
      expect(r).toEqual({ ok: false, problem: 'bad_credentials' });
    });

    it('can be run again: the schema is kept, the key is replaced and the old one stops working', async () => {
      const adapter = new PocketBaseAdapter(url, key);
      const id = crypto.randomUUID();
      await adapter.putIfRev(
        id,
        0,
        {
          id,
          name: 'Keep',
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
      const again = await provision(url, EMAIL, PASSWORD, '2026-12-14T10:00:00Z');
      expect(again).toMatchObject({ ok: true, keyReplaced: true });
      if (!again.ok) return;
      expect(await diagnose(url, key)).toEqual({ ok: false, problem: 'bad_key' });
      expect((await new PocketBaseAdapter(url, again.key).get(id))?.data.name).toBe('Keep');
      key = again.key;
    }, 60_000);

    it('never leaks the key or the superuser password into what it stores', async () => {
      const adapter = new PocketBaseAdapter(url, key);
      const id = crypto.randomUUID();
      await adapter.putIfRev(
        id,
        0,
        {
          id,
          name: 'Leak',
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
      const stored = JSON.stringify((await adapter.get(id)) ?? {});
      expect(stored).not.toContain(key);
      expect(stored).not.toContain(PASSWORD);
    });
  });

  // Last: these rotate the access key of the shared test database, so nothing may run after them.
  definePocketBaseMigrationTests({ url, email: EMAIL, password: PASSWORD, wipe, key: () => key });
});
