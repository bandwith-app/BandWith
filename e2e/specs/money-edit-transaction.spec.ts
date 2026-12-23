import { test, expect, type App } from '../fixtures';
import { escapeRe } from '../support/flows';

/**
 * Case 184 (Dec 20 feedback): Money flow (from Analytics). A movement typed
 * wrong ("Strings" at $4,500 instead of $45) could not be fixed: tapping its
 * row did nothing. Now the row opens it with its fields, Save corrects it and
 * Delete removes it after asking. New York demo band, made-up amounts.
 */

const STRINGS_ID = '10000fff-0000-4000-8000-000000000184';
const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

async function wrongStrings(app: App) {
  await app.editDb((db, { me }) => {
    const band = (db.bands[0] as { id: string }).id;
    db.transactions.push({
      id: STRINGS_ID, band_id: band, title: 'Strings', amount: 4500, type: 'expense', category: 'EQUIPMENT',
      date: daysAgo(1), created_by: me, description: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    });
  });
}
const row = async (app: App) => (await app.readDb()).transactions.find((t) => t.id === STRINGS_ID);

async function openMoney(app: App) {
  await app.tab('Home');
  await app.page.getByRole('button', { name: new RegExp(`^(${app.t('View Analytics')}|${app.t('Analytics')})$`, 'i') }).filter({ visible: true }).first().click();
  await app.page.getByRole('button', { name: app.t('Open Money flow') }).filter({ visible: true }).first().click();
  await expect(app.page.getByRole('heading', { name: app.t('Money flow') }).first()).toBeVisible();
}
const editSheet = (app: App) => app.page.getByRole('dialog', { name: app.t('Edit transaction') });

test('184: a wrong movement opens, is corrected and saved', async ({ app }) => {
  await wrongStrings(app);
  await openMoney(app);
  await app.page.getByRole('button', { name: /Strings/ }).filter({ visible: true }).first().click();
  const sheet = editSheet(app);
  await expect(sheet).toBeVisible();
  const amount = sheet.getByLabel(new RegExp(`^${escapeRe(app.t('Amount ({symbol})', { symbol: '$' }))}`));
  await expect(amount).toHaveValue('4500');
  await app.check('edit transaction sheet');
  await amount.fill('45');
  await sheet.getByRole('button', { name: app.t('Save'), exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(async () => Number((await row(app))?.amount)).toBe(45);
});

test('184: a wrong movement is deleted after a question', async ({ app }) => {
  await wrongStrings(app);
  await openMoney(app);
  await app.page.getByRole('button', { name: /Strings/ }).filter({ visible: true }).first().click();
  const sheet = editSheet(app);
  await sheet.getByRole('button', { name: app.t('Delete'), exact: true }).click();
  const ask = app.page.getByRole('dialog', { name: app.t('Delete this transaction?') });
  await expect(ask).toBeVisible();
  expect(await row(app)).toBeTruthy();
  await ask.getByRole('button', { name: app.t('Delete'), exact: true }).click();
  await expect.poll(async () => await row(app)).toBeUndefined();
});
