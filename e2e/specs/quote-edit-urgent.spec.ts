import type { Locator } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { escapeRe, openCreate, openRow, pickQuoteDate, quoteMore, quotePage } from '../support/flows';

/**
 * Urgent quote fixes (12-20): editing a saved quote never writes one quote's
 * fields onto another, never adds the same musician twice, and never moves a
 * price or the "valid until" date the user did not change.
 *
 * Demo quotes (src/lib/demo/seed.ts): Q-2026-0012 Rachel Kim, 40th birthday
 * party (draft); Q-2026-0013 Northwind Conferences, Spring gala (sent, base
 * fee $3,800 plus a separate sound fee of $900 = $4,700, saved before quotes
 * kept a production type, valid until 14 days from today).
 */

const BIRTHDAY = '10000384-0000-4000-8000-000000000900';
const GALA = '10000385-0000-4000-8000-000000000901';
const MEMBERS = {
  leo: '10000001-0000-4000-8000-000000000001',
  marta: '10000002-0000-4000-8000-000000000002',
  jonah: '10000003-0000-4000-8000-000000000003',
  lena: '10000004-0000-4000-8000-000000000004',
};

const wizard = (app: App) => app.page.locator('[data-wizard-type=quote]').filter({ visible: true }).last();
const quoteRow = async (app: App, id: string) => (await app.readDb()).quotes.find((q) => q.id === id)!;

/** What a notification about a quote does (AuthenticatedApp's push-navigate). */
async function notifyQuote(app: App, quoteId: string) {
  await app.page.evaluate((id) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'quotes', quoteId: id } })), quoteId);
}

async function openQuote(app: App, quoteId: string) {
  await notifyQuote(app, quoteId);
  await expect(quotePage(app)).toBeVisible();
  await app.settle();
}

async function editQuote(app: App, quoteId: string) {
  await openQuote(app, quoteId);
  await quoteMore(app, 'Edit quote');
  await expect(wizard(app)).toBeVisible();
  await app.settle();
}

/** The title, under its row (an edit is the page of a new quote, 2.0). */
async function titleField(app: App) {
  await openSection(app, 'Kind of event and details');
  return wizard(app).getByLabel(app.t('Event title')).filter({ visible: true }).first();
}
/** The rows "Client" and "Client email" (2.0). */
const client = (app: App, row: 'Client' | 'Client email') => wizard(app).getByLabel(app.t(row), { exact: true }).filter({ visible: true }).first();
const retitle = async (app: App, title: string) => (await titleField(app)).fill(title);

/** Out of the send sheet without sending: its bottom button is Send (2.0), so the way out is Close, on the Duo in the side rail. */
const leaveSend = (app: App, sheet: Locator) => {
  const close = { name: app.t('Close'), exact: true };
  return sheet.getByRole('button', close).or(app.page.locator('.bw-duo-rail').getByRole('button', close)).filter({ visible: true }).first().click();
};

/** Save. `sent`: the client already has the quote, so the sheet to send the update comes next. */
async function save(app: App, opts: { sent?: boolean; keepExpired?: boolean } = {}) {
  await wizard(app).getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Save'))}$`) }).last().click();
  if (opts.keepExpired) {
    // Review #1: an expired quote the client has: the app offers to renew it first.
    const renew = app.page.getByRole('dialog', { name: app.t('Renew this quote?') });
    await expect(renew).toBeVisible();
    await renew.getByRole('button', { name: app.t('Keep the old date') }).click();
  }
  await expect(wizard(app)).toBeHidden();
  if (opts.sent) {
    const pdf = app.page.getByRole('dialog', { name: app.t('Quote PDF ready') });
    await expect(pdf).toBeVisible();
    await app.settle();
    await leaveSend(app, pdf);
    await expect(pdf).toBeHidden();
  }
  await app.settle();
}

async function openSection(app: App, name: string) {
  const head = wizard(app).getByRole('button', { name: new RegExp(`^${escapeRe(app.t(name))}`) }).first();
  if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click();
  await app.settle();
}

/** The element is whole inside the viewport (nothing below the screen's edge). */
async function expectOnScreen(app: App, el: ReturnType<App['page']['locator']>) {
  const box = await el.boundingBox();
  const vp = app.page.viewportSize()!;
  expect(box, 'on screen').not.toBeNull();
  expect(box!.y, 'top inside the screen').toBeGreaterThanOrEqual(0);
  expect(box!.x, 'left inside the screen').toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height, `bottom inside the screen (${vp.height})`).toBeLessThanOrEqual(vp.height);
  expect(box!.x + box!.width, `right inside the screen (${vp.width})`).toBeLessThanOrEqual(vp.width);
}

