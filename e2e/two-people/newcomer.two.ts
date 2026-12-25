import { test, expect } from '@playwright/test';
import { escapeRe, eventDetail, openCreate, openEvent, systemBack } from '../support/flows';
import { openChatTab } from '../support/hub';
import { BAND, BAND_ID, asToni, diary, notices, onServer, person, sql, visitor, type Person } from './people';

/** Someone new joins from an invite, then members and admins ask and answer: gig, poll, chat. */
const GIG = 'Harbor Party';
const TOKEN = 'f0000000-0000-4000-8000-0000000000aa';
const btn = (p: Person, name: string | RegExp) => p.page.getByRole('button', { name: typeof name === 'string' ? p.t(name) : name, exact: typeof name === 'string' }).filter({ visible: true });
const yes = (p: Person) => p.page.getByRole('radio', { name: p.t('GOING'), exact: true }).or(btn(p, 'ACCEPT'));
const no = (p: Person) => p.page.getByRole('radio', { name: p.t("CAN'T"), exact: true }).or(btn(p, 'DECLINE'));
const answer = (mail: string) => sql<{ status: string }>(`select em.status::text from event_members em join events e on e.id = em.event_id join profiles p on p.id = em.user_id where e.title = '${GIG}' and p.email = '${mail}'`)[0]?.status;
const chat = async (p: Person) => {
  await openChatTab(p);
  await btn(p, new RegExp(`^${escapeRe(BAND)}(,|$)`)).first().click();
  await expect(p.page.getByRole('textbox', { name: p.t('Message') })).toBeVisible();
  await p.settle();
};

