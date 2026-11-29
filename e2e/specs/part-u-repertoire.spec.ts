import { test, expect, type App } from '../fixtures';
import { openHub } from '../support/hub';
import { isWide } from '../support/flows';

/**
 * Part U · U1.5 (b) Repertoire in the tablet hub shell (designs a/17
 * landscape, a/18 portrait). Landscape: a rail (title, search, Songs /
 * Setlists with counts, status filters, the numbers, Add song at its foot) |
 * the songs | the setlist editor beside them. Portrait: tabs across the top,
 * the songs as a table (key, tempo, status), the editor sliding over.
 */

const openRepertoire = async (app: App) => {
  await openHub(app);
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Repertoire')}:`, 'i') }).filter({ visible: true }).first().click();
  await app.settle();
};

const shell = (app: App) => app.page.locator('[data-bw-hub-shell]');
const tab = (app: App, name: string) => shell(app).getByRole('tab', { name: new RegExp(`^${app.t(name)}`) });
const songRows = (app: App) => shell(app).getByTestId('rep-song-row');
const setlistList = (app: App) =>
  shell(app).getByRole('list', { name: new RegExp(app.t('All setlists ({count})', { count: '\\d+' }).replace(/[()]/g, '\\$&')) });
const editor = (app: App) => app.page.locator('.bw-pane-detail').filter({ visible: true });

test('@smoke Repertoire on a tablet: rail or top tabs, the songs, the setlist beside them', async ({ app }) => {
  test.skip(!(await isWide(app)), 'tablet windows only');
  const { width: W, height: H } = app.page.viewportSize()!;
  const landscape = W > H;
  await openRepertoire(app);

  await expect(shell(app)).toHaveAttribute('data-bw-hub-shell', landscape ? 'rail' : 'top');
  await expect(tab(app, 'Songs')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(app, 'Setlists')).toBeVisible();
  const add = shell(app).getByRole('button', { name: app.t('Add song') });
  await expect(add).toHaveCount(1);

  const total = await songRows(app).count();
  expect(total).toBeGreaterThan(1);
  const list = (await shell(app).locator('.bw-hub-list').boundingBox())!;
  if (landscape) {
    const rail = (await shell(app).locator('.bw-hub-rail').boundingBox())!;
    expect(list.x).toBeGreaterThanOrEqual(rail.x + rail.width - 1);
    const a = (await add.boundingBox())!;
    expect(a.x + a.width).toBeLessThanOrEqual(rail.x + rail.width + 1);
    await expect(shell(app).getByTestId('rep-stats')).toBeVisible();
  } else {
    expect(list.width).toBeGreaterThan(W * 0.85);
    // The table columns.
    for (const name of ['Key', 'Tempo', 'Status']) await expect(shell(app).getByText(app.t(name), { exact: true }).first()).toBeVisible();
  }

  // The status filter keeps only those songs.
  const filters = shell(app).getByRole('group', { name: app.t('Filter by status') });
  await filters.getByRole('button', { name: new RegExp(`^${app.t('Ready')}`) }).click();
  const ready = await songRows(app).count();
  expect(ready).toBeGreaterThan(0);
  expect(ready).toBeLessThan(total);
  await filters.getByRole('button', { name: new RegExp(`^${app.t('All')}`) }).click();
  await expect(songRows(app)).toHaveCount(total);

  // A song row opens its actions in place; the row turns inverse.
  await songRows(app).first().click();
  await expect(songRows(app).first()).toHaveAttribute('aria-expanded', 'true');
  await songRows(app).first().click();

  // Setlists: the editor opens beside the list (landscape) or slides over (portrait).
  await tab(app, 'Setlists').click();
  await expect(tab(app, 'Setlists')).toHaveAttribute('aria-selected', 'true');
  await setlistList(app).getByRole('button').first().click();
  await app.settle();
  await expect(editor(app)).toBeVisible();
  const d = (await editor(app).boundingBox())!;
  expect(Math.round(d.x + d.width)).toBe(W);
  if (landscape) {
    expect(d.x).toBeGreaterThanOrEqual(list.x + list.width - 1);
    await expect(setlistList(app).getByRole('button').first()).toHaveAttribute('aria-current', 'true');
  } else {
    expect(d.width).toBeLessThanOrEqual(561);
    // Over the tab bar, full height, with the bar dimmed under the scrim (a/18 a/21).
    expect(Math.round(d.y + d.height)).toBe(H);
    await expect.poll(() => app.page.evaluate((y) => document.elementFromPoint(20, y)?.classList.contains('bw-hub-scrim') ?? false, H - 30)).toBe(true);
    // The dimmed hub closes it.
    await app.page.mouse.click(20, H / 2);
    await expect(editor(app)).toHaveCount(0);
  }
  await app.check('Repertoire hub shell');
});
