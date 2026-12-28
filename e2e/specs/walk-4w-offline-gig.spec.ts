import { test, expect } from '../fixtures';
import { escapeRe, openCreate, openEvent, pickGigDate, back, SEED } from '../support/flows';
import { shot } from '../support/b2';

/**
 * Fourth walk, W1 (4-W): a gig made with no signal, its page open when the signal is back: once the gig
 * is sent the page reads again, and says who is on it, never "Nobody yet".
 */
test('@smoke walk 4-W W1: the page of a gig made with no signal shows its lineup once it is sent', async ({ app, context }) => {
  const { page } = app;
  // The pages' code is on the device, as in the saved web app: opened once with signal.
  await openCreate(app, 'New gig');
  await back(app);
  await openEvent(app, SEED.corporateGig);
  await back(app);
  await context.setOffline(true);
  await openCreate(app, 'New gig');
  await pickGigDate(app);
  const known = new Set((await app.readDb()).events.map((e) => e.id));
  await page.getByRole('button', { name: new RegExp(escapeRe(app.t('Create gig')), 'i') }).filter({ visible: true }).last().click();
  await app.settle();
  await shot(app, 'walk-4W1-created');
  await page.getByRole('heading', { name: /^New gig$/i }).or(page.getByText('New gig', { exact: true })).filter({ visible: true }).first().dispatchEvent('click');
  await app.settle();
  await shot(app, 'walk-4W1-offline');
  await context.setOffline(false);
  await expect.poll(async () => (await app.readDb()).events.filter((e) => !known.has(e.id)).length).toBe(1);
  await app.settle();
  await app.page.waitForTimeout(1500);
  await shot(app, 'walk-4W1-back-online');
  await expect(page.getByText(app.t('Nobody yet')).filter({ visible: true })).toHaveCount(0);
  await expect(page.getByText(app.t('No musicians added yet')).filter({ visible: true })).toHaveCount(0);
  // Nothing still says it waits.
  await expect(page.getByText(app.t('Saved offline · Will sync when connected')).filter({ visible: true })).toHaveCount(0);
});
