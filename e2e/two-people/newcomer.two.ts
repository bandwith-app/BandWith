import { appendFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { escapeRe, eventDetail, offerNextWeek, openEvent, openPollBuilder, pollTitle, systemBack } from '../support/flows';
import { openChatTab } from '../support/hub';
import { BAND, BAND_ID, OUT, asToni, diary, notices, onServer, person, sql, visitor, type Person } from './people';

/** Someone new joins from an invite, then members and admins ask and answer: gig, poll, chat. */
const GIG = 'Harbor Party';
const TOKEN = 'f0000000-0000-4000-8000-0000000000aa';
const btn = (p: Person, name: string | RegExp) => p.page.getByRole('button', { name: typeof name === 'string' ? p.t(name) : name, exact: typeof name === 'string' }).filter({ visible: true });
const yes = (p: Person) => p.page.getByRole('radio', { name: p.t("I'm in"), exact: true }).filter({ visible: true }).or(btn(p, "I'm in"));
const no = (p: Person) => p.page.getByRole('radio', { name: p.t("I can't"), exact: true }).filter({ visible: true }).or(btn(p, "I can't"));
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
  // Without migration 324: does the app's own send tell someone who never opened the chat? It adds
  // the band (or the lineup) to chat_participants before the message, then asks send-push to tell
  // them. Edge functions don't run here: the request the app makes is read off the sender's phone,
  // and send-push's two database calls are made with it.
  for (const [kind, who] of [['band', 'admin'], ['band', 'member'], ['event', 'admin'], ['event', 'member']] as const) {
    const label = `C0 Nora never opened the ${kind === 'band' ? 'band' : 'gig'} chat; ${who === 'admin' ? 'an admin' : 'a member'} writes`;
    await step(label, async () => {
      const from = who === 'admin' ? toni : marta;
      const nora = people[2];
      const noraId = sql<{ id: string }>(`select id from profiles where email = 'nora@two.test'`)[0].id;
      const chatId = () => sql<{ id: string }>(`select id from chats where type = '${kind}' and ${kind === 'band' ? `band_id = '${BAND_ID}'` : `event_id = 'e0000000-0000-4000-8000-000000000003'`}`)[0]?.id;
      await from.reopen();
      if (kind === 'band') await chat(from);
      else {
        await openEvent(from, GIG);
        // The admin's page has a button, a member's a tile: the same words.
        await from.page.getByRole('button', { name: new RegExp(`^${from.t('Event chat')}$`, 'i') }).filter({ visible: true }).first().click();
        await expect(from.page.getByRole('textbox', { name: from.t('Message') })).toBeVisible({ timeout: 20_000 });
        await from.settle();
      }
      const id = chatId()!;
      // Opening may have added her already: back to never having opened it.
      asToni(`DELETE FROM chat_participants WHERE chat_id = '${id}' AND user_id = '${noraId}';`);
      const row = () => sql<{ last_read_at: string | null }>(`select last_read_at from chat_participants where chat_id = '${id}' and user_id = '${noraId}'`);
      expect(row(), 'no row before the message').toHaveLength(0);
      const text = `${kind} from ${who}`;
      const asked = from.page.waitForRequest((r) => r.method() === 'POST' && r.url().includes('/functions/v1/send-push'), { timeout: 30_000 });
      await from.page.getByRole('textbox', { name: from.t('Message') }).fill(text);
      await btn(from, 'Send message').or(btn(from, 'Send')).first().click();
      const request = (await asked).postDataJSON() as { user_ids: string[] };
      const [m] = sql<{ id: string; sender: string }>(`select id, sender_id as sender from messages where content = '${text}'`);
      // What send-push does with it: who of those asked may be told, then their notices.
      const to = `(select u from unnest(bw_chat_recipient_ids('${id}', '${m.sender}')) u where u = any('{${request.user_ids.join(',')}}'::uuid[]))`;
      const told = sql<{ u: string }>(`select u from ${to} t`).map((r) => r.u);
      sql(`select n.* from bw_write_chat_notices('${m.id}', (select jsonb_agg(jsonb_build_object('user_id', u, 'type', 'chat_message', 'title', 'New message', 'body', '${text}', 'data', jsonb_build_object('chat_id', '${id}', 'message_id', '${m.id}'))) from ${to} t)) n`);
      const notice = sql(`select 1 from notifications where user_id = '${noraId}' and data->>'message_id' = '${m.id}'`).length;
      const [{ icon }] = sql<{ icon: number }>(`select bw_icon_unread('${noraId}', '${id}') as icon`);
      const [{ total }] = sql<{ total: number }>(`select count(*)::int as total from messages where chat_id = '${id}'`);
      console.log(`${label}: app asked for Nora ${request.user_ids.includes(noraId)}, told ${told.includes(noraId)}, notice ${notice}, row ${JSON.stringify(row())}, icon ${icon} of ${total} messages`);
      appendFileSync(`${OUT}/diary.md`, `  - app asked for Nora ${request.user_ids.includes(noraId)}, told ${told.includes(noraId)}, notice ${notice}, row ${JSON.stringify(row())}, icon ${icon} of ${total} messages in the chat\n`);
      expect(request.user_ids, 'the app asks to tell Nora').toContain(noraId);
      expect(told).toContain(noraId);
      expect(notice).toBe(1);
      await nora.reopen();
      await openChatTab(nora);
      await expect(nora.page.getByText(text).first()).toBeVisible({ timeout: 15_000 });
      await nora.shot('told');
    });
  }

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
      if (p === toni) {
        const head = eventDetail(p).getByRole('heading', { name: /^Lineup · \d+\/\d+$/i }).filter({ visible: true }).first();
        await head.scrollIntoViewIfNeeded();
        await p.shot('lineup-count');
        // Who can't is named, with the answer beside.
        await expect(eventDetail(p).getByRole('region', { name: p.t('Lineup'), exact: true })).toContainText(/Nora Lane[\s\S]*(declined|can.t)/i);
        lines.push((await head.innerText()).match(/\d+\D+\d+/)![0].match(/\d+/g)!.join('/'));
      } else {
        // Who plays reads it on a tile: "1 of 3 going".
        const tile = eventDetail(p).getByRole('button', { name: /^Lineup \d+ of \d+ going/i }).filter({ visible: true }).first();
        lines.push((await tile.innerText()).match(/\d+/g)!.join('/'));
        await tile.click();
        await p.settle();
        await p.shot('lineup-count');
        await expect(p.page.getByRole('dialog').filter({ hasText: 'Nora Lane' }).last()).toContainText(/Nora Lane[\s\S]*(declined|can.t|out)/i);
      }
    }
    expect(lines[0]).toBe(lines[1]);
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
    await openPollBuilder(toni);
    await pollTitle(toni).fill('Extra night');
    await offerNextWeek(toni, [0, 1, 2, 3, 4]);
    await toni.shot('poll-ready');
    await btn(toni, 'Publish poll').last().click();
    await onServer('the poll', () => sql(`select 1 from rehearsal_polls where title = 'Extra night'`).length, 1);
    await onServer('the notice names it', () => sql(`select distinct title from notifications where type = 'rehearsal_poll'`), [{ title: 'Vote on "Extra night"' }]);
    await systemBack(toni).catch(() => {});
  });
  await step('P2 Marta votes from Home; Toni locks the date; it is in both calendars', async () => {
    await marta.reopen();
    await marta.shot('home-poll');
    await marta.page.locator('[data-turn="vote"] [data-card-primary]').filter({ visible: true }).first().click();
    const sheet = marta.page.getByRole('dialog').filter({ has: marta.page.locator('#poll-vote-title') });
    await sheet.locator('[aria-pressed]').filter({ hasText: /\d/, visible: true }).first().click();
    await marta.settle();
    await marta.shot('voted');
    await onServer('a vote', () => sql(`select 1 from rehearsal_poll_votes v join profiles p on p.id = v.user_id where p.email = 'marta@two.test'`).length > 0, true);
    await toni.reopen();
    await toni.shot('home-poll');
    await toni.page.locator('[data-turn="vote"], [data-turn="lock"]').filter({ hasText: 'Extra night', visible: true }).first().locator('[data-card-primary]').first().click();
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
    // Closed at once, maybe before the band is told: the app tells them when it opens again, once each.
    await toni.reopen();
    await openEvent(toni, 'Extra night');
    const told = () => sql<{ email: string }>(`select p.email from notifications n join profiles p on p.id = n.user_id where n.type = 'rehearsal_poll_finalized' order by 1`).map((r) => r.email);
    await onServer('the others are told', () => told().length > 0 && !told().includes('toni@two.test'), true);
    await toni.reopen();
    expect(new Set(told()).size, 'once each').toBe(told().length);
    await marta.reopen();
    await openEvent(marta, 'Extra night');
  });
  await step('M1 a member sees no money and no admin buttons on the gig', async () => {
    await marta.reopen();
    await openEvent(marta, GIG);
    await expect(btn(marta, 'Add expense')).toHaveCount(0);
    await expect(eventDetail(marta)).not.toContainText(/MONEY/);
  });
  notices();
  expect(failed, 'steps that failed').toEqual([]);
});
