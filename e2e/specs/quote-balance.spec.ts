import { test, expect, type App } from '../fixtures';
import { openEvent, eventDetail, SEED, checkWholeScreen, quoteStep, sheetTitled, usd } from '../support/flows';

/**
 * The final balance (saldo) of an accepted quote (migration 168).
 *
 * "Hudson Valley Wedding" is the gig of the accepted quote Q-2026-0014; the gig
 * records a $960 deposit as received, and its fee is $3,200. In the demo the quote
 * is $3,200 too; in "Final balance as admin" it is made $3,600 (band and sound, no VAT), for the warning. The band
 * has US bank details and a Stripe payment link. So the balance is $2,640, with a warning that the gig fee differs.
 */

const QUOTE_ID = '10000386-0000-4000-8000-000000000902';

// BwSheet dialogs are found by their title, as in the rest of the suite.
const balanceSheet = (app: App) => sheetTitled(app, app.t('Final balance'));

async function openBalance(app: App) {
  await openEvent(app, SEED.wedding);
  await eventDetail(app).getByRole('button', { name: app.t('FINAL BALANCE') }).filter({ visible: true }).first().click();
  await expect(balanceSheet(app)).toBeVisible();
  await app.settle();
}

const link = async (app: App) => (await app.readDb()).quote_links.find((l) => l.quote_id === QUOTE_ID)!;
const gig = async (app: App) => (await app.readDb()).events.find((e) => e.title === SEED.wedding)!;

// The client accepted $3,600, the gig's fee says $3,200.
const quoteOver = (app: App) =>
  app.editDb((db) => {
    Object.assign(db.quotes.find((q) => q.id === '10000386-0000-4000-8000-000000000902')!, { base_fee: 3200, sound_fee: 400, subtotal: 3600, net_amount: 3600, total: 3600 });
  });

