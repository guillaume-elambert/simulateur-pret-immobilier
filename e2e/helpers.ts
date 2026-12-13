import { expect, type Page } from '@playwright/test';

/** The name of the local IndexedDB (src/storage/connection.ts). */
export const LOCAL_DB = 'simulateur-pret-immobilier';

/** Creates a simulation from the home page and fills its name (and price); returns its id once it is saved. */
export async function newSimulation(page: Page, name: string, priceEuros?: number): Promise<string> {
  await page.goto('/#/');
  await page.getByRole('button', { name: 'Nouvelle simulation' }).click();
  await expect(page).toHaveURL(/#\/sim\/[0-9a-f-]{36}$/);
  const id = page.url().split('/sim/')[1]!;
  await page.getByLabel('Nom', { exact: true }).fill(name);
  if (priceEuros !== undefined) await page.getByLabel("Prix d'achat (€)").fill(String(priceEuros));
  await expect(page.getByRole('status').filter({ hasText: 'Enregistré' })).toBeVisible();
  return id;
}

/** The names of the simulation cards on the home page. */
export const cardNames = (page: Page) => page.locator('.sim-card h3');

/** A page on the app's origin that does not run the app: used to prepare IndexedDB before the app opens it. */
export async function blankPage(page: Page) {
  await page.route('**/__blank', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>blank</title>' }),
  );
  await page.goto('/__blank');
}

/** A document as the local store holds it. */
export interface RawLocal {
  id: string;
  rev?: number;
  dataVersion: number;
  updatedAt?: string;
  deletedAt?: string | null;
  data: unknown;
}

/** Creates the local database (at `version`, with the app's stores) and writes rows into it, bypassing the app. */
export async function seedLocal(page: Page, rows: RawLocal[], version = 1) {
  await page.evaluate(
    async ({ name, rows, version }) => {
      const db: IDBDatabase = await new Promise((resolve, reject) => {
        const r = indexedDB.open(name, version);
        r.onupgradeneeded = () => {
          const d = r.result;
          if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta');
          if (!d.objectStoreNames.contains('simulations'))
            d.createObjectStore('simulations', { keyPath: 'id' });
        };
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      const tx = db.transaction('simulations', 'readwrite');
      for (const row of rows) {
        tx.objectStore('simulations').put({ rev: 1, updatedAt: 'x', deletedAt: null, ...row });
      }
      await new Promise((resolve) => (tx.oncomplete = resolve));
      db.close();
    },
    { name: LOCAL_DB, rows, version },
  );
}

/** One row of the local store, as stored (null: none). */
export async function readLocal(page: Page, id: string) {
  return page.evaluate(
    async ({ name, id }) => {
      const db: IDBDatabase = await new Promise((resolve, reject) => {
        const r = indexedDB.open(name);
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      const row = await new Promise((resolve) => {
        const q = db.transaction('simulations').objectStore('simulations').get(id);
        q.onsuccess = () => resolve(q.result ?? null);
      });
      db.close();
      return row as Record<string, unknown> | null;
    },
    { name: LOCAL_DB, id },
  );
}

/** A valid simulation, in the format the app writes. */
export const validSimulation = (id: string, name: string) => ({
  id,
  name,
  usage: 'primary',
  propertyType: 'apartment',
  acquisition: 'existing',
  priceCents: 15_000_000,
  worksCents: 0,
  contributionCents: 1_000_000,
  loans: [],
});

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

/** On the Storage page (local storage), picks the database type to set up: only its form is then shown. */
export async function chooseEngine(page: Page, engine: 'PocketBase' | 'libSQL / Turso' | 'Supabase') {
  await page.goto('/#/storage');
  await page.getByRole('radio', { name: new RegExp(engine) }).click();
}

/** Home page: moves the simulation called `name` to the trash. */
export async function moveToTrash(page: Page, name: string) {
  await page.goto('/#/');
  const card = page.locator('.sim-card').filter({ hasText: name });
  await card.locator('summary[aria-label="Actions"]').click();
  await card.getByRole('button', { name: 'Mettre à la corbeille' }).click();
  await expect(card).toHaveCount(0);
}

/** Trash page: deletes the simulation called `name` for good, after confirming. */
export async function deleteForever(page: Page, name: string) {
  await page.goto('/#/trash');
  const card = page.locator('.sim-card').filter({ hasText: name });
  await card.getByRole('button', { name: 'Supprimer définitivement' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(name);
  await dialog.getByRole('button', { name: 'Supprimer définitivement' }).click();
  await expect(card).toHaveCount(0);
}
