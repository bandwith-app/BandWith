import { test, expect } from '../fixtures';
import { openHub } from '../support/hub';

/** Small defects, 12-30: "Where you start from", found by the search, opened beside a list whose lit row was under its foot. */
test('a setting found by the search: its row is lit where it can be seen', async ({ app }) => {
  await openHub(app, 'you');
  test.skip(!(await app.page.evaluate(() => document.documentElement.hasAttribute('data-bw-two-pane'))), 'two columns only');
  await app.page.getByPlaceholder(app.t('Find a tool or a setting')).or(app.page.getByPlaceholder(app.t('Search'))).filter({ visible: true }).first().fill(app.t('Where you start from'));
  await app.page.getByRole('button', { name: new RegExp(app.t('Where you start from')) }).filter({ visible: true }).first().click();
  await app.settle();
  await expect(app.page.locator('[aria-current="page"]').filter({ hasText: app.t('Where you start from') })).toBeInViewport({ ratio: 1 });
});
