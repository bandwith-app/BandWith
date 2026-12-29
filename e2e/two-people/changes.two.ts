import { test, expect } from '@playwright/test';
import { eventDetail, eventOption, openEvent, openEventOptions, escapeRe } from '../support/flows';
import { editSheet, openEditor, saveSheet, sectionEdit } from '../support/event';
import { answerOn, closeInbox, inboxRows, openHome, openInbox, turnRow } from './sees';
import { asToni, BAND_ID, diary, notices, onServer, person, sql, type Person } from './people';

/**
 * Changes after somebody said yes, on two and three phones: one date of a weekly rehearsal refused,
 * a gig moved, and what a sub reads when the dress code and then the notes change.
 */
const GIG = 'Harbor Party';
const WEEKLY = 'Tuesday room';
const EVENT = 'e0000000-0000-4000-8000-000000000070';
const REH = 'e0000000-0000-4000-8000-000000000071';
const TONI = 'a0000000-0000-4000-8000-000000000001';
const GIAN = 'a0000000-0000-4000-8000-000000000002';
const MARTA = 'a0000000-0000-4000-8000-000000000003';
const SAM = 'a0000000-0000-4000-8000-000000000004';
const NY = "(now() AT TIME ZONE 'America/New_York')::date";
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const myAnswer = (event: string) => sql<{ status: string }>(`select status::text from event_members where event_id = '${event}' and user_id = '${MARTA}'`)[0]?.status;
const told = (who: string, event: string) => sql<{ type: string; title: string; body: string | null; read: boolean }>(`select type, title, body, read from notifications where user_id = '${who}' and data ->> 'event_id' = '${event}' order by created_at`);

