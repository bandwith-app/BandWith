import { test, expect, type App } from '../fixtures';
import { SEED, eventOption, eventOptionRows, openEvent, quotePage } from '../support/flows';

/**
 * 12-20 #142 #144 #161: the band records the client's answer from the quote.
 * A Declined tapped by mistake is undone from the toast; an answered quote
 * says why Edit is off and offers Make a copy; Accepted whose gig was cancelled
 * shows both steps with their results and why, with no Try again; a "Revert to
 * quote" the server refuses says why.
 *
 * Demo data (src/lib/demo/seed.ts): Q-2026-0013 Northwind Conferences,
 * Spring gala (negotiating, client page "discussing"); Hudson Valley Wedding
 * (confirmed gig, deposit paid).
 */

const GALA = '10000385-0000-4000-8000-000000000901';
const GALA_GIG = '10000386-0000-4000-8000-000000000999';

async function openQuote(app: App, quoteId: string) {
  // What a notification about a quote does (AuthenticatedApp's push-navigate).
  await app.page.evaluate((id) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'quotes', quoteId: id } })), quoteId);
  await expect(quotePage(app)).toBeVisible();
  await app.settle();
}

/** The open quote's own Accepted: the list beneath it has an "Accepted" filter and cards (#150). */
const acceptButton = (app: App) => app.page.getByRole('button', { name: app.t('Accepted'), exact: true }).filter({ visible: true }).last();

const quoteRow = async (app: App, id: string) => (await app.readDb()).quotes.find((q) => q.id === id)!;

test('#144: Declined by mistake is undone from the toast; Edit off says why', async ({ app }) => {
  await openQuote(app, GALA);
  await app.button('Declined').first().click();
  const toast = app.page.getByText(app.t('Marked as declined'), { exact: true });
  await expect(toast).toBeVisible();
  // The page's button is the way on: a copy of it.
  await expect(app.page.getByTestId('quote-main-action')).toHaveText(app.t('Make a copy'));
  await app.check('quote declined: toast with Undo, Make a copy');
  expect((await quoteRow(app, GALA)).status).toBe('declined');

  await app.button('Undo').first().click();
  await expect(app.page.getByText(app.t('Answer undone'), { exact: true })).toBeVisible();
  await expect(acceptButton(app)).toBeVisible();
  expect((await quoteRow(app, GALA)).status).toBe('negotiating');
  const link = (await app.readDb()).quote_links.find((l) => l.quote_id === GALA)!;
  expect(link.status).toBe('discussing');
  await app.check('quote back to negotiating after Undo');
});

test('#142: Accepted, but the gig was cancelled: two steps, the reason, no Try again', async ({ app }) => {
  // The gala's date was held, then cancelled meanwhile: the quote's yes cannot confirm it.
  await app.editDb((db) => {
    const q = db.quotes.find((x) => x.id === GALA)!;
    db.events.push({
      id: GALA_GIG, band_id: q.band_id, title: 'Spring gala', event_type: 'corporate', status: 'cancelled',
      event_date: q.event_date, venue_name: 'Liberty Hall', venue_city: 'Jersey City', fee: 4700, currency: 'USD',
      client_name: 'Northwind Conferences', quote_id: GALA, created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    });
    q.converted_to_event_id = GALA_GIG;
  });
  await openQuote(app, GALA);
  await acceptButton(app).click();
  await expect(app.page.getByText(`${app.t('Quote accepted.')} ${app.t('The gig was canceled, so it can’t be confirmed.')}`)).toBeVisible();
  const step = app.page.getByTestId('quote-gig-step');
  await expect(step.getByText(app.t('Can’t be confirmed'), { exact: true })).toBeVisible();
  await expect(step.getByRole('button', { name: app.t('Try again') })).toHaveCount(0);
  await expect(app.page.getByText(app.t('Quote accepted. The gig is confirmed.'))).toHaveCount(0);
  await app.check('quote accepted, gig cancelled: why it is not confirmed');
  expect((await app.readDb()).events.find((e) => e.id === GALA_GIG)!.status).toBe('cancelled');
});

test('#161: "Revert to quote" with the deposit paid says why it can\'t', async ({ app }) => {
  await openEvent(app, SEED.wedding);
  await eventOption(app, 'Revert to quote');
  const ask = app.page.getByRole('dialog', { name: app.t('Revert to quote?') });
  await ask.getByRole('button', { name: app.t('Revert to quote') }).click();
  await expect(app.page.getByText(app.t('Can’t go back: the deposit is already paid'))).toBeVisible();
  await app.check('revert refused: deposit already paid');
  const gig = (await app.readDb()).events.find((e) => e.title === SEED.wedding)!;
  expect(gig.status).toBe('confirmed');
});

test('a gig written from scratch has no "Revert to quote"; one that came from a quote does @smoke', async ({ app }) => {
  await openEvent(app, SEED.gigToday);
  await expect.poll(() => eventOptionRows(app)).toContain('delete');
  expect(await eventOptionRows(app)).not.toContain('revert');
  await app.page.reload();
  await openEvent(app, SEED.wedding);
  await expect.poll(() => eventOptionRows(app)).toContain('revert');
});
