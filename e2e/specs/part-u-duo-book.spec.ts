import { test, expect, type App } from '../fixtures';
import { hubRow, openHub, openHubPage } from '../support/hub';

/**
 * Part U · U1.5 (d) the hubs on the iPhone Duo held as a book (designs a/19
 * Repertoire, a/23 Members). The leading page holds the header, search with
 * the one primary beside it, the tabs and the list; the detail is the
 * trailing page, which shows the hub's caption while nothing is open.
 */

const shell = (app: App) => app.page.locator('[data-bw-hub-shell="book"]');
const empty = (app: App) => app.page.locator('.bw-hub-book-empty').filter({ visible: true });
const detail = (app: App) => app.page.locator('.bw-pane-detail').filter({ visible: true });

/** The hub on the leading page; on the trailing one what to start, with the page's primary. */
async function checkBook(app: App, primary: string) {
  await expect(shell(app)).toBeVisible();
  const page = (await shell(app).boundingBox())!;
  const W = app.page.viewportSize()!.width;
  expect(page.x).toBeLessThan(2);
  expect(page.x + page.width).toBeLessThan(W / 2 + 20);
  await expect(shell(app).getByRole('button', { name: app.t(primary), exact: true })).toHaveCount(0);
  // Nothing from Settings on the trailing page.
  await expect(app.page.locator('.bw-identity-detail').filter({ visible: true })).toHaveCount(0);
  await expect(empty(app)).toHaveCount(1);
  await expect(empty(app).getByRole('button', { name: app.t(primary), exact: true })).toHaveCount(1);
  expect((await empty(app).boundingBox())!.x).toBeGreaterThanOrEqual(page.x + page.width - 1);
  return { ...page, primary: app.t(primary) };
}

/** Something open there: the primary is back beside the search. */
async function checkDetail(app: App, page: { x: number; width: number; primary: string }) {
  await expect(detail(app)).toBeVisible();
  expect((await detail(app).boundingBox())!.x).toBeGreaterThanOrEqual(page.x + page.width - 1);
  await expect(empty(app)).toHaveCount(0);
  const add = shell(app).getByRole('button', { name: page.primary, exact: true });
  const search = shell(app).getByRole('searchbox').or(shell(app).getByRole('textbox')).first();
  if (!(await search.count())) return;
  await expect(add).toHaveCount(1);
  const [a, s] = [(await add.boundingBox())!, (await search.boundingBox())!];
  expect(Math.abs(a.y + a.height / 2 - (s.y + s.height / 2))).toBeLessThan(12);
}

test.describe('Duo book', () => {
  test.beforeEach(async ({ profileId }) => {
    test.skip(profileId !== 'duo-book', 'the open Duo held as a book');
  });

  test('@smoke Band members: the list on the left page, the member on the right', async ({ app }) => {
    await openHub(app);
    await app.page
      .getByRole('button', { name: new RegExp(`^${app.t('Members ({count})', { count: '\\d+' }).replace(/[()]/g, '\\$&')}`) })
      .filter({ visible: true })
      .first()
      .click();
    await app.settle();
    const page = await checkBook(app, 'Invite member');
    await shell(app).getByRole('list', { name: app.t('All members') }).getByRole('button').first().click();
    await app.settle();
    await checkDetail(app, page);
    await app.check('Members as a book');
  });

  test('@smoke Repertoire: the songs on the left page, a setlist on the right', async ({ app }) => {
    await openHub(app);
    await hubRow(app, 'Repertoire').click();
    await app.settle();
    const page = await checkBook(app, 'Add song');
    await shell(app).getByRole('tab', { name: new RegExp(`^${app.t('Setlists')}`) }).click();
    await shell(app).getByRole('list', { name: new RegExp(app.t('All setlists ({count})', { count: '\\d+' }).replace(/[()]/g, '\\$&')) }).getByRole('button').first().click();
    await app.settle();
    await checkDetail(app, page);
    await app.check('Repertoire as a book');
  });

  test('@smoke Contracts: the documents on the left page, the open one on the right', async ({ app }) => {
    await openHubPage(app, 'Contracts & docs');
    const page = await checkBook(app, 'New contract');
    await shell(app).getByRole('listitem').first().getByRole('heading').click();
    await app.settle();
    await checkDetail(app, page);
    await app.check('Contracts as a book');
  });

  test('@smoke Gear: the items on the left page; Kits opens the first kit on the right', async ({ app }) => {
    await openHubPage(app, 'Gear & inventory');
    const page = await checkBook(app, 'Add gear');
    await shell(app).getByRole('tab', { name: new RegExp(`^${app.t('Kits')}`) }).click();
    await app.settle();
    await checkDetail(app, page);
    await app.check('Gear as a book');
  });
});

test.describe('Duo book · Gear item', () => {
  test.beforeEach(async ({ profileId }) => {
    test.skip(profileId !== 'duo-book', 'the open Duo held as a book');
  });

  test('@smoke an item opens its edit on the right page, as a kit does', async ({ app }) => {
    await openHubPage(app, 'Gear & inventory');
    const page = await checkBook(app, 'Add gear');
    const prefix = app.t('Edit {name}', { name: '' }).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    await shell(app).locator('.bw-hub-list').getByRole('button', { name: new RegExp(`^${prefix}`) }).first().click();
    await app.settle();
    await expect(app.page.getByTestId('gear-item-detail')).toBeVisible();
    await checkDetail(app, page);
    await app.check('Gear item as a book');
  });
});
