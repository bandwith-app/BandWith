import { test, expect } from '../fixtures';
import { openHubPage } from '../support/hub';

/** Small defects, 12-30: on a wide screen the band rider's side was a title, a line and a button. */
test('beside the list, the band rider is there to see', async ({ app }) => {
  await openHubPage(app, 'Riders & stage');
  test.skip(!(await app.page.evaluate(() => document.documentElement.hasAttribute('data-bw-two-pane'))), 'two columns only');
  await app.page.getByRole('button', { name: new RegExp(app.t('Band rider')) }).filter({ visible: true }).first().click();
  await app.settle();
  await expect(app.page.getByTestId('rider-pane').getByTestId('stage-preview').filter({ visible: true })).toBeVisible();
});
