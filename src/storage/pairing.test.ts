import { describe, expect, it } from 'vitest';
import type { Connection } from './connection';
import { decodePairing, encodePairing, isEncryptedPairing, pairingPayloadOf, pairingUrl } from './pairing';

const conn: Connection = { engine: 'pocketbase', url: 'https://pb.example.org', key: 'k'.repeat(43) };

describe('pairing link', () => {
  it('round-trips a plain link, short enough for a QR code', async () => {
    const p = await encodePairing(conn);
    expect(isEncryptedPairing(p)).toBe(false);
    expect(p).toMatch(/^p1\.[A-Za-z0-9_-]+$/);
    expect(pairingUrl(p, 'https://app.example.org/simu/?x=1#/storage').length).toBeLessThan(400);
    expect(await decodePairing(p)).toEqual({ ok: true, connection: conn });
  });

  it('round-trips with a passphrase, and the link alone reveals nothing', async () => {
    const p = await encodePairing(conn, 'correct horse');
    expect(isEncryptedPairing(p)).toBe(true);
    expect(p).not.toContain(conn.key);
    expect(atob(p.slice(4).replace(/-/g, '+').replace(/_/g, '/'))).not.toContain(conn.key);
    expect(await decodePairing(p)).toEqual({ ok: false, error: 'needs_passphrase' });
    expect(await decodePairing(p, 'wrong')).toEqual({ ok: false, error: 'wrong_passphrase' });
    expect(await decodePairing(p, 'correct horse')).toEqual({ ok: true, connection: conn });
  }, 20_000);

  it('carries a libSQL connection, long token included', async () => {
    const libsql: Connection = {
      engine: 'libsql',
      url: 'https://my-db-my-org.turso.io',
      key: 'eyJhbGciOiJFZERTQSIsInR5cCI6IkpXVCJ9.' + 'x'.repeat(700) + '.' + 'y'.repeat(86),
    };
    const plain = await encodePairing(libsql);
    expect(await decodePairing(plain)).toEqual({ ok: true, connection: libsql });
    const sealed = await encodePairing(libsql, 'pw');
    expect(sealed.length).toBeLessThan(4_000);
    expect(await decodePairing(sealed, 'pw')).toEqual({ ok: true, connection: libsql });
    // A server without authentication has an empty token.
    const open: Connection = { engine: 'libsql', url: 'http://127.0.0.1:8080', key: '' };
    expect(await decodePairing(await encodePairing(open))).toEqual({ ok: true, connection: open });
  }, 20_000);

  it('carries a Supabase connection with its public key', async () => {
    const supabase: Connection = {
      engine: 'supabase',
      url: 'https://abcdefghijklmnop.supabase.co',
      apikey: 'sb_publishable_' + 'A'.repeat(32),
      key: 'k'.repeat(43),
    };
    expect(await decodePairing(await encodePairing(supabase))).toEqual({ ok: true, connection: supabase });
    const sealed = await encodePairing(supabase, 'pw');
    expect(await decodePairing(sealed, 'pw')).toEqual({ ok: true, connection: supabase });
    // The legacy anon key is a long JWT: it must fit too.
    const legacy: Connection = {
      ...supabase,
      apikey: 'eyJhbGciOiJIUzI1NiJ9.' + 'x'.repeat(180) + '.' + 'y'.repeat(43),
    };
    expect(await decodePairing(await encodePairing(legacy, 'pw'), 'pw')).toEqual({
      ok: true,
      connection: legacy,
    });
  }, 20_000);

  it('uses a fresh salt and nonce every time', async () => {
    expect(await encodePairing(conn, 'x')).not.toBe(await encodePairing(conn, 'x'));
  }, 20_000);

  it('detects a damaged encrypted link', async () => {
    const p = await encodePairing(conn, 'pw');
    const flipped = p.slice(0, -3) + (p.endsWith('AAA') ? 'BBB' : 'AAA');
    expect(await decodePairing(flipped, 'pw')).toEqual({ ok: false, error: 'wrong_passphrase' });
  }, 20_000);

  it('refuses anything that is not a pairing payload', async () => {
    const enc = (o: unknown) =>
      'p1.' + btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    for (const bad of [
      '',
      'abc',
      'p1.',
      'p1.!!',
      'p2.abc',
      'p1.' + 'A'.repeat(5000),
      enc({ e: 'mysql', u: conn.url, k: conn.key }),
      enc({ e: 'pocketbase', u: 'nope', k: conn.key }),
      enc({ e: 'pocketbase', u: conn.url, k: 'short' }),
      enc({ e: 'pocketbase', u: conn.url, k: conn.key, password: 'x' }),
    ]) {
      expect(await decodePairing(bad)).toEqual({ ok: false, error: 'bad_link' });
    }
  });

  it('extracts the payload from the fragment only', () => {
    expect(pairingPayloadOf('#/pair/p1.abc_-')).toBe('p1.abc_-');
    expect(pairingPayloadOf('#/pair/')).toBeNull();
    expect(pairingPayloadOf('#/shared/p1.abc')).toBeNull();
    expect(pairingPayloadOf('#/pair/p1.abc/extra')).toBeNull();
  });
});
