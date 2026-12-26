import { test, expect, type App } from '../fixtures';
import { escapeRe, eventDetail, openEvent, quoteStep, SEED, systemBack } from '../support/flows';

/**
 * Case 183 (Dec 20 feedback): Hudson Valley Wedding > Final balance, with no
 * bank details or Stripe link yet. "Set up payments" opens Pricing; back from
 * it the balance sheet used to be gone (the gig was left on screen). Now the
 * balance sheet opens again, reading the payment details just saved: "Bank
 * transfer" is offered and on.
 *
 * Bank details: the seed's own (Stripe's published test account and routing
 * numbers, src/lib/demo/seed.ts), typed back in after the test removes them.
 */

const noBank = (app: App) =>
  app.editDb((db) => {
    const band = db.bands[0] as { pricing_settings: Record<string, unknown> };
    band.pricing_settings = { currency: 'USD', country: 'US', default_vat_rate: 0 };
  });

/** The quote's own way to the balance: on its Balance step (the quote's main button once the gig has been played). */
const askBalance = (app: App) => quoteStep(app, 'Balance').getByRole('button', { name: app.t('Open', { context: 'verb' }), exact: true });
const balanceSheet = (app: App) => app.page.getByRole('dialog', { name: new RegExp(escapeRe(app.t('Final balance'))) }).last();
const pricing = (app: App) =>
  app.page.locator('.bw-pane-detail').filter({ has: app.page.getByRole('heading', { name: new RegExp(`^${escapeRe(app.t('Pricing & services'))}$`, 'i') }) });

test('183: back from "Set up payments" the balance sheet is open again, with Bank transfer', async ({ app }) => {
  await noBank(app);
  await openEvent(app, SEED.wedding);
  await app.page.getByRole('button', { name: new RegExp(escapeRe(app.t('FINAL BALANCE'))) }).filter({ visible: true }).first().click();
  const sheet = balanceSheet(app);
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('switch', { name: app.t('Bank transfer') })).toBeDisabled();

  await sheet.getByRole('button', { name: app.t('Set up payments'), exact: true }).first().click();
  const page = pricing(app);
  await expect(page).toBeVisible();
  await page.getByRole('button', { name: app.t('USA · ABA routing'), exact: true }).click();
  await page.getByLabel(app.t('Account holder')).fill('Velvet Static LLC');
  await page.getByLabel(app.t('Account number')).fill('000123456789');
  await page.getByLabel(app.t('Routing number (ABA)')).fill('110000000');
  await page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Save changes'))}$`, 'i') }).click();
  await expect(page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Saved'))}$`, 'i') })).toBeVisible();
  await page.getByRole('button', { name: app.t('Close pricing') }).first().click();
  await expect(page).toHaveCount(0);

  // Back on the balance, with the new details in it.
  const again = balanceSheet(app);
  await expect(again).toBeVisible();
  const bank = again.getByRole('switch', { name: app.t('Bank transfer') });
  await expect(bank).toBeEnabled();
  await expect(bank).toHaveAttribute('aria-checked', 'true');
  await app.check('balance sheet after Set up payments');
});

test('183: back from Pricing without saving, the balance sheet is still there', async ({ app }) => {
  await noBank(app);
  await openEvent(app, SEED.wedding);
  await app.page.getByRole('button', { name: new RegExp(escapeRe(app.t('FINAL BALANCE'))) }).filter({ visible: true }).first().click();
  await balanceSheet(app).getByRole('button', { name: app.t('Set up payments'), exact: true }).first().click();
  await expect(pricing(app)).toBeVisible();
  await pricing(app).getByRole('button', { name: app.t('Close pricing') }).first().click();
  await expect(balanceSheet(app)).toBeVisible();
});

test('183: a gig from a notification over Pricing keeps the balance sheet away until Pricing closes', async ({ app }) => {
  await noBank(app);
  const other = ((await app.readDb()).events as Array<{ id: string; title: string }>).find((e) => e.title === 'Rooftop Session')!.id;
  await openEvent(app, SEED.wedding);
  await app.page.getByRole('button', { name: new RegExp(escapeRe(app.t('FINAL BALANCE'))) }).filter({ visible: true }).first().click();
  await balanceSheet(app).getByRole('button', { name: app.t('Set up payments'), exact: true }).first().click();
  await expect(pricing(app)).toBeVisible();

  await app.page.evaluate((id) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'event', eventId: id } })), other);
  await expect(eventDetail(app)).toContainText('Rooftop Session', { ignoreCase: true });
  await expect(balanceSheet(app)).toBeHidden();
  // The first gig's page is really gone (its fade over): Back draws it anew.
  await expect(app.page.locator('.bw-event-detail').filter({ has: app.page.getByRole('heading', { name: SEED.wedding }) })).toHaveCount(0);

  // Back: Pricing again, over the first gig; closing it brings the sheet back.
  await systemBack(app);
  await expect(pricing(app)).toBeVisible();
  await expect(balanceSheet(app)).toBeHidden();
  await pricing(app).getByRole('button', { name: app.t('Close pricing') }).first().click();
  await expect(balanceSheet(app)).toBeVisible();
});

test('183: the same from a quote: the quote opens again with its balance sheet', async ({ app }) => {
  await noBank(app);
  const db = (await app.readDb()) as { events: Array<{ id: string; title: string }>; quotes: Array<{ id: string; event_name: string }> };
  const other = db.events.find((e) => e.title === 'Rooftop Session')!.id;
  const quoteId = db.quotes.find((q) => q.event_name === SEED.wedding)!.id;
  await app.page.evaluate((id) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'quotes', quoteId: id } })), quoteId);
  await askBalance(app).click();
  await expect(app.page.getByRole('heading', { name: app.t('Quotes'), exact: true })).toHaveCount(1);
  await balanceSheet(app).getByRole('button', { name: app.t('Set up payments'), exact: true }).first().click();
  await expect(pricing(app)).toBeVisible();

  await app.page.evaluate((id) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'event', eventId: id } })), other);
  await expect(eventDetail(app)).toContainText('Rooftop Session', { ignoreCase: true });
  // The Quotes page has left the screen: Back draws it anew.
  await expect(app.page.getByRole('heading', { name: app.t('Quotes'), exact: true })).toHaveCount(0);
  await systemBack(app);
  await expect(pricing(app)).toBeVisible();
  await pricing(app).getByRole('button', { name: app.t('Close pricing') }).first().click();
  await expect(balanceSheet(app)).toBeVisible();
  // The quote is under it: closing the sheet leaves the quote, not the list.
  await systemBack(app);
  await expect(balanceSheet(app)).toBeHidden();
  await expect(askBalance(app)).toBeVisible();
});