test.describe('Final balance as admin', () => {
  test.beforeEach(({ app }) => quoteOver(app));

  test('the balance sheet fits every screen and says what is still due @smoke', async ({ app }) => {
    await openBalance(app);
    const sheet = balanceSheet(app);
    await expect(sheet.getByText(app.t('Balance due')).first()).toBeVisible();
    await expect(sheet.getByText('2,640').first()).toBeVisible();
    // The gig fee ($3,200) is not the accepted total ($3,600): said, with a way to use it.
    await expect(sheet.getByRole('button', { name: app.t('Use the gig fee') })).toBeVisible();
    await checkWholeScreen(app, 'balance sheet');
  });

  test('sending by email publishes the balance on the client page and records it', async ({ app }) => {
    await openBalance(app);
    const sheet = balanceSheet(app);
    await sheet.getByRole('button', { name: app.t('7 days after') }).click();
    await sheet.getByRole('button', { name: app.t('Send by email') }).click();
    await expect(app.page.getByText(app.t('Balance request sent to {email}', { email: 'emma.parker@example.com' }))).toBeVisible();

    const l = await link(app);
    const b = l.balance as { amount: number; currency: string; bank: { value: string }[]; stripeUrl: string; reference: string };
    expect(b.amount).toBe(2640);
    expect(b.currency).toBe('USD');
    expect(b.bank.map((r) => r.value)).toEqual(expect.arrayContaining(['000123456789', '110000000']));
    expect(b.stripeUrl).toMatch(/^https:\/\/buy\.stripe\.com\//);
    // The client's language (English, as the quote): the bank reference too.
    expect(b.reference).toBe('Q-2026-0014 · Balance');
    expect(l.balance_sent_at).toBeTruthy();
    const db = await app.readDb();
    expect(db.quote_activity.some((a) => a.quote_id === QUOTE_ID && a.kind === 'balance_requested' && a.channel === 'email')).toBe(true);

    // Again with nothing changed: a reminder, not a new request.
    await expect(sheet.getByRole('button', { name: app.t('Send a reminder') })).toBeVisible();
  });

  test('the gig fee instead of the quote total, and other payments, change the amount', async ({ app }) => {
    await openBalance(app);
    const sheet = balanceSheet(app);
    await sheet.getByRole('button', { name: app.t('Use the gig fee') }).click();
    await expect(sheet.getByText('2,240').first()).toBeVisible();
    await sheet.getByLabel(app.t('Other payments received')).fill('240');
    await expect(sheet.getByText('2,000').first()).toBeVisible();
  });

  test('a balance asked over the gig fee: "Not settled" until the admin says how much came in, then its receipt', async ({ app }) => {
    await openBalance(app);
    const sheet = balanceSheet(app);
    await sheet.getByRole('button', { name: app.t('Send by email') }).click();
    await expect(sheet.getByRole('button', { name: app.t('Send a reminder') })).toBeVisible();
    await sheet.getByRole('button', { name: app.t('Mark as paid') }).click();
    // The client was asked for $3,600 in all, the gig's fee says $3,200: the money is in, how much is asked.
    const gap = sheet.getByTestId('balance-gap');
    await expect(gap).toContainText(app.t('Not settled'));
    await expect(gap).toContainText(app.t('{paid} was marked as paid, the price is now {price}.', { paid: usd(3600), price: usd(3200) }));
    await expect(sheet.getByRole('button', { name: app.t('Undo') })).toBeVisible();
    expect(await gig(app)).toMatchObject({ payment_status: 'paid', paid_amount: 3600 });
    await checkWholeScreen(app, 'balance paid, not settled');

    await sheet.getByRole('button', { name: app.t('Say how much was paid') }).click();
    const ask = sheetTitled(app, app.t('How much did the client pay?'));
    await ask.getByRole('radio', { name: app.t('What was marked as paid') }).click();
    await checkWholeScreen(app, 'how much did the client pay');
    await ask.getByRole('button', { name: app.t('Save'), exact: true }).click();
    await expect(gap).toHaveCount(0);
    await expect(sheet.getByText(app.t('Balance received')).first()).toBeVisible();
    expect(await gig(app)).toMatchObject({ payment_status: 'paid', fee: 3200, paid_amount: 3600, kept_amount: 3600 });
    // Where the browser can share files, the PDF would open the system's share sheet.
    await app.page.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true }));
    const receipt = app.page.waitForEvent('download');
    await sheet.getByRole('button', { name: app.t('Receipt PDF') }).click();
    expect((await receipt).suggestedFilename()).toMatch(/\.pdf$/);
  });

  test('a deposit not recorded yet: asked for the whole total, until it is marked received', async ({ app }) => {
    await app.editDb((db) => {
      const e = db.events.find((x) => x.title === SEED.wedding)!;
      e.deposit_paid = false;
      e.payment_status = 'pending';
    });
    await openBalance(app);
    const sheet = balanceSheet(app);
    await expect(sheet.getByText('3,600').first()).toBeVisible();
    await sheet.getByRole('button', { name: app.t('Mark deposit received') }).click();

    // Its own sheet: the amount and how it arrived (168 deposit tweaks).
    const deposit = sheetTitled(app, app.t('Amount received'));
    await expect(deposit.getByLabel(app.t('Amount received'))).toHaveValue('960');
    await deposit.getByRole('button', { name: app.t('Cash') }).click();
    await checkWholeScreen(app, 'deposit received sheet');
    await deposit.getByRole('button', { name: app.t('Mark deposit received') }).click();

    await expect(sheet.getByText('2,640').first()).toBeVisible();
    const e = await gig(app);
    expect(e.deposit_paid).toBe(true);
    expect(e.payment_status).toBe('partial');
    const db = await app.readDb();
    expect(db.quote_activity.some((a) => a.quote_id === QUOTE_ID && a.kind === 'deposit_received' && a.body === 'cash')).toBe(true);
  });

  test('a deposit given back after the gig was cancelled comes off, from the quote @smoke', async ({ app }) => {
    await app.editDb((db) => {
      db.events.find((x) => x.title === SEED.wedding)!.status = 'cancelled';
    });
    // What a notification about a quote does (AuthenticatedApp's push-navigate).
    await app.page.evaluate((id) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'quotes', quoteId: id } })), QUOTE_ID);
    await app.page.getByRole('button', { name: app.t('Change'), exact: true }).filter({ visible: true }).first().click();
    const deposit = sheetTitled(app, app.t('Deposit received'));
    await expect(deposit.getByText(app.t('The gig is canceled. If you gave the deposit back, mark it as not received: it leaves your money received.'))).toBeVisible();
    if (test.info().project.name === 'duo-laptop') {
      // The page stays in view above the sheet, stopped wherever it was scrolled (a control of it may
      // sit on the fold): here only the sheet counts, whole and on the lower half.
      const box = (await deposit.boundingBox())!;
      const { height } = app.page.viewportSize()!;
      expect(box.y).toBeGreaterThanOrEqual(height / 2);
      await expect(deposit.getByRole('button', { name: app.t('Mark as not received') })).toBeInViewport({ ratio: 1 });
    } else await checkWholeScreen(app, 'deposit of a cancelled gig');
    await deposit.getByRole('button', { name: app.t('Mark as not received') }).click();
    // The sheet stays open and says it; its title no longer reads "Deposit received".
    const after = sheetTitled(app, app.t('Deposit marked as not received.'));
    await expect(after).toBeVisible();
    await expect(after.getByText(app.t('Deposit received'), { exact: true })).toHaveCount(0);
    expect(await gig(app)).toMatchObject({ status: 'cancelled', deposit_paid: false, payment_status: 'pending' });
  });

  test('no bank details or Stripe link: only cash, with a way to set them up', async ({ app }) => {
    await app.editDb((db) => {
      const b = db.bands[0];
      b.pricing_settings = {};
    });
    await openBalance(app);
    const sheet = balanceSheet(app);
    await expect(sheet.getByText(app.t('No bank details or Stripe link yet. The client can only pay in cash.'))).toBeVisible();
    await expect(sheet.getByRole('button', { name: app.t('Set up payments') })).toBeVisible();
  });

  test('a cancelled gig has no balance to ask', async ({ app }) => {
    await app.editDb((db) => {
      db.events.find((x) => x.title === SEED.wedding)!.status = 'cancelled';
    });
    await openEvent(app, SEED.wedding);
    await expect(eventDetail(app).getByRole('button', { name: app.t('FINAL BALANCE') })).toHaveCount(0);
  });
});

