import type { Locator } from '@playwright/test';
import { test, expect, DB_KEY, DEMO_USER_ID, type App } from '../fixtures';
import { escapeRe, eventDetail, openCreate, openEvent, pickGigDate, pickQuoteDate } from '../support/flows';
import { openHub } from '../support/hub';
import { cutText, largeText } from '../support/largeText';

/**
 * Dec 22, the real-use trial from a clean start: a new band in New York was in euros
 * (nothing said its currency, and the column's default is EUR), and its first gig, with no
 * money typed, was saved with a fee of 250 that Home counted as revenue.
 *
 * A new band has the currency of where the device is, shown on the form that makes it and
 * changed in one tap; a gig has a fee only when someone typed it or set the band's rates.
 */
type Row = Record<string, any>;
const BAND = 'Nina Ortiz Live';

/** Save draft is in the quote's header; on the Duo as a laptop the preview is over it, and closing the quote asks. */
async function saveDraft(app: App, wizard: Locator) {
  if (test.info().project.name !== 'duo-laptop') {
    await wizard.getByRole('button', { name: app.t('Save draft'), exact: true }).filter({ visible: true }).last().click();
    return;
  }
  await app.page.getByRole('button', { name: app.t('Close quote wizard') }).filter({ visible: true }).last().click();
  await app.page.getByRole('button', { name: app.t('Save draft'), exact: true }).filter({ visible: true }).last().click();
}

/** Signed in, as right after "Create account": no band, nothing cached. */
async function asNewAccount(app: App) {
  await app.page.addInitScript(
    ({ k, me }) => {
      if (sessionStorage.getItem('bw-e2e-new')) return;
      sessionStorage.setItem('bw-e2e-new', '1');
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      d.band_members = (d.band_members || []).filter((m: { user_id: string }) => m.user_id !== me);
      d.demo_deputy_gigs = [];
      d.band_deputies = (d.band_deputies || []).filter((x: { user_id?: string }) => x.user_id !== me);
      d.notifications = (d.notifications || []).filter((n: { user_id?: string }) => n.user_id !== me);
      d.events = [];
      d.event_members = [];
      for (const p of d.profiles || []) if (p.id === me) Object.assign(p, { role: 'member', user_mode: null, full_name: 'Nina Ortiz' });
      localStorage.setItem(k, JSON.stringify(d));
      for (const key of Object.keys(localStorage)) if (key.startsWith('bw:')) localStorage.removeItem(key);
      indexedDB.deleteDatabase('bandwith_offline_db');
    },
    { k: DB_KEY, me: DEMO_USER_ID },
  );
  await app.page.reload();
}

const heading = (app: App, source: string) => app.page.getByRole('heading', { name: new RegExp(escapeRe(app.t(source)), 'i') }).first();
const button = (app: App, source: string) => app.page.getByRole('button', { name: app.t(source), exact: true }).filter({ visible: true }).last();
const picker = (app: App) => app.page.getByTestId('band-currency').filter({ visible: true }).last();
const choice = (app: App, code: string) => picker(app).locator(`input[value="${code}"]`);
const shot = (app: App, name: string) => app.page.screenshot({ path: `e2e/.results/shots/${name}-${test.info().project.name}.png` });
const band = async (app: App) => ((await app.readDb()).bands as Row[]).find((b) => b.name === BAND)!;

async function toNameYourBand(app: App) {
  await asNewAccount(app);
  await expect(heading(app, 'What brings you here?')).toBeVisible({ timeout: 30_000 });
  await app.page.getByRole('radio', { name: new RegExp(escapeRe(app.t('Manage my band'))) }).click();
  await button(app, 'Continue').click();
  await expect(heading(app, 'Name your band')).toBeVisible();
  await app.settle();
}

/** From "Tell us about you" to Home. */
async function finishOnboarding(app: App) {
  await button(app, 'Vocals').click();
  await button(app, 'Continue').click();
  await expect(heading(app, 'Invite your bandmates')).toBeVisible();
  await button(app, 'Skip for now').click();
  await expect(heading(app, 'Build your repertoire')).toBeVisible();
  await button(app, 'Skip for now').click();
  await button(app, 'Go to Home').click();
  await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await app.settle();
}

