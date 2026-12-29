import { test, expect } from '../fixtures';
import { escapeRe, eventDetail, openCreate, openEvent, gigTitle, openRow, pickGigDate } from '../support/flows';

/**
 * Estimated guests and how long the band plays are saved (247) and shown on the
 * gig (owner, Dec 15: "Salvali davvero"; the wizard asked and dropped them).
 */
test('a gig keeps its estimated guests, its sets and their length', async ({ app }) => {
  const title = 'Guests Round Trip';
  await openCreate(app, 'New gig');
  await gigTitle(app).fill(title);
  // A new gig has no date yet.
  await pickGigDate(app);
  // On every size: the guests are in the gig's kind, the sets in For the band, optional rows.
  await openRow(app, 'Kind of gig');
  await app.settle();
  await app.page.getByLabel(app.t('Estimated guests')).filter({ visible: true }).last().fill('120');
  await openRow(app, 'For the band');
  await app.settle();
  await app.page.getByRole('button', { name: app.t('{count} sets', { count: 2 }), exact: true }).filter({ visible: true }).last().click();
  await app.page.getByLabel(app.t('Minutes for each set')).filter({ visible: true }).last().fill('45');
  await app.check('guests and sets filled');
  await app.page.getByRole('button', { name: new RegExp(escapeRe(app.t('Create gig')), 'i') }).filter({ visible: true }).last().click();
  await app.settle();

  await openEvent(app, title);
  const card = eventDetail(app).getByTestId('gig-for-band');
  await expect(card.getByText('120', { exact: true })).toBeVisible();
  const each = app.t('{length} each', { length: app.t('{m} min', { m: 45 }) });
  await expect(card.getByText(`${app.t('{count} sets', { count: 2 })} · ${each}`)).toBeVisible();
  await app.check('gig detail shows guests and sets');
});
