import { test, expect, type App } from '../fixtures';
import { openHubPage } from '../support/hub';
import { isWide } from '../support/flows';

/**
 * Part U · U1.5 (c) Contracts and Gear in the tablet hub shell (as Members
 * and Repertoire). Landscape and computer (12-27): two columns, the list with its title,
 * tabs, search and filters and the one primary at its foot, and always something open beside
 * it. Portrait: tabs across the top, the list full width, the detail
 * sliding over the hub and the tab bar.
 */

const shell = (app: App) => app.page.locator('[data-bw-hub-shell]');
const tab = (app: App, name: string) => shell(app).getByRole('tab', { name: new RegExp(`^${app.t(name)}`) });
const detail = (app: App) => app.page.locator('.bw-pane-detail').filter({ visible: true });

/** The list and the primary share a column (landscape), or the list fills the width (portrait). */
async function checkShell(app: App, primary: string, statsId?: string) {
  const { width: W, height: H } = app.page.viewportSize()!;
  const landscape = W > H;
  await expect(shell(app)).toHaveAttribute('data-bw-hub-shell', landscape ? 'rail' : 'top');
  const add = shell(app).getByRole('button', { name: app.t(primary), exact: true });
  await expect(add).toHaveCount(1);
  const list = (await shell(app).locator('.bw-hub-list').boundingBox())!;
  if (landscape) {
    const column = (await shell(app).locator('.bw-hub-column').boundingBox())!;
    expect(list.x + list.width).toBeLessThanOrEqual(column.x + column.width + 1);
    const a = (await add.boundingBox())!;
    expect(a.x + a.width).toBeLessThanOrEqual(column.x + column.width + 1);
    // Never an empty column.
    await expect(detail(app)).toHaveCount(1);
    if (statsId) await expect(shell(app).getByTestId(statsId)).toBeVisible();
  } else {
    expect(list.width).toBeGreaterThan(W * 0.85);
  }
  return { W, H, landscape, list };
}

/** The detail beside the list (landscape), or over the hub and the tab bar with the hub dimmed (portrait). */
async function checkDetail(app: App, list: { x: number; width: number }, W: number, H: number, landscape: boolean) {
  await expect(detail(app)).toBeVisible();
  const d = (await detail(app).boundingBox())!;
  expect(Math.round(d.x + d.width)).toBe(W);
  if (landscape) {
    // Two columns: the detail follows the list, which stays where it was.
    const now = (await shell(app).locator('.bw-hub-list').boundingBox())!;
    expect(now.x).toBe(list.x);
    expect(d.x).toBeGreaterThanOrEqual(now.x + now.width - 1);
  } else {
    expect(d.width).toBeLessThanOrEqual(561);
    expect(Math.round(d.y + d.height)).toBe(H);
    await expect.poll(() => app.page.evaluate((y) => document.elementFromPoint(20, y)?.classList.contains('bw-hub-scrim') ?? false, H - 30)).toBe(true);
    // The dimmed hub closes it, tapped where there is no control (a row
    // tapped through the dimming opens that row instead, owner 12-18).
    const heading = (await shell(app).getByRole('heading').first().boundingBox())!;
    await app.page.mouse.click(heading.x + 8, heading.y + heading.height / 2);
    await expect(detail(app)).toHaveCount(0);
  }
}

test('@smoke Contracts on a tablet: tabs with counts, the document beside the list', async ({ app }) => {
  test.skip(!(await isWide(app)), 'tablet windows only');
  await openHubPage(app, 'Contracts & docs');
  const { W, H, landscape, list } = await checkShell(app, 'New contract');

  await expect(tab(app, 'All')).toHaveAttribute('aria-selected', 'true');
  const docs = shell(app).getByRole('list', { name: new RegExp(app.t('Documents ({count})', { count: '\\d+' }).replace(/[()]/g, '\\$&')) });
  const all = await docs.getByRole('listitem').count();
  expect(all).toBeGreaterThan(1);
  // Riders only.
  await tab(app, 'Riders').click();
  await expect(tab(app, 'Riders')).toHaveAttribute('aria-selected', 'true');
  const riders = await docs.getByRole('listitem').count();
  expect(riders).toBeGreaterThan(0);
  expect(riders).toBeLessThan(all);
  await tab(app, 'All').click();
  await expect(docs.getByRole('listitem')).toHaveCount(all);

  // A document opens in the detail column with its actions, not as a dark sheet.
  const first = docs.getByRole('listitem').first();
  const title = (await first.getByRole('heading').textContent())!.trim();
  await first.getByRole('heading').click();
  await app.settle();
  await expect(app.page.getByRole(landscape ? 'region' : 'dialog', { name: title, exact: true })).toHaveClass(/bw-pane-detail/);
  await expect(detail(app).getByRole('button', { name: 'PDF' })).toBeVisible();
  if (landscape) await expect(first.locator('[aria-current="true"]')).toHaveCount(1);
  await checkDetail(app, list, W, H, landscape);
  await app.check('Contracts hub shell');
});

test('@smoke Gear on a tablet: Items and Kits as tabs, the kit beside the list', async ({ app }) => {
  test.skip(!(await isWide(app)), 'tablet windows only');
  await openHubPage(app, 'Gear & inventory');
  const { W, H, landscape, list } = await checkShell(app, 'Add gear', 'gear-stats');

  await expect(tab(app, 'Items')).toHaveAttribute('aria-selected', 'true');
  await expect(shell(app).getByRole('group', { name: app.t('Category') })).toBeVisible();

  // Kits: the primary turns into New kit; a kit opens beside the list.
  await tab(app, 'Kits').click();
  await expect(tab(app, 'Kits')).toHaveAttribute('aria-selected', 'true');
  await expect(shell(app).getByRole('button', { name: app.t('New kit'), exact: true })).toHaveCount(1);
  await expect(shell(app).getByRole('button', { name: app.t('Add gear'), exact: true })).toHaveCount(0);
  const kit = shell(app).locator('.bw-hub-list li button').first();
  await kit.click();
  await app.settle();
  if (landscape) await expect(kit).toHaveAttribute('aria-current', 'true');
  await checkDetail(app, list, W, H, landscape);
  await app.check('Gear hub shell');
});

test('@smoke Gear on a tablet: an item opens its edit beside the list, as a kit does', async ({ app }) => {
  test.skip(!(await isWide(app)), 'tablet windows only');
  await openHubPage(app, 'Gear & inventory');
  const { W, H, landscape, list } = await checkShell(app, 'Add gear', 'gear-stats');

  const prefix = app.t('Edit {name}', { name: '' }).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const item = shell(app).locator('.bw-hub-list').getByRole('button', { name: new RegExp(`^${prefix}`) }).first();
  const name = (await item.getAttribute('aria-label'))!.replace(new RegExp(`^${prefix}\\s*`), '');
  await item.click();
  await app.settle();
  // The edit is a light pane, not the dark sheet.
  await expect(app.page.getByTestId('gear-item-detail')).toHaveClass(/bw-pane-detail/);
  await expect(detail(app).getByRole('heading', { name, exact: true })).toBeVisible();
  await expect(detail(app).getByRole('button', { name: app.t('Save changes') })).toBeVisible();
  await expect(app.page.locator('.bw-rail-sheet').filter({ visible: true })).toHaveCount(0);
  if (landscape) await expect(item).toHaveAttribute('aria-current', 'true');
  await checkDetail(app, list, W, H, landscape);
  await app.check('Gear item edit pane');
});
