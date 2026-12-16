import { test, expect } from '../fixtures';
import { escapeRe, isWide, openCreate, pickGigDate } from '../support/flows';

/**
 * A new gig, saved: the toast says "Gig created" and its Open shows the gig
 * (owner, Dec 15: "Event created!" left you on Home, never seeing the gig).
 */
test('Create gig → "Gig created" → Open shows the new gig', async ({ app }) => {
  await openCreate(app, 'New gig');
  // A new gig has no date yet: pick one on When & where, then on to Who's playing.
  await pickGigDate(app);
  if (!(await isWide(app))) {
    await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('NEXT'))}$`, 'i') }).filter({ visible: true }).last().click();
    await app.settle();
  }
  // The name the gig will have, as the review card (or the live preview) shows it.
  const title = ((await app.page.locator('h3.bw-display-lg').filter({ visible: true }).first().textContent()) || '').trim();
  expect(title).not.toBe('');

  await app.page.getByRole('button', { name: new RegExp(escapeRe(app.t('Create gig')), 'i') }).filter({ visible: true }).last().click();
  const toast = app.page.getByText(app.t('Gig created'), { exact: true });
  await expect(toast).toBeVisible();
  await expect(app.page.getByText(app.t('Event created!'), { exact: true })).toHaveCount(0);
  await app.check('gig created toast');

  await app.page.getByRole('button', { name: app.t('OPEN'), exact: true }).filter({ visible: true }).last().click();
  await app.settle();
  await expect(app.page.getByRole('heading', { name: new RegExp(`^${escapeRe(title)}$`, 'i') }).filter({ visible: true }).first()).toBeVisible();
  await app.check('new gig opened from the toast');
});
