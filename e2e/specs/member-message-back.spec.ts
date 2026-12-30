import { test, expect } from '../fixtures';
import { openHubPage } from '../support/hub';

/**
 * Walk 11, K1: Message on a member's page closed Members before the chat
 * opened, so Back landed on the Band page and the person was gone.
 */
test('@smoke @desktop Message on a member, then Back: the same member is there', async ({ app }) => {
  await openHubPage(app, 'Members');
  await app.settle();
  const message = app.page.getByRole('button', { name: app.t('Message'), exact: true }).filter({ visible: true });
  // Two columns open somebody by themselves, maybe the person themselves (no Message there).
  const rows = app.page.getByTestId('member-row');
  for (let i = 1; !(await message.count()) && i < (await rows.count()); i++) {
    await rows.nth(i).locator('button').first().click();
    await app.settle();
  }
  await message.first().click();
  const box = app.page.getByRole('textbox', { name: app.t('Message') }).filter({ visible: true });
  await expect(box).toBeVisible();
  await app.settle();
  await app.page.goBack();
  await app.settle();
  await expect(box).toHaveCount(0);
  await expect(message.first()).toBeVisible();
});
