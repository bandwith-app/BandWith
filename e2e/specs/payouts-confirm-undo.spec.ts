import { test, expect, type App } from '../fixtures';
import { escapeRe, sheetTitled } from '../support/flows';
import { hubRow, openHub } from '../support/hub';
import { moneyPart, openMoneyPage } from '../support/money';

/**
 * 12-20, cases 175 and 176: money marks that can't go wrong for good.
 * #175 Money's "Mark as sent" never pays in one tap: it opens the gig's
 *      sheet (who gets what, how and when) and only "Confirm and tell them"
 *      marks the payouts; the toast after it has Undo, which takes every one
 *      of them back.
 * #176 A member who taps "Received" by mistake undoes it from the toast
 *      ("Marked as received · Undo"); the payout reads sent again.
 * Seed: Uptown Fest Opening, played and paid by the client, still owes its
 * five musicians (Leo $300, four at $250).
 */
const FEST = 'Uptown Fest Opening';

type Row = Record<string, unknown>;
const festId = async (app: App) => String((await app.readDb()).events.find((e) => e.title === FEST)?.id);
const festPayouts = async (app: App): Promise<Row[]> => {
  const db = await app.readDb();
  const id = db.events.find((e) => e.title === FEST)?.id;
  return db.event_members.filter((m) => m.event_id === id && m.status === 'confirmed');
};

/** The app's bottom toast (role-less: found by its text), and its action button. */
const toast = (app: App, message: string) => app.page.locator('.bw-toast').filter({ hasText: app.t(message) }).last();

test.describe('175: Money, "Mark as sent" asks first, and can be undone', () => {
  test('@smoke one tap opens the sheet; Confirm and tell them marks; Undo takes it back', async ({ app }) => {
    await openMoneyPage(app);
    await moneyPart(app, 'money-payouts');
    const card = app.page.getByRole('listitem', { name: app.t('Payouts due · {title}', { title: FEST }) }).filter({ visible: true }).first();
    const markAll = card.getByRole('button', { name: `${app.t('Mark as sent')}: ${FEST}`, exact: true });
    await markAll.scrollIntoViewIfNeeded();
    await markAll.click();

    // Asked first: nothing marked, nobody told.
    const sheet = sheetTitled(app, app.t('Mark as sent?'));
    await expect(sheet).toBeVisible();
    expect((await festPayouts(app)).filter((m) => m.paid_at)).toEqual([]);
    const who = sheet.getByRole('list', { name: app.t('Who gets it') });
    await expect(who).toContainText('$300');
    const more = who.getByRole('button', { name: new RegExp(app.t('{count} more', { count: 4 })) });
    await expect(more).toContainText('$1,000');
    await app.check('Mark as sent? sheet');
    await more.click();
    await expect(who.getByRole('listitem')).toHaveCount(5);

    // When: today. No one method for everyone (UX audit 12-15 D-5).
    await expect(sheet.getByRole('group', { name: app.t('How it was sent') })).toHaveCount(0);
    await sheet.getByRole('button', { name: app.t('Confirm and tell them'), exact: true }).click();
    await expect(sheet).toBeHidden();
    const sent = toast(app, 'Marked as sent');
    await expect(sent).toBeVisible();
    await expect.poll(async () => (await festPayouts(app)).filter((m) => m.paid_at && m.paid_method === null).length).toBe(5);
    await app.check('payouts marked as sent, toast with Undo');

    // Undo: every payout of that tap taken back, the card is back.
    await sent.getByRole('button', { name: app.t('Undo'), exact: true }).click();
    await expect.poll(async () => (await festPayouts(app)).filter((m) => m.paid_at).length).toBe(0);
    await expect(markAll).toBeVisible();
  });

  test('closing the sheet marks nothing', async ({ app }) => {
    await openMoneyPage(app);
    await moneyPart(app, 'money-payouts');
    const card = app.page.getByRole('listitem', { name: app.t('Payouts due · {title}', { title: FEST }) }).filter({ visible: true }).first();
    await card.getByRole('button', { name: `${app.t('Mark as sent')}: ${FEST}`, exact: true }).click();
    const sheet = sheetTitled(app, app.t('Mark as sent?'));
    await expect(sheet).toBeVisible();
    await app.page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    expect((await festPayouts(app)).filter((m) => m.paid_at)).toEqual([]);
  });
});

