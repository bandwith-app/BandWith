import { test, expect } from '@playwright/test';
import { escapeRe, eventDetail, openCreate, openEvent, quotePage, sheetTitled } from '../support/flows';
import { answerOn, sees, turnRow } from './sees';
import { BAND_ID, asToni, diary, notices, onServer, person, sql, visitor, type Person } from './people';

/**
 * A client late to pay: the gig is played, the balance is asked and its day goes by. Toni has it on Home,
 * the members never hear of it, he reminds her, she pays and the row goes.
 */
const CLIENT = 'Rachel Kim';
const TITLE = 'Garden Terrace Lunch';
const NEXT = 'Harbor Room Supper';
const DAY = "(now() at time zone 'America/New_York')::date - 20";
const btn = (p: Person, name: string | RegExp) => p.page.getByRole('button', { name: typeof name === 'string' ? p.t(name) : name, exact: typeof name === 'string' }).filter({ visible: true });
const link = () => sql<{ token: string; status: string; asked: { amount: number; dueDate?: string } | null }>(`select l.token, l.status, l.balance_sent as asked from quote_links l join quotes q on q.id = l.quote_id where q.band_id = '${BAND_ID}'`)[0];
const gig = () => sql<{ id: string; status: string; payment_status: string; fee: number }>(`select id, status, payment_status, fee from events where band_id = '${BAND_ID}' and title = '${TITLE}'`)[0];
const dollars = (n: number) => n.toLocaleString('en-US');
const sheet = (p: Person) => sheetTitled(p, p.t('Final balance'));

