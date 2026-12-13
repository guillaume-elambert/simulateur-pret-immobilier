import { expect, test } from '@playwright/test';
import {
  browserStorageDump,
  cardNames,
  chooseEngine,
  deleteForever,
  moveToTrash,
  newSimulation,
} from './helpers';
import {
  LS,
  addUnknownMigration,
  connectContext,
  freshDatabase,
  hasLibsql,
  historyRows,
  journalIds,
  layoutNotAppliedYet,
  rawDocs,
  removeMigration,
  savedConnection,
  seedRawDoc,
} from './libsql';

test.skip(
  !hasLibsql,
  'needs a throw-away sqld: set LIBSQL_URL and LIBSQL_TOKEN (see scripts/libsql-keys.mjs)',
);
test.describe.configure({ mode: 'serial' });

const wrongToken = () => `${LS.token.slice(0, -6)}AAAAAA`;

test.describe('hosted database (libSQL)', () => {
  test('prepares the database from the wizard, copies the local simulations, then works on it', async ({
    page,
  }) => {
    await freshDatabase();
    await newSimulation(page, 'Créée en local', 210_000);

    await chooseEngine(page, 'libSQL / Turso');
    await page.getByLabel('Adresse du serveur libSQL').fill(LS.url);
    await page.getByLabel("Jeton d'accès").fill(LS.token);
    await page.getByRole('button', { name: 'Préparer la base libSQL' }).click();
    await expect(page.getByText('La base est prête et la connexion fonctionne.')).toBeVisible();
    await page.getByRole('button', { name: 'Utiliser cette base' }).click();

    await expect(page.locator('.topbar .pill-status')).toContainText(new URL(LS.url).host);
    await expect(cardNames(page)).toHaveText(['Créée en local']);
    expect(await savedConnection(page)).toEqual({ engine: 'libsql', url: LS.url, key: LS.token });
    expect(await rawDocs()).toMatchObject([
      { rev: 1, dataVersion: 1, deleted: false, data: { name: 'Créée en local' } },
    ]);

    // Creating, editing and trashing now go to the database.
    await newSimulation(page, 'Créée en ligne', 300_000);
    expect((await rawDocs()).map((d) => d.data.name).sort()).toEqual(['Créée en ligne', 'Créée en local']);
    await page.goto('/#/');
    const card = page.locator('.sim-card').filter({ hasText: 'Créée en ligne' });
    await card.locator('summary[aria-label="Actions"]').click();
    await card.getByRole('button', { name: 'Mettre à la corbeille' }).click();
    await expect(cardNames(page)).toHaveText(['Créée en local']);
    await expect.poll(async () => (await rawDocs()).filter((d) => d.deleted).length).toBe(1);

    // The wizard now shows this engine as the active one, and no other form.
    await page.goto('/#/storage');
    await expect(page.getByRole('button', { name: 'Préparer la base libSQL' })).toHaveCount(0);
    await expect(
      page.getByText(`Vos simulations sont synchronisées avec ${new URL(LS.url).host}.`),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Tester la connexion' }).click();
    await expect(page.getByText('La connexion fonctionne.')).toBeVisible();
  });

  test('explains a refused token, a read-only token and an address that is not libSQL, creating nothing', async ({
    page,
  }) => {
    await freshDatabase();
    await chooseEngine(page, 'libSQL / Turso');
    const url = page.getByLabel('Adresse du serveur libSQL');
    const token = page.getByLabel("Jeton d'accès");
    const prepare = page.getByRole('button', { name: 'Préparer la base libSQL' });

    await url.fill(LS.url);
    await token.fill(wrongToken());
    await prepare.click();
    await expect(page.getByText('Le jeton est refusé')).toBeVisible();

    await token.fill('');
    await prepare.click();
    await expect(page.getByText('Le jeton est refusé')).toBeVisible();

    await token.fill(LS.tokenRo);
    await prepare.click();
    await expect(page.getByText('Ce jeton ne peut que lire')).toBeVisible();

    await token.fill(LS.token);
    await url.fill(`${LS.url}/pas-libsql`);
    await prepare.click();
    // A 404 carries no CORS headers: the browser cannot read it and does not tell it from an unreachable server
    // (the `not_libsql` diagnosis exists for what a browser can see, and is covered by the adapter contract).
    await expect(page.getByText('La base ne répond pas')).toBeVisible();

    await url.fill('http://127.0.0.1:9');
    await prepare.click();
    await expect(page.getByText('La base ne répond pas')).toBeVisible();
    expect(await savedConnection(page)).toBeNull();
  });

  test('two devices on the same database see each other (by polling)', async ({ browser }) => {
    await freshDatabase();
    const [a, b] = await Promise.all([
      browser.newContext({ locale: 'fr-FR' }),
      browser.newContext({ locale: 'fr-FR' }),
    ]);
    await Promise.all([connectContext(a), connectContext(b)]);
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
    await freshDatabase();
    const [a, b] = await Promise.all([
      browser.newContext({ locale: 'fr-FR' }),
      browser.newContext({ locale: 'fr-FR' }),
    ]);
    await Promise.all([connectContext(a), connectContext(b)]);
    const [pa, pb] = [await a.newPage(), await b.newPage()];
    const id = await newSimulation(pa, 'Départ', 100_000);
    await pb.goto(`/#/sim/${id}`);
    await expect(pb.getByLabel('Nom', { exact: true })).toHaveValue('Départ');
    // B loses the database; both rename the same field meanwhile.
    const origin = `${new URL(LS.url).origin}/**`;
    await b.route(origin, (r) => r.abort('connectionrefused'));
    await pb.getByLabel('Nom', { exact: true }).fill('Nom de B');
    await expect(pb.getByText('Gardé sur cet appareil').first()).toBeVisible();
    await pa.getByLabel('Nom', { exact: true }).fill('Nom de A');
    await expect.poll(async () => (await rawDocs())[0]?.data.name).toBe('Nom de A');
    // B reconnects: the same field changed on both sides, so the user is asked.
    await b.unroute(origin);
    const dialog = pb.getByRole('dialog');
    await expect(dialog).toContainText('Modifications simultanées', { timeout: 30_000 });
    await dialog.getByRole('button', { name: 'Tout garder de ma version' }).click();
    await dialog.getByRole('button', { name: 'Appliquer mon choix' }).click();
    await expect.poll(async () => (await rawDocs())[0]?.data.name).toBe('Nom de B');
    await expect(pa.getByLabel('Nom', { exact: true })).toHaveValue('Nom de B');
    await a.close();
    await b.close();
  });

  test('works offline, keeps edits on the device, and sends them when the database is back', async ({
    browser,
  }) => {
    await freshDatabase();
    const ctx = await browser.newContext({ locale: 'fr-FR' });
    await connectContext(ctx);
    const page = await ctx.newPage();
    const id = await newSimulation(page, 'Avant la coupure', 120_000);
    await page.goto('/#/');
    await expect(cardNames(page)).toHaveText(['Avant la coupure']);

    // The database becomes unreachable (the app itself is still served).
    const dbOrigin = `${new URL(LS.url).origin}/**`;
    await ctx.route(dbOrigin, (r) => r.abort('connectionrefused'));
    await page.goto(`/#/sim/${id}`);
    await page.getByLabel('Nom', { exact: true }).fill('Pendant la coupure');
    await expect(page.getByText('Gardé sur cet appareil').first()).toBeVisible();
    await expect(page.locator('.topbar .pill-status')).toContainText('Hors ligne');
    expect((await rawDocs())[0]?.data.name).toBe('Avant la coupure'); // nothing reached the database
    // A reload while offline still shows the work.
    await page.reload();
    await expect(page.getByLabel('Nom', { exact: true })).toHaveValue('Pendant la coupure');
    await page.goto('/#/');
    await expect(page.getByText('Hors ligne : vous voyez la copie')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Nouvelle simulation' })).toBeDisabled();

    // Back online: the edit is merged and sent by itself.
    await ctx.unroute(dbOrigin);
    await expect
      .poll(async () => (await rawDocs())[0]?.data.name, { timeout: 30_000 })
      .toBe('Pendant la coupure');
    await expect(page.locator('.topbar .pill-status')).not.toContainText('Hors ligne', { timeout: 30_000 });
    await ctx.close();
  });

  test('upgrades an outdated database by itself, asking nothing, keeping the token as the only credential', async ({
    browser,
  }) => {
    await freshDatabase();
    await layoutNotAppliedYet(); // a journal that has not recorded the first migration, and no table yet
    expect(await journalIds()).toEqual([]);

    const ctx = await browser.newContext({ locale: 'fr-FR' });
    await connectContext(ctx);
    const page = await ctx.newPage();
    await page.goto('/#/');
    // No form, no administrator account: the app goes straight to the home page.
    await expect(page.getByText('Aucune simulation pour le moment')).toBeVisible();
    await expect(page.getByLabel('Mot de passe administrateur')).toHaveCount(0);
    expect(await journalIds()).toEqual(['001_init']);
    await newSimulation(page, 'Après la mise à niveau', 100_000);
    expect(await rawDocs()).toHaveLength(1);
    // The token is the only secret kept, and only in the connection entry (not in the copy of the data).
    const dump = await browserStorageDump(page);
    expect(dump.split(LS.token).length - 1).toBe(1);
    expect(await savedConnection(page)).toEqual({ engine: 'libsql', url: LS.url, key: LS.token });
    await ctx.close();
  });

  test('says why when the automatic upgrade cannot write (read-only token), and changes nothing', async ({
    browser,
  }) => {
    await freshDatabase();
    await layoutNotAppliedYet();
    const ctx = await browser.newContext({ locale: 'fr-FR' });
    await connectContext(ctx, LS.tokenRo);
    const page = await ctx.newPage();
    await page.goto('/#/');
    await expect(page.getByRole('heading', { name: 'La base doit être mise à niveau' })).toBeVisible();
    await expect(page.getByText('La mise à niveau automatique de la base a échoué')).toBeVisible();
    await expect(page.getByText('Ce jeton ne peut que lire')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Nouvelle simulation' })).toHaveCount(0);
    expect(await journalIds()).toEqual([]);
    await ctx.close();
  });

  test('stops, without writing, on a database prepared by a newer version; Storage stays reachable', async ({
    browser,
  }) => {
    await freshDatabase();
    await addUnknownMigration();
    const ctx = await browser.newContext({ locale: 'fr-FR' });
    await connectContext(ctx);
    const page = await ctx.newPage();
    await page.goto('/#/');
    await expect(
      page.getByRole('heading', { name: 'Cette base a été préparée par une version plus récente' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Nouvelle simulation' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Ouvrir Stockage' }).click();
    await expect(page.getByRole('heading', { name: /Où stocker/ })).toBeVisible();
    expect(await rawDocs()).toHaveLength(0);
    await removeMigration();
    await page.goto('/#/');
    await page.reload();
    await expect(page.getByRole('button', { name: 'Nouvelle simulation' })).toBeVisible();
    await ctx.close();
  });

  test('explains a refused token and offers the way back', async ({ browser }) => {
    await freshDatabase();
    const ctx = await browser.newContext({ locale: 'fr-FR' });
    await connectContext(ctx, wrongToken());
    const page = await ctx.newPage();
    await page.goto('/#/');
    await expect(
      page.getByRole('heading', { name: "La connexion à la base n'est plus valable" }),
    ).toBeVisible();
    await expect(page.getByText('Le jeton de cet appareil est refusé')).toBeVisible();
    await page.getByRole('link', { name: 'Ouvrir Stockage' }).click();
    // The database cannot be read, so copying from it is off by itself: the way back is not blocked.
    await expect(page.getByRole('switch', { name: /Copier les simulations de la base/ })).not.toBeChecked();
    await page.getByRole('button', { name: 'Revenir au stockage local' }).click();
    await expect(page.locator('.topbar .pill-status')).toContainText('local');
    await expect(page.getByRole('button', { name: 'Nouvelle simulation' })).toBeVisible();
    await ctx.close();
  });

  test('shows documents it cannot read as warnings, lists the others, and leaves them untouched', async ({
    browser,
  }) => {
    await freshDatabase();
    const [future, broken] = ['eeeeeeee-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-000000000002'];
    await seedRawDoc({ id: future!, dataVersion: 99, data: { shape: 'newer' } });
    await seedRawDoc({ id: broken!, dataVersion: 1, data: { id: broken, name: 3 } });
    const ctx = await browser.newContext({ locale: 'fr-FR' });
    await connectContext(ctx);
    const page = await ctx.newPage();
    await newSimulation(page, 'Lisible');
    await page.goto('/#/');
    await expect(cardNames(page)).toHaveText(['Lisible']);
    await expect(page.getByText('plus récente du simulateur')).toBeVisible();
    await expect(page.getByText('ne peuvent pas être lues')).toBeVisible();
    const rows = await rawDocs();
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
    await freshDatabase();
    const [a, b] = await Promise.all([
      browser.newContext({ locale: 'fr-FR' }),
      browser.newContext({ locale: 'fr-FR' }),
    ]);
    await Promise.all([connectContext(a), connectContext(b)]);
    const [pa, pb] = [await a.newPage(), await b.newPage()];
    const keep = await newSimulation(pa, 'Gardée', 100_000);
    const gone = await newSimulation(pa, 'Jetée', 200_000);
    await pa.getByLabel('Nom', { exact: true }).fill('Jetée et modifiée'); // more than one revision of history
    await expect(pa.getByRole('status').filter({ hasText: 'Enregistré' })).toBeVisible();
    await moveToTrash(pa, 'Jetée et modifiée');
    await pb.goto('/#/trash');
    await expect(pb.locator('.sim-card')).toHaveCount(1);
    expect(await historyRows(gone)).toBeGreaterThan(1);
    await deleteForever(pa, 'Jetée et modifiée');
    await expect(pb.getByText('La corbeille est vide.')).toBeVisible({ timeout: 30_000 });
    expect(await historyRows(gone)).toBe(0);
    expect((await rawDocs()).map((d) => d.key)).toEqual([keep]);
    await a.close();
    await b.close();
  });

  test('pairs a second device by link, then both use the same database', async ({ browser }) => {
    await freshDatabase();
    const first = await browser.newContext({ locale: 'fr-FR' });
    await connectContext(first);
    const pa = await first.newPage();
    await newSimulation(pa, 'Sur la base partagée', 150_000);

    await pa.goto('/#/storage');
    await pa.getByRole('button', { name: 'Créer le lien' }).click();
    const link = await pa.getByLabel("Lien d'appairage").inputValue();
    expect(link).toContain('#/pair/p1.');
    expect(link).not.toContain(LS.token); // the token is not readable in the link itself

    const second = await browser.newContext({ locale: 'fr-FR' });
    const pb = await second.newPage();
    await pb.goto(link);
    await expect(pb.getByRole('dialog')).toContainText('Connecter cet appareil à une base');
    await expect(pb).toHaveURL(/#\/$/); // the link was wiped from the address bar at once
    await pb.getByRole('dialog').getByRole('button', { name: 'Connecter cet appareil' }).click();
    await expect(pb.locator('.topbar .pill-status')).toContainText(new URL(LS.url).host);
    await expect(cardNames(pb)).toHaveText(['Sur la base partagée']);
    expect(await savedConnection(pb)).toEqual({ engine: 'libsql', url: LS.url, key: LS.token });
    await first.close();
    await second.close();
  });

  test.afterAll(async () => {
    if (hasLibsql) await freshDatabase();
  });
});