// The gig's fee and the quote agree, as in the demo ($3,200): nothing to ask once it is paid.
test.describe('A balance marked as paid', () => {
  test('"Mark as paid" marks the gig paid, and Undo brings it back', async ({ app }) => {
    await openBalance(app);
    const sheet = balanceSheet(app);
    await sheet.getByRole('button', { name: app.t('Mark as paid') }).click();
    await expect(sheet.getByText(app.t('Balance received')).first()).toBeVisible();
    expect((await gig(app)).payment_status).toBe('paid');
    await sheet.getByRole('button', { name: app.t('Undo') }).click();
    await expect(sheet.getByRole('button', { name: app.t('Mark as paid') })).toBeVisible();
    expect((await gig(app)).payment_status).toBe('partial');
  });

  test('money given back after a paid gig was cancelled comes off, from the quote', async ({ app }) => {
    await openBalance(app);
    await balanceSheet(app).getByRole('button', { name: app.t('Mark as paid') }).click();
    await expect(balanceSheet(app).getByText(app.t('Balance received')).first()).toBeVisible();
    await app.editDb((db) => {
      db.events.find((x) => x.title === SEED.wedding)!.status = 'cancelled';
    });
    await app.page.evaluate((id) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'quotes', quoteId: id } })), QUOTE_ID);
    await quoteStep(app, 'Balance').getByRole('button', { name: app.t('Open'), exact: true }).click();
    const sheet = balanceSheet(app);
    await expect(sheet.getByText(app.t('Balance received')).first()).toBeVisible();
    await checkWholeScreen(app, 'balance of a paid gig cancelled later');
    await sheet.getByRole('button', { name: app.t('Undo') }).click();
    await expect(sheet.getByText(app.t('The gig is canceled: there is no balance to ask. The deposit still counts as received: if you gave it back, tap Change.'))).toBeVisible();
    expect(await gig(app)).toMatchObject({ status: 'cancelled', payment_status: 'partial', deposit_paid: true });
  });
});

