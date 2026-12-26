import { test, expect } from '../fixtures';
import { openEvent, SEED } from '../support/flows';
import { isLaptop, liveDialog, turnLiveV2Off } from '../support/live';

/**
 * Live as it was, for as long as the switch can still turn it back (platform_switches live_v2 = false):
 * it opens on the setlist, counts the band in, and goes to the next song. With stage-song-only and the last
 * cases of live-count-strip, the only specs of that view: every other one runs on Live as everybody has it.
 */
test('@smoke the switch turned off: Live opens on the setlist with its own controls, counts in and moves on', async ({ app }) => {
  await turnLiveV2Off(app);
  await openEvent(app, SEED.gigToday);
  await app.button('Open Live', { exact: true }).first().click();
  await expect(liveDialog(app, SEED.gigToday)).toBeAttached();
  await app.settle();
  await expect(app.page.locator('[data-v2-transport]')).toHaveCount(0);
  const screen = isLaptop() ? app.page.locator('.bw-fold-split') : liveDialog(app, SEED.gigToday);
  await expect(screen.getByText('Superstition', { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await app.check('Live, the switch off');

  await screen.getByRole('button', { name: app.t('Count in the band'), exact: true }).last().click();
  await expect(app.page.getByTestId('countin-number').first()).toHaveText(/^\d$/, { timeout: 8_000 });
  await app.page.getByRole('button', { name: app.t('Stop the count-in'), exact: true }).filter({ visible: true }).last().click();
  await expect(app.page.getByTestId('countin-number')).toHaveCount(0);

  await screen.getByRole('button', { name: app.t('Next song'), exact: true }).last().click();
  await expect(screen.getByText('September', { exact: true }).filter({ visible: true }).first()).toBeVisible();
});