test('a new person joins, and the band asks and answers', async () => {
  const people: Person[] = [];
  const { step, failed } = diary(() => people);
  const { p: toni } = await person('toni', 'toni@two.test', { tz: 'Europe/Madrid' });
  people.push(toni);
  const { p: marta } = await person('marta', 'marta@two.test');
  marta.role = 'member';
  people.push(marta);

  await step('J1 a new person opens an invite, makes an account and joins', async () => {
    asToni(`INSERT INTO band_invitations (band_id, email, role, status, token, invited_by, invitee_name, invitee_instrument, expires_at)
      VALUES ('${BAND_ID}', 'nora@two.test', 'member', 'pending', '${TOKEN}', 'a0000000-0000-4000-8000-000000000001', 'Nora Lane', 'Drums', now() + interval '6 days');`);
    const { p: nora } = await visitor('nora', `/?invite=${TOKEN}`);
    nora.role = 'member';
    people.push(nora);
    await btn(nora, 'Accept & continue').click({ timeout: 40_000 });
    await nora.page.getByPlaceholder(nora.t('Password'), { exact: true }).fill('two-people-local');
    await btn(nora, 'Continue').click();
    await expect(nora.page.getByRole('heading', { name: new RegExp(escapeRe(nora.t('Tell us about you')), 'i') }).first()).toBeVisible({ timeout: 30_000 });
    await nora.shot('about-you');
    await btn(nora, 'Continue').click();
    await nora.page.getByRole('button', { name: nora.t('Join {band}', { band: BAND }), exact: true }).click();
    await expect(btn(nora, 'Home').first()).toBeVisible({ timeout: 40_000 });
    await onServer('Nora is in', () => sql(`select 1 from band_members m join profiles p on p.id = m.user_id where p.email = 'nora@two.test' and m.band_id = '${BAND_ID}'`).length, 1);
    await onServer('her onboarding is saved', () => sql(`select o.path, o.completed_at is not null as done from onboarding_progress o join profiles p on p.id = o.user_id where p.email = 'nora@two.test'`), [{ path: 'joiner', done: true }]);
  });

  await step('R1 a gig asks everyone; Marta is asked on Home', async () => {
    asToni(`INSERT INTO events (id, band_id, title, event_type, event_date, start_time, end_time, status, created_by, venue, venue_name)
        VALUES ('e0000000-0000-4000-8000-000000000003', '${BAND_ID}', '${GIG}', 'gig', current_date + 5, '20:00', '23:00', 'confirmed', 'a0000000-0000-4000-8000-000000000001', 'Blue Lantern', 'Blue Lantern');
      INSERT INTO event_members (event_id, user_id, status) SELECT 'e0000000-0000-4000-8000-000000000003', user_id, 'pending' FROM band_members WHERE band_id = '${BAND_ID}' AND user_id <> 'a0000000-0000-4000-8000-000000000001'
        ON CONFLICT (event_id, user_id) DO UPDATE SET status = 'pending';`);
    await marta.reopen();
    await marta.shot('home-asked');
    await openEvent(marta, GIG);
    await expect(yes(marta).first()).toBeVisible();
    await expect(no(marta).first()).toBeVisible();
  });
  await step('R2 Marta says yes with no signal; it arrives once, and Toni sees it', async () => {
    await marta.offline(true);
    await yes(marta).first().click();
    await marta.settle();
    await marta.shot('yes-offline');
    expect(answer('marta@two.test')).toBe('pending');
    await marta.offline(false);
    await onServer('the yes', () => answer('marta@two.test'), 'confirmed', 60_000);
    await toni.reopen();
    await openEvent(toni, GIG);
    await expect(eventDetail(toni)).toContainText('Marta');
  });
  await step('R3 Nora says no: Toni is told once, by name', async () => {
    const nora = people[2];
    await nora.reopen();
    await openEvent(nora, GIG);
    await no(nora).first().click();
    await nora.settle();
    await nora.shot('no-tapped');
    const sure = nora.page.getByRole('dialog').getByRole('button', { name: /declin|can.t|send/i }).filter({ visible: true });
    if (await sure.count()) await sure.last().click();
    await onServer('the no', () => answer('nora@two.test'), 'declined', 40_000);
    await onServer('one notice', () => sql(`select 1 from notifications where user_id = 'a0000000-0000-4000-8000-000000000001' and (title || ' ' || body) ilike '%Nora%${GIG}%'`).length, 1);
  });
  await step('R4 after the no, the admin and a member read the same lineup count', async () => {
    const lines: string[] = [];
    for (const p of [toni, marta]) {
      await p.reopen();
      await openEvent(p, GIG);
      const line = eventDetail(p).getByText(/Lineup · \d+ of \d+ confirmed/).filter({ visible: true }).first();
      await line.scrollIntoViewIfNeeded();
      await p.shot('lineup-count');
      await expect(line).toContainText(/Nora .*can’t be there/);
      lines.push((await line.innerText()).toLowerCase());
    }
    expect(lines[0]).toBe(lines[1]);
  });

  // 324: the band is who is told, not who has opened the chat. Edge functions don't run here, so
  // the two calls send-push makes (who to tell, write their notices) are made on the database.
  await step('C0 Nora, who never opened the chat, gets the notice of a band message', async () => {
    const nora = people[2];
    const row = () => sql(`select 1 from chat_participants cp join chats c on c.id = cp.chat_id join profiles p on p.id = cp.user_id where p.email = 'nora@two.test' and c.type = 'band' and c.band_id = '${BAND_ID}'`).length;
    expect(row(), 'Nora has never opened the chat').toBe(0);
    await marta.reopen();
    await chat(marta);
    await marta.page.getByRole('textbox', { name: marta.t('Message') }).fill('Load in at six');
    await btn(marta, 'Send message').or(btn(marta, 'Send')).first().click();
    await onServer('Nora has the chat now', row, 1);
    const [m] = sql<{ id: string; chat: string; sender: string }>(`select id, chat_id as chat, sender_id as sender from messages where content = 'Load in at six'`);
    const told = sql<{ mail: string }>(`select p.email as mail from unnest(bw_chat_recipient_ids('${m.chat}', '${m.sender}')) u join profiles p on p.id = u order by 1`).map((r) => r.mail);
    console.log(`told: ${told.join(', ')}`);
    expect(told).toContain('nora@two.test');
    sql(`select n.* from bw_write_chat_notices('${m.id}', (select jsonb_agg(jsonb_build_object('user_id', u, 'type', 'chat_message', 'title', 'Marta', 'body', 'Load in at six', 'data', jsonb_build_object('chat_id', '${m.chat}', 'message_id', '${m.id}'))) from unnest(bw_chat_recipient_ids('${m.chat}', '${m.sender}')) u)) n`);
    await onServer('her notice', () => sql(`select 1 from notifications n join profiles p on p.id = n.user_id where p.email = 'nora@two.test' and n.data->>'message_id' = '${m.id}'`).length, 1);
    await nora.reopen();
    await openChatTab(nora);
    await expect(btn(nora, new RegExp(`^${escapeRe(BAND)}(,|$)`)).first()).toContainText('Load in at six', { timeout: 15_000 });
    await nora.shot('told-without-opening');
  });

  await step('C1 a member writes in the chat: everyone gets it live', async () => {
    const nora = people[2];
    for (const p of [toni, marta, nora]) { await p.reopen(); await chat(p); }
    await nora.page.getByRole('textbox', { name: nora.t('Message') }).fill('Hi all, Nora here');
    await btn(nora, 'Send message').or(btn(nora, 'Send')).first().click();
    for (const p of [toni, marta]) {
      await expect(p.page.getByText('Hi all, Nora here').first()).toBeVisible({ timeout: 15_000 });
      // Arrived live, and it says who wrote it.
      await expect(p.page.getByText(/^Nora Lane/).filter({ visible: true }).first()).toBeVisible();
    }
  });

  await step('P1 Toni asks for a rehearsal date with a poll', async () => {
    await toni.reopen();
    await openCreate(toni, 'New rehearsal');
    await toni.page.getByRole('radio', { name: toni.t('Poll availability') }).click();
    await toni.page.getByRole('textbox', { name: toni.t('Poll title'), exact: true }).filter({ visible: true }).first().fill('Extra night');
    await btn(toni, 'Next week').click();
    await btn(toni, 'Add selected days to poll').click();
    await toni.settle();
    await toni.shot('poll-ready');
    await toni.page.getByRole('button', { name: /^publish poll/i }).filter({ visible: true }).last().click();
    await onServer('the poll', () => sql(`select 1 from rehearsal_polls where title = 'Extra night'`).length, 1);
    await onServer('the notice names it', () => sql(`select distinct title from notifications where type = 'rehearsal_poll'`), [{ title: 'Vote on "Extra night"' }]);
    await systemBack(toni).catch(() => {});
  });
  await step('P2 Marta votes from Home; Toni locks the date; it is in both calendars', async () => {
    await marta.reopen();
    await marta.shot('home-poll');
    await btn(marta, /^Vote: /).first().click();
    const sheet = marta.page.getByRole('dialog').filter({ hasText: 'Extra night' }).or(marta.page.locator('[role="dialog"][aria-labelledby="poll-vote-title"]')).first();
    await sheet.locator('[aria-pressed]').filter({ hasText: /\d/, visible: true }).first().click();
    await marta.settle();
    await marta.shot('voted');
    await onServer('a vote', () => sql(`select 1 from rehearsal_poll_votes v join profiles p on p.id = v.user_id where p.email = 'marta@two.test'`).length > 0, true);
    await toni.reopen();
    await toni.shot('home-poll');
    await toni.tab('Calendar');
    await btn(toni, /^Details · Lock in/).first().click();
    await toni.settle();
    await toni.shot('poll-details');
    await btn(toni, 'Lock in').first().click();
    await toni.settle();
    await toni.page.waitForTimeout(1_000);
    await toni.shot('lock-in');
    // Above the tab bar: the button is what is under its own lower edge.
    await expect.poll(() => btn(toni, 'Confirm rehearsal').evaluate((b) => {
      const r = b.getBoundingClientRect();
      return b.contains(document.elementFromPoint(r.x + r.width / 2, r.bottom - 4));
    })).toBe(true);
    await btn(toni, 'Confirm rehearsal').click();
    await onServer('locked', () => sql(`select 1 from events where title = 'Extra night'`).length, 1);
    for (const p of [toni, marta]) {
      await p.reopen();
      await openEvent(p, 'Extra night');
    }
  });
  await step('M1 a member sees no money and no admin buttons on the gig', async () => {
    await marta.reopen();
    await openEvent(marta, GIG);
    await expect(btn(marta, 'Add expense')).toHaveCount(0);
    await expect(eventDetail(marta)).not.toContainText(/FEE & PAYOUTS/);
  });
  notices();
  expect(failed, 'steps that failed').toEqual([]);
});
