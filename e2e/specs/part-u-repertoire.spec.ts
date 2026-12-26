import { test, expect, type App } from '../fixtures';
import { hubRow, openHub } from '../support/hub';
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
  await hubRow(app, 'Repertoire').click();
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
  // The hub owns its detail column: Settings' profile editor (opened beside
  // "Who you are" on two panes) waits under it instead of showing there.
  await expect(editor(app)).toHaveCount(0);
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
    // A narrow rail: the button's words stay inside it.
    expect(await add.evaluate((b) => b.scrollWidth - b.clientWidth)).toBeLessThanOrEqual(0);
  } else {
    expect(list.width).toBeGreaterThan(W * 0.85);
    // The table columns.
    for (const name of ['Key', 'Tempo', 'Status', 'Length']) await expect(shell(app).getByText(app.t(name), { exact: true }).first()).toBeVisible();
  }

  // The status filter keeps only those songs.
  const filters = shell(app).getByRole('group', { name: app.t('Filter by status') });
  await filters.getByRole('button', { name: new RegExp(`^${app.t('Ready')}`) }).click();
  const ready = await songRows(app).count();
  expect(ready).toBeGreaterThan(0);
  expect(ready).toBeLessThan(total);
  await filters.getByRole('button', { name: new RegExp(`^${app.t('All')}`) }).click();
  await expect(songRows(app)).toHaveCount(total);

  // A song opens its page beside the list (landscape) or over it (portrait);
  // the row turns inverse with aria-current (Part U · U2.4).
  await songRows(app).first().click();
  await app.settle();
  const page = app.page.getByTestId('song-page').filter({ visible: true });
  await expect(page).toBeVisible();
  await expect(songRows(app).first()).toHaveAttribute('aria-current', 'true');
  const sp = (await page.boundingBox())!;
  expect(Math.round(sp.x + sp.width)).toBe(W);
  if (landscape) {
    // Two columns (12-20 case 2): the rail folds, the page follows the list.
    await expect(shell(app).locator('.bw-hub-rail')).toHaveCount(0);
    const folded = (await shell(app).locator('.bw-hub-list').boundingBox())!;
    expect(sp.x).toBeGreaterThanOrEqual(folded.x + folded.width - 1);
  }
  await page.getByRole('button', { name: app.t('Back'), exact: true }).first().click();
  await app.settle();
  await expect(page).toHaveCount(0);

  // Setlists: the editor opens beside the list (landscape) or slides over (portrait).
  await tab(app, 'Setlists').click();
  await expect(tab(app, 'Setlists')).toHaveAttribute('aria-selected', 'true');
  await setlistList(app).getByRole('button').first().click();
  await app.settle();
  await expect(editor(app)).toBeVisible();
  const d = (await editor(app).boundingBox())!;
  expect(Math.round(d.x + d.width)).toBe(W);
  if (landscape) {
    await expect(shell(app).locator('.bw-hub-rail')).toHaveCount(0);
    const folded = (await shell(app).locator('.bw-hub-list').boundingBox())!;
    expect(d.x).toBeGreaterThanOrEqual(folded.x + folded.width - 1);
    await expect(setlistList(app).getByRole('button').first()).toHaveAttribute('aria-current', 'true');
  } else {
    expect(d.width).toBeLessThanOrEqual(561);
    // Over the tab bar, full height, with the bar dimmed under the scrim (a/18 a/21).
    expect(Math.round(d.y + d.height)).toBe(H);
    await expect.poll(() => app.page.evaluate((y) => document.elementFromPoint(20, y)?.classList.contains('bw-hub-scrim') ?? false, H - 30)).toBe(true);
    // The dimmed hub closes it (at its edge: a tap on one of its rows opens that row, owner 12-18).
    await app.page.mouse.click(6, H / 2);
    await expect(editor(app)).toHaveCount(0);
  }
  await app.check('Repertoire hub shell');
});

test('@smoke turning the iPad with a hub open: the hub keeps its detail column', async ({ app }) => {
  test.skip(!(await isWide(app)), 'tablet windows only');
  const { width: W, height: H } = app.page.viewportSize()!;
  test.skip(W > H, 'starts in portrait and turns to landscape');
  await openRepertoire(app);
  await expect(shell(app)).toHaveAttribute('data-bw-hub-shell', 'top');
  // Two panes now: Settings opens its profile editor beside "Who you are",
  // under the hub. It must not show in the hub's empty detail column.
  await app.page.setViewportSize({ width: H, height: W });
  await expect(shell(app)).toHaveAttribute('data-bw-hub-shell', 'rail');
  await app.settle();
  await expect(app.page.locator('.bw-pane-detail').filter({ visible: true })).toHaveCount(0);
  await expect(shell(app).locator('.bw-hub-detail-slot')).toContainText(app.t('Tap a song to play it, open its lyrics or edit it.'));
  await app.check('Repertoire after turning the iPad');
  // Back in Settings, the profile editor is beside "Who you are" again.
  await shell(app).getByRole('button', { name: app.t('Back'), exact: true }).first().click();
  await app.settle();
  await expect(shell(app)).toHaveCount(0);
  await expect(app.page.locator('.bw-identity-detail').filter({ visible: true })).toHaveCount(1);
});
