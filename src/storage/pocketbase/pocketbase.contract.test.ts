import { beforeAll, describe, expect, it } from 'vitest';
import { defineContract } from '../contract';
import { PocketBaseAdapter } from './adapter';
import { call, normalizeUrl } from './client';
import { diagnose } from './diagnose';
import { provision } from './provision';
import { DOCS, REVISIONS } from './schema';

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

  describe('provisioning and diagnosis', () => {
    it('reports a good connection', async () => {
      expect(await diagnose(url, key)).toEqual({
        ok: true,
        url: normalizeUrl(url, 'http:').ok ? url : '',
        schemaVersion: 1,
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
});
