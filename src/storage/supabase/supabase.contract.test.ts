import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';
import { defineContract } from '../contract';
import { defineModelTest } from '../model.contract';
import { defineOfflineScenarios } from '../offline.contract';
import { generateSecret } from '../secrets';
import { defineSessionScenarios } from '../session.contract';
import { SimulationSession } from '../session';
import { sha256Hex } from '../sha256';
import { SupabaseAdapter } from './adapter';
import { request } from './client';
import { diagnose } from './diagnose';
import { prepareDatabase } from './prepare';
import { DOCS, MIGRATION_LIST, REVISIONS, setupScript, topicOf } from './schema';
import { defineSupabaseMigrationTests } from './supabase.migration.contract';
import { psql, until } from './testkit';

/**
 * Runs against a REAL local Supabase stack (ADR-013): SUPABASE_URL, SUPABASE_ANON_KEY (the public key) and
 * SUPABASE_DB_URL (a direct Postgres URL, what the SQL editor of the dashboard would use). Throw-away stack only: the
 * app's tables are wiped. Skipped without them, so `pnpm test` stays self-contained.
 */
const URL_ = process.env.SUPABASE_URL;
const APIKEY = process.env.SUPABASE_ANON_KEY ?? '';
const DB_URL = process.env.SUPABASE_DB_URL ?? '';

