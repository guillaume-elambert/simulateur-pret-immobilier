import { sha256Hex } from '../sha256';

/**
 * Database layout on Supabase (ADR-010, ADR-015, ADR-016, ADR-031). A browser holding only the public (`anon`) key
 * cannot run DDL, so the preparation is in two steps:
 *
 * 1. `setupScript`: SQL that the owner pastes ONCE into the SQL editor. It only creates the private schema, the
 *    migration journal and two functions (`app_schema_version`, `app_apply_migration`), and stores the SHA-256 of the
 *    access key and of the administration secret: neither secret travels in it. Running it again replaces both.
 * 2. `MIGRATION_LIST`: applied by the app through `app_apply_migration`, with the administration secret typed once
 *    for that call (never stored). The tables are created there, so a later layout change needs no new paste.
 *
 * Runtime access is by the access key in the `x-app-key` header (never `Authorization`): row level security lets the
 * `anon` role through only when the header's hash matches. Only INPUTS are stored.
 */
export const DOCS = 'sp_docs';
export const REVISIONS = 'sp_revisions';
export const DEFAULTS_KEY = 'defaults';
export type DocKind = 'simulation' | 'defaults';

export interface Migration {
  id: string;
  description: string;
  /** SQL, additive, run in order in ONE transaction together with the journal row. */
  statements: readonly string[];
}

export const MIGRATION_LIST: readonly Migration[] = [
  {
    id: '001_init',
    description: 'docs + revisions (UNIQUE doc_id,rev) + journal trigger + row level security + broadcast',
    statements: [
      `create table public.${DOCS} (
         seq bigint generated always as identity primary key,
         key text not null unique,
         kind text not null,
         rev integer not null,
         data_version integer not null,
         data jsonb not null,
         deleted boolean not null default false,
         deleted_at text not null default '',
         stamp text not null default ''
       )`,
      `create index ${DOCS}_kind_deleted on public.${DOCS} (kind, deleted)`,
      `create table public.${REVISIONS} (
         seq bigint generated always as identity primary key,
         doc_id text not null,
         rev integer not null,
         data jsonb not null,
         unique (doc_id, rev)
       )`,
      `alter table public.${DOCS} enable row level security`,
      `alter table public.${REVISIONS} enable row level security`,
      `create policy ${DOCS}_access on public.${DOCS} for all to anon using (private.has_access()) with check (private.has_access())`,
      `create policy ${REVISIONS}_read on public.${REVISIONS} for select to anon using (private.has_access())`,
      // Supabase grants every right on a new table to anon/authenticated by default, and row level security does not
      // cover TRUNCATE: start from nothing, then give back exactly what the app needs (no delete, no truncate).
      `revoke all on public.${DOCS}, public.${REVISIONS} from public, anon, authenticated`,
      `grant select, insert, update on public.${DOCS} to anon`,
      `grant select on public.${REVISIONS} to anon`,
      // The journal row and the change announcement are written by the SAME statement that changes the document:
      // a second writer of the same (doc_id, rev) makes the whole statement fail (409), which is the conflict.
      `create or replace function private.sp_journal() returns trigger language plpgsql security definer set search_path = '' as $f$
       declare t text;
       begin
         insert into public.${REVISIONS} (doc_id, rev, data) values (new.key, new.rev, new.data);
         select topic into t from private.app_config where id = 1;
         perform realtime.send(jsonb_build_object('id', new.key, 'rev', new.rev), 'change', t, false);
         return new;
       end $f$`,
      `create trigger ${DOCS}_journal after insert or update on public.${DOCS} for each row execute function private.sp_journal()`,
      `notify pgrst, 'reload schema'`,
    ],
  },
  {
    id: '002_purge',
    description:
      'permanent delete: only a trashed document can be deleted, its history goes with it, others are told',
    statements: [
      // Policies are cumulative (any one that allows is enough): the catch-all policy of the first migration would let a
      // delete through for any row, so it is replaced by one policy per action. Same rights as before for reading,
      // inserting and updating; a delete is allowed for a trashed row only, even for a key holder.
      `drop policy ${DOCS}_access on public.${DOCS}`,
      `create policy ${DOCS}_read on public.${DOCS} for select to anon using (private.has_access())`,
      `create policy ${DOCS}_insert on public.${DOCS} for insert to anon with check (private.has_access())`,
      `create policy ${DOCS}_update on public.${DOCS} for update to anon using (private.has_access()) with check (private.has_access())`,
      `create policy ${DOCS}_purge on public.${DOCS} for delete to anon using (private.has_access() and deleted)`,
      `grant delete on public.${DOCS} to anon`,
      // In the same transaction: the history of the document goes with it, and the other devices are told (revision 0).
      `create or replace function private.sp_purged() returns trigger language plpgsql security definer set search_path = '' as $f$
       declare t text;
       begin
         delete from public.${REVISIONS} where doc_id = old.key;
         select topic into t from private.app_config where id = 1;
         perform realtime.send(jsonb_build_object('id', old.key, 'rev', 0), 'change', t, false);
         return old;
       end $f$`,
      `create trigger ${DOCS}_purged after delete on public.${DOCS} for each row execute function private.sp_purged()`,
      `notify pgrst, 'reload schema'`,
    ],
  },
];

