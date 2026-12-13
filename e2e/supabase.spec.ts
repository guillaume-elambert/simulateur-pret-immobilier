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
  SB,
  addUnknownMigration,
  connectContext,
  freshDatabase,
  hasSupabase,
  historyRows,
  journalIds,
  layoutNotAppliedYet,
  nothingPrepared,
  rawDocs,
  removeMigration,
  runSetupScript,
  savedConnection,
  secrets,
  seedRawDoc,
} from './supabase';
import { generateSecret } from '../src/storage/secrets';
import { psql } from '../src/storage/supabase/testkit';

test.skip(
  !hasSupabase,
  'needs a throw-away local Supabase stack: set SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_DB_URL (scripts/start-supabase.sh)',
);
test.describe.configure({ mode: 'serial' });

test.describe('hosted database (Supabase)', () => {
  test('prepares the project in two steps from the wizard, copies the local simulations, then works on it', async ({
    page,
  }) => {
    nothingPrepared();
    await newSimulation(page, 'Créée en local', 210_000);

    await chooseEngine(page, 'Supabase');
    await page.getByLabel('Adresse du projet Supabase').fill(SB.url);
    await page.getByLabel('Clé publique du projet').fill(SB.apikey);
    await page.getByRole('button', { name: 'Générer le script' }).click();

    // Step 1: the owner pastes the script in the SQL editor (here: the same SQL, run as the database owner).
    const script = await page.getByRole('textbox', { name: /^Script de préparation/ }).inputValue();
    const admin = await page
      .getByRole('textbox', { name: "Secret d'administration", exact: true })
      .inputValue();
    expect(script).toContain('create or replace function public.app_apply_migration');
    expect(script).not.toContain(admin); // only fingerprints travel in the script
    psql(SB.db, script);

    // Step 2: the app creates the tables with the administration secret.
    await page.getByRole('button', { name: "J'ai exécuté le script" }).click();
    await expect(page.getByText('La base est prête et la connexion fonctionne.')).toBeVisible({
      timeout: 30_000,
    });
    await page.getByRole('button', { name: 'Utiliser cette base' }).click();

    await expect(page.locator('.topbar .pill-status')).toContainText(new URL(SB.url).host);
    await expect(cardNames(page)).toHaveText(['Créée en local']);
    const saved = await savedConnection(page);
    expect(saved).toMatchObject({ engine: 'supabase', url: SB.url, apikey: SB.apikey });
    expect(Object.keys(saved ?? {}).sort()).toEqual(['apikey', 'engine', 'key', 'url']);
    // The administration secret is nowhere in this browser's storage.
    expect(await browserStorageDump(page)).not.toContain(admin);
    expect(await rawDocs()).toMatchObject([
      { rev: 1, dataVersion: 1, deleted: false, data: { name: 'Créée en local' } },
    ]);

    await newSimulation(page, 'Créée en ligne', 300_000);
    expect((await rawDocs()).map((d) => d.data.name).sort()).toEqual(['Créée en ligne', 'Créée en local']);
    await page.goto('/#/');
    const card = page.locator('.sim-card').filter({ hasText: 'Créée en ligne' });
    await card.locator('summary[aria-label="Actions"]').click();
    await card.getByRole('button', { name: 'Mettre à la corbeille' }).click();
    await expect(cardNames(page)).toHaveText(['Créée en local']);
    await expect.poll(async () => (await rawDocs()).filter((d) => d.deleted).length).toBe(1);

    await page.goto('/#/storage');
    await expect(page.getByRole('button', { name: 'Générer le script' })).toHaveCount(0);
    await expect(
      page.getByText(`Vos simulations sont synchronisées avec ${new URL(SB.url).host}.`),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Tester la connexion' }).click();
    await expect(page.getByText('La connexion fonctionne.')).toBeVisible();
  });

  test('says that the script has not been run, and an unreachable project, creating nothing', async ({
    page,
  }) => {
    nothingPrepared();
    await chooseEngine(page, 'Supabase');
    await page.getByLabel('Adresse du projet Supabase').fill(SB.url);
    await page.getByLabel('Clé publique du projet').fill(SB.apikey);
    await page.getByRole('button', { name: 'Générer le script' }).click();
    await page.getByRole('button', { name: "J'ai exécuté le script" }).click();
    await expect(page.getByText("Le script de préparation n'a pas été exécuté")).toBeVisible({
      timeout: 30_000,
    });

    // The script stays on screen after a failure, so that the same attempt can be retried.
    await expect(page.getByRole('textbox', { name: /^Script de préparation/ })).toBeVisible();
    await page.getByRole('button', { name: 'Annuler' }).click();
    await page.getByLabel('Adresse du projet Supabase').fill('http://127.0.0.1:9');
    await page.getByRole('button', { name: 'Générer le script' }).click();
    await page.getByRole('button', { name: "J'ai exécuté le script" }).click();
    await expect(page.getByText('Le projet ne répond pas')).toBeVisible({ timeout: 30_000 });
    expect(await savedConnection(page)).toBeNull();
  });

  test('two devices on the same project see each other (Realtime Broadcast)', async ({ browser }) => {
    await freshDatabase();
    const [a, b] = await Promise.all([
      browser.newContext({ locale: 'fr-FR' }),
      browser.newContext({ locale: 'fr-FR' }),
    ]);
    await Promise.all([connectContext(a), connectContext(b)]);
    const [pa, pb] = [await a.newPage(), await b.newPage()];
    await pb.goto('/#/');
    await expect(pb.getByText('Aucune simulation pour le moment')).toBeVisible();

    const id = await newSimulation(pa, 'Vue des deux', 200_000);
    await expect(cardNames(pb)).toHaveText(['Vue des deux']);
    await pa.getByLabel('Nom', { exact: true }).fill('Renommée par A');
    await expect(cardNames(pb)).toHaveText(['Renommée par A']);
    await pb.goto(`/#/sim/${id}`);
    await pa.getByLabel("Prix d'achat (€)").fill('333000');
    await expect(pb.getByText('Mise à jour depuis un autre appareil')).toBeVisible();
    await expect(pb.getByLabel("Prix d'achat (€)")).toHaveValue(/333/);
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
    const origin = `${new URL(SB.url).origin}/**`;
    await b.route(origin, (r) => r.abort('connectionrefused'));
    await pb.getByLabel('Nom', { exact: true }).fill('Nom de B');
    await expect(pb.getByText('Gardé sur cet appareil').first()).toBeVisible();
    await pa.getByLabel('Nom', { exact: true }).fill('Nom de A');
    await expect.poll(async () => (await rawDocs())[0]?.data.name).toBe('Nom de A');
    await b.unroute(origin);
    const dialog = pb.getByRole('dialog');
    await expect(dialog).toContainText('Modifications simultanées', { timeout: 40_000 });
    await dialog.getByRole('button', { name: 'Tout garder de ma version' }).click();
    await dialog.getByRole('button', { name: 'Appliquer mon choix' }).click();
    await expect.poll(async () => (await rawDocs())[0]?.data.name).toBe('Nom de B');
    await expect(pa.getByLabel('Nom', { exact: true })).toHaveValue('Nom de B');
    await a.close();
    await b.close();
  });

  test('works offline, keeps edits on the device, and sends them when the project is back', async ({
    browser,
  }) => {
    await freshDatabase();
    const ctx = await browser.newContext({ locale: 'fr-FR' });
    await connectContext(ctx);
    const page = await ctx.newPage();
    const id = await newSimulation(page, 'Avant la coupure', 120_000);
    await page.goto('/#/');
    await expect(cardNames(page)).toHaveText(['Avant la coupure']);

    const dbOrigin = `${new URL(SB.url).origin}/**`;
    await ctx.route(dbOrigin, (r) => r.abort('connectionrefused'));
    await page.goto(`/#/sim/${id}`);
    await page.getByLabel('Nom', { exact: true }).fill('Pendant la coupure');
    await expect(page.getByText('Gardé sur cet appareil').first()).toBeVisible();
    await expect(page.locator('.topbar .pill-status')).toContainText('Hors ligne');
    expect((await rawDocs())[0]?.data.name).toBe('Avant la coupure');
    await page.reload();
    await expect(page.getByLabel('Nom', { exact: true })).toHaveValue('Pendant la coupure');

    await ctx.unroute(dbOrigin);
    await expect
      .poll(async () => (await rawDocs())[0]?.data.name, { timeout: 40_000 })
      .toBe('Pendant la coupure');
    await expect(page.locator('.topbar .pill-status')).not.toContainText('Hors ligne', { timeout: 40_000 });
    await ctx.close();
  });

  test('asks for the administration secret to upgrade an outdated project, refuses a wrong one, never stores it', async ({
    browser,
  }) => {
    await freshDatabase();
    layoutNotAppliedYet();
    expect(journalIds()).toEqual([]);

    const ctx = await browser.newContext({ locale: 'fr-FR' });
    await connectContext(ctx);
    const page = await ctx.newPage();
    await page.goto('/#/');
    await expect(page.getByRole('heading', { name: 'La base doit être mise à niveau' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Nouvelle simulation' })).toHaveCount(0);

    const field = page.getByLabel("Secret d'administration");
    const go = page.getByRole('button', { name: 'Mettre la base à niveau' });
    await field.fill('pas-le-bon-secret');
    await go.click();
    await expect(page.getByText("Secret d'administration refusé")).toBeVisible({ timeout: 30_000 });
    await expect(field).toHaveValue(''); // emptied as soon as it was sent
    expect(journalIds()).toEqual([]);

    await field.fill(secrets.admin);
    await go.click();
    await expect(page.getByText('Aucune simulation pour le moment')).toBeVisible({ timeout: 40_000 });
    expect(journalIds()).toEqual(['001_init', '002_purge']);
    await newSimulation(page, 'Après la mise à niveau', 100_000);
    expect(await rawDocs()).toHaveLength(1);
    const dump = await browserStorageDump(page);
    expect(dump).not.toContain(secrets.admin);
    expect(dump.split(secrets.key).length - 1).toBe(1); // the access key, in the connection entry only
    await ctx.close();
  });

  test('stops, without writing, on a project prepared by a newer version; Storage stays reachable', async ({
    browser,
  }) => {
    await freshDatabase();
    addUnknownMigration();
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
    removeMigration();
    await page.goto('/#/');
    await page.reload();
    await expect(page.getByRole('button', { name: 'Nouvelle simulation' })).toBeVisible();
    await ctx.close();
  });

  test('explains a replaced access key (script run again) and offers the way back', async ({ browser }) => {
    await freshDatabase();
    const ctx = await browser.newContext({ locale: 'fr-FR' });
    await connectContext(ctx); // this device holds the key that is about to be replaced
    await runSetupScript(generateSecret(), secrets.admin); // revocation: same administration secret, new key
    const page = await ctx.newPage();
    await page.goto('/#/');
    await expect(
      page.getByRole('heading', { name: "La connexion à la base n'est plus valable" }),
    ).toBeVisible();
    await expect(page.getByText("Votre clé d'accès est refusée")).toBeVisible();
    await page.getByRole('link', { name: 'Ouvrir Stockage' }).click();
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
    seedRawDoc({ id: future!, dataVersion: 99, data: { shape: 'newer' } });
    seedRawDoc({ id: broken!, dataVersion: 1, data: { id: broken, name: 3 } });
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
    expect(historyRows(gone)).toBeGreaterThan(1);
    await deleteForever(pa, 'Jetée et modifiée');
    await expect(pb.getByText('La corbeille est vide.')).toBeVisible({ timeout: 30_000 });
    expect(historyRows(gone)).toBe(0);
    expect((await rawDocs()).map((d) => d.key)).toEqual([keep]);
    await a.close();
    await b.close();
  });

  test('pairs a second device by link, then both use the same project', async ({ browser }) => {
    await freshDatabase();
    const first = await browser.newContext({ locale: 'fr-FR' });
    await connectContext(first);
    const pa = await first.newPage();
    await newSimulation(pa, 'Sur la base partagée', 150_000);

    await pa.goto('/#/storage');
    await pa.getByRole('button', { name: 'Créer le lien' }).click();
    const link = await pa.getByLabel("Lien d'appairage").inputValue();
    expect(link).toContain('#/pair/p1.');
    expect(link).not.toContain(secrets.key);
    expect(link).not.toContain(secrets.admin);

    const second = await browser.newContext({ locale: 'fr-FR' });
    const pb = await second.newPage();
    await pb.goto(link);
    await expect(pb.getByRole('dialog')).toContainText('Connecter cet appareil à une base');
    await expect(pb).toHaveURL(/#\/$/);
    await pb.getByRole('dialog').getByRole('button', { name: 'Connecter cet appareil' }).click();
    await expect(pb.locator('.topbar .pill-status')).toContainText(new URL(SB.url).host);
    await expect(cardNames(pb)).toHaveText(['Sur la base partagée']);
    expect(await savedConnection(pb)).toEqual({
      engine: 'supabase',
      url: SB.url,
      apikey: SB.apikey,
      key: secrets.key,
    });
    await first.close();
    await second.close();
  });

  test.afterAll(async () => {
    if (hasSupabase) await freshDatabase();
  });
});