/** A local calendar date `days` from today, as the seed writes it. */
const dayFromToday = (app: App, days: number) =>
  app.page.evaluate((n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, days);

test.describe('293: a notification about another quote while one is being edited', () => {
  test('the app asks first; Keep editing stays on the open quote, Discard opens the other one with its own data @smoke', async ({ app }) => {
    await editQuote(app, GALA);
    await retitle(app, 'My edited title');
    // The client too: nothing typed on this quote may reach the other one.
    await client(app, 'Client').fill('Someone Else');
    await client(app, 'Client email').fill('someone@example.com');

    await notifyQuote(app, BIRTHDAY);
    // One question for every way out of a form (b2 leave guard): an edited quote's changes can be saved here too.
    const ask = app.page.getByRole('dialog', { name: app.t('Save your changes?') });
    await expect(ask).toBeVisible();
    await app.settle();
    // Never a second question on top of it.
    await expect(app.page.getByRole('dialog', { name: app.t('Open another quote?') })).toHaveCount(0);
    await expectOnScreen(app, ask.getByRole('button', { name: app.t('Save'), exact: true }));
    // The other answers on screen, whole, on every device and pose (the sheet settled).
    await expectOnScreen(app, ask.getByRole('button', { name: app.t('Keep editing') }).last());
    await expectOnScreen(app, ask.getByRole('button', { name: app.t('Discard') }));
    await app.page.screenshot({ path: test.info().outputPath('ask.png') });
    await ask.getByRole('button', { name: app.t('Keep editing') }).last().click();
    await expect(ask).toBeHidden();
    // Still the gala, with what was typed.
    await expect(await titleField(app)).toHaveValue('My edited title');
    await expect(client(app, 'Client')).toHaveValue('Someone Else');
    await expect(wizard(app)).toContainText(/Q-\d{4}-0013/);

    await notifyQuote(app, BIRTHDAY);
    await expect(ask).toBeVisible();
    await ask.getByRole('button', { name: app.t('Discard') }).click();
    await expect(wizard(app)).toBeHidden();
    // The birthday quote opens, and its editor holds the birthday quote.
    await quoteMore(app, 'Edit quote');
    await expect(wizard(app)).toBeVisible();
    await expect(wizard(app)).toContainText(/Q-\d{4}-0012/);
    await expect(client(app, 'Client')).toHaveValue('Rachel Kim');
    await expect(client(app, 'Client email')).toHaveValue('rachel.kim@example.com');
    await expect(await titleField(app)).toHaveValue('40th birthday party');
    await save(app);

    const birthday = await quoteRow(app, BIRTHDAY);
    expect([birthday.client_name, birthday.client_email, birthday.event_name, birthday.base_fee]).toEqual(['Rachel Kim', 'rachel.kim@example.com', '40th birthday party', 1600]);
    const gala = await quoteRow(app, GALA);
    expect([gala.client_name, gala.client_email, gala.event_name, gala.base_fee]).toEqual(['Northwind Conferences', 'ops@northwind.example', 'Spring gala', 3800]);
    // Reopened, each quote shows its own data. (The test ends on a quote, not on
    // the list: on the Duo laptop pose the bare list already puts a row on the fold.)
    await openQuote(app, GALA);
    await expect(app.page.getByText('Spring gala').filter({ visible: true }).first()).toBeVisible();
  });
});

test.describe('293, review: every way to another quote goes through the same question', () => {
  test('Save in the question saves the open quote, then the other one opens with its own data', async ({ app }) => {
    // The birthday is a draft: nothing to send to a client after the save.
    await editQuote(app, BIRTHDAY);
    await retitle(app, 'My edited title');
    await notifyQuote(app, GALA);
    const ask = app.page.getByRole('dialog', { name: app.t('Save your changes?') });
    await ask.getByRole('button', { name: app.t('Save'), exact: true }).click();
    await expect(wizard(app)).toBeHidden();
    await expect(app.page.getByText(/Q-\d{4}-0013/).filter({ visible: true }).first()).toBeVisible();
    const birthday = await quoteRow(app, BIRTHDAY);
    expect([birthday.client_name, birthday.event_name, birthday.base_fee]).toEqual(['Rachel Kim', 'My edited title', 1600]);
    const gala = await quoteRow(app, GALA);
    expect([gala.client_name, gala.event_name, gala.base_fee]).toEqual(['Northwind Conferences', 'Spring gala', 3800]);
  });

  test('a notification about the quote already open: Keep editing leaves the editor as it is @smoke', async ({ app }) => {
    await editQuote(app, GALA);
    await retitle(app, 'My edited title');
    await notifyQuote(app, GALA);
    const ask = app.page.getByRole('dialog', { name: app.t('Save your changes?') });
    await expect(ask).toBeVisible();
    await app.settle();
    await ask.getByRole('button', { name: app.t('Keep editing') }).last().click();
    await expect(ask).toBeHidden();
    await expect(app.page.getByRole('dialog', { name: app.t('Open another quote?') })).toHaveCount(0);
    await expect(await titleField(app)).toHaveValue('My edited title');
    await expect(wizard(app)).toContainText(/Q-\d{4}-0013/);
  });

  test('two panes: a tap on another quote in the list asks first @smoke', async ({ app }, testInfo) => {
    test.skip(!['ipad-landscape', 'duo-book'].includes(testInfo.project.name), 'the list beside the editor: iPad landscape, Duo book');
    await editQuote(app, GALA);
    await retitle(app, 'My edited title');
    // The list stays beside the editor: its birthday row.
    await app.page.locator('.bw-pane-hub').last().getByRole('button', { name: /40th birthday party.*Rachel Kim/ }).first().click();
    const ask = app.page.getByRole('dialog', { name: app.t('Open another quote?') });
    await expect(ask).toBeVisible();
    await app.settle();
    await expectOnScreen(app, ask.getByRole('button', { name: app.t('Keep editing') }).last());
    await expectOnScreen(app, ask.getByRole('button', { name: app.t('Discard') }));
    await app.page.screenshot({ path: testInfo.outputPath('ask-list.png') });
    await ask.getByRole('button', { name: app.t('Keep editing') }).last().click();
    await expect(await titleField(app)).toHaveValue('My edited title');
    await expect(wizard(app)).toContainText(/Q-\d{4}-0013/);
    // The open quote's own row: nothing to ask, the editor stays.
    await app.page.locator('.bw-pane-hub').last().getByRole('button', { name: /Spring gala.*Northwind Conferences/ }).first().click();
    await app.settle();
    await expect(ask).toBeHidden();
    await expect(await titleField(app)).toHaveValue('My edited title');
  });
});

test.describe('294: a reopened quote shows its lineup ticked', () => {
  test('people in the quote are ticked, a tap removes, nobody is saved twice', async ({ app }) => {
    await app.editDb((db) => {
      const row = (user_id: string, name: string, instrument: string) => ({
        id: `qm-${user_id.slice(-3)}`, quote_id: BIRTHDAY, user_id, name, instrument, fee: 250, is_external: false, is_available: true, created_at: '2026-11-01T10:00:00.000Z',
      });
      db.quote_musicians = [
        row(MEMBERS.leo, 'Leo M.', 'Vocals'),
        row(MEMBERS.marta, 'Marta C.', 'Drums'),
        row(MEMBERS.jonah, 'Jonah R.', 'Bass'),
        row(MEMBERS.lena, 'Lena P.', 'Keys'),
      ];
    });
    await editQuote(app, BIRTHDAY);
    await openSection(app, 'Lineup');
    await wizard(app).getByRole('button', { name: app.t('Customize') }).click();
    await app.settle();

    const box = (name: RegExp) => wizard(app).getByRole('checkbox', { name });
    await expect(wizard(app).getByText(app.t('{count} of {total} selected', { count: 4, total: 5 }))).toBeVisible();
    for (const name of [/Leo M\./, /Marta C\./, /Jonah R\./, /Lena P\./]) await expect(box(name)).toHaveAttribute('aria-checked', 'true');
    await expect(box(/Sam O\./)).toHaveAttribute('aria-checked', 'false');

    // Marta is in the quote: a tap takes her out, a second tap puts her back once.
    await box(/Marta C\./).click();
    await expect(box(/Marta C\./)).toHaveAttribute('aria-checked', 'false');
    await expect(wizard(app).getByText(app.t('{count} of {total} selected', { count: 3, total: 5 }))).toBeVisible();
    await box(/Marta C\./).click();
    await expect(box(/Marta C\./)).toHaveAttribute('aria-checked', 'true');
    await expect(wizard(app).getByText(app.t('{count} of {total} selected', { count: 4, total: 5 }))).toBeVisible();
    await box(/Sam O\./).click();
    await expect(wizard(app).getByText(app.t('{count} of {total} selected', { count: 5, total: 5 }))).toBeVisible();
    await save(app);

    const saved = (await app.readDb()).quote_musicians.filter((m) => m.quote_id === BIRTHDAY).map((m) => m.name).sort();
    expect(saved).toEqual(['Jonah R.', 'Lena P.', 'Leo M.', 'Marta C.', 'Sam O.']);
  });
});

test.describe('295 and 125: an edit that changes no price keeps the prices and the date', () => {
  test('renaming an older quote keeps its separate sound fee, its total and its "valid until"', async ({ app }) => {
    const before = await quoteRow(app, GALA);
    expect([before.base_fee, before.sound_fee, before.total, before.valid_until]).toEqual([3800, 900, 4700, await dayFromToday(app, 14)]);
    await editQuote(app, GALA);
    await retitle(app, 'Spring gala 2027');
    await save(app, { sent: true });

    const after = await quoteRow(app, GALA);
    expect(after.event_name).toBe('Spring gala 2027');
    expect([after.base_fee, after.sound_fee, after.total]).toEqual([3800, 900, 4700]);
    expect(after.valid_until).toBe(before.valid_until);
    // Review #5: and shown as before (the client page, the PDF).
    const shown = (r: typeof before) => [r.sound_included !== false, r.production_tier || 'standard', Boolean(r.travel_included), r.travel_fee || 0];
    expect(shown(after)).toEqual(shown(before));
  });

  test('an expired quote stays expired after a small fix; changing Validity moves the date', async ({ app }) => {
    const expired = await dayFromToday(app, -3);
    await app.editDb((db) => {
      const q = db.quotes.find((r) => r.id === GALA)!;
      q.valid_until = expired;
    });
    await editQuote(app, GALA);
    await retitle(app, 'Spring gala!');
    await save(app, { sent: true, keepExpired: true });
    expect((await quoteRow(app, GALA)).valid_until).toBe(expired);

    await editQuote(app, GALA);
    await openSection(app, 'Terms and options');
    await wizard(app).getByLabel(new RegExp(escapeRe(app.t('Quote validity (until {date})', { date: '__' })).replace('__', '.*'))).first().selectOption('60');
    await save(app, { sent: true });
    expect((await quoteRow(app, GALA)).valid_until).toBe(await dayFromToday(app, 60));
  });
});

test.describe('125, review: an expired quote is offered a renewal before it reaches the client', () => {
  test('Save on an expired quote the client has asks; Renew counts the validity from today @smoke', async ({ app }, testInfo) => {
    const expired = await dayFromToday(app, -3);
    await app.editDb((db) => {
      const q = db.quotes.find((r) => r.id === GALA)!;
      q.valid_until = expired;
      // The validity lives in presentation.validityDays (no validity_days column).
      q.presentation = { ...(q.presentation ?? {}), validityDays: 21 };
    });
    const days = 21;
    await editQuote(app, GALA);
    await openSection(app, 'Terms and options');
    const renewToday = wizard(app).getByRole('button', { name: app.t('Renew from today') });
    await renewToday.scrollIntoViewIfNeeded();
    await expect(renewToday).toBeVisible();
    await app.page.screenshot({ path: testInfo.outputPath('renew-today.png') });
    await retitle(app, 'Spring gala!');
    await wizard(app).getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Save'))}$`) }).last().click();
    const renew = app.page.getByRole('dialog', { name: app.t('Renew this quote?') });
    await expect(renew).toBeVisible();
    await app.settle();
    await app.page.screenshot({ path: testInfo.outputPath('renew.png') });
    await renew.getByRole('button', { name: app.t('Renew for {count} days', { count: days }) }).click();
    await expect(wizard(app)).toBeHidden();
    const pdf = app.page.getByRole('dialog', { name: app.t('Quote PDF ready') });
    await expect(pdf).toBeVisible();
    expect((await quoteRow(app, GALA)).valid_until).toBe(await dayFromToday(app, days));
    await app.settle();
    await leaveSend(app, pdf);
    await expect(pdf).toBeHidden();
    await openQuote(app, GALA);
  });
});

test.describe('129: a fee typed by hand stays when the lineup changes', () => {
  test('adding a musician keeps the fee and offers Recalculate @smoke', async ({ app }) => {
    await editQuote(app, GALA);
    await openSection(app, 'Lineup');
    await wizard(app).getByRole('button', { name: app.t('Customize') }).click();
    await app.settle();
    await wizard(app).getByRole('checkbox', { name: /Marta C\./ }).click();
    await app.settle();

    const recalc = wizard(app).getByRole('button', { name: app.t('Recalculate') }).first();
    await expect(recalc).toBeVisible();
    await recalc.scrollIntoViewIfNeeded();
    await app.page.screenshot({ path: test.info().outputPath('recalculate.png') });
    // Still the fee the quote was sent with.
    await save(app, { sent: true });
    const kept = await quoteRow(app, GALA);
    expect([kept.base_fee, kept.total]).toEqual([3800, 4700]);
    // Ends on the quote, not on the list (see 293).
    await openQuote(app, GALA);
  });

  test('Recalculate puts the computed price in, only when asked', async ({ app }) => {
    await editQuote(app, GALA);
    await openSection(app, 'Lineup');
    await wizard(app).getByRole('button', { name: app.t('Customize') }).click();
    await app.settle();
    await wizard(app).getByRole('checkbox', { name: /Marta C\./ }).click();
    await wizard(app).getByRole('button', { name: app.t('Recalculate') }).first().click();
    await expect(wizard(app).getByRole('button', { name: app.t('Recalculate') })).toHaveCount(0);
    // Marta alone at her $250, the separate sound fee unchanged: $1,150.
    await expect(wizard(app).getByRole('img', { name: `${app.t('Total estimate')} $1,150` }).first()).toBeAttached();
    await save(app, { sent: true });
    // The total is the database's (worked out from these parts on a real one).
    const q = await quoteRow(app, GALA);
    expect([q.base_fee, q.sound_fee]).toEqual([250, 900]);
  });

  test('a new quote: a fee typed by hand survives a change of formation', async ({ app }) => {
    await openCreate(app, 'New quote');
    await app.page.getByPlaceholder(app.t('Client full name')).filter({ visible: true }).first().fill('Rachel Kim');
    const fee = () => app.page.getByLabel(app.t('Band fee')).filter({ visible: true }).last();
    // The fee is in its own row of the page, on the phone and in the columns of a tablet.
    const openFee = async () => {
      await openRow(app, 'Price and discount');
      await app.settle();
    };
    const closeFee = () => app.settle();
    await pickQuoteDate(app);
    await openFee();
    await fee().fill('3000');
    await closeFee();
    await openRow(app, 'Lineup');
    await app.button('Trio').last().click();
    await app.settle();
    await openFee();
    await expect(fee()).toHaveValue('3000');
    await expect(app.page.getByRole('button', { name: app.t('Recalculate') }).filter({ visible: true }).first()).toBeVisible();
  });
});

test('the list’s Back asks about the quote being written beside it @desktop', async ({ app }) => {
  test.skip(!['ipad-landscape', 'desktop'].includes(test.info().project.name), 'the list beside the quote, with its own Back');
  await app.open();
  await editQuote(app, GALA);
  await client(app, 'Client').fill('Harbor Events');
  await app.page.locator('.bw-expanded-bar').getByRole('button', { name: app.t('Back'), exact: true }).filter({ visible: true }).first().click();
  const ask = app.page.getByText(app.t('Save your changes?'), { exact: true }).filter({ visible: true });
  await expect(ask).toBeVisible();
  await app.page.getByRole('button', { name: app.t('Keep editing'), exact: true }).filter({ visible: true }).last().click();
  await expect(client(app, 'Client')).toHaveValue('Harbor Events');
  await app.page.locator('.bw-expanded-bar').getByRole('button', { name: app.t('Back'), exact: true }).filter({ visible: true }).first().click();
  await app.page.getByRole('button', { name: app.t('Discard'), exact: true }).filter({ visible: true }).last().click();
  await app.settle();
  // Once: the quotes are closed, and nothing asks again.
  await expect(ask).toHaveCount(0);
  await expect(app.page.locator('.bw-expanded-bar').filter({ visible: true })).toHaveCount(0);
});

test('beside the list: the guide opens over the quote being written, another row asks only for changes, + starts a new one @smoke @desktop', async ({ app }) => {
  test.skip(!['ipad-landscape', 'desktop', 'duo-book'].includes(test.info().project.name), 'the list beside the quote');
  const { page } = app;
  const seen = (name: string) => page.getByRole('button', { name: app.t(name), exact: true }).filter({ visible: true });
  const ask = page.getByText(app.t('Save your changes?'), { exact: true }).filter({ visible: true });
  await app.open();
  await editQuote(app, GALA);
  // Nothing changed: the other quote simply opens.
  const other = page.locator('.bw-pane-hub').last().getByRole('button', { name: /40th birthday party.*Rachel Kim/ }).first();
  await other.click();
  await app.settle();
  await expect(page.getByText(app.t('Open another quote?'))).toHaveCount(0);
  await expect(client(app, 'Client')).toHaveCount(0);
  await editQuote(app, GALA);
  await client(app, 'Client').fill('Harbor Events');
  // "?": the guide in front, and the quote as it was once it closes.
  if (test.info().project.name !== 'duo-book') {
    await page.locator('.bw-expanded-bar').filter({ visible: true }).last().getByRole('button', { name: app.t('Help for this screen') }).click();
    const guide = page.locator('[data-over-forms]');
    await expect(guide).toBeVisible();
    await page.waitForTimeout(700);
    await expect(ask).toHaveCount(0);
    await guide.getByRole('button').first().click();
    await expect(guide).toHaveCount(0);
    await expect(client(app, 'Client')).toHaveValue('Harbor Events');
  }
  // "+": asked about once, then an empty new quote.
  await seen('New quote').last().click();
  await expect(ask).toBeVisible();
  await seen('Discard').last().click();
  await app.settle();
  await expect(ask).toHaveCount(0);
  await expect(client(app, 'Client')).toHaveValue('');
});

for (const [field, value] of [['Client', 'Harbor Events'], ['Client email', 'new@harbor-events.com']] as const) {
  test(`beside the list: + over a sent quote with a changed ${field}, saved, still opens the new quote @smoke @desktop`, async ({ app }) => {
    test.skip(!['ipad-landscape', 'desktop', 'duo-book'].includes(test.info().project.name), 'the list beside the quote');
    const { page } = app;
    const seen = (name: string) => page.getByRole('button', { name: app.t(name), exact: true }).filter({ visible: true });
    await app.open();
    await editQuote(app, GALA);
    await client(app, field).fill(value);
    await seen('New quote').last().click();
    await page.getByRole('button', { name: /^Save/ }).filter({ visible: true }).last().click();
    await page.waitForTimeout(3000);
    await page.screenshot({ path: test.info().outputPath('after.png') });
    // The client's own sheet comes first, when there is one to send.
    const send = page.getByText(app.t('Send the update'), { exact: true }).filter({ visible: true });
    if (await send.count()) await page.keyboard.press('Escape');
    await app.settle();
    await page.screenshot({ path: test.info().outputPath('end.png') });
    await expect(client(app, 'Client')).toHaveValue('');
  });
}

test('beside the list: one question at a time, with the guide in front and over a copy not saved yet @smoke @desktop', async ({ app }) => {
  test.skip(!['ipad-landscape', 'desktop'].includes(test.info().project.name), 'the list beside the quote, and "?" in its bar');
  const { page } = app;
  const seen = (name: string) => page.getByRole('button', { name: app.t(name), exact: true }).filter({ visible: true });
  const question = page.locator('[data-leave-question]').filter({ visible: true });
  await app.open();
  await editQuote(app, GALA);
  await client(app, 'Client').fill('Harbor Events');
  await page.locator('.bw-expanded-bar').filter({ visible: true }).last().getByRole('button', { name: app.t('Help for this screen') }).click();
  await expect(page.locator('[data-over-forms]')).toBeVisible();
  await page.locator('.bw-pane-hub').last().getByRole('button', { name: /40th birthday party.*Rachel Kim/ }).first().click();
  await expect(question).toHaveCount(1);
  await page.waitForTimeout(900);
  await expect(question).toHaveCount(1);
  await expect(question).toBeInViewport();
  await seen('Keep editing').last().click();
  await expect(question).toHaveCount(0);
  await expect(client(app, 'Client')).toHaveValue('Harbor Events');
  await seen('New quote').last().click();
  await seen('Discard').last().click();
  await expect(client(app, 'Client')).toHaveValue('');
});