/** The choices are 44 px targets, and one is said to be picked by more than its color. */
async function pickerIsUsable(app: App) {
  await picker(app).scrollIntoViewIfNeeded();
  for (const label of await picker(app).locator('label').all()) {
    const box = (await label.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(43.5);
    expect(box.width).toBeGreaterThanOrEqual(43.5);
  }
  await expect(picker(app).locator('label svg')).toHaveCount(1);
}

test.describe('a new band in New York', () => {
  test.use({ timezoneId: 'America/New_York' });

  test('@smoke is in dollars, and its first gig with no money typed has no fee', async ({ app }) => {
    test.slow();
    await toNameYourBand(app);
    await expect(choice(app, 'USD')).toBeChecked();
    await pickerIsUsable(app);
    await shot(app, 'm1-name-your-band');
    await app.page.getByPlaceholder('The Groovemasters').fill(BAND);
    await button(app, 'Continue').click();
    await expect(heading(app, 'Tell us about you')).toBeVisible({ timeout: 15_000 });
    expect(await band(app)).toMatchObject({ pricing_currency: 'USD', pricing_settings: { currency: 'USD' } });

    await finishOnboarding(app);

    await openCreate(app, 'New gig');
    await pickGigDate(app);
    // The tablet and desktop composer has every step on one screen; the wizard one after the other.
    for (let i = 0; i < 4 && !(await button(app, 'Create gig').isVisible().catch(() => false)); i++) {
      await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Next'))}`) }).filter({ visible: true }).last().click();
      await app.settle();
      await shot(app, `m2-gig-step-${i + 2}`);
    }
    await expect(app.page.getByText(/[$€]\s?250/).filter({ visible: true })).toHaveCount(0);
    await button(app, 'Create gig').click();
    const id = (await band(app)).id;
    const gigs = async () => ((await app.readDb()).events as Row[]).filter((e) => e.band_id === id);
    await expect.poll(async () => (await gigs()).length, { timeout: 15_000 }).toBe(1);
    const [gig] = await gigs();
    expect(Number(gig.fee ?? 0), 'nobody typed a fee').toBe(0);
    expect(gig.currency).toBe('USD');
    expect(((await app.readDb()).event_members as Row[]).filter((m) => m.event_id === gig.id).map((m) => Number(m.fee ?? 0))).toEqual([0]);

    await app.page.goto('/');
    await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
    await app.settle();
    await expect(app.page.getByText(/€|\b250\b/).filter({ visible: true })).toHaveCount(0);
    await shot(app, 'm3-home');
  });

  test('back to "Name your band" with another currency: the same band, in that one', async ({ app }) => {
    test.skip(test.info().project.name !== 'phone-portrait', 'one size is enough');
    await toNameYourBand(app);
    await app.page.getByPlaceholder('The Groovemasters').fill(BAND);
    await button(app, 'Continue').click();
    await expect(heading(app, 'Tell us about you')).toBeVisible({ timeout: 15_000 });
    await button(app, 'Back').click();
    await expect(heading(app, 'Name your band')).toBeVisible();
    await app.settle();
    // By keyboard, as a radio group.
    await choice(app, 'USD').focus();
    await app.page.keyboard.press('ArrowRight');
    await expect(choice(app, 'GBP')).toBeChecked();
    await button(app, 'Continue').click();
    await expect(heading(app, 'Tell us about you')).toBeVisible({ timeout: 15_000 });
    expect(await band(app)).toMatchObject({ pricing_currency: 'GBP', pricing_settings: { currency: 'GBP' } });
    expect(((await app.readDb()).bands as Row[]).filter((b) => b.name === BAND)).toHaveLength(1);
  });
});

/** Everything on the screen that says money says dollars, and nothing says the app's own $250. */
async function onlyDollars(app: App, where: string) {
  await app.settle();
  // The big dotted numbers are drawings: their words are in the label.
  const words = await app.page.evaluate(() =>
    [document.body.innerText, ...[...document.querySelectorAll<HTMLElement>('[aria-label]')].filter((el) => el.getClientRects().length > 0).map((el) => el.getAttribute('aria-label'))].join('\n'),
  );
  expect(words.match(/[^\n]*(€|£|\bEUR\b|\bGBP\b|\bCHF\b)[^\n]*/g) ?? [], `another currency on ${where}`).toEqual([]);
  expect(words.match(/[^\n]*[$]\s?250\b[^\n]*/g) ?? [], `a rate nobody set on ${where}`).toEqual([]);
}
const seen = (app: App, words: string | RegExp) => app.page.getByText(words).filter({ visible: true }).first();
const GIG = 'Hudson Room Night';
const NINA = '180';
const MARTA = '220';

test.describe('one new band in New York, on every page', () => {
  test.use({ timezoneId: 'America/New_York' });

  test('@smoke @desktop New gig, the gig, Home, a quote, a contract, payouts and a member say the same money', async ({ app }) => {
    test.setTimeout(300_000);
    await toNameYourBand(app);
    await app.page.getByPlaceholder('The Groovemasters').fill(BAND);
    await button(app, 'Continue').click();
    await expect(heading(app, 'Tell us about you')).toBeVisible({ timeout: 15_000 });
    await finishOnboarding(app);
    // Marta has joined, with no fee of her own.
    await app.editDb((db, { me }) => {
      const id = (db.bands as Row[]).find((b) => b.name === BAND)!.id;
      const marta = (db.profiles as Row[]).find((p) => p.full_name === 'Marta C.')!;
      const mine = (db.band_members as Row[]).find((m) => m.band_id === id && m.user_id === me)!;
      (db.band_members as Row[]).push({ ...mine, id: '10007777-0000-4000-8000-000000000777', user_id: marta.id, role: 'member', instrument: 'bass', default_fee: null });
    });

    await test.step('New gig: only what is typed', async () => {
      await openCreate(app, 'New gig');
      await app.page.getByRole('textbox', { name: app.t('Event title'), exact: true }).filter({ visible: true }).last().fill(GIG);
      await pickGigDate(app);
      const fee = (name: RegExp) => app.page.getByRole('spinbutton', { name }).filter({ visible: true }).last();
      for (let i = 0; i < 4 && !(await fee(/Nina/).isVisible().catch(() => false)); i++) {
        const customize = button(app, 'Customize');
        if (await customize.isVisible().catch(() => false)) await customize.click();
        else await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Next'))}`) }).filter({ visible: true }).last().click();
        await app.settle();
      }
      await expect(fee(/Nina/)).toHaveValue('');
      await expect(fee(/Marta/)).toHaveValue('');
      await expect(app.page.getByTestId('no-fees-yet').filter({ visible: true })).toHaveCount(1);
      await app.page.getByTestId('no-fees-yet').filter({ visible: true }).scrollIntoViewIfNeeded();
      await shot(app, 'm6-no-fees-yet');
      await fee(/Nina/).fill(NINA);
      await fee(/Marta/).fill(MARTA);
      await expect(app.page.getByTestId('no-fees-yet').filter({ visible: true })).toHaveCount(0);
      await onlyDollars(app, 'New gig');
      for (let i = 0; i < 4 && !(await button(app, 'Create gig').isVisible().catch(() => false)); i++) {
        await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Next'))}`) }).filter({ visible: true }).last().click();
        await app.settle();
      }
      await expect(seen(app, /[$]400\b/)).toBeVisible();
      await onlyDollars(app, 'New gig, last step');
      await button(app, 'Create gig').click();
      await expect.poll(async () => ((await app.readDb()).events as Row[]).find((e) => e.title === GIG)?.fee, { timeout: 15_000 }).toBeTruthy();
      // Closed by itself: leaving while it is still saving keeps a draft, on purpose.
      await expect(app.page.locator('[data-wizard-type]').filter({ visible: true })).toHaveCount(0, { timeout: 15_000 });
      // The draft goes with it, once the gig is saved.
      const drafts = () => app.page.evaluate(() => (JSON.parse(localStorage.getItem('bw-event-drafts-v1') || '[]') as unknown[]).length);
      await expect.poll(drafts, { timeout: 15_000 }).toBe(0);
    });
    const gig = ((await app.readDb()).events as Row[]).find((e) => e.title === GIG)!;
    expect([Number(gig.fee), gig.currency]).toEqual([400, 'USD']);

    await test.step('Home counts it, once', async () => {
      await app.page.goto('/');
      await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
      await expect(app.page.getByText(app.t('Drafts'), { exact: true }).filter({ visible: true })).toHaveCount(0);
      await onlyDollars(app, 'Home');
      await shot(app, 'm7-home');
    });

    await test.step('the gig page', async () => {
      await openEvent(app, GIG);
      const fee = eventDetail(app).getByText(/[$]400\b/).first();
      await fee.scrollIntoViewIfNeeded();
      await expect(fee).toBeVisible();
      await onlyDollars(app, 'the gig page');
      await shot(app, 'm8-gig');
      await app.page.goto('/');
      await app.settle();
    });

    await test.step('a quote: dollars, and no tax nobody set', async () => {
      await openCreate(app, 'New quote');
      const wizard = app.page.locator('[data-wizard-type=quote]').filter({ visible: true }).last();
      await wizard.getByPlaceholder(app.t('Client full name')).fill('Maya Chen');
      if (!(await wizard.getByRole('button', { name: app.t('Pick a date') }).first().isVisible().catch(() => false))) {
        await wizard.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Next'))}`) }).filter({ visible: true }).last().click();
        await app.settle();
      }
      await pickQuoteDate(app);
      await saveDraft(app, wizard);
      const mine = async () => ((await app.readDb()).quotes as Row[]).find((q) => q.client_name === 'Maya Chen');
      await expect.poll(async () => !!(await mine()), { timeout: 15_000 }).toBe(true);
      const quote = (await mine())!;
      expect([quote.currency, Number(quote.vat_rate ?? 0)]).toEqual(['USD', 0]);
      // The client took it, at $1,200, and it became the gig.
      await app.editDb((db) => {
        const q = (db.quotes as Row[]).find((x) => x.client_name === 'Maya Chen')!;
        const e = (db.events as Row[]).find((x) => x.title === GIG)!;
        Object.assign(q, { status: 'accepted', event_name: GIG, event_date: e.event_date, base_fee: 1200, subtotal: 1200, sound_fee: 0, travel_fee: 0, total: 1200, deposit_amount: 360, client_email: 'maya@example.com', converted_to_event_id: e.id, venue_name: 'Hudson Room' });
        Object.assign(e, { fee: 1200, client_name: 'Maya Chen', client_email: 'maya@example.com', quote_id: q.id, venue_name: 'Hudson Room' });
      });
      await app.page.evaluate((id) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'quotes', quoteId: id } })), String(quote.id));
      await expect(seen(app, /[$]1,200\b/)).toBeVisible({ timeout: 15_000 });
      await expect(app.page.getByText(/21\s?%|sales tax/i).filter({ visible: true }), 'no tax line at 0%').toHaveCount(0);
      await onlyDollars(app, 'the quote');
      await shot(app, 'm9-quote');
    });

    await test.step('a contract from it', async () => {
      await button(app, 'Prepare contract').click();
      await expect(app.page.getByTestId('from-quote').filter({ visible: true }).last()).toContainText('$1,200', { timeout: 15_000 });
      await app.page.getByTestId('from-quote').filter({ visible: true }).last().scrollIntoViewIfNeeded();
      await onlyDollars(app, 'the contract');
      await shot(app, 'm10-contract');
    });

    await test.step('payouts, once it has been played', async () => {
      await app.editDb((db) => {
        const e = (db.events as Row[]).find((x) => x.title === GIG)!;
        e.event_date = new Date(new Date(`${gig.event_date}T12:00:00Z`).getTime() - 40 * 86_400_000).toISOString().slice(0, 10);
        for (const m of db.event_members as Row[]) if (m.event_id === e.id) m.status = 'confirmed';
      });
      await app.page.getByRole('button', { name: new RegExp(`^(${app.t('View Analytics')}|${app.t('Analytics')})$`, 'i') }).filter({ visible: true }).first().click();
      const due = app.page.getByRole('region', { name: app.t('Payouts due · {title}', { title: GIG }) }).filter({ visible: true }).first();
      await due.scrollIntoViewIfNeeded();
      await expect(due).toContainText(`$${MARTA}`);
      await onlyDollars(app, 'payouts');
      await shot(app, 'm11-payouts');
    });

    await test.step('a member sees only their own fee, in dollars', async () => {
      await app.editDb((db) => {
        for (const e of db.events as Row[]) if (e.title === GIG) e.event_date = gig.event_date;
      });
      await app.setRole('member');
      await openEvent(app, GIG);
      const own = eventDetail(app).getByLabel(new RegExp(`[$]${NINA}\\b`)).first();
      await own.scrollIntoViewIfNeeded();
      await expect(own).toBeVisible();
      for (const others of [app.page.getByText(/[$](1,200|220)\b/), app.page.getByLabel(/[$](1,200|220)\b/)]) await expect(others.filter({ visible: true })).toHaveCount(0);
      await onlyDollars(app, 'the member’s gig page');
      await shot(app, 'm12-member');
    });
  });
});

