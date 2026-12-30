import { test, expect, type App } from '../fixtures';
import { hubRow, openHub, showHalf } from '../support/hub';
import { isWide } from '../support/flows';

/**
 * Part U · U1.5 (b) Repertoire in the tablet hub shell. Landscape and computer (12-27): two
 * columns, the songs with their title, tabs and filters over them and Add song at the foot, and
 * beside them always a song or a setlist. Portrait (a/18): tabs across the top,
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

test('@smoke Repertoire on a tablet: two columns or top tabs, the songs, the setlist beside them', async ({ app }) => {
  test.skip(!(await isWide(app)), 'tablet windows only');
  const { width: W, height: H } = app.page.viewportSize()!;
  const landscape = W > H;
  await openRepertoire(app);

  await expect(shell(app)).toHaveAttribute('data-bw-hub-shell', landscape ? 'rail' : 'top');
  // Sideways a song is there already: the one being learned, with its row marked.
  await expect(editor(app)).toHaveCount(landscape ? 1 : 0);
  if (landscape) {
    await expect(app.page.getByTestId('song-page').filter({ visible: true })).toBeVisible();
    await expect(shell(app).locator('[data-hub-row][aria-current="true"]')).toHaveCount(1);
  }
  await expect(tab(app, 'Songs')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(app, 'Setlists')).toBeVisible();
  const add = shell(app).getByRole('button', { name: app.t('Add song') });
  await expect(add).toHaveCount(1);

  const total = await songRows(app).count();
  expect(total).toBeGreaterThan(1);
  const list = (await shell(app).locator('.bw-hub-list').boundingBox())!;
  if (landscape) {
    const column = (await shell(app).locator('.bw-hub-column').boundingBox())!;
    expect(list.x + list.width).toBeLessThanOrEqual(column.x + column.width + 1);
    const a = (await add.boundingBox())!;
    expect(a.x + a.width).toBeLessThanOrEqual(column.x + column.width + 1);
    // The button's words stay inside it.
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
    // Two columns: nothing moved, the page follows the list and has no Back of its own.
    const now = (await shell(app).locator('.bw-hub-list').boundingBox())!;
    expect(now.width).toBe(list.width);
    expect(sp.x).toBeGreaterThanOrEqual(now.x + now.width - 1);
    await expect(page.getByRole('button', { name: app.t('Back'), exact: true })).toHaveCount(0);
  } else {
    await page.getByRole('button', { name: app.t('Back'), exact: true }).first().click();
    await app.settle();
    await expect(page).toHaveCount(0);
  }

  // Setlists: the editor opens beside the list (landscape) or slides over (portrait).
  await tab(app, 'Setlists').click();
  await expect(tab(app, 'Setlists')).toHaveAttribute('aria-selected', 'true');
  await setlistList(app).getByRole('button').first().click();
  await app.settle();
  await expect(editor(app)).toBeVisible();
  const d = (await editor(app).boundingBox())!;
  expect(Math.round(d.x + d.width)).toBe(W);
  if (landscape) {
    const now = (await shell(app).locator('.bw-hub-list').boundingBox())!;
    expect(d.x).toBeGreaterThanOrEqual(now.x + now.width - 1);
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
  // under the hub. The hub's own song has the column.
  await app.page.setViewportSize({ width: H, height: W });
  await expect(shell(app)).toHaveAttribute('data-bw-hub-shell', 'rail');
  await app.settle();
  await expect(app.page.locator('.bw-pane-detail').filter({ visible: true })).toHaveCount(1);
  await expect(app.page.getByTestId('song-page').filter({ visible: true })).toBeVisible();
  await app.check('Repertoire after turning the iPad');
  // Back on the Band page (2.0, "The band"): its own column is beside it again; your profile is on "You & settings".
  await shell(app).getByRole('button', { name: app.t('Back'), exact: true }).first().click();
  await app.settle();
  await expect(shell(app)).toHaveCount(0);
  await expect(app.page.getByTestId('band-start')).toBeVisible();
  await showHalf(app, 'you');
  await expect(app.page.locator('.bw-identity-detail').filter({ visible: true })).toHaveCount(1);
});
