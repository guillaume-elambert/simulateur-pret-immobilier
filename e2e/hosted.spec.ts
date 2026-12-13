import { expect, test, type Page } from '@playwright/test';
import { MIGRATION_LIST } from '../src/storage/pocketbase/schema';
import {
  browserStorageDump,
  cardNames,
  chooseEngine,
  deleteForever,
  moveToTrash,
  newSimulation,
} from './helpers';
import {
  CONNECTION_KEY,
  PB,
  admin,
  connectContext,
  forgetMigration,
  freshDatabase,
  hasPocketBase,
  journalIds,
  rawDocs,
  schemaVersion,
  seedRawDoc,
  setSchemaVersion,
} from './pb';

test.skip(!hasPocketBase, 'needs a throw-away PocketBase: set PB_URL, PB_ADMIN_EMAIL and PB_ADMIN_PASSWORD');
test.describe.configure({ mode: 'serial' });

const savedConnection = (page: Page) =>
  page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k) ?? 'null') as { url: string; key: string } | null,
    CONNECTION_KEY,
  );

test.describe('hosted database (PocketBase)', () => {
  test('prepares the database from the wizard, copies the local simulations, then works on it', async ({
    page,
  }) => {
    await freshDatabase(); // the wizard prepares it again (and replaces the key): that is what is being tested
    await newSimulation(page, 'Créée en local', 210_000);

    await chooseEngine(page, 'PocketBase');
    await page.getByLabel('Adresse de la base').fill(PB.url);
    await page.getByLabel('E-mail administrateur').fill(PB.email);
    await page.getByLabel('Mot de passe administrateur').fill(PB.password);
    await page.getByRole('button', { name: 'Préparer et tester' }).click();
    await expect(page.getByText('La base est prête et la connexion fonctionne.')).toBeVisible();
    // The password field was emptied as soon as it was sent.
    await expect(page.getByLabel('Mot de passe administrateur')).toHaveCount(0);
    await page.getByRole('button', { name: 'Utiliser cette base' }).click();

    await expect(page.locator('.topbar .pill-status')).toContainText(new URL(PB.url).host);
    await expect(cardNames(page)).toHaveText(['Créée en local']);
    const conn = await savedConnection(page);
    expect(conn?.key).toBeTruthy();
    const docs = await rawDocs(conn!.key);
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({
      rev: 1,
      dataVersion: 1,
      deleted: false,
      data: { name: 'Créée en local' },
    });

    // Creating, editing and trashing now go to the database.
    await newSimulation(page, 'Créée en ligne', 300_000);
    expect((await rawDocs(conn!.key)).map((d) => d.data.name).sort()).toEqual([
      'Créée en ligne',
      'Créée en local',
    ]);
    await page.goto('/#/');
    const card = page.locator('.sim-card').filter({ hasText: 'Créée en ligne' });
    await card.locator('summary[aria-label="Actions"]').click();
    await card.getByRole('button', { name: 'Mettre à la corbeille' }).click();
    await expect(cardNames(page)).toHaveText(['Créée en local']);
    await expect.poll(async () => (await rawDocs(conn!.key)).filter((d) => d.deleted).length).toBe(1);
  });

  test('two devices on the same database see each other live', async ({ browser }) => {
    const key = await freshDatabase();
    const [a, b] = await Promise.all([
      browser.newContext({ locale: 'fr-FR' }),
      browser.newContext({ locale: 'fr-FR' }),
    ]);
    await Promise.all([connectContext(a, key), connectContext(b, key)]);
    const [pa, pb] = [await a.newPage(), await b.newPage()];
    await pb.goto('/#/');
    await expect(pb.getByText('Aucune simulation pour le moment')).toBeVisible();

    // A creates: B sees it without reloading.
    const id = await newSimulation(pa, 'Vue des deux', 200_000);
    await expect(cardNames(pb)).toHaveText(['Vue des deux']);
    // A renames: B's list follows.
    await pa.getByLabel('Nom', { exact: true }).fill('Renommée par A');
    await expect(cardNames(pb)).toHaveText(['Renommée par A']);
    // B opens it and A changes the price: B is told, and the field is updated.
    await pb.goto(`/#/sim/${id}`);
    await pa.getByLabel("Prix d'achat (€)").fill('333000');
    await expect(pb.getByText('Mise à jour depuis un autre appareil')).toBeVisible();
    await expect(pb.getByLabel("Prix d'achat (€)")).toHaveValue(/333/);
    // A trashes it: B, still on the page, is told.
    await pa.goto('/#/');
    const card = pa.locator('.sim-card').filter({ hasText: 'Renommée par A' });
    await card.locator('summary[aria-label="Actions"]').click();
    await card.getByRole('button', { name: 'Mettre à la corbeille' }).click();
    await expect(pb.getByText('mise à la corbeille depuis un autre appareil')).toBeVisible();
    await a.close();
    await b.close();
  });

  test('a field changed on both devices opens the conflict dialog; the user chooses', async ({ browser }) => {
    const key = await freshDatabase();
    const [a, b] = await Promise.all([
      browser.newContext({ locale: 'fr-FR' }),
      browser.newContext({ locale: 'fr-FR' }),
    ]);
    await Promise.all([connectContext(a, key), connectContext(b, key)]);
    const [pa, pb] = [await a.newPage(), await b.newPage()];
    const id = await newSimulation(pa, 'Départ', 100_000);
    await pb.goto(`/#/sim/${id}`);
    await expect(pb.getByLabel('Nom', { exact: true })).toHaveValue('Départ');
    // B loses the database; both rename the same field meanwhile.
    const origin = `${new URL(PB.url).origin}/**`;
    await b.route(origin, (r) => r.abort('connectionrefused'));
    await pb.getByLabel('Nom', { exact: true }).fill('Nom de B');
    await expect(pb.getByText('Gardé sur cet appareil').first()).toBeVisible();
    await pa.getByLabel('Nom', { exact: true }).fill('Nom de A');
    await expect.poll(async () => (await rawDocs(key))[0]?.data.name).toBe('Nom de A');
    // B reconnects: the same field changed on both sides, so the user is asked.
    await b.unroute(origin);
    const dialog = pb.getByRole('dialog');
    await expect(dialog).toContainText('Modifications simultanées', { timeout: 30_000 });
    await dialog.getByRole('button', { name: 'Tout garder de ma version' }).click();
    await dialog.getByRole('button', { name: 'Appliquer mon choix' }).click();
    await expect.poll(async () => (await rawDocs(key))[0]?.data.name).toBe('Nom de B');
    await expect(pa.getByLabel('Nom', { exact: true })).toHaveValue('Nom de B');
    await a.close();
    await b.close();
  });

  test('flags on the home page an offline edit that clashes with another device, even if the simulation was closed', async ({
    browser,
  }) => {
    const key = await freshDatabase();
    const [a, b] = await Promise.all([
      browser.newContext({ locale: 'fr-FR' }),
      browser.newContext({ locale: 'fr-FR' }),
    ]);
    await Promise.all([connectContext(a, key), connectContext(b, key)]);
    const [pa, pb] = [await a.newPage(), await b.newPage()];
    const id = await newSimulation(pa, 'Départ', 100_000);
    await pb.goto(`/#/sim/${id}`);
    await expect(pb.getByLabel('Nom', { exact: true })).toHaveValue('Départ');
    const origin = `${new URL(PB.url).origin}/**`;
    await b.route(origin, (r) => r.abort('connectionrefused'));
    await pb.getByLabel('Nom', { exact: true }).fill('Nom de B');
    await expect(pb.getByText('Gardé sur cet appareil').first()).toBeVisible();
    await pb.goto('/#/'); // B leaves the simulation
    await pa.getByLabel('Nom', { exact: true }).fill('Nom de A');
    await expect.poll(async () => (await rawDocs(key))[0]?.data.name).toBe('Nom de A');
    await b.unroute(origin);
    const banner = pb.getByText(/attendent votre choix/);
    await expect(banner).toBeVisible({ timeout: 30_000 });
    expect((await rawDocs(key))[0]?.data.name).toBe('Nom de A'); // nothing was overwritten behind the user's back
    await pb.getByRole('link', { name: 'Nom de B' }).click();
    await expect(pb.getByRole('dialog')).toContainText('Modifications simultanées');
    await pb.getByRole('dialog').getByRole('button', { name: 'Tout garder de ma version' }).click();
    await pb.getByRole('dialog').getByRole('button', { name: 'Appliquer mon choix' }).click();
    await expect.poll(async () => (await rawDocs(key))[0]?.data.name).toBe('Nom de B');
    await a.close();
    await b.close();
  });

  test('works offline, keeps edits on the device, and sends them when the database is back', async ({
    browser,
  }) => {
    const key = await freshDatabase();
    const ctx = await browser.newContext({ locale: 'fr-FR' });
    await connectContext(ctx, key);
    const page = await ctx.newPage();
    const id = await newSimulation(page, 'Avant la coupure', 120_000);
    await page.goto('/#/');
    await expect(cardNames(page)).toHaveText(['Avant la coupure']);

    // The database becomes unreachable (the app itself is still served).
    const pbOrigin = `${new URL(PB.url).origin}/**`;
    await ctx.route(pbOrigin, (r) => r.abort('connectionrefused'));
    await page.goto(`/#/sim/${id}`);
    await page.getByLabel('Nom', { exact: true }).fill('Pendant la coupure');
    await expect(page.getByText('Gardé sur cet appareil').first()).toBeVisible();
    await expect(page.locator('.topbar .pill-status')).toContainText('Hors ligne');
    expect((await rawDocs(key))[0]?.data.name).toBe('Avant la coupure'); // nothing reached the database
    // A reload while offline still shows the work.
    await page.reload();
    await expect(page.getByLabel('Nom', { exact: true })).toHaveValue('Pendant la coupure');
    await page.goto('/#/');
    await expect(page.getByText('Hors ligne : vous voyez la copie')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Nouvelle simulation' })).toBeDisabled();

    // Back online: the edit is merged and sent by itself.
    await ctx.unroute(pbOrigin);
    await expect
      .poll(async () => (await rawDocs(key))[0]?.data.name, { timeout: 30_000 })
      .toBe('Pendant la coupure');
    await expect(page.locator('.topbar .pill-status')).not.toContainText('Hors ligne', { timeout: 30_000 });
    await ctx.close();
  });

  test('upgrades an outdated database by itself once the administrator signs in, keeping the key and the data', async ({
    browser,
  }) => {
    const key = await freshDatabase();
    await seedRawDoc(key, {
      id: 'dddddddd-0000-4000-8000-000000000001',
      dataVersion: 1,
      data: {
        id: 'dddddddd-0000-4000-8000-000000000001',
        name: 'Gardée pendant la mise à niveau',
        usage: 'primary',
        propertyType: 'apartment',
        acquisition: 'existing',
        priceCents: 1,
        worksCents: 0,
        contributionCents: 0,
        loans: [],
      },
    });
    // The database predates the current layout: layout 0, and its journal does not know the first migration.
    await setSchemaVersion(0);
    await forgetMigration('001_init');
    await forgetMigration('002_purge');
    expect(await schemaVersion()).toBe(0);

    const ctx = await browser.newContext({ locale: 'fr-FR' });
    await connectContext(ctx, key);
    const page = await ctx.newPage();
    await page.goto('/#/');
    await expect(page.getByRole('heading', { name: 'La base doit être mise à niveau' })).toBeVisible();
    // Nothing else is shown or writable while it is outdated.
    await expect(page.getByRole('button', { name: 'Nouvelle simulation' })).toHaveCount(0);

    await page.getByLabel('E-mail administrateur').fill(PB.email);
    await page.getByLabel('Mot de passe administrateur').fill(`${PB.password}-faux`);
    await page.getByRole('button', { name: 'Mettre la base à niveau' }).click();
    await expect(page.getByText('Compte administrateur refusé')).toBeVisible();
    expect(await schemaVersion()).toBe(0); // a refused attempt changed nothing

    await page.getByLabel('Mot de passe administrateur').fill(PB.password);
    await page.getByRole('button', { name: 'Mettre la base à niveau' }).click();
    await expect(cardNames(page)).toHaveText(['Gardée pendant la mise à niveau']);
    expect(await schemaVersion()).toBe(MIGRATION_LIST.length);
    expect(await journalIds()).toEqual(['001_init', '002_purge']);
    // The same key still opens the database, and the credentials were not kept anywhere in the browser.
    expect((await savedConnection(page))?.key).toBe(key);
    const dump = await browserStorageDump(page);
    expect(dump).not.toContain(PB.password);
    expect(dump).not.toContain(PB.email);
    expect(dump).not.toMatch(/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\./); // no administrator token
    await ctx.close();
  });

  test('stops, without writing, on a database prepared by a newer version; Storage stays reachable', async ({
    browser,
  }) => {
    const key = await freshDatabase();
    await setSchemaVersion(99);
    const ctx = await browser.newContext({ locale: 'fr-FR' });
    await connectContext(ctx, key);
    const page = await ctx.newPage();
    await page.goto('/#/');
    await expect(
      page.getByRole('heading', { name: 'Cette base a été préparée par une version plus récente' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Nouvelle simulation' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Ouvrir Stockage' }).click();
    await expect(page.getByRole('heading', { name: /Où stocker/ })).toBeVisible();
    expect(await rawDocs(key)).toHaveLength(0);
    await setSchemaVersion(MIGRATION_LIST.length);
    await page.goto('/#/');
    await page.reload();
    await expect(page.getByRole('button', { name: 'Nouvelle simulation' })).toBeVisible();
    await ctx.close();
  });

  test('explains a refused key and offers the way back', async ({ browser }) => {
    await freshDatabase();
    const ctx = await browser.newContext({ locale: 'fr-FR' });
    await connectContext(ctx, 'une-clé-qui-nest-pas-la-bonne-1234567890');
    const page = await ctx.newPage();
    await page.goto('/#/');
    await expect(
      page.getByRole('heading', { name: "La connexion à la base n'est plus valable" }),
    ).toBeVisible();
    await expect(page.getByText("La clé d'accès de cet appareil est refusée")).toBeVisible();
    await page.getByRole('link', { name: 'Ouvrir Stockage' }).click();
    await page.getByRole('button', { name: 'Revenir au stockage local' }).click();
    await expect(page.locator('.topbar .pill-status')).toContainText('local');
    await expect(page.getByRole('button', { name: 'Nouvelle simulation' })).toBeVisible();
    await ctx.close();
  });

  test('shows documents it cannot read as warnings, lists the others, and leaves them untouched', async ({
    browser,
  }) => {
    const key = await freshDatabase();
    const [future, broken] = ['eeeeeeee-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-000000000002'];
    await seedRawDoc(key, { id: future!, dataVersion: 99, data: { shape: 'newer' } });
    await seedRawDoc(key, { id: broken!, dataVersion: 1, data: { id: broken, name: 3 } });
    const ctx = await browser.newContext({ locale: 'fr-FR' });
    await connectContext(ctx, key);
    const page = await ctx.newPage();
    await newSimulation(page, 'Lisible');
    await page.goto('/#/');
    await expect(cardNames(page)).toHaveText(['Lisible']);
    await expect(page.getByText('plus récente du simulateur')).toBeVisible();
    await expect(page.getByText('ne peuvent pas être lues')).toBeVisible();
    const rows = await rawDocs(key);
    expect(rows.find((r) => r.key === future)).toMatchObject({
      dataVersion: 99,
      rev: 1,
      data: { shape: 'newer' },
    });
    expect(rows.find((r) => r.key === broken)).toMatchObject({ dataVersion: 1, rev: 1 });
    await ctx.close();
  });

  test('deletes from the trash for good, history included, and the other device sees it go', async ({
    browser,
  }) => {
    const key = await freshDatabase();
    const [a, b] = await Promise.all([
      browser.newContext({ locale: 'fr-FR' }),
      browser.newContext({ locale: 'fr-FR' }),
    ]);
    await Promise.all([connectContext(a, key), connectContext(b, key)]);
    const [pa, pb] = [await a.newPage(), await b.newPage()];
    const keep = await newSimulation(pa, 'Gardée', 100_000);
    await newSimulation(pa, 'Jetée', 200_000);
    await pa.getByLabel('Nom', { exact: true }).fill('Jetée et modifiée'); // more than one revision of history
    await expect(pa.getByRole('status').filter({ hasText: 'Enregistré' })).toBeVisible();
    await moveToTrash(pa, 'Jetée et modifiée');
    await pb.goto('/#/trash');
    await expect(pb.locator('.sim-card')).toHaveCount(1);
    await deleteForever(pa, 'Jetée et modifiée');
    await expect(pb.getByText('La corbeille est vide.')).toBeVisible({ timeout: 30_000 });
    expect((await rawDocs(key)).map((d) => d.key)).toEqual([keep]);
    await a.close();
    await b.close();
  });

  test('pairs a second device by link, then both use the same database', async ({ browser }) => {
    const key = await freshDatabase();
    const first = await browser.newContext({ locale: 'fr-FR' });
    await connectContext(first, key);
    const pa = await first.newPage();
    await newSimulation(pa, 'Sur la base partagée', 150_000);

    await pa.goto('/#/storage');
    await pa.getByRole('button', { name: 'Créer le lien' }).click();
    const link = await pa.getByLabel("Lien d'appairage").inputValue();
    expect(link).toContain('#/pair/p1.');

    const second = await browser.newContext({ locale: 'fr-FR' });
    const pb = await second.newPage();
    await pb.goto(link);
    await expect(pb.getByRole('dialog')).toContainText('Connecter cet appareil à une base');
    await expect(pb).toHaveURL(/#\/$/); // the link was wiped from the address bar at once
    await pb.getByRole('dialog').getByRole('button', { name: 'Connecter cet appareil' }).click();
    await expect(pb.locator('.topbar .pill-status')).toContainText(new URL(PB.url).host);
    await expect(cardNames(pb)).toHaveText(['Sur la base partagée']);
    expect((await savedConnection(pb))?.key).toBe(key);
    await first.close();
    await second.close();
  });

  test.afterAll(async () => {
    if (hasPocketBase) {
      await setSchemaVersion(MIGRATION_LIST.length);
      await (
        await admin()
      )('GET', '/api/health');
    }
  });
});
