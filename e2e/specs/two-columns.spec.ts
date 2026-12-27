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

test('@smoke two columns: Repertoire opens on its songs, and the search stays while they scroll', async ({ app }) => {
  await wide(app, 1180, 820);
  await openHubPage(app, 'Repertoire');
  const column = shell(app).locator('.bw-hub-column');
  // Four whole songs with suggestions waiting, five without (the line of the suggestions is 56 px).
  const seen = await column.evaluate((c) => {
    const foot = c.querySelector('.bw-sticky-cta')!.getBoundingClientRect().top;
    return [...c.querySelectorAll('[data-song-row]')].filter((r) => r.getBoundingClientRect().bottom <= foot + 1).length;
  });
  expect(seen).toBeGreaterThanOrEqual(4);
  await column.evaluate((c) => c.scrollTo(0, 600));
  await app.settle();
  const [box, top] = [(await column.boundingBox())!, (await column.getByRole('searchbox').boundingBox())!];
  expect(top.y - box.y).toBeLessThan(100);
  await expect(column.locator('.bw-head-name')).toBeVisible();
});

test('@smoke two columns: the filters take one row, with a mouse too, and Gear opens on five items', async ({ app }) => {
  await wide(app, 1180, 820);
  await openHubPage(app, 'Gear & inventory');
  await shell(app).getByRole('tab', { name: new RegExp(`^${app.t('Items')}`) }).click();
  await app.settle();
  const filters = shell(app).getByRole('group', { name: app.t('Category') });
  const rows = () => filters.evaluate((g) => new Set([...g.querySelectorAll('button')].filter((b) => b.offsetWidth).map((b) => Math.round((b.getBoundingClientRect().top + b.getBoundingClientRect().bottom) / 2))).size);
  expect(await rows()).toBe(1);
  const whole = await shell(app).locator('.bw-hub-column').evaluate((c) => {
    const foot = c.querySelector('.bw-sticky-cta')?.getBoundingClientRect().top ?? window.innerHeight;
    return [...c.querySelectorAll('.bw-hub-list li')].filter((r) => r.getBoundingClientRect().bottom <= foot + 1).length;
  });
  expect(whole).toBeGreaterThanOrEqual(5);
  // A finger pushes the row aside; a mouse and a keyboard find the rest behind More.
  if (!(await app.page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches))) return;
  await filters.getByRole('button', { name: `${app.t('More', { context: 'filters' })}: ${app.t('Category')}` }).focus();
  await app.page.keyboard.press('Enter');
  const items = app.page.getByRole('menuitemradio');
  await expect(items.first()).toBeFocused();
  const last = (await items.last().locator('span').first().textContent())!;
  await app.page.keyboard.press('End');
  await app.page.keyboard.press('Enter');
  await expect(items).toHaveCount(0);
  const chosen = filters.locator('[aria-pressed="true"]');
  await expect(chosen).toContainText(last);
  await expect(chosen).toBeFocused();
  expect(await rows()).toBe(1);
});

test('two columns: one head for whatever is open', async ({ app }) => {
  await wide(app, 1180, 820);
  const heads: string[] = [];
  for (const page of ['Members', 'Repertoire', 'Gear & inventory', 'Contracts & docs']) {
    await openHubPage(app, page);
    const head = beside(app).locator('[data-pane-head]');
    await expect(head, page).toHaveCount(1);
    heads.push(await head.evaluate((h) => `${Math.round(h.getBoundingClientRect().height / 4)} ${getComputedStyle(h.querySelector('h1')!).fontSize}`));
    await systemBack(app);
  }
  expect(new Set(heads).size, heads.join(' | ')).toBe(1);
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