export const SCHEMA_VERSION = MIGRATION_LIST.length;

/** What the journal stores for a migration: its id, description and SQL (a changed migration is detected). */
export const checksumOf = (m: Migration) =>
  sha256Hex(`${m.id}\n${m.description}\n${m.statements.join('\n')}`);

/** Name of the broadcast topic for an access key: derived, so that only key holders can listen. */
export const topicOf = async (accessKey: string) => `sp-${(await sha256Hex(`rt:${accessKey}`)).slice(0, 32)}`;

/**
 * The script to paste once into the SQL editor. `keyHash` and `adminHash` are SHA-256 hex digests (the secrets
 * themselves are never in it). Idempotent: running it again replaces both secrets and keeps the journal.
 */
export function setupScript(keyHash: string, adminHash: string, topic: string): string {
  for (const v of [keyHash, adminHash])
    if (!/^[0-9a-f]{64}$/.test(v)) throw new Error('not a SHA-256 digest');
  if (!/^sp-[0-9a-f]{32}$/.test(topic)) throw new Error('bad topic');
  return `-- Home purchase simulator: database preparation (run once in the SQL editor).
-- Running it again replaces the access key and the administration secret (revocation); the data is left alone.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon;

create table if not exists private.app_config (
  id int primary key check (id = 1),
  key_hash text not null,
  admin_hash text not null,
  topic text not null,
  failures int not null default 0
);
insert into private.app_config (id, key_hash, admin_hash, topic)
  values (1, '${keyHash}', '${adminHash}', '${topic}')
  on conflict (id) do update
  set key_hash = excluded.key_hash, admin_hash = excluded.admin_hash, topic = excluded.topic, failures = 0;
create table if not exists private.migrations (
  id text primary key,
  checksum text not null,
  applied_at timestamptz not null default now()
);
revoke all on private.app_config, private.migrations from public, anon, authenticated;

-- Whether the request carries the access key (header x-app-key; the Authorization header is never used).
create or replace function private.has_access() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.app_config c
    where c.key_hash = encode(sha256(convert_to(
      coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-app-key', ''), 'utf8')), 'hex'))
$$;
grant execute on function private.has_access() to anon;

-- The applied migrations: how the app knows whether the layout is up to date.
create or replace function public.app_schema_version() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_access() then raise exception 'access denied' using errcode = '42501'; end if;
  return jsonb_build_object('migrations', coalesce(
    (select jsonb_agg(jsonb_build_object('id', m.id, 'checksum', m.checksum) order by m.id) from private.migrations m),
    '[]'::jsonb));
end $$;

-- Applies one migration, once, if the administration secret is right (it runs SQL as the database owner: that secret
-- is the only barrier, keep it safe). After 10 wrong secrets it refuses everything until this script is run again.
create or replace function public.app_apply_migration(p_admin text, p_id text, p_checksum text, p_sql text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare cfg private.app_config%rowtype; have text;
begin
  if not private.has_access() then raise exception 'access denied' using errcode = '42501'; end if;
  select * into cfg from private.app_config where id = 1 for update;
  if cfg.failures >= 10 then return jsonb_build_object('ok', false, 'reason', 'locked'); end if;
  if encode(sha256(convert_to(coalesce(p_admin, ''), 'utf8')), 'hex') <> cfg.admin_hash then
    update private.app_config set failures = failures + 1 where id = 1;
    return jsonb_build_object('ok', false, 'reason', 'bad_admin');
  end if;
  update private.app_config set failures = 0 where id = 1;
  select checksum into have from private.migrations where id = p_id;
  if found then return jsonb_build_object('ok', true, 'applied', false, 'checksum', have); end if;
  execute p_sql;
  insert into private.migrations (id, checksum) values (p_id, p_checksum);
  return jsonb_build_object('ok', true, 'applied', true, 'checksum', p_checksum);
end $$;

revoke all on function public.app_schema_version(), public.app_apply_migration(text, text, text, text) from public;
grant execute on function public.app_schema_version(), public.app_apply_migration(text, text, text, text) to anon;
notify pgrst, 'reload schema';
`;
}
