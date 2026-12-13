import { z } from 'zod';
import type { StorageAdapter } from './adapter';
import { LocalAdapter } from './local';
import { LibsqlAdapter } from './libsql/adapter';
import { normalizeLibsqlUrl } from './libsql/client';
import { PocketBaseAdapter } from './pocketbase/adapter';
import { SupabaseAdapter } from './supabase/adapter';

/**
 * Which store the app uses, kept in this browser only. The access key is the runtime credential of ADR-011: it is
 * stored here and nowhere else, and never leaves in an export or a share link. Administration credentials are NOT
 * part of it (CLAUDE.md rule 8).
 */
export const CONNECTION_STORAGE_KEY = 'simulateur-pret-immobilier:connection';
export const LOCAL_DB_NAME = 'simulateur-pret-immobilier';

/**
 * `key` is the runtime credential of the engine: PocketBase's generated access key, or libSQL's access token (a JWT
 * the user keeps; empty for a `sqld` without authentication). Either way it is the ONLY secret kept here: libSQL has no
 * separate administration credential (ADR-031). Supabase: the access key checked by row level security.
 */
export const ConnectionSchema = z.discriminatedUnion('engine', [
  z.object({ engine: z.literal('pocketbase'), url: z.url(), key: z.string().min(16) }).strict(),
  z.object({ engine: z.literal('libsql'), url: z.url(), key: z.string() }).strict(),
  // `apikey` is the project's PUBLIC key (not a secret); `key` is the access key. The administration secret that
  // upgrades the layout is never part of a connection.
  z
    .object({
      engine: z.literal('supabase'),
      url: z.url(),
      apikey: z.string().min(1),
      key: z.string().min(16),
    })
    .strict(),
]);
export type Connection = z.infer<typeof ConnectionSchema>;
export type Engine = Connection['engine'];

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function loadConnection(store: Store = localStorage): Connection | null {
  try {
    const raw = store.getItem(CONNECTION_STORAGE_KEY);
    if (raw === null) return null;
    const parsed = ConnectionSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export const saveConnection = (c: Connection, store: Store = localStorage) =>
  store.setItem(CONNECTION_STORAGE_KEY, JSON.stringify(ConnectionSchema.parse(c)));

export const clearConnection = (store: Store = localStorage) => store.removeItem(CONNECTION_STORAGE_KEY);

export function createAdapter(c: Connection | null): StorageAdapter {
  if (!c) return new LocalAdapter(LOCAL_DB_NAME);
  if (c.engine === 'pocketbase') return new PocketBaseAdapter(c.url, c.key);
  if (c.engine === 'supabase') return new SupabaseAdapter(c.url, c.apikey, c.key);
  const n = normalizeLibsqlUrl(c.url);
  return new LibsqlAdapter(n.ok ? n.url : c.url, c.key);
}
