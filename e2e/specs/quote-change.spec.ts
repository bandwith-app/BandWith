import { test, expect, type App } from '../fixtures';
import { escapeRe, quoteMenu, quoteMore, quotePage, quoteTitle } from '../support/flows';

/**
 * Walk of Dec 27, F1: "the client asks for one more hour after saying yes" sent the band to "Make a copy", a second
 * quote and a second gig beside the first, with the deposit on the wrong one. Now the accepted quote itself is
 * changed: the client is asked, and until their yes the quote, the gig and the money stay as they were.
 *
 * Demo: Hudson Valley Wedding, $3,200, accepted by Emma Parker, deposit of $960 in, its gig confirmed.
 */
const WEDDING = '10000386-0000-4000-8000-000000000902';
const NEW_TITLE = 'Hudson Valley Wedding and brunch';

const wizard = (app: App) => app.page.locator('[data-wizard-type=quote]').filter({ visible: true }).last();
const wedding = async (app: App) => {
  const db = await app.readDb();
  const quote = db.quotes.find((q) => q.id === WEDDING)!;
  return { quote, gigs: db.events.filter((e) => e.quote_id === WEDDING), quotes: db.quotes.length };
};

/** The accepted quote, changed on its own page, up to the question. */
async function change(app: App) {
  await app.page.evaluate((q) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'quotes', quoteId: q } })), WEDDING);
  await expect(quotePage(app)).toBeVisible();
  await app.settle();
  await quoteMore(app, 'Change this quote');
  await expect(wizard(app)).toBeVisible();
  await app.settle();
  await (await quoteTitle(app)).fill(NEW_TITLE);
  await wizard(app).getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Save'))}$`) }).last().click();
  const sheet = app.page.getByTestId('quote-change-sheet').filter({ visible: true }).last();
  await expect(sheet).toBeVisible();
  await app.settle();
  await expect(sheet.getByTestId('quote-change-rows')).toContainText(NEW_TITLE);
}

test('@smoke F1: an accepted quote is changed itself, and stands as accepted until the client says yes', async ({ app }) => {
  const before = await wedding(app);
  await change(app);
  await app.check('Ask the client about the change');
  await app.page.getByRole('button', { name: app.t('Ask the client about the change') }).filter({ visible: true }).last().click();
  await expect(app.page.getByTestId('quote-change-sheet').filter({ visible: true })).toHaveCount(0);
  await expect(wizard(app)).toBeHidden();
  await app.settle();
  const pending = app.page.getByTestId('quote-change-pending').filter({ visible: true }).last();
  await expect(pending).toContainText(NEW_TITLE);
  await expect(pending.getByTestId('quote-change-rows').locator('dt'), 'only what changes').toHaveCount(1);
  await app.check('An accepted quote with a change the client has not answered');
  const after = await wedding(app);
  expect(after.quotes, 'no second quote').toBe(before.quotes);
  expect(after.gigs.map((g) => [g.id, g.fee, g.deposit_paid]), 'the same gig, the same money').toEqual(before.gigs.map((g) => [g.id, g.fee, g.deposit_paid]));
  expect([after.quote.status, after.quote.event_name, after.quote.total]).toEqual([before.quote.status, before.quote.event_name, before.quote.total]);
});

test('F1: they already agreed by phone: the same quote reads the change, the deposit stays', async ({ app }) => {
  const before = await wedding(app);
  await change(app);
  await app.page.getByRole('button', { name: app.t('Already agreed'), exact: true }).filter({ visible: true }).last().click();
  await expect(wizard(app)).toBeHidden();
  await app.settle();
  await expect(app.page.getByTestId('quote-change-pending').filter({ visible: true })).toHaveCount(0);
  const after = await wedding(app);
  expect(after.quote.event_name).toBe(NEW_TITLE);
  expect([after.quotes, after.gigs.length, after.gigs[0].id, after.gigs[0].deposit_paid]).toEqual([before.quotes, 1, before.gigs[0].id, true]);
});

test('F8: a quote with money recorded is not deleted, and the way out is said', async ({ app }) => {
  await app.page.evaluate((q) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'quotes', quoteId: q } })), WEDDING);
  await app.settle();
  await (await quoteMenu(app)).getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Delete this quote'))}`) }).click();
  await expect(app.page.getByRole('dialog', { name: app.t('This quote has money on it') }).filter({ visible: true }).last()).toBeVisible();
  await app.check('Deleting a quote with money on it');
  expect((await wedding(app)).quote).toBeTruthy();
});

test.describe('the client’s side', () => {
  test.use({ autoOpen: false });

  test('F1: the page says what would change, and takes the yes', async ({ app }) => {
    const { page } = app;
    await page.goto('/quote.html?t=demo&state=change');
    const card = page.getByTestId('change-asked');
    await expect(card).toBeVisible();
    await expect(card.getByTestId('change-rows').locator('dt').first()).toBeVisible();
    // Without the tick nothing is accepted.
    await card.locator('#acc-name').fill('Rachel Kim');
    await card.getByRole('button', { name: 'Accept the change', exact: true }).click();
    await expect(card.locator('#check-err')).toBeVisible();
    await card.locator('.check label').click();
    await card.getByRole('button', { name: 'Accept the change', exact: true }).click();
    await expect(page.getByTestId('change-asked')).toHaveCount(0);
    await expect(page.getByTestId('change-declined')).toHaveCount(0);
  });

  test('F1: no to the change keeps the quote as accepted', async ({ app }) => {
    const { page } = app;
    await page.goto('/quote.html?t=demo&state=change');
    const card = page.getByTestId('change-asked');
    await card.getByText('Say no to the change', { exact: true }).click();
    await card.getByRole('button', { name: 'Keep it as it was', exact: true }).click();
    await expect(page.getByTestId('change-declined')).toBeVisible();
  });
});
