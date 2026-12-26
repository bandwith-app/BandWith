import { test, expect, type Page } from '@playwright/test';
import { eventDetail, openEvent } from '../support/flows';
import { backToSong, exitLive, expectSong, openSetlistView } from '../support/live';
import { openMoneyPage } from '../support/money';
import { hubRow, openHub } from '../support/hub';
import { openRepertoire, openSong, openSongMenus, songPage } from '../support/songs';
import { litBy, openNotice, sees, turnRow } from './sees';
import { BAND_ID, asToni, diary, notices, onServer, person, sql, type Person } from './people';

/**
 * The evening of a gig, on three phones: Toni leads Live, Gian and Marta follow (Marta in her own key),
 * Marta loses the signal for two songs and catches up, and the next day the two are paid and say so.
 */
const GIG = 'Harbor Night';
const EVENT = 'e0000000-0000-4000-8000-000000000010';
const LIST = 'c0000000-0000-4000-8000-000000000010';
const SONGS = ['First Light', 'Paper Boats', 'Slow Avenue', 'Last Train'];
const TODAY = "(now() at time zone 'America/New_York')::date";
const btn = (p: Person, name: string | RegExp) => p.page.getByRole('button', { name: typeof name === 'string' ? p.t(name) : name, exact: typeof name === 'string' }).filter({ visible: true });
const transport = (p: Person) => p.page.locator('[data-v2-transport]').filter({ visible: true }).last();
const big = (p: Person) => transport(p).locator('[data-state]');
const says = (p: Person, state: string, timeout = 15_000) => expect(big(p), `${p.who}'s big button`).toHaveAttribute('data-state', state, { timeout });
const line = (p: Person) => p.page.locator('[data-line][data-follow-now]').filter({ visible: true }).first().getAttribute('data-line', { timeout: 1_000 }).catch(() => null);
const together = (all: Person[], what: string) =>
  expect.poll(async () => { const now = await Promise.all(all.map(line)); return !!now[0] && now.every((l) => l === now[0]); }, { message: `${what}: the same line on ${all.map((p) => p.who).join(', ')}`, timeout: 30_000 }).toBe(true);
/** Every line as it lights, from now on. */
const record = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { twoLines: string[]; twoLinesWatch?: MutationObserver };
    w.twoLines = [];
    w.twoLinesWatch?.disconnect();
    const read = () => {
      const l = document.querySelector('[data-line][data-follow-now]')?.getAttribute('data-line');
      if (l && w.twoLines[w.twoLines.length - 1] !== l) w.twoLines.push(l);
    };
    read();
    w.twoLinesWatch = new MutationObserver(read);
    w.twoLinesWatch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-follow-now'] });
  });
const recorded = (page: Page) => page.evaluate(() => (window as unknown as { twoLines: string[] }).twoLines);
const place = (l: string) => { const [s, n] = l.split(':').map(Number); return s * 1000 + n; };
/** The chords a phone shows. */
const chords = (p: Person) => p.page.locator('[data-stage-song-body]').filter({ visible: true }).first().innerText();
const next = (p: Person) => transport(p).getByRole('button').last().click();
const paid = () => sql<{ who: string; paid: boolean }>(`select split_part(p.email, '@', 1) as who, em.paid_at is not null as paid from event_members em join profiles p on p.id = em.user_id where em.event_id = '${EVENT}' and em.fee > 0 order by 1`);

