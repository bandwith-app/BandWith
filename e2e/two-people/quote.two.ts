import { test, expect } from '@playwright/test';
import { escapeRe, eventDetail, openCreate, openEvent, quoteMore, quotePage } from '../support/flows';
import { answerOn, openNotice, sees, turnRow } from './sees';
import { BAND_ID, asToni, diary, notices, onServer, person, sql, visitor, type Person } from './people';

/**
 * From a quote to the stage: Toni writes it on a tablet (the place changes on the way), the client reads
 * it on a phone with no account, asks for another day and accepts, it becomes a gig, Marta can and Gian
 * can't, a sub takes his place, and the rider is there for who plays.
 */
const CLIENT = 'Rachel Kim';
const TITLE = 'Harborview Dinner';
const FIRST_PLACE = 'Corner Room Nobody Knows';
const PLACE = 'Old Mill Nobody Knows';
const btn = (p: Person, name: string | RegExp) => p.page.getByRole('button', { name: typeof name === 'string' ? p.t(name) : name, exact: typeof name === 'string' }).filter({ visible: true });
const quote = () => sql<Record<string, unknown>>(`select * from quotes where band_id = '${BAND_ID}'`)[0];
const link = () => sql<{ token: string; status: string; accepted_name: string | null; version: number }>(`select l.token, l.status, l.accepted_name, l.version from quote_links l join quotes q on q.id = l.quote_id where q.band_id = '${BAND_ID}' order by l.created_at desc`)[0];
const gigs = () => sql<{ status: string; event_date: string }>(`select status, event_date::text from events where band_id = '${BAND_ID}' and title = '${TITLE}'`);
const answers = () => sql<{ who: string; status: string }>(`select split_part(p.email, '@', 1) as who, em.status from event_members em join profiles p on p.id = em.user_id join events e on e.id = em.event_id where e.band_id = '${BAND_ID}' and e.title = '${TITLE}' order by 1`);
const money = (s: string) => Number((s.match(/\$\s?([\d,]+(?:\.\d+)?)/)?.[1] ?? 'NaN').replace(/,/g, ''));

/** A day in the form's calendar: of the month after the one it opens on, or of that one. */
async function pickDay(p: Person, day: number, month: 'next' | 'same') {
  const form = p.page.locator('[data-wizard-type=quote]').filter({ visible: true }).last();
  await form.getByTestId('quote-row-date').getByRole('button').first().click();
  const sheet = p.page.locator('.bw-picker').last();
  await expect(sheet).toBeVisible();
  await p.settle();
  if (month === 'next') {
    await sheet.getByRole('button', { name: p.t('Next month'), exact: true }).filter({ visible: true }).first().click();
    await p.settle();
  }
  await sheet.locator('[data-bw-month-carousel]').getByRole('button', { name: new RegExp(`\\b${day}\\b`) }).filter({ visible: true }).first().click();
  await expect(sheet).toBeHidden();
  await p.settle();
}
const venue = (p: Person) => p.page.getByPlaceholder(p.t('Venue or address')).filter({ visible: true }).first();
const pill = (p: Person) => p.page.getByTestId('quote-travel-pill').filter({ visible: true }).first();
/** As a finger does it: a tap in the middle of the box, then the digits. */
async function typeMiles(p: Person, value: string) {
  const box = pill(p).getByRole('spinbutton');
  await expect(box).toBeVisible({ timeout: 15_000 });
  await box.click();
  await p.page.keyboard.type(value, { delay: 40 });
  await expect(box).toHaveValue(value);
  await box.blur();
  await expect(pill(p)).toContainText(`${value} mi`);
}
/** What the open travel tool charges for the trip. */
const travelFee = async (p: Person) => {
  const box = p.page.getByLabel(p.t('Travel fee'), { exact: true }).filter({ visible: true }).first();
  await expect(box).not.toHaveValue('');
  return Number(await box.inputValue());
};
/** The live PDF beside the form. */
const paper = (p: Person) => p.page.getByRole('article', { name: p.t('Quote preview') }).filter({ visible: true }).first();
/** The kinds have no group name in a started quote's form (told to its owner, Dec 26): found in the form itself. */
const kind = (p: Person, name: string) => p.page.locator('[data-wizard-type=quote]').filter({ visible: true }).last().getByRole('button', { name: p.t(name), exact: true }).filter({ visible: true }).first();
/** A closed tool of the page is opened. */
async function section(p: Person, title: string) {
  const head = p.page.getByRole('button', { name: new RegExp(`^(0\\d\\s*)?${escapeRe(p.t(title))}`, 'i') }).filter({ visible: true }).last();
  if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click();
  await expect(head).toHaveAttribute('aria-expanded', 'true');
  await p.settle();
}
async function openQuote(p: Person) {
  await p.reopen();
  await p.page.evaluate((id) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'quotes', quoteId: id } })), String(quote().id));
  await expect(quotePage(p)).toBeVisible();
  await p.settle();
}
/** Copies the message with the link: what the band pastes in its own chat with the client. */
async function copyLink(p: Person) {
  await btn(p, new RegExp(`^${escapeRe(p.t('Copy message & link'))}`)).last().click();
  await expect(btn(p, new RegExp(escapeRe(p.t('Copied!')))).last()).toBeVisible();
}
const state = (p: Person) => p.page.getByTestId('quote-state').filter({ visible: true }).last();
const main = (p: Person) => p.page.getByTestId('quote-main-action').filter({ visible: true }).last();
const saysChanged = (p: Person) => new RegExp(escapeRe(p.t('Changed, client not told')), 'i');