describe.skipIf(!URL_ || !DB_URL)('Supabase (real stack)', () => {
  const url = URL_ ?? '';
  let key = generateSecret();
  const admin = generateSecret();

  /** What the owner does once in the SQL editor. */
  async function setup(k: string, a: string) {
    psql(DB_URL, setupScript(await sha256Hex(k), await sha256Hex(a), await topicOf(k)));
    key = k;
  }
  const wipe = async () => void psql(DB_URL, `truncate public.${DOCS}, public.${REVISIONS}`);
  const make = async () => new SupabaseAdapter(url, APIKEY, key);

  beforeAll(async () => {
    // From nothing, so that a layout left by an earlier version of the migrations is never what is tested.
    psql(
      DB_URL,
      `drop table if exists public.${DOCS}, public.${REVISIONS} cascade; drop schema if exists private cascade`,
    );
    await setup(key, admin);
    const p = await prepareDatabase(url, APIKEY, key, admin);
    if (!p.ok) throw new Error(`prepare failed: ${p.problem} ${p.detail ?? ''}`);
    await wipe();
  }, 120_000);

  defineContract('supabase', make, async () => {
    await wipe();
    return make();
  });
  defineSessionScenarios('supabase', make);
  defineOfflineScenarios('supabase', make);
  defineModelTest(
    'supabase',
    async () => {
      await wipe();
      return make();
    },
    15,
  );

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

  /** Each announcement comes twice (see `subscribe`): what matters here is which ones, in which order. */
  const once = (xs: { id: string; rev: number }[]) =>
    xs.filter((e, i) => xs.findIndex((f) => f.id === e.id && f.rev === e.rev) === i);

  describe('change feed (Broadcast)', () => {
    it('tells a subscriber about the writes of another device, with their revision', async () => {
      const seen: { id: string; rev: number }[] = [];
      const stop = (await make()).subscribe((e) => seen.push(e));
      await new Promise((r) => setTimeout(r, 1500)); // the channel is joined once the socket is open
      const id = crypto.randomUUID();
      const writer = await make();
      await writer.putIfRev(id, 0, sim(id), 'x');
      await writer.putIfRev(id, 1, { ...sim(id), name: 'Live 2' }, 'x');
      await until(() => seen.filter((e) => e.id === id).length >= 2, 8000);
      stop();
      expect(once(seen.filter((e) => e.id === id))).toEqual([
        { id, rev: 1 },
        { id, rev: 2 },
      ]);
    });

    it('repeats an announcement once, after the write is visible', async () => {
      const seen: number[] = [];
      const id = crypto.randomUUID();
      const stop = (await make()).subscribe((e) => e.id === id && seen.push(Date.now()));
      await new Promise((r) => setTimeout(r, 1500));
      await (await make()).putIfRev(id, 0, sim(id), 'x');
      await until(() => seen.length >= 2, 8000);
      await new Promise((r) => setTimeout(r, 500));
      stop();
      expect(seen).toHaveLength(2);
      expect(seen[1]! - seen[0]!).toBeGreaterThanOrEqual(700);
    });

    it('notices a write even when no announcement is heard (journal look-up), but not before one happened', async () => {
      const quiet = new SupabaseAdapter(url, APIKEY, key, { realtime: false, catchUpMs: 300 });
      const events: { id: string; rev: number }[] = [];
      const stop = quiet.subscribe((e) => events.push(e));
      await new Promise((r) => setTimeout(r, 1000));
      expect(events).toEqual([]);
      const id = crypto.randomUUID();
      await (await make()).putIfRev(id, 0, sim(id), 'x');
      await until(() => events.length > 0, 5000);
      stop();
      expect(events[0]).toEqual({ id: '*', rev: 0 });
    });

    it('hears nothing with another access key, and nothing about a write that lost the race', async () => {
      const heardByStranger: unknown[] = [];
      const stopStranger = new SupabaseAdapter(url, APIKEY, 'someone-elses-key').subscribe((e) =>
        heardByStranger.push(e),
      );
      const seen: { id: string; rev: number }[] = [];
      const stop = (await make()).subscribe((e) => seen.push(e));
      await new Promise((r) => setTimeout(r, 1500));
      const id = crypto.randomUUID();
      const a = await make();
      await a.putIfRev(id, 0, sim(id), 'x');
      await Promise.all(
        Array.from({ length: 6 }, (_, i) => a.putIfRev(id, 1, { ...sim(id), name: `C${i}` }, 'x')),
      );
      await until(() => seen.filter((e) => e.id === id).length >= 2, 8000);
      await new Promise((r) => setTimeout(r, 500));
      stop();
      stopStranger();
      expect(once(seen.filter((e) => e.id === id))).toEqual([
        { id, rev: 1 },
        { id, rev: 2 },
      ]);
      expect(heardByStranger).toEqual([]);
    });

    it('moves a simulation to another device live, end to end', async () => {
      const id = crypto.randomUUID();
      await (await make()).putIfRev(id, 0, sim(id), 'x');
      const a = new SimulationSession(await make(), id);
      const bAdapter = await make();
      const b = new SimulationSession(bAdapter, id);
      await Promise.all([a.load(), b.load()]);
      const stop = bAdapter.subscribe((e) => void b.onChange(e));
      await new Promise((r) => setTimeout(r, 1500));
      a.edit({ name: 'Vu en direct' });
      await a.flush();
      await until(() => b.getState().data?.name === 'Vu en direct', 8000);
      stop();
      expect(b.getState().data?.name).toBe('Vu en direct');
      expect(b.getState().remote).toEqual(['name']);
    });
  });

  describe('concurrency and access control', () => {
    it('lets exactly one of many parallel writers win, round after round, and journals each revision once', async () => {
      const a = await make();
      const id = crypto.randomUUID();
      await a.putIfRev(id, 0, sim(id), 'x');
      for (let round = 1; round <= 5; round += 1) {
        const rs = await Promise.all(
          Array.from({ length: 12 }, (_, i) =>
            make().then((d) => d.putIfRev(id, round, { ...sim(id), name: `R${round}W${i}` }, 'x')),
          ),
        );
        expect(rs.filter((r) => r.ok)).toEqual([{ ok: true, rev: round + 1 }]);
        expect(rs.filter((r) => !r.ok && 'conflict' in r)).toHaveLength(11);
      }
      expect(
        psql(
          DB_URL,
          `select count(*), count(distinct rev), max(rev) from public.${REVISIONS} where doc_id = '${id}'`,
        ).trim(),
      ).toBe('6|6|6');
    });

    it('lets exactly one of many parallel creators of the same id win', async () => {
      const id = crypto.randomUUID();
      const rs = await Promise.all(
        Array.from({ length: 12 }, (_, i) =>
          make().then((d) => d.putIfRev(id, 0, { ...sim(id), name: `C${i}` }, 'x')),
        ),
      );
      expect(rs.filter((r) => r.ok)).toHaveLength(1);
    });

    it('shows nothing and writes nothing without the access key (row level security), and deletes only what is trashed', async () => {
      const id = crypto.randomUUID();
      await (await make()).putIfRev(id, 0, sim(id), 'x');
      const stranger = { base: url, apikey: APIKEY, key: 'not-the-key' };
      const read = await request<unknown[]>(stranger, 'GET', `/rest/v1/${DOCS}?select=key`);
      expect(read.body).toEqual([]);
      const write = await request(stranger, 'POST', `/rest/v1/${DOCS}`, {
        body: { key: 'x', kind: 'simulation', rev: 1, data_version: 1, data: {} },
      });
      expect(write.status).toBeGreaterThanOrEqual(400);
      const journal = await request<unknown[]>(stranger, 'GET', `/rest/v1/${REVISIONS}?select=doc_id`);
      expect(journal.body).toEqual([]);
      const holder = { base: url, apikey: APIKEY, key };
      // Row level security: a live simulation cannot be deleted, even with the key; a trashed one only with it.
      const del = await request(holder, 'DELETE', `/rest/v1/${DOCS}?key=eq.${id}`, {
        prefer: 'return=representation',
      });
      expect(del.body).toEqual([]);
      expect((await (await make()).get(id))?.id).toBe(id);
      await (await make()).softDelete(id, 1, 'y');
      const strangerDel = await request(stranger, 'DELETE', `/rest/v1/${DOCS}?key=eq.${id}`, {
        prefer: 'return=representation',
      });
      expect(strangerDel.body).toEqual([]);
      expect((await (await make()).listDeleted()).map((x) => x.id)).toContain(id);
      expect((await (await make()).get(id))?.id).toBe(id);
      // The private schema is not exposed at all.
      const priv = await request(holder, 'GET', '/rest/v1/app_config?select=*');
      expect(priv.status).toBe(404);
    });

    it('never sends an Authorization header', async () => {
      const real = globalThis.fetch;
      const seen: string[] = [];
      globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
        seen.push(
          ...Object.keys((init?.headers ?? {}) as Record<string, string>).map((h) => h.toLowerCase()),
        );
        return real(input, init);
      }) as typeof fetch;
      try {
        const a = await make();
        const id = crypto.randomUUID();
        await a.putIfRev(id, 0, sim(id), 'x');
        await a.status();
        await diagnose(url, APIKEY, key);
      } finally {
        globalThis.fetch = real;
      }
      expect(seen.length).toBeGreaterThan(5);
      expect(seen).not.toContain('authorization');
      expect(seen).toContain('x-app-key');
    });
  });

  describe('connection diagnosis', () => {
    it('reports a good connection', async () => {
      expect(await diagnose(url, APIKEY, key)).toEqual({
        ok: true,
        url,
        schemaVersion: MIGRATION_LIST.length,
      });
    });

    it('tells a wrong access key (the local gateway accepts any public key: `bad_apikey` is for a real project)', async () => {
      expect(await diagnose(url, APIKEY, 'not-the-key')).toEqual({ ok: false, problem: 'bad_key' });
    });

    it('reports an unreachable address and an invalid one', async () => {
      expect(await diagnose('http://127.0.0.1:9', APIKEY, key)).toMatchObject({
        ok: false,
        problem: 'unreachable',
      });
      expect(await diagnose('not a url', APIKEY, key)).toEqual({ ok: false, problem: 'invalid_url' });
    });

    it('re-running the setup script replaces the access key and keeps the data and the layout', async () => {
      const a = await make();
      const id = crypto.randomUUID();
      await a.putIfRev(id, 0, { ...sim(id), name: 'Keep' }, 'x');
      const old = key;
      await setup(generateSecret(), admin);
      expect(await diagnose(url, APIKEY, old)).toEqual({ ok: false, problem: 'bad_key' });
      expect(await diagnose(url, APIKEY, key)).toMatchObject({ ok: true });
      expect((await (await make()).get(id))?.data.name).toBe('Keep');
    });

    it('does not put the secrets in the setup script', async () => {
      const k = generateSecret();
      const script = setupScript(await sha256Hex(k), await sha256Hex(admin), await topicOf(k));
      expect(script).not.toContain(k);
      expect(script).not.toContain(admin);
      expect(() => setupScript('not-a-hash', 'x', 'y')).toThrow();
    });
  });

  // Last: these change the layout of the shared test stack and put it back.
  defineSupabaseMigrationTests({
    url,
    apikey: APIKEY,
    dbUrl: DB_URL,
    key: () => key,
    admin,
    setup,
    wipe,
  });
});
