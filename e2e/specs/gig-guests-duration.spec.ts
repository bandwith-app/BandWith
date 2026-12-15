import { test, expect } from '../fixtures';
import { escapeRe, eventDetail, isWide, openCreate, openEvent } from '../support/flows';

/**
 * Estimated guests and Performance duration are saved (247) and shown on the
 * gig (owner, Dec 15: "Salvali davvero"; the wizard asked and dropped them).
 */
test('a gig keeps its estimated guests and performance duration', async ({ app }) => {
  const title = 'Guests Round Trip';
  await openCreate(app, 'New gig');
  await app.page.getByLabel(app.t('Event title')).filter({ visible: true }).first().fill(title);
  const wide = await isWide(app);
  if (wide) {
    await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Logistics'))}`, 'i') }).filter({ visible: true }).last().click();
  } else {
    for (let i = 0; i < 2; i++) {
      await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('NEXT'))}$`, 'i') }).filter({ visible: true }).last().click();
      await app.settle();
    }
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