test('@smoke @desktop the sales tax is chosen inside the quote, and a saved quote keeps its own', async ({ app }) => {
  test.slow();
  await openCreate(app, 'New quote');
  const wizard = app.page.locator('[data-wizard-type=quote]').filter({ visible: true }).last();
  await wizard.getByPlaceholder(app.t('Client full name')).fill('Maya Chen');
  const next = () => wizard.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Next'))}`) }).filter({ visible: true }).last();
  if (!(await wizard.getByRole('button', { name: app.t('Pick a date') }).first().isVisible().catch(() => false))) await next().click();
  await app.settle();
  await pickQuoteDate(app);
  const rate = app.page.getByRole('spinbutton', { name: app.t('Sales tax rate') }).filter({ visible: true }).last();
  // On the last step the row with the tax is there (open on a phone); on a tablet, one tap from the quote.
  const terms = wizard.getByRole('button', { name: new RegExp(`${escapeRe(app.t('Billing, discounts, sales tax & deposit'))}|${escapeRe(app.t('Edit billing & terms'))}`) }).filter({ visible: true }).first();
  for (let i = 0; i < 4 && !(await terms.isVisible().catch(() => false)); i++) {
    await next().click();
    await app.settle();
  }
  if (!(await rate.isVisible().catch(() => false))) await terms.click();
  await app.settle();
  await expect(rate).toBeVisible();
  await rate.fill('8.875');
  await rate.blur();
  await app.check('the tax, inside the quote');
  await shot(app, 'm13-tax-in-quote');
  if (await button(app, 'Done').isVisible().catch(() => false)) await button(app, 'Done').click();
  await saveDraft(app, wizard);
  const mine = async () => ((await app.readDb()).quotes as Row[]).find((q) => q.client_name === 'Maya Chen');
  await expect.poll(async () => Number((await mine())?.vat_rate ?? -1), { timeout: 15_000 }).toBe(8.875);

  // The band's own rate changes: the saved quote doesn't.
  await app.editDb((db) => {
    for (const b of db.bands as Row[]) b.pricing_settings = { ...(b.pricing_settings as Row), default_vat_rate: 5 };
  });
  await app.page.evaluate((id) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'quotes', quoteId: id } })), String((await mine())!.id));
  await expect(seen(app, /8[.]875\s?%/)).toBeVisible({ timeout: 15_000 });
  await button(app, 'Edit quote').click();
  await expect(wizard).toBeVisible();
  await app.settle();
  await wizard.getByLabel(app.t('Event title')).filter({ visible: true }).first().fill('Chen wedding');
  await wizard.getByRole('button', { name: app.t('Save'), exact: true }).filter({ visible: true }).last().click();
  await expect.poll(async () => (await mine())?.event_name, { timeout: 15_000 }).toBe('Chen wedding');
  expect(Number((await mine())!.vat_rate)).toBe(8.875);
});

