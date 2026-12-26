import { test, expect } from '@playwright/test';
import { escapeRe, openEvent, eventDetail } from '../support/flows';
import { hubRow, openHub } from '../support/hub';
import { editOpenSong, openRepertoire, openSong, openSongOptions, saveSongSection, songEditor, songPage } from '../support/songs';
import { answerOn, sees, turnRow } from './sees';
import { BAND, BAND_ID, asToni, diary, notices, onServer, person, sql, type Person } from './people';

/**
 * One person, two bands, two devices: Gian is an admin of The Test Pair and a member of Harbor Five, on a
 * phone and on a tablet. The phone loses the signal halfway; nothing is lost, doubled or written in the
 * wrong band. At the end he leaves Harbor Five and keeps his own copy of its song.
 */
const OTHER = 'Harbor Five';
const OTHER_ID = 'b0000000-0000-4000-8000-000000000002';
const GIAN = 'a0000000-0000-4000-8000-000000000002';
const GIG = 'Pier Lights Party';
const REHEARSAL = 'Tuesday Rehearsal';
const THEIR_SONG = 'Lighthouse Waltz';
const DAY = (n: number) => `(now() at time zone 'America/New_York')::date + ${n}`;
const btn = (p: Person, name: string | RegExp) => p.page.getByRole('button', { name: typeof name === 'string' ? p.t(name) : name, exact: typeof name === 'string' }).filter({ visible: true });
const answer = (title: string) => sql<{ status: string }>(`select em.status from event_members em join events e on e.id = em.event_id where e.title = '${title}' and em.user_id = '${GIAN}'`).map((r) => r.status);
const songsNamed = (title: string) => sql<{ band: string }>(`select coalesce(b.name, '') as band from songs s join bands b on b.id = s.band_id where s.title = '${title}' order by 1`).map((r) => r.band);
const header = (p: Person) => btn(p, new RegExp(escapeRe(p.t('Switch band')), 'i')).first();

async function toBand(p: Person, name: string) {
  await p.tab('Home');
  if ((await header(p).innerText()).toLowerCase().includes(name.toLowerCase())) return;
  await header(p).click();
  const list = p.page.getByRole('dialog', { name: p.t('Your bands') });
  await expect(list).toBeVisible();
  await p.settle();
  await list.getByRole('button', { name: new RegExp(escapeRe(name), 'i') }).first().click();
  await expect(header(p)).toContainText(new RegExp(escapeRe(name), 'i'), { timeout: 20_000 });
  await p.settle();
}
/** Repertoire opens on the band the app is on; My songs is the other half (a tap on the band's half offers the other bands). */
const songsOf = async (p: Person, whose: string) => {
  await openRepertoire(p);
  const half = p.page.getByRole('tablist', { name: p.t('Whose songs') }).filter({ visible: true }).first().getByRole('tab', { name: new RegExp(escapeRe(whose), 'i') });
  if ((await half.getAttribute('aria-selected')) !== 'true') await half.click();
  await expect(half).toHaveAttribute('aria-selected', 'true');
  await p.settle();
};

