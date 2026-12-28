import { test, expect, type Locator } from '@playwright/test';
import { eventDetail, escapeRe, offerNextWeek, openPollBuilder, rehearsalPlace, pollTitle } from '../support/flows';
import { howToStart, makeBand } from '../support/arrival';
import { closeInbox, inboxRows, litBy, look, openInbox, openNotice, sees, turnRow } from './sees';
import { asPerson, diary, notices, onServer, sql, visitor, type Person } from './people';

/**
 * A new band's first week, on three phones: Ada makes the band and invites two people, they join from the
 * link, the three find a rehearsal date with a poll, and one of them changes her mind.
 * After every step each of the three is asked what they see on Home, in the Inbox and in the Calendar.
 */
const BAND = 'Late Ferry';
const REHEARSAL = 'First rehearsal';
const STUDIO = 'Red Hook Rehearsal Room';
const ADA = 'ada@two.test';
const btn = (p: Person, name: string | RegExp) => p.page.getByRole('button', { name: typeof name === 'string' ? p.t(name) : name, exact: typeof name === 'string' }).filter({ visible: true });
const bandId = () => sql<{ id: string }>(`select id from bands where name = '${BAND}'`)[0]?.id;
const members = () => sql<{ n: number }>(`select count(*)::int as n from band_members where band_id = '${bandId()}' and is_active`)[0]?.n;
const token = (mail: string) => sql<{ token: string }>(`select token from band_invitations where band_id = '${bandId()}' and email = '${mail}' and status = 'pending'`)[0]?.token;
const answers = () =>
  Object.fromEntries(sql<{ who: string; status: string }>(`select split_part(p.email, '@', 1) as who, em.status::text from event_members em join events e on e.id = em.event_id join profiles p on p.id = em.user_id where e.title = '${REHEARSAL}'`).map((r) => [r.who, r.status]));
/** The three days offered, as the server has them: "24" for Nov 24. */
const days = () => sql<{ d: string }>(`select o.proposed_date::text as d from rehearsal_poll_options o join rehearsal_polls p on p.id = o.poll_id where p.title = '${REHEARSAL}' order by 1`).map((r) => String(Number(r.d.slice(8, 10))));
const votes = (mail: string) => sql(`select 1 from rehearsal_poll_votes v join profiles p on p.id = v.user_id where p.email = '${mail}'`).length;

/** A date of the poll, by its number ("5" beside "8 PM": the pad's whole text reads 58). */
const pad = (p: Person, inside: Locator, day: string) => inside.locator('[aria-pressed]').filter({ has: p.page.getByText(day, { exact: true }) }).first();

/** From the link to Home: an account, who you are, in the band. */
async function join(p: Person, name: string, plays: string) {
  await btn(p, 'Accept & continue').click({ timeout: 40_000 });
  await p.page.getByPlaceholder(p.t('Password'), { exact: true }).fill('two-people-local');
  await p.shot('make-an-account');
  await btn(p, 'Continue').click();
  await expect(p.page.getByRole('heading', { name: new RegExp(escapeRe(p.t('Tell us about you')), 'i') }).first()).toBeVisible({ timeout: 30_000 });
  const field = p.page.getByPlaceholder(p.t('Your name'), { exact: true }).filter({ visible: true }).first();
  if (await field.isVisible()) await field.fill(name);
  await btn(p, plays).first().click();
  await p.shot('about-you');
  await p.page.getByRole('button', { name: p.t('Join {band}', { band: BAND }), exact: true }).click();
  await expect(btn(p, 'Home').first()).toBeVisible({ timeout: 40_000 });
  await p.settle();
}