test('what changes after a yes', async () => {
  asToni(`
    INSERT INTO events (id, band_id, title, event_type, event_date, start_time, end_time, status, venue_name, created_by)
      VALUES ('${EVENT}', '${BAND_ID}', '${GIG}', 'gig', ${NY} + 10, '20:00', '23:00', 'confirmed', 'Pier 9 Hall', '${TONI}');
    INSERT INTO events (id, band_id, title, event_type, event_date, start_time, end_time, status, venue_name, is_recurring, recurrence_rule, created_by)
      VALUES ('${REH}', '${BAND_ID}', '${WEEKLY}', 'rehearsal', ${NY} + 2, '19:00', '21:00', 'confirmed', 'Red Hook Room', true, '{"frequency":"weekly","interval":1}', '${TONI}');
    INSERT INTO event_members (event_id, user_id, status)
      VALUES ('${EVENT}', '${TONI}', 'confirmed'), ('${EVENT}', '${GIAN}', 'confirmed'), ('${EVENT}', '${MARTA}', 'pending'),
             ('${REH}', '${TONI}', 'confirmed'), ('${REH}', '${GIAN}', 'confirmed'), ('${REH}', '${MARTA}', 'confirmed')
      ON CONFLICT (event_id, user_id) DO UPDATE SET status = EXCLUDED.status;
    -- Sam: an account of his own, in a band of his own, and a sub of this one for the gig.
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
      VALUES ('00000000-0000-0000-0000-000000000000', '${SAM}', 'authenticated', 'authenticated', 'sam@two.test', extensions.crypt('two-people-local', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Sam Ortiz"}', now(), now(), '', '', '', '');
    INSERT INTO auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      VALUES (gen_random_uuid(), '${SAM}', '${SAM}', '{"sub":"${SAM}","email":"sam@two.test","email_verified":true}', 'email', now(), now(), now());
    INSERT INTO profiles (id, email, full_name, preferred_language, instrument) VALUES ('${SAM}', 'sam@two.test', 'Sam Ortiz', 'en', 'Drums')
      ON CONFLICT (id) DO UPDATE SET full_name = 'Sam Ortiz', preferred_language = 'en', instrument = 'Drums';
    SELECT set_config('request.jwt.claims', '{"sub":"${SAM}","role":"authenticated"}', true);
    INSERT INTO bands (id, name, created_by) VALUES ('b0000000-0000-4000-8000-000000000070', 'Sam Trio', '${SAM}');
    INSERT INTO band_members (band_id, user_id, role) VALUES ('b0000000-0000-4000-8000-000000000070', '${SAM}', 'admin') ON CONFLICT DO NOTHING;
    SELECT set_config('request.jwt.claims', '{"sub":"${TONI}","role":"authenticated"}', true);
    INSERT INTO band_deputies (id, band_id, name, instrument, email, user_id) VALUES ('d0000000-0000-4000-8000-000000000070', '${BAND_ID}', 'Sam Ortiz', 'Drums', 'sam@two.test', '${SAM}');
    INSERT INTO deputy_requests (band_id, event_id, deputy_id, deputy_name, status) VALUES ('${BAND_ID}', '${EVENT}', 'd0000000-0000-4000-8000-000000000070', 'Sam Ortiz', 'available');`);
  const people: Person[] = [];
  const { step, failed, note } = diary(() => people);
  const { p: toni } = await person('toni', 'toni@two.test');
  const { p: marta } = await person('marta', 'marta@two.test');
  const { p: sam } = await person('sam', 'sam@two.test');
  people.push(toni, marta, sam);
  const night = sql<{ d: string }>(`select (${NY} + 2)::text as d`)[0].d;

  await step('N1 Marta can’t make one date of the weekly rehearsal', async () => {
    await openEvent(marta, WEEKLY);
    await (await openEventOptions(marta)).getByRole('button', { name: marta.t('Drop out of this rehearsal') }).click();
    const ask = marta.page.getByRole('dialog', { name: marta.t('Which dates can’t you make?') });
    await marta.shot('which-dates');
    await ask.getByRole('button', { name: new RegExp(`\\b${Number(night.slice(8))}\\b`) }).first().click();
    await onServer('that date only', () => sql(`select night::text, answer::text from event_night_answers where user_id = '${MARTA}' and event_id = '${REH}'`), [{ night, answer: 'declined' }]);
    expect(myAnswer(REH), 'still in for the others').toBe('confirmed');
  });
  await step('N2 Toni sees it: on the date, and in his Inbox', async () => {
    await toni.reopen();
    await openInbox(toni);
    await toni.shot('inbox-one-date');
    note(`  - Toni was told: ${told(TONI, REH).map((n) => `${n.title} / ${n.body}`).join(' // ') || 'nothing'}`);
    await expect(inboxRows(toni).filter({ hasText: WEEKLY }).first()).toBeVisible();
    await closeInbox(toni);
    await openEvent(toni, WEEKLY);
    const said = toni.page.getByText(toni.t("Can't on {date}", { date: day(night) })).filter({ visible: true }).first();
    await said.scrollIntoViewIfNeeded();
    await expect(said).toBeVisible();
  });

  await step('M1 Marta says yes to the gig', async () => {
    await marta.reopen();
    await openHome(marta);
    const row = await turnRow(marta, 'rsvp', GIG);
    await answerOn(marta, row.first(), "I'm in").click();
    await onServer('her yes', () => myAnswer(EVENT), 'confirmed');
  });
  await step('M2 Toni moves the gig to tomorrow: Marta is asked again, with what changed', async () => {
    const was = sql<{ d: string }>(`select event_date::text as d from events where id = '${EVENT}'`)[0].d;
    await toni.reopen();
    await openEvent(toni, GIG);
    await eventOption(toni, 'Edit title, date & times');
    const sheet = editSheet(toni, 'Title, date & times');
    await sheet.locator('#ovw-date').click();
    await toni.settle();
    await toni.page.getByRole('button', { name: toni.t('Tomorrow'), exact: true }).filter({ visible: true }).last().click();
    await toni.settle();
    await toni.shot('the-new-day');
    await saveSheet(toni, sheet);
    await onServer('moved', () => sql(`select 1 from events where id = '${EVENT}' and event_date = ${NY} + 1`).length, 1);
    await onServer('she is asked again', () => myAnswer(EVENT) !== 'confirmed', true);
    const asked = told(MARTA, EVENT).filter((n) => !n.read);
    note(`  - Marta was asked: ${asked.map((n) => `${n.type} "${n.title}" "${n.body}"`).join(' // ')}`);
    await marta.reopen();
    await openHome(marta);
    const row = (await turnRow(marta, 'rsvp', GIG)).first();
    await expect(row).toBeVisible();
    await marta.shot('asked-again');
    note(`  - her row on Home: ${(await row.innerText()).replace(/\s+/g, ' ')}`);
    await openInbox(marta);
    const line = inboxRows(marta).filter({ hasText: GIG }).first();
    note(`  - her Inbox: ${(await line.innerText()).replace(/\s+/g, ' ')}`);
    await marta.shot('asked-in-the-inbox');
    await expect(line, 'the question says the day it was').toContainText(new RegExp(`${escapeRe(day(was))}|${escapeRe(day(was).replace(' ', ' 0'))}`));
    await closeInbox(marta);
    await openHome(marta);
    await answerOn(marta, (await turnRow(marta, 'rsvp', GIG)).first(), "I'm in").click();
    await onServer('her yes for the new day', () => myAnswer(EVENT), 'confirmed');
  });

  const forBand = async (change: (sheet: ReturnType<typeof editSheet>) => Promise<void>) => {
    await toni.reopen();
    await openEvent(toni, GIG);
    // With nothing in it yet, the part has only the way to fill it in.
    const add = eventDetail(toni).getByRole('button', { name: toni.t('Add sets, dress code, meal') });
    const sheet = await openEditor(toni, sectionEdit(toni, 'For the band').or(add), 'For the band');
    await change(sheet);
    await saveSheet(toni, sheet);
  };
  const samLines = () => sql<{ title: string; body: string | null }>(`select title, body from notifications where user_id = '${SAM}' and type = 'deputy_gig_changed' and data ->> 'kind' = 'details' and not coalesce(read, false)`);
  await step('D0 Sam, asked again about the new day, is still on', async () => {
    note(`  - the sub’s request after the move: ${JSON.stringify(sql(`select status from deputy_requests where event_id = '${EVENT}'`))}`);
    // His yes on his own page is the two-people "quote" evening's; here only its outcome.
    asToni(`UPDATE deputy_requests SET status = 'available' WHERE event_id = '${EVENT}';`);
  });
  await step('D1 Toni writes the dress code, then the notes: Sam, the sub, reads one line with both', async () => {
    await forBand((s) => s.getByLabel(toni.t('Dress code, in your words')).fill('All black, no logos'));
    await onServer('the dress code', () => sql(`select dress_code from events where id = '${EVENT}'`), [{ dress_code: 'All black, no logos' }]);
    await onServer('one line', () => samLines().length, 1);
    await forBand((s) => s.getByLabel(toni.t('Notes for the band')).fill('Park behind the pier.'));
    await onServer('still one line, saying both', () => samLines().map((n) => [/dress code/i.test(n.body ?? ''), /notes/i.test(n.body ?? '')]), [[true, true]]);
    await sam.reopen();
    await openInbox(sam);
    const rows = inboxRows(sam).filter({ hasText: GIG }).filter({ hasText: /dress code|notes/i });
    await sam.shot('sams-inbox');
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText(/dress code/i);
    await expect(rows).toContainText(/notes/i);
    note(`  - Sam reads: ${(await rows.innerText()).replace(/\s+/g, ' ')}`);
    await rows.locator('[data-card-primary]').click();
    await sam.settle();
    await sam.shot('what-the-line-opens');
    await expect(sam.page.getByText('All black, no logos').filter({ visible: true }).first()).toBeVisible();
    await expect(sam.page.getByText('Park behind the pier.').filter({ visible: true }).first()).toBeVisible();
  });
  await step('D2 Marta, on the lineup, reads the same once', async () => {
    await marta.reopen();
    await openInbox(marta);
    const rows = inboxRows(marta).filter({ hasText: GIG }).filter({ hasText: /dress code/i });
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText(/notes/i);
    await closeInbox(marta);
    await openEvent(marta, GIG);
    await expect(eventDetail(marta).getByText('All black, no logos').filter({ visible: true }).first()).toBeVisible();
  });

  notices();
  expect(failed, 'steps that failed').toEqual([]);
});
