import { test, expect, type App } from '../fixtures';
import { escapeRe, quoteMore, quotePage } from '../support/flows';
import { openHub } from '../support/hub';

/**
 * 12-20 feedback, quotes (block 6):
 * - #150: the cards show the gig's date and when the quote went out; the list has
 *   a search (client or event), the filters All · Sent · Accepted, and a button to
 *   create a quote when it is empty.
 * - #155: one rule for the quotes' value (open quotes: drafts and those out with the
 *   client, not expired) on Home's card and in the list, one total per currency.
 * - #123: a price-list service keeps its name, with its description under it.
 * - #126: Duplicate opens the copy at once, valid from today, waiting for its date.
 * - #137: Pricing › Sets & add-ons: tapping a service changes everything, its description too.
 *
 * Demo quotes (src/lib/demo/seed.ts): 40th birthday party (draft, $1,900), Spring gala
 * (discussing, $4,700), Hudson Valley Wedding (accepted, $3,200). The spec adds one quote
 * in euros (sent, €1,000), as e2e/support/abroad.ts does for a gig: the demo stays in dollars.
 */

const GALA = '10000385-0000-4000-8000-000000000901';
const LYON = 'e2e00000-0000-4000-8000-0000000a0155';

type Row = Record<string, unknown>;
const addQuoteInEuros = (db: Record<string, Row[]>) => {
  const gala = db.quotes.find((q) => q.id === GALA)!;
  db.quotes.push({
    ...gala, id: LYON, quote_number: 'Q-2026-0155', status: 'sent', client_name: 'Festival Lyon', client_company: null,
    client_email: 'booking@festival-lyon.example', event_name: 'Festival Lyon', venue_name: 'Riverside Stage', venue_city: 'Lyon',
    venue_country: 'France', currency: 'EUR', base_fee: 1000, sound_fee: 0, subtotal: 1000, net_amount: 1000, vat_amount: 0, total: 1000,
    converted_to_event_id: null,
  });
};

const list = (app: App) => app.page.locator('.bw-pane-hub').filter({ has: app.page.getByRole('heading', { name: app.t('Quotes'), exact: true }) }).last();
const quoteRow = (app: App, title: string) => list(app).getByRole('listitem').filter({ hasText: title }).first();

async function openQuotes(app: App) {
  await app.page.getByRole('button', { name: new RegExp(app.t('ACTIVE QUOTES'), 'i') }).first().click();
  await expect(app.page.getByRole('heading', { name: app.t('Quotes'), exact: true }).first()).toBeVisible();
  await app.settle();
}

async function openQuote(app: App, id: string) {
  await app.page.evaluate((q) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'quotes', quoteId: q } })), id);
  await expect(quotePage(app)).toBeVisible();
  await app.settle();
}

test('@smoke Quotes: one total per currency, gig dates, search and filters (#150, #155)', async ({ app }, testInfo) => {
  // Laptop pose: Home has no Quotes card to tap (the fold layout), as in create-wizards.spec.ts.
  test.skip(testInfo.project.name === 'duo-laptop', 'no Quotes card on the laptop-pose Home');
  await app.editDb((db) => addQuoteInEuros(db as Record<string, Row[]>));
  await openQuotes(app);

  // #155: draft + discussing in dollars; the accepted wedding is not in it, the euros apart.
  const usd = app.page.getByTestId('quotes-pipeline-USD').filter({ visible: true }).first();
  await expect(usd).toContainText(app.t('{count} open quotes', { count: 2 }));
  await expect(usd).toContainText('$6,600');
  const eur = app.page.getByTestId('quotes-pipeline-EUR').filter({ visible: true }).first();
  await expect(eur).toContainText(app.t('{count} open quote', { count: 1 }));
  await expect(eur).toContainText('€1,000');
  await app.check('Quotes: pipeline in dollars and in euros');

  // #150: the gig's date and when it was sent.
  await expect(quoteRow(app, 'Spring gala').getByTestId('quote-card-dates')).toContainText(/\w{3}\s*\d{1,2}/);
  // Once the client has written, that is what the row says; the one still waiting says when it was sent.
  await expect(quoteRow(app, 'Festival Lyon')).toContainText(/sent \w{3} \d{1,2}/);

  // Search and the filters come with the magnifying glass.
  await app.page.getByRole('button', { name: app.t('Search quotes') }).filter({ visible: true }).first().click();
  const search = app.page.getByRole('searchbox', { name: app.t('Search quotes') }).filter({ visible: true }).first();
  await search.fill('parker');
  await expect(list(app).getByText('Hudson Valley Wedding')).toBeVisible();
  await expect(list(app).getByText('Spring gala')).toHaveCount(0);
  await search.fill('');

  await app.page.getByRole('tab', { name: new RegExp(`^${escapeRe(app.t('Accepted'))}`) }).filter({ visible: true }).first().click();
  await expect(list(app).getByText('Hudson Valley Wedding')).toBeVisible();
  await expect(list(app).getByText('Spring gala')).toHaveCount(0);
  await app.page.getByRole('tab', { name: new RegExp(`^${escapeRe(app.t('Sent'))}`) }).filter({ visible: true }).first().click();
  await expect(list(app).getByText('Spring gala')).toBeVisible();
  await expect(list(app).getByText('Festival Lyon').first()).toBeVisible();
  await expect(list(app).getByText('Hudson Valley Wedding')).toHaveCount(0);
  await app.check('Quotes: Sent filter');
});

