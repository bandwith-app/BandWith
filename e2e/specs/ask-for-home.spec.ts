import { expect, test } from '../fixtures';
import { readFaultsFromStart } from '../support/b2';

/**
 * Walk 2-L3: what opens by itself for Home never lands on another page, even when the person taps away
 * at once. The race is forced: the gigs, their line-ups and the polls Home reads are slow, so Home is
 * left before it knows what it asks.
 */
test('a pop-up asked for Home never lands on the page tapped at once @smoke', async ({ app }) => {
  const alert = app.page.getByRole('button', { name: app.t('Dismiss alert'), exact: true });
  await app.page.removeLocatorHandler(alert);
  await readFaultsFromStart(app, { events: 'slow', event_lineup: 'slow', rehearsal_polls: 'slow' });
  await app.page.reload();
  const chat = app.page.getByRole('button', { name: new RegExp(`^${app.t('Chat')}`) }).first();
  await chat.click({ timeout: 30_000 });
  // Longer than the slow reads, the wait for a row and the second's calm before anything opens by itself.
  await app.page.waitForTimeout(6000);
  await expect(alert).toHaveCount(0);
  await expect(app.page.getByRole('alertdialog')).toHaveCount(0);
  await app.tab('Home');
  await app.page.addLocatorHandler(alert, async (b) => void (await b.click()));
});
