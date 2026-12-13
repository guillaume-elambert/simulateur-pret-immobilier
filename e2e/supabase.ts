import type { BrowserContext, Page } from '@playwright/test';
import { generateSecret } from '../src/storage/secrets';
import { sha256Hex } from '../src/storage/sha256';
import { prepareDatabase } from '../src/storage/supabase/prepare';
import { DOCS, REVISIONS, setupScript, topicOf } from '../src/storage/supabase/schema';
import { lit, psql } from '../src/storage/supabase/testkit';

/** The throw-away local Supabase stack of the scenarios (same variables as the adapter contract tests). */
export const SB = {
  url: process.env.SUPABASE_URL ?? '',
  apikey: process.env.SUPABASE_ANON_KEY ?? '',
  db: process.env.SUPABASE_DB_URL ?? '',
};
export const hasSupabase = SB.url !== '' && SB.db !== '';
export const CONNECTION_KEY = 'simulateur-pret-immobilier:connection';

/** What the owner holds after the preparation: the access key of the devices and the administration secret. */
export const secrets = { key: generateSecret(), admin: generateSecret() };

const sql = (s: string) => psql(SB.db, s);

/** What the owner does once in the SQL editor of the dashboard. */
export async function runSetupScript(key = secrets.key, admin = secrets.admin) {
  sql(setupScript(await sha256Hex(key), await sha256Hex(admin), await topicOf(key)));
  secrets.key = key;
  secrets.admin = admin;
}

/** A prepared database with nothing in it, whatever an earlier scenario did to it. */
export async function freshDatabase(): Promise<void> {
  sql(
    `drop table if exists public.${DOCS}, public.${REVISIONS} cascade; drop schema if exists private cascade`,
  );
  await runSetupScript(generateSecret(), generateSecret());
  const p = await prepareDatabase(SB.url, SB.apikey, secrets.key, secrets.admin);
  if (!p.ok) throw new Error(`prepare failed: ${p.problem} ${p.detail ?? ''}`);
}

/** The state of a project whose script was never run. */
export function nothingPrepared() {
  sql(`drop table if exists public.${DOCS}, public.${REVISIONS} cascade; drop schema if exists private cascade;
       drop function if exists public.app_schema_version(), public.app_apply_migration(text, text, text, text);
       notify pgrst, 'reload schema'`);
}

export function rawDocs(kind = 'simulation') {
  const out = sql(
    `select coalesce(json_agg(row_to_json(t) order by seq), '[]') from (
       select seq, key, rev, data_version as "dataVersion", deleted, data from public.${DOCS} where kind = ${lit(kind)}) t`,
  ).trim();
  return JSON.parse(out) as {
    key: string;
    rev: number;
    dataVersion: number;
    deleted: boolean;
    data: Record<string, unknown>;
  }[];
}

export function seedRawDoc(row: { id: string; dataVersion: number; data: unknown }) {
  sql(`insert into public.${DOCS} (key, kind, rev, data_version, data, stamp)
       values (${lit(row.id)}, 'simulation', 1, ${row.dataVersion}, $q$${JSON.stringify(row.data)}$q$::jsonb, 'seeded')`);
}

/** How many history rows the database still holds for a document: none once it is deleted for good. */
export const historyRows = (id: string) =>
  Number(sql(`select count(*) from public.${REVISIONS} where doc_id = ${lit(id)}`).trim());

export const journalIds = () =>
  sql('select id from private.migrations order by id').trim().split('\n').filter(Boolean);

/** The journal has not recorded the first migration (and no table exists yet): the app must ask to upgrade. */
export function layoutNotAppliedYet() {
  sql(
    `drop table public.${DOCS}, public.${REVISIONS} cascade; drop function private.sp_journal(); drop function private.sp_purged(); delete from private.migrations`,
  );
}
export const addUnknownMigration = (id = '999_from_the_future') =>
  sql(`insert into private.migrations (id, checksum) values (${lit(id)}, 'x')`);
export const removeMigration = (id = '999_from_the_future') =>
  sql(`delete from private.migrations where id = ${lit(id)}`);

/** Makes this context start already connected to the project (a paired device): once, not at every page load. */
export async function connectContext(context: BrowserContext, key = secrets.key) {
  await context.addInitScript(
    ([storageKey, value]) => {
      if (localStorage.getItem('e2e:seeded')) return;
      localStorage.setItem('e2e:seeded', '1');
      localStorage.setItem(storageKey!, value!);
    },
    [CONNECTION_KEY, JSON.stringify({ engine: 'supabase', url: SB.url, apikey: SB.apikey, key })],
  );
}

export const savedConnection = (page: Page) =>
  page.evaluate(
    (k) =>
      JSON.parse(localStorage.getItem(k) ?? 'null') as {
        engine: string;
        url: string;
        apikey: string;
        key: string;
      } | null,
    CONNECTION_KEY,
  );