test.describe('another band, made in London', () => {
  test.use({ timezoneId: 'Europe/London' });

  test('@smoke starts in pounds, and one tap makes it euros', async ({ app }) => {
    await openHub(app);
    const entry = app.page.locator('.bw-pane-hub').getByRole('button', { name: new RegExp(`${escapeRe(app.t('New band'))}$`) }).filter({ visible: true }).first();
    await entry.scrollIntoViewIfNeeded();
    await entry.click();
    const name = app.page.getByLabel(app.t('Band name')).filter({ visible: true }).last();
    await expect(name).toBeVisible();
    await app.settle();
    await name.fill(BAND);
    await expect(choice(app, 'GBP')).toBeChecked();
    await pickerIsUsable(app);
    await shot(app, 'm4-new-band');
    await picker(app).locator('label').filter({ hasText: 'EUR' }).click();
    await expect(choice(app, 'EUR')).toBeChecked();
    await button(app, 'Create band').click();
    await expect.poll(async () => (await band(app))?.pricing_currency, { timeout: 15_000 }).toBe('EUR');
  });
});

for (const lang of ['en', 'de'] as const) {
  test.describe(`the currency with the phone's text at 200% (${lang})`, () => {
    test.use({ lang, timezoneId: 'America/New_York' });
    test('@smoke every word is whole', async ({ app }) => {
      test.skip(!['phone-portrait', 'android', 'duo-closed'].includes(test.info().project.name), 'phones');
      await toNameYourBand(app);
      await largeText(app);
      await picker(app).scrollIntoViewIfNeeded();
      await app.settle();
      await shot(app, `m5-200-${lang}`);
      expect(await cutText(picker(app))).toEqual([]);
    });
  });
}
