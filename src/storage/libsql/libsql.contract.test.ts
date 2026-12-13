import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';
import { defineContract } from '../contract';
import { defineModelTest } from '../model.contract';
import { defineOfflineScenarios } from '../offline.contract';
import { defineSessionScenarios } from '../session.contract';
import { SimulationSession } from '../session';
import { LibsqlAdapter } from './adapter';
import { execute, transaction, type Conn } from './client';
import { diagnose } from './diagnose';
import { defineLibsqlMigrationTests } from './libsql.migration.contract';
import { prepareDatabase } from './prepare';
import { DOCS, REVISIONS } from './schema';

/**
 * Runs against a REAL sqld (ADR-013): set LIBSQL_URL and LIBSQL_TOKEN (a throw-away instance, see
 * `scripts/libsql-keys.mjs`: the data of the app's tables is wiped), and LIBSQL_TOKEN_RO for the read-only checks.
 * Skipped without them, so `pnpm test` stays self-contained.
 */
const URL_ = process.env.LIBSQL_URL;
const TOKEN = process.env.LIBSQL_TOKEN ?? '';
const TOKEN_RO = process.env.LIBSQL_TOKEN_RO;

describe.skipIf(!URL_)('libSQL (real sqld)', () => {
  const url = URL_ ?? '';
  const conn: Conn = { base: url, token: TOKEN };
  const make = async () => new LibsqlAdapter(url, TOKEN);

  /** Empties the app's tables (throw-away instance only). */
  async function wipe() {
    await transaction(conn, [{ sql: `DELETE FROM ${DOCS}` }, { sql: `DELETE FROM ${REVISIONS}` }]);
  }

  beforeAll(async () => {
    const p = await prepareDatabase(url, TOKEN, '2026-12-13T10:00:00Z');
    if (!p.ok) throw new Error(`prepare failed: ${p.problem} ${p.detail ?? ''}`);
    await wipe();
  }, 60_000);

  defineContract('libsql', make, async () => {
    await wipe(); // the common values are one row per store
    return make();
  });

  defineSessionScenarios('libsql', make);
  defineOfflineScenarios('libsql', make);

  defineModelTest(
    'libsql',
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

  describe('change feed (polling)', () => {
    const until = async (ok: () => boolean, ms = 5000) => {
      const end = Date.now() + ms;
      while (!ok() && Date.now() < end) await new Promise((r) => setTimeout(r, 25));
    };
    const listener = () => new LibsqlAdapter(url, TOKEN, { pollMs: 50 });

    it('tells a subscriber about the writes of another device, with their revision', async () => {
      const writer = await make();
      const seen: { id: string; rev: number }[] = [];
      const stop = listener().subscribe((e) => seen.push(e));
      await new Promise((r) => setTimeout(r, 300)); // the first poll fixes the starting point
      const id = crypto.randomUUID();
      await writer.putIfRev(id, 0, sim(id), 'x');
      await writer.putIfRev(id, 1, { ...sim(id), name: 'Live 2' }, 'x');
      await until(() => seen.filter((e) => e.id === id).length >= 2);
      stop();
      expect(seen.filter((e) => e.id === id)).toEqual([
        { id, rev: 1 },
        { id, rev: 2 },
      ]);
    });

    it('does not tell about what was written before it started, and stops when asked', async () => {
      const id = crypto.randomUUID();
      await (await make()).putIfRev(id, 0, sim(id), 'x');
      const seen: { id: string; rev: number }[] = [];
      const stop = listener().subscribe((e) => seen.push(e));
      await new Promise((r) => setTimeout(r, 300));
      expect(seen.some((e) => e.id === id)).toBe(false);
      stop();
      const other = crypto.randomUUID();
      await (await make()).putIfRev(other, 0, sim(other), 'x');
      await new Promise((r) => setTimeout(r, 300));
      expect(seen.some((e) => e.id === other)).toBe(false);
    });

    it('does not tell about a write that lost the race', async () => {
      const id = crypto.randomUUID();
      const a = await make();
      await a.putIfRev(id, 0, sim(id), 'x');
      const seen: { id: string; rev: number }[] = [];
      const stop = listener().subscribe((e) => seen.push(e));
      await new Promise((r) => setTimeout(r, 300));
      const results = await Promise.all(
        Array.from({ length: 6 }, (_, i) => a.putIfRev(id, 1, { ...sim(id), name: `Concurrent ${i}` }, 'x')),
      );
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      await until(() => seen.filter((e) => e.id === id).length >= 1);
      await new Promise((r) => setTimeout(r, 300));
      stop();
      expect(seen.filter((e) => e.id === id)).toEqual([{ id, rev: 2 }]);
    });

    it('moves a simulation to another device live, end to end', async () => {
      const id = crypto.randomUUID();
      await (await make()).putIfRev(id, 0, sim(id), 'x');
      const a = new SimulationSession(await make(), id);
      const bAdapter = listener();
      const b = new SimulationSession(bAdapter, id);
      await Promise.all([a.load(), b.load()]);
      const stop = bAdapter.subscribe((e) => void b.onChange(e));
      await new Promise((r) => setTimeout(r, 300));
      a.edit({ name: 'Vu en direct' });
      await a.flush();
      await until(() => b.getState().data?.name === 'Vu en direct');
      stop();
      expect(b.getState().data?.name).toBe('Vu en direct');
      expect(b.getState().remote).toEqual(['name']);
    });
  });

  describe('concurrency', () => {
    it('lets exactly one of many parallel writers win, round after round, and journals each revision once', async () => {
      const a = await make();
      const id = crypto.randomUUID();
      await a.putIfRev(id, 0, sim(id), 'x');
      for (let round = 1; round <= 5; round += 1) {
        const rs = await Promise.all(
          Array.from({ length: 12 }, (_, i) =>
            new LibsqlAdapter(url, TOKEN).putIfRev(id, round, { ...sim(id), name: `R${round}W${i}` }, 'x'),
          ),
        );
        expect(rs.filter((r) => r.ok)).toEqual([{ ok: true, rev: round + 1 }]);
        expect(rs.filter((r) => !r.ok && 'conflict' in r)).toHaveLength(11);
      }
      const journal = await execute(conn, {
        sql: `SELECT count(*) AS n, count(DISTINCT rev) AS d, max(rev) AS m FROM ${REVISIONS} WHERE doc_id = ?`,
        args: [id],
      });
      expect(journal.rows[0]).toEqual({ n: 6, d: 6, m: 6 });
    });

    it('lets exactly one of many parallel creators of the same id win', async () => {
      const id = crypto.randomUUID();
      const rs = await Promise.all(
        Array.from({ length: 12 }, (_, i) =>
          new LibsqlAdapter(url, TOKEN).putIfRev(id, 0, { ...sim(id), name: `C${i}` }, 'x'),
        ),
      );
      expect(rs.filter((r) => r.ok)).toHaveLength(1);
    });
  });

  describe('connection diagnosis', () => {
    it('reports a good connection', async () => {
      expect(await diagnose(url, TOKEN)).toEqual({ ok: true, url, schemaVersion: 1 });
    });

    it('accepts libsql:// as https:// (checked against the address only)', async () => {
      expect(await diagnose('libsql://127.0.0.1:9', TOKEN)).toMatchObject({
        ok: false,
        problem: 'unreachable',
      });
    });

    it('tells a wrong token (or a missing one) from a good one', async () => {
      expect(await diagnose(url, `${TOKEN.slice(0, -6)}AAAAAA`)).toEqual({ ok: false, problem: 'bad_key' });
      expect(await diagnose(url, '')).toEqual({ ok: false, problem: 'bad_key' });
    });

    it.skipIf(!TOKEN_RO)('tells a token that cannot write', async () => {
      expect(await diagnose(url, TOKEN_RO ?? '')).toEqual({ ok: false, problem: 'read_only' });
    });

    it('reports an unreachable address, an address that is not libSQL, and an invalid address', async () => {
      expect(await diagnose('http://127.0.0.1:9', TOKEN)).toMatchObject({
        ok: false,
        problem: 'unreachable',
      });
      expect(await diagnose(`${url}/not-libsql`, TOKEN)).toEqual({ ok: false, problem: 'not_libsql' });
      expect(await diagnose('not a url', TOKEN)).toEqual({ ok: false, problem: 'invalid_url' });
    });

    it('can be prepared again: nothing is replaced, nothing is lost, the token stays valid', async () => {
      const adapter = await make();
      const id = crypto.randomUUID();
      await adapter.putIfRev(id, 0, { ...sim(id), name: 'Keep' }, 'x');
      const again = await prepareDatabase(url, TOKEN, '2026-12-14T10:00:00Z');
      expect(again).toEqual({ ok: true, url, from: 1, to: 1, applied: [] });
      expect((await (await make()).get(id))?.data.name).toBe('Keep');
    });
  });

  // Last: these change the layout of the shared test database and put it back, so nothing may run after them.
  defineLibsqlMigrationTests({ url, token: TOKEN, tokenRo: TOKEN_RO, wipe });
});

describe('libSQL without an instance', () => {
  it('reports an unreachable address without throwing', async () => {
    expect(await new LibsqlAdapter('http://127.0.0.1:9', '').status()).toEqual({ state: 'unreachable' });
    expect(await new LibsqlAdapter('http://127.0.0.1:9', '').ping()).toBe(false);
    expect(await prepareDatabase('http://127.0.0.1:9', '', 'x')).toMatchObject({
      ok: false,
      problem: 'unreachable',
    });
  });
});