test.describe('Final balance as member', () => {
  test.use({ role: 'member' });
  test('a member never sees the balance @smoke', async ({ app }) => {
    await openEvent(app, SEED.wedding);
    await expect(eventDetail(app).getByRole('button', { name: app.t('FINAL BALANCE') })).toHaveCount(0);
    await expect(eventDetail(app).getByText(app.t('Balance due'))).toHaveCount(0);
  });
});

test.describe('The client page with a balance', () => {
  test.use({ autoOpen: false });

  test('shows what is due, how to pay and the same document @smoke', async ({ app }) => {
    await app.page.goto('/quote.html?t=demo&state=balance');
    const main = app.page.locator('main');
    await expect(main.getByRole('heading', { name: 'Balance due' })).toBeVisible();
    // Grouped by four to read it out; Copy gives the plain value.
    await expect(main.getByText('000123456789')).toBeVisible();
    await expect(main.getByRole('button', { name: 'Copy Account number' })).toBeVisible();
    await expect(main.getByText('110000000')).toBeVisible();
    const pay = main.getByRole('link', { name: /Pay .* by card/ });
    await expect(pay).toHaveAttribute('href', /^https:\/\/buy\.stripe\.com\//);
    await expect(pay).toHaveAttribute('rel', /noopener/);
    // The quote itself is still there, with what was received.
    await expect(main.getByText('Deposit received')).toBeVisible();
    await expect(main.getByText('MAIN BAND')).toBeVisible();
    // No Accept / Decline on a balance.
    await expect(main.getByRole('button', { name: 'Accept the quote' })).toHaveCount(0);
    await app.check('client balance page');
  });

  test('once paid, it says thank you and stops asking @smoke', async ({ app }) => {
    await app.page.goto('/quote.html?t=demo&state=balance_paid');
    const main = app.page.locator('main');
    await expect(main.getByRole('heading', { name: 'Paid in full. Thank you!' })).toBeVisible();
    await expect(main.getByRole('link', { name: /by card/ })).toHaveCount(0);
    await app.check('client balance page, paid');
  });

  test('in the client\'s language', async ({ app }) => {
    await app.page.goto('/quote.html?t=demo&state=balance&l=it');
    await expect(app.page.locator('main').getByRole('heading', { name: 'Saldo da pagare' })).toBeVisible();
  });
});

test.describe('The client page and the deposit (168)', () => {
  test.use({ autoOpen: false });

  test('before accepting: the deposit is named, how to pay it is not shown yet', async ({ app }) => {
    await app.page.goto('/quote.html?t=demo');
    const main = app.page.locator('main');
    await expect(main.getByTestId('accept-deposit')).toContainText('$1,410');
    await expect(main.getByTestId('deposit-pay')).toHaveCount(0);
    await expect(main.getByText('000123456789')).toHaveCount(0);
  });

  test('once accepted: how to pay the deposit, with Copy and the band\'s card link @smoke', async ({ app }) => {
    await app.page.goto('/quote.html?t=demo&state=accepted');
    const pay = app.page.locator('main').getByTestId('deposit-pay');
    await expect(pay.getByRole('heading', { name: 'Deposit to pay' })).toBeVisible();
    await expect(pay.getByText('000123456789')).toBeVisible();
    await expect(pay.getByRole('button', { name: 'Copy Account number' })).toBeVisible();
    await expect(pay.getByText('Q-2026-0013 · Deposit')).toBeVisible();
    const card = pay.getByRole('link', { name: /Pay .* by card/ });
    await expect(card).toHaveAttribute('href', /^https:\/\/buy\.stripe\.com\//);
    await expect(card).toHaveAttribute('rel', /noopener/);
    await app.check('client deposit page');
  });

  test('the band recorded the deposit: thank you, nothing more to pay', async ({ app }) => {
    await app.page.goto('/quote.html?t=demo&state=deposit_paid&l=it');
    const main = app.page.locator('main');
    await expect(main.getByRole('heading', { name: 'Acconto ricevuto. Grazie!' })).toBeVisible();
    // 183: the amount the band recorded (1,200 on a 1,410 deposit), not the one asked.
    await expect(main.getByTestId('deposit-paid')).toContainText(/1\.?200/);
    await expect(main.getByTestId('deposit-paid')).not.toContainText(/1\.?410/);
    await expect(main.getByTestId('deposit-pay')).toHaveCount(0);
  });
});
