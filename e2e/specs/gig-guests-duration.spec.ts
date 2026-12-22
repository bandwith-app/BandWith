import { test, expect } from '../fixtures';
import { escapeRe, eventDetail, isWide, openCreate, openEvent, pickGigDate, toGigCheckStep } from '../support/flows';

/**
 * Estimated guests and Performance duration are saved (247) and shown on the
 * gig (owner, Dec 15: "Salvali davvero"; the wizard asked and dropped them).
 */
test('a gig keeps its estimated guests and performance duration', async ({ app }) => {
  const title = 'Guests Round Trip';
  await openCreate(app, 'New gig');
  // The name first (What on phones; the composer's Event card on tablets).
  await app.page.getByLabel(app.t('Event title')).filter({ visible: true }).first().fill(title);
  // A new gig has no date yet: pick one (When and where on phones, the composer's calendar on tablets).
  await pickGigDate(app);
  const wide = await isWide(app);
  if (wide) {
    await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Logistics'))}`, 'i') }).filter({ visible: true }).last().click();
  } else {
    // Check and create: the logistics are folded, optional extras.
    await toGigCheckStep(app);
    await app.page.getByText(app.t('Logistics, guests & setting')).filter({ visible: true }).first().click();
  }
  await app.settle();
  await app.page.getByLabel(app.t('Estimated guests')).filter({ visible: true }).last().fill('120');
  await app.page.getByLabel(app.t('Performance duration')).filter({ visible: true }).last().fill('90');
  await app.check('guests and duration filled');
  if (wide) {
    await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Done'))}$`, 'i') }).filter({ visible: true }).last().click();
    await app.settle();
  }
  await app.page.getByRole('button', { name: new RegExp(escapeRe(app.t('Create gig')), 'i') }).filter({ visible: true }).last().click();
  await app.settle();

  await openEvent(app, title);
  const detail = eventDetail(app);
  await expect(detail.getByText(app.t('{count} PAX', { count: 120 }))).toBeVisible();
  await expect(detail.getByText(app.t('{h} h {m}', { h: 1, m: '30' }))).toBeVisible();
  await app.check('gig detail shows guests and performance');
});
