import { test, expect } from '@playwright/test';
import { openEvent, eventDetail, escapeRe } from '../support/flows';
import { openRepertoire, openSong, openSongOptions } from '../support/songs';
import { drawnScore } from '../support/scores';
import { openSetlistView } from '../support/live';
import { SMALL } from '../../src/lib/__fixtures__/siteSetlistCodes';
import { BAND, BAND_ID, asToni, diary, notices, onServer, person, scoreFile, sql, type Person } from './people';

/** Scores, Live on two phones, a setlist changed with no signal and one made on the site: Toni leads, Gian plays the piano. */
const GIG = 'Score Night';
const SONG = 'First Light';
const btn = (p: Person, name: string | RegExp) => p.page.getByRole('button', { name: typeof name === 'string' ? p.t(name) : name, exact: typeof name === 'string' }).filter({ visible: true });
const big = (p: Person) => p.page.locator('[data-v2-transport]').filter({ visible: true }).last().locator('[data-state]');
const lit = (p: Person) => p.page.locator('[data-cell][data-follow-now]').filter({ visible: true }).first();
const order = () => sql<{ title: string }>(`select s.title from setlist_songs ss join songs s on s.id = ss.song_id where ss.setlist_id = 'c0000000-0000-4000-8000-000000000002' order by ss.position`).map((r) => r.title);

