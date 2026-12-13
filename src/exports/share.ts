import { Inflate, deflateSync, strFromU8, strToU8 } from 'fflate';
import type { SimulationInput } from '../domain/simulation';
import { buildExport, parseImport, type ParsedImport } from './portable';

/**
 * Share link (SPEC §9, ADR-005): one simulation, inputs only, deflated and written in base64url in the URL FRAGMENT
 * (`#/shared/<payload>`), which browsers never send to a server. The payload is untrusted: it goes through
 * `parseImport` (strict schema, derived fields ignored) and its size is bounded before and after decompression.
 * Pure: no DOM.
 */
export const SHARE_PREFIX = '1.';
/** Longest payload accepted when decoding, and the soft limit above which a link is refused when encoding. */
export const MAX_PAYLOAD_CHARS = 12_000;
/** Longest decompressed JSON accepted (a real simulation is a few KB). */
export const MAX_JSON_BYTES = 256 * 1024;
/** Above this many characters a link no longer fits a QR code (version 40, level M holds 2331 bytes). */
export const MAX_QR_CHARS = 2300;

const toBase64Url = (bytes: Uint8Array): string => {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromBase64Url = (s: string): Uint8Array => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

export type EncodedShare = { ok: true; payload: string } | { ok: false; error: 'too_long' };

export function encodeShare(sim: SimulationInput): EncodedShare {
  const json = JSON.stringify(buildExport([sim], ''));
  const payload = SHARE_PREFIX + toBase64Url(deflateSync(strToU8(json), { level: 9 }));
  return payload.length > MAX_PAYLOAD_CHARS ? { ok: false, error: 'too_long' } : { ok: true, payload };
}

/**
 * Raw-deflate decompression with a ceiling on the output. The payload is capped (12 000 characters, about 9 KB of
 * data, so at most about 9 MB at deflate's best ratio of 1032:1) and anything past the ceiling is refused.
 */
function inflateBounded(data: Uint8Array): Uint8Array | null {
  const chunks: Uint8Array[] = [];
  let size = 0;
  let tooBig = false;
  const inflater = new Inflate((chunk) => {
    size += chunk.length;
    if (size > MAX_JSON_BYTES) tooBig = true;
    else chunks.push(chunk);
  });
  try {
    inflater.push(data, true);
  } catch {
    return null;
  }
  if (tooBig) return null;
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

export type DecodedShare = ParsedImport | { ok: false; error: 'bad_link' | 'too_long' };

export function decodeShare(payload: string): DecodedShare {
  if (payload.length > MAX_PAYLOAD_CHARS) return { ok: false, error: 'too_long' };
  if (!payload.startsWith(SHARE_PREFIX)) return { ok: false, error: 'bad_link' };
  const body = payload.slice(SHARE_PREFIX.length);
  if (!/^[A-Za-z0-9_-]*$/.test(body)) return { ok: false, error: 'bad_link' };
  let bytes: Uint8Array;
  try {
    bytes = fromBase64Url(body);
  } catch {
    return { ok: false, error: 'bad_link' };
  }
  const raw = inflateBounded(bytes);
  if (raw === null) return { ok: false, error: 'bad_link' };
  return parseImport(strFromU8(raw));
}

/** The full link to `payload` from the current page address (any query string and fragment are dropped). */
export const shareUrl = (payload: string, pageUrl: string): string => {
  const u = new URL(pageUrl);
  return `${u.origin}${u.pathname}#/shared/${payload}`;
};
