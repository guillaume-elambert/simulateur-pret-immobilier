import type { ChangeEvent } from '../adapter';
import { keyHeaders } from './client';
import { DOCS } from './schema';

/**
 * PocketBase realtime over Server-Sent Events, read with `fetch` (not `EventSource`) so that the subscription can carry
 * the access key. Measured in M0b: events reach a subscriber only when `options.headers` carries the key the rules
 * read, and a connection lasts until the server or the network cuts it. On every reconnection a `{ id: '*' }` event
 * is sent so that listeners catch up on what they missed.
 */
const BACKOFF_MS = [1_000, 2_000, 5_000, 10_000, 30_000];

interface Frame {
  event?: string;
  data?: string;
}

/** Splits an SSE byte stream into frames (blocks separated by a blank line). */
export function createFrameParser(onFrame: (f: Frame) => void) {
  let buf = '';
  return (chunk: string) => {
    buf += chunk.replace(/\r\n/g, '\n');
    let at: number;
    while ((at = buf.indexOf('\n\n')) >= 0) {
      const block = buf.slice(0, at);
      buf = buf.slice(at + 2);
      const frame: Frame = {};
      for (const line of block.split('\n')) {
        const m = /^(\w+):\s?(.*)$/.exec(line);
        if (m && (m[1] === 'event' || m[1] === 'data')) frame[m[1]] = m[2] ?? '';
      }
      if (frame.event !== undefined || frame.data !== undefined) onFrame(frame);
    }
  };
}

export function connectRealtime(base: string, key: string, onChange: (e: ChangeEvent) => void): () => void {
  let stopped = false;
  let abort: AbortController | null = null;
  let attempt = 0;
  let connectedOnce = false;

  const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

  async function session(signal: AbortSignal) {
    const res = await fetch(`${base}/api/realtime`, { headers: { accept: 'text/event-stream' }, signal });
    if (!res.ok || !res.body) throw new Error(`realtime ${res.status}`);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    const feed = createFrameParser((f) => {
      if (f.event === 'PB_CONNECT') {
        const clientId = (JSON.parse(f.data ?? '{}') as { clientId?: string }).clientId;
        if (!clientId) return;
        const options = encodeURIComponent(JSON.stringify({ headers: keyHeaders(key) }));
        void fetch(`${base}/api/realtime`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ clientId, subscriptions: [`${DOCS}/*?options=${options}`] }),
          signal,
        }).then(
          (r) => {
            if (!r.ok || stopped) return;
            attempt = 0;
            // Anything written while the connection was down is fetched again by the listeners.
            if (connectedOnce) onChange({ id: '*', rev: 0 });
            connectedOnce = true;
          },
          () => undefined,
        );
      } else if (f.event?.startsWith(`${DOCS}/*`) && f.data) {
        // The event is named after the whole subscription, options included.
        try {
          const { record } = JSON.parse(f.data) as { record?: { key?: string; rev?: number; kind?: string } };
          if (record?.key && typeof record.rev === 'number' && record.kind !== 'probe') {
            onChange({ id: record.key, rev: record.rev });
          }
        } catch {
          /* a frame that is not ours */
        }
      }
    });
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      feed(decoder.decode(value, { stream: true }));
    }
  }

  void (async () => {
    while (!stopped) {
      abort = new AbortController();
      try {
        await session(abort.signal);
      } catch {
        /* network error or abort: reconnect below */
      }
      if (stopped) return;
      await sleep(BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)]!);
      attempt += 1;
    }
  })();

  return () => {
    stopped = true;
    abort?.abort();
  };
}