test('Home counts the same open quotes as the list (#155)', async ({ app }) => {
  await app.editDb((db) => addQuoteInEuros(db as Record<string, Row[]>));
  // Draft, discussing and the one in euros: the accepted wedding is settled. (A card where there is room,
  // the line of numbers on a phone: only there the word under the number is in the name too.)
  await expect(app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('ACTIVE QUOTES'))}: 3( ${escapeRe(app.t('Quotes'))})?$`, 'i') }).filter({ visible: true }).first()).toBeVisible();
  await openQuotes(app);
  const open = app.page.getByTestId('quotes-pipeline').filter({ visible: true }).first();
  await expect(open).toContainText(app.t('{count} open quotes', { count: 2 }));
  await expect(open).toContainText(app.t('{count} open quote', { count: 1 }));
});

test('an empty list has a button to create a quote (#150)', async ({ app }) => {
  await app.editDb((db) => {
    (db as Record<string, Row[]>).quotes.length = 0;
  });
  await openQuotes(app);
  // On two columns it is said on the right, with the button (bw/StartPage.tsx).
  const empty = app.page.getByTestId('quotes-empty').or(app.page.getByTestId('quotes-start')).filter({ visible: true }).first();
  await expect(empty).toContainText(app.t('No quotes yet'));
  await app.check('Quotes: empty list');
  await app.page.getByRole('button', { name: app.t('New quote'), exact: true }).filter({ visible: true }).last().click();
  await expect(app.page.locator('[data-wizard-type=quote]').filter({ visible: true }).last()).toBeVisible();
});

test('a price-list service keeps its name, with its description under it (#123)', async ({ app }) => {
  await app.editDb((db) => {
    const gala = (db as Record<string, Row[]>).quotes.find((q) => q.id === GALA)!;
    gala.custom_items = [{ id: 'srv-zone', name: 'Secondary audio zone', description: 'Two speakers, one mixer, setup', amount: 180, quantity: 1 }];
  });
  await openQuote(app, GALA);
  await app.page.getByTestId('quote-prices').getByRole('button').first().click();
  const line = app.page.getByText('SECONDARY AUDIO ZONE').filter({ visible: true }).first();
  await expect(line).toBeVisible();
  await expect(app.page.getByText('Two speakers, one mixer, setup').filter({ visible: true }).first()).toBeVisible();
  await line.scrollIntoViewIfNeeded();
  await app.check('Quote detail: a service and its description');
});

test('Duplicate opens the copy at once, valid from today, waiting for its date (#126)', async ({ app }) => {
  const before = (await app.readDb()).quotes.length;
  await openQuote(app, GALA);
  await quoteMore(app, 'Make a copy');
  await expect(app.page.locator('[data-wizard-type=quote]').filter({ visible: true }).last()).toBeVisible();
  await app.check('Duplicate: the copy in the editor');
  const db = await app.readDb();
  expect(db.quotes.length).toBe(before + 1);
  const copy = db.quotes.find((q) => q.event_name === app.t('{name} (copy)', { name: 'Spring gala' }))!;
  expect(copy).toBeTruthy();
  expect(copy.status).toBe('draft');
  expect(copy.event_date ?? null).toBeNull();
  const today = await app.page.evaluate(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  expect(String(copy.valid_until) > today).toBe(true);
});

test('beside the list: + over a copy not saved yet asks before the copy goes @smoke @desktop', async ({ app }) => {
  test.skip(!['ipad-landscape', 'desktop', 'duo-book'].includes(test.info().project.name), 'the list beside the quote');
  const { page } = app;
  const seen = (name: string) => page.getByRole('button', { name: app.t(name), exact: true }).filter({ visible: true }).last();
  const wizard = page.locator('[data-wizard-type=quote]').filter({ visible: true }).last();
  const quotes = async () => (await app.readDb()).quotes.length;
  await openQuote(app, GALA);
  const before = await quotes();
  await quoteMore(app, 'Make a copy');
  await expect(wizard).toBeVisible();
  await app.settle();
  await seen('New quote').click();
  await expect(page.getByText(app.t('Start a new quote?')).filter({ visible: true })).toBeVisible();
  await seen('Keep editing').click();
  await expect(wizard).toBeVisible();
  expect(await quotes()).toBe(before + 1);
  await seen('New quote').click();
  await seen('Discard').click();
  await expect.poll(quotes).toBe(before);
  await expect(wizard).toBeVisible();
});

test('Pricing › Sets & add-ons: a service opens whole, description included (#137)', async ({ app }) => {
  await app.editDb((db) => {
    const band = (db as Record<string, Row[]>).bands[0] as { pricing_settings: Row };
    band.pricing_settings = {
      ...band.pricing_settings,
      custom_services: [{ id: 'srv-cocktail', name: 'Cocktail set', description: '45 min, acoustic', category: 'performance', price: 300, unit: 'flat', is_active: true }],
    };
  });
  await openHub(app);
  await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Prices & quotes'))}`, 'i') }).first().click();
  await expect(app.page.getByRole('button', { name: app.t('Close pricing') }).first()).toBeVisible();
  await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Sets & add-ons'))}`) }).filter({ visible: true }).first().click();
  await app.page.getByTestId('pricing-service-open').filter({ hasText: 'Cocktail set' }).first().click();

  const sheet = app.page.getByRole('dialog', { name: app.t('Edit service') });
  await expect(sheet).toBeVisible();
  await app.check('Pricing: edit a service');
  await sheet.getByLabel(app.t('Description')).fill('60 min, acoustic duo');
  await sheet.getByRole('button', { name: app.t('Save'), exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(app.page.getByTestId('pricing-service-open').filter({ hasText: '60 min, acoustic duo' }).first()).toBeVisible();
  await expect
    .poll(async () => {
      const band = (await app.readDb()).bands[0] as { pricing_settings: { custom_services?: Row[] } };
      return band.pricing_settings.custom_services?.[0]?.description;
    })
    .toBe('60 min, acoustic duo');
});
