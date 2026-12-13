import type { ChangeEvent } from '../adapter';

/**
 * Changes made by other devices, heard by polling (ADR-010: libSQL has no push channel a browser can use). Every
 * write appends a row to the journal, whose `seq` only grows: asking "anything after the last one I saw?" is one cheap
 * indexed read. Polling only runs while the page is visible; when it becomes visible again the first poll returns
 * everything that was missed. After a failed poll that finally succeeds, a `{ id: '*' }` event tells listeners to read
 * everything again (same as the PocketBase stream after a reconnection).
 */
export interface Feed {
  /** The last sequence number written so far (0: none). */
  head(): Promise<number>;
  /** Journal rows after `cursor`, oldest first. */
  since(cursor: number): Promise<{ seq: number; id: string; rev: number }[]>;
}

/** Rows read at a time; a full page means there may be more (the adapter's query asks for this many at most). */
export const PAGE = 500;
const INTERVAL_MS = 2_000;
const BACKOFF_MS = [2_000, 5_000, 10_000, 30_000];

const visible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';

export function pollChanges(
  feed: Feed,
  onChange: (e: ChangeEvent) => void,
  intervalMs: number = INTERVAL_MS,
): () => void {
  let stopped = false;
  let cursor: number | null = null;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;

  const schedule = (ms: number) => {
    if (stopped) return;
    clearTimeout(timer);
    timer = setTimeout(() => void tick(), ms);
  };

  async function tick() {
    if (stopped || running) return;
    if (!visible()) return schedule(intervalMs); // checked again soon; `visibilitychange` wakes it up at once
    running = true;
    try {
      if (cursor === null) cursor = await feed.head();
      for (;;) {
        const rows = await feed.since(cursor);
        for (const r of rows) {
          cursor = r.seq;
          if (!stopped) onChange({ id: r.id, rev: r.rev });
        }
        if (rows.length < PAGE) break;
      }
      if (failures > 0 && !stopped) onChange({ id: '*', rev: 0 });
      failures = 0;
      schedule(intervalMs);
    } catch {
      failures += 1;
      schedule(BACKOFF_MS[Math.min(failures - 1, BACKOFF_MS.length - 1)]!);
    } finally {
      running = false;
    }
  }

  const wake = () => {
    if (visible()) schedule(0);
  };
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', wake);
  schedule(0);

  return () => {
    stopped = true;
    clearTimeout(timer);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', wake);
  };
}
