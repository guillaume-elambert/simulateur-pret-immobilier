import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import {
  CONNECTION_STORAGE_KEY,
  clearConnection,
  createAdapter,
  loadConnection,
  saveConnection,
} from './connection';
import { copyAll } from './copy';
import { LibsqlAdapter } from './libsql/adapter';
import { SupabaseAdapter } from './supabase/adapter';
import { normalizeLibsqlUrl } from './libsql/client';
import { LocalAdapter } from './local';
import { PocketBaseAdapter } from './pocketbase/adapter';
import { normalizeUrl } from './pocketbase/client';
import { generateKey } from './pocketbase/provision';
import { MIGRATION_LIST, accessRule } from './pocketbase/schema';
import type { SimulationInput } from '../domain/simulation';

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    raw: m,
  };
};
const KEY = 'k'.repeat(43);

describe('connection settings', () => {
  it('is local until a connection is saved, and back after it is cleared', () => {
    const s = memory();
    expect(loadConnection(s)).toBeNull();
    saveConnection({ engine: 'pocketbase', url: 'https://pb.example.org', key: KEY }, s);
    expect(loadConnection(s)).toEqual({ engine: 'pocketbase', url: 'https://pb.example.org', key: KEY });
    clearConnection(s);
    expect(loadConnection(s)).toBeNull();
  });

  it('ignores a damaged or foreign value instead of failing', () => {
    const s = memory();
    for (const raw of [
      '{',
      '"x"',
      '{"engine":"mysql","url":"https://a.b","key":"' + KEY + '"}',
      '{"engine":"pocketbase","url":"nope","key":"' + KEY + '"}',
    ]) {
      s.setItem(CONNECTION_STORAGE_KEY, raw);
      expect(loadConnection(s)).toBeNull();
    }
  });

  it('refuses to save anything but url, key and engine (no admin credential can slip in)', () => {
    const s = memory();
    const bad = { engine: 'pocketbase', url: 'https://a.b', key: KEY, password: 'x' } as never;
    expect(() => saveConnection(bad, s)).toThrow();
    expect(s.raw.size).toBe(0);
  });

  it('builds the adapter that matches', () => {
    expect(createAdapter(null)).toBeInstanceOf(LocalAdapter);
    expect(createAdapter({ engine: 'pocketbase', url: 'https://a.b', key: KEY })).toBeInstanceOf(
      PocketBaseAdapter,
    );
  });
});

describe('libSQL connection', () => {
  const TOKEN = 'eyJhbGciOiJFZERTQSJ9.eyJhIjoicnciLCJleHAiOjF9.' + 'c'.repeat(86);

  it('is saved and loaded like the PocketBase one, token included', () => {
    const s = memory();
    saveConnection({ engine: 'libsql', url: 'https://db.example.org', key: TOKEN }, s);
    expect(loadConnection(s)).toEqual({ engine: 'libsql', url: 'https://db.example.org', key: TOKEN });
  });

  it('accepts a server without authentication (empty token) for libSQL only', () => {
    const s = memory();
    saveConnection({ engine: 'libsql', url: 'http://127.0.0.1:8080', key: '' }, s);
    expect(loadConnection(s)?.engine).toBe('libsql');
    expect(() => saveConnection({ engine: 'pocketbase', url: 'https://a.b', key: '' }, s)).toThrow();
  });

  it('refuses anything but engine, url and token (no administrator credential exists, none can slip in)', () => {
    const s = memory();
    expect(() =>
      saveConnection({ engine: 'libsql', url: 'https://a.b', key: TOKEN, password: 'x' } as never, s),
    ).toThrow();
    expect(s.raw.size).toBe(0);
  });

  it('builds a libSQL adapter, reading libsql:// as https://', () => {
    expect(createAdapter({ engine: 'libsql', url: 'libsql://db.example.org', key: TOKEN })).toBeInstanceOf(
      LibsqlAdapter,
    );
    expect(normalizeLibsqlUrl('libsql://db.example.org/', 'https:')).toEqual({
      ok: true,
      url: 'https://db.example.org',
    });
    expect(normalizeLibsqlUrl('LIBSQL://db.example.org', 'https:')).toMatchObject({ ok: true });
    expect(normalizeLibsqlUrl('http://192.168.1.10:8080', 'https:')).toEqual({
      ok: false,
      problem: 'mixed_content',
    });
    expect(normalizeLibsqlUrl('wss://db.example.org', 'https:')).toEqual({
      ok: false,
      problem: 'invalid_url',
    });
  });
});

