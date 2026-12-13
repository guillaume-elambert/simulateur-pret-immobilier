export type UrlProblem = 'invalid_url' | 'mixed_content';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Base URL without trailing slash, or the reason it cannot be used from this page. */
export function normalizeUrl(
  input: string,
  pageProtocol: string = typeof location === 'undefined' ? 'https:' : location.protocol,
): { ok: true; url: string } | { ok: false; problem: UrlProblem } {
  let u: URL;
  try {
    u = new URL(input.trim());
  } catch {
    return { ok: false, problem: 'invalid_url' };
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return { ok: false, problem: 'invalid_url' };
  // An https page cannot call http:// (mixed content), except loopback addresses, which browsers treat as trustworthy.
  if (pageProtocol === 'https:' && u.protocol === 'http:' && !LOCAL_HOSTS.has(u.hostname)) {
    return { ok: false, problem: 'mixed_content' };
  }
  return { ok: true, url: `${u.origin}${u.pathname.replace(/\/+$/, '')}` };
}