test('one person, two bands, two devices', async () => {
  asToni(`
    INSERT INTO bands (id, name, created_by) VALUES ('${OTHER_ID}', '${OTHER}', auth.uid());
    INSERT INTO band_members (band_id, user_id, role) VALUES ('${OTHER_ID}', auth.uid(), 'admin'), ('${OTHER_ID}', '${GIAN}', 'member') ON CONFLICT (band_id, user_id) DO UPDATE SET role = EXCLUDED.role;
    INSERT INTO songs (band_id, title, artist, status, added_by, bpm, key, lyrics) VALUES ('${OTHER_ID}', '${THEIR_SONG}', '${OTHER}', 'ready', auth.uid(), 92, 'D', E'# Verse 1\\n[D]Round the light we [G]go');
    INSERT INTO events (id, band_id, title, event_type, event_date, start_time, end_time, status, created_by, venue, venue_name) VALUES
      ('e0000000-0000-4000-8000-000000000021', '${OTHER_ID}', '${GIG}', 'gig', ${DAY(9)}, '20:00', '23:00', 'confirmed', auth.uid(), 'Pier Hall', 'Pier Hall'),
      ('e0000000-0000-4000-8000-000000000022', '${BAND_ID}', '${REHEARSAL}', 'rehearsal', ${DAY(4)}, '19:00', '21:00', 'confirmed', auth.uid(), 'Red Hook Rehearsal Room', 'Red Hook Rehearsal Room');
    INSERT INTO event_members (event_id, user_id, status) VALUES ('e0000000-0000-4000-8000-000000000021', '${GIAN}', 'pending'), ('e0000000-0000-4000-8000-000000000022', '${GIAN}', 'pending')
      ON CONFLICT (event_id, user_id) DO UPDATE SET status = 'pending';`);
  const people: Person[] = [];
  const { step, failed, note } = diary(() => people);
  const { p: toni } = await person('toni', 'toni@two.test');
  people.push(toni);
  const { p: phone } = await person('gian phone', 'gian@two.test', { engine: 'webkit', size: [390, 844] });
  people.push(phone);
  const { p: tablet } = await person('gian tablet', 'gian@two.test', { size: [1024, 768] });
  people.push(tablet);

  await step('T1 in one band he is told what the other asks, with its name, on both devices', async () => {
    for (const p of [phone, tablet]) {
      await toBand(p, BAND);
      await sees(p, { home: [new RegExp(`^rsvp:.*${REHEARSAL}`, 'i'), new RegExp(`^rsvp:.*${OTHER}.*${GIG}|^rsvp:.*${GIG}.*${OTHER}`, 'i')], calendar: [REHEARSAL] }, note);
    }
    // Admin here, member there: Home says which.
    await phone.tab('Home');
    await expect(header(phone).locator('xpath=..')).toContainText(new RegExp(phone.t('Admin'), 'i'));
    await toBand(tablet, OTHER);
    await expect(header(tablet).locator('xpath=..')).toContainText(new RegExp(tablet.t('Member'), 'i'));
    await sees(tablet, { calendar: [GIG] }, note);
  });
  await step('T2 a yes from the phone: the row goes from the tablet by itself, and the right band hears it', async () => {
    await phone.tab('Home');
    await answerOn(phone, await turnRow(phone, 'rsvp', new RegExp(GIG, 'i')), "I'm in").click();
    await onServer('his yes', () => answer(GIG), ['confirmed']);
    for (const p of [phone, tablet]) await sees(p, { noHome: [new RegExp(GIG, 'i')] }, note, 60_000);
    await onServer('one notice, from Harbor Five', () => sql(`select 1 from notifications where user_id = 'a0000000-0000-4000-8000-000000000001' and band_id = '${OTHER_ID}' and (title || body) ilike '%Gian%'`).length, 1);
  });
  await step('T3 the phone has no signal: he answers the rehearsal and corrects a song, then switches band', async () => {
    // In a browser only a list opened once with signal is kept.
    await toBand(phone, BAND);
    await songsOf(phone, BAND);
    await expect(phone.page.getByTestId('rep-song-row').filter({ hasText: 'Slow Avenue', visible: true }).first()).toBeVisible();
    await phone.settle();
    await phone.reopen();
    await phone.offline(true);
    await toBand(phone, BAND);
    await answerOn(phone, await turnRow(phone, 'rsvp', new RegExp(REHEARSAL, 'i')), "I'm in").click();
    await phone.settle();
    await phone.shot('answered-offline');
    await songsOf(phone, BAND);
    await openSong(phone, 'Slow Avenue');
    const editor = await editOpenSong(phone);
    await editor.getByLabel(phone.t('Title'), { exact: true }).fill('Slow Avenue at Night');
    await saveSongSection(phone);
    await expect(songEditor(phone)).toHaveCount(0);
    await expect(songPage(phone)).toContainText('Slow Avenue at Night');
    await phone.shot('song-offline');
    expect(answer(REHEARSAL)).toEqual(['pending']);
    expect(songsNamed('Slow Avenue at Night')).toEqual([]);
  });
  await step('T4 the signal is back: each thing once, in its own band, and the tablet has it too', async () => {
    await phone.offline(false);
    await onServer('his yes to the rehearsal', () => answer(REHEARSAL), ['confirmed']);
    await onServer('the song, once, in The Test Pair', () => songsNamed('Slow Avenue at Night'), [BAND]);
    expect(songsNamed('Slow Avenue')).toEqual([]);
    expect(sql(`select 1 from event_members where user_id = '${GIAN}'`).length).toBe(2);
    await phone.reopen();
    await toBand(phone, BAND);
    await sees(phone, { noHome: [/^(rsvp|untold)/], calendar: [REHEARSAL] }, note);
    await toBand(tablet, BAND);
    await sees(tablet, { noHome: [/^rsvp/], calendar: [REHEARSAL] }, note, 60_000);
    await openEvent(tablet, REHEARSAL);
    await expect(eventDetail(tablet)).toContainText(new RegExp(tablet.t("You're in"), 'i'));
    await tablet.reopen();
    await songsOf(tablet, BAND);
    await expect(tablet.page.getByTestId('rep-song-row').filter({ hasText: 'Slow Avenue at Night', visible: true })).toHaveCount(1);
  });
  await step('T5 a song of Harbor Five goes into My songs, and is there on the other device', async () => {
    await phone.reopen();
    await toBand(phone, OTHER);
    await songsOf(phone, OTHER);
    await openSong(phone, THEIR_SONG);
    await (await openSongOptions(phone)).getByRole('button', { name: new RegExp(`^${escapeRe(phone.t('Add to My songs'))}`) }).click();
    await expect(phone.page.getByText(phone.t('Added to My songs'), { exact: true }).first()).toBeVisible();
    await onServer('his copy beside theirs', () => songsNamed(THEIR_SONG).length, 2);
    await tablet.reopen();
    await songsOf(tablet, tablet.t('My songs'));
    await expect(tablet.page.getByTestId('rep-song-row').filter({ hasText: THEIR_SONG, visible: true })).toHaveCount(1);
  });
  await step('T6 he leaves Harbor Five: asked once, Toni hears it, and his songs stay', async () => {
    await phone.reopen();
    await toBand(phone, OTHER);
    await openHub(phone);
    await hubRow(phone, 'Members').click();
    await phone.settle();
    await phone.shot('members');
    await phone.page.getByText('Gian Ferro').filter({ visible: true }).first().click();
    await phone.settle();
    await btn(phone, 'Leave band').last().click();
    const ask = phone.page.getByRole('dialog').filter({ hasText: phone.t('Leave {band}?', { band: OTHER }) }).last();
    await expect(ask).toBeVisible();
    await phone.shot('leave');
    await ask.getByRole('button', { name: phone.t('Leave band'), exact: true }).click();
    await onServer('he is out', () => sql(`select 1 from band_members where band_id = '${OTHER_ID}' and user_id = '${GIAN}'`).length, 0);
    await phone.reopen();
    await expect(phone.page.getByText(new RegExp(BAND, 'i')).filter({ visible: true }).first()).toBeVisible();
    await sees(phone, { noHome: [new RegExp(OTHER, 'i')], noCalendar: [GIG] }, note);
    for (const p of [phone, tablet]) {
      await p.reopen();
      await songsOf(p, p.t('My songs'));
      const mine = p.page.getByTestId('rep-song-row').filter({ hasText: THEIR_SONG, visible: true });
      await expect(mine).toHaveCount(1);
      await openSong(p, THEIR_SONG);
      await expect(songPage(p)).toContainText('Round the light we');
    }
    await toBand(toni, OTHER);
    await sees(toni, { inbox: [/Gian/i] }, note);
    // The band keeps its own.
    expect(sql(`select 1 from songs where band_id = '${OTHER_ID}' and title = '${THEIR_SONG}'`).length).toBe(1);
  });
  notices();
  expect(failed, 'steps that failed').toEqual([]);
});