test('scores, Live and setlists on two phones', async () => {
  asToni(`
    INSERT INTO setlists (id, band_id, name, created_by) VALUES ('c0000000-0000-4000-8000-000000000002', '${BAND_ID}', '${GIG} setlist', 'a0000000-0000-4000-8000-000000000001');
    INSERT INTO setlist_songs (setlist_id, song_id, position, set_number) SELECT 'c0000000-0000-4000-8000-000000000002', id, row_number() over (order by title), 1 FROM songs WHERE band_id = '${BAND_ID}';
    INSERT INTO events (id, band_id, title, event_type, event_date, start_time, end_time, status, setlist_id, created_by)
      VALUES ('e0000000-0000-4000-8000-000000000002', '${BAND_ID}', '${GIG}', 'gig', (now() AT TIME ZONE 'America/New_York')::date, '23:00', '23:50', 'confirmed', 'c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001');
    -- A score lights its bars only in a song that doesn't follow its words.
    UPDATE songs SET lyrics = NULL WHERE band_id = '${BAND_ID}' AND title = '${SONG}';`);
  const people: Person[] = [];
  const { step, failed } = diary(() => people);
  const { p: toni } = await person('toni', 'toni@two.test', { tz: 'America/New_York' }); // the gig is today for both: from 6 PM in New York it is tomorrow in Madrid
  people.push(toni);
  const { p: gian } = await person('gian', 'gian@two.test', { tz: 'America/New_York' });
  people.push(gian);

  await step('S1 Toni picks a wrong file: it says what to do', async () => {
    await openRepertoire(toni);
    await openSong(toni, SONG);
    // A song's files are in Options, Files (2.0).
    const options = await openSongOptions(toni);
    await options.getByRole('button', { name: new RegExp(`^${toni.t('Files')}`) }).click();
    await toni.settle();
    const add = toni.page.getByRole('button', { name: toni.t('Add a digital score') }).filter({ visible: true });
    await add.scrollIntoViewIfNeeded();
    await add.click();
    const sheet = toni.page.getByRole('dialog').filter({ has: toni.page.getByTestId('score-parts') });
    await sheet.getByTestId('score-file').setInputFiles({ name: 'tune.mscz', mimeType: 'application/octet-stream', buffer: Buffer.from('PK\u0003\u0004 not a score') });
    await expect(sheet.getByRole('alert')).toContainText('MusicXML');
  });
  await step('S2 the right file: Toni gives the piano to Gian and shares the parts', async () => {
    const sheet = toni.page.getByRole('dialog').filter({ has: toni.page.getByTestId('score-parts') });
    await sheet.getByTestId('score-file').setInputFiles({ name: 'night-ferry.musicxml', mimeType: 'application/xml', buffer: scoreFile() });
    await expect(sheet.getByRole('button', { name: /^Piano/ })).toBeVisible();
    await toni.shot('who-plays-what');
    await expect(sheet.getByRole('button', { name: /^Piano/ })).toContainText('Gian');
    await sheet.getByRole('button', { name: toni.t('Share the parts'), exact: true }).click();
    await expect(sheet).toBeHidden({ timeout: 40_000 });
    await onServer('the score', () => sql(`select 1 from song_scores`).length, 1);
    await expect(toni.page.getByTestId('score-pane').filter({ visible: true }).last()).toBeVisible();
  });
  await step('S3 Gian is told, and the song opens on the piano part', async () => {
    await gian.reopen();
    await gian.shot('home-after-score');
    await openRepertoire(gian);
    await openSong(gian, SONG);
    await drawnScore(gian, 'P4');
    expect(sql(`select 1 from notifications where user_id = 'a0000000-0000-4000-8000-000000000002' and (title || ' ' || body) ilike '%${SONG}%'`)).toHaveLength(1);
  });
  await step('S4 Gian, no signal: the part is still there', async () => {
    await gian.offline(true);
    await gian.reopen();
    await openRepertoire(gian);
    await openSong(gian, SONG);
    await drawnScore(gian, 'P4');
    await gian.offline(false);
  });

  await step('L1 both open Live', async () => {
    await gian.offline(false);
    for (const p of people) {
      await p.reopen();
      await openEvent(p, GIG);
      await btn(p, 'Open Live').first().click();
      await p.settle();
    }
  });
  await step('L2 Toni plays: the same bar is lit on both', async () => {
    await expect(big(toni)).toBeVisible();
    await big(toni).click();
    await expect(big(toni)).toHaveAttribute('data-state', 'stop', { timeout: 15_000 });
    await expect(big(gian)).toHaveAttribute('data-state', 'following', { timeout: 15_000 });
    await expect(lit(toni)).toBeAttached({ timeout: 25_000 });
    await expect(lit(gian)).toBeAttached({ timeout: 25_000 });
    const at = async () => [await lit(toni).getAttribute('data-cell'), await lit(gian).getAttribute('data-cell')];
    await expect.poll(async () => { const [a, b] = await at(); return a === b; }, { timeout: 15_000 }).toBe(true);
  });
  await step('L3 Toni takes everyone to B: Gian goes there too', async () => {
    await btn(toni, 'Take everyone to…').first().click();
    const to = toni.page.getByRole('dialog', { name: toni.t('Take everyone to') });
    await toni.settle();
    await to.getByRole('button', { name: 'B', exact: true }).click();
    await expect(lit(toni)).toHaveAttribute('data-cell', /^1:/, { timeout: 8_000 });
    await expect(lit(gian)).toHaveAttribute('data-cell', /^1:/, { timeout: 8_000 });
  });
  await step('L4 Gian loses the signal for a moment and comes back on the same bar', async () => {
    await gian.offline(true);
    await gian.page.waitForTimeout(4_000);
    await gian.shot('live-no-signal');
    await gian.offline(false);
    await expect.poll(async () => (await lit(toni).getAttribute('data-cell').catch(() => 'x')) === (await lit(gian).getAttribute('data-cell').catch(() => 'y')), { timeout: 20_000 }).toBe(true);
  });
  await step('L5 Toni stops: Gian stops', async () => {
    await big(toni).click();
    await expect(big(toni)).not.toHaveAttribute('data-state', 'stop', { timeout: 10_000 });
    await expect(big(toni)).toHaveAttribute('data-state', 'play');
    for (const p of people) await expect(p.page.locator('[data-follow-now]')).toHaveCount(0, { timeout: 10_000 });
    // Gian is still with the leader, waiting for the next one.
    await expect(big(gian)).toHaveAttribute('data-state', 'following');
  });
  await step('L6 the next song, with words: the same line is lit on both', async () => {
    await toni.page.locator('[data-v2-transport]').filter({ visible: true }).last().getByRole('button').last().click();
    for (const p of people) await expect(p.page.getByText('Last Train').filter({ visible: true }).first()).toBeVisible();
    await big(toni).click();
    await expect(big(toni)).toHaveAttribute('data-state', 'stop', { timeout: 15_000 });
    const line = (p: Person) => p.page.locator('[data-line][data-follow-now]').filter({ visible: true }).first().getAttribute('data-line', { timeout: 1_000 }).catch(() => null);
    await expect.poll(async () => { const [a, b] = await Promise.all([line(toni), line(gian)]); return !!a && a === b; }, { timeout: 25_000 }).toBe(true);
    await toni.shot('words-playing');
    await gian.shot('words-playing');
    await big(toni).click();
    await expect(big(toni)).toHaveAttribute('data-state', 'play', { timeout: 10_000 });
  });

  await step('B5 no signal: Toni moves a song in the setlist', async () => {
    await toni.reopen();
    await openEvent(toni, GIG);
    const host = eventDetail(toni);
    const grip = toni.page.getByRole('button', { name: `Reorder ${SONG}` }).filter({ visible: true }).last();
    if (!(await grip.count())) await host.getByRole('button', { name: new RegExp(`^(${escapeRe(toni.t('Setlist'))}|${escapeRe(toni.t('Edit setlist'))})`, 'i') }).filter({ visible: true }).first().click();
    await toni.settle();
    // The list opens to read; its button makes it the editor.
    const edit = toni.page.getByRole('dialog').getByRole('button', { name: toni.t('Edit setlist'), exact: true }).filter({ visible: true }).last();
    if (!(await grip.count()) && (await edit.count())) await edit.click();
    await toni.settle();
    await grip.scrollIntoViewIfNeeded();
    await toni.offline(true);
    await grip.focus();
    await toni.page.keyboard.press('ArrowDown');
    await toni.settle();
    await btn(toni, 'Save').last().click();
    await expect(btn(toni, 'Save')).toHaveCount(0);
    await toni.settle();
    await toni.shot('saved-with-no-signal');
    expect(order()[0]).toBe(SONG);
  });
  await step('B6 back online: the new order is on the server and on Gian’s phone', async () => {
    await toni.offline(false);
    await onServer('the order', () => order().slice(0, 2), ['Last Train', SONG], 60_000);
    await gian.reopen();
    await openEvent(gian, GIG);
    const text = (await eventDetail(gian).innerText()).toLowerCase();
    expect(text.indexOf('last train')).toBeLessThan(text.indexOf(SONG.toLowerCase()));
  });

  // The order changed in Live, with the save going wrong in the ways it does on a stage. Toni saves, Gian only reads.
  const SAVE = '**/rest/v1/rpc/bw_save_setlist_songs*';
  const listed = async (p: Person, one: string, other: string) => {
    // Live only: the gig's page behind it reads the saved setlist.
    const text = (await p.page.locator('[data-bw-stage]').last().innerText()).toLowerCase();
    return text.indexOf(one.toLowerCase()) >= 0 && text.indexOf(one.toLowerCase()) < text.indexOf(other.toLowerCase());
  };
  const inLive = async (p: Person) => {
    await p.reopen();
    await openEvent(p, GIG);
    await btn(p, 'Open Live').first().click();
    await p.settle();
    await openSetlistView(p);
  };
  const down = async (title: string) => {
    await toni.page.getByRole('button', { name: toni.t('Reorder {title}', { title }), exact: true }).filter({ visible: true }).last().focus();
    await toni.page.keyboard.press('ArrowDown');
  };
  const up = async (title: string) => {
    await toni.page.getByRole('button', { name: toni.t('Reorder {title}', { title }), exact: true }).filter({ visible: true }).last().focus();
    await toni.page.keyboard.press('ArrowUp');
  };
  const says = (word: string) => toni.page.getByText(toni.t(word), { exact: true }).filter({ visible: true });
  await step('O1 Toni’s order lands but its answer is lost, he moves again: the second is the band’s, nobody else is blamed', async () => {
    await inLive(gian);
    await inLive(toni);
    expect(order().slice(0, 2)).toEqual(['Last Train', SONG]);
    let lost = 0;
    await toni.page.route(SAVE, async (route) => {
      if (lost++) return route.continue();
      await route.fetch();
      await route.abort('connectionreset');
    });
    await down('Last Train');
    await onServer('the first order', () => order().slice(0, 2), [SONG, 'Last Train']);
    await up('Last Train');
    await onServer('the second order', () => order().slice(0, 2), ['Last Train', SONG], 60_000);
    await expect.poll(() => listed(gian, 'Last Train', SONG)).toBe(true);
    await expect(says('Not saved')).toHaveCount(0);
    await toni.shot('two-orders-of-mine');
    await toni.page.unroute(SAVE);
  });
  await step('O2 an order not sent yet, Live opened again: Gian, who comes in later, reads what Toni reads', async () => {
    // The way to the server is broken for this save, also when he opens it again.
    await toni.context.route(SAVE, (route) => route.abort('connectionreset'));
    await down('Last Train');
    await expect(says('Saved on this device').first()).toBeVisible({ timeout: 30_000 });
    await inLive(toni);
    await expect.poll(() => listed(toni, SONG, 'Last Train')).toBe(true);
    expect(order().slice(0, 2)).toEqual(['Last Train', SONG]);
    await inLive(gian);
    await expect.poll(() => listed(gian, SONG, 'Last Train'), { timeout: 20_000 }).toBe(true);
    await toni.shot('order-waiting');
    await gian.shot('order-waiting');
  });
  await step('O3 somebody else changed the setlist meanwhile: Toni’s is refused, he is told, both read the saved one', async () => {
    // The last song is taken out by somebody else.
    asToni(`DELETE FROM setlist_songs WHERE setlist_id = 'c0000000-0000-4000-8000-000000000002' AND position = (SELECT max(position) FROM setlist_songs WHERE setlist_id = 'c0000000-0000-4000-8000-000000000002');`);
    const saved = order();
    await toni.context.unroute(SAVE);
    // The signal comes back: what waits is sent.
    await toni.offline(true);
    await toni.offline(false);
    await expect(says('Not saved').first()).toBeVisible({ timeout: 60_000 });
    for (const p of [toni, gian]) await expect.poll(() => listed(p, 'Last Train', SONG), { timeout: 20_000 }).toBe(true);
    expect(order()).toEqual(saved);
    await toni.shot('order-refused');
  });

  await step('L7 a score in a song with words: Live says it does not follow, and opens the words', async () => {
    asToni(`UPDATE songs SET lyrics = E'First words of the song\\nand the second line' WHERE band_id = '${BAND_ID}' AND title = '${SONG}';`);
    await gian.reopen();
    await openEvent(gian, GIG);
    await btn(gian, 'Open Live').first().click();
    await gian.settle();
    const says = gian.page.getByText(gian.t('The score doesn’t follow on this song. The words do.')).filter({ visible: true }).first();
    if (!(await says.isVisible())) await gian.page.locator('[data-v2-transport]').filter({ visible: true }).last().getByRole('button').last().click();
    await gian.shot('score-does-not-follow');
    await expect(says).toBeVisible();
    await btn(gian, 'Open the words').first().click();
    await expect(gian.page.getByText('and the second line').filter({ visible: true }).first()).toBeVisible();
    await gian.shot('the-words');
  });

  await step('E3 a setlist made on the site: added, then Undo', async () => {
    await toni.page.goto(`/?start=signup&src=tool-setlist#setlist=${SMALL}`);
    await expect(toni.page.getByText(toni.t('Your setlist is here'))).toBeVisible({ timeout: 30_000 });
    await toni.shot('site-setlist');
    await toni.page.getByRole('button', { name: toni.t('Add to {band}', { band: BAND }), exact: true }).click();
    await expect(btn(toni, 'Open setlist').first()).toBeVisible({ timeout: 30_000 });
    const lists = () => sql(`select 1 from setlists where band_id = '${BAND_ID}' and name like 'Spring Fair%'`).length;
    expect(lists()).toBe(1);
    await toni.shot('site-setlist-added');
    await btn(toni, 'Undo').first().click();
    await onServer('the setlist is gone', lists, 0);
    await btn(toni, 'Done').first().click();
  });
  await step('E4 the same link again: it opens, no song twice', async () => {
    await toni.page.goto('/');
    await toni.page.goto(`/?start=signup&src=tool-setlist#setlist=${SMALL}`);
    await toni.page.getByRole('button', { name: toni.t('Add to {band}', { band: BAND }), exact: true }).click();
    await btn(toni, 'Open setlist').first().click();
    await expect(toni.page.getByText(/Spring Fair/).filter({ visible: true }).first()).toBeVisible();
    expect(sql(`select title from songs where band_id = '${BAND_ID}' group by title having count(*) > 1`)).toEqual([]);
  });
  notices();
  expect(failed, 'steps that failed').toEqual([]);
});
