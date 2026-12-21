import { test, expect, type App } from '../fixtures';
import { openEvent, escapeRe, SEED } from '../support/flows';
import { EVENT_IDS } from '../support/event';

/**
 * Case 185 (Dec 20 feedback): Calendar > Rooftop Session > Fee & payouts >
 * Expenses. The only action on an expense was "Delete"; tapping it did
 * nothing. Now tapping it opens it (amount, kind, description) with Save and
 * Delete. Made-up parking in Manhattan.
 */

const PARKING_ID = '10000ffe-0000-4000-8000-000000000185';

async function parking(app: App) {
  await app.editDb((db, { me }) => {
    const gig = db.events.find((e) => e.id === EVENT_IDS.rooftop)! as { band_id: string; event_date: string };
    db.transactions.push({
      id: PARKING_ID, band_id: gig.band_id, event_id: EVENT_IDS.rooftop, title: 'Parking', amount: 40, type: 'expense', category: 'PARKING',
      date: String(gig.event_date).slice(0, 10), created_by: me, description: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    });
  });
}
const row = async (app: App) => (await app.readDb()).transactions.find((t) => t.id === PARKING_ID);

async function openExpense(app: App) {
  await parking(app);
  await openEvent(app, SEED.gigToday);
  await app.page.getByRole('button', { name: new RegExp(escapeRe(app.t('FEE & PAYOUTS'))) }).filter({ visible: true }).first().click();
  const edit = app.page.getByRole('button', { name: app.t('Edit {name}', { name: 'Parking' }), exact: true });
  await edit.scrollIntoViewIfNeeded();
  await edit.click();
  const sheet = app.page.getByRole('dialog', { name: app.t('Edit expense') });
  await expect(sheet).toBeVisible();
  return sheet;
}

test('185: a gig expense opens and its amount is corrected', async ({ app }) => {
  const sheet = await openExpense(app);
  const amount = sheet.getByLabel(app.t('Amount'), { exact: true });
  await expect(amount).toHaveValue('40');
  await app.check('edit expense sheet');
  await amount.fill('45');
  await sheet.getByRole('button', { name: app.t('Save'), exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(async () => Number((await row(app))?.amount)).toBe(45);
});

test('185: a gig expense is deleted from its sheet after a question', async ({ app }) => {
  const sheet = await openExpense(app);
  await sheet.getByRole('button', { name: app.t('Delete'), exact: true }).click();
  const ask = app.page.getByRole('dialog', { name: app.t('Delete this expense?') });
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: app.t('Delete'), exact: true }).click();
  await expect.poll(async () => await row(app)).toBeUndefined();
  await expect(sheet).toHaveCount(0);
});
