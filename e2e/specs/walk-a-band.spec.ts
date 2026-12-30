import { test, expect } from '../fixtures';
import { openHub } from '../support/hub';
import { textZoom } from '../support/textZoom';

/** The walk of 12-30, the Band page and its neighbors. */

test('@smoke @desktop a rider asks for no signature: the Band page counts what Contracts & docs shows as waiting', async ({ app }) => {
  await openHub(app);
  await app.settle();
  // The demo has one agreement out and one rider opened by the venue (under Done on its page).
  await expect(app.page.getByText(/(^|\D)1 (contract )?to sign/).filter({ visible: true }).first()).toBeVisible();
  await expect(app.page.getByText(/2 (contracts )?to sign/)).toHaveCount(0);
});

test('@smoke @desktop in a browser the privacy row promises only what the page has', async ({ app }) => {
  await openHub(app, 'you');
  await app.settle();
  const row = app.page.locator('[data-hub-row]').filter({ hasText: app.t('Privacy & account'), visible: true }).first();
  await expect(row).toContainText(app.t('Your data, delete account'));
  await expect(row).not.toContainText(/app lock/i);
});

test('@smoke largest text on the phone: the arrow stays next to the band’s name', async ({ app }, info) => {
  test.skip(info.project.name !== 'phone-portrait', 'the phone upright');
  await textZoom(app.page, 2);
  await app.page.reload();
  await expect(app.page.locator('body')).toHaveClass(/bw-large-text/);
  await app.settle();
  const gap = () =>
    app.page.evaluate(() => {
      const name = document.querySelector('[data-home-head] [data-head-name]')!;
      const range = document.createRange();
      range.selectNodeContents(name);
      const right = Math.max(...[...range.getClientRects()].map((r) => r.right));
      return document.querySelector('[data-home-head] [data-head-chevron]')!.getBoundingClientRect().left - right;
    });
  await expect.poll(gap).toBeLessThan(16);
});

test('@smoke @desktop the calendar counts one missing detail in the singular', async ({ app }) => {
  await app.tab('Calendar');
  await app.settle();
  await expect(app.page.locator('[aria-label*="1 detail missing"]').first()).toBeAttached();
  await expect(app.page.locator('[aria-label*=" 1 details"]')).toHaveCount(0);
});

test('@smoke @desktop Sub gigs: a lit card has room inside its frame', async ({ app }) => {
  await openHub(app, 'you');
  await app.page.locator('[data-hub-row]').filter({ hasText: app.t('Sub gigs'), visible: true }).first().click();
  await app.settle();
  const card = app.page.locator('article[data-spot="request"]').filter({ visible: true }).first();
  await expect(card).toBeVisible();
  // The frame is drawn on its edge: the words stand in from it, as in every lit row.
  const inside = () => card.evaluate((el) => el.firstElementChild!.getBoundingClientRect().left - el.getBoundingClientRect().left);
  expect(await inside()).toBeGreaterThanOrEqual(8);
});
