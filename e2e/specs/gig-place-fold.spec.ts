import { test, expect, type App } from '../fixtures';
import { eventDetail, SEED } from '../support/flows';

/** Half folded, the gig scrolls in its two halves, not as one page: back from a page opened from it, both are where they were. */

const places = (app: App) =>
  eventDetail(app)
    .locator('.bw-ed-hero, .bw-ed-sheet')
    .evaluateAll((els) => els.map((e) => Math.round(e.scrollTop / 8)));

test('back from the contract, the gig is where it was @laptop', async ({ app }) => {
  const db = (await app.readDb()) as Record<string, Array<Record<string, string>>>;
  const gig = db.events.find((e) => e.title === SEED.wedding)!.id;
  await app.page.evaluate((eventId) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'event', eventId } })), gig);
  await app.settle();
  // The list of what is ready comes with the page's own button.
  await eventDetail(app).getByRole('button', { name: app.t('See list'), exact: false }).filter({ visible: true }).first().click();
  await app.settle();
  const row = eventDetail(app).getByRole('button', { name: new RegExp(app.t('Contract signed'), 'i') }).first();
  await row.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await app.settle();
  const was = await places(app);
  expect(Math.max(...was)).toBeGreaterThan(0);
  await row.click();
  await app.settle();
  await expect(app.page.locator('[data-left-scroll^="contracts"]').filter({ visible: true }).first()).toBeVisible();
  // The contract is up in its sheet: closed, then Back out of Contracts.
  await app.page.getByRole('button', { name: app.t('Close'), exact: true }).filter({ visible: true }).last().click();
  await app.settle();
  await app.page.getByRole('button', { name: app.t('Go back'), exact: true }).filter({ visible: true }).last().click();
  await app.settle();
  await expect.poll(() => places(app)).toEqual(was);
});
