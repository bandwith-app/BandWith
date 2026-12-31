import { test, expect, type App } from '../fixtures';
import { hubRow, openHub, openHubPage } from '../support/hub';
import { setReadFaults } from '../support/b2';

/** Independent review of the Band page: what is beside the list is never more certain, nor more reachable, than it is. */
const sideBySide = (app: App) =>
  app.page.evaluate(() => {
    const at = (a: string) => document.querySelector(`[${a}]`)?.getAttribute(a);
    return at('data-bw-two-pane') != null && (at('data-bw-wide') == null || at('data-bw-nav-dock') === 'left');
  });

/** Nothing to learn, fix, sign or do. */
const allDone = (app: App) =>
  app.editDb((db) => {
    for (const rows of Object.values(db as unknown as Record<string, unknown>)) {
      if (!Array.isArray(rows)) continue;
      for (const r of rows as Record<string, unknown>[]) {
        if (!r || typeof r !== 'object') continue;
        if (r.status === 'learning') r.status = 'ready';
        if (r.status === 'maintenance' || r.status === 'lost') r.status = 'available';
        if (r.status === 'sent' || r.status === 'viewed' || (r.status === 'draft' && 'view_token' in r)) r.status = 'signed';
        if ('is_completed' in r) r.is_completed = true;
      }
    }
  });

test('@smoke @desktop two columns: with no signal the page never says "All in order", and its rows keep their words', async ({ app }) => {
  await allDone(app);
  await openHub(app);
  await app.settle();
  test.skip(!(await sideBySide(app)), 'two columns side by side only');
  const column = app.page.getByTestId('band-start');
  await expect(column.getByRole('heading', { name: app.t('All in order') })).toBeVisible();
  const gear = await hubRow(app, 'Gear').innerText();
  await app.page.context().setOffline(true);
  await expect(column.getByRole('heading', { name: app.t('All in order') })).toHaveCount(0);
  await expect(column.getByText(app.t('Not everything could be checked.'))).toBeVisible();
  // What a row knew stays as it was: nothing changes under the eyes because the signal went.
  expect(await hubRow(app, 'Gear').innerText()).toBe(gear);
  await app.page.context().setOffline(false);
});

test('@smoke @desktop two columns: what was read without signal is read again once it is back', async ({ app }) => {
  await allDone(app);
  await openHub(app);
  await app.settle();
  test.skip(!(await sideBySide(app)), 'two columns side by side only');
  await app.tab('Home');
  await app.page.context().setOffline(true);
  await setReadFaults(app, { inventory: 'fail' });
  await openHub(app);
  const column = app.page.getByTestId('band-start');
  await expect(column.getByText(app.t('Not everything could be checked.'))).toBeVisible();
  await app.settle();
  await setReadFaults(app, {});
  await app.page.context().setOffline(false);
  await expect(column.getByRole('heading', { name: app.t('All in order') })).toBeVisible();
});

test('@smoke @laptop going offline changes no words of the rows, on the Band page and under it', async ({ app }) => {
  await openHub(app);
  await app.settle();
  const rows = () => app.page.locator('.bw-pane-hub button').allInnerTexts();
  const before = await rows();
  await app.page.context().setOffline(true);
  await app.page.waitForTimeout(1500);
  expect(await rows()).toEqual(before);
  await app.page.context().setOffline(false);
});

test('@smoke @laptop what the Band page covers is out of reach; its own Switch band works', async ({ app }) => {
  await openHub(app);
  await app.settle();
  const name = new RegExp(app.t('Switch band'));
  const all = app.page.getByRole('button', { name, includeHidden: true });
  const reach = await all.evaluateAll((els) => els.map((el) => ({ page: !!el.closest('.bw-pane-hub'), inert: !!el.closest('[inert]') })));
  expect(reach.filter((r) => !r.inert)).toEqual([{ page: true, inert: false }]);
  await app.page.locator('.bw-pane-hub').getByRole('button', { name }).click();
  await expect(app.page.getByRole('dialog', { name: app.t('Your bands') })).toBeVisible();
});

/** Whether anything in `testId` can take the focus or be read out. */
const reachable = (app: App, testId: string) =>
  app.page.getByTestId(testId).evaluate((el) => {
    if (el.closest('[inert]')) return false;
    const button = el.querySelector('button');
    button?.focus();
    return !button || document.activeElement === button;
  });

for (const row of ['Band files', 'Prices & quotes'] as const) {
  test(`@smoke @desktop two columns: under ${row}, what stood there is out of reach; closed, back in reach`, async ({ app }) => {
    await openHub(app);
    await app.settle();
    test.skip(!(await sideBySide(app)), 'two columns side by side only');
    expect(await reachable(app, 'band-start')).toBe(true);
    await hubRow(app, row).click();
    await app.settle();
    await expect.poll(() => reachable(app, 'band-start')).toBe(false);
    await app.page.keyboard.press('Escape');
    await app.settle();
    await expect.poll(() => reachable(app, 'band-start')).toBe(true);
  });
}

// The same watcher for every list with something at rest on its right.
test('@smoke @desktop two columns: To-do lists, under the new list form the column at rest is out of reach', async ({ app }) => {
  await openHubPage(app, 'To-do lists');
  await app.settle();
  test.skip(!(await sideBySide(app)), 'two columns side by side only');
  await expect(app.page.getByTestId('templates-start')).toBeVisible();
  await app.page.getByRole('button', { name: app.t('New list') }).filter({ visible: true }).first().click();
  await expect(app.page.getByLabel(app.t('List name'))).toBeVisible();
  if (await app.page.getByTestId('templates-start').count()) await expect.poll(() => reachable(app, 'templates-start')).toBe(false);
});
