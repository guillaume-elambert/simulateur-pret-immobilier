import type { ChangeEvent } from '../adapter';

/**
 * Changes made by other devices, heard on a Supabase Realtime *Broadcast* channel (ADR-010). The database announces
 * `{ id, rev }` from the same transaction that wrote the document (see the journal trigger), on a topic derived from
 * the access key, so only key holders know where to listen. The channel is read over the Phoenix protocol (JSON,
 * version 1.0.0) by a plain WebSocket. After a lost connection a `{ id: '*' }` event is sent once the channel is
 * joined again, so that listeners read everything they may have missed.
 */
const BACKOFF_MS = [1_000, 2_000, 5_000, 10_000, 30_000];
const HEARTBEAT_MS = 25_000;

interface Frame {
  topic?: string;
  event?: string;
  payload?: { status?: string; event?: string; payload?: { id?: unknown; rev?: unknown } };
}

export function connectRealtime(
  base: string,
  apikey: string,
  topic: string,
  onChange: (e: ChangeEvent) => void,
): () => void {
  let stopped = false;
  let socket: WebSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let attempt = 0;
  let joinedOnce = false;
  let ref = 0;
  const channel = `realtime:${topic}`;

  const open = () => {
    if (stopped) return;
    const url = `${base.replace(/^http/, 'ws')}/realtime/v1/websocket?apikey=${encodeURIComponent(apikey)}&vsn=1.0.0`;
    const ws = new WebSocket(url);
    socket = ws;
    const send = (f: object) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(f));
    ws.onopen = () => {
      send({
        topic: channel,
        event: 'phx_join',
        payload: {
          config: {
            broadcast: { ack: false, self: false },
            presence: { key: '' },
            postgres_changes: [],
            private: false,
          },
        },
        ref: String((ref += 1)),
        join_ref: '1',
      });
      heartbeat = setInterval(
        () => send({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String((ref += 1)) }),
        HEARTBEAT_MS,
      );
    };
    ws.onmessage = (m) => {
      let f: Frame;
      try {
        f = JSON.parse(String(m.data)) as Frame;
      } catch {
        return;
      }
      if (f.topic !== channel) return;
      if (f.event === 'phx_reply' && f.payload?.status === 'ok') {
        attempt = 0;
        if (joinedOnce) onChange({ id: '*', rev: 0 });
        joinedOnce = true;
      } else if (f.event === 'broadcast' && f.payload?.event === 'change') {
        const { id, rev } = f.payload.payload ?? {};
        if (typeof id === 'string' && typeof rev === 'number') onChange({ id, rev });
      }
    };
    ws.onclose = () => {
      clearInterval(heartbeat);
      if (stopped) return;
      timer = setTimeout(open, BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)]!);
      attempt += 1;
    };
    ws.onerror = () => ws.close();
  };
  open();

  return () => {
    stopped = true;
    clearTimeout(timer);
    clearInterval(heartbeat);
    socket?.close();
  };
}