// Dec 26: a gig with a fee and no quote had no place to say the client had paid.
test.describe('Mark as paid, a gig with no quote', () => {
  const GIG = 'Private party — Montauk';
  const paidWord = async (app: App) => (await app.readDb()).events.find((e) => e.title === GIG)?.payment_status;
  const moneyOf = async (app: App) => {
    const e = (await app.readDb()).events.find((x) => x.title === GIG)!;
    return [e.payment_status, e.deposit_paid, e.deposit_amount, e.deposit_paid_on];
  };

  test('@smoke Money: still to collect, marked paid, undone; then marked on the gig, which says Paid', async ({ app }) => {
    await openMoneyPage(app);
    await moneyPart(app, 'money-owing');
    const row = app.page.getByTestId('money-owing-row').filter({ hasText: 'Alex Rivera', visible: true }).first();
    const before = await moneyOf(app);
    await expect(row).toContainText(app.t('Still to collect'));
    await expect(row).not.toContainText(app.t('{count} days late', { count: 19 }));
    const mark = row.getByRole('button', { name: `${app.t('Mark as paid')}: Alex Rivera` });
    await mark.click();
    await expect.poll(() => paidWord(app)).toBe('paid');
    const done = toast(app, 'Balance marked as received');
    await expect(done).toBeVisible();
    await expect(row).toHaveCount(0);
    await done.getByRole('button', { name: app.t('Undo'), exact: true }).click();
    // The deposit had arrived: it still has.
    await expect.poll(() => paidWord(app)).toBe('partial');
    expect(await moneyOf(app)).toEqual(before);
    await expect(row).toBeVisible();

    await row.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Open the gig'))}`) }).click();
    await app.settle();
    const money = app.page.getByTestId('open-money').filter({ visible: true }).first();
    if (await money.count()) await money.click();
    const client = app.page.getByTestId('client-payment').filter({ visible: true }).first();
    // The deposit is said (walk F10), and only the deposit: Undo left no other payment.
    await expect(client).toContainText(app.t('{paid} paid, {rest} still to collect', { paid: '$700', rest: '$1,500' }));
    await app.check('Money, the client has paid the deposit only');
    await client.getByRole('button', { name: app.t('Mark as paid'), exact: true }).click();
    await expect.poll(() => paidWord(app)).toBe('paid');
    await expect(client.getByRole('button', { name: app.t('Undo'), exact: true })).toBeVisible();
    await app.check('Money, the client has paid');
  });
});

test.describe('176: "Received" can be undone', () => {
  test.use({ role: 'member' });

  test('@smoke Marked as received · Undo puts the payout back to sent', async ({ app }) => {
    // The admin sent Leo's Uptown Fest share by cash yesterday; not confirmed yet.
    let myId = '';
    await app.editDb((db, { me }) => {
      myId = me;
      const id = db.events.find((e) => e.title === FEST)?.id;
      const m = db.event_members.find((x) => x.event_id === id && x.user_id === me)!;
      Object.assign(m, { paid_at: new Date(Date.now() - 86_400_000).toISOString(), paid_method: 'cash', paid_on: null, paid_note: null, received_at: null });
    });
    await openHub(app, 'you');
    await hubRow(app, 'My money').click();
    await app.settle();
    const sheet = app.page.getByTestId('my-money');
    const received = sheet.getByRole('button', { name: app.t('Received: {title}', { title: FEST }) });
    await received.scrollIntoViewIfNeeded();
    await received.click();

    const done = toast(app, 'Marked as received');
    await expect(done).toBeVisible();
    const mine = async () => {
      const id = await festId(app);
      return (await app.readDb()).event_members.find((m) => m.event_id === id && m.user_id === myId);
    };
    await expect.poll(async () => !!(await mine())?.received_at).toBe(true);
    await app.check('Received, toast with Undo');

    await done.getByRole('button', { name: app.t('Undo'), exact: true }).click();
    await expect.poll(async () => (await mine())?.received_at ?? null).toBeNull();
    // Still sent (the admin's mark stays), and "Received" is there again.
    expect((await mine())?.paid_at).toBeTruthy();
    await expect(received).toBeVisible();
  });
});
