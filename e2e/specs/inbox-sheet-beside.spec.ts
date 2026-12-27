import { test, expect } from '../fixtures';

/**
 * A poll opened from the inbox is a sheet over it. On the open iPhone Duo (flat or as a book) the inbox's empty
 * page ("Tap a notification to open it here.") used to move onto the list, as a form does beside its picker, so the
 * list disappeared under a page that asked to tap it (2.0, by hand on the Duo). In every posture: the list is there
 * again once the sheet is closed, and beside the sheet where there is room for two pages.
 */
test.use({ role: 'admin', lang: 'en' });

test('@smoke a poll opened from the inbox never covers the list with an empty page', async ({ app }) => {
  const { page } = app;
  await page.getByRole('button', { name: new RegExp(`^${app.t('Notifications')}, \\d`) }).first().click();
  await expect(page.getByRole('button', { name: app.t('Close notifications'), exact: true }).first()).toBeVisible();
  await app.settle();

  const empty = page.locator('[data-bw-pane-empty]');
  const twoPages = (await empty.count()) > 0;
  const row = page.getByRole('button', { name: /Extra rehearsal next week.*Jonah proposed/ }).filter({ visible: true }).first();
  const left = async () => Math.round((await empty.boundingBox())!.x);
  const before = twoPages ? await left() : 0;
  await row.scrollIntoViewIfNeeded();
  await row.click();
  await app.settle();

  if (twoPages) {
    // The empty page stays on its side; what is drawn where the row is, is the row's own list.
    expect(await left(), 'the empty page moved').toBe(before);
    const covered = await row.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const at = document.elementsFromPoint(r.left + 12, r.top + r.height / 2);
      return at.findIndex((x) => x.closest('[data-bw-pane-empty]')) !== -1;
    });
    expect(covered, 'the empty page is over the list').toBe(false);
  }
});
