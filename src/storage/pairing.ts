import { z } from 'zod';
import { ConnectionSchema, type Connection } from './connection';

/**
 * Pairing link (ADR-011): what another device needs to use the same database (engine, address, access key), in the
 * URL FRAGMENT (`#/pair/<payload>`), which browsers never send to a server. The payload is a secret: anyone holding it
 * can read and write every simulation. It never holds administration credentials. Optionally the payload is
 * encrypted with a passphrase (PBKDF2-SHA256 then AES-256-GCM, WebCrypto), so that the link alone is useless.
 */
const PLAIN = 'p1.';
const ENCRYPTED = 'p1e.';
export const PBKDF2_ITERATIONS = 600_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const AAD = new TextEncoder().encode('sp-pairing-v1');
/** Longest payload read: a connection is a few hundred characters (a libSQL token alone can reach a thousand). */
const MAX_PAYLOAD_CHARS = 4_000;

const toB64 = (bytes: Uint8Array): string => {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64 = (s: string): Uint8Array =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Compact keys keep the link (and its QR code) short. */
const WireSchema = z
  .object({
    e: z.enum(['pocketbase', 'libsql', 'supabase']),
    u: z.string(),
    k: z.string(),
    a: z.string().optional(),
  })
  .strict();

const deriveKey = async (passphrase: string, salt: Uint8Array, usage: 'encrypt' | 'decrypt') => {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    [usage],
  );
};

export async function encodePairing(c: Connection, passphrase?: string): Promise<string> {
  const json = JSON.stringify({
    e: c.engine,
    u: c.url,
    k: c.key,
    ...(c.engine === 'supabase' ? { a: c.apikey } : {}),
  });
  const bytes = new TextEncoder().encode(json);
  if (!passphrase) return PLAIN + toB64(bytes);
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(passphrase, salt, 'encrypt');
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv as BufferSource, additionalData: AAD as BufferSource },
      key,
      bytes as BufferSource,
    ),
  );
  return ENCRYPTED + toB64(Uint8Array.from([...salt, ...iv, ...sealed]));
}

export const isEncryptedPairing = (payload: string) => payload.startsWith(ENCRYPTED);

export type DecodedPairing =
  | { ok: true; connection: Connection }
  | { ok: false; error: 'bad_link' | 'needs_passphrase' | 'wrong_passphrase' };

export async function decodePairing(payload: string, passphrase?: string): Promise<DecodedPairing> {
  if (payload.length > MAX_PAYLOAD_CHARS) return { ok: false, error: 'bad_link' };
  const encrypted = isEncryptedPairing(payload);
  if (!encrypted && !payload.startsWith(PLAIN)) return { ok: false, error: 'bad_link' };
  const body = payload.slice(encrypted ? ENCRYPTED.length : PLAIN.length);
  if (!/^[A-Za-z0-9_-]+$/.test(body)) return { ok: false, error: 'bad_link' };
  let bytes: Uint8Array;
  try {
    bytes = fromB64(body);
  } catch {
    return { ok: false, error: 'bad_link' };
  }
  let json: string;
  if (encrypted) {
    if (!passphrase) return { ok: false, error: 'needs_passphrase' };
    if (bytes.length <= SALT_BYTES + IV_BYTES + 16) return { ok: false, error: 'bad_link' };
    try {
      const key = await deriveKey(passphrase, bytes.slice(0, SALT_BYTES), 'decrypt');
      const clear = await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: bytes.slice(SALT_BYTES, SALT_BYTES + IV_BYTES) as BufferSource,
          additionalData: AAD as BufferSource,
        },
        key,
        bytes.slice(SALT_BYTES + IV_BYTES) as BufferSource,
      );
      json = new TextDecoder().decode(clear);
    } catch {
      // AES-GCM authenticates: a wrong passphrase (or a damaged link) fails here.
      return { ok: false, error: 'wrong_passphrase' };
    }
  } else json = new TextDecoder().decode(bytes);
  let wire: z.infer<typeof WireSchema>;
  try {
    wire = WireSchema.parse(JSON.parse(json));
  } catch {
    return { ok: false, error: 'bad_link' };
  }
  const c = ConnectionSchema.safeParse({
    engine: wire.e,
    url: wire.u,
    key: wire.k,
    ...(wire.a !== undefined ? { apikey: wire.a } : {}),
  });
  return c.success ? { ok: true, connection: c.data } : { ok: false, error: 'bad_link' };
}

/** The link to `payload` from the current page address (query string and fragment are dropped). */
export const pairingUrl = (payload: string, pageUrl: string): string => {
  const u = new URL(pageUrl);
  return `${u.origin}${u.pathname}#/pair/${payload}`;
};

/** The payload of a `#/pair/<payload>` fragment, or null. */
export const pairingPayloadOf = (hash: string): string | null => {
  const m = /^#\/pair\/([A-Za-z0-9._-]+)$/.exec(hash);
  return m?.[1] ?? null;
};
