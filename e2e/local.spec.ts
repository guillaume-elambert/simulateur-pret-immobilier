import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import {
  blankPage,
  cardNames,
  deleteForever,
  moveToTrash,
  newSimulation,
  readLocal,
  seedLocal,
  validSimulation,
} from './helpers';

test.describe('local storage', () => {
  test('starts empty, with the disclaimer and the storage chip visible', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Mes simulations' })).toBeVisible();
    await expect(page.getByText('Aucune simulation pour le moment')).toBeVisible();
    await expect(page.locator('.topbar .pill-status')).toContainText('local');
    await expect(page.getByRole('note')).toContainText('indicative');
  });

  test('creates a simulation and finds it again after a reload', async ({ page }) => {
    const id = await newSimulation(page, 'Appart Lyon', 250_000);
    await page.reload();
    await expect(page.getByLabel('Nom', { exact: true })).toHaveValue('Appart Lyon');
    await expect(page.getByLabel("Prix d'achat (€)")).toHaveValue(/250/);
    await page.goto('/#/');
    await expect(cardNames(page)).toHaveText(['Appart Lyon']);
    // The card computes the project cost (price + fees: a little over the price), it does not just echo the price.
    await expect(page.locator('.sim-card').first()).toContainText(/Coût projet\s*2[5-9]\d\D?\d{3}/);
    const stored = await readLocal(page, id);
    expect(stored).toMatchObject({ id, rev: expect.any(Number), dataVersion: 1, deletedAt: null });
  });

  test('deletes from the trash for good, one by one or all at once, only after a confirmation', async ({
    page,
  }) => {
    const ids = [
      await newSimulation(page, 'À garder'),
      await newSimulation(page, 'À jeter'),
      await newSimulation(page, 'Aussi'),
    ];
    await moveToTrash(page, 'À jeter');
    await moveToTrash(page, 'Aussi');
    await page.goto('/#/trash');
    // Cancelling changes nothing.
    await page
      .locator('.sim-card')
      .filter({ hasText: 'À jeter' })
      .getByRole('button', { name: 'Supprimer définitivement' })
      .click();
    await page.getByRole('dialog').getByRole('button', { name: 'Annuler' }).click();
    await expect(page.locator('.sim-card')).toHaveCount(2);
    expect(await readLocal(page, ids[1]!)).not.toBeNull();
    // One simulation.
    await deleteForever(page, 'À jeter');
    await expect(page.locator('.sim-card')).toHaveCount(1);
    expect(await readLocal(page, ids[1]!)).toBeNull();
    // The whole trash; the live simulation is not touched.
    await page.getByRole('button', { name: 'Vider la corbeille' }).click();
    await expect(page.getByRole('dialog')).toContainText('sera supprimée');
    await page.getByRole('dialog').getByRole('button', { name: 'Supprimer définitivement' }).click();
    await expect(page.getByText('La corbeille est vide.')).toBeVisible();
    expect(await readLocal(page, ids[2]!)).toBeNull();
    await page.goto('/#/');
    await expect(cardNames(page)).toHaveText(['À garder']);
  });

  test('renames, duplicates, trashes and restores', async ({ page }) => {
    await newSimulation(page, 'Origine');
    await page.goto('/#/');
    const card = page.locator('.sim-card').filter({ hasText: 'Origine' });

    page.once('dialog', (d) => void d.accept('Renommée'));
    await card.locator('summary[aria-label="Actions"]').click();
    await card.getByRole('button', { name: 'Renommer' }).click();
    await expect(cardNames(page)).toHaveText(['Renommée']);

    await page.locator('.sim-card summary[aria-label="Actions"]').click();
    await page.getByRole('button', { name: 'Dupliquer' }).click();
    await expect(cardNames(page)).toHaveCount(2);
    await expect(page.locator('.sim-card h3', { hasText: '(copie)' })).toHaveCount(1);

    const copy = page.locator('.sim-card').filter({ hasText: '(copie)' });
    await copy.locator('summary[aria-label="Actions"]').click();
    await copy.getByRole('button', { name: 'Mettre à la corbeille' }).click();
    await expect(cardNames(page)).toHaveCount(1);

    await page.getByRole('link', { name: 'Corbeille' }).click();
    await expect(page.getByText('(copie)')).toBeVisible();
    await page.getByRole('button', { name: 'Restaurer' }).click();
    await expect(page.getByText('La corbeille est vide.')).toBeVisible();
    await page.goto('/#/');
    await expect(cardNames(page)).toHaveCount(2);
  });

  test('exports to a file and imports it into another browser profile, without duplicates', async ({
    page,
    browser,
  }) => {
    await newSimulation(page, 'À exporter', 180_000);
    await page.goto('/#/');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Exporter' }).click();
    const file = await (await download).path();
    const json = JSON.parse(await readFile(file, 'utf8')) as {
      format: string;
      dataVersion: number;
      simulations: { name: string }[];
    };
    expect(json).toMatchObject({ format: 'simulateur-pret-immobilier', dataVersion: 1 });
    expect(json.simulations.map((s) => s.name)).toEqual(['À exporter']);

    const other = await (await browser.newContext({ locale: 'fr-FR' })).newPage();
    await other.goto('/#/');
    await other.locator('input[type=file]').setInputFiles(file);
    await expect(other.getByText('1 simulation importée.')).toBeVisible();
    await expect(cardNames(other)).toHaveText(['À exporter']);
    await other.locator('input[type=file]').setInputFiles(file); // the same file again
    await expect(other.getByText(/1 déjà présente/)).toBeVisible();
    await expect(cardNames(other)).toHaveCount(1);
    await other.context().close();
  });

  test('shows a corrupted or too recent document as a warning, keeps the others and never overwrites it', async ({
    page,
  }) => {
    const [ok, future, broken] = ['1', '2', '3'].map((n) => `aaaaaaaa-0000-4000-8000-00000000000${n}`) as [
      string,
      string,
      string,
    ];
    await blankPage(page);
    await seedLocal(page, [
      { id: ok, dataVersion: 1, data: validSimulation(ok, 'Lisible') },
      { id: future, dataVersion: 99, data: { shape: 'from a newer app' } },
      { id: broken, dataVersion: 1, data: { id: broken, name: 12, zone: 'A' } },
    ]);
    await page.goto('/#/');
    await expect(cardNames(page)).toHaveText(['Lisible']);
    await expect(page.getByText('plus récente du simulateur')).toBeVisible();
    await expect(page.getByText('ne peuvent pas être lues')).toBeVisible();
    // The app works normally next to them…
    await newSimulation(page, 'Nouvelle');
    await page.goto('/#/');
    await expect(cardNames(page)).toHaveCount(2);
    // …and left both documents exactly as they were.
    expect(await readLocal(page, future)).toMatchObject({
      dataVersion: 99,
      rev: 1,
      data: { shape: 'from a newer app' },
    });
    expect(await readLocal(page, broken)).toMatchObject({ dataVersion: 1, rev: 1 });
  });

  test('refuses to touch a local database created by a newer version of the app', async ({ page }) => {
    await blankPage(page);
    await seedLocal(page, [{ id: 'bbbbbbbb-0000-4000-8000-000000000001', dataVersion: 1, data: {} }], 7);
    await page.goto('/#/');
    await expect(page.getByText('préparée par une version plus récente')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Nouvelle simulation' })).toHaveCount(0);
    // The way out stays open.
    await page.getByRole('link', { name: 'Stockage', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Où stocker/ })).toBeVisible();
    // The database was not altered by the old build.
    const version = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          const r = indexedDB.open('simulateur-pret-immobilier');
          r.onsuccess = () => {
            const v = r.result.version;
            r.result.close();
            resolve(v);
          };
        }),
    );
    expect(version).toBe(7);
  });

  test('keeps working after an upgrade in the same browser: data written earlier is still there', async ({
    page,
  }) => {
    // A database from an earlier build of the app (same layout) with a document written long ago.
    const id = 'cccccccc-0000-4000-8000-000000000001';
    await blankPage(page);
    await seedLocal(page, [{ id, dataVersion: 1, data: validSimulation(id, 'Écrite avant la mise à jour') }]);
    await page.goto('/#/');
    await expect(cardNames(page)).toHaveText(['Écrite avant la mise à jour']);
    await page
      .locator('.sim-card')
      .getByRole('link', { name: /Résultats/ })
      .click();
    await expect(page.getByRole('heading', { name: "Résultats en un coup d'œil" })).toBeVisible();
  });
});
