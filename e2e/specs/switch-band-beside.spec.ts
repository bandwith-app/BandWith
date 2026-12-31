import type { Locator } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { hubRow, openHub } from '../support/hub';
import { textZoom } from '../support/textZoom';

/**
 * Two columns (the Duo open on its side, a tablet on its side, a computer): Band keeps a page open
 * beside its list. "Switch band" opened its sheet under that page, so nothing seemed to happen
 * (owner, 12-27, on the Duo).
 */
/** Could a finger reach it (scrolled to, on a phone on its side at the largest text). */
const onTop = (target: Locator) =>
  target.evaluate((el) => {
    el.scrollIntoView({ block: 'nearest' });
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!top && (top === el || el.contains(top));
  });
const switchBand = async (app: App) => {
  await app.page.locator('.bw-pane-hub').getByRole('button', { name: new RegExp(app.t('Switch band')) }).click();
  const sheet = app.page.getByRole('dialog', { name: app.t('Your bands'), exact: true });
  await expect(sheet).toBeVisible();
  await app.settle();
  for (const name of [app.t('New band'), app.t('Join a band')]) await expect.poll(() => onTop(sheet.getByRole('button', { name })), { message: `${name} can be tapped` }).toBe(true);
  await expect.poll(() => onTop(sheet.getByRole('listitem').getByRole('button').first()), { message: 'a band can be tapped' }).toBe(true);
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

for (const beside of ['Edit profile', 'Prices & quotes'] as const) {
  test(`@smoke @desktop New band from there opens in front, with ${beside} beside`, async ({ app }) => {
    await openHub(app);
    await app.settle();
    const twoPane = await app.page.evaluate(() => document.documentElement.hasAttribute('data-bw-two-pane'));
    test.skip(!twoPane && beside === 'Prices & quotes', 'one column: the page covers Band');
    if (beside === 'Prices & quotes') {
      await hubRow(app, 'Prices & quotes').click();
      await app.settle();
    }
    const sheet = await switchBand(app);
    await sheet.getByRole('button', { name: app.t('New band') }).click();
    const form = app.page.getByRole('dialog', { name: app.t('New band'), exact: true });
    await expect(form).toBeVisible();
    await expect.poll(() => onTop(form.getByRole('textbox').first()), { message: 'the new band’s name can be tapped' }).toBe(true);
  });
}

test.describe('in German, with the phone’s largest text', () => {
  test.use({ lang: 'de', autoOpen: false });
  test('@smoke New band and Join a band hold all their words', async ({ app }) => {
    await textZoom(app.page, 2);
    await app.open();
    await openHub(app);
    await app.settle();
    const sheet = await switchBand(app);
    for (const name of ['New band', 'Join a band']) {
      const button = sheet.getByRole('button', { name: app.t(name) });
      await button.scrollIntoViewIfNeeded();
      expect(await button.evaluate((el) => {
        const words = document.createRange();
        words.selectNodeContents(el);
        const [w, b] = [words.getBoundingClientRect(), el.getBoundingClientRect()];
        return Math.max(b.top - w.top, w.bottom - b.bottom, b.left - w.left, w.right - b.right);
      }), name).toBeLessThanOrEqual(0);
    }
  });
});
