import type { Locator } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { hubRow, openHub } from '../support/hub';

/**
 * Two columns (the Duo open on its side, a tablet on its side, a computer): Band keeps a page open
 * beside its list. "Switch band" opened its sheet under that page, so nothing seemed to happen
 * (owner, 12-27, on the Duo).
 */
/** Could a finger reach it. */
const onTop = (target: Locator) =>
  target.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!top && (top === el || el.contains(top));
  });
const switchBand = async (app: App) => {
  await app.page.locator('.bw-pane-hub').getByRole('button', { name: new RegExp(app.t('Switch band')) }).click();
  const sheet = app.page.getByRole('dialog', { name: app.t('Your bands'), exact: true });
  await expect(sheet).toBeVisible();
  await app.settle();
  for (const name of [app.t('New band'), app.t('Join a band')]) expect(await onTop(sheet.getByRole('button', { name })), `${name} can be tapped`).toBe(true);
  expect(await onTop(sheet.getByRole('listitem').getByRole('button').first()), 'a band can be tapped').toBe(true);
  return sheet;
};

test('@smoke @desktop Switch band on the Band page shows the bands, whatever is open beside it', async ({ app }) => {
  await openHub(app);
  await app.settle();
  const sheet = await switchBand(app);
  await sheet.getByRole('button', { name: app.t('Close') }).click();
  await expect(sheet).toHaveCount(0);
  // One column: the page that opens covers Band, and there is nothing to switch from.
  if (!(await app.page.evaluate(() => document.documentElement.hasAttribute('data-bw-two-pane')))) return;
  await hubRow(app, 'Prices & quotes').click();
  await app.settle();
  await switchBand(app);
});

test('@smoke @desktop New band from there opens in front of the bands', async ({ app }) => {
  await openHub(app);
  await app.settle();
  const sheet = await switchBand(app);
  await sheet.getByRole('button', { name: app.t('New band') }).click();
  await app.settle();
  const name = app.page.locator('.bw-pane-detail input[type="text"]').filter({ visible: true }).first();
  await expect(name).toBeVisible();
  expect(await onTop(name), 'the new band’s name can be tapped').toBe(true);
});