test('from a quote to the stage', async () => {
  asToni(`
    UPDATE band_members SET role = 'member' WHERE band_id = '${BAND_ID}' AND user_id = 'a0000000-0000-4000-8000-000000000002';
    UPDATE bands SET pricing_currency = 'USD', home_base_address = '48 Ingraham St, Brooklyn, NY', home_base_latitude = 40.7068, home_base_longitude = -73.9339 WHERE id = '${BAND_ID}';
    INSERT INTO band_deputies (band_id, name, instrument, phone, email, default_fee) VALUES ('${BAND_ID}', 'Sam Oduya', 'Piano', '+12125550147', 'sam@two.test', 180);`);
  const people: Person[] = [];
  const { step, failed, note } = diary(() => people);
  const { p: toni } = await person('toni', 'toni@two.test', { size: [1024, 768] });
  people.push(toni);
  await toni.context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://127.0.0.1:4329' });
  // Nobody knows these places: the band types the miles.
  await toni.context.route(/photon\.komoot\.io/, (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ type: 'FeatureCollection', features: [] }) }));
  const { p: gian } = await person('gian', 'gian@two.test', { size: [412, 915] });
  gian.role = 'member';
  people.push(gian);
  const { p: marta } = await person('marta', 'marta@two.test', { engine: 'webkit', size: [393, 852] });
  marta.role = 'member';
  people.push(marta);
  let client!: Person;
  let fee = 0;

  await step('Q1 Toni starts the quote on a tablet: the miles stay as typed, and with no date it says why it can’t go', async () => {
    await openCreate(toni, 'New quote');
    await toni.page.getByPlaceholder(toni.t('Client full name')).filter({ visible: true }).first().fill(CLIENT);
    await toni.page.getByLabel(toni.t('Client email')).filter({ visible: true }).first().fill('rachel@two.test');
    await section(toni, 'Kind of event and details');
    await toni.page.getByLabel(toni.t('Event title')).filter({ visible: true }).first().fill(TITLE);
    await kind(toni, 'Wedding').click();
    await venue(toni).fill(FIRST_PLACE);
    await venue(toni).blur();
    await typeMiles(toni, '45');
    // A line of its own: the same amount on its button and on the live PDF.
    await section(toni, 'Travel, sound and hotel');
    await toni.page.getByRole('radio', { name: toni.t('Separate fee'), exact: true }).filter({ visible: true }).first().click();
    const first = await travelFee(toni);
    expect(first).toBeGreaterThan(0);
    await expect(paper(toni)).toContainText(`$${first.toLocaleString('en-US')}`);
    await expect(toni.page.getByText(toni.t('Pick the date to send it. You can save it as a draft without one.')).filter({ visible: true }).first()).toBeVisible();
    // Pressed with no date, it goes to the date and sends nothing.
    await btn(toni, 'Preview & send').last().click();
    await expect(toni.page.getByTestId('quote-date-needed').filter({ visible: true }).first()).toHaveAttribute('role', 'alert');
    await toni.shot('form');
    await btn(toni, 'Save draft').first().click();
    await onServer('the draft', () => sql<{ client_name: string }>(`select client_name from quotes where band_id = '${BAND_ID}'`).map((q) => q.client_name), [CLIENT]);
  });
  await step('Q2 the place changes in the started quote: the kind of event stays, the miles are asked again once, the fee follows', async () => {
    await openQuote(toni);
    await quoteMore(toni, 'Edit quote');
    await toni.settle();
    await section(toni, 'Kind of event and details');
    await expect(kind(toni, 'Wedding')).toHaveAttribute('aria-pressed', 'true');
    await venue(toni).fill(PLACE);
    await venue(toni).blur();
    const changed = toni.page.getByTestId('quote-travel-changed').filter({ visible: true });
    await expect(changed.first()).toContainText(toni.t('Travel fee: check it, the place changed'));
    await toni.shot('place-changed');
    await typeMiles(toni, '30');
    await expect(changed).toHaveCount(0);
    await expect(kind(toni, 'Wedding')).toHaveAttribute('aria-pressed', 'true');
    await section(toni, 'Travel, sound and hotel');
    await toni.page.getByRole('radio', { name: toni.t('Separate fee'), exact: true }).filter({ visible: true }).first().click();
    fee = await travelFee(toni);
    note(`  - the travel fee: ${fee}`);
    expect(fee).toBeGreaterThan(0);
    await pickDay(toni, 16, 'next');
    // The total under the form holds that fee, and what is saved is what it says.
    const total = money((await toni.page.getByRole('img', { name: new RegExp(`^${escapeRe(toni.t('Total estimate {amount}', { amount: '' }).trim())}`) }).filter({ visible: true }).last().getAttribute('aria-label'))!);
    await toni.shot('ready');
    await btn(toni, 'Save').last().click();
    await onServer('the kind, the day and the total', () => [quote().event_type, String(quote().event_date).slice(8, 10), Number(quote().total)], ['wedding', '16', total]);
    note(`  - the total: ${total}`);
  });
  await step('Q3 from its page it goes out as a message to paste', async () => {
    await openQuote(toni);
    await toni.shot('to-send');
    await main(toni).click();
    await toni.settle();
    await expect(toni.page.getByRole('heading', { name: toni.t('Send to {name}', { name: 'Rachel' }) }).filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
    await copyLink(toni);
    const text = await toni.page.evaluate(() => navigator.clipboard.readText());
    note(`  - the message: ${text.replace(/[0-9a-f]{64}/, '<the link>').replace(/\s+/g, ' ')}`);
    expect(text).toContain(link().token);
    await onServer('sent', () => link().status, 'sent');
    await openQuote(toni);
    await expect(state(toni)).toContainText(new RegExp(escapeRe(toni.t('Sent today, not opened yet')), 'i'));
    await toni.reopen();
    await sees(toni, { noHome: [/^quote/] }, note);
  });
  await step('Q4 Rachel reads it on her phone and asks for another day: Toni has it on Home, the two members don’t', async () => {
    ({ p: client } = await visitor('rachel', `/quote.html?t=${link().token}`));
    people.push(client);
    await expect(client.page.getByTestId('ticket-total')).toBeVisible({ timeout: 30_000 });
    // The same travel fee as in the form.
    await expect(client.page.locator('body')).toContainText(fee.toLocaleString('en-US'));
    await client.page.locator('#message').fill('Could we do the 23rd instead? The room is taken on the 16th.');
    await client.page.getByRole('button', { name: /^Send/ }).last().click();
    await expect(client.page.locator('.thread')).toContainText('the 23rd');
    await sees(toni, { home: [/^quote: asked you a question.*(Rachel|Harborview)/i], bell: 'some' }, note);
    for (const p of [gian, marta]) await sees(p, { noHome: [/^quote/] }, note);
  });
  await step('Q5 the notice opens the quote on her words; Toni moves the day, answers and sends the update', async () => {
    await openNotice(toni, /23rd/);
    await expect(quotePage(toni)).toBeVisible();
    await expect(toni.page.getByText('Could we do the 23rd instead?').filter({ visible: true }).first()).toBeVisible();
    await expect(main(toni)).toHaveAccessibleName(toni.t('Reply to {name}', { name: CLIENT }));
    await quoteMore(toni, 'Edit quote');
    await toni.settle();
    await pickDay(toni, 23, 'same');
    await btn(toni, 'Save').last().click();
    await onServer('the 23rd', () => String(quote().event_date).slice(8, 10), '23');
    // Closed right there, before her page has the new version: the quote goes on saying she wasn't told.
    await openQuote(toni);
    // Her question first, then the news of the change.
    await main(toni).click();
    await toni.page.getByRole('textbox', { name: toni.t('Reply to the client') }).filter({ visible: true }).last().fill('Yes, the 23rd works. The quote is updated.');
    await btn(toni, 'Send reply').last().click();
    await expect(toni.page.getByText('Yes, the 23rd works.').filter({ visible: true }).first()).toBeVisible();
    await openQuote(toni);
    await expect(state(toni)).toContainText(saysChanged(toni));
    await main(toni).click();
    await copyLink(toni);
    await openQuote(toni);
    await expect(state(toni)).not.toContainText(saysChanged(toni));
    await onServer('her page has the new version, once', () => Number(link().version), 2);
    await toni.shot('told');
    await toni.reopen();
    await sees(toni, { noHome: [/^quote: asked/i] }, note);
  });
  await step('Q6 Rachel accepts: not without her name, not without the tick, and only once', async () => {
    const page = client.page;
    await page.reload();
    await expect(page.locator('.thread')).toContainText('The quote is updated.');
    await expect(page.getByTestId('quote-ticket')).toContainText(/23/);
    const total = money(await page.getByTestId('ticket-total').innerText());
    note(`  - she reads: total ${total}; ${(await page.getByTestId('accept-deposit').allInnerTexts()).join(' ') || 'no deposit'}`);
    expect(total).toBe(Number(quote().total));
    // The lime one: the bar's small "Accept" only goes to the form, and leaves once it is on screen.
    const accept = { click: () => page.getByRole('button', { name: 'Accept the quote', exact: true }).tap() };
    await accept.click();
    await expect(page.getByText('Type your full name to accept.')).toBeVisible();
    await page.locator('#acc-name').fill(CLIENT);
    await accept.click();
    await expect(page.getByText('Tick the box to confirm.')).toBeVisible();
    expect(link().status).not.toBe('accepted');
    await page.locator('#acc-check').check();
    await accept.click();
    await expect(page.getByText('Accepted. Thank you!').first()).toBeVisible();
    await client.shot('accepted');
    await page.reload();
    await expect(page.getByText('Accepted. Thank you!').first()).toBeVisible();
    await expect(page.locator('#acc-check')).toHaveCount(0);
    await expect(page.locator('li.step[data-state=now]')).toHaveCount(1);
    note(`  - then: ${(await page.locator('li.step').allInnerTexts()).join(' // ').replace(/\s+/g, ' ')}`);
    await onServer('accepted', () => [link().status, link().accepted_name], ['accepted', CLIENT]);
  });
  await step('Q7 Toni is told, the quote leads to the gig, and the two members are asked', async () => {
    // It comes over Home (2.0: nothing comes up by itself anywhere else), and leads to the quote.
    await toni.tab('Home');
    const card = toni.page.getByTestId('finance-attention').filter({ visible: true }).last();
    await expect(card).toContainText(toni.t('{name} accepted the quote', { name: CLIENT }), { ignoreCase: true });
    await toni.shot('accepted-card');
    await card.getByRole('button', { name: new RegExp(escapeRe(toni.t('Open the quote')), 'i') }).click();
    await expect(quotePage(toni)).toBeVisible();
    await expect(toni.page.getByText(new RegExp(escapeRe(toni.t('Accepted by {name}', { name: CLIENT })))).filter({ visible: true }).first()).toBeVisible();
    await toni.shot('accepted-quote');
    note(`  - the quote: ${await state(toni).innerText()} · ${await main(toni).innerText()}`);
    await main(toni).click();
    await onServer('one gig, on the 23rd, confirmed', () => gigs().map((g) => [g.status, g.event_date.slice(8, 10)]), [['confirmed', '23']]);
    // Closed as soon as the gig is on, the rest still on its way: the quote leads to it, and nobody is left out.
    await openQuote(toni);
    const steps = toni.page.getByTestId('quote-next-steps').filter({ visible: true }).last();
    await steps.getByRole('listitem').filter({ hasText: new RegExp(`^\\s*${escapeRe(toni.t('Gig'))}`) }).getByRole('button', { name: toni.t('Open', { context: 'verb' }), exact: true }).click();
    await toni.settle();
    await expect(eventDetail(toni)).toContainText(new RegExp(TITLE, 'i'));
    await onServer('still one gig', () => gigs().length, 1);
    // Opened once, the card does not come again; the notice stays in the Inbox.
    await toni.reopen();
    await sees(toni, { inbox: [/accepted/i], calendar: [TITLE] }, note);
    for (const p of [gian, marta]) await sees(p, { home: [new RegExp(`^rsvp:.*${TITLE}`, 'i')], calendar: [TITLE], bell: 'some' }, note);
  });
  await step('Q8 Marta can, Gian can’t, each from Home; Toni sees that somebody is missing', async () => {
    await answerOn(marta, await turnRow(marta, 'rsvp', new RegExp(TITLE, 'i')), "I'm in").click();
    await answerOn(gian, await turnRow(gian, 'rsvp', new RegExp(TITLE, 'i')), "I can't").click();
    await gian.settle();
    await gian.shot('cannot');
    // Asked once more, with a word for the band, where the app does.
    const sure = gian.page.getByRole('dialog').filter({ visible: true }).getByRole('button', { name: new RegExp(`^${escapeRe(gian.t("I can't"))}$`, 'i') });
    if (await sure.count()) await sure.last().click();
    await onServer('their answers', () => answers().filter((a) => a.who !== 'toni').map((a) => `${a.who} ${a.status}`), ['gian declined', 'marta confirmed']);
    for (const p of [gian, marta]) await sees(p, { noHome: [/^rsvp/] }, note);
    await toni.reopen();
    await sees(toni, { home: [new RegExp(`^out:.*Gian can't make it.*${TITLE}|^out:.*${TITLE}.*Gian can't make it`, 'i')] }, note);
  });
  await step('Q9 Toni asks a sub; Sam says yes on his phone, with no account', async () => {
    await toni.reopen();
    await openEvent(toni, TITLE);
    await eventDetail(toni).getByRole('button', { name: toni.t('Open lineup details') }).first().click();
    await toni.settle();
    // Beside Gian in the lineup: the gig's own page, under the sheet, has the same button.
    await toni.page.getByRole('group', { name: 'Gian Ferro', exact: true }).getByRole('button', { name: toni.t('Find a sub', { context: 'button' }), exact: true }).filter({ visible: true }).last().click();
    const row = toni.page.getByRole('dialog').filter({ hasText: toni.t('Find a sub') }).last().getByRole('listitem').filter({ hasText: 'Sam Oduya' });
    await expect(row).toBeVisible();
    await toni.shot('find-a-sub');
    await row.getByRole('button', { name: toni.t('Copy link'), exact: true }).first().click();
    const asked = () => sql<{ token: string; status: string }>(`select token, status from deputy_requests order by created_at desc`);
    await expect.poll(() => asked().length, { timeout: 20_000 }).toBe(1);
    const { p: sam } = await visitor('sam', new URL(await toni.page.evaluate(() => navigator.clipboard.readText()).then((s) => s.match(/https?:\/\/\S+/)?.[0] ?? '')).search.replace(/^/, '/deputy.html'), { size: [360, 740] });
    people.push(sam);
    await expect(sam.page.locator('body')).toContainText(new RegExp(TITLE, 'i'), { timeout: 30_000 });
    await sam.shot('asked');
    await sam.page.getByRole('button', { name: "I'm in" }).first().click();
    await onServer('Sam plays', () => asked().map((r) => r.status), ['available']);
    await toni.reopen();
    await sees(toni, { noHome: [/^(out|lineup)/], inbox: [/Sam Oduya/i] }, note);
    await openEvent(toni, TITLE);
    await expect(eventDetail(toni)).toContainText(/Sam/);
  });
  await step('Q10 Toni makes the rider, Marta finds it on the gig', async () => {
    await toni.reopen();
    await openEvent(toni, TITLE);
    await toni.page.getByRole('tab', { name: toni.t('RIDER & STAGE') }).click();
    await toni.settle();
    await btn(toni, 'CREATE RIDER').first().click();
    await toni.settle();
    await toni.shot('rider');
    await marta.reopen();
    await openEvent(marta, TITLE);
    await eventDetail(marta).getByRole('button', { name: `${marta.t('OPEN')}: ${marta.t('RIDER & STAGE')}` }).click();
    await marta.settle();
    await expect(marta.page.getByText(new RegExp(escapeRe(marta.t('Technical rider · v{version}', { version: '_' })).replace('_', '\\d+'), 'i')).filter({ visible: true }).first()).toBeVisible();
    await expect(btn(marta, 'CREATE RIDER')).toHaveCount(0);
  });
  await step('Q11 what the client pays is nowhere on the members’ gig', async () => {
    const total = Number(quote().total).toLocaleString('en-US');
    await marta.reopen();
    await openEvent(marta, TITLE);
    await expect(eventDetail(marta)).not.toContainText(total);
    // Gian said no: he finds it in the search, marked, and its sheet says who plays for him.
    await gian.reopen();
    await gian.tab('Calendar');
    await btn(gian, 'Search events').first().click();
    const search = gian.page.getByRole('dialog', { name: gian.t('Search events') });
    await search.getByRole('textbox').or(search.getByRole('searchbox')).first().fill(TITLE);
    const found = search.getByRole('button', { name: new RegExp(TITLE, 'i') });
    await expect(found).toContainText(gian.t("You can't make it"));
    await expect(search).not.toContainText(total);
    await found.click();
    const sheet = gian.page.getByRole('dialog').filter({ has: gian.page.getByTestId('declined-date') });
    await expect(sheet).toContainText(/Sam/);
    await expect(sheet).not.toContainText(total);
  });
  notices();
  expect(failed, 'steps that failed').toEqual([]);
});