test('a new band: made, joined, and its first rehearsal agreed', async () => {
  const people: Person[] = [];
  const { step, failed, note } = diary(() => people);
  let ada!: Person;
  let ben!: Person;
  let cleo!: Person;

  await step('A1 Ada makes an account and the band', async () => {
    ({ p: ada } = await visitor('ada', '/?start=signup'));
    people.push(ada);
    await ada.page.getByPlaceholder(ada.t('Your name'), { exact: true }).fill('Ada Moss');
    await ada.page.getByPlaceholder('you@email.com', { exact: true }).fill(ADA);
    await ada.page.getByPlaceholder(ada.t('Password'), { exact: true }).fill('two-people-local');
    await btn(ada, 'Continue').click();
    await expect(howToStart(ada)).toBeVisible({ timeout: 40_000 });
    await ada.shot('how-do-you-start');
    await makeBand(ada, BAND);
    await onServer('the band and its admin', () => sql(`select m.role::text from band_members m join profiles p on p.id = m.user_id where p.email = '${ADA}'`), [{ role: 'admin' }]);
    await expect(ada.page.getByTestId('get-started').filter({ visible: true }).first()).toBeVisible();
    await sees(ada, { noHome: [/./], noCalendar: [/./] }, note);
  });

  await step('A2 she invites Ben and Cleo from Home', async () => {
    await ada.tab('Home');
    await btn(ada, new RegExp(`^${escapeRe(ada.t('Invite'))}: ${escapeRe(ada.t('Invite the band'))}$`)).first().click();
    await ada.settle();
    await ada.shot('band-members');
    const field = ada.page.getByPlaceholder(ada.t('Name or email address…'));
    // Home opens the band's link; one person by email is a row in it.
    await ada.page.getByRole('button', { name: ada.t('One person by email') }).filter({ visible: true }).first().click();
    for (const mail of ['ben@two.test', 'cleo@two.test']) {
      await field.fill(mail);
      await ada.page.getByRole('button', { name: ada.t('Invite {name}', { name: mail }) }).filter({ visible: true }).first().click();
      await onServer(`the invitation of ${mail}`, () => !!token(mail), true);
      // No mail server here: it says so, and gives the invite to share.
      await expect(ada.page.getByText(ada.t('Invite code · {name}', { name: mail }))).toBeVisible();
      await ada.shot(`invited-${mail.split('@')[0]}`);
    }
    await ada.reopen();
    await expect(ada.page.getByText(ada.t('{count} invites sent · waiting for them to join', { count: 2 })).first()).toBeVisible();
  });
  await step('A2 (if the invitations were not made, they are made on the server, so the others can be tried)', async () => {
    for (const mail of ['ben@two.test', 'cleo@two.test'])
      if (!token(mail)) {
        note(`  - ${mail}: invited on the server`);
        asPerson(ADA, `INSERT INTO band_invitations (band_id, email, role, status, invited_by, expires_at) SELECT '${bandId()}', '${mail}', 'member', 'pending', auth.uid(), now() + interval '6 days';`);
      }
  });

  await step('A3 Ben opens his link, makes an account and is in', async () => {
    ({ p: ben } = await visitor('ben', `/?invite=${token('ben@two.test')}`, { size: [412, 915] }));
    ben.role = 'member';
    people.push(ben);
    await join(ben, 'Ben Ortiz', 'Bass');
    await onServer('Ben is in', members, 2);
    await sees(ben, { noHome: [/./], noCalendar: [/./], bell: 'none' }, note);
    await sees(ada, { inbox: ['Ben Ortiz'] }, note);
  });
  await step('A4 Cleo too, on an iPhone in Italian', async () => {
    ({ p: cleo } = await visitor('cleo', `/?invite=${token('cleo@two.test')}`, { engine: 'webkit', size: [393, 852], lang: 'it' }));
    cleo.role = 'member';
    people.push(cleo);
    await join(cleo, 'Cleo Park', 'Vocals');
    await onServer('Cleo is in', members, 3);
    await sees(cleo, { noHome: [/./], noCalendar: [/./], bell: 'none' }, note);
    await sees(ada, { inbox: ['Cleo Park', 'Ben Ortiz'] }, note);
    // Everybody is told of a new member, who joined before too.
    await sees(ben, { inbox: ['Cleo Park'] }, note);
  });

  await step('B1 Ada doesn’t know the day: she asks the band for three', async () => {
    await ada.reopen();
    await openPollBuilder(ada);
    await pollTitle(ada).fill(REHEARSAL);
    await rehearsalPlace(ada).fill(STUDIO);
    await offerNextWeek(ada, [1, 2, 3]);
    await ada.shot('poll-ready');
    await btn(ada, 'Publish poll').last().click();
    // Closed as soon as it is there, maybe before its dates are saved and the band is asked: done when the app opens again.
    await onServer('the poll', () => sql(`select 1 from rehearsal_polls where title = '${REHEARSAL}'`).length, 1);
    await ada.reopen();
    await onServer('three dates', () => days().length, 3);
    await onServer('the two are asked, once each', () => sql<{ who: string }>(`select split_part(p.email, '@', 1) as who from notifications n join profiles p on p.id = n.user_id where n.type = 'rehearsal_poll' order by 1`).map((r) => r.who), ['ben', 'cleo']);
    // Nothing reloaded: it arrives by itself.
    for (const p of [ben, cleo]) await sees(p, { home: [new RegExp(`^vote: .*${REHEARSAL}`, 'i')], inbox: [new RegExp(`^poll\\*?: .*${REHEARSAL}`, 'i')], bell: 'some' }, note);
    await sees(ada, { home: [new RegExp(`^(vote|lock): .*${REHEARSAL}`, 'i')] }, note);
    expect(answers(), 'nobody is in a rehearsal that has no date').toEqual({});
  });
  await step('B2 Ben votes on Home, on the row itself', async () => {
    const [one, two] = days();
    await ben.tab('Home');
    const row = await turnRow(ben, 'vote', REHEARSAL);
    for (const d of [one, two]) await pad(ben, row, d).click();
    await row.getByRole('button', { name: ben.t('Done'), exact: true }).click();
    await onServer('his two votes', () => votes('ben@two.test'), 2);
    await sees(ben, { noHome: [REHEARSAL], noInbox: [/^poll/] }, note);
    await sees(cleo, { home: [REHEARSAL] }, note);
  });
  await step('B3 Cleo votes from the notice in the Inbox', async () => {
    const [, two, three] = days();
    await openNotice(cleo, REHEARSAL);
    const sheet = cleo.page.getByRole('dialog').filter({ has: cleo.page.locator('#poll-vote-title') });
    for (const d of [two, three]) await pad(cleo, sheet, d).click();
    await cleo.shot('voted');
    await onServer('her two votes', () => votes('cleo@two.test'), 2);
    await cleo.reopen();
    await sees(cleo, { noHome: [REHEARSAL], noInbox: [/^poll/] }, note);
    await sees(ada, { home: [new RegExp(REHEARSAL, 'i')] }, note);
  });
  await step('B4 Ada locks in the day two of them can', async () => {
    const [, two] = days();
    await ada.tab('Home');
    await (await turnRow(ada, 'vote', REHEARSAL)).or(await turnRow(ada, 'lock', REHEARSAL)).first().locator('[data-card-primary]').first().click();
    await ada.settle();
    await ada.shot('the-votes');
    const sheet = ada.page.getByRole('dialog').filter({ has: ada.page.locator('#poll-vote-title') });
    // The day most people can says so.
    await expect(sheet.getByText(ada.t('Top pick'))).toHaveCount(1);
    // The button of that day: each date has its own.
    await sheet.locator('div').filter({ has: ada.page.getByText(ada.t('Top pick')) }).filter({ has: ada.page.getByRole('button', { name: ada.t('Lock in'), exact: true }) }).last().getByRole('button', { name: ada.t('Lock in'), exact: true }).click();
    await ada.settle();
    await ada.shot('lock-in');
    await btn(ada, 'Confirm rehearsal').click();
    await onServer('the rehearsal, on that day', () => sql<{ d: string }>(`select extract(day from event_date)::int::text as d from events where title = '${REHEARSAL}'`), [{ d: two }]);
    // Its lineup is a second write, a moment after the day.
    await onServer('who voted for the day is in, and is not asked twice', answers, { ada: 'confirmed', ben: 'confirmed', cleo: 'confirmed' });
    // Closed at once, maybe before the others are told: the app tells them when it opens again.
    await ada.reopen();
    const said = () => sql<{ body: string }>(`select body from notifications where type = 'rehearsal_poll_finalized'`).map((r) => r.body);
    await onServer('the two others are told, once each', () => said().length, 2);
    const told = said();
    for (const words of told) expect(words, 'the day in the notice').toMatch(new RegExp(`(^|\\D)${two}(\\D|$)`));
    const day = sql<{ d: string }>(`select event_date::text as d from events where title = '${REHEARSAL}'`)[0].d;
    for (const p of people) await sees(p, { calendar: [new RegExp(`${day} .*${REHEARSAL}`, 'i')], noHome: [new RegExp(`^(vote|lock|rsvp)`)] }, note);
    for (const p of [ben, cleo]) await sees(p, { inbox: [REHEARSAL], noInbox: [/^(poll|ask)/], bell: 'some' }, note);
  });
  await step('B5 the notice opens the rehearsal, with its place', async () => {
    await openNotice(ben, new RegExp(REHEARSAL, 'i'));
    await expect(eventDetail(ben)).toContainText(new RegExp(REHEARSAL, 'i'));
    await expect(eventDetail(ben)).toContainText(new RegExp(STUDIO, 'i'));
    await expect(eventDetail(ben).getByTestId('rsvp-answer').filter({ visible: true }).first()).toContainText(ben.t("You're in"));
    await ben.shot('rehearsal');
  });

  await step('C1 Cleo changes her mind on the rehearsal’s page', async () => {
    await cleo.reopen();
    await cleo.tab('Calendar');
    await cleo.page.getByTestId('date-row').filter({ hasText: new RegExp(REHEARSAL, 'i'), visible: true }).first().getByRole('button').first().click();
    await cleo.settle();
    await eventDetail(cleo).getByRole('button', { name: cleo.t('Change'), exact: true }).filter({ visible: true }).first().click();
    await cleo.shot('change');
    await cleo.page.getByRole('radio', { name: cleo.t("I can't"), exact: true }).filter({ visible: true }).first().click();
    await onServer('her no', () => answers().cleo, 'declined', 40_000);
    await cleo.reopen();
    // Out, and still there to come back to; nothing asks her again.
    await sees(cleo, { calendar: [cleo.t("You can't make it")], noHome: [/^rsvp/] }, note);
  });
  await step('C2 Ada is told once, by name, and the notice opens the lineup', async () => {
    const told = () => sql<{ who: string }>(`select p.email as who from notifications n join profiles p on p.id = n.user_id where n.type = 'member_dropped_out' order by 1`).map((r) => r.who);
    await onServer('who is told', told, [ADA]);
    await sees(ada, { inbox: ['Cleo'], bell: 'some' }, note);
    const what = await litBy(ada, () => openNotice(ada, /Cleo.*(can’t|can't|out)|(can’t|can't|out).*Cleo/i));
    note(`  - lit on arrival: ${what.join(' // ')}`);
    await ada.shot('told-of-the-no');
    expect(what.join(' '), 'what is lit names her').toMatch(/Cleo/i);
    await expect(eventDetail(ada)).toContainText(/Cleo/);
  });
  await step('C3 she can after all: one tap on the date in her Calendar', async () => {
    await cleo.tab('Calendar');
    await cleo.page.getByTestId('change-answer').filter({ visible: true }).first().click();
    await onServer('her yes', () => answers().cleo, 'confirmed', 60_000);
    await ada.reopen();
    await sees(cleo, { calendar: [cleo.t("You're in")] }, note);
    await sees(ada, { calendar: [new RegExp(`${REHEARSAL}.*3 of 3`, 'i')] }, note);
  });
  await step('C4 everything read: each Inbox opens, and the bells are quiet', async () => {
    for (const p of people) {
      await p.reopen();
      await openInbox(p);
      const all = btn(p, 'Mark all read');
      if (await all.count()) await all.first().click();
      await expect(inboxRows(p).first()).toBeVisible();
      await p.shot('inbox');
      await closeInbox(p);
      const now = await look(p);
      expect(now.bell, `${p.who}'s bell`).toBe(0);
      expect(now.home, `${p.who}'s Home`).toEqual([]);
    }
  });
  notices();
  expect(failed, 'steps that failed').toEqual([]);
});
