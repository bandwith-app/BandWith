import { test, expect, type App } from '../fixtures';
import { openHubPage } from '../support/hub';
import { openCreate, systemBack } from '../support/flows';

/**
 * Wide screens (owner, 12-27: tablets on their side and computers): beside the app's bar two columns at
 * most, and the second is never empty. The four band pages open on something useful, the same way.
 */
const sizes = [['tablet', 1180, 820], ['computer', 1440, 900], ['large computer', 1920, 1080]] as const;
const wide = async (app: App, w: number, h: number) => {
  const { width, height } = app.page.viewportSize()!;
  test.skip(width < 1100 || width < height, 'a wide window only');
  await app.page.setViewportSize({ width: w, height: h });
};
const shell = (app: App) => app.page.locator('[data-bw-hub-shell="rail"]');
const beside = (app: App) => app.page.locator('[data-bw-beside]').filter({ visible: true });

for (const [size, w, h] of sizes)
  test(`@smoke two columns on a ${size}: Members, Repertoire, Gear, Contracts & docs`, async ({ app }) => {
    await wide(app, w, h);
    for (const page of ['Members', 'Repertoire', 'Gear & inventory', 'Contracts & docs']) {
      await openHubPage(app, page);
      await expect(shell(app), page).toBeVisible();
      // Something is open by itself, and its row says which.
      await expect(beside(app), page).toHaveCount(1);
      const list = (await shell(app).locator('.bw-hub-column').boundingBox())!;
      const open = (await beside(app).boundingBox())!;
      expect(list.width, page).toBeGreaterThanOrEqual(320);
      expect(list.width, page).toBeLessThanOrEqual(421);
      expect(Math.abs(open.x - (list.x + list.width)), page).toBeLessThan(4);
      expect(Math.round(open.x + open.width), page).toBe(w);
      // The focus is not taken into it, and Back leaves the page: what opened by itself is no step.
      expect(await beside(app).evaluate((e) => e.contains(document.activeElement)), page).toBe(false);
      await systemBack(app);
      await expect(shell(app), page).toHaveCount(0);
    }
  });

test('two columns: arrow keys go through the list, Enter opens beside it and the focus stays on the row', async ({ app }) => {
  await wide(app, 1440, 900);
  await openHubPage(app, 'Members');
  const rows = shell(app).locator('[data-hub-row]').filter({ visible: true });
  await rows.first().focus();
  await app.page.keyboard.press('ArrowDown');
  await expect(rows.nth(1)).toBeFocused();
  await app.page.keyboard.press('Enter');
  await app.settle();
  await expect(rows.nth(1)).toHaveAttribute('aria-current', 'true');
  await expect(rows.nth(1)).toBeFocused();
  await expect(beside(app)).toHaveCount(1);
});

for (const item of ['New gig', 'New rehearsal', 'New quote'])
  test(`two columns: ${item}, its rows and the preview beside them`, async ({ app }) => {
    await wide(app, 1180, 820);
    await openCreate(app, item);
    const cols = app.page.locator('[data-composer-scroll] .grid.items-start').first().locator(':scope > *');
    await expect(cols).toHaveCount(2);
  });
