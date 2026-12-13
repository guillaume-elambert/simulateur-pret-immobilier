import type { BrowserContext, Page } from '@playwright/test';
import { call } from '../src/storage/pocketbase/client';
import { openAdmin, type Send } from '../src/storage/pocketbase/migrate';
import { provision } from '../src/storage/pocketbase/provision';
import { DOCS, MIGRATIONS, PROBE_KEY, REVISIONS } from '../src/storage/pocketbase/schema';

/** The throw-away PocketBase of the hosted scenarios (same variables as the adapter contract tests). */
export const PB = {
  url: process.env.PB_URL ?? '',
  email: process.env.PB_ADMIN_EMAIL ?? '',
  password: process.env.PB_ADMIN_PASSWORD ?? '',
};
export const hasPocketBase = PB.url !== '';
export const CONNECTION_KEY = 'simulateur-pret-immobilier:connection';

export async function admin(): Promise<Send> {
  const a = await openAdmin(PB.url, PB.email, PB.password);
  if (!a.ok) throw new Error(`administrator sign-in failed: ${a.problem}`);
  return a.send;
}

/** A prepared database with nothing in it but the witness row: returns the access key. */
export async function freshDatabase(): Promise<string> {
  const send = await admin();
  // Back to the shipped layout, whatever an earlier scenario did to it.
  await setSchemaVersion(1);
  const p = await provision(PB.url, PB.email, PB.password, new Date().toISOString());
  if (!p.ok) throw new Error(`provision failed: ${p.problem}`);
  for (const [name, filter] of [
    [DOCS, `kind != "probe"`],
    [REVISIONS, ''],
  ] as const) {
    for (;;) {
      const q = `perPage=200&skipTotal=1${filter ? `&filter=${encodeURIComponent(filter)}` : ''}`;
      const r = await send<{ items: { id: string }[] }>('GET', `/api/collections/${name}/records?${q}`);
      if (r.body.items.length === 0) break;
      await Promise.all(r.body.items.map((i) => send('DELETE', `/api/collections/${name}/records/${i.id}`)));
    }
  }
  return p.key;
}

const probeRow = async (send: Send) =>
  (
    await send<{ items: { id: string; rev: number; data: { schemaVersion?: number } }[] }>(
      'GET',
      `/api/collections/${DOCS}/records?filter=${encodeURIComponent(`key="${PROBE_KEY}"`)}&perPage=1`,
    )
  ).body.items[0];

/** Pretends the database is at layout `v` (older or newer than the app expects). */
export async function setSchemaVersion(v: number) {
  const send = await admin();
  const row = await probeRow(send);
  if (row) await send('PATCH', `/api/collections/${DOCS}/records/${row.id}`, { data: { schemaVersion: v } });
}

export async function schemaVersion(): Promise<number | undefined> {
  return (await probeRow(await admin()))?.data.schemaVersion;
}

export async function journalIds(): Promise<string[]> {
  const r = await (
    await admin()
  )<{ items: { migrationId: string }[] }>('GET', `/api/collections/${MIGRATIONS}/records?perPage=200`);
  return r.body.items.map((i) => i.migrationId).sort();
}

/** Removes a migration from the journal (as if the database predated it). */
export async function forgetMigration(id: string) {
  const send = await admin();
  const r = await send<{ items: { id: string; migrationId: string }[] }>(
    'GET',
    `/api/collections/${MIGRATIONS}/records?perPage=200`,
  );
  for (const row of r.body.items)
    if (row.migrationId === id) await send('DELETE', `/api/collections/${MIGRATIONS}/records/${row.id}`);
}

const headers = (key: string) => ({ 'x-key': key });

/** The documents of the database as stored, read with the access key. */
export async function rawDocs(key: string, kind: string = 'simulation') {
  const r = await call<{ items: Record<string, unknown>[] }>(
    PB.url,
    'GET',
    `/api/collections/${DOCS}/records?filter=${encodeURIComponent(`kind="${kind}"`)}&perPage=200&skipTotal=1`,
    { headers: headers(key) },
  );
  return r.body.items as {
    key: string;
    rev: number;
    dataVersion: number;
    deleted: boolean;
    data: Record<string, unknown>;
  }[];
}

/** Writes a row exactly as given (an older, newer or broken build would have), with the access key only. */
export async function seedRawDoc(key: string, row: { id: string; dataVersion: number; data: unknown }) {
  const r = await call(PB.url, 'POST', `/api/collections/${DOCS}/records`, {
    headers: headers(key),
    body: {
      key: row.id,
      kind: 'simulation',
      rev: 1,
      prevRev: 0,
      dataVersion: row.dataVersion,
      data: row.data,
      deleted: false,
      deletedAt: '',
      stamp: 'seeded',
    },
  });
  if (r.status !== 200) throw new Error(`seed failed: ${r.status}`);
}

/** Makes this context start already connected to the database (a paired device): once, not at every page load. */
export async function connectContext(context: BrowserContext, key: string) {
  await context.addInitScript(
    ([storageKey, value]) => {
      if (localStorage.getItem('e2e:seeded')) return;
      localStorage.setItem('e2e:seeded', '1');
      localStorage.setItem(storageKey!, value!);
    },
    [CONNECTION_KEY, JSON.stringify({ engine: 'pocketbase', url: PB.url, key })],
  );
}

/** Everything a page keeps in this browser, as text: localStorage, sessionStorage and every IndexedDB. */
export async function browserStorageDump(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const out: string[] = [JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage })];
    const dbs = (await indexedDB.databases?.()) ?? [];
    for (const info of dbs) {
      if (!info.name) continue;
      const db: IDBDatabase = await new Promise((resolve, reject) => {
        const r = indexedDB.open(info.name!);
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      for (const store of [...db.objectStoreNames]) {
        const rows = await new Promise<unknown[]>((resolve) => {
          const q = db.transaction(store).objectStore(store).getAll();
          q.onsuccess = () => resolve(q.result);
        });
        out.push(`${info.name}/${store}: ${JSON.stringify(rows)}`);
      }
      db.close();
    }
    return out.join('\n');
  });
}