test('a client late to pay', async () => {
  asToni(`
    UPDATE band_members SET role = 'member' WHERE band_id = '${BAND_ID}' AND user_id = 'a0000000-0000-4000-8000-000000000002';
    UPDATE bands SET pricing_currency = 'USD' WHERE id = '${BAND_ID}';`);
  const people: Person[] = [];
  const { step, failed, note } = diary(() => people);
  const { p: toni } = await person('toni', 'toni@two.test');
  people.push(toni);
  await toni.context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://127.0.0.1:4329' });
  const { p: marta } = await person('marta', 'marta@two.test', { engine: 'webkit', size: [393, 852] });
  marta.role = 'member';
  people.push(marta);
  let client!: Person;
  let due = 0;

  await step('D1 a quote made on the phone, accepted on the link, is a gig', async () => {
    await openCreate(toni, 'New quote');
    const form = toni.page.locator('[data-wizard-type=quote]').filter({ visible: true }).last();
    await form.getByPlaceholder(toni.t('Client full name')).filter({ visible: true }).first().fill(CLIENT);
    await btn(toni, 'Pick a date').first().click();
    const month = toni.page.locator('.bw-picker').last();
    await expect(month).toBeVisible();
    await toni.settle();
    await month.getByRole('button', { name: toni.t('Next month'), exact: true }).filter({ visible: true }).first().click();
    await toni.settle();
    await month.locator('[data-bw-month-carousel]').getByRole('button', { name: /\b19\b/ }).filter({ visible: true }).first().click();
    await toni.settle();
    // Its name is behind a row on the phone's one page.
    await btn(toni, new RegExp(`^${escapeRe(toni.t('Kind of event and details'))}`)).first().click();
    await toni.settle();
    await form.getByLabel(toni.t('Event title')).filter({ visible: true }).first().fill(TITLE);
    await toni.shot('form');
    await btn(toni, 'Preview & send').last().click();
    await expect(toni.page.getByTestId('quote-send-preview').getByRole('img').first()).toBeVisible({ timeout: 30_000 });
    await btn(toni, 'Other ways').last().click();
    await btn(toni, new RegExp(`^${escapeRe(toni.t('Copy message & link'))}`)).last().click();
    await onServer('sent', () => link()?.status, 'sent');
    ({ p: client } = await visitor('rachel', `/quote.html?t=${link().token}`, { engine: 'webkit' }));
    people.push(client);
    await client.page.locator('#acc-name').fill(CLIENT);
    await client.page.locator('#acc-check').check();
    await client.page.getByRole('button', { name: 'Accept the quote', exact: true }).tap();
    await expect(client.page.getByText('Accepted. Thank you!').first()).toBeVisible();
    await toni.reopen();
    await toni.page.evaluate((id) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'quotes', quoteId: id } })), sql<{ id: string }>(`select id from quotes where band_id = '${BAND_ID}'`)[0].id);
    await expect(quotePage(toni)).toBeVisible();
    await toni.page.getByTestId('quote-main-action').filter({ visible: true }).last().click();
    await onServer('the gig is on', () => gig()?.status, 'confirmed');
  });
  await step('D2 twenty days after the gig nobody has asked for the balance: Toni has it to collect on Home, not "late"; Marta has nothing', async () => {
    asToni(`
      UPDATE quotes SET event_date = ${DAY} WHERE band_id = '${BAND_ID}';
      UPDATE events SET event_date = ${DAY} WHERE id = '${gig().id}';
      UPDATE event_members SET status = 'confirmed' WHERE event_id = '${gig().id}';`);
    for (const p of people.slice(0, 2)) await p.reopen();
    await sees(toni, { home: [new RegExp(`^quote: played, balance not asked .*${CLIENT}`, 'i')], noHome: [/days? late/i, /^(payout|owing)/] }, note);
    await sees(marta, { noHome: [/^(owing|quote)/, new RegExp(CLIENT, 'i')], noInbox: [new RegExp(CLIENT, 'i')] }, note);
  });
  await step('D3 the row opens the balance; Toni sends it as a link, due a week after the gig', async () => {
    await (await turnRow(toni, 'quote', new RegExp(CLIENT, 'i'))).locator('[data-card-primary]').first().click();
    await expect(sheet(toni)).toBeVisible();
    await toni.settle();
    await toni.shot('ask');
    await sheet(toni).getByRole('button', { name: toni.t('7 days after') }).click();
    await sheet(toni).getByRole('button', { name: toni.t('Copy link'), exact: true }).click();
    await expect.poll(() => link().asked?.amount ?? 0, { timeout: 20_000 }).toBeGreaterThan(0);
    due = Number(link().asked!.amount);
    note(`  - asked: $${due}, due ${link().asked!.dueDate}`);
    await toni.reopen();
    // Asked, and that day is gone too: still there, with the days since then (13, not 20).
    await sees(toni, { home: [new RegExp(`^owing: 13 days late .*${CLIENT}`, 'i'), new RegExp(escapeRe(dollars(due)))] }, note);
    await openEvent(marta, TITLE);
    await expect(eventDetail(marta)).not.toContainText(new RegExp(`balance|${escapeRe(dollars(due))}`, 'i'));
  });
  await step('D4 Rachel opens the same link: the balance, by when, and how to pay it', async () => {
    await client.page.reload();
    await expect(client.page.getByTestId('balance-amount').first()).toContainText(dollars(due));
    note(`  - she reads: ${(await client.page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 700)}`);
  });
  await step('D5 Toni reminds her: a reminder, not a second request', async () => {
    await (await turnRow(toni, 'owing', new RegExp(CLIENT, 'i'))).locator('[data-card-primary]').first().click();
    await expect(sheet(toni)).toBeVisible();
    await toni.settle();
    await toni.shot('remind');
    await sheet(toni).getByRole('button', { name: toni.t('Copy link'), exact: true }).click();
    await toni.settle();
    note(`  - what the quote remembers: ${sql<{ kind: string; channel: string | null }>(`select kind, channel from quote_activity order by created_at`).map((a) => `${a.kind} ${a.channel ?? ''}`).join(', ')}`);
    expect(Number(link().asked!.amount)).toBe(due);
    await toni.reopen();
    // Reminded, not paid: it stays on Home until she pays.
    await sees(toni, { home: [new RegExp(`^owing: .*days late .*${CLIENT}`, 'i')] }, note);
  });
  await step('D6 the money is here: the row goes, her page says paid, and it stays so', async () => {
    await (await turnRow(toni, 'owing', new RegExp(CLIENT, 'i'))).locator('[data-card-primary]').first().click();
    await sheet(toni).getByRole('button', { name: toni.t('Mark as paid') }).click();
    await expect(sheet(toni).getByText(toni.t('Balance received')).first()).toBeVisible();
    await onServer('paid', () => gig().payment_status, 'paid');
    await toni.reopen();
    await sees(toni, { noHome: [/^(owing|quote)/] }, note);
    await client.page.reload();
    await expect(client.page.locator('body')).toContainText(/recorded the balance as received/);
    // D3 left her on the gig's page, which has no tabs on a phone.
    await marta.reopen();
    await sees(marta, { noHome: [/^owing/], noInbox: [new RegExp(CLIENT, 'i')] }, note);
    await toni.page.evaluate((id) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'quotes', quoteId: id } })), sql<{ id: string }>(`select id from quotes where band_id = '${BAND_ID}'`)[0].id);
    await expect(toni.page.getByTestId('quote-state').filter({ visible: true }).last()).toContainText(new RegExp(escapeRe(toni.t('Paid in full')), 'i'));
  });
  await step('D7 a new gig: Marta says "I\'m in" on its row and closes the app at once; opened again it is given, and Toni hears it once', async () => {
    const id = 'e0000000-0000-4000-8000-000000000050';
    asToni(`
      INSERT INTO events (id, band_id, title, event_type, event_date, start_time, end_time, status, created_by, venue, venue_name)
        VALUES ('${id}', '${BAND_ID}', '${NEXT}', 'gig', (now() at time zone 'America/New_York')::date + 12, '20:00', '23:00', 'confirmed', auth.uid(), 'Harbor Room', 'Harbor Room');
      INSERT INTO event_members (event_id, user_id, status) VALUES ('${id}', 'a0000000-0000-4000-8000-000000000003', 'pending')
        ON CONFLICT (event_id, user_id) DO UPDATE SET status = 'pending';`);
    const answer = () => sql<{ status: string }>(`select status from event_members where event_id = '${id}' and user_id = 'a0000000-0000-4000-8000-000000000003'`)[0]?.status;
    const told = () => sql<{ n: number }>(`select count(*)::int n from notifications where user_id = 'a0000000-0000-4000-8000-000000000001' and data->>'event_id' = '${id}' and data->>'answer_request' is not null`)[0].n;
    await marta.reopen();
    await answerOn(marta, await turnRow(marta, 'rsvp', new RegExp(NEXT, 'i')), "I'm in").click();
    // Within its ten seconds of Undo: nothing was sent yet.
    await marta.reopen();
    await onServer('her yes', answer, 'confirmed');
    await onServer('Toni told', told, 1);
    await sees(marta, { noHome: [/^rsvp/] }, note);
    // Opened once more: nothing is sent again.
    await marta.reopen();
    await toni.reopen();
    await sees(toni, { inbox: [new RegExp(NEXT, 'i')] }, note);
    expect(told()).toBe(1);
  });
  notices();
  expect(failed, 'steps that failed').toEqual([]);
});