describe('access key and URL', () => {
  it('generates distinct 256-bit keys that are safe inside the quoted rule', () => {
    const a = generateKey();
    expect(a).not.toBe(generateKey());
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(accessRule(a)).toBe(`@request.headers.x_key = "${a}"`);
  });

  it('keeps the key out of the migration journal text', () => {
    const k = generateKey();
    for (const m of MIGRATION_LIST) expect(m.description).not.toContain(k);
  });

  it('normalises the address and explains what cannot work from this page', () => {
    expect(normalizeUrl('https://pb.example.org/', 'https:')).toEqual({
      ok: true,
      url: 'https://pb.example.org',
    });
    expect(normalizeUrl(' https://x.org/pb/ ', 'https:')).toEqual({ ok: true, url: 'https://x.org/pb' });
    expect(normalizeUrl('nope', 'https:')).toEqual({ ok: false, problem: 'invalid_url' });
    expect(normalizeUrl('ftp://x.org', 'https:')).toEqual({ ok: false, problem: 'invalid_url' });
    expect(normalizeUrl('http://192.168.1.10:8090', 'https:')).toEqual({
      ok: false,
      problem: 'mixed_content',
    });
    expect(normalizeUrl('http://127.0.0.1:8090', 'https:')).toEqual({
      ok: true,
      url: 'http://127.0.0.1:8090',
    });
    expect(normalizeUrl('http://192.168.1.10:8090', 'http:')).toEqual({
      ok: true,
      url: 'http://192.168.1.10:8090',
    });
  });
});

describe('copyAll', () => {
  const sim = (id: string, name: string): SimulationInput => ({
    id,
    name,
    usage: 'primary',
    propertyType: 'house',
    acquisition: 'existing',
    priceCents: 1,
    worksCents: 0,
    contributionCents: 0,
    loans: [],
  });
  const A = '11111111-1111-4111-8111-111111111111';
  const B = '22222222-2222-4222-8222-222222222222';
  const C = '33333333-3333-4333-8333-333333333333';

  it('copies live and trashed simulations and the common values, and never overwrites', async () => {
    const from = new LocalAdapter('copy-from');
    const to = new LocalAdapter('copy-to');
    await from.putIfRev(A, 0, sim(A, 'A'), '2026-01-01');
    await from.putIfRev(B, 0, sim(B, 'B'), '2026-01-01');
    await from.softDelete(B, 1, '2026-02-02');
    await from.putIfRev(C, 0, sim(C, 'from-C'), '2026-01-01');
    await from.putDefaultsIfRev(0, { brokerFeeCents: 5 }, '2026-01-01');
    await to.putIfRev(C, 0, sim(C, 'to-C'), '2026-03-03');

    const report = await copyAll(from, to, 'now');
    expect(report).toEqual({ copied: 2, skipped: 1, defaults: true });
    expect((await to.list()).map((s) => s.id).sort()).toEqual([A, C]);
    expect((await to.get(C))?.data.name).toBe('to-C');
    expect((await to.listDeleted()).map((s) => s.id)).toEqual([B]);
    expect((await to.getDefaults())?.data).toEqual({ brokerFeeCents: 5 });
    // Running it again changes nothing.
    expect(await copyAll(from, to, 'now')).toEqual({ copied: 0, skipped: 3, defaults: false });
  });
});

describe('Supabase connection', () => {
  const KEY = 'k'.repeat(43);
  const c = {
    engine: 'supabase',
    url: 'https://abc.supabase.co',
    apikey: 'sb_publishable_x',
    key: KEY,
  } as const;

  it('is saved and loaded with the public key and the access key', () => {
    const s = memory();
    saveConnection(c, s);
    expect(loadConnection(s)).toEqual(c);
  });

  it('refuses a missing public key, a short access key and any extra field (no administration secret can slip in)', () => {
    const s = memory();
    expect(() => saveConnection({ ...c, apikey: '' }, s)).toThrow();
    expect(() => saveConnection({ ...c, key: 'short' }, s)).toThrow();
    expect(() => saveConnection({ ...c, adminSecret: 'x' } as never, s)).toThrow();
    expect(() => saveConnection({ engine: 'supabase', url: c.url, key: KEY } as never, s)).toThrow();
    expect(s.raw.size).toBe(0);
  });

  it('builds a Supabase adapter', () => {
    expect(createAdapter(c)).toBeInstanceOf(SupabaseAdapter);
  });
});