test('the evening of a gig, and the day after', async () => {
  asToni(`
    UPDATE band_members SET role = 'member' WHERE band_id = '${BAND_ID}' AND user_id = 'a0000000-0000-4000-8000-000000000002';
    UPDATE songs SET lyrics = E'# Verse 1\\n[G]One line to [C]play\\n[D]Another line to [G]play\\n# Chorus\\n' || repeat(E'[G]Hold it [C]tight\\n[D]All through the [G]night\\n', 14) WHERE band_id = '${BAND_ID}';
    INSERT INTO setlists (id, band_id, name, created_by) VALUES ('${LIST}', '${BAND_ID}', '${GIG} setlist', auth.uid());
    INSERT INTO setlist_songs (setlist_id, song_id, position, set_number) SELECT '${LIST}', s.id, w.n, 1 FROM songs s JOIN unnest(ARRAY[${SONGS.map((s) => `'${s}'`).join(', ')}]) WITH ORDINALITY w(t, n) ON w.t = s.title WHERE s.band_id = '${BAND_ID}';
    INSERT INTO events (id, band_id, title, event_type, event_date, start_time, end_time, status, setlist_id, created_by, venue, venue_name, fee)
      VALUES ('${EVENT}', '${BAND_ID}', '${GIG}', 'gig', ${TODAY}, '20:00', '23:00', 'confirmed', '${LIST}', auth.uid(), 'Blue Lantern', 'Blue Lantern', 600);
    INSERT INTO event_members (event_id, user_id, status, fee) SELECT '${EVENT}', user_id, 'confirmed', CASE user_id WHEN 'a0000000-0000-4000-8000-000000000002' THEN 250 WHEN 'a0000000-0000-4000-8000-000000000003' THEN 200 ELSE 0 END FROM band_members WHERE band_id = '${BAND_ID}'
      ON CONFLICT (event_id, user_id) DO UPDATE SET status = 'confirmed', fee = EXCLUDED.fee;`);
  const people: Person[] = [];
  const { step, failed, note } = diary(() => people);
  const { p: toni } = await person('toni', 'toni@two.test');
  people.push(toni);
  const { p: gian } = await person('gian', 'gian@two.test', { size: [412, 915] });
  gian.role = 'member';
  people.push(gian);
  const { p: marta } = await person('marta', 'marta@two.test', { engine: 'webkit', size: [393, 852] });
  marta.role = 'member';
  people.push(marta);

  await step('N1 the gig is on everybody’s Home and Calendar, with their own money only', async () => {
    for (const p of people) {
      await expect(p.page.getByTestId('next-up').filter({ visible: true }).first()).toContainText(new RegExp(GIG, 'i'));
      await sees(p, { calendar: [GIG], noHome: [/^(payout|received)/] }, note);
    }
    await openEvent(marta, GIG);
    await expect(eventDetail(marta)).toContainText('200');
    await expect(eventDetail(marta)).not.toContainText('250');
  });
  await step('N2 Marta sings Paper Boats two semitones up: set on the song’s page at home', async () => {
    await marta.reopen();
    await openRepertoire(marta);
    await openSong(marta, 'Paper Boats');
    // She sings: the words open without chords, until she asks for them. Live follows her choice.
    await openSongMenus(marta);
    const chordsToo = songPage(marta).locator('[data-chords]').first();
    if ((await chordsToo.getAttribute('aria-pressed')) === 'false') await chordsToo.click();
    await marta.settle();
    const by = songPage(marta).getByRole('group', { name: marta.t('Transpose') });
    if (!(await by.isVisible())) {
      await openSongMenus(marta);
      await songPage(marta).locator('[data-q="key"]').first().click();
    }
    for (let i = 0; i < 2; i++) await by.getByRole('button', { name: marta.t('Transpose up a semitone') }).click();
    await expect(by).toContainText('A');
    await marta.shot('her-key');
  });

  await step('L1 the three open Live from Home’s day: Toni can play, the two follow', async () => {
    for (const p of people) {
      await p.reopen();
      await openEvent(p, GIG);
      await btn(p, 'Open Live').first().click();
      await p.settle();
      await expectSong(p.page, SONGS[0]);
    }
    await says(toni, 'play');
    for (const p of [gian, marta]) await says(p, 'following');
  });
  await step('L2 Toni plays: the same line on the three', async () => {
    await big(toni).click();
    await says(toni, 'stop');
    await together(people, 'First Light');
  });
  await step('L3 he opens the setlist while the song plays: it goes on for everybody, and doesn’t start again', async () => {
    for (const p of people) await record(p.page);
    await openSetlistView(toni);
    await toni.shot('setlist-while-playing');
    // The one button there is still Stop: a Play here started the song again for the band.
    if (await big(toni).count()) await says(toni, 'stop', 3_000);
    await expect(btn(toni, 'Play: count in the band, then the song starts')).toHaveCount(0);
    await toni.page.waitForTimeout(8_000);
    for (const p of [gian, marta]) await expectSong(p.page, SONGS[0]);
    await backToSong(toni);
    await says(toni, 'stop', 5_000);
    await together(people, 'back on the song');
    for (const p of [gian, marta]) {
      const seen = await recorded(p.page);
      note(`  - ${p.who}'s lines meanwhile: ${seen.join(' ')}`);
      expect(seen.length, `${p.who}'s lines went on`).toBeGreaterThan(1);
      expect(seen.map(place), `${p.who}: never back to the start`).toEqual([...seen.map(place)].sort((a, b) => a - b));
    }
  });
  await step('L4 Marta loses the signal; two songs go by for the others', async () => {
    await marta.offline(true);
    await big(toni).click();
    await says(toni, 'play');
    for (const song of SONGS.slice(1, 3)) {
      await next(toni);
      await expectSong(toni.page, song);
      await expectSong(gian.page, song);
      await big(toni).click();
      await says(toni, 'stop');
      await together([toni, gian], song);
      if (song === SONGS[1]) {
        await big(toni).click();
        await says(toni, 'play');
      }
    }
    // She keeps the song she had, and nothing lies over it.
    await marta.shot('no-signal');
    await expect(marta.page.locator('[data-stage-song-body]').filter({ visible: true }).first()).toBeVisible();
  });
  await step('L5 the signal is back: Marta is on the third song, on the same line', async () => {
    await marta.offline(false);
    await expectSong(marta.page, SONGS[2], 30_000);
    await together(people, 'after the signal came back');
  });
  await step('L6 back to Paper Boats: Marta reads it in A, the others in G, on the same line', async () => {
    await big(toni).click();
    await says(toni, 'play');
    await transport(toni).getByRole('button').first().click();
    for (const p of people) await expectSong(p.page, SONGS[1]);
    await big(toni).click();
    await says(toni, 'stop');
    await together(people, 'Paper Boats');
    const has = async (p: Person, chord: string) => new RegExp(`(^|\\s)${chord}(\\s|$)`).test(await chords(p));
    expect(await has(marta, 'A'), 'Marta reads A').toBe(true);
    expect(await has(marta, 'G'), 'and no G').toBe(false);
    for (const p of [toni, gian]) expect(await has(p, 'G'), `${p.who} reads G`).toBe(true);
  });
  await step('L7 Toni stops and leaves; the two can leave too', async () => {
    await big(toni).click();
    await says(toni, 'play');
    for (const p of people) await exitLive(p);
    for (const p of people) await expect(p.page.locator('[data-bw-stage]').filter({ visible: true })).toHaveCount(0);
  });

  await step('P1 the day after: Toni is asked to pay the two; each of them reads what is owed, and no one else’s', async () => {
    // The night goes by: nobody moved the date, so nobody is told it moved.
    asToni(`RESET ROLE; ALTER TABLE events DISABLE TRIGGER USER; UPDATE events SET event_date = event_date - 1 WHERE id = '${EVENT}'; ALTER TABLE events ENABLE TRIGGER USER;`);
    for (const p of people) await p.reopen();
    // The client's money comes first, said once: to collect, not late (nobody sent a due date).
    await sees(toni, { home: [new RegExp(`^owing: still to collect .*${GIG}.*600`, 'i')], noHome: [/^payout/, /days? late/i] }, note);
    await toni.tab('Home');
    await (await turnRow(toni, 'owing', GIG)).locator('[data-card-primary]').first().click();
    const remind = toni.page.getByTestId('remind-client').filter({ visible: true }).last();
    await expect(remind).toBeVisible();
    await toni.settle();
    await toni.shot('client-owes');
    await remind.getByRole('button', { name: toni.t('Mark as paid'), exact: true }).tap();
    await onServer('the client has paid', () => sql<{ s: string }>(`select payment_status as s from events where id = '${EVENT}'`)[0].s, 'paid');
    // The next thing takes its place by itself: the musicians.
    await sees(toni, { home: [/^payout: .*450/], noHome: [/^owing/] }, note);
    await sees(gian, { home: [/^payout: .*250/], noHome: [/^received/, '200', '450'] }, note);
    await sees(marta, { home: [/^payout: .*200/], noHome: [/^received/, '250', '450'] }, note);
  });
  await step('P2 Toni pays both from the row: asked once, then both are told', async () => {
    await toni.tab('Home');
    await (await turnRow(toni, 'payout', GIG)).locator('[data-card-primary]').first().click();
    await toni.settle();
    await toni.shot('pay-from-home');
    // The gig opens on its payouts: the one button at the end is for both.
    await btn(toni, 'Mark all as sent').last().click();
    await toni.settle();
    await toni.shot('asked-once');
    await toni.page.getByRole('dialog').getByRole('button', { name: /^(Mark all as sent|Mark as sent|Confirm and tell them)$/ }).filter({ visible: true }).last().click();
    await onServer('both marked', paid, [{ who: 'gian', paid: true }, { who: 'marta', paid: true }]);
    await toni.reopen();
    await sees(toni, { noHome: [/^payout/] }, note);
    await sees(gian, { home: [/^received: .*250/], noHome: ['200'], bell: 'some' }, note);
    await sees(marta, { home: [/^received: .*200/], noHome: ['250'], bell: 'some' }, note);
  });
  await step('P3 Gian opens the notice: his own money, on that gig; he says he has it', async () => {
    const lit = await litBy(gian, () => openNotice(gian, /250/));
    note(`  - lit: ${lit.join(' // ')}`);
    // What is lit is his button; the sheet around it names the gig and the amount.
    const money = gian.page.getByRole('dialog').filter({ hasText: new RegExp(gian.t('Your fee'), 'i') }).last();
    await expect(money).toContainText(new RegExp(GIG, 'i'));
    await expect(money).toContainText('250');
    await expect(money.getByRole('button', { name: gian.t('Received') }).first()).toBeVisible();
    await gian.reopen();
    await openHub(gian);
    await hubRow(gian, 'My money').click();
    await gian.settle();
    await btn(gian, gian.t('Received: {title}', { title: GIG })).first().click();
    await onServer('received', () => sql(`select split_part(p.email, '@', 1) as who, r.amount from payout_receipts r join profiles p on p.id = r.user_id where r.event_id = '${EVENT}' and r.confirmed_by = r.user_id`), [{ who: 'gian', amount: 250 }]);
    await gian.shot('received');
    await gian.reopen();
    await sees(gian, { noHome: [/^received/] }, note);
    await sees(marta, { home: [/^received/] }, note);
  });
  await step('P4 Toni reads who has it and who hasn’t said yet', async () => {
    await toni.reopen();
    await openMoneyPage(toni);
    await toni.shot('money');
    await toni.reopen();
    await openEvent(toni, GIG);
    await toni.shot('gig-paid');
    await toni.page.getByTestId('open-money').filter({ visible: true }).first().click();
    await toni.settle();
    await toni.shot('who-has-it');
    // Gian said he has it, Marta hasn't yet.
    const money = toni.page.getByRole('dialog').filter({ hasText: new RegExp(toni.t('Money'), 'i') }).last();
    await expect(money).toContainText(new RegExp(`Gian Ferro.*${toni.t('Received')} · .*Marta Cole.*${toni.t('Sent')} · .*${toni.t('Not received yet')}`, 'i'));
    note(`  - he reads: ${(await money.innerText()).replace(/\s+/g, ' ')}`);
  });
  notices();
  expect(failed, 'steps that failed').toEqual([]);
});
