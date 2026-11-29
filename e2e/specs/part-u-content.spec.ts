import { test, expect, type App } from '../fixtures';
import { openHub, openHubPage } from '../support/hub';
import { isWide } from '../support/flows';
import { isLaptop } from '../support/live';

/**
 * Part U · U1.3 content first: the hubs open on their content. Repertoire and
 * Band members put their numbers in one line under the title; Gear's filters
 * are one row that scrolls sideways; a two-line title collapses into the
 * pinned Back row once it scrolls away.
 */

/** Scrolls the page that holds the collapsing header (hubs scroll their own pane). */
const scrollPane = (app: App, by: number) =>
  app.page.evaluate((dy) => {
    const headers = [...document.querySelectorAll<HTMLElement>('header[data-collapsed]')];
    let p = headers[headers.length - 1]?.parentElement;
    while (p && !['auto', 'scroll'].includes(getComputedStyle(p).overflowY)) p = p.parentElement;
    (p ?? document.scrollingElement)?.scrollBy(0, dy);
  }, by);

test('@smoke Repertoire: one line of numbers, the songs above the fold', async ({ app }) => {
  await openHub(app);
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Repertoire')}:`, 'i') }).filter({ visible: true }).first().click();
  await app.settle();
  const line = app.page.getByText(/\d+ songs · \d+ setlists/i).filter({ visible: true }).first();
  await expect(line).toBeVisible();
  const card = app.page.getByRole('heading', { name: app.t('Band repertoire') }).filter({ visible: true });
  // The iPad keeps the card (its rail, U1.5); the Duo laptop keeps it in the lower fold.
  if ((await isWide(app)) || isLaptop()) return;
  await expect(card).toHaveCount(0);
  const list = app.page.getByRole('list', { name: new RegExp(app.t('All songs ({count})', { count: '\\d+' }).replace(/[()]/g, '\\$&')) });
  const first = list.getByRole('listitem').first();
  await expect(first).toBeVisible();
  const vh = app.page.viewportSize()!.height;
  expect((await first.boundingBox())!.y).toBeLessThan(vh);
  await app.check('Repertoire, content first');
});

test('@smoke Band members: the counts are one line; the title collapses into the Back row', async ({ app }) => {
  await openHub(app);
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Members ({count})', { count: '\\d+' }).replace(/[()]/g, '\\$&')}`) }).filter({ visible: true }).first().click();
  await app.settle();
  await expect(app.page.getByText(/\d+ members · \d+ admins?/i).filter({ visible: true }).first()).toBeVisible();
  // The Duo laptop keeps the tiles in the lower fold.
  if (!isLaptop()) await expect(app.page.getByText(app.t('Total'), { exact: true }).filter({ visible: true })).toHaveCount(0);
  // The collapsing header is `display: contents`: no box of its own.
  const header = app.page.locator('header[data-collapsed]').last();
  test.skip(!(await header.count()), 'the rail owns Back here (Duo)');
  await expect(header).toHaveAttribute('data-collapsed', 'false');
  await scrollPane(app, 400);
  await expect(header).toHaveAttribute('data-collapsed', 'true');
  const back = header.getByRole('button', { name: app.t('Back') }).first();
  const b = await back.boundingBox();
  expect(b!.y).toBeGreaterThanOrEqual(0);
  expect(b!.y).toBeLessThan(120);
  await app.check('Band members, title collapsed');
});

test('@smoke Gear: the category filters are one row that scrolls sideways', async ({ app }) => {
  await openHubPage(app, 'Gear & inventory');
  const group = app.page.getByRole('group', { name: app.t('Category') }).filter({ visible: true }).first();
  await expect(group).toBeVisible();
  // In the tablet rail the chips wrap (U1.5 c): the rail is narrow and tall.
  if (await app.page.locator('[data-bw-hub-shell="rail"]').count()) {
    await expect(group).toHaveCSS('flex-wrap', 'wrap');
    return;
  }
  const tops = await group.locator('button').evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().top)))]);
  expect(tops).toHaveLength(1);
  await expect(group).toHaveCSS('overflow-x', 'auto');
});
